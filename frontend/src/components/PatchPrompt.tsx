import { useState } from 'react'
import type { HeroTurn } from '../types/scan'

interface PatchPromptProps {
  heroTurn: HeroTurn
}

export function PatchPrompt({ heroTurn }: PatchPromptProps) {
  const [copied, setCopied] = useState(false)

  const handleCopy = async () => {
    try {
      await navigator.clipboard.writeText(heroTurn.agent_fix_prompt)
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
        <div className="px-4 py-3 border-b border-hairline flex items-center justify-between gap-4 bg-card">
          <span className="font-body text-sm text-on-surface-muted keep-all">
            AI 코딩 에이전트 수정 프롬프트 — Cursor / Antigravity / Claude Code에 바로 붙여넣기
          </span>
          <button
            type="button"
            onClick={handleCopy}
            className="min-h-[36px] bg-primary text-on-primary px-4 py-1 rounded-xs font-headline text-[13px] font-bold hover:bg-on-surface hover:text-surface transition-colors cursor-pointer shrink-0 keep-all"
          >
            {copied ? '복사됨' : '프롬프트 복사'}
          </button>
        </div>
        <pre className="p-4 font-mono text-[13px] text-on-surface overflow-x-auto leading-relaxed whitespace-pre-wrap">
          {heroTurn.agent_fix_prompt}
        </pre>
      </div>
    </section>
  )
}
