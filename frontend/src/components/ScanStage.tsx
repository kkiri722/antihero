import { useEffect, useRef, useState } from 'react'

type ScanMode = 'quick' | 'deep' | 'repo'

interface ScanStageProps {
  targetUrl: string
  scanMode?: ScanMode
  liveStep?: string | null
  livePct?: number | null
  onCancel?: () => void
}

const STEPS = [
  { threshold: 0, text: '첫 화면 끝까지 렌더링 · 레이아웃 점검 중...' },
  { threshold: 6, text: '모바일(390px) · 팝업 · AI 티 점검 중...' },
  { threshold: 14, text: '보안 헤더 · 시크릿 · 누수 점검 중...' },
  { threshold: 24, text: '핵심 버튼 · 입력 동작 실측 중...' },
  { threshold: 36, text: '속도 · 다크모드 · 수정 지시서 작성 중...' },
]

const DEEP_STEPS = [
  { threshold: 0, text: '첫 화면 끝까지 렌더링 · GitHub 레포 병렬 대조 중...' },
  { threshold: 7, text: '모바일(390px) · 팝업 · AI 티 점검 중...' },
  { threshold: 16, text: '보안 헤더 · 시크릿 · 소스 정밀 점검 중...' },
  { threshold: 27, text: '핵심 버튼 · 중복 클릭 잠금 실측 중...' },
  { threshold: 40, text: '판정 및 수정 지시서 작성 중...' },
]

const REPO_STEPS = [
  { threshold: 0, text: 'GitHub 레포 스냅샷 내려받는 중...' },
  { threshold: 5, text: '시크릿·.env·위험 코드 스캔 중...' },
  { threshold: 12, text: '고아 파일·미사용 패키지 정리 중...' },
  { threshold: 20, text: '상용 기준 100점 채점 및 리포트 저장 중...' },
]

const MASCOT_CYCLE = ['/mascot/tuk.webp', '/mascot/eat.webp', '/mascot/404.webp'] as const
const MASCOT_CYCLE_SEC = 3.5

