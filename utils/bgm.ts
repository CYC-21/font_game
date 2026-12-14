/**
 * 背景音樂（BGM）
 *
 * 2026-12-09 加入。四個遊戲各配一首（使用者指定，見 BGM/工人智慧.md）：
 * - 音樂檔原封不動（public/bgm/ 是原檔複製、只改檔名；sha1 與原檔相同），不剪、不轉檔、不改音量。
 * - 循環播放（<audio loop>）。
 * - 音量只在「播放時」調：每首的播放音量依實測響度換算，讓四首聽起來一樣大，
 *   音效（useGameFx 的 TIER_RMS）再以這個音樂音量為基準，抬高到壓得過音樂。
 * - 每個遊戲畫面底部顯示 credit（<BgmCredit>）。
 *
 * Safari 規定 <audio> 要在使用者操作當下 play() 過一次才能出聲：
 * 第一次點擊／按鍵時先用「無聲檔」解鎖這個播放器，之後換成音樂檔就能直接播（手把操作也行）。
 * 如果進遊戲時還沒解鎖，下一次點擊／按鍵就會開始播。
 */

// 音樂檔放在 assets/bgm/，由打包工具給網址（網站放在子路徑時也找得到）
import zuziMp3 from '~/assets/bgm/zuzi.mp3?url'
import matchMp3 from '~/assets/bgm/match.mp3?url'
import bingoMp3 from '~/assets/bgm/bingo.mp3?url'
import wikiMp3 from '~/assets/bgm/wiki.mp3?url'

export type BgmId = 'zuzi' | 'match' | 'bingo' | 'wiki'

export interface BgmTrack {
  src: string
  artist: string
  title: string
  /** 畫面上顯示的 credit */
  credit: string
  /** 整首平均響度（RMS，0–1）。2026-12-09 用 afconvert 解碼量測 */
  rms: number
  /**
   * 額外加大（倍數，預設 1）。2026-12-09 使用者試聽：字力測驗、通靈之王的曲子偏低音，
   * 平均響度一樣時聽起來比較小聲（低音在筆電／小喇叭出不太來），各加大 1.6 倍（約 +4 dB）。
   */
  boost?: number
}

export const BGM_TRACKS: Record<BgmId, BgmTrack> = {
  zuzi: {
    src: zuziMp3,
    artist: 'Eric Skiff',
    title: 'A Night Of Dizzy Spells',
    // 作者要求的格式：Music: Eric Skiff - 曲名 - Available at http://EricSkiff.com/music
    credit: 'Music: Eric Skiff - A Night Of Dizzy Spells - Available at http://EricSkiff.com/music',
    rms: 0.1723, // -15.3 dBFS
  },
  match: {
    src: matchMp3,
    artist: 'Jeremy Blake',
    title: 'Powerup!',
    credit: 'Music: Jeremy Blake - Powerup!',
    rms: 0.1936, // -14.3 dBFS
    boost: 1.6,
  },
  // 九宮格（字體 X 光）：沿用活動版通靈之王的曲子
  bingo: {
    src: bingoMp3,
    artist: 'Kubbi',
    title: 'Digestive biscuit',
    credit: 'Music: Kubbi - Digestive biscuit',
    rms: 0.4511, // -6.9 dBFS（四首裡最大聲，播放音量會調最小）
    boost: 1.6,
  },
  wiki: {
    src: wikiMp3,
    artist: 'Joshua McLean',
    title: 'Mountain Trials',
    credit: 'Music: Joshua McLean - Mountain Trials',
    rms: 0.2155, // -13.3 dBFS
  },
}

/**
 * 音樂播放時的目標平均響度（-26 dBFS）。
 * 音效三級（useGameFx 的 TIER_RMS）比它高：操作 +1 dB、回饋 +6 dB、大事件 +10 dB。
 */
export const BGM_TARGET_RMS = 0.05

/** 每台電腦的音樂大小（/sound 可調），乘在上面的標準音量上 */
const LEVEL_KEY = 'arcade.bgmLevel'
export const BGM_LEVELS = [
  { v: 0, label: '關' },
  { v: 0.6, label: '小' },
  { v: 1, label: '標準' },
  { v: 1.5, label: '大' },
] as const

export const bgmState = reactive({
  /** 目前畫面要的曲子（null＝這個畫面沒有音樂） */
  id: null as BgmId | null,
  /** 真的在播（被瀏覽器擋住時是 false） */
  playing: false,
  level: 1,
})

let el: HTMLAudioElement | null = null
let muted = true // 預設關，useGameFx 初始化時依這台裝置的選擇改
let blessed = false
let blessing = false
let fadeTimer = 0
let silentUrl = ''
let inited = false

