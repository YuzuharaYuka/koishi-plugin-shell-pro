import iconv from 'iconv-lite'
import { h, type Context, type Session } from 'koishi'
import type { ResolvedConfig } from '../config'
import {
  COMMAND_PREVIEW_LENGTH,
  HISTORY_LIMIT,
  TEXT,
} from '../constants'
import { resolveCommandEncoding } from '../core/encoding'
import { createMarkers, parseOutput } from '../core/sentinel'
import { getCwdCommand, getExitCodeCommand } from '../core/shell'
import type { ExecResult, HistoryEntry, LoggerLike, SessionEntry } from '../types'
import {
  ShellError,
  getErrorMessage,
  normalizeCommandName,
  redactSensitive,
  stripAnsi,
} from '../utils'
import type { SessionManager } from './session-manager'

interface QueueTask {
  command: string
  session: Session
  resolve: (result: ExecResult) => void
  reject: (error: unknown) => void
}

interface QueueState {
  running: boolean
  tasks: QueueTask[]
}

const MAX_TIMEOUT = 2 * 60 * 60 * 1000

export class Executor {
  private readonly queues = new Map<string, QueueState>()
  private readonly histories = new Map<string, HistoryEntry[]>()
  private readonly rateLimits = new Map<string, number[]>()

  constructor(
    private readonly ctx: Context,
    private readonly manager: SessionManager,
    private readonly config: ResolvedConfig,
    private readonly logger: LoggerLike,
  ) {}

  getHistory(key: string): HistoryEntry[] {
    return this.histories.get(key) ?? []
  }

  clear(key?: string): void {
    if (key) {
      this.histories.delete(key)
      this.rateLimits.delete(key)
      return
    }
    this.histories.clear()
    this.rateLimits.clear()
  }

  checkRateLimit(key: string): boolean {
    const { rateLimitWindow, rateLimitMax } = this.config
    if (rateLimitWindow <= 0 || rateLimitMax <= 0) return true

    const now = Date.now()
    const windowMs = rateLimitWindow * 1000
    const recent = (this.rateLimits.get(key) ?? []).filter(
      (time) => now - time < windowMs,
    )
    if (recent.length >= rateLimitMax) {
      this.rateLimits.set(key, recent)
      return false
    }
    recent.push(now)
    this.rateLimits.set(key, recent)
    return true
  }

  async run(session: Session, command: string): Promise<ExecResult> {
    const key = this.manager.key(session)
    if (!key) throw new ShellError(TEXT.noUser)

    let state = this.queues.get(key)
    if (!state) {
      state = { running: false, tasks: [] }
      this.queues.set(key, state)
    }

    if (state.running) {
      if (
        this.config.queueLimit <= 0 ||
        state.tasks.length >= this.config.queueLimit
      ) {
        throw new ShellError(TEXT.queueFull(this.config.queueLimit))
      }
      await this.safeSend(
        session,
        TEXT.queued(state.tasks.length + 1),
        session.messageId,
      )
      return new Promise<ExecResult>((resolve, reject) => {
        state.tasks.push({ command, session, resolve, reject })
      })
    }

    state.running = true
    try {
      return await this.execute(session, command)
    } finally {
      this.next(key)
    }
  }

  private next(key: string): void {
    const state = this.queues.get(key)
    if (!state) return
    const task = state.tasks.shift()
    if (!task) {
      state.running = false
      this.queues.delete(key)
      return
    }
    void this.execute(task.session, task.command)
      .then(task.resolve, task.reject)
      .finally(() => this.next(key))
  }

