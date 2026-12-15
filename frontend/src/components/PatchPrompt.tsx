import { useState } from 'react'
import type { CheckFinding, HeroTurn } from '../types/scan'

interface PatchPromptProps {
  heroTurn: HeroTurn
  slopItems?: CheckFinding[]
}

export function PatchPrompt({ heroTurn, slopItems = [] }: PatchPromptProps) {
  const [copied, setCopied] = useState(false)
  const [includeSlop, setIncludeSlop] = useState(false)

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
      window.setTimeout(() => setCopied(false), 1800)
    } catch {
      setCopied(false)
    }
  }

  return (
    <section
      aria-label="저승사자 요약 및 수정 프롬프트"
      className="w-full flex flex-col gap-6 pt-4 border-t border-hairline"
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
              {line}
            </span>
          </li>
        ))}
      </ul>

      <div className="w-full bg-code-surface border border-hairline rounded-sm overflow-hidden">
        <div className="px-4 py-3 border-b border-hairline flex flex-wrap items-center justify-between gap-4 bg-card">
          <span className="font-body text-sm text-on-surface-muted keep-all">
            AI 코딩 에이전트 수정 프롬프트 — Cursor / Antigravity / Claude Code에 바로 붙여넣기
          </span>
          <div className="flex items-center gap-4 shrink-0">
            {failedSlop.length > 0 && (
              <label className="inline-flex items-center gap-2 font-body text-xs text-on-surface-muted cursor-pointer select-none keep-all">
                <input
                  type="checkbox"
                  checked={includeSlop}
                  onChange={(e) => setIncludeSlop(e.target.checked)}
                  className="accent-primary cursor-pointer"
                />
                AI 티 개선 포함
              </label>
            )}
            <button
              type="button"
              onClick={handleCopy}
              className="min-h-[36px] bg-primary text-on-primary px-4 py-1 rounded-xs font-headline text-[13px] font-bold hover:bg-on-surface hover:text-surface transition-colors cursor-pointer shrink-0 keep-all"
            >
              {copied ? '복사됨' : '프롬프트 복사'}
            </button>
          </div>
        </div>
        <pre className="p-4 font-mono text-[13px] text-on-surface overflow-x-auto leading-relaxed whitespace-pre-wrap">
          {effectivePrompt}
        </pre>
      </div>
    </section>
  )
}
