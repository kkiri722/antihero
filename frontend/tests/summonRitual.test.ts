import assert from 'node:assert/strict'
import test from 'node:test'
import {
  CHANT_STEPS_REPO,
  CHANT_STEPS_SOLO,
  RITUAL_TIMING,
  computeRitualViewState,
  getTypedText,
} from '../src/game/summonRitual.ts'

test('repo summon ritual stays within 2.5~3.5s total and sequences 4 axes', () => {
  const totalMs = RITUAL_TIMING.repoMinChantMs + RITUAL_TIMING.repoRevealMs
  assert.ok(totalMs >= 2500 && totalMs <= 3500, `expected 2500~3500ms, got ${totalMs}ms`)

  // Fast response still waits for minChantMs before entering reveal
  const early = computeRitualViewState({
    elapsedMs: 400,
    isSolo: false,
    hasProfile: true,
    revealStartMs: null,
    skipRequested: false,
  })
  assert.equal(early.phase, 'chant')
  assert.equal(early.shouldStartReveal, false)
  assert.equal(early.stepIndex, 0)

  // Once minChantMs is met with profile, reveal starts
  const ready = computeRitualViewState({
    elapsedMs: RITUAL_TIMING.repoMinChantMs,
    isSolo: false,
    hasProfile: true,
    revealStartMs: null,
    skipRequested: false,
  })
  assert.equal(ready.shouldStartReveal, true)

  // Axes reveal sequentially 0 -> 1 -> 2 -> 3 -> 4 during reveal phase
  const counts = [0, 160, 400, 640, 880].map((offset) =>
    computeRitualViewState({
      elapsedMs: RITUAL_TIMING.repoMinChantMs + offset,
      isSolo: false,
      hasProfile: true,
      revealStartMs: RITUAL_TIMING.repoMinChantMs,
      skipRequested: false,
    }).revealedAxisCount
  )
  assert.deepEqual(counts, [0, 1, 2, 3, 4])

  const finished = computeRitualViewState({
    elapsedMs: RITUAL_TIMING.repoMinChantMs + RITUAL_TIMING.repoRevealMs,
    isSolo: false,
    hasProfile: true,
    revealStartMs: RITUAL_TIMING.repoMinChantMs,
    skipRequested: false,
  })
  assert.equal(finished.phase, 'done')
  assert.equal(finished.shouldComplete, true)
})

test('slow API response holds on final chant step and marks waitingForResponse', () => {
  const waiting = computeRitualViewState({
    elapsedMs: RITUAL_TIMING.repoMinChantMs + 1000,
    isSolo: false,
    hasProfile: false,
    revealStartMs: null,
    skipRequested: false,
  })
  assert.equal(waiting.phase, 'chant')
  assert.equal(waiting.stepIndex, CHANT_STEPS_REPO.length - 1)
  assert.equal(waiting.waitingForResponse, true)
  assert.equal(waiting.shouldStartReveal, false)
  assert.equal(waiting.shouldComplete, false)
})

test('solo summon ritual is shorter and skips 4-axis reveal', () => {
  const totalSolo = RITUAL_TIMING.soloMinChantMs + RITUAL_TIMING.soloRevealMs
  assert.ok(totalSolo < RITUAL_TIMING.repoMinChantMs + RITUAL_TIMING.repoRevealMs)

  const mid = computeRitualViewState({
    elapsedMs: RITUAL_TIMING.soloMinChantMs + 200,
    isSolo: true,
    hasProfile: true,
    revealStartMs: RITUAL_TIMING.soloMinChantMs,
    skipRequested: false,
  })
  assert.equal(mid.phase, 'reveal')
  assert.equal(mid.revealedAxisCount, 0)
  assert.equal(mid.stepIndex, CHANT_STEPS_SOLO.length - 1)
})

test('skip waits for response if pending, then completes immediately once profile arrives', () => {
  const pendingSkip = computeRitualViewState({
    elapsedMs: 200,
    isSolo: false,
    hasProfile: false,
    revealStartMs: null,
    skipRequested: true,
  })
  assert.equal(pendingSkip.shouldComplete, false)
  assert.equal(pendingSkip.shouldStartReveal, false)

  const resolvedSkip = computeRitualViewState({
    elapsedMs: 250,
    isSolo: false,
    hasProfile: true,
    revealStartMs: null,
    skipRequested: true,
  })
  assert.equal(resolvedSkip.phase, 'done')
  assert.equal(resolvedSkip.shouldComplete, true)
})

test('getTypedText reveals text progressively without breaking Korean characters', () => {
  const text = '저승 명부를 펼치는 중…'
  assert.equal(getTypedText(text, 0, 260), '')
  const mid = getTypedText(text, 130, 260)
  assert.ok(mid.length > 0 && mid.length < text.length)
  assert.ok(text.startsWith(mid))
  assert.equal(getTypedText(text, 260, 260), text)
})
