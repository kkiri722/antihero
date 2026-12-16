import { useEffect, useState } from 'react'

type ScanMode = 'quick' | 'deep' | 'repo'

interface ScanStageProps {
  targetUrl: string
  scanMode?: ScanMode
  liveStep?: string | null
  livePct?: number | null
}

const STEPS = [
  { threshold: 0, text: '시크릿 브라우저로 문 두드리는 중...' },
  { threshold: 2.5, text: '광클 폭탄 날려보는 중...' },
  { threshold: 5.5, text: '입력 폭탄·시크릿 누수 털어보는 중...' },
  { threshold: 9.0, text: '모바일·저속망 버티는지 보는 중...' },
  { threshold: 12.0, text: 'AI 티 측정하고 살생부 쓰는 중...' },
]

const DEEP_STEPS = [
  { threshold: 0, text: '배포 화면과 GitHub 레포 대조 중...' },
  { threshold: 2.5, text: '광클 폭탄·레포 시크릿 동시 스캔 중...' },
  { threshold: 5.5, text: '미사용 패키지·고아 파일 뒤지는 중...' },
  { threshold: 9.0, text: '모바일·저속망 버티는지 보는 중...' },
  { threshold: 12.0, text: '상용 기준 대조해서 살생부 쓰는 중...' },
]

const REPO_STEPS = [
  { threshold: 0, text: 'GitHub 레포 소스 내려받는 중...' },
  { threshold: 2.5, text: '시크릿·.env·위험 코드 스캔 중...' },
  { threshold: 5.5, text: '고아 파일·미사용 패키지 정리 중...' },
  { threshold: 9.0, text: '모노레포 스택·안전 보호 목록 정리 중...' },
  { threshold: 12.0, text: '복붙용 수정 프롬프트 작성 중...' },
]

const MASCOT_CYCLE = ['/mascot/tuk.webp', '/mascot/eat.webp', '/mascot/404.webp'] as const
const MASCOT_CYCLE_SEC = 3.0

export function ScanStage({ targetUrl, scanMode = 'quick', liveStep = null, livePct = null }: ScanStageProps) {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    MASCOT_CYCLE.forEach((src) => {
      const img = new Image()
      img.src = src
    })
    const start = performance.now()
    const id = window.setInterval(() => {
      setElapsed(Math.min(15.0, (performance.now() - start) / 1000))
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  const activeSteps = scanMode === 'repo' ? REPO_STEPS : scanMode === 'deep' ? DEEP_STEPS : STEPS
  const fallbackStep =
    [...activeSteps].reverse().find((s) => elapsed >= s.threshold)?.text ?? activeSteps[0].text
  const currentStep = liveStep || fallbackStep
  const elapsedPct = Math.min(96, Math.round((elapsed / 15.0) * 100))
  const pct = typeof livePct === 'number' ? Math.max(elapsedPct, Math.min(98, livePct)) : elapsedPct
  const activeMascotIdx = Math.floor(elapsed / MASCOT_CYCLE_SEC) % MASCOT_CYCLE.length
  const mascotSrc = MASCOT_CYCLE[activeMascotIdx]

  const rows =
    scanMode === 'repo'
      ? [
          { label: 'GitHub 아카이브 수신', doneAt: 3.0, startAt: 0.3 },
          { label: '시크릿·.env·위험 패턴 검사', doneAt: 6.5, startAt: 3.0 },
          { label: '고아 파일·미사용 패키지 분석', doneAt: 10.5, startAt: 6.5 },
          { label: '2단계 안전 프롬프트 생성', doneAt: 14.8, startAt: 10.5 },
        ]
      : [
          { label: '진상 파괴 검사', doneAt: 4.5, startAt: 0.5 },
          { label: scanMode === 'deep' ? '요금·시크릿·GitHub 소스 검사' : '요금·시크릿 누수 확인', doneAt: 8.5, startAt: 4.5 },
          { label: '모바일 3초 이탈 검사', doneAt: 12.0, startAt: 8.5 },
          { label: 'AI 티 지수 측정', doneAt: 14.8, startAt: 12.0 },
        ]

  return (
    <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-6 sm:px-8">
      <header className="w-full pt-6 pb-4 flex items-center justify-start">
        <img
          src="/logo.png"
          alt="anti-hero"
          className="h-12 sm:h-14 w-auto object-contain select-none"
        />
      </header>

      <main className="flex-1 flex flex-col items-center justify-center py-6">
        <div className="w-full max-w-[560px] flex flex-col items-center">
          <div className="w-full max-w-[420px] h-[250px] sm:h-[290px] flex items-center justify-center mb-5">
            <img
              key={activeMascotIdx}
              src={mascotSrc}
              alt="anti-hero 검사 중"
              className="w-full h-full max-h-[290px] object-contain select-none"
            />
          </div>

          <p className="font-mono text-sm text-on-surface-muted mb-2 text-center truncate max-w-full">
            {targetUrl}
          </p>

          <h1 className="font-headline text-xl sm:text-[22px] font-bold text-on-surface keep-all text-center sm:whitespace-nowrap mb-8">
            {currentStep}
          </h1>

          <div className="w-full flex items-center gap-4 mb-8">
            <div
              className="flex-1 bg-track overflow-hidden h-[2px]"
              role="progressbar"
              aria-valuenow={pct}
              aria-valuemin={0}
              aria-valuemax={100}
            >
              <div
                className="h-full bg-primary transition-[width] duration-100 ease-out"
                style={{ width: `${pct}%` }}
              />
            </div>
            <span className="font-mono text-[13px] text-on-surface-muted tabular-nums shrink-0">
              {elapsed.toFixed(1).padStart(4, '0')}s
            </span>
          </div>

          <ul className="w-full flex flex-col gap-4 mb-12">
            {rows.map((r) => {
              const isDone = elapsed >= r.doneAt
              const isRunning = !isDone && elapsed >= r.startAt
              return (
                <li key={r.label} className="flex items-center gap-3">
                  <span
                    className={`font-mono text-[15px] w-4 text-center shrink-0 ${
                      isDone
                        ? 'text-on-surface-muted'
                        : isRunning
                        ? 'text-primary'
                        : 'text-on-surface-dim'
                    }`}
                    aria-hidden="true"
                  >
                    {isDone ? '✓' : isRunning ? '●' : '○'}
                  </span>
                  <span
                    className={`font-body text-[15px] keep-all ${
                      isDone
                        ? 'text-on-surface-muted'
                        : isRunning
                        ? 'text-on-surface font-medium'
                        : 'text-on-surface-dim'
                    }`}
                  >
                    {r.label} {isDone ? '완료' : isRunning ? '중' : '대기'}
                  </span>
                </li>
              )
            })}
          </ul>
        </div>
      </main>

      <footer className="w-full pb-6 pt-3 flex items-center justify-center">
        <p className="font-body text-[13px] text-on-surface-dim text-center keep-all">
          외부 서버 쓰기·결제 요청은 브라우저 문턱에서 전부 차단돼.
        </p>
      </footer>
    </div>
  )
}
