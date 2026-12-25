import { useState, type FormEvent } from 'react'
import { ALL_FLOOR_ROOMS, getFloorNumberForRoom, isFloorEntryRoom } from '../game/enemyRegistry'
import { formatCheckpointDate, type RunCheckpoint } from '../game/runCheckpoints'
import { ALL_AXES, AXIS_META, type SoulAxis } from '../game/types'
import { BuildGuideView, SoulLedgerView, type SavedRepoEntry } from './LobbyTabs'
import { StoryBookView } from './StoryBookView'

type LobbyTab = 'gate' | 'guide' | 'ledger' | 'story'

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

const CLASS_SHORT_ROLE: Record<SoulAxis, { role: string; desc: string }> = {
  frontend: {
    role: '연사 · 체인',
    desc: '빠른 연사와 번개 연쇄로 화면을 쓸어버리는 폭딜형',
  },
  backend: {
    role: '포탑 · 자동화',
    desc: '자동 워커 포탑과 전기 장벽으로 전장을 장악하는 설치형',
  },
  data: {
    role: '블랙홀 · 부식',
    desc: '적을 한곳에 묶어 부식·연쇄 폭발시키는 제어형',
  },
  system: {
    role: '방벽 · 반사',
    desc: '적 탄막을 지우고 2.2배 반사하며 정면 돌파하는 돌격형',
  },
}

