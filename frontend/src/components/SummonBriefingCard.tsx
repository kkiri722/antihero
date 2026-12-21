import { ALL_AXES, AXIS_META, type RepoSoulProfile, type SoulAxis } from '../game/types'

interface SummonBriefingCardProps {
  profile: RepoSoulProfile
  mainAxis: SoulAxis
  subAxis: SoulAxis
  invertTraits: boolean
  onSelectMainAxis: (axis: SoulAxis) => void
  onSwapAxes: () => void
  onToggleInvertTraits: () => void
  onStart: () => void
  onWatchIntroAndStart: () => void
  onBack: () => void
}

export function SummonBriefingCard({
  profile,
  mainAxis,
  subAxis,
  invertTraits,
  onSelectMainAxis,
  onSwapAxes,
  onToggleInvertTraits,
  onStart,
  onWatchIntroAndStart,
  onBack,
}: SummonBriefingCardProps) {
  const mainMeta = AXIS_META[mainAxis]
  const subMeta = AXIS_META[subAxis]

  return (
    <main className="min-h-screen w-full bg-surface text-on-surface flex items-center justify-center px-5 py-10">
      <section className="relative overflow-hidden w-full max-w-[880px] bg-card border border-hairline rounded-xs p-6 sm:p-8 flex flex-col gap-6">
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.14]"
          style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.05]"
          style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
          aria-hidden="true"
        />
        <span className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t border-l border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t border-r border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b border-l border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b border-r border-danger" aria-hidden="true" />

        <header className="relative z-10 flex items-start justify-between gap-4 border-b border-hairline pb-4 flex-wrap">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <span className="font-mono text-[11px] font-bold text-danger border border-danger px-2 py-0.5">
                레포 소환 리포트
              </span>
              {profile.mode === 'tourist' && (
                <span className="font-mono text-[11px] font-bold text-primary border border-primary/60 px-2 py-0.5">
                  관광 모드 (기록 미저장)
                </span>
              )}
              {profile.is_pureblood && profile.mode !== 'solo' && (
                <span className="font-mono text-[11px] font-bold text-success border border-success/60 px-2 py-0.5">
                  단일 특화 (한 우물)
                </span>
              )}
            </div>
            <h1 className="font-headline text-2xl font-bold text-on-surface tracking-tight">
              {profile.owner} / {profile.repo}
            </h1>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={onWatchIntroAndStart}
              className="min-h-[34px] px-3 py-1 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:border-primary hover:text-primary transition-colors cursor-pointer keep-all"
            >
              오프닝 보고 출발
            </button>
            <button
              type="button"
              onClick={onBack}
              className="min-h-[34px] px-3 py-1 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer"
            >
              ← 다른 레포 고르기
            </button>
          </div>
        </header>

        <div className="relative z-10 grid grid-cols-1 md:grid-cols-[200px_1fr] gap-6 items-center">
          <div className="flex flex-col items-center gap-3 bg-surface border border-hairline p-4 rounded-xs">
            <div
              className="w-28 h-28 flex items-center justify-center rounded-full"
              style={{
                background: `radial-gradient(circle, ${mainMeta.hex}33 0%, transparent 70%)`,
              }}
            >
              <img
                src="/game/sprites/soul-companion.webp"
                alt="소환된 레포 망령"
                className="w-24 h-24 object-contain select-none"
                style={{ filter: `drop-shadow(0 0 14px ${mainMeta.hex})` }}
              />
            </div>
            <div className="text-center font-mono text-xs text-on-surface-muted tabular-nums">
              HP {profile.max_hp} · 치명 {Math.round(profile.crit_chance * 100)}%
            </div>
          </div>

          <div className="flex flex-col gap-4">
            <p className="font-body text-sm text-on-surface leading-relaxed keep-all bg-surface border border-hairline px-4 py-3 rounded-xs">
              &ldquo;{profile.summon_summary}&rdquo;
            </p>

            {/* 4-Axis breakdown bar */}
            <div className="flex flex-col gap-2">
              <div className="w-full h-2.5 flex overflow-hidden rounded-xs border border-hairline">
                {ALL_AXES.map((axis) => (
                  <div
                    key={axis}
                    style={{
                      width: `${profile.axes[axis]}%`,
                      backgroundColor: AXIS_META[axis].hex,
                    }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                {ALL_AXES.map((axis) => (
                  <div key={axis} className="flex items-center justify-between border-b border-hairline pb-1">
                    <span style={{ color: AXIS_META[axis].hex }}>{AXIS_META[axis].short}</span>
                    <span className="text-on-surface">{profile.axes[axis]}%</span>
                  </div>
                ))}
              </div>
            </div>

            {profile.mode !== 'solo' && (
              <div className="flex flex-col gap-1.5">
                <span className="font-mono text-[11px] text-on-surface-dim">
                  주력 직군 변경 (원하는 스타일로 출발 가능)
                </span>
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                  {ALL_AXES.map((axis) => {
                    const meta = AXIS_META[axis]
                    const active = mainAxis === axis
                    const isRecommended = axis === profile.main_axis
                    return (
                      <button
                        key={axis}
                        type="button"
                        onClick={() => onSelectMainAxis(axis)}
                        className="min-h-[36px] px-2.5 py-1.5 rounded-xs border font-mono text-[11px] font-bold flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                        style={
                          active
                            ? {
                                borderColor: meta.hex,
                                backgroundColor: `${meta.hex}1a`,
                                color: meta.hex,
                              }
                            : undefined
                        }
                      >
                        <span className={active ? '' : 'text-on-surface-muted'}>{meta.short}</span>
                        {isRecommended && (
                          <span className="text-[9px] px-1 py-0.2 rounded-xs border border-current opacity-80">
                            추천
                          </span>
                        )}
                      </button>
                    )
                  })}
                </div>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="bg-surface border border-hairline p-3 rounded-xs flex flex-col gap-1">
                <span className="font-mono text-[11px] text-on-surface-dim">주력 스킬 (우클릭 / E)</span>
                <span className="font-headline text-sm font-bold" style={{ color: mainMeta.hex }}>
                  {mainMeta.label} · {mainMeta.mainSkill}
                </span>
                <span className="font-body text-xs text-on-surface-muted keep-all">{mainMeta.mainDesc}</span>
              </div>
              <div className="bg-surface border border-hairline p-3 rounded-xs flex flex-col gap-1">
                <span className="font-mono text-[11px] text-on-surface-dim">평타 효과 (좌클릭)</span>
                <span className="font-headline text-sm font-bold" style={{ color: subMeta.hex }}>
                  {subMeta.label} · {subMeta.subSkill}
                </span>
                <span className="font-body text-xs text-on-surface-muted keep-all">{subMeta.subDesc}</span>
              </div>
            </div>
          </div>
        </div>

        {profile.traits.length > 0 && (
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 pt-2 border-t border-hairline">
            {profile.traits.map((tr) => (
              <div key={tr.id} className="bg-surface border border-hairline px-3.5 py-2.5 rounded-xs flex flex-col gap-0.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-headline text-xs font-bold text-on-surface">{tr.name}</span>
                  <span className="font-mono text-[11px] text-primary">
                    {invertTraits ? '저항' : '순응'}
                  </span>
                </div>
                <span className="font-body text-xs text-on-surface-muted keep-all">
                  {invertTraits ? tr.inverted_effect : tr.default_effect}
                </span>
              </div>
            ))}
          </div>
        )}

        <footer className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 pt-2 border-t border-hairline">
          <div className="flex flex-wrap items-center gap-2">
            {profile.mode !== 'solo' && mainAxis !== subAxis && (
              <button
                type="button"
                onClick={onSwapAxes}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xs border border-input-border bg-surface font-body text-xs text-on-surface hover:border-primary hover:text-primary transition-colors cursor-pointer keep-all"
              >
                주력 ↔ 평타 축 뒤집기
              </button>
            )}
            {profile.traits.length > 0 && (
              <button
                type="button"
                onClick={onToggleInvertTraits}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xs border border-input-border bg-surface font-body text-xs text-on-surface hover:border-primary hover:text-primary transition-colors cursor-pointer keep-all"
              >
                레포 기질 반전 ({invertTraits ? '저항 중' : '순응 중'})
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={onStart}
            className="min-h-[44px] px-6 py-2 rounded-xs bg-primary text-on-primary font-headline text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all shrink-0"
          >
            1층 나태지옥 강하 시작 →
          </button>
        </footer>
      </section>
    </main>
  )
}
