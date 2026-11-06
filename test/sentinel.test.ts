import { test } from 'node:test'
import assert from 'node:assert/strict'
import { createMarkers, parseOutput } from '../src/core/sentinel'

const CRLF = String.fromCharCode(13, 10)

test('parseOutput 丢弃 banner 并解析退出码与 cwd', () => {
  const markers = createMarkers()
  const raw = [
    'Microsoft Windows [版本 10.0]',
    'D:\\repo>',
    markers.begin,
    'hello',
    'world',
    `${markers.exit}0`,
    markers.cwd,
    'D:/repo',
    markers.end,
    '',
  ].join(CRLF)

  const parsed = parseOutput(raw, markers)
  assert.equal(parsed.body, 'hello\nworld')
  assert.equal(parsed.cwd, 'D:/repo')
  assert.equal(parsed.exitCode, 0)
})

test('parseOutput 支持负退出码与空输出', () => {
  const markers = createMarkers()
  const raw = [
    markers.begin,
    `${markers.exit}-1`,
    markers.cwd,
    '/tmp',
    markers.end,
  ].join('\n')

  const parsed = parseOutput(raw, markers)
  assert.equal(parsed.body, '')
  assert.equal(parsed.cwd, '/tmp')
  assert.equal(parsed.exitCode, -1)
})

test('缺少 cwd 时回退到未知路径', () => {
  const markers = createMarkers()
  const parsed = parseOutput(`${markers.begin}\nhello\n${markers.end}\n`, markers)
  assert.equal(parsed.body, 'hello')
  assert.equal(parsed.cwd, '未知路径')
  assert.equal(parsed.exitCode, null)
})
