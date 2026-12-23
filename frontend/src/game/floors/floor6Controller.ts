import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, ProjEntity } from '../arenaTypes.ts'
import { ENEMY_ROLES } from '../enemyBehavior.ts'
import { ARENA } from '../floor1Layout.ts'
import {
  FLOOR6_BRAZIERS,
  FLOOR6_CENTER,
  FLOOR6_ROOMS,
  FLOOR6_SEAL_RADIUS,
  clampToFloor6Bounds,
  computeClippedBeamLength,
} from '../floor6Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'
import { castBossF1RadialBarrage } from './floor1Controller.ts'
import { castBossF2ChainVolley } from './floor2Controller.ts'
import { castBossF3InkWave } from './floor3Controller.ts'
import { castBossF4ReflectVolley } from './floor4Controller.ts'
import { castBossF5MaceSlam } from './floor5Controller.ts'

interface BrazierPropEntity {
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  heatTimer: number
  hiddenForCore: boolean
}

interface PurificationBeamState {
  phase: 'idle' | 'telegraph' | 'active'
  timer: number
  angle: number
  arms: number
  speedRad: number
  hitCooldown: number
}

interface BrushStrokeHazard {
  x1: number
  y1: number
  x2: number
  y2: number
  timer: number
  maxTimer: number
  detonated: boolean
  halfWidth: number
}

interface FormatSealState {
  active: boolean
  timer: number
  maxTimer: number
  brazierIndex: number
  brazierEnemyId: number | null
  decal: Phaser.GameObjects.Image | null
  ringGfx: Phaser.GameObjects.Graphics | null
}

const BEAM_MAX_LEN = 760
const BEAM_HALF_WIDTH = 24

function distPointToSegment(px: number, py: number, x1: number, y1: number, x2: number, y2: number): number {
  const vx = x2 - x1
  const vy = y2 - y1
  const lenSq = vx * vx + vy * vy || 1
  const t = Math.max(0, Math.min(1, ((px - x1) * vx + (py - y1) * vy) / lenSq))
  return Math.hypot(px - (x1 + t * vx), py - (y1 + t * vy))
}

export class Floor6Controller implements FloorController {
  readonly floor = 6
  readonly ownedEnemyKinds = ['cheonnyeo', 'geumgang', 'brazierCore', 'midboss-f6', 'boss-f6'] as const
  readonly theme = {
    fogFill: 0x16070a,
    fogAlpha: 0.42,
    groundMistTint: 0x6e1420,
    mistTint: 0x9b6b2f,
    entryRingTint: 0xf5c542,
  } as const

  private braziers: BrazierPropEntity[] = []
  private beamGfx?: Phaser.GameObjects.Graphics
  private beamHub?: Phaser.GameObjects.Image
  private strokeGfx?: Phaser.GameObjects.Graphics
  private tetherGfx?: Phaser.GameObjects.Graphics
  private atmosphereGfx?: Phaser.GameObjects.Graphics
  private rageAura?: Phaser.GameObjects.Image
  private slamRings = new Map<number, Phaser.GameObjects.Image>()
  private phase1WipeTriggered = false
  private qteTriggered = false
  private counterCooldown = 6.5
  private formatSealParryTriggered = false
  private paradiseShattered = false
  private room16CoreTriggered = false
  private room16CoreId: number | null = null
  private room16CoreTimer = 0
  private room16Elapsed = 0
  private mobEraserTimers = new Map<number, number>()
  private beamState: PurificationBeamState = {
    phase: 'idle',
    timer: 3.5,
    angle: 0,
    arms: 2,
    speedRad: 0.56,
    hitCooldown: 0,
  }
  private brushStrokes: BrushStrokeHazard[] = []
  private formatSeal: FormatSealState = {
    active: false,
    timer: 0,
    maxTimer: 5.8,
    brazierIndex: 0,
    brazierEnemyId: null,
    decal: null,
    ringGfx: null,
  }
  private formatSealCooldown = 7.5
  private roomIndex = 0
  private healTimers = new Map<number, number>()
  private auraPulse = 0
  private midDashPhase: 'idle' | 'telegraph' | 'dash' | 'wait2' = 'idle'
  private midDashTimer = 0
  private midDashDirX = 0
  private midDashDirY = 1
  private midDashHit = false
  private midDashSlashCd = 0
  private midDashChainLeft = 0
  private midDashGfx?: Phaser.GameObjects.Graphics
  private activeTimers: Phaser.Time.TimerEvent[] = []
  private activeSigils: { img: Phaser.GameObjects.Image; tween: Phaser.Tweens.Tween }[] = []

  private trackDelay(host: ArenaHost, delayMs: number, fn: () => void): void {
    const t = host.scene.time.delayedCall(delayMs, () => {
      const idx = this.activeTimers.indexOf(t)
      if (idx !== -1) this.activeTimers.splice(idx, 1)
      fn()
    })
    this.activeTimers.push(t)
  }

  preload(scene: Phaser.Scene): void {
    scene.load.image('midboss-f6', '/game/sprites/midboss-f6.webp')
    scene.load.image('proj-lotus-chakram-f6', '/game/fx/proj-lotus-chakram-f6.webp')
    scene.load.image('fx-slash-arc-f6', '/game/fx/fx-slash-arc-f6.webp')
    scene.load.image('boss-f6', '/game/sprites/boss-f6.webp')
    scene.load.image('boss-f6-rage', '/game/sprites/boss-f6-rage.webp')
    scene.load.image('mob-cheonnyeo-f6', '/game/sprites/mob-cheonnyeo-f6.webp')
    scene.load.image('mob-geumgang-f6', '/game/sprites/mob-geumgang-f6.webp')
    scene.load.image('pillar-f6', '/game/props/pillar-f6.webp')
    scene.load.image('brazier-f6', '/game/props/brazier-f6.webp')
    scene.load.image('decal-seal-ring-f6', '/game/fx/decal-seal-ring-f6.webp')
    scene.load.image('decal-gold-ring-f6', '/game/fx/decal-gold-ring-f6.webp')
    scene.load.image('decal-eraser-f6', '/game/fx/decal-eraser-f6.webp')
    scene.load.image('decal-slam-f6', '/game/fx/decal-slam-f6.webp')
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    this.clear()
    this.roomIndex = roomIndexInFloor
    const spec = FLOOR6_ROOMS[roomIndexInFloor] ?? FLOOR6_ROOMS[0]

    for (const p of spec.pillars) {
      host.spawnPillar(p.x, p.y, 'pillar-f6', true, false, false)
    }

    for (const b of spec.braziers) {
      const glow = host.scene.add
        .image(b.x, b.y - 44, 'fx-glow')
        .setDepth(14)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(0xff4b2b)
        .setScale(1.1)
        .setAlpha(0.28)
      const sprite = host.scene.add
        .image(b.x, b.y, 'brazier-f6')
        .setOrigin(0.5, 0.94)
        .setScale(0.46)
        .setDepth(19 + b.y * 0.01)
      this.braziers.push({ sprite, glow, x: b.x, y: b.y, heatTimer: 0, hiddenForCore: false })
    }

    this.beamGfx = host.scene.add.graphics().setDepth(16)
    this.beamHub = host.scene.add
      .image(FLOOR6_CENTER.x, FLOOR6_CENTER.y - 10, 'decal-gold-ring-f6')
      .setDepth(15)
      .setScale(0.24)
      .setAlpha(0)
    this.strokeGfx = host.scene.add.graphics().setDepth(15)
    this.tetherGfx = host.scene.add.graphics().setDepth(17)
    this.atmosphereGfx = host.scene.add.graphics().setDepth(4)
    this.midDashGfx = host.scene.add.graphics().setDepth(16)
    this.midDashPhase = 'idle'
    this.midDashTimer = 0
    this.phase1WipeTriggered = false
    this.qteTriggered = false
    this.counterCooldown = 6.5
    this.formatSealParryTriggered = false
    this.paradiseShattered = false
    this.room16CoreTriggered = false
    this.room16CoreId = null
    this.room16CoreTimer = 0
    this.room16Elapsed = 0

    this.beamState = {
      phase: 'idle',
      timer: roomIndexInFloor === 0 ? 2.6 : 999,
      angle: Math.PI * 0.25,
      arms: roomIndexInFloor === 0 ? 2 : 3,
      speedRad: roomIndexInFloor === 0 ? 0.52 : 0.44,
      hitCooldown: 0,
    }
    this.formatSealCooldown = 6.0
    if (roomIndexInFloor === 0) {
      host.setBossBanner('6-1 · 가짜 극락 회랑', 2.2)
    } else if (roomIndexInFloor === 1) {
      host.setBossBanner('수문장 · 붉은 연꽃 사자 — 쌍창 결투!', 2.4)
      playSound('gong')
    } else {
      host.setBossBanner('염라전 · 1막 최종 결전', 2.4)
      playSound('gong')
    }
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused) return

