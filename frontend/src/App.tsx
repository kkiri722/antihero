import { useEffect, useState, type FormEvent } from 'react'
import { ModuleTabs } from './components/ModuleTabs'
import { PatchPrompt } from './components/PatchPrompt'
import { ScanStage } from './components/ScanStage'
import { downloadVerdictPng, VerdictCard } from './components/VerdictCard'
import type { ScanResponse } from './types/scan'

type ViewState = 'landing' | 'scanning' | 'report'
type InputMode = 'quick' | 'repo' | 'deep'

interface ScanPayload {
  url: string
  is_demo: boolean
  github_url?: string
  force?: boolean
  prev_scan_id?: string
}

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

export function App() {
  const [view, setView] = useState<ViewState>('landing')
  const [inputMode, setInputMode] = useState<InputMode>('repo')
  const [urlInput, setUrlInput] = useState('')
  const [githubInput, setGithubInput] = useState('')
  const [activeTarget, setActiveTarget] = useState('')
  const [activeScanMode, setActiveScanMode] = useState<InputMode>('quick')
  const [liveStep, setLiveStep] = useState<string | null>(null)
  const [livePct, setLivePct] = useState<number | null>(null)
  const [copiedToast, setCopiedToast] = useState<'link' | 'badge' | null>(null)
  const [bannerMsg, setBannerMsg] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResponse | null>(null)

  useEffect(() => {
    const loadPermalink = (scanId: string) => {
      setActiveTarget(`/r/${scanId}`)
      setLiveStep('공유된 검문 리포트 불러오는 중...')
      setLivePct(65)
      setView('scanning')

      fetch(`/api/reports/${scanId}`)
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
    }

    const syncFromLocation = () => {
      const match = window.location.pathname.match(/^\/r\/([A-Za-z0-9_-]+)$/)
      if (match) {
        loadPermalink(match[1])
        return
      }
      setResult(null)
      setBannerMsg(null)
      setCopiedToast(null)
      setUrlInput('')
      setGithubInput('')
      setView('landing')
    }

    const initialMatch = window.location.pathname.match(/^\/r\/([A-Za-z0-9_-]+)$/)
    if (initialMatch) {
      loadPermalink(initialMatch[1])
    }

    window.addEventListener('popstate', syncFromLocation)
    return () => window.removeEventListener('popstate', syncFromLocation)
  }, [])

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
        setResult(data)
        setView('report')
        if (data.scan_id && window.location.pathname !== `/r/${data.scan_id}`) {
          window.history.pushState(null, '', `/r/${data.scan_id}`)
        }
        return
      }

      setBannerMsg(data.easter_egg_message || '검문을 끝내지 못했어. 잠시 후 다시 시도해봐.')
      setView('landing')
    } catch {
      setBannerMsg('백엔드 서버에 연결할 수 없어. API 서버가 켜져 있는지 확인해.')
      setView('landing')
    }
  }

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault()
    const trimmed = inputMode === 'repo' ? '' : urlInput.trim()
    const ghTrimmed = inputMode === 'quick' ? '' : githubInput.trim()

    if (!trimmed && !ghTrimmed) {
      setBannerMsg(
        inputMode === 'repo'
          ? 'GitHub 레포 주소 하나는 넣어야 코드를 털지.'
          : '배포 URL이나 GitHub 레포 주소 중 하나는 넣어야 검문을 시작하지.'
      )
      return
    }

    const mode: InputMode =
      trimmed && ghTrimmed
        ? 'deep'
        : ghTrimmed || /^https?:\/\/(?:www\.)?github\.com\/|^github\.com\//i.test(trimmed)
        ? 'repo'
        : 'quick'

    void runScan(
      { url: trimmed, is_demo: false, github_url: ghTrimmed || undefined },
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
    setCopiedToast(null)
    setUrlInput('')
    setGithubInput('')
    if (window.location.pathname !== '/') {
      window.history.replaceState(null, '', '/')
    }
    setView('landing')
  }

  const handleForceRescan = () => {
    if (!result) return
    const prevId = result.scan_id || undefined
    if (result.target_url === 'https://demo-target.anti-hero.kr') {
      void runScan(
        { url: '', is_demo: true, force: true, prev_scan_id: prevId },
        result.target_url,
        'quick'
      )
      return
    }
    const mode: InputMode =
      result.scan_mode === 'repo' ? 'repo' : result.scan_mode === 'deep' ? 'deep' : 'quick'
    void runScan(
      {
        url: mode === 'repo' ? '' : result.target_url,
        github_url: result.github_url || (mode === 'repo' ? result.target_url : undefined),
        is_demo: false,
        force: true,
        prev_scan_id: prevId,
      },
      result.target_url,
      mode
    )
  }

  const copyTextWithToast = async (text: string, kind: 'link' | 'badge') => {
    try {
      await navigator.clipboard.writeText(text)
      setCopiedToast(kind)
      window.setTimeout(() => setCopiedToast((prev) => (prev === kind ? null : prev)), 2200)
    } catch {
      setBannerMsg('클립보드 복사가 차단되었어. 주소창 URL을 직접 복사해줘.')
    }
  }

  const handleNudgeDeepScan = () => {
    if (result?.scan_mode === 'repo') {
      setGithubInput(result.github_url || result.target_url)
    } else if (result?.target_url) {
      setUrlInput(result.target_url)
    }
    setInputMode('deep')
    setResult(null)
    setBannerMsg(null)
    if (window.location.pathname.startsWith('/r/')) {
      window.history.replaceState(null, '', '/')
    }
    setView('landing')
  }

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

  if (view === 'report' && result?.verdict && result.modules && result.hero_turn) {
    const permalinkUrl = result.scan_id ? `${window.location.origin}/r/${result.scan_id}` : null
    const badgeMd = result.scan_id
      ? `[![Anti-Hero](${window.location.origin}/api/badge/${result.scan_id}.svg)](${window.location.origin}/r/${result.scan_id})`
      : null

    return (
      <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-6 sm:px-8">
        <header className="w-full py-6 flex items-center justify-between gap-4 flex-wrap">
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center hover:opacity-85 transition-opacity cursor-pointer shrink-0"
          >
            <img
              src="/logo.png"
              alt="anti-hero"
              className="h-12 sm:h-14 w-auto object-contain select-none"
            />
          </button>

          <div className="hidden lg:flex items-center gap-2 font-mono text-[13px] text-on-surface-muted">
            <span className="text-[11px] px-2 py-0.5 rounded-xs bg-card border border-hairline text-on-surface shrink-0">
              {result.scan_mode === 'repo'
                ? '코드 검사'
                : result.scan_mode === 'deep'
                ? '정밀 검사'
                : '빠른 검사'}
            </span>
            <span className="truncate max-w-[280px]">{result.target_url}</span>
            {result.cached && <span className="text-on-surface-dim">(캐시됨)</span>}
          </div>

          <div className="flex items-center flex-wrap gap-3 sm:gap-5">
            {permalinkUrl && (
              <button
                type="button"
                onClick={() => void copyTextWithToast(permalinkUrl, 'link')}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xs border border-hairline font-body text-xs sm:text-sm text-on-surface hover:border-primary transition-colors cursor-pointer keep-all"
              >
                {copiedToast === 'link' ? '✓ 링크 복사됨' : '링크 복사'}
              </button>
            )}
            {badgeMd && result.verdict.grade === 'SPARED' && (
              <button
                type="button"
                onClick={() => void copyTextWithToast(badgeMd, 'badge')}
                className="min-h-[40px] px-2.5 py-1.5 rounded-xs border border-success/60 font-body text-xs sm:text-sm text-success hover:bg-success/10 transition-colors cursor-pointer keep-all"
              >
                {copiedToast === 'badge' ? '✓ 뱃지 복사됨' : 'README 뱃지 복사'}
              </button>
            )}
            <button
              type="button"
              onClick={handleForceRescan}
              className="min-h-[40px] px-2.5 py-1.5 rounded-xs border border-primary/70 font-body text-xs sm:text-sm text-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
            >
              고치고 다시 검사
            </button>
            <button
              type="button"
              onClick={() =>
                downloadVerdictPng(
                  result.target_url,
                  result.verdict!,
                  result.modules!,
                  result.scan_mode
                )
              }
              className="min-h-[40px] font-body text-xs sm:text-sm text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer keep-all"
            >
              이미지 저장
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[40px] font-body text-xs sm:text-sm text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer keep-all"
            >
              새로 검사
            </button>
          </div>
        </header>

        <main className="w-full max-w-[1080px] mx-auto pt-6 pb-20 flex flex-col gap-10">
          <VerdictCard
            targetUrl={result.target_url}
            verdict={result.verdict}
            modules={result.modules}
            scanMode={result.scan_mode}
            beforeAfter={result.before_after}
          />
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
          />
          <PatchPrompt heroTurn={result.hero_turn} slopItems={result.modules.slop} />
        </main>
      </div>
    )
  }

  return (
    <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-6 sm:px-8">
      <header className="w-full pt-6 pb-4 flex items-center justify-between gap-4">
        <a
          href="#"
          onClick={(e) => {
            e.preventDefault()
            handleReset()
          }}
          className="inline-flex items-center hover:opacity-85 transition-opacity"
        >
          <img
            src="/logo.png"
            alt="anti-hero"
            className="h-16 sm:h-20 w-auto object-contain select-none"
          />
        </a>
        <span className="font-body text-xs text-on-surface-dim keep-all text-right">
          GitHub 코드 실행 없이 0토큰 정적 분석
        </span>
      </header>

      <main className="flex-1 flex flex-col items-center justify-center pb-16 pt-4">
        <div className="w-full max-w-[560px] flex flex-col items-center text-center">
          <div className="w-full max-w-[380px] flex items-center justify-center mb-6">
            <img
              src={bannerMsg ? '/mascot/angry.webp' : '/mascot/basic.webp'}
              alt="anti-hero 404 부적 저승사자 마스코트"
              className="w-full h-auto max-h-[250px] object-contain select-none"
            />
          </div>

          <h1 className="font-headline text-[30px] leading-[38px] sm:text-[44px] sm:leading-[54px] font-bold tracking-tight text-on-surface keep-all text-balance mb-3">
            배포 전에 내가 먼저 터뜨려줄게
          </h1>

          <p className="font-body text-[18px] leading-[28px] font-medium text-on-surface/85 keep-all text-pretty mb-8">
            바이브코딩 앱, 배포 전에 나를 찾아
          </p>

          <div
            role="tablist"
            aria-label="검사 방식 선택"
            className="w-full grid grid-cols-3 gap-1.5 bg-card border border-hairline rounded-sm p-1 mb-4"
          >
            {(
              [
                { key: 'repo', label: 'GitHub만' },
                { key: 'quick', label: '배포 URL' },
                { key: 'deep', label: '둘 다 (정밀)' },
              ] as const
            ).map((tab) => {
              const active = inputMode === tab.key
              return (
                <button
                  key={tab.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => {
                    setInputMode(tab.key)
                    setBannerMsg(null)
                  }}
                  className={`min-h-[38px] rounded-xs font-headline text-xs sm:text-[13px] font-bold transition-colors cursor-pointer keep-all ${
                    active
                      ? 'bg-primary text-on-primary'
                      : 'text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <form onSubmit={handleSubmit} className="w-full mb-4 flex flex-col gap-3" noValidate>
            {inputMode !== 'repo' && (
              <div className="w-full flex items-center bg-input-surface border border-input-border rounded-sm p-1 focus-within:border-primary transition-colors">
                <label htmlFor="minimal-url-input" className="sr-only">
                  검사할 사이트 URL
                </label>
                <input
                  id="minimal-url-input"
                  type="url"
                  value={urlInput}
                  onChange={(e) => setUrlInput(e.target.value)}
                  placeholder="https://your-site.com"
                  inputMode="url"
                  className="flex-1 bg-transparent border-0 px-4 py-3 font-mono text-[15px] text-on-surface placeholder:text-on-surface-muted focus:outline-none min-w-0"
                />
                {inputMode === 'quick' && (
                  <button
                    type="submit"
                    className="min-h-[44px] bg-primary text-on-primary px-5 py-2.5 rounded-xs font-headline text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer shrink-0 keep-all"
                  >
                    빠른 검사
                  </button>
                )}
              </div>
            )}

            {inputMode === 'repo' && (
              <div className="w-full flex items-center bg-input-surface border border-input-border rounded-sm p-1 focus-within:border-primary transition-colors">
                <label htmlFor="repo-only-github-input" className="sr-only">
                  검사할 GitHub 레포 URL
                </label>
                <input
                  id="repo-only-github-input"
                  type="url"
                  value={githubInput}
                  onChange={(e) => setGithubInput(e.target.value)}
                  placeholder="https://github.com/kkiri722/antihero"
                  inputMode="url"
                  className="flex-1 bg-transparent border-0 px-4 py-3 font-mono text-[14px] text-on-surface placeholder:text-on-surface-muted focus:outline-none min-w-0"
                />
                <button
                  type="submit"
                  className="min-h-[44px] bg-primary text-on-primary px-5 py-2.5 rounded-xs font-headline text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer shrink-0 keep-all"
                >
                  코드 검사
                </button>
              </div>
            )}

            {inputMode === 'deep' && (
              <>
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
                    onChange={(e) => setGithubInput(e.target.value)}
                    placeholder="https://github.com/kkiri722/antihero"
                    inputMode="url"
                    className="w-full bg-input-surface border border-input-border/80 rounded-sm px-4 py-2.5 font-mono text-[13px] text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none transition-colors"
                  />
                </div>
                <button
                  type="submit"
                  className="w-full min-h-[46px] bg-primary text-on-primary px-5 py-2.5 rounded-xs font-headline text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all"
                >
                  {urlInput.trim() && githubInput.trim()
                    ? '정밀 검사 (URL + GitHub)'
                    : githubInput.trim()
                    ? 'GitHub 코드 검사'
                    : '빠른 검사 (URL)'}
                </button>
              </>
            )}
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
    </div>
  )
}

export default App
