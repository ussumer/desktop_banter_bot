import { roastLocal } from '../roastLocal'
import type { WindowContext } from '../../shared/types'
import { captureRoastImage } from './capture'
import { GeminiError, type GeminiErrorCode, generateGeminiRoast, hasGeminiApiKey } from './geminiClient'
import { buildRoastPrompt } from './prompt'

const MAX_TOAST_LENGTH = 100
const MIN_TOAST_LENGTH = 8
const MISSING_KEY_NOTICE = '未配置KEY，使用本地吐槽'
const FALLBACK_TEXT = '先深呼吸再继续'

const PREFIX_LABEL_REGEX = /^(吐槽|建议|回复|输出|结果|一句话|答案)[:：]\s*/i
const LEADING_CHATTER_REGEX = /^(好的|当然|那么|这里是|你可以|可以说|给你一句|建议你|不妨|请)\s*/i
const LIST_PREFIX_REGEX = /^([0-9]+[).、]|[-*•])\s*/

let missingKeyNoticeShown = false
let pendingNotice: string | null = null

function isDebugEnabled(): boolean {
  const value = process.env.DEBUG_GEMINI?.trim().toLowerCase()
  return value === '1' || value === 'true' || value === 'yes'
}

function clampText(text: string): string {
  const chars = Array.from(text)
  if (chars.length <= MAX_TOAST_LENGTH) {
    return text
  }
  return chars.slice(0, MAX_TOAST_LENGTH).join('')
}

function textLength(text: string): number {
  return Array.from(text).length
}

function sanitizeText(input: string, ctx?: WindowContext): string {
  void ctx

  const normalized = input
    .replace(/```[\s\S]*?```/g, ' ')
    .replace(/\r?\n|\r/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

  return clampText(normalized)
}

function normalizeSpokenTone(input: string): string {
  let normalized = input.trim()
  normalized = normalized.split(/\r?\n/).find((line) => line.trim())?.trim() || normalized
  normalized = normalized.replace(LIST_PREFIX_REGEX, '')
  normalized = normalized.replace(PREFIX_LABEL_REGEX, '')
  normalized = normalized.replace(LEADING_CHATTER_REGEX, '')
  normalized = normalized.replace(/\s+/g, ' ').trim()

  return clampText(normalized)
}

function getFallbackText(ctx?: WindowContext, style?: string): string {
  const local = sanitizeText(roastLocal(ctx, style), ctx)
  if (local) {
    return local
  }
  return sanitizeText(FALLBACK_TEXT, ctx)
}

function maybeQueueMissingKeyNotice(reason: GeminiErrorCode | 'UNKNOWN'): void {
  if (reason !== 'MISSING_KEY' || missingKeyNoticeShown) {
    return
  }
  pendingNotice = MISSING_KEY_NOTICE
}

function debugLog(data: {
  durationMs: number
  usedFallback: boolean
  usedImage: boolean
  reason: GeminiErrorCode | 'UNKNOWN' | 'OK' | 'TOO_SHORT'
  hasContext: boolean
  isSensitive: boolean
}): void {
  if (!isDebugEnabled()) {
    return
  }

  console.log('[roast]', data)
}

export function consumeRoastNotice(): string | null {
  if (!pendingNotice) {
    return null
  }

  const text = pendingNotice
  pendingNotice = null
  missingKeyNoticeShown = true
  return text
}

export async function roast(ctx?: WindowContext, style?: string): Promise<string> {
  const startedAt = Date.now()
  let usedImage = false

  if (!hasGeminiApiKey()) {
    maybeQueueMissingKeyNotice('MISSING_KEY')
    const fallback = getFallbackText(ctx, style)
    debugLog({
      durationMs: Date.now() - startedAt,
      usedFallback: true,
      usedImage: false,
      reason: 'MISSING_KEY',
      hasContext: Boolean(ctx),
      isSensitive: Boolean(ctx?.isSensitive)
    })
    return fallback
  }

  try {
    const image = await captureRoastImage()
    usedImage = Boolean(image)
    const prompt = buildRoastPrompt(ctx, style, { hasImage: usedImage })
    const geminiText = await generateGeminiRoast({ prompt, image })
    const text = normalizeSpokenTone(sanitizeText(geminiText, ctx))

    if (!text) {
      throw new GeminiError('EMPTY_TEXT', 'Gemini text empty after sanitize')
    }
    if (textLength(text) < MIN_TOAST_LENGTH) {
      const fallback = getFallbackText(ctx, style)
      debugLog({
        durationMs: Date.now() - startedAt,
        usedFallback: true,
        usedImage,
        reason: 'TOO_SHORT',
        hasContext: Boolean(ctx),
        isSensitive: Boolean(ctx?.isSensitive)
      })
      return fallback
    }
    debugLog({
      durationMs: Date.now() - startedAt,
      usedFallback: false,
      usedImage,
      reason: 'OK',
      hasContext: Boolean(ctx),
      isSensitive: Boolean(ctx?.isSensitive)
    })

    return text
  } catch (error: unknown) {
    const reason = toErrorCode(error)
    maybeQueueMissingKeyNotice(reason)

    const fallback = getFallbackText(ctx, style)

    debugLog({
      durationMs: Date.now() - startedAt,
      usedFallback: true,
      usedImage,
      reason,
      hasContext: Boolean(ctx),
      isSensitive: Boolean(ctx?.isSensitive)
    })

    return fallback
  }
}

function toErrorCode(error: unknown): GeminiErrorCode | 'UNKNOWN' {
  if (error instanceof GeminiError) {
    return error.code
  }
  return 'UNKNOWN'
}
