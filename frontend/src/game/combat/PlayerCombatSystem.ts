import Phaser from 'phaser'
import type { Act2LoadoutTracker } from '../Act2LoadoutTracker'
import type { EnemyEntity, HazardZone, ProjEntity, TurretEntity } from '../arenaTypes'
import { ARENA, WORLD_W } from '../floor1Layout'
import { playSound } from '../sound'
import { AXIS_META, type AxisBreakdown, type DuoSynergyId, type SoulAxis } from '../types'
import type { PlayerProjOptions } from './ProjectileSystem'

export interface PlayerCombatLoadout {
  firePrimary(aimX: number, aimY: number): void
  castMainSkill(aimX: number, aimY: number): void
  castUltimate(aimX: number, aimY: number): void
  /** Active F-key parry hook reserved for Act 2 (returns true if consumed). */
  castActiveParry?(aimX: number, aimY: number): boolean
}

export interface PlayerCombatHost {
  readonly scene: Phaser.Scene
  readonly heroX: number
  readonly heroY: number
  readonly mainAxis: SoulAxis
  readonly subAxis: SoulAxis
  readonly isSolo: boolean
  readonly dmgMult: number
  readonly hasLightHoming: boolean
  readonly shotCount: number
  readonly turrets: TurretEntity[]
  readonly zones: HazardZone[]
  readonly enemies: EnemyEntity[]
  readonly projectiles: ProjEntity[]
  readonly feUltTimers: Phaser.Time.TimerEvent[]
  readonly sysOrbitSprites: Phaser.GameObjects.Image[]
  readonly isRunBlocked: boolean
  getAxisLevels(): AxisBreakdown
  hasDuo(id: DuoSynergyId): boolean
  spawnPlayerProj(x: number, y: number, vx: number, vy: number, opts: PlayerProjOptions): ProjEntity
  removeProjAt(idx: number): void
  findNearestEnemy(x: number, y: number, maxDist: number): EnemyEntity | null
  damageEnemy(e: EnemyEntity, rawDmg: number, knockX: number, knockY: number): void
  spawnRing(x: number, y: number, tint: number, radius: number): void
  spawnLightFlash(x: number, y: number, tint: number, scale: number, durationMs: number): void
  shakeCamera(duration: number, intensity: number): void
  grantIFrame(minSec: number): void
  addShield(amount: number, cap: number): void
  setSysOrbit(timerSec: number, sprites: Phaser.GameObjects.Image[]): void
  activateSysUlt(durationSec: number): void
  triggerCommitBubble(): void
  completeTutorialStep(step: 'moved' | 'fired' | 'skilled' | 'dashed'): void
}

export class Act1CombatLoadout implements PlayerCombatLoadout {
  private readonly host: PlayerCombatHost

  constructor(host: PlayerCombatHost) {
    this.host = host
  }

