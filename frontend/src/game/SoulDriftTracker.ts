import {
  ALL_AXES,
  AXIS_META,
  DUO_SYNERGY_META,
  type AxisBreakdown,
  type BrandChoice,
  type DuoSynergyId,
  type RunVerdict,
  type SoulAxis,
} from './types.ts'

const MAIN_TITLES: Record<SoulAxis, readonly [string, string, string]> = {
  frontend: ['화면 폭격', '이벤트 전파 (Lv.2)', '초고속 폭풍 난사 (Lv.3)'],
  backend: ['자동 워커 포탑', '오토스케일링 (Lv.2)', '로드밸런싱 삼각진 (Lv.3)'],
  data: ['데이터 블랙홀', 'JOIN 피해 공유 (Lv.2)', '인덱스 대폭발 (Lv.3)'],
  system: ['방화벽 파쇄파', '리버스 프록시 파쇄 (Lv.2)', '무중단 커널 강타 (Lv.3)'],
}

const PASSIVE_TITLES: Record<SoulAxis, readonly [string, string, string]> = {
  frontend: ['연사 최적화 (보조 Lv.1)', '대시 잔상 사격 (보조 Lv.2)', '치명타 경직 (보조 Lv.3)'],
  backend: ['관통 출력 강화 (보조 Lv.1)', '백그라운드 드론 (보조 Lv.2)', '워커 오버클럭 (보조 Lv.3)'],
  data: ['부식 강화탄 (보조 Lv.1)', '데이터 흡수 (보조 Lv.2)', '독파동 폭발 (보조 Lv.3)'],
  system: ['방어막 증설 (보조 Lv.1)', '충격 방벽 (보조 Lv.2)', '자동 복구 방벽 (보조 Lv.3)'],
}

const OVERDRIVE_BOOST: Record<
  SoulAxis,
  { title: string; description: string; statKey: BrandChoice['statKey']; value: number }
> = {
  frontend: {
    title: '화면 폭격 오버드라이브',
    description: '이미 최고 진화 달성! 연사속도 +18% · 치명타 +8%',
    statKey: 'fire_rate',
    value: 0.18,
  },
  backend: {
    title: '워커 클러스터 오버드라이브',
    description: '이미 최고 진화 달성! 모든 피해 +20%',
    statKey: 'damage',
    value: 0.2,
  },
  data: {
    title: '블랙홀 오버드라이브',
    description: '이미 최고 진화 달성! 주력 쿨타임 -15% · 체력 +25',
    statKey: 'soul_cd',
    value: 0.15,
  },
  system: {
    title: '철벽 방화벽 오버드라이브',
    description: '이미 최고 진화 달성! 방어막 +1 · 체력 +30',
    statKey: 'shield',
    value: 1,
  },
}

const DUO_IDS = Object.keys(DUO_SYNERGY_META) as DuoSynergyId[]

export function getDuoId(a: SoulAxis, b: SoulAxis): DuoSynergyId | null {
  if (a === b) return null
  for (const id of DUO_IDS) {
    const [x, y] = DUO_SYNERGY_META[id].axes
    if ((x === a && y === b) || (x === b && y === a)) return id
  }
  return null
}

export function getActiveDuos(levels: AxisBreakdown, mainAxis: SoulAxis): DuoSynergyId[] {
  if (levels[mainAxis] < 2) return []
  const out: DuoSynergyId[] = []
  for (const other of ALL_AXES) {
    if (other === mainAxis || levels[other] < 1) continue
    const duoId = getDuoId(mainAxis, other)
    if (duoId) out.push(duoId)
  }
  return out
}

function computeLevel(stacks: number, isMainSkill: boolean): number {
  if (isMainSkill) {
    return Math.min(3, 1 + stacks)
  }
  return Math.min(3, stacks)
}

