import assert from 'node:assert/strict'
import test from 'node:test'
import {
  MAX_RUN_CHECKPOINTS,
  buildCheckpointLabel,
  formatCheckpointDate,
  removeRunCheckpoint,
  upsertRunCheckpoint,
  type RunCheckpoint,
} from '../src/game/runCheckpoints.ts'
import { buildStyleProfile } from '../src/game/stylePresets.ts'

function makeCp(id: string, room: number, updatedAt: number): RunCheckpoint {
  const profile = buildStyleProfile('frontend')
  return {
    id,
    room,
    roomLabel: `4층 거울지옥 · ${room}`,
    act: room >= 24 ? 2 : 1,
    updatedAt,
    profile,
    mainAxis: 'frontend',
    subAxis: 'backend',
    invertTraits: false,
    karmaHardMode: false,
    label: buildCheckpointLabel(profile),
  }
}

test('upsertRunCheckpoint updates same run id in-place and caps at MAX_RUN_CHECKPOINTS', () => {
  let list: RunCheckpoint[] = []
  list = upsertRunCheckpoint(list, makeCp('r1', 2, 1000))
  list = upsertRunCheckpoint(list, makeCp('r2', 5, 2000))
  list = upsertRunCheckpoint(list, makeCp('r3', 9, 3000))
  list = upsertRunCheckpoint(list, makeCp('r4', 13, 4000))
  list = upsertRunCheckpoint(list, makeCp('r1', 14, 5000))
  assert.equal(list.length, MAX_RUN_CHECKPOINTS)
  assert.equal(list[0].id, 'r1')
  assert.equal(list[0].room, 14)

  // Adding a 5th distinct run drops the oldest ('r2')
  list = upsertRunCheckpoint(list, makeCp('r5', 24, 6000))
  assert.equal(list.length, MAX_RUN_CHECKPOINTS)
  assert.deepEqual(
    list.map((c) => c.id),
    ['r5', 'r1', 'r4', 'r3']
  )
})

test('removeRunCheckpoint and formatCheckpointDate behave cleanly', () => {
  const list = [makeCp('a', 14, 1000), makeCp('b', 18, 2000)]
  assert.deepEqual(
    removeRunCheckpoint(list, 'a').map((c) => c.id),
    ['b']
  )
  const formatted = formatCheckpointDate(new Date(2026, 11, 23, 15, 29).getTime())
  assert.equal(formatted, '12/23 15:29')
})
