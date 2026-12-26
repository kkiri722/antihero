import { useEffect, useRef, type FormEvent } from 'react'
import { ALL_AXES, AXIS_META, type SoulAxis } from '../game/types'
import type { SavedRepoEntry } from './LobbyTabs'

const CLASS_META: Record<SoulAxis, { icon: string; role: string; desc: string }> = {
  frontend: {
    icon: '⚡',
    role: '연사 · 체인',
    desc: '빠른 연사와 번개 연쇄로 화면을 쓸어버리는 폭딜형',
  },
  backend: {
    icon: '⚙',
    role: '포탑 · 자동화',
    desc: '자동 워커 포탑과 전기 장벽으로 전장을 장악하는 설치형',
  },
  data: {
    icon: '◉',
    role: '블랙홀 · 부식',
    desc: '적을 한곳에 묶어 부식·연쇄 폭발시키는 제어형',
  },
  system: {
    icon: '🛡',
    role: '충격파 · 방벽',
    desc: '거대 충격파와 근거리 탄막 파쇄로 정면 돌파하는 돌격형',
  },
}

interface SortieModalProps {
  open: boolean
  initialFocusGithub: boolean
  url: string
  onChangeUrl: (v: string) => void
  loading: boolean
  errorMsg: string | null
  emptyHint: boolean
  savedRepos: Record<string, SavedRepoEntry>
  onStyleStart: (axis: SoulAxis) => void
  onSubmitGithub: (e: FormEvent) => void
  onQuickSummon: (repoKey: string) => void
  onClose: () => void
}

