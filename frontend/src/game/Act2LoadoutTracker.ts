import type { SoulAxis } from './types.ts'

export type LegacyEchoId = 'afterimage_frame' | 'retry_queue' | 'tx_trace' | 'last_firewall'

export type MutationCoreId = 'blood_compile' | 'packet_parry' | 'overclock_chain' | 'tx_anchor'

export type ForbiddenPatchId =
  | 'oom_surge'
  | 'nocache_serial'
  | 'sudo_unlock'
  | 'glass_cannon'
  | 'zombie_thread'
  | 'dirty_read'
  | 'unsafe_pointer'
  | 'hot_reload'

export type Act2ChoiceKind = 'mutation_core' | 'forbidden_patch' | 'core_evolution'

export interface Act2ChoiceCard {
  readonly kind: Act2ChoiceKind
  readonly id: string
  readonly title: string
  readonly subtitle: string
  readonly pro: string
  readonly con?: string
  readonly hex: string
  readonly badge: string
}

export const LEGACY_ECHO_FROM_AXIS: Record<SoulAxis, LegacyEchoId> = {
  frontend: 'afterimage_frame',
  backend: 'retry_queue',
  data: 'tx_trace',
  system: 'last_firewall',
}

export const LEGACY_ECHO_META: Record<
  LegacyEchoId,
  { readonly name: string; readonly hex: string; readonly summary: string; readonly synergy: string }
> = {
  afterimage_frame: {
    name: '잔상 프레임',
    hex: '#38BDF8',
    summary: '대시 거리 +18% · 방마다 대시 중 피격 1회 무효',
    synergy: '8층 사슬 절단 · 10층 롤백 회피',
  },
  retry_queue: {
    name: '재시도 큐',
    hex: '#F59E0B',
    summary: '변이 코어 쿨타임 -18% · 기믹 오브젝트 피해 +35%',
    synergy: '7층 압축 장갑 · 12층 루트 룬',
  },
  tx_trace: {
    name: '트랜잭션 흔적',
    hex: '#4ADE80',
    summary: '적중 시 3초 표식 (받는 피해 +15% · 분열/부활 억제)',
    synergy: '7층 슬라임 분열 · 8층 좀비 잔해',
  },
  last_firewall: {
    name: '최후의 방화벽',
    hex: '#F87171',
    summary: '방 진입 시 방벽 +1 · F 패링 반사탄 위력 +40%',
    synergy: '블러드 컴파일 생존 · 7·11층 패링 폭딜',
  },
}

export const MUTATION_CORE_META: Record<
  MutationCoreId,
  {
    readonly name: string
    readonly hex: string
    readonly tint: number
    readonly roleTag: string
    readonly cdSec: number
    readonly levels: readonly [string, string, string]
  }
> = {
  blood_compile: {
    name: '블러드 컴파일',
    hex: '#F43F5E',
    tint: 0xf43f5e,
    roleTag: '하이리스크 폭딜 · 흡혈',
    cdSec: 4.2,
    levels: [
      'HP/방벽 소모 → 관통 과부하 빔 + 적중 흡혈',
      '빔 폭 · 피해 · 흡혈량 확대',
      '처치 시 소모 HP 전액 회수 + 과부하 폭발',
    ],
  },
  packet_parry: {
    name: '패킷 패링',
    hex: '#22D3EE',
    tint: 0x22d3ee,
    roleTag: '카운터 · 탄막 지우개',
    cdSec: 3.6,
    levels: [
      '전방 탄막 삭제/3배 반사 · F 판정 +0.08s/+24px',
      '반사탄 탄속 · 관통 상승',
      '패링 시 전방위 충격파 + 반사탄 유도',
    ],
  },
  overclock_chain: {
    name: '오버클럭 체인',
    hex: '#FACC15',
    tint: 0xfacc15,
    roleTag: '가속 연쇄 · 기동 폭딜',
    cdSec: 4.5,
    levels: [
      '즉시 오버클럭 +2스택 (최대 5스택 이속·연사·치명)',
      '스택 유지 시간 연장 + 방전 파동 강화',
      '피격 시 1스택만 소실 + 5스택 연쇄 번개',
    ],
  },
  tx_anchor: {
    name: '트랜잭션 앵커',
    hex: '#A78BFA',
    tint: 0xa78bfa,
    roleTag: '전술 설치 · 복귀 관통',
    cdSec: 2.8,
    levels: [
      '앵커 설치 → 재시전 복귀 경로 관통·기절(1.2초)',
      '복귀 경로 폭 확대 + 쿨타임 단축',
      '복귀 경로 적 탄막 전부 삭제 + 기절 2배',
    ],
  },
}

