import type { Context, Session } from 'koishi'
import type { ResolvedConfig } from '../config'
import { HISTORY_LIMIT, TEXT } from '../constants'
import { expandAlias, validateCommand } from '../core/validate'
import { sendResult } from '../render/output'
import type { Executor } from '../services/executor'
import type { SessionManager } from '../services/session-manager'
import type { LoggerLike } from '../types'
import {
  ShellError,
  formatAge,
  formatDuration,
  getAuthority,
  getErrorMessage,
  isAdmin,
  isSuperuser,
  normalizeCommandName,
} from '../utils'

export function registerShellCommands(
  ctx: Context,
  manager: SessionManager,
  executor: Executor,
  config: ResolvedConfig,
  logger: LoggerLike,
): void {
  const aliasMap = new Map(
    config.aliases
      .filter((entry) => entry.key.trim())
      .map((entry) => [entry.key.trim().toLowerCase(), entry.value]),
  )
  const whitelist = new Set(
    config.whitelist
      .map((entry) => normalizeCommandName(entry.command))
      .filter(Boolean),
  )
  const canManage = (session: Session): boolean =>
    isAdmin(session) || isSuperuser(session, config)

  ctx
    .command('shell <command:text>', { authority: 1 })
    .userFields(['authority'])
    .usage(TEXT.commandUsage)
    .example('shell echo hello')
    .action(async ({ session }, command) => {
      if (!session) return
      if (!command?.trim()) return TEXT.emptyCommand

      const key = manager.key(session)
      if (!key) return TEXT.noUser

      const superuser = isSuperuser(session, config)
      const expanded = expandAlias(command.trim(), aliasMap)

      if (expanded.trim().toLowerCase() === 'exit') {
        await manager.destroy(key)
        return TEXT.sessionClosed
      }

      if (!superuser) {
        if (getAuthority(session) < config.baseAuthority) {
          return TEXT.authorityRequired(config.baseAuthority)
        }
        const validation = validateCommand(expanded, whitelist, false)
        if (!validation.ok) return validation.error
        if (!executor.checkRateLimit(key)) {
          return TEXT.rateLimited(config.rateLimitMax, config.rateLimitWindow)
        }
      }

      try {
        const result = await executor.run(session, expanded)
        await sendResult(session, result, config, logger)
      } catch (error) {
        if (error instanceof ShellError) return error.message
        logger.error(`[指令] 执行命令失败: ${getErrorMessage(error)}。`)
        return TEXT.executionFailed
      }
    })

  ctx
    .command('shell.exit', { authority: 1 })
    .userFields(['authority'])
    .usage(TEXT.exitUsage)
    .example('shell.exit')
    .action(async ({ session }) => {
      if (!session) return
      const key = manager.key(session)
      if (!key) return TEXT.noUser
      await manager.destroy(key)
      executor.clear(key)
      return TEXT.sessionClosed
    })

  ctx
    .command('shell.list', { authority: 1 })
    .userFields(['authority'])
    .usage(TEXT.listUsage)
    .example('shell.list')
    .action(({ session }) => {
      if (!session) return
      if (!canManage(session)) return TEXT.permission

      const entries = manager.list()
      if (entries.length === 0) return TEXT.listEmpty

      const lines = entries.map((entry) =>
        TEXT.listEntry(
          entry.key,
          entry.pid,
          entry.shell.path,
          formatAge(Date.now() - entry.lastUsedAt),
        ),
      )
      return `${TEXT.listHeader}\n${lines.join('\n')}`
    })

  ctx
    .command('shell.kill <target:string>', { authority: 1 })
    .userFields(['authority'])
    .usage(TEXT.killUsage)
    .example('shell.kill onebot:123456')
    .example('shell.kill 12345')
    .action(async ({ session }, target) => {
      if (!session) return
      if (!canManage(session)) return TEXT.permission

      const key = target?.trim()
      if (!key) return TEXT.killUsage
      const entry =
        manager.get(key) ?? manager.list().find((item) => String(item.pid) === key)
      if (!entry) return TEXT.sessionNotFound(key)
      await manager.destroy(entry.key)
      executor.clear(entry.key)
      return TEXT.sessionKilled(entry.key)
    })

  ctx
    .command('shell.killall', { authority: 1 })
    .userFields(['authority'])
    .usage(TEXT.killallUsage)
    .example('shell.killall')
    .action(async ({ session }) => {
      if (!session) return
      if (!canManage(session)) return TEXT.permission

      const count = manager.list().length
      if (count === 0) return TEXT.listEmpty
      await manager.dispose()
      executor.clear()
      return TEXT.killAll(count)
    })

  ctx
    .command('shell.history [count:number]', { authority: 1 })
    .userFields(['authority'])
    .usage(TEXT.historyUsage)
    .example('shell.history 5')
    .action(({ session }, count) => {
      if (!session) return

      const key = manager.key(session)
      if (!key) return TEXT.noUser

      const history = executor.getHistory(key)
      if (history.length === 0) return TEXT.historyEmpty

      const requested = Number.isFinite(count) ? Math.floor(count) : 10
      const size = Math.min(Math.max(requested, 1), HISTORY_LIMIT)
      const lines = history.slice(-size).map((entry) => {
        const time = new Date(entry.at).toTimeString().slice(0, 8)
        const code =
          entry.exitCode === null
            ? TEXT.unknownExitCode
            : String(entry.exitCode)
        return TEXT.historyEntry(
          time,
          entry.command,
          code,
          formatDuration(entry.durationMs),
        )
      })
      return `${TEXT.historyHeader}\n${lines.join('\n')}`
    })
}