function init() {
  if (inited || typeof window === 'undefined') return
  inited = true
  const v = Number(localStorage.getItem(LEVEL_KEY))
  if (BGM_LEVELS.some((l) => l.v === v) && localStorage.getItem(LEVEL_KEY) !== null) bgmState.level = v
}

function player(): HTMLAudioElement {
  if (!el) {
    el = new Audio()
    el.loop = true
    el.preload = 'auto'
    el.addEventListener('playing', () => (bgmState.playing = el!.dataset.kind === 'music'))
    el.addEventListener('pause', () => (bgmState.playing = false))
  }
  return el
}

/** 0.05 秒的無聲 WAV（解鎖用） */
function silent(): string {
  if (silentUrl) return silentUrl
  const n = 1103
  const ab = new ArrayBuffer(44 + n * 2)
  const v = new DataView(ab)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, 22050, true); v.setUint32(28, 44100, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, n * 2, true)
  silentUrl = URL.createObjectURL(new Blob([ab], { type: 'audio/wav' }))
  return silentUrl
}

/** 這首曲子現在該有的播放音量（0–1） */
export function bgmVolume(id: BgmId, level = bgmState.level): number {
  const t = BGM_TRACKS[id]
  return Math.min(1, (BGM_TARGET_RMS / t.rms) * (t.boost ?? 1) * level)
}

function fadeTo(to: number, ms: number, done?: () => void) {
  const a = player()
  clearInterval(fadeTimer)
  const from = a.volume
  const steps = Math.max(1, Math.round(ms / 40))
  let i = 0
  fadeTimer = window.setInterval(() => {
    i++
    a.volume = Math.max(0, Math.min(1, from + ((to - from) * i) / steps))
    if (i >= steps) {
      clearInterval(fadeTimer)
      done?.()
    }
  }, 40)
}

function start() {
  const id = bgmState.id
  if (!id || muted || bgmState.level === 0) return
  const a = player()
  const t = BGM_TRACKS[id]
  if (a.dataset.track !== id) {
    a.pause()
    a.dataset.kind = 'music'
    a.dataset.track = id
    a.src = t.src
    a.volume = 0
  } else if (!a.paused) {
    // 同一首、正在淡出：拉回來就好，不重播
    fadeTo(bgmVolume(id), 300)
    return
  }
  a.dataset.kind = 'music'
  a.play()
    .then(() => {
      blessed = true
      fadeTo(bgmVolume(id), 600)
    })
    .catch(() => {
      // 被瀏覽器擋住：等下一次點擊／按鍵（bgmGesture）
    })
}

function stop(ms = 400) {
  if (!el || el.paused) return
  const a = el
  fadeTo(0, ms, () => {
    if (!bgmState.id || muted || bgmState.level === 0) a.pause()
  })
}

/** 每次點擊／按鍵都會呼叫（useGameFx 的解鎖流程），要很省 */
export function bgmGesture() {
  init()
  if (typeof window === 'undefined') return
  if (bgmState.id && !muted && bgmState.level > 0) {
    if (!el || el.paused) start()
    return
  }
  if (blessed || blessing) return
  // 這個畫面沒音樂：先用無聲檔把播放器解鎖，之後進遊戲就能直接播
  const a = player()
  blessing = true
  a.dataset.kind = 'silent'
  a.dataset.track = ''
  a.src = silent()
  a.volume = 0
  a.play()
    .then(() => {
      blessed = true
      if (a.dataset.kind === 'silent') a.pause()
    })
    .catch(() => {})
    .finally(() => (blessing = false))
}

/** 遊戲頁呼叫：進畫面開始播、離開淡出 */
export function setBgm(id: BgmId | null) {
  init()
  if (typeof window === 'undefined') return
  bgmState.id = id
  if (id) start()
  else stop()
}

/** 全站聲音開關（右下角按鈕／M 鍵，預設關）跟著停／開 */
export function bgmSetMuted(m: boolean) {
  muted = m
  if (typeof window === 'undefined') return
  if (m) stop(200)
  else if (bgmState.id) start()
}

export function setBgmLevel(v: number) {
  init()
  bgmState.level = v
  localStorage.setItem(LEVEL_KEY, String(v))
  if (!bgmState.id) return
  if (v === 0) stop(200)
  else if (el && !el.paused && el.dataset.kind === 'music') fadeTo(bgmVolume(bgmState.id), 200)
  else start()
}

/** 遊戲頁用：這個畫面播哪首 */
export function useBgm(id: BgmId) {
  onMounted(() => setBgm(id))
  onBeforeUnmount(() => {
    if (bgmState.id === id) setBgm(null)
  })
}
