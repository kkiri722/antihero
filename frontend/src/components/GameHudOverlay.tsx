import { useEffect } from 'react'
import { ALL_AXES, AXIS_META, type BrandChoice, type HudSnapshot } from '../game/types'

interface GameHudOverlayProps {
  hud: HudSnapshot | null
  brandChoices: BrandChoice[] | null
  isSolo: boolean
  muted: boolean
  bgmEnabled: boolean
  onToggleMute: () => void
  onToggleBgm: () => void
  onPickBrand: (choice: BrandChoice) => void
  onQuit: () => void
}

export function GameHudOverlay({
  hud,
  brandChoices,
  isSolo,
  muted,
  bgmEnabled,
  onToggleMute,
  onToggleBgm,
  onPickBrand,
  onQuit,
}: GameHudOverlayProps) {
  useEffect(() => {
    if (!brandChoices || brandChoices.length === 0) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === '1' && brandChoices[0]) onPickBrand(brandChoices[0])
      else if (ev.key === '2' && brandChoices[1]) onPickBrand(brandChoices[1])
      else if (ev.key === '3' && brandChoices[2]) onPickBrand(brandChoices[2])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [brandChoices, onPickBrand])

  const hpPct = hud && hud.maxHp > 0 ? Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100)) : 100
  const bossPct = hud && hud.bossMaxHp > 0 ? Math.max(0, Math.min(100, (hud.bossHp / hud.bossMaxHp) * 100)) : 0

  return (
    <div className="pointer-events-none absolute inset-0 flex flex-col justify-between p-3 sm:p-4 select-none">
      {/* Screen-space vignette + subtle matte surface grit */}
      <div
        className="pointer-events-none fixed inset-0"
        style={{ background: 'radial-gradient(ellipse at center, transparent 48%, rgba(4,6,10,0.68) 100%)' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none fixed inset-0 bg-repeat opacity-[0.06] mix-blend-overlay"
        style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '384px 384px' }}
        aria-hidden="true"
      />

      {/* Top Bar ONLY — Bottom-Left & Bottom-Right stay completely clear for future Thumb Safe-Zones */}
      <div className="relative z-10 flex items-start justify-between gap-3">
        {/* Top-Left: HP + Skills + Live 4-Axis */}
        {hud && (
          <div className="bg-surface/85 backdrop-blur-sm border border-hairline rounded-xs px-3 py-2 flex flex-col gap-1.5 min-w-[205px]">
            <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
              <span className="text-danger font-bold">HP {hud.hp}/{hud.maxHp}</span>
              {hud.shield > 0 && <span className="text-success font-bold">SHD +{hud.shield}</span>}
            </div>
            <div className="w-full h-2 bg-track rounded-none overflow-hidden">
              <div className="h-full bg-danger transition-all duration-100" style={{ width: `${hpPct}%` }} />
            </div>

            <div className="flex items-center gap-2 font-mono text-[10px] tabular-nums pt-0.5">
              <span className={hud.dashCdPct >= 1 ? 'text-on-surface' : 'text-on-surface-dim'}>
                [SPC] 대시 {Math.round(hud.dashCdPct * 100)}%
              </span>
              {!isSolo && (
                <span style={{ color: hud.soulCdPct >= 1 ? AXIS_META[hud.mainAxis].hex : '#787882' }}>
                  [우클릭] {Math.round(hud.soulCdPct * 100)}%
                </span>
              )}
              <span className={hud.awakeningPct >= 100 ? 'text-primary font-bold' : 'text-on-surface-dim'}>
                [Q] {hud.awakeningPct}%
              </span>
            </div>

            {!isSolo && (
              <div className="w-full h-1.5 flex overflow-hidden rounded-none border border-hairline mt-0.5">
                {ALL_AXES.map((axis) => (
                  <div
                    key={axis}
                    style={{
                      width: `${hud.liveAxes[axis]}%`,
                      backgroundColor: AXIS_META[axis].hex,
                    }}
                  />
                ))}
              </div>
            )}

            {hud.commitBubble && (
              <div className="font-mono text-[10px] text-primary truncate max-w-[230px]">
                {hud.commitBubble}
              </div>
            )}
            {hud.shieldFileBubble && (
              <div className="font-mono text-[10px] text-success truncate max-w-[230px]">
                {hud.shieldFileBubble}
              </div>
            )}
          </div>
        )}

        {/* Top-Center: Room label + Boss Bar */}
        {hud && (
          <div className="flex flex-col items-center gap-1.5 flex-1 max-w-[440px]">
            <div className="bg-surface/85 backdrop-blur-sm border border-hairline rounded-xs px-3 py-1 font-mono text-[11px] text-on-surface tabular-nums">
              {hud.roomLabel} · 잔여 {hud.enemiesLeft}
            </div>
            {hud.bossName && (
              <div className="w-full bg-surface/90 border border-danger/70 rounded-xs px-3 py-1.5 flex flex-col gap-1">
                <div className="flex items-center justify-between font-headline text-xs font-bold">
                  <span className="text-danger">{hud.bossName}</span>
                  <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
                    {hud.bossHp} / {hud.bossMaxHp}
                  </span>
                </div>
                <div className="w-full h-2 bg-track overflow-hidden">
                  <div className="h-full bg-danger transition-all duration-100" style={{ width: `${bossPct}%` }} />
                </div>
              </div>
            )}
            {hud.evolvedNotice && (
              <div className="bg-card/95 border border-primary rounded-xs px-3 py-1 font-headline text-xs font-bold text-primary">
                {hud.evolvedNotice}
              </div>
            )}
          </div>
        )}

        {/* Top-Right: Controls & Exit */}
        <div className="pointer-events-auto flex items-center gap-2">
          <span className="hidden md:inline bg-surface/80 border border-hairline rounded-xs px-2.5 py-1 font-mono text-[10px] text-on-surface-dim">
            WASD · 좌클릭 · 우클릭/E · SPACE · Q
          </span>
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            className={`bg-surface/85 border rounded-xs px-2.5 py-1 font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
              muted
                ? 'border-danger/60 text-danger hover:border-danger'
                : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {muted ? '음소거' : '소리'}
          </button>
          <button
            type="button"
            onClick={onToggleBgm}
            aria-pressed={bgmEnabled}
            title={muted && bgmEnabled ? '전체 음소거 해제 시 BGM이 재생됩니다' : undefined}
            className={`bg-surface/85 border rounded-xs px-2.5 py-1 font-mono text-xs transition-colors cursor-pointer whitespace-nowrap ${
              !bgmEnabled
                ? 'border-danger/60 text-danger hover:border-danger'
                : muted
                  ? 'border-hairline text-on-surface-dim hover:border-primary hover:text-primary'
                  : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            {bgmEnabled ? 'BGM 켜짐' : 'BGM 꺼짐'}
          </button>
          <button
            type="button"
            onClick={onQuit}
            className="bg-surface/85 border border-hairline hover:border-danger hover:text-danger rounded-xs px-2.5 py-1 font-body text-xs text-on-surface-muted transition-colors cursor-pointer"
          >
            나루터로
          </button>
        </div>
      </div>

      {/* Boss Entrance Banner */}
      {hud?.bossBanner && (
        <div className="pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4">
          <div className="relative overflow-hidden bg-surface/95 border border-danger/80 rounded-xs px-6 py-3.5 shadow-[0_18px_48px_rgba(0,0,0,0.85)]">
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-35"
              style={{ backgroundImage: 'url(/game/textures/card-metal.webp)' }}
              aria-hidden="true"
            />
            <span className="relative z-10 font-headline text-sm sm:text-base font-bold text-on-surface keep-all">
              {hud.bossBanner}
            </span>
          </div>
        </div>
      )}

      {/* Room Clear 3-Choice Brand Selection (1-click instant or press 1/2/3) */}
      {brandChoices && brandChoices.length > 0 && (
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/75 flex items-center justify-center px-4">
          <div className="relative overflow-hidden w-full max-w-[820px] bg-card border border-hairline rounded-xs p-6 flex flex-col gap-5">
            <div
              className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.14]"
              style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
              aria-hidden="true"
            />
            <div className="relative z-10 flex items-center justify-between gap-2 border-b border-hairline pb-3">
              <div className="flex items-center gap-2.5">
                <span className="font-mono text-[11px] font-bold text-primary border border-primary px-2 py-0.5">
                  방 돌파 완료
                </span>
                <h2 className="font-headline text-lg sm:text-xl font-bold text-on-surface">
                  영혼 낙인 1개 선택 (키보드 1·2·3)
                </h2>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-3">
              {brandChoices.map((choice, idx) => {
                const meta = AXIS_META[choice.axis]
                return (
                  <button
                    key={`${choice.id}-${idx}`}
                    type="button"
                    onClick={() => onPickBrand(choice)}
                    className="relative bg-surface border border-hairline hover:border-primary rounded-xs p-4 text-left flex flex-col gap-2 transition-colors cursor-pointer"
                  >
                    <span
                      className="pointer-events-none absolute top-0 left-0 w-2 h-2 border-t border-l"
                      style={{ borderColor: meta.hex }}
                      aria-hidden="true"
                    />
                    <div className="flex items-center justify-between font-mono text-[11px] tabular-nums">
                      <span className="font-bold" style={{ color: meta.hex }}>
                        [{idx + 1}] {meta.label} +{choice.points}pt
                      </span>
                    </div>
                    <span className="font-headline text-base font-bold text-on-surface keep-all">
                      {choice.title}
                    </span>
                    <span className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                      {choice.description}
                    </span>
                  </button>
                )
              })}
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
