import Phaser from 'phaser'
import type { GameEventBus } from './EventBus'
import { DesktopInputAdapter } from './InputAdapter'
import { SoulDriftTracker } from './SoulDriftTracker'
import {
  AXIS_META,
  type BrandChoice,
  type RunConfig,
  type SoulAxis,
} from './types'

const ARENA = { minX: 172, maxX: 1108, minY: 210, maxY: 628 } as const
const TOTAL_ROOMS = 3

interface EnemyEntity {
  id: number
  kind: 'todo' | 'bat' | 'boss'
  sprite: Phaser.GameObjects.Image
  shadow: Phaser.GameObjects.Image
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
  summonedHalf: boolean
  bobOffset: number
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
  x: number
  y: number
  w: number
  h: number
  kind: 'slow' | 'seal' | 'sinkhole'
  life: number
  maxLife: number
  triggered?: boolean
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

  private heroX = 640
  private heroY = 460
  private heroFacingRight = true
  private soulX = 600
  private soulY = 435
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
  }

  create(): void {
    this.createProceduralTextures()
    this.initStatsFromProfile()

    this.add.image(640, 360, 'arena-f1').setDepth(0)
    this.add.image(640, 360, 'fx-vignette').setDepth(45).setAlpha(0.72)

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

    this.heroShadow = this.add.image(this.heroX, this.heroY, 'fx-shadow').setDepth(10).setScale(0.95, 0.55).setAlpha(0.55)
    this.hero = this.add.sprite(this.heroX, this.heroY, 'hero-front', 0).setOrigin(0.5, 0.94).setScale(0.42).setDepth(20)
    this.heroEyeGlow = this.add.image(this.heroX, this.heroY - 52, 'fx-glow').setDepth(32).setBlendMode(Phaser.BlendModes.ADD).setTint(0xffac1c).setScale(0.45).setAlpha(0.28)

    if (this.cfg.profile.mode !== 'solo') {
      this.soulShadow = this.add.image(this.soulX, this.soulY + 38, 'fx-shadow').setDepth(10).setScale(0.5, 0.28).setAlpha(0.32)
      this.soulGlow = this.add.image(this.soulX, this.soulY, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(AXIS_META[this.mainAxis].tint).setScale(0.95).setAlpha(0.38)
      this.soulSprite = this.add.image(this.soulX, this.soulY, 'soul').setScale(0.32).setTint(this.mixTint(AXIS_META[this.mainAxis].tint)).setDepth(21)
    }

    this.inputAdapter = new DesktopInputAdapter(this)
    this.events.once('shutdown', () => this.inputAdapter?.destroy())
    this.events.once('destroy', () => this.inputAdapter?.destroy())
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
      this.spawnRing(this.heroX, this.heroY - 30, AXIS_META[this.mainAxis].tint, 130)
    }

    this.roomPaused = false
    if (this.currentRoom < TOTAL_ROOMS) {
      this.loadRoom(this.currentRoom + 1)
    }
    this.emitHud()
  }

  private mixTint(hex: number): number {
    // Keep companion bright white-tinted instead of overly dark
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
    if (!this.textures.exists('fx-vignette')) {
      const c = document.createElement('canvas')
      c.width = 1280
      c.height = 720
      const ctx = c.getContext('2d')!
      const g = ctx.createRadialGradient(640, 360, 290, 640, 360, 740)
      g.addColorStop(0, 'rgba(0,0,0,0)')
      g.addColorStop(1, 'rgba(0,0,0,0.68)')
      ctx.fillStyle = g
      ctx.fillRect(0, 0, 1280, 720)
      this.textures.addCanvas('fx-vignette', c)
    }
  }

  private clearEntities(): void {
    for (const e of this.enemies) {
      e.sprite.destroy()
      e.shadow.destroy()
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
    for (const z of this.zones) z.g.destroy()
    this.zones = []
    for (const t of this.turrets) {
      t.sprite.destroy()
      t.shadow.destroy()
      t.glow.destroy()
    }
    this.turrets = []
  }

  private loadRoom(roomNum: number): void {
    this.clearEntities()
    this.currentRoom = roomNum
    this.heroX = 640
    this.heroY = 560
    this.soulX = 602
    this.soulY = 532
    this.roomBurstTimer = this.hasNoLicenseBurstTrait ? 4.0 : 0
    this.heroShield = (this.cfg.profile.mode !== 'solo' && this.subAxis === 'system' ? 1 : 0) + (this.hasOpenIssueShellTrait ? 1 : 0)

    if (roomNum === 1) {
      this.spawnEnemy('todo', 420, 300, false)
      this.spawnEnemy('todo', 860, 300, false)
      this.spawnEnemy('todo', 640, 265, false)
      this.spawnEnemy('bat', 330, 380, false)
      this.spawnEnemy('bat', 950, 380, false)
    } else if (roomNum === 2) {
      this.spawnPillar(430, 415)
      this.spawnPillar(850, 415)
      this.spawnSlowZone(640, 345, 190, 96)
      this.spawnEnemy('todo', 640, 275, true)
      this.spawnEnemy('todo', 280, 290, false)
      this.spawnEnemy('todo', 1000, 290, false)
      this.spawnEnemy('bat', 360, 260, false)
      this.spawnEnemy('bat', 920, 260, false)
      this.spawnEnemy('bat', 640, 450, false)
    } else {
      this.spawnPillar(345, 435)
      this.spawnPillar(935, 435)
      this.spawnEnemy('boss', 640, 300, true)
    }

    this.spawnRing(this.heroX, this.heroY - 30, 0xf5c542, 90)
  }

  private spawnPillar(x: number, y: number): void {
    const shadow = this.add.image(x, y - 4, 'fx-shadow').setDepth(10).setScale(1.15, 0.65).setAlpha(0.6)
    const sprite = this.add.image(x, y, 'pillar-f1').setOrigin(0.5, 0.93).setScale(0.45).setDepth(20 + y * 0.01)
    this.pillars.push({ sprite, shadow, x, y: y - 10, rx: 38, ry: 22 })
  }

  private spawnSlowZone(x: number, y: number, w: number, h: number): void {
    const g = this.add.graphics().setDepth(9)
    g.fillStyle(0x3f4338, 0.42)
    g.fillEllipse(x, y, w, h)
    g.lineStyle(2, 0x9fa38b, 0.45)
    g.strokeEllipse(x, y, w, h)
    const lbl = this.add.text(x, y, '//TODO', {
      fontFamily: 'JetBrains Mono, monospace',
      fontSize: '13px',
      color: '#cfd2be',
    }).setOrigin(0.5).setDepth(10).setAlpha(0.55)
    this.time.delayedCall(0, () => {
      if (!g.scene) lbl.destroy()
    })
    // Destroy label when zone is removed
    g.once('destroy', () => lbl.destroy())
    this.zones.push({ g, x, y, w, h, kind: 'slow', life: 999, maxLife: 999 })
  }

  private spawnEnemy(kind: 'todo' | 'bat' | 'boss', x: number, y: number, elite: boolean): void {
    const id = this.nextEnemyId++
    const tex = kind === 'boss' ? 'boss-f1' : kind === 'bat' ? 'mob-bat' : 'mob-todo'
    const baseScale = kind === 'boss' ? 0.54 : kind === 'bat' ? 0.36 : elite ? 0.48 : 0.39
    const originY = kind === 'bat' ? 0.5 : 0.94
    const maxHp = kind === 'boss' ? 1280 : kind === 'bat' ? 88 : elite ? 210 : 120
    const shadowScale = kind === 'boss' ? 1.75 : kind === 'bat' ? 0.65 : elite ? 0.95 : 0.8
    const shadow = this.add.image(x, y, 'fx-shadow').setDepth(10).setScale(shadowScale, shadowScale * 0.52).setAlpha(kind === 'bat' ? 0.3 : 0.52)
    const sprite = this.add.image(x, y, tex).setOrigin(0.5, originY).setScale(baseScale).setDepth(20 + y * 0.01)
    if (elite && kind === 'todo') sprite.setTint(0xf5c542)

    this.enemies.push({
      id,
      kind,
      sprite,
      shadow,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: kind === 'boss' ? 54 : kind === 'bat' ? 24 : elite ? 30 : 25,
      hp: maxHp,
      maxHp,
      speed: kind === 'boss' ? 92 : kind === 'bat' ? 128 : elite ? 88 : 74,
      dmg: kind === 'boss' ? 16 : kind === 'bat' ? 10 : 12,
      elite,
      burnTimer: 0,
      burnTick: 0,
      burnStacks: 0,
      staggerTimer: 0,
      attackTimer: kind === 'boss' ? 1.4 : kind === 'bat' ? 1.6 + Math.random() * 0.9 : 99,
      patternStep: 0,
      summonedHalf: false,
      bobOffset: Math.random() * Math.PI * 2,
    })
  }

  update(_time: number, rawDelta: number): void {
    const dt = Math.min(0.05, rawDelta / 1000)
    if (this.runEnded || this.roomPaused) return

    if (this.hitstopTimer > 0) {
      this.hitstopTimer -= dt
      return
    }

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
      const spd = 760
      this.heroX += this.dashDirX * spd * dt
      this.heroY += this.dashDirY * spd * dt
      this.spawnAfterimage()
    } else if (moving) {
      const spd = 258 * this.moveSpeedMult * slowFactor
      this.heroX += inp.moveX * spd * dt
      this.heroY += inp.moveY * spd * dt
      this.walkBob += dt * 11
    } else {
      this.walkBob = 0
    }

    this.clampAndPushPillars(this.heroX, this.heroY, 22, (nx, ny) => {
      this.heroX = nx
      this.heroY = ny
    })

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
    this.heroEyeGlow.setPosition(this.heroX + (this.heroFacingRight ? 8 : -8), this.heroY - 52 + bobY)

    // Soul companion spring-follow
    if (this.soulSprite && this.soulShadow && this.soulGlow) {
      const targetSX = this.heroX + (this.heroFacingRight ? -44 : 44)
      const targetSY = this.heroY - 62 + Math.sin(this.time.now * 0.004) * 7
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

    this.updateTurrets(dt)
    this.updateZones(dt)
    this.updateProjectiles(dt)
    this.updateEnemies(dt)

    // Check room clear
    if (this.enemies.length === 0 && !this.roomPaused && !this.runEnded) {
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

  private firePrimaryTalisman(aimX: number, aimY: number): void {
    const isSolo = this.cfg.profile.mode === 'solo'
    const effSub = isSolo ? 'frontend' : this.subAxis
    const isBe3rd = !isSolo && effSub === 'backend' && this.shotCount % 3 === 0
    const spd = effSub === 'frontend' ? 760 : 590
    const dmg = Math.round((isBe3rd ? 36 : 24) * this.dmgMult)
    this.spawnPlayerProj(this.heroX + aimX * 24, this.heroY - 40 + aimY * 14, aimX * spd, aimY * spd, {
      dmg,
      pierceLeft: effSub === 'backend' && !isSolo ? (isBe3rd ? 2 : 1) : 0,
      homing: effSub === 'data' && !isSolo,
      heavy: isBe3rd || (effSub === 'system' && !isSolo),
      subAxis: effSub,
      scale: effSub === 'system' && !isSolo ? 0.56 : isBe3rd ? 0.54 : 0.42,
    })
  }

  private castMainSoulSkill(aimX: number, aimY: number): void {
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
          this.spawnPlayerProj(this.heroX + Math.cos(ang) * 20, this.heroY - 38, Math.cos(ang) * 760, Math.sin(ang) * 760, {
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
      fireVolley(0.46, 28)
      this.time.delayedCall(280, () => {
        if (!this.runEnded && !this.roomPaused) fireVolley(0.38, 22)
      })
    } else if (this.mainAxis === 'backend') {
      const tx = Phaser.Math.Clamp(this.heroX + aimX * 72, ARENA.minX + 35, ARENA.maxX - 35)
      const ty = Phaser.Math.Clamp(this.heroY + aimY * 50, ARENA.minY + 35, ARENA.maxY - 25)
      const shadow = this.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.95, 0.55).setAlpha(0.55)
      const glow = this.add.image(tx, ty - 40, 'fx-glow').setDepth(19).setBlendMode(Phaser.BlendModes.ADD).setTint(color).setScale(0.85).setAlpha(0.35)
      const sprite = this.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.36).setDepth(20 + ty * 0.01)
      this.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life: 6.0, fireCd: 0.25 })
      this.spawnRing(tx, ty - 25, color, 75)
    } else if (this.mainAxis === 'data') {
      const gx = Phaser.Math.Clamp(this.heroX + aimX * 190, ARENA.minX + 60, ARENA.maxX - 60)
      const gy = Phaser.Math.Clamp(this.heroY - 20 + aimY * 140, ARENA.minY + 60, ARENA.maxY - 60)
      const g = this.add.graphics().setDepth(9)
      this.zones.push({ g, x: gx, y: gy, w: 220, h: 150, kind: 'sinkhole', life: 3.5, maxLife: 3.5, tickTimer: 0 })
      this.spawnRing(gx, gy, color, 115)
    } else {
      // System: Kernel Parry clears enemy bullets in front & slashes enemies
      const baseAng = Math.atan2(aimY, aimX)
      const slash = this.add.graphics().setDepth(34)
      slash.lineStyle(18, color, 0.9)
      slash.beginPath()
      slash.arc(this.heroX, this.heroY - 36, 128, baseAng - 1.15, baseAng + 1.15)
      slash.strokePath()
      this.tweens.add({ targets: slash, alpha: 0, scale: 1.18, duration: 240, onComplete: () => slash.destroy() })

      let cleared = 0
      for (let i = this.projectiles.length - 1; i >= 0; i--) {
        const p = this.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - this.heroX, p.y - (this.heroY - 32)) <= 145) {
          this.removeProjAt(i)
          cleared += 1
        }
      }
      for (const e of this.enemies) {
        if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 148) {
          const knockX = ((e.x - this.heroX) / (Math.hypot(e.x - this.heroX, e.y - this.heroY) || 1)) * 180
          const knockY = ((e.y - this.heroY) / (Math.hypot(e.x - this.heroX, e.y - this.heroY) || 1)) * 180
          this.damageEnemy(e, Math.round((85 + cleared * 12) * this.dmgMult), knockX, knockY)
        }
      }
      this.iFrameTimer = Math.max(this.iFrameTimer, 0.25)
    }
  }

  private castAwakeningBurst(): void {
    const color = AXIS_META[this.mainAxis].tint
    this.cameras.main.shake(180, 0.009)
    this.spawnRing(this.heroX, this.heroY - 30, color, 260)
    for (let i = this.projectiles.length - 1; i >= 0; i--) {
      if (this.projectiles[i].fromEnemy) this.removeProjAt(i)
    }
    for (let i = 0; i < 16; i++) {
      const ang = (Math.PI * 2 * i) / 16
      this.spawnPlayerProj(this.heroX, this.heroY - 34, Math.cos(ang) * 680, Math.sin(ang) * 680, {
        dmg: Math.round(48 * this.dmgMult),
        pierceLeft: 2,
        homing: false,
        heavy: true,
        subAxis: this.mainAxis,
        scale: 0.5,
        tint: color,
      })
    }
    for (const e of [...this.enemies]) {
      if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 280) {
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
      radius: opts.heavy ? 19 : 13,
      dmg: opts.dmg,
      life: 1.8,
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
      life: 4.0,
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
        const nearest = this.findNearestEnemy(t.x, t.y - 36, 480)
        if (nearest) {
          t.fireCd = 0.42
          const ang = Math.atan2(nearest.y - 28 - (t.y - 44), nearest.x - t.x)
          this.spawnPlayerProj(t.x, t.y - 44, Math.cos(ang) * 620, Math.sin(ang) * 620, {
            dmg: Math.round(22 * this.dmgMult),
            pierceLeft: 1,
            homing: false,
            heavy: false,
            subAxis: 'backend',
            scale: 0.34,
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
        z.g.fillStyle(0x4ade80, 0.22 * pulse)
        z.g.fillEllipse(z.x, z.y, z.w, z.h)
        z.g.lineStyle(3, 0x4ade80, 0.72)
        z.g.strokeEllipse(z.x, z.y, z.w * pulse, z.h * pulse)
        z.tickTimer = (z.tickTimer ?? 0) - dt
        for (const e of [...this.enemies]) {
          const d = Math.hypot(e.x - z.x, e.y - z.y)
          if (d <= z.w * 0.7 && d > 8) {
            const pull = e.kind === 'boss' ? 42 : 120
            e.x += ((z.x - e.x) / d) * pull * dt
            e.y += ((z.y - e.y) / d) * pull * dt
            if (z.tickTimer <= 0) this.damageEnemy(e, Math.round(16 * this.dmgMult), 0, 0)
          }
        }
        if (z.tickTimer <= 0) z.tickTimer = 0.45
        if (z.life <= 0) {
          z.g.destroy()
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
          this.spawnRing(z.x, z.y, 0xe63946, 95)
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
        const target = this.findNearestEnemy(p.x, p.y, 290)
        if (target) {
          const curAng = Math.atan2(p.vy, p.vx)
          const wantAng = Math.atan2(target.y - 26 - p.y, target.x - p.x)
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

      // Bounds or pillar hit
      if (p.life <= 0 || p.x < ARENA.minX - 28 || p.x > ARENA.maxX + 28 || p.y < ARENA.minY - 56 || p.y > ARENA.maxY + 24) {
        this.removeProjAt(i)
        continue
      }
      if (this.pillars.some((pil) => Math.abs(p.x - pil.x) < pil.rx && Math.abs(p.y - pil.y) < pil.ry + 18)) {
        this.removeProjAt(i)
        continue
      }

      if (p.fromEnemy) {
        if (Math.hypot(p.x - this.heroX, p.y - (this.heroY - 30)) <= p.radius + 17) {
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
            if (this.hasShortReadmeCloseTrait && Math.hypot(e.x - this.heroX, e.y - this.heroY) <= 185) {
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
              const other = this.enemies.find((o) => o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 125)
              if (other) {
                const arc = this.add.graphics().setDepth(35)
                arc.lineStyle(2.5, 0x38bdf8, 0.9)
                arc.lineBetween(e.x, ey, other.x, other.y - 24)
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

  private updateEnemies(dt: number): void {
    for (let i = this.enemies.length - 1; i >= 0; i--) {
      const e = this.enemies[i]
      if (e.hp <= 0) continue

      if (e.burnTimer > 0) {
        e.burnTimer -= dt
        e.burnTick -= dt
        if (e.burnTick <= 0) {
          e.burnTick = 0.55
          this.damageEnemy(e, 7 * e.burnStacks, 0, 0)
          if (e.hp <= 0) continue
        }
      }

      const dx = this.heroX - e.x
      const dy = this.heroY - e.y
      const dist = Math.hypot(dx, dy) || 1
      const moveMult = e.staggerTimer > 0 ? 0.15 : 1.0
      e.staggerTimer = Math.max(0, e.staggerTimer - dt)

      if (e.kind === 'todo') {
        e.x += (dx / dist) * e.speed * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * moveMult * dt + e.vy * dt
      } else if (e.kind === 'bat') {
        const want = dist > 260 ? 1 : dist < 170 ? -0.6 : 0
        e.x += ((dx / dist) * want + (-dy / dist) * 0.45) * e.speed * moveMult * dt + e.vx * dt
        e.y += ((dy / dist) * want + (dx / dist) * 0.45) * e.speed * moveMult * dt + e.vy * dt
        e.attackTimer -= dt
        if (e.attackTimer <= 0) {
          e.attackTimer = 2.4
          this.spawnEnemyOrb(e.x, e.y, (dx / dist) * 265, (dy / dist) * 265, e.dmg, 0.65)
        }
      } else {
        // Boss: 만년초안
        e.x += (dx / dist) * e.speed * 0.72 * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * 0.72 * moveMult * dt + e.vy * dt
        e.attackTimer -= dt
        if (!e.summonedHalf && e.hp <= e.maxHp * 0.5) {
          e.summonedHalf = true
          this.spawnRing(e.x, e.y - 45, 0xf59e0b, 160)
          this.spawnEnemy('bat', 270, 290, false)
          this.spawnEnemy('bat', 1010, 290, false)
        }
        if (e.attackTimer <= 0) {
          e.patternStep = (e.patternStep + 1) % 3
          if (e.patternStep === 0) {
            // Rotating clock-hand sweep
            e.attackTimer = 2.6
            const baseAng = Math.atan2(dy, dx)
            for (let k = 0; k < 10; k++) {
              const ang = baseAng + (Math.PI * 2 * k) / 10
              this.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 255, Math.sin(ang) * 255, 14, 0.85)
            }
          } else if (e.patternStep === 1) {
            // [내일 하자] delayed square seal under player
            e.attackTimer = 2.3
            const g = this.add.graphics().setDepth(9)
            this.zones.push({ g, x: this.heroX, y: this.heroY, w: 120, h: 120, kind: 'seal', life: 1.05, maxLife: 1.05 })
          } else {
            // Halberd lunge burst
            e.attackTimer = 2.1
            e.vx = (dx / dist) * 410
            e.vy = (dy / dist) * 410
            this.cameras.main.shake(90, 0.004)
          }
        }
      }

      e.vx *= Math.pow(0.06, dt)
      e.vy *= Math.pow(0.06, dt)
      this.clampAndPushPillars(e.x, e.y, e.radius * 0.8, (nx, ny) => {
        e.x = nx
        e.y = ny
      })

      const bob = e.kind === 'bat' ? Math.sin(this.time.now * 0.008 + e.bobOffset) * 10 : Math.abs(Math.sin(this.time.now * 0.006 + e.bobOffset)) * -4
      e.sprite.setPosition(e.x, e.y + bob)
      e.sprite.setFlipX(dx < 0)
      e.sprite.setDepth(20 + e.y * 0.01)
      e.shadow.setPosition(e.x, e.kind === 'bat' ? e.y + 30 : e.y - 2)

      // Contact damage
      if (dist <= e.radius + 18) {
        this.damageHero(e.dmg)
      }
    }
  }

  private damageEnemy(e: EnemyEntity, rawDmg: number, knockX: number, knockY: number, isCrit = false): void {
    if (e.hp <= 0) return
    let dmg = rawDmg
    if (this.hasLowStarBossTrait && (e.kind === 'boss' || this.enemies.length === 1)) {
      dmg = Math.round(dmg * 1.2)
    }
    e.hp -= dmg
    e.vx += knockX * (e.kind === 'boss' ? 0.2 : 1.0)
    e.vy += knockY * (e.kind === 'boss' ? 0.2 : 1.0)
    this.awakening = Math.min(100, this.awakening + (e.kind === 'boss' ? 1.8 : 3.2))

    // Hit flash + crisp damage popup
    e.sprite.setTintFill(0xffffff)
    this.time.delayedCall(55, () => {
      if (e.sprite.active) {
        if (e.elite && e.kind === 'todo') e.sprite.setTint(0xf5c542)
        else e.sprite.clearTint()
      }
    })
    if (isCrit) {
      this.hitstopTimer = 0.032
      this.cameras.main.shake(65, 0.003)
    }
    const txt = this.add.text(e.x + (Math.random() * 18 - 9), e.y - (e.kind === 'boss' ? 115 : 58), `${dmg}`, {
      fontFamily: 'Space Grotesk, sans-serif',
      fontSize: isCrit ? '20px' : '15px',
      fontStyle: 'bold',
      color: isCrit ? '#F5C542' : '#F4F4F5',
      stroke: '#080808',
      strokeThickness: 3,
    }).setOrigin(0.5).setDepth(40)
    this.tweens.add({ targets: txt, y: txt.y - 28, alpha: 0, duration: 420, onComplete: () => txt.destroy() })

    if (e.hp <= 0) {
      this.kills += 1
      if (this.hasHighStarOrbTrait && (e.elite || e.kind === 'boss')) {
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 16)
      }
      this.spawnRing(e.x, e.y - 26, e.kind === 'boss' ? 0xf5c542 : 0xe63946, e.kind === 'boss' ? 180 : 62)
      e.sprite.destroy()
      e.shadow.destroy()
      const idx = this.enemies.indexOf(e)
      if (idx !== -1) this.enemies.splice(idx, 1)
    }
  }

  private damageHero(dmg: number): void {
    if (this.iFrameTimer > 0 || this.runEnded) return
    if (this.heroShield > 0) {
      this.heroShield -= 1
      this.iFrameTimer = 0.7
      const files = this.cfg.profile.key_files
      this.shieldFileBubble = files.length > 0 ? `[${files[Math.floor(Math.random() * files.length)]}] 방어` : '철벽 방어'
      this.shieldFileTimer = 1.6
      this.spawnRing(this.heroX, this.heroY - 32, 0xf87171, 88)
      return
    }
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

  private spawnAfterimage(): void {
    const img = this.add.image(this.heroX, this.heroY, 'hero-action', 1).setOrigin(0.5, 0.94).setScale(0.42).setFlipX(!this.heroFacingRight).setTint(AXIS_META[this.mainAxis].tint).setAlpha(0.42).setDepth(18)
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
    const roomLabels = ['1층 나태지옥 · 1/3 입구', '1층 나태지옥 · 2/3 시계 회랑', '1층 나태지옥 · 3/3 판관 보스']
    this.bus.emit('hud', {
      hp: Math.round(this.heroHp),
      maxHp: this.heroMaxHp,
      shield: this.heroShield,
      room: this.currentRoom,
      totalRooms: TOTAL_ROOMS,
      roomLabel: roomLabels[this.currentRoom - 1] ?? roomLabels[0],
      enemiesLeft: this.enemies.length,
      bossName: boss ? "태만판관 '만년초안'" : null,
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
