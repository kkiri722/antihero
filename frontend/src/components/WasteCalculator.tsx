import { useState } from 'react'
import type { WasteEstimate } from '../types/scan'

interface WasteCalculatorProps {
  waste: WasteEstimate
  hasUnlimitedLlmRisk?: boolean
}

export function WasteCalculator({ waste, hasUnlimitedLlmRisk = false }: WasteCalculatorProps) {
  const [dailyVisitors, setDailyVisitors] = useState(1000)

  const monthlyVisitors = dailyVisitors * 30
  const monthlyExtraApi = Math.round((waste.extra_api_calls / 1000) * monthlyVisitors)
  const monthlyWasteGb = (waste.wasted_bandwidth_gb / 1000) * monthlyVisitors

  return (
    <section
      aria-label="트래픽 및 API 누수 계산기"
      className="w-full bg-card border border-hairline rounded-xs p-5 flex flex-col gap-4"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="font-headline text-sm font-bold text-on-surface keep-all">
          트래픽·API 누수 계산기
        </span>
        <span className="font-mono text-xs px-2.5 py-1 rounded-xs bg-surface border border-hairline text-primary tabular-nums">
          일 방문자 {dailyVisitors.toLocaleString()}명 · 월 {monthlyVisitors.toLocaleString()}명
        </span>
      </div>

      <div className="flex flex-col gap-1.5">
        <input
          type="range"
          min={100}
          max={10000}
          step={100}
          value={dailyVisitors}
          onChange={(e) => setDailyVisitors(Number(e.target.value))}
          aria-label="일일 방문자 수"
          className="w-full accent-primary cursor-pointer"
        />
        <div className="flex justify-between font-mono text-[11px] text-on-surface-dim tabular-nums">
          <span>100명</span>
          <span>1,000명</span>
          <span>5,000명</span>
          <span>10,000명</span>
        </div>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
        <div className="bg-surface border border-hairline rounded-xs px-4 py-3 flex flex-col gap-1">
          <span className="font-body text-xs text-on-surface-muted keep-all">월 초과 API 호출</span>
          <span className="font-mono text-base font-bold text-on-surface tabular-nums">
            {hasUnlimitedLlmRisk && monthlyExtraApi === 0
              ? '무인증 LLM — 봇 공격 시 상한 없음'
              : `+${monthlyExtraApi.toLocaleString()}회`}
          </span>
        </div>

        <div className="bg-surface border border-hairline rounded-xs px-4 py-3 flex flex-col gap-1">
          <span className="font-body text-xs text-on-surface-muted keep-all">월 낭비 트래픽</span>
          <span className="font-mono text-base font-bold text-on-surface tabular-nums">
            {waste.wasted_bandwidth_gb > 0 ? `${monthlyWasteGb.toFixed(1)} GB` : '정상 범위'}
          </span>
        </div>
      </div>
    </section>
  )
}
