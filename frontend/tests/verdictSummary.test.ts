import assert from 'node:assert/strict'
import test from 'node:test'
import type { RunVerdict } from '../src/game/types.ts'
import {
  buildEvolutionSummary,
  evaluateRecordProgress,
  formatDuration,
  formatRoomReached,
} from '../src/game/verdictSummary.ts'

function makeVerdict(overrides: Partial<RunVerdict> = {}): RunVerdict {
  return {
    cleared: false,
    reachedRoom: 2,
    totalRooms: 3,
    durationSec: 75,
    kills: 24,
    initialAxes: { frontend: 50, backend: 25, data: 15, system: 10 },
    finalAxes: { frontend: 30, backend: 45, data: 15, system: 10 },
    driftRate: 20,
    title: '테스트 칭호',
    comment: '테스트 코멘트',
    topAxis: 'backend',
    secondAxis: 'frontend',
    isPurebloodConsistent: false,
    ...overrides,
  }
}

test('formatDuration and formatRoomReached produce readable Korean summaries', () => {
  assert.equal(formatDuration(42.4), '42초')
  assert.equal(formatDuration(65), '1분 05초')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 2 })), '1층 나태지옥 2/3방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 3 })), '1층 나태지옥 돌파 (3/3방)')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 5, totalRooms: 6 })), '2층 404 무간지옥 2/3방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 6, totalRooms: 6 })), '2층 404 무간지옥 돌파 (6/6방)')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 8, totalRooms: 9 })), '3층 무명지옥 2/3방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 9, totalRooms: 9 })), '3층 무명지옥 돌파 (9/9방)')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 11, totalRooms: 12 })), '4층 거울지옥 2/3방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 12, totalRooms: 12 })), '4층 거울지옥 돌파 (12/12방)')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 14, totalRooms: 15 })), '5층 독방지옥 2/3방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 15, totalRooms: 15 })), '5층 독방지옥 돌파 (15/15방)')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 16, totalRooms: 17 })), '6층 염라전 1/2방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 17, totalRooms: 17 })), '6층 염라전 돌파 (17/17방)')
  // Current 22-room Act 1 and 26-room Act 2 layouts
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 3, totalRooms: 22 })), '1층 나태지옥 3/3방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 19, totalRooms: 22 })), '5층 독방지옥 4/4방')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 22, totalRooms: 22 })), '6층 염라전 돌파 (22/22방)')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 23, totalRooms: 26 })), '7층 휴지통 폭포 공역 돌파')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 26, totalRooms: 26 })), '8층 고아 메모리 성층권 돌파')
  assert.equal(formatRoomReached(makeVerdict({ cleared: false, reachedRoom: 34, totalRooms: 34 })), '12층 진·염라전 보스전')
  assert.equal(formatRoomReached(makeVerdict({ cleared: true, reachedRoom: 34, totalRooms: 34 })), '12층 진·염라전 완주')
})

test('evaluateRecordProgress detects first run, room PB, first clear, and non-PB runs', () => {
  const first = evaluateRecordProgress('soul', makeVerdict({ cleared: false, reachedRoom: 1 }), null)
  assert.equal(first.isNewRecord, true)
  assert.equal(first.runNumber, 1)

  const roomPb = evaluateRecordProgress(
    'soul',
    makeVerdict({ cleared: false, reachedRoom: 3 }),
    { bestRoom: 2, cleared: false, title: '이전', runs: 2 }
  )
  assert.equal(roomPb.isNewRecord, true)
  assert.equal(roomPb.runNumber, 3)
  assert.match(roomPb.recordBadge ?? '', /2방 → 3방/)

  const firstClear = evaluateRecordProgress(
    'soul',
    makeVerdict({ cleared: true, reachedRoom: 3 }),
    { bestRoom: 3, cleared: false, title: '이전', runs: 3 }
  )
  assert.equal(firstClear.isNewRecord, true)
  assert.match(firstClear.recordBadge ?? '', /첫 1층 돌파/)

  const noPb = evaluateRecordProgress(
    'soul',
    makeVerdict({ cleared: false, reachedRoom: 2 }),
    { bestRoom: 2, cleared: false, title: '이전', runs: 1 }
  )
  assert.equal(noPb.isNewRecord, false)
  assert.equal(noPb.recordBadge, null)

  // Solo and tourist modes do not persist ledger records
  assert.equal(evaluateRecordProgress('solo', makeVerdict({ cleared: true, reachedRoom: 3 }), null).isNewRecord, false)
  assert.equal(evaluateRecordProgress('tourist', makeVerdict({ cleared: true, reachedRoom: 3 }), null).isNewRecord, false)
})

test('buildEvolutionSummary reflects main level retention, drift, and solo mode', () => {
  const swapped = buildEvolutionSummary('soul', makeVerdict({ topAxis: 'backend' }), 'frontend')
  assert.equal(swapped.mainSwapped, true)
  assert.equal(swapped.headline, 'FE → BE')
  assert.match(swapped.detail, /플레이 성향 이동/)

  const kept = buildEvolutionSummary(
    'soul',
    makeVerdict({
      topAxis: 'frontend',
      driftRate: 8,
      axisLevels: { frontend: 3, backend: 0, data: 0, system: 0 },
    }),
    'frontend'
  )
  assert.equal(kept.mainSwapped, false)
  assert.equal(kept.headline, 'FE Lv.3')
  assert.match(kept.detail, /주력 유지/)

  const solo = buildEvolutionSummary('solo', makeVerdict(), 'frontend')
  assert.equal(solo.mainSwapped, false)
  assert.equal(solo.headline, '단독 출정')
})
