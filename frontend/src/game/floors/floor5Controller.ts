import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, ProjEntity } from '../arenaTypes.ts'
import { ENEMY_ROLES, stepEchoAI, stepJailerAI, stepShadowAI } from '../enemyBehavior.ts'
import { ARENA } from '../floor1Layout.ts'
import {
  CORRIDOR_WALLS,
  DIAMOND_BOUNDS,
  FLOOR5_CENTER,
  FLOOR5_ROOMS,
  PANOPTICON_TOWER,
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
  const halfCount = isRage ? 5 : 4
  const stepAng = isRage ? 0.15 : 0.17
  const speed = isRage ? 360 : 315
  for (let k = -halfCount; k <= halfCount; k++) {
    const ang = baseAng + k * stepAng
    host.telegraphGfx.lineStyle(2, isRage ? 0xff4d5a : 0xffac1c, 0.48)
    host.telegraphGfx.lineBetween(e.x, e.y - 52, e.x + Math.cos(ang) * 200, e.y - 52 + Math.sin(ang) * 200)
  }
  host.scene.time.delayedCall(420, () => {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    for (let k = -halfCount; k <= halfCount; k++) {
      const ang = baseAng + k * stepAng
      host.spawnEnemyOrb(e.x, e.y - 52, Math.cos(ang) * speed, Math.sin(ang) * speed, isRage ? 16 : 14, 0.85)
    }
    host.spawnRing(e.x, e.y - 52, isRage ? 0xff4d5a : 0xffac1c, 120)
  })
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
  host.spawnRing(e.x, e.y - 36, isRage ? 0xff2a3c : 0xffac1c, range * 0.45)
  host.scene.time.delayedCall(700, () => {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    host.shakeCamera(200, 0.011)
    host.spawnRing(e.x, e.y - 16, isRage ? 0xff2a3c : 0xf59e0b, range)
    // Earthquake shockwave rings — dash (SPACE) over them!
    host.spawnShockwaveRing(e.x, e.y - 12, 540, 325, isRage ? 20 : 16, 0xff6b35)
    if (isRage) {
      host.scene.time.delayedCall(520, () => {
        if (!host.runEnded && !host.roomPaused && !host.floorIntroPaused && e.hp > 0) {
          host.spawnShockwaveRing(e.x, e.y - 12, 560, 345, 20, 0xff2a3c)
        }
      })
    }
    const hdx = host.heroX - e.x
    const hdy = host.heroY - e.y
    const hDist = Math.hypot(hdx, hdy)
    if (hDist <= range && host.dashTimer <= 0) {
      const angDiff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(hdy, hdx) - baseAng))
      if (angDiff <= spread) {
        host.damageHero(isRage ? 24 : 20)
        onHeroDimmed()
      }
    }
    const sparks = isRage ? 11 : 9
    for (let k = 0; k < sparks; k++) {
      const ang = baseAng + ((k / (sparks - 1)) - 0.5) * spread * 2.4
      host.spawnEnemyOrb(e.x, e.y - 24, Math.cos(ang) * (isRage ? 360 : 305), Math.sin(ang) * (isRage ? 360 : 305), 14, 0.8)
    }
  })
}

