export const WORLD_W = 2048
export const WORLD_H = 1152
export const ARENA = { minX: 275, maxX: 1773, minY: 336, maxY: 1005 } as const
export const HERO_SPAWN = { x: WORLD_W / 2, y: 890 } as const
export const BOSS_SPAWN = { x: WORLD_W / 2, y: 520 } as const
export const PILLAR_COLLIDER = { rx: 46, ry: 26, yOffset: -12 } as const

export interface Point2D {
  readonly x: number
  readonly y: number
}

export interface SlowZoneSpec {
  readonly x: number
  readonly y: number
  readonly w: number
  readonly h: number
}

export interface WaveSpawnSpec {
  readonly kind: 'todo' | 'bat'
  readonly x: number
  readonly y: number
  readonly elite: boolean
}

export interface InitialSpawnSpec {
  readonly kind: 'todo' | 'bat' | 'midboss-f1' | 'boss'
  readonly x: number
  readonly y: number
  readonly elite: boolean
}

export interface RoomWaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly WaveSpawnSpec[]
}

export interface RoomLayoutSpec {
  readonly room: number
  readonly label: string
  readonly pillars: readonly Point2D[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly initialSpawns: readonly InitialSpawnSpec[]
  readonly waves: readonly RoomWaveSpec[]
  readonly bossSummons?: readonly WaveSpawnSpec[]
}

export const FLOOR1_ROOMS: readonly RoomLayoutSpec[] = [
  {
    room: 1,
    label: '1층 나태지옥 · 1/4 입구',
    // 대각 엄폐 앵커 2개: 시작 화면의 허전함을 줄이고 중앙 십자 동선은 비운 채 양측 박쥐/TODO 압박을 끊는다.
    pillars: [
      { x: 740, y: 790 },
      { x: 1308, y: 555 },
    ],
    slowZones: [],
    initialSpawns: [
      { kind: 'todo', x: 500, y: 470, elite: false },
      { kind: 'todo', x: 565, y: 500, elite: false },
      { kind: 'todo', x: 515, y: 535, elite: false },
      { kind: 'todo', x: 1485, y: 470, elite: false },
      { kind: 'todo', x: 1545, y: 500, elite: false },
      { kind: 'todo', x: 1495, y: 535, elite: false },
      { kind: 'todo', x: 840, y: 420, elite: false },
      { kind: 'todo', x: 1210, y: 420, elite: false },
      { kind: 'bat', x: 420, y: 680, elite: false },
      { kind: 'bat', x: 1620, y: 680, elite: false },
      { kind: 'bat', x: 1024, y: 410, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 4,
        triggerTime: 5.5,
        spawns: [
          { kind: 'todo', x: 960, y: 400, elite: false },
          { kind: 'todo', x: 1024, y: 425, elite: false },
          { kind: 'todo', x: 1088, y: 400, elite: false },
          { kind: 'todo', x: 390, y: 640, elite: false },
          { kind: 'todo', x: 430, y: 695, elite: false },
          { kind: 'todo', x: 385, y: 745, elite: false },
          { kind: 'bat', x: 1620, y: 520, elite: false },
          { kind: 'bat', x: 1580, y: 790, elite: false },
          { kind: 'bat', x: 640, y: 430, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 11.5,
        spawns: [
          { kind: 'todo', x: 1600, y: 560, elite: false },
          { kind: 'todo', x: 1650, y: 610, elite: false },
          { kind: 'todo', x: 1585, y: 655, elite: false },
          { kind: 'todo', x: 1640, y: 700, elite: false },
          { kind: 'todo', x: 450, y: 620, elite: false },
          { kind: 'todo', x: 510, y: 660, elite: false },
          { kind: 'todo', x: 460, y: 710, elite: false },
          { kind: 'bat', x: 480, y: 430, elite: false },
          { kind: 'bat', x: 1560, y: 430, elite: false },
          { kind: 'bat', x: 1024, y: 410, elite: false },
        ],
      },
    ],
  },
  {
    room: 2,
    label: '1층 나태지옥 · 2/4 시계 회랑',
    // 지그재그(엇갈린) 기둥 4개: 보스방의 대칭 사각 배치와 차별화하고 중앙 둔화 늪 2개와 스폰 지점을 모두 피한다.
    pillars: [
      { x: 590, y: 505 },
      { x: 745, y: 865 },
      { x: 1305, y: 555 },
      { x: 1440, y: 800 },
    ],
    slowZones: [
      { x: 1024, y: 520, w: 290, h: 145 },
      { x: 1024, y: 790, w: 290, h: 145 },
    ],
    initialSpawns: [
      { kind: 'todo', x: 1024, y: 405, elite: true },
      { kind: 'todo', x: 960, y: 430, elite: false },
      { kind: 'todo', x: 1088, y: 430, elite: false },
      { kind: 'todo', x: 1024, y: 455, elite: false },
      { kind: 'todo', x: 380, y: 500, elite: false },
      { kind: 'todo', x: 425, y: 550, elite: false },
      { kind: 'todo', x: 380, y: 600, elite: false },
      { kind: 'bat', x: 1620, y: 470, elite: false },
      { kind: 'bat', x: 1600, y: 740, elite: false },
      { kind: 'bat', x: 500, y: 410, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 5,
        triggerTime: 6.0,
        spawns: [
          { kind: 'todo', x: 1630, y: 520, elite: true },
          { kind: 'todo', x: 1580, y: 570, elite: false },
          { kind: 'todo', x: 1655, y: 600, elite: false },
          { kind: 'todo', x: 1600, y: 645, elite: false },
          { kind: 'todo', x: 410, y: 810, elite: false },
          { kind: 'todo', x: 465, y: 865, elite: false },
          { kind: 'todo', x: 395, y: 910, elite: false },
          { kind: 'bat', x: 780, y: 405, elite: false },
          { kind: 'bat', x: 1270, y: 405, elite: false },
          { kind: 'bat', x: 1580, y: 890, elite: false },
        ],
      },
      {
        triggerEnemies: 4,
        triggerTime: 13.0,
        spawns: [
          { kind: 'todo', x: 940, y: 395, elite: false },
          { kind: 'todo', x: 1000, y: 415, elite: false },
          { kind: 'todo', x: 1060, y: 415, elite: false },
          { kind: 'todo', x: 1120, y: 395, elite: false },
          { kind: 'todo', x: 1540, y: 460, elite: false },
          { kind: 'todo', x: 1600, y: 495, elite: false },
          { kind: 'todo', x: 440, y: 860, elite: false },
          { kind: 'todo', x: 500, y: 905, elite: false },
          { kind: 'bat', x: 390, y: 430, elite: false },
          { kind: 'bat', x: 1650, y: 430, elite: false },
          { kind: 'bat', x: 420, y: 760, elite: false },
          { kind: 'bat', x: 1620, y: 760, elite: false },
          { kind: 'bat', x: 1024, y: 405, elite: false },
        ],
      },
    ],
  },
  {
    room: 3,
    label: '1층 나태지옥 · 3/4 스누즈 장승 (중간보스)',
    pillars: [
      { x: 600, y: 555 },
      { x: 1448, y: 555 },
    ],
    slowZones: [{ x: 1024, y: 690, w: 300, h: 150 }],
    initialSpawns: [
      { kind: 'midboss-f1', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true },
      { kind: 'bat', x: 520, y: 460, elite: false },
      { kind: 'bat', x: 1528, y: 460, elite: false },
    ],
    waves: [],
  },
  {
    room: 4,
    label: '1층 나태지옥 · 4/4 판관 보스',
    // 외곽 대칭 기둥 4개: 중앙 보스 탄막/낙인 회피 공간을 넓게 확보하면서 외곽 투사체 엄폐물을 제공한다.
    pillars: [
      { x: 500, y: 560 },
      { x: 1548, y: 560 },
      { x: 500, y: 840 },
      { x: 1548, y: 840 },
    ],
    slowZones: [],
    initialSpawns: [{ kind: 'boss', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true }],
    waves: [],
    bossSummons: [
      { kind: 'bat', x: 420, y: 460, elite: false },
      { kind: 'bat', x: 1620, y: 460, elite: false },
      { kind: 'bat', x: WORLD_W / 2, y: 400, elite: false },
    ],
  },
]
