import Phaser from 'phaser'
import type { Act2ChoiceCard } from './Act2LoadoutTracker'
import { ACT2_FIRST_ROOM, TOTAL_ROOMS } from './enemyRegistry'
import type { GameEventBus } from './EventBus'
import { playSound, setBgmTrack } from './sound'
import type { BrandChoice, RunConfig, RunVerdict } from './types'

const W = 1280
const H = 720

type ShmupFloor = 7 | 8 | 9
type EnemyKind =
  | 'paper'
  | 'can'
  | 'mid'
  | 'boss'
  | 'wing'
  | 'cable'
  | 'mineLayer'
  | 'mine'
  | 'cruiser'
  | 'boss8'
  | 'anchor'
  | 'saw'
  | 'fork'
  | 'forkMini'
  | 'frigate'
  | 'boss9'
  | 'node'

type DropKind = 'P' | 'B' | 'S' | 'H'

const FLOOR_THEME: Record<
  ShmupFloor,
  {
    bgKey: string
    mistTint: number
    mote1: number
    mote2: number
    stageLabel: string
    bossName: string
    bossRageName: string
    waveBgm: 'act2_abyss' | 'floor8'
  }
> = {
  7: {
    bgKey: 'shmup-bg-f7',
    mistTint: 0x38bdf8,
    mote1: 0x38bdf8,
    mote2: 0xf59e0b,
    stageLabel: '7층 휴지통 폭포',
    bossName: '가비지 집행관 Mk.II',
    bossRageName: '가비지 집행관 Mk.II [과열]',
    waveBgm: 'act2_abyss',
  },
  8: {
    bgKey: 'shmup-bg-f8',
    mistTint: 0x2dd4bf,
    mote1: 0x22d3ee,
    mote2: 0x67e8f9,
    stageLabel: '8층 고아 메모리 성층권',
    bossName: '댕글링 포인터 전함',
    bossRageName: '댕글링 포인터 전함 [누수 폭주]',
    waveBgm: 'floor8',
  },
  9: {
    bgKey: 'shmup-bg-f9',
    mistTint: 0xa855f7,
    mote1: 0xc084fc,
    mote2: 0xf43f5e,
    stageLabel: '9층 무한 루프 천궁',
    bossName: '데드락 오버로드 전함',
    bossRageName: '데드락 오버로드 전함 [무한 각성]',
    waveBgm: 'act2_abyss',
  },
}

function roomToFloor(roomNum: number): { floor: ShmupFloor; atBoss: boolean } {
  if (roomNum >= 27) return { floor: 9, atBoss: roomNum >= 28 }
  if (roomNum >= 25) return { floor: 8, atBoss: roomNum >= 26 }
  return { floor: 7, atBoss: roomNum >= 24 }
}

function distToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1
  const vy = y2 - y1
  const lenSq = vx * vx + vy * vy || 1
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq))
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy))
}

interface ShmupEnemy {
  id: number
  kind: EnemyKind
  sprite: Phaser.GameObjects.Image
  shadow?: Phaser.GameObjects.Image
  glow?: Phaser.GameObjects.Image
  x: number
  y: number
  vx: number
  vy: number
  hp: number
  maxHp: number
  radius: number
  fireTimer: number
  age: number
  baseX: number
  targetY: number
  wingSide?: -1 | 1
  orbitIndex?: number
  orbitCount?: number
  parentId?: number
  patternStep: number
  isRage?: boolean
  groggyTimer: number
  baseTint: number | null
  baseScale: number
  recoilY: number
  hitFlash: number
  dead: boolean
}

interface ShmupSpark {
  obj: Phaser.GameObjects.Arc
  vx: number
  vy: number
  life: number
  maxLife: number
}

interface ShmupBullet {
  sprite: Phaser.GameObjects.Image
  glow?: Phaser.GameObjects.Image
  x: number
  y: number
  vx: number
  vy: number
  radius: number
  dmg: number
  fromEnemy: boolean
  pierce: number
  hitIds: Set<number>
  homing?: boolean
  isParryTarget?: boolean
  isReflected?: boolean
  grazed?: boolean
  loopSplit?: boolean
  rotateToVel?: boolean
  rotOffset?: number
  spin?: number
  life: number
}

interface ShmupDrop {
  kind: DropKind
  glow: Phaser.GameObjects.Image
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  vy: number
  life: number
}

interface ShmupMote {
  obj: Phaser.GameObjects.Arc
  x: number
  y: number
  vy: number
  phase: number
}

interface CrossLaserState {
  phase: 'idle' | 'warn' | 'active'
  timer: number
  angle: number
  hitCd: number
}

interface FurnaceBeamState {
  phase: 'idle' | 'warn' | 'active'
  timer: number
  hitCd: number
}

interface PointerDiveState {
  phase: 'idle' | 'warn' | 'dive' | 'return'
  timer: number
  lockX: number
  hitDone: boolean
}

interface VortexState {
  phase: 'idle' | 'warn' | 'active'
  timer: number
  x: number
  y: number
  sprite?: Phaser.GameObjects.Image
}

interface RiftState {
  phase: 'idle' | 'warn'
  timer: number
  x: number
  y: number
  dirX: 1 | -1
  sprite?: Phaser.GameObjects.Image
}

export class ShmupArenaScene extends Phaser.Scene {
  private readonly cfg: RunConfig
  private readonly bus: GameEventBus

  private bgTile!: Phaser.GameObjects.TileSprite
  private mistTile!: Phaser.GameObjects.TileSprite
  private cloudTile!: Phaser.GameObjects.TileSprite
  private heroShadow!: Phaser.GameObjects.Image
  private hero!: Phaser.GameObjects.Sprite
  private heroGlow!: Phaser.GameObjects.Image
  private hitboxDot!: Phaser.GameObjects.Arc
  private parryGfx!: Phaser.GameObjects.Graphics
  private tetherGfx!: Phaser.GameObjects.Graphics
  private laserGfx!: Phaser.GameObjects.Graphics
  private gimmickGfx!: Phaser.GameObjects.Graphics
  private hpBarGfx!: Phaser.GameObjects.Graphics
  private warningContainer?: Phaser.GameObjects.Container
  private wingmen: Phaser.GameObjects.Image[] = []
  private motes: ShmupMote[] = []
  private speedLines: { obj: Phaser.GameObjects.Rectangle; x: number; y: number; vy: number }[] = []
  private sparks: ShmupSpark[] = []

  private keys!: Record<string, Phaser.Input.Keyboard.Key>
  private currentFloor: ShmupFloor = 7
  private heroX = W / 2
  private heroY = 600
  private heroHp = 100
  private heroMaxHp = 100
  private bombs = 2
  private maxBombs = 5
  private powerLevel = 1
  private powerXp = 0
  private wingmanCount = 1
  private autoFire = true

  private fireCd = 0
  private wingFireCd = 0
  private dashCd = 0
  private readonly dashCdMax = 2.2
  private dashTimer = 0
  private dashDirX = 0
  private dashDirY = -1
  private bombCd = 0
  private subCd = 0
  private readonly subCdMax = 8.5
  private parryCd = 0
  private readonly parryCdMax = 1.1
  private parryWindow = 0
  private parryOvercharge = 0
  private hyperGauge = 0
  private hyperTimer = 0
  private afterimageCd = 0
  private iFrame = 0
  private hitstop = 0
  private hitSfxCd = 0
  private dmgTextTick = 0

  private nextEnemyId = 1
  private enemies: ShmupEnemy[] = []
  private bullets: ShmupBullet[] = []
  private drops: ShmupDrop[] = []

  private laser: CrossLaserState = { phase: 'idle', timer: 0, angle: 0, hitCd: 0 }
  private furnace: FurnaceBeamState = { phase: 'idle', timer: 0, hitCd: 0 }
  private dive: PointerDiveState = { phase: 'idle', timer: 0, lockX: W / 2, hitDone: false }
  private vortex: VortexState = { phase: 'idle', timer: 6.5, x: W / 2, y: 360 }
  private rift: RiftState = { phase: 'idle', timer: 6.5, x: 64, y: 380, dirX: 1 }
  private loopGate = { x: W / 2, y: 375, r: 64 }
  private loopGateSprite?: Phaser.GameObjects.Image

  private stageElapsed = 0
  private waveIndex = 0
  private bossActive = false
  private bossDefeated = false
  private bossDefeatTimer = 0
  private bossBanner: string | null = null
  private bossBannerTimer = 0
  private kills = 0
  private runElapsed = 0
  private runEnded = false
  private floorIntroPaused = false
  private guidePaused = false
  private hudTimer = 0

  constructor(cfg: RunConfig, bus: GameEventBus) {
    super('ShmupArenaScene')
    this.cfg = cfg
    this.bus = bus
  }

  preload(): void {
    this.load.spritesheet('shmup-hero-fly', '/game/shmup/shmup-hero-fly.webp', {
      frameWidth: 256,
      frameHeight: 256,
    })
    this.load.image('shmup-hero-bank', '/game/shmup/shmup-hero-bank.webp')
    this.load.image('shmup-wingman', '/game/shmup/shmup-wingman.webp')
    this.load.image('shmup-f7-mob1', '/game/shmup/shmup-f7-mob1.webp')
    this.load.image('shmup-f7-mob2', '/game/shmup/shmup-f7-mob2.webp')
    this.load.image('shmup-f7-mid', '/game/shmup/shmup-f7-mid.webp')
    this.load.image('shmup-f7-boss', '/game/shmup/shmup-f7-boss.webp')
    this.load.image('shmup-f7-wing', '/game/shmup/shmup-f7-wing.webp')
    this.load.image('shmup-bg-f7', '/game/shmup/shmup-bg-f7.webp')
    this.load.image('shmup-f8-mob1', '/game/shmup/shmup-f8-mob1.webp')
    this.load.image('shmup-f8-mob2', '/game/shmup/shmup-f8-mob2.webp')
    this.load.image('shmup-f8-mid', '/game/shmup/shmup-f8-mid.webp')
    this.load.image('shmup-f8-boss', '/game/shmup/shmup-f8-boss.webp')
    this.load.image('shmup-f8-anchor', '/game/shmup/shmup-f8-anchor.webp')
    this.load.image('shmup-bg-f8', '/game/shmup/shmup-bg-f8.webp')
    this.load.image('shmup-f9-mob1', '/game/shmup/shmup-f9-mob1.webp')
    this.load.image('shmup-f9-mob2', '/game/shmup/shmup-f9-mob2.webp')
    this.load.image('shmup-f9-mid', '/game/shmup/shmup-f9-mid.webp')
    this.load.image('shmup-f9-boss', '/game/shmup/shmup-f9-boss.webp')
    this.load.image('shmup-f9-node', '/game/shmup/shmup-f9-node.webp')
    this.load.image('shmup-bg-f9', '/game/shmup/shmup-bg-f9.webp')
    this.load.image('shmup-shot-main', '/game/shmup/shmup-shot-main.webp')
    this.load.image('shmup-shot-missile', '/game/shmup/shmup-shot-missile.webp')
    this.load.image('shmup-shot-enemy', '/game/shmup/shmup-shot-enemy.webp')
    this.load.image('shmup-drop-p', '/game/shmup/shmup-drop-p.webp')
    this.load.image('shmup-drop-b', '/game/shmup/shmup-drop-b.webp')
    this.load.image('shmup-drop-s', '/game/shmup/shmup-drop-s.webp')
    this.load.image('shmup-drop-h', '/game/shmup/shmup-drop-h.webp')
    this.load.image('decal-vortex-f7', '/game/fx/decal-vortex-f7.webp')
    this.load.image('proj-enemy-ember', '/game/fx/proj-enemy-ember.webp')
    this.load.image('proj-waste-f7', '/game/fx/proj-waste-f7.webp')
    this.load.image('proj-lance-f8', '/game/fx/proj-lance-f8.webp')
    this.load.image('tex-fog-wisps', '/game/textures/fog-wisps.webp')
    this.load.image('shmup-fx-bomb-seal', '/game/shmup/shmup-fx-bomb-seal.webp')
    this.load.image('shmup-fx-skill-beam', '/game/shmup/shmup-fx-skill-beam.webp')
    this.load.image('shmup-fx-rift', '/game/shmup/shmup-fx-rift.webp')
    this.load.image('shmup-fx-loopgate', '/game/shmup/shmup-fx-loopgate.webp')
    this.load.spritesheet('shmup-fx-explosion', '/game/shmup/shmup-fx-explosion.webp', {
      frameWidth: 256,
      frameHeight: 256,
    })
  }

