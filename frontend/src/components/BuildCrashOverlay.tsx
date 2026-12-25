import { useEffect, useRef, useState } from 'react'

import type { FloorNumber } from '../game/enemyRegistry'

interface BuildCrashOverlayProps {
  floor: FloorNumber
  owner: string
  repo: string
  recentCommit?: string | null
  onDone: () => void
}

type PopupVariant = 'fatal' | 'warn' | 'terminal' | 'court'

interface CrashPopup {
  readonly id: string
  readonly tag: string
  readonly title: string
  readonly body: string
  readonly variant: PopupVariant
  readonly posClass: string
  readonly rotateDeg: number
}

interface FloorCrashSpec {
  readonly accent: string
  readonly brushTitle: string
  readonly brushQuote: string
  readonly popups: readonly CrashPopup[]
}

const SLOTS: readonly { posClass: string; rotateDeg: number }[] = [
  { posClass: 'left-[3%] top-[6%] w-[46%] sm:w-[34%] max-w-[420px]', rotateDeg: -3.2 },
  { posClass: 'right-[4%] top-[8%] w-[48%] sm:w-[36%] max-w-[440px]', rotateDeg: 2.8 },
  { posClass: 'left-[22%] top-[18%] w-[64%] sm:w-[42%] max-w-[500px]', rotateDeg: -1.4 },
  { posClass: 'left-[4%] top-[38%] w-[52%] sm:w-[36%] max-w-[430px]', rotateDeg: 3.4 },
  { posClass: 'right-[3%] top-[35%] w-[50%] sm:w-[37%] max-w-[450px]', rotateDeg: -2.6 },
  { posClass: 'left-[7%] bottom-[16%] w-[54%] sm:w-[38%] max-w-[460px]', rotateDeg: -4.0 },
  { posClass: 'right-[6%] bottom-[13%] w-[52%] sm:w-[36%] max-w-[440px]', rotateDeg: 2.4 },
  { posClass: 'left-1/2 top-[48%] w-[86%] sm:w-[56%] max-w-[660px]', rotateDeg: -0.9 },
]

function makePopups(
  items: readonly { tag: string; title: string; body: string; variant: PopupVariant }[]
): CrashPopup[] {
  return items.map((item, idx) => ({
    id: `p-${idx}`,
    ...item,
    posClass: SLOTS[idx].posClass,
    rotateDeg: SLOTS[idx].rotateDeg,
  }))
}

