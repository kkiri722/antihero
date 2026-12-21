import { useState } from 'react'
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
  { key: 'Q (유지)', label: '404 부적 평타' },
  { key: 'E', label: '특수스킬 (주력 스킬)' },
  { key: 'R', label: '필살기 (게이지 100%)' },
  { key: 'F', label: '카운터 / 패링' },
  { key: 'Space', label: '무적 대시' },
  { key: '1 / 2 / 3', label: '스킬 강화 선택' },
]

export function BuildGuideView() {
  const [selectedAxis, setSelectedAxis] = useState<'all' | SoulAxis>('all')
  const visibleAxes = selectedAxis === 'all' ? ALL_AXES : [selectedAxis]

  return (
    <div className="w-full max-w-[980px] flex flex-col gap-6 pt-4 pb-10">
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight keep-all">
          빌드 가이드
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
            강화 · 진화 규칙
          </h3>
          <ul className="flex flex-col gap-2 font-body text-[13px] text-on-surface-muted keep-all leading-relaxed">
            <li>
              <strong className="text-on-surface">일반 방은 끊김 없이 자동 진행:</strong> 잡몹 방을 정리하면 잠깐 숨을 고르며{' '}
              <span className="font-mono text-on-surface tabular-nums">+10 HP</span> 회복 후 바로 다음 방으로 넘어가.
            </li>
            <li>
              <strong className="text-on-surface">보스 처치 시 스테이지당 1회 대형 각성:</strong> 각 층 보스(3·6·9방)를 잡으면 고른 카드가{' '}
              <strong className="text-primary">즉시 +1레벨 진화</strong>하고{' '}
              <span className="font-mono text-on-surface tabular-nums">+25 HP</span>를 회복해.
            </li>
            <li>
              <strong className="text-on-surface">주력 스킬은 절대 교체되지 않아.</strong> 주력 축을 고르면 평타와 주력 스킬이 함께 진화하고, 다른 축을 고르면 보조 기믹이 해금돼.
            </li>
            <li>
              주력이 <span className="font-mono text-on-surface">Lv.2</span> 이상이고 다른 축이{' '}
              <span className="font-mono text-on-surface">Lv.1</span> 이상이면 <strong className="text-primary">듀오 시너지</strong>가 자동으로 열려.
            </li>
          </ul>
        </section>

        <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-2.5">
          <h3 className="font-mono text-xs font-bold text-danger tracking-wider uppercase">
            1~5층 공략
          </h3>
          <ul className="flex flex-col gap-2 font-body text-[13px] text-on-surface-muted keep-all leading-relaxed">
            <li>
              <strong className="text-on-surface">1층 나태지옥</strong> · 초안 망령·에러 박쥐 → 태만판관 &lsquo;만년초안&rsquo;(<span className="font-mono text-on-surface">[내일 하자]</span> 붓 링 회피).
            </li>
            <li>
              <strong className="text-on-surface">2층 404 무간지옥</strong> · <strong className="text-on-surface">무너지는 발판</strong>은 대시로 넘고, <strong className="text-on-surface">302 워프 발판</strong>으로 탈출. 보스 <strong className="text-on-surface">허공나루</strong>는 <span className="font-mono text-danger">붉은 404 말뚝·소환수</span>가 살아 있으면 <strong className="text-danger">완전 무적</strong>(전부 처치 시 그로기 극딜!), <strong className="text-on-surface">404 대파동</strong>은 기둥 뒤 초록 안전지대로 엄폐.
            </li>
            <li>
              <strong className="text-on-surface">3층 무명지옥</strong> · 부적을 쏴 <strong className="text-on-surface">백지 안개</strong>를 걷고, 보스 <strong className="text-on-surface">백지두루마리</strong>의 소환수(허수아비·촉수)를 처치해야 <strong className="text-danger">백지 결계 무적</strong>이 풀려. <strong className="text-on-surface">백지 소멸 광선</strong>은 <strong className="text-success">온전한 붓꽂이 석주</strong> 뒤로만 엄폐 가능(부서진 석주 불가).
            </li>
            <li>
              <strong className="text-on-surface">4층 거울지옥</strong> · <strong className="text-on-surface">직사각 → 팔각 → 원형</strong> 거울 방! 거울 벽·기둥에 부적을 튕기면 <strong className="text-primary">1.25배 반사 보너스</strong>(자해 없음). <strong className="text-on-surface">나비가 앉은 구슬</strong>은 가짜 함정이야. 보스 <strong className="text-on-surface">천면거울</strong>의 <strong className="text-danger">정면 거울 실드</strong>는 측면·반사각으로 깨뜨려.
            </li>
            <li>
              <strong className="text-on-surface">5층 독방지옥</strong> · <strong className="text-on-surface">독방 복도 → 파놉티콘 → 압축 독방</strong>! 어둠 속 그림자는 <strong className="text-primary">등불 빛 밖에서 무적</strong>이니 빛 안으로 끌어들여 잡고, 꺼진 <strong className="text-on-surface">벽 등불</strong>은 다가가거나 부적을 쏴 다시 밝혀. 망령이 <strong className="text-danger">케이지에 격리</strong>되면 자물쇠를 부숴 구출하고, 보스 <strong className="text-on-surface">독방지기 무명</strong>의 <strong className="text-danger">33% 광폭·소등</strong>을 돌파해.
            </li>
          </ul>
        </section>
      </div>
    </div>
  )
}

interface SoulLedgerViewProps {
  savedRepos: Record<string, SavedRepoEntry>
  loading: boolean
  onQuickSummon: (repoKey: string) => void
  onGoToGate: () => void
}

export function SoulLedgerView({
  savedRepos,
  loading,
  onQuickSummon,
  onGoToGate,
}: SoulLedgerViewProps) {
  const entries = Object.entries(savedRepos).sort(
    (a, b) => Number(b[1].cleared) - Number(a[1].cleared) || b[1].bestRoom - a[1].bestRoom || b[1].runs - a[1].runs
  )

  return (
    <div className="w-full max-w-[760px] flex flex-col gap-6 pt-4 pb-10">
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight keep-all">
          내 명부
        </h2>
        <p className="font-body text-sm text-on-surface-muted keep-all">
          이 브라우저에 기록된 각성 레포 목록이야. 바로 눌러 다시 소환할 수 있어.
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
            404 나루터로 가기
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

              <button
                type="button"
                disabled={loading}
                onClick={() => onQuickSummon(repoKey)}
                className="shrink-0 px-4 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs font-bold text-on-surface hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {loading ? '조회 중...' : '바로 소환 →'}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
