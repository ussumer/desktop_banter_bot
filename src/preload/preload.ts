import { contextBridge, ipcRenderer } from 'electron'
import { TOAST_SHOW_CHANNEL, type ToastShowPayload } from '../shared/ipc'

type ToastListener = (payload: ToastShowPayload) => void

const toastListeners = new Set<ToastListener>()

function notifyToastListeners(payload: ToastShowPayload): void {
  for (const listener of toastListeners) {
    listener(payload)
  }
}

function normalizeToastPayload(input: unknown): ToastShowPayload | null {
  if (!input || typeof input !== 'object') {
    return null
  }

  const text = Reflect.get(input, 'text')
  if (typeof text !== 'string') {
    return null
  }

  return { text }
}

ipcRenderer.on(TOAST_SHOW_CHANNEL, (_event, payload: unknown) => {
  const normalized = normalizeToastPayload(payload)
  if (!normalized) {
    return
  }
  notifyToastListeners(normalized)
})

contextBridge.exposeInMainWorld('overlay', {
  onToastShow(listener: ToastListener) {
    toastListeners.add(listener)
  },
  toastShow(text: string) {
    if (typeof text !== 'string') {
      return
    }
    notifyToastListeners({ text })
  }
})
