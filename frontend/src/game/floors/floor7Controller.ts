import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, ProjEntity } from '../arenaTypes.ts'
import { ENEMY_ROLES } from '../enemyBehavior.ts'
import {
  FLOOR7_CENTER_R1,
  FLOOR7_CENTER_R2,
  FLOOR7_DRAIN_RADIUS,
  FLOOR7_ROOMS,
  clampToFloor7Bounds,
  computeVortexPullVector,
} from '../floor7Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'

export class Floor7Controller implements FloorController {
  readonly floor = 7
  readonly ownedEnemyKinds = ['slime', 'slimeMini', 'tmpghost', 'boss-f7'] as const
  readonly theme = {
    fogFill: 0x0b1014,
    fogAlpha: 0.34,
    groundMistTint: 0x2f434a,
    mistTint: 0x455a64,
    entryRingTint: 0x38bdf8,
  } as const

  private roomIndex = 0
  private vortexSprite?: Phaser.GameObjects.Image
  private vortexRingImg?: Phaser.GameObjects.Image
  private vortexWarnRingImg?: Phaser.GameObjects.Image
  private rageAura?: Phaser.GameObjects.Image
  private vortexPhase: 'idle' | 'warning' | 'active' = 'idle'
  private vortexTimer = 4.2
  private drainTickTimer = 0
  private auraPulse = 0
  private bossSuctionTimer = 0
  private bossWasteDelayTimers: Phaser.Time.TimerEvent[] = []
  private bossSlamGlow?: Phaser.GameObjects.Image
  private bossSlamOuterRing?: Phaser.GameObjects.Image
  private bossSlamInnerRing?: Phaser.GameObjects.Image
  private tmpGhostRings = new Map<number, Phaser.GameObjects.Image>()
  private bossSlamActive = false
  private bossSlamTimer = 0
  private bossSlamMax = 0.95
  private bossSlamOrigin = { x: 1024, y: 460 }
  private sealStage65Triggered = false
  private sealStage30Triggered = false
  private sealedFloorHpRatio: number | null = null
  private sealWasteTimer = 0

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-slime-f7', '/game/sprites/mob-slime-f7.webp')
    scene.load.image('mob-tmpghost-f7', '/game/sprites/mob-tmpghost-f7.webp')
    scene.load.image('boss-f7', '/game/sprites/boss-f7.webp')
    scene.load.image('boss-f7-rage', '/game/sprites/boss-f7-rage.webp')
    scene.load.image('decal-vortex-f7', '/game/fx/decal-vortex-f7.webp')
    scene.load.image('proj-waste-f7', '/game/fx/proj-waste-f7.webp')
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    this.clear()
    this.roomIndex = roomIndexInFloor
    const center = roomIndexInFloor === 0 ? FLOOR7_CENTER_R1 : FLOOR7_CENTER_R2

