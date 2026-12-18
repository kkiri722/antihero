import { useEffect, useState } from 'react'
import { FORMAT_OPTIONS } from '../../data/talismanRules'
import type { TalismanFormat } from '../../types/hub'
import { copyTextToClipboard } from '../../utils/clipboard'

interface PromptPreviewPaneProps {
  compiledPrompt: string
  format: TalismanFormat
  onChangeFormat: (format: TalismanFormat) => void
  onDownload: () => void
  onResetWizard: () => void
  downloadFeedback: boolean
}

export function PromptPreviewPane({
  compiledPrompt,
  format,
  onChangeFormat,
  onDownload,
  onResetWizard,
  downloadFeedback,
}: PromptPreviewPaneProps) {
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'failed'>('idle')

  useEffect(() => {
    if (copyFeedback === 'idle') return
    const timer = window.setTimeout(() => setCopyFeedback('idle'), 2400)
    return () => window.clearTimeout(timer)
  }, [copyFeedback])

  const lineCount = compiledPrompt.split('\n').length
  const charCount = compiledPrompt.length

  const handleCopy = async () => {
    const ok = await copyTextToClipboard(compiledPrompt)
    setCopyFeedback(ok ? 'copied' : 'failed')
  }

  return (
    <div className="w-full bg-card border border-hairline border-t-2 border-t-primary rounded-xs p-5 sm:p-6 flex flex-col gap-4">
      <div className="flex items-center justify-between gap-3 pb-3 border-b border-hairline flex-wrap">
        <div className="flex items-baseline gap-2.5">
          <span className="font-mono text-sm font-bold text-on-surface">
            {format === 'fullstack' ? 'AGENTS.md' : '시작 프롬프트 (압축)'}
          </span>
          <span className="font-mono text-xs text-on-surface-dim tabular-nums">
            {lineCount}L · {charCount.toLocaleString()}C
          </span>
        </div>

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
                className={`px-3 py-1 rounded-xs font-mono text-[11px] font-bold transition-colors cursor-pointer keep-all ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {opt.id === 'fullstack' ? '풀스택 (AGENTS.md)' : '압축형'}
              </button>
            )
          })}
        </div>
      </div>

      <pre className="w-full bg-code-surface border border-hairline rounded-xs p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-on-surface/90 whitespace-pre-wrap break-words max-h-[420px] overflow-y-auto">
        {compiledPrompt}
      </pre>

      {copyFeedback !== 'idle' && (
        <div
          role="status"
          className={`flex items-center gap-3 px-3.5 py-2.5 rounded-xs border ${
            copyFeedback === 'copied'
              ? 'bg-success/10 border-success/40 text-success'
              : 'bg-danger/10 border-danger/40 text-danger'
          }`}
        >
          <img
            src={copyFeedback === 'copied' ? '/mascot/tuk.webp' : '/mascot/404.webp'}
            alt=""
            className="w-9 h-9 object-contain shrink-0 select-none"
          />
          <p className="font-body text-xs font-semibold keep-all">
            {copyFeedback === 'copied'
              ? '복사 완료! AI 채팅창 맨 앞에 붙여넣고 바로 시켜.'
              : '클립보드 접근이 막혔어. 위 코드 박스를 직접 드래그해서 복사해줘.'}
          </p>
        </div>
      )}

      {downloadFeedback && (
        <p role="status" className="font-body text-xs text-primary keep-all">
          AGENTS.md 파일을 내려받았어. 프로젝트 루트 폴더에 그대로 넣어둬.
        </p>
      )}

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 pt-1">
        <button
          type="button"
          onClick={onResetWizard}
          className="min-h-[40px] px-3.5 py-2 rounded-xs border border-hairline bg-surface font-body text-xs text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer keep-all"
        >
          ← 처음부터 다시 고르기
        </button>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            onClick={onDownload}
            className="min-h-[42px] px-4 py-2 rounded-xs border border-hairline bg-surface font-headline text-xs sm:text-sm font-bold text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer keep-all"
          >
            {downloadFeedback ? '✓ 저장됨' : 'AGENTS.md 저장'}
          </button>
          <button
            type="button"
            onClick={() => void handleCopy()}
            className="flex-1 sm:flex-none min-h-[42px] px-5 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all"
          >
            {copyFeedback === 'copied' ? '✓ 복사됨' : '프롬프트 복사'}
          </button>
        </div>
      </div>
    </div>
  )
}
