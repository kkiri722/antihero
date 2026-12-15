import type { KeyStat, ModulesResult, Verdict } from '../types/scan'

interface VerdictCardProps {
  targetUrl: string
  verdict: Verdict
  modules: ModulesResult
  prevTopPercent?: number | null
}

const GRADE_LABEL: Record<
  Verdict['grade'],
  { text: string; colorClass: string; hex: string; mascot: string }
> = {
  DOA: {
    text: 'DOA · 출시 즉시 사망',
    colorClass: 'text-danger',
    hex: '#E63946',
    mascot: '/mascot/404.webp',
  },
  BLEEDING: {
    text: 'BLEEDING · 수명 단축',
    colorClass: 'text-primary',
    hex: '#F5C542',
    mascot: '/mascot/angry.webp',
  },
  SPARED: {
    text: 'SPARED · 생존 유예',
    colorClass: 'text-success',
    hex: '#4ADE80',
    mascot: '/mascot/basic.webp',
  },
}

const TONE_CLASS: Record<KeyStat['tone'], string> = {
  danger: 'text-danger',
  warn: 'text-primary',
  muted: 'text-on-surface',
}

const TONE_HEX: Record<KeyStat['tone'], string> = {
  danger: '#E63946',
  warn: '#F5C542',
  muted: '#F4F4F5',
}

function getStats(verdict: Verdict, modules: ModulesResult): KeyStat[] {
  if (verdict.key_stats && verdict.key_stats.length > 0) {
    return verdict.key_stats
  }
  const criticalCount = [...modules.crash, ...modules.leak, ...modules.bounce].filter(
    (f) => !f.passed && f.severity === 'critical'
  ).length
  return [
    { label: '치명 결함', value: `${criticalCount}건`, tone: criticalCount > 0 ? 'danger' : 'muted' },
    {
      label: '방문자 1,000명당 초과 API',
      value: `+${verdict.estimated_waste_per_1k_visitors.extra_api_calls.toLocaleString()}회`,
      tone: 'muted',
    },
    {
      label: '방문자 1,000명당 트래픽 낭비',
      value: `${verdict.estimated_waste_per_1k_visitors.wasted_bandwidth_gb}GB`,
      tone: 'muted',
    },
  ]
}

function _drawWrappedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  startY: number,
  maxWidth: number,
  lineHeight: number,
  maxLines = 3
) {
  const words = text.split(' ')
  let line = ''
  let y = startY
  let count = 0
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > maxWidth && line) {
      ctx.fillText(line, x, y)
      count++
      if (count >= maxLines - 1) {
        line = w
        y += lineHeight
        break
      }
      line = w
      y += lineHeight
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, x, y)
}

function _loadOptionalImage(src: string): Promise<HTMLImageElement | null> {
  return new Promise((resolve) => {
    const img = new Image()
    img.onload = () => resolve(img)
    img.onerror = () => resolve(null)
    img.src = src
  })
}

export function downloadVerdictPng(
  targetUrl: string,
  verdict: Verdict,
  modules: ModulesResult,
  prevTopPercent?: number | null
) {
  const renderAndSave = (mascotImg: HTMLImageElement | null, logoImg: HTMLImageElement | null) => {
    const canvas = document.createElement('canvas')
    canvas.width = 1200
    canvas.height = 630
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    ctx.fillStyle = '#080808'
    ctx.fillRect(0, 0, 1200, 630)
    ctx.fillStyle = '#0E0E10'
    ctx.fillRect(48, 48, 1104, 534)
    ctx.strokeStyle = '#1F1F23'
    ctx.lineWidth = 2
    ctx.strokeRect(48, 48, 1104, 534)

    const gradeMeta = GRADE_LABEL[verdict.grade]
    const stats = getStats(verdict, modules)

    if (logoImg) {
      const box = 44
      const scale = Math.min(box / logoImg.width, box / logoImg.height)
      const dw = logoImg.width * scale
      const dh = logoImg.height * scale
      ctx.drawImage(logoImg, 96 + (box - dw) / 2, 78 + (box - dh) / 2, dw, dh)
    }

    ctx.fillStyle = '#9CA3AF'
    ctx.font = 'bold 20px "Space Grotesk", sans-serif'
    ctx.fillText('anti-hero // 살생부', logoImg ? 152 : 96, 108)

    if (typeof verdict.top_percent === 'number') {
      const scorePart = typeof verdict.survival_score === 'number' ? ` · ${verdict.survival_score}점` : ''
      const deltaPart =
        prevTopPercent != null && prevTopPercent !== verdict.top_percent
          ? ` (직전 ${prevTopPercent}%)`
          : ''
      ctx.fillStyle = gradeMeta.hex
      ctx.font = 'bold 24px "JetBrains Mono", monospace'
      ctx.textAlign = 'right'
      ctx.fillText(`상위 ${verdict.top_percent}%${scorePart}${deltaPart}`, 1104, 108)
      ctx.textAlign = 'left'
    }

    ctx.fillStyle = '#787882'
    ctx.font = '18px "JetBrains Mono", monospace'
    ctx.fillText(targetUrl, 96, 144)

    const textX = mascotImg ? 286 : 96
    const maxHeadlineWidth = mascotImg ? 440 : 620
    if (mascotImg) {
      const boxW = 160
      const boxH = 200
      const scale = Math.min(boxW / mascotImg.width, boxH / mascotImg.height)
      const dw = mascotImg.width * scale
      const dh = mascotImg.height * scale
      ctx.drawImage(mascotImg, 96 + (boxW - dw) / 2, 204 + (boxH - dh) / 2, dw, dh)
    }

    ctx.fillStyle = gradeMeta.hex
    ctx.font = 'bold 24px "JetBrains Mono", monospace'
    ctx.fillText(gradeMeta.text, textX, 224)

    ctx.fillStyle = '#F4F4F5'
    ctx.font = 'bold 32px "Noto Sans KR", sans-serif'
    _drawWrappedText(ctx, verdict.headline, textX, 280, maxHeadlineWidth, 44, 3)

    ctx.strokeStyle = '#1F1F23'
    ctx.beginPath()
    ctx.moveTo(760, 180)
    ctx.lineTo(760, 440)
    ctx.stroke()

    stats.forEach((stat, idx) => {
      const sy = 222 + idx * 80
      ctx.fillStyle = '#9CA3AF'
      ctx.font = '15px "Noto Sans KR", sans-serif'
      ctx.fillText(stat.label, 800, sy)

      ctx.fillStyle = TONE_HEX[stat.tone]
      ctx.font = 'bold 20px "Noto Sans KR", sans-serif'
      _drawWrappedText(ctx, stat.value, 800, sy + 27, 320, 26, 2)
    })

    ctx.strokeStyle = '#1F1F23'
    ctx.beginPath()
    ctx.moveTo(96, 490)
    ctx.lineTo(1104, 490)
    ctx.stroke()

    ctx.fillStyle = '#9CA3AF'
    ctx.font = '18px "Noto Sans KR", sans-serif'
    ctx.fillText(`AI 티 지수 ${verdict.slop_score}% · 생존 등급과는 무관한 참고치`, 96, 536)

    const link = document.createElement('a')
    link.download = 'anti-hero-verdict.png'
    link.href = canvas.toDataURL('image/png')
    link.click()
  }

  void Promise.all([
    _loadOptionalImage('/mascot/antihero-404.png'),
    _loadOptionalImage('/logo.png'),
  ]).then(([mascotImg, logoImg]) => renderAndSave(mascotImg, logoImg))
}

