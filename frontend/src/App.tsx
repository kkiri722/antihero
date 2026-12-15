import { useState, type FormEvent } from 'react'
import { ModuleTabs } from './components/ModuleTabs'
import { PatchPrompt } from './components/PatchPrompt'
import { ScanStage } from './components/ScanStage'
import { downloadVerdictPng, VerdictCard } from './components/VerdictCard'
import type { ScanResponse } from './types/scan'

type ViewState = 'landing' | 'scanning' | 'report'

const RANK_STORAGE_KEY = 'antihero:last_rank:v1'

function normalizeRankKey(url: string): string {
  return url.trim().replace(/\/+$/, '').toLowerCase()
}

function readPrevRank(url: string): number | null {
  try {
    const raw = window.localStorage.getItem(RANK_STORAGE_KEY)
    if (!raw) return null
    const map = JSON.parse(raw) as Record<string, unknown>
    const val = map[normalizeRankKey(url)]
    return typeof val === 'number' && Number.isFinite(val) ? val : null
  } catch {
    return null
  }
}

function writeRank(url: string, topPercent: number): void {
  try {
    const raw = window.localStorage.getItem(RANK_STORAGE_KEY)
    const map = raw ? (JSON.parse(raw) as Record<string, number>) : {}
    map[normalizeRankKey(url)] = topPercent
    window.localStorage.setItem(RANK_STORAGE_KEY, JSON.stringify(map))
  } catch {
    // Ignore storage quota or private mode failures
  }
}

export function App() {
  const [view, setView] = useState<ViewState>('landing')
  const [urlInput, setUrlInput] = useState('')
  const [activeTarget, setActiveTarget] = useState('')
  const [bannerMsg, setBannerMsg] = useState<string | null>(null)
  const [result, setResult] = useState<ScanResponse | null>(null)
  const [prevTopPercent, setPrevTopPercent] = useState<number | null>(null)

  const runScan = async (payload: { url: string; is_demo: boolean }, displayTarget: string) => {
    setBannerMsg(null)
    setActiveTarget(displayTarget)
    setView('scanning')

    try {
      const resp = await fetch('/api/scan', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      })
      const data: ScanResponse = await resp.json()

      if (data.status === 'completed' && data.verdict && data.modules && data.hero_turn) {
        const curTop = data.verdict.top_percent
        if (typeof curTop === 'number') {
          const prev = readPrevRank(data.target_url)
          setPrevTopPercent(prev != null && prev !== curTop ? prev : null)
          writeRank(data.target_url, curTop)
        } else {
          setPrevTopPercent(null)
        }
        setResult(data)
        setView('report')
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
    const trimmed = urlInput.trim()
    if (!trimmed) {
      setBannerMsg('URL 하나는 넣어야 부수든 말든 하지.')
      return
    }
    void runScan({ url: trimmed, is_demo: false }, trimmed)
  }

  const handleDemo = () => {
    void runScan({ url: '', is_demo: true }, 'https://demo-target.anti-hero.kr')
  }

  const handleReset = () => {
    setResult(null)
    setPrevTopPercent(null)
    setBannerMsg(null)
    setView('landing')
  }

  if (view === 'scanning') {
    return <ScanStage targetUrl={activeTarget} />
  }

  if (view === 'report' && result?.verdict && result.modules && result.hero_turn) {
    return (
      <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-6 sm:px-8">
        <header className="w-full py-6 flex items-center justify-between gap-4">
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

          <div className="hidden sm:flex items-center gap-2 font-mono text-[13px] text-on-surface-muted">
            <span className="truncate max-w-[360px]">{result.target_url}</span>
            {result.cached && <span className="text-on-surface-dim">(캐시됨)</span>}
          </div>

          <div className="flex items-center gap-6">
            <button
              type="button"
              onClick={() => downloadVerdictPng(result.target_url, result.verdict!, result.modules!, prevTopPercent)}
              className="min-h-[44px] font-body text-sm text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer keep-all"
            >
              이미지 저장
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="min-h-[44px] font-body text-sm text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer keep-all"
            >
              다시 검사
            </button>
          </div>
        </header>

        <main className="w-full max-w-[880px] mx-auto pt-4 pb-16 flex flex-col gap-12">
          <VerdictCard
            targetUrl={result.target_url}
            verdict={result.verdict}
            modules={result.modules}
            prevTopPercent={prevTopPercent}
          />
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
      <header className="w-full pt-6 pb-4 flex items-center justify-start">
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
            배포 전에 먼저 부숴줄게.
          </h1>

          <p className="font-body text-[18px] leading-[28px] font-medium text-on-surface/85 keep-all text-pretty mb-8">
            URL 하나 넣으면 15초 만에 터질 곳 찾아줄게.
          </p>

          <form onSubmit={handleSubmit} className="w-full mb-4" noValidate>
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
              <button
                type="submit"
                className="min-h-[44px] bg-primary text-on-primary px-6 py-2.5 rounded-xs font-headline text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer shrink-0 keep-all"
              >
                검사하기
              </button>
            </div>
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
