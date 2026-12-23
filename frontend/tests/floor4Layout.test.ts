import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ENEMY_ROLES,
  stepButterflyAI,
  stepJiangshiAI,
  stepParrotAI,
  type ButterflyAIState,
  type ParrotAIState,
} from '../src/game/enemyBehavior.ts'
import { HERO_SPAWN } from '../src/game/floor1Layout.ts'
import {
  FLOOR4_CENTER,
  FLOOR4_ROOMS,
  clampToFloor4Bounds,
  computeMirrorShieldHp,
  computeRepoUniqueness,
  reflectVelocityAcrossNormal,
} from '../src/game/floor4Layout.ts'

test('Floor 4 rooms define rect, octagon, and circle arenas with valid spawns and wall gaps', () => {
  assert.equal(FLOOR4_ROOMS.length, 4)
  assert.equal(FLOOR4_ROOMS[0].shape, 'rect')
  assert.equal(FLOOR4_ROOMS[1].shape, 'octagon')
  assert.equal(FLOOR4_ROOMS[2].shape, 'octagon')
  assert.equal(FLOOR4_ROOMS[3].shape, 'circle')
  assert.equal(FLOOR4_ROOMS[3].pillars.length, 6)

  // Room 1 central mirror wall leaves generous top/bottom clearance
  const wall = FLOOR4_ROOMS[0].mirrorWalls[0]
  assert.ok(wall)
  assert.ok(wall.y1 - 320 >= 100)
  assert.ok(900 - wall.y2 >= 100)

  // Hero spawn stays safely inside every Floor 4 arena shape
  for (const room of FLOOR4_ROOMS) {
    const clamped = clampToFloor4Bounds(HERO_SPAWN.x, HERO_SPAWN.y, room.shape, 20)
    assert.ok(Math.hypot(clamped.x - HERO_SPAWN.x, clamped.y - HERO_SPAWN.y) < 30)
  }

  // Circle boss room clamps far corners back onto the ellipse
  const corner = clampToFloor4Bounds(100, 100, 'circle', 20)
  assert.ok(corner.x > FLOOR4_CENTER.x - 700)
  assert.ok(corner.y > FLOOR4_CENTER.y - 350)
})

test('reflectVelocityAcrossNormal reflects cleanly off vertical and diagonal normals', () => {
  const horiz = reflectVelocityAcrossNormal(400, 150, -1, 0)
  assert.ok(Math.abs(horiz.vx - -400) < 1e-6)
  assert.ok(Math.abs(horiz.vy - 150) < 1e-6)

  const diag = reflectVelocityAcrossNormal(100, 0, -1, -1)
  assert.ok(Math.abs(Math.hypot(diag.vx, diag.vy) - 100) < 1e-6)
  assert.ok(Math.abs(diag.vx) < 1e-6)
  assert.ok(diag.vy < -99)
})

test('repo uniqueness lowers mirror shield HP smoothly within 55%..100% bounds', () => {
  const uniform = computeRepoUniqueness({ frontend: 25, backend: 25, data: 25, system: 25 })
  const extreme = computeRepoUniqueness({ frontend: 100, backend: 0, data: 0, system: 0 })
  assert.equal(uniform, 0)
  assert.equal(extreme, 1)

  assert.equal(computeMirrorShieldHp(400, 0), 400)
  assert.equal(computeMirrorShieldHp(400, 1), 220)
  assert.equal(computeMirrorShieldHp(400, 0.5), 310)
})

test('Floor 4 enemy AI steps transition cleanly', () => {
  const j = stepJiangshiAI({
    x: 400,
    y: 500,
    heroX: 400,
    heroY: 700,
    speed: ENEMY_ROLES.jiangshi.speed,
    staggerTimer: 0,
    heroVelX: 5,
    mirrorSign: 1,
  })
  assert.ok(j.mx < 0, 'jiangshi mirror-step should strafe opposite hero horizontal movement')
  assert.ok(j.my > 0)

  const bInit: ButterflyAIState = { phase: 'hover', timer: 0.02, orbitDir: 1 }
  const b1 = stepButterflyAI(bInit, {
    x: 300,
    y: 500,
    heroX: 600,
    heroY: 500,
    speed: ENEMY_ROLES.butterfly.speed,
    staggerTimer: 0,
    dt: 0.05,
  })
  assert.equal(b1.nextState.phase, 'telegraph')
  const b2 = stepButterflyAI(b1.nextState, {
    x: 300,
    y: 500,
    heroX: 600,
    heroY: 500,
    speed: ENEMY_ROLES.butterfly.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.butterfly.telegraphSec + 0.01,
  })
  assert.equal(b2.nextState.phase, 'recover')
  assert.equal(b2.dropOrb, true)

  const pInit: ParrotAIState = { phase: 'orbit', timer: 0.02, orbitDir: 1 }
  const p1 = stepParrotAI(pInit, {
    x: 300,
    y: 500,
    heroX: 600,
    heroY: 500,
    speed: ENEMY_ROLES.parrot.speed,
    staggerTimer: 0,
    dt: 0.05,
  })
  assert.equal(p1.nextState.phase, 'telegraph')
  const p2 = stepParrotAI(p1.nextState, {
    x: 300,
    y: 500,
    heroX: 600,
    heroY: 500,
    speed: ENEMY_ROLES.parrot.speed,
    staggerTimer: 0,
    dt: ENEMY_ROLES.parrot.telegraphSec + 0.01,
  })
  assert.equal(p2.nextState.phase, 'recover')
  assert.equal(p2.castMimic, true)
})
