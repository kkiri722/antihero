import { useCallback, useEffect, useState } from 'react'
import type { AuthUser, ShowcaseCategory, ShowcaseItem, ShowcaseSort } from '../types/scan'
import { ShowcasePublishModal } from './ShowcasePublishModal'

interface ShowcaseBoardProps {
  currentUser: AuthUser | null
  onRequireAuth: (reason?: string) => void
  onOpenReport: (scanId: string) => void
  onGoToScanner: () => void
}

function formatHost(rawUrl: string): string {
  try {
    const u = new URL(rawUrl)
    return u.hostname.replace(/^www\./, '') + (u.pathname !== '/' ? u.pathname : '')
  } catch {
    return rawUrl
  }
}

export function ShowcaseBoard({
  currentUser,
  onRequireAuth,
  onOpenReport,
  onGoToScanner,
}: ShowcaseBoardProps) {
  const [category, setCategory] = useState<'all' | ShowcaseCategory>('all')
  const [sort, setSort] = useState<ShowcaseSort>('latest')
  const [items, setItems] = useState<ShowcaseItem[]>([])
  const [loading, setLoading] = useState(true)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [editingItem, setEditingItem] = useState<ShowcaseItem | null>(null)

  const fetchItems = useCallback(async () => {
    setLoading(true)
    setErrorMsg(null)
    try {
      const resp = await fetch(`/api/showcase?category=${category}&sort=${sort}`, {
        credentials: 'include',
      })
      if (!resp.ok) throw new Error('load_failed')
      const data = await resp.json()
      setItems(Array.isArray(data.items) ? (data.items as ShowcaseItem[]) : [])
    } catch {
      setErrorMsg('쇼케이스 목록을 불러오지 못했어. 잠시 후 다시 시도해줘.')
    } finally {
      setLoading(false)
    }
  }, [category, sort])

  useEffect(() => {
    void fetchItems()
  }, [fetchItems, currentUser?.id])

  const handleToggleUpvote = async (item: ShowcaseItem) => {
    if (!currentUser) {
      onRequireAuth('응원(좋아요)을 누르려면 먼저 로그인해줘.')
      return
    }
    try {
      const resp = await fetch(`/api/showcase/${item.id}/upvote`, {
        method: 'POST',
        credentials: 'include',
      })
      if (resp.status === 401) {
        onRequireAuth('응원(좋아요)을 누르려면 먼저 로그인해줘.')
        return
      }
      if (!resp.ok) return
      const data = await resp.json()
      setItems((prev) =>
        prev.map((it) =>
          it.id === item.id ? { ...it, upvotes: data.upvotes, upvoted: data.upvoted } : it
        )
      )
    } catch {
      // Keep UI responsive on transient error
    }
  }

  const handleDelete = async (item: ShowcaseItem) => {
    if (!window.confirm(`'${item.name}' 항목을 쇼케이스에서 내릴까요?`)) return
    try {
      const resp = await fetch(`/api/showcase/${item.id}`, {
        method: 'DELETE',
        credentials: 'include',
      })
      if (!resp.ok) {
        const d = await resp.json().catch(() => ({}))
        setErrorMsg(d.detail || '삭제하지 못했어.')
        return
      }
      setItems((prev) => prev.filter((it) => it.id !== item.id))
    } catch {
      setErrorMsg('서버와 통신하지 못했어.')
    }
  }

  return (
    <section className="w-full max-w-[1080px] mx-auto pt-4 pb-20 flex flex-col gap-7">
      <div className="flex flex-col md:flex-row md:items-end justify-between gap-4 border-b border-hairline pb-6">
        <div>
          <span className="font-mono text-xs text-primary tracking-wider uppercase">
            VERIFIED SHOWCASE · 70+ PASSED
          </span>
          <h1 className="mt-1.5 font-headline text-2xl sm:text-3xl font-bold text-on-surface keep-all">
            검문 통과 쇼케이스
          </h1>
          <p className="mt-1.5 font-body text-sm text-on-surface-muted keep-all">
            Anti-Hero 70점 이상 검문을 통과하고 개발자가 직접 강점을 적어 올린 웹·앱 목록이야.
          </p>
        </div>

        <button
          type="button"
          onClick={onGoToScanner}
          className="min-h-[42px] px-4 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer shrink-0 keep-all"
        >
          내 서비스 검문받고 올리기 →
        </button>
      </div>

      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div
          role="tablist"
          aria-label="분야 필터"
          className="inline-flex items-center gap-1 bg-card border border-hairline rounded-xs p-1 w-fit"
        >
          {(
            [
              { key: 'all', label: '전체' },
              { key: 'web', label: '웹 (Web)' },
              { key: 'app', label: '앱 (App)' },
            ] as const
          ).map((tab) => {
            const active = category === tab.key
            return (
              <button
                key={tab.key}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(tab.key)}
                className={`min-h-[34px] px-3.5 rounded-xs font-headline text-xs font-bold transition-colors cursor-pointer keep-all ${
                  active
                    ? 'bg-primary text-on-primary'
                    : 'text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {tab.label}
              </button>
            )
          })}
        </div>

        <div className="inline-flex items-center gap-1.5">
          {(
            [
              { key: 'latest', label: '최신순' },
              { key: 'score', label: '고득점순' },
              { key: 'votes', label: '응원순' },
            ] as const
          ).map((s) => {
            const active = sort === s.key
            return (
              <button
                key={s.key}
                type="button"
                onClick={() => setSort(s.key)}
                className={`px-3 py-1.5 rounded-xs border font-body text-xs transition-colors cursor-pointer keep-all ${
                  active
                    ? 'bg-primary/15 border-primary/70 text-primary font-semibold'
                    : 'bg-card border-hairline text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {s.label}
              </button>
            )
          })}
        </div>
      </div>

      {errorMsg && (
        <div
          role="alert"
          className="w-full bg-card border border-danger/60 rounded-xs px-4 py-3 font-body text-sm text-on-surface"
        >
          {errorMsg}
        </div>
      )}

      {loading ? (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {[0, 1, 2, 3].map((idx) => (
            <div
              key={idx}
              className="h-48 bg-card border border-hairline rounded-sm p-5 animate-pulse"
            />
          ))}
        </div>
      ) : items.length === 0 ? (
        <div className="w-full bg-card border border-hairline rounded-sm px-6 py-14 text-center flex flex-col items-center gap-3">
          <p className="font-headline text-lg font-bold text-on-surface keep-all">
            아직 등록된 {category === 'web' ? '웹' : category === 'app' ? '앱' : ''} 서비스가 없어.
          </p>
          <p className="font-body text-sm text-on-surface-muted keep-all">
            URL이나 GitHub 레포를 검문해서 70점을 넘기고 첫 번째 주인공으로 올려봐.
          </p>
          <button
            type="button"
            onClick={onGoToScanner}
            className="mt-2 min-h-[42px] px-4 py-2 rounded-xs border border-primary text-primary font-headline text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
          >
            검문소로 이동하기 →
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {items.map((item) => {
            const scoreColor =
              item.grade === 'SPARED' ? 'text-success border-success/50 bg-success/10' : 'text-primary border-primary/50 bg-primary/10'
            return (
              <article
                key={item.id}
                className="bg-card border border-hairline rounded-sm p-5 sm:p-6 flex flex-col justify-between gap-4 hover:border-input-border transition-colors"
              >
                <div className="flex flex-col gap-3">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <div className="flex items-center gap-2">
                      <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs bg-surface border border-hairline text-on-surface">
                        {item.category === 'web' ? '웹' : '앱'}
                      </span>
                      <span className={`font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs border tabular-nums ${scoreColor}`}>
                        {item.total_score}점 · {item.benchmark_tier}
                      </span>
                    </div>
                    <span className="font-body text-xs text-on-surface-dim">
                      by {item.author_nickname}
                    </span>
                  </div>

                  <div>
                    <h2 className="font-headline text-lg font-bold text-on-surface tracking-tight">
                      {item.name}
                    </h2>
                    <p className="mt-0.5 font-mono text-xs text-on-surface-dim truncate">
                      {formatHost(item.target_url)}
                    </p>
                  </div>

                  <p className="font-body text-sm text-on-surface/90 leading-relaxed keep-all">
                    {item.pitch}
                  </p>

                  {item.detected_stack.length > 0 && (
                    <div className="flex flex-wrap gap-1.5">
                      {item.detected_stack.slice(0, 4).map((st) => (
                        <span
                          key={st}
                          className="font-mono text-[11px] px-2 py-0.5 rounded-xs bg-surface border border-hairline text-on-surface-muted"
                        >
                          {st}
                        </span>
                      ))}
                    </div>
                  )}
                </div>

                <div className="pt-3 border-t border-hairline flex items-center justify-between gap-2 flex-wrap">
                  <div className="flex items-center gap-2">
                    <a
                      href={item.target_url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="min-h-[34px] inline-flex items-center px-3 py-1 rounded-xs bg-surface border border-hairline font-body text-xs font-medium text-on-surface hover:border-primary hover:text-primary transition-colors keep-all"
                    >
                      바로가기 ↗
                    </a>
                    <button
                      type="button"
                      onClick={() => onOpenReport(item.scan_id)}
                      className="min-h-[34px] px-3 py-1 rounded-xs border border-hairline font-body text-xs text-on-surface-muted hover:text-on-surface hover:border-on-surface-muted transition-colors cursor-pointer keep-all"
                    >
                      검문 리포트
                    </button>
                  </div>

                  <div className="flex items-center gap-2">
                    {item.is_mine && (
                      <>
                        <button
                          type="button"
                          onClick={() => setEditingItem(item)}
                          className="min-h-[34px] px-2 py-1 font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer"
                        >
                          수정
                        </button>
                        <button
                          type="button"
                          onClick={() => void handleDelete(item)}
                          className="min-h-[34px] px-2 py-1 font-body text-xs text-danger/85 hover:text-danger cursor-pointer"
                        >
                          삭제
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void handleToggleUpvote(item)}
                      className={`min-h-[34px] px-3 py-1 rounded-xs border font-mono text-xs tabular-nums transition-colors cursor-pointer keep-all ${
                        item.upvoted
                          ? 'bg-primary/15 border-primary text-primary font-bold'
                          : 'bg-surface border-hairline text-on-surface-muted hover:text-on-surface'
                      }`}
                    >
                      응원 {item.upvotes}
                    </button>
                  </div>
                </div>
              </article>
            )
          })}
        </div>
      )}

      <ShowcasePublishModal
        isOpen={Boolean(editingItem)}
        editItem={editingItem}
        onClose={() => setEditingItem(null)}
        onSaved={(updated) => {
          setItems((prev) => prev.map((it) => (it.id === updated.id ? updated : it)))
          setEditingItem(null)
        }}
      />
    </section>
  )
}
