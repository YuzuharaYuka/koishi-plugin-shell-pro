import { h, type Session } from 'koishi'
import type { ResolvedConfig } from '../config'
import {
  DEFAULT_CHUNK_LIMIT,
  FORWARD_GROUP_DELAY,
  FORWARD_SUPPORTED_PLATFORMS,
  MAX_CHUNKS_PER_FORWARD,
  PLATFORM_CHUNK_LIMITS,
  TEXT,
} from '../constants'
import type { ExecResult, LoggerLike } from '../types'
import {
  formatDuration,
  getErrorMessage,
  sleep,
  truncateText,
} from '../utils'

const PLAIN_CHUNK_DELAY = 200
const MIN_CHUNK_SIZE = 200

export function formatResult(
  result: ExecResult,
  config: ResolvedConfig,
): string {
  const body: string[] = []

  if (result.timedOut) {
    const seconds = Math.round(result.durationMs / 1000)
    body.push(
      config.onTimeout === 'interrupt'
        ? TEXT.timeoutInterrupted(seconds)
        : TEXT.timeout(seconds),
    )
  }
  if (result.outputLimited) {
    body.push(TEXT.outputLimit(Math.round(config.maxOutputBytes / 1024)))
  }
  if (result.closed) body.push(TEXT.shellClosed)
  if (result.error) {
    const message = /[。.!?！？]$/.test(result.error)
      ? result.error
      : `${result.error}。`
    body.push(`${TEXT.errorPrefix}${message}`)
  }
  if (result.stdout) body.push(result.stdout)
  if (result.stderr) body.push(`${TEXT.stderrHeader}\n${result.stderr}`)

  let text = body.join('\n\n')
  if (!text.trim()) text = TEXT.noOutput

  if (config.maxOutputLength > 0 && text.length > config.maxOutputLength) {
    const truncated = truncateText(text, config.maxOutputLength)
    text = truncated.text + TEXT.truncated
  }

  const meta = [
    TEXT.exitCode(result.exitCode),
    TEXT.duration(formatDuration(result.durationMs)),
    TEXT.cwd(result.cwd),
  ].join('\n')

  return `${text}\n\n${meta}`
}

export function splitText(text: string, limit: number): string[] {
  const size = Math.max(MIN_CHUNK_SIZE, limit)
  if (text.length <= size) return [text]

  const chunks: string[] = []
  let rest = text
  while (rest.length > size) {
    let cut = rest.lastIndexOf('\n', size)
    if (cut < Math.floor(size * 0.6)) cut = size
    chunks.push(rest.slice(0, cut))
    rest = rest.slice(cut).replace(/^\n/, '')
  }
  if (rest) chunks.push(rest)
  return chunks
}

function withChunkHeader(text: string, index: number, total: number): string {
  return total > 1 ? `${TEXT.chunk(index + 1, total)}\n\n${text}` : text
}

/**
 * 实际分段长度：配置值为 0 时用平台默认值；否则取配置值与平台上限的较小值。
 * 平台上限始终优先，避免配置过大仍然触发平台字数限制。
 */
export function resolveChunkLimit(platform: string, configured: number): number {
  const platformLimit = PLATFORM_CHUNK_LIMITS[platform] ?? DEFAULT_CHUNK_LIMIT
  const size = configured > 0 ? Math.min(configured, platformLimit) : platformLimit
  return Math.max(MIN_CHUNK_SIZE, size)
}

export async function sendResult(
  session: Session,
  result: ExecResult,
  config: ResolvedConfig,
  logger: LoggerLike,
): Promise<void> {
  const text = formatResult(result, config)
  const limit = resolveChunkLimit(session.platform, config.chunkSize)
  const chunks = splitText(text, limit)
  const canForward =
    config.mergeForward && FORWARD_SUPPORTED_PLATFORMS.includes(session.platform)

  if (canForward) {
    const sent = await sendForward(session, chunks, logger)
    if (sent >= chunks.length) return
    await sendPlainText(session, chunks, logger, sent)
    return
  }

  if (chunks.length === 1) {
    await safeSend(session, text, logger)
    return
  }

  if (!config.mergeForward) {
    logger.debug('[输出] 已关闭合并转发，使用纯文本分段')
  } else {
    logger.debug(`[输出] 平台 ${session.platform} 不支持合并转发，使用纯文本分段`)
  }
  await sendPlainText(session, chunks, logger, 0)
}

async function sendPlainText(
  session: Session,
  chunks: string[],
  logger: LoggerLike,
  start: number,
): Promise<void> {
  for (let index = start; index < chunks.length; index += 1) {
    await safeSend(session, withChunkHeader(chunks[index], index, chunks.length), logger)
    if (index < chunks.length - 1) await sleep(PLAIN_CHUNK_DELAY)
  }
}

async function sendForward(
  session: Session,
  chunks: string[],
  logger: LoggerLike,
): Promise<number> {
  const botUser = {
    userId: session.bot.selfId,
    nickname: session.bot.user?.name || session.bot.selfId,
  }

  let sent = 0
  try {
    for (
      let index = 0;
      index < chunks.length;
      index += MAX_CHUNKS_PER_FORWARD
    ) {
      const group = chunks.slice(index, index + MAX_CHUNKS_PER_FORWARD)
      const nodes = group.map((chunk, offset) =>
        h(
          'message',
          botUser,
          h.text(withChunkHeader(chunk, index + offset, chunks.length)),
        ),
      )
      await session.send(h('message', { forward: true }, ...nodes))
      sent = index + group.length
      if (sent < chunks.length) await sleep(FORWARD_GROUP_DELAY)
    }
  } catch (error) {
    logger.warn(`[输出] 合并转发失败，已改为逐条发送: ${getErrorMessage(error)}。`)
  }
  return sent
}

async function safeSend(
  session: Session,
  text: string,
  logger: LoggerLike,
): Promise<void> {
  try {
    await session.send(h.text(text))
  } catch (error) {
    logger.debug(`[输出] 发送消息失败: ${getErrorMessage(error)}`)
  }
}
