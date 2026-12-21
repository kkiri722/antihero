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
  ALL_FLOOR_ROOMS,
  ENEMY_SPAWN_SPECS,
  TOTAL_ROOMS,
  getFloorNumberForRoom,
  getRoomIndexInFloor,
  isBossKind,
  isBossRoomNumber,
  isFloorEntryRoom,
} from './enemyRegistry'
import type { GameEventBus } from './EventBus'
import { ARENA_TEXTURE_URLS, getArenaTextureKeyForRoom, getEvictableArenaTextures } from './arenaTextures'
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
import { playSound } from './sound'
import { SoulDriftTracker } from './SoulDriftTracker'
import {
  TUTORIAL_DONE_STORAGE_KEY,
  createInitialTutorialState,
  isTutorialComplete,
  markTutorialStep,
  shouldShowTutorial,
  type TutorialStepState,
} from './tutorialState'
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

const HERO_SCALE = 0.34
const SOUL_SCALE = 0.26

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
  private bossVignetteGfx!: Phaser.GameObjects.Graphics
  private bossVignetteDrawn = false
  private sysUltAuraDrawn = false
  private bossWipeDrawn = false
  private exitBeacon?: Phaser.GameObjects.Image
  private embers: EmberMote[] = []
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
  private tutorialState: TutorialStepState
  private tutorialMoveDist = 0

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
    let tutDone = false
    try {
      tutDone = typeof window !== 'undefined' && window.localStorage.getItem(TUTORIAL_DONE_STORAGE_KEY) === '1'
    } catch {
      tutDone = false
    }
    this.tutorialState = createInitialTutorialState(cfg.profile.mode === 'solo', tutDone)
  }

  preload(): void {
    const startTex = getArenaTextureKeyForRoom(this.cfg.startRoom ?? 1)
    const startUrl = ARENA_TEXTURE_URLS[startTex]
    if (startUrl) this.load.image(startTex, startUrl)
    this.load.spritesheet('hero-front', '/game/sprites/hero-walk-front.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-back', '/game/sprites/hero-walk-back.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.spritesheet('hero-action', '/game/sprites/hero-action.webp', { frameWidth: 256, frameHeight: 256 })
    this.load.image('soul', '/game/sprites/soul-companion.webp')
    this.load.image('proj-talisman', '/game/fx/talisman-proj.webp')
    this.load.image('turret-be', '/game/props/turret-be.webp')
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
    for (const f of this.floors) {
      f.init?.(this.host)
    }

    this.inputAdapter = new DesktopInputAdapter(this)
    this.qteKeyHandler = (ev: KeyboardEvent) => {
      if (ev.repeat || !this.activeQte || this.runEnded || this.roomPaused || this.floorIntroPaused) return
      let key: RaidKey | null = null
      if (ev.code === 'KeyW') key = 'W'
      else if (ev.code === 'KeyA') key = 'A'
      else if (ev.code === 'KeyS') key = 'S'
      else if (ev.code === 'KeyD') key = 'D'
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

    const cleanup = () => {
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
    this.loadRoom(initialRoom)
    this.emitHud()
  }

  jumpToRoom(roomNum: number): void {
    const target = Math.max(1, Math.min(TOTAL_ROOMS, Math.round(roomNum)))
    this.roomPaused = false
    this.isRoomTransitioning = false
    this.runEnded = false
    this.bossRewardClaimed = false
    this.loadRoom(target)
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

    this.roomPaused = false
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
    this.floorIntroPaused = false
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
      get floorIntroPaused() { return self.floorIntroPaused },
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
      restoreEnemyTint: (e) => self.restoreEnemyTint(e),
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
    for (const sp of this.sysOrbitSprites) sp.destroy()
    this.sysOrbitSprites = []
    this.sysUltTimer = 0
    this.sysUltOuter?.setVisible(false)
    this.sysUltInner?.setVisible(false)
    this.sysUltCore?.setVisible(false)
    this.bossWipe = null
    this.bossBarrierCooldown = 0
    this.floorIntroPaused = false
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
    this.activeFloor = this.floors[floorNum - 1] ?? this.floors[0]
    const theme = this.activeFloor.theme
    const layout = ALL_FLOOR_ROOMS[roomNum - 1] ?? ALL_FLOOR_ROOMS[0]
    const arenaTex = getArenaTextureKeyForRoom(roomNum)
    this.pendingArenaTex = arenaTex
    this.ensureArenaTexture(arenaTex, true)
    const nextTex = roomNum < TOTAL_ROOMS ? getArenaTextureKeyForRoom(roomNum + 1) : null
    if (nextTex && nextTex !== arenaTex) {
      this.ensureArenaTexture(nextTex, false)
    }
    for (const oldKey of getEvictableArenaTextures(Object.keys(ARENA_TEXTURE_URLS), floorNum, arenaTex, nextTex)) {
      if (this.textures.exists(oldKey) && !this.loadingArenaKeys.has(oldKey)) {
        this.textures.remove(oldKey)
      }
    }
    this.groundMistLayer.setTint(theme.groundMistTint)
    this.mistLayer.setTint(theme.mistTint)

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
    this.heroShield = (this.cfg.profile.mode !== 'solo' && this.subAxis === 'system' ? 1 : 0) + (this.hasOpenIssueShellTrait ? 1 : 0)

    const isBossRoom = isBossRoomNumber(roomNum)
    const targetZoom = isBossRoom ? 0.92 : 1.15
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
      .setTint(isMirror ? 0x2dd4bf : tex === 'pillar-f2' ? 0xe63946 : 0xf59e0b)
      .setScale(isBroken ? 0.01 : 0.72)
      .setAlpha(isBroken ? 0 : 0.18)
    const orbitAngle = orbiting ? Math.atan2((y - FLOOR4_CENTER.y) / 250, (x - FLOOR4_CENTER.x) / 370) : undefined
    this.pillars.push({
      sprite,
      shadow,
      glow,
      x,
      y: y + PILLAR_COLLIDER.yOffset,
      rx: PILLAR_COLLIDER.rx,
      ry: PILLAR_COLLIDER.ry,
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
    const baseScale = elite && spec.eliteScale !== undefined ? spec.eliteScale : spec.scale
    const karmaHpMult = this.cfg.karmaHardMode ? 1.3 : 1.0
    const karmaDmgMult = this.cfg.karmaHardMode ? 1.25 : 1.0
    const maxHp = Math.round((elite && spec.eliteMaxHp !== undefined ? spec.eliteMaxHp : spec.maxHp) * karmaHpMult)
    const radius = elite && spec.eliteRadius !== undefined ? spec.eliteRadius : spec.radius
    const speed = elite && spec.eliteSpeed !== undefined ? spec.eliteSpeed : spec.speed
    const rawDmg = elite && spec.eliteDmg !== undefined ? spec.eliteDmg : spec.dmg
    const dmg = rawDmg > 0 ? Math.round(rawDmg * karmaDmgMult) : 0
    const shadowScale = elite && spec.eliteShadowScale !== undefined ? spec.eliteShadowScale : spec.shadowScale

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
      .image(x, y - spec.eyeOffsetY, 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(spec.eyeColor)
      .setScale(spec.eyeScale)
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
    const activeBoss = this.enemies.find((e) => isBossKind(e.kind))
    if (activeBoss && activeBoss.hp <= activeBoss.maxHp * 0.5 && !this.runEnded) {
      this.bossVignetteGfx.clear()
      this.bossVignetteDrawn = true
      const vAlpha = 0.06 + Math.sin(nowSec * 4.5) * 0.04
      const vw = this.scale.width
      const vh = this.scale.height
      this.bossVignetteGfx.fillStyle(0xe63946, vAlpha)
      this.bossVignetteGfx.fillRect(0, 0, vw, 18)
      this.bossVignetteGfx.fillRect(0, vh - 18, vw, 18)
      this.bossVignetteGfx.fillRect(0, 18, 18, vh - 36)
      this.bossVignetteGfx.fillRect(vw - 18, 18, 18, vh - 36)
    } else if (this.bossVignetteDrawn) {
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

    // Just-F counter parry (separate from SPACE dash)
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
        const res = evaluateJustSpaceWindow(parry.timeLeft, parry.windowSec)
        parry.ringImg.destroy()
        parry.bossRingImg.destroy()
        this.activeParry = null
        if (res === 'perfect') {
          playSound('clear')
          playSound('gong')
          this.clearEnemyProjectiles()
          this.iFrameTimer = Math.max(this.iFrameTimer, 0.75)
          this.hitstopTimer = Math.max(this.hitstopTimer, 0.14)
          this.cameras.main.shake(220, 0.012)
          this.spawnLightFlash(this.heroX, this.heroY - 26, 0xfde047, 3.0, 320)
          this.spawnRing(parry.boss.x, parry.boss.y - 54, 0xfde047, 220)
          parry.onSuccess()
        } else {
          playSound('hit')
          this.cameras.main.shake(180, 0.01)
          parry.onFail()
        }
        this.emitHud()
      } else if (parry.timeLeft <= 0) {
        parry.ringImg.destroy()
        parry.bossRingImg.destroy()
        this.activeParry = null
        playSound('hit')
        this.cameras.main.shake(220, 0.012)
        parry.onFail()
        this.emitHud()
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
      this.completeTutorialStep('dashed')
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
            strongHoming: true,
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
      const spd = 305 * this.moveSpeedMult * slowFactor * (this.dustHasteTimer > 0 ? 1.18 : 1.0)
      this.heroX += inp.moveX * spd * dt
      this.heroY += inp.moveY * spd * dt
      if (this.currentRoom === 1 && !this.tutorialState.moved) {
        this.tutorialMoveDist += spd * dt
        if (this.tutorialMoveDist >= 48) {
          this.completeTutorialStep('moved')
        }
      }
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
      this.soulShadow.setPosition(this.soulX, this.soulIsolated ? this.soulCageY + 26 : this.heroY - 4)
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

    // Right-click / E Main Soul skill (blocked while soul is caged on Floor 5)
    if (inp.soulPressed && this.soulCd <= 0 && this.cfg.profile.mode !== 'solo') {
      if (this.soulIsolated) {
        this.evolvedNotice = '🔒 망령이 케이지에 격리됨! 자물쇠를 부숴 구출해!'
        this.evolvedTimer = 1.4
      } else {
        this.soulCd = this.soulCdMax * this.soulCdMult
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
    this.activeFloor.update?.(dt, nowSec, this.host)
    this.updateZones(dt)
    this.updateProjectiles(dt)
    this.updateBossWipe(dt)
    this.updateEnemies(dt)
    this.drawOffscreenIndicators()
    this.prevHeroX = this.heroX

    // Check room clear (only when no active enemies, portals, or queued waves remain)
    const activeHostiles = this.enemies.filter((e) => e.kind !== 'stake' && e.kind !== 'cage' && e.kind !== 'brazierCore')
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
      const isStageBossRoom = isBossRoomNumber(this.currentRoom)
      if (!isStageBossRoom) {
        this.roomPaused = true
        const baseHeal = this.currentRoom === 16 ? 25 : 10
        const heal = Math.min(baseHeal, this.heroMaxHp - this.heroHp)
        this.heroHp += heal
        this.evolvedNotice = heal > 0 ? `구역 돌파! 다음 방으로 이동 (HP +${Math.round(heal)})` : '구역 돌파! 다음 방으로 이동...'
        this.evolvedTimer = 1.4
        this.emitHud()
        this.roomAdvanceTimer = this.time.delayedCall(620, () => {
          this.roomAdvanceTimer = null
          if (!this.runEnded) {
            this.transitionToRoom(this.currentRoom + 1)
          }
        })
      } else if (this.currentRoom >= TOTAL_ROOMS) {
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
      } else if (this.cfg.profile.mode === 'solo') {
        this.roomPaused = true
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
    this.completeTutorialStep('fired')
    playSound('throw')
    const isSolo = this.cfg.profile.mode === 'solo'
    const effSub = isSolo ? 'frontend' : this.subAxis
    const levels = this.getAxisLevels()
    const mainLv = isSolo ? 1 : levels[this.mainAxis]
    const hasFeBoost = !isSolo && (effSub === 'frontend' || (this.mainAxis !== 'frontend' && levels.frontend >= 1))
    const hasBePierce = !isSolo && (effSub === 'backend' || (this.mainAxis !== 'backend' && levels.backend >= 1))
    const hasDataHoming = !isSolo && this.hasLightHoming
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
            strongHoming: true,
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
        const dmg = Math.round(24 * 0.72 * this.dmgMult)
        for (const offset of [-0.14, 0.14]) {
          const ang = baseAng + offset
          this.spawnPlayerProj(ox, oy, Math.cos(ang) * spd, Math.sin(ang) * spd, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: hasDataHoming,
            heavy: false,
            subAxis: 'data',
            scale: 0.41,
            radius: 14,
            tint: 0x4ade80,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        this.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round(24 * this.dmgMult),
          pierceLeft: hasBePierce ? 1 : 0,
          homing: hasDataHoming,
          heavy: false,
          subAxis: 'data',
          scale: 0.44,
          radius: 15,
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
        scale: isLv3 ? 0.64 : mainLv >= 2 ? 0.54 : 0.48,
        tint: 0xf87171,
        clearsEnemyOrbs: isLv3,
        pullRadius,
        isPrimary: true,
      })
      // System Main Lv.2+: every 2nd shot launches a travelling forward crimson shockwave slash
      if (mainLv >= 2 && this.shotCount % 2 === 0) {
        this.spawnPlayerProj(ox + aimX * 18, oy + aimY * 18, aimX * 740, aimY * 740, {
          dmg: Math.round(34 * this.dmgMult),
          pierceLeft: 4,
          homing: false,
          heavy: true,
          subAxis: 'system',
          scale: 0.72,
          tint: 0xff5a5f,
          clearsEnemyOrbs: true,
          life: 0.36,
          radius: 34,
          isFirewallWave: true,
        })
        const arcGfx = this.add.graphics().setDepth(34)
        arcGfx.lineStyle(9, 0xf87171, 0.9)
        arcGfx.beginPath()
        arcGfx.arc(0, 0, 56, baseAng - 0.85, baseAng + 0.85)
        arcGfx.strokePath()
        arcGfx.setPosition(this.heroX + aimX * 22, this.heroY - 28 + aimY * 22)
        this.tweens.add({
          targets: arcGfx,
          x: arcGfx.x + aimX * 165,
          y: arcGfx.y + aimY * 165,
          scaleX: 1.5,
          scaleY: 1.5,
          alpha: 0,
          duration: 240,
          onComplete: () => arcGfx.destroy(),
        })
      }
    }
  }

  private castMainSoulSkill(aimX: number, aimY: number): void {
    this.completeTutorialStep('skilled')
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
        old.ring?.destroy()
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
        .setTint(0x166534)
        .setAlpha(0.78)
      const vortex = this.add
        .image(gx, gy, 'fx-vortex-soft')
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(w * 1.05, h * 1.05)
        .setTint(0x4ade80)
        .setAlpha(0.62)
      this.zones.push({
        g,
        decal,
        vortex,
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
      // System Main: 방화벽 파쇄파 — active directional piercing siege wave(s) + close-range defense burst
      const baseAng = Math.atan2(aimY, aimX)
      const clearRadius = mainLv >= 3 ? 190 : mainLv >= 2 ? 165 : 150
      this.cameras.main.shake(95, 0.005)
      this.spawnRing(this.heroX, this.heroY - 28, color, clearRadius * 0.95)
      this.spawnLightFlash(this.heroX + aimX * 26, this.heroY - 28 + aimY * 26, color, 1.9, 170)

      // Kinetic forward crescent muzzle slash
      const slash = this.add.graphics().setDepth(34)
      slash.lineStyle(mainLv >= 3 ? 18 : 14, color, 0.94)
      slash.beginPath()
      slash.arc(0, 0, mainLv >= 3 ? 82 : 68, baseAng - 1.0, baseAng + 1.0)
      slash.strokePath()
      slash.lineStyle(5, 0xffd166, 0.8)
      slash.beginPath()
      slash.arc(0, 0, mainLv >= 3 ? 72 : 58, baseAng - 0.82, baseAng + 0.82)
      slash.strokePath()
      slash.setPosition(this.heroX + aimX * 24, this.heroY - 28 + aimY * 24)
      this.tweens.add({
        targets: slash,
        x: slash.x + aimX * 195,
        y: slash.y + aimY * 195,
        scaleX: 1.75,
        scaleY: 1.75,
        alpha: 0,
        duration: 280,
        onComplete: () => slash.destroy(),
      })

      // Fire piercing Firewall Surge wave(s) along aim direction (always rewarding with 0 enemy orbs!)
      const waveOffsets = mainLv >= 3 ? [-0.22, 0, 0.22] : mainLv >= 2 ? [-0.14, 0.14] : [0]
      const waveDmg = Math.round((mainLv >= 3 ? 96 : mainLv >= 2 ? 92 : 98) * this.dmgMult)
      const waveScale = mainLv >= 3 ? 0.9 : mainLv >= 2 ? 0.86 : 0.82
      for (const off of waveOffsets) {
        const ang = baseAng + off
        this.spawnPlayerProj(
          this.heroX + Math.cos(ang) * 26,
          this.heroY - 28 + Math.sin(ang) * 26,
          Math.cos(ang) * 680,
          Math.sin(ang) * 680,
          {
            dmg: waveDmg,
            pierceLeft: 6,
            homing: false,
            heavy: true,
            subAxis: 'system',
            scale: waveScale,
            tint: 0xf87171,
            clearsEnemyOrbs: true,
            reflectsEnemyOrbs: mainLv >= 2,
            isFirewallWave: true,
            radius: 44,
            life: 0.72,
          }
        )
      }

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
          // System Main Lv.2+: Reverse proxy reflect cleared enemy orbs as oversized 2.2x homing bolts
          if (mainLv >= 2) {
            const target = this.findNearestEnemy(orbX, orbY, 600)
            const refAng = target
              ? Math.atan2(target.y - 24 - orbY, target.x - orbX)
              : Math.atan2(-orbVy, -orbVx)
            this.spawnPlayerProj(orbX, orbY, Math.cos(refAng) * 800, Math.sin(refAng) * 800, {
              dmg: Math.max(Math.round(38 * this.dmgMult), Math.round(orbDmg * 2.2)),
              pierceLeft: 1,
              homing: true,
              strongHoming: true,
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
        if (hitCount > 0 || cleared > 0 || this.enemies.length > 0) this.heroShield = Math.min(3, this.heroShield + 1)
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
      // 커널 강제종료: 360px Kernel Nova + 3.5s rotating hex fortress + +2 shield + 0.45s radial barrage
      this.heroShield = Math.min(4, this.heroShield + 2)
      this.sysUltTimer = 3.5
      this.sysUltPulseTick = 0.05
      this.iFrameTimer = Math.max(this.iFrameTimer, 3.5)
      this.cameras.main.shake(240, 0.012)
      this.spawnRing(this.heroX, this.heroY - 26, 0xf87171, 360)
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (!p.fromEnemy) continue
        const ox = p.x
        const oy = p.y
        const odmg = p.dmg
        this.removeProjAt(i)
        if (Math.hypot(ox - this.heroX, oy - (this.heroY - 26)) <= 380) {
          const target = this.findNearestEnemy(ox, oy, 640)
          const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(oy - this.heroY, ox - this.heroX)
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
        }
      }
      for (const e of [...this.enemies]) {
        const d = Math.hypot(e.x - this.heroX, e.y - this.heroY)
        if (d <= 360) {
          const safeD = d || 1
          this.damageEnemy(e, Math.round(210 * this.dmgMult), ((e.x - this.heroX) / safeD) * 260, ((e.y - this.heroY) / safeD) * 260)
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
            dmg: Math.round(34 * this.dmgMult),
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
        .setTint(0x166534)
        .setAlpha(0.84)
      const vortex = this.add
        .image(gx, gy, 'fx-vortex-soft')
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(490, 355)
        .setTint(0x4ade80)
        .setAlpha(0.74)
      this.zones.push({
        g,
        decal,
        vortex,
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
      strongHoming?: boolean
      heavy: boolean
      subAxis: SoulAxis
      scale: number
      tint?: number
      bounceLeft?: number
      isMainVolley?: boolean
      isReflected?: boolean
      clearsEnemyOrbs?: boolean
      reflectsEnemyOrbs?: boolean
      isFirewallWave?: boolean
      radius?: number
      life?: number
      pullRadius?: number
      isPrimary?: boolean
    }
  ): void {
    const sprite = this.add.image(x, y, 'proj-talisman').setScale(opts.scale).setDepth(30).setRotation(Math.atan2(vy, vx))
    if (opts.tint) sprite.setTint(opts.tint)
    const glow = this.add.image(x, y, 'fx-glow').setDepth(29).setBlendMode(Phaser.BlendModes.ADD).setTint(opts.tint ?? 0xffd166).setScale(opts.scale * (opts.isFirewallWave ? 1.25 : 0.9)).setAlpha(opts.isFirewallWave ? 0.45 : 0.32)
    this.projectiles.push({
      sprite,
      glow,
      x,
      y,
      vx,
      vy,
      radius: opts.radius ?? (opts.heavy ? 18 : 12),
      dmg: opts.dmg,
      life: opts.life ?? 2.1,
      pierceLeft: opts.pierceLeft,
      hitIds: new Set(),
      homing: opts.homing,
      strongHoming: opts.strongHoming ?? false,
      heavy: opts.heavy,
      subAxis: opts.subAxis,
      fromEnemy: false,
      bounceLeft: opts.bounceLeft ?? 0,
      isMainVolley: opts.isMainVolley ?? false,
      isReflected: opts.isReflected ?? false,
      clearsEnemyOrbs: opts.clearsEnemyOrbs ?? false,
      reflectsEnemyOrbs: opts.reflectsEnemyOrbs ?? false,
      isFirewallWave: opts.isFirewallWave ?? false,
      waveTrailTick: 0,
      pullRadius: opts.pullRadius ?? 0,
      isPrimary: opts.isPrimary ?? false,
      mirrorBouncesLeft: this.currentRoom >= 10 ? 2 : 0,
    })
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
    const sprite = this.add
      .image(x, y, 'fx-enemy-orb')
      .setScale(scale)
      .setDepth(this.activeFloor.floor === 5 ? 43 : 31)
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
      mirrorBouncesLeft,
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

  private updateProjectiles(dt: number): void {
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      const p = this.projectiles[i]
      p.life -= dt
      if (p.homing && !p.fromEnemy && this.enemies.length > 0) {
        const maxDist = p.strongHoming ? 360 : 220
        const turnRate = p.strongHoming ? 4.8 : 2.2
        const target = this.findNearestEnemy(p.x, p.y, maxDist)
        if (target) {
          const curAng = Math.atan2(p.vy, p.vx)
          const wantAng = Math.atan2(target.y - 24 - p.y, target.x - p.x)
          const spd = Math.hypot(p.vx, p.vy)
          const diff = Phaser.Math.Angle.Wrap(wantAng - curAng)
          if (p.strongHoming || Math.abs(diff) <= 0.88) {
            const nextAng = curAng + Phaser.Math.Clamp(diff, -dt * turnRate, dt * turnRate)
            p.vx = Math.cos(nextAng) * spd
            p.vy = Math.sin(nextAng) * spd
            p.sprite.setRotation(nextAng)
          }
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
      if (this.activeFloor.onProjectileStep) {
        const stepRes = this.activeFloor.onProjectileStep(p, this.host)
        if (stepRes === 'destroyed') {
          this.removeProjAt(i)
          continue
        }
        if (stepRes === 'reflected') continue
      }

      const hitPillar = this.pillars.find(
        (pil) => pil.blocksProjectiles && Math.abs(p.x - pil.x) < pil.rx && Math.abs(p.y - pil.y) < pil.ry + 20
      )
      if (hitPillar) {
        if (this.activeFloor.onPillarHit?.(p, hitPillar, this.host)) continue
        this.removeProjAt(i)
        continue
      }

      if (p.fromEnemy) {
        if (Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26)) <= p.radius + 15) {
          this.damageHero(p.dmg)
          this.removeProjAt(i)
        }
      } else {
        // System Firewall wave trailing crimson pulse & orb clearing / reflection
        if (p.isFirewallWave) {
          p.waveTrailTick = (p.waveTrailTick ?? 0) - dt
          if (p.waveTrailTick <= 0) {
            p.waveTrailTick = 0.075
            this.spawnRing(p.x, p.y, 0xf87171, 48)
          }
        }
        if (p.clearsEnemyOrbs) {
          for (let oi = this.projectiles.length - 1; oi >= 0; oi--) {
            if (oi === i) continue
            const orb = this.projectiles[oi]
            if (orb.fromEnemy && Math.hypot(orb.x - p.x, orb.y - p.y) <= p.radius + orb.radius + 10) {
              const ox = orb.x
              const oy = orb.y
              const ovx = orb.vx
              const ovy = orb.vy
              const odmg = orb.dmg
              this.spawnRing(ox, oy, 0xf87171, 26)
              this.removeProjAt(oi)
              if (oi < i) i -= 1
              if (p.reflectsEnemyOrbs) {
                const target = this.findNearestEnemy(ox, oy, 600)
                const refAng = target
                  ? Math.atan2(target.y - 24 - oy, target.x - ox)
                  : Math.atan2(-ovy, -ovx)
                this.spawnPlayerProj(ox, oy, Math.cos(refAng) * 800, Math.sin(refAng) * 800, {
                  dmg: Math.max(Math.round(38 * this.dmgMult), Math.round(odmg * 2.2)),
                  pierceLeft: 1,
                  homing: true,
                  strongHoming: true,
                  heavy: true,
                  subAxis: 'system',
                  scale: 0.52,
                  tint: 0xf87171,
                  isReflected: true,
                })
              }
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
            this.damageEnemy(e, finalDmg, (p.vx / spd) * kn, (p.vy / spd) * kn, isCrit, false, false, -p.vx / spd, -p.vy / spd)
            // Duo FE+DATA: pull nearby enemies slightly toward the impact point
            if (p.pullRadius && p.pullRadius > 0) {
              this.spawnRing(e.x, ey, 0x34d399, 68)
              for (const o of this.enemies) {
                if (o.id === e.id || isBossKind(o.kind)) continue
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
            if (isCrit && this.cfg.profile.mode !== 'solo' && this.mainAxis !== 'frontend' && levels.frontend >= 3 && !isBossKind(e.kind)) {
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
              const stackAdd = p.isPrimary && this.mainAxis === 'data' ? 2 : 1
              e.burnTimer = 3.0
              e.burnStacks = Math.min(4, e.burnStacks + stackAdd)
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
    const maxTimer = kind === 'f2_404_pulse' ? 2.3 : kind === 'f4_mirror_flash' ? 2.6 : 2.5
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
          ? '⚠️ 천면 섬광 파동! 공전하는 거울 기둥 뒤로 숨어라!'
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
      const bob = spec.isFloating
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
      e.shadow.setPosition(e.x, spec.isFloating ? e.y + 26 : e.y - 2)

      // Eerie eyes glow stronger through unexplored smog
      const eyeY = e.y + bob - spec.eyeOffsetY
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
    const owner = this.enemyOwnerMap.get(e.kind)
    if (owner?.onEnemyDamage) {
      const dmgRes = owner.onEnemyDamage(e, dmg, isDot, isShared, hitFromX, hitFromY, this.host)
      if (dmgRes.blocked) return
      dmg = dmgRes.dmg
    }
    if ((e.groggyTimer ?? 0) > 0) {
      dmg = Math.round(dmg * 1.35)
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
    this.awakening = Math.min(100, this.awakening + (isBoss ? 1.8 : 2.6))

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
    this.spawnDamageText(e.x + (Math.random() * 18 - 9), e.y - (isBoss ? 128 : 50), dmg, isCrit)

    if (e.hp <= 0) {
      this.kills += 1
      playSound('kill')
      if (this.hasHighStarOrbTrait && (e.elite || isBoss)) {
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
      this.spawnRing(e.x, e.y - 24, isBoss ? 0xf5c542 : 0xe63946, isBoss ? 195 : 58)
      if (e.elite || isBoss) {
        this.spawnLightFlash(e.x, e.y - 24, isBoss ? 0xf5c542 : 0xe63946, isBoss ? 3.2 : 1.7, isBoss ? 360 : 180)
      }
      owner?.onEnemyDeath?.(e, this.host)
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

  private ensureArenaTexture(texKey: string, applyWhenReady: boolean): void {
    if (this.textures.exists(texKey)) {
      if (applyWhenReady) {
        this.arenaBg.setTexture(texKey).setDisplaySize(WORLD_W, WORLD_H)
      }
      return
    }
    const url = ARENA_TEXTURE_URLS[texKey]
    if (!url || this.loadingArenaKeys.has(texKey)) return
    this.loadingArenaKeys.add(texKey)
    this.load.once(`filecomplete-image-${texKey}`, () => {
      this.loadingArenaKeys.delete(texKey)
      if (this.arenaBg?.active && this.pendingArenaTex === texKey) {
        this.arenaBg.setTexture(texKey).setDisplaySize(WORLD_W, WORLD_H)
      }
    })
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

  public dismissTutorial(): void {
    if (this.tutorialState.dismissed) return
    this.tutorialState = { ...this.tutorialState, dismissed: true }
    try {
      window.localStorage.setItem(TUTORIAL_DONE_STORAGE_KEY, '1')
    } catch {
      // Ignore storage restrictions
    }
    this.emitHud()
  }

  private completeTutorialStep(step: 'moved' | 'fired' | 'skilled' | 'dashed'): void {
    if (this.currentRoom !== 1 || this.tutorialState.dismissed) return
    const res = markTutorialStep(this.tutorialState, step, this.roomElapsed)
    if (res.state === this.tutorialState) return
    this.tutorialState = res.state
    if (res.justCompleted) {
      try {
        window.localStorage.setItem(TUTORIAL_DONE_STORAGE_KEY, '1')
      } catch {
        // Ignore storage restrictions
      }
    }
    this.emitHud()
  }

  private spawnRing(x: number, y: number, tint: number, radius: number): void {
    const startScale = Math.max(0.14, (radius * 0.28) / 110)
    const endScale = Math.max(0.32, (radius * 1.06) / 110)
    let ring = this.ringPool.find((r) => !r.visible)
    if (!ring) {
      if (this.ringPool.length < 40) {
        ring = this.add.image(x, y, 'fx-ring-brush').setDepth(33).setBlendMode(Phaser.BlendModes.ADD)
        this.ringPool.push(ring)
      } else {
        ring = this.ringPool[this.ringCursor % this.ringPool.length]
        this.ringCursor += 1
      }
    }
    this.tweens.killTweensOf(ring)
    const rot = Math.random() * Math.PI * 2
    ring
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
    const verdict = {
      ...this.tracker.buildVerdict({
        cleared,
        reachedRoom: this.currentRoom,
        totalRooms: TOTAL_ROOMS,
        durationSec: (this.time.now - this.runStartMs) / 1000,
        kills: this.kills,
        initialMain: this.initialMain,
      }),
      karmaHardMode: Boolean(this.cfg.karmaHardMode),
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
      .setDepth(35)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x38bdf8)
      .setAlpha(0.75)
    const bossRingImg = this.add
      .image(opts.boss.x, opts.boss.y - 54, 'fx-ring-brush')
      .setDepth(35)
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
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].fromEnemy) {
        const p = this.projectiles[i]
        this.spawnRing(p.x, p.y, 0xfde047, 22)
        this.removeProjAt(i)
      }
    }
  }

  private emitHud(): void {
    const boss = this.enemies.find((e) => isBossKind(e.kind))
    const roomLabel = ALL_FLOOR_ROOMS[this.currentRoom - 1]?.label ?? ALL_FLOOR_ROOMS[0].label
    const queuedCount = this.pendingWaves.reduce((sum, w) => sum + w.spawns.length, 0)
    const activeHostiles = this.enemies.filter((e) => e.kind !== 'stake' && e.kind !== 'cage' && e.kind !== 'brazierCore').length
    const bossMeta = boss ? this.enemyOwnerMap.get(boss.kind)?.getBossMeta?.(boss, this.host) ?? null : null
    const bossName = bossMeta?.name ?? null
    const bossInvulnerable = bossMeta?.invulnerable ?? false
    const bossStatus = bossMeta?.status ?? null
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
      bossInvulnerable,
      bossStatus,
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
          }
        : null,
      tutorial: shouldShowTutorial(this.tutorialState, this.currentRoom, this.roomElapsed)
        ? {
            moved: this.tutorialState.moved,
            fired: this.tutorialState.fired,
            skilled: this.tutorialState.skilled,
            dashed: this.tutorialState.dashed,
            isSolo: this.tutorialState.isSolo,
            complete: isTutorialComplete(this.tutorialState),
          }
        : null,
    })
  }
}
