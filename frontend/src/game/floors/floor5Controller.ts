import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, ProjEntity } from '../arenaTypes.ts'
import { segmentsIntersect } from '../combat/combatGeometry.ts'
import { isBlockedByPillar } from '../bossMechanics.ts'
import { ENEMY_ROLES, stepEchoAI, stepJailerAI, stepShadowAI } from '../enemyBehavior.ts'
import { ARENA } from '../floor1Layout.ts'
import {
  CORRIDOR_WALLS,
  DIAMOND_BOUNDS,
  FLOOR5_CENTER,
  FLOOR5_ROOMS,
  PANOPTICON_TOWER,
  STEALTH_MAZE_WALLS,
  clampToFloor5Bounds,
  isPointIlluminated,
  type Floor5Shape,
  type IronGateSpec,
  type WallLanternSpec,
} from '../floor5Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'

interface WallLanternEntity {
  id: string
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  radius: number
  lit: boolean
}

interface IronGateEntity {
  spec: IronGateSpec
  sprite: Phaser.GameObjects.Image
  warnGlow: Phaser.GameObjects.Image
  state: 'open' | 'warning' | 'closed'
  timer: number
  hitThisClose: boolean
}

interface CompressionState {
  phase: 'idle' | 'warning' | 'active' | 'retracting'
  timer: number
  factor: number
  barSprites: Phaser.GameObjects.Image[]
  barGlows: Phaser.GameObjects.Image[]
}

const HERO_BASE_LANTERN = 260
const HERO_BOOST_LANTERN = 315
const HERO_DIM_LANTERN = 195
const HERO_BLACKOUT_LANTERN = 170

// Standalone reusable Floor 5 Boss patterns (kept importable for future 염라대왕 pattern reuse)
export function castBossF5KeyBarrage(e: EnemyEntity, dx: number, dy: number, host: ArenaHost): void {
  const baseAng = Math.atan2(dy, dx)
  const isRage = Boolean(e.isRage)
  const halfCount = isRage ? 4 : 3
  const stepAng = isRage ? 0.15 : 0.17
  const speed = isRage ? 425 : 365
  const fireWave = (offsetAng: number, waveSpd: number, includeWaves: boolean) => {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    playSound('throw')
    host.spawnLightFlash(e.x, e.y - 52, isRage ? 0xff4d5a : 0xffac1c, 1.9, 200)
    for (let k = -halfCount; k <= halfCount; k++) {
      const ang = baseAng + offsetAng + k * stepAng
      const useWave = includeWaves && (k === 0 || Math.abs(k) === 2)
      if (useWave && host.spawnSpecialEnemyProj) {
        host.spawnSpecialEnemyProj(e.x, e.y - 52, Math.cos(ang) * waveSpd, Math.sin(ang) * waveSpd, {
          texture: 'proj-sys-wave',
          dmg: isRage ? 20 : 17,
          scale: 0.46,
          radius: 22,
          life: 3.0,
        })
      } else {
        host.spawnEnemyOrb(e.x, e.y - 52, Math.cos(ang) * waveSpd, Math.sin(ang) * waveSpd, isRage ? 20 : 17, 0.85)
      }
    }
    host.spawnRing(e.x, e.y - 52, isRage ? 0xff4d5a : 0xffac1c, 122)
  }
  host.scene.time.delayedCall(260, () => fireWave(0, speed, true))
  host.scene.time.delayedCall(600, () => fireWave(stepAng * 0.5, speed * 0.94, isRage))
}

export function castBossF5MaceSlam(
  e: EnemyEntity,
  dx: number,
  dy: number,
  onHeroDimmed: () => void,
  host: ArenaHost
): void {
  const baseAng = Math.atan2(dy, dx)
  const isRage = Boolean(e.isRage)
  const range = isRage ? 285 : 245
  const spread = 0.65
  const warnColor = isRage ? 0xff2a3c : 0xf59e0b
  playSound('moktak')
  host.spawnLightFlash(e.x, e.y - 54, warnColor, 2.4, 340)
  host.spawnRing(e.x, e.y - 36, warnColor, range * 0.52)

  // Persistent above-fog windup arc + filling inner radius bar (depth 43 > fogRT 42)
  const windupGfx = host.scene.add.graphics().setDepth(43)
  const ox = e.x
  const oy = e.y - 16
  const windupStart = host.nowMs
  const windupDur = 700
  const windupEvent = host.scene.time.addEvent({
    delay: 16,
    repeat: Math.ceil(windupDur / 16) + 2,
    callback: () => {
      if (!windupGfx.active || host.runEnded || e.hp <= 0 || !e.sprite.active) {
        windupGfx.destroy()
        windupEvent.remove(false)
        return
      }
      const prog = Math.min(1, (host.nowMs - windupStart) / windupDur)
      windupGfx.clear()
      windupGfx.fillStyle(warnColor, 0.14 + prog * 0.2)
      windupGfx.beginPath()
      windupGfx.moveTo(ox, oy)
      windupGfx.arc(ox, oy, range, baseAng - spread, baseAng + spread, false)
      windupGfx.closePath()
      windupGfx.fillPath()
      // Growing inner wedge shows exact slam timing!
      const fillR = Math.max(12, range * prog)
      windupGfx.fillStyle(isRage ? 0xff4d5a : 0xfde047, 0.28 + prog * 0.28)
      windupGfx.beginPath()
      windupGfx.moveTo(ox, oy)
      windupGfx.arc(ox, oy, fillR, baseAng - spread, baseAng + spread, false)
      windupGfx.closePath()
      windupGfx.fillPath()
      windupGfx.lineStyle(4, isRage ? 0xff6b74 : 0xfde047, 0.85)
      windupGfx.beginPath()
      windupGfx.arc(ox, oy, range, baseAng - spread, baseAng + spread, false)
      windupGfx.strokePath()
      windupGfx.lineBetween(ox, oy, ox + Math.cos(baseAng - spread) * range, oy + Math.sin(baseAng - spread) * range)
      windupGfx.lineBetween(ox, oy, ox + Math.cos(baseAng + spread) * range, oy + Math.sin(baseAng + spread) * range)
      if (prog >= 1) {
        windupGfx.destroy()
        windupEvent.remove(false)
      }
    },
  })

  // Anticipation squash & lift tween
  if (e.sprite.active) {
    const baseS = e.baseScale ?? 0.72
    host.scene.tweens.add({
      targets: e.sprite,
      scaleX: baseS * 0.9,
      scaleY: baseS * 1.16,
      duration: 300,
      yoyo: true,
      ease: 'Quad.easeOut',
      onComplete: () => {
        if (e.sprite.active) e.sprite.setScale(baseS)
      },
    })
  }

  host.scene.time.delayedCall(windupDur, () => {
    windupEvent.remove(false)
    if (windupGfx.active) windupGfx.destroy()
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    playSound('gong')
    host.triggerHitstop(0.05)
    host.shakeCamera(260, 0.015)
    host.spawnLightFlash(e.x, e.y - 20, warnColor, 3.8, 360)
    host.spawnRing(e.x, e.y - 16, warnColor, range)
    host.spawnRing(e.x, e.y - 16, 0xfde047, range * 0.68)

    // Heavy above-fog mace slam shockwave arc + ground cracks (depth 43)
    const slamGfx = host.scene.add.graphics().setDepth(43).setBlendMode(Phaser.BlendModes.ADD)
    const sx = e.x
    const sy = e.y - 16
    slamGfx.fillStyle(warnColor, 0.55)
    slamGfx.beginPath()
    slamGfx.moveTo(sx, sy)
    slamGfx.arc(sx, sy, range, baseAng - spread, baseAng + spread, false)
    slamGfx.closePath()
    slamGfx.fillPath()
    slamGfx.lineStyle(10, 0xffffff, 0.92)
    slamGfx.beginPath()
    slamGfx.arc(sx, sy, range * 0.92, baseAng - spread, baseAng + spread, false)
    slamGfx.strokePath()
    slamGfx.lineStyle(4, 0xfde047, 0.95)
    for (const off of [-spread * 0.72, -spread * 0.25, 0, spread * 0.25, spread * 0.72]) {
      const a = baseAng + off
      slamGfx.lineBetween(sx, sy, sx + Math.cos(a) * range, sy + Math.sin(a) * range)
    }
    host.scene.tweens.add({
      targets: slamGfx,
      alpha: 0,
      duration: 380,
      ease: 'Cubic.easeOut',
      onComplete: () => slamGfx.destroy(),
    })

    const hdx = host.heroX - e.x
    const hdy = host.heroY - e.y
    const hDist = Math.hypot(hdx, hdy)
    if (hDist <= range && host.dashTimer <= 0) {
      const angDiff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(hdy, hdx) - baseAng))
      if (angDiff <= spread) {
        host.damageHero(isRage ? 30 : 26)
        onHeroDimmed()
      }
    }
    const sparks = isRage ? 11 : 9
    const mid = Math.floor(sparks / 2)
    for (let k = 0; k < sparks; k++) {
      const ang = baseAng + ((k / (sparks - 1)) - 0.5) * spread * 2.4
      const isWave = k === mid || k === mid - 2 || k === mid + 2
      if (isWave && host.spawnSpecialEnemyProj) {
        const waveSpd = isRage ? 360 : 320
        host.spawnSpecialEnemyProj(e.x, e.y - 24, Math.cos(ang) * waveSpd, Math.sin(ang) * waveSpd, {
          texture: 'proj-sys-wave',
          dmg: 15,
          scale: 0.44,
          radius: 20,
          life: 2.4,
        })
      } else {
        host.spawnEnemyOrb(e.x, e.y - 24, Math.cos(ang) * (isRage ? 360 : 305), Math.sin(ang) * (isRage ? 360 : 305), 14, 0.8)
      }
    }
  })
}

export function castBossF5SummonShadows(e: EnemyEntity, host: ArenaHost): void {
  const isRage = Boolean(e.isRage)
  playSound('gong')
  host.shakeCamera(160, 0.008)
  host.spawnLightFlash(e.x, e.y - 36, isRage ? 0xff4d5a : 0xffac1c, 2.4, 280)
  host.spawnRing(e.x, e.y - 30, 0xffac1c, 210)
  const waveCount = isRage ? 10 : 8
  for (let i = 0; i < waveCount; i++) {
    const ang = (Math.PI * 2 * i) / waveCount
    host.spawnEnemyOrb(e.x, e.y - 30, Math.cos(ang) * 250, Math.sin(ang) * 250, 14, 0.82)
  }
  const activeShadows = host.enemies.filter((o) => o.kind === 'shadow' && o.hp > 0).length
  if (activeShadows < 4) {
    const count = Math.min(2, 4 - activeShadows)
    for (let i = 0; i < count; i++) {
      const ox = i === 0 ? -240 : 240
      host.spawnPortalEnemy('shadow', Phaser.Math.Clamp(e.x + ox, 520, 1528), Phaser.Math.Clamp(e.y + 45, 430, 780), false)
    }
  }
  if (isRage) {
    const activeEchos = host.enemies.filter((o) => o.kind === 'echo' && o.hp > 0).length
    if (activeEchos < 2) {
      host.spawnPortalEnemy('echo', FLOOR5_CENTER.x, 420, false)
    }
  }
}

export function castBossF5IsolateSoul(
  cageSpots: readonly { readonly x: number; readonly y: number }[],
  triggerCage: (x: number, y: number, host: ArenaHost) => void,
  host: ArenaHost
): void {
  if (cageSpots.length === 0) return
  if (host.enemies.some((o) => o.kind === 'cage' && o.hp > 0)) return
  const picked = cageSpots[Math.floor(Math.random() * cageSpots.length)]
  triggerCage(picked.x, picked.y, host)
}

export function castBossF5CompressWalls(triggerCompression: (host: ArenaHost) => void, host: ArenaHost): void {
  triggerCompression(host)
}