    this.auraPulse += dt * 4.5
    const boss = host.enemies.find((e) => e.kind === 'boss-f6' && e.hp > 0)

    // Brazier idle flicker & overheat pulse
    for (let i = 0; i < this.braziers.length; i++) {
      const b = this.braziers[i]
      if (b.hiddenForCore) continue
      const flicker = 0.24 + Math.sin(nowSec * 6.5 + i * 1.9) * 0.06
      if (b.heatTimer > 0) {
        b.heatTimer = Math.max(0, b.heatTimer - dt)
        const pulse = 0.55 + Math.sin(nowSec * 22) * 0.35
        b.glow.setScale(1.85).setAlpha(pulse).setTint(0xff2a2a)
        b.sprite.setTint(0xff8e72)
      } else {
        b.glow.setScale(1.1).setAlpha(flicker).setTint(0xff4b2b)
        b.sprite.clearTint()
      }
    }

    // Rage aura follows King Yeomra
    if (this.rageAura) {
      if (boss && boss.isRage) {
        const s = 2.7 + Math.sin(this.auraPulse) * 0.28
        this.rageAura.setPosition(boss.x, boss.y - 72).setScale(s).setAlpha(0.32 + Math.sin(this.auraPulse * 1.3) * 0.1)
      } else {
        this.rageAura.setAlpha(0)
      }
    }

