# koishi-plugin-shell-pro

在聊天中执行服务器命令，并为每个用户或频道保留一个 Shell 会话。`cd`、环境变量和命令历史会在多次调用间保持。

> **安全提示**：插件不是沙箱。Shell 以 Koishi 进程权限运行，请限制 `baseAuthority`、`whitelist` 与 `superuserWhitelist`。

## 安装

```bash
yarn add koishi-plugin-shell-pro
```

```yaml
plugins:
  shell-pro:
    baseAuthority: 4
```

需要 `database` 服务，用于读取用户 `authority`。

## 指令

| 指令 | 说明 | 权限 |
| --- | --- | --- |
| `shell <命令>` | 执行命令 | `authority >= baseAuthority` 或超级用户 |
| `shell.exit` | 关闭当前会话 | 同上 |
| `shell.list` | 查看活跃会话 | 管理员或超级用户 |
| `shell.kill <会话或PID>` | 关闭指定会话 | 管理员或超级用户 |
| `shell.killall` | 关闭全部会话 | 管理员或超级用户 |
| `shell.history [数量]` | 查看当前会话记录，默认 10 条 | 会话所属用户 |

非超级用户只能执行单条命令，并受白名单限制；白名单为空时不限制。超级用户不受白名单、命令链与限流限制。

```text
shell git status
shell cd /path/to/project
shell npm run build
shell.history 5
```

别名值可用 `{args}` 接收参数：

```yaml
aliases:
  - key: gs
    value: git status {args}
```

## 配置

### 基础

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `shell` | 平台默认 | Shell 或可执行文件；可选 `cmd.exe`、`powershell.exe`、`pwsh`、`bash`、`sh`、`zsh`、`fish` 或绝对路径 |
| `sessionScope` | `user` | `user` 每人独立；`channel` 同频道共享 |
| `root` | 空 | 起始目录，相对 Koishi 根目录；不是沙箱 |

### 别名

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `aliases` | 平台默认 | `{ key, value }` 列表；`value` 可用 `{args}` |

### 会话

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `enableSessionTimeout` | `true` | 是否启用空闲关闭 |
| `sessionTimeout` | `30` | 空闲分钟数，1–1440 |
| `maxSessions` | `10` | 最多会话数，1–100 |
| `queueLimit` | `3` | 每会话排队上限；`0` 表示不排队 |

### 执行

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `timeout` | `60000` | 单条命令超时毫秒数；`0` 表示不超时 |
| `onTimeout` | `restart` | `restart` 重启会话；`interrupt` 发送 Ctrl+C（实验性） |
| `commandTimeouts` | `[]` | `{ key, value }` 列表；按命令覆盖超时，`0` 表示不超时 |
| `heartbeatInterval` | `0` | 无输出时的心跳间隔秒数；`0` 表示关闭 |

### 输出

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `mergeForward` | `true` | 支持的平台始终合并转发；否则纯文本分段 |
| `chunkSize` | `0` | 自动分段阈值；`0` 使用平台默认，实际不超过平台上限 |
| `maxOutputLength` | `16384` | 聊天展示字符上限；`0` 表示不截断 |
| `maxOutputBytes` | `1048576` | stdout + stderr 合计字节上限；超限终止命令并重启会话 |
| `stripAnsi` | `true` | 移除 ANSI 颜色与光标控制序列 |

在支持的平台上，开启 `mergeForward` 后短输出也会走合并转发；`chunkSize` 只决定何时拆段，不影响是否转发。每 99 段合并为一条转发消息，超过 99 段继续发送下一条。

### 权限

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `baseAuthority` | `4` | 非超级用户执行命令所需的最低 authority |
| `whitelist` | 平台默认 | 非超级用户可执行的命令；只匹配首词 |
| `superuserWhitelist` | `[]` | `{ platform, userId }` 列表；不受白名单、命令链与限流限制 |

### 限流与审计

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `rateLimitWindow` | `60` | 限流窗口秒数；`0` 表示关闭 |
| `rateLimitMax` | `10` | 窗口内最多执行次数；`0` 表示不限制 |
| `auditLog` | `true` | 记录用户、命令、退出码与耗时；不记录输出 |

