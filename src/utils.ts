import type { Session } from 'koishi'
import type { Config } from './config'
import { ANSI_PATTERN, TEXT } from './constants'

export class ShellError extends Error {
  constructor(message: string) {
    super(message)
    this.name = 'ShellError'
  }
}

export function getErrorMessage(error: unknown): string {
  if (error instanceof Error) return error.message || error.name
  if (typeof error === 'string') return error
  try {
    return JSON.stringify(error)
  } catch {
    return String(error)
  }
}

export function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

export function truncateText(
  text: string,
  max: number,
): { text: string; truncated: boolean } {
  if (max <= 0 || text.length <= max) return { text, truncated: false }
  return { text: text.slice(0, max), truncated: true }
}

export function stripAnsi(text: string): string {
  return text.replace(ANSI_PATTERN, '')
}

/**
 * 日志里隐藏常见的密码、Token 与 Authorization 值。
 * 只处理“键=值”“键: 值”和 Bearer 形式，避免把普通命令参数误伤。
 */
export function redactSensitive(text: string): string {
  return text
    .replace(
      /((?:password|passwd|pwd|token|secret|api[_-]?key|access[_-]?key|private[_-]?key)\s*[=:]\s*)(["']?)([^"'\s]+)\2/gi,
      '$1$2***$2',
    )
    .replace(
      /(authorization\s*[=:]\s*)(["']?)(?:bearer|basic|token)\s+[^"'\s]+\2/gi,
      '$1$2***$2',
    )
    .replace(
      /(authorization\s*[=:]\s*)(["']?)(?!\*\*\*)[^"'\s]+\2/gi,
      '$1$2***$2',
    )
    .replace(/\b(Bearer)\s+[A-Za-z0-9._~+/=-]+/gi, '$1 ***')
}

export function formatDuration(ms: number): string {
  return (ms / 1000).toFixed(1)
}

export function formatAge(ms: number): string {
  const seconds = Math.max(0, Math.floor(ms / 1000))
  if (seconds < 60) return TEXT.ageSeconds(seconds)
  const minutes = Math.floor(seconds / 60)
  if (minutes < 60) return TEXT.ageMinutes(minutes)
  const hours = Math.floor(minutes / 60)
  if (hours < 24) return TEXT.ageHours(hours)
  return TEXT.ageDays(Math.floor(hours / 24))
}

/**
 * 取命令的首个词，去掉引号、目录前缀与常见可执行后缀，再转小写。
 * 白名单与编码表都按这个结果匹配。
 */
export function normalizeCommandName(command: string): string {
  const trimmed = command.trim()
  const match = trimmed.match(/^"([^"]+)"|^'([^']+)'|^(\S+)/)
  let token = match?.[1] ?? match?.[2] ?? match?.[3] ?? ''
  if (!token) return ''
  token = token.split(/[\\/]/).pop() ?? token
  token = token.toLowerCase()
  token = token.replace(/\.(exe|cmd|bat|com)$/i, '')
  return token
}

export function isSuperuser(
  session: Session,
  config: Pick<Config, 'superuserWhitelist'>,
): boolean {
  const platform = (session.platform ?? '').trim()
  const userId = (session.userId ?? '').trim()
  if (!platform || !userId) return false
  return (config.superuserWhitelist ?? []).some(
    (entry) =>
      entry.platform.trim() === platform && entry.userId.trim() === userId,
  )
}

export function getAuthority(session: Session): number {
  const user = session.user as { authority?: number } | undefined
  const authority = user?.authority
  return typeof authority === 'number' ? authority : 0
}

export function isAdmin(session: Session): boolean {
  return getAuthority(session) >= 4
}
