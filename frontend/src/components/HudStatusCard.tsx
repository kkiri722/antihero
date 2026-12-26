import { memo } from 'react'
import { ALL_AXES, AXIS_META, DUO_SYNERGY_META, type HudSnapshot } from '../game/types'

interface HudStatusCardProps {
  hud: HudSnapshot
  isSolo: boolean
}

interface SkillBarRowProps {
  keyCap?: string
  label: string
  pct: number
  color: string
  gradient?: string
  className?: string
  subLabel?: string
}

function SkillBarRow({ keyCap, label, pct, color, gradient, className = '', subLabel }: SkillBarRowProps) {
  const clamped = Math.max(0, Math.min(100, Math.round(pct)))
  const ready = clamped >= 100

  return (
    <div
      className={`flex flex-col gap-[2px] rounded-[4px] px-1.5 py-[2.5px] transition-colors duration-150 ${className}`}
      style={{
        backgroundColor: ready ? `${color}1f` : 'rgba(255,255,255,0.03)',
        border: ready ? `1px solid ${color}55` : '1px solid rgba(255,255,255,0.06)',
      }}
    >
      <div className="flex items-center justify-between gap-1.5 font-mono text-[9.5px] leading-none tabular-nums">
        <div className="flex items-center gap-1 min-w-0">
          {keyCap && (
            <span
              className="ah-ml-hud-keycap shrink-0 rounded-[2px] px-1 py-[1px] text-[8px] font-bold leading-none border"
              style={{
                color: ready ? '#09090b' : color,
                backgroundColor: ready ? color : 'rgba(0,0,0,0.45)',
                borderColor: ready ? color : `${color}55`,
              }}
            >
              {keyCap}
            </span>
          )}
          <span className={`truncate font-medium ${ready ? 'text-on-surface' : 'text-on-surface-muted'}`}>
            {label}
          </span>
          {subLabel && (
            <span className="shrink-0 text-[8.5px] text-on-surface-dim">{subLabel}</span>
          )}
        </div>
        <span
          className="shrink-0 font-bold tracking-tight"
          style={{ color: ready ? color : '#9ca3af' }}
        >
          {ready ? 'READY' : `${clamped}%`}
        </span>
      </div>
      <div className="w-full h-[3px] rounded-full bg-white/10 overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-100"
          style={{
            width: `${clamped}%`,
            background: gradient ?? color,
            boxShadow: ready ? `0 0 8px ${color}99` : undefined,
          }}
        />
      </div>
    </div>
  )
}

