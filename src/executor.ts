// src/executor.ts
import { Context, h, Element, Session, Service } from 'koishi'
import iconv from 'iconv-lite'
import { v4 as uuidv4 } from 'uuid'
import { Config } from './config'
import { SessionManager, ShellSession } from './session'

export class Executor extends Service {
  private encodingMap: Map<string, string>

  static inject = ['sessionManager']

  constructor(ctx: Context, public config: Config) {
    super(ctx, 'executor', true)
    
    this.ctx.on('ready', () => this.updateMaps())
    this.ctx.on('config', () => this.updateMaps())
  }
  
  private updateMaps() {
    this.encodingMap = new Map(this.config.commandEncodings?.map(item => [item.key, item.value]))
  }

  public async run(command: string, session: Session): Promise<void> {
    const sessionId = this.ctx.sessionManager.getSessionId(session)
    let currentSession = this.ctx.sessionManager.get(sessionId)
    if (!currentSession) {
      currentSession = await this.ctx.sessionManager.create(sessionId)
    }

    this.ctx.sessionManager.resetTimeout(sessionId, () => {
      session.send('Shell 会话因长时间无操作已自动关闭。')
    })

    const commandPrefix = command.trim().split(/\s+/)[0]
    const activeEncoding = this.encodingMap.get(commandPrefix) || this.config.defaultEncoding
    if (!iconv.encodingExists(activeEncoding)) {
      await session.send(`错误: 为命令 "${commandPrefix}" 配置的编码 "${activeEncoding}" 不受支持。`)
      return
    }

    const feedbackMessageIds = await session.send(`[执行中] 正在执行: ${command}`)
    const feedbackMessageId = feedbackMessageIds?.[0]

    return new Promise<void>((resolve) => {
      this.executeInProcess(currentSession, command, activeEncoding, async (output) => {
        if (!this.config.forwardOutput) {
          const finalMessage = h('fragment', [
            h('quote', { id: feedbackMessageId }),
            output,
          ])
          await session.send(finalMessage)
        } else {
          const MAX_CHARS_PER_CHUNK = 4000
          const MAX_CHUNKS_PER_FORWARD = 4
          // [修复] 将 session.bot.username 修改为 session.bot.user?.name
          const botUser = { userId: session.bot.selfId, nickname: session.bot.user?.name || session.bot.selfId }

          const allChunks: string[] = []
          for (let i = 0; i < output.length; i += MAX_CHARS_PER_CHUNK) {
            allChunks.push(output.slice(i, i + MAX_CHARS_PER_CHUNK))
          }

          if (allChunks.length <= MAX_CHUNKS_PER_FORWARD) {
            const messageElements = allChunks.map((chunk, index) => 
              h('message', botUser, `[分片 ${index + 1}/${allChunks.length}]\n\n${chunk}`)
            )
            const figure = h('figure', ...messageElements)
            await session.send(figure)
          } else {
            const totalForwards = Math.ceil(allChunks.length / MAX_CHUNKS_PER_FORWARD)
            for (let i = 0; i < totalForwards; i++) {
              const start = i * MAX_CHUNKS_PER_FORWARD
              const end = start + MAX_CHUNKS_PER_FORWARD
              const forwardChunkGroup = allChunks.slice(start, end)

              const messageElements = forwardChunkGroup.map((chunk, index) => {
                const chunkIndex = start + index + 1
                return h('message', botUser, `[分片 ${chunkIndex}/${allChunks.length}]\n\n${chunk}`)
              })

              const figure = h('figure', ...messageElements)
              await session.send(`内容过长，已分多条转发消息发送 (${i + 1}/${totalForwards})`)
              await session.send(figure)
              await new Promise(res => setTimeout(res, 500))
            }
          }
        }
        resolve()
      })
    })
  }

