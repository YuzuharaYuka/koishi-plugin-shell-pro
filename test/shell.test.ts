import { test } from 'node:test'
import assert from 'node:assert/strict'
import {
  defaultShell,
  detectShellKind,
  getCwdCommand,
  getExitCodeCommand,
} from '../src/core/shell'

const marker = '__SHELL_PRO_MARKER__'

test('识别常见 POSIX Shell，并区分 fish 的退出码变量', () => {
  assert.equal(detectShellKind('bash'), 'bash')
  assert.equal(detectShellKind('zsh'), 'bash')
  assert.equal(detectShellKind('sh'), 'bash')
  assert.equal(detectShellKind('fish'), 'fish')
  assert.equal(detectShellKind('fish.exe'), 'fish')
  assert.equal(getCwdCommand('fish'), 'pwd')
  assert.match(getExitCodeCommand('bash', marker), /\$\?/)
  assert.match(getExitCodeCommand('fish', marker), /\$status/)
  assert.match(getExitCodeCommand('cmd', marker), /%errorlevel%/)
  assert.match(getExitCodeCommand('pwsh', marker), /\$LASTEXITCODE/)
})

test('默认 Shell 按平台选择', () => {
  const expected =
    process.platform === 'win32'
      ? 'cmd.exe'
      : process.platform === 'darwin'
        ? 'zsh'
        : 'bash'
  assert.equal(defaultShell(), expected)
})
