import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react'
import type { HudSnapshot } from '../game/types'
import {
  dispatchVirtualQteKey,
  isTouchDevice,
  resetVirtualInput,
  triggerVirtualPress,
  virtualInput,
  type VirtualPressKey,
} from '../game/virtualInput'

interface MobileTouchControlsProps {
  hud: HudSnapshot | null
  hidden: boolean
}

const STICK_MAX_R = 44
const FOCUS_THRESHOLD = 0.62

export function MobileTouchControls({ hud, hidden }: MobileTouchControlsProps) {
  const [touch] = useState(() => isTouchDevice())
  const stickPointerIdRef = useRef<number | null>(null)
  const stickOriginRef = useRef<{ x: number; y: number } | null>(null)
  const [stickState, setStickState] = useState<{
    active: boolean
    ox: number
    oy: number
    kx: number
    ky: number
  }>({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 })

  useEffect(() => {
    if (!touch) return
    virtualInput.active = !hidden
    if (hidden) {
      resetVirtualInput()
      stickPointerIdRef.current = null
      stickOriginRef.current = null
      setStickState({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 })
    }
    return () => {
      virtualInput.active = false
      resetVirtualInput()
    }
  }, [touch, hidden])

  if (!touch || hidden || !hud) return null

  const isAct2 = hud.act === 2
  const ultReady = hud.awakeningPct >= 100
  const soulReady = hud.soulCdPct >= 1
  const dashReady = hud.dashCdPct >= 1
  const bombReady = hud.shield > 0
  const parryWindow = Boolean(hud.raidParry?.inWindow)

  const handleStickDown = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (stickPointerIdRef.current !== null) return
    ev.stopPropagation()
    ev.currentTarget.setPointerCapture(ev.pointerId)
    const rect = ev.currentTarget.getBoundingClientRect()
    const ox = ev.clientX - rect.left
    const oy = ev.clientY - rect.top
    stickPointerIdRef.current = ev.pointerId
    stickOriginRef.current = { x: ox, y: oy }
    virtualInput.moveX = 0
    virtualInput.moveY = 0
    virtualInput.focus = false
    setStickState({ active: true, ox, oy, kx: 0, ky: 0 })
  }

  const handleStickMove = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.pointerId !== stickPointerIdRef.current || !stickOriginRef.current) return
    ev.stopPropagation()
    const rect = ev.currentTarget.getBoundingClientRect()
    const dx = ev.clientX - rect.left - stickOriginRef.current.x
    const dy = ev.clientY - rect.top - stickOriginRef.current.y
    const dist = Math.hypot(dx, dy)
    const clamped = Math.min(STICK_MAX_R, dist)
    const ang = dist > 0.001 ? Math.atan2(dy, dx) : 0
    const kx = Math.cos(ang) * clamped
    const ky = Math.sin(ang) * clamped
    const norm = clamped / STICK_MAX_R
    virtualInput.moveX = norm > 0.14 ? kx / STICK_MAX_R : 0
    virtualInput.moveY = norm > 0.14 ? ky / STICK_MAX_R : 0
    virtualInput.focus = isAct2 && norm > 0.14 && norm < FOCUS_THRESHOLD
    setStickState({ active: true, ox: stickOriginRef.current.x, oy: stickOriginRef.current.y, kx, ky })
  }

  const handleStickEnd = (ev: ReactPointerEvent<HTMLDivElement>) => {
    if (ev.pointerId !== stickPointerIdRef.current) return
    ev.stopPropagation()
    stickPointerIdRef.current = null
    stickOriginRef.current = null
    virtualInput.moveX = 0
    virtualInput.moveY = 0
    virtualInput.focus = false
    setStickState({ active: false, ox: 0, oy: 0, kx: 0, ky: 0 })
  }

  const bindPress = (key: VirtualPressKey, holdField?: 'attackHeld' | 'fHeld') => ({
    onPointerDown: (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.stopPropagation()
      ev.currentTarget.setPointerCapture(ev.pointerId)
      triggerVirtualPress(key)
      if (holdField) virtualInput[holdField] = true
    },
    onPointerUp: (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.stopPropagation()
      if (holdField) virtualInput[holdField] = false
    },
    onPointerCancel: (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.stopPropagation()
      if (holdField) virtualInput[holdField] = false
    },
  })

  const bindHold = (holdField: 'attackHeld' | 'fHeld') => ({
    onPointerDown: (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.stopPropagation()
      ev.currentTarget.setPointerCapture(ev.pointerId)
      virtualInput[holdField] = true
    },
    onPointerUp: (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.stopPropagation()
      virtualInput[holdField] = false
    },
    onPointerCancel: (ev: ReactPointerEvent<HTMLButtonElement>) => {
      ev.stopPropagation()
      virtualInput[holdField] = false
    },
  })

  return (
    <div className="pointer-events-none absolute inset-0 z-30 select-none">
      {/* Left half: floating virtual joystick zone */}
      <div
        className="pointer-events-auto absolute left-0 bottom-0 w-[44%] h-[62%] touch-none"
        style={{ paddingLeft: 'env(safe-area-inset-left)', paddingBottom: 'env(safe-area-inset-bottom)' }}
        onPointerDown={handleStickDown}
        onPointerMove={handleStickMove}
        onPointerUp={handleStickEnd}
        onPointerCancel={handleStickEnd}
      >
        {stickState.active ? (
          <div
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-white/35 bg-black/25 backdrop-blur-[2px]"
            style={{
              left: stickState.ox,
              top: stickState.oy,
              width: STICK_MAX_R * 2,
              height: STICK_MAX_R * 2,
            }}
          >
            <div
              className={`absolute left-1/2 top-1/2 rounded-full border border-white/60 flex items-center justify-center ${
                virtualInput.focus ? 'bg-[#38bdf8]/75' : 'bg-[#f5c542]/70'
              }`}
              style={{
                width: 34,
                height: 34,
                transform: `translate(calc(-50% + ${stickState.kx}px), calc(-50% + ${stickState.ky}px))`,
              }}
            >
              {virtualInput.focus && (
                <span className="font-mono text-[9px] font-bold text-[#051018] leading-none">
                  저속
                </span>
              )}
            </div>
          </div>
        ) : (
          <div className="pointer-events-none absolute left-8 bottom-8 w-[84px] h-[84px] rounded-full border border-white/20 bg-black/15 flex items-center justify-center">
            <span className="font-mono text-[10px] text-white/45">MOVE</span>
          </div>
        )}
      </div>

      {/* Act 1 QTE Touch Pad */}
      {hud.raidQte && (
        <div
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-4 flex items-center gap-2 touch-none"
          style={{ paddingBottom: 'env(safe-area-inset-bottom)' }}
        >
          {(
            [
              { label: '←', key: 'ArrowLeft' },
              { label: '↑', key: 'ArrowUp' },
              { label: '↓', key: 'ArrowDown' },
              { label: '→', key: 'ArrowRight' },
              { label: 'SPACE', key: ' ', wide: true },
            ] as const
          ).map((btn) => (
            <button
              key={btn.label}
              type="button"
              onPointerDown={(ev) => {
                ev.stopPropagation()
                dispatchVirtualQteKey(btn.key)
              }}
              className={`${
                'wide' in btn ? 'px-5' : 'w-12'
              } h-12 rounded-xl border border-[#f5c542]/70 bg-black/65 active:bg-[#f5c542]/80 active:text-black font-mono text-sm font-bold text-[#fde047] backdrop-blur-sm`}
            >
              {btn.label}
            </button>
          ))}
        </div>
      )}

      {/* Act 2 Floor 12 [T] Finisher Emergency Button */}
      {isAct2 && hud.finisherReady && (
        <button
          type="button"
          {...bindPress('tPressed')}
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 bottom-4 z-40 min-w-[176px] px-6 py-3 rounded-full border-2 border-[#4ade80] bg-[#051412]/95 text-[#fde047] font-headline text-sm font-bold shadow-[0_0_28px_rgba(74,222,128,0.75)] animate-pulse active:scale-95 touch-none flex flex-col items-center leading-tight"
          style={{ marginBottom: 'env(safe-area-inset-bottom)' }}
        >
          <span>✨ 영혼의 일격</span>
          <span className="font-mono text-[10px] font-semibold text-[#86efac] tracking-wide">
            터치하여 해방
          </span>
        </button>
      )}

      {/* Right bottom action cluster */}
      <div
        className="pointer-events-none absolute right-3 bottom-3 sm:right-4 sm:bottom-4 flex flex-col items-end gap-2 sm:gap-2.5 touch-none"
        style={{
          paddingRight: 'env(safe-area-inset-right)',
          paddingBottom: 'env(safe-area-inset-bottom)',
        }}
      >
        {isAct2 ? (
          <>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                {...bindPress('fPressed', 'fHeld')}
                className="pointer-events-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full border border-[#fde047]/65 bg-black/45 active:bg-[#fde047]/70 text-[#fde047] active:text-black font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px]"
              >
                진형
              </button>
              <button
                type="button"
                {...bindPress('rPressed')}
                className={`pointer-events-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full border font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px] transition-opacity ${
                  bombReady
                    ? 'border-[#f43f5e]/80 bg-black/45 active:bg-[#f43f5e]/80 text-[#fda4af] active:text-white shadow-[0_0_12px_rgba(244,63,94,0.3)]'
                    : 'border-white/25 bg-black/40 text-white/50 opacity-55'
                }`}
              >
                폭탄
                <span className="block text-[9px] text-white/80">x{hud.shield}</span>
              </button>
            </div>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                {...bindPress('ePressed')}
                className={`pointer-events-auto w-14 h-14 sm:w-16 sm:h-16 rounded-full border font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px] transition-opacity ${
                  soulReady
                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 active:bg-[#38bdf8]/80 text-[#7dd3fc] active:text-black shadow-[0_0_16px_rgba(56,189,248,0.45)]'
                    : 'border-[#38bdf8]/40 bg-black/45 text-[#7dd3fc]/60 opacity-55'
                }`}
              >
                PUSH
              </button>
              <button
                type="button"
                {...bindPress('spacePressed')}
                className={`pointer-events-auto w-14 h-14 sm:w-16 sm:h-16 rounded-full border-2 font-mono text-[11px] sm:text-xs font-bold backdrop-blur-[2px] transition-opacity ${
                  dashReady
                    ? 'border-[#f5c542]/85 bg-black/45 active:bg-[#f5c542]/80 text-[#fde047] active:text-black'
                    : 'border-[#f5c542]/35 bg-black/40 text-[#fde047]/55 opacity-55'
                }`}
              >
                대시
              </button>
            </div>
          </>
        ) : (
          <>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                {...bindPress('fPressed', 'fHeld')}
                className={`pointer-events-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full border font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px] ${
                  parryWindow
                    ? 'border-[#fde047] bg-[#fde047]/35 text-[#fef08a] shadow-[0_0_18px_rgba(253,224,71,0.75)] animate-pulse'
                    : 'border-[#fde047]/65 bg-black/45 active:bg-[#fde047]/75 text-[#fde047] active:text-black'
                }`}
              >
                패링
              </button>
              <button
                type="button"
                {...bindPress('rPressed')}
                className={`pointer-events-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full border font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px] ${
                  ultReady
                    ? 'border-[#f5c542] bg-[#f5c542]/30 text-[#fde047] shadow-[0_0_16px_rgba(245,197,66,0.55)] animate-pulse'
                    : 'border-white/30 bg-black/45 text-white/65 opacity-60'
                }`}
              >
                필살
              </button>
            </div>
            <div className="flex items-center gap-2 sm:gap-2.5">
              <button
                type="button"
                {...bindPress('ePressed')}
                className={`pointer-events-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full border font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px] transition-opacity ${
                  soulReady
                    ? 'border-[#38bdf8] bg-[#38bdf8]/20 active:bg-[#38bdf8]/75 text-[#7dd3fc] active:text-black shadow-[0_0_14px_rgba(56,189,248,0.4)]'
                    : 'border-[#38bdf8]/40 bg-black/45 text-[#7dd3fc]/60 opacity-55'
                }`}
              >
                스킬
              </button>
              <button
                type="button"
                {...bindPress('spacePressed')}
                className={`pointer-events-auto w-12 h-12 sm:w-14 sm:h-14 rounded-full border font-mono text-[10px] sm:text-[11px] font-bold backdrop-blur-[2px] transition-opacity ${
                  dashReady
                    ? 'border-[#f5c542]/80 bg-black/45 active:bg-[#f5c542]/80 text-[#fde047] active:text-black'
                    : 'border-[#f5c542]/35 bg-black/40 text-[#fde047]/55 opacity-55'
                }`}
              >
                대시
              </button>
              <button
                type="button"
                {...bindHold('attackHeld')}
                className="pointer-events-auto w-16 h-16 sm:w-[74px] sm:h-[74px] rounded-full border-2 border-[#f43f5e]/85 bg-[#f43f5e]/20 active:bg-[#f43f5e]/70 text-white font-headline text-xs sm:text-sm font-bold backdrop-blur-[2px]"
              >
                공격
              </button>
            </div>
          </>
        )}
      </div>
    </div>
  )
}
