import { useState } from 'react'
import {
  MAX_RUN_CHECKPOINTS,
  formatCheckpointDate,
  type RunCheckpoint,
} from '../game/runCheckpoints'
import { ALL_AXES, AXIS_META, DUO_SYNERGY_META, type DuoSynergyId, type SoulAxis } from '../game/types'

export interface SavedRepoEntry {
  bestRoom: number
  cleared: boolean
  title: string
  runs: number
}

const AXIS_SIGNALS: Record<SoulAxis, string> = {
  frontend: 'TS/JS · React · Vue · CSS · HTML · UI 컴포넌트',
  backend: 'Python · Go · Java · Node API · FastAPI · routers',
  data: 'SQL · Prisma · CSV · ML/PyTorch · notebook · migrations',
  system: 'Dockerfile · Rust · C/C++ · Shell · CI/CD · infra',
}

const CONTROLS: readonly { key: string; label: string }[] = [
  { key: '방향키 (↑↓←→)', label: '이동' },
  { key: 'Q (유지)', label: '평타 (자동 조준)' },
  { key: 'E', label: '특수스킬 / 변이 코어' },
  { key: 'R', label: '필살기 / Reflog' },
  { key: 'F', label: '카운터(노란 구간) · 패링 · 선택' },
  { key: 'Space', label: '무적 대시 · 사슬 절단' },
  { key: '1 / 2 / 3 / 4', label: '강화 · 패치 선택' },
]

const FLOOR_GUIDES: readonly { tag: string; title: string; act: 1 | 2; tip: string }[] = [
  { tag: '1층', title: '나태지옥', act: 1, tip: '둔화 늪 · 만년초안 [내일 하자] 붓 링 회피.' },
  { tag: '2층', title: '404 무간지옥', act: 1, tip: '무너지는 발판 대시 · 말뚝 처치로 허공나루 무적 해제 · 대파동은 기둥 뒤 엄폐.' },
  { tag: '3층', title: '무명지옥', act: 1, tip: '부적으로 안개 제거 · 온전한 석주 뒤로만 광선 엄폐 · HP 45% 5키 QTE.' },
  { tag: '4층', title: '거울지옥', act: 1, tip: '나비 구슬은 함정 · 천면거울 HP 50% 3연속 야바위: 진짜 기억 후 가까이 가서 [F] 선택 (1회 -50%, 2회 패배).' },
  { tag: '5층', title: '독방지옥', act: 1, tip: '5-1 돌벽 엄폐 + 4칸 등불 점등 · 5-2 서치라이트 회피 · 보스 케이지 파괴 & [F] 철퇴 패링.' },
  { tag: '6층', title: '염라전', act: 1, tip: '정화 광선은 기둥 뒤 엄폐 · 과열 화로 파괴 또는 붉은 포맷탄 [F] 패링으로 rm -rf 차단 · HP 50% 6키 QTE.' },
  { tag: '7층', title: '휴지통 지옥', act: 2, tip: '배수구 소용돌이 대시 탈출 · 가비지 집행관 봉인(65%/30%)은 붉은 압축 폐기탄 [F] 패링으로만 파쇄.' },
  { tag: '8층', title: '고아 메모리', act: 2, tip: '좀비 코어 [F] 투척 폭파 · 댕글링 포인터의 붉은 사슬 3개를 [SPACE] 대시로 절단 & 창탄 [F] 패링.' },
]

