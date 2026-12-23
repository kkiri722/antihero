import type { RepoSoulProfile, SoulAxis } from './types.ts'

export const RUN_CHECKPOINTS_KEY = 'antihero_run_checkpoints_v1'
export const MAX_RUN_CHECKPOINTS = 4

export interface RunCheckpoint {
  id: string
  room: number
  roomLabel: string
  act: 1 | 2
  updatedAt: number
  profile: RepoSoulProfile
  mainAxis: SoulAxis
  subAxis: SoulAxis
  invertTraits: boolean
  karmaHardMode: boolean
  label: string
}

export function formatCheckpointDate(ts: number): string {
  const d = new Date(ts)
  if (Number.isNaN(d.getTime())) return ''
  const mm = String(d.getMonth() + 1).padStart(2, '0')
  const dd = String(d.getDate()).padStart(2, '0')
  const hh = String(d.getHours()).padStart(2, '0')
  const mi = String(d.getMinutes()).padStart(2, '0')
  return `${mm}/${dd} ${hh}:${mi}`
}

export function buildCheckpointLabel(profile: RepoSoulProfile): string {
  if (profile.mode === 'solo') return '사공사자 단독 도전'
  if (profile.mode === 'tourist') return `${profile.repo} (스타일)`
  return `${profile.owner}/${profile.repo}`
}

export function upsertRunCheckpoint(
  list: readonly RunCheckpoint[],
  next: RunCheckpoint,
  maxItems = MAX_RUN_CHECKPOINTS
): RunCheckpoint[] {
  const filtered = list.filter((item) => item.id !== next.id)
  return [next, ...filtered]
    .sort((a, b) => b.updatedAt - a.updatedAt)
    .slice(0, maxItems)
}

export function removeRunCheckpoint(list: readonly RunCheckpoint[], id: string): RunCheckpoint[] {
  return list.filter((item) => item.id !== id)
}

function isValidCheckpoint(x: unknown): x is RunCheckpoint {
  if (!x || typeof x !== 'object') return false
  const c = x as Partial<RunCheckpoint>
  return (
    typeof c.id === 'string' &&
    typeof c.room === 'number' &&
    Number.isFinite(c.room) &&
    c.room >= 2 &&
    typeof c.roomLabel === 'string' &&
    (c.act === 1 || c.act === 2) &&
    typeof c.updatedAt === 'number' &&
    typeof c.label === 'string' &&
    typeof c.mainAxis === 'string' &&
    typeof c.subAxis === 'string' &&
    Boolean(c.profile && typeof c.profile === 'object')
  )
}

export function readRunCheckpoints(): RunCheckpoint[] {
  try {
    if (typeof window === 'undefined') return []
    const raw = window.localStorage.getItem(RUN_CHECKPOINTS_KEY)
    if (!raw) return []
    const parsed: unknown = JSON.parse(raw)
    if (!Array.isArray(parsed)) return []
    return parsed
      .filter(isValidCheckpoint)
      .sort((a, b) => b.updatedAt - a.updatedAt)
      .slice(0, MAX_RUN_CHECKPOINTS)
  } catch {
    return []
  }
}

export function writeRunCheckpoints(list: readonly RunCheckpoint[]): void {
  try {
    if (typeof window === 'undefined') return
    window.localStorage.setItem(
      RUN_CHECKPOINTS_KEY,
      JSON.stringify(list.slice(0, MAX_RUN_CHECKPOINTS))
    )
  } catch {
    // Ignore storage quota or private-mode errors
  }
}
