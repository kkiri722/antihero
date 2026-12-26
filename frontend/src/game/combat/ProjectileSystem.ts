import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, PillarEntity, ProjEntity } from '../arenaTypes'
import { isBossKind } from '../enemyRegistry'
import { ARENA } from '../floor1Layout'
import type { FloorController } from '../floors'
import type { AxisBreakdown, SoulAxis } from '../types'
import { ProjectileHistoryRing, resolveProjRotation } from './combatGeometry'

export interface PlayerProjOptions {
  dmg: number
  pierceLeft: number
  homing: boolean
  strongHoming?: boolean
  heavy: boolean
  subAxis: SoulAxis
  scale: number
  tint?: number
  bounceLeft?: number
  isMainVolley?: boolean
  isReflected?: boolean
  clearsEnemyOrbs?: boolean
  reflectsEnemyOrbs?: boolean
  isFirewallWave?: boolean
  sysBurstOnHit?: boolean
  radius?: number
  life?: number
  pullRadius?: number
  isPrimary?: boolean
}

export interface ProjectileHost {
  readonly scene: Phaser.Scene
  readonly enemies: EnemyEntity[]
  readonly pillars: PillarEntity[]
  readonly activeFloor: FloorController
  readonly arenaHost: ArenaHost
  readonly currentRoom: number
  readonly heroX: number
  readonly heroY: number
  readonly dmgMult: number
  readonly critBonus: number
  readonly critChance: number
  readonly critMult: number
  readonly mainAxis: SoulAxis
  readonly isSolo: boolean
  readonly isAct2: boolean
  readonly hasCorrosionTrait: boolean
  readonly hasShortReadmeCloseTrait: boolean
  getAxisLevels(): AxisBreakdown
  findNearestEnemy(x: number, y: number, maxDist: number): EnemyEntity | null
  damageEnemy(
    e: EnemyEntity,
    rawDmg: number,
    knockX: number,
    knockY: number,
    isCrit?: boolean,
    isDot?: boolean,
    isShared?: boolean,
    hitFromX?: number,
    hitFromY?: number
  ): void
  damageHero(dmg: number): void
  spawnRing(x: number, y: number, tint: number, radius: number): void
  spawnLightFlash(x: number, y: number, tint: number, scale: number, durationMs: number): void
  incrementFeVolleyHitCount(): number
}

const PROJ_ENTITY_SCALE = 0.85

export class ProjectileSystem {
  readonly list: ProjEntity[] = []
  private readonly host: ProjectileHost
  private recordHistory = false
  private historyByProj = new WeakMap<ProjEntity, ProjectileHistoryRing>()

  constructor(host: ProjectileHost) {
    this.host = host
  }

  setRecordHistory(enabled: boolean): void {
    this.recordHistory = enabled
    if (!enabled) {
      this.historyByProj = new WeakMap()
    }
  }

  getHistorySample(
    proj: ProjEntity,
    targetSec: number
  ): { x: number; y: number; vx: number; vy: number } | null {
    return this.historyByProj.get(proj)?.sampleAt(targetSec) ?? null
  }

