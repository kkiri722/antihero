import Phaser from 'phaser'
import type { ArenaHost, EnemyEntity, ProjEntity } from '../arenaTypes.ts'
import { segmentsIntersect } from '../combat/combatGeometry.ts'
import { ENEMY_ROLES } from '../enemyBehavior.ts'
import { FLOOR8_ANCHORS, FLOOR8_ROOMS, clampToFloor8Bounds } from '../floor8Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, EnemyDamageResult, FloorController } from './FloorController.ts'

interface AnchorEntity {
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  x: number
  y: number
  alive: boolean
}

interface LeakPuddle {
  sprite: Phaser.GameObjects.Image
  x: number
  y: number
  radius: number
  life: number
  maxLife: number
  tickCd: number
}

interface ZombieCoreEntity {
  sprite: Phaser.GameObjects.Image
  glow: Phaser.GameObjects.Image
  label: Phaser.GameObjects.Text
  x: number
  y: number
  vx: number
  vy: number
  state: 'waiting' | 'launched'
  reviveTimer: number
  maxReviveTimer: number
  life: number
  hitIds: Set<number>
}

export class Floor8Controller implements FloorController {
  readonly floor = 8
  readonly ownedEnemyKinds = ['zombie8', 'leak8', 'boss-f8'] as const
  readonly theme = {
    fogFill: 0x061012,
    fogAlpha: 0.34,
    groundMistTint: 0x134e4a,
    mistTint: 0x2dd4bf,
    entryRingTint: 0x22d3ee,
  } as const

  private roomIndex = 0
  private anchors: AnchorEntity[] = []
  private puddles: LeakPuddle[] = []
  private cores: ZombieCoreEntity[] = []
  private tetherGfx?: Phaser.GameObjects.Graphics
  private bossRushGfx?: Phaser.GameObjects.Graphics
  private rageAura?: Phaser.GameObjects.Image
  private prevHeroX = 1024
  private prevHeroY = 890
  private relinkTimer = 0
  private chainRegenTick = 0
  private bossRushPhase: 'idle' | 'telegraph' | 'rush' = 'idle'
  private bossRushTimer = 0
  private bossRushDirX = 0
  private bossRushDirY = 1
  private bossRushHitHero = false
  private auraPulse = 0
  private coreKickCooldown = 0
  private qteTriggered = false
  private bossWasteDelayTimers: Phaser.Time.TimerEvent[] = []

