import { useEffect, useState } from 'react'
import { ARMORY_CATEGORIES } from '../../data/armory'
import type { ArmoryItem } from '../../types/hub'
import { copyTextToClipboard } from '../../utils/clipboard'

interface ArmoryCardProps {
  item: ArmoryItem
}

export function ArmoryCard({ item }: ArmoryCardProps) {
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)
  const [showRawPrompt, setShowRawPrompt] = useState(false)

  useEffect(() => {
    setCopiedPrompt(false)
    setCopiedCmd(false)
    setShowRawPrompt(false)
  }, [item.id])

  useEffect(() => {
    if (!copiedPrompt) return
    const timer = window.setTimeout(() => setCopiedPrompt(false), 2000)
    return () => window.clearTimeout(timer)
  }, [copiedPrompt])

  useEffect(() => {
    if (!copiedCmd) return
    const timer = window.setTimeout(() => setCopiedCmd(false), 1600)
    return () => window.clearTimeout(timer)
  }, [copiedCmd])

  const categoryLabel =
    ARMORY_CATEGORIES.find((c) => c.id === item.category)?.label ?? item.category

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(item.agentPrompt)
    if (ok) setCopiedPrompt(true)
  }

  const handleCopyCmd = async () => {
    const ok = await copyTextToClipboard(item.installCmd)
    if (ok) setCopiedCmd(true)
  }

  return (
    <aside
      aria-label={`${item.name} 상세 안내`}
      className="bg-card border border-hairline rounded-xs p-5 sm:p-6 flex flex-col gap-5 lg:sticky lg:top-20"
    >
      <div className="flex items-start justify-between gap-3 pb-4 border-b border-hairline">
        <div className="flex flex-col gap-1 min-w-0">
          <h2 className="font-headline text-xl font-bold text-on-surface keep-all">
            {item.name}
          </h2>
          <span className="font-body text-xs text-on-surface-dim">
            {categoryLabel} · {item.license}
          </span>
        </div>
        <a
          href={item.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="font-mono text-xs text-on-surface-muted hover:text-primary transition-colors shrink-0 pt-1"
        >
          GitHub ↗
        </a>
      </div>

      <div className="flex flex-col gap-1.5">
        <span className="font-mono text-[11px] font-bold text-primary">이게 뭐야?</span>
        <p className="font-body text-sm sm:text-[15px] font-medium text-on-surface keep-all leading-relaxed">
          {item.sagongComment}
        </p>
      </div>

      <div className="bg-surface border border-hairline rounded-xs p-3.5 flex flex-col gap-1">
        <span className="font-mono text-[11px] font-bold text-on-surface-muted">언제 쓰면 좋아?</span>
        <p className="font-body text-xs sm:text-sm text-on-surface-muted keep-all leading-relaxed">
          {item.whenToUse}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {item.stacks.map((stack) => (
          <span
            key={stack}
            className="font-mono text-[11px] px-2 py-0.5 rounded-xs border border-hairline bg-surface text-on-surface-muted"
          >
            {stack}
          </span>
        ))}
      </div>

      <div className="flex items-center justify-between gap-2 bg-code-surface border border-hairline rounded-xs px-3 py-2.5">
        <code className="font-mono text-xs text-on-surface truncate">
          $ {item.installCmd}
        </code>
        <button
          type="button"
          onClick={() => void handleCopyCmd()}
          className="font-mono text-[11px] text-on-surface-dim hover:text-primary cursor-pointer shrink-0 px-1.5 py-0.5"
        >
          {copiedCmd ? '복사됨' : '복사'}
        </button>
      </div>

      <div className="flex flex-col gap-2.5">
        <button
          type="button"
          onClick={() => void handleCopyPrompt()}
          className={`w-full min-h-[44px] px-4 py-2.5 rounded-xs border font-headline text-sm font-bold transition-colors cursor-pointer keep-all ${
            copiedPrompt
              ? 'border-success bg-success/15 text-success'
              : 'border-primary bg-primary text-on-primary hover:bg-on-surface'
          }`}
        >
          {copiedPrompt ? '✓ AI 도입 프롬프트 복사됨' : 'AI 도입 프롬프트 복사'}
        </button>

        <button
          type="button"
          onClick={() => setShowRawPrompt((prev) => !prev)}
          className="self-start font-mono text-[11px] text-on-surface-dim hover:text-on-surface transition-colors cursor-pointer"
        >
          {showRawPrompt ? '지시 프롬프트 접기' : '지시 프롬프트 원문 보기'}
        </button>

        {showRawPrompt && (
          <pre className="w-full bg-code-surface border border-hairline rounded-xs p-3 font-mono text-xs leading-relaxed text-on-surface/85 whitespace-pre-wrap break-words max-h-[180px] overflow-y-auto">
            {item.agentPrompt}
          </pre>
        )}
      </div>
    </aside>
  )
}
