import { ENEMY_ROLES } from './enemyBehavior.ts'
import { FLOOR1_ROOMS } from './floor1Layout.ts'
import { FLOOR2_ROOMS } from './floor2Layout.ts'
import { FLOOR3_ROOMS } from './floor3Layout.ts'
import { FLOOR4_ROOMS } from './floor4Layout.ts'
import { FLOOR5_ROOMS } from './floor5Layout.ts'
import { FLOOR6_ROOMS } from './floor6Layout.ts'
import { FLOOR7_ROOMS } from './floor7Layout.ts'
import { FLOOR8_ROOMS } from './floor8Layout.ts'

export type AnyEnemyKind =
  | 'todo'
  | 'bat'
  | 'boss'
  | 'chain'
  | 'wisp'
  | 'midboss-f2'
  | 'boss-f2'
  | 'stake'
  | 'scarecrow'
  | 'tentacle'
  | 'midboss-f3'
  | 'boss-f3'
  | 'jiangshi'
  | 'butterfly'
  | 'parrot'
  | 'doppelganger'
  | 'midboss-f4'
  | 'boss-f4'
  | 'shadow'
  | 'jailer'
  | 'echo'
  | 'cage'
  | 'midboss-f5'
  | 'boss-f5'
  | 'cheonnyeo'
  | 'geumgang'
  | 'brazierCore'
  | 'midboss-f6'
  | 'boss-f6'
  | 'slime'
  | 'slimeMini'
  | 'tmpghost'
  | 'boss-f7'
  | 'zombie8'
  | 'leak8'
  | 'boss-f8'

export type SpawnableEnemyKind =
  | 'todo'
  | 'bat'
  | 'chain'
  | 'wisp'
  | 'scarecrow'
  | 'tentacle'
  | 'jiangshi'
  | 'butterfly'
  | 'parrot'
  | 'doppelganger'
  | 'shadow'
  | 'jailer'
  | 'echo'
  | 'cheonnyeo'
  | 'geumgang'
  | 'slime'
  | 'slimeMini'
  | 'tmpghost'
  | 'zombie8'
  | 'leak8'

export interface EnemySpawnSpec {
  readonly texture: string
  readonly scale: number
  readonly eliteScale?: number
  readonly originY: number
  readonly isFloating: boolean
  readonly maxHp: number
  readonly eliteMaxHp?: number
  readonly radius: number
  readonly eliteRadius?: number
  readonly speed: number
  readonly eliteSpeed?: number
  readonly dmg: number
  readonly eliteDmg?: number
  readonly shadowScale: number
  readonly eliteShadowScale?: number
  readonly eyeColor: number
  readonly eyeOffsetY: number
  readonly eyeScale: number
  readonly eyeAlpha: number
  readonly eliteGoldTint?: boolean
  readonly baseTint?: number
  readonly knockbackScale: number
  readonly eliteKnockbackScale?: number
  readonly initialAttackTimer: readonly [number, number]
  readonly floor: FloorNumber
}

