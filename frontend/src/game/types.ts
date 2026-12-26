export type SoulAxis = 'frontend' | 'backend' | 'data' | 'system'

export type DuoSynergyId = 'fe_be' | 'fe_data' | 'fe_sys' | 'be_data' | 'be_sys' | 'data_sys'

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
  startRoom?: number
  karmaHardMode?: boolean
}

export interface BrandChoice {
  id: string
  axis: SoulAxis
  title: string
  description: string
  points: number
  isMainSkill: boolean
  isBossBonus: boolean
  currentLevel: number
  nextLevel: number
  stacksAdded: number
  stackProgressText: string
  duoPreview?: string
  statKey:
    | 'fire_rate'
    | 'damage'
    | 'dash_cd'
    | 'soul_cd'
    | 'move_speed'
    | 'heal'
    | 'shield'
    | 'crit'
    | 'evolution'
    | 'homing'
  value: number
}

import type { RaidKey } from './raidMechanics.ts'

export interface RaidQteHudState {
  title: string
  keys: RaidKey[]
  index: number
  timeLeft: number
  maxTime: number
  wrongFlash: boolean
}

export interface RaidParryHudState {
  title: string
  progress: number
  inWindow: boolean
  windowPct: number
}

export interface Act2HudState {
  echoName: string
  echoHex: string
  coreName: string | null
  coreLevel: number
  coreHex: string
  parryCdPct: number
  parryReady: boolean
  parryCount: number
  parryOverchargeSec?: number
  overclockStacks: number
  anchorPlaced: boolean
  patches: { id: string; name: string; hex: string }[]
}

export interface HudSnapshot {
  act?: 1 | 2
  floor?: number
  bossRage?: boolean
  roomCleared?: boolean
  finisherReady?: boolean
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
  bossGroggySec?: number
  bossInvulnerable: boolean
  bossStatus: string | null
  soulCdPct: number
  dashCdPct: number
  awakeningPct: number
  mainAxis: SoulAxis
  subAxis: SoulAxis
  liveAxes: AxisBreakdown
  axisLevels: AxisBreakdown
  axisStacks: AxisBreakdown
  activeDuos: DuoSynergyId[]
  commitBubble: string | null
  shieldFileBubble: string | null
  evolvedNotice: string | null
  raidQte?: RaidQteHudState | null
  raidParry?: RaidParryHudState | null
  act2?: Act2HudState | null
}

export interface RunVerdict {
  act?: 1 | 2
  cleared: boolean
  reachedRoom: number
  totalRooms: number
  durationSec: number
  kills: number
  initialAxes: AxisBreakdown
  finalAxes: AxisBreakdown
  axisLevels?: AxisBreakdown
  driftRate: number
  title: string
  comment: string
  topAxis: SoulAxis
  secondAxis: SoulAxis
  isPurebloodConsistent: boolean
  karmaHardMode?: boolean
  hiddenEnding?: boolean
  act2Summary?: {
    echoName: string
    coreName: string | null
    coreLevel: number
    parryCount: number
    patchNames: string[]
  }
}

export const ALL_AXES: readonly SoulAxis[] = ['frontend', 'backend', 'data', 'system']

export const DUO_SYNERGY_META: Record<
  DuoSynergyId,
  { axes: readonly [SoulAxis, SoulAxis]; name: string; desc: string; hex: string }
