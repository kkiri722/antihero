export type AimMode = 'keyboard' | 'mouse'

export interface GameInputState {
  moveX: number
  moveY: number
  aimX: number
  aimY: number
  firing: boolean
  dashPressed: boolean
  counterPressed: boolean
  soulPressed: boolean
  ultPressed: boolean
}

export interface RawInputSnapshot {
  up: boolean
  down: boolean
  left: boolean
  right: boolean
  qDown: boolean
  ePressed: boolean
  rPressed: boolean
  fPressed: boolean
  spacePressed: boolean
  pointerDown: boolean
  mouseLeftDown: boolean
  mouseRightQueued: boolean
  aimMode: AimMode
  heroX: number
  heroY: number
  heroAimY: number
  mouseWorldX: number
  mouseWorldY: number
  nearestTarget: { x: number; y: number } | null
}

export function resolveGameInput(
  raw: RawInputSnapshot,
  prevFacing: { x: number; y: number }
): { state: GameInputState; facing: { x: number; y: number }; nextAimMode: AimMode } {
  let moveX = (raw.right ? 1 : 0) - (raw.left ? 1 : 0)
  let moveY = (raw.down ? 1 : 0) - (raw.up ? 1 : 0)
  const mLen = Math.hypot(moveX, moveY)
  if (mLen > 0) {
    moveX /= mLen
    moveY /= mLen
  }

  const facing = mLen > 0 ? { x: moveX, y: moveY } : prevFacing
  const nextAimMode: AimMode =
    (raw.qDown || raw.ePressed || raw.rPressed) && !raw.pointerDown ? 'keyboard' : raw.aimMode

  let aimX = facing.x
  let aimY = facing.y
  if (nextAimMode === 'mouse') {
    const dx = raw.mouseWorldX - raw.heroX
    const dy = raw.mouseWorldY - raw.heroY
    const dLen = Math.hypot(dx, dy)
    if (dLen >= 1e-4) {
      aimX = dx / dLen
      aimY = dy / dLen
    }
  } else if (raw.nearestTarget) {
    const dx = raw.nearestTarget.x - raw.heroX
    const dy = raw.nearestTarget.y - raw.heroAimY
    const dLen = Math.hypot(dx, dy)
    if (dLen >= 1e-4) {
      aimX = dx / dLen
      aimY = dy / dLen
    }
  }

  return {
    state: {
      moveX,
      moveY,
      aimX,
      aimY,
      firing: raw.qDown || raw.mouseLeftDown,
      dashPressed: raw.spacePressed,
      counterPressed: raw.fPressed,
      soulPressed: raw.mouseRightQueued || raw.ePressed,
      ultPressed: raw.rPressed,
    },
    facing,
    nextAimMode,
  }
}
