import Phaser from 'phaser'
import type {
  AnyEnemyKind,
  ArenaHost,
  BossWipeKind,
  EmberMote,
  EnemyEntity,
  HazardZone,
  PendingWave,
  PillarEntity,
  ProjEntity,
  SpawnableEnemyKind,
  TurretEntity,
} from './arenaTypes'
import { computePillarSafeShadowQuad, isBlockedByPillar } from './bossMechanics'
import { ENEMY_ROLES } from './enemyBehavior'
import {
  ACT2_BASE_PARRY_CD,
  Act2LoadoutTracker,
  FORBIDDEN_PATCH_META,
  LEGACY_ECHO_META,
  MUTATION_CORE_META,
  type Act2ChoiceCard,
} from './Act2LoadoutTracker'
import {
  ACT1_FINAL_ROOM,
  ACT2_FIRST_ROOM,
  ALL_FLOOR_ROOMS,
  ENEMY_SPAWN_SPECS,
  TOTAL_ROOMS,
  getFloorNumberForRoom,
  getRoomIndexInFloor,
  isBossKind,
  isBossRoomNumber,
  isFloorEntryRoom,
  isMidBossKind,
} from './enemyRegistry'
import type { GameEventBus } from './EventBus'
import { ARENA_TEXTURE_URLS, getArenaTextureKeyForRoom, getEvictableArenaTextures } from './arenaTextures'
import { Act1CombatLoadout, Act2CombatLoadout, type PlayerCombatLoadout } from './combat/PlayerCombatSystem'
import { ProjectileSystem, type PlayerProjOptions } from './combat/ProjectileSystem'
import { ARENA, HERO_SPAWN, PILLAR_COLLIDER, WORLD_H, WORLD_W } from './floor1Layout'
import { FLOOR4_CENTER } from './floor4Layout'
import { createFloorControllers, type FloorController } from './floors'
import { DesktopInputAdapter } from './InputAdapter'
import {
  evaluateJustSpaceWindow,
  generateKeySequence,
  isShockwaveHittingHero,
  shouldIgnoreWrongQteKey,
  stepKeySequence,
  type RaidKey,
} from './raidMechanics'
import { playSound, resolveCombatBgmTrack, setBgmTrack } from './sound'
import { SoulDriftTracker } from './SoulDriftTracker'
import {
  consumeControlsGuideForFloor,
  createControlsGuideState,
  type ControlsGuideState,
} from './controlsGuideState'
import {
  AXIS_META,
  DUO_SYNERGY_META,
  type BrandChoice,
  type DuoSynergyId,
  type RunConfig,
  type SoulAxis,
} from './types'

const FOG_W = 1024
const FOG_H = 576
const FOG_COLS = 32
const FOG_ROWS = 18

const ENTITY_SCALE = 0.85
const HERO_SCALE = 0.34 * ENTITY_SCALE
const SOUL_SCALE = 0.26 * ENTITY_SCALE

const FLOOR_MOTE_STYLE: Record<
  number,
  { c1: number; c2: number; dir: -1 | 1; alpha1: number; alpha2: number; speedMult: number }
