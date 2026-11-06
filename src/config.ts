import { Schema } from 'koishi'
import { defaultShell } from './core/shell'
import {
  DEFAULT_ALIASES,
  DEFAULT_COMMAND_ENCODINGS,
  DEFAULT_WHITELIST,
} from './constants'
import type { LoggerLike } from './types'

const ENCODING_OPTIONS = [
  'utf8',
  'gbk',
  'gb18030',
  'big5',
  'shift_jis',
  'euc-kr',
  'windows-1252',
  'windows-1251',
  'koi8-r',
]

const platformAliases = () => {
  if (process.platform === 'win32') return DEFAULT_ALIASES.win32
  if (process.platform === 'darwin') return DEFAULT_ALIASES.darwin
  return DEFAULT_ALIASES.default
}

const platformWhitelist = () => {
  if (process.platform === 'win32') return DEFAULT_WHITELIST.win32
  if (process.platform === 'darwin') return DEFAULT_WHITELIST.darwin
  return DEFAULT_WHITELIST.default
}

export interface KeyValueEntry {
  key: string
  value: string
}

export interface CommandTimeoutEntry {
  key: string
  value: number
}

export interface SuperuserEntry {
  platform: string
  userId: string
}

export interface Config {
  /** Shell 或可执行文件路径。 */
  shell?: string
  /** 会话范围：按用户或按频道。 */
  sessionScope?: 'user' | 'channel'
  /** Shell 起始目录，相对于 Koishi 根目录。 */
  root?: string

  /** 是否启用空闲超时。 */
  enableSessionTimeout?: boolean
  /** 空闲多少分钟后关闭会话。 */
  sessionTimeout?: number
  /** 最多同时保留的会话数。 */
  maxSessions?: number
  /** 每会话最多排队的命令数，0 表示不排队。 */
  queueLimit?: number

  /** 命令别名。 */
  aliases?: KeyValueEntry[]
  /** 单条命令的超时毫秒数，0 表示不超时。 */
  timeout?: number
  /** 超时后的处理方式。 */
  onTimeout?: 'restart' | 'interrupt'
  /** 按命令覆盖超时毫秒数。 */
  commandTimeouts?: CommandTimeoutEntry[]
  /** 命令无输出时的心跳间隔秒数，0 表示关闭。 */
  heartbeatInterval?: number

  /** 平台支持时是否合并为转发消息。 */
  mergeForward?: boolean
  /** 是否移除 ANSI 控制序列。 */
  stripAnsi?: boolean
  /** 单条消息最大字符数，0 表示平台默认值。 */
  chunkSize?: number
  /** 聊天中展示的最大字符数，0 表示不截断。 */
  maxOutputLength?: number
  /** stdout 与 stderr 的合计字节上限。 */
  maxOutputBytes?: number

  /** 非超级用户执行命令所需的最低 authority。 */
  baseAuthority?: 1 | 2 | 3 | 4
  /** 非超级用户可执行的命令白名单。 */
  whitelist?: { command: string }[]
  /** 不受白名单、命令链与限流限制的超级用户。 */
  superuserWhitelist?: SuperuserEntry[]

  /** 是否把执行记录写入 info 日志。 */
  auditLog?: boolean
  /** 限流窗口秒数，0 表示关闭。 */
  rateLimitWindow?: number
  /** 窗口内最多执行次数，0 表示不限制。 */
  rateLimitMax?: number

  /** 默认输出编码，auto 表示自动探测。 */
  defaultEncoding?: string
  /** 按命令覆盖输出编码。 */
  commandEncodings?: KeyValueEntry[]

  /** 追加或覆盖子进程环境变量。 */
  env?: Record<string, string>
  /** 是否继承 Koishi 进程的全部环境变量。 */
  inheritEnv?: boolean
  /** 启动时是否清理已退出实例留下的 Shell 进程。 */
  cleanupOrphans?: boolean

  /** 是否输出调试日志。 */
  debug?: boolean
}

export type ResolvedConfig = Required<Config>

