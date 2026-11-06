import { spawn, type ChildProcessWithoutNullStreams } from 'child_process'
import fs from 'fs'
import path from 'path'
import iconv from 'iconv-lite'
import type { Context, Session } from 'koishi'
import type { ResolvedConfig } from '../config'
import { PID_DIR, TEXT } from '../constants'
import { fallbackEncoding, probeEncoding } from '../core/encoding'
import { buildEnv } from '../core/env'
import { getInitCommand, resolveShell } from '../core/shell'
import type { LoggerLike, ResolvedShell, SessionEntry } from '../types'
import { ShellError, getErrorMessage } from '../utils'

function isProcessAlive(pid: number): boolean {
  try {
    process.kill(pid, 0)
    return true
  } catch (error) {
    return (error as NodeJS.ErrnoException).code === 'EPERM'
  }
}

async function killProcessTree(pid: number, logger: LoggerLike): Promise<void> {
  if (!Number.isInteger(pid) || pid <= 0) return
  logger.debug(`[进程] 开始终止进程树: pid=${pid}`)

  if (process.platform === 'win32') {
    await new Promise<void>((resolve) => {
      const proc = spawn('taskkill', ['/PID', String(pid), '/T', '/F'], {
        windowsHide: true,
        stdio: 'ignore',
      })
      const timer = setTimeout(() => {
        proc.kill()
        try {
          process.kill(pid)
        } catch {
          // 进程可能已经退出。
        }
        resolve()
      }, 3000)
      proc.on('error', (error) => {
        clearTimeout(timer)
        logger.debug(`[进程] taskkill 启动失败: ${getErrorMessage(error)}`)
        try {
          process.kill(pid)
        } catch {
          // 进程可能已经退出。
        }
        resolve()
      })
      proc.on('close', (code) => {
        clearTimeout(timer)
        logger.debug(`[进程] taskkill 结束: pid=${pid}，退出码 ${code ?? '未知'}`)
        if (code !== 0) {
          try {
            process.kill(pid)
          } catch {
            // 进程可能已经退出，或当前进程没有权限。
          }
        }
        resolve()
      })
    })
    return
  }

  try {
    process.kill(-pid, 'SIGKILL')
  } catch {
    try {
      process.kill(pid, 'SIGKILL')
    } catch (error) {
      logger.debug(`[进程] 终止进程失败: pid=${pid}，${getErrorMessage(error)}`)
    }
  }
}

export class SessionManager {
  private readonly sessions = new Map<string, SessionEntry>()
  private readonly stopping = new Map<number, Promise<void>>()
  private readonly encodingCache = new Map<string, Promise<string | undefined>>()
  private readonly warnedShells = new Set<string>()
  private readonly pidDir: string
  private readonly pidFile: string

  constructor(
    private readonly ctx: Context,
    private readonly config: ResolvedConfig,
    private readonly logger: LoggerLike,
  ) {
    this.pidDir = path.resolve(ctx.baseDir, PID_DIR)
    this.pidFile = path.join(this.pidDir, `${process.pid}.json`)
    if (config.cleanupOrphans) void this.cleanupOrphans()
  }

  key(session: Session): string | null {
    const raw =
      this.config.sessionScope === 'channel'
        ? session.channelId || session.userId
        : session.userId
    if (!raw?.trim()) return null
    const platform = (session.platform ?? 'unknown').trim() || 'unknown'
    return `${platform}:${raw.trim()}`
  }

  get(key: string): SessionEntry | undefined {
    return this.sessions.get(key)
  }

  list(): SessionEntry[] {
    return Array.from(this.sessions.values())
  }

  async getOrCreate(key: string, session: Session): Promise<SessionEntry> {
    const existing = this.sessions.get(key)
    if (existing) {
      existing.session = session
      existing.lastUsedAt = Date.now()
      return existing
    }
    return this.create(key, session)
  }

  setBusy(key: string, busy: boolean): void {
    const entry = this.sessions.get(key)
    if (!entry) return
    entry.busy = busy
    entry.lastUsedAt = Date.now()
    if (busy) this.pauseIdle(key)
    else this.armIdle(entry)
  }

