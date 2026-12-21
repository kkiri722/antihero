import type { BrandChoice, HudSnapshot, RunVerdict } from './types'

type EventMap = {
  hud: HudSnapshot
  brandChoices: BrandChoice[]
  runEnd: RunVerdict
  floorTransition: { floor: 1 | 2 | 3 | 4 | 5 | 6 }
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