function toPercentages(raw: AxisBreakdown): AxisBreakdown {
  const sum = raw.frontend + raw.backend + raw.data + raw.system
  if (sum <= 0) return { frontend: 25, backend: 25, data: 25, system: 25 }
  const exact = ALL_AXES.map((k) => ({ k, v: (raw[k] / sum) * 100 }))
  const out: AxisBreakdown = { frontend: 0, backend: 0, data: 0, system: 0 }
  for (const e of exact) out[e.k] = Math.floor(e.v)
  let rem = 100 - (out.frontend + out.backend + out.data + out.system)
  exact.sort((a, b) => (b.v - Math.floor(b.v)) - (a.v - Math.floor(a.v)))
  for (const e of exact) {
    if (rem <= 0) break
    out[e.k] += 1
    rem -= 1
  }
  return out
}

function pickPersonaTitle(
  top: SoulAxis,
  second: SoulAxis,
  topPct: number,
  balanced: boolean
): { title: string; comment: string } {
  if (balanced) {
    return {
      title: '찍먹과 융합의 바이브 마스터',
      comment: '눈에 띄는 좋은 건 다 섞어 기어코 굴려내는 유연한 해결사잖아.',
    }
  }
  if (topPct >= 60) {
    if (top === 'frontend')
      return { title: '픽셀에 미친 인터랙션 중독자', comment: '화려한 연사와 대시 손맛에 영혼을 판 감각파네.' }
    if (top === 'backend')
      return { title: '자동화 없인 못 사는 설계주의자', comment: '포탑 깔고 각 재며 안정적으로 판을 통제하는 아키텍트야.' }
    if (top === 'data')
      return { title: '지옥까지 정규화하는 쿼리 연금술사', comment: '적을 한곳에 모아 녹여버리는 계산적인 지속딜 장인이군.' }
    return { title: '맨몸으로 탄막 씹는 커널 무투가', comment: '피하기보다 패링과 맞딜로 정면 돌파하는 야수의 심장이야.' }
  }
  const pair = new Set<SoulAxis>([top, second])
  if (pair.has('frontend') && pair.has('backend'))
    return { title: '혼자 다 해먹는 육각형 풀스택', comment: '기동성과 화력 밸런스를 칼같이 맞춘 1인 빌더의 정석.' }
  if (pair.has('frontend') && pair.has('data'))
    return { title: '유도탄에 집착하는 대시보드 술사', comment: '화려한 연사에 유도·부식까지 챙긴 빈틈없는 실속파.' }
  if (pair.has('frontend') && pair.has('system'))
    return { title: '반응속도 0.1초 칼각 액션광', comment: '초고속 대시로 파고들어 근접 패링만 노리는 하이라이트 제조기.' }
  if (pair.has('backend') && pair.has('data'))
    return { title: '보스 피를 말려 죽이는 파이프라인 군주', comment: '포탑과 중력장으로 방 전체를 통제 구역으로 만드는 전략가.' }
  return { title: '절대 안 죽는 무중단 철벽 요새', comment: '실드·포탑·패링으로 지옥 한복판에 서버실을 짓는 중장갑파.' }
}

export class SoulDriftTracker {
  private readonly initial: AxisBreakdown
  private readonly points: AxisBreakdown
  private readonly stacks: AxisBreakdown = { frontend: 0, backend: 0, data: 0, system: 0 }
  private readonly fixedMain: SoulAxis

  constructor(initialAxes: AxisBreakdown, mainAxis?: SoulAxis) {
    this.initial = { ...initialAxes }
    this.points = { ...initialAxes }
    this.fixedMain =
      mainAxis ?? [...ALL_AXES].sort((a, b) => initialAxes[b] - initialAxes[a])[0]
  }

  getPercentages(): AxisBreakdown {
    return toPercentages(this.points)
  }

  getTopAxis(): SoulAxis {
    const pct = this.getPercentages()
    return [...ALL_AXES].sort((a, b) => pct[b] - pct[a])[0]
  }

  getAxisLevel(axis: SoulAxis, mainAxis: SoulAxis = this.fixedMain): number {
    return computeLevel(this.stacks[axis], axis === mainAxis)
  }

