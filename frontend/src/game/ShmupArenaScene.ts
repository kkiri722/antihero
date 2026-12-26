import Phaser from 'phaser'
import type { Act2ChoiceCard } from './Act2LoadoutTracker'
import { ACT2_FIRST_ROOM, TOTAL_ROOMS } from './enemyRegistry'
import type { GameEventBus } from './EventBus'
import { playSound, setBgmTrack } from './sound'
import type { BrandChoice, RunConfig, RunVerdict } from './types'
import { consumeVirtualPress, isTouchDevice, resetVirtualInput, virtualInput } from './virtualInput'

const W = 1280
const H = 720

const SHMUP_PATCH_POOL: readonly Act2ChoiceCard[] = [
  {
    kind: 'forbidden_patch',
    id: 'shmup_dmg',
    title: '화력 증폭 패치',
    subtitle: 'OFFENSE · soul.json',
    pro: '주포·영혼기 피해 +9% · FORCE PUSH 피해 +12%',
    hex: '#F5C542',
    badge: 'OFFENSE',
  },
  {
    kind: 'forbidden_patch',
    id: 'shmup_rate',
    title: '오버클럭 연사 패치',
    subtitle: 'SPEED · soul.json',
    pro: '주포·영혼기 연사 속도 +8%',
    hex: '#38BDF8',
    badge: 'SPEED',
  },
  {
    kind: 'forbidden_patch',
    id: 'shmup_hp',
    title: '영혼 장갑 증설',
    subtitle: 'SURVIVAL · soul.json',
    pro: '최대 체력 +20 · 즉시 체력 +35 회복 · 폭탄 +1',
    hex: '#4ADE80',
    badge: 'SURVIVAL',
  },
  {
    kind: 'forbidden_patch',
    id: 'shmup_skill',
    title: 'FORCE PUSH 가속기',
    subtitle: 'SKILL · soul.json',
    pro: '[E] 쿨타임 -0.8초 · 유도 미사일 피해 +16%',
    hex: '#22D3EE',
    badge: 'SKILL',
  },
  {
    kind: 'forbidden_patch',
    id: 'shmup_hyper',
    title: '그레이즈 공명 코어',
    subtitle: 'HYPER · soul.json',
    pro: 'GRAZE 충전 +22% · HYPER 지속시간 +0.7초',
    hex: '#C084FC',
    badge: 'HYPER',
  },
  {
    kind: 'forbidden_patch',
    id: 'shmup_pierce',
    title: '관통 부적 탄두',
    subtitle: 'PIERCE · soul.json',
    pro: '주포 탄환 관통 +1 · 공격력 +5%',
    hex: '#FB7185',
    badge: 'PIERCE',
  },
]

type ShmupFloor = 7 | 8 | 9 | 10 | 11 | 12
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
  | 'portal'
  | 'revertDrone'
  | 'hourglass'
  | 'chronos'
  | 'boss10'
  | 'engine'
  | 'firewall'
  | 'audit'
  | 'daemon'
  | 'boss11'
  | 'authNode'
  | 'voidShard'
  | 'yeomraGuard'
  | 'tribunalMidboss'
  | 'boss12'
  | 'karmaScale'

type DropKind = 'P' | 'B' | 'S' | 'H'

const FLOOR_THEME: Record<
  ShmupFloor,
  {
    bgKey: string
    mistTint: number
    cloudTint: number
    mote1: number
    mote2: number
    stageLabel: string
    bossName: string
    bossRageName: string
    waveBgm: 'act2_abyss' | 'floor8' | 'floor9' | 'floor10' | 'floor11' | 'floor12'
  }
> = {
  7: {
    bgKey: 'shmup-bg-f7',
    mistTint: 0x38bdf8,
    cloudTint: 0x7dd3fc,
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
    cloudTint: 0x5eead4,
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
    cloudTint: 0xd8b4fe,
    mote1: 0xc084fc,
    mote2: 0xf43f5e,
    stageLabel: '9층 무한 루프 천궁',
    bossName: '데드락 오버로드 전함',
    bossRageName: '데드락 오버로드 전함 [무한 각성]',
    waveBgm: 'floor9',
  },
  10: {
    bgKey: 'shmup-bg-f10',
    mistTint: 0xf59e0b,
    cloudTint: 0xfde68a,
    mote1: 0xfde047,
    mote2: 0xf59e0b,
    stageLabel: '10층 롤백 시간협곡',
    bossName: '리버트 크로노스 모함',
    bossRageName: '리버트 크로노스 모함 [강제 롤백]',
    waveBgm: 'floor10',
  },
  11: {
    bgKey: 'shmup-bg-f11',
    mistTint: 0xfacc15,
    cloudTint: 0xfef9c3,
    mote1: 0xfef08a,
    mote2: 0xf43f5e,
    stageLabel: '11층 루트 권한 성역',
    bossName: '커널 아키텍트 요새',
    bossRageName: '커널 아키텍트 요새 [ROOT PANIC]',
    waveBgm: 'floor11',
  },
  12: {
    bgKey: 'shmup-bg-f12',
    mistTint: 0xe63946,
    cloudTint: 0xfca5a5,
    mote1: 0xfde047,
    mote2: 0xe63946,
    stageLabel: '12층 진·염라전',
    bossName: '진·염라 · 업경대 전함',
    bossRageName: '진·염라 [ZERO-DAY]',
    waveBgm: 'floor12',
  },
}

const FLOOR_ASSETS: Record<ShmupFloor, readonly (readonly [string, string])[]> = {
  7: [
    ['shmup-f7-mob1', '/game/shmup/shmup-f7-mob1.webp'],
    ['shmup-f7-mob2', '/game/shmup/shmup-f7-mob2.webp'],
    ['shmup-f7-mid', '/game/shmup/shmup-f7-mid.webp'],
    ['shmup-f7-boss', '/game/shmup/shmup-f7-boss.webp'],
    ['shmup-f7-wing', '/game/shmup/shmup-f7-wing.webp'],
    ['shmup-bg-f7', '/game/shmup/shmup-bg-f7.webp'],
  ],
  8: [
    ['shmup-f8-mob1', '/game/shmup/shmup-f8-mob1.webp'],
    ['shmup-f8-mob2', '/game/shmup/shmup-f8-mob2.webp'],
    ['shmup-f8-mid', '/game/shmup/shmup-f8-mid.webp'],
    ['shmup-f8-boss', '/game/shmup/shmup-f8-boss.webp'],
    ['shmup-f8-anchor', '/game/shmup/shmup-f8-anchor.webp'],
    ['shmup-bg-f8', '/game/shmup/shmup-bg-f8.webp'],
  ],
  9: [
    ['shmup-f9-mob1', '/game/shmup/shmup-f9-mob1.webp'],
    ['shmup-f9-mob2', '/game/shmup/shmup-f9-mob2.webp'],
    ['shmup-f9-mid', '/game/shmup/shmup-f9-mid.webp'],
    ['shmup-f9-boss', '/game/shmup/shmup-f9-boss.webp'],
    ['shmup-f9-node', '/game/shmup/shmup-f9-node.webp'],
    ['shmup-bg-f9', '/game/shmup/shmup-bg-f9.webp'],
  ],
  10: [
    ['shmup-f10-mob1', '/game/shmup/shmup-f10-mob1.webp'],
    ['shmup-f10-mob2', '/game/shmup/shmup-f10-mob2.webp'],
    ['shmup-f10-mid', '/game/shmup/shmup-f10-mid.webp'],
    ['shmup-f10-boss', '/game/shmup/shmup-f10-boss.webp'],
    ['shmup-f10-boss-rage', '/game/shmup/shmup-f10-boss-rage.webp'],
    ['shmup-f10-engine', '/game/shmup/shmup-f10-engine.webp'],
    ['shmup-bg-f10', '/game/shmup/shmup-bg-f10.webp'],
  ],
  11: [
    ['shmup-f11-mob1', '/game/shmup/shmup-f11-mob1.webp'],
    ['shmup-f11-mob2', '/game/shmup/shmup-f11-mob2.webp'],
    ['shmup-f11-mid', '/game/shmup/shmup-f11-mid.webp'],
    ['shmup-f11-boss', '/game/shmup/shmup-f11-boss.webp'],
    ['shmup-f11-boss-rage', '/game/shmup/shmup-f11-boss-rage.webp'],
    ['shmup-f11-node', '/game/shmup/shmup-f11-node.webp'],
    ['shmup-bg-f11', '/game/shmup/shmup-bg-f11.webp'],
  ],
  12: [
    ['shmup-f12-mob1', '/game/shmup/shmup-f12-mob1.webp'],
    ['shmup-f12-mid', '/game/shmup/shmup-f12-mid.webp'],
    ['shmup-f12-midboss', '/game/shmup/shmup-f12-midboss.webp'],
    ['shmup-f12-boss', '/game/shmup/shmup-f12-boss.webp'],
    ['shmup-f12-boss-rage', '/game/shmup/shmup-f12-boss-rage.webp'],
    ['shmup-f12-scale', '/game/shmup/shmup-f12-scale.webp'],
    ['shmup-bg-f12', '/game/shmup/shmup-bg-f12.webp'],
    ['shmup-fx-finisher-seal', '/game/shmup/shmup-fx-finisher-seal.webp'],
    ['shmup-fx-finisher-beam', '/game/shmup/shmup-fx-finisher-beam.webp'],
  ],
}

