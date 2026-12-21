export interface PillarCoverSpec {
  readonly x: number
  readonly y: number
  readonly rx: number
  readonly ry: number
  readonly blocksProjectiles: boolean
}

export interface BossLinkEnemySpec {
  readonly kind: string
  readonly hp: number
}

export interface BossInvulnerabilityState {
  readonly invulnerable: boolean
  readonly reason: string | null
  readonly remainingLinks: number
}

export interface SafeShadowQuad {
  readonly p1x: number
  readonly p1y: number
  readonly p2x: number
  readonly p2y: number
  readonly p3x: number
  readonly p3y: number
  readonly p4x: number
  readonly p4y: number
}

export function isBlockedByPillar(
  originX: number,
  originY: number,
  targetX: number,
  targetY: number,
  pillars: readonly PillarCoverSpec[]
): boolean {
  const dx = targetX - originX
  const dy = targetY - originY
  const lenSq = dx * dx + dy * dy
  if (lenSq < 1e-4) return false

  for (const p of pillars) {
    if (!p.blocksProjectiles) continue
    const t = ((p.x - originX) * dx + (p.y - originY) * dy) / lenSq
    if (t <= 0.05 || t >= 1.0) continue
    const cx = originX + dx * t
    const cy = originY + dy * t
    const coverRadius = Math.max(p.rx, p.ry) + 26
    if (Math.hypot(p.x - cx, p.y - cy) <= coverRadius) {
      return true
    }
  }
  return false
}

export function computePillarSafeShadowQuad(
  originX: number,
  originY: number,
  pillar: PillarCoverSpec,
  shadowLength = 420
): SafeShadowQuad {
  const dx = pillar.x - originX
  const dy = pillar.y - originY
  const len = Math.hypot(dx, dy)
  const ux = len > 1e-4 ? dx / len : 0
  const uy = len > 1e-4 ? dy / len : 1
  const px = -uy
  const py = ux

  const nearW = Math.max(pillar.rx, pillar.ry) + 12
  const farW = nearW + 44
  const ncx = pillar.x + ux * 10
  const ncy = pillar.y + uy * 10
  const fcx = pillar.x + ux * shadowLength
  const fcy = pillar.y + uy * shadowLength

  return {
    p1x: ncx - px * nearW,
    p1y: ncy - py * nearW,
    p2x: ncx + px * nearW,
    p2y: ncy + py * nearW,
    p3x: fcx + px * farW,
    p3y: fcy + py * farW,
    p4x: fcx - px * farW,
    p4y: fcy - py * farW,
  }
}

export function getBossInvulnerabilityState(
  bossKind: string,
  enemies: readonly BossLinkEnemySpec[],
  pendingPortalCount: number
): BossInvulnerabilityState {
  if (bossKind === 'boss') {
    return { invulnerable: false, reason: null, remainingLinks: 0 }
  }

  const pending = Math.max(0, pendingPortalCount)

  if (bossKind === 'boss-f2') {
    const stakes = enemies.filter((e) => e.kind === 'stake' && e.hp > 0).length
    const adds = enemies.filter((e) => (e.kind === 'chain' || e.kind === 'wisp') && e.hp > 0).length
    const remainingLinks = stakes + adds + pending
    if (remainingLinks > 0) {
      const reason =
        stakes > 0 && adds > 0
          ? '무적! 붉은 말뚝·소환수 모두 처치'
          : stakes > 0
            ? '무적! 붉은 404 말뚝 파괴'
            : '무적! 소환수 모두 처치'
      return { invulnerable: true, reason, remainingLinks }
    }
    return { invulnerable: false, reason: null, remainingLinks: 0 }
  }

  if (bossKind === 'boss-f3') {
    const adds = enemies.filter(
      (e) => (e.kind === 'scarecrow' || e.kind === 'tentacle' || e.kind === 'wisp') && e.hp > 0
    ).length
    const remainingLinks = adds + pending
    if (remainingLinks > 0) {
      return {
        invulnerable: true,
        reason: '백지 결계 무적! 촉수·허수아비 처치',
        remainingLinks,
      }
    }
    return { invulnerable: false, reason: null, remainingLinks: 0 }
  }

  return { invulnerable: false, reason: null, remainingLinks: 0 }
}
