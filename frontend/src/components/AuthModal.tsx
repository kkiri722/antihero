import { useEffect, useState, type FormEvent } from 'react'
import type { AuthUser } from '../types/scan'

interface AuthModalProps {
  isOpen: boolean
  reason?: string | null
  onClose: () => void
  onSuccess: (user: AuthUser) => void
}

export function AuthModal({ isOpen, reason, onClose, onSuccess }: AuthModalProps) {
  const [mode, setMode] = useState<'login' | 'register'>('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [nickname, setNickname] = useState('')
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [submitting, setSubmitting] = useState(false)

  useEffect(() => {
    if (!isOpen) return
    setErrorMsg(null)
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [isOpen, onClose])

  if (!isOpen) return null

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setErrorMsg(null)
    const cleanEmail = email.trim()
    const cleanNick = nickname.trim()
    if (!cleanEmail || !password) {
      setErrorMsg('이메일과 비밀번호를 입력해줘.')
      return
    }
    if (mode === 'register' && cleanNick.length < 2) {
      setErrorMsg('닉네임은 2자 이상으로 입력해줘.')
      return
    }

    setSubmitting(true)
    try {
      const endpoint = mode === 'login' ? '/api/auth/login' : '/api/auth/register'
      const body =
        mode === 'login'
          ? { email: cleanEmail, password }
          : { email: cleanEmail, password, nickname: cleanNick }
      const resp = await fetch(endpoint, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        credentials: 'include',
        body: JSON.stringify(body),
      })
      const data = await resp.json()
      if (!resp.ok) {
        setErrorMsg(data.detail || '요청을 처리하지 못했어.')
        return
      }
      if (data.user) {
        setPassword('')
        onSuccess(data.user as AuthUser)
      }
    } catch {
      setErrorMsg('서버와 통신하지 못했어. 잠시 후 다시 시도해줘.')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 px-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose()
      }}
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
    >
      <div className="w-full max-w-[420px] bg-card border border-hairline rounded-sm p-6 sm:p-7 text-on-surface shadow-2xl">
        <div className="flex items-start justify-between gap-4 mb-5">
          <div>
            <h2 id="auth-modal-title" className="font-headline text-xl font-bold text-on-surface">
              {mode === 'login' ? '로그인' : '회원가입'}
            </h2>
            {reason && (
              <p className="mt-1 font-body text-xs text-primary keep-all">{reason}</p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            className="text-sm font-mono text-on-surface-muted hover:text-on-surface px-2 py-1 cursor-pointer"
            aria-label="닫기"
          >
            ✕
          </button>
        </div>

        <div
          role="tablist"
          className="grid grid-cols-2 gap-1 bg-surface border border-hairline rounded-xs p-1 mb-5"
        >
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'login'}
            onClick={() => {
              setMode('login')
              setErrorMsg(null)
            }}
            className={`min-h-[36px] rounded-xs font-headline text-xs font-bold transition-colors cursor-pointer ${
              mode === 'login'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            로그인
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={mode === 'register'}
            onClick={() => {
              setMode('register')
              setErrorMsg(null)
            }}
            className={`min-h-[36px] rounded-xs font-headline text-xs font-bold transition-colors cursor-pointer ${
              mode === 'register'
                ? 'bg-primary text-on-primary'
                : 'text-on-surface-muted hover:text-on-surface'
            }`}
          >
            회원가입
          </button>
        </div>

        <form onSubmit={handleSubmit} className="flex flex-col gap-3.5" noValidate>
          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-email" className="font-body text-xs text-on-surface-muted">
              이메일
            </label>
            <input
              id="auth-email"
              type="email"
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="builder@example.com"
              className="w-full bg-input-surface border border-input-border rounded-xs px-3.5 py-2.5 font-mono text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none"
            />
          </div>

          {mode === 'register' && (
            <div className="flex flex-col gap-1.5">
              <label htmlFor="auth-nickname" className="font-body text-xs text-on-surface-muted">
                개발자 닉네임 (2~24자)
              </label>
              <input
                id="auth-nickname"
                type="text"
                maxLength={24}
                value={nickname}
                onChange={(e) => setNickname(e.target.value)}
                placeholder="예: 김바이브"
                className="w-full bg-input-surface border border-input-border rounded-xs px-3.5 py-2.5 font-body text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none"
              />
            </div>
          )}

          <div className="flex flex-col gap-1.5">
            <label htmlFor="auth-password" className="font-body text-xs text-on-surface-muted">
              비밀번호 (8자 이상)
            </label>
            <input
              id="auth-password"
              type="password"
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'}
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full bg-input-surface border border-input-border rounded-xs px-3.5 py-2.5 font-mono text-sm text-on-surface placeholder:text-on-surface-dim focus:border-primary focus:outline-none"
            />
          </div>

          {errorMsg && (
            <p role="alert" className="font-body text-xs text-danger keep-all">
              {errorMsg}
            </p>
          )}

          <button
            type="submit"
            disabled={submitting}
            className="mt-1 min-h-[44px] w-full bg-primary text-on-primary rounded-xs font-headline text-sm font-bold hover:bg-on-surface transition-colors cursor-pointer disabled:opacity-55"
          >
            {submitting
              ? '처리 중...'
              : mode === 'login'
              ? '로그인하고 계속하기'
              : '가입하고 시작하기'}
          </button>
        </form>
      </div>
    </div>
  )
}