  private async execute(
    session: Session,
    command: string,
  ): Promise<ExecResult> {
    const key = this.manager.key(session)
    if (!key) throw new ShellError(TEXT.noUser)

    await this.safeSend(session, TEXT.feedback(command), session.messageId)
    const entry = await this.manager.getOrCreate(key, session)
    const resolved = resolveCommandEncoding(command, this.config, entry.encoding)
    if (resolved.invalid) {
      throw new ShellError(TEXT.encodingUnsupported(resolved.invalid))
    }

    const timeoutMs = this.resolveTimeout(command)
    this.manager.setBusy(key, true)

    try {
      const result = await this.executeInProcess(
        entry,
        command,
        resolved.encoding,
        timeoutMs,
        session,
      )
      this.recordHistory(key, result)

      if (this.config.auditLog) {
        this.logger.info(
          `[审计] 执行命令: user=${session.uid} command=${this.preview(command)} exitCode=${
            result.exitCode ?? TEXT.unknownExitCode
          } duration=${result.durationMs}ms`,
        )
      }
      if (result.timedOut) {
        this.logger.warn(`[执行] 命令执行超时: ${this.preview(command)}。`)
      }
      if (result.outputLimited) {
        this.logger.warn(`[执行] 命令输出超过上限: ${this.preview(command)}。`)
      }
      return result
    } finally {
      this.manager.setBusy(key, false)
    }
  }

  private resolveTimeout(command: string): number {
    const token = normalizeCommandName(command)
    const override = this.config.commandTimeouts.find(
      (item) => item.key && normalizeCommandName(item.key) === token,
    )
    if (
      override &&
      Number.isFinite(override.value) &&
      override.value >= 0
    ) {
      return Math.min(override.value, MAX_TIMEOUT)
    }
    return this.config.timeout
  }

