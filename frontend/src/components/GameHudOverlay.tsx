import { useEffect } from 'react'
import type { Act2ChoiceCard } from '../game/Act2LoadoutTracker'
import { ALL_FLOOR_ROOMS, getFloorNumberForRoom } from '../game/enemyRegistry'
import type { Act2ChoiceModalPayload } from '../game/EventBus'
import { ALL_AXES, AXIS_META, DUO_SYNERGY_META, type BrandChoice, type HudSnapshot } from '../game/types'

const FLOOR_GIMMICK_TIPS: Partial<Record<number, string>> = {
  2: '끊어진 타일 주의 · 보라 워프 패드 1.6초 가속',
  3: '먹물 웅덩이 주의 · 기둥 뒤로 백지 삭제 엄폐',
  4: '거울 기둥·원형 외벽에 튕기면 1.85배 반사 & 실드 파쇄',
  5: '등불 빛 안으로 그림자 유인 · 쇠창살 압축 시 중앙 유지',
  6: '황금 기둥 뒤로 빔 엄폐 · 붉은 선 화로 파괴',
  7: '붉은 압축 폐기탄을 [F] 제로데이 패링으로 되돌려 장갑 파쇄',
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
  onDismissTutorial?: () => void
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
  onDismissTutorial,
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

  useEffect(() => {
    if (!act2Choices || !onPickAct2 || act2Choices.choices.length === 0) return
    const onKey = (ev: KeyboardEvent) => {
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

            <div className="flex items-center flex-wrap gap-x-2.5 gap-y-0.5 font-mono text-[10px] tabular-nums pt-0.5">
              <span className={hud.dashCdPct >= 1 ? 'text-on-surface' : 'text-on-surface-dim'}>
                [SPC] 대시 {Math.round(hud.dashCdPct * 100)}%
              </span>
              {hud.act === 2 && hud.act2 ? (
                <>
                  <span className={hud.act2.parryReady ? 'text-[#38bdf8] font-bold' : 'text-on-surface-dim'}>
                    [F] 패링 {Math.round(hud.act2.parryCdPct * 100)}%
                  </span>
                  <span style={{ color: hud.soulCdPct >= 1 ? hud.act2.coreHex : '#787882' }}>
                    [우클릭] {hud.act2.coreName ? `${hud.act2.coreName} Lv.${hud.act2.coreLevel}` : '파편 쇄도'} ({Math.round(hud.soulCdPct * 100)}%)
                  </span>
                  <span className={hud.awakeningPct >= 100 ? 'text-primary font-bold' : 'text-on-surface-dim'}>
                    [Q] Reflog {hud.awakeningPct}%
                  </span>
                </>
              ) : (
                <>
                  {!isSolo && (
                    <span style={{ color: hud.soulCdPct >= 1 ? AXIS_META[hud.mainAxis].hex : '#787882' }}>
                      [우클릭] {AXIS_META[hud.mainAxis].mainSkill} Lv.{hud.axisLevels[hud.mainAxis]} ({Math.round(hud.soulCdPct * 100)}%)
                    </span>
                  )}
                  <span className={hud.awakeningPct >= 100 ? 'text-primary font-bold' : 'text-on-surface-dim'}>
                    [Q] {AXIS_META[hud.mainAxis].ultName} {hud.awakeningPct}%
                  </span>
                </>
              )}
            </div>

            {hud.act === 2 && hud.act2 && (
              <div className="flex items-center flex-wrap gap-1 pt-0.5">
                <span
                  className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-xs border"
                  style={{
                    color: hud.act2.echoHex,
                    borderColor: `${hud.act2.echoHex}66`,
                    backgroundColor: `${hud.act2.echoHex}14`,
                  }}
                >
                  잔향 · {hud.act2.echoName}
                </span>
                {hud.act2.overclockStacks > 0 && (
                  <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-xs border border-[#facc15]/60 text-[#facc15] bg-[#facc15]/10">
                    OC {hud.act2.overclockStacks}/5
                  </span>
                )}
                {hud.act2.anchorPlaced && (
                  <span className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-xs border border-[#a78bfa]/70 text-[#c4b5fd] bg-[#a78bfa]/15">
                    앵커 설치됨
                  </span>
                )}
                {hud.act2.patches.map((pt) => (
                  <span
                    key={pt.id}
                    className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-xs border"
                    style={{ color: pt.hex, borderColor: `${pt.hex}66`, backgroundColor: `${pt.hex}14` }}
                  >
                    {pt.name}
                  </span>
                ))}
              </div>
            )}

            {hud.act !== 2 && hud.activeDuos.length > 0 && (
              <div className="flex items-center flex-wrap gap-1 pt-0.5">
                {hud.activeDuos.map((duoId) => {
                  const duo = DUO_SYNERGY_META[duoId]
                  return (
                    <span
                      key={duoId}
                      className="font-mono text-[9px] font-bold px-1.5 py-0.5 rounded-xs border"
                      style={{ color: duo.hex, borderColor: `${duo.hex}66`, backgroundColor: `${duo.hex}14` }}
                    >
                      ⚡ {duo.name}
                    </span>
                  )
                })}
              </div>
            )}

            {hud.act !== 2 && !isSolo && (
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
            {!hud.bossBanner && FLOOR_GIMMICK_TIPS[getFloorNumberForRoom(hud.room)] && (
              <div className="bg-[#090d14]/78 backdrop-blur-sm border border-white/10 rounded-full px-3 py-0.5 font-mono text-[10px] text-[#cbd5e1] keep-all text-center">
                {FLOOR_GIMMICK_TIPS[getFloorNumberForRoom(hud.room)]}
              </div>
            )}
            {hud.bossName && (
              <div className={`w-full bg-surface/90 border rounded-xs px-3 py-1.5 flex flex-col gap-1 ${
                hud.bossInvulnerable ? 'border-on-surface-dim' : 'border-danger/70'
              }`}>
                <div className="flex items-center justify-between gap-2 font-headline text-xs font-bold">
                  <span className={hud.bossInvulnerable ? 'text-on-surface-muted' : 'text-danger'}>
                    {hud.bossName}
                  </span>
                  <span className="font-mono text-[11px] text-on-surface-muted tabular-nums shrink-0">
                    {hud.bossHp} / {hud.bossMaxHp}
                  </span>
                </div>
                <div className="w-full h-2 bg-track overflow-hidden">
                  <div
                    className={`h-full transition-all duration-100 ${
                      hud.bossInvulnerable ? 'bg-on-surface-dim' : 'bg-danger'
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
        <div className="pointer-events-auto flex items-center gap-2">
          {onJumpRoom && (
            <select
              aria-label="DEV 방 이동"
              value={hud?.room ?? 1}
              onChange={(e) => {
                onJumpRoom(Number(e.target.value))
                e.currentTarget.blur()
              }}
              className="bg-surface/85 border border-primary/40 rounded-xs px-2 py-1 font-mono text-[10px] text-primary focus:border-primary focus:outline-none cursor-pointer max-w-[165px]"
              title="개발용 방 즉시 이동"
            >
              {ALL_FLOOR_ROOMS.map((room, idx) => (
                <option key={room.label} value={idx + 1} className="bg-surface text-on-surface">
                  DEV {idx + 1}방 · {room.label}
                </option>
              ))}
            </select>
          )}
          <span className="hidden md:inline bg-surface/80 border border-hairline rounded-xs px-2.5 py-1 font-mono text-[10px] text-on-surface-dim">
            WASD · 좌클릭 · 우클릭/E · SPACE · F 카운터 · Q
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

      {/* MMO Raid QTE Key Sequence Overlay */}
      {hud?.raidQte && (
        <div className="pointer-events-none fixed inset-x-0 bottom-20 z-40 flex justify-center px-4">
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
                    {k === 'SPACE' ? '␣' : k}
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
        <div className="pointer-events-none fixed inset-x-0 bottom-24 z-40 flex justify-center px-4">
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
              {hud.raidParry.inWindow ? '⚡ 지금 F! 카운터!' : hud.raidParry.title}
            </span>
            <div className="w-48 h-2 bg-track overflow-hidden rounded-full">
              <div
                className="h-full transition-[width] duration-75"
                style={{
                  width: `${Math.round(hud.raidParry.progress * 100)}%`,
                  backgroundColor: hud.raidParry.inWindow ? '#fde047' : '#38bdf8',
                }}
              />
            </div>
          </div>
        </div>
      )}

      {/* Room 1 Interactive Tutorial Checklist (non-blocking bottom pill) */}
      {hud?.tutorial && !brandChoices && !hud.raidQte && !hud.raidParry && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
          {hud.tutorial.complete ? (
            <div className="bg-[#081a12]/92 border border-[#4ade80]/70 rounded-xs px-4 py-2 backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.65)]">
              <span className="font-headline text-xs sm:text-sm font-bold text-[#4ade80] keep-all">
                ✓ 기본 조작 완료! 이제 1층 판관을 돌파하라
              </span>
            </div>
          ) : (
            <div className="bg-[#090b11]/88 border border-white/15 rounded-xs px-3.5 py-2 backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.65)] flex items-center gap-2 sm:gap-3 flex-wrap justify-center">
              <span className="font-mono text-[10px] font-bold text-primary tracking-wider">
                기본 조작
              </span>
              {[
                { key: 'WASD', label: '이동', done: hud.tutorial.moved },
                { key: '좌클릭', label: '공격', done: hud.tutorial.fired },
                ...(!hud.tutorial.isSolo
                  ? [{ key: '우클릭/E', label: '주력 스킬', done: hud.tutorial.skilled }]
                  : []),
                { key: 'SPACE', label: '대시', done: hud.tutorial.dashed },
              ].map((step) => (
                <span
                  key={step.key}
                  className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-xs border font-mono text-[10px] transition-colors ${
                    step.done
                      ? 'bg-[#4ade80]/15 border-[#4ade80]/60 text-[#4ade80]'
                      : 'bg-surface/80 border-white/15 text-on-surface-muted'
                  }`}
                >
                  {step.done && <span>✓</span>}
                  <strong className={step.done ? 'text-[#4ade80]' : 'text-on-surface'}>{step.key}</strong>
                  <span>{step.label}</span>
                </span>
              ))}
              {onDismissTutorial && (
                <button
                  type="button"
                  onClick={onDismissTutorial}
                  aria-label="조작 안내 닫기"
                  className="pointer-events-auto ml-0.5 px-1.5 py-0.5 rounded-xs text-[11px] font-mono text-on-surface-dim hover:text-on-surface hover:bg-white/10 transition-colors cursor-pointer"
                >
                  ✕
                </button>
              )}
            </div>
          )}
        </div>
      )}

      {/* Act 2 Room 18 compact control tip */}
      {hud?.act === 2 && hud.room === 18 && !act2Choices && !brandChoices && (
        <div className="pointer-events-none fixed inset-x-0 bottom-5 z-20 flex justify-center px-4">
          <div className="bg-[#090b11]/88 border border-[#38bdf8]/40 rounded-xs px-4 py-2 backdrop-blur-md shadow-[0_12px_32px_rgba(0,0,0,0.65)] flex items-center gap-3 flex-wrap justify-center font-mono text-[10px]">
            <span className="font-bold text-[#38bdf8]">2막 · 7층</span>
            <span className="text-on-surface">좌클릭 파편 투척</span>
            <span className="text-[#fde047] font-bold">F 제로데이 패링 (상시 반사)</span>
            <span className="text-on-surface-muted">SPACE 대시</span>
            <span className="text-on-surface-dim">{hud.act2?.parryCount ?? 0}패링</span>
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
              <div className="flex items-center gap-2.5 flex-wrap">
                <span className="font-mono text-[11px] font-bold border px-2 py-0.5 text-danger border-danger">
                  스테이지 보스 각성
                </span>
                <h2 className="font-headline text-lg sm:text-xl font-bold text-on-surface">
                  보스 격파! 대형 각성 1개 선택 (키보드 1·2·3)
                </h2>
              </div>
            </div>

            <div className="relative z-10 grid grid-cols-1 md:grid-cols-3 gap-3">
              {brandChoices.map((choice, idx) => {
                const meta = AXIS_META[choice.axis]
                const willEvolve = choice.nextLevel > choice.currentLevel
                return (
                  <button
                    key={`${choice.id}-${idx}`}
                    type="button"
                    onClick={() => onPickBrand(choice)}
                    className={`relative bg-surface border rounded-xs p-4 text-left flex flex-col gap-2 transition-colors cursor-pointer ${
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
                      <span className={`text-[10px] font-bold px-1.5 py-0.5 rounded-xs border ${
                        willEvolve
                          ? 'text-primary border-primary/60 bg-primary/10'
                          : 'text-on-surface-muted border-hairline'
                      }`}>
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
        <div className="pointer-events-auto fixed inset-0 z-50 bg-black/78 flex items-center justify-center px-4">
          <div className="relative overflow-hidden w-full max-w-[920px] bg-card border border-[#38bdf8]/45 rounded-xs p-6 flex flex-col gap-5 shadow-[0_24px_72px_rgba(0,0,0,0.9)]">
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
              className={`relative z-10 grid grid-cols-1 gap-3 ${
                act2Choices.choices.length >= 4 ? 'sm:grid-cols-2 lg:grid-cols-4' : 'md:grid-cols-3'
              }`}
            >
              {act2Choices.choices.map((card, idx) => (
                <button
                  key={card.id}
                  type="button"
                  onClick={() => onPickAct2(card)}
                  className="relative bg-surface border border-hairline hover:border-primary rounded-xs p-4 text-left flex flex-col gap-2 transition-all cursor-pointer hover:-translate-y-0.5"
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
    </div>
  )
}
