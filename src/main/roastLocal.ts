import type { WindowContext } from '../shared/types'

const MAX_ROAST_LENGTH = 100
const FALLBACK_ROAST = '先深呼吸再继续'

const GENERIC_ROASTS: string[] = [
  '你先别急，这波看起来还能救一下',
  '先把日志翻一遍，答案多半在里面',
  '这把稳住节奏，马上就能看到曙光',
  '你这专注度有点狠，继续冲',
  '先交付再优化，别一口吃成胖子',
  '今天又是和 bug 互相拿捏的一天',
  '别慌，问题就在你刚改的附近',
  '你都盯这么久了，再顶一下就过了',
  '这锅先让缓存背一下也不是不行',
  '先复现，再动刀，这样最稳',
  '你这手速可以，脑子也别掉线',
  '慢慢拆，别一下子全重构掉',
  '这页看着凶，其实可以一点点驯服',
  '你先喝口水，回来继续正面刚',
  '这次别贪，先把主线跑通',
  '你这状态不错，今天真能搞定它',
  '先别上头，稳扎稳打更像高手',
  '这活儿就差临门一脚了',
  '先把坑填平，再谈优雅',
  '问题不大，咱们慢慢把它掰正'
]

const UNTITLED_PLACEHOLDER = '未命名窗口'

function clampLength(text: string): string {
  const trimmed = text.trim()
  const chars = Array.from(trimmed)
  if (chars.length <= MAX_ROAST_LENGTH) {
    return trimmed
  }
  return chars.slice(0, MAX_ROAST_LENGTH).join('')
}

function pickOne(candidates: string[]): string {
  const index = Math.floor(Math.random() * candidates.length)
  return candidates[index] ?? FALLBACK_ROAST
}

function shorten(text: string, maxLength: number): string {
  const chars = Array.from(text.trim())
  if (chars.length <= maxLength) {
    return chars.join('')
  }
  return chars.slice(0, maxLength).join('')
}

function buildSensitiveRoast(ctx: WindowContext): string {
  if (!ctx.appName) {
    return pickOne(GENERIC_ROASTS)
  }

  const app = shorten(ctx.appName, 8)
  return pickOne([
    `${app} 先缓缓，别一把把自己点燃`,
    `${app} 里别着急，先把线头理顺`,
    `还在 ${app} 忙活呢，节奏挺稳`,
    `${app} 先稳一手，别急着 all in`
  ])
}

function buildContextRoast(ctx: WindowContext): string {
  if (ctx.isSensitive) {
    return buildSensitiveRoast(ctx)
  }

  const app = ctx.appName ? shorten(ctx.appName, 8) : null

  if (app) {
    return pickOne([
      `又在 ${app} 折腾呢，这波你是认真的`,
      `${app} 先稳一手，别让它把你带跑偏`,
      `${app} 这把能成，先别自己吓自己`,
      `${app} 先别上头，按步骤来更快`,
      `${app} 慢点推进，稳就是快`
    ])
  }

  const titleSafe = ctx.titleSafe && ctx.titleSafe !== UNTITLED_PLACEHOLDER ? ctx.titleSafe : null
  const shortTitle = titleSafe ? shorten(titleSafe, 6) : null
  if (shortTitle) {
    return pickOne([
      `还在看 ${shortTitle} 呢，你这耐心可以`,
      `${shortTitle} 先别急，马上就顺了`,
      `${shortTitle} 稳着来，这波能打赢`
    ])
  }

  return pickOne(GENERIC_ROASTS)
}

export function roastLocal(ctx?: WindowContext, style?: string): string {
  try {
    void style

    const selected = ctx ? buildContextRoast(ctx) : pickOne(GENERIC_ROASTS)
    return clampLength(selected)
  } catch {
    return FALLBACK_ROAST
  }
}