  private executeInProcess(
    entry: SessionEntry,
    command: string,
    encoding: string,
    timeoutMs: number,
    session: Session,
  ): Promise<ExecResult> {
    return new Promise((resolve) => {
      const proc = entry.process
      const markers = createMarkers()
      const endMarker = Buffer.from(markers.end, 'ascii')
      const stdoutChunks: Buffer[] = []
      const stderrChunks: Buffer[] = []
      let totalBytes = 0
      let scanTail: Buffer = Buffer.alloc(0)
      let finished = false
      let timedOut = false
      let outputLimited = false
      let closed = false
      let errorMessage: string | undefined
      const startedAt = Date.now()
      let lastOutputAt = startedAt
      let timeoutHandle: NodeJS.Timeout | undefined
      let heartbeatHandle: NodeJS.Timeout | undefined

      const cleanup = () => {
        if (timeoutHandle) clearTimeout(timeoutHandle)
        if (heartbeatHandle) clearInterval(heartbeatHandle)
        proc.stdout.off('data', onStdout)
        proc.stderr.off('data', onStderr)
        proc.stdin.off('error', onStdinError)
        proc.off('close', onClose)
        proc.off('error', onError)
      }

      const finish = () => {
        if (finished) return
        finished = true
        cleanup()

        const rawStdout = iconv.decode(Buffer.concat(stdoutChunks), encoding)
        const rawStderr = iconv.decode(Buffer.concat(stderrChunks), encoding)
        const parsed = parseOutput(rawStdout, markers)
        const stdout = this.config.stripAnsi
          ? stripAnsi(parsed.body)
          : parsed.body
        const stderr = this.config.stripAnsi
          ? stripAnsi(rawStderr.trim())
          : rawStderr.trim()

        resolve({
          command,
          stdout,
          stderr,
          cwd: parsed.cwd,
          exitCode: parsed.exitCode,
          timedOut,
          outputLimited,
          closed,
          truncated: false,
          durationMs: Date.now() - startedAt,
          error: errorMessage,
        })
      }

      const limitOutput = (chunk: Buffer): boolean => {
        if (totalBytes + chunk.length <= this.config.maxOutputBytes) {
          totalBytes += chunk.length
          return false
        }
        const remaining = this.config.maxOutputBytes - totalBytes
        if (remaining > 0) {
          stdoutChunks.push(chunk.subarray(0, remaining))
          totalBytes += remaining
        }
        outputLimited = true
        finish()
        void this.manager.destroy(entry.key)
        return true
      }

      const onStdout = (chunk: Buffer) => {
        if (finished) return
        lastOutputAt = Date.now()
        if (limitOutput(chunk)) return

        stdoutChunks.push(chunk)
        const haystack = scanTail.length
          ? Buffer.concat([scanTail, chunk])
          : chunk
        if (haystack.includes(endMarker)) {
          finish()
          return
        }
        const keep = Math.max(0, endMarker.length - 1)
        scanTail = haystack.subarray(Math.max(0, haystack.length - keep))
      }

      const onStderr = (chunk: Buffer) => {
        if (finished) return
        lastOutputAt = Date.now()
        if (totalBytes + chunk.length > this.config.maxOutputBytes) {
          outputLimited = true
          finish()
          void this.manager.destroy(entry.key)
          return
        }
        totalBytes += chunk.length
        stderrChunks.push(chunk)
      }

      const onClose = () => {
        if (finished) return
        closed = true
        finish()
      }

      const onError = (error: Error) => {
        if (finished) return
        errorMessage = getErrorMessage(error)
        finish()
        void this.manager.destroy(entry.key)
      }

      const onStdinError = (error: Error) => {
        if (finished) return
        errorMessage = getErrorMessage(error)
        finish()
        void this.manager.destroy(entry.key)
      }

      proc.stdout.on('data', onStdout)
      proc.stderr.on('data', onStderr)
      proc.stdin.on('error', onStdinError)
      proc.once('close', onClose)
      proc.once('error', onError)

      if (timeoutMs > 0) {
        timeoutHandle = setTimeout(() => {
          if (finished) return
          timedOut = true
          if (this.config.onTimeout === 'restart') {
            finish()
            void this.manager.destroy(entry.key)
          } else {
            try {
              proc.stdin.write(Buffer.from([3]))
            } catch {
              // Shell 可能已经退出。
            }
            finish()
          }
        }, timeoutMs)
        timeoutHandle.unref?.()
      }

      if (this.config.heartbeatInterval > 0) {
        const intervalMs = this.config.heartbeatInterval * 1000
        heartbeatHandle = setInterval(() => {
          if (finished) return
          if (Date.now() - lastOutputAt < intervalMs) return
          lastOutputAt = Date.now()
          void this.safeSend(
            session,
            TEXT.heartbeat(Math.round((Date.now() - startedAt) / 1000)),
            session.messageId,
          )
        }, intervalMs)
        heartbeatHandle.unref?.()
      }

      const lines = [
        `echo ${markers.begin}`,
        command,
        getExitCodeCommand(entry.shell.kind, markers.exit),
        `echo ${markers.cwd}`,
        getCwdCommand(entry.shell.kind),
        `echo ${markers.end}`,
      ]

      try {
        proc.stdin.write(iconv.encode(`${lines.join('\n')}\n`, encoding))
      } catch (error) {
        errorMessage = getErrorMessage(error)
        finish()
      }
    })
  }

  private recordHistory(key: string, result: ExecResult): void {
    const list = this.histories.get(key) ?? []
    list.push({
      command: this.preview(result.command),
      at: Date.now(),
      exitCode: result.exitCode,
      durationMs: result.durationMs,
      timedOut: result.timedOut,
    })
    while (list.length > HISTORY_LIMIT) list.shift()
    this.histories.set(key, list)
  }

  private preview(command: string): string {
    const oneLine = redactSensitive(command.replace(/\s+/g, ' ').trim())
    return oneLine.length > COMMAND_PREVIEW_LENGTH
      ? `${oneLine.slice(0, COMMAND_PREVIEW_LENGTH)}…`
      : oneLine
  }

  private async safeSend(
    session: Session,
    text: string,
    quoteId?: string,
  ): Promise<void> {
    try {
      await session.send(
        quoteId
          ? h('fragment', h('quote', { id: quoteId }), h.text(text))
          : h.text(text),
      )
    } catch (error) {
      this.logger.debug(`[消息] 发送消息失败: ${getErrorMessage(error)}`)
    }
  }
}
