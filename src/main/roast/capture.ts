import { nativeImage } from 'electron'
import type { GeminiImagePart } from './geminiClient'

const DEFAULT_MAX_SIDE = 960
const DEFAULT_MAX_BYTES = 180_000
const MIN_SIDE = 320
const DEFAULT_CODEC = 'jpeg'
const DEFAULT_JPEG_QUALITY = 72

type ScreenshotFn = (options?: Record<string, unknown>) => Promise<Buffer>
type ImageCodec = 'png' | 'jpeg'

function parseBoolean(value: string | undefined, fallback: boolean): boolean {
  if (!value) {
    return fallback
  }
  const normalized = value.trim().toLowerCase()
  if (normalized === '1' || normalized === 'true' || normalized === 'yes') {
    return true
  }
  if (normalized === '0' || normalized === 'false' || normalized === 'no') {
    return false
  }
  return fallback
}

function parsePositiveInt(value: string | undefined, fallback: number): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return fallback
  }
  return Math.floor(parsed)
}

function isMultimodalEnabled(): boolean {
  return parseBoolean(process.env.MULTIMODAL_ENABLED, true)
}

function getMaxSide(): number {
  return parsePositiveInt(process.env.MULTIMODAL_IMAGE_MAX_SIDE, 720)
}

function getMaxBytes(): number {
  return parsePositiveInt(process.env.MULTIMODAL_IMAGE_MAX_BYTES, DEFAULT_MAX_BYTES)
}

function getImageCodec(): ImageCodec {
  const raw = process.env.MULTIMODAL_IMAGE_CODEC?.trim().toLowerCase() || DEFAULT_CODEC
  if (raw === 'png') {
    return 'png'
  }
  return 'jpeg'
}

function getJpegQuality(): number {
  const quality = parsePositiveInt(process.env.MULTIMODAL_JPEG_QUALITY, DEFAULT_JPEG_QUALITY)
  return Math.min(100, Math.max(30, quality))
}

async function loadScreenshotFn(): Promise<ScreenshotFn> {
  const moduleValue = (await import('screenshot-desktop')) as unknown
  const moduleAsRecord = moduleValue as Record<string, unknown>

  if (typeof moduleAsRecord.default === 'function') {
    return moduleAsRecord.default as ScreenshotFn
  }
  if (typeof moduleValue === 'function') {
    return moduleValue as ScreenshotFn
  }

  throw new Error('Invalid screenshot-desktop module export')
}

function clampDimensions(width: number, height: number, maxSide: number): { width: number; height: number } {
  const longest = Math.max(width, height)
  if (longest <= maxSide) {
    return { width, height }
  }

  const ratio = maxSide / longest
  return {
    width: Math.max(MIN_SIDE, Math.floor(width * ratio)),
    height: Math.max(MIN_SIDE, Math.floor(height * ratio))
  }
}

function encodeImage(image: Electron.NativeImage, codec: ImageCodec, jpegQuality: number): Buffer {
  if (codec === 'png') {
    return image.toPNG()
  }
  return image.toJPEG(jpegQuality)
}

function optimizeImage(
  buffer: Buffer,
  maxSide: number,
  maxBytes: number,
  codec: ImageCodec,
  jpegQuality: number
): Buffer {
  let image = nativeImage.createFromBuffer(buffer)
  if (image.isEmpty()) {
    return buffer
  }

  let size = image.getSize()
  const clamped = clampDimensions(size.width, size.height, maxSide)
  if (clamped.width !== size.width || clamped.height !== size.height) {
    image = image.resize({ width: clamped.width, height: clamped.height, quality: 'good' })
    size = image.getSize()
  }

  let output = encodeImage(image, codec, jpegQuality)
  if (output.length <= maxBytes) {
    return output
  }

  for (let i = 0; i < 4 && output.length > maxBytes; i += 1) {
    const current = image.getSize()
    const ratio = Math.sqrt(maxBytes / output.length) * 0.95
    const nextWidth = Math.max(MIN_SIDE, Math.floor(current.width * ratio))
    const nextHeight = Math.max(MIN_SIDE, Math.floor(current.height * ratio))

    if (nextWidth >= current.width && nextHeight >= current.height) {
      break
    }

    image = image.resize({ width: nextWidth, height: nextHeight, quality: 'good' })
    output = encodeImage(image, codec, jpegQuality)
  }

  return output
}

export async function captureRoastImage(): Promise<GeminiImagePart | undefined> {
  if (!isMultimodalEnabled()) {
    return undefined
  }

  try {
    const screenshot = await loadScreenshotFn()
    const screenIdRaw = process.env.MULTIMODAL_SCREEN_ID?.trim()
    const screenId = screenIdRaw ? Number(screenIdRaw) : undefined
    const sourceBuffer = await screenshot({
      format: 'png',
      ...(Number.isFinite(screenId) ? { screen: screenId } : {})
    })

    if (!Buffer.isBuffer(sourceBuffer) || sourceBuffer.length === 0) {
      return undefined
    }

    const codec = getImageCodec()
    const optimized = optimizeImage(
      sourceBuffer,
      getMaxSide(),
      getMaxBytes(),
      codec,
      getJpegQuality()
    )
    return {
      mimeType: codec === 'png' ? 'image/png' : 'image/jpeg',
      dataBase64: optimized.toString('base64')
    }
  } catch {
    return undefined
  }
}
