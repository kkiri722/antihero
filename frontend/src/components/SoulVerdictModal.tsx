import { ACT1_FINAL_ROOM } from '../game/enemyRegistry'
import { ALL_AXES, AXIS_META, type RepoSoulProfile, type RunVerdict, type SoulAxis } from '../game/types'
import {
  buildEvolutionSummary,
  evaluateRecordProgress,
  formatDuration,
  formatRoomReached,
  type SavedRepoRecord,
} from '../game/verdictSummary'

interface SoulVerdictModalProps {
  profile: RepoSoulProfile
  verdict: RunVerdict
  initialMainAxis: SoulAxis
  previousRecord: SavedRepoRecord | null
  onRetry: () => void
  onEnterAct2?: () => void
  onBackToTitle: () => void
}

function downloadVerdictCardPng(
  profile: RepoSoulProfile,
  verdict: RunVerdict,
  initialMainAxis: SoulAxis,
  previousRecord: SavedRepoRecord | null
): void {
  const W = 1080
  const H = 1350
  const c = document.createElement('canvas')
  c.width = W
  c.height = H
  const ctx = c.getContext('2d')
  if (!ctx) return

  const record = evaluateRecordProgress(profile.mode, verdict, previousRecord)
  const evolution = buildEvolutionSummary(profile.mode, verdict, initialMainAxis)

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
  ctx.font = 'bold 23px "JetBrains Mono", monospace'
  ctx.fillText(
    `${verdict.karmaHardMode ? '[업보 각성] ' : ''}${
      verdict.cleared
        ? `${formatRoomReached(verdict)} 완료`
        : `${formatRoomReached(verdict)} 사망`
    }`,
    112,
    144
  )

  if (record.isNewRecord && record.recordBadge) {
    ctx.fillStyle = '#F5C542'
    ctx.font = 'bold 21px "JetBrains Mono", monospace'
    ctx.fillText(`★ ${record.recordBadge}`, 560, 144)
  }

  ctx.fillStyle = '#F4F4F5'
  ctx.font = 'bold 40px "Noto Sans KR", sans-serif'
  ctx.fillText(
    record.runNumber ? `${profile.owner} / ${profile.repo} · ${record.runNumber}회차` : `${profile.owner} / ${profile.repo}`,
    112,
    206
  )

  ctx.fillStyle = '#F5C542'
  ctx.font = 'bold 46px "Noto Sans KR", sans-serif'
  ctx.fillText(`【 ${verdict.title} 】`, 112, 276)

  // 2x2 summary block
  const drawSummaryCell = (x: number, y: number, w: number, h: number, label: string, value: string, sub: string, valueColor = '#F4F4F5') => {
    ctx.fillStyle = '#080808'
    ctx.fillRect(x, y, w, h)
    ctx.strokeStyle = '#1F1F23'
    ctx.lineWidth = 1.5
    ctx.strokeRect(x, y, w, h)
    ctx.fillStyle = '#787882'
    ctx.font = 'bold 17px "JetBrains Mono", monospace'
    ctx.fillText(label, x + 20, y + 30)
    ctx.fillStyle = valueColor
    ctx.font = 'bold 24px "Noto Sans KR", sans-serif'
    ctx.fillText(value, x + 20, y + 66)
    ctx.fillStyle = '#9CA3AF'
    ctx.font = '17px "JetBrains Mono", monospace'
    ctx.fillText(sub, x + 20, y + 96)
  }

  const colW = (W - 224 - 20) / 2
  const cellH = 114
  drawSummaryCell(
    112,
    318,
    colW,
    cellH,
    '도달 구역',
    formatRoomReached(verdict),
    record.prevBestLabel ?? (profile.mode === 'soul' ? '첫 출정 기록' : '기록 미저장 모드'),
    accent
  )
  drawSummaryCell(
    112 + colW + 20,
    318,
    colW,
    cellH,
    '처치 · 생존',
    `${verdict.kills}기 처치`,
    `생존 ${formatDuration(verdict.durationSec)}`
  )
  drawSummaryCell(
    112,
    318 + cellH + 16,
    colW,
    cellH,
    '최종 빌드',
    evolution.headline,
    evolution.detail,
    evolution.mainSwapped ? '#F5C542' : AXIS_META[evolution.finalAxis].hex
  )
  drawSummaryCell(
    112 + colW + 20,
    318 + cellH + 16,
    colW,
    cellH,
    '성향 판정',
    verdict.isPurebloodConsistent ? '초심 유지' : `성향 변화 ${verdict.driftRate}%`,
    record.isNewRecord ? '최고 기록 경신' : (record.prevBestLabel ?? `최종 주축 ${AXIS_META[verdict.topAxis].short}`),
    record.isNewRecord ? '#F5C542' : '#F4F4F5'
  )

  const drawAxisBlock = (label: string, axes: typeof verdict.initialAxes, y: number, baseline?: typeof verdict.initialAxes) => {
    ctx.fillStyle = '#9CA3AF'
    ctx.font = 'bold 21px "Noto Sans KR", sans-serif'
    ctx.fillText(label, 112, y)

    let bx = 112
    const bw = W - 224
    ALL_AXES.forEach((axis) => {
      const sw = (axes[axis] / 100) * bw
      ctx.fillStyle = AXIS_META[axis].hex
      ctx.fillRect(bx, y + 18, sw, 26)
      bx += sw
    })

    let lx = 112
    ctx.font = 'bold 20px "JetBrains Mono", monospace'
    ALL_AXES.forEach((axis) => {
      const diff = baseline ? axes[axis] - baseline[axis] : 0
      const diffStr = baseline && diff !== 0 ? ` (${diff > 0 ? `+${diff}` : diff})` : ''
      ctx.fillStyle = AXIS_META[axis].hex
      ctx.fillText(`${AXIS_META[axis].short} ${axes[axis]}%${diffStr}`, lx, y + 76)
      lx += 215
    })
  }

  drawAxisBlock('처음 레포 태생 비율', verdict.initialAxes, 616)
  drawAxisBlock('내 플레이 본능 비율', verdict.finalAxes, 756, verdict.initialAxes)

  ctx.fillStyle = '#F4F4F5'
  ctx.font = '27px "Noto Sans KR", sans-serif'
  const words = verdict.comment.split(' ')
  let line = ''
  let cy = 948
  for (const w of words) {
    const test = line ? `${line} ${w}` : w
    if (ctx.measureText(test).width > W - 224 && line) {
      ctx.fillText(line, 112, cy)
      cy += 42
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
  initialMainAxis,
  previousRecord,
  onRetry,
  onEnterAct2,
  onBackToTitle,
}: SoulVerdictModalProps) {
  const record = evaluateRecordProgress(profile.mode, verdict, previousRecord)
  const evolution = buildEvolutionSummary(profile.mode, verdict, initialMainAxis)
  const roomText = formatRoomReached(verdict)
  const durationText = formatDuration(verdict.durationSec)

  return (
    <main className="min-h-screen w-full bg-surface text-on-surface flex items-center justify-center px-5 py-10">
      <section className="relative overflow-hidden w-full max-w-[800px] bg-card border border-hairline rounded-xs p-6 sm:p-8 flex flex-col gap-5">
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
            <div className="flex flex-col gap-1.5">
              <div className="flex items-center gap-2 flex-wrap">
                <span
                  className={`font-mono text-[11px] font-bold px-2 py-0.5 border w-fit ${
                    verdict.cleared ? 'text-success border-success' : 'text-danger border-danger'
                  }`}
                >
                  {verdict.cleared ? `${roomText} 완료` : `${roomText} 사망`}
                </span>
                {record.isNewRecord && record.recordBadge && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 border border-primary text-primary bg-primary/10 w-fit">
                    {record.recordBadge}
                  </span>
                )}
                {verdict.karmaHardMode && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 border border-primary/80 text-primary bg-danger/15 w-fit">
                    🔥 업보 각성
                  </span>
                )}
                {verdict.hiddenEnding && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 border border-[#fde047] text-[#fde047] bg-[#fde047]/15 w-fit shadow-[0_0_12px_rgba(253,224,71,0.3)]">
                    👑 HIDDEN CLEAR · 신(新) 염라 (PURE ROOT)
                  </span>
                )}
                {verdict.cleared && (verdict.act ?? 1) === 1 && verdict.totalRooms >= ACT1_FINAL_ROOM && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 border border-[#38bdf8] text-[#7dd3fc] bg-[#38bdf8]/12 w-fit">
                    ⚡ 제2막 [7층 휴지통 지옥] 해금됨 · Reflog 보존
                  </span>
                )}
                {verdict.act === 2 && (
                  <span className="font-mono text-[11px] font-bold px-2 py-0.5 border border-[#38bdf8] text-[#7dd3fc] bg-[#38bdf8]/12 w-fit">
                    제2막 · 삭제된 심연 기록
                  </span>
                )}
              </div>
              <h1 className="font-headline text-2xl sm:text-[26px] font-bold text-primary keep-all">
                【 {verdict.title} 】
              </h1>
              <span className="font-mono text-xs text-on-surface-muted tabular-nums">
                {profile.owner}/{profile.repo}
                {record.runNumber ? ` · ${record.runNumber}회차 도전` : ''}
                {profile.mode === 'tourist' ? ' · 관광 모드 (기록 미저장)' : ''}
              </span>
            </div>
          </div>
        </div>

        {/* Top run reward summary */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-1">
            <span className="font-mono text-[10px] text-on-surface-dim uppercase tracking-wider">
              도달 구역
            </span>
            <span
              className={`font-headline text-sm font-bold keep-all ${
                verdict.cleared ? 'text-success' : 'text-on-surface'
              }`}
            >
              {roomText}
            </span>
            <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
              {record.prevBestLabel ?? (verdict.cleared ? '전방 돌파 완료' : profile.mode === 'soul' ? '첫 출정 기록' : '기록 미저장')}
            </span>
          </div>

          <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-1">
            <span className="font-mono text-[10px] text-on-surface-dim uppercase tracking-wider">
              처치 · 생존
            </span>
            <span className="font-headline text-sm font-bold text-on-surface tabular-nums">
              {verdict.kills}기 처치
            </span>
            <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
              생존 {durationText}
            </span>
          </div>

          <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-1">
            <span className="font-mono text-[10px] text-on-surface-dim uppercase tracking-wider">
              최종 빌드
            </span>
            <span
              className="font-headline text-sm font-bold tabular-nums"
              style={{
                color: evolution.mainSwapped ? '#F5C542' : AXIS_META[evolution.finalAxis].hex,
              }}
            >
              {evolution.headline}
            </span>
            <span className="font-mono text-[11px] text-on-surface-muted keep-all">
              {evolution.detail}
            </span>
          </div>

          <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-1">
            <span className="font-mono text-[10px] text-on-surface-dim uppercase tracking-wider">
              획득 칭호
            </span>
            <span className="font-headline text-sm font-bold text-primary keep-all leading-snug">
              {verdict.title}
            </span>
            <span className="font-mono text-[11px] text-on-surface-muted tabular-nums">
              {verdict.isPurebloodConsistent ? '초심 유지' : `성향 변화 ${verdict.driftRate}%`}
            </span>
          </div>
        </div>

        <div className="relative z-10 flex flex-col gap-4">
          {([
            ['처음 레포 태생', verdict.initialAxes, false],
            ['내 플레이 본능', verdict.finalAxes, true],
          ] as const).map(([label, axes, showDelta]) => (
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
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 font-mono text-xs tabular-nums">
                {ALL_AXES.map((axis) => {
                  const diff = showDelta ? axes[axis] - verdict.initialAxes[axis] : 0
                  return (
                    <span key={axis} style={{ color: AXIS_META[axis].hex }}>
                      {AXIS_META[axis].short} {axes[axis]}%
                      {showDelta && diff !== 0 && (
                        <span className="text-on-surface-muted ml-1">
                          ({diff > 0 ? `+${diff}` : diff})
                        </span>
                      )}
                    </span>
                  )
                })}
              </div>
            </div>
          ))}
        </div>

        {verdict.act2Summary && (
          <div className="relative z-10 grid grid-cols-2 sm:grid-cols-4 gap-2.5">
            <div className="bg-surface border border-[#38bdf8]/40 rounded-xs p-3 flex flex-col gap-0.5">
              <span className="font-mono text-[10px] text-on-surface-dim">레거시 잔향</span>
              <span className="font-headline text-sm font-bold text-[#7dd3fc]">{verdict.act2Summary.echoName}</span>
            </div>
            <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-0.5">
              <span className="font-mono text-[10px] text-on-surface-dim">변이 코어</span>
              <span className="font-headline text-sm font-bold text-primary">
                {verdict.act2Summary.coreName ? `${verdict.act2Summary.coreName} Lv.${verdict.act2Summary.coreLevel}` : '미선택'}
              </span>
            </div>
            <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-0.5">
              <span className="font-mono text-[10px] text-on-surface-dim">F 패링 성공</span>
              <span className="font-headline text-sm font-bold text-[#fde047] tabular-nums">{verdict.act2Summary.parryCount}회</span>
            </div>
            <div className="bg-surface border border-hairline rounded-xs p-3 flex flex-col gap-0.5">
              <span className="font-mono text-[10px] text-on-surface-dim">금지된 패치</span>
              <span className="font-body text-xs font-bold text-on-surface keep-all">
                {verdict.act2Summary.patchNames.length > 0 ? verdict.act2Summary.patchNames.join(', ') : '없음'}
              </span>
            </div>
          </div>
        )}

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
            onClick={() => downloadVerdictCardPng(profile, verdict, initialMainAxis, previousRecord)}
            className="min-h-[42px] px-4 py-2 rounded-xs border border-primary text-primary font-headline text-xs sm:text-sm font-bold hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
          >
            4:5 성향 카드 PNG 저장
          </button>

          <div className="flex items-center gap-2.5 flex-wrap">
            {verdict.cleared && (verdict.act ?? 1) === 1 && verdict.totalRooms >= ACT1_FINAL_ROOM && onEnterAct2 && (
              <button
                type="button"
                onClick={onEnterAct2}
                className="min-h-[46px] px-5 py-2.5 rounded-xs bg-[#38bdf8] text-[#05080f] font-headline text-sm font-bold hover:bg-[#7dd3fc] transition-colors cursor-pointer keep-all"
              >
                ⚡ 제2막 7층 강하 →
              </button>
            )}
            <button
              type="button"
              onClick={onBackToTitle}
              className="min-h-[42px] px-4 py-2 rounded-xs border border-hairline bg-surface font-body text-xs sm:text-sm text-on-surface-muted hover:text-on-surface cursor-pointer keep-all"
            >
              새 레포 소환
            </button>
            <button
              type="button"
              onClick={onRetry}
              className="min-h-[46px] px-6 py-2.5 rounded-xs bg-primary text-on-primary font-headline text-sm sm:text-[15px] font-bold hover:bg-on-surface transition-colors cursor-pointer keep-all shadow-[0_0_24px_rgba(245,197,66,0.22)]"
            >
              {profile.mode === 'solo' ? '다시 도전 →' : '같은 레포로 다시 도전 →'}
            </button>
          </div>
        </footer>
      </section>
    </main>
  )
}
