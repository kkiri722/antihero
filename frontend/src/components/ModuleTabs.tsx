import { useState } from 'react'
import type { CheckFinding, ModulesResult, ScanResponse } from '../types/scan'

interface ModuleTabsProps {
  modules: ModulesResult
  slopScore: number
  result: ScanResponse
}

type ViewMode = 'vibe' | 'engineer'
type TabKey = 'crash' | 'leak' | 'bounce' | 'slop'

const VIBE_WHY: Record<string, string> = {
  'CR-01': '유저가 버튼을 빠르게 두 번만 눌러도 결제·주문 같은 쓰기 요청이 중복 전송돼.',
  'CR-02': '긴 글이나 특수문자를 넣는 순간 화면이 뻗거나 에러가 발생해.',
  'CR-03': '이미지나 링크 공유 썸네일이 깨져 있어서 첫인상부터 망가져.',
  'CR-04': '에러가 날 때 서버 내부 경로·DB 오류 문구가 그대로 노출돼.',
  'CR-05': '정상 값을 넣었는데도 버튼이 반응 없거나 NaN으로 계산이 깨져.',
  'LK-01': '화면을 열자마자 같은 API를 여러 번 호출해 서버비·한도가 낭비돼.',
  'LK-02': '이미지·번들이 너무 무거워 방문자가 늘면 트래픽 요금이 급증해.',
  'LK-03': '브라우저 소스에서 비밀 키나 원본 소스맵이 그대로 읽히는 상태야.',
  'LK-04': '서버 설정(.env)이나 .git 폴더가 웹 주소로 바로 열려 있어.',
  'LK-05': 'AI SDK 안전장치가 꺼져 있거나 SSR 데이터에 비밀 키가 묻어 나왔어.',
  'LK-06': '다른 사이트가 내 화면을 투명 프레임으로 덮어 클릭을 가로챌 수 있는 기본 보안 설정이 빠져 있어.',
  'BN-01': '모바일 화면에서 레이아웃이 옆으로 넘치거나 버튼이 너무 좁아 누르기 힘들어.',
  'BN-02': '접속하자마자 큰 팝업이 화면을 가려 유저가 닫기 전에 나가버려.',
  'BN-03': '느린 모바일 망에서 한참 동안 아무것도 안 보이는 백지가 떠.',
}