export function BuildGuideView() {
  const [selectedAxis, setSelectedAxis] = useState<'all' | SoulAxis>('all')
  const visibleAxes = selectedAxis === 'all' ? ALL_AXES : [selectedAxis]

  return (
    <div className="w-full max-w-[980px] flex flex-col gap-6 pt-4 pb-10">
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight keep-all">
          스킬 가이드
        </h2>
        <p className="font-body text-sm text-on-surface-muted keep-all">
          내 레포 언어로 시작하거나 4직군 중 원하는 색깔을 골라 출발해. 보스를 잡을 때마다 평타·주력 스킬·전용 필살기가 1단계씩 각성해.
        </p>
      </div>

      {/* 4-Color Axis Filter Tabs */}
      <div
        role="tablist"
        aria-label="직군 색상 필터"
        className="flex flex-wrap items-center justify-center gap-2"
      >
        <button
          type="button"
          role="tab"
          aria-selected={selectedAxis === 'all'}
          onClick={() => setSelectedAxis('all')}
          className={`px-3.5 py-1.5 rounded-xs border font-mono text-xs font-bold transition-colors cursor-pointer ${
            selectedAxis === 'all'
              ? 'border-primary bg-primary/15 text-primary'
              : 'border-hairline bg-card text-on-surface-muted hover:text-on-surface'
          }`}
        >
          전체 4직군
        </button>
        {ALL_AXES.map((axis) => {
          const meta = AXIS_META[axis]
          const active = selectedAxis === axis
          return (
            <button
              key={axis}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setSelectedAxis(axis)}
              className="px-3.5 py-1.5 rounded-xs border font-mono text-xs font-bold transition-colors cursor-pointer flex items-center gap-1.5 bg-card"
              style={{
                borderColor: active ? meta.hex : `${meta.hex}44`,
                backgroundColor: active ? `${meta.hex}1f` : undefined,
                color: active ? meta.hex : '#b4b4bc',
              }}
            >
              <span
                className="inline-block w-2 h-2 rounded-full"
                style={{ backgroundColor: meta.hex }}
              />
              {meta.label}
            </button>
          )
        })}
      </div>

      <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-3">
        <h3 className="font-mono text-xs font-bold text-primary tracking-wider uppercase">
          조작키
        </h3>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
          {CONTROLS.map((c) => (
            <div
              key={c.key}
              className="flex items-center justify-between gap-2 bg-input-surface border border-hairline rounded-xs px-3 py-2"
            >
              <span className="font-mono text-[11px] font-bold text-on-surface whitespace-nowrap">
                {c.key}
              </span>
              <span className="font-body text-xs text-on-surface-muted keep-all text-right">
                {c.label}
              </span>
            </div>
          ))}
        </div>
      </section>

      <section className={`grid gap-4 ${selectedAxis === 'all' ? 'grid-cols-1 md:grid-cols-2' : 'grid-cols-1'}`}>
        {visibleAxes.map((axis) => {
          const meta = AXIS_META[axis]
          return (
            <article
              key={axis}
              className="relative overflow-hidden bg-card border rounded-xs p-5 flex flex-col gap-4"
              style={{
                borderColor: `${meta.hex}55`,
                backgroundImage: `linear-gradient(180deg, ${meta.hex}14 0%, transparent 42%)`,
              }}
            >
              <span
                className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                style={{ backgroundColor: meta.hex }}
                aria-hidden="true"
              />

              <div className="flex items-start justify-between gap-2">
                <div className="flex flex-col gap-1">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                      style={{ backgroundColor: meta.hex }}
                    />
                    <h3 className="font-headline text-lg font-bold" style={{ color: meta.hex }}>
                      {meta.label}
                    </h3>
                    <span className="font-mono text-[10px] text-on-surface-muted">
                      {meta.roleTag}
                    </span>
                  </div>
                  <p className="font-mono text-[11px] text-on-surface-dim leading-relaxed">
                    {AXIS_SIGNALS[axis]}
                  </p>
                </div>
                <span
                  className="font-mono text-[11px] font-bold px-2 py-0.5 border rounded-xs shrink-0"
                  style={{ color: meta.hex, borderColor: `${meta.hex}66`, backgroundColor: `${meta.hex}14` }}
                >
                  {meta.short}
                </span>
              </div>

              <div className="flex flex-col gap-1.5 pt-2.5 border-t" style={{ borderColor: `${meta.hex}2b` }}>
                <span className="font-mono text-[11px] font-bold text-on-surface">
                  Q (유지) · 평타 진화
                </span>
                <ol className="flex flex-col gap-1">
                  {meta.primaryLevels.map((desc, idx) => (
                    <li
                      key={desc}
                      className="flex items-start gap-2 font-body text-[11px] text-on-surface-muted keep-all leading-relaxed"
                    >
                      <span
                        className="font-mono text-[10px] font-bold shrink-0"
                        style={{ color: meta.hex }}
                      >
                        Lv.{idx + 1}
                      </span>
                      <span>{desc}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div className="flex flex-col gap-2 pt-2.5 border-t" style={{ borderColor: `${meta.hex}2b` }}>
                <span className="font-mono text-[11px] font-bold" style={{ color: meta.hex }}>
                  E · 특수스킬 · {meta.mainSkill}
                </span>
                <ol className="flex flex-col gap-1.5">
                  {meta.mainLevels.map((desc, idx) => (
                    <li
                      key={desc}
                      className="flex items-start gap-2 font-body text-xs text-on-surface-muted keep-all leading-relaxed"
                    >
                      <span
                        className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border shrink-0 mt-0.5"
                        style={{ color: meta.hex, borderColor: `${meta.hex}55`, backgroundColor: `${meta.hex}12` }}
                      >
                        Lv.{idx + 1}
                      </span>
                      <span>{desc}</span>
                    </li>
                  ))}
                </ol>
              </div>

              <div
                className="flex flex-col gap-1 rounded-xs border p-3"
                style={{ borderColor: `${meta.hex}55`, backgroundColor: `${meta.hex}10` }}
              >
                <span className="font-mono text-[11px] font-bold" style={{ color: meta.hex }}>
                  R · 전용 필살기 · {meta.ultName}
                </span>
                <p className="font-body text-[11px] text-on-surface keep-all leading-relaxed">
                  {meta.ultDesc}
                </p>
              </div>

              <div className="flex flex-col gap-1.5 pt-2 border-t" style={{ borderColor: `${meta.hex}2b` }}>
                <span className="font-mono text-[11px] font-bold text-on-surface-muted">
                  타 직군 선택 시 · 보조 기믹
                </span>
                <ul className="flex flex-col gap-1">
                  {meta.passiveLevels.map((desc, idx) => (
                    <li
                      key={desc}
                      className="flex items-start gap-2 font-body text-[11px] text-on-surface-dim keep-all leading-relaxed"
                    >
                      <span className="font-mono text-[10px] font-bold text-on-surface-muted shrink-0">
                        Lv.{idx + 1}
                      </span>
                      <span>{desc}</span>
                    </li>
                  ))}
                </ul>
              </div>
            </article>
          )
        })}
      </section>

      <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-mono text-xs font-bold text-primary tracking-wider uppercase">
            2축 듀오 시너지 (6종)
          </h3>
          <span className="font-mono text-[11px] text-on-surface-dim keep-all">
            주력 Lv.2 + 다른 축 Lv.1 이상 달성 시 자동 해금
          </span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-2.5">
          {(Object.keys(DUO_SYNERGY_META) as DuoSynergyId[]).map((duoId) => {
            const duo = DUO_SYNERGY_META[duoId]
            const highlighted = selectedAxis === 'all' || duo.axes.includes(selectedAxis)
            return (
              <div
                key={duoId}
                className={`bg-input-surface border rounded-xs p-3 flex flex-col gap-1 transition-opacity ${
                  highlighted ? 'opacity-100' : 'opacity-40'
                }`}
                style={{ borderColor: highlighted && selectedAxis !== 'all' ? `${duo.hex}99` : undefined }}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-headline text-xs font-bold" style={{ color: duo.hex }}>
                    ⚡ {duo.name}
                  </span>
                  <span className="font-mono text-[10px] text-on-surface-dim">
                    {AXIS_META[duo.axes[0]].short} + {AXIS_META[duo.axes[1]].short}
                  </span>
                </div>
                <p className="font-body text-[11px] text-on-surface-muted keep-all leading-relaxed">
                  {duo.desc}
                </p>
              </div>
            )
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-2.5">
          <h3 className="font-mono text-xs font-bold text-primary tracking-wider uppercase">
            성장 · 회복 규칙 (1막)
          </h3>
          <ul className="flex flex-col gap-2 font-body text-[13px] text-on-surface-muted keep-all leading-relaxed">
            <li>
              <strong className="text-on-surface">일반 방 자동 진행:</strong> 정리 시{' '}
              <span className="font-mono text-on-surface tabular-nums">+10 HP</span> 회복 후 바로 다음 방으로 이동해 (6층 20방은 +25 HP).
            </li>
            <li>
              <strong className="text-on-surface">보스 대형 각성 (3·7·11·15·19방):</strong> 고른 축이{' '}
              <strong className="text-primary">즉시 +1레벨 진화</strong> +{' '}
              <span className="font-mono text-on-surface tabular-nums">+25 HP</span> 회복. 단독 모드는 공격력 +25% · 연사 +12% 자동 각성.
            </li>
            <li>
              <strong className="text-on-surface">보조기믹 &amp; 듀오:</strong> 타 직군 선택 시 공전 드론·방패·연쇄 번개·부식 수확이 붙고, 주력{' '}
              <span className="font-mono text-on-surface">Lv.2</span> + 다른 축{' '}
              <span className="font-mono text-on-surface">Lv.1</span>이면 <strong className="text-primary">듀오 시너지</strong> 자동 해금.
            </li>
            <li>
              <strong className="text-on-surface">회복 구슬 (2~8층):</strong> 비보스 정예 처치(<span className="font-mono text-on-surface">+10 HP</span>) 및 보스 기믹·패링 성공 시 초록 구슬 드롭.
            </li>
          </ul>
        </section>

        <section className="bg-card border border-[#38bdf8]/40 rounded-xs p-5 flex flex-col gap-2.5">
          <h3 className="font-mono text-xs font-bold text-[#7dd3fc] tracking-wider uppercase">
            제2막 시스템 (7~8층)
          </h3>
          <ul className="flex flex-col gap-2 font-body text-[13px] text-on-surface-muted keep-all leading-relaxed">
            <li>
              <strong className="text-on-surface">상시 [F] 제로데이 패링:</strong> 쿨 <span className="font-mono text-on-surface">1.1s</span> · 적 탄막 반사 + 195px 충격파, 성공 시 쿨 초기화·무적·2.8초 화력/공속 폭주. 7·8층 보스 핵심 파훼기!
            </li>
            <li>
              <strong className="text-on-surface">레거시 잔향 (4종):</strong> 출발 직군에 따라 1막의 흔적(잔상 회피 · 재시도 큐 · 트랜잭션 흔적 · 최후의 방화벽) 계승.
            </li>
            <li>
              <strong className="text-on-surface">변이 코어 (4택 1) · 금지된 패치 (8종):</strong> 23방 클리어 시 코어 각성, 이후 24방 돌파 시 리스크-리턴 패치 조합.
            </li>
            <li>
              <strong className="text-on-surface">업보 각성 (하드):</strong> 2막 클리어 시 해금 · 적 HP +30% / 피해 +25% (플레이어 시작 버프 없음).
            </li>
          </ul>
        </section>
      </div>

      <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <h3 className="font-mono text-xs font-bold text-danger tracking-wider uppercase">
            1~8층 핵심 공략
          </h3>
          <span className="font-mono text-[11px] text-on-surface-dim">
            1막 1~6층 (22방) · 2막 7~8층 (4방)
          </span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5">
          {FLOOR_GUIDES.map((g) => (
            <div
              key={g.tag}
              className="bg-input-surface border rounded-xs px-3.5 py-2.5 flex flex-col gap-1"
              style={{ borderColor: g.act === 2 ? 'rgba(56,189,248,0.35)' : undefined }}
            >
              <div className="flex items-center gap-2">
                <span
                  className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border ${
                    g.act === 2
                      ? 'text-[#7dd3fc] border-[#38bdf8]/50 bg-[#38bdf8]/12'
                      : 'text-primary border-primary/45 bg-primary/10'
                  }`}
                >
                  {g.tag}
                </span>
                <span className="font-headline text-xs font-bold text-on-surface">
                  {g.title}
                </span>
              </div>
              <p className="font-body text-[11px] text-on-surface-muted keep-all leading-relaxed">
                {g.tip}
              </p>
            </div>
          ))}
        </div>
      </section>
    </div>
  )
}

interface SoulLedgerViewProps {
  savedRepos: Record<string, SavedRepoEntry>
  checkpoints: readonly RunCheckpoint[]
  loading: boolean
  onQuickSummon: (repoKey: string) => void
  onDeleteRepo: (repoKey: string) => void
  onResumeCheckpoint: (cp: RunCheckpoint) => void
  onDeleteCheckpoint: (id: string) => void
  onResetAll: () => void
  onGoToGate: () => void
}

export function SoulLedgerView({
  savedRepos,
  checkpoints,
  loading,
  onQuickSummon,
  onDeleteRepo,
  onResumeCheckpoint,
  onDeleteCheckpoint,
  onResetAll,
  onGoToGate,
}: SoulLedgerViewProps) {
  const [confirmReset, setConfirmReset] = useState(false)
  const entries = Object.entries(savedRepos).sort(
    (a, b) => Number(b[1].cleared) - Number(a[1].cleared) || b[1].bestRoom - a[1].bestRoom || b[1].runs - a[1].runs
  )
  const hasAnySave = entries.length > 0 || checkpoints.length > 0

  return (
    <div className="w-full max-w-[760px] flex flex-col gap-6 pt-4 pb-10">
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight keep-all">
          저장 기록
        </h2>
        <p className="font-body text-sm text-on-surface-muted keep-all">
          방 클리어마다 자동 저장됩니다. F5 또는 종료 시 직전 라운드 다음부터 이어할 수 있어요 (최대 {MAX_RUN_CHECKPOINTS}개).
        </p>
      </div>

      {/* Saved mid-run checkpoints (max 4, oldest auto-pruned) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="font-headline text-sm font-bold text-primary">
            이어하기 체크포인트 ({checkpoints.length}/{MAX_RUN_CHECKPOINTS})
          </h3>
          <span className="font-mono text-[10px] text-on-surface-dim">
            {MAX_RUN_CHECKPOINTS}개 초과 시 오래된 기록 자동 삭제
          </span>
        </div>

        {checkpoints.length === 0 ? (
          <div className="bg-card/70 border border-dashed border-hairline rounded-xs px-5 py-6 text-center">
            <p className="font-body text-xs text-on-surface-muted keep-all">
              저장된 이어하기 기록이 없어. 1개 방만 깨도 여기에 자동 저장돼.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {checkpoints.map((cp) => (
              <li
                key={cp.id}
                className="bg-card border border-primary/35 rounded-xs px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-bold text-on-surface truncate">
                      {cp.label}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border ${
                        cp.act === 2
                          ? 'text-[#7dd3fc] border-[#38bdf8]/50 bg-[#38bdf8]/10'
                          : 'text-primary border-primary/50 bg-primary/10'
                      }`}
                    >
                      {cp.act}막
                    </span>
                    {cp.karmaHardMode && (
                      <span className="font-mono text-[10px] font-bold text-danger border border-danger/50 bg-danger/10 px-1.5 py-0.5 rounded-xs">
                        업보 각성
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 font-body text-xs text-on-surface-muted flex-wrap">
                    <span className="font-mono text-on-surface tabular-nums">
                      {cp.roomLabel || `${cp.room}방`}부터 재개
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-dim tabular-nums">
                      {formatCheckpointDate(cp.updatedAt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onResumeCheckpoint(cp)}
                    className="px-4 py-2 bg-primary text-on-primary rounded-xs font-mono text-xs font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
                  >
                    이어하기 →
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCheckpoint(cp.id)}
                    aria-label="체크포인트 삭제"
                    className="px-2.5 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs text-on-surface-dim hover:border-danger/60 hover:text-danger transition-colors cursor-pointer"
                  >
                    삭제
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-1 pt-2 border-t border-hairline">
        <h3 className="font-headline text-sm font-bold text-on-surface">
          각성 레포 목록
        </h3>
        <p className="font-body text-xs text-on-surface-muted keep-all">
          이 브라우저에 기록된 레포야. 바로 눌러 다시 소환할 수 있어.
        </p>
      </div>

      {entries.length === 0 ? (
        <div className="bg-card border border-hairline rounded-xs px-6 py-12 flex flex-col items-center gap-4 text-center">
          <p className="font-body text-sm text-on-surface-muted keep-all">
            아직 깨운 망령이 없어. GitHub 레포로 1층에 한 번 다녀오면 여기 쌓여.
          </p>
          <button
            type="button"
            onClick={onGoToGate}
            className="px-5 py-2.5 bg-primary text-on-primary rounded-xs font-headline text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer"
          >
            홈으로 가기
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {entries.map(([repoKey, info]) => (
            <li
              key={repoKey}
              className="bg-card border border-hairline rounded-xs px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold text-on-surface truncate">
                    {repoKey}
                  </span>
                  {info.cleared ? (
                    <span className="font-mono text-[11px] font-bold text-success border border-success/50 px-1.5 py-0.5 rounded-xs">
                      돌파 완료
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-on-surface-dim border border-hairline px-1.5 py-0.5 rounded-xs tabular-nums">
                      최고 {info.bestRoom}방
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 font-body text-xs text-on-surface-muted flex-wrap">
                  <span className="keep-all">{info.title}</span>
                  <span className="font-mono text-on-surface-dim tabular-nums">
                    {info.runs}회 도전
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onQuickSummon(repoKey)}
                  className="px-4 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs font-bold text-on-surface hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? '조회 중...' : '바로 소환 →'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRepo(repoKey)}
                  aria-label="레포 기록 삭제"
                  className="px-2.5 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs text-on-surface-dim hover:border-danger/60 hover:text-danger transition-colors cursor-pointer"
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Full localStorage reset (2-step inline confirm) */}
      <div className="pt-4 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="font-body text-xs text-on-surface-dim keep-all">
          체크포인트·레포 기록·2막 해금 상태를 모두 지우고 처음부터 시작할 수 있습니다.
        </p>
        {confirmReset ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onResetAll()
                setConfirmReset(false)
              }}
              className="px-3.5 py-2 bg-danger text-white rounded-xs font-mono text-xs font-bold hover:brightness-110 transition-all cursor-pointer"
            >
              초기화 확인
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer"
            >
              취소
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className={`shrink-0 px-3.5 py-2 rounded-xs border font-mono text-xs transition-colors cursor-pointer ${
              hasAnySave
                ? 'border-danger/45 text-danger hover:bg-danger/10 hover:border-danger'
                : 'border-hairline text-on-surface-dim hover:border-danger/50 hover:text-danger'
            }`}
          >
            전체 초기화
          </button>
        )}
      </div>
    </div>
  )
}
