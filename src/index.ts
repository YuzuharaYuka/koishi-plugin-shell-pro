// src/index.ts
import { Context } from 'koishi' 
import { Config } from './config'

import { SessionManager } from './session'
import { Executor } from './executor'
import * as commands from './commands'

export * from './config'

declare module 'koishi' {
  interface Context {
    executor: Executor
    sessionManager: SessionManager
  }
}

export const name = 'shell-pro-interactive'

export const inject = ['database']
export const using = ['admin']

export const usage = `
### 基础用法

基础语法为 \`shell <command>\`

- **执行简单命令**: \`shell echo hello\`
- **查看当前IP (Windows)**: \`shell ip\` (使用了内置别名)
- **返回上一级目录**: \`shell ..\` (使用了内置别名)
- **结束当前会话**: \`shell exit\`

---

### ⚠️ 安全警告 

本插件给予了 Koishi 用户在服务器上执行命令的能力，配置不当将带来 **安全风险**。为了服务器安全，请 **务必** 在插件配置中：

1.  **配置「命令白名单」**: 只允许安全可信任的命令。
2.  **谨慎添加「超级用户」**: 列表中的用户将 **无视所有限制**，可以执行任意命令。
3.  **设置合理的「基础权限」**: 配合admin插件使用。建议设置为 3 或 4，以防止普通用户（权限等级通常为 1）意外触发。

`

export function apply(ctx: Context, config: Config) {
  ctx.plugin(SessionManager, config)
  ctx.plugin(Executor, config)
  ctx.plugin(commands, config)
}