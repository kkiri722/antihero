import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ENEMY_ROLES,
  computeTodoStep,
  stepBatAI,
  stepChainAI,
  stepScarecrowAI,
  stepTentacleAI,
  stepWispAI,
  type BatAIState,
  type ChainAIState,
  type ScarecrowAIState,
  type TentacleAIState,
  type WispAIState,
} from '../src/game/enemyBehavior.ts'

test('role contrast invariants separate TODO zombie and Error bat clearly', () => {
  assert.ok(ENEMY_ROLES.bat.speed > ENEMY_ROLES.todo.speed * 3)
  assert.ok(ENEMY_ROLES.bat.lungeSpeed > ENEMY_ROLES.bat.speed * 2)
  assert.ok(ENEMY_ROLES.bat.maxHp < ENEMY_ROLES.todo.maxHp)
  assert.ok(ENEMY_ROLES.todo.dmg < ENEMY_ROLES.bat.dmg)
})

test('computeTodoStep approaches hero slowly and flinches on stagger', () => {
  const normal = computeTodoStep({
    id: 1,
    x: 100,
    y: 200,
    radius: ENEMY_ROLES.todo.radius,
    speed: ENEMY_ROLES.todo.speed,
    staggerTimer: 0,
    flankBias: 0,
    heroX: 500,
    heroY: 200,
    peers: [],
  })
  assert.ok(normal.mx > 0)
  assert.ok(Math.abs(Math.hypot(normal.mx, normal.my) - ENEMY_ROLES.todo.speed) < 1e-6)

  const flinched = computeTodoStep({
    id: 1,
    x: 100,
    y: 200,
    radius: ENEMY_ROLES.todo.radius,
    speed: ENEMY_ROLES.todo.speed,
    staggerTimer: ENEMY_ROLES.todo.hitFlinchSec,
    flankBias: 0,
    heroX: 500,
    heroY: 200,
    peers: [],
  })
  assert.ok(
    Math.abs(Math.hypot(flinched.mx, flinched.my) - ENEMY_ROLES.todo.speed * ENEMY_ROLES.todo.flinchMoveMult) <
      1e-6
  )
})

test('computeTodoStep separates clustered and overlapping peers without NaN or overspeed', () => {
  const clustered = computeTodoStep({
    id: 1,
    x: 200,
    y: 200,
    radius: ENEMY_ROLES.todo.radius,
    speed: ENEMY_ROLES.todo.speed,
    staggerTimer: 0,
    flankBias: 0,
    heroX: 600,
    heroY: 200,
    peers: [{ id: 2, x: 200, y: 225, radius: ENEMY_ROLES.todo.radius }],
  })
  assert.ok(clustered.my < 0, 'zombie should push away from peer directly below it')
  assert.ok(Math.hypot(clustered.mx, clustered.my) <= ENEMY_ROLES.todo.speed + 1e-6)

  const exactOverlap = computeTodoStep({
    id: 3,
    x: 200,
    y: 200,
    radius: ENEMY_ROLES.todo.radius,
    speed: ENEMY_ROLES.todo.speed,
    staggerTimer: 0,
    flankBias: 0,
    heroX: 600,
    heroY: 200,
    peers: [{ id: 4, x: 200, y: 200, radius: ENEMY_ROLES.todo.radius }],
  })
  assert.ok(Number.isFinite(exactOverlap.mx) && Number.isFinite(exactOverlap.my))
  assert.ok(Math.hypot(exactOverlap.mx, exactOverlap.my) <= ENEMY_ROLES.todo.speed + 1e-6)
})

