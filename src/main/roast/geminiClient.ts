const DEFAULT_MODEL = 'gemini-2.5-flash'
const DEFAULT_TIMEOUT_MS = 5000
const DEFAULT_BASE_URL = 'https://generativelanguage.googleapis.com'
const DEFAULT_PATH_TEMPLATE = '/v1beta/models/{model}:generateContent'
const DEFAULT_MAX_OUTPUT_TOKENS = 180
const DEFAULT_TEMPERATURE = 1.1

type AuthMode = 'query' | 'bearer' | 'x-goog-api-key'
type PayloadMode = 'gemini' | 'openai'

export type GeminiErrorCode = 'MISSING_KEY' | 'TIMEOUT' | 'REQUEST_FAILED' | 'EMPTY_TEXT'

export interface GeminiImagePart {
  mimeType: string
  dataBase64: string
}

export interface GeminiRoastRequest {
  prompt: string
  image?: GeminiImagePart
}

export class GeminiError extends Error {
  readonly code: GeminiErrorCode

  constructor(code: GeminiErrorCode, message: string) {
    super(message)
    this.name = 'GeminiError'
    this.code = code
  }
}

function normalizeTimeoutMs(value: string | undefined): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_TIMEOUT_MS
  }
  return Math.floor(parsed)
}

function normalizeMaxOutputTokens(value: string | undefined): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return DEFAULT_MAX_OUTPUT_TOKENS
  }
  return Math.floor(parsed)
}

function normalizeTemperature(value: string | undefined): number {
  const parsed = Number(value)
  if (!Number.isFinite(parsed) || parsed < 0) {
    return DEFAULT_TEMPERATURE
  }
  return parsed
}

function normalizeAuthMode(value: string | undefined): AuthMode {
  const mode = value?.trim().toLowerCase()
  if (mode === 'bearer') {
    return 'bearer'
  }
  if (mode === 'x-goog-api-key') {
    return 'x-goog-api-key'
  }
  return 'query'
}

function normalizePayloadMode(value: string | undefined): PayloadMode {
  const mode = value?.trim().toLowerCase()
  if (mode === 'openai') {
    return 'openai'
  }
  return 'gemini'
}

function sanitizeBaseUrl(baseUrl: string): string {
  return baseUrl.endsWith('/') ? baseUrl : `${baseUrl}/`
}

function resolveEndpoint(model: string): URL {
  const directUrl = process.env.GEMINI_API_URL?.trim()
  if (directUrl) {
    return new URL(directUrl)
  }

  const baseUrl = sanitizeBaseUrl(process.env.GEMINI_API_BASE_URL?.trim() || DEFAULT_BASE_URL)
  const pathTemplate = process.env.GEMINI_API_PATH_TEMPLATE?.trim() || DEFAULT_PATH_TEMPLATE
  const path = pathTemplate.replace('{model}', model)

  return new URL(path.replace(/^\//, ''), baseUrl)
}

function buildRequestBody(
  prompt: string,
  model: string,
  payloadMode: PayloadMode,
  image: GeminiImagePart | undefined,
  maxOutputTokens: number,
  temperature: number
): Record<string, unknown> {
  if (payloadMode === 'openai') {
    const content = image
      ? [
          { type: 'text', text: prompt },
          {
            type: 'image_url',
            image_url: { url: `data:${image.mimeType};base64,${image.dataBase64}` }
          }
        ]
      : prompt

    return {
      model,
      messages: [{ role: 'user', content }],
      stream: false,
      max_tokens: maxOutputTokens,
      temperature
    }
  }

  const parts: Array<Record<string, unknown>> = [{ text: prompt }]
  if (image) {
    parts.push({
      inlineData: {
        mimeType: image.mimeType,
        data: image.dataBase64
      }
    })
  }

  return {
    contents: [{ role: 'user', parts }],
    generationConfig: {
      maxOutputTokens,
      temperature
    }
  }
}

function readMessageContent(value: unknown): string {
  if (typeof value === 'string') {
    return value.trim()
  }
  if (value && typeof value === 'object' && !Array.isArray(value)) {
    const objectValue = value as Record<string, unknown>
    const directKeys = ['text', 'content', 'output_text', 'answer', 'reply', 'reasoning_content']
    for (const key of directKeys) {
      const candidate = objectValue[key]
      if (typeof candidate === 'string' && candidate.trim()) {
        return candidate.trim()
      }
    }

    const nestedKeys = ['parts', 'content', 'message', 'delta']
    for (const key of nestedKeys) {
      const nested = objectValue[key]
      const parsedNested = readMessageContent(nested)
      if (parsedNested) {
        return parsedNested
      }
    }

    return ''
  }
  if (!Array.isArray(value)) {
    return ''
  }

  const parts: string[] = []
  for (const item of value) {
    const parsedItem = readMessageContent(item)
    if (parsedItem) {
      parts.push(parsedItem)
    }
  }

  return parts.join(' ').trim()
}

function extractGeminiText(data: unknown): string {
  if (typeof data === 'string') {
    const trimmed = data.trim()
    if (!trimmed) {
      return ''
    }
    if ((trimmed.startsWith('{') && trimmed.endsWith('}')) || (trimmed.startsWith('[') && trimmed.endsWith(']'))) {
      try {
        return extractGeminiText(JSON.parse(trimmed))
      } catch {
        return trimmed
      }
    }
    return trimmed
  }

  if (!data || typeof data !== 'object') {
    return ''
  }

  const response = data as Record<string, unknown>
  const wrappedKeys = ['data', 'result', 'response']
  for (const key of wrappedKeys) {
    const wrapped = response[key]
    const wrappedText = extractGeminiText(wrapped)
    if (wrappedText) {
      return wrappedText
    }
  }

  const directText = response.text
  if (typeof directText === 'string' && directText.trim()) {
    return directText.trim()
  }

  const outputText = response.output_text
  if (typeof outputText === 'string' && outputText.trim()) {
    return outputText.trim()
  }

  const candidates = response.candidates
  if (Array.isArray(candidates)) {
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== 'object') {
        continue
      }
      const content = (candidate as Record<string, unknown>).content
      if (!content || typeof content !== 'object') {
        continue
      }
      const parts = (content as Record<string, unknown>).parts
      if (!Array.isArray(parts)) {
        continue
      }
      for (const part of parts) {
        if (!part || typeof part !== 'object') {
          continue
        }
        const text = (part as Record<string, unknown>).text
        if (typeof text === 'string' && text.trim()) {
          return text.trim()
        }
      }
    }
  }

  const choices = response.choices
  if (Array.isArray(choices)) {
    for (const choice of choices) {
      if (!choice || typeof choice !== 'object') {
        continue
      }
      const message = (choice as Record<string, unknown>).message
      if (message && typeof message === 'object') {
        const parsedContent = readMessageContent(message)
        if (parsedContent) {
          return parsedContent
        }
      }

      const delta = (choice as Record<string, unknown>).delta
      if (delta && typeof delta === 'object') {
        const content = (delta as Record<string, unknown>).content
        const parsedDelta = readMessageContent(content)
        if (parsedDelta) {
          return parsedDelta
        }
      }

      const text = (choice as Record<string, unknown>).text
      if (typeof text === 'string' && text.trim()) {
        return text.trim()
      }

      const generatedText = (choice as Record<string, unknown>).generated_text
      if (typeof generatedText === 'string' && generatedText.trim()) {
        return generatedText.trim()
      }
    }
  }

  const output = response.output
  if (Array.isArray(output)) {
    for (const item of output) {
      if (!item || typeof item !== 'object') {
        continue
      }
      const content = (item as Record<string, unknown>).content
      const parsed = readMessageContent(content)
      if (parsed) {
        return parsed
      }
    }
  }

  return ''
}

