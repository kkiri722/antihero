export type BatPhase = 'orbit' | 'windup' | 'lunge' | 'recover'
export type ChainPhase = 'approach' | 'telegraph' | 'pull' | 'recover'
export type WispPhase = 'hover' | 'telegraph' | 'blink' | 'recover'
export type ScarecrowPhase = 'lurk' | 'windup' | 'ambush' | 'recover'
export type TentaclePhase = 'idle' | 'telegraph' | 'sweep' | 'recover'
export type ButterflyPhase = 'hover' | 'telegraph' | 'recover'
export type ParrotPhase = 'orbit' | 'telegraph' | 'recover'
export type JailerPhase = 'march' | 'windup' | 'slam' | 'recover'
export type EchoPhase = 'stalk' | 'windup' | 'lunge' | 'recover'
export type CheonnyeoPhase = 'hover' | 'telegraph' | 'recover'
export type GeumgangPhase = 'march' | 'windup' | 'slam' | 'recover'
export type TmpGhostPhase = 'hover' | 'vanish' | 'telegraph' | 'recover'

export const ENEMY_ROLES = {
  todo: {
    maxHp: 62,
    eliteMaxHp: 150,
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
    maxHp: 36,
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
    maxHp: 98,
    eliteMaxHp: 220,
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
    maxHp: 66,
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
    maxHp: 98,
    eliteMaxHp: 215,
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
    maxHp: 90,
    dmg: 14,
    radius: 24,
    strikeTriggerDist: 215,
    telegraphSec: 0.5,
    cooldownSec: 2.3,
  },
  jiangshi: {
    maxHp: 105,
    eliteMaxHp: 230,
    speed: 96,
    eliteSpeed: 112,
    dmg: 12,
    eliteDmg: 16,
    radius: 22,
    eliteRadius: 28,
    mirrorStrafeWeight: 0.55,
  },
  butterfly: {
    maxHp: 74,
    speed: 150,
    dmg: 12,
    radius: 20,
    telegraphSec: 0.55,
    dropCooldownSec: 4.8,
  },
  parrot: {
    maxHp: 105,
    eliteMaxHp: 210,
    speed: 105,
    dmg: 14,
    radius: 22,
    telegraphSec: 0.65,
    cooldownSec: 3.1,
  },
  doppelganger: {
    maxHp: 115,
    speed: 165,
    dmg: 13,
    radius: 20,
  },
  shadow: {
    maxHp: 130,
    speed: 130,
    dmg: 17,
    radius: 22,
    knockbackScale: 0.7,
  },
  jailer: {
    maxHp: 230,
    eliteMaxHp: 390,
    speed: 96,
    eliteSpeed: 106,
    dmg: 26,
    eliteDmg: 32,
    radius: 28,
    eliteRadius: 34,
    slamTriggerDist: 215,
    windupSec: 0.68,
    recoverSec: 0.98,
  },
  echo: {
    maxHp: 112,
    speed: 178,
    dmg: 20,
    radius: 20,
    ambushDist: 255,
    windupSec: 0.42,
    lungeSpeed: 500,
    lungeSec: 0.28,
    recoverSec: 0.8,
  },
  cheonnyeo: {
    maxHp: 310,
    speed: 118,
    dmg: 20,
    radius: 20,
    knockbackScale: 0.7,
    telegraphSec: 0.82,
    fireCooldownSec: 2.3,
    healCooldownSec: 5.0,
    healAmount: 65,
    healRadius: 270,
  },
  geumgang: {
    maxHp: 440,
    eliteMaxHp: 640,
    speed: 84,
    eliteSpeed: 94,
    dmg: 28,
    eliteDmg: 34,
    radius: 26,
    eliteRadius: 32,
    knockbackScale: 0.2,
    slamTriggerDist: 220,
    windupSec: 0.78,
    recoverSec: 1.05,
  },
  slime: {
    maxHp: 140,
    eliteMaxHp: 240,
    speed: 92,
    eliteSpeed: 106,
    dmg: 16,
    eliteDmg: 21,
    radius: 24,
    eliteRadius: 30,
    knockbackScale: 0.48,
    eliteKnockbackScale: 0.3,
  },
  slimeMini: {
    maxHp: 44,
    speed: 134,
    dmg: 12,
    radius: 15,
    knockbackScale: 0.9,
  },
  tmpghost: {
    maxHp: 105,
    speed: 152,
    dmg: 17,
    radius: 20,
    knockbackScale: 0.72,
    blinkCooldownMin: 2.5,
    blinkCooldownRand: 0.95,
    vanishSec: 0.45,
    telegraphSec: 0.8,
    orbSpeed: 345,
  },
  zombie8: {
    maxHp: 135,
    eliteMaxHp: 245,
    speed: 104,
    eliteSpeed: 118,
    dmg: 18,
    eliteDmg: 24,
    radius: 22,
    eliteRadius: 27,
    knockbackScale: 0.55,
    eliteKnockbackScale: 0.35,
  },
  leak8: {
    maxHp: 155,
    speed: 88,
    dmg: 16,
    radius: 22,
    knockbackScale: 0.48,
    dropCooldownSec: 1.9,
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

export function stepJiangshiAI(input: {
  x: number
  y: number
  heroX: number
  heroY: number
  speed: number
  staggerTimer: number
  heroVelX: number
  mirrorSign: 1 | -1
}): { mx: number; my: number } {
  const { x, y, heroX, heroY, speed, staggerTimer, heroVelX, mirrorSign } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.jiangshi
  const mult = staggerTimer > 0 ? 0.2 : 1.0
  // Mirror-step lateral drift counters the player's horizontal movement
  const strafeX = -Math.sign(heroVelX || 0) * cfg.mirrorStrafeWeight * mirrorSign
  const rawX = nx + strafeX
  const rawY = ny
  const rLen = Math.hypot(rawX, rawY) || 1
  return {
    mx: (rawX / rLen) * speed * mult,
    my: (rawY / rLen) * speed * mult,
  }
}

export interface ButterflyAIState {
  phase: ButterflyPhase
  timer: number
  orbitDir: 1 | -1
}

export function stepButterflyAI(
  state: ButterflyAIState,
  input: {
    x: number
    y: number
    heroX: number
    heroY: number
    speed: number
    staggerTimer: number
    dt: number
  }
): { nextState: ButterflyAIState; mx: number; my: number; dropOrb: boolean } {
  const { x, y, heroX, heroY, speed, staggerTimer, dt } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.butterfly

  let phase = state.phase
  let timer = state.timer - dt
  let orbitDir = state.orbitDir
  let mx = 0
  let my = 0
  let dropOrb = false

  if (phase === 'hover') {
    const mult = staggerTimer > 0 ? 0.25 : 1.0
    const radial = dist < 210 ? -0.45 : dist > 340 ? 0.5 : 0
    const tx = -ny * orbitDir + nx * radial
    const ty = nx * orbitDir + ny * radial
    const tLen = Math.hypot(tx, ty) || 1
    mx = (tx / tLen) * speed * mult
    my = (ty / tLen) * speed * mult
    if (timer <= 0) {
      phase = 'telegraph'
      timer = cfg.telegraphSec
    }
  } else if (phase === 'telegraph') {
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.dropCooldownSec
      orbitDir = orbitDir === 1 ? -1 : 1
      dropOrb = true
    }
  } else {
    mx = -ny * orbitDir * speed * 0.65
    my = nx * orbitDir * speed * 0.65
    if (timer <= 0) {
      phase = 'hover'
      timer = 1.6
    }
  }

  return { nextState: { phase, timer, orbitDir }, mx, my, dropOrb }
}

export interface ParrotAIState {
  phase: ParrotPhase
  timer: number
  orbitDir: 1 | -1
}

export function stepParrotAI(
  state: ParrotAIState,
  input: {
    x: number
    y: number
    heroX: number
    heroY: number
    speed: number
    staggerTimer: number
    dt: number
  }
): { nextState: ParrotAIState; mx: number; my: number; castMimic: boolean } {
  const { x, y, heroX, heroY, speed, staggerTimer, dt } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.parrot

  let phase = state.phase
  let timer = state.timer - dt
  let orbitDir = state.orbitDir
  let mx = 0
  let my = 0
  let castMimic = false

  if (phase === 'orbit') {
    const mult = staggerTimer > 0 ? 0.25 : 1.0
    const radial = dist < 240 ? -0.55 : dist > 390 ? 0.6 : 0
    const tx = -ny * orbitDir * 0.8 + nx * radial
    const ty = nx * orbitDir * 0.8 + ny * radial
    const tLen = Math.hypot(tx, ty) || 1
    mx = (tx / tLen) * speed * mult
    my = (ty / tLen) * speed * mult
    if (timer <= 0 && dist <= 520) {
      phase = 'telegraph'
      timer = cfg.telegraphSec
    }
  } else if (phase === 'telegraph') {
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.cooldownSec
      orbitDir = orbitDir === 1 ? -1 : 1
      castMimic = true
    }
  } else {
    if (timer <= 0) {
      phase = 'orbit'
      timer = 0.8
    }
  }

  return { nextState: { phase, timer, orbitDir }, mx, my, castMimic }
}

