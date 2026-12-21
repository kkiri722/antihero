import assert from 'node:assert/strict'
import test from 'node:test'
import { ProjectileHistoryRing, segmentsIntersect } from '../src/game/combat/combatGeometry.ts'

test('segmentsIntersect handles crossing, parallel, collinear, and endpoint touch', () => {
  assert.equal(segmentsIntersect(0, 0, 10, 10, 0, 10, 10, 0), true)
  assert.equal(segmentsIntersect(0, 5, 10, 5, 5, 0, 5, 10), true)
  assert.equal(segmentsIntersect(0, 0, 10, 0, 0, 4, 10, 4), false)
  assert.equal(segmentsIntersect(0, 0, 5, 0, 6, 0, 10, 0), false)
  assert.equal(segmentsIntersect(0, 0, 6, 0, 4, 0, 10, 0), true)
  assert.equal(segmentsIntersect(0, 0, 5, 0, 5, 0, 5, 5), true)
})

test('ProjectileHistoryRing throttles to 10fps, interpolates smoothly, and evicts oldest entries', () => {
  const ring = new ProjectileHistoryRing(5, 0.1)
  assert.equal(ring.sampleAt(0), null)

  ring.record(0.0, 0, 0, 10, 0)
  ring.record(0.04, 99, 99, 0, 0) // ignored (< 0.1s)
  ring.record(0.1, 10, 20, 10, 20)
  ring.record(0.2, 20, 40, 10, 20)
  assert.equal(ring.size, 3)

  const mid = ring.sampleAt(0.15)
  assert.ok(mid)
  assert.equal(Math.round(mid.x), 15)
  assert.equal(Math.round(mid.y), 30)

  const early = ring.sampleAt(-1)
  assert.deepEqual(early, { x: 0, y: 0, vx: 10, vy: 0 })

  // Push past maxSamples=5
  ring.record(0.3, 30, 60, 10, 20)
  ring.record(0.4, 40, 80, 10, 20)
  ring.record(0.5, 50, 100, 10, 20)
  assert.equal(ring.size, 5)
  assert.deepEqual(ring.sampleAt(0.0), { x: 10, y: 20, vx: 10, vy: 20 })

  ring.clear()
  assert.equal(ring.size, 0)
  assert.equal(ring.sampleAt(0.5), null)
})
