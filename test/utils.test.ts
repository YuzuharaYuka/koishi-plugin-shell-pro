import { test } from 'node:test'
import assert from 'node:assert/strict'
import { redactSensitive } from '../src/utils'

test('日志脱敏隐藏常见密钥', () => {
  assert.equal(
    redactSensitive('mysql --password=secret123'),
    'mysql --password=***',
  )
  assert.equal(redactSensitive('API_KEY=xyz npm test'), 'API_KEY=*** npm test')
  assert.equal(
    redactSensitive('curl -H "Authorization: Bearer abc.def"'),
    'curl -H "Authorization: ***"',
  )
})

test('日志脱敏不误伤普通命令', () => {
  assert.equal(redactSensitive('echo hello'), 'echo hello')
  assert.equal(redactSensitive('git status'), 'git status')
})