const CHEAT_CODE = 'trapantihero'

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
  const trimmedUrl = url.trim()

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
    setTab('gate')
    onSummon(fullUrl)
  }

  const navItems: { id: LobbyTab; label: string }[] = [
    { id: 'gate', label: '홈' },
    { id: 'guide', label: '스킬 가이드' },
    { id: 'ledger', label: savedCount > 0 ? `저장 기록 ${savedCount}` : '저장 기록' },
    { id: 'story', label: '게임 스토리' },
  ]

  return (
    <div className="ah-ml-title-root relative min-h-screen w-full overflow-x-hidden bg-[#060609] text-on-surface flex flex-col">
      {/* Trailer-style underworld key art backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src={chapter === 2 ? '/game/arenas/title-bg-act2.webp' : '/game/arenas/title-bg.webp'}
          alt=""
          className="w-full h-full object-cover object-top opacity-[0.88] select-none transition-opacity duration-300"
        />
        <div
          className="absolute inset-x-0 bottom-0 h-[65%] overflow-hidden opacity-[0.24] mix-blend-screen"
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
        <div className="absolute inset-0 overflow-hidden opacity-[0.13] mix-blend-screen brightness-110 saturate-50">
          <div
            className="w-[200%] h-full bg-repeat-x animate-lobby-mist-reverse"
            style={{
              backgroundImage: 'url(/game/textures/fog-wisps.webp)',
              backgroundSize: '50% 100%',
            }}
          />
        </div>
        <div
          className="absolute inset-0"
          style={{
            background:
              'radial-gradient(ellipse 80% 72% at 50% 42%, rgba(5,7,11,0.08) 0%, rgba(5,7,11,0.42) 68%, rgba(4,6,10,0.82) 100%)',
          }}
        />
        <div
          className="absolute inset-0"
          style={{
            background:
              'linear-gradient(to bottom, rgba(5,7,11,0.68) 0%, rgba(5,7,11,0.12) 22%, rgba(5,7,11,0.22) 48%, rgba(5,7,11,0.72) 78%, rgba(5,7,11,0.92) 100%)',
          }}
        />
        {tab !== 'gate' && (
          <div className="absolute inset-0 bg-[#06080d]/72 transition-opacity duration-200" />
        )}
      </div>

      <header className="ah-ml-header relative z-10 w-full px-4 sm:px-6 pt-3.5 pb-2 flex items-center justify-between sm:grid sm:grid-cols-[1fr_auto_1fr] gap-3">
        <div className="flex items-center gap-2 shrink-0 min-w-0 justify-self-start">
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

        <nav
          aria-label="메인 메뉴"
          className="ah-ml-nav justify-self-center bg-[#080a10]/72 backdrop-blur-md border border-white/12 rounded-xs p-1 inline-flex items-center gap-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          {navItems.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`ah-ml-nav-btn px-3 sm:px-4 py-1.5 rounded-[7px] font-body text-[13px] transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
                  active
                    ? 'bg-primary text-on-primary font-bold'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {item.label}
              </button>
            )
          })}
        </nav>

        <div className="flex items-center justify-end gap-1.5 shrink-0 justify-self-end">
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            title={muted ? '효과음/음소거 해제' : '전체 음소거'}
            className={`ah-ml-util-btn px-2.5 py-1.5 rounded-xs border bg-[#080a10]/72 backdrop-blur-md font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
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
            className={`ah-ml-util-btn px-2.5 py-1.5 rounded-xs border bg-[#080a10]/72 backdrop-blur-md font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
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
            className="ah-ml-util-btn px-2.5 py-1.5 rounded-xs border border-white/12 bg-[#080a10]/72 backdrop-blur-md font-body text-[11px] text-on-surface-muted hover:border-primary hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
          >
            {chapter === 2 ? '2막 컷신' : '오프닝'}
          </button>
        </div>
      </header>

      <main className="ah-ml-main relative z-10 flex-1 w-full px-5 pb-6 flex flex-col items-center justify-center">
        {tab === 'gate' && (
          <div className="ah-ml-gate w-full max-w-[920px] flex flex-col items-center gap-4 py-2">
            <div className="contents ah-ml-hero-wrap">
              <div className="relative flex items-center justify-center shrink-0">
                <div
                  className="ah-ml-mascot-glow pointer-events-none absolute w-[280px] h-[280px] rounded-full blur-3xl opacity-50 transition-all duration-500"
                  style={{
                    background:
                      chapter === 2
                        ? 'radial-gradient(circle, rgba(56,189,248,0.34) 0%, rgba(245,197,66,0.24) 48%, transparent 74%)'
                        : 'radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(245,197,66,0.22) 45%, transparent 72%)',
                  }}
                  aria-hidden="true"
                />
                <div
                  className="ah-ml-mascot-shadow pointer-events-none absolute -bottom-1 w-[168px] h-[22px] rounded-full blur-md opacity-70"
                  style={{ background: 'radial-gradient(ellipse, rgba(0,0,0,0.9) 0%, transparent 72%)' }}
                  aria-hidden="true"
                />
                <img
                  src={
                    chapter === 2
                      ? '/mascot/angel-idle.webp'
                      : errorMsg || emptyHint
                        ? '/mascot/angry.webp'
                        : '/mascot/basic.webp'
                  }
                  alt={chapter === 2 ? '404 천사 사공사자' : '사공사자'}
                  className={
                    chapter === 2
                      ? 'ah-ml-mascot-img relative z-10 w-[200px] h-[200px] sm:w-[244px] sm:h-[244px] object-contain select-none drop-shadow-[0_18px_36px_rgba(0,0,0,0.84)]'
                      : 'ah-ml-mascot-img relative z-10 w-[184px] h-[184px] sm:w-[228px] sm:h-[228px] object-contain select-none drop-shadow-[0_18px_36px_rgba(0,0,0,0.84)]'
                  }
                />
              </div>

              <div className="contents ah-ml-hero-copy">
                <h1
                  className="ah-ml-title relative text-center select-none -rotate-[1.4deg] my-1 px-3"
                  style={{
                    fontFamily: "'East Sea Dokdo', cursive",
                    fontWeight: 400,
                  }}
                >
              {/* Inline SVG dry-brush ink edge filter */}
              <svg width="0" height="0" className="absolute" aria-hidden="true">
                <defs>
                  <filter id="ah-brush-ink" x="-8%" y="-12%" width="116%" height="124%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.055 0.09" numOctaves="2" seed="7" result="noise" />
                    <feDisplacementMap in="SourceGraphic" in2="noise" scale="1.8" xChannelSelector="R" yChannelSelector="G" />
                  </filter>
                </defs>
              </svg>

              {/* Soft ambient dark ink pool behind title for crisp legibility (no cartoon outlines) */}
              <span
                aria-hidden="true"
                className="pointer-events-none absolute -inset-x-6 top-1 bottom-0 rounded-full blur-3xl opacity-75"
                style={{
                  background:
                    'radial-gradient(ellipse 68% 58% at 50% 54%, rgba(0,0,0,0.78) 0%, rgba(120,10,16,0.28) 54%, transparent 80%)',
                }}
              />

              {/* Line 1: Pure white brush calligraphy with feathered ink shadow (zero hard outline) */}
              <span
                className="ah-ml-title-l1 relative block text-[54px] sm:text-[76px] leading-[0.94] tracking-[0.045em]"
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

              {/* Line 2: Vermilion-red for Act 1, Sky Cyan-Gold for Act 2 */}
              <span
                className="ah-ml-title-l2 relative block text-[66px] sm:text-[94px] leading-[0.92] tracking-[0.055em] -mt-1"
                style={{ filter: 'url(#ah-brush-ink)' }}
              >
                <span
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-0 text-transparent"
                  style={{
                    textShadow:
                      chapter === 2
                        ? '0 3px 8px rgba(0,0,0,0.96), 0 10px 26px rgba(0,0,0,0.92), 0 0 32px rgba(56,189,248,0.52), 0 0 60px rgba(245,197,66,0.34)'
                        : '0 3px 8px rgba(0,0,0,0.96), 0 10px 26px rgba(0,0,0,0.92), 0 0 32px rgba(230,57,70,0.52), 0 0 60px rgba(153,27,27,0.38)',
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

              {/* Subtle hand-swept ink underline streak */}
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

            {/* Compact single-row Chapter selector (Option A: Act 2 locked until Act 1 clear) + optional Hard toggle */}
            <div className="ah-ml-chapter-row flex flex-wrap items-center justify-center gap-2">
              <div
                role="tablist"
                aria-label="챕터 선택"
                className="inline-grid grid-cols-2 gap-1 rounded-xs border border-white/15 bg-[#070b14]/80 backdrop-blur-md p-1 shadow-[0_10px_26px_rgba(0,0,0,0.5)]"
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
                  {karmaHardMode ? '🔥 하드 모드 ON' : '🔥 하드 모드'}
                </button>
              )}
            </div>
              </div>
            </div>

            {lockNotice && (
              <p className="font-body text-[11px] text-[#7dd3fc] text-center keep-all -mt-2">
                {lockNotice}
              </p>
            )}

            {/* Quick resume pill if a mid-run checkpoint exists */}
            {latestCheckpoint && (
              <div className="ah-ml-resume-pill inline-flex items-center gap-2 rounded-full border border-primary/45 bg-[#090b11]/82 backdrop-blur-md pl-3.5 pr-1.5 py-1 shadow-[0_8px_22px_rgba(0,0,0,0.48)]">
                <span className="font-mono text-[11px] text-on-surface-muted whitespace-nowrap tabular-nums">
                  {latestCheckpoint.roomLabel || `${latestCheckpoint.room}방`} · {formatCheckpointDate(latestCheckpoint.updatedAt)}
                </span>
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onResumeCheckpoint(latestCheckpoint)}
                  className="px-3 py-1 rounded-full bg-primary text-on-primary font-mono text-[11px] font-bold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  이어하기 →
                </button>
                {checkpoints.length > 1 && (
                  <button
                    type="button"
                    onClick={() => setTab('ledger')}
                    className="px-2 py-1 font-mono text-[10px] text-on-surface-dim hover:text-on-surface cursor-pointer whitespace-nowrap"
                  >
                    +{checkpoints.length - 1}
                  </button>
                )}
              </div>
            )}

            {/* Act 1 only: single-line GitHub summon bar */}
            {chapter === 1 && (
              <form
                onSubmit={handleSubmit}
                className="ah-ml-summon-form w-full max-w-[660px] flex flex-col gap-2"
              >
                <div className="ah-ml-summon-bar flex flex-col sm:flex-row gap-2 p-1.5 rounded-xs border border-primary/40 bg-[#090b11]/80 backdrop-blur-md shadow-[0_18px_44px_rgba(0,0,0,0.58)]">
                  <input
                    id="gh-repo-input"
                    type="text"
                    aria-label="GitHub 레포지토리 주소"
                    value={url}
                    onChange={(e) => {
                      setUrl(e.target.value)
                      if (emptyHint && e.target.value.trim()) setEmptyHint(false)
                    }}
                    placeholder="https://github.com/your-name/test-repo"
                    className="ah-ml-summon-input flex-1 bg-transparent px-3.5 py-2.5 font-mono text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none"
                  />
                  <button
                    type="submit"
                    disabled={loading}
                    className="ah-ml-summon-btn shrink-0 min-h-[42px] px-5 bg-primary text-on-primary rounded-[6px] font-headline text-sm font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shadow-[0_0_20px_rgba(245,197,66,0.22)]"
                  >
                    {loading ? '조회 중...' : '망령 소환하기 →'}
                  </button>
                </div>
                {emptyHint && (
                  <p className="font-body text-xs text-primary text-center keep-all">
                    GitHub 레포 주소를 입력하거나 아래 스타일 중 하나를 골라주세요.
                  </p>
                )}
              </form>
            )}

            {/* Act 1: 4-style quick launch cards / Act 2: Minimal centered soul.json launch */}
            {chapter === 2 ? (
              <div className="ah-ml-act2-launch w-full max-w-[520px] flex flex-col items-center gap-3 pt-1 text-center">
                <p className="font-body text-[13px] sm:text-sm text-on-surface/82 keep-all drop-shadow-[0_2px_8px_rgba(0,0,0,0.85)]">
                  <code className="font-mono text-[#ff6b6b]">FORMAT /FORCE</code> 후 단 하나 남은{' '}
                  <code className="font-mono text-[#fde047]">soul.json</code> — 404 날개로 하늘을 뚫어라
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onStartAct2(false)}
                    className="ah-ml-act2-btn min-h-[46px] px-7 bg-gradient-to-r from-[#38bdf8] to-[#f5c542] text-[#05080f] rounded-[8px] font-headline text-[15px] font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap shadow-[0_0_28px_rgba(56,189,248,0.36)]"
                  >
                    바로 시작하기 →
                  </button>
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onStartAct2(true)}
                    className="ah-ml-act2-btn min-h-[46px] px-5 rounded-[8px] border border-[#38bdf8]/45 bg-[#08101c]/80 text-[#bae6fd] hover:border-[#38bdf8] hover:text-white font-headline text-sm font-bold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap backdrop-blur-md"
                  >
                    컷신 다시 보기
                  </button>
                </div>
                <p className="font-mono text-[11px] text-on-surface/65 drop-shadow-[0_1px_6px_rgba(0,0,0,0.9)]">
                  F 포메이션(확산↔집중) · E FORCE PUSH · SPACE 대시 · R 404 폭탄
                </p>
              </div>
            ) : (
              <div className="ah-ml-cards w-full max-w-[920px] grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 pt-1">
                {ALL_AXES.map((axis) => {
                  const meta = AXIS_META[axis]
                  const info = CLASS_SHORT_ROLE[axis]
                  return (
                    <button
                      key={axis}
                      type="button"
                      disabled={loading}
                      onClick={() => onStyleStart(axis)}
                      className="ah-ml-card group relative overflow-hidden text-left bg-[#090b11]/78 backdrop-blur-md border rounded-xs px-3.5 py-3 flex flex-col justify-between gap-2 transition-all duration-150 cursor-pointer hover:-translate-y-0.5 hover:bg-[#111623]/90 disabled:opacity-50 shadow-[0_10px_26px_rgba(0,0,0,0.48)]"
                      style={{ borderColor: `${meta.hex}4a` }}
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-[2px]"
                        style={{ backgroundColor: meta.hex }}
                        aria-hidden="true"
                      />
                      <div className="flex flex-col gap-1.5 min-w-0">
                        <div className="ah-ml-card-head flex items-center justify-between gap-2">
                          <span className="ah-ml-card-title font-headline text-[16px] font-bold text-on-surface tracking-tight truncate">
                            {meta.label}
                          </span>
                          <span
                            className="ah-ml-card-role font-mono text-[10px] shrink-0 transition-transform group-hover:translate-x-0.5"
                            style={{ color: meta.hex }}
                          >
                            {info.role} →
                          </span>
                        </div>
                        <p className="ah-ml-card-desc font-body text-[12px] leading-[1.48] text-on-surface/78 keep-all">
                          {info.desc}
                        </p>
                      </div>
                    </button>
                  )
                })}
              </div>
            )}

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

            {errorMsg && (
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
