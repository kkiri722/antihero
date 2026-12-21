import { ENEMY_ROLES } from './enemyBehavior.ts'
import { FLOOR1_ROOMS } from './floor1Layout.ts'
import { FLOOR2_ROOMS } from './floor2Layout.ts'
import { FLOOR3_ROOMS } from './floor3Layout.ts'
import { FLOOR4_ROOMS } from './floor4Layout.ts'
import { FLOOR5_ROOMS } from './floor5Layout.ts'

export type AnyEnemyKind =
  | 'todo'
  | 'bat'
  | 'boss'
  | 'chain'
  | 'wisp'
  | 'boss-f2'
  | 'stake'
  | 'scarecrow'
  | 'tentacle'
  | 'boss-f3'
  | 'jiangshi'
  | 'butterfly'
  | 'parrot'
  | 'doppelganger'
  | 'boss-f4'
  | 'shadow'
  | 'jailer'
  | 'echo'
  | 'cage'
  | 'boss-f5'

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
  readonly floor: 1 | 2 | 3 | 4 | 5
}

export const ALL_FLOOR_ROOMS = [
  ...FLOOR1_ROOMS,
  ...FLOOR2_ROOMS,
  ...FLOOR3_ROOMS,
  ...FLOOR4_ROOMS,
  ...FLOOR5_ROOMS,
] as const
export const TOTAL_ROOMS = ALL_FLOOR_ROOMS.length
const ROOMS_PER_FLOOR = 3

export type FloorNumber = 1 | 2 | 3 | 4 | 5

export function isBossKind(kind: AnyEnemyKind): boolean {
  return kind === 'boss' || kind === 'boss-f2' || kind === 'boss-f3' || kind === 'boss-f4' || kind === 'boss-f5'
}

export function getFloorNumberForRoom(roomNum: number): FloorNumber {
  const clamped = Math.max(1, Math.min(TOTAL_ROOMS, roomNum))
  const n = Math.ceil(clamped / ROOMS_PER_FLOOR)
  if (n <= 1) return 1
  if (n === 2) return 2
  if (n === 3) return 3
  if (n === 4) return 4
  return 5
}

export function getRoomIndexInFloor(roomNum: number): number {
  return (Math.max(1, roomNum) - 1) % ROOMS_PER_FLOOR
}

export function isBossRoomNumber(roomNum: number): boolean {
  return roomNum >= 1 && roomNum <= TOTAL_ROOMS && roomNum % ROOMS_PER_FLOOR === 0
}

export function isFloorEntryRoom(roomNum: number): boolean {
  return roomNum >= 1 && roomNum <= TOTAL_ROOMS && (roomNum - 1) % ROOMS_PER_FLOOR === 0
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
    scale: 0.62,
    originY: 0.94,
    isFloating: false,
    maxHp: 3200,
    radius: 60,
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
  'boss-f2': {
    texture: 'boss-f2',
    scale: 0.62,
    originY: 0.94,
    isFloating: false,
    maxHp: 5400,
    radius: 60,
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
  'boss-f3': {
    texture: 'boss-f3',
    scale: 0.62,
    originY: 0.94,
    isFloating: false,
    maxHp: 7200,
    radius: 60,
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
  'boss-f4': {
    texture: 'boss-f4',
    scale: 0.62,
    originY: 0.94,
    isFloating: false,
    maxHp: 9000,
    radius: 60,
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
    maxHp: 320,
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
  'boss-f5': {
    texture: 'boss-f5',
    scale: 0.64,
    originY: 0.94,
    isFloating: false,
    maxHp: 11200,
    radius: 64,
    speed: 108,
    dmg: 24,
    shadowScale: 2.1,
    eyeColor: 0xffac1c,
    eyeOffsetY: 92,
    eyeScale: 1.0,
    eyeAlpha: 0.75,
    knockbackScale: 0.15,
    initialAttackTimer: [1.85, 0],
    floor: 5,
  },
}
