import assert from 'node:assert/strict'
import test from 'node:test'
import {
  SOUND_COOLDOWNS_MS,
  SOUND_DURATION_MS,
  SoundLimiter,
  isBgmEnabled,
  playSound,
  setBgmEnabled,
  setBgmSuspended,
  shouldBgmPlay,
  subscribeBgm,
  toggleBgm,
} from '../src/game/sound.ts'

test('SoundLimiter throttles rapid repeats of the same sound within cooldown', () => {
  const limiter = new SoundLimiter(8)
  assert.equal(limiter.tryAcquire('throw', 1000), true)
  assert.equal(limiter.tryAcquire('throw', 1000 + SOUND_COOLDOWNS_MS.throw - 1), false)
  assert.equal(limiter.tryAcquire('throw', 1000 + SOUND_COOLDOWNS_MS.throw), true)
})

test('SoundLimiter caps concurrent low-priority voices and frees slots after expiry', () => {
  const limiter = new SoundLimiter(3)
  assert.equal(limiter.tryAcquire('throw', 0), true)
  assert.equal(limiter.tryAcquire('hit', 10), true)
  assert.equal(limiter.tryAcquire('kill', 20), true)
  assert.equal(limiter.activeCount(20), 3)

  // Fourth low-priority sound blocked while 3 voices are still active
  assert.equal(limiter.tryAcquire('dash', 30), false)

  // Once the earliest voice expires, capacity is freed
  const afterThrow = SOUND_DURATION_MS.throw + 1
  assert.equal(limiter.activeCount(afterThrow), 2)
  assert.equal(limiter.tryAcquire('dash', afterThrow), true)
})

test('SoundLimiter lets high-priority sounds bypass voice cap while keeping own cooldown', () => {
  const limiter = new SoundLimiter(2)
  assert.equal(limiter.tryAcquire('throw', 0), true)
  assert.equal(limiter.tryAcquire('hit', 10), true)
  assert.equal(limiter.tryAcquire('kill', 20), false)

  assert.equal(limiter.tryAcquire('gong', 25), true)
  assert.equal(limiter.tryAcquire('gong', 25 + SOUND_COOLDOWNS_MS.gong - 1), false)
  assert.equal(limiter.tryAcquire('death', 30), true)
  assert.equal(limiter.tryAcquire('clear', 35), true)
  assert.equal(limiter.tryAcquire('soul', 40), true)
})

test('playSound is a safe no-op in non-browser Node runtime', () => {
  assert.equal(playSound('moktak'), false)
  assert.equal(playSound('gong'), false)
})

test('shouldBgmPlay requires gesture, unmuted, bgmEnabled, and not suspended', () => {
  const base = { userInteracted: true, muted: false, bgmEnabled: true, suspended: false }
  assert.equal(shouldBgmPlay(base), true)
  assert.equal(shouldBgmPlay({ ...base, userInteracted: false }), false)
  assert.equal(shouldBgmPlay({ ...base, muted: true }), false)
  assert.equal(shouldBgmPlay({ ...base, bgmEnabled: false }), false)
  assert.equal(shouldBgmPlay({ ...base, suspended: true }), false)
})

test('BGM toggle and subscription API defaults to enabled and notifies cleanly', () => {
  assert.equal(isBgmEnabled(), true)

  const seen: boolean[] = []
  const unsubscribe = subscribeBgm((enabled) => seen.push(enabled))
  try {
    assert.equal(toggleBgm(), false)
    assert.equal(isBgmEnabled(), false)
    assert.equal(toggleBgm(), true)
    assert.equal(isBgmEnabled(), true)
    assert.deepEqual(seen, [false, true])

    unsubscribe()
    setBgmEnabled(false)
    assert.deepEqual(seen, [false, true])

    setBgmSuspended(true)
    setBgmSuspended(false)
  } finally {
    unsubscribe()
    setBgmEnabled(true)
    setBgmSuspended(false)
  }
})
