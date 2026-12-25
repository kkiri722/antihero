import { useState } from 'react'
import {
  MAX_RUN_CHECKPOINTS,
  formatCheckpointDate,
  type RunCheckpoint,
} from '../game/runCheckpoints'
import { ALL_AXES, AXIS_META, type SoulAxis } from '../game/types'

export interface SavedRepoEntry {
  bestRoom: number
  cleared: boolean
  title: string
  runs: number
}

const AXIS_SIGNALS: Record<SoulAxis, string> = {
  frontend: 'TS/JS · React · Vue · CSS · HTML · UI 컴포넌트',
  backend: 'Python · Go · Java · Node API · FastAPI · routers',
  data: 'SQL · Prisma · CSV · ML/PyTorch · notebook · migrations',
  system: 'Dockerfile · Rust · C/C++ · Shell · CI/CD · infra',
}

const ACT1_CONTROLS: readonly { key: string; label: string }[] = [
  { key: '↑↓←→', label: '이동' },
  { key: 'Q (꾹)', label: '평타 (자동 조준)' },
  { key: 'E', label: '특수스킬 (주력)' },
  { key: 'R', label: '궁극기 (게이지 100%)' },
  { key: 'F', label: '카운터 · 패링 · 선택' },
  { key: 'Space', label: '무적 대시' },
  { key: 'ESC', label: '일시정지 · 메뉴' },
]

const ACT2_CONTROLS: readonly { key: string; label: string }[] = [
  { key: '↑↓←→ / WASD', label: '8방향 비행' },
  { key: 'Shift (꾹)', label: '저속 정밀 회피' },
  { key: 'Q', label: '자동사격 토글 (기본 ON)' },
  { key: 'E', label: 'FORCE PUSH (관통 + 유도)' },
  { key: 'R', label: '404 폭탄 (탄막 소거 + 무적)' },
  { key: 'F', label: '포메이션 (WIDE ↔ FOCUS +25%)' },
  { key: 'Space', label: '무적 비행 대시' },
  { key: 'ESC', label: '일시정지 · 메뉴' },
]

const ACT1_FLOORS: readonly { tag: string; title: string; tip: string }[] = [
  { tag: '1층', title: '나태지옥', tip: '둔화 늪 회피 · 만년초안 [내일 하자] 붓 링 점프.' },
  { tag: '2층', title: '404 무간지옥', tip: '무너지는 발판 대시 · 말뚝 처치로 무적 해제 · 대파동은 기둥 엄폐.' },
  { tag: '3층', title: '무명지옥', tip: '부적으로 안개 제거 · 온전한 석주 뒤 엄폐 · HP 45% 5키 QTE.' },
  { tag: '4층', title: '거울지옥', tip: '나비 구슬은 함정 · 야바위는 진짜 기억 후 가까이 가서 [F] 선택.' },
  { tag: '5층', title: '독방지옥', tip: '등불 점등 + 서치라이트 회피 · 케이지 파괴 & [F] 철퇴 패링.' },
  { tag: '6층', title: '염라전', tip: '정화 광선 기둥 엄폐 · 화로 파괴/패링으로 rm -rf 차단 · 6키 QTE.' },
]

const ACT2_FLOORS: readonly { tag: string; title: string; tip: string }[] = [
  { tag: '7층', title: '휴지통 폭포', tip: '전화면 FLUSH 하강 시 하단 배수구 금지 · 용광로 빔 회피 · 포대 2기 파괴.' },
  { tag: '8층', title: '고아 메모리', tip: '3연장 궤도 레이저 안전 구역 회피 · 앵커 3기 파괴 · 돌진 예고 회피.' },
  { tag: '9층', title: '무한 루프 천궁', tip: '보라 코어 파괴(이득) / 빨강 금지 · TIME REWIND 역행 주의 · 십자 레이저.' },
  { tag: '10층', title: '롤백 시간협곡', tip: '하단→상단 역행 폭격 · 잔상 저격 이동 · 모래시계 2기 파괴 시 시간 둔화+각성.' },
  { tag: '11층', title: '루트 권한 성역', tip: '초록 200 OK 틈 통과로 1.6배 버프 · 403 안전 칸 2곳 · KILL -9 고정 직전 회피.' },
  { tag: '12층', title: '진·염라전', tip: '죄업의 저울 2기 파괴 · FORMAT /FORCE 시 soul.json 조각 3개 회수 · 3페이즈 각성.' },
]