export const FORBIDDEN_PATCH_META: Record<
  ForbiddenPatchId,
  {
    readonly name: string
    readonly hex: string
    readonly pro: string
    readonly con: string
    readonly recommended: string
  }
> = {
  oom_surge: {
    name: 'OOM 폭주',
    hex: '#EF4444',
    pro: '모든 공격 피해 +40%',
    con: '최대 HP -15%',
    recommended: '블러드 / 오버클럭',
  },
  nocache_serial: {
    name: '노캐시 직렬화',
    hex: '#38BDF8',
    pro: '변이 코어 쿨타임 -35%',
    con: 'Q 평타 연사 -18%',
    recommended: '앵커 / 패킷',
  },
  sudo_unlock: {
    name: '강제 언락 (sudo)',
    hex: '#F59E0B',
    pro: '기믹·실드 피해 +60%',
    con: '함정 예고 -0.2초 (최소 0.8초)',
    recommended: '공용',
  },
  glass_cannon: {
    name: '유리 대포 패치',
    hex: '#22D3EE',
    pro: 'F 패링 성공 후 4초간 피해 2배',
    con: '피격 시 추가 경직 +0.15초',
    recommended: '패킷 패링',
  },
  zombie_thread: {
    name: '좀비 스레드',
    hex: '#FACC15',
    pro: '치명타 피해 +45% · 처치 시 이속 +25%',
    con: '1.5초 이상 정지 시 미세 과열 피해',
    recommended: '오버클럭 체인',
  },
  dirty_read: {
    name: '더티 리드',
    hex: '#4ADE80',
    pro: '탄막 2발 패링/삭제마다 임시 방벽 +1',
    con: '방 클리어 회복량 -50%',
    recommended: '블러드 컴파일',
  },
  unsafe_pointer: {
    name: '언세이프 포인터',
    hex: '#A78BFA',
    pro: '대시 절단/관통 피해 2.5배',
    con: '대시 쿨타임 +0.25초',
    recommended: '8층 특화 / 공용',
  },
  hot_reload: {
    name: '핫 리로드',
    hex: '#FB923C',
    pro: '방 진입 후 첫 5초 연사·이속 +35%',
    con: '15초 경과 시 받는 피해 +15%',
    recommended: '속공 빌드',
  },
}

const ALL_CORE_IDS: readonly MutationCoreId[] = [
  'blood_compile',
  'packet_parry',
  'overclock_chain',
  'tx_anchor',
]

const ALL_PATCH_IDS: readonly ForbiddenPatchId[] = [
  'oom_surge',
  'nocache_serial',
  'sudo_unlock',
  'glass_cannon',
  'zombie_thread',
  'dirty_read',
  'unsafe_pointer',
  'hot_reload',
]

export const ACT2_DAMAGE_MULT_CAP = 2.0
export const ACT2_TELEGRAPH_MIN_SEC = 0.8
export const ACT2_BASE_PARRY_CD = 1.1
export const ACT2_BASE_PARRY_WINDOW = 0.3
export const ACT2_BASE_PARRY_RADIUS = 112

export class Act2LoadoutTracker {
  readonly legacyEcho: LegacyEchoId
  mutationCore: MutationCoreId | null = null
  coreLevel: 0 | 1 | 2 | 3 = 0
  readonly patches: ForbiddenPatchId[] = []
  parryCount = 0
  overclockStacks = 0
  overclockTimer = 0
  parryBuffTimer = 0
  baseParryOverchargeTimer = 0
  killHasteTimer = 0
  roomElapsed = 0
  stillTimer = 0
  dashGuardAvailable = false
  parryOrbCounter = 0

  constructor(axis: SoulAxis) {
    this.legacyEcho = LEGACY_ECHO_FROM_AXIS[axis]
  }

  hasPatch(id: ForbiddenPatchId): boolean {
    return this.patches.includes(id)
  }

  onRoomEnter(): void {
    this.roomElapsed = 0
    this.stillTimer = 0
    this.dashGuardAvailable = this.legacyEcho === 'afterimage_frame'
  }

