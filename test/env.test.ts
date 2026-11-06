import { test } from 'node:test'
import assert from 'node:assert/strict'
import { resolveConfig } from '../src/config'
import { buildEnv } from '../src/core/env'

test('默认不继承敏感环境变量', () => {
  process.env.SHELL_PRO_TEST_SECRET = 'should-not-leak'
  const env = buildEnv(resolveConfig({}))
  assert.equal(env.SHELL_PRO_TEST_SECRET, undefined)
  assert.ok(env.PATH || env.Path)
  assert.equal(env.TERM, 'dumb')
  assert.equal(env.NO_COLOR, '1')
  delete process.env.SHELL_PRO_TEST_SECRET
})

test('自定义 env 覆盖默认变量', () => {
  const env = buildEnv(resolveConfig({ env: { TERM: 'xterm' } }))
  assert.equal(env.TERM, 'xterm')
})

test('inheritEnv 明确继承全部变量', () => {
  process.env.SHELL_PRO_TEST_SECRET = 'leaked-on-purpose'
  const env = buildEnv(resolveConfig({ inheritEnv: true }))
  assert.equal(env.SHELL_PRO_TEST_SECRET, 'leaked-on-purpose')
  delete process.env.SHELL_PRO_TEST_SECRET
})
