export type ControlsGuideAct = 1 | 2

export interface ControlsGuideState {
  act1Shown: boolean
  act2Shown: boolean
}

export function createControlsGuideState(): ControlsGuideState {
  return { act1Shown: false, act2Shown: false }
}

export function consumeControlsGuideForFloor(
  state: ControlsGuideState,
  floor: number
): { act: ControlsGuideAct | null; nextState: ControlsGuideState } {
  if (floor === 1 && !state.act1Shown) {
    return { act: 1, nextState: { ...state, act1Shown: true } }
  }
  if (floor >= 7 && !state.act2Shown) {
    return { act: 2, nextState: { ...state, act2Shown: true } }
  }
  return { act: null, nextState: state }
}