  private ensureProceduralFxTextures(): void {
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
    if (!this.textures.exists('fx-ring-brush')) {
      const c = document.createElement('canvas')
      c.width = 256
      c.height = 256
      const ctx = c.getContext('2d')!
      const halo = ctx.createRadialGradient(128, 128, 72, 128, 128, 122)
      halo.addColorStop(0, 'rgba(255,255,255,0)')
      halo.addColorStop(0.55, 'rgba(255,255,255,0.28)')
      halo.addColorStop(0.75, 'rgba(255,255,255,0.16)')
      halo.addColorStop(1, 'rgba(255,255,255,0)')
      ctx.fillStyle = halo
      ctx.fillRect(0, 0, 256, 256)
      ctx.lineCap = 'round'
      for (let pass = 0; pass < 3; pass++) {
        const segs = 14
        for (let s = 0; s < segs; s++) {
          const a0 = (Math.PI * 2 * s) / segs + pass * 0.14
          const a1 = a0 + ((Math.PI * 2) / segs) * (0.72 + (s % 3) * 0.11)
          const r = 98 + (pass - 1) * 4 + Math.sin(s * 2.1 + pass) * 2.2
          ctx.strokeStyle = pass === 1 ? 'rgba(255,255,255,0.88)' : 'rgba(255,255,255,0.34)'
          ctx.lineWidth = pass === 1 ? 5.5 + (s % 2) * 2 : 10
          ctx.beginPath()
          ctx.arc(128, 128, r, a0, a1)
          ctx.stroke()
        }
      }
      this.textures.addCanvas('fx-ring-brush', c)
    }
  }

  create(): void {
    this.ensureProceduralFxTextures()
    const initial = roomToFloor(this.cfg.startRoom ?? ACT2_FIRST_ROOM)
    this.heroMaxHp = Math.max(100, this.cfg.profile.max_hp)
    this.heroHp = this.heroMaxHp
    this.bombs = 2
    this.powerLevel = initial.atBoss ? 3 : initial.floor >= 8 ? 2 : 1
    this.powerXp = 0
    this.wingmanCount = initial.atBoss || initial.floor >= 9 ? 2 : 1
    this.runEnded = false
    this.runElapsed = 0
    this.kills = 0
    this.dashCd = 0
    this.dashTimer = 0
    this.parryCd = 0
    this.parryWindow = 0
    this.parryOvercharge = 0
    this.hyperGauge = 0
    this.hyperTimer = 0
    this.subCd = 0
    this.bombCd = 0
    this.iFrame = 0

    this.bgTile = this.add.tileSprite(W / 2, H / 2, W, H, 'shmup-bg-f7').setDepth(0)
    this.mistTile = this.add.tileSprite(W / 2, H / 2, W, H, 'tex-fog-wisps').setDepth(2).setAlpha(0.14)
    this.gimmickGfx = this.add.graphics().setDepth(9)
    this.cloudTile = this.add.tileSprite(W / 2, H / 2, W, H, 'tex-fog-wisps').setDepth(12).setAlpha(0.08).setTint(0xcbd5e1)

    this.speedLines = []
    for (let i = 0; i < 14; i++) {
      const sx = Math.random() * W
      const sy = Math.random() * H
      const len = 36 + Math.random() * 44
      const obj = this.add.rectangle(sx, sy, 1.5, len, 0xe2e8f0, 0.14).setDepth(13)
      this.speedLines.push({ obj, x: sx, y: sy, vy: 680 + Math.random() * 340 })
    }

    this.motes = []
    for (let i = 0; i < 28; i++) {
      const mx = Math.random() * W
      const my = Math.random() * H
      const obj = this.add.circle(mx, my, i % 3 !== 0 ? 1.8 : 2.2, 0x38bdf8, 0.38).setDepth(3)
      this.motes.push({ obj, x: mx, y: my, vy: 140 + Math.random() * 190, phase: Math.random() * Math.PI * 2 })
    }

    if (!this.anims.exists('hero-shmup-flap')) {
      this.anims.create({
        key: 'hero-shmup-flap',
        frames: this.anims.generateFrameNumbers('shmup-hero-fly', { start: 0, end: 3 }),
        frameRate: 12,
        repeat: -1,
      })
    }
    if (!this.anims.exists('shmup-explode')) {
      this.anims.create({
        key: 'shmup-explode',
        frames: this.anims.generateFrameNumbers('shmup-fx-explosion', { start: 0, end: 3 }),
        frameRate: 16,
        repeat: 0,
      })
    }

    this.tetherGfx = this.add.graphics().setDepth(14)
    this.laserGfx = this.add.graphics().setDepth(24)

    this.heroShadow = this.add
      .image(this.heroX + 20, this.heroY + 26, 'shmup-hero-fly', 0)
      .setScale(0.26)
      .setTint(0x000000)
      .setAlpha(0.34)
      .setDepth(5)

    this.heroGlow = this.add
      .image(this.heroX, this.heroY, 'fx-glow')
      .setDepth(18)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf5c542)
      .setScale(0.88)
      .setAlpha(0.22)

    this.hero = this.add.sprite(this.heroX, this.heroY, 'shmup-hero-fly', 0).setScale(0.3).setDepth(20)
    this.hero.play('hero-shmup-flap')

    this.hitboxDot = this.add
      .circle(this.heroX, this.heroY + 3, 5, 0x38bdf8, 0.95)
      .setStrokeStyle(2, 0xfef08a, 1)
      .setDepth(32)
      .setVisible(false)

    this.parryGfx = this.add.graphics().setDepth(31)
    this.hpBarGfx = this.add.graphics().setDepth(29)

    this.wingmen = [0, 1].map((idx) =>
      this.add
        .image(this.heroX + (idx === 0 ? -48 : 48), this.heroY + 10, 'shmup-wingman')
        .setScale(0.17)
        .setDepth(19)
        .setVisible(idx < this.wingmanCount)
    )

    const kb = this.input.keyboard!
    this.keys = kb.addKeys({
      w: Phaser.Input.Keyboard.KeyCodes.W,
      a: Phaser.Input.Keyboard.KeyCodes.A,
      s: Phaser.Input.Keyboard.KeyCodes.S,
      d: Phaser.Input.Keyboard.KeyCodes.D,
      up: Phaser.Input.Keyboard.KeyCodes.UP,
      left: Phaser.Input.Keyboard.KeyCodes.LEFT,
      down: Phaser.Input.Keyboard.KeyCodes.DOWN,
      right: Phaser.Input.Keyboard.KeyCodes.RIGHT,
      shift: Phaser.Input.Keyboard.KeyCodes.SHIFT,
      space: Phaser.Input.Keyboard.KeyCodes.SPACE,
      r: Phaser.Input.Keyboard.KeyCodes.R,
      f: Phaser.Input.Keyboard.KeyCodes.F,
      e: Phaser.Input.Keyboard.KeyCodes.E,
      q: Phaser.Input.Keyboard.KeyCodes.Q,
    }) as Record<string, Phaser.Input.Keyboard.Key>

    this.keys.q.on('down', () => {
      this.autoFire = !this.autoFire
      this.spawnToast(this.heroX, this.heroY - 40, this.autoFire ? '자동사격 ON' : '자동사격 OFF', '#fde047')
    })

    this.events.once('shutdown', () => this.clearAllEntities())
    this.events.once('destroy', () => this.clearAllEntities())