  preload(scene: Phaser.Scene): void {
    scene.load.image('mob-zombie-f8', '/game/sprites/mob-zombie-f8.webp')
    scene.load.image('mob-leak-f8', '/game/sprites/mob-leak-f8.webp')
    scene.load.image('boss-f8', '/game/sprites/boss-f8.webp')
    scene.load.image('boss-f8-rage', '/game/sprites/boss-f8-rage.webp')
    scene.load.image('prop-anchor-f8', '/game/props/prop-anchor-f8.webp')
    scene.load.image('fx-zombie-core-f8', '/game/fx/fx-zombie-core-f8.webp')
    scene.load.image('proj-lance-f8', '/game/fx/proj-lance-f8.webp')
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    this.clear()
    this.roomIndex = roomIndexInFloor
    this.tetherGfx = host.scene.add.graphics().setDepth(17)
    this.bossRushGfx = host.scene.add.graphics().setDepth(14)
    this.prevHeroX = host.heroX
    this.prevHeroY = host.heroY
    this.relinkTimer = 0
    this.bossRushPhase = 'idle'
    this.bossRushTimer = 0
    this.coreKickCooldown = 0

    if (roomIndexInFloor === 1) {
      for (const spec of FLOOR8_ANCHORS) {
        const glow = host.scene.add
          .image(spec.x, spec.y - 34, 'fx-glow')
          .setDepth(18)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff2a3c)
          .setScale(1.1)
          .setAlpha(0.32)
        const sprite = host.scene.add
          .image(spec.x, spec.y, 'prop-anchor-f8')
          .setOrigin(0.5, 0.9)
          .setScale(0.42)
          .setDepth(20 + spec.y * 0.01)
        this.anchors.push({ sprite, glow, x: spec.x, y: spec.y, alive: true })
      }
      host.setBossBanner('댕글링 포인터 — [SPACE]로 사슬 절단!', 2.2)
      playSound('gong')
    } else {
      host.setBossBanner('좀비 사망 → 코어 드롭! 가까이서 [F] 투척 (방치 시 부활)', 3.0)
      playSound('gong')
    }
  }

  clampBounds(x: number, y: number, r: number): { x: number; y: number } {
    return clampToFloor8Bounds(x, y, r, this.roomIndex)
  }

  update(dt: number, nowSec: number, host: ArenaHost): void {
    if (host.runEnded || host.roomPaused || host.floorIntroPaused) return

    this.auraPulse += dt * 5.0
    this.coreKickCooldown = Math.max(0, this.coreKickCooldown - dt)
    const boss = host.enemies.find((e) => e.kind === 'boss-f8' && e.hp > 0)

    if (this.rageAura) {
      if (boss && boss.isRage) {
        const s = 2.3 + Math.sin(this.auraPulse) * 0.24
        this.rageAura.setPosition(boss.x, boss.y - 60).setScale(s).setAlpha(0.3 + Math.sin(this.auraPulse * 1.4) * 0.1)
      } else {
        this.rageAura.setAlpha(0)
      }
    }

    this.updateAnchorsAndChains(dt, nowSec, host, boss)
    this.updatePuddles(dt, host)
    this.updateZombieCores(dt, nowSec, host, boss)
    this.updateBossRush(dt, host, boss)

    this.prevHeroX = host.heroX
    this.prevHeroY = host.heroY
  }

  private getAliveAnchorCount(): number {
    let n = 0
    for (const a of this.anchors) if (a.alive) n += 1
    return n
  }

  private updateAnchorsAndChains(dt: number, nowSec: number, host: ArenaHost, boss?: EnemyEntity): void {
    const tg = this.tetherGfx
    if (tg) tg.clear()
    if (this.roomIndex !== 1 || !boss || this.anchors.length === 0) return

    const aliveCount = this.getAliveAnchorCount()
    if (aliveCount === 0) {
      this.relinkTimer -= dt
      if (this.relinkTimer <= 0) {
        for (const a of this.anchors) {
          a.alive = true
          a.sprite.clearTint().setAlpha(1)
          a.glow.setTint(0xff2a3c).setAlpha(0.34)
        }
        host.spawnRing(boss.x, boss.y - 52, 0xff2a3c, 190)
        host.setBossBanner('🔗 사슬 재연결! [SPACE] 절단!', 2.0)
        playSound('gong')
      }
      return
    }

    // Slow HP regen while chains remain attached
    this.chainRegenTick += dt
    if (this.chainRegenTick >= 0.5) {
      this.chainRegenTick = 0
      boss.hp = Math.min(boss.maxHp, boss.hp + 8)
    }

    const bx = boss.x
    const by = boss.y - 44
    const pulse = 0.55 + Math.sin(nowSec * 14) * 0.3

    for (const a of this.anchors) {
      if (!a.alive) continue
      const ax = a.x
      const ay = a.y - 28
      a.glow.setAlpha(0.28 + Math.sin(nowSec * 8 + ax) * 0.1)

      if (tg) {
        tg.lineStyle(11, 0xff2a3c, pulse * 0.28)
        tg.lineBetween(bx, by, ax, ay)
        tg.lineStyle(3.5, 0xfde047, pulse * 0.85)
        tg.lineBetween(bx, by, ax, ay)
      }

      // SPACE dash slice across chain line (segment intersection prevents tunneling!)
      if (
        host.dashTimer > 0 &&
        segmentsIntersect(this.prevHeroX, this.prevHeroY - 18, host.heroX, host.heroY - 18, bx, by, ax, ay)
      ) {
        a.alive = false
        a.sprite.setTint(0x52525b).setAlpha(0.45)
        a.glow.setAlpha(0)
        const mx = (bx + ax) * 0.5
        const my = (by + ay) * 0.5
        host.triggerHitstop(0.1)
        host.shakeCamera(160, 0.01)
        host.spawnLightFlash(mx, my, 0x22d3ee, 2.5, 240)
        host.spawnRing(mx, my, 0x22d3ee, 110)
        boss.hp = Math.max(1, boss.hp - Math.round(boss.maxHp * 0.05))
        const left = this.getAliveAnchorCount()
        if (left === 0) {
          this.relinkTimer = 13.5
          boss.groggyTimer = 3.6
          boss.attackTimer = 3.8
          this.bossRushPhase = 'idle'
          host.clearEnemyProjectiles()
          const burst = Math.round(boss.maxHp * 0.12)
          boss.hp = Math.max(1, boss.hp - burst)
          host.spawnLightFlash(boss.x, boss.y - 54, 0xfde047, 3.4, 380)
          host.spawnRing(boss.x, boss.y - 54, 0x22d3ee, 250)
          host.spawnHealOrb?.(boss.x, boss.y + 52, 18, 18)
          host.setBossBanner(`✂ 사슬 절단! 3.6초 그로기 (-${burst})!`, 2.2)
          playSound('clear')
          playSound('gong')
        } else {
          host.spawnFloatingText(mx, my - 30, `사슬 절단! (${3 - left}/3)`, '#22d3ee', 720)
          playSound('clear')
        }
      }
    }
  }

  private spawnLeakPuddle(x: number, y: number, host: ArenaHost): void {
    if (this.puddles.length >= 10) return
    const sprite = host.scene.add
      .image(x, y, 'fx-glow')
      .setDepth(8)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x14b8a6)
      .setScale(1.15, 0.78)
      .setAlpha(0.32)
    this.puddles.push({ sprite, x, y, radius: 62, life: 5.5, maxLife: 5.5, tickCd: 0 })
  }

  private updatePuddles(dt: number, host: ArenaHost): void {
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const pd = this.puddles[i]
      pd.life -= dt
      pd.tickCd = Math.max(0, pd.tickCd - dt)
      pd.sprite.setAlpha(Math.min(0.32, (pd.life / 1.2) * 0.32))
      if (pd.life <= 0) {
        pd.sprite.destroy()
        this.puddles.splice(i, 1)
        continue
      }
      if (host.dashTimer <= 0 && pd.tickCd <= 0 && Math.hypot(host.heroX - pd.x, host.heroY - pd.y) <= pd.radius) {
        pd.tickCd = 0.75
        host.damageHero(6)
        host.spawnFloatingText(host.heroX, host.heroY - 56, '메모리 누수!', '#2dd4bf', 480)
      }
    }
  }

  private purgePuddlesNear(x: number, y: number, radius: number, host: ArenaHost): void {
    for (let i = this.puddles.length - 1; i >= 0; i--) {
      const pd = this.puddles[i]
      if (Math.hypot(pd.x - x, pd.y - y) <= radius) {
        host.spawnRing(pd.x, pd.y, 0x22d3ee, 52)
        pd.sprite.destroy()
        this.puddles.splice(i, 1)
      }
    }
  }

  private spawnZombieCore(x: number, y: number, host: ArenaHost): void {
    if (this.cores.length >= 6) return
    const glow = host.scene.add
      .image(x, y - 16, 'fx-glow')
      .setDepth(19)
      .setBlendMode(Phaser.BlendModes.ADD)
      .setTint(0x22d3ee)
      .setScale(0.76)
      .setAlpha(0.42)
    const sprite = host.scene.add
      .image(x, y - 16, 'fx-zombie-core-f8')
      .setDepth(21)
      .setScale(0.36)
    const label = host.scene.add
      .text(x, y - 48, '[F] GC 투척', {
        fontFamily: 'Space Grotesk, Noto Sans KR, sans-serif',
        fontSize: '12px',
        fontStyle: 'bold',
        color: '#67e8f9',
        stroke: '#05080d',
        strokeThickness: 3,
      })
      .setOrigin(0.5)
      .setDepth(35)
    this.cores.push({
      sprite,
      glow,
      label,
      x,
      y,
      vx: 0,
      vy: 0,
      state: 'waiting',
      reviveTimer: 3.2,
      maxReviveTimer: 3.2,
      life: 6.0,
      hitIds: new Set(),
    })
  }

  private updateZombieCores(dt: number, nowSec: number, host: ArenaHost, boss?: EnemyEntity): void {
    const tg = this.tetherGfx
    if (tg && this.roomIndex !== 1) tg.clear()
    for (let i = this.cores.length - 1; i >= 0; i--) {
      const c = this.cores[i]
      if (c.state === 'waiting') {
        c.reviveTimer -= dt
        const bob = Math.sin(nowSec * 9 + i) * 3
        c.sprite.setPosition(c.x, c.y - 16 + bob)
        c.glow.setPosition(c.x, c.y - 16 + bob)
        const urgent = c.reviveTimer < 1.1
        const inRange = Math.hypot(host.heroX - c.x, host.heroY - c.y) <= 135
        c.glow
          .setTint(inRange ? 0xfde047 : urgent ? 0xff4d5a : 0x22d3ee)
          .setAlpha(inRange ? 0.65 : urgent ? 0.58 + Math.sin(nowSec * 22) * 0.25 : 0.42)
        c.label
          .setPosition(c.x, c.y - 48 + bob)
          .setText(inRange ? `[F] 투척! (${Math.max(0, c.reviveTimer).toFixed(1)}s)` : urgent ? `부활 ${Math.max(0, c.reviveTimer).toFixed(1)}s!` : `코어 ${Math.max(0, c.reviveTimer).toFixed(1)}s`)
          .setColor(inRange ? '#fde047' : urgent ? '#ff6b74' : '#67e8f9')
        if (tg) {
          const pct = Math.max(0, c.reviveTimer / c.maxReviveTimer)
          tg.lineStyle(inRange ? 3 : 2, inRange ? 0xfde047 : urgent ? 0xff4d5a : 0x22d3ee, inRange ? 0.9 : 0.55)
          tg.strokeCircle(c.x, c.y - 16 + bob, 20 + pct * 22)
        }

        // Core throw is handled via onCounterKey so it never conflicts with Act 2 Zero-Day Parry!
        if (c.reviveTimer <= 0) {
          const rx = c.x
          const ry = c.y
          c.sprite.destroy()
          c.glow.destroy()
          c.label.destroy()
          this.cores.splice(i, 1)
          // Revive a half-HP zombie process unless killed by player F GC throw!
          const before = new Set(host.enemies.map((e) => e.id))
          host.spawnEnemy('zombie8', rx, ry, false)
          const revived = host.enemies.find((e) => !before.has(e.id) && e.kind === 'zombie8')
          if (revived) {
            revived.hp = Math.max(1, Math.round(revived.maxHp * 0.5))
          }
          host.spawnRing(rx, ry - 12, 0x2dd4bf, 54)
        }
        continue
      }

      // Launched GC core flies fast, purges leaking puddles, deals big damage to enemies/boss
      c.life -= dt
      c.x += c.vx * dt
      c.y += c.vy * dt
      c.sprite.setPosition(c.x, c.y - 16).setRotation(nowSec * 14)
      c.glow.setPosition(c.x, c.y - 16)
      this.purgePuddlesNear(c.x, c.y, 92, host)

      let consumed = false
      for (const e of [...host.enemies]) {
        if (e.hp <= 0 || c.hitIds.has(e.id)) continue
        if (Math.hypot(e.x - c.x, e.y - 28 - (c.y - 16)) <= e.radius + 34) {
          c.hitIds.add(e.id)
          if (e.kind === 'boss-f8') {
            const gimmickMult = host.getAct2GimmickDmgMult?.() ?? 1
            const bonus = Math.round(e.maxHp * 0.07 * gimmickMult)
            e.hp = Math.max(1, e.hp - bonus)
            this.purgePuddlesNear(e.x, e.y, 260, host)
            host.triggerHitstop(0.1)
            host.shakeCamera(200, 0.011)
            host.spawnLightFlash(e.x, e.y - 44, 0x22d3ee, 2.8, 280)
            host.spawnRing(e.x, e.y - 44, 0x22d3ee, 150)
            host.spawnFloatingText(e.x, e.y - 115, `GC 명중! -${bonus}`, '#22d3ee', 900)
            consumed = true
            break
          }
          host.damageEnemy?.(e, 260, c.vx * 0.25, c.vy * 0.25)
          host.spawnRing(e.x, e.y - 24, 0x22d3ee, 140)
          host.spawnFloatingText(e.x, e.y - 52, 'GC -260!', '#22d3ee', 580)
          for (const other of [...host.enemies]) {
            if (other.id === e.id || other.hp <= 0 || other.kind === 'boss-f8') continue
            if (Math.hypot(other.x - e.x, other.y - e.y) <= 140 + other.radius) {
              host.damageEnemy?.(other, 160, (other.x - e.x) * 1.4, (other.y - e.y) * 1.4)
            }
          }
        }
      }

      if (consumed || c.life <= 0) {
        c.sprite.destroy()
        c.glow.destroy()
        c.label.destroy()
        this.cores.splice(i, 1)
      }
    }
  }

  private updateBossRush(dt: number, host: ArenaHost, boss?: EnemyEntity): void {
    const g = this.bossRushGfx
    if (g) g.clear()
    if (!boss || this.bossRushPhase === 'idle') return
    if ((boss.groggyTimer ?? 0) > 0) {
      this.bossRushPhase = 'idle'
      return
    }
    this.bossRushTimer -= dt

    if (this.bossRushPhase === 'telegraph') {
      if (g) {
        const len = 540
        g.lineStyle(18, 0xff2a3c, 0.16)
        g.lineBetween(boss.x, boss.y - 24, boss.x + this.bossRushDirX * len, boss.y - 24 + this.bossRushDirY * len)
        g.lineStyle(3, 0xfde047, 0.78)
        g.lineBetween(boss.x, boss.y - 24, boss.x + this.bossRushDirX * len, boss.y - 24 + this.bossRushDirY * len)
      }
      if (this.bossRushTimer <= 0) {
        this.bossRushPhase = 'rush'
        this.bossRushTimer = 0.42
        this.bossRushHitHero = false
        host.shakeCamera(150, 0.009)
        playSound('gong')
      }
      return
    }

    // Active runaway pointer lance rush
    const spd = boss.isRage ? 720 : 610
    boss.x += this.bossRushDirX * spd * dt
    boss.y += this.bossRushDirY * spd * dt
    const cl = clampToFloor8Bounds(boss.x, boss.y, boss.radius, this.roomIndex)
    boss.x = cl.x
    boss.y = cl.y
    if (!this.bossRushHitHero && host.dashTimer <= 0 && Math.hypot(host.heroX - boss.x, host.heroY - boss.y) <= boss.radius + 26) {
      this.bossRushHitHero = true
      host.damageHero(boss.isRage ? 28 : 22)
    }
    if (this.bossRushTimer <= 0) {
      this.bossRushPhase = 'idle'
      boss.attackTimer = boss.isRage ? 1.15 : 1.45
    }
  }

  private launchPointerLanceOrb(boss: EnemyEntity, host: ArenaHost): void {
    host.spawnRing(boss.x, boss.y - 54, 0xff2a3c, 120)
    playSound('moktak')
    const t = host.scene.time.delayedCall(460, () => {
      if (host.runEnded || host.roomPaused || host.floorIntroPaused || boss.hp <= 0) return
      const ang = Math.atan2(host.heroY - 24 - (boss.y - 48), host.heroX - boss.x)
      const spd = boss.isRage ? 420 : 375
      if (host.spawnSpecialEnemyProj) {
        host.spawnSpecialEnemyProj(boss.x, boss.y - 48, Math.cos(ang) * spd, Math.sin(ang) * spd, {
          texture: 'proj-lance-f8',
          dmg: 22,
          scale: 0.42,
          radius: 24,
          life: 4.5,
          isParryTarget: true,
          spinRate: 0,
        })
      } else {
        host.spawnEnemyOrb(boss.x, boss.y - 48, Math.cos(ang) * spd, Math.sin(ang) * spd, 22, 1.0)
      }
      host.spawnFloatingText(boss.x, boss.y - 125, '[F] 반사!', '#ff6b6b', 720)
    })
    this.bossWasteDelayTimers.push(t)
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
    if (e.kind === 'zombie8') {
      const nx = dx / (dist || 1)
      const ny = dy / (dist || 1)
      e.x += (nx * e.speed * moveMult + e.vx) * dt
      e.y += (ny * e.speed * moveMult + e.vy) * dt
      const cl = clampToFloor8Bounds(e.x, e.y, e.radius, this.roomIndex)
      e.x = cl.x
      e.y = cl.y
      return
    }

    if (e.kind === 'leak8') {
      const nx = dx / (dist || 1)
      const ny = dy / (dist || 1)
      e.x += (nx * e.speed * moveMult + e.vx) * dt
      e.y += (ny * e.speed * moveMult + e.vy) * dt
      const cl = clampToFloor8Bounds(e.x, e.y, e.radius, this.roomIndex)
      e.x = cl.x
      e.y = cl.y
      e.attackTimer -= dt
      if (e.attackTimer <= 0) {
        e.attackTimer = ENEMY_ROLES.leak8.dropCooldownSec
        this.spawnLeakPuddle(e.x, e.y, host)
      }
      return
    }

    if (e.kind !== 'boss-f8') return
    if ((e.groggyTimer ?? 0) > 0) {
      e.groggyTimer = Math.max(0, (e.groggyTimer ?? 0) - dt)
      e.sprite.setTint(0xffe066)
      if (e.groggyTimer <= 0) host.restoreEnemyTint(e)
      return
    }
    if (this.bossRushPhase !== 'idle') return

    const hpRatio = e.hp / e.maxHp
    if (!e.isRage && !this.qteTriggered && hpRatio <= 0.35 && !host.raidMechanicActive) {
      this.qteTriggered = true
      e.isRage = true
      e.speed = 122
      e.sprite.setTexture('boss-f8-rage')
      host.triggerHitstop(0.06)
      host.shakeCamera(300, 0.014)
      host.spawnLightFlash(e.x, e.y - 68, 0xff2a3c, 3.4, 420)
      host.spawnRing(e.x, e.y - 68, 0xff2a3c, 260)
      host.setBossBanner('🔥 댕글링 포인터 [폭주]!', 2.2)
      playSound('gong')
      if (!this.rageAura) {
        this.rageAura = host.scene.add
          .image(e.x, e.y - 60, 'fx-glow')
          .setDepth(18)
          .setBlendMode(Phaser.BlendModes.ADD)
          .setTint(0xff2a3c)
          .setScale(2.3)
          .setAlpha(0.32)
      }
      host.startKeySequenceGimmick({
        title: '메모리 해제 — 폭주하기 전에 차단하라!',
        length: 5,
        durationSec: 3.9,
        onSuccess: () => {
          host.clearEnemyProjectiles()
          e.hp = Math.max(1, e.hp - Math.round(e.maxHp * 0.08))
          e.groggyTimer = 2.4
          host.spawnLightFlash(e.x, e.y - 54, 0x22d3ee, 3.0, 280)
          host.spawnRing(e.x, e.y - 54, 0x22d3ee, 240)
          host.spawnHealOrb?.(e.x, e.y + 52, 18, 18)
          host.setBossBanner('⚡ 해제 성공! 폭주 차단 + 2.4초 그로기!', 2.2)
          playSound('clear')
        },
        onFail: () => {
          host.damageHero(28)
          host.spawnRing(e.x, e.y - 16, 0xff2a3c, 180)
          this.spawnLeakPuddle(host.heroX, host.heroY, host)
          const spec = FLOOR8_ROOMS[this.roomIndex]
          if (spec?.bossRageSummons) {
            for (const s of spec.bossRageSummons) {
              host.spawnPortalEnemy(s.kind, s.x, s.y, s.elite)
            }
          }
          host.setBossBanner('해제 실패! 메모리 누수 폭주!', 2.2)
        },
      })
      return
    }

    if (dist > 220) {
      e.x += (dx / (dist || 1)) * e.speed * moveMult * dt
      e.y += (dy / (dist || 1)) * e.speed * moveMult * dt
    } else {
      e.x += (-dy / (dist || 1)) * e.orbitDir * e.speed * 0.45 * dt
      e.y += (dx / (dist || 1)) * e.orbitDir * e.speed * 0.45 * dt
    }
    const cl = clampToFloor8Bounds(e.x, e.y, e.radius, this.roomIndex)
    e.x = cl.x
    e.y = cl.y

    e.attackTimer -= dt
    if (e.attackTimer > 0) return

    const step = e.patternStep % 4
    e.patternStep += 1
    e.attackTimer = e.isRage ? 1.5 : 1.85

    if (step === 0) {
      // Fan barrage
      const baseAng = Math.atan2(host.heroY - 22 - (e.y - 48), host.heroX - e.x)
      const count = e.isRage ? 9 : 7
      const mid = (count - 1) / 2
      for (let i = 0; i < count; i++) {
        const ang = baseAng + (i - mid) * 0.16
        const useWave = i === mid || (e.isRage && Math.abs(i - mid) === 2)
        if (useWave && host.spawnSpecialEnemyProj) {
          host.spawnSpecialEnemyProj(e.x, e.y - 48, Math.cos(ang) * 380, Math.sin(ang) * 380, {
            texture: 'proj-sys-wave',
            dmg: 18,
            scale: 0.46,
            radius: 22,
            life: 2.8,
          })
        } else {
          host.spawnEnemyOrb(e.x, e.y - 48, Math.cos(ang) * 335, Math.sin(ang) * 335, 16, 0.85)
        }
      }
      host.spawnRing(e.x, e.y - 48, 0xff4d5a, 120)
    } else if (step === 1) {
      // Parryable crimson pointer lance orb
      this.launchPointerLanceOrb(e, host)
    } else if (step === 2) {
      // Telegraphed runaway pointer dash
      const len = Math.hypot(dx, dy) || 1
      this.bossRushDirX = dx / len
      this.bossRushDirY = dy / len
      this.bossRushPhase = 'telegraph'
      this.bossRushTimer = host.getAct2TelegraphDuration ? host.getAct2TelegraphDuration(0.68) : 0.68
      host.setBossBanner('포인터 바늘 돌진 예고! 측면으로 이탈하라!', 1.5)
    } else {
      // Spawn leaking sludge puddles + 1 zombie escort so GC core throw stays active
      this.spawnLeakPuddle(host.heroX, host.heroY, host)
      const zombies = host.enemies.filter((o) => o.kind === 'zombie8' && o.hp > 0).length
      if (zombies < 3) {
        host.spawnPortalEnemy('zombie8', cl.x + (Math.random() < 0.5 ? -180 : 180), cl.y + 40, false)
      }
    }
  }

  onCounterKey(host: ArenaHost): boolean {
    if (this.coreKickCooldown > 0) return false
    // Prefer Zero-Day Parry if a parryable enemy projectile is right on the hero
    const hasParryTargetNear = host.projectiles.some(
      (p) => p.fromEnemy && p.isParryTarget && Math.hypot(p.x - host.heroX, p.y - (host.heroY - 26)) <= 105 + p.radius
    )
    if (hasParryTargetNear) return false
    let nearest: ZombieCoreEntity | null = null
    let nearestDist = 135
    for (const c of this.cores) {
      if (c.state !== 'waiting') continue
      const d = Math.hypot(host.heroX - c.x, host.heroY - c.y)
      if (d <= nearestDist) {
        nearest = c
        nearestDist = d
      }
    }
    if (!nearest) return false
    this.coreKickCooldown = 0.25
    nearest.state = 'launched'
    nearest.life = 1.6
    nearest.label.setVisible(false)
    const boss = host.enemies.find((e) => e.kind === 'boss-f8' && e.hp > 0)
    const target = boss ?? host.enemies.find((e) => e.hp > 0 && Math.hypot(e.x - nearest!.x, e.y - nearest!.y) < 920)
    const ang = target ? Math.atan2(target.y - 36 - nearest.y, target.x - nearest.x) : Math.atan2(host.aimY, host.aimX)
    nearest.vx = Math.cos(ang) * 860
    nearest.vy = Math.sin(ang) * 860
    nearest.sprite.setTint(0xfde047)
    nearest.glow.setTint(0xfde047)
    host.spawnRing(nearest.x, nearest.y - 16, 0xfde047, 72)
    host.spawnFloatingText(nearest.x, nearest.y - 54, 'GC 투척!', '#fde047', 650)
    playSound('clear')
    return true
  }

  onProjectileStep(p: ProjEntity, host: ArenaHost): 'keep' | 'reflected' | 'destroyed' {
    if (p.spinRate) {
      p.sprite.rotation += p.spinRate * (1 / 60)
    }
    if (!p.fromEnemy && p.isReflectedWaste) {
      const boss = host.enemies.find((e) => e.kind === 'boss-f8' && e.hp > 0)
      if (boss && Math.hypot(p.x - boss.x, p.y - (boss.y - 48)) <= p.radius + boss.radius + 14) {
        const bonus = Math.round(boss.maxHp * 0.1)
        boss.hp = Math.max(1, boss.hp - bonus)
        boss.groggyTimer = 2.8
        this.bossRushPhase = 'idle'
        host.triggerHitstop(0.12)
        host.shakeCamera(220, 0.012)
        host.spawnLightFlash(boss.x, boss.y - 48, 0xfde047, 3.0, 320)
        host.spawnRing(boss.x, boss.y - 48, 0xfde047, 190)
        host.spawnFloatingText(boss.x, boss.y - 120, `패링 반사! -${bonus}`, '#fde047', 950)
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
    if (e.kind === 'boss-f8' && (e.groggyTimer ?? 0) > 0) {
      return { blocked: false, dmg: Math.round(nextDmg * 1.3) }
    }
    if (e.kind === 'boss-f8' && this.roomIndex === 1) {
      const alive = this.getAliveAnchorCount()
      if (alive > 0 && (e.groggyTimer ?? 0) <= 0) {
        if ((e.immuneToastTimer ?? 0) <= 0) {
          e.immuneToastTimer = 1.4
          host.spawnFloatingText(e.x, e.y - 120, `사슬 보호 (-60%) · [SPACE] 절단 (${3 - alive}/3)`, '#ff6b6b', 720)
        }
        return { blocked: false, dmg: Math.max(1, Math.round(nextDmg * 0.4)) }
      }
    }
    return { blocked: false, dmg: nextDmg }
  }

  onEnemyDeath(e: EnemyEntity, host: ArenaHost): void {
    if (e.kind === 'zombie8') {
      if ((e.act2MarkTimer ?? 0) > 0) {
        host.spawnFloatingText(e.x, e.y - 44, '부활 억제!', '#4ade80', 620)
        return
      }
      this.spawnZombieCore(e.x, e.y, host)
      return
    }
    if (e.kind === 'boss-f8') {
      this.bossRushPhase = 'idle'
      for (const a of this.anchors) {
        a.alive = false
        a.sprite.setAlpha(0)
        a.glow.setAlpha(0)
      }
      this.tetherGfx?.clear()
      this.bossRushGfx?.clear()
      host.setBossBanner('"참조가 끊겨도… 기억의 주소는 남아 있었군."', 2.8)
    }
  }

  getBossMeta(boss: EnemyEntity): BossHudMeta | null {
    if (boss.kind !== 'boss-f8') return null
    const alive = this.getAliveAnchorCount()
    return {
      name: boss.isRage ? '댕글링 포인터 [폭주]' : '댕글링 포인터',
      invulnerable: alive > 0,
      status:
        (boss.groggyTimer ?? 0) > 0
          ? '⚡ 사슬 붕괴 · 그로기! (피해 130%)'
          : alive > 0
            ? `🔗 포인터 사슬 ${alive}/3 연결 중 — [SPACE] 대시로 끊어라!`
            : `🔓 사슬 해제됨! (${this.relinkTimer.toFixed(1)}s 뒤 재연결)`,
    }
  }

  clear(): void {
    for (const a of this.anchors) {
      a.sprite.destroy()
      a.glow.destroy()
    }
    this.anchors = []
    for (const pd of this.puddles) pd.sprite.destroy()
    this.puddles = []
    for (const c of this.cores) {
      c.sprite.destroy()
      c.glow.destroy()
      c.label.destroy()
    }
    this.cores = []
    this.tetherGfx?.destroy()
    this.tetherGfx = undefined
    this.bossRushGfx?.destroy()
    this.bossRushGfx = undefined
    this.rageAura?.destroy()
    this.rageAura = undefined
    for (const t of this.bossWasteDelayTimers) t.remove(false)
    this.bossWasteDelayTimers = []
    this.bossRushPhase = 'idle'
    this.qteTriggered = false
  }

  destroy(): void {
    this.clear()
  }
}
