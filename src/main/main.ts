import { app, BrowserWindow, globalShortcut, screen } from 'electron'
import os from 'node:os'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import { getWindowContext } from './activeWindow'
import { makeCooldown } from './cooldown'
import { loadEnvFiles } from './loadEnv'
import { consumeRoastNotice, roast } from './roast/roast'
import { TOAST_SHOW_CHANNEL, type ToastShowPayload } from '../shared/ipc'
import type { WindowContext } from '../shared/types'

const __dirname = path.dirname(fileURLToPath(import.meta.url))

const WIN_WIDTH = 760
const WIN_HEIGHT = 260
const MARGIN = 16
const HOTKEY = 'Control+Alt+T'
const HOTKEY_COOLDOWN_MS = 5000
const HOTKEY_REGISTER_FAILED_MESSAGE = '热键注册失败'
const HOTKEY_FALLBACK_MESSAGE = '先深呼吸再继续'
const MAX_TOAST_LENGTH = 100
const DEBUG_WINDOW_CONTEXT = false
const ROAST_STYLE = 'default'

const hotkeyCooldown = makeCooldown(HOTKEY_COOLDOWN_MS)
const PROJECT_ROOT = path.resolve(__dirname, '../..')

loadEnvFiles(PROJECT_ROOT)

app.setPath('userData', path.join(os.tmpdir(), 'desktop-banter-bot'))

function clampToastText(text: string): string {
  const normalized = text.trim()
  const chars = Array.from(normalized)
  if (chars.length <= MAX_TOAST_LENGTH) {
    return normalized
  }
  return chars.slice(0, MAX_TOAST_LENGTH).join('')
}

function formatCooldownText(remainingMs: number): string {
  if (remainingMs <= 0) {
    return '冷却中'
  }
  const seconds = Math.max(0.1, Math.ceil(remainingMs / 100) / 10)
  return clampToastText(`冷却中 ${seconds.toFixed(1)}s`)
}

function sendToast(overlayWindow: BrowserWindow, text: string): void {
  if (overlayWindow.isDestroyed()) {
    return
  }

  const payload: ToastShowPayload = { text: clampToastText(text) }
  const send = () => {
    if (overlayWindow.isDestroyed()) {
      return
    }
    overlayWindow.webContents.send(TOAST_SHOW_CHANNEL, payload)
  }

  if (overlayWindow.webContents.isLoading()) {
    overlayWindow.webContents.once('did-finish-load', send)
    return
  }

  send()
}

function runReadyToastSelfTest(overlayWindow: BrowserWindow): void {
  overlayWindow.webContents.once('did-finish-load', () => {
    setTimeout(() => {
      sendToast(overlayWindow, 'MM chat mode ready: Ctrl+Alt+T')
    }, 1000)
  })
}

function createOverlayWindow(): BrowserWindow {
  const { x, y, width } = screen.getPrimaryDisplay().workArea
  const windowX = x + width - WIN_WIDTH - MARGIN
  const windowY = y + MARGIN

  const overlayWindow = new BrowserWindow({
    x: windowX,
    y: windowY,
    width: WIN_WIDTH,
    height: WIN_HEIGHT,
    frame: false,
    transparent: true,
    backgroundColor: '#00000000',
    alwaysOnTop: true,
    resizable: false,
    movable: false,
    skipTaskbar: true,
    focusable: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
      preload: path.join(__dirname, '../preload/preload.mjs')
    }
  })

  overlayWindow.setAlwaysOnTop(true, 'screen-saver')
  overlayWindow.setIgnoreMouseEvents(true, { forward: true })
  runReadyToastSelfTest(overlayWindow)

  const devServerUrl = process.env.ELECTRON_RENDERER_URL
  if (devServerUrl) {
    overlayWindow.loadURL(new URL('overlay.html', devServerUrl).toString())
  } else {
    overlayWindow.loadFile(path.join(__dirname, '../renderer/overlay.html'))
  }
  overlayWindow.showInactive()

  return overlayWindow
}

function debugWindowContext(context: WindowContext): void {
  if (!DEBUG_WINDOW_CONTEXT) {
    return
  }
  console.log('[window-context]', {
    appName: context.appName,
    bounds: context.bounds
  })
}

async function onHotkeyPressed(overlayWindow: BrowserWindow): Promise<void> {
  try {
    const now = Date.now()
    if (hotkeyCooldown.isCooling(now)) {
      sendToast(overlayWindow, formatCooldownText(hotkeyCooldown.remainingMs(now)))
      return
    }

    hotkeyCooldown.mark(now)
    let context: WindowContext | undefined
    try {
      context = await getWindowContext()
      if (context) {
        debugWindowContext(context)
      }
    } catch {
      context = undefined
    }

    const text = await roast(context, ROAST_STYLE)
    const notice = consumeRoastNotice()

    if (notice) {
      sendToast(overlayWindow, notice)
      setTimeout(() => {
        sendToast(overlayWindow, text)
      }, 450)
      return
    }

    sendToast(overlayWindow, text)
  } catch (error) {
    console.error('[hotkey] callback failed', error)
    sendToast(overlayWindow, HOTKEY_FALLBACK_MESSAGE)
  }
}

function registerHotkey(overlayWindow: BrowserWindow): void {
  try {
    const registered = globalShortcut.register(HOTKEY, () => {
      void onHotkeyPressed(overlayWindow)
    })

    if (!registered) {
      console.error(`[hotkey] register failed: ${HOTKEY}`)
      sendToast(overlayWindow, HOTKEY_REGISTER_FAILED_MESSAGE)
    }
  } catch (error) {
    console.error(`[hotkey] register exception: ${HOTKEY}`, error)
    sendToast(overlayWindow, HOTKEY_REGISTER_FAILED_MESSAGE)
  }
}

app.whenReady().then(() => {
  const overlayWindow = createOverlayWindow()
  registerHotkey(overlayWindow)
})

app.on('window-all-closed', () => {
  app.quit()
})

app.on('will-quit', () => {
  globalShortcut.unregisterAll()
})