> = {
  fe_be: {
    axes: ['frontend', 'backend'],
    name: '풀스택 자동화',
    desc: '대시 시 출발 지점에 3초 미니 워커 포탑 자동 투하',
    hex: '#38BDF8',
  },
  fe_data: {
    axes: ['frontend', 'data'],
    name: '데이터 드리븐 렌더',
    desc: '평타 적중 시 주변 적을 탄착점으로 살짝 끌어당김',
    hex: '#34D399',
  },
  fe_sys: {
    axes: ['frontend', 'system'],
    name: '제로 레이턴시 패링',
    desc: '대시 중 스친 적 탄막을 2배 유도 부적으로 즉시 반사',
    hex: '#FB7185',
  },
  be_data: {
    axes: ['backend', 'data'],
    name: '인덱스 가속 포탑',
    desc: '블랙홀에 묶인 적을 포탑이 2배 속도로 집중 사격',
    hex: '#A3E635',
  },
  be_sys: {
    axes: ['backend', 'system'],
    name: '방화벽 노드',
    desc: '설치된 포탑 반경 95px 안의 적 탄막을 자동 소멸',
    hex: '#FB923C',
  },
  data_sys: {
    axes: ['data', 'system'],
    name: '격리 트랜잭션',
    desc: '방어막 파괴 시 2초 소형 블랙홀 생성 + 체력 10 회복',
    hex: '#4ADE80',
  },
}

export const AXIS_META: Record<
  SoulAxis,
  {
    label: string
    short: string
    hex: string
    tint: number
    roleTag: string
    mainSkill: string
    mainDesc: string
    subSkill: string
    subDesc: string
    ultName: string
    ultDesc: string
    primaryLevels: readonly [string, string, string]
    mainLevels: readonly [string, string, string]
    passiveLevels: readonly [string, string, string]
  }
