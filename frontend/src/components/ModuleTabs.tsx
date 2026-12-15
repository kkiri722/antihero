import { useState } from 'react'
import type { CheckFinding, ModulesResult } from '../types/scan'

interface ModuleTabsProps {
  modules: ModulesResult
  slopScore: number
}

type TabKey = 'crash' | 'leak' | 'bounce' | 'slop'

export function ModuleTabs({ modules, slopScore }: ModuleTabsProps) {
  const [activeTab, setActiveTab] = useState<TabKey>('crash')
  const [zoomShot, setZoomShot] = useState<string | null>(null)

  const failCount = (items: CheckFinding[]) => items.filter((i) => !i.passed).length

  const tabs: { key: TabKey; label: string }[] = [
    { key: 'crash', label: `진상 파괴 (${failCount(modules.crash)})` },
    { key: 'leak', label: `요금 누수 (${failCount(modules.leak)})` },
    { key: 'bounce', label: `3초 이탈 (${failCount(modules.bounce)})` },
    { key: 'slop', label: `AI 티 (${slopScore}%)` },
  ]

  const currentItems = modules[activeTab]

  return (
    <section aria-label="세부 검문 결과" className="w-full flex flex-col gap-6">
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
        {currentItems.map((item) => {
          const badgeText =
            activeTab === 'slop'
              ? item.passed
                ? '양호'
                : '참고'
              : item.passed
              ? '통과'
              : '실패'
          const badgeClass =
            activeTab === 'slop'
              ? 'text-on-surface-muted'
              : item.passed
              ? 'text-success'
              : 'text-danger'

          return (
            <article
              key={item.code}
              className="py-6 flex flex-col sm:flex-row sm:items-center justify-between gap-6"
            >
              <div className="flex flex-col gap-2 max-w-lg">
                <div className="flex items-center gap-3">
                  <span className={`font-mono text-[13px] font-medium shrink-0 ${badgeClass}`}>
                    {badgeText}
                  </span>
                  <span className="font-mono text-xs text-on-surface-dim">{item.code}</span>
                  <h2 className="font-body text-base font-semibold text-on-surface keep-all">
                    {item.title}
                  </h2>
                </div>
                <p className="font-body text-sm text-on-surface-muted keep-all leading-relaxed">
                  {item.detail}
                </p>
                {item.evidence_selector && (
                  <div className="pt-1">
                    <code className="font-mono text-[13px] text-on-surface-dim bg-card border border-hairline px-2 py-1 rounded-xs inline-block max-w-full overflow-x-auto">
                      {item.evidence_selector}
                    </code>
                  </div>
                )}
              </div>

              {item.screenshot_b64 && (
                <button
                  type="button"
                  onClick={() => setZoomShot(item.screenshot_b64 || null)}
                  className="w-full sm:w-44 shrink-0 border border-hairline rounded-xs overflow-hidden bg-card cursor-pointer hover:border-primary transition-colors text-left"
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
        })}
      </div>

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
