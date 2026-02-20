export interface WindowBounds {
  x: number
  y: number
  width: number
  height: number
}

export interface WindowContext {
  appName: string | null
  titleRaw: string | null
  titleSafe: string
  bounds: WindowBounds | null
  isSensitive: boolean
}
