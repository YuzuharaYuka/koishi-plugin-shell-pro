import {
  DANGEROUS_PATTERN,
  MAX_COMMAND_LENGTH,
  TEXT,
} from '../constants'
import { normalizeCommandName } from '../utils'

export interface ValidationResult {
  ok: boolean
  error?: string
}

function applyArgs(template: string, args: string): string {
  if (template.includes('{args}')) {
    return template.replace(/\{args\}/g, args).trim()
  }
  return args ? `${template} ${args}` : template
}

/**
 * 先整串精确匹配，再按首个词展开；值中的 {args} 会替换为剩余参数。
 * 只展开一次，避免别名互相引用导致无限递归。
 */
export function expandAlias(
  command: string,
  aliases: Map<string, string>,
): string {
  const trimmed = command.trim()
  const exact = aliases.get(trimmed)
  if (exact !== undefined) return applyArgs(exact, '')

  const match = /^(\S+)([\s\S]*)$/.exec(trimmed)
  if (!match) return command
  const [, head, rest] = match
  const replacement = aliases.get(head)
  if (replacement === undefined) return command
  return applyArgs(replacement, rest.trim())
}

export function validateCommand(
  command: string,
  whitelist: ReadonlySet<string>,
  superuser: boolean,
): ValidationResult {
  if (!command.trim()) return { ok: false, error: TEXT.emptyCommand }
  if (command.length > MAX_COMMAND_LENGTH) {
    return { ok: false, error: TEXT.tooLong(MAX_COMMAND_LENGTH) }
  }
  if (command.includes('\0')) {
    return { ok: false, error: TEXT.controlChars }
  }

  if (superuser) return { ok: true }

  if (DANGEROUS_PATTERN.test(command)) {
    return { ok: false, error: TEXT.controlChars }
  }

  if (whitelist.size > 0) {
    const name = normalizeCommandName(command)
    if (!name || !whitelist.has(name)) {
      return {
        ok: false,
        error: TEXT.notWhitelisted(name || command.trim().split(/\s+/)[0]),
      }
    }
  }

  return { ok: true }
}