export function castBossF5Blackout(triggerBlackout: (host: ArenaHost) => void, host: ArenaHost): void {
  triggerBlackout(host)
}

export class Floor5Controller implements FloorController {
  readonly floor = 5
  readonly ownedEnemyKinds = ['shadow', 'jailer', 'echo', 'cage', 'midboss-f5', 'boss-f5'] as const
  readonly theme = {
    fogFill: 0x030408,
    fogAlpha: 0.9,
    groundMistTint: 0x1e2433,
    mistTint: 0x3b4459,
    entryRingTint: 0xffac1c,
  } as const

  private currentShape: Floor5Shape = 'corridor'
  private wallLanterns: WallLanternEntity[] = []
  private ironGates: IronGateEntity[] = []
  private cageSpots: readonly { readonly x: number; readonly y: number }[] = []
  private room14CageTriggered = false
  private roomElapsed = 0
  private pendingCage: {
    x: number
    y: number
    timer: number
    maxTimer: number
    ring: Phaser.GameObjects.Image | null
    glow: Phaser.GameObjects.Image | null
  } | null = null
  private soulIsolated = false
  private firstCageShown = false
  private firstCompressionShown = false
  private compressionTriggered = false
  private cageStage66Triggered = false
  private clearBlockToastCd = 0
  private corridorAllLit = false
  private stealthGoalReached = false
  private stealthAlarmCd = 0
  private stealthGuards = new Map<
    number,
    {
      pts: { x: number; y: number }[]
      idx: number
      speed: number
      angle: number
      pause: number
      hitCd: number
    }
  >()
  private stealthGoalRing?: Phaser.GameObjects.Image
  private stealthGoalLabel?: Phaser.GameObjects.Text
  private stealthSeals: { x: number; y: number; unlocked: boolean; hold: number; sprite: Phaser.GameObjects.Image; ring: Phaser.GameObjects.Image; label: Phaser.GameObjects.Text }[] = []
  private safeZoneGlow?: Phaser.GameObjects.Image
  private cageRing?: Phaser.GameObjects.Image
  private rageAura?: Phaser.GameObjects.Image
  private lanternBoostTimer = 0
  private lanternDimTimer = 0
  private blackoutTimer = 0
  private activeLights: { x: number; y: number; radius: number }[] = []
  private searchlightAngle = 0
  private searchlightExposure = 0
  private searchlightAlarmCd = 0
  private crushHitCd = 0
  private counterCooldown = 7.5
  private bossCastFreezeTimer = 0
  private bossAttackCount = 0
  private bossGimmickCd = 16.0
  private bossDash: { active: boolean; vx: number; vy: number; timer: number; orbTick: number } = {
    active: false,
    vx: 0,
    vy: 0,
    timer: 0,
    orbTick: 0,
  }
  private bossTelegraphs: (
    | { kind: 'line'; x1: number; y1: number; x2: number; y2: number; color: number; width: number; timer: number }
    | { kind: 'arc'; x: number; y: number; r: number; a0: number; a1: number; color: number; timer: number }
  )[] = []
  private overlayGfx?: Phaser.GameObjects.Graphics
  private overlayDrawn = false
  private compression: CompressionState = { phase: 'idle', timer: 0, factor: 0, barSprites: [], barGlows: [] }
  private compressionLocks: {
    x: number
    y: number
    taps: number
    idleSinceTap: number
    broken: boolean
    sprite: Phaser.GameObjects.Image
    ring: Phaser.GameObjects.Image
    label: Phaser.GameObjects.Text
    barBg: Phaser.GameObjects.Rectangle
    barFill: Phaser.GameObjects.Rectangle
    baseScale: number
  }[] = []
  private prevFHeld = false

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-shadow-f5', '/game/sprites/mob-shadow-f5.webp')
    scene.load.image('mob-jailer-f5', '/game/sprites/mob-jailer-f5.webp')
    scene.load.image('mob-echo-f5', '/game/sprites/mob-echo-f5.webp')
    scene.load.image('midboss-f5', '/game/sprites/midboss-f5.webp')
    scene.load.image('boss-f5', '/game/sprites/boss-f5.webp')
    scene.load.image('boss-f5-rage', '/game/sprites/boss-f5-rage.webp')
    scene.load.image('pillar-f5', '/game/props/pillar-f5.webp')
    scene.load.image('gate-f5', '/game/props/gate-f5.webp')
    scene.load.image('lantern-f5', '/game/props/lantern-f5.webp')
    scene.load.image('cage-f5', '/game/props/cage-f5.webp')
    scene.load.image('seal-lock-f5', '/game/props/seal-lock-f5.webp')
  }

  init(host: ArenaHost): void {
    // Depth 43 sits above fogRT (42) so telegraphs & gate warnings stay 100% honest in darkness
    this.overlayGfx = host.scene.add.graphics().setDepth(43)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR5_ROOMS[roomIndexInFloor] ?? FLOOR5_ROOMS[0]
    this.currentShape = layout.shape
    this.cageSpots = layout.cageSpots
    this.room14CageTriggered = false
    this.roomElapsed = 0
    this.pendingCage = null
    this.soulIsolated = false
    this.firstCageShown = false
    this.firstCompressionShown = false
    this.compressionTriggered = false
    this.cageStage66Triggered = false
    this.clearBlockToastCd = 0
    this.corridorAllLit = false
    this.stealthGoalReached = false
    this.stealthAlarmCd = 0
    this.stealthGuards.clear()
    this.destroyStealthObjects()
    this.safeZoneGlow?.destroy()
    this.safeZoneGlow = undefined
    this.lanternBoostTimer = 0
    this.lanternDimTimer = 0
    this.blackoutTimer = 0
    this.bossCastFreezeTimer = 0
    this.bossAttackCount = 0
    this.bossGimmickCd = 16.0
    this.bossDash = { active: false, vx: 0, vy: 0, timer: 0, orbTick: 0 }
    this.bossTelegraphs = []
    this.compression = { phase: 'idle', timer: 0, factor: 0, barSprites: [], barGlows: [] }

    for (const p of layout.pillars) {
      host.spawnPillar(p.x, p.y, 'pillar-f5', true, false, false)
    }
    for (const z of layout.slowZones) {
      host.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    for (const wl of layout.wallLanterns) {
      this.spawnWallLantern(wl, host)
    }
    for (const ig of layout.ironGates) {
      this.spawnIronGate(ig, host)
    }

    if (roomIndexInFloor === 2) {
      // Room 19: Dedicated stone prison maze! 3 mini-wardens patrol lanes, walls block light, touch = reset to stairs!
      host.setHeroPos(1024, 915)
      this.stealthGoalRing = host.scene.add
        .image(1024, 345, 'fx-ring-brush')
        .setDepth(14)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff4d5a)
        .setScale(0.76, 0.52)
        .setAlpha(0.78)
      this.stealthGoalLabel = host.scene.add
        .text(1024, 298, '🔒 봉인 0/2 해제 필요', {
          fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
          fontSize: '14px',
          fontStyle: 'bold',
          color: '#fca5a5',
          stroke: '#05080d',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(44)

      for (const [sx, sy] of [[255, 585], [1793, 585]] as const) {
        const ring = host.scene.add
          .image(sx, sy, 'fx-ring-brush')
          .setDepth(13)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0x22d3ee)
          .setScale(0.62, 0.44)
          .setAlpha(0.88)
        const sprite = host.scene.add
          .image(sx, sy + 18, 'seal-lock-f5')
          .setOrigin(0.5, 0.85)
          .setScale(0.42)
          .setDepth(20 + sy * 0.01)
        const label = host.scene.add
          .text(sx, sy - 92, '🔒 열쇠 봉인', {
            fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
            fontSize: '12px',
            fontStyle: 'bold',
            color: '#67e8f9',
            stroke: '#05080d',
            strokeThickness: 3,
          })
          .setOrigin(0.5)
          .setDepth(44)
        this.stealthSeals.push({ x: sx, y: sy, unlocked: false, hold: 0, sprite, ring, label })
      }
      host.setBossBanner('감옥 미로! 봉인 2개 가까이서 [F] 꾹 해제 후 탈출! (발각 시 초기화)', 3.2)
      playSound('gong')
    } else if (roomIndexInFloor === 3) {
      this.counterCooldown = 7.5
      const barCoords = [
        [635, 495], [1024, 345], [1413, 495], [1545, 615],
        [1413, 735], [1024, 885], [635, 735], [503, 615],
      ]
      for (const [bx, by] of barCoords) {
        const glow = host.scene.add
          .image(bx, by - 12, 'fx-glow')
          .setDepth(43)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff2a3c)
          .setScale(1.15)
          .setAlpha(0)
        const sp = host.scene.add
          .image(bx, by, 'gate-f5')
          .setOrigin(0.5, 0.85)
          .setScale(0.46)
          .setAlpha(0)
          .setDepth(20 + by * 0.01)
        this.compression.barSprites.push(sp)
        this.compression.barGlows.push(glow)
      }
      host.setBossBanner("고독판관 '독방지기 무명' — \"아무도 안 보는 곳에서 누가 널 기억하겠느냐.\"", 2.2)
      playSound('gong')
    } else if (roomIndexInFloor === 0) {
      host.setBossBanner('5-1 · 4개 독방 등불을 모두 밝혀라!', 2.4)
      playSound('gong')
    }
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    this.roomElapsed += dt
    this.clearBlockToastCd = Math.max(0, this.clearBlockToastCd - dt)
    this.lanternBoostTimer = Math.max(0, this.lanternBoostTimer - dt)
    this.lanternDimTimer = Math.max(0, this.lanternDimTimer - dt)
    this.blackoutTimer = Math.max(0, this.blackoutTimer - dt)
    this.bossCastFreezeTimer = Math.max(0, this.bossCastFreezeTimer - dt)

    if (this.overlayDrawn) {
      this.overlayGfx?.clear()
      this.overlayDrawn = false
    }

    // Persistent above-fog telegraphs for Floor 5 boss attacks (depth 43 > fogRT 42)
    if (this.bossTelegraphs.length > 0 && this.overlayGfx) {
      for (let i = this.bossTelegraphs.length - 1; i >= 0; i--) {
        const tg = this.bossTelegraphs[i]
        tg.timer -= dt
        if (tg.timer <= 0) {
          this.bossTelegraphs.splice(i, 1)
          continue
        }
        const alpha = Math.min(0.85, 0.25 + tg.timer * 1.1)
        if (tg.kind === 'line') {
          this.overlayGfx.lineStyle(tg.width, tg.color, alpha)
          this.overlayGfx.lineBetween(tg.x1, tg.y1, tg.x2, tg.y2)
        } else {
          this.overlayGfx.fillStyle(tg.color, alpha * 0.24)
          this.overlayGfx.beginPath()
          this.overlayGfx.moveTo(tg.x, tg.y)
          this.overlayGfx.arc(tg.x, tg.y, tg.r, tg.a0, tg.a1, false)
          this.overlayGfx.closePath()
          this.overlayGfx.fillPath()
          this.overlayGfx.lineStyle(3.5, tg.color, alpha)
          this.overlayGfx.beginPath()
          this.overlayGfx.arc(tg.x, tg.y, tg.r, tg.a0, tg.a1, false)
          this.overlayGfx.strokePath()
          this.overlayGfx.lineBetween(tg.x, tg.y, tg.x + Math.cos(tg.a0) * tg.r, tg.y + Math.sin(tg.a0) * tg.r)
          this.overlayGfx.lineBetween(tg.x, tg.y, tg.x + Math.cos(tg.a1) * tg.r, tg.y + Math.sin(tg.a1) * tg.r)
        }
        this.overlayDrawn = true
      }
    }

    // Room 14 first isolation teaching event (triggers early so fast players still see it!)
    if (this.currentShape === 'panopticon' && !this.room14CageTriggered && this.roomElapsed >= 3.5) {
      this.room14CageTriggered = true
      castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
    }

    // Update pending cage warning telegraph (textured brush ring + glow, no raw circle)
    if (this.pendingCage) {
      this.pendingCage.timer -= dt
      const prog = 1 - Math.max(0, this.pendingCage.timer / this.pendingCage.maxTimer)
      if (this.pendingCage.ring) {
        const s = 0.85 - prog * 0.42
        this.pendingCage.ring.setScale(s, s * 0.72).setRotation(nowSec * 3.2).setAlpha(0.55 + prog * 0.4)
      }
      if (this.pendingCage.glow) {
        this.pendingCage.glow.setScale(0.9 + prog * 0.45).setAlpha(0.24 + prog * 0.28)
      }
      if (this.pendingCage.timer <= 0) {
        const { x, y, ring, glow } = this.pendingCage
        ring?.destroy()
        glow?.destroy()
        this.pendingCage = null
        host.spawnEnemy('cage', x, y, false)
        this.soulIsolated = true
        host.setSoulIsolated(true, x, y - 34)
        this.cageRing?.destroy()
        this.cageRing = host.scene.add
          .image(x, y - 6, 'fx-ring-brush')
          .setDepth(12)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff4d5a)
          .setScale(0.68, 0.48)
          .setAlpha(0.8)
        host.spawnRing(x, y - 16, 0xff4d5a, 96)
        if (!this.firstCageShown) {
          this.firstCageShown = true
          host.spawnFloatingText(x, y - 92, '케이지 파괴!', '#fde047', 1600)
          host.spawnRing(x, y - 24, 0xfde047, 155)
          host.setBossBanner('🔒 케이지 파괴로 동료 구출!', 2.4)
        } else {
          host.setBossBanner('🔒 동료 영혼 봉인! 케이지를 부숴 해방!', 2.4)
        }
        playSound('hit')
      }
    }

    // Visual soul-seal tether connecting active cage to boss so the invulnerability reason is unmistakable
    const activeCage = host.enemies.find((o) => o.kind === 'cage' && o.hp > 0)
    const activeBoss = host.enemies.find((o) => o.kind === 'boss-f5' && o.hp > 0)
    if (activeCage) {
      if (this.cageRing) {
        const pulse = 0.6 + Math.sin(nowSec * 8) * 0.25
        this.cageRing
          .setPosition(activeCage.x, activeCage.y - 6)
          .setRotation(nowSec * 1.4)
          .setScale(0.66 + Math.sin(nowSec * 6) * 0.05, (0.66 + Math.sin(nowSec * 6) * 0.05) * 0.72)
          .setAlpha(pulse)
      }
      if (activeBoss && this.overlayGfx) {
        const pulse = 0.45 + Math.sin(nowSec * 12) * 0.28
        this.overlayGfx.lineStyle(11, 0xff2a3c, pulse * 0.26)
        this.overlayGfx.lineBetween(activeCage.x, activeCage.y - 32, activeBoss.x, activeBoss.y - 54)
        this.overlayGfx.lineStyle(3.5, 0xfde047, pulse * 0.85)
        this.overlayGfx.lineBetween(activeCage.x, activeCage.y - 32, activeBoss.x, activeBoss.y - 54)
        this.overlayDrawn = true
      }
    } else if (this.cageRing) {
      this.cageRing.destroy()
      this.cageRing = undefined
    }

    // Soft feathered Rage aura behind boss (replaces misleading raw red circle)
    if (this.rageAura) {
      if (activeBoss && activeBoss.isRage) {
        const s = 2.4 + Math.sin(nowSec * 5.2) * 0.22
        this.rageAura
          .setPosition(activeBoss.x, activeBoss.y - 58)
          .setScale(s)
          .setAlpha(0.24 + Math.sin(nowSec * 6.5) * 0.07)
      } else {
        this.rageAura.setAlpha(0)
      }
    }

    // Wall lanterns: approach to ignite
    for (const wl of this.wallLanterns) {
      if (!wl.lit && Math.hypot(host.heroX - wl.x, host.heroY - wl.y) <= 95) {
        this.igniteLantern(wl, host)
      }
      if (wl.lit) {
        wl.glow.setAlpha(0.28 + Math.sin(nowSec * 3.4 + wl.x) * 0.06)
      } else {
        wl.glow.setAlpha(0.03)
        // Highlight unlit side-cell lanterns in Room 13 so players clearly use the cells
        if (this.currentShape === 'corridor' && this.overlayGfx) {
          const pulse = 0.4 + Math.sin(nowSec * 6.5 + wl.x * 0.01) * 0.25
          this.overlayGfx.lineStyle(2.5, 0xfde047, pulse)
          this.overlayGfx.strokeCircle(wl.x, wl.y - 18, 28 + Math.sin(nowSec * 6.5) * 4)
          this.overlayDrawn = true
        }
      }
    }

    // Iron gates (Rooms 13 & 14)
    this.updateIronGates(dt, nowSec, host)

    // Panopticon & Boss diamond watchtower rotating searchlight
    this.updateSearchlight(dt, host)

    // Stealth lantern hiding mini-game (Room 19)
    this.updateStealthRoom(dt, nowSec, host)

    // Compression walls (Room 15)
    this.updateCompressionWalls(dt, nowSec, host)

    // Dynamic lantern darkness redraw (keep maze clearly readable!)
    const heroLightRadius =
      this.blackoutTimer > 0
        ? HERO_BLACKOUT_LANTERN
        : this.lanternDimTimer > 0
          ? HERO_DIM_LANTERN
          : this.lanternBoostTimer > 0
            ? HERO_BOOST_LANTERN
            : HERO_BASE_LANTERN
    this.activeLights.length = 0
    this.activeLights.push({ x: host.heroX, y: host.heroY - 22, radius: this.currentShape === 'stealth' ? 380 : heroLightRadius })
    if (activeBoss) {
      this.activeLights.push({
        x: activeBoss.x,
        y: activeBoss.y - 46,
        radius: activeBoss.isRage ? 300 : 260,
      })
    }
    for (const wl of this.wallLanterns) {
      if (wl.lit) {
        this.activeLights.push({ x: wl.x, y: wl.y - 12, radius: wl.radius })
      }
    }
    const darknessAlpha =
      this.currentShape === 'stealth'
        ? 0.38
        : this.currentShape === 'diamond'
          ? this.blackoutTimer > 0
            ? 0.78
            : 0.62
          : this.blackoutTimer > 0
            ? 0.94
            : 0.87
    host.redrawDynamicDarkness(0x030408, darknessAlpha, this.activeLights)
  }

  onProjectileStep(p: ProjEntity, host: ArenaHost): 'keep' | 'reflected' | 'destroyed' {
    // Player shots ignite unlit wall lanterns from afar
    if (!p.fromEnemy) {
      for (const wl of this.wallLanterns) {
        if (!wl.lit && Math.hypot(p.x - wl.x, p.y - (wl.y - 18)) <= 42) {
          this.igniteLantern(wl, host)
        }
      }
    }

    // Room 19 stone maze walls block projectiles
    if (this.currentShape === 'stealth') {
      for (const w of STEALTH_MAZE_WALLS) {
        if (p.x >= w.x1 && p.x <= w.x2 && p.y >= w.y1 && p.y <= w.y2) {
          return 'destroyed'
        }
      }
    }

    // Room 13 solid stone cell walls block ALL projectiles (real cover!)
    if (this.currentShape === 'corridor') {
      for (const w of CORRIDOR_WALLS) {
        if (p.x >= w.x1 && p.x <= w.x2 && p.y >= w.y1 && p.y <= w.y2) {
          return 'destroyed'
        }
      }
    }

    // Panopticon central watchtower blocks all projectiles
    if (this.currentShape === 'panopticon') {
      const dx = (p.x - PANOPTICON_TOWER.x) / PANOPTICON_TOWER.rx
      const dy = (p.y - PANOPTICON_TOWER.y) / PANOPTICON_TOWER.ry
      if (dx * dx + dy * dy <= 1.0) {
        return 'destroyed'
      }
    }

    // Closed iron bar gates block projectiles
    for (const ig of this.ironGates) {
      if (ig.state === 'closed') {
        if (Math.abs(p.x - ig.spec.x) <= ig.spec.halfW && Math.abs(p.y - ig.spec.y) <= ig.spec.halfH + 14) {
          return 'destroyed'
        }
      }
    }

    return 'keep'
  }

  clampBounds(x: number, y: number, r: number): { x: number; y: number } {
    const out = clampToFloor5Bounds(x, y, this.currentShape, r, this.compression.factor)
    let nx = out.x
    let ny = out.y
    for (const ig of this.ironGates) {
      if (ig.state !== 'closed') continue
      const minX = ig.spec.halfW + r * 0.65
      const minY = ig.spec.halfH + r * 0.55
      const dx = nx - ig.spec.x
      const dy = ny - ig.spec.y
      if (Math.abs(dx) < minX && Math.abs(dy) < minY) {
        const px = minX - Math.abs(dx)
        const py = minY - Math.abs(dy)
        if (px < py) nx += dx >= 0 ? px : -px
        else ny += dy >= 0 ? py : -py
      }
    }
    return { x: nx, y: ny }
  }

  updateEnemy(
    e: EnemyEntity,
    dt: number,
    dx: number,
    dy: number,
    dist: number,
    moveMult: number,
    host: ArenaHost
  ): void {
    if (e.kind === 'cage') {
      // Stationary prison cage holding soul companion
      return
    }

    if (this.compression.phase === 'active') {
      // Freeze boss & prison minions while player focuses on rapid [F] lock mashing
      e.vx = 0
      e.vy = 0
      if (e.kind === 'boss-f5') {
        this.bossDash.active = false
        e.sprite.setTint(0xff9ca8)
      }
      return
    }

    if (e.kind === 'shadow') {
      const lit = isPointIlluminated(e.x, e.y, this.activeLights) || this.isInSearchlight(e.x, e.y)
      const { mx, my } = stepShadowAI({
        x: e.x,
        y: e.y,
        heroX: host.heroX,
        heroY: host.heroY,
        speed: e.speed,
        staggerTimer: e.staggerTimer,
        illuminated: lit,
      })
      e.x += (mx + e.vx) * dt
      e.y += (my + e.vy) * dt
      e.sprite.setAlpha(lit ? 1.0 : 0.34)
      return
    }

    if (e.kind === 'jailer') {
      const res = stepJailerAI(
        {
          phase: e.jailerPhase ?? 'march',
          timer: e.attackTimer,
          aimX: e.aimX ?? 0,
          aimY: e.aimY ?? 1,
        },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
      )
      const prevP = e.jailerPhase
      e.jailerPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.aimX = res.nextState.aimX
      e.aimY = res.nextState.aimY
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.jailerPhase) host.restoreEnemyTint(e)
      if (e.jailerPhase === 'windup' && this.overlayGfx) {
        const ang = Math.atan2(e.aimY, e.aimX)
        // Soft borderless amber wash (no sharp vector outline box)
        this.overlayGfx.fillStyle(0xf59e0b, 0.16)
        this.overlayGfx.beginPath()
        this.overlayGfx.moveTo(e.x, e.y - 12)
        this.overlayGfx.arc(e.x, e.y - 12, 168, ang - 0.6, ang + 0.6)
        this.overlayGfx.closePath()
        this.overlayGfx.fillPath()
        this.overlayGfx.fillStyle(0xff4d5a, 0.18)
        this.overlayGfx.beginPath()
        this.overlayGfx.moveTo(e.x, e.y - 12)
        this.overlayGfx.arc(e.x, e.y - 12, 92, ang - 0.52, ang + 0.52)
        this.overlayGfx.closePath()
        this.overlayGfx.fillPath()
        this.overlayDrawn = true
      }
      if (res.enteredSlam) {
        const baseAng = Math.atan2(e.aimY, e.aimX)
        host.spawnRing(e.x, e.y - 12, 0xffac1c, 165)
        host.shakeCamera(110, 0.005)
        if (dist <= 180 && host.dashTimer <= 0) {
          const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(host.heroY - e.y, host.heroX - e.x) - baseAng))
          if (diff <= 0.72) {
            host.damageHero(e.dmg)
            this.lanternDimTimer = Math.max(this.lanternDimTimer, 2.8)
          }
        }
        for (let k = -1; k <= 1; k++) {
          const ang = baseAng + k * 0.28
          host.spawnEnemyOrb(e.x, e.y - 24, Math.cos(ang) * 280, Math.sin(ang) * 280, 14, 0.82)
        }
      }
      return
    }

    if (e.kind === 'echo') {
      const lit = isPointIlluminated(e.x, e.y, this.activeLights) || this.isInSearchlight(e.x, e.y)
      const res = stepEchoAI(
        {
          phase: e.echoPhase ?? 'stalk',
          timer: e.attackTimer,
          orbitDir: e.orbitDir,
          lungeDirX: e.lungeDirX,
          lungeDirY: e.lungeDirY,
        },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
      )
      const prevP = e.echoPhase
      e.echoPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.orbitDir = res.nextState.orbitDir
      e.lungeDirX = res.nextState.lungeDirX
      e.lungeDirY = res.nextState.lungeDirY
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.echoPhase) host.restoreEnemyTint(e)
      const visible = lit || e.echoPhase === 'windup' || e.echoPhase === 'lunge'
      e.sprite.setAlpha(visible ? 0.96 : 0.14)
      if (e.echoPhase === 'windup' && this.overlayGfx) {
        this.overlayGfx.lineStyle(3, 0xbae6fd, 0.88)
        this.overlayGfx.lineBetween(e.x, e.y - 8, e.x + e.lungeDirX * 210, e.y - 8 + e.lungeDirY * 210)
        this.overlayDrawn = true
      }
      if (res.enteredLunge) {
        host.spawnRing(e.x, e.y, 0xbae6fd, 40)
      }
      return
    }

    if (e.kind === 'midboss-f5') {
      // Movement is driven directly by updateStealthRoom's 3-state MGS AI (patrol / ? / !)
      return
    }

    // Boss: 고독판관 '독방지기 무명' (+ HP 33% Rage Transformation!)
    if ((e.groggyTimer ?? 0) > 0) {
      this.bossDash.active = false
      e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
      e.sprite.setTint(0xffe066)
      if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
      return
    }
    const isRage = Boolean(e.isRage)
    if (isRage && !this.rageAura) {
      this.rageAura = host.scene.add
        .image(e.x, e.y - 58, 'fx-glow')
        .setDepth(18)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff2a3c)
        .setScale(2.4)
        .setAlpha(0.24)
    }

    if (this.bossDash.active) {
      this.bossDash.timer -= dt
      this.bossDash.orbTick -= dt
      e.x += this.bossDash.vx * dt
      e.y += this.bossDash.vy * dt
      if (this.bossDash.orbTick <= 0) {
        this.bossDash.orbTick = 0.085
        host.spawnRing(e.x, e.y - 40, isRage ? 0xff2a3c : 0xffac1c, 58)
        const dashAng = Math.atan2(this.bossDash.vy, this.bossDash.vx)
        for (const side of [-1, 1]) {
          const perp = dashAng + side * Math.PI * 0.5
          host.spawnEnemyOrb(
            e.x,
            e.y - 38,
            Math.cos(perp) * 195,
            Math.sin(perp) * 195,
            isRage ? 16 : 14,
            0.76
          )
        }
      }
      if (this.bossDash.timer <= 0) {
        this.bossDash.active = false
      }
    } else {
      const baseSpeedMult = isRage ? 1.15 : 0.94
      const speedMult = this.bossCastFreezeTimer > 0 ? 0 : dist < 105 ? baseSpeedMult * 0.45 : baseSpeedMult
      if (speedMult > 0) {
        e.x += (dx / dist) * e.speed * speedMult * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * speedMult * moveMult * dt + e.vy * dt
      }
    }
    e.attackTimer -= dt
    this.bossGimmickCd = Math.max(0, this.bossGimmickCd - dt)

    const stage = e.phaseStage ?? 0
    if (stage === 0 && !this.cageStage66Triggered && e.hp <= e.maxHp * 0.66) {
      this.cageStage66Triggered = true
      e.phaseStage = 1
      this.bossGimmickCd = 16.0
      castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
      for (const sp of FLOOR5_ROOMS[3].bossPhase2Summons ?? []) {
        host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
      }
      host.setBossBanner('독방지기 무명 — "동료를 가두마! 케이지를 부숴보아라!"', 2.4)
      playSound('gong')
    } else if (!this.compressionTriggered && e.hp <= e.maxHp * 0.5 && !this.soulIsolated && !this.pendingCage) {
      this.compressionTriggered = true
      this.bossGimmickCd = 18.0
      castBossF5CompressWalls((h) => this.triggerCompression(h), host)
      host.setBossBanner('독방지기 무명 — "철창이 좁아진다! 중앙으로 모여라!"', 2.4)
      playSound('gong')
    } else if (stage === 1 && e.hp <= e.maxHp * 0.33 && !this.soulIsolated && !this.pendingCage) {
      e.phaseStage = 2
      e.isRage = true
      this.bossGimmickCd = 16.0
      e.sprite.setTexture('boss-f5-rage')
      e.eyeGlow.setTint(0xff2a3c).setScale(1.35).setAlpha(0.95)
      host.triggerHitstop(0.06)
      host.shakeCamera(220, 0.01)
      host.spawnLightFlash(e.x, e.y - 68, 0xff2a3c, 3.8, 320)
      host.spawnRing(e.x, e.y - 54, 0xff2a3c, 220)
      castBossF5Blackout((h) => this.triggerBlackout(h), host)
      castBossF5SummonShadows(e, host)
      host.setBossBanner('🔥 독방지기 무명 [광폭] — "투구가 깨졌다!"', 2.6)
      playSound('gong')
    }

    if (!host.raidMechanicActive && !host.bossWipe && !this.soulIsolated && this.compression.phase !== 'warning') {
      this.counterCooldown -= dt
      if (this.counterCooldown <= 0) {
        this.counterCooldown = isRage ? 7.2 : 8.2
        host.startJustSpaceCounter({
          title: '철퇴 강타 — 노란 구간에 F!',
          boss: e,
          durationSec: 1.05,
          windowSec: 0.44,
          onSuccess: () => {
            this.blackoutTimer = 0
            this.lanternDimTimer = 0
            this.lanternBoostTimer = Math.max(this.lanternBoostTimer, 4.5)
            for (const wl of this.wallLanterns) {
              if (!wl.lit) this.igniteLantern(wl, host)
            }
            for (const o of host.enemies) {
              if (o.kind === 'shadow' && o.hp > 0) {
                o.staggerTimer = Math.max(o.staggerTimer, 2.2)
              }
            }
            host.clearEnemyProjectiles()
            e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.05))
            e.groggyTimer = 1.9
            e.attackTimer = 1.6
            this.bossDash.active = false
            host.spawnLightFlash(e.x, e.y - 54, 0xffb347, 3.4, 340)
            host.spawnRing(e.x, e.y - 54, 0xfde047, 250)
            host.spawnHealOrb?.(e.x, e.y + 46, 14, 18)
            host.setBossBanner('⚡ 철퇴 패링! 전체 점화 + 그로기!', 2.0)
            playSound('clear')
          },
          onFail: () => {
            this.lanternDimTimer = Math.max(this.lanternDimTimer, 3.8)
            host.damageHero(isRage ? 24 : 20)
            host.setBossBanner('패링 실패! 등불 어두워짐!', 2.0)
          },
        })
        return
      }
    }

    if (e.attackTimer <= 0) {
      const cdMult = isRage ? 0.76 : 1.0
      if (this.soulIsolated) {
        // Keep steady aimed pressure while player breaks the cage
        e.attackTimer = 1.55 * cdMult
        this.pushKeyBarrageTelegraph(e, dx, dy, isRage)
        castBossF5KeyBarrage(e, dx, dy, host)
        return
      }

      // Utility gimmicks run on their own separate cooldown so bullet patterns never stall!
      if (this.bossGimmickCd <= 0 && !host.raidMechanicActive) {
        this.bossGimmickCd = isRage ? 16.0 : 20.0
        const roll = this.bossAttackCount % 3
        if (roll === 0 && this.compression.phase === 'idle') {
          castBossF5CompressWalls((h) => this.triggerCompression(h), host)
          e.attackTimer = 1.2
          return
        }
        if (roll === 1 && !host.enemies.some((o) => o.kind === 'cage' && o.hp > 0)) {
          castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
          e.attackTimer = 1.3
          return
        }
        castBossF5Blackout((h) => this.triggerBlackout(h), host)
      }

      const step = this.bossAttackCount % 5
      this.bossAttackCount += 1
      const baseAng = Math.atan2(dy, dx)

      if (step === 0) {
        // Double-wave Key Barrage (boss keeps striding!)
        e.attackTimer = 1.55 * cdMult
        this.pushKeyBarrageTelegraph(e, dx, dy, isRage)
        castBossF5KeyBarrage(e, dx, dy, host)
      } else if (step === 1) {
        // Rotating Dual Spiral Chain Ring + 3 aimed fast spears
        e.attackTimer = 1.75 * cdMult
        const ringCount = isRage ? 14 : 10
        const spinOff = this.bossAttackCount * 0.35
        playSound('gong')
        host.spawnRing(e.x, e.y - 44, isRage ? 0xff4d5a : 0xffac1c, 145)
        for (let i = 0; i < ringCount; i++) {
          const a = spinOff + (Math.PI * 2 * i) / ringCount
          host.spawnEnemyOrb(e.x, e.y - 48, Math.cos(a) * (isRage ? 315 : 275), Math.sin(a) * (isRage ? 315 : 275), isRage ? 18 : 15, 0.84)
        }
        for (const k of [-1, 0, 1]) {
          const a = baseAng + k * 0.19
          this.bossTelegraphs.push({
            kind: 'line',
            x1: e.x,
            y1: e.y - 52,
            x2: e.x + Math.cos(a) * 260,
            y2: e.y - 52 + Math.sin(a) * 260,
            color: isRage ? 0xff2a3c : 0xfde047,
            width: 2.5,
            timer: 0.34,
          })
        }
        host.scene.time.delayedCall(340, () => {
          if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active || this.compression.phase === 'active' || (e.groggyTimer ?? 0) > 0) return
          for (let i = 0; i < ringCount; i++) {
            const a = spinOff + Math.PI / ringCount + (Math.PI * 2 * i) / ringCount
            host.spawnEnemyOrb(e.x, e.y - 48, Math.cos(a) * (isRage ? 280 : 240), Math.sin(a) * (isRage ? 280 : 240), isRage ? 18 : 15, 0.82)
          }
          for (const k of [-1, 0, 1]) {
            const a = baseAng + k * 0.19
            if (host.spawnSpecialEnemyProj) {
              host.spawnSpecialEnemyProj(e.x, e.y - 52, Math.cos(a) * (isRage ? 470 : 410), Math.sin(a) * (isRage ? 470 : 410), {
                texture: 'proj-sys-wave',
                dmg: isRage ? 21 : 18,
                scale: 0.48,
                radius: 22,
                life: 3.0,
              })
            } else {
              host.spawnEnemyOrb(e.x, e.y - 52, Math.cos(a) * 410, Math.sin(a) * 410, 18, 0.9)
            }
          }
          playSound('throw')
        })
      } else if (step === 2) {
        // Chain Dash -> Heavy Mace Slam (castBossF5MaceSlam draws animated above-fog windup wedge & impact arc!)
        e.attackTimer = 2.0 * cdMult
        const dashDur = dist > 180 ? 0.36 : 0
        if (dashDur > 0) {
          const dashSpd = isRage ? 610 : 520
          this.bossDash = {
            active: true,
            vx: (dx / dist) * dashSpd,
            vy: (dy / dist) * dashSpd,
            timer: dashDur,
            orbTick: 0.06,
          }
          this.bossTelegraphs.push({
            kind: 'line',
            x1: e.x,
            y1: e.y - 28,
            x2: e.x + (dx / dist) * dashSpd * dashDur,
            y2: e.y - 28 + (dy / dist) * dashSpd * dashDur,
            color: isRage ? 0xff2a3c : 0xffac1c,
            width: 5,
            timer: dashDur + 0.12,
          })
          playSound('moktak')
          host.scene.time.delayedCall(Math.round(dashDur * 1000), () => {
            if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active || this.compression.phase === 'active' || (e.groggyTimer ?? 0) > 0) return
            this.bossCastFreezeTimer = 0.38
            const ndx = host.heroX - e.x
            const ndy = host.heroY - e.y
            castBossF5MaceSlam(e, ndx, ndy, () => {
              this.lanternDimTimer = Math.max(this.lanternDimTimer, 3.2)
            }, host)
          })
        } else {
          this.bossCastFreezeTimer = 0.38
          castBossF5MaceSlam(e, dx, dy, () => {
            this.lanternDimTimer = Math.max(this.lanternDimTimer, 3.2)
          }, host)
        }
      } else if (step === 3) {
        // Triple staggered aimed fan volley while continuously chasing!
        e.attackTimer = 1.95 * cdMult
        const waves = isRage ? 4 : 3
        for (let w = 0; w < waves; w++) {
          host.scene.time.delayedCall(w * 280, () => {
            if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active || this.compression.phase === 'active' || (e.groggyTimer ?? 0) > 0) return
            const ang0 = Math.atan2(host.heroY - e.y, host.heroX - e.x)
            const spd = (isRage ? 430 : 375) + w * 22
            const spread = 0.22
            for (let k = -2; k <= 2; k++) {
              const a = ang0 + k * spread
              if (k === 0 && host.spawnSpecialEnemyProj) {
                host.spawnSpecialEnemyProj(e.x, e.y - 50, Math.cos(a) * spd, Math.sin(a) * spd, {
                  texture: 'proj-sys-wave',
                  dmg: isRage ? 20 : 17,
                  scale: 0.44,
                  radius: 20,
                  life: 2.8,
                })
              } else {
                host.spawnEnemyOrb(e.x, e.y - 50, Math.cos(a) * spd, Math.sin(a) * spd, isRage ? 18 : 16, 0.84)
              }
            }
            host.spawnRing(e.x, e.y - 50, isRage ? 0xff4d5a : 0xfde047, 96)
            playSound('throw')
          })
        }
      } else {
        // Radial Burst + Shadow Summon
        e.attackTimer = 1.85 * cdMult
        this.bossCastFreezeTimer = 0.35
        castBossF5SummonShadows(e, host)
        const extraCount = isRage ? 16 : 12
        host.scene.time.delayedCall(380, () => {
          if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active || this.compression.phase === 'active' || (e.groggyTimer ?? 0) > 0) return
          for (let i = 0; i < extraCount; i++) {
            const a = (Math.PI * 2 * i) / extraCount + 0.14
            host.spawnEnemyOrb(e.x, e.y - 36, Math.cos(a) * (isRage ? 330 : 285), Math.sin(a) * (isRage ? 330 : 285), isRage ? 18 : 15, 0.82)
          }
          playSound('throw')
        })
      }
    }
  }

  onEnemyPostClamp(e: EnemyEntity, preX: number, preY: number, host: ArenaHost): void {
    if (e.kind === 'echo' && e.echoPhase === 'lunge' && Math.hypot(e.x - preX, e.y - preY) > 2) {
      e.echoPhase = 'recover'
      e.attackTimer = ENEMY_ROLES.echo.recoverSec
      host.restoreEnemyTint(e)
    }
  }

  onEnemyDamage(
    e: EnemyEntity,
    dmg: number,
    isDot: boolean,
    _isShared: boolean,
    _hitFromX: number | undefined,
    _hitFromY: number | undefined,
    host: ArenaHost
  ): EnemyDamageResult {
    if (e.kind === 'shadow' || e.kind === 'jailer' || e.kind === 'echo') {
      if (e.kind === 'shadow') {
        const lit = isPointIlluminated(e.x, e.y, this.activeLights) || this.isInSearchlight(e.x, e.y)
        if (!lit) {
          if (!isDot && (e.immuneToastTimer ?? 0) <= 0) {
            e.immuneToastTimer = 0.45
            host.spawnRing(e.x, e.y - 12, 0x94a3b8, 42)
            host.spawnFloatingText(e.x, e.y - 44, '빛 밖 무적!', '#cbd5e1', 480)
          }
          return { blocked: true, dmg: 0 }
        }
        if (e.staggerTimer > 0) {
          return { blocked: false, dmg: Math.round(dmg * 1.5) }
        }
      }
      // Room 13 side-cell mandatory mechanic: enemies resist 50% until all 4 cell lanterns are lit
      if (this.currentShape === 'corridor' && !this.corridorAllLit) {
        return { blocked: false, dmg: Math.max(1, Math.round(dmg * 0.5)) }
      }
    }
    // Stealth patrol mid-boss is invincible — dodge behind pillars & reach exit portal!
    if (e.kind === 'midboss-f5') {
      if (!isDot && (e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 0.8
        host.spawnFloatingText(e.x, e.y - 105, '은신 돌파! 기둥 뒤로!', '#fde047', 650)
      }
      return { blocked: true, dmg: 0 }
    }
    // Boss invulnerable while soul companion is caged (or warning ring is dropping)!
    if (e.kind === 'boss-f5' && (this.soulIsolated || this.pendingCage !== null)) {
      if (!isDot && (e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 0.5
        host.spawnRing(e.x, e.y - 54, 0xff4d5a, 78)
        host.spawnFloatingText(e.x, e.y - 135, '케이지 파괴 먼저!', '#ff6b74', 560)
      }
      return { blocked: true, dmg: 0 }
    }
    // Burst-proof HP gate at 66% so high-DPS builds can never skip the boss cage gimmick
    if (e.kind === 'boss-f5' && !this.cageStage66Triggered) {
      const gateHp = Math.ceil(e.maxHp * 0.66)
      if (e.hp - dmg <= gateHp) {
        this.cageStage66Triggered = true
        e.phaseStage = 1
        castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
        for (const sp of FLOOR5_ROOMS[3].bossPhase2Summons ?? []) {
          host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
        }
        host.setBossBanner('독방지기 무명 — "동료를 가두마! 케이지를 부숴보아라!"', 2.4)
        playSound('gong')
        return { blocked: false, dmg: Math.max(0, e.hp - gateHp) }
      }
    }
    return { blocked: false, dmg }
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    if (e.kind === 'shadow') {
      this.lanternBoostTimer = Math.max(this.lanternBoostTimer, 2.8)
      return
    }
    if (e.kind === 'cage') {
      this.soulIsolated = false
      host.setSoulIsolated(false)
      this.cageRing?.destroy()
      this.cageRing = undefined
      host.healHero(18)
      host.clearEnemyProjectiles()
      this.blackoutTimer = 0
      this.lanternDimTimer = 0
      this.lanternBoostTimer = Math.max(this.lanternBoostTimer, 4.5)
      for (const wl of this.wallLanterns) {
        if (!wl.lit) this.igniteLantern(wl, host)
      }
      for (const o of host.enemies) {
        if (o.kind === 'shadow' && o.hp > 0) {
          o.staggerTimer = Math.max(o.staggerTimer, 2.2)
        }
      }
      const boss = host.enemies.find((o) => o.kind === 'boss-f5' && o.hp > 0)
      if (boss) {
        boss.hp = Math.max(1, boss.hp - Math.round(boss.maxHp * 0.06))
        boss.groggyTimer = 2.2
        boss.attackTimer = 2.4
      }
      host.triggerHitstop(0.08)
      host.shakeCamera(200, 0.011)
      host.spawnRing(e.x, e.y - 24, 0xf5c542, 185)
      host.spawnLightFlash(e.x, e.y - 24, 0xf5c542, 3.2, 340)
      host.setBossBanner('🔓 영혼 해방! 그로기 + HP +18!', 2.2)
      playSound('clear')
      return
    }
    if (e.kind === 'boss-f5') {
      // Free any remaining cage, relight all lanterns, retract walls
      this.soulIsolated = false
      host.setSoulIsolated(false)
      this.cageRing?.destroy()
      this.cageRing = undefined
      this.rageAura?.destroy()
      this.rageAura = undefined
      this.pendingCage?.ring?.destroy()
      this.pendingCage?.glow?.destroy()
      this.pendingCage = null
      this.blackoutTimer = 0
      this.compression.phase = 'idle'
      this.compression.factor = 0
      this.bossDash.active = false
      this.bossTelegraphs = []
      this.clearCompressionLocks()
      for (const sp of this.compression.barSprites) sp.setAlpha(0)
      for (const gl of this.compression.barGlows) gl.setAlpha(0)
      for (const wl of this.wallLanterns) wl.lit = true
      for (let i = host.enemies.length - 1; i >= 0; i--) {
        const o = host.enemies[i]
        if (o.kind === 'cage' && o.id !== e.id) {
          o.sprite.destroy()
          o.shadow.destroy()
          o.eyeGlow.destroy()
          host.enemies.splice(i, 1)
        }
      }
      host.setBossBanner('"봐주는 사람이 없어도, 만든 건 만든 거야."', 2.8)
    }
  }

  canClearRoom(host: ArenaHost): boolean {
    if (this.currentShape === 'corridor' && !this.corridorAllLit) {
      if (this.clearBlockToastCd <= 0) {
        this.clearBlockToastCd = 2.0
        const litCount = this.wallLanterns.filter((item) => item.lit).length
        host.setNotice(`독방 등불 ${litCount}/${this.wallLanterns.length} 모두 점화해야 다음 구역 개방!`, 2.0)
      }
      return false
    }
    if (this.currentShape === 'panopticon') {
      if (!this.room14CageTriggered) {
        this.room14CageTriggered = true
        castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
        return false
      }
      if (this.pendingCage !== null || this.soulIsolated || host.enemies.some((o) => o.kind === 'cage' && o.hp > 0)) {
        if (this.clearBlockToastCd <= 0) {
          this.clearBlockToastCd = 2.0
          host.setNotice('🔒 케이지를 부숴 동료를 구출해야 개방됩니다!', 2.0)
        }
        return false
      }
    }
    if (this.currentShape === 'stealth') {
      return this.stealthGoalReached
    }
    return true
  }

  private destroyStealthObjects(): void {
    this.stealthGoalRing?.destroy()
    this.stealthGoalRing = undefined
    this.stealthGoalLabel?.destroy()
    this.stealthGoalLabel = undefined
    for (const s of this.stealthSeals) {
      s.sprite.destroy()
      s.ring.destroy()
      s.label.destroy()
    }
    this.stealthSeals = []
    this.stealthGuards.clear()
  }

  private isLineBlockedByMaze(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const w of STEALTH_MAZE_WALLS) {
      if (
        segmentsIntersect(x1, y1, x2, y2, w.x1, w.y1, w.x2, w.y1) ||
        segmentsIntersect(x1, y1, x2, y2, w.x2, w.y1, w.x2, w.y2) ||
        segmentsIntersect(x1, y1, x2, y2, w.x2, w.y2, w.x1, w.y2) ||
        segmentsIntersect(x1, y1, x2, y2, w.x1, w.y2, w.x1, w.y1)
      ) {
        return true
      }
    }
    return false
  }

  private ensureStealthGuards(wardens: EnemyEntity[]): void {
    if (this.stealthGuards.size > 0) return
    const routes: { pts: { x: number; y: number }[]; speed: number; initAngle: number }[] = [
      // West vertical patrol guard
      { pts: [{ x: 595, y: 340 }, { x: 595, y: 815 }], speed: 128, initAngle: Math.PI * 0.5 },
      // East vertical patrol guard (opposite phase)
      { pts: [{ x: 1453, y: 815 }, { x: 1453, y: 340 }], speed: 128, initAngle: -Math.PI * 0.5 },
      // Central horizontal sweep guard
      { pts: [{ x: 640, y: 585 }, { x: 1408, y: 585 }], speed: 140, initAngle: 0 },
    ]
    wardens.forEach((w, i) => {
      // Scale into compact mini-wardens for crisp multi-guard maze navigation!
      w.baseScale = 0.34
      w.sprite.setScale(0.34)
      w.radius = 28
      const r = routes[i % routes.length]
      w.x = r.pts[0].x
      w.y = r.pts[0].y
      this.stealthGuards.set(w.id, {
        pts: r.pts,
        idx: 1,
        speed: r.speed,
        angle: r.initAngle,
        pause: 0,
        hitCd: 0,
      })
    })
  }

  private updateStealthRoom(dt: number, nowSec: number, host: ArenaHost): void {
    if (this.currentShape !== 'stealth' || this.stealthGoalReached) return
    const wardens = host.enemies.filter((o) => o.kind === 'midboss-f5' && o.hp > 0)
    if (wardens.length === 0) return
    this.ensureStealthGuards(wardens)

    this.stealthAlarmCd = Math.max(0, this.stealthAlarmCd - dt)

    // 1. Key seals inside left & right drain alcoves (approach + hold F to unlock!)
    const SEAL_HOLD_SEC = 1.35
    let unlockedCount = 0
    for (const s of this.stealthSeals) {
      if (s.unlocked) {
        unlockedCount += 1
        continue
      }
      const near = Math.hypot(host.heroX - s.x, host.heroY - s.y) <= 92
      const pulse = 0.58 + Math.sin(nowSec * (near ? 8 : 5)) * 0.05
      s.ring.setRotation(nowSec * (near && host.isFHeld ? 4.5 : 1.4)).setScale(pulse, pulse * 0.72)
      if (near && host.isFHeld) {
        s.hold = Math.min(SEAL_HOLD_SEC, s.hold + dt)
        const pct = s.hold / SEAL_HOLD_SEC
        s.ring.setTint(0xfde047).setAlpha(0.95)
        s.sprite.setScale(0.42 + Math.sin(nowSec * 36) * 0.015)
        s.label.setText(`🔓 해제 중 ${Math.round(pct * 100)}%`).setColor('#fde047')
        if (this.overlayGfx) {
          this.overlayGfx.lineStyle(6, 0x0f172a, 0.7)
          this.overlayGfx.strokeCircle(s.x, s.y - 42, 34)
          this.overlayGfx.lineStyle(6, 0xfde047, 0.95)
          this.overlayGfx.beginPath()
          this.overlayGfx.arc(s.x, s.y - 42, 34, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2, false)
          this.overlayGfx.strokePath()
          this.overlayDrawn = true
        }
        if (s.hold >= SEAL_HOLD_SEC) {
          s.unlocked = true
          s.hold = 0
          unlockedCount += 1
          s.sprite.setScale(0.42).setTint(0x475569).setAlpha(0.45)
          s.ring.setTint(0x4ade80).setAlpha(0.28)
          s.label.setText('✓ 해제').setColor('#4ade80')
          host.spawnRing(s.x, s.y, 0x22d3ee, 155)
          host.spawnFloatingText(s.x, s.y - 72, `봉인 해제 (${unlockedCount}/2)!`, '#22d3ee', 900)
          playSound('clear')
          playSound('gong')
        }
      } else {
        s.hold = Math.max(0, s.hold - dt * 1.4)
        s.sprite.setScale(0.42)
        s.ring.setTint(near ? 0xfde047 : 0x22d3ee).setAlpha(near ? 0.95 : 0.88)
        s.label
          .setText(near ? '[F] 꾹 눌러 해제' : '🔒 열쇠 봉인')
          .setColor(near ? '#fde047' : '#67e8f9')
        if (s.hold > 0 && this.overlayGfx) {
          const pct = s.hold / SEAL_HOLD_SEC
          this.overlayGfx.lineStyle(5, 0x22d3ee, 0.65)
          this.overlayGfx.beginPath()
          this.overlayGfx.arc(s.x, s.y - 42, 34, -Math.PI / 2, -Math.PI / 2 + pct * Math.PI * 2, false)
          this.overlayGfx.strokePath()
          this.overlayDrawn = true
        }
      }
    }

    const gateOpen = unlockedCount >= this.stealthSeals.length
    if (this.stealthGoalRing) {
      this.stealthGoalRing
        .setTint(gateOpen ? 0x4ade80 : 0xff4d5a)
        .setRotation(nowSec * (gateOpen ? 2.2 : 0.7))
        .setScale(gateOpen ? 0.8 + Math.sin(nowSec * 6) * 0.06 : 0.72, (gateOpen ? 0.8 + Math.sin(nowSec * 6) * 0.06 : 0.72) * 0.7)
    }
    if (this.stealthGoalLabel) {
      this.stealthGoalLabel
        .setText(gateOpen ? '▲ 탈출문 개방! (진입!)' : `🔒 봉인 ${unlockedCount}/2 해제 필요`)
        .setColor(gateOpen ? '#4ade80' : '#fca5a5')
    }

    // 2. Move all 3 mini-wardens & test real wall-blocked lantern vision cones
    let anyExposed = false
    for (const w of wardens) {
      const st = this.stealthGuards.get(w.id)
      if (!st) continue
      st.hitCd = Math.max(0, st.hitCd - dt)

      if (st.pause > 0) {
        st.pause -= dt
        st.angle += Math.sin(nowSec * 2.8 + w.id) * 0.75 * dt
      } else {
        const target = st.pts[st.idx]
        const tx = target.x - w.x
        const ty = target.y - w.y
        const td = Math.hypot(tx, ty)
        if (td > 10) {
          w.x += (tx / td) * st.speed * dt
          w.y += (ty / td) * st.speed * dt
          w.facingX = tx / td
          const wantAng = Math.atan2(ty, tx)
          const diff = Phaser.Math.Angle.Wrap(wantAng - st.angle)
          st.angle += diff * Math.min(1, dt * 6.5)
        } else {
          st.idx = (st.idx + 1) % st.pts.length
          st.pause = 0.55
        }
      }

      const ox = w.x
      const oy = w.y - 24
      const coneRange = 285
      const coneHalf = 0.42
      const dxHero = host.heroX - ox
      const dyHero = host.heroY - oy
      const dHero = Math.hypot(dxHero, dyHero)
      const angDiff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dyHero, dxHero) - st.angle))
      const inCone = dHero <= coneRange && angDiff <= coneHalf
      const blocked =
        this.isLineBlockedByMaze(ox, oy, host.heroX, host.heroY - 16) ||
        isBlockedByPillar(ox, oy, host.heroX, host.heroY, host.pillars)
      const exposed = (inCone && !blocked) || dHero <= 42
      if (exposed) anyExposed = true

      // Draw clipped vision fan (rays stopped by real stone maze walls!)
      if (this.overlayGfx) {
        const color = exposed ? 0xff2a3c : 0xffb347
        this.overlayGfx.fillStyle(color, exposed ? 0.34 : 0.19)
        this.overlayGfx.beginPath()
        this.overlayGfx.moveTo(ox, oy)
        const steps = 10
        for (let k = 0; k <= steps; k++) {
          const a = st.angle - coneHalf + (coneHalf * 2 * k) / steps
          let rayLen = coneRange
          for (let r = 28; r <= coneRange; r += 26) {
            if (this.isLineBlockedByMaze(ox, oy, ox + Math.cos(a) * r, oy + Math.sin(a) * r)) {
              rayLen = r - 12
              break
            }
          }
          this.overlayGfx.lineTo(ox + Math.cos(a) * rayLen, oy + Math.sin(a) * rayLen)
        }
        this.overlayGfx.closePath()
        this.overlayGfx.fillPath()
        this.overlayDrawn = true
      }
    }

    // 3. Touch lantern light or guard -> instant full reset (position + seals 0/2 + guard positions)!
    if (anyExposed && this.stealthAlarmCd <= 0) {
      this.stealthAlarmCd = 1.0
      if (host.dashTimer <= 0) host.damageHero(10)
      if (host.runEnded) {
        this.overlayGfx?.clear()
        this.overlayDrawn = false
        return
      }
      host.shakeCamera(180, 0.01)
      host.spawnRing(host.heroX, host.heroY - 22, 0xff2a3c, 130)
      host.spawnFloatingText(host.heroX, host.heroY - 64, '🚨 발각! 미로 초기화!', '#ff4d5a', 900)
      for (const s of this.stealthSeals) {
        s.unlocked = false
        s.hold = 0
        s.sprite.setScale(0.42).clearTint().setAlpha(1)
        s.ring.setTint(0x22d3ee).setAlpha(0.88)
        s.label.setText('🔒 열쇠 봉인').setColor('#67e8f9')
      }
      if (this.stealthGoalRing) {
        this.stealthGoalRing.setTint(0xff4d5a)
      }
      if (this.stealthGoalLabel) {
        this.stealthGoalLabel.setText(`🔒 봉인 0/${this.stealthSeals.length} 해제 필요`).setColor('#fca5a5')
      }
      this.overlayGfx?.clear()
      this.overlayDrawn = false
      this.stealthGuards.clear()
      this.ensureStealthGuards(wardens)
      host.setHeroPos(1024, 915)
      host.clampHero()
      playSound('gong')
      return
    }

    // 4. Enter unlocked top ornate gate -> instant victory!
    if (gateOpen && Math.hypot(host.heroX - 1024, host.heroY - 345) <= 78) {
      this.stealthGoalReached = true
      this.overlayGfx?.clear()
      this.overlayDrawn = false
      this.destroyStealthObjects()
      host.healHero(25)
      host.spawnRing(1024, 345, 0x4ade80, 240)
      host.setBossBanner('✨ 미로 잠입 성공! HP +25 회복!', 2.2)
      playSound('clear')
      playSound('gong')
      for (const w of wardens) {
        w.hp = 0
        w.sprite.destroy()
        w.shadow.destroy()
        w.eyeGlow.destroy()
        const idx = host.enemies.indexOf(w)
        if (idx !== -1) host.enemies.splice(idx, 1)
      }
    }
  }

  getBossMeta(boss: EnemyEntity): BossHudMeta | null {
    if (boss.kind === 'midboss-f5') {
      const done = this.stealthSeals.filter((s) => s.unlocked).length
      return {
        name: "야간 순찰 '등불 교도관' [잠입 돌파]",
        invulnerable: true,
        status:
          done >= this.stealthSeals.length
            ? '▲ 탈출문 개방! 위로 탈출!'
            : `열쇠 봉인 ${done}/2 · 기둥 은신 · 철쇄 소리 유인!`,
      }
    }
    if (boss.kind !== 'boss-f5') return null
    const name = boss.isRage ? "고독판관 '독방지기 무명' [광폭]" : "고독판관 '독방지기 무명'"
    if (this.soulIsolated) {
      return { name, invulnerable: true, status: '🔒 망령 격리 중 (보스 무적) — 케이지 자물쇠를 부숴 구출!' }
    }
    if ((boss.groggyTimer ?? 0) > 0) {
      return { name, invulnerable: false, status: '⚡ 철퇴 패링/구출 · 그로기! (피해 1.35배)' }
    }
    if (this.blackoutTimer > 0) {
      return { name, invulnerable: false, status: '🌑 소등! 벽 등불을 켜거나 F 철퇴 패링으로 점화!' }
    }
    if (this.compression.phase === 'warning' || this.compression.phase === 'active') {
      return { name, invulnerable: false, status: '🔓 자물쇠 2곳 [F] 빠르게 10연타! (천천히 누르면 감소)' }
    }
    if (boss.isRage) {
      return { name, invulnerable: false, status: '🔥 광폭화 — 공격 속도·탄막 대폭 강화!' }
    }
    return { name, invulnerable: false, status: null }
  }

  clear(): void {
    for (const wl of this.wallLanterns) {
      wl.sprite.destroy()
      wl.glow.destroy()
    }
    this.wallLanterns = []
    for (const ig of this.ironGates) {
      ig.sprite.destroy()
      ig.warnGlow.destroy()
    }
    this.ironGates = []
    for (const sp of this.compression.barSprites) sp.destroy()
    for (const gl of this.compression.barGlows) gl.destroy()
    this.compression = { phase: 'idle', timer: 0, factor: 0, barSprites: [], barGlows: [] }
    this.clearCompressionLocks()
    this.prevFHeld = false
    this.pendingCage?.ring?.destroy()
    this.pendingCage?.glow?.destroy()
    this.pendingCage = null
    this.cageRing?.destroy()
    this.cageRing = undefined
    this.safeZoneGlow?.destroy()
    this.safeZoneGlow = undefined
    this.rageAura?.destroy()
    this.rageAura = undefined
    this.stealthGoalReached = false
    this.destroyStealthObjects()
    this.soulIsolated = false
    this.activeLights = []
    this.searchlightExposure = 0
    this.searchlightAlarmCd = 0
    this.crushHitCd = 0
    this.counterCooldown = 7.5
    this.bossCastFreezeTimer = 0
    this.bossAttackCount = 0
    this.bossGimmickCd = 16.0
    this.bossDash = { active: false, vx: 0, vy: 0, timer: 0, orbTick: 0 }
    this.bossTelegraphs = []
    if (this.overlayDrawn) {
      this.overlayGfx?.clear()
      this.overlayDrawn = false
    }
  }

  destroy(): void {
    this.clear()
    this.overlayGfx?.destroy()
    this.overlayGfx = undefined
  }

  private spawnWallLantern(spec: WallLanternSpec, host: ArenaHost): void {
    const glow = host.scene.add
      .image(spec.x, spec.y - 16, 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xffb347)
      .setScale(1.6)
      .setAlpha(spec.initialLit ? 0.3 : 0.03)
    const sprite = host.scene.add
      .image(spec.x, spec.y - 18, 'lantern-f5')
      .setDepth(43)
      .setScale(0.38)
      .setTint(spec.initialLit ? 0xffffff : 0x52525b)
    this.wallLanterns.push({
      id: spec.id,
      sprite,
      glow,
      x: spec.x,
      y: spec.y,
      radius: spec.radius,
      lit: spec.initialLit,
    })
  }

  private igniteLantern(wl: WallLanternEntity, host: ArenaHost): void {
    wl.lit = true
    wl.sprite.clearTint()
    this.blackoutTimer = 0
    this.lanternBoostTimer = Math.max(this.lanternBoostTimer, 3.0)
    // Stun nearby shadow enemies inside the fresh lantern blast!
    for (const e of host.enemies) {
      if (e.kind === 'shadow' && e.hp > 0 && Math.hypot(e.x - wl.x, e.y - wl.y) <= 260) {
        e.staggerTimer = Math.max(e.staggerTimer, 2.2)
        host.spawnFloatingText(e.x, e.y - 44, '빛 경직!', '#fde047', 600)
      }
    }
    host.spawnRing(wl.x, wl.y - 18, 0xffb347, 230)
    host.spawnLightFlash(wl.x, wl.y - 18, 0xffb347, 2.2, 260)
    playSound('clear')

    if (this.currentShape === 'corridor' && !this.corridorAllLit) {
      const litCount = this.wallLanterns.filter((item) => item.lit).length
      const total = this.wallLanterns.length
      if (litCount >= total) {
        this.corridorAllLit = true
        host.clearEnemyProjectiles()
        for (const e of host.enemies) {
          if (e.hp > 0) e.staggerTimer = Math.max(e.staggerTimer, 2.5)
        }
        host.spawnLightFlash(FLOOR5_CENTER.x, FLOOR5_CENTER.y, 0xfde047, 3.8, 420)
        host.spawnHealOrb?.(FLOOR5_CENTER.x, FLOOR5_CENTER.y, 14, 18)
        host.setBossBanner(`🔓 ${total}/${total} 독방 점등! 어둠 해제 · 보너스 회복!`, 2.6)
        playSound('gong')
      } else {
        host.setNotice(`독방 등불 ${litCount}/${total} — 나머지 칸으로!`, 1.8)
      }
    }
  }

  private getSearchlightOrigin(): { x: number; y: number; range: number; halfAng: number; speed: number } | null {
    if (this.currentShape === 'panopticon') {
      return { x: PANOPTICON_TOWER.x, y: PANOPTICON_TOWER.y - 20, range: 560, halfAng: 0.28, speed: 0.9 }
    }
    if (this.currentShape === 'diamond') {
      return { x: DIAMOND_BOUNDS.cx, y: DIAMOND_BOUNDS.cy - 235, range: 520, halfAng: 0.24, speed: 0.72 }
    }
    return null
  }

  private isSearchlightSuppressed(host: ArenaHost): boolean {
    if (this.currentShape !== 'diamond') return false
    const boss = host.enemies.find((o) => o.kind === 'boss-f5' && o.hp > 0)
    if (!boss || (boss.groggyTimer ?? 0) > 0) return true
    if (this.compression.phase !== 'idle' || this.soulIsolated) return true
    return false
  }

  private isInSearchlight(x: number, y: number): boolean {
    const origin = this.getSearchlightOrigin()
    if (!origin) return false
    const dx = x - origin.x
    const dy = y - origin.y
    const dist = Math.hypot(dx, dy)
    if (dist > origin.range || dist < 60) return false
    const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - this.searchlightAngle))
    return diff <= origin.halfAng
  }

  private updateSearchlight(dt: number, host: ArenaHost): void {
    const origin = this.getSearchlightOrigin()
    if (!origin || this.isSearchlightSuppressed(host)) {
      this.searchlightExposure = 0
      return
    }
    this.searchlightAngle += origin.speed * dt
    this.searchlightAlarmCd = Math.max(0, this.searchlightAlarmCd - dt)

    const isBossRoom = this.currentShape === 'diamond'
    const ox = origin.x
    const oy = origin.y
    const heroInCone = this.isInSearchlight(host.heroX, host.heroY)
    if (heroInCone) {
      this.searchlightExposure += dt
      if (this.searchlightExposure >= (isBossRoom ? 0.45 : 0.4) && this.searchlightAlarmCd <= 0) {
        this.searchlightAlarmCd = isBossRoom ? 2.1 : 1.45
        this.searchlightExposure = 0
        this.lanternDimTimer = Math.max(this.lanternDimTimer, isBossRoom ? 3.2 : 3.6)
        const alarmDmg = isBossRoom ? 14 : 20
        if (host.dashTimer <= 0) {
          host.damageHero(alarmDmg)
        }
        host.shakeCamera(160, 0.008)
        host.spawnRing(host.heroX, host.heroY - 22, 0xff2a3c, 130)
        host.spawnFloatingText(host.heroX, host.heroY - 68, `🚨 감시탑 포착! -${alarmDmg}`, '#ff4d5a', 760)
        const baseAng = Math.atan2(host.heroY - oy, host.heroX - ox)
        const spreadCount = isBossRoom ? 2 : 3
        const spd = isBossRoom ? 340 : 395
        for (let k = -spreadCount; k <= spreadCount; k++) {
          const ang = baseAng + k * 0.16
          host.spawnEnemyOrb(ox, oy, Math.cos(ang) * spd, Math.sin(ang) * spd, isBossRoom ? 14 : 18, 0.88)
        }
        playSound('gong')
      }
    } else {
      this.searchlightExposure = Math.max(0, this.searchlightExposure - dt * 0.6)
    }

    if (this.overlayGfx) {
      const coneColor = heroInCone ? 0xff2a3c : 0xffb347
      const coneAlpha = heroInCone ? 0.28 + Math.min(0.18, this.searchlightExposure * 0.4) : 0.15
      this.overlayGfx.fillStyle(coneColor, coneAlpha)
      this.overlayGfx.beginPath()
      this.overlayGfx.moveTo(ox, oy)
      this.overlayGfx.arc(ox, oy, origin.range, this.searchlightAngle - origin.halfAng, this.searchlightAngle + origin.halfAng)
      this.overlayGfx.closePath()
      this.overlayGfx.fillPath()
      this.overlayDrawn = true
    }
  }

  private spawnIronGate(spec: IronGateSpec, host: ArenaHost): void {
    const warnGlow = host.scene.add
      .image(spec.x, spec.y - 8, 'fx-glow')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff4d5a)
      .setScale(1.15, 0.72)
      .setAlpha(0)
    const sprite = host.scene.add
      .image(spec.x, spec.y, 'gate-f5')
      .setOrigin(0.5, 0.85)
      .setScale(0.42)
      .setAlpha(0)
      .setDepth(20 + spec.y * 0.01)
    this.ironGates.push({
      spec,
      sprite,
      warnGlow,
      state: 'open',
      timer: spec.phaseOffset,
      hitThisClose: false,
    })
  }

  private updateIronGates(dt: number, nowSec: number, host: ArenaHost): void {
    for (const ig of this.ironGates) {
      ig.timer += dt
      const cycle = ig.timer % ig.spec.periodSec
      const warnStart = ig.spec.periodSec - ig.spec.closedSec - 1.1
      const closeStart = ig.spec.periodSec - ig.spec.closedSec
      if (cycle >= closeStart) {
        if (ig.state !== 'closed') {
          ig.state = 'closed'
          ig.sprite.clearTint().setAlpha(0.95)
          ig.warnGlow.setAlpha(0)
          ig.hitThisClose = false
          host.spawnRing(ig.spec.x, ig.spec.y, 0x94a3b8, 56)
        }
        if (
          ig.spec.dealsDamage &&
          !ig.hitThisClose &&
          host.dashTimer <= 0 &&
          Math.abs(host.heroX - ig.spec.x) < ig.spec.halfW &&
          Math.abs(host.heroY - ig.spec.y) < ig.spec.halfH
        ) {
          ig.hitThisClose = true
          host.damageHero(10)
        }
      } else if (cycle >= warnStart) {
        ig.state = 'warning'
        const pulse = 0.28 + Math.sin(nowSec * 18) * 0.16
        ig.sprite.setTint(0xff4d5a).setAlpha(pulse + 0.08)
        ig.warnGlow.setAlpha(pulse)
      } else {
        ig.state = 'open'
        ig.sprite.clearTint().setAlpha(0)
        ig.warnGlow.setAlpha(0)
      }
    }
  }

  private triggerCompression(host: ArenaHost): void {
    if (this.compression.phase !== 'idle') return
    this.compression.phase = 'warning'
    this.compression.timer = 2.0
    this.crushHitCd = 0
    if (!this.firstCompressionShown) {
      this.firstCompressionShown = true
      this.safeZoneGlow?.destroy()
      this.safeZoneGlow = host.scene.add
        .image(DIAMOND_BOUNDS.cx, DIAMOND_BOUNDS.cy, 'fx-glow')
        .setDepth(8)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0x4ade80)
        .setScale(2.8, 1.8)
        .setAlpha(0.32)
      host.spawnFloatingText(DIAMOND_BOUNDS.cx, DIAMOND_BOUNDS.cy - 20, '안전 구역', '#4ade80', 2200)
    }
    host.setNotice('⚠️ 철창 압살 예고! 양쪽 자물쇠를 [F] 연타로 부숴라!', 2.4)
    playSound('gong')
  }

  suppressContactDamage(_e: EnemyEntity): boolean {
    return this.compression.phase === 'active'
  }

  private clearCompressionLocks(): void {
    for (const lk of this.compressionLocks) {
      lk.sprite.destroy()
      lk.ring.destroy()
      lk.label.destroy()
      lk.barBg.destroy()
      lk.barFill.destroy()
    }
    this.compressionLocks = []
  }

  private spawnCompressionLocks(host: ArenaHost): void {
    this.clearCompressionLocks()
    const coords = [
      { x: DIAMOND_BOUNDS.cx - 195, y: DIAMOND_BOUNDS.cy + 16 },
      { x: DIAMOND_BOUNDS.cx + 195, y: DIAMOND_BOUNDS.cy + 16 },
    ]
    for (const c of coords) {
      const ring = host.scene.add
        .image(c.x, c.y - 6, 'fx-ring-brush')
        .setDepth(21)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff4d5a)
        .setScale(0.72, 0.72 * 0.7)
        .setAlpha(0.78)
      const baseScale = 0.34
      const sprite = host.scene.add
        .image(c.x, c.y, 'seal-lock-f5')
        .setOrigin(0.5, 0.78)
        .setScale(baseScale)
        .setTint(0xffc9cf)
        .setDepth(22 + c.y * 0.01)
      const label = host.scene.add
        .text(c.x, c.y - 72, '[F] 빠르게 0/10', {
          fontFamily: 'Noto Sans KR, sans-serif',
          fontSize: '13px',
          fontStyle: 'bold',
          color: '#fde047',
          stroke: '#080808',
          strokeThickness: 3,
        })
        .setOrigin(0.5)
        .setDepth(32)
      const barBg = host.scene.add
        .rectangle(c.x, c.y - 54, 78, 8, 0x0a0a0d, 0.92)
        .setStrokeStyle(1, 0x52525b, 0.9)
        .setDepth(32)
      const barFill = host.scene.add
        .rectangle(c.x - 37, c.y - 54, 0, 6, 0xfde047, 1)
        .setOrigin(0, 0.5)
        .setDepth(33)
      this.compressionLocks.push({
        x: c.x,
        y: c.y,
        taps: 0,
        idleSinceTap: 0,
        broken: false,
        sprite,
        ring,
        label,
        barBg,
        barFill,
        baseScale,
      })
      host.spawnRing(c.x, c.y - 12, 0xff4d5a, 78)
    }
  }

  private updateCompressionWalls(dt: number, nowSec: number, host: ArenaHost): void {
    const fNow = Boolean(host.isFHeld)
    const fJustTapped = fNow && !this.prevFHeld
    this.prevFHeld = fNow

    const comp = this.compression
    if (comp.phase === 'idle') return
    comp.timer -= dt

    if (comp.phase === 'warning') {
      if (this.safeZoneGlow) {
        this.safeZoneGlow.setAlpha(0.24 + Math.sin(nowSec * 8) * 0.1)
      }
      if (comp.timer <= 0) {
        comp.phase = 'active'
        comp.timer = 9.0
        this.safeZoneGlow?.destroy()
        this.safeZoneGlow = undefined
        host.clearEnemyProjectiles()
        this.spawnCompressionLocks(host)
        host.shakeCamera(140, 0.006)
        host.setBossBanner('보스 정지! 자물쇠 2곳 [F] 빠르게 10연타!', 2.4)
      }
    } else if (comp.phase === 'active') {
      comp.factor = Math.min(0.4, comp.factor + dt * 0.24)
      // Rapid F-mash lock cores: 10 taps required, drains quickly if tapping slows down!
      let brokenCount = 0
      const needTaps = 10
      const decayGraceSec = 0.22
      const decayRate = 4.2
      for (const lk of this.compressionLocks) {
        if (lk.broken) {
          brokenCount += 1
          continue
        }
        lk.idleSinceTap += dt
        const draining = lk.taps > 0 && lk.idleSinceTap > decayGraceSec
        if (draining) {
          lk.taps = Math.max(0, lk.taps - decayRate * dt)
        }
        const near = Math.hypot(host.heroX - lk.x, host.heroY - lk.y) <= 108
        const pulse = (near ? 0.82 : 0.7) + Math.sin(nowSec * (near ? 12 : 4.5)) * 0.07
        lk.ring.setRotation(nowSec * (near ? 4.6 : 1.4)).setScale(pulse, pulse * 0.7).setTint(near ? (draining ? 0xff4d5a : 0xfde047) : 0xff4d5a)
        const shown = Math.floor(lk.taps)
        lk.label
          .setText(draining ? `더 빠르게! ${shown}/${needTaps}` : `[F] 빠르게 ${shown}/${needTaps}`)
          .setColor(draining ? '#ff6b74' : near ? '#fde047' : '#ff9ca8')
        const pct = Math.max(0, Math.min(1, lk.taps / needTaps))
        lk.barFill.width = Math.round(74 * pct)
        lk.barFill.setFillStyle(draining ? 0xff4d5a : pct >= 0.7 ? 0x4ade80 : 0xfde047, 1)

        if (near && fJustTapped) {
          lk.taps = Math.min(needTaps, lk.taps + 1)
          lk.idleSinceTap = 0
          playSound('moktak')
          host.shakeCamera(42, 0.0036)
          host.spawnRing(lk.x, lk.y - 12, lk.taps >= 7 ? 0x4ade80 : 0xfde047, 52 + lk.taps * 3)
          lk.sprite.setScale(lk.baseScale * 1.36, lk.baseScale * 0.82)
          host.scene.tweens.add({
            targets: lk.sprite,
            scaleX: lk.baseScale,
            scaleY: lk.baseScale,
            duration: 95,
            ease: 'Quad.easeOut',
          })
          if (lk.taps >= needTaps) {
            lk.broken = true
            brokenCount += 1
            host.spawnLightFlash(lk.x, lk.y - 16, 0xfde047, 2.5, 240)
            host.spawnRing(lk.x, lk.y - 16, 0x4ade80, 130)
            lk.sprite.destroy()
            lk.ring.destroy()
            lk.label.destroy()
            lk.barBg.destroy()
            lk.barFill.destroy()
            playSound('hit')
            host.spawnFloatingText(lk.x, lk.y - 72, `자물쇠 파쇄 (${brokenCount}/${this.compressionLocks.length})!`, '#4ade80', 900)
          } else {
            host.spawnFloatingText(lk.x, lk.y - 76, `딱! ${Math.floor(lk.taps)}/${needTaps}`, '#fde047', 280)
          }
        }
      }

      if (this.compressionLocks.length > 0 && brokenCount >= this.compressionLocks.length) {
        this.clearCompressionLocks()
        comp.phase = 'retracting'
        comp.timer = 1.0
        host.clearEnemyProjectiles()
        const boss = host.enemies.find((o) => o.kind === 'boss-f5' && o.hp > 0)
        if (boss) {
          host.restoreEnemyTint(boss)
          boss.hp = Math.max(1, boss.hp - Math.round(boss.maxHp * 0.06))
          boss.groggyTimer = 2.5
          boss.attackTimer = 2.6
          host.spawnLightFlash(boss.x, boss.y - 54, 0xfde047, 3.2, 300)
          host.spawnRing(boss.x, boss.y - 54, 0xfde047, 240)
        }
        host.triggerHitstop(0.07)
        host.shakeCamera(180, 0.011)
        host.setBossBanner('🔓 철창 해제! 역충격 + 2.5초 그로기!', 2.2)
        playSound('clear')
      } else if (comp.timer <= 0) {
        this.clearCompressionLocks()
        comp.phase = 'retracting'
        comp.timer = 1.2
        const boss = host.enemies.find((o) => o.kind === 'boss-f5' && o.hp > 0)
        if (boss) host.restoreEnemyTint(boss)
        if (host.killHeroInstant) {
          host.killHeroInstant('자물쇠 해제 실패 — 철창 압살 즉사!')
        } else {
          host.damageHero(9999)
        }
      }
    } else {
      this.clearCompressionLocks()
      comp.factor = Math.max(0, comp.factor - dt * 0.28)
      if (comp.factor <= 0.001) {
        comp.factor = 0
        comp.phase = 'idle'
      }
    }

    // Move all 8 perimeter iron gate bars & crimson heat glows inward (no wireframe box!)
    const rx = DIAMOND_BOUNDS.rx * (1 - comp.factor) * 0.9
    const ry = DIAMOND_BOUNDS.ry * (1 - comp.factor) * 0.9
    const offsets = [
      [-rx * 0.5, -ry * 0.5],
      [0, -ry],
      [rx * 0.5, -ry * 0.5],
      [rx, 0],
      [rx * 0.5, ry * 0.5],
      [0, ry],
      [-rx * 0.5, ry * 0.5],
      [-rx, 0],
    ]
    const pulse = comp.phase === 'warning' ? 0.34 + Math.sin(nowSec * 18) * 0.16 : 0
    const alpha = comp.phase === 'warning' ? pulse + 0.16 : comp.factor > 0 ? 0.95 : 0
    const glowAlpha = comp.phase === 'warning' ? pulse * 1.15 : comp.phase === 'active' ? 0.36 + Math.sin(nowSec * 14) * 0.12 : comp.factor > 0 ? 0.18 : 0
    for (let i = 0; i < comp.barSprites.length && i < offsets.length; i++) {
      const bx = DIAMOND_BOUNDS.cx + offsets[i][0]
      const by = DIAMOND_BOUNDS.cy + offsets[i][1]
      const sp = comp.barSprites[i]
      sp.setPosition(bx, by).setAlpha(alpha)
      if (comp.phase === 'warning') sp.setTint(0xff4d5a)
      else sp.clearTint()
      const gl = comp.barGlows[i]
      if (gl) gl.setPosition(bx, by - 12).setAlpha(glowAlpha)
    }
  }

  private queueCage(x: number, y: number, host: ArenaHost): void {
    this.pendingCage?.ring?.destroy()
    this.pendingCage?.glow?.destroy()
    const glow = host.scene.add
      .image(x, y - 14, 'fx-glow')
      .setDepth(42)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff4d5a)
      .setScale(0.9)
      .setAlpha(0.28)
    const ring = host.scene.add
      .image(x, y - 14, 'fx-ring-brush')
      .setDepth(43)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff4d5a)
      .setScale(0.85, 0.85 * 0.72)
      .setAlpha(0.68)
    this.pendingCage = { x, y, timer: 0.85, maxTimer: 0.85, ring, glow }
    host.spawnRing(x, y - 14, 0xffac1c, 74)
  }

  private pushKeyBarrageTelegraph(e: EnemyEntity, dx: number, dy: number, isRage: boolean): void {
    const baseAng = Math.atan2(dy, dx)
    const halfCount = isRage ? 4 : 3
    const stepAng = isRage ? 0.15 : 0.17
    const color = isRage ? 0xff4d5a : 0xffac1c
    for (let k = -halfCount; k <= halfCount; k++) {
      const ang = baseAng + k * stepAng
      this.bossTelegraphs.push({
        kind: 'line',
        x1: e.x,
        y1: e.y - 52,
        x2: e.x + Math.cos(ang) * 230,
        y2: e.y - 52 + Math.sin(ang) * 230,
        color,
        width: 2.2,
        timer: 0.28,
      })
    }
  }

  private triggerBlackout(host: ArenaHost): void {
    this.blackoutTimer = 5.0
    for (const wl of this.wallLanterns) {
      wl.lit = false
      wl.sprite.setTint(0x52525b)
    }
    host.setNotice('🌑 소등! 벽 등불 재점화!', 2.0)
    playSound('hit')
  }
}