  getAxisLevels(mainAxis: SoulAxis = this.fixedMain): AxisBreakdown {
    return {
      frontend: this.getAxisLevel('frontend', mainAxis),
      backend: this.getAxisLevel('backend', mainAxis),
      data: this.getAxisLevel('data', mainAxis),
      system: this.getAxisLevel('system', mainAxis),
    }
  }

  getAxisStacks(): AxisBreakdown {
    return { ...this.stacks }
  }

  getActiveDuos(mainAxis: SoulAxis = this.fixedMain): DuoSynergyId[] {
    return getActiveDuos(this.getAxisLevels(mainAxis), mainAxis)
  }

  applyBrand(
    choice: BrandChoice,
    currentMain: SoulAxis = this.fixedMain
  ): {
    nextMain: SoulAxis
    evolved: boolean
    prevLevel: number
    newLevel: number
    isMainSkill: boolean
  } {
    const isMainSkill = choice.axis === currentMain
    const prevLevel = this.getAxisLevel(choice.axis, currentMain)
    this.points[choice.axis] += choice.points
    this.stacks[choice.axis] += choice.stacksAdded
    const newLevel = this.getAxisLevel(choice.axis, currentMain)
    return {
      nextMain: currentMain,
      evolved: newLevel > prevLevel,
      prevLevel,
      newLevel,
      isMainSkill,
    }
  }

  private buildChoiceForAxis(
    axis: SoulAxis,
    mainAxis: SoulAxis,
    isBossBonus: boolean
  ): BrandChoice {
    const meta = AXIS_META[axis]
    const isMainSkill = axis === mainAxis
    const stacksAdded = 1
    const points = isBossBonus ? 30 : 20
    const curStacks = this.stacks[axis]
    const nextStacks = curStacks + stacksAdded
    const currentLevel = computeLevel(curStacks, isMainSkill)
    const nextLevel = computeLevel(nextStacks, isMainSkill)

    const currentLevels = this.getAxisLevels(mainAxis)
    const currentDuos = getActiveDuos(currentLevels, mainAxis)
    const nextLevels: AxisBreakdown = { ...currentLevels, [axis]: nextLevel }
    const newlyUnlockedDuos = getActiveDuos(nextLevels, mainAxis).filter((id) => !currentDuos.includes(id))
    const duoPreview =
      newlyUnlockedDuos.length > 0
        ? newlyUnlockedDuos.length === 1
          ? `⚡ 듀오 해금 · ${DUO_SYNERGY_META[newlyUnlockedDuos[0]].name}: ${DUO_SYNERGY_META[newlyUnlockedDuos[0]].desc}`
          : `⚡ 듀오 ${newlyUnlockedDuos.length}종 동시 해금! (${newlyUnlockedDuos
              .map((id) => DUO_SYNERGY_META[id].name)
              .join(' · ')})`
        : undefined

    // Case 1: Already at max level (Lv.3)
    if (currentLevel >= 3) {
      const ov = OVERDRIVE_BOOST[axis]
      return {
        id: `${axis}_ov_${curStacks}`,
        axis,
        title: ov.title,
        description: ov.description,
        points,
        isMainSkill,
        isBossBonus,
        currentLevel,
        nextLevel,
        stacksAdded,
        stackProgressText: 'MAX 오버드라이브',
        duoPreview,
        statKey: ov.statKey,
        value: ov.value,
      }
    }

    // Case 2: Every pre-MAX Boss pick advances +1 full level immediately!
    if (isMainSkill) {
      const title = MAIN_TITLES[axis][nextLevel - 1]
      const desc = `평타: ${meta.primaryLevels[nextLevel - 1]} / 스킬: ${meta.mainLevels[nextLevel - 1]}`
      const progressText =
        nextLevel === 3
          ? '⚡ 주력 Lv.2 → Lv.3 최종 각성!'
          : '⚡ 주력 Lv.1 → Lv.2 각성!'
      return {
        id: `${axis}_main_lv${nextLevel}`,
        axis,
        title,
        description: desc,
        points,
        isMainSkill: true,
        isBossBonus,
        currentLevel,
        nextLevel,
        stacksAdded,
        stackProgressText: progressText,
        duoPreview,
        statKey: 'evolution',
        value: nextLevel,
      }
    }

    const title = PASSIVE_TITLES[axis][nextLevel - 1]
    const desc = meta.passiveLevels[nextLevel - 1]
    const progressText =
      currentLevel === 0 ? '보조 Lv.1 해금' : `⚡ 보조 Lv.${currentLevel} → Lv.${nextLevel}`
    return {
      id: `${axis}_sub_lv${nextLevel}`,
      axis,
      title,
      description: desc,
      points,
      isMainSkill: false,
      isBossBonus,
      currentLevel,
      nextLevel,
      stacksAdded,
      stackProgressText: progressText,
      duoPreview,
      statKey: 'evolution',
      value: nextLevel,
    }
  }

