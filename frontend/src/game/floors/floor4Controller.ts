import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, PillarEntity, ProjEntity } from '../arenaTypes.ts'
import { stepButterflyAI, stepJiangshiAI, stepParrotAI } from '../enemyBehavior.ts'
import { ARENA, PILLAR_COLLIDER } from '../floor1Layout.ts'
import {
  FLOOR4_CENTER,
  FLOOR4_ROOMS,
  clampToFloor4Bounds,
  computeMirrorShieldHp,
  computeRepoUniqueness,
  reflectVelocityAcrossNormal,
  type Floor4Shape,
  type MirrorWallSpec,
} from '../floor4Layout.ts'
import { playSound } from '../sound.ts'
import { AXIS_META } from '../types.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'

interface MirrorWallEntity {
  sprites: Phaser.GameObjects.Image[]
  x: number
  y1: number
  y2: number
  halfWidth: number
}

interface FloorOrbEntity {
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  isFake: boolean
  life: number
  bobPhase: number
}

// Standalone reusable Floor 4 Boss patterns (kept importable for future 염라대왕 pattern reuse)
export function castBossF4ReflectVolley(e: EnemyEntity, dx: number, dy: number, host: ArenaHost): void {
  const baseAng = Math.atan2(dy, dx)
  const phase3 = (e.phaseStage ?? 0) >= 2
  const spd = phase3 ? 380 : 315
  for (let k = -2; k <= 2; k++) {
    const ang = baseAng + k * 0.24
    host.telegraphGfx.lineStyle(2, 0x2dd4bf, 0.55)
    host.telegraphGfx.lineBetween(e.x, e.y - 54, e.x + Math.cos(ang) * 210, e.y - 54 + Math.sin(ang) * 210)
  }
  host.scene.time.delayedCall(450, () => {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    for (let k = -2; k <= 2; k++) {
      const ang = baseAng + k * 0.24
      host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * spd, Math.sin(ang) * spd, 14, 0.85, 2)
    }
    host.spawnRing(e.x, e.y - 54, 0x2dd4bf, 110)
  })
}

export function castBossF4SummonDoppelganger(e: EnemyEntity, count: number, host: ArenaHost): void {
  const active = host.enemies.filter((o) => o.kind === 'doppelganger' && o.hp > 0).length
  const spawnCount = Math.min(count, 2 - active)
  if (spawnCount <= 0) return
  host.spawnLightFlash(e.x, e.y - 45, 0xc084fc, 2.2, 240)
  for (let i = 0; i < spawnCount; i++) {
    const ox = i === 0 ? -190 : 190
    host.spawnPortalEnemy('doppelganger', Phaser.Math.Clamp(e.x + ox, 440, 1608), e.y + 40, false)
  }
}

export function castBossF4ActivateMirrorShield(e: EnemyEntity, host: ArenaHost): void {
  const uniq = host.profileMode === 'solo' ? 0.5 : computeRepoUniqueness(host.profileAxes)
  const shieldHp = computeMirrorShieldHp(620, uniq)
  e.mirrorShieldMax = shieldHp
  e.mirrorShieldHp = shieldHp
  host.spawnRing(e.x, e.y - 52, 0x2dd4bf, 145)
  host.setBossBanner('🪞 거울 실드 전개! 측면·반사각으로 깨뜨려라!', 1.6)
  playSound('gong')
}

export function castBossF4IllusionOrbs(
  e: EnemyEntity,
  spawnOrb: (x: number, y: number, isFake: boolean, host: ArenaHost) => void,
  host: ArenaHost
): void {
  for (let i = 0; i < 5; i++) {
    const ang = (Math.PI * 2 * i) / 5 + Math.random() * 0.4
    const dist = 190 + Math.random() * 140
    const isFake = i >= 2
    spawnOrb(e.x + Math.cos(ang) * dist, e.y + Math.sin(ang) * dist * 0.65, isFake, host)
  }
  host.spawnRing(e.x, e.y - 40, 0xf5c542, 130)
}

