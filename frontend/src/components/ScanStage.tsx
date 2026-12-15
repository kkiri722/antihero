import { useEffect, useState } from 'react'

interface ScanStageProps {
  targetUrl: string
}

const STEPS = [
  { threshold: 0, text: '시크릿 브라우저로 문 두드리는 중...' },
  { threshold: 2.5, text: '광클 폭탄 날려보는 중...' },
  { threshold: 5.5, text: '입력 폭탄과 시크릿 누수 털어보는 중...' },
  { threshold: 9.0, text: '모바일 390px와 3G 저속망 버티는지 보는 중...' },
  { threshold: 12.0, text: 'AI 티 지수 계산하고 살생부 쓰는 중...' },
]

export function ScanStage({ targetUrl }: ScanStageProps) {
  const [elapsed, setElapsed] = useState(0)

  useEffect(() => {
    ['/mascot/eat.webp', '/mascot/404.webp'].forEach((src) => {
      const img = new Image()
      img.src = src
    })
    const start = performance.now()
    const id = window.setInterval(() => {
      setElapsed(Math.min(15.0, (performance.now() - start) / 1000))
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  const currentStep =
    [...STEPS].reverse().find((s) => elapsed >= s.threshold)?.text ?? STEPS[0].text
  const pct = Math.min(96, Math.round((elapsed / 15.0) * 100))
  const mascotSrc =
    elapsed >= 10.0 ? '/mascot/404.webp' : elapsed >= 4.5 ? '/mascot/eat.webp' : '/mascot/tuk.webp'

  const rows = [
    { label: '진상 파괴 검사', doneAt: 4.5, startAt: 0.5 },
    { label: '요금·시크릿 누수 확인', doneAt: 8.5, startAt: 4.5 },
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
        <div className="w-full max-w-[460px] flex flex-col items-center">
          <div className="w-full max-w-[340px] flex items-center justify-center mb-6">
            <img
              src={mascotSrc}
              alt="anti-hero 검사 중"
              className="w-full h-auto max-h-[220px] object-contain select-none"
            />
          </div>

          <p className="font-mono text-sm text-on-surface-muted mb-2 text-center truncate max-w-full">
            {targetUrl}
          </p>

          <h1 className="font-headline text-2xl sm:text-[26px] font-bold text-on-surface keep-all text-center mb-8">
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
