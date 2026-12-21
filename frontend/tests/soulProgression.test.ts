import assert from 'node:assert/strict'
import test from 'node:test'
import { getActiveDuos, getDuoId, SoulDriftTracker } from '../src/game/SoulDriftTracker.ts'
import { buildStyleProfile } from '../src/game/stylePresets.ts'
import { ALL_AXES } from '../src/game/types.ts'

test('Boss-only pacing: main skill starts at Lv.1, never swaps, and gains +1 full level per pick', () => {
  const tracker = new SoulDriftTracker({ frontend: 60, backend: 20, data: 10, system: 10 }, 'frontend')

  assert.equal(tracker.getAxisLevel('frontend', 'frontend'), 1)
  assert.equal(tracker.getAxisLevel('backend', 'frontend'), 0)

  // First boss pick: Lv.1 -> Lv.2 immediately
  const choices1 = tracker.rollChoices(true, 'frontend')
  assert.equal(choices1.length, 3)
  const fe1 = choices1.find((c) => c.axis === 'frontend')
  assert.ok(fe1, 'mainAxis must always appear in upgrade choices')
  assert.equal(fe1.currentLevel, 1)
  assert.equal(fe1.nextLevel, 2)
  assert.equal(fe1.stacksAdded, 1)
  assert.match(fe1.stackProgressText, /Lv\.1 → Lv\.2/)
  assert.match(fe1.description, /평타:/)

  const res1 = tracker.applyBrand(fe1, 'frontend')
  assert.equal(res1.nextMain, 'frontend')
  assert.equal(res1.evolved, true)
  assert.equal(res1.newLevel, 2)
  assert.equal(tracker.getAxisLevel('frontend', 'frontend'), 2)

  // Second boss pick: Lv.2 -> Lv.3 immediately
  const fe2 = tracker.rollChoices(true, 'frontend').find((c) => c.axis === 'frontend')!
  assert.equal(fe2.currentLevel, 2)
  assert.equal(fe2.nextLevel, 3)
  assert.match(fe2.stackProgressText, /Lv\.3 최종 각성/)

  const res2 = tracker.applyBrand(fe2, 'frontend')
  assert.equal(res2.evolved, true)
  assert.equal(res2.newLevel, 3)
  assert.equal(tracker.getAxisLevel('frontend', 'frontend'), 3)

  // Picking Lv.3 again offers MAX overdrive
  const feMax = tracker.rollChoices(true, 'frontend').find((c) => c.axis === 'frontend')!
  assert.equal(feMax.stackProgressText, 'MAX 오버드라이브')
})

test('Duo synergies: helper mapping and unlock when mainAxis >= 2 and secondary >= 1', () => {
  assert.equal(getDuoId('frontend', 'backend'), 'fe_be')
  assert.equal(getDuoId('backend', 'frontend'), 'fe_be')
  assert.equal(getDuoId('data', 'system'), 'data_sys')
  assert.equal(getDuoId('frontend', 'frontend'), null)

  assert.deepEqual(
    getActiveDuos({ frontend: 1, backend: 2, data: 0, system: 0 }, 'frontend'),
    [],
    'should not unlock while mainAxis is still Lv.1'
  )
  assert.deepEqual(
    getActiveDuos({ frontend: 2, backend: 1, data: 0, system: 1 }, 'frontend'),
    ['fe_be', 'fe_sys']
  )
})

test('Duo preview appears both when upgrading secondary after main Lv.2 and when upgrading main to Lv.2 after secondary Lv.1', () => {
  // Case A: Main Lv.2 first, then secondary choice previews Duo unlock
  const trackerA = new SoulDriftTracker({ frontend: 55, backend: 25, data: 10, system: 10 }, 'frontend')
  const feLv2 = trackerA.rollChoices(true, 'frontend').find((c) => c.axis === 'frontend')!
  assert.equal(feLv2.duoPreview, undefined)
  trackerA.applyBrand(feLv2, 'frontend')

  const choicesA = trackerA.rollChoices(true, 'frontend')
  for (const c of choicesA) {
    if (c.axis === 'frontend') {
      assert.equal(c.duoPreview, undefined)
    } else {
      assert.ok(c.duoPreview, `secondary axis ${c.axis} should preview duo unlock`)
      assert.match(c.duoPreview, /듀오 해금/)
    }
  }

  // Case B: Secondary Lv.1 first, then main Lv.2 choice previews Duo unlock
  const trackerB = new SoulDriftTracker({ frontend: 26, backend: 25, data: 25, system: 24 }, 'frontend')
  trackerB.applyBrand(
    {
      id: 'backend_sub_lv1',
      axis: 'backend',
      title: '관통 출력 강화 (보조 Lv.1)',
      description: 'test',
      points: 30,
      isMainSkill: false,
      isBossBonus: true,
      currentLevel: 0,
      nextLevel: 1,
      stacksAdded: 1,
      stackProgressText: '보조 Lv.1 해금',
      statKey: 'evolution',
      value: 1,
    },
    'frontend'
  )
  assert.deepEqual(trackerB.getActiveDuos('frontend'), [])
  assert.equal(trackerB.getTopAxis(), 'backend')

  const mainChoiceB = trackerB.rollChoices(true, 'frontend').find((c) => c.axis === 'frontend')!
  assert.ok(mainChoiceB.duoPreview)
  assert.match(mainChoiceB.duoPreview, /풀스택 자동화/)

  const resB = trackerB.applyBrand(mainChoiceB, 'frontend')
  assert.equal(resB.nextMain, 'frontend')
  assert.deepEqual(trackerB.getActiveDuos('frontend'), ['fe_be'])
})

test('buildStyleProfile provides balanced tourist-mode presets for all 4 axes', () => {
  for (const axis of ALL_AXES) {
    const p = buildStyleProfile(axis)
    const sum = p.axes.frontend + p.axes.backend + p.axes.data + p.axes.system
    assert.equal(sum, 100)
    assert.equal(p.main_axis, axis)
    assert.notEqual(p.sub_axis, axis)
    assert.equal(p.mode, 'tourist')
    assert.ok(p.summon_summary.length > 0)
    assert.ok(p.recent_commits.length > 0)
  }
})

test('Stage 3+ universal light homing appears from Floor 2 boss and does not bump stacks', () => {
  const tracker = new SoulDriftTracker({ frontend: 60, backend: 20, data: 10, system: 10 }, 'frontend')

  const floor1Choices = tracker.rollChoices(true, 'frontend', 3, false)
  assert.equal(floor1Choices.some((c) => c.statKey === 'homing'), false)

  const floor2BossChoices = tracker.rollChoices(true, 'frontend', 6, false)
  const homing = floor2BossChoices.find((c) => c.statKey === 'homing')
  assert.ok(homing, 'room 6 boss choices should offer universal light homing')
  assert.equal(homing.stacksAdded, 0)

  const prevStacks = tracker.getAxisStacks()
  const res = tracker.applyBrand(homing, 'frontend')
  assert.equal(res.evolved, false)
  assert.deepEqual(tracker.getAxisStacks(), prevStacks)

  const afterPick = tracker.rollChoices(true, 'frontend', 9, true)
  assert.equal(afterPick.some((c) => c.statKey === 'homing'), false)
})
