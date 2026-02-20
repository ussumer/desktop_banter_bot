import type { WindowContext } from '../../shared/types'

interface PromptOptions {
  hasImage?: boolean
}

function normalizeAppName(value: string | null | undefined): string {
  const text = value?.trim()
  return text || '未知应用'
}

function normalizeTitle(value: string | null | undefined): string {
  const text = value?.trim()
  return text || '未命名窗口'
}

function buildContextBlock(ctx: WindowContext | undefined): string {
  if (!ctx) {
    return ['应用: 未知应用', '标题: 未知窗口'].join('\n')
  }

  const appName = normalizeAppName(ctx.appName)
  const title = normalizeTitle(ctx.titleRaw ?? ctx.titleSafe)

  return [`应用: ${appName}`, `标题: ${title}`].join('\n')
}

export function buildRoastPrompt(
  ctx?: WindowContext,
  style = 'default',
  options: PromptOptions = {}
): string {
  const contextBlock = buildContextBlock(ctx)
  const imageHint = options.hasImage ? '有截图' : '无截图'

  return [
    '只做一件事：输出一句中文网友口吻吐槽。',
    '要求：20-100字，可用emoji/颜文字；不要解释，不要编号，不要前后缀；别太正式。',
    `风格: ${style}`,
    `视觉: ${imageHint}`,
    '上下文:',
    contextBlock,
    '现在直接给一句成品。'
  ].join('\n')
}