export function stepShadowAI(input: {
  x: number
  y: number
  heroX: number
  heroY: number
  speed: number
  staggerTimer: number
  illuminated: boolean
}): { mx: number; my: number } {
  const { x, y, heroX, heroY, speed, staggerTimer, illuminated } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const lightMult = illuminated ? 0.72 : 1.18
  const mult = (staggerTimer > 0 ? 0.2 : 1.0) * lightMult
  return {
    mx: (dx / dist) * speed * mult,
    my: (dy / dist) * speed * mult,
  }
}

export interface JailerAIState {
  phase: JailerPhase
  timer: number
  aimX: number
  aimY: number
}

export function stepJailerAI(
  state: JailerAIState,
  input: { x: number; y: number; heroX: number; heroY: number; speed: number; staggerTimer: number; dt: number }
): { nextState: JailerAIState; mx: number; my: number; enteredSlam: boolean } {
  const { x, y, heroX, heroY, speed, staggerTimer, dt } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.jailer

  let phase = state.phase
  let timer = state.timer - dt
  let aimX = state.aimX
  let aimY = state.aimY
  let mx = 0
  let my = 0
  let enteredSlam = false

  if (phase === 'march') {
    const mult = staggerTimer > 0 ? 0.25 : 1.0
    mx = nx * speed * mult
    my = ny * speed * mult
    if (dist <= cfg.slamTriggerDist && timer <= 0) {
      phase = 'windup'
      timer = cfg.windupSec
      aimX = nx
      aimY = ny
    }
  } else if (phase === 'windup') {
    if (timer <= 0) {
      phase = 'slam'
      timer = 0.16
      enteredSlam = true
    }
  } else if (phase === 'slam') {
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.recoverSec
    }
  } else {
    mx = nx * speed * 0.35
    my = ny * speed * 0.35
    if (timer <= 0) {
      phase = 'march'
      timer = 0.9
    }
  }

  return { nextState: { phase, timer, aimX, aimY }, mx, my, enteredSlam }
}

