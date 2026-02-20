# Electron M3 Multimodal Overlay (Windows Only)

Transparent always-on-top overlay with global hotkey roast generation.

Current behavior:

- click-through overlay, no taskbar, top-right fixed position
- toast show/update/fade handled by renderer (3s + fade)
- hotkey `Ctrl+Alt+T`
- 5s cooldown unchanged
- roast pipeline: multimodal (screenshot + context) -> fallback local roast
- relaxed chat mode: toast up to 100 chars, emoji/颜文字 allowed
- blacklist masking disabled (privacy filtering off)

## Requirements

- Windows 10/11
- Node.js 20+
- Run install/dev/build from Windows PowerShell

## Install

```powershell
cd C:\dev\desktop_banter_bot
npm install
```

## File Config (Recommended)

```powershell
Copy-Item .env.example .env.local
```

Edit `.env.local`, then run:

```powershell
npm run dev
```

`src/main/loadEnv.ts` auto-loads `.env` and `.env.local` (existing system env vars still take priority).

## Environment Variables

Required:

- `GEMINI_API_KEY`

Common:

- `GEMINI_MODEL` (default `gemini-2.5-flash`)
- `GEMINI_TIMEOUT_MS` (default `5000`)
- `GEMINI_MAX_OUTPUT_TOKENS` (default `180`)
- `GEMINI_TEMPERATURE` (default `1.1`)
- `DEBUG_GEMINI` (`1/true` to print non-sensitive stats)

Multimodal:

- `MULTIMODAL_ENABLED` (default `1`)
- `MULTIMODAL_IMAGE_MAX_SIDE` (default `720`)
- `MULTIMODAL_IMAGE_MAX_BYTES` (default `180000`)
- `MULTIMODAL_IMAGE_CODEC` (`jpeg` default, or `png`)
- `MULTIMODAL_JPEG_QUALITY` (default `72`)
- `MULTIMODAL_SCREEN_ID` (optional, choose monitor)

Gateway:

- `GEMINI_API_URL` (highest priority, full endpoint)
- `GEMINI_API_BASE_URL`
- `GEMINI_API_PATH_TEMPLATE` (default `/v1beta/models/{model}:generateContent`)
- `GEMINI_AUTH_MODE` (`query` / `bearer` / `x-goog-api-key`)
- `GEMINI_PAYLOAD_MODE` (`gemini` / `openai`)

## DeepSeek Example (.env.local)

```env
GEMINI_API_KEY=your_deepseek_key
GEMINI_API_URL=https://api.deepseek.com/chat/completions
GEMINI_AUTH_MODE=bearer
GEMINI_PAYLOAD_MODE=openai
GEMINI_MODEL=deepseek-chat
GEMINI_TIMEOUT_MS=10000
GEMINI_MAX_OUTPUT_TOKENS=180
GEMINI_TEMPERATURE=1.1
DEBUG_GEMINI=1
MULTIMODAL_ENABLED=1
MULTIMODAL_IMAGE_MAX_SIDE=720
MULTIMODAL_IMAGE_MAX_BYTES=180000
MULTIMODAL_IMAGE_CODEC=jpeg
MULTIMODAL_JPEG_QUALITY=72
```

## Privacy Boundary

- Current config intentionally disables blacklist masking for debugging chat style.
- Active window title can be used directly in roast prompt/output.

## Fallback Rules

Fallback to local roast if any of the following happens:

- missing key
- timeout
- request/network failure
- empty model text
- screenshot capture failure (then degrades to text-only model call or local fallback)

First missing-key trigger also shows once:

- `未配置KEY，使用本地吐槽`

## Smoke Check

1. Start app: toast shows `MM chat mode ready: Ctrl+Alt+T`
2. No key: hotkey still gives local roast
3. With key: hotkey gives model roast (longer chat tone, up to 100 chars)
4. During cooldown (5s): only `冷却中 ...`
5. Bubble supports longer multiline text

## Latency Tuning

- If timeout is high, first reduce image payload:
  - `MULTIMODAL_IMAGE_MAX_SIDE=640`
  - `MULTIMODAL_IMAGE_MAX_BYTES=120000`
  - `MULTIMODAL_IMAGE_CODEC=jpeg`
- If output is too short:
  - increase `GEMINI_MAX_OUTPUT_TOKENS` to `220`
  - keep `GEMINI_TEMPERATURE` around `1.0~1.2`

## Build

```powershell
npm run build
```
