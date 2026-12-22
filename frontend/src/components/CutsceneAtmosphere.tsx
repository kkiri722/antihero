interface CutsceneAtmosphereProps {
  variant: 'intro' | 'act2'
}

export const CUTSCENE_VIDEO_FILTERS = {
  intro: 'contrast(1.08) saturate(0.84) brightness(0.92) sepia(0.08)',
  act2: 'contrast(1.14) saturate(0.76) brightness(0.86)',
} as const

export function CutsceneAtmosphere({ variant }: CutsceneAtmosphereProps) {
  const isAct2 = variant === 'act2'

  return (
    <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden" aria-hidden="true">
      {/* 1. Subtle mood tint connecting 3D render colors to in-game underworld palette */}
      <div
        className="absolute inset-0"
        style={{
          background: isAct2
            ? 'linear-gradient(160deg, rgba(16,24,42,0.34) 0%, rgba(10,8,14,0.12) 48%, rgba(68,14,22,0.36) 100%)'
            : 'linear-gradient(180deg, rgba(12,16,26,0.28) 0%, rgba(10,10,12,0.08) 50%, rgba(28,18,10,0.28) 100%)',
        }}
      />

      {/* 2. Matte surface grit & faint hanji fiber matching HUD/arena texture */}
      <div
        className="absolute inset-0 bg-repeat opacity-[0.12] mix-blend-overlay"
        style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '360px 360px' }}
      />
      <div
        className="absolute inset-0 bg-cover bg-center opacity-[0.07] mix-blend-soft-light"
        style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
      />

      {/* 3. Slow drifting underworld mist */}
      <div className="absolute inset-0 overflow-hidden opacity-[0.10] mix-blend-screen">
        <div
          className="h-full w-[200%] bg-repeat-x bg-bottom animate-cutscene-mist"
          style={{
            backgroundImage: 'url(/game/textures/fog-wisps.webp)',
            backgroundSize: '50% 100%',
            filter: isAct2 ? 'hue-rotate(15deg) brightness(0.85)' : 'sepia(0.25) brightness(0.82)',
          }}
        />
      </div>

      {/* 4. Soft cinematic radial vignette + slim letterbox bars */}
      <div
        className="absolute inset-0"
        style={{
          background: isAct2
            ? 'radial-gradient(ellipse at center, transparent 42%, rgba(2,4,8,0.72) 100%)'
            : 'radial-gradient(ellipse at center, transparent 46%, rgba(4,5,8,0.68) 100%)',
        }}
      />
      <div className="absolute inset-x-0 top-0 h-[3.5vh] max-h-[26px] bg-black/92" />
      <div className="absolute inset-x-0 bottom-0 h-[3.5vh] max-h-[26px] bg-black/92" />
    </div>
  )
}