function FindingRow({
  item,
  isSlop,
  vibePlain,
  onZoom,
}: {
  item: CheckFinding
  isSlop: boolean
  vibePlain?: boolean
  onZoom: (shot: string) => void
}) {
  const badgeText = isSlop
    ? item.passed
      ? '양호'
      : '참고'
    : item.passed
    ? '통과'
    : item.severity === 'critical'
    ? '치명'
    : '경고'

  const badgeClass = isSlop
    ? 'text-on-surface-muted bg-surface border border-hairline'
    : item.passed
    ? 'text-success bg-success/10 border border-success/30'
    : item.severity === 'critical'
    ? 'text-danger bg-danger/10 border border-danger/35'
    : 'text-primary bg-primary/10 border border-primary/35'

  const isFailedCore = !item.passed && !isSlop
  const containerClass = isFailedCore
    ? `bg-card border border-hairline border-l-2 rounded-xs p-5 ${
        item.severity === 'critical' ? 'border-l-danger' : 'border-l-primary'
      }`
    : 'py-5'

  return (
    <article className={`${containerClass} flex flex-col sm:flex-row sm:items-center justify-between gap-6`}>
      <div className="flex flex-col gap-2.5 max-w-xl">
        <div className="flex items-center flex-wrap gap-2.5">
          <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-xs shrink-0 ${badgeClass}`}>
            {badgeText}
          </span>
          <span className="font-mono text-xs text-on-surface-dim">{item.code}</span>
          <h3 className="font-body text-base font-semibold text-on-surface keep-all">
            {item.title}
          </h3>
        </div>
        <p
          className={`font-body text-sm keep-all leading-relaxed ${
            isFailedCore ? 'text-on-surface/90 font-medium' : 'text-on-surface-muted'
          }`}
        >
          {vibePlain && !item.passed && VIBE_WHY[item.code] ? VIBE_WHY[item.code] : item.detail}
        </p>
        {vibePlain && !item.passed && VIBE_WHY[item.code] && (
          <p className="font-mono text-xs text-on-surface-muted/80 keep-all">{item.detail}</p>
        )}
        {item.evidence_selector && (
          <div className="pt-0.5">
            <code className="font-mono text-[13px] text-on-surface-dim bg-surface border border-hairline px-2 py-1 rounded-xs inline-block max-w-full overflow-x-auto">
              {item.evidence_selector}
            </code>
          </div>
        )}
      </div>

      {item.screenshot_b64 && (
        <button
          type="button"
          onClick={() => onZoom(item.screenshot_b64!)}
          className="w-full sm:w-44 shrink-0 border border-hairline rounded-xs overflow-hidden bg-surface cursor-pointer hover:border-primary transition-colors text-left"
          title="증거 스크린샷 확대"
        >
          <img
            src={item.screenshot_b64}
            alt={`${item.code} 증거 화면`}
            className="w-full h-24 object-cover"
          />
        </button>
      )}
    </article>
  )
}

export function ModuleTabs({ modules, slopScore, result }: ModuleTabsProps) {
  const [mode, setMode] = useState<ViewMode>('vibe')
  const [activeTab, setActiveTab] = useState<TabKey>('crash')
  const [showPassed, setShowPassed] = useState(false)
  const [showSlop, setShowSlop] = useState(false)
  const [zoomShot, setZoomShot] = useState<string | null>(null)

  const failCount = (items: CheckFinding[]) => items.filter((i) => !i.passed).length

  const coreItems = [...modules.crash, ...modules.leak, ...modules.bounce]
  const failedItems = coreItems
    .filter((i) => !i.passed)
    .sort((a, b) => (a.severity === 'critical' ? 0 : 1) - (b.severity === 'critical' ? 0 : 1))
  const passedItems = coreItems.filter((i) => i.passed)

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'crash', label: `진상 파괴 (${failCount(modules.crash)})` },
    { key: 'leak', label: `요금·보안 누수 (${failCount(modules.leak)})` },
    { key: 'bounce', label: `3초 이탈 (${failCount(modules.bounce)})` },
    { key: 'slop', label: `AI 티 (${slopScore}%)` },
  ]

  const downloadRawJson = () => {
    const blob = new Blob([JSON.stringify(result, null, 2)], { type: 'application/json' })
    const url = URL.createObjectURL(blob)
    const link = document.createElement('a')
    link.href = url
    link.download = 'anti-hero-report.json'
    link.click()
    URL.revokeObjectURL(url)
  }

  return (
    <section aria-label="세부 검문 결과" className="w-full flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-hairline pb-4">
        <div className="flex items-center flex-wrap gap-2">
          {result.detected_stack && result.detected_stack.length > 0 ? (
            result.detected_stack.map((tech) => (
              <span
                key={tech}
                className="font-mono text-xs text-on-surface-muted bg-card border border-hairline px-2 py-1 rounded-xs"
              >
                {tech}
              </span>
            ))
          ) : (
            <span className="font-mono text-xs text-on-surface-dim">세부 검문 리포트</span>
          )}
        </div>

        <div className="inline-flex border border-hairline rounded-xs bg-card self-start sm:self-auto">
          <button
            type="button"
            onClick={() => setMode('vibe')}
            className={`min-h-[38px] px-3 py-1.5 font-body text-xs font-medium cursor-pointer transition-colors keep-all ${
              mode === 'vibe' ? 'bg-primary text-on-primary font-bold' : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            바이브코더 모드
          </button>
          <button
            type="button"
            onClick={() => setMode('engineer')}
            className={`min-h-[38px] px-3 py-1.5 font-body text-xs font-medium cursor-pointer transition-colors keep-all ${
              mode === 'engineer'
                ? 'bg-primary text-on-primary font-bold'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            엔지니어 모드
          </button>
        </div>
      </div>

      {mode === 'vibe' ? (
        <div className="flex flex-col gap-8">
          <div className="flex flex-col gap-3">
            <div className="flex items-center justify-between">
              <h2 className="font-headline text-base font-bold text-on-surface keep-all tabular-nums">
                {failedItems.length > 0
                  ? `지금 고쳐야 할 결함 ${failedItems.length}건`
                  : '배포를 막는 핵심 결함이 없어.'}
              </h2>
            </div>

            {failedItems.length > 0 && (
              <div className="flex flex-col gap-3">
                {failedItems.map((item) => (
                  <FindingRow key={item.code} item={item} isSlop={false} vibePlain onZoom={setZoomShot} />
                ))}
              </div>
            )}
          </div>

          <div className="flex flex-col gap-3 pt-4 border-t border-hairline">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <h3 className="font-headline text-sm font-bold text-on-surface-muted keep-all tabular-nums">
                  통과한 항목 {passedItems.length}건
                </h3>
                <button
                  type="button"
                  onClick={() => setShowPassed((v) => !v)}
                  className="font-mono text-xs text-on-surface-dim hover:text-on-surface cursor-pointer underline underline-offset-4"
                >
                  {showPassed ? '상세 접기' : '상세 보기'}
                </button>
              </div>

              <button
                type="button"
                onClick={() => setShowSlop((v) => !v)}
                className="font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all tabular-nums underline underline-offset-4"
              >
                {showSlop ? `AI 티 참고 (${slopScore}%) 접기` : `AI 티 참고 (${slopScore}%) 보기`}
              </button>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {passedItems.map((item) => (
                <div
                  key={item.code}
                  className="flex items-center gap-2 bg-card/50 border border-hairline/70 px-3 py-2 rounded-xs"
                >
                  <span className="font-mono text-xs font-bold text-success shrink-0" aria-hidden="true">
                    ✓
                  </span>
                  <span className="font-body text-xs text-on-surface-muted keep-all truncate">
                    {item.title}
                  </span>
                </div>
              ))}
            </div>

            {showPassed && (
              <div className="flex flex-col divide-y divide-hairline border-t border-hairline mt-2">
                {passedItems.map((item) => (
                  <FindingRow key={item.code} item={item} isSlop={false} onZoom={setZoomShot} />
                ))}
              </div>
            )}
          </div>

          {showSlop && (
            <div className="flex flex-col divide-y divide-hairline border-t border-hairline">
              {modules.slop.map((item) => (
                <FindingRow key={item.code} item={item} isSlop onZoom={setZoomShot} />
              ))}
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col gap-6">
          <div className="flex flex-wrap items-center justify-between gap-4 bg-card border border-hairline rounded-xs px-4 py-3">
            <div className="flex flex-wrap items-center gap-4 font-mono text-xs text-on-surface-muted tabular-nums">
              <span>VIEWPORT: 1440×900 → 390×844</span>
              <span>DURATION: {result.duration_sec}s</span>
              <span>WRITES BLOCKED: {result.intercepted_writes_count}</span>
            </div>
            <button
              type="button"
              onClick={downloadRawJson}
              className="min-h-[36px] border border-hairline bg-surface px-3 py-1 rounded-xs font-mono text-xs text-on-surface hover:border-primary cursor-pointer"
            >
              Raw JSON 다운로드
            </button>
          </div>

          <div role="tablist" className="flex items-center gap-6 sm:gap-8 border-b border-hairline overflow-x-auto">
            {tabs.map((tab) => {
              const active = tab.key === activeTab
              return (
                <button
                  key={tab.key}
                  role="tab"
                  type="button"
                  aria-selected={active}
                  onClick={() => setActiveTab(tab.key)}
                  className={`min-h-[44px] pb-3 border-b-2 font-body text-[15px] font-semibold tabular-nums whitespace-nowrap cursor-pointer transition-colors ${
                    active
                      ? 'border-primary text-on-surface'
                      : 'border-transparent text-on-surface-muted hover:text-on-surface'
                  }`}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>

          <div role="tabpanel" className="flex flex-col divide-y divide-hairline">
            {modules[activeTab].map((item) => (
              <FindingRow
                key={item.code}
                item={item}
                isSlop={activeTab === 'slop'}
                onZoom={setZoomShot}
              />
            ))}
          </div>
        </div>
      )}

      {zoomShot && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomShot(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-4xl w-full border border-hairline bg-card p-2 rounded-xs">
            <img src={zoomShot} alt="확대된 증거 스크린샷" className="w-full h-auto max-h-[80vh] object-contain" />
          </div>
        </div>
      )}
    </section>
  )
}
