import { useCallback, useEffect, useRef, useState } from 'react'
import { Act2EndingCutscene } from './components/Act2EndingCutscene'
import { Act2TransitionCutscene } from './components/Act2TransitionCutscene'
import { BuildCrashOverlay } from './components/BuildCrashOverlay'
import { ControlsGuideModal } from './components/ControlsGuideModal'
import { GameHudOverlay } from './components/GameHudOverlay'
import { GameOverScreen } from './components/GameOverScreen'
import { IntroCutscene } from './components/IntroCutscene'
import { LandscapeGuard } from './components/LandscapeGuard'
import { type SavedRepoEntry } from './components/LobbyTabs'
import { MobileTouchControls } from './components/MobileTouchControls'
import { SoulVerdictModal } from './components/SoulVerdictModal'
import { SummonBriefingCard } from './components/SummonBriefingCard'
import { SummonRitualOverlay } from './components/SummonRitualOverlay'
import { TitleScreen } from './components/TitleScreen'
import type { Act2ChoiceCard } from './game/Act2LoadoutTracker'
import type { ControlsGuideAct } from './game/controlsGuideState'
import { isDevToolsEnabled } from './game/devMode'
import {
  buildCheckpointLabel,
  readRunCheckpoints,
  removeRunCheckpoint,
  upsertRunCheckpoint,
  writeRunCheckpoints,
  type RunCheckpoint,
} from './game/runCheckpoints'
import { ACT1_FINAL_ROOM, ACT2_FIRST_ROOM, TOTAL_ROOMS, type FloorNumber } from './game/enemyRegistry'
import { GameEventBus, type Act2ChoiceModalPayload } from './game/EventBus'
import {
  installAudioUnlock,
  isBgmAutoplayBlocked,
  isBgmEnabled,
  isMuted,
  setBgmSuspended,
  setBgmTrack,
  subscribeBgm,
  subscribeBgmBlocked,
  subscribeMute,
  toggleBgm,
  toggleMuted,
  unlockAudio,
} from './game/sound'
import { buildStyleProfile } from './game/stylePresets'
import type { BrandChoice, HudSnapshot, RepoSoulProfile, RunConfig, RunVerdict, SoulAxis } from './game/types'

type Screen = 'title' | 'briefing' | 'cutscene' | 'act2cutscene' | 'act2ending' | 'playing' | 'verdict'

interface ArenaSceneHandle {
  applyBrandChoice(choice: BrandChoice): void
  applyAct2Choice(choice: Act2ChoiceCard): void
  jumpToRoom(roomNum: number): void
  resumeFromFloorTransition(): void
  resumeFromControlsGuide(): void
  setUserPaused(paused: boolean): void
}

const LAST_URL_KEY = 'ah_v3_last_repo'
const META_SAVE_KEY = 'ah_v3_awakened_repos'
const ACT2_UNLOCKED_KEY = 'antihero_act2_unlocked_v2'
const ACT2_CLEARED_KEY = 'antihero_act2_cleared_v2'

function readSavedRepos(): Record<string, SavedRepoEntry> {
  try {
    const raw = window.localStorage.getItem(META_SAVE_KEY)
    return raw ? JSON.parse(raw) : {}
  } catch {
    return {}
  }
}

function recordRunResult(profile: RepoSoulProfile, verdict: RunVerdict): Record<string, SavedRepoEntry> {
  const map = readSavedRepos()
  if (profile.mode === 'soul') {
    const key = `${profile.owner.toLowerCase()}/${profile.repo.toLowerCase()}`
    const prev = map[key]
    map[key] = {
      bestRoom: Math.max(prev?.bestRoom ?? 0, verdict.reachedRoom),
      cleared: Boolean(prev?.cleared || verdict.cleared),
      title: verdict.title,
      runs: (prev?.runs ?? 0) + 1,
    }
    try {
      window.localStorage.setItem(META_SAVE_KEY, JSON.stringify(map))
    } catch {
      // Ignore storage quota restrictions
    }
  }
  return map
}

