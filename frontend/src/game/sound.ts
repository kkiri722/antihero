export type SoundId =
  | 'moktak'
  | 'gong'
  | 'throw'
  | 'hit'
  | 'kill'
  | 'dash'
  | 'soul'
  | 'death'
  | 'clear'
  | 'parry'
  | 'heal'
  | 'crit'
  | 'error'

export type BgmTrackId =
  | 'lobby'
  | 'lobby_act2'
  | 'intro_cutscene'
  | 'act2_cutscene'
  | 'act1_early'
  | 'floor2'
  | 'act1_mid'
  | 'floor4'
  | 'floor5'
  | 'floor6'
  | 'boss_mid'
  | 'boss_yeomra'
  | 'act2_abyss'
  | 'floor8'
  | 'floor9'
  | 'floor10'
  | 'floor11'
  | 'floor12'
  | 'boss_act2'
  | 'boss_true_yeomra'
  | 'result'

export const BGM_TRACK_URLS: Record<BgmTrackId, string> = {
  lobby: '/game/audio/main-bgm.mp3',
  lobby_act2: '/game/audio/main-bgm-act2.mp3',
  intro_cutscene: '/game/audio/bgm-intro-cutscene.mp3',
  act2_cutscene: '/game/audio/bgm-act2-cutscene.mp3',
  act1_early: '/game/audio/bgm-act1-early.mp3',
  floor2: '/game/audio/floor2.mp3',
  act1_mid: '/game/audio/bgm-act1-mid.mp3',
  floor4: '/game/audio/floor4.mp3',
  floor5: '/game/audio/floor5.mp3',
  floor6: '/game/audio/floor6.mp3',
  boss_mid: '/game/audio/boss.mp3',
  boss_yeomra: '/game/audio/bgm-boss-yeomra.mp3',
  act2_abyss: '/game/audio/bgm-act2-abyss.mp3',
  floor8: '/game/audio/floor8.mp3',
  floor9: '/game/audio/floor9.mp3',
  floor10: '/game/audio/floor10.mp3',
  floor11: '/game/audio/floor11.mp3',
  floor12: '/game/audio/floor12.mp3',
  boss_act2: '/game/audio/bgm-boss-act2.mp3',
  boss_true_yeomra: '/game/audio/boss_true_yeomra.mp3',
  result: '/game/audio/bgm-result.mp3',
}

export function resolveCombatBgmTrack(floorNum: number, isMainBossRoom: boolean): BgmTrackId {
  if (isMainBossRoom) {
    if (floorNum >= 12) return 'boss_true_yeomra'
    if (floorNum >= 7) return 'boss_act2'
    if (floorNum === 6) return 'boss_yeomra'
    return 'boss_mid'
  }
  switch (floorNum) {
    case 1:
      return 'act1_early'
    case 2:
      return 'floor2'
    case 3:
      return 'act1_mid'
    case 4:
      return 'floor4'
    case 5:
      return 'floor5'
    case 6:
      return 'floor6'
    case 7:
      return 'act2_abyss'
    case 8:
      return 'floor8'
    case 9:
      return 'floor9'
    case 10:
      return 'floor10'
    case 11:
      return 'floor11'
    default:
      return 'floor12'
  }
}

export const SOUND_MUTE_STORAGE_KEY = 'ah_v3_sound_muted'
export const SOUND_BGM_STORAGE_KEY = 'ah_v3_bgm_enabled'
export const BGM_SRC = BGM_TRACK_URLS.lobby
export const BGM_TARGET_VOLUME = 0.72
export const BGM_FADE_IN_MS = 650
export const BGM_FADE_OUT_MS = 450

export interface BgmPlayState {
  userInteracted: boolean
  muted: boolean
  bgmEnabled: boolean
  suspended: boolean
}

export function shouldBgmPlay(state: BgmPlayState): boolean {
  return state.userInteracted && !state.muted && state.bgmEnabled && !state.suspended
}

