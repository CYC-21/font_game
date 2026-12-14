/**
 * 所有遊戲共用的「遊戲感」特效（2026-12-06，參考工人智慧）：
 * - 音效：WebAudio 合成的 8-bit 聲音（不用音檔）。
 *   通用版預設「聲音關閉」（2026-12-14 使用者定）：右下角按鈕或 M 鍵打開，選擇記在這台裝置。
 * - 跳字：分數、評語、COMBO ×N、YBSG（彩色抖動字）。
 * - 粒子、彩帶、震動、閃光、畫面中央大字（GOAL! / NEW RECORD! / TIME UP）。
 *
 * 畫面由 <GameFx>（放在 app.vue）負責；這裡只管狀態。全站共用一份。
 * 省電：粒子動畫只在有粒子時才跑，沒有特效時完全不佔 CPU。
 */

import { bgmGesture, bgmSetMuted } from '~/utils/bgm'

export type FxTone = 'good' | 'great' | 'perfect' | 'bad' | 'info' | 'chance' | 'gold'
export type FxAt = Element | { x: number; y: number } | null | undefined
export type SfxName =
  | 'select' | 'click' | 'start' | 'count' | 'go' | 'flip' | 'good' | 'great' | 'perfect'
  | 'bad' | 'chance' | 'warn' | 'win' | 'lose' | 'finish' | 'record' | 'timeup' | 'combo'
  /** 換人：level 1＝換 1P（高音往上）、2＝換 2P（低一點、往下再上），一聽就知道輪到誰 */
  | 'turn'
  /** 不是你的回合／按了沒作用 */
  | 'deny'
  /** 音效剛打開／音效測試：叮叮叮（聽到就代表有聲音） */
  | 'unlock'

export interface FxPop {
  id: number
  text: string
  x: number
  y: number
  tone: FxTone
  size: number
  ybsg: boolean
}
export interface FxBig {
  id: number
  text: string
  sub?: string
  tone: FxTone
  ms: number
}
export interface FxParticle {
  x: number
  y: number
  vx: number
  vy: number
  g: number
  life: number
  max: number
  s: number
  color: string
  spin: number
  rot: number
  confetti: boolean
}

export const FX_COLORS = {
  yellow: '#ffe81a',
  amber: '#ffb000',
  orange: '#ff6a13',
  cyan: '#46f2ff',
  teal: '#2fd3a6',
  red: '#ff4d6d',
  white: '#f4f4ff',
}
export const YBSG_COLORS = [FX_COLORS.yellow, FX_COLORS.cyan, FX_COLORS.amber, FX_COLORS.teal]
const CONFETTI = [FX_COLORS.yellow, FX_COLORS.cyan, FX_COLORS.amber, FX_COLORS.teal, FX_COLORS.orange, '#c78bff']

/** '1'＝玩家打開了聲音；沒有值或 '0' 都是關（預設關） */
const SOUND_KEY = 'arcade.sound'
const MODE_KEY = 'arcade.audioMode'
export type AudioMode = 'web' | 'html'

/* ───────── 共用狀態（模組層級＝全站一份） ───────── */
const state = reactive({
  pops: [] as FxPop[],
  big: null as FxBig | null,
  shake: 0,
  flash: null as { id: number; color: string } | null,
  muted: true,
  /**
   * 瀏覽器規定：頁面要先被「點一下或按一下鍵盤」才能出聲（手把按鍵不算）。
   * false＝還沒解鎖，畫面角落會提示（只用手把玩的機台，開機後請工作人員先點一下畫面）。
   */
  audioReady: false,
  /** 音效開啟／測試的結果（右下角顯示幾秒）；ok＝確定有在播放 */
  audioCheck: null as { id: number; ok: boolean; state: string } | null,
  /** 'web'＝Web Audio 即時合成；'html'＝相容模式（見下方「相容模式」） */
  audioMode: 'web' as AudioMode,
})
/** 粒子不放 reactive（每格都在改，放 reactive 反而慢） */
const particles: FxParticle[] = []
/** <GameFx> 註冊的「有新粒子了，開始畫」 */
let wake: (() => void) | null = null
let uid = 0
let audio: AudioContext | null = null
const combos = new Map<string, { n: number; at: number }>()
let inited = false

/** Safari 舊版只有 webkitAudioContext */
function newAudio(): AudioContext {
  const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
  return new AC()
}