export function BuildGuideView() {
  const [actTab, setActTab] = useState<1 | 2>(1)
  const isAct2 = actTab === 2
  const accentHex = isAct2 ? '#38bdf8' : '#f5c542'
  const controls = isAct2 ? ACT2_CONTROLS : ACT1_CONTROLS
  const floors = isAct2 ? ACT2_FLOORS : ACT1_FLOORS

  return (
    <div className="ah-ml-tab-wrap w-full max-w-[1260px] flex flex-col gap-4 pt-2 pb-8">
      {/* Top Header + Act 1 / Act 2 Switcher */}
      <div className="flex flex-col sm:flex-row sm:items-end sm:justify-between gap-3 px-1">
        <div className="flex flex-col gap-0.5 text-center sm:text-left">
          <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight text-[#f7f3e8] keep-all">
            게임 조작법 · 공략
          </h2>
          <p className="font-body text-xs sm:text-sm text-on-surface-muted keep-all">
            {isAct2
              ? '2막(7~12층)은 단일 soul.json 종스크롤 공중 슈팅으로 전환됩니다.'
              : '1막(1~6층)은 4직군 탑다운 탄막 로그라이크입니다.'}
          </p>
        </div>

        <div
          role="tablist"
          aria-label="막 선택"
          className="flex items-center justify-center p-1 rounded-xs bg-[#090b11]/85 border border-white/12 gap-1 self-center sm:self-auto"
        >
          <button
            type="button"
            role="tab"
            aria-selected={actTab === 1}
            onClick={() => setActTab(1)}
            className={`px-4 py-1.5 rounded-xs font-mono text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              actTab === 1
                ? 'bg-[#f5c542] text-[#0a0a0d]'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            제1막 · 1~6층 (탑다운)
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={actTab === 2}
            onClick={() => setActTab(2)}
            className={`px-4 py-1.5 rounded-xs font-mono text-xs font-bold transition-colors cursor-pointer whitespace-nowrap ${
              actTab === 2
                ? 'bg-[#38bdf8] text-[#05080f]'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            제2막 · 7~12층 (공중 슈팅)
          </button>
        </div>
      </div>

      {/* Widescreen 2-Column Body */}
      <div className="ah-ml-guide-grid grid grid-cols-1 lg:grid-cols-[0.95fr_1.35fr] gap-5 items-start">
        {/* Left Column: Controls + Core Rules */}
        <div className="flex flex-col gap-4">
          <section
            className="ah-ml-tab-card bg-card/95 border rounded-xs p-5 flex flex-col gap-3"
            style={{ borderColor: `${accentHex}50` }}
          >
            <div className="flex items-center justify-between gap-2">
              <h3 className="font-mono text-xs font-bold tracking-wider uppercase" style={{ color: accentHex }}>
                {isAct2 ? '2막 조작키' : '1막 조작키'}
              </h3>
              <span className="font-mono text-[10px] text-on-surface-dim">
                {isAct2 ? 'KEYBOARD SHOOTER' : 'KEYBOARD TOP-DOWN'}
              </span>
            </div>
            <div className="flex flex-col gap-2">
              {controls.map((c) => (
                <div
                  key={c.key}
                  className="flex items-center justify-between gap-3 bg-input-surface border border-white/10 rounded-xs px-3 py-2"
                >
                  <span
                    className="font-mono text-[11px] font-bold px-2 py-0.5 rounded-[2px] border whitespace-nowrap"
                    style={{
                      color: accentHex,
                      borderColor: `${accentHex}55`,
                      backgroundColor: `${accentHex}14`,
                    }}
                  >
                    {c.key}
                  </span>
                  <span className="font-body text-xs sm:text-[13px] text-on-surface keep-all text-right">
                    {c.label}
                  </span>
                </div>
              ))}
            </div>
          </section>

          <section className="ah-ml-tab-card bg-card/95 border border-hairline rounded-xs p-5 flex flex-col gap-2.5">
            <h3 className="font-mono text-xs font-bold tracking-wider uppercase" style={{ color: accentHex }}>
              {isAct2 ? 'soul.json · 드롭 · 공통 규칙' : '핵심 규칙'}
            </h3>
            {isAct2 ? (
              <ul className="flex flex-col gap-2 font-body text-xs sm:text-[13px] text-on-surface-muted keep-all leading-relaxed">
                <li>
                  <strong className="text-[#fde047]">드롭 4종:</strong>{' '}
                  <span className="font-mono text-on-surface">P</span> 파워 강화 ·{' '}
                  <span className="font-mono text-on-surface">B</span> 폭탄 +1 ·{' '}
                  <span className="font-mono text-on-surface">S</span> 윙맨 소환 ·{' '}
                  <span className="font-mono text-on-surface">H</span> HP 회복
                </li>
                <li>
                  <strong className="text-[#38bdf8]">HYPER 과부하:</strong> 적 탄막을 스치면(그레이즈) 게이지 상승 → 100% 시 4초간 고속 연사 + 탄막 흡수.
                </li>
                <li>
                  <strong className="text-[#fb7185]">하단 돌파 페널티:</strong> 잡몹을 못 잡고 아래로 놓치면 HP가 깎입니다 (7층 -3 / 8~12층 -5).
                </li>
                <li>
                  <strong className="text-[#c084fc]">9~12층 위상 코어:</strong> 보라색일 때 부수면 탄막 소거·HP+15·보스 피해, 빨간색일 때 부수면 보복 탄막+보스 회복!
                </li>
              </ul>
            ) : (
              <ul className="flex flex-col gap-2 font-body text-xs sm:text-[13px] text-on-surface-muted keep-all leading-relaxed">
                <li>
                  <strong className="text-on-surface">방 정리 자동 회복:</strong> 일반 방 클리어 시{' '}
                  <span className="font-mono text-[#4ade80]">+10 HP</span> 회복 후 자동 진행.
                </li>
                <li>
                  <strong className="text-primary">보스 대형 각성:</strong> 보스 격파 시 고른 축{' '}
                  <strong className="text-primary">+1레벨 진화</strong> +{' '}
                  <span className="font-mono text-[#4ade80]">+25 HP</span> 회복.
                </li>
                <li>
                  <strong className="text-on-surface">듀오 시너지:</strong> 주력{' '}
                  <span className="font-mono text-on-surface">Lv.2</span> + 다른 축{' '}
                  <span className="font-mono text-on-surface">Lv.1</span> 달성 시 자동 해금.
                </li>
              </ul>
            )}
          </section>
        </div>

        {/* Right Column: Act 1 (4 Classes + Floors 1-6) | Act 2 (Floors 7-12) */}
        <div className="flex flex-col gap-4">
          {!isAct2 && (
            <section className="ah-ml-tab-card bg-card/95 border border-hairline rounded-xs p-5 flex flex-col gap-3">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <h3 className="font-mono text-xs font-bold text-primary tracking-wider uppercase">
                  4직군 핵심 요약
                </h3>
                <span className="font-mono text-[10px] text-on-surface-dim">
                  GitHub 언어 분석 자동 배정 · 직접 선택 가능
                </span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {ALL_AXES.map((axis) => {
                  const meta = AXIS_META[axis]
                  return (
                    <div
                      key={axis}
                      className="rounded-xs border bg-input-surface/90 p-3.5 flex flex-col gap-1.5"
                      style={{ borderColor: `${meta.hex}48` }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="flex items-center gap-1.5 font-headline text-sm font-bold" style={{ color: meta.hex }}>
                          <span className="w-2 h-2 rounded-full" style={{ backgroundColor: meta.hex }} />
                          {meta.label}
                        </span>
                        <span className="font-mono text-[10px] text-on-surface-dim">{meta.roleTag}</span>
                      </div>
                      <p className="font-body text-[11px] text-on-surface-muted keep-all leading-relaxed">
                        <span className="font-mono font-bold text-on-surface">E</span> {meta.mainSkill}
                      </p>
                      <p className="font-body text-[11px] text-on-surface-dim keep-all leading-relaxed">
                        <span className="font-mono font-bold" style={{ color: meta.hex }}>R</span> {meta.ultName} — {meta.ultDesc}
                      </p>
                    </div>
                  )
                })}
              </div>
            </section>
          )}

          <section className="ah-ml-tab-card bg-card/95 border border-hairline rounded-xs p-5 flex flex-col gap-3">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <h3
                className="font-mono text-xs font-bold tracking-wider uppercase"
                style={{ color: isAct2 ? '#7dd3fc' : '#ff6b72' }}
              >
                {isAct2 ? '7~12층 핵심 공략' : '1~6층 핵심 공략'}
              </h3>
              <span className="font-mono text-[10px] text-on-surface-dim">
                {isAct2 ? '총 12방 · 보스 6기' : '총 22방 · 보스 6기'}
              </span>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
              {floors.map((g) => (
                <div
                  key={g.tag}
                  className="bg-input-surface border rounded-xs px-3.5 py-3 flex flex-col gap-1.5"
                  style={{ borderColor: isAct2 ? 'rgba(56,189,248,0.3)' : 'rgba(245,197,66,0.22)' }}
                >
                  <div className="flex items-center gap-2">
                    <span
                      className="font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border"
                      style={{
                        color: isAct2 ? '#7dd3fc' : '#fde047',
                        borderColor: isAct2 ? 'rgba(56,189,248,0.5)' : 'rgba(245,197,66,0.45)',
                        backgroundColor: isAct2 ? 'rgba(56,189,248,0.12)' : 'rgba(245,197,66,0.1)',
                      }}
                    >
                      {g.tag}
                    </span>
                    <span className="font-headline text-xs sm:text-sm font-bold text-on-surface">
                      {g.title}
                    </span>
                  </div>
                  <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
                    {g.tip}
                  </p>
                </div>
              ))}
            </div>
          </section>
        </div>
      </div>
    </div>
  )
}

interface SoulLedgerViewProps {
  savedRepos: Record<string, SavedRepoEntry>
  checkpoints: readonly RunCheckpoint[]
  loading: boolean
  onQuickSummon: (repoKey: string) => void
  onDeleteRepo: (repoKey: string) => void
  onResumeCheckpoint: (cp: RunCheckpoint) => void
  onDeleteCheckpoint: (id: string) => void
  onResetAll: () => void
  onGoToGate: () => void
}

export function SoulLedgerView({
  savedRepos,
  checkpoints,
  loading,
  onQuickSummon,
  onDeleteRepo,
  onResumeCheckpoint,
  onDeleteCheckpoint,
  onResetAll,
  onGoToGate,
}: SoulLedgerViewProps) {
  const [confirmReset, setConfirmReset] = useState(false)
  const entries = Object.entries(savedRepos).sort(
    (a, b) => Number(b[1].cleared) - Number(a[1].cleared) || b[1].bestRoom - a[1].bestRoom || b[1].runs - a[1].runs
  )
  const hasAnySave = entries.length > 0 || checkpoints.length > 0

  return (
    <div className="ah-ml-tab-wrap w-full max-w-[760px] flex flex-col gap-6 pt-4 pb-10">
      <div className="flex flex-col gap-1.5 text-center">
        <h2 className="font-headline text-2xl sm:text-[28px] font-bold tracking-tight keep-all">
          저장 기록
        </h2>
        <p className="font-body text-sm text-on-surface-muted keep-all">
          방 클리어마다 자동 저장됩니다. F5 또는 종료 시 직전 라운드 다음부터 이어할 수 있어요 (최대 {MAX_RUN_CHECKPOINTS}개).
        </p>
      </div>

      {/* Saved mid-run checkpoints (max 4, oldest auto-pruned) */}
      <section className="flex flex-col gap-2.5">
        <div className="flex items-center justify-between gap-2 px-0.5">
          <h3 className="font-headline text-sm font-bold text-primary">
            이어하기 체크포인트 ({checkpoints.length}/{MAX_RUN_CHECKPOINTS})
          </h3>
          <span className="font-mono text-[10px] text-on-surface-dim">
            {MAX_RUN_CHECKPOINTS}개 초과 시 오래된 기록 자동 삭제
          </span>
        </div>

        {checkpoints.length === 0 ? (
          <div className="bg-card/70 border border-dashed border-hairline rounded-xs px-5 py-6 text-center">
            <p className="font-body text-xs text-on-surface-muted keep-all">
              저장된 이어하기 기록이 없어. 1개 방만 깨도 여기에 자동 저장돼.
            </p>
          </div>
        ) : (
          <ul className="flex flex-col gap-2">
            {checkpoints.map((cp) => (
              <li
                key={cp.id}
                className="bg-card border border-primary/35 rounded-xs px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
              >
                <div className="flex flex-col gap-1 min-w-0">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="font-mono text-sm font-bold text-on-surface truncate">
                      {cp.label}
                    </span>
                    <span
                      className={`font-mono text-[10px] font-bold px-1.5 py-0.5 rounded-xs border ${
                        cp.act === 2
                          ? 'text-[#7dd3fc] border-[#38bdf8]/50 bg-[#38bdf8]/10'
                          : 'text-primary border-primary/50 bg-primary/10'
                      }`}
                    >
                      {cp.act}막
                    </span>
                    {cp.karmaHardMode && (
                      <span className="font-mono text-[10px] font-bold text-danger border border-danger/50 bg-danger/10 px-1.5 py-0.5 rounded-xs">
                        업보 각성
                      </span>
                    )}
                  </div>
                  <div className="flex items-center gap-2.5 font-body text-xs text-on-surface-muted flex-wrap">
                    <span className="font-mono text-on-surface tabular-nums">
                      {cp.roomLabel || `${cp.room}방`}부터 재개
                    </span>
                    <span className="font-mono text-[11px] text-on-surface-dim tabular-nums">
                      {formatCheckpointDate(cp.updatedAt)}
                    </span>
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    disabled={loading}
                    onClick={() => onResumeCheckpoint(cp)}
                    className="px-4 py-2 bg-primary text-on-primary rounded-xs font-mono text-xs font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50"
                  >
                    이어하기 →
                  </button>
                  <button
                    type="button"
                    onClick={() => onDeleteCheckpoint(cp.id)}
                    aria-label="체크포인트 삭제"
                    className="px-2.5 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs text-on-surface-dim hover:border-danger/60 hover:text-danger transition-colors cursor-pointer"
                  >
                    삭제
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </section>

      <div className="flex flex-col gap-1 pt-2 border-t border-hairline">
        <h3 className="font-headline text-sm font-bold text-on-surface">
          각성 레포 목록
        </h3>
        <p className="font-body text-xs text-on-surface-muted keep-all">
          이 브라우저에 기록된 레포야. 바로 눌러 다시 소환할 수 있어.
        </p>
      </div>

      {entries.length === 0 ? (
        <div className="bg-card border border-hairline rounded-xs px-6 py-12 flex flex-col items-center gap-4 text-center">
          <p className="font-body text-sm text-on-surface-muted keep-all">
            아직 깨운 망령이 없어. GitHub 레포로 1층에 한 번 다녀오면 여기 쌓여.
          </p>
          <button
            type="button"
            onClick={onGoToGate}
            className="px-5 py-2.5 bg-primary text-on-primary rounded-xs font-headline text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer"
          >
            홈으로 가기
          </button>
        </div>
      ) : (
        <ul className="flex flex-col gap-2.5">
          {entries.map(([repoKey, info]) => (
            <li
              key={repoKey}
              className="bg-card border border-hairline rounded-xs px-5 py-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
            >
              <div className="flex flex-col gap-1 min-w-0">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="font-mono text-sm font-bold text-on-surface truncate">
                    {repoKey}
                  </span>
                  {info.cleared ? (
                    <span className="font-mono text-[11px] font-bold text-success border border-success/50 px-1.5 py-0.5 rounded-xs">
                      돌파 완료
                    </span>
                  ) : (
                    <span className="font-mono text-[11px] text-on-surface-dim border border-hairline px-1.5 py-0.5 rounded-xs tabular-nums">
                      최고 {info.bestRoom}방
                    </span>
                  )}
                </div>
                <div className="flex items-center gap-2.5 font-body text-xs text-on-surface-muted flex-wrap">
                  <span className="keep-all">{info.title}</span>
                  <span className="font-mono text-on-surface-dim tabular-nums">
                    {info.runs}회 도전
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  type="button"
                  disabled={loading}
                  onClick={() => onQuickSummon(repoKey)}
                  className="px-4 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs font-bold text-on-surface hover:border-primary hover:text-primary transition-colors cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed"
                >
                  {loading ? '조회 중...' : '바로 소환 →'}
                </button>
                <button
                  type="button"
                  onClick={() => onDeleteRepo(repoKey)}
                  aria-label="레포 기록 삭제"
                  className="px-2.5 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs text-on-surface-dim hover:border-danger/60 hover:text-danger transition-colors cursor-pointer"
                >
                  삭제
                </button>
              </div>
            </li>
          ))}
        </ul>
      )}

      {/* Full localStorage reset (2-step inline confirm) */}
      <div className="pt-4 border-t border-hairline flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <p className="font-body text-xs text-on-surface-dim keep-all">
          체크포인트·레포 기록·2막 해금 상태를 모두 지우고 처음부터 시작할 수 있습니다.
        </p>
        {confirmReset ? (
          <div className="flex items-center gap-2 shrink-0">
            <button
              type="button"
              onClick={() => {
                onResetAll()
                setConfirmReset(false)
              }}
              className="px-3.5 py-2 bg-danger text-white rounded-xs font-mono text-xs font-bold hover:brightness-110 transition-all cursor-pointer"
            >
              초기화 확인
            </button>
            <button
              type="button"
              onClick={() => setConfirmReset(false)}
              className="px-3 py-2 bg-input-surface border border-hairline rounded-xs font-mono text-xs text-on-surface-muted hover:text-on-surface transition-colors cursor-pointer"
            >
              취소
            </button>
          </div>
        ) : (
          <button
            type="button"
            onClick={() => setConfirmReset(true)}
            className={`shrink-0 px-3.5 py-2 rounded-xs border font-mono text-xs transition-colors cursor-pointer ${
              hasAnySave
                ? 'border-danger/45 text-danger hover:bg-danger/10 hover:border-danger'
                : 'border-hairline text-on-surface-dim hover:border-danger/50 hover:text-danger'
            }`}
          >
            전체 초기화
          </button>
        )}
      </div>
    </div>
  )
}
