export const CHANT_STEPS_REPO = [
  '저승 명부를 펼치는 중…',
  '미련의 커밋 흔적을 수집하는 중…',
  '영혼의 4속성을 감정하는 중…',
] as const

export const CHANT_STEPS_SOLO = [
  '404 부적을 봉인 해제하는 중…',
  '1층 나태지옥 나루터 개방 중…',
] as const

export const RITUAL_TIMING = {
  repoMinChantMs: 1500,
  soloMinChantMs: 1050,
  repoStepMs: 480,
  soloStepMs: 500,
  repoRevealMs: 1550,
  soloRevealMs: 420,
  axisStepStartMs: 160,
  axisStepGapMs: 240,
} as const

export interface RitualInput {
  elapsedMs: number
  isSolo: boolean
  hasProfile: boolean
  revealStartMs: number | null
  skipRequested: boolean
}

export interface RitualViewState {
  phase: 'chant' | 'reveal' | 'done'
  stepIndex: number
  waitingForResponse: boolean
  revealedAxisCount: number
  shouldStartReveal: boolean
  shouldComplete: boolean
}

export function computeRitualViewState(input: RitualInput): RitualViewState {
  const steps = input.isSolo ? CHANT_STEPS_SOLO : CHANT_STEPS_REPO
  const minChantMs = input.isSolo ? RITUAL_TIMING.soloMinChantMs : RITUAL_TIMING.repoMinChantMs
  const stepMs = input.isSolo ? RITUAL_TIMING.soloStepMs : RITUAL_TIMING.repoStepMs
  const revealMs = input.isSolo ? RITUAL_TIMING.soloRevealMs : RITUAL_TIMING.repoRevealMs

  const clampedElapsed = Math.max(0, input.elapsedMs)
  const rawIndex = Math.floor(clampedElapsed / stepMs)
  const stepIndex = Math.min(steps.length - 1, Math.max(0, rawIndex))

  if (input.skipRequested && input.hasProfile) {
    return {
      phase: 'done',
      stepIndex,
      waitingForResponse: false,
      revealedAxisCount: input.isSolo ? 0 : 4,
      shouldStartReveal: false,
      shouldComplete: true,
    }
  }

  if (input.revealStartMs !== null) {
    const revealElapsed = Math.max(0, clampedElapsed - input.revealStartMs)
    const revealedAxisCount = input.isSolo
      ? 0
      : Math.max(
          0,
          Math.min(
            4,
            revealElapsed < RITUAL_TIMING.axisStepStartMs
              ? 0
              : Math.floor((revealElapsed - RITUAL_TIMING.axisStepStartMs) / RITUAL_TIMING.axisStepGapMs) + 1
          )
        )
    const done = revealElapsed >= revealMs
    return {
      phase: done ? 'done' : 'reveal',
      stepIndex: steps.length - 1,
      waitingForResponse: false,
      revealedAxisCount,
      shouldStartReveal: false,
      shouldComplete: done,
    }
  }

  const waitingForResponse = !input.hasProfile && clampedElapsed >= minChantMs
  const shouldStartReveal = input.hasProfile && clampedElapsed >= minChantMs && !input.skipRequested

  return {
    phase: 'chant',
    stepIndex,
    waitingForResponse,
    revealedAxisCount: 0,
    shouldStartReveal,
    shouldComplete: false,
  }
}

export function getTypedText(fullText: string, stepElapsedMs: number, durationMs = 260): string {
  if (durationMs <= 0 || stepElapsedMs >= durationMs) return fullText
  if (stepElapsedMs <= 0) return ''
  const chars = Array.from(fullText)
  const count = Math.max(1, Math.ceil((stepElapsedMs / durationMs) * chars.length))
  return chars.slice(0, count).join('')
}