/**
 * 在「使用者操作」的當下把音效打開。
 * Safari 比 Chrome 嚴格（2026-12-09 使用者反映 Safari 沒聲音，點了也沒有）：
 * - pointerdown 不一定被 Safari 當成使用者操作，所以 click／mouseup／keyup／touchend 也都掛上；
 * - 開頁時先建的 AudioContext 是「被擋住」的，Safari 有時 resume() 也叫不醒，
 *   所以在使用者操作當下直接「關掉舊的、重建一個新的」（操作當下建的會直接是播放狀態），
 *   並在同一個事件裡播 1 個取樣的靜音；
 * - Safari 還有 'interrupted' 狀態（切分頁、系統音訊被佔用），一樣會重新叫醒。
 */
let createdByGestureAt = 0
function unlockAudio() {
  bgmGesture() // 背景音樂的播放器也在這時解鎖／開播（utils/bgm.ts）
  if (state.audioMode === 'html') return unlockPool()
  if (audio?.state === 'running') return
  try {
    // 剛在上一個事件（同一次點擊的 pointerdown→click）重建過的就不要再重建，只叫醒
    if (!audio || performance.now() - createdByGestureAt > 1000) {
      const old = audio
      audio = newAudio()
      createdByGestureAt = performance.now()
      watchAudio(audio)
      if (old) void old.close().catch(() => {})
    }
  } catch {
    return
  }
  const a = audio
  try {
    const buf = a.createBuffer(1, 1, 22050)
    const src = a.createBufferSource()
    src.buffer = buf
    src.connect(a.destination)
    src.start(0)
  } catch {}
  void a.resume().catch(() => {})
}

let checkTimer = 0
function showCheck(ok: boolean, st: string, ms: number) {
  window.clearTimeout(checkTimer)
  state.audioCheck = { id: ++uid, ok, state: st }
  checkTimer = window.setTimeout(() => (state.audioCheck = null), ms)
}

/** 開頁時音效是被擋住的 → 之後打開的那一刻要播「叮叮叮」提示 */
let wasLocked = false
function watchAudio(a: AudioContext) {
  const sync = () => {
    if (a !== audio) return // 已經被換掉的舊的不算
    state.audioReady = a.state === 'running'
    if (!state.audioReady) {
      wasLocked = true
      return
    }
    // 一開始被擋住、後來被點開的那一刻：播一段「叮叮叮」並顯示「音效已開啟」，讓工作人員確定有聲音
    if (wasLocked) {
      wasLocked = false
      if (!state.muted) {
        sfx('unlock')
        showCheck(true, a.state, 4000)
      }
    }
  }
  sync()
  a.addEventListener('statechange', sync)
}

/**
 * 音效測試（點右下角黃色提示）：打開音效，最多等 1.5 秒確認真的在播放，
 * 成功就播「叮叮叮」，失敗就把瀏覽器回報的狀態顯示出來方便排查。
 */
export async function testAudio() {
  init()
  if (state.muted) toggleMute(false)
  unlockAudio()
  if (state.audioMode === 'html') {
    const before = state.audioCheck?.id
    const ok = await playClip('sfx:unlock:1', () => synth('unlock', 1), 'event')
    if (!ok) return showCheck(false, 'html 被擋住', 10000)
    state.audioReady = true
    if (!(state.audioCheck?.ok && state.audioCheck.id !== before)) showCheck(true, 'html', 4000)
    return
  }
  const a = audio
  if (!a) return showCheck(false, 'unsupported', 8000)
  const before = state.audioCheck?.id
  const t0 = performance.now()
  while (a.state !== 'running' && performance.now() - t0 < 1500) {
    void a.resume().catch(() => {})
    await new Promise((r) => setTimeout(r, 100))
  }
  if (a.state === 'running') {
    // 等待中若已經被「剛打開」的提示播過叮叮叮，就不重播
    if (!(state.audioCheck?.ok && state.audioCheck.id !== before)) {
      sfx('unlock')
      showCheck(true, a.state, 4000)
    }
  } else {
    showCheck(false, a.state, 10000)
  }
}

const UNLOCK_EVENTS = ['pointerdown', 'pointerup', 'mousedown', 'mouseup', 'click', 'keydown', 'keyup', 'touchstart', 'touchend'] as const

function init() {
  if (inited || typeof window === 'undefined') return
  inited = true
  state.muted = localStorage.getItem(SOUND_KEY) !== '1'
  bgmSetMuted(state.muted)
  state.audioMode = loadAudioMode()
  for (const ev of UNLOCK_EVENTS) window.addEventListener(ev, unlockAudio, { capture: true, passive: true })
  if (state.audioMode === 'html') {
    // 相容模式：先把所有音效合成好；試著直接解鎖（瀏覽器允許自動播放的話就不用點）
    prerenderAll()
    unlockPool()
    return
  }
  prerenderAll()
  try {
    // 先建好：瀏覽器允許自動播放（例如 Chrome 開了自動播放參數）就直接能用；
    // 被擋住的話，一有點擊／按鍵就重建（見 unlockAudio）
    audio = newAudio()
    watchAudio(audio)
  } catch {
    state.audioReady = true // 不支援音效就不提示
  }
}

