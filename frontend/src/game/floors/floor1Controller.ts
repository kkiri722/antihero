import type Phaser from 'phaser'
import type { ArenaHost, EnemyEntity } from '../arenaTypes.ts'
import { ENEMY_ROLES, computeTodoStep, stepBatAI } from '../enemyBehavior.ts'
import { FLOOR1_ROOMS } from '../floor1Layout.ts'
import { playSound } from '../sound.ts'
import type { BossHudMeta, FloorController } from './FloorController.ts'

// Standalone reusable Floor 1 Boss patterns (kept importable for future 염라대왕 pattern reuse)
export function castBossF1RadialBarrage(e: EnemyEntity, dx: number, dy: number, host: ArenaHost): void {
  const baseAng = Math.atan2(dy, dx)
  for (let k = 0; k < 12; k++) {
    const ang = baseAng + (Math.PI * 2 * k) / 12
    host.spawnEnemyOrb(e.x, e.y - 58, Math.cos(ang) * 280, Math.sin(ang) * 280, 14, 0.85)
  }
}

export function castBossF1ProcrastinationSeal(host: ArenaHost): void {
  const g = host.scene.add.graphics().setDepth(9)
  const decal = host.scene.add
    .image(host.heroX, host.heroY, 'fx-stamp-ring')
    .setDepth(8)
    .setDisplaySize(196, 134)
    .setRotation((Math.random() - 0.5) * 0.16)
    .setAlpha(0.72)
  const label = host.scene.add
    .text(host.heroX, host.heroY, '내일 하자', {
      fontFamily: 'Noto Sans KR, sans-serif',
      fontSize: '18px',
      fontStyle: 'bold',
      color: '#e63946',
      stroke: '#0a0a0d',
      strokeThickness: 3,
    })
    .setOrigin(0.5)
    .setDepth(10)
    .setAlpha(0.45)
  host.pushZone({ g, decal, label, x: host.heroX, y: host.heroY, w: 176, h: 120, kind: 'seal', life: 1.05, maxLife: 1.05 })
}

export class Floor1Controller implements FloorController {
  readonly floor = 1
  readonly ownedEnemyKinds = ['todo', 'bat', 'midboss-f1', 'boss'] as const
  readonly theme = {
    fogFill: 0x060911,
    fogAlpha: 0.86,
    groundMistTint: 0x4c6284,
    mistTint: 0x93afd4,
    entryRingTint: 0xf5c542,
  } as const

  private todoPeers: EnemyEntity[] = []

  preload(scene: Phaser.Scene): void {
    scene.load.image('pillar-f1', '/game/props/pillar-f1.webp')
    scene.load.image('mob-todo', '/game/sprites/mob-todo.webp')
    scene.load.image('mob-bat', '/game/sprites/mob-bat.webp')
    scene.load.image('midboss-f1', '/game/sprites/midboss-f1.webp')
    scene.load.image('proj-clock-f1', '/game/fx/proj-clock-f1.webp')
    scene.load.image('boss-f1', '/game/sprites/boss-f1.webp')
  }

  onRoomLoad(roomIndexInFloor: number, _roomNum: number, host: ArenaHost): void {
    const layout = FLOOR1_ROOMS[roomIndexInFloor] ?? FLOOR1_ROOMS[0]
    for (const p of layout.pillars) {
      host.spawnPillar(p.x, p.y, 'pillar-f1', true, false, false)
    }
    for (const z of layout.slowZones) {
      host.spawnSlowZone(z.x, z.y, z.w, z.h)
    }
    if (roomIndexInFloor === 2) {
      host.setBossBanner("중간보스 · 스누즈 장승 — \"5분만 더 자자...\"", 2.0)
      playSound('gong')
    } else if (roomIndexInFloor === 3) {
      host.setBossBanner("태만판관 '만년초안' — \"내일 고치면 될 걸 왜 벌써 왔어...\"", 1.8)
      playSound('gong')
    }
  }