export function castBossF5SummonShadows(e: EnemyEntity, host: ArenaHost): void {
  const activeShadows = host.enemies.filter((o) => o.kind === 'shadow' && o.hp > 0).length
  if (activeShadows < 4) {
    const count = Math.min(2, 4 - activeShadows)
    for (let i = 0; i < count; i++) {
      const ox = i === 0 ? -240 : 240
      host.spawnPortalEnemy('shadow', Phaser.Math.Clamp(e.x + ox, 520, 1528), Phaser.Math.Clamp(e.y + 45, 430, 780), false)
    }
  }
  if (e.isRage) {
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
  readonly ownedEnemyKinds = ['shadow', 'jailer', 'echo', 'cage', 'boss-f5'] as const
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
  private corridorAllLit = false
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
  private overlayGfx?: Phaser.GameObjects.Graphics
  private overlayDrawn = false
  private compression: CompressionState = { phase: 'idle', timer: 0, factor: 0, barSprites: [], barGlows: [] }

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-shadow-f5', '/game/sprites/mob-shadow-f5.webp')
    scene.load.image('mob-jailer-f5', '/game/sprites/mob-jailer-f5.webp')
    scene.load.image('mob-echo-f5', '/game/sprites/mob-echo-f5.webp')
    scene.load.image('boss-f5', '/game/sprites/boss-f5.webp')
    scene.load.image('boss-f5-rage', '/game/sprites/boss-f5-rage.webp')
    scene.load.image('pillar-f5', '/game/props/pillar-f5.webp')
    scene.load.image('gate-f5', '/game/props/gate-f5.webp')
    scene.load.image('lantern-f5', '/game/props/lantern-f5.webp')
    scene.load.image('cage-f5', '/game/props/cage-f5.webp')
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
    this.corridorAllLit = false
    this.safeZoneGlow?.destroy()
    this.safeZoneGlow = undefined
    this.lanternBoostTimer = 0
    this.lanternDimTimer = 0
    this.blackoutTimer = 0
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
      this.counterCooldown = 7.0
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
    this.lanternBoostTimer = Math.max(0, this.lanternBoostTimer - dt)
    this.lanternDimTimer = Math.max(0, this.lanternDimTimer - dt)
    this.blackoutTimer = Math.max(0, this.blackoutTimer - dt)

    if (this.overlayDrawn) {
      this.overlayGfx?.clear()
      this.overlayDrawn = false
    }

    // Room 14 first isolation teaching event
    if (this.currentShape === 'panopticon' && !this.room14CageTriggered && this.roomElapsed >= 8.5) {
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

    // Panopticon rotating watchtower searchlight (Room 14)
    this.updateSearchlight(dt, host)

    // Compression walls (Room 15)
    this.updateCompressionWalls(dt, nowSec, host)

    // Dynamic lantern darkness redraw
    const heroLightRadius =
      this.blackoutTimer > 0
        ? HERO_BLACKOUT_LANTERN
        : this.lanternDimTimer > 0
          ? HERO_DIM_LANTERN
          : this.lanternBoostTimer > 0
            ? HERO_BOOST_LANTERN
            : HERO_BASE_LANTERN
    this.activeLights.length = 0
    this.activeLights.push({ x: host.heroX, y: host.heroY - 22, radius: heroLightRadius })
    for (const wl of this.wallLanterns) {
      if (wl.lit) {
        this.activeLights.push({ x: wl.x, y: wl.y - 12, radius: wl.radius })
      }
    }
    host.redrawDynamicDarkness(0x030408, this.blackoutTimer > 0 ? 0.94 : 0.87, this.activeLights)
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

    // Boss: 고독판관 '독방지기 무명' (+ HP 33% Rage Transformation!)
    if ((e.groggyTimer ?? 0) > 0) {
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

    const speedMult = isRage ? 0.86 : 0.66
    e.x += (dx / dist) * e.speed * speedMult * moveMult * dt + e.vx * dt
    e.y += (dy / dist) * e.speed * speedMult * moveMult * dt + e.vy * dt
    e.attackTimer -= dt

    const stage = e.phaseStage ?? 0
    if (stage === 0 && e.hp <= e.maxHp * 0.66) {
      e.phaseStage = 1
      castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
      for (const sp of FLOOR5_ROOMS[2].bossPhase2Summons ?? []) {
        host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
      }
      host.setBossBanner('독방지기 무명 — "동료를 가두마! 케이지를 부숴보아라!"', 2.4)
      playSound('gong')
    } else if (!this.compressionTriggered && e.hp <= e.maxHp * 0.5 && !this.soulIsolated) {
      this.compressionTriggered = true
      castBossF5CompressWalls((h) => this.triggerCompression(h), host)
      host.setBossBanner('독방지기 무명 — "철창이 좁아진다! 중앙으로 모여라!"', 2.4)
      playSound('gong')
    } else if (stage === 1 && e.hp <= e.maxHp * 0.33) {
      e.phaseStage = 2
      e.isRage = true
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
        this.counterCooldown = isRage ? 8.5 : 10.5
        host.startJustSpaceCounter({
          title: '철퇴 소등 강타! 타이밍 맞춰 F 패링!',
          boss: e,
          durationSec: 0.95,
          windowSec: 0.38,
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
            e.groggyTimer = 2.5
            e.attackTimer = 2.8
            host.spawnLightFlash(e.x, e.y - 54, 0xffb347, 3.4, 340)
            host.spawnRing(e.x, e.y - 54, 0xfde047, 250)
            host.spawnHealOrb?.(e.x, e.y + 46, 14, 18)
            host.setBossBanner('⚡ 철퇴 패링! 전체 점화 + 그로기!', 2.0)
            playSound('clear')
          },
          onFail: () => {
            this.lanternDimTimer = Math.max(this.lanternDimTimer, 3.8)
            host.damageHero(isRage ? 24 : 20)
            host.spawnShockwaveRing(e.x, e.y - 12, 540, 340, isRage ? 24 : 20, 0xff2a3c)
            host.setBossBanner('패링 실패! 철퇴 충격파 + 등불 어두워짐!', 2.0)
          },
        })
        return
      }
    }

    if (e.attackTimer <= 0) {
      const cdMult = isRage ? 0.78 : 1.0
      if (this.soulIsolated) {
        // Keep boss calmer while player is destroying the cage
        e.attackTimer = 2.6 * cdMult
        castBossF5KeyBarrage(e, dx, dy, host)
        return
      }
      e.patternStep = (e.patternStep + 1) % 6
      if (e.patternStep === 0) {
        e.attackTimer = 2.4 * cdMult
        castBossF5KeyBarrage(e, dx, dy, host)
      } else if (e.patternStep === 1) {
        e.attackTimer = 2.8 * cdMult
        castBossF5MaceSlam(e, dx, dy, () => {
          this.lanternDimTimer = Math.max(this.lanternDimTimer, 3.2)
        }, host)
      } else if (e.patternStep === 2) {
        e.attackTimer = 2.6 * cdMult
        if (this.compression.phase === 'active') castBossF5KeyBarrage(e, dx, dy, host)
        else castBossF5SummonShadows(e, host)
      } else if (e.patternStep === 3) {
        e.attackTimer = 2.9 * cdMult
        if (this.compression.phase === 'idle') castBossF5CompressWalls((h) => this.triggerCompression(h), host)
        else castBossF5KeyBarrage(e, dx, dy, host)
      } else if (e.patternStep === 4) {
        e.attackTimer = 2.7 * cdMult
        if (!host.enemies.some((o) => o.kind === 'cage' && o.hp > 0)) {
          castBossF5IsolateSoul(this.cageSpots, (x, y, h) => this.queueCage(x, y, h), host)
        } else {
          castBossF5MaceSlam(e, dx, dy, () => {
            this.lanternDimTimer = Math.max(this.lanternDimTimer, 3.2)
          }, host)
        }
      } else {
        e.attackTimer = 2.8 * cdMult
        castBossF5Blackout((h) => this.triggerBlackout(h), host)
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
      // Room 13 side-cell bonus mechanic: enemies resist 25% until all 4 cell lanterns are lit
      if (this.currentShape === 'corridor' && !this.corridorAllLit) {
        return { blocked: false, dmg: Math.max(1, Math.round(dmg * 0.75)) }
      }
    }
    // Boss invulnerable while soul companion is caged!
    if (e.kind === 'boss-f5' && this.soulIsolated) {
      if (!isDot && (e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 0.5
        host.spawnRing(e.x, e.y - 54, 0xff4d5a, 78)
        host.spawnFloatingText(e.x, e.y - 135, '케이지 파괴 먼저!', '#ff6b74', 560)
      }
      return { blocked: true, dmg: 0 }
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
        boss.groggyTimer = 3.0
        boss.attackTimer = 3.2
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

  getBossMeta(boss: EnemyEntity): BossHudMeta | null {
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
      return { name, invulnerable: false, status: '⛓️ 철창 압축 중 — 중앙 안전 레인 유지!' }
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
    this.pendingCage?.ring?.destroy()
    this.pendingCage?.glow?.destroy()
    this.pendingCage = null
    this.cageRing?.destroy()
    this.cageRing = undefined
    this.safeZoneGlow?.destroy()
    this.safeZoneGlow = undefined
    this.rageAura?.destroy()
    this.rageAura = undefined
    this.soulIsolated = false
    this.activeLights = []
    this.searchlightExposure = 0
    this.searchlightAlarmCd = 0
    this.crushHitCd = 0
    this.counterCooldown = 7.0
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

  private isInSearchlight(x: number, y: number): boolean {
    if (this.currentShape !== 'panopticon') return false
    const dx = x - PANOPTICON_TOWER.x
    const dy = y - PANOPTICON_TOWER.y
    const dist = Math.hypot(dx, dy)
    if (dist > 560 || dist < 60) return false
    const diff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - this.searchlightAngle))
    return diff <= 0.28
  }

  private updateSearchlight(dt: number, host: ArenaHost): void {
    if (this.currentShape !== 'panopticon') return
    this.searchlightAngle += 0.74 * dt
    this.searchlightAlarmCd = Math.max(0, this.searchlightAlarmCd - dt)

    const ox = PANOPTICON_TOWER.x
    const oy = PANOPTICON_TOWER.y - 20
    const heroInCone = this.isInSearchlight(host.heroX, host.heroY)
    if (heroInCone) {
      this.searchlightExposure += dt
      if (this.searchlightExposure >= 0.82 && this.searchlightAlarmCd <= 0) {
        this.searchlightAlarmCd = 2.6
        this.searchlightExposure = 0
        host.spawnRing(host.heroX, host.heroY - 22, 0xff4d5a, 110)
        host.spawnFloatingText(host.heroX, host.heroY - 66, '🚨 감시탑 포착!', '#ff4d5a', 680)
        const baseAng = Math.atan2(host.heroY - oy, host.heroX - ox)
        for (let k = -2; k <= 2; k++) {
          const ang = baseAng + k * 0.19
          host.spawnEnemyOrb(ox, oy, Math.cos(ang) * 340, Math.sin(ang) * 340, 15, 0.85)
        }
        playSound('gong')
      }
    } else {
      this.searchlightExposure = Math.max(0, this.searchlightExposure - dt * 0.8)
    }

    if (this.overlayGfx) {
      const coneColor = heroInCone ? 0xff4d5a : 0xffb347
      this.overlayGfx.fillStyle(coneColor, heroInCone ? 0.22 : 0.13)
      this.overlayGfx.beginPath()
      this.overlayGfx.moveTo(ox, oy)
      this.overlayGfx.arc(ox, oy, 560, this.searchlightAngle - 0.28, this.searchlightAngle + 0.28)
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
    host.setNotice('⚠️ 철창 압살 예고! 중앙 녹색 구역으로 대피!', 2.2)
    playSound('gong')
  }

  private updateCompressionWalls(dt: number, nowSec: number, host: ArenaHost): void {
    const comp = this.compression
    if (comp.phase === 'idle') return
    comp.timer -= dt

    if (comp.phase === 'warning') {
      if (this.safeZoneGlow) {
        this.safeZoneGlow.setAlpha(0.24 + Math.sin(nowSec * 8) * 0.1)
      }
      if (comp.timer <= 0) {
        comp.phase = 'active'
        comp.timer = 4.5
        this.safeZoneGlow?.destroy()
        this.safeZoneGlow = undefined
        host.shakeCamera(140, 0.006)
      }
    } else if (comp.phase === 'active') {
      comp.factor = Math.min(0.4, comp.factor + dt * 0.34)
      this.crushHitCd = Math.max(0, this.crushHitCd - dt)
      const rx = DIAMOND_BOUNDS.rx * (1 - comp.factor)
      const ry = DIAMOND_BOUNDS.ry * (1 - comp.factor)
      const heroNorm = Math.abs(host.heroX - DIAMOND_BOUNDS.cx) / rx + Math.abs(host.heroY - DIAMOND_BOUNDS.cy) / ry
      // Physically traps player inside shrinking diamond & burns anyone hugging the closing bars!
      if (heroNorm >= 0.88 && this.crushHitCd <= 0 && host.dashTimer <= 0) {
        this.crushHitCd = 1.0
        host.damageHero(16)
        host.shakeCamera(160, 0.009)
        host.spawnRing(host.heroX, host.heroY - 18, 0xff2a3c, 68)
        host.spawnFloatingText(host.heroX, host.heroY - 58, '철창 압살!', '#ff4d5a', 600)
      }
      if (comp.timer <= 0) {
        comp.phase = 'retracting'
        comp.timer = 1.2
      }
    } else {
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
