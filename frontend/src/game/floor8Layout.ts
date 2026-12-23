import { ARENA, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'

export type Floor8EnemyKind = 'zombie8' | 'leak8' | 'slimeMini' | 'tmpghost' | 'boss-f8'

export interface Floor8WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly (Omit<WaveSpawnSpec, 'kind'> & { readonly kind: Exclude<Floor8EnemyKind, 'boss-f8'> })[]
}

export interface Floor8RoomSpec {
  readonly id: number
  readonly label: string
  readonly arenaTex: string
  readonly pillars: readonly { readonly x: number; readonly y: number }[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly initialSpawns: readonly {
    readonly kind: Floor8EnemyKind
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
  readonly waves: readonly Floor8WaveSpec[]
  readonly bossRageSummons?: readonly {
    readonly kind: Exclude<Floor8EnemyKind, 'boss-f8'>
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
}

export const FLOOR8_CENTER_R1 = { x: 1024, y: 580 } as const
export const FLOOR8_CENTER_R2 = { x: 1024, y: 585 } as const

export const FLOOR8_ANCHORS: readonly { readonly x: number; readonly y: number }[] = [
  { x: 640, y: 455 },
  { x: 1408, y: 455 },
  { x: 1024, y: 800 },
] as const

export const FLOOR8_ROOMS: readonly Floor8RoomSpec[] = [
  {
    id: 26,
    label: '8층 고아 메모리 · 1/2 끊어진 힙 섬',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [
      { kind: 'zombie8', x: 700, y: 485, elite: false },
      { kind: 'zombie8', x: 1348, y: 485, elite: false },
      { kind: 'zombie8', x: 640, y: 665, elite: false },
      { kind: 'zombie8', x: 1408, y: 665, elite: false },
      { kind: 'zombie8', x: 1024, y: 465, elite: true },
      { kind: 'leak8', x: 920, y: 445, elite: false },
      { kind: 'leak8', x: 1128, y: 445, elite: false },
      { kind: 'leak8', x: 1024, y: 740, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 3,
        triggerTime: 7.0,
        spawns: [
          { kind: 'zombie8', x: 700, y: 640, elite: true },
          { kind: 'zombie8', x: 1348, y: 640, elite: true },
          { kind: 'zombie8', x: 840, y: 500, elite: false },
          { kind: 'zombie8', x: 1208, y: 500, elite: false },
          { kind: 'leak8', x: 760, y: 465, elite: false },
          { kind: 'leak8', x: 1288, y: 465, elite: false },
          { kind: 'tmpghost', x: 1024, y: 425, elite: false },
          { kind: 'tmpghost', x: 760, y: 730, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 12.5,
        spawns: [
          { kind: 'zombie8', x: 680, y: 480, elite: false },
          { kind: 'zombie8', x: 1024, y: 455, elite: true },
          { kind: 'zombie8', x: 1368, y: 480, elite: false },
          { kind: 'zombie8', x: 760, y: 740, elite: false },
          { kind: 'zombie8', x: 1288, y: 740, elite: false },
          { kind: 'leak8', x: 680, y: 620, elite: false },
          { kind: 'leak8', x: 1368, y: 620, elite: false },
          { kind: 'tmpghost', x: 1288, y: 440, elite: false },
        ],
      },
    ],
  },
  {
    id: 27,
    label: '8층 포인터 사슬 링 · 2/2 댕글링 포인터',
    arenaTex: 'arena-f8-r2',
    pillars: [],
    slowZones: [],
    initialSpawns: [
      { kind: 'boss-f8', x: 1024, y: 500, elite: true },
      { kind: 'zombie8', x: 720, y: 585, elite: false },
      { kind: 'zombie8', x: 1328, y: 585, elite: false },
      { kind: 'leak8', x: 1024, y: 660, elite: false },
    ],
    waves: [],
    bossRageSummons: [
      { kind: 'zombie8', x: 720, y: 625, elite: true },
      { kind: 'zombie8', x: 1328, y: 625, elite: true },
      { kind: 'leak8', x: 1024, y: 440, elite: false },
      { kind: 'tmpghost', x: 860, y: 470, elite: false },
    ],
  },
]

export function clampToFloor8Bounds(
  x: number,
  y: number,
  r: number,
  roomIndex: number
): { x: number; y: number } {
  if (roomIndex === 0) {
    return {
      x: Math.max(ARENA.minX + 55 + r * 0.4, Math.min(ARENA.maxX - 55 - r * 0.4, x)),
      y: Math.max(ARENA.minY + 35, Math.min(ARENA.maxY - 15, y)),
    }
  }
  const cx = FLOOR8_CENTER_R2.x
  const cy = FLOOR8_CENTER_R2.y
  const rx = 610 - r * 0.4
  const ry = 365 - r * 0.25
  const dx = x - cx
  const dy = y - cy
  const norm = Math.hypot(dx / rx, dy / ry)
  let nx = x
  let ny = y
  if (norm > 1) {
    nx = cx + dx / norm
    ny = cy + dy / norm
  }
  return {
    x: Math.max(ARENA.minX + r * 0.45, Math.min(ARENA.maxX - r * 0.45, nx)),
    y: Math.max(ARENA.minY - 8, Math.min(ARENA.maxY + 12, ny)),
  }
}
