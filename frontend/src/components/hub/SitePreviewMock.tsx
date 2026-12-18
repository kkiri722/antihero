import { STACK_OPTIONS } from '../../data/talismanRules'
import type { TalismanConfig, TalismanGuardId, TalismanMood } from '../../types/hub'

export const MOOD_SWATCHES: Record<TalismanMood, [string, string, string]> = {
  toss_clean: ['#FFFFFF', '#F4F5F7', '#2563EB'],
  linear_dark: ['#0B0D10', '#14171D', '#38BDF8'],
  editorial: ['#FAF9F6', '#ECEAE4', '#111111'],
  terminal: ['#080808', '#14171D', '#F5C542'],
  warm_natural: ['#FAF8F5', '#EDE8DF', '#8C5E3C'],
  brutalist_mono: ['#080808', '#161618', '#F5C542'],
}

const GUARD_SHORT_LABELS: Record<TalismanGuardId, string> = {
  no_double_click: '광클 잠금',
  no_billing_leak: '키 서버 격리',
  rls_shield: 'RLS 권한',
  mobile_390: '390px 대응',
  anti_slop: '이모지·보라 금지',
  error_resilience: '에러 화면',
  seo_og_ready: 'OG 썸네일',
  perf_lightweight: 'WebP 경량',
  safe_refactor: '기존 코드 보호',
}

function isHexDark(hex: string): boolean {
  const clean = hex.replace('#', '')
  if (clean.length !== 6) return true
  const r = parseInt(clean.slice(0, 2), 16)
  const g = parseInt(clean.slice(2, 4), 16)
  const b = parseInt(clean.slice(4, 6), 16)
  return 0.299 * r + 0.587 * g + 0.114 * b < 128
}

function getMoodRadius(mood: TalismanMood): string {
  if (mood === 'brutalist_mono' || mood === 'terminal') return '0px'
  if (mood === 'linear_dark' || mood === 'editorial') return '3px'
  return '8px'
}

interface SitePreviewMockProps {
  config: TalismanConfig
}

