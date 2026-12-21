export type BatPhase = 'orbit' | 'windup' | 'lunge' | 'recover'
export type ChainPhase = 'approach' | 'telegraph' | 'pull' | 'recover'
export type WispPhase = 'hover' | 'telegraph' | 'blink' | 'recover'
export type ScarecrowPhase = 'lurk' | 'windup' | 'ambush' | 'recover'
export type TentaclePhase = 'idle' | 'telegraph' | 'sweep' | 'recover'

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
  chain: {
    maxHp: 92,
    eliteMaxHp: 210,
    speed: 92,
    eliteSpeed: 106,
    dmg: 10,
    eliteDmg: 14,
    radius: 22,
    eliteRadius: 28,
    pullTriggerDist: 310,
    telegraphSec: 0.55,
    pullDurationSec: 0.25,
    pullForce: 340,
    cooldownSec: 2.6,
  },
  wisp: {
    maxHp: 56,
    speed: 145,
    dmg: 12,
    radius: 19,
    blinkCooldownMin: 2.2,
    blinkCooldownRand: 1.1,
    telegraphSec: 0.45,
    blinkDist: 220,
    orbSpeed: 310,
  },
  scarecrow: {
    maxHp: 88,
    eliteMaxHp: 195,
    speed: 84,
    ambushSpeed: 295,
    dmg: 12,
    eliteDmg: 16,
    radius: 22,
    eliteRadius: 28,
    ambushDist: 235,
    windupSec: 0.42,
    ambushSec: 0.36,
    recoverSec: 1.05,
  },
  tentacle: {
    maxHp: 74,
    dmg: 14,
    radius: 24,
    strikeTriggerDist: 215,
    telegraphSec: 0.5,
    cooldownSec: 2.3,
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

export interface ChainAIState {
  phase: ChainPhase
  timer: number
  aimX: number
  aimY: number
}

export interface ChainStepResult {
  nextState: ChainAIState
  mx: number
  my: number
  firePull: boolean
}

export function stepChainAI(
  state: ChainAIState,
  input: { x: number; y: number; heroX: number; heroY: number; speed: number; staggerTimer: number; dt: number }
): ChainStepResult {
  const { x, y, heroX, heroY, speed, staggerTimer, dt } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.chain

  let phase = state.phase
  let timer = state.timer - dt
  let aimX = state.aimX
  let aimY = state.aimY
  let mx = 0
  let my = 0
  let firePull = false

  if (phase === 'approach') {
    const mult = staggerTimer > 0 ? 0.2 : 1.0
    mx = nx * speed * mult
    my = ny * speed * mult
    if (timer <= 0 && dist <= cfg.pullTriggerDist) {
      phase = 'telegraph'
      timer = cfg.telegraphSec
      aimX = nx
      aimY = ny
    }
  } else if (phase === 'telegraph') {
    aimX = nx
    aimY = ny
    if (timer <= 0) {
      phase = 'pull'
      timer = cfg.pullDurationSec
      firePull = true
    }
  } else if (phase === 'pull') {
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.cooldownSec
    }
  } else {
    mx = nx * speed * 0.4
    my = ny * speed * 0.4
    if (timer <= 0) {
      phase = 'approach'
      timer = 0
    }
  }

  return { nextState: { phase, timer, aimX, aimY }, mx, my, firePull }
}

export interface WispAIState {
  phase: WispPhase
  timer: number
  orbitDir: 1 | -1
}

export interface WispStepResult {
  nextState: WispAIState
  mx: number
  my: number
  doBlinkAndShoot: boolean
}