export const HudStatusCard = memo(function HudStatusCard({ hud, isSolo }: HudStatusCardProps) {
  const isAct2 = hud.act === 2 && Boolean(hud.act2)
  const hpPct = hud.maxHp > 0 ? Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100)) : 100
  const lowHp = hpPct <= 30 && hud.hp > 0

  const mainMeta = AXIS_META[hud.mainAxis]
  const accentHex = isAct2 ? '#38bdf8' : isSolo ? '#f5c542' : mainMeta.hex
  const badgeText = isAct2 ? 'soul.json' : isSolo ? 'SOLO' : mainMeta.short
  const dashPct = hud.dashCdPct * 100
  const skillPct = hud.soulCdPct * 100
  const ultPct = hud.awakeningPct

  return (
    <div
      className="ah-ml-hud-left bg-[#090b10]/88 backdrop-blur-md border border-white/12 rounded-xs px-[clamp(8px,0.95cqw,12px)] py-[clamp(6px,0.65cqw,9px)] flex flex-col gap-1.5 w-[clamp(205px,22cqw,282px)] shadow-[0_10px_28px_rgba(0,0,0,0.48)]"
      style={{ borderLeft: `3px solid ${accentHex}` }}
    >
      {/* Row 1: Class/Act badge + HP + Shield/Bomb */}
      <div className="ah-ml-hud-hp-row flex items-center justify-between gap-1.5 font-mono text-[11px] tabular-nums">
        <div className="flex items-center gap-1.5 min-w-0">
          <span
            className="inline-flex items-center gap-1 px-1.5 py-[1.5px] rounded-[3px] text-[9px] font-bold tracking-wider border shrink-0"
            style={{
              color: accentHex,
              borderColor: `${accentHex}55`,
              backgroundColor: `${accentHex}16`,
            }}
          >
            <span
              className="inline-block w-1.5 h-1.5 rounded-full"
              style={{ backgroundColor: accentHex }}
              aria-hidden="true"
            />
            {badgeText}
          </span>
          <span className={`font-bold ${lowHp ? 'text-[#ff6b72] animate-pulse' : 'text-[#f87171]'}`}>
            {hud.hp}<span className="text-white/40 font-normal">/{hud.maxHp}</span>
          </span>
        </div>

        {hud.act === 2 ? (
          <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-[3px] border border-[#f43f5e]/55 bg-[#f43f5e]/15 text-[#fda4af] text-[9.5px] font-bold">
            💣 ×{hud.shield}
          </span>
        ) : (
          hud.shield > 0 && (
            <span className="shrink-0 inline-flex items-center gap-0.5 px-1.5 py-[1px] rounded-[3px] border border-[#4ade80]/55 bg-[#4ade80]/15 text-[#86efac] text-[9.5px] font-bold">
              🛡 +{hud.shield}
            </span>
          )
        )}
      </div>

      {/* HP Bar */}
      <div className="ah-ml-hud-hp-bar w-full h-2 bg-white/10 rounded-full overflow-hidden">
        <div
          className="h-full rounded-full transition-[width] duration-100"
          style={{
            width: `${hpPct}%`,
            background: lowHp
              ? 'linear-gradient(90deg, #dc2626, #ff6b72)'
              : 'linear-gradient(90deg, #e11d48, #f87171)',
            boxShadow: lowHp ? '0 0 10px rgba(239,68,68,0.65)' : undefined,
          }}
        />
      </div>

      {/* Skill Charge Strips */}
      <div className="ah-ml-hud-cd-row flex flex-col gap-1 pt-0.5">
        <SkillBarRow
          className="ah-ml-hud-cd-dup"
          keyCap="SPACE"
          label="대시"
          pct={dashPct}
          color="#cbd5e1"
        />

        {isAct2 ? (
          <>
            <SkillBarRow
              className="ah-ml-hud-cd-dup"
              keyCap="E"
              label="FORCE PUSH"
              pct={skillPct}
              color="#38bdf8"
            />
            <SkillBarRow
              label="HYPER"
              pct={ultPct}
              color="#fde047"
              gradient="linear-gradient(90deg, #38bdf8, #4ade80, #fde047)"
            />
          </>
        ) : (
          <>
            {!isSolo && (
              <SkillBarRow
                className="ah-ml-hud-cd-dup"
                keyCap="E"
                label={mainMeta.mainSkill}
                subLabel={`Lv.${hud.axisLevels[hud.mainAxis]}`}
                pct={skillPct}
                color={mainMeta.hex}
              />
            )}
            <SkillBarRow
              keyCap="R"
              label={mainMeta.ultName}
              pct={ultPct}
              color="#f5c542"
              gradient={`linear-gradient(90deg, ${accentHex}, #fde047)`}
            />
          </>
        )}
      </div>

      {/* Act 2 Echo / Patches */}
      {isAct2 && hud.act2 && (
        <div className="ah-ml-hud-extra flex items-center flex-wrap gap-1 pt-0.5">
          <span
            className="font-mono text-[8.5px] font-bold px-1.5 py-[1px] rounded-[3px] border"
            style={{
              color: hud.act2.echoHex,
              borderColor: `${hud.act2.echoHex}55`,
              backgroundColor: `${hud.act2.echoHex}14`,
            }}
          >
            {hud.act2.echoName}
          </span>
          {hud.act2.patches.map((pt) => (
            <span
              key={pt.id}
              className="font-mono text-[8.5px] font-bold px-1.5 py-[1px] rounded-[3px] border"
              style={{ color: pt.hex, borderColor: `${pt.hex}55`, backgroundColor: `${pt.hex}14` }}
            >
              {pt.name}
            </span>
          ))}
        </div>
      )}

      {/* Act 1 Duo Synergies */}
      {!isAct2 && hud.activeDuos.length > 0 && (
        <div className="ah-ml-hud-extra flex items-center flex-wrap gap-1 pt-0.5">
          {hud.activeDuos.map((duoId) => {
            const duo = DUO_SYNERGY_META[duoId]
            return (
              <span
                key={duoId}
                className="font-mono text-[8.5px] font-bold px-1.5 py-[1px] rounded-[3px] border"
                style={{ color: duo.hex, borderColor: `${duo.hex}55`, backgroundColor: `${duo.hex}14` }}
              >
                ⚡ {duo.name}
              </span>
            )
          })}
        </div>
      )}

      {/* Act 1 4-Axis Proportion Bar */}
      {hud.act !== 2 && !isSolo && (
        <div
          className="ah-ml-hud-axis-bar w-full h-[5px] flex overflow-hidden rounded-full bg-white/10 mt-0.5"
          title={ALL_AXES.map((a) => `${AXIS_META[a].short} ${hud.liveAxes[a]}%`).join(' · ')}
        >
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

      {/* Context Bubbles (hidden on compact mobile landscape) */}
      {hud.commitBubble && (
        <div className="ah-ml-hud-extra font-mono text-[9.5px] text-primary truncate max-w-full">
          {hud.commitBubble}
        </div>
      )}
      {hud.shieldFileBubble && (
        <div className="ah-ml-hud-extra font-mono text-[9.5px] text-success truncate max-w-full">
          {hud.shieldFileBubble}
        </div>
      )}
    </div>
  )
})
