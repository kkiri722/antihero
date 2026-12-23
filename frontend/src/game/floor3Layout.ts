import { BOSS_SPAWN, type SlowZoneSpec, type WaveSpawnSpec } from './floor1Layout.ts'

export type Floor3EnemyKind = 'todo' | 'bat' | 'wisp' | 'scarecrow' | 'tentacle' | 'midboss-f3' | 'boss-f3'

export interface Floor3PillarSpec {
  readonly x: number
  readonly y: number
  readonly broken: boolean
}

export interface InkPoolSpec {
  readonly x: number
  readonly y: number
  readonly radius: number
}

export interface FogCloudSpec {
  readonly x: number
  readonly y: number
  readonly scale: number
}

export interface Floor3WaveSpec {
  readonly triggerEnemies: number
  readonly triggerTime: number
  readonly spawns: readonly ({ readonly kind: 'todo' | 'bat' | 'wisp' | 'scarecrow' | 'tentacle'; readonly x: number; readonly y: number; readonly elite: boolean } | WaveSpawnSpec)[]
}

export interface Floor3RoomSpec {
  readonly room: number
  readonly floor: 3
  readonly label: string
  readonly pillars: readonly Floor3PillarSpec[]
  readonly slowZones: readonly SlowZoneSpec[]
  readonly inkPools: readonly InkPoolSpec[]
  readonly fogClouds: readonly FogCloudSpec[]
  readonly initialSpawns: readonly { readonly kind: Floor3EnemyKind; readonly x: number; readonly y: number; readonly elite: boolean }[]
  readonly waves: readonly Floor3WaveSpec[]
  readonly bossPhase1Summons?: readonly { readonly kind: 'scarecrow' | 'tentacle' | 'wisp'; readonly x: number; readonly y: number; readonly elite: boolean }[]
  readonly bossPhase2Summons?: readonly { readonly kind: 'scarecrow' | 'tentacle' | 'wisp'; readonly x: number; readonly y: number; readonly elite: boolean }[]
  readonly bossPhase3Summons?: readonly { readonly kind: 'scarecrow' | 'tentacle' | 'wisp'; readonly x: number; readonly y: number; readonly elite: boolean }[]
}

