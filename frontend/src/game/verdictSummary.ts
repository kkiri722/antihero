import { AXIS_META, type RepoSoulProfile, type RunVerdict, type SoulAxis } from './types.ts'

export interface SavedRepoRecord {
  bestRoom: number
  cleared: boolean
  title: string
  runs: number
}

export interface RecordProgress {
  isNewRecord: boolean
  recordBadge: string | null
  runNumber: number | null
  prevBestLabel: string | null
}

export interface EvolutionSummary {
  initialAxis: SoulAxis
  finalAxis: SoulAxis
  mainSwapped: boolean
  headline: string
  detail: string
}

export function formatDuration(sec: number): string {
  const safe = Math.max(0, Math.round(sec))
  if (safe < 60) return `${safe}초`
  const m = Math.floor(safe / 60)
  const s = safe % 60
  return `${m}분 ${String(s).padStart(2, '0')}초`
}

export function formatRoomReached(verdict: RunVerdict): string {
  if (verdict.cleared) {
    return `1층 나태지옥 돌파 (${verdict.totalRooms}/${verdict.totalRooms}방)`
  }
  return `1층 나태지옥 ${verdict.reachedRoom}/${verdict.totalRooms}방`
}

export function evaluateRecordProgress(
  mode: RepoSoulProfile['mode'],
  verdict: RunVerdict,
  prev: SavedRepoRecord | null
): RecordProgress {
  if (mode !== 'soul') {
    return {
      isNewRecord: false,
      recordBadge: null,
      runNumber: null,
      prevBestLabel: null,
    }
  }

  const runNumber = (prev?.runs ?? 0) + 1
  if (!prev) {
    return {
      isNewRecord: true,
      recordBadge: verdict.cleared ? '최고 기록 경신 · 첫 출정 돌파' : '명부 첫 등재 · 최고 기록',
      runNumber,
      prevBestLabel: null,
    }
  }

  const prevBestLabel = prev.cleared
    ? '기존 최고: 1층 돌파'
    : `기존 최고: ${prev.bestRoom}/${verdict.totalRooms}방`

  if (!prev.cleared && verdict.cleared) {
    return {
      isNewRecord: true,
      recordBadge: '최고 기록 경신 · 첫 1층 돌파',
      runNumber,
      prevBestLabel,
    }
  }

  if (verdict.reachedRoom > prev.bestRoom) {
    return {
      isNewRecord: true,
      recordBadge: `최고 기록 경신 (${prev.bestRoom}방 → ${verdict.reachedRoom}방)`,
      runNumber,
      prevBestLabel,
    }
  }

  return {
    isNewRecord: false,
    recordBadge: null,
    runNumber,
    prevBestLabel,
  }
}

export function buildEvolutionSummary(
  mode: RepoSoulProfile['mode'],
  verdict: RunVerdict,
  initialMainAxis: SoulAxis
): EvolutionSummary {
  if (mode === 'solo') {
    return {
      initialAxis: initialMainAxis,
      finalAxis: verdict.topAxis,
      mainSwapped: false,
      headline: '단독 출정',
      detail: '망령 미동행 (부적 단독)',
    }
  }

  const mainSwapped = verdict.topAxis !== initialMainAxis
  const fromShort = AXIS_META[initialMainAxis].short
  const toShort = AXIS_META[verdict.topAxis].short
  const headline = `${fromShort} → ${toShort}`

  if (mainSwapped) {
    return {
      initialAxis: initialMainAxis,
      finalAxis: verdict.topAxis,
      mainSwapped: true,
      headline,
      detail: `주혼 교체 · ${AXIS_META[verdict.topAxis].mainSkill}`,
    }
  }

  return {
    initialAxis: initialMainAxis,
    finalAxis: verdict.topAxis,
    mainSwapped: false,
    headline,
    detail: `주혼 유지 · 성향 변화 ${verdict.driftRate}%`,
  }
}