/* ───────── 音效 ───────── */
/**
 * 所有音效都是程式合成（方波／三角波），不用音檔。
 *
 * 2026-12-09 起每個音效都先「離線合成」成一段聲音，再播放：
 * 1. 音量分三級、自動對齊（使用者反映大小聲落差大，實測差 17 dB）：
 *    ui＝選框／按鈕等日常操作（小）、hit＝遊戲回饋（中）、event＝勝利／新紀錄等大事件（大）。
 *    每個音效合成後量「最響的 0.05 秒」音量，縮放到該級的目標音量。
 * 2. 播放方式兩種（音色、音量完全一樣）：
 *    - web：Web Audio 直接播合成好的聲音（Chrome 等，幾乎沒有延遲）。
 *    - html（相容模式）：使用者的 Safari 上 Web Audio 沒聲音、一般 <audio> 可以，
 *      所以轉成 WAV 用 <audio> 播。每個音效有自己預先載好的播放器，按下就播，不用臨時換檔（減少延遲）。
 *    Safari 預設用相容模式；可以在 /sound 切換（每台電腦各自記住）。
 */
export type SfxTier = 'ui' | 'hit' | 'event'
/**
 * 各級目標音量（最響 0.05 秒的 RMS）。相鄰兩級差約 5 dB。
 * 2026-12-09 加背景音樂後整體抬高約 5.5 dB（原本 0.03／0.055／0.095），
 * 以音樂的播放響度（utils/bgm.ts 的 BGM_TARGET_RMS＝0.05，約 -26 dBFS）為基準：
 * 操作 -25 dBFS（略高於音樂）、回饋 -20（高 6 dB）、大事件 -16（高 10 dB）。
 */
const TIER_RMS: Record<SfxTier, number> = { ui: 0.056, hit: 0.1, event: 0.16 }

let renderCtx: BaseAudioContext | null = null

function isSafari() {
  const ua = navigator.userAgent
  return /Safari\//.test(ua) && !/Chrome|Chromium|CriOS|Edg|OPR|Firefox|FxiOS|Claude/.test(ua)
}
function loadAudioMode(): AudioMode {
  const v = localStorage.getItem(MODE_KEY)
  if (v === 'web' || v === 'html') return v
  return isSafari() ? 'html' : 'web'
}
/** /sound 頁用：切換播放方式（重新整理後生效） */
export function setAudioMode(m: AudioMode | null) {
  if (m) localStorage.setItem(MODE_KEY, m)
  else localStorage.removeItem(MODE_KEY)
}

function ctx(): AudioContext | null {
  if (state.muted || state.audioMode === 'html') return null
  try {
    if (!audio) {
      audio = newAudio()
      watchAudio(audio)
    }
    if (audio.state !== 'running') void audio.resume().catch(() => {})
    return audio
  } catch {
    return null
  }
}

/** 合成目標：正在離線合成時是離線的 context，否則是即時的（離線合成失敗時的備案） */
function target(): BaseAudioContext | null {
  return renderCtx ?? ctx()
}

/* ── 離線合成＋音量對齊 ── */
const RATE = 22050

interface Clip {
  buf: AudioBuffer
  url: string
  /** 相容模式：這個音效專用的播放器（第一次播放時才建立，只建用得到的） */
  el: HTMLAudioElement | null
}
const clips = new Map<string, Promise<Clip | null>>()

const OAC = () => window.OfflineAudioContext ?? (window as unknown as { webkitOfflineAudioContext: typeof OfflineAudioContext }).webkitOfflineAudioContext

/** 最響的 0.05 秒 RMS（短音效會因為前後是靜音而量得比較小，對齊後就會被補大聲，符合耳朵的感覺） */
function loudness(d: Float32Array): number {
  const w = Math.round(RATE * 0.05)
  let sum = 0
  let max = 0
  for (let i = 0; i < d.length; i++) {
    sum += d[i]! * d[i]!
    if (i >= w) sum -= d[i - w]! * d[i - w]!
    if (sum > max) max = sum
  }
  return Math.sqrt(max / w)
}

function normalize(buf: AudioBuffer, tier: SfxTier) {
  const d = buf.getChannelData(0)
  const l = loudness(d)
  if (l <= 1e-6) return
  let g = Math.min(16, Math.max(0.1, TIER_RMS[tier] / l))
  let peak = 0
  for (let i = 0; i < d.length; i++) peak = Math.max(peak, Math.abs(d[i]!))
  if (peak * g > 0.95) g = 0.95 / peak
  for (let i = 0; i < d.length; i++) d[i] = d[i]! * g
}

