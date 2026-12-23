import assert from 'node:assert/strict'
import test from 'node:test'
import { ARENA, BOSS_SPAWN, HERO_SPAWN } from '../src/game/floor1Layout.ts'
import { FLOOR2_ROOMS } from '../src/game/floor2Layout.ts'

test('Floor 2 rooms have valid arena bounds, warp pads, and clear hero/boss spawns', () => {
  assert.equal(FLOOR2_ROOMS.length, 4)
  assert.deepEqual(FLOOR2_ROOMS.map((r) => r.room), [5, 6, 7, 8])

  for (const room of FLOOR2_ROOMS) {
    assert.ok(room.pillars.length >= 2, `Room ${room.room} must have >= 2 pillars`)
    assert.ok(room.collapseTiles.length >= 2, `Room ${room.room} must have >= 2 collapsing tiles`)
    assert.ok(room.warpPairs.length >= 1, `Room ${room.room} must have >= 1 warp pair`)

    for (const p of room.pillars) {
      assert.ok(p.x >= ARENA.minX + 40 && p.x <= ARENA.maxX - 40, `pillar x out of bounds: ${p.x}`)
      assert.ok(p.y >= ARENA.minY + 40 && p.y <= ARENA.maxY - 40, `pillar y out of bounds: ${p.y}`)
      assert.ok(Math.hypot(p.x - HERO_SPAWN.x, p.y - HERO_SPAWN.y) >= 120, 'pillar too close to hero spawn')
      if (room.room === 8) {
        assert.ok(Math.hypot(p.x - BOSS_SPAWN.x, p.y - BOSS_SPAWN.y) >= 160, 'pillar too close to boss spawn')
      }
    }

    for (const ct of room.collapseTiles) {
      assert.ok(ct.x >= ARENA.minX + 60 && ct.x <= ARENA.maxX - 60)
      assert.ok(ct.y >= ARENA.minY + 60 && ct.y <= ARENA.maxY - 60)
      assert.ok(Math.hypot(ct.x - HERO_SPAWN.x, ct.y - HERO_SPAWN.y) >= 100)
    }

    for (const wp of room.warpPairs) {
      assert.ok(wp.ax >= ARENA.minX + 60 && wp.ax <= ARENA.maxX - 60)
      assert.ok(wp.bx >= ARENA.minX + 60 && wp.bx <= ARENA.maxX - 60)
      assert.ok(Math.hypot(wp.ax - wp.bx, wp.ay - wp.by) >= 400, 'warp pair too close together')
      for (const p of room.pillars) {
        assert.ok(Math.hypot(wp.ax - p.x, wp.ay - p.y) >= 90, 'warp pad A overlaps pillar')
        assert.ok(Math.hypot(wp.bx - p.x, wp.by - p.y) >= 90, 'warp pad B overlaps pillar')
      }
    }
  }

  // Boss room has 2 distinct phase summon lists
  const bossRoom = FLOOR2_ROOMS[3]
  assert.ok((bossRoom.bossPhase1Summons?.length ?? 0) >= 2)
  assert.ok((bossRoom.bossPhase2Summons?.length ?? 0) >= 2)
})
