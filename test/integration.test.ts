import { test } from 'node:test'
import assert from 'node:assert/strict'
import type { Context, Session } from 'koishi'
import { resolveConfig } from '../src/config'
import { Executor } from '../src/services/executor'
import { SessionManager } from '../src/services/session-manager'
import type { LoggerLike } from '../src/types'

const enabled = process.env.SHELL_PRO_INTEGRATION === '1'

const logger: LoggerLike = {
  debug() {},
  info() {},
  warn() {},
  error() {},
}

const ctx = {
  baseDir: process.cwd(),
  logger: () => logger,
} as unknown as Context

const messages: string[] = []
const session = {
  platform: 'test',
  userId: 'user-1',
  channelId: 'channel-1',
  messageId: 'message-1',
  uid: 'test:user-1',
  send: async (fragment: unknown) => {
    messages.push(String(fragment))
    return ['sent']
  },
  bot: {
    selfId: 'bot-1',
    user: { name: 'Bot' },
  },
} as unknown as Session

function createConfig(overrides: Record<string, unknown> = {}) {
  return resolveConfig({
    shell: process.platform === 'win32' ? 'cmd.exe' : 'bash',
    enableSessionTimeout: false,
    cleanupOrphans: false,
    heartbeatInterval: 0,
    auditLog: false,
    mergeForward: false,
    timeout: 5000,
    ...overrides,
  })
}

test('真实 Shell 执行并复用会话', { skip: !enabled }, async () => {
  const config = createConfig()
  const manager = new SessionManager(ctx, config, logger)
  const executor = new Executor(ctx, manager, config, logger)
  try {
    const first = await executor.run(session, 'echo shell-pro-ok')
    assert.equal(first.exitCode, 0)
    assert.match(first.stdout, /shell-pro-ok/)
    assert.ok(first.cwd)
    assert.equal(first.timedOut, false)

    const second = await executor.run(session, 'echo second')
    assert.equal(second.exitCode, 0)
    assert.match(second.stdout, /second/)
  } finally {
    await manager.dispose()
  }
})

test('超时后重启会话，后续命令不错位', { skip: !enabled }, async () => {
  const config = createConfig({
    timeout: 150,
    onTimeout: 'restart',
  })
  const manager = new SessionManager(ctx, config, logger)
  const executor = new Executor(ctx, manager, config, logger)
  try {
    const slow =
      process.platform === 'win32' ? 'ping -n 4 127.0.0.1' : 'sleep 2'
    const timedOut = await executor.run(session, slow)
    assert.equal(timedOut.timedOut, true)

    const next = await executor.run(session, 'echo after-timeout')
    assert.equal(next.timedOut, false)
    assert.equal(next.exitCode, 0)
    assert.match(next.stdout, /after-timeout/)
  } finally {
    await manager.dispose()
  }
})

test('PowerShell 会话保持 cwd 且超时后不错位', { skip: !enabled || process.platform !== 'win32' }, async () => {
  const config = createConfig({
    shell: 'powershell.exe',
    defaultEncoding: 'gbk',
    timeout: 5000,
    onTimeout: 'restart',
  })
  const manager = new SessionManager(ctx, config, logger)
  const executor = new Executor(ctx, manager, config, logger)
  try {
    const first = await executor.run(session, 'echo ps-ok')
    assert.equal(first.exitCode, 0)
    assert.match(first.stdout, /ps-ok/)

    const cd = await executor.run(session, 'cd $env:TEMP')
    assert.equal(cd.exitCode, 0)

    const cwd = await executor.run(session, 'Write-Output $PWD.Path')
    assert.match(cwd.stdout, /Temp/i)
  } finally {
    await manager.dispose()
  }
})

test('PowerShell 超时重启后下一条命令正常', { skip: !enabled || process.platform !== 'win32' }, async () => {
  const config = createConfig({
    shell: 'powershell.exe',
    defaultEncoding: 'gbk',
    timeout: 150,
    onTimeout: 'restart',
    commandTimeouts: [{ key: 'echo', value: 5000 }],
  })
  const manager = new SessionManager(ctx, config, logger)
  const executor = new Executor(ctx, manager, config, logger)
  try {
    const timedOut = await executor.run(session, 'ping -n 4 127.0.0.1')
    assert.equal(timedOut.timedOut, true)

    const next = await executor.run(session, 'echo after-ps-timeout')
    assert.equal(next.timedOut, false)
    assert.equal(next.exitCode, 0)
    assert.match(next.stdout, /after-ps-timeout/)
  } finally {
    await manager.dispose()
  }
})

test('timeout 0 表示不超时', { skip: !enabled }, async () => {
  const config = createConfig({ timeout: 0 })
  const manager = new SessionManager(ctx, config, logger)
  const executor = new Executor(ctx, manager, config, logger)
  try {
    const slow =
      process.platform === 'win32' ? 'ping -n 2 127.0.0.1' : 'sleep 1'
    const result = await executor.run(session, slow)
    assert.equal(result.timedOut, false)
    assert.equal(result.exitCode, 0)
  } finally {
    await manager.dispose()
  }
})

test('同会话并发命令串行执行', { skip: !enabled }, async () => {
  const config = createConfig({ queueLimit: 3 })
  const manager = new SessionManager(ctx, config, logger)
  const executor = new Executor(ctx, manager, config, logger)
  try {
    const slow =
      process.platform === 'win32' ? 'ping -n 2 127.0.0.1' : 'sleep 1'
    const first = executor.run(session, slow)
    const second = executor.run(session, 'echo queued')
    const [slowResult, queuedResult] = await Promise.all([first, second])
    assert.equal(slowResult.timedOut, false)
    assert.equal(queuedResult.exitCode, 0)
    assert.match(queuedResult.stdout, /queued/)
  } finally {
    await manager.dispose()
  }
})