  tick(dt: number, isMoving: boolean): { overheatTickDmg: number } {
    this.roomElapsed += dt
    if (this.parryBuffTimer > 0) this.parryBuffTimer = Math.max(0, this.parryBuffTimer - dt)
    if (this.baseParryOverchargeTimer > 0) {
      this.baseParryOverchargeTimer = Math.max(0, this.baseParryOverchargeTimer - dt)
    }
    if (this.killHasteTimer > 0) this.killHasteTimer = Math.max(0, this.killHasteTimer - dt)
    if (this.overclockTimer > 0) {
      this.overclockTimer = Math.max(0, this.overclockTimer - dt)
      if (this.overclockTimer <= 0) this.overclockStacks = 0
    }

    let overheatTickDmg = 0
    if (this.hasPatch('zombie_thread')) {
      if (isMoving) {
        this.stillTimer = 0
      } else {
        this.stillTimer += dt
        if (this.stillTimer >= 1.5) {
          this.stillTimer = 1.0
          overheatTickDmg = 3
        }
      }
    }
    return { overheatTickDmg }
  }

  addOverclockStacks(amount: number): void {
    if (this.mutationCore !== 'overclock_chain') return
    this.overclockStacks = Math.min(5, this.overclockStacks + amount)
    this.overclockTimer = this.coreLevel >= 2 ? 6.5 : 4.2
  }

  onHeroHit(): void {
    if (this.mutationCore === 'overclock_chain' && this.overclockStacks > 0) {
      this.overclockStacks =
        this.coreLevel >= 3 ? Math.max(0, this.overclockStacks - 1) : Math.floor(this.overclockStacks / 2)
    }
  }

  onEnemyKilled(): void {
    if (this.hasPatch('zombie_thread')) {
      this.killHasteTimer = 2.4
    }
    this.addOverclockStacks(1)
  }

  onParrySuccess(clearedOrbs: number): { grantedShield: boolean } {
    this.parryCount += 1
    this.baseParryOverchargeTimer = 2.8
    if (this.hasPatch('glass_cannon')) {
      this.parryBuffTimer = 4.0
    }
    let grantedShield = false
    if (this.hasPatch('dirty_read') && clearedOrbs > 0) {
      this.parryOrbCounter += clearedOrbs
      if (this.parryOrbCounter >= 2) {
        this.parryOrbCounter %= 2
        grantedShield = true
      }
    }
    return { grantedShield }
  }

  rollCoreChoices(): Act2ChoiceCard[] {
    return ALL_CORE_IDS.map((id) => {
      const m = MUTATION_CORE_META[id]
      return {
        kind: 'mutation_core',
        id,
        title: m.name,
        subtitle: m.roleTag,
        pro: m.levels[0],
        hex: m.hex,
        badge: '변이 코어 Lv.1',
      }
    })
  }