  spawnPlayerProj(x: number, y: number, vx: number, vy: number, opts: PlayerProjOptions): ProjEntity {
    const h = this.host
    const effScale = opts.scale * PROJ_ENTITY_SCALE
    let tex = 'proj-talisman'
    let texScale = effScale
    let useTint = true
    if (opts.isFirewallWave) {
      tex = 'proj-sys-wave'
      texScale = effScale * 1.15
      useTint = false
    } else if (opts.subAxis === 'frontend') {
      tex = 'proj-fe-blade'
      texScale = effScale * 1.12
      useTint = false
    } else if (opts.subAxis === 'data') {
      tex = 'proj-data-rune'
      texScale = effScale * 1.04
      useTint = false
    }
    const sprite = h.scene.add
      .image(x, y, tex)
      .setScale(texScale)
      .setDepth(30)
      .setRotation(Math.atan2(vy, vx))
    if (opts.isFirewallWave) {
      sprite.setBlendMode(Phaser.BlendModes.ADD)
    }
    if (useTint && opts.tint) sprite.setTint(opts.tint)
    const glow = h.scene.add
      .image(x, y, 'fx-glow')
      .setDepth(29)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(opts.tint ?? 0xffd166)
      .setScale(effScale * (opts.isFirewallWave ? 1.25 : 0.85))
      .setAlpha(opts.isFirewallWave ? 0.36 : 0.24)
    const proj: ProjEntity = {
      sprite,
      glow,
      x,
      y,
      vx,
      vy,
      radius: Math.round((opts.radius ?? (opts.heavy ? 18 : 12)) * PROJ_ENTITY_SCALE),
      dmg: opts.dmg,
      life: opts.life ?? 2.1,
      pierceLeft: opts.pierceLeft,
      hitIds: new Set(),
      homing: opts.homing,
      strongHoming: opts.strongHoming ?? false,
      heavy: opts.heavy,
      subAxis: opts.subAxis,
      fromEnemy: false,
      bounceLeft: opts.bounceLeft ?? 0,
      isMainVolley: opts.isMainVolley ?? false,
      isReflected: opts.isReflected ?? false,
      clearsEnemyOrbs: opts.clearsEnemyOrbs ?? false,
      reflectsEnemyOrbs: opts.reflectsEnemyOrbs ?? false,
      isFirewallWave: opts.isFirewallWave ?? false,
      sysBurstOnHit: opts.sysBurstOnHit ?? false,
      waveTrailTick: 0,
      pullRadius: opts.pullRadius ?? 0,
      isPrimary: opts.isPrimary ?? false,
      mirrorBouncesLeft: h.currentRoom >= 10 ? 2 : 0,
    }
    this.list.push(proj)
    return proj
  }

  spawnEnemyOrb(
    x: number,
    y: number,
    vx: number,
    vy: number,
    dmg: number,
    scale = 0.72,
    mirrorBouncesLeft = 0
  ): ProjEntity {
    const h = this.host
    const effScale = scale * PROJ_ENTITY_SCALE
    const sprite = h.scene.add
      .image(x, y, 'proj-enemy-ember')
      .setScale(effScale * 0.3)
      .setDepth(h.activeFloor.floor === 5 ? 43 : 31)
    const proj: ProjEntity = {
      sprite,
      x,
      y,
      vx,
      vy,
      radius: 10 * effScale + 2.5,
      dmg,
      life: 4.5,
      pierceLeft: 0,
      hitIds: new Set(),
      homing: false,
      heavy: false,
      subAxis: 'system',
      fromEnemy: true,
      spinRate: 4.2,
      mirrorBouncesLeft,
    }
    this.list.push(proj)
    return proj
  }

