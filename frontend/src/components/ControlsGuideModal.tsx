import { useCallback, useEffect, useRef, useState } from 'react'
import type { ControlsGuideAct } from '../game/controlsGuideState'
import { isTouchDevice } from '../game/virtualInput'

interface ControlsGuideModalProps {
  act: ControlsGuideAct
  onConfirm: () => void
}

type ControlId = 'move' | 'attack' | 'skill' | 'ult' | 'parry' | 'dash' | 'pause'

interface LegendItem {
  readonly id: ControlId
  readonly keyLabel: string
  readonly desc: string
}

interface KeycapDef {
  readonly label: string
  readonly width?: number
  readonly controlId?: ControlId
  readonly small?: boolean
}

const KEYBOARD_ROWS: readonly (readonly KeycapDef[])[] = [
  [
    { label: 'ESC', controlId: 'pause', small: true },
    { label: '1' },
    { label: '2' },
    { label: '3' },
    { label: '4' },
    { label: '5' },
    { label: '6' },
    { label: '7' },
    { label: '8' },
    { label: '9' },
    { label: '0' },
    { label: '-' },
    { label: '=' },
    { label: '←', width: 2, small: true },
  ],
  [
    { label: 'Tab', width: 1.5, small: true },
    { label: 'Q', controlId: 'attack' },
    { label: 'W' },
    { label: 'E', controlId: 'skill' },
    { label: 'R', controlId: 'ult' },
    { label: 'T' },
    { label: 'Y' },
    { label: 'U' },
    { label: 'I' },
    { label: 'O' },
    { label: 'P' },
    { label: '[' },
    { label: ']' },
    { label: '\\', width: 1.5, small: true },
  ],
  [
    { label: 'Caps', width: 1.75, small: true },
    { label: 'A' },
    { label: 'S' },
    { label: 'D' },
    { label: 'F', controlId: 'parry' },
    { label: 'G' },
    { label: 'H' },
    { label: 'J' },
    { label: 'K' },
    { label: 'L' },
    { label: ';' },
    { label: "'" },
    { label: 'Enter', width: 2.25, small: true },
  ],
  [
    { label: 'Shift', width: 2.25, small: true },
    { label: 'Z' },
    { label: 'X' },
    { label: 'C' },
    { label: 'V' },
    { label: 'B' },
    { label: 'N' },
    { label: 'M' },
    { label: ',' },
    { label: '.' },
    { label: '/' },
    { label: 'Shift', width: 2.75, small: true },
  ],
  [
    { label: 'Ctrl', width: 1.25, small: true },
    { label: 'Win', width: 1.25, small: true },
    { label: 'Alt', width: 1.25, small: true },
    { label: 'SPACE', width: 6.25, controlId: 'dash' },
    { label: 'Alt', width: 1.25, small: true },
    { label: 'Fn', width: 1.25, small: true },
    { label: 'Ctrl', width: 2.5, small: true },
  ],
]

const ACT1_LEGEND: readonly LegendItem[] = [
  { id: 'move', keyLabel: '↑↓←→', desc: '이동' },
  { id: 'attack', keyLabel: 'Q (꾹)', desc: '기본 공격 · 자동 조준' },
  { id: 'skill', keyLabel: 'E', desc: '특수스킬 (주력 스킬)' },
  { id: 'ult', keyLabel: 'R', desc: '궁극기 (게이지 100%)' },
  { id: 'parry', keyLabel: 'F', desc: '카운터 (노란 구간에 F!)' },
  { id: 'dash', keyLabel: 'Space', desc: '무적 대시' },
  { id: 'pause', keyLabel: 'ESC', desc: '일시정지 · 메뉴 (조작법 / 재시작 / 사운드)' },
]

