import { useCallback, useEffect, useState, type FormEvent, type ReactNode } from 'react'
import { AuthModal } from './components/AuthModal'
import { ModuleTabs } from './components/ModuleTabs'
import { PatchPrompt } from './components/PatchPrompt'
import { ScanStage } from './components/ScanStage'
import { SelfScanTalismanOverlay } from './components/SelfScanTalismanOverlay'
import { ShowcaseBoard } from './components/ShowcaseBoard'
import { ShowcasePublishModal } from './components/ShowcasePublishModal'
import { downloadVerdictPng, VerdictCard } from './components/VerdictCard'
import { ArmoryView } from './components/hub/ArmoryView'
import { TalismanBuilder } from './components/hub/TalismanBuilder'
import type { AuthUser, ScanResponse, ShowcaseItem, TargetPlatform } from './types/scan'

type ViewState = 'landing' | 'scanning' | 'report' | 'talisman' | 'armory' | 'showcase'
type InputMode = 'quick' | 'repo' | 'deep'

interface ScanPayload {
  url: string
  is_demo: boolean
  github_url?: string
  force?: boolean
  prev_scan_id?: string
  target_platform?: TargetPlatform
}

const PLATFORM_OPTIONS: ReadonlyArray<{ value: TargetPlatform; label: string }> = [
  { value: 'desktop', label: 'PC' },
  { value: 'mobile', label: '모바일' },
]

async function consumeScanSse(
  resp: Response,
  onStage: (step: string, pct: number) => void
): Promise<ScanResponse | null> {
  if (!resp.body) return null
  const reader = resp.body.getReader()
  const decoder = new TextDecoder()
  let buffer = ''
  let finalResult: ScanResponse | null = null

  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    buffer += decoder.decode(value, { stream: true })
    let idx = buffer.indexOf('\n\n')
    while (idx !== -1) {
      const rawBlock = buffer.slice(0, idx)
      buffer = buffer.slice(idx + 2)
      let eventName = 'message'
      const dataLines: string[] = []
      for (const line of rawBlock.split('\n')) {
        if (line.startsWith('event:')) eventName = line.slice(6).trim()
        else if (line.startsWith('data:')) dataLines.push(line.slice(5).trim())
      }
      const dataStr = dataLines.join('\n')
      if (dataStr) {
        try {
          const parsed = JSON.parse(dataStr)
          if (eventName === 'stage' && typeof parsed.step === 'string') {
            onStage(parsed.step, Number(parsed.pct ?? 0))
          } else if (eventName === 'result') {
            finalResult = parsed as ScanResponse
          }
        } catch {
          // Ignore malformed partial SSE frame
        }
      }
      idx = buffer.indexOf('\n\n')
    }
  }
  return finalResult
}

const ownerTokenKey = (scanId: string) => `ah_owner_${scanId}`

const SELF_DOMAINS = ['anti-hero.kr', 'antihero.kr'] as const

const BIGTECH_DOMAINS = [
  'naver.com',
  'google.com',
  'youtube.com',
  'kakao.com',
  'daum.net',
  'coupang.com',
  'instagram.com',
  'facebook.com',
  'apple.com',
  'amazon.com',
  'github.com',
  'x.com',
  'twitter.com',
  'netflix.com',
  'microsoft.com',
  'linkedin.com',
  'tiktok.com',
] as const

function normalizeHost(host: string): string {
  return host.trim().toLowerCase().replace(/\.$/, '').replace(/^www\./, '')
}

function isSelfScanUrl(raw: string): boolean {
  const s = raw.trim()
  if (!s) return false
  try {
    const parsed = new URL(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s) ? s : `https://${s}`)
    const host = normalizeHost(parsed.hostname)
    if (!host) return false
    const currentHost = normalizeHost(window.location.hostname || '')
    if (currentHost && host === currentHost) return true
    return SELF_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return false
  }
}