  rollPatchChoices(count = 3, rand: () => number = Math.random): Act2ChoiceCard[] {
    const pool = ALL_PATCH_IDS.filter((id) => !this.patches.includes(id))
    const copy = [...pool]
    for (let i = copy.length - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1))
      const tmp = copy[i]
      copy[i] = copy[j]
      copy[j] = tmp
    }
    return copy.slice(0, Math.min(count, copy.length)).map((id) => {
      const m = FORBIDDEN_PATCH_META[id]
      return {
        kind: 'forbidden_patch',
        id,
        title: m.name,
        subtitle: `추천: ${m.recommended}`,
        pro: m.pro,
        con: m.con,
        hex: m.hex,
        badge: '금지된 패치',
      }
    })
  }

  applyChoice(card: Act2ChoiceCard): { notice: string; maxHpDelta: number } {
    if (card.kind === 'mutation_core') {
      const id = card.id as MutationCoreId
      this.mutationCore = id
      this.coreLevel = 1
      return { notice: `⚡ 변이 코어 장착: ${MUTATION_CORE_META[id].name} Lv.1`, maxHpDelta: 0 }
    }
    if (card.kind === 'core_evolution' && this.mutationCore) {
      const nextLv = Math.min(3, this.coreLevel + 1) as 1 | 2 | 3
      this.coreLevel = nextLv
      return {
        notice: `⚡ ${MUTATION_CORE_META[this.mutationCore].name} Lv.${nextLv} 진화!`,
        maxHpDelta: 0,
      }
    }
    if (card.kind === 'forbidden_patch') {
      const id = card.id as ForbiddenPatchId
      if (!this.patches.includes(id)) {
        this.patches.push(id)
        const maxHpDelta = id === 'oom_surge' ? -0.15 : 0
        return { notice: `⚠ 금지된 패치 적용: ${FORBIDDEN_PATCH_META[id].name}`, maxHpDelta }
      }
    }
    return { notice: '', maxHpDelta: 0 }
  }

  getDamageMult(): number {
    let mult = 1.0
    if (this.hasPatch('oom_surge')) mult *= 1.28
    if (this.baseParryOverchargeTimer > 0) mult *= 1.25
    if (this.hasPatch('glass_cannon') && this.parryBuffTimer > 0) mult *= 1.6
    if (this.overclockStacks > 0) mult *= 1 + this.overclockStacks * 0.05
    return Math.min(ACT2_DAMAGE_MULT_CAP, mult)
  }

  getCritMult(): number {
    return this.hasPatch('zombie_thread') ? 2.1 : 1.65
  }

  getCritChance(): number {
    return 0.08 + this.overclockStacks * 0.04
  }

  getFireRateMult(): number {
    let mult = 1.0
    if (this.hasPatch('nocache_serial')) mult *= 0.82
    if (this.baseParryOverchargeTimer > 0) mult *= 1.3
    if (this.hasPatch('hot_reload') && this.roomElapsed <= 5.0) mult *= 1.35
    if (this.overclockStacks > 0) mult *= 1 + this.overclockStacks * 0.08
    return Math.max(0.55, mult)
  }

  getCoreCdSec(): number {
    const base = this.mutationCore ? MUTATION_CORE_META[this.mutationCore].cdSec : 3.5
    const lvBonus = this.mutationCore === 'tx_anchor' && this.coreLevel >= 2 ? 0.82 : 1.0
    let mult = lvBonus
    if (this.legacyEcho === 'retry_queue') mult *= 0.85
    if (this.hasPatch('nocache_serial')) mult *= 0.75
    return base * Math.max(0.5, mult)
  }

  getGimmickObjDmgMult(): number {
    let mult = 1.35
    if (this.legacyEcho === 'retry_queue') mult *= 1.2
    if (this.hasPatch('sudo_unlock')) mult *= 1.45
    return mult
  }

  getTelegraphDuration(baseSec: number): number {
    const raw = this.hasPatch('sudo_unlock') ? baseSec - 0.2 : baseSec
    return Math.max(ACT2_TELEGRAPH_MIN_SEC, raw)
  }

  getParryWindowSec(): number {
    return this.mutationCore === 'packet_parry' ? ACT2_BASE_PARRY_WINDOW + 0.08 : ACT2_BASE_PARRY_WINDOW
  }

  getParryRadius(): number {
    return this.mutationCore === 'packet_parry' ? ACT2_BASE_PARRY_RADIUS + 24 : ACT2_BASE_PARRY_RADIUS
  }

  getReflectedDmgMult(): number {
    let mult = this.mutationCore === 'packet_parry' ? 2.4 : 1.9
    if (this.legacyEcho === 'last_firewall') mult *= 1.25
    return mult
  }

  getMoveSpeedMult(): number {
    let mult = 1.0
    if (this.overclockStacks > 0) mult *= 1 + this.overclockStacks * 0.05
    if (this.killHasteTimer > 0) mult *= 1.25
    if (this.hasPatch('hot_reload') && this.roomElapsed <= 5.0) mult *= 1.35
    return Math.min(1.65, mult)
  }

  getDashDistanceMult(): number {
    return this.legacyEcho === 'afterimage_frame' ? 1.18 : 1.0
  }

  getDashCdBonusSec(): number {
    return this.hasPatch('unsafe_pointer') ? 0.25 : 0
  }

  getIncomingDmgMult(): number {
    return this.hasPatch('hot_reload') && this.roomElapsed >= 15.0 ? 1.15 : 1.0
  }

  getExtraStaggerSec(): number {
    return this.hasPatch('glass_cannon') ? 0.15 : 0
  }

  getRoomHealMult(): number {
    return this.hasPatch('dirty_read') ? 0.5 : 1.0
  }
}
