import type { ChildProcessWithoutNullStreams } from 'child_process'
import type { Session } from 'koishi'

export type ShellKind =
  | 'cmd'
  | 'powershell'
  | 'pwsh'
  | 'bash'
  | 'fish'
  | 'other'

export interface ResolvedShell {
  path: string
  kind: ShellKind
  args: string[]
}

export interface SessionEntry {
  key: string
  process: ChildProcessWithoutNullStreams
  pid: number
  shell: ResolvedShell
  encoding: string
  createdAt: number
  lastUsedAt: number
  idleTimer?: NodeJS.Timeout
  busy: boolean
  session?: Session
}

export interface MarkerSet {
  begin: string
  exit: string
  cwd: string
  end: string
}

export interface ExecResult {
  command: string
  stdout: string
  stderr: string
  cwd: string
  exitCode: number | null
  timedOut: boolean
  outputLimited: boolean
  closed: boolean
  truncated: boolean
  durationMs: number
  error?: string
}

export interface HistoryEntry {
  command: string
  at: number
  exitCode: number | null
  durationMs: number
  timedOut: boolean
}

export interface LoggerLike {
  debug(...args: unknown[]): void
  info(...args: unknown[]): void
  warn(...args: unknown[]): void
  error(...args: unknown[]): void
}
