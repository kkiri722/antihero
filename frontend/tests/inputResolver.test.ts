import assert from 'node:assert/strict'
import test from 'node:test'
import { resolveGameInput, type RawInputSnapshot } from '../src/game/inputResolver.ts'

function baseRaw(overrides: Partial<RawInputSnapshot> = {}): RawInputSnapshot {
  return {
    up: false,
    down: false,
    left: false,
    right: false,
    qDown: false,
    ePressed: false,
    rPressed: false,
    fPressed: false,
    spacePressed: false,
    pointerDown: false,
    mouseLeftDown: false,
    mouseRightQueued: false,
    aimMode: 'keyboard',
    heroX: 100,
    heroY: 200,
    heroAimY: 166,
    mouseWorldX: 500,
    mouseWorldY: 200,
    nearestTarget: null,
    ...overrides,
  }
}

test('arrow keys normalize diagonal movement and cancel opposing keys', () => {
  const diag = resolveGameInput(baseRaw({ up: true, right: true }), { x: 1, y: 0 })
  assert.ok(Math.abs(diag.state.moveX - Math.SQRT1_2) < 1e-6)
  assert.ok(Math.abs(diag.state.moveY + Math.SQRT1_2) < 1e-6)
  assert.ok(Math.abs(Math.hypot(diag.state.moveX, diag.state.moveY) - 1) < 1e-6)

  const canceled = resolveGameInput(baseRaw({ left: true, right: true, up: true, down: true }), { x: 0, y: -1 })
  assert.equal(canceled.state.moveX, 0)
  assert.equal(canceled.state.moveY, 0)
  assert.deepEqual(canceled.facing, { x: 0, y: -1 })
})

test('facing updates on movement and persists when idle', () => {
  const moved = resolveGameInput(baseRaw({ left: true }), { x: 1, y: 0 })
  assert.deepEqual(moved.facing, { x: -1, y: 0 })

  const idle = resolveGameInput(baseRaw(), moved.facing)
  assert.deepEqual(idle.facing, { x: -1, y: 0 })
  assert.equal(idle.state.aimX, -1)
  assert.equal(idle.state.aimY, 0)
})

test('Q hold-to-attack, E special, R ult, F parry, Space dash, and mouse fallbacks map correctly', () => {
  const holdingQ = resolveGameInput(baseRaw({ qDown: true }), { x: 1, y: 0 })
  assert.equal(holdingQ.state.firing, true)
  const stillHoldingQ = resolveGameInput(baseRaw({ qDown: true }), holdingQ.facing)
  assert.equal(stillHoldingQ.state.firing, true)
  const releasedQ = resolveGameInput(baseRaw({ qDown: false }), stillHoldingQ.facing)
  assert.equal(releasedQ.state.firing, false)

  const mouseLeft = resolveGameInput(baseRaw({ pointerDown: true, mouseLeftDown: true }), { x: 1, y: 0 })
  assert.equal(mouseLeft.state.firing, true)

  const actions = resolveGameInput(
    baseRaw({ ePressed: true, rPressed: true, fPressed: true, spacePressed: true }),
    { x: 1, y: 0 }
  )
  assert.equal(actions.state.soulPressed, true)
  assert.equal(actions.state.ultPressed, true)
  assert.equal(actions.state.counterPressed, true)
  assert.equal(actions.state.dashPressed, true)

  const mouseRight = resolveGameInput(baseRaw({ mouseRightQueued: true }), { x: 1, y: 0 })
  assert.equal(mouseRight.state.soulPressed, true)
})

test('keyboard aim locks onto nearestTarget from heroAimY and falls back to facing', () => {
  const locked = resolveGameInput(
    baseRaw({ heroX: 100, heroY: 200, heroAimY: 166, nearestTarget: { x: 100, y: 266 } }),
    { x: -1, y: 0 }
  )
  assert.ok(Math.abs(locked.state.aimX) < 1e-6)
  assert.ok(Math.abs(locked.state.aimY - 1) < 1e-6)

  const coincident = resolveGameInput(
    baseRaw({ heroX: 100, heroY: 200, heroAimY: 166, nearestTarget: { x: 100, y: 166 } }),
    { x: -1, y: 0 }
  )
  assert.equal(coincident.state.aimX, -1)
  assert.equal(coincident.state.aimY, 0)
})

test('mouse aim mode uses pointer world position and switches to keyboard on Q/E/R without pointerDown', () => {
  const mouseAim = resolveGameInput(
    baseRaw({
      aimMode: 'mouse',
      heroX: 100,
      heroY: 200,
      mouseWorldX: 100,
      mouseWorldY: 50,
      nearestTarget: { x: 500, y: 200 },
    }),
    { x: 1, y: 0 }
  )
  assert.equal(mouseAim.nextAimMode, 'mouse')
  assert.ok(Math.abs(mouseAim.state.aimX) < 1e-6)
  assert.ok(Math.abs(mouseAim.state.aimY + 1) < 1e-6)

  for (const trigger of [{ qDown: true }, { ePressed: true }, { rPressed: true }]) {
    const switched = resolveGameInput(
      baseRaw({
        aimMode: 'mouse',
        pointerDown: false,
        nearestTarget: { x: 300, y: 166 },
        ...trigger,
      }),
      { x: -1, y: 0 }
    )
    assert.equal(switched.nextAimMode, 'keyboard')
    assert.ok(Math.abs(switched.state.aimX - 1) < 1e-6)
    assert.ok(Math.abs(switched.state.aimY) < 1e-6)
  }

  const keepMouseWhileDown = resolveGameInput(
    baseRaw({
      aimMode: 'mouse',
      pointerDown: true,
      qDown: true,
      mouseWorldX: 100,
      mouseWorldY: 50,
      nearestTarget: { x: 500, y: 166 },
    }),
    { x: 1, y: 0 }
  )
  assert.equal(keepMouseWhileDown.nextAimMode, 'mouse')
  assert.ok(Math.abs(keepMouseWhileDown.state.aimY + 1) < 1e-6)
})
