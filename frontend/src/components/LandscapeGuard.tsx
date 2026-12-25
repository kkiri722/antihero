import { useCallback, useEffect, useState } from 'react'
import { isTouchDevice } from '../game/virtualInput'

interface LandscapeGuardProps {
  onPortraitChange?: (isPortrait: boolean) => void
}

function checkIsPortraitTouch(): boolean {
  if (typeof window === 'undefined') return false
  return isTouchDevice() && window.innerHeight > window.innerWidth
}

export function LandscapeGuard({ onPortraitChange }: LandscapeGuardProps) {
  const [portrait, setPortrait] = useState(checkIsPortraitTouch)

  useEffect(() => {
    const update = () => {
      const next = checkIsPortraitTouch()
      setPortrait(next)
      onPortraitChange?.(next)
    }
    update()
    window.addEventListener('resize', update)
    window.addEventListener('orientationchange', update)
    return () => {
      window.removeEventListener('resize', update)
      window.removeEventListener('orientationchange', update)
    }
  }, [onPortraitChange])

  const lockLandscape = useCallback(async () => {
    try {
      const docEl = document.documentElement as HTMLElement & {
        webkitRequestFullscreen?: () => Promise<void> | void
      }
      if (!document.fullscreenElement) {
        if (docEl.requestFullscreen) await docEl.requestFullscreen()
        else if (docEl.webkitRequestFullscreen) await docEl.webkitRequestFullscreen()
      }
    } catch {
      // Fullscreen may be unavailable on iOS Safari; proceed cleanly.
    }
    try {
      const orient = screen.orientation as ScreenOrientation & {
        lock?: (mode: 'landscape') => Promise<void>
      }
      if (orient?.lock) await orient.lock('landscape')
    } catch {
      // Orientation lock requires supported browsers / fullscreen.
    }
  }, [])

  if (!portrait) return null

  return (
    <div
      className="fixed inset-0 z-[100] bg-[#050507]/98 backdrop-blur-md flex flex-col items-center justify-center gap-5 px-6 text-center select-none"
      role="alertdialog"
      aria-label="가로모드 전환 안내"
    >
      <div className="w-20 h-12 rounded-lg border-2 border-[#f5c542] flex items-center justify-center animate-pulse shadow-[0_0_24px_rgba(245,197,66,0.28)]">
        <span className="font-mono text-xs font-bold text-[#fde047]">16:9</span>
      </div>
      <div className="flex flex-col gap-1.5">
        <h2 className="font-headline text-xl font-bold text-on-surface keep-all">
          기기를 가로로 돌려주세요
        </h2>
        <p className="font-body text-sm text-on-surface-muted keep-all">
          Anti-Hero는 가로모드 전용입니다.
        </p>
      </div>
      <button
        type="button"
        onClick={() => void lockLandscape()}
        className="px-5 py-2.5 rounded-full bg-[#f5c542] text-[#080808] font-headline text-sm font-bold shadow-[0_0_20px_rgba(245,197,66,0.35)] active:scale-95 transition-transform cursor-pointer"
      >
        전체화면 · 가로 고정
      </button>
    </div>
  )
}