export function ScanStage({
  targetUrl,
  scanMode = 'quick',
  liveStep = null,
  livePct = null,
  onCancel,
}: ScanStageProps) {
  const [elapsed, setElapsed] = useState(0)
  const stageChangeTsRef = useRef(performance.now())
  const maxPctRef = useRef(8)

  useEffect(() => {
    const start = performance.now()
    const id = window.setInterval(() => {
      setElapsed((performance.now() - start) / 1000)
    }, 100)
    return () => window.clearInterval(id)
  }, [])

  useEffect(() => {
    stageChangeTsRef.current = performance.now()
  }, [livePct])

  const activeSteps = scanMode === 'repo' ? REPO_STEPS : scanMode === 'deep' ? DEEP_STEPS : STEPS
  const fallbackStep =
    [...activeSteps].reverse().find((s) => elapsed >= s.threshold)?.text ?? activeSteps[0].text
  const currentStep = liveStep || fallbackStep

  const rows =
    scanMode === 'repo'
      ? [
          { label: 'GitHub 아카이브 수신', startPct: 5, donePct: 40 },
          { label: '시크릿·.env·위험 패턴 검사', startPct: 40, donePct: 70 },
          { label: '고아 파일·미사용 패키지 분석', startPct: 70, donePct: 88 },
          { label: '2단계 안전 프롬프트 생성', startPct: 88, donePct: 98 },
        ]
      : [
          { label: '첫 화면 · 모바일 · AI 티 점검', startPct: 5, donePct: 38 },
          {
            label: scanMode === 'deep' ? '보안 헤더 · 시크릿 · GitHub 소스 점검' : '보안 헤더 · 시크릿 누수 점검',
            startPct: 38,
            donePct: 60,
          },
          { label: '중복 클릭 · 입력 예외 점검', startPct: 60, donePct: 84 },
          { label: '속도 · 다크모드 · 리포트 작성', startPct: 84, donePct: 98 },
        ]

  // Anchor to authoritative SSE progress, allowing a small smooth drift within the current step only
  const anchorPct = typeof livePct === 'number' ? Math.max(8, Math.min(97, livePct)) : 8
  const nextMilestone = rows.find((r) => anchorPct < r.donePct)?.donePct ?? 97
  const driftCap = Math.min(nextMilestone - 2, anchorPct + 6)
  const sinceAnchorSec = Math.max(0, (performance.now() - stageChangeTsRef.current) / 1000)
  const targetPct = Math.round(anchorPct + Math.max(0, driftCap - anchorPct) * (1 - Math.exp(-sinceAnchorSec / 2.2)))
  const pct = Math.max(maxPctRef.current, Math.min(97, targetPct))
  maxPctRef.current = pct

  const activeMascotIdx = Math.floor(elapsed / MASCOT_CYCLE_SEC) % MASCOT_CYCLE.length

  return (
    <div className="min-h-screen w-full flex flex-col bg-surface text-on-surface max-w-[1440px] mx-auto px-5 sm:px-8">
      <header className="w-full h-16 border-b border-hairline flex items-center justify-between gap-4">
        <img
          src="/logo.png"
          alt="anti-hero"
          className="h-10 sm:h-12 w-auto object-contain select-none"
        />
        {onCancel && (
          <button
            type="button"
            onClick={onCancel}
            className="min-h-[34px] px-3.5 py-1 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer keep-all"
          >
            ← 검문 취소
          </button>
        )}
      </header>

      <main className="flex-1 flex flex-col items-center justify-center py-8">
        <div className="w-full max-w-[560px] flex flex-col items-center">
          <div className="relative w-full max-w-[360px] h-[220px] sm:h-[260px] mb-4">
            {MASCOT_CYCLE.map((src, idx) => {
              const isActive = idx === activeMascotIdx
              return (
                <img
                  key={src}
                  src={src}
                  alt={isActive ? 'anti-hero 검사 중' : ''}
                  aria-hidden={!isActive}
                  className={`absolute inset-0 w-full h-full max-h-[260px] object-contain select-none transition-opacity duration-200 ${
                    isActive ? 'opacity-100' : 'opacity-0 pointer-events-none'
                  }`}
                />
              )
            })}
          </div>

          <span className="font-mono text-[11px] font-bold text-danger border border-danger px-2 py-0.5 mb-3 tracking-wider tabular-nums">
            死 · 404 검문 진행 중
          </span>

          <p className="font-mono text-xs sm:text-sm text-on-surface-muted mb-2 text-center truncate max-w-full">
            {targetUrl}
          </p>

          <h1 className="font-headline text-lg sm:text-[21px] font-bold text-on-surface keep-all text-center mb-2">
            {currentStep}
          </h1>

          <p className="font-body text-xs text-on-surface-muted text-center keep-all mb-7">
            {scanMode === 'deep'
              ? '배포 화면 실측과 GitHub 소스 정밀 대조를 함께 진행해 · 사이트 크기에 따라 최대 1분 정도 걸릴 수 있어.'
              : scanMode === 'repo'
              ? 'GitHub 소스에서 시크릿·위험 패턴·고아 파일을 점검하고 있어 · 레포 크기에 따라 20~40초 정도 걸릴 수 있어.'
              : '화면을 끝까지 불러와 버튼·입력·보안을 실측하는 중이야 · 사이트 크기에 따라 최대 1분 정도 걸릴 수 있어.'}
          </p>

          <div className="w-full mb-7">
            <div className="w-full flex items-center gap-4">
              <div
                className="flex-1 bg-track overflow-hidden h-[2px]"
                role="progressbar"
                aria-valuenow={pct}
                aria-valuemin={0}
                aria-valuemax={100}
              >
                <div
                  className="h-full bg-primary transition-[width] duration-200 ease-out"
                  style={{ width: `${pct}%` }}
                />
              </div>
              <span className="font-mono text-xs sm:text-[13px] text-on-surface-muted tabular-nums shrink-0">
                {elapsed.toFixed(1).padStart(4, '0')}s
              </span>
            </div>
            {elapsed >= 40 && (
              <p className="mt-2 font-body text-xs text-on-surface-dim text-center keep-all">
                외부 서버 응답 대기 중이야. 너무 오래 걸리면 우측 상단에서 취소할 수 있어.
              </p>
            )}
          </div>

          <ul className="w-full flex flex-col gap-3.5 border border-hairline bg-card rounded-xs p-5">
            {rows.map((r) => {
              const isDone = pct >= r.donePct
              const isRunning = !isDone && pct >= r.startPct
              return (
                <li key={r.label} className="flex items-center gap-3">
                  <span
                    className={`font-mono text-sm w-4 text-center shrink-0 ${
                      isDone
                        ? 'text-success'
                        : isRunning
                        ? 'text-primary'
                        : 'text-on-surface-dim'
                    }`}
                    aria-hidden="true"
                  >
                    {isDone ? '✓' : isRunning ? '●' : '○'}
                  </span>
                  <span
                    className={`font-body text-sm keep-all ${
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
        <p className="font-body text-xs text-on-surface-dim text-center keep-all">
          실제 공격 없이 읽기 전용 브라우저 점검만 수행해요 · 쓰기·결제 요청은 차단돼요.
        </p>
      </footer>
    </div>
  )
}