export const SOUND_COOLDOWNS_MS: Record<SoundId, number> = {
  throw: 70,
  kill: 55,
  hit: 120,
  dash: 160,
  moktak: 180,
  soul: 200,
  gong: 600,
  death: 800,
  clear: 800,
  parry: 120,
  heal: 180,
  crit: 80,
  error: 180,
}

export const SOUND_DURATION_MS: Record<SoundId, number> = {
  moktak: 130,
  gong: 1650,
  throw: 95,
  hit: 140,
  kill: 190,
  dash: 160,
  soul: 360,
  death: 1150,
  clear: 1250,
  parry: 280,
  heal: 320,
  crit: 120,
  error: 210,
}

const HIGH_PRIORITY_SOUNDS = new Set<SoundId>(['gong', 'soul', 'death', 'clear', 'parry', 'heal'])

export class SoundLimiter {
  private readonly maxVoices: number
  private readonly lastPlayedAt = new Map<SoundId, number>()
  private activeVoiceEnds: number[] = []

  constructor(maxVoices = 8) {
    this.maxVoices = maxVoices
  }

  private prune(nowMs: number): void {
    if (this.activeVoiceEnds.length === 0) return
    this.activeVoiceEnds = this.activeVoiceEnds.filter((end) => end > nowMs)
  }

  activeCount(nowMs: number): number {
    this.prune(nowMs)
    return this.activeVoiceEnds.length
  }

  tryAcquire(id: SoundId, nowMs: number): boolean {
    this.prune(nowMs)
    const last = this.lastPlayedAt.get(id)
    if (last !== undefined && nowMs - last < SOUND_COOLDOWNS_MS[id]) {
      return false
    }
    if (!HIGH_PRIORITY_SOUNDS.has(id) && this.activeVoiceEnds.length >= this.maxVoices) {
      return false
    }
    this.lastPlayedAt.set(id, nowMs)
    this.activeVoiceEnds.push(nowMs + SOUND_DURATION_MS[id])
    return true
  }

  reset(): void {
    this.lastPlayedAt.clear()
    this.activeVoiceEnds = []
  }
}

const MASTER_GAIN = 0.42
const limiter = new SoundLimiter(8)
const muteListeners = new Set<(muted: boolean) => void>()
const bgmListeners = new Set<(enabled: boolean) => void>()
const bgmBlockedListeners = new Set<(blocked: boolean) => void>()

let audioCtx: AudioContext | null = null
let masterGain: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let userInteracted = false
let unlockInstalled = false
let cachedMuted: boolean | null = null
let cachedBgmEnabled: boolean | null = null
let bgmSuspended = false
let bgmAutoplayBlocked = false
let lastGestureUnlockFromBlockedAt = -1000
let currentBgmTrack: BgmTrackId = 'lobby'
let bgmAudio: HTMLAudioElement | null = null
let bgmFadeTimer: number | null = null
let bgmRetryArmed = false
let bgmSwitchToken = 0
let bgmSwitching = false
let bgmSwitchTimer: number | null = null

function readStoredMuted(): boolean {
  if (typeof window === 'undefined') return false
  try {
    return window.localStorage.getItem(SOUND_MUTE_STORAGE_KEY) === '1'
  } catch {
    return false
  }
}

export function isMuted(): boolean {
  if (cachedMuted === null) {
    cachedMuted = readStoredMuted()
  }
  return cachedMuted
}

export function setMuted(muted: boolean): void {
  cachedMuted = muted
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_MUTE_STORAGE_KEY, muted ? '1' : '0')
    } catch {
      // Ignore storage quota or privacy restrictions
    }
  }
  if (masterGain && audioCtx) {
    masterGain.gain.setTargetAtTime(muted ? 0 : MASTER_GAIN, audioCtx.currentTime, 0.015)
  }
  syncBgmPlayback()
  muteListeners.forEach((fn) => fn(muted))
}

