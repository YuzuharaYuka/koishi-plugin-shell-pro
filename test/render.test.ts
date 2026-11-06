import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from '../src/config'
import {
  formatResult,
  resolveChunkLimit,
  sendResult,
  splitText,
} from '../src/render/output'
import type { ExecResult } from '../src/types'

function result(overrides: Partial<ExecResult> = {}): ExecResult {
  return {
    command: 'echo hello',
    stdout: 'hello',
    stderr: '',
    cwd: 'D:/repo',
    exitCode: 0,
    timedOut: false,
    outputLimited: false,
    closed: false,
    truncated: false,
    durationMs: 1200,
    ...overrides,
  }
}

test('formatResult 带退出码、耗时与路径', () => {
  const text = formatResult(result(), resolveConfig({}))
  assert.match(text, /hello/)
  assert.match(text, /\[退出码\]：0/)
  assert.match(text, /\[耗时\]：1\.2 秒/)
  assert.match(text, /\[当前路径\]：D:\/repo/)
})

test('formatResult 保留 stderr 并标记超时', () => {
  const text = formatResult(
    result({ stdout: '', stderr: 'boom', timedOut: true, exitCode: null }),
    resolveConfig({}),
  )
  assert.match(text, /\[标准错误\]：\nboom/)
  assert.match(text, /执行超时/)
  assert.match(text, /\[退出码\]：未知/)
})

test('formatResult 截断过长输出', () => {
  const config = resolveConfig({ maxOutputLength: 20 })
  const text = formatResult(
    result({ stdout: 'a'.repeat(100) }),
    config,
  )
  assert.match(text, /已被截断/)
  assert.ok(text.length < 200)
})

test('splitText 不产生空分片', () => {
  const text = Array.from({ length: 30 }, (_, index) => `line ${index}`).join('\n')
  const chunks = splitText(text, 200)
  assert.ok(chunks.length > 1)
  assert.ok(chunks.every((chunk) => chunk.length > 0))
  assert.ok(chunks.every((chunk) => chunk.length <= 200))
})

test('resolveChunkLimit 取配置值与平台上限的较小值', () => {
  assert.equal(resolveChunkLimit('onebot', 0), 3500)
  assert.equal(resolveChunkLimit('onebot', 2000), 2000)
  assert.equal(resolveChunkLimit('onebot', 9999), 3500)
  assert.equal(resolveChunkLimit('unknown', 0), 3500)
  assert.equal(resolveChunkLimit('discord', 0), 1900)
  assert.equal(resolveChunkLimit('discord', 100), 200)
})

test('平台不支持合并转发时回退为纯文本分段', async () => {
  const sent: unknown[] = []
  const session = {
    platform: 'telegram',
    send: async (fragment: unknown) => {
      sent.push(fragment)
      return ['sent']
    },
    bot: { selfId: 'bot-1', user: { name: 'Bot' } },
  }
  const logger = { debug() {}, info() {}, warn() {}, error() {} }
  const config = resolveConfig({ chunkSize: 300, maxOutputLength: 0 })
  await sendResult(
    session as never,
    result({ stdout: 'line\n'.repeat(80) }),
    config,
    logger,
  )
  assert.ok(sent.length > 1)
  assert.ok(sent.every((fragment) => String(fragment).includes('[分片')))
})
