import { ALL_FLOOR_ROOMS, getFloorNumberForRoom, type FloorNumber } from './enemyRegistry.ts'

export const ARENA_TEXTURE_URLS: Record<string, string> = {
  'arena-f1': '/game/arenas/floor1-arena.webp',
  'arena-f2': '/game/arenas/floor2-arena.webp',
  'arena-f3': '/game/arenas/floor3-arena.webp',
  'arena-f4-r1': '/game/arenas/floor4-room1.webp',
  'arena-f4-r2': '/game/arenas/floor4-room2.webp',
  'arena-f4-r3': '/game/arenas/floor4-room3.webp',
  'arena-f5-r1': '/game/arenas/floor5-room1.webp',
  'arena-f5-r2': '/game/arenas/floor5-room2.webp',
  'arena-f5-r3': '/game/arenas/floor5-room3.webp',
  'arena-f5-maze': '/game/arenas/floor5-room3-maze.webp',
  'arena-f6': '/game/arenas/floor6-arena.webp',
  'arena-f7-r1': '/game/arenas/floor7-room1.webp',
  'arena-f7-r2': '/game/arenas/floor7-room2.webp',
  'arena-f8-r1': '/game/arenas/floor8-room1.webp',
  'arena-f8-r2': '/game/arenas/floor8-room2.webp',
}

export const ARENA_TEXTURE_FLOOR: Record<string, FloorNumber> = {
  'arena-f1': 1,
  'arena-f2': 2,
  'arena-f3': 3,
  'arena-f4-r1': 4,
  'arena-f4-r2': 4,
  'arena-f4-r3': 4,
  'arena-f5-r1': 5,
  'arena-f5-r2': 5,
  'arena-f5-r3': 5,
  'arena-f5-maze': 5,
  'arena-f6': 6,
  'arena-f7-r1': 7,
  'arena-f7-r2': 7,
  'arena-f8-r1': 8,
  'arena-f8-r2': 8,
}

export function getArenaTextureKeyForRoom(roomNum: number): string {
  const floorNum = getFloorNumberForRoom(roomNum)
  const layout = ALL_FLOOR_ROOMS[roomNum - 1] ?? ALL_FLOOR_ROOMS[0]
  if ('arenaTex' in layout && typeof layout.arenaTex === 'string') {
    return layout.arenaTex
  }
  if (floorNum === 6) return 'arena-f6'
  if (floorNum === 3) return 'arena-f3'
  if (floorNum === 2) return 'arena-f2'
  return 'arena-f1'
}

export function getEvictableArenaTextures(
  loadedKeys: Iterable<string>,
  currentFloor: FloorNumber,
  activeTex: string,
  prefetchTex?: string | null,
  currentlyBoundTex?: string | null
): string[] {
  const evict: string[] = []
  for (const key of loadedKeys) {
    if (key === activeTex || key === prefetchTex || key === currentlyBoundTex) continue
    const floor = ARENA_TEXTURE_FLOOR[key]
    if (floor !== undefined && floor !== currentFloor) {
      evict.push(key)
    }
  }
  return evict
}