export class Floor4Controller implements FloorController {
  readonly floor = 4
  readonly ownedEnemyKinds = ['jiangshi', 'butterfly', 'parrot', 'doppelganger', 'boss-f4'] as const
  readonly theme = {
    fogFill: 0x0c0e1d,
    fogAlpha: 0.78,
    groundMistTint: 0x26314a,
    mistTint: 0x3a4a70,
    entryRingTint: 0x2dd4bf,
  } as const

  private mirrorWalls: MirrorWallEntity[] = []
  private floorOrbs: FloorOrbEntity[] = []
  private currentShape: Floor4Shape = 'rect'
  private bossOverlayGfx?: Phaser.GameObjects.Graphics
  private boundsGfx?: Phaser.GameObjects.Graphics
  private bossOverlayDrawn = false
  private boundsDrawn = false

  preload(scene: Phaser.Scene): void {
    scene.load.image('arena-f4-r1', '/game/arenas/floor4-room1.webp')
    scene.load.image('arena-f4-r2', '/game/arenas/floor4-room2.webp')
    scene.load.image('arena-f4-r3', '/game/arenas/floor4-room3.webp')
    scene.load.image('mob-jiangshi-f4', '/game/sprites/mob-jiangshi-f4.webp')
    scene.load.image('mob-butterfly-f4', '/game/sprites/mob-butterfly-f4.webp')
    scene.load.image('mob-parrot-f4', '/game/sprites/mob-parrot-f4.webp')
    scene.load.image('boss-f4', '/game/sprites/boss-f4.webp')
    scene.load.image('boss-f4-rage', '/game/sprites/boss-f4-rage.webp')
    scene.load.image('pillar-f4', '/game/props/pillar-f4.webp')
    scene.load.image('mirrorwall-f4', '/game/props/mirrorwall-f4.webp')
    scene.load.image('orb-fake-f4', '/game/fx/orb-fake-f4.webp')
  }

