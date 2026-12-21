import assert from 'node:assert/strict'
import test from 'node:test'
import {
  computePillarSafeShadowQuad,
  getBossInvulnerabilityState,
  isBlockedByPillar,
} from '../src/game/bossMechanics.ts'

const INTACT_PILLAR = { x: 800, y: 620, rx: 46, ry: 30, blocksProjectiles: true }
const BROKEN_PILLAR = { x: 800, y: 620, rx: 46, ry: 30, blocksProjectiles: false }

test('isBlockedByPillar shelters hero strictly behind an intact pillar relative to boss', () => {
  const bossX = 1024
  const bossY = 620

  // Directly behind intact pillar
  assert.equal(isBlockedByPillar(bossX, bossY, 620, 620, [INTACT_PILLAR]), true)

  // In front of pillar (between boss and pillar)
  assert.equal(isBlockedByPillar(bossX, bossY, 920, 620, [INTACT_PILLAR]), false)

  // Far off to the side
  assert.equal(isBlockedByPillar(bossX, bossY, 620, 460, [INTACT_PILLAR]), false)

  // Broken pillar (Floor 3) does NOT block map-wide wipe
  assert.equal(isBlockedByPillar(bossX, bossY, 620, 620, [BROKEN_PILLAR]), false)
})

test('computePillarSafeShadowQuad projects finite shadow away from boss behind pillar', () => {
  const q = computePillarSafeShadowQuad(1024, 620, INTACT_PILLAR, 420)
  for (const v of Object.values(q)) {
    assert.ok(Number.isFinite(v))
  }
  // Boss is to the right (+X), pillar is left of boss -> shadow must extend further left (< 800)
  assert.ok(q.p1x < INTACT_PILLAR.x)
  assert.ok(q.p3x < q.p1x)
  assert.ok(q.p4x < q.p2x)
})

test('getBossInvulnerabilityState keeps Floor 1 vulnerable and locks Floor 2/3 while links remain', () => {
  // Floor 1 boss is NEVER invulnerable
  assert.deepEqual(
    getBossInvulnerabilityState('boss', [{ kind: 'bat', hp: 38 }], 2),
    { invulnerable: false, reason: null, remainingLinks: 0 }
  )

  // Floor 2 boss locked by stake, chain/wisp, and pending portals
  const f2Stake = getBossInvulnerabilityState('boss-f2', [{ kind: 'stake', hp: 120 }], 0)
  assert.equal(f2Stake.invulnerable, true)
  assert.equal(f2Stake.remainingLinks, 1)
  assert.match(f2Stake.reason ?? '', /말뚝/)

  const f2Both = getBossInvulnerabilityState(
    'boss-f2',
    [
      { kind: 'stake', hp: 100 },
      { kind: 'wisp', hp: 72 },
    ],
    0
  )
  assert.equal(f2Both.invulnerable, true)
  assert.equal(f2Both.remainingLinks, 2)
  assert.match(f2Both.reason ?? '', /말뚝·소환수/)

  const f2Pending = getBossInvulnerabilityState('boss-f2', [], 1)
  assert.equal(f2Pending.invulnerable, true)
  assert.equal(f2Pending.remainingLinks, 1)

  const f2Open = getBossInvulnerabilityState('boss-f2', [{ kind: 'stake', hp: 0 }], 0)
  assert.equal(f2Open.invulnerable, false)
  assert.equal(f2Open.remainingLinks, 0)

  // Floor 3 boss locked by scarecrow/tentacle/wisp and pending portals
  const f3Locked = getBossInvulnerabilityState(
    'boss-f3',
    [
      { kind: 'scarecrow', hp: 112 },
      { kind: 'tentacle', hp: 98 },
    ],
    0
  )
  assert.equal(f3Locked.invulnerable, true)
  assert.equal(f3Locked.remainingLinks, 2)
  assert.match(f3Locked.reason ?? '', /백지 결계/)

  const f3Pending = getBossInvulnerabilityState('boss-f3', [], 2)
  assert.equal(f3Pending.invulnerable, true)
  assert.equal(f3Pending.remainingLinks, 2)

  const f3Open = getBossInvulnerabilityState('boss-f3', [{ kind: 'scarecrow', hp: 0 }], 0)
  assert.equal(f3Open.invulnerable, false)
  assert.equal(f3Open.remainingLinks, 0)
})
