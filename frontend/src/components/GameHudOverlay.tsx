import { useEffect } from 'react'
import type { Act2ChoiceCard } from '../game/Act2LoadoutTracker'
import { ALL_FLOOR_ROOMS } from '../game/enemyRegistry'
import type { Act2ChoiceModalPayload } from '../game/EventBus'
import type { BrandChoice, HudSnapshot } from '../game/types'
import type { RaidKey } from '../game/raidMechanics'
import { HudChoiceModals } from './HudChoiceModals'
import { HudStatusCard } from './HudStatusCard'

const RAID_KEY_LABELS: Record<RaidKey, string> = {
  UP: '↑',
  DOWN: '↓',
  LEFT: '←',
  RIGHT: '→',
  SPACE: '␣',
}

const FLOOR_MOOD: Record<number, { edge: string; wash: string }> = {
  1: { edge: 'rgba(6,10,18,0.72)', wash: 'rgba(147,175,212,0.06)' },
  2: { edge: 'rgba(14,10,24,0.76)', wash: 'rgba(99,102,241,0.05)' },
  3: { edge: 'rgba(12,11,10,0.74)', wash: 'rgba(214,208,196,0.05)' },
  4: { edge: 'rgba(8,14,26,0.75)', wash: 'rgba(45,212,191,0.07)' },
  5: { edge: 'rgba(4,5,10,0.82)', wash: 'rgba(255,172,28,0.06)' },
  6: { edge: 'rgba(24,14,4,0.72)', wash: 'rgba(245,197,66,0.08)' },
  7: { edge: 'rgba(5,16,22,0.76)', wash: 'rgba(56,189,248,0.07)' },
  8: { edge: 'rgba(4,12,24,0.78)', wash: 'rgba(34,211,238,0.08)' },
  9: { edge: 'rgba(20,6,28,0.78)', wash: 'rgba(168,85,247,0.08)' },
  10: { edge: 'rgba(26,16,4,0.78)', wash: 'rgba(245,158,11,0.08)' },
  11: { edge: 'rgba(18,16,28,0.82)', wash: 'rgba(250,204,21,0.06)' },
  12: { edge: 'rgba(18,6,10,0.82)', wash: 'rgba(245,158,11,0.05)' },
}

interface GameHudOverlayProps {
  hud: HudSnapshot | null
  brandChoices: BrandChoice[] | null
  act2Choices?: Act2ChoiceModalPayload | null
  isSolo: boolean
  muted: boolean
  bgmEnabled: boolean
  onToggleMute: () => void
  onToggleBgm: () => void
  onPickBrand: (choice: BrandChoice) => void
  onPickAct2?: (choice: Act2ChoiceCard) => void
  onJumpRoom?: (roomNum: number) => void
  paused?: boolean
  onTogglePause?: () => void
  onOpenControls?: () => void
  onRestartRound?: () => void
  onQuit: () => void
}

