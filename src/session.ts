// src/session.ts
import { ChildProcess, spawn, SpawnOptions } from 'child_process'
import { Context, Service, Session } from 'koishi'
import path from 'path'
import fs from 'fs/promises'
import { Config } from './config'

export interface ShellSession {
  process: ChildProcess
  pid: number
  timeout: NodeJS.Timeout
}

export class SessionManager extends Service {
  private sessions = new Map<string, ShellSession>()
  private pidFilePath: string

  constructor(ctx: Context, public config: Config) {
    super(ctx, 'sessionManager', true)
    this.pidFilePath = path.resolve(ctx.baseDir, 'temp', '.shell-pids.json')
  }

  getSessionId(session: Session): string {
    const key = this.config.sessionScope === 'user' ? session.userId : session.channelId
    if (this.config.debug) this.logger.info(`[DEBUG] Session scope is "${this.config.sessionScope}", generated session ID: ${key}`)
    return key
  }

  get(sessionId: string): ShellSession | undefined {
    return this.sessions.get(sessionId)
  }

  public getCwdCommand(): string {
    const shellLower = this.config.shell.toLowerCase()
    if (shellLower.includes('cmd.exe')) {
      return 'echo %CD%'
    } else if (shellLower.includes('powershell.exe') || shellLower.includes('pwsh.exe')) {
      return 'Write-Output $PWD.Path'
    } else {
      return 'pwd'
    }
  }

  async create(sessionId: string): Promise<ShellSession> {
    const spawnOptions: SpawnOptions = {
      cwd: path.resolve(this.ctx.baseDir, this.config.root),
      windowsHide: true,
    }
    
    const shellPath = this.config.shell
    const shellLower = shellPath.toLowerCase()
    let newProcess: ChildProcess;

    if (shellLower.includes('powershell.exe') || shellLower.includes('pwsh.exe')) {
      newProcess = spawn(shellPath, ['-NoLogo', '-NoExit', '-Command', '-'], spawnOptions)
    } else if (shellLower.includes('cmd.exe')) {
      newProcess = spawn(shellPath, ['/Q', '/D'], spawnOptions)
      newProcess.stdin.write('@echo off\n'); 
    } else {
      newProcess = spawn(shellPath, [], spawnOptions)
    }

    if (this.config.debug) this.logger.info(`[DEBUG] Created new shell process with PID: ${newProcess.pid}`)

    const newSession: ShellSession = {
      process: newProcess, pid: newProcess.pid, timeout: null,
    }
    this.sessions.set(sessionId, newSession)
    await this.savePids()

    newProcess.on('error', (err) => {
      this.logger.error(`Shell process error for session ${sessionId}:`, err)
    })
    newProcess.on('close', (code) => {
      if (this.config.debug) this.logger.info(`[DEBUG] Shell process for session ${sessionId} closed with code ${code}.`)
      this.destroy(sessionId, true)
    })

    return newSession
  }
  
  async destroy(sessionId: string, fromCloseEvent = false): Promise<void> {
    if (!this.sessions.has(sessionId)) return;
    const session = this.sessions.get(sessionId)
    clearTimeout(session.timeout)
    if (!fromCloseEvent) {
      session.process.kill()
    }
    this.sessions.delete(sessionId)
    await this.savePids()
    if (this.config.debug) this.logger.info(`[DEBUG] Destroyed session ${sessionId} (PID: ${session.pid}).`)
  }

  resetTimeout(sessionId: string, onTimeout: () => void): void {
    // [修复] 增加超时开关判断
    if (!this.config.enableSessionTimeout) return;

    const session = this.sessions.get(sessionId)
    if (session) {
      clearTimeout(session.timeout)
      const timeoutMs = this.config.sessionTimeout * 60 * 1000
      session.timeout = setTimeout(() => {
        this.logger.info(`Session ${sessionId} (PID: ${session.pid}) timed out. Terminating.`)
        this.destroy(sessionId)
        onTimeout()
      }, timeoutMs)
      if (this.config.debug) this.logger.info(`[DEBUG] Reset timeout for session ${sessionId} to ${this.config.sessionTimeout} minutes.`)
    }
  }
  
  async cleanupOrphans(): Promise<void> {
    this.logger.info('Checking for orphan shell processes...')
    try {
      const pids = JSON.parse(await fs.readFile(this.pidFilePath, 'utf-8'))
      let cleanedCount = 0
      for (const pid of pids) {
        try {
          process.kill(pid, 0); process.kill(pid)
          this.logger.warn(`Cleaned up orphan process with PID: ${pid}`)
          cleanedCount++
        } catch (e) { /* process does not exist */ }
      }
      if (cleanedCount > 0) this.logger.info(`Orphan cleanup finished. Cleaned ${cleanedCount} process(es).`)
      else this.logger.info('No orphan processes found.')
    } catch (e) {
      if (e.code !== 'ENOENT') this.logger.error('Error during orphan cleanup:', e)
    } finally {
      await this.savePids()
    }
  }
  
  async dispose(): Promise<void> {
    this.logger.info('Disposing all active shell sessions...')
    for (const sessionId of Array.from(this.sessions.keys())) {
      await this.destroy(sessionId)
    }
    this.logger.info('All shell sessions have been terminated.')
  }
  
  private async savePids(): Promise<void> {
    const pids = Array.from(this.sessions.values()).map(s => s.pid)
    try {
      await fs.mkdir(path.dirname(this.pidFilePath), { recursive: true })
      await fs.writeFile(this.pidFilePath, JSON.stringify(pids))
      if (this.config.debug) this.logger.info('[DEBUG] Updated active PID file.', pids)
    } catch (e) {
      this.logger.error('Failed to save PID file:', e)
    }
  }

  async start() {
    await this.cleanupOrphans()
  }

  async stop() {
    await this.dispose()
  }
}