export function SortieModal({
  open,
  initialFocusGithub,
  url,
  onChangeUrl,
  loading,
  errorMsg,
  emptyHint,
  savedRepos,
  onStyleStart,
  onSubmitGithub,
  onQuickSummon,
  onClose,
}: SortieModalProps) {
  const inputRef = useRef<HTMLInputElement | null>(null)

  useEffect(() => {
    if (!open) return
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' && !loading) onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [open, loading, onClose])

  useEffect(() => {
    if (open && initialFocusGithub) {
      const t = window.setTimeout(() => inputRef.current?.focus(), 60)
      return () => window.clearTimeout(t)
    }
  }, [open, initialFocusGithub])

  if (!open) return null

  const recentRepos = Object.keys(savedRepos).slice(0, 3)

  return (
    <div
      className="fixed inset-0 z-50 bg-black/78 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 select-none"
      role="dialog"
      aria-modal="true"
      aria-label="출격 준비"
      onClick={() => {
        if (!loading) onClose()
      }}
    >
      <div
        className="relative overflow-y-auto max-h-[92dvh] w-full max-w-[820px] bg-[#0a0c12]/96 border border-primary/40 rounded-xs p-4 sm:p-6 flex flex-col gap-4 sm:gap-5 shadow-[0_28px_80px_rgba(0,0,0,0.92)]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Subtle onyx texture & corner ticks */}
        <div
          className="pointer-events-none absolute inset-0 bg-cover bg-center opacity-[0.12]"
          style={{ backgroundImage: 'url(/game/textures/card-onyx.webp)' }}
          aria-hidden="true"
        />
        <span className="pointer-events-none absolute top-2 left-2 w-3 h-3 border-t border-l border-primary/65" aria-hidden="true" />
        <span className="pointer-events-none absolute top-2 right-2 w-3 h-3 border-t border-r border-primary/65" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-2 left-2 w-3 h-3 border-b border-l border-primary/65" aria-hidden="true" />
        <span className="pointer-events-none absolute bottom-2 right-2 w-3 h-3 border-b border-r border-primary/65" aria-hidden="true" />

        {/* Header */}
        <div className="relative z-10 flex items-start justify-between gap-3 border-b border-white/10 pb-3">
          <div className="flex flex-col gap-1">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded-[3px] border border-[#e63946]/70 bg-[#e63946]/15 font-mono text-[10px] font-bold tracking-wider text-[#ff6b72]">
                ACT I · 1~6층
              </span>
              <h2 className="font-headline text-lg sm:text-xl font-bold text-on-surface">
                출격 준비 — 망령 파트너 선택
              </h2>
            </div>
            <p className="font-body text-xs text-on-surface-muted keep-all">
              원하는 전투 스타일을 바로 고르거나, 내 GitHub 레포지토리로 맞춤 망령을 소환하세요.
            </p>
          </div>
          <button
            type="button"
            disabled={loading}
            onClick={onClose}
            aria-label="닫기"
            className="shrink-0 w-8 h-8 rounded-xs border border-white/15 bg-black/40 hover:border-danger hover:text-danger text-on-surface-muted font-mono text-sm transition-colors cursor-pointer disabled:opacity-50"
          >
            ✕
          </button>
        </div>

        {/* 4-Class Quick Launch Grid */}
        <div className="relative z-10 grid grid-cols-2 lg:grid-cols-4 gap-2.5">
          {ALL_AXES.map((axis) => {
            const meta = AXIS_META[axis]
            const info = CLASS_META[axis]
            return (
              <button
                key={axis}
                type="button"
                disabled={loading}
                onClick={() => onStyleStart(axis)}
                className="group relative overflow-hidden text-left bg-[#0e1118]/92 border rounded-xs px-3.5 py-3 flex flex-col justify-between gap-2 transition-all duration-150 cursor-pointer hover:-translate-y-0.5 hover:bg-[#151a26] disabled:opacity-50 shadow-[0_8px_22px_rgba(0,0,0,0.45)]"
                style={{ borderColor: `${meta.hex}52` }}
              >
                <span
                  className="pointer-events-none absolute inset-x-0 top-0 h-[2.5px]"
                  style={{ backgroundColor: meta.hex }}
                  aria-hidden="true"
                />
                <div className="flex flex-col gap-1.5 min-w-0">
                  <div className="flex items-center justify-between gap-1.5">
                    <span className="font-headline text-[15px] font-bold text-on-surface tracking-tight flex items-center gap-1.5 truncate">
                      <span aria-hidden="true" className="text-sm">{info.icon}</span>
                      {meta.label}
                    </span>
                    <span
                      className="font-mono text-[10px] shrink-0 transition-transform group-hover:translate-x-0.5"
                      style={{ color: meta.hex }}
                    >
                      →
                    </span>
                  </div>
                  <span
                    className="font-mono text-[10px] font-semibold"
                    style={{ color: meta.hex }}
                  >
                    {info.role}
                  </span>
                  <p className="font-body text-[11.5px] leading-[1.45] text-on-surface/78 keep-all">
                    {info.desc}
                  </p>
                </div>
              </button>
            )
          })}
        </div>

        {/* Divider */}
        <div className="relative z-10 flex items-center gap-3">
          <div className="h-[1px] flex-1 bg-white/10" aria-hidden="true" />
          <span className="font-mono text-[10px] tracking-[0.14em] text-on-surface-dim uppercase whitespace-nowrap">
            또는
          </span>
          <div className="h-[1px] flex-1 bg-white/10" aria-hidden="true" />
        </div>

        {/* GitHub Repo Summon Card (clear value proposition for first-time players) */}
        <form
          onSubmit={onSubmitGithub}
          className="relative z-10 flex flex-col gap-2.5 rounded-xs border border-primary/25 bg-[#0c1018]/85 p-3.5 sm:p-4"
        >
          <div className="flex flex-col gap-1">
            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                <span className="px-2 py-0.5 rounded-[3px] border border-primary/50 bg-primary/12 font-mono text-[10px] font-bold text-primary">
                  GitHub 연동
                </span>
                <h3 className="font-headline text-sm sm:text-[15px] font-bold text-on-surface keep-all">
                  내 GitHub 코드로 전용 캐릭터 소환 (선택)
                </h3>
              </div>
              <span className="font-mono text-[10px] text-[#86efac]/90 whitespace-nowrap">
                공개 레포 전용 · 로그인 불필요
              </span>
            </div>
            <p className="font-body text-xs text-on-surface-muted keep-all leading-relaxed">
              공개 레포 주소를 넣으면 사용 언어·커밋·방치 기간을 분석해 내 프로젝트만의 직군과 스탯을 빚어줍니다.
            </p>
          </div>

          <div
            className={`flex flex-col sm:flex-row gap-2 p-1.5 rounded-xs border bg-[#06080d]/92 transition-colors ${
              initialFocusGithub ? 'border-primary/70 shadow-[0_0_20px_rgba(245,197,66,0.16)]' : 'border-white/15 focus-within:border-primary/65'
            }`}
          >
            <input
              ref={inputRef}
              id="gh-repo-input"
              type="text"
              aria-label="GitHub 레포지토리 주소"
              value={url}
              onChange={(e) => onChangeUrl(e.target.value)}
              placeholder="https://github.com/아이디/공개-레포명"
              className="flex-1 bg-transparent px-3.5 py-2.5 font-mono text-sm text-on-surface placeholder:text-on-surface-dim focus:outline-none min-w-0"
            />
            <button
              type="submit"
              disabled={loading}
              className="shrink-0 min-h-[42px] px-5 bg-primary text-on-primary rounded-[6px] font-headline text-sm font-bold hover:brightness-110 transition-all cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed whitespace-nowrap shadow-[0_0_20px_rgba(245,197,66,0.22)]"
            >
              {loading ? '소환 조회 중...' : '코드로 소환하기 →'}
            </button>
          </div>

          {emptyHint && (
            <p className="font-body text-xs text-primary text-center keep-all">
              GitHub 레포 주소를 입력하거나 위 4가지 스타일 중 하나를 골라주세요.
            </p>
          )}
          {errorMsg && (
            <div
              role="alert"
              className="bg-[#180b0e] border border-danger/70 rounded-xs px-3.5 py-2.5 font-body text-xs sm:text-sm text-on-surface keep-all"
            >
              <span className="font-mono text-xs text-danger mr-2">[404]</span>
              {errorMsg}
            </div>
          )}

          {recentRepos.length > 0 && (
            <div className="flex items-center flex-wrap gap-1.5 pt-1">
              <span className="font-mono text-[10px] text-on-surface-dim mr-1">최근 소환:</span>
              {recentRepos.map((repoKey) => (
                <button
                  key={repoKey}
                  type="button"
                  disabled={loading}
                  onClick={() => onQuickSummon(repoKey)}
                  className="px-2.5 py-1 rounded-full border border-white/15 bg-white/5 hover:border-primary/65 hover:text-primary font-mono text-[10px] text-on-surface-muted transition-colors cursor-pointer disabled:opacity-50"
                >
                  {repoKey}
                </button>
              ))}
            </div>
          )}
        </form>
      </div>
    </div>
  )
}