  beginEnemyFrame(host: ArenaHost): void {
    this.todoPeers.length = 0
    for (const o of host.enemies) {
      if (o.kind === 'todo' && o.hp > 0) this.todoPeers.push(o)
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
    if (e.kind === 'todo') {
      const { mx, my } = computeTodoStep({
        id: e.id,
        x: e.x,
        y: e.y,
        radius: e.radius,
        speed: e.speed,
        staggerTimer: e.staggerTimer,
        flankBias: Math.sin(e.bobOffset),
        heroX: host.heroX,
        heroY: host.heroY,
        peers: this.todoPeers,
      })
      e.x += (mx + e.vx) * dt
      e.y += (my + e.vy) * dt
      if (e.staggerTimer > 0) e.sprite.setScale(e.baseScale * 1.08, e.baseScale * 0.92)
      else e.sprite.setScale(e.baseScale)
      return
    }

    if (e.kind === 'bat') {
      const prevPhase = e.batPhase
      const res = stepBatAI(
        {
          phase: e.batPhase,
          timer: e.attackTimer,
          orbitDir: e.orbitDir,
          lungeDirX: e.lungeDirX,
          lungeDirY: e.lungeDirY,
        },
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
      e.batPhase = res.nextState.phase
      e.attackTimer = res.nextState.timer
      e.orbitDir = res.nextState.orbitDir
      e.lungeDirX = res.nextState.lungeDirX
      e.lungeDirY = res.nextState.lungeDirY
      e.x += (res.mx + e.vx) * dt
      e.y += (res.my + e.vy) * dt

      if (res.enteredWindup) {
        host.spawnRing(e.x, e.y, 0xe63946, 38)
        host.restoreEnemyTint(e)
      } else if (res.enteredLunge) {
        host.spawnRing(e.x, e.y, 0xff4d6d, 28)
        host.restoreEnemyTint(e)
      } else if (prevPhase !== e.batPhase) {
        host.restoreEnemyTint(e)
      }

      if (e.batPhase === 'windup') {
        const prog = 1 - Math.max(0, e.attackTimer / ENEMY_ROLES.bat.windupSec)
        host.telegraphGfx.lineStyle(2 + prog * 3, 0xe63946, 0.3 + prog * 0.55)
        host.telegraphGfx.lineBetween(e.x, e.y, e.x + e.lungeDirX * 180, e.y + e.lungeDirY * 180)
        e.sprite.setScale(e.baseScale * 0.92, e.baseScale * 1.08)
      } else if (e.batPhase === 'lunge') {
        e.sprite.setScale(e.baseScale * 1.18, e.baseScale * 0.86)
      } else {
        e.sprite.setScale(e.baseScale)
      }
      return
    }

    // Mid-boss: 스누즈 장승 (snappy 1-3 pacing)
    if (e.kind === 'midboss-f1') {
      e.x += (dx / dist) * e.speed * 0.65 * moveMult * dt + e.vx * dt
      e.y += (dy / dist) * e.speed * 0.65 * moveMult * dt + e.vy * dt
      e.attackTimer -= dt
      if (!e.phaseSummoned && e.hp <= e.maxHp * 0.5) {
        e.phaseSummoned = true
        host.setBossBanner('스누즈 장승 — "알람 끈다... 5분만 더!"', 1.8)
        host.spawnRing(e.x, e.y - 40, 0xf5c542, 165)
        castBossF1ProcrastinationSeal(host)
        host.scene.time.delayedCall(450, () => {
          if (!host.runEnded && !host.roomPaused && !host.floorIntroPaused && e.hp > 0 && e.sprite.active) {
            castBossF1ProcrastinationSeal(host)
          }
        })
      }
      if (e.attackTimer <= 0) {
        e.patternStep = (e.patternStep + 1) % 2
        if (e.patternStep === 0) {
          e.attackTimer = 2.0
          const baseAng = Math.atan2(dy, dx)
          for (let k = -2; k <= 2; k++) {
            const ang = baseAng + k * 0.24
            if (host.spawnSpecialEnemyProj) {
              host.spawnSpecialEnemyProj(e.x, e.y - 46, Math.cos(ang) * 300, Math.sin(ang) * 300, {
                texture: 'proj-clock-f1',
                dmg: 14,
                scale: 0.26,
                radius: 16,
                life: 4.0,
                spinRate: 0,
              })
            } else {
              host.spawnEnemyOrb(e.x, e.y - 46, Math.cos(ang) * 290, Math.sin(ang) * 290, 14, 0.82)
            }
          }
        } else {
          e.attackTimer = 2.1
          castBossF1ProcrastinationSeal(host)
        }
      }
      return
    }

    // Boss: 만년초안
    e.x += (dx / dist) * e.speed * 0.72 * moveMult * dt + e.vx * dt
    e.y += (dy / dist) * e.speed * 0.72 * moveMult * dt + e.vy * dt
    e.attackTimer -= dt
    if (!e.phaseSummoned && e.hp <= e.maxHp * 0.5) {
      e.phaseSummoned = true
      host.spawnRing(e.x, e.y - 45, 0xf59e0b, 180)
      for (const sp of FLOOR1_ROOMS[host.currentRoom - 1]?.bossSummons ?? []) {
        host.spawnPortalEnemy(sp.kind, sp.x, sp.y, sp.elite)
      }
    }
    if (e.attackTimer <= 0) {
      e.patternStep = (e.patternStep + 1) % 2
      if (e.patternStep === 0) {
        e.attackTimer = 2.6
        castBossF1RadialBarrage(e, dx, dy, host)
      } else {
        e.attackTimer = 2.3
        castBossF1ProcrastinationSeal(host)
      }
    }
  }

  onEnemyPostClamp(e: EnemyEntity, preX: number, preY: number, host: ArenaHost): void {
    if (e.kind === 'bat' && e.batPhase === 'lunge' && Math.hypot(e.x - preX, e.y - preY) > 2) {
      e.batPhase = 'recover'
      e.attackTimer = ENEMY_ROLES.bat.recoverSec
      host.restoreEnemyTint(e)
    }
  }

  getBossMeta(boss: EnemyEntity): BossHudMeta {
    if (boss.kind === 'midboss-f1') {
      return { name: "미룬 시계 '스누즈 장승' [중간보스]", invulnerable: false, status: null }
    }
    return { name: "태만판관 '만년초안'", invulnerable: false, status: null }
  }

  clear(): void {
    this.todoPeers.length = 0
  }

  destroy(): void {
    this.clear()
  }
}
