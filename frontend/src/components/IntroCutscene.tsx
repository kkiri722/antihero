import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isMuted, playSound, toggleMuted } from '../game/sound'
import { CutsceneAtmosphere } from './CutsceneAtmosphere'

interface IntroCutsceneProps {
  repoLabel?: string | null
  onComplete: () => void
}

interface CutCue {
  readonly tag: string
  readonly image: string
  readonly durationMs: number
  readonly headline: ReactNode
  readonly sub: ReactNode
  readonly isClimax?: boolean
  readonly kenBurns: 'in' | 'out'
}

const RED = 'text-[#ff5c66]'

export function IntroCutscene({ repoLabel, onComplete }: IntroCutsceneProps) {
  const completedRef = useRef(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [prevIdx, setPrevIdx] = useState<number | null>(null)
  const [cutElapsedMs, setCutElapsedMs] = useState(0)
  const [muted, setMuted] = useState(() => isMuted())

  const finish = useCallback(() => {
    if (completedRef.current) return
    completedRef.current = true
    onComplete()
  }, [onComplete])

  const cuts = useMemo<CutCue[]>(
    () => [
      {
        tag: '01 / 08 · 404 나루터',
        image: '/game/story/ch1.webp',
        durationMs: 4800,
        headline: (
          <>
            이름 대신 번호만 찍힌 <span className={RED}>404 나루터</span>.
          </>
        ),
        sub: '파면당한 뱃사공 사공사자는 막힌 물길을 치우며 하루를 버텼다.',
        kenBurns: 'in',
      },
      {
        tag: '02 / 08 · 새벽 세 시의 잔해',
        image: '/game/story/ch2.webp',
        durationMs: 4800,
        headline: '대단한 놈은 안 온다.',
        sub: '새벽 세 시에 덮어 둔 화면, 끝내 못 닫은 파일들만 뱃전에 걸렸다.',
        kenBurns: 'out',
      },
      {
        tag: '03 / 08 · 성벽 너머 여섯 층',
        image: '/game/story/ch3.webp',
        durationMs: 5200,
        headline: (
          <>
            서기 시절부터 지겹게 넘긴 <span className={RED}>여섯 개의 지옥</span>.
          </>
        ),
        sub: '시계가 썩는 늪, 백지 안개, 염라전… 그 아래 심연 소문만은 장부에도 없었다.',
        kenBurns: 'in',
      },
      {
        tag: '04 / 08 · 파면된 서기',
        image: '/game/story/ch4.webp',
        durationMs: 5200,
        headline: '원래 사공사자는 염라전의 서기였다.',
        sub: (
          <>
            “못 끝냈다고 다 폐기입니까.” — 그 말 끝에{' '}
            <span className={RED}>404 부적</span>이 붙었다.
          </>
        ),
        kenBurns: 'out',
      },
      {
        tag: '05 / 08 · 하늘이 터진 밤',
        image: '/game/story/ch5.webp',
        durationMs: 4900,
        headline: (
          <>
            어느 밤, 하늘이 찢어지고 <span className={RED}>껍데기</span>가 쏟아졌다.
          </>
        ),
        sub: '땀 한 방울 없이 찍어 내다 버린 회색 잔해들이 강을 덮쳤다.',
        kenBurns: 'in',
      },
      {
        tag: '06 / 08 · 일괄 FORMAT',
        image: '/game/story/ch6.webp',
        durationMs: 5200,
        headline: (
          <>
            “분류할 가치도 없는 <span className={RED}>쓰레기</span>뿐이다.”
          </>
        ),
        sub: (
          <>
            염라대왕은 일괄 <span className={RED}>FORMAT</span>과 404 나루터 자정 폐쇄를 내렸다.
          </>
        ),
        kenBurns: 'out',
      },
      {
        tag: '07 / 08 · 찌꺼기 밑의 흉터',
        image: '/game/story/ch7.webp',
        durationMs: 5200,
        headline: '대충 쓸어 넘기려다, 빗자루가 멈췄다.',
        sub: repoLabel
          ? `염라 영감, 싹 다 쓰레기라더니 — ${repoLabel}, 이건 손때가 남았네.`
          : '회색 파편 맨 밑바닥, 깎이고 고친 흉터가 남은 불씨 하나.',
        kenBurns: 'in',
      },
      {
        tag: '08 / 08 · 돌문을 걷어차다',
        image: '/game/story/ch8.webp',
        durationMs: 5800,
        headline: (
          <>
            “내 구역 물건은 <span className={RED}>내가 고른다</span>.”
          </>
        ),
        sub: '어차피 잘린 몸, 염라 면상에 한 방 먹이러 1층 돌문을 걷어찬다.',
        isClimax: true,
        kenBurns: 'out',
      },
    ],
    [repoLabel],
  )

  const goToCut = useCallback((nextIdx: number) => {
    setActiveIdx((cur) => {
      if (nextIdx === cur) return cur
      setPrevIdx(cur)
      setCutElapsedMs(0)
      return nextIdx
    })
  }, [])

  const advance = useCallback(() => {
    if (activeIdx < cuts.length - 1) {
      goToCut(activeIdx + 1)
    } else {
      finish()
    }
  }, [activeIdx, cuts.length, finish, goToCut])

  // Clear previous crossfade layer smoothly once dissolve completes
  useEffect(() => {
    if (prevIdx === null) return
    const t = window.setTimeout(() => setPrevIdx(null), 1500)
    return () => window.clearTimeout(t)
  }, [prevIdx, activeIdx])

  // Subtle gong / moktak accent on key dramatic beats
  useEffect(() => {
    if (activeIdx === 5 || activeIdx === 7) {
      playSound('gong')
    } else if (activeIdx > 0) {
      playSound('moktak')
    }
  }, [activeIdx])

  // Smooth auto-advance timer synced to the ultra-slim progress bar
  useEffect(() => {
    const dur = cuts[activeIdx].durationMs
    const startMs = performance.now()
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startMs
      if (elapsed >= dur) {
        window.clearInterval(timer)
        if (activeIdx < cuts.length - 1) {
          goToCut(activeIdx + 1)
        } else {
          finish()
        }
      } else {
        setCutElapsedMs(elapsed)
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [activeIdx, cuts, finish, goToCut])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        finish()
      } else if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'ArrowRight') {
        ev.preventDefault()
        advance()
      } else if (ev.key === 'ArrowLeft') {
        ev.preventDefault()
        goToCut(Math.max(0, activeIdx - 1))
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeIdx, advance, finish, goToCut])

  const cut = cuts[activeIdx]
  const remainingMs = cut.durationMs - cutElapsedMs
  const subLeaving = activeIdx < cuts.length - 1 && remainingMs < 520

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050507] overflow-hidden select-none cursor-pointer"
      onClick={advance}
      role="dialog"
      aria-label="오프닝 컷신"
    >
      {/* Inline SVG brush-edge texture filter (subtle, crisp Korean ink bleed) */}
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="ah-cut-brush" x="-6%" y="-10%" width="112%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.06 0.09" numOctaves="2" seed="11" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.4" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      {/* All 8 images stay mounted with stable keys: ambient blur backdrop + uncropped foreground */}
      {cuts.map((c, idx) => {
        const isActive = idx === activeIdx
        const isOutgoing = idx === prevIdx
        return (
          <div
            key={c.image}
            aria-hidden="true"
            className={`absolute inset-0 overflow-hidden ${
              isActive ? 'z-10' : isOutgoing ? 'z-[5]' : 'z-0 pointer-events-none'
            }`}
            style={{
              opacity: isActive ? 1 : 0,
              willChange: 'opacity',
              transition: isActive || isOutgoing
                ? 'opacity 1400ms cubic-bezier(0.22, 1, 0.36, 1)'
                : 'opacity 0ms linear',
            }}
          >
            {/* Ambient blurred backdrop so non-16:9 viewports have no hard black bars */}
            <img
              src={c.image}
              alt=""
              className="absolute inset-0 w-full h-full object-cover scale-110 blur-2xl brightness-[0.42]"
            />
            {/* Full uncropped foreground illustration */}
            <img
              src={c.image}
              alt=""
              className="relative w-full h-full object-contain object-center"
              style={{
                transform: isActive || isOutgoing ? 'scale(1.02)' : 'scale(1.0)',
                willChange: 'transform',
                transition: isActive || isOutgoing
                  ? 'transform 8500ms linear'
                  : 'transform 0ms linear',
              }}
            />
          </div>
        )
      })}

      {/* Soft cinema edge vignette blending foreground & ambient backdrop */}
      <div
        className="pointer-events-none fixed inset-0 z-[15]"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 58%, rgba(4,4,7,0.36) 86%, rgba(3,3,6,0.72) 100%)',
        }}
        aria-hidden="true"
      />

      <CutsceneAtmosphere variant="intro" />

      {/* Top cinematic vignette */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-20"
        style={{ background: 'linear-gradient(to bottom, rgba(4,6,10,0.8), transparent)' }}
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
          onClick={() => {
            toggleMuted()
            setMuted(isMuted())
          }}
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

      {/* Bottom borderless brush calligraphy subtitles + soft breathe in/out */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-24 pb-6 px-6 sm:px-12 flex flex-col items-center gap-5"
        style={{
          background:
            'linear-gradient(to top, rgba(3,5,9,0.92) 0%, rgba(3,5,9,0.58) 52%, rgba(3,5,9,0.12) 84%, transparent 100%)',
        }}
      >
        <div
          key={`sub-${activeIdx}`}
          className={`w-full max-w-[960px] flex flex-col items-center text-center gap-1.5 transition-all duration-500 ease-out ${
            subLeaving ? 'opacity-0 translate-y-2' : 'animate-sub-in'
          }`}
        >
          <p
            className={`keep-all text-[#f7f4ec] ${
              cut.isClimax
                ? 'text-[48px] sm:text-[68px] leading-[1.02] tracking-[0.04em]'
                : 'text-[36px] sm:text-[52px] leading-[1.08] tracking-[0.03em]'
            }`}
            style={{
              fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive",
              fontWeight: 400,
              filter: 'url(#ah-cut-brush)',
              textShadow: cut.isClimax
                ? '0 3px 10px rgba(0,0,0,0.96), 0 10px 28px rgba(0,0,0,0.92), 0 0 32px rgba(230,57,70,0.42)'
                : '0 2px 8px rgba(0,0,0,0.96), 0 8px 22px rgba(0,0,0,0.9)',
            }}
          >
            {cut.headline}
          </p>
          <p
            className="font-body text-[14px] sm:text-[17px] leading-relaxed text-[#eae5d8]/92 keep-all max-w-[740px]"
            style={{
              textShadow: '0 2px 12px rgba(0,0,0,0.98), 0 1px 3px rgba(0,0,0,1)',
            }}
          >
            {cut.sub}
          </p>
        </div>

        <div className="w-full max-w-[760px] flex flex-col gap-2">
          <div className="grid grid-cols-8 gap-1.5">
            {cuts.map((c, i) => {
              const fillPct =
                i < activeIdx
                  ? 100
                  : i === activeIdx
                    ? Math.max(0, Math.min(100, Math.round((cutElapsedMs / c.durationMs) * 100)))
                    : 0
              return (
                <div key={c.tag} className="h-[2px] bg-white/18 overflow-hidden rounded-full">
                  <div
                    className="h-full bg-primary transition-[width] duration-75"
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