export const Config: Schema<Config> = Schema.intersect([
  Schema.object({
    shell: Schema.union([
      Schema.const('cmd.exe').description('Windows 命令提示符'),
      Schema.const('powershell.exe').description('Windows PowerShell 5.x'),
      Schema.const('pwsh').description('PowerShell 7+'),
      Schema.const('pwsh.exe').description('PowerShell 7+（Windows）'),
      Schema.const('bash').description('Bash'),
      Schema.const('sh').description('POSIX sh'),
      Schema.const('zsh').description('Zsh'),
      Schema.const('fish').description('Fish'),
      Schema.string().description('自定义可执行文件路径'),
    ])
      .default(defaultShell())
      .description('**执行程序**<br>Shell 或可执行文件路径；默认按平台选择。'),
    sessionScope: Schema.union([
      Schema.const('user').description('每个用户独立会话'),
      Schema.const('channel').description('同频道共享会话'),
    ])
      .role('radio')
      .default('user')
      .description('**会话范围**<br>按用户独立或按频道共享。'),
    root: Schema.string()
      .role('directory')
      .default('')
      .description(
        '**起始目录**<br>相对 Koishi 根目录；留空使用根目录。不是沙箱。',
      ),
  }).description('基础'),

  Schema.object({
    aliases: Schema.array(
      Schema.object({
        key: Schema.string().required().description('别名'),
        value: Schema.string().required().description('展开后的命令'),
      }),
    )
      .role('table')
      .default(platformAliases())
      .description('**命令别名**<br>值可用 {args} 占位。'),
  }).description('别名'),

  Schema.object({
    enableSessionTimeout: Schema.boolean()
      .default(true)
      .description('**空闲超时**<br>空闲时自动关闭会话。'),
    sessionTimeout: Schema.number()
      .min(1)
      .max(1440)
      .step(1)
      .default(30)
      .description('**空闲分钟数**<br>空闲超过该时长后关闭会话。'),
    maxSessions: Schema.number()
      .min(1)
      .max(100)
      .step(1)
      .default(10)
      .description('**会话上限**<br>最多同时保留的会话数；超出后拒绝新建。'),
    queueLimit: Schema.number()
      .min(0)
      .max(20)
      .step(1)
      .default(3)
      .description('**排队上限**<br>同一会话最多排队的命令数；0 表示不排队。'),
  }).description('会话'),

  Schema.object({
    timeout: Schema.number()
      .min(0)
      .max(2 * 60 * 60 * 1000)
      .step(1000)
      .default(60 * 1000)
      .description('**命令超时（毫秒）**<br>0 表示不超时；超时行为由 onTimeout 决定。'),
    onTimeout: Schema.union([
      Schema.const('restart').description('重启会话（推荐）'),
      Schema.const('interrupt').description('发送 Ctrl+C（实验性）'),
    ])
      .role('radio')
      .default('restart')
      .description('**超时处理**<br>restart 重建会话；interrupt 可能造成输出错位。'),
    commandTimeouts: Schema.array(
      Schema.object({
        key: Schema.string().required().description('命令'),
        value: Schema.natural().required().description('超时毫秒数，0 表示不超时'),
      }),
    )
      .role('table')
      .default([])
      .description('**按命令超时**<br>覆盖全局 timeout；0 表示不超时。'),
    heartbeatInterval: Schema.number()
      .min(0)
      .max(300)
      .step(1)
      .default(0)
      .description('**心跳间隔（秒）**<br>命令无输出时发送进度提示；0 表示关闭。'),
  }).description('执行'),

  Schema.object({
    mergeForward: Schema.boolean()
      .default(true)
      .description(
        '**合并转发**<br>平台支持时将长输出合并为转发消息；不支持时回退纯文本。',
      ),
    stripAnsi: Schema.boolean()
      .default(true)
      .description('**清理控制序列**<br>移除 ANSI 颜色与光标控制字符。'),
    chunkSize: Schema.number()
      .min(0)
      .max(10000)
      .step(100)
      .default(0)
      .description(
        '**分段长度**<br>单条消息最大字符数；0 使用平台默认值，实际不超过平台上限。',
      ),
    maxOutputLength: Schema.number()
      .min(0)
      .max(1024 * 1024)
      .step(1024)
      .default(16384)
      .description(
        '**展示字符上限**<br>聊天正文最多保留多少字符；超出部分截断并提示。0 表示不截断。',
      ),
    maxOutputBytes: Schema.number()
      .min(4096)
      .max(8 * 1024 * 1024)
      .step(1024)
      .default(1024 * 1024)
      .description(
        '**原始字节上限**<br>stdout + stderr 的合计上限；超出后终止命令并重启会话。',
      ),
  }).description('输出'),

  Schema.object({
    baseAuthority: Schema.union([
      Schema.const(1).description('所有用户'),
      Schema.const(2).description('authority ≥ 2'),
      Schema.const(3).description('authority ≥ 3'),
      Schema.const(4).description('仅管理员（推荐）'),
    ])
      .role('radio')
      .default(4)
      .description('**最低权限**<br>非超级用户执行命令所需的最低 authority。'),
    whitelist: Schema.array(
      Schema.object({
        command: Schema.string().required().description('允许的命令'),
      }),
    )
      .role('table')
      .default(platformWhitelist().map((command) => ({ command })))
      .description(
        '**命令白名单**<br>只匹配命令首词；留空表示不限制单条命令。',
      ),
    superuserWhitelist: Schema.array(
      Schema.object({
        platform: Schema.string().required().description('平台名'),
        userId: Schema.string().required().description('用户 ID'),
      }),
    )
      .role('table')
      .default([])
      .description('**超级用户**<br>不受白名单、命令链与限流限制。'),
  }).description('权限'),

  Schema.object({
    auditLog: Schema.boolean()
      .default(true)
      .description(
        '**审计日志**<br>在 info 日志记录用户、命令、退出码与耗时；不记录输出。',
      ),
    rateLimitWindow: Schema.number()
      .min(0)
      .max(3600)
      .step(1)
      .default(60)
      .description('**限流窗口（秒）**<br>统计命令次数的窗口；0 表示关闭限流。'),
    rateLimitMax: Schema.number()
      .min(0)
      .max(1000)
      .step(1)
      .default(10)
      .description('**窗口内上限**<br>窗口内允许的最大命令数；0 表示不限制。'),
  }).description('限流与审计'),

  Schema.object({
    defaultEncoding: Schema.union([
      Schema.const('auto').description('自动探测（推荐）'),
      ...ENCODING_OPTIONS.map((encoding) =>
        Schema.const(encoding).description(encoding),
      ),
      Schema.string().description('自定义编码'),
    ])
      .default('auto')
      .description(
        '**默认编码**<br>auto 自动探测；Windows 探测代码页，其他平台用 UTF-8。',
      ),
    commandEncodings: Schema.array(
      Schema.object({
        key: Schema.string().required().description('命令'),
        value: Schema.string().required().description('编码'),
      }),
    )
      .role('table')
      .default(DEFAULT_COMMAND_ENCODINGS)
      .description('**按命令编码**<br>覆盖默认编码；仅个别命令乱码时配置。'),
  }).description('编码'),

  Schema.object({
    env: Schema.dict(Schema.string().role('secret'))
      .default({})
      .description(
        '**追加环境变量**<br>追加或覆盖子进程变量；默认继承范围不变。',
      ),
    inheritEnv: Schema.boolean()
      .default(false)
      .description(
        '**继承全部环境变量**<br>继承 Koishi 进程的全部变量；可能暴露密钥。',
      ),
    cleanupOrphans: Schema.boolean()
      .default(false)
      .description(
        '**清理残留进程**<br>启动时清理已退出实例留下的 Shell 进程。',
      ),
  }).description('环境'),

  Schema.object({
    debug: Schema.boolean()
      .default(false)
      .description('**调试日志**<br>记录命令、会话与 cwd 细节；生产环境关闭。'),
  }).description('调试'),
])