> = {
  frontend: {
    label: 'Frontend',
    short: 'FE',
    hex: '#38BDF8',
    tint: 0x38bdf8,
    roleTag: '화면 · 연사 · 체인',
    mainSkill: '화면 폭격',
    mainDesc: '부채꼴 5연사 + 0.3초 잔상 재사격',
    subSkill: '연쇄 스파크 평타',
    subDesc: '부적 탄속 +30% · 적중 시 인근 적 1명 연쇄 감전',
    ultName: '하이퍼 렌더 폭풍',
    ultDesc: '조준 방향으로 28발 관통 레이저 폭풍 난사 + 적 탄막 소멸',
    primaryLevels: [
      '고속 하늘빛 단일 부적',
      '쌍발 레이저 병렬 연사 (2발)',
      '3갈래 부채꼴 연사 + 적중 시 번개 스플래시',
    ],
    mainLevels: [
      '전방 5발 부채꼴 연사 + 잔상 재사격',
      '이벤트 전파 — 적중 시 주변 적 2명에게 연쇄 튕김',
      '초고속 폭풍 난사 — 18발 3연속 파동 + 3연타마다 크리티컬 섬광 폭발',
    ],
    passiveLevels: [
      '잔상 가속 — 대시 후 1.2초 연사 +25% + 시안 잔상',
      '연쇄 번개 — 대시 시 인근 적 3명 번개 타격 (34 피해)',
      '잔상 사격 — 대시 출발점에서 유도 부적 3발 발사',
    ],
  },
  backend: {
    label: 'Backend',
    short: 'BE',
    hex: '#F59E0B',
    tint: 0xf59e0b,
    roleTag: '서버 · 자동화 · 포탑',
    mainSkill: '자동 워커 포탑',
    mainDesc: '6.0초간 주변 적 자동 조준 수호 포탑 설치',
    subSkill: '관통 넉백 평타',
    subDesc: '평타 1회 관통 · 3타마다 강화 넉백 부적',
    ultName: '오토스케일 클러스터',
    ultDesc: '사방에 워커 포탑 4대 동시 투하(5.5초) + 전기 장벽 즉시 연결',
    primaryLevels: [
      '표준 황금 부적',
      '거대 황금 관통탄 (2회 관통 · 피해 +25%)',
      '관통탄 + 3타마다 유도 중량 미사일 추가 발사',
    ],
    mainLevels: [
      '6.0초간 자동 조준 워커 포탑 1대 설치',
      '오토스케일링 — 포탑 최대 2대(7.5초) + 3발마다 관통 레이저',
      '로드밸런싱 전기장벽 — 포탑 최대 2대(8.5초) + 포탑 사이 전기 장벽 연결',
    ],
    passiveLevels: [
      '공전 드론 — 주위를 도는 미니 드론 1기 (2.0초 자동탄)',
      '드론 오버클럭 — 드론 발사 주기 1.4초로 가속',
      '관통 지원빔 — 3타마다 관통빔 + 포탑/드론 피해 +20%',
    ],
  },
  data: {
    label: 'Data·DB',
    short: 'DATA',
    hex: '#4ADE80',
    tint: 0x4ade80,
    roleTag: '수집 · 블랙홀 · 연결',
    mainSkill: '데이터 블랙홀',
    mainDesc: '3.5초간 적을 끌어모아 감속·부식시키는 중력장',
    subSkill: '부식 강화 평타',
    subDesc: '적중 시 3초 중첩 부식 지속 피해 (+1중첩)',
    ultName: '테이블 드롭 대블랙홀',
    ultDesc: '전장 전체를 끌어당기는 초대형 블랙홀(4.5초) + 대폭발',
    primaryLevels: [
      '넓은 부식 부적 (적중 시 부식 2중첩)',
      '쌍발 부식 부적 (2발 · 부식 2중첩)',
      '쌍발 부식 + 부식 상태 적 처치 시 초록 연쇄 폭발',
    ],
    mainLevels: [
      '3.5초간 적을 끌어모아 감속·부식시키는 중력장',
      'JOIN 피해 공유 — 1.35배 대형 블랙홀 + 안의 적 전원 피해 35% 실시간 연결',
      '인덱스 대폭발 — 1.5배 초대형 소용돌이 + 종료 시 대폭발·처치당 쿨타임 1.2초 감소',
    ],
    passiveLevels: [
      '부식 부여 — 평타 적중 시 초록 부식 링 + 3초 도트 피해',
      '부식 수확 — 부식 적 처치 시 초록 폭발(90px) + HP +5',
      '미니 흡인파 — 평타 5타마다 적들을 끌어모으는 녹색 파동',
    ],
  },
  system: {
    label: 'System·Infra',
    short: 'SYS',
    hex: '#F87171',
    tint: 0xf87171,
    roleTag: '충격파 · 방벽 · 탄막 파쇄',
    mainSkill: '방화벽 파쇄파',
    mainDesc: '조준 방향으로 적 탄막을 지우며 관통하는 거대 방화벽 충격파 발사',
    subSkill: '거대 철벽 평타',
    subDesc: '부적 크기 +35% · 방 입장 시 보호막 1칸',
    ultName: '커널 강제종료',
    ultDesc: '3.5초 무적 요새 + 방어막 +2 + 0.45초마다 전방위 철벽 충격파 연쇄 포격',
    primaryLevels: [
      '중량 붉은 부적',
      '중량 부적 + 2타마다 전진하는 강화 붉은 충격파 검기',
      '거대 관통 철벽 부적 + 3타마다 착탄 충격파 폭발(95px · 강한 경직)',
    ],
    mainLevels: [
      '조준 방향 방화벽 충격파(관통 · 근거리 탄막 소멸) + 근접 폭발',
      '리버스 프록시 파쇄 — 2갈래 충격파 + 근거리 탄막 최대 4발 1.6배 유도 반사',
      '무중단 커널 강타 — 3갈래 충격파 + 탄막 2발 이상 소거 시 보호막 +1(쿨 10s, 최대 2) + 1.6초 회전 반사 링',
    ],
    passiveLevels: [
      '공전 철벽 — 주위를 도는 붉은 방패 1개 (탄막 1발 삭제 · 6.5초 복구)',
      '충격 방벽 — 방패/보호막 파괴 시 탄막 소거 + 충격파(55 피해)',
      '자동 복구 — 10초마다 보호막 1칸 자동 재생 (최대 2)',
    ],
  },
}
