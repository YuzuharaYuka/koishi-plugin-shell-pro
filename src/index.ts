import type { Context } from 'koishi'
import { Config, resolveConfig } from './config'
import { LOGGER_NAME, PLUGIN_NAME, TEXT } from './constants'
import { registerShellCommands } from './handlers/shell'
import { Executor } from './services/executor'
import { SessionManager } from './services/session-manager'

export const name = PLUGIN_NAME
export const inject = ['database']
export { Config }
export const usage = TEXT.usage

export function apply(ctx: Context, config: Config): void {
  const logger = ctx.logger(LOGGER_NAME)
  const resolved = resolveConfig(config, logger)

  if (resolved.inheritEnv) logger.warn(`[安全] ${TEXT.envWarning}`)
  if (resolved.timeout === 0) logger.warn(`[执行] ${TEXT.noTimeoutWarning}`)
  if (resolved.whitelist.length === 0) logger.warn(`[安全] ${TEXT.emptyWhitelistWarning}`)
  if (resolved.baseAuthority <= 2) logger.warn(`[安全] ${TEXT.lowAuthorityWarning}`)
  if (resolved.debug) logger.warn(`[调试] ${TEXT.debugWarning}`)

  const manager = new SessionManager(ctx, resolved, logger)
  const executor = new Executor(ctx, manager, resolved, logger)

  registerShellCommands(ctx, manager, executor, resolved, logger)

  ctx.on('dispose', () => manager.dispose())
}