function roomToFloor(roomNum: number): { floor: ShmupFloor; atBoss: boolean } {
  if (roomNum >= 33) return { floor: 12, atBoss: roomNum >= 34 }
  if (roomNum >= 31) return { floor: 11, atBoss: roomNum >= 32 }
  if (roomNum >= 29) return { floor: 10, atBoss: roomNum >= 30 }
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
  phaseMode?: 'purple' | 'red'
  phaseTimer?: number
  phaseWarnPlayed?: boolean
  reversed?: boolean
  label?: Phaser.GameObjects.Text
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
  grazed?: boolean
  loopSplit?: boolean
  rotateToVel?: boolean
  rotOffset?: number
  spin?: number
  accel?: number
  life: number
  dead?: boolean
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

interface FlushState {
  phase: 'idle' | 'warn' | 'active'
  timer: number
  hitCd: number
}

interface NullSectorState {
  phase: 'idle' | 'warn' | 'active'
  timer: number
  zone: 0 | 1 | 2
  hitCd: number
  rifts: Phaser.GameObjects.Image[]
}

interface RewindState {
  phase: 'idle' | 'warn' | 'freeze' | 'active'
  timer: number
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
  private tetherGfx!: Phaser.GameObjects.Graphics
  private laserGfx!: Phaser.GameObjects.Graphics
  private gimmickGfx!: Phaser.GameObjects.Graphics
  private hpBarGfx!: Phaser.GameObjects.Graphics
  private warningContainer?: Phaser.GameObjects.Container
  private wingmen: Phaser.GameObjects.Image[] = []
  private motes: ShmupMote[] = []
  private skyClouds: {
    obj: Phaser.GameObjects.Image
    x: number
    y: number
    vy: number
    driftX: number
    baseAlpha: number
    rotSpd: number
    phase: number
  }[] = []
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
  private readonly maxPowerLevel = 12
  private powerLevel = 1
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
  private formation: 'wide' | 'focus' = 'wide'
  private formationCd = 0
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
  private flush: FlushState = { phase: 'idle', timer: 7.5, hitCd: 0 }
  private nullSector: NullSectorState = { phase: 'idle', timer: 8.0, zone: 0, hitCd: 0, rifts: [] }
  private rewind: RewindState = { phase: 'idle', timer: 9.0 }
  private portalSpawnTimer = 6.5
  private ghostSniperTimer = 8.0
  private boss10SlowTimer = 0
  private fwGate = { active: false, y: -40, gapX: W / 2, gapW: 210, timer: 6.0, passed: false, hitCd: 0 }
  private rootOverrideTimer = 0
  private gridLock: { phase: 'idle' | 'warn' | 'active'; timer: number; safeA: number; safeB: number; hitCd: number } = {
    phase: 'idle',
    timer: 4.5,
    safeA: 1,
    safeB: 4,
    hitCd: 0,
  }
  private kill9: { phase: 'idle' | 'track' | 'lock' | 'active'; timer: number; ang: number; hitCd: number } = {
    phase: 'idle',
    timer: 3.8,
    ang: Math.PI / 2,
    hitCd: 0,
  }
  private boss12Phase: 1 | 2 | 3 = 1
  private boss12Desperation = false
  private usedFinisher = false
  private formatJudge = { active: false, timer: 9.0, charge: 0, maxCharge: 5.0 }
  private midbossBeam: { phase: 'idle' | 'warn' | 'fire'; timer: number; leftX: number; rightX: number; hitCd: number } = {
    phase: 'idle',
    timer: 0,
    leftX: 0,
    rightX: 0,
    hitCd: 0,
  }
  private judgeBeams: { phase: 'idle' | 'warn' | 'active'; timer: number; mode: 'inward' | 'outward'; progress: number; hitCd: number } = {
    phase: 'idle',
    timer: 5.5,
    mode: 'inward',
    progress: 0,
    hitCd: 0,
  }
  private karmaBolts: { x: number; y: number; timer: number; maxTimer: number }[] = []
  private karmaBoltCd = 4.0
  private soulShards: { sprite: Phaser.GameObjects.Image; glow: Phaser.GameObjects.Image; x: number; y: number; collected: boolean }[] = []
  private heroHistory: { x: number; y: number }[] = []
  private heroHistoryTimer = 0
  private furnaceBeam?: Phaser.GameObjects.TileSprite
  private furnaceMuzzle?: Phaser.GameObjects.Image
  private furnaceCore?: Phaser.GameObjects.Image
  private flushLabel?: Phaser.GameObjects.Text
  private nullSeams: Phaser.GameObjects.TileSprite[] = []
  private nullMuzzles: Phaser.GameObjects.Image[] = []
  private nullLabel?: Phaser.GameObjects.Text
  private rewindDial?: Phaser.GameObjects.Image
  private rewindLabel?: Phaser.GameObjects.Text
  private shownFloor9Guide = false
  private floor9GuideContainer?: Phaser.GameObjects.Container
  private floor9GuideCleanup?: () => void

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
  private userPaused = false
  private assetsLoading = false
  private floorLoadToken = 0
  private hudTimer = 0
  private patchDmgBonus = 0
  private patchRateBonus = 0
  private patchSubCdBonus = 0
  private patchMissileBonus = 0
  private patchHyperGainBonus = 0
  private patchHyperDurBonus = 0
  private patchPierceBonus = 0
  private patchPickedCount = 0
  private awaitingPatchChoice = false
  private pendingDevPatchPicks = 0
  private totalDevPatchPicks = 0
  private finisherReady = false
  private finisherActive = false
  private finisherTimer = 0
  private finisherPrompt?: Phaser.GameObjects.Container
  private finisherSeal?: Phaser.GameObjects.Image
  private finisherBeam?: Phaser.GameObjects.TileSprite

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
    const initial = roomToFloor(this.cfg.startRoom ?? ACT2_FIRST_ROOM)
    for (const [key, url] of FLOOR_ASSETS[initial.floor]) {
      this.load.image(key, url)
    }
    this.load.image('shmup-shot-main', '/game/shmup/shmup-shot-main.webp')
    this.load.image('shmup-shot-missile', '/game/shmup/shmup-shot-missile.webp')
    this.load.image('shmup-shot-enemy', '/game/shmup/shmup-shot-enemy.webp')
    this.load.image('shmup-drop-p', '/game/shmup/shmup-drop-p.webp')
    this.load.image('shmup-drop-b', '/game/shmup/shmup-drop-b.webp')
    this.load.image('shmup-drop-s', '/game/shmup/shmup-drop-s.webp')
    this.load.image('shmup-drop-h', '/game/shmup/shmup-drop-h.webp')
    this.load.image('proj-enemy-ember', '/game/fx/proj-enemy-ember.webp')
    this.load.image('proj-waste-f7', '/game/fx/proj-waste-f7.webp')
    this.load.image('proj-lance-f8', '/game/fx/proj-lance-f8.webp')
    this.load.image('tex-fog-wisps', '/game/textures/fog-wisps.webp')
    this.load.image('fx-fog-f3', '/game/fx/fx-fog-f3.webp')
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
    if (!this.textures.exists('fx-beam-slice')) {
      const bw = 128
      const bh = 256
      const c = document.createElement('canvas')
      c.width = bw
      c.height = bh
      const ctx = c.getContext('2d')!
      const img = ctx.createImageData(bw, bh)
      const data = img.data
      const smooth = (edge0: number, edge1: number, x: number) => {
        const t = Math.max(0, Math.min(1, (x - edge0) / (edge1 - edge0)))
        return t * t * (3 - 2 * t)
      }
      for (let y = 0; y < bh; y++) {
        const ty = (y / bh) * Math.PI * 2
        const sway = 0.025 * Math.sin(ty * 5 - 1.2)
        for (let x = 0; x < bw; x++) {
          const nx = (x - (bw - 1) / 2) / (bw / 2)
          const wobble = sway + 0.042 * Math.sin(ty * 2 + nx * 3.2)
          const d = Math.abs(nx + wobble)
          const edgeMask = 1 - smooth(0.7, 0.98, d)
          const streaks =
            0.72 +
            0.16 * Math.sin(ty * 3 + Math.sin(nx * 9.0) * 1.4) +
            0.12 * Math.cos(ty * 5 - nx * 13.0)
          const outer = Math.exp(-d * d * 7.2) * streaks
          const mid = Math.exp(-d * d * 19.0) * (0.82 + 0.18 * Math.sin(ty * 4 + nx * 11.0))
          const core = Math.exp(-d * d * 68.0) * (0.88 + 0.12 * Math.cos(ty * 6))
          const idx = (y * bw + x) * 4
          data[idx] = Math.min(255, Math.round(outer * 240 + mid * 255 + core * 255))
          data[idx + 1] = Math.min(255, Math.round(outer * 58 + mid * 188 + core * 248))
          data[idx + 2] = Math.min(255, Math.round(outer * 14 + mid * 48 + core * 218))
          data[idx + 3] = Math.min(255, Math.max(0, Math.round((outer * 215 + mid * 125 + core * 145) * edgeMask)))
        }
      }
      ctx.putImageData(img, 0, 0)
      this.textures.addCanvas('fx-beam-slice', c)
    }
  }

  create(): void {
    this.ensureProceduralFxTextures()
    const initial = roomToFloor(this.cfg.startRoom ?? ACT2_FIRST_ROOM)
    this.patchDmgBonus = 0
    this.patchRateBonus = 0
    this.patchSubCdBonus = 0
    this.patchMissileBonus = 0
    this.patchHyperGainBonus = 0
    this.patchHyperDurBonus = 0
    this.patchPierceBonus = 0
    this.patchPickedCount = 0
    this.awaitingPatchChoice = false
    this.pendingDevPatchPicks = 0
    this.totalDevPatchPicks = 0
    this.finisherReady = false
    this.finisherActive = false
    this.finisherTimer = 0
    this.heroMaxHp = Math.max(100, this.cfg.profile.max_hp)
    this.heroHp = this.heroMaxHp
    this.bombs = 2
    this.powerLevel = this.resolveInitialPowerLevel(initial.floor, initial.atBoss)
    this.wingmanCount = initial.atBoss || initial.floor >= 9 ? 2 : 1
    this.runEnded = false
    this.runElapsed = 0
    this.kills = 0
    this.dashCd = 0
    this.dashTimer = 0
    this.formation = 'wide'
    this.formationCd = 0
    this.shownFloor9Guide = false
    this.hyperGauge = 0
    this.hyperTimer = 0
    this.subCd = 0
    this.bombCd = 0
    this.iFrame = 0

    this.bgTile = this.add.tileSprite(W / 2, H / 2, Math.round(W * 1.16), Math.round(H * 1.16), FLOOR_THEME[initial.floor].bgKey).setDepth(0)
    this.mistTile = this.add.tileSprite(W / 2, H / 2, Math.round(W * 1.16), Math.round(H * 1.16), 'tex-fog-wisps').setDepth(2).setAlpha(0.14)
    this.gimmickGfx = this.add.graphics().setDepth(9)
    this.cloudTile = this.add.tileSprite(W / 2, H / 2, Math.round(W * 1.16), Math.round(H * 1.16), 'tex-fog-wisps').setDepth(12).setAlpha(0.08).setTint(0xcbd5e1)

    this.skyClouds = []
    for (let i = 0; i < 6; i++) {
      const cx = (W / 6) * i + 60 + Math.random() * 140
      const cy = Math.random() * (H + 260) - 130
      const sc = 0.95 + Math.random() * 0.9
      const baseAlpha = 0.14 + Math.random() * 0.1
      const obj = this.add
        .image(cx, cy, 'fx-fog-f3')
        .setDepth(4)
        .setBlendMode(Phaser.BlendModes.SCREEN)
        .setScale(sc)
        .setAlpha(baseAlpha)
        .setRotation(Math.random() * Math.PI * 2)
      this.skyClouds.push({
        obj,
        x: cx,
        y: cy,
        vy: 115 + Math.random() * 100,
        driftX: (i % 2 === 0 ? 1 : -1) * (14 + Math.random() * 14),
        baseAlpha,
        rotSpd: (i % 2 === 0 ? 1 : -1) * (0.02 + Math.random() * 0.03),
        phase: Math.random() * Math.PI * 2,
      })
    }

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
      t: Phaser.Input.Keyboard.KeyCodes.T,
    }) as Record<string, Phaser.Input.Keyboard.Key>

    this.keys.q.on('down', () => {
      if (this.runEnded || this.awaitingPatchChoice || this.floorIntroPaused || this.guidePaused || this.userPaused) return
      this.autoFire = !this.autoFire
      this.spawnToast(this.heroX, this.heroY - 40, this.autoFire ? '자동사격 ON' : '자동사격 OFF', '#fde047')
    })

    const onBlur = () => this.resetAllKeys()
    const onVis = () => {
      if (document.hidden) this.resetAllKeys()
    }
    window.addEventListener('blur', onBlur)
    document.addEventListener('visibilitychange', onVis)
    const cleanup = () => {
      window.removeEventListener('blur', onBlur)
      document.removeEventListener('visibilitychange', onVis)
      this.clearAllEntities()
    }
    this.events.once('shutdown', cleanup)
    this.events.once('destroy', cleanup)

    if (initial.floor >= 8) {
      this.startFloor(initial.floor, initial.atBoss, false)
      this.beginDevPatchPicks(initial.floor)
    } else {
      this.startFloor(initial.floor, initial.atBoss, !initial.atBoss)
    }
  }

  private applyFloorTheme(floor: ShmupFloor): void {
    const t = FLOOR_THEME[floor]
    this.bgTile.setTexture(t.bgKey)
    this.bgTile.clearTint()
    this.mistTile.setTint(t.mistTint)
    this.cloudTile.setTint(t.mote1)
    for (const c of this.skyClouds) {
      c.obj.setTint(t.cloudTint).setAlpha(floor === 12 ? c.baseAlpha * 0.85 : c.baseAlpha)
    }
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

  private ensureFloorAssets(floor: ShmupFloor, onReady: () => void): void {
    const missing = FLOOR_ASSETS[floor].filter(([key]) => !this.textures.exists(key))
    if (missing.length === 0) {
      onReady()
      return
    }
    const token = ++this.floorLoadToken
    this.assetsLoading = true
    for (const [key, url] of missing) {
      this.load.image(key, url)
    }
    const finish = () => {
      if (token !== this.floorLoadToken || !this.scene.isActive()) return
      this.assetsLoading = false
      onReady()
    }
    this.load.once(Phaser.Loader.Events.COMPLETE, finish)
    this.load.start()
  }

  private prefetchNextFloorAssets(floor: ShmupFloor): void {
    if (floor >= 12) return
    const nextFloor = (floor + 1) as ShmupFloor
    const missing = FLOOR_ASSETS[nextFloor].filter(([key]) => !this.textures.exists(key))
    if (missing.length === 0 || this.load.isLoading()) return
    for (const [key, url] of missing) {
      this.load.image(key, url)
    }
    this.load.start()
  }

  private resetAllKeys(): void {
    if (this.keys) {
      for (const key of Object.values(this.keys)) {
        key?.reset()
      }
    }
    this.input?.keyboard?.resetKeys()
    resetVirtualInput()
  }

  private startFloor(floor: ShmupFloor, atBoss: boolean, showOverlay: boolean): void {
    this.resetAllKeys()
    this.clearAllEntities()
    this.currentFloor = floor
    this.stageElapsed = 0
    this.waveIndex = 0
    this.bossActive = false
    this.bossDefeated = false
    this.bossDefeatTimer = 0
    this.finisherReady = false
    this.finisherActive = false
    this.finisherTimer = 0
    this.finisherPrompt?.destroy()
    this.finisherPrompt = undefined
    this.finisherSeal?.destroy()
    this.finisherSeal = undefined
    this.finisherBeam?.destroy()
    this.finisherBeam = undefined
    this.laser = { phase: 'idle', timer: 0, angle: 0, hitCd: 0 }
    this.furnace = { phase: 'idle', timer: 0, hitCd: 0 }
    this.dive = { phase: 'idle', timer: 0, lockX: W / 2, hitDone: false }
    this.flush = { phase: 'idle', timer: 7.5, hitCd: 0 }
    this.nullSector = { phase: 'idle', timer: 8.0, zone: 0, hitCd: 0, rifts: [] }
    this.rewind = { phase: 'idle', timer: 9.0 }
    this.portalSpawnTimer = 6.5
    this.ghostSniperTimer = 8.0
    this.boss10SlowTimer = 0
    this.fwGate = { active: false, y: -40, gapX: W / 2, gapW: 210, timer: 6.0, passed: false, hitCd: 0 }
    this.rootOverrideTimer = 0
    this.gridLock = { phase: 'idle', timer: 4.5, safeA: 1, safeB: 4, hitCd: 0 }
    this.kill9 = { phase: 'idle', timer: 3.8, ang: Math.PI / 2, hitCd: 0 }
    this.boss12Phase = 1
    this.boss12Desperation = false
    this.usedFinisher = false
    this.formatJudge = { active: false, timer: 9.0, charge: 0, maxCharge: 6.8 }
    this.midbossBeam = { phase: 'idle', timer: 0, leftX: 0, rightX: 0, hitCd: 0 }
    this.judgeBeams = { phase: 'idle', timer: 5.5, mode: 'inward', progress: 0, hitCd: 0 }
    this.karmaBolts = []
    this.karmaBoltCd = 4.0
    this.cameras.main.setZoom(1).setScroll(0, 0)
    this.heroHistory = []
    this.heroHistoryTimer = 0
    this.updateWingmanVisibility()

    this.ensureFloorAssets(floor, () => {
      this.applyFloorTheme(floor)
      this.prefetchNextFloorAssets(floor)
      if (atBoss) {
        this.floorIntroPaused = false
        setBgmTrack(floor === 12 ? 'boss_true_yeomra' : 'boss_act2')
        this.spawnBossForFloor(floor)
      } else {
        setBgmTrack(FLOOR_THEME[floor].waveBgm)
        if (showOverlay) {
          this.floorIntroPaused = true
          this.bus.emit('floorTransition', { floor })
        } else {
          this.floorIntroPaused = false
          this.setBanner(
            floor === 9
              ? '9층 무한 루프 천궁 — 보라 코어 파괴 이득 · 빨강 코어 파괴 금지!'
              : `${FLOOR_THEME[floor].stageLabel} 돌파 개시!`,
            floor === 9 ? 3.4 : 2.4
          )
          if (floor === 9) this.showFloor9Guide()
        }
      }
      this.emitHud()
    })
  }

  applyBrandChoice(_choice: BrandChoice): void {}

  applyAct2Choice(choice: Act2ChoiceCard): void {
    switch (choice.id) {
      case 'shmup_dmg':
        this.patchDmgBonus += 0.09
        break
      case 'shmup_rate':
        this.patchRateBonus += 0.08
        break
      case 'shmup_hp':
        this.heroMaxHp += 20
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 35)
        this.bombs = Math.min(this.maxBombs, this.bombs + 1)
        break
      case 'shmup_skill':
        this.patchSubCdBonus += 0.8
        this.patchMissileBonus += 0.16
        break
      case 'shmup_hyper':
        this.patchHyperGainBonus += 0.22
        this.patchHyperDurBonus += 0.7
        break
      case 'shmup_pierce':
        this.patchPierceBonus += 1
        this.patchDmgBonus += 0.05
        break
    }
    this.patchPickedCount += 1
    playSound('clear')
    if (this.pendingDevPatchPicks > 0) {
      this.pendingDevPatchPicks -= 1
      this.heroHp = this.heroMaxHp
      this.emitHud()
      if (this.pendingDevPatchPicks > 0) {
        this.emitDevPatchModal()
      } else {
        this.awaitingPatchChoice = false
        this.iFrame = 1.5
        this.resetAllKeys()
      }
      return
    }
    this.awaitingPatchChoice = false
    this.resetAllKeys()
    this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 20)
    this.iFrame = 1.5
    if (this.currentFloor < 12) {
      this.startFloor((this.currentFloor + 1) as ShmupFloor, false, true)
    }
  }

  private beginDevPatchPicks(floor: ShmupFloor): void {
    const total = floor - 7
    if (total <= 0) return
    this.resetAllKeys()
    this.totalDevPatchPicks = total
    this.pendingDevPatchPicks = total
    this.awaitingPatchChoice = true
    this.emitDevPatchModal()
  }

  private emitDevPatchModal(): void {
    const picked = this.totalDevPatchPicks - this.pendingDevPatchPicks
    this.bus.emit('act2Choices', {
      title: `[DEV] ${this.currentFloor}층 진입 패치 선택 (${picked + 1}/${this.totalDevPatchPicks})`,
      subtitle: '원하는 soul.json 패치를 고른 뒤 전투를 시작합니다. (숫자 1~6 또는 클릭)',
      choices: [...SHMUP_PATCH_POOL],
    })
  }

  private getEffectiveSubCdMax(): number {
    return Math.max(3.5, this.subCdMax - this.patchSubCdBonus)
  }

  private getEffectiveHyperDur(): number {
    return 4.0 + this.patchHyperDurBonus
  }

  private resolveInitialPowerLevel(floor: ShmupFloor, atBoss: boolean): number {
    if (floor >= 10 || atBoss) return this.maxPowerLevel
    if (floor === 9) return 8
    if (floor === 8) return 4
    return 1
  }

  private addHyperGaugeOrExtend(gaugeGain: number, extendSec: number): 'extended' | 'activated' | 'charged' {
    if (this.hyperTimer > 0) {
      this.hyperTimer = Math.min(this.getEffectiveHyperDur() + 2.5, this.hyperTimer + extendSec)
      return 'extended'
    }
    this.hyperGauge = Math.min(100, this.hyperGauge + gaugeGain * (1 + this.patchHyperGainBonus))
    if (this.hyperGauge >= 100) {
      this.hyperGauge = 0
      const hDur = this.getEffectiveHyperDur()
      this.hyperTimer = hDur
      playSound('clear')
      this.cameras.main.shake(150, 0.008)
      this.spawnRing(this.heroX, this.heroY, 0xfde047, 200, 340)
      this.spawnToast(this.heroX, this.heroY - 48, `⚡ HYPER OVERDRIVE! (${hDur.toFixed(0)}s)`, '#fde047')
      for (const ob of this.bullets) {
        if (!ob.dead && ob.fromEnemy && Math.hypot(ob.x - this.heroX, ob.y - this.heroY) <= 190) {
          ob.dead = true
          this.spawnFlash(ob.x, ob.y, 0xfde047, 0.45, 120)
          ob.sprite.destroy()
          ob.glow?.destroy()
        }
      }
      return 'activated'
    }
    return 'charged'
  }

  private showFinisherPrompt(): void {
    this.finisherPrompt?.destroy()
    const touch = isTouchDevice()
    const y = touch ? H - 146 : H - 96
    const bg = this.add
      .rectangle(W / 2, y, 620, 74, 0x051412, 0.9)
      .setStrokeStyle(3, 0x4ade80, 0.98)
    const glowRect = this.add
      .rectangle(W / 2, y, 636, 86, 0x4ade80, 0.18)
      .setBlendMode(Phaser.BlendModes.ADD)
    const title = this.add
      .text(
        W / 2,
        y - 13,
        touch
          ? '✨ 영혼의 공명 — 미련의 불씨 최대 해방 ✨'
          : '⚡ [ T ] 영혼의 공명 — 미련의 불씨 최대 해방 ⚡',
        {
          fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
          fontSize: '21px',
          fontStyle: 'bold',
          color: '#fde047',
          stroke: '#022c22',
          strokeThickness: 5,
        },
      )
      .setOrigin(0.5)
    const sub = this.add
      .text(
        W / 2,
        y + 17,
        touch
          ? '1층부터 함께한 영혼의 빛이 깨어났습니다! 하단 [영혼의 일격] 버튼을 터치하세요'
          : '1층부터 함께한 영혼의 빛이 깨어났습니다! [T] 키로 최후의 일격을 해방하세요',
        {
          fontFamily: 'Noto Sans KR, sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#86efac',
          stroke: '#05070c',
          strokeThickness: 3,
        },
      )
      .setOrigin(0.5)
    const c = this.add.container(0, 0, [glowRect, bg, title, sub]).setDepth(65)
    this.finisherPrompt = c
    this.tweens.add({
      targets: [glowRect, bg],
      alpha: 0.55,
      duration: 380,
      yoyo: true,
      repeat: -1,
      ease: 'Sine.easeInOut',
    })
  }

  private destroyFinisherFx(): void {
    this.finisherPrompt?.destroy()
    this.finisherPrompt = undefined
    this.finisherSeal?.destroy()
    this.finisherSeal = undefined
    this.finisherBeam?.destroy()
    this.finisherBeam = undefined
  }

  private showFloor9Guide(): void {
    if (this.shownFloor9Guide) return
    this.shownFloor9Guide = true
    this.guidePaused = true
    this.resetAllKeys()
    this.floor9GuideCleanup?.()
    this.floor9GuideContainer?.destroy()

    const dim = this.add.rectangle(W / 2, H / 2, W, H, 0x05070e, 0.72).setInteractive()
    const card = this.add
      .rectangle(W / 2, H / 2, 680, 356, 0x0c0b18, 0.96)
      .setStrokeStyle(2, 0xa855f7, 0.85)
    const icon = this.textures.exists('shmup-fx-loopgate')
      ? this.add.image(W / 2 - 220, H / 2 - 118, 'shmup-fx-loopgate').setScale(0.32)
      : null
    const title = this.add
      .text(W / 2 + (icon ? 20 : 0), H / 2 - 122, '제9층 무한 루프 천궁 — 핵심 기믹 안내', {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '23px',
        fontStyle: 'bold',
        color: '#f5f3ff',
      })
      .setOrigin(0.5)
    const divider = this.add.rectangle(W / 2, H / 2 - 82, 590, 1.5, 0xa855f7, 0.45)

    const row1 = this.add
      .text(W / 2, H / 2 - 42, '🟣 보라 위상 (3.5s) 파괴 → 탄막 소거 · HP +10 · HYPER +40% · 보스 -550', {
        fontFamily: 'Noto Sans KR, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#e9d5ff',
      })
      .setOrigin(0.5)
    const row2 = this.add
      .text(W / 2, H / 2 + 6, '🔴 빨강 위상 (3.0s) 파괴 금지! → 12발 보복탄 · 보스 +600 회복 (웨이브: 잡몹 소환)', {
        fontFamily: 'Noto Sans KR, sans-serif',
        fontSize: '14.5px',
        fontStyle: 'bold',
        color: '#ff8a93',
      })
      .setOrigin(0.5)
    const row3 = this.add
      .text(W / 2, H / 2 + 54, '⏳ TIME REWIND → 시간 정지 후 적 탄막 역재생 + 하단 잔상 탄환 주의', {
        fontFamily: 'Noto Sans KR, sans-serif',
        fontSize: '14.5px',
        color: '#fde68a',
      })
      .setOrigin(0.5)
    const tip = this.add
      .text(W / 2, H / 2 + 92, '※ 위상 전환 0.6초 전 깜빡임 + 목탁 예고음! [Q]로 잠깐 사격 중지 가능', {
        fontFamily: 'Noto Sans KR, sans-serif',
        fontSize: '12.5px',
        color: '#94a3b8',
      })
      .setOrigin(0.5)
    const footer = this.add
      .text(W / 2, H / 2 + 138, '[ENTER] 또는 [SPACE] / 화면 클릭으로 출격', {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '15px',
        fontStyle: 'bold',
        color: '#fde047',
      })
      .setOrigin(0.5)

    const items: Phaser.GameObjects.GameObject[] = [dim, card, title, divider, row1, row2, row3, tip, footer]
    if (icon) items.push(icon)
    const container = this.add.container(0, 0, items).setDepth(50)
    this.floor9GuideContainer = container

    let armed = false
    const armTimer = this.time.delayedCall(250, () => {
      armed = true
    })
    const close = () => {
      if (!armed) return
      cleanup()
      this.floor9GuideContainer?.destroy()
      this.floor9GuideContainer = undefined
      this.guidePaused = false
      playSound('soul')
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Enter' || ev.key === ' ') {
        ev.preventDefault()
        close()
      }
    }
    const cleanup = () => {
      armTimer.remove(false)
      window.removeEventListener('keydown', onKey)
      dim.off('pointerdown', close)
      if (this.floor9GuideCleanup === cleanup) this.floor9GuideCleanup = undefined
    }
    this.floor9GuideCleanup = cleanup
    window.addEventListener('keydown', onKey)
    dim.on('pointerdown', close)
  }

  resumeFromFloorTransition(): void {
    this.floorIntroPaused = false
    this.resetAllKeys()
    this.setBanner(
      this.currentFloor === 9
        ? '9층 무한 루프 천궁 — 보라 코어 파괴 이득 · 빨강 코어 파괴 금지!'
        : `${FLOOR_THEME[this.currentFloor].stageLabel} — [F] 포메이션 · [SPACE] 대시 · [R] 폭탄`,
      this.currentFloor === 9 ? 3.4 : 2.8
    )
    if (this.currentFloor === 9) this.showFloor9Guide()
    this.emitHud()
  }

  resumeFromControlsGuide(): void {
    this.guidePaused = false
    this.resetAllKeys()
  }

  setUserPaused(paused: boolean): void {
    if (this.userPaused === paused) return
    this.userPaused = paused
    this.resetAllKeys()
    if (paused) this.scene.pause()
    else this.scene.resume()
  }

  jumpToRoom(roomNum: number): void {
    const dest = roomToFloor(roomNum)
    this.guidePaused = false
    this.awaitingPatchChoice = false
    this.resetAllKeys()
    this.pendingDevPatchPicks = 0
    this.totalDevPatchPicks = 0
    this.runEnded = false
    this.patchDmgBonus = 0
    this.patchRateBonus = 0
    this.patchSubCdBonus = 0
    this.patchMissileBonus = 0
    this.patchHyperGainBonus = 0
    this.patchHyperDurBonus = 0
    this.patchPierceBonus = 0
    this.patchPickedCount = 0
    this.finisherReady = false
    this.finisherActive = false
    this.finisherTimer = 0
    this.destroyFinisherFx()
    this.heroMaxHp = Math.max(100, this.cfg.profile.max_hp)
    this.heroHp = this.heroMaxHp
    this.bombs = 2
    this.powerLevel = this.resolveInitialPowerLevel(dest.floor, dest.atBoss)
    this.wingmanCount = dest.atBoss || dest.floor >= 9 ? 2 : 1
    this.formation = 'wide'
    this.formationCd = 0
    if (dest.floor === 9) this.shownFloor9Guide = false
    this.startFloor(dest.floor, dest.atBoss, false)
    if (dest.floor >= 8) {
      this.beginDevPatchPicks(dest.floor)
    }
  }

  private clearAllEntities(): void {
    for (const e of this.enemies) {
      e.sprite.destroy()
      e.shadow?.destroy()
      e.glow?.destroy()
      e.label?.destroy()
    }
    this.enemies = []
    for (const sh of this.soulShards) {
      sh.sprite.destroy()
      sh.glow.destroy()
    }
    this.soulShards = []
    this.formatJudge = { active: false, timer: 9.0, charge: 0, maxCharge: 6.8 }
    this.boss12Desperation = false
    this.judgeBeams.phase = 'idle'
    this.karmaBolts = []
    this.gridLock.phase = 'idle'
    this.kill9.phase = 'idle'
    this.midbossBeam = { phase: 'idle', timer: 0, leftX: 0, rightX: 0, hitCd: 0 }
    this.cameras?.main?.setZoom(1).setScroll(0, 0)
    this.floor9GuideCleanup?.()
    this.floor9GuideContainer?.destroy()
    this.floor9GuideContainer = undefined
    this.warningContainer?.destroy()
    this.warningContainer = undefined
    this.destroyFinisherFx()
    this.furnaceBeam?.destroy()
    this.furnaceBeam = undefined
    this.furnaceMuzzle?.destroy()
    this.furnaceMuzzle = undefined
    this.furnaceCore?.destroy()
    this.furnaceCore = undefined
    this.flushLabel?.destroy()
    this.flushLabel = undefined
    for (const s of this.nullSeams) s.destroy()
    this.nullSeams = []
    for (const m of this.nullMuzzles) m.destroy()
    this.nullMuzzles = []
    this.nullLabel?.destroy()
    this.nullLabel = undefined
    this.rewindDial?.destroy()
    this.rewindDial = undefined
    this.rewindLabel?.destroy()
    this.rewindLabel = undefined
    for (const r of this.nullSector.rifts) r.destroy()
    this.nullSector.rifts = []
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
    for (const sh of this.soulShards) {
      sh.sprite.destroy()
      sh.glow.destroy()
    }
    this.soulShards = []
    this.cameras.main.setZoom(1).setScroll(0, 0)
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
      if (this.sparks.length >= (isTouchDevice() ? 55 : 120)) this.sparks.shift()?.obj.destroy()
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

  private spawnContractingRing(x: number, y: number, tint: number, startRadius: number, duration = 560): void {
    const ring = this.add
      .image(x, y, 'fx-ring-brush')
      .setDepth(28)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(tint)
      .setScale((startRadius * 2.1) / 256)
      .setAlpha(0.75)
    this.tweens.add({
      targets: ring,
      scale: 0.16,
      alpha: 0.12,
      duration,
      ease: 'Cubic.easeIn',
      onComplete: () => ring.destroy(),
    })
  }

  private ensureFurnaceFx(): {
    beam: Phaser.GameObjects.TileSprite
    muzzle: Phaser.GameObjects.Image
    core: Phaser.GameObjects.Image
  } {
    if (!this.furnaceBeam) {
      this.furnaceBeam = this.add
        .tileSprite(W / 2, 0, 112, H, 'fx-beam-slice')
        .setOrigin(0.5, 0)
        .setDepth(24)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setVisible(false)
    }
    if (!this.furnaceMuzzle) {
      this.furnaceMuzzle = this.add
        .image(W / 2, 0, 'fx-glow')
        .setDepth(25)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff6b2b)
        .setVisible(false)
    }
    if (!this.furnaceCore) {
      this.furnaceCore = this.add
        .image(W / 2, 0, 'fx-glow')
        .setDepth(26)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xfff3b0)
        .setVisible(false)
    }
    return { beam: this.furnaceBeam, muzzle: this.furnaceMuzzle, core: this.furnaceCore }
  }

  private hideFurnaceFx(): void {
    this.furnaceBeam?.setVisible(false)
    this.furnaceMuzzle?.setVisible(false)
    this.furnaceCore?.setVisible(false)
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
      loopSplit?: boolean
      texture?: string
      rotateToVel?: boolean
      rotOffset?: number
      useAddBlend?: boolean
      spin?: number
      accel?: number
    }
  ): void {
    const tex = opts.texture ?? (opts.fromEnemy ? 'shmup-shot-enemy' : 'shmup-shot-main')
    const rotOffset = opts.rotOffset ?? (tex === 'shmup-shot-main' || tex === 'shmup-shot-missile' ? Math.PI / 2 : 0)
    const sprite = this.add
      .image(x, y, tex)
      .setDepth(opts.fromEnemy ? 25 : 22)
      .setScale(opts.scale ?? (opts.fromEnemy ? 0.24 : 0.36))
    if (opts.rotateToVel) sprite.setRotation(Math.atan2(vy, vx) + rotOffset)
    const addBlend = opts.useAddBlend ?? tex === 'fx-glow'
    const keepNativeColor =
      tex === 'proj-enemy-ember' ||
      tex === 'shmup-shot-main' ||
      tex === 'shmup-shot-missile' ||
      tex === 'shmup-fx-skill-beam'
    if (!keepNativeColor) {
      if (opts.tint !== 0xffffff) sprite.setTint(opts.tint)
      if (addBlend) sprite.setBlendMode(Phaser.BlendModes.ADD)
    }
    const glow =
      !opts.fromEnemy && tex === 'shmup-shot-main'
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
      loopSplit: opts.loopSplit,
      rotateToVel: opts.rotateToVel,
      rotOffset,
      spin: opts.spin,
      accel: opts.accel,
      life: opts.homing && !opts.fromEnemy ? 2.8 : 6.5,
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
      paper: { tex: 'shmup-f7-mob1', hp: 52, scale: 0.21, radius: 17, fire: 1.45 + Math.random() * 0.55 },
      can: { tex: 'shmup-f7-mob2', hp: 105, scale: 0.24, radius: 20, fire: 1.45 + Math.random() * 0.45 },
      mid: { tex: 'shmup-f7-mid', hp: 660, scale: 0.37, radius: 42, fire: 1.35, glow: 0xf59e0b },
      boss: { tex: 'shmup-f7-boss', hp: 6400, scale: 0.6, radius: 84, fire: 1.35, glow: 0xff5a1f },
      wing: { tex: 'shmup-f7-wing', hp: 1650, scale: 0.33, radius: 32, fire: 1.85 },
      cable: { tex: 'shmup-f8-mob1', hp: 105, scale: 0.21, radius: 18, fire: 0.95 + Math.random() * 0.4 },
      mineLayer: { tex: 'shmup-f8-mob2', hp: 175, scale: 0.24, radius: 20, fire: 1.7 },
      mine: { tex: 'proj-enemy-ember', hp: 56, scale: 0.4, radius: 17, fire: 2.6, tint: 0x22d3ee, glow: 0x22d3ee },
      cruiser: { tex: 'shmup-f8-mid', hp: 1150, scale: 0.37, radius: 42, fire: 1.0, glow: 0x2dd4bf },
      boss8: { tex: 'shmup-f8-boss', hp: 10800, scale: 0.62, radius: 86, fire: 1.15, glow: 0x22d3ee },
      anchor: { tex: 'shmup-f8-anchor', hp: 2000, scale: 0.31, radius: 30, fire: 1.65, glow: 0xff2a3c },
      saw: { tex: 'shmup-f9-mob1', hp: 125, scale: 0.21, radius: 18, fire: 0.9 + Math.random() * 0.4 },
      fork: { tex: 'shmup-f9-mob2', hp: 210, scale: 0.24, radius: 21, fire: 1.3 },
      forkMini: { tex: 'shmup-f9-mob1', hp: 58, scale: 0.16, radius: 14, fire: 1.15, tint: 0xf472b6 },
      frigate: { tex: 'shmup-f9-mid', hp: 1450, scale: 0.38, radius: 44, fire: 0.95, glow: 0xc084fc },
      boss9: { tex: 'shmup-f9-boss', hp: 14500, scale: 0.64, radius: 88, fire: 1.1, glow: 0xf43f5e },
      node: { tex: 'shmup-f9-node', hp: 2600, scale: 0.32, radius: 32, fire: 1.45, glow: 0xa855f7 },
      portal: {
        tex: 'shmup-fx-loopgate',
        hp: this.currentFloor >= 12 ? 2600 : this.currentFloor >= 11 ? 2400 : this.currentFloor >= 10 ? 2200 : 1900,
        scale: 0.56,
        radius: 52,
        fire: 1.5,
        glow: 0xa855f7,
      },
      revertDrone: { tex: 'shmup-f10-mob1', hp: 145, scale: 0.24, radius: 20, fire: 1.3 },
      hourglass: { tex: 'shmup-f10-mob2', hp: 250, scale: 0.28, radius: 24, fire: 1.5 },
      chronos: { tex: 'shmup-f10-mid', hp: 1700, scale: 0.42, radius: 46, fire: 1.25, glow: 0xf59e0b },
      boss10: { tex: 'shmup-f10-boss', hp: 19000, scale: 0.72, radius: 96, fire: 1.15, glow: 0xf59e0b },
      engine: { tex: 'shmup-f10-engine', hp: 3000, scale: 0.38, radius: 36, fire: 1.5, glow: 0xf59e0b },
      firewall: { tex: 'shmup-f11-mob1', hp: 190, scale: 0.28, radius: 22, fire: 1.4 },
      audit: { tex: 'shmup-f11-mob2', hp: 295, scale: 0.27, radius: 22, fire: 1.55 },
      daemon: { tex: 'shmup-f11-mid', hp: 2100, scale: 0.42, radius: 46, fire: 1.25, glow: 0xfacc15 },
      boss11: { tex: 'shmup-f11-boss', hp: 24500, scale: 0.74, radius: 98, fire: 1.15, glow: 0xfacc15 },
      authNode: { tex: 'shmup-f11-node', hp: 3400, scale: 0.36, radius: 34, fire: 1.45, glow: 0xfacc15 },
      voidShard: { tex: 'shmup-f12-mob1', hp: 210, scale: 0.27, radius: 22, fire: 1.65 },
      yeomraGuard: { tex: 'shmup-f12-mid', hp: 2500, scale: 0.48, radius: 50, fire: 1.15, glow: 0xe63946 },
      tribunalMidboss: { tex: 'shmup-f12-midboss', hp: 9200, scale: 0.44, radius: 66, fire: 1.35, glow: 0xe63946 },
      boss12: { tex: 'shmup-f12-boss', hp: 50000, scale: 0.88, radius: 130, fire: 1.0, glow: 0xe63946 },
      karmaScale: { tex: 'shmup-f12-scale', hp: 5200, scale: 0.42, radius: 40, fire: 1.35, glow: 0xfde047 },
    }
    const spec = specs[kind]
    const hardMult = this.cfg.karmaHardMode ? 1.3 : 1
    const maxHp = Math.round(spec.hp * hardMult)
    const sprite = this.add.image(x, y, spec.tex).setScale(spec.scale).setDepth(kind === 'boss' || kind === 'boss8' || kind === 'boss9' || kind === 'boss10' || kind === 'boss11' || kind === 'boss12' ? 16 : kind === 'tribunalMidboss' ? 17 : 18)
    if (spec.tint !== undefined) sprite.setTint(spec.tint)
    if (kind === 'wing' && opts?.wingSide === 1) sprite.setFlipX(true)
    const shadow =
      kind !== 'mine' && kind !== 'portal'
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
            .setScale(kind.startsWith('boss') ? 2.5 : kind === 'tribunalMidboss' ? 1.75 : kind === 'mine' ? 0.82 : 1.15)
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
      ...(kind === 'portal'
        ? {
            phaseMode: 'purple' as const,
            phaseTimer: this.currentFloor >= 10 ? 3.2 : 3.5,
            phaseWarnPlayed: false,
            label: this.add
              .text(x, y - spec.radius - 26, '🟣 파괴 이득', {
                fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
                fontSize: '13px',
                fontStyle: 'bold',
                color: '#e9d5ff',
                stroke: '#05070c',
                strokeThickness: 4,
              })
              .setOrigin(0.5)
              .setDepth(30),
          }
        : {}),
    }
    this.enemies.push(enemy)
    return enemy
  }

  private isMainBoss(e: ShmupEnemy): boolean {
    return e.kind === 'boss' || e.kind === 'boss8' || e.kind === 'boss9' || e.kind === 'boss10' || e.kind === 'boss11' || e.kind === 'boss12'
  }

  private isSubPart(e: ShmupEnemy): boolean {
    return e.kind === 'wing' || e.kind === 'anchor' || e.kind === 'node' || e.kind === 'engine' || e.kind === 'authNode' || e.kind === 'karmaScale'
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
    } else if (floor === 9) {
      this.setBanner('⚠ WARNING — 「데드락 오버로드 전함」 · 십자 레이저 주의!', 3.2)
      const boss = this.spawnEnemy('boss9', W / 2, -150, { targetY: 165 })
      for (let i = 0; i < 2; i++) this.spawnEnemy('node', W / 2, -100, { orbitIndex: i, orbitCount: 2, parentId: boss.id })
      this.laser = { phase: 'idle', timer: 3.4, angle: 0, hitCd: 0 }
    } else if (floor === 10) {
      this.boss10SlowTimer = 0
      this.setBanner('⚠ WARNING — 「리버트 크로노스 모함」 · 모래시계 엔진 2기 파괴 시 시간 둔화 & 각성!', 3.2)
      const boss = this.spawnEnemy('boss10', W / 2, -150, { targetY: 165 })
      this.spawnEnemy('engine', W / 2 - 148, -132, { wingSide: -1, parentId: boss.id })
      this.spawnEnemy('engine', W / 2 + 148, -132, { wingSide: 1, parentId: boss.id })
      this.laser = { phase: 'idle', timer: 3.6, angle: 0, hitCd: 0 }
    } else if (floor === 11) {
      this.gridLock = { phase: 'idle', timer: 4.5, safeA: 1, safeB: 4, hitCd: 0 }
      this.kill9 = { phase: 'idle', timer: 3.8, ang: Math.PI / 2, hitCd: 0 }
      this.setBanner('⚠ WARNING — 「커널 아키텍트 요새」 · 인증 방벽 노드 2기 파괴!', 3.2)
      const boss = this.spawnEnemy('boss11', W / 2, -150, { targetY: 165 })
      for (let i = 0; i < 2; i++) this.spawnEnemy('authNode', W / 2, -100, { orbitIndex: i, orbitCount: 2, parentId: boss.id })
    } else {
      this.boss12Phase = 1
      this.formatJudge = { active: false, timer: 9.0, charge: 0, maxCharge: 5.0 }
      this.setBanner('⚠ FINAL WARNING — 「진·염라 · 업경대 전함」 · 죄업의 저울 2기 파괴!', 3.4)
      const boss = this.spawnEnemy('boss12', W / 2, -240, { targetY: 68 })
      this.spawnEnemy('karmaScale', W / 2 - 250, -100, { wingSide: -1, parentId: boss.id })
      this.spawnEnemy('karmaScale', W / 2 + 250, -100, { wingSide: 1, parentId: boss.id })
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

  private toggleFormation(): void {
    if (this.formationCd > 0) return
    this.formationCd = 0.25
    this.formation = this.formation === 'wide' ? 'focus' : 'wide'
    playSound('soul')
    const isFocus = this.formation === 'focus'
    this.spawnRing(this.heroX, this.heroY, isFocus ? 0xfde047 : 0x38bdf8, 68, 220)
    this.spawnToast(this.heroX, this.heroY - 46, isFocus ? '⚡ FOCUS 집중 포화 (+25%)' : '🌊 WIDE 광역 확산', isFocus ? '#fde047' : '#38bdf8')
    this.emitHud()
  }

  private triggerSubBurst(): void {
    if (this.subCd > 0) return
    this.subCd = this.getEffectiveSubCdMax()
    playSound('soul')
    this.spawnRing(this.heroX, this.heroY, 0x22d3ee, 118)
    this.spawnBullet(this.heroX, this.heroY - 28, 0, -780, {
      dmg: Math.round(165 * (1 + this.patchDmgBonus * 1.33)),
      fromEnemy: false,
      texture: 'shmup-fx-skill-beam',
      tint: 0xffffff,
      scale: 0.62,
      radius: 72,
      pierce: 99,
      rotateToVel: true,
      rotOffset: Math.PI / 2,
    })
    const missileDmg = Math.round(36 * (1 + this.patchDmgBonus + this.patchMissileBonus))
    for (const off of [-0.46, -0.22, 0.22, 0.46]) {
      const ang = -Math.PI / 2 + off
      this.spawnBullet(this.heroX, this.heroY - 18, Math.cos(ang) * 720, Math.sin(ang) * 720, {
        dmg: missileDmg,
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
    this.spawnToast(this.heroX, this.heroY - 46, '⚡ FORCE PUSH!', '#67e8f9')
  }

  private firePlayerGuns(): void {
    const isFocus = this.formation === 'focus'
    const dmgMult = (isFocus ? 1.25 : 1.0) * (this.hyperTimer > 0 ? 1.25 : 1.0) * (1 + this.patchDmgBonus)
    const rateMult = (this.hyperTimer > 0 ? 1.35 : 1.0) * (1 + this.patchRateBonus)
    const lvl = this.powerLevel
    const baseCd =
      lvl >= 12 ? 0.110 :
      lvl >= 11 ? 0.112 :
      lvl >= 9 ? 0.115 :
      lvl >= 8 ? 0.118 :
      lvl >= 7 ? 0.120 :
      lvl >= 6 ? 0.122 :
      lvl >= 5 ? 0.124 :
      lvl >= 4 ? 0.128 :
      lvl >= 2 ? 0.130 :
      0.135
    this.fireCd = baseCd / rateMult
    const y = this.heroY - 22
    const spreadOx = isFocus ? 0.65 : 1.0
    const spreadVx = isFocus ? 0.22 : 1.15
    const mainVy = isFocus ? -1120 : -980
    const mainTint = isFocus ? 0xfde047 : 0xf5c542
    const bonusPierce = this.patchPierceBonus
    if (lvl <= 1) {
      this.spawnBullet(this.heroX - 11 * spreadOx, y, 0, mainVy, { dmg: Math.round(20 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: mainTint, scale: 0.34, radius: 9, pierce: bonusPierce, rotateToVel: true })
      this.spawnBullet(this.heroX + 11 * spreadOx, y, 0, mainVy, { dmg: Math.round(20 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: mainTint, scale: 0.34, radius: 9, pierce: bonusPierce, rotateToVel: true })
    } else if (lvl === 2) {
      this.spawnBullet(this.heroX - 12 * spreadOx, y, 0, mainVy, { dmg: Math.round(23 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: mainTint, scale: 0.36, radius: 9, pierce: bonusPierce, rotateToVel: true })
      this.spawnBullet(this.heroX + 12 * spreadOx, y, 0, mainVy, { dmg: Math.round(23 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: mainTint, scale: 0.36, radius: 9, pierce: bonusPierce, rotateToVel: true })
    } else if (lvl === 3) {
      for (const ox of [-15, 0, 15]) {
        this.spawnBullet(this.heroX + ox * spreadOx, y, 0, mainVy - 15, { dmg: Math.round(19 * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: mainTint, scale: 0.36, radius: 9, pierce: bonusPierce, rotateToVel: true })
      }
    } else if (lvl <= 5) {
      const mDmg = lvl === 4 ? 20 : 22
      const sDmg = lvl === 4 ? 17 : 19
      for (const ox of [-13, 13]) {
        this.spawnBullet(this.heroX + ox * spreadOx, y, 0, mainVy - 20, { dmg: Math.round(mDmg * dmgMult), fromEnemy: false, texture: 'shmup-shot-main', tint: mainTint, scale: 0.37, radius: 9, pierce: bonusPierce, rotateToVel: true })
      }
      this.spawnBullet(this.heroX - 24 * spreadOx, y + 6, -150 * spreadVx, mainVy + 55, { dmg: Math.round(sDmg * dmgMult), fromEnemy: false, texture: 'shmup-shot-missile', tint: 0xffffff, scale: 0.35, radius: 9, pierce: bonusPierce, rotateToVel: true })
      this.spawnBullet(this.heroX + 24 * spreadOx, y + 6, 150 * spreadVx, mainVy + 55, { dmg: Math.round(sDmg * dmgMult), fromEnemy: false, texture: 'shmup-shot-missile', tint: 0xffffff, scale: 0.35, radius: 9, pierce: bonusPierce, rotateToVel: true })
    } else {
      const table: Record<number, [number, number, number]> = {
        6: [17, 17, 15],
        7: [19, 19, 16],
        8: [20, 20, 17],
        9: [21, 21, 18],
        10: [21, 20, 19],
        11: [22, 21, 20],
        12: [24, 22, 22],
      }
      const [cDmg, iDmg, oDmg] = table[Math.min(12, lvl)]
      const pVal = (lvl >= 10 ? 1 : 0) + bonusPierce
      const isMax = lvl >= 12
      const specs = [
        { ox: -30, vx: -220, tex: 'shmup-shot-missile', tint: 0xffffff, sc: isMax ? 0.39 : 0.37, dmg: oDmg },
        { ox: -15, vx: -65, tex: 'shmup-shot-main', tint: 0xfde047, sc: isMax ? 0.40 : 0.38, dmg: iDmg },
        { ox: 0, vx: 0, tex: 'shmup-shot-main', tint: 0xfde047, sc: isMax ? 0.44 : 0.41, dmg: cDmg },
        { ox: 15, vx: 65, tex: 'shmup-shot-main', tint: 0xfde047, sc: isMax ? 0.40 : 0.38, dmg: iDmg },
        { ox: 30, vx: 220, tex: 'shmup-shot-missile', tint: 0xffffff, sc: isMax ? 0.39 : 0.37, dmg: oDmg },
      ]
      for (const sp of specs) {
        this.spawnBullet(this.heroX + sp.ox * spreadOx, y, sp.vx * spreadVx, mainVy - 50, {
          dmg: Math.round(sp.dmg * dmgMult),
          fromEnemy: false,
          texture: sp.tex,
          tint: sp.tint,
          scale: sp.sc,
          radius: 10,
          pierce: pVal,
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
    this.iFrame = 0.85
    this.hitstop = 0.06
    this.cameras.main.shake(200, 0.012)
    this.spawnRing(this.heroX, this.heroY, 0xe63946, 72)
    this.spawnToast(this.heroX, this.heroY - 38, `-${scaled}`, '#ff6b6b')
    playSound('hit')
    if (this.heroHp <= 0) this.finishRun(false)
    this.emitHud()
  }

  private leakDamageHero(dmg: number, x: number): void {
    if (this.runEnded || this.bossDefeated) return
    this.heroHp = Math.max(0, this.heroHp - dmg)
    const tx = Phaser.Math.Clamp(x, 80, W - 80)
    this.spawnFlash(tx, H - 22, 0xf43f5e, 1.3, 220)
    this.spawnToast(tx, H - 48, `⚠ 돌파 허용 -${dmg}`, '#fb7185')
    this.cameras.main.shake(90, 0.005)
    playSound('hit')
    if (this.heroHp <= 0) this.finishRun(false)
    this.emitHud()
  }

  private clearEnemyBulletsWithFlash(): void {
    for (const b of this.bullets) {
      if (b.dead || !b.fromEnemy) continue
      b.dead = true
      this.spawnFlash(b.x, b.y, 0xfde047, 0.45, 150)
      b.sprite.destroy()
      b.glow?.destroy()
    }
  }

  private damageEnemy(e: ShmupEnemy, rawDmg: number, hitX?: number, hitY?: number): void {
    if (e.dead) return
    let dmg = this.rootOverrideTimer > 0 ? Math.round(rawDmg * 1.6) : rawDmg
    if (e.kind === 'firewall' && this.rootOverrideTimer <= 0 && (hitY ?? e.y) >= e.y - 4) {
      dmg = Math.max(1, Math.round(dmg * 0.6))
    }
    if (this.isMainBoss(e)) {
      if (e.groggyTimer > 0) dmg = Math.round(dmg * 1.35)
      else if (this.enemies.some((o) => this.isSubPart(o) && !o.dead)) {
        dmg = Math.max(1, Math.round(dmg * (e.kind === 'boss' ? 0.4 : 0.35)))
      }
    }

    e.hp = Math.max(0, e.hp - dmg)
    e.hitFlash = 0.065
    e.recoilY = this.isMainBoss(e) ? -3.5 : e.kind === 'tribunalMidboss' ? -2.8 : this.isSubPart(e) || e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate' ? -5 : -6.5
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
    if (dmg >= 55 || ((this.isMainBoss(e) || e.kind === 'tribunalMidboss' || this.isSubPart(e) || e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate') && this.dmgTextTick % 4 === 0)) {
      this.spawnToast(sx + (Math.random() - 0.5) * 20, sy - 16, `${dmg}`, dmg >= 55 ? '#fde047' : '#ffffff')
    }

    if (e.hp > 0) return

    e.dead = true
    this.kills += 1
    e.sprite.destroy()
    e.shadow?.destroy()
    e.glow?.destroy()
    e.label?.destroy()

    if (e.kind === 'fork') {
      this.spawnEnemy('forkMini', e.x - 24, e.y, { vx: -75, vy: 155 })
      this.spawnEnemy('forkMini', e.x + 24, e.y, { vx: 75, vy: 155 })
    }

    if (e.kind === 'portal') {
      if (e.phaseMode === 'red') {
        this.hitstop = 0.09
        this.cameras.main.shake(260, 0.014)
        this.spawnExplosion(e.x, e.y, 1.05)
        this.spawnRing(e.x, e.y, 0xff2a3c, 220, 420)
        playSound('hit')
        for (let k = 0; k < 12; k++) {
          const ang = (Math.PI * 2 * k) / 12
          this.spawnBullet(e.x, e.y, Math.cos(ang) * 255, Math.sin(ang) * 255, {
            dmg: 14,
            fromEnemy: true,
            texture: 'shmup-shot-enemy',
            tint: 0xff2a3c,
            scale: 0.25,
            radius: 7,
          })
        }
        const bossTgt = this.enemies.find((o) => (o.kind === 'boss9' || o.kind === 'boss10' || o.kind === 'boss11' || o.kind === 'boss12') && !o.dead)
        if (bossTgt) {
          bossTgt.hp = Math.min(bossTgt.maxHp, bossTgt.hp + 600)
          this.spawnFlash(bossTgt.x, bossTgt.y, 0xff2a3c, 3.2, 320)
          this.spawnToast(bossTgt.x, bossTgt.y - 36, '+600 HP!', '#ff6b6b')
          this.setBanner('⚠ 적색 폭주! 보스 HP +600 회복!', 2.4)
        } else {
          this.spawnEnemy('forkMini', e.x - 36, e.y, { vx: -60, vy: 155 })
          this.spawnEnemy('forkMini', e.x + 36, e.y, { vx: 60, vy: 155 })
          this.setBanner('⚠ 적색 폭주! 보복 탄막 + 망령 소환!', 2.2)
        }
      } else {
        this.hitstop = 0.09
        this.cameras.main.shake(220, 0.011)
        this.spawnExplosion(e.x, e.y, 1.05)
        this.spawnRing(e.x, e.y, 0xe879f9, 220, 420)
        this.spawnFlash(e.x, e.y, 0xfde047, 3.6, 360)
        playSound('gong')
        this.clearEnemyBulletsWithFlash()
        this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 8)
        this.spawnToast(this.heroX, this.heroY - 38, 'HP +8', '#4ade80')
        this.spawnDrop(e.x, e.y, 'P')
        if (this.hyperTimer <= 0) {
          this.hyperGauge = Math.min(100, this.hyperGauge + 40 * (1 + this.patchHyperGainBonus))
          if (this.hyperGauge >= 100) {
            this.hyperGauge = 0
            const hDur = this.getEffectiveHyperDur()
            this.hyperTimer = hDur
            playSound('clear')
            this.spawnRing(this.heroX, this.heroY, 0xfde047, 200, 340)
            this.spawnToast(this.heroX, this.heroY - 48, `⚡ HYPER OVERDRIVE! (${hDur.toFixed(0)}s)`, '#fde047')
          }
        }
        const bossTgt = this.enemies.find((o) => (o.kind === 'boss9' || o.kind === 'boss10' || o.kind === 'boss11' || o.kind === 'boss12') && !o.dead)
        if (bossTgt) {
          this.spawnFlash(bossTgt.x, bossTgt.y, 0xfde047, 3.2, 300)
          this.damageEnemy(bossTgt, 550, bossTgt.x, bossTgt.y)
          this.setBanner('💥 보라 코어 폭파! 탄막 소거 · HP+8 · 보스 -550!', 2.4)
        } else {
          this.setBanner('💥 보라 코어 폭파! 탄막 소거 · HP+8 · HYPER +40%!', 2.2)
        }
      }
    } else if (e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate' || e.kind === 'chronos' || e.kind === 'daemon' || e.kind === 'yeomraGuard') {
      this.hitstop = 0.075
      this.cameras.main.shake(220, 0.012)
      this.spawnExplosion(e.x, e.y, 0.85)
      this.spawnSparks(e.x, e.y, 18, 0xff9f1c, 420, 4.4)
      this.spawnFlash(e.x, e.y, 0xff5a1f, 3.0, 360)
      this.spawnRing(e.x, e.y, 0xfde047, 130)
      playSound('clear')
      this.spawnDrop(e.x - 26, e.y, 'P')
      this.spawnDrop(
        e.x + 26,
        e.y,
        this.wingmanCount < 2
          ? 'S'
          : (e.kind === 'frigate' || e.kind === 'daemon' || e.kind === 'yeomraGuard') && this.heroHp < this.heroMaxHp * 0.7
            ? 'H'
            : 'B'
      )
    } else if (e.kind === 'tribunalMidboss') {
      this.midbossBeam = { phase: 'idle', timer: 0, leftX: 0, rightX: 0, hitCd: 0 }
      this.laserGfx?.clear()
      this.hitstop = 0.14
      this.cameras.main.shake(340, 0.015)
      this.spawnExplosion(e.x, e.y, 1.25)
      this.spawnSparks(e.x, e.y, 26, 0xfde047, 480, 5.0)
      this.spawnFlash(e.x, e.y, 0xfde047, 4.6, 480)
      this.spawnRing(e.x, e.y, 0xe63946, 280, 480)
      this.clearEnemyBulletsWithFlash()
      playSound('clear')
      this.spawnDrop(e.x - 32, e.y, 'B')
      this.spawnDrop(e.x + 32, e.y, this.heroHp < this.heroMaxHp * 0.85 ? 'H' : 'P')
      this.setBanner('💥 업경 판관선 격침! 심판의 문이 열립니다 — 진·염라 강림!', 3.0)
    } else if (this.isSubPart(e)) {
      this.hitstop = 0.12
      this.cameras.main.shake(300, 0.015)
      this.spawnExplosion(e.x, e.y, 0.95)
      this.spawnSparks(e.x, e.y, 22, 0xfde047, 460, 4.8)
      this.spawnFlash(e.x, e.y, 0xfde047, 3.8, 420)
      this.spawnRing(e.x, e.y, 0xfde047, 190)
      this.clearEnemyBulletsWithFlash()
      this.spawnDrop(e.x, e.y, 'B')
      const left = this.enemies.filter((o) => this.isSubPart(o) && !o.dead).length
      if (e.kind === 'engine') {
        const boss10 = this.enemies.find((o) => o.kind === 'boss10' && !o.dead)
        this.boss10SlowTimer = 5.5
        if (boss10) {
          boss10.hp = Math.min(boss10.maxHp, boss10.hp + 700)
          this.spawnFlash(boss10.x, boss10.y, 0xfde047, 3.4, 340)
          this.spawnToast(boss10.x, boss10.y - 36, '+700 시간 역행!', '#fde047')
        }
        if (left === 0 && boss10) {
          boss10.isRage = true
          if (this.textures.exists('shmup-f10-boss-rage')) {
            boss10.sprite.setTexture('shmup-f10-boss-rage').clearTint()
            boss10.shadow?.setTexture('shmup-f10-boss-rage')
          } else {
            boss10.sprite.setTint(0xff9a8b)
          }
          boss10.glow?.setTint(0xff2a3c).setAlpha(0.45)
          this.spawnRing(boss10.x, boss10.y, 0xff2a3c, 280, 460)
          this.cameras.main.shake(360, 0.015)
          playSound('clear')
          this.setBanner('🔥 모래시계 2기 파괴! 「강제 롤백」 각성 + 5.5초 시간 둔화!', 3.0)
        } else {
          playSound('gong')
          this.setBanner('⏳ 모래시계 파괴! 보스 +700 회복 · 5.5초 보스/탄막 시간 둔화!', 2.8)
        }
      } else if (e.kind === 'authNode' && left === 0) {
        const boss11 = this.enemies.find((o) => o.kind === 'boss11' && !o.dead)
        if (boss11) {
          boss11.isRage = true
          if (this.textures.exists('shmup-f11-boss-rage')) {
            boss11.sprite.setTexture('shmup-f11-boss-rage').clearTint()
            boss11.shadow?.setTexture('shmup-f11-boss-rage')
          } else {
            boss11.sprite.setTint(0xff9a8b)
          }
          boss11.glow?.setTint(0xff2a3c).setAlpha(0.45)
          this.spawnRing(boss11.x, boss11.y, 0xff2a3c, 280, 460)
          this.cameras.main.shake(360, 0.015)
          playSound('clear')
          this.setBanner('🔥 인증 방벽 붕괴! 「ROOT PANIC」 각성!', 2.8)
        }
      } else {
        this.setBanner(left === 0 ? '💥 모든 방어 파츠 파괴! 코어 노출 — 폭딜 찬스!' : `💥 파츠 파괴! 탄막 소거! (잔여 ${left})`, 2.6)
        playSound('gong')
      }
    } else if (this.isMainBoss(e)) {
      this.bossDefeated = true
      this.bossDefeatTimer = 1.35
      this.iFrame = 99
      this.laser.phase = 'idle'
      this.furnace.phase = 'idle'
      this.hideFurnaceFx()
      this.dive.phase = 'idle'
      this.gridLock.phase = 'idle'
      this.kill9.phase = 'idle'
    this.midbossBeam = { phase: 'idle', timer: 0, leftX: 0, rightX: 0, hitCd: 0 }
      this.formatJudge.active = false
      this.boss12Desperation = false
      this.judgeBeams.phase = 'idle'
      this.karmaBolts = []
      this.laserGfx?.clear()
      this.gimmickGfx?.clear()
      this.setBanner(
        e.kind === 'boss12'
          ? '✨ HTTP 200 OK — DEPLOYED! 진·염라 격파! ✨'
          : `💥 ${FLOOR_THEME[this.currentFloor].bossName} 격침!`,
        3.2
      )
      if (e.kind === 'boss12') {
        this.finisherReady = false
        this.finisherActive = false
        this.destroyFinisherFx()
        for (const sh of this.soulShards) {
          sh.sprite.destroy()
          sh.glow.destroy()
        }
        this.soulShards = []
        this.tweens.add({ targets: this.cameras.main, zoom: 1, duration: 750, ease: 'Sine.easeOut' })
      }
      this.clearEnemyBulletsWithFlash()
      for (const s of this.enemies) {
        if ((this.isSubPart(s) || s.kind === 'engine') && !s.dead) {
          s.dead = true
          s.sprite.destroy()
          s.shadow?.destroy()
          s.glow?.destroy()
          s.label?.destroy()
        }
      }
      this.cameras.main.shake(320, 0.009)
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

    // Floor 7: Full-screen Drain FLUSH (pulls entire shaft downward + bottom 140px no-go zone!)
    if (this.currentFloor === 7) {
      const dangerH = 140
      const safeY = H - dangerH

      const drawDownChevrons = (speed: number, color: number, alpha: number) => {
        const cols = [160, 400, 640, 880, 1120]
        const step = 180
        const offset = (nowSec * speed) % step
        this.gimmickGfx.lineStyle(3.5, color, alpha)
        for (const cx of cols) {
          for (let y = offset - step; y < safeY; y += step) {
            this.gimmickGfx.lineBetween(cx - 22, y - 14, cx, y + 6)
            this.gimmickGfx.lineBetween(cx + 22, y - 14, cx, y + 6)
          }
        }
      }

      const ensureFlushLabel = () => {
        if (!this.flushLabel) {
          this.flushLabel = this.add
            .text(W / 2, safeY - 26, '', {
              fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
              fontSize: '18px',
              fontStyle: 'bold',
              color: '#7dd3fc',
              stroke: '#05070c',
              strokeThickness: 5,
            })
            .setOrigin(0.5)
            .setDepth(32)
        }
        return this.flushLabel
      }

      this.flush.timer -= dt
      if (this.flush.phase === 'idle') {
        this.flushLabel?.setVisible(false)
        if (this.flush.timer <= 0) {
          this.flush.phase = 'warn'
          this.flush.timer = 1.4
          playSound('gong')
          this.setBanner('⚠ 배수구 개방(FLUSH)! 위험선 위로 상승!', 1.8)
        }
      } else if (this.flush.phase === 'warn') {
        const p = Math.max(0, Math.min(1, 1 - this.flush.timer / 1.4))
        const riseH = dangerH * p
        const pulse = 0.24 + Math.sin(nowSec * 18) * 0.1
        drawDownChevrons(360, 0x38bdf8, 0.28 + Math.sin(nowSec * 14) * 0.1)
        for (let b = 0; b < 4; b++) {
          const bandH = riseH / 4
          this.gimmickGfx
            .fillStyle(b >= 2 ? 0xf43f5e : 0x38bdf8, pulse * ((b + 1) / 4) * 0.72)
            .fillRect(0, H - riseH + b * bandH, W, bandH + 1)
        }
        // Dashed amber-red safe boundary telegraph at y = safeY (550)
        const dashOff = (nowSec * 80) % 48
        for (let x = -48 + dashOff; x < W + 48; x += 48) {
          this.gimmickGfx.fillStyle(0xfde047, 0.55 + Math.sin(nowSec * 22) * 0.3).fillRect(x, safeY - 2, 26, 4)
        }
        ensureFlushLabel()
          .setPosition(W / 2, safeY - 26)
          .setText('▲ 배수구 위험선 — 이 선 위로 올라가세요! ▲')
          .setColor('#fde047')
          .setAlpha(0.72 + Math.sin(nowSec * 18) * 0.25)
          .setVisible(true)
        if (this.flush.timer <= 0) {
          this.flush.phase = 'active'
          this.flush.timer = 3.2
          this.flush.hitCd = 0
          this.cameras.main.shake(260, 0.01)
          this.setBanner('⛔ 하단 배수구 출입 금지 (FLUSH)!', 2.2)
        }
      } else {
        this.flush.hitCd = Math.max(0, this.flush.hitCd - dt)
        const pulse = 0.36 + Math.sin(nowSec * 20) * 0.12
        // Full-screen rushing waterfall streaks (18 deterministic columns)
        for (let i = 0; i < 18; i++) {
          const sx = ((i * 73 + 29) % (W - 60)) + 30
          const len = 100 + (i % 5) * 28
          const spd = 980 + (i % 4) * 120
          const sy = ((nowSec * spd + i * 197) % (H + len * 2)) - len
          const col = i % 3 === 0 ? 0xe0f2fe : 0x7dd3fc
          const alpha = 0.22 + (i % 3) * 0.1
          this.gimmickGfx.fillStyle(col, alpha).fillRect(sx, sy, i % 4 === 0 ? 4 : 2.5, len)
        }
        drawDownChevrons(760, 0x7dd3fc, 0.32)
        // Bottom 170px forbidden drain zone (churning layered bands)
        const bandH = dangerH / 4
        for (let b = 0; b < 4; b++) {
          this.gimmickGfx
            .fillStyle(b >= 1 ? 0xf43f5e : 0x0ea5e9, pulse * (0.45 + (b / 4) * 0.55))
            .fillRect(0, safeY + b * bandH, W, bandH + 1)
        }
        // Scrolling caution hazard stripes along safeY..safeY+14
        const stripeOff = (nowSec * 120) % 44
        for (let x = -44 + stripeOff; x < W + 44; x += 44) {
          this.gimmickGfx.fillStyle(0xfde047, 0.7).fillRect(x, safeY, 22, 10)
        }
        // Moving white-cyan foam wave along safeY
        for (let fx = -44; fx < W + 44; fx += 44) {
          const off = (nowSec * 140) % 44
          this.gimmickGfx.fillStyle(0xe0f2fe, 0.55).fillRect(fx + off, safeY - 2, 26, 4)
        }
        ensureFlushLabel()
          .setPosition(W / 2, safeY - 26)
          .setText('⛔ 하단 배수구 출입 금지 (FLUSH) — 상단 유지!')
          .setColor('#fb7185')
          .setAlpha(0.84 + Math.sin(nowSec * 20) * 0.16)
          .setVisible(true)
        if (this.dashTimer <= 0) {
          this.heroY += 250 * dt
          if (Math.random() < 0.45 && this.sparks.length < 120) {
            const obj = this.add.circle(this.heroX + (Math.random() - 0.5) * 34, this.heroY + 12, 2, 0x7dd3fc, 0.72).setDepth(19)
            this.sparks.push({ obj, vx: (Math.random() - 0.5) * 30, vy: 260 + Math.random() * 140, life: 0.25, maxLife: 0.25 })
          }
        }
        if (this.heroY >= safeY + 6 && this.flush.hitCd <= 0) {
          this.flush.hitCd = 0.55
          this.damageHero(16)
          this.heroY = Math.min(this.heroY, safeY - 30)
          this.spawnRing(this.heroX, safeY, 0xf43f5e, 110, 280)
          this.spawnToast(this.heroX, safeY - 24, '⛔ 하단 배수구 위험 -16!', '#fb7185')
        }
        if (this.flush.timer <= 0) {
          this.flush.phase = 'idle'
          this.flush.timer = 11.5
          this.flushLabel?.setVisible(false)
        }
      }
      return
    }

    // Floor 8 (Top→Bottom cyan) & Floor 10 (Bottom→Top golden reverse) Orbital Laser Purge
    if (this.currentFloor === 8 || this.currentFloor === 10) {
      const isRev = this.currentFloor === 10
      const zoneW = W / 3
      const x0 = this.nullSector.zone * zoneW
      const x1 = x0 + zoneW
      const beamXs = [x0 + zoneW * 0.2, x0 + zoneW * 0.5, x0 + zoneW * 0.8]
      const emitterY = isRev ? H - 58 : 58
      const beamTopY = isRev ? 0 : 58
      const labelY = isRev ? H - 130 : 130
      const scrollDir = isRev ? 1 : -1

      const ensureNullFx = () => {
        while (this.nullSeams.length < 3) {
          this.nullSeams.push(
            this.add
              .tileSprite(0, beamTopY, 24, H - 58, 'fx-beam-slice')
              .setOrigin(0.5, 0)
              .setDepth(13)
              .setBlendMode(Phaser.BlendModes.ADD)
              .setTint(isRev ? 0xf59e0b : 0x22d3ee)
              .setVisible(false)
          )
        }
        while (this.nullMuzzles.length < 3) {
          this.nullMuzzles.push(
            this.add
              .image(0, emitterY, 'fx-glow')
              .setDepth(14)
              .setBlendMode(Phaser.BlendModes.ADD)
              .setTint(isRev ? 0xfde047 : 0x67e8f9)
              .setVisible(false)
          )
        }
        if (!this.nullLabel) {
          this.nullLabel = this.add
            .text(x0 + zoneW / 2, labelY, '', {
              fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
              fontSize: '18px',
              fontStyle: 'bold',
              color: isRev ? '#fde047' : '#67e8f9',
              stroke: '#05070c',
              strokeThickness: 5,
            })
            .setOrigin(0.5)
            .setDepth(32)
            .setVisible(false)
        }
        return { beams: this.nullSeams, muzzles: this.nullMuzzles, label: this.nullLabel }
      }

      this.nullSector.timer -= dt
      if (this.nullSector.phase === 'idle') {
        for (const s of this.nullSeams) s.setVisible(false)
        for (const m of this.nullMuzzles) m.setVisible(false)
        this.nullLabel?.setVisible(false)
        if (this.nullSector.timer <= 0) {
          this.nullSector.phase = 'warn'
          this.nullSector.timer = 1.45
          this.nullSector.zone = Math.floor(Math.random() * 3) as 0 | 1 | 2
          playSound('gong')
          this.setBanner(
            isRev ? '⚠ 역행 궤도 폭격 예고! (하단 → 상단) 안전 구역 이동!' : '⚠ 궤도 레이저 폭격 예고! 안전 구역으로 이동!',
            1.6
          )
          for (const r of this.nullSector.rifts) r.destroy()
          this.nullSector.rifts = []
          const nx0 = this.nullSector.zone * zoneW
          if (this.textures.exists('shmup-fx-rift')) {
            for (const f of [0.2, 0.5, 0.8]) {
              const rift = this.add.image(nx0 + zoneW * f, emitterY, 'shmup-fx-rift').setDepth(15).setScale(0.42).setAlpha(0.92)
              if (isRev) rift.setTint(0xfde047)
              this.nullSector.rifts.push(rift)
            }
          }
        }
      } else if (this.nullSector.phase === 'warn') {
        const fx = ensureNullFx()
        fx.beams.forEach((b, i) => {
          b.setPosition(beamXs[i], beamTopY).setSize(16, H - 58).setTint(isRev ? 0xf59e0b : 0x22d3ee).setAlpha(0.35 + Math.sin(nowSec * 24 + i) * 0.16).setVisible(true)
          b.tilePositionY += scrollDir * dt * 900
        })
        fx.muzzles.forEach((m, i) => {
          m.setPosition(beamXs[i], emitterY).setTint(isRev ? 0xfde047 : 0x67e8f9).setScale(1.1 + Math.sin(nowSec * 20 + i) * 0.2).setAlpha(0.55).setVisible(true)
        })
        fx.label
          .setPosition(x0 + zoneW / 2, labelY)
          .setText(isRev ? '⚠ 역행 궤도 폭격 예고! (하단 → 상단)' : '⚠ 궤도 레이저 폭격 예고!')
          .setColor(isRev ? '#fde047' : '#67e8f9')
          .setAlpha(0.8 + Math.sin(nowSec * 20) * 0.18)
          .setVisible(true)
        for (const r of this.nullSector.rifts) {
          r.setRotation(r.rotation + scrollDir * dt * -2.8).setScale(0.42 + Math.sin(nowSec * 18) * 0.05)
        }
        if (this.nullSector.timer <= 0) {
          this.nullSector.phase = 'active'
          this.nullSector.timer = 3.2
          this.nullSector.hitCd = 0
          this.cameras.main.shake(240, 0.011)
          this.setBanner(isRev ? '⚡ 역행 궤도 폭격! (진입 금지)' : '⚡ 궤도 레이저 폭격! (진입 금지)', 1.8)
        }
      } else {
        this.nullSector.hitCd = Math.max(0, this.nullSector.hitCd - dt)
        const fx = ensureNullFx()
        const beamW = 125 + Math.sin(nowSec * 36) * 14
        fx.beams.forEach((b, i) => {
          b.setPosition(beamXs[i], beamTopY).setSize(beamW, H - 58).setTint(isRev ? 0xfde047 : 0x38bdf8).setAlpha(0.92).setVisible(true)
          b.tilePositionY += scrollDir * dt * 2100
        })
        fx.muzzles.forEach((m, i) => {
          m.setPosition(beamXs[i], emitterY).setTint(isRev ? 0xfde047 : 0x67e8f9).setScale(2.2 + Math.sin(nowSec * 26 + i) * 0.24).setAlpha(0.92).setVisible(true)
        })
        fx.label
          .setPosition(x0 + zoneW / 2, labelY)
          .setText(isRev ? '⚡ 역행 궤도 폭격 (진입 금지)' : '⚡ 궤도 레이저 폭격 (진입 금지)')
          .setColor('#fb7185')
          .setAlpha(0.9 + Math.sin(nowSec * 22) * 0.1)
          .setVisible(true)
        for (let i = 0; i < 2; i++) {
          if (this.sparks.length >= (isTouchDevice() ? 55 : 120)) this.sparks.shift()?.obj.destroy()
          const sx = x0 + 24 + Math.random() * (zoneW - 48)
          const sparkY = isRev ? 14 : H - 14
          const sparkVy = isRev ? 220 + Math.random() * 200 : -220 - Math.random() * 200
          const sparkColor = isRev
            ? Math.random() < 0.5 ? 0xfde047 : 0xff5a1f
            : Math.random() < 0.5 ? 0xfde047 : 0x67e8f9
          const obj = this.add.circle(sx, sparkY, 2.4 + Math.random() * 1.6, sparkColor, 0.92).setDepth(14)
          this.sparks.push({ obj, vx: (Math.random() - 0.5) * 180, vy: sparkVy, life: 0.34, maxLife: 0.34 })
        }
        for (const r of this.nullSector.rifts) {
          r.setRotation(r.rotation + scrollDir * dt * -5.6).setScale(0.48 + Math.sin(nowSec * 26) * 0.08)
        }
        if (this.heroX >= x0 && this.heroX <= x1 && this.nullSector.hitCd <= 0) {
          this.nullSector.hitCd = 0.5
          this.damageHero(18)
          this.heroX =
            this.nullSector.zone === 0
              ? x1 + 50
              : this.nullSector.zone === 2
                ? x0 - 50
                : this.heroX < W / 2
                  ? x0 - 50
                  : x1 + 50
          this.spawnRing(this.heroX, this.heroY, isRev ? 0xfde047 : 0x38bdf8, 86, 260)
        }
        if (this.nullSector.timer <= 0) {
          this.nullSector.phase = 'idle'
          this.nullSector.timer = isRev ? 10.0 : 9.0
          for (const s of this.nullSeams) s.setVisible(false)
          for (const m of this.nullMuzzles) m.setVisible(false)
          this.nullLabel?.setVisible(false)
          const fading = this.nullSector.rifts
          this.nullSector.rifts = []
          for (const r of fading) {
            this.tweens.add({
              targets: r,
              scale: 0.72,
              alpha: 0,
              duration: 280,
              ease: 'Quad.easeOut',
              onComplete: () => r.destroy(),
            })
          }
        }
      }
      if (!isRev) return
    }

    if (this.currentFloor === 10) {
      // Phase Loop Core spawns on Floor 10 too (flips on Boss 10 GIT RESET!)
      if (!this.bossDefeated) {
        const hasPortal = this.enemies.some((e) => e.kind === 'portal' && !e.dead)
        if (!hasPortal) {
          this.portalSpawnTimer -= dt
          if (this.portalSpawnTimer <= 0) {
            this.portalSpawnTimer = 13.5
            const px = Math.random() < 0.5 ? 240 : W - 240
            const py = 230 + Math.random() * 100
            this.spawnEnemy('portal', px, py, { targetY: py })
            this.spawnRing(px, py, 0xf5c542, 120, 360)
          }
        }
      }
      // Ghost Commit Snipers (targets where hero stood ~2s ago!)
      this.ghostSniperTimer -= dt
      if (this.ghostSniperTimer <= 0) {
        this.ghostSniperTimer = 9.0
        const past = this.heroHistory[0] ?? { x: this.heroX, y: this.heroY }
        const reticle = this.add
          .image(past.x, past.y, 'fx-ring-brush')
          .setDepth(26)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xfde047)
          .setScale(0.68)
          .setAlpha(0.85)
        this.tweens.add({ targets: reticle, scale: 0.24, alpha: 0.2, duration: 650, onComplete: () => reticle.destroy() })
        const ghosts = [120, W - 120].map((gx) =>
          this.add
            .image(gx, 230, 'shmup-hero-fly', 0)
            .setScale(0.28)
            .setTint(0xff5a1f)
            .setAlpha(0.65)
            .setDepth(19)
        )
        const aimGfx = this.add.graphics().setDepth(18)
        aimGfx.lineStyle(2, 0xfde047, 0.55)
        for (const g of ghosts) aimGfx.lineBetween(g.x, g.y, past.x, past.y)
        this.tweens.add({ targets: aimGfx, alpha: 0.15, yoyo: true, repeat: 2, duration: 110 })
        this.setBanner('👻 잔상 저격(GHOST REVERT) — 2초 전 위치 조준!', 1.5)
        this.time.delayedCall(650, () => {
          aimGfx.destroy()
          for (const g of ghosts) {
            if (this.currentFloor === 10 && !this.runEnded && !this.bossDefeated) {
              this.spawnFlash(g.x, g.y, 0xfde047, 1.1, 180)
              const ang = Math.atan2(past.y - g.y, past.x - g.x)
              for (const off of [-0.14, 0, 0.14]) {
                this.spawnBullet(g.x, g.y, Math.cos(ang + off) * 320, Math.sin(ang + off) * 320, {
                  dmg: 14,
                  fromEnemy: true,
                  texture: 'proj-enemy-ember',
                  tint: 0xfde047,
                  scale: 0.28,
                  radius: 8,
                  spin: 5,
                })
              }
            }
            this.tweens.add({ targets: g, alpha: 0, duration: 240, onComplete: () => g.destroy() })
          }
        })
      }
      return
    }

    if (this.currentFloor === 11) {
      // Phase Loop Core spawns on Floor 11 too
      if (!this.bossDefeated) {
        const hasPortal = this.enemies.some((e) => e.kind === 'portal' && !e.dead)
        if (!hasPortal) {
          this.portalSpawnTimer -= dt
          if (this.portalSpawnTimer <= 0) {
            this.portalSpawnTimer = 13.5
            const px = Math.random() < 0.5 ? 240 : W - 240
            const py = 240 + Math.random() * 100
            this.spawnEnemy('portal', px, py, { targetY: py })
            this.spawnRing(px, py, 0xfacc15, 120, 360)
          }
        }
      }
      // 403 Firewall Gate Sweep (waves only — paused during Boss 11 to prevent triple overlap)
      if (this.bossActive) {
        this.fwGate.active = false
        return
      }
      this.fwGate.hitCd = Math.max(0, this.fwGate.hitCd - dt)
      if (!this.fwGate.active) {
        this.fwGate.timer -= dt
        if (this.fwGate.timer <= 0) {
          this.fwGate.active = true
          this.fwGate.y = -20
          this.fwGate.gapX = 220 + Math.random() * (W - 440)
          this.fwGate.passed = false
          this.setBanner('🚧 403 방화벽 하강! 초록색 [200 OK] 틈으로 돌파하세요!', 2.0)
          playSound('moktak')
        }
      } else {
        this.fwGate.y += 195 * dt
        const gLeft = Math.max(0, this.fwGate.gapX - this.fwGate.gapW / 2)
        const gRight = Math.min(W, this.fwGate.gapX + this.fwGate.gapW / 2)
        const gy = this.fwGate.y
        // Red-gold forbidden bars
        this.gimmickGfx.fillStyle(0xff2a3c, 0.34).fillRect(0, gy - 12, gLeft, 24)
        this.gimmickGfx.fillStyle(0xff2a3c, 0.34).fillRect(gRight, gy - 12, W - gRight, 24)
        this.gimmickGfx.lineStyle(4, 0xfacc15, 0.92).lineBetween(0, gy, gLeft, gy)
        this.gimmickGfx.lineStyle(4, 0xfacc15, 0.92).lineBetween(gRight, gy, W, gy)
        // Green 200 OK safe gate markers
        this.gimmickGfx.fillStyle(0x22c55e, 0.2).fillRect(gLeft, gy - 10, gRight - gLeft, 20)
        this.gimmickGfx.lineStyle(3, 0x4ade80, 0.95).lineBetween(gLeft, gy - 18, gLeft, gy + 18)
        this.gimmickGfx.lineStyle(3, 0x4ade80, 0.95).lineBetween(gRight, gy - 18, gRight, gy + 18)
        if (Math.abs(this.heroY - gy) <= 22) {
          if (Math.abs(this.heroX - this.fwGate.gapX) <= this.fwGate.gapW / 2) {
            if (!this.fwGate.passed) {
              this.fwGate.passed = true
              this.rootOverrideTimer = 3.5
              this.spawnRing(this.heroX, this.heroY, 0x4ade80, 150, 320)
              this.spawnToast(this.heroX, this.heroY - 40, '🔓 200 OK · ROOT OVERRIDE (1.6x)!', '#4ade80')
              playSound('clear')
            }
          } else if (this.fwGate.hitCd <= 0) {
            this.fwGate.hitCd = 0.55
            this.damageHero(16)
            this.spawnRing(this.heroX, this.heroY, 0xff2a3c, 110, 260)
            this.spawnToast(this.heroX, this.heroY - 34, '⛔ 403 FORBIDDEN -16!', '#ff6b6b')
          }
        }
        if (this.fwGate.y > H + 40) {
          this.fwGate.active = false
          this.fwGate.timer = 12.0
        }
      }
      return
    }

    if (this.currentFloor === 12) {
      // Phase Loop Core spawns on Floor 12 too
      if (!this.bossDefeated) {
        const hasPortal = this.enemies.some((e) => e.kind === 'portal' && !e.dead)
        if (!hasPortal) {
          this.portalSpawnTimer -= dt
          if (this.portalSpawnTimer <= 0) {
            this.portalSpawnTimer = 13.5
            const px = Math.random() < 0.5 ? 200 : W - 200
            const py = 280 + Math.random() * 110
            this.spawnEnemy('portal', px, py, { targetY: py })
            this.spawnRing(px, py, 0xe63946, 120, 360)
          }
        }
      }
      return
    }

    // Floor 9: Destructible Clockwork LOOP PORTAL spawner + Periodic TIME REWIND
    if (!this.bossDefeated) {
      const hasPortal = this.enemies.some((e) => e.kind === 'portal' && !e.dead)
      if (!hasPortal) {
        this.portalSpawnTimer -= dt
        if (this.portalSpawnTimer <= 0) {
          this.portalSpawnTimer = 13.5
          const px = Math.random() < 0.5 ? 230 : W - 230
          const py = 220 + Math.random() * 110
          this.spawnEnemy('portal', px, py, { targetY: py })
          this.spawnRing(px, py, 0xe879f9, 120, 360)
          this.setBanner('🌀 위상 시계 코어 출현! 보라 때 파괴 · 빨강 때 금지!', 2.4)
        }
      }
    }

    const ensureRewindFx = () => {
      if (!this.rewindDial && this.textures.exists('shmup-fx-loopgate')) {
        this.rewindDial = this.add
          .image(W / 2, H / 2, 'shmup-fx-loopgate')
          .setDepth(6)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(2.9)
          .setAlpha(0)
          .setVisible(false)
      }
      if (!this.rewindLabel) {
        this.rewindLabel = this.add
          .text(W / 2, 112, '', {
            fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
            fontSize: '20px',
            fontStyle: 'bold',
            color: '#e9d5ff',
            stroke: '#05070c',
            strokeThickness: 6,
          })
          .setOrigin(0.5)
          .setDepth(32)
          .setVisible(false)
      }
      return { dial: this.rewindDial, label: this.rewindLabel }
    }

    this.rewind.timer -= dt
    if (this.rewind.phase === 'idle') {
      this.rewindDial?.setVisible(false)
      this.rewindLabel?.setVisible(false)
      this.bgTile.clearTint()
      if (this.rewind.timer <= 0) {
        this.rewind.phase = 'warn'
        this.rewind.timer = 1.1
        playSound('moktak')
        this.spawnContractingRing(W / 2, H / 2, 0xc084fc, 280, 720)
      }
    } else if (this.rewind.phase === 'warn') {
      const fx = ensureRewindFx()
      const p = Math.max(0, Math.min(1, 1 - this.rewind.timer / 1.1))
      if (fx.dial) {
        fx.dial
          .setVisible(true)
          .setTint(0xc084fc)
          .setAlpha(p * 0.22)
          .setRotation(fx.dial.rotation + dt * 0.4 * (1 - p))
      }
      fx.label
        .setText('⏳ TIME REWIND — 시간 정지 임박')
        .setColor('#e9d5ff')
        .setAlpha(0.72 + Math.sin(nowSec * 18) * 0.22)
        .setVisible(true)
      if (this.rewind.timer <= 0) {
        this.rewind.phase = 'freeze'
        this.rewind.timer = 0.28
        playSound('gong')
        this.spawnFlash(W / 2, H / 2, 0xfde047, 4.2, 260)
        for (const b of this.bullets) {
          if (!b.dead && b.fromEnemy) b.sprite.setTint(0xfde047)
        }
      }
    } else if (this.rewind.phase === 'freeze') {
      const fx = ensureRewindFx()
      if (fx.dial) {
        fx.dial.setVisible(true).setTint(0xfde047).setAlpha(0.28)
      }
      fx.label.setText('⏸ TIME FREEZE').setColor('#fde047').setAlpha(0.95).setVisible(true)
      if (this.rewind.timer <= 0) {
        this.rewind.phase = 'active'
        this.rewind.timer = 2.0
        this.cameras.main.shake(180, 0.007)
        this.bgTile.setTint(0xd8b4fe)
        this.spawnRing(W / 2, H / 2, 0xfde047, 420, 500)
        for (const b of this.bullets) {
          if (!b.dead && b.fromEnemy) {
            b.vx = -b.vx
            b.vy = -b.vy
            b.life = Math.max(b.life, 2.8)
            b.sprite.setTint(0xe879f9)
          }
        }
        for (let k = 0; k < 6; k++) {
          const ex = 160 + k * 190 + (Math.random() - 0.5) * 44
          this.spawnBullet(ex, H + 12, (Math.random() - 0.5) * 36, -215 - (k % 2) * 30, {
            dmg: 13,
            fromEnemy: true,
            texture: 'shmup-shot-enemy',
            tint: 0xe879f9,
            scale: 0.25,
            radius: 7,
          })
        }
      }
    } else {
      const fx = ensureRewindFx()
      if (fx.dial) {
        fx.dial
          .setVisible(true)
          .setTint(0xc084fc)
          .setAlpha(0.24 + Math.sin(nowSec * 12) * 0.05)
          .setRotation(fx.dial.rotation - dt * 2.4)
      }
      fx.label
        .setText('⏪ TIME REWIND ⏪')
        .setColor('#e879f9')
        .setAlpha(0.88 + Math.sin(nowSec * 20) * 0.12)
        .setVisible(true)
      const count = Math.random() < 0.5 ? 2 : 1
      for (let s = 0; s < count; s++) {
        if (this.sparks.length >= (isTouchDevice() ? 55 : 120)) this.sparks.shift()?.obj.destroy()
        const sx = 60 + Math.random() * (W - 120)
        const sy = H * 0.65 + Math.random() * (H * 0.35)
        const obj = this.add.circle(sx, sy, 2 + Math.random() * 1.4, Math.random() < 0.5 ? 0xe879f9 : 0xfde047, 0.78).setDepth(9)
        this.sparks.push({ obj, vx: (Math.random() - 0.5) * 30, vy: -320 - Math.random() * 180, life: 0.45, maxLife: 0.45 })
      }
      if (this.rewind.timer <= 0) {
        this.rewind.phase = 'idle'
        this.rewind.timer = 11.0
        this.bgTile.clearTint()
        this.rewindDial?.setVisible(false)
        this.rewindLabel?.setVisible(false)
        for (const b of this.bullets) {
          if (!b.dead && b.fromEnemy) {
            b.vx = -b.vx
            b.vy = -b.vy
          }
        }
      }
    }
  }

  private updateStageWaves(dt: number): void {
    if (this.bossActive || this.bossDefeated) return
    this.stageElapsed += dt
    const alive = this.enemies.filter((e) => !e.dead && e.kind !== 'portal').length

    if (this.currentFloor === 7) {
      if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
        this.waveIndex = 1
        this.setBanner('WAVE 1 — 임시파일 종이비행기 편대!', 2.0)
        for (let i = 0; i < 4; i++) {
          this.spawnEnemy('paper', 200 + i * 86, -60 - Math.abs(i - 1.5) * 58, { vy: 150, vx: 16 })
          this.spawnEnemy('paper', 1080 - i * 86, -200 - Math.abs(i - 1.5) * 58, { vy: 150, vx: -16 })
        }
      } else if (this.waveIndex === 1 && (this.stageElapsed >= 9.0 || alive === 0)) {
        this.waveIndex = 2
        this.setBanner('WAVE 2 — 녹슨 깡통 요격 편대!', 2.0)
        this.spawnEnemy('can', 240, -70, { targetY: 160 })
        this.spawnEnemy('can', 1040, -70, { targetY: 160 })
        this.spawnEnemy('can', 640, -140, { targetY: 130 })
        for (let i = 0; i < 3; i++) this.spawnEnemy('paper', 360 + i * 280, -240 - i * 35, { vy: 165 })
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
        for (let i = 0; i < 4; i++) this.spawnEnemy('paper', 220 + i * 280, -240 - (i % 2) * 55, { vy: 175 })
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

    if (this.currentFloor === 9) {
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
      return
    }

    if (this.currentFloor === 10) {
      // Floor 10: Rollback Canyon waves
      if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
        this.waveIndex = 1
        this.setBanner('WAVE 1 — 리버트 부메랑 편대!', 2.0)
        for (let i = 0; i < 6; i++) this.spawnEnemy('revertDrone', 190 + i * 180, -60 - (i % 2) * 70, { vy: 200, vx: i < 3 ? 28 : -28 })
      } else if (this.waveIndex === 1 && (this.stageElapsed >= 9.0 || alive === 0)) {
        this.waveIndex = 2
        this.setBanner('WAVE 2 — 모래시계 폭격기 출현!', 2.2)
        this.spawnEnemy('hourglass', 280, -80, { targetY: 165 })
        this.spawnEnemy('hourglass', 640, -140, { targetY: 130 })
        this.spawnEnemy('hourglass', 1000, -80, { targetY: 165 })
        for (let i = 0; i < 4; i++) this.spawnEnemy('revertDrone', 240 + i * 260, -210, { vy: 195 })
      } else if (this.waveIndex === 2 && (this.stageElapsed >= 19.0 || alive === 0)) {
        this.waveIndex = 3
        this.setBanner('⚠ 크로노스 가변속 순양함 출현!', 2.4)
        this.spawnEnemy('chronos', 640, -120, { targetY: 165 })
        this.spawnEnemy('hourglass', 240, -140, { targetY: 190 })
        this.spawnEnemy('hourglass', 1040, -140, { targetY: 190 })
      } else if (this.waveIndex === 3 && (this.stageElapsed >= 30.0 || alive === 0)) {
        this.waveIndex = 4
        this.setBanner('FINAL WAVE — 시간협곡 돌파!', 2.2)
        this.spawnEnemy('chronos', 340, -110, { targetY: 170 })
        this.spawnEnemy('chronos', 940, -110, { targetY: 170 })
        for (let i = 0; i < 4; i++) this.spawnEnemy('revertDrone', 260 + i * 250, -210, { vy: 205 })
      } else if (this.waveIndex === 4 && alive === 0) {
        this.waveIndex = 5
        setBgmTrack('boss_act2')
        this.spawnBossForFloor(10)
      }
      return
    }

    if (this.currentFloor === 11) {
      // Floor 11: Root Sanctuary waves
      if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
        this.waveIndex = 1
        this.setBanner('WAVE 1 — 방화벽 실드 편대!', 2.0)
        for (let i = 0; i < 5; i++) this.spawnEnemy('firewall', 220 + i * 210, -60 - (i % 2) * 70, { vy: 145 })
      } else if (this.waveIndex === 1 && (this.stageElapsed >= 9.0 || alive === 0)) {
        this.waveIndex = 2
        this.setBanner('WAVE 2 — 권한 감사 스캐너 출현!', 2.2)
        this.spawnEnemy('audit', 280, -80, { targetY: 190 })
        this.spawnEnemy('audit', 640, -140, { targetY: 225 })
        this.spawnEnemy('audit', 1000, -80, { targetY: 190 })
        for (let i = 0; i < 3; i++) this.spawnEnemy('firewall', 320 + i * 320, -210, { vy: 140 })
      } else if (this.waveIndex === 2 && (this.stageElapsed >= 19.0 || alive === 0)) {
        this.waveIndex = 3
        this.setBanner('⚠ 루트 데몬 순양함 출현!', 2.4)
        this.spawnEnemy('daemon', 640, -120, { targetY: 165 })
        this.spawnEnemy('audit', 250, -140, { targetY: 210 })
        this.spawnEnemy('audit', 1030, -140, { targetY: 210 })
      } else if (this.waveIndex === 3 && (this.stageElapsed >= 30.0 || alive === 0)) {
        this.waveIndex = 4
        this.setBanner('FINAL WAVE — 루트 성역 돌파!', 2.2)
        this.spawnEnemy('daemon', 340, -110, { targetY: 170 })
        this.spawnEnemy('daemon', 940, -110, { targetY: 170 })
        for (let i = 0; i < 4; i++) this.spawnEnemy('firewall', 260 + i * 250, -210, { vy: 150 })
      } else if (this.waveIndex === 4 && alive === 0) {
        this.waveIndex = 5
        setBgmTrack('boss_act2')
        this.spawnBossForFloor(11)
      }
      return
    }

    // Floor 12: True Yeomra (/dev/null) brisk final waves
    if (this.waveIndex === 0 && this.stageElapsed >= 0.4) {
      this.waveIndex = 1
      this.setBanner('WAVE 1 — /dev/null 공허 파편 편대!', 2.0)
      for (let i = 0; i < 6; i++) this.spawnEnemy('voidShard', 180 + i * 185, -60 - (i % 2) * 70, { vy: 215, vx: i < 3 ? 35 : -35 })
    } else if (this.waveIndex === 1 && (this.stageElapsed >= 8.5 || alive === 0)) {
      this.waveIndex = 2
      this.setBanner('⚠ 염라 근위 심판함 출현!', 2.2)
      this.spawnEnemy('yeomraGuard', 340, -110, { targetY: 170 })
      this.spawnEnemy('yeomraGuard', 940, -110, { targetY: 170 })
      for (let i = 0; i < 4; i++) this.spawnEnemy('voidShard', 240 + i * 260, -190, { vy: 205 })
    } else if (this.waveIndex === 2 && (this.stageElapsed >= 19.0 || alive === 0)) {
      this.waveIndex = 3
      this.showBossWarningBanner('업경 판관선 · 0xFF 수문장')
      this.setBanner('⚠ MID-BOSS — 「업경 판관선 · 0xFF 수문장」 출현!', 2.8)
      playSound('gong')
      this.cameras.main.shake(260, 0.01)
      this.spawnEnemy('tribunalMidboss', W / 2, -160, { targetY: 165 })
    } else if (this.waveIndex === 3 && alive === 0) {
      this.waveIndex = 4
      setBgmTrack('boss_true_yeomra')
      this.spawnBossForFloor(12)
    }
  }

  private updateEnemies(dt: number, nowSec: number): void {
    const mainBoss = this.enemies.find((e) => this.isMainBoss(e) && !e.dead)
    this.tetherGfx.clear()
    this.laserGfx.clear()

    for (const e of this.enemies) {
      if (e.dead) continue
      e.age += e.kind === 'boss10' && this.boss10SlowTimer > 0 ? dt * 0.45 : dt
      if (e.groggyTimer > 0) e.groggyTimer = Math.max(0, e.groggyTimer - dt)
      if (e.hitFlash > 0) {
        e.hitFlash -= dt
        if (e.hitFlash <= 0) {
          if (this.isMainBoss(e) && e.groggyTimer > 0) e.sprite.setTint(0xffe066)
          else if (
            (e.kind === 'boss10' && e.isRage && this.textures.exists('shmup-f10-boss-rage')) ||
            (e.kind === 'boss11' && e.isRage && this.textures.exists('shmup-f11-boss-rage')) ||
            (e.kind === 'boss12' && this.boss12Phase === 3)
          )
            e.sprite.clearTint()
          else if (this.isMainBoss(e) && e.isRage) e.sprite.setTint(0xff9a8b)
          else if (e.baseTint !== null) e.sprite.setTint(e.baseTint)
          else e.sprite.clearTint()
        }
      }

      if (e.kind === 'voidShard') {
        e.x += (e.vx + Math.sin(e.age * 4.4) * 110) * dt
        e.y += e.vy * dt
        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y > 40 && e.y < 520) {
          e.fireTimer = 1.85
          const base = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          for (const off of [-0.14, 0.14]) {
            this.spawnBullet(e.x, e.y + 18, Math.cos(base + off) * 245, Math.sin(base + off) * 245, {
              dmg: 14,
              fromEnemy: true,
              texture: 'proj-enemy-ember',
              tint: 0xe63946,
              scale: 0.25,
              radius: 7,
              spin: 5,
            })
          }
        }
        if (e.y > H + 32) {
          this.leakDamageHero(5, e.x)
          e.dead = true
          e.sprite.destroy()
          e.shadow?.destroy()
          e.glow?.destroy()
          e.label?.destroy()
          continue
        }
      } else if (e.kind === 'firewall') {
        e.x = e.baseX + Math.sin(e.age * 1.8) * 65
        e.y += e.vy * dt
        this.gimmickGfx.lineStyle(4, 0xfacc15, 0.85)
        this.gimmickGfx.beginPath()
        this.gimmickGfx.arc(e.x, e.y + 4, e.radius + 10, 0.2, Math.PI - 0.2, false)
        this.gimmickGfx.strokePath()
        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y > 40 && e.y < 520) {
          e.fireTimer = 1.65
          const base = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          for (const off of [-0.22, 0, 0.22]) {
            this.spawnBullet(e.x, e.y + 18, Math.cos(base + off) * 255, Math.sin(base + off) * 255, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0xfde047,
              scale: 0.24,
              radius: 7,
            })
          }
        }
        if (e.y > H + 32) {
          this.leakDamageHero(5, e.x)
          e.dead = true
          e.sprite.destroy()
          e.shadow?.destroy()
          e.glow?.destroy()
          e.label?.destroy()
          continue
        }
      } else if (e.kind === 'audit') {
        if (e.y < e.targetY) e.y += 145 * dt
        else e.x = e.baseX + Math.sin(e.age * 1.65) * 160
        this.laserGfx.lineStyle(2, 0xff2a3c, 0.35 + Math.sin(nowSec * 16) * 0.15).lineBetween(e.x, e.y + 20, e.x, H)
        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y > 60) {
          e.fireTimer = 1.85
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI * 2 * k) / 6 + nowSec
            this.spawnBullet(e.x, e.y + 14, Math.cos(ang) * 235, Math.sin(ang) * 235, {
              dmg: 13,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0xfb7185,
              scale: 0.24,
              radius: 7,
            })
          }
        }
      } else if (e.kind === 'revertDrone') {
        e.x += (e.vx + Math.sin(e.age * 3.0) * 65) * dt
        e.y += e.vy * dt
        if (!e.reversed && e.y >= 410) {
          e.reversed = true
          e.vy = -210
          e.sprite.setTint(0xfde047)
          const ang = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          for (const off of [-0.16, 0.16]) {
            this.spawnBullet(e.x, e.y, Math.cos(ang + off) * 285, Math.sin(ang + off) * 285, {
              dmg: 13,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0xfde047,
              scale: 0.24,
              radius: 7,
            })
          }
        }
        if (e.reversed && e.y < -70) {
          e.dead = true
          e.sprite.destroy()
          e.shadow?.destroy()
          continue
        }
      } else if (e.kind === 'hourglass') {
        if (e.y < e.targetY) e.y += 155 * dt
        else e.x = e.baseX + Math.sin(e.age * 1.4) * 105
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = 1.65
          for (const off of [-0.28, 0, 0.28]) {
            const dAng = Math.PI / 2 + off
            this.spawnBullet(e.x, e.y + 18, Math.cos(dAng) * 250, Math.sin(dAng) * 250, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0xf59e0b,
              scale: 0.24,
              radius: 7,
            })
          }
          for (const off of [-0.35, 0.35]) {
            const uAng = -Math.PI / 2 + off
            this.spawnBullet(e.x, e.y - 18, Math.cos(uAng) * 235, Math.sin(uAng) * 235, {
              dmg: 13,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: 0xfde047,
              scale: 0.23,
              radius: 7,
            })
          }
        }
      } else if (e.kind === 'chronos') {
        if (e.y < e.targetY) e.y += 110 * dt
        else e.x = e.baseX + Math.sin(e.age * 0.9) * 145
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = 1.4
          for (let i = 0; i < 7; i++) {
            const ang = Math.PI / 2 + (i - 3) * 0.21
            this.spawnBullet(e.x, e.y + 28, Math.cos(ang) * 115, Math.sin(ang) * 115, {
              dmg: 15,
              fromEnemy: true,
              texture: 'proj-enemy-ember',
              tint: 0xfde047,
              scale: 0.29,
              radius: 8,
              spin: 5,
              accel: 250,
            })
          }
        }
      } else if (e.kind === 'paper' || e.kind === 'cable' || e.kind === 'saw' || e.kind === 'forkMini') {
        const amp = e.kind === 'saw' ? 95 : 55
        e.x += (e.vx + Math.sin(e.age * (e.kind === 'saw' ? 4.2 : 3.1)) * amp) * dt
        e.y += e.vy * dt
        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y > 40 && e.y < 520) {
          e.fireTimer = e.kind === 'paper' ? 2.15 : 1.55
          const bSpd = e.kind === 'paper' ? 245 : 305
          const ang = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          this.spawnBullet(e.x, e.y + 14, Math.cos(ang) * bSpd, Math.sin(ang) * bSpd, {
            dmg: 12,
            fromEnemy: true,
            texture: 'shmup-shot-enemy',
            tint: e.kind === 'saw' ? 0xe879f9 : 0x7dd3fc,
            scale: 0.22,
            radius: 7,
          })
        }
        if (e.y > H + 32) {
          this.leakDamageHero(this.currentFloor === 7 ? 3 : 5, e.x)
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
          e.fireTimer = e.kind === 'can' ? 1.9 : 1.45
          const bSpd = e.kind === 'can' ? 255 : 315
          const spread = e.kind === 'can' ? [-0.28, 0, 0.28] : [-0.24, 0, 0.24]
          const base = Math.atan2(this.heroY - e.y, this.heroX - e.x)
          for (const off of spread) {
            this.spawnBullet(e.x, e.y + 18, Math.cos(base + off) * bSpd, Math.sin(base + off) * bSpd, {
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
      } else if (e.kind === 'portal') {
        e.x = W / 2 + Math.sin(e.age * 0.55) * 390
        e.y = 255 + Math.cos(e.age * 0.85) * 65
        e.sprite.rotation += dt * (this.rewind.phase === 'active' ? -3.4 : 1.4)
        e.phaseTimer = (e.phaseTimer ?? 3.5) - dt
        if (e.phaseTimer <= 0.6 && !e.phaseWarnPlayed) {
          e.phaseWarnPlayed = true
          playSound('moktak')
        }
        if (e.phaseTimer <= 0) {
          e.phaseMode = e.phaseMode === 'red' ? 'purple' : 'red'
          e.phaseTimer = e.phaseMode === 'purple' ? 3.5 : 3.0
          e.phaseWarnPlayed = false
        }
        const isRed = e.phaseMode === 'red'
        if (e.hitFlash <= 0) {
          if (e.phaseTimer <= 0.6 && Math.floor(nowSec * 16) % 2 === 0) {
            e.sprite.setTint(isRed ? 0xc084fc : 0xff2a3c)
          } else if (isRed) {
            e.sprite.setTint(0xff2a3c)
          } else {
            e.sprite.clearTint()
          }
        }
        e.glow?.setTint(isRed ? 0xff2a3c : 0xa855f7)
        e.label
          ?.setPosition(e.x, e.y - e.radius - 26)
          .setText(isRed ? '🔴 파괴 금지!' : '🟣 파괴 이득')
          .setColor(isRed ? '#ff6b6b' : '#e9d5ff')
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = 1.65
          const twist = nowSec * 1.6
          for (let k = 0; k < 6; k++) {
            const ang = (Math.PI * 2 * k) / 6 + twist
            this.spawnBullet(e.x, e.y, Math.cos(ang) * 210, Math.sin(ang) * 210, {
              dmg: 12,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: isRed ? 0xff6b6b : 0xd8b4fe,
              scale: 0.24,
              radius: 7,
            })
          }
        }
      } else if (e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate' || e.kind === 'daemon' || e.kind === 'yeomraGuard') {
        if (e.y < e.targetY) e.y += 110 * dt
        else e.x = e.baseX + Math.sin(e.age * 0.9) * 140
        e.fireTimer -= dt
        if (e.fireTimer <= 0) {
          e.fireTimer = e.kind === 'mid' ? 1.45 : e.kind === 'yeomraGuard' ? 1.35 : 1.15
          e.patternStep += 1
          const count = e.kind === 'mid' ? 5 : 7
          const bSpd = e.kind === 'mid' ? 245 : e.kind === 'daemon' ? 280 : e.kind === 'yeomraGuard' ? 275 : 290
          const mid = (count - 1) / 2
          for (let i = 0; i < count; i++) {
            const ang = Math.PI / 2 + (i - mid) * 0.2 + (e.patternStep % 2 === 0 ? 0.08 : -0.08)
            this.spawnBullet(e.x, e.y + 30, Math.cos(ang) * bSpd, Math.sin(ang) * bSpd, {
              dmg: 15,
              fromEnemy: true,
              texture: i % 2 === 0 ? 'proj-enemy-ember' : 'shmup-shot-enemy',
              tint: e.kind === 'cruiser' ? 0x2dd4bf : e.kind === 'frigate' ? 0xc084fc : e.kind === 'daemon' ? 0xfacc15 : e.kind === 'yeomraGuard' ? 0xe63946 : 0xffffff,
              scale: i % 2 === 0 ? 0.28 : 0.25,
              radius: 8,
              spin: i % 2 === 0 ? 4 : 0,
            })
          }
        }
      } else if (e.kind === 'tribunalMidboss') {
        if (e.y < e.targetY) e.y += 105 * dt
        else e.x = W / 2 + Math.sin(e.age * 0.72) * 260

        if (!e.isRage && e.hp <= e.maxHp * 0.45) {
          e.isRage = true
          e.sprite.setTint(0xffa494)
          e.glow?.setTint(0xff2a3c).setAlpha(0.42)
          this.spawnRing(e.x, e.y, 0xff2a3c, 220, 420)
          this.cameras.main.shake(260, 0.012)
          playSound('gong')
          this.setBanner('🔥 업경 판관선 과열! 삼룡포·교차 사슬 빔 강화!', 2.4)
        }

        // Stateful twin blade chain beam
        if (this.midbossBeam.phase !== 'idle') {
          this.midbossBeam.timer -= dt
          this.midbossBeam.hitCd = Math.max(0, this.midbossBeam.hitCd - dt)
          const lx1 = e.x - 68
          const rx1 = e.x + 68
          const by1 = e.y + 18
          if (this.midbossBeam.phase === 'warn') {
            const pulse = 0.5 + Math.sin(nowSec * 28) * 0.3
            this.laserGfx.lineStyle(5, 0xe63946, pulse * 0.55).lineBetween(lx1, by1, this.midbossBeam.leftX, H)
            this.laserGfx.lineStyle(2, 0xfde047, pulse * 0.9).lineBetween(lx1, by1, this.midbossBeam.leftX, H)
            this.laserGfx.lineStyle(5, 0xe63946, pulse * 0.55).lineBetween(rx1, by1, this.midbossBeam.rightX, H)
            this.laserGfx.lineStyle(2, 0xfde047, pulse * 0.9).lineBetween(rx1, by1, this.midbossBeam.rightX, H)
            if (this.midbossBeam.timer <= 0) {
              this.midbossBeam.phase = 'fire'
              this.midbossBeam.timer = 0.65
              this.cameras.main.shake(180, 0.009)
              playSound('gong')
            }
          } else {
            this.laserGfx.lineStyle(26, 0xe63946, 0.36).lineBetween(lx1, by1, this.midbossBeam.leftX, H)
            this.laserGfx.lineStyle(12, 0xff2a3c, 0.85).lineBetween(lx1, by1, this.midbossBeam.leftX, H)
            this.laserGfx.lineStyle(4, 0xfef08a, 0.96).lineBetween(lx1, by1, this.midbossBeam.leftX, H)
            this.laserGfx.lineStyle(26, 0xe63946, 0.36).lineBetween(rx1, by1, this.midbossBeam.rightX, H)
            this.laserGfx.lineStyle(12, 0xff2a3c, 0.85).lineBetween(rx1, by1, this.midbossBeam.rightX, H)
            this.laserGfx.lineStyle(4, 0xfef08a, 0.96).lineBetween(rx1, by1, this.midbossBeam.rightX, H)
            if (this.midbossBeam.hitCd <= 0) {
              const dL = distToSegment(this.heroX, this.heroY, lx1, by1, this.midbossBeam.leftX, H)
              const dR = distToSegment(this.heroX, this.heroY, rx1, by1, this.midbossBeam.rightX, H)
              if (dL <= 22 || dR <= 22) {
                this.midbossBeam.hitCd = 0.35
                this.damageHero(16)
              }
            }
            if (this.midbossBeam.timer <= 0) {
              this.midbossBeam.phase = 'idle'
            }
          }
        }

        e.fireTimer -= dt
        if (e.fireTimer <= 0 && e.y >= e.targetY - 15) {
          const p = e.patternStep % 3
          e.patternStep += 1
          if (p === 0) {
            // 삼룡포 일제사 + 부채꼴
            for (const ox of [-32, 0, 32]) {
              this.spawnBullet(e.x + ox, e.y + 52, 0, 310, {
                dmg: 16,
                fromEnemy: true,
                texture: 'proj-enemy-ember',
                tint: 0xff2a3c,
                scale: 0.31,
                radius: 9,
                spin: 5,
              })
            }
            for (let i = 0; i < 6; i++) {
              const ang = Math.PI / 2 + (i - 2.5) * 0.22
              this.spawnBullet(e.x, e.y + 38, Math.cos(ang) * 255, Math.sin(ang) * 255, {
                dmg: 14,
                fromEnemy: true,
                texture: 'shmup-shot-enemy',
                tint: 0xfde047,
                scale: 0.25,
                radius: 7,
              })
            }
          } else if (p === 1) {
            // 팔괘 화로 심판 링 (플레이어 방향 ±0.25 rad 안전 틈새)
            const heroAng = Math.atan2(this.heroY - (e.y + 24), this.heroX - e.x)
            for (let k = 0; k < 14; k++) {
              const ang = (Math.PI * 2 * k) / 14
              if (Math.abs(Phaser.Math.Angle.Wrap(ang - heroAng)) < 0.25) continue
              this.spawnBullet(e.x, e.y + 24, Math.cos(ang) * 235, Math.sin(ang) * 235, {
                dmg: 14,
                fromEnemy: true,
                texture: k % 2 === 0 ? 'proj-enemy-ember' : 'shmup-shot-enemy',
                tint: k % 2 === 0 ? 0xfde047 : 0xe63946,
                scale: k % 2 === 0 ? 0.28 : 0.25,
                radius: 8,
                spin: k % 2 === 0 ? 4 : 0,
              })
            }
            if (e.isRage) {
              for (let k = 0; k < 8; k++) {
                const ang = (Math.PI * 2 * k) / 8 + 0.2
                this.spawnBullet(e.x, e.y + 24, Math.cos(ang) * 185, Math.sin(ang) * 185, {
                  dmg: 14,
                  fromEnemy: true,
                  texture: 'shmup-shot-enemy',
                  tint: 0xff2a3c,
                  scale: 0.24,
                  radius: 7,
                })
              }
            }
          } else {
            // 쌍날개 교차 사슬 빔
            this.midbossBeam = {
              phase: 'warn',
              timer: 0.85,
              leftX: Phaser.Math.Clamp(this.heroX - 105, 110, W - 260),
              rightX: Phaser.Math.Clamp(this.heroX + 105, 260, W - 110),
              hitCd: 0,
            }
            playSound('moktak')
          }
          e.fireTimer = p === 2 ? 2.1 : e.isRage ? 1.25 : 1.55
        }
      } else if (this.isMainBoss(e)) {
        if (e.groggyTimer > 0) {
          if (e.kind === 'boss') this.hideFurnaceFx()
          e.sprite.setPosition(e.x, e.y + e.recoilY)
          e.shadow?.setPosition(e.x + 20, e.y + 26 + e.recoilY)
          e.glow?.setPosition(e.x, e.y + e.recoilY)
          continue
        }

        // Boss 8 Ramming Dive state machine
        if (e.kind === 'boss8' && this.dive.phase !== 'idle') {
          this.dive.timer -= dt
          if (this.dive.phase === 'warn') {
            const pulse = 0.55 + Math.sin(nowSec * 24) * 0.25
            this.laserGfx.lineStyle(4, 0xff2a3c, pulse * 0.85).lineBetween(this.dive.lockX, e.y + 24, this.dive.lockX, 595)
            for (const railOff of [-58, 58]) {
              for (let ry = e.y + 30; ry < 595; ry += 36) {
                this.laserGfx.lineStyle(1.5, 0x22d3ee, pulse * 0.55).lineBetween(this.dive.lockX + railOff, ry, this.dive.lockX + railOff, Math.min(595, ry + 18))
              }
            }
            this.laserGfx.lineStyle(2.5, 0xfde047, pulse * 0.75).strokeCircle(this.dive.lockX, 595, 36 + Math.sin(nowSec * 20) * 6)
            this.laserGfx.lineStyle(1.5, 0x22d3ee, pulse * 0.65).strokeCircle(this.dive.lockX, 595, 16)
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
          const strafeSpeed = e.kind === 'boss12' ? (this.boss12Phase === 3 ? 0.62 : 0.42) : e.isRage ? 0.85 : 0.55
          const strafeAmp = e.kind === 'boss12' ? (this.boss12Phase === 1 ? 140 : this.boss12Phase === 2 ? 175 : 210) : 255
          e.x = W / 2 + Math.sin(e.age * strafeSpeed) * strafeAmp
          e.y = e.targetY + Math.sin(e.age * 1.4) * 18
        }
        const subsAlive = this.enemies.some((o) => this.isSubPart(o) && !o.dead)
        if (e.kind !== 'boss12' && !e.isRage && (!subsAlive || e.hp <= e.maxHp * 0.5)) {
          e.isRage = true
          if (e.kind === 'boss10' && this.textures.exists('shmup-f10-boss-rage')) {
            e.sprite.setTexture('shmup-f10-boss-rage').clearTint()
            e.shadow?.setTexture('shmup-f10-boss-rage')
            e.glow?.setTint(0xff2a3c).setAlpha(0.45)
          } else if (e.kind === 'boss11' && this.textures.exists('shmup-f11-boss-rage')) {
            e.sprite.setTexture('shmup-f11-boss-rage').clearTint()
            e.shadow?.setTexture('shmup-f11-boss-rage')
            e.glow?.setTint(0xff2a3c).setAlpha(0.45)
          } else {
            e.sprite.setTint(0xff9a8b)
          }
          this.setBanner(`🔥 ${FLOOR_THEME[this.currentFloor].bossRageName}! [F] FOCUS 집중 폭딜!`, 2.6)
          playSound('gong')
          this.cameras.main.shake(260, 0.013)
        }

        // Boss 7 Phase 2: Furnace Vertical Sweep Beam
        if (e.kind === 'boss') {
          if (e.isRage && e.y >= e.targetY - 20 && this.furnace.phase !== 'idle') {
            const fx = this.ensureFurnaceFx()
            const muzzleX = e.x
            const muzzleY = e.y + 54
            const beamH = Math.max(80, H - muzzleY + 40)
            this.furnace.timer -= dt
            if (this.furnace.phase === 'warn') {
              const p = Math.max(0, Math.min(1, 1 - this.furnace.timer / 1.4))
              fx.beam
                .setVisible(true)
                .setPosition(muzzleX, muzzleY)
                .setSize(18 + Math.sin(nowSec * 36) * 6, beamH)
                .setTint(0xf59e0b)
                .setAlpha(0.28 + Math.sin(nowSec * 28) * 0.14)
              fx.beam.tilePositionY -= dt * 900
              fx.muzzle
                .setVisible(true)
                .setPosition(muzzleX, muzzleY)
                .setScale(0.6 + p * 1.4)
                .setAlpha(0.45 + p * 0.4)
              fx.core
                .setVisible(true)
                .setPosition(muzzleX, muzzleY)
                .setScale(0.35 + p * 0.85)
                .setAlpha(0.55 + p * 0.4)
              if (this.furnace.timer <= 0) {
                this.furnace.phase = 'active'
                this.furnace.timer = 1.9
                playSound('gong')
                this.cameras.main.shake(240, 0.012)
                this.spawnRing(muzzleX, muzzleY, 0xfde047, 130, 300)
              }
            } else {
              this.furnace.hitCd = Math.max(0, this.furnace.hitCd - dt)
              const beamW = 112 + Math.sin(nowSec * 42) * 14
              fx.beam
                .setVisible(true)
                .setPosition(muzzleX, muzzleY)
                .setSize(beamW, beamH)
                .clearTint()
                .setAlpha(0.95)
              fx.beam.tilePositionY -= dt * 1900
              fx.muzzle
                .setVisible(true)
                .setPosition(muzzleX, muzzleY)
                .setScale(2.5 + Math.sin(nowSec * 26) * 0.25)
                .setAlpha(0.9)
              fx.core
                .setVisible(true)
                .setPosition(muzzleX, muzzleY)
                .setScale(1.35 + Math.sin(nowSec * 32) * 0.14)
                .setAlpha(0.95)
              if (Math.random() < 0.7) {
                this.spawnSparks(muzzleX + (Math.random() - 0.5) * 68, muzzleY + Math.random() * (H - muzzleY), 1, Math.random() < 0.5 ? 0xfde047 : 0xff6b2b, 220, 2.8)
              }
              this.spawnSparks(muzzleX + (Math.random() - 0.5) * 76, H - 12, 1, Math.random() < 0.5 ? 0xfff3b0 : 0xff5a1f, 320, 3.2)
              if (this.furnace.hitCd <= 0 && this.heroY > e.y + 40 && Math.abs(this.heroX - e.x) <= 44) {
                this.furnace.hitCd = 0.4
                this.damageHero(20)
              }
              if (this.furnace.timer <= 0) {
                this.furnace.phase = 'idle'
                this.hideFurnaceFx()
              }
            }
          } else {
            this.hideFurnaceFx()
          }
        }

        // Boss 9 Rotating Cross-Laser
        if (e.kind === 'boss9' && e.y >= e.targetY - 20) {
          this.laser.timer -= dt
          if (this.laser.phase === 'idle' && this.laser.timer <= 0) {
            this.laser = { phase: 'warn', timer: 1.45, angle: nowSec * 0.5, hitCd: 0 }
            this.setBanner('⚠ 회전 십자 레이저! 안전 각도로 회전 회피!', 1.8)
          } else if (this.laser.phase === 'warn') {
            for (let k = 0; k < 4; k++) {
              const ang = this.laser.angle + (Math.PI / 2) * k
              this.laserGfx.lineStyle(4, 0xfde047, 0.45 + Math.sin(nowSec * 30) * 0.25)
              this.laserGfx.lineBetween(e.x, e.y + 10, e.x + Math.cos(ang) * 980, e.y + 10 + Math.sin(ang) * 980)
            }
            if (this.laser.timer <= 0) {
              this.laser.phase = 'active'
              this.laser.timer = 1.8
              playSound('gong')
              this.cameras.main.shake(180, 0.008)
            }
          } else if (this.laser.phase === 'active') {
            this.laser.angle += dt * (e.isRage ? 0.36 : 0.26)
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
            const corePulse = Math.sin(nowSec * 28) * 5
            this.laserGfx.fillStyle(0xa855f7, 0.35).fillCircle(e.x, e.y + 10, 34 + corePulse)
            this.laserGfx.fillStyle(0xff2a3c, 0.65).fillCircle(e.x, e.y + 10, 20 + corePulse * 0.5)
            this.laserGfx.fillStyle(0xffffff, 0.95).fillCircle(e.x, e.y + 10, 9)
            if (this.laser.timer <= 0) {
              this.laser.phase = 'idle'
              this.laser.timer = e.isRage ? 4.4 : 5.8
            }
          }
        }

        // Boss 12: True Yeomra 3-Phase Colossal Battleship + Camera Zoom-Out Reveals + FORMAT /FORCE
        if (e.kind === 'boss12') {
          if (this.boss12Phase === 1 && (!subsAlive || e.hp <= e.maxHp * 0.65)) {
            this.boss12Phase = 2
            e.targetY = 122
            this.formatJudge = { active: false, timer: 4.5, charge: 0, maxCharge: 6.8 }
            playSound('gong')
            this.cameras.main.shake(200, 0.006)
            this.setBanner('👁 제2페이즈 — 업경대 개방! [FORMAT /FORCE] 시 soul.json 조각 3개를 회수하라!', 3.2)
            this.tweens.add({
              targets: this.cameras.main,
              zoom: 0.96,
              duration: 600,
              ease: 'Sine.easeOut',
              onComplete: () => {
                this.time.delayedCall(600, () => {
                  if (this.currentFloor === 12 && this.boss12Phase === 2 && !this.bossDefeated) {
                    this.tweens.add({ targets: this.cameras.main, zoom: 1.0, duration: 600, ease: 'Sine.easeInOut' })
                  }
                })
              },
            })
          }
          if (this.boss12Phase < 3 && e.hp <= e.maxHp * 0.4) {
            this.boss12Phase = 3
            e.isRage = true
            e.targetY = 175
            e.sprite.setTexture('shmup-f12-boss-rage').clearTint()
            e.shadow?.setTexture('shmup-f12-boss-rage')
            e.glow?.setTint(0xff2a3c).setAlpha(0.55)
            this.clearEnemyBulletsWithFlash()
            this.spawnRing(e.x, e.y + 40, 0xff2a3c, 360, 560)
            this.spawnRing(e.x, e.y + 40, 0xffffff, 260, 420)
            this.cameras.main.shake(260, 0.008)
            playSound('clear')
            this.setBanner('🔥 최후의 발악 — 「진·염라 [ZERO-DAY]」 각성! HYPER & FORCE PUSH 가속!', 3.4)
            // Subtle full-body dreadnought camera zoom-out without black borders
            this.tweens.add({
              targets: this.cameras.main,
              zoom: 0.94,
              duration: 550,
              ease: 'Sine.easeOut',
              onComplete: () => {
                this.time.delayedCall(900, () => {
                  if (this.currentFloor === 12 && !this.bossDefeated) {
                    this.tweens.add({ targets: this.cameras.main, zoom: 0.98, duration: 650, ease: 'Sine.easeInOut' })
                  }
                })
              },
            })
          }
          if (!this.finisherReady && !this.finisherActive && !this.boss12Desperation && !this.usedFinisher && e.hp > 0 && e.hp <= e.maxHp * 0.14) {
            this.finisherReady = true
            playSound('clear')
            playSound('gong')
            this.cameras.main.shake(140, 0.005)
            this.spawnRing(this.heroX, this.heroY, 0x4ade80, 190, 420)
            this.setBanner(
              isTouchDevice()
                ? '✨ 1층부터 함께한 영혼이 눈부신 빛을 뿜어낸다! 하단 [영혼의 일격] 버튼 발동 가능! ✨'
                : '✨ 1층부터 함께한 영혼이 눈부신 빛을 뿜어낸다! [T] 영혼의 일격 발동 가능! ✨',
              10.0,
            )
            this.showFinisherPrompt()
          }

          if (!this.boss12Desperation && !this.usedFinisher && !this.finisherActive && e.hp > 0 && e.hp <= e.maxHp * 0.08) {
            this.boss12Desperation = true
            this.finisherReady = false
            this.finisherPrompt?.destroy()
            this.finisherPrompt = undefined
            e.glow?.setTint(0xff0033).setAlpha(0.75)
            this.clearEnemyBulletsWithFlash()
            this.spawnRing(e.x, e.y + 40, 0xff0033, 380, 520)
            this.spawnRing(e.x, e.y + 40, 0xfde047, 260, 420)
            this.cameras.main.shake(300, 0.009)
            playSound('gong')
            this.setBanner('💀 영혼의 빛이 사그라들었다! 진·염라 [ABSOLUTE NULL] 최후의 발악! 💀', 3.6)
          }

          // Phase 2+ Signature Mechanic: FORMAT /FORCE + soul.json Shard Collection (mutually exclusive with judgeBeams)
          if (this.boss12Phase >= 2) {
            if (!this.formatJudge.active) {
              if (this.judgeBeams.phase === 'idle') {
                this.formatJudge.timer -= dt
              }
              if (this.formatJudge.timer <= 0 && this.judgeBeams.phase === 'idle') {
                this.formatJudge = { active: true, timer: 12.0, charge: 0, maxCharge: 6.8 }
                for (const sh of this.soulShards) {
                  sh.sprite.destroy()
                  sh.glow.destroy()
                }
                this.soulShards = []
                const xs = [360, W / 2, W - 360]
                for (let k = 0; k < 3; k++) {
                  const sx = xs[k] + (Math.random() - 0.5) * 90
                  const sy = 420 + Math.random() * 140
                  const glow = this.add.image(sx, sy, 'fx-glow').setDepth(24).setBlendMode(Phaser.BlendModes.ADD).setTint(0xfde047).setScale(1.1).setAlpha(0.7)
                  const sprite = this.add.image(sx, sy, 'shmup-drop-p').setDepth(25).setScale(0.55).setTint(0xfef08a)
                  this.soulShards.push({ sprite, glow, x: sx, y: sy, collected: false })
                }
                playSound('gong')
                this.setBanner('⚠ FORMAT /FORCE 충전! 황금 soul.json 조각 3개를 회수하세요!', 2.6)
              }
            } else {
              this.formatJudge.charge += dt
              const p = Math.min(1, this.formatJudge.charge / this.formatJudge.maxCharge)
              this.gimmickGfx.lineStyle(5, 0xe63946, 0.35 + p * 0.55).strokeCircle(e.x, e.y + 20, 70 + (1 - p) * 190)
              this.gimmickGfx.lineStyle(3, 0xfde047, 0.8).strokeCircle(e.x, e.y + 20, 56 + Math.sin(nowSec * 24) * 10)
              let collectedCnt = 0
              for (const sh of this.soulShards) {
                if (sh.collected) {
                  collectedCnt += 1
                  continue
                }
                sh.glow.setScale(1.05 + Math.sin(nowSec * 12) * 0.2)
                sh.sprite.setRotation(nowSec * 2.5)
                if (Math.hypot(this.heroX - sh.x, this.heroY - sh.y) <= 44) {
                  sh.collected = true
                  collectedCnt += 1
                  sh.sprite.destroy()
                  sh.glow.destroy()
                  playSound('clear')
                  this.spawnRing(sh.x, sh.y, 0xfde047, 110, 260)
                  this.spawnToast(sh.x, sh.y - 26, `soul.json 회수 (${collectedCnt}/3)`, '#fde047')
                }
              }
              if (collectedCnt >= 3) {
                this.formatJudge = { active: false, timer: 12.0, charge: 0, maxCharge: 6.8 }
                this.soulShards = []
                this.clearEnemyBulletsWithFlash()
                this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 10)
                e.groggyTimer = 2.6
                this.spawnFlash(e.x, e.y, 0xfde047, 4.8, 460)
                this.spawnRing(e.x, e.y, 0xfde047, 300, 480)
                playSound('clear')
                this.damageEnemy(e, 1500, e.x, e.y)
                this.setBanner('✨ soul.json 공명! FORMAT /FORCE 반격 (-1500) + 그로기 · +10 HP!', 2.8)
              } else if (this.formatJudge.charge >= this.formatJudge.maxCharge) {
                this.formatJudge = { active: false, timer: 12.0, charge: 0, maxCharge: 6.8 }
                for (const sh of this.soulShards) {
                  if (!sh.collected) {
                    sh.sprite.destroy()
                    sh.glow.destroy()
                  }
                }
                this.soulShards = []
                this.damageHero(20)
                this.cameras.main.shake(240, 0.009)
                this.spawnRing(e.x, e.y + 20, 0xe63946, 520, 520)
                this.setBanner('💥 FORMAT /FORCE 발동! -20 HP!', 2.4)
              }
            }
          }

          // Phase 2+ New Signature Gimmick: Twin Karma Judgment Beams (mutually exclusive with FORMAT /FORCE)
          if (this.boss12Phase >= 2 && !this.formatJudge.active) {
            this.judgeBeams.timer -= dt
            this.judgeBeams.hitCd = Math.max(0, this.judgeBeams.hitCd - dt)
            const inward = this.judgeBeams.mode === 'inward'
            if (this.judgeBeams.phase === 'idle' && this.judgeBeams.timer <= 0) {
              this.judgeBeams.phase = 'warn'
              this.judgeBeams.timer = 1.25
              this.judgeBeams.progress = 0
              playSound('moktak')
              this.setBanner('⚔ 업경대 쌍둥이 심판 광선! 교차 회피!', 1.8)
            } else if (this.judgeBeams.phase === 'warn') {
              const lx = inward ? 180 : W / 2 - 110
              const rx = inward ? W - 180 : W / 2 + 110
              const alpha = 0.45 + Math.sin(nowSec * 28) * 0.25
              this.laserGfx.lineStyle(5, 0xfde047, alpha).lineBetween(lx, 0, lx, H)
              this.laserGfx.lineStyle(5, 0xfde047, alpha).lineBetween(rx, 0, rx, H)
              const dirL = inward ? 1 : -1
              const dirR = inward ? -1 : 1
              for (const ay of [260, 460]) {
                this.laserGfx.lineStyle(3, 0xff2a3c, alpha + 0.15)
                this.laserGfx.lineBetween(lx + dirL * 8, ay, lx + dirL * 42, ay)
                this.laserGfx.lineBetween(rx + dirR * 8, ay, rx + dirR * 42, ay)
              }
              if (this.judgeBeams.timer <= 0) {
                this.judgeBeams.phase = 'active'
                this.judgeBeams.timer = 2.1
                this.judgeBeams.progress = 0
                playSound('gong')
                this.cameras.main.shake(200, 0.007)
              }
            } else if (this.judgeBeams.phase === 'active') {
              this.judgeBeams.progress = Math.min(1, 1 - this.judgeBeams.timer / 2.1)
              const p = this.judgeBeams.progress
              const lx = inward ? 180 + p * 260 : W / 2 - 110 - p * 370
              const rx = inward ? W - 180 - p * 260 : W / 2 + 110 + p * 370
              for (const bx of [lx, rx]) {
                this.laserGfx.lineStyle(40, 0xe63946, 0.32).lineBetween(bx, 0, bx, H)
                this.laserGfx.lineStyle(18, 0xfde047, 0.78).lineBetween(bx, 0, bx, H)
                this.laserGfx.lineStyle(6, 0xffffff, 0.96).lineBetween(bx, 0, bx, H)
                if (Math.random() < 0.45 && this.sparks.length < 120) {
                  this.spawnSparks(bx + (Math.random() - 0.5) * 20, H - 14, 1, Math.random() < 0.5 ? 0xfde047 : 0xff2a3c, 220, 2.8)
                }
                if (this.judgeBeams.hitCd <= 0 && Math.abs(this.heroX - bx) <= 22) {
                  this.judgeBeams.hitCd = 0.45
                  this.damageHero(18)
                }
              }
              if (this.judgeBeams.timer <= 0) {
                this.judgeBeams.phase = 'idle'
                this.judgeBeams.mode = inward ? 'outward' : 'inward'
                this.judgeBeams.timer = this.boss12Desperation ? 4.2 : this.boss12Phase === 3 ? 5.5 : 7.0
              }
            }
          }

          // Phase 3 ZERO-DAY New Signature Gimmick: Staggered Karma Lightning Strikes
          if (this.boss12Phase === 3 && !this.formatJudge.active) {
            this.karmaBoltCd -= dt
            if (this.karmaBoltCd <= 0) {
              this.karmaBoltCd = this.boss12Desperation ? 3.2 : 5.2
              const boltCount = this.boss12Desperation ? 4 : 3
              for (let k = 0; k < boltCount; k++) {
                const bx = Phaser.Math.Clamp(this.heroX + (k === 0 ? 0 : (Math.random() < 0.5 ? -1 : 1) * (95 + Math.random() * 85)), 90, W - 90)
                const by = Phaser.Math.Clamp(this.heroY + (k === 0 ? 0 : (Math.random() - 0.5) * 110), 290, H - 65)
                const dur = 1.15 + k * 0.3
                this.karmaBolts.push({ x: bx, y: by, timer: dur, maxTimer: dur })
              }
              playSound('moktak')
              this.setBanner('⚡ 업화 낙뢰 심판! 예고 원을 벗어나세요!', 1.5)
            }
          }
          for (let i = this.karmaBolts.length - 1; i >= 0; i--) {
            const bolt = this.karmaBolts[i]
            bolt.timer -= dt
            const p = Math.max(0, Math.min(1, 1 - bolt.timer / bolt.maxTimer))
            this.gimmickGfx.lineStyle(3, 0xfde047, 0.35 + p * 0.55).strokeCircle(bolt.x, bolt.y, 60)
            this.gimmickGfx.fillStyle(0xe63946, 0.14 + p * 0.28).fillCircle(bolt.x, bolt.y, 60 * p)
            if (bolt.timer <= 0) {
              this.karmaBolts.splice(i, 1)
              this.laserGfx.lineStyle(38, 0xe63946, 0.42).lineBetween(bolt.x, 0, bolt.x, bolt.y)
              this.laserGfx.lineStyle(18, 0xfde047, 0.85).lineBetween(bolt.x, 0, bolt.x, bolt.y)
              this.laserGfx.lineStyle(6, 0xffffff, 0.98).lineBetween(bolt.x, 0, bolt.x, bolt.y)
              this.spawnFlash(bolt.x, bolt.y, 0xfde047, 2.2, 220)
              this.spawnRing(bolt.x, bolt.y, 0xfde047, 110, 260)
              playSound('hit')
              if (Math.hypot(this.heroX - bolt.x, this.heroY - bolt.y) <= 56) {
                this.damageHero(16)
              }
              for (let d = 0; d < 4; d++) {
                const a = (Math.PI / 2) * d + Math.PI / 4
                this.spawnBullet(bolt.x, bolt.y, Math.cos(a) * 210, Math.sin(a) * 210, {
                  dmg: 14,
                  fromEnemy: true,
                  texture: 'proj-enemy-ember',
                  tint: 0xfde047,
                  scale: 0.25,
                  radius: 7,
                  spin: 5,
                })
              }
            }
          }

          // Boss 12 Weapons (Twin brush-cannon bursts + Phase 3 sweeping dual spirals)
          e.fireTimer -= dt
          if (e.fireTimer <= 0 && e.y >= e.targetY - 25) {
            const despMult = this.boss12Desperation ? 0.72 : 1.0
            e.patternStep += 1
            const pm = e.patternStep % (this.boss12Phase === 3 ? 3 : 2)
            if (pm === 0) {
              for (const ox of [-165, 165]) {
                const bx = e.x + ox
                const by = e.y + 175
                const count = this.boss12Phase === 1 ? 6 : 8
                const mid = (count - 1) / 2
                for (let k = 0; k < count; k++) {
                  const ang = Math.PI / 2 + (k - mid) * 0.16
                  this.spawnBullet(bx, by, Math.cos(ang) * 285, Math.sin(ang) * 285, {
                    dmg: 15,
                    fromEnemy: true,
                    texture: k % 2 === 0 ? 'proj-enemy-ember' : 'shmup-shot-enemy',
                    tint: k % 2 === 0 ? 0xe63946 : 0xfde047,
                    scale: 0.27,
                    radius: 8,
                    spin: k % 2 === 0 ? 5 : 0,
                  })
                }
              }
              e.fireTimer = (this.boss12Phase === 3 ? 1.35 : 1.65) * despMult
            } else if (pm === 1) {
              const base = Math.atan2(this.heroY - (e.y + 120), this.heroX - e.x)
              for (let i = -2; i <= 2; i++) {
                const ang = base + i * 0.14
                this.spawnBullet(e.x, e.y + 120, Math.cos(ang) * 365, Math.sin(ang) * 365, {
                  dmg: 15,
                  fromEnemy: true,
                  texture: 'proj-lance-f8',
                  tint: 0xfde047,
                  scale: 0.31,
                  radius: 9,
                  rotateToVel: true,
                })
              }
              e.fireTimer = (this.boss12Phase === 3 ? 1.1 : 1.4) * despMult
            } else {
              // Phase 3 ZERO-DAY dual counter-rotating spiral (10-way during 8% desperation)
              const spiralWays = this.boss12Desperation ? 10 : 8
              const twist = nowSec * 2.2
              for (const dir of [1, -1]) {
                for (let k = 0; k < spiralWays; k++) {
                  const ang = (Math.PI * 2 * k) / spiralWays + twist * dir
                  this.spawnBullet(e.x, e.y + 40, Math.cos(ang) * (dir > 0 ? 265 : 225), Math.sin(ang) * (dir > 0 ? 265 : 225), {
                    dmg: 15,
                    fromEnemy: true,
                    texture: dir > 0 ? 'shmup-shot-enemy' : 'proj-enemy-ember',
                    tint: dir > 0 ? 0xffffff : 0xff2a3c,
                    scale: 0.27,
                    radius: 8,
                    spin: dir < 0 ? 6 : 0,
                  })
                }
              }
              e.fireTimer = 1.05 * despMult
            }
          }
          e.sprite.setPosition(e.x, e.y + e.recoilY)
          e.shadow?.setPosition(e.x + 20, e.y + 26 + e.recoilY)
          if (Math.abs(e.recoilY) > 0.1) e.recoilY *= Math.max(0, 1 - dt * 18)
          else e.recoilY = 0
          e.glow?.setPosition(e.x, e.y + e.recoilY).setAlpha(this.boss12Phase === 3 ? 0.55 : 0.28)
          continue
        }

        // Boss 11: Auth shield arc + 403 GRID LOCK + KILL -9
        if (e.kind === 'boss11' && e.y >= e.targetY - 20) {
          if (subsAlive) {
            this.tetherGfx.lineStyle(5, 0xfacc15, 0.55)
            this.tetherGfx.beginPath()
            this.tetherGfx.arc(e.x, e.y + 18, 128, 0.25, Math.PI - 0.25, false)
            this.tetherGfx.strokePath()
          }
          // 403 GRID LOCK (3x2 grid with 2 green 200 OK safe cells)
          this.gridLock.timer -= dt
          const cellW = W / 3
          const gridTop = 250
          const cellH = (H - gridTop) / 2
          if (this.gridLock.phase === 'idle' && this.kill9.phase === 'idle' && this.gridLock.timer <= 0) {
            const safeA = Math.floor(Math.random() * 6)
            let safeB = (safeA + 1 + Math.floor(Math.random() * 5)) % 6
            if (safeB === safeA) safeB = (safeA + 1) % 6
            this.gridLock = { phase: 'warn', timer: 1.75, safeA, safeB, hitCd: 0 }
            this.setBanner('⚠ 403 GRID LOCK! 초록 [200 OK] 안전 칸으로 이동!', 1.8)
            playSound('gong')
          } else if (this.gridLock.phase === 'warn' || this.gridLock.phase === 'active') {
            this.gridLock.hitCd = Math.max(0, this.gridLock.hitCd - dt)
            for (let idx = 0; idx < 6; idx++) {
              const col = idx % 3
              const row = Math.floor(idx / 3)
              const cx = col * cellW
              const cy = gridTop + row * cellH
              const isSafe = idx === this.gridLock.safeA || idx === this.gridLock.safeB
              if (this.gridLock.phase === 'warn') {
                this.gimmickGfx.fillStyle(isSafe ? 0x22c55e : 0xff2a3c, isSafe ? 0.14 : 0.12 + Math.sin(nowSec * 18) * 0.05)
                this.gimmickGfx.fillRect(cx + 4, cy + 4, cellW - 8, cellH - 8)
                this.gimmickGfx.lineStyle(2.5, isSafe ? 0x4ade80 : 0xfacc15, 0.72)
                this.gimmickGfx.strokeRect(cx + 4, cy + 4, cellW - 8, cellH - 8)
              } else {
                if (isSafe) {
                  this.gimmickGfx.fillStyle(0x22c55e, 0.18).fillRect(cx + 4, cy + 4, cellW - 8, cellH - 8)
                  this.gimmickGfx.lineStyle(3, 0x4ade80, 0.92).strokeRect(cx + 4, cy + 4, cellW - 8, cellH - 8)
                } else {
                  this.gimmickGfx.fillStyle(0xff2a3c, 0.38).fillRect(cx + 4, cy + 4, cellW - 8, cellH - 8)
                  this.gimmickGfx.lineStyle(4, 0xfde047, 0.85).strokeRect(cx + 4, cy + 4, cellW - 8, cellH - 8)
                }
              }
            }
            if (this.gridLock.phase === 'active' && this.gridLock.hitCd <= 0 && this.heroY >= gridTop) {
              const hc = Math.min(2, Math.max(0, Math.floor(this.heroX / cellW)))
              const hr = Math.min(1, Math.max(0, Math.floor((this.heroY - gridTop) / cellH)))
              const hIdx = hr * 3 + hc
              if (hIdx !== this.gridLock.safeA && hIdx !== this.gridLock.safeB) {
                this.gridLock.hitCd = 0.45
                this.damageHero(14)
                this.spawnToast(this.heroX, this.heroY - 32, '⛔ 403 LOCK -14!', '#ff6b6b')
              }
            }
            if (this.gridLock.timer <= 0) {
              if (this.gridLock.phase === 'warn') {
                this.gridLock.phase = 'active'
                this.gridLock.timer = 1.65
                this.cameras.main.shake(220, 0.011)
              } else {
                this.gridLock.phase = 'idle'
                this.gridLock.timer = e.isRage ? 5.2 : 6.8
              }
            }
          }

          // KILL -9 tracking execution beam
          this.kill9.timer -= dt
          if (this.kill9.phase === 'idle' && this.gridLock.phase === 'idle' && this.kill9.timer <= 0) {
            this.kill9 = { phase: 'track', timer: 0.95, ang: Math.atan2(this.heroY - (e.y + 24), this.heroX - e.x), hitCd: 0 }
            this.setBanner('⚠ KILL -9 조준! 고정 직전 회피!', 1.3)
          } else if (this.kill9.phase === 'track') {
            this.kill9.ang = Math.atan2(this.heroY - (e.y + 24), this.heroX - e.x)
            this.laserGfx.lineStyle(3, 0xff2a3c, 0.55)
            this.laserGfx.lineBetween(e.x, e.y + 24, e.x + Math.cos(this.kill9.ang) * 980, e.y + 24 + Math.sin(this.kill9.ang) * 980)
            if (this.kill9.timer <= 0) {
              this.kill9.phase = 'lock'
              this.kill9.timer = 0.5
            }
          } else if (this.kill9.phase === 'lock') {
            this.laserGfx.lineStyle(6, 0xfde047, 0.78 + Math.sin(nowSec * 40) * 0.2)
            this.laserGfx.lineBetween(e.x, e.y + 24, e.x + Math.cos(this.kill9.ang) * 980, e.y + 24 + Math.sin(this.kill9.ang) * 980)
            if (this.kill9.timer <= 0) {
              this.kill9.phase = 'active'
              this.kill9.timer = 0.9
              playSound('gong')
              this.cameras.main.shake(200, 0.012)
            }
          } else if (this.kill9.phase === 'active') {
            const ex = e.x + Math.cos(this.kill9.ang) * 980
            const ey = e.y + 24 + Math.sin(this.kill9.ang) * 980
            this.laserGfx.lineStyle(34, 0xff2a3c, 0.38).lineBetween(e.x, e.y + 24, ex, ey)
            this.laserGfx.lineStyle(14, 0xfacc15, 0.9).lineBetween(e.x, e.y + 24, ex, ey)
            this.laserGfx.lineStyle(4, 0xffffff, 0.95).lineBetween(e.x, e.y + 24, ex, ey)
            this.kill9.hitCd = Math.max(0, this.kill9.hitCd - dt)
            if (this.kill9.hitCd <= 0 && distToSegment(this.heroX, this.heroY + 3, e.x, e.y + 24, ex, ey) <= 18) {
              this.kill9.hitCd = 0.4
              this.damageHero(16)
            }
            if (this.kill9.timer <= 0) {
              this.kill9.phase = 'idle'
              this.kill9.timer = e.isRage ? 5.4 : 6.8
            }
          }
        }

        // Boss 10 Dual Clockhand Lasers (Minute slow + Second fast)
        const b10Dt = e.kind === 'boss10' && this.boss10SlowTimer > 0 ? dt * 0.45 : dt
        if (e.kind === 'boss10' && e.y >= e.targetY - 20) {
          this.laser.timer -= b10Dt
          if (this.laser.phase === 'idle' && this.laser.timer <= 0) {
            this.laser = { phase: 'warn', timer: 1.4, angle: nowSec * 0.35, hitCd: 0 }
            this.setBanner('⚠ 분침·초침 이중 시계바늘 레이저 예고!', 1.7)
          } else if (this.laser.phase === 'warn') {
            const dialAlpha = 0.35 + Math.sin(nowSec * 16) * 0.18
            this.laserGfx.lineStyle(3, 0xfde047, dialAlpha).strokeCircle(e.x, e.y + 10, 108)
            this.laserGfx.lineStyle(1.5, 0xf59e0b, dialAlpha * 0.85).strokeCircle(e.x, e.y + 10, 92)
            for (let k = 0; k < 12; k++) {
              const ta = (Math.PI * 2 * k) / 12
              this.laserGfx.lineStyle(k % 3 === 0 ? 3 : 1.5, 0xfde047, dialAlpha)
              this.laserGfx.lineBetween(
                e.x + Math.cos(ta) * 86,
                e.y + 10 + Math.sin(ta) * 86,
                e.x + Math.cos(ta) * 108,
                e.y + 10 + Math.sin(ta) * 108
              )
            }
            for (const ang of [this.laser.angle, this.laser.angle * 2.6]) {
              this.laserGfx.lineStyle(4, 0xfde047, 0.45 + Math.sin(nowSec * 28) * 0.25)
              this.laserGfx.lineBetween(e.x, e.y + 10, e.x + Math.cos(ang) * 980, e.y + 10 + Math.sin(ang) * 980)
            }
            if (this.laser.timer <= 0) {
              this.laser.phase = 'active'
              this.laser.timer = 2.1
              playSound('gong')
              this.cameras.main.shake(190, 0.009)
            }
          } else if (this.laser.phase === 'active') {
            this.laserGfx.lineStyle(3, 0xfde047, 0.55).strokeCircle(e.x, e.y + 10, 108)
            this.laserGfx.lineStyle(1.5, 0xf59e0b, 0.45).strokeCircle(e.x, e.y + 10, 92)
            for (let k = 0; k < 12; k++) {
              const ta = (Math.PI * 2 * k) / 12
              this.laserGfx.lineStyle(k % 3 === 0 ? 3 : 1.5, 0xfde047, 0.55)
              this.laserGfx.lineBetween(
                e.x + Math.cos(ta) * 86,
                e.y + 10 + Math.sin(ta) * 86,
                e.x + Math.cos(ta) * 108,
                e.y + 10 + Math.sin(ta) * 108
              )
            }
            this.laser.angle += b10Dt * 0.22
            const secAng = this.laser.angle * 2.6
            this.laser.hitCd = Math.max(0, this.laser.hitCd - dt)
            const hands = [
              { ang: this.laser.angle, outer: 0xf59e0b, inner: 0xfde047, wOuter: 24, wInner: 10 },
              { ang: secAng, outer: 0xff5a1f, inner: 0xfff3b0, wOuter: 14, wInner: 6 },
            ]
            for (const h of hands) {
              const ex = e.x + Math.cos(h.ang) * 980
              const ey = e.y + 10 + Math.sin(h.ang) * 980
              this.laserGfx.lineStyle(h.wOuter, h.outer, 0.38).lineBetween(e.x, e.y + 10, ex, ey)
              this.laserGfx.lineStyle(h.wInner, h.inner, 0.92).lineBetween(e.x, e.y + 10, ex, ey)
              this.laserGfx.lineStyle(3, 0xffffff, 0.95).lineBetween(e.x, e.y + 10, ex, ey)
              if (this.laser.hitCd <= 0 && distToSegment(this.heroX, this.heroY + 3, e.x, e.y + 10, ex, ey) <= 13) {
                this.laser.hitCd = 0.4
                this.damageHero(20)
              }
            }
            this.laserGfx.fillStyle(0xf59e0b, 0.42).fillCircle(e.x, e.y + 10, 32)
            this.laserGfx.fillStyle(0xffffff, 0.95).fillCircle(e.x, e.y + 10, 10)
            if (this.laser.timer <= 0) {
              this.laser.phase = 'idle'
              this.laser.timer = e.isRage ? 4.8 : 6.2
            }
          }
        }

        e.fireTimer -= b10Dt
        if (e.fireTimer <= 0 && e.y >= e.targetY - 20 && !((e.kind === 'boss9' || e.kind === 'boss10') && this.laser.phase === 'active')) {
          e.patternStep += 1
          const mod = e.patternStep % (e.isRage ? 4 : 3)
          if (mod === 3 && e.kind === 'boss10') {
            // GIT RESET Rollback: mirror jump + immediately flip Phase Core!
            const oldX = e.x
            const ghost = this.add.image(oldX, e.y, e.sprite.texture.key).setScale(e.baseScale).setTint(0xfde047).setAlpha(0.55).setDepth(15)
            this.tweens.add({ targets: ghost, alpha: 0, duration: 480, onComplete: () => ghost.destroy() })
            e.x = Phaser.Math.Clamp(W - oldX, 180, W - 180)
            for (let k = 0; k < 6; k++) {
              const t = k / 5
              const px = oldX + (e.x - oldX) * t
              this.spawnBullet(px, e.y + 38, 0, 225, {
                dmg: 14,
                fromEnemy: true,
                texture: 'proj-enemy-ember',
                tint: 0xfde047,
                scale: 0.28,
                radius: 8,
                spin: 5,
                accel: 120,
              })
            }
            for (const p of this.enemies) {
              if (p.kind === 'portal' && !p.dead) {
                p.phaseMode = p.phaseMode === 'red' ? 'purple' : 'red'
                p.phaseTimer = p.phaseMode === 'purple' ? 3.2 : 3.0
                p.phaseWarnPlayed = false
                this.spawnRing(p.x, p.y, p.phaseMode === 'red' ? 0xff2a3c : 0xe879f9, 100, 280)
              }
            }
            playSound('gong')
            this.cameras.main.shake(200, 0.01)
            this.setBanner('⏪ GIT RESET! 보스 롤백 & 코어 위상 반전!', 2.0)
            e.fireTimer = 1.6
          } else if (mod === 3 && e.kind === 'boss' && this.furnace.phase === 'idle') {
            this.furnace = { phase: 'warn', timer: 1.4, hitCd: 0 }
            this.spawnContractingRing(e.x, e.y + 54, 0xf59e0b, 140, 620)
            this.setBanner('🔥 용광로 소각 빔! 좌우 회피 · [SPACE] 대시!', 1.8)
            e.fireTimer = 1.6
          } else if (mod === 3 && e.kind === 'boss8' && this.dive.phase === 'idle') {
            this.dive = { phase: 'warn', timer: 1.0, lockX: this.heroX, hitDone: false }
            this.setBanner('⚡ 포인터 창 수직 돌진! 측면 회피!', 1.5)
            e.fireTimer = 2.0
          } else if (mod === 0) {
            if (e.kind === 'boss') {
              const twist = nowSec * 1.45
              if (e.isRage) {
                for (let k = 0; k < 7; k++) {
                  const a1 = (Math.PI * 2 * k) / 7 + twist
                  const a2 = (Math.PI * 2 * k) / 7 - twist + Math.PI / 7
                  this.spawnBullet(e.x, e.y + 42, Math.cos(a1) * 210, Math.sin(a1) * 210, {
                    dmg: 14,
                    fromEnemy: true,
                    texture: 'shmup-shot-enemy',
                    tint: 0xffc857,
                    scale: 0.25,
                    radius: 7,
                  })
                  this.spawnBullet(e.x, e.y + 42, Math.cos(a2) * 255, Math.sin(a2) * 255, {
                    dmg: 14,
                    fromEnemy: true,
                    texture: 'proj-enemy-ember',
                    tint: 0xffffff,
                    scale: 0.26,
                    radius: 7,
                    spin: 5,
                  })
                }
              } else {
                for (let k = 0; k < 7; k++) {
                  const ang = (Math.PI * 2 * k) / 7 + twist
                  this.spawnBullet(e.x, e.y + 42, Math.cos(ang) * 225, Math.sin(ang) * 225, {
                    dmg: 14,
                    fromEnemy: true,
                    texture: 'shmup-shot-enemy',
                    tint: 0xffffff,
                    scale: 0.24,
                    radius: 7,
                  })
                }
                for (const ox of [-72, 72]) {
                  const ang = Math.atan2(this.heroY - (e.y + 44), this.heroX - (e.x + ox))
                  this.spawnBullet(e.x + ox, e.y + 44, Math.cos(ang) * 270, Math.sin(ang) * 270, {
                    dmg: 15,
                    fromEnemy: true,
                    texture: 'proj-enemy-ember',
                    tint: 0xffffff,
                    scale: 0.3,
                    radius: 8,
                    spin: 5,
                  })
                }
              }
            } else if (e.kind === 'boss11') {
              const twist = nowSec * 1.9
              const rings = e.isRage ? [1, -1] : [1]
              for (const dir of rings) {
                for (let k = 0; k < 6; k++) {
                  const ang = (Math.PI * 2 * k) / 6 + twist * dir
                  this.spawnBullet(e.x, e.y + 42, Math.cos(ang) * (dir > 0 ? 255 : 220), Math.sin(ang) * (dir > 0 ? 255 : 220), {
                    dmg: 14,
                    fromEnemy: true,
                    texture: dir > 0 ? 'shmup-shot-enemy' : 'proj-enemy-ember',
                    tint: dir > 0 ? 0xfacc15 : 0xfb7185,
                    scale: 0.26,
                    radius: 8,
                    spin: dir < 0 ? 5 : 0,
                  })
                }
              }
            } else {
              const arms = e.kind === 'boss9' ? (e.isRage ? 10 : 8) : e.isRage ? 13 : 9
              const twist = nowSec * (e.kind === 'boss9' ? 2.0 : 1.5)
              for (let k = 0; k < arms; k++) {
                const ang = (Math.PI * 2 * k) / arms + twist
                this.spawnBullet(e.x, e.y + 42, Math.cos(ang) * 260, Math.sin(ang) * 260, {
                  dmg: 14,
                  fromEnemy: true,
                  texture: 'shmup-shot-enemy',
                  tint: e.kind === 'boss8' ? 0x2dd4bf : 0xd8b4fe,
                  scale: e.isRage ? 0.26 : 0.24,
                  radius: 7,
                })
              }
            }
            e.fireTimer = e.kind === 'boss' ? (e.isRage ? 1.05 : 1.35) : e.kind === 'boss9' ? (e.isRage ? 0.95 : 1.2) : e.isRage ? 0.8 : 1.12
          } else if (mod === 1) {
            if (e.kind === 'boss') {
              for (const ox of [-78, 78]) {
                const bx = e.x + ox
                const by = e.y + 44
                const ang = Math.atan2(this.heroY - by, this.heroX - bx)
                for (const spd of [260, 315]) {
                  this.spawnBullet(bx, by, Math.cos(ang) * spd, Math.sin(ang) * spd, {
                    dmg: 14,
                    fromEnemy: true,
                    texture: 'proj-enemy-ember',
                    tint: 0xffffff,
                    scale: 0.28,
                    radius: 8,
                    spin: 5,
                  })
                }
              }
            } else if (e.kind === 'boss8') {
              const base = Math.atan2(this.heroY - (e.y + 46), this.heroX - e.x)
              for (let i = -2; i <= 2; i++) {
                const ang = base + i * 0.2
                this.spawnBullet(e.x, e.y + 46, Math.cos(ang) * 355, Math.sin(ang) * 355, {
                  dmg: 15,
                  fromEnemy: true,
                  texture: 'proj-lance-f8',
                  tint: 0xffffff,
                  scale: 0.3,
                  radius: 9,
                  rotateToVel: true,
                })
              }
            } else {
              const twist = nowSec * 1.4
              for (let k = 0; k < 6; k++) {
                const ang = (Math.PI * 2 * k) / 6 + twist
                this.spawnBullet(e.x, e.y + 44, Math.cos(ang) * 295, Math.sin(ang) * 295, {
                  dmg: 15,
                  fromEnemy: true,
                  texture: 'proj-enemy-ember',
                  tint: 0xd8b4fe,
                  scale: 0.29,
                  radius: 8,
                  spin: 5,
                })
              }
            }
            e.fireTimer = e.kind === 'boss' ? (e.isRage ? 1.3 : 1.55) : e.isRage ? 1.05 : 1.35
          } else {
            if (e.kind === 'boss') {
              const vents = [-58, 58]
              for (let vi = 0; vi < vents.length; vi++) {
                const vx = e.x + vents[vi]
                const vy = e.y + 48
                const base = Math.atan2(this.heroY - vy, this.heroX - vx) + (vi === 0 ? -0.06 : 0.06)
                for (let i = 0; i < 3; i++) {
                  const ang = base + (i - 1) * 0.2
                  const spd = 270 + (i % 2) * 45
                  this.spawnBullet(vx, vy, Math.cos(ang) * spd, Math.sin(ang) * spd, {
                    dmg: 15,
                    fromEnemy: true,
                    texture: 'proj-enemy-ember',
                    tint: 0xffffff,
                    scale: 0.3,
                    radius: 8,
                    spin: 5,
                  })
                }
              }
            } else {
              const base = Math.atan2(this.heroY - (e.y + 52), this.heroX - e.x)
              const n = e.kind === 'boss9' ? (e.isRage ? 5 : 4) : e.isRage ? 7 : 5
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
            }
            e.fireTimer = e.kind === 'boss' ? (e.isRage ? 1.15 : 1.45) : e.kind === 'boss9' ? (e.isRage ? 1.05 : 1.3) : e.isRage ? 0.92 : 1.25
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
        if (e.kind === 'wing' || e.kind === 'engine' || e.kind === 'karmaScale') {
          const ox = e.kind === 'karmaScale' ? 250 : e.kind === 'engine' ? 148 : 136
          const oy = e.kind === 'karmaScale' ? 155 : 18
          e.x = mainBoss.x + (e.wingSide ?? -1) * ox
          e.y = mainBoss.y + oy
          if (e.kind === 'karmaScale') {
            this.tetherGfx.lineStyle(8, 0xe63946, 0.3).lineBetween(mainBoss.x, mainBoss.y + 60, e.x, e.y)
            this.tetherGfx.lineStyle(2.5, 0xfde047, 0.9).lineBetween(mainBoss.x, mainBoss.y + 60, e.x, e.y)
          }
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
        e.fireTimer -= e.kind === 'engine' && this.boss10SlowTimer > 0 ? dt * 0.45 : dt
        if (e.fireTimer <= 0 && mainBoss.y >= mainBoss.targetY - 20) {
          e.fireTimer = e.kind === 'wing' ? (mainBoss.isRage ? 1.65 : 2.1) : e.kind === 'karmaScale' ? 1.35 : mainBoss.isRage ? 1.35 : 1.75
          const bSpd = e.kind === 'wing' ? 255 : 305
          const base = Math.atan2(this.heroY - (e.y + 30), this.heroX - e.x)
          for (const off of [-0.22, 0, 0.22]) {
            this.spawnBullet(e.x, e.y + 28, Math.cos(base + off) * bSpd, Math.sin(base + off) * bSpd, {
              dmg: 14,
              fromEnemy: true,
              texture: 'shmup-shot-enemy',
              tint: e.kind === 'anchor' ? 0x67e8f9 : e.kind === 'node' ? 0xf472b6 : e.kind === 'engine' ? 0xfde047 : 0xffffff,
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
      if (e.dead || !(e.kind === 'mid' || e.kind === 'cruiser' || e.kind === 'frigate' || e.kind === 'chronos' || e.kind === 'daemon' || e.kind === 'yeomraGuard' || e.kind === 'portal' || e.kind === 'engine' || this.isSubPart(e)) || e.hp >= e.maxHp) continue
      const isAmberPart = this.isSubPart(e) || e.kind === 'engine'
      const bw = isAmberPart ? 58 : 72
      const bh = 6
      const bx = e.x - bw / 2
      const by = e.y - e.radius - 12
      const pct = Math.max(0, e.hp / e.maxHp)
      this.hpBarGfx.fillStyle(0x05070c, 0.85).fillRect(bx - 1, by - 1, bw + 2, bh + 2)
      this.hpBarGfx.fillStyle(isAmberPart ? 0xf59e0b : 0xf43f5e, 0.95).fillRect(bx, by, bw * pct, bh)
    }

    this.enemies = this.enemies.filter((e) => !e.dead)
  }

  private getCurrentRoomNumber(): number {
    const base =
      this.currentFloor === 7
        ? 23
        : this.currentFloor === 8
          ? 25
          : this.currentFloor === 9
            ? 27
            : this.currentFloor === 10
              ? 29
              : this.currentFloor === 11
                ? 31
                : 33
    return this.bossActive ? base + 1 : base
  }

  private finishRun(cleared: boolean): void {
    if (this.runEnded) return
    this.runEnded = true
    const hiddenEnding = cleared && this.currentFloor === 12 && !this.usedFinisher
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
      title: hiddenEnding
        ? '신(新) 염라 · 사공사자 (PURE ROOT)'
        : cleared
          ? 'HTTP 200 OK — DEPLOYED (200 대천사)'
          : '삭제된 하늘에 추락함',
      comment: hiddenEnding
        ? '영혼의 힘에 기대지 않고 순수 실력으로 업경대를 완파하여 ROOT 권한과 옥좌를 계승했습니다.'
        : cleared
          ? '진·염라를 격파하고 soul.json을 배포했습니다! 404 부적을 뗀 200 대천사로서 염라대왕의 오른팔이 되었습니다.'
          : `${FLOOR_THEME[this.currentFloor].stageLabel}에서 추락했습니다. [F] 포메이션 · [SPACE] 대시 · [R] 폭탄을 활용해 보세요.`,
      topAxis: this.cfg.mainAxis,
      secondAxis: this.cfg.subAxis,
      isPurebloodConsistent: true,
      karmaHardMode: Boolean(this.cfg.karmaHardMode),
      hiddenEnding,
    } satisfies RunVerdict)
  }

  private emitHud(): void {
    const boss = this.enemies.find((e) => this.isMainBoss(e) && !e.dead)
    const midBoss = !boss ? this.enemies.find((e) => e.kind === 'tribunalMidboss' && !e.dead) : null
    const subsAlive = this.enemies.filter((e) => this.isSubPart(e) && !e.dead).length
    const t = FLOOR_THEME[this.currentFloor]
    const subLabel =
      this.currentFloor === 7
        ? '포대'
        : this.currentFloor === 8
          ? '앵커'
          : this.currentFloor === 9
            ? '실드 노드'
            : this.currentFloor === 10
              ? '모래시계 엔진'
              : this.currentFloor === 11
                ? '인증 노드'
                : '죄업의 저울'
    const shardDone = this.soulShards.filter((s) => s.collected).length
    const statusText = boss
      ? boss.kind === 'boss12' && this.formatJudge.active
        ? `⚠ FORMAT /FORCE 충전! soul.json (${shardDone}/3)`
        : this.rootOverrideTimer > 0
          ? `🔓 ROOT OVERRIDE! (1.6x 피해 · ${this.rootOverrideTimer.toFixed(1)}s)`
          : boss.kind === 'boss10' && this.boss10SlowTimer > 0
            ? `⏳ 시간 둔화! 보스·탄막 저속화 (${this.boss10SlowTimer.toFixed(1)}s)`
            : boss.groggyTimer > 0
              ? '⚡ 그로기! 폭딜 찬스 (135% 피해)'
              : subsAlive > 0
                ? `🛡 ${subLabel} ${subsAlive}기 가동 중 — 먼저 파괴!`
                : boss.isRage
                  ? '🔥 코어 과열! [F] FOCUS 집중 폭딜!'
                  : '🔓 코어 노출! 집중 폭딜!'
      : midBoss
        ? midBoss.isRage
          ? '🔥 과열! 삼룡포 · 쌍날개 사슬 빔 강화!'
          : '⚔ 심판의 문 수문장 — 격파 시 진·염라 강림!'
        : null
    this.bus.emit('hud', {
      act: 2,
      floor: this.currentFloor,
      bossRage: Boolean(boss?.isRage || midBoss?.isRage),
      roomCleared: this.bossDefeated,
      hp: Math.round(this.heroHp),
      maxHp: this.heroMaxHp,
      shield: this.bombs,
      room: this.getCurrentRoomNumber(),
      totalRooms: TOTAL_ROOMS,
      roomLabel: this.bossActive
        ? `${t.stageLabel} · ${this.currentFloor === 12 ? '최종 보스전' : '보스전'}`
        : midBoss
          ? `${t.stageLabel} · 중간보스`
          : `${t.stageLabel} · 공역 돌파 (${Math.min(this.currentFloor === 12 ? 3 : 4, Math.max(1, this.waveIndex))}/${this.currentFloor === 12 ? 3 : 4})`,
      enemiesLeft: this.enemies.filter((e) => !e.dead).length,
      bossName: boss ? (boss.isRage ? t.bossRageName : t.bossName) : midBoss ? (midBoss.isRage ? '업경 판관선 [OVERHEAT]' : '업경 판관선 · 0xFF 수문장') : null,
      bossBanner: this.bossBanner,
      bossHp: boss ? Math.round(boss.hp) : midBoss ? Math.round(midBoss.hp) : 0,
      bossMaxHp: boss ? boss.maxHp : midBoss ? midBoss.maxHp : 0,
      bossGroggySec: boss && boss.groggyTimer > 0 ? Number(boss.groggyTimer.toFixed(1)) : 0,
      bossInvulnerable: Boolean(boss && subsAlive > 0),
      finisherReady: this.finisherReady,
      bossStatus: statusText,
      soulCdPct: Math.max(0, Math.min(1, 1 - this.subCd / this.getEffectiveSubCdMax())),
      dashCdPct: Math.max(0, Math.min(1, 1 - this.dashCd / this.dashCdMax)),
      awakeningPct: this.hyperTimer > 0 ? Math.round((this.hyperTimer / this.getEffectiveHyperDur()) * 100) : Math.round(this.hyperGauge),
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
        echoName: this.powerLevel >= this.maxPowerLevel ? 'PWR MAX' : `PWR Lv.${this.powerLevel}/${this.maxPowerLevel}`,
        echoHex: '#F5C542',
        coreName: 'FORCE PUSH',
        coreLevel: this.wingmanCount,
        coreHex: '#38BDF8',
        parryCdPct: 1,
        parryReady: true,
        parryCount: 0,
        parryOverchargeSec: 0,
        overclockStacks: 0,
        anchorPlaced: false,
        patches: [
          {
            id: 'form',
            name: this.formation === 'focus' ? '[F] FOCUS 집중' : '[F] WIDE 확산',
            hex: this.formation === 'focus' ? '#FDE047' : '#38BDF8',
          },
          {
            id: 'hyper',
            name: this.hyperTimer > 0 ? `HYPER ${this.hyperTimer.toFixed(1)}s` : `GRAZE ${Math.round(this.hyperGauge)}%`,
            hex: this.hyperTimer > 0 ? '#FDE047' : '#38BDF8',
          },
          { id: 'wing', name: `영혼기 ${this.wingmanCount}/2`, hex: '#22D3EE' },
          { id: 'bomb', name: '[SPACE] 대시 · [R] 폭탄', hex: '#F43F5E' },
          ...(this.patchPickedCount > 0 ? [{ id: 'patch', name: `soul.json 패치 +${this.patchPickedCount}`, hex: '#4ADE80' }] : []),
        ],
      },
    })
  }

  update(time: number, delta: number): void {
    const dt = Math.min(0.05, delta / 1000)
    const nowSec = time / 1000

    const scrollMult =
      this.currentFloor === 7 && this.flush.phase === 'active'
        ? 2.6
        : this.currentFloor === 7 && this.flush.phase === 'warn'
          ? 1.55
          : this.currentFloor === 9 && this.rewind.phase === 'active'
            ? -2.2
            : this.currentFloor === 9 && this.rewind.phase === 'freeze'
              ? 0
              : this.currentFloor === 9 && this.rewind.phase === 'warn'
                ? 0.25
                : this.currentFloor === 10
                  ? -1.25
                  : 1
    this.bgTile.tilePositionY -= dt * (this.bossActive ? 150 : 215) * scrollMult
    this.mistTile.tilePositionY -= dt * 285 * scrollMult
    this.mistTile.tilePositionX += dt * 32
    this.cloudTile.tilePositionY -= dt * 490 * scrollMult
    this.cloudTile.tilePositionX -= dt * 44
    for (const c of this.skyClouds) {
      c.y += c.vy * dt * scrollMult
      c.x += Math.sin(nowSec * 0.45 + c.phase) * c.driftX * dt
      if (c.y > H + 260) {
        c.y = -260
        c.x = 120 + Math.random() * (W - 240)
      } else if (c.y < -260) {
        c.y = H + 260
        c.x = 120 + Math.random() * (W - 240)
      }
      c.obj.setPosition(c.x, c.y)
      c.obj.rotation += c.rotSpd * dt
    }
    for (const sl of this.speedLines) {
      sl.y += sl.vy * dt * (this.hyperTimer > 0 ? 1.45 : 1) * scrollMult
      if (sl.y > H + 60) {
        sl.y = -60
        sl.x = Math.random() * W
      } else if (sl.y < -60) {
        sl.y = H + 60
        sl.x = Math.random() * W
      }
      sl.obj.setPosition(sl.x, sl.y).setAlpha(this.hyperTimer > 0 || this.bossActive || Math.abs(scrollMult) > 1.5 ? 0.24 : 0.12)
    }
    for (const m of this.motes) {
      m.y += m.vy * dt * (this.currentFloor === 10 ? -1.25 : 1)
      if (m.y > H + 12) {
        m.y = -12
        m.x = Math.random() * W
      } else if (m.y < -12) {
        m.y = H + 12
        m.x = Math.random() * W
      }
      m.obj.setPosition(m.x + Math.sin(nowSec * 3 + m.phase) * 8, m.y)
    }

    if (this.assetsLoading || this.floorIntroPaused || this.guidePaused || this.awaitingPatchChoice || this.runEnded) return

    if (this.finisherActive) {
      this.finisherTimer -= dt
      this.laserGfx.clear()
      this.gimmickGfx.clear()
      const boss12 = this.enemies.find((o) => o.kind === 'boss12' && !o.dead)
      const tx = boss12 ? boss12.x : W / 2
      const ty = boss12 ? boss12.y + 40 : 180
      const pulse = 1 + Math.sin(nowSec * 52) * 0.16
      const distBeam = Math.hypot(tx - this.heroX, ty - (this.heroY - 24))
      const beamAng = Math.atan2(ty - (this.heroY - 24), tx - this.heroX)
      if (this.finisherSeal) {
        this.finisherSeal.setPosition(this.heroX, this.heroY).setRotation(nowSec * 4.5).setScale(0.62 * pulse)
      }
      if (this.finisherBeam) {
        this.finisherBeam
          .setPosition(this.heroX, this.heroY - 24)
          .setSize(195 * pulse, distBeam)
          .setRotation(beamAng + Math.PI / 2)
        this.finisherBeam.tilePositionY -= dt * 2400
      } else {
        this.laserGfx.lineStyle(140 * pulse, 0x10b981, 0.32).lineBetween(this.heroX, this.heroY - 24, tx, ty)
        this.laserGfx.lineStyle(84 * pulse, 0xfde047, 0.68).lineBetween(this.heroX, this.heroY - 24, tx, ty)
        this.laserGfx.lineStyle(36 * pulse, 0xffffff, 0.96).lineBetween(this.heroX, this.heroY - 24, tx, ty)
      }
      this.laserGfx.fillStyle(0x4ade80, 0.45).fillCircle(this.heroX, this.heroY - 24, 58 * pulse)
      this.laserGfx.fillStyle(0xffffff, 0.95).fillCircle(this.heroX, this.heroY - 24, 28 * pulse)
      this.laserGfx.fillStyle(0x4ade80, 0.42).fillCircle(tx, ty, 118 * pulse)
      this.laserGfx.fillStyle(0xfde047, 0.72).fillCircle(tx, ty, 76 * pulse)
      this.laserGfx.fillStyle(0xffffff, 0.98).fillCircle(tx, ty, 42 * pulse)
      if (Math.random() < 0.8) {
        this.spawnSparks(tx + (Math.random() - 0.5) * 140, ty + (Math.random() - 0.5) * 110, 3, Math.random() < 0.5 ? 0x4ade80 : 0xfde047, 460, 4.2)
      }
      if (Math.random() < 0.35) {
        this.spawnExplosion(tx + (Math.random() - 0.5) * 150, ty + (Math.random() - 0.5) * 120, 0.85)
      }
      if (this.finisherTimer <= 0) {
        this.finisherActive = false
        this.laserGfx.clear()
        this.destroyFinisherFx()
        this.spawnFlash(tx, ty, 0xffffff, 6.2, 620)
        this.spawnRing(tx, ty, 0x4ade80, 440, 620)
        this.spawnRing(tx, ty, 0xfde047, 340, 500)
        if (boss12 && !boss12.dead) {
          this.damageEnemy(boss12, boss12.hp + 9999, boss12.x, boss12.y)
        }
      }
      return
    }

    if (this.bossDefeated) {
      this.bossDefeatTimer -= dt
      if (Math.random() < 0.38) {
        const bx = W / 2 + (Math.random() - 0.5) * 320
        const by = 175 + (Math.random() - 0.5) * 180
        this.spawnExplosion(bx, by, 1.1 + Math.random() * 0.3)
        this.spawnFlash(bx, by, Math.random() < 0.5 ? 0xfde047 : 0xff4b2b, 2.2, 240)
      }
      if (this.bossDefeatTimer <= 0) {
        if (this.currentFloor < 12) {
          this.awaitingPatchChoice = true
          this.resetAllKeys()
          const shuffled = [...SHMUP_PATCH_POOL].sort(() => Math.random() - 0.5)
          const choices = shuffled.slice(0, 3)
          this.bus.emit('act2Choices', {
            title: `${this.currentFloor}층 격파 — soul.json 패치 선택`,
            subtitle: '강화 1종을 선택하고 다음 층으로 상승합니다. (숫자 1·2·3 또는 클릭)',
            choices,
          })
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
    const overdriveBoost = this.currentFloor === 12 && this.boss12Phase === 3 ? 1.5 : 1
    this.subCd = Math.max(0, this.subCd - dt * overdriveBoost)
    this.formationCd = Math.max(0, this.formationCd - dt)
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
    if (ix === 0 && iy === 0 && (virtualInput.moveX !== 0 || virtualInput.moveY !== 0)) {
      ix = virtualInput.moveX
      iy = virtualInput.moveY
    } else if (ix !== 0 && iy !== 0) {
      ix *= Math.SQRT1_2
      iy *= Math.SQRT1_2
    }
    const focus = this.keys.shift.isDown || virtualInput.focus

    if (Phaser.Input.Keyboard.JustDown(this.keys.space) || consumeVirtualPress('spacePressed')) this.triggerDash(ix, iy)
    if (Phaser.Input.Keyboard.JustDown(this.keys.r) || consumeVirtualPress('rPressed')) this.triggerBomb()
    if (Phaser.Input.Keyboard.JustDown(this.keys.f) || consumeVirtualPress('fPressed')) this.toggleFormation()
    if (Phaser.Input.Keyboard.JustDown(this.keys.e) || consumeVirtualPress('ePressed')) this.triggerSubBurst()
    if (this.finisherReady && !this.finisherActive && (Phaser.Input.Keyboard.JustDown(this.keys.t) || consumeVirtualPress('tPressed'))) {
      this.finisherReady = false
      this.finisherActive = true
      this.usedFinisher = true
      this.finisherTimer = 1.25
      this.iFrame = 99
      this.judgeBeams.phase = 'idle'
      this.karmaBolts = []
      this.formatJudge.active = false
      this.finisherPrompt?.destroy()
      this.finisherPrompt = undefined
      if (this.textures.exists('shmup-fx-finisher-seal')) {
        this.finisherSeal = this.add
          .image(this.heroX, this.heroY, 'shmup-fx-finisher-seal')
          .setDepth(26)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(0.62)
          .setAlpha(0.92)
      }
      if (this.textures.exists('shmup-fx-finisher-beam')) {
        this.finisherBeam = this.add
          .tileSprite(this.heroX, this.heroY - 24, 195, 400, 'shmup-fx-finisher-beam')
          .setOrigin(0.5, 1)
          .setDepth(27)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setAlpha(0.95)
      }
      this.clearEnemyBulletsWithFlash()
      playSound('gong')
      playSound('clear')
      this.cameras.main.shake(900, 0.008)
      this.tweens.add({ targets: this.cameras.main, zoom: 1.02, duration: 220, ease: 'Sine.easeOut' })
      this.setBanner('✨ 1층부터 함께한 영혼의 빛이 진·염라를 꿰뚫는다! ✨', 2.4)
      this.spawnToast(this.heroX, this.heroY - 58, '⚡ 영혼의 빛 — HTTP 200 OK!', '#4ade80')
      return
    }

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
    this.heroHistoryTimer += dt
    if (this.heroHistoryTimer >= 0.05) {
      this.heroHistoryTimer = 0
      this.heroHistory.push({ x: this.heroX, y: this.heroY })
      if (this.heroHistory.length > 40) this.heroHistory.shift()
    }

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

    const isFocus = this.formation === 'focus'
    const offsets = isFocus ? [-24, 24] : focus ? [-36, 36] : [-68, 68]
    this.wingmen.forEach((wm, idx) => {
      if (idx >= this.wingmanCount) return
      const tx = this.heroX + offsets[idx]
      const ty = this.heroY + (isFocus ? -26 : 10) + Math.sin(nowSec * 5 + idx * Math.PI) * 3
      wm.x += (tx - wm.x) * Math.min(1, dt * 14)
      wm.y += (ty - wm.y) * Math.min(1, dt * 14)
      if (isFocus) wm.setTint(0xfde047)
      else wm.clearTint()
    })

    if ((this.autoFire || this.keys.q.isDown) && this.fireCd <= 0) this.firePlayerGuns()
    if (this.wingmanCount > 0 && this.wingFireCd <= 0 && this.enemies.length > 0) {
      this.wingFireCd = (isFocus ? 0.36 : 0.48) / (1 + this.patchRateBonus)
      const wingDmgMult = 1 + this.patchDmgBonus
      for (let idx = 0; idx < this.wingmanCount; idx++) {
        const wm = this.wingmen[idx]
        if (isFocus) {
          this.spawnBullet(wm.x, wm.y - 16, 0, -1080, {
            dmg: Math.round(22 * wingDmgMult),
            fromEnemy: false,
            texture: 'shmup-shot-main',
            tint: 0xfde047,
            scale: 0.36,
            radius: 10,
            pierce: 1,
            rotateToVel: true,
          })
        } else {
          const tgt = this.findNearestTarget(wm.x, wm.y)
          const ang = tgt ? Math.atan2(tgt.y - wm.y, tgt.x - wm.x) : -Math.PI / 2
          this.spawnBullet(wm.x, wm.y - 10, Math.cos(ang) * 780, Math.sin(ang) * 780, {
            dmg: Math.round(14 * wingDmgMult),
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
    }

    if (this.boss10SlowTimer > 0) this.boss10SlowTimer = Math.max(0, this.boss10SlowTimer - dt)
    if (this.rootOverrideTimer > 0) this.rootOverrideTimer = Math.max(0, this.rootOverrideTimer - dt)
    this.updateStageWaves(dt)
    this.updateEnemies(dt, nowSec)

    for (let i = 0; i < this.bullets.length; i++) {
      const b = this.bullets[i]
      if (!b || b.dead) continue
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
      if (this.currentFloor === 7 && this.flush.phase === 'active' && b.fromEnemy) {
        b.vy += 95 * dt
      }
      const slowMult = this.currentFloor === 10 && this.boss10SlowTimer > 0 && b.fromEnemy ? 0.45 : 1
      if (b.accel && b.fromEnemy) {
        const sp = Math.hypot(b.vx, b.vy) || 1
        const nextSp = Math.min(460, sp + b.accel * dt * slowMult)
        b.vx = (b.vx / sp) * nextSp
        b.vy = (b.vy / sp) * nextSp
      }
      if (!(this.currentFloor === 9 && this.rewind.phase === 'freeze' && b.fromEnemy)) {
        b.x += b.vx * dt * slowMult
        b.y += b.vy * dt * slowMult
      }
      if (this.currentFloor === 9 && this.rewind.phase === 'active' && b.fromEnemy && Math.random() < 0.08 && this.sparks.length < 120) {
        const obj = this.add.circle(b.x, b.y, 1.8, Math.random() < 0.5 ? 0xe879f9 : 0xfde047, 0.58).setDepth(24)
        this.sparks.push({ obj, vx: 0, vy: 20, life: 0.22, maxLife: 0.22 })
      }
      b.sprite.setPosition(b.x, b.y)
      if (b.rotateToVel) b.sprite.setRotation(Math.atan2(b.vy, b.vx) + (b.rotOffset ?? 0))
      else if (b.spin) b.sprite.rotation += b.spin * dt
      b.glow?.setPosition(b.x, b.y)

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
              const baseGain = this.currentFloor === 12 && this.boss12Phase === 3 ? 8 : 5
              this.hyperGauge = Math.min(100, this.hyperGauge + baseGain * (1 + this.patchHyperGainBonus))
              if (this.hyperGauge >= 100) {
                this.hyperGauge = 0
                const hDur = this.getEffectiveHyperDur()
                this.hyperTimer = hDur
                playSound('clear')
                this.cameras.main.shake(150, 0.008)
                this.spawnRing(this.heroX, this.heroY, 0xfde047, 200, 340)
                this.spawnToast(this.heroX, this.heroY - 48, `⚡ HYPER OVERDRIVE! (${hDur.toFixed(0)}s)`, '#fde047')
                for (const ob of this.bullets) {
                  if (!ob.dead && ob.fromEnemy && Math.hypot(ob.x - this.heroX, ob.y - this.heroY) <= 190) {
                    ob.dead = true
                    this.spawnFlash(ob.x, ob.y, 0xfde047, 0.45, 120)
                    ob.sprite.destroy()
                    ob.glow?.destroy()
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
              this.damageEnemy(e, b.dmg, b.x, b.y)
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
      if (remove && !b.dead) {
        b.dead = true
        b.sprite.destroy()
        b.glow?.destroy()
      }
    }
    this.bullets = this.bullets.filter((b) => !b.dead)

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
          if (this.powerLevel < this.maxPowerLevel) {
            this.powerLevel += 1
            const msg =
              this.powerLevel >= this.maxPowerLevel
                ? '⚡ 파워 MAX! (Lv.12)'
                : this.powerLevel === 3
                  ? '파워 UP! Lv.3 (3발 해금)'
                  : this.powerLevel === 6
                    ? '파워 UP! Lv.6 (5발 해금)'
                    : this.powerLevel === 10
                      ? '파워 UP! Lv.10 (관통 해금)'
                      : `파워 UP! Lv.${this.powerLevel}/${this.maxPowerLevel}`
            this.spawnToast(this.heroX, this.heroY - 42, msg, '#f5c542')
          } else {
            this.subCd = Math.max(0, this.subCd - 1.2)
            const res = this.addHyperGaugeOrExtend(15, 0.7)
            if (res === 'extended') {
              this.spawnToast(this.heroX, this.heroY - 42, '⚡ 오버차지! HYPER +0.7s · E쿨 -1.2s', '#fde047')
            } else if (res === 'charged') {
              this.spawnToast(this.heroX, this.heroY - 42, '⚡ 오버차지! HYPER +15% · E쿨 -1.2s', '#fde047')
            }
          }
        } else if (d.kind === 'B') {
          if (this.bombs < this.maxBombs) {
            this.bombs += 1
            this.spawnToast(this.heroX, this.heroY - 42, `폭탄 +1 (${this.bombs}/${this.maxBombs})`, '#f43f5e')
          } else {
            this.spawnRing(this.heroX, this.heroY, 0xf43f5e, 260, 340)
            this.spawnFlash(this.heroX, this.heroY, 0xfde047, 2.2, 240)
            this.cameras.main.shake(120, 0.006)
            for (const ob of this.bullets) {
              if (!ob.dead && ob.fromEnemy && Math.hypot(ob.x - this.heroX, ob.y - this.heroY) <= 260) {
                ob.dead = true
                this.spawnFlash(ob.x, ob.y, 0xf43f5e, 0.45, 110)
                ob.sprite.destroy()
                ob.glow?.destroy()
              }
            }
            const res = this.addHyperGaugeOrExtend(30, 1.2)
            if (res === 'extended') {
              this.spawnToast(this.heroX, this.heroY - 42, '💥 폭탄 MAX → 탄막 소거 · HYPER +1.2s!', '#f43f5e')
            } else if (res === 'charged') {
              this.spawnToast(this.heroX, this.heroY - 42, '💥 폭탄 MAX → 탄막 소거 · HYPER +30%!', '#f43f5e')
            }
          }
        } else if (d.kind === 'S') {
          this.wingmanCount = Math.min(2, this.wingmanCount + 1)
          this.updateWingmanVisibility()
          this.spawnToast(this.heroX, this.heroY - 42, `영혼기 합류! (${this.wingmanCount}/2)`, '#22d3ee')
        } else {
          this.heroHp = Math.min(this.heroMaxHp, this.heroHp + 12)
          this.spawnToast(this.heroX, this.heroY - 42, 'HP +12 회복!', '#4ade80')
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