export function VerdictCard({ targetUrl, verdict, modules, prevTopPercent }: VerdictCardProps) {
  const gradeMeta = GRADE_LABEL[verdict.grade]
  const stats = getStats(verdict, modules)
  const filledSegments = Math.round((verdict.slop_score / 100) * 10)
  const hasRank = typeof verdict.top_percent === 'number'
  const hasDelta = hasRank && prevTopPercent != null && prevTopPercent !== verdict.top_percent
  const improved = hasDelta && verdict.top_percent! < prevTopPercent!

  return (
    <section
      aria-label="생존 판정 요약"
      className="w-full bg-card border border-hairline rounded-sm p-6 sm:p-8 flex flex-col gap-6"
    >
      <div className="grid grid-cols-1 md:grid-cols-[1.4fr_1fr] gap-8 items-center">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="w-32 h-28 sm:w-36 sm:h-28 shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={gradeMeta.mascot}
              alt="anti-hero 404 부적 저승사자"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <div className="flex flex-col gap-2">
            <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
              <span className={`font-mono text-[13px] font-bold tracking-wide tabular-nums ${gradeMeta.colorClass}`}>
                {gradeMeta.text}
              </span>
              {hasRank && (
                <span className="inline-flex items-baseline gap-1.5 font-mono text-[13px] tabular-nums px-2 py-0.5 rounded-xs border border-hairline bg-surface/60">
                  <strong className={`font-bold ${gradeMeta.colorClass}`}>상위 {verdict.top_percent}%</strong>
                  {typeof verdict.survival_score === 'number' && (
                    <span className="text-on-surface-muted text-xs">{verdict.survival_score}점</span>
                  )}
                </span>
              )}
              {hasDelta && (
                <span
                  className={`font-mono text-xs font-semibold tabular-nums ${
                    improved ? 'text-success' : 'text-danger'
                  }`}
                >
                  상위 {prevTopPercent}% → {verdict.top_percent}%
                </span>
              )}
            </div>
            <h1 className="font-headline text-2xl sm:text-[28px] sm:leading-[38px] font-bold text-on-surface keep-all text-balance tracking-tight">
              {verdict.headline}
            </h1>
            <span className="font-mono text-xs text-on-surface-dim sm:hidden truncate max-w-[260px]">
              {targetUrl}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-4 md:border-l md:border-hairline md:pl-8">
          {stats.map((stat) => (
            <div key={stat.label} className="flex flex-col gap-0.5">
              <span className="font-body text-[13px] text-on-surface-muted keep-all">
                {stat.label}
              </span>
              <span
                className={`font-body text-[15px] font-semibold tabular-nums keep-all ${TONE_CLASS[stat.tone]}`}
              >
                {stat.value}
              </span>
            </div>
          ))}
        </div>
      </div>

      <div className="pt-4 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <span className="font-body text-sm text-on-surface-muted tabular-nums keep-all">
          AI 티 지수 {verdict.slop_score}% · 생존 등급과는 무관한 참고치
        </span>

        <div className="flex items-center gap-1" aria-label={`AI 티 지수 ${verdict.slop_score}%`}>
          {Array.from({ length: 10 }).map((_, idx) => (
            <span
              key={idx}
              className={`w-4 h-1 ${idx < filledSegments ? 'bg-on-surface-muted' : 'bg-hairline'}`}
            />
          ))}
        </div>
      </div>
    </section>
  )
}
