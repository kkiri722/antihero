import Phaser from 'phaser'
import { ENEMY_ROLES, computeTodoStep, stepBatAI, type BatPhase } from './enemyBehavior'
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
import { DesktopInputAdapter } from './InputAdapter'
import { playSound } from './sound'
import { SoulDriftTracker } from './SoulDriftTracker'
import {
  AXIS_META,
  type BrandChoice,
  type RunConfig,
  type SoulAxis,
} from './types'

const TOTAL_ROOMS = FLOOR1_ROOMS.length

const FOG_W = 1024
const FOG_H = 576
const FOG_COLS = 32
const FOG_ROWS = 18

const HERO_SCALE = 0.34
const SOUL_SCALE = 0.26

interface EnemyEntity {
  id: number
  kind: 'todo' | 'bat' | 'boss'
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
  bobOffset: number
  batPhase: BatPhase
  orbitDir: 1 | -1
  lungeDirX: number
  lungeDirY: number
  baseScale: number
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
}

interface PillarEntity {
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  x: number
  y: number
  rx: number
  ry: number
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
}

interface TurretEntity {
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  life: number
  fireCd: number
}

interface PendingWave {
  triggerEnemies: number
  triggerTime: number
  spawns: readonly WaveSpawnSpec[]
}

export class HellArenaScene extends Phaser.Scene {
  private readonly cfg: RunConfig
  private readonly bus: GameEventBus
  private readonly tracker: SoulDriftTracker
  private readonly initialMain: SoulAxis

  private inputAdapter!: DesktopInputAdapter
  private hero!: Phaser.GameObjects.Sprite
  private heroShadow!: Phaser.GameObjects.Image
  private heroEyeGlow!: Phaser.GameObjects.Image
  private soulSprite?: Phaser.GameObjects.Image
  private soulShadow?: Phaser.GameObjects.Image
  private soulGlow?: Phaser.GameObjects.Image

  private mistLayer!: Phaser.GameObjects.TileSprite
  private fogRT!: Phaser.GameObjects.RenderTexture
  private fogBrush!: Phaser.GameObjects.Image
  private fogStamp!: Phaser.GameObjects.Image
  private offscreenGfx!: Phaser.GameObjects.Graphics
  private telegraphGfx!: Phaser.GameObjects.Graphics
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
  private portalGraphics: Phaser.GameObjects.Graphics[] = []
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

  constructor(cfg: RunConfig, bus: GameEventBus) {
    super('HellArenaScene')
    this.cfg = cfg
    this.bus = bus
    this.mainAxis = cfg.mainAxis
    this.subAxis = cfg.subAxis
    this.initialMain = cfg.mainAxis
    this.tracker = new SoulDriftTracker(cfg.profile.axes)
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
  }

  create(): void {
    this.createProceduralTextures()
    this.initStatsFromProfile()

    this.cameras.main.setBounds(0, 0, WORLD_W, WORLD_H)
    this.cameras.main.setZoom(1.15)

    this.add.image(WORLD_W / 2, WORLD_H / 2, 'arena-f1').setDisplaySize(WORLD_W, WORLD_H).setDepth(0)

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

    // Drifting ambient mist + exploration Fog-of-War RenderTexture
    this.mistLayer = this.add
      .tileSprite(WORLD_W / 2, WORLD_H / 2, WORLD_W, WORLD_H, 'tex-fog-wisps')
      .setDepth(41)
      .setAlpha(0.18)
      .setTint(0x88a2c8)

    this.fogRT = this.add.renderTexture(0, 0, FOG_W, FOG_H).setOrigin(0, 0).setScale(2).setDepth(42)
    this.fogBrush = this.make.image({ key: 'fx-fog-brush', add: false }).setOrigin(0.5)
    this.fogStamp = this.make.image({ key: 'tex-fog-wisps', add: false }).setOrigin(0, 0).setAlpha(0.16)
    this.telegraphGfx = this.add.graphics().setDepth(32)
    this.offscreenGfx = this.add.graphics().setDepth(46)

    this.inputAdapter = new DesktopInputAdapter(this)
    const cleanup = () => {
      this.clearEntities()
      this.inputAdapter?.destroy()
      this.fogBrush?.destroy()
      this.fogStamp?.destroy()
    }
    this.events.once('shutdown', cleanup)
    this.events.once('destroy', cleanup)

    this.runStartMs = this.time.now
    this.loadRoom(1)
    this.emitHud()
  }