const FLOOR9_ROOMS = [
  {
    id: 28,
    label: '9층 무한 루프 천궁 · 1/2 데드락 항로',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
  {
    id: 29,
    label: '9층 무한 루프 천궁 · 2/2 데드락 오버로드 전함',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
] as const

const FLOOR10_ROOMS = [
  {
    id: 30,
    label: '10층 롤백 시간협곡 · 1/2 역행 항로',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
  {
    id: 31,
    label: '10층 롤백 시간협곡 · 2/2 리버트 크로노스 모함',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
] as const

const FLOOR11_ROOMS = [
  {
    id: 32,
    label: '11층 루트 권한 성역 · 1/2 보안 회랑',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
  {
    id: 33,
    label: '11층 루트 권한 성역 · 2/2 커널 아키텍트 요새',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
] as const

const FLOOR12_ROOMS = [
  {
    id: 34,
    label: '12층 진·염라전 · 1/2 /dev/null 최심부',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
  {
    id: 35,
    label: '12층 진·염라전 · 2/2 진·염라대왕',
    arenaTex: 'arena-f8-r1',
    pillars: [],
    slowZones: [],
    initialSpawns: [],
    waves: [],
  },
] as const

export const ALL_FLOOR_ROOMS = [
  ...FLOOR1_ROOMS,
  ...FLOOR2_ROOMS,
  ...FLOOR3_ROOMS,
  ...FLOOR4_ROOMS,
  ...FLOOR5_ROOMS,
  ...FLOOR6_ROOMS,
  ...FLOOR7_ROOMS,
  ...FLOOR8_ROOMS,
  ...FLOOR9_ROOMS,
  ...FLOOR10_ROOMS,
  ...FLOOR11_ROOMS,
  ...FLOOR12_ROOMS,
] as const
export const TOTAL_ROOMS = ALL_FLOOR_ROOMS.length
export const ACT1_FINAL_ROOM = 22
export const ACT2_FIRST_ROOM = 23

export type FloorNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12

export const FLOOR_ROOM_RANGES: readonly { readonly floor: FloorNumber; readonly start: number; readonly end: number }[] = [
  { floor: 1, start: 1, end: 3 },
  { floor: 2, start: 4, end: 7 },
  { floor: 3, start: 8, end: 11 },
  { floor: 4, start: 12, end: 15 },
  { floor: 5, start: 16, end: 19 },
  { floor: 6, start: 20, end: 22 },
  { floor: 7, start: 23, end: 24 },
  { floor: 8, start: 25, end: 26 },
  { floor: 9, start: 27, end: 28 },
  { floor: 10, start: 29, end: 30 },
  { floor: 11, start: 31, end: 32 },
  { floor: 12, start: 33, end: 34 },
]

export function isMidBossKind(kind: AnyEnemyKind): boolean {
  return (
    kind === 'midboss-f2' ||
    kind === 'midboss-f3' ||
    kind === 'midboss-f4' ||
    kind === 'midboss-f5' ||
    kind === 'midboss-f6'
  )
}

export function isBossKind(kind: AnyEnemyKind): boolean {
  return (
    isMidBossKind(kind) ||
    kind === 'boss' ||
    kind === 'boss-f2' ||
    kind === 'boss-f3' ||
    kind === 'boss-f4' ||
    kind === 'boss-f5' ||
    kind === 'boss-f6' ||
    kind === 'boss-f7' ||
    kind === 'boss-f8'
  )
}

export function getFloorNumberForRoom(roomNum: number): FloorNumber {
  const clamped = Math.max(1, Math.min(TOTAL_ROOMS, roomNum))
  for (const r of FLOOR_ROOM_RANGES) {
    if (clamped >= r.start && clamped <= r.end) return r.floor
  }
  return 7
}

export function getRoomIndexInFloor(roomNum: number): number {
  const floor = getFloorNumberForRoom(roomNum)
  const range = FLOOR_ROOM_RANGES[floor - 1]
  return Math.max(0, Math.min(range.end - range.start, roomNum - range.start))
}

export function isBossRoomNumber(roomNum: number): boolean {
  return FLOOR_ROOM_RANGES.some((r) => r.end === roomNum)
}

export function isFloorEntryRoom(roomNum: number): boolean {
  return FLOOR_ROOM_RANGES.some((r) => r.start === roomNum)
}

export const ENEMY_SPAWN_SPECS: Record<AnyEnemyKind, EnemySpawnSpec> = {
  // Floor 1
  todo: {
    texture: 'mob-todo',
    scale: 0.30,
    eliteScale: 0.38,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.todo.maxHp,
    eliteMaxHp: ENEMY_ROLES.todo.eliteMaxHp,
    radius: ENEMY_ROLES.todo.radius,
    eliteRadius: ENEMY_ROLES.todo.eliteRadius,
    speed: ENEMY_ROLES.todo.speed,
    eliteSpeed: ENEMY_ROLES.todo.eliteSpeed,
    dmg: ENEMY_ROLES.todo.dmg,
    eliteDmg: ENEMY_ROLES.todo.eliteDmg,
    shadowScale: 0.64,
    eliteShadowScale: 0.8,
    eyeColor: 0xffac1c,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.todo.knockbackScale,
    eliteKnockbackScale: ENEMY_ROLES.todo.eliteKnockbackScale,
    initialAttackTimer: [99, 0],
    floor: 1,
  },
  bat: {
    texture: 'mob-bat',
    scale: 0.29,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.bat.maxHp,
    radius: ENEMY_ROLES.bat.radius,
    speed: ENEMY_ROLES.bat.speed,
    dmg: ENEMY_ROLES.bat.dmg,
    shadowScale: 0.52,
    eyeColor: 0xe63946,
    eyeOffsetY: 4,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [0.75, 0.75],
    floor: 1,
  },
  boss: {
    texture: 'boss-f1',
    scale: 0.66,
    originY: 0.94,
    isFloating: false,
    maxHp: 4200,
    radius: 62,
    speed: 105,
    dmg: 16,
    shadowScale: 2.0,
    eyeColor: 0xe63946,
    eyeOffsetY: 88,
    eyeScale: 0.95,
    eyeAlpha: 0.6,
    knockbackScale: 0.2,
    initialAttackTimer: [1.85, 0],
    floor: 1,
  },

  // Floor 2
  chain: {
    texture: 'mob-chain-f2',
    scale: 0.36,
    eliteScale: 0.44,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.chain.maxHp,
    eliteMaxHp: ENEMY_ROLES.chain.eliteMaxHp,
    radius: ENEMY_ROLES.chain.radius,
    eliteRadius: ENEMY_ROLES.chain.eliteRadius,
    speed: ENEMY_ROLES.chain.speed,
    eliteSpeed: ENEMY_ROLES.chain.eliteSpeed,
    dmg: ENEMY_ROLES.chain.dmg,
    eliteDmg: ENEMY_ROLES.chain.eliteDmg,
    shadowScale: 0.64,
    eliteShadowScale: 0.8,
    eyeColor: 0xe63946,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [1.2, 0.8],
    floor: 2,
  },
  wisp: {
    texture: 'mob-wisp-f2',
    scale: 0.33,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.wisp.maxHp,
    radius: ENEMY_ROLES.wisp.radius,
    speed: ENEMY_ROLES.wisp.speed,
    dmg: ENEMY_ROLES.wisp.dmg,
    shadowScale: 0.52,
    eyeColor: 0xe63946,
    eyeOffsetY: 4,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [1.8, 1.0],
    floor: 2,
  },
  stake: {
    texture: 'pillar-f2',
    scale: 0.44,
    originY: 0.94,
    isFloating: false,
    maxHp: 260,
    radius: 32,
    speed: 0,
    dmg: 10,
    shadowScale: 1.15,
    eyeColor: 0xff4d5a,
    eyeOffsetY: 62,
    eyeScale: 0.68,
    eyeAlpha: 0.6,
    baseTint: 0xff99a0,
    knockbackScale: 0,
    initialAttackTimer: [2.2, 0],
    floor: 2,
  },
  'midboss-f2': {
    texture: 'midboss-f2',
    scale: 0.46,
    originY: 0.94,
    isFloating: false,
    maxHp: 2900,
    radius: 48,
    speed: 102,
    dmg: 18,
    shadowScale: 1.5,
    eyeColor: 0x38bdf8,
    eyeOffsetY: 78,
    eyeScale: 0.75,
    eyeAlpha: 0.75,
    knockbackScale: 0.22,
    initialAttackTimer: [1.5, 0],
    floor: 2,
  },
  'boss-f2': {
    texture: 'boss-f2',
    scale: 0.68,
    originY: 0.94,
    isFloating: false,
    maxHp: 7200,
    radius: 64,
    speed: 105,
    dmg: 18,
    shadowScale: 2.0,
    eyeColor: 0xe63946,
    eyeOffsetY: 88,
    eyeScale: 0.95,
    eyeAlpha: 0.6,
    knockbackScale: 0.2,
    initialAttackTimer: [1.85, 0],
    floor: 2,
  },

  // Floor 3
  scarecrow: {
    texture: 'mob-scarecrow-f3',
    scale: 0.36,
    eliteScale: 0.44,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.scarecrow.maxHp,
    eliteMaxHp: ENEMY_ROLES.scarecrow.eliteMaxHp,
    radius: ENEMY_ROLES.scarecrow.radius,
    eliteRadius: ENEMY_ROLES.scarecrow.eliteRadius,
    speed: ENEMY_ROLES.scarecrow.speed,
    dmg: ENEMY_ROLES.scarecrow.dmg,
    eliteDmg: ENEMY_ROLES.scarecrow.eliteDmg,
    shadowScale: 0.64,
    eliteShadowScale: 0.8,
    eyeColor: 0xe63946,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.2,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [0.6, 0.6],
    floor: 3,
  },
  tentacle: {
    texture: 'mob-tentacle-f3',
    scale: 0.38,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.tentacle.maxHp,
    radius: ENEMY_ROLES.tentacle.radius,
    speed: 0,
    dmg: ENEMY_ROLES.tentacle.dmg,
    shadowScale: 0.64,
    eyeColor: 0xffac1c,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    knockbackScale: 0,
    initialAttackTimer: [1.2, 0.8],
    floor: 3,
  },
  'midboss-f3': {
    texture: 'midboss-f3',
    scale: 0.44,
    originY: 0.94,
    isFloating: false,
    maxHp: 3800,
    radius: 46,
    speed: 100,
    dmg: 20,
    shadowScale: 1.4,
    eyeColor: 0xe5e0d5,
    eyeOffsetY: 74,
    eyeScale: 0.7,
    eyeAlpha: 0.72,
    knockbackScale: 0.22,
    initialAttackTimer: [1.5, 0],
    floor: 3,
  },
  'boss-f3': {
    texture: 'boss-f3',
    scale: 0.68,
    originY: 0.94,
    isFloating: false,
    maxHp: 9600,
    radius: 64,
    speed: 105,
    dmg: 20,
    shadowScale: 2.0,
    eyeColor: 0xe5e0d5,
    eyeOffsetY: 88,
    eyeScale: 0.95,
    eyeAlpha: 0.6,
    knockbackScale: 0.2,
    initialAttackTimer: [1.85, 0],
    floor: 3,
  },

  // Floor 4
  jiangshi: {
    texture: 'mob-jiangshi-f4',
    scale: 0.36,
    eliteScale: 0.44,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.jiangshi.maxHp,
    eliteMaxHp: ENEMY_ROLES.jiangshi.eliteMaxHp,
    radius: 22,
    eliteRadius: 28,
    speed: ENEMY_ROLES.jiangshi.speed,
    eliteSpeed: ENEMY_ROLES.jiangshi.eliteSpeed,
    dmg: ENEMY_ROLES.jiangshi.dmg,
    eliteDmg: ENEMY_ROLES.jiangshi.eliteDmg,
    shadowScale: 0.64,
    eliteShadowScale: 0.8,
    eyeColor: 0xe63946,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [99, 0],
    floor: 4,
  },
  butterfly: {
    texture: 'mob-butterfly-f4',
    scale: 0.33,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.butterfly.maxHp,
    radius: 20,
    speed: ENEMY_ROLES.butterfly.speed,
    dmg: ENEMY_ROLES.butterfly.dmg,
    shadowScale: 0.52,
    eyeColor: 0x2dd4bf,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [1.8, 1.2],
    floor: 4,
  },
  parrot: {
    texture: 'mob-parrot-f4',
    scale: 0.36,
    eliteScale: 0.44,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.parrot.maxHp,
    eliteMaxHp: ENEMY_ROLES.parrot.eliteMaxHp,
    radius: 22,
    eliteRadius: 28,
    speed: ENEMY_ROLES.parrot.speed,
    dmg: ENEMY_ROLES.parrot.dmg,
    shadowScale: 0.64,
    eliteShadowScale: 0.8,
    eyeColor: 0xe63946,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [1.4, 0.8],
    floor: 4,
  },
  doppelganger: {
    texture: 'soul',
    scale: 0.32,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.doppelganger.maxHp,
    radius: 20,
    speed: ENEMY_ROLES.doppelganger.speed,
    dmg: ENEMY_ROLES.doppelganger.dmg,
    shadowScale: 0.64,
    eyeColor: 0xc084fc,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.6,
    baseTint: 0xc084fc,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [1.6, 0.6],
    floor: 4,
  },
  'midboss-f4': {
    texture: 'midboss-f4',
    scale: 0.46,
    originY: 0.94,
    isFloating: false,
    maxHp: 4600,
    radius: 48,
    speed: 112,
    dmg: 20,
    shadowScale: 1.45,
    eyeColor: 0x22d3ee,
    eyeOffsetY: 78,
    eyeScale: 0.75,
    eyeAlpha: 0.78,
    knockbackScale: 0.2,
    initialAttackTimer: [1.4, 0],
    floor: 4,
  },
  'boss-f4': {
    texture: 'boss-f4',
    scale: 0.68,
    originY: 0.94,
    isFloating: false,
    maxHp: 12200,
    radius: 64,
    speed: 105,
    dmg: 22,
    shadowScale: 2.0,
    eyeColor: 0x2dd4bf,
    eyeOffsetY: 88,
    eyeScale: 0.95,
    eyeAlpha: 0.6,
    knockbackScale: 0.2,
    initialAttackTimer: [1.85, 0],
    floor: 4,
  },

  // Floor 5
  shadow: {
    texture: 'mob-shadow-f5',
    scale: 0.34,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.shadow.maxHp,
    radius: ENEMY_ROLES.shadow.radius,
    speed: ENEMY_ROLES.shadow.speed,
    dmg: ENEMY_ROLES.shadow.dmg,
    shadowScale: 0.52,
    eyeColor: 0x94a3b8,
    eyeOffsetY: 6,
    eyeScale: 0.46,
    eyeAlpha: 0.55,
    knockbackScale: ENEMY_ROLES.shadow.knockbackScale,
    initialAttackTimer: [99, 0],
    floor: 5,
  },
  jailer: {
    texture: 'mob-jailer-f5',
    scale: 0.4,
    eliteScale: 0.48,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.jailer.maxHp,
    eliteMaxHp: ENEMY_ROLES.jailer.eliteMaxHp,
    radius: ENEMY_ROLES.jailer.radius,
    eliteRadius: ENEMY_ROLES.jailer.eliteRadius,
    speed: ENEMY_ROLES.jailer.speed,
    eliteSpeed: ENEMY_ROLES.jailer.eliteSpeed,
    dmg: ENEMY_ROLES.jailer.dmg,
    eliteDmg: ENEMY_ROLES.jailer.eliteDmg,
    shadowScale: 0.72,
    eliteShadowScale: 0.92,
    eyeColor: 0xffac1c,
    eyeOffsetY: 36,
    eyeScale: 0.44,
    eyeAlpha: 0.6,
    eliteGoldTint: true,
    knockbackScale: 0.25,
    eliteKnockbackScale: 0.15,
    initialAttackTimer: [1.0, 0.5],
    floor: 5,
  },
  echo: {
    texture: 'mob-echo-f5',
    scale: 0.34,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.echo.maxHp,
    radius: ENEMY_ROLES.echo.radius,
    speed: ENEMY_ROLES.echo.speed,
    dmg: ENEMY_ROLES.echo.dmg,
    shadowScale: 0.48,
    eyeColor: 0xbae6fd,
    eyeOffsetY: 12,
    eyeScale: 0.44,
    eyeAlpha: 0.72,
    knockbackScale: ENEMY_ROLES.bat.knockbackScale,
    initialAttackTimer: [0.9, 0.6],
    floor: 5,
  },
  cage: {
    texture: 'cage-f5',
    scale: 0.48,
    originY: 0.94,
    isFloating: false,
    maxHp: 440,
    radius: 34,
    speed: 0,
    dmg: 0,
    shadowScale: 1.05,
    eyeColor: 0xffb347,
    eyeOffsetY: 56,
    eyeScale: 0.72,
    eyeAlpha: 0.78,
    knockbackScale: 0,
    initialAttackTimer: [99, 0],
    floor: 5,
  },
  'midboss-f5': {
    texture: 'midboss-f5',
    scale: 0.5,
    originY: 0.94,
    isFloating: false,
    maxHp: 5400,
    radius: 50,
    speed: 145,
    dmg: 16,
    shadowScale: 1.6,
    eyeColor: 0xffb347,
    eyeOffsetY: 84,
    eyeScale: 0.8,
    eyeAlpha: 0.82,
    knockbackScale: 0,
    initialAttackTimer: [2.0, 0],
    floor: 5,
  },
  'boss-f5': {
    texture: 'boss-f5',
    scale: 0.72,
    originY: 0.94,
    isFloating: false,
    maxHp: 17500,
    radius: 68,
    speed: 120,
    dmg: 28,
    shadowScale: 2.1,
    eyeColor: 0xffac1c,
    eyeOffsetY: 92,
    eyeScale: 1.0,
    eyeAlpha: 0.75,
    knockbackScale: 0.15,
    initialAttackTimer: [1.85, 0],
    floor: 5,
  },

  // Floor 6 (Act 1 Finale — Hall of King Yeomra)
  cheonnyeo: {
    texture: 'mob-cheonnyeo-f6',
    scale: 0.39,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.cheonnyeo.maxHp,
    radius: ENEMY_ROLES.cheonnyeo.radius,
    speed: ENEMY_ROLES.cheonnyeo.speed,
    dmg: ENEMY_ROLES.cheonnyeo.dmg,
    shadowScale: 0.54,
    eyeColor: 0xf5c542,
    eyeOffsetY: 20,
    eyeScale: 0.42,
    eyeAlpha: 0.65,
    knockbackScale: ENEMY_ROLES.cheonnyeo.knockbackScale,
    initialAttackTimer: [1.4, 0.7],
    floor: 6,
  },
  geumgang: {
    texture: 'mob-geumgang-f6',
    scale: 0.44,
    eliteScale: 0.52,
    originY: 0.94,
    isFloating: false,
    maxHp: ENEMY_ROLES.geumgang.maxHp,
    eliteMaxHp: ENEMY_ROLES.geumgang.eliteMaxHp,
    radius: ENEMY_ROLES.geumgang.radius,
    eliteRadius: ENEMY_ROLES.geumgang.eliteRadius,
    speed: ENEMY_ROLES.geumgang.speed,
    eliteSpeed: ENEMY_ROLES.geumgang.eliteSpeed,
    dmg: ENEMY_ROLES.geumgang.dmg,
    eliteDmg: ENEMY_ROLES.geumgang.eliteDmg,
    shadowScale: 0.8,
    eliteShadowScale: 0.98,
    eyeColor: 0xf59e0b,
    eyeOffsetY: 42,
    eyeScale: 0.48,
    eyeAlpha: 0.65,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.geumgang.knockbackScale,
    eliteKnockbackScale: 0.12,
    initialAttackTimer: [1.1, 0.5],
    floor: 6,
  },
  brazierCore: {
    texture: 'brazier-f6',
    scale: 0.52,
    originY: 0.94,
    isFloating: false,
    maxHp: 560,
    radius: 42,
    speed: 0,
    dmg: 0,
    shadowScale: 1.25,
    eyeColor: 0xff3b30,
    eyeOffsetY: 82,
    eyeScale: 0.95,
    eyeAlpha: 0.9,
    baseTint: 0xff6b4a,
    knockbackScale: 0,
    initialAttackTimer: [99, 0],
    floor: 6,
  },
  'midboss-f6': {
    texture: 'midboss-f6',
    scale: 0.54,
    originY: 0.94,
    isFloating: false,
    maxHp: 8800,
    radius: 56,
    speed: 138,
    dmg: 26,
    shadowScale: 1.85,
    eyeColor: 0xff4b2b,
    eyeOffsetY: 88,
    eyeScale: 0.88,
    eyeAlpha: 0.85,
    knockbackScale: 0.14,
    initialAttackTimer: [1.3, 0],
    floor: 6,
  },
  'boss-f6': {
    texture: 'boss-f6',
    scale: 0.84,
    originY: 0.94,
    isFloating: false,
    maxHp: 23500,
    radius: 86,
    speed: 98,
    dmg: 34,
    shadowScale: 2.8,
    eyeColor: 0xff3b30,
    eyeOffsetY: 138,
    eyeScale: 1.25,
    eyeAlpha: 0.78,
    knockbackScale: 0.08,
    initialAttackTimer: [1.65, 0],
    floor: 6,
  },

  // Floor 7 (Act 2 Floor 1 — Trash Bin Hell)
  slime: {
    texture: 'mob-slime-f7',
    scale: 0.34,
    eliteScale: 0.42,
    originY: 0.9,
    isFloating: false,
    maxHp: ENEMY_ROLES.slime.maxHp,
    eliteMaxHp: ENEMY_ROLES.slime.eliteMaxHp,
    radius: ENEMY_ROLES.slime.radius,
    eliteRadius: ENEMY_ROLES.slime.eliteRadius,
    speed: ENEMY_ROLES.slime.speed,
    eliteSpeed: ENEMY_ROLES.slime.eliteSpeed,
    dmg: ENEMY_ROLES.slime.dmg,
    eliteDmg: ENEMY_ROLES.slime.eliteDmg,
    shadowScale: 0.85,
    eliteShadowScale: 1.05,
    eyeColor: 0x93c5fd,
    eyeOffsetY: 32,
    eyeScale: 0.42,
    eyeAlpha: 0.45,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.slime.knockbackScale,
    eliteKnockbackScale: ENEMY_ROLES.slime.eliteKnockbackScale,
    initialAttackTimer: [99, 0],
    floor: 7,
  },
  slimeMini: {
    texture: 'mob-slime-f7',
    scale: 0.21,
    originY: 0.9,
    isFloating: false,
    maxHp: ENEMY_ROLES.slimeMini.maxHp,
    radius: ENEMY_ROLES.slimeMini.radius,
    speed: ENEMY_ROLES.slimeMini.speed,
    dmg: ENEMY_ROLES.slimeMini.dmg,
    shadowScale: 0.5,
    eyeColor: 0x93c5fd,
    eyeOffsetY: 18,
    eyeScale: 0.28,
    eyeAlpha: 0.4,
    knockbackScale: ENEMY_ROLES.slimeMini.knockbackScale,
    initialAttackTimer: [99, 0],
    floor: 7,
  },
  tmpghost: {
    texture: 'mob-tmpghost-f7',
    scale: 0.34,
    originY: 0.5,
    isFloating: true,
    maxHp: ENEMY_ROLES.tmpghost.maxHp,
    radius: ENEMY_ROLES.tmpghost.radius,
    speed: ENEMY_ROLES.tmpghost.speed,
    dmg: ENEMY_ROLES.tmpghost.dmg,
    shadowScale: 0.52,
    eyeColor: 0x38bdf8,
    eyeOffsetY: 8,
    eyeScale: 0.4,
    eyeAlpha: 0.55,
    knockbackScale: ENEMY_ROLES.tmpghost.knockbackScale,
    initialAttackTimer: [1.8, 0.9],
    floor: 7,
  },
  'boss-f7': {
    texture: 'boss-f7',
    scale: 0.54,
    originY: 0.94,
    isFloating: false,
    maxHp: 8500,
    radius: 64,
    speed: 112,
    dmg: 24,
    shadowScale: 2.15,
    eyeColor: 0xffa726,
    eyeOffsetY: 108,
    eyeScale: 0.95,
    eyeAlpha: 0.65,
    knockbackScale: 0.14,
    initialAttackTimer: [1.7, 0],
    floor: 7,
  },

  // Floor 8 (Act 2 Floor 2 — Orphan Memory Hell)
  zombie8: {
    texture: 'mob-zombie-f8',
    scale: 0.36,
    eliteScale: 0.44,
    originY: 0.92,
    isFloating: false,
    maxHp: ENEMY_ROLES.zombie8.maxHp,
    eliteMaxHp: ENEMY_ROLES.zombie8.eliteMaxHp,
    radius: ENEMY_ROLES.zombie8.radius,
    eliteRadius: ENEMY_ROLES.zombie8.eliteRadius,
    speed: ENEMY_ROLES.zombie8.speed,
    eliteSpeed: ENEMY_ROLES.zombie8.eliteSpeed,
    dmg: ENEMY_ROLES.zombie8.dmg,
    eliteDmg: ENEMY_ROLES.zombie8.eliteDmg,
    shadowScale: 0.68,
    eliteShadowScale: 0.84,
    eyeColor: 0x67e8f9,
    eyeOffsetY: 36,
    eyeScale: 0.42,
    eyeAlpha: 0.52,
    eliteGoldTint: true,
    knockbackScale: ENEMY_ROLES.zombie8.knockbackScale,
    eliteKnockbackScale: ENEMY_ROLES.zombie8.eliteKnockbackScale,
    initialAttackTimer: [99, 0],
    floor: 8,
  },
  leak8: {
    texture: 'mob-leak-f8',
    scale: 0.34,
    originY: 0.88,
    isFloating: false,
    maxHp: ENEMY_ROLES.leak8.maxHp,
    radius: ENEMY_ROLES.leak8.radius,
    speed: ENEMY_ROLES.leak8.speed,
    dmg: ENEMY_ROLES.leak8.dmg,
    shadowScale: 0.78,
    eyeColor: 0x2dd4bf,
    eyeOffsetY: 16,
    eyeScale: 0.38,
    eyeAlpha: 0.48,
    knockbackScale: ENEMY_ROLES.leak8.knockbackScale,
    initialAttackTimer: [1.4, 0.8],
    floor: 8,
  },
  'boss-f8': {
    texture: 'boss-f8',
    scale: 0.64,
    originY: 0.94,
    isFloating: false,
    maxHp: 10800,
    radius: 62,
    speed: 118,
    dmg: 26,
    shadowScale: 2.15,
    eyeColor: 0xf43f5e,
    eyeOffsetY: 102,
    eyeScale: 0.96,
    eyeAlpha: 0.7,
    knockbackScale: 0.14,
    initialAttackTimer: [1.7, 0],
    floor: 8,
  },
}
