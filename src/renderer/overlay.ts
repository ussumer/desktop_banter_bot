type OverlayState = 'hidden' | 'showing' | 'fading'
type ToastShowPayload = { text: string }

type OverlayApi = {
  onToastShow: (listener: (payload: ToastShowPayload) => void) => void
  toastShow: (text: string) => void
}

const bubble = document.getElementById('bubble')
const overlayApi = (window as Window & { overlay?: OverlayApi }).overlay

if (!bubble) {
  throw new Error('overlay bubble element not found')
}

let state: OverlayState = 'hidden'
let hideTimer: ReturnType<typeof setTimeout> | null = null

function clearHideTimer(): void {
  if (!hideTimer) {
    return
  }
  clearTimeout(hideTimer)
  hideTimer = null
}

function hideImmediately(): void {
  clearHideTimer()
  bubble.classList.remove('is-visible', 'is-fading')
  bubble.classList.add('is-hidden')
  state = 'hidden'
}

function startFade(): void {
  if (state === 'hidden') {
    return
  }

  bubble.classList.remove('is-visible', 'is-hidden')
  bubble.classList.add('is-fading')
  state = 'fading'
}

function show(text: string): void {
  bubble.textContent = text
  bubble.classList.remove('is-hidden', 'is-fading')
  bubble.classList.add('is-visible')
  state = 'showing'

  clearHideTimer()
  hideTimer = setTimeout(() => {
    startFade()
  }, 3000)
}

bubble.addEventListener('transitionend', (event: TransitionEvent) => {
  if (event.propertyName !== 'opacity') {
    return
  }
  if (state !== 'fading') {
    return
  }
  hideImmediately()
})

hideImmediately()

if (overlayApi) {
  overlayApi.onToastShow(({ text }) => {
    show(text)
  })
}
