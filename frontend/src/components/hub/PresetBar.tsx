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
    <section aria-label="빠른 프리셋" className="w-full border-b border-hairline">
      <div role="tablist" aria-label="프리셋 선택" className="flex flex-wrap items-center gap-x-6 sm:gap-x-8 gap-y-1">
        {TALISMAN_PRESETS.map((preset) => {
          const active = activePreset?.id === preset.id
          return (
            <button
              key={preset.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => onSelectPreset(preset)}
              className={`pb-3 pt-1 font-body text-xs sm:text-sm transition-colors cursor-pointer keep-all border-b-2 -mb-px ${
                active
                  ? 'border-primary text-on-surface font-bold'
                  : 'border-transparent text-on-surface-muted hover:text-on-surface font-medium'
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
