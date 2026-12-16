import type { BeforeAfterDelta, CheckFinding, ModulesResult, PillarScore, TargetPlatform, Verdict } from '../types/scan'

interface VerdictCardProps {
  targetUrl: string
  verdict: Verdict
  modules: ModulesResult
  scanMode?: 'quick' | 'deep' | 'repo'
  targetPlatform?: TargetPlatform
  beforeAfter?: BeforeAfterDelta | null
}

function getVerdictMascot(grade: Verdict['grade'], totalScore: number): string {
  if (totalScore >= 85 && grade !== 'DOA') return '/mascot/angel.webp'
  if (grade === 'DOA') return '/mascot/sosoangry.webp'
  if (grade === 'BLEEDING') return totalScore >= 70 ? '/mascot/angry2.webp' : '/mascot/angry.webp'
  return '/mascot/basic.webp'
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
  maxLines = 4
) {
  let y = startY
  let count = 0
  const paragraphs = text.split('\n')
  for (const para of paragraphs) {
    if (count >= maxLines) break
    const words = para.trim().split(/\s+/).filter(Boolean)
    if (words.length === 0) continue
    let line = ''
    for (const w of words) {
      const test = line ? `${line} ${w}` : w
      if (ctx.measureText(test).width > maxWidth && line) {
        ctx.fillText(line, x, y)
        count++
        y += lineHeight
        if (count >= maxLines) {
          line = ''
          break
        }
        line = w
      } else {
        line = test
      }
    }
    if (line && count < maxLines) {
      ctx.fillText(line, x, y)
      count++
      y += lineHeight
    }
  }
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
  scanMode: 'quick' | 'deep' | 'repo' = 'quick',
  beforeAfter?: BeforeAfterDelta | null
) {
  const renderAndSave = (mascotImg: HTMLImageElement | null, logoImg: HTMLImageElement | null) => {
    const W = 1080
    const H = 1350
    const canvas = document.createElement('canvas')
    canvas.width = W
    canvas.height = H
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const gradeMeta = GRADE_LABEL[verdict.grade]
    const pillars = buildDisplayPillars(verdict, modules)
    const hasServerPillars = Boolean(verdict.pillar_scores && verdict.pillar_scores.length > 0)
    const totalScore =
      hasServerPillars && typeof verdict.total_score === 'number'
        ? verdict.total_score
        : Math.round((pillars.reduce((s, p) => s + p.score, 0) / (pillars.length * 25)) * 100)

    // 1. Matte black background + blurred mascot hero backdrop
    ctx.fillStyle = '#080808'
    ctx.fillRect(0, 0, W, H)

    if (mascotImg) {
      const mScale = Math.min(760 / mascotImg.width, 820 / mascotImg.height)
      const mw = mascotImg.width * mScale
      const mh = mascotImg.height * mScale
      ctx.save()
      ctx.filter = 'blur(16px)'
      ctx.globalAlpha = 0.28
      ctx.drawImage(mascotImg, (W - mw) / 2, H - mh - 60, mw, mh)
      ctx.restore()
    }

    // Subtle dark vignette over backdrop so foreground card stays crisp
    const vig = ctx.createLinearGradient(0, 0, 0, H)
    vig.addColorStop(0, 'rgba(8, 8, 8, 0.72)')
    vig.addColorStop(0.5, 'rgba(8, 8, 8, 0.35)')
    vig.addColorStop(1, 'rgba(8, 8, 8, 0.88)')
    ctx.fillStyle = vig
    ctx.fillRect(0, 0, W, H)

    // 2. Central issued certificate card
    const cx = 64
    const cy = 72
    const cw = W - 128
    const ch = H - 144

    ctx.fillStyle = 'rgba(14, 14, 16, 0.84)'
    ctx.fillRect(cx, cy, cw, ch)
    ctx.strokeStyle = '#27272A'
    ctx.lineWidth = 2
    ctx.strokeRect(cx, cy, cw, ch)

    // Top accent bar in grade color
    ctx.fillStyle = gradeMeta.hex
    ctx.fillRect(cx, cy, cw, 6)

    const padX = cx + 56
    const innerW = cw - 112

    // Header: logo + certificate title + date
    if (logoImg) {
      const box = 52
      const lScale = Math.min(box / logoImg.width, box / logoImg.height)
      const dw = logoImg.width * lScale
      const dh = logoImg.height * lScale
      ctx.drawImage(logoImg, padX + (box - dw) / 2, cy + 44 + (box - dh) / 2, dw, dh)
    }
    ctx.fillStyle = '#E4E4E7'
    ctx.font = 'bold 20px "Space Grotesk", sans-serif'
    ctx.fillText('ANTI-HERO // 출시 검문 발급증', logoImg ? padX + 68 : padX, cy + 78)

    const now = new Date()
    const dateStr = `${now.getFullYear()}.${String(now.getMonth() + 1).padStart(2, '0')}.${String(now.getDate()).padStart(2, '0')}`
    ctx.fillStyle = '#71717A'
    ctx.font = '16px "JetBrains Mono", monospace'
    ctx.textAlign = 'right'
    ctx.fillText(dateStr, cx + cw - 56, cy + 78)
    ctx.textAlign = 'left'

    // Target URL & site profile chip
    const modeLabel = scanMode === 'repo' ? '코드 검사' : scanMode === 'deep' ? '정밀 검사' : '빠른 검사'
    const profileLabel = verdict.site_profile ? `${verdict.site_profile} · ${modeLabel}` : modeLabel
    ctx.fillStyle = '#A1A1AA'
    ctx.font = '18px "JetBrains Mono", monospace'
    const shortUrl = targetUrl.length > 44 ? targetUrl.slice(0, 41) + '...' : targetUrl
    ctx.fillText(shortUrl, padX, cy + 144)

    ctx.fillStyle = '#9CA3AF'
    ctx.font = '15px "Noto Sans KR", sans-serif'
    ctx.fillText(`체급 기준: ${profileLabel}`, padX, cy + 174)

    // Divider
    ctx.strokeStyle = '#27272A'
    ctx.beginPath()
    ctx.moveTo(padX, cy + 204)
    ctx.lineTo(cx + cw - 56, cy + 204)
    ctx.stroke()

    // 3. Hero Stamp + Giant Score + Tier + Grim Reaper Headline
    ctx.fillStyle = gradeMeta.hex
    ctx.font = 'bold 22px "JetBrains Mono", monospace'
    ctx.fillText(gradeMeta.text, padX, cy + 258)

    ctx.fillStyle = '#F4F4F5'
    ctx.font = 'bold 124px "Space Grotesk", sans-serif'
    const scoreTxt = `${totalScore}`
    ctx.fillText(scoreTxt, padX, cy + 392)
    const sW = ctx.measureText(scoreTxt).width

    ctx.fillStyle = '#71717A'
    ctx.font = 'bold 34px "Space Grotesk", sans-serif'
    ctx.fillText('/ 100', padX + sW + 16, cy + 392)

    if (beforeAfter && beforeAfter.score_delta > 0) {
      const fixedPart =
        (beforeAfter.fixed_critical_count ?? 0) > 0
          ? ` · 치명 ${beforeAfter.fixed_critical_count}건 박멸`
          : ''
      const pillText = `BEFORE ${beforeAfter.prev_score}점 → AFTER ${totalScore}점 (+${beforeAfter.score_delta}점${fixedPart})`
      ctx.font = 'bold 18px "Noto Sans KR", sans-serif'
      const pW = Math.min(innerW, ctx.measureText(pillText).width + 32)
      ctx.fillStyle = 'rgba(20, 83, 45, 0.85)'
      ctx.fillRect(padX, cy + 402, pW, 32)
      ctx.strokeStyle = '#4ADE80'
      ctx.lineWidth = 1.5
      ctx.strokeRect(padX, cy + 402, pW, 32)
      ctx.fillStyle = '#86EFAC'
      ctx.fillText(pillText, padX + 16, cy + 424)
    }

    const tier = verdict.benchmark_tier || (verdict.grade === 'SPARED' ? '상용 출시 가능 · A+' : '지인 단톡방 베타급 · B')
    ctx.fillStyle = gradeMeta.hex
    ctx.font = 'bold 36px "Noto Sans KR", sans-serif'
    ctx.fillText(tier, padX, cy + 468)

    ctx.fillStyle = '#E4E4E7'
    ctx.font = 'bold 24px "Noto Sans KR", sans-serif'
    _drawWrappedText(ctx, verdict.headline, padX, cy + 516, innerW, 34, 4)

    // Divider before pillar gauges
    const barStartY = cy + 656
    ctx.strokeStyle = '#27272A'
    ctx.beginPath()
    ctx.moveTo(padX, barStartY - 28)
    ctx.lineTo(cx + cw - 56, barStartY - 28)
    ctx.stroke()

    ctx.fillStyle = '#9CA3AF'
    ctx.font = '15px "Noto Sans KR", sans-serif'
    ctx.fillText('영역별 검문 점수', padX, barStartY)

    // 4. Weighted pillar gauge bars
    const rowStep = Math.min(72, Math.floor(380 / Math.max(1, pillars.length)))
    pillars.forEach((p, idx) => {
      const ry = barStartY + 42 + idx * rowStep
      ctx.fillStyle = '#E4E4E7'
      ctx.font = 'bold 18px "Noto Sans KR", sans-serif'
      ctx.fillText(p.label, padX, ry)

      ctx.fillStyle = p.hex
      ctx.font = 'bold 18px "JetBrains Mono", monospace'
      ctx.textAlign = 'right'
      ctx.fillText(`${p.score} / ${p.max_score}`, cx + cw - 56, ry)
      ctx.textAlign = 'left'

      const trackY = ry + 12
      const trackW = innerW
      ctx.fillStyle = '#18181B'
      ctx.fillRect(padX, trackY, trackW, 10)
      const ratio = p.max_score > 0 ? Math.max(0, Math.min(1, p.score / p.max_score)) : 0
      ctx.fillStyle = p.hex
      ctx.fillRect(padX, trackY, Math.round(trackW * ratio), 10)
    })

    // 5. Footer tagline
    const footY = cy + ch - 48
    ctx.strokeStyle = '#27272A'
    ctx.beginPath()
    ctx.moveTo(padX, footY - 38)
    ctx.lineTo(cx + cw - 56, footY - 38)
    ctx.stroke()

    ctx.fillStyle = '#9CA3AF'
    ctx.font = '18px "Noto Sans KR", sans-serif'
    ctx.fillText('배포 전에 먼저 부숴줄게.', padX, footY)

    ctx.fillStyle = '#F5C542'
    ctx.font = 'bold 18px "Space Grotesk", sans-serif'
    ctx.textAlign = 'right'
    ctx.fillText('ANTI-HERO', cx + cw - 56, footY)
    ctx.textAlign = 'left'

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
  targetPlatform = 'hybrid',
  beforeAfter = null,
}: VerdictCardProps) {
  const gradeMeta = GRADE_LABEL[verdict.grade]
  const pillars = buildDisplayPillars(verdict, modules)
  const gridColsClass =
    pillars.length === 1
      ? 'grid-cols-1'
      : pillars.length === 2
      ? 'grid-cols-2'
      : pillars.length >= 5
      ? 'grid-cols-2 sm:grid-cols-3'
      : pillars.length >= 4
      ? 'grid-cols-2'
      : 'grid-cols-3'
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
      <div className="grid grid-cols-1 md:grid-cols-[1.65fr_1fr] gap-8 lg:gap-10 items-center">
        <div className="flex flex-col sm:flex-row items-center gap-5 sm:gap-6">
          <div className="w-48 h-40 sm:w-56 sm:h-44 lg:w-64 lg:h-48 shrink-0 flex items-center justify-center overflow-hidden">
            <img
              src={getVerdictMascot(verdict.grade, totalScore)}
              alt="anti-hero 404 부적 저승사자"
              className="w-full h-full object-contain select-none"
            />
          </div>
          <div className="flex flex-col gap-2 min-w-0 text-center sm:text-left">
            <h1 className="font-headline text-2xl sm:text-[26px] lg:text-[28px] leading-snug sm:leading-[36px] lg:leading-[38px] font-bold text-on-surface keep-all whitespace-pre-line tracking-tight">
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
              {targetPlatform !== 'hybrid' && scanMode !== 'repo' && (
                <span className="font-mono text-[11px] text-on-surface-muted bg-surface border border-hairline px-2 py-0.5 rounded-xs">
                  {targetPlatform === 'desktop' ? 'PC 전용' : '모바일 전용'}
                </span>
              )}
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
            {beforeAfter && (beforeAfter.score_delta !== 0 || beforeAfter.grade_improved) && (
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

          <div className={`grid ${gridColsClass} gap-x-4 gap-y-3 pt-3 border-t border-hairline`}>
            {pillars.map((p) => (
              <div key={p.label} className="flex flex-col gap-0.5 min-w-0">
                <span className="inline-flex items-center gap-1.5 font-body text-xs text-on-surface-muted whitespace-nowrap">
                  <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${p.dotClass}`} aria-hidden="true" />
                  {p.label}
                </span>
                <span className={`font-mono text-sm font-bold tabular-nums whitespace-nowrap ${p.textClass}`}>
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
