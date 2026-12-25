import { useRef, useState } from 'react'
import { STORY_BOOK_META, STORY_CHAPTERS } from '../game/storyChapters'

interface StoryBookViewProps {
  onGoToGate: () => void
}

export function StoryBookView({ onGoToGate }: StoryBookViewProps) {
  const [chapterIdx, setChapterIdx] = useState(0)
  const topRef = useRef<HTMLDivElement | null>(null)
  const bodyRef = useRef<HTMLDivElement | null>(null)
  const chapter = STORY_CHAPTERS[chapterIdx]
  const isFirst = chapterIdx === 0
  const isLast = chapterIdx === STORY_CHAPTERS.length - 1

  const goTo = (nextIdx: number) => {
    const clamped = Math.max(0, Math.min(STORY_CHAPTERS.length - 1, nextIdx))
    setChapterIdx(clamped)
    bodyRef.current?.scrollTo({ top: 0, behavior: 'smooth' })
    topRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }

  return (
    <div ref={topRef} className="ah-ml-tab-wrap w-full max-w-[1260px] flex flex-col gap-4 pt-2 pb-8">
      {/* Book masthead + compact chapter index */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 px-1">
        <h2
          className="text-[36px] sm:text-[46px] leading-[1.0] text-[#f6f1e4] drop-shadow-[0_4px_14px_rgba(0,0,0,0.85)] text-center sm:text-left"
          style={{ fontFamily: "'East Sea Dokdo', cursive", fontWeight: 400 }}
        >
          《{STORY_BOOK_META.title}》
        </h2>

        <nav
          aria-label="챕터 목차"
          className="flex flex-wrap items-center justify-center sm:justify-end gap-1.5"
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
      </div>

      {/* Widescreen 2-column open book spread */}
      <article className="ah-ml-story-spread relative overflow-hidden rounded-xs border border-[#d6c7a3]/24 bg-[#0d0c0b]/92 backdrop-blur-md shadow-[0_24px_64px_rgba(0,0,0,0.72)] grid grid-cols-1 lg:grid-cols-[1.08fr_1fr]">
        {/* Subtle hanji paper texture wash */}
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.06]"
          style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
          aria-hidden="true"
        />

        {/* Left Page: Full illustration + epigraph quote */}
        <div className="relative z-10 flex flex-col border-b border-white/10 lg:border-b-0 lg:border-r lg:border-[#d6c7a3]/18 bg-[#08080a]">
          <div className="relative w-full aspect-video lg:flex-1 overflow-hidden">
            <img
              src={chapter.image}
              alt={`제${chapter.num}장 삽화: ${chapter.title}`}
              className="w-full h-full object-cover select-none"
            />
            <div
              className="pointer-events-none absolute inset-0"
              style={{
                background:
                  'linear-gradient(to bottom, rgba(8,8,10,0.12) 0%, transparent 48%, rgba(8,8,10,0.88) 100%)',
              }}
              aria-hidden="true"
            />
            <div className="absolute bottom-3 left-5 right-5 flex items-end justify-between gap-3">
              <span className="font-mono text-[11px] font-bold tracking-wider text-primary">
                제 {chapter.num} 장
              </span>
              <span className="font-mono text-[10px] text-[#e6dfd1]/80 hidden sm:inline">
                {chapter.subtitle}
              </span>
            </div>
          </div>

          <div className="border-t border-white/10 bg-[#09090b]/85 px-6 py-4">
            <p className="font-body text-[13px] sm:text-sm italic text-[#d8be7d]/92 keep-all leading-relaxed">
              “{chapter.epigraph}”
            </p>
          </div>
        </div>

        {/* Right Page: Chapter title, scrollable prose, pinned page-turn footer */}
        <div className="relative z-10 flex flex-col justify-between px-6 sm:px-8 py-6 sm:py-7 lg:max-h-[600px]">
          <header className="flex flex-col gap-1.5 pb-3.5 border-b border-[#d6c7a3]/18 shrink-0">
            <span className="font-mono text-[10px] tracking-[0.2em] text-primary/80 uppercase">
              Chapter 0{chapter.num} · {chapter.subtitle}
            </span>
            <h3 className="font-headline text-2xl sm:text-[26px] font-bold tracking-tight text-[#f7f3e8] keep-all">
              {chapter.title}
            </h3>
          </header>

          <div
            ref={bodyRef}
            className="flex-1 overflow-y-auto pr-1 py-4 flex flex-col gap-4"
          >
            {chapter.paragraphs.map((para, idx) => {
              const isDialogue = para.startsWith('"')
              return (
                <p
                  key={idx}
                  className={
                    isDialogue
                      ? 'pl-4 border-l-2 border-primary/65 font-body text-[15px] leading-[1.86] text-[#fffdf5] keep-all'
                      : 'font-body text-[15px] leading-[1.92] text-[#e6dfd1] keep-all'
                  }
                >
                  {para}
                </p>
              )
            })}
          </div>

          <footer className="pt-4 border-t border-[#d6c7a3]/18 flex items-center justify-between gap-3 shrink-0">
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
