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

export function castBossF4ActivateMirrorShield(e: EnemyEntity, host: ArenaHost): void {
  const uniq = host.profileMode === 'solo' ? 0.5 : computeRepoUniqueness(host.profileAxes)
  const shieldHp = computeMirrorShieldHp(380, uniq)
  e.mirrorShieldMax = shieldHp
  e.mirrorShieldHp = shieldHp
  host.spawnRing(e.x, e.y - 52, 0x2dd4bf, 145)
  host.setBossBanner('🪞 거울 실드 전개! 거울 기둥·외벽에 튕기거나 측면에서 파쇄하라!', 1.8)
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
  private aimPreviewGfx?: Phaser.GameObjects.Graphics
  private bossSigil?: Phaser.GameObjects.Image
  private anchorTriggered = false
  private anchorState: {
    active: boolean
    x: number
    y: number
    timer: number
    charge: number
    sprite: Phaser.GameObjects.Image | null
  } = { active: false, x: 0, y: 0, timer: 0, charge: 0, sprite: null }
  private counterCooldown = 7.5
  private frontalCounterOrbCd = 0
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
    this.aimPreviewGfx = host.scene.add.graphics().setDepth(31).setBlendMode(Phaser.BlendModes.ADD)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR4_ROOMS[roomIndexInFloor] ?? FLOOR4_ROOMS[0]
    this.currentShape = layout.shape
    this.anchorTriggered = false
    this.counterCooldown = 7.0
    this.prismState = { phase: 'idle', timer: 3.6, hitCd: 0, pairIdx: 0 }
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
    this.frontalCounterOrbCd = Math.max(0, this.frontalCounterOrbCd - dt)
    this.updateFloorOrbs(dt, nowSec, host)
    this.updateAimReflectionPreview(host)
    this.updatePrismBeam(dt, nowSec, host)
    this.updateMirrorAnchor(dt, nowSec, host)
  }

  private updateMirrorAnchor(dt: number, nowSec: number, host: ArenaHost): void {
    const boss = host.enemies.find((e) => e.kind === 'boss-f4' && e.hp > 0)
    if (this.bossSigil) {
      if (boss && (boss.isRage || host.bossWipe?.boss === boss)) {
        const s = host.bossWipe?.boss === boss ? 1.15 : 0.68
        this.bossSigil.setPosition(boss.x, boss.y - 6).setScale(s, s * 0.72).setRotation(nowSec * 0.45).setAlpha(host.bossWipe?.boss === boss ? 0.85 : 0.48)
      } else {
        this.bossSigil.setAlpha(0)
      }
    }

    if (!this.anchorState.active) return
    const st = this.anchorState
    if (!boss) {
      st.sprite?.destroy()
      st.sprite = null
      st.active = false
      return
    }
    st.timer -= dt
    const distHero = Math.hypot(host.heroX - st.x, host.heroY - st.y)
    if (distHero <= 88) {
      st.charge = Math.min(0.6, st.charge + dt)
    } else {
      st.charge = Math.max(0, st.charge - dt * 0.4)
    }
    if (st.sprite) {
      const prog = st.charge / 0.6
      st.sprite.setRotation(nowSec * (0.9 + prog * 2.4))
      st.sprite.setScale((0.36 + prog * 0.14), (0.36 + prog * 0.14) * 0.74)
      st.sprite.setTint(distHero <= 88 ? 0xfde047 : 0x67e8f9)
      st.sprite.setAlpha(0.68 + Math.sin(nowSec * 14) * 0.2)
    }
    if (this.aimPreviewGfx && distHero <= 88) {
      this.aimPreviewGfx.lineStyle(6, 0x22d3ee, 0.4 + (st.charge / 0.6) * 0.5)
      this.aimPreviewGfx.lineBetween(st.x, st.y - 12, boss.x, boss.y - 54)
    }

    if (st.charge >= 0.6) {
      st.sprite?.destroy()
      st.sprite = null
      st.active = false
      boss.mirrorShieldHp = 0
      boss.groggyTimer = 2.8
      boss.hp = Math.max(1, boss.hp - Math.round(boss.maxHp * 0.08))
      host.clearEnemyProjectiles()
      host.triggerHitstop(0.12)
      host.shakeCamera(240, 0.013)
      host.spawnLightFlash(boss.x, boss.y - 54, 0x22d3ee, 3.4, 380)
      host.spawnRing(boss.x, boss.y - 54, 0x22d3ee, 250)
      host.setBossBanner('⚡ 거울 공명 연결 성공! 실드 파쇄 + 2.8초 그로기 (-8% HP)!', 2.4)
      playSound('clear')
      playSound('gong')
      return
    }
    if (st.timer <= 0) {
      st.sprite?.destroy()
      st.sprite = null
      st.active = false
      host.damageHero(26)
      for (let k = 0; k < 12; k++) {
        const ang = (Math.PI * 2 * k) / 12
        host.spawnEnemyOrb(boss.x, boss.y - 54, Math.cos(ang) * 340, Math.sin(ang) * 340, 15, 0.85, 1)
      }
      host.setBossBanner('거울 공명 연결 실패! 반사탄 폭풍 분출!', 1.9)
      playSound('gong')
    }
  }

  private applyPlayerBounceAssist(p: ProjEntity, host: ArenaHost): void {
    const baseAng = Math.atan2(p.vy, p.vx)
    const speed = Math.hypot(p.vx, p.vy)
    let bestTarget: EnemyEntity | null = null
    let bestScore = Infinity
    const maxDiff = 0.96 // ~55 deg generous cone assist for satisfying mirror bank shots
    for (const e of host.enemies) {
      if (e.hp <= 0) continue
      const toAng = Math.atan2(e.y - 28 - p.y, e.x - p.x)
      const diff = Math.abs(Phaser.Math.Angle.Wrap(toAng - baseAng))
      if (diff < maxDiff) {
        // Strongly prioritize Mirror Boss when inside the assist cone
        const score = e.kind === 'boss-f4' ? diff * 0.4 : diff
        if (score < bestScore) {
          bestScore = score
          bestTarget = e
        }
      }
    }
    if (bestTarget) {
      const targetAng = Math.atan2(bestTarget.y - 28 - p.y, bestTarget.x - p.x)
      p.vx = Math.cos(targetAng) * speed
      p.vy = Math.sin(targetAng) * speed
    }
    p.dmg = Math.round(p.dmg * 1.85)
    p.sprite.setRotation(Math.atan2(p.vy, p.vx))
    p.sprite.setTint(0x22d3ee)
    p.glow?.setTint(0x22d3ee)
    host.spawnRing(p.x, p.y, 0x22d3ee, 40)
  }

  private updateAimReflectionPreview(host: ArenaHost): void {
    const g = this.aimPreviewGfx
    if (!g) return
    g.clear()
    if (host.runEnded || host.roomPaused || host.floorIntroPaused) return

    const dx = host.aimX
    const dy = host.aimY
    const dLen = Math.hypot(dx, dy)
    if (dLen < 0.01) return
    const rdx = dx / dLen
    const rdy = dy / dLen
    // Match firePrimaryTalisman spawn offset so bank-shot preview aligns with real projectiles
    const ox = host.heroX + rdx * 20
    const oy = host.heroY - 34 + rdy * 12

    let bestT = 620
    let hitX = 0
    let hitY = 0
    let nx = 0
    let ny = 0
    let found = false

    // Intersect mirror walls (vertical slabs)
    for (const mw of this.mirrorWalls) {
      if (Math.abs(rdx) < 0.001) continue
      const faceX = ox < mw.x ? mw.x - mw.halfWidth : mw.x + mw.halfWidth
      const t = (faceX - ox) / rdx
      if (t > 12 && t < bestT) {
        const hy = oy + rdy * t
        if (hy >= mw.y1 && hy <= mw.y2) {
          bestT = t
          hitX = ox + rdx * t
          hitY = hy
          nx = ox < mw.x ? -1 : 1
          ny = 0
          found = true
        }
      }
    }

    // Intersect circular mirror pillars (include slight projectile radius buffer)
    for (const pil of host.pillars) {
      if (!pil.isMirror) continue
      const r = (pil.rx + pil.ry) * 0.5 + 8
      const fx = ox - pil.x
      const fy = oy - pil.y
      const b = 2 * (fx * rdx + fy * rdy)
      const c = fx * fx + fy * fy - r * r
      const disc = b * b - 4 * c
      if (disc < 0) continue
      const t = (-b - Math.sqrt(disc)) * 0.5
      if (t > 12 && t < bestT) {
        bestT = t
        hitX = ox + rdx * t
        hitY = oy + rdy * t
        const nLen = Math.hypot(hitX - pil.x, hitY - pil.y) || 1
        nx = (hitX - pil.x) / nLen
        ny = (hitY - pil.y) / nLen
        found = true
      }
    }

    if (!found) return
    const ref = reflectVelocityAcrossNormal(rdx, rdy, nx, ny)
    // Soft dotted incoming & reflected preview line
    g.lineStyle(2, 0x22d3ee, 0.28)
    for (let d = 8; d < bestT; d += 26) {
      const dEnd = Math.min(bestT, d + 12)
      g.lineBetween(ox + rdx * d, oy + rdy * d, ox + rdx * dEnd, oy + rdy * dEnd)
    }
    g.lineStyle(2.5, 0x67e8f9, 0.5)
    for (let d = 8; d < 260; d += 24) {
      const dEnd = Math.min(260, d + 12)
      g.lineBetween(hitX + ref.vx * d, hitY + ref.vy * d, hitX + ref.vx * dEnd, hitY + ref.vy * dEnd)
    }
    g.fillStyle(0x67e8f9, 0.72)
    g.fillCircle(hitX, hitY, 5)
  }

  private updatePrismBeam(dt: number, nowSec: number, host: ArenaHost): void {
    // Room 11 (octagon) signature environmental prism beam between mirror pillars
    if (this.currentShape !== 'octagon' || host.pillars.length < 4) return
    const g = this.aimPreviewGfx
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
    // Central mirror wall reflection (smooth assist + 1.6x player dmg bonus)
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
          if (!p.fromEnemy) {
            this.applyPlayerBounceAssist(p, host)
          } else {
            p.sprite.setRotation(Math.atan2(p.vy, p.vx))
            host.spawnRing(p.x, p.y, 0xc084fc, 22)
          }
          return 'reflected'
        }
        return 'destroyed'
      }
    }

    // Room 12 circular arena outer rim also acts as a forgiving mirror bounce surface for player shots
    if (!p.fromEnemy && this.currentShape === 'circle' && (p.mirrorBouncesLeft ?? 0) > 0) {
      const rx = 682
      const ry = 338
      const dx = p.x - FLOOR4_CENTER.x
      const dy = p.y - FLOOR4_CENTER.y
      const norm = Math.hypot(dx / rx, dy / ry)
      if (norm >= 0.98) {
        const nx = -(dx / (rx * rx))
        const ny = -(dy / (ry * ry))
        const ref = reflectVelocityAcrossNormal(p.vx, p.vy, nx, ny)
        p.vx = ref.vx
        p.vy = ref.vy
        p.x = FLOOR4_CENTER.x + (dx / norm) * 0.94
        p.y = FLOOR4_CENTER.y + (dy / norm) * 0.94
        p.sprite.setPosition(p.x, p.y)
        p.mirrorBouncesLeft = (p.mirrorBouncesLeft ?? 0) - 1
        p.hitIds.clear()
        this.applyPlayerBounceAssist(p, host)
        return 'reflected'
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
    const dLen = Math.hypot(dx, dy) || 1
    // Smooth radial normal reflection (natural angles instead of 90-deg axis snap)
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
    if (!p.fromEnemy) {
      this.applyPlayerBounceAssist(p, host)
    } else {
      p.sprite.setRotation(Math.atan2(p.vy, p.vx))
      host.spawnRing(p.x, p.y, 0xc084fc, 24)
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
      if (!e.jiangshiShieldBroken && this.bossOverlayGfx) {
        const fAng = Math.atan2(e.facingY, e.facingX)
        this.bossOverlayGfx.lineStyle(4, 0x2dd4bf, 0.55)
        this.bossOverlayGfx.beginPath()
        this.bossOverlayGfx.arc(e.x, e.y - 26, 32, fAng - 0.85, fAng + 0.85)
        this.bossOverlayGfx.strokePath()
        this.bossOverlayDrawn = true
      }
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
      if (!this.bossSigil) {
        this.bossSigil = host.scene.add
          .image(e.x, e.y - 6, 'decal-mirror-shatter-f4')
          .setDepth(6)
          .setAlpha(0)
      }
      host.spawnLightFlash(e.x, e.y - 78, 0xffffff, 2.8, 160)
      castBossF4SummonDoppelganger(e, 2, host)
      castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
      host.startBossMapWipe(e, 'f4_mirror_flash', () => {
        host.spawnRing(e.x, e.y - 54, 0x22d3ee, 320)
      })
      host.setBossBanner('천면거울 — "진짜가 누구인지 가려볼까!" (균열 1단계 · 섬광 파동)', 2.1)
      playSound('gong')
    } else if (stage >= 1 && !this.anchorTriggered && !this.anchorState.active && e.hp <= e.maxHp * 0.5 && !host.bossWipe) {
      this.anchorTriggered = true
      const ax = e.x < FLOOR4_CENTER.x ? FLOOR4_CENTER.x + 280 : FLOOR4_CENTER.x - 280
      const ay = FLOOR4_CENTER.y + 85
      const sp = host.scene.add
        .image(ax, ay, 'decal-mirror-shatter-f4')
        .setDepth(8)
        .setScale(0.36, 0.36 * 0.74)
        .setTint(0x67e8f9)
        .setAlpha(0.85)
      this.anchorState = { active: true, x: ax, y: ay, timer: 5.2, charge: 0, sprite: sp }
      host.setBossBanner('🪞 거울 공명 연결! 빛나는 깨진 거울 원 안에 0.6초 서 있어라!', 3.2)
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
      host.startBossMapWipe(e, 'f4_mirror_flash', () => {
        host.spawnRing(e.x, e.y - 54, 0x22d3ee, 360)
      })
      host.setBossBanner('💎 천면거울 [파쇄·광폭] — "거울이 산산조각났다! 각도조차 내 것이다!!"', 2.4)
      playSound('gong')
    }

    if (stage >= 1 && !host.raidMechanicActive && !host.bossWipe && !this.anchorState.active) {
      this.counterCooldown -= dt
      if (this.counterCooldown <= 0) {
        this.counterCooldown = e.isRage ? 8.0 : 10.5
        host.startJustSpaceCounter({
          title: '푸른 섬광! 타이밍 맞춰 F 카운터!',
          boss: e,
          durationSec: 0.95,
          windowSec: 0.38,
          onSuccess: () => {
            e.mirrorShieldHp = 0
            e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.06))
            e.groggyTimer = 2.8
            host.setBossBanner('⚡ 저스트 카운터! 거울 실드 파쇄 + 2.8초 그로기 (-6% HP)!', 2.3)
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
        if ((e.mirrorShieldHp ?? 0) <= 0) castBossF4ActivateMirrorShield(e, host)
        else castBossF4ReflectVolley(e, dx, dy, host)
      } else if (e.patternStep === 2) {
        e.attackTimer = 2.6 * cdMult
        if (!this.anchorState.active && !host.bossWipe && !host.raidMechanicActive) {
          castBossF4SummonDoppelganger(e, 1, host)
        } else {
          castBossF4ReflectVolley(e, dx, dy, host)
        }
      } else {
        e.attackTimer = 2.5 * cdMult
        if (this.anchorState.active || host.bossWipe || host.raidMechanicActive) {
          castBossF4ReflectVolley(e, dx, dy, host)
        } else if (e.isRage) {
          host.startBossMapWipe(e, 'f4_mirror_flash', () => {
            host.spawnRing(e.x, e.y - 54, 0x22d3ee, 320)
          })
        } else {
          castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
        }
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
    // Jiangshi frontal mirror ward: deflects 75% frontally, shattered by flank/bounce
    if (e.kind === 'jiangshi' && !e.jiangshiShieldBroken && !isDot && !isShared) {
      const fx = e.facingX ?? 0
      const fy = e.facingY ?? 1
      const toHeroX = host.heroX - e.x
      const toHeroY = host.heroY - e.y
      const thLen = Math.hypot(toHeroX, toHeroY) || 1
      const srcX = hitFromX ?? toHeroX / thLen
      const srcY = hitFromY ?? toHeroY / thLen
      if (srcX * fx + srcY * fy > 0.35) {
        host.spawnRing(e.x + fx * 18, e.y - 26, 0x2dd4bf, 36)
        if ((e.immuneToastTimer ?? 0) <= 0) {
          e.immuneToastTimer = 0.55
          host.spawnFloatingText(e.x, e.y - 60, '거울 방패!', '#2dd4bf', 460)
        }
        return { blocked: false, dmg: Math.max(1, Math.round(dmg * 0.25)) }
      }
      e.jiangshiShieldBroken = true
      e.staggerTimer = 0.65
      host.spawnRing(e.x, e.y - 26, 0x22d3ee, 62)
      host.spawnFloatingText(e.x, e.y - 64, '방패 파쇄!', '#22d3ee', 580)
      return { blocked: false, dmg: Math.round(dmg * 1.5) }
    }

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
      // Softened frontal shield: 25% chip dmg + 30% shield chip + throttled counter orb (no 0-dmg brick wall)
      e.mirrorShieldHp = Math.max(0, (e.mirrorShieldHp ?? 0) - Math.round(outDmg * 0.3))
      outDmg = Math.max(1, Math.round(outDmg * 0.25))
      if (this.frontalCounterOrbCd <= 0) {
        this.frontalCounterOrbCd = 0.9
        const ang = Math.atan2(toHeroY, toHeroX)
        host.spawnEnemyOrb(e.x + fx * 60, e.y - 52 + fy * 36, Math.cos(ang) * 355, Math.sin(ang) * 355, 13, 0.82)
      }
      host.spawnRing(e.x + fx * 48, e.y - 52, 0xc084fc, 44)
      if ((e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 0.65
        host.spawnFloatingText(e.x, e.y - 140, '실드 감쇠 (-75%) · 반사각 노려라!', '#c084fc', 560)
      }
    } else {
      // Flanking or mirror-bounced shot cracks shield 2.5x fast!
      e.mirrorShieldHp = Math.max(0, (e.mirrorShieldHp ?? 0) - Math.round(outDmg * 2.5))
      outDmg = Math.round(outDmg * 0.72)
      if (hitFromX !== undefined && heroDot > 0.35) {
        host.spawnRing(e.x, e.y - 52, 0x22d3ee, 88)
        host.spawnFloatingText(e.x, e.y - 142, '반사각 파쇄!', '#22d3ee', 620)
      }
    }
    if ((e.mirrorShieldHp ?? 0) <= 0) {
      e.mirrorShieldHp = 0
      e.groggyTimer = 2.5
      if (this.bossOverlayDrawn) {
        this.bossOverlayGfx?.clear()
        this.bossOverlayDrawn = false
      }
      playSound('clear')
      host.shakeCamera(170, 0.01)
      host.spawnRing(e.x, e.y - 50, 0xf5c542, 230)
      host.setBossBanner('⚡ 거울 실드 파쇄! 천면거울 2.5초 그로기 (피해 1.35배)', 2.1)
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
    this.bossSigil?.destroy()
    this.bossSigil = undefined
    this.anchorState.sprite?.destroy()
    this.anchorState = { active: false, x: 0, y: 0, timer: 0, charge: 0, sprite: null }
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
  }

  destroy(): void {
    this.clear()
    this.bossOverlayGfx?.destroy()
    this.bossOverlayGfx = undefined
    this.aimPreviewGfx?.destroy()
    this.aimPreviewGfx = undefined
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
