import { useEffect, useState } from 'react'

interface BuildCrashOverlayProps {
  floor: 1 | 2 | 3
  owner: string
  repo: string
  recentCommit?: string | null
  onDone: () => void
}

function getCrashLines(floor: 1 | 2 | 3, owner: string, repo: string, commit: string) {
  if (floor === 2) {
    return {
      header: '[plugin:hell:302] Navigation failed: HTTP 404 Not Found',
      loc: 'hell/floor2/void-ferry.ts:302:0: ERROR: Broken link severed',
      snippet: '302 |   redirect: "링크가 끊긴 곳에서 어디로 가려는 게냐"',
      stack: [
        '  at VoidFerry.sever (hell/floor2/void-ferry.ts:302:11)',
        '  at RedirectWisp.blink (hell/floor2/wisp.ts:302:7)',
        '  at Reaper404.override (antihero/ferryman.ts:1:1)',
      ],
      stamp: '302 → ENTER FLOOR 2',
    }
  }
  if (floor === 3) {
    return {
      header: '[plugin:hell:ENOENT] README.md:0:0: no description found',
      loc: 'hell/floor3/blank-scroll.ts:0:0: ERROR: Unnamed soul entered Blank Paper Hell',
      snippet: '  0 |   readme: "이름 없이 태어났어도, 만들던 사람의 뜻은 있었다"',
      stack: [
        '  at BlankJudge.seal (hell/floor3/blank-scroll.ts:404:9)',
        '  at InkFog.spread (hell/floor3/hanji-mist.ts:12:4)',
        '  at Reaper404.override (antihero/ferryman.ts:1:1)',
      ],
      stamp: 'ENOENT → ENTER FLOOR 3',
    }
  }
  return {
    header: '[plugin:hell:404] Summon failed with 1 lingering regret:',
    loc: `github.com/${owner}/${repo}:404:0: ERROR: Unfinished project detected ("${commit}")`,
    snippet: '404 |   verdict: "이것들은 죄가 아니라 미련이다"',
    stack: [
      '  at FormatJudgment (hell/ymra/court.ts:666:13)',
      '  at LazyJudge.seal (hell/floor1/procrastinate.ts:404:4)',
      '  at Reaper404.override (antihero/ferryman.ts:1:1)',
    ],
    stamp: '404 OVERRIDE',
  }
}

export function BuildCrashOverlay({
  floor,
  owner,
  repo,
  recentCommit,
  onDone,
}: BuildCrashOverlayProps) {
  const [phase, setPhase] = useState<'error' | 'override'>('error')
  const safeCommit = (recentCommit || 'wip: 내일 이어서 구현').slice(0, 56)
  const copy = getCrashLines(floor, owner || 'solo', repo || 'antihero', safeCommit)

  useEffect(() => {
    const errorMs = floor === 1 ? 820 : 520
    const overrideMs = 360
    const t1 = window.setTimeout(() => setPhase('override'), errorMs)
    const t2 = window.setTimeout(() => onDone(), errorMs + overrideMs)
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault()
        onDone()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      window.clearTimeout(t1)
      window.clearTimeout(t2)
      window.removeEventListener('keydown', onKey)
    }
  }, [floor, onDone])

  return (
    <div
      role="dialog"
      aria-label="층 진입 연출"
      onClick={onDone}
      className={`pointer-events-auto fixed inset-0 z-40 flex items-center justify-center p-6 font-mono transition-opacity duration-300 cursor-pointer select-none ${
        phase === 'override' ? 'bg-[#0b0b0e]/75 opacity-0' : 'bg-[#0b0b0e]/95 opacity-100'
      }`}
    >
      <div className="relative w-full max-w-[820px] rounded-xs border border-danger/70 border-t-4 border-t-danger bg-[#111114] p-6 sm:p-8 shadow-[0_24px_80px_rgba(230,57,70,0.28)] overflow-hidden">
        <div className="flex flex-col gap-3 text-left">
          <p className="text-sm sm:text-base font-bold text-[#ff5c6c] break-words">
            {copy.header}
          </p>
          <p className="text-xs sm:text-sm text-[#f4f4f5] break-all">
            {copy.loc}
          </p>

          <div className="my-2 bg-[#08080a] border border-hairline rounded-xs px-4 py-3 text-xs sm:text-sm text-primary overflow-x-auto">
            <pre className="whitespace-pre-wrap">{copy.snippet}</pre>
            <p className="text-danger font-bold mt-1">      ^</p>
          </div>

          <div className="flex flex-col gap-1 text-[11px] sm:text-xs text-[#9ca3af] overflow-hidden">
            {copy.stack.map((line) => (
              <span key={line} className="truncate">
                {line}
              </span>
            ))}
          </div>

          <div className="flex items-center justify-between pt-3 mt-1 border-t border-hairline text-[11px] text-[#787882]">
            <span>Click or press Esc / Space to skip.</span>
            <span className="text-danger font-bold">HELL GATE · FLOOR {floor}</span>
          </div>
        </div>

        {phase === 'override' && (
          <div className="pointer-events-none absolute inset-0 flex items-center justify-center bg-danger/10">
            <span className="border-4 border-danger bg-[#0b0b0e]/90 px-6 py-2 text-2xl sm:text-4xl font-black tracking-widest text-danger -rotate-6 shadow-[0_0_40px_rgba(230,57,70,0.65)]">
              {copy.stamp}
            </span>
          </div>
        )}
      </div>
    </div>
  )
}