export const FLOOR3_ROOMS: readonly Floor3RoomSpec[] = [
  {
    room: 9,
    floor: 3,
    label: '3층 무명지옥 · 1/4 백지의 초입',
    // 지그재그 온전(2) + 부서진(1) 붓꽂이 석주로 엄폐 읽기와 백지 안개·먹물 웅덩이 기믹을 안전하게 소개한다.
    pillars: [
      { x: 650, y: 540, broken: false },
      { x: 1360, y: 560, broken: true },
      { x: 1290, y: 830, broken: false },
    ],
    slowZones: [],
    inkPools: [
      { x: 640, y: 760, radius: 74 },
      { x: 1410, y: 690, radius: 74 },
    ],
    fogClouds: [
      { x: 520, y: 490, scale: 1.05 },
      { x: 1520, y: 510, scale: 1.05 },
    ],
    initialSpawns: [
      { kind: 'scarecrow', x: 520, y: 495, elite: false },
      { kind: 'scarecrow', x: 1520, y: 515, elite: false },
      { kind: 'tentacle', x: 640, y: 760, elite: false },
      { kind: 'todo', x: 960, y: 410, elite: false },
      { kind: 'todo', x: 1090, y: 410, elite: false },
      { kind: 'todo', x: 760, y: 425, elite: false },
      { kind: 'todo', x: 1290, y: 425, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 2,
        triggerTime: 7.0,
        spawns: [
          { kind: 'scarecrow', x: 460, y: 720, elite: true },
          { kind: 'tentacle', x: 1410, y: 690, elite: false },
          { kind: 'wisp', x: 1024, y: 400, elite: false },
          { kind: 'todo', x: 1560, y: 810, elite: false },
          { kind: 'todo', x: 480, y: 610, elite: false },
          { kind: 'todo', x: 1560, y: 610, elite: false },
        ],
      },
      {
        triggerEnemies: 3,
        triggerTime: 12.5,
        spawns: [
          { kind: 'scarecrow', x: 520, y: 500, elite: false },
          { kind: 'scarecrow', x: 1520, y: 500, elite: false },
          { kind: 'todo', x: 940, y: 420, elite: false },
          { kind: 'todo', x: 1024, y: 400, elite: false },
          { kind: 'todo', x: 1108, y: 420, elite: false },
          { kind: 'todo', x: 500, y: 820, elite: false },
        ],
      },
    ],
  },
  {
    room: 10,
    floor: 3,
    label: '3층 무명지옥 · 2/4 먹물 회랑',
    // 지그재그 온전(2) + 부서진(2) 배치로 어디서 탄막을 가릴 수 있는지 직관적으로 구분하게 만든다.
    pillars: [
      { x: 560, y: 520, broken: false },
      { x: 760, y: 840, broken: true },
      { x: 1290, y: 520, broken: true },
      { x: 1490, y: 840, broken: false },
    ],
    slowZones: [],
    inkPools: [
      { x: 610, y: 690, radius: 74 },
      { x: 860, y: 490, radius: 72 },
      { x: 1188, y: 790, radius: 72 },
      { x: 1440, y: 650, radius: 74 },
    ],
    fogClouds: [
      { x: 490, y: 480, scale: 1.1 },
      { x: 1024, y: 650, scale: 1.0 },
      { x: 1560, y: 490, scale: 1.1 },
    ],
    initialSpawns: [
      { kind: 'scarecrow', x: 490, y: 485, elite: true },
      { kind: 'scarecrow', x: 1560, y: 495, elite: false },
      { kind: 'tentacle', x: 860, y: 490, elite: false },
      { kind: 'tentacle', x: 1188, y: 790, elite: false },
      { kind: 'wisp', x: 1024, y: 410, elite: false },
      { kind: 'scarecrow', x: 640, y: 425, elite: false },
      { kind: 'scarecrow', x: 1410, y: 425, elite: false },
    ],
    waves: [
      {
        triggerEnemies: 3,
        triggerTime: 7.5,
        spawns: [
          { kind: 'scarecrow', x: 1550, y: 850, elite: true },
          { kind: 'scarecrow', x: 470, y: 810, elite: false },
          { kind: 'tentacle', x: 610, y: 690, elite: false },
          { kind: 'tentacle', x: 1440, y: 650, elite: false },
          { kind: 'wisp', x: 740, y: 410, elite: false },
          { kind: 'wisp', x: 1310, y: 410, elite: false },
        ],
      },
      {
        triggerEnemies: 3,
        triggerTime: 13.0,
        spawns: [
          { kind: 'scarecrow', x: 520, y: 520, elite: false },
          { kind: 'scarecrow', x: 1520, y: 520, elite: false },
          { kind: 'todo', x: 960, y: 420, elite: false },
          { kind: 'todo', x: 1024, y: 400, elite: false },
          { kind: 'todo', x: 1088, y: 420, elite: false },
        ],
      },
    ],
  },
  {
    room: 11,
    floor: 3,
    label: '3층 무명지옥 · 3/4 먹칠 판서 (중간보스)',
    pillars: [
      { x: 640, y: 580, broken: false },
      { x: 1408, y: 580, broken: false },
    ],
    slowZones: [],
    inkPools: [
      { x: 760, y: 740, radius: 72 },
      { x: 1288, y: 740, radius: 72 },
    ],
    fogClouds: [
      { x: 470, y: 510, scale: 0.95 },
      { x: 1578, y: 510, scale: 0.95 },
    ],
    initialSpawns: [
      { kind: 'midboss-f3', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true },
      { kind: 'tentacle', x: 760, y: 740, elite: false },
    ],
    waves: [],
  },
  {
    room: 12,
    floor: 3,
    label: '3층 무명지옥 · 4/4 묵언판관 보스',
    // 외곽 온전(2) + 내측 부서진(2) 배치로 보스 먹물 파동/스탬프 회피 동선을 유도한다.
    pillars: [
      { x: 480, y: 560, broken: false },
      { x: 1568, y: 560, broken: false },
      { x: 640, y: 860, broken: true },
      { x: 1408, y: 860, broken: true },
    ],
    slowZones: [],
    inkPools: [
      { x: 740, y: 580, radius: 72 },
      { x: 1308, y: 580, radius: 72 },
      { x: 740, y: 770, radius: 72 },
      { x: 1308, y: 770, radius: 72 },
    ],
    fogClouds: [
      { x: 470, y: 730, scale: 1.05 },
      { x: 1578, y: 730, scale: 1.05 },
    ],
    initialSpawns: [{ kind: 'boss-f3', x: BOSS_SPAWN.x, y: BOSS_SPAWN.y, elite: true }],
    waves: [],
    bossPhase1Summons: [
      { kind: 'scarecrow', x: 480, y: 730, elite: false },
      { kind: 'scarecrow', x: 1568, y: 730, elite: false },
    ],
    bossPhase2Summons: [
      { kind: 'tentacle', x: 740, y: 580, elite: false },
      { kind: 'tentacle', x: 1308, y: 580, elite: false },
    ],
    bossPhase3Summons: [
      { kind: 'scarecrow', x: 520, y: 470, elite: true },
      { kind: 'wisp', x: 1520, y: 470, elite: false },
      { kind: 'tentacle', x: 1024, y: 430, elite: false },
    ],
  },
]