export function stepWispAI(
  state: WispAIState,
  input: { x: number; y: number; heroX: number; heroY: number; speed: number; staggerTimer: number; dt: number; rand: number }
): WispStepResult {
  const { x, y, heroX, heroY, speed, staggerTimer, dt, rand } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.wisp

  let phase = state.phase
  let timer = state.timer - dt
  let orbitDir = state.orbitDir
  let mx = 0
  let my = 0
  let doBlinkAndShoot = false

  if (phase === 'hover') {
    const radial = dist > 320 ? 0.8 : dist < 190 ? -0.6 : 0.05
    const tx = -ny * orbitDir * 0.85
    const ty = nx * orbitDir * 0.85
    let vx = nx * radial + tx
    let vy = ny * radial + ty
    const len = Math.hypot(vx, vy) || 1
    const mult = staggerTimer > 0 ? 0.25 : 1.0
    mx = (vx / len) * speed * mult
    my = (vy / len) * speed * mult
    if (timer <= 0) {
      phase = 'telegraph'
      timer = cfg.telegraphSec
    }
  } else if (phase === 'telegraph') {
    if (timer <= 0) {
      phase = 'blink'
      timer = 0.08
      doBlinkAndShoot = true
    }
  } else if (phase === 'blink') {
    if (timer <= 0) {
      phase = 'recover'
      timer = 0.35
    }
  } else {
    if (timer <= 0) {
      phase = 'hover'
      orbitDir = orbitDir === 1 ? -1 : 1
      timer = cfg.blinkCooldownMin + rand * cfg.blinkCooldownRand
    }
  }

  return { nextState: { phase, timer, orbitDir }, mx, my, doBlinkAndShoot }
}

export interface ScarecrowAIState {
  phase: ScarecrowPhase
  timer: number
  dirX: number
  dirY: number
}

export function stepScarecrowAI(
  state: ScarecrowAIState,
  input: { x: number; y: number; heroX: number; heroY: number; speed: number; staggerTimer: number; dt: number }
): { nextState: ScarecrowAIState; mx: number; my: number; enteredAmbush: boolean } {
  const { x, y, heroX, heroY, speed, staggerTimer, dt } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.scarecrow

  let phase = state.phase
  let timer = state.timer - dt
  let dirX = state.dirX
  let dirY = state.dirY
  let mx = 0
  let my = 0
  let enteredAmbush = false

  if (phase === 'lurk') {
    const mult = staggerTimer > 0 ? 0.2 : 1.0
    mx = nx * speed * 0.55 * mult
    my = ny * speed * 0.55 * mult
    if (dist <= cfg.ambushDist && timer <= 0) {
      phase = 'windup'
      timer = cfg.windupSec
      dirX = nx
      dirY = ny
    }
  } else if (phase === 'windup') {
    if (timer <= 0) {
      phase = 'ambush'
      timer = cfg.ambushSec
      enteredAmbush = true
    }
  } else if (phase === 'ambush') {
    mx = dirX * cfg.ambushSpeed
    my = dirY * cfg.ambushSpeed
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.recoverSec
    }
  } else {
    if (timer <= 0) {
      phase = 'lurk'
      timer = 0.6
    }
  }

  return { nextState: { phase, timer, dirX, dirY }, mx, my, enteredAmbush }
}

export interface TentacleAIState {
  phase: TentaclePhase
  timer: number
}

export function stepTentacleAI(
  state: TentacleAIState,
  input: { x: number; y: number; heroX: number; heroY: number; dt: number }
): { nextState: TentacleAIState; fireSweep: boolean } {
  const { x, y, heroX, heroY, dt } = input
  const dist = Math.hypot(heroX - x, heroY - y)
  const cfg = ENEMY_ROLES.tentacle

  let phase = state.phase
  let timer = state.timer - dt
  let fireSweep = false

  if (phase === 'idle') {
    if (timer <= 0 && dist <= cfg.strikeTriggerDist) {
      phase = 'telegraph'
      timer = cfg.telegraphSec
    }
  } else if (phase === 'telegraph') {
    if (timer <= 0) {
      phase = 'sweep'
      timer = 0.14
      fireSweep = true
    }
  } else if (phase === 'sweep') {
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.cooldownSec
    }
  } else {
    if (timer <= 0) {
      phase = 'idle'
      timer = 0
    }
  }

  return { nextState: { phase, timer }, fireSweep }
}
