import { TALISMAN_PRESETS } from '../../data/talismanRules'
import type { TalismanConfig, TalismanPreset } from '../../types/hub'

interface PresetBarProps {
  config: TalismanConfig
  onSelectPreset: (preset: TalismanPreset) => void
}

function isSamePreset(config: TalismanConfig, preset: TalismanPreset): boolean {
  if (config.purpose !== preset.config.purpose) return false
  if (config.mood !== preset.config.mood) return false
  if (config.format !== preset.config.format) return false
  if (config.talismans.length !== preset.config.talismans.length) return false
  const setA = new Set(config.talismans)
  return preset.config.talismans.every((id) => setA.has(id))
}

export function PresetBar({ config, onSelectPreset }: PresetBarProps) {
  const activePreset = TALISMAN_PRESETS.find((p) => isSamePreset(config, p))

  return (
    <section aria-label="국밥 프리셋" className="w-full bg-card border border-hairline rounded-xs p-4 sm:p-5 flex flex-col gap-3">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1.5">
        <h2 className="font-headline text-sm font-bold text-on-surface keep-all">
          원클릭 국밥 프리셋
        </h2>
        <span className="font-body text-xs text-on-surface-muted keep-all">
          {activePreset ? activePreset.description : '직접 고른 커스텀 조합 적용 중'}
        </span>
      </div>

      <div className="flex flex-wrap gap-2">
        {TALISMAN_PRESETS.map((preset) => {
          const active = activePreset?.id === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() => onSelectPreset(preset)}
              aria-pressed={active}
              className={`min-h-[40px] px-3.5 py-2 rounded-xs border font-headline text-xs sm:text-[13px] font-bold transition-colors cursor-pointer keep-all text-left ${
                active
                  ? 'border-primary bg-primary/15 text-primary'
                  : 'border-hairline bg-surface text-on-surface-muted hover:text-on-surface hover:border-input-border'
              }`}
            >
              {preset.label}
            </button>
          )
        })}
      </div>
    </section>
  )
}