test('stepBatAI orbits quickly and waits for lungeTriggerDist before windup', () => {
  const far: BatAIState = { phase: 'orbit', timer: 0.05, orbitDir: 1, lungeDirX: 0, lungeDirY: 0 }
  const resFar = stepBatAI(far, {
    x: 100,
    y: 200,
    heroX: 800,
    heroY: 200,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: 0.1,
    rand: 0.5,
  })
  assert.equal(resFar.nextState.phase, 'orbit')
  assert.equal(resFar.nextState.timer, 0)
  assert.equal(resFar.enteredWindup, false)
  assert.ok(Math.abs(Math.hypot(resFar.mx, resFar.my) - ENEMY_ROLES.bat.speed) < 1e-6)

  const inRange: BatAIState = { phase: 'orbit', timer: 0.2, orbitDir: 1, lungeDirX: 0, lungeDirY: 0 }
  const resOrbit = stepBatAI(inRange, {
    x: 300,
    y: 200,
    heroX: 500,
    heroY: 200,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: 0.05,
    rand: 0.5,
  })
  assert.equal(resOrbit.nextState.phase, 'orbit')
  assert.ok(Math.abs(resOrbit.my) > 100, 'bat should orbit tangentially at high speed')
})

test('stepBatAI completes orbit -> windup -> lunge -> recover -> orbit with locked dive vector', () => {
  let state: BatAIState = { phase: 'orbit', timer: 0.01, orbitDir: 1, lungeDirX: 0, lungeDirY: 0 }

  // Enter windup facing +X toward hero at (500, 200)
  const wStart = stepBatAI(state, {
    x: 200,
    y: 200,
    heroX: 500,
    heroY: 200,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: 0.02,
    rand: 0.4,
  })
  assert.equal(wStart.enteredWindup, true)
  assert.equal(wStart.nextState.phase, 'windup')
  assert.ok(Math.abs(wStart.nextState.lungeDirX - 1) < 1e-6)
  assert.ok(Math.abs(wStart.nextState.lungeDirY) < 1e-6)
  state = wStart.nextState

  // Hero moves perpendicular during windup; dive direction must stay locked
  const lStart = stepBatAI(state, {
    x: 200,
    y: 200,
    heroX: 200,
    heroY: 500,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.bat.windupSec + 0.01,
    rand: 0.4,
  })
  assert.equal(lStart.enteredLunge, true)
  assert.equal(lStart.nextState.phase, 'lunge')
  assert.ok(Math.abs(lStart.nextState.lungeDirX - 1) < 1e-6)
  assert.ok(Math.abs(lStart.nextState.lungeDirY) < 1e-6)
  assert.ok(lStart.mx < 0, 'windup step should pull back slightly before dashing')
  state = lStart.nextState

  // Lunge dashes along locked +X direction at lungeSpeed
  const lRun = stepBatAI(state, {
    x: 200,
    y: 200,
    heroX: 200,
    heroY: 500,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: 0.05,
    rand: 0.4,
  })
  assert.equal(lRun.nextState.phase, 'lunge')
  assert.ok(Math.abs(lRun.mx - ENEMY_ROLES.bat.lungeSpeed) < 1e-6)
  assert.ok(Math.abs(lRun.my) < 1e-6)
  state = lRun.nextState

  // End lunge -> recover
  const rStart = stepBatAI(state, {
    x: 350,
    y: 200,
    heroX: 200,
    heroY: 500,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.bat.lungeSec,
    rand: 0.4,
  })
  assert.equal(rStart.nextState.phase, 'recover')
  state = rStart.nextState

  // End recover -> orbit with flipped orbitDir
  const oAgain = stepBatAI(state, {
    x: 370,
    y: 200,
    heroX: 200,
    heroY: 500,
    speed: ENEMY_ROLES.bat.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.bat.recoverSec + 0.01,
    rand: 0.4,
  })
  assert.equal(oAgain.nextState.phase, 'orbit')
  assert.equal(oAgain.nextState.orbitDir, -1)
  const expectedCd = ENEMY_ROLES.bat.orbitCooldownMin + 0.4 * ENEMY_ROLES.bat.orbitCooldownRand
  assert.ok(Math.abs(oAgain.nextState.timer - expectedCd) < 1e-6)
})