function App() {
  const [screen, setScreen] = useState<Screen>('title')
  const [lastUrl, setLastUrl] = useState(() => {
    try {
      return window.localStorage.getItem(LAST_URL_KEY) || ''
    } catch {
      return ''
    }
  })
  const [savedRepos, setSavedRepos] = useState<Record<string, SavedRepoEntry>>(() => readSavedRepos())
  const [checkpoints, setCheckpoints] = useState<RunCheckpoint[]>(() => readRunCheckpoints())
  const [loading, setLoading] = useState(false)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [profile, setProfile] = useState<RepoSoulProfile | null>(null)
  const [mainAxis, setMainAxis] = useState<SoulAxis>('frontend')
  const [subAxis, setSubAxis] = useState<SoulAxis>('backend')
  const [invertTraits, setInvertTraits] = useState(false)
  const [hud, setHud] = useState<HudSnapshot | null>(null)
  const [brandChoices, setBrandChoices] = useState<BrandChoice[] | null>(null)
  const [act2Choices, setAct2Choices] = useState<Act2ChoiceModalPayload | null>(null)
  const [crashFloor, setCrashFloor] = useState<FloorNumber | null>(null)
  const [controlsGuideAct, setControlsGuideAct] = useState<ControlsGuideAct | null>(null)
  const [paused, setPaused] = useState(false)
  const [devPreviewHiddenEnding, setDevPreviewHiddenEnding] = useState(false)
  const [chapter, setChapter] = useState<1 | 2>(1)
  const [startRoom, setStartRoom] = useState<number>(1)
  const [verdict, setVerdict] = useState<RunVerdict | null>(null)
  const [showDeathVerdict, setShowDeathVerdict] = useState(false)
  const [prevRepoRecord, setPrevRepoRecord] = useState<SavedRepoEntry | null>(null)
  const [ritual, setRitual] = useState<{
    isSolo: boolean
    targetLabel: string
    profile: RepoSoulProfile | null
  } | null>(null)
  const [muted, setMuted] = useState<boolean>(() => isMuted())
  const [bgmEnabled, setBgmEnabled] = useState<boolean>(() => isBgmEnabled())
  const [bgmAutoplayBlocked, setBgmAutoplayBlocked] = useState<boolean>(() => isBgmAutoplayBlocked())
  const [runSeed, setRunSeed] = useState(0)
  const [cutsceneNextScreen, setCutsceneNextScreen] = useState<'playing' | 'title'>('playing')
  const [act2CutsceneNextScreen, setAct2CutsceneNextScreen] = useState<'playing' | 'title'>('title')
  const [act2EndingNextScreen, setAct2EndingNextScreen] = useState<'verdict' | 'title'>('verdict')
  const [gameLoading, setGameLoading] = useState(false)
  const [act2Unlocked, setAct2Unlocked] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(ACT2_UNLOCKED_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [act2Cleared, setAct2Cleared] = useState<boolean>(() => {
    try {
      return window.localStorage.getItem(ACT2_CLEARED_KEY) === 'true'
    } catch {
      return false
    }
  })
  const [karmaHardMode, setKarmaHardMode] = useState(false)
  const [cheatUnlocked, setCheatUnlocked] = useState<boolean>(() => {
    try {
      return window.sessionStorage.getItem('ah_cheat_unlocked') === '1'
    } catch {
      return false
    }
  })

  const devEnabled =
    isDevToolsEnabled(
      typeof window !== 'undefined' ? window.location.search : '',
      false,
      import.meta.env.VITE_DEV_KEY
    ) || cheatUnlocked

  const handleUnlockCheat = useCallback(() => {
    setCheatUnlocked(true)
    try {
      window.sessionStorage.setItem('ah_cheat_unlocked', '1')
    } catch {
      // Ignore storage errors
    }
  }, [])

  const mountRef = useRef<HTMLDivElement | null>(null)
  const sceneRef = useRef<ArenaSceneHandle | null>(null)
  const profileRef = useRef<RepoSoulProfile | null>(null)
  profileRef.current = profile
  const startRoomRef = useRef<number>(1)
  startRoomRef.current = startRoom
  const retryRoomRef = useRef<number | null>(null)
  const resumedHardModeRef = useRef<boolean | null>(null)
  const activeRunIdRef = useRef<string | null>(null)
  const lastSavedRoomRef = useRef<number>(1)

  useEffect(() => {
    installAudioUnlock()
    const offMute = subscribeMute(setMuted)
    const offBgm = subscribeBgm(setBgmEnabled)
    const offBlocked = subscribeBgmBlocked(setBgmAutoplayBlocked)
    setBgmAutoplayBlocked(isBgmAutoplayBlocked())
    return () => {
      offMute()
      offBgm()
      offBlocked()
    }
  }, [])

  useEffect(() => {
    setBgmSuspended(screen === 'playing' && gameLoading)
    if (screen === 'title' || screen === 'briefing') {
      setBgmTrack(chapter === 2 ? 'lobby_act2' : 'lobby')
    } else if (screen === 'cutscene') {
      setBgmTrack('intro_cutscene')
    } else if (screen === 'act2cutscene') {
      setBgmTrack('act2_cutscene')
    } else if (screen === 'act2ending') {
      setBgmTrack('lobby_act2')
    } else if (screen === 'verdict') {
      setBgmTrack('result')
    }
    if (screen === 'briefing' || screen === 'cutscene') {
      void import('./game/HellArenaScene')
    }
    return () => setBgmSuspended(false)
  }, [screen, gameLoading, chapter])

  const handleToggleMute = useCallback(() => {
    toggleMuted()
  }, [])

  const handleToggleBgm = useCallback(() => {
    toggleBgm()
  }, [])

  const requestSummon = async (githubUrl: string) => {
    unlockAudio()
    const trimmed = githubUrl.trim()
    setLoading(true)
    setErrorMsg(null)
    setRitual({
      isSolo: !trimmed,
      targetLabel: trimmed || '사공사자 단독 출정',
      profile: null,
    })
    try {
      const resp = await fetch('/api/soul/summon', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ github_url: githubUrl }),
      })
      const data = await resp.json()
      if (!resp.ok) {
        setRitual(null)
        setLoading(false)
        setErrorMsg(typeof data?.detail === 'string' ? data.detail : '소환에 실패했어.')
        return
      }
      const next = data as RepoSoulProfile
      if (githubUrl) {
        setLastUrl(githubUrl)
        try {
          window.localStorage.setItem(LAST_URL_KEY, githubUrl)
        } catch {
          // Ignore storage restrictions
        }
      }
      setProfile(next)
      setMainAxis(next.main_axis)
      setSubAxis(next.sub_axis)
      setInvertTraits(false)
      setRitual((prev) =>
        prev
          ? {
              isSolo: next.mode === 'solo',
              targetLabel: next.mode === 'solo' ? '사공사자 단독 출정' : `${next.owner}/${next.repo}`,
              profile: next,
            }
          : null
      )
    } catch {
      setRitual(null)
      setLoading(false)
      setErrorMsg('백엔드 API 서버에 연결할 수 없어. 서버가 켜져 있는지 확인해줘.')
    }
  }

  const handleRitualComplete = useCallback((next: RepoSoulProfile) => {
    setRitual(null)
    setLoading(false)
    if (next.mode === 'solo') {
      setCutsceneNextScreen('playing')
      setScreen('cutscene')
    } else {
      setScreen('briefing')
    }
  }, [])

  const setGamePaused = useCallback((next: boolean) => {
    setPaused(next)
    sceneRef.current?.setUserPaused(next)
  }, [])

  useEffect(() => {
    if (screen !== 'playing') {
      setPaused(false)
      return
    }
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key !== 'Escape' || ev.repeat) return
      if (brandChoices || act2Choices || crashFloor !== null || controlsGuideAct !== null || gameLoading) return
      ev.preventDefault()
      setGamePaused(!paused)
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [screen, paused, brandChoices, act2Choices, crashFloor, controlsGuideAct, gameLoading, setGamePaused])

  const launchGameRun = (overrideRoom?: number, preserveRunId = false, hardModeOverride?: boolean | null) => {
    if (!preserveRunId || !activeRunIdRef.current) {
      activeRunIdRef.current = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    }
    retryRoomRef.current = overrideRoom ?? null
    resumedHardModeRef.current = hardModeOverride ?? null
    setPaused(false)
    setBrandChoices(null)
    setAct2Choices(null)
    setCrashFloor(null)
    setControlsGuideAct(null)
    setHud(null)
    setVerdict(null)
    setShowDeathVerdict(false)
    setPrevRepoRecord(null)
    setRunSeed((n) => n + 1)
    setScreen('playing')
  }

  const handleResumeCheckpoint = useCallback((cp: RunCheckpoint) => {
    unlockAudio()
    setProfile(cp.profile)
    profileRef.current = cp.profile
    setMainAxis(cp.mainAxis)
    setSubAxis(cp.subAxis)
    setInvertTraits(cp.invertTraits)
    setKarmaHardMode(cp.karmaHardMode)
    setChapter(cp.act)
    activeRunIdRef.current = cp.id
    setErrorMsg(null)
    launchGameRun(cp.room, true, cp.karmaHardMode)
  }, [])

  const handleDeleteCheckpoint = useCallback((id: string) => {
    setCheckpoints((prev) => {
      const next = removeRunCheckpoint(prev, id)
      writeRunCheckpoints(next)
      return next
    })
  }, [])

  const handleDeleteRepo = useCallback((repoKey: string) => {
    setSavedRepos((prev) => {
      const next = { ...prev }
      delete next[repoKey]
      try {
        window.localStorage.setItem(META_SAVE_KEY, JSON.stringify(next))
      } catch {
        // Ignore storage errors
      }
      return next
    })
  }, [])

  const handleResetAll = useCallback(() => {
    setCheckpoints([])
    writeRunCheckpoints([])
    setSavedRepos({})
    setAct2Unlocked(false)
    setAct2Cleared(false)
    setChapter(1)
    setStartRoom(1)
    startRoomRef.current = 1
    setKarmaHardMode(false)
    activeRunIdRef.current = null
    retryRoomRef.current = null
    try {
      window.localStorage.removeItem(META_SAVE_KEY)
      window.localStorage.removeItem(ACT2_UNLOCKED_KEY)
      window.localStorage.removeItem(ACT2_CLEARED_KEY)
      window.localStorage.removeItem('antihero_act2_unlocked')
      window.localStorage.removeItem('antihero_act2_cleared')
    } catch {
      // Ignore storage errors
    }
  }, [])

  const handleStartRun = () => {
    setCutsceneNextScreen('playing')
    setScreen('cutscene')
  }

  const handleStyleStart = (axis: SoulAxis) => {
    unlockAudio()
    const next = buildStyleProfile(axis)
    setProfile(next)
    profileRef.current = next
    setMainAxis(next.main_axis)
    setSubAxis(next.sub_axis)
    setInvertTraits(false)
    setErrorMsg(null)
    setCutsceneNextScreen('playing')
    setScreen('cutscene')
  }

  const handleStartAct2 = (withCutscene: boolean) => {
    unlockAudio()
    const next = buildStyleProfile('frontend')
    setProfile(next)
    profileRef.current = next
    setMainAxis(next.main_axis)
    setSubAxis(next.sub_axis)
    setInvertTraits(false)
    setErrorMsg(null)
    setChapter(2)
    const targetRoom =
      devEnabled && startRoomRef.current >= ACT2_FIRST_ROOM
        ? startRoomRef.current
        : ACT2_FIRST_ROOM
    setStartRoom(targetRoom)
    startRoomRef.current = targetRoom
    if (withCutscene) {
      setAct2CutsceneNextScreen('playing')
      setVerdict(null)
      setScreen('act2cutscene')
    } else {
      launchGameRun(targetRoom)
    }
  }

  const handlePickBrand = useCallback((choice: BrandChoice) => {
    setBrandChoices(null)
    sceneRef.current?.applyBrandChoice(choice)
  }, [])

  const handlePickAct2 = useCallback((choice: Act2ChoiceCard) => {
    setAct2Choices(null)
    sceneRef.current?.applyAct2Choice(choice)
  }, [])

  const handleFloorTransitionDone = useCallback(() => {
    setCrashFloor(null)
    sceneRef.current?.resumeFromFloorTransition()
  }, [])

  const handleJumpRoom = useCallback((roomNum: number) => {
    setGamePaused(false)
    setBrandChoices(null)
    setAct2Choices(null)
    setCrashFloor(null)
    setControlsGuideAct(null)
    const targetIsShmup = roomNum >= ACT2_FIRST_ROOM
    const currentIsShmup = startRoomRef.current >= ACT2_FIRST_ROOM
    if (targetIsShmup !== currentIsShmup) {
      setStartRoom(roomNum)
      startRoomRef.current = roomNum
      retryRoomRef.current = roomNum
      setRunSeed((n) => n + 1)
      return
    }
    sceneRef.current?.jumpToRoom(roomNum)
  }, [])

  const handleEnterAct2 = useCallback(() => {
    retryRoomRef.current = null
    activeRunIdRef.current = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    setChapter(2)
    setStartRoom(ACT2_FIRST_ROOM)
    startRoomRef.current = ACT2_FIRST_ROOM
    setBrandChoices(null)
    setAct2Choices(null)
    setControlsGuideAct(null)
    setHud(null)
    setVerdict(null)
    setShowDeathVerdict(false)
    setRunSeed((n) => n + 1)
    setScreen('playing')
  }, [])

  useEffect(() => {
    if (screen !== 'playing' || !mountRef.current || !profileRef.current) return

    let cancelled = false
    let game: { destroy(removeCanvas: boolean): void } | null = null
    setGameLoading(true)

    const container = mountRef.current
    container.innerHTML = ''
    const bus = new GameEventBus()
    const effectiveStartRoom =
      retryRoomRef.current !== null
        ? retryRoomRef.current
        : devEnabled
          ? startRoomRef.current
          : chapter === 2 && act2Unlocked
            ? ACT2_FIRST_ROOM
            : 1
    const runCfg: RunConfig = {
      profile: profileRef.current,
      mainAxis,
      subAxis,
      invertTraits,
      startRoom: effectiveStartRoom,
      karmaHardMode:
        resumedHardModeRef.current !== null
          ? resumedHardModeRef.current
          : (act2Cleared || devEnabled) && karmaHardMode,
    }

    if (!activeRunIdRef.current) {
      activeRunIdRef.current = `run-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`
    }
    const currentRunId = activeRunIdRef.current
    lastSavedRoomRef.current = effectiveStartRoom

    const offHud = bus.on('hud', (snap) => {
      setHud(snap)
      if (snap.room > lastSavedRoomRef.current && snap.room >= 2 && profileRef.current) {
        lastSavedRoomRef.current = snap.room
        const cp: RunCheckpoint = {
          id: currentRunId,
          room: snap.room,
          roomLabel: snap.roomLabel,
          act: snap.act ?? (snap.room >= ACT2_FIRST_ROOM ? 2 : 1),
          updatedAt: Date.now(),
          profile: profileRef.current,
          mainAxis,
          subAxis,
          invertTraits,
          karmaHardMode: runCfg.karmaHardMode ?? false,
          label: buildCheckpointLabel(profileRef.current),
        }
        setCheckpoints((prev) => {
          const next = upsertRunCheckpoint(prev, cp)
          writeRunCheckpoints(next)
          return next
        })
      }
    })
    const offBrand = bus.on('brandChoices', (choices) => setBrandChoices(choices))
    const offAct2 = bus.on('act2Choices', (payload) => setAct2Choices(payload))
    const offFloor = bus.on('floorTransition', ({ floor }) => setCrashFloor(floor))
    const offControlsGuide = bus.on('controlsGuide', ({ act }) => setControlsGuideAct(act))
    const offEnd = bus.on('runEnd', (res) => {
      if (profileRef.current) {
        const p = profileRef.current
        const prevMap = readSavedRepos()
        const key = `${p.owner.toLowerCase()}/${p.repo.toLowerCase()}`
        setPrevRepoRecord(p.mode === 'soul' ? (prevMap[key] ?? null) : null)
        setSavedRepos(recordRunResult(p, res))
      } else {
        setPrevRepoRecord(null)
      }
      setBrandChoices(null)
      setAct2Choices(null)
      setCrashFloor(null)
      setControlsGuideAct(null)
      setVerdict(res)
      setShowDeathVerdict(false)
      retryRoomRef.current = null
      if (res.cleared) {
        setCheckpoints((prev) => {
          const next = removeRunCheckpoint(prev, currentRunId)
          writeRunCheckpoints(next)
          return next
        })
      }
      if (res.cleared && (res.act ?? 1) === 1 && res.totalRooms >= ACT1_FINAL_ROOM && res.reachedRoom >= res.totalRooms) {
        try {
          window.localStorage.setItem(ACT2_UNLOCKED_KEY, 'true')
        } catch {
          // Ignore storage restrictions
        }
        setAct2Unlocked(true)
        setAct2CutsceneNextScreen('title')
        setScreen('act2cutscene')
      } else if (res.cleared && (res.act ?? 1) === 2 && res.reachedRoom >= TOTAL_ROOMS) {
        try {
          window.localStorage.setItem(ACT2_CLEARED_KEY, 'true')
        } catch {
          // Ignore storage restrictions
        }
        setAct2Cleared(true)
        setAct2EndingNextScreen('verdict')
        setScreen('act2ending')
      } else {
        setScreen('verdict')
      }
    })

    const useShmup = effectiveStartRoom >= ACT2_FIRST_ROOM
    void Promise.all([
      import('phaser'),
      import('./game/config'),
      useShmup ? import('./game/ShmupArenaScene') : import('./game/HellArenaScene'),
    ]).then(([PhaserMod, configMod, sceneMod]) => {
      if (cancelled) return
      const scene =
        'ShmupArenaScene' in sceneMod
          ? new sceneMod.ShmupArenaScene(runCfg, bus)
          : new sceneMod.HellArenaScene(runCfg, bus)
      sceneRef.current = scene
      game = new PhaserMod.default.Game(configMod.createPhaserConfig(container, [scene]))
      setGameLoading(false)
    })

    return () => {
      cancelled = true
      setGameLoading(false)
      setControlsGuideAct(null)
      offHud()
      offBrand()
      offAct2()
      offFloor()
      offControlsGuide()
      offEnd()
      bus.clear()
      sceneRef.current = null
      game?.destroy(true)
    }
  }, [screen, runSeed, mainAxis, subAxis, invertTraits, devEnabled, act2Unlocked, chapter, karmaHardMode])

  if (screen === 'cutscene') {
    const repoLabel = profile && profile.mode !== 'solo' ? `${profile.owner}/${profile.repo}` : null
    return (
      <IntroCutscene
        repoLabel={repoLabel}
        onComplete={() => {
          if (cutsceneNextScreen === 'playing' && profile) {
            launchGameRun()
          } else {
            setScreen('title')
          }
        }}
      />
    )
  }

  if (screen === 'briefing' && profile) {
    return (
      <SummonBriefingCard
        profile={profile}
        mainAxis={mainAxis}
        subAxis={subAxis}
        invertTraits={invertTraits}
        onSelectMainAxis={(nextMain) => {
          if (nextMain === mainAxis) return
          if (nextMain === subAxis) setSubAxis(mainAxis)
          setMainAxis(nextMain)
        }}
        onSwapAxes={() => {
          setMainAxis(subAxis)
          setSubAxis(mainAxis)
        }}
        onToggleInvertTraits={() => setInvertTraits((v) => !v)}
        onStart={handleStartRun}
        onWatchIntroAndStart={() => {
          setCutsceneNextScreen('playing')
          setScreen('cutscene')
        }}
        onBack={() => setScreen('title')}
      />
    )
  }

  if (screen === 'playing' && profile) {
    const touchUiHidden =
      paused ||
      Boolean(brandChoices) ||
      Boolean(act2Choices) ||
      crashFloor !== null ||
      controlsGuideAct !== null ||
      gameLoading
    return (
      <div className="touch-game-stage relative h-[100dvh] w-screen overflow-hidden bg-[#050507] flex items-center justify-center">
        <LandscapeGuard
          onPortraitChange={(isPortrait) => {
            if (isPortrait && !paused) setGamePaused(true)
          }}
        />
        {/* Unified 16:9 stage wrapper so HUD always aligns identically to the Phaser canvas across all monitors */}
        <div
          className="relative overflow-hidden"
          style={{
            width: 'min(100vw, calc(100dvh * 16 / 9))',
            height: 'min(100dvh, calc(100vw * 9 / 16))',
            containerType: 'inline-size',
          }}
        >
          <div ref={mountRef} className="w-full h-full flex items-center justify-center" />
          {gameLoading && (
            <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-surface/90">
              <span className="font-mono text-sm tracking-widest text-primary animate-pulse">
                전장 소환 중...
              </span>
            </div>
          )}
          <GameHudOverlay
            hud={hud}
            brandChoices={brandChoices}
            act2Choices={act2Choices}
            isSolo={profile.mode === 'solo'}
            muted={muted}
            bgmEnabled={bgmEnabled}
            onToggleMute={handleToggleMute}
            onToggleBgm={handleToggleBgm}
            onPickBrand={handlePickBrand}
            onPickAct2={handlePickAct2}
            onJumpRoom={devEnabled ? handleJumpRoom : undefined}
            paused={paused}
            onTogglePause={() => setGamePaused(!paused)}
            onOpenControls={() => {
              setPaused(false)
              setControlsGuideAct(hud?.act ?? (startRoomRef.current >= ACT2_FIRST_ROOM ? 2 : 1))
            }}
            onRestartRound={() => {
              setGamePaused(false)
              launchGameRun(hud?.room ?? startRoomRef.current, true, Boolean(karmaHardMode))
            }}
            onQuit={() => {
              retryRoomRef.current = null
              setGamePaused(false)
              setBrandChoices(null)
              setAct2Choices(null)
              setCrashFloor(null)
              setControlsGuideAct(null)
              setScreen('title')
            }}
          />
        </div>
        <MobileTouchControls hud={hud} hidden={touchUiHidden} />
        {crashFloor !== null && (
          <BuildCrashOverlay
            floor={crashFloor}
            owner={profile.owner}
            repo={profile.repo}
            recentCommit={profile.recent_commits[0]}
            onDone={handleFloorTransitionDone}
          />
        )}
        {controlsGuideAct !== null && crashFloor === null && (
          <ControlsGuideModal
            act={controlsGuideAct}
            onConfirm={() => {
              setControlsGuideAct(null)
              setGamePaused(false)
              sceneRef.current?.resumeFromControlsGuide()
            }}
          />
        )}
      </div>
    )
  }

  if (screen === 'act2cutscene') {
    return (
      <Act2TransitionCutscene
        onComplete={() => {
          if (act2CutsceneNextScreen === 'playing') {
            setAct2CutsceneNextScreen('title')
            const targetRoom =
              devEnabled && startRoomRef.current >= ACT2_FIRST_ROOM
                ? startRoomRef.current
                : ACT2_FIRST_ROOM
            launchGameRun(targetRoom)
          } else {
            setChapter(2)
            setStartRoom(ACT2_FIRST_ROOM)
            setVerdict(null)
            setScreen('title')
          }
        }}
      />
    )
  }

  if (screen === 'act2ending') {
    return (
      <Act2EndingCutscene
        repoLabel={profile ? `${profile.owner}/${profile.repo}` : null}
        hiddenEnding={devPreviewHiddenEnding || Boolean(verdict?.hiddenEnding)}
        onComplete={() => {
          setDevPreviewHiddenEnding(false)
          setScreen(act2EndingNextScreen)
        }}
      />
    )
  }

  if (screen === 'verdict' && profile && verdict) {
    if (!verdict.cleared && !showDeathVerdict) {
      return (
        <GameOverScreen
          verdict={verdict}
          act={verdict.act ?? chapter}
          onRetryRound={() => launchGameRun(verdict.reachedRoom, true, Boolean(verdict.karmaHardMode))}
          onRestartAll={() => launchGameRun((verdict.act ?? chapter) === 2 ? ACT2_FIRST_ROOM : 1)}
          onShowVerdict={() => setShowDeathVerdict(true)}
          onBackToTitle={() => {
            retryRoomRef.current = null
            setVerdict(null)
            setShowDeathVerdict(false)
            setPrevRepoRecord(null)
            setErrorMsg(null)
            setScreen('title')
          }}
        />
      )
    }
    return (
      <SoulVerdictModal
        profile={profile}
        verdict={verdict}
        initialMainAxis={mainAxis}
        previousRecord={prevRepoRecord}
        onRetry={() => launchGameRun((verdict.act ?? chapter) === 2 ? ACT2_FIRST_ROOM : 1)}
        onEnterAct2={handleEnterAct2}
        onBackToTitle={() => {
          retryRoomRef.current = null
          setVerdict(null)
          setShowDeathVerdict(false)
          setPrevRepoRecord(null)
          setErrorMsg(null)
          setScreen('title')
        }}
      />
    )
  }

  return (
    <>
      <LandscapeGuard />
      <TitleScreen
        initialUrl={lastUrl}
        loading={loading}
        errorMsg={errorMsg}
        savedRepos={savedRepos}
        checkpoints={checkpoints}
        onDeleteRepo={handleDeleteRepo}
        onResumeCheckpoint={handleResumeCheckpoint}
        onDeleteCheckpoint={handleDeleteCheckpoint}
        onResetAll={handleResetAll}
        muted={muted}
        bgmEnabled={bgmEnabled}
        bgmAutoplayBlocked={bgmAutoplayBlocked}
        onToggleMute={handleToggleMute}
        onToggleBgm={handleToggleBgm}
        onSummon={(u) => void requestSummon(u)}
        onStyleStart={handleStyleStart}
        onStartAct2={handleStartAct2}
        onWatchIntro={() => {
          setCutsceneNextScreen('title')
          setScreen('cutscene')
        }}
        onWatchAct2Cutscene={() => {
          setAct2CutsceneNextScreen('title')
          setVerdict(null)
          setScreen('act2cutscene')
        }}
        onWatchAct2Ending={() => {
          unlockAudio()
          setDevPreviewHiddenEnding(false)
          setAct2EndingNextScreen('title')
          setScreen('act2ending')
        }}
        onWatchAct2HiddenEnding={() => {
          unlockAudio()
          setDevPreviewHiddenEnding(true)
          setAct2EndingNextScreen('title')
          setScreen('act2ending')
        }}
        startRoom={startRoom}
        onChangeStartRoom={setStartRoom}
        showDevTools={devEnabled}
        onUnlockCheat={handleUnlockCheat}
        act2Unlocked={act2Unlocked}
        act2Cleared={act2Cleared}
        chapter={chapter}
        onChangeChapter={(ch) => {
          setChapter(ch)
          setStartRoom(ch === 2 ? ACT2_FIRST_ROOM : 1)
        }}
        karmaHardMode={karmaHardMode}
        onToggleKarmaHardMode={() => setKarmaHardMode((v) => !v)}
      />
      {ritual && (
        <SummonRitualOverlay
          isSolo={ritual.isSolo}
          targetLabel={ritual.targetLabel}
          profile={ritual.profile}
          onComplete={handleRitualComplete}
        />
      )}
    </>
  )
}

export default App
