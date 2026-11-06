import fs from 'fs'
import path from 'path'
import { TEXT } from '../constants'
import type { ResolvedShell, ShellKind } from '../types'
import { ShellError } from '../utils'

export function defaultShell(): string {
  if (process.platform === 'win32') return 'cmd.exe'
  if (process.platform === 'darwin') return 'zsh'
  return 'bash'
}

export function detectShellKind(input: string): ShellKind {
  const base = path
    .basename(input.trim().toLowerCase())
    .replace(/\.exe$/i, '')
  if (base === 'cmd') return 'cmd'
  if (base === 'powershell') return 'powershell'
  if (base === 'pwsh') return 'pwsh'
  if (base === 'fish') return 'fish'
  if (['bash', 'sh', 'zsh', 'dash'].includes(base)) return 'bash'
  return 'other'
}

export function getSpawnArgs(kind: ShellKind): string[] {
  if (kind === 'cmd') return ['/Q', '/D']
  if (kind === 'powershell' || kind === 'pwsh') {
    return ['-NoLogo', '-NoExit', '-Command', '-']
  }
  return []
}

export function getCwdCommand(kind: ShellKind): string {
  if (kind === 'cmd') return 'echo %CD%'
  if (kind === 'powershell' || kind === 'pwsh') return 'Write-Output $PWD.Path'
  return 'pwd'
}

export function getExitCodeCommand(kind: ShellKind, marker: string): string {
  if (kind === 'cmd') return `echo ${marker}%errorlevel%`
  if (kind === 'powershell' || kind === 'pwsh') {
    return `if ($?) { echo ${marker}0 } elseif ($LASTEXITCODE) { echo ${marker}$LASTEXITCODE } else { echo ${marker}1 }`
  }
  if (kind === 'fish') return `echo ${marker}$status`
  return `echo ${marker}$?`
}

export function getInitCommand(kind: ShellKind): string {
  return kind === 'cmd' ? '@echo off\r\n' : ''
}

export function resolveShell(requested: string): ResolvedShell {
  const raw = (requested || defaultShell()).trim()
  const kind = detectShellKind(raw)
  let target = raw

  if (kind !== 'other' && !raw.includes('/') && !raw.includes('\\')) {
    if (kind === 'cmd') target = 'cmd.exe'
    else if (kind === 'powershell') target = 'powershell.exe'
    else if (kind === 'pwsh') {
      target = process.platform === 'win32' ? 'pwsh.exe' : 'pwsh'
    } else if (kind === 'bash' && raw.toLowerCase() === 'bash') {
      target = process.platform === 'win32' ? 'bash.exe' : 'bash'
    }
  }

  if (path.isAbsolute(target)) {
    if (!fs.existsSync(target)) {
      if (
        process.platform === 'win32' &&
        !path.extname(target) &&
        fs.existsSync(`${target}.exe`)
      ) {
        target = `${target}.exe`
      } else {
        throw new ShellError(TEXT.shellNotFound(target))
      }
    }
  }

  return { path: target, kind, args: getSpawnArgs(kind) }
}