  init(host: ArenaHost): void {
    this.bossOverlayGfx = host.scene.add.graphics().setDepth(34)
    this.boundsGfx = host.scene.add.graphics().setDepth(5).setBlendMode(Phaser.BlendModes.ADD)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR4_ROOMS[roomIndexInFloor] ?? FLOOR4_ROOMS[0]
    this.currentShape = layout.shape
    this.drawFloor4Bounds(layout.shape)
    for (const p of layout.pillars) {
      host.spawnPillar(p.x, p.y, 'pillar-f4', true, true, Boolean(p.orbiting))
    }
    for (const z of layout.slowZones) {
      host.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    for (const mw of layout.mirrorWalls) {
      this.spawnMirrorWall(mw, host)
    }
    if (roomIndexInFloor === 0) {
      host.setBossBanner('4층 거울지옥 — 거울 벽에 부적을 튕기면 1.25배 반사 보너스!', 2.2)
      playSound('gong')
    } else if (roomIndexInFloor === 2) {
      host.setBossBanner("투영판관 '천면거울' — \"닮은 얼굴들 속에서 진짜가 누군지 비춰보자…\"", 2.2)
      playSound('gong')
    }
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    this.updateFloorOrbs(dt, nowSec, host)
  }

  onProjectileStep(p: ProjEntity, host: ArenaHost): 'keep' | 'reflected' | 'destroyed' {
    // Central mirror wall reflection (zero self-damage + 1.25x player dmg bonus)
    for (const mw of this.mirrorWalls) {
      if (Math.abs(p.x - mw.x) < mw.halfWidth + p.radius * 0.45 && p.y >= mw.y1 && p.y <= mw.y2) {
        if ((p.mirrorBouncesLeft ?? 0) > 0) {
          const nx = p.x < mw.x ? -1 : 1
          const ref = reflectVelocityAcrossNormal(p.vx, p.vy, nx, 0)
          p.vx = ref.vx
          p.vy = ref.vy
          p.x = mw.x + nx * (mw.halfWidth + p.radius * 0.6 + 2)
          p.mirrorBouncesLeft = (p.mirrorBouncesLeft ?? 0) - 1
          p.hitIds.clear()
          p.sprite.setRotation(Math.atan2(p.vy, p.vx))
          if (!p.fromEnemy) {
            p.dmg = Math.round(p.dmg * 1.25)
            p.sprite.setTint(0x22d3ee)
            p.glow?.setTint(0x22d3ee)
            host.spawnRing(p.x, p.y, 0x22d3ee, 28)
          } else {
            host.spawnRing(p.x, p.y, 0xc084fc, 22)
          }
          return 'reflected'
        }
        return 'destroyed'
      }
    }

    // Player projectiles shatter Floor 4 fake illusion orbs harmlessly
    if (!p.fromEnemy && this.floorOrbs.length > 0) {
      for (let oi = this.floorOrbs.length - 1; oi >= 0; oi--) {
        const fo = this.floorOrbs[oi]
        if (fo.isFake && Math.hypot(p.x - fo.x, p.y - (fo.y - 14)) <= p.radius + 22) {
          host.spawnRing(fo.x, fo.y - 14, 0xc084fc, 42)
          fo.sprite.destroy()
          fo.glow.destroy()
          this.floorOrbs.splice(oi, 1)
          if (p.pierceLeft > 0) {
            p.pierceLeft -= 1
            return 'keep'
          }
          return 'destroyed'
        }
      }
    }
    return 'keep'
  }

  onPillarHit(p: ProjEntity, pil: PillarEntity, host: ArenaHost): boolean {
    if (!pil.isMirror || (p.mirrorBouncesLeft ?? 0) <= 0) return false
    const dx = p.x - pil.x
    const dy = p.y - pil.y
    const nx = Math.abs(dx / pil.rx) > Math.abs(dy / pil.ry) ? (dx >= 0 ? 1 : -1) : 0
    const ny = nx === 0 ? (dy >= 0 ? 1 : -1) : 0
    const ref = reflectVelocityAcrossNormal(p.vx, p.vy, nx, ny)
    p.vx = ref.vx
    p.vy = ref.vy
    p.x = pil.x + nx * (pil.rx + 8)
    p.y = pil.y + ny * (pil.ry + 26)
    p.mirrorBouncesLeft = (p.mirrorBouncesLeft ?? 0) - 1
    p.hitIds.clear()
    p.sprite.setRotation(Math.atan2(p.vy, p.vx))
    if (!p.fromEnemy) {
      p.dmg = Math.round(p.dmg * 1.25)
      p.sprite.setTint(0x22d3ee)
      p.glow?.setTint(0x22d3ee)
      host.spawnRing(p.x, p.y, 0x22d3ee, 28)
    }
    return true
  }

  clampBounds(x: number, y: number, r: number): { x: number; y: number } {
    const clamped = clampToFloor4Bounds(x, y, this.currentShape, r)
    let nx = clamped.x
    const ny = clamped.y
    for (const mw of this.mirrorWalls) {
      if (ny >= mw.y1 - r * 0.4 && ny <= mw.y2 + r * 0.4) {
        const minX = mw.halfWidth + r * 0.7
        if (Math.abs(nx - mw.x) < minX) {
          nx = mw.x + (nx < mw.x ? -minX : minX)
        }
      }
    }
    return { x: nx, y: ny }
  }

  beginEnemyFrame(): void {
    if (this.bossOverlayDrawn) {
      this.bossOverlayGfx?.clear()
      this.bossOverlayDrawn = false
    }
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
    if (e.kind === 'jiangshi') {
      const { mx, my } = stepJiangshiAI({
        x: e.x,
        y: e.y,
        heroX: host.heroX,
        heroY: host.heroY,
        speed: e.speed,
        staggerTimer: e.staggerTimer,
        heroVelX: host.heroX - host.prevHeroX,
        mirrorSign: e.orbitDir,
      })
      e.x += (mx + e.vx) * dt
      e.y += (my + e.vy) * dt
      return
    }

    if (e.kind === 'butterfly') {
      const res = stepButterflyAI(
        { phase: e.butterflyPhase ?? 'hover', timer: e.attackTimer, orbitDir: e.orbitDir },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
      )
      const prevP = e.butterflyPhase
      e.butterflyPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.orbitDir = res.nextState.orbitDir
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.butterflyPhase) host.restoreEnemyTint(e)
      if (res.dropOrb) {
        this.spawnFloorOrb(e.x, e.y + 12, true, host)
        host.spawnRing(e.x, e.y, 0xc084fc, 44)
      }
      return
    }

    if (e.kind === 'parrot') {
      const res = stepParrotAI(
        { phase: e.parrotPhase ?? 'orbit', timer: e.attackTimer, orbitDir: e.orbitDir },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
      )
      const prevP = e.parrotPhase
      e.parrotPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.orbitDir = res.nextState.orbitDir
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.parrotPhase) host.restoreEnemyTint(e)
      if (e.parrotPhase === 'telegraph') {
        host.telegraphGfx.lineStyle(2.5, AXIS_META[host.mainAxis].tint, 0.78)
        host.telegraphGfx.strokeCircle(e.x, e.y - 26, 30)
      }
      if (res.castMimic) {
        const baseAng = Math.atan2(dy, dx)
        const mimicColor = AXIS_META[host.mainAxis].tint
        if (host.mainAxis === 'frontend') {
          for (let k = -2; k <= 2; k++) {
            const ang = baseAng + k * 0.18
            host.spawnEnemyOrb(e.x, e.y - 26, Math.cos(ang) * 345, Math.sin(ang) * 345, e.dmg, 0.78, 1)
          }
        } else if (host.mainAxis === 'backend') {
          for (const delay of [0, 180, 360]) {
            host.scene.time.delayedCall(delay, () => {
              if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
              const ang = Math.atan2(host.heroY - e.y, host.heroX - e.x)
              host.spawnEnemyOrb(e.x, e.y - 26, Math.cos(ang) * 365, Math.sin(ang) * 365, e.dmg, 0.84, 1)
            })
          }
        } else if (host.mainAxis === 'data') {
          for (const off of [-0.18, 0.18]) {
            const ang = baseAng + off
            host.spawnEnemyOrb(e.x, e.y - 26, Math.cos(ang) * 300, Math.sin(ang) * 300, e.dmg, 0.78, 1)
          }
          const sx = Phaser.Math.Clamp(host.heroX, ARENA.minX + 100, ARENA.maxX - 100)
          const sy = Phaser.Math.Clamp(host.heroY, ARENA.minY + 90, ARENA.maxY - 90)
          const g = host.scene.add.graphics().setDepth(9)
          const decal = host.scene.add
            .image(sx, sy, 'fx-stamp-ring')
            .setDepth(8)
            .setDisplaySize(172, 118)
            .setTint(0x4ade80)
            .setAlpha(0.7)
          const label = host.scene.add
            .text(sx, sy, 'JOIN', {
              fontFamily: 'JetBrains Mono, monospace',
              fontSize: '20px',
              fontStyle: 'bold',
              color: '#4ade80',
              stroke: '#0a0a0d',
              strokeThickness: 3,
            })
            .setOrigin(0.5)
            .setDepth(10)
          host.pushZone({ g, decal, label, x: sx, y: sy, w: 152, h: 104, kind: 'seal', life: 1.0, maxLife: 1.0 })
        } else {
          host.spawnRing(e.x, e.y - 26, 0xf87171, 140)
          if (Math.hypot(host.heroX - e.x, host.heroY - e.y) <= 140 && host.dashTimer <= 0) {
            host.damageHero(e.dmg)
          }
          for (let k = 0; k < 6; k++) {
            const ang = baseAng + (Math.PI * 2 * k) / 6
            host.spawnEnemyOrb(e.x, e.y - 26, Math.cos(ang) * 265, Math.sin(ang) * 265, e.dmg, 0.76, 1)
          }
        }
        host.spawnRing(e.x, e.y - 26, mimicColor, 54)
      }
      return
    }

