import assert from 'node:assert/strict'
import test from 'node:test'
import { getArenaTextureKeyForRoom, getEvictableArenaTextures } from '../src/game/arenaTextures.ts'
import { isDevToolsEnabled } from '../src/game/devMode.ts'
import {
  TUTORIAL_COMPLETE_HOLD_SEC,
  createInitialTutorialState,
  isTutorialComplete,
  markTutorialStep,
  shouldShowTutorial,
} from '../src/game/tutorialState.ts'

test('isDevToolsEnabled allows dev builds and ?dev=1 only', () => {
  assert.equal(isDevToolsEnabled('', true), true)
  assert.equal(isDevToolsEnabled('?foo=bar', true), true)
  assert.equal(isDevToolsEnabled('?dev=1', false), true)
  assert.equal(isDevToolsEnabled('?foo=1&dev=1', false), true)
  assert.equal(isDevToolsEnabled('', false), false)
  assert.equal(isDevToolsEnabled('?dev=0', false), false)
  assert.equal(isDevToolsEnabled('?foo=bar', false), false)
})

test('getArenaTextureKeyForRoom maps all 17 rooms to exact floor arena keys', () => {
  assert.equal(getArenaTextureKeyForRoom(1), 'arena-f1')
  assert.equal(getArenaTextureKeyForRoom(4), 'arena-f2')
  assert.equal(getArenaTextureKeyForRoom(7), 'arena-f3')
  assert.equal(getArenaTextureKeyForRoom(10), 'arena-f4-r1')
  assert.equal(getArenaTextureKeyForRoom(11), 'arena-f4-r2')
  assert.equal(getArenaTextureKeyForRoom(12), 'arena-f4-r3')
  assert.equal(getArenaTextureKeyForRoom(13), 'arena-f5-r1')
  assert.equal(getArenaTextureKeyForRoom(15), 'arena-f5-r3')
  assert.equal(getArenaTextureKeyForRoom(16), 'arena-f6')
  assert.equal(getArenaTextureKeyForRoom(17), 'arena-f6')
})

test('getEvictableArenaTextures evicts only older floors while keeping active and prefetch keys', () => {
  const loaded = ['arena-f1', 'arena-f2', 'arena-f3', 'arena-f4-r1', 'arena-f4-r2']
  assert.deepEqual(getEvictableArenaTextures(loaded, 4, 'arena-f4-r1', 'arena-f4-r2'), [
    'arena-f1',
    'arena-f2',
    'arena-f3',
  ])
  assert.deepEqual(getEvictableArenaTextures(['arena-f1', 'arena-f2', 'arena-f3'], 2, 'arena-f2', 'arena-f1'), [])
  assert.deepEqual(getEvictableArenaTextures(['arena-f1', 'arena-f2'], 2, 'arena-f2', 'arena-f1'), [])
})

test('tutorialState tracks normal 4-step, solo 3-step, hold duration, and Room 2 auto-hide', () => {
  const done = createInitialTutorialState(false, true)
  assert.equal(shouldShowTutorial(done, 1, 0), false)

  let st = createInitialTutorialState(false, false)
  assert.equal(shouldShowTutorial(st, 1, 0), true)
  assert.equal(shouldShowTutorial(st, 2, 0), false)
  st = markTutorialStep(st, 'moved', 0.5).state
  st = markTutorialStep(st, 'fired', 1.0).state
  st = markTutorialStep(st, 'dashed', 1.5).state
  assert.equal(isTutorialComplete(st), false)
  const fin = markTutorialStep(st, 'skilled', 2.0)
  assert.equal(fin.justCompleted, true)
  assert.equal(shouldShowTutorial(fin.state, 1, 2.0 + TUTORIAL_COMPLETE_HOLD_SEC - 0.1), true)
  assert.equal(shouldShowTutorial(fin.state, 1, 2.0 + TUTORIAL_COMPLETE_HOLD_SEC + 0.1), false)

  let solo = createInitialTutorialState(true, false)
  assert.equal(solo.skilled, true)
  solo = markTutorialStep(solo, 'moved', 0.5).state
  solo = markTutorialStep(solo, 'fired', 1.0).state
  const soloFin = markTutorialStep(solo, 'dashed', 1.2)
  assert.equal(soloFin.justCompleted, true)
  assert.equal(isTutorialComplete(soloFin.state), true)
})
