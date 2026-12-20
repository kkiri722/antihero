import { ALL_AXES, AXIS_META, type SoulAxis } from '../game/types'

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
  { key: 'WASD / 방향키', label: '이동' },
  { key: '좌클릭 (유지)', label: '404 부적 평타' },
  { key: '우클릭 / E', label: '망령 주혼기' },
  { key: 'Space', label: '무적 대시' },
  { key: 'Q', label: '각성기 폭발' },
  { key: '1 / 2 / 3', label: '영혼 낙인 즉시 선택' },
]

export function BuildGuideView() {
  return (
    <div className="w-full max-w-[920px] flex flex-col gap-6 pt-4 pb-10">
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight keep-all">
          빌드 가이드
        </h2>
        <p className="font-body text-sm text-on-surface-muted keep-all">
          레포 언어로 시작 4속성이 정해지고, 플레이 중 고른 낙인으로 성향이 진화해.
        </p>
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

      <section className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        {ALL_AXES.map((axis) => {
          const meta = AXIS_META[axis]
          return (
            <article
              key={axis}
              className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-3"
            >
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span
                    className="inline-block w-2.5 h-2.5 rounded-full shrink-0"
                    style={{ backgroundColor: meta.hex }}
                  />
                  <h3 className="font-headline text-base font-bold text-on-surface">
                    {meta.label}
                  </h3>
                </div>
                <span
                  className="font-mono text-[11px] font-bold px-2 py-0.5 border rounded-xs"
                  style={{ color: meta.hex, borderColor: `${meta.hex}66` }}
                >
                  {meta.short}
                </span>
              </div>

              <p className="font-mono text-[11px] text-on-surface-dim leading-relaxed">
                {AXIS_SIGNALS[axis]}
              </p>

              <div className="flex flex-col gap-2 pt-1 border-t border-hairline">
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] text-on-surface-muted">
                    주혼 (우클릭 / E) · <strong className="text-on-surface">{meta.mainSkill}</strong>
                  </span>
                  <span className="font-body text-xs text-on-surface-muted keep-all">
                    {meta.mainDesc}
                  </span>
                </div>
                <div className="flex flex-col gap-0.5">
                  <span className="font-mono text-[11px] text-on-surface-muted">
                    부혼 (상시 패시브) · <strong className="text-on-surface">{meta.subSkill}</strong>
                  </span>
                  <span className="font-body text-xs text-on-surface-muted keep-all">
                    {meta.subDesc}
                  </span>
                </div>
              </div>
            </article>
          )
        })}
      </section>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
        <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-2.5">
          <h3 className="font-mono text-xs font-bold text-primary tracking-wider uppercase">
            성향 진화 규칙
          </h3>
          <ul className="flex flex-col gap-2 font-body text-[13px] text-on-surface-muted keep-all leading-relaxed">
            <li>
              <strong className="text-on-surface">시작 100pt</strong>로 출발해, 방을 깰 때마다 고르는 영혼 낙인이 해당 속성에{' '}
              <span className="font-mono text-on-surface tabular-nums">+18pt</span>(보스전{' '}
              <span className="font-mono text-on-surface tabular-nums">+30pt</span>) 쌓여.
            </li>
            <li>
              다른 속성이 현재 주혼을 역전하면 전투 도중 <strong className="text-on-surface">주혼 스킬이 실시간 교체</strong>돼.
            </li>
            <li>
              출발 전 브리핑에서 <strong className="text-on-surface">주혼↔부혼 뒤집기</strong>와{' '}
              <strong className="text-on-surface">미련 기질 반전</strong>으로 색다른 빌드를 짤 수 있어.
            </li>
          </ul>
        </section>

        <section className="bg-card border border-hairline rounded-xs p-5 flex flex-col gap-2.5">
          <h3 className="font-mono text-xs font-bold text-danger tracking-wider uppercase">
            1층 나태지옥 공략
          </h3>
          <ul className="flex flex-col gap-2 font-body text-[13px] text-on-surface-muted keep-all leading-relaxed">
            <li>
              <strong className="text-on-surface">1방 (입구)</strong> · //TODO 좀비와 에러 박쥐 무리 정리. 평타·주혼 손풀기.
            </li>
            <li>
              <strong className="text-on-surface">2방 (정체 구간)</strong> · 시계 기둥으로 탄막을 가리고, 둔화 늪과 정예 개체를 먼저 끊어.
            </li>
            <li>
              <strong className="text-on-surface">3방 (보스)</strong> · 태만판관 &lsquo;만년초안&rsquo;. 회전 시계침,{' '}
              <span className="font-mono text-on-surface">[내일 하자]</span> 사각 결계, 체력 50% 이하 박쥐 소환을 대시로 피해.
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
                      1층 돌파
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-on-surface-dim border border-hairline px-1.5 py-0.5 rounded-xs tabular-nums">
                      최고 {info.bestRoom}/3방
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
