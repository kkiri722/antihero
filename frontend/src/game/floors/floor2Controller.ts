import Phaser from 'phaser'
import { getBossInvulnerabilityState } from '../bossMechanics.ts'
import type { ArenaHost, EnemyEntity, SpawnableEnemyKind } from '../arenaTypes.ts'
import { ENEMY_ROLES, stepChainAI, stepWispAI } from '../enemyBehavior.ts'
import { ARENA, WORLD_W } from '../floor1Layout.ts'
import { FLOOR2_ROOMS, type CollapseTileSpec, type WarpPairSpec } from '../floor2Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'

interface CollapseTileEntity {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  size: number
  state: 'intact' | 'cracking' | 'hole'
  timer: number
  temp?: boolean
}

interface WarpPadEntity {
  id: string
  pairId: string
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  ring: Phaser.GameObjects.Graphics
  x: number
  y: number
  radius: number
  color: number
  targetX: number
  targetY: number
  cooldown: number
  cooldownMax: number
  lastReady?: boolean
}

// Standalone reusable Floor 2 Boss patterns (kept importable for future 염라대왕 pattern reuse)
export function castBossF2ChainVolley(e: EnemyEntity, dx: number, dy: number, host: ArenaHost): void {
  const baseAng = Math.atan2(dy, dx)
  host.telegraphGfx.lineStyle(4, 0xe63946, 0.85)
  host.telegraphGfx.lineBetween(e.x, e.y - 40, host.heroX, host.heroY - 24)
  host.scene.time.delayedCall(380, () => {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused || e.hp <= 0 || !e.sprite.active) return
    if (host.dashTimer <= 0) {
      const pdx = e.x - host.heroX
      const pdy = e.y - host.heroY
      const pd = Math.hypot(pdx, pdy) || 1
      host.setHeroPos(host.heroX + (pdx / pd) * 65, host.heroY + (pdy / pd) * 48)
      host.clampHero()
    }
    for (let k = -3; k <= 3; k++) {
      const ang = baseAng + k * 0.21
      if (k === 0 && host.spawnSpecialEnemyProj) {
        host.spawnSpecialEnemyProj(e.x, e.y - 54, Math.cos(ang) * 370, Math.sin(ang) * 370, {
          texture: 'proj-sys-wave',
          dmg: 17,
          scale: 0.46,
          radius: 22,
          life: 2.8,
        })
      } else {
        host.spawnEnemyOrb(e.x, e.y - 54, Math.cos(ang) * 320, Math.sin(ang) * 320, 15, 0.9)
      }
    }
    host.spawnRing(e.x, e.y - 40, 0xe63946, 130)
  })
}

export function castBossF2TearFloor(
  collapseTiles: CollapseTileEntity[],
  spawnTile: (spec: CollapseTileSpec, temp?: boolean) => CollapseTileEntity,
  host: ArenaHost
): void {
  const intact = collapseTiles
    .filter((ct) => ct.state === 'intact')
    .sort((a, b) => Math.hypot(a.x - host.heroX, a.y - host.heroY) - Math.hypot(b.x - host.heroX, b.y - host.heroY))
    .slice(0, 2)
  if (intact.length > 0) {
    for (const ct of intact) {
      ct.state = 'cracking'
      ct.timer = 0.95
      ct.sprite.setTexture('tile-collapse-f2-cracked')
      host.spawnRing(ct.x, ct.y, 0xe63946, ct.size * 0.65)
      host.spawnLightFlash(ct.x, ct.y, 0xe63946, 1.5, 220)
    }
  } else {
    const tmp = spawnTile({ x: host.heroX, y: host.heroY, size: 112 }, true)
    tmp.state = 'cracking'
    tmp.timer = 0.95
    tmp.sprite.setTexture('tile-collapse-f2-cracked')
    host.spawnRing(tmp.x, tmp.y, 0xe63946, 72)
  }
}

export function castBossF2PlantStake(host: ArenaHost): void {
  const activeStakes = host.enemies.filter((o) => o.kind === 'stake' && o.hp > 0)
  if (activeStakes.length >= 2) return
  const angle = Math.random() * Math.PI * 2
  const sx = Phaser.Math.Clamp(host.heroX + Math.cos(angle) * 240, ARENA.minX + 120, ARENA.maxX - 120)
  const sy = Phaser.Math.Clamp(host.heroY + Math.sin(angle) * 160, ARENA.minY + 90, ARENA.maxY - 90)
  host.spawnEnemy('stake', sx, sy, true)
  host.spawnRing(sx, sy - 20, 0xf43f5e, 105)
  host.spawnLightFlash(sx, sy - 20, 0xf43f5e, 1.9, 260)
}

