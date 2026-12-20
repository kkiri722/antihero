import { ALL_AXES, AXIS_META, type AxisBreakdown, type BrandChoice, type RunVerdict, type SoulAxis } from './types'

const BRAND_POOL: Record<SoulAxis, Omit<BrandChoice, 'points'>[]> = {
  frontend: [
    { id: 'fe_haste', axis: 'frontend', title: '연사 최적화', description: '부적 발사 속도 +20%', statKey: 'fire_rate', value: 0.2 },
    { id: 'fe_dash', axis: 'frontend', title: '프레임 스킵 대시', description: '대시 쿨타임 -22% · 이동속도 +8%', statKey: 'dash_cd', value: 0.22 },
    { id: 'fe_crit', axis: 'frontend', title: '크리티컬 렌더', description: '치명타 확률 +12%', statKey: 'crit', value: 0.12 },
  ],
  backend: [
    { id: 'be_dmg', axis: 'backend', title: '고출력 워커', description: '모든 공격 피해량 +22%', statKey: 'damage', value: 0.22 },
    { id: 'be_cd', axis: 'backend', title: '비동기 파이프라인', description: '주혼 스킬 쿨타임 -20%', statKey: 'soul_cd', value: 0.2 },
    { id: 'be_heal', axis: 'backend', title: '자동 복구 훅', description: '체력 +25 즉시 회복 · 피해량 +10%', statKey: 'heal', value: 25 },
  ],
  data: [
    { id: 'da_heal', axis: 'data', title: '쿼리 흡수', description: '체력 +30 즉시 회복 · 치명타 +6%', statKey: 'heal', value: 30 },
    { id: 'da_cd', axis: 'data', title: '인덱스 가속', description: '주혼 스킬 쿨타임 -22%', statKey: 'soul_cd', value: 0.22 },
    { id: 'da_dmg', axis: 'data', title: '정규화 부식', description: '모든 공격 피해량 +18%', statKey: 'damage', value: 0.18 },
  ],
  system: [
    { id: 'sy_shield', axis: 'system', title: '커널 철벽', description: '방어막 +1 · 체력 +20 회복', statKey: 'shield', value: 1 },
    { id: 'sy_spd', axis: 'system', title: '제로카피 기동', description: '이동속도 +14% · 대시 쿨타임 -12%', statKey: 'move_speed', value: 0.14 },
    { id: 'sy_dmg', axis: 'system', title: '베어메탈 폭격', description: '모든 공격 피해량 +25%', statKey: 'damage', value: 0.25 },
  ],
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

function pickPersonaTitle(top: SoulAxis, second: SoulAxis, topPct: number, balanced: boolean): { title: string; comment: string } {
  if (balanced) {
    return {
      title: '찍먹과 융합의 바이브 마스터',
      comment: '눈에 띄는 좋은 건 다 섞어 기어코 굴려내는 유연한 해결사잖아.',
    }
  }
  if (topPct >= 60) {
    if (top === 'frontend') return { title: '픽셀에 미친 인터랙션 중독자', comment: '화려한 연사와 대시 손맛에 영혼을 판 감각파네.' }
    if (top === 'backend') return { title: '자동화 없인 못 사는 설계주의자', comment: '포탑 깔고 각 재며 안정적으로 판을 통제하는 아키텍트야.' }
    if (top === 'data') return { title: '지옥까지 정규화하는 쿼리 연금술사', comment: '적을 한곳에 모아 녹여버리는 계산적인 지속딜 장인이군.' }
    return { title: '맨몸으로 탄막 씹는 커널 무투가', comment: '피하기보다 패링과 맞딜로 정면 돌파하는 야수의 심장이야.' }
  }
  const pair = new Set<SoulAxis>([top, second])
  if (pair.has('frontend') && pair.has('backend')) return { title: '혼자 다 해먹는 육각형 풀스택', comment: '기동성과 화력 밸런스를 칼같이 맞춘 1인 빌더의 정석.' }
  if (pair.has('frontend') && pair.has('data')) return { title: '유도탄에 집착하는 대시보드 술사', comment: '화려한 연사에 유도·부식까지 챙긴 빈틈없는 실속파.' }
  if (pair.has('frontend') && pair.has('system')) return { title: '반응속도 0.1초 칼각 액션광', comment: '초고속 대시로 파고들어 근접 패링만 노리는 하이라이트 제조기.' }
  if (pair.has('backend') && pair.has('data')) return { title: '보스 피를 말려 죽이는 파이프라인 군주', comment: '포탑과 중력장으로 방 전체를 통제 구역으로 만드는 전략가.' }
  return { title: '절대 안 죽는 무중단 철벽 요새', comment: '실드·포탑·패링으로 지옥 한복판에 서버실을 짓는 중장갑파.' }
}

export class SoulDriftTracker {
  private readonly initial: AxisBreakdown
  private readonly points: AxisBreakdown

  constructor(initialAxes: AxisBreakdown) {
    this.initial = { ...initialAxes }
    this.points = { ...initialAxes }
  }

  getPercentages(): AxisBreakdown {
    return toPercentages(this.points)
  }

  getTopAxis(): SoulAxis {
    const pct = this.getPercentages()
    return [...ALL_AXES].sort((a, b) => pct[b] - pct[a])[0]
  }

  applyBrand(choice: BrandChoice, currentMain: SoulAxis): { nextMain: SoulAxis; evolved: boolean } {
    this.points[choice.axis] += choice.points
    const nextTop = this.getTopAxis()
    const evolved = nextTop !== currentMain
    return { nextMain: evolved ? nextTop : currentMain, evolved }
  }

  rollChoices(isBossBonus: boolean): BrandChoice[] {
    const shuffled = [...ALL_AXES].sort(() => Math.random() - 0.5).slice(0, 3)
    const pts = isBossBonus ? 30 : 18
    return shuffled.map((axis) => {
      const pool = BRAND_POOL[axis]
      const pick = pool[Math.floor(Math.random() * pool.length)]
      return { ...pick, points: pts }
    })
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
    const { title, comment: baseComment } = pickPersonaTitle(topAxis, secondAxis, finalAxes[topAxis], balanced)
    const comment =
      topAxis !== params.initialMain
        ? `입으로는 ${AXIS_META[params.initialMain].label}라더니, 손가락은 ${AXIS_META[topAxis].label}만 골라 찍잖아? ${baseComment}`
        : baseComment

    return {
      cleared: params.cleared,
      reachedRoom: params.reachedRoom,
      totalRooms: params.totalRooms,
      durationSec: Math.round(params.durationSec),
      kills: params.kills,
      initialAxes: { ...this.initial },
      finalAxes,
      driftRate,
      title,
      comment,
      topAxis,
      secondAxis,
      isPurebloodConsistent: driftRate <= 15,
    }
  }
}