export interface EchoAIState {
  phase: EchoPhase
  timer: number
  orbitDir: 1 | -1
  lungeDirX: number
  lungeDirY: number
}

export function stepEchoAI(
  state: EchoAIState,
  input: { x: number; y: number; heroX: number; heroY: number; speed: number; staggerTimer: number; dt: number }
): { nextState: EchoAIState; mx: number; my: number; enteredLunge: boolean } {
  const { x, y, heroX, heroY, speed, staggerTimer, dt } = input
  const dx = heroX - x
  const dy = heroY - y
  const dist = Math.hypot(dx, dy) || 1
  const nx = dx / dist
  const ny = dy / dist
  const cfg = ENEMY_ROLES.echo

  let phase = state.phase
  let timer = state.timer - dt
  let orbitDir = state.orbitDir
  let lungeDirX = state.lungeDirX
  let lungeDirY = state.lungeDirY
  let mx = 0
  let my = 0
  let enteredLunge = false

  if (phase === 'stalk') {
    const mult = staggerTimer > 0 ? 0.2 : 1.0
    const radial = dist > cfg.ambushDist ? 0.85 : 0.2
    const tx = -ny * orbitDir * 0.72 + nx * radial
    const ty = nx * orbitDir * 0.72 + ny * radial
    const tLen = Math.hypot(tx, ty) || 1
    mx = (tx / tLen) * speed * mult
    my = (ty / tLen) * speed * mult
    if (dist <= cfg.ambushDist && timer <= 0) {
      phase = 'windup'
      timer = cfg.windupSec
      lungeDirX = nx
      lungeDirY = ny
    }
  } else if (phase === 'windup') {
    mx = -lungeDirX * 36
    my = -lungeDirY * 36
    if (timer <= 0) {
      phase = 'lunge'
      timer = cfg.lungeSec
      enteredLunge = true
    }
  } else if (phase === 'lunge') {
    mx = lungeDirX * cfg.lungeSpeed
    my = lungeDirY * cfg.lungeSpeed
    if (timer <= 0) {
      phase = 'recover'
      timer = cfg.recoverSec
      orbitDir = orbitDir === 1 ? -1 : 1
    }
  } else {
    mx = -ny * orbitDir * speed * 0.45
    my = nx * orbitDir * speed * 0.45
    if (timer <= 0) {
      phase = 'stalk'
      timer = 0.7
    }
  }

  return { nextState: { phase, timer, orbitDir, lungeDirX, lungeDirY }, mx, my, enteredLunge }
}