function toWav(buf: AudioBuffer): Blob {
  const d = buf.getChannelData(0)
  let n = d.length
  while (n > 1 && Math.abs(d[n - 1]!) < 1e-4) n--
  n = Math.min(d.length, n + Math.round(RATE * 0.02))
  const ab = new ArrayBuffer(44 + n * 2)
  const v = new DataView(ab)
  const w = (o: number, str: string) => [...str].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, buf.sampleRate, true); v.setUint32(28, buf.sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.max(-1, Math.min(1, d[i]!)) * 0x7fff, true)
  return new Blob([ab], { type: 'audio/wav' })
}

function render(key: string, recipe: () => void, tier: SfxTier): Promise<Clip | null> {
  let p = clips.get(key)
  if (p) return p
  p = (async () => {
    // 最長的音效（新紀錄）約 1.2 秒
    const off = new (OAC())(1, Math.round(RATE * 1.5), RATE)
    renderCtx = off
    try {
      recipe()
    } finally {
      renderCtx = null
    }
    const buf = await off.startRendering()
    normalize(buf, tier)
    const clip: Clip = { buf, url: '', el: null }
    if (state.audioMode === 'html') clip.url = URL.createObjectURL(toWav(buf))
    return clip
  })().catch(() => null)
  clips.set(key, p)
  // 隨機音高（頒獎滾動）會一直產生新的，留最近 300 個就好
  if (clips.size > 300) {
    const [oldKey, oldP] = clips.entries().next().value as [string, Promise<Clip | null>]
    clips.delete(oldKey)
    void oldP.then((c) => c?.url && setTimeout(() => URL.revokeObjectURL(c.url), 3000))
  }
  return p
}

/* ── 相容模式的播放器 ──
 * Safari 規定：<audio> 要在使用者操作當下 play() 過一次，之後才能自由播。
 * - 4 個共用播放器：第一次點擊／按鍵時解鎖，換檔播放（一定播得出來，但要臨時載入，略慢）。
 * - 每個音效第一次播放時建一個專用播放器（已載好，之後按下就響）；
 *   如果瀏覽器不讓它播，這次先用共用的，下一次使用者操作時再解鎖它。
 * 2026-12-09 修卡頓：原本一開頁就替每個音效建 2 個播放器（約 70 個），
 * Safari 的播放器很吃資源，而且沒解鎖成功時每次按鍵都會全部重試一次。現在只建用得到的，解鎖也不重複做。 */
const POOL_SIZE = 4
const pool: HTMLAudioElement[] = []
const unlocked = new WeakSet<HTMLAudioElement>()
/** 正在解鎖中（避免同一次點擊的多個事件重複 play） */
const unlocking = new WeakSet<HTMLAudioElement>()
/** 還沒解鎖、等下一次使用者操作的專用播放器 */
const waitUnlock = new Set<HTMLAudioElement>()
let poolNext = 0
let silentUrl = ''

function ensurePool() {
  if (pool.length) return
  for (let i = 0; i < POOL_SIZE; i++) {
    const el = new Audio()
    el.preload = 'auto'
    pool.push(el)
  }
  const n = Math.round(RATE * 0.05)
  silentUrl = URL.createObjectURL(toWav(new (OAC())(1, n, RATE).createBuffer(1, n, RATE)))
}

function htmlReady() {
  if (state.audioReady) return
  state.audioReady = true
  if (wasLocked) {
    wasLocked = false
    if (!state.muted) {
      sfx('unlock')
      showCheck(true, 'html', 4000)
    }
  }
}

function unlockEl(el: HTMLAudioElement, silentSrc: boolean) {
  if (unlocked.has(el) || unlocking.has(el)) return
  unlocking.add(el)
  if (silentSrc) el.src = silentUrl
  el.volume = 0
  el.play()
    .then(() => {
      el.pause()
      el.currentTime = 0
      unlocked.add(el)
      waitUnlock.delete(el)
      htmlReady()
    })
    .catch(() => {
      wasLocked = true
    })
    .finally(() => {
      el.volume = 1
      unlocking.delete(el)
    })
}

let poolAllUnlocked = false
function unlockPool() {
  // 全部都解鎖了就什麼都不做（每次按鍵都會呼叫，要很省）
  if (poolAllUnlocked && !waitUnlock.size) return
  try {
    ensurePool()
  } catch {
    state.audioReady = true // 不支援就不提示
    return
  }
  if (!poolAllUnlocked) {
    for (const el of pool) unlockEl(el, true)
    poolAllUnlocked = pool.every((el) => unlocked.has(el))
  }
  for (const el of waitUnlock) unlockEl(el, false)
}

