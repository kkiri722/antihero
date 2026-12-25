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
export function castBossF4ReflectVolley(
  e: EnemyEntity,
  dx: number,
  dy: number,
  host: ArenaHost,
  shouldCancel?: () => boolean
): Phaser.Time.TimerEvent[] {
  const baseAng = Math.atan2(dy, dx)
  const isRage = Boolean(e.isRage) || (e.phaseStage ?? 0) >= 2
  const half = isRage ? 4 : 3
  const stepAng = isRage ? 0.16 : 0.18
  const spd = isRage ? 395 : 335
  const fireWave = (offsetAng: number, waveSpd: number, sendWave: boolean) => {
    if (shouldCancel?.() || host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    for (let k = -half; k <= half; k++) {
      const ang = baseAng + offsetAng + k * stepAng
      if (sendWave && k === 0 && host.spawnSpecialEnemyProj) {
        host.spawnSpecialEnemyProj(e.x, e.y - 54, Math.cos(ang) * waveSpd, Math.sin(ang) * waveSpd, {
          texture: 'proj-sys-wave',
          dmg: 16,
          scale: 0.46,
          radius: 22,
          life: 3.4,
          mirrorBouncesLeft: 2,
        })
      } else {
        host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * waveSpd, Math.sin(ang) * waveSpd, 15, 0.86, 2)
      }
    }
    host.spawnRing(e.x, e.y - 54, 0x22d3ee, 118)
  }
  for (let k = -half; k <= half; k += 2) {
    const ang = baseAng + k * stepAng
    host.telegraphGfx.lineStyle(2, 0x2dd4bf, 0.55)
    host.telegraphGfx.lineBetween(e.x, e.y - 54, e.x + Math.cos(ang) * 210, e.y - 54 + Math.sin(ang) * 210)
  }
  return [
    host.scene.time.delayedCall(420, () => fireWave(0, spd, true)),
    host.scene.time.delayedCall(740, () => fireWave(stepAng * 0.5, spd * 0.92, false)),
  ]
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
  readonly ownedEnemyKinds = ['jiangshi', 'butterfly', 'parrot', 'doppelganger', 'midboss-f4', 'boss-f4'] as const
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
  private midbossAuraRing?: Phaser.GameObjects.Image
  private midbossAuraGlow?: Phaser.GameObjects.Image
  private midbossMirror: {
    cloneIds: number[]
    angle: number
    radius: number
    swapTimer: number
    swapAnim: {
      t: number
      dur: number
      from: Map<number, { x: number; y: number }>
      to: Map<number, { x: number; y: number }>
    } | null
    beam: { phase: 'idle' | 'telegraph' | 'active'; timer: number; hitCd: number }
    cloneRings: Map<number, Phaser.GameObjects.Image>
  } = {
    cloneIds: [],
    angle: -Math.PI / 2,
    radius: 265,
    swapTimer: 4.2,
    swapAnim: null,
    beam: { phase: 'idle', timer: 2.0, hitCd: 0 },
    cloneRings: new Map(),
  }
  private cloneTestTriggered = false
  private volleyTimers: Phaser.Time.TimerEvent[] = []
  private cloneTest: {
    active: boolean
    round: 1 | 2 | 3
    misses: number
    phase: 'pull' | 'reveal' | 'shuffle' | 'pick' | 'between'
    phaseTimer: number
    timer: number
    nextRound: 1 | 2 | 3 | null
    cloneIds: number[]
    slotOrder: number[]
    slotPositions: { x: number; y: number }[]
    swaps: { a: number; b: number }[]
    swapIndex: number
    swapElapsed: number
    swapDuration: number
    sigil: Phaser.GameObjects.Image | null
    selectGlow: Phaser.GameObjects.Image | null
    selectLabel: Phaser.GameObjects.Text | null
    selectedId: number | null
  } = {
    active: false,
    round: 1,
    misses: 0,
    phase: 'pull',
    phaseTimer: 0,
    timer: 0,
    nextRound: null,
    cloneIds: [],
    slotOrder: [],
    slotPositions: [],
    swaps: [],
    swapIndex: 0,
    swapElapsed: 0,
    swapDuration: 0.55,
    sigil: null,
    selectGlow: null,
    selectLabel: null,
    selectedId: null,
  }
  private counterCooldown = 2.6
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
    scene.load.image('midboss-f4', '/game/sprites/midboss-f4.webp')
    scene.load.image('proj-mirror-chakram-f4', '/game/fx/proj-mirror-chakram-f4.webp')
    scene.load.image('boss-f4', '/game/sprites/boss-f4.webp')
    scene.load.image('boss-f4-rage', '/game/sprites/boss-f4-rage.webp')
    scene.load.image('pillar-f4', '/game/props/pillar-f4.webp')
    scene.load.image('mirrorwall-f4', '/game/props/mirrorwall-f4.webp')
    scene.load.image('orb-fake-f4', '/game/fx/orb-fake-f4.webp')
  }

  init(host: ArenaHost): void {
    this.bossOverlayGfx = host.scene.add.graphics().setDepth(34)
    this.prismGfx = host.scene.add.graphics().setDepth(31).setBlendMode(Phaser.BlendModes.ADD)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR4_ROOMS[roomIndexInFloor] ?? FLOOR4_ROOMS[0]
    this.currentShape = layout.shape
    this.counterCooldown = 2.6
    this.cloneTestTriggered = false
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
      host.setBossBanner('4층 거울지옥 — 함정 구슬 주의!', 2.0)
      playSound('gong')
    } else if (roomIndexInFloor === 2) {
      host.setBossBanner("중간보스 · 만화경 호법 — \"어느 쪽이 진짜일까?\"", 2.0)
      playSound('gong')
    } else if (roomIndexInFloor === 3) {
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

  private cancelPendingVolleys(): void {
    for (const t of this.volleyTimers) t.remove(false)
    this.volleyTimers = []
  }

  private getRoundConfig(round: 1 | 2 | 3): { bodies: number; revealSec: number; swapCount: number; swapDuration: number; pickSec: number } {
    if (round === 1) return { bodies: 4, revealSec: 1.4, swapCount: 2, swapDuration: 0.72, pickSec: 10.0 }
    if (round === 2) return { bodies: 4, revealSec: 1.2, swapCount: 4, swapDuration: 0.54, pickSec: 11.0 }
    return { bodies: 5, revealSec: 1.1, swapCount: 6, swapDuration: 0.44, pickSec: 13.0 }
  }

  private startCloneTest(boss: EnemyEntity, host: ArenaHost): void {
    this.cancelPendingVolleys()
    this.clearCloneTest(host)
    this.cloneTestTriggered = true
    host.clearEnemyProjectiles()
    boss.attackTimer = 4.0
    this.cloneTest = {
      active: true,
      round: 1,
      misses: 0,
      phase: 'pull',
      phaseTimer: 0.48,
      timer: 0,
      nextRound: null,
      cloneIds: [],
      slotOrder: [],
      slotPositions: [],
      swaps: [],
      swapIndex: 0,
      swapElapsed: 0,
      swapDuration: 0.62,
      sigil: null,
      selectGlow: null,
      selectLabel: null,
      selectedId: null,
    }
    host.spawnRing(FLOOR4_CENTER.x, FLOOR4_CENTER.y, 0x22d3ee, 180)
    host.setBossBanner('🪞 3연속 야바위! 가까이 가서 [F] 선택', 2.2)
    playSound('gong')
  }

  private setupCloneRound(boss: EnemyEntity, round: 1 | 2 | 3, host: ArenaHost): void {
    this.destroyClonesOnly(host)
    const cfg = this.getRoundConfig(round)
    const rx = 420
    const ry = 215
    const slotPositions: { x: number; y: number }[] = []
    for (let i = 0; i < cfg.bodies; i++) {
      const ang = -Math.PI / 2 + (Math.PI * 2 * i) / cfg.bodies
      slotPositions.push({
        x: FLOOR4_CENTER.x + Math.cos(ang) * rx,
        y: FLOOR4_CENTER.y + Math.sin(ang) * ry,
      })
    }

    const realSlot = Math.floor(Math.random() * cfg.bodies)
    const tex = boss.isRage ? 'boss-f4-rage' : 'boss-f4'
    const cloneIds: number[] = []
    const slotOrder: number[] = new Array(cfg.bodies)

    boss.x = slotPositions[realSlot].x
    boss.y = slotPositions[realSlot].y
    boss.sprite.setPosition(boss.x, boss.y).clearTint().setAlpha(1)
    boss.attackTimer = 4.0
    slotOrder[realSlot] = boss.id

    for (let i = 0; i < cfg.bodies; i++) {
      if (i === realSlot) continue
      const pos = slotPositions[i]
      const beforeIds = new Set(host.enemies.map((o) => o.id))
      host.spawnEnemy('doppelganger', pos.x, pos.y, false)
      const clone = host.enemies.find((o) => !beforeIds.has(o.id) && o.kind === 'doppelganger')
      if (clone) {
        // Dim clones during reveal so the real boss stands out 100% unmistakably
        clone.sprite
          .setTexture(tex)
          .setOrigin(0.5, 0.94)
          .setScale(boss.sprite.scaleX, boss.sprite.scaleY)
          .setTint(0x475569)
          .setAlpha(0.25)
        clone.shadow.setScale(boss.shadow.scaleX, boss.shadow.scaleY)
        clone.eyeGlow.setTint(boss.eyeGlow.tintTopLeft).setScale(boss.eyeGlow.scaleX).setAlpha(0.12)
        clone.hp = Math.max(80, Math.round(boss.maxHp * 0.04))
        clone.maxHp = clone.hp
        clone.attackTimer = 99
        cloneIds.push(clone.id)
        slotOrder[i] = clone.id
      }
    }

    // Build swap pairs guaranteeing no immediate back-to-back identical swap
    const swaps: { a: number; b: number }[] = []
    let prevKey = ''
    for (let s = 0; s < cfg.swapCount; s++) {
      let a = 0
      let b = 1
      for (let tries = 0; tries < 8; tries++) {
        a = Math.floor(Math.random() * cfg.bodies)
        b = (a + 1 + Math.floor(Math.random() * (cfg.bodies - 1))) % cfg.bodies
        const key = `${Math.min(a, b)}-${Math.max(a, b)}`
        if (key !== prevKey) {
          prevKey = key
          break
        }
      }
      swaps.push({ a, b })
    }

    // Steady golden halo + crisp ▼ 진짜 pointer above real boss (zero tacky floor sticker!)
    this.cloneTest.sigil?.destroy()
    this.cloneTest.selectLabel?.destroy()
    const sigil = host.scene.add
      .image(boss.x, boss.y - 60, 'fx-glow')
      .setDepth(19)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setScale(2.15)
      .setTint(0xfde047)
      .setAlpha(0.85)
    const revealLabel = host.scene.add
      .text(boss.x, boss.y - 134, '▼ 진짜', {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '22px',
        fontStyle: 'bold',
        color: '#fde047',
        stroke: '#09090b',
        strokeThickness: 5,
      })
      .setOrigin(0.5)
      .setDepth(45)

    this.cloneTest.round = round
    this.cloneTest.phase = 'reveal'
    this.cloneTest.phaseTimer = cfg.revealSec
    this.cloneTest.timer = cfg.pickSec
    this.cloneTest.nextRound = null
    this.cloneTest.cloneIds = cloneIds
    this.cloneTest.slotOrder = slotOrder
    this.cloneTest.slotPositions = slotPositions
    this.cloneTest.swaps = swaps
    this.cloneTest.swapIndex = 0
    this.cloneTest.swapElapsed = 0
    this.cloneTest.swapDuration = cfg.swapDuration
    this.cloneTest.sigil = sigil
    this.cloneTest.selectLabel = revealLabel
    host.clearEnemyProjectiles()
    host.spawnRing(boss.x, boss.y - 54, 0xfde047, 132)
    host.setBossBanner(`🪞 ${round}/3 진짜를 기억!`, 1.8)
  }

  private destroyClonesOnly(host: ArenaHost): void {
    const st = this.cloneTest
    st.sigil?.destroy()
    st.sigil = null
    st.selectGlow?.destroy()
    st.selectGlow = null
    st.selectLabel?.destroy()
    st.selectLabel = null
    st.selectedId = null
    for (const id of st.cloneIds) {
      const idx = host.enemies.findIndex((o) => o.id === id)
      if (idx !== -1) {
        const clone = host.enemies[idx]
        host.spawnRing(clone.x, clone.y - 36, 0x22d3ee, 56)
        clone.sprite.destroy()
        clone.shadow.destroy()
        clone.eyeGlow.destroy()
        host.enemies.splice(idx, 1)
      }
    }
    st.cloneIds = []
  }

  private clearCloneTest(host: ArenaHost): void {
    this.destroyClonesOnly(host)
    this.cloneTest = {
      active: false,
      round: 1,
      misses: 0,
      phase: 'pull',
      phaseTimer: 0,
      timer: 0,
      nextRound: null,
      cloneIds: [],
      slotOrder: [],
      slotPositions: [],
      swaps: [],
      swapIndex: 0,
      swapElapsed: 0,
      swapDuration: 0.62,
      sigil: null,
      selectGlow: null,
      selectLabel: null,
      selectedId: null,
    }
  }

  private findCloneEntity(id: number, boss: EnemyEntity, host: ArenaHost): EnemyEntity | undefined {
    return id === boss.id ? boss : host.enemies.find((o) => o.id === id && o.hp > 0)
  }

  private handleCloneRoundFail(boss: EnemyEntity, host: ArenaHost, reasonLabel: string): void {
    const st = this.cloneTest
    st.misses += 1
    this.destroyClonesOnly(host)
    host.spawnRing(boss.x, boss.y - 50, 0xff2a3c, 160)
    playSound('gong')

    if (st.misses >= 2) {
      this.clearCloneTest(host)
      host.setBossBanner('💀 2회 실패! 천면거울에 삼켜졌다!', 2.6)
      if (host.penalizeHero) host.penalizeHero(1, true)
      else host.damageHero(99999)
      return
    }

    if (host.penalizeHero) host.penalizeHero(0.5, false)
    else host.damageHero(50)

    if (st.round < 3) {
      st.phase = 'between'
      st.phaseTimer = 0.95
      st.nextRound = (st.round + 1) as 1 | 2 | 3
      host.setBossBanner(`❌ ${reasonLabel} · HP -50%! (다음=패배)`, 2.2)
    } else {
      this.clearCloneTest(host)
      boss.groggyTimer = 1.6
      boss.attackTimer = 2.0
      host.setBossBanner(`❌ ${reasonLabel} · HP -50%! 종료`, 2.0)
    }
  }

  private updateCloneTest(dt: number, nowSec: number, host: ArenaHost): void {
    const st = this.cloneTest
    if (!st.active) return
    const boss = host.enemies.find((e) => e.kind === 'boss-f4' && e.hp > 0)
    if (!boss) {
      this.clearCloneTest(host)
      return
    }

    if (st.phase === 'pull') {
      st.phaseTimer -= dt
      const t = Math.min(1, dt * 8.5)
      host.setHeroPos(
        host.heroX + (FLOOR4_CENTER.x - host.heroX) * t,
        host.heroY + (FLOOR4_CENTER.y - host.heroY) * t
      )
      if (st.phaseTimer <= 0) {
        this.setupCloneRound(boss, 1, host)
      }
      return
    }

    if (st.phase === 'between') {
      st.phaseTimer -= dt
      if (st.phaseTimer <= 0 && st.nextRound) {
        this.setupCloneRound(boss, st.nextRound, host)
      }
      return
    }

    if (st.phase === 'reveal') {
      st.phaseTimer -= dt
      const pulse = 0.92 + Math.sin(nowSec * 14) * 0.1
      if (st.sigil) {
        st.sigil.setPosition(boss.x, boss.y - 60).setScale(2.15 * pulse).setAlpha(0.85)
      }
      if (st.selectLabel) {
        st.selectLabel
          .setPosition(boss.x, boss.y - 134 + Math.sin(nowSec * 10) * 6)
          .setVisible(true)
      }
      boss.eyeGlow.setTint(0xfde047).setScale(1.42).setAlpha(0.95)
      if (st.phaseTimer <= 0) {
        // Snap all clones back to full identical appearance right as shuffling starts!
        const eyeTint = boss.isRage ? 0x22d3ee : 0x38bdf8
        const eyeScale = boss.isRage ? 1.32 : 1.0
        boss.eyeGlow.setTint(eyeTint).setScale(eyeScale).setAlpha(0.6)
        for (const id of st.cloneIds) {
          const clone = host.enemies.find((o) => o.id === id && o.hp > 0)
          if (clone) {
            clone.sprite.clearTint().setAlpha(1)
            clone.eyeGlow.setTint(eyeTint).setScale(eyeScale).setAlpha(0.6)
          }
        }
        st.sigil?.setAlpha(0)
        st.selectLabel?.destroy()
        st.selectLabel = null
        st.phase = 'shuffle'
        host.setBossBanner(`🌀 ${st.round}/3 섞는 중!`, 1.2)
      }
      return
    }

    if (st.phase === 'shuffle') {
      const swap = st.swaps[st.swapIndex]
      if (!swap) {
        st.phase = 'pick'
        host.setBossBanner(`🪞 ${st.round}/3 가까이 가서 [F] 선택!`, 2.4)
        return
      }
      st.swapElapsed += dt
      const rawT = Math.min(1, st.swapElapsed / st.swapDuration)
      const ease = 0.5 - Math.cos(rawT * Math.PI) * 0.5
      const posA = st.slotPositions[swap.a]
      const posB = st.slotPositions[swap.b]
      const entA = this.findCloneEntity(st.slotOrder[swap.a], boss, host)
      const entB = this.findCloneEntity(st.slotOrder[swap.b], boss, host)
      const arc = Math.sin(rawT * Math.PI) * 42
      if (entA) {
        entA.x = posA.x + (posB.x - posA.x) * ease
        entA.y = posA.y + (posB.y - posA.y) * ease - arc
        entA.sprite.setPosition(entA.x, entA.y)
      }
      if (entB) {
        entB.x = posB.x + (posA.x - posB.x) * ease
        entB.y = posB.y + (posA.y - posB.y) * ease + arc
        entB.sprite.setPosition(entB.x, entB.y)
      }
      if (rawT >= 1) {
        const tmp = st.slotOrder[swap.a]
        st.slotOrder[swap.a] = st.slotOrder[swap.b]
        st.slotOrder[swap.b] = tmp
        st.swapIndex += 1
        st.swapElapsed = 0
        if (st.swapIndex >= st.swaps.length) {
          st.phase = 'pick'
          host.setBossBanner(`🪞 ${st.round}/3 가까이 가서 [F] 선택!`, 2.4)
        }
      }
      return
    }

    // Phase 'pick': highlight nearest candidate within 220px for crisp F-key selection (zero homing misfires!)
    st.timer -= dt
    let nearest: EnemyEntity | null = null
    let bestDist = 220
    for (const id of st.slotOrder) {
      const ent = this.findCloneEntity(id, boss, host)
      if (!ent) continue
      const d = Math.hypot(host.heroX - ent.x, host.heroY - ent.y)
      if (d < bestDist) {
        bestDist = d
        nearest = ent
      }
    }
    st.selectedId = nearest ? nearest.id : null
    if (nearest) {
      if (!st.selectGlow) {
        st.selectGlow = host.scene.add
          .image(nearest.x, nearest.y - 54, 'fx-glow')
          .setDepth(19)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0x22d3ee)
          .setScale(1.65)
          .setAlpha(0.5)
      }
      if (!st.selectLabel) {
        st.selectLabel = host.scene.add
          .text(nearest.x, nearest.y - 122, '[F] 선택', {
            fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
            fontSize: '18px',
            fontStyle: 'bold',
            color: '#67e8f9',
            stroke: '#081018',
            strokeThickness: 4,
          })
          .setOrigin(0.5)
          .setDepth(45)
      }
      const pulse = 0.92 + Math.sin(nowSec * 10) * 0.08
      st.selectGlow.setPosition(nearest.x, nearest.y - 54).setScale(1.65 * pulse).setAlpha(0.52)
      st.selectLabel.setPosition(nearest.x, nearest.y - 122).setVisible(true)
    } else {
      st.selectGlow?.setAlpha(0)
      st.selectLabel?.setVisible(false)
    }

    if (st.timer <= 0) {
      this.handleCloneRoundFail(boss, host, '시간 초과')
    }
  }

  private updatePrismBeam(dt: number, nowSec: number, host: ArenaHost): void {
    // Pause room corner beam while midboss kaleidoscope triangle beams are active
    if (this.midbossMirror.cloneIds.length > 0) return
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
          if (!p.spinRate) p.sprite.setRotation(Math.atan2(p.vy, p.vx))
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
    if (!p.spinRate) p.sprite.setRotation(Math.atan2(p.vy, p.vx))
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
    this.midbossAuraRing?.setVisible(false)
    this.midbossAuraGlow?.setVisible(false)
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
      // Skip generic doppelganger AI during boss-f4 cup-shuffle OR midboss-f4 kaleidoscope formation!
      if (this.cloneTest.active || this.midbossMirror.cloneIds.includes(e.id)) {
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

    // Mid-boss: 만화경 호법 — 삼각 거울진 (synchronized volleys, rotating prism lasers, position swap, resonance backlash!)
    if (e.kind === 'midboss-f4') {
      if (!this.midbossAuraGlow) {
        this.midbossAuraGlow = host.scene.add
          .image(e.x, e.y - 8, 'fx-glow')
          .setDepth(10)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xf43f5e)
          .setScale(1.3, 0.76)
          .setAlpha(0.28)
      }
      if (!this.midbossAuraRing) {
        this.midbossAuraRing = host.scene.add
          .image(e.x, e.y - 8, 'fx-ring-brush')
          .setDepth(11)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xf43f5e)
          .setScale(0.72, 0.44)
          .setAlpha(0.72)
      }

      e.phaseStage = e.phaseStage ?? 0
      if ((e.phaseStage === 0 && e.hp <= e.maxHp * 0.75) || (e.phaseStage === 1 && e.hp <= e.maxHp * 0.4)) {
        e.phaseStage += 1
        this.spawnMidbossMirrors(e, e.phaseStage, host)
      }

      // Prune dead clone references cleanly
      this.midbossMirror.cloneIds = this.midbossMirror.cloneIds.filter((id) =>
        host.enemies.some((o) => o.id === id && o.hp > 0)
      )
      const aliveClones = this.midbossMirror.cloneIds
        .map((id) => host.enemies.find((o) => o.id === id && o.hp > 0))
        .filter((o): o is EnemyEntity => Boolean(o))

      if (aliveClones.length > 0) {
        const mm = this.midbossMirror
        const formation = [e, ...aliveClones]
        const rotSpeed = (e.phaseStage ?? 0) >= 2 ? 0.56 : 0.4
        mm.angle += rotSpeed * dt
        mm.swapTimer -= dt

        // Update rotating cyan mirror halos behind each clone
        for (const cl of aliveClones) {
          let ring = mm.cloneRings.get(cl.id)
          if (!ring) {
            ring = host.scene.add
              .image(cl.x, cl.y - 8, 'fx-ring-brush')
              .setDepth(11)
              .setBlendMode(Phaser.BlendModes.ADD)
              .setTint(0x22d3ee)
              .setScale(0.62, 0.38)
              .setAlpha(0.68)
            mm.cloneRings.set(cl.id, ring)
          }
          const pulseA = 0.7 + Math.sin(host.nowMs * 0.009 + cl.id) * 0.14
          cl.sprite.setAlpha(pulseA)
          ring.setPosition(cl.x, cl.y - 8).setRotation(ring.rotation - dt * 2.1).setAlpha(0.62 + Math.sin(host.nowMs * 0.008) * 0.15)
        }

        // Dash-swap formation every 4.2s so players track the crimson seal!
        if (mm.swapAnim) {
          mm.swapAnim.t += dt
          const rawT = Math.min(1, mm.swapAnim.t / mm.swapAnim.dur)
          const ease = 0.5 - Math.cos(rawT * Math.PI) * 0.5
          for (const ent of formation) {
            const from = mm.swapAnim.from.get(ent.id)
            const to = mm.swapAnim.to.get(ent.id)
            if (from && to) {
              ent.x = from.x + (to.x - from.x) * ease
              ent.y = from.y + (to.y - from.y) * ease
              if (this.bossOverlayGfx) {
                this.bossOverlayGfx.lineStyle(3, ent.id === e.id ? 0xf43f5e : 0x22d3ee, (1 - rawT) * 0.65)
                this.bossOverlayGfx.lineBetween(from.x, from.y - 36, ent.x, ent.y - 36)
                this.bossOverlayDrawn = true
              }
            }
          }
          if (rawT >= 1) mm.swapAnim = null
        } else {
          // Orbit gently around arena center in symmetric formation
          const count = formation.length
          for (let i = 0; i < count; i++) {
            const ang = mm.angle + (Math.PI * 2 * i) / count
            const tx = FLOOR4_CENTER.x + Math.cos(ang) * mm.radius
            const ty = FLOOR4_CENTER.y + Math.sin(ang) * (mm.radius * 0.72)
            formation[i].x += (tx - formation[i].x) * Math.min(1, dt * 4.2)
            formation[i].y += (ty - formation[i].y) * Math.min(1, dt * 4.2)
          }

          if (mm.swapTimer <= 0) {
            mm.swapTimer = (e.phaseStage ?? 0) >= 2 ? 3.5 : 4.2
            mm.angle += (Math.PI * 2) / Math.max(2, formation.length)
            const from = new Map<number, { x: number; y: number }>()
            const to = new Map<number, { x: number; y: number }>()
            const shuffled = [...formation]
            // Guarantee real boss visibly shifts slot
            const first = shuffled.shift()!
            shuffled.push(first)
            const count = shuffled.length
            for (let i = 0; i < count; i++) {
              const ent = shuffled[i]
              const ang = mm.angle + (Math.PI * 2 * i) / count
              from.set(ent.id, { x: ent.x, y: ent.y })
              to.set(ent.id, {
                x: FLOOR4_CENTER.x + Math.cos(ang) * mm.radius,
                y: FLOOR4_CENTER.y + Math.sin(ang) * (mm.radius * 0.72),
              })
            }
            mm.swapAnim = { t: 0, dur: 0.42, from, to }
            host.spawnRing(e.x, e.y - 36, 0xf43f5e, 95)
            playSound('moktak')
          }
        }

        // Rotating Kaleidoscope Prism Lasers linking real boss <-> each alive mirror clone!
        mm.beam.hitCd = Math.max(0, mm.beam.hitCd - dt)
        mm.beam.timer -= dt
        if (mm.beam.phase === 'idle') {
          if (this.bossOverlayGfx) {
            this.bossOverlayGfx.lineStyle(1.5, 0x22d3ee, 0.2)
            for (const cl of aliveClones) {
              this.bossOverlayGfx.lineBetween(e.x, e.y - 42, cl.x, cl.y - 42)
            }
            this.bossOverlayDrawn = true
          }
          if (mm.beam.timer <= 0) {
            mm.beam.phase = 'telegraph'
            mm.beam.timer = 1.05
            for (const cl of aliveClones) host.spawnRing(cl.x, cl.y - 42, 0x22d3ee, 54)
            host.spawnRing(e.x, e.y - 42, 0xf43f5e, 64)
          }
        } else if (mm.beam.phase === 'telegraph') {
          const pulse = 0.35 + Math.sin(host.nowMs * 0.025) * 0.28
          if (this.bossOverlayGfx) {
            this.bossOverlayGfx.lineStyle(3.5, 0x67e8f9, pulse)
            for (const cl of aliveClones) {
              this.bossOverlayGfx.lineBetween(e.x, e.y - 42, cl.x, cl.y - 42)
            }
            this.bossOverlayDrawn = true
          }
          if (mm.beam.timer <= 0) {
            mm.beam.phase = 'active'
            mm.beam.timer = 1.15
            host.shakeCamera(85, 0.004)
            playSound('throw')
          }
        } else {
          if (this.bossOverlayGfx) {
            for (const cl of aliveClones) {
              this.bossOverlayGfx.lineStyle(14, 0x22d3ee, 0.24)
              this.bossOverlayGfx.lineBetween(e.x, e.y - 42, cl.x, cl.y - 42)
              this.bossOverlayGfx.lineStyle(4, 0xe0f2fe, 0.94)
              this.bossOverlayGfx.lineBetween(e.x, e.y - 42, cl.x, cl.y - 42)
            }
            this.bossOverlayDrawn = true
          }
          if (host.dashTimer <= 0 && mm.beam.hitCd <= 0) {
            for (const cl of aliveClones) {
              const vx = cl.x - e.x
              const vy = cl.y - e.y
              const lenSq = vx * vx + vy * vy || 1
              const t = Math.max(0, Math.min(1, ((host.heroX - e.x) * vx + (host.heroY - 18 - (e.y - 42)) * vy) / lenSq))
              const d = Math.hypot(host.heroX - (e.x + t * vx), host.heroY - 18 - (e.y - 42 + t * vy))
              if (d <= 20) {
                mm.beam.hitCd = 0.65
                host.damageHero(14)
                break
              }
            }
          }
          if (mm.beam.timer <= 0) {
            mm.beam.phase = 'idle'
            mm.beam.timer = (e.phaseStage ?? 0) >= 2 ? 1.85 : 2.35
          }
        }
      } else {
        // Solo chase when no clones remain
        e.x += (dx / dist) * e.speed * 0.78 * moveMult * dt + e.vx * dt
        e.y += (dy / dist) * e.speed * 0.78 * moveMult * dt + e.vy * dt
      }

      const auraPulse = 0.62 + Math.sin(host.nowMs * 0.008) * 0.14
      this.midbossAuraGlow
        .setVisible(true)
        .setPosition(e.x, e.y - 8)
        .setAlpha(0.24 + Math.sin(host.nowMs * 0.008) * 0.06)
      this.midbossAuraRing
        .setVisible(true)
        .setPosition(e.x, e.y - 8)
        .setAlpha(auraPulse)
        .setRotation(this.midbossAuraRing.rotation + dt * 1.6)

      e.attackTimer -= dt
      if (e.attackTimer <= 0) {
        const shooters = [e, ...aliveClones]
        const cdScale = aliveClones.length > 0 ? 1.0 : 0.92
        e.patternStep = (e.patternStep + 1) % 3
        if (e.patternStep === 0) {
          // Synchronized Kaleidoscope Chakram Fan from EVERY alive mirror!
          e.attackTimer = ((e.phaseStage ?? 0) >= 2 ? 1.55 : 1.85) * cdScale
          for (const sh of shooters) {
            const angToHero = Math.atan2(host.heroY - sh.y, host.heroX - sh.x)
            const half = aliveClones.length > 0 ? 1 : 2
            for (let k = -half; k <= half; k++) {
              const a = angToHero + k * 0.24
              if (host.spawnSpecialEnemyProj) {
                host.spawnSpecialEnemyProj(sh.x, sh.y - 44, Math.cos(a) * 335, Math.sin(a) * 335, {
                  texture: 'proj-mirror-chakram-f4',
                  dmg: 14,
                  scale: 0.25,
                  radius: 15,
                  life: 3.8,
                  spinRate: 11,
                })
              } else {
                host.spawnEnemyOrb(sh.x, sh.y - 44, Math.cos(a) * 335, Math.sin(a) * 335, 14, 0.82, 1)
              }
            }
            host.spawnRing(sh.x, sh.y - 44, sh.id === e.id ? 0xf43f5e : 0x22d3ee, 64)
          }
          playSound('throw')
        } else if (e.patternStep === 1) {
          // Synchronized Reflecting Star Burst!
          e.attackTimer = ((e.phaseStage ?? 0) >= 2 ? 1.65 : 1.95) * cdScale
          const n = aliveClones.length > 0 ? 5 : 8
          for (const sh of shooters) {
            const baseA = Math.atan2(host.heroY - sh.y, host.heroX - sh.x)
            for (let k = 0; k < n; k++) {
              const a = baseA + (Math.PI * 2 * k) / n
              host.spawnEnemyOrb(sh.x, sh.y - 44, Math.cos(a) * 305, Math.sin(a) * 305, 14, 0.8, 1)
            }
          }
          playSound('throw')
        } else {
          e.attackTimer = 1.9 * cdScale
          castBossF4ReflectVolley(e, dx, dy, host, () => e.hp <= 0)
        }
      }
      return
    }

    // Boss: 천면거울 (A안: 진짜 분신 간파 + 저스트 F 카운터)
    const fLen = Math.hypot(dx, dy) || 1
    e.facingX = dx / fLen
    e.facingY = dy / fLen

    // Only draw crack / rage indicators when NOT hiding among clones (so the real boss isn't spoiled!)
    if (this.bossOverlayGfx && !this.cloneTest.active) {
      const stage = e.phaseStage ?? 0
      if (stage === 1) {
        this.bossOverlayGfx.lineStyle(3, 0xe0f2fe, 0.72)
        this.bossOverlayGfx.lineBetween(e.x - 18, e.y - 98, e.x + 12, e.y - 72)
        this.bossOverlayGfx.lineBetween(e.x + 12, e.y - 72, e.x - 6, e.y - 52)
        this.bossOverlayDrawn = true
      }
      if (stage >= 2) {
        const pulse = 0.22 + Math.sin(host.nowMs * 0.012) * 0.08
        this.bossOverlayGfx.lineStyle(3, 0x22d3ee, pulse)
        this.bossOverlayGfx.strokeCircle(e.x, e.y - 54, 76 + Math.sin(host.nowMs * 0.014) * 4)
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
      host.setBossBanner('거울 파편이 갈라진다…', 1.8)
    } else if (!this.cloneTestTriggered && e.hp <= e.maxHp * 0.5 && !host.bossWipe && !host.raidMechanicActive) {
      this.startCloneTest(e, host)
      return
    } else if (stage === 1 && e.hp <= e.maxHp * 0.33) {
      e.phaseStage = 2
      if (!e.isRage) {
        e.isRage = true
        e.sprite.setTexture('boss-f4-rage')
        e.eyeGlow.setTint(0x22d3ee).setScale(1.32).setAlpha(0.95)
        host.triggerHitstop(0.05)
        host.shakeCamera(180, 0.009)
        host.spawnRing(e.x, e.y - 54, 0xf43f5e, 190)
        host.setBossBanner('💎 천면거울 [광폭]!', 2.0)
      }
    }

    if (!host.raidMechanicActive && !host.bossWipe) {
      this.counterCooldown -= dt
      if (this.counterCooldown <= 0) {
        this.counterCooldown = e.isRage ? 4.8 : 5.8
        host.startJustSpaceCounter({
          title: '거울 역상 — 노란 구간에 F!',
          boss: e,
          durationSec: 1.05,
          windowSec: 0.44,
          onSuccess: () => {
            host.clearEnemyProjectiles()
            e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.06))
            e.groggyTimer = 2.1
            host.setBossBanner('⚡ 카운터! 2.8초 그로기!', 2.0)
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
        e.attackTimer = 1.75 * cdMult
        this.volleyTimers.push(...castBossF4ReflectVolley(e, dx, dy, host, () => this.cloneTest.active))
      } else if (e.patternStep === 1) {
        e.attackTimer = 1.85 * cdMult
        castBossF4IllusionOrbs(e, (x, y, fake, h) => this.spawnFloorOrb(x, y, fake, h), host)
      } else if (e.patternStep === 2) {
        e.attackTimer = 1.9 * cdMult
        if (!host.bossWipe && !host.raidMechanicActive) {
          castBossF4SummonDoppelganger(e, 1, host)
        } else {
          this.volleyTimers.push(...castBossF4ReflectVolley(e, dx, dy, host, () => this.cloneTest.active))
        }
      } else {
        e.attackTimer = 1.85 * cdMult
        if (host.bossWipe || host.raidMechanicActive) {
          this.volleyTimers.push(...castBossF4ReflectVolley(e, dx, dy, host, () => this.cloneTest.active))
        } else if (e.isRage) {
          host.startBossMapWipe(e, 'f4_mirror_flash', () => {
            host.spawnRing(e.x, e.y - 54, 0x22d3ee, 320)
          })
        } else {
          this.volleyTimers.push(...castBossF4ReflectVolley(e, dx, dy, host, () => this.cloneTest.active))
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
    // During 3-round cup-shuffle, ignore weapon/homing hits so players choose cleanly with [F]
    if (this.cloneTest.active) {
      return { blocked: true, dmg: 0 }
    }
    return { blocked: false, dmg }
  }

  onCounterKey(host: ArenaHost): boolean {
    const st = this.cloneTest
    if (!st.active || st.phase !== 'pick') return false
    const boss = host.enemies.find((o) => o.kind === 'boss-f4' && o.hp > 0)
    if (!boss) return false
    if (st.selectedId == null) {
      host.spawnFloatingText(host.heroX, host.heroY - 72, '가까이 가서 [F]!', '#67e8f9', 620)
      return true
    }
    if (st.selectedId === boss.id) {
      if (st.round < 3) {
        const solved = st.round
        this.destroyClonesOnly(host)
        st.phase = 'between'
        st.phaseTimer = 0.65
        st.nextRound = (solved + 1) as 1 | 2 | 3
        host.spawnRing(boss.x, boss.y - 54, 0x4ade80, 140)
        host.spawnFloatingText(boss.x, boss.y - 96, `${solved}/3 정답!`, '#4ade80', 760)
        host.setBossBanner(solved === 1 ? '✅ 1/3 정답! 다음 라운드!' : '✅ 2/3 정답! 마지막 라운드!', 1.8)
        playSound('clear')
        return true
      }
      this.clearCloneTest(host)
      host.clearEnemyProjectiles()
      boss.groggyTimer = 3.5
      boss.attackTimer = 3.4
      boss.hp = Math.max(1, boss.hp - Math.round(boss.maxHp * 0.15))
      if (!boss.isRage) {
        boss.isRage = true
        boss.phaseStage = 2
        boss.sprite.setTexture('boss-f4-rage')
        boss.eyeGlow.setTint(0x22d3ee).setScale(1.32).setAlpha(0.95)
      }
      host.triggerHitstop(0.06)
      host.shakeCamera(180, 0.01)
      host.spawnRing(boss.x, boss.y - 54, 0x22d3ee, 240)
      host.spawnHealOrb?.(boss.x, boss.y + 42, 18, 18)
      host.setBossBanner('⚡ 3연속 간파! 3.5초 그로기!', 2.2)
      playSound('clear')
      playSound('gong')
      return true
    }
    this.handleCloneRoundFail(boss, host, '가짜 선택')
    return true
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    if (e.kind === 'doppelganger' && this.cloneTest.active) {
      this.cloneTest.cloneIds = this.cloneTest.cloneIds.filter((id) => id !== e.id)
      return
    }
    if (e.kind === 'doppelganger' && this.midbossMirror.cloneIds.includes(e.id)) {
      this.midbossMirror.cloneIds = this.midbossMirror.cloneIds.filter((id) => id !== e.id)
      const ring = this.midbossMirror.cloneRings.get(e.id)
      ring?.destroy()
      this.midbossMirror.cloneRings.delete(e.id)
      // Shatter burst + Mirror Resonance backlash to real midboss-f4!
      host.spawnRing(e.x, e.y - 40, 0x22d3ee, 145)
      for (let k = 0; k < 8; k++) {
        const a = (Math.PI * 2 * k) / 8
        host.spawnEnemyOrb(e.x, e.y - 40, Math.cos(a) * 255, Math.sin(a) * 255, 12, 0.72, 0)
      }
      const midboss = host.enemies.find((o) => o.kind === 'midboss-f4' && o.hp > 0)
      if (midboss) {
        const backlash = Math.round(midboss.maxHp * 0.06)
        midboss.hp = Math.max(1, midboss.hp - backlash)
        host.spawnRing(midboss.x, midboss.y - 44, 0xfde047, 130)
        host.spawnFloatingText(midboss.x, midboss.y - 98, `거울 공명 -${backlash}!`, '#fde047', 950)
        host.shakeCamera(110, 0.006)
      }
      playSound('clear')
      return
    }
    if (e.kind === 'midboss-f4') {
      this.clearMidbossMirrors(host, true)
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

  suppressContactDamage(e: EnemyEntity): boolean {
    return this.cloneTest.active && (e.kind === 'boss-f4' || e.kind === 'doppelganger')
  }

  getBossMeta(boss: EnemyEntity): BossHudMeta | null {
    if (boss.kind === 'midboss-f4') {
      const alive = this.midbossMirror.cloneIds.length
      return {
        name: "쌍둥이 상 '만화경 호법' [중간보스]",
        invulnerable: false,
        status:
          alive > 0
            ? `만화경 거울진 (${alive}기) · 분신 파쇄 시 거울 공명 피해!`
            : '진홍 인장 오라가 진짜 · 레이저 교차 주의!',
      }
    }
    if (boss.kind !== 'boss-f4') return null
    const name = boss.isRage ? "투영판관 '천면거울' [파쇄]" : "투영판관 '천면거울'"
    if (this.cloneTest.active) {
      const lifeLeft = this.cloneTest.misses === 0 ? '기회 2회' : '⚠️ 다음 실패=패배'
      return {
        name,
        invulnerable: this.cloneTest.phase !== 'pick',
        status:
          this.cloneTest.phase === 'pull'
            ? `🪞 야바위 준비 (${lifeLeft})`
            : this.cloneTest.phase === 'reveal'
              ? `🪞 ${this.cloneTest.round}/3 진짜 확인 (${lifeLeft})`
              : this.cloneTest.phase === 'shuffle'
                ? `🌀 ${this.cloneTest.round}/3 섞는 중 (${lifeLeft})`
                : this.cloneTest.phase === 'between'
                  ? `🪞 다음 라운드 준비 (${lifeLeft})`
                  : `🪞 ${this.cloneTest.round}/3 후보 근처에서 [F] (${Math.max(0, this.cloneTest.timer).toFixed(1)}s · ${lifeLeft})`,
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
    this.cancelPendingVolleys()
    this.cloneTest.sigil?.destroy()
    this.cloneTest.selectGlow?.destroy()
    this.cloneTest.selectLabel?.destroy()
    this.cloneTestTriggered = false
    this.cloneTest = {
      active: false,
      round: 1,
      misses: 0,
      phase: 'pull',
      phaseTimer: 0,
      timer: 0,
      nextRound: null,
      cloneIds: [],
      slotOrder: [],
      slotPositions: [],
      swaps: [],
      swapIndex: 0,
      swapElapsed: 0,
      swapDuration: 0.62,
      sigil: null,
      selectGlow: null,
      selectLabel: null,
      selectedId: null,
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
    this.midbossAuraRing?.destroy()
    this.midbossAuraRing = undefined
    this.midbossAuraGlow?.destroy()
    this.midbossAuraGlow = undefined
    for (const ring of this.midbossMirror.cloneRings.values()) ring.destroy()
    this.midbossMirror.cloneRings.clear()
    this.midbossMirror.cloneIds = []
    this.midbossMirror.swapAnim = null
    this.midbossMirror.swapTimer = 4.2
    this.midbossMirror.beam = { phase: 'idle', timer: 2.0, hitCd: 0 }
  }

  private spawnMidbossMirrors(e: EnemyEntity, phase: number, host: ArenaHost): void {
    this.clearMidbossMirrors(host, false)
    const mm = this.midbossMirror
    mm.angle = -Math.PI / 2
    mm.swapTimer = phase >= 2 ? 3.5 : 4.2
    mm.swapAnim = null
    mm.beam = { phase: 'idle', timer: 1.5, hitCd: 0 }

    const slots: { x: number; y: number }[] = []
    for (let i = 0; i < 3; i++) {
      const ang = mm.angle + (Math.PI * 2 * i) / 3
      slots.push({
        x: FLOOR4_CENTER.x + Math.cos(ang) * mm.radius,
        y: FLOOR4_CENTER.y + Math.sin(ang) * (mm.radius * 0.72),
      })
    }
    const realIdx = Math.floor(Math.random() * 3)
    e.x = slots[realIdx].x
    e.y = slots[realIdx].y
    host.spawnRing(e.x, e.y - 40, 0xf43f5e, 130)

    const cloneHp = phase >= 2 ? 1350 : 1150
    for (let i = 0; i < 3; i++) {
      if (i === realIdx) continue
      const pos = slots[i]
      const beforeIds = new Set(host.enemies.map((o) => o.id))
      host.spawnEnemy('doppelganger', pos.x, pos.y, false)
      const clone = host.enemies.find((o) => !beforeIds.has(o.id) && o.kind === 'doppelganger')
      if (clone) {
        clone.sprite
          .setTexture('midboss-f4')
          .setOrigin(0.5, 0.94)
          .setScale(0.45)
          .setTint(0x67e8f9)
          .setAlpha(0.76)
        clone.hp = cloneHp
        clone.maxHp = cloneHp
        clone.radius = 44
        clone.attackTimer = 99
        mm.cloneIds.push(clone.id)
      }
      host.spawnRing(pos.x, pos.y - 40, 0x22d3ee, 115)
    }
    host.setBossBanner('🪞 만화경 삼각 거울진! 동기화 탄막 · 레이저 주의!', 2.5)
    playSound('gong')
  }

  private clearMidbossMirrors(host: ArenaHost, burst: boolean): void {
    const mm = this.midbossMirror
    for (const id of mm.cloneIds) {
      const idx = host.enemies.findIndex((o) => o.id === id)
      if (idx !== -1) {
        const clone = host.enemies[idx]
        if (burst) host.spawnRing(clone.x, clone.y - 40, 0x22d3ee, 120)
        clone.sprite.destroy()
        clone.shadow.destroy()
        clone.eyeGlow.destroy()
        host.enemies.splice(idx, 1)
      }
    }
    for (const ring of mm.cloneRings.values()) ring.destroy()
    mm.cloneRings.clear()
    mm.cloneIds = []
    mm.swapAnim = null
    mm.beam = { phase: 'idle', timer: 2.0, hitCd: 0 }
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
