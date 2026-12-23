import assert from 'node:assert/strict'
import test from 'node:test'
import { ENEMY_SPAWN_SPECS } from '../src/game/enemyRegistry.ts'
import {
  FLOOR8_ANCHORS,
  FLOOR8_CENTER_R2,
  FLOOR8_ROOMS,
  clampToFloor8Bounds,
} from '../src/game/floor8Layout.ts'

test('FLOOR8_ROOMS defines 2 Orphan Memory Hell rooms with 3 outer anchors and boss HP 10800', () => {
  assert.equal(FLOOR8_ROOMS.length, 2)
  assert.equal(FLOOR8_ROOMS[0].id, 26)
  assert.equal(FLOOR8_ROOMS[1].id, 27)
  assert.equal(FLOOR8_ROOMS[0].arenaTex, 'arena-f8-r1')
  assert.equal(FLOOR8_ROOMS[1].arenaTex, 'arena-f8-r2')
  assert.equal(FLOOR8_ANCHORS.length, 3)
  assert.ok(FLOOR8_ROOMS[1].initialSpawns.some((s) => s.kind === 'boss-f8'))
  assert.equal(ENEMY_SPAWN_SPECS['boss-f8'].maxHp, 10800)
})

test('clampToFloor8Bounds constrains heap island and circular pointer ring', () => {
  const r0 = clampToFloor8Bounds(-500, 9999, 24, 0)
  assert.ok(r0.x >= 330 && r0.y <= 990)

  const r1 = clampToFloor8Bounds(2048, 2048, 24, 1)
  const norm = Math.hypot((r1.x - FLOOR8_CENTER_R2.x) / 610, (r1.y - FLOOR8_CENTER_R2.y) / 365)
  assert.ok(norm <= 1.01)

  for (const a of FLOOR8_ANCHORS) {
    const cl = clampToFloor8Bounds(a.x, a.y, 20, 1)
    assert.ok(Math.hypot(cl.x - a.x, cl.y - a.y) < 1)
  }
})