export class Floor2Controller implements FloorController {
  readonly floor = 2
  readonly ownedEnemyKinds = ['chain', 'wisp', 'stake', 'midboss-f2', 'boss-f2'] as const
  readonly theme = {
    fogFill: 0x12060a,
    fogAlpha: 0.84,
    groundMistTint: 0x6b2f38,
    mistTint: 0xa3646d,
    entryRingTint: 0xf43f5e,
  } as const

  private collapseTiles: CollapseTileEntity[] = []
  private warpPads: WarpPadEntity[] = []
  private warpLinkGfx?: Phaser.GameObjects.Graphics
  private tetherGfx?: Phaser.GameObjects.Graphics
  private warpLinkDrawn = false
  private tetherDrawn = false
  private activeBossF2: EnemyEntity | null = null
  private activeTimers: Phaser.Time.TimerEvent[] = []
  private midWindupTimer = 0
  private midAimAng = 0
  private midPendingPattern: 'slash' | 'warp_slash' | 'lance' | null = null
  private midMovePhase: 'idle' | 'warp_out' | 'warp_in' | 'dash' = 'idle'
  private midMoveTimer = 0
  private midMoveStartX = 0
  private midMoveStartY = 0
  private midMoveToX = 0
  private midMoveToY = 0
  private midAfterimageCd = 0

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-chain-f2', '/game/sprites/mob-chain-f2.webp')
    scene.load.image('mob-wisp-f2', '/game/sprites/mob-wisp-f2.webp')
    scene.load.image('midboss-f2', '/game/sprites/midboss-f2.webp')
    scene.load.image('boss-f2', '/game/sprites/boss-f2.webp')
    scene.load.image('boss-f2-rage', '/game/sprites/boss-f2-rage.webp')
    scene.load.image('pillar-f2', '/game/props/pillar-f2.webp')
    scene.load.image('tile-collapse-f2', '/game/fx/tile-collapse-f2.webp')
    scene.load.image('tile-collapse-f2-cracked', '/game/fx/tile-collapse-f2-cracked.webp')
    scene.load.image('tile-collapse-f2-hole', '/game/fx/tile-collapse-f2-hole.webp')
    scene.load.image('tile-warp-f2', '/game/fx/tile-warp-f2.webp')
    scene.load.image('tile-warp-f2-active', '/game/fx/tile-warp-f2-active.webp')
    if (!scene.textures.exists('fx-slash-arc-f6')) {
      scene.load.image('fx-slash-arc-f6', '/game/fx/fx-slash-arc-f6.webp')
    }
    if (!scene.textures.exists('proj-sys-wave')) {
      scene.load.image('proj-sys-wave', '/game/fx/proj-sys-wave.webp')
    }
  }

  init(host: ArenaHost): void {
    this.warpLinkGfx = host.scene.add.graphics().setDepth(6)
    this.tetherGfx = host.scene.add.graphics().setDepth(26)
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR2_ROOMS[roomIndexInFloor] ?? FLOOR2_ROOMS[0]
    for (const p of layout.pillars) {
      host.spawnPillar(p.x, p.y, 'pillar-f2', true, false, false)
    }
    for (const z of layout.slowZones) {
      host.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    for (const ct of layout.collapseTiles) {
      this.spawnCollapseTile(ct, host)
    }
    for (const wp of layout.warpPairs) {
      this.spawnWarpPair(wp, host)
    }
    if (roomIndexInFloor === 0) {
      host.setBossBanner('2층 404 — 발판 붕괴 · 302 워프 주의!', 2.0)
      playSound('gong')
    } else if (roomIndexInFloor === 2) {
      host.setBossBanner("중간보스 · 게이트웨이 지킴이 — \"링크가 끊겼다!\"", 2.0)
      playSound('gong')
    } else if (roomIndexInFloor === 3) {
      host.setBossBanner("단절판관 '허공나루' — \"링크가 끊긴 곳에서 어디로 가려는 게냐...\"", 1.8)
      playSound('gong')
    }
  }

  update(dt: number, _nowSec: number, host: ArenaHost): void {
    this.updateCollapseTiles(dt, host)
    this.updateWarpPads(dt, host)
  }

  beginEnemyFrame(host: ArenaHost): void {
    if (this.tetherDrawn) {
      this.tetherGfx?.clear()
      this.tetherDrawn = false
    }
    this.activeBossF2 = null
    for (const o of host.enemies) {
      if ((o.kind === 'boss-f2' || o.kind === 'midboss-f2') && o.hp > 0) {
        this.activeBossF2 = o
        break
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
    if (e.kind === 'chain') {
      const res = stepChainAI(
        { phase: e.chainPhase ?? 'approach', timer: e.attackTimer, aimX: e.aimX ?? 0, aimY: e.aimY ?? 0 },
        { x: e.x, y: e.y, heroX: host.heroX, heroY: host.heroY, speed: e.speed, staggerTimer: e.staggerTimer, dt }
      )
      const prevP = e.chainPhase
      e.chainPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.aimX = res.nextState.aimX
      e.aimY = res.nextState.aimY
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.chainPhase) host.restoreEnemyTint(e)
      if (e.chainPhase === 'telegraph') {
        host.telegraphGfx.lineStyle(3, 0xe63946, 0.72)
        host.telegraphGfx.lineBetween(e.x, e.y - 28, host.heroX, host.heroY - 24)
      }
      if (res.firePull) {
        host.spawnRing(e.x, e.y - 24, 0xf43f5e, 64)
        if (host.dashTimer <= 0 && dist <= ENEMY_ROLES.chain.pullTriggerDist + 40) {
          host.setHeroPos(host.heroX + ((e.x - host.heroX) / dist) * 58, host.heroY + ((e.y - host.heroY) / dist) * 44)
        }
        const ang = Math.atan2(dy, dx)
        host.spawnEnemyOrb(e.x, e.y - 28, Math.cos(ang) * 300, Math.sin(ang) * 300, e.dmg, 0.8)
      }
      return
    }

    if (e.kind === 'wisp') {
      const res = stepWispAI(
        { phase: e.wispPhase ?? 'hover', timer: e.attackTimer, orbitDir: e.orbitDir },
        {
          x: e.x,
          y: e.y,
          heroX: host.heroX,
          heroY: host.heroY,
          speed: e.speed,
          staggerTimer: e.staggerTimer,
          dt,
          rand: Math.random(),
        }
      )
      const prevP = e.wispPhase
      e.wispPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.orbitDir = res.nextState.orbitDir
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt
      if (prevP !== e.wispPhase) host.restoreEnemyTint(e)
      if (e.wispPhase === 'telegraph') {
        host.telegraphGfx.lineStyle(2.5, 0xf43f5e, 0.75)
        host.telegraphGfx.strokeCircle(e.x, e.y, 26)
      }
      if (res.doBlinkAndShoot) {
        host.spawnRing(e.x, e.y, 0x38bdf8, 46)
        const bAng = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 1.15 : -1.15)
        e.x = Phaser.Math.Clamp(e.x + Math.cos(bAng) * 180, ARENA.minX + 60, ARENA.maxX - 60)
        e.y = Phaser.Math.Clamp(e.y + Math.sin(bAng) * 130, ARENA.minY + 60, ARENA.maxY - 60)
        host.spawnRing(e.x, e.y, 0xf43f5e, 54)
        const shootAng = Math.atan2(host.heroY - e.y, host.heroX - e.x)
        host.spawnEnemyOrb(
          e.x,
          e.y,
          Math.cos(shootAng) * ENEMY_ROLES.wisp.orbSpeed,
          Math.sin(shootAng) * ENEMY_ROLES.wisp.orbSpeed,
          e.dmg,
          0.82
        )
      }
      return
    }

    if (e.kind === 'stake') {
      if (this.activeBossF2 && this.tetherGfx) {
        this.tetherGfx.lineStyle(4, 0xf43f5e, 0.55)
        this.tetherGfx.lineBetween(e.x, e.y - 48, this.activeBossF2.x, this.activeBossF2.y - 52)
        this.tetherDrawn = true
      }
      e.attackTimer -= dt
      if (e.attackTimer <= 0) {
        e.attackTimer = 2.4
        const ang = Math.atan2(dy, dx)
        host.spawnEnemyOrb(e.x, e.y - 46, Math.cos(ang) * 240, Math.sin(ang) * 240, 12, 0.78)
      }
      return
    }

    // Mid-boss: 게이트웨이 지킴이 (halberd sword-waves, warp blink slash, chain lance)
    if (e.kind === 'midboss-f2') {
      const hasStake = host.enemies.some((o) => o.kind === 'stake' && o.hp > 0)
      e.wasInvulnerable = hasStake
      if (hasStake && this.tetherGfx) {
        this.tetherGfx.lineStyle(4, 0xf43f5e, 0.55)
        this.tetherGfx.strokeCircle(e.x, e.y - 48, 72)
        this.tetherDrawn = true
      }

      if (!e.phaseSummoned && e.hp <= e.maxHp * 0.6) {
        e.phaseSummoned = true
        host.spawnEnemy('stake', 1024, 470, false)
        host.setBossBanner('게이트웨이 지킴이 — 말뚝을 부수고 검기를 뚫어라!', 2.0)
        playSound('gong')
      }

      const enraged = Boolean(e.phaseSummoned)
      // Smooth telegraphed warp / sliding lance dash (replaces 1-frame teleport snaps)
      if (this.midMovePhase !== 'idle') {
        this.midMoveTimer -= dt
        if (this.midMovePhase === 'warp_out') {
          const p = 1 - Math.max(0, this.midMoveTimer / 0.24)
          e.sprite.setAlpha(Math.max(0.12, 1 - p * 0.88))
          e.sprite.setScale(e.baseScale * (1 - p * 0.22), e.baseScale * (1 + p * 0.16))
          host.telegraphGfx.lineStyle(2.5, 0x38bdf8, 0.45 + p * 0.35)
          host.telegraphGfx.lineBetween(this.midMoveStartX, this.midMoveStartY - 36, this.midMoveToX, this.midMoveToY - 36)
          host.telegraphGfx.strokeCircle(this.midMoveToX, this.midMoveToY - 30, 56 - p * 18)
          if (this.midMoveTimer <= 0) {
            e.x = this.midMoveToX
            e.y = this.midMoveToY
            playSound('dash')
            host.spawnRing(e.x, e.y - 36, 0x38bdf8, 96)
            host.spawnLightFlash(e.x, e.y - 36, 0x38bdf8, 1.4, 180)
            this.midMovePhase = 'warp_in'
            this.midMoveTimer = 0.22
          }
          return
        }
        if (this.midMovePhase === 'warp_in') {
          const p = 1 - Math.max(0, this.midMoveTimer / 0.22)
          e.sprite.setAlpha(0.18 + p * 0.82)
          e.sprite.setScale(e.baseScale * (0.82 + p * 0.18), e.baseScale * (1.14 - p * 0.14))
          if (this.midMoveTimer <= 0) {
            e.sprite.setAlpha(1)
            e.sprite.setScale(e.baseScale)
            this.midMovePhase = 'idle'
            this.midPendingPattern = 'warp_slash'
            this.midWindupTimer = 0.38
            this.midAimAng = Math.atan2(host.heroY - e.y, host.heroX - e.x)
          }
          return
        }
        // Smooth lance slide dash with translucent afterimages
        const p = 1 - Math.max(0, this.midMoveTimer / 0.2)
        const ease = 1 - (1 - p) * (1 - p)
        e.x = this.midMoveStartX + (this.midMoveToX - this.midMoveStartX) * ease
        e.y = this.midMoveStartY + (this.midMoveToY - this.midMoveStartY) * ease
        this.midAfterimageCd -= dt
        if (this.midAfterimageCd <= 0) {
          this.midAfterimageCd = 0.055
          const ghost = host.scene.add
            .image(e.x, e.y, e.sprite.texture.key)
            .setOrigin(e.sprite.originX, e.sprite.originY)
            .setScale(e.baseScale)
            .setFlipX(e.sprite.flipX)
            .setTint(0xf43f5e)
            .setAlpha(0.38)
            .setDepth(19)
          host.scene.tweens.add({ targets: ghost, alpha: 0, duration: 190, onComplete: () => ghost.destroy() })
        }
        if (this.midMoveTimer <= 0) {
          this.midMovePhase = 'idle'
          const ang = this.midAimAng
          host.spawnRing(e.x, e.y - 36, 0xf43f5e, 110)
          if (host.spawnSpecialEnemyProj) {
            host.spawnSpecialEnemyProj(e.x, e.y - 42, Math.cos(ang) * 485, Math.sin(ang) * 485, {
              texture: 'proj-sys-wave',
              dmg: 17,
              scale: 0.48,
              radius: 24,
              life: 2.4,
              tint: 0xf43f5e,
            })
          } else {
            host.spawnEnemyOrb(e.x, e.y - 42, Math.cos(ang) * 390, Math.sin(ang) * 390, 16, 0.92)
          }
          castBossF2TearFloor(this.collapseTiles, (s, temp) => this.spawnCollapseTile(s, host, temp), host)
        }
        return
      }

      // Active weapon windup with crisp telegraph
      if (this.midPendingPattern && this.midWindupTimer > 0) {
        this.midWindupTimer -= dt
        const cx = e.x
        const cy = e.y - 44
        if (this.midPendingPattern === 'slash') {
          for (const off of [-0.24, 0, 0.24]) {
            const a = this.midAimAng + off
            host.telegraphGfx.lineStyle(3.5, 0xff3b52, 0.72)
            host.telegraphGfx.lineBetween(cx, cy, cx + Math.cos(a) * 280, cy + Math.sin(a) * 280)
          }
        } else if (this.midPendingPattern === 'warp_slash') {
          host.telegraphGfx.lineStyle(5, 0x38bdf8, 0.75)
          host.telegraphGfx.strokeCircle(cx, cy, 88)
          host.telegraphGfx.lineStyle(4, 0xff3b52, 0.8)
          host.telegraphGfx.lineBetween(cx, cy, cx + Math.cos(this.midAimAng) * 240, cy + Math.sin(this.midAimAng) * 240)
        } else if (this.midPendingPattern === 'lance') {
          host.telegraphGfx.lineStyle(6, 0xf43f5e, 0.82)
          host.telegraphGfx.lineBetween(cx, cy, cx + Math.cos(this.midAimAng) * 520, cy + Math.sin(this.midAimAng) * 520)
        }
        e.sprite.setTint(0xffc9cf)
        if (this.midWindupTimer <= 0) {
          host.restoreEnemyTint(e)
          const pattern = this.midPendingPattern
          const ang = this.midAimAng
          this.midPendingPattern = null
          if (pattern === 'slash') {
            playSound('throw')
            host.shakeCamera(90, 0.0045)
            host.spawnRing(cx, cy, 0xff3b52, 92)
            for (const off of [-0.24, 0, 0.24]) {
              const a = ang + off
              if (host.spawnSpecialEnemyProj) {
                host.spawnSpecialEnemyProj(cx, cy, Math.cos(a) * 425, Math.sin(a) * 425, {
                  texture: 'fx-slash-arc-f6',
                  dmg: 16,
                  scale: 0.42,
                  radius: 26,
                  life: 2.2,
                  tint: 0xff3b52,
                })
              } else {
                host.spawnEnemyOrb(cx, cy, Math.cos(a) * 340, Math.sin(a) * 340, 15, 0.88)
              }
            }
          } else if (pattern === 'warp_slash') {
            playSound('throw')
            host.shakeCamera(110, 0.0055)
            host.spawnRing(cx, cy, 0x38bdf8, 120)
            if (host.spawnSpecialEnemyProj) {
              host.spawnSpecialEnemyProj(cx, cy, Math.cos(ang) * 440, Math.sin(ang) * 440, {
                texture: 'fx-slash-arc-f6',
                dmg: 18,
                scale: 0.5,
                radius: 30,
                life: 2.0,
                tint: 0x38bdf8,
              })
            } else {
              host.spawnEnemyOrb(cx, cy, Math.cos(ang) * 360, Math.sin(ang) * 360, 16, 0.92)
            }
            for (const off of [-0.42, 0.42]) {
              const a = ang + off
              host.spawnEnemyOrb(cx, cy, Math.cos(a) * 310, Math.sin(a) * 310, 13, 0.78)
            }
          } else {
            playSound('dash')
            host.shakeCamera(110, 0.0055)
            host.spawnRing(cx, cy, 0xf43f5e, 92)
            this.midMovePhase = 'dash'
            this.midMoveTimer = 0.2
            this.midAfterimageCd = 0
            this.midMoveStartX = e.x
            this.midMoveStartY = e.y
            this.midMoveToX = Phaser.Math.Clamp(e.x + Math.cos(ang) * 140, ARENA.minX + 60, ARENA.maxX - 60)
            this.midMoveToY = Phaser.Math.Clamp(e.y + Math.sin(ang) * 110, ARENA.minY + 60, ARENA.maxY - 60)
          }
        }
        return
      }

      e.x += (dx / dist) * e.speed * 0.78 * moveMult * dt + e.vx * dt
      e.y += (dy / dist) * e.speed * 0.78 * moveMult * dt + e.vy * dt
      e.attackTimer -= dt
      if (e.attackTimer <= 0) {
        e.patternStep = (e.patternStep + 1) % 3
        if (e.patternStep === 0) {
          e.attackTimer = enraged ? 1.35 : 1.65
          this.midPendingPattern = 'slash'
          this.midWindupTimer = 0.34
          this.midAimAng = Math.atan2(dy, dx)
        } else if (e.patternStep === 1) {
          e.attackTimer = enraged ? 1.3 : 1.6
          host.spawnRing(e.x, e.y - 36, 0x38bdf8, 86)
          let destX = e.x
          let destY = e.y
          if (this.warpPads.length >= 2) {
            const candidates = this.warpPads.filter(
              (wp) => Math.hypot(wp.x - e.x, wp.y - e.y) > 120 && Math.hypot(wp.x - host.heroX, wp.y - host.heroY) > 180
            )
            const pool = candidates.length > 0 ? candidates : this.warpPads
            const pad = pool[Math.floor(Math.random() * pool.length)]
            destX = pad.x
            destY = pad.y
          } else {
            const flankAng = Math.atan2(dy, dx) + (Math.random() > 0.5 ? 1.2 : -1.2)
            destX = Phaser.Math.Clamp(host.heroX - Math.cos(flankAng) * 210, ARENA.minX + 70, ARENA.maxX - 70)
            destY = Phaser.Math.Clamp(host.heroY - Math.sin(flankAng) * 160, ARENA.minY + 70, ARENA.maxY - 70)
          }
          this.midMovePhase = 'warp_out'
          this.midMoveTimer = 0.24
          this.midMoveStartX = e.x
          this.midMoveStartY = e.y
          this.midMoveToX = destX
          this.midMoveToY = destY
        } else {
          e.attackTimer = enraged ? 1.35 : 1.65
          this.midPendingPattern = 'lance'
          this.midWindupTimer = 0.34
          this.midAimAng = Math.atan2(dy, dx)
        }
      }
      return
    }

    // Boss: 허공나루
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
      this.tetherGfx.lineStyle(5, 0xf43f5e, 0.55 + Math.sin(host.nowMs * 0.015) * 0.2)
      this.tetherGfx.strokeCircle(e.x, e.y - 52, 88)
      for (const add of host.enemies) {
        if ((add.kind === 'chain' || add.kind === 'wisp') && add.hp > 0) {
          this.tetherGfx.lineStyle(3.5, 0xf43f5e, 0.45)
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
      const aura = 0.28 + Math.sin(host.nowMs * 0.014) * 0.12
      this.tetherGfx.lineStyle(4, 0xff4d2a, aura)
      this.tetherGfx.strokeCircle(e.x, e.y - 52, 78 + Math.sin(host.nowMs * 0.018) * 5)
      this.tetherDrawn = true
    }

    const speedMult = e.isRage ? 0.8 : 0.68
    e.x += (dx / dist) * e.speed * speedMult * moveMult * dt + e.vx * dt
    e.y += (dy / dist) * e.speed * speedMult * moveMult * dt + e.vy * dt
    e.attackTimer -= dt
    const stage = e.phaseStage ?? 0
    if (stage === 0 && e.hp <= e.maxHp * 0.65) {
      e.phaseStage = 1
      host.startBossMapWipe(e, 'f2_404_pulse', () => {
        castBossF2PlantStake(host)
        for (const sp of FLOOR2_ROOMS[3].bossPhase1Summons ?? []) {
          host.spawnPortalEnemy(sp.kind as SpawnableEnemyKind, sp.x, sp.y, sp.elite)
        }
      })
    } else if (stage === 1 && e.hp <= e.maxHp * 0.3 && !host.bossWipe && !host.raidMechanicActive) {
      e.phaseStage = 2
      e.isRage = true
      e.sprite.setTexture('boss-f2-rage')
      e.eyeGlow.setTint(0xff4d2a).setScale(1.32).setAlpha(0.95)
      host.triggerHitstop(0.06)
      host.shakeCamera(240, 0.011)
      host.spawnLightFlash(e.x, e.y - 68, 0xff4d2a, 3.5, 280)
      host.spawnRing(e.x, e.y - 52, 0xf43f5e, 220)
      host.setNotice('🔥 허공나루 [광폭]!', 2.0)
      host.startKeySequenceGimmick({
        title: '연결 복구 — 끊어지기 전에 입력하라!',
        length: 4,
        durationSec: 3.8,
        onSuccess: () => {
          host.clearEnemyProjectiles()
          e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.08))
          e.groggyTimer = 2.2
          host.spawnRing(e.x, e.y - 52, 0x4ade80, 220)
          host.spawnHealOrb?.(e.x, e.y + 48, 14, 18)
          host.setBossBanner('⚡ 링크 복구! 2.2초 그로기!', 2.0)
          playSound('clear')
        },
        onFail: () => {
          host.damageHero(26)
          host.spawnShockwaveRing(e.x, e.y - 16, 620, 360, 22, 0xf43f5e)
          castBossF2PlantStake(host)
          for (const sp of FLOOR2_ROOMS[3].bossPhase2Summons ?? []) {
            host.spawnPortalEnemy(sp.kind as SpawnableEnemyKind, sp.x, sp.y, sp.elite)
          }
          host.setBossBanner('연결 복구 실패! 404 단절 충격파!', 2.0)
        },
      })
      return
    }
    if (e.attackTimer <= 0 && !host.bossWipe) {
      const cdMult = e.isRage ? 0.84 : 1.0
      e.patternStep = (e.patternStep + 1) % 3
      if (e.patternStep === 0) {
        e.attackTimer = 1.85 * cdMult
        castBossF2ChainVolley(e, dx, dy, host)
      } else if (e.patternStep === 1) {
        e.attackTimer = 1.75 * cdMult
        castBossF2TearFloor(this.collapseTiles, (spec, temp) => this.spawnCollapseTile(spec, host, temp), host)
      } else {
        e.attackTimer = 2.0 * cdMult
        if (host.bossBarrierCooldown <= 0 && !invState.invulnerable) {
          castBossF2PlantStake(host)
        } else {
          castBossF2TearFloor(this.collapseTiles, (spec, temp) => this.spawnCollapseTile(spec, host, temp), host)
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
      (e.kind === 'midboss-f2' && host.enemies.some((o) => o.kind === 'stake' && o.hp > 0)) ||
      (e.kind === 'boss-f2' &&
        (host.bossWipe?.boss === e ||
          getBossInvulnerabilityState(e.kind, host.enemies, host.pendingPortalCount).invulnerable))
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

  getBossMeta(boss: EnemyEntity, host: ArenaHost): BossHudMeta | null {
    if (boss.kind === 'midboss-f2') {
      const hasStake = host.enemies.some((o) => o.kind === 'stake' && o.hp > 0)
      return {
        name: "끊긴 다리 '게이트웨이 지킴이' [중간보스]",
        invulnerable: hasStake,
        status: hasStake ? '연결된 말뚝 파괴 먼저!' : '302 워프 이동 주의!',
      }
    }
    if (boss.kind !== 'boss-f2') return null
    const name = boss.isRage ? "단절판관 '허공나루' [광폭]" : "단절판관 '허공나루'"
    if (host.bossWipe && host.bossWipe.boss === boss) {
      return { name, invulnerable: true, status: '⚠️ 대파동 시전 — 기둥 뒤로 엄폐!' }
    }
    const invState = getBossInvulnerabilityState(boss.kind, host.enemies, host.pendingPortalCount)
    if (invState.invulnerable) {
      return { name, invulnerable: true, status: `🔒 ${invState.reason} (${invState.remainingLinks})` }
    }
    if ((boss.groggyTimer ?? 0) > 0) {
      return { name, invulnerable: false, status: '⚡ 결계 붕괴 · 그로기! (피해 1.35배)' }
    }
    if (boss.isRage) {
      return { name, invulnerable: false, status: '🔥 과열 광폭화 — 사슬 탄막·바닥 붕괴 가속!' }
    }
    return { name, invulnerable: false, status: null }
  }

  clear(): void {
    for (const ct of this.collapseTiles) ct.sprite.destroy()
    this.collapseTiles = []
    for (const wp of this.warpPads) {
      wp.sprite.destroy()
      wp.glow.destroy()
      wp.ring.destroy()
    }
    this.warpPads = []
    if (this.warpLinkDrawn) {
      this.warpLinkGfx?.clear()
      this.warpLinkDrawn = false
    }
    if (this.tetherDrawn) {
      this.tetherGfx?.clear()
      this.tetherDrawn = false
    }
    for (const tm of this.activeTimers) tm.remove(false)
    this.activeTimers = []
    this.midWindupTimer = 0
    this.midPendingPattern = null
    this.midMovePhase = 'idle'
    this.midMoveTimer = 0
    this.activeBossF2 = null
  }

  destroy(): void {
    this.clear()
    this.warpLinkGfx?.destroy()
    this.warpLinkGfx = undefined
    this.tetherGfx?.destroy()
    this.tetherGfx = undefined
  }

  private spawnCollapseTile(spec: CollapseTileSpec, host: ArenaHost, temp = false): CollapseTileEntity {
    const sprite = host.scene.add
      .image(spec.x, spec.y, 'tile-collapse-f2')
      .setDepth(5)
      .setDisplaySize(spec.size, spec.size * 0.86)
    const entity: CollapseTileEntity = {
      sprite,
      x: spec.x,
      y: spec.y,
      size: spec.size,
      state: 'intact',
      timer: 0,
      temp,
    }
    this.collapseTiles.push(entity)
    return entity
  }

  private spawnWarpPair(spec: WarpPairSpec, host: ArenaHost): void {
    const makePad = (suffix: string, x: number, y: number, tx: number, ty: number): WarpPadEntity => {
      const sprite = host.scene.add
        .image(x, y, 'tile-warp-f2')
        .setDepth(5)
        .setDisplaySize(spec.radius * 2.15, spec.radius * 1.72)
      const glow = host.scene.add
        .image(x, y, 'fx-glow')
        .setDepth(4)
        .setBlendMode(Phaser.BlendModes.ADD)
        .setTint(spec.color)
        .setScale(1.15, 0.85)
        .setAlpha(0.32)
      const ring = host.scene.add.graphics().setDepth(6)
      const pad: WarpPadEntity = {
        id: `${spec.id}-${suffix}`,
        pairId: spec.id,
        sprite,
        glow,
        ring,
        x,
        y,
        radius: spec.radius,
        color: spec.color,
        targetX: tx,
        targetY: ty,
        cooldown: 0,
        cooldownMax: 3.5,
      }
      this.warpPads.push(pad)
      return pad
    }
    makePad('a', spec.ax, spec.ay, spec.bx, spec.by)
    makePad('b', spec.bx, spec.by, spec.ax, spec.ay)
  }

  private updateCollapseTiles(dt: number, host: ArenaHost): void {
    for (let i = this.collapseTiles.length - 1; i >= 0; i--) {
      const ct = this.collapseTiles[i]
      const halfX = ct.size * 0.44
      const halfY = ct.size * 0.36
      const heroOn = Math.abs(host.heroX - ct.x) <= halfX && Math.abs(host.heroY - ct.y) <= halfY

      if (ct.state === 'intact') {
        ct.sprite.setPosition(ct.x, ct.y)
        if (heroOn && host.dashTimer <= 0) {
          ct.state = 'cracking'
          ct.timer = 0.85
          ct.sprite.setTexture('tile-collapse-f2-cracked')
          host.spawnRing(ct.x, ct.y, 0xe63946, ct.size * 0.52)
        }
      } else if (ct.state === 'cracking') {
        ct.timer -= dt
        const jitter = Math.sin(host.nowMs * 0.08) * 3
        ct.sprite.setPosition(ct.x + jitter, ct.y)
        if (ct.timer <= 0) {
          ct.state = 'hole'
          ct.timer = ct.temp ? 3.2 : 4.5
          ct.sprite.setPosition(ct.x, ct.y)
          ct.sprite.setTexture('tile-collapse-f2-hole')
          host.spawnRing(ct.x, ct.y, 0x9b1c26, ct.size * 0.65)
          host.shakeCamera(70, 0.003)
        }
      } else {
        ct.timer -= dt
        if (heroOn && host.dashTimer <= 0) {
          host.damageHero(14)
          host.spawnFloatingText(host.heroX, host.heroY - 56, '발판 추락!', '#ff6b74', 650)
          const dx = WORLD_W / 2 - host.heroX
          const dy = 670 - host.heroY
          const d = Math.hypot(dx, dy) || 1
          host.setHeroPos(host.heroX + (dx / d) * 64, host.heroY + (dy / d) * 48)
        }
        if (ct.timer <= 0) {
          if (ct.temp) {
            ct.sprite.destroy()
            this.collapseTiles.splice(i, 1)
          } else {
            ct.state = 'intact'
            ct.sprite.setTexture('tile-collapse-f2')
            host.spawnRing(ct.x, ct.y, 0xf59e0b, ct.size * 0.45)
          }
        }
      }
    }
  }

  private updateWarpPads(dt: number, host: ArenaHost): void {
    if (this.warpPads.length === 0) {
      if (this.warpLinkDrawn) {
        this.warpLinkGfx?.clear()
        this.warpLinkDrawn = false
      }
      return
    }
    this.warpLinkGfx?.clear()
    this.warpLinkDrawn = true
    for (const wp of this.warpPads) {
      if (wp.cooldown > 0) wp.cooldown = Math.max(0, wp.cooldown - dt)
      const ready = wp.cooldown <= 0
      const stateChanged = wp.lastReady !== ready
      if (stateChanged) {
        wp.lastReady = ready
        wp.sprite.setTexture(ready ? 'tile-warp-f2' : 'tile-warp-f2-active')
      }
      wp.glow.setAlpha(ready ? 0.25 + Math.sin(host.nowMs * 0.006) * 0.08 : 0.03)
      if (!ready || stateChanged) {
        wp.ring.clear()
        if (ready) {
          wp.ring.lineStyle(2.5, wp.color, 0.68)
          wp.ring.strokeEllipse(wp.x, wp.y, wp.radius * 1.95, wp.radius * 1.48)
        } else {
          const pct = 1 - wp.cooldown / wp.cooldownMax
          wp.ring.lineStyle(2, 0x52525b, 0.5)
          wp.ring.strokeEllipse(wp.x, wp.y, wp.radius * 1.85, wp.radius * 1.4)
          wp.ring.lineStyle(2.5, wp.color, 0.45)
          wp.ring.beginPath()
          wp.ring.arc(wp.x, wp.y, wp.radius * 0.72, -Math.PI / 2, -Math.PI / 2 + Math.PI * 2 * pct)
          wp.ring.strokePath()
        }
      }

      if (wp.id.endsWith('-a') && this.warpLinkGfx) {
        this.warpLinkGfx.lineStyle(2, wp.color, ready ? 0.16 : 0.05)
        this.warpLinkGfx.lineBetween(wp.x, wp.y, wp.targetX, wp.targetY)
      }

      if (ready && Math.hypot(host.heroX - wp.x, host.heroY - wp.y) <= wp.radius * 0.72) {
        const partner = this.warpPads.find((p) => p.pairId === wp.pairId && p.id !== wp.id)
        host.spawnRing(wp.x, wp.y, wp.color, 95)
        host.spawnLightFlash(wp.x, wp.y, wp.color, 1.8, 180)
        host.setHeroPos(wp.targetX, wp.targetY)
        host.grantIFrame(0.35)
        host.grantWarpHaste(1.6)
        host.spawnFloatingText(host.heroX, host.heroY - 58, '302 가속!', '#38bdf8', 750)
        playSound('dash')
        host.spawnRing(host.heroX, host.heroY, wp.color, 110)
        host.spawnLightFlash(host.heroX, host.heroY, wp.color, 2.0, 220)
        wp.cooldown = wp.cooldownMax
        if (partner) partner.cooldown = partner.cooldownMax
      }
    }
  }
}
