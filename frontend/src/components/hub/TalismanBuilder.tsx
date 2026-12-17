import { useMemo, useState } from 'react'
import {
  DEFAULT_TALISMAN_CONFIG,
  FORMAT_OPTIONS,
  GUARD_OPTIONS,
  MOOD_OPTIONS,
  PURPOSE_OPTIONS,
} from '../../data/talismanRules'
import type { TalismanConfig, TalismanGuardId, TalismanPreset } from '../../types/hub'
import { compileTalismanPrompt } from '../../utils/compileTalismanPrompt'
import { PresetBar } from './PresetBar'
import { PromptPreviewPane } from './PromptPreviewPane'

export function TalismanBuilder() {
  const [config, setConfig] = useState<TalismanConfig>(DEFAULT_TALISMAN_CONFIG)

  const compiledPrompt = useMemo(() => compileTalismanPrompt(config), [config])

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

  return (
    <section
      aria-label="비기닝 부적 조합기"
      className="w-full max-w-[1160px] mx-auto pt-4 pb-20 flex flex-col gap-6"
    >
      <div className="bg-card border border-hairline rounded-xs p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="/mascot/basic.webp"
            alt="사공사자 마스코트"
            className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0 select-none"
          />
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs bg-primary/15 border border-primary/40 text-primary">
                START HUB
              </span>
              <h1 className="font-headline text-xl sm:text-2xl font-bold text-on-surface keep-all">
                비기닝 부적 조합기
              </h1>
            </div>
            <p className="font-body text-sm text-on-surface-muted keep-all leading-relaxed">
              &ldquo;대충 만들어서 나 야근시키지 말고, 이 부적부터 앞에 붙이고 AI한테 시켜.&rdquo;
            </p>
          </div>
        </div>
      </div>

      <PresetBar config={config} onSelectPreset={handleSelectPreset} />

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
        <div className="lg:col-span-7 flex flex-col gap-6">
          {/* 1. 서비스 목적 */}
          <div className="bg-card border border-hairline rounded-xs p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface keep-all">
                1. 서비스 목적
              </h2>
              <span className="font-mono text-[11px] text-on-surface-dim">단일 선택</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {PURPOSE_OPTIONS.map((opt) => {
                const active = config.purpose === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, purpose: opt.id }))}
                    aria-pressed={active}
                    className={`min-h-[48px] p-3.5 rounded-xs border text-left transition-colors cursor-pointer flex flex-col gap-1 ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-hairline bg-surface hover:border-input-border'
                    }`}
                  >
                    <span
                      className={`font-headline text-sm font-bold keep-all ${
                        active ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span className="font-body text-xs text-on-surface-muted keep-all">
                      {opt.summary}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 2. AI 티 벗기기 무드 */}
          <div className="bg-card border border-hairline rounded-xs p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface keep-all">
                2. AI 티 벗기기 무드 스킨
              </h2>
              <span className="font-mono text-[11px] text-on-surface-dim">단일 선택</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {MOOD_OPTIONS.map((opt) => {
                const active = config.mood === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, mood: opt.id }))}
                    aria-pressed={active}
                    className={`min-h-[48px] p-3.5 rounded-xs border text-left transition-colors cursor-pointer flex flex-col gap-1 ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-hairline bg-surface hover:border-input-border'
                    }`}
                  >
                    <span
                      className={`font-headline text-sm font-bold keep-all ${
                        active ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span className="font-body text-xs text-on-surface-muted keep-all">
                      {opt.summary}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-dim pt-0.5 truncate">
                      {opt.paletteHint}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 3. 사공사자 방어 부적 */}
          <div className="bg-card border border-hairline rounded-xs p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface keep-all">
                3. 사공사자 방어 부적 ({config.talismans.length}/{GUARD_OPTIONS.length})
              </h2>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={selectAllGuards}
                  className="min-h-[36px] px-2.5 py-1 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all"
                >
                  전체 켜기
                </button>
                <button
                  type="button"
                  onClick={clearGuards}
                  className="min-h-[36px] px-2.5 py-1 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all"
                >
                  전체 끄기
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {GUARD_OPTIONS.map((guard) => {
                const active = config.talismans.includes(guard.id)
                return (
                  <button
                    key={guard.id}
                    type="button"
                    onClick={() => toggleGuard(guard.id)}
                    aria-pressed={active}
                    className={`min-h-[56px] p-3.5 rounded-xs border text-left transition-colors cursor-pointer flex flex-col gap-2 ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-hairline bg-surface hover:border-input-border'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span
                        className={`font-headline text-sm font-bold keep-all ${
                          active ? 'text-primary' : 'text-on-surface'
                        }`}
                      >
                        {active ? '☑ ' : '☐ '}
                        {guard.label}
                      </span>
                    </div>
                    <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                      {guard.summary}
                    </p>
                    <div className="flex flex-wrap gap-1">
                      {guard.codes.map((code) => (
                        <span
                          key={code}
                          className="font-mono text-[10px] px-1.5 py-0.5 rounded-xs bg-card border border-hairline text-on-surface-dim"
                        >
                          {code}
                        </span>
                      ))}
                    </div>
                  </button>
                )
              })}
            </div>
          </div>

          {/* 4. AI 툴 출력 포맷 */}
          <div className="bg-card border border-hairline rounded-xs p-4 sm:p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2">
              <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface keep-all">
                4. AI 툴 출력 포맷
              </h2>
              <span className="font-mono text-[11px] text-on-surface-dim">단일 선택</span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {FORMAT_OPTIONS.map((opt) => {
                const active = config.format === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    onClick={() => setConfig((prev) => ({ ...prev, format: opt.id }))}
                    aria-pressed={active}
                    className={`min-h-[52px] p-3.5 rounded-xs border text-left transition-colors cursor-pointer flex flex-col gap-1 ${
                      active
                        ? 'border-primary bg-primary/10'
                        : 'border-hairline bg-surface hover:border-input-border'
                    }`}
                  >
                    <span
                      className={`font-headline text-sm font-bold keep-all ${
                        active ? 'text-primary' : 'text-on-surface'
                      }`}
                    >
                      {opt.label}
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-dim">
                      {opt.targetTools}
                    </span>
                    <span className="font-body text-xs text-on-surface-muted keep-all pt-0.5">
                      {opt.summary}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>

        <div className="lg:col-span-5">
          <PromptPreviewPane
            compiledPrompt={compiledPrompt}
            userRequest={config.userRequest}
            onChangeUserRequest={(value) =>
              setConfig((prev) => ({ ...prev, userRequest: value }))
            }
          />
        </div>
      </div>
    </section>
  )
}
