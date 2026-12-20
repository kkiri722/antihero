export type SoulAxis = 'frontend' | 'backend' | 'data' | 'system'

export interface AxisBreakdown {
  frontend: number
  backend: number
  data: number
  system: number
}

interface RepoTrait {
  id: string
  name: string
  default_effect: string
  inverted_effect: string
}

export interface RepoSoulProfile {
  owner: string
  repo: string
  mode: 'soul' | 'solo' | 'tourist'
  is_blank_slate: boolean
  axes: AxisBreakdown
  main_axis: SoulAxis
  sub_axis: SoulAxis
  is_pureblood: boolean
  max_hp: number
  base_cooldown_mult: number
  crit_chance: number
  stars: number
  days_inactive: number
  open_issues: number
  traits: RepoTrait[]
  recent_commits: string[]
  key_files: string[]
  summon_summary: string
  github_url?: string | null
}

export interface RunConfig {
  profile: RepoSoulProfile
  mainAxis: SoulAxis
  subAxis: SoulAxis
  invertTraits: boolean
}

export interface BrandChoice {
  id: string
  axis: SoulAxis
  title: string
  description: string
  points: number
  statKey: 'fire_rate' | 'damage' | 'dash_cd' | 'soul_cd' | 'move_speed' | 'heal' | 'shield' | 'crit'
  value: number
}

export interface HudSnapshot {
  hp: number
  maxHp: number
  shield: number
  room: number
  totalRooms: number
  roomLabel: string
  enemiesLeft: number
  bossName: string | null
  bossBanner: string | null
  bossHp: number
  bossMaxHp: number
  soulCdPct: number
  dashCdPct: number
  awakeningPct: number
  mainAxis: SoulAxis
  subAxis: SoulAxis
  liveAxes: AxisBreakdown
  commitBubble: string | null
  shieldFileBubble: string | null
  evolvedNotice: string | null
}

export interface RunVerdict {
  cleared: boolean
  reachedRoom: number
  totalRooms: number
  durationSec: number
  kills: number
  initialAxes: AxisBreakdown
  finalAxes: AxisBreakdown
  driftRate: number
  title: string
  comment: string
  topAxis: SoulAxis
  secondAxis: SoulAxis
  isPurebloodConsistent: boolean
}

export const ALL_AXES: readonly SoulAxis[] = ['frontend', 'backend', 'data', 'system']

export const AXIS_META: Record<
  SoulAxis,
  {
    label: string
    short: string
    hex: string
    tint: number
    mainSkill: string
    mainDesc: string
    subSkill: string
    subDesc: string
  }
> = {
  frontend: {
    label: 'Frontend',
    short: 'FE',
    hex: '#38BDF8',
    tint: 0x38bdf8,
    mainSkill: '렌더 플래시',
    mainDesc: '부채꼴 5연사 + 0.3초 잔상 재사격',
    subSkill: '연쇄 스파크 각인',
    subDesc: '부적 탄속 +30% · 인근 적 1명 연쇄 감전',
  },
  backend: {
    label: 'Backend',
    short: 'BE',
    hex: '#F59E0B',
    tint: 0xf59e0b,
    mainSkill: '워커 포탑',
    mainDesc: '6초간 주변 원귀 자동 조준 수호 포탑 설치',
    subSkill: '관통 넉백 각인',
    subDesc: '평타 1회 관통 · 3타마다 강화 넉백 부적',
  },
  data: {
    label: 'Data·DB',
    short: 'DATA',
    hex: '#4ADE80',
    tint: 0x4ade80,
    mainSkill: '쿼리 싱크홀',
    mainDesc: '3.5초간 적을 끌어모아 감속·부식시키는 중력장',
    subSkill: '유도 부식 각인',
    subDesc: '미세 유도 성능 · 3초 중첩 부식 도트 피해',
  },
  system: {
    label: 'System·Infra',
    short: 'SYS',
    hex: '#F87171',
    tint: 0xf87171,
    mainSkill: '커널 패링',
    mainDesc: '전방 적 탄막 즉시 소멸 + 충격파 반격 베기',
    subSkill: '거대화 철벽 실드',
    subDesc: '부적 크기 +35% · 방 입장 시 1회 보호막',
  },
}
