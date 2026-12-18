import { useEffect, useMemo, useState } from 'react'
import {
  DEFAULT_TALISMAN_CONFIG,
  FORMAT_OPTIONS,
  GUARD_OPTIONS,
  MOOD_OPTIONS,
  PURPOSE_OPTIONS,
  STACK_OPTIONS,
} from '../../data/talismanRules'
import type { TalismanConfig, TalismanGuardId } from '../../types/hub'
import { compileTalismanPrompt } from '../../utils/compileTalismanPrompt'
import { PromptPreviewPane } from './PromptPreviewPane'
import { MOOD_SWATCHES, SitePreviewMock } from './SitePreviewMock'

type WizardStep = 1 | 2 | 3 | 4 | 5 | 6

const STEP_ITEMS: ReadonlyArray<{ step: WizardStep; shortLabel: string }> = [
  { step: 1, shortLabel: '목적' },
  { step: 2, shortLabel: '스택' },
  { step: 3, shortLabel: '무드' },
  { step: 4, shortLabel: '방어 규칙' },
  { step: 5, shortLabel: '포맷·요청' },
  { step: 6, shortLabel: '완성' },
]

const NEXT_LABEL: Record<Exclude<WizardStep, 6>, string> = {
  1: '확인, 다음 (스택) →',
  2: '확인, 다음 (무드) →',
  3: '확인, 다음 (방어 규칙) →',
  4: '확인, 다음 (포맷·요청) →',
  5: '시작 프롬프트 뽑기 →',
}

interface StepGuide {
  mascot: string
  question: string
  hint: string
  wide?: boolean
}

const STEP_GUIDE: Record<WizardStep, StepGuide> = {
  1: {
    mascot: '/mascot/guess.webp',
    question: '뭐 만들 거야?',
    hint: '목적 고르면 추천 방어 규칙까지 내가 깔아줄게.',
  },
  2: {
    mascot: '/mascot/guess.webp',
    question: '어떤 스택으로 짤 건데?',
    hint: '알려줘야 AI가 구버전 방식 안 써.',
  },
  3: {
    mascot: '/mascot/guess.webp',
    question: '어떤 느낌으로 갈래?',
    hint: '보라 그라데이션 양산형은 내가 질색이야.',
  },
  4: {
    mascot: '/mascot/guess.webp',
    question: '뭐부터 막아둘까?',
    hint: '필요한 건 미리 켜놨어. 빼고 싶은 것만 꺼.',
  },
  5: {
    mascot: '/mascot/guess.webp',
    question: '어디에 붙여넣을 거야?',
    hint: '만들 기능 한 줄 적으면 같이 합쳐줄게.',
  },
  6: {
    mascot: '/mascot/angel.webp',
    question: '다 됐다. 가져가.',
    hint: 'AI 첫 마디에 붙이면 내 검문소 와도 안 터져.',
    wide: true,
  },
}

function GuideBubble({ step, guide }: { step: WizardStep; guide: StepGuide }) {
  return (
    <div className="flex flex-col items-center gap-4">
      <div className="relative w-full bg-card border border-primary/60 rounded-xs px-4 py-3.5">
        <span className="font-mono text-[11px] font-bold text-primary tabular-nums">
          STEP {step} / 6
        </span>
        <p className="font-headline text-lg sm:text-xl font-bold text-on-surface keep-all mt-1">
          {guide.question}
        </p>
        <p className="font-body text-xs sm:text-[13px] text-on-surface-muted keep-all leading-relaxed mt-1">
          {guide.hint}
        </p>
        <span
          aria-hidden="true"
          className="absolute left-1/2 -bottom-[7px] -translate-x-1/2 w-3 h-3 rotate-45 bg-card border-r border-b border-primary/60"
        />
      </div>
      <img
        key={guide.mascot}
        src={guide.mascot}
        alt="사공사자 안내"
        className={`w-[190px] sm:w-[230px] lg:w-[260px] aspect-[293/320] object-cover select-none ${
          guide.wide
            ? '[mask-image:linear-gradient(to_right,transparent,black_14%,black_86%,transparent)]'
            : ''
        }`}
      />
    </div>
  )
}

