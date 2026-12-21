import { useState, type FormEvent } from 'react'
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
}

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
}: TitleScreenProps) {
  const [tab, setTab] = useState<LobbyTab>('gate')
  const [startMode, setStartMode] = useState<'style' | 'repo'>('style')
  const [url, setUrl] = useState(initialUrl)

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
      onSoloStart()
      return
    }
    onSummon(trimmedUrl)
  }

  const handleQuickSummon = (repoKey: string) => {
    const fullUrl = `https://github.com/${repoKey}`
    setUrl(fullUrl)
    setStartMode('repo')
    setTab('gate')
    onSummon(fullUrl)
  }

  const navItems: { id: LobbyTab; label: string }[] = [
    { id: 'gate', label: '404 나루터' },
    { id: 'guide', label: '빌드 가이드' },
    { id: 'ledger', label: savedCount > 0 ? `내 명부 ${savedCount}` : '내 명부' },
  ]

  return (
    <div className="min-h-screen w-full bg-surface text-on-surface flex flex-col">
      <header className="w-full px-5 sm:px-8 pt-5 pb-3 flex items-center justify-between gap-4">
        <button
          type="button"
          onClick={() => setTab('gate')}
          className="shrink-0 cursor-pointer focus:outline-none"
          aria-label="404 나루터 홈"
        >
          <img
            src="/logo.png"
            alt="ANTI-HERO"
            className="h-10 sm:h-11 w-auto object-contain select-none"
          />
        </button>

        <nav
          aria-label="메인 메뉴"
          className="bg-card border border-hairline rounded-xs p-1 inline-flex items-center gap-1"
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
            className={`px-3 py-1.5 rounded-xs border bg-card font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
              muted
                ? 'border-danger/60 text-danger hover:border-danger'
                : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {muted ? '음소거' : '소리 켜짐'}
          </button>
          <button
            type="button"
            onClick={onToggleBgm}
            aria-pressed={bgmEnabled}
            title={muted && bgmEnabled ? '전체 음소거 해제 시 BGM이 재생됩니다' : undefined}
            className={`px-3 py-1.5 rounded-xs border bg-card font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
              !bgmEnabled
                ? 'border-danger/60 text-danger hover:border-danger'
                : muted
                  ? 'border-hairline text-on-surface-dim hover:border-primary hover:text-primary'
                  : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {bgmEnabled ? 'BGM 켜짐' : 'BGM 꺼짐'}
          </button>
          <button
            type="button"
            onClick={onWatchIntro}
            className="px-3 py-1.5 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:border-primary hover:text-primary transition-colors cursor-pointer whitespace-nowrap"
          >
            오프닝 영상
          </button>
        </div>
      </header>

      <main className="flex-1 w-full px-5 pb-12 flex flex-col items-center justify-center">
        {tab === 'gate' && (
          <div className="w-full max-w-[660px] flex flex-col items-center gap-6 py-4">
            <img
              src={errorMsg ? '/mascot/angry.webp' : '/mascot/basic.webp'}
              alt="사공사자"
              className="w-[210px] h-[210px] sm:w-[240px] sm:h-[240px] object-contain select-none"
            />

            <div className="flex flex-col items-center gap-2 text-center">
              <h1 className="font-headline text-[30px] sm:text-[40px] sm:leading-[50px] font-bold tracking-tight keep-all">
                버린 레포, 지옥에서 꺼내줄게
              </h1>
              <p className="font-body text-sm sm:text-[15px] text-on-surface-muted keep-all">
                GitHub 레포를 소환하거나, 4직군 망령 중 하나를 골라 지옥을 돌파해
              </p>
            </div>

            <div
              role="tablist"
              aria-label="출발 모드 선택"
              className="w-full max-w-[520px] grid grid-cols-2 gap-1.5 rounded-xs border border-hairline bg-card p-1"
            >
              <button
                type="button"
                role="tab"
                aria-selected={startMode === 'style'}
                onClick={() => setStartMode('style')}
                className={`min-h-[40px] rounded-[6px] font-headline text-xs sm:text-sm font-bold transition-colors cursor-pointer keep-all ${
                  startMode === 'style'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                4직군 바로 선택 (기본)
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={startMode === 'repo'}
                onClick={() => setStartMode('repo')}
                className={`min-h-[40px] rounded-[6px] font-headline text-xs sm:text-sm font-bold transition-colors cursor-pointer keep-all ${
                  startMode === 'repo'
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                내 레포 소환 (커스텀)
              </button>
            </div>

            {startMode === 'repo' ? (
              <form onSubmit={handleSubmit} className="w-full max-w-[560px] flex flex-col gap-3.5 pt-1">
                <div className="flex flex-col gap-1.5">
                  <label
                    htmlFor="gh-repo-input"
                    className="font-body text-xs font-medium text-on-surface-muted"
                  >
                    GitHub 레포 주소
                  </label>
                  <input
                    id="gh-repo-input"
                    type="text"
                    value={url}
                    onChange={(e) => setUrl(e.target.value)}
                    placeholder="https://github.com/kkiri722/antihero"
                    className="w-full bg-input-surface border border-input-border rounded-xs px-4 py-3 font-mono text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none transition-colors"
                  />
                </div>

                <button
                  type="submit"
                  disabled={loading}
                  className="w-full min-h-[48px] bg-primary text-on-primary rounded-xs font-headline text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed keep-all"
                >
                  {loading
                    ? '저승 명부 조회 중...'
                    : trimmedUrl
                      ? '망령 소환하기'
                      : '사공사자 혼자 출발'}
                </button>
              </form>
            ) : (
              <div className="w-full grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
                {ALL_AXES.map((axis) => {
                  const meta = AXIS_META[axis]
                  return (
                    <button
                      key={axis}
                      type="button"
                      disabled={loading}
                      onClick={() => onStyleStart(axis)}
                      className="relative overflow-hidden text-left bg-card border border-hairline rounded-xs p-4 flex flex-col gap-2 transition-colors cursor-pointer hover:bg-input-surface disabled:opacity-50"
                      style={{ borderColor: `${meta.hex}55` }}
                    >
                      <span
                        className="pointer-events-none absolute inset-x-0 top-0 h-[3px]"
                        style={{ backgroundColor: meta.hex }}
                        aria-hidden="true"
                      />
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2">
                          <span
                            className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border"
                            style={{ color: meta.hex, borderColor: `${meta.hex}66`, backgroundColor: `${meta.hex}14` }}
                          >
                            {meta.short}
                          </span>
                          <span className="font-headline text-base font-bold text-on-surface">
                            {meta.label}
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-on-surface-dim">{meta.roleTag}</span>
                      </div>
                      <div className="flex flex-col gap-0.5 font-body text-xs text-on-surface-muted keep-all">
                        <span>
                          <strong className="text-on-surface">주력:</strong> {meta.mainSkill}
                        </span>
                        <span>
                          <strong className="text-on-surface">궁극:</strong> {meta.ultName}
                        </span>
                      </div>
                      <span className="mt-1 font-mono text-[11px] font-bold" style={{ color: meta.hex }}>
                        바로 출정 →
                      </span>
                    </button>
                  )
                })}
              </div>
            )}

            <div className="w-full max-w-[600px] bg-card/85 border border-hairline rounded-xs px-3.5 py-2.5 flex flex-col gap-2">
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

            <button
              type="button"
              disabled={loading}
              onClick={onSoloStart}
              className="self-center pt-1 font-body text-[13px] text-on-surface-muted underline underline-offset-4 hover:text-on-surface transition-colors cursor-pointer disabled:opacity-50 keep-all"
            >
              레포 없이 사공사자 혼자 가보기 →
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