function buildAuthHeaders(authMode: AuthMode, apiKey: string): Record<string, string> {
  if (authMode === 'bearer') {
    return { Authorization: `Bearer ${apiKey}` }
  }
  if (authMode === 'x-goog-api-key') {
    return { 'x-goog-api-key': apiKey }
  }
  return {}
}

function serializeErrorBody(payload: unknown): string {
  if (typeof payload === 'string') {
    return payload.slice(0, 200)
  }
  try {
    return JSON.stringify(payload).slice(0, 200)
  } catch {
    return 'unserializable error body'
  }
}

export function hasGeminiApiKey(): boolean {
  return Boolean(process.env.GEMINI_API_KEY?.trim())
}

export async function generateGeminiRoast(request: GeminiRoastRequest): Promise<string> {
  const apiKey = process.env.GEMINI_API_KEY?.trim()
  if (!apiKey) {
    throw new GeminiError('MISSING_KEY', 'GEMINI_API_KEY is missing')
  }

  const model = process.env.GEMINI_MODEL?.trim() || DEFAULT_MODEL
  const timeoutMs = normalizeTimeoutMs(process.env.GEMINI_TIMEOUT_MS)
  const maxOutputTokens = normalizeMaxOutputTokens(process.env.GEMINI_MAX_OUTPUT_TOKENS)
  const temperature = normalizeTemperature(process.env.GEMINI_TEMPERATURE)
  const authMode = normalizeAuthMode(process.env.GEMINI_AUTH_MODE)
  const payloadMode = normalizePayloadMode(process.env.GEMINI_PAYLOAD_MODE)
  const endpoint = resolveEndpoint(model)

  if (authMode === 'query') {
    endpoint.searchParams.set('key', apiKey)
  }

  const body = buildRequestBody(
    request.prompt,
    model,
    payloadMode,
    request.image,
    maxOutputTokens,
    temperature
  )
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
    ...buildAuthHeaders(authMode, apiKey)
  }

  const controller = new AbortController()
  const timer = setTimeout(() => {
    controller.abort()
  }, timeoutMs)

  try {
    const response = await fetch(endpoint, {
      method: 'POST',
      headers,
      body: JSON.stringify(body),
      signal: controller.signal
    })

    let payload: unknown = null
    try {
      payload = await response.json()
    } catch {
      payload = await response.text()
    }

    if (!response.ok) {
      throw new GeminiError(
        'REQUEST_FAILED',
        `Gemini HTTP ${response.status}: ${serializeErrorBody(payload)}`
      )
    }

    const text = extractGeminiText(payload)
    if (!text) {
      throw new GeminiError('EMPTY_TEXT', 'Gemini returned empty text')
    }

    return text
  } catch (error: unknown) {
    if (error instanceof GeminiError) {
      throw error
    }

    if (error instanceof Error && error.name === 'AbortError') {
      throw new GeminiError('TIMEOUT', `Gemini request timed out in ${timeoutMs}ms`)
    }

    throw new GeminiError('REQUEST_FAILED', `Gemini request failed: ${String(error)}`)
  } finally {
    clearTimeout(timer)
  }
}