  firePrimary(aimX: number, aimY: number): void {
    const h = this.host
    h.completeTutorialStep('fired')
    playSound('throw')
    const isSolo = h.isSolo
    const effSub = isSolo ? 'frontend' : h.subAxis
    const levels = h.getAxisLevels()
    const mainLv = isSolo ? 1 : levels[h.mainAxis]
    const hasFeBoost = !isSolo && (effSub === 'frontend' || (h.mainAxis !== 'frontend' && levels.frontend >= 1))
    const hasBePierce = !isSolo && (effSub === 'backend' || (h.mainAxis !== 'backend' && levels.backend >= 1))
    const hasDataHoming = !isSolo && h.hasLightHoming
    const pullRadius = h.hasDuo('fe_data') ? 105 : 0
    const baseAng = Math.atan2(aimY, aimX)
    const ox = h.heroX + aimX * 20
    const oy = h.heroY - 34 + aimY * 12

    if (isSolo) {
      h.spawnPlayerProj(ox, oy, aimX * 640, aimY * 640, {
        dmg: Math.round(24 * h.dmgMult),
        pierceLeft: 0,
        homing: false,
        heavy: false,
        subAxis: 'frontend',
        scale: 0.38,
        isPrimary: true,
      })
      return
    }

    if (h.mainAxis === 'frontend') {
      if (mainLv >= 3) {
        const dmg = Math.round(24 * 0.65 * h.dmgMult)
        for (const offset of [-0.14, 0, 0.14]) {
          const ang = baseAng + offset
          h.spawnPlayerProj(ox, oy, Math.cos(ang) * 860, Math.sin(ang) * 860, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: hasDataHoming,
            heavy: false,
            subAxis: effSub,
            scale: 0.4,
            tint: 0x38bdf8,
            pullRadius,
            isPrimary: true,
          })
        }
      } else if (mainLv >= 2) {
        const px = -aimY * 10
        const py = aimX * 10
        const dmg = Math.round(24 * 0.72 * h.dmgMult)
        for (const side of [-1, 1]) {
          h.spawnPlayerProj(ox + px * side, oy + py * side, aimX * 820, aimY * 820, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: hasDataHoming,
            heavy: false,
            subAxis: effSub,
            scale: 0.38,
            tint: 0x38bdf8,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        h.spawnPlayerProj(ox, oy, aimX * 760, aimY * 760, {
          dmg: Math.round(24 * h.dmgMult),
          pierceLeft: hasBePierce ? 1 : 0,
          homing: hasDataHoming,
          heavy: false,
          subAxis: effSub,
          scale: 0.38,
          tint: 0x7dd3fc,
          pullRadius,
          isPrimary: true,
        })
      }
    } else if (h.mainAxis === 'backend') {
      const spd = hasFeBoost ? 820 : 660
      if (mainLv >= 2) {
        h.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round(24 * 1.25 * h.dmgMult),
          pierceLeft: Math.max(2, hasBePierce ? 2 : 0),
          homing: hasDataHoming,
          heavy: true,
          subAxis: effSub,
          scale: 0.52,
          tint: 0xf59e0b,
          pullRadius,
          isPrimary: true,
        })
        if (mainLv >= 3 && h.shotCount % 3 === 0) {
          const mAng = baseAng + (h.shotCount % 2 === 0 ? 0.25 : -0.25)
          h.spawnPlayerProj(h.heroX - aimY * 14, h.heroY - 38 + aimX * 14, Math.cos(mAng) * 580, Math.sin(mAng) * 580, {
            dmg: Math.round(24 * 1.45 * h.dmgMult),
            pierceLeft: 2,
            homing: true,
            strongHoming: true,
            heavy: true,
            subAxis: 'backend',
            scale: 0.54,
            tint: 0xffd166,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        const isBe3rd = effSub === 'backend' && h.shotCount % 3 === 0
        h.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round((isBe3rd ? 36 : 24) * h.dmgMult),
          pierceLeft: hasBePierce ? (isBe3rd ? 2 : 1) : 0,
          homing: hasDataHoming,
          heavy: isBe3rd,
          subAxis: effSub,
          scale: isBe3rd ? 0.5 : 0.4,
          tint: 0xf59e0b,
          pullRadius,
          isPrimary: true,
        })
      }
    } else if (h.mainAxis === 'data') {
      const spd = hasFeBoost ? 780 : 620
      if (mainLv >= 2) {
        const dmg = Math.round(24 * 0.72 * h.dmgMult)
        for (const offset of [-0.14, 0.14]) {
          const ang = baseAng + offset
          h.spawnPlayerProj(ox, oy, Math.cos(ang) * spd, Math.sin(ang) * spd, {
            dmg,
            pierceLeft: hasBePierce ? 1 : 0,
            homing: hasDataHoming,
            heavy: false,
            subAxis: 'data',
            scale: 0.41,
            radius: 14,
            tint: 0x4ade80,
            pullRadius,
            isPrimary: true,
          })
        }
      } else {
        h.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
          dmg: Math.round(24 * h.dmgMult),
          pierceLeft: hasBePierce ? 1 : 0,
          homing: hasDataHoming,
          heavy: false,
          subAxis: 'data',
          scale: 0.44,
          radius: 15,
          tint: 0x4ade80,
          pullRadius,
          isPrimary: true,
        })
      }
    } else {
      const spd = hasFeBoost ? 780 : 620
      const isLv3 = mainLv >= 3
      h.spawnPlayerProj(ox, oy, aimX * spd, aimY * spd, {
        dmg: Math.round((isLv3 ? 32 : 26) * h.dmgMult),
        pierceLeft: isLv3 ? Math.max(1, hasBePierce ? 2 : 1) : hasBePierce ? 1 : 0,
        homing: hasDataHoming,
        heavy: true,
        subAxis: 'system',
        scale: isLv3 ? 0.64 : mainLv >= 2 ? 0.54 : 0.48,
        tint: 0xf87171,
        clearsEnemyOrbs: isLv3,
        pullRadius,
        isPrimary: true,
      })
      // System Main Lv.2+: every 2nd shot launches a travelling forward crimson shockwave slash
      if (mainLv >= 2 && h.shotCount % 2 === 0) {
        h.spawnPlayerProj(ox + aimX * 18, oy + aimY * 18, aimX * 740, aimY * 740, {
          dmg: Math.round(34 * h.dmgMult),
          pierceLeft: 4,
          homing: false,
          heavy: true,
          subAxis: 'system',
          scale: 0.72,
          tint: 0xff5a5f,
          clearsEnemyOrbs: true,
          life: 0.36,
          radius: 34,
          isFirewallWave: true,
        })
        const arcGfx = h.scene.add.graphics().setDepth(34)
        arcGfx.lineStyle(9, 0xf87171, 0.9)
        arcGfx.beginPath()
        arcGfx.arc(0, 0, 56, baseAng - 0.85, baseAng + 0.85)
        arcGfx.strokePath()
        arcGfx.setPosition(h.heroX + aimX * 22, h.heroY - 28 + aimY * 22)
        h.scene.tweens.add({
          targets: arcGfx,
          x: arcGfx.x + aimX * 165,
          y: arcGfx.y + aimY * 165,
          scaleX: 1.5,
          scaleY: 1.5,
          alpha: 0,
          duration: 240,
          onComplete: () => arcGfx.destroy(),
        })
      }
    }
  }

  castMainSkill(aimX: number, aimY: number): void {
    const h = this.host
    h.completeTutorialStep('skilled')
    playSound('soul')
    h.triggerCommitBubble()
    h.shakeCamera(90, 0.004)
    const color = AXIS_META[h.mainAxis].tint
    const levels = h.getAxisLevels()
    const mainLv = levels[h.mainAxis]
    h.spawnLightFlash(h.heroX, h.heroY - 28, color, 1.9, 170)

    if (h.mainAxis === 'frontend') {
      const baseAng = Math.atan2(aimY, aimX)
      if (mainLv >= 3) {
        const fireWave = (scale: number, dmg: number) => {
          h.shakeCamera(55, 0.003)
          h.spawnLightFlash(h.heroX, h.heroY - 28, 0x38bdf8, 1.5, 110)
          for (let i = 0; i < 6; i++) {
            const ang = baseAng + (i - 2.5) * 0.14
            h.spawnPlayerProj(h.heroX + Math.cos(ang) * 18, h.heroY - 32, Math.cos(ang) * 860, Math.sin(ang) * 860, {
              dmg: Math.round(dmg * h.dmgMult),
              pierceLeft: 0,
              homing: false,
              heavy: false,
              subAxis: 'frontend',
              scale,
              tint: 0x38bdf8,
              bounceLeft: 2,
              isMainVolley: true,
            })
          }
        }
        fireWave(0.44, 28)
        for (const delay of [260, 520]) {
          const tm = h.scene.time.delayedCall(delay, () => {
            if (!h.isRunBlocked) fireWave(delay === 260 ? 0.39 : 0.36, 24)
          })
          h.feUltTimers.push(tm)
        }
      } else {
        const fireVolley = (scale: number, dmg: number) => {
          for (let i = -2; i <= 2; i++) {
            const ang = baseAng + i * 0.19
            h.spawnPlayerProj(h.heroX + Math.cos(ang) * 18, h.heroY - 32, Math.cos(ang) * 820, Math.sin(ang) * 820, {
              dmg: Math.round(dmg * h.dmgMult),
              pierceLeft: 0,
              homing: false,
              heavy: false,
              subAxis: 'frontend',
              scale,
              tint: 0x38bdf8,
              bounceLeft: mainLv >= 2 ? 2 : 0,
              isMainVolley: true,
            })
          }
        }
        fireVolley(0.42, 28)
        h.scene.time.delayedCall(280, () => {
          if (!h.isRunBlocked) fireVolley(0.35, 22)
        })
      }
    } else if (h.mainAxis === 'backend') {
      const maxRegular = mainLv >= 3 ? 3 : mainLv >= 2 ? 2 : 1
      while (h.turrets.filter((t) => !t.isMini).length >= maxRegular) {
        const oldIdx = h.turrets.findIndex((t) => !t.isMini)
        if (oldIdx === -1) break
        const old = h.turrets.splice(oldIdx, 1)[0]
        old.sprite.destroy()
        old.shadow.destroy()
        old.glow.destroy()
        old.ring?.destroy()
      }
      const tx = Phaser.Math.Clamp(h.heroX + aimX * 78, ARENA.minX + 35, ARENA.maxX - 35)
      const ty = Phaser.Math.Clamp(h.heroY + aimY * 54, ARENA.minY + 35, ARENA.maxY - 25)
      const shadow = h.scene.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.82, 0.48).setAlpha(0.55)
      const glow = h.scene.add
        .image(tx, ty - 34, 'fx-glow')
        .setDepth(19)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(color)
        .setScale(0.75)
        .setAlpha(0.35)
      const sprite = h.scene.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.31).setDepth(20 + ty * 0.01)
      const life = mainLv >= 3 ? 13.0 : mainLv >= 2 ? 12.0 : 8.5
      h.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life, fireCd: 0.25, shotCount: 0 })
      h.spawnRing(tx, ty - 22, color, 82)
    } else if (h.mainAxis === 'data') {
      const gx = Phaser.Math.Clamp(h.heroX + aimX * 210, ARENA.minX + 70, ARENA.maxX - 70)
      const gy = Phaser.Math.Clamp(h.heroY - 20 + aimY * 155, ARENA.minY + 70, ARENA.maxY - 70)
      const w = mainLv >= 3 ? 345 : mainLv >= 2 ? 310 : 230
      const hSize = mainLv >= 3 ? 240 : mainLv >= 2 ? 215 : 158
      const life = mainLv >= 3 ? 4.5 : mainLv >= 2 ? 4.2 : 3.5
      const g = h.scene.add.graphics().setDepth(9)
      const decal = h.scene.add
        .image(gx, gy, 'tex-decal-leak')
        .setDepth(8)
        .setDisplaySize(w * 1.1, hSize * 1.12)
        .setTint(0x166534)
        .setAlpha(0.78)
      const vortex = h.scene.add
        .image(gx, gy, 'fx-vortex-soft')
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(w * 1.05, hSize * 1.05)
        .setTint(0x4ade80)
        .setAlpha(0.62)
      h.zones.push({
        g,
        decal,
        vortex,
        x: gx,
        y: gy,
        w,
        h: hSize,
        kind: 'sinkhole',
        life,
        maxLife: life,
        tickTimer: 0,
        explodeDmg: mainLv >= 3 ? 95 : undefined,
        explodeRadius: mainLv >= 3 ? 220 : undefined,
      })
      h.spawnRing(gx, gy, color, w * 0.55)
    } else {
      // System Main: 방화벽 파쇄파 — active directional piercing siege wave(s) + close-range defense burst
      const baseAng = Math.atan2(aimY, aimX)
      const clearRadius = mainLv >= 3 ? 190 : mainLv >= 2 ? 165 : 150
      h.shakeCamera(95, 0.005)
      h.spawnRing(h.heroX, h.heroY - 28, color, clearRadius * 0.95)
      h.spawnLightFlash(h.heroX + aimX * 26, h.heroY - 28 + aimY * 26, color, 1.9, 170)

      const slash = h.scene.add.graphics().setDepth(34)
      slash.lineStyle(mainLv >= 3 ? 18 : 14, color, 0.94)
      slash.beginPath()
      slash.arc(0, 0, mainLv >= 3 ? 82 : 68, baseAng - 1.0, baseAng + 1.0)
      slash.strokePath()
      slash.lineStyle(5, 0xffd166, 0.8)
      slash.beginPath()
      slash.arc(0, 0, mainLv >= 3 ? 72 : 58, baseAng - 0.82, baseAng + 0.82)
      slash.strokePath()
      slash.setPosition(h.heroX + aimX * 24, h.heroY - 28 + aimY * 24)
      h.scene.tweens.add({
        targets: slash,
        x: slash.x + aimX * 195,
        y: slash.y + aimY * 195,
        scaleX: 1.75,
        scaleY: 1.75,
        alpha: 0,
        duration: 280,
        onComplete: () => slash.destroy(),
      })

      const waveOffsets = mainLv >= 3 ? [-0.22, 0, 0.22] : mainLv >= 2 ? [-0.14, 0.14] : [0]
      const waveDmg = Math.round((mainLv >= 3 ? 96 : mainLv >= 2 ? 92 : 98) * h.dmgMult)
      const waveScale = mainLv >= 3 ? 0.9 : mainLv >= 2 ? 0.86 : 0.82
      for (const off of waveOffsets) {
        const ang = baseAng + off
        h.spawnPlayerProj(
          h.heroX + Math.cos(ang) * 26,
          h.heroY - 28 + Math.sin(ang) * 26,
          Math.cos(ang) * 680,
          Math.sin(ang) * 680,
          {
            dmg: waveDmg,
            pierceLeft: 6,
            homing: false,
            heavy: true,
            subAxis: 'system',
            scale: waveScale,
            tint: 0xf87171,
            clearsEnemyOrbs: true,
            reflectsEnemyOrbs: mainLv >= 2,
            isFirewallWave: true,
            radius: 44,
            life: 0.72,
          }
        )
      }

      let cleared = 0
      for (let i = h.projectiles.length - 1; i >= 0; i--) {
        const p = h.projectiles[i]
        if (p.fromEnemy && Math.hypot(p.x - h.heroX, p.y - (h.heroY - 28)) <= clearRadius) {
          const orbX = p.x
          const orbY = p.y
          const orbVx = p.vx
          const orbVy = p.vy
          const orbDmg = p.dmg
          h.removeProjAt(i)
          cleared += 1
          if (mainLv >= 2) {
            const target = h.findNearestEnemy(orbX, orbY, 600)
            const refAng = target
              ? Math.atan2(target.y - 24 - orbY, target.x - orbX)
              : Math.atan2(-orbVy, -orbVx)
            h.spawnPlayerProj(orbX, orbY, Math.cos(refAng) * 800, Math.sin(refAng) * 800, {
              dmg: Math.max(Math.round(38 * h.dmgMult), Math.round(orbDmg * 2.2)),
              pierceLeft: 1,
              homing: true,
              strongHoming: true,
              heavy: true,
              subAxis: 'system',
              scale: 0.52,
              tint: 0xf87171,
              isReflected: true,
            })
          }
        }
      }
      let hitCount = 0
      for (const e of [...h.enemies]) {
        if (Math.hypot(e.x - h.heroX, e.y - h.heroY) <= clearRadius) {
          hitCount += 1
          const dist = Math.hypot(e.x - h.heroX, e.y - h.heroY) || 1
          h.damageEnemy(
            e,
            Math.round((88 + cleared * 14) * h.dmgMult),
            ((e.x - h.heroX) / dist) * 190,
            ((e.y - h.heroY) / dist) * 190
          )
        }
      }
      if (mainLv >= 3) {
        if (hitCount > 0 || cleared > 0 || h.enemies.length > 0) h.addShield(1, 3)
        for (const sp of h.sysOrbitSprites) sp.destroy()
        const nextSprites: Phaser.GameObjects.Image[] = []
        for (let i = 0; i < 4; i++) {
          nextSprites.push(
            h.scene.add.image(h.heroX, h.heroY - 28, 'proj-talisman').setScale(0.46).setTint(0xf87171).setDepth(33)
          )
        }
        h.setSysOrbit(3.0, nextSprites)
      }
      h.grantIFrame(0.28)
    }
  }

  castUltimate(aimX: number, aimY: number): void {
    const h = this.host
    playSound('soul')
    const color = AXIS_META[h.mainAxis].tint
    h.shakeCamera(210, 0.01)
    h.spawnRing(h.heroX, h.heroY - 26, color, 290)
    h.spawnLightFlash(h.heroX, h.heroY - 26, color, 3.6, 340)

    if (h.mainAxis === 'system') {
      h.addShield(2, 4)
      h.activateSysUlt(3.5)
      h.grantIFrame(3.5)
      h.shakeCamera(240, 0.012)
      h.spawnRing(h.heroX, h.heroY - 26, 0xf87171, 360)
      for (let i = h.projectiles.length - 1; i >= 0; i--) {
        const p = h.projectiles[i]
        if (!p.fromEnemy) continue
        const ox = p.x
        const oy = p.y
        const odmg = p.dmg
        h.removeProjAt(i)
        if (Math.hypot(ox - h.heroX, oy - (h.heroY - 26)) <= 380) {
          const target = h.findNearestEnemy(ox, oy, 640)
          const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : Math.atan2(oy - h.heroY, ox - h.heroX)
          h.spawnPlayerProj(ox, oy, Math.cos(ang) * 860, Math.sin(ang) * 860, {
            dmg: Math.max(Math.round(45 * h.dmgMult), Math.round(odmg * 2.5)),
            pierceLeft: 2,
            homing: true,
            strongHoming: true,
            heavy: true,
            subAxis: 'system',
            scale: 0.52,
            tint: 0xf87171,
            isReflected: true,
          })
        }
      }
      for (const e of [...h.enemies]) {
        const d = Math.hypot(e.x - h.heroX, e.y - h.heroY)
        if (d <= 360) {
          const safeD = d || 1
          h.damageEnemy(e, Math.round(210 * h.dmgMult), ((e.x - h.heroX) / safeD) * 260, ((e.y - h.heroY) / safeD) * 260)
        }
      }
      return
    }

    for (let i = h.projectiles.length - 1; i >= 0; i--) {
      if (h.projectiles[i].fromEnemy) h.removeProjAt(i)
    }

    if (h.mainAxis === 'frontend') {
      const baseAng = Math.atan2(aimY, aimX)
      const fireStorm = () => {
        h.shakeCamera(65, 0.004)
        h.spawnLightFlash(h.heroX, h.heroY - 28, 0x38bdf8, 1.9, 120)
        for (let i = -3; i <= 3; i++) {
          const ang = baseAng + i * 0.11
          h.spawnPlayerProj(h.heroX + Math.cos(ang) * 18, h.heroY - 30, Math.cos(ang) * 940, Math.sin(ang) * 940, {
            dmg: Math.round(34 * h.dmgMult),
            pierceLeft: 2,
            homing: false,
            heavy: false,
            subAxis: 'frontend',
            scale: 0.48,
            tint: 0x38bdf8,
            isMainVolley: true,
          })
        }
      }
      fireStorm()
      for (const delay of [180, 360, 540]) {
        const tm = h.scene.time.delayedCall(delay, () => {
          if (!h.isRunBlocked) fireStorm()
        })
        h.feUltTimers.push(tm)
      }
    } else if (h.mainAxis === 'backend') {
      const offsets = [
        [115, 0],
        [-115, 0],
        [0, 78],
        [0, -78],
      ]
      for (const [ox, oy] of offsets) {
        const tx = Phaser.Math.Clamp(h.heroX + ox, ARENA.minX + 40, ARENA.maxX - 40)
        const ty = Phaser.Math.Clamp(h.heroY + oy, ARENA.minY + 40, ARENA.maxY - 30)
        const shadow = h.scene.add.image(tx, ty - 4, 'fx-shadow').setDepth(10).setScale(0.84, 0.48).setAlpha(0.55)
        const glow = h.scene.add
          .image(tx, ty - 34, 'fx-glow')
          .setDepth(19)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xf59e0b)
          .setScale(0.82)
          .setAlpha(0.42)
        const sprite = h.scene.add.image(tx, ty, 'turret-be').setOrigin(0.5, 0.94).setScale(0.32).setDepth(20 + ty * 0.01)
        h.turrets.push({ sprite, shadow, glow, x: tx, y: ty, life: 8.0, fireCd: 0.15, shotCount: 0 })
        h.spawnRing(tx, ty - 22, 0xf59e0b, 78)
      }
    } else {
      const gx = Phaser.Math.Clamp(WORLD_W / 2 + aimX * 90, ARENA.minX + 180, ARENA.maxX - 180)
      const gy = Phaser.Math.Clamp(620 + aimY * 60, ARENA.minY + 140, ARENA.maxY - 120)
      const g = h.scene.add.graphics().setDepth(9)
      const decal = h.scene.add
        .image(gx, gy, 'tex-decal-leak')
        .setDepth(8)
        .setDisplaySize(510, 360)
        .setTint(0x166534)
        .setAlpha(0.84)
      const vortex = h.scene.add
        .image(gx, gy, 'fx-vortex-soft')
        .setDepth(9)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setDisplaySize(490, 355)
        .setTint(0x4ade80)
        .setAlpha(0.74)
      h.zones.push({
        g,
        decal,
        vortex,
        x: gx,
        y: gy,
        w: 460,
        h: 320,
        kind: 'sinkhole',
        life: 4.5,
        maxLife: 4.5,
        tickTimer: 0,
        isUlt: true,
        explodeDmg: 140,
        explodeRadius: 280,
      })
      h.spawnRing(gx, gy, 0x4ade80, 260)
    }
  }
}

