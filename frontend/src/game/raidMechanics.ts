export type RaidKey = 'UP' | 'DOWN' | 'LEFT' | 'RIGHT' | 'SPACE'

export const QTE_WRONG_GRACE_SEC = 0.18

export function shouldIgnoreWrongQteKey(elapsedSec: number): boolean {
  return elapsedSec < QTE_WRONG_GRACE_SEC
}

const DIRECTION_KEYS: readonly RaidKey[] = ['UP', 'DOWN', 'LEFT', 'RIGHT']

/**
 * Generates an MMO-style QTE key sequence (never 3 identical keys in a row,
 * always includes at least one SPACE press for tactile rhythm).
 */
export function generateKeySequence(length: number, rng: () => number = Math.random): RaidKey[] {
  const safeLen = Math.max(2, Math.min(8, Math.round(length)))
  const pool: readonly RaidKey[] = ['UP', 'DOWN', 'LEFT', 'RIGHT', 'SPACE']
  const out: RaidKey[] = []
  for (let i = 0; i < safeLen; i++) {
    let picked = pool[Math.floor(rng() * pool.length) % pool.length]
    if (i >= 2 && out[i - 1] === picked && out[i - 2] === picked) {
      picked = DIRECTION_KEYS[(DIRECTION_KEYS.indexOf(picked) + 1 + Math.floor(rng() * 3)) % DIRECTION_KEYS.length]
    }
    out.push(picked)
  }
  if (!out.includes('SPACE')) {
    out[out.length - 1] = 'SPACE'
  }
  return out
}

export function stepKeySequence(
  keys: readonly RaidKey[],
  index: number,
  pressed: RaidKey
): 'advance' | 'complete' | 'wrong' {
  if (index < 0 || index >= keys.length) return 'wrong'
  if (keys[index] !== pressed) return 'wrong'
  return index + 1 >= keys.length ? 'complete' : 'advance'
}

export function evaluateJustSpaceWindow(
  remainingSec: number,
  windowSec: number
): 'too_early' | 'perfect' | 'missed' {
  if (remainingSec <= 0) return 'missed'
  if (remainingSec <= windowSec) return 'perfect'
  return 'too_early'
}

export function isShockwaveHittingHero(
  heroDist: number,
  prevRadius: number,
  nextRadius: number,
  bandHalfWidth = 24
): boolean {
  const lo = Math.min(prevRadius, nextRadius) - bandHalfWidth
  const hi = Math.max(prevRadius, nextRadius) + bandHalfWidth
  return heroDist >= lo && heroDist <= hi
}