    if (e.kind === 'doppelganger') {
      const angToHero = Math.atan2(dy, dx)
      const tx = -Math.sin(angToHero) * e.orbitDir * e.speed + (dist > 280 ? Math.cos(angToHero) * e.speed * 0.65 : 0)
      const ty = Math.cos(angToHero) * e.orbitDir * e.speed + (dist > 280 ? Math.sin(angToHero) * e.speed * 0.65 : 0)
      e.x += (tx + e.vx) * dt
      e.y += (ty + e.vy) * dt
      e.attackTimer -= dt
      if (e.attackTimer <= 0) {
        e.attackTimer = 2.0
        host.spawnEnemyOrb(e.x, e.y - 12, Math.cos(angToHero) * 310, Math.sin(angToHero) * 310, e.dmg, 0.76, 1)
      }
      return
    }

    // Boss: 천면거울
    const fLen = Math.hypot(dx, dy) || 1
    e.facingX = dx / fLen
    e.facingY = dy / fLen

    if (this.bossOverlayGfx) {
      if ((e.mirrorShieldHp ?? 0) > 0) {
        const fAng = Math.atan2(e.facingY, e.facingX)
        this.bossOverlayGfx.lineStyle(9, 0x2dd4bf, 0.78)
        this.bossOverlayGfx.beginPath()
        this.bossOverlayGfx.arc(e.x, e.y - 54, 92, fAng - 0.95, fAng + 0.95)
        this.bossOverlayGfx.strokePath()
        this.bossOverlayDrawn = true
      }
      const stage = e.phaseStage ?? 0
      if (stage === 1) {
        this.bossOverlayGfx.lineStyle(3, 0xe0f2fe, 0.85)
        this.bossOverlayGfx.lineBetween(e.x - 18, e.y - 98, e.x + 12, e.y - 72)
        this.bossOverlayGfx.lineBetween(e.x + 12, e.y - 72, e.x - 6, e.y - 52)
        this.bossOverlayDrawn = true
      }
      if (stage >= 2) {
        const pulse = 0.25 + Math.sin(host.nowMs * 0.015) * 0.1
        this.bossOverlayGfx.lineStyle(3.5, 0x22d3ee, pulse)
        this.bossOverlayGfx.strokeCircle(e.x, e.y - 54, 78 + Math.sin(host.nowMs * 0.018) * 5)
        this.bossOverlayGfx.lineStyle(2.5, 0xf43f5e, pulse * 0.9)
        this.bossOverlayGfx.strokeCircle(e.x, e.y - 54, 88 - Math.sin(host.nowMs * 0.018) * 5)
        this.bossOverlayDrawn = true
        for (const pil of host.pillars) {
          if (!pil.orbiting || pil.orbitAngle === undefined) continue
          pil.orbitAngle += dt * 0.35
          const nx = FLOOR4_CENTER.x + Math.cos(pil.orbitAngle) * 370
          const ny = FLOOR4_CENTER.y + Math.sin(pil.orbitAngle) * 240
          pil.x = nx
          pil.y = ny + PILLAR_COLLIDER.yOffset
          pil.sprite.setPosition(nx, ny).setDepth(20 + ny * 0.01)
          pil.shadow.setPosition(nx, ny - 4)
          pil.glow.setPosition(nx, ny - 78)
        }
      }
    }