export interface Act2CombatHost {
  readonly scene: Phaser.Scene
  readonly tracker: Act2LoadoutTracker
  readonly heroX: number
  readonly heroY: number
  readonly heroHp: number
  readonly heroShield: number
  readonly enemies: EnemyEntity[]
  readonly projectiles: ProjEntity[]
  spawnPlayerProj(x: number, y: number, vx: number, vy: number, opts: PlayerProjOptions): ProjEntity
  removeProjAt(idx: number): void
  findNearestEnemy(x: number, y: number, maxDist: number): EnemyEntity | null
  damageEnemy(e: EnemyEntity, rawDmg: number, knockX: number, knockY: number): void
  spendBloodCost(hpCost: number): void
  healHero(amount: number): void
  addShield(amount: number, cap: number): void
  grantIFrame(minSec: number): void
  setHeroPos(x: number, y: number): void
  clampHero(): void
  spawnRing(x: number, y: number, tint: number, radius: number): void
  spawnLightFlash(x: number, y: number, tint: number, scale: number, durationMs: number): void
  spawnFloatingText(x: number, y: number, text: string, color: string, durationMs?: number): void
  shakeCamera(duration: number, intensity: number): void
  triggerHitstop(sec: number): void
  flashHeroForeheadGold(): void
  triggerTxAnchor(aimX: number, aimY: number): void
  onActiveParryTriggered(radius: number, windowSec: number): void
  completeTutorialStep(step: 'moved' | 'fired' | 'skilled' | 'dashed'): void
}

