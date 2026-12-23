import assert from 'node:assert/strict'
import test from 'node:test'
import { ARENA, BOSS_SPAWN, HERO_SPAWN } from '../src/game/floor1Layout.ts'
import { FLOOR3_ROOMS } from '../src/game/floor3Layout.ts'

test('Floor 3 rooms have mixed intact/broken pillars, ink pools, fog clouds, and 3 boss phases', () => {
  assert.equal(FLOOR3_ROOMS.length, 4)
  assert.deepEqual(FLOOR3_ROOMS.map((r) => r.room), [9, 10, 11, 12])

  for (const room of FLOOR3_ROOMS) {
    assert.ok(room.pillars.some((p) => !p.broken), `Room ${room.room} needs intact cover pillar`)
    if (room.room !== 11) {
      assert.ok(room.pillars.some((p) => p.broken), `Room ${room.room} needs broken non-cover pillar`)
    }
    assert.ok(room.inkPools.length >= 2, `Room ${room.room} needs >= 2 ink pools`)
    assert.ok(room.fogClouds.length >= 2, `Room ${room.room} needs >= 2 fog clouds`)

    for (const p of room.pillars) {
      assert.ok(p.x >= ARENA.minX + 40 && p.x <= ARENA.maxX - 40)
      assert.ok(p.y >= ARENA.minY + 40 && p.y <= ARENA.maxY - 40)
      assert.ok(Math.hypot(p.x - HERO_SPAWN.x, p.y - HERO_SPAWN.y) >= 120)
      if (room.room === 12) {
        assert.ok(Math.hypot(p.x - BOSS_SPAWN.x, p.y - BOSS_SPAWN.y) >= 160)
      }
    }

    for (const ip of room.inkPools) {
      assert.ok(ip.x >= ARENA.minX + 60 && ip.x <= ARENA.maxX - 60)
      assert.ok(ip.y >= ARENA.minY + 60 && ip.y <= ARENA.maxY - 60)
      assert.ok(Math.hypot(ip.x - HERO_SPAWN.x, ip.y - HERO_SPAWN.y) >= 100)
    }
  }

  const bossRoom = FLOOR3_ROOMS[3]
  assert.ok((bossRoom.bossPhase1Summons?.length ?? 0) >= 2)
  assert.ok((bossRoom.bossPhase2Summons?.length ?? 0) >= 2)
  assert.ok((bossRoom.bossPhase3Summons?.length ?? 0) >= 2)
})