  applyBrandChoice(choice: BrandChoice): void {
    const res = this.tracker.applyBrand(choice, this.mainAxis)
    if (choice.statKey === 'fire_rate') this.fireRateMult += choice.value
    if (choice.statKey === 'damage') this.dmgMult += choice.value
    if (choice.statKey === 'dash_cd') {
      this.dashCdMult = Math.max(0.45, this.dashCdMult - choice.value)
      this.moveSpeedMult += 0.08
    }
    if (choice.statKey === 'soul_cd') this.soulCdMult = Math.max(0.45, this.soulCdMult - choice.value)
    if (choice.statKey === 'move_speed') {
      this.moveSpeedMult += choice.value
      this.dashCdMult = Math.max(0.45, this.dashCdMult - 0.12)
    }
    if (choice.statKey === 'heal') {
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + choice.value)
      if (choice.axis === 'backend') this.dmgMult += 0.1
      if (choice.axis === 'data') this.critBonus += 0.06
    }
    if (choice.statKey === 'shield') {
      this.heroShield += choice.value
      this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 20)
    }
    if (choice.statKey === 'crit') this.critBonus += choice.value

    if (res.evolved && this.cfg.profile.mode !== 'solo') {
      this.mainAxis = res.nextMain
      this.updateSoulTint()
      this.evolvedNotice = `주혼 진화 → ${AXIS_META[this.mainAxis].label} (${AXIS_META[this.mainAxis].mainSkill})`
      this.evolvedTimer = 3.2
      this.spawnRing(this.heroX, this.heroY - 26, AXIS_META[this.mainAxis].tint, 130)
    }

    this.roomPaused = false
    if (this.currentRoom < TOTAL_ROOMS) {
      this.loadRoom(this.currentRoom + 1)
    }
    this.emitHud()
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
    for (const tm of this.portalTimers) tm.remove(false)
    this.portalTimers = []
    for (const pg of this.portalGraphics) pg.destroy()
    this.portalGraphics = []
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
    this.telegraphGfx?.clear()
    this.offscreenGfx?.clear()
  }

  private resetFogForRoom(roomNum: number): void {
    this.explored.fill(0)
    this.fogClearedForRoom = false
    this.lastRevealX = -9999
    this.lastRevealY = -9999

    this.tweens.killTweensOf(this.fogRT)
    this.fogRT.setAlpha(1)
    this.fogRT.clear()
    this.fogRT.fill(0x060911, 0.86)

    // Stamp subtle cloud grain across the unexplored fog layer (4x2 covering 1024x576)
    this.fogStamp.setDisplaySize(256, 288)
    for (let gy = 0; gy < 2; gy++) {
      for (let gx = 0; gx < 4; gx++) {
        this.fogRT.draw(this.fogStamp, gx * 256, gy * 288)
      }
    }

    this.revealFogAt(this.heroX, this.heroY - 20, 1.0)
    if (roomNum === 3) {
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
    this.heroX = HERO_SPAWN.x
    this.heroY = HERO_SPAWN.y
    this.soulX = this.heroX - 36
    this.soulY = this.heroY - 50
    this.camFocusX = this.heroX
    this.camFocusY = this.heroY - 110
    this.roomBurstTimer = this.hasNoLicenseBurstTrait ? 4.0 : 0
    this.heroShield = (this.cfg.profile.mode !== 'solo' && this.subAxis === 'system' ? 1 : 0) + (this.hasOpenIssueShellTrait ? 1 : 0)

    const targetZoom = roomNum === 3 ? 0.92 : 1.15
    this.tweens.add({
      targets: this.cameras.main,
      zoom: targetZoom,
      duration: roomNum === 3 ? 850 : 500,
      ease: 'Cubic.easeOut',
    })
    this.cameras.main.centerOn(this.camFocusX, this.camFocusY)

    this.resetFogForRoom(roomNum)

    const layout = FLOOR1_ROOMS[roomNum - 1] ?? FLOOR1_ROOMS[0]
    for (const p of layout.pillars) {
      this.spawnPillar(p.x, p.y)
    }
    for (const z of layout.slowZones) {
      this.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    for (const sp of layout.initialSpawns) {
      this.spawnEnemy(sp.kind, sp.x, sp.y, sp.elite)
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
      this.bossBannerTimer = 1.35
      playSound('gong')
    }

    this.spawnRing(this.heroX, this.heroY - 26, 0xf5c542, 90)
  }

  private spawnPortalEnemy(kind: 'todo' | 'bat', x: number, y: number, elite: boolean): void {
    this.pendingPortalCount += 1
    const color = elite ? 0xf5c542 : 0xe63946
    const ring = this.add.graphics().setDepth(43)
    ring.fillStyle(color, 0.22)
    ring.fillCircle(x, y - 12, 24)
    ring.lineStyle(3, color, 0.9)
    ring.strokeCircle(x, y - 12, 26)
    this.portalGraphics.push(ring)

    this.tweens.add({
      targets: ring,
      alpha: 0.4,
      scaleX: 1.25,
      scaleY: 1.25,
      yoyo: true,
      repeat: 2,
      duration: 160,
    })

    const timer = this.time.delayedCall(650, () => {
      const tIdx = this.portalTimers.indexOf(timer)
      if (tIdx !== -1) this.portalTimers.splice(tIdx, 1)
      const gIdx = this.portalGraphics.indexOf(ring)
      if (gIdx !== -1) this.portalGraphics.splice(gIdx, 1)
      ring.destroy()
      this.pendingPortalCount = Math.max(0, this.pendingPortalCount - 1)
      if (!this.runEnded && !this.roomPaused) {
        this.spawnRing(x, y - 12, color, 68)
        this.spawnEnemy(kind, x, y, elite)
      }
    })
    this.portalTimers.push(timer)
  }

  private spawnPillar(x: number, y: number): void {
    const shadow = this.add.image(x, y - 4, 'fx-shadow').setDepth(10).setScale(1.38, 0.78).setAlpha(0.6)
    const sprite = this.add.image(x, y, 'pillar-f1').setOrigin(0.5, 0.93).setScale(0.56).setDepth(20 + y * 0.01)
    this.pillars.push({
      sprite,
      shadow,
      x,
      y: y + PILLAR_COLLIDER.yOffset,
      rx: PILLAR_COLLIDER.rx,
      ry: PILLAR_COLLIDER.ry,
    })
  }

  private spawnSlowZone(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics().setDepth(9)
    g.lineStyle(2, 0x9fa38b, 0.35)
    g.strokeEllipse(x, y, w, h)
    const decal = this.add
      .image(x, y, 'tex-decal-leak')
      .setDepth(8)
      .setDisplaySize(w * 1.15, h * 1.25)
      .setTint(0x6c755e)
      .setAlpha(0.8)
    const label = this.add.text(x, y, '//TODO', {
      fontFamily: 'JetBrains Mono, monospace',
      fontSize: '13px',
      color: '#cfd2be',
    }).setOrigin(0.5).setDepth(10).setAlpha(0.58)
    this.zones.push({ g, decal, label, x, y, w, h, kind: 'slow', life: 999, maxLife: 999 })
  }

  private spawnEnemy(kind: 'todo' | 'bat' | 'boss', x: number, y: number, elite: boolean): void {
    const id = this.nextEnemyId++
    const tex = kind === 'boss' ? 'boss-f1' : kind === 'bat' ? 'mob-bat' : 'mob-todo'
    const baseScale = kind === 'boss' ? 0.62 : kind === 'bat' ? 0.29 : elite ? 0.38 : 0.30
    const originY = kind === 'bat' ? 0.5 : 0.94
    const maxHp =
      kind === 'boss'
        ? 1450
        : kind === 'bat'
          ? ENEMY_ROLES.bat.maxHp
          : elite
            ? ENEMY_ROLES.todo.eliteMaxHp
            : ENEMY_ROLES.todo.maxHp
    const shadowScale = kind === 'boss' ? 2.0 : kind === 'bat' ? 0.52 : elite ? 0.8 : 0.64
    const shadow = this.add.image(x, y, 'fx-shadow').setDepth(10).setScale(shadowScale, shadowScale * 0.52).setAlpha(kind === 'bat' ? 0.3 : 0.52)
    const sprite = this.add.image(x, y, tex).setOrigin(0.5, originY).setScale(baseScale).setDepth(20 + y * 0.01)
    if (elite && kind === 'todo') sprite.setTint(0xf5c542)

    const eyeColor = kind === 'todo' ? 0xffac1c : 0xe63946
    const eyeGlow = this.add
      .image(x, y - (kind === 'boss' ? 88 : kind === 'bat' ? 4 : 32), 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(eyeColor)
      .setScale(kind === 'boss' ? 0.95 : 0.42)
      .setAlpha(0.6)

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
      radius:
        kind === 'boss'
          ? 60
          : kind === 'bat'
            ? ENEMY_ROLES.bat.radius
            : elite
              ? ENEMY_ROLES.todo.eliteRadius
              : ENEMY_ROLES.todo.radius,
      hp: maxHp,
      maxHp,
      speed:
        kind === 'boss'
          ? 105
          : kind === 'bat'
            ? ENEMY_ROLES.bat.speed
            : elite
              ? ENEMY_ROLES.todo.eliteSpeed
              : ENEMY_ROLES.todo.speed,
      dmg:
        kind === 'boss'
          ? 16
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
      attackTimer: kind === 'boss' ? 1.85 : kind === 'bat' ? 0.75 + Math.random() * 0.75 : 99,
      patternStep: 0,
      phaseSummoned: false,
      bobOffset: Math.random() * Math.PI * 2,
      batPhase: 'orbit',
      orbitDir: id % 2 === 0 ? 1 : -1,
      lungeDirX: 0,
      lungeDirY: 0,
      baseScale,
    })
  }

  update(_time: number, rawDelta: number): void {
    const dt = Math.min(0.05, rawDelta / 1000)

    // Always drift ambient smog subtly
    if (this.mistLayer) {
      this.mistLayer.tilePositionX += dt * 18
      this.mistLayer.tilePositionY += dt * 9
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
    }

    const moving = inp.moveX !== 0 || inp.moveY !== 0
    if (this.dashTimer > 0) {
      this.dashTimer -= dt
      const spd = 860
      this.heroX += this.dashDirX * spd * dt
      this.heroY += this.dashDirY * spd * dt
      this.spawnAfterimage()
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
      this.soulShadow.setPosition(this.soulX, this.heroY - 4)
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

    // Q Awakening burst
    if (inp.ultPressed && this.awakening >= 100) {
      this.awakening = 0
      this.castAwakeningBurst()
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
    this.updateZones(dt)
    this.updateProjectiles(dt)
    this.updateEnemies(dt)
    this.drawOffscreenIndicators()

    // Check room clear (only when no active enemies, portals, or queued waves remain)
    if (
      this.enemies.length === 0 &&
      this.pendingPortalCount === 0 &&
      this.pendingWaves.length === 0 &&
      !this.roomPaused &&
      !this.runEnded
    ) {
      if (!this.fogClearedForRoom) {
        this.fogClearedForRoom = true
        this.tweens.add({ targets: this.fogRT, alpha: 0, duration: 450 })
      }
      if (this.currentRoom >= TOTAL_ROOMS) {
        this.finishRun(true)
      } else {
        this.roomPaused = true
        this.bus.emit('brandChoices', this.tracker.rollChoices(false))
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
    const isBe3rd = !isSolo && effSub === 'backend' && this.shotCount % 3 === 0
    const spd = effSub === 'frontend' ? 820 : 640
    const dmg = Math.round((isBe3rd ? 36 : 24) * this.dmgMult)
    this.spawnPlayerProj(this.heroX + aimX * 20, this.heroY - 34 + aimY * 12, aimX * spd, aimY * spd, {
      dmg,
      pierceLeft: effSub === 'backend' && !isSolo ? (isBe3rd ? 2 : 1) : 0,
      homing: effSub === 'data' && !isSolo,
      heavy: isBe3rd || (effSub === 'system' && !isSolo),
      subAxis: effSub,
      scale: effSub === 'system' && !isSolo ? 0.52 : isBe3rd ? 0.5 : 0.38,
    })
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

    if (this.mainAxis === 'frontend') {
      const fireVolley = (scale: number, dmg: number) => {
        const baseAng = Math.atan2(aimY, aimX)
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
          })
        }
      }
      fireVolley(0.42, 28)
      this.time.delayedCall(280, () => {
        if (!this.runEnded && !this.roomPaused) fireVolley(0.35, 22)
      })
    } else if (this.mainAxis === 'backend') {
      const tx = Phaser.Math.Clamp(this.heroX + aimX * 78, ARENA.minX + 35, ARENA.maxX - 35)
      const ty = Phaser.Math.Clamp(this.heroY + aimY * 54, ARENA.minY + 35, ARENA.maxY - 25)
      const shadow = this.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.82, 0.48).setAlpha(0.55)
      const glow = this.add.image(tx, ty - 34, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(color).setScale(0.75).setAlpha(0.35)
      const sprite = this.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.31).setDepth(20 + ty * 0.01)
      this.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life: 6.0, fireCd: 0.25 })
      this.spawnRing(tx, ty - 22, color, 75)
    } else if (this.mainAxis === 'data') {
      const gx = Phaser.Math.Clamp(this.heroX + aimX * 210, ARENA.minX + 70, ARENA.maxX - 70)
      const gy = Phaser.Math.Clamp(this.heroY - 20 + aimY * 155, ARENA.minY + 70, ARENA.maxY - 70)
      const g = this.add.graphics().setDepth(9)
      const decal = this.add
        .image(gx, gy, 'tex-decal-leak')
        .setDepth(8)
        .setDisplaySize(250, 180)
        .setTint(0x4ade80)
        .setAlpha(0.65)
      this.zones.push({ g, decal, x: gx, y: gy, w: 230, h: 158, kind: 'sinkhole', life: 3.5, maxLife: 3.5, tickTimer: 0 })
      this.spawnRing(gx, gy, color, 125)
    } else {
      const baseAng = Math.atan2(aimY, aimX)
      const slash = this.add.graphics().setDepth(34)
      slash.lineStyle(18, color, 0.9)
      slash.beginPath()
      slash.arc(this.heroX, this.heroY - 30, 138, baseAng - 1.15, baseAng + 1.15)
      slash.strokePath()
      this.tweens.add({ targets: slash, alpha: 0, scale: 1.18, duration: 240, onComplete: () => slash.destroy() })

      let cleared = 0
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 28)) <= 155) {
          this.removeProjAt(i)
          cleared += 1
        }
      }
      for (const e of [...this.enemies]) {
        if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 158) {
          const dist = Math.hypot(e.x - this.heroX, e.y - this.heroY) || 1
          this.damageEnemy(e, Math.round((85 + cleared * 12) * this.dmgMult), ((e.x - this.heroX) / dist) * 180, ((e.y - this.heroY) / dist) * 180)
        }
      }
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.25)
    }
  }

  private castAwakeningBurst(): void {
    playSound('soul')
    const color = AXIS_META[this.mainAxis].tint
    this.cameras.main.shake(180, 0.009)
    this.spawnRing(this.heroX, this.heroY - 26, color, 280)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].fromEnemy) this.removeProjAt(i)
    }
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16
      this.spawnPlayerProj(this.heroX, this.heroY - 30, Math.cos(ang) * 720, Math.sin(ang) * 720, {
        dmg: Math.round(48 * this.dmgMult),
        pierceLeft: 2,
        homing: false,
        heavy: true,
        subAxis: this.mainAxis,
        scale: 0.46,
        tint: color,
      })
    }
    for (const e of [...this.enemies]) {
      if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 310) {
        this.damageEnemy(e, Math.round(135 * this.dmgMult), 0, 0)
      }
    }
  }

  private spawnPlayerProj(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: { dmg: number; pierceLeft: number; homing: boolean; heavy: boolean; subAxis: SoulAxis; scale: number; tint?: number }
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
      if (t.fireCd <= 0 && this.enemies.length > 0) {
        const nearest = this.findNearestEnemy(t.x, t.y - 32, 580)
        if (nearest) {
          t.fireCd = 0.42
          const ang = Math.atan2(nearest.y - 24 - (t.y - 38), nearest.x - t.x)
          this.spawnPlayerProj(t.x, t.y - 38, Math.cos(ang) * 680, Math.sin(ang) * 680, {
            dmg: Math.round(22 * this.dmgMult),
            pierceLeft: 1,
            homing: false,
            heavy: false,
            subAxis: 'backend',
            scale: 0.32,
            tint: 0xf59e0b,
          })
        }
      }
    }
  }

  private updateZones(dt: number): void {
    for (let i = this.zones.length - 1; i >= 0; i--) {
      const z = this.zones[i]
      if (z.kind === 'slow') continue
      z.life -= dt
      if (z.kind === 'sinkhole') {
        z.g.clear()
        const pulse = 0.65 + Math.sin(this.time.now * 0.012) * 0.2
        z.g.lineStyle(3, 0x4ade80, 0.72)
        z.g.strokeEllipse(z.x, z.y, z.w * pulse, z.h * pulse)
        if (z.decal) z.decal.rotation += dt * 1.4
        z.tickTimer = (z.tickTimer ?? 0) - dt
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - z.x, e.y - z.y)
          if (d <= z.w * 0.72 && d > 8) {
            const pull = e.kind === 'boss' ? 42 : 135
            e.x += ((z.x - e.x) / d) * pull * dt
            e.y += ((z.y - e.y) / d) * pull * dt
            if (z.tickTimer <= 0) this.damageEnemy(e, Math.round(16 * this.dmgMult), 0, 0)
          }
        }
        if (z.tickTimer <= 0) z.tickTimer = 0.45
        if (z.life <= 0) {
          z.g.destroy()
          z.decal?.destroy()
          this.zones.splice(i, 1)
        }
      } else if (z.kind === 'seal') {
        const prog = 1 - Math.max(0, z.life / z.maxLife)
        z.g.clear()
        z.g.fillStyle(0xf59e0b, 0.14 + prog * 0.22)
        z.g.fillRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h)
        z.g.lineStyle(3, prog > 0.75 ? 0xe63946 : 0xf59e0b, 0.85)
        z.g.strokeRect(z.x - z.w / 2, z.y - z.h / 2, z.w, z.h)
        if (z.life <= 0) {
          this.spawnRing(z.x, z.y, 0xe63946, 110)
          if (Math.abs(this.heroX - z.x) <= z.w * 0.5 && Math.abs(this.heroY - z.y) <= z.h * 0.5) {
            this.damageHero(18)
          }
          z.g.destroy()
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
      if (this.pillars.some((pil) => Math.abs(p.x - pil.x) < pil.rx && Math.abs(p.y - pil.y) < pil.ry + 20)) {
        this.removeProjAt(i)
        continue
      }

      if (p.fromEnemy) {
        if (Math.hypot(p.x - this.heroX, p.y - (this.heroY - 26)) <= p.radius + 15) {
          this.damageHero(p.dmg)
          this.removeProjAt(i)
        }
      } else {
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
            this.damageEnemy(e, finalDmg, (p.vx / spd) * kn, (p.vy / spd) * kn, isCrit)
            if (p.subAxis === 'data' || this.hasCorrosionTrait) {
              e.burnTimer = 3.0
              e.burnStacks = Math.min(4, e.burnStacks + 1)
            }
            if (p.subAxis === 'frontend' && !p.heavy) {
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
    if (e.elite && e.kind === 'todo') e.sprite.setTint(0xf5c542)
    else if (e.kind === 'bat' && (e.batPhase === 'windup' || e.batPhase === 'lunge')) e.sprite.setTint(0xff6b6b)
    else e.sprite.clearTint()
  }

  private updateEnemies(dt: number): void {
    this.telegraphGfx.clear()
    const todoPeers = this.enemies.filter((o) => o.kind === 'todo' && o.hp > 0)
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
            this.zones.push({ g, x: this.heroX, y: this.heroY, w: 140, h: 140, kind: 'seal', life: 1.05, maxLife: 1.05 })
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

      const bob = e.kind === 'bat' ? Math.sin(this.time.now * 0.008 + e.bobOffset) * 9 : Math.abs(Math.sin(this.time.now * 0.006 + e.bobOffset)) * -4
      e.sprite.setPosition(e.x, e.y + bob)
      e.sprite.setFlipX(e.kind === 'bat' && (e.batPhase === 'windup' || e.batPhase === 'lunge') ? e.lungeDirX < 0 : dx < 0)
      e.sprite.setDepth(20 + e.y * 0.01)
      e.shadow.setPosition(e.x, e.kind === 'bat' ? e.y + 26 : e.y - 2)

      // Eerie eyes glow stronger through unexplored smog
      const eyeY = e.y + bob - (e.kind === 'boss' ? 88 : e.kind === 'bat' ? 4 : 32)
      e.eyeGlow.setPosition(e.x, eyeY)
      if (e.kind === 'bat' && e.batPhase === 'windup') {
        e.eyeGlow.setScale(0.78).setAlpha(0.95)
      } else if (e.kind === 'bat' && e.batPhase === 'lunge') {
        e.eyeGlow.setScale(0.65).setAlpha(0.9)
      } else {
        e.eyeGlow.setScale(e.kind === 'boss' ? 0.95 : 0.42).setAlpha(this.isExplored(e.x, e.y) ? 0.12 : pulse)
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

  private damageEnemy(e: EnemyEntity, rawDmg: number, knockX: number, knockY: number, isCrit = false, isDot = false): void {
    if (e.hp <= 0) return
    let dmg = rawDmg
    if (this.hasLowStarBossTrait && (e.kind === 'boss' || this.enemies.length === 1)) {
      dmg = Math.round(dmg * 1.2)
    }
    e.hp -= dmg
    const knockScale =
      e.kind === 'boss'
        ? 0.2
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
      this.spawnRing(e.x, e.y - 24, e.kind === 'boss' ? 0xf5c542 : 0xe63946, e.kind === 'boss' ? 195 : 58)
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
    const boss = this.enemies.find((e) => e.kind === 'boss')
    const roomLabel = FLOOR1_ROOMS[this.currentRoom - 1]?.label ?? FLOOR1_ROOMS[0].label
    const queuedCount = this.pendingWaves.reduce((sum, w) => sum + w.spawns.length, 0)
    this.bus.emit('hud', {
      hp: Math.round(this.heroHp),
      maxHp: this.heroMaxHp,
      shield: this.heroShield,
      room: this.currentRoom,
      totalRooms: TOTAL_ROOMS,
      roomLabel,
      enemiesLeft: this.enemies.length + this.pendingPortalCount + queuedCount,
      bossName: boss ? "태만판관 '만년초안'" : null,
      bossBanner: this.bossBanner,
      bossHp: boss ? Math.max(0, Math.round(boss.hp)) : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      soulCdPct: Math.max(0, Math.min(1, 1 - this.soulCd / (this.soulCdMax * this.soulCdMult))),
      dashCdPct: Math.max(0, Math.min(1, 1 - this.dashCd / (1.0 * this.dashCdMult))),
      awakeningPct: Math.round(this.awakening),
      mainAxis: this.mainAxis,
      subAxis: this.subAxis,
      liveAxes: this.tracker.getPercentages(),
      commitBubble: this.commitBubble,
      shieldFileBubble: this.shieldFileBubble,
      evolvedNotice: this.evolvedNotice,
    })
  }
}
