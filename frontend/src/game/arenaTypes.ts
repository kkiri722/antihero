import type Phaser from 'phaser'
import type {
  BatPhase,
  ButterflyPhase,
  ChainPhase,
  CheonnyeoPhase,
  EchoPhase,
  GeumgangPhase,
  JailerPhase,
  ParrotPhase,
  ScarecrowPhase,
  TentaclePhase,
  TmpGhostPhase,
  WispPhase,
} from './enemyBehavior.ts'
import type { AnyEnemyKind, SpawnableEnemyKind } from './enemyRegistry.ts'
import type { WaveSpawnSpec } from './floor1Layout.ts'
import type { RunConfig, SoulAxis } from './types.ts'

export type { AnyEnemyKind, SpawnableEnemyKind } from './enemyRegistry.ts'

export type BossWipeKind = 'f2_404_pulse' | 'f3_blank_erase' | 'f4_mirror_flash'

export interface EnemyEntity {
  id: number
  kind: AnyEnemyKind
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  eyeGlow: Phaser.GameObjects.Image
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  hp: number
  maxHp: number
  speed: number
  dmg: number
  elite: boolean
  burnTimer: number
  burnTick: number
  burnStacks: number
  staggerTimer: number
  attackTimer: number
  patternStep: number
  phaseSummoned: boolean
  phaseStage?: number
  bobOffset: number
  batPhase: BatPhase
  chainPhase?: ChainPhase
  wispPhase?: WispPhase
  scarecrowPhase?: ScarecrowPhase
  tentaclePhase?: TentaclePhase
  butterflyPhase?: ButterflyPhase
  parrotPhase?: ParrotPhase
  jailerPhase?: JailerPhase
  echoPhase?: EchoPhase
  cheonnyeoPhase?: CheonnyeoPhase
  geumgangPhase?: GeumgangPhase
  tmpGhostPhase?: TmpGhostPhase
  tmpGhostTargetX?: number
  tmpGhostTargetY?: number
  act2MarkTimer?: number
  armorBrokenTimer?: number
  linkedBrazierIndex?: number
  isRage?: boolean
  orbitDir: 1 | -1
  lungeDirX: number
  lungeDirY: number
  baseScale: number
  aimX?: number
  aimY?: number
  chainTelegraphTimer?: number
  wasInvulnerable?: boolean
  groggyTimer?: number
  immuneToastTimer?: number
  mirrorShieldHp?: number
  mirrorShieldMax?: number
  facingX?: number
  facingY?: number
  jiangshiShieldBroken?: boolean
}

export interface ProjEntity {
  sprite: Phaser.GameObjects.Image
  glow?: Phaser.GameObjects.Image
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  dmg: number
  life: number
  pierceLeft: number
  hitIds: Set<number>
  homing: boolean
  strongHoming?: boolean
  heavy: boolean
  subAxis: SoulAxis
  fromEnemy: boolean
  bounceLeft?: number
  isMainVolley?: boolean
  isReflected?: boolean
  clearsEnemyOrbs?: boolean
  reflectsEnemyOrbs?: boolean
  isFirewallWave?: boolean
  sysBurstOnHit?: boolean
  waveTrailTick?: number
  pullRadius?: number
  isPrimary?: boolean
  mirrorBouncesLeft?: number
  isParryTarget?: boolean
  isReflectedWaste?: boolean
  spinRate?: number
  bouncesLeft?: number
}

export interface PillarEntity {
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  rx: number
  ry: number
  blocksProjectiles: boolean
  isMirror?: boolean
  orbiting?: boolean
  orbitAngle?: number
}

export interface HazardZone {
  g: Phaser.GameObjects.Graphics
  decal?: Phaser.GameObjects.Image
  vortex?: Phaser.GameObjects.Image
  label?: Phaser.GameObjects.Text
  x: number
  y: number
  w: number
  h: number
  kind: 'slow' | 'seal' | 'sinkhole'
  life: number
  maxLife: number
  tickTimer?: number
  isUlt?: boolean
  explodeDmg?: number
  explodeRadius?: number
}

export interface TurretEntity {
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  ring?: Phaser.GameObjects.Image
  x: number
  y: number
  life: number
  fireCd: number
  shotCount: number
  isMini?: boolean
  isUlt?: boolean
}

export interface EmberMote {
  obj: Phaser.GameObjects.Arc
  baseX: number
  y: number
  vy: number
  phase: number
  amp: number
}

