import { useCallback, useEffect, useRef, useState } from 'react'
import type { ControlsGuideAct } from '../game/controlsGuideState'

interface ControlsGuideModalProps {
  act: ControlsGuideAct
  onConfirm: () => void
}

interface ControlRow {
  readonly keyLabel: string
  readonly desc: string
  readonly highlight?: boolean
}

const ACT1_ROWS: readonly ControlRow[] = [
  { keyLabel: '방향키 (↑↓←→)', desc: '이동' },
  { keyLabel: 'Q (꾹 누르기)', desc: '기본 공격 (평타 유지 · 자동 조준)' },
  { keyLabel: 'E', desc: '특수스킬 (주력 스킬)' },
  { keyLabel: 'R', desc: '궁극기 (필살기 · 게이지 100%)' },
  { keyLabel: 'Space', desc: '무적 대시' },
]

const ACT2_ROWS: readonly ControlRow[] = [
  { keyLabel: '방향키 (↑↓←→)', desc: '이동' },
  { keyLabel: 'Q (꾹 누르기)', desc: '기본 공격 (평타 유지 · 자동 조준)' },
  { keyLabel: 'E', desc: '특수스킬 (변이 코어 / 파편 쇄도)' },
  { keyLabel: 'R', desc: '궁극기 (Reflog 오버드라이브 · 게이지 100%)' },
  { keyLabel: 'F', desc: '패링 (상시 제로데이 패링 · 탄막 반사)', highlight: true },
  { keyLabel: 'Space', desc: '무적 대시' },
]

export function ControlsGuideModal({ act, onConfirm }: ControlsGuideModalProps) {
  const dismissedRef = useRef(false)
  const [ready, setReady] = useState(false)

  const confirmOnce = useCallback(() => {
    if (dismissedRef.current) return
    dismissedRef.current = true
    onConfirm()
  }, [onConfirm])

  useEffect(() => {
    // Wait one frame so an Enter press that skipped the floor transition cannot instantly dismiss this popup
    const rafId = window.requestAnimationFrame(() => setReady(true))
    return () => window.cancelAnimationFrame(rafId)
  }, [])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (!ready || ev.repeat || ev.key !== 'Enter') return
      ev.preventDefault()
      ev.stopPropagation()
      confirmOnce()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [ready, confirmOnce])

  const isAct2 = act === 2
  const rows = isAct2 ? ACT2_ROWS : ACT1_ROWS

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAct2 ? '2막 조작 안내' : '조작 안내'}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-0 z-50 bg-black/78 backdrop-blur-xs flex items-center justify-center px-4 select-none"
    >
      <div
        className={`relative overflow-hidden w-full max-w-[520px] bg-card border rounded-xs p-6 flex flex-col gap-5 shadow-[0_24px_64px_rgba(0,0,0,0.9)] ${
          isAct2 ? 'border-[#38bdf8]/70' : 'border-primary/60'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.12]"
          style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
          aria-hidden="true"
        />

        <header className="relative z-10 flex flex-col gap-1.5 border-b border-hairline pb-3">
          <div className="flex items-center gap-2">
            <span
              className={`font-mono text-[10px] font-bold px-2 py-0.5 border rounded-xs ${
                isAct2
                  ? 'border-[#38bdf8] text-[#38bdf8] bg-[#38bdf8]/12'
                  : 'border-primary text-primary bg-primary/12'
              }`}
            >
              {isAct2 ? '2막 · 7층 진입' : '1막 · 1층 시작'}
            </span>
            <h2 className="font-headline text-lg sm:text-xl font-bold text-on-surface">
              {isAct2 ? '2막 조작 안내' : '조작 안내'}
            </h2>
          </div>
          <p className="font-body text-xs text-on-surface-muted keep-all">
            {isAct2
              ? '7층부터 새로운 전투 규칙이 적용됩니다. 확인을 누르면 전투가 재개됩니다.'
              : '키보드만으로 전투할 수 있으며, 확인을 누르면 전투가 시작됩니다.'}
          </p>
        </header>

        {isAct2 && (
          <div className="relative z-10 rounded-xs border border-[#fde047]/45 bg-[#fde047]/10 px-3.5 py-2.5">
            <p className="font-body text-xs text-[#fde047] font-semibold leading-relaxed keep-all">
              2막 변경점: 강제 포맷으로 기존 스킬이 초기화되며, 상시 F 제로데이 패링으로 적 탄막·압축 폐기탄을 반사합니다.
            </p>
          </div>
        )}

        <ul className="relative z-10 flex flex-col gap-2">
          {rows.map((row) => (
            <li
              key={row.keyLabel}
              className={`flex items-center justify-between gap-3 rounded-xs border px-3.5 py-2.5 ${
                row.highlight
                  ? 'bg-[#38bdf8]/12 border-[#38bdf8]/65'
                  : 'bg-surface/90 border-hairline'
              }`}
            >
              <span
                className={`font-mono text-xs font-bold whitespace-nowrap ${
                  row.highlight ? 'text-[#fde047]' : 'text-on-surface'
                }`}
              >
                {row.keyLabel}
              </span>
              <span
                className={`font-body text-xs text-right keep-all ${
                  row.highlight ? 'text-[#e0f2fe] font-semibold' : 'text-on-surface-muted'
                }`}
              >
                {row.desc}
              </span>
            </li>
          ))}
        </ul>

        <footer className="relative z-10 flex justify-end pt-1">
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              confirmOnce()
            }}
            className={`min-h-[40px] px-5 py-2 rounded-xs border font-headline text-sm font-bold transition-colors cursor-pointer ${
              isAct2
                ? 'bg-[#38bdf8] border-[#38bdf8] text-[#061019] hover:bg-[#7dd3fc]'
                : 'bg-primary border-primary text-on-primary hover:brightness-110'
            }`}
          >
            확인 (Enter)
          </button>
        </footer>
      </div>
    </div>
  )
}
