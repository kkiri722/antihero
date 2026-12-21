export const TUTORIAL_DONE_STORAGE_KEY = 'ah_v3_tutorial_done'
export const TUTORIAL_COMPLETE_HOLD_SEC = 2.2

export interface TutorialStepState {
  moved: boolean
  fired: boolean
  skilled: boolean
  dashed: boolean
  isSolo: boolean
  dismissed: boolean
  completedAtSec: number | null
}

export function createInitialTutorialState(isSolo: boolean, alreadyDone: boolean): TutorialStepState {
  if (alreadyDone) {
    return {
      moved: true,
      fired: true,
      skilled: true,
      dashed: true,
      isSolo,
      dismissed: true,
      completedAtSec: null,
    }
  }
  return {
    moved: false,
    fired: false,
    skilled: isSolo,
    dashed: false,
    isSolo,
    dismissed: false,
    completedAtSec: null,
  }
}

export function isTutorialComplete(state: TutorialStepState): boolean {
  return state.moved && state.fired && state.skilled && state.dashed
}

export function markTutorialStep(
  state: TutorialStepState,
  step: 'moved' | 'fired' | 'skilled' | 'dashed',
  nowRoomSec: number
): { state: TutorialStepState; justCompleted: boolean } {
  if (state.dismissed || state[step]) {
    return { state, justCompleted: false }
  }
  const wasComplete = isTutorialComplete(state)
  const next: TutorialStepState = { ...state, [step]: true }
  const nowComplete = isTutorialComplete(next)
  if (!wasComplete && nowComplete) {
    next.completedAtSec = nowRoomSec
    return { state: next, justCompleted: true }
  }
  return { state: next, justCompleted: false }
}

export function shouldShowTutorial(state: TutorialStepState, roomNum: number, nowRoomSec: number): boolean {
  if (roomNum !== 1 || state.dismissed) return false
  if (!isTutorialComplete(state)) return true
  if (state.completedAtSec === null) return false
  return nowRoomSec - state.completedAtSec < TUTORIAL_COMPLETE_HOLD_SEC
}
