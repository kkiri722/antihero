import { useEffect, useState, type FormEvent } from 'react'
import type { ShowcaseCategory, ShowcaseItem } from '../types/scan'

interface ShowcasePublishModalProps {
  isOpen: boolean
  onClose: () => void
  onSaved: (item: ShowcaseItem) => void
  // Create mode props
  scanId?: string | null
  ownerToken?: string | null
  targetUrl?: string
  totalScore?: number
  benchmarkTier?: string
  // Edit mode prop
  editItem?: ShowcaseItem | null
}

function defaultNameFromUrl(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    if (u.hostname.includes('github.com')) {
      const parts = u.pathname.split('/').filter(Boolean)
      if (parts.length >= 2) return parts[1]
    }
    return u.hostname.replace(/^www\./, '').split('.')[0] || u.hostname
  } catch {
    return ''
  }
}

export function ShowcasePublishModal({
  isOpen,
  onClose,
  onSaved,
  scanId,
  ownerToken,
  targetUrl = '',
  totalScore = 0,
  benchmarkTier = '',
  editItem = null,
}: ShowcasePublishModalProps) {
  const isEdit = Boolean(editItem)
  const [category, setCategory] = useState<ShowcaseCategory>('web')
  const [name, setName] = useState('')
  const [pitch, setPitch] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setErrorMsg(null)
    if (editItem) {
      setCategory(editItem.category)
      setName(editItem.name)
      setPitch(editItem.pitch)
    } else {
      setCategory('web')
      setName(defaultNameFromUrl(targetUrl))
      setPitch('')
    }
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, editItem, targetUrl, onClose])

  if (!isOpen) return null

  const displayUrl = editItem ? editItem.target_url : targetUrl
  const displayScore = editItem ? editItem.total_score : totalScore
  const displayTier = editItem ? editItem.benchmark_tier : benchmarkTier

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    const cleanName = name.trim()
    const cleanPitch = pitch.trim()
    if (cleanName.length < 2 || cleanName.length > 50) {
      setErrorMsg('서비스 이름은 2~50자로 입력해줘.')
      return
    }
    if (cleanPitch.length < 8 || cleanPitch.length > 220) {
      setErrorMsg('우리 서비스의 강점을 8~220자로 적어줘.')
      return
    }

    setSubmitting(true)
    try {
      const resp = await fetch(isEdit ? `/api/showcase/${editItem!.id}` : '/api/showcase', {
        method: isEdit ? 'PATCH' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(
          isEdit
            ? { category, name: cleanName, pitch: cleanPitch }
            : {
                scan_id: scanId,
                category,
                name: cleanName,
                pitch: cleanPitch,
                owner_token: ownerToken || undefined,
              }
        ),
      })
      const data = await resp.json()
      if (!resp.ok) {
        setErrorMsg(data.detail || '쇼케이스 등록에 실패했어.')
        return
      }
      if (data.item) {
        onSaved(data.item as ShowcaseItem)
      }
    } catch {
      setErrorMsg('서버와 통신하지 못했어. 잠시 후 다시 시도해줘.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="showcase-modal-title"
    >
      <div className="w-full max-w-[480px] bg-card border border-hairline rounded-sm p-6 sm:p-7 text-on-surface shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-4">
          <div>
            <h2 id="showcase-modal-title" className="font-headline text-xl font-bold text-on-surface">
              {isEdit ? '쇼케이스 소개 수정' : '쇼케이스에 홍보 등록'}
            </h2>
            <p className="mt-1 font-body text-xs text-on-surface-muted keep-all">
              검문 받은 URL 그대로 등록되며, 같은 주소로 재검문 후 다시 올리면 최신 점수로 자동 갱신돼.
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-mono text-on-surface-muted hover:text-on-surface px-2 py-1 cursor-pointer"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        <div className="bg-surface border border-hairline rounded-xs px-3.5 py-2.5 mb-5 flex items-center justify-between gap-3">
          <span className="font-mono text-xs text-on-surface-muted truncate">{displayUrl}</span>
          <span className="font-mono text-xs font-bold text-success shrink-0">
            {displayScore}점 · {displayTier}
          </span>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-4" noValidate>
          <div className="flex flex-col gap-1.5">
            <span className="font-body text-xs text-on-surface-muted">분야 선택</span>
            <div className="grid grid-cols-2 gap-2">
              {(
                [
                  { key: 'web', label: '웹 (Web)' },
                  { key: 'app', label: '앱 (App)' },
                ] as const
              ).map((opt) => {
                const active = category === opt.key
                return (
                  <button
                    key={opt.key}
                    type="button"
                    onClick={() => setCategory(opt.key)}
                    className={`min-h-[40px] rounded-xs border font-headline text-xs font-bold transition-colors cursor-pointer ${
                      active
                        ? 'bg-primary/15 border-primary text-primary'
                        : 'bg-surface border-hairline text-on-surface-muted hover:text-on-surface'
                    }`}
                  >
                    {opt.label}
                  </button>
                )
              })}
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="showcase-name" className="font-body text-xs text-on-surface-muted">
              서비스 이름 (2~50자)
            </label>
            <input
              id="showcase-name"
              type="text"
              maxLength={50}
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="내 서비스 이름"
              className="w-full bg-input-surface border border-input-border rounded-xs px-3.5 py-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none"
            />
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-center justify-between">
              <label htmlFor="showcase-pitch" className="font-body text-xs text-on-surface-muted">
                개발자가 직접 쓰는 강점 소개 (8~220자)
              </label>
              <span className="font-mono text-[11px] text-on-surface-dim tabular-nums">
                {pitch.trim().length}/220
              </span>
            </div>
            <textarea
              id="showcase-pitch"
              rows={3}
              maxLength={220}
              value={pitch}
              onChange={(e) => setPitch(e.target.value)}
              placeholder="어떤 문제를 해결하는지, 경쟁 서비스 대비 강점이 뭔지 한두 줄로 적어줘."
              className="w-full bg-input-surface border border-input-border rounded-xs px-3.5 py-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none resize-none"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="font-body text-xs text-danger keep-all">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="min-h-[44px] w-full bg-primary text-on-primary rounded-xs font-headline text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer disabled:opacity-55"
          >
            {submitting
              ? '저장 중...'
              : isEdit
              ? '소개 수정 저장'
              : '쇼케이스에 바로 올리기'}
          </button>
        </form>
      </div>
    </div>
  )
}
