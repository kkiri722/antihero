import { useEffect, useRef, useState, type FormEvent } from 'react'
import { ALL_FLOOR_ROOMS, getFloorNumberForRoom, isFloorEntryRoom } from '../game/enemyRegistry'
import { formatCheckpointDate, type RunCheckpoint } from '../game/runCheckpoints'
import type { SoulAxis } from '../game/types'
import { BuildGuideView, SoulLedgerView, type SavedRepoEntry } from './LobbyTabs'
import { SortieModal } from './SortieModal'
import { StoryBookView } from './StoryBookView'

type LobbyTab = 'gate' | 'guide' | 'ledger' | 'story'
type HoverMood = 'idle' | 'play'

interface TitleScreenProps {
  initialUrl: string
  loading: boolean
  errorMsg: string | null
  savedRepos: Record<string, SavedRepoEntry>
  checkpoints: readonly RunCheckpoint[]
  onDeleteRepo: (repoKey: string) => void
  onResumeCheckpoint: (cp: RunCheckpoint) => void
  onDeleteCheckpoint: (id: string) => void
  onResetAll: () => void
  muted: boolean
  bgmEnabled: boolean
  bgmAutoplayBlocked: boolean
  onToggleMute: () => void
  onToggleBgm: () => void
  onSummon: (githubUrl: string) => void
  onStyleStart: (axis: SoulAxis) => void
  onStartAct2: (withCutscene: boolean) => void
  onWatchIntro: () => void
  onWatchAct2Cutscene: () => void
  onWatchAct2Ending?: () => void
  onWatchAct2HiddenEnding?: () => void
  startRoom: number
  onChangeStartRoom: (roomNum: number) => void
  showDevTools: boolean
  onUnlockCheat: () => void
  act2Unlocked: boolean
  act2Cleared: boolean
  chapter: 1 | 2
  onChangeChapter: (ch: 1 | 2) => void
  karmaHardMode: boolean
  onToggleKarmaHardMode: () => void
}

const CHEAT_CODE = 'trapantihero'

const TITLE_EMBERS = [
  { left: '9%', size: 4, dur: 9.5, delay: 0.2, drift: 18 },
  { left: '16%', size: 3, dur: 11.2, delay: 2.8, drift: -22 },
  { left: '24%', size: 5, dur: 8.6, delay: 1.4, drift: 26 },
  { left: '33%', size: 3, dur: 12.0, delay: 4.1, drift: -14 },
  { left: '42%', size: 4, dur: 10.4, delay: 0.9, drift: 12 },
  { left: '51%', size: 3, dur: 9.8, delay: 3.3, drift: -20 },
  { left: '61%', size: 5, dur: 11.5, delay: 1.9, drift: 22 },
  { left: '69%', size: 3, dur: 8.9, delay: 5.0, drift: -18 },
  { left: '77%', size: 4, dur: 10.9, delay: 0.5, drift: 16 },
  { left: '84%', size: 3, dur: 12.4, delay: 3.7, drift: -24 },
  { left: '91%', size: 4, dur: 9.2, delay: 2.1, drift: -12 },
  { left: '47%', size: 4, dur: 13.0, delay: 6.2, drift: 14 },
] as const

