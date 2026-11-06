export const PLUGIN_NAME = 'shell-pro'
export const LOGGER_NAME = 'shell-pro'
export const PID_DIR = 'temp/shell-pro'

export const HISTORY_LIMIT = 50
export const MAX_COMMAND_LENGTH = 4096
export const COMMAND_PREVIEW_LENGTH = 200

// QQ 合并转发单条最多 99 条消息；按平台上限分组，避免拆成大量小转发。
export const MAX_CHUNKS_PER_FORWARD = 99
export const FORWARD_GROUP_DELAY = 500
export const FORWARD_SUPPORTED_PLATFORMS = ['onebot']
export const DEFAULT_CHUNK_LIMIT = 3000

export const PLATFORM_CHUNK_LIMITS: Record<string, number> = {
  // QQ/OneBot 单条消息约 3000 字；取平台表而不是运行时探测。
  onebot: 3000,
  telegram: 3800,
  discord: 1900,
  kook: 1900,
  sandbox: 3500,
  satori: 3500,
}

/**
 * 非超级用户禁止的字符：控制字符、换行、命令分隔符、重定向、
 * PowerShell 反引号转义与 cmd 的 ^ 转义。
 * 单条命令内部仍可能出现这些字符的引号形式，因此宁可误拒。
 */
export const DANGEROUS_PATTERN = /[\x00-\x1f\x7f&|;<>`^$]/

/** 去掉常见 ANSI 颜色/光标控制序列。 */
export const ANSI_PATTERN = /\x1b\[[0-9;?]*[a-zA-Z]|\x1b\][^\x07]*\x07/g

export const ENV_ALLOWLIST = [
  'PATH',
  'PATHEXT',
  'SystemRoot',
  'SYSTEMROOT',
  'windir',
  'WINDIR',
  'ComSpec',
  'COMSPEC',
  'TEMP',
  'TMP',
  'TMPDIR',
  'USERPROFILE',
  'USERNAME',
  'HOME',
  'HOMEDRIVE',
  'HOMEPATH',
  'APPDATA',
  'LOCALAPPDATA',
  'PROGRAMDATA',
  'PROGRAMFILES',
  'PROGRAMFILES(X86)',
  'COMMONPROGRAMFILES',
  'OS',
  'LANG',
  'LC_ALL',
  'LC_CTYPE',
  'TERM',
  'SHELL',
  'USER',
  'LOGNAME',
  'TZ',
]

export const DEFAULT_ENV: Record<string, string> = {
  TERM: 'dumb',
  NO_COLOR: '1',
  PAGER: 'cat',
  GIT_PAGER: 'cat',
  GIT_TERMINAL_PROMPT: '0',
  npm_config_progress: 'false',
  PYTHONUNBUFFERED: '1',
}

export const CODEPAGE_ENCODINGS: Record<string, string> = {
  '437': 'cp437',
  '850': 'cp850',
  '852': 'cp852',
  '855': 'cp855',
  '857': 'cp857',
  '858': 'cp858',
  '860': 'cp860',
  '861': 'cp861',
  '862': 'cp862',
  '863': 'cp863',
  '864': 'cp864',
  '865': 'cp865',
  '866': 'cp866',
  '869': 'cp869',
  '874': 'cp874',
  '932': 'shift_jis',
  '936': 'gbk',
  '949': 'euc-kr',
  '950': 'big5',
  '1200': 'utf16-le',
  '1201': 'utf16-be',
  '1250': 'windows-1250',
  '1251': 'windows-1251',
  '1252': 'windows-1252',
  '1253': 'windows-1253',
  '1254': 'windows-1254',
  '1255': 'windows-1255',
  '1256': 'windows-1256',
  '1257': 'windows-1257',
  '1258': 'windows-1258',
  '20866': 'koi8-r',
  '21866': 'koi8-u',
  '28591': 'iso-8859-1',
  '28592': 'iso-8859-2',
  '28595': 'iso-8859-5',
  '28597': 'iso-8859-7',
  '28598': 'iso-8859-8',
  '28599': 'iso-8859-9',
  '65001': 'utf8',
}

export interface AliasEntry {
  key: string
  value: string
}

export const DEFAULT_ALIASES: Record<
  'win32' | 'darwin' | 'default',
  AliasEntry[]
> = {
  win32: [
    { key: 'll', value: 'dir' },
    { key: 'ls', value: 'dir' },
    { key: 'update', value: 'git pull' },
    { key: 'ip', value: 'ipconfig' },
    { key: 'ports', value: 'netstat -an' },
    { key: 'ps', value: 'tasklist' },
    { key: '..', value: 'cd ..' },
  ],
  darwin: [
    { key: 'll', value: 'ls -alF' },
    { key: 'ls', value: 'ls -G' },
    { key: 'update', value: 'git pull' },
    { key: 'ip', value: 'ifconfig' },
    { key: 'ports', value: 'netstat -an' },
    { key: 'ps', value: 'ps aux' },
    { key: '..', value: 'cd ..' },
  ],
  default: [
    { key: 'll', value: 'ls -alF' },
    { key: 'ls', value: 'ls --color=auto' },
    { key: 'update', value: 'git pull' },
    { key: 'ip', value: 'ip addr' },
    { key: 'ports', value: 'ss -tulpn' },
    { key: 'ps', value: 'ps aux' },
    { key: '..', value: 'cd ..' },
  ],
}

export const DEFAULT_WHITELIST: Record<
  'win32' | 'darwin' | 'default',
  string[]
> = {
  win32: [
    'ping',
    'echo',
    'npm',
    'yarn',
    'pnpm',
    'git',
    'ls',
    'dir',
    'cd',
    'ipconfig',
    'netstat',
    'tracert',
    'tasklist',
    'whoami',
    'where',
  ],
  darwin: [
    'ping',
    'echo',
    'npm',
    'yarn',
    'pnpm',
    'git',
    'ls',
    'cd',
    'ifconfig',
    'netstat',
    'traceroute',
    'ps',
    'df',
    'du',
    'whoami',
    'uname',
  ],
  default: [
    'ping',
    'echo',
    'npm',
    'yarn',
    'pnpm',
    'git',
    'ls',
    'cd',
    'ip',
    'ss',
    'netstat',
    'traceroute',
    'ps',
    'df',
    'du',
    'whoami',
    'uname',
  ],
}

export const DEFAULT_COMMAND_ENCODINGS: AliasEntry[] =
  process.platform === 'win32'
    ? [
        { key: 'ping', value: 'gbk' },
        { key: 'ipconfig', value: 'gbk' },
        { key: 'netstat', value: 'gbk' },
        { key: 'tracert', value: 'gbk' },
        { key: 'dir', value: 'gbk' },
        { key: 'tasklist', value: 'gbk' },
        { key: 'echo', value: 'gbk' },
        { key: 'cd', value: 'gbk' },
        { key: 'yarn', value: 'utf8' },
        { key: 'npm', value: 'utf8' },
        { key: 'pnpm', value: 'utf8' },
      ]
    : [
        { key: 'yarn', value: 'utf8' },
        { key: 'npm', value: 'utf8' },
        { key: 'pnpm', value: 'utf8' },
      ]

const UNKNOWN_EXIT_CODE = '未知'

export const TEXT = {
  usage: [
    '在聊天中执行命令，并按用户或频道保持 Shell 会话。',
    '',
    '## 指令',
    '| 指令 | 说明 |',
    '| --- | --- |',
    '| `shell <命令>` | 执行命令 |',
    '| `shell.exit` | 关闭当前会话 |',
    '| `shell.list` | 查看活跃会话 |',
    '| `shell.kill <会话或PID>` | 关闭指定会话 |',
    '| `shell.killall` | 关闭全部会话 |',
    '| `shell.history [数量]` | 查看执行记录 |',
    '',
    '- 非超级用户只能执行单条命令，并受白名单限制。',
    '- `root` 不是沙箱，Shell 拥有 Koishi 进程权限。',
    '- 建议 `baseAuthority` 设为 3 或 4。',
    '- 不支持 `vim`、`top` 等全屏交互程序。',
  ].join('\n'),
  commandUsage: [
    '在持久 Shell 会话中执行命令。首次执行会自动创建会话。',
    '',
    '示例：',
    '```text',
    'shell echo hello',
    'shell git status',
    '```',
  ].join('\n'),
  emptyCommand: '请输入要执行的命令。',
  noUser: '无法确定当前用户，请在群聊或私聊中重试。',
  sessionClosed: 'Shell 会话已关闭。',
  sessionClosedIdle: 'Shell 会话因长时间无操作已自动关闭。',
  sessionKilled: (key: string) => `已关闭会话 ${key}。`,
  sessionNotFound: (key: string) =>
    `未找到会话 ${key}，请用 shell.list 查看当前会话标识。`,
  killAll: (count: number) => `已关闭 ${count} 个会话。`,
  permission: '权限不足：该操作仅限管理员；请联系管理员处理。',
  authorityRequired: (level: number) =>
    `权限不足：执行命令需要 authority ≥ ${level}。`,
  executionFailed:
    '执行失败，请检查 shell、root 与编码配置，或查看 Koishi 日志获取详情。',
  listEmpty: '当前没有活跃的 Shell 会话。',
  listHeader: '活跃的 Shell 会话:',
  historyEmpty: '当前会话还没有执行记录。',
  historyHeader: '最近执行记录:',
  feedback: (command: string) => `[执行中] 正在执行：${command}`,
  queued: (position: number) => `[排队中] 前面还有 ${position} 条命令，请稍候。`,
  queueFull: (limit: number) =>
    limit > 0
      ? `错误：当前会话已有命令在执行，队列已满（最多 ${limit} 条），请稍后再试。`
      : '错误：当前会话已有命令在执行，请稍后再试。',
  sessionLimit: (max: number) =>
    `错误：已达到最大会话数（${max}），请先关闭空闲会话。`,
  timeout: (seconds: number) => `[执行超时 (${seconds} 秒)，会话已重启]`,
  timeoutInterrupted: (seconds: number) =>
    `[执行超时 (${seconds} 秒)，已发送中断信号]`,
  outputLimit: (kb: number) => `[输出超过上限 (${kb} KB)，已终止执行]`,
  shellClosed: '[Shell 会话已关闭]',
  noOutput: '[无输出内容]',
  truncated: '\n……（输出过长，已被截断）',
  cwd: (cwd: string) => `[当前路径]：${cwd}`,
  exitCode: (code: number | null) => `[退出码]：${code === null ? UNKNOWN_EXIT_CODE : code}`,
  duration: (seconds: string) => `[耗时]：${seconds} 秒`,
  heartbeat: (seconds: number) =>
    `[仍在执行] 已运行 ${seconds} 秒，可发送 shell.kill 终止。`,
  encodingUnsupported: (encoding: string) =>
    `错误：编码 "${encoding}" 不受支持，请检查「默认编码」或「特定命令编码」配置。`,
  shellNotFound: (path: string) =>
    `错误：找不到 Shell 程序 "${path}"，请检查「执行程序」配置或填写绝对路径。`,
  spawnFailed: (path: string, message: string) =>
    `错误：无法启动 Shell "${path}"：${message}。请检查路径、权限与启动参数。`,
  controlChars:
    '错误：命令包含不允许的控制字符或命令分隔符，已拒绝执行；请去掉换行、重定向或命令分隔符后重试。',
  tooLong: (max: number) =>
    `错误：命令过长（最多 ${max} 个字符），请缩短命令后重试。`,
  notWhitelisted: (name: string) =>
    `错误：命令 "${name}" 不在白名单中，已拒绝执行；请联系管理员加入白名单。`,
  rateLimited: (max: number, window: number) =>
    `错误：操作过于频繁（${window} 秒内最多 ${max} 次），请稍后再试。`,
  killUsage: '用法：shell.kill <会话标识|PID>，会话标识可从 shell.list 查看。',
  killallUsage: '关闭全部 Shell 会话。',
  listUsage: '查看当前所有活跃的 Shell 会话。',
  exitUsage: '关闭当前用户的 Shell 会话。',
  historyUsage: '用法：shell.history [数量]，数量范围 1-50。',
  rootInvalid: (path: string) =>
    `配置的 root 目录不存在或不是目录，已回退到 Koishi 根目录：${path}。`,
  envWarning: '当前配置会继承 Koishi 进程的全部环境变量，可能把密钥暴露给 Shell。',
  noTimeoutWarning: '当前配置允许命令无限运行，可能导致会话被长期占用。',
  emptyWhitelistWarning:
    '白名单为空：非超级用户可以执行任意单条命令，请确认这是预期行为。',
  lowAuthorityWarning:
    'baseAuthority 过低：普通用户可能获得接近管理员的命令执行权限。',
  debugWarning: 'debug 已开启：日志会记录完整命令与路径，请勿在生产环境长期开启。',
  shellKindUnknown: '自定义 Shell 的 cwd/退出码采集可能不准确。',
  ageSeconds: (value: number) => `${value} 秒`,
  ageMinutes: (value: number) => `${value} 分钟`,
  ageHours: (value: number) => `${value} 小时`,
  ageDays: (value: number) => `${value} 天`,
  pipeUnavailable: '标准输入输出不可用',
  pidUnavailable: '未获得进程 PID',
  unknownCwd: '未知路径',
  unknownExitCode: UNKNOWN_EXIT_CODE,
  errorPrefix: '错误：',
  chunk: (index: number, total: number) => `[分片 ${index}/${total}]`,
  listEntry: (key: string, pid: number, shell: string, age: string) =>
    `- ${key}（pid ${pid}，${shell}，${age}前使用）`,
  historyEntry: (
    time: string,
    command: string,
    code: string,
    duration: string,
  ) => `- ${time} ${command}（退出码 ${code}，${duration} 秒）`,
  stderrHeader: '[标准错误]：',
}