> = {
  1: { c1: 0xffac1c, c2: 0xd6cbb8, dir: -1, alpha1: 0.5, alpha2: 0.26, speedMult: 0.9 },
  2: { c1: 0xf43f5e, c2: 0xff8a65, dir: -1, alpha1: 0.58, alpha2: 0.32, speedMult: 1.25 },
  3: { c1: 0xe5e0d5, c2: 0x4b5563, dir: 1, alpha1: 0.42, alpha2: 0.34, speedMult: 0.75 },
  4: { c1: 0x2dd4bf, c2: 0xa78bfa, dir: -1, alpha1: 0.52, alpha2: 0.34, speedMult: 1.0 },
  5: { c1: 0xffac1c, c2: 0x64748b, dir: -1, alpha1: 0.45, alpha2: 0.22, speedMult: 0.7 },
  6: { c1: 0xf5c542, c2: 0xfb7185, dir: 1, alpha1: 0.56, alpha2: 0.38, speedMult: 0.85 },
  7: { c1: 0x38bdf8, c2: 0xf59e0b, dir: -1, alpha1: 0.52, alpha2: 0.3, speedMult: 1.05 },
  8: { c1: 0x22d3ee, c2: 0x67e8f9, dir: -1, alpha1: 0.58, alpha2: 0.36, speedMult: 1.3 },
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
  private heroFloorLight?: Phaser.GameObjects.Image
  private soulFloorLight?: Phaser.GameObjects.Image
  private ambientLights: {
    sprite: Phaser.GameObjects.Image
    baseAlpha: number
    phase: number
    baseScaleX: number
    baseScaleY: number
  }[] = []
  private fogRT!: Phaser.GameObjects.RenderTexture
  private fogBrush!: Phaser.GameObjects.Image
  private fogStamp!: Phaser.GameObjects.Image
  private offscreenGfx!: Phaser.GameObjects.Graphics
  private telegraphGfx!: Phaser.GameObjects.Graphics
  private turretLinkGfx!: Phaser.GameObjects.Graphics
  private bossVignetteGfx!: Phaser.GameObjects.Graphics
  private bossVignetteDrawn = false
  private sysUltAuraDrawn = false
  private bossWipeDrawn = false
  private exitBeacon?: Phaser.GameObjects.Image
  private embers: EmberMote[] = []
  private emberDir: -1 | 1 = -1
  private emberSpeedMult = 1
  private readonly floors: FloorController[] = createFloorControllers()
  private readonly enemyOwnerMap = new Map<AnyEnemyKind, FloorController>()
  private activeFloor!: FloorController
  private host!: ArenaHost
  private isRoomTransitioning = false
  private soulIsolated = false
  private soulCageX = 0
  private soulCageY = 0
  private prevHeroX = WORLD_W / 2
  private explored = new Uint8Array(FOG_COLS * FOG_ROWS)
  private lastRevealX = -9999
  private lastRevealY = -9999
  private lastDarknessMs = -999
  private lastDarknessSig = ''
  private pendingArenaTex: string | null = null
  private loadingArenaKeys = new Set<string>()
  private dmgTextPool: Phaser.GameObjects.Text[] = []
  private dmgTextCursor = 0
  private ringPool: Phaser.GameObjects.Image[] = []
  private ringCursor = 0
  private controlsGuideState: ControlsGuideState = createControlsGuideState()
  private controlsGuidePaused = false
  private controlsGuidePauseStartMs = 0
  private userPaused = false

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
  private dashPiercedIds = new Set<number>()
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
  private floorIntroPaused = false
  private runEnded = false

  // Stat modifiers from brands & traits
  private dmgMult = 1.0
  private fireRateMult = 1.0
  private moveSpeedMult = 1.0
  private dashCdMult = 1.0
  private soulCdMult = 1.0
  private critBonus = 0
  private hasCorrosionTrait = false
  private hasLightHoming = false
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
  private projectileSystem!: ProjectileSystem
  private act1Loadout!: PlayerCombatLoadout
  private act2Loadout!: PlayerCombatLoadout
  private combatLoadout!: PlayerCombatLoadout
  private act2Tracker!: Act2LoadoutTracker
  private isAct2 = false
  private activeParryWindowTimer = 0
  private activeParryWindowRadius = 92
  private activeParryCooldown = 0
  private activeParryHitCount = 0
  private activeParryGfx?: Phaser.GameObjects.Graphics
  private txAnchor: {
    x: number
    y: number
    life: number
    sprite: Phaser.GameObjects.Image
    glow: Phaser.GameObjects.Image
  } | null = null
  private pendingAct2PatchAfterCore = false
  private claimedRewardRooms = new Set<number>()
  private pendingJumpRewards: number[] = []
  private currentJumpRewardRoom: number | null = null
  private pillars: PillarEntity[] = []
  private zones: HazardZone[] = []
  private turrets: TurretEntity[] = []
  private healOrbs: {
    sprite: Phaser.GameObjects.Image
    glow: Phaser.GameObjects.Image
    x: number
    y: number
    heal: number
    life: number
    bobPhase: number
  }[] = []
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
  private beDroneShotCount = 0
  private beDroneAngle = 0
  private beDroneSprite?: Phaser.GameObjects.Image
  private sysShieldAngle = Math.PI
  private sysShieldRespawn = 0
  private sysShieldSprite?: Phaser.GameObjects.Image
  private feDashHasteTimer = 0
  private turretLinkTick = 0
  private sysShieldRegenTimer = 0
  private sysEShieldCd = 0
  private roomAdvanceTimer: Phaser.Time.TimerEvent | null = null
  private feUltTimers: Phaser.Time.TimerEvent[] = []
  private sysOrbitTimer = 0
  private sysOrbitAngle = 0
  private sysOrbitTick = 0
  private sysOrbitSprites: Phaser.GameObjects.Image[] = []
  private sysUltTimer = 0
  private sysUltPulseTick = 0
  private sysUltOuter?: Phaser.GameObjects.Image
  private sysUltInner?: Phaser.GameObjects.Image
  private sysUltCore?: Phaser.GameObjects.Image
  private aimX = 1
  private aimY = 0
  private activeQte: {
    title: string
    keys: RaidKey[]
    index: number
    elapsed: number
    timeLeft: number
    maxTime: number
    wrongFlashTimer: number
    onSuccess: () => void
    onFail: () => void
  } | null = null
  private activeParry: {
    title: string
    boss: EnemyEntity
    timeLeft: number
    maxTime: number
    windowSec: number
    ringImg: Phaser.GameObjects.Image
    bossRingImg: Phaser.GameObjects.Image
    onSuccess: () => void
    onFail: () => void
  } | null = null
  private shockwaves: {
    sprite: Phaser.GameObjects.Image
    x: number
    y: number
    radius: number
    maxRadius: number
    speed: number
    dmg: number
    hitHero: boolean
  }[] = []
  private qteKeyHandler?: (ev: KeyboardEvent) => void
  private bossWipeGfx!: Phaser.GameObjects.Graphics
  private bossWipeText!: Phaser.GameObjects.Text
  private bossBarrierCooldown = 0
  private bossWipe: {
    boss: EnemyEntity
    kind: BossWipeKind
    timer: number
    maxTimer: number
    dmg: number
    onDetonate: () => void
  } | null = null

  constructor(cfg: RunConfig, bus: GameEventBus) {
    super('HellArenaScene')
    this.cfg = cfg
    this.bus = bus
    this.mainAxis = cfg.mainAxis
    this.subAxis = cfg.subAxis
    this.initialMain = cfg.mainAxis
    this.tracker = new SoulDriftTracker(cfg.profile.axes, cfg.mainAxis)
    for (const f of this.floors) {
      for (const k of f.ownedEnemyKinds) {
        this.enemyOwnerMap.set(k, f)
      }
    }
    this.activeFloor = this.floors[0]
  }

  preload(): void {
    const startTex = getArenaTextureKeyForRoom(this.cfg.startRoom ?? 1)
    const startUrl = ARENA_TEXTURE_URLS[startTex]
    if (startUrl) this.load.image(startTex, startUrl)
    this.load.spritesheet('hero-front', '/game/sprites/hero-walk-front.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-back', '/game/sprites/hero-walk-back.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-action', '/game/sprites/hero-action.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-angel-front', '/game/sprites/hero-angel-walk-front.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-angel-back', '/game/sprites/hero-angel-walk-back.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-angel-action', '/game/sprites/hero-angel-action.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.image('soul', '/game/sprites/soul-companion.webp')
    this.load.image('proj-talisman', '/game/fx/talisman-proj.webp')
    this.load.image('turret-be', '/game/props/turret-be.webp')
    this.load.image('prop-drone-be', '/game/props/prop-drone-be.webp')
    this.load.image('prop-shield-sys', '/game/props/prop-shield-sys.webp')
    this.load.image('prop-tx-anchor', '/game/props/prop-tx-anchor.webp')
    this.load.image('proj-enemy-ember', '/game/fx/proj-enemy-ember.webp')
    this.load.image('proj-fe-blade', '/game/fx/proj-fe-blade.webp')
    this.load.image('proj-data-rune', '/game/fx/proj-data-rune.webp')
    this.load.image('proj-sys-wave', '/game/fx/proj-sys-wave.webp')
    this.load.image('tex-fog-wisps', '/game/textures/fog-wisps.webp')
    this.load.image('tex-decal-leak', '/game/textures/decal-leak.webp')
    this.load.image('tex-card-hanji', '/game/textures/card-hanji.webp')
    this.load.image('fx-stamp-ring', '/game/fx/decal-stamp-ring-f3.webp')
    for (const f of this.floors) {
      f.preload(this)
    }
  }

  create(): void {
    this.createProceduralTextures()
    this.initStatsFromProfile()

    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H)
    this.cameras.main.setZoom(1.15)

    const initialArenaTex = getArenaTextureKeyForRoom(this.cfg.startRoom ?? 1)
    this.pendingArenaTex = initialArenaTex
    this.arenaBg = this.add.image(WORLD_W / 2, WORLD_H / 2, initialArenaTex).setDisplaySize(WORLD_W, WORLD_H).setDepth(0)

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
    this.anims.create({
      key: 'angel-walk-front',
      frames: this.anims.generateFrameNumbers('hero-angel-front', { start: 0, end: 3 }),
      frameRate: 9,
      repeat: -1,
    })
    this.anims.create({
      key: 'angel-walk-back',
      frames: this.anims.generateFrameNumbers('hero-angel-back', { start: 0, end: 3 }),
      frameRate: 9,
      repeat: -1,
    })

    this.heroShadow = this.add.image(this.heroX, this.heroY, 'fx-shadow').setDepth(10).setScale(0.78 * ENTITY_SCALE, 0.45 * ENTITY_SCALE).setAlpha(0.55)
    this.hero = this.add.sprite(this.heroX, this.heroY, 'hero-front', 0).setOrigin(0.5, 0.94).setScale(HERO_SCALE).setDepth(20)
    this.heroEyeGlow = this.add.image(this.heroX, this.heroY - 42, 'fx-glow').setDepth(32).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffac1c).setScale(0.38 * ENTITY_SCALE).setAlpha(0.28)

    if (this.cfg.profile.mode !== 'solo') {
      this.soulShadow = this.add.image(this.soulX, this.soulY + 32, 'fx-shadow').setDepth(10).setScale(0.42 * ENTITY_SCALE, 0.24 * ENTITY_SCALE).setAlpha(0.32)
      this.soulGlow = this.add.image(this.soulX, this.soulY, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(AXIS_META[this.mainAxis].tint).setScale(0.78 * ENTITY_SCALE).setAlpha(0.38)
      this.soulSprite = this.add.image(this.soulX, this.soulY, 'soul').setScale(SOUL_SCALE).setTint(this.mixTint(AXIS_META[this.mainAxis].tint)).setDepth(21)
    }

    // 2-Layer parallax mist + exploration Fog-of-War RenderTexture
    this.groundMistLayer = this.add
      .tileSprite(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 'tex-fog-wisps')
      .setDepth(7)
      .setAlpha(0.14)
      .setTint(0x4c6284)

    this.heroFloorLight = this.add
      .image(this.heroX, this.heroY + 8, 'fx-glow')
      .setDepth(8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xffb347)
      .setScale(2.4, 1.35)
      .setAlpha(0.15)

    if (this.cfg.profile.mode !== 'solo') {
      this.soulFloorLight = this.add
        .image(this.soulX, this.soulY + 26, 'fx-glow')
        .setDepth(8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(AXIS_META[this.mainAxis].tint)
        .setScale(1.55, 0.9)
        .setAlpha(0.13)
    }

    const ambientSpecs = [
      { x: WORLD_W / 2, y: ARENA.minY + 130, sx: 5.4, sy: 2.8, baseAlpha: 0.11, phase: 0 },
      { x: WORLD_W / 2, y: WORLD_H * 0.54, sx: 6.2, sy: 3.3, baseAlpha: 0.08, phase: 2.1 },
      { x: WORLD_W / 2, y: ARENA.maxY - 120, sx: 4.6, sy: 2.2, baseAlpha: 0.07, phase: 4.2 },
    ]
    this.ambientLights = ambientSpecs.map((spec) => ({
      sprite: this.add
        .image(spec.x, spec.y, 'fx-glow')
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setScale(spec.sx, spec.sy)
        .setAlpha(spec.baseAlpha),
      baseAlpha: spec.baseAlpha,
      phase: spec.phase,
      baseScaleX: spec.sx,
      baseScaleY: spec.sy,
    }))

    this.exitBeacon = this.add
      .image(WORLD_W / 2, ARENA.minY + 12, 'fx-glow')
      .setDepth(9)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf5c542)
      .setScale(2.8, 1.35)
      .setAlpha(0)

    this.turretLinkGfx = this.add.graphics().setDepth(28)
    this.bossWipeGfx = this.add.graphics().setDepth(12)
    this.bossWipeText = this.add
      .text(WORLD_W / 2, 460, '', {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '26px',
        fontStyle: 'bold',
        color: '#ff4d5a',
        stroke: '#0a0a0d',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(44)
      .setVisible(false)
    this.sysUltOuter = this.add
      .image(this.heroX, this.heroY - 26, 'fx-hex-seal')
      .setDepth(13)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf43f5e)
      .setVisible(false)
    this.sysUltInner = this.add
      .image(this.heroX, this.heroY - 26, 'fx-ring-brush')
      .setDepth(13)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xffd166)
      .setVisible(false)
    this.sysUltCore = this.add
      .image(this.heroX, this.heroY - 26, 'fx-glow')
      .setDepth(12)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf87171)
      .setScale(2.8)
      .setVisible(false)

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

    this.host = this.createArenaHost()
    const self = this
    this.projectileSystem = new ProjectileSystem({
      scene: self,
      get enemies() { return self.enemies },
      get pillars() { return self.pillars },
      get activeFloor() { return self.activeFloor },
      get arenaHost() { return self.host },
      get currentRoom() { return self.currentRoom },
      get heroX() { return self.heroX },
      get heroY() { return self.heroY },
      get dmgMult() { return self.dmgMult },
      get critBonus() { return self.critBonus },
      get critChance() { return self.isAct2 ? self.act2Tracker.getCritChance() : self.critBonus },
      get critMult() { return self.isAct2 ? self.act2Tracker.getCritMult() : 1.65 },
      get mainAxis() { return self.mainAxis },
      get isSolo() { return self.cfg.profile.mode === 'solo' },
      get isAct2() { return self.isAct2 },
      get hasCorrosionTrait() { return self.hasCorrosionTrait },
      get hasShortReadmeCloseTrait() { return self.hasShortReadmeCloseTrait },
      getAxisLevels: () => self.getAxisLevels(),
      findNearestEnemy: (x, y, maxDist) => self.findNearestEnemy(x, y, maxDist),
      damageEnemy: (e, rawDmg, kx, ky, isCrit, isDot, isShared, hx, hy) =>
        self.damageEnemy(e, rawDmg, kx, ky, isCrit, isDot, isShared, hx, hy),
      damageHero: (dmg) => self.damageHero(dmg),
      spawnRing: (x, y, tint, radius) => self.spawnRing(x, y, tint, radius),
      spawnLightFlash: (x, y, tint, scale, durationMs) => self.spawnLightFlash(x, y, tint, scale, durationMs),
      incrementFeVolleyHitCount: () => {
        self.feVolleyHitCount += 1
        return self.feVolleyHitCount
      },
    })
    this.projectiles = this.projectileSystem.list
    this.act2Tracker = new Act2LoadoutTracker(this.mainAxis)
    this.act1Loadout = new Act1CombatLoadout({
      scene: self,
      get heroX() { return self.heroX },
      get heroY() { return self.heroY },
      get mainAxis() { return self.mainAxis },
      get subAxis() { return self.subAxis },
      get isSolo() { return self.cfg.profile.mode === 'solo' },
      get dmgMult() { return self.dmgMult },
      get hasLightHoming() { return self.hasLightHoming },
      get shotCount() { return self.shotCount },
      get turrets() { return self.turrets },
      get zones() { return self.zones },
      get enemies() { return self.enemies },
      get projectiles() { return self.projectileSystem.list },
      get feUltTimers() { return self.feUltTimers },
      get sysOrbitSprites() { return self.sysOrbitSprites },
      get isRunBlocked() { return self.runEnded || self.roomPaused || self.floorIntroPaused || self.controlsGuidePaused },
      getAxisLevels: () => self.getAxisLevels(),
      hasDuo: (id) => self.hasDuo(id),
      spawnPlayerProj: (x, y, vx, vy, opts) => self.projectileSystem.spawnPlayerProj(x, y, vx, vy, opts),
      removeProjAt: (idx) => self.projectileSystem.removeAt(idx),
      findNearestEnemy: (x, y, maxDist) => self.findNearestEnemy(x, y, maxDist),
      damageEnemy: (e, rawDmg, kx, ky) => self.damageEnemy(e, rawDmg, kx, ky),
      spawnRing: (x, y, tint, radius) => self.spawnRing(x, y, tint, radius),
      spawnLightFlash: (x, y, tint, scale, durationMs) => self.spawnLightFlash(x, y, tint, scale, durationMs),
      shakeCamera: (duration, intensity) => self.cameras.main.shake(duration, intensity),
      grantIFrame: (minSec) => { self.iFrameTimer = Math.max(self.iFrameTimer, minSec) },
      addShield: (amt, cap) => { self.heroShield = Math.min(cap, self.heroShield + amt) },
      tryGrantSysEShield: () => {
        if (self.sysEShieldCd > 0 || self.heroShield >= 2) return false
        self.sysEShieldCd = 10.0
        self.heroShield = Math.min(2, self.heroShield + 1)
        return true
      },
      setSysOrbit: (timerSec, sprites) => {
        self.sysOrbitTimer = timerSec
        self.sysOrbitTick = 0
        self.sysOrbitSprites = sprites
      },
      activateSysUlt: (durationSec) => {
        self.sysUltTimer = durationSec
        self.sysUltPulseTick = 0.05
      },
      triggerCommitBubble: () => {
        const commits = self.cfg.profile.recent_commits
        if (commits.length > 0) {
          self.commitBubble = `"${commits[self.commitIndex % commits.length]}"`
          self.commitIndex += 1
          self.commitBubbleTimer = 2.0
        }
      },
    })
    this.act2Loadout = new Act2CombatLoadout({
      scene: self,
      get tracker() { return self.act2Tracker },
      get heroX() { return self.heroX },
      get heroY() { return self.heroY },
      get heroHp() { return self.heroHp },
      get heroShield() { return self.heroShield },
      get enemies() { return self.enemies },
      get projectiles() { return self.projectileSystem.list },
      spawnPlayerProj: (x, y, vx, vy, opts) => self.projectileSystem.spawnPlayerProj(x, y, vx, vy, opts),
      removeProjAt: (idx) => self.projectileSystem.removeAt(idx),
      findNearestEnemy: (x, y, maxDist) => self.findNearestEnemy(x, y, maxDist),
      damageEnemy: (e, rawDmg, kx, ky) => self.damageEnemy(e, rawDmg, kx, ky),
      spendBloodCost: (hpCost) => {
        if (self.heroShield > 0) {
          self.heroShield -= 1
        } else {
          self.heroHp = Math.max(1, self.heroHp - hpCost)
        }
      },
      healHero: (amount) => {
        self.heroHp = Math.min(self.heroMaxHp, self.heroHp + amount)
      },
      addShield: (amt, cap) => {
        self.heroShield = Math.min(cap, self.heroShield + amt)
      },
      grantIFrame: (minSec) => {
        self.iFrameTimer = Math.max(self.iFrameTimer, minSec)
      },
      setHeroPos: (x, y) => {
        self.heroX = x
        self.heroY = y
      },
      clampHero: () => {
        self.clampAndPushPillars(self.heroX, self.heroY, 20, (nx, ny) => {
          self.heroX = nx
          self.heroY = ny
        })
      },
      spawnRing: (x, y, tint, radius) => self.spawnRing(x, y, tint, radius),
      spawnLightFlash: (x, y, tint, scale, durationMs) => self.spawnLightFlash(x, y, tint, scale, durationMs),
      spawnFloatingText: (x, y, text, color, durationMs) => self.host.spawnFloatingText(x, y, text, color, durationMs),
      shakeCamera: (duration, intensity) => self.cameras.main.shake(duration, intensity),
      triggerHitstop: (sec) => { self.hitstopTimer = Math.max(self.hitstopTimer, sec) },
      flashHeroForeheadGold: () => {
        self.spawnLightFlash(self.heroX, self.heroY - 48, 0xfde047, 1.35, 190)
      },
      triggerTxAnchor: (aimX, aimY) => self.triggerTxAnchor(aimX, aimY),
      onActiveParryTriggered: (radius, windowSec) => {
        self.activeParryWindowTimer = windowSec
        self.activeParryWindowRadius = radius
        self.activeParryCooldown = ACT2_BASE_PARRY_CD
        self.activeParryHitCount = 0
        playSound('moktak')
        self.spawnRing(self.heroX, self.heroY - 26, 0x38bdf8, radius * 0.9)
      },
    })
    this.combatLoadout = this.act1Loadout
    for (const f of this.floors) {
      f.init?.(this.host)
    }

    this.inputAdapter = new DesktopInputAdapter(this)
    this.qteKeyHandler = (ev: KeyboardEvent) => {
      if (ev.repeat || !this.activeQte || this.runEnded || this.roomPaused || this.floorIntroPaused || this.controlsGuidePaused || this.userPaused) return
      let key: RaidKey | null = null
      if (ev.code === 'ArrowUp') key = 'UP'
      else if (ev.code === 'ArrowDown') key = 'DOWN'
      else if (ev.code === 'ArrowLeft') key = 'LEFT'
      else if (ev.code === 'ArrowRight') key = 'RIGHT'
      else if (ev.code === 'Space') key = 'SPACE'
      if (!key) return
      ev.preventDefault()
      const q = this.activeQte
      const result = stepKeySequence(q.keys, q.index, key)
      if (result === 'advance') {
        q.index += 1
        playSound('moktak')
        this.spawnRing(this.heroX, this.heroY - 26, 0x4ade80, 72)
        this.emitHud()
      } else if (result === 'complete') {
        const done = q.onSuccess
        this.activeQte = null
        playSound('clear')
        playSound('gong')
        this.clearEnemyProjectiles()
        this.iFrameTimer = Math.max(this.iFrameTimer, 0.6)
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.14)
        this.cameras.main.shake(220, 0.011)
        this.spawnLightFlash(this.heroX, this.heroY - 26, 0xf5c542, 3.2, 380)
        done()
        this.emitHud()
      } else {
        if (shouldIgnoreWrongQteKey(q.elapsed)) return
        q.timeLeft = Math.max(0.05, q.timeLeft - 0.4)
        q.wrongFlashTimer = 0.22
        playSound('hit')
        this.cameras.main.shake(90, 0.006)
        this.emitHud()
      }
    }
    window.addEventListener('keydown', this.qteKeyHandler)

    let cleaned = false
    const cleanup = () => {
      if (cleaned) return
      cleaned = true
      if (this.qteKeyHandler) {
        window.removeEventListener('keydown', this.qteKeyHandler)
        this.qteKeyHandler = undefined
      }
      this.clearEntities()
      for (const f of this.floors) f.destroy()
      this.inputAdapter?.destroy()
      this.fogBrush?.destroy()
      this.fogStamp?.destroy()
      this.turretLinkGfx?.destroy()
      this.bossWipeGfx?.destroy()
      this.bossWipeText?.destroy()
      this.sysUltOuter?.destroy()
      this.sysUltInner?.destroy()
      this.sysUltCore?.destroy()
      this.bossVignetteGfx?.destroy()
      this.cameras.main?.resetFX()
      for (const m of this.embers) m.obj.destroy()
      this.embers = []
    }
    this.events.once('shutdown', cleanup)
    this.events.once('destroy', cleanup)

    this.runStartMs = this.time.now
    const initialRoom = Math.max(1, Math.min(TOTAL_ROOMS, Math.round(this.cfg.startRoom ?? 1)))
    this.claimedRewardRooms.clear()
    this.pendingJumpRewards = []
    this.currentJumpRewardRoom = null
    this.queueSkippedRewardsBefore(initialRoom)
    this.loadRoom(initialRoom)
    if (!this.floorIntroPaused && !this.controlsGuidePaused && this.pendingJumpRewards.length > 0) {
      this.openNextPendingJumpReward()
    }
    this.emitHud()
  }

  private queueSkippedRewardsBefore(targetRoom: number): void {
    if (targetRoom <= ACT1_FINAL_ROOM) {
      const skipped = [3, 7, 11, 15, 19].filter((r) => r < targetRoom && !this.claimedRewardRooms.has(r))
      if (this.cfg.profile.mode === 'solo') {
        for (const r of skipped) {
          this.claimedRewardRooms.add(r)
          this.dmgMult += 0.25
          this.fireRateMult += 0.12
          this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 25)
        }
        return
      }
      this.pendingJumpRewards.push(...skipped)
    } else if (targetRoom > ACT2_FIRST_ROOM) {
      if (!this.claimedRewardRooms.has(ACT2_FIRST_ROOM)) this.pendingJumpRewards.push(ACT2_FIRST_ROOM)
      if (targetRoom >= ACT2_FIRST_ROOM + 2 && !this.claimedRewardRooms.has(ACT2_FIRST_ROOM + 1)) {
        this.pendingJumpRewards.push(ACT2_FIRST_ROOM + 1)
      }
    }
  }

  private openNextPendingJumpReward(): boolean {
    if (this.pendingJumpRewards.length === 0) {
      if (this.currentJumpRewardRoom !== null) {
        this.currentJumpRewardRoom = null
        this.roomPaused = false
        this.evolvedNotice = '건너뛴 층 각성 완료! 전투 시작!'
        this.evolvedTimer = 2.0
        this.inputAdapter.reset()
        this.emitHud()
      }
      return false
    }
    const nextRoom = this.pendingJumpRewards.shift()!
    this.currentJumpRewardRoom = nextRoom
    this.roomPaused = true
    this.inputAdapter.reset()

    if (nextRoom === ACT2_FIRST_ROOM) {
      this.pendingAct2PatchAfterCore = false
      this.evolvedNotice = '건너뛴 7층 1방 강화 (변이 코어 1종)'
      this.evolvedTimer = 99
      this.bus.emit('act2Choices', {
        title: '건너뛴 7층 · 변이 코어 1종 선택 (Lv.1)',
        subtitle: '2막 전용 전투 스타일을 선택하고 진행합니다.',
        choices: this.act2Tracker.rollCoreChoices(),
      })
      this.emitHud()
      return true
    }

    if (nextRoom === ACT2_FIRST_ROOM + 1) {
      const patches = this.act2Tracker.rollPatchChoices(3)
      const isEvo = Boolean(this.act2Tracker.mutationCore && this.act2Tracker.coreLevel < 3)
      const choices: Act2ChoiceCard[] = isEvo
        ? [
            {
              kind: 'core_evolution',
              id: this.act2Tracker.mutationCore!,
              title: `${MUTATION_CORE_META[this.act2Tracker.mutationCore!].name} Lv.${this.act2Tracker.coreLevel + 1}`,
              subtitle: '7층 보스 돌파 진화',
              pro: MUTATION_CORE_META[this.act2Tracker.mutationCore!].levels[Math.min(2, this.act2Tracker.coreLevel)],
              hex: MUTATION_CORE_META[this.act2Tracker.mutationCore!].hex,
              badge: '변이 코어 진화',
            },
            ...patches.slice(0, 2),
          ]
        : patches
      if (choices.length > 0) {
        this.evolvedNotice = '건너뛴 7층 보스 강화'
        this.evolvedTimer = 99
        this.bus.emit('act2Choices', {
          title: '건너뛴 7층 보스 · 코어 진화 / 패치 선택',
          subtitle: '선택을 마치고 다음 방으로 진입합니다.',
          choices,
        })
        this.emitHud()
        return true
      }
      this.claimedRewardRooms.add(nextRoom)
      return this.openNextPendingJumpReward()
    }

    const floorNum = getFloorNumberForRoom(nextRoom)
    const remaining = this.pendingJumpRewards.length + 1
    this.evolvedNotice = `건너뛴 ${floorNum}층 보스 각성 (남은 ${remaining}회)`
    this.evolvedTimer = 99
    this.bus.emit('brandChoices', this.tracker.rollChoices(true, this.mainAxis, nextRoom, this.hasLightHoming))
    this.emitHud()
    return true
  }

  jumpToRoom(roomNum: number): void {
    const target = Math.max(1, Math.min(TOTAL_ROOMS, Math.round(roomNum)))
    this.roomAdvanceTimer?.remove()
    this.roomAdvanceTimer = null
    this.cameras.main.off(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE)
    this.cameras.main.resetFX()
    this.roomPaused = false
    this.floorIntroPaused = false
    this.controlsGuidePaused = false
    this.isRoomTransitioning = false
    this.runEnded = false
    this.bossRewardClaimed = false
    this.pendingAct2PatchAfterCore = false
    this.pendingJumpRewards = []
    this.currentJumpRewardRoom = null
    this.queueSkippedRewardsBefore(target)
    this.loadRoom(target)
    if (!this.floorIntroPaused && !this.controlsGuidePaused && this.pendingJumpRewards.length > 0) {
      this.openNextPendingJumpReward()
      return
    }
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
    } else if (choice.statKey === 'homing') {
      this.hasLightHoming = true
      this.evolvedNotice = '🎯 미세 유도 보정 해금! (전방 ±50° 평타 추적)'
      this.evolvedTimer = 3.2
      this.spawnRing(this.heroX, this.heroY - 26, 0x38bdf8, 165)
      this.spawnLightFlash(this.heroX, this.heroY - 26, 0x38bdf8, 2.4, 260)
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

    if (this.currentJumpRewardRoom !== null) {
      this.claimedRewardRooms.add(this.currentJumpRewardRoom)
      this.openNextPendingJumpReward()
      return
    }

    this.claimedRewardRooms.add(this.currentRoom)
    this.roomPaused = false
    this.inputAdapter.reset()
    if (this.currentRoom < TOTAL_ROOMS) {
      this.transitionToRoom(this.currentRoom + 1)
    } else {
      this.bossRewardClaimed = true
      this.finishRun(true)
      return
    }
    this.emitHud()
  }

  resumeFromFloorTransition(): void {
    if (!this.floorIntroPaused) return
    this.floorIntroPaused = false
    const floorNum = getFloorNumberForRoom(this.currentRoom)
    const { act, nextState } = consumeControlsGuideForFloor(this.controlsGuideState, floorNum)
    this.controlsGuideState = nextState
    if (act !== null) {
      this.controlsGuidePaused = true
      this.controlsGuidePauseStartMs = this.time.now
      this.inputAdapter.reset()
      this.bus.emit('controlsGuide', { act })
      return
    }
    if (this.pendingJumpRewards.length > 0) {
      this.openNextPendingJumpReward()
      return
    }
    this.inputAdapter.reset()
  }

  resumeFromControlsGuide(): void {
    if (!this.controlsGuidePaused) return
    this.runStartMs += Math.max(0, this.time.now - this.controlsGuidePauseStartMs)
    this.controlsGuidePaused = false
    if (this.pendingJumpRewards.length > 0) {
      this.openNextPendingJumpReward()
      return
    }
    this.inputAdapter.reset()
  }

  setUserPaused(paused: boolean): void {
    if (this.userPaused === paused) return
    this.userPaused = paused
    if (paused) this.scene.pause()
    else {
      this.scene.resume()
      this.inputAdapter?.reset()
    }
  }

  applyAct2Choice(card: Act2ChoiceCard): void {
    const res = this.act2Tracker.applyChoice(card)
    if (res.maxHpDelta !== 0) {
      this.heroMaxHp = Math.max(50, Math.round(this.heroMaxHp * (1 + res.maxHpDelta)))
      this.heroHp = Math.min(this.heroHp, this.heroMaxHp)
    }
    if (res.notice) {
      this.evolvedNotice = res.notice
      this.evolvedTimer = 2.8
    }
    this.spawnRing(this.heroX, this.heroY - 26, 0xf5c542, 150)

    if (this.pendingAct2PatchAfterCore) {
      this.pendingAct2PatchAfterCore = false
      const patchChoices = this.act2Tracker.rollPatchChoices(3)
      if (patchChoices.length > 0) {
        this.bus.emit('act2Choices', {
          title: '금지된 패치 1개 선택 (중복 금지)',
          subtitle: '강력한 장점과 제약을 함께 받아들여 7층 보스에 맞서라',
          choices: patchChoices,
        })
        this.emitHud()
        return
      }
    }

    if (this.currentJumpRewardRoom !== null) {
      this.claimedRewardRooms.add(this.currentJumpRewardRoom)
      this.openNextPendingJumpReward()
      return
    }

    this.claimedRewardRooms.add(this.currentRoom)
    this.roomPaused = false
    this.inputAdapter.reset()
    if (this.currentRoom < TOTAL_ROOMS) {
      this.transitionToRoom(this.currentRoom + 1)
    } else {
      this.bossRewardClaimed = true
      this.finishRun(true)
    }
    this.emitHud()
  }

  private triggerTxAnchor(_aimX: number, _aimY: number): void {
    if (!this.txAnchor) {
      const glow = this.add
        .image(this.heroX, this.heroY - 8, 'fx-glow')
        .setDepth(11)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xa78bfa)
        .setScale(1.15)
        .setAlpha(0.45)
      const sprite = this.add
        .image(this.heroX, this.heroY - 22, 'prop-tx-anchor')
        .setDepth(21)
        .setScale(0.42)
        .setAlpha(0.96)
      this.txAnchor = { x: this.heroX, y: this.heroY, life: 8.0, sprite, glow }
      this.spawnRing(this.heroX, this.heroY - 12, 0xa78bfa, 72)
      this.host.spawnFloatingText(this.heroX, this.heroY - 68, '앵커 설치!', '#c4b5fd', 650)
      this.soulCd = 0.7
      return
    }
    const ax = this.txAnchor.x
    const ay = this.txAnchor.y
    const startX = this.heroX
    const startY = this.heroY
    this.txAnchor.sprite.destroy()
    this.txAnchor.glow.destroy()
    this.txAnchor = null

    const lv = this.act2Tracker.coreLevel
    const halfW = lv >= 2 ? 58 : 38
    const stunSec = lv >= 3 ? 2.4 : 1.2
    const dmg = Math.round((lv >= 2 ? 130 : 95) * this.act2Tracker.getDamageMult())

    const line = this.add.graphics().setDepth(34)
    line.lineStyle(halfW * 0.9, 0xa78bfa, 0.4)
    line.lineBetween(startX, startY - 24, ax, ay - 24)
    line.lineStyle(4, 0xede9fe, 0.9)
    line.lineBetween(startX, startY - 24, ax, ay - 24)
    this.tweens.add({ targets: line, alpha: 0, duration: 280, onComplete: () => line.destroy() })

    const vx = ax - startX
    const vy = ay - startY
    const lSq = vx * vx + vy * vy || 1
    for (const e of [...this.enemies]) {
      const t = Math.max(0, Math.min(1, ((e.x - startX) * vx + (e.y - startY) * vy) / lSq))
      const d = Math.hypot(e.x - (startX + t * vx), e.y - (startY + t * vy))
      if (d <= halfW + e.radius) {
        this.damageEnemy(e, dmg, 0, 0)
        e.staggerTimer = Math.max(e.staggerTimer, stunSec)
      }
    }
    if (lv >= 3) {
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (!p.fromEnemy) continue
        const t = Math.max(0, Math.min(1, ((p.x - startX) * vx + (p.y - startY) * vy) / lSq))
        if (Math.hypot(p.x - (startX + t * vx), p.y - (startY + t * vy)) <= halfW + 18) {
          this.projectileSystem.removeAt(i)
        }
      }
    }
    this.heroX = ax
    this.heroY = ay
    this.iFrameTimer = Math.max(this.iFrameTimer, 0.35)
    this.spawnRing(ax, ay - 20, 0xa78bfa, 110)
    this.cameras.main.shake(110, 0.005)
  }

  private createArenaHost(): ArenaHost {
    const self = this
    return {
      get scene() { return self },
      get enemies() { return self.enemies },
      get projectiles() { return self.projectiles },
      get pillars() { return self.pillars },
      get zones() { return self.zones },
      get telegraphGfx() { return self.telegraphGfx },
      get heroX() { return self.heroX },
      get heroY() { return self.heroY },
      get prevHeroX() { return self.prevHeroX },
      get aimX() { return self.aimX },
      get aimY() { return self.aimY },
      get dashTimer() { return self.dashTimer },
      get runEnded() { return self.runEnded },
      get roomPaused() { return self.roomPaused },
      get floorIntroPaused() { return self.floorIntroPaused || self.controlsGuidePaused },
      get pendingPortalCount() { return self.pendingPortalCount },
      get bossBarrierCooldown() { return self.bossBarrierCooldown },
      get bossWipe() { return self.bossWipe },
      get mainAxis() { return self.mainAxis },
      get profileMode() { return self.cfg.profile.mode },
      get profileAxes() { return self.cfg.profile.axes },
      get currentRoom() { return self.currentRoom },
      get nowMs() { return self.time.now },
      setHeroPos: (x, y) => {
        self.heroX = x
        self.heroY = y
      },
      healHero: (amount) => {
        self.heroHp = Math.min(self.heroMaxHp, self.heroHp + amount)
      },
      spawnHealOrb: (x, y, healAmount = 14, lifeSec = 18) => {
        self.spawnHealOrb(x, y, healAmount, lifeSec)
      },
      grantIFrame: (minSec) => {
        self.iFrameTimer = Math.max(self.iFrameTimer, minSec)
      },
      grantWarpHaste: (sec) => {
        self.dustHasteTimer = Math.max(self.dustHasteTimer, sec)
      },
      setBossBarrierCooldown: (sec) => {
        self.bossBarrierCooldown = sec
      },
      setBossBanner: (msg, durationSec) => {
        self.bossBanner = msg
        self.bossBannerTimer = durationSec
      },
      spawnEnemy: (kind, x, y, elite) => self.spawnEnemy(kind, x, y, elite),
      spawnPortalEnemy: (kind, x, y, elite) => self.spawnPortalEnemy(kind, x, y, elite),
      spawnEnemyOrb: (x, y, vx, vy, dmg, scale, mirrorBouncesLeft) =>
        self.spawnEnemyOrb(x, y, vx, vy, dmg, scale, mirrorBouncesLeft),
      spawnPillar: (x, y, tex, blocksProjectiles, isMirror, orbiting) =>
        self.spawnPillar(x, y, tex, blocksProjectiles, isMirror, orbiting),
      spawnSlowZone: (x, y, w, h) => self.spawnSlowZone(x, y, w, h),
      pushZone: (zone) => {
        self.zones.push(zone)
      },
      spawnRing: (x, y, tint, radius) => self.spawnRing(x, y, tint, radius),
      spawnLightFlash: (x, y, tint, scale, durationMs) => self.spawnLightFlash(x, y, tint, scale, durationMs),
      spawnFloatingText: (x, y, text, color, durationMs = 550) => {
        const txt = self.add
          .text(x, y, text, {
            fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
            fontSize: '18px',
            fontStyle: 'bold',
            color,
            stroke: '#080808',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(45)
        self.tweens.add({ targets: txt, y: txt.y - 26, alpha: 0, duration: durationMs, onComplete: () => txt.destroy() })
      },
      damageHero: (dmg) => self.damageHero(dmg),
      penalizeHero: (fraction, fatal) => {
        if (self.runEnded) return
        playSound('hit')
        self.cameras.main.shake(220, 0.012)
        self.hero.setTintFill(0xe63946)
        self.time.delayedCall(140, () => {
          if (self.hero.active) self.hero.clearTint()
        })
        if (fatal) {
          self.heroHp = 0
          self.finishRun(false)
          return
        }
        const loss = Math.max(1, Math.floor(self.heroHp * fraction))
        self.heroHp = Math.max(1, self.heroHp - loss)
        self.iFrameTimer = Math.max(self.iFrameTimer, 0.85)
        self.host.spawnFloatingText(self.heroX, self.heroY - 72, `HP -${loss}!`, '#ff4d5a', 820)
      },
      restoreEnemyTint: (e) => self.restoreEnemyTint(e),
      damageEnemy: (e, rawDmg, kx = 0, ky = 0) => self.damageEnemy(e, rawDmg, kx, ky),
      clampHero: () => {
        self.clampAndPushPillars(self.heroX, self.heroY, 20, (nx, ny) => {
          self.heroX = nx
          self.heroY = ny
        })
      },
      startBossMapWipe: (boss, kind, onDetonate) => self.startBossMapWipe(boss, kind, onDetonate),
      shakeCamera: (duration, intensity) => self.cameras.main.shake(duration, intensity),
      redrawDynamicDarkness: (fillHex, fillAlpha, lights) => {
        if (self.fogClearedForRoom) return
        let sig = `${fillHex}|${fillAlpha.toFixed(2)}|${lights.length}`
        for (let i = 0; i < lights.length; i++) {
          const l = lights[i]
          sig += `|${Math.round(l.x / 4)},${Math.round(l.y / 4)},${Math.round(l.radius / 4)}`
        }
        if (sig === self.lastDarknessSig) return
        const structChanged =
          self.lastDarknessSig === '' ||
          self.lastDarknessSig.slice(0, self.lastDarknessSig.indexOf('|', self.lastDarknessSig.indexOf('|') + 1)) !==
            sig.slice(0, sig.indexOf('|', sig.indexOf('|') + 1))
        if (!structChanged && self.time.now - self.lastDarknessMs < 33) return
        self.lastDarknessSig = sig
        self.lastDarknessMs = self.time.now
        self.fogRT.clear()
        self.fogRT.fill(fillHex, fillAlpha)
        for (let i = 0; i < lights.length; i++) {
          const l = lights[i]
          self.fogBrush.setScale(l.radius / 260)
          self.fogRT.erase(self.fogBrush, l.x / 2, l.y / 2)
        }
      },
      setSoulIsolated: (isolated, cageX = 0, cageY = 0) => {
        self.soulIsolated = isolated
        self.soulCageX = cageX
        self.soulCageY = cageY
      },
      triggerHitstop: (sec) => {
        self.hitstopTimer = Math.max(self.hitstopTimer, sec)
      },
      setNotice: (msg, durationSec) => {
        self.evolvedNotice = msg
        self.evolvedTimer = durationSec
      },
      get raidMechanicActive() {
        return self.activeQte !== null || self.activeParry !== null
      },
      startKeySequenceGimmick: (opts) => self.startKeySequenceGimmick(opts),
      startJustSpaceCounter: (opts) => self.startJustSpaceCounter(opts),
      spawnShockwaveRing: (x, y, maxRadius, speed, dmg, tint) =>
        self.spawnShockwaveRing(x, y, maxRadius, speed, dmg, tint),
      clearEnemyProjectiles: () => self.clearEnemyProjectiles(),
      spawnSpecialEnemyProj: (x, y, vx, vy, opts) => self.projectileSystem.spawnSpecialEnemyProj(x, y, vx, vy, opts),
      getAct2TelegraphDuration: (baseSec) => self.act2Tracker.getTelegraphDuration(baseSec),
      getAct2GimmickDmgMult: () => (self.isAct2 ? self.act2Tracker.getGimmickObjDmgMult() : 1),
      get hasTxTraceEcho() { return self.isAct2 && self.act2Tracker.legacyEcho === 'tx_trace' },
      get activeParryWindow() { return self.activeParryWindowTimer > 0 },
      get isFHeld() { return self.inputAdapter?.isFHeld ?? false },
      killHeroInstant: (reason) => self.killHeroInstant(reason),
    }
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
    this.soulFloorLight?.setTint(color)
    this.soulSprite?.setTint(this.mixTint(color))
  }

  private initStatsFromProfile(): void {
    const p = this.cfg.profile
    this.heroMaxHp = p.max_hp
    this.heroHp = p.max_hp
    this.hasLightHoming = false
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
    if (!this.textures.exists('fx-heal-orb')) {
      const c = document.createElement('canvas')
      c.width = 64
      c.height = 64
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(24, 22, 4, 32, 32, 29)
      g.addColorStop(0, '#fff7cc')
      g.addColorStop(0.45, '#f5c542')
      g.addColorStop(0.85, '#b45309')
      g.addColorStop(1, 'rgba(180,83,9,0)')
      ctx.fillStyle = g
      ctx.beginPath()
      ctx.arc(32, 32, 28, 0, Math.PI * 2)
      ctx.fill()
      this.textures.addCanvas('fx-heal-orb', c)
    }
    if (!this.textures.exists('fx-ring-brush')) {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 256
      const ctx = c.getContext('2d')!
      // Soft ambient outer rim glow
      const halo = ctx.createRadialGradient(128, 128, 72, 128, 128, 122)
      halo.addColorStop(0, 'rgba(255,255,255,0)')
      halo.addColorStop(0.55, 'rgba(255,255,255,0.28)')
      halo.addColorStop(0.75, 'rgba(255,255,255,0.16)')
      halo.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, 256, 256)
      // Multi-pass feathered calligraphic brush arcs (never flat vector stroke)
      ctx.lineCap = 'round'
      for (let pass = 0; pass < 3; pass++) {
        const segs = 14
        for (let s = 0; s < segs; s++) {
          const a0 = (Math.PI * 2 * s) / segs + pass * 0.14
          const a1 = a0 + (Math.PI * 2) / segs * (0.72 + (s % 3) * 0.11)
          const r = 98 + (pass - 1) * 4 + Math.sin(s * 2.1 + pass) * 2.2
          ctx.strokeStyle = pass === 1 ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.34)'
          ctx.lineWidth = pass === 1 ? 5.5 + (s % 2) * 2 : 10
          ctx.beginPath()
          ctx.arc(128, 128, r, a0, a1)
          ctx.stroke()
        }
      }
      // Fine drifting energy flecks along rim
      for (let k = 0; k < 20; k++) {
        const a = (Math.PI * 2 * k) / 20 + 0.17
        const rr = 96 + (k % 4) * 5
        ctx.fillStyle = k % 2 === 0 ? 'rgba(255,255,255,0.85)' : 'rgba(255,255,255,0.45)'
        ctx.beginPath()
        ctx.arc(128 + Math.cos(a) * rr, 128 + Math.sin(a) * rr, k % 3 === 0 ? 2.6 : 1.5, 0, Math.PI * 2)
        ctx.fill()
      }
      this.textures.addCanvas('fx-ring-brush', c)
    }
    if (!this.textures.exists('fx-vortex-soft')) {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 256
      const ctx = c.getContext('2d')!
      // Deep feathered core + outer mist
      const base = ctx.createRadialGradient(128, 128, 8, 128, 128, 124)
      base.addColorStop(0, 'rgba(255,255,255,0.42)')
      base.addColorStop(0.32, 'rgba(255,255,255,0.18)')
      base.addColorStop(0.76, 'rgba(255,255,255,0.08)')
      base.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = base
      ctx.fillRect(0, 0, 256, 256)
      // 3 feathered spiral energy arms
      ctx.lineCap = 'round'
      for (let arm = 0; arm < 3; arm++) {
        const baseA = (Math.PI * 2 * arm) / 3
        for (let step = 0; step < 36; step++) {
          const t0 = step / 36
          const t1 = (step + 1) / 36
          const r0 = 14 + t0 * 96
          const r1 = 14 + t1 * 96
          const a0 = baseA + t0 * 3.1
          const a1 = baseA + t1 * 3.1
          const alpha = Math.sin(t0 * Math.PI) * 0.62
          ctx.strokeStyle = `rgba(255,255,255,${alpha.toFixed(3)})`
          ctx.lineWidth = 14 * (1 - t0 * 0.55)
          ctx.beginPath()
          ctx.moveTo(128 + Math.cos(a0) * r0, 128 + Math.sin(a0) * r0)
          ctx.lineTo(128 + Math.cos(a1) * r1, 128 + Math.sin(a1) * r1)
          ctx.stroke()
        }
      }
      this.textures.addCanvas('fx-vortex-soft', c)
    }
    if (!this.textures.exists('fx-hex-seal')) {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 256
      const ctx = c.getContext('2d')!
      const glow = ctx.createRadialGradient(128, 128, 60, 128, 128, 122)
      glow.addColorStop(0, 'rgba(255,255,255,0)')
      glow.addColorStop(0.55, 'rgba(255,255,255,0.22)')
      glow.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = glow
      ctx.fillRect(0, 0, 256, 256)
      // Two rotated soft glowing hexagon seal layers + corner rune nodes
      for (let layer = 0; layer < 2; layer++) {
        const rot = layer === 0 ? 0 : Math.PI / 6
        const rad = layer === 0 ? 104 : 88
        ctx.strokeStyle = layer === 0 ? 'rgba(255,255,255,0.34)' : 'rgba(255,255,255,0.26)'
        ctx.lineWidth = layer === 0 ? 10 : 6
        ctx.beginPath()
        for (let k = 0; k < 6; k++) {
          const a = rot + (Math.PI * 2 * k) / 6
          const px = 128 + Math.cos(a) * rad
          const py = 128 + Math.sin(a) * rad
          if (k === 0) ctx.moveTo(px, py)
          else ctx.lineTo(px, py)
        }
        ctx.closePath()
        ctx.stroke()
        ctx.strokeStyle = layer === 0 ? 'rgba(255,255,255,0.9)' : 'rgba(255,255,255,0.68)'
        ctx.lineWidth = layer === 0 ? 3.2 : 2.0
        ctx.stroke()
        if (layer === 0) {
          for (let k = 0; k < 6; k++) {
            const a = rot + (Math.PI * 2 * k) / 6
            const px = 128 + Math.cos(a) * rad
            const py = 128 + Math.sin(a) * rad
            ctx.fillStyle = 'rgba(255,255,255,0.95)'
            ctx.beginPath()
            ctx.arc(px, py, 5, 0, Math.PI * 2)
            ctx.fill()
          }
        }
      }
      this.textures.addCanvas('fx-hex-seal', c)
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
    this.sysEShieldCd = 0
    for (const sp of this.sysOrbitSprites) sp.destroy()
    this.sysOrbitSprites = []
    this.sysUltTimer = 0
    this.sysUltOuter?.setVisible(false)
    this.sysUltInner?.setVisible(false)
    this.sysUltCore?.setVisible(false)
    this.beDroneSprite?.destroy()
    this.beDroneSprite = undefined
    this.sysShieldSprite?.destroy()
    this.sysShieldSprite = undefined
    this.feDashHasteTimer = 0
    this.sysShieldRespawn = 0
    for (const ho of this.healOrbs) {
      ho.sprite.destroy()
      ho.glow.destroy()
    }
    this.healOrbs = []
    this.bossWipe = null
    this.bossBarrierCooldown = 0
    this.floorIntroPaused = false
    this.controlsGuidePaused = false
    this.bossWipeGfx?.clear()
    this.bossWipeText?.setVisible(false)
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
    this.projectileSystem?.clearAll()
    for (const pil of this.pillars) {
      pil.sprite.destroy()
      pil.shadow.destroy()
      pil.glow.destroy()
    }
    this.pillars = []
    for (const z of this.zones) {
      z.g.destroy()
      z.decal?.destroy()
      z.vortex?.destroy()
      z.label?.destroy()
    }
    this.zones = []
    for (const t of this.turrets) {
      t.sprite.destroy()
      t.shadow.destroy()
      t.glow.destroy()
      t.ring?.destroy()
    }
    this.turrets = []
    this.activeQte = null
    if (this.activeParry) {
      this.activeParry.ringImg.destroy()
      this.activeParry.bossRingImg.destroy()
      this.activeParry = null
    }
    for (const sw of this.shockwaves) sw.sprite.destroy()
    this.shockwaves = []
    for (const txt of this.dmgTextPool) {
      this.tweens.killTweensOf(txt)
      txt.setVisible(false)
    }
    for (const ring of this.ringPool) {
      this.tweens.killTweensOf(ring)
      ring.setVisible(false)
    }
    this.lastDarknessSig = ''
    this.lastDarknessMs = -999
    this.soulIsolated = false
    this.activeParryWindowTimer = 0
    this.activeParryGfx?.clear()
    if (this.txAnchor) {
      this.txAnchor.sprite.destroy()
      this.txAnchor.glow.destroy()
      this.txAnchor = null
    }
    for (const f of this.floors) f.clear()
    this.turretLinkGfx?.clear()
    this.bossVignetteGfx?.clear()
    this.bossVignetteDrawn = false
    this.sysUltAuraDrawn = false
    this.bossWipeDrawn = false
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
    this.lastDarknessSig = ''
    this.lastDarknessMs = -999

    this.tweens.killTweensOf(this.fogRT)
    this.fogRT.setAlpha(1)
    this.fogRT.clear()
    const floorNum = getFloorNumberForRoom(roomNum)
    const theme = (this.floors[floorNum - 1] ?? this.floors[0]).theme
    this.fogRT.fill(theme.fogFill, theme.fogAlpha)

    // Single full-RT cloud grain stamp (replaces 8-draw loop to cut room-load frame spike)
    this.fogStamp.setDisplaySize(FOG_W, FOG_H)
    this.fogRT.draw(this.fogStamp, 0, 0)

    this.revealFogAt(this.heroX, this.heroY - 20, 1.0)
    if (isBossRoomNumber(roomNum)) {
      // Open the central boss arena while keeping eerie smog hugging the outer edges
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

  private transitionToRoom(nextRoom: number): void {
    if (this.isRoomTransitioning || this.runEnded) return
    if (isFloorEntryRoom(nextRoom)) {
      this.roomPaused = false
      this.loadRoom(nextRoom)
      this.emitHud()
      return
    }
    this.isRoomTransitioning = true
    this.roomPaused = true
    this.cameras.main.fadeOut(260, 6, 6, 10)
    this.cameras.main.once(Phaser.Cameras.Scene2D.Events.FADE_OUT_COMPLETE, () => {
      if (this.runEnded) {
        this.isRoomTransitioning = false
        return
      }
      this.loadRoom(nextRoom)
      const targetY = HERO_SPAWN.y
      this.heroY = targetY + 42
      this.hero.setPosition(this.heroX, this.heroY)
      this.heroShadow.setPosition(this.heroX, this.heroY - 2)
      this.tweens.add({
        targets: this,
        heroY: targetY,
        duration: 320,
        ease: 'Quad.easeOut',
      })
      this.cameras.main.fadeIn(300, 6, 6, 10)
      this.roomPaused = false
      this.isRoomTransitioning = false
      this.emitHud()
    })
  }

  private loadRoom(roomNum: number): void {
    this.clearEntities()
    this.currentRoom = roomNum
    this.roomElapsed = 0
    const floorNum = getFloorNumberForRoom(roomNum)
    const roomIndexInFloor = getRoomIndexInFloor(roomNum)
    this.isAct2 = floorNum >= 7
    this.combatLoadout = this.isAct2 ? this.act2Loadout : this.act1Loadout
    this.activeFloor = this.floors[floorNum - 1] ?? this.floors[0]
    this.projectileSystem?.setRecordHistory((floorNum as number) === 10)
    if (this.isAct2) {
      this.act2Tracker.onRoomEnter()
      this.activeParryCooldown = 0
      this.soulSprite?.setAlpha(0.72)
    } else {
      this.soulSprite?.setAlpha(1)
    }
    const theme = this.activeFloor.theme
    const layout = ALL_FLOOR_ROOMS[roomNum - 1] ?? ALL_FLOOR_ROOMS[0]
    const isMainBossRoom = layout.initialSpawns.some((s) => isBossKind(s.kind) && !isMidBossKind(s.kind))
    setBgmTrack(resolveCombatBgmTrack(floorNum, isMainBossRoom))
    const arenaTex = getArenaTextureKeyForRoom(roomNum)
    this.pendingArenaTex = arenaTex
    this.ensureArenaTexture(arenaTex, true)
    const nextTex = roomNum < TOTAL_ROOMS ? getArenaTextureKeyForRoom(roomNum + 1) : null
    if (nextTex && nextTex !== arenaTex) {
      this.ensureArenaTexture(nextTex, false)
    }
    this.groundMistLayer.setTint(theme.groundMistTint)
    this.mistLayer.setTint(theme.mistTint)
    for (let i = 0; i < this.ambientLights.length; i++) {
      this.ambientLights[i].sprite.setTint(i === 0 ? theme.entryRingTint : theme.mistTint)
    }
    const moteStyle = FLOOR_MOTE_STYLE[floorNum] ?? FLOOR_MOTE_STYLE[1]
    this.emberDir = moteStyle.dir
    this.emberSpeedMult = moteStyle.speedMult
    for (let i = 0; i < this.embers.length; i++) {
      const isPrimary = i % 3 !== 0
      this.embers[i].obj.setFillStyle(
        isPrimary ? moteStyle.c1 : moteStyle.c2,
        isPrimary ? moteStyle.alpha1 : moteStyle.alpha2
      )
    }

    if (isFloorEntryRoom(roomNum)) {
      this.floorIntroPaused = true
      this.bus.emit('floorTransition', { floor: floorNum })
    }

    this.heroX = HERO_SPAWN.x
    this.heroY = HERO_SPAWN.y
    this.prevHeroX = this.heroX
    this.soulX = this.heroX - 36
    this.soulY = this.heroY - 50
    this.camFocusX = this.heroX
    this.camFocusY = this.heroY - 110
    this.roomBurstTimer = this.hasNoLicenseBurstTrait ? 4.0 : 0
    this.heroShield = this.isAct2
      ? this.act2Tracker.legacyEcho === 'last_firewall' ? 1 : 0
      : (this.cfg.profile.mode !== 'solo' && this.subAxis === 'system' ? 1 : 0) + (this.hasOpenIssueShellTrait ? 1 : 0)

    const isBossRoom = isBossRoomNumber(roomNum)
    const targetZoom = roomNum === ACT1_FINAL_ROOM ? 0.78 : isBossRoom ? 0.92 : 1.15
    this.tweens.add({
      targets: this.cameras.main,
      zoom: targetZoom,
      duration: isBossRoom ? 850 : 500,
      ease: 'Cubic.easeOut',
    })
    this.cameras.main.centerOn(this.camFocusX, this.camFocusY)

    this.resetFogForRoom(roomNum)
    this.activeFloor.onRoomLoad(roomIndexInFloor, roomNum, this.host)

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

    this.spawnRing(this.heroX, this.heroY - 26, theme.entryRingTint, 90)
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

  private spawnPillar(
    x: number,
    y: number,
    tex = 'pillar-f1',
    blocksProjectiles = true,
    isMirror = false,
    orbiting = false
  ): void {
    const isBroken = !blocksProjectiles
    const shadow = this.add
      .image(x, y - 4, 'fx-shadow')
      .setDepth(10)
      .setScale((isBroken ? 1.5 : 1.38) * ENTITY_SCALE, 0.78 * ENTITY_SCALE)
      .setAlpha(0.58)
    const sprite = this.add
      .image(x, y, tex)
      .setOrigin(0.5, 0.93)
      .setScale((isBroken ? 0.52 : isMirror ? 0.68 : 0.56) * ENTITY_SCALE)
      .setDepth(20 + y * 0.01)
    const glow = this.add
      .image(x, y - Math.round(78 * ENTITY_SCALE), 'fx-glow')
      .setDepth(25)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(isMirror ? 0x2dd4bf : tex === 'pillar-f2' ? 0xe63946 : 0xf59e0b)
      .setScale((isBroken ? 0.01 : isMirror ? 0.95 : 0.72) * ENTITY_SCALE)
      .setAlpha(isBroken ? 0 : isMirror ? 0.34 : 0.18)
    const orbitAngle = orbiting ? Math.atan2((y - FLOOR4_CENTER.y) / 240, (x - FLOOR4_CENTER.x) / 370) : undefined
    this.pillars.push({
      sprite,
      shadow,
      glow,
      x,
      y: y + PILLAR_COLLIDER.yOffset,
      rx: Math.round((isMirror ? PILLAR_COLLIDER.rx * 1.45 : PILLAR_COLLIDER.rx) * ENTITY_SCALE),
      ry: Math.round((isMirror ? PILLAR_COLLIDER.ry * 1.38 : PILLAR_COLLIDER.ry) * ENTITY_SCALE),
      blocksProjectiles,
      isMirror,
      orbiting,
      orbitAngle,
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
    const spec = ENEMY_SPAWN_SPECS[kind]
    const baseScale = (elite && spec.eliteScale !== undefined ? spec.eliteScale : spec.scale) * ENTITY_SCALE
    const karmaHpMult = this.cfg.karmaHardMode ? 1.3 : 1.0
    const karmaDmgMult = this.cfg.karmaHardMode ? 1.25 : 1.0
    const maxHp = Math.round((elite && spec.eliteMaxHp !== undefined ? spec.eliteMaxHp : spec.maxHp) * karmaHpMult)
    const radius = Math.round((elite && spec.eliteRadius !== undefined ? spec.eliteRadius : spec.radius) * ENTITY_SCALE)
    const speed = elite && spec.eliteSpeed !== undefined ? spec.eliteSpeed : spec.speed
    const rawDmg = elite && spec.eliteDmg !== undefined ? spec.eliteDmg : spec.dmg
    const dmg = rawDmg > 0 ? Math.round(rawDmg * karmaDmgMult) : 0
    const shadowScale = (elite && spec.eliteShadowScale !== undefined ? spec.eliteShadowScale : spec.shadowScale) * ENTITY_SCALE

    const shadow = this.add
      .image(x, y, 'fx-shadow')
      .setDepth(10)
      .setScale(shadowScale, shadowScale * 0.52)
      .setAlpha(spec.isFloating ? 0.3 : 0.52)
    const sprite = this.add
      .image(x, y, spec.texture)
      .setOrigin(0.5, spec.originY)
      .setScale(baseScale)
      .setDepth(20 + y * 0.01)
    if (elite && spec.eliteGoldTint) sprite.setTint(0xf5c542)
    else if (spec.baseTint !== undefined) sprite.setTint(spec.baseTint)

    const eyeGlow = this.add
      .image(x, y - Math.round(spec.eyeOffsetY * ENTITY_SCALE), 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(spec.eyeColor)
      .setScale(spec.eyeScale * ENTITY_SCALE)
      .setAlpha(spec.eyeAlpha)

    const [timerBase, timerSpan] = spec.initialAttackTimer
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
      radius,
      hp: maxHp,
      maxHp,
      speed,
      dmg,
      elite,
      burnTimer: 0,
      burnTick: 0,
      burnStacks: 0,
      staggerTimer: 0,
      attackTimer: timerSpan > 0 ? timerBase + Math.random() * timerSpan : timerBase,
      patternStep: 0,
      phaseSummoned: false,
      phaseStage: 0,
      bobOffset: Math.random() * Math.PI * 2,
      batPhase: 'orbit',
      chainPhase: 'approach',
      wispPhase: 'hover',
      butterflyPhase: 'hover',
      parrotPhase: 'orbit',
      orbitDir: id % 2 === 0 ? 1 : -1,
      lungeDirX: 0,
      lungeDirY: 0,
      baseScale,
      facingX: 0,
      facingY: 1,
    })
  }

  update(_time: number, rawDelta: number): void {
    if (this.controlsGuidePaused) return
    let dt = Math.min(0.05, rawDelta / 1000)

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

    // Floating per-floor ambient motes (embers, falling petals, ink ash, glitch sparks)
    for (const m of this.embers) {
      m.y += this.emberDir * m.vy * this.emberSpeedMult * dt
      if (this.emberDir < 0 && m.y < ARENA.minY - 30) {
        m.y = ARENA.maxY + 20
        m.baseX = ARENA.minX + Math.random() * (ARENA.maxX - ARENA.minX)
      } else if (this.emberDir > 0 && m.y > ARENA.maxY + 30) {
        m.y = ARENA.minY - 20
        m.baseX = ARENA.minX + Math.random() * (ARENA.maxX - ARENA.minX)
      }
      m.obj.setPosition(m.baseX + Math.sin(nowSec * 1.4 + m.phase) * m.amp, m.y)
    }

    // Pulse pillar clockwork glows
    for (let pi = 0; pi < this.pillars.length; pi++) {
      const pil = this.pillars[pi]
      pil.glow.setAlpha(0.14 + Math.sin(nowSec * 2.2 + pi * 1.7) * 0.05)
    }

    // Clear legacy boss border so crimson screen edge stays exclusive to player low HP
    if (this.bossVignetteDrawn) {
      this.bossVignetteGfx.clear()
      this.bossVignetteDrawn = false
    }

    if (this.runEnded || this.roomPaused || this.floorIntroPaused) return

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt
      return
    }

    this.roomElapsed += dt
    // Update MMO raid gimmicks (QTE key sequence / Just-Space counter / Earthquake shockwave rings)
    if (this.activeQte) {
      this.activeQte.elapsed += dt
      this.activeQte.timeLeft -= dt
      this.activeQte.wrongFlashTimer = Math.max(0, this.activeQte.wrongFlashTimer - dt)
      if (this.activeQte.timeLeft <= 0) {
        const fail = this.activeQte.onFail
        this.activeQte = null
        playSound('gong')
        this.cameras.main.shake(260, 0.014)
        fail()
      }
      this.emitHud()
      // Bullet-time while typing QTE so players never die unfairly off-screen
      dt *= 0.2
    }

    this.updateShockwaves(dt)

    this.iFrameTimer = Math.max(0, this.iFrameTimer - dt)
    this.dashCd = Math.max(0, this.dashCd - dt)
    this.fireCd = Math.max(0, this.fireCd - dt)
    this.roomBurstTimer = Math.max(0, this.roomBurstTimer - dt)
    this.dustHasteTimer = Math.max(0, this.dustHasteTimer - dt)
    this.feDashHasteTimer = Math.max(0, this.feDashHasteTimer - dt)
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

    const nearestTargetEnemy = this.findNearestEnemy(this.heroX, this.heroY, 960)
    const nearestTarget = nearestTargetEnemy
      ? {
          x: nearestTargetEnemy.x,
          y:
            nearestTargetEnemy.kind === 'bat'
              ? nearestTargetEnemy.y
              : nearestTargetEnemy.y - nearestTargetEnemy.radius * 0.85,
        }
      : null
    const inp = this.inputAdapter.poll(this.heroX, this.heroY, nearestTarget, this.heroY - 34)

    // Just-F counter parry (separate from SPACE dash)
    let counterConsumed = false
    if (this.activeParry) {
      const parry = this.activeParry
      parry.timeLeft -= dt
      const prog = 1 - Math.max(0, parry.timeLeft / parry.maxTime)
      const inWindow = parry.timeLeft <= parry.windowSec && parry.timeLeft > 0
      const heroRingScale = Math.max(0.28, (1 - prog * 0.72) * 1.15)
      parry.ringImg
        .setPosition(this.heroX, this.heroY - 22)
        .setScale(heroRingScale, heroRingScale * 0.74)
        .setTint(inWindow ? 0xfde047 : 0x38bdf8)
        .setAlpha(inWindow ? 0.96 : 0.65)
      parry.bossRingImg
        .setPosition(parry.boss.x, parry.boss.y - 54)
        .setScale(0.9 + Math.sin(prog * Math.PI) * 0.45, (0.9 + Math.sin(prog * Math.PI) * 0.45) * 0.74)
        .setTint(inWindow ? 0xfde047 : 0x22d3ee)
        .setAlpha(inWindow ? 0.95 : 0.62)

      if (parry.boss.hp <= 0) {
        parry.ringImg.destroy()
        parry.bossRingImg.destroy()
        this.activeParry = null
      } else if (inp.counterPressed) {
        counterConsumed = true
        const res = evaluateJustSpaceWindow(parry.timeLeft, parry.windowSec)
        parry.ringImg.destroy()
        parry.bossRingImg.destroy()
        this.activeParry = null
        if (res === 'perfect') {
          playSound('parry')
          playSound('gong')
          this.clearEnemyProjectiles()
          this.iFrameTimer = Math.max(this.iFrameTimer, 0.75)
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.14)
          this.cameras.main.shake(220, 0.012)
          this.spawnLightFlash(this.heroX, this.heroY - 26, 0xfde047, 3.0, 320)
          this.spawnRing(parry.boss.x, parry.boss.y - 54, 0xfde047, 220)
          parry.onSuccess()
        } else {
          playSound('error')
          this.cameras.main.shake(180, 0.01)
          parry.onFail()
        }
        this.emitHud()
      } else if (parry.timeLeft <= 0) {
        parry.ringImg.destroy()
        parry.bossRingImg.destroy()
        this.activeParry = null
        playSound('error')
        this.cameras.main.shake(220, 0.012)
        parry.onFail()
        this.emitHud()
      }
    }

    // Floor-specific F action (e.g., Floor 4 cup-shuffle selection, Floor 8 core throw)
    if (!counterConsumed && !this.activeParry && !this.activeQte && inp.counterPressed && this.activeFloor.onCounterKey?.(this.host)) {
      this.emitHud()
    } else if (this.isAct2) {
      // Act 2 Active F Zero-Day Parry
      this.activeParryCooldown = Math.max(0, this.activeParryCooldown - dt)
      if (!counterConsumed && !this.activeParry && !this.activeQte && inp.counterPressed && this.activeParryCooldown <= 0) {
        this.combatLoadout.castActiveParry?.(inp.aimX, inp.aimY)
      }
      if (this.activeParryWindowTimer > 0) {
        this.activeParryWindowTimer -= dt
        const pRad = this.activeParryWindowRadius
        if (!this.activeParryGfx) {
          this.activeParryGfx = this.add.graphics().setDepth(36)
        }
        this.activeParryGfx.clear()
        this.activeParryGfx.lineStyle(4, 0x38bdf8, 0.85)
        this.activeParryGfx.strokeCircle(this.heroX, this.heroY - 26, pRad)

        let reflectedWaste = false
        for (let i = this.projectiles.length - 1; i >= 0; i--) {
          const p = this.projectiles[i]
          if (!p.fromEnemy) continue
          const d = Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26))
          if (d <= pRad + p.radius) {
            this.activeParryHitCount += 1
            if (p.isParryTarget) {
              reflectedWaste = true
              p.fromEnemy = false
              p.isParryTarget = false
              p.isReflectedWaste = true
              p.pierceLeft = 99
              p.dmg = Math.round(p.dmg * this.act2Tracker.getReflectedDmgMult())
              p.life = 3.0
              p.sprite.setTint(0xfde047)
              p.glow?.setTint(0xfde047)
              const boss = this.enemies.find((e) => (e.kind === 'boss-f7' || e.kind === 'boss-f8') && e.hp > 0)
              const target = boss ?? this.findNearestEnemy(p.x, p.y, 980)
              const ang = target ? Math.atan2(target.y - 48 - p.y, target.x - p.x) : Math.atan2(-p.vy, -p.vx)
              p.vx = Math.cos(ang) * 880
              p.vy = Math.sin(ang) * 880
              if (!p.spinRate) p.sprite.setRotation(ang)
              this.spawnRing(p.x, p.y, 0xfde047, 130)
              this.host.spawnFloatingText(this.heroX, this.heroY - 96, 'PERFECT PARRY!', '#fde047', 850)
            } else {
              const ox = p.x
              const oy = p.y
              const odmg = p.dmg
              const ovx = p.vx
              const ovy = p.vy
              this.removeProjAt(i)
              const target = this.findNearestEnemy(ox, oy, 760)
              const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(-ovy, -ovx)
              this.spawnPlayerProj(ox, oy, Math.cos(ang) * 840, Math.sin(ang) * 840, {
                dmg: Math.max(42, Math.round(odmg * this.act2Tracker.getReflectedDmgMult())),
                pierceLeft: 1,
                homing: this.act2Tracker.mutationCore === 'packet_parry' && this.act2Tracker.coreLevel >= 3,
                strongHoming: this.act2Tracker.mutationCore === 'packet_parry' && this.act2Tracker.coreLevel >= 3,
                heavy: true,
                subAxis: 'system',
                scale: 0.48,
                tint: 0x38bdf8,
                isReflected: true,
              })
              this.spawnRing(ox, oy, 0x38bdf8, 46)
            }
          }
        }

        if (this.activeParryHitCount > 0) {
          const res = this.act2Tracker.onParrySuccess(this.activeParryHitCount)
          if (res.grantedShield) this.heroShield = Math.min(3, this.heroShield + 1)
          const shockRadius = 195
          const shockDmg = Math.round(65 * this.act2Tracker.getDamageMult())
          this.spawnRing(this.heroX, this.heroY - 26, 0x38bdf8, shockRadius)
          for (const e of [...this.enemies]) {
            if (e.hp <= 0) continue
            const dx = e.x - this.heroX
            const dy = e.y - (this.heroY - 26)
            const dist = Math.hypot(dx, dy)
            if (dist <= shockRadius + e.radius) {
              const safe = dist || 1
              this.damageEnemy(e, shockDmg, (dx / safe) * 190, (dy / safe) * 190)
              e.staggerTimer = Math.max(e.staggerTimer, 0.55)
            }
          }
          if (!reflectedWaste) {
            this.host.spawnFloatingText(this.heroX, this.heroY - 96, '패링 폭주! 공속·화력 UP', '#38bdf8', 780)
          }
          this.activeParryCooldown = 0
          this.activeParryWindowTimer = 0
          this.activeParryGfx.clear()
          this.iFrameTimer = Math.max(this.iFrameTimer, 0.25)
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.09)
          this.cameras.main.shake(150, 0.008)
          this.spawnLightFlash(this.heroX, this.heroY - 48, 0xfde047, 1.8, 220)
          playSound('parry')
          this.emitHud()
        } else if (this.activeParryWindowTimer <= 0) {
          this.activeParryGfx.clear()
        }
      }
      if (this.txAnchor) {
        this.txAnchor.life -= dt
        const pulse = 0.92 + Math.sin(nowSec * 7) * 0.08
        const bob = Math.sin(nowSec * 4.5) * 4
        this.txAnchor.sprite.setPosition(this.txAnchor.x, this.txAnchor.y - 22 + bob).setScale(0.42 * pulse)
        this.txAnchor.glow.setScale(1.15 * pulse).setAlpha(0.36 + Math.sin(nowSec * 7) * 0.12)
        if (this.txAnchor.life <= 0) {
          this.txAnchor.sprite.destroy()
          this.txAnchor.glow.destroy()
          this.txAnchor = null
        }
      }
    }

    // Slow check
    this.aimX = inp.aimX
    this.aimY = inp.aimY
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

    // Dash (suppressed only during QTE)
    if (!this.activeQte && inp.dashPressed && this.dashCd <= 0 && this.dashTimer <= 0) {
      playSound('dash')
      this.dashTimer = 0.18
      this.dashPiercedIds.clear()
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.22)
      this.dashCd = 1.0 * this.dashCdMult + (this.isAct2 ? this.act2Tracker.getDashCdBonusSec() : 0)
      this.dashDirX = inp.moveX !== 0 || inp.moveY !== 0 ? inp.moveX : inp.aimX
      this.dashDirY = inp.moveX !== 0 || inp.moveY !== 0 ? inp.moveY : inp.aimY
      this.actionPoseTimer = 0.22
      this.actionFrame = 1
      if (this.hasDustDashTrait) {
        this.dustHasteTimer = 2.5
        this.spawnRing(this.heroX, this.heroY - 22, 0xcfd2be, 110)
        for (const e of [...this.enemies]) {
          if (e.hp > 0 && Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 115) this.damageEnemy(e, 34, 0, 0)
        }
      }
      // Frontend Passive (잔상 번개): Lv.1 haste + glow / Lv.2 chain lightning / Lv.3 3-shot homing volley
      if (this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'frontend') {
        const feLv = this.getAxisLevels().frontend
        if (feLv >= 1) {
          this.feDashHasteTimer = 1.2
          this.spawnRing(this.heroX, this.heroY - 26, 0x38bdf8, 86)
        }
        if (feLv >= 2 && this.enemies.length > 0) {
          const targets = [...this.enemies]
            .filter((e) => e.hp > 0)
            .sort((a, b) => Math.hypot(a.x - this.heroX, a.y - this.heroY) - Math.hypot(b.x - this.heroX, b.y - this.heroY))
            .slice(0, 3)
          let prevX = this.heroX
          let prevY = this.heroY - 26
          const bolt = this.add.graphics().setDepth(35)
          bolt.lineStyle(5, 0x38bdf8, 0.9)
          for (const target of targets) {
            bolt.lineBetween(prevX, prevY, target.x, target.y - 26)
            this.spawnRing(target.x, target.y - 26, 0x7dd3fc, 44)
            this.damageEnemy(target, Math.round(34 * this.dmgMult), 0, 0, false, true)
            prevX = target.x
            prevY = target.y - 26
          }
          bolt.lineStyle(2, 0xe0f2fe, 0.95)
          prevX = this.heroX
          prevY = this.heroY - 26
          for (const target of targets) {
            bolt.lineBetween(prevX, prevY, target.x, target.y - 26)
            prevX = target.x
            prevY = target.y - 26
          }
          this.tweens.add({ targets: bolt, alpha: 0, duration: 220, onComplete: () => bolt.destroy() })
        }
        if (feLv >= 3) {
          const baseAng = Math.atan2(this.dashDirY, this.dashDirX) + Math.PI
          for (const offset of [-0.5, 0, 0.5]) {
            const ang = baseAng + offset
            this.spawnPlayerProj(this.heroX, this.heroY - 28, Math.cos(ang) * 590, Math.sin(ang) * 590, {
              dmg: Math.round(24 * this.dmgMult),
              pierceLeft: 0,
              homing: true,
              strongHoming: true,
              heavy: false,
              subAxis: 'frontend',
              scale: 0.34,
              tint: 0x38bdf8,
            })
          }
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
    if (this.isAct2) {
      const tickRes = this.act2Tracker.tick(dt, moving || this.dashTimer > 0)
      if (tickRes.overheatTickDmg > 0 && this.iFrameTimer <= 0) {
        this.heroHp = Math.max(1, this.heroHp - tickRes.overheatTickDmg)
        this.host.spawnFloatingText(this.heroX, this.heroY - 76, `과열 -${tickRes.overheatTickDmg}`, '#facc15', 520)
      }
    }
    if (this.dashTimer > 0) {
      this.dashTimer -= dt
      const spd = 860 * (this.isAct2 ? this.act2Tracker.getDashDistanceMult() : 1.0)
      this.heroX += this.dashDirX * spd * dt
      this.heroY += this.dashDirY * spd * dt
      this.spawnAfterimage()
      // Act 2 forbidden patch 'unsafe_pointer': dash pierces enemies for 2.5x damage
      if (this.isAct2 && this.act2Tracker.hasPatch('unsafe_pointer')) {
        const dashDmg = Math.round(45 * this.act2Tracker.getDamageMult() * 2.5)
        for (const e of [...this.enemies]) {
          if (e.hp <= 0 || this.dashPiercedIds.has(e.id)) continue
          if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= e.radius + 36) {
            this.dashPiercedIds.add(e.id)
            this.spawnRing(e.x, e.y - 24, 0xf43f5e, 64)
            this.damageEnemy(e, dashDmg, 0, 0, true)
          }
        }
      }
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
              strongHoming: true,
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
      const spd = 305 * this.moveSpeedMult * slowFactor * (this.dustHasteTimer > 0 ? 1.18 : 1.0) * (this.isAct2 ? this.act2Tracker.getMoveSpeedMult() : 1.0)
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

    this.clampAndPushPillars(this.heroX, this.heroY, Math.round(20 * ENTITY_SCALE), (nx, ny) => {
      this.heroX = nx
      this.heroY = ny
    })

    // Reveal Fog-of-War as the player moves (Floor 5 uses dynamic lantern darkness instead)
    if (this.activeFloor.floor !== 5 && Math.hypot(this.heroX - this.lastRevealX, this.heroY - this.lastRevealY) > 14) {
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
      this.hero.setTexture(this.isAct2 ? 'hero-angel-action' : 'hero-action', this.actionFrame)
    } else if (inp.aimY < -0.55) {
      if (moving) this.hero.play(this.isAct2 ? 'angel-walk-back' : 'walk-back', true)
      else {
        this.hero.anims.stop()
        this.hero.setTexture(this.isAct2 ? 'hero-angel-back' : 'hero-back', 0)
      }
    } else if (moving) {
      this.hero.play(this.isAct2 ? 'angel-walk-front' : 'walk-front', true)
    } else {
      this.hero.anims.stop()
      this.hero.setTexture(this.isAct2 ? 'hero-angel-front' : 'hero-front', 0)
    }

    const bobY = moving && this.dashTimer <= 0 ? Math.abs(Math.sin(this.walkBob)) * -5 : 0
    this.hero.setPosition(this.heroX, this.heroY + bobY)
    this.hero.setDepth(20 + this.heroY * 0.01)
    this.heroShadow.setPosition(this.heroX, this.heroY - 2)
    this.heroEyeGlow.setPosition(this.heroX + (this.heroFacingRight ? 7 : -7), this.heroY - 42 + bobY)
    this.heroLanternGlow.setPosition(this.heroX, this.heroY - 28 + bobY)
    this.heroLanternGlow.setScale(1.98 + Math.sin(nowSec * 3.1) * 0.12)
    this.heroLanternGlow.setAlpha(0.22 + Math.sin(nowSec * 2.7) * 0.04)
    this.heroFloorLight?.setPosition(this.heroX, this.heroY + 6)
    this.heroFloorLight?.setAlpha(0.14 + Math.sin(nowSec * 2.2) * 0.025)
    for (const light of this.ambientLights) {
      const pulse = Math.sin(nowSec * 0.65 + light.phase)
      light.sprite.setAlpha(light.baseAlpha + Math.sin(nowSec * 0.85 + light.phase) * 0.022)
      light.sprite.setScale(light.baseScaleX * (1 + pulse * 0.04), light.baseScaleY * (1 + pulse * 0.04))
    }

    // Soul companion spring-follow (pinned shivering inside cage when isolated on Floor 5)
    if (this.soulSprite && this.soulShadow && this.soulGlow) {
      const targetSX = this.soulIsolated
        ? this.soulCageX + Math.sin(this.time.now * 0.028) * 3
        : this.heroX + (this.heroFacingRight ? -36 : 36)
      const targetSY = this.soulIsolated
        ? this.soulCageY + Math.sin(this.time.now * 0.008) * 4
        : this.heroY - 50 + Math.sin(this.time.now * 0.004) * 6
      this.soulX += (targetSX - this.soulX) * Math.min(1, dt * (this.soulIsolated ? 10 : 6.5))
      this.soulY += (targetSY - this.soulY) * Math.min(1, dt * (this.soulIsolated ? 10 : 6.5))
      this.soulSprite.setPosition(this.soulX, this.soulY)
      this.soulSprite.setFlipX(!this.heroFacingRight)
      this.soulSprite.setDepth(this.soulIsolated ? 20 + this.soulCageY * 0.01 + 2 : 20 + this.soulY * 0.01 + 0.05)
      this.soulGlow.setPosition(this.soulX, this.soulY)
      this.soulGlow.setAlpha(this.soulIsolated ? 0.14 : 0.32 + Math.sin(nowSec * 4.0) * 0.08)
      this.soulFloorLight?.setPosition(this.soulX, this.soulIsolated ? this.soulCageY + 24 : this.heroY + 2)
      this.soulFloorLight?.setAlpha(this.soulIsolated ? 0.06 : 0.12 + Math.sin(nowSec * 3.0) * 0.025)
      this.soulShadow.setPosition(this.soulX, this.soulIsolated ? this.soulCageY + 26 : this.heroY - 4)
    }

    // Finalized Auxiliary Passives: BE orbiting drone (r=78), SYS orbiting hex shield (r=52), SYS Lv.3 regen
    const levels = this.getAxisLevels()
    if (this.cfg.profile.mode !== 'solo') {
      // BE Auxiliary: single compact orbiting lantern drone
      if (this.mainAxis !== 'backend' && levels.backend >= 1) {
        this.beDroneAngle += dt * 1.9
        const dx = this.heroX + Math.cos(this.beDroneAngle) * 78
        const dy = this.heroY - 36 + Math.sin(this.beDroneAngle) * 44
        if (!this.beDroneSprite) {
          this.beDroneSprite = this.add.image(dx, dy, 'prop-drone-be').setScale(0.28).setDepth(26).setAlpha(0.92)
        }
        this.beDroneSprite.setPosition(dx, dy + Math.sin(nowSec * 5) * 3).setVisible(true)
        if (this.enemies.length > 0) {
          const cd = levels.backend >= 2 ? 1.4 : 2.0
          this.beDroneTimer += dt
          if (this.beDroneTimer >= cd) {
            this.beDroneTimer = 0
            const nearest = this.findNearestEnemy(dx, dy, 580)
            if (nearest) {
              this.beDroneShotCount += 1
              const isBeam = levels.backend >= 3 && this.beDroneShotCount % 3 === 0
              const bonus = levels.backend >= 3 ? 1.2 : 1.0
              const ang = Math.atan2(nearest.y - 24 - dy, nearest.x - dx)
              this.spawnPlayerProj(dx, dy, Math.cos(ang) * (isBeam ? 860 : 680), Math.sin(ang) * (isBeam ? 860 : 680), {
                dmg: Math.round((isBeam ? 32 : 20) * this.dmgMult * bonus),
                pierceLeft: isBeam ? 3 : 1,
                homing: false,
                heavy: isBeam,
                subAxis: 'backend',
                scale: isBeam ? 0.44 : 0.34,
                tint: isBeam ? 0xfde047 : 0xf59e0b,
              })
              this.spawnRing(dx, dy, isBeam ? 0xfde047 : 0xf59e0b, isBeam ? 44 : 28)
            }
          }
        }
      } else {
        this.beDroneSprite?.setVisible(false)
      }

      // SYS Auxiliary: single orbiting hex shield that deletes 1 enemy orb (6.5s respawn)
      if (this.mainAxis !== 'system' && levels.system >= 1) {
        this.sysShieldAngle -= dt * 2.5
        this.sysShieldRespawn = Math.max(0, this.sysShieldRespawn - dt)
        const sx = this.heroX + Math.cos(this.sysShieldAngle) * 52
        const sy = this.heroY - 30 + Math.sin(this.sysShieldAngle) * 30
        if (!this.sysShieldSprite) {
          this.sysShieldSprite = this.add.image(sx, sy, 'prop-shield-sys').setScale(0.24).setDepth(27).setAlpha(0.9)
        }
        if (this.sysShieldRespawn <= 0) {
          this.sysShieldSprite.setPosition(sx, sy).setVisible(true)
          for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
            const p = this.projectiles[pi]
            if (p.fromEnemy && Math.hypot(p.x - sx, p.y - sy) <= 28 + p.radius) {
              this.removeProjAt(pi)
              this.sysShieldRespawn = 6.5
              this.sysShieldSprite.setVisible(false)
              playSound('hit')
              this.spawnRing(sx, sy, 0xf87171, 64)
              this.host.spawnFloatingText(sx, sy - 34, '방패 막음!', '#fda4af', 620)
              if (levels.system >= 2) {
                this.triggerSysShockwave()
              }
              break
            }
          }
        } else {
          this.sysShieldSprite.setVisible(false)
        }
      } else {
        this.sysShieldSprite?.setVisible(false)
      }

      if (this.mainAxis !== 'system' && levels.system >= 3 && this.heroShield < 2) {
        this.sysShieldRegenTimer += dt
        if (this.sysShieldRegenTimer >= 10.0) {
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
    this.sysEShieldCd = Math.max(0, this.sysEShieldCd - dt)
    const hasteBonus = (this.dustHasteTimer > 0 ? 1.35 : 1.0) * (this.feDashHasteTimer > 0 ? 1.25 : 1.0)
    if (inp.firing && this.fireCd <= 0) {
      this.fireCd = this.isAct2
        ? 0.18 / (this.act2Tracker.getFireRateMult() * hasteBonus)
        : 0.24 / (this.fireRateMult * hasteBonus)
      this.shotCount += 1
      this.actionPoseTimer = Math.max(this.actionPoseTimer, 0.14)
      this.actionFrame = 0
      this.firePrimaryTalisman(inp.aimX, inp.aimY)
      // DATA Auxiliary Lv.3: every 5th primary shot triggers a green pull wave around the hero
      if (this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'data' && levels.data >= 3 && this.shotCount % 5 === 0) {
        this.spawnRing(this.heroX, this.heroY - 22, 0x4ade80, 115)
        for (const e of [...this.enemies]) {
          if (e.hp <= 0) continue
          const d = Math.hypot(e.x - this.heroX, e.y - this.heroY)
          if (d > 24 && d <= 145) {
            const pull = 0.28
            e.x += (this.heroX - e.x) * pull
            e.y += (this.heroY - e.y) * pull
            e.burnTimer = Math.max(e.burnTimer, 2.5)
            this.damageEnemy(e, Math.round(20 * this.dmgMult), 0, 0, false, true)
          }
        }
      }
    }

    // E / Right-click Main Soul skill (or Act 2 Mutation Core)
    if (inp.soulPressed && this.soulCd <= 0 && (this.isAct2 || this.cfg.profile.mode !== 'solo')) {
      if (this.soulIsolated) {
        this.evolvedNotice = '🔒 망령이 케이지에 격리됨! 자물쇠를 부숴 구출해!'
        this.evolvedTimer = 1.4
      } else {
        this.soulCd = this.isAct2 ? this.act2Tracker.getCoreCdSec() : this.soulCdMax * this.soulCdMult
        this.castMainSoulSkill(inp.aimX, inp.aimY)
      }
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
        if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 28)) <= 82) {
          const ox = p.x
          const oy = p.y
          const ovx = p.vx
          const ovy = p.vy
          const odmg = p.dmg
          this.removeProjAt(i)
          const target = this.findNearestEnemy(ox, oy, 520)
          const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(-ovy, -ovx)
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * 760, Math.sin(ang) * 760, {
            dmg: Math.max(Math.round(22 * this.dmgMult), Math.round(odmg * 1.3)),
            pierceLeft: 1,
            homing: true,
            strongHoming: true,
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

    // System Ultimate (커널 강제종료): 3.5s rotating hex fortress + 2.5x reflect + 0.45s 8-way radial siege barrage
    if (this.sysUltTimer > 0) {
      this.sysUltAuraDrawn = true
      this.sysUltTimer -= dt
      this.sysUltPulseTick -= dt
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.15)
      const now = this.time.now * 0.001
      const pulse = 0.88 + Math.sin(now * 14) * 0.12
      const hx = this.heroX
      const hy = this.heroY - 20
      this.sysUltOuter
        ?.setVisible(true)
        .setPosition(hx, hy)
        .setScale(1.28 * pulse, 1.28 * 0.74 * pulse)
        .setRotation(now * 1.15)
        .setAlpha(0.76 * pulse)
      this.sysUltInner
        ?.setVisible(true)
        .setPosition(hx, hy)
        .setScale(0.92 * pulse, 0.92 * 0.74 * pulse)
        .setRotation(-now * 1.8)
        .setAlpha(0.58 * pulse)
      this.sysUltCore
        ?.setVisible(true)
        .setPosition(hx, hy)
        .setScale(2.85 * pulse, 2.15 * pulse)
        .setAlpha(0.18 * pulse)

      if (this.sysUltPulseTick <= 0) {
        this.sysUltPulseTick = 0.45
        this.spawnRing(hx, hy, 0xf87171, 210)
        const baseSpin = now * 2.1
        for (let k = 0; k < 8; k++) {
          const ang = baseSpin + (Math.PI * 2 * k) / 8
          this.spawnPlayerProj(hx + Math.cos(ang) * 28, hy + Math.sin(ang) * 22, Math.cos(ang) * 720, Math.sin(ang) * 720, {
            dmg: Math.round(40 * this.dmgMult),
            pierceLeft: 2,
            homing: false,
            heavy: true,
            subAxis: 'system',
            scale: 0.56,
            tint: 0xf87171,
            clearsEnemyOrbs: true,
            life: 0.55,
          })
        }
      }

      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - hx, p.y - hy) <= 155) {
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
            strongHoming: true,
            heavy: true,
            subAxis: 'system',
            scale: 0.52,
            tint: 0xf87171,
            isReflected: true,
          })
          this.spawnRing(ox, oy, 0xf87171, 40)
        }
      }
    } else if (this.sysUltAuraDrawn) {
      this.sysUltOuter?.setVisible(false)
      this.sysUltInner?.setVisible(false)
      this.sysUltCore?.setVisible(false)
      this.sysUltAuraDrawn = false
    }

    // R Awakening burst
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
    this.activeFloor.update?.(dt, nowSec, this.host)
    this.updateZones(dt)
    this.updateHealOrbs(dt, nowSec)
    this.updateProjectiles(dt, nowSec)
    this.updateBossWipe(dt)
    this.updateEnemies(dt)
    this.drawOffscreenIndicators()
    this.prevHeroX = this.heroX

    // Check room clear (only when no active enemies, portals, or queued waves remain)
    const activeHostiles = this.enemies.filter((e) => e.hp > 0 && e.kind !== 'stake' && e.kind !== 'cage' && e.kind !== 'brazierCore')
    if (
      activeHostiles.length === 0 &&
      this.pendingPortalCount === 0 &&
      this.pendingWaves.length === 0 &&
      !this.roomPaused &&
      !this.runEnded &&
      (this.activeFloor.canClearRoom?.(this.host) ?? true)
    ) {
      if (!this.fogClearedForRoom) {
        this.fogClearedForRoom = true
        this.tweens.add({ targets: this.fogRT, alpha: 0, duration: 450 })
        if (this.exitBeacon) {
          this.tweens.add({ targets: this.exitBeacon, alpha: 0.42, duration: 600 })
        }
      }
      const isStageBossRoom = isBossRoomNumber(this.currentRoom)
      if (!isStageBossRoom) {
        this.roomPaused = true
        if (this.currentRoom === ACT2_FIRST_ROOM) {
          this.pendingAct2PatchAfterCore = false
          this.evolvedNotice = '경사 투입구 돌파! 변이 코어 1종을 선택하세요'
          this.evolvedTimer = 1.8
          this.bus.emit('act2Choices', {
            title: '변이 코어 1종 선택 (Lv.1)',
            subtitle: '2막 전용 전투 스타일을 선택합니다.',
            choices: this.act2Tracker.rollCoreChoices(),
          })
          this.emitHud()
          return
        }
        const isMidBossClear =
          this.currentRoom === 6 ||
          this.currentRoom === 10 ||
          this.currentRoom === 14 ||
          this.currentRoom === 18 ||
          this.currentRoom === 21
        const baseHeal = Math.round(
          (isMidBossClear || this.currentRoom === 20 ? 25 : this.currentRoom === ACT2_FIRST_ROOM + 2 ? 15 : 10) *
            (this.isAct2 ? this.act2Tracker.getRoomHealMult() : 1.0)
        )
        const heal = Math.min(baseHeal, this.heroMaxHp - this.heroHp)
        this.heroHp += heal
        this.evolvedNotice = isMidBossClear
          ? heal > 0
            ? `중간보스 돌파! HP +${Math.round(heal)} · 층 보스 진입!`
            : '중간보스 돌파! 층 보스 진입!'
          : heal > 0
            ? `구역 돌파! 다음 방으로 이동 (HP +${Math.round(heal)})`
            : '구역 돌파! 다음 방으로 이동...'
        this.evolvedTimer = 1.4
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(620, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.transitionToRoom(this.currentRoom + 1)
          }
        })
      } else if (this.currentRoom === ACT1_FINAL_ROOM) {
        // Act 1 Finale cleared — trigger brief victory beat then launch Act 2 transition cutscene directly
        this.roomPaused = true
        this.evolvedNotice = '심판석 파기 완료… 그러나 포맷 영장이 집행된다!'
        this.evolvedTimer = 1.6
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(900, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.finishRun(true)
          }
        })
      } else if (this.currentRoom === ACT2_FIRST_ROOM + 1) {
        // Act 2 Floor 7 cleared -> offer core evolution / patch choice and continue to Floor 8!
        this.roomPaused = true
        this.claimedRewardRooms.add(ACT2_FIRST_ROOM + 1)
        const patches = this.act2Tracker.rollPatchChoices(3)
        const choices: Act2ChoiceCard[] =
          this.act2Tracker.mutationCore && this.act2Tracker.coreLevel < 3
            ? [
                {
                  kind: 'core_evolution',
                  id: this.act2Tracker.mutationCore,
                  title: `${MUTATION_CORE_META[this.act2Tracker.mutationCore].name} Lv.${this.act2Tracker.coreLevel + 1}`,
                  subtitle: '7층 보스 돌파 진화',
                  pro: MUTATION_CORE_META[this.act2Tracker.mutationCore].levels[Math.min(2, this.act2Tracker.coreLevel)],
                  hex: MUTATION_CORE_META[this.act2Tracker.mutationCore].hex,
                  badge: '변이 코어 진화',
                },
                ...patches.slice(0, 2),
              ]
            : patches
        if (choices.length > 0) {
          this.bus.emit('act2Choices', {
            title: '가비지 집행관 격파! 코어 진화 / 패치 선택',
            subtitle: '8층 고아 메모리 지옥으로 올라갑니다.',
            choices,
          })
          this.emitHud()
          return
        }
        this.transitionToRoom(26)
      } else if (this.currentRoom >= TOTAL_ROOMS) {
        // Act 2 Floor 8 cleared
        this.roomPaused = true
        this.evolvedNotice = '"참조가 끊겨도… 기억의 주소는 남아 있었군."'
        this.evolvedTimer = 2.0
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(1200, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.finishRun(true)
          }
        })
      } else if (this.cfg.profile.mode === 'solo') {
        this.roomPaused = true
        this.claimedRewardRooms.add(this.currentRoom)
        this.dmgMult += 0.25
        this.fireRateMult += 0.12
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 25)
        this.evolvedNotice = '단독 각성! 공격력 +25% · 연사 +12% · HP +25'
        this.evolvedTimer = 1.6
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(620, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.transitionToRoom(this.currentRoom + 1)
          }
        })
      } else {
        this.roomPaused = true
        this.bus.emit('brandChoices', this.tracker.rollChoices(true, this.mainAxis, this.currentRoom, this.hasLightHoming))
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

      g.fillStyle(isBossKind(e.kind) ? 0xf5c542 : e.kind === 'bat' ? 0xe63946 : 0xffac1c, 0.92)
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
    this.combatLoadout.firePrimary(aimX, aimY)
  }

  private castMainSoulSkill(aimX: number, aimY: number): void {
    this.combatLoadout.castMainSkill(aimX, aimY)
  }

  private castAwakeningBurst(aimX: number, aimY: number): void {
    this.combatLoadout.castUltimate(aimX, aimY)
  }

  private spawnPlayerProj(x: number, y: number, vx: number, vy: number, opts: PlayerProjOptions): void {
    this.projectileSystem.spawnPlayerProj(x, y, vx, vy, opts)
  }

  private spawnEnemyOrb(
    x: number,
    y: number,
    vx: number,
    vy: number,
    dmg: number,
    scale = 0.72,
    mirrorBouncesLeft = 0
  ): void {
    this.projectileSystem.spawnEnemyOrb(x, y, vx, vy, dmg, scale, mirrorBouncesLeft)
  }

  private updateTurrets(dt: number): void {
    const levels = this.getAxisLevels()
    const beMainLv = this.mainAxis === 'backend' ? levels.backend : 0
    const bePassiveDmgMult = this.mainAxis !== 'backend' && levels.backend >= 3 ? 1.2 : 1.0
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
        t.ring?.destroy()
        this.turrets.splice(i, 1)
        continue
      }
      // Duo BE+SYS: turret firewall ring destroys enemy orbs within 95px (soft feathered brush ring)
      if (hasBeSys) {
        if (!t.ring) {
          t.ring = this.add
            .image(t.x, t.y - 14, 'fx-ring-brush')
            .setDepth(11)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xfb923c)
            .setScale(0.78, 0.56)
            .setAlpha(0.32)
        }
        const ringAlpha = 0.28 + Math.sin(this.time.now * 0.008 + i) * 0.1
        t.ring.setPosition(t.x, t.y - 14).setAlpha(ringAlpha).setRotation(this.time.now * 0.0008 + i)
        for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
          const p = this.projectiles[pi]
          if (p.fromEnemy && Math.hypot(p.x - t.x, p.y - (t.y - 26)) <= 95) {
            this.spawnRing(p.x, p.y, 0xfb923c, 26)
            this.removeProjAt(pi)
          }
        }
      } else if (t.ring) {
        t.ring.destroy()
        t.ring = undefined
      }
      if (t.fireCd <= 0 && this.enemies.length > 0) {
        const nearest = this.findNearestEnemy(t.x, t.y - 32, 600)
        if (nearest) {
          const inSinkhole =
            hasBeData &&
            this.zones.some((z) => z.kind === 'sinkhole' && Math.hypot(nearest.x - z.x, nearest.y - z.y) <= z.w * 0.72)
          t.fireCd = inSinkhole ? 0.36 : 0.62
          t.shotCount += 1
          const isPiercingBeam = beMainLv >= 2 && t.shotCount % 3 === 0
          const ang = Math.atan2(nearest.y - 24 - (t.y - 38), nearest.x - t.x)
          this.spawnPlayerProj(t.x, t.y - 38, Math.cos(ang) * (isPiercingBeam ? 860 : 680), Math.sin(ang) * (isPiercingBeam ? 860 : 680), {
            dmg: Math.round((t.isMini ? 12 : isPiercingBeam ? 28 : 18) * this.dmgMult * bePassiveDmgMult),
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

    // Backend electric fence: Lv.3 links ALL turrets; Ult turrets ALWAYS link together at any level!
    const linkedTurrets =
      beMainLv >= 3 && this.turrets.length >= 2
        ? this.turrets
        : this.turrets.filter((t) => t.isUlt)
    if (linkedTurrets.length >= 2) {
      const pulse = 0.8 + Math.sin(this.time.now * 0.008) * 0.14
      this.turretLinkTick -= dt
      const dealTick = this.turretLinkTick <= 0
      if (dealTick) this.turretLinkTick = 0.35
      const hitSet = new Set<number>()
      for (let i = 0; i < linkedTurrets.length; i++) {
        for (let j = i + 1; j < linkedTurrets.length; j++) {
          const a = linkedTurrets[i]
          const b = linkedTurrets[j]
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
                this.damageEnemy(e, Math.round(16 * this.dmgMult * bePassiveDmgMult), 0, 0, false, true)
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
        // Keep organic ink decal cleanly without a flat vector oval border
        continue
      }
      z.life -= dt
      if (z.kind === 'sinkhole') {
        z.g.clear()
        const pulse = 0.94 + Math.sin(this.time.now * 0.008) * 0.08
        if (z.decal) z.decal.rotation += dt * (z.isUlt ? 1.4 : 0.9)
        if (z.vortex) {
          z.vortex.rotation -= dt * (z.isUlt ? 2.8 : 2.1)
          const lifeFade = Math.min(1, z.life / 0.45)
          z.vortex.setDisplaySize(z.w * 1.08 * pulse, z.h * 1.08 * pulse)
          z.vortex.setAlpha((z.isUlt ? 0.78 : 0.62) * lifeFade)
        }
        z.tickTimer = (z.tickTimer ?? 0) - dt
        const pullRadius = z.isUlt ? z.w * 0.9 : z.w * 0.72
        const trapped: EnemyEntity[] = []
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - z.x, e.y - z.y)
          if (d <= pullRadius && d > 8) {
            const pull = isBossKind(e.kind) ? 58 : z.isUlt ? 210 : 155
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
          z.vortex?.destroy()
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

  private updateProjectiles(dt: number, nowSec = 0): void {
    this.projectileSystem.update(dt, nowSec)
  }

  private removeProjAt(idx: number): void {
    this.projectileSystem.removeAt(idx)
  }

  private restoreEnemyTint(e: EnemyEntity): void {
    const spec = ENEMY_SPAWN_SPECS[e.kind]
    if (e.elite && spec.eliteGoldTint) e.sprite.setTint(0xf5c542)
    else if (e.kind === 'bat' && (e.batPhase === 'windup' || e.batPhase === 'lunge')) e.sprite.setTint(0xff6b6b)
    else if (e.kind === 'chain' && e.chainPhase === 'telegraph') e.sprite.setTint(0xff6b6b)
    else if (e.kind === 'wisp' && e.wispPhase === 'telegraph') e.sprite.setTint(0xffe066)
    else if (e.kind === 'scarecrow' && e.scarecrowPhase === 'windup') e.sprite.setTint(0xe5e0d5)
    else if (e.kind === 'tentacle' && e.tentaclePhase === 'telegraph') e.sprite.setTint(0xffac1c)
    else if (e.kind === 'butterfly' && e.butterflyPhase === 'telegraph') e.sprite.setTint(0xc084fc)
    else if (e.kind === 'parrot' && e.parrotPhase === 'telegraph') e.sprite.setTint(0x2dd4bf)
    else if (e.kind === 'jailer' && e.jailerPhase === 'windup') e.sprite.setTint(0xff9f43)
    else if (e.kind === 'echo' && e.echoPhase === 'windup') e.sprite.setTint(0xbae6fd)
    else if (e.kind === 'boss-f5' && e.isRage) e.sprite.setTint(0xffd6d6)
    else if (spec.baseTint !== undefined) e.sprite.setTint(spec.baseTint)
    else e.sprite.clearTint()
  }

  private startBossMapWipe(
    boss: EnemyEntity,
    kind: BossWipeKind,
    onDetonate: () => void
  ): void {
    if (this.bossWipe) return
    const maxTimer = kind === 'f2_404_pulse' ? 1.7 : kind === 'f4_mirror_flash' ? 1.9 : 1.85
    const dmg = kind === 'f2_404_pulse' ? 32 : kind === 'f4_mirror_flash' ? 40 : 36
    this.tweens.add({
      targets: boss,
      x: WORLD_W / 2,
      y: 620,
      duration: 450,
      ease: 'Quad.easeOut',
    })
    this.bossWipe = { boss, kind, timer: maxTimer, maxTimer, dmg, onDetonate }
    this.bossBanner =
      kind === 'f2_404_pulse'
        ? '⚠️ 404 단절 대파동! 기둥 뒤 초록 안전지대로 숨어라!'
        : kind === 'f4_mirror_flash'
          ? '⚠️ 천면 섬광 파동! 거울 기둥 뒤로 숨어라!'
          : '⚠️ 백지 소멸 광선(無)! 온전한 붓꽂이 석주 뒤로 숨어라! (부서진 석주 불가)'
    this.bossBannerTimer = maxTimer
    playSound('gong')
    this.spawnRing(
      boss.x,
      boss.y - 45,
      kind === 'f2_404_pulse' ? 0xf43f5e : kind === 'f4_mirror_flash' ? 0x22d3ee : 0xe5e0d5,
      220
    )
  }

  private updateBossWipe(dt: number): void {
    if (!this.bossWipe) {
      if (this.bossWipeDrawn) {
        this.bossWipeGfx.clear()
        this.bossWipeText.setVisible(false)
        this.bossWipeDrawn = false
      }
      return
    }
    this.bossWipeGfx.clear()
    this.bossWipeDrawn = true
    const wipe = this.bossWipe
    const boss = wipe.boss
    if (boss.hp <= 0) {
      this.bossWipe = null
      this.bossWipeText.setVisible(false)
      return
    }

    if (!this.activeQte) {
      wipe.timer -= dt
    }
    const prog = 1 - Math.max(0, wipe.timer / wipe.maxTimer)
    const pulse = 0.72 + Math.sin(this.time.now * 0.025) * 0.25
    const ringColor = wipe.kind === 'f2_404_pulse' ? 0xe63946 : wipe.kind === 'f4_mirror_flash' ? 0x22d3ee : 0xd4d0c8

    // Expanding map-wide wave telegraph + shrinking charge ring around boss
    this.bossWipeGfx.lineStyle(5, ringColor, 0.35 + prog * 0.45)
    this.bossWipeGfx.strokeCircle(boss.x, boss.y - 36, 110 + prog * 820)
    this.bossWipeGfx.lineStyle(4, 0xff4d5a, 0.65 * pulse)
    this.bossWipeGfx.strokeCircle(boss.x, boss.y - 36, 190 * (1 - prog * 0.62))

    // Pillar cover indicators: emerald safe shadow behind intact pillars, red X behind broken pillars
    let heroSafe = false
    for (const pil of this.pillars) {
      if (pil.blocksProjectiles) {
        const q = computePillarSafeShadowQuad(boss.x, boss.y, pil, 460)
        const heroHere = isBlockedByPillar(boss.x, boss.y, this.heroX, this.heroY, [pil])
        if (heroHere) heroSafe = true
        this.bossWipeGfx.fillStyle(0x4ade80, heroHere ? 0.34 : 0.18)
        this.bossWipeGfx.beginPath()
        this.bossWipeGfx.moveTo(q.p1x, q.p1y)
        this.bossWipeGfx.lineTo(q.p2x, q.p2y)
        this.bossWipeGfx.lineTo(q.p3x, q.p3y)
        this.bossWipeGfx.lineTo(q.p4x, q.p4y)
        this.bossWipeGfx.closePath()
        this.bossWipeGfx.fillPath()
        this.bossWipeGfx.lineStyle(heroHere ? 4 : 2.5, 0x4ade80, heroHere ? 0.92 : 0.55)
        this.bossWipeGfx.strokePath()
      } else {
        const dx = pil.x - boss.x
        const dy = pil.y - boss.y
        const d = Math.hypot(dx, dy) || 1
        const mx = pil.x + (dx / d) * 78
        const my = pil.y + (dy / d) * 78
        this.bossWipeGfx.lineStyle(5, 0xe63946, 0.75 * pulse)
        this.bossWipeGfx.lineBetween(mx - 28, my - 28, mx + 28, my + 28)
        this.bossWipeGfx.lineBetween(mx + 28, my - 28, mx - 28, my + 28)
      }
    }

    this.bossWipeText
      .setPosition(boss.x, boss.y - 165)
      .setColor(heroSafe ? '#4ade80' : '#ff4d5a')
      .setText(`${Math.max(0, wipe.timer).toFixed(1)}s${heroSafe ? ' · 안전 엄폐' : ' · 기둥 뒤로!'}`)
      .setVisible(true)

    if (wipe.timer <= 0) {
      this.bossWipe = null
      this.bossWipeText.setVisible(false)
      playSound('gong')
      this.cameras.main.shake(260, 0.014)
      this.spawnRing(boss.x, boss.y - 40, 0xe63946, 980)
      this.spawnLightFlash(
        boss.x,
        boss.y - 40,
        wipe.kind === 'f2_404_pulse' ? 0xf43f5e : wipe.kind === 'f4_mirror_flash' ? 0x22d3ee : 0xe5e0d5,
        5.5,
        420
      )

      const safe = isBlockedByPillar(boss.x, boss.y, this.heroX, this.heroY, this.pillars)
      const popLabel = (text: string, color: string) => {
        const txt = this.add
          .text(this.heroX, this.heroY - 72, text, {
            fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
            fontSize: '20px',
            fontStyle: 'bold',
            color,
            stroke: '#080808',
            strokeThickness: 4,
          })
          .setOrigin(0.5)
          .setDepth(45)
        this.tweens.add({ targets: txt, y: txt.y - 38, alpha: 0, duration: 900, onComplete: () => txt.destroy() })
      }

      if (safe) {
        popLabel('완벽 엄폐!', '#4ade80')
        this.spawnRing(this.heroX, this.heroY - 26, 0x4ade80, 95)
      } else if (this.sysUltTimer > 0) {
        popLabel('절대 방화벽 방어!', '#f87171')
      } else {
        // Plain Space dash cannot dodge map-wide wipe (System shields still absorb 1 hit cleanly)
        this.iFrameTimer = 0
        this.damageHero(wipe.dmg)
        const pdx = this.heroX - boss.x
        const pdy = this.heroY - boss.y
        const pd = Math.hypot(pdx, pdy) || 1
        this.heroX += (pdx / pd) * 95
        this.heroY += (pdy / pd) * 72
        this.clampAndPushPillars(this.heroX, this.heroY, 20, (nx, ny) => {
          this.heroX = nx
          this.heroY = ny
        })
        popLabel('엄폐 실패!', '#ff4d5a')
      }
      wipe.onDetonate()
    }
  }

  private updateEnemies(dt: number): void {
    this.bossBarrierCooldown = Math.max(0, this.bossBarrierCooldown - dt)
    this.telegraphGfx.clear()
    for (const f of this.floors) {
      f.beginEnemyFrame?.(this.host)
    }
    const pulse = 0.55 + Math.sin(this.time.now * 0.008) * 0.2
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (!e || e.hp <= 0) continue

      if ((e.act2MarkTimer ?? 0) > 0) {
        e.act2MarkTimer = Math.max(0, (e.act2MarkTimer ?? 0) - dt)
      }

      if (e.burnTimer > 0) {
        e.burnTimer -= dt
        e.burnTick -= dt
        if (e.burnTick <= 0) {
          e.burnTick = 0.55
          this.damageEnemy(e, 7 * e.burnStacks, 0, 0, false, true)
          i = Math.min(i, this.enemies.length)
          if (e.hp <= 0) continue
        }
      }

      const dx = this.heroX - e.x
      const dy = this.heroY - e.y
      const dist = Math.hypot(dx, dy) || 1
      const moveMult = e.staggerTimer > 0 ? 0.15 : 1.0
      e.staggerTimer = Math.max(0, e.staggerTimer - dt)

      const owner = this.enemyOwnerMap.get(e.kind)
      owner?.updateEnemy(e, dt, dx, dy, dist, moveMult, this.host)

      e.vx *= Math.pow(0.06, dt)
      e.vy *= Math.pow(0.06, dt)
      const preX = e.x
      const preY = e.y
      this.clampAndPushPillars(e.x, e.y, e.radius * 0.8, (nx, ny) => {
        e.x = nx
        e.y = ny
      })
      owner?.onEnemyPostClamp?.(e, preX, preY, this.host)

      const spec = ENEMY_SPAWN_SPECS[e.kind]
      const isBossClone = e.kind === 'doppelganger' && e.sprite.texture.key.startsWith('boss-f4')
      const bob = spec.isFloating && !isBossClone
        ? Math.sin(this.time.now * 0.008 + e.bobOffset) * 9
        : e.kind === 'stake' || e.kind === 'cage' || e.kind === 'brazierCore'
          ? 0
          : Math.abs(Math.sin(this.time.now * 0.006 + e.bobOffset)) * -4
      e.sprite.setPosition(e.x, e.y + bob)
      if (e.kind !== 'stake' && e.kind !== 'cage' && e.kind !== 'brazierCore') {
        e.sprite.setFlipX(
          (e.kind === 'bat' && (e.batPhase === 'windup' || e.batPhase === 'lunge')) ||
            (e.kind === 'echo' && (e.echoPhase === 'windup' || e.echoPhase === 'lunge'))
            ? e.lungeDirX < 0
            : dx < 0
        )
      }
      e.sprite.setDepth(20 + e.y * 0.01)
      e.shadow.setPosition(e.x, spec.isFloating && !isBossClone ? e.y + 26 : e.y - 2)

      // Eerie eyes glow stronger through unexplored smog
      const eyeY = e.y + bob - (isBossClone ? ENEMY_SPAWN_SPECS['boss-f4'].eyeOffsetY : spec.eyeOffsetY)
      e.eyeGlow.setPosition(e.x, eyeY)
      if (e.kind === 'bat' && e.batPhase === 'windup') {
        e.eyeGlow.setScale(0.78).setAlpha(0.95)
      } else if (e.kind === 'bat' && e.batPhase === 'lunge') {
        e.eyeGlow.setScale(0.65).setAlpha(0.9)
      } else if (isBossKind(e.kind) && e.isRage) {
        e.eyeGlow.setScale(1.32).setAlpha(0.95)
      } else if (e.kind === 'cage' || e.kind === 'brazierCore') {
        e.eyeGlow.setScale(spec.eyeScale).setAlpha(0.62 + Math.sin(this.time.now * 0.008) * 0.18)
      } else {
        e.eyeGlow.setScale(spec.eyeScale).setAlpha(this.isExplored(e.x, e.y) ? 0.12 : pulse)
      }

      if (dist <= e.radius + Math.round(16 * ENTITY_SCALE)) {
        if (!owner?.suppressContactDamage?.(e)) {
          this.damageHero(e.dmg)
          i = Math.min(i, this.enemies.length)
        }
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
    isShared = false,
    hitFromX?: number,
    hitFromY?: number
  ): void {
    if (e.hp <= 0) return
    let dmg = rawDmg
    const isBoss = isBossKind(e.kind)
    if (this.hasLowStarBossTrait && (isBoss || this.enemies.length === 1)) {
      dmg = Math.round(dmg * 1.2)
    }
    if (
      this.isAct2 &&
      (e.kind === 'cage' || e.kind === 'stake' || e.kind === 'brazierCore' || e.kind === 'boss-f7' || e.kind === 'boss-f8')
    ) {
      dmg = Math.round(dmg * this.act2Tracker.getGimmickObjDmgMult())
    }
    const owner = this.enemyOwnerMap.get(e.kind)
    if (owner?.onEnemyDamage) {
      const dmgRes = owner.onEnemyDamage(e, dmg, isDot, isShared, hitFromX, hitFromY, this.host)
      if (dmgRes.blocked) return
      dmg = dmgRes.dmg
    }
    if ((e.groggyTimer ?? 0) > 0) {
      dmg = Math.round(dmg * 1.35)
    }
    if (this.isAct2 && this.act2Tracker.legacyEcho === 'tx_trace') {
      e.act2MarkTimer = 3.0
    }
    e.hp -= dmg
    const spec = ENEMY_SPAWN_SPECS[e.kind]
    const knockScale =
      e.elite && spec.eliteKnockbackScale !== undefined ? spec.eliteKnockbackScale : spec.knockbackScale
    e.vx += knockX * knockScale
    e.vy += knockY * knockScale
    if (e.kind === 'todo' && !isDot) {
      e.staggerTimer = Math.max(
        e.staggerTimer,
        e.elite ? ENEMY_ROLES.todo.eliteHitFlinchSec : ENEMY_ROLES.todo.hitFlinchSec
      )
    }
    if (!isShared) {
      const baseAwaken = isDot ? 0.25 : isBoss ? 1.15 : 1.35
      const ultActivePenalty = this.sysUltTimer > 0 || this.feUltTimers.length > 0 ? 0.4 : 1.0
      this.awakening = Math.min(100, this.awakening + baseAwaken * ultActivePenalty)
    }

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
    if (!isDot && !isShared) {
      this.spawnHitSparks(
        e.x,
        e.y - (isBoss ? 52 : 24),
        hitFromX ?? 0,
        hitFromY ?? -1,
        isCrit ? 0xf5c542 : 0xfff3c4,
        isCrit ? 5 : 2
      )
    }
    if (isCrit) {
      playSound('crit')
      this.hitstopTimer = Math.max(this.hitstopTimer, 0.042)
      this.cameras.main.shake(75, 0.0045)
    }
    this.spawnDamageText(e.x + (Math.random() * 18 - 9), e.y - (isBoss ? 128 : 50), dmg, isCrit)

    if (e.hp <= 0) {
      this.kills += 1
      playSound('kill')
      if (this.isAct2) this.act2Tracker.onEnemyKilled()
      if (this.hasHighStarOrbTrait && (e.elite || isBoss)) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 16)
      }
      if (e.elite && !isBoss && this.currentRoom >= 4) {
        this.spawnHealOrb(e.x, e.y, 10, 16)
      }
      // Data Auxiliary Lv.2: killing corroded enemy triggers green mini blast (90px) + HP +5 floating text
      if (
        e.burnTimer > 0 &&
        this.cfg.profile.mode !== 'solo' &&
        this.mainAxis !== 'data' &&
        this.getAxisLevels().data >= 2
      ) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 5)
        this.spawnRing(e.x, e.y - 22, 0x4ade80, 90)
        this.host.spawnFloatingText(e.x, e.y - 52, '+5 HP', '#4ade80', 680)
        for (const other of [...this.enemies]) {
          if (other.id !== e.id && other.hp > 0 && Math.hypot(other.x - e.x, other.y - e.y) <= 90) {
            this.damageEnemy(other, Math.round(30 * this.dmgMult), 0, 0, false, true, true)
          }
        }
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
      this.spawnRing(e.x, e.y - 24, isBoss ? 0xf5c542 : 0xe63946, isBoss ? 195 : 58)
      if (isBoss) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.11)
        this.cameras.main.shake(260, 0.013)
        this.spawnLightFlash(e.x, e.y - 24, 0xf5c542, 3.2, 360)
      } else if (e.elite) {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.068)
        this.cameras.main.shake(150, 0.008)
        this.spawnLightFlash(e.x, e.y - 24, 0xe63946, 1.7, 180)
      } else {
        this.hitstopTimer = Math.max(this.hitstopTimer, 0.028)
        this.cameras.main.shake(55, 0.0032)
      }
      this.spawnDeathPop(e, hitFromX ?? 0, hitFromY ?? -1, isBoss)
      this.spawnDeathDebris(e.x, e.y - (isBoss ? 48 : 22), isBoss ? 0xf5c542 : e.elite ? 0xf59e0b : 0xe63946, isBoss ? 22 : e.elite ? 12 : 6, isBoss)
      this.spawnKillDecal(e.x, e.y - 4, isBoss ? 110 : e.elite ? 62 : 40)
      owner?.onEnemyDeath?.(e, this.host)
      e.sprite.destroy()
      e.shadow.destroy()
      e.eyeGlow.destroy()
      const idx = this.enemies.indexOf(e)
      if (idx !== -1) this.enemies.splice(idx, 1)
    }
  }

  private spawnHitSparks(x: number, y: number, dirX: number, dirY: number, color: number, count: number): void {
    const baseAng = Math.atan2(-dirY, -dirX)
    for (let i = 0; i < count; i++) {
      const ang = baseAng + (Math.random() - 0.5) * 1.4
      const spd = 75 + Math.random() * 145
      const chip = this.add
        .rectangle(x, y, 4 + Math.random() * 4, 2.5, color, 0.95)
        .setDepth(36)
        .setRotation(ang)
      this.tweens.add({
        targets: chip,
        x: x + Math.cos(ang) * spd * 0.22,
        y: y + Math.sin(ang) * spd * 0.22,
        scaleX: 0.2,
        alpha: 0,
        duration: 145 + Math.random() * 65,
        ease: 'Quad.easeOut',
        onComplete: () => chip.destroy(),
      })
    }
  }

  private spawnDeathPop(e: EnemyEntity, hitFromX: number, hitFromY: number, isBoss: boolean): void {
    const pop = this.add
      .image(e.x, e.y, e.sprite.texture.key)
      .setOrigin(e.sprite.originX, e.sprite.originY)
      .setScale(e.sprite.scaleX * 1.08, e.sprite.scaleY * 1.08)
      .setFlipX(e.sprite.flipX)
      .setTintFill(0xffffff)
      .setDepth(34)
    const dist = isBoss ? 48 : 30
    this.tweens.add({
      targets: pop,
      x: e.x - hitFromX * dist,
      y: e.y - hitFromY * dist - (isBoss ? 14 : 8),
      scaleX: e.sprite.scaleX * (isBoss ? 1.45 : 0.45),
      scaleY: e.sprite.scaleY * (isBoss ? 1.45 : 0.45),
      alpha: 0,
      duration: isBoss ? 300 : 185,
      ease: 'Quad.easeOut',
      onComplete: () => pop.destroy(),
    })
  }

  private spawnDeathDebris(x: number, y: number, color: number, count: number, isBoss: boolean): void {
    for (let i = 0; i < count; i++) {
      const ang = (Math.PI * 2 * i) / count + (Math.random() - 0.5) * 0.55
      const reach = (isBoss ? 90 : 42) + Math.random() * (isBoss ? 150 : 65)
      const size = (isBoss ? 7 : 4.5) + Math.random() * 4.5
      const shardColor = i % 3 === 0 ? 0x1e2430 : color
      const shard = this.add
        .rectangle(x, y, size, size * 0.65, shardColor, 0.95)
        .setDepth(33)
        .setRotation(Math.random() * Math.PI)
      this.tweens.add({
        targets: shard,
        x: x + Math.cos(ang) * reach,
        y: y + Math.sin(ang) * reach + 16 + Math.random() * 14,
        rotation: shard.rotation + (Math.random() - 0.5) * 5,
        scale: 0.25,
        alpha: 0,
        duration: 280 + Math.random() * 180,
        ease: 'Cubic.easeOut',
        onComplete: () => shard.destroy(),
      })
    }
  }

  private spawnKillDecal(x: number, y: number, size: number): void {
    const blot = this.add
      .ellipse(x, y, size, size * 0.58, 0x090b10, 0.48)
      .setDepth(7)
    this.tweens.add({
      targets: blot,
      alpha: 0,
      delay: 2600,
      duration: 2800,
      onComplete: () => blot.destroy(),
    })
  }

  private spawnHealOrb(x: number, y: number, healAmount = 14, lifeSec = 18): void {
    if (this.healOrbs.length >= 3) return
    const clamped = this.activeFloor.clampBounds
      ? this.activeFloor.clampBounds(x, y, 22)
      : {
          x: Phaser.Math.Clamp(x, ARENA.minX + 60, ARENA.maxX - 60),
          y: Phaser.Math.Clamp(y, ARENA.minY + 60, ARENA.maxY - 60),
        }
    const ox = clamped.x
    const oy = clamped.y
    const glow = this.add
      .image(ox, oy - 14, 'fx-glow')
      .setDepth(18)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x4ade80)
      .setScale(0.7)
      .setAlpha(0.32)
    const sprite = this.add
      .image(ox, oy - 14, 'fx-heal-orb')
      .setDepth(22 + oy * 0.01)
      .setScale(0.62)
    this.healOrbs.push({
      sprite,
      glow,
      x: ox,
      y: oy,
      heal: healAmount,
      life: lifeSec,
      bobPhase: Math.random() * Math.PI * 2,
    })
    this.spawnRing(ox, oy - 14, 0x4ade80, 46)
  }

  private updateHealOrbs(dt: number, nowSec: number): void {
    for (let i = this.healOrbs.length - 1; i >= 0; i--) {
      const ho = this.healOrbs[i]
      ho.life -= dt
      const bob = Math.sin(nowSec * 3.8 + ho.bobPhase) * 5
      ho.sprite.setPosition(ho.x, ho.y - 14 + bob)
      ho.glow.setPosition(ho.x, ho.y - 14 + bob)
      ho.glow.setAlpha(0.24 + Math.sin(nowSec * 5 + ho.bobPhase) * 0.1)
      if (ho.life <= 0) {
        ho.sprite.destroy()
        ho.glow.destroy()
        this.healOrbs.splice(i, 1)
        continue
      }
      if (Math.hypot(this.heroX - ho.x, this.heroY - ho.y) <= 38) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + ho.heal)
        this.spawnRing(ho.x, ho.y - 14, 0x4ade80, 68)
        this.host.spawnFloatingText(ho.x, ho.y - 46, `회복 +${ho.heal}`, '#4ade80', 750)
        playSound('heal')
        ho.sprite.destroy()
        ho.glow.destroy()
        this.healOrbs.splice(i, 1)
      }
    }
  }

  private triggerSysShockwave(): void {
    this.spawnRing(this.heroX, this.heroY - 26, 0xf87171, 165)
    this.spawnLightFlash(this.heroX, this.heroY - 26, 0xf87171, 2.0, 220)
    for (let pi = this.projectiles.length - 1; pi >= 0; pi--) {
      const p = this.projectiles[pi]
      if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26)) <= 165) {
        this.removeProjAt(pi)
      }
    }
    for (const e of [...this.enemies]) {
      const d = Math.hypot(e.x - this.heroX, e.y - this.heroY) || 1
      if (d <= 165) {
        this.damageEnemy(e, Math.round(55 * this.dmgMult), ((e.x - this.heroX) / d) * 260, ((e.y - this.heroY) / d) * 260)
      }
    }
  }

  private killHeroInstant(reason: string): void {
    if (this.runEnded) return
    playSound('hit')
    this.heroShield = 0
    this.heroHp = 0
    this.iFrameTimer = 0
    this.cameras.main.shake(260, 0.016)
    this.spawnLightFlash(this.heroX, this.heroY - 26, 0xff2a3c, 3.6, 320)
    this.spawnRing(this.heroX, this.heroY - 26, 0xff2a3c, 190)
    this.hero.setTintFill(0xff2a3c)
    this.bossBanner = reason
    this.bossBannerTimer = 1.2
    this.finishRun(false)
  }

  private damageHero(dmg: number): void {
    if (this.iFrameTimer > 0 || this.runEnded) return
    if (this.isAct2 && this.dashTimer > 0 && this.act2Tracker.dashGuardAvailable) {
      this.act2Tracker.dashGuardAvailable = false
      this.host.spawnFloatingText(this.heroX, this.heroY - 72, '잔상 회피!', '#38bdf8', 700)
      this.spawnRing(this.heroX, this.heroY - 26, 0x38bdf8, 86)
      return
    }
    const finalHeroDmg = this.isAct2 ? Math.round(dmg * this.act2Tracker.getIncomingDmgMult()) : dmg
    if (this.heroShield > 0) {
      this.heroShield -= 1
      this.iFrameTimer = 0.7
      playSound('hit')
      const files = this.cfg.profile.key_files
      this.shieldFileBubble = files.length > 0 ? `[${files[Math.floor(Math.random() * files.length)]}] 방어` : '철벽 방어'
      this.shieldFileTimer = 1.6
      this.spawnRing(this.heroX, this.heroY - 26, 0xf87171, 88)
      // System Auxiliary Lv.2: shield break clears nearby enemy orbs (165px) + shockwave (55 dmg)
      if (this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'system' && this.getAxisLevels().system >= 2) {
        this.triggerSysShockwave()
      }
      // Duo DATA+SYS: shield break spawns a 2s mini black hole + heals 10 HP
      if (this.hasDuo('data_sys')) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 10)
        const g = this.add.graphics().setDepth(9)
        const decal = this.add
          .image(this.heroX, this.heroY, 'tex-decal-leak')
          .setDepth(8)
          .setDisplaySize(220, 155)
          .setTint(0x166534)
          .setAlpha(0.76)
        const vortex = this.add
          .image(this.heroX, this.heroY, 'fx-vortex-soft')
          .setDepth(9)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setDisplaySize(210, 150)
          .setTint(0x4ade80)
          .setAlpha(0.6)
        this.zones.push({ g, decal, vortex, x: this.heroX, y: this.heroY, w: 210, h: 145, kind: 'sinkhole', life: 2.0, maxLife: 2.0, tickTimer: 0 })
        this.spawnRing(this.heroX, this.heroY - 20, 0x4ade80, 115)
      }
      return
    }
    playSound('hit')
    this.heroHp = Math.max(0, this.heroHp - finalHeroDmg)
    if (this.isAct2) this.act2Tracker.onHeroHit()
    this.iFrameTimer = 0.75 + (this.isAct2 ? this.act2Tracker.getExtraStaggerSec() : 0)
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
    let nx = x
    let ny = y
    if (this.activeFloor.clampBounds) {
      const clamped = this.activeFloor.clampBounds(nx, ny, r)
      nx = clamped.x
      ny = clamped.y
    } else {
      nx = Phaser.Math.Clamp(nx, ARENA.minX + r * 0.4, ARENA.maxX - r * 0.4)
      ny = Phaser.Math.Clamp(ny, ARENA.minY, ARENA.maxY)
    }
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
      if (e.hp <= 0 || (e.kind === 'tmpghost' && e.tmpGhostPhase === 'vanish')) continue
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
    const img = this.add.image(this.heroX, this.heroY, this.isAct2 ? 'hero-angel-action' : 'hero-action', 1).setOrigin(0.5, 0.94).setScale(HERO_SCALE).setFlipX(!this.heroFacingRight).setTint(AXIS_META[this.mainAxis].tint).setAlpha(0.42).setDepth(18)
    this.tweens.add({ targets: img, alpha: 0, duration: 170, onComplete: () => img.destroy() })
  }

  private evictUnusedArenaTextures(): void {
    const floorNum = getFloorNumberForRoom(this.currentRoom)
    const activeTex = this.pendingArenaTex ?? getArenaTextureKeyForRoom(this.currentRoom)
    const nextTex = this.currentRoom < TOTAL_ROOMS ? getArenaTextureKeyForRoom(this.currentRoom + 1) : null
    const boundTex = this.arenaBg?.texture?.key ?? null
    for (const oldKey of getEvictableArenaTextures(
      Object.keys(ARENA_TEXTURE_URLS),
      floorNum,
      activeTex,
      nextTex,
      boundTex
    )) {
      if (
        this.textures.exists(oldKey) &&
        !this.loadingArenaKeys.has(oldKey) &&
        oldKey !== this.arenaBg?.texture?.key
      ) {
        this.textures.remove(oldKey)
      }
    }
  }

  private ensureArenaTexture(texKey: string, applyWhenReady: boolean): void {
    if (this.textures.exists(texKey)) {
      if (applyWhenReady && this.arenaBg?.active) {
        this.arenaBg.setTexture(texKey).setDisplaySize(WORLD_W, WORLD_H)
        this.evictUnusedArenaTextures()
      }
      return
    }
    const url = ARENA_TEXTURE_URLS[texKey]
    if (!url || this.loadingArenaKeys.has(texKey)) return
    this.loadingArenaKeys.add(texKey)
    const onComplete = () => {
      this.loadingArenaKeys.delete(texKey)
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onError)
      if (this.arenaBg?.active && this.pendingArenaTex === texKey) {
        this.arenaBg.setTexture(texKey).setDisplaySize(WORLD_W, WORLD_H)
        this.evictUnusedArenaTextures()
      }
    }
    const onError = (file: Phaser.Loader.File) => {
      if (file?.key !== texKey) return
      this.loadingArenaKeys.delete(texKey)
      this.load.off(`filecomplete-image-${texKey}`, onComplete)
      this.load.off(Phaser.Loader.Events.FILE_LOAD_ERROR, onError)
    }
    this.load.once(`filecomplete-image-${texKey}`, onComplete)
    this.load.on(Phaser.Loader.Events.FILE_LOAD_ERROR, onError)
    this.load.image(texKey, url)
    if (!this.load.isLoading()) {
      this.load.start()
    }
  }

  private spawnDamageText(x: number, y: number, dmg: number, isCrit: boolean): void {
    let txt = this.dmgTextPool.find((t) => !t.visible)
    if (!txt) {
      if (this.dmgTextPool.length < 28) {
        txt = this.add.text(x, y, '', {
          fontFamily: 'Space Grotesk, sans-serif',
          fontSize: '15px',
          fontStyle: 'bold',
          color: '#F4F4F5',
          stroke: '#080808',
          strokeThickness: 3,
        }).setOrigin(0.5).setDepth(44)
        this.dmgTextPool.push(txt)
      } else {
        txt = this.dmgTextPool[this.dmgTextCursor % this.dmgTextPool.length]
        this.dmgTextCursor += 1
      }
    }
    this.tweens.killTweensOf(txt)
    txt
      .setPosition(x, y)
      .setText(`${dmg}`)
      .setFontSize(isCrit ? '20px' : '15px')
      .setColor(isCrit ? '#F5C542' : '#F4F4F5')
      .setAlpha(1)
      .setVisible(true)
    this.tweens.add({
      targets: txt,
      y: y - 28,
      alpha: 0,
      duration: 420,
      onComplete: () => {
        if (txt.active) txt.setVisible(false)
      },
    })
  }

  private spawnRing(x: number, y: number, tint: number, radius: number): void {
    const startScale = Math.max(0.14, (radius * 0.28) / 110)
    const endScale = Math.max(0.32, (radius * 1.06) / 110)
    let ring = this.ringPool.find((r) => !r.visible)
    const ringDepth = this.activeFloor.floor === 5 ? 43 : 33
    if (!ring) {
      if (this.ringPool.length < 40) {
        ring = this.add.image(x, y, 'fx-ring-brush').setDepth(ringDepth).setBlendMode(Phaser.BlendModes.ADD)
        this.ringPool.push(ring)
      } else {
        ring = this.ringPool[this.ringCursor % this.ringPool.length]
        this.ringCursor += 1
      }
    }
    this.tweens.killTweensOf(ring)
    const rot = Math.random() * Math.PI * 2
    ring
      .setDepth(ringDepth)
      .setPosition(x, y)
      .setTint(tint)
      .setScale(startScale, startScale * 0.74)
      .setRotation(rot)
      .setAlpha(0.88)
      .setVisible(true)
    this.tweens.add({
      targets: ring,
      alpha: 0,
      scaleX: endScale,
      scaleY: endScale * 0.74,
      rotation: rot + 0.35,
      duration: 300,
      ease: 'Cubic.easeOut',
      onComplete: () => {
        if (ring.active) ring.setVisible(false)
      },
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
    const act: 1 | 2 = this.isAct2 ? 2 : 1
    const echoMeta = LEGACY_ECHO_META[this.act2Tracker.legacyEcho]
    const coreMeta = this.act2Tracker.mutationCore ? MUTATION_CORE_META[this.act2Tracker.mutationCore] : null
    const verdict = {
      ...this.tracker.buildVerdict({
        cleared,
        reachedRoom: this.currentRoom,
        totalRooms: act === 1 ? ACT1_FINAL_ROOM : TOTAL_ROOMS,
        durationSec: (this.time.now - this.runStartMs) / 1000,
        kills: this.kills,
        initialMain: this.initialMain,
      }),
      act,
      karmaHardMode: Boolean(this.cfg.karmaHardMode),
      ...(act === 2
        ? {
            title: cleared
              ? this.currentRoom >= TOTAL_ROOMS
                ? '8층 고아 메모리 지옥 돌파자'
                : '7층 배수구 돌파자'
              : '삭제된 심연의 탐사자',
            comment: cleared
              ? this.currentRoom >= TOTAL_ROOMS
                ? '댕글링 포인터의 사슬을 모두 끊어내고 8층을 돌파했다. "가리킬 곳을 잃어도, 네 발자국은 남았다."'
                : '가비지 집행관의 영구삭제 용광로를 깨뜨렸다. "나도 버려진 쪽이 됐네. …기분이, 이런 거였구나."'
              : '심연 앞에서 잠시 숨을 고른다. F 제로데이 패링과 대시 사슬 절단을 활용해 보라.',
            act2Summary: {
              echoName: echoMeta.name,
              coreName: coreMeta?.name ?? null,
              coreLevel: this.act2Tracker.coreLevel,
              parryCount: this.act2Tracker.parryCount,
              patchNames: this.act2Tracker.patches.map((id) => FORBIDDEN_PATCH_META[id].name),
            },
          }
        : {}),
    }
    this.bus.emit('runEnd', verdict)
  }

  private startKeySequenceGimmick(opts: {
    title: string
    length: number
    durationSec: number
    onSuccess: () => void
    onFail: () => void
  }): void {
    if (this.activeQte || this.activeParry) return
    const keys = generateKeySequence(opts.length)
    this.activeQte = {
      title: opts.title,
      keys,
      index: 0,
      elapsed: 0,
      timeLeft: opts.durationSec,
      maxTime: opts.durationSec,
      wrongFlashTimer: 0,
      onSuccess: opts.onSuccess,
      onFail: opts.onFail,
    }
    playSound('gong')
    this.emitHud()
  }

  private startJustSpaceCounter(opts: {
    title: string
    boss: EnemyEntity
    durationSec: number
    windowSec: number
    onSuccess: () => void
    onFail: () => void
  }): void {
    if (this.activeQte || this.activeParry) return
    const ringImg = this.add
      .image(this.heroX, this.heroY - 22, 'fx-ring-brush')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x38bdf8)
      .setAlpha(0.75)
    const bossRingImg = this.add
      .image(opts.boss.x, opts.boss.y - 54, 'fx-ring-brush')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x22d3ee)
      .setAlpha(0.75)
    this.activeParry = {
      title: opts.title,
      boss: opts.boss,
      timeLeft: opts.durationSec,
      maxTime: opts.durationSec,
      windowSec: opts.windowSec,
      ringImg,
      bossRingImg,
      onSuccess: opts.onSuccess,
      onFail: opts.onFail,
    }
    playSound('moktak')
    this.emitHud()
  }

  private spawnShockwaveRing(x: number, y: number, maxRadius: number, speed: number, dmg: number, tint: number): void {
    const sprite = this.add
      .image(x, y, 'fx-ring-brush')
      .setDepth(14)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setScale(0.25, 0.25 * 0.74)
      .setAlpha(0.92)
    this.shockwaves.push({
      sprite,
      x,
      y,
      radius: 24,
      maxRadius,
      speed,
      dmg,
      hitHero: false,
    })
  }

  private updateShockwaves(dt: number): void {
    for (let i = this.shockwaves.length - 1; i >= 0; i--) {
      const sw = this.shockwaves[i]
      const prev = sw.radius
      sw.radius += sw.speed * dt
      const scale = sw.radius / 104
      const fade = Math.max(0, 1 - sw.radius / sw.maxRadius)
      sw.sprite.setScale(scale, scale * 0.74).setAlpha(Math.min(0.92, fade * 1.45)).setRotation(sw.radius * 0.002)

      if (!sw.hitHero && this.dashTimer <= 0 && this.iFrameTimer <= 0) {
        const heroDist = Math.hypot((this.heroX - sw.x), (this.heroY - sw.y) / 0.74)
        if (isShockwaveHittingHero(heroDist, prev, sw.radius, 22)) {
          sw.hitHero = true
          this.damageHero(sw.dmg)
        }
      }
      if (sw.radius >= sw.maxRadius) {
        sw.sprite.destroy()
        this.shockwaves.splice(i, 1)
      }
    }
  }

  private clearEnemyProjectiles(): void {
    this.projectileSystem.clearEnemyProjectiles(true)
  }

  private emitHud(): void {
    const boss = this.enemies.find((e) => isBossKind(e.kind))
    const roomLabel = ALL_FLOOR_ROOMS[this.currentRoom - 1]?.label ?? ALL_FLOOR_ROOMS[0].label
    const queuedCount = this.pendingWaves.reduce((sum, w) => sum + w.spawns.length, 0)
    const activeHostiles = this.enemies.filter((e) => e.hp > 0 && e.kind !== 'stake' && e.kind !== 'cage' && e.kind !== 'brazierCore').length
    const bossMeta = boss ? this.enemyOwnerMap.get(boss.kind)?.getBossMeta?.(boss, this.host) ?? null : null
    const bossName = bossMeta?.name ?? null
    const bossInvulnerable = bossMeta?.invulnerable ?? false
    const bossStatus = bossMeta?.status ?? null
    const activeCoreMeta = this.act2Tracker.mutationCore ? MUTATION_CORE_META[this.act2Tracker.mutationCore] : null
    const activeEchoMeta = LEGACY_ECHO_META[this.act2Tracker.legacyEcho]
    const soulCdDenom = this.isAct2 ? this.act2Tracker.getCoreCdSec() : this.soulCdMax * this.soulCdMult
    this.bus.emit('hud', {
      act: this.isAct2 ? 2 : 1,
      floor: getFloorNumberForRoom(this.currentRoom),
      bossRage: Boolean(boss?.isRage),
      roomCleared: this.fogClearedForRoom,
      hp: Math.round(this.heroHp),
      maxHp: this.heroMaxHp,
      shield: this.heroShield,
      room: this.currentRoom,
      totalRooms: this.isAct2 ? TOTAL_ROOMS : ACT1_FINAL_ROOM,
      roomLabel,
      enemiesLeft: activeHostiles + this.pendingPortalCount + queuedCount,
      bossName,
      bossBanner: this.bossBanner,
      bossHp: boss ? Math.max(0, Math.round(boss.hp)) : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      bossGroggySec: boss && (boss.groggyTimer ?? 0) > 0 ? Number((boss.groggyTimer ?? 0).toFixed(1)) : 0,
      bossInvulnerable,
      bossStatus,
      soulCdPct: Math.max(0, Math.min(1, 1 - this.soulCd / Math.max(0.1, soulCdDenom))),
      dashCdPct: Math.max(0, Math.min(1, 1 - this.dashCd / (1.0 * this.dashCdMult + (this.isAct2 ? this.act2Tracker.getDashCdBonusSec() : 0)))),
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
      raidQte: this.activeQte
        ? {
            title: this.activeQte.title,
            keys: this.activeQte.keys,
            index: this.activeQte.index,
            timeLeft: Math.max(0, this.activeQte.timeLeft),
            maxTime: this.activeQte.maxTime,
            wrongFlash: this.activeQte.wrongFlashTimer > 0,
          }
        : null,
      raidParry: this.activeParry
        ? {
            title: this.activeParry.title,
            progress: Math.max(0, Math.min(1, 1 - this.activeParry.timeLeft / this.activeParry.maxTime)),
            inWindow: this.activeParry.timeLeft <= this.activeParry.windowSec && this.activeParry.timeLeft > 0,
            windowPct: Math.max(0, Math.min(1, this.activeParry.windowSec / this.activeParry.maxTime)),
          }
        : null,
      act2: this.isAct2
        ? {
            echoName: activeEchoMeta.name,
            echoHex: activeEchoMeta.hex,
            coreName: activeCoreMeta?.name ?? null,
            coreLevel: this.act2Tracker.coreLevel,
            coreHex: activeCoreMeta?.hex ?? '#38BDF8',
            parryCdPct: Math.max(0, Math.min(1, 1 - this.activeParryCooldown / ACT2_BASE_PARRY_CD)),
            parryReady: this.activeParryCooldown <= 0,
            parryCount: this.act2Tracker.parryCount,
            parryOverchargeSec:
              this.act2Tracker.baseParryOverchargeTimer > 0
                ? Number(this.act2Tracker.baseParryOverchargeTimer.toFixed(1))
                : 0,
            overclockStacks: this.act2Tracker.overclockStacks,
            anchorPlaced: Boolean(this.txAnchor),
            patches: this.act2Tracker.patches.map((id) => ({
              id,
              name: FORBIDDEN_PATCH_META[id].name,
              hex: FORBIDDEN_PATCH_META[id].hex,
            })),
          }
        : null,
    })
  }
}