export function toggleMuted(): boolean {
  const next = !isMuted()
  setMuted(next)
  if (!next) {
    unlockAudio()
  }
  return next
}

export function subscribeMute(listener: (muted: boolean) => void): () => void {
  muteListeners.add(listener)
  return () => {
    muteListeners.delete(listener)
  }
}

function readStoredBgmEnabled(): boolean {
  if (typeof window === 'undefined') return true
  try {
    return window.localStorage.getItem(SOUND_BGM_STORAGE_KEY) !== '0'
  } catch {
    return true
  }
}

export function isBgmEnabled(): boolean {
  if (cachedBgmEnabled === null) {
    cachedBgmEnabled = readStoredBgmEnabled()
  }
  return cachedBgmEnabled
}

export function setBgmEnabled(enabled: boolean): void {
  cachedBgmEnabled = enabled
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(SOUND_BGM_STORAGE_KEY, enabled ? '1' : '0')
    } catch {
      // Ignore storage quota or privacy restrictions
    }
  }
  bgmListeners.forEach((fn) => fn(enabled))
  syncBgmPlayback()
}

function setBgmAutoplayBlocked(blocked: boolean): void {
  if (bgmAutoplayBlocked === blocked) return
  bgmAutoplayBlocked = blocked
  bgmBlockedListeners.forEach((fn) => fn(blocked))
}

export function isBgmAutoplayBlocked(): boolean {
  return bgmAutoplayBlocked
}

export function subscribeBgmBlocked(listener: (blocked: boolean) => void): () => void {
  bgmBlockedListeners.add(listener)
  return () => {
    bgmBlockedListeners.delete(listener)
  }
}

export function toggleBgm(): boolean {
  const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (
    isBgmEnabled() &&
    (bgmAutoplayBlocked || now - lastGestureUnlockFromBlockedAt < 350)
  ) {
    unlockAudio()
    return true
  }
  const next = !isBgmEnabled()
  setBgmEnabled(next)
  if (next) {
    unlockAudio()
  }
  return next
}

export function subscribeBgm(listener: (enabled: boolean) => void): () => void {
  bgmListeners.add(listener)
  return () => {
    bgmListeners.delete(listener)
  }
}

export function setBgmSuspended(suspended: boolean): void {
  if (bgmSuspended === suspended) return
  bgmSuspended = suspended
  syncBgmPlayback()
}

export function getBgmTrack(): BgmTrackId {
  return currentBgmTrack
}

export function setBgmTrack(track: BgmTrackId): void {
  if (track === currentBgmTrack) return
  currentBgmTrack = track
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return
  if (bgmSwitchTimer !== null) {
    window.clearTimeout(bgmSwitchTimer)
    bgmSwitchTimer = null
  }
  const nextSrc = BGM_TRACK_URLS[track]
  const token = ++bgmSwitchToken
  if (!bgmAudio || bgmAudio.paused || !shouldPlayNow()) {
    bgmSwitching = false
    if (bgmAudio) {
      bgmAudio.pause()
      bgmAudio.src = nextSrc
      bgmAudio.currentTime = 0
      bgmAudio.load()
    }
    syncBgmPlayback()
    return
  }
  const prev = bgmAudio
  bgmSwitching = true
  fadeBgmTo(prev, 0, 320, true)
  bgmSwitchTimer = window.setTimeout(() => {
    bgmSwitchTimer = null
    if (token !== bgmSwitchToken) return
    bgmSwitching = false
    prev.pause()
    prev.src = nextSrc
    prev.currentTime = 0
    prev.load()
    syncBgmPlayback()
  }, 330)
}

function shouldPlayNow(): boolean {
  return shouldBgmPlay({
    userInteracted,
    muted: isMuted(),
    bgmEnabled: isBgmEnabled(),
    suspended: bgmSuspended,
  })
}

