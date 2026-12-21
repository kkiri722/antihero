import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ACT2_DAMAGE_MULT_CAP,
  ACT2_TELEGRAPH_MIN_SEC,
  Act2LoadoutTracker,
  FORBIDDEN_PATCH_META,
} from '../src/game/Act2LoadoutTracker.ts'
import { ENEMY_SPAWN_SPECS } from '../src/game/enemyRegistry.ts'
import {
  FLOOR7_CENTER_R2,
  FLOOR7_ROOMS,
  clampToFloor7Bounds,
  computeVortexPullVector,
} from '../src/game/floor7Layout.ts'

test('FLOOR7_ROOMS defines 2 Act 2 Trash Bin Hell rooms with boss HP 4800', () => {
  assert.equal(FLOOR7_ROOMS.length, 2)
  assert.equal(FLOOR7_ROOMS[0].id, 18)
  assert.equal(FLOOR7_ROOMS[1].id, 19)
  assert.equal(FLOOR7_ROOMS[0].arenaTex, 'arena-f7-r1')
  assert.equal(FLOOR7_ROOMS[1].arenaTex, 'arena-f7-r2')
  assert.ok(FLOOR7_ROOMS[1].initialSpawns.some((s) => s.kind === 'boss-f7'))
  assert.equal(ENEMY_SPAWN_SPECS['boss-f7'].maxHp, 4800)
})

test('clampToFloor7Bounds constrains rectangular chute and circular drain basin', () => {
  const r0 = clampToFloor7Bounds(-500, 9999, 24, 0)
  assert.ok(r0.x > 0 && r0.y < 1152)
  const r1 = clampToFloor7Bounds(2048, 2048, 24, 1)
  const norm = Math.hypot((r1.x - FLOOR7_CENTER_R2.x) / 590, (r1.y - FLOOR7_CENTER_R2.y) / 370)
  assert.ok(norm <= 1.001, `expected elliptical basin clamp, got norm=${norm}`)
})

test('computeVortexPullVector pulls inward inside radius and returns zero outside', () => {
  const inside = computeVortexPullVector(FLOOR7_CENTER_R2.x + 150, FLOOR7_CENTER_R2.y, FLOOR7_CENTER_R2.x, FLOOR7_CENTER_R2.y, 160, 400)
  assert.ok(inside.vx < 0)
  assert.equal(Math.round(inside.vy), 0)
  const outside = computeVortexPullVector(FLOOR7_CENTER_R2.x + 500, FLOOR7_CENTER_R2.y, FLOOR7_CENTER_R2.x, FLOOR7_CENTER_R2.y, 160, 400)
  assert.equal(outside.vx, 0)
  assert.equal(outside.vy, 0)
})

test('Act2LoadoutTracker enforces Echo mapping, no duplicate patches, damage cap, and telegraph floor', () => {
  const t = new Act2LoadoutTracker('system')
  assert.equal(t.legacyEcho, 'last_firewall')

  const coreCards = t.rollCoreChoices()
  assert.equal(coreCards.length, 4)
  t.applyChoice(coreCards.find((c) => c.id === 'packet_parry')!)
  assert.equal(t.mutationCore, 'packet_parry')
  assert.equal(t.coreLevel, 1)
  assert.ok(t.getParryWindowSec() > 0.24)
  assert.ok(t.getParryRadius() > 92)

  // Roll all 8 patches sequentially — zero duplicates allowed
  const seen = new Set<string>()
  for (let i = 0; i < 8; i++) {
    const picks = t.rollPatchChoices(3)
    assert.ok(picks.length > 0)
    for (const p of picks) {
      assert.equal(seen.has(p.id), false, `duplicate patch rolled: ${p.id}`)
    }
    const chosen = picks[0]
    seen.add(chosen.id)
    t.applyChoice(chosen)
  }
  assert.equal(seen.size, Object.keys(FORBIDDEN_PATCH_META).length)
  assert.equal(t.rollPatchChoices(3).length, 0)

  // Damage multiplier must stay capped even with oom_surge + glass_cannon parry buff
  t.onParrySuccess(2)
  assert.ok(t.getDamageMult() <= ACT2_DAMAGE_MULT_CAP)

  // sudo_unlock must respect 0.8s minimum telegraph floor
  assert.ok(t.getTelegraphDuration(0.85) >= ACT2_TELEGRAPH_MIN_SEC)
})
