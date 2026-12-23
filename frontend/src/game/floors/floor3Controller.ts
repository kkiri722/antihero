import Phaser from 'phaser'
import { getBossInvulnerabilityState } from '../bossMechanics.ts'
import type { ArenaHost, EnemyEntity } from '../arenaTypes.ts'
import { stepScarecrowAI, stepTentacleAI } from '../enemyBehavior.ts'
import { ARENA } from '../floor1Layout.ts'
import { FLOOR3_ROOMS, type FogCloudSpec, type InkPoolSpec } from '../floor3Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'

interface InkPoolEntity {
  sprite: Phaser.GameObjects.Image
  g: Phaser.GameObjects.Graphics
  x: number
  y: number
  radius: number
  state: 'idle' | 'warning'
  timer: number
  cooldown: number
  lastTexKey?: string
  ringDrawn?: boolean
}

interface FogCloudEntity {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  baseScale: number
  disperseTimer: number
  phase: number
  temp?: boolean
}

// Standalone reusable Floor 3 Boss patterns (kept importable for future 염라대왕 pattern reuse)
export function castBossF3InkWave(e: EnemyEntity, host: ArenaHost): void {
  const fireRing = (offset: number) => {
    for (let k = 0; k < 14; k++) {
      const ang = offset + (Math.PI * 2 * k) / 14
      host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 275, Math.sin(ang) * 275, 14, 0.85)
    }
  }
  fireRing(0)
  const aimAng = Math.atan2(host.heroY - 24 - (e.y - 54), host.heroX - e.x)
  host.spawnSpecialEnemyProj?.(e.x, e.y - 54, Math.cos(aimAng) * 350, Math.sin(aimAng) * 350, {
    texture: 'proj-sys-wave',
    dmg: 16,
    scale: 0.46,
    radius: 22,
    life: 2.8,
  })
  host.scene.time.delayedCall(340, () => {
    if (!host.runEnded && !host.roomPaused && !host.floorIntroPaused && e.hp > 0 && e.sprite.active) {
      fireRing(Math.PI / 14)
    }
  })
}

export function castBossF3CalligraphyStamp(e: EnemyEntity, host: ArenaHost): void {
  const count = e.hp <= e.maxHp * 0.5 ? 3 : 2
  const glyphs = ['無', '空']
  for (let i = 0; i < count; i++) {
    const ox = i === 0 ? 0 : (Math.random() - 0.5) * 260
    const oy = i === 0 ? 0 : (Math.random() - 0.5) * 180
    const sx = Phaser.Math.Clamp(host.heroX + ox, ARENA.minX + 100, ARENA.maxX - 100)
    const sy = Phaser.Math.Clamp(host.heroY + oy, ARENA.minY + 90, ARENA.maxY - 90)
    const g = host.scene.add.graphics().setDepth(9)
    const decal = host.scene.add
      .image(sx, sy, 'fx-stamp-ring')
      .setDepth(8)
      .setDisplaySize(206, 140)
      .setRotation((Math.random() - 0.5) * 0.14)
      .setAlpha(0.75)
    const label = host.scene.add
      .text(sx, sy, glyphs[i % glyphs.length], {
        fontFamily: 'Noto Sans KR, sans-serif',
        fontSize: '42px',
        fontStyle: 'bold',
        color: '#e5e0d5',
        stroke: '#0a0a0d',
        strokeThickness: 4,
      })
      .setOrigin(0.5)
      .setDepth(10)
      .setAlpha(0.4)
    host.pushZone({ g, decal, label, x: sx, y: sy, w: 184, h: 126, kind: 'seal', life: 0.95, maxLife: 0.95 })
  }
}

export function castBossF3BlankFogSurge(
  fogClouds: FogCloudEntity[],
  spawnFog: (spec: FogCloudSpec, temp?: boolean) => void
): void {
  if (fogClouds.length >= 6) return
  const spots = [
    { x: 640, y: 580, scale: 1.05 },
    { x: 1024, y: 690, scale: 1.0 },
    { x: 1408, y: 580, scale: 1.05 },
  ]
  for (const sp of spots) {
    if (fogClouds.length >= 6) break
    spawnFog(sp, true)
  }
}

export function castBossF3TentacleErupt(inkPools: InkPoolEntity[], host: ArenaHost): void {
  const activeTentacles = host.enemies.filter((o) => o.kind === 'tentacle' && o.hp > 0).length
  if (activeTentacles >= 3) return
  const targets = [...inkPools].sort(() => Math.random() - 0.5).slice(0, 2)
  for (const ip of targets) {
    ip.state = 'warning'
    ip.timer = 0.65
    host.spawnPortalEnemy('tentacle', ip.x, ip.y, false)
  }
}

