import { useCallback, useEffect, useRef, useState } from 'react'
import { playSound } from '../game/sound'
import {
  CHANT_STEPS_REPO,
  CHANT_STEPS_SOLO,
  RITUAL_TIMING,
  computeRitualViewState,
  getTypedText,
} from '../game/summonRitual'
import { ALL_AXES, AXIS_META, type RepoSoulProfile } from '../game/types'

interface SummonRitualOverlayProps {
  isSolo: boolean
  targetLabel: string
  profile: RepoSoulProfile | null
  onComplete: (profile: RepoSoulProfile) => void
}

export function SummonRitualOverlay({
  isSolo,
  targetLabel,
  profile,
  onComplete,
}: SummonRitualOverlayProps) {
  const [elapsedMs, setElapsedMs] = useState(0)
  const [revealStartMs, setRevealStartMs] = useState<number | null>(null)
  const [skipRequested, setSkipRequested] = useState(false)

  const startRef = useRef<number>(Date.now())
  const completedRef = useRef(false)
  const lastStepRef = useRef(-1)
  const waitMoktakCountRef = useRef(0)
  const lastWaitMoktakAtRef = useRef(0)
  const gongPlayedRef = useRef(false)

  const effectiveIsSolo = profile ? profile.mode === 'solo' : isSolo
  const view = computeRitualViewState({
    elapsedMs,
    isSolo: effectiveIsSolo,
    hasProfile: profile !== null,
    revealStartMs,
    skipRequested,
  })

  const finishWithProfile = useCallback(
    (resolved: RepoSoulProfile) => {
      if (completedRef.current) return
      completedRef.current = true
      onComplete(resolved)
    },
    [onComplete]
  )

  useEffect(() => {
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startRef.current)
    }, 33)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    if (view.shouldStartReveal && revealStartMs === null) {
      setRevealStartMs(elapsedMs)
    }
  }, [view.shouldStartReveal, revealStartMs, elapsedMs])

  useEffect(() => {
    if (view.phase === 'chant' && view.stepIndex > lastStepRef.current) {
      lastStepRef.current = view.stepIndex
      playSound('moktak')
    }
  }, [view.phase, view.stepIndex])

  useEffect(() => {
    if (!view.waitingForResponse || waitMoktakCountRef.current >= 3) return
    if (elapsedMs - lastWaitMoktakAtRef.current >= 1200) {
      lastWaitMoktakAtRef.current = elapsedMs
      waitMoktakCountRef.current += 1
      playSound('moktak')
    }
  }, [view.waitingForResponse, elapsedMs])

  useEffect(() => {
    if (view.phase === 'reveal' && !gongPlayedRef.current) {
      gongPlayedRef.current = true
      playSound('gong')
    }
  }, [view.phase])

  useEffect(() => {
    if (view.shouldComplete && profile) {
      finishWithProfile(profile)
    }
  }, [view.shouldComplete, profile, finishWithProfile])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        setSkipRequested(true)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  const steps = effectiveIsSolo ? CHANT_STEPS_SOLO : CHANT_STEPS_REPO
  const stepMs = effectiveIsSolo ? RITUAL_TIMING.soloStepMs : RITUAL_TIMING.repoStepMs
  const currentStepText = steps[view.stepIndex] ?? steps[steps.length - 1]
  const stepElapsedMs = elapsedMs - view.stepIndex * stepMs
  const typedStepText = getTypedText(currentStepText, stepElapsedMs, 260)
  const mainMeta = profile ? AXIS_META[profile.main_axis] : AXIS_META.frontend

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="망령 소환 의식"
      className="fixed inset-0 z-50 bg-surface/96 backdrop-blur-sm flex items-center justify-center px-5 py-8 select-none overflow-hidden"
    >
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.14]"
        style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.18]"
        style={{ backgroundImage: 'url(/game/textures/fog-wisps.webp)' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background:
            'radial-gradient(circle at center, rgba(230,57,70,0.08) 0%, rgba(8,8,8,0.88) 72%)',
        }}
        aria-hidden="true"
      />

      <button
        type="button"
        onClick={() => setSkipRequested(true)}
        className="absolute top-5 right-5 z-20 px-3.5 py-1.5 rounded-xs bg-card/90 border border-hairline hover:border-primary font-mono text-xs text-on-surface-muted hover:text-primary transition-colors cursor-pointer"
      >
        {skipRequested && !profile ? '응답 대기 중…' : '건너뛰기 (ESC)'}
      </button>

      <section className="relative z-10 w-full max-w-[560px] bg-card/90 border border-hairline rounded-xs p-7 sm:p-9 flex flex-col items-center gap-6 shadow-[0_24px_80px_rgba(0,0,0,0.85)]">
        <span className="pointer-events-none absolute top-0 left-0 w-3.5 h-3.5 border-t border-l border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute top-0 right-0 w-3.5 h-3.5 border-t border-r border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-0 left-0 w-3.5 h-3.5 border-b border-l border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-0 right-0 w-3.5 h-3.5 border-b border-r border-danger" aria-hidden="true" />

        {view.phase === 'chant' ? (
          <>
            <span className="font-mono text-[11px] font-bold tracking-[0.2em] text-danger border border-danger/70 px-2.5 py-0.5 uppercase">
              {effectiveIsSolo ? 'SOLO GATE' : 'SUMMON RITUAL'}
            </span>

            <div className="relative w-32 h-32 flex items-center justify-center">
              <div
                className="absolute inset-0 rounded-full animate-pulse"
                style={{
                  background:
                    'radial-gradient(circle, rgba(245,197,66,0.2) 0%, rgba(230,57,70,0.12) 45%, transparent 72%)',
                }}
                aria-hidden="true"
              />
              <div className="seal-stamp animate-talisman-slam relative w-24 h-28 rounded-[4px] flex flex-col items-center justify-center gap-1.5 px-2">
                <img
                  src="/game/fx/talisman-proj.webp"
                  alt="404 소환 부적"
                  className="w-12 h-12 object-contain select-none"
                />
                <span className="font-mono text-[11px] font-bold text-primary tracking-widest">
                  404
                </span>
              </div>
            </div>

            <div className="w-full text-center flex flex-col gap-2">
              <p className="font-mono text-xs text-on-surface-dim truncate px-2">
                {targetLabel}
              </p>
              <p className="font-headline text-lg sm:text-xl font-bold text-on-surface min-h-[28px] keep-all">
                {typedStepText}
                <span className="inline-block w-[2px] h-4 bg-primary align-middle ml-1 animate-pulse" aria-hidden="true" />
              </p>
              {view.waitingForResponse && (
                <p className="font-mono text-[11px] text-primary/90">
                  저승 서버 응답 대기 중…
                </p>
              )}
            </div>

            <div className="w-full grid gap-2" style={{ gridTemplateColumns: `repeat(${steps.length}, minmax(0, 1fr))` }}>
              {steps.map((label, i) => (
                <div key={label} className="h-1 bg-track rounded-full overflow-hidden">
                  <div
                    className={`h-full transition-all duration-300 ${
                      i < view.stepIndex
                        ? 'w-full bg-primary'
                        : i === view.stepIndex
                          ? 'w-2/3 bg-danger animate-pulse'
                          : 'w-0 bg-transparent'
                    }`}
                  />
                </div>
              ))}
            </div>
          </>
        ) : effectiveIsSolo ? (
          <div className="py-6 flex flex-col items-center gap-3 text-center animate-ritual-soul-rise">
            <span className="font-mono text-[11px] font-bold tracking-[0.2em] text-primary border border-primary/70 px-2.5 py-0.5">
              봉인 해제 완료
            </span>
            <p className="font-headline text-2xl font-bold text-on-surface keep-all">
              사공사자 단독 강하 개방
            </p>
          </div>
        ) : profile ? (
          <div className="w-full flex flex-col items-center gap-5 animate-ritual-soul-rise">
            <div className="flex flex-col items-center gap-1 text-center">
              <span className="font-mono text-[11px] font-bold tracking-[0.18em] text-primary border border-primary/60 px-2.5 py-0.5">
                망령 각성 완료
              </span>
              <h2 className="font-headline text-xl sm:text-2xl font-bold text-on-surface tracking-tight mt-1">
                {profile.owner} / {profile.repo}
              </h2>
            </div>

            <div
              className="w-28 h-28 flex items-center justify-center rounded-full"
              style={{
                background: `radial-gradient(circle, ${mainMeta.hex}3b 0%, transparent 72%)`,
              }}
            >
              <img
                src="/game/sprites/soul-companion.webp"
                alt="소환된 망령"
                className="w-24 h-24 object-contain select-none"
                style={{ filter: `drop-shadow(0 0 18px ${mainMeta.hex})` }}
              />
            </div>

            <div className="w-full flex flex-col gap-2.5">
              {ALL_AXES.map((axis, idx) => {
                const shown = idx < view.revealedAxisCount
                const meta = AXIS_META[axis]
                const value = profile.axes[axis]
                return (
                  <div
                    key={axis}
                    className={`flex flex-col gap-1 transition-all duration-300 ${
                      shown ? 'opacity-100 translate-y-0' : 'opacity-20 translate-y-1'
                    }`}
                  >
                    <div className="flex items-center justify-between font-mono text-xs tabular-nums">
                      <span style={{ color: meta.hex }} className="font-bold">
                        {meta.short} · {meta.label}
                      </span>
                      <span className="text-on-surface font-bold">
                        {shown ? `${value}%` : '--%'}
                      </span>
                    </div>
                    <div className="w-full h-2 bg-track rounded-none overflow-hidden border border-hairline">
                      <div
                        className="h-full transition-[width] duration-300 ease-out"
                        style={{
                          width: shown ? `${value}%` : '0%',
                          backgroundColor: meta.hex,
                        }}
                      />
                    </div>
                  </div>
                )
              })}
            </div>
          </div>
        ) : null}
      </section>
    </div>
  )
}