    this.vortexSprite = host.scene.add
      .image(center.x, center.y, 'decal-vortex-f7')
      .setDepth(6)
      .setDisplaySize(roomIndexInFloor === 0 ? 310 : 410, roomIndexInFloor === 0 ? 225 : 295)
      .setAlpha(roomIndexInFloor === 0 ? 0.34 : 0.22)
    this.vortexRingImg = host.scene.add
      .image(center.x, center.y, 'fx-ring-brush')
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x38bdf8)
      .setAlpha(0)
    this.vortexWarnRingImg = host.scene.add
      .image(center.x, center.y, 'fx-ring-brush')
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xf59e0b)
      .setAlpha(0)
    this.bossSlamGlow = host.scene.add
      .image(1024, 460, 'fx-glow')
      .setDepth(7)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xe63946)
      .setAlpha(0)
    this.bossSlamOuterRing = host.scene.add
      .image(1024, 460, 'fx-ring-brush')
      .setDepth(8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xff4b2b)
      .setAlpha(0)
    this.bossSlamInnerRing = host.scene.add
      .image(1024, 460, 'fx-ring-brush')
      .setDepth(8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0xfde047)
      .setAlpha(0)

    this.vortexPhase = roomIndexInFloor === 0 ? 'active' : 'idle'
    this.vortexTimer = roomIndexInFloor === 0 ? 999 : 5.2
    this.drainTickTimer = 0
    this.bossSlamActive = false
    this.sealStage65Triggered = false
    this.sealStage30Triggered = false
    this.sealedFloorHpRatio = null
    this.sealWasteTimer = 0
  }

  clampBounds(x: number, y: number, r: number): { x: number; y: number } {
    return clampToFloor7Bounds(x, y, r, this.roomIndex)
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused) return

    this.auraPulse += dt * 5.2
    const boss = host.enemies.find((e) => e.kind === 'boss-f7' && e.hp > 0)
    if (boss && (boss.armorBrokenTimer ?? 0) > 0) {
      boss.armorBrokenTimer = Math.max(0, (boss.armorBrokenTimer ?? 0) - dt)
    }

    if (this.rageAura) {
      if (boss && boss.isRage) {
        const s = 2.15 + Math.sin(this.auraPulse) * 0.22
        this.rageAura.setPosition(boss.x, boss.y - 68).setScale(s).setAlpha(0.32 + Math.sin(this.auraPulse * 1.4) * 0.1)
      } else {
        this.rageAura.setAlpha(0)
      }
    }

    this.updateVortex(dt, nowSec, host, boss)
    this.updateBossSlamTelegraph(dt, host, boss)
  }

  private updateVortex(dt: number, nowSec: number, host: ArenaHost, boss?: EnemyEntity): void {
    const center = this.roomIndex === 0 ? FLOOR7_CENTER_R1 : FLOOR7_CENTER_R2
    this.vortexRingImg?.setAlpha(0)
    this.vortexWarnRingImg?.setAlpha(0)

    if (this.roomIndex === 0) {
      // Room 18: noticeable central chute suction + drain hazard inside the hole
      this.vortexSprite?.setRotation(nowSec * 1.45).setAlpha(0.46 + Math.sin(nowSec * 3.0) * 0.08)
      if (host.dashTimer <= 0) {
        const pull = computeVortexPullVector(host.heroX, host.heroY, center.x, center.y, 118, 460)
        if (pull.vx !== 0 || pull.vy !== 0) {
          host.setHeroPos(host.heroX + pull.vx * dt, host.heroY + pull.vy * dt)
          host.clampHero()
        }
        if (pull.dist <= 95) {
          this.drainTickTimer -= dt
          if (this.drainTickTimer <= 0) {
            this.drainTickTimer = 0.65
            host.damageHero(8)
            host.spawnFloatingText(host.heroX, host.heroY - 56, '배수구 흡입!', '#38bdf8', 500)
          }
        }
      }
      return
    }

    // Room 19: Boss Arena periodic drain vortex cycle
    this.vortexTimer -= dt
    const warnBase = host.getAct2TelegraphDuration ? host.getAct2TelegraphDuration(1.2) : 1.2

    if (this.vortexPhase === 'idle') {
      this.vortexSprite?.setRotation(nowSec * 0.35).setAlpha(0.18)
      if (this.vortexTimer <= 0) {
        this.vortexPhase = 'warning'
        this.vortexTimer = warnBase
        host.spawnRing(center.x, center.y, 0x38bdf8, 175)
        host.setNotice('⚠ 소용돌이 예고! 외곽 대피!', 1.5)
      }
      return
    }

    if (this.vortexPhase === 'warning') {
      const prog = 1 - Math.max(0, this.vortexTimer / warnBase)
      this.vortexSprite?.setRotation(nowSec * (0.8 + prog * 1.4)).setAlpha(0.28 + prog * 0.42)
      const pulse = 0.45 + Math.sin(nowSec * 18) * 0.22
      const baseScale = (FLOOR7_DRAIN_RADIUS * 2.2) / 256
      this.vortexRingImg
        ?.setPosition(center.x, center.y)
        .setTint(0x38bdf8)
        .setScale(baseScale, baseScale * 0.72)
        .setRotation(nowSec * 1.1)
        .setAlpha(pulse)
      const warnScale = ((FLOOR7_DRAIN_RADIUS * 2.2) * (1.22 - prog * 0.32)) / 256
      this.vortexWarnRingImg
        ?.setPosition(center.x, center.y)
        .setScale(warnScale, warnScale * 0.72)
        .setRotation(-nowSec * 1.6)
        .setAlpha(pulse * 0.9)
      if (this.vortexTimer <= 0) {
        this.vortexPhase = 'active'
        this.vortexTimer = boss?.isRage ? 4.2 : 3.8
        this.drainTickTimer = 0.15
        host.shakeCamera(160, 0.007)
        playSound('gong')
      }
      return
    }

    // Active vortex suction (demands active movement or SPACE dash!)
    const isRage = Boolean(boss?.isRage)
    this.vortexSprite?.setRotation(nowSec * (isRage ? 4.2 : 3.2)).setAlpha(0.84)
    const activeScale = (FLOOR7_DRAIN_RADIUS * 2.15) / 256
    this.vortexRingImg
      ?.setPosition(center.x, center.y)
      .setTint(isRage ? 0xff2a2a : 0x38bdf8)
      .setScale(activeScale, activeScale * 0.72)
      .setRotation(nowSec * (isRage ? 2.8 : 2.1))
      .setAlpha(0.62 + Math.sin(nowSec * 16) * 0.18)

    const strength = isRage ? 255 : 205
    if (host.dashTimer <= 0) {
      const pull = computeVortexPullVector(host.heroX, host.heroY, center.x, center.y, strength, 760)
      if (pull.vx !== 0 || pull.vy !== 0) {
        host.setHeroPos(host.heroX + pull.vx * dt, host.heroY + pull.vy * dt)
        host.clampHero()
      }
      if (pull.dist <= FLOOR7_DRAIN_RADIUS) {
        this.drainTickTimer -= dt
        if (this.drainTickTimer <= 0) {
          this.drainTickTimer = 0.45
          host.damageHero(isRage ? 16 : 12)
          host.shakeCamera(110, 0.006)
          host.spawnFloatingText(host.heroX, host.heroY - 58, '배수구 흡입!', '#ff6b6b', 500)
        }
      }
    }

    if (this.vortexTimer <= 0) {
      this.vortexPhase = 'idle'
      this.vortexTimer = isRage ? 5.6 : 7.2
    }
  }

  private updateBossSlamTelegraph(dt: number, host: ArenaHost, boss?: EnemyEntity): void {
    if (!this.bossSlamActive) {
      this.bossSlamGlow?.setAlpha(0)
      this.bossSlamOuterRing?.setAlpha(0)
      this.bossSlamInnerRing?.setAlpha(0)
      return
    }
    if (!boss || boss.hp <= 0 || (boss.groggyTimer ?? 0) > 0) {
      this.bossSlamActive = false
      this.bossSlamGlow?.setAlpha(0)
      this.bossSlamOuterRing?.setAlpha(0)
      this.bossSlamInnerRing?.setAlpha(0)
      return
    }

    this.bossSlamTimer -= dt
    this.bossSlamOrigin = { x: boss.x, y: boss.y - 16 }
    const prog = 1 - Math.max(0, this.bossSlamTimer / this.bossSlamMax)

    // Strong pull toward boss during compression slam windup (dash out!)
    if (host.dashTimer <= 0) {
      const pull = computeVortexPullVector(host.heroX, host.heroY, boss.x, boss.y, 185, 520)
      if (pull.vx !== 0 || pull.vy !== 0) {
        host.setHeroPos(host.heroX + pull.vx * dt, host.heroY + pull.vy * dt)
        host.clampHero()
      }
    }

    const r = 175
    const outerScale = (r * 2.08) / 256
    const innerScale = Math.max(0.18, outerScale * (1 - prog * 0.82))
    this.bossSlamGlow
      ?.setPosition(boss.x, boss.y - 10)
      .setScale(outerScale * 1.35, outerScale * 0.98)
      .setAlpha(0.16 + prog * 0.24)
    this.bossSlamOuterRing
      ?.setPosition(boss.x, boss.y - 10)
      .setScale(outerScale, outerScale * 0.72)
      .setRotation(prog * 1.4)
      .setAlpha(0.6 + prog * 0.32)
    this.bossSlamInnerRing
      ?.setPosition(boss.x, boss.y - 10)
      .setScale(innerScale, innerScale * 0.72)
      .setRotation(-prog * 2.2)
      .setAlpha(0.75)

    if (this.bossSlamTimer <= 0) {
      this.bossSlamActive = false
      host.shakeCamera(220, 0.011)
      host.spawnLightFlash(boss.x, boss.y - 24, 0xf59e0b, 2.5, 300)
      host.spawnRing(boss.x, boss.y - 16, 0xff4b2b, 185)
      if (host.dashTimer <= 0 && Math.hypot(host.heroX - boss.x, host.heroY - boss.y) <= 170) {
        host.damageHero(22)
      }
      const orbCount = boss.isRage ? 10 : 8
      for (let k = 0; k < orbCount; k++) {
        const ang = (Math.PI * 2 * k) / orbCount
        host.spawnEnemyOrb(boss.x, boss.y - 36, Math.cos(ang) * 265, Math.sin(ang) * 265, 14, 0.82)
      }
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
    if (e.kind === 'slime' || e.kind === 'slimeMini') {
      const nx = dx / (dist || 1)
      const ny = dy / (dist || 1)
      e.x += nx * e.speed * moveMult * dt
      e.y += ny * e.speed * moveMult * dt
      const clamped = clampToFloor7Bounds(e.x, e.y, e.radius, this.roomIndex)
      e.x = clamped.x
      e.y = clamped.y
      return
    }

    if (e.kind === 'tmpghost') {
      const cfg = ENEMY_ROLES.tmpghost
      const phase = e.tmpGhostPhase ?? 'hover'
      e.attackTimer -= dt
      if (phase === 'hover') {
        const desired = 240
        const radial = dist > desired + 45 ? 0.65 : dist < desired - 45 ? -0.5 : 0
        const nx = dx / (dist || 1)
        const ny = dy / (dist || 1)
        e.x += (nx * radial - ny * e.orbitDir * 0.78) * e.speed * moveMult * dt
        e.y += (ny * radial + nx * e.orbitDir * 0.78) * e.speed * moveMult * dt
        const clamped = clampToFloor7Bounds(e.x, e.y, e.radius, this.roomIndex)
        e.x = clamped.x
        e.y = clamped.y
        if (e.attackTimer <= 0) {
          e.tmpGhostPhase = 'vanish'
          e.attackTimer = cfg.vanishSec
          e.sprite.setAlpha(0.2)
          e.eyeGlow.setAlpha(0.1)
          const ang = Math.random() * Math.PI * 2
          const rawTx = host.heroX + Math.cos(ang) * 195
          const rawTy = host.heroY + Math.sin(ang) * 135
          const target = clampToFloor7Bounds(rawTx, rawTy, e.radius + 10, this.roomIndex)
          e.tmpGhostTargetX = target.x
          e.tmpGhostTargetY = target.y
        }
      } else if (phase === 'vanish') {
        if (e.attackTimer <= 0) {
          e.tmpGhostPhase = 'telegraph'
          e.attackTimer = host.getAct2TelegraphDuration
            ? host.getAct2TelegraphDuration(cfg.telegraphSec)
            : cfg.telegraphSec
        }
      } else if (phase === 'telegraph') {
        const tx = e.tmpGhostTargetX ?? host.heroX
        const ty = e.tmpGhostTargetY ?? host.heroY
        let gr = this.tmpGhostRings.get(e.id)
        if (!gr) {
          gr = host.scene.add
            .image(tx, ty - 6, 'fx-ring-brush')
            .setDepth(8)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0x38bdf8)
            .setAlpha(0.75)
          this.tmpGhostRings.set(e.id, gr)
        }
        const total = host.getAct2TelegraphDuration ? host.getAct2TelegraphDuration(cfg.telegraphSec) : cfg.telegraphSec
        const prog = 1 - Math.max(0, e.attackTimer / (total || 1))
        const sc = 0.24 + (1 - prog) * 0.2
        gr.setPosition(tx, ty - 6).setScale(sc, sc * 0.72).setRotation(prog * 2.4).setAlpha(0.55 + prog * 0.35)
        if (e.attackTimer <= 0) {
          gr.destroy()
          this.tmpGhostRings.delete(e.id)
          e.x = tx
          e.y = ty
          e.sprite.setAlpha(1)
          e.eyeGlow.setAlpha(0.55)
          host.spawnRing(tx, ty - 14, 0x38bdf8, 56)
          const aimAng = Math.atan2(host.heroY - 22 - (ty - 20), host.heroX - tx)
          for (const off of [-0.18, 0.18]) {
            const a = aimAng + off
            host.spawnEnemyOrb(tx, ty - 20, Math.cos(a) * cfg.orbSpeed, Math.sin(a) * cfg.orbSpeed, e.dmg, 0.8)
          }
          e.tmpGhostPhase = 'recover'
          e.attackTimer = 0.55
        }
      } else if (e.attackTimer <= 0) {
        e.tmpGhostPhase = 'hover'
        e.orbitDir = e.orbitDir === 1 ? -1 : 1
        e.attackTimer = cfg.blinkCooldownMin + Math.random() * cfg.blinkCooldownRand
      }
      return
    }

    // Boss: 가비지 집행관 (boss-f7)
    if (e.kind === 'boss-f7') {
      if ((e.groggyTimer ?? 0) > 0) {
        e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
        e.sprite.setTint(0xffe066)
        if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
        return
      }

      const hpRatio = e.hp / e.maxHp
      if (!this.sealStage65Triggered && hpRatio <= 0.65) {
        this.sealStage65Triggered = true
        this.sealedFloorHpRatio = 0.65
        this.sealWasteTimer = 0.9
        e.armorBrokenTimer = 0
        e.hp = Math.max(e.hp, Math.round(e.maxHp * 0.65))
        this.bossSlamActive = false
        host.shakeCamera(220, 0.011)
        host.spawnRing(e.x, e.y - 54, 0xff2a2a, 220)
        host.setBossBanner('🔒 장갑 봉인(65%)! [F] 패링!', 2.4)
        playSound('gong')
      } else if (!this.sealStage30Triggered && hpRatio <= 0.3) {
        this.sealStage30Triggered = true
        this.sealedFloorHpRatio = 0.3
        this.sealWasteTimer = 0.9
        e.armorBrokenTimer = 0
        e.hp = Math.max(e.hp, Math.round(e.maxHp * 0.3))
        this.bossSlamActive = false
        host.shakeCamera(240, 0.012)
        host.spawnRing(e.x, e.y - 54, 0xff2a2a, 240)
        host.setBossBanner('🔒 최종 봉인(30%)! [F] 패링!', 2.4)
        playSound('gong')
      }

      if (!e.isRage && hpRatio <= 0.4) {
        e.isRage = true
        e.speed = 114
        e.sprite.setTexture('boss-f7-rage')
        host.triggerHitstop(0.12)
        host.shakeCamera(300, 0.014)
        host.spawnLightFlash(e.x, e.y - 68, 0xff5a1f, 3.2, 420)
        host.spawnRing(e.x, e.y - 68, 0xff5a1f, 250)
        host.setBossBanner('가비지 집행관 폭주 · 영구삭제 용광로 개방!', 2.8)
        playSound('gong')
        if (!this.rageAura) {
          this.rageAura = host.scene.add
            .image(e.x, e.y - 68, 'fx-glow')
            .setDepth(18)
            .setBlendMode(Phaser.BlendModes.ADD)
            .setTint(0xff4b2b)
            .setScale(2.15)
            .setAlpha(0.32)
        }
        const spec = FLOOR7_ROOMS[this.roomIndex]
        if (spec?.bossRageSummons) {
          for (const s of spec.bossRageSummons) {
            host.spawnPortalEnemy(s.kind, s.x, s.y, s.elite)
          }
        }
        this.vortexTimer = Math.min(this.vortexTimer, 1.5)
      }

      // Imposing slow chase + orbit
      if (dist > 235) {
        e.x += (dx / (dist || 1)) * e.speed * moveMult * dt
        e.y += (dy / (dist || 1)) * e.speed * moveMult * dt
      } else {
        e.x += (-dy / (dist || 1)) * e.orbitDir * e.speed * 0.45 * dt
        e.y += (dx / (dist || 1)) * e.orbitDir * e.speed * 0.45 * dt
      }
      const clamped = clampToFloor7Bounds(e.x, e.y, e.radius, this.roomIndex)
      e.x = clamped.x
      e.y = clamped.y

      if (this.bossSlamActive) return
      if (this.bossSuctionTimer > 0) {
        this.bossSuctionTimer -= dt
        return
      }

      // While HP-gated seal is active, feed parryable red waste cubes briskly so F parry feels fair & snappy
      if (this.sealedFloorHpRatio !== null) {
        this.sealWasteTimer -= dt
        if (this.sealWasteTimer <= 0) {
          this.sealWasteTimer = 1.75
          this.launchCompressedWaste(e, host, false)
        }
        return
      }

      e.attackTimer -= dt
      if (e.attackTimer > 0) return

      const step = e.patternStep % 4
      e.patternStep += 1
      const cdBase = e.isRage ? 1.6 : 1.95
      e.attackTimer = cdBase

      if (step === 0) {
        // Pattern 1: Scrap fan volley
        const baseAng = Math.atan2(host.heroY - 22 - (e.y - 52), host.heroX - e.x)
        const count = e.isRage ? 9 : 7
        const mid = (count - 1) / 2
        const spread = e.isRage ? 0.14 : 0.17
        for (let i = 0; i < count; i++) {
          const ang = baseAng + (i - mid) * spread
          const useWave = i === mid || (e.isRage && Math.abs(i - mid) === 2)
          if (useWave && host.spawnSpecialEnemyProj) {
            host.spawnSpecialEnemyProj(e.x, e.y - 52, Math.cos(ang) * 360, Math.sin(ang) * 360, {
              texture: 'proj-sys-wave',
              dmg: 17,
              scale: 0.46,
              radius: 22,
              life: 2.8,
            })
          } else {
            host.spawnEnemyOrb(e.x, e.y - 52, Math.cos(ang) * 320, Math.sin(ang) * 320, 16, 0.85)
          }
        }
        host.spawnRing(e.x, e.y - 52, e.isRage ? 0xff4b2b : 0xf59e0b, 130)
      } else if (step === 1) {
        // Pattern 2: Compressed Waste Cube (RED PARRY TARGET!)
        this.launchCompressedWaste(e, host, false)
        if (e.isRage) {
          const t = host.scene.time.delayedCall(550, () => {
            if (!host.runEnded && !host.roomPaused && !host.floorIntroPaused && e.hp > 0) {
              this.launchCompressedWaste(e, host, true)
            }
          })
          this.bossWasteDelayTimers.push(t)
        }
        e.attackTimer = e.isRage ? 2.0 : 2.3
      } else if (step === 2) {
        // Pattern 3: Suction + Compression Slam
        const warnSec = host.getAct2TelegraphDuration ? host.getAct2TelegraphDuration(0.95) : 0.95
        this.bossSlamActive = true
        this.bossSlamTimer = warnSec
        this.bossSlamMax = warnSec
        this.bossSlamOrigin = { x: e.x, y: e.y - 16 }
        host.setBossBanner('압축 찍기! SPACE 대시!', 1.4)
      } else {
        // Pattern 4: Ricochet tin-can orbs (bounce twice off basin walls)
        const baseAng = Math.atan2(host.heroY - 22 - (e.y - 48), host.heroX - e.x)
        const count = e.isRage ? 5 : 3
        for (let i = 0; i < count; i++) {
          const ang = baseAng + (i - (count - 1) / 2) * 0.42
          if (host.spawnSpecialEnemyProj) {
            host.spawnSpecialEnemyProj(e.x, e.y - 48, Math.cos(ang) * 330, Math.sin(ang) * 330, {
              texture: 'fx-enemy-orb',
              dmg: 16,
              scale: 0.92,
              radius: 13,
              life: 5.5,
              bouncesLeft: 2,
              tint: e.isRage ? 0xff7043 : 0xd6d3d1,
            })
          } else {
            host.spawnEnemyOrb(e.x, e.y - 48, Math.cos(ang) * 330, Math.sin(ang) * 330, 16, 0.92)
          }
        }
        host.setBossBanner(e.isRage ? '불타는 깡통탄 연쇄 바운스!' : '튕기는 깡통탄!', 1.4)
      }
    }
  }

  private launchCompressedWaste(boss: EnemyEntity, host: ArenaHost, isFollowup: boolean): void {
    const warnSec = host.getAct2TelegraphDuration ? host.getAct2TelegraphDuration(0.85) : 0.85
    if (!isFollowup) {
      host.setBossBanner('⚡ 폐기탄! [F] 패링 반사!', 2.0)
    }
    host.spawnRing(boss.x, boss.y - 54, 0xff2a2a, 130)
    playSound('moktak')

    const fireTimer = host.scene.time.delayedCall(Math.round((isFollowup ? 280 : warnSec * 620)), () => {
      if (host.runEnded || host.roomPaused || host.floorIntroPaused || boss.hp <= 0) return
      const ang = Math.atan2(host.heroY - 24 - (boss.y - 52), host.heroX - boss.x)
      const spd = boss.isRage ? 395 : 365
      if (host.spawnSpecialEnemyProj) {
        host.spawnSpecialEnemyProj(boss.x, boss.y - 52, Math.cos(ang) * spd, Math.sin(ang) * spd, {
          texture: 'proj-waste-f7',
          dmg: 22,
          scale: 0.36,
          radius: 26,
          life: 4.5,
          isParryTarget: true,
          spinRate: 4.5,
        })
      } else {
        host.spawnEnemyOrb(boss.x, boss.y - 52, Math.cos(ang) * spd, Math.sin(ang) * spd, 22, 1.1)
      }
      host.spawnFloatingText(boss.x, boss.y - 125, '[F] 패링!', '#ff6b6b', 850)
    })
    this.bossWasteDelayTimers.push(fireTimer)
  }

  onProjectileStep(p: ProjEntity, host: ArenaHost): 'keep' | 'reflected' | 'destroyed' {
    if (p.spinRate) {
      p.sprite.rotation += p.spinRate * (1 / 60)
    }

    // Bounce ricochet cans off Floor 7 basin edges
    if (p.fromEnemy && (p.bouncesLeft ?? 0) > 0) {
      const bounds = clampToFloor7Bounds(p.x, p.y, p.radius, this.roomIndex)
      const hitWall = Math.abs(bounds.x - p.x) > 1 || Math.abs(bounds.y - p.y) > 1
      if (hitWall) {
        p.bouncesLeft = (p.bouncesLeft ?? 0) - 1
        if (Math.abs(bounds.x - p.x) > 1) p.vx = -p.vx
        if (Math.abs(bounds.y - p.y) > 1) p.vy = -p.vy
        p.x = bounds.x
        p.y = bounds.y
        p.sprite.setPosition(p.x, p.y)
        host.spawnRing(p.x, p.y, 0xfde047, 30)
        return 'reflected'
      }
    }

    // Reflected Compressed Waste Cube shatters boss armor & HP-gate seal and triggers 3.0s groggy!
    if (!p.fromEnemy && p.isReflectedWaste) {
      const boss = host.enemies.find((e) => e.kind === 'boss-f7' && e.hp > 0)
      if (boss && Math.hypot(p.x - boss.x, p.y - (boss.y - 52)) <= p.radius + boss.radius + 14) {
        const brokeSeal = this.sealedFloorHpRatio !== null
        this.sealedFloorHpRatio = null
        this.sealWasteTimer = 0
        boss.armorBrokenTimer = brokeSeal ? 13.0 : 11.5
        boss.groggyTimer = brokeSeal ? 3.0 : 2.8
        this.bossSlamActive = false
        const bonusDmg = brokeSeal ? Math.round(boss.maxHp * 0.14) : 750
        boss.hp = Math.max(1, boss.hp - bonusDmg)
        host.triggerHitstop(0.14)
        host.shakeCamera(260, 0.013)
        host.spawnLightFlash(boss.x, boss.y - 54, 0xfde047, 3.2, 360)
        host.spawnRing(boss.x, boss.y - 54, 0xfde047, 230)
        host.spawnHealOrb?.(boss.x, boss.y + 52, 18, 18)
        host.spawnFloatingText(boss.x, boss.y - 125, `${brokeSeal ? '봉인 파쇄' : '장갑 파쇄'}! -${bonusDmg}`, '#fde047', 1100)
        host.setBossBanner(
          brokeSeal
            ? `💥 봉인 파쇄! 3초 그로기 (-${bonusDmg})!`
            : `💥 장갑 파쇄! 2.8초 그로기!`,
          2.2
        )
        playSound('gong')
        return 'destroyed'
      }
    }

    return 'keep'
  }

  onEnemyDamage(
    e: EnemyEntity,
    dmg: number,
    _isDot: boolean,
    _isShared: boolean,
    _hitFromX: number | undefined,
    _hitFromY: number | undefined,
    host: ArenaHost
  ): EnemyDamageResult {
    let nextDmg = dmg
    if ((e.act2MarkTimer ?? 0) > 0) {
      nextDmg = Math.round(nextDmg * 1.15)
    }

    if (e.kind === 'tmpghost' && e.tmpGhostPhase === 'vanish') {
      return { blocked: true, dmg: 0 }
    }

    if (e.kind === 'boss-f7' && this.sealedFloorHpRatio !== null) {
      const floorHp = Math.round(e.maxHp * this.sealedFloorHpRatio)
      if (e.hp <= floorHp) {
        if ((e.immuneToastTimer ?? 0) <= 0) {
          e.immuneToastTimer = 1.0
          host.spawnRing(e.x, e.y - 54, 0xff2a2a, 86)
          host.spawnFloatingText(e.x, e.y - 115, '🔒 [F] 패링 필수!', '#ff6b6b', 720)
        }
        return { blocked: true, dmg: 0 }
      }
      return { blocked: false, dmg: Math.min(e.hp - floorHp, Math.max(1, Math.round(nextDmg * 0.15))) }
    }

    if (e.kind === 'boss-f7' && (e.groggyTimer ?? 0) > 0) {
      return { blocked: false, dmg: Math.round(nextDmg * 1.35) }
    }

    if (e.kind === 'boss-f7' && (e.armorBrokenTimer ?? 0) <= 0 && (e.groggyTimer ?? 0) <= 0) {
      if ((e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 1.6
        host.spawnFloatingText(e.x, e.y - 115, '압축 장갑 (-65%) · [F] 패링!', '#94a3b8', 750)
      }
      return { blocked: false, dmg: Math.max(1, Math.round(nextDmg * 0.35)) }
    }

    return { blocked: false, dmg: nextDmg }
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    const gr = this.tmpGhostRings.get(e.id)
    if (gr) {
      gr.destroy()
      this.tmpGhostRings.delete(e.id)
    }
    if (e.kind === 'slime') {
      const suppressed = (e.act2MarkTimer ?? 0) > 0
      const splitCount = suppressed ? 1 : 2
      if (suppressed) {
        host.spawnFloatingText(e.x, e.y - 44, '분열 억제!', '#4ade80', 650)
      }
      for (let i = 0; i < splitCount; i++) {
        const offX = splitCount === 1 ? 0 : i === 0 ? -26 : 26
        const target = clampToFloor7Bounds(e.x + offX, e.y + 8, 16, this.roomIndex)
        host.spawnEnemy('slimeMini', target.x, target.y, false)
      }
      host.spawnRing(e.x, e.y - 12, 0x93c5fd, 58)
    }
  }

  getBossMeta(boss: EnemyEntity, _host: ArenaHost): BossHudMeta | null {
    if (boss.kind !== 'boss-f7') return null
    const sealed = this.sealedFloorHpRatio !== null
    const armorUp = (boss.armorBrokenTimer ?? 0) <= 0 && (boss.groggyTimer ?? 0) <= 0
    return {
      name: boss.isRage ? '가비지 집행관 [영구삭제 용광로]' : '가비지 집행관',
      invulnerable: sealed,
      status: sealed
        ? '🔒 [F] 패링 필수! 붉은 압축 폐기탄을 되돌려 봉인을 깨라!'
        : (boss.groggyTimer ?? 0) > 0
          ? '⚡ 그로기! 폭딜 찬스 (135% 피해)!'
          : armorUp
            ? '🛡 압축 장갑 (-65%) · 붉은 압축탄 [F] 패링!'
            : `🔓 장갑 파쇄됨! (100% 피해 · ${(boss.armorBrokenTimer ?? 0).toFixed(1)}s)`,
    }
  }

  clear(): void {
    this.vortexSprite?.destroy()
    this.vortexSprite = undefined
    this.vortexRingImg?.destroy()
    this.vortexRingImg = undefined
    this.vortexWarnRingImg?.destroy()
    this.vortexWarnRingImg = undefined
    this.rageAura?.destroy()
    this.rageAura = undefined
    this.bossSlamGlow?.destroy()
    this.bossSlamGlow = undefined
    this.bossSlamOuterRing?.destroy()
    this.bossSlamOuterRing = undefined
    this.bossSlamInnerRing?.destroy()
    this.bossSlamInnerRing = undefined
    for (const r of this.tmpGhostRings.values()) r.destroy()
    this.tmpGhostRings.clear()
    for (const t of this.bossWasteDelayTimers) t.remove(false)
    this.bossWasteDelayTimers = []
    this.bossSlamActive = false
    this.sealedFloorHpRatio = null
    this.sealWasteTimer = 0
  }

  destroy(): void {
    this.clear()
  }
}
