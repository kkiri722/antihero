import { ACT1_FINAL_ROOM, FLOOR_ROOM_RANGES, getFloorNumberForRoom, getRoomIndexInFloor } from './enemyRegistry.ts'
import { AXIS_META, type RepoSoulProfile, type RunVerdict, type SoulAxis } from './types.ts'

const FLOOR_DISPLAY_NAMES: Record<number, string> = {
  1: '1층 나태지옥',
  2: '2층 404 무간지옥',
  3: '3층 무명지옥',
  4: '4층 거울지옥',
  5: '5층 독방지옥',
  6: '6층 염라전',
  7: '7층 휴지통 폭포',
  8: '8층 고아 메모리 성층권',
  9: '9층 무한 루프 천궁',
  10: '10층 롤백 시간협곡',
  11: '11층 루트 권한 성역',
  12: '12층 진·염라전',
}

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
  if (verdict.totalRooms >= ACT1_FINAL_ROOM) {
    const floor = getFloorNumberForRoom(verdict.reachedRoom)
    const range = FLOOR_ROOM_RANGES.find((r) => r.floor === floor)
    const name = FLOOR_DISPLAY_NAMES[floor] ?? `${floor}층`
    const localIdx = getRoomIndexInFloor(verdict.reachedRoom) + 1
    const floorCount = range ? range.end - range.start + 1 : 1
    if (floor >= 7) {
      if (verdict.cleared) {
        return floor === 12 ? `${name} 완주` : `${name} 돌파`
      }
      return localIdx >= floorCount ? `${name} 보스전` : `${name} 공역 돌파`
    }
    if (verdict.cleared) {
      return `${name} 돌파 (${verdict.reachedRoom}/${verdict.totalRooms}방)`
    }
    return `${name} ${localIdx}/${floorCount}방`
  }
  if (verdict.totalRooms <= 3) {
    if (verdict.cleared) {
      return `1층 나태지옥 돌파 (${verdict.totalRooms}/${verdict.totalRooms}방)`
    }
    return `1층 나태지옥 ${verdict.reachedRoom}/${verdict.totalRooms}방`
  }
  if (verdict.totalRooms <= 6) {
    if (verdict.cleared) {
      return `2층 404 무간지옥 돌파 (${verdict.reachedRoom}/${verdict.totalRooms}방)`
    }
    if (verdict.reachedRoom <= 3) {
      return `1층 나태지옥 ${verdict.reachedRoom}/3방`
    }
    return `2층 404 무간지옥 ${verdict.reachedRoom - 3}/3방`
  }
  if (verdict.totalRooms <= 9) {
    if (verdict.cleared) {
      return `3층 무명지옥 돌파 (${verdict.reachedRoom}/${verdict.totalRooms}방)`
    }
    if (verdict.reachedRoom <= 3) {
      return `1층 나태지옥 ${verdict.reachedRoom}/3방`
    }
    if (verdict.reachedRoom <= 6) {
      return `2층 404 무간지옥 ${verdict.reachedRoom - 3}/3방`
    }
    return `3층 무명지옥 ${verdict.reachedRoom - 6}/3방`
  }
  if (verdict.totalRooms <= 12) {
    if (verdict.cleared) {
      return `4층 거울지옥 돌파 (${verdict.reachedRoom}/${verdict.totalRooms}방)`
    }
    if (verdict.reachedRoom <= 3) {
      return `1층 나태지옥 ${verdict.reachedRoom}/3방`
    }
    if (verdict.reachedRoom <= 6) {
      return `2층 404 무간지옥 ${verdict.reachedRoom - 3}/3방`
    }
    if (verdict.reachedRoom <= 9) {
      return `3층 무명지옥 ${verdict.reachedRoom - 6}/3방`
    }
    return `4층 거울지옥 ${verdict.reachedRoom - 9}/3방`
  }
  if (verdict.totalRooms <= 15) {
    if (verdict.cleared) {
      return `5층 독방지옥 돌파 (${verdict.reachedRoom}/${verdict.totalRooms}방)`
    }
    if (verdict.reachedRoom <= 3) {
      return `1층 나태지옥 ${verdict.reachedRoom}/3방`
    }
    if (verdict.reachedRoom <= 6) {
      return `2층 404 무간지옥 ${verdict.reachedRoom - 3}/3방`
    }
    if (verdict.reachedRoom <= 9) {
      return `3층 무명지옥 ${verdict.reachedRoom - 6}/3방`
    }
    if (verdict.reachedRoom <= 12) {
      return `4층 거울지옥 ${verdict.reachedRoom - 9}/3방`
    }
    return `5층 독방지옥 ${verdict.reachedRoom - 12}/3방`
  }
  if (verdict.cleared) {
    return `6층 염라전 돌파 (${verdict.reachedRoom}/${verdict.totalRooms}방)`
  }
  if (verdict.reachedRoom <= 3) {
    return `1층 나태지옥 ${verdict.reachedRoom}/3방`
  }
  if (verdict.reachedRoom <= 6) {
    return `2층 404 무간지옥 ${verdict.reachedRoom - 3}/3방`
  }
  if (verdict.reachedRoom <= 9) {
    return `3층 무명지옥 ${verdict.reachedRoom - 6}/3방`
  }
  if (verdict.reachedRoom <= 12) {
    return `4층 거울지옥 ${verdict.reachedRoom - 9}/3방`
  }
  if (verdict.reachedRoom <= 15) {
    return `5층 독방지옥 ${verdict.reachedRoom - 12}/3방`
  }
  return `6층 염라전 ${verdict.reachedRoom - 15}/2방`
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

  const clearFloorLabel =
    verdict.totalRooms >= 27
      ? '8층 돌파'
      : verdict.totalRooms <= 3
        ? '1층 돌파'
        : verdict.totalRooms <= 6
          ? '2층 돌파'
          : verdict.totalRooms <= 9
            ? '3층 돌파'
            : verdict.totalRooms <= 12
              ? '4층 돌파'
              : verdict.totalRooms <= 15
                ? '5층 돌파'
                : '6층 돌파'
  const runNumber = (prev?.runs ?? 0) + 1
  if (!prev) {
    return {
      isNewRecord: true,
      recordBadge: verdict.cleared ? `최고 기록 경신 · 첫 ${clearFloorLabel}` : '명부 첫 등재 · 최고 기록',
      runNumber,
      prevBestLabel: null,
    }
  }

  const prevBestLabel = prev.cleared
    ? `기존 최고: ${clearFloorLabel}`
    : `기존 최고: ${prev.bestRoom}/${verdict.totalRooms}방`

  if (!prev.cleared && verdict.cleared) {
    return {
      isNewRecord: true,
      recordBadge: `최고 기록 경신 · 첫 ${clearFloorLabel}`,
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
  const mainLv = verdict.axisLevels?.[initialMainAxis] ?? 1
  const headline = mainLv > 1 ? `${fromShort} Lv.${mainLv}` : `${fromShort} → ${toShort}`

  if (mainSwapped) {
    return {
      initialAxis: initialMainAxis,
      finalAxis: verdict.topAxis,
      mainSwapped: true,
      headline,
      detail: `플레이 성향 이동 · ${AXIS_META[verdict.topAxis].label} 선호`,
    }
  }

  return {
    initialAxis: initialMainAxis,
    finalAxis: verdict.topAxis,
    mainSwapped: false,
    headline: `${fromShort} Lv.${mainLv}`,
    detail: `주력 유지 · 성향 변화 ${verdict.driftRate}%`,
  }
}
