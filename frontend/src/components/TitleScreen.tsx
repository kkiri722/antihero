import { useState, type FormEvent } from 'react'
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
  onSoloStart: () => void
  onWatchIntro: () => void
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
  onSoloStart,
  onWatchIntro,
}: TitleScreenProps) {
  const [tab, setTab] = useState<LobbyTab>('gate')
  const [url, setUrl] = useState(initialUrl)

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
          <div className="w-full max-w-[560px] flex flex-col items-center gap-6 py-4">
            <img
              src={errorMsg ? '/mascot/angry.webp' : '/mascot/basic.webp'}
              alt="사공사자"
              className="w-[240px] h-[240px] sm:w-[280px] sm:h-[280px] object-contain select-none"
            />

            <div className="flex flex-col items-center gap-2 text-center">
              <h1 className="font-headline text-[30px] sm:text-[40px] sm:leading-[50px] font-bold tracking-tight keep-all">
                버린 레포, 지옥에서 꺼내줄게
              </h1>
              <p className="font-body text-sm sm:text-[15px] text-on-surface-muted keep-all">
                GitHub 주소 넣고 네 망령이랑 1층 돌파해
              </p>
            </div>

            <form onSubmit={handleSubmit} className="w-full flex flex-col gap-3.5 pt-1">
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

              <button
                type="button"
                disabled={loading}
                onClick={onSoloStart}
                className="self-center pt-1 font-body text-[13px] text-on-surface-muted underline underline-offset-4 hover:text-on-surface transition-colors cursor-pointer disabled:opacity-50 keep-all"
              >
                레포 없으면 사공사자 혼자 1층 먼저 가보기 →
              </button>
            </form>

            {errorMsg && (
              <div
                role="alert"
                className="w-full bg-card border border-danger/70 rounded-xs px-4 py-3 font-body text-sm text-on-surface keep-all"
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