  private _parseOutput(stdoutBuffers: Buffer[], stderrBuffers: Buffer[], encoding: string, boundaryId: string): { rawStdout: string, stderr: string, cwd: string } {
    const fullStdoutString = iconv.decode(Buffer.concat(stdoutBuffers), encoding)
    const fullStderrString = iconv.decode(Buffer.concat(stderrBuffers), encoding).trim()

    const boundaryIndex = fullStdoutString.lastIndexOf(boundaryId)
    const rawStdoutContent = boundaryIndex !== -1 ? fullStdoutString.substring(0, boundaryIndex) : fullStdoutString
    
    const stdoutLines = rawStdoutContent.split(/\r?\n/)
    let cwd = '未知路径'
    for (let i = stdoutLines.length - 1; i >= 0; i--) {
      const trimmedLine = stdoutLines[i].trim()
      if (trimmedLine) {
        cwd = trimmedLine
        stdoutLines.splice(i, 1)
        break
      }
    }
    
    return {
      rawStdout: stdoutLines.join('\n').trim(),
      stderr: fullStderrString,
      cwd,
    }
  }

  private _formatMessage(stdout: string, stderr: string, cwd: string, isTimeout: boolean): string {
    let output = stdout
    if (stderr) {
      output += `\n\n[STDERR]:\n${stderr}`
    }

    if (isTimeout && !output) {
      output = `[命令执行超时 (${this.config.timeout / 1000} 秒)]`
    } else if (!output) {
      output = '[无输出内容]'
    }

    if (this.config.maxOutputLength > 0 && output.length > this.config.maxOutputLength) {
      output = output.slice(0, this.config.maxOutputLength) + `\n... (输出过长，已被截断以保护内存)`
    }

    return `${output}\n\n[当前路径]: ${cwd}`
  }

  private executeInProcess(
    shellSession: ShellSession,
    command: string,
    encoding: string,
    onComplete: (output: string) => void,
  ) {
    const stdoutBuffers: Buffer[] = []
    const stderrBuffers: Buffer[] = []
    const boundaryId = uuidv4()
    const boundaryBuffer = iconv.encode(boundaryId, encoding)

    let isFinished = false
    
    const timeoutHandle = setTimeout(() => {
      if (isFinished) return
      this.logger.warn(`Command timed out after ${this.config.timeout}ms: ${command}`)
      cleanupAndResolve(true)
    }, this.config.timeout)

    const cleanupAndResolve = (isTimeout = false) => {
      if (isFinished) return
      isFinished = true
      
      clearTimeout(timeoutHandle)

      shellSession.process.stdout.removeListener('data', onStdout)
      shellSession.process.stderr.removeListener('data', onStderr)

      const { rawStdout, stderr, cwd } = this._parseOutput(stdoutBuffers, stderrBuffers, encoding, boundaryId)
      const finalMessage = this._formatMessage(rawStdout, stderr, cwd, isTimeout)
      
      onComplete(finalMessage)
    }

    const onStdout = (data: Buffer) => {
      stdoutBuffers.push(data)
      if (Buffer.concat(stdoutBuffers).includes(boundaryBuffer)) {
        cleanupAndResolve()
      }
    }

    const onStderr = (data: Buffer) => {
      stderrBuffers.push(data)
    }

    shellSession.process.stdout.on('data', onStdout)
    shellSession.process.stderr.on('data', onStderr)

    const writeToStdin = (str: string) => {
      const buffer = iconv.encode(str, encoding)
      shellSession.process.stdin.write(buffer)
    }

    const cwdCommand = this.ctx.sessionManager.getCwdCommand()
    const boundaryCommand = `echo ${boundaryId}`

    if (this.config.debug) this.logger.info(`[DEBUG] Executing command for session ${shellSession.pid}: ${JSON.stringify(command)}`)
    
    writeToStdin(`${command}\n`)
    writeToStdin(`${cwdCommand}\n`)
    writeToStdin(`${boundaryCommand}\n`)
  }
}