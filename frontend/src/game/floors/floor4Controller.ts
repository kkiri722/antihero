import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, PillarEntity, ProjEntity } from '../arenaTypes.ts'
import { stepButterflyAI, stepJiangshiAI, stepParrotAI } from '../enemyBehavior.ts'
import { ARENA } from '../floor1Layout.ts'
import {
  FLOOR4_CENTER,
  FLOOR4_ROOMS,
  clampToFloor4Bounds,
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
  const isRage = Boolean(e.isRage) || (e.phaseStage ?? 0) >= 2
  const half = isRage ? 4 : 3
  const stepAng = isRage ? 0.16 : 0.18
  const spd = isRage ? 395 : 335
  const fireWave = (offsetAng: number, waveSpd: number) => {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    for (let k = -half; k <= half; k++) {
      const ang = baseAng + offsetAng + k * stepAng
      host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * waveSpd, Math.sin(ang) * waveSpd, 15, 0.86, 2)
    }
    host.spawnRing(e.x, e.y - 54, 0x22d3ee, 118)
  }
  for (let k = -half; k <= half; k += 2) {
    const ang = baseAng + k * stepAng
    host.telegraphGfx.lineStyle(2, 0x2dd4bf, 0.55)
    host.telegraphGfx.lineBetween(e.x, e.y - 54, e.x + Math.cos(ang) * 210, e.y - 54 + Math.sin(ang) * 210)
  }
  host.scene.time.delayedCall(420, () => fireWave(0, spd))
  host.scene.time.delayedCall(740, () => fireWave(stepAng * 0.5, spd * 0.92))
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
  private prismGfx?: Phaser.GameObjects.Graphics
  private cloneTest: {
    active: boolean
    timer: number
    cloneIds: number[]
    sigil: Phaser.GameObjects.Image | null
    realEyeRing: Phaser.GameObjects.Graphics | null
    punishedIds: Set<number>
  } = {
    active: false,
    timer: 0,
    cloneIds: [],
    sigil: null,
    realEyeRing: null,
    punishedIds: new Set(),
  }
  private counterCooldown = 6.5
  private bossOverlayDrawn = false
  private prismState: { phase: 'idle' | 'telegraph' | 'active'; timer: number; hitCd: number; pairIdx: number } = {
    phase: 'idle',
    timer: 3.5,
    hitCd: 0,
    pairIdx: 0,
  }

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-jiangshi-f4', '/game/sprites/mob-jiangshi-f4.webp')
    scene.load.image('mob-butterfly-f4', '/game/sprites/mob-butterfly-f4.webp')
    scene.load.image('mob-parrot-f4', '/game/sprites/mob-parrot-f4.webp')
    scene.load.image('boss-f4', '/game/sprites/boss-f4.webp')
    scene.load.image('boss-f4-rage', '/game/sprites/boss-f4-rage.webp')
    scene.load.image('pillar-f4', '/game/props/pillar-f4.webp')
    scene.load.image('mirrorwall-f4', '/game/props/mirrorwall-f4.webp')
    scene.load.image('orb-fake-f4', '/game/fx/orb-fake-f4.webp')
    scene.load.image('decal-mirror-shatter-f4', '/game/fx/decal-mirror-shatter-f4.webp')
  }

  init(host: ArenaHost): void {
    this.bossOverlayGfx = host.scene.add.graphics().setDepth(34)
    this.prismGfx = host.scene.add.graphics().setDepth(31).setBlendMode(Phaser.BlendModes.ADD)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR4_ROOMS[roomIndexInFloor] ?? FLOOR4_ROOMS[0]
    this.currentShape = layout.shape
    this.counterCooldown = 6.5
    this.prismState = { phase: 'idle', timer: 3.6, hitCd: 0, pairIdx: 0 }
    for (const p of layout.pillars) {
      host.spawnPillar(p.x, p.y, 'pillar-f4', true, false, false)
    }
    for (const z of layout.slowZones) {
      host.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    for (const mw of layout.mirrorWalls) {
      this.spawnMirrorWall(mw, host)
    }
    if (roomIndexInFloor === 0) {
      host.setBossBanner('4층 거울지옥 — 함정 구슬과 모방 공격을 피하며 거울 회랑을 돌파하라!', 2.2)
      playSound('gong')
    } else if (roomIndexInFloor === 2) {
      host.setBossBanner("투영판관 '천면거울' — \"닮은 얼굴들 속에서 진짜가 누군지 비춰보자…\"", 2.2)
      playSound('gong')
    }
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    this.prismGfx?.clear()
    this.updateFloorOrbs(dt, nowSec, host)
    this.updatePrismBeam(dt, nowSec, host)
    this.updateCloneTest(dt, nowSec, host)
  }

  private startCloneTest(boss: EnemyEntity, host: ArenaHost): void {
    this.clearCloneTest(host)
    const totalSpots = boss.isRage ? 5 : 4
    const spots: { x: number; y: number }[] = []
    const baseAngle = Math.random() * Math.PI * 2
    for (let i = 0; i < totalSpots; i++) {
      const ang = baseAngle + (Math.PI * 2 * i) / totalSpots
      spots.push({
        x: FLOOR4_CENTER.x + Math.cos(ang) * 255,
        y: FLOOR4_CENTER.y + Math.sin(ang) * 145,
      })
    }
    const realSpotIndex = Math.floor(Math.random() * totalSpots)
    boss.x = spots[realSpotIndex].x
    boss.y = spots[realSpotIndex].y
    boss.sprite.setPosition(boss.x, boss.y)
    boss.attackTimer = 2.0

    const tex = boss.isRage ? 'boss-f4-rage' : 'boss-f4'
    const cloneIds: number[] = []
    for (let i = 0; i < totalSpots; i++) {
      if (i === realSpotIndex) continue
      const sp = spots[i]
      const beforeIds = new Set(host.enemies.map((o) => o.id))
      host.spawnEnemy('doppelganger', sp.x, sp.y, false)
      const clone = host.enemies.find((o) => !beforeIds.has(o.id) && o.kind === 'doppelganger')
      if (clone) {
        clone.sprite.setTexture(tex).setScale(boss.sprite.scaleX * 0.96, boss.sprite.scaleY * 0.96).setTint(0xa78bfa).setAlpha(0.84)
        clone.eyeGlow.setTint(0xa855f7).setAlpha(0.32)
        clone.hp = Math.max(85, Math.round(boss.maxHp * 0.06))
        clone.maxHp = clone.hp
        clone.attackTimer = 99
        cloneIds.push(clone.id)
      }
      host.spawnRing(sp.x, sp.y - 36, 0xc084fc, 85)
    }

    const sigil = host.scene.add
      .image(boss.x, boss.y - 6, 'decal-mirror-shatter-f4')
      .setDepth(7)
      .setScale(0.62, 0.46)
      .setTint(0xfde047)
      .setAlpha(0.92)
    const realEyeRing = host.scene.add.graphics().setDepth(35)
    this.cloneTest = {
      active: true,
      timer: 9.0,
      cloneIds,
      sigil,
      realEyeRing,
      punishedIds: new Set(),
    }
    host.clearEnemyProjectiles()
    host.spawnLightFlash(boss.x, boss.y - 58, 0xfde047, 2.6, 220)
    host.spawnRing(boss.x, boss.y - 50, 0x22d3ee, 140)
    host.setBossBanner('🪞 진짜를 찾아라! 금빛 안광·발밑 문양이 빛나는 본체 쪽으로 이동해 타격!', 3.2)
    playSound('gong')
  }

  private clearCloneTest(host: ArenaHost): void {
    const st = this.cloneTest
    if (st.sigil) st.sigil.destroy()
    if (st.realEyeRing) st.realEyeRing.destroy()
    for (const id of st.cloneIds) {
      const idx = host.enemies.findIndex((o) => o.id === id)
      if (idx !== -1) {
        const clone = host.enemies[idx]
        host.spawnRing(clone.x, clone.y - 36, 0x22d3ee, 64)
        clone.sprite.destroy()
        clone.shadow.destroy()
        clone.eyeGlow.destroy()
        host.enemies.splice(idx, 1)
      }
    }
    this.cloneTest = {
      active: false,
      timer: 0,
      cloneIds: [],
      sigil: null,
      realEyeRing: null,
      punishedIds: new Set(),
    }
  }

  private spawnFakePunishBurst(x: number, y: number, host: ArenaHost): void {
    for (let k = 0; k < 4; k++) {
      const ang = (Math.PI * 2 * k) / 4 + Math.PI * 0.25
      host.spawnEnemyOrb(x, y - 36, Math.cos(ang) * 250, Math.sin(ang) * 250, 12, 0.78, 1)
    }
    host.spawnRing(x, y - 36, 0xc084fc, 74)
    host.spawnFloatingText(x, y - 78, '가짜!', '#c084fc', 640)
  }

  private updateCloneTest(dt: number, nowSec: number, host: ArenaHost): void {
    const st = this.cloneTest
    if (!st.active) return
    const boss = host.enemies.find((e) => e.kind === 'boss-f4' && e.hp > 0)
    if (!boss) {
      this.clearCloneTest(host)
      return
    }
    st.timer -= dt
    if (st.sigil) {
      const pulse = 0.74 + Math.sin(nowSec * 9) * 0.18
      st.sigil.setPosition(boss.x, boss.y - 6).setRotation(nowSec * 0.65).setScale(0.6 + Math.sin(nowSec * 7) * 0.05, 0.44 + Math.sin(nowSec * 7) * 0.04).setAlpha(pulse)
    }
    if (st.realEyeRing) {
      st.realEyeRing.clear()
      const pulse = 0.68 + Math.sin(nowSec * 12) * 0.28
      st.realEyeRing.lineStyle(4, 0xfde047, pulse)
      st.realEyeRing.strokeCircle(boss.x, boss.y - 78, 22 + Math.sin(nowSec * 14) * 3)
      st.realEyeRing.lineStyle(3, 0x22d3ee, pulse * 0.9)
      st.realEyeRing.strokeEllipse(boss.x, boss.y - 6, 126, 72)
    }
    if (st.timer <= 0) {
      this.clearCloneTest(host)
      host.shakeCamera(180, 0.01)
      if (host.dashTimer <= 0 && Math.hypot(host.heroX - boss.x, host.heroY - boss.y) <= 280) {
        host.damageHero(20)
      }
      for (let k = 0; k < 12; k++) {
        const ang = (Math.PI * 2 * k) / 12
        host.spawnEnemyOrb(boss.x, boss.y - 54, Math.cos(ang) * 330, Math.sin(ang) * 330, 14, 0.84, 1)
      }
      host.setBossBanner('환각 폭주! 진짜를 놓쳤다!', 2.0)
      playSound('gong')
    }
  }

  private updatePrismBeam(dt: number, nowSec: number, host: ArenaHost): void {
    // Room 11 (octagon) signature environmental prism beam between mirror pillars
    if (this.currentShape !== 'octagon' || host.pillars.length < 4) return
    const g = this.prismGfx
    if (!g) return
    const st = this.prismState
    st.hitCd = Math.max(0, st.hitCd - dt)
    st.timer -= dt

    const pairs = [
      [0, 3],
      [1, 2],
      [0, 2],
      [1, 3],
    ]
    const [ia, ib] = pairs[st.pairIdx % pairs.length]
    const pa = host.pillars[ia]
    const pb = host.pillars[ib]
    if (!pa || !pb) return

    if (st.phase === 'idle') {
      if (st.timer <= 0) {
        st.phase = 'telegraph'
        st.timer = 1.15
        host.spawnRing(pa.x, pa.y - 36, 0x22d3ee, 54)
        host.spawnRing(pb.x, pb.y - 36, 0x22d3ee, 54)
      }
      return
    }

    if (st.phase === 'telegraph') {
      const pulse = 0.35 + Math.sin(nowSec * 20) * 0.25
      g.lineStyle(3, 0x22d3ee, pulse)
      g.lineBetween(pa.x, pa.y - 36, pb.x, pb.y - 36)
      if (st.timer <= 0) {
        st.phase = 'active'
        st.timer = 1.4
        host.shakeCamera(90, 0.004)
      }
      return
    }

    // Active prism laser
    g.lineStyle(14, 0x22d3ee, 0.24)
    g.lineBetween(pa.x, pa.y - 36, pb.x, pb.y - 36)
    g.lineStyle(4, 0xe0f2fe, 0.92)
    g.lineBetween(pa.x, pa.y - 36, pb.x, pb.y - 36)
    if (host.dashTimer <= 0 && st.hitCd <= 0) {
      const vx = pb.x - pa.x
      const vy = pb.y - pa.y
      const lenSq = vx * vx + vy * vy || 1
      const t = Math.max(0, Math.min(1, ((host.heroX - pa.x) * vx + (host.heroY - 18 - (pa.y - 36)) * vy) / lenSq))
      const d = Math.hypot(host.heroX - (pa.x + t * vx), host.heroY - 18 - (pa.y - 36 + t * vy))
      if (d <= 22) {
        st.hitCd = 0.55
        host.damageHero(18)
      }
    }
    if (st.timer <= 0) {
      st.phase = 'idle'
      st.timer = 4.2
      st.pairIdx += 1
    }
  }

  onProjectileStep(p: ProjEntity, host: ArenaHost): 'keep' | 'reflected' | 'destroyed' {
    // Central mirror wall: enemy orbs bounce off it, player shots are blocked cleanly (no bank-shot gimmick)
    for (const mw of this.mirrorWalls) {
      if (Math.abs(p.x - mw.x) < mw.halfWidth + p.radius * 0.45 && p.y >= mw.y1 && p.y <= mw.y2) {
        if (p.fromEnemy && (p.mirrorBouncesLeft ?? 0) > 0) {
          const nx = p.x < mw.x ? -1 : 1
          const ref = reflectVelocityAcrossNormal(p.vx, p.vy, nx, 0)
          p.vx = ref.vx
          p.vy = ref.vy
          p.x = mw.x + nx * (mw.halfWidth + p.radius * 0.6 + 2)
          p.mirrorBouncesLeft = (p.mirrorBouncesLeft ?? 0) - 1
          p.hitIds.clear()
          p.sprite.setRotation(Math.atan2(p.vy, p.vx))
          host.spawnRing(p.x, p.y, 0xc084fc, 22)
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
    // Only enemy projectiles reflect off Floor 4 mirror pillars
    if (!p.fromEnemy || !pil.isMirror || (p.mirrorBouncesLeft ?? 0) <= 0) return false
    const dx = p.x - pil.x
    const dy = p.y - pil.y
    const dLen = Math.hypot(dx, dy) || 1
    const nx = dx / dLen
    const ny = dy / dLen
    const r = (pil.rx + pil.ry) * 0.5
    const ref = reflectVelocityAcrossNormal(p.vx, p.vy, nx, ny)
    p.vx = ref.vx
    p.vy = ref.vy
    p.x = pil.x + nx * (r + p.radius * 0.75 + 4)
    p.y = pil.y + ny * (r + p.radius * 0.75 + 4)
    p.mirrorBouncesLeft = (p.mirrorBouncesLeft ?? 0) - 1
    p.hitIds.clear()
    p.sprite.setRotation(Math.atan2(p.vy, p.vx))
    host.spawnRing(p.x, p.y, 0xc084fc, 24)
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
      const fLen = Math.hypot(dx, dy) || 1
      e.facingX = dx / fLen
      e.facingY = dy / fLen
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
      // During the real-vs-fake clone test, clones hold formation gently so players can read the real boss
      if (this.cloneTest.active && this.cloneTest.cloneIds.includes(e.id)) {
        return
      }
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

    // Boss: 천면거울 (A안: 진짜 분신 간파 + 저스트 F 카운터)
    const fLen = Math.hypot(dx, dy) || 1
    e.facingX = dx / fLen
    e.facingY = dy / fLen

    if (this.bossOverlayGfx) {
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
      }
    }

    const stage = e.phaseStage ?? 0
    if ((e.groggyTimer ?? 0) > 0) {
      e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
      e.sprite.setTint(0xffe066)
      if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
      return
    }

    // Hold formation during real-vs-fake clone test so player can visually scan & approach the real boss
    if (this.cloneTest.active) {
      return
    }

    const speedMult = e.isRage ? 0.68 : 0.56
    e.x += (dx / dist) * e.speed * speedMult * moveMult * dt + e.vx * dt
    e.y += (dy / dist) * e.speed * speedMult * moveMult * dt + e.vy * dt
    e.attackTimer -= dt

    if (stage === 0 && e.hp <= e.maxHp * 0.66) {
      e.phaseStage = 1
      host.spawnLightFlash(e.x, e.y - 78, 0xffffff, 2.8, 160)
      castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
      this.startCloneTest(e, host)
      return
    } else if (stage === 1 && e.hp <= e.maxHp * 0.33) {
      e.phaseStage = 2
      e.isRage = true
      e.sprite.setTexture('boss-f4-rage')
      e.eyeGlow.setTint(0x22d3ee).setScale(1.32).setAlpha(0.95)
      host.triggerHitstop(0.2)
      host.shakeCamera(240, 0.011)
      host.spawnLightFlash(e.x, e.y - 72, 0x22d3ee, 3.6, 280)
      host.spawnRing(e.x, e.y - 54, 0xf43f5e, 220)
      this.startCloneTest(e, host)
      host.setBossBanner('💎 천면거울 [광폭] — 분신 4체 중 진짜(금빛 안광·발밑 문양)를 타격하라!', 3.2)
      return
    }

    if (stage >= 1 && !host.raidMechanicActive && !host.bossWipe) {
      this.counterCooldown -= dt
      if (this.counterCooldown <= 0) {
        this.counterCooldown = e.isRage ? 8.0 : 10.0
        host.startJustSpaceCounter({
          title: '거울 역상 예고! 타이밍 맞춰 F 카운터!',
          boss: e,
          durationSec: 0.95,
          windowSec: 0.38,
          onSuccess: () => {
            host.clearEnemyProjectiles()
            e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.06))
            e.groggyTimer = 2.8
            host.setBossBanner('⚡ 저스트 카운터! 탄막 소거 + 2.8초 그로기 (-6% HP)!', 2.3)
          },
          onFail: () => {
            host.damageHero(26)
            for (let k = 0; k < 12; k++) {
              const ang = (Math.PI * 2 * k) / 12
              host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 355, Math.sin(ang) * 355, 15, 0.85, 1)
            }
            host.setBossBanner('카운터 실패! 파쇄 반사탄 폭발!', 1.8)
          },
        })
        return
      }
    }

    if (e.attackTimer <= 0) {
      const cdMult = e.isRage ? 0.82 : 1.0
      e.patternStep = (e.patternStep + 1) % 4
      if (e.patternStep === 0) {
        e.attackTimer = 2.4 * cdMult
        castBossF4ReflectVolley(e, dx, dy, host)
      } else if (e.patternStep === 1) {
        e.attackTimer = 2.5 * cdMult
        castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
      } else if (e.patternStep === 2) {
        e.attackTimer = 2.6 * cdMult
        if (!host.bossWipe && !host.raidMechanicActive) {
          castBossF4SummonDoppelganger(e, 1, host)
        } else {
          castBossF4ReflectVolley(e, dx, dy, host)
        }
      } else {
        e.attackTimer = 2.5 * cdMult
        if (host.bossWipe || host.raidMechanicActive) {
          castBossF4ReflectVolley(e, dx, dy, host)
        } else if (e.isRage) {
          host.startBossMapWipe(e, 'f4_mirror_flash', () => {
            host.spawnRing(e.x, e.y - 54, 0x22d3ee, 320)
          })
        } else {
          castBossF4ReflectVolley(e, dx, dy, host)
        }
      }
    }
  }

  onEnemyDamage(
    e: EnemyEntity,
    dmg: number,
    isDot: boolean,
    isShared: boolean,
    _hitFromX: number | undefined,
    _hitFromY: number | undefined,
    host: ArenaHost
  ): EnemyDamageResult {
    // During clone test, landing a direct hit on the REAL boss shatters all clones & rewards big burst + groggy!
    if (this.cloneTest.active && !isDot && !isShared) {
      if (e.kind === 'boss-f4') {
        this.clearCloneTest(host)
        host.clearEnemyProjectiles()
        e.groggyTimer = 3.0
        e.attackTimer = 3.0
        host.triggerHitstop(0.14)
        host.shakeCamera(230, 0.012)
        host.spawnLightFlash(e.x, e.y - 54, 0xfde047, 3.2, 340)
        host.spawnRing(e.x, e.y - 54, 0x22d3ee, 250)
        host.setBossBanner('⚡ 진짜 간파! 분신 파쇄 + 3.0초 그로기 (-8% HP)!', 2.6)
        playSound('clear')
        playSound('gong')
        return { blocked: false, dmg: dmg + Math.round(e.maxHp * 0.08) }
      }
      if (this.cloneTest.cloneIds.includes(e.id) && !this.cloneTest.punishedIds.has(e.id)) {
        this.cloneTest.punishedIds.add(e.id)
        this.spawnFakePunishBurst(e.x, e.y, host)
      }
    }
    return { blocked: false, dmg }
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    if (e.kind === 'doppelganger' && this.cloneTest.active && this.cloneTest.cloneIds.includes(e.id)) {
      if (!this.cloneTest.punishedIds.has(e.id)) {
        this.cloneTest.punishedIds.add(e.id)
        this.spawnFakePunishBurst(e.x, e.y, host)
      }
      this.cloneTest.cloneIds = this.cloneTest.cloneIds.filter((id) => id !== e.id)
      return
    }
    if (e.kind !== 'boss-f4') return
    this.clearCloneTest(host)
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
    if (this.cloneTest.active) {
      return {
        name,
        invulnerable: false,
        status: '🪞 진짜 찾기 — 금빛 안광·발밑 문양 본체 쪽으로 이동해 타격!',
      }
    }
    if ((boss.groggyTimer ?? 0) > 0) {
      return { name, invulnerable: false, status: '⚡ 간파/카운터 성공 · 그로기! (피해 1.35배)' }
    }
    if (boss.isRage) {
      return { name, invulnerable: false, status: '💎 거울 파쇄 · 광폭화' }
    }
    return { name, invulnerable: false, status: null }
  }

  clear(): void {
    this.cloneTest.sigil?.destroy()
    this.cloneTest.realEyeRing?.destroy()
    this.cloneTest = {
      active: false,
      timer: 0,
      cloneIds: [],
      sigil: null,
      realEyeRing: null,
      punishedIds: new Set(),
    }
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
    this.prismGfx?.clear()
  }

  destroy(): void {
    this.clear()
    this.bossOverlayGfx?.destroy()
    this.bossOverlayGfx = undefined
    this.prismGfx?.destroy()
    this.prismGfx = undefined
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
