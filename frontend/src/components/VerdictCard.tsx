import type { ModulesResult, Verdict } from '../types/scan'

interface VerdictCardProps {
  targetUrl: string
  verdict: Verdict
  modules: ModulesResult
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

export function downloadVerdictPng(targetUrl: string, verdict: Verdict, modules: ModulesResult) {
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
  const criticalCount = [...modules.crash, ...modules.leak, ...modules.bounce].filter(
    (f) => !f.passed && f.severity === 'critical'
  ).length

  ctx.fillStyle = '#9CA3AF'
  ctx.font = 'bold 20px "Space Grotesk", sans-serif'
  ctx.fillText('anti-hero // 살생부', 96, 108)

  ctx.fillStyle = '#787882'
  ctx.font = '18px "JetBrains Mono", monospace'
  ctx.fillText(targetUrl, 96, 144)

  ctx.fillStyle = gradeMeta.hex
  ctx.font = 'bold 24px "JetBrains Mono", monospace'
  ctx.fillText(gradeMeta.text, 96, 224)

  ctx.fillStyle = '#F4F4F5'
  ctx.font = 'bold 34px "Noto Sans KR", sans-serif'
  const words = verdict.headline.split(' ')
  let line = ''
  let y = 282
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > 620) {
      ctx.fillText(line, 96, y)
      line = w
      y += 46
    } else {
      line = test
    }
  }
  if (line) ctx.fillText(line, 96, y)

  ctx.strokeStyle = '#1F1F23'
  ctx.beginPath()
  ctx.moveTo(760, 180)
  ctx.lineTo(760, 440)
  ctx.stroke()

  ctx.fillStyle = criticalCount > 0 ? '#E63946' : '#F4F4F5'
  ctx.font = 'bold 22px "Noto Sans KR", sans-serif'
  ctx.fillText(`치명 결함 ${criticalCount}건`, 800, 235)

  ctx.fillStyle = '#F4F4F5'
  ctx.fillText(
    `방문자 1,000명당 초과 API +${verdict.estimated_waste_per_1k_visitors.extra_api_calls.toLocaleString()}회`,
    800,
    300
  )
  ctx.fillText(
    `방문자 1,000명당 트래픽 낭비 ${verdict.estimated_waste_per_1k_visitors.wasted_bandwidth_gb}GB`,
    800,
    365
  )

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

export function VerdictCard({ targetUrl, verdict, modules }: VerdictCardProps) {
  const gradeMeta = GRADE_LABEL[verdict.grade]
  const allCore = [...modules.crash, ...modules.leak, ...modules.bounce]
  const criticalCount = allCore.filter((f) => !f.passed && f.severity === 'critical').length
  const filledSegments = Math.round((verdict.slop_score / 100) * 10)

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

        <div className="flex flex-col gap-4 md:border-l md:border-hairline md:pl-8">
          <span
            className={`font-body text-[15px] font-semibold tabular-nums keep-all ${
              criticalCount > 0 ? 'text-danger' : 'text-on-surface'
            }`}
          >
            치명 결함 {criticalCount}건
          </span>
          <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums keep-all">
            방문자 1,000명당 초과 API +{verdict.estimated_waste_per_1k_visitors.extra_api_calls.toLocaleString()}회
          </span>
          <span className="font-body text-[15px] font-semibold text-on-surface tabular-nums keep-all">
            방문자 1,000명당 트래픽 낭비 {verdict.estimated_waste_per_1k_visitors.wasted_bandwidth_gb}GB
          </span>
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
