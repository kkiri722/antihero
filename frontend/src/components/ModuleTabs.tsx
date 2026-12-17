import { useState } from 'react'
import { findArmoryForDefect } from '../data/armory'
import { WasteCalculator } from './WasteCalculator'
import type { CheckFinding, ModulesResult, ScanResponse } from '../types/scan'

interface ModuleTabsProps {
  modules: ModulesResult
  slopScore: number
  result: ScanResponse
  onOpenArmory?: (defectCode: string) => void
}

const VIBE_WHY: Record<string, string> = {
  'CR-01': '유저가 버튼을 빠르게 두 번만 눌러도 결제·주문 같은 쓰기 요청이 중복 전송돼.',
  'CR-02': '긴 글이나 특수문자를 넣는 순간 화면이 뻗거나 에러가 발생해.',
  'CR-03': '이미지나 링크 공유 썸네일이 깨져 있어서 첫인상부터 망가져.',
  'CR-04': '에러가 날 때 서버 내부 경로·DB 오류 문구가 그대로 노출돼.',
  'CR-05': '정상 값을 넣었는데도 버튼이 반응 없거나 NaN으로 계산이 깨져.',
  'LK-01': '화면을 열자마자 같은 API를 여러 번 호출해 서버비·한도가 낭비돼.',
  'LK-02': '이미지·번들이 너무 무거워 방문자가 늘면 트래픽 요금이 급증해.',
  'LK-03': '브라우저 소스에서 비밀 키나 원본 소스맵이 그대로 읽히는 상태야.',
  'LK-04': '서버 설정(.env)이나 .git 폴더가 웹 주소로 바로 열려 있어.',
  'LK-05': 'AI SDK 안전장치가 꺼져 있거나 SSR 데이터에 비밀 키가 묻어 나왔어.',
  'LK-06': '다른 사이트가 내 화면을 투명 프레임으로 덮어 클릭을 가로챌 수 있는 기본 보안 설정이 빠져 있어.',
  'BN-01': '모바일 화면에서 레이아웃이 옆으로 넘치거나 버튼이 너무 좁아 누르기 힘들어.',
  'BN-02': '접속하자마자 큰 팝업이 화면을 가려 유저가 닫기 전에 나가버려.',
  'BN-03': '느린 모바일 망에서 한참 동안 아무것도 안 보이는 백지가 떠.',
  'GH-01': 'GitHub 퍼블릭 레포에 .env나 실제 비밀 키가 그대로 올라가 있어 누구나 볼 수 있어.',
  'GH-02': '어디서도 안 쓰는 고아 파일이나 백업·임시 파일이 레포에 그대로 남아 있어.',
  'GH-03': '깔아만 놓고 안 쓰는 패키지나 console.log 디버그 코드가 프로덕션에 남아 있어.',
  'GH-04': '코드 안에 localhost 주소나 TODO, 더미 텍스트가 아직 그대로 남아 있어.',
  'GH-05': '한 파일이 너무 길어지거나(600줄+) 위험 패턴이 섞여 있어. 운영 참조를 확인한 뒤 모듈을 나누거나 정리해.',
  'LK-07': 'Supabase SQL 테이블에 RLS(행 수준 보안)가 빠져서 외부인이 DB를 읽거나 건드릴 위험이 있어.',
  'LK-08': '로그인이나 횟수 제한 없이 AI API를 호출하는 라우트(또는 useEffect 무한 호출)가 있어서 요금 폭탄을 맞을 수 있어.',
  'LK-09': '관리자(/admin) 페이지가 로그인 없이 열리거나 브라우저 코드에서 직접 관리자 권한을 바꾸려 해.',
  'LK-10': '결제 시크릿 키가 노출됐거나 테스트 결제 키가 그대로 남아서 실제 결제가 안 될 수 있어.',
  'BN-04': '폰이나 PC에서 다크모드를 켜고 들어오면 글자 색이랑 배경이 겹쳐서 화면이 안 보여.',
  'GR-01': '카톡·디스코드·X에 링크를 올렸을 때 썸네일 이미지가 안 뜨거나 용량이 너무 커서 깨져.',
  'GR-02': '검색엔진 봇(구글/네이버)이 아예 못 들어오게 막혀 있거나 없는 페이지가 200 OK로 떠.',
  'LG-01': '개인정보를 입력받는데 개인정보처리방침 링크가 없거나 마케팅 동의를 필수로 강제하고 있어.',
  'LK-11': 'Next.js "use server" 변경 액션에 로그인·세션 검증이 빠져 외부 요청 한 번으로 DB가 바뀔 수 있어.',
  'GH-06': '의존성 패키지에 알려진 치명 CVE 취약점이나 오타 악성(Typosquatting) 패키지가 포함돼 있어.',
}