function getFloorSpec(floor: FloorNumber, owner: string, repo: string, commit: string): FloorCrashSpec {
  if (floor === 2) {
    return {
      accent: '#f43f5e',
      brushTitle: '제2층 무간지옥',
      brushQuote: '끊어진 길도 내가 잇는다',
      popups: makePopups([
        { tag: 'FATAL', title: 'HTTP 404 Not Found', body: `GET /${owner}/${repo} → route missing`, variant: 'fatal' },
        { tag: 'WARN', title: 'HTTP 302 Infinite Redirect', body: 'redirect loop exceeded 302 hops', variant: 'warn' },
        { tag: '$ stderr', title: 'ERR_CONNECTION_REFUSED', body: 'void-ferry.hell:302 socket hang up', variant: 'terminal' },
        { tag: 'FATAL', title: 'DNS_PROBE_FINISHED_NXDOMAIN', body: `cannot resolve "${repo}.hell"`, variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제2조]', body: '죄목: "링크가 끊어졌다. 갈 곳이 없는 망령이다."', variant: 'court' },
        { tag: '$ stderr', title: 'BrokenPipeError: link severed', body: 'at VoidFerry.sever (floor2.ts:302)', variant: 'terminal' },
        { tag: 'WARN', title: '502 Bad Gateway (VoidFerry)', body: 'floor tile integrity dropping...', variant: 'warn' },
        { tag: 'FATAL', title: `Route "${owner}/${repo}" unreachable`, body: 'at RedirectWisp.blink → Reaper404.override()', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 3) {
    return {
      accent: '#e5e0d5',
      brushTitle: '제3층 무명지옥',
      brushQuote: '이름 없어도 뜻은 남는다',
      popups: makePopups([
        { tag: 'FATAL', title: 'ENOENT: README.md not found', body: `open "${repo}/README.md" failed`, variant: 'fatal' },
        { tag: 'FATAL', title: 'ReferenceError: soulName is undefined', body: 'cannot identify anonymous spirit', variant: 'fatal' },
        { tag: 'WARN', title: 'WARN: 0 lines of documentation', body: `subject "${owner}/${repo}" has no title`, variant: 'warn' },
        { tag: '$ stderr', title: 'NULL_POINTER: anonymous_commit', body: `commit "${commit}" left blank`, variant: 'terminal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제3조]', body: '죄목: "소개가 없다. 아무도 너를 기억하지 못한다."', variant: 'court' },
        { tag: 'WARN', title: 'InkFogException: visibility = 0%', body: 'hanji-mist.ts:12 — whiteout active', variant: 'warn' },
        { tag: '$ stderr', title: 'BlankScroll.seal(): 정체 불명', body: 'at BlankJudge.seal (floor3.ts:404)', variant: 'terminal' },
        { tag: 'FATAL', title: 'export default undefined', body: '무명 망령 식별 불가 → 제3층 무명지옥 강제 봉인', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 4) {
    return {
      accent: '#2dd4bf',
      brushTitle: '제4층 거울지옥',
      brushQuote: '닮았어도, 내 목소리는 따로 있다',
      popups: makePopups([
        { tag: 'FATAL', title: 'CLONE_DETECTED: similarity 99.8%', body: `signature("${owner}/${repo}") matched 10,000`, variant: 'fatal' },
        { tag: 'WARN', title: 'MirrorError: duplicate reflection', body: 'face not found inside bronze mirror', variant: 'warn' },
        { tag: 'WARN', title: 'WARN: AI_TEMPLATE_SIGNATURE', body: 'suspiciously familiar layout detected', variant: 'warn' },
        { tag: '$ stderr', title: 'Parrot.mimic(): skill hijacked', body: 'copying player mainAxis ability...', variant: 'terminal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제4조]', body: '죄목: "복제품이다. 진짜가 아니다."', variant: 'court' },
        { tag: 'FATAL', title: 'FakeOrbException: illusion trap', body: 'butterfly perched on healing orb!', variant: 'fatal' },
        { tag: '$ stderr', title: 'Diff: 0 lines unique?', body: 'mirror shield strength recalculated', variant: 'terminal' },
        { tag: 'FATAL', title: `ThousandMirror.judge("${owner}/${repo}")`, body: '투영판관 시선 포착 → 거울 너머 심판 개시', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 5) {
    return {
      accent: '#f59e0b',
      brushTitle: '제5층 독방지옥',
      brushQuote: '박수 없는 방에서 쌓은 벽돌도 공로다',
      popups: makePopups([
        { tag: 'FATAL', title: 'ERR_VISIBILITY_ZERO', body: 'lantern radius collapsed — shadows invincible', variant: 'fatal' },
        { tag: 'WARN', title: 'WARN: CELL_GATES_CLOSING', body: 'iron bars slamming in 1.1s — watch lane', variant: 'warn' },
        { tag: '$ stderr', title: 'SoulIsolatedError: companion caged', body: 'break padlock to free your spirit!', variant: 'terminal' },
        { tag: 'FATAL', title: 'BLACKOUT_EXCEPTION: lamps snuffed', body: 'relight wall lanterns by proximity or shot', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제5조]', body: '죄목: "아무도 안 봤다. 존재하지 않는 것과 같다."', variant: 'court' },
        { tag: 'WARN', title: 'SilentEchoException: footsteps = 0', body: 'watch cyan telegraph at lantern edge', variant: 'warn' },
        { tag: '$ stderr', title: 'JailerMace.slam(): lantern dimmed', body: 'at SolitaryCell.enforce (floor5.ts:500)', variant: 'terminal' },
        { tag: 'FATAL', title: `NamelessWarden.lock("${owner}/${repo}")`, body: '고독판관 열쇠꾸러미 포착 → 제5층 독방지옥 봉쇄', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 6) {
    return {
      accent: '#f5c542',
      brushTitle: '제6층 가짜 극락 · 염라전',
      brushQuote: '지우는 게 성불이 아니다',
      popups: makePopups([
        { tag: 'FATAL', title: 'ERR_FORMAT_WARRANT', body: `sudo rm -rf /${owner}/${repo} queued`, variant: 'fatal' },
        { tag: 'WARN', title: 'WARN: PURIFICATION_BEAM', body: 'rotating golden laser — take cover behind pillars', variant: 'warn' },
        { tag: '$ stderr', title: 'Eopgyeongdae.mirror():', body: 'replaying judges 1F → 5F signatures...', variant: 'terminal' },
        { tag: 'FATAL', title: 'HELLFIRE_BRAZIER_OVERLOAD', body: 'destroy the red-linked brazier to cancel rm -rf!', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 최종조]', body: '판결: "미련을 포맷하면 편해진다."', variant: 'court' },
        { tag: 'WARN', title: 'WARN: FORMAT_SENTENCE', body: 'outer lanes safe during central seal stamp', variant: 'warn' },
        { tag: '$ stderr', title: 'GeumgangGC.smash():', body: 'heavy armor unit blocking knockback', variant: 'terminal' },
        { tag: 'FATAL', title: `KingYeomra.judge("${owner}/${repo}")`, body: '제6층 염라전 봉쇄 → 제1막 최종 결전 개시', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 7) {
    return {
      accent: '#38bdf8',
      brushTitle: '제7층 휴지통 폭포',
      brushQuote: 'soul.json 하나는 끝내 못 지웠다',
      popups: makePopups([
        { tag: 'FATAL', title: 'FORMAT /FORCE INCOMPLETE', body: `/${owner}/${repo} → soul.json survived`, variant: 'fatal' },
        { tag: 'WARN', title: 'STACK_MERGED: 4 → 1', body: 'FE/BE/DATA/SYS merged into soul.json', variant: 'warn' },
        { tag: '$ stderr', title: 'TRASH_CHUTE_FLUSH', body: 'full-screen drain suction every 10s', variant: 'terminal' },
        { tag: 'FATAL', title: 'FORMATION_READY [F]', body: 'toggle WIDE spread ↔ FOCUS (+25% dmg)', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제7조]', body: '죄목: "다 지웠는데 JSON 하나만 남아 날아올랐다."', variant: 'court' },
        { tag: 'WARN', title: 'SKILL: FORCE PUSH [E]', body: 'piercing talisman beam + homing volley', variant: 'warn' },
        { tag: '$ stderr', title: 'LEAK_PENALTY: -5 HP', body: 'do not let wave drones slip below!', variant: 'terminal' },
        { tag: 'FATAL', title: 'GarbageExecutorMk2.boot()', body: '제2막 종스크롤 공중전 · 제7층 휴지통 폭포 돌입', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 8) {
    return {
      accent: '#2dd4bf',
      brushTitle: '제8층 고아 메모리 성층권',
      brushQuote: '기억의 주소는 하늘에 남아 있다',
      popups: makePopups([
        { tag: 'FATAL', title: 'SIGSEGV: DANGLING_POINTER', body: `free(${owner}/${repo}) still flying!`, variant: 'fatal' },
        { tag: 'WARN', title: 'ORBITAL_LASER_PURGE', body: '3 plasma beams sweep 1/3 vertical lane', variant: 'warn' },
        { tag: '$ stderr', title: 'ANCHOR_TETHER_ACTIVE', body: 'destroy 3 anchor drones to expose core', variant: 'terminal' },
        { tag: 'FATAL', title: 'POINTER_LANCE_DIVE', body: 'watch red center line & sidestep dive', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제8조]', body: '죄목: "참조가 끊긴 채 성층권을 떠돈다."', variant: 'court' },
        { tag: 'WARN', title: 'MINE_LAYER_SWARM', body: 'clear drifting mines before 6-way burst', variant: 'warn' },
        { tag: '$ stderr', title: 'soul.json :: integrity ok', body: 'reconnecting lost heap addresses...', variant: 'terminal' },
        { tag: 'FATAL', title: 'DanglingPointerShip.bind()', body: '제8층 고아 메모리 성층권 · 돌파 개시', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 9) {
    return {
      accent: '#a855f7',
      brushTitle: '제9층 무한 루프 천궁',
      brushQuote: '끝나지 않는 반복을 뚫어라',
      popups: makePopups([
        { tag: 'FATAL', title: 'DEADLOCK: while (true) {}', body: `${owner}/${repo} locked in infinite loop`, variant: 'fatal' },
        { tag: 'WARN', title: 'TIME_REWIND_DETECTED', body: 'enemy bullets reverse direction for 1.5s!', variant: 'warn' },
        { tag: '$ stderr', title: 'LOOP_PORTAL_DETECTED', body: 'destroy portal: clear bullets + HYPER +35% + boss dmg', variant: 'terminal' },
        { tag: 'FATAL', title: 'CROSS_LASER_SWEEP', body: 'rotating 4-way beam — hold Shift to dodge', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제9조]', body: '죄목: "탈출 조건 없는 반복문으로 하늘을 가두었다."', variant: 'court' },
        { tag: 'WARN', title: 'MUTEX_SHIELD_NODES', body: 'destroy both nodes with [F] FOCUS mode', variant: 'warn' },
        { tag: '$ stderr', title: 'FORCE_PUSH --force', body: 'breaking infinite recursion via soul.json', variant: 'terminal' },
        { tag: 'FATAL', title: 'DeadlockOverlord.boot()', body: '제9층 무한 루프 천궁 · 돌파 개시', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 10) {
    return {
      accent: '#f59e0b',
      brushTitle: '제10층 롤백 시간협곡',
      brushQuote: '되감겨도 앞으로 뚫는다',
      popups: makePopups([
        { tag: 'FATAL', title: 'GIT_RESET --hard HEAD~1', body: `${owner}/${repo} timeline reverting upward!`, variant: 'fatal' },
        { tag: 'WARN', title: 'REVERSE_ORBITAL_BARRAGE', body: 'bottom → top golden laser lane — sidestep!', variant: 'warn' },
        { tag: '$ stderr', title: 'PHASE_CORE_SYNC', body: 'boss rollback flips purple ↔ red core!', variant: 'terminal' },
        { tag: 'FATAL', title: 'CHRONOS_SURGE_ROUND', body: 'slow shots suddenly accelerate forward', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제10조]', body: '죄목: "시간을 거슬러 커밋을 지우려 한다."', variant: 'court' },
        { tag: 'WARN', title: 'CLOCKHAND_DUAL_LASER', body: 'minute hand (slow) + second hand (fast)', variant: 'warn' },
        { tag: '$ stderr', title: 'soul.json :: reflog locked', body: 'destroy 2 hourglass engines → slow time & awaken Rage', variant: 'terminal' },
        { tag: 'FATAL', title: 'RevertChronos.boot()', body: '제10층 롤백 시간협곡 · 돌파 개시', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 11) {
    return {
      accent: '#facc15',
      brushTitle: '제11층 루트 권한 성역',
      brushQuote: '관리자 권한도 404 앞엔 무력하다',
      popups: makePopups([
        { tag: 'FATAL', title: 'HTTP 403 Forbidden', body: `sudo access denied for /${owner}/${repo}`, variant: 'fatal' },
        { tag: 'WARN', title: 'FIREWALL_GATE_SWEEP', body: 'pass through the green 200 OK gap!', variant: 'warn' },
        { tag: '$ stderr', title: 'ROOT_OVERRIDE', body: '200 OK pass grants 1.6x damage for 3.5s', variant: 'terminal' },
        { tag: 'FATAL', title: 'KILL -9', body: 'tracking execution beam — break line on lock!', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 제11조]', body: '죄목: "허가 없는 배포 시도. 루트 권한 박탈."', variant: 'court' },
        { tag: 'WARN', title: '403 GRID LOCK', body: '2 green 200 OK safe tiles inside 3x2 grid', variant: 'warn' },
        { tag: '$ stderr', title: 'AUTH_SHIELD_NODES', body: 'destroy 2 auth nodes to awaken ROOT PANIC', variant: 'terminal' },
        { tag: 'FATAL', title: 'KernelArchitect.boot()', body: '제11층 루트 권한 성역 · 돌파 개시', variant: 'fatal' },
      ]),
    }
  }
  if (floor === 12) {
    return {
      accent: '#e63946',
      brushTitle: '제12층 진·염라전',
      brushQuote: '삭제 따윈 없다 — HTTP 200 OK로 배포한다',
      popups: makePopups([
        { tag: 'FATAL', title: 'TARGET: /dev/null', body: `sudo rm -rf /${owner}/${repo}/soul.json`, variant: 'fatal' },
        { tag: 'WARN', title: 'FORMAT /FORCE CHARGING', body: 'collect 3 golden soul.json shards to counter!', variant: 'warn' },
        { tag: '$ stderr', title: 'SOUL_RESONANCE', body: '3/3 shards cancel wipe + stun boss (-1500)', variant: 'terminal' },
        { tag: 'FATAL', title: 'KARMA_SCALES_ACTIVE', body: 'shatter both balance turrets to open mirror core', variant: 'fatal' },
        { tag: '저승 영장', title: '[저승 심판서 · 최종 판결]', body: '죄목: "끝내 포기하지 않았다. 이제 마지막 시험이다."', variant: 'court' },
        { tag: 'WARN', title: 'ZERO-DAY AWAKENING', body: 'Phase 3 full dreadnought zoom-out reveal!', variant: 'warn' },
        { tag: '$ stderr', title: 'HTTP 200 OK :: standby', body: 'overdrive HYPER & FORCE PUSH unlocked in Phase 3', variant: 'terminal' },
        { tag: 'FATAL', title: 'TrueYeomra.ascend()', body: '제12층 진·염라전 · 최종 결전 개시', variant: 'fatal' },
      ]),
    }
  }
  return {
    accent: '#e63946',
    brushTitle: '제1층 나태지옥',
    brushQuote: '이것들은 죄가 아니라 미련이다',
    popups: makePopups([
      { tag: 'FATAL', title: 'ERROR 404: UNFINISHED_PROJECT', body: `github.com/${owner}/${repo} stalled`, variant: 'fatal' },
      { tag: 'WARN', title: 'WARN: TODO_OVERFLOW (999+)', body: '// TODO: 내일 이어서 구현하자...', variant: 'warn' },
      { tag: '$ stderr', title: `git commit -m "${commit}"`, body: 'pushed directly to hell/main', variant: 'terminal' },
      { tag: 'FATAL', title: 'FATAL: DEPLOY_TIMEOUT (365d)', body: 'last build expired in limbo', variant: 'fatal' },
      { tag: '저승 영장', title: '[저승 심판서 · 제1조]', body: '죄목: "방치했다. 끝내지 못한 코드는 초기화 대상이다."', variant: 'court' },
      { tag: '$ stderr', title: 'TypeError: tomorrow is not a function', body: 'at LazyJudge.seal (procrastinate.ts:404)', variant: 'terminal' },
      { tag: 'WARN', title: 'Process exited with code 404', body: 'retrying summon via Reaper404...', variant: 'warn' },
      { tag: 'FATAL', title: 'FORMAT_COMMAND: 대기 중', body: 'at FormatJudgment (hell/ymra/court.ts:666:13)', variant: 'fatal' },
    ]),
  }
}

function getVariantStyle(variant: PopupVariant, accent: string): {
  bg: string
  border: string
  tagBg: string
  tagText: string
  titleColor: string
} {
  if (variant === 'court') {
    return {
      bg: '#160b0f',
      border: '#e63946',
      tagBg: '#e63946',
      tagText: '#0a0a0d',
      titleColor: '#ffe4e6',
    }
  }
  if (variant === 'warn') {
    return {
      bg: '#17140b',
      border: '#f59e0b',
      tagBg: '#f59e0b',
      tagText: '#0a0a0d',
      titleColor: '#fde68a',
    }
  }
  if (variant === 'terminal') {
    return {
      bg: '#08090c',
      border: '#52525b',
      tagBg: '#27272a',
      tagText: '#4ade80',
      titleColor: '#4ade80',
    }
  }
  return {
    bg: '#121015',
    border: accent,
    tagBg: accent,
    tagText: '#08080a',
    titleColor: '#fff1f2',
  }
}

export function BuildCrashOverlay({
  floor,
  owner,
  repo,
  recentCommit,
  onDone,
}: BuildCrashOverlayProps) {
  const [visibleCount, setVisibleCount] = useState(1)
  const [phase, setPhase] = useState<'storm' | 'stamp' | 'fade'>('storm')
  const onDoneRef = useRef(onDone)
  onDoneRef.current = onDone
  const doneRef = useRef(false)
  const finishOnce = () => {
    if (doneRef.current) return
    doneRef.current = true
    onDoneRef.current()
  }
  const safeCommit = (recentCommit || 'wip: 내일 이어서 구현').slice(0, 42)
  const spec = getFloorSpec(floor, owner || 'solo', repo || 'antihero', safeCommit)

  useEffect(() => {
    doneRef.current = false
    setVisibleCount(1)
    setPhase('storm')
    const stampAt = floor === 1 ? 1050 : 920
    const fadeAt = stampAt + 680
    const doneAt = fadeAt + 360
    const timers: number[] = []
    for (let i = 2; i <= spec.popups.length; i++) {
      timers.push(window.setTimeout(() => setVisibleCount(i), (i - 1) * 75))
    }
    timers.push(window.setTimeout(() => setPhase('stamp'), stampAt))
    timers.push(window.setTimeout(() => setPhase('fade'), fadeAt))
    timers.push(window.setTimeout(finishOnce, doneAt))

    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape' || ev.key === ' ' || ev.key === 'Enter') {
        ev.preventDefault()
        finishOnce()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => {
      for (const id of timers) window.clearTimeout(id)
      window.removeEventListener('keydown', onKey)
    }
  }, [floor, spec.popups.length])

  return (
    <div
      role="dialog"
      aria-label="층 진입 연출"
      onClick={finishOnce}
      className={`pointer-events-auto fixed inset-0 z-40 overflow-hidden bg-[#050508] cursor-pointer select-none transition-opacity duration-300 ${
        phase === 'fade' ? 'opacity-0' : 'opacity-100'
      }`}
    >
      {/* Subtle dark ink grit wash */}
      <div
        className="pointer-events-none absolute inset-0 bg-repeat opacity-20 mix-blend-screen"
        style={{ backgroundImage: 'url(/game/textures/surface-grit.webp)', backgroundSize: '360px 360px' }}
        aria-hidden="true"
      />
      <div
        className="pointer-events-none absolute inset-0"
        style={{
          background: `radial-gradient(ellipse at center, ${spec.accent}28 0%, rgba(5,5,8,0.92) 70%, rgba(3,3,5,0.99) 100%)`,
        }}
        aria-hidden="true"
      />

      {/* 8-window cascading multi-error panic storm */}
      {spec.popups.slice(0, visibleCount).map((popup, idx) => {
        const st = getVariantStyle(popup.variant, spec.accent)
        const isCenter = idx === spec.popups.length - 1
        return (
          <div
            key={popup.id}
            className={`absolute ${popup.posClass} rounded-xs border-2 overflow-hidden shadow-[0_22px_58px_rgba(0,0,0,0.88)] font-mono`}
            style={{
              backgroundColor: st.bg,
              borderColor: st.border,
              zIndex: 10 + idx,
              transform: isCenter
                ? `translate(-50%, 0) rotate(${popup.rotateDeg}deg)`
                : `rotate(${popup.rotateDeg}deg)`,
            }}
          >
            <div
              className="flex items-center justify-between gap-2 px-2.5 py-1 border-b"
              style={{ borderColor: `${st.border}66`, backgroundColor: 'rgba(0,0,0,0.45)' }}
            >
              <span className="flex items-center gap-1.5">
                <span className="inline-block w-2 h-2 rounded-full bg-[#e63946]" />
                <span className="inline-block w-2 h-2 rounded-full bg-[#f59e0b]" />
                <span className="inline-block w-2 h-2 rounded-full bg-[#52525b]" />
              </span>
              <span
                className="px-1.5 py-0.2 text-[9px] sm:text-[10px] font-black tracking-wider rounded-[2px]"
                style={{ backgroundColor: st.tagBg, color: st.tagText }}
              >
                {popup.tag}
              </span>
            </div>
            <div className="p-3 sm:p-4 flex flex-col gap-1">
              <p
                className={`font-bold leading-snug break-words ${
                  isCenter ? 'text-sm sm:text-base' : 'text-[11px] sm:text-xs'
                }`}
                style={{ color: st.titleColor }}
              >
                {popup.title}
              </p>
              <p
                className={`text-[#d4d4d8] leading-snug break-all keep-all ${
                  popup.variant === 'court' ? 'font-body text-xs sm:text-sm font-bold text-[#f4f4f5]' : 'text-[10px] sm:text-[11px]'
                }`}
              >
                {popup.body}
              </p>
            </div>
          </div>
        )
      })}

      {/* Giant Korean brushstroke impact title framed over the chaotic error pile */}
      {phase !== 'storm' && (
        <div className="pointer-events-none absolute inset-0 z-30 flex flex-col items-center justify-center bg-[#060609]/48 px-4 text-center">
          <div
            className="flex flex-col items-center gap-2 sm:gap-3"
            style={{ transform: 'rotate(-2deg)' }}
          >
            <span
              className="text-6xl sm:text-8xl md:text-[120px] leading-none font-normal tracking-wider text-[#fff5f5] keep-all"
              style={{
                fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive",
                textShadow: `0 0 40px ${spec.accent}, 0 6px 0 rgba(0,0,0,0.95), 0 0 88px rgba(230,57,70,0.82)`,
              }}
            >
              {spec.brushTitle}
            </span>
            <span
              className="px-4 py-1 text-2xl sm:text-4xl leading-tight font-normal tracking-wide keep-all border-y-2"
              style={{
                fontFamily: "'East Sea Dokdo', 'Noto Sans KR', cursive",
                color: '#f5c542',
                borderColor: `${spec.accent}bb`,
                backgroundColor: 'rgba(10, 6, 8, 0.88)',
                textShadow: '0 2px 10px rgba(0,0,0,0.95)',
              }}
            >
              &ldquo;{spec.brushQuote}&rdquo;
            </span>
          </div>
        </div>
      )}

      <div className="pointer-events-none fixed inset-x-0 bottom-5 z-40 flex items-center justify-between px-6 font-mono text-[11px] text-[#a1a1aa]">
        <span>클릭 또는 Esc / Space로 건너뛰기</span>
        <span className="font-bold" style={{ color: spec.accent }}>
          FLOOR {floor}
        </span>
      </div>
    </div>
  )
}
