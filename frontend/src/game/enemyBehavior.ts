export type BatPhase = 'orbit' | 'windup' | 'lunge' | 'recover'

export const ENEMY_ROLES = {
  todo: {
    maxHp: 68,
    eliteMaxHp: 165,
    speed: 62,
    eliteSpeed: 74,
    dmg: 6,
    eliteDmg: 9,
    radius: 20,
    eliteRadius: 26,
    hitFlinchSec: 0.14,
    eliteHitFlinchSec: 0.09,
    flinchMoveMult: 0.12,
    knockbackScale: 0.55,
    eliteKnockbackScale: 0.35,
    separationGap: 14,
    separationWeight: 0.85,
    flankSpread: 0.22,
  },
  bat: {
    maxHp: 38,
    speed: 215,
    lungeSpeed: 560,
    dmg: 12,
    radius: 19,
    knockbackScale: 1.15,
    orbitMinDist: 165,
    orbitMaxDist: 265,
    lungeTriggerDist: 430,
    orbitCooldownMin: 1.25,
    orbitCooldownRand: 0.65,
    windupSec: 0.36,
    windupPullbackSpeed: 65,
    lungeSec: 0.34,
    recoverSec: 0.36,
  },
} as const

export interface TodoPeer {
  id: number
  x: number
  y: number
  radius: number
}

export interface TodoStepParams {
  id: number
  x: number
  y: number
  radius: number
  speed: number
  staggerTimer: number
  flankBias: number
  heroX: number
  heroY: number
  peers: readonly TodoPeer[]
}

export function computeTodoStep(params: TodoStepParams): { mx: number; my: number } {
  const { id, x, y, radius, speed, staggerTimer, flankBias, heroX, heroY, peers } = params
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist

  let sepX = 0
  let sepY = 0
  for (const peer of peers) {
    if (peer.id === id) continue
    const minDist = radius + peer.radius + ENEMY_ROLES.todo.separationGap
    const px = x - peer.x
    const py = y - peer.y
    const pd = Math.hypot(px, py)
    if (pd >= minDist) continue
    const strength = (minDist - pd) / minDist
    if (pd < 0.001) {
      // Deterministic push direction prevents NaN when two zombies spawn on the exact same pixel
      sepX += Math.cos(id) * strength
      sepY += Math.sin(id) * strength
    } else {
      sepX += (px / pd) * strength
      sepY += (py / pd) * strength
    }
  }
  const sepLen = Math.hypot(sepX, sepY)
  if (sepLen > 1.2) {
    sepX = (sepX / sepLen) * 1.2
    sepY = (sepY / sepLen) * 1.2
  }

  let flankX = 0
  let flankY = 0
  if (dist >= 70 && dist <= 380) {
    flankX = -ny * flankBias * ENEMY_ROLES.todo.flankSpread
    flankY = nx * flankBias * ENEMY_ROLES.todo.flankSpread
  }

  let dirX = nx + sepX * ENEMY_ROLES.todo.separationWeight + flankX
  let dirY = ny + sepY * ENEMY_ROLES.todo.separationWeight + flankY
  const dirLen = Math.hypot(dirX, dirY)
  if (dirLen > 1) {
    dirX /= dirLen
    dirY /= dirLen
  }

  const moveMult = staggerTimer > 0 ? ENEMY_ROLES.todo.flinchMoveMult : 1.0
  return {
    mx: dirX * speed * moveMult,
    my: dirY * speed * moveMult,
  }
}

export interface BatAIState {
  phase: BatPhase
  timer: number
  orbitDir: 1 | -1
  lungeDirX: number
  lungeDirY: number
}

export interface BatStepInput {
  x: number
  y: number
  heroX: number
  heroY: number
  speed: number
  staggerTimer: number
  dt: number
  rand: number
}

export interface BatStepResult {
  nextState: BatAIState
  mx: number
  my: number
  enteredWindup: boolean
  enteredLunge: boolean
}

export function stepBatAI(state: BatAIState, input: BatStepInput): BatStepResult {
  const { x, y, heroX, heroY, speed, staggerTimer, dt, rand } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.bat

  let phase = state.phase
  let timer = state.timer - dt
  let orbitDir = state.orbitDir
  let lungeDirX = state.lungeDirX
  let lungeDirY = state.lungeDirY
  let mx = 0
  let my = 0
  let enteredWindup = false
  let enteredLunge = false

  if (phase === 'orbit') {
    const radial = dist > cfg.orbitMaxDist ? 1 : dist < cfg.orbitMinDist ? -0.35 : 0.05
    const tangential = (dist > cfg.orbitMaxDist ? 0.55 : 0.95) * orbitDir
    let ox = nx * radial + -ny * tangential
    let oy = ny * radial + nx * tangential
    const olen = Math.hypot(ox, oy) || 1
    ox /= olen
    oy /= olen
    const mult = staggerTimer > 0 ? 0.25 : 1.0
    mx = ox * speed * mult
    my = oy * speed * mult

    if (timer <= 0) {
      if (dist <= cfg.lungeTriggerDist) {
        phase = 'windup'
        timer = cfg.windupSec
        lungeDirX = nx
        lungeDirY = ny
        enteredWindup = true
      } else {
        timer = 0
      }
    }
  } else if (phase === 'windup') {
    const mult = staggerTimer > 0 ? 0.5 : 1.0
    mx = -lungeDirX * cfg.windupPullbackSpeed * mult
    my = -lungeDirY * cfg.windupPullbackSpeed * mult
    if (timer <= 0) {
      phase = 'lunge'
      timer = cfg.lungeSec
      enteredLunge = true
    }
  } else if (phase === 'lunge') {
    const mult = staggerTimer > 0 ? 0.45 : 1.0
    mx = lungeDirX * cfg.lungeSpeed * mult
    my = lungeDirY * cfg.lungeSpeed * mult
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.recoverSec
    }
  } else {
    mx = lungeDirX * speed * 0.22
    my = lungeDirY * speed * 0.22
    if (timer <= 0) {
      phase = 'orbit'
      orbitDir = orbitDir === 1 ? -1 : 1
      timer = cfg.orbitCooldownMin + rand * cfg.orbitCooldownRand
    }
  }

  return {
    nextState: { phase, timer, orbitDir, lungeDirX, lungeDirY },
    mx,
    my,
    enteredWindup,
    enteredLunge,
  }
}
