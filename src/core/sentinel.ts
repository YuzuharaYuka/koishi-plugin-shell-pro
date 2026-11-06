import { randomUUID } from 'crypto'
import { TEXT } from '../constants'
import type { MarkerSet } from '../types'

export function createMarkers(): MarkerSet {
  const id = randomUUID().replace(/-/g, '')
  return {
    begin: `__SHELL_PRO_B_${id}__`,
    exit: `__SHELL_PRO_X_${id}__`,
    cwd: `__SHELL_PRO_C_${id}__`,
    end: `__SHELL_PRO_E_${id}__`,
  }
}

export interface ParsedOutput {
  body: string
  cwd: string
  exitCode: number | null
}

function consumeLine(text: string, index: number): { before: string; after: string } {
  const newline = text.indexOf('\n', index)
  if (newline < 0) return { before: text.slice(0, index), after: '' }
  return { before: text.slice(0, index), after: text.slice(newline + 1) }
}

/**
 * 输出格式（每条命令）：
 *   <begin>\n
 *   ...用户输出...
 *   <exit><code>\n
 *   <cwd>\n
 *   <path>\n
 *   <end>\n
 * 解析时丢弃 begin 之前的内容（banner/prompt），并移除四个哨兵。
 */
export function parseOutput(raw: string, markers: MarkerSet): ParsedOutput {
  let text = raw

  const beginIndex = text.indexOf(markers.begin)
  if (beginIndex >= 0) {
    const consumed = consumeLine(text, beginIndex)
    text = consumed.after
  }

  const endIndex = text.indexOf(markers.end)
  if (endIndex >= 0) {
    const consumed = consumeLine(text, endIndex)
    text = consumed.before + consumed.after
  }

  let exitCode: number | null = null
  const exitIndex = text.indexOf(markers.exit)
  if (exitIndex >= 0) {
    const afterMarker = text.slice(exitIndex + markers.exit.length)
    const newline = afterMarker.indexOf('\n')
    const codeText = (newline >= 0 ? afterMarker.slice(0, newline) : afterMarker).trim()
    const match = /^-?\d+/.exec(codeText)
    if (match) exitCode = Number.parseInt(match[0], 10)
    const resume = newline >= 0 ? newline + 1 : afterMarker.length
    text =
      text.slice(0, exitIndex) +
      afterMarker.slice(resume)
  }

  let cwd = TEXT.unknownCwd
  const cwdIndex = text.indexOf(markers.cwd)
  if (cwdIndex >= 0) {
    const afterMarker = text.slice(cwdIndex + markers.cwd.length)
    const newline = afterMarker.indexOf('\n')
    if (newline >= 0) {
      const rest = afterMarker.slice(newline + 1)
      const secondNewline = rest.indexOf('\n')
      cwd =
        (secondNewline >= 0 ? rest.slice(0, secondNewline) : rest).trim() || cwd
      const resume = secondNewline >= 0 ? secondNewline + 1 : rest.length
      text = text.slice(0, cwdIndex) + rest.slice(resume)
    } else {
      text = text.slice(0, cwdIndex)
    }
  }

  text = text.split(markers.end).join('')

  return {
    body: text.replace(/\r\n/g, '\n').trim(),
    cwd,
    exitCode,
  }
}