export interface PendingWave {
  triggerEnemies: number
  triggerTime: number
  spawns: readonly (
    | { readonly kind: SpawnableEnemyKind; readonly x: number; readonly y: number; readonly elite: boolean }
    | WaveSpawnSpec
  )[]
}

export interface ArenaHost {
  readonly scene: Phaser.Scene
  readonly enemies: EnemyEntity[]
  readonly projectiles: ProjEntity[]
  readonly pillars: PillarEntity[]
  readonly zones: HazardZone[]
  readonly telegraphGfx: Phaser.GameObjects.Graphics
  readonly heroX: number
  readonly heroY: number
  readonly prevHeroX: number
  readonly aimX: number
  readonly aimY: number
  readonly dashTimer: number
  readonly runEnded: boolean
  readonly roomPaused: boolean
  readonly floorIntroPaused: boolean
  readonly pendingPortalCount: number
  readonly bossBarrierCooldown: number
  readonly bossWipe: { readonly boss: EnemyEntity; readonly kind: BossWipeKind } | null
  readonly mainAxis: SoulAxis
  readonly profileMode: RunConfig['profile']['mode']
  readonly profileAxes: RunConfig['profile']['axes']
  readonly currentRoom: number
  readonly nowMs: number
  setHeroPos(x: number, y: number): void
  damageEnemy?(e: EnemyEntity, rawDmg: number, knockX?: number, knockY?: number): void
  healHero(amount: number): void
  spawnHealOrb?(x: number, y: number, healAmount?: number, lifeSec?: number): void
  grantIFrame(minSec: number): void
  grantWarpHaste(sec: number): void
  setBossBarrierCooldown(sec: number): void
  setBossBanner(msg: string, durationSec: number): void
  spawnEnemy(kind: AnyEnemyKind, x: number, y: number, elite: boolean): void
  spawnPortalEnemy(kind: SpawnableEnemyKind, x: number, y: number, elite: boolean): void
  spawnEnemyOrb(
    x: number,
    y: number,
    vx: number,
    vy: number,
    dmg: number,
    scale?: number,
    mirrorBouncesLeft?: number
  ): void
  spawnPillar(
    x: number,
    y: number,
    tex: string,
    blocksProjectiles?: boolean,
    isMirror?: boolean,
    orbiting?: boolean
  ): void
  spawnSlowZone(x: number, y: number, w: number, h: number): void
  pushZone(zone: HazardZone): void
  spawnRing(x: number, y: number, tint: number, radius: number): void
  spawnLightFlash(x: number, y: number, tint: number, scale: number, durationMs: number): void
  spawnFloatingText(x: number, y: number, text: string, color: string, durationMs?: number): void
  damageHero(dmg: number): void
  penalizeHero?(fraction: number, fatal: boolean): void
  restoreEnemyTint(e: EnemyEntity): void
  clampHero(): void
  startBossMapWipe(boss: EnemyEntity, kind: BossWipeKind, onDetonate: () => void): void
  shakeCamera(duration: number, intensity: number): void
  redrawDynamicDarkness(
    fillHex: number,
    fillAlpha: number,
    lights: readonly { readonly x: number; readonly y: number; readonly radius: number }[]
  ): void
  setSoulIsolated(isolated: boolean, cageX?: number, cageY?: number): void
  triggerHitstop(sec: number): void
  setNotice(msg: string, durationSec: number): void
  readonly raidMechanicActive: boolean
  startKeySequenceGimmick(opts: {
    title: string
    length: number
    durationSec: number
    onSuccess: () => void
    onFail: () => void
  }): void
  startJustSpaceCounter(opts: {
    title: string
    boss: EnemyEntity
    durationSec: number
    windowSec: number
    onSuccess: () => void
    onFail: () => void
  }): void
  spawnShockwaveRing(x: number, y: number, maxRadius: number, speed: number, dmg: number, tint: number): void
  clearEnemyProjectiles(): void
  spawnSpecialEnemyProj?(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      texture: string
      dmg: number
      scale: number
      radius: number
      life?: number
      isParryTarget?: boolean
      spinRate?: number
      bouncesLeft?: number
      mirrorBouncesLeft?: number
      tint?: number
    }
  ): ProjEntity
  getAct2TelegraphDuration?(baseSec: number): number
  getAct2GimmickDmgMult?(): number
  readonly hasTxTraceEcho?: boolean
  readonly activeParryWindow?: boolean
  readonly isFHeld?: boolean
  killHeroInstant?(reason: string): void
}