async function playOn(el: HTMLAudioElement): Promise<boolean> {
  el.currentTime = 0
  el.volume = 1
  await el.play()
  unlocked.add(el)
  waitUnlock.delete(el)
  htmlReady()
  return true
}

async function playHtml(clip: Clip): Promise<boolean> {
  if (!clip.el) {
    clip.el = new Audio(clip.url)
    clip.el.preload = 'auto'
  }
  const own = clip.el
  // 專用播放器閒著就用它（已載好，最快）
  if (own.paused || own.ended) {
    try {
      return await playOn(own)
    } catch {
      if (!unlocked.has(own)) waitUnlock.add(own)
    }
  }
  // 專用的正在播（快速連發）或被擋：用共用播放器換檔播
  ensurePool()
  let el = pool[poolNext++ % POOL_SIZE]!
  for (let i = 0; i < POOL_SIZE && !unlocked.has(el); i++) el = pool[poolNext++ % POOL_SIZE]!
  el.pause()
  el.src = clip.url
  try {
    return await playOn(el)
  } catch {
    if (state.audioReady) {
      state.audioReady = false // 被擋住了：再顯示「點一下開音效」
      wasLocked = true
    }
    return false
  }
}

function playWeb(clip: Clip): boolean {
  const a = ctx()
  // 還沒解鎖就不排隊（否則一解鎖會一次爆出一堆聲音）
  if (!a || a.state !== 'running') return false
  try {
    const src = a.createBufferSource()
    src.buffer = clip.buf
    src.connect(a.destination)
    src.start()
    return true
  } catch {
    return false
  }
}

/** 播一個音效；回傳是否真的播出去了 */
async function playClip(key: string, recipe: () => void, tier: SfxTier): Promise<boolean> {
  if (state.muted) return false
  const clip = await render(key, recipe, tier)
  if (!clip) {
    // 離線合成失敗（很舊的瀏覽器）：web 模式退回即時合成
    if (state.audioMode === 'web') {
      recipe()
      return true
    }
    return false
  }
  return state.audioMode === 'html' ? playHtml(clip) : playWeb(clip)
}

function play(key: string, recipe: () => void, tier: SfxTier) {
  if (state.muted) return
  void playClip(key, recipe, tier)
}

/**
 * 單音；delay 秒後開始（給各遊戲直接用）。
 * 音量級別：vol ≤ 0.03 的（新方塊、點連結、頒獎滾動）算日常操作 ui，其餘算遊戲回饋 hit。
 */
export function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.045, delay = 0) {
  const f = Math.round(freq)
  // 筆電喇叭 200Hz 以下幾乎出不來：太低的單音自動升八度
  const ff = f < 200 ? f * 2 : f
  play(`tone:${ff}:${dur}:${type}:${vol}:${delay}`, () => rawTone(ff, dur, type, vol, delay), vol <= 0.03 ? 'ui' : 'hit')
}

function rawTone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.045, delay = 0) {
  const a = target()
  if (!a) return
  try {
    const t0 = a.currentTime + delay
    const o = a.createOscillator()
    const g = a.createGain()
    o.type = type
    o.frequency.setValueAtTime(freq, t0)
    g.gain.setValueAtTime(0.0001, a.currentTime)
    g.gain.setValueAtTime(vol, t0)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g).connect(a.destination)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  } catch {}
}

/** 滑音（頻率從 f1 滑到 f2） */
function slide(f1: number, f2: number, dur: number, type: OscillatorType = 'square', vol = 0.04, delay = 0) {
  const a = target()
  if (!a) return
  try {
    const t0 = a.currentTime + delay
    const o = a.createOscillator()
    const g = a.createGain()
    o.type = type
    o.frequency.setValueAtTime(f1, t0)
    o.frequency.exponentialRampToValueAtTime(f2, t0 + dur)
    g.gain.setValueAtTime(0.0001, a.currentTime)
    g.gain.setValueAtTime(vol, t0)
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + dur)
    o.connect(g).connect(a.destination)
    o.start(t0)
    o.stop(t0 + dur + 0.02)
  } catch {}
}

const arp = (notes: number[], step: number, dur: number, type: OscillatorType = 'square', vol = 0.04) =>
  notes.forEach((f, i) => rawTone(f, dur, type, vol, i * step))

/** 半音 → 頻率（以 C5 = 523.25 為 0） */
const note = (semi: number) => 523.25 * 2 ** (semi / 12)

const ALL_SFX: SfxName[] = ['select', 'click', 'start', 'count', 'go', 'flip', 'good', 'great', 'perfect', 'bad', 'chance', 'warn', 'win', 'lose', 'finish', 'record', 'timeup', 'combo', 'turn', 'deny', 'unlock']

