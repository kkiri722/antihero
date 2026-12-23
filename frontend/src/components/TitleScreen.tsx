import { useState, type FormEvent } from 'react'
import { LEGACY_ECHO_FROM_AXIS, LEGACY_ECHO_META } from '../game/Act2LoadoutTracker'
import { ALL_FLOOR_ROOMS, getFloorNumberForRoom, isFloorEntryRoom } from '../game/enemyRegistry'
import { ALL_AXES, AXIS_META, type SoulAxis } from '../game/types'
import { BuildGuideView, SoulLedgerView, type SavedRepoEntry } from './LobbyTabs'

type LobbyTab = 'gate' | 'guide' | 'ledger'

interface TitleScreenProps {
  initialUrl: string
  loading: boolean
  errorMsg: string | null
  savedRepos: Record<string, SavedRepoEntry>
  muted: boolean
  bgmEnabled: boolean
  onToggleMute: () => void
  onToggleBgm: () => void
  onSummon: (githubUrl: string) => void
  onStyleStart: (axis: SoulAxis) => void
  onSoloStart: () => void
  onWatchIntro: () => void
  startRoom: number
  onChangeStartRoom: (roomNum: number) => void
  showDevTools: boolean
  onUnlockCheat: () => void
  act2Unlocked: boolean
  chapter: 1 | 2
  onChangeChapter: (ch: 1 | 2) => void
  karmaHardMode: boolean
  onToggleKarmaHardMode: () => void
}

const CLASS_CARD_COPY: Record<SoulAxis, { role: string; summary: string }> = {
  frontend: {
    role: '연사 · 체인 딜러',
    summary: '빠른 연사와 번개 연쇄로 화면을 쓸어버리는 폭딜러',
  },
  backend: {
    role: '포탑 · 자동화',
    summary: '자동 워커 포탑과 전기 장벽으로 전장을 장악',
  },
  data: {
    role: '블랙홀 · 군중제어',
    summary: '적을 한곳에 묶어 부식·연쇄 폭발시키는 제어형',
  },
  system: {
    role: '방벽 · 탄막 반사',
    summary: '적 탄막을 지우고 2.2배 반사하며 정면 돌파',
  },
}

const CHEAT_CODE = 'trapantihero'