const ACT2_LEGEND: readonly LegendItem[] = [
  { id: 'move', keyLabel: '↑↓←→ / WASD', desc: '8방향 비행 (Shift: 저속 정밀 회피)' },
  { id: 'attack', keyLabel: 'Q', desc: '자동사격 토글 (기본 ON)' },
  { id: 'skill', keyLabel: 'E', desc: 'FORCE PUSH (관통 파동 + 유도 미사일)' },
  { id: 'ult', keyLabel: 'R', desc: '404 전화면 폭탄 (탄막 소거 + 무적)' },
  { id: 'parry', keyLabel: 'F', desc: '포메이션 전환 (WIDE 확산 ↔ FOCUS 집중 +25%)' },
  { id: 'dash', keyLabel: 'Space', desc: '무적 비행 대시' },
  { id: 'pause', keyLabel: 'ESC', desc: '일시정지 · 메뉴 (조작법 / 재시작 / 사운드)' },
]

export function ControlsGuideModal({ act, onConfirm }: ControlsGuideModalProps) {
  const dismissedRef = useRef(false)
  const [ready, setReady] = useState(false)
  const [hovered, setHovered] = useState<ControlId | null>(null)
  const [touch] = useState(() => isTouchDevice())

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
  const legend = isAct2 ? ACT2_LEGEND : ACT1_LEGEND
  const accentHex = isAct2 ? '#38bdf8' : '#f5c542'
  const accentRgb = isAct2 ? '56, 189, 248' : '245, 197, 66'
  const accentTextClass = isAct2 ? 'text-[#7dd3fc]' : 'text-[#fde68a]'

  const renderKeycap = (k: KeycapDef, key: string) => {
    const active = k.controlId !== undefined
    const isHot = active && hovered === k.controlId
    const basisStyle = k.width ? { flexGrow: k.width, flexBasis: 0 } : { flexGrow: 1, flexBasis: 0 }

    return (
      <div
        key={key}
        style={{
          ...basisStyle,
          ...(active
            ? {
                borderColor: isHot ? '#ffffff' : accentHex,
                background: isHot
                  ? `linear-gradient(180deg, rgba(${accentRgb}, 0.34), rgba(${accentRgb}, 0.16))`
                  : `linear-gradient(180deg, rgba(${accentRgb}, 0.22), rgba(14, 15, 22, 0.96))`,
                boxShadow: isHot
                  ? `0 0 18px rgba(${accentRgb}, 0.8), inset 0 0 10px rgba(${accentRgb}, 0.45), 0 3px 0 rgba(0,0,0,0.65)`
                  : `0 0 12px rgba(${accentRgb}, 0.48), inset 0 0 7px rgba(${accentRgb}, 0.22), 0 3px 0 rgba(0,0,0,0.65)`,
              }
            : {
                boxShadow: 'inset 0 1px 0 rgba(255,255,255,0.05), 0 3px 0 rgba(0,0,0,0.55)',
              }),
        }}
        onMouseEnter={active ? () => setHovered(k.controlId!) : undefined}
        onMouseLeave={active ? () => setHovered(null) : undefined}
        className={`h-8 sm:h-9 rounded-[3px] border flex items-center justify-center font-mono select-none transition-all duration-150 ${
          active
            ? `font-bold text-[11px] sm:text-xs ${accentTextClass} cursor-default`
            : `border-white/10 bg-[#101218]/90 text-white/25 ${k.small ? 'text-[9px] sm:text-[10px]' : 'text-[10px] sm:text-[11px]'}`
        }`}
      >
        {k.label}
      </div>
    )
  }

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={isAct2 ? '2막 조작 안내' : '조작 안내'}
      onMouseDown={(e) => e.stopPropagation()}
      onClick={(e) => e.stopPropagation()}
      className="pointer-events-auto fixed inset-0 z-50 bg-black/80 backdrop-blur-xs flex items-center justify-center px-3 sm:px-4 select-none"
    >
      <div
        className={`relative overflow-y-auto max-h-[92dvh] w-full max-w-[780px] bg-card border rounded-xs p-4 sm:p-6 flex flex-col gap-3.5 sm:gap-4 shadow-[0_28px_80px_rgba(0,0,0,0.92)] ${
          isAct2 ? 'border-[#38bdf8]/60' : 'border-primary/55'
        }`}
      >
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.13]"
          style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
          aria-hidden="true"
        />

        {/* Corner ticks matching Anti-Hero frame aesthetic */}
        <span
          className={`pointer-events-none absolute top-2 left-2 w-3 h-3 border-t border-l ${isAct2 ? 'border-[#38bdf8]/70' : 'border-primary/70'}`}
          aria-hidden="true"
        />
        <span
          className={`pointer-events-none absolute top-2 right-2 w-3 h-3 border-t border-r ${isAct2 ? 'border-[#38bdf8]/70' : 'border-primary/70'}`}
          aria-hidden="true"
        />
        <span
          className={`pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b border-l ${isAct2 ? 'border-[#38bdf8]/70' : 'border-primary/70'}`}
          aria-hidden="true"
        />
        <span
          className={`pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b border-r ${isAct2 ? 'border-[#38bdf8]/70' : 'border-primary/70'}`}
          aria-hidden="true"
        />

        <header className="relative z-10 flex items-start justify-between gap-3 border-b border-hairline pb-3">
          <div className="flex flex-col gap-1">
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
              {touch
                ? isAct2
                  ? '7층부터 강제 포맷으로 스킬이 초기화되며, 양손 터치 컨트롤로 비행·전투합니다.'
                  : '좌측 스틱으로 이동하고 우측 버튼으로 공격·스킬을 사용합니다. 확인을 누르면 바로 시작됩니다.'
                : isAct2
                  ? '7층부터 강제 포맷으로 스킬이 초기화되며, 빛나는 키만으로 전투합니다.'
                  : '빛나는 키만으로 전투할 수 있습니다. 확인을 누르면 바로 시작됩니다.'}
            </p>
          </div>
          <span className="hidden sm:inline-block font-mono text-[10px] tracking-[0.18em] text-on-surface-dim pt-1">
            {touch ? 'TOUCH' : 'KEYBOARD'}
          </span>
        </header>

        {touch ? (
          <div className="relative z-10 grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <div className="rounded-xs border border-hairline bg-surface/85 p-3 flex flex-col gap-1">
              <span className={`font-mono text-[11px] font-bold ${accentTextClass}`}>좌측 플로팅 스틱</span>
              <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                {isAct2
                  ? '드래그로 8방향 비행 · 살짝 밀면 저속 정밀 회피(파란 스틱)'
                  : '드래그로 자유 이동 (화면 왼쪽 하단 어디든 터치 가능)'}
              </p>
            </div>
            <div className="rounded-xs border border-hairline bg-surface/85 p-3 flex flex-col gap-1">
              <span className={`font-mono text-[11px] font-bold ${accentTextClass}`}>우측 멀티터치 버튼</span>
              <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                {isAct2
                  ? '진형(WIDE↔FOCUS) · 폭탄 · PUSH · 대시 (자동사격 기본 ON)'
                  : '공격(꾹) · 대시 · 스킬 · 필살 · 패링 (노란 구간에 패링 점등)'}
              </p>
            </div>
            {isAct2 ? (
              <div className="sm:col-span-2 rounded-xs border border-[#4ade80]/45 bg-[#051412]/85 p-3 flex flex-col gap-1">
                <span className="font-mono text-[11px] font-bold text-[#86efac]">✨ 12층 하단 [영혼의 일격] 버튼</span>
                <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                  진·염라전 결정적 순간에 화면 하단 중앙에 영혼의 일격 터치 버튼이 나타납니다.
                </p>
              </div>
            ) : (
              <div className="sm:col-span-2 rounded-xs border border-primary/40 bg-surface/85 p-3 flex flex-col gap-1">
                <span className="font-mono text-[11px] font-bold text-[#fde68a]">QTE 터치 패드 · 일시정지</span>
                <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                  보스 QTE 패턴 시 하단 중앙에 방향·SPACE 패드가 표시되며, 우측 상단 ⏸ 버튼으로 일시정지할 수 있습니다.
                </p>
              </div>
            )}
          </div>
        ) : (
          <>
            {/* Virtual keyboard deck in Anti-Hero onyx + glowing gold/cyan style */}
            <div
              className="relative z-10 rounded-xs border border-hairline bg-[#08090d]/92 p-2.5 sm:p-3.5 overflow-x-auto"
              style={{
                backgroundImage:
                  'linear-gradient(rgba(255,255,255,0.025) 1px, transparent 1px), linear-gradient(90deg, rgba(255,255,255,0.025) 1px, transparent 1px)',
                backgroundSize: '24px 24px',
              }}
            >
              <div className="flex items-end gap-2 sm:gap-3 min-w-[540px]">
                {/* Main 5-row keyboard block (15u per row) */}
                <div className="flex-1 flex flex-col gap-1.5">
                  {KEYBOARD_ROWS.map((row, rIdx) => (
                    <div key={rIdx} className="flex gap-1.5">
                      {row.map((k, kIdx) => renderKeycap(k, `${rIdx}-${kIdx}`))}
                    </div>
                  ))}
                </div>

                {/* Inverted-T arrow cluster */}
                <div className="shrink-0 w-[108px] sm:w-[120px] flex flex-col gap-1.5">
                  <div className="flex gap-1.5">
                    <div className="flex-1" />
                    {renderKeycap({ label: '↑', controlId: 'move' }, 'arrow-up')}
                    <div className="flex-1" />
                  </div>
                  <div className="flex gap-1.5">
                    {renderKeycap({ label: '←', controlId: 'move' }, 'arrow-left')}
                    {renderKeycap({ label: '↓', controlId: 'move' }, 'arrow-down')}
                    {renderKeycap({ label: '→', controlId: 'move' }, 'arrow-right')}
                  </div>
                </div>
              </div>
            </div>

            {/* Clean uniform key legend (no single key singled out) */}
            <ul className="relative z-10 grid grid-cols-2 sm:grid-cols-3 gap-2">
              {legend.map((item) => {
                const isHot = hovered === item.id
                return (
                  <li
                    key={item.id}
                    onMouseEnter={() => setHovered(item.id)}
                    onMouseLeave={() => setHovered(null)}
                    className={`flex items-center gap-2.5 rounded-xs border px-3 py-2 transition-colors duration-150 bg-surface/85 ${
                      item.id === 'pause' ? 'col-span-2 sm:col-span-3' : ''
                    }`}
                    style={{
                      borderColor: isHot ? accentHex : 'rgba(255,255,255,0.1)',
                    }}
                  >
                    <span
                      className={`font-mono text-[11px] font-bold px-1.5 py-0.5 rounded-[2px] border whitespace-nowrap ${accentTextClass}`}
                      style={{
                        borderColor: `rgba(${accentRgb}, 0.45)`,
                        backgroundColor: `rgba(${accentRgb}, 0.1)`,
                      }}
                    >
                      {item.keyLabel}
                    </span>
                    <span className="font-body text-[11px] sm:text-xs text-on-surface-muted truncate keep-all">
                      {item.desc}
                    </span>
                  </li>
                )
              })}
            </ul>
          </>
        )}

        <footer className="relative z-10 flex items-center justify-between gap-3 pt-1">
          <span className="font-mono text-[10px] text-on-surface-dim keep-all">
            방 클리어마다 자동 저장됩니다 · F5/종료 시 저장 기록에서 직전 라운드부터 이어하기
          </span>
          <button
            type="button"
            onMouseDown={(e) => e.stopPropagation()}
            onClick={(e) => {
              e.stopPropagation()
              confirmOnce()
            }}
            className={`min-h-[40px] px-5 py-2 rounded-xs border font-headline text-sm font-bold transition-colors cursor-pointer whitespace-nowrap ${
              isAct2
                ? 'bg-[#38bdf8] border-[#38bdf8] text-[#061019] hover:bg-[#7dd3fc]'
                : 'bg-primary border-primary text-on-primary hover:brightness-110'
            }`}
          >
            {touch ? '확인' : '확인 (Enter)'}
          </button>
        </footer>
      </div>
    </div>
  )
}
