import { ALL_AXES, AXIS_META, type RepoSoulProfile, type RunVerdict } from '../game/types'

interface SoulVerdictModalProps {
  profile: RepoSoulProfile
  verdict: RunVerdict
  onRetry: () => void
  onBackToTitle: () => void
}

function downloadVerdictCardPng(profile: RepoSoulProfile, verdict: RunVerdict): void {
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) return

  ctx.fillStyle = '#080808'
  ctx.fillRect(0, 0, W, H)

  ctx.fillStyle = '#0E0E10'
  ctx.fillRect(64, 72, W - 128, H - 144)
  ctx.strokeStyle = '#1F1F23'
  ctx.lineWidth = 2
  ctx.strokeRect(64, 72, W - 128, H - 144)

  const accent = verdict.cleared ? '#4ADE80' : '#E63946'
  ctx.fillStyle = accent
  ctx.fillRect(64, 72, W - 128, 6)

  ctx.fillStyle = accent
  ctx.font = 'bold 24px "JetBrains Mono", monospace'
  ctx.fillText(verdict.cleared ? '1층 나태지옥 돌파 완료' : `1층 나태지옥 ${verdict.reachedRoom}/${verdict.totalRooms}방 사망`, 112, 160)

  ctx.fillStyle = '#F4F4F5'
  ctx.font = 'bold 42px "Noto Sans KR", sans-serif'
  ctx.fillText(`${profile.owner} / ${profile.repo}`, 112, 232)

  ctx.fillStyle = '#F5C542'
  ctx.font = 'bold 48px "Noto Sans KR", sans-serif'
  ctx.fillText(`【 ${verdict.title} 】`, 112, 340)

  ctx.fillStyle = '#9CA3AF'
  ctx.font = '24px "JetBrains Mono", monospace'
  ctx.fillText(`처치 ${verdict.kills}기 · 소요 ${verdict.durationSec}초 · 성향 변화(Drift) ${verdict.driftRate}%`, 112, 404)

  const drawAxisBlock = (label: string, axes: typeof verdict.initialAxes, y: number) => {
    ctx.fillStyle = '#9CA3AF'
    ctx.font = 'bold 22px "Noto Sans KR", sans-serif'
    ctx.fillText(label, 112, y)

    let bx = 112
    const bw = W - 224
    ALL_AXES.forEach((axis) => {
      const sw = (axes[axis] / 100) * bw
      ctx.fillStyle = AXIS_META[axis].hex
      ctx.fillRect(bx, y + 20, sw, 26)
      bx += sw
    })

    let lx = 112
    ctx.font = 'bold 22px "JetBrains Mono", monospace'
    ALL_AXES.forEach((axis) => {
      ctx.fillStyle = AXIS_META[axis].hex
      ctx.fillText(`${AXIS_META[axis].short} ${axes[axis]}%`, lx, y + 84)
      lx += 215
    })
  }

  drawAxisBlock('처음 레포 태생 비율', verdict.initialAxes, 520)
  drawAxisBlock('내 플레이 본능 비율', verdict.finalAxes, 690)

  ctx.fillStyle = '#F4F4F5'
  ctx.font = '28px "Noto Sans KR", sans-serif'
  const words = verdict.comment.split(' ')
  let line = ''
  let cy = 910
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > W - 224 && line) {
      ctx.fillText(line, 112, cy)
      cy += 44
      line = w
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, 112, cy)

  ctx.fillStyle = '#F5C542'
  ctx.font = 'bold 24px "Space Grotesk", sans-serif'
  ctx.fillText('ANTI-HERO // 404 저승사자와 미련의 망령', 112, H - 120)

  const link = document.createElement('a')
  link.download = `anti-hero-soul-${profile.repo}.png`
  link.href = c.toDataURL('image/png')
  link.click()
}