interface BadgeStyle {
  bg: string
  fg: string
  glyph: string
}

const TECH_STYLE: Record<string, BadgeStyle> = {
  react: { bg: '#61DAFB', fg: '#111827', glyph: '⚛' },
  typescript: { bg: '#3178C6', fg: '#FFFFFF', glyph: 'TS' },
  javascript: { bg: '#F7DF1E', fg: '#111827', glyph: 'JS' },
  'next.js': { bg: '#18181B', fg: '#FFFFFF', glyph: '▲' },
  vite: { bg: '#646CFF', fg: '#FFFFFF', glyph: 'VI' },
  'tailwind css': { bg: '#06B6D4', fg: '#0F172A', glyph: '≈' },
  fastapi: { bg: '#009688', fg: '#FFFFFF', glyph: 'FA' },
  python: { bg: '#3776AB', fg: '#FFFFFF', glyph: 'Py' },
  supabase: { bg: '#3ECF8E', fg: '#0F172A', glyph: 'SB' },
  firebase: { bg: '#FFCA28', fg: '#111827', glyph: 'FB' },
  cloudflare: { bg: '#F38020', fg: '#111827', glyph: '☁' },
  vercel: { bg: '#27272A', fg: '#FFFFFF', glyph: '▲' },
  netlify: { bg: '#00C7B7', fg: '#0F172A', glyph: '◆' },
  stripe: { bg: '#635BFF', fg: '#FFFFFF', glyph: 'S' },
  catboost: { bg: '#FFCC00', fg: '#111827', glyph: 'CB' },
  postgresql: { bg: '#4169E1', fg: '#FFFFFF', glyph: 'PG' },
  prisma: { bg: '#2D3748', fg: '#FFFFFF', glyph: '△' },
  vue: { bg: '#4FC08D', fg: '#0F172A', glyph: 'V' },
  svelte: { bg: '#FF3E00', fg: '#FFFFFF', glyph: 'S' },
  nuxt: { bg: '#00DC82', fg: '#0F172A', glyph: 'N' },
  astro: { bg: '#FF5D01', fg: '#FFFFFF', glyph: 'A' },
  express: { bg: '#303030', fg: '#FFFFFF', glyph: 'Ex' },
  openai: { bg: '#10A37F', fg: '#FFFFFF', glyph: 'AI' },
  gemini: { bg: '#4285F4', fg: '#FFFFFF', glyph: '✦' },
}

function TechBadge({ label }: { label: string }) {
  const m = label.trim().match(/^(.*?)(?:\s+(\d+(?:\.\d+)*))?$/)
  const baseName = (m?.[1] || label).trim()
  const version = m?.[2] || ''
  const style = TECH_STYLE[baseName.toLowerCase()] ?? { bg: '#3F3F46', fg: '#F4F4F5', glyph: '•' }

  if (version) {
    return (
      <span className="inline-flex items-stretch rounded-[3px] overflow-hidden font-sans text-[11px] font-semibold leading-none tracking-tight select-none border border-white/10">
        <span className="inline-flex items-center gap-1.5 bg-[#555555] text-white px-2 py-1.5">
          <span className="font-mono text-[10px] opacity-90" aria-hidden="true">
            {style.glyph}
          </span>
          <span>{baseName}</span>
        </span>
        <span
          className="inline-flex items-center px-2 py-1.5 font-mono font-bold"
          style={{ backgroundColor: style.bg, color: style.fg }}
        >
          {version}
        </span>
      </span>
    )
  }

  return (
    <span
      className="inline-flex items-center gap-1.5 rounded-[3px] px-2.5 py-1.5 font-sans text-[11px] font-semibold leading-none tracking-tight select-none border border-white/10"
      style={{ backgroundColor: style.bg, color: style.fg }}
    >
      <span className="font-mono text-[10px] opacity-90" aria-hidden="true">
        {style.glyph}
      </span>
      <span>{baseName}</span>
    </span>
  )
}

