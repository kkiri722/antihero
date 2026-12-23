import { BOSS_SPAWN, type Point2D, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'

export type Floor2EnemyKind = 'todo' | 'bat' | 'chain' | 'wisp' | 'midboss-f2' | 'boss-f2'

export interface CollapseTileSpec {
  readonly x: number
  readonly y: number
  readonly size: number
}

export interface WarpPairSpec {
  readonly id: string
  readonly color: number
  readonly ax: number
  readonly ay: number
  readonly bx: number
  readonly by: number
  readonly radius: number
}

export interface Floor2WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly { readonly kind: 'todo' | 'bat' | 'chain' | 'wisp'; readonly x: number; readonly y: number; readonly elite: boolean }[]
}

export interface Floor2RoomSpec {
  readonly room: number
  readonly floor: 2
  readonly label: string
  readonly pillars: readonly Point2D[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly collapseTiles: readonly CollapseTileSpec[]
  readonly warpPairs: readonly WarpPairSpec[]
  readonly initialSpawns: readonly { readonly kind: Floor2EnemyKind; readonly x: number; readonly y: number; readonly elite: boolean }[]
  readonly waves: readonly Floor2WaveSpec[]
  readonly bossPhase1Summons?: readonly ({ readonly kind: 'todo' | 'bat' | 'chain' | 'wisp'; readonly x: number; readonly y: number; readonly elite: boolean } | WaveSpawnSpec)[]
  readonly bossPhase2Summons?: readonly ({ readonly kind: 'todo' | 'bat' | 'chain' | 'wisp'; readonly x: number; readonly y: number; readonly elite: boolean } | WaveSpawnSpec)[]
}

export const FLOOR2_ROOMS: readonly Floor2RoomSpec[] = [
  {
    room: 5,
    floor: 2,
    label: '2층 404 무간지옥 · 1/4 단절의 초입',
    // 불규칙 3말뚝 배치(끊어진 질서): 중앙 십자 동선과 스폰 지점을 비운 채 좌우 양측에 무너지는 발판과 워프 쌍을 안전하게 소개한다.
    pillars: [
      { x: 650, y: 540 },
      { x: 1380, y: 500 },
      { x: 1410, y: 840 },
    ],
    slowZones: [],
    collapseTiles: [
      { x: 760, y: 740, size: 112 },
      { x: 876, y: 740, size: 112 },
      { x: 1200, y: 600, size: 112 },
      { x: 1316, y: 600, size: 112 },
    ],
    warpPairs: [
      {
        id: 'f2-r1-pair',
        color: 0x38bdf8,
        ax: 440,
        ay: 700,
        bx: 1600,
        by: 560,
        radius: 56,
      },
    ],
    initialSpawns: [
      { kind: 'chain', x: 520, y: 470, elite: false },
      { kind: 'chain', x: 1520, y: 460, elite: false },
      { kind: 'wisp', x: 480, y: 850, elite: false },
      { kind: 'wisp', x: 1560, y: 780, elite: false },
      { kind: 'todo', x: 960, y: 410, elite: false },
      { kind: 'todo', x: 1088, y: 410, elite: false },
      { kind: 'todo', x: 640, y: 420, elite: false },
      { kind: 'todo', x: 1410, y: 420, elite: false },
      { kind: 'bat', x: 520, y: 640, elite: false },
      { kind: 'bat', x: 1520, y: 640, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 3,
        triggerTime: 6.5,
        spawns: [
          { kind: 'chain', x: 1024, y: 400, elite: true },
          { kind: 'wisp', x: 430, y: 540, elite: false },
          { kind: 'wisp', x: 1610, y: 720, elite: false },
          { kind: 'bat', x: 740, y: 410, elite: false },
          { kind: 'bat', x: 1310, y: 410, elite: false },
          { kind: 'todo', x: 520, y: 560, elite: false },
          { kind: 'todo', x: 1520, y: 560, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 12.0,
        spawns: [
          { kind: 'chain', x: 540, y: 460, elite: false },
          { kind: 'chain', x: 1510, y: 460, elite: false },
          { kind: 'todo', x: 960, y: 420, elite: false },
          { kind: 'todo', x: 1024, y: 400, elite: false },
          { kind: 'todo', x: 1088, y: 420, elite: false },
          { kind: 'bat', x: 440, y: 620, elite: false },
          { kind: 'bat', x: 1600, y: 620, elite: false },
        ],
      },
    ],
  },
  {
    room: 6,
    floor: 2,
    label: '2층 404 무간지옥 · 2/4 끊어진 다리',
    // 비대칭 4말뚝 + 양측 균열 발판 다리 + 대각선 302 워프 쌍
    pillars: [
      { x: 560, y: 495 },
      { x: 775, y: 865 },
      { x: 1270, y: 495 },
      { x: 1500, y: 820 },
    ],
    slowZones: [],
    collapseTiles: [
      { x: 640, y: 690, size: 112 },
      { x: 756, y: 690, size: 112 },
      { x: 872, y: 690, size: 112 },
      { x: 1176, y: 690, size: 112 },
      { x: 1292, y: 690, size: 112 },
      { x: 1408, y: 690, size: 112 },
    ],
    warpPairs: [
      {
        id: 'f2-r2-pair',
        color: 0xf43f5e,
        ax: 440,
        ay: 850,
        bx: 1580,
        by: 470,
        radius: 56,
      },
    ],
    initialSpawns: [
      { kind: 'chain', x: 430, y: 520, elite: true },
      { kind: 'chain', x: 1610, y: 600, elite: false },
      { kind: 'wisp', x: 960, y: 405, elite: false },
      { kind: 'wisp', x: 1090, y: 405, elite: false },
      { kind: 'bat', x: 500, y: 620, elite: false },
      { kind: 'bat', x: 1550, y: 740, elite: false },
      { kind: 'todo', x: 740, y: 430, elite: false },
      { kind: 'todo', x: 1310, y: 430, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 3,
        triggerTime: 7.0,
        spawns: [
          { kind: 'chain', x: 1560, y: 880, elite: true },
          { kind: 'chain', x: 450, y: 740, elite: false },
          { kind: 'wisp', x: 1024, y: 395, elite: false },
          { kind: 'wisp', x: 700, y: 410, elite: false },
          { kind: 'wisp', x: 1350, y: 410, elite: false },
          { kind: 'bat', x: 1630, y: 470, elite: false },
          { kind: 'bat', x: 430, y: 470, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 12.5,
        spawns: [
          { kind: 'chain', x: 960, y: 420, elite: false },
          { kind: 'chain', x: 1090, y: 420, elite: false },
          { kind: 'todo', x: 520, y: 580, elite: false },
          { kind: 'todo', x: 560, y: 640, elite: false },
          { kind: 'todo', x: 1490, y: 580, elite: false },
          { kind: 'todo', x: 1530, y: 640, elite: false },
          { kind: 'bat', x: 1024, y: 405, elite: false },
        ],
      },
    ],
  },
  {
    room: 7,
    floor: 2,
    label: '2층 404 무간지옥 · 3/4 게이트웨이 지킴이 (중간보스)',
    pillars: [
      { x: 640, y: 580 },
      { x: 1408, y: 580 },
    ],
    slowZones: [],
    collapseTiles: [
      { x: 860, y: 690, size: 112 },
      { x: 1188, y: 690, size: 112 },
    ],
    warpPairs: [
      {
        id: 'f2-mid-pair',
        color: 0x38bdf8,
        ax: 440,
        ay: 640,
        bx: 1608,
        by: 640,
        radius: 56,
      },
    ],
    initialSpawns: [
      { kind: 'midboss-f2', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true },
      { kind: 'wisp', x: 560, y: 470, elite: false },
    ],
    waves: [],
  },
  {
    room: 8,
    floor: 2,
    label: '2층 404 무간지옥 · 4/4 단절판관 보스',
    // 외곽 비대칭 4말뚝 + 사방 비상 워프 쌍 + 내측 사분면 무너지는 발판(보스 패턴 2 연동)
    pillars: [
      { x: 510, y: 540 },
      { x: 1540, y: 580 },
      { x: 540, y: 860 },
      { x: 1510, y: 830 },
    ],
    slowZones: [],
    collapseTiles: [
      { x: 780, y: 600, size: 112 },
      { x: 1268, y: 600, size: 112 },
      { x: 780, y: 790, size: 112 },
      { x: 1268, y: 790, size: 112 },
    ],
    warpPairs: [
      {
        id: 'f2-boss-pair',
        color: 0x38bdf8,
        ax: 390,
        ay: 700,
        bx: 1658,
        by: 700,
        radius: 56,
      },
    ],
    initialSpawns: [{ kind: 'boss-f2', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true }],
    waves: [],
    bossPhase1Summons: [
      { kind: 'wisp', x: 460, y: 470, elite: false },
      { kind: 'wisp', x: 1590, y: 470, elite: false },
    ],
    bossPhase2Summons: [
      { kind: 'chain', x: 460, y: 460, elite: false },
      { kind: 'chain', x: 1590, y: 460, elite: false },
      { kind: 'wisp', x: 1024, y: 400, elite: false },
    ],
  },
]