export class Floor3Controller implements FloorController {
  readonly floor = 3
  readonly ownedEnemyKinds = ['scarecrow', 'tentacle', 'midboss-f3', 'boss-f3'] as const
  readonly theme = {
    fogFill: 0x16171a,
    fogAlpha: 0.72,
    groundMistTint: 0x8b867d,
    mistTint: 0xcfc9bf,
    entryRingTint: 0xe5e0d5,
  } as const

  private inkPools: InkPoolEntity[] = []
  private fogClouds: FogCloudEntity[] = []
  private qteTriggered = false
  private tetherGfx?: Phaser.GameObjects.Graphics
  private tetherDrawn = false
  private gazeGfx?: Phaser.GameObjects.Graphics
  private freezeBannerText?: Phaser.GameObjects.Text
  private activeTimers: Phaser.Time.TimerEvent[] = []
  private midWindupTimer = 0
  private midAimAng = 0
  private midPendingPattern: 'brush_slash' | 'dash_slash' | null = null
  private midDashActive = false
  private midDashTimer = 0
  private midDashStartX = 0
  private midDashStartY = 0
  private midDashToX = 0
  private midDashToY = 0
  private midAfterimageCd = 0
  private freezeState: {
    phase: 'idle' | 'warn' | 'watch'
    timer: number
    duration: number
    watchElapsed: number
    anchorX: number
    anchorY: number
    caught: boolean
    triggered: boolean
  } = {
    phase: 'idle',
    timer: 0,
    duration: 1.6,
    watchElapsed: 0,
    anchorX: 0,
    anchorY: 0,
    caught: false,
    triggered: false,
  }

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-scarecrow-f3', '/game/sprites/mob-scarecrow-f3.webp')
    scene.load.image('mob-tentacle-f3', '/game/sprites/mob-tentacle-f3.webp')
    scene.load.image('midboss-f3', '/game/sprites/midboss-f3.webp')
    scene.load.image('boss-f3', '/game/sprites/boss-f3.webp')
    scene.load.image('boss-f3-rage', '/game/sprites/boss-f3-rage.webp')
    scene.load.image('pillar-f3', '/game/props/pillar-f3.webp')
    scene.load.image('pillar-f3-broken', '/game/props/pillar-f3-broken.webp')
    scene.load.image('fx-fog-f3', '/game/fx/fx-fog-f3.webp')
    scene.load.image('tex-inkpool', '/game/textures/decal-inkpool-f3.webp')
    scene.load.image('tex-inkpool-active', '/game/textures/decal-inkpool-f3-active.webp')
    if (!scene.textures.exists('fx-slash-arc-f6')) {
      scene.load.image('fx-slash-arc-f6', '/game/fx/fx-slash-arc-f6.webp')
    }
  }

  init(host: ArenaHost): void {
    this.tetherGfx = host.scene.add.graphics().setDepth(26)
    this.gazeGfx = host.scene.add.graphics().setDepth(41)
    this.freezeBannerText = host.scene.add
      .text(1024, 385, '', {
        fontFamily: 'East Sea Dokdo, Noto Sans KR, sans-serif',
        fontSize: '46px',
        color: '#fde047',
        stroke: '#090a0f',
        strokeThickness: 6,
      })
      .setOrigin(0.5)
      .setDepth(42)
      .setVisible(false)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR3_ROOMS[roomIndexInFloor] ?? FLOOR3_ROOMS[0]
    for (const p of layout.pillars) {
      const broken = 'broken' in p && Boolean(p.broken)
      host.spawnPillar(p.x, p.y, broken ? 'pillar-f3-broken' : 'pillar-f3', !broken, false, false)
    }
    for (const z of layout.slowZones) {
      host.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    for (const ip of layout.inkPools) {
      this.spawnInkPool(ip, host)
    }
    for (const fc of layout.fogClouds) {
      this.spawnFogCloud(fc, host)
    }
    if (roomIndexInFloor === 0) {
      host.setBossBanner('3층 무명지옥 — 부적으로 안개를 걷어라!', 2.0)
      playSound('gong')
    } else if (roomIndexInFloor === 2) {
      this.qteTriggered = false
      this.midWindupTimer = 0
      this.midPendingPattern = null
      this.midDashActive = false
      this.midDashTimer = 0
      this.freezeState = {
        phase: 'idle',
        timer: 0,
        duration: 1.6,
        watchElapsed: 0,
        anchorX: 0,
        anchorY: 0,
        caught: false,
        triggered: false,
      }
      this.freezeBannerText?.setVisible(false)
      host.setBossBanner("중간보스 · 먹칠 판서 — 붓 검기를 피하고, 붉게 빛나면 멈춰라!", 2.2)
      playSound('gong')
    } else if (roomIndexInFloor === 3) {
      this.qteTriggered = false
      host.setBossBanner("묵언판관 '백지두루마리' — \"이름 없는 자의 뜻 따윈… 아무도 모른다.\"", 1.9)
      playSound('gong')
    }
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    const freezePaused = this.freezeState.phase === 'warn' || this.freezeState.phase === 'watch'
    if (!freezePaused) {
      this.updateInkPools(dt, host)
    }
    this.updateFogClouds(dt, nowSec, host)
  }

  onProjectileStep(p: { x: number; y: number; fromEnemy: boolean }): 'keep' {
    if (!p.fromEnemy && this.fogClouds.length > 0) {
      for (const fc of this.fogClouds) {
        if (Math.hypot(p.x - fc.x, p.y - fc.y) <= 130 * fc.baseScale) {
          fc.disperseTimer = Math.max(fc.disperseTimer, 3.2)
        }
      }
    }
    return 'keep'
  }

  beginEnemyFrame(host: ArenaHost): void {
    if (this.tetherDrawn) {
      this.tetherGfx?.clear()
      this.tetherDrawn = false
    }
    if (this.freezeState.phase !== 'idle' && !host.enemies.some((o) => o.kind === 'midboss-f3' && o.hp > 0)) {
      this.freezeState.phase = 'idle'
      this.gazeGfx?.clear()
      this.freezeBannerText?.setVisible(false)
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
    if (e.kind === 'scarecrow') {
      const res = stepScarecrowAI(
        { phase: e.scarecrowPhase ?? 'lurk', timer: e.attackTimer, dirX: e.lungeDirX, dirY: e.lungeDirY },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
      )
      const prevP = e.scarecrowPhase
      e.scarecrowPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.lungeDirX = res.nextState.dirX
      e.lungeDirY = res.nextState.dirY
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.scarecrowPhase) host.restoreEnemyTint(e)
      const hiddenInFog = this.fogClouds.some(
        (fc) => fc.disperseTimer <= 0 && Math.hypot(e.x - fc.x, e.y - fc.y) <= 135 * fc.baseScale
      )
      e.sprite.setAlpha(hiddenInFog && e.scarecrowPhase === 'lurk' ? 0.36 : 1.0)
      if (e.scarecrowPhase === 'windup') {
        host.telegraphGfx.lineStyle(3, 0xe5e0d5, 0.72)
        host.telegraphGfx.lineBetween(e.x, e.y - 24, e.x + e.lungeDirX * 130, e.y - 24 + e.lungeDirY * 130)
      }
      if (res.enteredAmbush) host.spawnRing(e.x, e.y - 20, 0xe5e0d5, 58)
      return
    }

    if (e.kind === 'tentacle') {
      if (this.freezeState.phase === 'warn' || this.freezeState.phase === 'watch') return
      const res = stepTentacleAI(
        { phase: e.tentaclePhase ?? 'idle', timer: e.attackTimer },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, dt }
      )
      const prevP = e.tentaclePhase
      e.tentaclePhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      if (prevP !== e.tentaclePhase) host.restoreEnemyTint(e)
      if (e.tentaclePhase === 'telegraph') {
        host.telegraphGfx.lineStyle(3, 0xffac1c, 0.75)
        host.telegraphGfx.strokeEllipse(e.x, e.y, 220, 150)
      }
      if (res.fireSweep) {
        host.spawnRing(e.x, e.y, 0xffac1c, 120)
        if (Math.hypot(host.heroX - e.x, host.heroY - e.y) <= 122 && host.dashTimer <= 0) {
          host.damageHero(e.dmg)
        }
        const baseAng = Math.atan2(dy, dx)
        for (const off of [-0.35, 0, 0.35]) {
          host.spawnEnemyOrb(e.x, e.y - 24, Math.cos(baseAng + off) * 260, Math.sin(baseAng + off) * 260, 11, 0.78)
        }
      }
      return
    }

    // Mid-boss: 먹칠 판서 (ink-brush sword-waves, single-stroke dash slash, clear fair Red Light Green Light)
    if (e.kind === 'midboss-f3') {
      const gg = this.gazeGfx
      if (gg) gg.clear()

      if ((e.groggyTimer ?? 0) > 0) {
        this.freezeBannerText?.setVisible(false)
        e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
        e.sprite.setTint(0xffe066)
        if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
        return
      }

      const fs = this.freezeState
      if (fs.phase === 'warn') {
        fs.timer -= dt
        e.sprite.setTint(0xfde047)
        const ratio = Math.max(0, Math.min(1, fs.timer / fs.duration))
        if (this.freezeBannerText) {
          this.freezeBannerText
            .setVisible(true)
            .setColor('#fde047')
            .setText('무궁화 꽃이 피었습니다!')
            .setPosition(1024, 382)
        }
        if (gg) {
          gg.lineStyle(4, 0xfde047, 0.72)
          gg.strokeCircle(e.x, e.y - 52, 68 + (1 - ratio) * 26)
          // Clear shrinking gold countdown bar below banner
          gg.fillStyle(0x090a0f, 0.72)
          gg.fillRect(854, 418, 340, 12)
          gg.fillStyle(0xfde047, 0.92)
          gg.fillRect(856, 420, 336 * ratio, 8)
        }
        if (fs.timer <= 0) {
          fs.phase = 'watch'
          fs.duration = 1.6
          fs.timer = 1.6
          fs.watchElapsed = 0
          fs.anchorX = host.heroX
          fs.anchorY = host.heroY
          fs.caught = false
          host.clearEnemyProjectiles()
          playSound('gong')
        }
        return
      }

      if (fs.phase === 'watch') {
        fs.timer -= dt
        fs.watchElapsed += dt
        e.sprite.setTint(0xff4d5a)
        const ratio = Math.max(0, Math.min(1, fs.timer / fs.duration))
        const moved = Math.hypot(host.heroX - fs.anchorX, host.heroY - fs.anchorY)
        const inGrace = fs.watchElapsed < 0.32
        const tol = 48
        if (this.freezeBannerText) {
          this.freezeBannerText
            .setVisible(true)
            .setColor('#ff5c66')
            .setText(fs.caught ? '움직였다!' : '멈춰! (이동 금지)')
            .setPosition(1024, 382)
        }
        if (gg) {
          // Subtle red border vignette (keeps arena crisp & readable)
          gg.lineStyle(18, 0xdc2626, 0.38)
          gg.strokeRect(9, 9, 2030, 1134)
          // Shrinking red countdown bar
          gg.fillStyle(0x090a0f, 0.76)
          gg.fillRect(854, 418, 340, 12)
          gg.fillStyle(0xff4d5a, 0.95)
          gg.fillRect(856, 420, 336 * ratio, 8)
          // Clear circular safe-zone ring around initial anchor
          const ringColor = fs.caught ? 0xff4d5a : moved > tol * 0.55 ? 0xfbbf24 : 0x4ade80
          gg.lineStyle(3.5, ringColor, 0.92)
          gg.strokeCircle(fs.anchorX, fs.anchorY - 16, tol)
          gg.lineStyle(4, 0xff4d5a, 0.78)
          gg.strokeCircle(e.x, e.y - 52, 74 + Math.sin(host.nowMs * 0.02) * 8)
        }
        if (!fs.caught && !inGrace && moved > tol) {
          fs.caught = true
          host.damageHero(12)
          host.shakeCamera(160, 0.008)
          host.spawnRing(host.heroX, host.heroY - 22, 0xff4d5a, 130)
          host.spawnFloatingText(host.heroX, host.heroY - 68, '움직였다! -12 HP', '#ff4d5a', 820)
          playSound('hit')
        }
        if (fs.timer <= 0) {
          fs.phase = 'idle'
          if (gg) gg.clear()
          this.freezeBannerText?.setVisible(false)
          host.restoreEnemyTint(e)
          if (!fs.caught) {
            e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.12))
            e.groggyTimer = 2.8
            host.spawnRing(e.x, e.y - 52, 0x4ade80, 220)
            host.spawnFloatingText(host.heroX, host.heroY - 68, '통과! 보스 그로기!', '#4ade80', 850)
            host.setBossBanner('⚡ 무궁화 통과! 2.8초 그로기!', 2.0)
            playSound('clear')
          } else {
            e.attackTimer = 1.6
          }
        }
        return
      }

      // Smooth ink-glide dash with afterimages (replaces 1-frame snap)
      if (this.midDashActive) {
        this.midDashTimer -= dt
        const p = 1 - Math.max(0, this.midDashTimer / 0.22)
        const ease = 1 - (1 - p) * (1 - p)
        e.x = this.midDashStartX + (this.midDashToX - this.midDashStartX) * ease
        e.y = this.midDashStartY + (this.midDashToY - this.midDashStartY) * ease
        this.midAfterimageCd -= dt
        if (this.midAfterimageCd <= 0) {
          this.midAfterimageCd = 0.055
          const ghost = host.scene.add
            .image(e.x, e.y, e.sprite.texture.key)
            .setOrigin(e.sprite.originX, e.sprite.originY)
            .setScale(e.baseScale)
            .setFlipX(e.sprite.flipX)
            .setTint(0x1e293b)
            .setAlpha(0.42)
            .setDepth(19)
          host.scene.tweens.add({ targets: ghost, alpha: 0, duration: 200, onComplete: () => ghost.destroy() })
        }
        if (this.midDashTimer <= 0) {
          this.midDashActive = false
          const ang = this.midAimAng
          host.spawnRing(e.x, e.y - 40, 0xe2e8f0, 110)
          for (const off of [-0.52, 0.52]) {
            const a = ang + off
            if (host.spawnSpecialEnemyProj) {
              host.spawnSpecialEnemyProj(e.x, e.y - 40, Math.cos(a) * 380, Math.sin(a) * 380, {
                texture: 'fx-slash-arc-f6',
                dmg: 15,
                scale: 0.42,
                radius: 24,
                life: 2.1,
                tint: 0xcbd5e1,
              })
            } else {
              host.spawnEnemyOrb(e.x, e.y - 40, Math.cos(a) * 300, Math.sin(a) * 300, 14, 0.85)
            }
          }
        }
        return
      }

      // Active brush-weapon windup
      if (this.midPendingPattern && this.midWindupTimer > 0) {
        this.midWindupTimer -= dt
        const cx = e.x
        const cy = e.y - 44
        if (this.midPendingPattern === 'brush_slash') {
          for (const off of [-0.18, 0.18]) {
            const a = this.midAimAng + off
            host.telegraphGfx.lineStyle(3.5, 0xe2e8f0, 0.72)
            host.telegraphGfx.lineBetween(cx, cy, cx + Math.cos(a) * 260, cy + Math.sin(a) * 260)
          }
        } else {
          host.telegraphGfx.lineStyle(5, 0xe5e0d5, 0.78)
          host.telegraphGfx.lineBetween(cx, cy, cx + Math.cos(this.midAimAng) * 240, cy + Math.sin(this.midAimAng) * 240)
        }
        e.sprite.setTint(0xcbd5e1)
        if (this.midWindupTimer <= 0) {
          host.restoreEnemyTint(e)
          const pattern = this.midPendingPattern
          const ang = this.midAimAng
          this.midPendingPattern = null
          if (pattern === 'brush_slash') {
            playSound('throw')
            host.shakeCamera(85, 0.004)
            host.spawnRing(cx, cy, 0xcbd5e1, 88)
            const firePair = (angleOffset: number, tint: number) => {
              for (const off of [-0.18, 0.18]) {
                const a = ang + off + angleOffset
                if (host.spawnSpecialEnemyProj) {
                  host.spawnSpecialEnemyProj(cx, cy, Math.cos(a) * 395, Math.sin(a) * 395, {
                    texture: 'fx-slash-arc-f6',
                    dmg: 15,
                    scale: 0.44,
                    radius: 26,
                    life: 2.2,
                    tint,
                  })
                } else {
                  host.spawnEnemyOrb(cx, cy, Math.cos(a) * 310, Math.sin(a) * 310, 14, 0.85)
                }
              }
            }
            firePair(0, 0x334155)
            const tm = host.scene.time.delayedCall(280, () => {
              if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
              if (this.freezeState.phase !== 'idle') return
              playSound('throw')
              firePair(0.12, 0xe2e8f0)
            })
            this.activeTimers.push(tm)
          } else {
            playSound('dash')
            host.shakeCamera(95, 0.0045)
            host.spawnRing(cx, cy, 0x1e293b, 92)
            this.midDashActive = true
            this.midDashTimer = 0.22
            this.midAfterimageCd = 0
            this.midDashStartX = e.x
            this.midDashStartY = e.y
            this.midDashToX = Phaser.Math.Clamp(e.x + Math.cos(ang) * 215, ARENA.minX + 68, ARENA.maxX - 68)
            this.midDashToY = Phaser.Math.Clamp(e.y + Math.sin(ang) * 165, ARENA.minY + 68, ARENA.maxY - 68)
          }
        }
        return
      }

      e.x += (dx / dist) * e.speed * 0.68 * moveMult * dt + e.vx * dt
      e.y += (dy / dist) * e.speed * 0.68 * moveMult * dt + e.vy * dt
      e.attackTimer -= dt

      if (!fs.triggered && e.hp <= e.maxHp * 0.55) {
        fs.triggered = true
        fs.phase = 'warn'
        fs.duration = 1.6
        fs.timer = 1.6
        fs.watchElapsed = 0
        host.clearEnemyProjectiles()
        playSound('moktak')
        return
      }

      if (e.attackTimer <= 0) {
        e.patternStep = (e.patternStep + 1) % 3
        if (e.patternStep === 0) {
          e.attackTimer = 1.55
          this.midPendingPattern = 'brush_slash'
          this.midWindupTimer = 0.3
          this.midAimAng = Math.atan2(dy, dx)
        } else if (e.patternStep === 1) {
          e.attackTimer = 1.6
          this.midPendingPattern = 'dash_slash'
          this.midWindupTimer = 0.34
          this.midAimAng = Math.atan2(dy, dx)
        } else {
          e.attackTimer = 1.55
          castBossF3CalligraphyStamp(e, host)
        }
      }
      return
    }

    // Boss: 백지두루마리
    e.immuneToastTimer = Math.max(0, (e.immuneToastTimer ?? 0) - dt)
    const invState = getBossInvulnerabilityState(e.kind, host.enemies, host.pendingPortalCount)
    const isWipeCasting = host.bossWipe?.boss === e
    const nowInvuln = isWipeCasting || invState.invulnerable
    if (e.wasInvulnerable && !nowInvuln && !isWipeCasting) {
      e.groggyTimer = 1.4
      host.setBossBarrierCooldown(7.5)
      playSound('clear')
      host.shakeCamera(120, 0.006)
      host.spawnRing(e.x, e.y - 45, 0xf5c542, 210)
      host.spawnLightFlash(e.x, e.y - 45, 0xf5c542, 2.8, 280)
      host.spawnHealOrb?.(e.x, e.y + 48, 14, 18)
      host.setBossBanner('⚡ 결계 붕괴! 그로기 극딜!', 1.8)
    }
    e.wasInvulnerable = nowInvuln
    if (nowInvuln && this.tetherGfx) {
      this.tetherGfx.lineStyle(5, 0xe5e0d5, 0.55 + Math.sin(host.nowMs * 0.015) * 0.2)
      this.tetherGfx.strokeCircle(e.x, e.y - 52, 88)
      for (const add of host.enemies) {
        if ((add.kind === 'scarecrow' || add.kind === 'tentacle' || add.kind === 'wisp') && add.hp > 0) {
          this.tetherGfx.lineStyle(3.5, 0xe5e0d5, 0.45)
          this.tetherGfx.lineBetween(add.x, add.y - 28, e.x, e.y - 52)
        }
      }
      this.tetherDrawn = true
    }

    if (isWipeCasting) {
      return
    }
    if ((e.groggyTimer ?? 0) > 0) {
      e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
      e.sprite.setTint(0xffe066)
      if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
      return
    }

    if (e.isRage && this.tetherGfx) {
      const aura = 0.25 + Math.sin(host.nowMs * 0.014) * 0.1
      this.tetherGfx.lineStyle(4, 0xff9f43, aura)
      this.tetherGfx.strokeCircle(e.x, e.y - 52, 76 + Math.sin(host.nowMs * 0.018) * 5)
      this.tetherGfx.lineStyle(2.5, 0x18181b, aura + 0.15)
      this.tetherGfx.strokeCircle(e.x, e.y - 52, 86 - Math.sin(host.nowMs * 0.018) * 4)
      this.tetherDrawn = true
    }

    const speedMult = e.isRage ? 0.74 : 0.62
    e.x += (dx / dist) * e.speed * speedMult * moveMult * dt + e.vx * dt
    e.y += (dy / dist) * e.speed * speedMult * moveMult * dt + e.vy * dt
    e.attackTimer -= dt
    const stage = e.phaseStage ?? 0
    if (stage === 0 && e.hp <= e.maxHp * 0.75) {
      e.phaseStage = 1
      host.setBossBanner('백지두루마리 — "여백 속에 숨어라… (결계 무적 발동!)"', 1.8)
      playSound('gong')
      for (const sp of FLOOR3_ROOMS[3].bossPhase1Summons ?? []) {
        host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
      }
    } else if (stage === 1 && e.hp <= e.maxHp * 0.5) {
      e.phaseStage = 2
      e.isRage = true
      e.sprite.setTexture('boss-f3-rage')
      e.eyeGlow.setTint(0xff9f43).setScale(1.3).setAlpha(0.95)
      host.triggerHitstop(0.06)
      host.shakeCamera(240, 0.011)
      host.spawnLightFlash(e.x, e.y - 68, 0xffac1c, 3.4, 280)
      host.spawnRing(e.x, e.y - 52, 0xe5e0d5, 220)
      host.setNotice('🔥 백지두루마리 [광폭]!', 2.0)
      host.startBossMapWipe(e, 'f3_blank_erase', () => {
        for (const sp of FLOOR3_ROOMS[3].bossPhase2Summons ?? []) {
          host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
        }
      })
    } else if (stage === 2 && !this.qteTriggered && e.hp <= e.maxHp * 0.45 && !host.bossWipe && !host.raidMechanicActive) {
      this.qteTriggered = true
      host.startKeySequenceGimmick({
        title: '이름 각인 — 지워지기 전에 키를 입력하라!',
        length: 5,
        durationSec: 3.8,
        onSuccess: () => {
          e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.1))
          e.groggyTimer = 2.2
          host.spawnRing(e.x, e.y - 54, 0x4ade80, 220)
          host.spawnHealOrb?.(e.x, e.y + 48, 16, 18)
          host.setBossBanner('⚡ 각인 성공! 3초 그로기!', 2.0)
        },
        onFail: () => {
          host.damageHero(30)
          for (let k = 0; k < 16; k++) {
            const ang = (Math.PI * 2 * k) / 16
            host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 320, Math.sin(ang) * 320, 16, 0.88)
          }
          host.setBossBanner('이름 각인 실패! 먹물 폭풍 분출!', 2.0)
        },
      })
    } else if (stage === 2 && e.hp <= e.maxHp * 0.25) {
      e.phaseStage = 3
      host.startBossMapWipe(e, 'f3_blank_erase', () => {
        for (const sp of FLOOR3_ROOMS[2].bossPhase3Summons ?? []) {
          host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
        }
      })
    }
    if (e.attackTimer <= 0 && !host.bossWipe) {
      const cdMult = e.isRage ? 0.85 : 1.0
      e.patternStep = (e.patternStep + 1) % 4
      if (e.patternStep === 0) {
        e.attackTimer = 1.8 * cdMult
        castBossF3InkWave(e, host)
      } else if (e.patternStep === 1) {
        e.attackTimer = 1.75 * cdMult
        castBossF3CalligraphyStamp(e, host)
      } else if (e.patternStep === 2) {
        e.attackTimer = 1.9 * cdMult
        castBossF3BlankFogSurge(this.fogClouds, (spec, temp) => this.spawnFogCloud(spec, host, temp))
      } else {
        e.attackTimer = 1.95 * cdMult
        if (host.bossBarrierCooldown <= 0 && !invState.invulnerable) {
          castBossF3TentacleErupt(this.inkPools, host)
        } else {
          castBossF3CalligraphyStamp(e, host)
        }
      }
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
    if (
      e.kind === 'boss-f3' &&
      (host.bossWipe?.boss === e ||
        getBossInvulnerabilityState(e.kind, host.enemies, host.pendingPortalCount).invulnerable)
    ) {
      if (!isDot && (e.immuneToastTimer ?? 0) <= 0) {
        e.immuneToastTimer = 0.38
        host.spawnRing(e.x, e.y - 45, 0xf43f5e, 74)
        host.spawnFloatingText(e.x + (Math.random() * 20 - 10), e.y - 134, '무적!', '#f43f5e', 420)
      }
      return { blocked: true, dmg: 0 }
    }
    return { blocked: false, dmg }
  }

  onEnemyDeath(e: EnemyEntity): void {
    if (e.kind === 'midboss-f3') {
      this.gazeGfx?.clear()
      this.freezeState.phase = 'idle'
    }
  }

  getBossMeta(boss: EnemyEntity, host: ArenaHost): BossHudMeta | null {
    if (boss.kind === 'midboss-f3') {
      return {
        name: "지우개 사신 '먹칠 판서' [중간보스]",
        invulnerable: false,
        status:
          this.freezeState.phase === 'watch'
            ? '🔴 얼음! 움직이지 마!'
            : (boss.groggyTimer ?? 0) > 0
              ? '⚡ 무궁화 통과 · 그로기!'
              : 'HP 75%·38% 무궁화 꽃이 피었습니다!',
      }
    }
    if (boss.kind !== 'boss-f3') return null
    const name = boss.isRage ? "묵언판관 '백지두루마리' [균열]" : "묵언판관 '백지두루마리'"
    if (host.bossWipe && host.bossWipe.boss === boss) {
      return { name, invulnerable: true, status: '⚠️ 소멸 광선 시전 — 온전한 석주 뒤로 엄폐!' }
    }
    const invState = getBossInvulnerabilityState(boss.kind, host.enemies, host.pendingPortalCount)
    if (invState.invulnerable) {
      return { name, invulnerable: true, status: `🔒 ${invState.reason} (${invState.remainingLinks})` }
    }
    if ((boss.groggyTimer ?? 0) > 0) {
      return { name, invulnerable: false, status: '⚡ 결계 붕괴 · 그로기! (피해 1.35배)' }
    }
    if (boss.isRage) {
      return { name, invulnerable: false, status: '🔥 가면 파열 · 먹물 폭주!' }
    }
    return { name, invulnerable: false, status: null }
  }

  clear(): void {
    this.qteTriggered = false
    for (const tm of this.activeTimers) tm.remove(false)
    this.activeTimers = []
    this.midWindupTimer = 0
    this.midPendingPattern = null
    this.midDashActive = false
    this.midDashTimer = 0
    this.gazeGfx?.clear()
    this.freezeBannerText?.setVisible(false)
    this.freezeState = {
      phase: 'idle',
      timer: 0,
      duration: 1.6,
      watchElapsed: 0,
      anchorX: 0,
      anchorY: 0,
      caught: false,
      triggered: false,
    }
    for (const ip of this.inkPools) {
      ip.sprite.destroy()
      ip.g.destroy()
    }
    this.inkPools = []
    for (const fc of this.fogClouds) fc.sprite.destroy()
    this.fogClouds = []
    if (this.tetherDrawn) {
      this.tetherGfx?.clear()
      this.tetherDrawn = false
    }
  }

  destroy(): void {
    this.clear()
    this.tetherGfx?.destroy()
    this.tetherGfx = undefined
    this.gazeGfx?.destroy()
    this.gazeGfx = undefined
    this.freezeBannerText?.destroy()
    this.freezeBannerText = undefined
  }

  private spawnInkPool(spec: InkPoolSpec, host: ArenaHost): InkPoolEntity {
    const sprite = host.scene.add
      .image(spec.x, spec.y, 'tex-inkpool')
      .setDepth(6)
      .setDisplaySize(spec.radius * 2.15, spec.radius * 1.62)
      .setAlpha(0.88)
    const g = host.scene.add.graphics().setDepth(7)
    const entity: InkPoolEntity = {
      sprite,
      g,
      x: spec.x,
      y: spec.y,
      radius: spec.radius,
      state: 'idle',
      timer: 0,
      cooldown: 1.8 + Math.random() * 1.6,
      lastTexKey: 'tex-inkpool',
      ringDrawn: false,
    }
    this.inkPools.push(entity)
    return entity
  }

  private spawnFogCloud(spec: FogCloudSpec, host: ArenaHost, temp = false): FogCloudEntity {
    const sprite = host.scene.add
      .image(spec.x, spec.y, 'fx-fog-f3')
      .setDepth(43)
      .setScale(spec.scale)
      .setAlpha(0.52)
    const entity: FogCloudEntity = {
      sprite,
      x: spec.x,
      y: spec.y,
      baseScale: spec.scale,
      disperseTimer: 0,
      phase: Math.random() * Math.PI * 2,
      temp,
    }
    this.fogClouds.push(entity)
    return entity
  }

  private updateInkPools(dt: number, host: ArenaHost): void {
    for (const ip of this.inkPools) {
      const heroOn = Math.hypot(host.heroX - ip.x, host.heroY - ip.y) <= ip.radius * 0.9
      const heroNear = Math.hypot(host.heroX - ip.x, host.heroY - ip.y) <= 290

      if (ip.state === 'idle') {
        if (ip.ringDrawn) {
          ip.g.clear()
          ip.ringDrawn = false
        }
        ip.cooldown = Math.max(0, ip.cooldown - dt)
        const wantTex = heroOn ? 'tex-inkpool-active' : 'tex-inkpool'
        if (ip.lastTexKey !== wantTex) {
          ip.lastTexKey = wantTex
          ip.sprite.setTexture(wantTex)
        }
        if (heroOn) {
          host.setHeroPos(host.heroX - (host.heroX - ip.x) * dt * 0.4, host.heroY - (host.heroY - ip.y) * dt * 0.4)
        }
        if (heroNear && ip.cooldown <= 0) {
          ip.state = 'warning'
          ip.timer = 0.65
          if (ip.lastTexKey !== 'tex-inkpool-active') {
            ip.lastTexKey = 'tex-inkpool-active'
            ip.sprite.setTexture('tex-inkpool-active')
          }
          host.spawnRing(ip.x, ip.y, 0xffac1c, ip.radius)
        }
      } else {
        ip.g.clear()
        ip.ringDrawn = true
        ip.timer -= dt
        const prog = 1 - Math.max(0, ip.timer / 0.65)
        ip.g.lineStyle(3, prog > 0.7 ? 0xe63946 : 0xffac1c, 0.4 + prog * 0.5)
        ip.g.strokeEllipse(ip.x, ip.y, ip.radius * (1.2 + prog * 0.7), ip.radius * (0.9 + prog * 0.55))
        if (ip.timer <= 0) {
          ip.state = 'idle'
          ip.cooldown = 3.8 + Math.random() * 1.4
          ip.lastTexKey = 'tex-inkpool'
          ip.sprite.setTexture('tex-inkpool')
          ip.g.clear()
          ip.ringDrawn = false
          host.spawnRing(ip.x, ip.y, 0xe63946, ip.radius * 1.2)
          host.spawnLightFlash(ip.x, ip.y, 0xffac1c, 1.5, 180)
          if (heroOn && host.dashTimer <= 0) host.damageHero(14)
          for (let k = 0; k < 4; k++) {
            const ang = (Math.PI * 2 * k) / 4 + 0.4
            host.spawnEnemyOrb(ip.x, ip.y, Math.cos(ang) * 230, Math.sin(ang) * 230, 11, 0.72)
          }
        }
      }
    }
  }

  private updateFogClouds(dt: number, nowSec: number, host: ArenaHost): void {
    for (let i = this.fogClouds.length - 1; i >= 0; i--) {
      const fc = this.fogClouds[i]
      if (Math.hypot(host.heroX - fc.x, host.heroY - fc.y) <= 150 * fc.baseScale) {
        fc.disperseTimer = Math.max(fc.disperseTimer, 1.6)
      }
      if (fc.disperseTimer > 0) fc.disperseTimer = Math.max(0, fc.disperseTimer - dt)
      const wantAlpha = fc.disperseTimer > 0 ? 0.1 : 0.52
      const curAlpha = fc.sprite.alpha
      fc.sprite.setAlpha(curAlpha + (wantAlpha - curAlpha) * Math.min(1, dt * 6))
      fc.sprite.setPosition(fc.x + Math.sin(nowSec * 0.7 + fc.phase) * 14, fc.y + Math.cos(nowSec * 0.5 + fc.phase) * 8)
    }
  }
}