function numberOr(
  value: number | undefined,
  fallback: number,
  min: number,
  max: number,
): number {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min) {
    return fallback
  }
  return Math.min(value, max)
}

export function resolveConfig(
  config: Config,
  logger?: LoggerLike,
): ResolvedConfig {
  const defaultEncoding = (config.defaultEncoding ?? 'auto').trim() || 'auto'

  const baseAuthority =
    config.baseAuthority === 1 ||
    config.baseAuthority === 2 ||
    config.baseAuthority === 3 ||
    config.baseAuthority === 4
      ? config.baseAuthority
      : 4

  return {
    shell: config.shell || defaultShell(),
    sessionScope: config.sessionScope === 'channel' ? 'channel' : 'user',
    root: config.root ?? '',
    aliases: config.aliases ?? platformAliases(),
    enableSessionTimeout: config.enableSessionTimeout !== false,
    sessionTimeout: numberOr(config.sessionTimeout, 30, 1, 1440),
    maxSessions: numberOr(config.maxSessions, 10, 1, 100),
    queueLimit: numberOr(config.queueLimit, 3, 0, 20),
    timeout: numberOr(config.timeout, 60 * 1000, 0, 2 * 60 * 60 * 1000),
    onTimeout: config.onTimeout === 'interrupt' ? 'interrupt' : 'restart',
    commandTimeouts: config.commandTimeouts ?? [],
    heartbeatInterval: numberOr(config.heartbeatInterval, 0, 0, 300),
    mergeForward: config.mergeForward ?? true,
    stripAnsi: config.stripAnsi !== false,
    chunkSize: numberOr(config.chunkSize, 0, 0, 10000),
    maxOutputLength: numberOr(config.maxOutputLength, 16384, 0, 1024 * 1024),
    maxOutputBytes: numberOr(
      config.maxOutputBytes,
      1024 * 1024,
      4096,
      8 * 1024 * 1024,
    ),
    baseAuthority,
    whitelist: config.whitelist ?? platformWhitelist().map((command) => ({ command })),
    superuserWhitelist: config.superuserWhitelist ?? [],
    auditLog: config.auditLog !== false,
    rateLimitWindow: numberOr(config.rateLimitWindow, 60, 0, 3600),
    rateLimitMax: numberOr(config.rateLimitMax, 10, 0, 1000),
    defaultEncoding,
    commandEncodings: config.commandEncodings ?? DEFAULT_COMMAND_ENCODINGS,
    env: config.env ?? {},
    inheritEnv: config.inheritEnv === true,
    cleanupOrphans: config.cleanupOrphans === true,
    debug: config.debug === true,
  }
}