function ensureBgmAudio(): HTMLAudioElement | null {
  if (bgmAudio) return bgmAudio
  if (typeof window === 'undefined' || typeof Audio === 'undefined') return null
  const audio = new Audio(BGM_TRACK_URLS[currentBgmTrack])
  audio.loop = true
  audio.preload = 'auto'
  audio.volume = 0
  bgmAudio = audio
  return audio
}

function clearBgmFade(): void {
  if (bgmFadeTimer !== null && typeof window !== 'undefined') {
    window.clearInterval(bgmFadeTimer)
    bgmFadeTimer = null
  }
}

function fadeBgmTo(
  audio: HTMLAudioElement,
  targetVol: number,
  durationMs: number,
  pauseWhenDone: boolean
): void {
  clearBgmFade()
  const clampedTarget = Math.max(0, Math.min(1, targetVol))
  if (typeof window === 'undefined' || durationMs <= 0) {
    audio.volume = clampedTarget
    if (pauseWhenDone) audio.pause()
    return
  }
  const startVol = audio.volume
  const startTime = typeof performance !== 'undefined' ? performance.now() : Date.now()
  bgmFadeTimer = window.setInterval(() => {
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now()
    const progress = Math.min(1, (now - startTime) / durationMs)
    audio.volume = Math.max(0, Math.min(1, startVol + (clampedTarget - startVol) * progress))
    if (progress >= 1) {
      clearBgmFade()
      audio.volume = clampedTarget
      if (pauseWhenDone && !shouldPlayNow()) {
        audio.pause()
      }
    }
  }, 25)
}

function armBgmRetryOnGesture(): void {
  if (typeof window === 'undefined' || bgmRetryArmed) return
  bgmRetryArmed = true
  const onRetry = () => {
    bgmRetryArmed = false
    window.removeEventListener('pointerdown', onRetry, true)
    window.removeEventListener('keydown', onRetry, true)
    syncBgmPlayback()
  }
  window.addEventListener('pointerdown', onRetry, { capture: true, passive: true })
  window.addEventListener('keydown', onRetry, { capture: true, passive: true })
}

function syncBgmPlayback(): void {
  if (typeof window === 'undefined') return
  if (bgmSwitching) return
  if (shouldPlayNow()) {
    const audio = ensureBgmAudio()
    if (!audio) return
    if (audio.paused) {
      clearBgmFade()
      audio.volume = 0
      const playPromise = audio.play()
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            setBgmAutoplayBlocked(false)
            if (shouldPlayNow()) {
              fadeBgmTo(audio, BGM_TARGET_VOLUME, BGM_FADE_IN_MS, false)
            } else {
              audio.volume = 0
              audio.pause()
            }
          })
          .catch(() => {
            setBgmAutoplayBlocked(true)
            armBgmRetryOnGesture()
          })
      } else {
        setBgmAutoplayBlocked(false)
        fadeBgmTo(audio, BGM_TARGET_VOLUME, BGM_FADE_IN_MS, false)
      }
    } else {
      setBgmAutoplayBlocked(false)
      fadeBgmTo(audio, BGM_TARGET_VOLUME, BGM_FADE_IN_MS, false)
    }
  } else {
    if (!bgmAudio) return
    if (bgmAudio.paused) {
      clearBgmFade()
      bgmAudio.volume = 0
      return
    }
    fadeBgmTo(bgmAudio, 0, BGM_FADE_OUT_MS, true)
  }
}

function getAudioContextCtor(): (new () => AudioContext) | null {
  if (typeof window === 'undefined') return null
  const win = window as unknown as {
    AudioContext?: new () => AudioContext
    webkitAudioContext?: new () => AudioContext
  }
  return win.AudioContext ?? win.webkitAudioContext ?? null
}