export function SitePreviewMock({ config }: SitePreviewMockProps) {
  const [bg, surface, accent] = MOOD_SWATCHES[config.mood]
  const bgDark = isHexDark(bg)
  const accentDark = isHexDark(accent)

  const textColor = bgDark ? '#F4F4F5' : '#111111'
  const mutedColor = bgDark ? 'rgba(244, 244, 245, 0.55)' : 'rgba(17, 17, 17, 0.55)'
  const barColor = bgDark ? 'rgba(244, 244, 245, 0.16)' : 'rgba(17, 17, 17, 0.13)'
  const borderColor = bgDark ? 'rgba(255, 255, 255, 0.12)' : 'rgba(17, 17, 17, 0.12)'
  const accentText = accentDark ? '#FFFFFF' : '#0B0D10'

  const radius = getMoodRadius(config.mood)
  const isTerminal = config.mood === 'terminal'
  const isEditorial = config.mood === 'editorial'
  const stackLabel = STACK_OPTIONS.find((s) => s.id === config.stack)?.label ?? config.stack
  const fakeUrl = config.purpose === 'admin' ? 'my-app.com/admin' : 'my-app.com'

  return (
    <aside aria-label="사이트 대략적인 미리보기" className="w-full flex flex-col gap-2.5">
      <div className="flex items-center justify-between gap-2">
        <span className="font-body text-xs font-medium text-on-surface-muted keep-all">
          미리보기 (대략적인 모습)
        </span>
        <span className="font-mono text-[10px] text-on-surface-dim">WIREFRAME</span>
      </div>

      {/* Browser Frame */}
      <div className="border border-hairline rounded-xs overflow-hidden bg-card">
        {/* Browser Chrome Bar */}
        <div className="px-3 py-2 bg-surface border-b border-hairline flex items-center gap-2">
          <div className="flex items-center gap-1 shrink-0" aria-hidden="true">
            <span className="w-2 h-2 rounded-full bg-hairline" />
            <span className="w-2 h-2 rounded-full bg-hairline" />
            <span className="w-2 h-2 rounded-full bg-hairline" />
          </div>
          <div className="flex-1 bg-card border border-hairline rounded-xs px-2 py-0.5 font-mono text-[10px] text-on-surface-dim truncate text-center">
            {fakeUrl}
          </div>
        </div>

        {/* Fixed-height Wireframe Canvas */}
        <div
          className={`h-[340px] p-3.5 flex flex-col justify-between transition-colors duration-300 overflow-hidden ${
            isTerminal ? 'font-mono' : 'font-body'
          }`}
          style={{ backgroundColor: bg, color: textColor }}
        >
          {config.purpose === 'landing' && (
            <div className="flex flex-col gap-3.5 h-full">
              {/* Nav bar */}
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor }}
              >
                <div className="h-2.5 w-12" style={{ backgroundColor: accent, borderRadius: radius }} />
                <div className="flex items-center gap-2">
                  <div className="h-2 w-8" style={{ backgroundColor: barColor, borderRadius: radius }} />
                  <div className="h-2 w-8" style={{ backgroundColor: barColor, borderRadius: radius }} />
                </div>
              </div>
              {/* Hero */}
              <div className="flex flex-col gap-2 pt-2">
                <div
                  className={`h-4 w-4/5 ${isEditorial ? 'font-serif' : ''}`}
                  style={{ backgroundColor: textColor, borderRadius: radius }}
                />
                <div
                  className="h-4 w-3/5"
                  style={{ backgroundColor: textColor, opacity: 0.85, borderRadius: radius }}
                />
                <div className="h-2 w-full mt-1" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                <div className="h-2 w-2/3" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                <div className="pt-2">
                  <span
                    className="inline-flex items-center justify-center px-3 py-1.5 text-[10px] font-bold"
                    style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                  >
                    시작하기
                  </span>
                </div>
              </div>
              {/* 2-block feature row */}
              <div className="grid grid-cols-2 gap-2.5 mt-auto pt-2">
                {[0, 1].map((idx) => (
                  <div
                    key={idx}
                    className="p-2.5 border flex flex-col gap-1.5"
                    style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                  >
                    <div className="h-2.5 w-10" style={{ backgroundColor: accent, borderRadius: radius }} />
                    <div className="h-2 w-full" style={{ backgroundColor: barColor, borderRadius: radius }} />
                    <div className="h-2 w-4/5" style={{ backgroundColor: barColor, borderRadius: radius }} />
                  </div>
                ))}
              </div>
            </div>
          )}

          {config.purpose === 'saas' && (
            <div className="grid grid-cols-[54px_1fr] gap-2.5 h-full">
              {/* Left Sidebar */}
              <div
                className="p-2 border flex flex-col gap-2"
                style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
              >
                <div className="h-3 w-full mb-1" style={{ backgroundColor: accent, borderRadius: radius }} />
                <div className="h-2 w-full" style={{ backgroundColor: barColor, borderRadius: radius }} />
                <div className="h-2 w-4/5" style={{ backgroundColor: barColor, borderRadius: radius }} />
                <div className="h-2 w-full" style={{ backgroundColor: barColor, borderRadius: radius }} />
                <div className="h-2 w-3/4" style={{ backgroundColor: barColor, borderRadius: radius }} />
              </div>
              {/* Main Dashboard */}
              <div className="flex flex-col gap-2.5 min-w-0">
                <div className="flex items-center justify-between">
                  <div className="h-3 w-20" style={{ backgroundColor: textColor, borderRadius: radius }} />
                  <span
                    className="px-2 py-0.5 text-[9px] font-bold"
                    style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                  >
                    새 작업
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <div
                    className="p-2.5 border flex flex-col gap-1.5"
                    style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                  >
                    <div className="h-2 w-10" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                    <div className="h-4 w-14" style={{ backgroundColor: accent, borderRadius: radius }} />
                  </div>
                  <div
                    className="p-2.5 border flex flex-col gap-1.5"
                    style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                  >
                    <div className="h-2 w-10" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                    <div className="h-4 w-12" style={{ backgroundColor: textColor, opacity: 0.8, borderRadius: radius }} />
                  </div>
                </div>
                <div
                  className="flex-1 p-2.5 border flex flex-col justify-between"
                  style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                >
                  {[0, 1, 2].map((row) => (
                    <div
                      key={row}
                      className="flex items-center justify-between py-1.5 border-b last:border-b-0"
                      style={{ borderColor }}
                    >
                      <div className="h-2 w-24" style={{ backgroundColor: barColor, borderRadius: radius }} />
                      <div className="h-2 w-8" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}

          {config.purpose === 'ai_tool' && (
            <div className="flex flex-col justify-between h-full gap-2.5">
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor }}
              >
                <div className="h-2.5 w-16" style={{ backgroundColor: textColor, borderRadius: radius }} />
                <div className="h-2 w-10" style={{ backgroundColor: accent, borderRadius: radius }} />
              </div>
              {/* Alternating chat bubbles */}
              <div className="flex-1 flex flex-col justify-center gap-2.5">
                <div
                  className="self-start w-3/4 p-2.5 border flex flex-col gap-1.5"
                  style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                >
                  <div className="h-2 w-4/5" style={{ backgroundColor: barColor, borderRadius: radius }} />
                  <div className="h-2 w-1/2" style={{ backgroundColor: barColor, borderRadius: radius }} />
                </div>
                <div
                  className="self-end w-3/5 p-2.5 border flex flex-col gap-1"
                  style={{
                    backgroundColor: surface,
                    borderColor: accent,
                    borderRadius: radius,
                  }}
                >
                  <div className="h-2 w-full" style={{ backgroundColor: accent, opacity: 0.75, borderRadius: radius }} />
                </div>
                <div
                  className="self-start w-4/5 p-2.5 border flex flex-col gap-1.5"
                  style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                >
                  <div className="h-2 w-full" style={{ backgroundColor: barColor, borderRadius: radius }} />
                  <div className="h-2 w-3/4" style={{ backgroundColor: barColor, borderRadius: radius }} />
                  <div className="h-2 w-2/5" style={{ backgroundColor: accent, opacity: 0.6, borderRadius: radius }} />
                </div>
              </div>
              {/* Bottom input bar */}
              <div
                className="p-1.5 border flex items-center justify-between gap-2"
                style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
              >
                <div className="h-2.5 flex-1 ml-1" style={{ backgroundColor: barColor, borderRadius: radius }} />
                <span
                  className="px-2.5 py-1 text-[9px] font-bold shrink-0"
                  style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                >
                  보내기
                </span>
              </div>
            </div>
          )}

          {config.purpose === 'commerce' && (
            <div className="flex flex-col justify-between h-full gap-2.5">
              <div
                className="h-32 border flex items-center justify-center"
                style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
              >
                <div className="w-12 h-12 border" style={{ borderColor: mutedColor, borderRadius: radius }} />
              </div>
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between">
                  <div className="h-3.5 w-28" style={{ backgroundColor: textColor, borderRadius: radius }} />
                  <div className="h-3.5 w-14" style={{ backgroundColor: accent, borderRadius: radius }} />
                </div>
                <div className="h-2 w-4/5" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                <div
                  className="flex items-center justify-between p-2 border mt-1"
                  style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                >
                  <div className="h-2 w-10" style={{ backgroundColor: barColor, borderRadius: radius }} />
                  <div className="flex items-center gap-1.5">
                    <div className="w-4 h-4 border" style={{ borderColor, borderRadius: radius }} />
                    <div className="h-2 w-3" style={{ backgroundColor: textColor, borderRadius: radius }} />
                    <div className="w-4 h-4 border" style={{ borderColor, borderRadius: radius }} />
                  </div>
                </div>
              </div>
              <div
                className="w-full py-2 text-center text-[10px] font-bold"
                style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
              >
                결제
              </div>
            </div>
          )}

          {config.purpose === 'community' && (
            <div className="flex flex-col gap-2.5 h-full">
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor }}
              >
                <div className="h-3 w-16" style={{ backgroundColor: textColor, borderRadius: radius }} />
                <span
                  className="px-2 py-0.5 text-[9px] font-bold"
                  style={{ backgroundColor: accent, color: accentText, borderRadius: radius }}
                >
                  글쓰기
                </span>
              </div>
              <div className="flex-1 flex flex-col justify-between gap-2">
                {[0, 1, 2].map((post) => (
                  <div
                    key={post}
                    className="p-2.5 border flex flex-col gap-1.5"
                    style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                  >
                    <div className="flex items-center gap-2">
                      <div
                        className="w-4 h-4 rounded-full shrink-0"
                        style={{ backgroundColor: post === 0 ? accent : barColor }}
                      />
                      <div className="h-2 w-16" style={{ backgroundColor: textColor, opacity: 0.75, borderRadius: radius }} />
                    </div>
                    <div className="h-2 w-full" style={{ backgroundColor: barColor, borderRadius: radius }} />
                    <div className="flex items-center gap-3 pt-0.5">
                      <div className="h-1.5 w-6" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                      <div className="h-1.5 w-6" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {config.purpose === 'admin' && (
            <div className="flex flex-col gap-2.5 h-full">
              <div
                className="flex items-center justify-between pb-2 border-b"
                style={{ borderColor }}
              >
                <div className="h-3 w-20" style={{ backgroundColor: textColor, borderRadius: radius }} />
                <div className="flex items-center gap-1.5">
                  <div className="h-4 w-16 border" style={{ backgroundColor: surface, borderColor, borderRadius: radius }} />
                  <div className="h-4 w-8" style={{ backgroundColor: accent, borderRadius: radius }} />
                </div>
              </div>
              <div
                className="flex-1 border flex flex-col"
                style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
              >
                <div
                  className="grid grid-cols-4 gap-2 px-2.5 py-2 border-b"
                  style={{ borderColor }}
                >
                  <div className="h-2 w-8" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                  <div className="h-2 w-10" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                  <div className="h-2 w-8 justify-self-end" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                  <div className="h-2 w-6 justify-self-end" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                </div>
                {[0, 1, 2, 3].map((row) => (
                  <div
                    key={row}
                    className="grid grid-cols-4 items-center gap-2 px-2.5 py-3 border-b last:border-b-0"
                    style={{ borderColor }}
                  >
                    <div className="h-2 w-10" style={{ backgroundColor: barColor, borderRadius: radius }} />
                    <div className="h-2 w-12" style={{ backgroundColor: barColor, borderRadius: radius }} />
                    <div className="h-2 w-8 justify-self-end" style={{ backgroundColor: textColor, opacity: 0.7, borderRadius: radius }} />
                    <span
                      className="justify-self-end px-1.5 py-0.5 text-[8px] font-bold"
                      style={{
                        backgroundColor: row === 1 ? '#E63946' : barColor,
                        color: row === 1 ? '#FFFFFF' : mutedColor,
                        borderRadius: radius,
                      }}
                    >
                      삭제
                    </span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {config.purpose === 'portfolio' && (
            <div className="flex flex-col items-center gap-3 h-full">
              <div className="flex flex-col items-center gap-1.5 pt-2">
                <div
                  className="w-10 h-10 rounded-full"
                  style={{ backgroundColor: accent }}
                />
                <div className="h-3 w-20" style={{ backgroundColor: textColor, borderRadius: radius }} />
                <div className="h-2 w-32" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
              </div>
              <div className="grid grid-cols-2 gap-2.5 w-full flex-1 pt-1">
                {[0, 1, 2, 3].map((card) => (
                  <div
                    key={card}
                    className="p-2 border flex flex-col justify-end gap-1"
                    style={{ backgroundColor: surface, borderColor, borderRadius: radius }}
                  >
                    <div className="h-2 w-3/4" style={{ backgroundColor: textColor, opacity: 0.75, borderRadius: radius }} />
                    <div className="h-1.5 w-1/2" style={{ backgroundColor: mutedColor, borderRadius: radius }} />
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Stack + Guard Summary Footer */}
      <div className="flex flex-col gap-1.5 pt-0.5">
        <span className="font-mono text-[11px] text-on-surface-muted truncate">
          스택: {stackLabel}
        </span>
        {config.talismans.length > 0 && (
          <div className="flex flex-wrap gap-1">
            {config.talismans.map((id) => (
              <span
                key={id}
                className="font-mono text-[10px] px-1.5 py-0.5 rounded-xs border border-hairline bg-card text-on-surface-dim keep-all"
              >
                {GUARD_SHORT_LABELS[id]}
              </span>
            ))}
          </div>
        )}
      </div>
    </aside>
  )
}
