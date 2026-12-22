import { useCallback, useEffect, useRef, useState } from 'react'
import { CUTSCENE_VIDEO_FILTERS, CutsceneAtmosphere } from './CutsceneAtmosphere'

interface Act2TransitionCutsceneProps {
  onComplete: () => void
}

interface SubCue {
  readonly start: number
  readonly end: number
  readonly tag: string
  readonly lead?: string
  readonly line: string
}

const SUB_CUES: readonly SubCue[] = [
  {
    start: 0,
    end: 5.0,
    tag: 'ACT 1 FINALE · FORCE FORMAT',
    lead: '"지우면 편해진다."',
    line: '심판석은 깨졌지만, 염라대왕은 최상위 권한으로 강제 포맷을 집행했다.',
  },
  {
    start: 5.0,
    end: 11.5,
    tag: '스킬 강제 초기화',
    line: '1막 동안 쌓아 올린 영혼 낙인이 모두 업경대 균열 속으로 빨려 들어갔다… 단 하나의 잔향을 제외하고.',
  },
  {
    start: 11.5,
    end: 16.4,
    tag: '/dev/null 수직 갱도',
    line: '바닥이 무너지며 사공사자와 망령이 삭제된 심연으로 추락한다.',
  },
  {
    start: 16.4,
    end: 25.0,
    tag: '제2막 개막 · 7층 휴지통 지옥',
    lead: '"디스크는 비웠지만, Reflog까지 지우진 못했다."',
    line: '삭제된 심연에서 다시 일어선 사공사자. 2막 [7~12층]이 해금되었습니다.',
  },
]

export function Act2TransitionCutscene({ onComplete }: Act2TransitionCutsceneProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null)
  const completedRef = useRef(false)
  const [muted, setMuted] = useState(false)
  const [currentTime, setCurrentTime] = useState(0)
  const [duration, setDuration] = useState(24.2)

  const finish = useCallback(() => {
    if (completedRef.current) return
    completedRef.current = true
    videoRef.current?.pause()
    onComplete()
  }, [onComplete])

  useEffect(() => {
    const v = videoRef.current
    if (!v) return
    v.currentTime = 0
    v.muted = muted
    const p = v.play()
    if (p) {
      p.catch(() => {
        v.muted = true
        setMuted(true)
        v.play().catch(() => {
          // Allow user skip via click or Escape
        })
      })
    }
  }, [])

  useEffect(() => {
    if (videoRef.current) videoRef.current.muted = muted
  }, [muted])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault()
        finish()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [finish])

  const activeCue =
    SUB_CUES.find((c) => currentTime >= c.start && currentTime < c.end) ?? SUB_CUES[SUB_CUES.length - 1]
  const pct = duration > 0 ? Math.min(100, Math.round((currentTime / duration) * 100)) : 0

  return (
    <div
      className="fixed inset-0 z-50 bg-black overflow-hidden select-none cursor-pointer"
      onClick={finish}
      role="dialog"
      aria-label="2막 전환 컷신"
    >
      <video
        ref={videoRef}
        src="/game/cutscenes/act2-transition.mp4"
        playsInline
        preload="auto"
        muted={muted}
        onLoadedMetadata={(ev) => {
          if (ev.currentTarget.duration > 0) setDuration(ev.currentTarget.duration)
        }}
        onTimeUpdate={(ev) => setCurrentTime(ev.currentTarget.currentTime)}
        onEnded={finish}
        className="absolute inset-0 w-full h-full object-cover"
        style={{ filter: CUTSCENE_VIDEO_FILTERS.act2 }}
      />

      <CutsceneAtmosphere variant="act2" />

      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-20"
        style={{ background: 'linear-gradient(to bottom, rgba(4,6,10,0.72), transparent)' }}
        aria-hidden="true"
      />

      <div
        className="absolute top-5 right-5 z-30 flex items-center gap-2"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={() => setMuted((m) => !m)}
          className="px-3 py-1.5 rounded-xs bg-surface/80 border border-hairline hover:border-primary font-mono text-xs text-on-surface transition-colors cursor-pointer"
        >
          {muted ? '음소거' : '소리 켜짐'}
        </button>
        <button
          type="button"
          onClick={finish}
          className="px-3.5 py-1.5 rounded-xs bg-surface/80 border border-hairline hover:border-danger hover:text-danger font-mono text-xs text-on-surface transition-colors cursor-pointer"
        >
          건너뛰기 (ESC)
        </button>
      </div>

      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-24 pb-7 px-5 sm:px-10 flex flex-col items-center gap-4"
        style={{ background: 'linear-gradient(to top, rgba(4,6,10,0.92) 0%, rgba(4,6,10,0.65) 55%, transparent 100%)' }}
      >
        <div className="relative overflow-hidden w-full max-w-[820px] rounded-xs border border-hairline/80 bg-surface/65 backdrop-blur-[2px] px-5 sm:px-7 py-4 flex flex-col gap-1.5">
          <div
            className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.06]"
            style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
            aria-hidden="true"
          />
          <span className="relative z-10 font-mono text-[11px] font-bold text-primary tracking-wider">
            {activeCue.tag}
          </span>
          {activeCue.lead && (
            <p className="relative z-10 font-headline text-lg sm:text-xl font-bold text-on-surface keep-all">
              {activeCue.lead}
            </p>
          )}
          <p className="relative z-10 font-body text-sm sm:text-[16px] text-on-surface/95 leading-relaxed keep-all">
            {activeCue.line}
          </p>
        </div>

        <div className="w-full max-w-[820px] flex flex-col gap-2">
          <div className="h-1 bg-on-surface/20 overflow-hidden rounded-full">
            <div className="h-full bg-danger transition-[width] duration-100" style={{ width: `${pct}%` }} />
          </div>
          <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-dim">
            <span>클릭 / Space / ESC 결과 화면으로</span>
            <span>{Math.floor(currentTime)}s / {Math.round(duration)}s</span>
          </div>
        </div>
      </div>
    </div>
  )
}