/** level 只有 turn（1/2）和 combo（1–10）會影響聲音 */
const levelKey = (name: SfxName, level: number) => (name === 'turn' ? (level === 2 ? 2 : 1) : name === 'combo' ? Math.min(Math.max(level, 1), 10) : 1)

/** 每個音效的音量級別 */
const SFX_TIER: Record<SfxName, SfxTier> = {
  select: 'ui', click: 'ui',
  start: 'hit', count: 'hit', go: 'hit', flip: 'hit', good: 'hit', great: 'hit', bad: 'hit',
  warn: 'hit', combo: 'hit', turn: 'hit', deny: 'hit',
  perfect: 'event', chance: 'event', win: 'event', lose: 'event', finish: 'event', record: 'event', timeup: 'event', unlock: 'event',
}

/** 開頁就先把所有音效合成好，第一次播放不會慢半拍。一次合成一個、中間讓出時間，不卡畫面 */
function prerenderAll() {
  const jobs: [SfxName, number][] = []
  for (const n of ALL_SFX) {
    const lv = n === 'turn' ? [1, 2] : n === 'combo' ? [1, 2, 3, 4, 5, 6, 7, 8, 9, 10] : [1]
    for (const l of lv) jobs.push([n, l])
  }
  const next = () => {
    const j = jobs.shift()
    if (!j) return
    const [n, l] = j
    void render(`sfx:${n}:${l}`, () => synth(n, l), SFX_TIER[n]).finally(() => window.setTimeout(next, 16))
  }
  window.setTimeout(next, 300)
}

export function sfx(name: SfxName, level = 1) {
  const l = levelKey(name, level)
  play(`sfx:${name}:${l}`, () => synth(name, l), SFX_TIER[name])
}

/**
 * 各音效的配方。2026-12-09：筆電／螢幕喇叭 200Hz 以下幾乎出不來，
 * 原本太低的（deny 131Hz、bad 196→147Hz 三角波、lose 三角波、timeup 滑到 110Hz）都往上移或改方波（泛音多、聽得到）。
 */
function synth(name: SfxName, level: number) {
  switch (name) {
    case 'select': return rawTone(988, 0.035, 'square', 0.022)
    case 'turn':
      return level === 2
        ? arp([note(7), note(0), note(7), note(12)], 0.075, 0.1, 'triangle', 0.075)
        : arp([note(12), note(16), note(19), note(24)], 0.075, 0.1, 'square', 0.04)
    case 'deny': return rawTone(262, 0.09, 'square', 0.03)
    case 'unlock': return arp([note(0), note(7), note(12), note(19)], 0.09, 0.14, 'square', 0.06)
    case 'click': return rawTone(660, 0.03, 'square', 0.02)
    case 'flip': return slide(420, 820, 0.06, 'triangle', 0.05)
    case 'start': return arp([note(0), note(4), note(7), note(12)], 0.06, 0.1)
    case 'count': return rawTone(660, 0.08)
    case 'go': return arp([note(7), note(19)], 0.07, 0.18)
    case 'good': return arp([note(7), note(12)], 0.06, 0.08)
    case 'great': return arp([note(4), note(7), note(12)], 0.05, 0.09)
    case 'perfect':
      arp([note(0), note(4), note(7), note(12), note(16), note(19), note(24)], 0.035, 0.09, 'square', 0.035)
      return arp([note(24), note(28), note(31)], 0.05, 0.12, 'triangle', 0.03)
    case 'combo': {
      // 連擊越多音越高
      const b = Math.min(level, 10) * 2
      return arp([note(b), note(b + 4), note(b + 7)], 0.04, 0.07, 'square', 0.035)
    }
    case 'bad':
      rawTone(330, 0.1, 'square', 0.04)
      return rawTone(247, 0.16, 'square', 0.04, 0.09)
    case 'chance':
      return arp([note(12), note(7), note(12), note(7), note(16)], 0.06, 0.06, 'square', 0.035)
    case 'warn': return rawTone(880, 0.06, 'square', 0.03)
    case 'win':
      arp([note(0), note(4), note(7)], 0.09, 0.1)
      return rawTone(note(12), 0.45, 'square', 0.045, 0.3)
    case 'finish': return arp([note(0), note(7), note(12)], 0.09, 0.14)
    case 'lose': return arp([note(-5), note(-8), note(-12), note(-17)], 0.14, 0.18, 'square', 0.04)
    case 'timeup':
      return slide(880, 220, 0.6, 'sawtooth', 0.035)
    case 'record':
      arp([note(0), note(4), note(7), note(12), note(7), note(12), note(16)], 0.08, 0.11)
      return rawTone(note(24), 0.6, 'square', 0.04, 0.6)
  }
}