### 编码

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `defaultEncoding` | `auto` | `auto` 自动探测；Windows 探测代码页，macOS/Linux 用 UTF-8 |
| `commandEncodings` | 平台默认 | `{ key, value }` 列表；按命令覆盖编码 |

### 环境

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `env` | `{}` | 追加或覆盖子进程环境变量；默认继承范围不变 |
| `inheritEnv` | `false` | 继承 Koishi 进程的全部环境变量；可能暴露密钥 |
| `cleanupOrphans` | `false` | 启动时清理已退出实例留下的 Shell 进程 |

### 调试

| 配置项 | 默认值 | 说明 |
| --- | --- | --- |
| `debug` | `false` | 记录命令、会话与 cwd 细节 |

## 输出上限

`maxOutputLength` 与 `maxOutputBytes` 作用不同：

- `maxOutputLength` 只控制聊天中显示的字符数。超出后截断并提示，命令继续执行。用于防止刷屏。
- `maxOutputBytes` 控制内存：stdout 与 stderr 的合计字节数超过后，插件截断输出、终止命令并重启会话。默认 1 MB；机器内存紧张时可调低，构建或日志较多时可调高。

## 限流与审计

`rateLimitWindow` 与 `rateLimitMax` 组成滑动窗口限流：例如 `60` 秒内最多 `10` 次。限流按会话（用户或频道）统计，只作用于非超级用户。`0` 表示关闭对应限制。

`auditLog` 在 info 日志中记录用户、脱敏后的命令、退出码与耗时，不记录命令输出。用于追踪执行记录；如果命令本身包含敏感信息，可关闭。

## 环境变量

默认只传递 `PATH`、`HOME`、`TEMP` 等基础变量，并补充 `NO_COLOR=1`、`GIT_PAGER=cat` 等非交互设置。`env` 用于追加或覆盖：

```yaml
env:
  JAVA_HOME: D:\Java\jdk-21
  HTTP_PROXY: http://127.0.0.1:7890
  NO_PROXY: localhost,127.0.0.1
```

`env` 不会改变默认继承范围。需要完整继承 Koishi 环境时设置 `inheritEnv: true`，这会把数据库密码、API Key 等一并交给 Shell。配置面板会隐藏 `env` 的值，但子进程仍能读取；隐藏只影响展示，不改变权限。

## 超时与不超时

- `timeout: 0`：所有命令都不超时。
- `commandTimeouts`：按命令覆盖，优先级更高；`0` 表示该命令不超时。

```yaml
timeout: 60000
commandTimeouts:
  - key: npm
    value: 0
  - key: git
    value: 300000
```

默认 `onTimeout: restart`：超时后返回已捕获的输出，然后终止整棵进程树并重建会话。`interrupt` 只发送 Ctrl+C，程序不响应时仍可能输出错位。

## 编码

Windows 原生工具通常按控制台 OEM 代码页输出；macOS/Linux 通常使用 UTF-8。插件会自动探测 Windows 代码页。仍有个别命令乱码时，用 `commandEncodings` 指定，例如 `ping` 使用 `gbk`。`chcp 65001` 不会改变已启动工具的输出编码。

## 平台

- Windows：默认 `cmd.exe`，可选 `powershell.exe`、`pwsh`、Git Bash。
- macOS：默认 `zsh`，可选 `bash`、`sh`。
- Linux：默认 `bash`，可选 `sh`、`zsh`、`fish`。

默认 Shell、别名、白名单与编码按**运行 Koishi 的主机**选择，不按聊天平台选择。显式配置优先。

## 从 1.x 迁移

- 版本变为 `2.0.0`，插件名统一为 `shell-pro`。
- `encoding` 已移除，改用 `defaultEncoding`。
- `forwardOutput` 已移除，改用 `mergeForward`。
- 新增 `chunkSize`，控制自动分段的字符阈值。
- 默认超时处理改为 `restart`：超时后会话会重建。
- 默认不继承全部环境变量；需要旧行为时设置 `inheritEnv: true`。
- 移除 `uuid` 与 `@koishijs/plugin-admin` 依赖。

## 已知限制

- `root` 不是文件系统沙箱。
- 不支持 PTY，`vim`、`top` 等全屏交互程序无法正常使用。
- 合并转发目前只在 OneBot 适配器启用。
- `onTimeout: interrupt` 依赖程序响应 Ctrl+C，可能仍有输出错位。
