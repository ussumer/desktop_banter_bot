import activeWin from 'active-win'
import { isBlacklisted } from './blacklist'
import type { WindowBounds, WindowContext } from '../shared/types'

const SENSITIVE_TITLE_PLACEHOLDER = '某个敏感窗口'
const UNTITLED_PLACEHOLDER = '未命名窗口'

function normalizeString(value: unknown): string | null {
  if (typeof value !== 'string') {
    return null
  }
  const trimmed = value.trim()
  return trimmed ? trimmed : null
}

function normalizeBounds(value: unknown): WindowBounds | null {
  if (!value || typeof value !== 'object') {
    return null
  }

  const candidate = value as Record<string, unknown>
  const x = candidate.x
  const y = candidate.y
  const width = candidate.width
  const height = candidate.height

  if (
    typeof x !== 'number' ||
    typeof y !== 'number' ||
    typeof width !== 'number' ||
    typeof height !== 'number'
  ) {
    return null
  }

  return { x, y, width, height }
}

export async function getWindowContext(): Promise<WindowContext> {
  try {
    const activeWindow = await activeWin()
    const owner = activeWindow?.owner as
      | { name?: unknown; processName?: unknown }
      | undefined

    const appName = normalizeString(owner?.name) ?? normalizeString(owner?.processName)
    const titleRaw = normalizeString(activeWindow?.title)
    const bounds = normalizeBounds(activeWindow?.bounds)
    const isSensitive = isBlacklisted(appName, titleRaw)

    return {
      appName,
      titleRaw,
      titleSafe: isSensitive ? SENSITIVE_TITLE_PLACEHOLDER : titleRaw ?? UNTITLED_PLACEHOLDER,
      bounds,
      isSensitive
    }
  } catch {
    return {
      appName: null,
      titleRaw: null,
      titleSafe: UNTITLED_PLACEHOLDER,
      bounds: null,
      isSensitive: false
    }
  }
}
