import assert from 'node:assert/strict'
import test from 'node:test'
import {
  evaluateJustSpaceWindow,
  generateKeySequence,
  isShockwaveHittingHero,
  shouldIgnoreWrongQteKey,
  stepKeySequence,
} from '../src/game/raidMechanics.ts'

test('generateKeySequence respects length, avoids triple repeats, and includes SPACE', () => {
  const fixedRng = () => 0.05 // Always biases toward 'UP'
  const seq = generateKeySequence(6, fixedRng)
  assert.equal(seq.length, 6)
  assert.ok(seq.includes('SPACE'))
  for (let i = 2; i < seq.length; i++) {
    assert.ok(!(seq[i] === seq[i - 1] && seq[i] === seq[i - 2]), `Triple repeat at index ${i}: ${seq}`)
  }
})

test('stepKeySequence advances, flags wrong input, and completes cleanly', () => {
  const keys = ['UP', 'RIGHT', 'SPACE'] as const
  assert.equal(stepKeySequence(keys, 0, 'UP'), 'advance')
  assert.equal(stepKeySequence(keys, 1, 'LEFT'), 'wrong')
  assert.equal(stepKeySequence(keys, 1, 'RIGHT'), 'advance')
  assert.equal(stepKeySequence(keys, 2, 'SPACE'), 'complete')
})

test('evaluateJustSpaceWindow detects too_early, perfect, and missed', () => {
  assert.equal(evaluateJustSpaceWindow(0.75, 0.38), 'too_early')
  assert.equal(evaluateJustSpaceWindow(0.38, 0.38), 'perfect')
  assert.equal(evaluateJustSpaceWindow(0.12, 0.38), 'perfect')
  assert.equal(evaluateJustSpaceWindow(0, 0.38), 'missed')
})

test('isShockwaveHittingHero matches expanding ring sweep band', () => {
  assert.equal(isShockwaveHittingHero(200, 180, 210, 22), true)
  assert.equal(isShockwaveHittingHero(320, 180, 210, 22), false)
  assert.equal(isShockwaveHittingHero(80, 180, 210, 22), false)
})

test('shouldIgnoreWrongQteKey grants initial 0.18s grace period', () => {
  assert.equal(shouldIgnoreWrongQteKey(0.05), true)
  assert.equal(shouldIgnoreWrongQteKey(0.17), true)
  assert.equal(shouldIgnoreWrongQteKey(0.18), false)
  assert.equal(shouldIgnoreWrongQteKey(0.5), false)
})
