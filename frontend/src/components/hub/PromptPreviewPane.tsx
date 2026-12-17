import { useEffect, useState } from 'react'
import { copyTextToClipboard } from '../../utils/clipboard'

interface PromptPreviewPaneProps {
  compiledPrompt: string
  userRequest: string
  onChangeUserRequest: (value: string) => void
}

export function PromptPreviewPane({
  compiledPrompt,
  userRequest,
  onChangeUserRequest,
}: PromptPreviewPaneProps) {
  const [copyFeedback, setCopyFeedback] = useState<'idle' | 'copied' | 'failed'>('idle')
  const [downloadFeedback, setDownloadFeedback] = useState(false)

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

  const lineCount = compiledPrompt.split('\n').length
  const charCount = compiledPrompt.length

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
    <aside
      aria-label="부적 프롬프트 미리보기"
      className="w-full bg-card border border-hairline rounded-xs p-4 sm:p-5 flex flex-col gap-4 lg:sticky lg:top-6"
    >
      <div className="flex items-center justify-between gap-2 border-b border-hairline pb-3">
        <div className="flex items-center gap-2">
          <span className="w-2 h-2 rounded-xs bg-primary shrink-0" aria-hidden="true" />
          <h2 className="font-headline text-sm sm:text-base font-bold text-on-surface keep-all">
            실시간 부적 미리보기
          </h2>
        </div>
        <span className="font-mono text-xs text-on-surface-dim tabular-nums shrink-0">
          {lineCount}줄 · {charCount.toLocaleString()}자
        </span>
      </div>

      <pre className="w-full bg-code-surface border border-hairline rounded-xs p-3.5 sm:p-4 font-mono text-xs sm:text-[13px] leading-relaxed text-on-surface/90 whitespace-pre-wrap break-words max-h-[340px] sm:max-h-[420px] overflow-y-auto">
        {compiledPrompt}
      </pre>

      <div className="flex flex-col gap-1.5">
        <label
          htmlFor="talisman-user-request"
          className="font-body text-xs font-medium text-on-surface-muted keep-all"
        >
          만들고 싶은 서비스 / 기능 미리 적기 (선택)
        </label>
        <textarea
          id="talisman-user-request"
          rows={3}
          value={userRequest}
          onChange={(e) => onChangeUserRequest(e.target.value)}
          placeholder="예: 반려견 산책 매칭 구독 SaaS MVP 만들어줘. 카카오 로그인, 산책 기록 리스트, 월 9,900원 구독 결제 화면 포함."
          className="w-full bg-input-surface border border-input-border rounded-xs px-3 py-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none focus:border-primary resize-y"
        />
      </div>

      {copyFeedback !== 'idle' && (
        <div
          role="status"
          className={`flex items-center gap-3 px-3 py-2.5 rounded-xs border ${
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
              ? '부적 복사 완료! AI 채팅창 맨 앞에 붙여넣고 시켜.'
              : '클립보드 접근이 막혔어. 위 박스에서 직접 전체 선택해 복사해줘.'}
          </p>
        </div>
      )}

      {downloadFeedback && (
        <p role="status" className="font-body text-xs text-primary keep-all">
          AGENTS.md 파일을 내려받았어. 프로젝트 루트에 그대로 넣어둬.
        </p>
      )}

      <div className="flex flex-col sm:flex-row gap-2.5 pt-1">
        <button
          type="button"
          onClick={() => void handleCopy()}
          className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xs bg-primary text-on-primary font-headline text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all"
        >
          {copyFeedback === 'copied' ? '✓ 복사됨' : '부적 프롬프트 복사'}
        </button>
        <button
          type="button"
          onClick={handleDownloadAgentsMd}
          className="min-h-[44px] px-4 py-2.5 rounded-xs border border-hairline bg-surface font-headline text-xs sm:text-sm font-bold text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors cursor-pointer keep-all shrink-0"
        >
          AGENTS.md 저장
        </button>
      </div>
    </aside>
  )
}