function ensureContext(): AudioContext | null {
  if (audioCtx) return audioCtx
  const Ctor = getAudioContextCtor()
  if (!Ctor) return null
  try {
    const ctx = new Ctor()
    const compressor = ctx.createDynamicsCompressor()
    compressor.threshold.setValueAtTime(-16, ctx.currentTime)
    compressor.knee.setValueAtTime(18, ctx.currentTime)
    compressor.ratio.setValueAtTime(6, ctx.currentTime)
    compressor.attack.setValueAtTime(0.004, ctx.currentTime)
    compressor.release.setValueAtTime(0.14, ctx.currentTime)
    const gain = ctx.createGain()
    gain.gain.value = isMuted() ? 0 : MASTER_GAIN
    gain.connect(compressor)
    compressor.connect(ctx.destination)
    audioCtx = ctx
    masterGain = gain
    return ctx
  } catch {
    return null
  }
}

function getNoiseBuffer(ctx: AudioContext): AudioBuffer {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) {
    return noiseBuffer
  }
  const length = Math.floor(ctx.sampleRate * 0.45)
  const buf = ctx.createBuffer(1, length, ctx.sampleRate)
  const data = buf.getChannelData(0)
  for (let i = 0; i < length; i++) {
    data[i] = Math.random() * 2 - 1
  }
  noiseBuffer = buf
  return buf
}

export function unlockAudio(): void {
  if (typeof window === 'undefined') return
  userInteracted = true
  const ctx = ensureContext()
  if (ctx && ctx.state === 'suspended') {
    ctx.resume().catch(() => {})
  }
  syncBgmPlayback()
}

export function installAudioUnlock(): void {
  if (typeof window === 'undefined' || unlockInstalled) return
  unlockInstalled = true
  const cleanup = () => {
    window.removeEventListener('pointerdown', onGesture, true)
    window.removeEventListener('keydown', onGesture, true)
    window.removeEventListener('touchstart', onGesture, true)
    window.removeEventListener('click', onGesture, true)
  }
  const onGesture = () => {
    if (bgmAutoplayBlocked) {
      lastGestureUnlockFromBlockedAt =
        typeof performance !== 'undefined' ? performance.now() : Date.now()
    }
    unlockAudio()
    cleanup()
  }
  window.addEventListener('pointerdown', onGesture, { capture: true, passive: true })
  window.addEventListener('keydown', onGesture, { capture: true, passive: true })
  window.addEventListener('touchstart', onGesture, { capture: true, passive: true })
  window.addEventListener('click', onGesture, { capture: true, passive: true })

  // Optimistic autoplay attempt when unmuted and BGM is enabled
  if (!isMuted() && isBgmEnabled() && !bgmSuspended) {
    const audio = ensureBgmAudio()
    if (audio && audio.paused) {
      clearBgmFade()
      audio.volume = 0
      const playPromise = audio.play()
      if (playPromise && typeof playPromise.then === 'function') {
        playPromise
          .then(() => {
            userInteracted = true
            setBgmAutoplayBlocked(false)
            cleanup()
            if (shouldPlayNow()) {
              fadeBgmTo(audio, BGM_TARGET_VOLUME, BGM_FADE_IN_MS, false)
            } else {
              audio.volume = 0
              audio.pause()
            }
          })
          .catch(() => {
            // Browser blocked autoplay — keep gesture listeners armed and surface waiting state
            audio.volume = 0
            setBgmAutoplayBlocked(true)
          })
      }
    }
  }
}

function synthMoktak(ctx: AudioContext, dest: AudioNode, t: number): void {
  const freqs = [760, 1140]
  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = idx === 0 ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(f * 1.04, t)
    osc.frequency.exponentialRampToValueAtTime(f * 0.92, t + 0.085)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(idx === 0 ? 0.34 : 0.16, t + 0.003)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.098)
    osc.connect(g)
    g.connect(dest)
    osc.start(t)
    osc.stop(t + 0.115)
  })

  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.setValueAtTime(1400, t)
  bp.Q.value = 3.2
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.18, t)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.022)
  noise.connect(bp)
  bp.connect(ng)
  ng.connect(dest)
  noise.start(t)
  noise.stop(t + 0.03)
}