    const stage = e.phaseStage ?? 0
    if ((e.groggyTimer ?? 0) > 0) {
      e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
      e.sprite.setTint(0xffe066)
      if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
      return
    }

    const speedMult = e.isRage ? 0.68 : 0.56
    e.x += (dx / dist) * e.speed * speedMult * moveMult * dt + e.vx * dt
    e.y += (dy / dist) * e.speed * speedMult * moveMult * dt + e.vy * dt
    e.attackTimer -= dt

    if (stage === 0 && e.hp <= e.maxHp * 0.66) {
      e.phaseStage = 1
      host.spawnLightFlash(e.x, e.y - 78, 0xffffff, 2.8, 160)
      castBossF4SummonDoppelganger(e, 2, host)
      castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
      host.setBossBanner('천면거울 — "진짜가 누구인지 가려볼까!" (균열 1단계)', 1.8)
      playSound('gong')
    } else if (stage === 1 && e.hp <= e.maxHp * 0.33) {
      e.phaseStage = 2
      e.isRage = true
      e.sprite.setTexture('boss-f4-rage')
      e.eyeGlow.setTint(0x22d3ee).setScale(1.32).setAlpha(0.95)
      host.triggerHitstop(0.2)
      host.shakeCamera(240, 0.011)
      host.spawnLightFlash(e.x, e.y - 72, 0x22d3ee, 3.6, 280)
      host.spawnRing(e.x, e.y - 54, 0xf43f5e, 220)
      castBossF4ActivateMirrorShield(e, host)
      host.setBossBanner('💎 천면거울 [파쇄·광폭] — "거울이 산산조각났다! 각도조차 내 것이다!!"', 2.2)
      playSound('gong')
    }

