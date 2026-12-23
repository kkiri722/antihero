import assert from 'node:assert/strict'
import test from 'node:test'
import { getArenaTextureKeyForRoom, getEvictableArenaTextures } from '../src/game/arenaTextures.ts'
import { isDevToolsEnabled } from '../src/game/devMode.ts'
import {
  consumeControlsGuideForFloor,
  createControlsGuideState,
} from '../src/game/controlsGuideState.ts'

test('isDevToolsEnabled allows dev builds and matching secret key only in prod', () => {
  assert.equal(isDevToolsEnabled('', true), true)
  assert.equal(isDevToolsEnabled('?foo=bar', true), true)
  assert.equal(isDevToolsEnabled('?dev=1', false), false)
  assert.equal(isDevToolsEnabled('?dev=1', false, 'my-secret'), false)
  assert.equal(isDevToolsEnabled('?dev=my-secret', false, 'my-secret'), true)
  assert.equal(isDevToolsEnabled('', false), false)
  assert.equal(isDevToolsEnabled('?foo=bar', false, 'my-secret'), false)
})

test('getArenaTextureKeyForRoom maps all 26 rooms to exact floor arena keys', () => {
  assert.equal(getArenaTextureKeyForRoom(1), 'arena-f1')
  assert.equal(getArenaTextureKeyForRoom(3), 'arena-f1')
  assert.equal(getArenaTextureKeyForRoom(4), 'arena-f2')
  assert.equal(getArenaTextureKeyForRoom(8), 'arena-f3')
  assert.equal(getArenaTextureKeyForRoom(12), 'arena-f4-r1')
  assert.equal(getArenaTextureKeyForRoom(13), 'arena-f4-r2')
  assert.equal(getArenaTextureKeyForRoom(14), 'arena-f4-r2')
  assert.equal(getArenaTextureKeyForRoom(15), 'arena-f4-r3')
  assert.equal(getArenaTextureKeyForRoom(16), 'arena-f5-r1')
  assert.equal(getArenaTextureKeyForRoom(18), 'arena-f5-maze')
  assert.equal(getArenaTextureKeyForRoom(19), 'arena-f5-r3')
  assert.equal(getArenaTextureKeyForRoom(20), 'arena-f6')
  assert.equal(getArenaTextureKeyForRoom(21), 'arena-f6')
  assert.equal(getArenaTextureKeyForRoom(22), 'arena-f6')
  assert.equal(getArenaTextureKeyForRoom(23), 'arena-f7-r1')
  assert.equal(getArenaTextureKeyForRoom(24), 'arena-f7-r2')
  assert.equal(getArenaTextureKeyForRoom(25), 'arena-f8-r1')
  assert.equal(getArenaTextureKeyForRoom(26), 'arena-f8-r2')
})

test('getEvictableArenaTextures evicts other floors while keeping active, prefetch, and currently bound keys', () => {
  const loaded = ['arena-f1', 'arena-f2', 'arena-f3', 'arena-f4-r1', 'arena-f4-r2']
  assert.deepEqual(getEvictableArenaTextures(loaded, 4, 'arena-f4-r1', 'arena-f4-r2'), [
    'arena-f1',
    'arena-f2',
    'arena-f3',
  ])
  // Jumping directly from Floor 1 to Floor 5 must NEVER evict currently bound arena-f1
  assert.deepEqual(
    getEvictableArenaTextures(['arena-f1', 'arena-f2', 'arena-f5-r1'], 5, 'arena-f5-r1', 'arena-f5-r2', 'arena-f1'),
    ['arena-f2']
  )
  // Backward jump evicts unused higher floors too while preserving bound texture
  assert.deepEqual(
    getEvictableArenaTextures(['arena-f1', 'arena-f2', 'arena-f3'], 2, 'arena-f2', 'arena-f1', 'arena-f3'),
    []
  )
})

test('controlsGuideState shows Act 1 once on floor 1 and Act 2 once on floor 7+ (including direct entry)', () => {
  // Full run: Floor 1 -> repeat / Floors 2..6 -> Floor 7 -> repeat / Floors 8..12
  let st = createControlsGuideState()
  let res = consumeControlsGuideForFloor(st, 1)
  assert.equal(res.act, 1)
  st = res.nextState

  for (const floor of [1, 2, 3, 4, 5, 6]) {
    res = consumeControlsGuideForFloor(st, floor)
    assert.equal(res.act, null)
    st = res.nextState
  }

  res = consumeControlsGuideForFloor(st, 7)
  assert.equal(res.act, 2)
  st = res.nextState

  for (const floor of [7, 8, 9, 10, 11, 12]) {
    res = consumeControlsGuideForFloor(st, floor)
    assert.equal(res.act, null)
    st = res.nextState
  }

  // Direct Act 2 chapter entry starts fresh and still shows Act 2 guide once at Floor 7
  const direct = consumeControlsGuideForFloor(createControlsGuideState(), 7)
  assert.equal(direct.act, 2)
  assert.equal(consumeControlsGuideForFloor(direct.nextState, 7).act, null)
  assert.equal(consumeControlsGuideForFloor(direct.nextState, 8).act, null)
})
