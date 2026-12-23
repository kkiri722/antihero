import assert from 'node:assert/strict'
import test from 'node:test'
import { ENEMY_ROLES } from '../src/game/enemyBehavior.ts'
import {
  ALL_FLOOR_ROOMS,
  ENEMY_SPAWN_SPECS,
  TOTAL_ROOMS,
  getFloorNumberForRoom,
  getRoomIndexInFloor,
  isBossKind,
  isBossRoomNumber,
  isFloorEntryRoom,
  type AnyEnemyKind,
} from '../src/game/enemyRegistry.ts'

test('ENEMY_SPAWN_SPECS defines all 37 enemy kinds with valid stats and ENEMY_ROLES parity', () => {
  const expectedKinds: AnyEnemyKind[] = [
    'todo',
    'bat',
    'midboss-f1',
    'boss',
    'chain',
    'wisp',
    'stake',
    'midboss-f2',
    'boss-f2',
    'scarecrow',
    'tentacle',
    'midboss-f3',
    'boss-f3',
    'jiangshi',
    'butterfly',
    'parrot',
    'doppelganger',
    'midboss-f4',
    'boss-f4',
    'shadow',
    'jailer',
    'echo',
    'cage',
    'midboss-f5',
    'boss-f5',
    'cheonnyeo',
    'geumgang',
    'brazierCore',
    'midboss-f6',
    'boss-f6',
    'slime',
    'slimeMini',
    'tmpghost',
    'boss-f7',
    'zombie8',
    'leak8',
    'boss-f8',
  ]
  assert.deepEqual(Object.keys(ENEMY_SPAWN_SPECS).sort(), expectedKinds.sort())

  for (const kind of expectedKinds) {
    const spec = ENEMY_SPAWN_SPECS[kind]
    assert.ok(spec.texture.length > 0, `${kind} missing texture`)
    assert.ok(spec.maxHp > 0, `${kind} maxHp must be > 0`)
    assert.ok(spec.radius > 0, `${kind} radius must be > 0`)
    assert.ok(spec.scale > 0, `${kind} scale must be > 0`)
    assert.ok(spec.dmg >= 0, `${kind} dmg must be >= 0`)
    assert.ok(spec.floor >= 1 && spec.floor <= 8, `${kind} floor out of range`)
  }

  // Boss HP ladder matches balance pass + grand boss presence
  assert.equal(ENEMY_SPAWN_SPECS.boss.maxHp, 4200)
  assert.equal(ENEMY_SPAWN_SPECS['boss-f2'].maxHp, 7200)
  assert.equal(ENEMY_SPAWN_SPECS['boss-f3'].maxHp, 9600)
  assert.equal(ENEMY_SPAWN_SPECS['boss-f4'].maxHp, 12200)
  assert.equal(ENEMY_SPAWN_SPECS['boss-f5'].maxHp, 17500)
  assert.equal(ENEMY_SPAWN_SPECS['boss-f6'].maxHp, 27000)
  assert.ok(ENEMY_SPAWN_SPECS['boss-f6'].scale > ENEMY_SPAWN_SPECS['boss-f5'].scale)
  assert.ok(ENEMY_SPAWN_SPECS['boss-f6'].radius > ENEMY_SPAWN_SPECS['boss-f5'].radius)

  // Every role mob stays synced with ENEMY_ROLES
  for (const mobKind of Object.keys(ENEMY_ROLES) as (keyof typeof ENEMY_ROLES)[]) {
    assert.equal(ENEMY_SPAWN_SPECS[mobKind].maxHp, ENEMY_ROLES[mobKind].maxHp)
    assert.equal(ENEMY_SPAWN_SPECS[mobKind].dmg, ENEMY_ROLES[mobKind].dmg)
  }

  assert.equal(isBossKind('boss'), true)
  assert.equal(isBossKind('boss-f2'), true)
  assert.equal(isBossKind('boss-f3'), true)
  assert.equal(isBossKind('boss-f4'), true)
  assert.equal(isBossKind('boss-f5'), true)
  assert.equal(isBossKind('boss-f6'), true)
  assert.equal(isBossKind('stake'), false)
  assert.equal(isBossKind('cage'), false)
  assert.equal(isBossKind('brazierCore'), false)
  assert.equal(isBossKind('todo'), false)
})

test('Floor helpers map 27 rooms cleanly and all room spawns reference valid specs', () => {
  assert.equal(TOTAL_ROOMS, 27)
  assert.equal(ALL_FLOOR_ROOMS.length, 27)
  assert.equal(isBossKind('boss-f7'), true)
  assert.equal(isBossKind('boss-f8'), true)

  assert.deepEqual(
    Array.from({ length: 27 }, (_, i) => getFloorNumberForRoom(i + 1)),
    [1, 1, 1, 1, 2, 2, 2, 2, 3, 3, 3, 3, 4, 4, 4, 4, 5, 5, 5, 5, 6, 6, 6, 7, 7, 8, 8]
  )
  assert.deepEqual(
    Array.from({ length: 27 }, (_, i) => getRoomIndexInFloor(i + 1)),
    [0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 3, 0, 1, 2, 0, 1, 0, 1]
  )
  assert.deepEqual(
    Array.from({ length: 27 }, (_, i) => i + 1).filter((r) => isBossRoomNumber(r)),
    [4, 8, 12, 16, 20, 23, 25, 27]
  )
  assert.deepEqual(
    Array.from({ length: 27 }, (_, i) => i + 1).filter((r) => isFloorEntryRoom(r)),
    [1, 5, 9, 13, 17, 21, 24, 26]
  )

  for (const room of ALL_FLOOR_ROOMS) {
    for (const sp of room.initialSpawns) {
      assert.ok(sp.kind in ENEMY_SPAWN_SPECS, `Invalid initialSpawn kind: ${sp.kind}`)
    }
    for (const wave of room.waves) {
      for (const sp of wave.spawns) {
        assert.ok(sp.kind in ENEMY_SPAWN_SPECS, `Invalid wave spawn kind: ${sp.kind}`)
      }
    }
  }
})