function FindingRow({
  item,
  isSlop,
  isHygiene = false,
  vibePlain,
  onZoom,
  onOpenArmory,
}: {
  item: CheckFinding
  isSlop: boolean
  isHygiene?: boolean
  vibePlain?: boolean
  onZoom: (shot: string) => void
  onOpenArmory?: (defectCode: string) => void
}) {
  const status = item.status ?? (item.passed ? 'pass' : 'fail')
  const badgeText = isSlop
    ? item.passed
      ? '양호'
      : '참고'
    : isHygiene
    ? '정리 추천'
    : status === 'na'
    ? '해당 없음'
    : status === 'skipped'
    ? '미검증'
    : item.passed
    ? '통과'
    : item.severity === 'critical'
    ? '치명'
    : '경고'

  const badgeClass = isSlop || isHygiene || status === 'na' || status === 'skipped'
    ? 'text-on-surface-muted bg-surface border border-hairline'
    : item.passed
    ? 'text-success bg-success/10 border border-success/30'
    : item.severity === 'critical'
    ? 'text-danger bg-danger/10 border border-danger/35'
    : 'text-primary bg-primary/10 border border-primary/35'

  const isFailedRelease = !item.passed && !isSlop && !isHygiene
  const armoryMatches = !item.passed && onOpenArmory ? findArmoryForDefect(item.code, 2) : []
  const containerClass = isFailedRelease
    ? `bg-card border border-hairline border-l-2 rounded-xs p-5 sm:p-6 ${
        item.severity === 'critical' ? 'border-l-danger' : 'border-l-primary'
      }`
    : isHygiene
    ? 'bg-card/50 border border-hairline/80 rounded-xs p-5'
    : 'py-5'

  return (
    <article className={`${containerClass} flex flex-col sm:flex-row sm:items-center justify-between gap-6`}>
      <div className="flex flex-col gap-2.5 max-w-3xl flex-1">
        <div className="flex items-center flex-wrap gap-2.5">
          <span className={`font-mono text-xs font-bold px-2 py-0.5 rounded-xs shrink-0 ${badgeClass}`}>
            {badgeText}
          </span>
          <h3 className="font-body text-base font-semibold text-on-surface keep-all">
            {item.title}
          </h3>
        </div>
        <p
          className={`font-body text-sm keep-all leading-relaxed ${
            isFailedRelease ? 'text-on-surface/90 font-medium' : 'text-on-surface-muted'
          }`}
        >
          {vibePlain && !item.passed && VIBE_WHY[item.code] ? VIBE_WHY[item.code] : item.detail}
        </p>
        {vibePlain && !item.passed && VIBE_WHY[item.code] && (
          <p className="font-mono text-xs text-on-surface-muted/80 keep-all">{item.detail}</p>
        )}
        {item.evidence_selector && (
          <div className="pt-0.5">
            <code className="font-mono text-[13px] text-on-surface-dim bg-surface border border-hairline px-2 py-1 rounded-xs inline-block max-w-full overflow-x-auto">
              {item.evidence_selector}
            </code>
          </div>
        )}
        {armoryMatches.length > 0 && onOpenArmory && (
          <div className="flex flex-wrap items-center gap-2 pt-1">
            <span className="font-mono text-[11px] text-on-surface-dim keep-all">
              사공사자 무기고 추천:
            </span>
            {armoryMatches.map((rec) => (
              <button
                key={rec.id}
                type="button"
                onClick={() => onOpenArmory(item.code)}
                className="min-h-[32px] px-2.5 py-1 rounded-xs border border-primary/45 bg-primary/10 font-body text-xs font-medium text-primary hover:bg-primary hover:text-on-primary transition-colors cursor-pointer keep-all"
              >
                {rec.name} 도입 프롬프트 →
              </button>
            ))}
          </div>
        )}
      </div>

      {item.screenshot_b64 && (
        <button
          type="button"
          onClick={() => onZoom(item.screenshot_b64!)}
          className="w-full sm:w-44 shrink-0 border border-hairline rounded-xs overflow-hidden bg-surface cursor-pointer hover:border-primary transition-colors text-left"
          title="증거 스크린샷 확대"
        >
          <img
            src={item.screenshot_b64}
            alt={`${item.code} 증거 화면`}
            className="w-full h-24 object-cover"
          />
        </button>
      )}
    </article>
  )
}

