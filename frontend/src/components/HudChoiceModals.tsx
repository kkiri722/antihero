import { memo } from 'react'
import type { Act2ChoiceCard } from '../game/Act2LoadoutTracker'
import type { Act2ChoiceModalPayload } from '../game/EventBus'
import { AXIS_META, type BrandChoice } from '../game/types'

interface HudChoiceModalsProps {
  brandChoices: BrandChoice[] | null
  act2Choices?: Act2ChoiceModalPayload | null
  evolvedNotice: string | null
  roomLabel: string | null
  paused: boolean
  muted: boolean
  bgmEnabled: boolean
  onPickBrand: (choice: BrandChoice) => void
  onPickAct2?: (choice: Act2ChoiceCard) => void
  onTogglePause?: () => void
  onOpenControls?: () => void
  onToggleMute: () => void
  onToggleBgm: () => void
  onRestartRound?: () => void
  onQuit: () => void
}

export const HudChoiceModals = memo(function HudChoiceModals({
  brandChoices,
  act2Choices,
  evolvedNotice,
  roomLabel,
  paused,
  muted,
  bgmEnabled,
  onPickBrand,
  onPickAct2,
  onTogglePause,
  onOpenControls,
  onToggleMute,
  onToggleBgm,
  onRestartRound,
  onQuit,
}: HudChoiceModalsProps) {
  return (
    <>
      {/* Room Clear 3-Choice Brand Selection (1-click instant or press 1/2/3) */}
      {brandChoices && brandChoices.length > 0 && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/75 flex items-center justify-center px-3 sm:px-4">
          <div className="ah-ml-choice-dialog relative overflow-y-auto max-h-[92dvh] w-full max-w-[820px] bg-card border border-hairline rounded-xs p-4 sm:p-6 flex flex-col gap-3.5 sm:gap-5">
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.14]"
              style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
              aria-hidden="true"
            />
            <div className="relative z-10 flex items-center justify-between gap-2 border-b border-hairline pb-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-[11px] font-bold border px-2 py-0.5 text-danger border-danger">
                  {evolvedNotice?.startsWith('건너뛴 ') ? evolvedNotice : '스테이지 보스 각성'}
                </span>
                <h2 className="font-headline text-lg sm:text-xl font-bold text-on-surface">
                  {evolvedNotice?.startsWith('건너뛴 ')
                    ? '건너뛴 층 특성 선택 (키보드 1·2·3)'
                    : '보스 격파! 대형 각성 1개 선택 (키보드 1·2·3)'}
                </h2>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-1 sm:grid-cols-3 gap-2.5 sm:gap-3">
              {brandChoices.map((choice, idx) => {
                const meta = AXIS_META[choice.axis]
                const willEvolve = choice.nextLevel > choice.currentLevel
                return (
                  <button
                    key={`${choice.id}-${idx}`}
                    type="button"
                    onClick={() => onPickBrand(choice)}
                    className={`ah-ml-choice-card relative bg-surface border rounded-xs p-4 text-left flex flex-col gap-2 transition-colors cursor-pointer ${
                      willEvolve
                        ? 'border-primary/70 hover:border-primary'
                        : 'border-hairline hover:border-primary'
                    }`}
                  >
                    <span
                      className="pointer-events-none absolute top-0 left-0 w-2 h-2 border-t border-l"
                      style={{ borderColor: meta.hex }}
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between gap-1 font-mono text-[11px] tabular-nums flex-wrap">
                      <span className="font-bold" style={{ color: meta.hex }}>
                        [{idx + 1}] {meta.label}
                      </span>
                      <span
                        className={`text-[10px] font-bold px-1.5 py-0.5 rounded-xs border ${
                          willEvolve
                            ? 'text-primary border-primary/60 bg-primary/10'
                            : 'text-on-surface-muted border-hairline'
                        }`}
                      >
                        {choice.stackProgressText}
                      </span>
                    </div>
                    <span className="font-headline text-base font-bold text-on-surface keep-all">
                      {choice.title}
                    </span>
                    <span className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                      {choice.description}
                    </span>
                    {choice.duoPreview && (
                      <span className="mt-1 font-mono text-[10px] font-bold text-primary bg-primary/10 border border-primary/40 rounded-xs px-2 py-1 keep-all leading-snug">
                        {choice.duoPreview}
                      </span>
                    )}
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}

      {/* Act 2 Choice Modal (Mutation Core 4-choice / Forbidden Patch 3-choice) */}
      {act2Choices && act2Choices.choices.length > 0 && onPickAct2 && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/78 flex items-center justify-center px-3 sm:px-4">
          <div className="ah-ml-choice-dialog relative overflow-y-auto max-h-[92dvh] w-full max-w-[920px] bg-card border border-[#38bdf8]/45 rounded-xs p-4 sm:p-6 flex flex-col gap-3.5 sm:gap-5 shadow-[0_24px_72px_rgba(0,0,0,0.9)]">
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.12]"
              style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col gap-1 border-b border-hairline pb-3">
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-[11px] font-bold border px-2 py-0.5 text-[#38bdf8] border-[#38bdf8]">
                  제2막 · 삭제된 심연
                </span>
                <h2 className="font-headline text-lg sm:text-xl font-bold text-on-surface keep-all">
                  {act2Choices.title}
                </h2>
              </div>
              <p className="font-body text-xs text-on-surface-muted keep-all">{act2Choices.subtitle}</p>
            </div>

            <div
              className={`relative z-10 grid grid-cols-1 gap-2.5 sm:gap-3 ${
                act2Choices.choices.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'sm:grid-cols-3'
              }`}
            >
              {act2Choices.choices.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onPickAct2(card)}
                  className="ah-ml-choice-card relative bg-surface border border-hairline hover:border-primary rounded-xs p-4 text-left flex flex-col gap-2 transition-all cursor-pointer hover:-translate-y-0.5"
                >
                  <span
                    className="pointer-events-none absolute top-0 left-0 w-2 h-2 border-t border-l"
                    style={{ borderColor: card.hex }}
                    aria-hidden="true"
                  />
                  <div className="flex items-center justify-between gap-1 font-mono text-[10px] flex-wrap">
                    <span className="font-bold" style={{ color: card.hex }}>
                      [{idx + 1}] {card.badge}
                    </span>
                  </div>
                  <span className="font-headline text-base font-bold text-on-surface keep-all">
                    {card.title}
                  </span>
                  <span className="font-mono text-[10px] text-on-surface-dim keep-all">
                    {card.subtitle}
                  </span>
                  <span className="mt-1 font-body text-xs text-[#4ade80] font-medium keep-all leading-relaxed">
                    + {card.pro}
                  </span>
                  {card.con && (
                    <span className="font-body text-xs text-[#fb7185] keep-all leading-relaxed">
                      − {card.con}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* ESC Pause Menu Modal */}
      {paused && (
        <div
          className="pointer-events-auto fixed inset-0 z-40 bg-black/72 backdrop-blur-sm flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-label="일시정지"
        >
          <div className="relative overflow-y-auto max-h-[92dvh] w-full max-w-[360px] bg-surface/95 border border-primary/50 rounded-xs p-5 sm:p-6 shadow-[0_24px_64px_rgba(0,0,0,0.88)] flex flex-col gap-3">
            <div
              className="pointer-events-none absolute inset-0 bg-repeat opacity-[0.07] mix-blend-overlay"
              style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '320px 320px' }}
              aria-hidden="true"
            />
            <div className="relative z-10 flex flex-col items-center gap-1 pb-2 border-b border-hairline">
              <span className="font-mono text-[10px] font-bold tracking-[0.22em] text-primary">
                PAUSED
              </span>
              <h2
                className="text-4xl text-[#f7f4ec] leading-none"
                style={{ fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive", fontWeight: 400 }}
              >
                일시정지
              </h2>
              {roomLabel && (
                <span className="font-mono text-[10px] text-on-surface-dim mt-1">{roomLabel}</span>
              )}
            </div>

            <div className="relative z-10 flex flex-col gap-2">
              {onTogglePause && (
                <button
                  type="button"
                  onClick={onTogglePause}
                  className="w-full py-2.5 rounded-xs bg-primary text-[#0a0a0d] font-headline text-sm font-bold hover:brightness-110 transition-all cursor-pointer"
                >
                  계속하기 (ESC)
                </button>
              )}
              {onOpenControls && (
                <button
                  type="button"
                  onClick={onOpenControls}
                  className="w-full py-2 rounded-xs bg-card border border-hairline hover:border-primary text-on-surface font-body text-sm transition-colors cursor-pointer"
                >
                  조작법 보기
                </button>
              )}
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={onToggleMute}
                  className={`py-2 rounded-xs bg-card border font-mono text-xs transition-colors cursor-pointer ${
                    muted ? 'border-danger/60 text-danger' : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
                  }`}
                >
                  {muted ? '🔇 효과음 꺼짐' : '🔊 효과음 켜짐'}
                </button>
                <button
                  type="button"
                  onClick={onToggleBgm}
                  className={`py-2 rounded-xs bg-card border font-mono text-xs transition-colors cursor-pointer ${
                    !bgmEnabled ? 'border-danger/60 text-danger' : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
                  }`}
                >
                  {bgmEnabled ? '🎵 BGM 켜짐' : '🎵 BGM 꺼짐'}
                </button>
              </div>
              {onRestartRound && (
                <button
                  type="button"
                  onClick={onRestartRound}
                  className="w-full py-2 rounded-xs bg-card border border-hairline hover:border-[#f5c542] hover:text-[#fde047] text-on-surface font-body text-sm transition-colors cursor-pointer"
                >
                  현재 라운드 다시 시작
                </button>
              )}
              <button
                type="button"
                onClick={onQuit}
                className="w-full py-2 rounded-xs bg-card border border-hairline hover:border-danger hover:text-danger text-on-surface-muted font-body text-sm transition-colors cursor-pointer"
              >
                타이틀로 나가기
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  )
})