export function TalismanBuilder() {
  const [step, setStep] = useState<WizardStep>(1)
  const [config, setConfig] = useState<TalismanConfig>(DEFAULT_TALISMAN_CONFIG)
  const [downloadFeedback, setDownloadFeedback] = useState(false)

  useEffect(() => {
    for (const src of ['/mascot/guess.webp', '/mascot/angel.webp']) {
      const img = new Image()
      img.src = src
    }
  }, [])

  useEffect(() => {
    if (!downloadFeedback) return
    const timer = window.setTimeout(() => setDownloadFeedback(false), 2400)
    return () => window.clearTimeout(timer)
  }, [downloadFeedback])

  const compiledPrompt = useMemo(() => compileTalismanPrompt(config), [config])
  const guide = STEP_GUIDE[step]

  const currentPurpose = PURPOSE_OPTIONS.find((p) => p.id === config.purpose) ?? PURPOSE_OPTIONS[0]
  const currentStack = STACK_OPTIONS.find((s) => s.id === config.stack) ?? STACK_OPTIONS[0]
  const currentMood = MOOD_OPTIONS.find((m) => m.id === config.mood) ?? MOOD_OPTIONS[0]
  const currentFormat = FORMAT_OPTIONS.find((f) => f.id === config.format) ?? FORMAT_OPTIONS[0]

  const handleSelectPurpose = (opt: (typeof PURPOSE_OPTIONS)[number]) => {
    setConfig((prev) => ({
      ...prev,
      purpose: opt.id,
      talismans: [...opt.recommendedGuards],
    }))
  }

  const handleSelectStack = (stackId: TalismanConfig['stack']) => {
    setConfig((prev) => ({ ...prev, stack: stackId }))
  }

  const handleSelectMood = (moodId: TalismanConfig['mood']) => {
    setConfig((prev) => ({ ...prev, mood: moodId }))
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

  const handleResetWizard = () => {
    setStep(1)
  }

  return (
    <section
      aria-label="시작 프롬프트"
      className="w-full max-w-[1240px] mx-auto pt-6 pb-20 flex flex-col gap-6"
    >
      {/* Clean Header + 6-Step Stepper */}
      <div className="flex flex-col gap-4 pb-5 border-b border-hairline">
        <h1 className="font-headline text-xl sm:text-2xl font-bold text-on-surface keep-all tracking-tight">
          AI 시작 프롬프트 생성기
        </h1>

        <nav
          aria-label="프롬프트 작성 단계"
          className="grid grid-cols-3 sm:grid-cols-6 gap-1.5"
        >
          {STEP_ITEMS.map((item) => {
            const isCurrent = step === item.step
            const isPassed = item.step < step
            return (
              <button
                key={item.step}
                type="button"
                onClick={() => setStep(item.step)}
                aria-current={isCurrent ? 'step' : undefined}
                className={`min-h-[38px] px-2.5 py-1.5 rounded-xs border text-left transition-colors cursor-pointer flex items-center gap-1.5 ${
                  isCurrent
                    ? 'border-primary bg-primary text-on-primary font-bold'
                    : isPassed
                    ? 'border-hairline bg-card text-on-surface hover:border-input-border'
                    : 'border-hairline/70 bg-surface text-on-surface-muted hover:text-on-surface hover:border-hairline'
                }`}
              >
                <span className="font-mono text-[11px] tabular-nums shrink-0">
                  {isPassed ? '✓' : `${item.step}.`}
                </span>
                <span className="font-body text-xs truncate keep-all">{item.shortLabel}</span>
              </button>
            )
          })}
        </nav>
      </div>

      {/* Steps 1-5: 3-Column Layout (Left Guide | Center Choices | Right Preview) */}
      {step < 6 ? (
        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_300px] gap-6 lg:gap-8 items-start">
          {/* Left: Large 404사자 + Speech Bubble */}
          <div className="lg:sticky lg:top-24">
            <GuideBubble step={step} guide={guide} />
          </div>

          {/* Center: Step Choices */}
          <div className="min-w-0 flex flex-col gap-5">
            <div className="flex items-center justify-between gap-3">
              {step > 1 ? (
                <button
                  type="button"
                  onClick={() => setStep((step - 1) as WizardStep)}
                  className="min-h-[40px] px-4 py-2 rounded-xs border border-hairline bg-card font-body text-xs sm:text-sm text-on-surface-muted hover:text-on-surface cursor-pointer keep-all"
                >
                  ← 이전
                </button>
              ) : (
                <span />
              )}
              <button
                type="button"
                onClick={() => setStep((step + 1) as WizardStep)}
                className="min-h-[44px] px-6 py-2.5 rounded-xs bg-primary text-on-primary font-headline text-sm sm:text-base font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all shadow-[0_0_0_1px_rgba(245,197,66,0.35)]"
              >
                {NEXT_LABEL[step as Exclude<WizardStep, 6>]}
              </button>
            </div>

            {step === 1 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {PURPOSE_OPTIONS.map((opt) => {
                  const active = config.purpose === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectPurpose(opt)}
                      className={`p-4 rounded-xs border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 min-h-[92px] ${
                        active
                          ? 'border-primary bg-primary/10'
                          : 'border-hairline bg-card hover:border-input-border hover:bg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-headline text-sm sm:text-base font-bold keep-all ${
                            active ? 'text-primary' : 'text-on-surface'
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span className="font-mono text-xs font-bold text-primary">
                          {active ? '✓' : ''}
                        </span>
                      </div>
                      <p className="font-body text-xs text-on-surface-muted keep-all leading-snug">
                        {opt.summary}
                      </p>
                    </button>
                  )
                })}
              </div>
            )}

            {step === 2 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {STACK_OPTIONS.map((opt) => {
                  const active = config.stack === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectStack(opt.id)}
                      className={`p-4 rounded-xs border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2 min-h-[92px] ${
                        active
                          ? 'border-primary bg-primary/10'
                          : 'border-hairline bg-card hover:border-input-border hover:bg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-headline text-sm sm:text-base font-bold keep-all ${
                            active ? 'text-primary' : 'text-on-surface'
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span className="font-mono text-xs font-bold text-primary">
                          {active ? '✓' : ''}
                        </span>
                      </div>
                      <p className="font-body text-xs text-on-surface-muted keep-all leading-snug">
                        {opt.summary}
                      </p>
                    </button>
                  )
                })}
              </div>
            )}

            {step === 3 && (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                {MOOD_OPTIONS.map((opt) => {
                  const active = config.mood === opt.id
                  const [c1, c2, c3] = MOOD_SWATCHES[opt.id]
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => handleSelectMood(opt.id)}
                      className={`p-4 rounded-xs border text-left transition-colors cursor-pointer flex flex-col justify-between gap-2.5 min-h-[96px] ${
                        active
                          ? 'border-primary bg-primary/10'
                          : 'border-hairline bg-card hover:border-input-border hover:bg-surface'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span
                          className={`font-headline text-sm sm:text-base font-bold keep-all ${
                            active ? 'text-primary' : 'text-on-surface'
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span className="inline-flex items-center gap-0.5 shrink-0" aria-hidden="true">
                          <span
                            className="w-3 h-3 rounded-full border border-white/15"
                            style={{ backgroundColor: c1 }}
                          />
                          <span
                            className="w-3 h-3 rounded-full border border-white/15"
                            style={{ backgroundColor: c2 }}
                          />
                          <span
                            className="w-3 h-3 rounded-full border border-white/15"
                            style={{ backgroundColor: c3 }}
                          />
                        </span>
                      </div>
                      <p className="font-body text-xs text-on-surface-muted keep-all leading-snug">
                        {opt.summary}
                      </p>
                    </button>
                  )
                })}
              </div>
            )}

            {step === 4 && (
              <>
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <span className="font-body text-xs font-medium text-on-surface-muted keep-all tabular-nums">
                    선택된 방어 규칙 ({config.talismans.length}/{GUARD_OPTIONS.length})
                  </span>
                  <div className="flex items-center gap-3 font-mono text-xs text-on-surface-dim">
                    <button
                      type="button"
                      onClick={() =>
                        setConfig((prev) => ({
                          ...prev,
                          talismans: GUARD_OPTIONS.map((g) => g.id),
                        }))
                      }
                      className="hover:text-on-surface transition-colors cursor-pointer keep-all"
                    >
                      전체 켜기
                    </button>
                    <span aria-hidden="true">·</span>
                    <button
                      type="button"
                      onClick={() => setConfig((prev) => ({ ...prev, talismans: [] }))}
                      className="hover:text-on-surface transition-colors cursor-pointer keep-all"
                    >
                      전체 끄기
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {GUARD_OPTIONS.map((guard) => {
                    const active = config.talismans.includes(guard.id)
                    return (
                      <button
                        key={guard.id}
                        type="button"
                        role="switch"
                        aria-checked={active}
                        onClick={() => toggleGuard(guard.id)}
                        className={`relative p-3.5 rounded-xs border text-left transition-colors cursor-pointer flex items-center justify-between gap-3 ${
                          active
                            ? 'border-hairline bg-card hover:border-input-border'
                            : 'border-hairline bg-surface hover:border-input-border'
                        }`}
                      >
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
                              className={`font-mono text-[10px] tabular-nums ${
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
                          className={`w-9 h-5 rounded-full relative transition-colors shrink-0 ${
                            active ? 'bg-primary' : 'bg-hairline'
                          }`}
                        >
                          <span
                            className={`block w-3.5 h-3.5 rounded-full transition-all absolute top-[3px] ${
                              active ? 'right-[3px] bg-on-primary' : 'left-[3px] bg-on-surface-dim'
                            }`}
                          />
                        </span>
                      </button>
                    )
                  })}
                </div>
              </>
            )}

            {step === 5 && (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  {FORMAT_OPTIONS.map((opt) => {
                    const active = config.format === opt.id
                    return (
                      <button
                        key={opt.id}
                        type="button"
                        onClick={() => setConfig((prev) => ({ ...prev, format: opt.id }))}
                        aria-pressed={active}
                        className={`p-4 rounded-xs border text-left transition-colors cursor-pointer flex flex-col gap-1.5 ${
                          active
                            ? 'border-primary bg-primary/10'
                            : 'border-hairline bg-card hover:border-input-border'
                        }`}
                      >
                        <span
                          className={`font-headline text-sm sm:text-base font-bold keep-all ${
                            active ? 'text-primary' : 'text-on-surface'
                          }`}
                        >
                          {opt.label}
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-dim">
                          {opt.targetTools}
                        </span>
                        <p className="font-body text-xs text-on-surface-muted keep-all pt-1 leading-relaxed">
                          {opt.summary}
                        </p>
                      </button>
                    )
                  })}
                </div>

                <div className="flex flex-col gap-2">
                  <label
                    htmlFor="talisman-user-request"
                    className="font-body text-xs font-medium text-on-surface-muted keep-all"
                  >
                    만들고 싶은 서비스 / 기능 한 줄 적기 (선택)
                  </label>
                  <textarea
                    id="talisman-user-request"
                    rows={3}
                    value={config.userRequest}
                    onChange={(e) => setConfig((prev) => ({ ...prev, userRequest: e.target.value }))}
                    placeholder="예: 반려견 산책 매칭 구독 SaaS MVP 만들어줘. 카카오 로그인, 산책 기록 리스트, 월 9,900원 구독 결제 화면 포함."
                    className="w-full bg-input-surface border border-hairline rounded-xs px-3.5 py-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none focus:border-primary resize-y"
                  />
                </div>
              </>
            )}
          </div>

          {/* Right: Live Wireframe Preview */}
          <div className="lg:sticky lg:top-24">
            <SitePreviewMock config={config} />
          </div>
        </div>
      ) : (
        /* Step 6: Completed View (Left Guide | Center Chips + Prompt | Right Wireframe) */
        <div className="grid grid-cols-1 lg:grid-cols-[270px_minmax(0,1fr)_300px] gap-6 lg:gap-8 items-start">
          <div className="lg:sticky lg:top-24">
            <GuideBubble step={6} guide={guide} />
          </div>

          <div className="min-w-0 flex flex-col gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => setStep(1)}
                className="px-2.5 py-1 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:text-primary hover:border-primary/50 transition-colors cursor-pointer keep-all"
              >
                목적: <strong className="text-on-surface">{currentPurpose.label}</strong>
              </button>
              <button
                type="button"
                onClick={() => setStep(2)}
                className="px-2.5 py-1 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:text-primary hover:border-primary/50 transition-colors cursor-pointer keep-all"
              >
                스택: <strong className="text-on-surface">{currentStack.label}</strong>
              </button>
              <button
                type="button"
                onClick={() => setStep(3)}
                className="px-2.5 py-1 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:text-primary hover:border-primary/50 transition-colors cursor-pointer keep-all"
              >
                무드: <strong className="text-on-surface">{currentMood.label}</strong>
              </button>
              <button
                type="button"
                onClick={() => setStep(4)}
                className="px-2.5 py-1 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:text-primary hover:border-primary/50 transition-colors cursor-pointer keep-all tabular-nums"
              >
                방어: <strong className="text-on-surface">{config.talismans.length}종</strong>
              </button>
              <button
                type="button"
                onClick={() => setStep(5)}
                className="px-2.5 py-1 rounded-xs border border-hairline bg-card font-body text-xs text-on-surface-muted hover:text-primary hover:border-primary/50 transition-colors cursor-pointer keep-all"
              >
                포맷: <strong className="text-on-surface">{currentFormat.label}</strong>
              </button>
            </div>

            <PromptPreviewPane
              compiledPrompt={compiledPrompt}
              format={config.format}
              onChangeFormat={(format) => setConfig((prev) => ({ ...prev, format }))}
              onDownload={handleDownloadAgentsMd}
              onResetWizard={handleResetWizard}
              downloadFeedback={downloadFeedback}
            />
          </div>

          <div className="lg:sticky lg:top-24">
            <SitePreviewMock config={config} />
          </div>
        </div>
      )}
    </section>
  )
}
