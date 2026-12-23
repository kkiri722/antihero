import { ARENA, BOSS_SPAWN, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'
import type { AxisBreakdown } from './types.ts'

export type Floor4Shape = 'rect' | 'octagon' | 'circle'
export type Floor4EnemyKind = 'jiangshi' | 'butterfly' | 'parrot' | 'midboss-f4' | 'boss-f4'

export interface MirrorPillarSpec {
  readonly x: number
  readonly y: number
  readonly orbiting?: boolean
}

export interface MirrorWallSpec {
  readonly id: string
  readonly x: number
  readonly y1: number
  readonly y2: number
  readonly halfWidth: number
}

export interface Floor4WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly (
    | {
        readonly kind: 'jiangshi' | 'butterfly' | 'parrot'
        readonly x: number
        readonly y: number
        readonly elite: boolean
      }
    | WaveSpawnSpec
  )[]
}

export interface Floor4RoomSpec {
  readonly room: number
  readonly floor: 4
  readonly label: string
  readonly shape: Floor4Shape
  readonly arenaTex: 'arena-f4-r1' | 'arena-f4-r2' | 'arena-f4-r3'
  readonly pillars: readonly MirrorPillarSpec[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly mirrorWalls: readonly MirrorWallSpec[]
  readonly initialSpawns: readonly {
    readonly kind: Floor4EnemyKind
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
  readonly waves: readonly Floor4WaveSpec[]
}

export const FLOOR4_CENTER = { x: 1024, y: 615 } as const

export const FLOOR4_ROOMS: readonly Floor4RoomSpec[] = [
  {
    room: 13,
    floor: 4,
    label: '4층 거울지옥 · 1/4 쌍둥이 회랑',
    shape: 'rect',
    arenaTex: 'arena-f4-r1',
    pillars: [
      { x: 620, y: 610 },
      { x: 1428, y: 610 },
    ],
    slowZones: [],
    mirrorWalls: [{ id: 'f4-r1-center-wall', x: 1024, y1: 430, y2: 790, halfWidth: 26 }],
    initialSpawns: [
      { kind: 'jiangshi', x: 520, y: 480, elite: false },
      { kind: 'jiangshi', x: 520, y: 740, elite: false },
      { kind: 'jiangshi', x: 1528, y: 480, elite: false },
      { kind: 'jiangshi', x: 1528, y: 740, elite: false },
      { kind: 'jiangshi', x: 740, y: 440, elite: false },
      { kind: 'jiangshi', x: 1310, y: 440, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 2,
        triggerTime: 7.0,
        spawns: [
          { kind: 'jiangshi', x: 500, y: 610, elite: true },
          { kind: 'jiangshi', x: 1548, y: 610, elite: true },
          { kind: 'butterfly', x: 760, y: 440, elite: false },
          { kind: 'butterfly', x: 1288, y: 440, elite: false },
          { kind: 'todo', x: 640, y: 455, elite: false },
          { kind: 'todo', x: 1408, y: 455, elite: false },
          { kind: 'bat', x: 860, y: 425, elite: false },
        ],
      },
      {
        triggerEnemies: 3,
        triggerTime: 12.5,
        spawns: [
          { kind: 'jiangshi', x: 520, y: 490, elite: false },
          { kind: 'jiangshi', x: 520, y: 720, elite: false },
          { kind: 'jiangshi', x: 1528, y: 490, elite: false },
          { kind: 'jiangshi', x: 1528, y: 720, elite: false },
          { kind: 'butterfly', x: 760, y: 760, elite: false },
          { kind: 'butterfly', x: 1288, y: 760, elite: false },
          { kind: 'todo', x: 1024, y: 420, elite: false },
          { kind: 'bat', x: 1190, y: 425, elite: false },
        ],
      },
    ],
  },
  {
    room: 14,
    floor: 4,
    label: '4층 거울지옥 · 2/4 팔각 거울방',
    shape: 'octagon',
    arenaTex: 'arena-f4-r2',
    pillars: [
      { x: 640, y: 495 },
      { x: 1408, y: 495 },
      { x: 640, y: 795 },
      { x: 1408, y: 795 },
    ],
    slowZones: [],
    mirrorWalls: [],
    initialSpawns: [
      { kind: 'butterfly', x: 520, y: 540, elite: false },
      { kind: 'butterfly', x: 1528, y: 540, elite: false },
      { kind: 'parrot', x: 1024, y: 440, elite: false },
      { kind: 'jiangshi', x: 760, y: 760, elite: false },
      { kind: 'jiangshi', x: 1288, y: 760, elite: false },
      { kind: 'jiangshi', x: 760, y: 440, elite: false },
      { kind: 'jiangshi', x: 1288, y: 440, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 2,
        triggerTime: 7.5,
        spawns: [
          { kind: 'parrot', x: 1024, y: 430, elite: true },
          { kind: 'butterfly', x: 480, y: 660, elite: false },
          { kind: 'butterfly', x: 1568, y: 660, elite: false },
          { kind: 'jiangshi', x: 760, y: 440, elite: false },
          { kind: 'jiangshi', x: 1288, y: 440, elite: false },
          { kind: 'todo', x: 960, y: 450, elite: false },
          { kind: 'todo', x: 1088, y: 450, elite: false },
          { kind: 'bat', x: 560, y: 615, elite: false },
        ],
      },
      {
        triggerEnemies: 3,
        triggerTime: 13.0,
        spawns: [
          { kind: 'jiangshi', x: 520, y: 540, elite: false },
          { kind: 'jiangshi', x: 1528, y: 540, elite: false },
          { kind: 'jiangshi', x: 520, y: 740, elite: false },
          { kind: 'jiangshi', x: 1528, y: 740, elite: false },
          { kind: 'butterfly', x: 1024, y: 430, elite: false },
          { kind: 'butterfly', x: 1024, y: 780, elite: false },
          { kind: 'todo', x: 1024, y: 615, elite: false },
          { kind: 'bat', x: 1488, y: 615, elite: false },
        ],
      },
    ],
  },
  {
    room: 15,
    floor: 4,
    label: '4층 거울지옥 · 3/4 만화경 호법 (중간보스)',
    shape: 'octagon',
    arenaTex: 'arena-f4-r2',
    pillars: [
      { x: 640, y: 540 },
      { x: 1408, y: 540 },
    ],
    slowZones: [],
    mirrorWalls: [],
    initialSpawns: [{ kind: 'midboss-f4', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true }],
    waves: [],
  },
  {
    room: 16,
    floor: 4,
    label: '4층 거울지옥 · 4/4 투영판관 보스',
    shape: 'circle',
    arenaTex: 'arena-f4-r3',
    pillars: Array.from({ length: 6 }, (_, i) => {
      const ang = (Math.PI * 2 * i) / 6
      return {
        x: Math.round(FLOOR4_CENTER.x + Math.cos(ang) * 370),
        y: Math.round(FLOOR4_CENTER.y + Math.sin(ang) * 240),
        orbiting: true,
      }
    }),
    slowZones: [],
    mirrorWalls: [],
    initialSpawns: [{ kind: 'boss-f4', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true }],
    waves: [],
  },
]

export function clampToFloor4Bounds(
  x: number,
  y: number,
  shape: Floor4Shape,
  r: number
): { x: number; y: number } {
  const minX = ARENA.minX + r * 0.4
  const maxX = ARENA.maxX - r * 0.4
  const minY = ARENA.minY
  const maxY = ARENA.maxY

  let nx = Math.max(minX, Math.min(maxX, x))
  let ny = Math.max(minY, Math.min(maxY, y))

  if (shape === 'octagon') {
    const dx = nx - FLOOR4_CENTER.x
    const dy = ny - FLOOR4_CENTER.y
    const rx = 780
    const ry = 370
    const sum = Math.abs(dx) / rx + Math.abs(dy) / ry
    if (sum > 1.48) {
      const scale = 1.48 / sum
      nx = FLOOR4_CENTER.x + dx * scale
      ny = FLOOR4_CENTER.y + dy * scale
    }
  } else if (shape === 'circle') {
    const rx = Math.max(120, 690 - r)
    const ry = Math.max(120, 345 - r)
    const dx = nx - FLOOR4_CENTER.x
    const dy = ny - FLOOR4_CENTER.y
    const d = Math.hypot(dx / rx, dy / ry)
    if (d > 1) {
      nx = FLOOR4_CENTER.x + dx / d
      ny = FLOOR4_CENTER.y + dy / d
    }
  }

  return { x: nx, y: ny }
}

export function reflectVelocityAcrossNormal(
  vx: number,
  vy: number,
  nx: number,
  ny: number
): { vx: number; vy: number } {
  const nLen = Math.hypot(nx, ny) || 1
  const ux = nx / nLen
  const uy = ny / nLen
  const dot = vx * ux + vy * uy
  return {
    vx: vx - 2 * dot * ux,
    vy: vy - 2 * dot * uy,
  }
}

export function computeRepoUniqueness(axes: AxisBreakdown): number {
  const dev =
    Math.abs(axes.frontend - 25) +
    Math.abs(axes.backend - 25) +
    Math.abs(axes.data - 25) +
    Math.abs(axes.system - 25)
  return Math.min(1, Math.max(0, dev / 150))
}

export function computeMirrorShieldHp(baseHp: number, uniqueness: number): number {
  const clamped = Math.min(1, Math.max(0, uniqueness))
  return Math.round(baseHp * (1.0 - clamped * 0.45))
}
