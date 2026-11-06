import { test } from 'node:test'
import assert from 'node:assert/strict'
import { expandAlias, validateCommand } from '../src/core/validate'
import { normalizeCommandName } from '../src/utils'

const aliases = new Map([
  ['ll', 'ls -alF'],
  ['g', 'git {args}'],
  ['..', 'cd ..'],
])

test('expandAlias 支持整串与首词展开', () => {
  assert.equal(expandAlias('ll', aliases), 'ls -alF')
  assert.equal(expandAlias('ll foo', aliases), 'ls -alF foo')
  assert.equal(expandAlias('g status', aliases), 'git status')
  assert.equal(expandAlias('g', aliases), 'git')
  assert.equal(expandAlias('..', aliases), 'cd ..')
  assert.equal(expandAlias('echo hi', aliases), 'echo hi')
})

test('normalizeCommandName 去掉引号、路径与后缀', () => {
  assert.equal(normalizeCommandName('dir /b'), 'dir')
  assert.equal(normalizeCommandName('C:/Windows/System32/cmd.exe /c dir'), 'cmd')
  assert.equal(normalizeCommandName('"/usr/bin/git" status'), 'git')
  assert.equal(normalizeCommandName('  NPM  install '), 'npm')
  assert.equal(normalizeCommandName(''), '')
})

test('非超级用户拒绝命令链与命令替换', () => {
  const whitelist = new Set(['echo', 'dir'])
  for (const command of [
    'echo hi && whoami',
    'echo hi & whoami',
    'echo hi; whoami',
    'echo hi | whoami',
    'echo $(whoami)',
    'echo `whoami`',
    'echo hi\nwhoami',
    'echo hi > out.txt',
  ]) {
    assert.equal(validateCommand(command, whitelist, false).ok, false, command)
  }
})

test('非超级用户按首词匹配白名单', () => {
  const whitelist = new Set(['echo', 'dir'])
  assert.equal(validateCommand('echo hello', whitelist, false).ok, true)
  assert.equal(validateCommand('dir /b', whitelist, false).ok, true)
  assert.equal(validateCommand('whoami', whitelist, false).ok, false)
  assert.equal(validateCommand('echo hi', new Set(), false).ok, true)
})

test('超级用户可以执行命令链', () => {
  assert.equal(
    validateCommand('echo hi && whoami', new Set(['echo']), true).ok,
    true,
  )
})

test('空命令与超长命令被拒绝', () => {
  assert.equal(validateCommand('   ', new Set(), false).ok, false)
  assert.equal(
    validateCommand('echo ' + 'a'.repeat(5000), new Set(['echo']), false).ok,
    false,
  )
})
