import rawArmory from './armory.json'
import type { ArmoryCategory, ArmoryItem } from '../types/hub'

export const ARMORY_ITEMS: ReadonlyArray<ArmoryItem> = rawArmory as ArmoryItem[]

export const ARMORY_CATEGORIES: ReadonlyArray<{
  id: 'all' | ArmoryCategory
  label: string
}> = [
  { id: 'all', label: '전체' },
  { id: 'ui', label: 'UI · 컴포넌트' },
  { id: 'motion', label: '모션 · 인터랙션' },
  { id: 'visual', label: '아이콘 · 타이포' },
  { id: 'guard', label: '보안 · 성능' },
  { id: 'launch', label: '출시 · SEO' },
]

/**
 * Find up to `limit` curated Armory recommendations that address a finding code.
 * Matches exact code first, then falls back to `SL-` prefix for AI slop sub-codes.
 */
export function findArmoryForDefect(code: string, limit = 2): ArmoryItem[] {
  const normalized = code.trim().toUpperCase()
  if (!normalized) return []

  const exact = ARMORY_ITEMS.filter((item) =>
    item.solvesDefects.some((c) => c.toUpperCase() === normalized)
  )
  if (exact.length > 0) {
    return exact.slice(0, limit)
  }

  if (normalized.startsWith('SL-')) {
    return ARMORY_ITEMS.filter((item) =>
      item.solvesDefects.some((c) => c.toUpperCase().startsWith('SL-'))
    ).slice(0, limit)
  }

  return []
}
