import type { CheckFinding, ModulesResult, Verdict } from '../types/scan'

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

function getPillarSummary(label: string, items: CheckFinding[]) {
  const total = items.length
  const passed = items.filter((i) => i.passed).length
  const hasCritical = items.some((i) => !i.passed && i.severity === 'critical')
  const hasWarning = items.some((i) => !i.passed && i.severity === 'warning')
  const hex = hasCritical ? '#E63946' : hasWarning ? '#F5C542' : '#4ADE80'
  const dotClass = hasCritical ? 'bg-danger' : hasWarning ? 'bg-primary' : 'bg-success'
  const textClass = hasCritical ? 'text-danger' : hasWarning ? 'text-primary' : 'text-success'
  return { label, passed, total, hex, dotClass, textClass }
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
    const pillars = [
      getPillarSummary('안정성', modules.crash),
      getPillarSummary('보안', modules.leak),
      getPillarSummary('속도·UX', modules.bounce),
    ]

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
    ctx.moveTo(760, 170)
    ctx.lineTo(760, 450)
    ctx.stroke()

    ctx.fillStyle = '#9CA3AF'
    ctx.font = '15px "Noto Sans KR", sans-serif'
    const profileSuffix = verdict.site_profile ? ` · ${verdict.site_profile}` : ''
    ctx.fillText(`생존 평가${profileSuffix}`, 800, 206)

    const topPct = verdict.top_percent ?? 1
    const score = verdict.survival_score ?? 100
    ctx.fillStyle = gradeMeta.hex
    ctx.font = 'bold 48px "Space Grotesk", sans-serif'
    ctx.fillText(`상위 ${topPct}%`, 800, 268)

    ctx.fillStyle = '#F4F4F5'
    ctx.font = 'bold 26px "JetBrains Mono", monospace'
    const scoreStr = `${score}`
    ctx.fillText(scoreStr, 800, 312)
    const scoreW = ctx.measureText(scoreStr).width
    ctx.fillStyle = '#9CA3AF'
    ctx.font = '16px "Noto Sans KR", sans-serif'
    const deltaStr =
      prevTopPercent != null && prevTopPercent !== topPct ? `   (직전 상위 ${prevTopPercent}%)` : ''
    ctx.fillText(` / 100점${deltaStr}`, 804 + scoreW, 312)

    ctx.strokeStyle = '#1F1F23'
    ctx.beginPath()
    ctx.moveTo(800, 344)
    ctx.lineTo(1104, 344)
    ctx.stroke()

    pillars.forEach((p, idx) => {
      const px = 800 + idx * 104
      ctx.fillStyle = p.hex
      ctx.beginPath()
      ctx.arc(px + 5, 380, 4, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#9CA3AF'
      ctx.font = '14px "Noto Sans KR", sans-serif'
      ctx.fillText(p.label, px + 16, 385)

      ctx.fillStyle = p.hex
      ctx.font = 'bold 20px "JetBrains Mono", monospace'
      ctx.fillText(`${p.passed}/${p.total}`, px, 418)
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
  const filledSegments = Math.round((verdict.slop_score / 100) * 10)
  const hasRank = typeof verdict.top_percent === 'number'
  const hasDelta = hasRank && prevTopPercent != null && prevTopPercent !== verdict.top_percent
  const improved = hasDelta && verdict.top_percent! < prevTopPercent!
  const pillars = [
    getPillarSummary('안정성', modules.crash),
    getPillarSummary('보안', modules.leak),
    getPillarSummary('속도·UX', modules.bounce),
  ]

  return (
    <section
      aria-label="생존 판정 요약"
      className="w-full bg-card border border-hairline rounded-sm p-6 sm:p-8 flex flex-col gap-6"
    >
      <div className="grid grid-cols-1 md:grid-cols-[1.45fr_1fr] gap-8 items-center">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="w-32 h-28 sm:w-36 sm:h-28 shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={gradeMeta.mascot}
              alt="anti-hero 404 부적 저승사자"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <div className="flex flex-col gap-2">
            <span className={`font-mono text-[13px] font-bold tracking-wide tabular-nums ${gradeMeta.colorClass}`}>
              {gradeMeta.text}
            </span>
            <h1 className="font-headline text-2xl sm:text-[28px] sm:leading-[38px] font-bold text-on-surface keep-all text-balance tracking-tight">
              {verdict.headline}
            </h1>
            <span className="font-mono text-xs text-on-surface-dim sm:hidden truncate max-w-[260px]">
              {targetUrl}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-4 pt-5 border-t border-hairline md:pt-0 md:border-t-0 md:border-l md:border-hairline md:pl-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2">
              <span className="font-body text-xs font-medium text-on-surface-muted keep-all">
                생존 평가
              </span>
              {verdict.site_profile && (
                <span className="font-mono text-[11px] text-on-surface-muted bg-surface border border-hairline px-2 py-0.5 rounded-xs">
                  {verdict.site_profile}
                </span>
              )}
            </div>
            {hasDelta && (
              <span
                className={`font-mono text-xs font-semibold tabular-nums px-2 py-0.5 rounded-xs bg-surface border border-hairline ${
                  improved ? 'text-success' : 'text-danger'
                }`}
              >
                상위 {prevTopPercent}% → {verdict.top_percent}%
              </span>
            )}
          </div>

          <div className="flex items-baseline gap-3 flex-wrap">
            {hasRank && (
              <span className={`font-display text-4xl sm:text-[42px] leading-none font-bold tabular-nums ${gradeMeta.colorClass}`}>
                상위 {verdict.top_percent}%
              </span>
            )}
            {typeof verdict.survival_score === 'number' && (
              <span className="inline-flex items-baseline gap-1 font-mono tabular-nums">
                <strong className="text-xl font-bold text-on-surface">{verdict.survival_score}</strong>
                <span className="text-xs text-on-surface-muted">/ 100점</span>
              </span>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2 pt-3 border-t border-hairline">
            {pillars.map((p) => (
              <div key={p.label} className="flex flex-col gap-0.5">
                <span className="inline-flex items-center gap-1.5 font-body text-xs text-on-surface-muted keep-all">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.dotClass}`} aria-hidden="true" />
                  {p.label}
                </span>
                <span className={`font-mono text-sm font-bold tabular-nums ${p.textClass}`}>
                  {p.passed}/{p.total}
                </span>
              </div>
            ))}
          </div>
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
