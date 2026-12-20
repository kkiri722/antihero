import assert from 'node:assert/strict'
import test from 'node:test'
import {
  ARENA,
  BOSS_SPAWN,
  FLOOR1_ROOMS,
  HERO_SPAWN,
  PILLAR_COLLIDER,
} from '../src/game/floor1Layout.ts'

test('every room has distinct pillar layout and Room 2 is staggered zigzag', () => {
  const signatures = new Set<string>()
  for (const room of FLOOR1_ROOMS) {
    assert.ok(room.pillars.length >= 2, `Room ${room.room} should have at least 2 pillars`)
    const sig = room.pillars
      .map((p) => `${p.x},${p.y}`)
      .sort()
      .join('|')
    assert.equal(signatures.has(sig), false, `Room ${room.room} duplicates another room's layout`)
    signatures.add(sig)
  }

  const room2 = FLOOR1_ROOMS.find((r) => r.room === 2)
  assert.ok(room2)
  assert.equal(new Set(room2.pillars.map((p) => p.x)).size, room2.pillars.length)
  assert.equal(new Set(room2.pillars.map((p) => p.y)).size, room2.pillars.length)
})

test('all pillars stay inside arena bounds with at least 40px wall clearance', () => {
  const wallPad = 40
  for (const room of FLOOR1_ROOMS) {
    for (const p of room.pillars) {
      const cy = p.y + PILLAR_COLLIDER.yOffset
      assert.ok(p.x - PILLAR_COLLIDER.rx >= ARENA.minX + wallPad, `Room ${room.room} left bound`)
      assert.ok(p.x + PILLAR_COLLIDER.rx <= ARENA.maxX - wallPad, `Room ${room.room} right bound`)
      assert.ok(cy - PILLAR_COLLIDER.ry >= ARENA.minY + wallPad, `Room ${room.room} top bound`)
      assert.ok(cy + PILLAR_COLLIDER.ry <= ARENA.maxY - wallPad, `Room ${room.room} bottom bound`)
    }
  }
})

test('central cross corridor stays clear in every room', () => {
  const midY = (ARENA.minY + ARENA.maxY) / 2
  for (const room of FLOOR1_ROOMS) {
    for (const p of room.pillars) {
      const cy = p.y + PILLAR_COLLIDER.yOffset
      assert.ok(
        Math.abs(p.x - HERO_SPAWN.x) >= 180,
        `Room ${room.room} pillar (${p.x},${p.y}) blocks vertical center axis`
      )
      assert.ok(
        Math.abs(p.y - midY) >= 100 && Math.abs(cy - midY) >= 100,
        `Room ${room.room} pillar (${p.x},${p.y}) blocks horizontal center axis`
      )
    }
  }
})

test('pillars clear hero spawn, boss spawn, and all enemy/wave/summon spawns', () => {
  for (const room of FLOOR1_ROOMS) {
    const enemySpawns = [
      ...room.initialSpawns,
      ...room.waves.flatMap((w) => w.spawns),
      ...(room.bossSummons ?? []),
    ]

    for (const p of room.pillars) {
      const cy = p.y + PILLAR_COLLIDER.yOffset
      assert.ok(
        Math.hypot(p.x - HERO_SPAWN.x, cy - HERO_SPAWN.y) >= 220,
        `Room ${room.room} pillar (${p.x},${p.y}) too close to hero spawn`
      )
      if (room.room === 3) {
        assert.ok(
          Math.hypot(p.x - BOSS_SPAWN.x, cy - BOSS_SPAWN.y) >= 300,
          `Room ${room.room} pillar (${p.x},${p.y}) too close to boss spawn`
        )
      }

      for (const sp of enemySpawns) {
        const dist = Math.hypot(p.x - sp.x, cy - sp.y)
        assert.ok(
          dist >= 110,
          `Room ${room.room} pillar (${p.x},${p.y}) too close to ${sp.kind} spawn (${sp.x},${sp.y}): ${dist.toFixed(1)}`
        )
        const overlapsAABB =
          Math.abs(p.x - sp.x) < PILLAR_COLLIDER.rx + 28 &&
          Math.abs(cy - sp.y) < PILLAR_COLLIDER.ry + 28
        assert.equal(
          overlapsAABB,
          false,
          `Room ${room.room} pillar (${p.x},${p.y}) overlaps ${sp.kind} spawn (${sp.x},${sp.y})`
        )
      }
    }
  }
})

test('pillars avoid slow swamp zones and keep spacing between each other', () => {
  for (const room of FLOOR1_ROOMS) {
    for (let i = 0; i < room.pillars.length; i++) {
      const p = room.pillars[i]
      const cy = p.y + PILLAR_COLLIDER.yOffset

      for (const z of room.slowZones) {
        const rx = z.w / 2 + PILLAR_COLLIDER.rx + 20
        const ry = z.h / 2 + PILLAR_COLLIDER.ry + 20
        const normDistSq = ((p.x - z.x) / rx) ** 2 + ((cy - z.y) / ry) ** 2
        assert.ok(
          normDistSq >= 1,
          `Room ${room.room} pillar (${p.x},${p.y}) overlaps slow zone (${z.x},${z.y})`
        )
      }

      for (let j = i + 1; j < room.pillars.length; j++) {
        const q = room.pillars[j]
        const pairDist = Math.hypot(p.x - q.x, p.y - q.y)
        assert.ok(
          pairDist >= 220,
          `Room ${room.room} pillars (${p.x},${p.y}) and (${q.x},${q.y}) too close: ${pairDist.toFixed(1)}`
        )
      }
    }
  }
})
