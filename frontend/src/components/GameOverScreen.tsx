import type { RunVerdict } from '../game/types'
import { formatDuration, formatRoomReached } from '../game/verdictSummary'

interface GameOverScreenProps {
  verdict: RunVerdict
  act: 1 | 2
  onRetryRound: () => void
  onRestartAll: () => void
  onShowVerdict: () => void
  onBackToTitle: () => void
}

const BLOOD_DRIPS: readonly { left: string; width: number; height: number; delay: string; duration: string }[] = [
  { left: '12%', width: 4, height: 34, delay: '0.2s', duration: '3.1s' },
  { left: '28%', width: 3, height: 22, delay: '1.3s', duration: '2.6s' },
  { left: '49%', width: 5, height: 42, delay: '0.6s', duration: '3.4s' },
  { left: '68%', width: 3, height: 28, delay: '1.8s', duration: '2.9s' },
  { left: '84%', width: 4, height: 36, delay: '0.9s', duration: '3.2s' },
]

export function GameOverScreen({
  verdict,
  act,
  onRetryRound,
  onRestartAll,
  onShowVerdict,
  onBackToTitle,
}: GameOverScreenProps) {
  const roomText = formatRoomReached(verdict)
  const durationText = formatDuration(verdict.durationSec)
  const actStartLabel = act === 2 ? '7층부터' : '1층부터'

  return (
    <main className="relative min-h-screen w-full overflow-hidden bg-[#050203] text-on-surface flex items-center justify-center px-5 py-10 select-none">
      {/* Dark onyx texture */}
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.16]"
        style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
        aria-hidden="true"
      />

      {/* Deep crimson blood vignette */}
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at 50% 42%, rgba(160, 12, 26, 0.24) 0%, rgba(72, 6, 12, 0.42) 52%, rgba(5, 2, 3, 0.96) 100%)',
        }}
        aria-hidden="true"
      />

      {/* Top blood-stain streaks */}
      <div
        className="pointer-events-none fixed inset-x-0 top-0 h-28 opacity-55"
        style={{
          background:
            'linear-gradient(180deg, rgba(139, 10, 24, 0.72) 0%, rgba(92, 6, 14, 0.28) 45%, transparent 100%)',
        }}
        aria-hidden="true"
      />

      <section className="relative z-10 w-full max-w-[680px] flex flex-col items-center gap-7 text-center">
        {/* Bloody English GAME OVER title */}
        <div className="relative flex flex-col items-center">
          <h1
            className="font-blood gameover-title tracking-[0.04em] leading-[1.15] px-2"
            style={{ fontSize: 'clamp(2.6rem, 8.2vw, 5.4rem)' }}
          >
            GAME OVER
          </h1>

          {/* Subtle dripping droplets below title */}
          <div className="pointer-events-none relative w-full h-10 -mt-1" aria-hidden="true">
            {BLOOD_DRIPS.map((d) => (
              <span
                key={d.left}
                className="blood-drip"
                style={{
                  left: d.left,
                  width: `${d.width}px`,
                  height: `${d.height}px`,
                  animationDelay: d.delay,
                  animationDuration: d.duration,
                }}
              />
            ))}
          </div>
        </div>

        {/* Thin crimson divider + death stats */}
        <div className="w-full max-w-[460px] flex flex-col items-center gap-2.5">
          <div
            className="w-full h-px"
            style={{
              background: 'linear-gradient(90deg, transparent, rgba(220, 38, 38, 0.75), transparent)',
            }}
          />
          <p className="font-headline text-sm sm:text-base font-bold text-[#fca5a5] keep-all">
            {roomText}에서 쓰러졌습니다
          </p>
          <p className="font-mono text-xs text-on-surface-muted tabular-nums">
            처치 {verdict.kills}기 · 생존 {durationText}
            {verdict.karmaHardMode ? ' · 업보 각성' : ''}
          </p>
        </div>

        {/* Primary retry choices */}
        <div className="w-full max-w-[520px] grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <button
            type="button"
            onClick={onRetryRound}
            className="group min-h-[58px] px-5 py-3 rounded-xs border-2 border-[#dc2626] bg-[#7f1d1d]/55 hover:bg-[#991b1b]/80 text-[#fef2f2] font-headline text-sm sm:text-base font-bold flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer shadow-[0_0_28px_rgba(220,38,38,0.28)] hover:shadow-[0_0_36px_rgba(239,68,68,0.48)]"
          >
            <span className="keep-all">이번 라운드부터 다시</span>
            <span className="font-mono text-[10px] font-normal text-[#fecaca]/85">
              {roomText} 재도전
            </span>
          </button>

          <button
            type="button"
            onClick={onRestartAll}
            className="min-h-[58px] px-5 py-3 rounded-xs border border-hairline bg-[#110c0e]/90 hover:border-primary/80 hover:bg-[#191315] text-on-surface font-headline text-sm sm:text-base font-bold flex flex-col items-center justify-center gap-0.5 transition-all cursor-pointer"
          >
            <span className="keep-all">다시 처음부터</span>
            <span className="font-mono text-[10px] font-normal text-on-surface-muted">
              {actStartLabel} 새로 시작
            </span>
          </button>
        </div>

        {/* Secondary subtle utilities */}
        <div className="flex items-center justify-center gap-4 pt-1 font-mono text-xs text-on-surface-muted">
          <button
            type="button"
            onClick={onShowVerdict}
            className="hover:text-primary underline underline-offset-4 transition-colors cursor-pointer"
          >
            성향 리포트 보기
          </button>
          <span className="text-white/20" aria-hidden="true">|</span>
          <button
            type="button"
            onClick={onBackToTitle}
            className="hover:text-on-surface underline underline-offset-4 transition-colors cursor-pointer"
          >
            타이틀로
          </button>
        </div>
      </section>
    </main>
  )
}
