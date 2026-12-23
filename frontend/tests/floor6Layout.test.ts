import assert from 'node:assert/strict'
import test from 'node:test'
import {
  FLOOR6_BRAZIERS,
  FLOOR6_CENTER,
  FLOOR6_PILLARS,
  FLOOR6_ROOMS,
  FLOOR6_SEAL_RADIUS,
  clampToFloor6Bounds,
  computeClippedBeamLength,
} from '../src/game/floor6Layout.ts'

test('FLOOR6_ROOMS defines 3 Finale rooms with symmetric pillars, braziers, mid-boss, and King Yeomra', () => {
  assert.equal(FLOOR6_ROOMS.length, 3)
  assert.equal(FLOOR6_ROOMS[0].id, 21)
  assert.equal(FLOOR6_ROOMS[1].id, 22)
  assert.equal(FLOOR6_ROOMS[2].id, 23)
  assert.equal(FLOOR6_ROOMS[0].arenaTex, 'arena-f6')
  assert.equal(FLOOR6_ROOMS[1].arenaTex, 'arena-f6')
  assert.equal(FLOOR6_ROOMS[2].arenaTex, 'arena-f6')
  assert.equal(FLOOR6_ROOMS[0].pillars.length, 4)
  assert.equal(FLOOR6_ROOMS[1].initialSpawns.some((s) => s.kind === 'midboss-f6'), true)
  assert.equal(FLOOR6_ROOMS[2].braziers.length, 4)
  assert.ok(FLOOR6_ROOMS[2].initialSpawns.some((s) => s.kind === 'boss-f6'))

  // Every corner brazier sits safely OUTSIDE the central rm -rf seal blast radius
  for (const b of FLOOR6_BRAZIERS) {
    const dist = Math.hypot(b.x - FLOOR6_CENTER.x, b.y - FLOOR6_CENTER.y)
    assert.ok(dist > FLOOR6_SEAL_RADIUS + 100, `Brazier (${b.x},${b.y}) too close to central seal (${dist})`)
  }

  // Clamp stays inside bounds
  const clamped = clampToFloor6Bounds(9999, -999, 24)
  assert.ok(clamped.x < 2000 && clamped.y > 0)
})

test('computeClippedBeamLength stops rotating beams deterministically at Floor 6 pillars', () => {
  const ox = FLOOR6_CENTER.x
  const oy = FLOOR6_CENTER.y - 10
  const maxLen = 760

  // Aiming directly at top-right pillar clips before reaching maxLen
  const targetPillar = FLOOR6_PILLARS[1]
  const angToPillar = Math.atan2(targetPillar.y - 14 - oy, targetPillar.x - ox)
  const distToCenter = Math.hypot(targetPillar.x - ox, targetPillar.y - 14 - oy)
  const clipped = computeClippedBeamLength(ox, oy, angToPillar, maxLen, FLOOR6_PILLARS.map((p) => ({ x: p.x, y: p.y - 14 })))
  assert.ok(clipped < distToCenter, `Expected beam to clip before pillar center (${clipped} vs ${distToCenter})`)
  assert.ok(clipped > distToCenter - 60)

  // Aiming straight up into open corridor reaches full maxLen
  const openLen = computeClippedBeamLength(ox, oy, -Math.PI / 2, maxLen, FLOOR6_PILLARS.map((p) => ({ x: p.x, y: p.y - 14 })))
  assert.equal(openLen, maxLen)
})
