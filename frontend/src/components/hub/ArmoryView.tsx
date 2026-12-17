import { useMemo, useState } from 'react'
import { ARMORY_CATEGORIES, ARMORY_ITEMS } from '../../data/armory'
import type { ArmoryCategory } from '../../types/hub'
import { ArmoryCard } from './ArmoryCard'

interface ArmoryViewProps {
  initialDefectFilter?: string | null
  onChangeDefectFilter?: (code: string | null) => void
  onGoToTalisman?: () => void
}

export function ArmoryView({
  initialDefectFilter = null,
  onChangeDefectFilter,
  onGoToTalisman,
}: ArmoryViewProps) {
  const [category, setCategory] = useState<'all' | ArmoryCategory>('all')
  const [search, setSearch] = useState('')
  const [localDefectFilter, setLocalDefectFilter] = useState<string | null>(initialDefectFilter)

  const activeDefect = onChangeDefectFilter ? initialDefectFilter : localDefectFilter

  const setDefectFilter = (code: string | null) => {
    if (onChangeDefectFilter) {
      onChangeDefectFilter(code)
    } else {
      setLocalDefectFilter(code)
    }
  }

  const filteredItems = useMemo(() => {
    const q = search.trim().toLowerCase()
    const defectUpper = activeDefect?.trim().toUpperCase() || ''

    return ARMORY_ITEMS.filter((item) => {
      if (category !== 'all' && item.category !== category) return false

      if (defectUpper) {
        const hasExact = item.solvesDefects.some((c) => c.toUpperCase() === defectUpper)
        const hasSlopFallback =
          !hasExact &&
          defectUpper.startsWith('SL-') &&
          item.solvesDefects.some((c) => c.toUpperCase().startsWith('SL-'))
        if (!hasExact && !hasSlopFallback) return false
      }

      if (!q) return true

      return (
        item.name.toLowerCase().includes(q) ||
        item.sagongComment.toLowerCase().includes(q) ||
        item.whenToUse.toLowerCase().includes(q) ||
        item.stacks.some((s) => s.toLowerCase().includes(q)) ||
        item.solvesDefects.some((d) => d.toLowerCase().includes(q))
      )
    })
  }, [category, search, activeDefect])

  return (
    <section
      aria-label="사공사자 무기고"
      className="w-full max-w-[1160px] mx-auto pt-4 pb-20 flex flex-col gap-6"
    >
      <div className="bg-card border border-hairline rounded-xs p-5 sm:p-6 flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <img
            src="/mascot/eat.webp"
            alt="사공사자 무기고 마스코트"
            className="w-16 h-16 sm:w-20 sm:h-20 object-contain shrink-0 select-none"
          />
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2 flex-wrap">
              <span className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-xs bg-primary/15 border border-primary/40 text-primary">
                BUILD ARMORY
              </span>
              <h1 className="font-headline text-xl sm:text-2xl font-bold text-on-surface keep-all">
                사공사자 무기고
              </h1>
            </div>
            <p className="font-body text-sm text-on-surface-muted keep-all leading-relaxed">
              &ldquo;유튜브 뒤지며 삽질하지 마. AI 티 벗기고 배포 사고 막는 오픈소스 {ARMORY_ITEMS.length}종만 추렸어.&rdquo;
            </p>
          </div>
        </div>

        {onGoToTalisman && (
          <button
            type="button"
            onClick={onGoToTalisman}
            className="min-h-[40px] px-3.5 py-2 rounded-xs border border-hairline bg-surface font-headline text-xs font-bold text-on-surface-muted hover:text-primary hover:border-primary/60 transition-colors cursor-pointer shrink-0 keep-all"
          >
            새 프로젝트면 비기닝 부적부터 →
          </button>
        )}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="무기고 카테고리">
          {ARMORY_CATEGORIES.map((cat) => {
            const active = category === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={`min-h-[40px] px-3 py-1.5 rounded-xs border font-headline text-xs font-bold transition-colors cursor-pointer keep-all ${
                  active
                    ? 'border-primary bg-primary text-on-primary'
                    : 'border-hairline bg-card text-on-surface-muted hover:text-on-surface'
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </div>

        <div className="w-full lg:w-80">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="부품명, 스택, 결함코드(SL-01, CR-01) 검색"
            aria-label="무기고 검색"
            className="w-full min-h-[40px] px-3.5 py-2 bg-input-surface border border-input-border rounded-xs font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      {activeDefect && (
        <div className="bg-card border border-primary/50 rounded-xs px-4 py-3 flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-xs sm:text-sm text-on-surface keep-all">
            검문소 <strong className="font-mono text-primary">{activeDefect}</strong> 결함을 해결하는 추천 오픈소스만 추려 보여주고 있어.
          </p>
          <button
            type="button"
            onClick={() => setDefectFilter(null)}
            className="min-h-[36px] px-3 py-1 rounded-xs border border-hairline bg-surface font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all"
          >
            필터 해제 (전체 {ARMORY_ITEMS.length}종 보기)
          </button>
        </div>
      )}

      {filteredItems.length === 0 ? (
        <div className="bg-card border border-hairline rounded-xs p-8 text-center flex flex-col items-center gap-3">
          <p className="font-body text-sm text-on-surface-muted keep-all">
            조건에 맞는 무기고 부품이 없어. 필터나 검색어를 지워봐.
          </p>
          <button
            type="button"
            onClick={() => {
              setCategory('all')
              setSearch('')
              setDefectFilter(null)
            }}
            className="min-h-[40px] px-4 py-2 rounded-xs border border-primary/60 text-primary font-headline text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
          >
            전체 무기고 보기
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredItems.map((item) => (
            <ArmoryCard
              key={item.id}
              item={item}
              activeDefectFilter={activeDefect}
              onSelectDefect={(code) =>
                setDefectFilter(activeDefect?.toUpperCase() === code.toUpperCase() ? null : code)
              }
            />
          ))}
        </div>
      )}
    </section>
  )
}