function synthGong(ctx: AudioContext, dest: AudioNode, t: number): void {
  const partials = [
    { f: 110, amp: 0.38, decay: 1.55, type: 'sine' as OscillatorType },
    { f: 164, amp: 0.22, decay: 1.35, type: 'triangle' as OscillatorType },
    { f: 247, amp: 0.16, decay: 1.15, type: 'sine' as OscillatorType },
    { f: 342, amp: 0.11, decay: 0.92, type: 'sine' as OscillatorType },
    { f: 518, amp: 0.07, decay: 0.68, type: 'sine' as OscillatorType },
  ]
  const lfo = ctx.createOscillator()
  const lfoGain = ctx.createGain()
  lfo.frequency.value = 4.2
  lfoGain.gain.value = 3.2
  lfo.connect(lfoGain)
  lfo.start(t)
  lfo.stop(t + 1.62)

  for (const p of partials) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = p.type
    osc.frequency.setValueAtTime(p.f * 1.015, t)
    osc.frequency.exponentialRampToValueAtTime(p.f * 0.985, t + p.decay)
    lfoGain.connect(osc.frequency)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(p.amp, t + 0.025)
    g.gain.exponentialRampToValueAtTime(0.0001, t + p.decay)
    osc.connect(g)
    g.connect(dest)
    osc.start(t)
    osc.stop(t + p.decay + 0.04)
  }
}

function jitter(spread = 0.08): number {
  return 1 + (Math.random() * 2 - 1) * spread
}

function synthThrow(ctx: AudioContext, dest: AudioNode, t: number): void {
  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  const pitch = jitter(0.1)
  bp.frequency.setValueAtTime(1900 * pitch, t)
  bp.frequency.exponentialRampToValueAtTime(850 * pitch, t + 0.08)
  bp.Q.value = 2.4
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.24, t + 0.01)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.085)
  noise.connect(bp)
  bp.connect(g)
  g.connect(dest)
  noise.start(t)
  noise.stop(t + 0.095)
}

function synthHit(ctx: AudioContext, dest: AudioNode, t: number): void {
  const pitch = jitter(0.08)
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(160 * pitch, t)
  osc.frequency.exponentialRampToValueAtTime(48 * pitch, t + 0.115)
  g.gain.setValueAtTime(0.4, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.125)
  osc.connect(g)
  g.connect(dest)
  osc.start(t)
  osc.stop(t + 0.14)

  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(420 * pitch, t)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.28, t)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.055)
  noise.connect(lp)
  lp.connect(ng)
  ng.connect(dest)
  noise.start(t)
  noise.stop(t + 0.065)
}

function synthKill(ctx: AudioContext, dest: AudioNode, t: number): void {
  const pitch = jitter(0.09)
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(460 * pitch, t)
  osc.frequency.exponentialRampToValueAtTime(175 * pitch, t + 0.155)
  g.gain.setValueAtTime(0.2, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.165)
  osc.connect(g)
  g.connect(dest)
  osc.start(t)
  osc.stop(t + 0.18)

  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const hp = ctx.createBiquadFilter()
  hp.type = 'highpass'
  hp.frequency.setValueAtTime(1800 * pitch, t)
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.12, t)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.13)
  noise.connect(hp)
  hp.connect(ng)
  ng.connect(dest)
  noise.start(t)
  noise.stop(t + 0.145)
}

function synthDash(ctx: AudioContext, dest: AudioNode, t: number): void {
  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.setValueAtTime(480, t)
  bp.frequency.exponentialRampToValueAtTime(2100, t + 0.055)
  bp.frequency.exponentialRampToValueAtTime(650, t + 0.145)
  bp.Q.value = 1.6
  const g = ctx.createGain()
  g.gain.setValueAtTime(0.0001, t)
  g.gain.linearRampToValueAtTime(0.26, t + 0.03)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.15)
  noise.connect(bp)
  bp.connect(g)
  g.connect(dest)
  noise.start(t)
  noise.stop(t + 0.16)
}

