import { useCallback, useEffect, useRef, useState } from 'react'

interface IntroCutsceneProps {
  repoLabel?: string | null
  onComplete: () => void
}

interface CutDef {
  src: string
  tag: string
  lead?: string
  line: string
}

export function IntroCutscene({ repoLabel, onComplete }: IntroCutsceneProps) {
  const [idx, setIdx] = useState(0)
  const [muted, setMuted] = useState(false)
  const [progress, setProgress] = useState(0)
  const videoRefs = useRef<(HTMLVideoElement | null)[]>([null, null, null, null])
  const completedRef = useRef(false)

  const finish = useCallback(() => {
    if (completedRef.current) return
    completedRef.current = true
    for (const v of videoRefs.current) {
      if (v) v.pause()
    }
    onComplete()
  }, [onComplete])

  const cuts: CutDef[] = [
    {
      src: '/game/cutscenes/cinema1.mp4',
      tag: '01 / 04 · 404 나루터',
      line: '바이브코딩 대홍수 이후, 태어나자마자 버려진 코드들이 매일 밤 404 나루터로 쏟아진다. 원래 난 낮잠이나 자던 한량 뱃사공이었는데.',
    },
    {
      src: '/game/cutscenes/cinema2.mp4',
      tag: '02 / 04 · 염라의 포맷 영장',
      line: "저승 서버가 터지자 염라대왕이 영장을 내렸다. '미완성, 스타 0개, 방치된 레포 — 전부 지옥 6층에 가두고 영구 포맷(FORMAT)하라.'",
    },
    {
      src: '/game/cutscenes/cinema3.mp4',
      tag: '03 / 04 · 미련의 불씨',
      line: repoLabel
        ? `다들 쓰레기 코드라 버렸지. 근데 만져보면 아직 뜨거워. 새벽까지 붙잡고 있던 미련이 남았거든… 일어나라, ${repoLabel}.`
        : '다들 쓰레기 코드라 버렸지. 근데 만져보면 아직 뜨거워. 새벽까지 붙잡고 있던 미련이 남았거든… 좋아, 일단 내 부적부터 믿고 따라와.',
    },
    {
      src: '/game/cutscenes/cinema4.mp4',
      tag: '04 / 04 · 1층 나태지옥',
      lead: '"이것들은 죄가 아니라 미련이다."',
      line: '포맷당하기 전에 1층 나태지옥부터 뒤엎으러 간다.',
    },
  ]

  const advance = useCallback(() => {
    setProgress(0)
    if (idx < cuts.length - 1) {
      setIdx(idx + 1)
    } else {
      finish()
    }
  }, [idx, cuts.length, finish])

  useEffect(() => {
    videoRefs.current.forEach((v, i) => {
      if (!v) return
      if (i !== idx) {
        v.pause()
        v.currentTime = 0
      }
    })
    const active = videoRefs.current[idx]
    if (!active) return
    active.currentTime = 0
    active.muted = muted
    const playPromise = active.play()
    if (playPromise) {
      playPromise.catch(() => {
        active.muted = true
        setMuted(true)
        active.play().catch(() => {
          // Allow user click/Space advance even if playback is blocked
        })
      })
    }
  }, [idx])

  useEffect(() => {
    const active = videoRefs.current[idx]
    if (active) active.muted = muted
  }, [muted, idx])

  useEffect(() => {
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') {
        ev.preventDefault()
        finish()
      } else if (ev.key === ' ' || ev.key === 'Enter' || ev.key === 'ArrowRight') {
        ev.preventDefault()
        advance()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [advance, finish])

  const cut = cuts[idx]

  return (
    <div
      className="fixed inset-0 z-50 bg-black overflow-hidden select-none cursor-pointer"
      onClick={advance}
      role="dialog"
      aria-label="오프닝 컷신"
    >
      {/* Video-only 4-cut crossfade stack (no still images) */}
      {cuts.map((c, i) => (
        <video
          key={c.src}
          ref={(el) => {
            videoRefs.current[i] = el
          }}
          src={c.src}
          preload={i === idx || i === idx + 1 ? 'auto' : 'metadata'}
          playsInline
          muted={muted}
          onTimeUpdate={(ev) => {
            if (i !== idx) return
            const v = ev.currentTarget
            if (v.duration > 0) setProgress(Math.min(1, v.currentTime / v.duration))
          }}
          onEnded={() => {
            if (i === idx) advance()
          }}
          className={`absolute inset-0 w-full h-full object-cover transition-opacity duration-300 ${
            i === idx ? 'opacity-100 z-10' : 'opacity-0 z-0 pointer-events-none'
          }`}
        />
      ))}

      {/* Subtle top-down dark fade for controls */}
      <div
        className="pointer-events-none absolute inset-x-0 top-0 h-28 z-20"
        style={{ background: 'linear-gradient(to bottom, rgba(4,6,10,0.72), transparent)' }}
        aria-hidden="true"
      />

      {/* Top-right controls */}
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

      {/* Bottom subtitle + 4-segment progress */}
      <div
        className="pointer-events-none absolute inset-x-0 bottom-0 z-20 pt-24 pb-7 px-5 sm:px-10 flex flex-col items-center gap-4"
        style={{ background: 'linear-gradient(to top, rgba(4,6,10,0.92) 0%, rgba(4,6,10,0.68) 55%, transparent 100%)' }}
      >
        <div className="relative overflow-hidden w-full max-w-[820px] rounded-xs border border-hairline/80 bg-surface/65 backdrop-blur-[2px] px-5 sm:px-7 py-4 flex flex-col gap-1.5">
          <div
            className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.06]"
            style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
            aria-hidden="true"
          />
          <span className="relative z-10 font-mono text-[11px] font-bold text-primary tracking-wider">
            {cut.tag}
          </span>
          {cut.lead && (
            <p className="relative z-10 font-headline text-lg sm:text-xl font-bold text-on-surface keep-all">
              {cut.lead}
            </p>
          )}
          <p className="relative z-10 font-body text-sm sm:text-[16px] text-on-surface/95 leading-relaxed keep-all">
            {cut.line}
          </p>
        </div>

        <div className="w-full max-w-[820px] flex flex-col gap-2">
          <div className="grid grid-cols-4 gap-2">
            {cuts.map((c, i) => {
              const fillPct = i < idx ? 100 : i === idx ? Math.round(progress * 100) : 0
              return (
                <div key={c.src} className="h-1 bg-on-surface/20 overflow-hidden rounded-full">
                  <div
                    className="h-full bg-primary transition-[width] duration-100"
                    style={{ width: `${fillPct}%` }}
                  />
                </div>
              )
            })}
          </div>
          <div className="flex items-center justify-between font-mono text-[11px] text-on-surface-dim">
            <span>{idx < cuts.length - 1 ? '클릭 / Space 다음 컷' : '클릭 / Space 1층 입장'}</span>
            <span>ESC 건너뛰기</span>
          </div>
        </div>
      </div>
    </div>
  )
}