  pauseIdle(key: string): void {
    const entry = this.sessions.get(key)
    if (!entry?.idleTimer) return
    clearTimeout(entry.idleTimer)
    entry.idleTimer = undefined
  }

  destroy(key: string, fromClose = false): Promise<void> {
    const entry = this.sessions.get(key)
    if (!entry) {
      this.logger.debug(`[会话] 销毁跳过: key=${key}，原因=会话不存在`)
      return Promise.resolve()
    }
    this.logger.debug(`[会话] 销毁会话: key=${key}，pid=${entry.pid}，fromClose=${fromClose}`)

    const pending = this.stopping.get(entry.pid)
    if (pending) return pending

    const task = (async () => {
      if (this.sessions.get(key) === entry) this.sessions.delete(key)
      if (entry.idleTimer) clearTimeout(entry.idleTimer)
      if (!fromClose) await killProcessTree(entry.pid, this.logger)
      await this.savePids()
    })()

    this.stopping.set(entry.pid, task)
    return task.finally(() => {
      this.stopping.delete(entry.pid)
    })
  }

  async dispose(): Promise<void> {
    const keys = Array.from(this.sessions.keys())
    this.logger.debug(`[会话] dispose 开始: sessions=${keys.join(',') || '无'}`)
    await Promise.all(keys.map((key) => this.destroy(key)))
    await Promise.all(Array.from(this.stopping.values()))
    this.logger.debug('[会话] dispose 完成')
    try {
      await fs.promises.unlink(this.pidFile)
    } catch {
      // PID 文件可能不存在。
    }
  }

  private armIdle(entry: SessionEntry): void {
    if (!this.config.enableSessionTimeout) return
    if (entry.idleTimer) clearTimeout(entry.idleTimer)
    entry.idleTimer = setTimeout(() => {
      if (entry.busy) {
        this.armIdle(entry)
        return
      }
      if (entry.session) {
        void entry.session
          .send(TEXT.sessionClosedIdle)
          .catch((error) => this.logger.debug(`[会话] 发送关闭提示失败: ${getErrorMessage(error)}`))
      }
      void this.destroy(entry.key)
    }, this.config.sessionTimeout * 60_000)
    entry.idleTimer.unref?.()
  }

  private resolveCwd(): string {
    const root = this.config.root?.trim()
    const cwd = root ? path.resolve(this.ctx.baseDir, root) : this.ctx.baseDir
    try {
      if (fs.statSync(cwd).isDirectory()) return cwd
    } catch {
      // 下面统一回退并记录日志。
    }
    this.logger.warn(`[配置] ${TEXT.rootInvalid(cwd)}`)
    return this.ctx.baseDir
  }

  private async resolveEncoding(shell: ResolvedShell): Promise<string> {
    if (this.config.defaultEncoding !== 'auto') {
      const encoding = this.config.defaultEncoding
      if (iconv.encodingExists(encoding)) return encoding
      this.logger.warn(
        `[编码] 默认编码不受支持: ${encoding}，已回退到 ${fallbackEncoding()}。`,
      )
      return fallbackEncoding()
    }

    const cached = this.encodingCache.get(shell.path)
    if (cached) return (await cached) ?? fallbackEncoding()

    const probe = probeEncoding(shell).catch(() => undefined)
    this.encodingCache.set(shell.path, probe)
    return (await probe) ?? fallbackEncoding()
  }

