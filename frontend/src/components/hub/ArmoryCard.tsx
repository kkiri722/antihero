import { useEffect, useState } from 'react'
import { ARMORY_CATEGORIES } from '../../data/armory'
import type { ArmoryItem } from '../../types/hub'
import { copyTextToClipboard } from '../../utils/clipboard'

interface ArmoryCardProps {
  item: ArmoryItem
  activeDefectFilter?: string | null
  onSelectDefect?: (code: string) => void
}

function isRecentItem(addedAt: string): boolean {
  const addedMs = Date.parse(addedAt)
  if (Number.isNaN(addedMs)) return false
  const diffDays = (Date.now() - addedMs) / (1000 * 60 * 60 * 24)
  return diffDays <= 14
}

export function ArmoryCard({ item, activeDefectFilter, onSelectDefect }: ArmoryCardProps) {
  const [copiedPrompt, setCopiedPrompt] = useState(false)
  const [copiedCmd, setCopiedCmd] = useState(false)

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
  const showNew = isRecentItem(item.addedAt)

  const handleCopyPrompt = async () => {
    const ok = await copyTextToClipboard(item.agentPrompt)
    if (ok) setCopiedPrompt(true)
  }

  const handleCopyCmd = async () => {
    const ok = await copyTextToClipboard(item.installCmd)
    if (ok) setCopiedCmd(true)
  }

  return (
    <article className="bg-card border border-hairline rounded-xs p-5 flex flex-col justify-between gap-4 hover:border-input-border transition-colors">
      <div className="flex flex-col gap-3">
        <div className="flex items-start justify-between gap-2">
          <div className="flex flex-col gap-1 min-w-0">
            <div className="flex items-center gap-2 flex-wrap">
              <h3 className="font-headline text-base font-bold text-on-surface keep-all">
                {item.name}
              </h3>
              {showNew && (
                <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs bg-primary/15 border border-primary/40 text-primary">
                  NEW
                </span>
              )}
            </div>
            <div className="flex items-center gap-1.5 flex-wrap">
              <span className="font-mono text-[11px] text-on-surface-dim">{categoryLabel}</span>
              <span className="text-on-surface-dim">·</span>
              <span className="font-mono text-[11px] text-on-surface-muted">{item.license}</span>
            </div>
          </div>
        </div>

        <p className="font-body text-sm font-medium text-on-surface keep-all leading-relaxed">
          &ldquo;{item.sagongComment}&rdquo;
        </p>

        <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
          {item.whenToUse}
        </p>

        <div className="flex flex-wrap gap-1.5">
          {item.stacks.map((stack) => (
            <span
              key={stack}
              className="font-mono text-[11px] px-2 py-0.5 rounded-xs bg-surface border border-hairline text-on-surface-muted"
            >
              {stack}
            </span>
          ))}
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          <span className="font-mono text-[11px] text-on-surface-dim mr-0.5">해결 결함:</span>
          {item.solvesDefects.map((code) => {
            const isActive =
              Boolean(activeDefectFilter) &&
              code.toUpperCase() === activeDefectFilter?.toUpperCase()
            return (
              <button
                key={code}
                type="button"
                onClick={() => onSelectDefect?.(code)}
                className={`font-mono text-[11px] px-1.5 py-0.5 rounded-xs border transition-colors cursor-pointer ${
                  isActive
                    ? 'border-primary bg-primary/15 text-primary font-bold'
                    : 'border-hairline bg-surface text-on-surface-muted hover:text-on-surface hover:border-input-border'
                }`}
                title={`${code} 결함 해결 부품만 필터링`}
              >
                {code}
              </button>
            )
          })}
        </div>

        <div className="flex items-center justify-between gap-2 bg-code-surface border border-hairline rounded-xs px-3 py-2">
          <code className="font-mono text-xs text-on-surface-muted truncate">
            {item.installCmd}
          </code>
          <button
            type="button"
            onClick={() => void handleCopyCmd()}
            className="font-mono text-[11px] text-on-surface-dim hover:text-primary cursor-pointer shrink-0 px-1.5 py-0.5"
          >
            {copiedCmd ? '복사됨' : '복사'}
          </button>
        </div>
      </div>

      <div className="flex items-center gap-2 pt-2 border-t border-hairline">
        <a
          href={item.githubUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="min-h-[40px] px-3 py-2 rounded-xs border border-hairline bg-surface font-mono text-xs text-on-surface-muted hover:text-on-surface hover:border-input-border transition-colors inline-flex items-center justify-center shrink-0"
        >
          GitHub ↗
        </a>
        <button
          type="button"
          onClick={() => void handleCopyPrompt()}
          className={`flex-1 min-h-[40px] px-3 py-2 rounded-xs border font-headline text-xs font-bold transition-colors cursor-pointer keep-all ${
            copiedPrompt
              ? 'border-success bg-success/15 text-success'
              : 'border-primary/70 bg-primary/10 text-primary hover:bg-primary hover:text-on-primary'
          }`}
        >
          {copiedPrompt ? '✓ AI 도입 프롬프트 복사됨' : 'AI 도입 프롬프트 복사'}
        </button>
      </div>
    </article>
  )
}
