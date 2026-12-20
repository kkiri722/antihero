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

export const SOUND_MUTE_STORAGE_KEY = 'ah_v3_sound_muted'
export const SOUND_BGM_STORAGE_KEY = 'ah_v3_bgm_enabled'
export const BGM_SRC = '/game/audio/main-bgm.mp3'
export const BGM_TARGET_VOLUME = 0.78
export const BGM_FADE_IN_MS = 500
export const BGM_FADE_OUT_MS = 350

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
}

const HIGH_PRIORITY_SOUNDS = new Set<SoundId>(['gong', 'soul', 'death', 'clear'])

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

let audioCtx: AudioContext | null = null
let masterGain: GainNode | null = null
let noiseBuffer: AudioBuffer | null = null
let userInteracted = false
let unlockInstalled = false
let cachedMuted: boolean | null = null
let cachedBgmEnabled: boolean | null = null
let bgmSuspended = false
let bgmAudio: HTMLAudioElement | null = null
let bgmFadeTimer: number | null = null
let bgmRetryArmed = false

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

export function toggleBgm(): boolean {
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
  const audio = new Audio(BGM_SRC)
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
            if (shouldPlayNow()) {
              fadeBgmTo(audio, BGM_TARGET_VOLUME, BGM_FADE_IN_MS, false)
            } else {
              audio.volume = 0
              audio.pause()
            }
          })
          .catch(() => {
            armBgmRetryOnGesture()
          })
      } else {
        fadeBgmTo(audio, BGM_TARGET_VOLUME, BGM_FADE_IN_MS, false)
      }
    } else {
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
    const gain = ctx.createGain()
    gain.gain.value = isMuted() ? 0 : MASTER_GAIN
    gain.connect(ctx.destination)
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
  const onGesture = () => {
    unlockAudio()
    window.removeEventListener('pointerdown', onGesture, true)
    window.removeEventListener('keydown', onGesture, true)
  }
  window.addEventListener('pointerdown', onGesture, { capture: true, passive: true })
  window.addEventListener('keydown', onGesture, { capture: true, passive: true })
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

function synthThrow(ctx: AudioContext, dest: AudioNode, t: number): void {
  const noise = ctx.createBufferSource()
  noise.buffer = getNoiseBuffer(ctx)
  const bp = ctx.createBiquadFilter()
  bp.type = 'bandpass'
  bp.frequency.setValueAtTime(1900, t)
  bp.frequency.exponentialRampToValueAtTime(850, t + 0.08)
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
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'triangle'
  osc.frequency.setValueAtTime(160, t)
  osc.frequency.exponentialRampToValueAtTime(48, t + 0.115)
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
  lp.frequency.setValueAtTime(420, t)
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
  const osc = ctx.createOscillator()
  const g = ctx.createGain()
  osc.type = 'sine'
  osc.frequency.setValueAtTime(460, t)
  osc.frequency.exponentialRampToValueAtTime(175, t + 0.155)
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
  hp.frequency.setValueAtTime(1800, t)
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
  }
  return true
}
