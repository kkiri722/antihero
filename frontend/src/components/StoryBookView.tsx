import { useRef, useState } from 'react'
import { STORY_BOOK_META, STORY_CHAPTERS } from '../game/storyChapters'

interface StoryBookViewProps {
  onGoToGate: () => void
}

export function StoryBookView({ onGoToGate }: StoryBookViewProps) {
  const [chapterIdx, setChapterIdx] = useState(0)
  const topRef = useRef<HTMLDivElement | null>(null)
  const chapter = STORY_CHAPTERS[chapterIdx]
  const isFirst = chapterIdx === 0
  const isLast = chapterIdx === STORY_CHAPTERS.length - 1

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(STORY_CHAPTERS.length - 1, nextIdx))
    setChapterIdx(clamped)
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div ref={topRef} className="w-full max-w-[820px] flex flex-col gap-5 pt-3 pb-12">
      {/* Book masthead */}
      <div className="flex flex-col items-center gap-1.5 text-center">
        <h2
          className="text-[36px] sm:text-[48px] leading-[1.02] text-[#f6f1e4] drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)]"
          style={{ fontFamily: "'East Sea Dokdo', cursive", fontWeight: 400 }}
        >
          《{STORY_BOOK_META.title}》
        </h2>
      </div>

      {/* Chapter navigation strip */}
      <nav
        aria-label="챕터 목차"
        className="flex flex-wrap items-center justify-center gap-1.5"
      >
        {STORY_CHAPTERS.map((ch, idx) => {
          const active = idx === chapterIdx
          return (
            <button
              key={ch.num}
              type="button"
              onClick={() => goTo(idx)}
              className={`px-3 py-1.5 rounded-xs border font-mono text-[11px] transition-colors cursor-pointer whitespace-nowrap ${
                active
                  ? 'bg-primary/18 border-primary text-primary font-bold'
                  : 'bg-[#090b11]/75 border-white/12 text-on-surface-muted hover:border-primary/50 hover:text-on-surface'
              }`}
            >
              {ch.num}장
            </button>
          )
        })}
      </nav>

      {/* Book page container */}
      <article className="relative overflow-hidden rounded-xs border border-[#d6c7a3]/22 bg-[#0d0c0b]/92 backdrop-blur-md shadow-[0_24px_64px_rgba(0,0,0,0.72)]">
        {/* Subtle hanji paper texture wash */}
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.06]"
          style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
          aria-hidden="true"
        />

        {/* Chapter 16:9 illustration */}
        <div className="relative z-10 w-full aspect-video bg-[#070709] overflow-hidden border-b border-white/10">
          <img
            src={chapter.image}
            alt={`제${chapter.num}장 삽화: ${chapter.title}`}
            className="w-full h-full object-cover select-none"
          />
          <div
            className="pointer-events-none absolute inset-0"
            style={{
              background:
                'linear-gradient(to bottom, rgba(8,8,10,0.12) 0%, transparent 45%, rgba(13,12,11,0.92) 100%)',
            }}
            aria-hidden="true"
          />
          <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between gap-3">
            <span className="font-mono text-[11px] font-bold tracking-wider text-primary">
              제 {chapter.num} 장
            </span>
            <span className="font-mono text-[10px] text-[#e6dfd1]/75 hidden sm:inline">
              {chapter.subtitle}
            </span>
          </div>
        </div>

        {/* Reading body column */}
        <div className="relative z-10 mx-auto w-full max-w-[650px] px-6 sm:px-9 py-7 sm:py-9 flex flex-col gap-5">
          <header className="flex flex-col gap-2.5 pb-4 border-b border-[#d6c7a3]/18">
            <h3 className="font-headline text-2xl sm:text-[26px] font-bold tracking-tight text-[#f7f3e8] keep-all">
              {chapter.title}
            </h3>
            <p className="font-body text-[13px] sm:text-sm italic text-[#d8be7d]/90 keep-all leading-relaxed">
              “{chapter.epigraph}”
            </p>
          </header>

          <div className="flex flex-col gap-4.5">
            {chapter.paragraphs.map((para, idx) => {
              const isDialogue = para.startsWith('"')
              return (
                <p
                  key={idx}
                  className={
                    isDialogue
                      ? 'pl-4 border-l-2 border-primary/65 font-body text-[15px] sm:text-[16px] leading-[1.88] text-[#fffdf5] keep-all'
                      : 'font-body text-[15px] sm:text-[16px] leading-[1.96] text-[#e6dfd1] keep-all'
                  }
                >
                  {para}
                </p>
              )
            })}
          </div>

          {/* Page turn controls */}
          <footer className="mt-4 pt-5 border-t border-[#d6c7a3]/18 flex items-center justify-between gap-3">
            <button
              type="button"
              disabled={isFirst}
              onClick={() => goTo(chapterIdx - 1)}
              className="px-4 py-2 rounded-xs border border-white/15 bg-input-surface/70 font-mono text-xs text-on-surface-muted hover:border-primary/60 hover:text-on-surface transition-colors cursor-pointer disabled:opacity-30 disabled:cursor-not-allowed whitespace-nowrap"
            >
              ← 이전 장
            </button>

            <span className="font-mono text-xs text-on-surface-dim tabular-nums">
              {chapter.num} / {STORY_CHAPTERS.length}장
            </span>

            {isLast ? (
              <button
                type="button"
                onClick={onGoToGate}
                className="px-5 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-sm font-bold hover:brightness-110 transition-all cursor-pointer whitespace-nowrap shadow-[0_0_20px_rgba(245,197,66,0.28)]"
              >
                제1막 출정하기 →
              </button>
            ) : (
              <button
                type="button"
                onClick={() => goTo(chapterIdx + 1)}
                className="px-4 py-2 rounded-xs border border-primary/50 bg-primary/14 font-mono text-xs font-bold text-primary hover:bg-primary/24 transition-colors cursor-pointer whitespace-nowrap"
              >
                다음 장 →
              </button>
            )}
          </footer>
        </div>
      </article>
    </div>
  )
}
