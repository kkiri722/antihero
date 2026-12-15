import type { BeforeAfterDelta, CheckFinding, ModulesResult, PillarScore, Verdict } from '../types/scan'

interface VerdictCardProps {
  targetUrl: string
  verdict: Verdict
  modules: ModulesResult
  scanMode?: 'quick' | 'deep' | 'repo'
  beforeAfter?: BeforeAfterDelta | null
}

const GRADE_LABEL: Record<
  Verdict['grade'],
  { text: string; colorClass: string; hex: string; mascot: string }
> = {
  DOA: {
    text: 'DOA · 배포 금지',
    colorClass: 'text-danger',
    hex: '#E63946',
    mascot: '/mascot/404.webp',
  },
  BLEEDING: {
    text: 'BLEEDING · 고치고 배포',
    colorClass: 'text-primary',
    hex: '#F5C542',
    mascot: '/mascot/angry.webp',
  },
  SPARED: {
    text: 'SPARED · 배포 OK',
    colorClass: 'text-success',
    hex: '#4ADE80',
    mascot: '/mascot/basic.webp',
  },
}

const TONE_STYLE: Record<
  PillarScore['tone'],
  { hex: string; dotClass: string; textClass: string }
> = {
  ok: { hex: '#4ADE80', dotClass: 'bg-success', textClass: 'text-success' },
  info: { hex: '#9CA3AF', dotClass: 'bg-on-surface-muted', textClass: 'text-on-surface-muted' },
  warn: { hex: '#F5C542', dotClass: 'bg-primary', textClass: 'text-primary' },
  danger: { hex: '#E63946', dotClass: 'bg-danger', textClass: 'text-danger' },
}

function getFallbackPillar(label: string, key: PillarScore['key'], items: CheckFinding[]): {
  label: string
  score: number
  max_score: number
  hex: string
  dotClass: string
  textClass: string
} {
  const releaseFails = items.filter((i) => !i.passed && (i.axis ?? 'release') === 'release')
  const hygieneFails = items.filter((i) => !i.passed && i.axis === 'hygiene')
  const hasCritical = releaseFails.some((i) => i.severity === 'critical')
  const hasWarning = releaseFails.some((i) => i.severity === 'warning')
  const tone: PillarScore['tone'] = hasCritical
    ? 'danger'
    : hasWarning
    ? 'warn'
    : hygieneFails.length > 0
    ? 'info'
    : 'ok'
  let score = 25
  for (const f of releaseFails) {
    score -= f.severity === 'critical' ? (key === 'crash' ? 12 : 15) : key === 'bounce' ? 8 : 6
  }
  score = Math.max(0, score - Math.min(6, hygieneFails.length * 2))
  const style = TONE_STYLE[tone]
  return { label, score, max_score: 25, ...style }
}