export class Act2CombatLoadout implements PlayerCombatLoadout {
  private readonly host: Act2CombatHost

  constructor(host: Act2CombatHost) {
    this.host = host
  }

  firePrimary(aimX: number, aimY: number): void {
    const h = this.host
    h.completeTutorialStep('fired')
    playSound('throw')
    const dmg = Math.round(20 * h.tracker.getDamageMult())
    const ox = h.heroX + aimX * 22
    const oy = h.heroY - 32 + aimY * 12
    const isOverclockMax = h.tracker.mutationCore === 'overclock_chain' && h.tracker.overclockStacks >= 5
    h.spawnPlayerProj(ox, oy, aimX * 790, aimY * 790, {
      dmg,
      pierceLeft: isOverclockMax ? 1 : 0,
      homing: false,
      heavy: false,
      subAxis: 'frontend',
      scale: isOverclockMax ? 0.44 : 0.37,
      tint: isOverclockMax ? 0xfacc15 : 0xe2e8f0,
      isPrimary: true,
    })
  }

  castMainSkill(aimX: number, aimY: number): void {
    const h = this.host
    h.completeTutorialStep('skilled')
    playSound('soul')
    const core = h.tracker.mutationCore
    const lv = h.tracker.coreLevel
    const baseAng = Math.atan2(aimY, aimX)
    const dmgMult = h.tracker.getDamageMult()

    if (!core) {
      // Pre-core baseline (Floor 7 Room 18 before picking Mutation Core)
      h.shakeCamera(65, 0.003)
      for (const off of [-0.14, 0, 0.14]) {
        const ang = baseAng + off
        h.spawnPlayerProj(h.heroX + Math.cos(ang) * 20, h.heroY - 32, Math.cos(ang) * 840, Math.sin(ang) * 840, {
          dmg: Math.round(30 * dmgMult),
          pierceLeft: 1,
          homing: false,
          heavy: false,
          subAxis: 'frontend',
          scale: 0.42,
          tint: 0x38bdf8,
        })
      }
      h.spawnRing(h.heroX, h.heroY - 26, 0x38bdf8, 68)
      return
    }

    if (core === 'blood_compile') {
      h.spendBloodCost(12)
      h.shakeCamera(135, 0.007)
      const len = 460
      const halfW = lv >= 2 ? 42 : 30
      const ex = h.heroX + aimX * len
      const ey = h.heroY - 28 + aimY * len
      const gfx = h.scene.add.graphics().setDepth(35)
      gfx.lineStyle(halfW * 1.9, 0xf43f5e, 0.32)
      gfx.lineBetween(h.heroX, h.heroY - 28, ex, ey)
      gfx.lineStyle(halfW * 0.9, 0xfb7185, 0.78)
      gfx.lineBetween(h.heroX, h.heroY - 28, ex, ey)
      gfx.lineStyle(halfW * 0.32, 0xfff1f2, 0.95)
      gfx.lineBetween(h.heroX, h.heroY - 28, ex, ey)
      h.scene.tweens.add({ targets: gfx, alpha: 0, duration: 240, onComplete: () => gfx.destroy() })

      let hits = 0
      const beamDmg = Math.round((lv >= 2 ? 175 : 135) * dmgMult)
      for (const e of [...h.enemies]) {
        const vx = ex - h.heroX
        const vy = ey - (h.heroY - 28)
        const lSq = vx * vx + vy * vy || 1
        const t = Math.max(0, Math.min(1, ((e.x - h.heroX) * vx + (e.y - 24 - (h.heroY - 28)) * vy) / lSq))
        const dist = Math.hypot(e.x - (h.heroX + t * vx), e.y - 24 - (h.heroY - 28 + t * vy))
        if (dist <= halfW + e.radius) {
          hits += 1
          const beforeHp = e.hp
          h.damageEnemy(e, beamDmg, aimX * 140, aimY * 140)
          if (lv >= 3 && beforeHp > 0 && e.hp <= 0) {
            h.healHero(12)
            h.spawnRing(e.x, e.y - 20, 0xf43f5e, 110)
          }
        }
      }
      if (hits > 0) {
        h.healHero(Math.min(lv >= 2 ? 14 : 9, hits * (lv >= 2 ? 5 : 3)))
      }
      return
    }

    if (core === 'packet_parry') {
      const radius = 215
      h.shakeCamera(110, 0.005)
      h.spawnRing(h.heroX, h.heroY - 28, 0x22d3ee, radius)
      let cleared = 0
      for (let i = h.projectiles.length - 1; i >= 0; i--) {
        const p = h.projectiles[i]
        if (!p.fromEnemy) continue
        const dx = p.x - h.heroX
        const dy = p.y - (h.heroY - 28)
        const d = Math.hypot(dx, dy)
        if (d > radius) continue
        const angDiff = Math.abs(Phaser.Math.Angle.Wrap(Math.atan2(dy, dx) - baseAng))
        if (lv >= 3 || angDiff <= 1.15 || d <= 90) {
          const ox = p.x
          const oy = p.y
          const odmg = p.dmg
          const isWaste = Boolean(p.isParryTarget)
          if (isWaste) {
            p.fromEnemy = false
            p.isParryTarget = false
            p.isReflectedWaste = true
            p.dmg = Math.round(odmg * h.tracker.getReflectedDmgMult())
            p.life = 3.0
            p.sprite.setTint(0xfde047)
            p.glow?.setTint(0xfde047)
            const target = h.findNearestEnemy(ox, oy, 950)
            const ang = target ? Math.atan2(target.y - 44 - oy, target.x - ox) : baseAng
            p.vx = Math.cos(ang) * 880
            p.vy = Math.sin(ang) * 880
          } else {
            h.removeProjAt(i)
            const target = h.findNearestEnemy(ox, oy, 720)
            const ang = target ? Math.atan2(target.y - 24 - oy, target.x - ox) : baseAng
            h.spawnPlayerProj(ox, oy, Math.cos(ang) * (lv >= 2 ? 920 : 820), Math.sin(ang) * (lv >= 2 ? 920 : 820), {
              dmg: Math.max(48, Math.round(odmg * h.tracker.getReflectedDmgMult())),
              pierceLeft: lv >= 2 ? 2 : 0,
              homing: lv >= 3,
              strongHoming: lv >= 3,
              heavy: true,
              subAxis: 'system',
              scale: 0.5,
              tint: 0x22d3ee,
              isReflected: true,
            })
          }
          cleared += 1
        }
      }
      if (cleared > 0) {
        const res = h.tracker.onParrySuccess(cleared)
        if (res.grantedShield) h.addShield(1, 3)
        h.flashHeroForeheadGold()
        h.spawnFloatingText(h.heroX, h.heroY - 82, `패킷 반사 x${cleared}!`, '#22d3ee', 800)
      }
      h.grantIFrame(0.28)
      return
    }

    if (core === 'overclock_chain') {
      h.tracker.addOverclockStacks(2)
      h.shakeCamera(100, 0.005)
      h.spawnRing(h.heroX, h.heroY - 26, 0xfacc15, 165)
      h.spawnLightFlash(h.heroX, h.heroY - 26, 0xfacc15, 1.9, 180)
      const pulseDmg = Math.round((lv >= 2 ? 82 : 62) * dmgMult)
      for (const e of [...h.enemies]) {
        const d = Math.hypot(e.x - h.heroX, e.y - h.heroY)
        if (d <= 165) {
          const safe = d || 1
          h.damageEnemy(e, pulseDmg, ((e.x - h.heroX) / safe) * 140, ((e.y - h.heroY) / safe) * 140)
          e.staggerTimer = Math.max(e.staggerTimer, 0.35)
        }
      }
      h.spawnFloatingText(h.heroX, h.heroY - 82, `오버클럭 ${h.tracker.overclockStacks}/5`, '#facc15', 750)
      return
    }

    // tx_anchor
    h.triggerTxAnchor(aimX, aimY)
  }