    this.updatePurificationBeam(dt, host, boss)
    this.updateBrushStrokes(dt, host)
    this.updateFormatSeal(dt, nowSec, host, boss)
    this.updateParadiseShatter(dt, nowSec, host, boss)
  }

  private updateParadiseShatter(dt: number, nowSec: number, host: ArenaHost, boss?: EnemyEntity): void {
    const ag = this.atmosphereGfx
    if (ag) {
      ag.clear()
      const showHellWash = (this.roomIndex === 0 && this.paradiseShattered) || Boolean(boss?.isRage)
      if (showHellWash) {
        const pulse = 0.08 + Math.sin(nowSec * (boss?.isRage ? 4.2 : 2.8)) * 0.04
        ag.fillStyle(0x991b1b, pulse)
        ag.fillRect(0, 0, 2048, 1152)
        // Fiery border glow along arena perimeter during Paradise Shatter / King Yeomra Rage
        ag.lineStyle(18, 0xff2a2a, boss?.isRage ? 0.22 + Math.sin(nowSec * 5) * 0.08 : 0.14)
        ag.strokeRect(320, 260, 1408, 720)
      }
    }

    if (this.roomIndex !== 0) return
    this.room16Elapsed += dt

    // Mid-room reveal: Fake Paradise cracks open into crimson hell + mini brazierCore tutorial!
    if (!this.paradiseShattered && this.room16Elapsed >= 6.5) {
      this.paradiseShattered = true
      host.triggerHitstop(0.08)
      host.shakeCamera(260, 0.013)
      host.spawnLightFlash(FLOOR6_CENTER.x, FLOOR6_CENTER.y, 0xff2a2a, 4.4, 420)
      host.spawnRing(FLOOR6_CENTER.x, FLOOR6_CENTER.y, 0xff2a2a, 420)
      host.setBossBanner('🔥 가짜 극락 붕괴! 정화 광선 가속!', 2.6)
      playSound('gong')
      // Upgrade rotating beam to 3 arms and accelerate
      this.beamState.arms = 3
      this.beamState.speedRad = 0.68
      for (const b of this.braziers) {
        b.heatTimer = Math.max(b.heatTimer, 1.4)
      }
      // Spawn one overheating corner brazierCore to preview the 6-2 rm -rf seal break!
      if (!this.room16CoreTriggered && this.braziers.length > 0) {
        this.room16CoreTriggered = true
        const bIdx = Math.floor(Math.random() * this.braziers.length)
        const targetB = this.braziers[bIdx]
        targetB.hiddenForCore = true
        targetB.sprite.setVisible(false)
        targetB.glow.setVisible(false)
        const beforeIds = new Set(host.enemies.map((o) => o.id))
        host.spawnEnemy('brazierCore', targetB.x, targetB.y, false)
        const spawned = host.enemies.find((o) => !beforeIds.has(o.id) && o.kind === 'brazierCore')
        if (spawned) {
          spawned.linkedBrazierIndex = bIdx
          this.room16CoreId = spawned.id
          this.room16CoreTimer = 8.0
        }
        host.setNotice('과열 화로 파괴 → 탄막 소거 + HP 회복!', 2.6)
      }
    }

    // Tether Room 16 preview brazierCore to central golden hub
    if (this.room16CoreId !== null) {
      const core = host.enemies.find((e) => e.id === this.room16CoreId && e.hp > 0)
      if (!core) {
        this.room16CoreId = null
        return
      }
      this.room16CoreTimer -= dt
      if (this.tetherGfx) {
        const pulse = 0.5 + Math.sin(nowSec * 16) * 0.3
        this.tetherGfx.lineStyle(10, 0xff2a2a, pulse * 0.28)
        this.tetherGfx.lineBetween(FLOOR6_CENTER.x, FLOOR6_CENTER.y - 10, core.x, core.y - 46)
        this.tetherGfx.lineStyle(3, 0xfde047, pulse * 0.85)
        this.tetherGfx.lineBetween(FLOOR6_CENTER.x, FLOOR6_CENTER.y - 10, core.x, core.y - 46)
      }
      if (this.room16CoreTimer <= 0) {
        const idx = core.linkedBrazierIndex ?? 0
        if (this.braziers[idx]) {
          this.braziers[idx].hiddenForCore = false
          this.braziers[idx].sprite.setVisible(true)
          this.braziers[idx].glow.setVisible(true)
        }
        host.spawnRing(core.x, core.y - 36, 0xff2a2a, 180)
        core.hp = 0
        core.sprite.destroy()
        core.shadow.destroy()
        core.eyeGlow.destroy()
        const arrIdx = host.enemies.indexOf(core)
        if (arrIdx !== -1) host.enemies.splice(arrIdx, 1)
        this.room16CoreId = null
        host.setNotice('과열 화로 폭발! 적 탄막 강화!', 1.8)
        for (let k = 0; k < 10; k++) {
          const ang = (Math.PI * 2 * k) / 10
          host.spawnEnemyOrb(core.x, core.y - 40, Math.cos(ang) * 320, Math.sin(ang) * 320, 16, 0.88)
        }
      }
    }
  }

  private updatePurificationBeam(dt: number, host: ArenaHost, boss?: EnemyEntity): void {
    const g = this.beamGfx
    if (!g) return
    g.clear()

    // In Boss Room (roomIndex === 2), beam activates starting in Phase 2 (NOT in 6-2 mid-boss room!)
    if (this.roomIndex === 1) {
      this.beamHub?.setAlpha(0)
      return
    }
    if (this.roomIndex === 2 && (!boss || (boss.phaseStage ?? 0) < 1)) {
      this.beamHub?.setAlpha(0)
      return
    }

    const st = this.beamState
    st.hitCooldown = Math.max(0, st.hitCooldown - dt)
    st.timer -= dt

    const ox = FLOOR6_CENTER.x
    const oy = FLOOR6_CENTER.y - 10
    const pillarCircles = host.pillars.map((p) => ({ x: p.x, y: p.y - 14, r: 44 }))

    if (st.phase === 'idle') {
      this.beamHub?.setAlpha(0)
      if (st.timer <= 0) {
        st.phase = 'telegraph'
        st.timer = 1.2
        st.angle = Math.atan2(host.heroY - oy, host.heroX - ox) + 0.55
        st.arms = this.roomIndex === 0 ? (this.paradiseShattered ? 3 : 2) : boss?.isRage ? 3 : 2
        st.speedRad =
          this.roomIndex === 0
            ? this.paradiseShattered
              ? 0.68
              : 0.5
            : boss?.isRage
              ? -0.66
              : 0.44
        host.spawnRing(ox, oy, 0xf5c542, 90)
        if (this.roomIndex === 0) {
          host.setBossBanner('정화 광선! 기둥 뒤로!', 1.8)
        }
      }
      return
    }

    if (st.phase === 'telegraph') {
      this.beamHub?.setPosition(ox, oy).setAlpha(0.55).setRotation(st.timer * 1.4)
      for (let i = 0; i < st.arms; i++) {
        const ang = st.angle + (Math.PI * 2 * i) / st.arms
        const len = computeClippedBeamLength(ox, oy, ang, BEAM_MAX_LEN, pillarCircles)
        g.lineStyle(2, 0xf5c542, 0.35 + Math.sin(st.timer * 18) * 0.2)
        for (let d = 22; d < len; d += 32) {
          const dEnd = Math.min(len, d + 14)
          g.lineBetween(ox + Math.cos(ang) * d, oy + Math.sin(ang) * d, ox + Math.cos(ang) * dEnd, oy + Math.sin(ang) * dEnd)
        }
      }
      if (st.timer <= 0) {
        st.phase = 'active'
        st.timer = 4.4
        host.shakeCamera(110, 0.004)
      }
      return
    }

    // Active rotating purification beam (slender white-gold core + crimson-gold glow, clipped by pillars)
    st.angle += st.speedRad * dt
    this.beamHub?.setPosition(ox, oy).setAlpha(0.85).setRotation(st.angle * 0.8)
    let heroHit = false
    for (let i = 0; i < st.arms; i++) {
      const ang = st.angle + (Math.PI * 2 * i) / st.arms
      const len = computeClippedBeamLength(ox, oy, ang, BEAM_MAX_LEN, pillarCircles)
      const ex = ox + Math.cos(ang) * len
      const ey = oy + Math.sin(ang) * len
      g.lineStyle(14, 0xd97706, 0.24)
      g.lineBetween(ox, oy, ex, ey)
      g.lineStyle(6, 0xf59e0b, 0.58)
      g.lineBetween(ox, oy, ex, ey)
      g.lineStyle(2.5, 0xfffbeb, 0.96)
      g.lineBetween(ox, oy, ex, ey)
      if (len < BEAM_MAX_LEN - 4 && Math.random() < 0.3) {
        host.spawnLightFlash(ex, ey, 0xfef08a, 0.52, 110)
      }

      if (host.dashTimer <= 0 && st.hitCooldown <= 0) {
        const d = distPointToSegment(host.heroX, host.heroY - 18, ox, oy, ex, ey)
        if (d <= BEAM_HALF_WIDTH) heroHit = true
      }
    }
    if (heroHit) {
      st.hitCooldown = 0.55
      host.damageHero(16)
    }
    if (st.timer <= 0) {
      st.phase = 'idle'
      st.timer = this.roomIndex === 0 ? 3.8 : boss?.isRage ? 4.2 : 5.4
    }
  }

  private updateBrushStrokes(dt: number, host: ArenaHost): void {
    const g = this.strokeGfx
    if (!g) return
    g.clear()

    for (let i = this.brushStrokes.length - 1; i >= 0; i--) {
      const s = this.brushStrokes[i]
      s.timer -= dt
      if (!s.detonated) {
        const prog = 1 - Math.max(0, s.timer / s.maxTimer)
        g.lineStyle(s.halfWidth * 2, 0x991b1b, 0.2 + prog * 0.28)
        g.lineBetween(s.x1, s.y1, s.x2, s.y2)
        g.lineStyle(4, 0xff4d4f, 0.65 + prog * 0.35)
        g.lineBetween(s.x1, s.y1, s.x2, s.y2)
        if (s.timer <= 0) {
          s.detonated = true
          s.timer = 0.38
          host.shakeCamera(160, 0.008)
          if (host.dashTimer <= 0 && distPointToSegment(host.heroX, host.heroY - 16, s.x1, s.y1, s.x2, s.y2) <= s.halfWidth) {
            host.damageHero(26)
          }
          // Spawn hellfire burst flashes along the calligraphy stroke
          for (let k = 0; k <= 5; k++) {
            const t = k / 5
            const bx = s.x1 + (s.x2 - s.x1) * t
            const by = s.y1 + (s.y2 - s.y1) * t
            host.spawnLightFlash(bx, by, 0xff3b30, 1.4, 340)
            host.spawnRing(bx, by, 0xf59e0b, 62)
          }
        }
      } else {
        const alpha = Math.max(0, s.timer / 0.38)
        g.lineStyle(s.halfWidth * 2.2, 0xff4500, alpha * 0.55)
        g.lineBetween(s.x1, s.y1, s.x2, s.y2)
        g.lineStyle(s.halfWidth * 0.9, 0xfde047, alpha * 0.85)
        g.lineBetween(s.x1, s.y1, s.x2, s.y2)
        if (s.timer <= 0) this.brushStrokes.splice(i, 1)
      }
    }
  }

  private updateFormatSeal(dt: number, nowSec: number, host: ArenaHost, boss?: EnemyEntity): void {
    const tg = this.tetherGfx
    if (tg) tg.clear()

    if (this.formatSealCooldown > 0 && boss?.isRage && !this.formatSeal.active) {
      this.formatSealCooldown -= dt
    }

    if (!this.formatSeal.active) return

    const seal = this.formatSeal
    if (!boss || boss.hp <= 0) {
      this.clearFormatSeal(host)
      return
    }

    seal.timer -= dt
    const prog = 1 - Math.max(0, seal.timer / seal.maxTimer)

    if (seal.decal) {
      seal.decal.setRotation(nowSec * (0.45 + prog * 1.4))
      seal.decal.setAlpha(0.35 + prog * 0.55)
      seal.decal.setScale((FLOOR6_SEAL_RADIUS * 2) / 512 * (0.94 + prog * 0.08))
    }
    if (seal.ringGfx) {
      seal.ringGfx.clear()
      seal.ringGfx.lineStyle(6, 0xff2a2a, 0.38 + prog * 0.52)
      seal.ringGfx.strokeCircle(FLOOR6_CENTER.x, FLOOR6_CENTER.y, FLOOR6_SEAL_RADIUS)
      // Inner shrinking countdown arc
      const innerR = FLOOR6_SEAL_RADIUS * (1 - prog * 0.95)
      seal.ringGfx.lineStyle(4, 0xfde047, 0.72)
      seal.ringGfx.strokeCircle(FLOOR6_CENTER.x, FLOOR6_CENTER.y, Math.max(12, innerR))
    }

    const brazierCore = seal.brazierEnemyId !== null
      ? host.enemies.find((e) => e.id === seal.brazierEnemyId && e.hp > 0)
      : undefined
    if (tg && brazierCore) {
      const pulse = 0.55 + Math.sin(nowSec * 18) * 0.35
      tg.lineStyle(12, 0xff2a2a, pulse * 0.3)
      tg.lineBetween(boss.x, boss.y - 90, brazierCore.x, brazierCore.y - 52)
      tg.lineStyle(4, 0xfde047, pulse * 0.85)
      tg.lineBetween(boss.x, boss.y - 90, brazierCore.x, brazierCore.y - 52)
    }

    // One timely red format-orb F parry per rm -rf cast (foreshadows Act 2 active F parry!)
    if (
      !this.formatSealParryTriggered &&
      brazierCore &&
      !host.raidMechanicActive &&
      seal.timer < seal.maxTimer - 0.8 &&
      seal.timer > 1.2
    ) {
      this.formatSealParryTriggered = true
      host.startJustSpaceCounter({
        title: '붉은 포맷탄 — 노란 구간에 F!',
        boss,
        durationSec: 1.2,
        windowSec: 0.46,
        onSuccess: () => {
          host.clearEnemyProjectiles()
          if (!this.formatSeal.active) return
          this.formatSeal.timer = Math.min(this.formatSeal.maxTimer, this.formatSeal.timer + 1.5)
          const core = this.formatSeal.brazierEnemyId !== null
            ? host.enemies.find((e) => e.id === this.formatSeal.brazierEnemyId && e.hp > 0)
            : undefined
          if (core) {
            const parryDmg = Math.max(1, Math.round(core.maxHp * 0.6))
            core.hp -= parryDmg
            host.spawnLightFlash(core.x, core.y - 44, 0xfde047, 2.8, 300)
            host.spawnRing(core.x, core.y - 44, 0x22d3ee, 150)
            host.spawnFloatingText(core.x, core.y - 84, `패링 반사 -${parryDmg}!`, '#22d3ee', 680)
            if (core.hp <= 0) {
              core.hp = 0
              core.sprite.destroy()
              core.shadow.destroy()
              core.eyeGlow.destroy()
              const idx = host.enemies.indexOf(core)
              if (idx !== -1) host.enemies.splice(idx, 1)
              this.onEnemyDeath(core, host)
              return
            }
          }
          host.setBossBanner('포맷탄 반사! 화로 대파!', 1.8)
          playSound('clear')
        },
        onFail: () => {
          if (!this.formatSeal.active) return
          host.damageHero(18)
          host.setBossBanner('패링 실패! 화로 파괴!', 1.5)
        },
      })
    }

    if (seal.timer <= 0) {
      // Detonate rm -rf seal inside FLOOR6_SEAL_RADIUS (safe outer lanes untouched!)
      host.shakeCamera(340, 0.016)
      host.spawnLightFlash(FLOOR6_CENTER.x, FLOOR6_CENTER.y, 0xff2a2a, 4.6, 480)
      host.spawnRing(FLOOR6_CENTER.x, FLOOR6_CENTER.y, 0xff2a2a, FLOOR6_SEAL_RADIUS + 20)
      const distHero = Math.hypot(host.heroX - FLOOR6_CENTER.x, host.heroY - FLOOR6_CENTER.y)
      if (distHero <= FLOOR6_SEAL_RADIUS && host.dashTimer <= 0) {
        host.damageHero(55)
        host.setNotice('rm -rf 집행!', 1.4)
      } else {
        host.setNotice('rm -rf 선고 회피!', 1.2)
      }
      if (brazierCore) {
        brazierCore.hp = 0
        brazierCore.sprite.destroy()
        brazierCore.shadow.destroy()
        brazierCore.eyeGlow.destroy()
        const idx = host.enemies.indexOf(brazierCore)
        if (idx !== -1) host.enemies.splice(idx, 1)
      }
      this.clearFormatSeal(host)
      this.formatSealCooldown = 11.5
    }
  }

  private clearFormatSeal(_host: ArenaHost): void {
    const bIdx = this.formatSeal.brazierIndex
    if (this.braziers[bIdx]) {
      this.braziers[bIdx].hiddenForCore = false
      this.braziers[bIdx].sprite.setVisible(true)
      this.braziers[bIdx].glow.setVisible(true)
    }
    this.formatSeal.decal?.destroy()
    this.formatSeal.ringGfx?.destroy()
    this.counterCooldown = Math.max(this.counterCooldown, 3.2)
    this.formatSealParryTriggered = false
    this.formatSeal = {
      active: false,
      timer: 0,
      maxTimer: 5.8,
      brazierIndex: 0,
      brazierEnemyId: null,
      decal: null,
      ringGfx: null,
    }
  }

  private startFormatSeal(boss: EnemyEntity, host: ArenaHost): void {
    if (this.formatSeal.active || this.braziers.length === 0) return
    const bIdx = Math.floor(Math.random() * this.braziers.length)
    const targetB = this.braziers[bIdx]
    targetB.hiddenForCore = true
    targetB.sprite.setVisible(false)
    targetB.glow.setVisible(false)

    const beforeIds = new Set(host.enemies.map((o) => o.id))
    host.spawnEnemy('brazierCore', targetB.x, targetB.y, true)
    const spawned = host.enemies.find((o) => !beforeIds.has(o.id) && o.kind === 'brazierCore')
    if (spawned) spawned.linkedBrazierIndex = bIdx

    const decal = host.scene.add
      .image(FLOOR6_CENTER.x, FLOOR6_CENTER.y, 'decal-seal-ring-f6')
      .setDepth(7)
      .setScale((FLOOR6_SEAL_RADIUS * 2) / 512)
      .setAlpha(0.4)
    const ringGfx = host.scene.add.graphics().setDepth(8)

    this.formatSeal = {
      active: true,
      timer: 5.8,
      maxTimer: 5.8,
      brazierIndex: bIdx,
      brazierEnemyId: spawned ? spawned.id : null,
      decal,
      ringGfx,
    }
    this.formatSealParryTriggered = false
    this.counterCooldown = Math.max(this.counterCooldown, 3.2)
    host.setBossBanner('rm -rf! 화로 파괴 / F 패링', 2.4)
    host.setNotice('화로 파괴 → 그로기!', 1.8)
    host.shakeCamera(220, 0.01)
    boss.attackTimer = 4.4
  }

  private castBrushStrokes(boss: EnemyEntity, host: ArenaHost): void {
    const strokes = boss.isRage ? 3 : 2
    for (let i = 0; i < strokes; i++) {
      const ang = (Math.PI * i) / strokes + (Math.random() - 0.5) * 0.45
      const cx = i === 0 ? host.heroX : host.heroX + (Math.random() - 0.5) * 260
      const cy = i === 0 ? host.heroY - 16 : host.heroY + (Math.random() - 0.5) * 160
      const len = 460
      this.brushStrokes.push({
        x1: cx - Math.cos(ang) * len,
        y1: cy - Math.sin(ang) * len,
        x2: cx + Math.cos(ang) * len,
        y2: cy + Math.sin(ang) * len,
        timer: 1.15,
        maxTimer: 1.15,
        detonated: false,
        halfWidth: 34,
      })
    }
    host.setBossBanner('심판의 붓! 회피!', 1.4)
  }

  private castLotusStorm(boss: EnemyEntity, host: ArenaHost): void {
    const count = boss.isRage ? 16 : 12
    const baseSpin = Math.random() * Math.PI * 2
    const fireLayer = (dir: 1 | -1, spd: number, tintColor: number) => {
      if (host.runEnded || host.roomPaused || host.floorIntroPaused || boss.hp <= 0 || !boss.sprite.active) return
      for (let k = 0; k < count; k++) {
        const ang = baseSpin + dir * ((Math.PI * 2 * k) / count)
        host.spawnEnemyOrb(boss.x, boss.y - 68, Math.cos(ang) * spd, Math.sin(ang) * spd, 16, 0.88)
      }
      host.spawnRing(boss.x, boss.y - 68, tintColor, 200)
    }
    fireLayer(1, 290, 0xf5c542)
    const aimAng = Math.atan2(host.heroY - 24 - (boss.y - 68), host.heroX - boss.x)
    for (const off of [-0.26, 0, 0.26]) {
      const wa = aimAng + off
      host.spawnSpecialEnemyProj?.(boss.x, boss.y - 68, Math.cos(wa) * 360, Math.sin(wa) * 360, {
        texture: 'proj-sys-wave',
        dmg: 17,
        scale: 0.48,
        radius: 22,
        life: 2.8,
      })
    }
    this.trackDelay(host, 340, () => fireLayer(-1, 260, 0xff4b2b))
    this.trackDelay(host, 680, () => {
      if (boss.isRage) fireLayer(1, 325, 0xfde047)
    })
    host.setBossBanner('연꽃 탄막 폭풍!', 1.8)
  }

  private castHellQuake(boss: EnemyEntity, host: ArenaHost): void {
    host.shakeCamera(240, 0.013)
    host.spawnShockwaveRing(boss.x, boss.y - 16, 680, 355, 24, 0xf59e0b)
    this.trackDelay(host, 460, () => {
      if (!host.runEnded && !host.roomPaused && !host.floorIntroPaused && boss.hp > 0 && boss.sprite.active) {
        host.spawnShockwaveRing(boss.x, boss.y - 16, 720, 385, 26, 0xff2a2a)
      }
    })
    host.setBossBanner('업화 대지진! SPACE!', 1.5)
  }

  private castCrossSlashJudgement(boss: EnemyEntity, host: ArenaHost): void {
    // Sweeping arena-splitting + then X calligraphy combo — clear safe quadrants!
    const cx = FLOOR6_CENTER.x
    const cy = FLOOR6_CENTER.y
    const len = 640
    const spawnPair = (diag: boolean, delayWarn: number) => {
      const angles = diag ? [Math.PI * 0.25, Math.PI * 0.75] : [0, Math.PI * 0.5]
      for (const ang of angles) {
        this.brushStrokes.push({
          x1: cx - Math.cos(ang) * len,
          y1: cy - Math.sin(ang) * len,
          x2: cx + Math.cos(ang) * len,
          y2: cy + Math.sin(ang) * len,
          timer: delayWarn,
          maxTimer: delayWarn,
          detonated: false,
          halfWidth: 38,
        })
      }
    }
    spawnPair(false, 1.15)
    this.trackDelay(host, 1250, () => {
      if (!host.runEnded && !host.roomPaused && !host.floorIntroPaused && boss.hp > 0 && boss.sprite.active) {
        spawnPair(true, 1.15)
        playSound('moktak')
      }
    })
    host.setBossBanner('✚ 심판 십자참 → ✕ 연속 참격!', 2.0)
  }

  private castSequentialBrazierSweep(boss: EnemyEntity, host: ArenaHost): void {
    // All 4 corner braziers erupt clockwise in rhythmic sequence!
    host.setBossBanner('🔥 사방 업화 연쇄! 시계방향 회피!', 2.0)
    for (let i = 0; i < this.braziers.length; i++) {
      const b = this.braziers[i]
      if (!b || b.hiddenForCore) continue
      const delay = i * 440
      this.trackDelay(host, delay, () => {
        if (host.runEnded || host.roomPaused || host.floorIntroPaused || boss.hp <= 0 || !boss.sprite.active || b.hiddenForCore || !b.sprite.active) return
        b.heatTimer = 0.72
        host.spawnRing(b.x, b.y - 36, 0xff4500, 120)
        this.trackDelay(host, 680, () => {
          if (host.runEnded || host.roomPaused || host.floorIntroPaused || boss.hp <= 0 || !boss.sprite.active || !b.sprite.active) return
          host.shakeCamera(130, 0.006)
          host.spawnLightFlash(b.x, b.y - 44, 0xff4500, 2.0, 260)
          host.spawnRing(b.x, b.y - 24, 0xf59e0b, 145)
          if (host.dashTimer <= 0 && Math.hypot(host.heroX - b.x, host.heroY - b.y) <= 120) {
            host.damageHero(22)
          }
          const baseAng = Math.atan2(FLOOR6_CENTER.y - b.y, FLOOR6_CENTER.x - b.x)
          for (let k = -2; k <= 2; k++) {
            const ang = baseAng + k * 0.21
            host.spawnEnemyOrb(b.x, b.y - 42, Math.cos(ang) * 345, Math.sin(ang) * 345, 16, 0.88)
          }
        })
      })
    }
  }

  private castBrazierEruption(boss: EnemyEntity, host: ArenaHost): void {
    const count = boss.isRage ? 3 : 2
    const picks = [...this.braziers.keys()].sort(() => Math.random() - 0.5).slice(0, count)
    for (const idx of picks) {
      const b = this.braziers[idx]
      if (!b || b.hiddenForCore) continue
      b.heatTimer = 1.15
      host.spawnRing(b.x, b.y - 36, 0xff4500, 125)
      this.trackDelay(host, 1100, () => {
        if (host.runEnded || host.roomPaused || host.floorIntroPaused || boss.hp <= 0 || !boss.sprite.active || !b.sprite.active) return
        host.shakeCamera(150, 0.006)
        host.spawnLightFlash(b.x, b.y - 44, 0xff4500, 2.2, 340)
        host.spawnRing(b.x, b.y - 24, 0xf59e0b, 165)
        if (host.dashTimer <= 0 && Math.hypot(host.heroX - b.x, host.heroY - b.y) <= 135) {
          host.damageHero(22)
        }
        const baseAng = Math.atan2(host.heroY - b.y, host.heroX - b.x)
        for (let k = -2; k <= 2; k++) {
          const ang = baseAng + k * 0.22
          host.spawnEnemyOrb(b.x, b.y - 42, Math.cos(ang) * 320, Math.sin(ang) * 320, 16, 0.9)
        }
      })
    }
    host.setBossBanner('업화 화로 분출!', 1.5)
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
    if (e.kind === 'brazierCore') {
      return
    }

    if (e.kind === 'cheonnyeo') {
      const cfg = ENEMY_ROLES.cheonnyeo
      const healT = (this.healTimers.get(e.id) ?? cfg.healCooldownSec) - dt
      if (healT <= 0) {
        this.healTimers.set(e.id, cfg.healCooldownSec)
        let healed = false
        for (const o of host.enemies) {
          if (o.id === e.id || o.kind === 'boss-f6' || o.kind === 'brazierCore' || o.hp <= 0) continue
          if (Math.hypot(o.x - e.x, o.y - e.y) <= cfg.healRadius && o.hp < o.maxHp) {
            o.hp = Math.min(o.maxHp, o.hp + cfg.healAmount)
            healed = true
          }
        }
        if (healed) {
          host.spawnRing(e.x, e.y - 16, 0xfde047, cfg.healRadius * 0.55)
          host.spawnFloatingText(e.x, e.y - 54, '정화 회복', '#fde047', 650)
        }
      } else {
        this.healTimers.set(e.id, healT)
      }

      // Periodic 지우개 소멸 장판 (eraser blast) under the hero
      const eraserT = (this.mobEraserTimers.get(e.id) ?? 5.5) - dt
      if (eraserT <= 0) {
        this.mobEraserTimers.set(e.id, 6.2)
        const tx = host.heroX
        const ty = host.heroY - 6
        const sigil = host.scene.add
          .image(tx, ty, 'decal-eraser-f6')
          .setDepth(8)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setScale(0.36, 0.36 * 0.74)
          .setAlpha(0.92)
        const entry = { img: sigil, tween: null as unknown as Phaser.Tweens.Tween }
        entry.tween = host.scene.tweens.add({
          targets: sigil,
          scaleX: 0.86,
          scaleY: 0.86 * 0.74,
          rotation: 1.6,
          duration: 1050,
          onComplete: () => {
            const idx = this.activeSigils.indexOf(entry)
            if (idx !== -1) this.activeSigils.splice(idx, 1)
            sigil.destroy()
            if (host.runEnded || host.roomPaused || host.floorIntroPaused) return
            host.spawnRing(tx, ty, 0xfef08a, 115)
            if (host.dashTimer <= 0 && Math.hypot(host.heroX - tx, host.heroY - ty) <= 88) {
              host.damageHero(20)
            }
          },
        })
        this.activeSigils.push(entry)
      } else {
        this.mobEraserTimers.set(e.id, eraserT)
      }

      const phase = e.cheonnyeoPhase ?? 'hover'
      e.attackTimer -= dt
      if (phase === 'hover') {
        const desired = 275
        const radial = dist > desired + 45 ? 0.55 : dist < desired - 55 ? -0.65 : 0
        const nx = dx / (dist || 1)
        const ny = dy / (dist || 1)
        e.x += (nx * radial - ny * e.orbitDir * 0.72) * e.speed * moveMult * dt
        e.y += (ny * radial + nx * e.orbitDir * 0.72) * e.speed * moveMult * dt
        if (e.attackTimer <= 0) {
          e.cheonnyeoPhase = 'telegraph'
          e.attackTimer = cfg.telegraphSec
          e.aimX = host.heroX
          e.aimY = host.heroY - 22
          e.sprite.setTint(0xfde047)
        }
      } else if (phase === 'telegraph') {
        const ang = Math.atan2((e.aimY ?? host.heroY) - (e.y - 26), (e.aimX ?? host.heroX) - e.x)
        host.telegraphGfx.lineStyle(2, 0xfef08a, 0.72)
        for (const off of [-0.2, 0, 0.2]) {
          const a = ang + off
          for (let d = 24; d < 360; d += 32) {
            const dEnd = Math.min(360, d + 12)
            host.telegraphGfx.lineBetween(e.x + Math.cos(a) * d, e.y - 26 + Math.sin(a) * d, e.x + Math.cos(a) * dEnd, e.y - 26 + Math.sin(a) * dEnd)
          }
        }
        if (e.attackTimer <= 0) {
          // 3-orb golden purification fan!
          for (const off of [-0.2, 0, 0.2]) {
            const a = ang + off
            host.spawnEnemyOrb(e.x, e.y - 26, Math.cos(a) * 390, Math.sin(a) * 390, e.dmg, 0.9)
          }
          e.cheonnyeoPhase = 'recover'
          e.attackTimer = cfg.fireCooldownSec
          host.restoreEnemyTint(e)
        }
      } else if (e.attackTimer <= 0) {
        e.cheonnyeoPhase = 'hover'
        e.attackTimer = 0.65
      }
      return
    }

    if (e.kind === 'geumgang') {
      const cfg = ENEMY_ROLES.geumgang
      const phase = e.geumgangPhase ?? 'march'
      e.attackTimer -= dt
      if (phase === 'march') {
        const nx = dx / (dist || 1)
        const ny = dy / (dist || 1)
        e.x += nx * e.speed * moveMult * dt
        e.y += ny * e.speed * moveMult * dt
        if (dist <= cfg.slamTriggerDist && e.attackTimer <= 0) {
          e.geumgangPhase = 'windup'
          e.attackTimer = cfg.windupSec
          e.sprite.setTint(0xffac1c)
        }
      } else if (phase === 'windup') {
        let sr = this.slamRings.get(e.id)
        if (!sr) {
          sr = host.scene.add
            .image(e.x, e.y - 8, 'decal-slam-f6')
            .setDepth(12)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setAlpha(0.88)
          this.slamRings.set(e.id, sr)
        }
        const prog = 1 - Math.max(0, e.attackTimer / cfg.windupSec)
        const s = 0.62 + prog * 0.56
        sr.setPosition(e.x, e.y - 8).setScale(s, s * 0.74).setRotation(prog * 0.8).setAlpha(0.5 + prog * 0.45)
        if (prog > 0.75) sr.setTint(0xff6b6b)
        else sr.clearTint()
        if (e.attackTimer <= 0) {
          sr.destroy()
          this.slamRings.delete(e.id)
          host.shakeCamera(170, 0.008)
          host.spawnRing(e.x, e.y - 10, 0xf59e0b, 160)
          host.spawnShockwaveRing(e.x, e.y - 10, 360, 340, 20, 0xf59e0b)
          if (host.dashTimer <= 0 && dist <= 132) host.damageHero(e.dmg)
          for (let k = 0; k < 10; k++) {
            const ang = (Math.PI * 2 * k) / 10
            host.spawnEnemyOrb(e.x, e.y - 24, Math.cos(ang) * 275, Math.sin(ang) * 275, 14, 0.85)
          }
          e.geumgangPhase = 'recover'
          e.attackTimer = cfg.recoverSec
          host.restoreEnemyTint(e)
        }
      } else {
        const sr = this.slamRings.get(e.id)
        if (sr) {
          sr.destroy()
          this.slamRings.delete(e.id)
        }
        if (e.attackTimer <= 0) {
          e.geumgangPhase = 'march'
          e.attackTimer = 1.1
        }
      }
      return
    }

    // Mid-boss: 붉은 연꽃 사자 (6-2 — brand-new agile blink + chained twin-halberd dash duelist, NO beam!)
    if (e.kind === 'midboss-f6') {
      const dg = this.midDashGfx
      if (dg) dg.clear()
      if (this.midDashPhase === 'telegraph') {
        this.midDashTimer -= dt
        if (dg) {
          dg.lineStyle(26, 0xff2a2a, 0.22)
          dg.lineBetween(e.x, e.y - 26, e.x + this.midDashDirX * 560, e.y - 26 + this.midDashDirY * 560)
          dg.lineStyle(3.5, 0xfde047, 0.85)
          dg.lineBetween(e.x, e.y - 26, e.x + this.midDashDirX * 560, e.y - 26 + this.midDashDirY * 560)
        }
        if (this.midDashTimer <= 0) {
          this.midDashPhase = 'dash'
          this.midDashTimer = 0.36
          this.midDashHit = false
          host.shakeCamera(140, 0.008)
          playSound('gong')
        }
        return
      }
      if (this.midDashPhase === 'dash') {
        this.midDashTimer -= dt
        this.midDashSlashCd -= dt
        e.x += this.midDashDirX * 820 * dt
        e.y += this.midDashDirY * 820 * dt
        if (this.midDashSlashCd <= 0) {
          this.midDashSlashCd = 0.11
          const slash = host.scene.add
            .image(e.x + this.midDashDirX * 26, e.y - 26 + this.midDashDirY * 26, 'fx-slash-arc-f6')
            .setDepth(26)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setRotation(Math.atan2(this.midDashDirY, this.midDashDirX))
            .setScale(0.42)
            .setAlpha(0.92)
          host.scene.tweens.add({
            targets: slash,
            scale: 0.62,
            alpha: 0,
            duration: 240,
            onComplete: () => slash.destroy(),
          })
          host.spawnRing(e.x, e.y - 26, 0xff4b2b, 56)
        }
        if (!this.midDashHit && host.dashTimer <= 0 && Math.hypot(host.heroX - e.x, host.heroY - e.y) <= e.radius + 34) {
          this.midDashHit = true
          host.damageHero(22)
        }
        if (this.midDashTimer <= 0) {
          if (this.midDashChainLeft > 0) {
            this.midDashChainLeft -= 1
            // Chain straight into a fast 2nd dash aimed at hero's new spot!
            const hLen = Math.hypot(host.heroX - e.x, host.heroY - e.y) || 1
            this.midDashDirX = (host.heroX - e.x) / hLen
            this.midDashDirY = (host.heroY - e.y) / hLen
            this.midDashPhase = 'telegraph'
            this.midDashTimer = 0.52
          } else {
            this.midDashPhase = 'idle'
            e.attackTimer = 1.6
          }
        }
        return
      }

      // Agile stalking movement
      if (dist > 210) {
        e.x += (dx / (dist || 1)) * e.speed * moveMult * dt
        e.y += (dy / (dist || 1)) * e.speed * moveMult * dt
      } else {
        e.x += (-dy / (dist || 1)) * e.orbitDir * e.speed * 0.65 * dt
        e.y += (dx / (dist || 1)) * e.orbitDir * e.speed * 0.65 * dt
      }
      e.attackTimer -= dt
      if (e.attackTimer > 0) return

      const pick = e.patternStep % 3
      e.patternStep += 1
      if (pick === 0) {
        // Pattern 1: 홍련 순간이동 (blink ambush behind/beside hero + 8-orb lotus blossom!)
        host.spawnRing(e.x, e.y - 36, 0xff4b2b, 92)
        const ang = Math.random() * Math.PI * 2
        const bx = Phaser.Math.Clamp(host.heroX + Math.cos(ang) * 210, ARENA.minX + 80, ARENA.maxX - 80)
        const by = Phaser.Math.Clamp(host.heroY + Math.sin(ang) * 150, ARENA.minY + 80, ARENA.maxY - 80)
        e.x = bx
        e.y = by
        host.spawnLightFlash(bx, by - 40, 0xff2a2a, 2.2, 260)
        host.spawnRing(bx, by - 36, 0xfde047, 115)
        for (let k = 0; k < 8; k++) {
          const oa = (Math.PI * 2 * k) / 8
          if (host.spawnSpecialEnemyProj) {
            host.spawnSpecialEnemyProj(bx, by - 42, Math.cos(oa) * 320, Math.sin(oa) * 320, {
              texture: 'proj-lotus-chakram-f6',
              dmg: 15,
              scale: 0.28,
              radius: 17,
              life: 4.0,
              spinRate: 11,
            })
          } else {
            host.spawnEnemyOrb(bx, by - 42, Math.cos(oa) * 320, Math.sin(oa) * 320, 15, 0.85)
          }
        }
        host.setBossBanner('홍련 섬광!', 1.2)
        playSound('moktak')
        e.attackTimer = 1.85
      } else if (pick === 1) {
        // Pattern 2: 쌍창 연쇄 돌진 (chained x2!)
        const hLen = Math.hypot(dx, dy) || 1
        this.midDashDirX = dx / hLen
        this.midDashDirY = dy / hLen
        this.midDashChainLeft = 1
        this.midDashPhase = 'telegraph'
        this.midDashTimer = 0.65
        host.setBossBanner('쌍창 연쇄 돌진! 측면 회피!', 1.4)
      } else {
        // Pattern 3: 화염 차크람 원환 (swirling dual lotus rings!)
        const baseSpin = Math.random() * Math.PI * 2
        for (let k = 0; k < 10; k++) {
          const oa = baseSpin + (Math.PI * 2 * k) / 10
          if (host.spawnSpecialEnemyProj) {
            host.spawnSpecialEnemyProj(e.x, e.y - 46, Math.cos(oa) * 295, Math.sin(oa) * 295, {
              texture: 'proj-lotus-chakram-f6',
              dmg: 16,
              scale: 0.29,
              radius: 17,
              life: 4.2,
              spinRate: 12,
            })
          } else {
            host.spawnEnemyOrb(e.x, e.y - 46, Math.cos(oa) * 295, Math.sin(oa) * 295, 16, 0.86)
          }
        }
        this.trackDelay(host, 380, () => {
          if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
          for (let k = 0; k < 10; k++) {
            const oa = baseSpin + Math.PI / 10 + (Math.PI * 2 * k) / 10
            if (host.spawnSpecialEnemyProj) {
              host.spawnSpecialEnemyProj(e.x, e.y - 46, Math.cos(oa) * 270, Math.sin(oa) * 270, {
                texture: 'proj-lotus-chakram-f6',
                dmg: 15,
                scale: 0.28,
                radius: 17,
                life: 4.2,
                spinRate: -12,
              })
            } else {
              host.spawnEnemyOrb(e.x, e.y - 46, Math.cos(oa) * 270, Math.sin(oa) * 270, 15, 0.84)
            }
          }
        })
        host.setBossBanner('홍련 차크람!', 1.2)
        e.attackTimer = 2.0
      }
      return
    }

    // King Yeomra (boss-f6) — oversized 3-phase Act 1 Finale boss
    if (e.kind === 'boss-f6') {
      if ((e.groggyTimer ?? 0) > 0) {
        e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
        e.sprite.setTint(0xffe066)
        if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
        return
      }
      const hpRatio = e.hp / e.maxHp
      const stage = e.phaseStage ?? 0

      // Trigger a pillar-cover wipe early in Phase 1 (HP 80%) so Floor 6 immediately tops Floor 3
      if (!this.phase1WipeTriggered && hpRatio <= 0.8 && !host.bossWipe) {
        this.phase1WipeTriggered = true
        host.startBossMapWipe(e, 'f3_blank_erase', () => {
          host.shakeCamera(240, 0.013)
          host.spawnRing(e.x, e.y - 60, 0xf5c542, 340)
        })
      }

      // Enter Phase 2 at 65% HP
      if (stage < 1 && hpRatio <= 0.65) {
        e.phaseStage = 1
        host.shakeCamera(240, 0.011)
        host.spawnRing(e.x, e.y - 72, 0xf5c542, 260)
        host.setBossBanner('2페이즈 · 심판의 붓!', 2.0)
        const room = FLOOR6_ROOMS[this.roomIndex]
        if (room?.bossPhase2Summons) {
          for (const s of room.bossPhase2Summons) {
            host.spawnPortalEnemy(s.kind, s.x, s.y, s.elite)
          }
        }
        this.beamState.timer = 1.2
      }

      // HP 50% Finale 6-Key QTE!
      if (!this.qteTriggered && hpRatio <= 0.5 && !host.bossWipe && !this.formatSeal.active && !host.raidMechanicActive) {
        this.qteTriggered = true
        host.startKeySequenceGimmick({
          title: '심판서 파기 — 6키를 순서대로 입력하라!',
          length: 6,
          durationSec: 5.2,
          onSuccess: () => {
            e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.08))
            e.groggyTimer = 3.0
            host.spawnHealOrb?.(e.x, e.y + 62, 16, 18)
            host.setBossBanner('심판서 파기! 그로기!', 2.0)
          },
          onFail: () => {
            host.damageHero(34)
            this.castLotusStorm(e, host)
            host.setBossBanner('파기 실패! 연꽃 폭풍!', 1.8)
          },
        })
        return
      }

      // Enter Phase 3 (Rage) at 35% HP — Dramatic Act 1 Finale Transformation!
      if (!e.isRage && hpRatio <= 0.35) {
        e.isRage = true
        e.phaseStage = 2
        e.speed = 118
        e.sprite.setTexture('boss-f6-rage')
        host.clearEnemyProjectiles()
        host.triggerHitstop(0.14)
        host.shakeCamera(420, 0.018)
        host.spawnLightFlash(e.x, e.y - 80, 0xff2a2a, 4.4, 520)
        host.spawnRing(e.x, e.y - 80, 0xff2a2a, 360)
        host.spawnHealOrb?.(host.heroX, Math.min(820, host.heroY + 56), 22, 18)
        host.setBossBanner('🔥 각성 · FORCE FORMAT — "모든 기록을 삭제한다!"', 2.8)
        playSound('gong')
        // Reverse & speed up central beam immediately on Rage!
        this.beamState.arms = 3
        this.beamState.speedRad = -0.66
        this.beamState.timer = Math.min(this.beamState.timer, 1.0)
        if (!this.rageAura) {
          this.rageAura = host.scene.add
            .image(e.x, e.y - 72, 'fx-glow')
            .setDepth(18)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xff2a2a)
            .setScale(2.7)
            .setAlpha(0.32)
        }
        this.formatSealCooldown = 1.6
      }

      // Slow imposing approach
      if (dist > 220) {
        e.x += (dx / (dist || 1)) * e.speed * moveMult * dt
        e.y += (dy / (dist || 1)) * e.speed * moveMult * dt
      } else {
        e.x += (-dy / (dist || 1)) * e.orbitDir * e.speed * 0.45 * dt
        e.y += (dx / (dist || 1)) * e.orbitDir * e.speed * 0.45 * dt
      }

      if (this.formatSeal.active || host.raidMechanicActive) return

      if (!host.bossWipe) {
        this.counterCooldown -= dt
        if (this.counterCooldown <= 0) {
          this.counterCooldown = e.isRage ? 6.0 : 7.5
          host.startJustSpaceCounter({
            title: '심판 참격 — 노란 구간에 F!',
            boss: e,
            durationSec: 1.05,
            windowSec: 0.44,
            onSuccess: () => {
              host.clearEnemyProjectiles()
              e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.05))
              e.groggyTimer = 1.7
              host.setBossBanner('참격 패링! 그로기!', 1.8)
              playSound('clear')
            },
            onFail: () => {
              host.damageHero(32)
              host.spawnShockwaveRing(e.x, e.y - 16, 650, 390, 22, 0xff2a2a)
              host.setBossBanner('카운터 실패!', 1.5)
            },
          })
          return
        }
      }

      e.attackTimer -= dt
      if (e.attackTimer > 0) return

      if (e.isRage && this.formatSealCooldown <= 0) {
        this.startFormatSeal(e, host)
        return
      }

      const step = e.patternStep
      e.patternStep += 1

      if ((e.phaseStage ?? 0) === 0) {
        // Phase 1: Eopgyeongdae Mirror Summon — 2-Part Judge Combos!
        switch (step % 4) {
          case 0:
            host.setBossBanner('합동 · 초안 + 먹물!', 1.6)
            castBossF1RadialBarrage(e, dx, dy, host)
            castBossF3InkWave(e, host)
            e.attackTimer = 1.35
            break
          case 1:
            host.setBossBanner('합동 · 견인 + 반사탄!', 1.6)
            castBossF2ChainVolley(e, dx, dy, host)
            castBossF4ReflectVolley(e, dx, dy, host)
            e.attackTimer = 1.45
            break
          case 2:
            host.setBossBanner('합동 · 철퇴 + 붓!', 1.6)
            castBossF5MaceSlam(e, dx, dy, () => host.shakeCamera(160, 0.008), host)
            this.castBrushStrokes(e, host)
            e.attackTimer = 1.5
            break
          default:
            host.setBossBanner('합동 · 화로 + 먹물!', 1.6)
            this.castBrazierEruption(e, host)
            castBossF3InkWave(e, host)
            e.attackTimer = 1.5
            break
        }
      } else if (e.isRage) {
        // Phase 3 Rage: Dramatic high-readability Finale patterns!
        const mod = step % 5
        if (mod === 0) {
          this.castCrossSlashJudgement(e, host)
          e.attackTimer = 1.75
        } else if (mod === 1) {
          this.castSequentialBrazierSweep(e, host)
          e.attackTimer = 1.85
        } else if (mod === 2) {
          this.castLotusStorm(e, host)
          e.attackTimer = 1.4
        } else if (mod === 3) {
          this.castHellQuake(e, host)
          e.attackTimer = 1.55
        } else {
          if (!host.bossWipe) {
            host.startBossMapWipe(e, 'f2_404_pulse', () => {
              host.shakeCamera(280, 0.015)
              host.spawnRing(e.x, e.y - 54, 0xff2a2a, 360)
            })
          } else {
            this.castCrossSlashJudgement(e, host)
          }
          e.attackTimer = 1.65
        }
      } else {
        // Phase 2: Brush strokes, brazier eruptions, lotus spiral, hell quake, and mirror barrages
        const mod = step % 5
        if (mod === 0) {
          this.castBrushStrokes(e, host)
          e.attackTimer = 1.55
        } else if (mod === 1) {
          this.castBrazierEruption(e, host)
          e.attackTimer = 1.6
        } else if (mod === 2) {
          this.castLotusStorm(e, host)
          e.attackTimer = 1.5
        } else if (mod === 3) {
          this.castHellQuake(e, host)
          e.attackTimer = 1.65
        } else {
          if (!host.bossWipe) {
            host.startBossMapWipe(e, 'f2_404_pulse', () => {
              host.shakeCamera(260, 0.014)
              host.spawnRing(e.x, e.y - 54, 0xf5c542, 340)
            })
          } else {
            this.castLotusStorm(e, host)
          }
          e.attackTimer = 1.7
        }
      }
    }
  }

  onProjectileStep(_p: ProjEntity, _host: ArenaHost): 'keep' | 'reflected' | 'destroyed' {
    return 'keep'
  }

  clampBounds(x: number, y: number, r: number): { x: number; y: number } {
    return clampToFloor6Bounds(x, y, r)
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
    // TRUE invulnerability while rm -rf format seal is charging — player MUST destroy the red-linked brazierCore!
    if (e.kind === 'boss-f6' && this.formatSeal.active) {
      if (!isDot && (e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 0.5
        host.spawnRing(e.x, e.y - 80, 0xff2a2a, 96)
        host.spawnFloatingText(e.x, e.y - 175, '과열 화로 파괴 먼저!', '#ff6b74', 580)
      }
      return { blocked: true, dmg: 0 }
    }
    // Combined with HellArenaScene's 1.35x groggy multiplier -> ~1.51x total damage during seal-interrupt groggy
    if (e.kind === 'boss-f6' && (e.groggyTimer ?? 0) > 0) {
      return { blocked: false, dmg: Math.round(dmg * 1.12) }
    }
    return { blocked: false, dmg }
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    this.healTimers.delete(e.id)
    this.mobEraserTimers.delete(e.id)
    const sr = this.slamRings.get(e.id)
    if (sr) {
      sr.destroy()
      this.slamRings.delete(e.id)
    }
    if (e.kind === 'midboss-f6') {
      this.midDashGfx?.clear()
      this.midDashPhase = 'idle'
      this.midDashTimer = 0
      this.midDashChainLeft = 0
    }
    if (e.kind === 'brazierCore' && this.roomIndex === 0 && e.id === this.room16CoreId) {
      this.room16CoreId = null
      const bIdx = e.linkedBrazierIndex ?? 0
      if (this.braziers[bIdx]) {
        this.braziers[bIdx].hiddenForCore = false
        this.braziers[bIdx].sprite.setVisible(true)
        this.braziers[bIdx].glow.setVisible(true)
      }
      host.clearEnemyProjectiles()
      host.healHero(20)
      for (const o of host.enemies) {
        if (o.hp > 0 && o.id !== e.id) {
          o.staggerTimer = Math.max(o.staggerTimer, 2.5)
        }
      }
      host.triggerHitstop(0.08)
      host.shakeCamera(200, 0.01)
      host.spawnLightFlash(e.x, e.y - 44, 0xfde047, 3.0, 340)
      host.spawnRing(e.x, e.y - 44, 0xfde047, 240)
      host.spawnHealOrb?.(FLOOR6_CENTER.x, FLOOR6_CENTER.y, 18, 18)
      host.setBossBanner('✨ 화로 파괴! 탄막 소거 · 적 전체 경직 · HP +20!', 2.2)
      playSound('clear')
      playSound('gong')
      return
    }
    if (e.kind === 'brazierCore' && this.formatSeal.active) {
      this.clearFormatSeal(host)
      const boss = host.enemies.find((o) => o.kind === 'boss-f6' && o.hp > 0)
      if (boss) {
        boss.groggyTimer = 2.4
        boss.attackTimer = 2.6
        host.triggerHitstop(0.1)
        host.shakeCamera(240, 0.012)
        host.spawnLightFlash(boss.x, boss.y - 80, 0xfde047, 3.2, 420)
        host.spawnRing(boss.x, boss.y - 72, 0xfde047, 240)
        host.spawnHealOrb?.(e.x, e.y, 18, 18)
        host.setBossBanner('선고 차단! 그로기!', 2.2)
        host.setNotice('폭딜 찬스!', 1.5)
        playSound('gong')
      }
      this.formatSealCooldown = 12.0
    }
    if (e.kind === 'boss-f6') {
      this.clearFormatSeal(host)
      this.rageAura?.destroy()
      this.rageAura = undefined
      this.brushStrokes = []
      this.beamGfx?.clear()
      this.strokeGfx?.clear()
      this.tetherGfx?.clear()
      // Remove any leftover brazierCore
      for (const o of [...host.enemies]) {
        if (o.kind === 'brazierCore') {
          o.hp = 0
          o.sprite.destroy()
          o.shadow.destroy()
          o.eyeGlow.destroy()
          const idx = host.enemies.indexOf(o)
          if (idx !== -1) host.enemies.splice(idx, 1)
        }
      }
    }
  }

  getBossMeta(boss: EnemyEntity, _host: ArenaHost): BossHudMeta | null {
    if (boss.kind === 'midboss-f6') {
      return { name: "수문장 '붉은 연꽃 사자' [중간보스]", invulnerable: false, status: '쌍창 연쇄 돌진 · 순간이동!' }
    }
    if (boss.kind !== 'boss-f6') return null
    const invulnerable = this.formatSeal.active
    const status = (boss.groggyTimer ?? 0) > 0
      ? '그로기 (피해 1.5배!)'
      : this.formatSeal.active
        ? 'rm -rf 선고 캐스팅 (과열 화로 파괴!)'
        : boss.isRage
          ? '각성 · 포맷 선고자'
          : (boss.phaseStage ?? 0) >= 1
            ? '심판의 붓 & 업화 화로'
            : '업경대 심판 (1~5층 소환)'
    return {
      name: boss.isRage ? '염라대왕 [포맷 선고자]' : '염라대왕 [1막 최종전]',
      invulnerable,
      status,
    }
  }

  clear(): void {
    for (const t of this.activeTimers) t.remove()
    this.activeTimers = []
    for (const s of this.activeSigils) {
      s.tween.stop()
      s.img.destroy()
    }
    this.activeSigils = []
    for (const b of this.braziers) {
      b.sprite.destroy()
      b.glow.destroy()
    }
    this.braziers = []
    this.beamGfx?.destroy()
    this.beamGfx = undefined
    this.beamHub?.destroy()
    this.beamHub = undefined
    for (const sr of this.slamRings.values()) sr.destroy()
    this.slamRings.clear()
    this.strokeGfx?.destroy()
    this.strokeGfx = undefined
    this.tetherGfx?.destroy()
    this.tetherGfx = undefined
    this.atmosphereGfx?.destroy()
    this.atmosphereGfx = undefined
    this.midDashGfx?.destroy()
    this.midDashGfx = undefined
    this.midDashPhase = 'idle'
    this.midDashTimer = 0
    this.midDashChainLeft = 0
    this.rageAura?.destroy()
    this.rageAura = undefined
    this.formatSeal.decal?.destroy()
    this.formatSeal.ringGfx?.destroy()
    this.counterCooldown = Math.max(this.counterCooldown, 3.2)
    this.formatSealParryTriggered = false
    this.paradiseShattered = false
    this.room16CoreTriggered = false
    this.room16CoreId = null
    this.room16CoreTimer = 0
    this.room16Elapsed = 0
    this.formatSeal = {
      active: false,
      timer: 0,
      maxTimer: 5.8,
      brazierIndex: 0,
      brazierEnemyId: null,
      decal: null,
      ringGfx: null,
    }
    this.brushStrokes = []
    this.healTimers.clear()
    this.mobEraserTimers.clear()
  }

  destroy(): void {
    this.clear()
  }
}

// Keep ARENA import referenced for layout consistency if needed elsewhere
export const _FLOOR6_ARENA_REF = ARENA
