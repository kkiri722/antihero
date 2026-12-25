import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isMuted, playSound, toggleMuted } from '../game/sound'
import { CutsceneAtmosphere } from './CutsceneAtmosphere'

interface Act2TransitionCutsceneProps {
  onComplete: () => void
}

interface CutCue {
  readonly tag: string
  readonly image: string
  readonly durationMs: number
  readonly headline: ReactNode
  readonly sub: ReactNode
  readonly isClimax?: boolean
}

const RED = 'text-[#ff5c66]'
const GOLD = 'text-[#fde047]'

export function Act2TransitionCutscene({ onComplete }: Act2TransitionCutsceneProps) {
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
        tag: '01 / 05 · FORCE FORMAT',
        image: '/game/story/act2_1.webp',
        durationMs: 4800,
        headline: (
          <>
            “지우면 편해진다.”
          </>
        ),
        sub: (
          <>
            심판석은 깨졌지만, 염라대왕은 강제 포맷(<span className={RED}>FORMAT</span>)을 내려 버렸다.
          </>
        ),
      },
      {
        tag: '02 / 05 · 심연 추락',
        image: '/game/story/act2_2.webp',
        durationMs: 5000,
        headline: (
          <>
            갓이 벗겨지고, 네 갈래 스택이 <span className={RED}>모두 지워졌다</span>.
          </>
        ),
        sub: '프론트·백·데이터·시스템 — 염라의 FORMAT /FORCE가 폴더째 심연으로 밀어 넣는다.',
      },
      {
        tag: '03 / 05 · soul.json 각성',
        image: '/game/story/act2_3.webp',
        durationMs: 5400,
        headline: (
          <>
            남은 건 단 하나의 <span className={GOLD}>soul.json</span> — 부적이 날개로 돋아났다.
          </>
        ),
        sub: (
          <>
            프로젝트의 영혼만 남은 마지막 JSON 파일이 <span className={GOLD}>황금 후광과 404 날개</span>로 깨어난다.
          </>
        ),
      },
      {
        tag: '04 / 05 · 7층 휴지통 폭포',
        image: '/game/story/act2_4.webp',
        durationMs: 5200,
        headline: '“싹 비웠다더니, soul.json 하나는 못 지웠네.”',
        sub: '영혼기 편대와 함께 7층 휴지통 폭포의 하늘로 치솟는다.',
      },
      {
        tag: '05 / 05 · 제2막 개막',
        image: '/game/story/act2_5.webp',
        durationMs: 5800,
        headline: (
          <>
            “이제 <span className={GOLD}>삭제된 하늘을 뚫고</span> 올라갈 차례다.”
          </>
        ),
        sub: '제2막 [7~12층 · 종스크롤 공중전]이 열렸습니다.',
        isClimax: true,
      },
    ],
    [],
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

  useEffect(() => {
    if (prevIdx === null) return
    const t = window.setTimeout(() => setPrevIdx(null), 1500)
    return () => window.clearTimeout(t)
  }, [prevIdx, activeIdx])

  useEffect(() => {
    if (activeIdx === 0 || activeIdx === 2 || activeIdx === 4) {
      playSound('gong')
    } else {
      playSound('moktak')
    }
  }, [activeIdx])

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
      aria-label="2막 전환 컷신"
    >
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="ah-act2-brush" x="-6%" y="-10%" width="112%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.06 0.09" numOctaves="2" seed="17" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.4" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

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

      <CutsceneAtmosphere variant="act2" />

      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-20"
        style={{ background: 'linear-gradient(to bottom, rgba(4,6,10,0.8), transparent)' }}
        aria-hidden="true"
      />

      <div className="pointer-events-none absolute top-6 left-6 z-30 flex items-center gap-2.5">
        <span className="inline-block w-1.5 h-1.5 rounded-full bg-danger shadow-[0_0_10px_rgba(230,57,70,0.9)]" />
        <span className="font-mono text-[11px] font-semibold tracking-[0.18em] text-[#ff8b92] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
          {cut.tag}
        </span>
      </div>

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

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-24 pb-6 px-6 sm:px-12 flex flex-col items-center gap-5"
        style={{
          background:
            'linear-gradient(to top, rgba(3,5,9,0.92) 0%, rgba(3,5,9,0.58) 52%, rgba(3,5,9,0.12) 84%, transparent 100%)',
        }}
      >
        <div
          key={`act2-sub-${activeIdx}`}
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
              filter: 'url(#ah-act2-brush)',
              textShadow: cut.isClimax
                ? '0 3px 10px rgba(0,0,0,0.96), 0 10px 28px rgba(0,0,0,0.92), 0 0 32px rgba(245,197,66,0.38)'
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
          <div className="grid grid-cols-5 gap-1.5">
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
                    className="h-full bg-danger transition-[width] duration-75"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              )
            })}
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tracking-wide text-white/50">
            <span>{activeIdx < cuts.length - 1 ? '클릭 / SPACE 다음 컷' : '클릭 / SPACE 결과 화면으로'}</span>
            <span>ESC 건너뛰기</span>
          </div>
        </div>
      </div>
    </div>
  )
}
