import { useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_TALISMAN_CONFIG,
  FORMAT_OPTIONS,
  GUARD_OPTIONS,
  MOOD_OPTIONS,
  PURPOSE_OPTIONS,
} from '../../data/talismanRules'
import type { TalismanConfig, TalismanGuardId, TalismanMood, TalismanPreset } from '../../types/hub'
import { copyTextToClipboard } from '../../utils/clipboard'
import { compileTalismanPrompt } from '../../utils/compileTalismanPrompt'
import { PresetBar } from './PresetBar'
import { PromptPreviewPane } from './PromptPreviewPane'

const MOOD_SWATCHES: Record<TalismanMood, [string, string, string]> = {
  toss_clean: ['#FFFFFF', '#F4F5F7', '#2563EB'],
  linear_dark: ['#0B0D10', '#14171D', '#38BDF8'],
  editorial: ['#FAF9F6', '#D6D3CD', '#111111'],
  terminal: ['#080808', '#F5C542', '#4ADE80'],
  warm_natural: ['#FAF8F5', '#E6E1D8', '#8C5E3C'],
}

export function TalismanBuilder() {
  const [config, setConfig] = useState<TalismanConfig>(DEFAULT_TALISMAN_CONFIG)
  const [previewOpen, setPreviewOpen] = useState(false)
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [downloadFeedback, setDownloadFeedback] = useState(false)

  const compiledPrompt = useMemo(() => compileTalismanPrompt(config), [config])
  const lineCount = compiledPrompt.split('\n').length
  const charCount = compiledPrompt.length

  useEffect(() => {
    if (copyFeedback === 'idle') return
    const timer = window.setTimeout(() => setCopyFeedback('idle'), 2400)
    return () => window.clearTimeout(timer)
  }, [copyFeedback])

  useEffect(() => {
    if (!downloadFeedback) return
    const timer = window.setTimeout(() => setDownloadFeedback(false), 2400)
    return () => window.clearTimeout(timer)
  }, [downloadFeedback])

  const handleSelectPreset = (preset: TalismanPreset) => {
    setConfig((prev) => ({
      ...preset.config,
      userRequest: prev.userRequest,
    }))
  }

  const toggleGuard = (id: TalismanGuardId) => {
    setConfig((prev) => {
      const exists = prev.talismans.includes(id)
      const next = exists
        ? prev.talismans.filter((item) => item !== id)
        : [...prev.talismans, id]
      return { ...prev, talismans: next }
    })
  }

  const selectAllGuards = () => {
    setConfig((prev) => ({
      ...prev,
      talismans: GUARD_OPTIONS.map((g) => g.id),
    }))
  }

  const clearGuards = () => {
    setConfig((prev) => ({
      ...prev,
      talismans: [],
    }))
  }

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(compiledPrompt)
    setCopyFeedback(ok ? 'copied' : 'failed')
  }

  const handleDownloadAgentsMd = () => {
    const blob = new Blob([compiledPrompt], { type: 'text/markdown;charset=utf-8' })
    const url = URL.createObjectURL(blob)
    const anchor = document.createElement('a')
    anchor.href = url
    anchor.download = 'AGENTS.md'
    document.body.appendChild(anchor)
    anchor.click()
    document.body.removeChild(anchor)
    URL.revokeObjectURL(url)
    setDownloadFeedback(true)
  }

  return (
    <section
      aria-label="비기닝 부적 조합기"
      className="w-full max-w-[1040px] mx-auto pt-6 pb-20 flex flex-col gap-7"
    >
      {/* Page Intro Header */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-5 border-b border-hairline">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 bg-card border border-hairline flex items-center justify-center p-1.5">
            <img
              src="/mascot/basic.webp"
              alt="사공사자 마스코트"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-headline text-xl sm:text-2xl font-bold text-on-surface keep-all tracking-tight">
                비기닝 부적 조합기
              </h1>
              <span className="font-mono text-[11px] font-bold text-danger border border-danger px-2 py-0.5 tabular-nums">
                封 · 사전 봉인
              </span>
            </div>
            <p className="font-body text-xs sm:text-sm text-on-surface-muted keep-all">
              &ldquo;대충 만들어서 나 야근시키지 말고, 이 부적부터 앞에 붙이고 AI한테 시켜.&rdquo;
            </p>
          </div>
        </div>

        <button
          type="button"
          onClick={() => void handleCopy()}
          className="min-h-[42px] px-5 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-[13px] font-bold hover:bg-on-surface transition-colors cursor-pointer shrink-0 keep-all"
        >
          {copyFeedback === 'copied'
            ? '✓ 복사 완료'
            : copyFeedback === 'failed'
            ? '복사 실패'
            : '조합된 부적 프롬프트 복사'}
        </button>
      </div>

      <PresetBar config={config} onSelectPreset={handleSelectPreset} />

      {/* 1. 서비스 목적 */}
      <div className="flex flex-col gap-2.5">
        <h2 className="font-body text-xs font-medium text-on-surface-muted keep-all">
          서비스 목적
        </h2>
        <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="서비스 목적">
          {PURPOSE_OPTIONS.map((opt) => {
            const active = config.purpose === opt.id
            return (
              <button
                key={opt.id}
                type="button"
                role="radio"
                aria-checked={active}
                onClick={() => setConfig((prev) => ({ ...prev, purpose: opt.id }))}
                className={`min-h-[36px] px-4 py-1.5 rounded-xs font-body text-xs sm:text-[13px] transition-colors cursor-pointer keep-all ${
                  active
                    ? 'bg-primary text-on-primary font-bold'
                    : 'border border-hairline bg-card text-on-surface-muted hover:text-on-surface hover:border-input-border'
                }`}
              >
                {opt.label}
              </button>
            )
          })}
        </div>
      </div>

      {/* 2. 디자인 무드 (Hairline-divided unified block) */}
      <div className="flex flex-col gap-2.5">
        <h2 className="font-body text-xs font-medium text-on-surface-muted keep-all">
          디자인 무드
        </h2>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 border border-hairline bg-card rounded-xs">
          {MOOD_OPTIONS.map((opt) => {
            const active = config.mood === opt.id
            const [c1, c2, c3] = MOOD_SWATCHES[opt.id]
            return (
              <button
                key={opt.id}
                type="button"
                onClick={() => setConfig((prev) => ({ ...prev, mood: opt.id }))}
                aria-pressed={active}
                className={`p-4 text-left transition-colors cursor-pointer flex flex-col gap-1.5 border-b border-r border-hairline ${
                  active
                    ? 'bg-surface border-b-2 border-b-primary'
                    : 'hover:bg-surface/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span
                    className={`font-headline text-sm font-bold keep-all ${
                      active ? 'text-primary' : 'text-on-surface'
                    }`}
                  >
                    {opt.label}
                  </span>
                  <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                    <span
                      className="w-2.5 h-2.5 rounded-none border border-white/15"
                      style={{ backgroundColor: c1 }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-none border border-white/15"
                      style={{ backgroundColor: c2 }}
                    />
                    <span
                      className="w-2.5 h-2.5 rounded-none border border-white/15"
                      style={{ backgroundColor: c3 }}
                    />
                  </span>
                </div>
                <span className="font-body text-xs leading-snug text-on-surface-muted keep-all">
                  {opt.summary}
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 3. 방어 부적 (2-Column Grid with Talisman Corner Registration Marks & Sharp Rectangular Switches) */}
      <div className="flex flex-col gap-3">
        <div className="flex items-center justify-between gap-2">
          <h2 className="font-body text-xs font-medium text-on-surface keep-all tabular-nums">
            방어 부적 ({config.talismans.length}/{GUARD_OPTIONS.length})
          </h2>
          <div className="flex items-center gap-3 font-mono text-xs text-on-surface-dim">
            <button
              type="button"
              onClick={selectAllGuards}
              className="hover:text-on-surface transition-colors cursor-pointer keep-all"
            >
              전체 켜기
            </button>
            <span aria-hidden="true">·</span>
            <button
              type="button"
              onClick={clearGuards}
              className="hover:text-on-surface transition-colors cursor-pointer keep-all"
            >
              전체 끄기
            </button>
          </div>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {GUARD_OPTIONS.map((guard) => {
            const active = config.talismans.includes(guard.id)
            return (
              <button
                key={guard.id}
                type="button"
                role="switch"
                aria-checked={active}
                onClick={() => toggleGuard(guard.id)}
                className={`relative p-4 rounded-xs border border-hairline text-left transition-colors cursor-pointer flex items-center justify-between gap-4 ${
                  active
                    ? 'bg-card hover:border-input-border'
                    : 'bg-surface hover:border-input-border'
                }`}
              >
                {active && (
                  <span
                    className="pointer-events-none absolute top-0 left-0 w-2 h-2 border-t border-l border-danger"
                    aria-hidden="true"
                  />
                )}
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span
                      className={`font-headline text-sm font-bold keep-all ${
                        active ? 'text-on-surface' : 'text-on-surface-muted'
                      }`}
                    >
                      {guard.label}
                    </span>
                    <span
                      className={`font-mono text-[11px] tabular-nums ${
                        active ? 'text-danger' : 'text-on-surface-dim'
                      }`}
                    >
                      {guard.codes.join(' · ')}
                    </span>
                  </div>
                  <p
                    className={`font-body text-xs keep-all leading-snug ${
                      active ? 'text-on-surface-muted' : 'text-on-surface-dim'
                    }`}
                  >
                    {guard.summary}
                  </p>
                </div>

                <span
                  aria-hidden="true"
                  className={`w-10 h-5 rounded-xs relative transition-colors shrink-0 ${
                    active ? 'bg-primary' : 'bg-hairline'
                  }`}
                >
                  <span
                    className={`block w-4 h-4 rounded-none transition-all absolute top-0.5 ${
                      active ? 'right-0.5 bg-on-primary' : 'left-0.5 bg-on-surface-dim'
                    }`}
                  />
                </span>
              </button>
            )
          })}
        </div>
      </div>

      {/* 4. 만들고 싶은 기능 한 줄 + 하단 출력/미리보기 액션 */}
      <div className="pt-5 border-t border-hairline flex flex-col gap-4">
        <div className="flex flex-col gap-1.5">
          <label
            htmlFor="talisman-user-request"
            className="font-body text-xs font-medium text-on-surface-muted keep-all"
          >
            만들고 싶은 기능 한 줄 (선택)
          </label>
          <input
            id="talisman-user-request"
            type="text"
            value={config.userRequest}
            onChange={(e) => setConfig((prev) => ({ ...prev, userRequest: e.target.value }))}
            placeholder="예: 반려견 산책 매칭 구독 SaaS MVP — 카카오 로그인 + 월 9,900원 구독 결제"
            className="w-full bg-input-surface border border-hairline rounded-xs px-3.5 py-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none focus:border-primary"
          />
        </div>

        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="flex items-center gap-3 flex-wrap">
            <div
              role="radiogroup"
              aria-label="출력 형식"
              className="inline-flex items-center bg-card border border-hairline rounded-xs p-0.5"
            >
              {FORMAT_OPTIONS.map((opt) => {
                const active = config.format === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => setConfig((prev) => ({ ...prev, format: opt.id }))}
                    className={`px-2.5 py-1 rounded-xs font-mono text-xs font-bold transition-colors cursor-pointer keep-all ${
                      active
                        ? 'bg-primary text-on-primary'
                        : 'text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {opt.id === 'fullstack' ? '전체' : '압축'}
                  </button>
                )
              })}
            </div>

            <button
              type="button"
              onClick={() => setPreviewOpen(true)}
              className="min-h-[36px] px-3 py-1 rounded-xs border border-hairline bg-card font-mono text-xs text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer tabular-nums"
            >
              부적 미리보기 ({lineCount}L · {charCount.toLocaleString()}C)
            </button>
          </div>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={handleDownloadAgentsMd}
              className="min-h-[40px] px-4 py-2 rounded-xs border border-hairline bg-card font-headline text-xs sm:text-sm font-bold text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer keep-all"
            >
              {downloadFeedback ? '✓ 저장됨' : 'AGENTS.md 저장'}
            </button>
            <button
              type="button"
              onClick={() => void handleCopy()}
              className="min-h-[40px] px-5 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all"
            >
              {copyFeedback === 'copied'
                ? '✓ 복사 완료'
                : copyFeedback === 'failed'
                ? '복사 실패 (미리보기 확인)'
                : '부적 프롬프트 복사'}
            </button>
          </div>
        </div>
      </div>

      <PromptPreviewPane
        isOpen={previewOpen}
        onClose={() => setPreviewOpen(false)}
        compiledPrompt={compiledPrompt}
        format={config.format}
        onChangeFormat={(format) => setConfig((prev) => ({ ...prev, format }))}
        onDownload={handleDownloadAgentsMd}
      />
    </section>
  )
}
