import { useState } from 'react'
import type { CheckFinding, HeroTurn } from '../types/scan'

interface PatchPromptProps {
  heroTurn: HeroTurn
  slopItems?: CheckFinding[]
  onRescanAfterFix?: () => void
  canRescan?: boolean
  isPublicMasked?: boolean
}

export function PatchPrompt({
  heroTurn,
  slopItems = [],
  onRescanAfterFix,
  canRescan = false,
  isPublicMasked = false,
}: PatchPromptProps) {
  const [copied, setCopied] = useState(false)
  const [hasCopiedOnce, setHasCopiedOnce] = useState(false)
  const [copiedCleanup, setCopiedCleanup] = useState(false)
  const [includeSlop, setIncludeSlop] = useState(false)
  const [showPreview, setShowPreview] = useState(false)

  const failedSlop = slopItems.filter((s) => !s.passed)
  const effectivePrompt =
    includeSlop && failedSlop.length > 0
      ? `${heroTurn.agent_fix_prompt}\n\n[선택 개선 — AI 티 참고]\n${failedSlop
          .map((s) => `- [${s.code}] ${s.title}: ${s.detail}`)
          .join('\n')}`
      : heroTurn.agent_fix_prompt

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(effectivePrompt)
      setCopied(true)
      setHasCopiedOnce(true)
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  const handleCopyCleanup = async () => {
    if (!heroTurn.cleanup_fix_prompt) return
    try {
      await navigator.clipboard.writeText(heroTurn.cleanup_fix_prompt)
      setCopiedCleanup(true)
      window.setTimeout(() => setCopiedCleanup(false), 1800)
    } catch {
      setCopiedCleanup(false)
    }
  }

  return (
    <section
      aria-label="저승사자 요약 및 수정 지시서"
      className="w-full flex flex-col gap-5 pt-4 border-t border-hairline"
    >
      <ul className="flex flex-col gap-2">
        {heroTurn.briefing_lines.map((line, i) => (
          <li key={i} className="flex items-start gap-3">
            <span
              className={`font-mono text-sm shrink-0 ${i < 2 ? 'text-danger' : 'text-on-surface-muted'}`}
              aria-hidden="true"
            >
              •
            </span>
            <span
              className={`font-body text-sm keep-all ${
                i < 2 ? 'text-on-surface' : 'text-on-surface-muted'
              }`}
            >
              {line.replace(/^\[[A-Z]{2}-\d{2}\]\s*/, '')}
            </span>
          </li>
        ))}
      </ul>

      {isPublicMasked && (
        <p className="font-body text-xs text-on-surface-muted bg-card border border-hairline rounded-xs px-4 py-2.5 keep-all">
          공개 공유 링크 — 보안상 민감 증거·상세 경로가 자동 마스킹되었습니다.
        </p>
      )}

      <div className="w-full bg-card border border-hairline rounded-xs overflow-hidden">
        <div className="px-4 py-3.5 flex flex-wrap items-center justify-between gap-4">
          <span className="font-headline text-sm font-bold text-on-surface keep-all">
            에이전트 전달용 점검·수정 지시서
          </span>

          <div className="flex flex-wrap items-center gap-3 shrink-0">
            {failedSlop.length > 0 && (
              <label className="inline-flex items-center gap-2 font-body text-xs text-on-surface-muted cursor-pointer select-none keep-all">
                <input
                  type="checkbox"
                  checked={includeSlop}
                  onChange={(e) => setIncludeSlop(e.target.checked)}
                  className="accent-primary cursor-pointer"
                />
                AI 티 포함
              </label>
            )}

            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[36px] bg-primary text-on-primary px-4 py-1 rounded-xs font-headline text-[13px] font-bold hover:bg-on-surface hover:text-surface transition-colors cursor-pointer shrink-0 keep-all"
            >
              {copied ? '복사됨' : '지시서 복사'}
            </button>

            {heroTurn.cleanup_fix_prompt && (
              <button
                type="button"
                onClick={handleCopyCleanup}
                className="min-h-[36px] border border-hairline bg-surface text-on-surface px-3.5 py-1 rounded-xs font-headline text-xs font-bold hover:border-primary hover:text-primary transition-colors cursor-pointer shrink-0 keep-all"
              >
                {copiedCleanup ? '복사됨' : '정리 조사 복사'}
              </button>
            )}

            <button
              type="button"
              onClick={() => setShowPreview((v) => !v)}
              className="font-mono text-xs text-on-surface-dim hover:text-on-surface cursor-pointer underline underline-offset-4 px-1"
            >
              {showPreview ? '내용 접기' : '내용 보기'}
            </button>
          </div>
        </div>

        {showPreview && (
          <div className="border-t border-hairline bg-code-surface flex flex-col divide-y divide-hairline">
            <pre className="p-4 font-mono text-[12px] text-on-surface overflow-x-auto leading-relaxed whitespace-pre-wrap">
              {effectivePrompt}
            </pre>
            {heroTurn.cleanup_fix_prompt && (
              <div className="p-4 flex flex-col gap-2">
                <span className="font-mono text-[11px] text-on-surface-dim">
                  [2단계: 선택 코드 정리 조사 (_trash_quarantine/)]
                </span>
                <pre className="font-mono text-[12px] text-on-surface-muted overflow-x-auto leading-relaxed whitespace-pre-wrap">
                  {heroTurn.cleanup_fix_prompt}
                </pre>
              </div>
            )}
          </div>
        )}

        {hasCopiedOnce && canRescan && onRescanAfterFix && (
          <div className="px-4 py-3 border-t border-hairline bg-surface/60 flex flex-wrap items-center justify-between gap-3">
            <span className="font-body text-xs sm:text-sm text-on-surface-muted keep-all">
              수정 완료했으면 캐시 무시하고 바로 재검문해봐.
            </span>
            <button
              type="button"
              onClick={onRescanAfterFix}
              className="min-h-[36px] px-4 py-1.5 rounded-xs border border-success/60 bg-success/10 text-success font-headline text-xs sm:text-sm font-bold hover:bg-success hover:text-surface transition-colors cursor-pointer shrink-0 keep-all"
            >
              수리 완료! 바로 재검문
            </button>
          </div>
        )}
      </div>
    </section>
  )
}
