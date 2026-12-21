import type { Act2ChoiceCard } from './Act2LoadoutTracker'
import type { ControlsGuideAct } from './controlsGuideState'
import type { FloorNumber } from './enemyRegistry'
import type { BrandChoice, HudSnapshot, RunVerdict } from './types'

export interface Act2ChoiceModalPayload {
  title: string
  subtitle: string
  choices: Act2ChoiceCard[]
}

type EventMap = {
  hud: HudSnapshot
  brandChoices: BrandChoice[]
  act2Choices: Act2ChoiceModalPayload
  runEnd: RunVerdict
  floorTransition: { floor: FloorNumber }
  controlsGuide: { act: ControlsGuideAct }
}

type Listener<T> = (payload: T) => void

export class GameEventBus {
  private listeners = new Map<keyof EventMap, Set<Listener<never>>>()

  on<K extends keyof EventMap>(event: K, fn: Listener<EventMap[K]>): () => void {
    let set = this.listeners.get(event)
    if (!set) {
      set = new Set()
      this.listeners.set(event, set)
    }
    const wrapped = fn as Listener<never>
    set.add(wrapped)
    return () => {
      set?.delete(wrapped)
    }
  }

  emit<K extends keyof EventMap>(event: K, payload: EventMap[K]): void {
    this.listeners.get(event)?.forEach((fn) => (fn as Listener<EventMap[K]>)(payload))
  }

  clear(): void {
    this.listeners.clear()
  }
}
