import { spawn } from 'child_process'
import iconv from 'iconv-lite'
import type { ResolvedConfig } from '../config'
import { CODEPAGE_ENCODINGS } from '../constants'
import type { ResolvedShell } from '../types'
import { normalizeCommandName } from '../utils'

export function fallbackEncoding(): string {
  return process.platform === 'win32' ? 'gbk' : 'utf8'
}

export function codepageToEncoding(codepage: number): string | undefined {
  return CODEPAGE_ENCODINGS[String(codepage)]
}

function runProbe(command: string, args: string[]): Promise<string> {
  return new Promise((resolve) => {
    let output = ''
    let done = false
    const proc = spawn(command, args, {
      windowsHide: true,
      stdio: ['ignore', 'pipe', 'pipe'],
    })

    const cleanup = () => {
      proc.stdout?.removeAllListeners()
      proc.stderr?.removeAllListeners()
      proc.stdout?.destroy()
      proc.stderr?.destroy()
      proc.unref()
    }

    const finish = (text: string) => {
      if (done) return
      done = true
      clearTimeout(timer)
      cleanup()
      resolve(text)
    }

    const timer = setTimeout(() => {
      if (done) return
      done = true
      proc.kill()
      cleanup()
      resolve('')
    }, 3000)

    proc.stdout?.on('data', (chunk: Buffer) => {
      output += chunk.toString('latin1')
    })
    proc.stderr?.on('data', (chunk: Buffer) => {
      output += chunk.toString('latin1')
    })
    proc.on('error', () => finish(''))
    proc.on('close', () => finish(output))
  })
}

/**
 * Windows 上一次性探测控制台代码页。只取数字，所以用 latin1 读即可；
 * 原生工具实际按 OEM 代码页输出，chcp 65001 并不会改变它们。
 */
export async function probeEncoding(
  shell: ResolvedShell,
): Promise<string | undefined> {
  if (process.platform !== 'win32') return undefined

  let output = ''
  if (shell.kind === 'cmd') {
    output = await runProbe('cmd.exe', ['/Q', '/D', '/C', 'chcp'])
  } else if (shell.kind === 'powershell' || shell.kind === 'pwsh') {
    output = await runProbe(shell.path, [
      '-NoLogo',
      '-NoProfile',
      '-Command',
      '[Console]::OutputEncoding.CodePage',
    ])
  } else {
    return undefined
  }

  const matches = output.match(/\d{3,5}/g)
  if (!matches?.length) return undefined
  const codepage = Number.parseInt(matches[matches.length - 1], 10)
  if (!Number.isFinite(codepage)) return undefined
  return codepageToEncoding(codepage)
}

export function resolveCommandEncoding(
  command: string,
  config: ResolvedConfig,
  sessionEncoding: string,
): { encoding: string; invalid?: string } {
  const token = normalizeCommandName(command)
  const override = config.commandEncodings.find(
    (item) => item.key && normalizeCommandName(item.key) === token,
  )?.value

  const configured =
    override ||
    (config.defaultEncoding === 'auto'
      ? sessionEncoding
      : config.defaultEncoding) ||
    fallbackEncoding()
  const encoding = configured.trim()

  if (!iconv.encodingExists(encoding)) {
    return { encoding: fallbackEncoding(), invalid: encoding }
  }
  return { encoding }
}
