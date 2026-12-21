import Phaser from 'phaser'
import {
  ENEMY_ROLES,
  computeTodoStep,
  stepBatAI,
  stepChainAI,
  stepScarecrowAI,
  stepTentacleAI,
  stepWispAI,
  type BatPhase,
  type ChainPhase,
  type ScarecrowPhase,
  type TentaclePhase,
  type WispPhase,
} from './enemyBehavior'
import type { GameEventBus } from './EventBus'
import {
  ARENA,
  FLOOR1_ROOMS,
  HERO_SPAWN,
  PILLAR_COLLIDER,
  WORLD_H,
  WORLD_W,
  type WaveSpawnSpec,
} from './floor1Layout'
import { FLOOR2_ROOMS, type CollapseTileSpec, type WarpPairSpec } from './floor2Layout'
import { FLOOR3_ROOMS, type FogCloudSpec, type InkPoolSpec } from './floor3Layout'
import { DesktopInputAdapter } from './InputAdapter'
import { playSound } from './sound'
import { SoulDriftTracker } from './SoulDriftTracker'
import {
  AXIS_META,
  DUO_SYNERGY_META,
  type BrandChoice,
  type DuoSynergyId,
  type RunConfig,
  type SoulAxis,
} from './types'

const ALL_ROOMS = [...FLOOR1_ROOMS, ...FLOOR2_ROOMS, ...FLOOR3_ROOMS]
const TOTAL_ROOMS = ALL_ROOMS.length

const FOG_W = 1024
const FOG_H = 576
const FOG_COLS = 32
const FOG_ROWS = 18

const HERO_SCALE = 0.34
const SOUL_SCALE = 0.26

type AnyEnemyKind =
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
type SpawnableEnemyKind = 'todo' | 'bat' | 'chain' | 'wisp' | 'scarecrow' | 'tentacle'

interface EnemyEntity {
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
  orbitDir: 1 | -1
  lungeDirX: number
  lungeDirY: number
  baseScale: number
  aimX?: number
  aimY?: number
  chainTelegraphTimer?: number
}

interface InkPoolEntity {
  sprite: Phaser.GameObjects.Image
  g: Phaser.GameObjects.Graphics
  x: number
  y: number
  radius: number
  state: 'idle' | 'warning'
  timer: number
  cooldown: number
}

interface FogCloudEntity {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  baseScale: number
  disperseTimer: number
  phase: number
  temp?: boolean
}

interface CollapseTileEntity {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  size: number
  state: 'intact' | 'cracking' | 'hole'
  timer: number
  temp?: boolean
}

interface WarpPadEntity {
  id: string
  pairId: string
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Graphics
  x: number
  y: number
  radius: number
  color: number
  targetX: number
  targetY: number
  cooldown: number
  cooldownMax: number
}

interface ProjEntity {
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
  heavy: boolean
  subAxis: SoulAxis
  fromEnemy: boolean
  bounceLeft?: number
  isMainVolley?: boolean
  isReflected?: boolean
  clearsEnemyOrbs?: boolean
  pullRadius?: number
  isPrimary?: boolean
}

interface PillarEntity {
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  rx: number
  ry: number
  blocksProjectiles: boolean
}

interface HazardZone {
  g: Phaser.GameObjects.Graphics
  decal?: Phaser.GameObjects.Image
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

interface TurretEntity {
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  life: number
  fireCd: number
  shotCount: number
  isMini?: boolean
}

interface EmberMote {
  obj: Phaser.GameObjects.Arc
  baseX: number
  y: number
  vy: number
  phase: number
  amp: number
}

interface PendingWave {
  triggerEnemies: number
  triggerTime: number
  spawns: readonly ({ readonly kind: SpawnableEnemyKind; readonly x: number; readonly y: number; readonly elite: boolean } | WaveSpawnSpec)[]
}

export class HellArenaScene extends Phaser.Scene {
  private readonly cfg: RunConfig
  private readonly bus: GameEventBus
  private readonly tracker: SoulDriftTracker
  private readonly initialMain: SoulAxis

  private inputAdapter!: DesktopInputAdapter
  private arenaBg!: Phaser.GameObjects.Image
  private hero!: Phaser.GameObjects.Sprite
  private heroShadow!: Phaser.GameObjects.Image
  private heroEyeGlow!: Phaser.GameObjects.Image
  private soulSprite?: Phaser.GameObjects.Image
  private soulShadow?: Phaser.GameObjects.Image
  private soulGlow?: Phaser.GameObjects.Image

  private groundMistLayer!: Phaser.GameObjects.TileSprite
  private mistLayer!: Phaser.GameObjects.TileSprite
  private heroLanternGlow!: Phaser.GameObjects.Image
  private fogRT!: Phaser.GameObjects.RenderTexture
  private fogBrush!: Phaser.GameObjects.Image
  private fogStamp!: Phaser.GameObjects.Image
  private offscreenGfx!: Phaser.GameObjects.Graphics
  private telegraphGfx!: Phaser.GameObjects.Graphics
  private turretLinkGfx!: Phaser.GameObjects.Graphics
  private warpLinkGfx!: Phaser.GameObjects.Graphics
  private bossF2TetherGfx!: Phaser.GameObjects.Graphics
  private bossVignetteGfx!: Phaser.GameObjects.Graphics
  private exitBeacon?: Phaser.GameObjects.Image
  private embers: EmberMote[] = []
  private collapseTiles: CollapseTileEntity[] = []
  private warpPads: WarpPadEntity[] = []
  private inkPools: InkPoolEntity[] = []
  private fogClouds: FogCloudEntity[] = []
  private explored = new Uint8Array(FOG_COLS * FOG_ROWS)
  private lastRevealX = -9999
  private lastRevealY = -9999

  private camFocusX = WORLD_W / 2
  private camFocusY = 660

  private heroX = WORLD_W / 2
  private heroY = 820
  private heroFacingRight = true
  private soulX = WORLD_W / 2 - 36
  private soulY = 770
  private heroHp = 100
  private heroMaxHp = 100
  private heroShield = 0
  private iFrameTimer = 0
  private dashTimer = 0
  private dashCd = 0
  private dashDirX = 1
  private dashDirY = 0
  private fireCd = 0
  private shotCount = 0
  private soulCd = 0
  private soulCdMax = 4.2
  private awakening = 0
  private actionPoseTimer = 0
  private actionFrame = 0
  private hitstopTimer = 0
  private walkBob = 0
  private dustTimer = 0
  private roomElapsed = 0
  private roomPaused = false
  private runEnded = false

  // Stat modifiers from brands & traits
  private dmgMult = 1.0
  private fireRateMult = 1.0
  private moveSpeedMult = 1.0
  private dashCdMult = 1.0
  private soulCdMult = 1.0
  private critBonus = 0
  private hasCorrosionTrait = false
  private hasDustDashTrait = false
  private dustHasteTimer = 0
  private hasLowStarBossTrait = false
  private hasHighStarOrbTrait = false
  private hasOpenIssueCdTrait = false
  private hasOpenIssueShellTrait = false
  private hasShortReadmeCritTrait = false
  private hasShortReadmeCloseTrait = false
  private hasNoLicenseSlowTrait = false
  private hasNoLicenseBurstTrait = false
  private roomBurstTimer = 0

  private mainAxis: SoulAxis
  private subAxis: SoulAxis
  private currentRoom = 1
  private enemies: EnemyEntity[] = []
  private projectiles: ProjEntity[] = []
  private pillars: PillarEntity[] = []
  private zones: HazardZone[] = []
  private turrets: TurretEntity[] = []
  private pendingWaves: PendingWave[] = []
  private portalTimers: Phaser.Time.TimerEvent[] = []
  private portalObjects: Phaser.GameObjects.GameObject[] = []
  private pendingPortalCount = 0
  private nextEnemyId = 1
  private kills = 0
  private runStartMs = 0
  private commitIndex = 0
  private hudEmitTimer = 0
  private commitBubble: string | null = null
  private commitBubbleTimer = 0
  private shieldFileBubble: string | null = null
  private shieldFileTimer = 0
  private evolvedNotice: string | null = null
  private evolvedTimer = 0
  private bossBanner: string | null = null
  private bossBannerTimer = 0
  private fogClearedForRoom = false
  private bossRewardClaimed = false
  private feVolleyHitCount = 0
  private beDroneTimer = 0
  private turretLinkTick = 0
  private sysShieldRegenTimer = 0
  private roomAdvanceTimer: Phaser.Time.TimerEvent | null = null
  private feUltTimers: Phaser.Time.TimerEvent[] = []
  private sysOrbitTimer = 0
  private sysOrbitAngle = 0
  private sysOrbitTick = 0
  private sysOrbitSprites: Phaser.GameObjects.Image[] = []
  private sysUltTimer = 0
  private sysUltAuraGfx!: Phaser.GameObjects.Graphics

  constructor(cfg: RunConfig, bus: GameEventBus) {
    super('HellArenaScene')
    this.cfg = cfg
    this.bus = bus
    this.mainAxis = cfg.mainAxis
    this.subAxis = cfg.subAxis
    this.initialMain = cfg.mainAxis
    this.tracker = new SoulDriftTracker(cfg.profile.axes, cfg.mainAxis)
  }

  preload(): void {
    this.load.image('arena-f1', '/game/arenas/floor1-arena.webp')
    this.load.spritesheet('hero-front', '/game/sprites/hero-walk-front.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-back', '/game/sprites/hero-walk-back.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-action', '/game/sprites/hero-action.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.image('soul', '/game/sprites/soul-companion.webp')
    this.load.image('proj-talisman', '/game/fx/talisman-proj.webp')
    this.load.image('turret-be', '/game/props/turret-be.webp')
    this.load.image('pillar-f1', '/game/props/pillar-f1.webp')
    this.load.image('mob-todo', '/game/sprites/mob-todo.webp')
    this.load.image('mob-bat', '/game/sprites/mob-bat.webp')
    this.load.image('boss-f1', '/game/sprites/boss-f1.webp')
    this.load.image('tex-fog-wisps', '/game/textures/fog-wisps.webp')
    this.load.image('tex-decal-leak', '/game/textures/decal-leak.webp')
    this.load.image('tex-card-hanji', '/game/textures/card-hanji.webp')
    this.load.image('fx-stamp-ring', '/game/fx/decal-stamp-ring-f3.webp')
    this.load.image('tex-inkpool', '/game/textures/decal-inkpool-f3.webp')
    this.load.image('tex-inkpool-active', '/game/textures/decal-inkpool-f3-active.webp')
    // Floor 2 assets
    this.load.image('arena-f2', '/game/arenas/floor2-arena.webp')
    this.load.image('mob-chain-f2', '/game/sprites/mob-chain-f2.webp')
    this.load.image('mob-wisp-f2', '/game/sprites/mob-wisp-f2.webp')
    this.load.image('boss-f2', '/game/sprites/boss-f2.webp')
    this.load.image('pillar-f2', '/game/props/pillar-f2.webp')
    this.load.image('tile-collapse-f2', '/game/fx/tile-collapse-f2.webp')
    this.load.image('tile-collapse-f2-cracked', '/game/fx/tile-collapse-f2-cracked.webp')
    this.load.image('tile-collapse-f2-hole', '/game/fx/tile-collapse-f2-hole.webp')
    this.load.image('tile-warp-f2', '/game/fx/tile-warp-f2.webp')
    this.load.image('tile-warp-f2-active', '/game/fx/tile-warp-f2-active.webp')
    // Floor 3 assets
    this.load.image('arena-f3', '/game/arenas/floor3-arena.webp')
    this.load.image('mob-scarecrow-f3', '/game/sprites/mob-scarecrow-f3.webp')
    this.load.image('mob-tentacle-f3', '/game/sprites/mob-tentacle-f3.webp')
    this.load.image('boss-f3', '/game/sprites/boss-f3.webp')
    this.load.image('pillar-f3', '/game/props/pillar-f3.webp')
    this.load.image('pillar-f3-broken', '/game/props/pillar-f3-broken.webp')
    this.load.image('fx-fog-f3', '/game/fx/fx-fog-f3.webp')
  }

  create(): void {
    this.createProceduralTextures()
    this.initStatsFromProfile()

    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H)
    this.cameras.main.setZoom(1.15)

    this.arenaBg = this.add.image(WORLD_W / 2, WORLD_H / 2, 'arena-f1').setDisplaySize(WORLD_W, WORLD_H).setDepth(0)

    this.anims.create({
      key: 'walk-front',
      frames: this.anims.generateFrameNumbers('hero-front', { start: 0, end: 3 }),
      frameRate: 9,
      repeat: -1,
    })
    this.anims.create({
      key: 'walk-back',
      frames: this.anims.generateFrameNumbers('hero-back', { start: 0, end: 3 }),
      frameRate: 9,
      repeat: -1,
    })

    this.heroShadow = this.add.image(this.heroX, this.heroY, 'fx-shadow').setDepth(10).setScale(0.78, 0.45).setAlpha(0.55)
    this.hero = this.add.sprite(this.heroX, this.heroY, 'hero-front', 0).setOrigin(0.5, 0.94).setScale(HERO_SCALE).setDepth(20)
    this.heroEyeGlow = this.add.image(this.heroX, this.heroY - 42, 'fx-glow').setDepth(32).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffac1c).setScale(0.38).setAlpha(0.28)

    if (this.cfg.profile.mode !== 'solo') {
      this.soulShadow = this.add.image(this.soulX, this.soulY + 32, 'fx-shadow').setDepth(10).setScale(0.42, 0.24).setAlpha(0.32)
      this.soulGlow = this.add.image(this.soulX, this.soulY, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(AXIS_META[this.mainAxis].tint).setScale(0.78).setAlpha(0.38)
      this.soulSprite = this.add.image(this.soulX, this.soulY, 'soul').setScale(SOUL_SCALE).setTint(this.mixTint(AXIS_META[this.mainAxis].tint)).setDepth(21)
    }

    // 2-Layer parallax mist + exploration Fog-of-War RenderTexture
    this.groundMistLayer = this.add
      .tileSprite(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 'tex-fog-wisps')
      .setDepth(7)
      .setAlpha(0.14)
      .setTint(0x4c6284)

    this.exitBeacon = this.add
      .image(WORLD_W / 2, ARENA.minY + 12, 'fx-glow')
      .setDepth(9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf5c542)
      .setScale(2.8, 1.35)
      .setAlpha(0)

    this.turretLinkGfx = this.add.graphics().setDepth(28)
    this.warpLinkGfx = this.add.graphics().setDepth(6)
    this.bossF2TetherGfx = this.add.graphics().setDepth(26)
    this.sysUltAuraGfx = this.add.graphics().setDepth(33)

    this.fogRT = this.add.renderTexture(0, 0, FOG_W, FOG_H).setOrigin(0, 0).setScale(2).setDepth(42)
    this.fogBrush = this.make.image({ key: 'fx-fog-brush', add: false }).setOrigin(0.5)
    this.fogStamp = this.make.image({ key: 'tex-fog-wisps', add: false }).setOrigin(0, 0).setAlpha(0.16)

    // Warm lantern glow carving contrast out of cool fog
    this.heroLanternGlow = this.add
      .image(this.heroX, this.heroY - 28, 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xffb347)
      .setScale(2.0)
      .setAlpha(0.24)

    // Subtle floating embers / ash motes across arena
    this.embers = []
    for (let i = 0; i < 24; i++) {
      const ex = ARENA.minX + Math.random() * (ARENA.maxX - ARENA.minX)
      const ey = ARENA.minY + Math.random() * (ARENA.maxY - ARENA.minY)
      const isAmber = i % 3 !== 0
      const obj = this.add
        .circle(ex, ey, isAmber ? 2.1 : 1.7, isAmber ? 0xffac1c : 0xcbd5e1, isAmber ? 0.55 : 0.28)
        .setDepth(43)
      this.embers.push({
        obj,
        baseX: ex,
        y: ey,
        vy: 14 + Math.random() * 20,
        phase: Math.random() * Math.PI * 2,
        amp: 10 + Math.random() * 14,
      })
    }

    this.mistLayer = this.add
      .tileSprite(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 'tex-fog-wisps')
      .setDepth(44)
      .setAlpha(0.1)
      .setTint(0x93afd4)

    this.bossVignetteGfx = this.add.graphics().setScrollFactor(0).setDepth(45)
    this.telegraphGfx = this.add.graphics().setDepth(32)
    this.offscreenGfx = this.add.graphics().setDepth(46)

    this.inputAdapter = new DesktopInputAdapter(this)
    const cleanup = () => {
      this.clearEntities()
      this.inputAdapter?.destroy()
      this.fogBrush?.destroy()
      this.fogStamp?.destroy()
      this.turretLinkGfx?.destroy()
      this.sysUltAuraGfx?.destroy()
      this.bossVignetteGfx?.destroy()
      for (const m of this.embers) m.obj.destroy()
      this.embers = []
    }
    this.events.once('shutdown', cleanup)
    this.events.once('destroy', cleanup)

    this.runStartMs = this.time.now
    this.loadRoom(1)
    this.emitHud()
  }

  applyBrandChoice(choice: BrandChoice): void {
    const prevDuos = this.cfg.profile.mode !== 'solo' ? this.tracker.getActiveDuos(this.mainAxis) : []
    const res = this.tracker.applyBrand(choice, this.mainAxis)
    const nextDuos = this.cfg.profile.mode !== 'solo' ? this.tracker.getActiveDuos(this.mainAxis) : []
    const newDuos = nextDuos.filter((id) => !prevDuos.includes(id))

    if (choice.isBossBonus) {
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 25)
    }

