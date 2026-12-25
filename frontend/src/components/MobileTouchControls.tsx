import { useEffect, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from 'react'
import { AXIS_META, type HudSnapshot } from '../game/types'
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

type ActionIconKind = 'attack' | 'dash' | 'skill' | 'parry' | 'ult' | 'formation' | 'bomb' | 'push'

function ActionIcon({ kind, size, color }: { kind: ActionIconKind; size: number; color: string }) {
  const common = {
    width: size,
    height: size,
    viewBox: '0 0 24 24',
    fill: 'none',
    stroke: color,
    strokeWidth: 2,
    strokeLinecap: 'round' as const,
    strokeLinejoin: 'round' as const,
    'aria-hidden': true as const,
  }

  switch (kind) {
    case 'attack':
      return (
        <svg {...common} strokeWidth={2.2}>
          <path d="M5 19L19 5" />
          <path d="M13 5h6v6" />
          <path d="M5 5l4.5 4.5" />
          <path d="M14.5 14.5L19 19" />
          <path d="M8.5 12.5l3 3" />
        </svg>
      )
    case 'dash':
      return (
        <svg {...common}>
          <path d="M4 12h8" />
          <path d="M11 6l6 6-6 6" />
          <path d="M17 6l5 6-5 6" opacity="0.65" />
        </svg>
      )
    case 'skill':
      return (
        <svg {...common}>
          <path d="M12 2.5L14.8 9.2L21.5 12L14.8 14.8L12 21.5L9.2 14.8L2.5 12L9.2 9.2Z" />
          <circle cx="12" cy="12" r="2" fill={color} stroke="none" />
        </svg>
      )
    case 'parry':
      return (
        <svg {...common}>
          <path d="M12 3l7 3.2v5.4c0 4.5-3 7.9-7 9.4-4-1.5-7-4.9-7-9.4V6.2L12 3z" />
          <path d="M12 7.5v7" strokeWidth={1.8} />
          <path d="M9.5 10.5L12 7.5l2.5 3" strokeWidth={1.8} />
        </svg>
      )
    case 'ult':
      return (
        <svg {...common}>
          <circle cx="12" cy="12" r="4.2" fill={color} fillOpacity="0.22" />
          <path d="M12 2v3.5M12 18.5V22M2 12h3.5M18.5 12H22" />
          <path d="M5 5l2.5 2.5M16.5 16.5L19 19M19 5l-2.5 2.5M7.5 16.5L5 19" />
        </svg>
      )
    case 'formation':
      return (
        <svg {...common}>
          <path d="M12 4l3 6H9l3-6z" />
          <path d="M5 13l2.5 5h-5L5 13z" />
          <path d="M19 13l2.5 5h-5L19 13z" />
          <path d="M8.5 15h7" opacity="0.6" />
        </svg>
      )
    case 'bomb':
      return (
        <svg {...common}>
          <path d="M12 3l2.3 5 5.4.6-4.1 3.7 1.2 5.4L12 15l-4.8 2.7 1.2-5.4-4.1-3.7 5.4-.6L12 3z" />
          <circle cx="12" cy="11.5" r="2.2" fill={color} stroke="none" />
        </svg>
      )
    case 'push':
      return (
        <svg {...common}>
          <path d="M6 16l6-6 6 6" />
          <path d="M6 11l6-6 6 6" opacity="0.7" />
          <path d="M5 20h14" opacity="0.55" />
        </svg>
      )
  }
}

interface TouchButtonHandlers {
  onPointerDown: (ev: ReactPointerEvent<HTMLButtonElement>) => void
  onPointerUp: (ev: ReactPointerEvent<HTMLButtonElement>) => void
  onPointerCancel: (ev: ReactPointerEvent<HTMLButtonElement>) => void
}

interface TouchActionButtonProps {
  size: number
  label: string
  icon: ActionIconKind
  accent: string
  ready?: boolean
  cooldownPct?: number
  pressed: boolean
  primary?: boolean
  highlight?: 'ult' | 'parry'
  badge?: string
  subLabel?: string
  style: CSSProperties
  handlers: TouchButtonHandlers
}

function TouchActionButton({
  size,
  label,
  icon,
  accent,
  ready = true,
  cooldownPct,
  pressed,
  primary = false,
  highlight,
  badge,
  subLabel,
  style,
  handlers,
}: TouchActionButtonProps) {
  const clampedPct =
    cooldownPct === undefined ? undefined : Math.max(0, Math.min(1, cooldownPct))
  const strokeW = primary ? 3.5 : 3
  const ringR = (size - strokeW - 2) / 2
  const ringC = 2 * Math.PI * ringR
  const ringOffset = clampedPct === undefined ? 0 : ringC * (1 - clampedPct)

  const iconColor = !ready
    ? 'rgba(244, 244, 245, 0.5)'
    : highlight === 'parry'
      ? '#fef9c3'
      : primary
        ? '#fff7ed'
        : accent

  const bgGradient = pressed
    ? `radial-gradient(circle at 50% 45%, ${accent}85 0%, rgba(14, 14, 19, 0.94) 80%)`
    : highlight === 'parry'
      ? `radial-gradient(circle at 38% 30%, rgba(254, 240, 138, 0.58) 0%, rgba(120, 82, 8, 0.72) 55%, rgba(10, 10, 14, 0.92) 100%)`
      : primary
        ? `radial-gradient(circle at 35% 26%, ${accent}6b 0%, rgba(44, 12, 16, 0.88) 54%, rgba(9, 9, 13, 0.95) 100%)`
        : ready
          ? `radial-gradient(circle at 36% 28%, ${accent}38 0%, rgba(18, 19, 26, 0.88) 58%, rgba(8, 8, 12, 0.95) 100%)`
          : `radial-gradient(circle at 50% 35%, rgba(24, 24, 30, 0.84) 0%, rgba(7, 7, 10, 0.92) 100%)`

  const boxShadow = pressed
    ? `0 2px 6px rgba(0, 0, 0, 0.8), 0 0 18px ${accent}88, inset 0 2px 6px rgba(0, 0, 0, 0.55)`
    : highlight === 'ult'
      ? `0 6px 16px rgba(0, 0, 0, 0.78), 0 0 22px ${accent}95, inset 0 1px 1px rgba(255, 255, 255, 0.35)`
      : highlight === 'parry'
        ? `0 6px 16px rgba(0, 0, 0, 0.78), 0 0 26px rgba(253, 224, 71, 0.9), inset 0 1px 2px rgba(255, 255, 255, 0.45)`
        : primary
          ? `0 7px 18px rgba(0, 0, 0, 0.82), 0 0 16px ${accent}48, inset 0 1px 1px rgba(255, 255, 255, 0.28)`
          : ready
            ? `0 5px 14px rgba(0, 0, 0, 0.75), 0 0 10px ${accent}2a, inset 0 1px 1px rgba(255, 255, 255, 0.2)`
            : `0 4px 10px rgba(0, 0, 0, 0.65), inset 0 1px 0 rgba(255, 255, 255, 0.08)`

  return (
    <button
      type="button"
      {...handlers}
      aria-label={label}
      className="pointer-events-auto absolute rounded-full flex flex-col items-center justify-center touch-none focus:outline-none"
      style={{
        ...style,
        width: size,
        height: size,
        background: bgGradient,
        border: `1.5px solid ${ready ? (primary ? `${accent}e6` : `${accent}9e`) : 'rgba(255,255,255,0.18)'}`,
        boxShadow,
        opacity: ready || pressed ? 1 : 0.72,
        transform: pressed ? 'scale(0.91)' : 'scale(1)',
        transition: 'transform 80ms ease-out, box-shadow 120ms ease-out, opacity 120ms ease-out',
      }}
    >
      {/* Inner seal hairline ring */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute rounded-full"
        style={{
          inset: primary ? 5 : 4,
          border: `1px solid ${ready ? `${accent}3d` : 'rgba(255,255,255,0.08)'}`,
        }}
      />

      {/* Top specular arc highlight */}
      <span
        aria-hidden="true"
        className="pointer-events-none absolute inset-x-[22%] top-[7%] h-[18%] rounded-full"
        style={{
          background: 'linear-gradient(180deg, rgba(255,255,255,0.22) 0%, transparent 100%)',
        }}
      />

      {/* Ult ready rotating talisman dashed ring */}
      {highlight === 'ult' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full ah-seal-spin"
          style={{
            inset: -5,
            border: `2px dashed ${accent}`,
            opacity: 0.9,
          }}
        />
      )}

      {/* Parry window pulsing aura ring */}
      {highlight === 'parry' && (
        <span
          aria-hidden="true"
          className="pointer-events-none absolute rounded-full ah-parry-ring"
          style={{
            inset: -6,
            border: '2px solid #fef08a',
            boxShadow: '0 0 14px rgba(253,224,71,0.85)',
          }}
        />
      )}

      {/* Clockwise radial cooldown / gauge ring */}
      {clampedPct !== undefined && (
        <svg
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 -rotate-90"
          width={size}
          height={size}
          viewBox={`0 0 ${size} ${size}`}
        >
          <circle
            cx={size / 2}
            cy={size / 2}
            r={ringR}
            fill="none"
            stroke="rgba(255,255,255,0.12)"
            strokeWidth={strokeW}
          />
          <circle
            cx={size / 2}
            cy={size / 2}
            r={ringR}
            fill="none"
            stroke={ready ? accent : `${accent}a8`}
            strokeWidth={strokeW}
            strokeLinecap="round"
            strokeDasharray={ringC}
            strokeDashoffset={ringOffset}
            style={{ transition: 'stroke-dashoffset 80ms linear' }}
          />
        </svg>
      )}

      <span className="relative z-10 flex flex-col items-center justify-center leading-none gap-[2px]">
        <ActionIcon
          kind={icon}
          size={primary ? 24 : subLabel ? 16 : 19}
          color={iconColor}
        />
        <span
          className="ah-touch-label font-bold tracking-[0.02em] leading-none"
          style={{
            fontSize: primary ? 13 : 10.5,
            color: !ready ? 'rgba(244,244,245,0.68)' : primary ? '#ffffff' : '#f4f4f5',
          }}
        >
          {label}
        </span>
        {subLabel && (
          <span
            className="font-mono tabular-nums font-bold leading-none"
            style={{ fontSize: 9.5, color: ready ? accent : 'rgba(253,224,71,0.92)' }}
          >
            {subLabel}
          </span>
        )}
      </span>

      {badge && (
        <span
          className="pointer-events-none absolute -top-1 -right-1 z-20 min-w-[22px] h-[18px] px-1 rounded-full border font-mono text-[10px] font-bold tabular-nums flex items-center justify-center"
          style={{
            backgroundColor: '#0b0b10',
            borderColor: ready ? accent : 'rgba(255,255,255,0.28)',
            color: ready ? '#fff' : 'rgba(244,244,245,0.55)',
            boxShadow: '0 2px 6px rgba(0,0,0,0.8)',
          }}
        >
          {badge}
        </span>
      )}
    </button>
  )
}

export function MobileTouchControls({ hud, hidden }: MobileTouchControlsProps) {
  const [touch] = useState(() => isTouchDevice())
  const stickPointerIdRef = useRef<number | null>(null)
  const stickOriginRef = useRef<{ x: number; y: number } | null>(null)
  const [pressed, setPressed] = useState<Record<string, boolean>>({})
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
      setPressed({})
    }
    return () => {
      virtualInput.active = false
      resetVirtualInput()
      setPressed({})
    }
  }, [touch, hidden])

  if (!touch || hidden || !hud) return null

  const isAct2 = hud.act === 2
  const ultReady = hud.awakeningPct >= 100
  const soulReady = hud.soulCdPct >= 1
  const dashReady = hud.dashCdPct >= 1
  const bombReady = hud.shield > 0
  const parryWindow = Boolean(hud.raidParry?.inWindow)
  const skillAccent = AXIS_META[hud.mainAxis]?.hex ?? '#38bdf8'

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

  const setBtnPressed = (id: string, down: boolean) => {
    setPressed((prev) => (prev[id] === down ? prev : { ...prev, [id]: down }))
  }

  const bindPress = (id: string, key: VirtualPressKey, holdField?: 'attackHeld' | 'fHeld'): TouchButtonHandlers => ({
    onPointerDown: (ev) => {
      ev.stopPropagation()
      ev.currentTarget.setPointerCapture(ev.pointerId)
      setBtnPressed(id, true)
      triggerVirtualPress(key)
      if (holdField) virtualInput[holdField] = true
    },
    onPointerUp: (ev) => {
      ev.stopPropagation()
      setBtnPressed(id, false)
      if (holdField) virtualInput[holdField] = false
    },
    onPointerCancel: (ev) => {
      ev.stopPropagation()
      setBtnPressed(id, false)
      if (holdField) virtualInput[holdField] = false
    },
  })

  const bindHold = (id: string, holdField: 'attackHeld' | 'fHeld'): TouchButtonHandlers => ({
    onPointerDown: (ev) => {
      ev.stopPropagation()
      ev.currentTarget.setPointerCapture(ev.pointerId)
      setBtnPressed(id, true)
      virtualInput[holdField] = true
    },
    onPointerUp: (ev) => {
      ev.stopPropagation()
      setBtnPressed(id, false)
      virtualInput[holdField] = false
    },
    onPointerCancel: (ev) => {
      ev.stopPropagation()
      setBtnPressed(id, false)
      virtualInput[holdField] = false
    },
  })

  const stickDist = Math.hypot(stickState.kx, stickState.ky)
  const stickAngleDeg = (Math.atan2(stickState.ky, stickState.kx) * 180) / Math.PI
  const stickMoved = stickState.active && stickDist > 6
  const stickFocus = virtualInput.focus
  const knobAccent = stickFocus ? '#38bdf8' : '#f5c542'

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
            className="pointer-events-none absolute -translate-x-1/2 -translate-y-1/2 rounded-full"
            style={{
              left: stickState.ox,
              top: stickState.oy,
              width: 112,
              height: 112,
              background:
                'radial-gradient(circle at 50% 50%, rgba(12,13,18,0.5) 0%, rgba(6,6,10,0.78) 72%, rgba(245,197,66,0.14) 100%)',
              border: `1.5px solid ${stickFocus ? 'rgba(56,189,248,0.55)' : 'rgba(245,197,66,0.45)'}`,
              boxShadow: '0 8px 24px rgba(0,0,0,0.68), inset 0 0 18px rgba(0,0,0,0.65)',
            }}
          >
            {/* Cardinal ticks */}
            <span aria-hidden="true" className="absolute left-1/2 top-2 -translate-x-1/2 w-[3px] h-2 rounded-full bg-[#f5c542]/45" />
            <span aria-hidden="true" className="absolute left-1/2 bottom-2 -translate-x-1/2 w-[3px] h-2 rounded-full bg-[#f5c542]/45" />
            <span aria-hidden="true" className="absolute top-1/2 left-2 -translate-y-1/2 w-2 h-[3px] rounded-full bg-[#f5c542]/45" />
            <span aria-hidden="true" className="absolute top-1/2 right-2 -translate-y-1/2 w-2 h-[3px] rounded-full bg-[#f5c542]/45" />

            {/* Act 2 focus precision ring */}
            {isAct2 && (
              <span
                aria-hidden="true"
                className="absolute left-1/2 top-1/2 -translate-x-1/2 -translate-y-1/2 rounded-full border border-dashed"
                style={{
                  width: STICK_MAX_R * FOCUS_THRESHOLD * 2,
                  height: STICK_MAX_R * FOCUS_THRESHOLD * 2,
                  borderColor: stickFocus ? 'rgba(56,189,248,0.85)' : 'rgba(56,189,248,0.35)',
                }}
              />
            )}

            {/* Directional glow arc */}
            {stickMoved && (
              <div
                aria-hidden="true"
                className="absolute inset-[-1px] rounded-full"
                style={{
                  transform: `rotate(${stickAngleDeg + 90}deg)`,
                  border: '2px solid transparent',
                  borderTopColor: knobAccent,
                  filter: `drop-shadow(0 0 6px ${knobAccent})`,
                }}
              />
            )}

            {/* Beveled floating knob */}
            <div
              className="absolute left-1/2 top-1/2 rounded-full flex items-center justify-center"
              style={{
                width: 44,
                height: 44,
                transform: `translate(calc(-50% + ${stickState.kx}px), calc(-50% + ${stickState.ky}px))`,
                background: stickFocus
                  ? 'radial-gradient(circle at 34% 28%, #e0f2fe 0%, #38bdf8 48%, #0c4a6e 100%)'
                  : 'radial-gradient(circle at 34% 28%, #fef3c7 0%, #f5c542 46%, #78350f 100%)',
                border: `1.5px solid ${stickFocus ? 'rgba(224,242,254,0.9)' : 'rgba(254,243,199,0.85)'}`,
                boxShadow: `0 6px 14px rgba(0,0,0,0.82), 0 0 14px ${knobAccent}80, inset 0 1px 2px rgba(255,255,255,0.6)`,
              }}
            >
              {stickFocus ? (
                <span className="font-headline text-[10px] font-bold text-[#04101a] leading-none">
                  저속
                </span>
              ) : (
                <span className="w-3.5 h-3.5 rounded-full border border-[#fff8dc]/55 bg-[#291506]/25" />
              )}
            </div>
          </div>
        ) : (
          <div
            className="pointer-events-none absolute rounded-full flex items-center justify-center"
            style={{
              left: 'max(20px, calc(env(safe-area-inset-left) + 14px))',
              bottom: 'max(18px, calc(env(safe-area-inset-bottom) + 12px))',
              width: 100,
              height: 100,
              background:
                'radial-gradient(circle at 50% 50%, rgba(16,17,24,0.45) 0%, rgba(7,7,11,0.62) 78%, rgba(245,197,66,0.08) 100%)',
              border: '1.5px solid rgba(245,197,66,0.28)',
              boxShadow: '0 6px 18px rgba(0,0,0,0.52), inset 0 0 14px rgba(0,0,0,0.55)',
            }}
          >
            {/* 4-direction subtle chevrons */}
            <svg
              aria-hidden="true"
              className="absolute inset-0 w-full h-full opacity-55"
              viewBox="0 0 100 100"
              fill="none"
              stroke="#f5c542"
              strokeWidth="1.8"
              strokeLinecap="round"
              strokeLinejoin="round"
            >
              <path d="M45 14l5-5 5 5" />
              <path d="M45 86l5 5 5-5" />
              <path d="M14 45l-5 5 5 5" />
              <path d="M86 45l5 5-5 5" />
            </svg>
            {/* Resting center knob */}
            <div
              className="rounded-full flex items-center justify-center"
              style={{
                width: 38,
                height: 38,
                background:
                  'radial-gradient(circle at 35% 30%, rgba(245,197,66,0.45) 0%, rgba(26,22,16,0.92) 72%)',
                border: '1px solid rgba(245,197,66,0.45)',
                boxShadow: '0 4px 10px rgba(0,0,0,0.65), inset 0 1px 1px rgba(255,255,255,0.22)',
              }}
            >
              <span className="w-2 h-2 rounded-full bg-[#f5c542]/75" />
            </div>
            <span className="ah-touch-label absolute bottom-3.5 text-[10px] font-bold text-[#f5e7be]/80 tracking-[0.06em] leading-none">
              이동
            </span>
          </div>
        )}
      </div>

      {/* Act 1 QTE Touch Pad */}
      {hud.raidQte && (
        <div
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 flex items-center gap-2 touch-none"
          style={{ bottom: 'max(10px, env(safe-area-inset-bottom))' }}
        >
          {(
            [
              { label: '←', key: 'ArrowLeft' },
              { label: '↑', key: 'ArrowUp' },
              { label: '↓', key: 'ArrowDown' },
              { label: '→', key: 'ArrowRight' },
              { label: 'SPACE', key: ' ', wide: true },
            ] as const
          ).map((btn) => {
            const qteId = `qte-${btn.key}`
            const isDown = Boolean(pressed[qteId])
            return (
              <button
                key={btn.label}
                type="button"
                onPointerDown={(ev) => {
                  ev.stopPropagation()
                  ev.currentTarget.setPointerCapture(ev.pointerId)
                  setBtnPressed(qteId, true)
                  dispatchVirtualQteKey(btn.key)
                }}
                onPointerUp={(ev) => {
                  ev.stopPropagation()
                  setBtnPressed(qteId, false)
                }}
                onPointerCancel={(ev) => {
                  ev.stopPropagation()
                  setBtnPressed(qteId, false)
                }}
                className={`${
                  'wide' in btn ? 'px-5 text-xs tracking-wider' : 'w-11 text-base'
                } h-11 rounded-xl font-mono font-bold transition-transform touch-none`}
                style={{
                  background: isDown
                    ? 'linear-gradient(180deg, #f5c542 0%, #b45309 100%)'
                    : 'linear-gradient(180deg, rgba(32,28,22,0.92) 0%, rgba(11,10,13,0.95) 100%)',
                  color: isDown ? '#09090b' : '#fde047',
                  border: '1.5px solid rgba(245,197,66,0.72)',
                  boxShadow: isDown
                    ? '0 1px 4px rgba(0,0,0,0.85), inset 0 2px 4px rgba(0,0,0,0.4)'
                    : '0 4px 12px rgba(0,0,0,0.75), inset 0 1px 0 rgba(255,255,255,0.2)',
                  transform: isDown ? 'translateY(1px) scale(0.95)' : 'scale(1)',
                }}
              >
                {btn.label}
              </button>
            )
          })}
        </div>
      )}

      {/* Act 2 Floor 12 [T] Finisher Emergency Button */}
      {isAct2 && hud.finisherReady && (
        <button
          type="button"
          {...bindPress('finisher', 'tPressed')}
          className="pointer-events-auto absolute left-1/2 -translate-x-1/2 z-40 min-w-[184px] px-6 py-2.5 rounded-full touch-none flex flex-col items-center leading-tight"
          style={{
            bottom: 'max(14px, env(safe-area-inset-bottom))',
            background: pressed.finisher
              ? 'radial-gradient(circle at 50% 45%, #4ade80 0%, #065f46 80%)'
              : 'linear-gradient(180deg, rgba(16,66,52,0.96) 0%, rgba(5,20,18,0.98) 100%)',
            border: '2px solid #4ade80',
            boxShadow:
              '0 0 28px rgba(74,222,128,0.72), 0 8px 22px rgba(0,0,0,0.82), inset 0 0 0 2px rgba(253,224,71,0.45)',
            transform: pressed.finisher ? 'scale(0.94)' : 'scale(1)',
            transition: 'transform 80ms ease-out',
          }}
        >
          <span
            aria-hidden="true"
            className="pointer-events-none absolute -inset-1 rounded-full ah-parry-ring"
            style={{ border: '1.5px solid rgba(253,224,71,0.75)' }}
          />
          <span className="ah-touch-label text-sm font-bold text-[#fde047] tracking-wide">
            영혼의 일격
          </span>
          <span className="font-mono text-[10px] font-semibold text-[#86efac] tracking-[0.06em]">
            터치하여 해방
          </span>
        </button>
      )}

      {/* Right bottom thumb-arc action cluster */}
      <div
        className="pointer-events-none absolute touch-none"
        style={{
          right: 'max(12px, env(safe-area-inset-right))',
          bottom: 'max(10px, env(safe-area-inset-bottom))',
          width: isAct2 ? 164 : 222,
          height: isAct2 ? 156 : 164,
        }}
      >
        {isAct2 ? (
          <>
            <TouchActionButton
              size={72}
              label="대시"
              icon="dash"
              accent="#f5c542"
              ready={dashReady}
              cooldownPct={hud.dashCdPct}
              pressed={Boolean(pressed.dash)}
              primary
              style={{ right: 6, bottom: 6 }}
              handlers={bindPress('dash', 'spacePressed')}
            />
            <TouchActionButton
              size={62}
              label="PUSH"
              icon="push"
              accent="#38bdf8"
              ready={soulReady}
              cooldownPct={hud.soulCdPct}
              pressed={Boolean(pressed.push)}
              style={{ right: 91, bottom: 11 }}
              handlers={bindPress('push', 'ePressed')}
            />
            <TouchActionButton
              size={58}
              label="폭탄"
              icon="bomb"
              accent="#f43f5e"
              ready={bombReady}
              badge={`x${hud.shield}`}
              pressed={Boolean(pressed.bomb)}
              style={{ right: 13, bottom: 93 }}
              handlers={bindPress('bomb', 'rPressed')}
            />
            <TouchActionButton
              size={56}
              label="진형"
              icon="formation"
              accent="#fde047"
              ready
              pressed={Boolean(pressed.form)}
              style={{ right: 90, bottom: 86 }}
              handlers={bindPress('form', 'fPressed', 'fHeld')}
            />
          </>
        ) : (
          <>
            <TouchActionButton
              size={82}
              label="공격"
              icon="attack"
              accent="#e63946"
              ready
              pressed={Boolean(pressed.attack)}
              primary
              style={{ right: 4, bottom: 4 }}
              handlers={bindHold('attack', 'attackHeld')}
            />
            <TouchActionButton
              size={58}
              label="대시"
              icon="dash"
              accent="#f5c542"
              ready={dashReady}
              cooldownPct={hud.dashCdPct}
              pressed={Boolean(pressed.dash)}
              style={{ right: 99, bottom: 7 }}
              handlers={bindPress('dash', 'spacePressed')}
            />
            <TouchActionButton
              size={60}
              label="스킬"
              icon="skill"
              accent={skillAccent}
              ready={soulReady}
              cooldownPct={hud.soulCdPct}
              pressed={Boolean(pressed.skill)}
              style={{ right: 86, bottom: 78 }}
              handlers={bindPress('skill', 'ePressed')}
            />
            <TouchActionButton
              size={56}
              label="패링"
              icon="parry"
              accent="#fde047"
              ready
              highlight={parryWindow ? 'parry' : undefined}
              pressed={Boolean(pressed.parry)}
              style={{ right: 14, bottom: 100 }}
              handlers={bindPress('parry', 'fPressed', 'fHeld')}
            />
            <TouchActionButton
              size={58}
              label="필살"
              icon="ult"
              accent="#f5c542"
              ready={ultReady}
              cooldownPct={hud.awakeningPct / 100}
              subLabel={!ultReady ? `${hud.awakeningPct}%` : undefined}
              highlight={ultReady ? 'ult' : undefined}
              pressed={Boolean(pressed.ult)}
              style={{ right: 157, bottom: 57 }}
              handlers={bindPress('ult', 'rPressed')}
            />
          </>
        )}
      </div>
    </div>
  )
}
