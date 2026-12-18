import { useEffect, useMemo, useState } from 'react'
import { ARMORY_CATEGORIES, ARMORY_ITEMS } from '../../data/armory'
import type { ArmoryCategory } from '../../types/hub'
import { ArmoryCard } from './ArmoryCard'

interface ArmoryViewProps {
  initialDefectFilter?: string | null
  onChangeDefectFilter?: (code: string | null) => void
  onGoToTalisman?: () => void
}

const DEFECT_PLAIN_LABEL: Record<string, string> = {
  'SL-01': 'AI 복붙 티 개선',
  'SL-02': '과도한 이모지·장식 정리',
  'SL-03': '한글 가독성·폰트 정비',
  'SL-04': 'AI 양산형 카드·스타일 개선',
  'SL-05': '모션·인터랙션 보완',
  'CR-01': '버튼 중복 클릭 방지',
  'CR-02': '입력값·예외 방어',
  'CR-03': '이미지·공유 미리보기 복구',
  'CR-04': '오류 안내·에러 노출 차단',
  'CR-05': '동작 안 하는 버튼·폼 복구',
  'BN-01': '모바일 화면 깨짐 개선',
  'BN-02': '첫 화면 가리는 팝업 개선',
  'BN-03': '초기 로딩 속도 최적화',
  'BN-04': '다크모드 가독성 보완',
  'LK-01': 'API 중복 호출 차단',
  'LK-02': '이미지·번들 용량 다이어트',
  'LK-07': 'DB 접근 권한 보안',
  'LK-08': 'AI 호출 제한·과금 방어',
  'LK-09': '관리자 페이지 접근 제한',
  'LK-11': '서버 액션 인증 보완',
  'GR-01': '카톡·SNS 공유 썸네일 생성',
  'GR-02': '검색엔진 노출 설정',
}

function getFriendlyDefectLabel(code: string): string {
  const upper = code.trim().toUpperCase()
  return DEFECT_PLAIN_LABEL[upper] ?? '선택한 검문 항목'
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
      aria-label="추천 오픈소스"
      className="w-full max-w-[1160px] mx-auto pt-6 pb-20 flex flex-col gap-6"
    >
      <div className="pb-5 border-b border-hairline flex flex-col md:flex-row items-start md:items-center justify-between gap-4">
        <div className="flex items-center gap-4">
          <div className="w-14 h-14 sm:w-16 sm:h-16 shrink-0 bg-card border border-hairline rounded-xs flex items-center justify-center p-1.5">
            <img
              src="/mascot/eat.webp"
              alt="사공사자 추천 오픈소스 마스코트"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <h1 className="font-headline text-xl sm:text-2xl font-bold text-on-surface keep-all tracking-tight">
            추천 오픈소스
          </h1>
        </div>

        {onGoToTalisman && (
          <button
            type="button"
            onClick={onGoToTalisman}
            className="min-h-[38px] px-3.5 py-1.5 rounded-xs border border-hairline bg-card font-headline text-xs font-bold text-on-surface-muted hover:text-primary hover:border-primary transition-colors cursor-pointer shrink-0 keep-all"
          >
            새 프로젝트면 시작 프롬프트부터 →
          </button>
        )}
      </div>

      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3 border-b border-hairline">
        <div className="flex flex-wrap items-center gap-x-6 gap-y-1" role="tablist" aria-label="오픈소스 카테고리">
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
            placeholder="이름이나 용도 검색 (예: 알림, 로그인, 폰트, 폼)"
            aria-label="오픈소스 검색"
            className="w-full min-h-[36px] px-3 py-1.5 bg-input-surface border border-input-border rounded-xs font-body text-xs sm:text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none focus:border-primary"
          />
        </div>
      </div>

      {activeDefect && (
        <div className="bg-card border border-primary/50 rounded-xs px-4 py-2.5 flex flex-wrap items-center justify-between gap-3">
          <p className="font-body text-xs sm:text-sm text-on-surface keep-all">
            <strong className="text-primary">{getFriendlyDefectLabel(activeDefect)}</strong>에 바로 적용하기 좋은 추천 오픈소스만 모아봤어 ({filteredItems.length}건)
          </p>
          <button
            type="button"
            onClick={() => setDefectFilter(null)}
            className="font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all underline underline-offset-4"
          >
            전체 보기
          </button>
        </div>
      )}

      {filteredItems.length === 0 || !selectedItem ? (
        <div className="bg-card border border-hairline rounded-xs p-8 text-center flex flex-col items-center gap-3">
          <p className="font-body text-sm text-on-surface-muted keep-all">
            조건에 맞는 추천 오픈소스가 없어 필터나 검색어를 지워봐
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
            전체 보기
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
                    className={`w-full py-3.5 px-3 text-left transition-colors cursor-pointer flex flex-col gap-1 border-l-2 ${
                      isSelected
                        ? 'border-l-primary bg-card'
                        : 'border-l-transparent hover:bg-card/50'
                    }`}
                  >
                    <div className="flex items-baseline justify-between gap-3">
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
                    <p className="font-body text-xs text-on-surface-muted line-clamp-1 keep-all">
                      {item.sagongComment}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          <div className="lg:col-span-5">
            <ArmoryCard item={selectedItem} />
          </div>
        </div>
      )}
    </section>
  )
}
