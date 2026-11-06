import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from '../src/config'
import { DEFAULT_WHITELIST } from '../src/constants'

test('运行时夹逼超时与输出上限', () => {
  const high = resolveConfig({ timeout: 999999999 })
  assert.equal(high.timeout, 2 * 60 * 60 * 1000)

  const negative = resolveConfig({ timeout: -1 })
  assert.equal(negative.timeout, 60 * 1000)

  const output = resolveConfig({ maxOutputBytes: 8 * 1024 * 1024 * 2 })
  assert.equal(output.maxOutputBytes, 8 * 1024 * 1024)

  const tooSmall = resolveConfig({ maxOutputBytes: 1 })
  assert.equal(tooSmall.maxOutputBytes, 1024 * 1024)
})

test('timeout 0 表示不超时', () => {
  assert.equal(resolveConfig({ timeout: 0 }).timeout, 0)
})

test('默认值覆盖会话与白名单', () => {
  const config = resolveConfig({})
  assert.equal(config.sessionScope, 'user')
  assert.equal(config.onTimeout, 'restart')
  assert.equal(config.defaultEncoding, 'auto')
  assert.equal(config.sessionTimeout, 30)
  assert.equal(config.maxSessions, 10)
  assert.equal(config.heartbeatInterval, 0)
  assert.equal(config.mergeForward, true)
  assert.equal(config.chunkSize, 0)
  assert.ok(config.whitelist.length > 0)
  assert.ok(config.aliases.length > 0)
})

test('默认白名单按平台生成', () => {
  const key =
    process.platform === 'win32'
      ? 'win32'
      : process.platform === 'darwin'
        ? 'darwin'
        : 'default'
  const config = resolveConfig({})
  assert.deepEqual(
    config.whitelist,
    DEFAULT_WHITELIST[key].map((command) => ({ command })),
  )
})

test('mergeForward 默认开启，chunkSize 运行时夹逼', () => {
  assert.equal(resolveConfig({ mergeForward: false }).mergeForward, false)
  assert.equal(resolveConfig({ chunkSize: 99999 }).chunkSize, 10000)
  assert.equal(resolveConfig({ chunkSize: -1 }).chunkSize, 0)
})
