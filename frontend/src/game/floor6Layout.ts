import { ARENA, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'

export type Floor6EnemyKind = 'cheonnyeo' | 'geumgang' | 'midboss-f6' | 'boss-f6'

export interface Floor6WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly (Omit<WaveSpawnSpec, 'kind'> & { readonly kind: Exclude<Floor6EnemyKind, 'boss-f6' | 'midboss-f6'> | 'todo' | 'bat' })[]
}

export interface Floor6RoomSpec {
  readonly id: number
  readonly label: string
  readonly arenaTex: string
  readonly pillars: readonly { readonly x: number; readonly y: number }[]
  readonly braziers: readonly { readonly x: number; readonly y: number }[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly initialSpawns: readonly {
    readonly kind: Floor6EnemyKind
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
  readonly waves: readonly Floor6WaveSpec[]
  readonly bossPhase2Summons?: readonly {
    readonly kind: Exclude<Floor6EnemyKind, 'boss-f6' | 'midboss-f6'>
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
}

export const FLOOR6_CENTER = { x: 1024, y: 600 } as const
export const FLOOR6_SEAL_RADIUS = 295

export const FLOOR6_BRAZIERS = [
  { x: 430, y: 365 },
  { x: 1618, y: 365 },
  { x: 430, y: 845 },
  { x: 1618, y: 845 },
] as const

export const FLOOR6_PILLARS = [
  { x: 690, y: 465 },
  { x: 1358, y: 465 },
  { x: 690, y: 765 },
  { x: 1358, y: 765 },
] as const

export const FLOOR6_ROOMS: readonly Floor6RoomSpec[] = [
  {
    id: 21,
    label: '6층 가짜 극락 · 1/3 극락 회랑',
    arenaTex: 'arena-f6',
    pillars: FLOOR6_PILLARS,
    braziers: FLOOR6_BRAZIERS,
    slowZones: [],
    initialSpawns: [
      { kind: 'cheonnyeo', x: 700, y: 440, elite: false },
      { kind: 'cheonnyeo', x: 1348, y: 440, elite: false },
      { kind: 'cheonnyeo', x: 640, y: 690, elite: false },
      { kind: 'cheonnyeo', x: 1408, y: 690, elite: false },
      { kind: 'geumgang', x: 1024, y: 500, elite: true },
    ],
    waves: [
      {
        triggerEnemies: 2,
        triggerTime: 8.5,
        spawns: [
          { kind: 'cheonnyeo', x: 640, y: 660, elite: false },
          { kind: 'cheonnyeo', x: 1408, y: 660, elite: false },
          { kind: 'geumgang', x: 820, y: 460, elite: false },
          { kind: 'geumgang', x: 1228, y: 460, elite: false },
          { kind: 'todo', x: 960, y: 430, elite: false },
          { kind: 'todo', x: 1088, y: 430, elite: false },
          { kind: 'bat', x: 680, y: 560, elite: false },
        ],
      },
      {
        triggerEnemies: 2,
        triggerTime: 14.0,
        spawns: [
          { kind: 'cheonnyeo', x: 700, y: 430, elite: false },
          { kind: 'cheonnyeo', x: 1024, y: 410, elite: false },
          { kind: 'cheonnyeo', x: 1348, y: 430, elite: false },
          { kind: 'geumgang', x: 720, y: 740, elite: false },
          { kind: 'geumgang', x: 1328, y: 740, elite: false },
          { kind: 'todo', x: 640, y: 620, elite: false },
          { kind: 'todo', x: 1408, y: 620, elite: false },
          { kind: 'bat', x: 1368, y: 560, elite: false },
        ],
      },
    ],
  },
  {
    id: 22,
    label: '6층 붉은 문턱 · 2/3 붉은 연꽃 사자 (중간보스)',
    arenaTex: 'arena-f6',
    pillars: FLOOR6_PILLARS,
    braziers: FLOOR6_BRAZIERS,
    slowZones: [],
    initialSpawns: [
      { kind: 'midboss-f6', x: 1024, y: 500, elite: true },
    ],
    waves: [],
  },
  {
    id: 23,
    label: '6층 염라전 · 3/3 염라대왕',
    arenaTex: 'arena-f6',
    pillars: FLOOR6_PILLARS,
    braziers: FLOOR6_BRAZIERS,
    slowZones: [],
    initialSpawns: [
      { kind: 'boss-f6', x: 1024, y: 485, elite: true },
      { kind: 'cheonnyeo', x: 665, y: 580, elite: false },
      { kind: 'geumgang', x: 1383, y: 580, elite: false },
    ],
    waves: [],
    bossPhase2Summons: [
      { kind: 'cheonnyeo', x: 660, y: 465, elite: false },
      { kind: 'geumgang', x: 1388, y: 675, elite: false },
    ],
  },
]

export function clampToFloor6Bounds(x: number, y: number, r: number): { x: number; y: number } {
  const nx = Math.max(ARENA.minX - 95 + r * 0.45, Math.min(ARENA.maxX + 95 - r * 0.45, x))
  const ny = Math.max(ARENA.minY - 45, Math.min(ARENA.maxY + 45, y))
  return { x: nx, y: ny }
}

/**
 * Computes how far a ray from (ox, oy) at `angle` travels before hitting any pillar circle.
 * Gives deterministic, honest cover directly behind Floor 6 golden pillars.
 */
export function computeClippedBeamLength(
  ox: number,
  oy: number,
  angle: number,
  maxLen: number,
  pillars: readonly { readonly x: number; readonly y: number; readonly r?: number }[],
  defaultPillarRadius = 46
): number {
  const dx = Math.cos(angle)
  const dy = Math.sin(angle)
  let best = maxLen
  for (let i = 0; i < pillars.length; i++) {
    const p = pillars[i]
    const pr = p.r ?? defaultPillarRadius
    const fx = p.x - ox
    const fy = p.y - oy
    const proj = fx * dx + fy * dy
    if (proj <= 0 || proj >= best) continue
    const perpSq = fx * fx + fy * fy - proj * proj
    const rSq = pr * pr
    if (perpSq <= rSq) {
      const hitDist = proj - Math.sqrt(Math.max(0, rSq - perpSq))
      if (hitDist > 8 && hitDist < best) {
        best = hitDist
      }
    }
  }
  return best
}