  rollChoices(
    isBossBonus: boolean,
    mainAxis: SoulAxis = this.fixedMain,
    currentRoom = 1,
    hasLightHoming = false
  ): BrandChoice[] {
    if (isBossBonus && currentRoom >= 6 && !hasLightHoming) {
      const oneOther = ALL_AXES.filter((a) => a !== mainAxis).sort(() => Math.random() - 0.5)[0]
      const homingChoice: BrandChoice = {
        id: 'universal_light_homing',
        axis: mainAxis,
        title: '미세 유도 보정',
        description: '모든 평타 부적이 조준 전방 ±50° 안의 적을 부드럽게 추적 (전 직군 공용 선택)',
        points: 15,
        isMainSkill: false,
        isBossBonus: true,
        currentLevel: 0,
        nextLevel: 0,
        stacksAdded: 0,
        stackProgressText: '3층+ 공용 선택 · 전방 보정',
        statKey: 'homing',
        value: 1,
      }
      return [
        this.buildChoiceForAxis(mainAxis, mainAxis, isBossBonus),
        this.buildChoiceForAxis(oneOther, mainAxis, isBossBonus),
        homingChoice,
      ].sort(() => Math.random() - 0.5)
    }
    const others = ALL_AXES.filter((a) => a !== mainAxis).sort(() => Math.random() - 0.5).slice(0, 2)
    const pickedAxes = [mainAxis, ...others].sort(() => Math.random() - 0.5)
    return pickedAxes.map((axis) => this.buildChoiceForAxis(axis, mainAxis, isBossBonus))
  }

  buildVerdict(params: {
    cleared: boolean
    reachedRoom: number
    totalRooms: number
    durationSec: number
    kills: number
    initialMain: SoulAxis
  }): RunVerdict {
    const finalAxes = this.getPercentages()
    const ordered = [...ALL_AXES].sort((a, b) => finalAxes[b] - finalAxes[a])
    const topAxis = ordered[0]
    const secondAxis = ordered[1]
    const balanced = finalAxes[topAxis] <= 32 && finalAxes[ordered[3]] >= 18
    const driftRate = Math.round(
      ALL_AXES.reduce((acc, k) => acc + Math.abs(finalAxes[k] - this.initial[k]), 0) / 2
    )
    const { title, comment: baseComment } = pickPersonaTitle(
      topAxis,
      secondAxis,
      finalAxes[topAxis],
      balanced
    )
    const comment =
      topAxis !== params.initialMain
        ? `시작은 ${AXIS_META[params.initialMain].label}였는데, 강화 선택은 ${AXIS_META[topAxis].label} 쪽을 더 눌렀네? ${baseComment}`
        : baseComment

    return {
      cleared: params.cleared,
      reachedRoom: params.reachedRoom,
      totalRooms: params.totalRooms,
      durationSec: Math.round(params.durationSec),
      kills: params.kills,
      initialAxes: { ...this.initial },
      finalAxes,
      axisLevels: this.getAxisLevels(params.initialMain),
      driftRate,
      title,
      comment,
      topAxis,
      secondAxis,
      isPurebloodConsistent: driftRate <= 15,
    }
  }
}
