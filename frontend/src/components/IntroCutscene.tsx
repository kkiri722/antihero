import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { CUTSCENE_VIDEO_FILTERS, CutsceneAtmosphere } from './CutsceneAtmosphere'

interface IntroCutsceneProps {
  repoLabel?: string | null
  onComplete: () => void
}

interface CutCue {
  readonly start: number
  readonly end: number
  readonly tag: string
  readonly headline: string
  readonly sub: string
  readonly isBrush?: boolean
}

const DEFAULT_DURATION = 20.67

export function IntroCutscene({ repoLabel, onComplete }: IntroCutsceneProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const completedRef = useRef(false)
  const [muted, setMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(DEFAULT_DURATION)

  const finish = useCallback(() => {
    if (completedRef.current) return
    completedRef.current = true
    videoRef.current?.pause()
    onComplete()
  }, [onComplete])

  const cuts = useMemo<CutCue[]>(
    () => [
      {
        start: 0,
        end: 4.48,
        tag: '01 / 04 · 404 나루터',
        headline: '원래 이 나루터는 꽤 한적한 곳이었다.',
        sub: '바이브코딩이 퍼지자, 버려진 프로그램들이 폭포처럼 쏟아져 내렸다.',
      },
      {
        start: 4.48,
        end: 10.22,
        tag: '02 / 04 · 일괄 삭제 선고',
        headline: '염라대왕은 다 쓰레기라며 일괄 삭제를 명했다.',
        sub: '어차피 자동 포맷(FORMAT)할 거, 404 나루터도 닫아 버리겠다나.',
      },
      {
        start: 10.22,
        end: 14.67,
        tag: '03 / 04 · 마지막 불씨',
        headline: '귀찮지만 치우려다, 이 녀석만은 손을 멈췄다.',
        sub: repoLabel
          ? `찍어낸 쓰레기가 아니잖아, ${repoLabel}. 어차피 닫힐 나루터, 너부터 살려보지.`
          : '찍어낸 쓰레기가 아니잖아. 어차피 닫힐 나루터, 너부터 살려보지.',
      },
      {
        start: 14.67,
        end: Math.max(duration, 20.6),
        tag: '04 / 04 · 1층 나태지옥',
        headline: '"이것들은 죄가 아니라 미련이다."',
        sub: '문 닫기 전에 마지막 항해다. 지옥 1층부터 그 판결, 뒤엎으러 간다.',
        isBrush: true,
      },
    ],
    [repoLabel, duration],
  )

  const activeIdx = useMemo(() => {
    const found = cuts.findIndex((c) => currentTime >= c.start && currentTime < c.end)
    return found === -1 ? cuts.length - 1 : found
  }, [cuts, currentTime])

  const advance = useCallback(() => {
    if (activeIdx < cuts.length - 1) {
      const nextTime = cuts[activeIdx + 1].start + 0.05
      if (videoRef.current) {
        videoRef.current.currentTime = nextTime
      }
      setCurrentTime(nextTime)
    } else {
      finish()
    }
  }, [activeIdx, cuts, finish])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = 0
    v.muted = muted
    const playPromise = v.play()
    if (playPromise) {
      playPromise.catch(() => {
        v.muted = true
        setMuted(true)
        v.play().catch(() => {
          // Allow user click/Space advance even if playback is blocked
        })
      })
    }
  }, [])

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted
  }, [muted])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        finish()
      } else if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'ArrowRight') {
        ev.preventDefault()
        advance()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advance, finish])

  const cut = cuts[activeIdx]

  return (
    <div
      className="fixed inset-0 z-50 bg-black overflow-hidden select-none cursor-pointer"
      onClick={advance}
      role="dialog"
      aria-label="오프닝 컷신"
    >
      <video
        ref={videoRef}
        src="/game/cutscenes/intro-opening.mp4"
        playsInline
        preload="auto"
        muted={muted}
        onLoadedMetadata={(ev) => {
          if (ev.currentTarget.duration > 0) setDuration(ev.currentTarget.duration)
        }}
        onTimeUpdate={(ev) => setCurrentTime(ev.currentTarget.currentTime)}
        onEnded={finish}
        className="absolute inset-0 w-full h-full object-cover"
        style={{ filter: CUTSCENE_VIDEO_FILTERS.intro }}
      />

      <CutsceneAtmosphere variant="intro" />

      {/* Top cinematic vignette */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-20"
        style={{ background: 'linear-gradient(to bottom, rgba(4,6,10,0.78), transparent)' }}
        aria-hidden="true"
      />

      {/* Top-left minimal scene tag */}
      <div className="pointer-events-none absolute top-6 left-6 z-30 flex items-center gap-2.5">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-primary shadow-[0_0_10px_rgba(245,197,66,0.9)]" />
        <span className="font-mono text-[11px] font-semibold tracking-[0.18em] text-primary/95 drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
          {cut.tag}
        </span>
      </div>

      {/* Top-right controls */}
      <div
        className="absolute top-5 right-5 z-30 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="px-3 py-1.5 rounded-full bg-black/50 backdrop-blur-sm border border-white/15 hover:border-primary/80 font-mono text-[11px] text-white/85 hover:text-white transition-colors cursor-pointer"
        >
          {muted ? '음소거' : '소리 켜짐'}
        </button>
        <button
          type="button"
          onClick={finish}
          className="px-3.5 py-1.5 rounded-full bg-black/50 backdrop-blur-sm border border-white/15 hover:border-danger hover:text-danger font-mono text-[11px] text-white/85 transition-colors cursor-pointer"
        >
          건너뛰기
        </button>
      </div>

      {/* Bottom borderless cinematic subtitles + ultra-slim 2px timeline */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-36 pb-8 px-6 sm:px-12 flex flex-col items-center gap-6"
        style={{
          background:
            'linear-gradient(to top, rgba(3,5,9,0.94) 0%, rgba(3,5,9,0.72) 48%, rgba(3,5,9,0.18) 82%, transparent 100%)',
        }}
      >
        <div
          key={cut.tag}
          className="w-full max-w-[920px] flex flex-col items-center text-center gap-2"
        >
          <p
            className={`keep-all ${
              cut.isBrush
                ? 'text-[38px] sm:text-[54px] leading-[1.08] font-normal tracking-wide text-[#fde047]'
                : 'font-headline text-[22px] sm:text-[30px] leading-[1.28] font-bold tracking-tight text-white'
            }`}
            style={{
              fontFamily: cut.isBrush ? "'East Sea Dokdo', 'Noto Sans KR', cursive" : undefined,
              textShadow: cut.isBrush
                ? '0 4px 24px rgba(0,0,0,0.95), 0 0 36px rgba(245,197,66,0.42)'
                : '0 3px 18px rgba(0,0,0,0.96), 0 1px 4px rgba(0,0,0,0.98)',
            }}
          >
            {cut.headline}
          </p>
          <p
            className="font-body text-[14px] sm:text-[17px] leading-relaxed text-white/88 keep-all max-w-[700px]"
            style={{ textShadow: '0 2px 12px rgba(0,0,0,0.98), 0 1px 3px rgba(0,0,0,1)' }}
          >
            {cut.sub}
          </p>
        </div>

        <div className="w-full max-w-[760px] flex flex-col gap-2">
          <div className="grid grid-cols-4 gap-1.5">
            {cuts.map((c, i) => {
              const span = Math.max(0.01, c.end - c.start)
              const rawPct = ((currentTime - c.start) / span) * 100
              const fillPct =
                i < activeIdx ? 100 : i === activeIdx ? Math.max(0, Math.min(100, Math.round(rawPct))) : 0
              return (
                <div key={c.tag} className="h-[2px] bg-white/18 overflow-hidden rounded-full">
                  <div
                    className="h-full bg-primary transition-[width] duration-100"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              )
            })}
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tracking-wide text-white/50">
            <span>{activeIdx < cuts.length - 1 ? '클릭 / SPACE 다음 컷' : '클릭 / SPACE 1층 입장'}</span>
            <span>ESC 건너뛰기</span>
          </div>
        </div>
      </div>
    </div>
  )
}