export function SoulVerdictModal({
  profile,
  verdict,
  onRetry,
  onBackToTitle,
}: SoulVerdictModalProps) {
  return (
    <main className="min-h-screen w-full bg-surface text-on-surface flex items-center justify-center px-5 py-10">
      <section className="relative overflow-hidden w-full max-w-[780px] bg-card border border-hairline rounded-xs p-6 sm:p-8 flex flex-col gap-6">
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.14]"
          style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
          aria-hidden="true"
        />
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.05]"
          style={{ backgroundImage: 'url(/game/textures/card-hanji.webp)' }}
          aria-hidden="true"
        />
        <span className="pointer-events-none absolute top-0 left-0 w-3 h-3 border-t border-l border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute top-0 right-0 w-3 h-3 border-t border-r border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-0 left-0 w-3 h-3 border-b border-l border-danger" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-0 right-0 w-3 h-3 border-b border-r border-danger" aria-hidden="true" />

        <div className="relative z-10 flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-hairline pb-5">
          <div className="flex items-center gap-4">
            <img
              src={verdict.cleared ? '/mascot/angel.webp' : '/mascot/404.webp'}
              alt="판정 마스코트"
              className="w-20 h-20 object-contain shrink-0 bg-surface border border-hairline p-1.5"
            />
            <div className="flex flex-col gap-1">
              <span
                className={`font-mono text-[11px] font-bold px-2 py-0.5 border w-fit ${
                  verdict.cleared ? 'text-success border-success' : 'text-danger border-danger'
                }`}
              >
                {verdict.cleared ? '1층 돌파 완료' : `1층 ${verdict.reachedRoom}/${verdict.totalRooms}방 사망`}
              </span>
              <h1 className="font-headline text-2xl font-bold text-primary keep-all">
                【 {verdict.title} 】
              </h1>
              <span className="font-mono text-xs text-on-surface-muted tabular-nums">
                {profile.owner}/{profile.repo} · 처치 {verdict.kills}기 · {verdict.durationSec}초 · 변화율 {verdict.driftRate}%
              </span>
            </div>
          </div>
        </div>

        <div className="relative z-10 flex flex-col gap-4">
          {([
            ['처음 레포 태생', verdict.initialAxes],
            ['내 플레이 본능', verdict.finalAxes],
          ] as const).map(([label, axes]) => (
            <div key={label} className="flex flex-col gap-1.5">
              <span className="font-body text-xs text-on-surface-muted">{label}</span>
              <div className="w-full h-3 flex overflow-hidden rounded-xs border border-hairline">
                {ALL_AXES.map((axis) => (
                  <div
                    key={axis}
                    style={{ width: `${axes[axis]}%`, backgroundColor: AXIS_META[axis].hex }}
                  />
                ))}
              </div>
              <div className="grid grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                {ALL_AXES.map((axis) => (
                  <span key={axis} style={{ color: AXIS_META[axis].hex }}>
                    {AXIS_META[axis].short} {axes[axis]}%
                  </span>
                ))}
              </div>
            </div>
          ))}
        </div>

        <p className="relative z-10 bg-surface border border-hairline px-4 py-3 rounded-xs font-body text-sm text-on-surface keep-all leading-relaxed">
          &ldquo;{verdict.comment}&rdquo;
        </p>

        {profile.mode === 'solo' && (
          <p className="relative z-10 font-body text-xs text-primary keep-all">
            혼자 패려니 손이 모자라지? 다음 판엔 네 GitHub 레포 주소를 넣고 진짜 망령 파트너를 데려와봐.
          </p>
        )}

        <footer className="relative z-10 flex flex-wrap items-center justify-between gap-3 pt-2 border-t border-hairline">
          <button
            type="button"
            onClick={() => downloadVerdictCardPng(profile, verdict)}
            className="min-h-[40px] px-4 py-2 rounded-xs border border-primary text-primary font-headline text-xs sm:text-sm font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
          >
            4:5 성향 카드 PNG 저장
          </button>

          <div className="flex items-center gap-2.5">
            <button
              type="button"
              onClick={onBackToTitle}
              className="min-h-[40px] px-4 py-2 rounded-xs border border-hairline bg-surface font-body text-xs sm:text-sm text-on-surface-muted hover:text-on-surface cursor-pointer keep-all"
            >
              새 레포 소환
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[40px] px-5 py-2 rounded-xs bg-primary text-on-primary font-headline text-xs sm:text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all"
            >
              같은 레포로 재도전 →
            </button>
          </div>
        </footer>
      </section>
    </main>
  )
}