/* ───────── 位置 ───────── */
function pointOf(at: FxAt): { x: number; y: number } {
  if (at && 'getBoundingClientRect' in at) {
    const r = at.getBoundingClientRect()
    return { x: r.left + r.width / 2, y: r.top + r.height / 2 }
  }
  if (at && 'x' in at) return at
  return { x: window.innerWidth / 2, y: window.innerHeight * 0.42 }
}

/* ───────── 視覺 ───────── */
/**
 * 通用版特效減量（2026-12-14 使用者：以遊戲順暢優先）：
 * 粒子、彩帶只留約三分之一；不震畫面、不閃全畫面；慶祝大字縮短。
 * 想調回活動版的熱鬧程度：FX_AMOUNT 改 1、FX_SHAKE／FX_FLASH 改 true。
 */
const FX_AMOUNT = 0.35
const FX_SHAKE = false
const FX_FLASH = false
const amount = (n: number) => Math.max(0, Math.round(n * FX_AMOUNT))
function pop(text: string, at?: FxAt, opts: { tone?: FxTone; size?: number } = {}) {
  init()
  const p = pointOf(at)
  const item: FxPop = {
    id: ++uid,
    text,
    x: p.x,
    y: p.y,
    tone: opts.tone ?? 'good',
    size: opts.size ?? 36,
    ybsg: text.startsWith('YBSG'),
  }
  state.pops.push(item)
  window.setTimeout(() => {
    const i = state.pops.indexOf(item)
    if (i >= 0) state.pops.splice(i, 1)
  }, item.ybsg ? 1400 : 1000)
}

function burst(at?: FxAt, opts: { count?: number; colors?: string[]; speed?: number } = {}) {
  const p = pointOf(at)
  const colors = opts.colors ?? [FX_COLORS.yellow, FX_COLORS.cyan]
  const sp = opts.speed ?? 1
  for (let i = 0; i < amount(opts.count ?? 16); i++) {
    const a = Math.random() * Math.PI * 2
    const v = (90 + Math.random() * 220) * sp
    particles.push({
      x: p.x,
      y: p.y,
      vx: Math.cos(a) * v,
      vy: Math.sin(a) * v - 120 * sp,
      g: 520,
      life: 0.55 + Math.random() * 0.35,
      max: 0.9,
      s: 4 + Math.random() * 5,
      color: colors[i % colors.length]!,
      spin: 0,
      rot: 0,
      confetti: false,
    })
  }
  wake?.()
}

function confetti(count = 140) {
  const w = window.innerWidth
  for (let i = 0; i < amount(count); i++) {
    particles.push({
      x: Math.random() * w,
      y: -20 - Math.random() * window.innerHeight * 0.5,
      vx: (Math.random() - 0.5) * 120,
      vy: 120 + Math.random() * 220,
      g: 60,
      life: 3 + Math.random() * 1.5,
      max: 4.5,
      s: 7 + Math.random() * 7,
      color: CONFETTI[i % CONFETTI.length]!,
      spin: (Math.random() - 0.5) * 14,
      rot: Math.random() * Math.PI,
      confetti: true,
    })
  }
  wake?.()
}

function shake(level: 1 | 2 = 1) {
  if (!FX_SHAKE) return
  state.shake = 0
  requestAnimationFrame(() => (state.shake = level))
}

function flash(color: string = FX_COLORS.white) {
  if (!FX_FLASH) return
  state.flash = { id: ++uid, color }
}

function big(text: string, opts: { sub?: string; tone?: FxTone; ms?: number } = {}) {
  init()
  const item: FxBig = { id: ++uid, text, sub: opts.sub, tone: opts.tone ?? 'gold', ms: opts.ms ?? 1800 }
  state.big = item
  window.setTimeout(() => {
    // 比 id（state 是 reactive，裡面拿到的是代理物件，不能直接跟 item 比）
    if (state.big?.id === item.id) state.big = null
  }, item.ms)
}

/* ───────── 組合招式 ───────── */

/** 答對／成功一次：累加連擊，2 連以上跳 COMBO ×N。key 用來分開 1P／2P。回傳目前連擊數 */
function hit(at?: FxAt, opts: { key?: string; label?: string; tone?: FxTone } = {}): number {
  const key = opts.key ?? 'p1'
  const c = combos.get(key) ?? { n: 0, at: 0 }
  c.n += 1
  c.at = Date.now()
  combos.set(key, c)
  const p = pointOf(at)
  if (opts.label) pop(opts.label, p, { tone: opts.tone ?? 'good' })
  if (c.n >= 2) {
    window.setTimeout(() => pop(`COMBO ×${c.n}`, { x: p.x, y: p.y + 46 }, { tone: c.n >= 4 ? 'perfect' : 'great', size: Math.min(30 + c.n * 3, 52) }), 120)
    sfx('combo', c.n)
    burst(p, { count: 10 + c.n * 4, colors: c.n >= 4 ? YBSG_COLORS : undefined })
    if (c.n >= 5) shake(1)
  } else {
    sfx('good')
    burst(p, { count: 10 })
  }
  return c.n
}