function synthSoul(ctx: AudioContext, dest: AudioNode, t: number): void {
  const pairs: [number, number, number][] = [
    [260, 520, 0.18],
    [390, 780, 0.12],
  ]
  for (const [f0, f1, amp] of pairs) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(f0, t)
    osc.frequency.exponentialRampToValueAtTime(f1, t + 0.29)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(amp, t + 0.025)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.32)
    osc.connect(g)
    g.connect(dest)
    osc.start(t)
    osc.stop(t + 0.35)
  }

  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.setValueAtTime(900, t)
  bp.frequency.exponentialRampToValueAtTime(2800, t + 0.24)
  bp.Q.value = 2.6
  const ng = ctx.createGain()
  ng.gain.setValueAtTime(0.0001, t)
  ng.gain.linearRampToValueAtTime(0.11, t + 0.03)
  ng.gain.exponentialRampToValueAtTime(0.0001, t + 0.28)
  noise.connect(bp)
  bp.connect(ng)
  ng.connect(dest)
  noise.start(t)
  noise.stop(t + 0.3)
}

function synthDeath(ctx: AudioContext, dest: AudioNode, t: number): void {
  const drone = ctx.createOscillator()
  const dg = ctx.createGain()
  drone.type = 'sawtooth'
  drone.frequency.setValueAtTime(110, t)
  const dlp = ctx.createBiquadFilter()
  dlp.type = 'lowpass'
  dlp.frequency.setValueAtTime(260, t)
  dg.gain.setValueAtTime(0.0001, t)
  dg.gain.linearRampToValueAtTime(0.12, t + 0.06)
  dg.gain.exponentialRampToValueAtTime(0.0001, t + 1.08)
  drone.connect(dlp)
  dlp.connect(dg)
  dg.connect(dest)
  drone.start(t)
  drone.stop(t + 1.12)

  const notes = [
    { f: 293.7, start: 0, dur: 0.38 },
    { f: 261.6, start: 0.26, dur: 0.4 },
    { f: 220, start: 0.54, dur: 0.56 },
  ]
  for (const n of notes) {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(n.f, t + n.start)
    g.gain.setValueAtTime(0.0001, t + n.start)
    g.gain.linearRampToValueAtTime(0.22, t + n.start + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur)
    osc.connect(g)
    g.connect(dest)
    osc.start(t + n.start)
    osc.stop(t + n.start + n.dur + 0.02)
  }
}

function synthClear(ctx: AudioContext, dest: AudioNode, t: number): void {
  const notes = [
    { f: 293.7, start: 0, dur: 0.42 },
    { f: 349.2, start: 0.14, dur: 0.45 },
    { f: 440, start: 0.28, dur: 0.52 },
    { f: 587.3, start: 0.42, dur: 0.78 },
  ]
  for (const n of notes) {
    const osc = ctx.createOscillator()
    const overtone = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = 'triangle'
    osc.frequency.setValueAtTime(n.f, t + n.start)
    overtone.type = 'sine'
    overtone.frequency.setValueAtTime(n.f * 2, t + n.start)
    const og = ctx.createGain()
    og.gain.value = 0.22
    g.gain.setValueAtTime(0.0001, t + n.start)
    g.gain.linearRampToValueAtTime(0.2, t + n.start + 0.02)
    g.gain.exponentialRampToValueAtTime(0.0001, t + n.start + n.dur)
    osc.connect(g)
    overtone.connect(og)
    og.connect(g)
    g.connect(dest)
    osc.start(t + n.start)
    overtone.start(t + n.start)
    osc.stop(t + n.start + n.dur + 0.02)
    overtone.stop(t + n.start + n.dur + 0.02)
  }
}

