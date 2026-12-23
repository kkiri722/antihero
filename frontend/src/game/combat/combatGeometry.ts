export interface HistorySample {
  t: number
  x: number
  y: number
  vx: number
  vy: number
}

function orientation(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number
): number {
  const val = (by - ay) * (cx - bx) - (bx - ax) * (cy - by)
  if (Math.abs(val) < 1e-6) return 0
  return val > 0 ? 1 : 2
}

function onSegment(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  px: number,
  py: number
): boolean {
  return (
    px <= Math.max(ax, bx) + 1e-6 &&
    px >= Math.min(ax, bx) - 1e-6 &&
    py <= Math.max(ay, by) + 1e-6 &&
    py >= Math.min(ay, by) - 1e-6
  )
}

/**
 * 2D segment intersection check (used for Floor 8 dash-slice across pointer chains
 * so fast dashes cannot tunnel through a tether line).
 */
export function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): boolean {
  const o1 = orientation(ax, ay, bx, by, cx, cy)
  const o2 = orientation(ax, ay, bx, by, dx, dy)
  const o3 = orientation(cx, cy, dx, dy, ax, ay)
  const o4 = orientation(cx, cy, dx, dy, bx, by)

  if (o1 !== o2 && o3 !== o4) return true
  if (o1 === 0 && onSegment(ax, ay, bx, by, cx, cy)) return true
  if (o2 === 0 && onSegment(ax, ay, bx, by, dx, dy)) return true
  if (o3 === 0 && onSegment(cx, cy, dx, dy, ax, ay)) return true
  if (o4 === 0 && onSegment(cx, cy, dx, dy, bx, by)) return true
  return false
}

const TEXTURE_ROTATION_OFFSET: Readonly<Record<string, number>> = {
  'proj-clock-f1': Math.PI / 4,
}

/**
 * Returns the Phaser rotation angle (radians) aligning a projectile texture's nose
 * with its velocity vector `(vx, vy)`.
 */
export function resolveProjRotation(texture: string, vx: number, vy: number): number {
  return Math.atan2(vy, vx) + (TEXTURE_ROTATION_OFFSET[texture] ?? 0)
}

/**
 * Fixed-rate (10fps) projectile history ring buffer for Floor 10 3-second rewind.
 * Opt-in only on Floor 10 so other floors pay zero memory/GC overhead.
 */
export class ProjectileHistoryRing {
  private readonly samples: HistorySample[] = []
  private readonly maxSamples: number
  private readonly sampleIntervalSec: number

  constructor(maxSamples = 32, sampleIntervalSec = 0.1) {
    this.maxSamples = maxSamples
    this.sampleIntervalSec = sampleIntervalSec
  }

  get size(): number {
    return this.samples.length
  }

  record(t: number, x: number, y: number, vx: number, vy: number): void {
    const last = this.samples[this.samples.length - 1]
    if (last && t - last.t < this.sampleIntervalSec - 1e-6) return
    this.samples.push({ t, x, y, vx, vy })
    if (this.samples.length > this.maxSamples) {
      this.samples.shift()
    }
  }

  sampleAt(targetT: number): { x: number; y: number; vx: number; vy: number } | null {
    const len = this.samples.length
    if (len === 0) return null
    if (targetT <= this.samples[0].t) {
      const s = this.samples[0]
      return { x: s.x, y: s.y, vx: s.vx, vy: s.vy }
    }
    if (targetT >= this.samples[len - 1].t) {
      const s = this.samples[len - 1]
      return { x: s.x, y: s.y, vx: s.vx, vy: s.vy }
    }
    for (let i = 1; i < len; i++) {
      const b = this.samples[i]
      if (targetT <= b.t) {
        const a = this.samples[i - 1]
        const span = b.t - a.t || 1
        const alpha = (targetT - a.t) / span
        return {
          x: a.x + (b.x - a.x) * alpha,
          y: a.y + (b.y - a.y) * alpha,
          vx: a.vx + (b.vx - a.vx) * alpha,
          vy: a.vy + (b.vy - a.vy) * alpha,
        }
      }
    }
    const last = this.samples[len - 1]
    return { x: last.x, y: last.y, vx: last.vx, vy: last.vy }
  }

  clear(): void {
    this.samples.length = 0
  }
}