export function TitleScreen({
  initialUrl,
  loading,
  errorMsg,
  savedRepos,
  muted,
  bgmEnabled,
  onToggleMute,
  onToggleBgm,
  onSummon,
  onStyleStart,
  onSoloStart,
  onWatchIntro,
  startRoom,
  onChangeStartRoom,
  showDevTools,
  onUnlockCheat,
  act2Unlocked,
  chapter,
  onChangeChapter,
  karmaHardMode,
  onToggleKarmaHardMode,
}: TitleScreenProps) {
  const [tab, setTab] = useState<LobbyTab>('gate')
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

  const savedCount = Object.keys(savedRepos).length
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
    { id: 'gate', label: '404 나루터' },
    { id: 'guide', label: '빌드 가이드' },
    { id: 'ledger', label: savedCount > 0 ? `내 명부 ${savedCount}` : '내 명부' },
  ]

  return (
    <div className="relative min-h-screen w-full overflow-x-hidden bg-[#060609] text-on-surface flex flex-col">
      {/* Trailer-style underworld key art backdrop */}
      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <img
          src="/game/arenas/title-bg.webp"
          alt=""
          className="w-full h-full object-cover object-top opacity-[0.84] select-none"
        />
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

      <header className="relative z-10 w-full px-5 sm:px-8 pt-3.5 pb-2 flex items-center justify-between gap-4">
        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => {
              setTab('gate')
              if (!showDevTools) setCheatOpen((v) => !v)
            }}
            className="shrink-0 cursor-pointer focus:outline-none"
            aria-label="404 나루터 홈"
          >
            <img
              src="/logo.png"
              alt="ANTI-HERO"
              className="h-9 sm:h-10 w-auto object-contain select-none"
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
                className="w-32 bg-white text-neutral-900 border border-neutral-300 rounded-xs px-2 py-1 font-mono text-xs shadow-md focus:outline-none"
              />
            </form>
          )}
        </div>

        <nav
          aria-label="메인 메뉴"
          className="bg-[#080a10]/72 backdrop-blur-md border border-white/12 rounded-xs p-1 inline-flex items-center gap-1 shadow-[0_8px_24px_rgba(0,0,0,0.45)]"
        >
          {navItems.map((item) => {
            const active = tab === item.id
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setTab(item.id)}
                className={`px-3 sm:px-4 py-1.5 rounded-[7px] font-body text-[13px] transition-colors cursor-pointer whitespace-nowrap tabular-nums ${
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

        <div className="flex items-center justify-end gap-2 shrink-0">
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            className={`px-3 py-1.5 rounded-xs border bg-[#080a10]/72 backdrop-blur-md font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
              muted
                ? 'border-danger/60 text-danger hover:border-danger'
                : 'border-white/12 text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {muted ? '음소거' : '소리 켜짐'}
          </button>
          <button
            type="button"
            onClick={onToggleBgm}
            aria-pressed={bgmEnabled}
            title={muted && bgmEnabled ? '전체 음소거 해제 시 BGM이 재생됩니다' : undefined}
            className={`px-3 py-1.5 rounded-xs border bg-[#080a10]/72 backdrop-blur-md font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
              !bgmEnabled
                ? 'border-danger/60 text-danger hover:border-danger'
                : muted
                  ? 'border-white/12 text-on-surface-dim hover:border-primary hover:text-primary'
                  : 'border-white/12 text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {bgmEnabled ? 'BGM 켜짐' : 'BGM 꺼짐'}
          </button>
          <button
            type="button"
            onClick={onWatchIntro}
            className="px-3 py-1.5 rounded-xs border border-white/12 bg-[#080a10]/72 backdrop-blur-md font-body text-xs text-on-surface-muted hover:border-primary hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
          >
            오프닝 영상
          </button>
        </div>
      </header>

      <main className="relative z-10 flex-1 w-full px-5 pb-6 flex flex-col items-center justify-center">
        {tab === 'gate' && (
          <div className="w-full max-w-[1060px] flex flex-col items-center gap-3.5 py-1">
            <div className="relative flex items-center justify-center">
              <div
                className="pointer-events-none absolute w-[220px] h-[220px] rounded-full blur-3xl opacity-45"
                style={{ background: 'radial-gradient(circle, rgba(56,189,248,0.18) 0%, rgba(245,197,66,0.20) 45%, transparent 72%)' }}
                aria-hidden="true"
              />
              <div
                className="pointer-events-none absolute -bottom-1 w-[128px] h-[18px] rounded-full blur-md opacity-70"
                style={{ background: 'radial-gradient(ellipse, rgba(0,0,0,0.9) 0%, transparent 72%)' }}
                aria-hidden="true"
              />
              <img
                src={errorMsg || emptyHint ? '/mascot/angry.webp' : '/mascot/basic.webp'}
                alt="사공사자"
                className="relative z-10 w-[136px] h-[136px] sm:w-[164px] sm:h-[164px] object-contain select-none drop-shadow-[0_14px_28px_rgba(0,0,0,0.82)]"
              />
            </div>

            <div className="flex flex-col items-center gap-1.5 text-center">
              <span className="px-3 py-0.5 rounded-full border border-primary/45 bg-[#080a10]/75 backdrop-blur-md font-mono text-[10px] font-bold tracking-wider text-primary shadow-[0_4px_18px_rgba(0,0,0,0.55)]">
                저승 탄막 액션 로그라이크
              </span>
              <h1 className="font-headline text-[26px] sm:text-[36px] sm:leading-[44px] font-bold tracking-tight keep-all drop-shadow-[0_6px_24px_rgba(0,0,0,0.92)]">
                이승에 멈춘 인연, 저승을 깨고 꺼내라
              </h1>
              <p className="font-body text-xs sm:text-sm text-on-surface/92 keep-all max-w-[580px] drop-shadow-[0_3px_14px_rgba(0,0,0,0.9)]">
                사공사자가 되어 저승을 격파하는 액션슈터
              </p>
              {(act2Unlocked || showDevTools) && (
                <div className="mt-1 flex items-center justify-center gap-2 flex-wrap">
                  {act2Unlocked && (
                    <span className="px-2.5 py-1 rounded-full border border-[#38bdf8]/60 bg-[#38bdf8]/15 backdrop-blur-md font-mono text-[10px] font-bold text-[#7dd3fc]">
                      ⚡ 제2막 [7~8층 심연의 추락] 플레이 가능
                    </span>
                  )}
                  <button
                    type="button"
                    aria-pressed={karmaHardMode}
                    onClick={onToggleKarmaHardMode}
                    title="적 HP +30% · 피해 +25%"
                    className={`px-3 py-1 rounded-full border font-mono text-[10px] font-bold transition-colors cursor-pointer backdrop-blur-md ${
                      karmaHardMode
                        ? 'bg-[#e63946]/25 border-primary text-primary shadow-[0_0_16px_rgba(245,197,66,0.28)]'
                        : 'bg-[#090b11]/72 border-white/15 text-on-surface-muted hover:border-danger/60 hover:text-on-surface'
                    }`}
                  >
                    {karmaHardMode
                      ? '🔥 업보 각성 ON (적 HP+30% · 피해+25%)'
                      : '🔥 업보 각성 (하드 모드)'}
                  </button>
                </div>
              )}
            </div>

            {(act2Unlocked || showDevTools) && (
              <div
                role="tablist"
                aria-label="챕터 선택"
                className="w-full max-w-[520px] grid grid-cols-2 gap-1.5 rounded-xs border border-[#38bdf8]/35 bg-[#070b14]/82 backdrop-blur-md p-1 shadow-[0_12px_30px_rgba(0,0,0,0.52)]"
              >
                <button
                  type="button"
                  role="tab"
                  aria-selected={chapter === 1}
                  onClick={() => onChangeChapter(1)}
                  className={`min-h-[36px] rounded-[6px] font-mono text-[11px] font-bold transition-colors cursor-pointer keep-all ${
                    chapter === 1
                      ? 'bg-[#e63946] text-white'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  제1막 · 1~6층 심판의 회랑
                </button>
                <button
                  type="button"
                  role="tab"
                  aria-selected={chapter === 2}
                  onClick={() => onChangeChapter(2)}
                  className={`min-h-[36px] rounded-[6px] font-mono text-[11px] font-bold transition-colors cursor-pointer keep-all ${
                    chapter === 2
                      ? 'bg-[#38bdf8] text-[#05080f]'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  ⚡ 제2막 · 7~8층 심연의 추락
                </button>
              </div>
            )}

            {/* Primary Hero Hook: GitHub Repo Summon */}
            <form
              onSubmit={handleSubmit}
              className="w-full max-w-[700px] flex flex-col gap-3 p-4 sm:p-5 rounded-xs border border-primary/45 bg-[#090b11]/82 backdrop-blur-md shadow-[0_18px_48px_rgba(0,0,0,0.62)]"
            >
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <label
                  htmlFor="gh-repo-input"
                  className="font-headline text-sm sm:text-[15px] font-bold text-on-surface flex items-center gap-2 keep-all"
                >
                  <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs bg-primary text-on-primary">
                    MAIN
                  </span>
                  내 GitHub 코드로 망령 파트너 소환
                </label>
                <span className="font-mono text-[10px] text-on-surface-dim keep-all">
                  Public 레포 URL 또는 owner/repo
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2.5">
                <input
                  id="gh-repo-input"
                  type="text"
                  value={url}
                  onChange={(e) => {
                    setUrl(e.target.value)
                    if (emptyHint && e.target.value.trim()) setEmptyHint(false)
                  }}
                  placeholder="https://github.com/your-name/test-repo"
                  className="flex-1 bg-input-surface/92 border border-input-border rounded-xs px-4 py-2.5 font-mono text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none transition-colors"
                />
                <button
                  type="submit"
                  disabled={loading}
                  className="shrink-0 min-h-[44px] px-6 bg-primary text-on-primary rounded-xs font-headline text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed keep-all shadow-[0_0_24px_rgba(245,197,66,0.22)]"
                >
                  {loading ? '명부 조회 중...' : '망령 소환하기 →'}
                </button>
              </div>
              {emptyHint && (
                <p className="font-body text-xs text-primary keep-all leading-relaxed">
                  자신의 GitHub 레포지토리 주소를 넣어주세요! 없다면 밑에 스킬 중에 하나를 골라주세요!
                </p>
              )}
            </form>

            {/* Secondary Quick Start: 4 Combat Styles / Act 2 Legacy Echoes */}
            <div className="w-full flex items-center gap-3 pt-1">
              <div className="flex-1 h-px bg-white/12" />
              <span className="font-mono text-[11px] text-on-surface-muted keep-all">
                {chapter === 2 ? '제2막 레거시 잔향 선택 (7층 바로 강하)' : '또는 GitHub 없이 전투 스타일로 바로 출발'}
              </span>
              <div className="flex-1 h-px bg-white/12" />
            </div>

            <div className="w-full grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
              {ALL_AXES.map((axis) => {
                const meta = AXIS_META[axis]
                const copy = CLASS_CARD_COPY[axis]
                return (
                  <button
                    key={axis}
                    type="button"
                    disabled={loading}
                    onClick={() => onStyleStart(axis)}
                    className="group relative overflow-hidden text-left bg-[#090b11]/78 backdrop-blur-md border rounded-xs p-3.5 flex flex-col justify-between gap-2 transition-all duration-200 cursor-pointer hover:-translate-y-1 hover:bg-[#101420]/88 disabled:opacity-50 shadow-[0_14px_34px_rgba(0,0,0,0.55)]"
                    style={{ borderColor: `${meta.hex}55` }}
                  >
                    <span
                      className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                      style={{ backgroundColor: meta.hex }}
                      aria-hidden="true"
                    />
                    <span
                      className="pointer-events-none absolute -top-10 -right-10 w-28 h-28 rounded-full blur-2xl opacity-15 group-hover:opacity-35 transition-opacity"
                      style={{ backgroundColor: meta.hex }}
                      aria-hidden="true"
                    />
                    <div className="relative z-10 flex flex-col gap-2">
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className="font-mono text-[10px] font-bold px-2 py-0.5 rounded-xs border"
                          style={{ color: meta.hex, borderColor: `${meta.hex}77`, backgroundColor: `${meta.hex}18` }}
                        >
                          {meta.short}
                        </span>
                        <span className="font-mono text-[10px] text-on-surface-muted">{copy.role}</span>
                      </div>
                      <span className="font-headline text-lg font-bold text-on-surface tracking-tight">
                        {meta.label}
                      </span>
                      <p className="font-body text-[12px] leading-relaxed text-on-surface/80 keep-all">
                        {copy.summary}
                      </p>
                    </div>
                    <div className="relative z-10 flex flex-col gap-2 pt-2 border-t border-white/10">
                      <div className="flex flex-col gap-1 text-[11px] text-on-surface-muted keep-all">
                        {chapter === 2 ? (
                          <>
                            <span className="truncate">
                              <strong className="text-[#38bdf8] font-semibold">잔향</strong> · {LEGACY_ECHO_META[LEGACY_ECHO_FROM_AXIS[axis]].name}
                            </span>
                            <span className="text-[10px] leading-snug text-on-surface/75">
                              {LEGACY_ECHO_META[LEGACY_ECHO_FROM_AXIS[axis]].summary}
                            </span>
                          </>
                        ) : (
                          <>
                            <span className="truncate">
                              <strong className="text-on-surface font-semibold">주력</strong> · {meta.mainSkill}
                            </span>
                            <span className="truncate">
                              <strong className="text-on-surface font-semibold">궁극</strong> · {meta.ultName}
                            </span>
                          </>
                        )}
                      </div>
                      <span
                        className="mt-0.5 inline-flex items-center justify-between font-mono text-[11px] font-bold"
                        style={{ color: meta.hex }}
                      >
                        <span>{chapter === 2 ? '7층 강하하기' : '출정하기'}</span>
                        <span className="transition-transform group-hover:translate-x-1">→</span>
                      </span>
                    </div>
                  </button>
                )
              })}
            </div>

            {showDevTools && (
              <div className="w-full max-w-[600px] bg-[#090b11]/78 backdrop-blur-md border border-white/12 rounded-xs px-3.5 py-2.5 flex flex-col gap-2 shadow-[0_12px_28px_rgba(0,0,0,0.48)]">
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-mono text-[10px] font-bold text-primary tracking-wider">
                    [DEV] 테스트 시작 위치
                  </span>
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

            <button
              type="button"
              disabled={loading}
              onClick={onSoloStart}
              className="self-center pt-1 font-body text-[13px] text-on-surface-muted underline underline-offset-4 hover:text-on-surface transition-colors cursor-pointer disabled:opacity-50 keep-all"
            >
              동료 없이 사공사자 혼자 도전하기 →
            </button>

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
            loading={loading}
            onQuickSummon={handleQuickSummon}
            onGoToGate={() => setTab('gate')}
          />
        )}
      </main>
    </div>
  )
}
