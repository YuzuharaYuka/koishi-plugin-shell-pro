// src/commands.ts
import { Context } from 'koishi'
import { Config } from './config'
import { expandAlias, validateCommand } from './utils'

export const inject = ['executor', 'sessionManager']

export function apply(ctx: Context, config: Config) {
  const logger = ctx.logger('shell-pro')
  let aliasMap = new Map(config.aliases?.map(item => [item.key, item.value]))

  ctx.on('config', () => {
    logger.debug('Configuration updated, reloading alias map.')
    aliasMap = new Map(config.aliases?.map(item => [item.key, item.value]))
  })
  
  // [修复] 移除中间件，将别名逻辑放回 action

  ctx.command('shell <command:text>', { authority: 1 })
    .userFields(['authority'])
    .action(async ({ session }, command) => {
      if (!command) return '请输入要执行的命令。'

      // [修复] 在 action 内部首先进行别名展开
      const expandedCommand = expandAlias(command, aliasMap)
      if (command !== expandedCommand) {
        logger.debug(`Alias expanded: "${command}" -> "${expandedCommand}"`)
        command = expandedCommand
      }

      if (command.trim().toLowerCase() === 'exit') {
        const sessionId = ctx.sessionManager.getSessionId(session)
        await ctx.sessionManager.destroy(sessionId)
        return 'Shell 会话已关闭。'
      }

      const isSuperuser = config.superuserWhitelist?.some(user => 
        user.platform.trim() === session.platform && user.userId.trim() === session.userId
      ) ?? false

      if (!isSuperuser) {
        if ((session.user?.authority ?? 0) < config.baseAuthority) {
          return session.text('internal.low-authority')
        }
        
        const { error } = validateCommand(command, config);
        if (error) {
          return error
        }
      }
      
      // [修复] await 调用，并且不再有返回值
      await ctx.executor.run(command, session)
    })
}