    if (choice.statKey === 'evolution') {
      if (choice.axis === 'frontend' && !res.isMainSkill) {
        if (res.newLevel === 1) this.fireRateMult += 0.2
        if (res.newLevel === 3) this.critBonus += 0.15
      } else if (choice.axis === 'backend' && !res.isMainSkill) {
        if (res.newLevel === 1) this.dmgMult += 0.18
        if (res.newLevel === 3) this.soulCdMult = Math.max(0.45, this.soulCdMult - 0.2)
      } else if (choice.axis === 'system' && !res.isMainSkill) {
        if (res.newLevel === 1) {
          this.heroMaxHp += 15
          this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 15)
          this.heroShield = Math.min(3, this.heroShield + 1)
        } else if (res.newLevel === 2) {
          this.moveSpeedMult += 0.12
        }
      }
    } else if (choice.statKey === 'fire_rate') {
      this.fireRateMult += choice.value
      if (choice.currentLevel >= 3) this.critBonus += 0.08
    } else if (choice.statKey === 'damage') {
      this.dmgMult += choice.value
    } else if (choice.statKey === 'dash_cd') {
      this.dashCdMult = Math.max(0.45, this.dashCdMult - choice.value)
      this.moveSpeedMult += 0.08
    } else if (choice.statKey === 'soul_cd') {
      this.soulCdMult = Math.max(0.45, this.soulCdMult - choice.value)
      if (choice.axis === 'data') {
        const healAmt = choice.currentLevel >= 3 ? 25 : 12
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + healAmt)
      }
    } else if (choice.statKey === 'move_speed') {
      this.moveSpeedMult += choice.value
      this.dashCdMult = Math.max(0.45, this.dashCdMult - 0.12)
    } else if (choice.statKey === 'heal') {
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + choice.value)
    } else if (choice.statKey === 'shield') {
      this.heroShield = Math.min(3, this.heroShield + choice.value)
      const healAmt = choice.currentLevel >= 3 ? 30 : 15
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + healAmt)
    } else if (choice.statKey === 'crit') {
      this.critBonus += choice.value
    }

    if (newDuos.length > 0 && this.cfg.profile.mode !== 'solo') {
      const names = newDuos.map((id) => DUO_SYNERGY_META[id].name).join(' · ')
      this.evolvedNotice = `⚡ 듀오 시너지 각성! ${names}`
      this.evolvedTimer = 4.0
      this.spawnRing(this.heroX, this.heroY - 26, AXIS_META[choice.axis].tint, 185)
      this.spawnLightFlash(this.heroX, this.heroY - 26, AXIS_META[choice.axis].tint, 2.8, 320)
    } else if (res.evolved && this.cfg.profile.mode !== 'solo') {
      const meta = AXIS_META[choice.axis]
      this.evolvedNotice = `⚡ ${meta.label} Lv.${res.newLevel} 각성! ${choice.title}`
      this.evolvedTimer = 3.4
      this.spawnRing(this.heroX, this.heroY - 26, meta.tint, 150)
      this.spawnLightFlash(this.heroX, this.heroY - 26, meta.tint, 2.2, 260)
    } else if (choice.isBossBonus && this.cfg.profile.mode !== 'solo') {
      const meta = AXIS_META[choice.axis]
      this.evolvedNotice = `보스 돌파 강화 · ${meta.label} ${choice.title}`
      this.evolvedTimer = 3.0
    }

    this.roomPaused = false
    if (this.currentRoom < TOTAL_ROOMS) {
      this.loadRoom(this.currentRoom + 1)
    } else {
      this.bossRewardClaimed = true
      this.finishRun(true)
      return
    }
    this.emitHud()
  }

  private getAxisLevels() {
    if (this.cfg.profile.mode === 'solo') {
      return { frontend: 0, backend: 0, data: 0, system: 0 }
    }
    return this.tracker.getAxisLevels(this.mainAxis)
  }

  private hasDuo(id: DuoSynergyId): boolean {
    if (this.cfg.profile.mode === 'solo') return false
    return this.tracker.getActiveDuos(this.mainAxis).includes(id)
  }

  private mixTint(hex: number): number {
    const r = Math.min(255, ((hex >> 16) & 255) + 85)
    const g = Math.min(255, ((hex >> 8) & 255) + 85)
    const b = Math.min(255, (hex & 255) + 85)
    return (r << 16) | (g << 8) | b
  }

  private updateSoulTint(): void {
    const color = AXIS_META[this.mainAxis].tint
    this.soulGlow?.setTint(color)
    this.soulSprite?.setTint(this.mixTint(color))
  }

  private initStatsFromProfile(): void {
    const p = this.cfg.profile
    this.heroMaxHp = p.max_hp
    this.heroHp = p.max_hp
    this.soulCdMult = p.base_cooldown_mult
    this.critBonus = p.crit_chance

    if (p.mode === 'solo') {
      this.fireRateMult = 1.25
      this.dashCdMult = 0.85
    }
    const inv = this.cfg.invertTraits
    for (const tr of p.traits) {
      if (tr.id === 'stale_90d') {
        if (!inv) this.hasCorrosionTrait = true
        else this.hasDustDashTrait = true
      } else if (tr.id === 'low_stars') {
        if (!inv) this.hasLowStarBossTrait = true
      } else if (tr.id === 'high_stars') {
        if (inv) this.hasHighStarOrbTrait = true
      } else if (tr.id === 'open_issues') {
        if (!inv) this.hasOpenIssueCdTrait = true
        else this.hasOpenIssueShellTrait = true
      } else if (tr.id === 'short_readme') {
        if (!inv) this.hasShortReadmeCritTrait = true
        else this.hasShortReadmeCloseTrait = true
      } else if (tr.id === 'no_license') {
        if (!inv) this.hasNoLicenseSlowTrait = true
        else this.hasNoLicenseBurstTrait = true
      }
    }
    if (this.hasShortReadmeCritTrait) this.critBonus += 0.1
    if (p.is_pureblood && p.mode !== 'solo') {
      this.dmgMult += 0.12
      this.soulCdMult = Math.max(0.55, this.soulCdMult - 0.1)
    }
  }

  private createProceduralTextures(): void {
    if (!this.textures.exists('fx-shadow')) {
      const c = document.createElement('canvas')
      c.width = 96
      c.height = 48
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(48, 24, 4, 48, 24, 46)
      g.addColorStop(0, 'rgba(0,0,0,0.82)')
      g.addColorStop(1, 'rgba(0,0,0,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 96, 48)
      this.textures.addCanvas('fx-shadow', c)
    }
    if (!this.textures.exists('fx-glow')) {
      const c = document.createElement('canvas')
      c.width = 128
      c.height = 128
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(64, 64, 2, 64, 64, 62)
      g.addColorStop(0, 'rgba(255,255,255,0.95)')
      g.addColorStop(0.4, 'rgba(255,255,255,0.35)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 128, 128)
      this.textures.addCanvas('fx-glow', c)
    }
    if (!this.textures.exists('fx-enemy-orb')) {
      const c = document.createElement('canvas')
      c.width = 36
      c.height = 36
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(18, 18, 2, 18, 18, 16)
      g.addColorStop(0, '#FFF5D6')
      g.addColorStop(0.45, '#F59E0B')
      g.addColorStop(0.8, '#E63946')
      g.addColorStop(1, 'rgba(230,57,70,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 36, 36)
      this.textures.addCanvas('fx-enemy-orb', c)
    }
    if (!this.textures.exists('fx-fog-brush')) {
      const c = document.createElement('canvas')
      c.width = 320
      c.height = 320
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(160, 160, 32, 160, 160, 158)
      g.addColorStop(0, 'rgba(255,255,255,1)')
      g.addColorStop(0.55, 'rgba(255,255,255,0.88)')
      g.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 320, 320)
      this.textures.addCanvas('fx-fog-brush', c)
    }
  }

  private clearEntities(): void {
    if (this.roomAdvanceTimer) {
      this.roomAdvanceTimer.remove(false)
      this.roomAdvanceTimer = null
    }
    for (const tm of this.feUltTimers) tm.remove(false)
    this.feUltTimers = []
    this.sysOrbitTimer = 0
    for (const sp of this.sysOrbitSprites) sp.destroy()
    this.sysOrbitSprites = []
    this.sysUltTimer = 0
    this.sysUltAuraGfx?.clear()
    for (const tm of this.portalTimers) tm.remove(false)
    this.portalTimers = []
    for (const po of this.portalObjects) po.destroy()
    this.portalObjects = []
    this.pendingPortalCount = 0
    this.pendingWaves = []

    for (const e of this.enemies) {
      e.sprite.destroy()
      e.shadow.destroy()
      e.eyeGlow.destroy()
    }
    this.enemies = []
    for (const p of this.projectiles) {
      p.sprite.destroy()
      p.glow?.destroy()
    }
    this.projectiles = []
    for (const pil of this.pillars) {
      pil.sprite.destroy()
      pil.shadow.destroy()
      pil.glow.destroy()
    }
    this.pillars = []
    for (const z of this.zones) {
      z.g.destroy()
      z.decal?.destroy()
      z.label?.destroy()
    }
    this.zones = []
    for (const t of this.turrets) {
      t.sprite.destroy()
      t.shadow.destroy()
      t.glow.destroy()
    }
    this.turrets = []
    for (const ct of this.collapseTiles) ct.sprite.destroy()
    this.collapseTiles = []
    for (const wp of this.warpPads) {
      wp.sprite.destroy()
      wp.glow.destroy()
      wp.ring.destroy()
    }
    this.warpPads = []
    for (const ip of this.inkPools) {
      ip.sprite.destroy()
      ip.g.destroy()
    }
    this.inkPools = []
    for (const fc of this.fogClouds) fc.sprite.destroy()
    this.fogClouds = []
    this.turretLinkGfx?.clear()
    this.warpLinkGfx?.clear()
    this.bossF2TetherGfx?.clear()
    this.bossVignetteGfx?.clear()
    this.telegraphGfx?.clear()
    this.offscreenGfx?.clear()
    if (this.exitBeacon) {
      this.tweens.killTweensOf(this.exitBeacon)
      this.exitBeacon.setAlpha(0)
    }
  }

  private resetFogForRoom(roomNum: number): void {
    this.explored.fill(0)
    this.fogClearedForRoom = false
    this.lastRevealX = -9999
    this.lastRevealY = -9999

    this.tweens.killTweensOf(this.fogRT)
    this.fogRT.setAlpha(1)
    this.fogRT.clear()
    const isFloor3 = roomNum >= 7
    const isFloor2 = roomNum >= 4 && roomNum <= 6
    this.fogRT.fill(isFloor3 ? 0x16171a : isFloor2 ? 0x12060a : 0x060911, isFloor3 ? 0.72 : isFloor2 ? 0.84 : 0.86)

    // Stamp subtle cloud grain across the unexplored fog layer (4x2 covering 1024x576)
    this.fogStamp.setDisplaySize(256, 288)
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        this.fogRT.draw(this.fogStamp, gx * 256, gy * 288)
      }
    }

    this.revealFogAt(this.heroX, this.heroY - 20, 1.0)
    if (roomNum === 3 || roomNum === 6 || roomNum === 9) {
      // Open the central boss arena while keeping eerie smog hugging the four corners
      this.revealFogAt(WORLD_W / 2, 620, 2.2)
    }
  }

  private revealFogAt(worldX: number, worldY: number, scale: number): void {
    this.fogBrush.setScale(scale)
    this.fogRT.erase(this.fogBrush, worldX / 2, worldY / 2)
    this.lastRevealX = worldX
    this.lastRevealY = worldY
    this.markExplored(worldX, worldY, 260 * scale)
  }

  private markExplored(worldX: number, worldY: number, radius: number): void {
    const cellW = WORLD_W / FOG_COLS
    const cellH = WORLD_H / FOG_ROWS
    const r2 = radius * radius
    const cMin = Math.max(0, Math.floor((worldX - radius) / cellW))
    const cMax = Math.min(FOG_COLS - 1, Math.floor((worldX + radius) / cellW))
    const rMin = Math.max(0, Math.floor((worldY - radius) / cellH))
    const rMax = Math.min(FOG_ROWS - 1, Math.floor((worldY + radius) / cellH))
    for (let r = rMin; r <= rMax; r++) {
      const cy = (r + 0.5) * cellH
      for (let c = cMin; c <= cMax; c++) {
        const cx = (c + 0.5) * cellW
        if ((cx - worldX) ** 2 + (cy - worldY) ** 2 <= r2) {
          this.explored[r * FOG_COLS + c] = 1
        }
      }
    }
  }

  private isExplored(worldX: number, worldY: number): boolean {
    const c = Phaser.Math.Clamp(Math.floor((worldX / WORLD_W) * FOG_COLS), 0, FOG_COLS - 1)
    const r = Phaser.Math.Clamp(Math.floor((worldY / WORLD_H) * FOG_ROWS), 0, FOG_ROWS - 1)
    return this.explored[r * FOG_COLS + c] === 1
  }

  private loadRoom(roomNum: number): void {
    this.clearEntities()
    this.currentRoom = roomNum
    this.roomElapsed = 0
    const isFloor3 = roomNum >= 7
    const isFloor2 = roomNum >= 4 && roomNum <= 6
    this.arenaBg
      .setTexture(isFloor3 ? 'arena-f3' : isFloor2 ? 'arena-f2' : 'arena-f1')
      .setDisplaySize(WORLD_W, WORLD_H)
    this.groundMistLayer.setTint(isFloor3 ? 0x8b867d : isFloor2 ? 0x6b2f38 : 0x4c6284)
    this.mistLayer.setTint(isFloor3 ? 0xcfc9bf : isFloor2 ? 0xa3646d : 0x93afd4)

    if (roomNum === 1 || roomNum === 4 || roomNum === 7) {
      this.bus.emit('floorTransition', { floor: roomNum === 7 ? 3 : roomNum === 4 ? 2 : 1 })
    }

    this.heroX = HERO_SPAWN.x
    this.heroY = HERO_SPAWN.y
    this.soulX = this.heroX - 36
    this.soulY = this.heroY - 50
    this.camFocusX = this.heroX
    this.camFocusY = this.heroY - 110
    this.roomBurstTimer = this.hasNoLicenseBurstTrait ? 4.0 : 0
    this.heroShield = (this.cfg.profile.mode !== 'solo' && this.subAxis === 'system' ? 1 : 0) + (this.hasOpenIssueShellTrait ? 1 : 0)

    const isBossRoom = roomNum === 3 || roomNum === 6 || roomNum === 9
    const targetZoom = isBossRoom ? 0.92 : 1.15
    this.tweens.add({
      targets: this.cameras.main,
      zoom: targetZoom,
      duration: isBossRoom ? 850 : 500,
      ease: 'Cubic.easeOut',
    })
    this.cameras.main.centerOn(this.camFocusX, this.camFocusY)

    this.resetFogForRoom(roomNum)

    const layout = ALL_ROOMS[roomNum - 1] ?? ALL_ROOMS[0]
    for (const p of layout.pillars) {
      const broken = 'broken' in p && Boolean(p.broken)
      const tex = isFloor3 ? (broken ? 'pillar-f3-broken' : 'pillar-f3') : isFloor2 ? 'pillar-f2' : 'pillar-f1'
      this.spawnPillar(p.x, p.y, tex, !broken)
    }
    for (const z of layout.slowZones) {
      this.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    if ('collapseTiles' in layout) {
      for (const ct of layout.collapseTiles) this.spawnCollapseTile(ct)
    }
    if ('warpPairs' in layout) {
      for (const wp of layout.warpPairs) this.spawnWarpPair(wp)
    }
    if ('inkPools' in layout) {
      for (const ip of layout.inkPools) this.spawnInkPool(ip)
    }
    if ('fogClouds' in layout) {
      for (const fc of layout.fogClouds) this.spawnFogCloud(fc)
    }
    for (const sp of layout.initialSpawns) {
      this.spawnEnemy(sp.kind as AnyEnemyKind, sp.x, sp.y, sp.elite)
    }
    for (const w of layout.waves) {
      this.pendingWaves.push({
        triggerEnemies: w.triggerEnemies,
        triggerTime: w.triggerTime,
        spawns: w.spawns,
      })
    }

    if (roomNum === 3) {
      this.bossBanner = "태만판관 '만년초안' — \"내일 고치면 될 걸 왜 벌써 왔어...\""
      this.bossBannerTimer = 1.6
      playSound('gong')
    } else if (roomNum === 4) {
      this.bossBanner = '2층 404 무간지옥 — 무너지는 발판과 302 워프 발판을 확인해!'
      this.bossBannerTimer = 2.0
      playSound('gong')
    } else if (roomNum === 6) {
      this.bossBanner = "단절판관 '허공나루' — \"링크가 끊긴 곳에서 어디로 가려는 게냐...\""
      this.bossBannerTimer = 1.8
      playSound('gong')
    } else if (roomNum === 7) {
      this.bossBanner = '3층 무명지옥 — 부적을 쏴 백지 안개를 걷고, 부서진 석주 엄폐를 조심해!'
      this.bossBannerTimer = 2.2
      playSound('gong')
    } else if (roomNum === 9) {
      this.bossBanner = "묵언판관 '백지두루마리' — \"이름 없는 자의 뜻 따윈… 아무도 모른다.\""
      this.bossBannerTimer = 1.9
      playSound('gong')
    }

    this.spawnRing(this.heroX, this.heroY - 26, isFloor3 ? 0xe5e0d5 : isFloor2 ? 0xf43f5e : 0xf5c542, 90)
  }

  private spawnInkPool(spec: InkPoolSpec): InkPoolEntity {
    const sprite = this.add
      .image(spec.x, spec.y, 'tex-inkpool')
      .setDepth(6)
      .setDisplaySize(spec.radius * 2.15, spec.radius * 1.62)
      .setAlpha(0.88)
    const g = this.add.graphics().setDepth(7)
    const entity: InkPoolEntity = {
      sprite,
      g,
      x: spec.x,
      y: spec.y,
      radius: spec.radius,
      state: 'idle',
      timer: 0,
      cooldown: 1.8 + Math.random() * 1.6,
    }
    this.inkPools.push(entity)
    return entity
  }

  private spawnFogCloud(spec: FogCloudSpec, temp = false): FogCloudEntity {
    const sprite = this.add
      .image(spec.x, spec.y, 'fx-fog-f3')
      .setDepth(43)
      .setScale(spec.scale)
      .setAlpha(0.52)
    const entity: FogCloudEntity = {
      sprite,
      x: spec.x,
      y: spec.y,
      baseScale: spec.scale,
      disperseTimer: 0,
      phase: Math.random() * Math.PI * 2,
      temp,
    }
    this.fogClouds.push(entity)
    return entity
  }

  private spawnCollapseTile(spec: CollapseTileSpec, temp = false): CollapseTileEntity {
    const sprite = this.add
      .image(spec.x, spec.y, 'tile-collapse-f2')
      .setDepth(5)
      .setDisplaySize(spec.size, spec.size * 0.86)
    const entity: CollapseTileEntity = {
      sprite,
      x: spec.x,
      y: spec.y,
      size: spec.size,
      state: 'intact',
      timer: 0,
      temp,
    }
    this.collapseTiles.push(entity)
    return entity
  }

  private spawnWarpPair(spec: WarpPairSpec): void {
    const makePad = (suffix: string, x: number, y: number, tx: number, ty: number): WarpPadEntity => {
      const sprite = this.add
        .image(x, y, 'tile-warp-f2')
        .setDepth(5)
        .setDisplaySize(spec.radius * 2.15, spec.radius * 1.72)
      const glow = this.add
        .image(x, y, 'fx-glow')
        .setDepth(4)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(spec.color)
        .setScale(1.15, 0.85)
        .setAlpha(0.32)
      const ring = this.add.graphics().setDepth(6)
      const pad: WarpPadEntity = {
        id: `${spec.id}-${suffix}`,
        pairId: spec.id,
        sprite,
        glow,
        ring,
        x,
        y,
        radius: spec.radius,
        color: spec.color,
        targetX: tx,
        targetY: ty,
        cooldown: 0,
        cooldownMax: 3.5,
      }
      this.warpPads.push(pad)
      return pad
    }
    makePad('a', spec.ax, spec.ay, spec.bx, spec.by)
    makePad('b', spec.bx, spec.by, spec.ax, spec.ay)
  }

  private spawnPortalEnemy(kind: SpawnableEnemyKind, x: number, y: number, elite: boolean): void {
    this.pendingPortalCount += 1
    const color = elite ? 0xf5c542 : 0xe63946
    const targetSX = 128 / 320
    const targetSY = 90 / 320

    const glow = this.add
      .image(x, y - 4, 'fx-glow')
      .setDepth(8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(color)
      .setScale(0.3)
      .setAlpha(0)
    const rift = this.add
      .image(x, y - 4, 'tex-inkpool')
      .setDepth(9)
      .setScale(targetSX * 0.2, targetSY * 0.2)
      .setAlpha(0.15)
    if (elite) rift.setTint(0xf5c542)
    else rift.setTint(0xe8a5aa)

    this.portalObjects.push(glow, rift)

    const drop = (obj: Phaser.GameObjects.GameObject) => {
      const idx = this.portalObjects.indexOf(obj)
      if (idx !== -1) this.portalObjects.splice(idx, 1)
      obj.destroy()
    }

    this.tweens.add({
      targets: glow,
      scaleX: 1.05,
      scaleY: 0.72,
      alpha: elite ? 0.34 : 0.24,
      duration: 320,
      ease: 'Quad.easeOut',
    })
    this.tweens.add({
      targets: rift,
      scaleX: targetSX,
      scaleY: targetSY,
      alpha: 0.9,
      duration: 320,
      ease: 'Back.easeOut',
    })

    // Rising ink droplets signaling emergence
    for (let i = 0; i < 4; i++) {
      const ang = (Math.PI * 2 * i) / 4 + Math.random() * 0.6
      const dx = x + Math.cos(ang) * (18 + Math.random() * 14)
      const dy = y - 2 + Math.sin(ang) * 10
      const droplet = this.add.circle(dx, dy, 2.6 + Math.random() * 1.4, elite ? 0xf5c542 : 0x1b1f26, 0.85).setDepth(32)
      this.tweens.add({
        targets: droplet,
        y: dy - (24 + Math.random() * 18),
        alpha: 0,
        scale: 0.4,
        delay: 140 + i * 70,
        duration: 420,
        onComplete: () => droplet.destroy(),
      })
    }

    const activeTimer = this.time.delayedCall(380, () => {
      const tIdx = this.portalTimers.indexOf(activeTimer)
      if (tIdx !== -1) this.portalTimers.splice(tIdx, 1)
      if (rift.active) {
        rift.setTexture('tex-inkpool-active')
        rift.setTint(elite ? 0xf5c542 : 0xffffff)
      }
    })
    this.portalTimers.push(activeTimer)

    const timer = this.time.delayedCall(760, () => {
      const tIdx = this.portalTimers.indexOf(timer)
      if (tIdx !== -1) this.portalTimers.splice(tIdx, 1)
      this.pendingPortalCount = Math.max(0, this.pendingPortalCount - 1)
      if (!this.runEnded && !this.roomPaused) {
        this.spawnRing(x, y - 8, color, 58)
        this.spawnEnemy(kind, x, y, elite)
        const spawned = this.enemies[this.enemies.length - 1]
        if (spawned && spawned.sprite.active) {
          const finalScale = spawned.baseScale
          spawned.sprite.setScale(finalScale * 0.85, finalScale * 0.2).setAlpha(0.25)
          this.tweens.add({
            targets: spawned.sprite,
            scaleX: finalScale,
            scaleY: finalScale,
            alpha: 1,
            duration: 180,
            ease: 'Back.easeOut',
          })
        }
      }
      this.tweens.add({
        targets: [rift, glow],
        alpha: 0,
        duration: 360,
        onComplete: () => {
          drop(rift)
          drop(glow)
        },
      })
    })
    this.portalTimers.push(timer)
  }

  private spawnPillar(x: number, y: number, tex = 'pillar-f1', blocksProjectiles = true): void {
    const isBroken = !blocksProjectiles
    const shadow = this.add.image(x, y - 4, 'fx-shadow').setDepth(10).setScale(isBroken ? 1.5 : 1.38, 0.78).setAlpha(0.58)
    const sprite = this.add
      .image(x, y, tex)
      .setOrigin(0.5, 0.93)
      .setScale(isBroken ? 0.52 : 0.56)
      .setDepth(20 + y * 0.01)
    const glow = this.add
      .image(x, y - 78, 'fx-glow')
      .setDepth(25)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tex === 'pillar-f2' ? 0xe63946 : 0xf59e0b)
      .setScale(isBroken ? 0.01 : 0.72)
      .setAlpha(isBroken ? 0 : 0.18)
    this.pillars.push({
      sprite,
      shadow,
      glow,
      x,
      y: y + PILLAR_COLLIDER.yOffset,
      rx: PILLAR_COLLIDER.rx,
      ry: PILLAR_COLLIDER.ry,
      blocksProjectiles,
    })
  }

  private spawnSlowZone(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics().setDepth(9)
    const decal = this.add
      .image(x, y, 'tex-decal-leak')
      .setDepth(8)
      .setDisplaySize(w * 1.18, h * 1.28)
      .setTint(0x363d34)
      .setAlpha(0.84)
    this.zones.push({ g, decal, x, y, w, h, kind: 'slow', life: 999, maxLife: 999 })
  }

  private spawnEnemy(kind: AnyEnemyKind, x: number, y: number, elite: boolean): void {
    const id = this.nextEnemyId++
    const tex =
      kind === 'boss'
        ? 'boss-f1'
        : kind === 'boss-f2'
          ? 'boss-f2'
          : kind === 'boss-f3'
            ? 'boss-f3'
            : kind === 'stake'
              ? 'pillar-f2'
              : kind === 'scarecrow'
                ? 'mob-scarecrow-f3'
                : kind === 'tentacle'
                  ? 'mob-tentacle-f3'
                  : kind === 'chain'
                    ? 'mob-chain-f2'
                    : kind === 'wisp'
                      ? 'mob-wisp-f2'
                      : kind === 'bat'
                        ? 'mob-bat'
                        : 'mob-todo'
    const isBoss = kind === 'boss' || kind === 'boss-f2' || kind === 'boss-f3'
    const baseScale = isBoss
      ? 0.62
      : kind === 'stake'
        ? 0.44
        : kind === 'scarecrow'
          ? elite
            ? 0.44
            : 0.36
          : kind === 'tentacle'
            ? 0.38
            : kind === 'chain'
              ? elite
                ? 0.44
                : 0.36
              : kind === 'wisp'
                ? 0.33
                : kind === 'bat'
                  ? 0.29
                  : elite
                    ? 0.38
                    : 0.30
    const originY = kind === 'bat' || kind === 'wisp' ? 0.5 : 0.94
    const maxHp =
      kind === 'boss'
        ? 1450
        : kind === 'boss-f2'
          ? 2150
          : kind === 'boss-f3'
            ? 2850
            : kind === 'stake'
              ? 165
              : kind === 'scarecrow'
                ? elite
                  ? ENEMY_ROLES.scarecrow.eliteMaxHp
                  : ENEMY_ROLES.scarecrow.maxHp
                : kind === 'tentacle'
                  ? ENEMY_ROLES.tentacle.maxHp
                  : kind === 'chain'
                    ? elite
                      ? ENEMY_ROLES.chain.eliteMaxHp
                      : ENEMY_ROLES.chain.maxHp
                    : kind === 'wisp'
                      ? ENEMY_ROLES.wisp.maxHp
                      : kind === 'bat'
                        ? ENEMY_ROLES.bat.maxHp
                        : elite
                          ? ENEMY_ROLES.todo.eliteMaxHp
                          : ENEMY_ROLES.todo.maxHp
    const shadowScale = isBoss ? 2.0 : kind === 'stake' ? 1.15 : kind === 'bat' || kind === 'wisp' ? 0.52 : elite ? 0.8 : 0.64
    const shadow = this.add.image(x, y, 'fx-shadow').setDepth(10).setScale(shadowScale, shadowScale * 0.52).setAlpha(kind === 'bat' || kind === 'wisp' ? 0.3 : 0.52)
    const sprite = this.add.image(x, y, tex).setOrigin(0.5, originY).setScale(baseScale).setDepth(20 + y * 0.01)
    if (elite && (kind === 'todo' || kind === 'chain' || kind === 'scarecrow')) sprite.setTint(0xf5c542)

    const eyeColor = kind === 'todo' || kind === 'tentacle' ? 0xffac1c : kind === 'stake' ? 0xff4d5a : kind === 'boss-f3' ? 0xe5e0d5 : 0xe63946
    const eyeGlow = this.add
      .image(x, y - (isBoss ? 88 : kind === 'stake' ? 62 : kind === 'bat' || kind === 'wisp' ? 4 : 32), 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(eyeColor)
      .setScale(isBoss ? 0.95 : kind === 'stake' ? 0.68 : 0.42)
      .setAlpha(kind === 'scarecrow' ? 0.2 : 0.6)

    this.enemies.push({
      id,
      kind,
      sprite,
      shadow,
      eyeGlow,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: isBoss
        ? 60
        : kind === 'stake'
          ? 32
          : kind === 'scarecrow'
            ? elite
              ? ENEMY_ROLES.scarecrow.eliteRadius
              : ENEMY_ROLES.scarecrow.radius
            : kind === 'tentacle'
              ? ENEMY_ROLES.tentacle.radius
              : kind === 'chain'
                ? elite
                  ? ENEMY_ROLES.chain.eliteRadius
                  : ENEMY_ROLES.chain.radius
                : kind === 'wisp'
                  ? ENEMY_ROLES.wisp.radius
                  : kind === 'bat'
                    ? ENEMY_ROLES.bat.radius
                    : elite
                      ? ENEMY_ROLES.todo.eliteRadius
                      : ENEMY_ROLES.todo.radius,
      hp: maxHp,
      maxHp,
      speed: isBoss
        ? 105
        : kind === 'stake' || kind === 'tentacle'
          ? 0
          : kind === 'scarecrow'
            ? ENEMY_ROLES.scarecrow.speed
            : kind === 'chain'
              ? elite
                ? ENEMY_ROLES.chain.eliteSpeed
                : ENEMY_ROLES.chain.speed
              : kind === 'wisp'
                ? ENEMY_ROLES.wisp.speed
                : kind === 'bat'
                  ? ENEMY_ROLES.bat.speed
                  : elite
                    ? ENEMY_ROLES.todo.eliteSpeed
                    : ENEMY_ROLES.todo.speed,
      dmg:
        kind === 'boss-f3'
          ? 20
          : kind === 'boss-f2'
            ? 18
            : kind === 'boss'
              ? 16
              : kind === 'stake'
                ? 10
                : kind === 'scarecrow'
                  ? elite
                    ? ENEMY_ROLES.scarecrow.eliteDmg
                    : ENEMY_ROLES.scarecrow.dmg
                  : kind === 'tentacle'
                    ? ENEMY_ROLES.tentacle.dmg
                    : kind === 'chain'
                      ? elite
                        ? ENEMY_ROLES.chain.eliteDmg
                        : ENEMY_ROLES.chain.dmg
                      : kind === 'wisp'
                        ? ENEMY_ROLES.wisp.dmg
                        : kind === 'bat'
                          ? ENEMY_ROLES.bat.dmg
                          : elite
                            ? ENEMY_ROLES.todo.eliteDmg
                            : ENEMY_ROLES.todo.dmg,
      elite,
      burnTimer: 0,
      burnTick: 0,
      burnStacks: 0,
      staggerTimer: 0,
      attackTimer: isBoss
        ? 1.85
        : kind === 'stake'
          ? 2.2
          : kind === 'tentacle'
            ? 1.2 + Math.random() * 0.8
            : kind === 'scarecrow'
              ? 0.6 + Math.random() * 0.6
              : kind === 'chain'
            ? 1.2 + Math.random() * 0.8
            : kind === 'wisp'
              ? 1.8 + Math.random() * 1.0
              : kind === 'bat'
                ? 0.75 + Math.random() * 0.75
                : 99,
      patternStep: 0,
      phaseSummoned: false,
      phaseStage: 0,
      bobOffset: Math.random() * Math.PI * 2,
      batPhase: 'orbit',
      chainPhase: 'approach',
      wispPhase: 'hover',
      orbitDir: id % 2 === 0 ? 1 : -1,
      lungeDirX: 0,
      lungeDirY: 0,
      baseScale,
    })
  }

  update(_time: number, rawDelta: number): void {
    const dt = Math.min(0.05, rawDelta / 1000)

    const nowSec = _time * 0.001

    // 2-Layer parallax mist drift
    if (this.groundMistLayer) {
      this.groundMistLayer.tilePositionX -= dt * 10
      this.groundMistLayer.tilePositionY += dt * 4
    }
    if (this.mistLayer) {
      this.mistLayer.tilePositionX += dt * 20
      this.mistLayer.tilePositionY += dt * 10
    }

    // Floating ember/ash motes
    for (const m of this.embers) {
      m.y -= m.vy * dt
      if (m.y < ARENA.minY - 30) {
        m.y = ARENA.maxY + 20
        m.baseX = ARENA.minX + Math.random() * (ARENA.maxX - ARENA.minX)
      }
      m.obj.setPosition(m.baseX + Math.sin(nowSec * 1.4 + m.phase) * m.amp, m.y)
    }

    // Pulse pillar clockwork glows
    for (let pi = 0; pi < this.pillars.length; pi++) {
      const pil = this.pillars[pi]
      pil.glow.setAlpha(0.14 + Math.sin(nowSec * 2.2 + pi * 1.7) * 0.05)
    }

    // Boss Phase-2 crimson edge vignette pulse
    const activeBoss = this.enemies.find((e) => e.kind === 'boss' || e.kind === 'boss-f2' || e.kind === 'boss-f3')
    this.bossVignetteGfx.clear()
    if (activeBoss && activeBoss.hp <= activeBoss.maxHp * 0.5 && !this.runEnded) {
      const vAlpha = 0.06 + Math.sin(nowSec * 4.5) * 0.04
      const vw = this.scale.width
      const vh = this.scale.height
      this.bossVignetteGfx.fillStyle(0xe63946, vAlpha)
      this.bossVignetteGfx.fillRect(0, 0, vw, 18)
      this.bossVignetteGfx.fillRect(0, vh - 18, vw, 18)
      this.bossVignetteGfx.fillRect(0, 18, 18, vh - 36)
      this.bossVignetteGfx.fillRect(vw - 18, 18, 18, vh - 36)
    }

    if (this.runEnded || this.roomPaused) return

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt
      return
    }

    this.roomElapsed += dt
    this.iFrameTimer = Math.max(0, this.iFrameTimer - dt)
    this.dashCd = Math.max(0, this.dashCd - dt)
    this.fireCd = Math.max(0, this.fireCd - dt)
    this.roomBurstTimer = Math.max(0, this.roomBurstTimer - dt)
    this.dustHasteTimer = Math.max(0, this.dustHasteTimer - dt)
    const issueCdBoost = this.hasOpenIssueCdTrait ? 1 + (1 - this.heroHp / this.heroMaxHp) * 0.8 : 1
    const burstBoost = this.roomBurstTimer > 0 ? 2.0 : 1.0
    this.soulCd = Math.max(0, this.soulCd - dt * issueCdBoost * burstBoost)
    this.actionPoseTimer = Math.max(0, this.actionPoseTimer - dt)
    this.commitBubbleTimer = Math.max(0, this.commitBubbleTimer - dt)
    if (this.commitBubbleTimer <= 0) this.commitBubble = null
    this.shieldFileTimer = Math.max(0, this.shieldFileTimer - dt)
    if (this.shieldFileTimer <= 0) this.shieldFileBubble = null
    this.evolvedTimer = Math.max(0, this.evolvedTimer - dt)
    if (this.evolvedTimer <= 0) this.evolvedNotice = null
    this.bossBannerTimer = Math.max(0, this.bossBannerTimer - dt)
    if (this.bossBannerTimer <= 0) this.bossBanner = null

    const inp = this.inputAdapter.poll(this.heroX, this.heroY)

    // Slow check
    let slowFactor = 1.0
    for (const z of this.zones) {
      if (z.kind === 'slow') {
        const dx = (this.heroX - z.x) / (z.w * 0.5)
        const dy = (this.heroY - z.y) / (z.h * 0.5)
        if (dx * dx + dy * dy <= 1.0) {
          slowFactor = this.hasNoLicenseSlowTrait ? 0.82 : 0.58
        }
      }
    }

    // Dash
    if (inp.dashPressed && this.dashCd <= 0 && this.dashTimer <= 0) {
      playSound('dash')
      this.dashTimer = 0.18
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.22)
      this.dashCd = 1.0 * this.dashCdMult
      this.dashDirX = inp.moveX !== 0 || inp.moveY !== 0 ? inp.moveX : inp.aimX
      this.dashDirY = inp.moveX !== 0 || inp.moveY !== 0 ? inp.moveY : inp.aimY
      this.actionPoseTimer = 0.22
      this.actionFrame = 1
      if (this.hasDustDashTrait) {
        this.dustHasteTimer = 2.5
        this.spawnRing(this.heroX, this.heroY - 22, 0xcfd2be, 110)
        for (const e of this.enemies) {
          if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 115) this.damageEnemy(e, 34, 0, 0)
        }
      }
      // Frontend Passive Lv.2: dash fires 2 homing sky-blue talismans
      if (this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'frontend' && this.getAxisLevels().frontend >= 2) {
        const baseAng = Math.atan2(this.dashDirY, this.dashDirX) + Math.PI
        for (const offset of [-0.45, 0.45]) {
          const ang = baseAng + offset
          this.spawnPlayerProj(this.heroX, this.heroY - 28, Math.cos(ang) * 560, Math.sin(ang) * 560, {
            dmg: Math.round(22 * this.dmgMult),
            pierceLeft: 0,
            homing: true,
            heavy: false,
            subAxis: 'frontend',
            scale: 0.34,
            tint: 0x38bdf8,
          })
        }
      }
      // Duo FE+BE: dash drops a 3s mini worker turret at origin (cap 2 mini turrets)
      if (this.hasDuo('fe_be')) {
        const minis = this.turrets.filter((t) => t.isMini)
        if (minis.length >= 2) {
          const oldIdx = this.turrets.findIndex((t) => t.isMini)
          if (oldIdx !== -1) {
            const old = this.turrets.splice(oldIdx, 1)[0]
            old.sprite.destroy()
            old.shadow.destroy()
            old.glow.destroy()
          }
        }
        const tx = Phaser.Math.Clamp(this.heroX, ARENA.minX + 35, ARENA.maxX - 35)
        const ty = Phaser.Math.Clamp(this.heroY, ARENA.minY + 35, ARENA.maxY - 25)
        const shadow = this.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.58, 0.34).setAlpha(0.45)
        const glow = this.add.image(tx, ty - 26, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(0x38bdf8).setScale(0.55).setAlpha(0.32)
        const sprite = this.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.23).setTint(0xbae6fd).setDepth(20 + ty * 0.01)
        this.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life: 3.0, fireCd: 0.18, shotCount: 0, isMini: true })
        this.spawnRing(tx, ty - 18, 0x38bdf8, 52)
      }
    }

    const moving = inp.moveX !== 0 || inp.moveY !== 0
    if (this.dashTimer > 0) {
      this.dashTimer -= dt
      const spd = 860
      this.heroX += this.dashDirX * spd * dt
      this.heroY += this.dashDirY * spd * dt
      this.spawnAfterimage()
      // Duo FE+SYS: grazing enemy orbs during dash reflects them at 2x dmg
      if (this.hasDuo('fe_sys')) {
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          const p = this.projectiles[i]
          if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26)) <= 54) {
            const ox = p.x
            const oy = p.y
            const ovx = p.vx
            const ovy = p.vy
            const odmg = p.dmg
            this.removeProjAt(i)
            const target = this.findNearestEnemy(ox, oy, 560)
            const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(-ovy, -ovx)
            this.spawnPlayerProj(ox, oy, Math.cos(ang) * 800, Math.sin(ang) * 800, {
              dmg: Math.max(Math.round(30 * this.dmgMult), odmg * 2),
              pierceLeft: 1,
              homing: true,
              heavy: true,
              subAxis: 'system',
              scale: 0.44,
              tint: 0xfb7185,
              isReflected: true,
            })
            this.spawnRing(ox, oy, 0xfb7185, 38)
          }
        }
      }
    } else if (moving) {
      const spd = 305 * this.moveSpeedMult * slowFactor
      this.heroX += inp.moveX * spd * dt
      this.heroY += inp.moveY * spd * dt
      this.walkBob += dt * 11
      this.dustTimer -= dt
      if (this.dustTimer <= 0) {
        this.dustTimer = 0.14
        this.spawnDustPuff(this.heroX, this.heroY - 2)
      }
    } else {
      this.walkBob = 0
      this.dustTimer = 0
    }

    this.clampAndPushPillars(this.heroX, this.heroY, 20, (nx, ny) => {
      this.heroX = nx
      this.heroY = ny
    })

    // Reveal Fog-of-War as the player moves
    if (Math.hypot(this.heroX - this.lastRevealX, this.heroY - this.lastRevealY) > 14) {
      this.revealFogAt(this.heroX, this.heroY - 20, 0.95)
    }

    // Smooth camera follow with aim lookahead
    const wantCamX = this.heroX + inp.aimX * 55
    const wantCamY = this.heroY - 24 + inp.aimY * 40
    const followLerp = 1 - Math.exp(-dt * 6.5)
    this.camFocusX += (wantCamX - this.camFocusX) * followLerp
    this.camFocusY += (wantCamY - this.camFocusY) * followLerp
    this.cameras.main.centerOn(this.camFocusX, this.camFocusY)

    // Facing & Sprite state
    this.heroFacingRight = inp.aimX >= 0
    this.hero.setFlipX(!this.heroFacingRight)
    if (this.actionPoseTimer > 0) {
      this.hero.anims.stop()
      this.hero.setTexture('hero-action', this.actionFrame)
    } else if (inp.aimY < -0.55) {
      if (moving) this.hero.play('walk-back', true)
      else {
        this.hero.anims.stop()
        this.hero.setTexture('hero-back', 0)
      }
    } else if (moving) {
      this.hero.play('walk-front', true)
    } else {
      this.hero.anims.stop()
      this.hero.setTexture('hero-front', 0)
    }

    const bobY = moving && this.dashTimer <= 0 ? Math.abs(Math.sin(this.walkBob)) * -5 : 0
    this.hero.setPosition(this.heroX, this.heroY + bobY)
    this.hero.setDepth(20 + this.heroY * 0.01)
    this.heroShadow.setPosition(this.heroX, this.heroY - 2)
    this.heroEyeGlow.setPosition(this.heroX + (this.heroFacingRight ? 7 : -7), this.heroY - 42 + bobY)
    this.heroLanternGlow.setPosition(this.heroX, this.heroY - 28 + bobY)
    this.heroLanternGlow.setScale(1.98 + Math.sin(nowSec * 3.1) * 0.12)
    this.heroLanternGlow.setAlpha(0.22 + Math.sin(nowSec * 2.7) * 0.04)

    // Soul companion spring-follow
    if (this.soulSprite && this.soulShadow && this.soulGlow) {
      const targetSX = this.heroX + (this.heroFacingRight ? -36 : 36)
      const targetSY = this.heroY - 50 + Math.sin(this.time.now * 0.004) * 6
      this.soulX += (targetSX - this.soulX) * Math.min(1, dt * 6.5)
      this.soulY += (targetSY - this.soulY) * Math.min(1, dt * 6.5)
      this.soulSprite.setPosition(this.soulX, this.soulY)
      this.soulSprite.setFlipX(!this.heroFacingRight)
      this.soulSprite.setDepth(20 + this.soulY * 0.01 + 0.05)
      this.soulGlow.setPosition(this.soulX, this.soulY)
      this.soulGlow.setAlpha(0.32 + Math.sin(nowSec * 4.0) * 0.08)
      this.soulShadow.setPosition(this.soulX, this.heroY - 4)
    }

    // Passive timers (Backend Drone Lv.2 & System Shield Regen Lv.3)
    const levels = this.getAxisLevels()
    if (this.cfg.profile.mode !== 'solo') {
      if (this.mainAxis !== 'backend' && levels.backend >= 2 && this.enemies.length > 0) {
        this.beDroneTimer += dt
        if (this.beDroneTimer >= 4.0) {
          this.beDroneTimer = 0
          const nearest = this.findNearestEnemy(this.heroX, this.heroY, 560)
          if (nearest) {
            const ang = Math.atan2(nearest.y - 24 - (this.heroY - 34), nearest.x - this.heroX)
            const droneBonus = levels.backend >= 3 ? 1.3 : 1.0
            this.spawnPlayerProj(this.heroX, this.heroY - 34, Math.cos(ang) * 700, Math.sin(ang) * 700, {
              dmg: Math.round(28 * this.dmgMult * droneBonus),
              pierceLeft: 1,
              homing: false,
              heavy: true,
              subAxis: 'backend',
              scale: 0.42,
              tint: 0xf59e0b,
            })
            this.spawnRing(this.heroX, this.heroY - 34, 0xf59e0b, 46)
          }
        }
      }
      if (this.mainAxis !== 'system' && levels.system >= 3 && this.heroShield < 2) {
        this.sysShieldRegenTimer += dt
        if (this.sysShieldRegenTimer >= 12.0) {
          this.sysShieldRegenTimer = 0
          this.heroShield += 1
          this.shieldFileBubble = '자동 복구 방벽 +1'
          this.shieldFileTimer = 1.6
          this.spawnRing(this.heroX, this.heroY - 26, 0xf87171, 78)
        }
      } else {
        this.sysShieldRegenTimer = 0
      }
    }

    // Primary fire
    const hasteBonus = this.dustHasteTimer > 0 ? 1.35 : 1.0
    if (inp.firing && this.fireCd <= 0) {
      this.fireCd = 0.24 / (this.fireRateMult * hasteBonus)
      this.shotCount += 1
      this.actionPoseTimer = Math.max(this.actionPoseTimer, 0.14)
      this.actionFrame = 0
      this.firePrimaryTalisman(inp.aimX, inp.aimY)
    }

    // Right-click / E Main Soul skill
    if (inp.soulPressed && this.soulCd <= 0 && this.cfg.profile.mode !== 'solo') {
      this.soulCd = this.soulCdMax * this.soulCdMult
      this.castMainSoulSkill(inp.aimX, inp.aimY)
    }

    // System Main Lv.3: 3s orbiting 4-talisman crimson firewall ring
    if (this.sysOrbitTimer > 0) {
      this.sysOrbitTimer -= dt
      this.sysOrbitAngle += dt * 4.8
      this.sysOrbitTick -= dt
      for (let i = 0; i < this.sysOrbitSprites.length; i++) {
        const sp = this.sysOrbitSprites[i]
        const ang = this.sysOrbitAngle + (Math.PI * 2 * i) / this.sysOrbitSprites.length
        sp.setPosition(this.heroX + Math.cos(ang) * 88, this.heroY - 28 + Math.sin(ang) * 62)
        sp.setRotation(ang + Math.PI / 2)
      }
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 28)) <= 102) {
          const ox = p.x
          const oy = p.y
          const ovx = p.vx
          const ovy = p.vy
          const odmg = p.dmg
          this.removeProjAt(i)
          const target = this.findNearestEnemy(ox, oy, 560)
          const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(-ovy, -ovx)
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * 760, Math.sin(ang) * 760, {
            dmg: Math.max(Math.round(30 * this.dmgMult), odmg * 2),
            pierceLeft: 1,
            homing: true,
            heavy: true,
            subAxis: 'system',
            scale: 0.44,
            tint: 0xf87171,
            isReflected: true,
          })
        }
      }
      if (this.sysOrbitTick <= 0) {
        this.sysOrbitTick = 0.3
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - this.heroX, e.y - this.heroY)
          if (d <= 96) {
            const safeD = d || 1
            this.damageEnemy(e, Math.round(24 * this.dmgMult), ((e.x - this.heroX) / safeD) * 90, ((e.y - this.heroY) / safeD) * 90, false, true)
          }
        }
      }
      if (this.sysOrbitTimer <= 0) {
        for (const sp of this.sysOrbitSprites) sp.destroy()
        this.sysOrbitSprites = []
      }
    }

    // System Ultimate (절대 방화벽): 4s invulnerability + pulsing dome + 2.5x reflect
    this.sysUltAuraGfx.clear()
    if (this.sysUltTimer > 0) {
      this.sysUltTimer -= dt
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.15)
      const pulse = 0.85 + Math.sin(this.time.now * 0.018) * 0.12
      this.sysUltAuraGfx.fillStyle(0xf87171, 0.08 * pulse)
      this.sysUltAuraGfx.fillCircle(this.heroX, this.heroY - 26, 155)
      this.sysUltAuraGfx.lineStyle(4, 0xf87171, 0.72 * pulse)
      this.sysUltAuraGfx.strokeCircle(this.heroX, this.heroY - 26, 155)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26)) <= 155) {
          const ox = p.x
          const oy = p.y
          const ovx = p.vx
          const ovy = p.vy
          const odmg = p.dmg
          this.removeProjAt(i)
          const target = this.findNearestEnemy(ox, oy, 640)
          const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(-ovy, -ovx)
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * 860, Math.sin(ang) * 860, {
            dmg: Math.max(Math.round(45 * this.dmgMult), Math.round(odmg * 2.5)),
            pierceLeft: 2,
            homing: true,
            heavy: true,
            subAxis: 'system',
            scale: 0.52,
            tint: 0xf87171,
            isReflected: true,
          })
          this.spawnRing(ox, oy, 0xf87171, 40)
        }
      }
    }

    // Q Awakening burst
    if (inp.ultPressed && this.awakening >= 100) {
      this.awakening = 0
      this.castAwakeningBurst(inp.aimX, inp.aimY)
    }

    // Trigger pending waves
    if (this.pendingWaves.length > 0) {
      const next = this.pendingWaves[0]
      if (this.enemies.length + this.pendingPortalCount <= next.triggerEnemies || this.roomElapsed >= next.triggerTime) {
        this.pendingWaves.shift()
        for (const sp of next.spawns) {
          this.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
        }
      }
    }

    this.updateTurrets(dt)
    this.updateCollapseTiles(dt)
    this.updateWarpPads(dt)
    this.updateInkPools(dt)
    this.updateFogClouds(dt)
    this.updateZones(dt)
    this.updateProjectiles(dt)
    this.updateEnemies(dt)
    this.drawOffscreenIndicators()

    // Check room clear (only when no active enemies, portals, or queued waves remain)
    const activeHostiles = this.enemies.filter((e) => e.kind !== 'stake')
    if (
      activeHostiles.length === 0 &&
      this.pendingPortalCount === 0 &&
      this.pendingWaves.length === 0 &&
      !this.roomPaused &&
      !this.runEnded
    ) {
      if (!this.fogClearedForRoom) {
        this.fogClearedForRoom = true
        this.tweens.add({ targets: this.fogRT, alpha: 0, duration: 450 })
        if (this.exitBeacon) {
          this.tweens.add({ targets: this.exitBeacon, alpha: 0.42, duration: 600 })
        }
      }
      const isStageBossRoom = this.currentRoom === 3 || this.currentRoom === 6 || this.currentRoom === 9
      if (!isStageBossRoom) {
        this.roomPaused = true
        const heal = Math.min(10, this.heroMaxHp - this.heroHp)
        this.heroHp += heal
        this.evolvedNotice = heal > 0 ? `구역 돌파! 다음 방으로 이동 (HP +${Math.round(heal)})` : '구역 돌파! 다음 방으로 이동...'
        this.evolvedTimer = 1.4
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(850, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.roomPaused = false
            this.loadRoom(this.currentRoom + 1)
            this.emitHud()
          }
        })
      } else if (this.currentRoom >= TOTAL_ROOMS) {
        if (!this.bossRewardClaimed && this.cfg.profile.mode !== 'solo') {
          this.roomPaused = true
          this.bus.emit('brandChoices', this.tracker.rollChoices(true, this.mainAxis))
        } else {
          this.finishRun(true)
        }
      } else if (this.cfg.profile.mode === 'solo') {
        this.roomPaused = true
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 25)
        this.evolvedNotice = '보스 돌파! 다음 층으로 이동 (HP +25)'
        this.evolvedTimer = 1.4
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(850, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.roomPaused = false
            this.loadRoom(this.currentRoom + 1)
            this.emitHud()
          }
        })
      } else {
        this.roomPaused = true
        this.bus.emit('brandChoices', this.tracker.rollChoices(true, this.mainAxis))
      }
    }

    this.hudEmitTimer += dt
    if (this.hudEmitTimer >= 0.08) {
      this.hudEmitTimer = 0
      this.emitHud()
    }
  }

  private drawOffscreenIndicators(): void {
    const g = this.offscreenGfx
    g.clear()
    const cam = this.cameras.main
    const view = cam.worldView
    const pad = 34 / cam.zoom
    const left = view.left + pad
    const right = view.right - pad
    const top = view.top + pad + 42 / cam.zoom
    const bottom = view.bottom - pad
    const cx = view.centerX
    const cy = view.centerY
    const arrowSize = 11 / cam.zoom

    for (const e of this.enemies) {
      if (e.x >= view.left + 12 && e.x <= view.right - 12 && e.y >= view.top + 12 && e.y <= view.bottom - 12) {
        continue
      }
      const dx = e.x - cx
      const dy = e.y - cy
      const ang = Math.atan2(dy, dx)
      const cos = Math.cos(ang)
      const sin = Math.sin(ang)
      const tx = cos !== 0 ? ((cos > 0 ? right : left) - cx) / cos : 1e9
      const ty = sin !== 0 ? ((sin > 0 ? bottom : top) - cy) / sin : 1e9
      const t = Math.max(0, Math.min(tx, ty))
      const ax = cx + cos * t
      const ay = cy + sin * t

      g.fillStyle(e.kind === 'boss' ? 0xf5c542 : e.kind === 'bat' ? 0xe63946 : 0xffac1c, 0.92)
      g.fillTriangle(
        ax + cos * arrowSize,
        ay + sin * arrowSize,
        ax - cos * arrowSize * 0.7 - sin * arrowSize * 0.75,
        ay - sin * arrowSize * 0.7 + cos * arrowSize * 0.75,
        ax - cos * arrowSize * 0.7 + sin * arrowSize * 0.75,
        ay - sin * arrowSize * 0.7 - cos * arrowSize * 0.75
      )
    }
  }

  private firePrimaryTalisman(aimX: number, aimY: number): void {
    playSound('throw')
    const isSolo = this.cfg.profile.mode === 'solo'
    const effSub = isSolo ? 'frontend' : this.subAxis
    const levels = this.getAxisLevels()
    const mainLv = isSolo ? 1 : levels[this.mainAxis]
    const hasFeBoost = !isSolo && (effSub === 'frontend' || (this.mainAxis !== 'frontend' && levels.frontend >= 1))
    const hasBePierce = !isSolo && (effSub === 'backend' || (this.mainAxis !== 'backend' && levels.backend >= 1))
    const hasDataHoming = !isSolo && (effSub === 'data' || (this.mainAxis !== 'data' && levels.data >= 1))
    const pullRadius = this.hasDuo('fe_data') ? 105 : 0
    const baseAng = Math.atan2(aimY, aimX)
    const ox = this.heroX + aimX * 20
    const oy = this.heroY - 34 + aimY * 12

    if (isSolo) {
      this.spawnPlayerProj(ox, oy, aimX * 640, aimY * 640, {
        dmg: Math.round(24 * this.dmgMult),
        pierceLeft: 0,
        homing: false,
        heavy: false,
        subAxis: 'frontend',
        scale: 0.38,
        isPrimary: true,
      })
      return
    }

    if (this.mainAxis === 'frontend') {
      if (mainLv >= 3) {
        const dmg = Math.round(24 * 0.65 * this.dmgMult)
        for (const offset of [-0.14, 0, 0.14]) {
          const ang = baseAng + offset
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * 860, Math.sin(ang) * 860, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: hasDataHoming,
            heavy: false,
            subAxis: effSub,
            scale: 0.4,
            tint: 0x38bdf8,
            pullRadius,
            isPrimary: true,
          })
        }
      } else if (mainLv >= 2) {
        const px = -aimY * 10
        const py = aimX * 10
        const dmg = Math.round(24 * 0.72 * this.dmgMult)
        for (const side of [-1, 1]) {
          this.spawnPlayerProj(ox + px * side, oy + py * side, aimX * 820, aimY * 820, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: hasDataHoming,
            heavy: false,
            subAxis: effSub,
            scale: 0.38,
            tint: 0x38bdf8,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        this.spawnPlayerProj(ox, oy, aimX * 760, aimY * 760, {
          dmg: Math.round(24 * this.dmgMult),
          pierceLeft: hasBePierce ? 1 : 0,
          homing: hasDataHoming,
          heavy: false,
          subAxis: effSub,
          scale: 0.38,
          tint: 0x7dd3fc,
          pullRadius,
          isPrimary: true,
        })
      }
    } else if (this.mainAxis === 'backend') {
      const spd = hasFeBoost ? 820 : 660
      if (mainLv >= 2) {
        this.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round(24 * 1.25 * this.dmgMult),
          pierceLeft: Math.max(2, hasBePierce ? 2 : 0),
          homing: hasDataHoming,
          heavy: true,
          subAxis: effSub,
          scale: 0.52,
          tint: 0xf59e0b,
          pullRadius,
          isPrimary: true,
        })
        if (mainLv >= 3 && this.shotCount % 3 === 0) {
          const mAng = baseAng + (this.shotCount % 2 === 0 ? 0.25 : -0.25)
          this.spawnPlayerProj(this.heroX - aimY * 14, this.heroY - 38 + aimX * 14, Math.cos(mAng) * 580, Math.sin(mAng) * 580, {
            dmg: Math.round(24 * 1.45 * this.dmgMult),
            pierceLeft: 2,
            homing: true,
            heavy: true,
            subAxis: 'backend',
            scale: 0.54,
            tint: 0xffd166,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        const isBe3rd = effSub === 'backend' && this.shotCount % 3 === 0
        this.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round((isBe3rd ? 36 : 24) * this.dmgMult),
          pierceLeft: hasBePierce ? (isBe3rd ? 2 : 1) : 0,
          homing: hasDataHoming,
          heavy: isBe3rd,
          subAxis: effSub,
          scale: isBe3rd ? 0.5 : 0.4,
          tint: 0xf59e0b,
          pullRadius,
          isPrimary: true,
        })
      }
    } else if (this.mainAxis === 'data') {
      const spd = hasFeBoost ? 780 : 620
      if (mainLv >= 2) {
        const dmg = Math.round(24 * 0.7 * this.dmgMult)
        for (const offset of [-0.22, 0.22]) {
          const ang = baseAng + offset
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * spd, Math.sin(ang) * spd, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: true,
            heavy: false,
            subAxis: 'data',
            scale: 0.38,
            tint: 0x4ade80,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        this.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round(24 * this.dmgMult),
          pierceLeft: hasBePierce ? 1 : 0,
          homing: true,
          heavy: false,
          subAxis: 'data',
          scale: 0.38,
          tint: 0x4ade80,
          pullRadius,
          isPrimary: true,
        })
      }
    } else {
      const spd = hasFeBoost ? 780 : 620
      const isLv3 = mainLv >= 3
      this.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
        dmg: Math.round((isLv3 ? 32 : 26) * this.dmgMult),
        pierceLeft: isLv3 ? Math.max(1, hasBePierce ? 2 : 1) : hasBePierce ? 1 : 0,
        homing: hasDataHoming,
        heavy: true,
        subAxis: 'system',
        scale: isLv3 ? 0.62 : mainLv >= 2 ? 0.52 : 0.46,
        tint: 0xf87171,
        clearsEnemyOrbs: isLv3,
        pullRadius,
        isPrimary: true,
      })
      if (mainLv >= 2 && this.shotCount % 2 === 0) {
        const arcGfx = this.add.graphics().setDepth(34)
        arcGfx.lineStyle(11, 0xf87171, 0.85)
        arcGfx.beginPath()
        arcGfx.arc(this.heroX, this.heroY - 30, 118, baseAng - 0.95, baseAng + 0.95)
        arcGfx.strokePath()
        this.tweens.add({ targets: arcGfx, alpha: 0, scale: 1.12, duration: 170, onComplete: () => arcGfx.destroy() })
        for (const e of [...this.enemies]) {
          const dx = e.x - this.heroX
          const dy = e.y - this.heroY
          const d = Math.hypot(dx, dy)
          if (d <= 122) {
            const angDiff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - baseAng))
            if (angDiff <= 1.15) {
              const safeD = d || 1
              this.damageEnemy(e, Math.round(38 * this.dmgMult), (dx / safeD) * 140, (dy / safeD) * 140)
            }
          }
        }
      }
    }
  }

  private castMainSoulSkill(aimX: number, aimY: number): void {
    playSound('soul')
    const commits = this.cfg.profile.recent_commits
    if (commits.length > 0) {
      this.commitBubble = `"${commits[this.commitIndex % commits.length]}"`
      this.commitIndex += 1
      this.commitBubbleTimer = 2.0
    }
    this.cameras.main.shake(90, 0.004)
    const color = AXIS_META[this.mainAxis].tint
    const levels = this.getAxisLevels()
    const mainLv = levels[this.mainAxis]
    this.spawnLightFlash(this.heroX, this.heroY - 28, color, 1.9, 170)

    if (this.mainAxis === 'frontend') {
      const baseAng = Math.atan2(aimY, aimX)
      if (mainLv >= 3) {
        const fireWave = (scale: number, dmg: number) => {
          this.cameras.main.shake(55, 0.003)
          this.spawnLightFlash(this.heroX, this.heroY - 28, 0x38bdf8, 1.5, 110)
          for (let i = 0; i < 6; i++) {
            const ang = baseAng + (i - 2.5) * 0.14
            this.spawnPlayerProj(this.heroX + Math.cos(ang) * 18, this.heroY - 32, Math.cos(ang) * 860, Math.sin(ang) * 860, {
              dmg: Math.round(dmg * this.dmgMult),
              pierceLeft: 0,
              homing: false,
              heavy: false,
              subAxis: 'frontend',
              scale,
              tint: 0x38bdf8,
              bounceLeft: 2,
              isMainVolley: true,
            })
          }
        }
        fireWave(0.44, 28)
        for (const delay of [260, 520]) {
          const tm = this.time.delayedCall(delay, () => {
            if (!this.runEnded && !this.roomPaused) fireWave(delay === 260 ? 0.39 : 0.36, 24)
          })
          this.feUltTimers.push(tm)
        }
      } else {
        const fireVolley = (scale: number, dmg: number) => {
          for (let i = -2; i <= 2; i++) {
            const ang = baseAng + i * 0.19
            this.spawnPlayerProj(this.heroX + Math.cos(ang) * 18, this.heroY - 32, Math.cos(ang) * 820, Math.sin(ang) * 820, {
              dmg: Math.round(dmg * this.dmgMult),
              pierceLeft: 0,
              homing: false,
              heavy: false,
              subAxis: 'frontend',
              scale,
              tint: 0x38bdf8,
              bounceLeft: mainLv >= 2 ? 2 : 0,
              isMainVolley: true,
            })
          }
        }
        fireVolley(0.42, 28)
        this.time.delayedCall(280, () => {
          if (!this.runEnded && !this.roomPaused) fireVolley(0.35, 22)
        })
      }
    } else if (this.mainAxis === 'backend') {
      const maxRegular = mainLv >= 3 ? 3 : mainLv >= 2 ? 2 : 1
      while (this.turrets.filter((t) => !t.isMini).length >= maxRegular) {
        const oldIdx = this.turrets.findIndex((t) => !t.isMini)
        if (oldIdx === -1) break
        const old = this.turrets.splice(oldIdx, 1)[0]
        old.sprite.destroy()
        old.shadow.destroy()
        old.glow.destroy()
      }
      const tx = Phaser.Math.Clamp(this.heroX + aimX * 78, ARENA.minX + 35, ARENA.maxX - 35)
      const ty = Phaser.Math.Clamp(this.heroY + aimY * 54, ARENA.minY + 35, ARENA.maxY - 25)
      const shadow = this.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.82, 0.48).setAlpha(0.55)
      const glow = this.add.image(tx, ty - 34, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(color).setScale(0.75).setAlpha(0.35)
      const sprite = this.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.31).setDepth(20 + ty * 0.01)
      const life = mainLv >= 3 ? 13.0 : mainLv >= 2 ? 12.0 : 8.5
      this.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life, fireCd: 0.25, shotCount: 0 })
      this.spawnRing(tx, ty - 22, color, 82)
    } else if (this.mainAxis === 'data') {
      const gx = Phaser.Math.Clamp(this.heroX + aimX * 210, ARENA.minX + 70, ARENA.maxX - 70)
      const gy = Phaser.Math.Clamp(this.heroY - 20 + aimY * 155, ARENA.minY + 70, ARENA.maxY - 70)
      const w = mainLv >= 3 ? 345 : mainLv >= 2 ? 310 : 230
      const h = mainLv >= 3 ? 240 : mainLv >= 2 ? 215 : 158
      const life = mainLv >= 3 ? 4.5 : mainLv >= 2 ? 4.2 : 3.5
      const g = this.add.graphics().setDepth(9)
      const decal = this.add
        .image(gx, gy, 'tex-decal-leak')
        .setDepth(8)
        .setDisplaySize(w * 1.1, h * 1.12)
        .setTint(0x4ade80)
        .setAlpha(0.72)
      this.zones.push({
        g,
        decal,
        x: gx,
        y: gy,
        w,
        h,
        kind: 'sinkhole',
        life,
        maxLife: life,
        tickTimer: 0,
        explodeDmg: mainLv >= 3 ? 95 : undefined,
        explodeRadius: mainLv >= 3 ? 220 : undefined,
      })
      this.spawnRing(gx, gy, color, w * 0.55)
    } else {
      const baseAng = Math.atan2(aimY, aimX)
      const slash = this.add.graphics().setDepth(34)
      const clearRadius = mainLv >= 3 ? 195 : mainLv >= 2 ? 170 : 145
      slash.lineStyle(mainLv >= 3 ? 22 : 18, color, 0.92)
      slash.beginPath()
      if (mainLv >= 3) {
        slash.arc(this.heroX, this.heroY - 30, 175, 0, Math.PI * 2)
      } else {
        slash.arc(this.heroX, this.heroY - 30, mainLv >= 2 ? 156 : 138, baseAng - 1.25, baseAng + 1.25)
      }
      slash.strokePath()
      this.tweens.add({ targets: slash, alpha: 0, scale: 1.22, duration: 250, onComplete: () => slash.destroy() })

      let cleared = 0
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 28)) <= clearRadius) {
          const orbX = p.x
          const orbY = p.y
          const orbVx = p.vx
          const orbVy = p.vy
          const orbDmg = p.dmg
          this.removeProjAt(i)
          cleared += 1
          // System Main Lv.2: Reverse proxy reflect cleared enemy orbs as oversized 2.2x homing bolts
          if (mainLv >= 2) {
            const target = this.findNearestEnemy(orbX, orbY, 600)
            const refAng = target
              ? Math.atan2(target.y - 24 - orbY, target.x - orbX)
              : Math.atan2(-orbVy, -orbVx)
            this.spawnPlayerProj(orbX, orbY, Math.cos(refAng) * 800, Math.sin(refAng) * 800, {
              dmg: Math.max(Math.round(38 * this.dmgMult), Math.round(orbDmg * 2.2)),
              pierceLeft: 1,
              homing: true,
              heavy: true,
              subAxis: 'system',
              scale: 0.52,
              tint: 0xf87171,
              isReflected: true,
            })
          }
        }
      }
      let hitCount = 0
      for (const e of [...this.enemies]) {
        if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= clearRadius) {
          hitCount += 1
          const dist = Math.hypot(e.x - this.heroX, e.y - this.heroY) || 1
          this.damageEnemy(e, Math.round((88 + cleared * 14) * this.dmgMult), ((e.x - this.heroX) / dist) * 190, ((e.y - this.heroY) / dist) * 190)
        }
      }
      // System Main Lv.3: +1 shield + 3s orbiting 4-talisman crimson firewall ring
      if (mainLv >= 3) {
        if (hitCount > 0 || cleared > 0) this.heroShield = Math.min(3, this.heroShield + 1)
        this.sysOrbitTimer = 3.0
        this.sysOrbitTick = 0
        for (const sp of this.sysOrbitSprites) sp.destroy()
        this.sysOrbitSprites = []
        for (let i = 0; i < 4; i++) {
          const sp = this.add
            .image(this.heroX, this.heroY - 28, 'proj-talisman')
            .setScale(0.46)
            .setTint(0xf87171)
            .setDepth(33)
          this.sysOrbitSprites.push(sp)
        }
      }
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.28)
    }
  }

  private castAwakeningBurst(aimX: number, aimY: number): void {
    playSound('soul')
    const color = AXIS_META[this.mainAxis].tint
    this.cameras.main.shake(210, 0.01)
    this.spawnRing(this.heroX, this.heroY - 26, color, 290)
    this.spawnLightFlash(this.heroX, this.heroY - 26, color, 3.6, 340)

    if (this.mainAxis === 'system') {
      // 절대 방화벽: 4s invulnerability + +2 shield + reflect nearby orbs at 2.5x
      this.heroShield = Math.min(4, this.heroShield + 2)
      this.sysUltTimer = 4.0
      this.iFrameTimer = Math.max(this.iFrameTimer, 4.0)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (!p.fromEnemy) continue
        const ox = p.x
        const oy = p.y
        const odmg = p.dmg
        this.removeProjAt(i)
        if (Math.hypot(ox - this.heroX, oy - (this.heroY - 26)) <= 320) {
          const target = this.findNearestEnemy(ox, oy, 640)
          const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(oy - this.heroY, ox - this.heroX)
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * 860, Math.sin(ang) * 860, {
            dmg: Math.max(Math.round(45 * this.dmgMult), Math.round(odmg * 2.5)),
            pierceLeft: 2,
            homing: true,
            heavy: true,
            subAxis: 'system',
            scale: 0.52,
            tint: 0xf87171,
            isReflected: true,
          })
        }
      }
      for (const e of [...this.enemies]) {
        const d = Math.hypot(e.x - this.heroX, e.y - this.heroY)
        if (d <= 290) {
          const safeD = d || 1
          this.damageEnemy(e, Math.round(160 * this.dmgMult), ((e.x - this.heroX) / safeD) * 240, ((e.y - this.heroY) / safeD) * 240)
        }
      }
      return
    }

    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].fromEnemy) this.removeProjAt(i)
    }

    if (this.mainAxis === 'frontend') {
      // 하이퍼 렌더 폭풍: 4 waves x 7 piercing cyan bolts toward aim
      const baseAng = Math.atan2(aimY, aimX)
      const fireStorm = () => {
        this.cameras.main.shake(65, 0.004)
        this.spawnLightFlash(this.heroX, this.heroY - 28, 0x38bdf8, 1.9, 120)
        for (let i = -3; i <= 3; i++) {
          const ang = baseAng + i * 0.11
          this.spawnPlayerProj(this.heroX + Math.cos(ang) * 18, this.heroY - 30, Math.cos(ang) * 940, Math.sin(ang) * 940, {
            dmg: Math.round(42 * this.dmgMult),
            pierceLeft: 2,
            homing: false,
            heavy: false,
            subAxis: 'frontend',
            scale: 0.48,
            tint: 0x38bdf8,
            isMainVolley: true,
          })
        }
      }
      fireStorm()
      for (const delay of [180, 360, 540]) {
        const tm = this.time.delayedCall(delay, () => {
          if (!this.runEnded && !this.roomPaused) fireStorm()
        })
        this.feUltTimers.push(tm)
      }
    } else if (this.mainAxis === 'backend') {
      // 오토스케일 클러스터: drop 4 turrets in a diamond around hero simultaneously (8s life)
      const offsets = [
        [115, 0],
        [-115, 0],
        [0, 78],
        [0, -78],
      ]
      for (const [ox, oy] of offsets) {
        const tx = Phaser.Math.Clamp(this.heroX + ox, ARENA.minX + 40, ARENA.maxX - 40)
        const ty = Phaser.Math.Clamp(this.heroY + oy, ARENA.minY + 40, ARENA.maxY - 30)
        const shadow = this.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.84, 0.48).setAlpha(0.55)
        const glow = this.add.image(tx, ty - 34, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(0xf59e0b).setScale(0.82).setAlpha(0.42)
        const sprite = this.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.32).setDepth(20 + ty * 0.01)
        this.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life: 8.0, fireCd: 0.15, shotCount: 0 })
        this.spawnRing(tx, ty - 22, 0xf59e0b, 78)
      }
    } else {
      // 테이블 드롭 대블랙홀: giant 4.5s central vortex pulling the whole arena + huge explosion
      const gx = Phaser.Math.Clamp(WORLD_W / 2 + aimX * 90, ARENA.minX + 180, ARENA.maxX - 180)
      const gy = Phaser.Math.Clamp(620 + aimY * 60, ARENA.minY + 140, ARENA.maxY - 120)
      const g = this.add.graphics().setDepth(9)
      const decal = this.add
        .image(gx, gy, 'tex-decal-leak')
        .setDepth(8)
        .setDisplaySize(510, 360)
        .setTint(0x4ade80)
        .setAlpha(0.82)
      this.zones.push({
        g,
        decal,
        x: gx,
        y: gy,
        w: 460,
        h: 320,
        kind: 'sinkhole',
        life: 4.5,
        maxLife: 4.5,
        tickTimer: 0,
        isUlt: true,
        explodeDmg: 140,
        explodeRadius: 280,
      })
      this.spawnRing(gx, gy, 0x4ade80, 260)
    }
  }

  private spawnPlayerProj(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      dmg: number
      pierceLeft: number
      homing: boolean
      heavy: boolean
      subAxis: SoulAxis
      scale: number
      tint?: number
      bounceLeft?: number
      isMainVolley?: boolean
      isReflected?: boolean
      clearsEnemyOrbs?: boolean
      pullRadius?: number
      isPrimary?: boolean
    }
  ): void {
    const sprite = this.add.image(x, y, 'proj-talisman').setScale(opts.scale).setDepth(30).setRotation(Math.atan2(vy, vx))
    if (opts.tint) sprite.setTint(opts.tint)
    const glow = this.add.image(x, y, 'fx-glow').setDepth(29).setBlendMode(Phaser.BlendModes.ADD).setTint(opts.tint ?? 0xffd166).setScale(opts.scale * 0.9).setAlpha(0.32)
    this.projectiles.push({
      sprite,
      glow,
      x,
      y,
      vx,
      vy,
      radius: opts.heavy ? 18 : 12,
      dmg: opts.dmg,
      life: 2.1,
      pierceLeft: opts.pierceLeft,
      hitIds: new Set(),
      homing: opts.homing,
      heavy: opts.heavy,
      subAxis: opts.subAxis,
      fromEnemy: false,
      bounceLeft: opts.bounceLeft ?? 0,
      isMainVolley: opts.isMainVolley ?? false,
      isReflected: opts.isReflected ?? false,
      clearsEnemyOrbs: opts.clearsEnemyOrbs ?? false,
      pullRadius: opts.pullRadius ?? 0,
      isPrimary: opts.isPrimary ?? false,
    })
  }

  private spawnEnemyOrb(x: number, y: number, vx: number, vy: number, dmg: number, scale = 0.72): void {
    const sprite = this.add.image(x, y, 'fx-enemy-orb').setScale(scale).setDepth(31)
    this.projectiles.push({
      sprite,
      x,
      y,
      vx,
      vy,
      radius: 10 * scale + 3,
      dmg,
      life: 4.5,
      pierceLeft: 0,
      hitIds: new Set(),
      homing: false,
      heavy: false,
      subAxis: 'system',
      fromEnemy: true,
    })
  }

  private updateTurrets(dt: number): void {
    const levels = this.getAxisLevels()
    const beMainLv = this.mainAxis === 'backend' ? levels.backend : 0
    const bePassiveDmgMult = this.mainAxis !== 'backend' && levels.backend >= 3 ? 1.3 : 1.0
    const hasBeData = this.hasDuo('be_data')
    const hasBeSys = this.hasDuo('be_sys')

    this.turretLinkGfx.clear()

    for (let i = this.turrets.length - 1; i >= 0; i--) {
      const t = this.turrets[i]
      t.life -= dt
      t.fireCd -= dt
      if (t.life <= 0) {
        t.sprite.destroy()
        t.shadow.destroy()
        t.glow.destroy()
        this.turrets.splice(i, 1)
        continue
      }
      // Duo BE+SYS: turret firewall ring destroys enemy orbs within 95px
      if (hasBeSys) {
        const ringAlpha = 0.25 + Math.sin(this.time.now * 0.01 + i) * 0.08
        this.turretLinkGfx.lineStyle(2, 0xfb923c, ringAlpha)
        this.turretLinkGfx.strokeCircle(t.x, t.y - 26, 95)
        for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
          const p = this.projectiles[pi]
          if (p.fromEnemy && Math.hypot(p.x - t.x, p.y - (t.y - 26)) <= 95) {
            this.spawnRing(p.x, p.y, 0xfb923c, 26)
            this.removeProjAt(pi)
          }
        }
      }
      if (t.fireCd <= 0 && this.enemies.length > 0) {
        const nearest = this.findNearestEnemy(t.x, t.y - 32, 600)
        if (nearest) {
          const inSinkhole =
            hasBeData &&
            this.zones.some((z) => z.kind === 'sinkhole' && Math.hypot(nearest.x - z.x, nearest.y - z.y) <= z.w * 0.72)
          t.fireCd = inSinkhole ? 0.21 : 0.42
          t.shotCount += 1
          const isPiercingBeam = beMainLv >= 2 && t.shotCount % 3 === 0
          const ang = Math.atan2(nearest.y - 24 - (t.y - 38), nearest.x - t.x)
          this.spawnPlayerProj(t.x, t.y - 38, Math.cos(ang) * (isPiercingBeam ? 860 : 680), Math.sin(ang) * (isPiercingBeam ? 860 : 680), {
            dmg: Math.round((t.isMini ? 16 : isPiercingBeam ? 36 : 24) * this.dmgMult * bePassiveDmgMult),
            pierceLeft: isPiercingBeam ? 3 : 1,
            homing: false,
            heavy: isPiercingBeam,
            subAxis: 'backend',
            scale: t.isMini ? 0.26 : isPiercingBeam ? 0.46 : 0.34,
            tint: inSinkhole ? 0xa3e635 : isPiercingBeam ? 0xffd166 : 0xf59e0b,
          })
        }
      }
    }

    // Backend Main Lv.3: Load-balancing electric fence linking ALL active turrets
    if (beMainLv >= 3 && this.turrets.length >= 2) {
      const pulse = 0.65 + Math.sin(this.time.now * 0.025) * 0.25
      this.turretLinkTick -= dt
      const dealTick = this.turretLinkTick <= 0
      if (dealTick) this.turretLinkTick = 0.28
      const hitSet = new Set<number>()
      for (let i = 0; i < this.turrets.length; i++) {
        for (let j = i + 1; j < this.turrets.length; j++) {
          const a = this.turrets[i]
          const b = this.turrets[j]
          this.turretLinkGfx.lineStyle(7, 0xf59e0b, pulse * 0.48)
          this.turretLinkGfx.lineBetween(a.x, a.y - 32, b.x, b.y - 32)
          this.turretLinkGfx.lineStyle(2.5, 0xfff5d6, pulse)
          this.turretLinkGfx.lineBetween(a.x, a.y - 32, b.x, b.y - 32)
          if (dealTick) {
            const abx = b.x - a.x
            const aby = b.y - a.y
            const lenSq = abx * abx + aby * aby || 1
            for (const e of [...this.enemies]) {
              if (hitSet.has(e.id)) continue
              const t = Phaser.Math.Clamp(((e.x - a.x) * abx + (e.y - a.y) * aby) / lenSq, 0, 1)
              const px = a.x + abx * t
              const py = a.y + aby * t
              if (Math.hypot(e.x - px, e.y - py) <= e.radius + 24) {
                hitSet.add(e.id)
                this.damageEnemy(e, Math.round(22 * this.dmgMult * bePassiveDmgMult), 0, 0, false, true)
              }
            }
          }
        }
      }
    }
  }

  private updateZones(dt: number): void {
    const dataMainLv = this.mainAxis === 'data' ? this.getAxisLevels().data : 0
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]
      if (z.kind === 'slow') {
        // Gentle organic ink ripple instead of static gray oval
        z.g.clear()
        const wave = 0.94 + Math.sin(this.time.now * 0.0028 + z.x) * 0.05
        z.g.lineStyle(2, 0x5c6656, 0.28)
        z.g.strokeEllipse(z.x, z.y, z.w * wave, z.h * wave)
        continue
      }
      z.life -= dt
      if (z.kind === 'sinkhole') {
        z.g.clear()
        const pulse = 0.65 + Math.sin(this.time.now * 0.012) * 0.2
        z.g.lineStyle(z.isUlt ? 4.5 : 3, 0x4ade80, z.isUlt ? 0.85 : 0.72)
        z.g.strokeEllipse(z.x, z.y, z.w * pulse, z.h * pulse)
        if (z.decal) z.decal.rotation += dt * (z.isUlt ? 2.1 : 1.4)
        z.tickTimer = (z.tickTimer ?? 0) - dt
        const pullRadius = z.isUlt ? z.w * 0.9 : z.w * 0.72
        const trapped: EnemyEntity[] = []
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - z.x, e.y - z.y)
          if (d <= pullRadius && d > 8) {
            const pull = e.kind === 'boss' || e.kind === 'boss-f2' || e.kind === 'boss-f3' ? 58 : z.isUlt ? 210 : 155
            e.x += ((z.x - e.x) / d) * pull * dt
            e.y += ((z.y - e.y) / d) * pull * dt
            if (d <= z.w * 0.72) trapped.push(e)
            if (z.tickTimer <= 0) this.damageEnemy(e, Math.round((z.isUlt ? 22 : 18) * this.dmgMult), 0, 0, false, true)
          }
        }
        // Data Main Lv.2: persistent live emerald JOIN tethers between trapped enemies
        if (dataMainLv >= 2 && trapped.length >= 2) {
          z.g.lineStyle(1.8, 0x4ade80, 0.34)
          for (let ti = 0; ti < trapped.length; ti++) {
            const a = trapped[ti]
            const b = trapped[(ti + 1) % trapped.length]
            z.g.lineBetween(a.x, a.y - 22, b.x, b.y - 22)
          }
        }
        if (z.tickTimer <= 0) z.tickTimer = 0.42
        if (z.life <= 0) {
          // Data Main Lv.3 or Q Ult: massive emerald detonation + 1.2s cooldown refund per kill
          if (z.explodeDmg || dataMainLv >= 3) {
            const expRadius = z.explodeRadius ?? 220
            const expDmg = z.explodeDmg ?? 95
            this.spawnRing(z.x, z.y, 0x4ade80, expRadius)
            this.spawnLightFlash(z.x, z.y, 0x4ade80, z.isUlt ? 3.8 : 2.9, 300)
            this.cameras.main.shake(z.isUlt ? 180 : 130, z.isUlt ? 0.009 : 0.0065)
            let sinkKills = 0
            for (const e of [...this.enemies]) {
              if (Math.hypot(e.x - z.x, e.y - z.y) <= expRadius) {
                const beforeHp = e.hp
                this.damageEnemy(e, Math.round(expDmg * this.dmgMult), 0, 0, true, true)
                if (beforeHp > 0 && e.hp <= 0) sinkKills += 1
              }
            }
            if (sinkKills > 0 && !z.isUlt) this.soulCd = Math.max(0, this.soulCd - sinkKills * 1.2)
          }
          z.g.destroy()
          z.decal?.destroy()
          this.zones.splice(i, 1)
        }
      } else if (z.kind === 'seal') {
        const prog = 1 - Math.max(0, z.life / z.maxLife)
        const urgent = prog > 0.75
        const flashOn = urgent && Math.floor(this.time.now / 65) % 2 === 0
        if (z.decal) {
          const pulse = 1.08 - prog * 0.08 + (flashOn ? 0.04 : 0)
          z.decal.setDisplaySize(z.w * 1.12 * pulse, z.h * 1.12 * pulse)
          z.decal.setTint(urgent ? (flashOn ? 0xff6b74 : 0xe63946) : 0xffffff)
          z.decal.setAlpha(0.68 + prog * 0.3)
        }
        if (z.label) {
          z.label.setAlpha(0.45 + prog * 0.55)
          z.label.setScale(0.92 + prog * 0.16)
          z.label.setColor(urgent ? '#ff4d5a' : '#e63946')
        }
        z.g.clear()
        // Subtle contracting elliptical ink-charge ring matching the brush decal (no square box)
        const charge = 0.25 + prog * 0.75
        z.g.lineStyle(2.5, urgent ? 0xff4d5a : 0xf59e0b, 0.35 + prog * 0.45)
        z.g.strokeEllipse(z.x, z.y, z.w * charge * 0.9, z.h * charge * 0.9)

        if (z.life <= 0) {
          this.spawnRing(z.x, z.y, 0xe63946, 118)
          this.spawnLightFlash(z.x, z.y, 0xe63946, 2.4, 220)
          this.cameras.main.shake(95, 0.0045)
          const stain = this.add
            .image(z.x, z.y, 'tex-inkpool-active')
            .setDepth(8)
            .setDisplaySize(z.w * 1.12, z.h * 1.12)
            .setTint(0x9b1c26)
            .setAlpha(0.8)
          this.tweens.add({ targets: stain, alpha: 0, duration: 850, onComplete: () => stain.destroy() })
          const ex = (this.heroX - z.x) / (z.w * 0.48)
          const ey = (this.heroY - z.y) / (z.h * 0.48)
          if (ex * ex + ey * ey <= 1) {
            this.damageHero(18)
          }
          z.g.destroy()
          z.decal?.destroy()
          z.label?.destroy()
          this.zones.splice(i, 1)
        }
      }
    }
  }

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]
      p.life -= dt
      if (p.homing && !p.fromEnemy && this.enemies.length > 0) {
        const target = this.findNearestEnemy(p.x, p.y, 360)
        if (target) {
          const curAng = Math.atan2(p.vy, p.vx)
          const wantAng = Math.atan2(target.y - 24 - p.y, target.x - p.x)
          const spd = Math.hypot(p.vx, p.vy)
          const diff = Phaser.Math.Angle.Wrap(wantAng - curAng)
          const nextAng = curAng + Phaser.Math.Clamp(diff, -dt * 5.2, dt * 5.2)
          p.vx = Math.cos(nextAng) * spd
          p.vy = Math.sin(nextAng) * spd
          p.sprite.setRotation(nextAng)
        }
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.sprite.setPosition(p.x, p.y)
      p.glow?.setPosition(p.x, p.y)

      if (p.life <= 0 || p.x < ARENA.minX - 40 || p.x > ARENA.maxX + 40 || p.y < ARENA.minY - 64 || p.y > ARENA.maxY + 32) {
        this.removeProjAt(i)
        continue
      }
      if (this.pillars.some((pil) => pil.blocksProjectiles && Math.abs(p.x - pil.x) < pil.rx && Math.abs(p.y - pil.y) < pil.ry + 20)) {
        this.removeProjAt(i)
        continue
      }
      // Player projectiles disperse Floor 3 blank-paper fog clouds ("설명하면 보인다")
      if (!p.fromEnemy && this.fogClouds.length > 0) {
        for (const fc of this.fogClouds) {
          if (Math.hypot(p.x - fc.x, p.y - fc.y) <= 130 * fc.baseScale) {
            fc.disperseTimer = Math.max(fc.disperseTimer, 3.2)
          }
        }
      }

      if (p.fromEnemy) {
        if (Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26)) <= p.radius + 15) {
          this.damageHero(p.dmg)
          this.removeProjAt(i)
        }
      } else {
        // System Main Lv.3 giant bulwark talisman clears enemy orbs along its path
        if (p.clearsEnemyOrbs) {
          for (let oi = this.projectiles.length - 1; oi >= 0; oi--) {
            if (oi === i) continue
            const orb = this.projectiles[oi]
            if (orb.fromEnemy && Math.hypot(orb.x - p.x, orb.y - p.y) <= p.radius + orb.radius + 10) {
              this.spawnRing(orb.x, orb.y, 0xf87171, 22)
              this.removeProjAt(oi)
              if (oi < i) i -= 1
            }
          }
        }
        let destroyed = false
        for (const e of [...this.enemies]) {
          if (p.hitIds.has(e.id)) continue
          const ey = e.kind === 'bat' ? e.y : e.y - e.radius * 0.85
          if (Math.hypot(p.x - e.x, p.y - ey) <= p.radius + e.radius) {
            p.hitIds.add(e.id)
            const isCrit = Math.random() < this.critBonus
            let finalDmg = isCrit ? Math.round(p.dmg * 1.65) : p.dmg
            if (this.hasShortReadmeCloseTrait && Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 210) {
              finalDmg = Math.round(finalDmg * 1.25)
            }
            const kn = p.heavy ? 120 : 28
            const spd = Math.hypot(p.vx, p.vy) || 1
            const levels = this.getAxisLevels()
            this.damageEnemy(e, finalDmg, (p.vx / spd) * kn, (p.vy / spd) * kn, isCrit)
            // Duo FE+DATA: pull nearby enemies slightly toward the impact point
            if (p.pullRadius && p.pullRadius > 0) {
              this.spawnRing(e.x, ey, 0x34d399, 68)
              for (const o of this.enemies) {
                if (o.id === e.id || o.kind === 'boss' || o.kind === 'boss-f2' || o.kind === 'boss-f3') continue
                const d = Math.hypot(o.x - e.x, o.y - e.y)
                if (d > 8 && d <= p.pullRadius) {
                  o.x += ((e.x - o.x) / d) * 22
                  o.y += ((e.y - o.y) / d) * 22
                }
              }
            }
            // Frontend Main Lv.3: primary shots trigger sky-blue lightning splash on hit
            if (p.isPrimary && this.mainAxis === 'frontend' && levels.frontend >= 3) {
              this.spawnRing(e.x, ey, 0x38bdf8, 72)
              for (const o of [...this.enemies]) {
                if (o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 75) {
                  this.damageEnemy(o, Math.max(1, Math.round(finalDmg * 0.35)), 0, 0, false, true)
                }
              }
            }
            // Frontend Passive Lv.3: crit staggers non-boss enemies
            if (isCrit && this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'frontend' && levels.frontend >= 3 && e.kind !== 'boss') {
              e.staggerTimer = Math.max(e.staggerTimer, 0.35)
            }
            // Frontend Main Lv.3: every 3rd main volley hit triggers cyan critical flash burst
            if (p.isMainVolley && this.mainAxis === 'frontend' && levels.frontend >= 3) {
              this.feVolleyHitCount += 1
              if (this.feVolleyHitCount % 3 === 0) {
                this.spawnRing(e.x, ey, 0x38bdf8, 95)
                this.spawnLightFlash(e.x, ey, 0x38bdf8, 1.5, 140)
                for (const o of [...this.enemies]) {
                  if (o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 95) {
                    this.damageEnemy(o, Math.round(32 * this.dmgMult), 0, 0, true, true)
                  }
                }
              }
            }
            if (p.subAxis === 'data' || this.hasCorrosionTrait) {
              e.burnTimer = 3.0
              e.burnStacks = Math.min(4, e.burnStacks + 1)
              // Data Passive Lv.3: 3-stack corrosion triggers toxic green burst
              if (
                this.cfg.profile.mode !== 'solo' &&
                this.mainAxis !== 'data' &&
                levels.data >= 3 &&
                e.burnStacks >= 3
              ) {
                e.burnStacks = 1
                this.spawnRing(e.x, ey, 0x4ade80, 105)
                for (const o of [...this.enemies]) {
                  if (o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 105) {
                    this.damageEnemy(o, Math.round(28 * this.dmgMult), 0, 0, false, true)
                  }
                }
              }
            }
            if (p.subAxis === 'frontend' && !p.heavy && !p.isMainVolley) {
              const other = this.enemies.find((o) => o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 135)
              if (other) {
                const arc = this.add.graphics().setDepth(35)
                arc.lineStyle(2.5, 0x38bdf8, 0.9)
                arc.lineBetween(e.x, ey, other.x, other.y - 20)
                this.tweens.add({ targets: arc, alpha: 0, duration: 120, onComplete: () => arc.destroy() })
                this.damageEnemy(other, Math.round(finalDmg * 0.45), 0, 0)
              }
            }
            if (p.subAxis === 'system') e.staggerTimer = Math.max(e.staggerTimer, 0.08)

            // Frontend Main Lv.2: chain bounce to up to 2 nearby enemies
            if ((p.bounceLeft ?? 0) > 0) {
              const next = this.enemies.find(
                (o) => !p.hitIds.has(o.id) && o.hp > 0 && Math.hypot(o.x - e.x, o.y - e.y) <= 155
              )
              if (next) {
                p.bounceLeft = (p.bounceLeft ?? 0) - 1
                const nEy = next.kind === 'bat' ? next.y : next.y - next.radius * 0.85
                const arc = this.add.graphics().setDepth(35)
                arc.lineStyle(2.5, 0x7dd3fc, 0.9)
                arc.lineBetween(e.x, ey, next.x, nEy)
                this.tweens.add({ targets: arc, alpha: 0, duration: 110, onComplete: () => arc.destroy() })
                const ang = Math.atan2(nEy - ey, next.x - e.x)
                p.x = e.x
                p.y = ey
                p.vx = Math.cos(ang) * spd
                p.vy = Math.sin(ang) * spd
                p.sprite.setRotation(ang)
                continue
              }
            }

            if (p.pierceLeft > 0) {
              p.pierceLeft -= 1
            } else {
              this.removeProjAt(i)
              destroyed = true
              break
            }
          }
        }
        if (destroyed) continue
      }
    }
  }

  private removeProjAt(idx: number): void {
    const p = this.projectiles[idx]
    p.sprite.destroy()
    p.glow?.destroy()
    this.projectiles.splice(idx, 1)
  }

  private restoreEnemyTint(e: EnemyEntity): void {
    if (e.elite && (e.kind === 'todo' || e.kind === 'chain' || e.kind === 'scarecrow')) e.sprite.setTint(0xf5c542)
    else if (e.kind === 'bat' && (e.batPhase === 'windup' || e.batPhase === 'lunge')) e.sprite.setTint(0xff6b6b)
    else if (e.kind === 'chain' && e.chainPhase === 'telegraph') e.sprite.setTint(0xff6b6b)
    else if (e.kind === 'wisp' && e.wispPhase === 'telegraph') e.sprite.setTint(0xffe066)
    else if (e.kind === 'scarecrow' && e.scarecrowPhase === 'windup') e.sprite.setTint(0xe5e0d5)
    else if (e.kind === 'tentacle' && e.tentaclePhase === 'telegraph') e.sprite.setTint(0xffac1c)
    else if (e.kind === 'stake') e.sprite.setTint(0xff99a0)
    else e.sprite.clearTint()
  }

  private updateInkPools(dt: number): void {
    for (const ip of this.inkPools) {
      const heroOn = Math.hypot(this.heroX - ip.x, this.heroY - ip.y) <= ip.radius * 0.9
      const heroNear = Math.hypot(this.heroX - ip.x, this.heroY - ip.y) <= 290
      ip.g.clear()

      if (ip.state === 'idle') {
        ip.cooldown = Math.max(0, ip.cooldown - dt)
        ip.sprite.setTexture(heroOn ? 'tex-inkpool-active' : 'tex-inkpool')
        if (heroOn) {
          // Gentle sticky ink slow applied via direct movement pull reduction
          this.heroX -= (this.heroX - ip.x) * dt * 0.4
          this.heroY -= (this.heroY - ip.y) * dt * 0.4
        }
        if (heroNear && ip.cooldown <= 0) {
          ip.state = 'warning'
          ip.timer = 0.65
          ip.sprite.setTexture('tex-inkpool-active')
          this.spawnRing(ip.x, ip.y, 0xffac1c, ip.radius)
        }
      } else {
        ip.timer -= dt
        const prog = 1 - Math.max(0, ip.timer / 0.65)
        ip.g.lineStyle(3, prog > 0.7 ? 0xe63946 : 0xffac1c, 0.4 + prog * 0.5)
        ip.g.strokeEllipse(ip.x, ip.y, ip.radius * (1.2 + prog * 0.7), ip.radius * (0.9 + prog * 0.55))
        if (ip.timer <= 0) {
          ip.state = 'idle'
          ip.cooldown = 3.8 + Math.random() * 1.4
          ip.sprite.setTexture('tex-inkpool')
          this.spawnRing(ip.x, ip.y, 0xe63946, ip.radius * 1.2)
          this.spawnLightFlash(ip.x, ip.y, 0xffac1c, 1.5, 180)
          if (heroOn && this.dashTimer <= 0) this.damageHero(14)
          for (let k = 0; k < 4; k++) {
            const ang = (Math.PI * 2 * k) / 4 + 0.4
            this.spawnEnemyOrb(ip.x, ip.y, Math.cos(ang) * 230, Math.sin(ang) * 230, 11, 0.72)
          }
        }
      }
    }
  }

  private updateFogClouds(dt: number): void {
    const nowSec = this.time.now * 0.001
    for (let i = this.fogClouds.length - 1; i >= 0; i--) {
      const fc = this.fogClouds[i]
      if (Math.hypot(this.heroX - fc.x, this.heroY - fc.y) <= 150 * fc.baseScale) {
        fc.disperseTimer = Math.max(fc.disperseTimer, 1.6)
      }
      if (fc.disperseTimer > 0) fc.disperseTimer = Math.max(0, fc.disperseTimer - dt)
      const wantAlpha = fc.disperseTimer > 0 ? 0.1 : 0.52
      const curAlpha = fc.sprite.alpha
      fc.sprite.setAlpha(curAlpha + (wantAlpha - curAlpha) * Math.min(1, dt * 6))
      fc.sprite.setPosition(fc.x + Math.sin(nowSec * 0.7 + fc.phase) * 14, fc.y + Math.cos(nowSec * 0.5 + fc.phase) * 8)
    }
  }

  // Reusable Floor 3 Boss patterns (kept standalone for future 염라대왕 pattern reuse)
  private castBossF3InkWave(e: EnemyEntity): void {
    const fireRing = (offset: number) => {
      for (let k = 0; k < 10; k++) {
        const ang = offset + (Math.PI * 2 * k) / 10
        this.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 265, Math.sin(ang) * 265, 14, 0.85)
      }
    }
    fireRing(0)
    this.time.delayedCall(350, () => {
      if (!this.runEnded && !this.roomPaused && e.hp > 0) fireRing(Math.PI / 10)
    })
  }

  private castBossF3CalligraphyStamp(e: EnemyEntity): void {
    const count = e.hp <= e.maxHp * 0.5 ? 3 : 2
    const glyphs = ['無', '空']
    for (let i = 0; i < count; i++) {
      const ox = i === 0 ? 0 : (Math.random() - 0.5) * 260
      const oy = i === 0 ? 0 : (Math.random() - 0.5) * 180
      const sx = Phaser.Math.Clamp(this.heroX + ox, ARENA.minX + 100, ARENA.maxX - 100)
      const sy = Phaser.Math.Clamp(this.heroY + oy, ARENA.minY + 90, ARENA.maxY - 90)
      const g = this.add.graphics().setDepth(9)
      const decal = this.add
        .image(sx, sy, 'fx-stamp-ring')
        .setDepth(8)
        .setDisplaySize(206, 140)
        .setRotation((Math.random() - 0.5) * 0.14)
        .setAlpha(0.75)
      const label = this.add
        .text(sx, sy, glyphs[i % glyphs.length], {
          fontFamily: 'Noto Sans KR, sans-serif',
          fontSize: '42px',
          fontStyle: 'bold',
          color: '#e5e0d5',
          stroke: '#0a0a0d',
          strokeThickness: 4,
        })
        .setOrigin(0.5)
        .setDepth(10)
        .setAlpha(0.4)
      this.zones.push({ g, decal, label, x: sx, y: sy, w: 184, h: 126, kind: 'seal', life: 0.95, maxLife: 0.95 })
    }
  }

  private castBossF3BlankFogSurge(): void {
    if (this.fogClouds.length >= 6) return
    const spots = [
      { x: 640, y: 580, scale: 1.05 },
      { x: 1024, y: 690, scale: 1.0 },
      { x: 1408, y: 580, scale: 1.05 },
    ]
    for (const sp of spots) {
      if (this.fogClouds.length >= 6) break
      this.spawnFogCloud(sp, true)
    }
  }

  private castBossF3TentacleErupt(): void {
    const activeTentacles = this.enemies.filter((o) => o.kind === 'tentacle' && o.hp > 0).length
    if (activeTentacles >= 3) return
    const targets = [...this.inkPools].sort(() => Math.random() - 0.5).slice(0, 2)
    for (const ip of targets) {
      ip.state = 'warning'
      ip.timer = 0.65
      this.spawnPortalEnemy('tentacle', ip.x, ip.y, false)
    }
  }

  private updateCollapseTiles(dt: number): void {
    for (let i = this.collapseTiles.length - 1; i >= 0; i--) {
      const ct = this.collapseTiles[i]
      const halfX = ct.size * 0.44
      const halfY = ct.size * 0.36
      const heroOn = Math.abs(this.heroX - ct.x) <= halfX && Math.abs(this.heroY - ct.y) <= halfY

      if (ct.state === 'intact') {
        ct.sprite.setPosition(ct.x, ct.y)
        if (heroOn && this.dashTimer <= 0) {
          ct.state = 'cracking'
          ct.timer = 0.85
          ct.sprite.setTexture('tile-collapse-f2-cracked')
          this.spawnRing(ct.x, ct.y, 0xe63946, ct.size * 0.52)
        }
      } else if (ct.state === 'cracking') {
        ct.timer -= dt
        const jitter = Math.sin(this.time.now * 0.08) * 3
        ct.sprite.setPosition(ct.x + jitter, ct.y)
        if (ct.timer <= 0) {
          ct.state = 'hole'
          ct.timer = ct.temp ? 3.2 : 4.5
          ct.sprite.setPosition(ct.x, ct.y)
          ct.sprite.setTexture('tile-collapse-f2-hole')
          this.spawnRing(ct.x, ct.y, 0x9b1c26, ct.size * 0.65)
          this.cameras.main.shake(70, 0.003)
        }
      } else {
        ct.timer -= dt
        if (heroOn && this.dashTimer <= 0) {
          this.damageHero(14)
          const dx = WORLD_W / 2 - this.heroX
          const dy = 670 - this.heroY
          const d = Math.hypot(dx, dy) || 1
          this.heroX += (dx / d) * 64
          this.heroY += (dy / d) * 48
        }
        if (ct.timer <= 0) {
          if (ct.temp) {
            ct.sprite.destroy()
            this.collapseTiles.splice(i, 1)
          } else {
            ct.state = 'intact'
            ct.sprite.setTexture('tile-collapse-f2')
            this.spawnRing(ct.x, ct.y, 0xf59e0b, ct.size * 0.45)
          }
        }
      }
    }
  }

  private updateWarpPads(dt: number): void {
    this.warpLinkGfx.clear()
    const drawnPairs = new Set<string>()
    for (const wp of this.warpPads) {
      if (wp.cooldown > 0) wp.cooldown = Math.max(0, wp.cooldown - dt)
      const ready = wp.cooldown <= 0
      wp.sprite.setTexture(ready ? 'tile-warp-f2' : 'tile-warp-f2-active')
      wp.glow.setAlpha(ready ? 0.25 + Math.sin(this.time.now * 0.006) * 0.08 : 0.03)
      wp.ring.clear()
      if (ready) {
        wp.ring.lineStyle(2.5, wp.color, 0.68)
        wp.ring.strokeEllipse(wp.x, wp.y, wp.radius * 1.95, wp.radius * 1.48)
      } else {
        const pct = 1 - wp.cooldown / wp.cooldownMax
        wp.ring.lineStyle(2, 0x52525b, 0.5)
        wp.ring.strokeEllipse(wp.x, wp.y, wp.radius * 1.85, wp.radius * 1.4)
        wp.ring.lineStyle(2.5, wp.color, 0.45)
        wp.ring.beginPath()
        wp.ring.arc(wp.x, wp.y, wp.radius * 0.72, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct)
        wp.ring.strokePath()
      }

      if (!drawnPairs.has(wp.pairId)) {
        drawnPairs.add(wp.pairId)
        this.warpLinkGfx.lineStyle(2, wp.color, ready ? 0.16 : 0.05)
        this.warpLinkGfx.lineBetween(wp.x, wp.y, wp.targetX, wp.targetY)
      }

      if (ready && Math.hypot(this.heroX - wp.x, this.heroY - wp.y) <= wp.radius * 0.72) {
        const partner = this.warpPads.find((p) => p.pairId === wp.pairId && p.id !== wp.id)
        this.spawnRing(wp.x, wp.y, wp.color, 95)
        this.spawnLightFlash(wp.x, wp.y, wp.color, 1.8, 180)
        this.heroX = wp.targetX
        this.heroY = wp.targetY
        this.iFrameTimer = Math.max(this.iFrameTimer, 0.3)
        playSound('dash')
        this.spawnRing(this.heroX, this.heroY, wp.color, 110)
        this.spawnLightFlash(this.heroX, this.heroY, wp.color, 2.0, 220)
        wp.cooldown = wp.cooldownMax
        if (partner) partner.cooldown = partner.cooldownMax
      }
    }
  }

  // Reusable Floor 2 Boss patterns (kept standalone for future 염라대왕 pattern reuse)
  private castBossF2ChainVolley(e: EnemyEntity, dx: number, dy: number): void {
    const baseAng = Math.atan2(dy, dx)
    this.telegraphGfx.lineStyle(4, 0xe63946, 0.85)
    this.telegraphGfx.lineBetween(e.x, e.y - 40, this.heroX, this.heroY - 24)
    this.time.delayedCall(380, () => {
      if (this.runEnded || this.roomPaused || e.hp <= 0) return
      if (this.dashTimer <= 0) {
        const pdx = e.x - this.heroX
        const pdy = e.y - this.heroY
        const pd = Math.hypot(pdx, pdy) || 1
        this.heroX += (pdx / pd) * 65
        this.heroY += (pdy / pd) * 48
        this.clampAndPushPillars(this.heroX, this.heroY, 20, (nx, ny) => {
          this.heroX = nx
          this.heroY = ny
        })
      }
      for (let k = -3; k <= 3; k++) {
        const ang = baseAng + k * 0.21
        this.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 320, Math.sin(ang) * 320, 15, 0.9)
      }
      this.spawnRing(e.x, e.y - 40, 0xe63946, 130)
    })
  }

  private castBossF2TearFloor(): void {
    const intact = this.collapseTiles
      .filter((ct) => ct.state === 'intact')
      .sort((a, b) => Math.hypot(a.x - this.heroX, a.y - this.heroY) - Math.hypot(b.x - this.heroX, b.y - this.heroY))
      .slice(0, 2)
    if (intact.length > 0) {
      for (const ct of intact) {
        ct.state = 'cracking'
        ct.timer = 0.95
        ct.sprite.setTexture('tile-collapse-f2-cracked')
        this.spawnRing(ct.x, ct.y, 0xe63946, ct.size * 0.65)
        this.spawnLightFlash(ct.x, ct.y, 0xe63946, 1.5, 220)
      }
    } else {
      const tmp = this.spawnCollapseTile({ x: this.heroX, y: this.heroY, size: 112 }, true)
      tmp.state = 'cracking'
      tmp.timer = 0.95
      tmp.sprite.setTexture('tile-collapse-f2-cracked')
      this.spawnRing(tmp.x, tmp.y, 0xe63946, 72)
    }
  }

  private castBossF2PlantStake(): void {
    const activeStakes = this.enemies.filter((o) => o.kind === 'stake' && o.hp > 0)
    if (activeStakes.length >= 2) return
    const angle = Math.random() * Math.PI * 2
    const sx = Phaser.Math.Clamp(this.heroX + Math.cos(angle) * 240, ARENA.minX + 120, ARENA.maxX - 120)
    const sy = Phaser.Math.Clamp(this.heroY + Math.sin(angle) * 160, ARENA.minY + 90, ARENA.maxY - 90)
    this.spawnEnemy('stake', sx, sy, true)
    this.spawnRing(sx, sy - 20, 0xf43f5e, 105)
    this.spawnLightFlash(sx, sy - 20, 0xf43f5e, 1.9, 260)
  }

  private updateEnemies(dt: number): void {
    this.telegraphGfx.clear()
    this.bossF2TetherGfx.clear()
    const todoPeers = this.enemies.filter((o) => o.kind === 'todo' && o.hp > 0)
    const bossF2 = this.enemies.find((o) => o.kind === 'boss-f2' && o.hp > 0)
    const pulse = 0.55 + Math.sin(this.time.now * 0.008) * 0.2
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (e.hp <= 0) continue

      if (e.burnTimer > 0) {
        e.burnTimer -= dt
        e.burnTick -= dt
        if (e.burnTick <= 0) {
          e.burnTick = 0.55
          this.damageEnemy(e, 7 * e.burnStacks, 0, 0, false, true)
          if (e.hp <= 0) continue
        }
      }

      const dx = this.heroX - e.x
      const dy = this.heroY - e.y
      const dist = Math.hypot(dx, dy) || 1
      const moveMult = e.staggerTimer > 0 ? 0.15 : 1.0
      e.staggerTimer = Math.max(0, e.staggerTimer - dt)

      if (e.kind === 'todo') {
        const { mx, my } = computeTodoStep({
          id: e.id,
          x: e.x,
          y: e.y,
          radius: e.radius,
          speed: e.speed,
          staggerTimer: e.staggerTimer,
          flankBias: Math.sin(e.bobOffset),
          heroX: this.heroX,
          heroY: this.heroY,
          peers: todoPeers,
        })
        e.x += (mx + e.vx) * dt
        e.y += (my + e.vy) * dt
        if (e.staggerTimer > 0) e.sprite.setScale(e.baseScale * 1.08, e.baseScale * 0.92)
        else e.sprite.setScale(e.baseScale)
      } else if (e.kind === 'bat') {
        const prevPhase = e.batPhase
        const res = stepBatAI(
          {
            phase: e.batPhase,
            timer: e.attackTimer,
            orbitDir: e.orbitDir,
            lungeDirX: e.lungeDirX,
            lungeDirY: e.lungeDirY,
          },
          {
            x: e.x,
            y: e.y,
            heroX: this.heroX,
            heroY: this.heroY,
            speed: e.speed,
            staggerTimer: e.staggerTimer,
            dt,
            rand: Math.random(),
          }
        )
        e.batPhase = res.nextState.phase
        e.attackTimer = res.nextState.timer
        e.orbitDir = res.nextState.orbitDir
        e.lungeDirX = res.nextState.lungeDirX
        e.lungeDirY = res.nextState.lungeDirY
        e.x += (res.mx + e.vx) * dt
        e.y += (res.my + e.vy) * dt

        if (res.enteredWindup) {
          this.spawnRing(e.x, e.y, 0xe63946, 38)
          this.restoreEnemyTint(e)
        } else if (res.enteredLunge) {
          this.spawnRing(e.x, e.y, 0xff4d6d, 28)
          this.restoreEnemyTint(e)
        } else if (prevPhase !== e.batPhase) {
          this.restoreEnemyTint(e)
        }

        if (e.batPhase === 'windup') {
          const prog = 1 - Math.max(0, e.attackTimer / ENEMY_ROLES.bat.windupSec)
          this.telegraphGfx.lineStyle(2 + prog * 3, 0xe63946, 0.3 + prog * 0.55)
          this.telegraphGfx.lineBetween(e.x, e.y, e.x + e.lungeDirX * 180, e.y + e.lungeDirY * 180)
          e.sprite.setScale(e.baseScale * 0.92, e.baseScale * 1.08)
        } else if (e.batPhase === 'lunge') {
          e.sprite.setScale(e.baseScale * 1.18, e.baseScale * 0.86)
        } else {
          e.sprite.setScale(e.baseScale)
        }
      } else if (e.kind === 'chain') {
        const res = stepChainAI(
          { phase: e.chainPhase ?? 'approach', timer: e.attackTimer, aimX: e.aimX ?? 0, aimY: e.aimY ?? 0 },
          { x: e.x, y: e.y, heroX: this.heroX, heroY: this.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
        )
        const prevP = e.chainPhase
        e.chainPhase = res.nextState.phase
        e.attackTimer = res.nextState.timer
        e.aimX = res.nextState.aimX
        e.aimY = res.nextState.aimY
        e.x += (res.mx + e.vx) * dt
        e.y += (res.my + e.vy) * dt
        if (prevP !== e.chainPhase) this.restoreEnemyTint(e)
        if (e.chainPhase === 'telegraph') {
          this.telegraphGfx.lineStyle(3, 0xe63946, 0.72)
          this.telegraphGfx.lineBetween(e.x, e.y - 28, this.heroX, this.heroY - 24)
        }
        if (res.firePull) {
          this.spawnRing(e.x, e.y - 24, 0xf43f5e, 64)
          if (this.dashTimer <= 0 && dist <= ENEMY_ROLES.chain.pullTriggerDist + 40) {
            this.heroX += ((e.x - this.heroX) / dist) * 58
            this.heroY += ((e.y - this.heroY) / dist) * 44
          }
          const ang = Math.atan2(dy, dx)
          this.spawnEnemyOrb(e.x, e.y - 28, Math.cos(ang) * 300, Math.sin(ang) * 300, e.dmg, 0.8)
        }
      } else if (e.kind === 'wisp') {
        const res = stepWispAI(
          { phase: e.wispPhase ?? 'hover', timer: e.attackTimer, orbitDir: e.orbitDir },
          { x: e.x, y: e.y, heroX: this.heroX, heroY: this.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt, rand: Math.random() }
        )
        const prevP = e.wispPhase
        e.wispPhase = res.nextState.phase
        e.attackTimer = res.nextState.timer
        e.orbitDir = res.nextState.orbitDir
        e.x += (res.mx + e.vx) * dt
        e.y += (res.my + e.vy) * dt
        if (prevP !== e.wispPhase) this.restoreEnemyTint(e)
        if (e.wispPhase === 'telegraph') {
          this.telegraphGfx.lineStyle(2.5, 0xf43f5e, 0.75)
          this.telegraphGfx.strokeCircle(e.x, e.y, 26)
        }
        if (res.doBlinkAndShoot) {
          this.spawnRing(e.x, e.y, 0x38bdf8, 46)
          const bAng = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 1.15 : -1.15)
          const nx = Phaser.Math.Clamp(e.x + Math.cos(bAng) * 180, ARENA.minX + 60, ARENA.maxX - 60)
          const ny = Phaser.Math.Clamp(e.y + Math.sin(bAng) * 130, ARENA.minY + 60, ARENA.maxY - 60)
          e.x = nx
          e.y = ny
          this.spawnRing(e.x, e.y, 0xf43f5e, 54)
          const shootAng = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          this.spawnEnemyOrb(e.x, e.y, Math.cos(shootAng) * ENEMY_ROLES.wisp.orbSpeed, Math.sin(shootAng) * ENEMY_ROLES.wisp.orbSpeed, e.dmg, 0.82)
        }
      } else if (e.kind === 'stake') {
        if (bossF2) {
          this.bossF2TetherGfx.lineStyle(4, 0xf43f5e, 0.55)
          this.bossF2TetherGfx.lineBetween(e.x, e.y - 48, bossF2.x, bossF2.y - 52)
        }
        e.attackTimer -= dt
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.4
          const ang = Math.atan2(dy, dx)
          this.spawnEnemyOrb(e.x, e.y - 46, Math.cos(ang) * 240, Math.sin(ang) * 240, 12, 0.78)
        }
      } else if (e.kind === 'scarecrow') {
        const res = stepScarecrowAI(
          { phase: e.scarecrowPhase ?? 'lurk', timer: e.attackTimer, dirX: e.lungeDirX, dirY: e.lungeDirY },
          { x: e.x, y: e.y, heroX: this.heroX, heroY: this.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
        )
        const prevP = e.scarecrowPhase
        e.scarecrowPhase = res.nextState.phase
        e.attackTimer = res.nextState.timer
        e.lungeDirX = res.nextState.dirX
        e.lungeDirY = res.nextState.dirY
        e.x += (res.mx + e.vx) * dt
        e.y += (res.my + e.vy) * dt
        if (prevP !== e.scarecrowPhase) this.restoreEnemyTint(e)
        const hiddenInFog = this.fogClouds.some(
          (fc) => fc.disperseTimer <= 0 && Math.hypot(e.x - fc.x, e.y - fc.y) <= 135 * fc.baseScale
        )
        e.sprite.setAlpha(hiddenInFog && e.scarecrowPhase === 'lurk' ? 0.36 : 1.0)
        if (e.scarecrowPhase === 'windup') {
          this.telegraphGfx.lineStyle(3, 0xe5e0d5, 0.72)
          this.telegraphGfx.lineBetween(e.x, e.y - 24, e.x + e.lungeDirX * 130, e.y - 24 + e.lungeDirY * 130)
        }
        if (res.enteredAmbush) this.spawnRing(e.x, e.y - 20, 0xe5e0d5, 58)
      } else if (e.kind === 'tentacle') {
        const res = stepTentacleAI(
          { phase: e.tentaclePhase ?? 'idle', timer: e.attackTimer },
          { x: e.x, y: e.y, heroX: this.heroX, heroY: this.heroY, dt }
        )
        const prevP = e.tentaclePhase
        e.tentaclePhase = res.nextState.phase
        e.attackTimer = res.nextState.timer
        if (prevP !== e.tentaclePhase) this.restoreEnemyTint(e)
        if (e.tentaclePhase === 'telegraph') {
          this.telegraphGfx.lineStyle(3, 0xffac1c, 0.75)
          this.telegraphGfx.strokeEllipse(e.x, e.y, 220, 150)
        }
        if (res.fireSweep) {
          this.spawnRing(e.x, e.y, 0xffac1c, 120)
          if (Math.hypot(this.heroX - e.x, this.heroY - e.y) <= 122 && this.dashTimer <= 0) {
            this.damageHero(e.dmg)
          }
          const baseAng = Math.atan2(dy, dx)
          for (const off of [-0.35, 0, 0.35]) {
            this.spawnEnemyOrb(e.x, e.y - 24, Math.cos(baseAng + off) * 260, Math.sin(baseAng + off) * 260, 11, 0.78)
          }
        }
      } else if (e.kind === 'boss-f3') {
        e.x += (dx / dist) * e.speed * 0.62 * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * 0.62 * moveMult * dt + e.vy * dt
        e.attackTimer -= dt
        const stage = e.phaseStage ?? 0
        if (stage === 0 && e.hp <= e.maxHp * 0.75) {
          e.phaseStage = 1
          this.bossBanner = '백지두루마리 — "여백 속에 숨어라…"'
          this.bossBannerTimer = 1.6
          playSound('gong')
          for (const sp of FLOOR3_ROOMS[2].bossPhase1Summons ?? []) {
            this.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
          }
        } else if (stage === 1 && e.hp <= e.maxHp * 0.5) {
          e.phaseStage = 2
          this.bossBanner = '백지두루마리 — "먹물도 마르지 못할 것이다!"'
          this.bossBannerTimer = 1.6
          playSound('gong')
          for (const sp of FLOOR3_ROOMS[2].bossPhase2Summons ?? []) {
            this.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
          }
        } else if (stage === 2 && e.hp <= e.maxHp * 0.25) {
          e.phaseStage = 3
          this.bossBanner = '백지두루마리 — "無… 모두 백지로 되돌아라!"'
          this.bossBannerTimer = 1.8
          playSound('gong')
          for (const sp of FLOOR3_ROOMS[2].bossPhase3Summons ?? []) {
            this.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
          }
        }
        if (e.attackTimer <= 0) {
          e.patternStep = (e.patternStep + 1) % 4
          if (e.patternStep === 0) {
            e.attackTimer = 2.5
            this.castBossF3InkWave(e)
          } else if (e.patternStep === 1) {
            e.attackTimer = 2.4
            this.castBossF3CalligraphyStamp(e)
          } else if (e.patternStep === 2) {
            e.attackTimer = 2.6
            this.castBossF3BlankFogSurge()
          } else {
            e.attackTimer = 2.7
            this.castBossF3TentacleErupt()
          }
        }
      } else if (e.kind === 'boss-f2') {
        e.x += (dx / dist) * e.speed * 0.68 * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * 0.68 * moveMult * dt + e.vy * dt
        e.attackTimer -= dt
        const stage = e.phaseStage ?? 0
        if (stage === 0 && e.hp <= e.maxHp * 0.65) {
          e.phaseStage = 1
          this.spawnRing(e.x, e.y - 45, 0xf43f5e, 190)
          this.bossBanner = '허공나루 — "302 리다이렉트! 흩어져라!"'
          this.bossBannerTimer = 1.6
          playSound('gong')
          for (const sp of FLOOR2_ROOMS[2].bossPhase1Summons ?? []) {
            this.spawnPortalEnemy(sp.kind as SpawnableEnemyKind, sp.x, sp.y, sp.elite)
          }
        } else if (stage === 1 && e.hp <= e.maxHp * 0.3) {
          e.phaseStage = 2
          this.spawnRing(e.x, e.y - 45, 0xe63946, 220)
          this.bossBanner = '허공나루 — "모든 링크가 끊어질 시간이다!"'
          this.bossBannerTimer = 1.8
          playSound('gong')
          for (const sp of FLOOR2_ROOMS[2].bossPhase2Summons ?? []) {
            this.spawnPortalEnemy(sp.kind as SpawnableEnemyKind, sp.x, sp.y, sp.elite)
          }
        }
        if (e.attackTimer <= 0) {
          e.patternStep = (e.patternStep + 1) % 3
          if (e.patternStep === 0) {
            e.attackTimer = 2.6
            this.castBossF2ChainVolley(e, dx, dy)
          } else if (e.patternStep === 1) {
            e.attackTimer = 2.4
            this.castBossF2TearFloor()
          } else {
            e.attackTimer = 2.8
            this.castBossF2PlantStake()
          }
        }
      } else {
        // Boss: 만년초안
        e.x += (dx / dist) * e.speed * 0.72 * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * 0.72 * moveMult * dt + e.vy * dt
        e.attackTimer -= dt
        if (!e.phaseSummoned && e.hp <= e.maxHp * 0.5) {
          e.phaseSummoned = true
          this.spawnRing(e.x, e.y - 45, 0xf59e0b, 180)
          for (const sp of FLOOR1_ROOMS[this.currentRoom - 1]?.bossSummons ?? []) {
            this.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
          }
        }
        if (e.attackTimer <= 0) {
          e.patternStep = (e.patternStep + 1) % 2
          if (e.patternStep === 0) {
            e.attackTimer = 2.6
            const baseAng = Math.atan2(dy, dx)
            for (let k = 0; k < 12; k++) {
              const ang = baseAng + (Math.PI * 2 * k) / 12
              this.spawnEnemyOrb(e.x, e.y - 58, Math.cos(ang) * 280, Math.sin(ang) * 280, 14, 0.85)
            }
          } else {
            e.attackTimer = 2.3
            const g = this.add.graphics().setDepth(9)
            const decal = this.add
              .image(this.heroX, this.heroY, 'fx-stamp-ring')
              .setDepth(8)
              .setDisplaySize(196, 134)
              .setRotation((Math.random() - 0.5) * 0.16)
              .setAlpha(0.72)
            const label = this.add
              .text(this.heroX, this.heroY, '내일 하자', {
                fontFamily: 'Noto Sans KR, sans-serif',
                fontSize: '18px',
                fontStyle: 'bold',
                color: '#e63946',
                stroke: '#0a0a0d',
                strokeThickness: 3,
              })
              .setOrigin(0.5)
              .setDepth(10)
              .setAlpha(0.45)
            this.zones.push({ g, decal, label, x: this.heroX, y: this.heroY, w: 176, h: 120, kind: 'seal', life: 1.05, maxLife: 1.05 })
          }
        }
      }

      e.vx *= Math.pow(0.06, dt)
      e.vy *= Math.pow(0.06, dt)
      const preX = e.x
      const preY = e.y
      this.clampAndPushPillars(e.x, e.y, e.radius * 0.8, (nx, ny) => {
        e.x = nx
        e.y = ny
      })
      if (e.kind === 'bat' && e.batPhase === 'lunge' && Math.hypot(e.x - preX, e.y - preY) > 2) {
        e.batPhase = 'recover'
        e.attackTimer = ENEMY_ROLES.bat.recoverSec
        this.restoreEnemyTint(e)
      }

      const bob =
        e.kind === 'bat' || e.kind === 'wisp'
          ? Math.sin(this.time.now * 0.008 + e.bobOffset) * 9
          : e.kind === 'stake'
            ? 0
            : Math.abs(Math.sin(this.time.now * 0.006 + e.bobOffset)) * -4
      e.sprite.setPosition(e.x, e.y + bob)
      if (e.kind !== 'stake') {
        e.sprite.setFlipX(e.kind === 'bat' && (e.batPhase === 'windup' || e.batPhase === 'lunge') ? e.lungeDirX < 0 : dx < 0)
      }
      e.sprite.setDepth(20 + e.y * 0.01)
      e.shadow.setPosition(e.x, e.kind === 'bat' || e.kind === 'wisp' ? e.y + 26 : e.y - 2)

      // Eerie eyes glow stronger through unexplored smog
      const isBossLike = e.kind === 'boss' || e.kind === 'boss-f2' || e.kind === 'boss-f3'
      const eyeY = e.y + bob - (isBossLike ? 88 : e.kind === 'stake' ? 62 : e.kind === 'bat' || e.kind === 'wisp' ? 4 : 32)
      e.eyeGlow.setPosition(e.x, eyeY)
      if (e.kind === 'bat' && e.batPhase === 'windup') {
        e.eyeGlow.setScale(0.78).setAlpha(0.95)
      } else if (e.kind === 'bat' && e.batPhase === 'lunge') {
        e.eyeGlow.setScale(0.65).setAlpha(0.9)
      } else {
        e.eyeGlow.setScale(isBossLike ? 0.95 : 0.42).setAlpha(this.isExplored(e.x, e.y) ? 0.12 : pulse)
      }

      if (dist <= e.radius + 16) {
        this.damageHero(e.dmg)
        if (e.kind === 'bat' && e.batPhase === 'lunge') {
          e.batPhase = 'recover'
          e.attackTimer = ENEMY_ROLES.bat.recoverSec
          this.restoreEnemyTint(e)
        }
      }
    }
  }

  private damageEnemy(
    e: EnemyEntity,
    rawDmg: number,
    knockX: number,
    knockY: number,
    isCrit = false,
    isDot = false,
    isShared = false
  ): void {
    if (e.hp <= 0) return
    let dmg = rawDmg
    const isBoss = e.kind === 'boss' || e.kind === 'boss-f2' || e.kind === 'boss-f3'
    if (this.hasLowStarBossTrait && (isBoss || this.enemies.length === 1)) {
      dmg = Math.round(dmg * 1.2)
    }
    // Red 404 stake grants boss-f2 35% shield until destroyed
    if (e.kind === 'boss-f2' && this.enemies.some((o) => o.kind === 'stake' && o.hp > 0)) {
      dmg = Math.max(1, Math.round(dmg * 0.65))
    }
    e.hp -= dmg
    const knockScale =
      isBoss || e.kind === 'stake' || e.kind === 'tentacle'
        ? e.kind === 'stake' || e.kind === 'tentacle'
          ? 0
          : 0.2
        : e.kind === 'todo'
          ? e.elite
            ? ENEMY_ROLES.todo.eliteKnockbackScale
            : ENEMY_ROLES.todo.knockbackScale
          : ENEMY_ROLES.bat.knockbackScale
    e.vx += knockX * knockScale
    e.vy += knockY * knockScale
    if (e.kind === 'todo' && !isDot) {
      e.staggerTimer = Math.max(
        e.staggerTimer,
        e.elite ? ENEMY_ROLES.todo.eliteHitFlinchSec : ENEMY_ROLES.todo.hitFlinchSec
      )
    }
    this.awakening = Math.min(100, this.awakening + (e.kind === 'boss' ? 1.8 : 2.6))

    // Data Main Lv.2: JOIN damage sharing across enemies inside an active sinkhole
    if (!isShared && !isDot && this.mainAxis === 'data' && this.getAxisLevels().data >= 2) {
      for (const z of this.zones) {
        if (z.kind !== 'sinkhole') continue
        if (Math.hypot(e.x - z.x, e.y - z.y) <= z.w * 0.72) {
          const shareDmg = Math.max(1, Math.round(dmg * 0.35))
          for (const other of [...this.enemies]) {
            if (other.id !== e.id && other.hp > 0 && Math.hypot(other.x - z.x, other.y - z.y) <= z.w * 0.72) {
              const link = this.add.graphics().setDepth(35)
              link.lineStyle(2, 0x4ade80, 0.75)
              link.lineBetween(e.x, e.y - 24, other.x, other.y - 24)
              this.tweens.add({ targets: link, alpha: 0, duration: 120, onComplete: () => link.destroy() })
              this.damageEnemy(other, shareDmg, 0, 0, false, true, true)
            }
          }
          break
        }
      }
    }

    e.sprite.setTintFill(0xffffff)
    this.time.delayedCall(55, () => {
      if (e.sprite.active) this.restoreEnemyTint(e)
    })
    if (isCrit) {
      this.hitstopTimer = 0.032
      this.cameras.main.shake(65, 0.003)
    }
    const txt = this.add.text(e.x + (Math.random() * 18 - 9), e.y - (e.kind === 'boss' ? 128 : 50), `${dmg}`, {
      fontFamily: 'Space Grotesk, sans-serif',
      fontSize: isCrit ? '20px' : '15px',
      fontStyle: 'bold',
      color: isCrit ? '#F5C542' : '#F4F4F5',
      stroke: '#080808',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(44)
    this.tweens.add({ targets: txt, y: txt.y - 28, alpha: 0, duration: 420, onComplete: () => txt.destroy() })

    if (e.hp <= 0) {
      this.kills += 1
      playSound('kill')
      if (this.hasHighStarOrbTrait && (e.elite || e.kind === 'boss')) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 16)
      }
      // Data Passive Lv.2: killing corroded enemy heals +3 HP
      if (
        e.burnTimer > 0 &&
        this.cfg.profile.mode !== 'solo' &&
        this.mainAxis !== 'data' &&
        this.getAxisLevels().data >= 2
      ) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 3)
      }
      // Data Main Lv.3: corroded enemies detonate on death for green AoE chain blast
      if (
        e.burnTimer > 0 &&
        this.cfg.profile.mode !== 'solo' &&
        this.mainAxis === 'data' &&
        this.getAxisLevels().data >= 3
      ) {
        this.spawnRing(e.x, e.y - 24, 0x4ade80, 115)
        this.spawnLightFlash(e.x, e.y - 24, 0x4ade80, 1.5, 160)
        for (const other of [...this.enemies]) {
          if (other.id !== e.id && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) <= 115) {
            other.burnTimer = Math.max(other.burnTimer, 2.0)
            this.damageEnemy(other, Math.round(45 * this.dmgMult), 0, 0, false, true, true)
          }
        }
      }
      this.spawnRing(e.x, e.y - 24, e.kind === 'boss' ? 0xf5c542 : 0xe63946, e.kind === 'boss' ? 195 : 58)
      if (e.elite || e.kind === 'boss') {
        this.spawnLightFlash(e.x, e.y - 24, e.kind === 'boss' ? 0xf5c542 : 0xe63946, e.kind === 'boss' ? 3.2 : 1.7, e.kind === 'boss' ? 360 : 180)
      }
      e.sprite.destroy()
      e.shadow.destroy()
      e.eyeGlow.destroy()
      const idx = this.enemies.indexOf(e)
      if (idx !== -1) this.enemies.splice(idx, 1)
    }
  }

  private damageHero(dmg: number): void {
    if (this.iFrameTimer > 0 || this.runEnded) return
    if (this.heroShield > 0) {
      this.heroShield -= 1
      this.iFrameTimer = 0.7
      playSound('hit')
      const files = this.cfg.profile.key_files
      this.shieldFileBubble = files.length > 0 ? `[${files[Math.floor(Math.random() * files.length)]}] 방어` : '철벽 방어'
      this.shieldFileTimer = 1.6
      this.spawnRing(this.heroX, this.heroY - 26, 0xf87171, 88)
      // System Passive Lv.2: shield break shockwave
      if (this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'system' && this.getAxisLevels().system >= 2) {
        this.spawnRing(this.heroX, this.heroY - 26, 0xf87171, 165)
        this.spawnLightFlash(this.heroX, this.heroY - 26, 0xf87171, 2.0, 200)
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - this.heroX, e.y - this.heroY) || 1
          if (d <= 165) {
            this.damageEnemy(e, Math.round(32 * this.dmgMult), ((e.x - this.heroX) / d) * 240, ((e.y - this.heroY) / d) * 240)
          }
        }
      }
      // Duo DATA+SYS: shield break spawns a 2s mini black hole + heals 10 HP
      if (this.hasDuo('data_sys')) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 10)
        const g = this.add.graphics().setDepth(9)
        const decal = this.add
          .image(this.heroX, this.heroY, 'tex-decal-leak')
          .setDepth(8)
          .setDisplaySize(220, 155)
          .setTint(0x4ade80)
          .setAlpha(0.7)
        this.zones.push({ g, decal, x: this.heroX, y: this.heroY, w: 210, h: 145, kind: 'sinkhole', life: 2.0, maxLife: 2.0, tickTimer: 0 })
        this.spawnRing(this.heroX, this.heroY - 20, 0x4ade80, 115)
      }
      return
    }
    playSound('hit')
    this.heroHp = Math.max(0, this.heroHp - dmg)
    this.iFrameTimer = 0.75
    this.cameras.main.shake(130, 0.006)
    this.hero.setTintFill(0xe63946)
    this.time.delayedCall(90, () => {
      if (this.hero.active) this.hero.clearTint()
    })
    if (this.heroHp <= 0) {
      this.finishRun(false)
    }
  }

  private clampAndPushPillars(x: number, y: number, r: number, apply: (nx: number, ny: number) => void): void {
    let nx = Phaser.Math.Clamp(x, ARENA.minX + r * 0.4, ARENA.maxX - r * 0.4)
    let ny = Phaser.Math.Clamp(y, ARENA.minY, ARENA.maxY)
    for (const p of this.pillars) {
      const dx = nx - p.x
      const dy = ny - p.y
      const minX = p.rx + r * 0.65
      const minY = p.ry + r * 0.55
      if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
        const px = minX - Math.abs(dx)
        const py = minY - Math.abs(dy)
        if (px < py) nx += dx >= 0 ? px : -px
        else ny += dy >= 0 ? py : -py
      }
    }
    apply(nx, ny)
  }

  private findNearestEnemy(x: number, y: number, maxDist: number): EnemyEntity | null {
    let best: EnemyEntity | null = null
    let bestD = maxDist
    for (const e of this.enemies) {
      const d = Math.hypot(e.x - x, e.y - y)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    return best
  }

  private spawnDustPuff(x: number, y: number): void {
    const puff = this.add.circle(x + (Math.random() * 14 - 7), y, 5 + Math.random() * 4, 0x9ca38f, 0.36).setDepth(11)
    this.tweens.add({
      targets: puff,
      scaleX: 2.1,
      scaleY: 1.5,
      y: y - 6,
      alpha: 0,
      duration: 260,
      onComplete: () => puff.destroy(),
    })
  }

  private spawnAfterimage(): void {
    const img = this.add.image(this.heroX, this.heroY, 'hero-action', 1).setOrigin(0.5, 0.94).setScale(HERO_SCALE).setFlipX(!this.heroFacingRight).setTint(AXIS_META[this.mainAxis].tint).setAlpha(0.42).setDepth(18)
    this.tweens.add({ targets: img, alpha: 0, duration: 170, onComplete: () => img.destroy() })
  }

  private spawnRing(x: number, y: number, tint: number, radius: number): void {
    const g = this.add.graphics().setDepth(33)
    g.lineStyle(4, tint, 0.85)
    g.strokeCircle(x, y, 16)
    this.tweens.add({
      targets: g,
      alpha: 0,
      scaleX: radius / 16,
      scaleY: radius / 16,
      duration: 280,
      onComplete: () => g.destroy(),
    })
  }

  private spawnLightFlash(x: number, y: number, tint: number, scale: number, durationMs: number): void {
    const flash = this.add
      .image(x, y, 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setScale(scale * 0.6)
      .setAlpha(0.55)
    this.tweens.add({
      targets: flash,
      scaleX: scale * 1.25,
      scaleY: scale * 1.25,
      alpha: 0,
      duration: durationMs,
      onComplete: () => flash.destroy(),
    })
  }

  private finishRun(cleared: boolean): void {
    this.runEnded = true
    playSound(cleared ? 'clear' : 'death')
    const verdict = this.tracker.buildVerdict({
      cleared,
      reachedRoom: this.currentRoom,
      totalRooms: TOTAL_ROOMS,
      durationSec: (this.time.now - this.runStartMs) / 1000,
      kills: this.kills,
      initialMain: this.initialMain,
    })
    this.bus.emit('runEnd', verdict)
  }

  private emitHud(): void {
    const boss = this.enemies.find((e) => e.kind === 'boss' || e.kind === 'boss-f2' || e.kind === 'boss-f3')
    const roomLabel = ALL_ROOMS[this.currentRoom - 1]?.label ?? ALL_ROOMS[0].label
    const queuedCount = this.pendingWaves.reduce((sum, w) => sum + w.spawns.length, 0)
    const activeHostiles = this.enemies.filter((e) => e.kind !== 'stake').length
    const bossName = boss
      ? boss.kind === 'boss-f3'
        ? "묵언판관 '백지두루마리'"
        : boss.kind === 'boss-f2'
          ? "단절판관 '허공나루'"
          : "태만판관 '만년초안'"
      : null
    this.bus.emit('hud', {
      hp: Math.round(this.heroHp),
      maxHp: this.heroMaxHp,
      shield: this.heroShield,
      room: this.currentRoom,
      totalRooms: TOTAL_ROOMS,
      roomLabel,
      enemiesLeft: activeHostiles + this.pendingPortalCount + queuedCount,
      bossName,
      bossBanner: this.bossBanner,
      bossHp: boss ? Math.max(0, Math.round(boss.hp)) : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      soulCdPct: Math.max(0, Math.min(1, 1 - this.soulCd / (this.soulCdMax * this.soulCdMult))),
      dashCdPct: Math.max(0, Math.min(1, 1 - this.dashCd / (1.0 * this.dashCdMult))),
      awakeningPct: Math.round(this.awakening),
      mainAxis: this.mainAxis,
      subAxis: this.subAxis,
      liveAxes: this.tracker.getPercentages(),
      axisLevels: this.getAxisLevels(),
      axisStacks: this.tracker.getAxisStacks(),
      activeDuos: this.cfg.profile.mode === 'solo' ? [] : this.tracker.getActiveDuos(this.mainAxis),
      commitBubble: this.commitBubble,
      shieldFileBubble: this.shieldFileBubble,
      evolvedNotice: this.evolvedNotice,
    })
  }
}