function buildDisplayPillars(verdict: Verdict, modules: ModulesResult) {
  if (verdict.pillar_scores && verdict.pillar_scores.length > 0) {
    return verdict.pillar_scores.map((p) => ({
      label: p.label,
      score: p.score,
      max_score: p.max_score || 25,
      ...TONE_STYLE[p.tone],
    }))
  }
  const base = [
    getFallbackPillar('안정성', 'crash', modules.crash),
    getFallbackPillar('보안', 'leak', modules.leak),
    getFallbackPillar('속도·UX', 'bounce', modules.bounce),
  ]
  if ((modules.repo?.length ?? 0) > 0) {
    base.push(getFallbackPillar('소스·정리', 'repo', modules.repo!))
  }
  return base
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
  scanMode: 'quick' | 'deep' | 'repo' = 'quick'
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
    const pillars = buildDisplayPillars(verdict, modules)
    const hasServerPillars = Boolean(verdict.pillar_scores && verdict.pillar_scores.length > 0)
    const totalScore =
      hasServerPillars && typeof verdict.total_score === 'number'
        ? verdict.total_score
        : Math.round((pillars.reduce((s, p) => s + p.score, 0) / (pillars.length * 25)) * 100)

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
    const modeLabel = scanMode === 'repo' ? '코드 검사' : scanMode === 'deep' ? '정밀 검사' : '빠른 검사'
    const profileSuffix = verdict.site_profile ? ` · ${verdict.site_profile}` : ''
    ctx.fillText(`상용 서비스 기준 · ${modeLabel}${profileSuffix}`, 800, 206)

    const tier = verdict.benchmark_tier || (verdict.grade === 'SPARED' ? '상용 출시 가능급' : '지인 단톡방 베타급')
    const comment = verdict.benchmark_comment || ''
    ctx.fillStyle = gradeMeta.hex
    ctx.font = 'bold 26px "Noto Sans KR", sans-serif'
    ctx.fillText(`${tier} · ${totalScore}점`, 800, 256)

    ctx.fillStyle = '#D4D4D8'
    ctx.font = '15px "Noto Sans KR", sans-serif'
    _drawWrappedText(ctx, comment, 800, 290, 310, 22, 2)

    ctx.strokeStyle = '#1F1F23'
    ctx.beginPath()
    ctx.moveTo(800, 344)
    ctx.lineTo(1104, 344)
    ctx.stroke()

    const colStep = pillars.length >= 4 ? 78 : 104
    pillars.forEach((p, idx) => {
      const px = 800 + idx * colStep
      ctx.fillStyle = p.hex
      ctx.beginPath()
      ctx.arc(px + 5, 380, 4, 0, Math.PI * 2)
      ctx.fill()

      ctx.fillStyle = '#9CA3AF'
      ctx.font = pillars.length >= 4 ? '12px "Noto Sans KR", sans-serif' : '14px "Noto Sans KR", sans-serif'
      ctx.fillText(p.label, px + 14, 385)

      ctx.fillStyle = p.hex
      ctx.font = 'bold 18px "JetBrains Mono", monospace'
      ctx.fillText(`${p.score}/${p.max_score}`, px, 418)
    })

    ctx.strokeStyle = '#1F1F23'
    ctx.beginPath()
    ctx.moveTo(96, 490)
    ctx.lineTo(1104, 490)
    ctx.stroke()

    const totalCore = verdict.total_core_count ?? 14
    const applicable = verdict.applicable_count ?? totalCore
    const hygieneCnt = verdict.hygiene_issue_count ?? 0
    const authSuffix = verdict.auth_wall_detected ? ' · 로그인 벽 내부 미검증' : ''
    const hygieneSuffix = hygieneCnt > 0 ? ` · 코드 정리 추천 ${hygieneCnt}건(등급 무관)` : ''
    ctx.fillStyle = '#9CA3AF'
    ctx.font = '18px "Noto Sans KR", sans-serif'
    ctx.fillText(`핵심 검증 ${applicable}/${totalCore}건${authSuffix}${hygieneSuffix}`, 96, 536)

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

export function VerdictCard({
  targetUrl,
  verdict,
  modules,
  scanMode = 'quick',
  beforeAfter = null,
}: VerdictCardProps) {
  const gradeMeta = GRADE_LABEL[verdict.grade]
  const pillars = buildDisplayPillars(verdict, modules)
  const hasRepo = pillars.length >= 4
  const hasServerPillars = Boolean(verdict.pillar_scores && verdict.pillar_scores.length > 0)
  const totalScore =
    hasServerPillars && typeof verdict.total_score === 'number'
      ? verdict.total_score
      : Math.round((pillars.reduce((s, p) => s + p.score, 0) / (pillars.length * 25)) * 100)
  const benchmarkTier =
    verdict.benchmark_tier || (verdict.grade === 'SPARED' ? '상용 출시 가능급' : '지인 단톡방 베타급')
  const totalCore = verdict.total_core_count ?? 14
  const applicable = verdict.applicable_count ?? totalCore
  const hygieneCnt = verdict.hygiene_issue_count ?? 0

  return (
    <section
      aria-label="배포 판정 요약"
      className="w-full bg-card border border-hairline rounded-sm p-7 sm:p-10 flex flex-col gap-7"
    >
      <div className="grid grid-cols-1 md:grid-cols-[1.55fr_1fr] gap-10 items-center">
        <div className="flex flex-col sm:flex-row items-start sm:items-center gap-6">
          <div className="w-28 h-24 sm:w-32 sm:h-28 shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={gradeMeta.mascot}
              alt="anti-hero 404 부적 저승사자"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <div className="flex flex-col gap-2 min-w-0">
            <span className={`font-mono text-[13px] font-bold tracking-wide tabular-nums ${gradeMeta.colorClass}`}>
              {gradeMeta.text}
            </span>
            <h1 className="font-headline text-xl sm:text-[24px] sm:leading-[34px] font-bold text-on-surface keep-all text-balance tracking-tight">
              {verdict.headline}
            </h1>
            <span className="font-mono text-xs text-on-surface-dim sm:hidden truncate max-w-[260px]">
              {targetUrl}
            </span>
          </div>
        </div>

        <div className="flex flex-col gap-4 pt-5 border-t border-hairline md:pt-0 md:border-t-0 md:border-l md:border-hairline md:pl-8">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center flex-wrap gap-2">
              <span className="font-body text-xs font-medium text-on-surface-muted keep-all">
                상용 서비스 기준
              </span>
              {verdict.site_profile && (
                <span className="font-mono text-[11px] text-on-surface-muted bg-surface border border-hairline px-2 py-0.5 rounded-xs">
                  {verdict.site_profile}
                </span>
              )}
              <span className="font-mono text-[11px] text-on-surface-muted bg-surface border border-hairline px-2 py-0.5 rounded-xs">
                {scanMode === 'repo' ? '코드' : scanMode === 'deep' ? '정밀' : '빠른'}
              </span>
            </div>
          </div>

          <div className="flex flex-col gap-1.5">
            <div className="flex items-baseline justify-between gap-3 flex-wrap">
              <span className={`font-headline text-2xl sm:text-[26px] leading-tight font-bold keep-all ${gradeMeta.colorClass}`}>
                {benchmarkTier}
              </span>
              <span className="font-mono text-sm text-on-surface-muted tabular-nums shrink-0">
                <strong className="text-lg font-bold text-on-surface">{totalScore}</strong> / 100점
              </span>
            </div>
            {beforeAfter && (
              <div className="inline-flex items-center gap-2 font-mono text-xs bg-surface border border-hairline rounded-xs px-2.5 py-1 w-fit">
                <span className="text-on-surface-dim">Before → After</span>
                <span className="text-on-surface-muted">
                  {beforeAfter.prev_grade} {beforeAfter.prev_score}점
                </span>
                <span className="text-on-surface-dim">→</span>
                <span
                  className={
                    beforeAfter.grade_improved || beforeAfter.score_delta > 0
                      ? 'text-success font-bold'
                      : 'text-on-surface font-bold'
                  }
                >
                  {verdict.grade} {totalScore}점 (
                  {beforeAfter.score_delta >= 0 ? `+${beforeAfter.score_delta}` : beforeAfter.score_delta}점)
                </span>
              </div>
            )}
            {verdict.benchmark_comment && (
              <p className="font-body text-xs sm:text-[13px] text-on-surface-muted keep-all leading-relaxed">
                {verdict.benchmark_comment}
              </p>
            )}
          </div>

          <div
            className={`grid ${
              pillars.length === 1
                ? 'grid-cols-1'
                : hasRepo
                ? 'grid-cols-2 sm:grid-cols-4'
                : 'grid-cols-3'
            } gap-2 pt-3 border-t border-hairline`}
          >
            {pillars.map((p) => (
              <div key={p.label} className="flex flex-col gap-0.5">
                <span className="inline-flex items-center gap-1.5 font-body text-xs text-on-surface-muted keep-all">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.dotClass}`} aria-hidden="true" />
                  {p.label}
                </span>
                <span className={`font-mono text-sm font-bold tabular-nums ${p.textClass}`}>
                  {p.score}/{p.max_score}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="pt-4 border-t border-hairline flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 font-body text-xs sm:text-sm text-on-surface-muted tabular-nums keep-all">
          <span>
            핵심 검증 <strong className="font-mono text-on-surface">{applicable}/{totalCore}</strong>건
          </span>
          {verdict.auth_wall_detected && (
            <span className="font-mono text-xs text-primary bg-surface border border-primary/40 px-2 py-0.5 rounded-xs">
              로그인 벽 내부 미검증
            </span>
          )}
          {(verdict.skipped_count ?? 0) > 0 && (
            <span className="font-mono text-xs text-on-surface-dim">
              · 시간 상한 생략 {verdict.skipped_count}건
            </span>
          )}
        </div>

        {hygieneCnt > 0 && (
          <span className="font-mono text-xs text-on-surface-muted keep-all">
            코드 정리 추천 {hygieneCnt}건 (출시 등급 무관)
          </span>
        )}
      </div>
    </section>
  )
}
