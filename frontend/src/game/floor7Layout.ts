import { ARENA, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'

export type Floor7EnemyKind = 'slime' | 'slimeMini' | 'tmpghost' | 'boss-f7'

export interface Floor7WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly (Omit<WaveSpawnSpec, 'kind'> & { readonly kind: Exclude<Floor7EnemyKind, 'boss-f7'> })[]
}

export interface Floor7RoomSpec {
  readonly id: number
  readonly label: string
  readonly arenaTex: string
  readonly pillars: readonly { readonly x: number; readonly y: number }[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly initialSpawns: readonly {
    readonly kind: Floor7EnemyKind
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
  readonly waves: readonly Floor7WaveSpec[]
  readonly bossRageSummons?: readonly {
    readonly kind: Exclude<Floor7EnemyKind, 'boss-f7'>
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
}

export const FLOOR7_CENTER_R1 = { x: 1024, y: 580 } as const
export const FLOOR7_CENTER_R2 = { x: 1024, y: 575 } as const
export const FLOOR7_DRAIN_RADIUS = 108

export const FLOOR7_ROOMS: readonly Floor7RoomSpec[] = [
  {
    id: 24,
    label: '7층 휴지통 지옥 · 1/2 경사 투입구',
    arenaTex: 'arena-f7-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [
      { kind: 'slime', x: 760, y: 495, elite: false },
      { kind: 'slime', x: 1290, y: 495, elite: false },
      { kind: 'slime', x: 680, y: 650, elite: false },
      { kind: 'slime', x: 1368, y: 650, elite: false },
      { kind: 'slimeMini', x: 860, y: 540, elite: false },
      { kind: 'slimeMini', x: 1188, y: 540, elite: false },
      { kind: 'slimeMini', x: 960, y: 615, elite: false },
      { kind: 'slimeMini', x: 1088, y: 615, elite: false },
      { kind: 'tmpghost', x: 1024, y: 430, elite: false },
      { kind: 'tmpghost', x: 800, y: 410, elite: false },
      { kind: 'tmpghost', x: 1248, y: 410, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 3,
        triggerTime: 7.0,
        spawns: [
          { kind: 'slime', x: 720, y: 635, elite: true },
          { kind: 'slime', x: 1320, y: 635, elite: true },
          { kind: 'tmpghost', x: 860, y: 435, elite: false },
          { kind: 'tmpghost', x: 1188, y: 435, elite: false },
          { kind: 'slimeMini', x: 780, y: 500, elite: false },
          { kind: 'slimeMini', x: 940, y: 500, elite: false },
          { kind: 'slimeMini', x: 1108, y: 500, elite: false },
          { kind: 'slimeMini', x: 1268, y: 500, elite: false },
          { kind: 'slime', x: 1024, y: 740, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 12.5,
        spawns: [
          { kind: 'slime', x: 680, y: 490, elite: false },
          { kind: 'slime', x: 1024, y: 460, elite: true },
          { kind: 'slime', x: 1368, y: 490, elite: false },
          { kind: 'slime', x: 760, y: 740, elite: false },
          { kind: 'slime', x: 1288, y: 740, elite: false },
          { kind: 'tmpghost', x: 680, y: 640, elite: false },
          { kind: 'tmpghost', x: 1368, y: 640, elite: false },
          { kind: 'slimeMini', x: 920, y: 720, elite: false },
          { kind: 'slimeMini', x: 1128, y: 720, elite: false },
        ],
      },
    ],
  },
  {
    id: 25,
    label: '7층 배수구 소용돌이 · 2/2 가비지 집행관',
    arenaTex: 'arena-f7-r2',
    pillars: [],
    slowZones: [],
    initialSpawns: [
      { kind: 'boss-f7', x: 1024, y: 445, elite: true },
      { kind: 'slime', x: 740, y: 560, elite: false },
      { kind: 'slime', x: 1308, y: 560, elite: false },
      { kind: 'tmpghost', x: 860, y: 460, elite: false },
    ],
    waves: [],
    bossRageSummons: [
      { kind: 'slime', x: 720, y: 610, elite: true },
      { kind: 'slime', x: 1328, y: 610, elite: false },
      { kind: 'tmpghost', x: 1320, y: 500, elite: false },
      { kind: 'tmpghost', x: 720, y: 500, elite: false },
    ],
  },
]

export function clampToFloor7Bounds(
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
  const cx = FLOOR7_CENTER_R2.x
  const cy = FLOOR7_CENTER_R2.y
  const rx = 590 - r * 0.4
  const ry = 370 - r * 0.25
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

export function computeVortexPullVector(
  px: number,
  py: number,
  cx: number,
  cy: number,
  strength: number,
  maxRadius: number
): { vx: number; vy: number; dist: number } {
  const dx = cx - px
  const dy = cy - py
  const dist = Math.hypot(dx, dy)
  if (dist < 4 || dist > maxRadius) {
    return { vx: 0, vy: 0, dist }
  }
  const factor = 0.45 + 0.55 * (1 - dist / maxRadius)
  const spd = strength * factor
  return {
    vx: (dx / dist) * spd,
    vy: (dy / dist) * spd,
    dist,
  }
}