  spawnSpecialEnemyProj(
    x: number,
    y: number,
    vx: number,
    vy: number,
    opts: {
      texture: string
      dmg: number
      scale: number
      radius: number
      life?: number
      isParryTarget?: boolean
      spinRate?: number
      bouncesLeft?: number
      mirrorBouncesLeft?: number
      tint?: number
    }
  ): ProjEntity {
    const h = this.host
    const effScale = opts.scale * PROJ_ENTITY_SCALE
    const sprite = h.scene.add
      .image(x, y, opts.texture)
      .setScale(effScale)
      .setDepth(opts.isParryTarget ? 36 : h.activeFloor.floor === 5 ? 43 : 32)
    if (!opts.spinRate && (vx !== 0 || vy !== 0)) {
      sprite.setRotation(resolveProjRotation(opts.texture, vx, vy))
    }
    if (opts.tint) sprite.setTint(opts.tint)
    const glow = opts.isParryTarget
      ? h.scene.add
          .image(x, y, 'fx-glow')
          .setDepth(35)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff2a2a)
          .setScale(effScale * 2.1)
          .setAlpha(0.55)
      : undefined
    const proj: ProjEntity = {
      sprite,
      glow,
      x,
      y,
      vx,
      vy,
      radius: Math.round(opts.radius * PROJ_ENTITY_SCALE),
      dmg: opts.dmg,
      life: opts.life ?? 4.5,
      pierceLeft: 0,
      hitIds: new Set(),
      homing: false,
      heavy: Boolean(opts.isParryTarget),
      subAxis: 'system',
      fromEnemy: true,
      isParryTarget: opts.isParryTarget,
      spinRate: opts.spinRate,
      bouncesLeft: opts.bouncesLeft,
      mirrorBouncesLeft: opts.mirrorBouncesLeft,
    }
    this.list.push(proj)
    return proj
  }

  removeAt(idx: number): void {
    const p = this.list[idx]
    if (!p) return
    p.sprite.destroy()
    p.glow?.destroy()
    this.list.splice(idx, 1)
  }

  clearEnemyProjectiles(spawnGoldRing = true): void {
    for (let i = this.list.length - 1; i >= 0; i--) {
      if (this.list[i].fromEnemy) {
        const p = this.list[i]
        if (spawnGoldRing) this.host.spawnRing(p.x, p.y, 0xfde047, 22)
        this.removeAt(i)
      }
    }
  }

  clearAll(): void {
    for (const p of this.list) {
      p.sprite.destroy()
      p.glow?.destroy()
    }
    this.list.length = 0
    this.historyByProj = new WeakMap()
  }

  update(dt: number, nowSec = 0): void {
    const h = this.host
    for (let i = this.list.length - 1; i >= 0; i--) {
      const p = this.list[i]
      if (!p) continue
      p.life -= dt
      if (p.homing && !p.fromEnemy && h.enemies.length > 0) {
        const maxDist = p.strongHoming ? 360 : 220
        const turnRate = p.strongHoming ? 4.8 : 2.2
        const target = h.findNearestEnemy(p.x, p.y, maxDist)
        if (target) {
          const curAng = Math.atan2(p.vy, p.vx)
          const wantAng = Math.atan2(target.y - 24 - p.y, target.x - p.x)
          const spd = Math.hypot(p.vx, p.vy)
          const diff = Phaser.Math.Angle.Wrap(wantAng - curAng)
          if (p.strongHoming || Math.abs(diff) <= 0.88) {
            const nextAng = curAng + Phaser.Math.Clamp(diff, -dt * turnRate, dt * turnRate)
            p.vx = Math.cos(nextAng) * spd
            p.vy = Math.sin(nextAng) * spd
            p.sprite.setRotation(nextAng)
          }
        }
      }
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.sprite.setPosition(p.x, p.y)
      if (p.spinRate) p.sprite.rotation += p.spinRate * dt
      p.glow?.setPosition(p.x, p.y)

      if (this.recordHistory && p.fromEnemy) {
        let ring = this.historyByProj.get(p)
        if (!ring) {
          ring = new ProjectileHistoryRing()
          this.historyByProj.set(p, ring)
        }
        ring.record(nowSec, p.x, p.y, p.vx, p.vy)
      }

      if (
        p.life <= 0 ||
        p.x < ARENA.minX - 40 ||
        p.x > ARENA.maxX + 40 ||
        p.y < ARENA.minY - 64 ||
        p.y > ARENA.maxY + 32
      ) {
        this.removeAt(i)
        continue
      }
      if (h.activeFloor.onProjectileStep) {
        const stepRes = h.activeFloor.onProjectileStep(p, h.arenaHost)
        if (stepRes === 'destroyed') {
          this.removeAt(i)
          continue
        }
        if (stepRes === 'reflected') continue
      }

      const hitPillar = h.pillars.find(
        (pil) => pil.blocksProjectiles && Math.abs(p.x - pil.x) < pil.rx && Math.abs(p.y - pil.y) < pil.ry + 20
      )
      if (hitPillar) {
        if (h.activeFloor.onPillarHit?.(p, hitPillar, h.arenaHost)) continue
        this.removeAt(i)
        continue
      }

      if (p.fromEnemy) {
        if (Math.hypot(p.x - h.heroX, p.y - (h.heroY - 26)) <= p.radius + 15) {
          const dmg = p.dmg
          this.removeAt(i)
          h.damageHero(dmg)
          i = Math.min(i, this.list.length)
        }
      } else {
        // System Firewall wave trailing crimson pulse & orb clearing / reflection
        if (p.isFirewallWave) {
          p.waveTrailTick = (p.waveTrailTick ?? 0) - dt
          if (p.waveTrailTick <= 0) {
            p.waveTrailTick = 0.075
            h.spawnRing(p.x, p.y, 0xf87171, 48)
          }
        }
        if (p.clearsEnemyOrbs) {
          for (let oi = this.list.length - 1; oi >= 0; oi--) {
            if (oi === i) continue
            const orb = this.list[oi]
            if (orb.fromEnemy && Math.hypot(orb.x - p.x, orb.y - p.y) <= p.radius + orb.radius + 10) {
              const ox = orb.x
              const oy = orb.y
              const ovx = orb.vx
              const ovy = orb.vy
              const odmg = orb.dmg
              h.spawnRing(ox, oy, 0xf87171, 26)
              this.removeAt(oi)
              if (oi < i) i -= 1
              if (p.reflectsEnemyOrbs) {
                const target = h.findNearestEnemy(ox, oy, 600)
                const refAng = target
                  ? Math.atan2(target.y - 24 - oy, target.x - ox)
                  : Math.atan2(-ovy, -ovx)
                this.spawnPlayerProj(ox, oy, Math.cos(refAng) * 800, Math.sin(refAng) * 800, {
                  dmg: Math.max(Math.round(38 * h.dmgMult), Math.round(odmg * 2.2)),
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
        }
        let destroyed = false
        for (const e of [...h.enemies]) {
          if (e.hp <= 0 || p.hitIds.has(e.id)) continue
          const ey = e.kind === 'bat' ? e.y : e.y - e.radius * 0.85
          if (Math.hypot(p.x - e.x, p.y - ey) <= p.radius + e.radius) {
            p.hitIds.add(e.id)
            const isCrit = Math.random() < h.critChance
            let finalDmg = isCrit ? Math.round(p.dmg * h.critMult) : p.dmg
            if (h.hasShortReadmeCloseTrait && Math.hypot(e.x - h.heroX, e.y - h.heroY) <= 210) {
              finalDmg = Math.round(finalDmg * 1.25)
            }
            const kn = p.heavy ? 120 : 28
            const spd = Math.hypot(p.vx, p.vy) || 1
            const levels = h.getAxisLevels()
            h.damageEnemy(
              e,
              finalDmg,
              (p.vx / spd) * kn,
              (p.vy / spd) * kn,
              isCrit,
              false,
              false,
              -p.vx / spd,
              -p.vy / spd
            )
            // Duo FE+DATA: pull nearby enemies slightly toward the impact point
            if (p.pullRadius && p.pullRadius > 0) {
              h.spawnRing(e.x, ey, 0x34d399, 68)
              for (const o of h.enemies) {
                if (o.hp <= 0 || o.id === e.id || isBossKind(o.kind)) continue
                const d = Math.hypot(o.x - e.x, o.y - e.y)
                if (d > 8 && d <= p.pullRadius) {
                  o.x += ((e.x - o.x) / d) * 22
                  o.y += ((e.y - o.y) / d) * 22
                }
              }
            }
            // Frontend Main Lv.3: primary shots trigger sky-blue lightning splash on hit
            if (p.isPrimary && h.mainAxis === 'frontend' && levels.frontend >= 3) {
              h.spawnRing(e.x, ey, 0x38bdf8, 72)
              for (const o of [...h.enemies]) {
                if (o.hp > 0 && o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 75) {
                  h.damageEnemy(o, Math.max(1, Math.round(finalDmg * 0.35)), 0, 0, false, true)
                }
              }
            }
            // Frontend Passive Lv.3: crit staggers non-boss enemies
            if (isCrit && !h.isSolo && h.mainAxis !== 'frontend' && levels.frontend >= 3 && !isBossKind(e.kind)) {
              e.staggerTimer = Math.max(e.staggerTimer, 0.35)
            }
            // Frontend Main Lv.3: every 3rd main volley hit triggers cyan critical flash burst
            if (p.isMainVolley && h.mainAxis === 'frontend' && levels.frontend >= 3) {
              const count = h.incrementFeVolleyHitCount()
              if (count % 3 === 0) {
                h.spawnRing(e.x, ey, 0x38bdf8, 95)
                h.spawnLightFlash(e.x, ey, 0x38bdf8, 1.5, 140)
                for (const o of [...h.enemies]) {
                  if (o.hp > 0 && o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 95) {
                    h.damageEnemy(o, Math.round(32 * h.dmgMult), 0, 0, true, true)
                  }
                }
              }
            }
            if (p.subAxis === 'data' || h.hasCorrosionTrait || (!h.isSolo && h.mainAxis !== 'data' && levels.data >= 1)) {
              const stackAdd = p.isPrimary && h.mainAxis === 'data' ? 2 : 1
              e.burnTimer = 3.0
              e.burnStacks = Math.min(4, e.burnStacks + stackAdd)
              if (!h.isSolo && h.mainAxis !== 'data' && levels.data >= 1) {
                h.spawnRing(e.x, ey, 0x4ade80, 32)
              }
            }
            if (!h.isSolo && !h.isAct2 && p.subAxis === 'frontend' && !p.heavy && !p.isMainVolley) {
              const other = h.enemies.find((o) => o.hp > 0 && o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 135)
              if (other) {
                const arc = h.scene.add.graphics().setDepth(35)
                arc.lineStyle(2.5, 0x38bdf8, 0.9)
                arc.lineBetween(e.x, ey, other.x, other.y - 20)
                h.scene.tweens.add({ targets: arc, alpha: 0, duration: 120, onComplete: () => arc.destroy() })
                h.damageEnemy(other, Math.round(finalDmg * 0.45), 0, 0)
              }
            }
            if (p.subAxis === 'system') e.staggerTimer = Math.max(e.staggerTimer, 0.12)
            if (p.sysBurstOnHit) {
              p.sysBurstOnHit = false
              h.spawnRing(e.x, ey, 0xf87171, 95)
              h.spawnLightFlash(e.x, ey, 0xf87171, 1.5, 140)
              for (const o of [...h.enemies]) {
                if (o.hp > 0 && o.id !== e.id && Math.hypot(o.x - e.x, o.y - e.y) <= 95) {
                  h.damageEnemy(o, Math.round(28 * h.dmgMult), 0, 0, false, true)
                  if (!isBossKind(o.kind)) {
                    o.staggerTimer = Math.max(o.staggerTimer, 0.28)
                  }
                }
              }
            }

            // Frontend Main Lv.2: chain bounce to up to 2 nearby enemies
            if ((p.bounceLeft ?? 0) > 0) {
              const next = h.enemies.find(
                (o) => !p.hitIds.has(o.id) && o.hp > 0 && Math.hypot(o.x - e.x, o.y - e.y) <= 155
              )
              if (next) {
                p.bounceLeft = (p.bounceLeft ?? 0) - 1
                const nEy = next.kind === 'bat' ? next.y : next.y - next.radius * 0.85
                const arc = h.scene.add.graphics().setDepth(35)
                arc.lineStyle(2.5, 0x7dd3fc, 0.9)
                arc.lineBetween(e.x, ey, next.x, nEy)
                h.scene.tweens.add({ targets: arc, alpha: 0, duration: 110, onComplete: () => arc.destroy() })
                const ang = Math.atan2(nEy - ey, next.x - e.x)
                p.x = e.x
                p.y = ey
                p.vx = Math.cos(ang) * spd
                p.vy = Math.sin(ang) * spd
                p.sprite.setRotation(ang)
                continue
              }
            }

            if (p.pierceLeft > 0) {
              p.pierceLeft -= 1
            } else {
              const idx = this.list.indexOf(p)
              if (idx !== -1) this.removeAt(idx)
              i = Math.min(i, this.list.length)
              destroyed = true
              break
            }
          }
        }
        if (destroyed) continue
      }
    }
  }
}