export function GameHudOverlay({
  hud,
  brandChoices,
  act2Choices,
  isSolo,
  muted,
  bgmEnabled,
  onToggleMute,
  onToggleBgm,
  onPickBrand,
  onPickAct2,
  onJumpRoom,
  paused = false,
  onTogglePause,
  onOpenControls,
  onRestartRound,
  onQuit,
}: GameHudOverlayProps) {
  useEffect(() => {
    if (!brandChoices || brandChoices.length === 0) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.repeat) return
      if (ev.key === '1' && brandChoices[0]) onPickBrand(brandChoices[0])
      else if (ev.key === '2' && brandChoices[1]) onPickBrand(brandChoices[1])
      else if (ev.key === '3' && brandChoices[2]) onPickBrand(brandChoices[2])
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [brandChoices, onPickBrand])

  useEffect(() => {
    if (!act2Choices || !onPickAct2 || act2Choices.choices.length === 0) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.repeat) return
      const idx = Number(ev.key) - 1
      if (idx >= 0 && idx < act2Choices.choices.length) {
        onPickAct2(act2Choices.choices[idx])
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [act2Choices, onPickAct2])

  const hpPct = hud && hud.maxHp > 0 ? Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100)) : 100
  const bossPct = hud && hud.bossMaxHp > 0 ? Math.max(0, Math.min(100, (hud.bossHp / hud.bossMaxHp) * 100)) : 0
  const mood = FLOOR_MOOD[hud?.floor ?? 1] ?? FLOOR_MOOD[1]
  const moodWash = hud?.roomCleared ? 'rgba(245, 197, 66, 0.08)' : mood.wash
  const lowHp = Boolean(hud && hpPct <= 30 && hud.hp > 0)

  return (
    <div className="ah-ml-hud-root pointer-events-none absolute inset-0 flex flex-col justify-between p-[clamp(8px,1.1cqw,18px)] select-none">
      {/* Per-floor tinted vignette + dynamic mood color grade + top-only boss rage glow + exclusive low-HP red pulse */}
      <div
        className="pointer-events-none absolute inset-0 transition-all duration-700"
        style={{ background: `radial-gradient(ellipse at center, transparent 46%, ${mood.edge} 100%)` }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0 transition-colors duration-700"
        style={{ backgroundColor: moodWash }}
        aria-hidden="true"
      />
      {hud?.bossRage && (
        <div
          className="pointer-events-none absolute inset-x-0 top-0 h-[36%] animate-pulse"
          style={{
            background:
              'linear-gradient(to bottom, rgba(245,197,66,0.22) 0%, rgba(230,57,70,0.08) 38%, transparent 100%)',
          }}
          aria-hidden="true"
        />
      )}
      {lowHp && (
        <div
          className="pointer-events-none absolute inset-0 animate-low-hp-vignette"
          style={{ background: 'radial-gradient(ellipse at center, transparent 52%, rgba(220, 38, 38, 0.42) 100%)' }}
          aria-hidden="true"
        />
      )}
      <div
        className="pointer-events-none absolute inset-0 bg-repeat opacity-[0.06] mix-blend-overlay"
        style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '384px 384px' }}
        aria-hidden="true"
      />

      {/* Top Bar ONLY — Bottom-Left & Bottom-Right stay completely clear for future Thumb Safe-Zones */}
      <div className="ah-ml-hud-topbar relative z-10 flex items-start justify-between gap-[clamp(8px,1cqw,14px)]">
        {/* Top-Left: HP + Class/Act Badge + Skill Charge Bars */}
        {hud && <HudStatusCard hud={hud} isSolo={isSolo} />}

        {/* Top-Center: Room label + Boss Bar */}
        {hud && (
          <div className="ah-ml-hud-center flex flex-col items-center gap-1.5 flex-1 max-w-[clamp(280px,36cqw,480px)]">
            <div className="ah-ml-hud-room bg-surface/85 backdrop-blur-sm border border-hairline rounded-xs px-3 py-1 font-mono text-[11px] text-on-surface tabular-nums">
              {hud.roomLabel} · 잔여 {hud.enemiesLeft}
            </div>
            {hud.bossName && (
              <div
                className={`ah-ml-hud-boss w-full bg-surface/90 border rounded-xs px-3 py-1.5 flex flex-col gap-1 transition-all duration-300 ${
                  hud.bossInvulnerable
                    ? 'border-on-surface-dim'
                    : hud.bossRage
                      ? 'border-[#f5c542] shadow-[0_0_24px_rgba(245,197,66,0.42),0_0_12px_rgba(230,57,70,0.38)]'
                      : 'border-danger/70'
                }`}
              >
                <div className="ah-ml-hud-boss-head flex items-center justify-between gap-2 font-headline text-xs font-bold">
                  <span
                    className={`${
                      hud.bossInvulnerable
                        ? 'text-on-surface-muted'
                        : hud.bossRage
                          ? 'text-[#fde047]'
                          : 'text-danger'
                    } flex items-center gap-2 min-w-0`}
                  >
                    <span className="truncate">{hud.bossName}</span>
                    {hud.bossRage && (
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border border-[#f5c542] text-[#fde047] bg-[#f5c542]/18 shrink-0 animate-pulse">
                        🔥 광폭화
                      </span>
                    )}
                    {(hud.bossGroggySec ?? 0) > 0 && (
                      <span className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border border-primary/80 text-primary bg-primary/15 tabular-nums shrink-0">
                        ⚡ 그로기 {hud.bossGroggySec!.toFixed(1)}s
                      </span>
                    )}
                  </span>
                  <span className="font-mono text-[11px] text-on-surface-muted tabular-nums shrink-0">
                    {hud.bossHp} / {hud.bossMaxHp}
                  </span>
                </div>
                <div className="w-full h-2 bg-track overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.bossInvulnerable
                        ? 'bg-on-surface-dim'
                        : hud.bossRage
                          ? 'bg-gradient-to-r from-[#e63946] via-[#f59e0b] to-[#fde047]'
                          : 'bg-danger'
                    }`}
                    style={{ width: `${bossPct}%` }}
                  />
                </div>
                {hud.bossStatus && (
                  <div className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border text-center keep-all ${
                    hud.bossInvulnerable
                      ? 'bg-danger/20 border-danger text-danger'
                      : 'bg-primary/20 border-primary text-primary'
                  }`}>
                    {hud.bossStatus}
                  </div>
                )}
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
        <div className="ah-ml-hud-right pointer-events-auto flex items-center gap-1 sm:gap-2 flex-wrap justify-end">
          {onJumpRoom && (
            <select
              aria-label="DEV 방 이동"
              value={hud?.room ?? 1}
              onChange={(e) => {
                onJumpRoom(Number(e.target.value))
                e.currentTarget.blur()
              }}
              className="bg-surface/85 border border-primary/40 rounded-xs px-2 py-0.5 sm:py-1 font-mono text-[10px] text-primary focus:border-primary focus:outline-none cursor-pointer max-w-[140px] sm:max-w-[165px]"
              title="개발용 방 즉시 이동"
            >
              {ALL_FLOOR_ROOMS.map((room, idx) => (
                <option key={room.label} value={idx + 1} className="bg-surface text-on-surface">
                  DEV {idx + 1}방 · {room.label}
                </option>
              ))}
            </select>
          )}
          <button
            type="button"
            onClick={onToggleMute}
            aria-pressed={muted}
            aria-label={muted ? '음소거 해제' : '음소거'}
            className={`ah-ml-hud-btn bg-surface/85 border rounded-xs px-2 py-0.5 text-[10px] sm:px-2.5 sm:py-1 sm:text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
              muted
                ? 'border-danger/60 text-danger hover:border-danger'
                : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            <span className="ah-ml-label-full">{muted ? '음소거' : '소리'}</span>
            <span className="ah-ml-label-short">{muted ? '🔇' : '🔊'}</span>
          </button>
          <button
            type="button"
            onClick={onToggleBgm}
            aria-pressed={bgmEnabled}
            aria-label={bgmEnabled ? 'BGM 끄기' : 'BGM 켜기'}
            title={muted && bgmEnabled ? '전체 음소거 해제 시 BGM이 재생됩니다' : undefined}
            className={`ah-ml-hud-btn bg-surface/85 border rounded-xs px-2 py-0.5 text-[10px] sm:px-2.5 sm:py-1 sm:text-xs font-mono transition-colors cursor-pointer whitespace-nowrap ${
              !bgmEnabled
                ? 'border-danger/60 text-danger hover:border-danger'
                : muted
                  ? 'border-hairline text-on-surface-dim hover:border-primary hover:text-primary'
                  : 'border-hairline text-on-surface-muted hover:border-primary hover:text-primary'
            }`}
          >
            <span className="ah-ml-label-full">{bgmEnabled ? 'BGM 켜짐' : 'BGM 꺼짐'}</span>
            <span className="ah-ml-label-short">{bgmEnabled ? 'BGM' : 'BGM✕'}</span>
          </button>
          {onTogglePause && (
            <button
              type="button"
              onClick={onTogglePause}
              aria-label="일시정지"
              className="ah-ml-hud-btn bg-surface/85 border border-hairline hover:border-primary hover:text-primary rounded-xs px-2 py-0.5 text-[10px] sm:px-2.5 sm:py-1 sm:text-xs font-mono text-on-surface-muted transition-colors cursor-pointer whitespace-nowrap"
              title="일시정지 (ESC)"
            >
              <span className="ah-ml-label-full">⏸ 일시정지</span>
              <span className="ah-ml-label-short">⏸</span>
            </button>
          )}
          <button
            type="button"
            onClick={onQuit}
            aria-label="나루터로 나가기"
            className="ah-ml-hud-btn bg-surface/85 border border-hairline hover:border-danger hover:text-danger rounded-xs px-2 py-0.5 text-[10px] sm:px-2.5 sm:py-1 sm:text-xs font-body text-on-surface-muted transition-colors cursor-pointer whitespace-nowrap"
          >
            <span className="ah-ml-label-full">나루터로</span>
            <span className="ah-ml-label-short">나가기</span>
          </button>
        </div>
      </div>

      {/* Boss Entrance Banner */}
      {hud?.bossBanner && (
        <div className="ah-ml-boss-banner pointer-events-none fixed inset-x-0 top-28 z-30 flex justify-center px-4">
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

      {/* MMO Raid QTE Key Sequence Overlay */}
      {hud?.raidQte && (
        <div className="ah-ml-raid-qte pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4">
          <div
            className={`relative overflow-hidden bg-[#0b0d14]/94 backdrop-blur-md border-2 rounded-xs px-6 py-4 flex flex-col items-center gap-3 shadow-[0_20px_60px_rgba(0,0,0,0.88)] ${
              hud.raidQte.wrongFlash ? 'border-danger animate-pulse' : 'border-primary'
            }`}
          >
            <span className="font-headline text-sm sm:text-base font-bold text-primary keep-all">
              {hud.raidQte.title}
            </span>
            <div className="flex items-center gap-2">
              {hud.raidQte.keys.map((k, i) => {
                const done = i < hud.raidQte!.index
                const active = i === hud.raidQte!.index
                return (
                  <div
                    key={`${k}-${i}`}
                    className={`min-w-[44px] h-[44px] px-2.5 flex items-center justify-center rounded-xs border-2 font-mono text-sm font-black transition-all ${
                      done
                        ? 'bg-success/25 border-success text-success scale-95'
                        : active
                          ? 'bg-primary text-on-primary border-primary scale-110 shadow-[0_0_18px_rgba(245,197,66,0.75)]'
                          : 'bg-surface/80 border-hairline text-on-surface-muted'
                    }`}
                  >
                    {RAID_KEY_LABELS[k]}
                  </div>
                )
              })}
            </div>
            <div className="w-full h-2 bg-track overflow-hidden rounded-full min-w-[260px]">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.max(0, Math.min(100, (hud.raidQte.timeLeft / hud.raidQte.maxTime) * 100))}%`,
                  backgroundColor: hud.raidQte.timeLeft < 1.5 ? '#ef4444' : '#f5c542',
                }}
              />
            </div>
            <span className="font-mono text-[10px] text-on-surface-dim">
              오입력 -0.4초 · {hud.raidQte.timeLeft.toFixed(1)}s
            </span>
          </div>
        </div>
      )}

      {/* Lost Ark-style Just-Space Counter Parry Prompt */}
      {hud?.raidParry && (
        <div className="ah-ml-raid-parry pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
          <div
            className={`px-6 py-3 rounded-xs border-2 backdrop-blur-md flex flex-col items-center gap-2 shadow-[0_16px_48px_rgba(0,0,0,0.85)] transition-all ${
              hud.raidParry.inWindow
                ? 'bg-primary/25 border-primary scale-110'
                : 'bg-[#08121c]/90 border-[#38bdf8]'
            }`}
          >
            <span
              className={`font-headline text-sm sm:text-base font-bold keep-all ${
                hud.raidParry.inWindow ? 'text-primary' : 'text-[#38bdf8]'
              }`}
            >
              {hud.raidParry.inWindow ? '⚡ 지금 [F]!' : hud.raidParry.title}
            </span>
            <div className="relative w-56 h-3 bg-track overflow-hidden rounded-full border border-white/10">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(hud.raidParry.progress * 100)}%`,
                  backgroundColor: hud.raidParry.inWindow ? '#fde047' : '#38bdf8',
                }}
              />
              <div
                className="absolute inset-y-0 right-0 z-10 border-l-2 border-[#fde047] bg-[#fde047]/30 pointer-events-none"
                style={{ width: `${Math.round(hud.raidParry.windowPct * 100)}%` }}
                aria-hidden="true"
              />
            </div>
            <span
              className={`font-mono text-[10px] font-bold tracking-tight keep-all ${
                hud.raidParry.inWindow ? 'text-[#fde047]' : 'text-on-surface-muted'
              }`}
            >
              {hud.raidParry.inWindow
                ? '노란 구간 도달 · F 입력!'
                : '파란 구간 대기 · 노란 구간에 [F]'}
            </span>
          </div>
        </div>
      )}

      <HudChoiceModals
        brandChoices={brandChoices}
        act2Choices={act2Choices}
        evolvedNotice={hud?.evolvedNotice ?? null}
        roomLabel={hud?.roomLabel ?? null}
        paused={paused}
        muted={muted}
        bgmEnabled={bgmEnabled}
        onPickBrand={onPickBrand}
        onPickAct2={onPickAct2}
        onTogglePause={onTogglePause}
        onOpenControls={onOpenControls}
        onToggleMute={onToggleMute}
        onToggleBgm={onToggleBgm}
        onRestartRound={onRestartRound}
        onQuit={onQuit}
      />
    </div>
  )
}
