import { ARENA, BOSS_SPAWN, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'

export type Floor5Shape = 'corridor' | 'panopticon' | 'stealth' | 'diamond'
export type Floor5EnemyKind = 'shadow' | 'jailer' | 'echo' | 'midboss-f5' | 'boss-f5'

export interface WallLanternSpec {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly radius: number
  readonly initialLit: boolean
}

export interface IronGateSpec {
  readonly id: string
  readonly x: number
  readonly y: number
  readonly halfW: number
  readonly halfH: number
  readonly periodSec: number
  readonly closedSec: number
  readonly phaseOffset: number
  readonly dealsDamage: boolean
}

export interface Floor5WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly (Omit<WaveSpawnSpec, 'kind'> & { readonly kind: Exclude<Floor5EnemyKind, 'boss-f5' | 'midboss-f5'> | 'todo' | 'bat' })[]
}

export interface Floor5RoomSpec {
  readonly id: number
  readonly label: string
  readonly arenaTex: string
  readonly shape: Floor5Shape
  readonly pillars: readonly { readonly x: number; readonly y: number }[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly wallLanterns: readonly WallLanternSpec[]
  readonly ironGates: readonly IronGateSpec[]
  readonly cageSpots: readonly { readonly x: number; readonly y: number }[]
  readonly initialSpawns: readonly {
    readonly kind: Floor5EnemyKind
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
  readonly waves: readonly Floor5WaveSpec[]
  readonly bossPhase2Summons?: readonly {
    readonly kind: Exclude<Floor5EnemyKind, 'boss-f5' | 'midboss-f5'>
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
  readonly bossPhase3Summons?: readonly {
    readonly kind: Exclude<Floor5EnemyKind, 'boss-f5' | 'midboss-f5'>
    readonly x: number
    readonly y: number
    readonly elite: boolean
  }[]
}

export const FLOOR5_CENTER = { x: 1024, y: 615 } as const
export const PANOPTICON_TOWER = { x: 1024, y: 505, rx: 195, ry: 145 } as const
export const DIAMOND_BOUNDS = { cx: 1024, cy: 615, rx: 760, ry: 355 } as const

export interface RectWall {
  readonly x1: number
  readonly y1: number
  readonly x2: number
  readonly y2: number
}

/** Solid stone walls separating the 4 side cells in Room 13 (matches floor5-room1.webp). */
export const CORRIDOR_WALLS: readonly RectWall[] = [
  { x1: 275, y1: 535, x2: 750, y2: 605 },   // left horizontal divider
  { x1: 1298, y1: 535, x2: 1773, y2: 605 }, // right horizontal divider
  { x1: 685, y1: 470, x2: 755, y2: 685 },   // left T-pillar
  { x1: 1293, y1: 470, x2: 1363, y2: 685 }, // right T-pillar
  { x1: 725, y1: 336, x2: 790, y2: 375 },   // top-left doorway stub
  { x1: 1258, y1: 336, x2: 1323, y2: 375 }, // top-right doorway stub
]

/** Solid stone maze walls for Room 19 stealth escape (matches 53map.jpeg / floor5-room3-maze.webp). */
export const STEALTH_MAZE_WALLS: readonly RectWall[] = [
  // Top gate U-brackets (flanking ornate top exit alcove)
  { x1: 710, y1: 160, x2: 755, y2: 495 },
  { x1: 710, y1: 410, x2: 925, y2: 495 },
  { x1: 1295, y1: 160, x2: 1340, y2: 495 },
  { x1: 1125, y1: 410, x2: 1340, y2: 495 },
  // Upper-left & upper-right T-blocks (above left/right drain seal rooms)
  { x1: 120, y1: 380, x2: 475, y2: 440 },
  { x1: 415, y1: 280, x2: 480, y2: 525 },
  { x1: 1575, y1: 380, x2: 1930, y2: 440 },
  { x1: 1568, y1: 280, x2: 1633, y2: 525 },
  // Lower-left & lower-right T-blocks (below left/right drain seal rooms)
  { x1: 120, y1: 660, x2: 475, y2: 720 },
  { x1: 415, y1: 655, x2: 480, y2: 885 },
  { x1: 1575, y1: 660, x2: 1930, y2: 720 },
  { x1: 1568, y1: 655, x2: 1633, y2: 885 },
  // Bottom-center left & right L-blocks (framing start stairs at x=1024, y=915)
  { x1: 695, y1: 670, x2: 915, y2: 748 },
  { x1: 695, y1: 670, x2: 748, y2: 980 },
  { x1: 1135, y1: 670, x2: 1355, y2: 748 },
  { x1: 1302, y1: 670, x2: 1355, y2: 980 },
]

export const FLOOR5_ROOMS: readonly Floor5RoomSpec[] = [
  {
    id: 17,
    label: '5층 독방지옥 · 1/4 독방 복도',
    arenaTex: 'arena-f5-r1',
    shape: 'corridor',
    pillars: [],
    slowZones: [],
    wallLanterns: [
      { id: 'f5r1-bl', x: 470, y: 760, radius: 225, initialLit: true },
      { id: 'f5r1-br', x: 1578, y: 760, radius: 225, initialLit: false },
      { id: 'f5r1-tl', x: 520, y: 425, radius: 225, initialLit: false },
      { id: 'f5r1-tr', x: 1528, y: 425, radius: 225, initialLit: false },
    ],
    ironGates: [
      { id: 'f5r1-gl', x: 745, y: 425, halfW: 36, halfH: 48, periodSec: 8.5, closedSec: 2.2, phaseOffset: 0, dealsDamage: false },
      { id: 'f5r1-gr', x: 1303, y: 425, halfW: 36, halfH: 48, periodSec: 8.5, closedSec: 2.2, phaseOffset: 4.25, dealsDamage: false },
    ],
    cageSpots: [],
    initialSpawns: [
      { kind: 'shadow', x: 620, y: 495, elite: false },
      { kind: 'shadow', x: 1428, y: 495, elite: false },
      { kind: 'shadow', x: 1024, y: 470, elite: false },
      { kind: 'shadow', x: 780, y: 690, elite: false },
      { kind: 'shadow', x: 1268, y: 690, elite: false },
      { kind: 'shadow', x: 1024, y: 580, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 3,
        triggerTime: 7.5,
        spawns: [
          { kind: 'jailer', x: 1024, y: 520, elite: false },
          { kind: 'shadow', x: 580, y: 690, elite: false },
          { kind: 'shadow', x: 1468, y: 690, elite: false },
          { kind: 'echo', x: 1024, y: 420, elite: false },
          { kind: 'shadow', x: 820, y: 455, elite: false },
          { kind: 'shadow', x: 1228, y: 455, elite: false },
          { kind: 'todo', x: 960, y: 440, elite: false },
          { kind: 'todo', x: 1088, y: 440, elite: false },
          { kind: 'bat', x: 1024, y: 720, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 13.0,
        spawns: [
          { kind: 'jailer', x: 860, y: 520, elite: true },
          { kind: 'shadow', x: 600, y: 500, elite: false },
          { kind: 'shadow', x: 1448, y: 500, elite: false },
          { kind: 'shadow', x: 600, y: 740, elite: false },
          { kind: 'shadow', x: 1448, y: 740, elite: false },
          { kind: 'echo', x: 780, y: 430, elite: false },
          { kind: 'echo', x: 1268, y: 430, elite: false },
          { kind: 'todo', x: 1024, y: 460, elite: false },
          { kind: 'bat', x: 820, y: 740, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 19.5,
        spawns: [
          { kind: 'jailer', x: 1188, y: 540, elite: false },
          { kind: 'shadow', x: 640, y: 495, elite: false },
          { kind: 'shadow', x: 1408, y: 495, elite: false },
          { kind: 'shadow', x: 780, y: 720, elite: false },
          { kind: 'shadow', x: 1268, y: 720, elite: false },
          { kind: 'echo', x: 1024, y: 440, elite: false },
        ],
      },
    ],
  },
  {
    id: 18,
    label: '5층 독방지옥 · 2/4 파놉티콘 감시탑',
    arenaTex: 'arena-f5-r2',
    shape: 'panopticon',
    pillars: [],
    slowZones: [],
    wallLanterns: [
      { id: 'f5r2-w', x: 525, y: 615, radius: 210, initialLit: true },
      { id: 'f5r2-e', x: 1523, y: 615, radius: 210, initialLit: false },
      { id: 'f5r2-nw', x: 730, y: 390, radius: 195, initialLit: false },
      { id: 'f5r2-ne', x: 1318, y: 390, radius: 195, initialLit: false },
    ],
    ironGates: [
      { id: 'f5r2-gl', x: 590, y: 585, halfW: 52, halfH: 36, periodSec: 7.0, closedSec: 2.8, phaseOffset: 0, dealsDamage: true },
      { id: 'f5r2-gr', x: 1458, y: 585, halfW: 52, halfH: 36, periodSec: 7.0, closedSec: 2.8, phaseOffset: 3.5, dealsDamage: true },
    ],
    cageSpots: [
      { x: 645, y: 740 },
      { x: 1403, y: 740 },
    ],
    initialSpawns: [
      { kind: 'shadow', x: 640, y: 470, elite: false },
      { kind: 'shadow', x: 1408, y: 470, elite: false },
      { kind: 'jailer', x: 1350, y: 675, elite: true },
      { kind: 'shadow', x: 700, y: 675, elite: false },
      { kind: 'shadow', x: 1024, y: 790, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 2,
        triggerTime: 8.0,
        spawns: [
          { kind: 'echo', x: 630, y: 680, elite: false },
          { kind: 'echo', x: 1418, y: 680, elite: false },
          { kind: 'shadow', x: 1024, y: 790, elite: false },
          { kind: 'shadow', x: 650, y: 480, elite: false },
          { kind: 'shadow', x: 1398, y: 480, elite: false },
          { kind: 'todo', x: 760, y: 760, elite: false },
          { kind: 'todo', x: 1288, y: 760, elite: false },
          { kind: 'bat', x: 700, y: 440, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 13.5,
        spawns: [
          { kind: 'shadow', x: 640, y: 520, elite: false },
          { kind: 'shadow', x: 1408, y: 520, elite: false },
          { kind: 'shadow', x: 720, y: 740, elite: false },
          { kind: 'shadow', x: 1328, y: 740, elite: false },
          { kind: 'echo', x: 840, y: 430, elite: false },
          { kind: 'echo', x: 1208, y: 430, elite: false },
          { kind: 'todo', x: 1024, y: 780, elite: false },
          { kind: 'bat', x: 1348, y: 440, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 20.0,
        spawns: [
          { kind: 'jailer', x: 700, y: 675, elite: true },
          { kind: 'shadow', x: 660, y: 480, elite: false },
          { kind: 'shadow', x: 1388, y: 480, elite: false },
          { kind: 'shadow', x: 1024, y: 780, elite: false },
          { kind: 'echo', x: 1348, y: 690, elite: false },
          { kind: 'echo', x: 720, y: 540, elite: false },
        ],
      },
    ],
  },
  {
    id: 19,
    label: '5층 독방지옥 · 3/4 감옥 미로 (잠입!)',
    arenaTex: 'arena-f5-maze',
    shape: 'stealth',
    pillars: [],
    slowZones: [],
    wallLanterns: [],
    ironGates: [],
    cageSpots: [],
    initialSpawns: [
      { kind: 'midboss-f5', x: 595, y: 360, elite: true },
      { kind: 'midboss-f5', x: 1453, y: 790, elite: true },
      { kind: 'midboss-f5', x: 1024, y: 590, elite: true },
    ],
    waves: [],
  },
  {
    id: 20,
    label: '5층 독방지옥 · 4/4 고독판관 보스',
    arenaTex: 'arena-f5-r3',
    shape: 'diamond',
    pillars: [
      { x: 760, y: 520 },
      { x: 1288, y: 520 },
      { x: 760, y: 725 },
      { x: 1288, y: 725 },
    ],
    slowZones: [],
    wallLanterns: [
      { id: 'f5r3-nw', x: 670, y: 475, radius: 220, initialLit: true },
      { id: 'f5r3-ne', x: 1378, y: 475, radius: 220, initialLit: true },
      { id: 'f5r3-sw', x: 670, y: 760, radius: 220, initialLit: true },
      { id: 'f5r3-se', x: 1378, y: 760, radius: 220, initialLit: true },
    ],
    ironGates: [],
    cageSpots: [
      { x: 820, y: 530 },
      { x: 1228, y: 530 },
      { x: 820, y: 700 },
      { x: 1228, y: 700 },
    ],
    initialSpawns: [
      { kind: 'boss-f5', x: BOSS_SPAWN.x, y: 520, elite: true },
      { kind: 'shadow', x: 720, y: 615, elite: false },
      { kind: 'shadow', x: 1328, y: 615, elite: false },
    ],
    waves: [],
    bossPhase2Summons: [
      { kind: 'shadow', x: 690, y: 580, elite: false },
      { kind: 'shadow', x: 1358, y: 580, elite: false },
    ],
    bossPhase3Summons: [
      { kind: 'shadow', x: 680, y: 590, elite: false },
      { kind: 'shadow', x: 1368, y: 590, elite: false },
      { kind: 'echo', x: 1024, y: 420, elite: false },
    ],
  },
]

export function clampToFloor5Bounds(
  x: number,
  y: number,
  shape: Floor5Shape,
  r: number,
  compressionFactor = 0
): { x: number; y: number } {
  if (shape === 'panopticon') {
    const cx = 1024
    const cy = 605
    const outerRx = 690 - r * 0.4
    const outerRy = 320 - r * 0.35
    let nx = x
    let ny = y
    const odx = (nx - cx) / outerRx
    const ody = (ny - cy) / outerRy
    const od = Math.hypot(odx, ody)
    if (od > 1) {
      nx = cx + (odx / od) * outerRx
      ny = cy + (ody / od) * outerRy
    }

    const innerRx = PANOPTICON_TOWER.rx + r * 0.7
    const innerRy = PANOPTICON_TOWER.ry + r * 0.6
    const idx = (nx - PANOPTICON_TOWER.x) / innerRx
    const idy = (ny - PANOPTICON_TOWER.y) / innerRy
    const id = Math.hypot(idx, idy)
    if (id < 1) {
      const safeId = id || 1
      nx = PANOPTICON_TOWER.x + (idx / safeId) * innerRx
      ny = PANOPTICON_TOWER.y + (idy / safeId) * innerRy
    }
    return { x: nx, y: ny }
  }

  if (shape === 'diamond') {
    const comp = Math.max(0, Math.min(0.42, compressionFactor))
    const rx = DIAMOND_BOUNDS.rx * (1 - comp) - r * 0.5
    const ry = DIAMOND_BOUNDS.ry * (1 - comp) - r * 0.4
    const dx = x - DIAMOND_BOUNDS.cx
    const dy = y - DIAMOND_BOUNDS.cy
    const manhattan = Math.abs(dx) / rx + Math.abs(dy) / ry
    if (manhattan > 1) {
      const s = 1 / manhattan
      return {
        x: DIAMOND_BOUNDS.cx + dx * s,
        y: DIAMOND_BOUNDS.cy + dy * s,
      }
    }
    return { x, y }
  }

  if (shape === 'stealth') {
    let nx = Math.max(200 + r * 0.4, Math.min(1848 - r * 0.4, x))
    let ny = Math.max(280, Math.min(955, y))
    const padX = r * 0.62
    const padY = r * 0.52
    for (const w of STEALTH_MAZE_WALLS) {
      const minX = w.x1 - padX
      const maxX = w.x2 + padX
      const minY = w.y1 - padY
      const maxY = w.y2 + padY
      if (nx > minX && nx < maxX && ny > minY && ny < maxY) {
        const dl = nx - minX
        const dr = maxX - nx
        const dt = ny - minY
        const db = maxY - ny
        const m = Math.min(dl, dr, dt, db)
        if (m === dl) nx = minX
        else if (m === dr) nx = maxX
        else if (m === dt) ny = minY
        else ny = maxY
      }
    }
    return { x: nx, y: ny }
  }

  // corridor (rect bounds matching T-corridor arena + solid stone cell walls)
  let nx = Math.max(ARENA.minX + r * 0.4, Math.min(ARENA.maxX - r * 0.4, x))
  let ny = Math.max(ARENA.minY, Math.min(ARENA.maxY, y))
  const padX = r * 0.65
  const padY = r * 0.55
  for (const w of CORRIDOR_WALLS) {
    const minX = w.x1 - padX
    const maxX = w.x2 + padX
    const minY = w.y1 - padY
    const maxY = w.y2 + padY
    if (nx > minX && nx < maxX && ny > minY && ny < maxY) {
      const dl = nx - minX
      const dr = maxX - nx
      const dt = ny - minY
      const db = maxY - ny
      const m = Math.min(dl, dr, dt, db)
      if (m === dl) nx = minX
      else if (m === dr) nx = maxX
      else if (m === dt) ny = minY
      else ny = maxY
    }
  }
  return { x: nx, y: ny }
}

export function isPointIlluminated(
  x: number,
  y: number,
  lights: readonly { readonly x: number; readonly y: number; readonly radius: number }[]
): boolean {
  for (let i = 0; i < lights.length; i++) {
    const l = lights[i]
    if (Math.hypot(x - l.x, y - l.y) <= l.radius) return true
  }
  return false
}
