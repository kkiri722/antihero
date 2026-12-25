export type VirtualPressKey = 'ePressed' | 'rPressed' | 'fPressed' | 'spacePressed' | 'tPressed'

export interface VirtualInputState {
  moveX: number
  moveY: number
  focus: boolean
  attackHeld: boolean
  fHeld: boolean
  ePressed: boolean
  rPressed: boolean
  fPressed: boolean
  spacePressed: boolean
  tPressed: boolean
  active: boolean
}

export const virtualInput: VirtualInputState = {
  moveX: 0,
  moveY: 0,
  focus: false,
  attackHeld: false,
  fHeld: false,
  ePressed: false,
  rPressed: false,
  fPressed: false,
  spacePressed: false,
  tPressed: false,
  active: false,
}

export function resetVirtualInput(): void {
  virtualInput.moveX = 0
  virtualInput.moveY = 0
  virtualInput.focus = false
  virtualInput.attackHeld = false
  virtualInput.fHeld = false
  virtualInput.ePressed = false
  virtualInput.rPressed = false
  virtualInput.fPressed = false
  virtualInput.spacePressed = false
  virtualInput.tPressed = false
}

export function triggerVirtualPress(key: VirtualPressKey): void {
  virtualInput[key] = true
}

export function consumeVirtualPress(key: VirtualPressKey): boolean {
  if (!virtualInput[key]) return false
  virtualInput[key] = false
  return true
}

export function dispatchVirtualQteKey(key: string): void {
  if (typeof window === 'undefined') return
  const code =
    key === ' ' ? 'Space' : key.startsWith('Arrow') ? key : `Key${key.toUpperCase()}`
  window.dispatchEvent(new KeyboardEvent('keydown', { key, code, bubbles: true }))
}

export function isTouchDevice(): boolean {
  if (typeof window === 'undefined') return false
  const coarse =
    typeof window.matchMedia === 'function' && window.matchMedia('(pointer: coarse)').matches
  return coarse || navigator.maxTouchPoints > 0
}