  castUltimate(_aimX: number, _aimY: number): void {
    const h = this.host
    playSound('soul')
    h.shakeCamera(220, 0.011)
    h.spawnRing(h.heroX, h.heroY - 26, 0xf5c542, 310)
    h.spawnLightFlash(h.heroX, h.heroY - 26, 0x38bdf8, 3.2, 320)
    h.addShield(1, 4)
    h.grantIFrame(0.9)
    for (let i = h.projectiles.length - 1; i >= 0; i--) {
      if (h.projectiles[i].fromEnemy) h.removeProjAt(i)
    }
    const dmg = Math.round(92 * h.tracker.getDamageMult())
    for (let k = 0; k < 12; k++) {
      const ang = (Math.PI * 2 * k) / 12
      h.spawnPlayerProj(h.heroX + Math.cos(ang) * 24, h.heroY - 28, Math.cos(ang) * 860, Math.sin(ang) * 860, {
        dmg,
        pierceLeft: 2,
        homing: true,
        strongHoming: true,
        heavy: true,
        subAxis: 'frontend',
        scale: 0.52,
        tint: k % 2 === 0 ? 0xf5c542 : 0x38bdf8,
        clearsEnemyOrbs: true,
      })
    }
    h.tracker.addOverclockStacks(5)
    h.spawnFloatingText(h.heroX, h.heroY - 90, 'REFLOG 오버드라이브!', '#fde047', 1000)
  }

  castActiveParry(_aimX: number, _aimY: number): boolean {
    const h = this.host
    h.onActiveParryTriggered(h.tracker.getParryRadius(), h.tracker.getParryWindowSec())
    return true
  }
}