const IMPORTANCE_ORDER = [
  'LK-04', 'LK-05', 'LK-03', 'LK-07', 'LK-11', 'LK-09', 'LK-10', 'LK-08', 'GH-01', 'GH-06',
  'CR-01', 'CR-02', 'CR-03', 'CR-05', 'CR-04',
  'BN-02', 'BN-01', 'BN-03', 'BN-04',
  'GH-05', 'LK-06', 'LK-01', 'LK-02',
  'LG-01', 'GR-02', 'GH-02', 'GH-03', 'GH-04', 'GR-01',
]

function importanceRank(code: string): number {
  const idx = IMPORTANCE_ORDER.indexOf(code)
  return idx === -1 ? 999 : idx
}

export function ModuleTabs({ modules, slopScore, result, onOpenArmory }: ModuleTabsProps) {
  const [showHygiene, setShowHygiene] = useState(false)
  const [showPassed, setShowPassed] = useState(false)
  const [showSlop, setShowSlop] = useState(false)
  const [zoomShot, setZoomShot] = useState<string | null>(null)

  const repoItems = modules.repo ?? []
  const coreItems = [...modules.crash, ...modules.leak, ...modules.bounce, ...repoItems]
  const failedReleaseItems = coreItems
    .filter((i) => !i.passed && (i.axis ?? 'release') === 'release')
    .sort((a, b) => {
      const sevDiff = (a.severity === 'critical' ? 0 : 1) - (b.severity === 'critical' ? 0 : 1)
      if (sevDiff !== 0) return sevDiff
      return importanceRank(a.code) - importanceRank(b.code)
    })
  const hygieneItems = coreItems.filter((i) => !i.passed && i.axis === 'hygiene')
  const passedOrNeutralItems = coreItems.filter((i) => i.passed)
  const realPassedItems = passedOrNeutralItems.filter((i) => (i.status ?? 'pass') === 'pass')
  const designScore =
    typeof result.verdict?.design_score === 'number'
      ? result.verdict.design_score
      : Math.max(0, Math.min(10, Math.round(10 - slopScore / 10)))
  const filledSegments = designScore
  const waste = result.verdict?.estimated_waste_per_1k_visitors
  const showWasteCalc =
    Boolean(waste) &&
    ((waste?.extra_api_calls ?? 0) > 0 ||
      (waste?.wasted_bandwidth_gb ?? 0) > 0 ||
      failedReleaseItems.some((i) => i.code === 'LK-01' || i.code === 'LK-02' || i.code === 'LK-08'))
  const hasUnlimitedLlmRisk = failedReleaseItems.some(
    (i) => i.code === 'LK-08' && i.severity === 'critical'
  )

  return (
    <section aria-label="세부 검문 결과" className="w-full flex flex-col gap-6">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 border-b border-hairline pb-4">
        <div className="flex items-center flex-wrap gap-2">
          {result.detected_stack && result.detected_stack.length > 0 ? (
            result.detected_stack.map((tech) => <TechBadge key={tech} label={tech} />)
          ) : (
            <span className="font-mono text-xs text-on-surface-dim">세부 검문 리포트</span>
          )}
        </div>

        <span className="font-mono text-xs text-on-surface-dim tabular-nums shrink-0">
          {result.duration_sec}s · 차단 쓰기 {result.intercepted_writes_count}건
        </span>
      </div>

      <div className="flex flex-col gap-8">
        {realPassedItems.length > 0 && (
          <div className="flex flex-col gap-3">
            <h2 className="font-headline text-base font-bold text-success keep-all tabular-nums">
              잘 막아낸 항목 {realPassedItems.length}건
            </h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2">
              {realPassedItems.map((item) => (
                <div
                  key={item.code}
                  className="flex items-center gap-2 bg-success/5 border border-success/25 px-3 py-2 rounded-xs min-w-0"
                >
                  <span className="font-mono text-xs font-bold shrink-0 text-success" aria-hidden="true">
                    ✓
                  </span>
                  <span className="font-body text-xs text-on-surface keep-all truncate">
                    {item.title}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="flex flex-col gap-3 pt-4 border-t border-hairline">
          <h2 className="font-headline text-base font-bold text-on-surface keep-all tabular-nums">
            {failedReleaseItems.length > 0
              ? `지금 꼭 고쳐야 할 결함 ${failedReleaseItems.length}건`
              : '배포를 막는 필수 결함이 없어. 그대로 열어도 돼.'}
          </h2>

          {failedReleaseItems.length > 0 && (
            <div className="flex flex-col gap-3">
              {failedReleaseItems.map((item) => (
                <FindingRow
                  key={item.code}
                  item={item}
                  isSlop={false}
                  vibePlain
                  onZoom={setZoomShot}
                  onOpenArmory={onOpenArmory}
                />
              ))}
            </div>
          )}
          {showWasteCalc && waste && (
            <WasteCalculator waste={waste} hasUnlimitedLlmRisk={hasUnlimitedLlmRisk} />
          )}
        </div>

        <div className="flex flex-col gap-4 pt-4 border-t border-hairline">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-4">
              {hygieneItems.length > 0 && (
                <button
                  type="button"
                  onClick={() => setShowHygiene((v) => !v)}
                  className="font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all tabular-nums underline underline-offset-4"
                >
                  코드 정리 추천 {hygieneItems.length}건 {showHygiene ? '접기' : '보기'}
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowPassed((v) => !v)}
                className="font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all tabular-nums underline underline-offset-4"
              >
                통과·미적용 상세 {passedOrNeutralItems.length}건 {showPassed ? '접기' : '보기'}
              </button>
            </div>

            {result.scan_mode !== 'repo' && (
              <div className="flex items-center gap-3">
                <div className="hidden sm:flex items-center gap-1" aria-label={`디자인·개성 ${designScore}/10점`}>
                  {Array.from({ length: 10 }).map((_, idx) => (
                    <span
                      key={idx}
                      className={`w-2.5 h-1 ${idx < filledSegments ? 'bg-primary' : 'bg-hairline'}`}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  onClick={() => setShowSlop((v) => !v)}
                  className="font-body text-xs text-on-surface-muted hover:text-on-surface cursor-pointer keep-all tabular-nums underline underline-offset-4"
                >
                  {showSlop
                    ? `디자인·개성 (${designScore}/10점) 접기`
                    : `디자인·개성 (${designScore}/10점) 보기`}
                </button>
              </div>
            )}
          </div>

          {showHygiene && hygieneItems.length > 0 && (
            <div className="flex flex-col gap-3 pt-2">
              {hygieneItems.map((item) => (
                <FindingRow
                  key={item.code}
                  item={item}
                  isSlop={false}
                  isHygiene
                  vibePlain
                  onZoom={setZoomShot}
                  onOpenArmory={onOpenArmory}
                />
              ))}
            </div>
          )}

          {showPassed && (
            <div className="flex flex-col divide-y divide-hairline border-t border-hairline mt-1">
              {passedOrNeutralItems.map((item) => (
                <FindingRow key={item.code} item={item} isSlop={false} onZoom={setZoomShot} />
              ))}
            </div>
          )}

          {showSlop && (
            <div className="flex flex-col divide-y divide-hairline border-t border-hairline mt-1">
              {modules.slop.map((item) => (
                <FindingRow
                  key={item.code}
                  item={item}
                  isSlop
                  onZoom={setZoomShot}
                  onOpenArmory={onOpenArmory}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {zoomShot && (
        <div
          className="fixed inset-0 z-50 bg-black/85 flex items-center justify-center p-4"
          onClick={() => setZoomShot(null)}
          role="dialog"
          aria-modal="true"
        >
          <div className="max-w-4xl w-full border border-hairline bg-card p-2 rounded-xs">
            <img src={zoomShot} alt="확대된 증거 스크린샷" className="w-full h-auto max-h-[80vh] object-contain" />
          </div>
        </div>
      )}
    </section>
  )
}