test('stepChainAI transitions approach -> telegraph -> pull -> recover cleanly', () => {
  let state: ChainAIState = { phase: 'approach', timer: 0, aimX: 0, aimY: 0 }
  const t1 = stepChainAI(state, {
    x: 200,
    y: 200,
    heroX: 400,
    heroY: 200,
    speed: ENEMY_ROLES.chain.speed,
    staggerTimer: 0,
    dt: 0.05,
  })
  assert.equal(t1.nextState.phase, 'telegraph')
  assert.equal(t1.firePull, false)

  const t2 = stepChainAI(t1.nextState, {
    x: 200,
    y: 200,
    heroX: 400,
    heroY: 200,
    speed: ENEMY_ROLES.chain.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.chain.telegraphSec + 0.01,
  })
  assert.equal(t2.nextState.phase, 'pull')
  assert.equal(t2.firePull, true)

  const t3 = stepChainAI(t2.nextState, {
    x: 200,
    y: 200,
    heroX: 400,
    heroY: 200,
    speed: ENEMY_ROLES.chain.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.chain.pullDurationSec + 0.01,
  })
  assert.equal(t3.nextState.phase, 'recover')
})

test('stepWispAI telegraphs before firing blink event', () => {
  const init: WispAIState = { phase: 'hover', timer: 0.02, orbitDir: 1 }
  const w1 = stepWispAI(init, {
    x: 200,
    y: 200,
    heroX: 500,
    heroY: 200,
    speed: ENEMY_ROLES.wisp.speed,
    staggerTimer: 0,
    dt: 0.05,
    rand: 0.5,
  })
  assert.equal(w1.nextState.phase, 'telegraph')
  assert.equal(w1.doBlinkAndShoot, false)

  const w2 = stepWispAI(w1.nextState, {
    x: 200,
    y: 200,
    heroX: 500,
    heroY: 200,
    speed: ENEMY_ROLES.wisp.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.wisp.telegraphSec + 0.01,
    rand: 0.5,
  })
  assert.equal(w2.nextState.phase, 'blink')
  assert.equal(w2.doBlinkAndShoot, true)
})

test('stepScarecrowAI lurks -> windup -> ambush -> recover when hero approaches', () => {
  const init: ScarecrowAIState = { phase: 'lurk', timer: 0, dirX: 0, dirY: 0 }
  const s1 = stepScarecrowAI(init, {
    x: 200,
    y: 200,
    heroX: 350,
    heroY: 200,
    speed: ENEMY_ROLES.scarecrow.speed,
    staggerTimer: 0,
    dt: 0.05,
  })
  assert.equal(s1.nextState.phase, 'windup')
  assert.equal(s1.enteredAmbush, false)

  const s2 = stepScarecrowAI(s1.nextState, {
    x: 200,
    y: 200,
    heroX: 350,
    heroY: 200,
    speed: ENEMY_ROLES.scarecrow.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.scarecrow.windupSec + 0.01,
  })
  assert.equal(s2.nextState.phase, 'ambush')
  assert.equal(s2.enteredAmbush, true)
})

test('stepTentacleAI telegraphs before firing sweep strike', () => {
  const init: TentacleAIState = { phase: 'idle', timer: 0 }
  const t1 = stepTentacleAI(init, { x: 200, y: 200, heroX: 320, heroY: 200, dt: 0.05 })
  assert.equal(t1.nextState.phase, 'telegraph')
  assert.equal(t1.fireSweep, false)

  const t2 = stepTentacleAI(t1.nextState, {
    x: 200,
    y: 200,
    heroX: 320,
    heroY: 200,
    dt: ENEMY_ROLES.tentacle.telegraphSec + 0.01,
  })
  assert.equal(t2.nextState.phase, 'sweep')
  assert.equal(t2.fireSweep, true)
})