export function TitleScreen({
  initialUrl,
  loading,
  errorMsg,
  savedRepos,
  checkpoints,
  onDeleteRepo,
  onResumeCheckpoint,
  onDeleteCheckpoint,
  onResetAll,
  muted,
  bgmEnabled,
  bgmAutoplayBlocked,
  onToggleMute,
  onToggleBgm,
  onSummon,
  onStyleStart,
  onStartAct2,
  onWatchIntro,
  onWatchAct2Cutscene,
  onWatchAct2Ending,
  onWatchAct2HiddenEnding,
  startRoom,
  onChangeStartRoom,
  showDevTools,
  onUnlockCheat,
  act2Unlocked,
  act2Cleared,
  chapter,
  onChangeChapter,
  karmaHardMode,
  onToggleKarmaHardMode,
}: TitleScreenProps) {
  const [tab, setTab] = useState<LobbyTab>('gate')
  const [lockNotice, setLockNotice] = useState<string | null>(null)
  const [url, setUrl] = useState(initialUrl)
  const [emptyHint, setEmptyHint] = useState(false)
  const [cheatOpen, setCheatOpen] = useState(false)
  const [cheatInput, setCheatInput] = useState('')
  const [sortieOpen, setSortieOpen] = useState(false)
  const [sortieFocusGithub, setSortieFocusGithub] = useState(false)
  const [hoverMood, setHoverMood] = useState<HoverMood>('idle')
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const [videoReady, setVideoReady] = useState(false)
  const [videoFailed, setVideoFailed] = useState(false)
  const [reducedMotion, setReducedMotion] = useState(() =>
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
      : false,
  )

  useEffect(() => {
    if (typeof window === 'undefined' || typeof window.matchMedia !== 'function') return
    const mq = window.matchMedia('(prefers-reduced-motion: reduce)')
    const onChange = (ev: MediaQueryListEvent) => setReducedMotion(ev.matches)
    mq.addEventListener?.('change', onChange)
    return () => mq.removeEventListener?.('change', onChange)
  }, [])

  useEffect(() => {
    setVideoReady(false)
    setVideoFailed(false)
  }, [chapter])

  useEffect(() => {
    if (chapter !== 1 || reducedMotion || videoFailed) return
    const el = videoRef.current
    if (!el) return

    const syncPlayback = () => {
      if (tab !== 'gate' || document.hidden) {
        el.pause()
      } else {
        const p = el.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      }
    }

    syncPlayback()
    document.addEventListener('visibilitychange', syncPlayback)
    const onFirstPointer = () => {
      if (tab === 'gate' && !document.hidden && el.paused) {
        const p = el.play()
        if (p && typeof p.catch === 'function') p.catch(() => {})
      }
    }
    window.addEventListener('pointerdown', onFirstPointer, { once: true, passive: true })
    return () => {
      document.removeEventListener('visibilitychange', syncPlayback)
      window.removeEventListener('pointerdown', onFirstPointer)
    }
  }, [chapter, tab, reducedMotion, videoFailed])

  useEffect(() => {
    if (errorMsg && chapter === 1) {
      setSortieOpen(true)
      setSortieFocusGithub(true)
    }
  }, [errorMsg, chapter])

  const handleCheatSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (cheatInput.trim().toLowerCase() === CHEAT_CODE) {
      onUnlockCheat()
    }
    setCheatInput('')
    setCheatOpen(false)
  }

  const floorEntries = ALL_FLOOR_ROOMS.map((room, idx) => ({
    roomNum: idx + 1,
    floor: getFloorNumberForRoom(idx + 1),
    label: room.label,
  })).filter((item) => isFloorEntryRoom(item.roomNum))

  const savedCount = Object.keys(savedRepos).length + checkpoints.length
  const latestCheckpoint = checkpoints[0] ?? null
  const latestAct1Cp = checkpoints.find((c) => c.act === 1) ?? null
  const latestAct2Cp = checkpoints.find((c) => c.act === 2) ?? null
  const trimmedUrl = url.trim()

  const openSortie = (focusGithub: boolean) => {
    setEmptyHint(false)
    setSortieFocusGithub(focusGithub)
    setSortieOpen(true)
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (loading) return
    if (!trimmedUrl) {
      setEmptyHint(true)
      return
    }
    setEmptyHint(false)
    onSummon(trimmedUrl)
  }

  const handleQuickSummon = (repoKey: string) => {
    const fullUrl = `https://github.com/${repoKey}`
    setUrl(fullUrl)
    setSortieOpen(false)
    setTab('gate')
    onSummon(fullUrl)
  }

  const menuItems: { id: Exclude<LobbyTab, 'gate'>; label: string }[] = [
    { id: 'story', label: '스토리' },
    { id: 'guide', label: '가이드' },
    { id: 'ledger', label: savedCount > 0 ? `기록 ${savedCount}` : '기록' },
  ]

  const mascotSrc =
    chapter === 2
      ? '/mascot/angel-idle.webp'
      : errorMsg || emptyHint || hoverMood === 'play'
        ? '/mascot/angry.webp'
        : '/mascot/basic.webp'

  const mascotWhisper =
    chapter === 2
      ? hoverMood === 'play'
        ? 'soul.json 날개로 하늘을 뚫자!'
        : null
      : hoverMood === 'play'
        ? latestAct1Cp
          ? '직전 층에서 바로 이어가자.'
          : '이번엔 진짜 배포하고 오자.'
        : null

  const posterSrc = chapter === 2 ? '/game/arenas/title-bg-act2.webp' : '/game/arenas/title-bg.webp'
  const videoSrc = chapter === 1 ? '/game/arenas/title-bg-act1.mp4' : null
  const showVideo = Boolean(videoSrc) && !reducedMotion && !videoFailed

  return (
    <div className="ah-ml-title-root relative min-h-screen w-full overflow-x-hidden bg-[#060609] text-on-surface flex flex-col">
      {/* Living trailer-style underworld key art backdrop (instant WebP poster + optional looping MP4 for Act 1) */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src={posterSrc}
          alt=""
          className={`w-full h-full object-cover object-top select-none transition-opacity duration-700 ${
            showVideo && videoReady ? 'opacity-0' : 'opacity-[0.92] animate-title-breathe'
          }`}
        />
        {showVideo && videoSrc && (
          <video
            key={chapter}
            ref={videoRef}
            src={videoSrc}
            poster={posterSrc}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            onPlaying={() => setVideoReady(true)}
            onCanPlay={() => setVideoReady(true)}
            onError={() => setVideoFailed(true)}
            className={`absolute inset-0 w-full h-full object-cover object-top select-none transition-opacity duration-700 ${
              videoReady ? 'opacity-[0.94]' : 'opacity-0'
            }`}
          />
        )}
        <div
          className="absolute inset-x-0 bottom-0 h-[65%] overflow-hidden opacity-[0.26] mix-blend-screen"
          style={{
            maskImage: 'linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.6) 55%, transparent 100%)',
            WebkitMaskImage: 'linear-gradient(to top, rgba(0,0,0,0.95) 0%, rgba(0,0,0,0.6) 55%, transparent 100%)',
          }}
        >
          <div
            className="w-[200%] h-full bg-repeat-x animate-lobby-mist-slow"
            style={{
              backgroundImage: 'url(/game/textures/fog-wisps.webp)',
              backgroundSize: '50% 100%',
            }}
          />
        </div>
        <div className="absolute inset-0 overflow-hidden opacity-[0.14] mix-blend-screen brightness-110 saturate-50">
          <div
            className="w-[200%] h-full bg-repeat-x animate-lobby-mist-reverse"
            style={{
              backgroundImage: 'url(/game/textures/fog-wisps.webp)',
              backgroundSize: '50% 100%',
            }}
          />
        </div>

        {/* Rising spirit embers / wisps */}
        {tab === 'gate' && (
          <div className="absolute inset-0 overflow-hidden">
            {TITLE_EMBERS.map((em, idx) => {
              const color =
                chapter === 2
                  ? idx % 2 === 0
                    ? '#7dd3fc'
                    : '#fde047'
                  : idx % 3 === 0
                    ? '#ff6b72'
                    : '#f5c542'
              return (
                <span
                  key={idx}
                  className="animate-ember-rise absolute bottom-[-16px] rounded-full"
                  style={{
                    left: em.left,
                    width: em.size,
                    height: em.size,
                    backgroundColor: color,
                    boxShadow: `0 0 ${em.size * 3}px ${color}`,
                    animationDuration: `${em.dur}s`,
                    animationDelay: `${em.delay}s`,
                    ['--ember-drift' as string]: `${em.drift}px`,
                  }}
                />
              )
            })}
          </div>
        )}

        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 84% 74% at 50% 42%, rgba(5,7,11,0.04) 0%, rgba(5,7,11,0.34) 68%, rgba(4,6,10,0.82) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, rgba(5,7,11,0.62) 0%, rgba(5,7,11,0.06) 24%, rgba(5,7,11,0.12) 52%, rgba(5,7,11,0.64) 82%, rgba(5,7,11,0.92) 100%)',
          }}
        />
        {tab !== 'gate' && (
          <div className="absolute inset-0 bg-[#06080d]/74 transition-opacity duration-200" />
        )}
      </div>

      {/* Minimal game header (no centered SaaS nav pill) */}
      <header className="ah-ml-header relative z-10 w-full px-4 sm:px-6 pt-3.5 pb-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-2.5 shrink-0 min-w-0">
          <button
            type="button"
            onClick={() => {
              setTab('gate')
              if (!showDevTools) setCheatOpen((v) => !v)
            }}
            className="shrink-0 cursor-pointer focus:outline-none"
            aria-label="홈으로"
          >
            <img
              src="/logo.png"
              alt="ANTI-HERO"
              className="ah-ml-logo h-8 sm:h-9 w-auto object-contain select-none"
            />
          </button>
          {tab !== 'gate' && (
            <button
              type="button"
              onClick={() => setTab('gate')}
              className="ah-ml-util-btn px-2.5 py-1 rounded-xs border border-white/15 bg-[#080a10]/72 backdrop-blur-md font-mono text-[11px] text-on-surface-muted hover:border-primary hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
            >
              ← 타이틀
            </button>
          )}
          {!showDevTools && cheatOpen && (
            <form onSubmit={handleCheatSubmit} className="flex items-center">
              <input
                type="text"
                autoFocus
                value={cheatInput}
                onChange={(e) => setCheatInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === 'Escape') {
                    setCheatOpen(false)
                    setCheatInput('')
                  }
                }}
                aria-label="치트 코드"
                className="w-28 bg-white text-neutral-900 border border-neutral-300 rounded-xs px-2 py-1 font-mono text-xs shadow-md focus:outline-none"
              />
            </form>
          )}
        </div>

        <div className="flex items-center justify-end gap-1.5 shrink-0 flex-wrap">
          <nav aria-label="보조 메뉴" className="inline-flex items-center gap-1">
            {menuItems.map((item) => {
              const active = tab === item.id
              return (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setTab(item.id)}
                  className={`ah-ml-util-btn px-2.5 py-1.5 rounded-xs border backdrop-blur-md font-body text-[11px] transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                    active
                      ? 'bg-primary text-on-primary border-primary font-bold'
                      : 'bg-[#080a10]/65 border-white/12 text-on-surface/80 hover:border-primary/70 hover:text-primary'
                  }`}
                >
                  {item.label}
                </button>
              )
            })}
          </nav>

          <span className="hidden sm:inline-block h-4 w-[1px] bg-white/15 mx-0.5" aria-hidden="true" />

          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            title={muted ? '효과음/음소거 해제' : '전체 음소거'}
            className={`ah-ml-util-btn px-2.5 py-1.5 rounded-xs border bg-[#080a10]/65 backdrop-blur-md font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
              muted
                ? 'border-danger/60 text-danger hover:border-danger'
                : 'border-white/12 text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {muted ? '음소거' : 'SFX'}
          </button>
          <button
            type="button"
            onClick={onToggleBgm}
            aria-pressed={bgmEnabled}
            title={
              !bgmEnabled
                ? 'BGM 켜기'
                : muted
                  ? '전체 음소거 해제 시 BGM이 재생됩니다'
                  : bgmAutoplayBlocked
                    ? '클릭하여 메인 테마곡 재생'
                    : 'BGM 켜기/끄기'
            }
            className={`ah-ml-util-btn px-2.5 py-1.5 rounded-xs border bg-[#080a10]/65 backdrop-blur-md font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
              !bgmEnabled
                ? 'border-danger/60 text-danger hover:border-danger'
                : muted
                  ? 'border-white/12 text-on-surface-dim hover:border-primary hover:text-primary'
                  : bgmAutoplayBlocked
                    ? 'border-primary/70 text-primary shadow-[0_0_12px_rgba(245,197,66,0.22)] hover:border-primary'
                    : 'border-white/12 text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {bgmEnabled ? 'BGM' : 'BGM OFF'}
          </button>
          <button
            type="button"
            onClick={chapter === 2 ? onWatchAct2Cutscene : onWatchIntro}
            className="ah-ml-util-btn px-2.5 py-1.5 rounded-xs border border-white/12 bg-[#080a10]/65 backdrop-blur-md font-body text-[11px] text-on-surface-muted hover:border-primary hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
          >
            {chapter === 2 ? '2막 컷신' : '오프닝'}
          </button>
        </div>
      </header>

      <main className="ah-ml-main relative z-10 flex-1 w-full px-5 pb-8 flex flex-col items-center justify-center">
        {tab === 'gate' && (
          <div className="ah-ml-gate w-full max-w-[920px] flex flex-col items-center gap-4 sm:gap-5 py-2">
            <div className="contents ah-ml-hero-wrap">
              {/* Living Floating Mascot + Hover Whisper */}
              <div className="relative flex items-center justify-center shrink-0">
                <div
                  className="ah-ml-mascot-glow pointer-events-none absolute w-[320px] h-[320px] rounded-full blur-3xl opacity-55 transition-all duration-500"
                  style={{
                    background:
                      chapter === 2
                        ? 'radial-gradient(circle, rgba(56,189,248,0.38) 0%, rgba(245,197,66,0.26) 48%, transparent 74%)'
                        : hoverMood === 'play'
                          ? 'radial-gradient(circle, rgba(230,57,70,0.34) 0%, rgba(245,197,66,0.22) 48%, transparent 74%)'
                          : 'radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(245,197,66,0.24) 45%, transparent 72%)',
                  }}
                  aria-hidden="true"
                />
                <div
                  className="ah-ml-mascot-shadow pointer-events-none absolute -bottom-1 w-[184px] h-[24px] rounded-full blur-md opacity-70"
                  style={{ background: 'radial-gradient(ellipse, rgba(0,0,0,0.92) 0%, transparent 72%)' }}
                  aria-hidden="true"
                />
                <img
                  src={mascotSrc}
                  alt={chapter === 2 ? '404 천사 사공사자' : '사공사자'}
                  className={
                    chapter === 2
                      ? 'ah-ml-mascot-img animate-mascot-float relative z-10 w-[216px] h-[216px] sm:w-[264px] sm:h-[264px] object-contain select-none drop-shadow-[0_22px_40px_rgba(0,0,0,0.86)]'
                      : 'ah-ml-mascot-img animate-mascot-float relative z-10 w-[204px] h-[204px] sm:w-[252px] sm:h-[252px] object-contain select-none drop-shadow-[0_22px_40px_rgba(0,0,0,0.86)]'
                  }
                />
                {mascotWhisper && (
                  <div
                    className="pointer-events-none absolute -top-2 left-1/2 -translate-x-1/2 z-20 px-3 py-1 rounded-full border border-primary/45 bg-[#090b11]/90 backdrop-blur-md font-body text-[11px] font-medium text-[#fde68a] shadow-[0_6px_18px_rgba(0,0,0,0.72)] whitespace-nowrap"
                    aria-live="polite"
                  >
                    {mascotWhisper}
                  </div>
                )}
              </div>

              <div className="contents ah-ml-hero-copy">
                <h1
                  className="ah-ml-title relative text-center select-none -rotate-[1.4deg] my-0.5 px-3"
                  style={{
                    fontFamily: "'East Sea Dokdo', cursive",
                    fontWeight: 400,
                  }}
                >
                  <svg width="0" height="0" className="absolute" aria-hidden="true">
                    <defs>
                      <filter id="ah-brush-ink" x="-8%" y="-12%" width="116%" height="124%">
                        <feTurbulence type="fractalNoise" baseFrequency="0.055 0.09" numOctaves="2" seed="7" result="noise" />
                        <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" xChannelSelector="R" yChannelSelector="G" />
                      </filter>
                    </defs>
                  </svg>

                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -inset-x-6 top-1 bottom-0 rounded-full blur-3xl opacity-75"
                    style={{
                      background:
                        'radial-gradient(ellipse 68% 58% at 50% 54%, rgba(0,0,0,0.82) 0%, rgba(120,10,16,0.3) 54%, transparent 80%)',
                    }}
                  />

                  <span
                    className="ah-ml-title-l1 relative block text-[58px] sm:text-[80px] leading-[0.94] tracking-[0.045em]"
                    style={{ filter: 'url(#ah-brush-ink)' }}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 text-transparent"
                      style={{
                        textShadow:
                          '0 2px 6px rgba(0,0,0,0.95), 0 8px 20px rgba(0,0,0,0.92), 0 18px 36px rgba(0,0,0,0.72)',
                      }}
                    >
                      {chapter === 2 ? '삭제된 하늘을 뚫고,' : '이승에 멈춘 인연,'}
                    </span>
                    <span
                      className="relative bg-clip-text text-transparent"
                      style={{
                        backgroundImage:
                          chapter === 2
                            ? 'linear-gradient(180deg, #f0f9ff 0%, #bae6fd 58%, #7dd3fc 100%)'
                            : 'linear-gradient(180deg, #ffffff 0%, #f6f3ec 56%, #d2cbc0 100%)',
                      }}
                    >
                      {chapter === 2 ? '삭제된 하늘을 뚫고,' : '이승에 멈춘 인연,'}
                    </span>
                  </span>

                  <span
                    className="ah-ml-title-l2 relative block text-[70px] sm:text-[98px] leading-[0.92] tracking-[0.055em] -mt-1"
                    style={{ filter: 'url(#ah-brush-ink)' }}
                  >
                    <span
                      aria-hidden="true"
                      className="pointer-events-none absolute inset-0 text-transparent"
                      style={{
                        textShadow:
                          chapter === 2
                            ? '0 3px 8px rgba(0,0,0,0.96), 0 10px 26px rgba(0,0,0,0.92), 0 0 32px rgba(56,189,248,0.55), 0 0 60px rgba(245,197,66,0.36)'
                            : '0 3px 8px rgba(0,0,0,0.96), 0 10px 26px rgba(0,0,0,0.92), 0 0 32px rgba(230,57,70,0.55), 0 0 60px rgba(153,27,27,0.4)',
                      }}
                    >
                      {chapter === 2 ? 'soul.json으로 비상하라' : '저승을 깨고 꺼내라'}
                    </span>
                    <span
                      className="relative bg-clip-text text-transparent"
                      style={{
                        backgroundImage:
                          chapter === 2
                            ? 'linear-gradient(180deg, #7dd3fc 0%, #38bdf8 46%, #f5c542 100%)'
                            : 'linear-gradient(180deg, #ff6b6b 0%, #e63946 44%, #991b1b 100%)',
                      }}
                    >
                      {chapter === 2 ? 'soul.json으로 비상하라' : '저승을 깨고 꺼내라'}
                    </span>
                  </span>

                  <span
                    aria-hidden="true"
                    className="ah-ml-title-line pointer-events-none mx-auto mt-1 block h-[3px] w-[72%] rounded-full opacity-75"
                    style={{
                      filter: 'url(#ah-brush-ink)',
                      background:
                        chapter === 2
                          ? 'linear-gradient(90deg, transparent 0%, rgba(56,189,248,0.85) 18%, rgba(245,197,66,0.95) 50%, rgba(56,189,248,0.65) 82%, transparent 100%)'
                          : 'linear-gradient(90deg, transparent 0%, rgba(230,57,70,0.85) 18%, rgba(255,107,107,0.95) 50%, rgba(230,57,70,0.65) 82%, transparent 100%)',
                    }}
                  />
                </h1>

                <div className="ah-ml-chapter-row flex flex-wrap items-center justify-center gap-2">
                  <div
                    role="tablist"
                    aria-label="챕터 선택"
                    className="inline-grid grid-cols-2 gap-1 rounded-xs border border-white/15 bg-[#070b14]/78 backdrop-blur-md p-1 shadow-[0_10px_26px_rgba(0,0,0,0.5)]"
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={chapter === 1}
                      onClick={() => {
                        setLockNotice(null)
                        onChangeChapter(1)
                      }}
                      className={`ah-ml-chapter-btn min-h-[34px] px-4 rounded-[6px] font-mono text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                        chapter === 1
                          ? 'bg-[#e63946] text-white'
                          : 'text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      제1막 · 1~6층
                    </button>
                    {act2Unlocked || showDevTools ? (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={chapter === 2}
                        onClick={() => {
                          setLockNotice(null)
                          onChangeChapter(2)
                        }}
                        className={`ah-ml-chapter-btn min-h-[34px] px-4 rounded-[6px] font-mono text-[11px] font-bold transition-colors cursor-pointer whitespace-nowrap ${
                          chapter === 2
                            ? 'bg-[#38bdf8] text-[#05080f]'
                            : 'text-on-surface-muted hover:text-on-surface'
                        }`}
                      >
                        제2막 · 7~12층
                      </button>
                    ) : (
                      <button
                        type="button"
                        role="tab"
                        aria-selected={false}
                        aria-disabled="true"
                        title="제1막 6층 염라대왕 클리어 시 해금됩니다."
                        onClick={() =>
                          setLockNotice('제1막 6층 염라대왕 클리어 시 제2막 [7~12층]이 열립니다.')
                        }
                        className="ah-ml-chapter-btn min-h-[34px] px-4 rounded-[6px] font-mono text-[11px] font-bold text-white/40 hover:text-white/65 transition-colors cursor-not-allowed whitespace-nowrap"
                      >
                        🔒 제2막 · 7~12층
                      </button>
                    )}
                  </div>

                  {(act2Cleared || showDevTools) && (
                    <button
                      type="button"
                      aria-pressed={karmaHardMode}
                      onClick={onToggleKarmaHardMode}
                      title="적 HP +30% · 피해 +25%"
                      className={`ah-ml-chapter-btn min-h-[34px] px-3 rounded-xs border font-mono text-[11px] font-bold transition-colors cursor-pointer backdrop-blur-md whitespace-nowrap ${
                        karmaHardMode
                          ? 'bg-[#e63946]/25 border-primary text-primary shadow-[0_0_16px_rgba(245,197,66,0.28)]'
                          : 'bg-[#090b11]/72 border-white/15 text-on-surface-muted hover:border-danger/60 hover:text-on-surface'
                      }`}
                    >
                      {karmaHardMode ? '🔥 하드 ON' : '🔥 하드 모드'}
                    </button>
                  )}
                </div>

                {lockNotice && (
                  <p className="font-body text-[11px] text-[#7dd3fc] text-center keep-all -mt-1">
                    {lockNotice}
                  </p>
                )}

                {/* Play-First Cinematic CTA Dock */}
                {chapter === 1 ? (
                  <div className="ah-ml-cta-dock flex flex-col items-center gap-2.5 pt-2">
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      {latestAct1Cp ? (
                        <>
                          <button
                            type="button"
                            disabled={loading}
                            onMouseEnter={() => setHoverMood('play')}
                            onMouseLeave={() => setHoverMood('idle')}
                            onClick={() => onResumeCheckpoint(latestAct1Cp)}
                            className="ah-ml-cta-primary min-h-[52px] px-7 sm:px-9 rounded-[8px] bg-gradient-to-r from-[#f5c542] to-[#fde047] text-[#09090b] font-headline text-[16px] font-bold hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 shadow-[0_0_32px_rgba(245,197,66,0.34),0_12px_28px_rgba(0,0,0,0.55)] flex items-center gap-2 whitespace-nowrap"
                          >
                            <span>▶ 이어하기</span>
                            <span className="font-mono text-[11px] font-semibold opacity-75">
                              {latestAct1Cp.roomLabel.split('·')[0].trim()}
                            </span>
                          </button>
                          <button
                            type="button"
                            disabled={loading}
                            onMouseEnter={() => setHoverMood('play')}
                            onMouseLeave={() => setHoverMood('idle')}
                            onClick={() => openSortie(false)}
                            className="ah-ml-cta-secondary min-h-[52px] px-6 rounded-[8px] border border-[#e63946]/70 bg-[#14090c]/82 backdrop-blur-md text-[#f9f6ee] hover:bg-[#e63946]/25 hover:border-[#ff6b72] font-headline text-[15px] font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-[0_10px_24px_rgba(0,0,0,0.48)]"
                          >
                            ⚔ 새로 출격
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={loading}
                          onMouseEnter={() => setHoverMood('play')}
                          onMouseLeave={() => setHoverMood('idle')}
                          onClick={() => openSortie(false)}
                          className="ah-ml-cta-primary min-h-[56px] px-10 sm:px-12 rounded-[8px] bg-gradient-to-r from-[#e63946] via-[#f59e0b] to-[#f5c542] text-[#09090b] font-headline text-[17px] sm:text-[18px] font-bold tracking-tight hover:brightness-110 active:scale-[0.98] transition-all cursor-pointer disabled:opacity-50 shadow-[0_0_38px_rgba(245,158,11,0.34),0_14px_32px_rgba(0,0,0,0.6)] whitespace-nowrap"
                        >
                          ⚔ 저승으로 출격
                        </button>
                      )}
                    </div>

                    {latestCheckpoint && latestCheckpoint.act === 1 && (
                      <span className="ah-ml-hide font-mono text-[10px] text-white/45 tabular-nums">
                        최근 저장: {latestCheckpoint.roomLabel} · {formatCheckpointDate(latestCheckpoint.updatedAt)}
                      </span>
                    )}
                  </div>
                ) : (
                  <div className="ah-ml-cta-dock flex flex-col items-center gap-2.5 pt-2">
                    <div className="flex flex-wrap items-center justify-center gap-2.5">
                      {latestAct2Cp ? (
                        <>
                          <button
                            type="button"
                            disabled={loading}
                            onMouseEnter={() => setHoverMood('play')}
                            onMouseLeave={() => setHoverMood('idle')}
                            onClick={() => onResumeCheckpoint(latestAct2Cp)}
                            className="ah-ml-cta-primary min-h-[52px] px-7 sm:px-9 rounded-[8px] bg-gradient-to-r from-[#38bdf8] to-[#f5c542] text-[#05080f] font-headline text-[16px] font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-[0_0_32px_rgba(56,189,248,0.36)]"
                          >
                            ▶ 이어하기 ({latestAct2Cp.roomLabel.split('·')[0].trim()})
                          </button>
                          <button
                            type="button"
                            disabled={loading}
                            onClick={() => onStartAct2(false)}
                            className="ah-ml-cta-secondary min-h-[52px] px-6 rounded-[8px] border border-[#38bdf8]/60 bg-[#08101c]/82 text-[#bae6fd] hover:bg-[#38bdf8]/20 hover:text-white font-headline text-[15px] font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap backdrop-blur-md"
                          >
                            새로 출격
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          disabled={loading}
                          onMouseEnter={() => setHoverMood('play')}
                          onMouseLeave={() => setHoverMood('idle')}
                          onClick={() => onStartAct2(false)}
                          className="ah-ml-cta-primary min-h-[56px] px-10 rounded-[8px] bg-gradient-to-r from-[#38bdf8] to-[#f5c542] text-[#05080f] font-headline text-[17px] font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-[0_0_36px_rgba(56,189,248,0.38)]"
                        >
                          soul.json 비상 출격 →
                        </button>
                      )}
                      <button
                        type="button"
                        disabled={loading}
                        onClick={() => onStartAct2(true)}
                        className="ah-ml-cta-secondary min-h-[52px] px-5 rounded-[8px] border border-white/15 bg-[#08101c]/72 text-[#bae6fd] hover:border-[#38bdf8] hover:text-white font-headline text-sm font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap backdrop-blur-md"
                      >
                        컷신 다시 보기
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </div>

            {showDevTools && (
              <div className="w-full max-w-[600px] bg-[#090b11]/78 backdrop-blur-md border border-white/12 rounded-xs px-3.5 py-2.5 flex flex-col gap-2 shadow-[0_12px_28px_rgba(0,0,0,0.48)]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[10px] font-bold text-primary tracking-wider">
                      [DEV] 테스트 시작 위치
                    </span>
                    <button
                      type="button"
                      onClick={onWatchAct2Cutscene}
                      className="px-2 py-0.5 rounded-xs border border-[#38bdf8]/50 bg-[#38bdf8]/12 font-mono text-[10px] font-bold text-[#7dd3fc] hover:bg-[#38bdf8]/22 transition-colors cursor-pointer"
                    >
                      2막 컷신 보기
                    </button>
                    {onWatchAct2Ending && (
                      <button
                        type="button"
                        onClick={onWatchAct2Ending}
                        className="px-2 py-0.5 rounded-xs border border-[#fde047]/50 bg-[#fde047]/12 font-mono text-[10px] font-bold text-[#fde047] hover:bg-[#fde047]/22 transition-colors cursor-pointer"
                      >
                        2막 엔딩 컷신
                      </button>
                    )}
                    {onWatchAct2HiddenEnding && (
                      <button
                        type="button"
                        onClick={onWatchAct2HiddenEnding}
                        className="px-2 py-0.5 rounded-xs border border-[#4ade80]/55 bg-[#4ade80]/12 font-mono text-[10px] font-bold text-[#86efac] hover:bg-[#4ade80]/22 transition-colors cursor-pointer"
                      >
                        👑 히든 엔딩
                      </button>
                    )}
                  </div>
                  <div className="flex items-center gap-1 flex-wrap">
                    {floorEntries.map((entry) => {
                      const activeFloor = getFloorNumberForRoom(startRoom) === entry.floor
                      return (
                        <button
                          key={entry.roomNum}
                          type="button"
                          onClick={() => onChangeStartRoom(entry.roomNum)}
                          className={`px-2 py-0.5 rounded-xs border font-mono text-[10px] transition-colors cursor-pointer ${
                            activeFloor
                              ? 'bg-primary/20 border-primary text-primary font-bold'
                              : 'bg-surface border-hairline text-on-surface-muted hover:border-primary/60 hover:text-on-surface'
                          }`}
                        >
                          {entry.floor}층
                        </button>
                      )
                    })}
                  </div>
                </div>
                <select
                  aria-label="DEV 테스트 시작 방 선택"
                  value={startRoom}
                  onChange={(e) => onChangeStartRoom(Number(e.target.value))}
                  className="w-full bg-input-surface border border-input-border rounded-xs px-2.5 py-1.5 font-mono text-[11px] text-on-surface focus:border-primary focus:outline-none cursor-pointer"
                >
                  {ALL_FLOOR_ROOMS.map((room, idx) => (
                    <option key={room.label} value={idx + 1}>
                      {idx + 1}방 · {room.label}
                    </option>
                  ))}
                </select>
              </div>
            )}

            {errorMsg && !sortieOpen && (
              <div
                role="alert"
                className="w-full max-w-[560px] bg-card border border-danger/70 rounded-xs px-4 py-3 font-body text-sm text-on-surface keep-all"
              >
                <span className="font-mono text-xs text-danger mr-2">[404]</span>
                {errorMsg}
              </div>
            )}
          </div>
        )}

        <SortieModal
          open={sortieOpen}
          initialFocusGithub={sortieFocusGithub}
          url={url}
          onChangeUrl={(v) => {
            setUrl(v)
            if (emptyHint && v.trim()) setEmptyHint(false)
          }}
          loading={loading}
          errorMsg={errorMsg}
          emptyHint={emptyHint}
          savedRepos={savedRepos}
          onStyleStart={(axis) => {
            setSortieOpen(false)
            onStyleStart(axis)
          }}
          onSubmitGithub={handleSubmit}
          onQuickSummon={handleQuickSummon}
          onClose={() => setSortieOpen(false)}
        />

        {tab === 'guide' && <BuildGuideView />}

        {tab === 'ledger' && (
          <SoulLedgerView
            savedRepos={savedRepos}
            checkpoints={checkpoints}
            loading={loading}
            onQuickSummon={handleQuickSummon}
            onDeleteRepo={onDeleteRepo}
            onResumeCheckpoint={onResumeCheckpoint}
            onDeleteCheckpoint={onDeleteCheckpoint}
            onResetAll={onResetAll}
            onGoToGate={() => setTab('gate')}
          />
        )}
        {tab === 'story' && <StoryBookView onGoToGate={() => setTab('gate')} />}
      </main>

      {bgmAutoplayBlocked && bgmEnabled && !muted && (
        <div
          className="ah-ml-bgm-toast pointer-events-none fixed bottom-4 left-1/2 -translate-x-1/2 z-40 px-4 py-1.5 rounded-full border border-primary/40 bg-[#080a10]/85 backdrop-blur-md font-body text-[12px] text-primary/95 shadow-[0_6px_24px_rgba(0,0,0,0.65)] whitespace-nowrap"
          role="status"
          aria-live="polite"
        >
          🔊 화면을 클릭하면 메인 테마곡이 재생됩니다
        </div>
      )}
    </div>
  )
}
