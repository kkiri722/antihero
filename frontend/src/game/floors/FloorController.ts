import type Phaser from 'phaser'
import type { AnyEnemyKind, ArenaHost, EnemyEntity, PillarEntity, ProjEntity } from '../arenaTypes.ts'

export interface FloorTheme {
  readonly fogFill: number
  readonly fogAlpha: number
  readonly groundMistTint: number
  readonly mistTint: number
  readonly entryRingTint: number
}

export interface BossHudMeta {
  readonly name: string
  readonly invulnerable: boolean
  readonly status: string | null
}

export interface EnemyDamageResult {
  readonly blocked: boolean
  readonly dmg: number
}

export interface FloorController {
  readonly floor: number
  readonly ownedEnemyKinds: readonly AnyEnemyKind[]
  readonly theme: FloorTheme
  preload(scene: Phaser.Scene): void
  init?(host: ArenaHost): void
  onRoomLoad(roomIndexInFloor: number, roomNum: number, host: ArenaHost): void
  update?(dt: number, nowSec: number, host: ArenaHost): void
  beginEnemyFrame?(host: ArenaHost): void
  updateEnemy(
    e: EnemyEntity,
    dt: number,
    dx: number,
    dy: number,
    dist: number,
    moveMult: number,
    host: ArenaHost
  ): void
  onEnemyPostClamp?(e: EnemyEntity, preX: number, preY: number, host: ArenaHost): void
  onProjectileStep?(p: ProjEntity, host: ArenaHost): 'keep' | 'reflected' | 'destroyed'
  onPillarHit?(p: ProjEntity, pil: PillarEntity, host: ArenaHost): boolean
  clampBounds?(x: number, y: number, r: number): { x: number; y: number }
  onEnemyDamage?(
    e: EnemyEntity,
    dmg: number,
    isDot: boolean,
    isShared: boolean,
    hitFromX: number | undefined,
    hitFromY: number | undefined,
    host: ArenaHost
  ): EnemyDamageResult
  onEnemyDeath?(e: EnemyEntity, host: ArenaHost): void
  suppressContactDamage?(e: EnemyEntity): boolean
  onCounterKey?(host: ArenaHost): boolean
  canClearRoom?(host: ArenaHost): boolean
  getBossMeta?(boss: EnemyEntity, host: ArenaHost): BossHudMeta | null
  clear(): void
  destroy(): void
}