    this.startFloor(initial.floor, initial.atBoss, !initial.atBoss)
  }

  private applyFloorTheme(floor: ShmupFloor): void {
    const t = FLOOR_THEME[floor]
    this.bgTile.setTexture(t.bgKey).clearTint()
    this.mistTile.setTint(t.mistTint)
    this.cloudTile.setTint(t.mote1)
    this.motes.forEach((m, i) => {
      m.obj.setFillStyle(i % 3 !== 0 ? t.mote1 : t.mote2, i % 3 !== 0 ? 0.36 : 0.44)
    })
  }

  private showBossWarningBanner(bossName: string): void {
    this.warningContainer?.destroy()
    const strip = this.add.rectangle(W / 2, H / 2 - 40, W, 92, 0x0a0408, 0.72)
    const topLine = this.add.rectangle(W / 2, H / 2 - 86, W, 4, 0xff2a3c, 0.95)
    const botLine = this.add.rectangle(W / 2, H / 2 + 6, W, 4, 0xff2a3c, 0.95)
    const label = this.add
      .text(W / 2, H / 2 - 42, `WARNING  //  ${bossName}`, {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '34px',
        fontStyle: 'bold',
        color: '#ff4d5a',
        stroke: '#05070c',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
    const c = this.add.container(0, 0, [strip, topLine, botLine, label]).setDepth(45).setAlpha(0)
    this.warningContainer = c
    this.tweens.add({
      targets: c,
      alpha: 1,
      duration: 240,
      yoyo: true,
      repeat: 2,
      hold: 260,
      onComplete: () => {
        c.destroy()
        if (this.warningContainer === c) this.warningContainer = undefined
      },
    })
  }

  private startFloor(floor: ShmupFloor, atBoss: boolean, showOverlay: boolean): void {
    this.clearAllEntities()
    this.currentFloor = floor
    this.stageElapsed = 0
    this.waveIndex = 0
    this.bossActive = false
    this.bossDefeated = false
    this.bossDefeatTimer = 0
    this.laser = { phase: 'idle', timer: 0, angle: 0, hitCd: 0 }
    this.furnace = { phase: 'idle', timer: 0, hitCd: 0 }
    this.dive = { phase: 'idle', timer: 0, lockX: W / 2, hitDone: false }
    this.vortex = { phase: 'idle', timer: 6.5, x: W / 2, y: 360 }
    this.rift = { phase: 'idle', timer: 6.5, x: 64, y: 380, dirX: 1 }
    this.applyFloorTheme(floor)
    this.updateWingmanVisibility()

    if (atBoss) {
      this.floorIntroPaused = false
      setBgmTrack('boss_act2')
      this.spawnBossForFloor(floor)
    } else {
      setBgmTrack(FLOOR_THEME[floor].waveBgm)
      if (showOverlay) {
        this.floorIntroPaused = true
        this.bus.emit('floorTransition', { floor })
      } else {
        this.floorIntroPaused = false
        this.setBanner(`${FLOOR_THEME[floor].stageLabel} 돌파 개시!`, 2.4)
      }
    }
    this.emitHud()
  }

  applyBrandChoice(_choice: BrandChoice): void {}
  applyAct2Choice(_choice: Act2ChoiceCard): void {}

  resumeFromFloorTransition(): void {
    this.floorIntroPaused = false
    this.setBanner(`${FLOOR_THEME[this.currentFloor].stageLabel} — [SPACE] 대시 · [R] 폭탄 · [F] 패링`, 2.8)
    this.emitHud()
  }

  resumeFromControlsGuide(): void {
    this.guidePaused = false
  }

  jumpToRoom(roomNum: number): void {
    const dest = roomToFloor(roomNum)
    this.guidePaused = false
    this.runEnded = false
    this.heroHp = this.heroMaxHp
    this.bombs = 2
    this.powerLevel = dest.atBoss ? 3 : dest.floor >= 8 ? 2 : 1
    this.powerXp = 0
    this.wingmanCount = dest.atBoss || dest.floor >= 9 ? 2 : 1
    this.startFloor(dest.floor, dest.atBoss, false)
  }

  private clearAllEntities(): void {
    for (const e of this.enemies) {
      e.sprite.destroy()
      e.shadow?.destroy()
      e.glow?.destroy()
    }
    this.enemies = []
    this.warningContainer?.destroy()
    this.warningContainer = undefined
    this.vortex.sprite?.destroy()
    this.vortex.sprite = undefined
    this.rift.sprite?.destroy()
    this.rift.sprite = undefined
    this.loopGateSprite?.destroy()
    this.loopGateSprite = undefined
    for (const b of this.bullets) {
      b.sprite.destroy()
      b.glow?.destroy()
    }
    this.bullets = []
    for (const d of this.drops) {
      d.glow.destroy()
      d.sprite.destroy()
    }
    this.drops = []
    for (const sp of this.sparks) sp.obj.destroy()
    this.sparks = []
    this.parryGfx?.clear()
    this.tetherGfx?.clear()
    this.laserGfx?.clear()
    this.gimmickGfx?.clear()
    this.hpBarGfx?.clear()
  }

  private updateWingmanVisibility(): void {
    this.wingmen.forEach((wm, idx) => wm.setVisible(idx < this.wingmanCount))
  }

  private setBanner(text: string, sec: number): void {
    this.bossBanner = text
    this.bossBannerTimer = sec
  }

  private spawnSparks(x: number, y: number, count: number, color: number, speed = 260, size = 3.0): void {
    for (let i = 0; i < count; i++) {
      if (this.sparks.length >= 120) this.sparks.shift()?.obj.destroy()
      const ang = Math.random() * Math.PI * 2
      const spd = speed * (0.45 + Math.random() * 0.75)
      const obj = this.add.circle(x, y, size * (0.65 + Math.random() * 0.6), color, 0.95).setDepth(30)
      const maxLife = 0.16 + Math.random() * 0.2
      this.sparks.push({ obj, vx: Math.cos(ang) * spd, vy: Math.sin(ang) * spd, life: maxLife, maxLife })
    }
  }

  private spawnToast(x: number, y: number, text: string, color: string): void {
    const t = this.add
      .text(x, y, text, {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color,
        stroke: '#05070c',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(40)
    this.tweens.add({ targets: t, y: y - 42, alpha: 0, duration: 780, ease: 'Cubic.easeOut', onComplete: () => t.destroy() })
  }

  private spawnRing(x: number, y: number, tint: number, maxRadius: number, duration = 320): void {
    const ring = this.add
      .image(x, y, 'fx-ring-brush')
      .setDepth(28)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setScale(0.18)
      .setAlpha(0.88)
    this.tweens.add({
      targets: ring,
      scale: (maxRadius * 2.1) / 256,
      alpha: 0,
      duration,
      ease: 'Quad.easeOut',
      onComplete: () => ring.destroy(),
    })
  }

  private spawnExplosion(x: number, y: number, scale = 0.5): void {
    if (!this.textures.exists('shmup-fx-explosion')) return
    const spr = this.add.sprite(x, y, 'shmup-fx-explosion', 0).setDepth(30).setScale(scale)
    spr.once(Phaser.Animations.Events.ANIMATION_COMPLETE, () => spr.destroy())
    spr.play('shmup-explode')
  }

  private spawnFlash(x: number, y: number, tint: number, scale = 1.6, duration = 180): void {
    const f = this.add
      .image(x, y, 'fx-glow')
      .setDepth(29)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setScale(scale)
      .setAlpha(0.75)
    this.tweens.add({ targets: f, scale: scale * 1.45, alpha: 0, duration, onComplete: () => f.destroy() })
  }

  private spawnBullet(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      dmg: number
      fromEnemy: boolean
      tint: number
      radius?: number
      scale?: number
      pierce?: number
      homing?: boolean
      isParryTarget?: boolean
      loopSplit?: boolean
      texture?: string
      rotateToVel?: boolean
      rotOffset?: number
      useAddBlend?: boolean
      spin?: number
    }
  ): void {
    const tex = opts.texture ?? (opts.fromEnemy ? 'shmup-shot-enemy' : 'shmup-shot-main')
    const rotOffset = opts.rotOffset ?? (tex === 'shmup-shot-main' || tex === 'shmup-shot-missile' ? Math.PI / 2 : 0)
    const sprite = this.add
      .image(x, y, tex)
      .setDepth(opts.isParryTarget ? 27 : opts.fromEnemy ? 25 : 22)
      .setScale(opts.scale ?? (opts.fromEnemy ? 0.24 : 0.36))
    if (opts.rotateToVel) sprite.setRotation(Math.atan2(vy, vx) + rotOffset)
    const addBlend = opts.useAddBlend ?? tex === 'fx-glow'
    const keepNativeColor =
      tex === 'proj-enemy-ember' ||
      tex === 'shmup-shot-main' ||
      tex === 'shmup-shot-missile' ||
      tex === 'shmup-fx-skill-beam'
    if (!opts.isParryTarget && !keepNativeColor) {
      if (opts.tint !== 0xffffff) sprite.setTint(opts.tint)
      if (addBlend) sprite.setBlendMode(Phaser.BlendModes.ADD)
    }
    const glow = opts.isParryTarget
      ? this.add.image(x, y, 'fx-glow').setDepth(26).setBlendMode(Phaser.BlendModes.ADD).setTint(0xff2a3c).setScale(0.95).setAlpha(0.6)
      : !opts.fromEnemy && tex === 'shmup-shot-main'
        ? this.add.image(x, y, 'fx-glow').setDepth(21).setBlendMode(Phaser.BlendModes.ADD).setTint(opts.tint).setScale(0.36).setAlpha(0.24)
        : undefined
    this.bullets.push({
      sprite,
      glow,
      x,
      y,
      vx,
      vy,
      radius: opts.radius ?? (opts.fromEnemy ? 7 : 9),
      dmg: opts.dmg,
      fromEnemy: opts.fromEnemy,
      pierce: opts.pierce ?? 0,
      hitIds: new Set(),
      homing: opts.homing,
      isParryTarget: opts.isParryTarget,
      loopSplit: opts.loopSplit,
      rotateToVel: opts.rotateToVel,
      rotOffset,
      spin: opts.spin,
      life: 6.5,
    })
  }

  private spawnDrop(x: number, y: number, kind: DropKind): void {
    const colorMap: Record<DropKind, number> = { P: 0xf5c542, B: 0xf43f5e, S: 0x22d3ee, H: 0x4ade80 }
    const texMap: Record<DropKind, string> = { P: 'shmup-drop-p', B: 'shmup-drop-b', S: 'shmup-drop-s', H: 'shmup-drop-h' }
    const glow = this.add.image(x, y, 'fx-glow').setDepth(25).setBlendMode(Phaser.BlendModes.ADD).setTint(colorMap[kind]).setScale(0.82).setAlpha(0.52)
    const sprite = this.add.image(x, y, texMap[kind]).setDepth(26).setScale(0.4)
    this.drops.push({ kind, glow, sprite, x, y, vy: 118, life: 12 })
  }

  private spawnEnemy(
    kind: EnemyKind,
    x: number,
    y: number,
    opts?: { targetY?: number; vx?: number; vy?: number; wingSide?: -1 | 1; orbitIndex?: number; orbitCount?: number; parentId?: number }
  ): ShmupEnemy {
    const specs: Record<EnemyKind, { tex: string; hp: number; scale: number; radius: number; fire: number; tint?: number; glow?: number }> = {
      paper: { tex: 'shmup-f7-mob1', hp: 70, scale: 0.21, radius: 17, fire: 1.05 + Math.random() * 0.5 },
      can: { tex: 'shmup-f7-mob2', hp: 135, scale: 0.24, radius: 20, fire: 1.2 + Math.random() * 0.45 },
      mid: { tex: 'shmup-f7-mid', hp: 820, scale: 0.37, radius: 42, fire: 1.05, glow: 0xf59e0b },
      boss: { tex: 'shmup-f7-boss', hp: 7500, scale: 0.6, radius: 84, fire: 1.25, glow: 0xff5a1f },
      wing: { tex: 'shmup-f7-wing', hp: 2000, scale: 0.33, radius: 32, fire: 1.55 },
      cable: { tex: 'shmup-f8-mob1', hp: 96, scale: 0.21, radius: 18, fire: 0.95 + Math.random() * 0.4 },
      mineLayer: { tex: 'shmup-f8-mob2', hp: 160, scale: 0.24, radius: 20, fire: 1.7 },
      mine: { tex: 'proj-enemy-ember', hp: 56, scale: 0.4, radius: 17, fire: 2.6, tint: 0x22d3ee, glow: 0x22d3ee },
      cruiser: { tex: 'shmup-f8-mid', hp: 1050, scale: 0.37, radius: 42, fire: 1.0, glow: 0x2dd4bf },
      boss8: { tex: 'shmup-f8-boss', hp: 9500, scale: 0.62, radius: 86, fire: 1.15, glow: 0x22d3ee },
      anchor: { tex: 'shmup-f8-anchor', hp: 1800, scale: 0.31, radius: 30, fire: 1.65, glow: 0xff2a3c },
      saw: { tex: 'shmup-f9-mob1', hp: 110, scale: 0.21, radius: 18, fire: 0.9 + Math.random() * 0.4 },
      fork: { tex: 'shmup-f9-mob2', hp: 185, scale: 0.24, radius: 21, fire: 1.3 },
      forkMini: { tex: 'shmup-f9-mob1', hp: 58, scale: 0.16, radius: 14, fire: 1.15, tint: 0xf472b6 },
      frigate: { tex: 'shmup-f9-mid', hp: 1250, scale: 0.38, radius: 44, fire: 0.95, glow: 0xc084fc },
      boss9: { tex: 'shmup-f9-boss', hp: 12000, scale: 0.64, radius: 88, fire: 1.1, glow: 0xf43f5e },
      node: { tex: 'shmup-f9-node', hp: 2200, scale: 0.32, radius: 32, fire: 1.45, glow: 0xa855f7 },
    }
    const spec = specs[kind]
    const hardMult = this.cfg.karmaHardMode ? 1.3 : 1
    const maxHp = Math.round(spec.hp * hardMult)
    const sprite = this.add.image(x, y, spec.tex).setScale(spec.scale).setDepth(kind === 'boss' || kind === 'boss8' || kind === 'boss9' ? 16 : 18)
    if (spec.tint !== undefined) sprite.setTint(spec.tint)
    if (kind === 'wing' && opts?.wingSide === 1) sprite.setFlipX(true)
    const shadow =
      kind !== 'mine'
        ? this.add.image(x + 20, y + 26, spec.tex).setScale(spec.scale * 0.85).setTint(0x000000).setAlpha(0.32).setDepth(5)
        : undefined
    if (shadow && kind === 'wing' && opts?.wingSide === 1) shadow.setFlipX(true)
    const glow =
      spec.glow !== undefined
        ? this.add
            .image(x, y, 'fx-glow')
            .setDepth(15)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(spec.glow)
            .setScale(kind.startsWith('boss') ? 2.5 : kind === 'mine' ? 0.82 : 1.15)
            .setAlpha(0.24)
        : undefined
    const enemy: ShmupEnemy = {
      id: this.nextEnemyId++,
      kind,
      sprite,
      shadow,
      glow,
      x,
      y,
      vx: opts?.vx ?? 0,
      vy: opts?.vy ?? 0,
      hp: maxHp,
      maxHp,
      radius: spec.radius,
      fireTimer: spec.fire,
      age: 0,
      baseX: x,
      targetY: opts?.targetY ?? 175,
      wingSide: opts?.wingSide,
      orbitIndex: opts?.orbitIndex,
      orbitCount: opts?.orbitCount,
      parentId: opts?.parentId,
      patternStep: 0,
      groggyTimer: 0,
      baseTint: spec.tint ?? null,
      baseScale: spec.scale,
      recoilY: 0,
      hitFlash: 0,
      dead: false,
    }
    this.enemies.push(enemy)
    return enemy
  }

  private isMainBoss(e: ShmupEnemy): boolean {
    return e.kind === 'boss' || e.kind === 'boss8' || e.kind === 'boss9'
  }

  private isSubPart(e: ShmupEnemy): boolean {
    return e.kind === 'wing' || e.kind === 'anchor' || e.kind === 'node'
  }

  private spawnBossForFloor(floor: ShmupFloor): void {
    this.bossActive = true
    playSound('gong')
    this.cameras.main.shake(320, 0.012)
    this.showBossWarningBanner(FLOOR_THEME[floor].bossName)
    if (floor === 7) {
      this.setBanner('⚠ WARNING — 「가비지 집행관 Mk.II」 · 양 날개 포대 파괴!', 3.2)
      const boss = this.spawnEnemy('boss', W / 2, -150, { targetY: 168 })
      this.spawnEnemy('wing', W / 2 - 136, -132, { wingSide: -1, parentId: boss.id })
      this.spawnEnemy('wing', W / 2 + 136, -132, { wingSide: 1, parentId: boss.id })
    } else if (floor === 8) {
      this.setBanner('⚠ WARNING — 「댕글링 포인터 전함」 · 앵커 3기 파괴!', 3.2)
      const boss = this.spawnEnemy('boss8', W / 2, -150, { targetY: 165 })
      for (let i = 0; i < 3; i++) this.spawnEnemy('anchor', W / 2, -100, { orbitIndex: i, orbitCount: 3, parentId: boss.id })
    } else {
      this.setBanner('⚠ WARNING — 「데드락 오버로드 전함」 · 십자 레이저 주의!', 3.2)
      const boss = this.spawnEnemy('boss9', W / 2, -150, { targetY: 165 })
      for (let i = 0; i < 2; i++) this.spawnEnemy('node', W / 2, -100, { orbitIndex: i, orbitCount: 2, parentId: boss.id })
      this.laser = { phase: 'idle', timer: 3.4, angle: 0, hitCd: 0 }
    }
  }

  private triggerDash(ix: number, iy: number): void {
    if (this.dashCd > 0 || this.dashTimer > 0) return
    this.dashCd = this.dashCdMax
    this.dashTimer = 0.22
    this.iFrame = Math.max(this.iFrame, 0.34)
    if (ix !== 0 || iy !== 0) {
      this.dashDirX = ix
      this.dashDirY = iy
    } else {
      this.dashDirX = 0
      this.dashDirY = -1
    }
    this.spawnRing(this.heroX, this.heroY, 0x38bdf8, 66, 220)
    playSound('dash')
  }

  private triggerBomb(): void {
    if (this.bombs <= 0 || this.bombCd > 0) return
    this.bombs -= 1
    this.bombCd = 1.6
    this.iFrame = Math.max(this.iFrame, 1.65)
    playSound('gong')
    this.cameras.main.shake(320, 0.018)
    this.spawnFlash(this.heroX, this.heroY, 0xf5c542, 6.2, 480)
    this.spawnRing(this.heroX, this.heroY, 0xfde047, 560, 520)
    this.spawnRing(this.heroX, this.heroY, 0x38bdf8, 420, 440)
    if (this.textures.exists('shmup-fx-bomb-seal')) {
      const seal = this.add
        .image(W / 2, H / 2, 'shmup-fx-bomb-seal')
        .setDepth(35)
        .setScale(0.2)
        .setAlpha(0.95)
      this.tweens.add({
        targets: seal,
        scale: 1.7,
        alpha: 0,
        rotation: 0.8,
        duration: 760,
        ease: 'Cubic.easeOut',
        onComplete: () => seal.destroy(),
      })
    }
    this.spawnToast(this.heroX, this.heroY - 56, '404 전화면 폭탄!', '#fde047')
    this.clearEnemyBulletsWithFlash()
    for (const e of [...this.enemies]) {
      if (!e.dead) this.damageEnemy(e, 300)
    }
    this.emitHud()
  }

  private triggerParry(): void {
    if (this.parryCd > 0 || this.parryWindow > 0) return
    this.parryCd = this.parryCdMax
    this.parryWindow = 0.3
  }

  private triggerSubBurst(): void {
    if (this.subCd > 0) return
    this.subCd = this.subCdMax
    playSound('soul')
    this.spawnRing(this.heroX, this.heroY, 0x22d3ee, 118)
    this.spawnBullet(this.heroX, this.heroY - 28, 0, -780, {
      dmg: 165,
      fromEnemy: false,
      texture: 'shmup-fx-skill-beam',
      tint: 0xffffff,
      scale: 0.62,
      radius: 72,
      pierce: 99,
      rotateToVel: true,
      rotOffset: Math.PI / 2,
    })
    for (const off of [-0.46, -0.22, 0.22, 0.46]) {
      const ang = -Math.PI / 2 + off
      this.spawnBullet(this.heroX, this.heroY - 18, Math.cos(ang) * 720, Math.sin(ang) * 720, {
        dmg: 36,
        fromEnemy: false,
        texture: 'shmup-shot-missile',
        tint: 0xffffff,
        scale: 0.42,
        radius: 12,
        homing: true,
        pierce: 1,
        rotateToVel: true,
      })
    }
    this.spawnToast(this.heroX, this.heroY - 46, '영혼기 관통 파동!', '#67e8f9')
  }

  private firePlayerGuns(): void {
    const dmgMult = (this.parryOvercharge > 0 ? 1.2 : 1.0) * (this.hyperTimer > 0 ? 1.25 : 1.0)
    const rateMult = (this.parryOvercharge > 0 ? 1.3 : 1.0) * (this.hyperTimer > 0 ? 1.35 : 1.0)
    const baseCd = this.powerLevel >= 3 ? 0.115 : 0.135
    this.fireCd = baseCd / rateMult
    const y = this.heroY - 22
    if (this.powerLevel === 1) {
      this.spawnBullet(this.heroX - 11, y, 0, -960, { dmg: Math.round(20 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: 0xf5c542, scale: 0.34, radius: 9, rotateToVel: true })
      this.spawnBullet(this.heroX + 11, y, 0, -960, { dmg: Math.round(20 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: 0xf5c542, scale: 0.34, radius: 9, rotateToVel: true })
    } else if (this.powerLevel === 2) {
      for (const ox of [-13, 13]) {
        this.spawnBullet(this.heroX + ox, y, 0, -980, { dmg: Math.round(19 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: 0xf5c542, scale: 0.36, radius: 9, rotateToVel: true })
      }
      this.spawnBullet(this.heroX - 24, y + 6, -150, -920, { dmg: Math.round(16 * dmgMult), fromEnemy: false, texture: 'shmup-shot-missile', tint: 0xffffff, scale: 0.34, radius: 9, rotateToVel: true })
      this.spawnBullet(this.heroX + 24, y + 6, 150, -920, { dmg: Math.round(16 * dmgMult), fromEnemy: false, texture: 'shmup-shot-missile', tint: 0xffffff, scale: 0.34, radius: 9, rotateToVel: true })
    } else if (this.powerLevel === 3) {
      for (const ox of [-16, 0, 16]) {
        this.spawnBullet(this.heroX + ox, y, 0, -1020, { dmg: Math.round(20 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: 0xfde047, scale: 0.38, radius: 10, rotateToVel: true })
      }
      this.spawnBullet(this.heroX - 28, y + 6, -190, -930, { dmg: Math.round(17 * dmgMult), fromEnemy: false, texture: 'shmup-shot-missile', tint: 0xffffff, scale: 0.36, radius: 9, rotateToVel: true })
      this.spawnBullet(this.heroX + 28, y + 6, 190, -930, { dmg: Math.round(17 * dmgMult), fromEnemy: false, texture: 'shmup-shot-missile', tint: 0xffffff, scale: 0.36, radius: 9, rotateToVel: true })
    } else {
      const specs = [
        { ox: -30, vx: -220, tex: 'shmup-shot-missile', tint: 0xffffff, sc: 0.38 },
        { ox: -15, vx: -65, tex: 'shmup-shot-main', tint: 0xfde047, sc: 0.39 },
        { ox: 0, vx: 0, tex: 'shmup-shot-main', tint: 0xfde047, sc: 0.42 },
        { ox: 15, vx: 65, tex: 'shmup-shot-main', tint: 0xfde047, sc: 0.39 },
        { ox: 30, vx: 220, tex: 'shmup-shot-missile', tint: 0xffffff, sc: 0.38 },
      ]
      for (const sp of specs) {
        this.spawnBullet(this.heroX + sp.ox, y, sp.vx, -1050, {
          dmg: Math.round(21 * dmgMult),
          fromEnemy: false,
          texture: sp.tex,
          tint: sp.tint,
          scale: sp.sc,
          radius: 10,
          pierce: 1,
          rotateToVel: true,
        })
      }
    }
    playSound('throw')
  }

  private damageHero(dmg: number): void {
    if (this.iFrame > 0 || this.runEnded || this.bossDefeated) return
    const scaled = Math.round(dmg * (this.cfg.karmaHardMode ? 1.25 : 1))
    this.heroHp = Math.max(0, this.heroHp - scaled)
    this.iFrame = 1.15
    this.hitstop = 0.06
    this.cameras.main.shake(200, 0.012)
    this.spawnRing(this.heroX, this.heroY, 0xe63946, 72)
    this.spawnToast(this.heroX, this.heroY - 38, `-${scaled}`, '#ff6b6b')
    playSound('hit')
    if (this.heroHp <= 0) this.finishRun(false)
    this.emitHud()
  }

  private clearEnemyBulletsWithFlash(): void {
    for (let i = this.bullets.length - 1; i >= 0; i--) {
      if (!this.bullets[i].fromEnemy) continue
      this.spawnFlash(this.bullets[i].x, this.bullets[i].y, 0xfde047, 0.45, 150)
      this.bullets[i].sprite.destroy()
      this.bullets[i].glow?.destroy()
      this.bullets.splice(i, 1)
    }
  }

  private damageEnemy(e: ShmupEnemy, rawDmg: number, hitX?: number, hitY?: number, isReflectedHit = false): void {
    if (e.dead) return
    let dmg = rawDmg
    if (this.isMainBoss(e)) {
      if (e.groggyTimer > 0) dmg = Math.round(dmg * 1.35)
      else if (this.enemies.some((o) => this.isSubPart(o) && !o.dead)) {
        dmg = Math.max(1, Math.round(dmg * (e.kind === 'boss' ? 0.4 : 0.35)))
      }
      if (isReflectedHit) {
        if (e.kind === 'boss' && this.furnace.phase !== 'idle') {
          this.furnace.phase = 'idle'
          this.furnace.timer = 4.8
          e.groggyTimer = 1.8
          dmg = Math.max(dmg, 550)
          this.setBanner('⚡ 용광로 빔 캔슬! 1.8초 그로기!', 2.0)
        } else if (e.kind === 'boss9' && this.laser.phase !== 'idle') {
          this.laser.phase = 'idle'
          this.laser.timer = 5.2
          e.groggyTimer = 2.5
          dmg = Math.max(dmg, 600)
          this.setBanner('⚡ 십자 레이저 캔슬! 2.5초 그로기!', 2.0)
        }
      }
    }

    e.hp = Math.max(0, e.hp - dmg)
    e.hitFlash = 0.065
    e.recoilY = this.isMainBoss(e) ? -3.5 : this.isSubPart(e) || e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate' ? -5 : -6.5
    e.sprite.setScale(e.baseScale * 1.07, e.baseScale * 0.93)
    e.sprite.setTintFill(0xffffff)

    const sx = hitX ?? e.x
    const sy = hitY ?? e.y
    this.spawnSparks(sx, sy, dmg >= 50 ? 6 : 3, dmg >= 50 ? 0xfde047 : 0x67e8f9, dmg >= 50 ? 300 : 200, dmg >= 50 ? 3.5 : 2.4)
    if (this.hitSfxCd <= 0) {
      this.hitSfxCd = 0.065
      playSound('hit')
    }
    this.dmgTextTick += 1
    if (dmg >= 55 || ((this.isMainBoss(e) || this.isSubPart(e) || e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate') && this.dmgTextTick % 4 === 0)) {
      this.spawnToast(sx + (Math.random() - 0.5) * 20, sy - 16, `${dmg}`, dmg >= 55 ? '#fde047' : '#ffffff')
    }

    if (e.hp > 0) return

    e.dead = true
    this.kills += 1
    e.sprite.destroy()
    e.shadow?.destroy()
    e.glow?.destroy()

    if (e.kind === 'fork') {
      this.spawnEnemy('forkMini', e.x - 24, e.y, { vx: -75, vy: 155 })
      this.spawnEnemy('forkMini', e.x + 24, e.y, { vx: 75, vy: 155 })
    }

    if (e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate') {
      this.hitstop = 0.075
      this.cameras.main.shake(220, 0.012)
      this.spawnExplosion(e.x, e.y, 0.85)
      this.spawnSparks(e.x, e.y, 18, 0xff9f1c, 420, 4.4)
      this.spawnFlash(e.x, e.y, 0xff5a1f, 3.0, 360)
      this.spawnRing(e.x, e.y, 0xfde047, 130)
      playSound('clear')
      this.spawnDrop(e.x - 26, e.y, 'P')
      this.spawnDrop(e.x + 26, e.y, this.wingmanCount < 2 ? 'S' : e.kind === 'frigate' ? 'H' : 'B')
    } else if (this.isSubPart(e)) {
      this.hitstop = 0.12
      this.cameras.main.shake(300, 0.015)
      this.spawnExplosion(e.x, e.y, 0.95)
      this.spawnSparks(e.x, e.y, 22, 0xfde047, 460, 4.8)
      this.spawnFlash(e.x, e.y, 0xfde047, 3.8, 420)
      this.spawnRing(e.x, e.y, 0xfde047, 190)
      this.clearEnemyBulletsWithFlash()
      this.spawnDrop(e.x, e.y, this.powerLevel < 4 ? 'P' : 'B')
      const left = this.enemies.filter((o) => this.isSubPart(o) && !o.dead).length
      this.setBanner(left === 0 ? '💥 모든 방어 파츠 파괴! 코어 노출 — 폭딜 찬스!' : `💥 파츠 파괴! 탄막 소거! (잔여 ${left})`, 2.6)
      playSound('gong')
    } else if (this.isMainBoss(e)) {
      this.bossDefeated = true
      this.bossDefeatTimer = 1.35
      this.iFrame = 99
      this.laser.phase = 'idle'
      this.furnace.phase = 'idle'
      this.dive.phase = 'idle'
      this.setBanner(`💥 ${FLOOR_THEME[this.currentFloor].bossName} 격침!`, 3.0)
      this.clearEnemyBulletsWithFlash()
      for (const s of this.enemies) {
        if (this.isSubPart(s) && !s.dead) {
          s.dead = true
          s.sprite.destroy()
          s.shadow?.destroy()
          s.glow?.destroy()
        }
      }
      this.cameras.main.shake(500, 0.018)
      this.spawnExplosion(e.x, e.y, 1.4)
      this.spawnFlash(e.x, e.y, 0xfde047, 5.5, 580)
      this.spawnRing(e.x, e.y, 0xff5a1f, 360, 560)
      playSound('clear')
    } else {
      playSound('kill')
      this.cameras.main.shake(65, 0.004)
      this.spawnExplosion(e.x, e.y, 0.42)
      this.spawnSparks(e.x, e.y, 9, 0xfde047, 320, 3.4)
      this.spawnFlash(e.x, e.y, 0xf59e0b, 1.35, 200)
      this.spawnRing(e.x, e.y, 0x38bdf8, 48)
      if (e.kind !== 'mine' && e.kind !== 'forkMini' && Math.random() < 0.05) {
        this.spawnDrop(e.x, e.y, Math.random() < 0.7 ? 'P' : 'H')
      }
    }
  }

  private findNearestTarget(x: number, y: number): ShmupEnemy | null {
    let best: ShmupEnemy | null = null
    let bestD = Infinity
    for (const e of this.enemies) {
      if (e.dead || e.y < -30 || e.y > H + 20) continue
      const d = Math.hypot(e.x - x, e.y - y)
      if (d < bestD) {
        bestD = d
        best = e
      }
    }
    return best
  }

  private updateFieldGimmicks(dt: number, nowSec: number): void {
    this.gimmickGfx.clear()

    // Floor 7: Periodic Drain Vortex (pulls hero unless dashing!)
    if (this.currentFloor === 7) {
      this.vortex.timer -= dt
      if (this.vortex.phase === 'idle') {
        if (this.vortex.timer <= 0) {
          this.vortex.phase = 'warn'
          this.vortex.timer = 1.0
          this.vortex.x = 340 + Math.random() * 600
          this.vortex.y = 260 + Math.random() * 220
          this.vortex.sprite?.destroy()
          this.vortex.sprite = this.add.image(this.vortex.x, this.vortex.y, 'decal-vortex-f7').setDepth(8).setDisplaySize(220, 220).setAlpha(0.18)
          this.setBanner('⚠ 배수구 소용돌이 예고! ([SPACE] 대시 탈출)', 1.5)
        }
      } else if (this.vortex.phase === 'warn') {
        this.vortex.sprite?.setRotation(nowSec * 1.6).setAlpha(0.22 + Math.sin(nowSec * 18) * 0.1)
        this.gimmickGfx.lineStyle(3, 0x38bdf8, 0.55).strokeCircle(this.vortex.x, this.vortex.y, 110)
        if (this.vortex.timer <= 0) {
          this.vortex.phase = 'active'
          this.vortex.timer = 4.5
        }
      } else {
        this.vortex.sprite?.setRotation(nowSec * 3.8).setAlpha(0.55)
        this.gimmickGfx.lineStyle(3, 0x38bdf8, 0.65).strokeCircle(this.vortex.x, this.vortex.y, 105)
        if (this.dashTimer <= 0) {
          const dx = this.vortex.x - this.heroX
          const dy = this.vortex.y - this.heroY
          const dist = Math.hypot(dx, dy)
          if (dist > 10 && dist < 440) {
            const pull = 155 * (0.5 + 0.5 * (1 - dist / 440))
            this.heroX += (dx / dist) * pull * dt
            this.heroY += (dy / dist) * pull * dt
          }
        }
        if (this.vortex.timer <= 0) {
          this.vortex.phase = 'idle'
          this.vortex.timer = 11.5
          this.vortex.sprite?.destroy()
          this.vortex.sprite = undefined
        }
      }
      return
    }

    // Floor 8: Lateral Glitch Rifts (fires flank bullets every 10s)
    if (this.currentFloor === 8) {
      this.rift.timer -= dt
      if (this.rift.phase === 'idle') {
        if (this.rift.timer <= 0) {
          this.rift.phase = 'warn'
          this.rift.timer = 1.0
          this.rift.dirX = Math.random() < 0.5 ? 1 : -1
          this.rift.x = this.rift.dirX === 1 ? 64 : W - 64
          this.rift.y = 260 + Math.random() * 280
          this.rift.sprite?.destroy()
          if (this.textures.exists('shmup-fx-rift')) {
            this.rift.sprite = this.add
              .image(this.rift.x, this.rift.y, 'shmup-fx-rift')
              .setDepth(14)
              .setScale(0.42)
              .setAlpha(0.88)
          }
        }
      } else {
        const pulse = 0.55 + Math.sin(nowSec * 24) * 0.35
        if (this.rift.sprite) {
          this.rift.sprite
            .setPosition(this.rift.x, this.rift.y)
            .setRotation(this.rift.sprite.rotation + dt * 2.2)
            .setScale(0.42 + Math.sin(nowSec * 20) * 0.06)
        } else {
          this.gimmickGfx.lineStyle(4, 0xff2a3c, pulse).strokeCircle(this.rift.x, this.rift.y, 34)
          this.gimmickGfx.lineStyle(3, 0x22d3ee, pulse).strokeCircle(this.rift.x, this.rift.y, 20)
        }
        if (this.rift.timer <= 0) {
          this.rift.phase = 'idle'
          this.rift.timer = 9.5
          if (this.rift.sprite) {
            const fading = this.rift.sprite
            this.rift.sprite = undefined
            this.tweens.add({
              targets: fading,
              scale: 0.72,
              alpha: 0,
              duration: 280,
              ease: 'Quad.easeOut',
              onComplete: () => fading.destroy(),
            })
          }
          const baseAng = this.rift.dirX === 1 ? 0 : Math.PI
          for (const off of [-0.26, 0, 0.26]) {
            this.spawnBullet(this.rift.x, this.rift.y, Math.cos(baseAng + off) * 320, Math.sin(baseAng + off) * 320, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0x22d3ee,
              scale: 0.25,
              radius: 7,
            })
          }
          this.spawnRing(this.rift.x, this.rift.y, 0x22d3ee, 64)
        }
      }
      return
    }

    // Floor 9: Drifting Loop Time Gate (splits enemy bullets passing through!)
    this.loopGate.x = W / 2 + Math.sin(nowSec * 0.52) * 360
    this.loopGate.y = 375 + Math.cos(nowSec * 0.78) * 36
    const gx = this.loopGate.x
    const gy = this.loopGate.y
    const gr = this.loopGate.r
    if (this.textures.exists('shmup-fx-loopgate')) {
      if (!this.loopGateSprite) {
        this.loopGateSprite = this.add.image(gx, gy, 'shmup-fx-loopgate').setDepth(9).setScale(0.56).setAlpha(0.92)
      }
      this.loopGateSprite.setPosition(gx, gy).setRotation(this.loopGateSprite.rotation + dt * 0.9)
    } else {
      this.gimmickGfx.lineStyle(7, 0xa855f7, 0.35 + Math.sin(nowSec * 6) * 0.12).strokeCircle(gx, gy, gr)
      this.gimmickGfx.lineStyle(2.5, 0xfde047, 0.85).strokeCircle(gx, gy, gr - 6)
      const tick = nowSec * 1.6
      for (let k = 0; k < 6; k++) {
        const a = tick + (Math.PI * 2 * k) / 6
        this.gimmickGfx.lineStyle(2, 0xe879f9, 0.7).lineBetween(gx + Math.cos(a) * (gr - 14), gy + Math.sin(a) * (gr - 14), gx + Math.cos(a) * (gr + 6), gy + Math.sin(a) * (gr + 6))
      }
    }
  }

  private updateStageWaves(dt: number): void {
    if (this.bossActive || this.bossDefeated) return
    this.stageElapsed += dt
    const alive = this.enemies.filter((e) => !e.dead).length

    if (this.currentFloor === 7) {
      if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
        this.waveIndex = 1
        this.setBanner('WAVE 1 — 임시파일 종이비행기 편대!', 2.0)
        for (let i = 0; i < 5; i++) {
          this.spawnEnemy('paper', 200 + i * 72, -60 - Math.abs(i - 2) * 58, { vy: 170, vx: 18 })
          this.spawnEnemy('paper', 1080 - i * 72, -200 - Math.abs(i - 2) * 58, { vy: 170, vx: -18 })
        }
      } else if (this.waveIndex === 1 && (this.stageElapsed >= 9.0 || alive === 0)) {
        this.waveIndex = 2
        this.setBanner('WAVE 2 — 녹슨 깡통 요격 편대!', 2.0)
        this.spawnEnemy('can', 240, -70, { targetY: 160 })
        this.spawnEnemy('can', 1040, -70, { targetY: 160 })
        this.spawnEnemy('can', 640, -140, { targetY: 130 })
        for (let i = 0; i < 4; i++) this.spawnEnemy('paper', 360 + i * 185, -240 - i * 35, { vy: 190 })
      } else if (this.waveIndex === 2 && (this.stageElapsed >= 18.0 || alive === 0)) {
        this.waveIndex = 3
        this.setBanner('⚠ 중형 압축 폭격기 출현!', 2.4)
        this.spawnEnemy('mid', 640, -120, { targetY: 165 })
        this.spawnEnemy('can', 220, -180, { targetY: 190 })
        this.spawnEnemy('can', 1060, -180, { targetY: 190 })
      } else if (this.waveIndex === 3 && (this.stageElapsed >= 29.0 || alive === 0)) {
        this.waveIndex = 4
        this.setBanner('FINAL WAVE — 전단 돌파!', 2.2)
        this.spawnEnemy('mid', 340, -110, { targetY: 170 })
        this.spawnEnemy('mid', 940, -110, { targetY: 170 })
        for (let i = 0; i < 6; i++) this.spawnEnemy('paper', 180 + i * 180, -240 - (i % 2) * 55, { vy: 200 })
      } else if (this.waveIndex === 4 && alive === 0) {
        this.waveIndex = 5
        setBgmTrack('boss_act2')
        this.spawnBossForFloor(7)
      }
      return
    }

    if (this.currentFloor === 8) {
      if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
        this.waveIndex = 1
        this.setBanner('WAVE 1 — 끊어진 케이블 요격기!', 2.0)
        for (let i = 0; i < 6; i++) this.spawnEnemy('cable', 180 + i * 180, -60 - (i % 2) * 80, { vy: 190, vx: i < 3 ? 42 : -42 })
      } else if (this.waveIndex === 1 && (this.stageElapsed >= 9.0 || alive === 0)) {
        this.waveIndex = 2
        this.setBanner('WAVE 2 — 누수 기뢰 부설선!', 2.2)
        this.spawnEnemy('mineLayer', 280, -80, { targetY: 155 })
        this.spawnEnemy('mineLayer', 640, -140, { targetY: 120 })
        this.spawnEnemy('mineLayer', 1000, -80, { targetY: 155 })
      } else if (this.waveIndex === 2 && (this.stageElapsed >= 19.0 || alive === 0)) {
        this.waveIndex = 3
        this.setBanner('⚠ 좀비 노드 순양함 출현!', 2.4)
        this.spawnEnemy('cruiser', 640, -120, { targetY: 165 })
        this.spawnEnemy('cable', 220, -120, { vy: 195, vx: 35 })
        this.spawnEnemy('cable', 1060, -120, { vy: 195, vx: -35 })
      } else if (this.waveIndex === 3 && (this.stageElapsed >= 30.0 || alive === 0)) {
        this.waveIndex = 4
        this.setBanner('FINAL WAVE — 성층권 차단망!', 2.2)
        this.spawnEnemy('cruiser', 340, -110, { targetY: 170 })
        this.spawnEnemy('cruiser', 940, -110, { targetY: 170 })
        this.spawnEnemy('mineLayer', 640, -170, { targetY: 135 })
      } else if (this.waveIndex === 4 && alive === 0) {
        this.waveIndex = 5
        setBgmTrack('boss_act2')
        this.spawnBossForFloor(8)
      }
      return
    }

    if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
      this.waveIndex = 1
      this.setBanner('WAVE 1 — 무한 회전 편대!', 2.0)
      for (let i = 0; i < 6; i++) this.spawnEnemy('saw', 190 + i * 175, -70 - Math.abs(i - 2.5) * 45, { vy: 175 })
    } else if (this.waveIndex === 1 && (this.stageElapsed >= 9.0 || alive === 0)) {
      this.waveIndex = 2
      this.setBanner('WAVE 2 — 포크 폭탄 분열기!', 2.2)
      this.spawnEnemy('fork', 300, -80, { targetY: 165 })
      this.spawnEnemy('fork', 640, -140, { targetY: 130 })
      this.spawnEnemy('fork', 980, -80, { targetY: 165 })
    } else if (this.waveIndex === 2 && (this.stageElapsed >= 19.0 || alive === 0)) {
      this.waveIndex = 3
      this.setBanner('⚠ 데드락 중형 호위함 출현!', 2.4)
      this.spawnEnemy('frigate', 640, -120, { targetY: 165 })
      this.spawnEnemy('fork', 250, -140, { targetY: 190 })
      this.spawnEnemy('fork', 1030, -140, { targetY: 190 })
    } else if (this.waveIndex === 3 && (this.stageElapsed >= 30.0 || alive === 0)) {
      this.waveIndex = 4
      this.setBanner('FINAL WAVE — 무한 루프 돌파!', 2.2)
      this.spawnEnemy('frigate', 340, -110, { targetY: 170 })
      this.spawnEnemy('frigate', 940, -110, { targetY: 170 })
      for (let i = 0; i < 4; i++) this.spawnEnemy('saw', 260 + i * 250, -210, { vy: 195 })
    } else if (this.waveIndex === 4 && alive === 0) {
      this.waveIndex = 5
      setBgmTrack('boss_act2')
      this.spawnBossForFloor(9)
    }
  }

  private updateEnemies(dt: number, nowSec: number): void {
    const mainBoss = this.enemies.find((e) => this.isMainBoss(e) && !e.dead)
    this.tetherGfx.clear()
    this.laserGfx.clear()

    for (const e of this.enemies) {
      if (e.dead) continue
      e.age += dt
      if (e.groggyTimer > 0) e.groggyTimer = Math.max(0, e.groggyTimer - dt)
      if (e.hitFlash > 0) {
        e.hitFlash -= dt
        if (e.hitFlash <= 0) {
          if (this.isMainBoss(e) && e.groggyTimer > 0) e.sprite.setTint(0xffe066)
          else if (this.isMainBoss(e) && e.isRage) e.sprite.setTint(0xff9a8b)
          else if (e.baseTint !== null) e.sprite.setTint(e.baseTint)
          else e.sprite.clearTint()
        }
      }

      if (e.kind === 'paper' || e.kind === 'cable' || e.kind === 'saw' || e.kind === 'forkMini') {
        const amp = e.kind === 'saw' ? 95 : 55
        e.x += (e.vx + Math.sin(e.age * (e.kind === 'saw' ? 4.2 : 3.1)) * amp) * dt
        e.y += e.vy * dt
        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y > 40 && e.y < 520) {
          e.fireTimer = e.kind === 'saw' ? 1.3 : 1.55
          const ang = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          this.spawnBullet(e.x, e.y + 14, Math.cos(ang) * 305, Math.sin(ang) * 305, {
            dmg: 12,
            fromEnemy: true,
            texture: 'shmup-shot-enemy',
            tint: e.kind === 'saw' ? 0xe879f9 : 0x7dd3fc,
            scale: 0.22,
            radius: 7,
          })
        }
        if (e.y > H + 80) {
          e.dead = true
          e.sprite.destroy()
          e.shadow?.destroy()
          continue
        }
      } else if (e.kind === 'can' || e.kind === 'fork') {
        if (e.y < e.targetY) e.y += 165 * dt
        else e.x = e.baseX + Math.sin(e.age * 1.6) * 95
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = 1.45
          const base = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          for (const off of [-0.24, 0, 0.24]) {
            this.spawnBullet(e.x, e.y + 18, Math.cos(base + off) * 315, Math.sin(base + off) * 315, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: e.kind === 'fork' ? 0xc084fc : 0xffffff,
              scale: 0.24,
              radius: 7,
            })
          }
        }
      } else if (e.kind === 'mineLayer') {
        if (e.y < e.targetY) e.y += 145 * dt
        else e.x = e.baseX + Math.sin(e.age * 1.2) * 110
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = 3.0
          this.spawnEnemy('mine', e.x, e.y + 22, { vy: 62 })
        }
      } else if (e.kind === 'mine') {
        e.y += e.vy * dt
        e.sprite.rotation += dt * 2.5
        e.fireTimer -= dt
        if (e.fireTimer <= 0 || e.y > H - 60) {
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI * 2 * k) / 6
            this.spawnBullet(e.x, e.y, Math.cos(ang) * 245, Math.sin(ang) * 245, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0x22d3ee,
              scale: 0.24,
              radius: 7,
            })
          }
          this.spawnRing(e.x, e.y, 0x22d3ee, 72)
          e.dead = true
          e.sprite.destroy()
          e.glow?.destroy()
          continue
        }
      } else if (e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate') {
        if (e.y < e.targetY) e.y += 110 * dt
        else e.x = e.baseX + Math.sin(e.age * 0.9) * 140
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = e.kind === 'frigate' ? 0.95 : 1.15
          e.patternStep += 1
          const count = e.kind === 'frigate' ? 9 : 7
          const mid = (count - 1) / 2
          for (let i = 0; i < count; i++) {
            const ang = Math.PI / 2 + (i - mid) * 0.2 + (e.patternStep % 2 === 0 ? 0.08 : -0.08)
            this.spawnBullet(e.x, e.y + 30, Math.cos(ang) * 290, Math.sin(ang) * 290, {
              dmg: 15,
              fromEnemy: true,
              texture: i % 2 === 0 ? 'proj-enemy-ember' : 'shmup-shot-enemy',
              tint: e.kind === 'cruiser' ? 0x2dd4bf : e.kind === 'frigate' ? 0xc084fc : 0xffffff,
              scale: i % 2 === 0 ? 0.28 : 0.25,
              radius: 8,
              spin: i % 2 === 0 ? 4 : 0,
            })
          }
        }
      } else if (this.isMainBoss(e)) {
        if (e.groggyTimer > 0) {
          e.sprite.setPosition(e.x, e.y + e.recoilY)
          e.shadow?.setPosition(e.x + 20, e.y + 26 + e.recoilY)
          e.glow?.setPosition(e.x, e.y + e.recoilY)
          continue
        }

        // Boss 8 Ramming Dive state machine
        if (e.kind === 'boss8' && this.dive.phase !== 'idle') {
          this.dive.timer -= dt
          if (this.dive.phase === 'warn') {
            this.laserGfx.fillStyle(0xff2a3c, 0.14 + Math.sin(nowSec * 24) * 0.06).fillRect(this.dive.lockX - 66, e.y, 132, H - e.y)
            this.laserGfx.lineStyle(3, 0xfde047, 0.85).strokeRect(this.dive.lockX - 66, e.y, 132, H - e.y)
            e.x += (this.dive.lockX - e.x) * Math.min(1, dt * 8)
            if (this.dive.timer <= 0) {
              this.dive.phase = 'dive'
              this.dive.hitDone = false
              playSound('gong')
            }
          } else if (this.dive.phase === 'dive') {
            e.y += 920 * dt
            if (!this.dive.hitDone && this.iFrame <= 0 && Math.hypot(this.heroX - e.x, this.heroY - e.y) <= 78) {
              this.dive.hitDone = true
              this.damageHero(24)
            }
            if (e.y >= 595) {
              this.cameras.main.shake(260, 0.015)
              this.spawnRing(e.x, e.y, 0x22d3ee, 190)
              for (let k = 0; k < 12; k++) {
                const ang = (Math.PI * 2 * k) / 12
                this.spawnBullet(e.x, e.y, Math.cos(ang) * 280, Math.sin(ang) * 280, {
                  dmg: 14,
                  fromEnemy: true,
                  texture: 'shmup-shot-enemy',
                  tint: 0x22d3ee,
                  scale: 0.25,
                  radius: 7,
                })
              }
              this.dive.phase = 'return'
            }
          } else {
            e.y -= 360 * dt
            if (e.y <= e.targetY) {
              e.y = e.targetY
              this.dive.phase = 'idle'
            }
          }
          e.sprite.setPosition(e.x, e.y + e.recoilY)
          e.shadow?.setPosition(e.x + 20, e.y + 26 + e.recoilY)
          e.glow?.setPosition(e.x, e.y + e.recoilY)
          continue
        }

        if (e.y < e.targetY) {
          e.y += 110 * dt
        } else {
          const strafeSpeed = e.isRage ? 0.85 : 0.55
          e.x = W / 2 + Math.sin(e.age * strafeSpeed) * 255
          e.y = e.targetY + Math.sin(e.age * 1.4) * 18
        }
        const subsAlive = this.enemies.some((o) => this.isSubPart(o) && !o.dead)
        if (!e.isRage && (!subsAlive || e.hp <= e.maxHp * 0.5)) {
          e.isRage = true
          e.sprite.setTint(0xff9a8b)
          this.setBanner(`🔥 ${FLOOR_THEME[this.currentFloor].bossRageName}! [F] 붉은 탄 반사!`, 2.6)
          playSound('gong')
          this.cameras.main.shake(260, 0.013)
        }

        // Boss 7 Phase 2: Furnace Vertical Sweep Beam
        if (e.kind === 'boss' && e.isRage && e.y >= e.targetY - 20 && this.furnace.phase !== 'idle') {
          this.furnace.timer -= dt
          if (this.furnace.phase === 'warn') {
            this.laserGfx.fillStyle(0xf59e0b, 0.16 + Math.sin(nowSec * 22) * 0.08).fillRect(e.x - 42, e.y + 52, 84, H - e.y)
            this.laserGfx.lineStyle(3, 0xfde047, 0.85).strokeRect(e.x - 42, e.y + 52, 84, H - e.y)
            if (this.furnace.timer <= 0) {
              this.furnace.phase = 'active'
              this.furnace.timer = 1.7
              playSound('gong')
              this.cameras.main.shake(200, 0.01)
            }
          } else {
            this.furnace.hitCd = Math.max(0, this.furnace.hitCd - dt)
            this.laserGfx.fillStyle(0xff4b2b, 0.42).fillRect(e.x - 46, e.y + 52, 92, H - e.y)
            this.laserGfx.fillStyle(0xfde047, 0.88).fillRect(e.x - 24, e.y + 52, 48, H - e.y)
            this.laserGfx.fillStyle(0xffffff, 0.95).fillRect(e.x - 9, e.y + 52, 18, H - e.y)
            if (this.furnace.hitCd <= 0 && this.heroY > e.y + 40 && Math.abs(this.heroX - e.x) <= 44) {
              this.furnace.hitCd = 0.4
              this.damageHero(20)
            }
            if (this.furnace.timer <= 0) this.furnace.phase = 'idle'
          }
        }

        // Boss 9 Rotating Cross-Laser
        if (e.kind === 'boss9' && e.y >= e.targetY - 20) {
          this.laser.timer -= dt
          if (this.laser.phase === 'idle' && this.laser.timer <= 0) {
            this.laser = { phase: 'warn', timer: 1.15, angle: nowSec * 0.5, hitCd: 0 }
            this.setBanner('⚠ 십자 레이저 예고! ([F] 반사로 캔슬 가능)', 1.5)
          } else if (this.laser.phase === 'warn') {
            for (let k = 0; k < 4; k++) {
              const ang = this.laser.angle + (Math.PI / 2) * k
              this.laserGfx.lineStyle(4, 0xfde047, 0.45 + Math.sin(nowSec * 30) * 0.25)
              this.laserGfx.lineBetween(e.x, e.y + 10, e.x + Math.cos(ang) * 980, e.y + 10 + Math.sin(ang) * 980)
            }
            if (this.laser.timer <= 0) {
              this.laser.phase = 'active'
              this.laser.timer = 1.1
              playSound('gong')
              this.cameras.main.shake(180, 0.008)
            }
          } else if (this.laser.phase === 'active') {
            this.laser.angle += dt * (e.isRage ? 0.55 : 0.4)
            this.laser.hitCd = Math.max(0, this.laser.hitCd - dt)
            for (let k = 0; k < 4; k++) {
              const ang = this.laser.angle + (Math.PI / 2) * k
              const ex = e.x + Math.cos(ang) * 980
              const ey = e.y + 10 + Math.sin(ang) * 980
              this.laserGfx.lineStyle(22, 0xa855f7, 0.35).lineBetween(e.x, e.y + 10, ex, ey)
              this.laserGfx.lineStyle(10, 0xff2a3c, 0.9).lineBetween(e.x, e.y + 10, ex, ey)
              this.laserGfx.lineStyle(4, 0xffffff, 0.95).lineBetween(e.x, e.y + 10, ex, ey)
              if (this.laser.hitCd <= 0 && distToSegment(this.heroX, this.heroY + 3, e.x, e.y + 10, ex, ey) <= 13) {
                this.laser.hitCd = 0.4
                this.damageHero(20)
              }
            }
            if (this.laser.timer <= 0) {
              this.laser.phase = 'idle'
              this.laser.timer = e.isRage ? 4.4 : 5.8
            }
          }
        }

        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y >= e.targetY - 20) {
          e.patternStep += 1
          const mod = e.patternStep % (e.isRage ? 4 : 3)
          if (mod === 3 && e.kind === 'boss' && this.furnace.phase === 'idle') {
            this.furnace = { phase: 'warn', timer: 1.2, hitCd: 0 }
            this.setBanner('🔥 용광로 수직 소각 빔! 좌우로 피하거나 [F] 반사!', 1.8)
            e.fireTimer = 1.6
          } else if (mod === 3 && e.kind === 'boss8' && this.dive.phase === 'idle') {
            this.dive = { phase: 'warn', timer: 1.0, lockX: this.heroX, hitDone: false }
            this.setBanner('⚡ 포인터 창 수직 돌진! 측면 회피!', 1.5)
            e.fireTimer = 2.0
          } else if (mod === 0) {
            const arms = e.isRage ? 13 : 9
            const twist = nowSec * (e.kind === 'boss9' ? 2.0 : 1.5)
            for (let k = 0; k < arms; k++) {
              const ang = (Math.PI * 2 * k) / arms + twist
              this.spawnBullet(e.x, e.y + 42, Math.cos(ang) * 260, Math.sin(ang) * 260, {
                dmg: 14,
                fromEnemy: true,
                texture: 'shmup-shot-enemy',
                tint: e.kind === 'boss8' ? 0x2dd4bf : e.kind === 'boss9' ? 0xd8b4fe : 0xffffff,
                scale: e.isRage ? 0.26 : 0.24,
                radius: 7,
              })
            }
            e.fireTimer = e.isRage ? 0.8 : 1.12
          } else if (mod === 1) {
            const ang = Math.atan2(this.heroY - (e.y + 46), this.heroX - e.x)
            const parryTex = e.kind === 'boss8' ? 'proj-lance-f8' : 'proj-waste-f7'
            this.spawnBullet(e.x, e.y + 46, Math.cos(ang) * 340, Math.sin(ang) * 340, {
              dmg: 22,
              fromEnemy: true,
              tint: 0xffffff,
              texture: parryTex,
              scale: 0.34,
              radius: 22,
              isParryTarget: true,
              rotateToVel: parryTex === 'proj-lance-f8',
              spin: parryTex === 'proj-waste-f7' ? 5 : 0,
            })
            this.spawnToast(e.x, e.y + 92, '[F] 반사!', '#ff6b6b')
            e.fireTimer = e.isRage ? 1.15 : 1.45
          } else {
            const base = Math.atan2(this.heroY - (e.y + 52), this.heroX - e.x)
            const n = e.isRage ? 7 : 5
            const mid = (n - 1) / 2
            for (let i = 0; i < n; i++) {
              const ang = base + (i - mid) * 0.16
              this.spawnBullet(e.x, e.y + 52, Math.cos(ang) * 345, Math.sin(ang) * 345, {
                dmg: 16,
                fromEnemy: true,
                texture: 'proj-enemy-ember',
                tint: 0xffffff,
                scale: 0.32,
                radius: 9,
                spin: 5,
              })
            }
            e.fireTimer = e.isRage ? 0.92 : 1.25
          }
        }
      } else if (this.isSubPart(e)) {
        if (!mainBoss || mainBoss.dead) {
          e.dead = true
          e.sprite.destroy()
          e.shadow?.destroy()
          e.glow?.destroy()
          continue
        }
        if (e.kind === 'wing') {
          e.x = mainBoss.x + (e.wingSide ?? -1) * 136
          e.y = mainBoss.y + 18
        } else {
          const cnt = e.orbitCount ?? 3
          const idx = e.orbitIndex ?? 0
          const ang = nowSec * (e.kind === 'anchor' ? 1.15 : 1.5) + (Math.PI * 2 * idx) / cnt
          const rx = e.kind === 'anchor' ? 185 : 162
          const ry = e.kind === 'anchor' ? 82 : 68
          e.x = mainBoss.x + Math.cos(ang) * rx
          e.y = mainBoss.y + 20 + Math.sin(ang) * ry
          this.tetherGfx.lineStyle(8, e.kind === 'anchor' ? 0xff2a3c : 0xa855f7, 0.28).lineBetween(mainBoss.x, mainBoss.y + 12, e.x, e.y)
          this.tetherGfx.lineStyle(2.5, 0xfde047, 0.85).lineBetween(mainBoss.x, mainBoss.y + 12, e.x, e.y)
        }
        e.fireTimer -= dt
        if (e.fireTimer <= 0 && mainBoss.y >= mainBoss.targetY - 20) {
          e.fireTimer = mainBoss.isRage ? 1.35 : 1.75
          const base = Math.atan2(this.heroY - (e.y + 30), this.heroX - e.x)
          for (const off of [-0.22, 0, 0.22]) {
            this.spawnBullet(e.x, e.y + 28, Math.cos(base + off) * 305, Math.sin(base + off) * 305, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: e.kind === 'anchor' ? 0x67e8f9 : e.kind === 'node' ? 0xf472b6 : 0xffffff,
              scale: 0.25,
              radius: 7,
            })
          }
        }
      }

      e.sprite.setPosition(e.x, e.y + e.recoilY)
      e.shadow?.setPosition(e.x + 20, e.y + 26 + e.recoilY)
      if (Math.abs(e.recoilY) > 0.1) e.recoilY *= Math.max(0, 1 - dt * 18)
      else e.recoilY = 0
      const curSx = e.sprite.scaleX
      if (Math.abs(curSx - e.baseScale) > 0.002) {
        const nextS = curSx + (e.baseScale - curSx) * Math.min(1, dt * 18)
        e.sprite.setScale(nextS, e.sprite.scaleY + (e.baseScale - e.sprite.scaleY) * Math.min(1, dt * 18))
      }
      e.glow?.setPosition(e.x, e.y + e.recoilY).setAlpha(this.isMainBoss(e) && e.isRage ? 0.38 : 0.22)
    }

    this.hpBarGfx.clear()
    for (const e of this.enemies) {
      if (e.dead || !(e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate' || this.isSubPart(e)) || e.hp >= e.maxHp) continue
      const bw = this.isSubPart(e) ? 58 : 72
      const bh = 6
      const bx = e.x - bw / 2
      const by = e.y - e.radius - 12
      const pct = Math.max(0, e.hp / e.maxHp)
      this.hpBarGfx.fillStyle(0x05070c, 0.85).fillRect(bx - 1, by - 1, bw + 2, bh + 2)
      this.hpBarGfx.fillStyle(this.isSubPart(e) ? 0xf59e0b : 0xf43f5e, 0.95).fillRect(bx, by, bw * pct, bh)
    }

    this.enemies = this.enemies.filter((e) => !e.dead)
  }

  private getCurrentRoomNumber(): number {
    const base = this.currentFloor === 7 ? 23 : this.currentFloor === 8 ? 25 : 27
    return this.bossActive ? base + 1 : base
  }

  private finishRun(cleared: boolean): void {
    if (this.runEnded) return
    this.runEnded = true
    this.bus.emit('runEnd', {
      act: 2,
      cleared,
      reachedRoom: this.getCurrentRoomNumber(),
      totalRooms: TOTAL_ROOMS,
      durationSec: Math.round(this.runElapsed),
      kills: this.kills,
      initialAxes: this.cfg.profile.axes,
      finalAxes: this.cfg.profile.axes,
      driftRate: 0,
      title: cleared ? '제2막 하늘 돌파 — 사공사자' : '삭제된 하늘에 추락함',
      comment: cleared
        ? '7~9층 모든 강하 전함을 격침했습니다! (10~12층 결전 업데이트 예정)'
        : `${FLOOR_THEME[this.currentFloor].stageLabel}에서 추락했습니다. [SPACE] 대시 · [R] 폭탄 · [F] 반사를 활용해 보세요.`,
      topAxis: this.cfg.mainAxis,
      secondAxis: this.cfg.subAxis,
      isPurebloodConsistent: true,
      karmaHardMode: Boolean(this.cfg.karmaHardMode),
    } satisfies RunVerdict)
  }

  private emitHud(): void {
    const boss = this.enemies.find((e) => this.isMainBoss(e) && !e.dead)
    const subsAlive = this.enemies.filter((e) => this.isSubPart(e) && !e.dead).length
    const t = FLOOR_THEME[this.currentFloor]
    const subLabel = this.currentFloor === 7 ? '포대' : this.currentFloor === 8 ? '앵커' : '실드 노드'
    const statusText = boss
      ? boss.groggyTimer > 0
        ? `⚡ 그로기! 폭딜 찬스 (135% 피해)`
        : subsAlive > 0
          ? `🛡 ${subLabel} ${subsAlive}기 가동 중 — 먼저 파괴!`
          : boss.isRage
            ? '🔥 코어 과열! 붉은 특탄 [F] 반사!'
            : '🔓 코어 노출! 집중 폭딜!'
      : null
    this.bus.emit('hud', {
      act: 2,
      floor: this.currentFloor,
      bossRage: Boolean(boss?.isRage),
      roomCleared: this.bossDefeated,
      hp: Math.round(this.heroHp),
      maxHp: this.heroMaxHp,
      shield: this.bombs,
      room: this.getCurrentRoomNumber(),
      totalRooms: TOTAL_ROOMS,
      roomLabel: this.bossActive ? `${t.stageLabel} · 2/2 ${t.bossName}` : `${t.stageLabel} · 1/2 (W${Math.min(4, Math.max(1, this.waveIndex))}/4)`,
      enemiesLeft: this.enemies.filter((e) => !e.dead).length,
      bossName: boss ? (boss.isRage ? t.bossRageName : t.bossName) : null,
      bossBanner: this.bossBanner,
      bossHp: boss ? Math.round(boss.hp) : 0,
      bossMaxHp: boss ? boss.maxHp : 0,
      bossGroggySec: boss && boss.groggyTimer > 0 ? Number(boss.groggyTimer.toFixed(1)) : 0,
      bossInvulnerable: Boolean(boss && subsAlive > 0),
      bossStatus: statusText,
      soulCdPct: Math.max(0, Math.min(1, 1 - this.subCd / this.subCdMax)),
      dashCdPct: Math.max(0, Math.min(1, 1 - this.dashCd / this.dashCdMax)),
      awakeningPct: this.hyperTimer > 0 ? Math.round((this.hyperTimer / 4.0) * 100) : Math.round(this.hyperGauge),
      mainAxis: this.cfg.mainAxis,
      subAxis: this.cfg.subAxis,
      liveAxes: this.cfg.profile.axes,
      axisLevels: { frontend: this.powerLevel, backend: this.wingmanCount, data: this.bombs, system: 1 },
      axisStacks: { frontend: 0, backend: 0, data: 0, system: 0 },
      activeDuos: [],
      commitBubble: null,
      shieldFileBubble: null,
      evolvedNotice: null,
      act2: {
        echoName: this.powerLevel >= 4 ? 'PWR MAX' : `PWR Lv.${this.powerLevel} (${this.powerXp}/2)`,
        echoHex: '#F5C542',
        coreName: `BOMB x${this.bombs}`,
        coreLevel: this.wingmanCount,
        coreHex: '#F43F5E',
        parryCdPct: Math.max(0, Math.min(1, 1 - this.parryCd / this.parryCdMax)),
        parryReady: this.parryCd <= 0,
        parryCount: 0,
        parryOverchargeSec: this.parryOvercharge > 0 ? Number(this.parryOvercharge.toFixed(1)) : 0,
        overclockStacks: 0,
        anchorPlaced: false,
        patches: [
          {
            id: 'hyper',
            name: this.hyperTimer > 0 ? `HYPER ${this.hyperTimer.toFixed(1)}s` : `GRAZE ${Math.round(this.hyperGauge)}%`,
            hex: this.hyperTimer > 0 ? '#FDE047' : '#38BDF8',
          },
          { id: 'wing', name: `영혼기 ${this.wingmanCount}/2`, hex: '#22D3EE' },
          { id: 'dash', name: '[SPACE] 대시', hex: '#38BDF8' },
          { id: 'bomb', name: '[R] 폭탄', hex: '#F43F5E' },
        ],
      },
    })
  }

  update(time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000)
    const nowSec = time / 1000

    this.bgTile.tilePositionY -= dt * (this.bossActive ? 150 : 215)
    this.mistTile.tilePositionY -= dt * 285
    this.mistTile.tilePositionX += dt * 32
    this.cloudTile.tilePositionY -= dt * 490
    this.cloudTile.tilePositionX -= dt * 44
    for (const sl of this.speedLines) {
      sl.y += sl.vy * dt * (this.hyperTimer > 0 ? 1.45 : 1)
      if (sl.y > H + 60) {
        sl.y = -60
        sl.x = Math.random() * W
      }
      sl.obj.setPosition(sl.x, sl.y).setAlpha(this.hyperTimer > 0 || this.bossActive ? 0.24 : 0.12)
    }
    for (const m of this.motes) {
      m.y += m.vy * dt
      if (m.y > H + 12) {
        m.y = -12
        m.x = Math.random() * W
      }
      m.obj.setPosition(m.x + Math.sin(nowSec * 3 + m.phase) * 8, m.y)
    }

    if (this.floorIntroPaused || this.guidePaused || this.runEnded) return

    if (this.bossDefeated) {
      this.bossDefeatTimer -= dt
      if (Math.random() < 0.38) {
        const bx = W / 2 + (Math.random() - 0.5) * 320
        const by = 175 + (Math.random() - 0.5) * 180
        this.spawnExplosion(bx, by, 1.1 + Math.random() * 0.3)
        this.spawnFlash(bx, by, Math.random() < 0.5 ? 0xfde047 : 0xff4b2b, 2.2, 240)
      }
      if (this.bossDefeatTimer <= 0) {
        if (this.currentFloor < 9) {
          this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 30)
          this.iFrame = 1.5
          this.startFloor((this.currentFloor + 1) as ShmupFloor, false, true)
        } else {
          this.finishRun(true)
        }
      }
      return
    }

    if (this.hitstop > 0) {
      this.hitstop -= dt
      return
    }

    this.runElapsed += dt
    if (this.bossBannerTimer > 0) {
      this.bossBannerTimer -= dt
      if (this.bossBannerTimer <= 0) this.bossBanner = null
    }
    this.fireCd = Math.max(0, this.fireCd - dt)
    this.wingFireCd = Math.max(0, this.wingFireCd - dt)
    this.dashCd = Math.max(0, this.dashCd - dt)
    this.dashTimer = Math.max(0, this.dashTimer - dt)
    this.bombCd = Math.max(0, this.bombCd - dt)
    this.subCd = Math.max(0, this.subCd - dt)
    this.parryCd = Math.max(0, this.parryCd - dt)
    this.parryOvercharge = Math.max(0, this.parryOvercharge - dt)
    this.hyperTimer = Math.max(0, this.hyperTimer - dt)
    this.afterimageCd = Math.max(0, this.afterimageCd - dt)
    this.iFrame = Math.max(0, this.iFrame - dt)
    this.hitSfxCd = Math.max(0, this.hitSfxCd - dt)

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const sp = this.sparks[i]
      sp.life -= dt
      if (sp.life <= 0) {
        sp.obj.destroy()
        this.sparks.splice(i, 1)
        continue
      }
      sp.obj.x += sp.vx * dt
      sp.obj.y += sp.vy * dt
      sp.vx *= 0.93
      sp.vy *= 0.93
      sp.obj.setAlpha(sp.life / sp.maxLife)
    }

    let ix = 0
    let iy = 0
    if (this.keys.a.isDown || this.keys.left.isDown) ix -= 1
    if (this.keys.d.isDown || this.keys.right.isDown) ix += 1
    if (this.keys.w.isDown || this.keys.up.isDown) iy -= 1
    if (this.keys.s.isDown || this.keys.down.isDown) iy += 1
    if (ix !== 0 && iy !== 0) {
      ix *= Math.SQRT1_2
      iy *= Math.SQRT1_2
    }
    const focus = this.keys.shift.isDown

    if (Phaser.Input.Keyboard.JustDown(this.keys.space)) this.triggerDash(ix, iy)
    if (Phaser.Input.Keyboard.JustDown(this.keys.r)) this.triggerBomb()
    if (Phaser.Input.Keyboard.JustDown(this.keys.f)) this.triggerParry()
    if (Phaser.Input.Keyboard.JustDown(this.keys.e)) this.triggerSubBurst()

    if (this.dashTimer > 0) {
      this.heroX = Phaser.Math.Clamp(this.heroX + this.dashDirX * 860 * dt, 36, W - 36)
      this.heroY = Phaser.Math.Clamp(this.heroY + this.dashDirY * 860 * dt, 44, H - 40)
    } else {
      const spd = focus ? 205 : 430
      this.heroX = Phaser.Math.Clamp(this.heroX + ix * spd * dt, 36, W - 36)
      this.heroY = Phaser.Math.Clamp(this.heroY + iy * spd * dt, 44, H - 40)
    }

    this.updateFieldGimmicks(dt, nowSec)
    this.heroX = Phaser.Math.Clamp(this.heroX, 36, W - 36)
    this.heroY = Phaser.Math.Clamp(this.heroY, 44, H - 40)

    this.hero.setPosition(this.heroX, this.heroY)
    this.heroShadow.setPosition(this.heroX + 20, this.heroY + 26).setTexture(this.hero.texture.key, this.hero.frame.name).setFlipX(this.hero.flipX)
    this.heroGlow
      .setPosition(this.heroX, this.heroY)
      .setTint(this.hyperTimer > 0 ? 0xfde047 : 0xf5c542)
      .setScale(this.hyperTimer > 0 ? 1.45 + Math.sin(nowSec * 16) * 0.16 : 0.88)
      .setAlpha(this.hyperTimer > 0 ? 0.42 : 0.22)
    this.hitboxDot.setPosition(this.heroX, this.heroY + 3).setVisible(focus)
    this.hero.setAlpha(this.iFrame > 0 && Math.floor(nowSec * 16) % 2 === 0 ? 0.5 : 1)

    if (ix < -0.1) {
      this.hero.anims.stop()
      this.hero.setTexture('shmup-hero-bank').setFlipX(false)
    } else if (ix > 0.1) {
      this.hero.anims.stop()
      this.hero.setTexture('shmup-hero-bank').setFlipX(true)
    } else if (this.hero.texture.key !== 'shmup-hero-fly') {
      this.hero.setTexture('shmup-hero-fly').setFlipX(false)
      this.hero.play('hero-shmup-flap', true)
    }

    if ((this.dashTimer > 0 || this.hyperTimer > 0 || Math.abs(ix) > 0.1) && this.afterimageCd <= 0) {
      this.afterimageCd = this.dashTimer > 0 ? 0.04 : this.hyperTimer > 0 ? 0.06 : 0.1
      const ghost = this.add
        .image(this.heroX, this.heroY, this.hero.texture.key, this.hero.frame.name)
        .setScale(0.3)
        .setFlipX(this.hero.flipX)
        .setTint(this.hyperTimer > 0 ? 0xfde047 : 0x38bdf8)
        .setAlpha(0.34)
        .setDepth(19)
      this.tweens.add({ targets: ghost, alpha: 0, duration: 190, onComplete: () => ghost.destroy() })
    }

    const offsets = focus ? [-28, 28] : [-48, 48]
    this.wingmen.forEach((wm, idx) => {
      if (idx >= this.wingmanCount) return
      const tx = this.heroX + offsets[idx]
      const ty = this.heroY + (focus ? -12 : 8) + Math.sin(nowSec * 5 + idx * Math.PI) * 4
      wm.x += (tx - wm.x) * Math.min(1, dt * 12)
      wm.y += (ty - wm.y) * Math.min(1, dt * 12)
    })

    if ((this.autoFire || this.keys.q.isDown) && this.fireCd <= 0) this.firePlayerGuns()
    if (this.wingmanCount > 0 && this.wingFireCd <= 0 && this.enemies.length > 0) {
      this.wingFireCd = this.parryOvercharge > 0 ? 0.34 : 0.48
      for (let idx = 0; idx < this.wingmanCount; idx++) {
        const wm = this.wingmen[idx]
        const tgt = this.findNearestTarget(wm.x, wm.y)
        const ang = tgt ? Math.atan2(tgt.y - wm.y, tgt.x - wm.x) : -Math.PI / 2
        this.spawnBullet(wm.x, wm.y - 10, Math.cos(ang) * 780, Math.sin(ang) * 780, {
          dmg: 14,
          fromEnemy: false,
          texture: 'shmup-shot-missile',
          tint: 0xffffff,
          scale: 0.34,
          radius: 9,
          homing: true,
          rotateToVel: true,
        })
      }
    }

    this.parryGfx.clear()
    if (this.parryWindow > 0) {
      this.parryWindow -= dt
      const pRad = 105
      this.parryGfx.lineStyle(4, 0x38bdf8, 0.85).strokeCircle(this.heroX, this.heroY, pRad)
      let reflected = 0
      for (let i = this.bullets.length - 1; i >= 0; i--) {
        const b = this.bullets[i]
        if (!b.fromEnemy) continue
        if (Math.hypot(b.x - this.heroX, b.y - this.heroY) <= pRad + b.radius) {
          reflected += 1
          const tgt = this.enemies.find((e) => this.isMainBoss(e) && !e.dead) ?? this.findNearestTarget(b.x, b.y)
          const ang = tgt ? Math.atan2(tgt.y - b.y, tgt.x - b.x) : -Math.PI / 2
          b.fromEnemy = false
          b.homing = true
          b.isReflected = true
          b.dmg = b.isParryTarget ? 450 : 90
          b.vx = Math.cos(ang) * 920
          b.vy = Math.sin(ang) * 920
          b.isParryTarget = false
          b.sprite.setTint(0xfde047)
          b.glow?.setTint(0xfde047)
          this.spawnRing(b.x, b.y, 0xfde047, 52)
        }
      }
      if (reflected > 0) {
        this.parryWindow = 0
        this.parryCd = 0
        this.parryOvercharge = 2.6
        this.iFrame = Math.max(this.iFrame, 0.35)
        this.hitstop = 0.06
        this.spawnRing(this.heroX, this.heroY, 0x38bdf8, 150)
        this.spawnToast(this.heroX, this.heroY - 46, `패링 반사! (${reflected})`, '#fde047')
        playSound('parry')
      }
    }

    this.updateStageWaves(dt)
    this.updateEnemies(dt, nowSec)

    for (let i = this.bullets.length - 1; i >= 0; i--) {
      const b = this.bullets[i]
      b.life -= dt
      if (b.homing && !b.fromEnemy) {
        const tgt = this.findNearestTarget(b.x, b.y)
        if (tgt) {
          const curAng = Math.atan2(b.vy, b.vx)
          const desAng = Math.atan2(tgt.y - b.y, tgt.x - b.x)
          const diff = Phaser.Math.Angle.Wrap(desAng - curAng)
          const nextAng = curAng + Phaser.Math.Clamp(diff, -dt * 9, dt * 9)
          const sp = Math.hypot(b.vx, b.vy)
          b.vx = Math.cos(nextAng) * sp
          b.vy = Math.sin(nextAng) * sp
        }
      }
      b.x += b.vx * dt
      b.y += b.vy * dt
      b.sprite.setPosition(b.x, b.y)
      if (b.rotateToVel) b.sprite.setRotation(Math.atan2(b.vy, b.vx) + (b.rotOffset ?? 0))
      else if (b.spin) b.sprite.rotation += b.spin * dt
      b.glow?.setPosition(b.x, b.y)

      // Floor 9 Loop Gate splits enemy bullets passing through once!
      if (
        this.currentFloor === 9 &&
        b.fromEnemy &&
        !b.isParryTarget &&
        !b.loopSplit &&
        Math.hypot(b.x - this.loopGate.x, b.y - this.loopGate.y) <= this.loopGate.r
      ) {
        b.loopSplit = true
        const ang = Math.atan2(b.vy, b.vx)
        const spd = Math.hypot(b.vx, b.vy) * 1.18
        b.vx = Math.cos(ang - 0.24) * spd
        b.vy = Math.sin(ang - 0.24) * spd
        b.sprite.setTint(0xe879f9)
        this.spawnBullet(b.x, b.y, Math.cos(ang + 0.24) * spd, Math.sin(ang + 0.24) * spd, {
          dmg: b.dmg,
          fromEnemy: true,
          texture: 'shmup-shot-enemy',
          tint: 0xe879f9,
          scale: 0.23,
          radius: 7,
          loopSplit: true,
        })
        this.spawnFlash(b.x, b.y, 0xe879f9, 0.5, 130)
      }

      let remove = b.life <= 0 || b.x < -80 || b.x > W + 80 || b.y < -80 || b.y > H + 80
      if (!remove) {
        if (b.fromEnemy) {
          const hitR = focus ? 5 : 9
          const dist = Math.hypot(b.x - this.heroX, b.y - (this.heroY + 3))
          if (dist <= hitR + b.radius) {
            this.damageHero(b.dmg)
            remove = true
          } else if (!b.grazed && dist <= (focus ? 40 : 48) + b.radius) {
            b.grazed = true
            this.spawnSparks((b.x + this.heroX) * 0.5, (b.y + this.heroY) * 0.5, 2, 0x38bdf8, 170, 2.0)
            if (this.hyperTimer <= 0) {
              this.hyperGauge = Math.min(100, this.hyperGauge + 5)
              if (this.hyperGauge >= 100) {
                this.hyperGauge = 0
                this.hyperTimer = 4.0
                playSound('clear')
                this.cameras.main.shake(150, 0.008)
                this.spawnRing(this.heroX, this.heroY, 0xfde047, 200, 340)
                this.spawnToast(this.heroX, this.heroY - 48, '⚡ HYPER OVERDRIVE! (4s)', '#fde047')
                for (let k = this.bullets.length - 1; k >= 0; k--) {
                  const ob = this.bullets[k]
                  if (ob.fromEnemy && Math.hypot(ob.x - this.heroX, ob.y - this.heroY) <= 190) {
                    this.spawnFlash(ob.x, ob.y, 0xfde047, 0.45, 120)
                    ob.sprite.destroy()
                    ob.glow?.destroy()
                    this.bullets.splice(k, 1)
                    if (k < i) i -= 1
                  }
                }
              }
            }
          }
        } else {
          for (const e of [...this.enemies]) {
            if (e.dead || b.hitIds.has(e.id)) continue
            if (Math.hypot(b.x - e.x, b.y - e.y) <= e.radius + b.radius) {
              b.hitIds.add(e.id)
              this.damageEnemy(e, b.dmg, b.x, b.y, Boolean(b.isReflected))
              this.spawnFlash(b.x, b.y, 0xfde047, 0.65, 105)
              if (b.pierce > 0) b.pierce -= 1
              else {
                remove = true
                break
              }
            }
          }
        }
      }
      if (remove) {
        b.sprite.destroy()
        b.glow?.destroy()
        this.bullets.splice(i, 1)
      }
    }

    for (let i = this.drops.length - 1; i >= 0; i--) {
      const d = this.drops[i]
      d.life -= dt
      const dist = Math.hypot(this.heroX - d.x, this.heroY - d.y)
      if (this.hyperTimer > 0 || dist < 130) {
        d.x += ((this.heroX - d.x) / (dist || 1)) * (this.hyperTimer > 0 ? 640 : 400) * dt
        d.y += ((this.heroY - d.y) / (dist || 1)) * (this.hyperTimer > 0 ? 640 : 400) * dt
      } else {
        d.y += d.vy * dt
      }
      d.glow.setPosition(d.x, d.y).setScale(0.8 + Math.sin(nowSec * 7) * 0.12)
      d.sprite.setPosition(d.x, d.y).setScale(0.4 + Math.sin(nowSec * 7 + i) * 0.03)

      if (dist <= 28) {
        playSound('clear')
        if (d.kind === 'P') {
          if (this.powerLevel >= 4) {
            this.spawnToast(this.heroX, this.heroY - 42, '파워 MAX!', '#f5c542')
          } else {
            this.powerXp += 1
            if (this.powerXp >= 2) {
              this.powerXp = 0
              this.powerLevel += 1
              this.spawnToast(this.heroX, this.heroY - 42, `파워 UP! Lv.${this.powerLevel}`, '#f5c542')
            } else {
              this.spawnToast(this.heroX, this.heroY - 42, `파워 충전 (${this.powerXp}/2)`, '#fde047')
            }
          }
        } else if (d.kind === 'B') {
          this.bombs = Math.min(this.maxBombs, this.bombs + 1)
          this.spawnToast(this.heroX, this.heroY - 42, `폭탄 +1 (${this.bombs})`, '#f43f5e')
        } else if (d.kind === 'S') {
          this.wingmanCount = Math.min(2, this.wingmanCount + 1)
          this.updateWingmanVisibility()
          this.spawnToast(this.heroX, this.heroY - 42, `영혼기 합류! (${this.wingmanCount}/2)`, '#22d3ee')
        } else {
          this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 24)
          this.spawnToast(this.heroX, this.heroY - 42, 'HP +24 회복!', '#4ade80')
        }
        d.glow.destroy()
        d.sprite.destroy()
        this.drops.splice(i, 1)
        this.emitHud()
      } else if (d.life <= 0 || d.y > H + 40) {
        d.glow.destroy()
        d.sprite.destroy()
        this.drops.splice(i, 1)
      }
    }

    if (this.iFrame <= 0) {
      for (const e of this.enemies) {
        if (e.dead) continue
        const hitR = focus ? 5 : 10
        if (Math.hypot(e.x - this.heroX, e.y - this.heroY) <= e.radius * 0.72 + hitR) {
          this.damageHero(18)
          break
        }
      }
    }

    this.hudTimer += dt
    if (this.hudTimer >= 0.08) {
      this.hudTimer = 0
      this.emitHud()
    }
  }
}