function synthParry(ctx: AudioContext, dest: AudioNode, t: number): void {
  const freqs = [1180, 1770, 2640]
  freqs.forEach((f, idx) => {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    osc.type = idx === 0 ? 'triangle' : 'sine'
    osc.frequency.setValueAtTime(f * jitter(0.02), t)
    osc.frequency.exponentialRampToValueAtTime(f * 0.94, t + 0.24)
    g.gain.setValueAtTime(0.0001, t)
    g.gain.linearRampToValueAtTime(idx === 0 ? 0.3 : idx === 1 ? 0.2 : 0.1, t + 0.004)
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.25)
    osc.connect(g)
    g.connect(dest)
    osc.start(t)
    osc.stop(t + 0.27)
  })
}

function synthHeal(ctx: AudioContext, dest: AudioNode, t: number): void {
  const notes = [523.25, 659.25, 783.99]
  notes.forEach((f, i) => {
    const osc = ctx.createOscillator()
    const g = ctx.createGain()
    const start = t + i * 0.055
    osc.type = 'sine'
    osc.frequency.setValueAtTime(f, start)
    g.gain.setValueAtTime(0.0001, start)
    g.gain.linearRampToValueAtTime(0.16, start + 0.015)
    g.gain.exponentialRampToValueAtTime(0.0001, start + 0.22)
    osc.connect(g)
    g.connect(dest)
    osc.start(start)
    osc.stop(start + 0.24)
  })
}

function synthCrit(ctx: AudioContext, dest: AudioNode, t: number): void {
  const pitch = jitter(0.06)
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'sawtooth'
  osc.frequency.setValueAtTime(920 * pitch, t)
  osc.frequency.exponentialRampToValueAtTime(220 * pitch, t + 0.09)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.setValueAtTime(1400 * pitch, t)
  bp.Q.value = 1.8
  g.gain.setValueAtTime(0.24, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.1)
  osc.connect(bp)
  bp.connect(g)
  g.connect(dest)
  osc.start(t)
  osc.stop(t + 0.11)
}

function synthError(ctx: AudioContext, dest: AudioNode, t: number): void {
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'square'
  osc.frequency.setValueAtTime(165, t)
  osc.frequency.setValueAtTime(132, t + 0.08)
  const lp = ctx.createBiquadFilter()
  lp.type = 'lowpass'
  lp.frequency.setValueAtTime(520, t)
  g.gain.setValueAtTime(0.16, t)
  g.gain.exponentialRampToValueAtTime(0.0001, t + 0.19)
  osc.connect(lp)
  lp.connect(g)
  g.connect(dest)
  osc.start(t)
  osc.stop(t + 0.2)
}

export function playSound(id: SoundId): boolean {
  if (typeof window === 'undefined' || !userInteracted || isMuted()) {
    return false
  }
  const ctx = ensureContext()
  if (!ctx || !masterGain) return false
  if (ctx.state === 'suspended') {
    ctx.resume().catch(() => {})
  }
  const nowMs = typeof performance !== 'undefined' ? performance.now() : Date.now()
  if (!limiter.tryAcquire(id, nowMs)) {
    return false
  }

  const t = ctx.currentTime
  switch (id) {
    case 'moktak':
      synthMoktak(ctx, masterGain, t)
      break
    case 'gong':
      synthGong(ctx, masterGain, t)
      break
    case 'throw':
      synthThrow(ctx, masterGain, t)
      break
    case 'hit':
      synthHit(ctx, masterGain, t)
      break
    case 'kill':
      synthKill(ctx, masterGain, t)
      break
    case 'dash':
      synthDash(ctx, masterGain, t)
      break
    case 'soul':
      synthSoul(ctx, masterGain, t)
      break
    case 'death':
      synthDeath(ctx, masterGain, t)
      break
    case 'clear':
      synthClear(ctx, masterGain, t)
      break
    case 'parry':
      synthParry(ctx, masterGain, t)
      break
    case 'heal':
      synthHeal(ctx, masterGain, t)
      break
    case 'crit':
      synthCrit(ctx, masterGain, t)
      break
    case 'error':
      synthError(ctx, masterGain, t)
      break
  }
  return true
}
