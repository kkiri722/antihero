import React, { useCallback, useEffect, useRef, useState } from 'react'

interface SelfScanTalismanOverlayProps {
  /** 표시 여부 (닫아도 attemptCount를 유지해 2·3회차 누적) */
  isOpen: boolean
  /** 누적 횟수 (1 이상이면 해당 단계까지 부적 겹쳐 붙이기) */
  attemptCount: number
  /** 부적 떼기 완료 시 콜백 */
  onDismiss: () => void
  /** 고퀄리티 한지 404 부적 이미지 경로 */
  talismanSrc?: string
  /** 선택: 투명화된 분노 마스코트 WebP/GIF 경로 */
  mascotSrc?: string
}

const LAYER_OFFSETS = [
  {
    tiltDeg: -3,
    offsetX: 0,
    offsetY: 0,
    caption: '내가 내 집을 부수겠냐. 네 사이트 URL이나 가져와.',
  },
  {
    tiltDeg: 4.5,
    offsetX: 16,
    offsetY: -10,
    caption: '진짜 맞을래? 두 번째다. 서버 터지면 네가 낼 거야?',
  },
  {
    tiltDeg: -6,
    offsetX: -14,
    offsetY: 12,
    caption: '파업한다. 네 사이트나 가져와.',
  },
]

export const SelfScanTalismanOverlay: React.FC<SelfScanTalismanOverlayProps> = ({
  isOpen,
  attemptCount,
  onDismiss,
  talismanSrc = '/mascot/talisman-404.webp',
  mascotSrc,
}) => {
  const [peeling, setPeeling] = useState(false)
  const peelTimerRef = useRef<number | null>(null)
  const active = isOpen && attemptCount > 0

  const handlePeel = useCallback(() => {
    if (peeling) return
    setPeeling(true)
    peelTimerRef.current = window.setTimeout(() => {
      peelTimerRef.current = null
      setPeeling(false)
      onDismiss()
    }, 290)
  }, [peeling, onDismiss])

  useEffect(() => {
    if (!active) {
      if (peelTimerRef.current !== null) {
        window.clearTimeout(peelTimerRef.current)
        peelTimerRef.current = null
      }
      setPeeling(false)
      return
    }
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') handlePeel()
    }
    window.addEventListener('keydown', handleKeyDown)
    return () => {
      window.removeEventListener('keydown', handleKeyDown)
    }
  }, [active, handlePeel])

  useEffect(() => {
    return () => {
      if (peelTimerRef.current !== null) {
        window.clearTimeout(peelTimerRef.current)
      }
    }
  }, [])

  if (!active) return null

  const visibleLayers = Array.from(
    { length: Math.min(attemptCount, LAYER_OFFSETS.length) },
    (_, idx) => LAYER_OFFSETS[idx]
  )
  const currentCaption = visibleLayers[visibleLayers.length - 1].caption

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="404 부적 경고"
      className="fixed inset-0 z-50 overflow-hidden flex flex-col items-center justify-center gap-3 bg-black/82 p-3 sm:p-4 backdrop-blur-[3px] animate-impact-shake"
      onClick={handlePeel}
    >
      {/* 화면 꽉 차는 고해상도 한지 부적 이미지 스택 영역 */}
      <div
        className="relative flex h-[min(78vh,740px)] w-[min(90vw,440px)] items-center justify-center"
        onClick={(e) => e.stopPropagation()}
      >
        {visibleLayers.map((layer, index) => {
          const isTop = index === visibleLayers.length - 1
          return (
            <img
              key={`${index}-${attemptCount}`}
              src={talismanSrc}
              alt="404 경고 한지 부적 — 감히 내 주소를 넣어??"
              draggable={false}
              onClick={handlePeel}
              style={
                {
                  '--tilt': `${layer.tiltDeg}deg`,
                  marginLeft: `${layer.offsetX}px`,
                  marginTop: `${layer.offsetY}px`,
                } as React.CSSProperties
              }
              className={[
                'absolute inset-0 h-full w-full cursor-pointer object-contain select-none drop-shadow-[0_28px_48px_rgba(0,0,0,0.85)]',
                peeling ? 'animate-talisman-peel' : 'animate-talisman-slam',
                isTop ? 'z-20' : 'z-10 brightness-75',
              ].join(' ')}
            />
          )
        })}

        {/* 대형 마스코트: 부적 우측 하단 바깥으로 시원하게 걸쳐 배치 */}
        {mascotSrc && (
          <img
            src={mascotSrc}
            alt="극대노한 404 저승사자"
            draggable={false}
            className="pointer-events-none absolute -right-4 -bottom-4 z-30 h-40 w-40 object-contain drop-shadow-[0_12px_24px_rgba(0,0,0,0.9)] sm:-right-12 sm:-bottom-6 sm:h-52 sm:w-52"
          />
        )}
      </div>

      {/* 부적 외부 하단 컨트롤 (아트워크를 가리지 않도록 분리) */}
      <div
        className="relative z-30 flex flex-col items-center gap-2.5 text-center"
        onClick={(e) => e.stopPropagation()}
      >
        <p className="px-4 keep-all text-balance sm:whitespace-nowrap text-sm font-medium text-amber-200/90 sm:text-base">
          {currentCaption}
        </p>
        <button
          type="button"
          onClick={handlePeel}
          className="cursor-pointer rounded-md border border-amber-400/50 bg-zinc-950/90 px-5 py-2.5 text-sm font-bold text-amber-300 shadow-lg transition hover:border-amber-300 hover:bg-amber-400 hover:text-zinc-950 active:scale-95"
        >
          부적 떼고 잘못했다고 빌기
        </button>
      </div>
    </div>
  )
}
