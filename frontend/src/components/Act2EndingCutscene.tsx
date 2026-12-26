import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { isMuted, playSound, toggleMuted } from '../game/sound'
import { CutsceneAtmosphere } from './CutsceneAtmosphere'

interface Act2EndingCutsceneProps {
  repoLabel?: string | null
  hiddenEnding?: boolean
  onComplete: () => void
}

interface CutCue {
  readonly tag: string
  readonly image: string
  readonly durationMs: number
  readonly headline: ReactNode
  readonly sub: ReactNode
  readonly epilogue?: string
  readonly isClimax?: boolean
  readonly climaxTint?: 'gold' | 'emerald'
  readonly kenBurns: 'in' | 'out'
  readonly moodGlow: string
}

const GOLD = 'text-[#fde047]'
const GREEN = 'text-[#4ade80]'
const RED = 'text-[#ff6b72]'

export function Act2EndingCutscene({ repoLabel, hiddenEnding = false, onComplete }: Act2EndingCutsceneProps) {
  const completedRef = useRef(false)
  const [activeIdx, setActiveIdx] = useState(0)
  const [prevIdx, setPrevIdx] = useState<number | null>(null)
  const [cutElapsedMs, setCutElapsedMs] = useState(0)
  const [showCredits, setShowCredits] = useState(false)
  const [muted, setMuted] = useState(() => isMuted())

  const finish = useCallback(() => {
    if (completedRef.current) return
    completedRef.current = true
    onComplete()
  }, [onComplete])

  const cuts = useMemo<CutCue[]>(
    () => [
      {
        tag: '01 / 08 · 업경대 붕괴',
        image: '/game/story/ending_1.webp',
        durationMs: 5000,
        headline: '진·염라의 업경대가 산산조각 났다.',
        sub: (
          <>
            지옥을 짓누르던 <span className={RED}>FORMAT /FORCE</span>의 붉은 벼락이 멎고, 깨진 하늘 사이로 첫 빛줄기가 내려온다.
          </>
        ),
        kenBurns: 'out',
        moodGlow: 'radial-gradient(circle at 66% 42%, rgba(253,224,71,0.16) 0%, rgba(230,57,70,0.12) 34%, transparent 72%)',
      },
      {
        tag: '02 / 08 · HTTP 200 OK',
        image: '/game/story/ending_2.webp',
        durationMs: 5400,
        headline: (
          <>
            <span className={GREEN}>HTTP 200 OK</span> — DEPLOYED.
          </>
        ),
        sub: (
          <>
            공허 한가운데 용문양 황금 낙인이 떠오르며, 끝내 지켜 낸 <span className={GOLD}>soul.json</span>이 현실의 서버와 맞닿는다.
          </>
        ),
        isClimax: true,
        climaxTint: 'emerald',
        kenBurns: 'in',
        moodGlow: 'radial-gradient(circle at 64% 40%, rgba(74,222,128,0.18) 0%, rgba(253,224,71,0.14) 36%, transparent 70%)',
      },
      {
        tag: '03 / 08 · 새벽 세 시의 첫 불빛',
        image: '/game/story/ending_3.webp',
        durationMs: 5600,
        headline: '비 내리는 새벽 세 시, 작은 불씨가 다시 서비스를 시작했다.',
        sub: repoLabel ? (
          <>
            지쳐 잠든 사공사자 옆, <span className={GOLD}>{repoLabel}</span>의 모니터에 초록빛{' '}
            <span className={GREEN}>200 OK</span>와 첫 접속의 불빛이 켜진다.
          </>
        ) : (
          <>
            지쳐 잠든 사공사자 옆, 어느 1인 개발자의 모니터에 초록빛{' '}
            <span className={GREEN}>200 OK</span>와 첫 접속이 켜진다.
          </>
        ),
        kenBurns: 'out',
        moodGlow: 'radial-gradient(circle at 46% 44%, rgba(74,222,128,0.14) 0%, rgba(56,189,248,0.08) 40%, transparent 72%)',
      },
      {
        tag: '04 / 08 · 염라의 인정',
        image: '/game/story/ending_4.webp',
        durationMs: 5200,
        headline: (
          <>
            “404만 붙이던 놈이… 기어코 <span className={GREEN}>200</span>을 띄웠군.”
          </>
        ),
        sub: '할버드를 내려놓은 염라대왕이 처음으로 고개를 끄덕인다. 포기하지 않은 미련의 승리였다.',
        kenBurns: 'in',
        moodGlow: 'radial-gradient(circle at 52% 26%, rgba(253,224,71,0.16) 0%, rgba(16,12,8,0.06) 44%, transparent 76%)',
      },
      {
        tag: '05 / 08 · 404 부적을 떼다',
        image: '/game/story/ending_5.webp',
        durationMs: 5400,
        headline: (
          <>
            사공사자가 이마의 낡은 <span className={RED}>404 부적</span>을 천천히 떼어 냈다.
          </>
        ),
        sub: '파면의 낙인이 황금 불티로 흩어지자, 가려져 있던 두 호박색 눈이 마침내 완전히 뜨인다.',
        kenBurns: 'out',
        moodGlow: 'radial-gradient(circle at 50% 42%, rgba(253,224,71,0.18) 0%, rgba(245,158,11,0.09) 38%, transparent 72%)',
      },
      ...(hiddenEnding
        ? [
            {
              tag: '06 / 08 · HIDDEN · 염라의 퇴위',
              image: '/game/story/ending_hidden_6.webp',
              durationMs: 5800,
              headline: '“내 오른팔이 아니라… 이 옥좌 자체가 네 것이군.”',
              sub: (
                <>
                  1층부터 함께한 영혼의 빛조차 거절하고 순수 실력으로 업경대를 부순 사공사자에게, 염라대왕이 황금{' '}
                  <span className={GOLD}>ROOT 옥새와 왕좌</span>를 넘긴다.
                </>
              ),
              isClimax: true,
              climaxTint: 'gold' as const,
              kenBurns: 'in' as const,
              moodGlow: 'radial-gradient(circle at 50% 34%, rgba(253,224,71,0.24) 0%, rgba(245,197,66,0.12) 40%, transparent 72%)',
            },
            {
              tag: '07 / 08 · HIDDEN · 신(新) 염라 사공사자',
              image: '/game/story/ending_hidden_7.webp',
              durationMs: 5800,
              headline: (
                <>
                  404 부적이 흩어지고, <span className={GOLD}>신(新) 염라 · 대천사 200</span>이 옥좌에 올랐다.
                </>
              ),
              sub: (
                <>
                  여섯 황금 날개와 눈부신 <span className={GREEN}>200</span> 광륜 — 삭제의 군주가 떠나간 자리에, 배포의 신이 즉위한다.
                </>
              ),
              isClimax: true,
              climaxTint: 'emerald' as const,
              kenBurns: 'out' as const,
              moodGlow: 'radial-gradient(circle at 46% 32%, rgba(74,222,128,0.2) 0%, rgba(253,224,71,0.14) 38%, transparent 74%)',
            },
            {
              tag: '08 / 08 · HIDDEN · 200 OK 나루터',
              image: '/game/story/ending_hidden_8.webp',
              durationMs: 6600,
              headline: (
                <>
                  “이제 저승에 <span className={GOLD}>404</span>는 없다. 전부{' '}
                  <span className={GREEN}>200 OK</span>로 띄워.”
                </>
              ),
              sub: '황금 등불이 끝없이 켜진 나루터 — 휴가를 떠나는 전임 염라를 배웅하며, 작은 불씨와 함께 다음 미완성 코드를 기다린다.',
              epilogue: 'HIDDEN ENDING · PURE ROOT',
              isClimax: true,
              climaxTint: 'gold' as const,
              kenBurns: 'in' as const,
              moodGlow: 'radial-gradient(circle at 72% 40%, rgba(253,224,71,0.22) 0%, rgba(74,222,128,0.1) 42%, transparent 74%)',
            },
          ]
        : [
            {
              tag: '06 / 08 · 200 대천사 각성',
              image: '/game/story/ending_6.webp',
              durationMs: 5800,
              headline: (
                <>
                  부적 날개가 흩어지고, <span className={GOLD}>200의 대천사</span>가 태어났다.
                </>
              ),
              sub: (
                <>
                  검은 몸체와 비딱한 미소는 그대로 — 눈부신 황금 <span className={GREEN}>200</span> 광륜과 여섯 날개가 저승의 어둠을 가른다.
                </>
              ),
              isClimax: true,
              climaxTint: 'gold' as const,
              kenBurns: 'in' as const,
              moodGlow: 'radial-gradient(circle at 50% 34%, rgba(253,224,71,0.22) 0%, rgba(245,197,66,0.1) 40%, transparent 72%)',
            },
            {
              tag: '07 / 08 · 염라대왕의 오른팔',
              image: '/game/story/ending_7.webp',
              durationMs: 5600,
              headline: '“삭제는 내가 맡마. 살릴 가치가 있는 코드는 네가 배포해라.”',
              sub: (
                <>
                  복원된 염라전 옥좌 오른편 — 저승 유일의 수석 배포관, <span className={GOLD}>대천사 200</span>이 염라의 오른팔로 선다.
                </>
              ),
              kenBurns: 'out' as const,
              moodGlow: 'radial-gradient(circle at 36% 36%, rgba(253,224,71,0.17) 0%, rgba(245,158,11,0.08) 42%, transparent 74%)',
            },
            {
              tag: '08 / 08 · 나루터의 새벽',
              image: '/game/story/ending_8.webp',
              durationMs: 6400,
              headline: (
                <>
                  “자, 다음 미완성 코드. <span className={GOLD}>아직 닫지 마</span>.”
                </>
              ),
              sub: '새벽빛이 번지는 나루터의 배 앞, 200 대천사와 작은 불씨가 오늘도 다음 배포를 기다린다.',
              epilogue: 'ACT II COMPLETE · HTTP 200 OK',
              isClimax: true,
              climaxTint: 'gold' as const,
              kenBurns: 'in' as const,
              moodGlow: 'radial-gradient(circle at 72% 40%, rgba(253,224,71,0.18) 0%, rgba(74,222,128,0.06) 40%, transparent 74%)',
            },
          ]),
    ],
    [repoLabel, hiddenEnding],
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
    if (showCredits) {
      finish()
      return
    }
    if (activeIdx < cuts.length - 1) {
      goToCut(activeIdx + 1)
    } else {
      playSound('gong')
      setShowCredits(true)
    }
  }, [activeIdx, cuts.length, finish, goToCut, showCredits])

  useEffect(() => {
    if (prevIdx === null) return
    const t = window.setTimeout(() => setPrevIdx(null), 1500)
    return () => window.clearTimeout(t)
  }, [prevIdx, activeIdx])

  useEffect(() => {
    if (showCredits) return
    if (activeIdx === 1 || activeIdx === 5 || activeIdx === 7) {
      playSound('gong')
    } else {
      playSound('moktak')
    }
  }, [activeIdx, showCredits])

  useEffect(() => {
    if (showCredits) return
    const dur = cuts[activeIdx].durationMs
    const startMs = performance.now()
    const timer = window.setInterval(() => {
      const elapsed = performance.now() - startMs
      if (elapsed >= dur) {
        window.clearInterval(timer)
        if (activeIdx < cuts.length - 1) {
          goToCut(activeIdx + 1)
        } else {
          playSound('gong')
          setShowCredits(true)
        }
      } else {
        setCutElapsedMs(elapsed)
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [activeIdx, cuts, goToCut, showCredits])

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
        if (showCredits) {
          setShowCredits(false)
          setCutElapsedMs(0)
        } else {
          goToCut(Math.max(0, activeIdx - 1))
        }
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [activeIdx, advance, finish, goToCut, showCredits])

  if (showCredits) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#050507] overflow-hidden select-none cursor-pointer flex items-center justify-center"
        onClick={finish}
        role="dialog"
        aria-label="개발자 감사 인사"
      >
        <img
          src={hiddenEnding ? '/game/story/ending_hidden_8.webp' : '/game/story/ending_8.webp'}
          alt=""
          aria-hidden="true"
          className="absolute inset-0 w-full h-full object-cover scale-105 opacity-35 blur-[2px]"
        />
        <div
          className="pointer-events-none fixed inset-0"
          style={{
            background:
              'radial-gradient(ellipse at center, rgba(253,224,71,0.14) 0%, rgba(7,9,14,0.82) 56%, rgba(4,4,7,0.96) 100%)',
          }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none fixed inset-0 bg-repeat opacity-[0.12] mix-blend-overlay"
          style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '420px 420px' }}
          aria-hidden="true"
        />
        <CutsceneAtmosphere variant="act2" />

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
            className="px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 hover:border-primary/80 font-mono text-[11px] text-white/85 hover:text-white transition-colors cursor-pointer"
          >
            {muted ? '음소거' : '소리 켜짐'}
          </button>
          <button
            type="button"
            onClick={finish}
            className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 hover:border-danger hover:text-danger font-mono text-[11px] text-white/85 transition-colors cursor-pointer"
          >
            건너뛰기
          </button>
        </div>

        <div className="relative z-20 max-w-[760px] px-8 py-12 flex flex-col items-center text-center gap-6 animate-sub-in">
          <span
            className={`px-4 py-1 rounded-full border font-mono text-[11px] font-bold tracking-[0.24em] ${
              hiddenEnding
                ? 'border-[#fde047]/60 bg-[#fde047]/15 text-[#fde047]'
                : 'border-[#4ade80]/45 bg-[#4ade80]/10 text-[#4ade80]'
            }`}
            style={{ textShadow: hiddenEnding ? '0 0 14px rgba(253,224,71,0.5)' : '0 0 12px rgba(74,222,128,0.4)' }}
          >
            {hiddenEnding ? '👑 HIDDEN CLEAR · 신(新) 염라 (PURE ROOT)' : 'HTTP 200 OK · THANK YOU FOR PLAYING'}
          </span>

          <h2
            className="keep-all text-[#f9f6ee] text-[48px] sm:text-[66px] leading-[1.05] tracking-[0.04em]"
            style={{
              fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive",
              fontWeight: 400,
              textShadow: '0 3px 12px rgba(0,0,0,0.96), 0 0 36px rgba(253,224,71,0.4)',
            }}
          >
            ANTI-HERO · 사공사자와 미련의 망령
          </h2>

          <div
            className="h-[1px] w-40 sm:w-56"
            style={{
              background: 'linear-gradient(to right, transparent, rgba(253,224,71,0.85), transparent)',
            }}
            aria-hidden="true"
          />

          <div
            className="font-body text-[16px] sm:text-[19px] leading-[1.95] text-[#f1ece0]/95 keep-all flex flex-col gap-1"
            style={{ textShadow: '0 2px 12px rgba(0,0,0,0.98)' }}
          >
            <p>끝까지 플레이해 주셔서 진심으로 감사합니다.</p>
            {hiddenEnding && (
              <p className="text-[#fde047] font-bold">
                영혼의 빛조차 거절하고 신(新) 염라가 되신 실력에 경의를 표합니다!
              </p>
            )}
            <p className="text-[#e6dfd0]/88">
              새벽 세 시에 덮어 둔 코드도, 끝내 포기하지 못한 미련도 —
            </p>
            <p>
              언젠가 꼭 <span className={GREEN}>200 OK</span>로 세상에 닿기를 응원합니다.
            </p>
          </div>

          <div className="mt-2 flex flex-col items-center gap-1">
            <p
              className="text-[28px] sm:text-[34px] text-[#fde047] tracking-[0.05em]"
              style={{
                fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive",
                fontWeight: 400,
                textShadow: '0 2px 10px rgba(0,0,0,0.95), 0 0 22px rgba(253,224,71,0.35)',
              }}
            >
              — 개발자 고대윤 드림
            </p>
            <span className="font-mono text-[10px] tracking-[0.22em] text-white/45 uppercase">
              Solo Dev · Anti-Hero
            </span>
            <a
              href="https://www.kkiriplug.com"
              target="_blank"
              rel="noopener noreferrer"
              onClick={(e) => e.stopPropagation()}
              className="mt-3 max-w-[520px] px-5 py-3 rounded-xl border border-[#fde047]/35 bg-black/50 hover:border-[#fde047]/80 hover:bg-[#fde047]/10 backdrop-blur-sm transition-colors flex flex-col items-center gap-1 text-center"
            >
              <span className="font-mono text-[11px] font-bold tracking-[0.12em] text-[#fde047]">
                KKIRI the plug · www.kkiriplug.com ↗
              </span>
              <span className="font-body text-[12px] sm:text-[13px] leading-relaxed text-[#ece7da]/85 keep-all">
                개발자가 6년간 음악을 하며 직접 만든 무료 인디 뮤지션 웹 워크스페이스 —
                <br />
                데모 곡 진단부터 AI 믹스·마스터링, 커버 제작, 발매 서류까지 한곳에서 끝낼 수 있어요.
              </span>
            </a>
          </div>
        </div>

        <div className="pointer-events-none fixed inset-x-0 bottom-7 z-20 flex items-center justify-center font-mono text-[11px] tracking-wide text-white/55">
          클릭 또는 SPACE / ENTER로 결과 화면으로
        </div>
      </div>
    )
  }

  const cut = cuts[activeIdx]
  const remainingMs = cut.durationMs - cutElapsedMs
  const subLeaving = activeIdx < cuts.length - 1 && remainingMs < 520
  const headlineGlow = cut.isClimax
    ? cut.climaxTint === 'emerald'
      ? '0 3px 10px rgba(0,0,0,0.96), 0 10px 30px rgba(0,0,0,0.94), 0 0 38px rgba(74,222,128,0.42)'
      : '0 3px 10px rgba(0,0,0,0.96), 0 10px 30px rgba(0,0,0,0.94), 0 0 38px rgba(253,224,71,0.46)'
    : '0 2px 8px rgba(0,0,0,0.96), 0 8px 24px rgba(0,0,0,0.92)'

  return (
    <div
      className="fixed inset-0 z-50 bg-[#050507] overflow-hidden select-none cursor-pointer"
      onClick={advance}
      role="dialog"
      aria-label="2막 진엔딩 컷신"
    >
      <svg width="0" height="0" className="absolute" aria-hidden="true">
        <defs>
          <filter id="ah-ending-brush" x="-6%" y="-10%" width="112%" height="120%">
            <feTurbulence type="fractalNoise" baseFrequency="0.055 0.085" numOctaves="2" seed="23" result="noise" />
            <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.5" xChannelSelector="R" yChannelSelector="G" />
          </filter>
        </defs>
      </svg>

      {cuts.map((c, idx) => {
        const isActive = idx === activeIdx
        const isOutgoing = idx === prevIdx
        const activeScale = c.kenBurns === 'in' ? 'scale(1.025)' : 'scale(1.0)'
        const idleScale = c.kenBurns === 'in' ? 'scale(1.0)' : 'scale(1.025)'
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
              transition:
                isActive || isOutgoing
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
                transform: isActive || isOutgoing ? activeScale : idleScale,
                willChange: 'transform',
                transition:
                  isActive || isOutgoing
                    ? 'transform 8500ms linear'
                    : 'transform 0ms linear',
              }}
            />
          </div>
        )
      })}

      {/* Per-cut atmospheric color wash */}
      <div
        className="pointer-events-none fixed inset-0 z-[12] transition-all duration-1000"
        style={{ background: cut.moodGlow }}
        aria-hidden="true"
      />

      {/* Tactile hanji & sumi-e grain overlay */}
      <div
        className="pointer-events-none fixed inset-0 z-[14] bg-repeat opacity-[0.11] mix-blend-overlay"
        style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '420px 420px' }}
        aria-hidden="true"
      />

      {/* Dark ink cinema edge vignette */}
      <div
        className="pointer-events-none fixed inset-0 z-[15]"
        style={{
          background:
            'radial-gradient(ellipse at center, transparent 52%, rgba(4,4,7,0.44) 84%, rgba(3,3,6,0.78) 100%)',
        }}
        aria-hidden="true"
      />

      <CutsceneAtmosphere variant="act2" />

      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-20"
        style={{ background: 'linear-gradient(to bottom, rgba(4,6,10,0.82), transparent)' }}
        aria-hidden="true"
      />

      <div className="pointer-events-none absolute top-6 left-6 z-30 flex items-center gap-2.5">
        <span
          className="inline-block w-1.5 h-1.5 rounded-full"
          style={{
            backgroundColor: cut.climaxTint === 'emerald' ? '#4ade80' : '#fde047',
            boxShadow:
              cut.climaxTint === 'emerald'
                ? '0 0 10px rgba(74,222,128,0.9)'
                : '0 0 10px rgba(253,224,71,0.9)',
          }}
        />
        <span className="font-mono text-[11px] font-semibold tracking-[0.18em] text-[#fde047] drop-shadow-[0_2px_8px_rgba(0,0,0,0.95)]">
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
          className="px-3 py-1.5 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 hover:border-primary/80 font-mono text-[11px] text-white/85 hover:text-white transition-colors cursor-pointer"
        >
          {muted ? '음소거' : '소리 켜짐'}
        </button>
        <button
          type="button"
          onClick={finish}
          className="px-3.5 py-1.5 rounded-full bg-black/55 backdrop-blur-sm border border-white/15 hover:border-danger hover:text-danger font-mono text-[11px] text-white/85 transition-colors cursor-pointer"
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
          key={`ending-sub-${activeIdx}`}
          className={`w-full max-w-[1000px] flex flex-col items-center text-center gap-2 transition-all duration-500 ease-out ${
            subLeaving ? 'opacity-0 translate-y-2' : 'animate-sub-in'
          }`}
        >
          {cut.epilogue && (
            <span
              className="px-3.5 py-0.5 mb-0.5 rounded-full border border-[#fde047]/45 bg-black/45 font-mono text-[10px] sm:text-[11px] font-bold tracking-[0.26em] text-[#fde047]"
              style={{ textShadow: '0 0 12px rgba(253,224,71,0.45)' }}
            >
              — {cut.epilogue} —
            </span>
          )}
          <p
            className={`keep-all text-[#f9f6ee] ${
              cut.isClimax
                ? 'text-[48px] sm:text-[70px] leading-[1.02] tracking-[0.04em]'
                : 'text-[38px] sm:text-[54px] leading-[1.08] tracking-[0.03em]'
            }`}
            style={{
              fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive",
              fontWeight: 400,
              filter: 'url(#ah-ending-brush)',
              textShadow: headlineGlow,
            }}
          >
            {cut.headline}
          </p>
          <div
            className="h-[1px] w-28 sm:w-40 my-0.5"
            style={{
              background:
                cut.climaxTint === 'emerald'
                  ? 'linear-gradient(to right, transparent, rgba(74,222,128,0.85), transparent)'
                  : 'linear-gradient(to right, transparent, rgba(253,224,71,0.8), transparent)',
            }}
            aria-hidden="true"
          />
          <p
            className="font-body text-[14px] sm:text-[17px] leading-relaxed text-[#ece7da]/94 keep-all max-w-[780px]"
            style={{
              textShadow: '0 2px 12px rgba(0,0,0,0.98), 0 1px 3px rgba(0,0,0,1)',
            }}
          >
            {cut.sub}
          </p>
        </div>

        <div className="w-full max-w-[780px] flex flex-col gap-2">
          <div className="grid grid-cols-8 gap-1.5">
            {cuts.map((c, i) => {
              const fillPct =
                i < activeIdx
                  ? 100
                  : i === activeIdx
                    ? Math.max(0, Math.min(100, Math.round((cutElapsedMs / c.durationMs) * 100)))
                    : 0
              return (
                <div key={c.tag} className="h-[2.5px] bg-white/18 overflow-hidden rounded-full">
                  <div
                    className="h-full transition-[width] duration-75"
                    style={{
                      width: `${fillPct}%`,
                      backgroundColor: c.climaxTint === 'emerald' ? '#4ade80' : '#fde047',
                    }}
                  />
                </div>
              )
            })}
          </div>
          <div className="flex items-center justify-between font-mono text-[10px] tracking-wide text-white/55">
            <span>{activeIdx < cuts.length - 1 ? '클릭 / SPACE 다음 컷' : '클릭 / SPACE 개발자 인사로'}</span>
            <span>ESC 건너뛰기</span>
          </div>
        </div>
      </div>
    </div>
  )
}