  private async create(key: string, session: Session): Promise<SessionEntry> {
    if (this.sessions.size >= this.config.maxSessions) {
      throw new ShellError(TEXT.sessionLimit(this.config.maxSessions))
    }

    const shell = resolveShell(this.config.shell)
    if (shell.kind === 'other' && !this.warnedShells.has(shell.path)) {
      this.warnedShells.add(shell.path)
      this.logger.warn(`[会话] ${TEXT.shellKindUnknown}`)
    }
    const encoding = await this.resolveEncoding(shell)
    const cwd = this.resolveCwd()

    const proc: ChildProcessWithoutNullStreams = spawn(shell.path, shell.args, {
      cwd,
      env: buildEnv(this.config),
      windowsHide: true,
      detached: process.platform !== 'win32',
      stdio: ['pipe', 'pipe', 'pipe'],
    }) as ChildProcessWithoutNullStreams

    if (!proc.stdout || !proc.stderr || !proc.stdin) {
      proc.kill()
      throw new ShellError(TEXT.spawnFailed(shell.path, TEXT.pipeUnavailable))
    }

    await new Promise<void>((resolve, reject) => {
      const onSpawn = () => {
        cleanup()
        resolve()
      }
      const onError = (error: Error) => {
        cleanup()
        reject(new ShellError(TEXT.spawnFailed(shell.path, error.message)))
      }
      const cleanup = () => {
        proc.off('spawn', onSpawn)
        proc.off('error', onError)
      }
      proc.once('spawn', onSpawn)
      proc.once('error', onError)
    })

    if (!proc.pid) {
      proc.kill()
      throw new ShellError(TEXT.spawnFailed(shell.path, TEXT.pidUnavailable))
    }

    const entry: SessionEntry = {
      key,
      process: proc,
      pid: proc.pid,
      shell,
      encoding,
      createdAt: Date.now(),
      lastUsedAt: Date.now(),
      busy: false,
      session,
    }

    this.sessions.set(key, entry)
    proc.on('error', (error) => {
      this.logger.warn(`[进程] Shell 进程异常: ${getErrorMessage(error)}。`)
    })
    proc.on('close', () => this.handleClose(key, entry))

    try {
      const init = getInitCommand(shell.kind)
      if (init) proc.stdin.write(init)
    } catch (error) {
      await this.destroy(key)
      throw new ShellError(
        TEXT.spawnFailed(shell.path, getErrorMessage(error)),
      )
    }

    await this.savePids()
    this.armIdle(entry)
    this.logger.debug(
      `[会话] 创建会话: key=${key}，pid=${entry.pid}，shell=${shell.path}，encoding=${encoding}`,
    )
    return entry
  }

  private handleClose(key: string, entry: SessionEntry): void {
    if (this.sessions.get(key) !== entry) return
    this.sessions.delete(key)
    if (entry.idleTimer) clearTimeout(entry.idleTimer)
    void this.savePids()
  }

  private async savePids(): Promise<void> {
    try {
      await fs.promises.mkdir(this.pidDir, { recursive: true })
      const data = {
        ownerPid: process.pid,
        sessions: Array.from(this.sessions.values()).map((entry) => ({
          pid: entry.pid,
          key: entry.key,
          shell: entry.shell.path,
        })),
      }
      await fs.promises.writeFile(this.pidFile, JSON.stringify(data, null, 2), 'utf8')
    } catch (error) {
      this.logger.debug(`[进程] 保存 PID 文件失败: ${getErrorMessage(error)}`)
    }
  }

  private async cleanupOrphans(): Promise<void> {
    let files: string[]
    try {
      files = await fs.promises.readdir(this.pidDir)
    } catch {
      return
    }

    for (const file of files) {
      if (!file.endsWith('.json')) continue
      const full = path.join(this.pidDir, file)
      if (path.resolve(full) === path.resolve(this.pidFile)) continue

      try {
        const raw = await fs.promises.readFile(full, 'utf8')
        const data = JSON.parse(raw) as {
          ownerPid?: number
          sessions?: { pid?: number }[]
        }
        if (typeof data.ownerPid === 'number' && isProcessAlive(data.ownerPid)) {
          continue
        }
        for (const item of data.sessions ?? []) {
          if (typeof item.pid === 'number') {
            await killProcessTree(item.pid, this.logger)
          }
        }
        await fs.promises.unlink(full)
        this.logger.info(`[进程] 已清理残留进程文件: ${file}`)
      } catch (error) {
        this.logger.debug(`[进程] 清理残留进程失败: ${getErrorMessage(error)}`)
      }
    }
  }
}
