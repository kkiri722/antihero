import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ENEMY_ROLES,
  stepEchoAI,
  stepJailerAI,
  stepShadowAI,
  type EchoAIState,
  type JailerAIState,
} from '../src/game/enemyBehavior.ts'
import { HERO_SPAWN } from '../src/game/floor1Layout.ts'
import {
  DIAMOND_BOUNDS,
  FLOOR5_ROOMS,
  PANOPTICON_TOWER,
  clampToFloor5Bounds,
  isPointIlluminated,
} from '../src/game/floor5Layout.ts'

test('Floor 5 defines corridor, panopticon, stealth, and diamond rooms with safe spawns', () => {
  assert.equal(FLOOR5_ROOMS.length, 4)
  assert.equal(FLOOR5_ROOMS[0].shape, 'corridor')
  assert.equal(FLOOR5_ROOMS[1].shape, 'panopticon')
  assert.equal(FLOOR5_ROOMS[2].shape, 'stealth')
  assert.equal(FLOOR5_ROOMS[3].shape, 'diamond')

  // Room 13 is a learning room without Jailer
  assert.equal(
    FLOOR5_ROOMS[0].initialSpawns.some((s) => s.kind === 'jailer'),
    false
  )

  // Hero spawn stays comfortably inside every Floor 5 arena shape
  for (const room of FLOOR5_ROOMS) {
    const clamped = clampToFloor5Bounds(HERO_SPAWN.x, HERO_SPAWN.y, room.shape, 20)
    assert.ok(Math.hypot(clamped.x - HERO_SPAWN.x, clamped.y - HERO_SPAWN.y) < 35, `room ${room.id} clamped spawn too far`)
  }

  // Panopticon pushes positions out of central watchtower
  const insideTower = clampToFloor5Bounds(PANOPTICON_TOWER.x + 10, PANOPTICON_TOWER.y + 10, 'panopticon', 20)
  const rel = Math.hypot(
    (insideTower.x - PANOPTICON_TOWER.x) / PANOPTICON_TOWER.rx,
    (insideTower.y - PANOPTICON_TOWER.y) / PANOPTICON_TOWER.ry
  )
  assert.ok(rel >= 0.99)

  // Diamond compression pulls far corners inward proportionally
  const openCorner = clampToFloor5Bounds(1800, 615, 'diamond', 20, 0)
  const compCorner = clampToFloor5Bounds(1800, 615, 'diamond', 20, 0.2)
  assert.ok(compCorner.x < openCorner.x)
  assert.ok(compCorner.x > DIAMOND_BOUNDS.cx)
})

test('isPointIlluminated distinguishes lit and dark spots accurately', () => {
  const lights = [
    { x: 500, y: 500, radius: 200 },
    { x: 1200, y: 600, radius: 150 },
  ]
  assert.equal(isPointIlluminated(600, 500, lights), true)
  assert.equal(isPointIlluminated(880, 550, lights), false)
  assert.equal(isPointIlluminated(1300, 600, lights), true)
})

test('Floor 5 enemy AI steps transition cleanly', () => {
  const darkStep = stepShadowAI({
    x: 500,
    y: 500,
    heroX: 700,
    heroY: 500,
    speed: ENEMY_ROLES.shadow.speed,
    staggerTimer: 0,
    illuminated: false,
  })
  const litStep = stepShadowAI({
    x: 500,
    y: 500,
    heroX: 700,
    heroY: 500,
    speed: ENEMY_ROLES.shadow.speed,
    staggerTimer: 0,
    illuminated: true,
  })
  assert.ok(darkStep.mx > litStep.mx)

  let jState: JailerAIState = { phase: 'march', timer: 0, aimX: 0, aimY: 1 }
  let jStep = stepJailerAI(jState, { x: 500, y: 500, heroX: 620, heroY: 500, speed: 88, staggerTimer: 0, dt: 0.1 })
  assert.equal(jStep.nextState.phase, 'windup')
  jStep = stepJailerAI(jStep.nextState, { x: 500, y: 500, heroX: 620, heroY: 500, speed: 88, staggerTimer: 0, dt: 1.0 })
  assert.equal(jStep.nextState.phase, 'slam')
  assert.equal(jStep.enteredSlam, true)

  let eState: EchoAIState = { phase: 'stalk', timer: 0, orbitDir: 1, lungeDirX: 0, lungeDirY: 0 }
  let eStep = stepEchoAI(eState, { x: 500, y: 500, heroX: 650, heroY: 500, speed: 168, staggerTimer: 0, dt: 0.1 })
  assert.equal(eStep.nextState.phase, 'windup')
  eStep = stepEchoAI(eStep.nextState, { x: 500, y: 500, heroX: 650, heroY: 500, speed: 168, staggerTimer: 0, dt: 0.6 })
  assert.equal(eStep.nextState.phase, 'lunge')
  assert.equal(eStep.enteredLunge, true)
})
