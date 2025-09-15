// src/config.ts
import { Schema, Time } from 'koishi'

const recommendedEncodingsWithOptions = [
  { value: 'utf8', desc: '通用标准' },
  { value: 'gbk', desc: '简中 (Win默认)' },
  { value: 'gb18030', desc: '简中 (新版)' },
  { value: 'big5', desc: '繁中' },
  { value: 'shift_jis', desc: '日语' },
  { value: 'euc-kr', desc: '韩语' },
  { value: 'windows-1252', desc: '西欧 (Win)' },
  { value: 'windows-1251', desc: '西里尔 (Win)' },
  { value: 'koi8-r', desc: '西里尔 (KOI8)' },
]

export interface Superuser {
  platform: string
  userId: string
}

export interface Config {
  sessionScope?: 'channel' | 'user'
  enableSessionTimeout?: boolean
  sessionTimeout?: number
  root?: string
  shell?: string
  timeout?: number
  maxOutputLength?: number
  forwardOutput?: boolean
  aliases?: { key: string; value: string; }[]
  baseAuthority?: number
  whitelist?: { command: string }[]
  superuserWhitelist?: Superuser[]
  defaultEncoding?: string
  commandEncodings?: { key:string; value: string; }[]
  debug?: boolean
}

const aliasSchema = Schema.object({
  key: Schema.string().description('别名').required(),
  value: Schema.string().description('原始命令').required(),
})

const encodingSchema = Schema.object({
  key: Schema.string().description('命令').required(),
  value: Schema.string().description('编码').required(),
})

export const Config = Schema.intersect([
  Schema.object({
    sessionScope: Schema.union([
      Schema.const('channel').description('频道共享'),
      Schema.const('user').description('用户私有'),
    ]).role('radio')
      .description('**会话模式**：`用户私有`模式下，每个用户的 `cd` 等操作不会互相影响。')
      .default('user'),
    enableSessionTimeout: Schema.boolean().description('**启用会话超时**：关闭时，会话将不会自动终止。').default(true),
    sessionTimeout: Schema.number().role('slider').min(1).max(60).step(1).default(5)
      .description('**会话超时 (分钟)**：会话在此时间内无操作将被自动终止。'),
  }).description('会话设置'),

  Schema.object({
    root: Schema.string().description('**初始工作目录**：命令执行的初始路径。').default('').role('directory'),
    shell: Schema.union([
      Schema.const('cmd.exe').description('Windows CMD'),
      Schema.const('powershell.exe').description('Windows PowerShell'),
      Schema.const('bash').description('Linux/WSL Bash'),
      Schema.const('pwsh').description('PowerShell Core'),
      Schema.string().description('自定义路径')
    ]).description('**执行程序 (Shell)**：执行命令所用的程序。').default(process.platform === 'win32' ? 'cmd.exe' : 'bash'),
  }).description('基础设置'),

  Schema.object({
    timeout: Schema.number().description('**命令超时 (毫秒)**：单条命令的最长运行时间。').default(Time.minute).min(0).max(Time.hour * 2).step(1000),
    maxOutputLength: Schema.number().description('**最大输出长度**：返回消息的最大字符数，用于防止意外情况下的内存溢出或刷屏。设置为 0 则无限制。超长消息在合并转发模式下会被自动分片。').default(16384).min(0).max(65536).step(1024),
    forwardOutput: Schema.boolean().description('**合并转发输出**：开启后，命令结果将以合并转发的形式发送。超长消息会自动分片。').default(true),
  }).description('执行设置'),

  Schema.object({
    aliases: Schema.array(aliasSchema)
      .description('**命令别名**：为长命令或常用命令创建快捷方式。')
      .default([
        { key: 'll', value: 'ls -alF' }, { key: 'ls', value: 'ls --color=auto' },
        { key: 'update', value: 'git pull' },
        { key: 'ip', value: 'ipconfig' }, { key: 'ports', value: 'netstat -an' },
        { key: 'ps', value: 'tasklist' }, { key: '..', value: 'cd ..' },
      ])
      .role('table'),
  }).description('别名设置'),

  Schema.object({
    baseAuthority: Schema.number().description('**基础权限**：非超级用户使用本插件所需的最低权限，请配合admin插件进行管理，普通用户权限等级默认为1。').min(1).max(4).step(1).default(4),
    whitelist: Schema.array(Schema.object({
      command: Schema.string().description('命令'),
    }))
      .description('**命令白名单**：非超级用户仅可执行此列表中的命令。')
      .role('table')
      .default(['ping', 'echo', 'npm', 'yarn', 'pnpm', 'git', 'ls', 'dir', 'cd', 'ipconfig', 'ifconfig', 'netstat', 'tracert', 'traceroute', 'tasklist', 'whoami'].map(command => ({ command }))),
    superuserWhitelist: Schema.array(Schema.object({
      platform: Schema.string().description('平台名称 (例: onebot, qq)').required(),
      userId: Schema.string().description('用户 ID').required(),
    })).description('**超级用户**：列表中的用户将无视所有限制，执行任意命令。'),
  }).description('安全设置'),

  Schema.object({
    defaultEncoding: Schema.union([
      ...recommendedEncodingsWithOptions.map(opt => Schema.const(opt.value).description(`${opt.value} - ${opt.desc}`)),
      Schema.string().description('手动输入其他编码')
    ]).description('**默认编码**：解码命令输出的默认格式。').default('utf8'),
    commandEncodings: Schema.array(encodingSchema)
      .description('**特定命令编码**：为部分命令（尤其是Windows下的）指定编码，以解决乱码问题。')
      .role('table')
      .default([
        { key: 'ping', value: 'gbk' }, { key: 'ipconfig', value: 'gbk' },
        { key: 'netstat', value: 'gbk' }, { key: 'tracert', 'value': 'gbk' },
        { key: 'dir', value: 'gbk' }, { key: 'tasklist', value: 'gbk' },
        { key: 'echo', value: 'gbk' }, { key: 'cd', value: 'gbk' },
        { key: 'yarn', value: 'utf8' }, { key: 'npm', 'value': 'utf8' }, { 'key': 'pnpm', 'value': 'utf8' },
      ]),
  }).description('编码设置'),

  Schema.object({
    debug: Schema.boolean().default(false).description('**调试模式**：在 Koishi 日志中输出详细的插件运行步骤，便于排查问题。')
  }).description('调试设置'),
]) as Schema<Config>