function isBigtechUrl(raw: string): boolean {
  const s = raw.trim()
  if (!s) return false
  try {
    const parsed = new URL(/^[a-zA-Z][a-zA-Z0-9+.-]*:\/\//.test(s) ? s : `https://${s}`)
    const host = normalizeHost(parsed.hostname)
    if (!host) return false
    if (host === 'github.com' && /^\/[^/]+\/[^/]+/.test(parsed.pathname)) {
      return false
    }
    return BIGTECH_DOMAINS.some((d) => host === d || host.endsWith(`.${d}`))
  } catch {
    return false
  }
}

export function App() {
  const [view, setView] = useState<ViewState>('landing')
  const [urlInput, setUrlInput] = useState('')
  const [githubInput, setGithubInput] = useState('')
  const [activeTarget, setActiveTarget] = useState('')
  const [activeScanMode, setActiveScanMode] = useState<InputMode>('quick')
  const [liveStep, setLiveStep] = useState<string | null>(null)
  const [livePct, setLivePct] = useState<number | null>(null)
  const [bannerMsg, setBannerMsg] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResponse | null>(null)
  const [selfScanCount, setSelfScanCount] = useState(0)
  const [talismanOpen, setTalismanOpen] = useState(false)
  const [strikeSec, setStrikeSec] = useState(0)
  const [bigtechRage, setBigtechRage] = useState(false)
  const [bigtechPulse, setBigtechPulse] = useState(0)
  const [targetPlatform, setTargetPlatform] = useState<TargetPlatform>('desktop')
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null)
  const [authModalOpen, setAuthModalOpen] = useState(false)
  const [authModalReason, setAuthModalReason] = useState<string | null>(null)
  const [pendingAction, setPendingAction] = useState<'publish' | null>(null)
  const [publishModalOpen, setPublishModalOpen] = useState(false)
  const [publishedItem, setPublishedItem] = useState<ShowcaseItem | null>(null)
  const [armoryDefectFilter, setArmoryDefectFilter] = useState<string | null>(null)

  useEffect(() => {
    for (const src of [
      '/mascot/sleep.webp',
      '/mascot/angry2.webp',
      '/mascot/sosoangry.webp',
      '/mascot/talisman-404.webp',
    ]) {
      const img = new Image()
      img.src = src
    }
  }, [])

  useEffect(() => {
    if (strikeSec <= 0) return
    const id = window.setTimeout(() => {
      if (strikeSec <= 1) {
        setStrikeSec(0)
        setSelfScanCount(0)
        setBannerMsg(null)
      } else {
        setStrikeSec((prev) => prev - 1)
      }
    }, 1000)
    return () => window.clearTimeout(id)
  }, [strikeSec])

  const loadPermalink = useCallback((scanId: string) => {
    setActiveTarget(`/r/${scanId}`)
    setLiveStep('공유된 검문 리포트 불러오는 중...')
    setLivePct(65)
    setPublishedItem(null)
    setView('scanning')

    let ownerHeaders: Record<string, string> | undefined
    try {
      const stored = window.sessionStorage.getItem(ownerTokenKey(scanId))
      if (stored) ownerHeaders = { 'X-Owner-Token': stored }
    } catch {
      // Ignore sessionStorage restrictions
    }

    fetch(`/api/reports/${scanId}`, ownerHeaders ? { headers: ownerHeaders } : undefined)
      .then((res) => {
        if (!res.ok) throw new Error('not_found')
        return res.json() as Promise<ScanResponse>
      })
      .then((data) => {
        if (data.status === 'completed' && data.verdict && data.modules && data.hero_turn) {
          setResult(data)
          setView('report')
          return
        }
        throw new Error('invalid')
      })
      .catch(() => {
        setBannerMsg('저장된 리포트를 찾을 수 없어. URL이나 GitHub 주소로 새로 검문해봐.')
        window.history.replaceState(null, '', '/')
        setView('landing')
      })
  }, [])

  useEffect(() => {
    fetch('/api/auth/me', { credentials: 'include' })
      .then((res) => (res.ok ? res.json() : { user: null }))
      .then((data) => {
        if (data?.user) setCurrentUser(data.user as AuthUser)
      })
      .catch(() => {
        // Ignore transient auth check error
      })

    const syncFromLocation = () => {
      const p = window.location.pathname
      if (p === '/talisman') {
        setBannerMsg(null)
        setBigtechRage(false)
        setView('talisman')
        return
      }
      if (p === '/armory') {
        setBannerMsg(null)
        setBigtechRage(false)
        const defect = new URLSearchParams(window.location.search).get('defect')
        setArmoryDefectFilter(defect ? defect.trim() : null)
        setView('armory')
        return
      }
      if (p === '/showcase') {
        setBannerMsg(null)
        setPublishedItem(null)
        setView('showcase')
        return
      }
      const match = p.match(/^\/r\/([A-Za-z0-9_-]+)$/)
      if (match) {
        loadPermalink(match[1])
        return
      }
      setResult(null)
      setBannerMsg(null)
      setPublishedItem(null)
      setUrlInput('')
      setGithubInput('')
      setView('landing')
    }

    syncFromLocation()
    window.addEventListener('popstate', syncFromLocation)
    return () => window.removeEventListener('popstate', syncFromLocation)
  }, [loadPermalink])

  const runScan = async (payload: ScanPayload, displayTarget: string, scanMode: InputMode) => {
    setBannerMsg(null)
    setLiveStep(null)
    setLivePct(null)
    setActiveTarget(displayTarget)
    setActiveScanMode(scanMode)
    setView('scanning')

    try {
      let data: ScanResponse | null = null
      const streamResp = await fetch('/api/scan/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const ctype = streamResp.headers.get('content-type') || ''
      if (streamResp.ok && ctype.includes('text/event-stream')) {
        data = await consumeScanSse(streamResp, (step, pct) => {
          setLiveStep(step)
          setLivePct(pct)
        })
      }
      if (!data) {
        const resp = await fetch('/api/scan', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(payload),
        })
        data = (await resp.json()) as ScanResponse
      }

      if (data.status === 'completed' && data.verdict && data.modules && data.hero_turn) {
        if (data.scan_id && data.owner_token) {
          try {
            window.sessionStorage.setItem(ownerTokenKey(data.scan_id), data.owner_token)
          } catch {
            // Ignore sessionStorage restrictions
          }
        }
        setPublishedItem(null)
        setResult(data)
        setView('report')
        if (data.scan_id && window.location.pathname !== `/r/${data.scan_id}`) {
          window.history.pushState(null, '', `/r/${data.scan_id}`)
        }
        return
      }

      if (data.status === 'blocked_easter_egg' && data.easter_egg_type === 'self_scan') {
        setBannerMsg(null)
        setBigtechRage(false)
        setSelfScanCount((c) => c + 1)
        setTalismanOpen(true)
        setView('landing')
        return
      }

      if (data.status === 'blocked_easter_egg' && data.easter_egg_type === 'bigtech') {
        setBannerMsg(null)
        setBigtechRage(true)
        setBigtechPulse((p) => p + 1)
        setView('landing')
        return
      }

      setBigtechRage(false)
      setBannerMsg(data.easter_egg_message || '검문을 끝내지 못했어. 잠시 후 다시 시도해봐.')
      setView('landing')
    } catch {
      setBannerMsg('백엔드 서버에 연결할 수 없어. API 서버가 켜져 있는지 확인해.')
      setView('landing')
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    if (strikeSec > 0) return

    const trimmed = urlInput.trim()
    const ghTrimmed = githubInput.trim()

    if (!trimmed && !ghTrimmed) {
      setBigtechRage(false)
      setBannerMsg('배포 URL이나 GitHub 레포 주소 중 하나는 넣어야 검문을 시작하지.')
      return
    }

    if (trimmed && isSelfScanUrl(trimmed)) {
      setBannerMsg(null)
      setBigtechRage(false)
      setSelfScanCount((c) => c + 1)
      setTalismanOpen(true)
      return
    }

    if (trimmed && isBigtechUrl(trimmed)) {
      setBannerMsg(null)
      setBigtechRage(true)
      setBigtechPulse((p) => p + 1)
      return
    }

    const isGithubInUrl = /^https?:\/\/(?:www\.)?github\.com\/|^github\.com\//i.test(trimmed)
    const mode: InputMode =
      trimmed && ghTrimmed && !isGithubInUrl
        ? 'deep'
        : ghTrimmed || isGithubInUrl
        ? 'repo'
        : 'quick'

    void runScan(
      {
        url: trimmed,
        is_demo: false,
        github_url: ghTrimmed || undefined,
        target_platform: targetPlatform,
      },
      trimmed || ghTrimmed,
      mode
    )
  }

  const handleDemo = () => {
    void runScan({ url: '', is_demo: true }, 'https://demo-target.anti-hero.kr', 'quick')
  }

  const handleReset = () => {
    setResult(null)
    setBannerMsg(null)
    setPublishedItem(null)
    setStrikeSec(0)
    setSelfScanCount(0)
    setBigtechRage(false)
    setUrlInput('')
    setGithubInput('')
    if (window.location.pathname !== '/') {
      window.history.pushState(null, '', '/')
    }
    setView('landing')
  }

  const goToTalisman = () => {
    setBannerMsg(null)
    setBigtechRage(false)
    if (window.location.pathname !== '/talisman') {
      window.history.pushState(null, '', '/talisman')
    }
    setView('talisman')
  }

  const goToArmory = (defectCode?: string) => {
    setBannerMsg(null)
    setBigtechRage(false)
    const cleanDefect = defectCode?.trim() || null
    setArmoryDefectFilter(cleanDefect)
    const nextUrl = cleanDefect
      ? `/armory?defect=${encodeURIComponent(cleanDefect)}`
      : '/armory'
    if (window.location.pathname + window.location.search !== nextUrl) {
      window.history.pushState(null, '', nextUrl)
    }
    setView('armory')
  }

  const handleChangeArmoryDefectFilter = (defectCode: string | null) => {
    const cleanDefect = defectCode?.trim() || null
    setArmoryDefectFilter(cleanDefect)
    const nextUrl = cleanDefect
      ? `/armory?defect=${encodeURIComponent(cleanDefect)}`
      : '/armory'
    if (window.location.pathname === '/armory') {
      window.history.replaceState(null, '', nextUrl)
    }
  }

  const goToShowcase = () => {
    setBannerMsg(null)
    setBigtechRage(false)
    if (window.location.pathname !== '/showcase') {
      window.history.pushState(null, '', '/showcase')
    }
    setView('showcase')
  }

  const openReportById = (scanId: string) => {
    if (window.location.pathname !== `/r/${scanId}`) {
      window.history.pushState(null, '', `/r/${scanId}`)
    }
    loadPermalink(scanId)
  }

  const openAuthModal = (reason?: string, pending: 'publish' | null = null) => {
    setAuthModalReason(reason || null)
    setPendingAction(pending)
    setAuthModalOpen(true)
  }

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' })
    } catch {
      // Ignore network error on logout
    }
    setCurrentUser(null)
  }

  const getActiveOwnerToken = (scanResp: ScanResponse | null): string | null => {
    if (!scanResp?.scan_id) return null
    if (scanResp.owner_token) return scanResp.owner_token
    try {
      return window.sessionStorage.getItem(ownerTokenKey(scanResp.scan_id))
    } catch {
      return null
    }
  }

  const handleOpenPublish = () => {
    if (!currentUser) {
      openAuthModal('홍보 보드에 올리려면 먼저 로그인해줘.', 'publish')
      return
    }
    setPublishModalOpen(true)
  }

  const handleForceRescan = () => {
    if (!result) return
    const isDemo = result.target_url === 'https://demo-target.anti-hero.kr'
    const mode: InputMode = result.scan_mode || (result.github_url ? 'deep' : 'quick')
    void runScan(
      {
        url: mode === 'repo' ? '' : result.target_url,
        is_demo: isDemo,
        github_url: result.github_url || undefined,
        force: true,
        prev_scan_id: result.scan_id || undefined,
        target_platform: result.target_platform || targetPlatform,
      },
      mode === 'repo' ? result.github_url || result.target_url : result.target_url,
      mode
    )
  }

  const handleNudgeDeepScan = () => {
    if (result?.scan_mode === 'repo') {
      setGithubInput(result.github_url || result.target_url)
    } else if (result?.target_url) {
      setUrlInput(result.target_url)
    }
    setResult(null)
    setBannerMsg(null)
    if (window.location.pathname.startsWith('/r/')) {
      window.history.replaceState(null, '', '/')
    }
    setView('landing')
  }

  const renderTopHeader = (centerNode?: ReactNode, extraRight?: ReactNode) => (
    <header className="w-full py-4 sm:py-5 flex items-center justify-between gap-3 sm:gap-4 flex-wrap border-b border-hairline/60">
      <div className="order-1 flex items-center gap-4 sm:gap-6">
        <a
          href="/"
          onClick={(e) => {
            e.preventDefault()
            handleReset()
          }}
          className="inline-flex items-center hover:opacity-85 transition-opacity shrink-0"
        >
          <img
            src="/logo.png"
            alt="anti-hero"
            className="h-11 sm:h-14 w-auto object-contain select-none"
          />
        </a>
      </div>

      <nav
        aria-label="주 메뉴"
        className="order-4 md:order-2 w-full md:w-auto grid grid-cols-4 md:inline-flex items-center gap-1 bg-card border border-hairline rounded-xs p-1"
      >
        <button
          type="button"
          onClick={handleReset}
          className={`min-h-[36px] px-1.5 sm:px-3.5 rounded-xs font-headline text-xs sm:text-[13px] font-bold transition-colors cursor-pointer keep-all text-center ${
            view === 'landing' || view === 'report'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          검문소
        </button>
        <button
          type="button"
          onClick={goToTalisman}
          className={`min-h-[36px] px-1.5 sm:px-3.5 rounded-xs font-headline text-xs sm:text-[13px] font-bold transition-colors cursor-pointer keep-all text-center ${
            view === 'talisman'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          <span className="hidden sm:inline">비기닝 </span>부적
        </button>
        <button
          type="button"
          onClick={() => goToArmory()}
          className={`min-h-[36px] px-1.5 sm:px-3.5 rounded-xs font-headline text-xs sm:text-[13px] font-bold transition-colors cursor-pointer keep-all text-center ${
            view === 'armory'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          무기고
        </button>
        <button
          type="button"
          onClick={goToShowcase}
          className={`min-h-[36px] px-1.5 sm:px-3.5 rounded-xs font-headline text-xs sm:text-[13px] font-bold transition-colors cursor-pointer keep-all text-center ${
            view === 'showcase'
              ? 'bg-primary text-on-primary'
              : 'text-on-surface-muted hover:text-on-surface'
          }`}
        >
          쇼케이스
        </button>
      </nav>

      {centerNode && <div className="order-5 lg:order-3">{centerNode}</div>}

      <div className="order-2 md:order-4 ml-auto md:ml-0 flex items-center gap-2 sm:gap-2.5 flex-wrap">
        {extraRight}
        {currentUser ? (
          <div className="inline-flex items-center gap-2 pl-2 border-l border-hairline">
            <span className="font-body text-xs sm:text-sm font-medium text-on-surface keep-all">
              {currentUser.nickname}
            </span>
            <button
              type="button"
              onClick={() => void handleLogout()}
              className="min-h-[36px] px-2.5 py-1 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:text-on-surface hover:border-on-surface-muted transition-colors cursor-pointer keep-all"
            >
              로그아웃
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => openAuthModal()}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xs border border-hairline bg-card font-headline text-xs sm:text-[13px] font-bold text-on-surface hover:border-primary hover:text-primary transition-colors cursor-pointer keep-all"
          >
            로그인
          </button>
        )}
      </div>
    </header>
  )

  const renderModals = () => (
    <>
      <AuthModal
        isOpen={authModalOpen}
        reason={authModalReason}
        onClose={() => {
          setAuthModalOpen(false)
          setPendingAction(null)
        }}
        onSuccess={(user) => {
          setCurrentUser(user)
          setAuthModalOpen(false)
          const next = pendingAction
          setPendingAction(null)
          if (next === 'publish') {
            setPublishModalOpen(true)
          }
        }}
      />
      <ShowcasePublishModal
        isOpen={publishModalOpen}
        scanId={result?.scan_id}
        ownerToken={getActiveOwnerToken(result)}
        targetUrl={result?.target_url}
        totalScore={result?.verdict?.total_score ?? 0}
        benchmarkTier={result?.verdict?.benchmark_tier ?? ''}
        onClose={() => setPublishModalOpen(false)}
        onSaved={(item) => {
          setPublishedItem(item)
          setPublishModalOpen(false)
        }}
      />
    </>
  )

  if (view === 'scanning') {
    return (
      <ScanStage
        targetUrl={activeTarget}
        scanMode={activeScanMode}
        liveStep={liveStep}
        livePct={livePct}
      />
    )
  }

  if (view === 'talisman') {
    return (
      <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-4 sm:px-8">
        {renderTopHeader()}
        <main className="flex-1 w-full">
          <TalismanBuilder />
        </main>
        {renderModals()}
      </div>
    )
  }

  if (view === 'armory') {
    return (
      <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-4 sm:px-8">
        {renderTopHeader()}
        <main className="flex-1 w-full">
          <ArmoryView
            initialDefectFilter={armoryDefectFilter}
            onChangeDefectFilter={handleChangeArmoryDefectFilter}
            onGoToTalisman={goToTalisman}
          />
        </main>
        {renderModals()}
      </div>
    )
  }

  if (view === 'showcase') {
    return (
      <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-4 sm:px-8">
        {renderTopHeader()}
        <main className="flex-1 w-full">
          <ShowcaseBoard
            currentUser={currentUser}
            onRequireAuth={(reason) => openAuthModal(reason)}
            onOpenReport={openReportById}
            onGoToScanner={handleReset}
          />
        </main>
        {renderModals()}
      </div>
    )
  }

  if (view === 'report' && result?.verdict && result.modules && result.hero_turn) {
    const reportScore = result.verdict.total_score ?? 0
    const isDemo = result.target_url === 'https://demo-target.anti-hero.kr'
    const canPublish =
      !result.is_public_masked && !isDemo && result.verdict.grade !== 'DOA' && reportScore >= 70
    const showScoreNudge =
      !result.is_public_masked && !isDemo && (result.verdict.grade === 'DOA' || reportScore < 70)

    return (
      <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-6 sm:px-8">
        {renderTopHeader(
          <div className="hidden lg:flex items-center gap-2 font-mono text-[13px] text-on-surface-muted">
            <span className="text-[11px] px-2 py-0.5 rounded-xs bg-card border border-hairline text-on-surface shrink-0">
              {result.scan_mode === 'repo'
                ? '코드 검사'
                : result.scan_mode === 'deep'
                ? '정밀 검사'
                : '빠른 검사'}
            </span>
            <span className="truncate max-w-[260px]">{result.target_url}</span>
            {result.cached && <span className="text-on-surface-dim">(캐시됨)</span>}
          </div>,
          <>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[38px] px-3 py-1.5 rounded-xs border border-hairline font-body text-xs sm:text-sm text-on-surface-muted hover:text-on-surface hover:border-on-surface-muted transition-colors cursor-pointer keep-all"
            >
              ← 뒤로가기
            </button>
            <button
              type="button"
              onClick={() =>
                downloadVerdictPng(
                  result.target_url,
                  result.verdict!,
                  result.modules!,
                  result.scan_mode,
                  result.before_after
                )
              }
              className="min-h-[38px] px-3.5 py-1.5 rounded-xs border border-primary/80 bg-primary/10 font-body text-xs sm:text-sm font-bold text-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
            >
              이미지 저장
            </button>
          </>
        )}

        <main className="w-full max-w-[1080px] mx-auto pt-6 pb-20 flex flex-col gap-10">
          <VerdictCard
            targetUrl={result.target_url}
            verdict={result.verdict}
            modules={result.modules}
            scanMode={result.scan_mode}
            targetPlatform={result.target_platform === 'mobile' ? 'mobile' : 'desktop'}
            beforeAfter={result.before_after}
          />
          {publishedItem ? (
            <div className="w-full bg-card border border-success/60 rounded-xs px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-body text-xs sm:text-sm text-on-surface keep-all">
                <strong className="text-success">{publishedItem.name}</strong>이(가) 쇼케이스 보드에 등록되었어.
              </p>
              <button
                type="button"
                onClick={goToShowcase}
                className="min-h-[36px] px-3.5 py-1.5 rounded-xs bg-success/15 border border-success/60 text-success font-headline text-xs font-bold hover:bg-success hover:text-on-primary transition-colors cursor-pointer shrink-0 keep-all"
              >
                쇼케이스에서 보기 →
              </button>
            </div>
          ) : canPublish ? (
            <div className="w-full bg-card border border-primary/50 rounded-xs px-4 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-body text-xs sm:text-sm text-on-surface/90 keep-all">
                검문 <strong className="text-primary font-mono">{reportScore}점</strong> 통과! 만족스럽다면 내 서비스 강점을 적고 쇼케이스 보드에서 무료로 홍보해봐.
              </p>
              <button
                type="button"
                onClick={handleOpenPublish}
                className="min-h-[38px] px-4 py-1.5 rounded-xs bg-primary text-on-primary font-headline text-xs font-bold hover:bg-on-surface transition-colors cursor-pointer shrink-0 keep-all"
              >
                쇼케이스에 올리기
              </button>
            </div>
          ) : showScoreNudge ? (
            <div className="w-full bg-card border border-hairline rounded-xs px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-body text-xs sm:text-sm text-on-surface-muted keep-all">
                70점 이상을 통과하면 <strong className="text-on-surface">쇼케이스 보드</strong>에 내 웹·앱을 무료 홍보 등록할 수 있어. 아래 패치 프롬프트로 고치고 재검문해봐.
              </p>
              <button
                type="button"
                onClick={goToShowcase}
                className="min-h-[36px] px-3 py-1.5 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer shrink-0 keep-all"
              >
                쇼케이스 구경하기 →
              </button>
            </div>
          ) : null}
          {result.scan_mode !== 'deep' && result.target_url !== 'https://demo-target.anti-hero.kr' && (
            <div className="w-full bg-card border border-hairline rounded-xs px-4 py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <p className="font-body text-xs sm:text-sm text-on-surface-muted keep-all">
                {result.scan_mode === 'repo' ? (
                  <>
                    지금은 GitHub 소스만 본 <strong className="text-on-surface">코드 검사</strong>야. 배포된 주소가 있다면 URL도 같이 넣어 광클·모바일·보안 헤더까지 털어봐.
                  </>
                ) : (
                  <>
                    지금은 겉면만 본 <strong className="text-on-surface">빠른 검사</strong>야. 안 쓰는 파일·숨은 시크릿까지 제대로 보려면 GitHub 레포도 같이 넣어봐.
                  </>
                )}
              </p>
              <button
                type="button"
                onClick={handleNudgeDeepScan}
                className="min-h-[36px] px-3 py-1.5 rounded-xs border border-primary/60 text-primary font-headline text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer shrink-0 keep-all"
              >
                {result.scan_mode === 'repo' ? '배포 URL도 같이 정밀 검사 →' : 'GitHub 레포 넣고 정밀 검사 →'}
              </button>
            </div>
          )}
          <ModuleTabs
            modules={result.modules}
            slopScore={result.verdict.slop_score}
            result={result}
            onOpenArmory={(defectCode) => goToArmory(defectCode)}
          />
          <PatchPrompt
            heroTurn={result.hero_turn}
            slopItems={result.modules.slop}
            onRescanAfterFix={handleForceRescan}
            canRescan={!result.is_public_masked}
            isPublicMasked={Boolean(result.is_public_masked)}
          />
        </main>
        {renderModals()}
      </div>
    )
  }

  return (
    <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-6 sm:px-8">
      {renderTopHeader()}

      <main className="flex-1 flex flex-col items-center justify-center pb-16 pt-4">
        <div className="w-full max-w-[560px] flex flex-col items-center text-center">
          <div className="w-full max-w-[440px] h-[240px] sm:h-[290px] flex items-center justify-center mb-5">
            <img
              src={
                strikeSec > 0
                  ? '/mascot/sleep.webp'
                  : bigtechRage
                  ? '/mascot/angry2.webp'
                  : bannerMsg
                  ? '/mascot/angry.webp'
                  : '/mascot/basic.webp'
              }
              alt="anti-hero 404 부적 저승사자 마스코트"
              className="w-full h-full object-contain select-none"
            />
          </div>

          <h1
            key={bigtechRage ? `bigtech-${bigtechPulse}` : 'hero-normal'}
            className={`font-headline text-[30px] leading-[38px] sm:text-[44px] sm:leading-[54px] font-bold tracking-tight keep-all text-balance mb-3 ${
              bigtechRage ? 'text-[#B51218] animate-impact-shake' : 'text-on-surface'
            }`}
          >
            {bigtechRage ? '내가 쫄아서 안간것같아??' : '배포 전에 내가 먼저 터뜨려줄게'}
          </h1>

          <p
            className={`font-body text-[18px] leading-[28px] font-medium keep-all text-pretty mb-8 ${
              bigtechRage ? 'text-[#9E1A1E]' : 'text-on-surface/85'
            }`}
          >
            {bigtechRage ? '나대지말고 네 사이트나 넣어' : '바이브코딩 앱, 배포 전에 나를 찾아'}
          </p>

          <form onSubmit={handleSubmit} className="w-full mb-4 flex flex-col gap-3" noValidate>
            <div className="w-full flex flex-col gap-1.5 text-left">
              <label
                htmlFor="minimal-url-input"
                className="font-body text-xs text-on-surface-muted keep-all px-1"
              >
                배포 URL
              </label>
              <input
                id="minimal-url-input"
                type="url"
                value={urlInput}
                onChange={(e) => {
                  setUrlInput(e.target.value)
                  if (bigtechRage) setBigtechRage(false)
                }}
                placeholder="https://your-site.com"
                inputMode="url"
                className="w-full bg-input-surface border border-input-border rounded-sm px-4 py-3 font-mono text-[15px] text-on-surface placeholder:text-on-surface-muted focus:border-primary focus:outline-none transition-colors"
              />
            </div>

            <div className="w-full flex flex-col gap-1.5 text-left">
              <label
                htmlFor="optional-github-input"
                className="font-body text-xs text-on-surface-muted keep-all px-1"
              >
                GitHub 레포 주소
              </label>
              <input
                id="optional-github-input"
                type="url"
                value={githubInput}
                onChange={(e) => {
                  setGithubInput(e.target.value)
                  if (bigtechRage) setBigtechRage(false)
                }}
                placeholder="https://github.com/kkiri722/antihero"
                inputMode="url"
                className="w-full bg-input-surface border border-input-border/80 rounded-sm px-4 py-3 font-mono text-[14px] text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none transition-colors"
              />
            </div>

            <div
              role="radiogroup"
              aria-label="타깃 환경 선택"
              className="w-full flex items-center justify-between gap-2 pt-0.5"
            >
              <span className="font-body text-xs text-on-surface-dim keep-all px-1">
                타깃 환경
              </span>
              <div className="inline-flex items-center gap-1.5">
                {PLATFORM_OPTIONS.map((opt) => {
                  const selected = targetPlatform === opt.value
                  return (
                    <button
                      key={opt.value}
                      type="button"
                      role="radio"
                      aria-checked={selected}
                      onClick={() => setTargetPlatform(opt.value)}
                      className={`px-2.5 py-1 rounded-xs font-body text-xs border transition-colors cursor-pointer keep-all ${
                        selected
                          ? 'bg-primary/15 border-primary/70 text-primary font-semibold'
                          : 'bg-card border-hairline text-on-surface-muted hover:text-on-surface hover:border-input-border'
                      }`}
                    >
                      {opt.label}
                    </button>
                  )
                })}
              </div>
            </div>

            {(() => {
              const u = urlInput.trim()
              const g = githubInput.trim()
              const isGhUrl = /^https?:\/\/(?:www\.)?github\.com\/|^github\.com\//i.test(u)
              const isStrikeBlocked = strikeSec > 0
              const label = isStrikeBlocked
                ? `저승사자 파업 중... (${strikeSec}초)`
                : u && g && !isGhUrl
                ? '정밀분석 시작 (URL + GitHub)'
                : g || isGhUrl
                ? 'GitHub 코드 검사'
                : u
                ? 'URL 검문 시작'
                : '검문 시작'
              return (
                <button
                  type="submit"
                  disabled={isStrikeBlocked}
                  className={`w-full min-h-[46px] bg-primary text-on-primary px-5 py-2.5 rounded-xs font-headline text-[15px] font-bold transition-colors keep-all mt-1 ${
                    isStrikeBlocked
                      ? 'opacity-55 cursor-not-allowed'
                      : 'hover:bg-on-surface cursor-pointer'
                  }`}
                >
                  {label}
                </button>
              )
            })()}
          </form>

          <button
            type="button"
            onClick={handleDemo}
            className="min-h-[44px] font-body text-sm text-on-surface/75 underline underline-offset-4 hover:text-primary transition-colors cursor-pointer keep-all"
          >
            URL 없으면 허술한 데모 사이트로 테스트해보기 →
          </button>

          {bannerMsg && (
            <div
              role="alert"
              className="mt-6 w-full text-left bg-card border border-primary/70 rounded-xs px-4 py-3 font-body text-sm text-on-surface keep-all"
            >
              <span className="font-mono text-xs text-primary mr-2">[404 CUT]</span>
              {bannerMsg}
            </div>
          )}
        </div>
      </main>

      <SelfScanTalismanOverlay
        isOpen={talismanOpen}
        attemptCount={selfScanCount}
        onDismiss={() => {
          setTalismanOpen(false)
          if (selfScanCount >= 3) {
            setStrikeSec(10)
            setBannerMsg('3연속 자기 주소 입력 적발 — 10초 파업 후 복귀한다.')
          }
        }}
        talismanSrc="/mascot/talisman-404.webp"
        mascotSrc="/mascot/sosoangry.webp"
      />
      {renderModals()}
    </div>
  )
}

export default App
