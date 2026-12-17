import { useEffect, useState } from 'react'
import { FORMAT_OPTIONS } from '../../data/talismanRules'
import type { TalismanFormat } from '../../types/hub'
import { copyTextToClipboard } from '../../utils/clipboard'

interface PromptPreviewPaneProps {
  isOpen: boolean
  onClose: () => void
  compiledPrompt: string
  format: TalismanFormat
  onChangeFormat: (format: TalismanFormat) => void
  onDownload: () => void
}

export function PromptPreviewPane({
  isOpen,
  onClose,
  compiledPrompt,
  format,
  onChangeFormat,
  onDownload,
}: PromptPreviewPaneProps) {
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (!isOpen) return
    setCopyFeedback('idle')
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  useEffect(() => {
    if (copyFeedback === 'idle') return
    const timer = window.setTimeout(() => setCopyFeedback('idle'), 2200)
    return () => window.clearTimeout(timer)
  }, [copyFeedback])

  if (!isOpen) return null

  const lineCount = compiledPrompt.split('\n').length
  const charCount = compiledPrompt.length

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(compiledPrompt)
    setCopyFeedback(ok ? 'copied' : 'failed')
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 px-4 py-6"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-label="AGENTS.md 미리보기"
    >
      <div className="w-full max-w-[720px] bg-card border border-hairline border-t-2 border-t-primary rounded-xs p-5 sm:p-6 flex flex-col gap-4 max-h-[85vh]">
        <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline flex-wrap">
          <div className="flex items-baseline gap-2.5">
            <span className="font-mono text-sm font-bold text-on-surface">AGENTS.md</span>
            <span className="font-mono text-xs text-on-surface-dim tabular-nums">
              {lineCount}L · {charCount.toLocaleString()}C
            </span>
          </div>

          <div className="flex items-center gap-3">
            <div
              role="radiogroup"
              aria-label="출력 형식"
              className="inline-flex items-center bg-surface border border-hairline rounded-xs p-0.5"
            >
              {FORMAT_OPTIONS.map((opt) => {
                const active = format === opt.id
                return (
                  <button
                    key={opt.id}
                    type="button"
                    role="radio"
                    aria-checked={active}
                    onClick={() => onChangeFormat(opt.id)}
                    className={`px-2.5 py-1 rounded-xs font-mono text-[11px] font-bold transition-colors cursor-pointer keep-all ${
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
              onClick={onClose}
              aria-label="닫기"
              className="font-mono text-sm text-on-surface-muted hover:text-on-surface px-2 py-1 cursor-pointer"
            >
              ✕
            </button>
          </div>
        </div>

        <pre className="w-full flex-1 bg-code-surface border border-hairline rounded-xs p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-on-surface/90 whitespace-pre-wrap break-words overflow-y-auto">
          {compiledPrompt}
        </pre>

        <div className="flex items-center justify-end gap-2.5 pt-1">
          <button
            type="button"
            onClick={onDownload}
            className="min-h-[40px] px-4 py-2 rounded-xs border border-hairline bg-surface font-headline text-xs sm:text-sm font-bold text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer keep-all"
          >
            AGENTS.md 저장
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="min-h-[40px] px-5 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all"
          >
            {copyFeedback === 'copied' ? '✓ 복사됨' : '부적 프롬프트 복사'}
          </button>
        </div>
      </div>
    </div>
  )
}