    if (e.attackTimer <= 0) {
      const cdMult = e.isRage ? 0.85 : 1.0
      e.patternStep = (e.patternStep + 1) % 4
      if (e.patternStep === 0) {
        e.attackTimer = 2.5 * cdMult
        castBossF4ReflectVolley(e, dx, dy, host)
      } else if (e.patternStep === 1) {
        e.attackTimer = 2.6 * cdMult
        if ((e.mirrorShieldHp ?? 0) <= 0) castBossF4ActivateMirrorShield(e, host)
        else castBossF4ReflectVolley(e, dx, dy, host)
      } else if (e.patternStep === 2) {
        e.attackTimer = 2.7 * cdMult
        castBossF4SummonDoppelganger(e, 1, host)
      } else {
        e.attackTimer = 2.5 * cdMult
        castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
      }
    }
  }

  onEnemyDamage(
    e: EnemyEntity,
    dmg: number,
    isDot: boolean,
    isShared: boolean,
    hitFromX: number | undefined,
    hitFromY: number | undefined,
    host: ArenaHost
  ): EnemyDamageResult {
    if (e.kind !== 'boss-f4' || (e.mirrorShieldHp ?? 0) <= 0 || isDot || isShared) {
      return { blocked: false, dmg }
    }
    const fx = e.facingX ?? 0
    const fy = e.facingY ?? 1
    const toHeroX = host.heroX - e.x
    const toHeroY = host.heroY - e.y
    const thLen = Math.hypot(toHeroX, toHeroY) || 1
    const heroDot = (toHeroX / thLen) * fx + (toHeroY / thLen) * fy
    const srcX = hitFromX ?? toHeroX / thLen
    const srcY = hitFromY ?? toHeroY / thLen
    const dot = srcX * fx + srcY * fy
    let outDmg = dmg
    if (dot > 0.35) {
      e.mirrorShieldHp = Math.max(0, (e.mirrorShieldHp ?? 0) - Math.round(outDmg * 0.45))
      outDmg = Math.max(1, Math.round(outDmg * 0.25))
      const ang = Math.atan2(toHeroY, toHeroX)
      host.spawnEnemyOrb(e.x + fx * 60, e.y - 52 + fy * 36, Math.cos(ang) * 360, Math.sin(ang) * 360, 14, 0.82)
      host.spawnRing(e.x + fx * 48, e.y - 52, 0xc084fc, 46)
    } else {
      e.mirrorShieldHp = Math.max(0, (e.mirrorShieldHp ?? 0) - Math.round(outDmg * 1.5))
      outDmg = Math.round(outDmg * 0.5)
      if (hitFromX !== undefined && heroDot > 0.35) {
        host.spawnRing(e.x, e.y - 52, 0x22d3ee, 82)
        host.spawnFloatingText(e.x, e.y - 142, '반사각!', '#22d3ee', 550)
      }
    }
    if ((e.mirrorShieldHp ?? 0) <= 0) {
      e.mirrorShieldHp = 0
      e.groggyTimer = 1.8
      if (this.bossOverlayDrawn) {
        this.bossOverlayGfx?.clear()
        this.bossOverlayDrawn = false
      }
      playSound('clear')
      host.shakeCamera(140, 0.008)
      host.spawnRing(e.x, e.y - 50, 0xf5c542, 220)
      host.setBossBanner('⚡ 거울 실드 파쇄! 천면거울 그로기 (피해 1.35배)', 1.9)
    }
    return { blocked: false, dmg: outDmg }
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    if (e.kind !== 'boss-f4') return
    if (this.bossOverlayDrawn) {
      this.bossOverlayGfx?.clear()
      this.bossOverlayDrawn = false
    }
    const proj = host.scene.add
      .image(e.x, e.y - 58, 'soul')
      .setScale(0.42)
      .setAlpha(0.45)
      .setTint(0x2dd4bf)
      .setDepth(38)
    host.scene.tweens.add({ targets: proj, alpha: 0, y: e.y - 96, duration: 1500, onComplete: () => proj.destroy() })
    host.setBossBanner('"닮았어도, 내 목소리는 따로 있어."', 2.4)
  }

  getBossMeta(boss: EnemyEntity): BossHudMeta | null {
    if (boss.kind !== 'boss-f4') return null
    const name = boss.isRage ? "투영판관 '천면거울' [파쇄]" : "투영판관 '천면거울'"
    if ((boss.mirrorShieldHp ?? 0) > 0) {
      return {
        name,
        invulnerable: true,
        status: `🪞 거울 실드 (${boss.mirrorShieldHp}/${boss.mirrorShieldMax ?? boss.mirrorShieldHp}) — 측면·반사각 공략!`,
      }
    }
    if ((boss.groggyTimer ?? 0) > 0) {
      return { name, invulnerable: false, status: '⚡ 결계 붕괴 · 그로기! (피해 1.35배)' }
    }
    if (boss.isRage) {
      return { name, invulnerable: false, status: '💎 거울 파쇄 · 공전 기둥 가동!' }
    }
    return { name, invulnerable: false, status: null }
  }

  clear(): void {
    for (const mw of this.mirrorWalls) {
      for (const sp of mw.sprites) sp.destroy()
    }
    this.mirrorWalls = []
    for (const fo of this.floorOrbs) {
      fo.sprite.destroy()
      fo.glow.destroy()
    }
    this.floorOrbs = []
    if (this.bossOverlayDrawn) {
      this.bossOverlayGfx?.clear()
      this.bossOverlayDrawn = false
    }
    if (this.boundsDrawn) {
      this.boundsGfx?.clear()
      this.boundsDrawn = false
    }
  }

  destroy(): void {
    this.clear()
    this.bossOverlayGfx?.destroy()
    this.bossOverlayGfx = undefined
    this.boundsGfx?.destroy()
    this.boundsGfx = undefined
  }

  private drawFloor4Bounds(shape: Floor4Shape): void {
    const g = this.boundsGfx
    if (!g) return
    g.clear()
    g.lineStyle(2.5, 0x2dd4bf, 0.28)
    if (shape === 'circle') {
      g.strokeEllipse(FLOOR4_CENTER.x, FLOOR4_CENTER.y, 1380, 690)
    } else if (shape === 'octagon') {
      const pts = [
        [630, 390],
        [1418, 390],
        [1690, 520],
        [1690, 740],
        [1418, 880],
        [630, 880],
        [358, 740],
        [358, 520],
      ]
      g.beginPath()
      g.moveTo(pts[0][0], pts[0][1])
      for (let i = 1; i < pts.length; i++) g.lineTo(pts[i][0], pts[i][1])
      g.closePath()
      g.strokePath()
    } else {
      g.strokeRect(ARENA.minX, ARENA.minY, ARENA.maxX - ARENA.minX, ARENA.maxY - ARENA.minY)
    }
    this.boundsDrawn = true
  }

  private spawnMirrorWall(spec: MirrorWallSpec, host: ArenaHost): void {
    const sprites: Phaser.GameObjects.Image[] = []
    const segStep = 95
    for (let y = spec.y1 + 20; y <= spec.y2; y += segStep) {
      const sp = host.scene.add
        .image(spec.x, y, 'mirrorwall-f4')
        .setOrigin(0.5, 0.85)
        .setScale(0.58)
        .setDepth(20 + y * 0.01)
      sprites.push(sp)
    }
    this.mirrorWalls.push({
      sprites,
      x: spec.x,
      y1: spec.y1,
      y2: spec.y2,
      halfWidth: spec.halfWidth,
    })
  }

  private spawnFloorOrb(x: number, y: number, isFake: boolean, host: ArenaHost): void {
    if (this.floorOrbs.length >= 10) return
    const ox = Phaser.Math.Clamp(x, ARENA.minX + 60, ARENA.maxX - 60)
    const oy = Phaser.Math.Clamp(y, ARENA.minY + 60, ARENA.maxY - 60)
    const glow = host.scene.add
      .image(ox, oy - 14, 'fx-glow')
      .setDepth(18)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf5c542)
      .setScale(0.68)
      .setAlpha(0.32)
    const sprite = host.scene.add
      .image(ox, oy - 14, isFake ? 'orb-fake-f4' : 'fx-heal-orb')
      .setDepth(22 + oy * 0.01)
      .setScale(isFake ? 0.34 : 0.62)
    this.floorOrbs.push({
      sprite,
      glow,
      x: ox,
      y: oy,
      isFake,
      life: 14,
      bobPhase: Math.random() * Math.PI * 2,
    })
  }

  private updateFloorOrbs(dt: number, nowSec: number, host: ArenaHost): void {
    for (let i = this.floorOrbs.length - 1; i >= 0; i--) {
      const fo = this.floorOrbs[i]
      fo.life -= dt
      const bob = Math.sin(nowSec * 3.8 + fo.bobPhase) * 5
      fo.sprite.setPosition(fo.x, fo.y - 14 + bob)
      fo.glow.setPosition(fo.x, fo.y - 14 + bob)
      fo.glow.setAlpha(0.24 + Math.sin(nowSec * 5 + fo.bobPhase) * 0.1)

      if (fo.life <= 0) {
        fo.sprite.destroy()
        fo.glow.destroy()
        this.floorOrbs.splice(i, 1)
        continue
      }

      if (Math.hypot(host.heroX - fo.x, host.heroY - fo.y) <= 34) {
        if (fo.isFake) {
          host.spawnRing(fo.x, fo.y - 14, 0xc084fc, 84)
          host.damageHero(16)
          host.spawnFloatingText(fo.x, fo.y - 46, '환각 함정!', '#c084fc', 750)
        } else {
          host.healHero(14)
          host.spawnRing(fo.x, fo.y - 14, 0x4ade80, 68)
          host.spawnFloatingText(fo.x, fo.y - 46, '회복 +14', '#4ade80', 750)
          playSound('clear')
        }
        fo.sprite.destroy()
        fo.glow.destroy()
        this.floorOrbs.splice(i, 1)
      }
    }
  }
}