/** 失手：連擊歸零、小震動 */
function miss(at?: FxAt, opts: { key?: string; label?: string; quiet?: boolean } = {}) {
  const key = opts.key ?? 'p1'
  const had = combos.get(key)?.n ?? 0
  combos.set(key, { n: 0, at: Date.now() })
  if (opts.label) pop(opts.label, at, { tone: 'bad', size: 30 })
  if (!opts.quiet) {
    sfx('bad')
    shake(1)
  }
  if (had >= 3) window.setTimeout(() => pop('COMBO BREAK', at, { tone: 'bad', size: 26 }), 100)
}

function resetCombo(key?: string) {
  if (key) combos.delete(key)
  else combos.clear()
}

function comboOf(key = 'p1') {
  return combos.get(key)?.n ?? 0
}

/** 神操作：彩色抖動的 YBSG＋大爆炸 */
/** opts.flash＝false：不閃全畫面黃光（通靈之王秒答很常見，2026-12-09 使用者反映閃得刺眼） */
function ybsg(at?: FxAt, sub?: string, opts: { flash?: boolean } = {}) {
  const p = pointOf(at)
  pop('YBSG', p, { tone: 'perfect', size: 56 })
  if (sub) window.setTimeout(() => pop(sub, { x: p.x, y: p.y + 54 }, { tone: 'great', size: 24 }), 150)
  burst(p, { count: 36, colors: YBSG_COLORS, speed: 1.3 })
  if (opts.flash !== false) flash('rgba(255, 232, 26, 0.35)')
  sfx('perfect')
}

/** 結束時的慶祝（勝利／完成） */
function celebrate(text = 'FINISH!', opts: { sub?: string; win?: boolean } = {}) {
  big(text, { sub: opts.sub, tone: 'gold', ms: 1300 })
  confetti(opts.win === false ? 60 : 150)
  sfx(opts.win === false ? 'finish' : 'win')
}

/** inline：結算面板上已經有 NEW RECORD 章，就不再蓋一條中央大字（不擋成績） */
function newRecord(sub?: string, opts: { inline?: boolean } = {}) {
  if (!opts.inline) big('NEW RECORD!', { sub, tone: 'perfect', ms: 1600 })
  confetti(220)
  flash('rgba(70, 242, 255, 0.3)')
  sfx('record')
}

function timeUp(sub?: string) {
  big('TIME UP', { sub, tone: 'bad', ms: 1300 })
  flash('rgba(255, 77, 109, 0.35)')
  shake(2)
  sfx('timeup')
}

function toggleMute(v?: boolean) {
  init()
  state.muted = v ?? !state.muted
  localStorage.setItem(SOUND_KEY, state.muted ? '0' : '1')
  bgmSetMuted(state.muted)
  if (!state.muted) sfx('unlock')
}

/** 音效診斷頁（/sound）用：目前全站 AudioContext 的狀態 */
export function audioInfo() {
  init()
  const a = audio
  if (state.audioMode === 'html' || !a) {
    return { mode: state.audioMode, state: state.audioMode === 'html' ? (state.audioReady ? 'html 已解鎖' : 'html 還沒解鎖') : '沒有建立', sampleRate: RATE, currentTime: null as number | null, baseLatency: null }
  }
  return { mode: state.audioMode, state: a.state as string, sampleRate: a.sampleRate, currentTime: a.currentTime as number | null, baseLatency: a.baseLatency ?? null }
}

/** 檢查用：每個音效合成後的實際音量（dBFS，最響 0.05 秒）。在 console 呼叫 */
export async function _sfxLevels() {
  const out: Record<string, number> = {}
  for (const n of ALL_SFX) {
    const c = await render(`sfx:${n}:1`, () => synth(n, 1), SFX_TIER[n])
    if (c) out[`${SFX_TIER[n]} ${n}`] = Math.round(20 * Math.log10(loudness(c.buf.getChannelData(0))) * 10) / 10
  }
  return out
}

/** <GameFx> 用 */
export function _fxRuntime() {
  return {
    state,
    particles,
    setWake(fn: (() => void) | null) {
      wake = fn
    },
    init,
  }
}

export function useGameFx() {
  init()
  return {
    state: readonly(state),
    sfx,
    tone,
    pop,
    burst,
    confetti,
    shake,
    flash,
    big,
    hit,
    miss,
    resetCombo,
    comboOf,
    ybsg,
    celebrate,
    newRecord,
    timeUp,
    toggleMute,
    testAudio,
  }
}
