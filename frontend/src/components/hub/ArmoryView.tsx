import { useEffect, useMemo, useState } from 'react'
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
  const [selectedId, setSelectedId] = useState<string>(ARMORY_ITEMS[0]?.id ?? '')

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

  useEffect(() => {
    if (filteredItems.length === 0) return
    if (!filteredItems.some((it) => it.id === selectedId)) {
      setSelectedId(filteredItems[0].id)
    }
  }, [filteredItems, selectedId])

  const selectedItem = filteredItems.find((it) => it.id === selectedId) ?? filteredItems[0] ?? null

  return (
    <section
      aria-label="사공사자 무기고"
      className="w-full max-w-[1160px] mx-auto pt-6 pb-20 flex flex-col gap-6"
    >
      <div className="pb-5 border-b border-hairline flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 bg-card border border-hairline flex items-center justify-center p-1.5">
            <img
              src="/mascot/eat.webp"
              alt="사공사자 무기고 마스코트"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2.5 flex-wrap">
              <h1 className="font-headline text-xl sm:text-2xl font-bold text-on-surface keep-all tracking-tight">
                사공사자 무기고
              </h1>
              <span className="font-mono text-[11px] font-bold text-danger border border-danger px-2 py-0.5 tabular-nums">
                器 · 사공 무기고
              </span>
            </div>
            <p className="font-body text-xs sm:text-sm text-on-surface-muted keep-all">
              &ldquo;유튜브 뒤지며 삽질하지 마. AI 티 벗기고 배포 사고 막는 오픈소스 {ARMORY_ITEMS.length}종만 추렸어.&rdquo;
            </p>
          </div>
        </div>

        {onGoToTalisman && (
          <button
            type="button"
            onClick={onGoToTalisman}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xs border border-hairline bg-card font-headline text-xs font-bold text-on-surface-muted hover:text-primary hover:border-primary transition-colors cursor-pointer shrink-0 keep-all"
          >
            새 프로젝트면 비기닝 부적부터 →
          </button>
        )}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-hairline">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1" role="tablist" aria-label="무기고 카테고리">
          {ARMORY_CATEGORIES.map((cat) => {
            const active = category === cat.id
            return (
              <button
                key={cat.id}
                type="button"
                role="tab"
                aria-selected={active}
                onClick={() => setCategory(cat.id)}
                className={`pb-3 pt-1 font-body text-xs sm:text-sm transition-colors cursor-pointer keep-all border-b-2 -mb-px ${
                  active
                    ? 'border-primary text-on-surface font-bold'
                    : 'border-transparent text-on-surface-muted hover:text-on-surface font-medium'
                }`}
              >
                {cat.label}
              </button>
            )
          })}
        </div>

        <div className="w-full lg:w-72 pb-2.5 lg:pb-2">
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="부품명, 스택, 결함코드(SL-01) 검색"
            aria-label="무기고 검색"
            className="w-full min-h-[36px] px-3 py-1.5 bg-input-surface border border-input-border rounded-xs font-body text-xs sm:text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      {activeDefect && (
        <div className="bg-card border border-primary/50 rounded-xs px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-xs sm:text-sm text-on-surface keep-all">
            검문소 <strong className="font-mono text-primary">{activeDefect}</strong> 결함을 해결하는 오픈소스만 표시 중 ({filteredItems.length}건)
          </p>
          <button
            type="button"
            onClick={() => setDefectFilter(null)}
            className="font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all underline underline-offset-4"
          >
            전체 {ARMORY_ITEMS.length}종 보기
          </button>
        </div>
      )}

      {filteredItems.length === 0 || !selectedItem ? (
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
            className="min-h-[38px] px-4 py-1.5 rounded-xs border border-primary/60 text-primary font-headline text-xs font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
          >
            전체 무기고 보기
          </button>
        </div>
      ) : (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-7 items-start">
          <div className="lg:col-span-7 flex flex-col">
            <div className="divide-y divide-hairline border-y border-hairline">
              {filteredItems.map((item) => {
                const isSelected = item.id === selectedItem.id
                const catLabel =
                  ARMORY_CATEGORIES.find((c) => c.id === item.category)?.label ?? item.category
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => setSelectedId(item.id)}
                    aria-current={isSelected ? 'true' : undefined}
                    className={`w-full py-3 px-3 text-left transition-colors cursor-pointer flex flex-col gap-1 border-l-2 ${
                      isSelected
                        ? 'border-l-primary bg-card'
                        : 'border-l-transparent hover:bg-card/50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
                      <div className="flex items-baseline gap-2.5 min-w-0">
                        <span
                          className={`font-headline text-sm font-bold keep-all truncate ${
                            isSelected ? 'text-primary' : 'text-on-surface'
                          }`}
                        >
                          {item.name}
                        </span>
                        <span className="font-mono text-[11px] text-on-surface-dim shrink-0">
                          {catLabel} · {item.license}
                        </span>
                      </div>
                      <span
                        className={`font-mono text-[11px] shrink-0 hidden sm:inline tabular-nums ${
                          isSelected ? 'text-danger' : 'text-on-surface-dim'
                        }`}
                      >
                        {item.solvesDefects.slice(0, 3).join(' · ')}
                      </span>
                    </div>
                    <p className="font-body text-xs text-on-surface-muted truncate keep-all">
                      {item.sagongComment}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <ArmoryCard
              item={selectedItem}
              activeDefectFilter={activeDefect}
              onSelectDefect={(code) =>
                setDefectFilter(activeDefect?.toUpperCase() === code.toUpperCase() ? null : code)
              }
            />
          </div>
        </div>
      )}
    </section>
  )
}
