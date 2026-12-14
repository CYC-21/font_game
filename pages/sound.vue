<script setup lang="ts">
import { audioInfo, setAudioMode, sfx, testAudio, tone, type AudioMode } from '~/composables/useGameFx'
import { BGM_LEVELS, BGM_TRACKS, bgmState, bgmVolume, setBgm, setBgmLevel, type BgmId } from '~/utils/bgm'

/**
 * 音效診斷（2026-12-09，Safari 點了還是沒聲音時用）。
 * 三種方式各試一次，就知道問題卡在哪一層：
 * A. 全站音效（遊戲實際用的那一組）
 * B. 當場新建一組 Web Audio 播嗶聲（排除「開頁時建的那組被擋住」）
 * C. 用一般的 <audio> 播嗶聲（完全不用 Web Audio）
 */
useHead({ title: '音效測試｜電字遊樂場' })

const info = ref<ReturnType<typeof audioInfo>>(null)
const ticking = ref<boolean | null>(null)
const ua = ref('')
const log = ref<string[]>([])
let lastTime = -1
let timer = 0

function add(s: string) {
  const t = new Date().toLocaleTimeString('zh-TW', { hour12: false })
  log.value = [`${t}　${s}`, ...log.value].slice(0, 30)
}

function poll() {
  info.value = audioInfo()
  const ct = info.value?.currentTime ?? -1
  ticking.value = lastTime < 0 ? null : ct > lastTime
  lastTime = ct
}

/**
 * 所有用到的音效（2026-12-09 盤點，和使用者討論怎麼配用）。
 * tier：音量級別（2026-12-09 起自動對齊）。調整前實測最大最小差 17 dB。
 */
interface SoundItem { id: string; name: string; when: string; tier: 'ui' | 'hit' | 'event'; play: () => void }
const TIER_LABEL = { ui: '小（操作）', hit: '中（回饋）', event: '大（大事件）' } as const
const SOUND_GROUPS: { title: string; items: SoundItem[] }[] = [
  {
    title: '共用（選單、開始、結束）',
    items: [
      { id: 'select', name: 'select 選框移動', when: '電腦用方向鍵移動選框、結算「再玩一次」解鎖', tier: 'ui', play: () => sfx('select') },
      { id: 'click', name: 'click 按鈕', when: '用滑鼠按任何像素按鈕、選玩家代號', tier: 'ui', play: () => sfx('click') },
      { id: 'warn', name: 'warn 警告', when: '「確定離開？」視窗跳出；字力測驗／文字風景最後 10 秒每秒一聲', tier: 'hit', play: () => sfx('warn') },
      { id: 'start', name: 'start 開場', when: '選好玩家按 START、各遊戲開場', tier: 'hit', play: () => sfx('start') },
      { id: 'count', name: 'count 倒數', when: '開場 3‧2‧1；通靈之王每題最後 3 秒', tier: 'hit', play: () => sfx('count') },
      { id: 'go', name: 'go 開始！', when: '倒數完開始', tier: 'hit', play: () => sfx('go') },
      { id: 'good', name: 'good 答對', when: '答對／配對成功（一般）', tier: 'hit', play: () => sfx('good') },
      { id: 'combo', name: 'combo 連擊（第 3 連）', when: '連續答對，越連音越高', tier: 'hit', play: () => sfx('combo', 3) },
      { id: 'combo8', name: 'combo 連擊（第 8 連）', when: '同上，連越多越高', tier: 'hit', play: () => sfx('combo', 8) },
      { id: 'great', name: 'great 很好', when: '字力測驗搶到一副；工人智慧放得好；文字風景「終點就在這頁」', tier: 'hit', play: () => sfx('great') },
      { id: 'perfect', name: 'perfect 神乎其技', when: 'YBSG：通靈之王秒答、字力測驗盲翻命中、工人智慧完美、文字風景最短路徑', tier: 'event', play: () => sfx('perfect') },
      { id: 'bad', name: 'bad 錯誤', when: '答錯／MISS、被搶牌、代號打錯、按到不能按的按鈕', tier: 'hit', play: () => sfx('bad') },
      { id: 'timeup', name: 'timeup 時間到', when: '整局時間到；通靈之王單題沒作答', tier: 'event', play: () => sfx('timeup') },
      { id: 'finish', name: 'finish 結束', when: '單人完成、平手、沒贏的結束', tier: 'event', play: () => sfx('finish') },
      { id: 'win', name: 'win 勝利', when: '對戰有人贏、過關（文字風景 GOAL、工人智慧完成）', tier: 'event', play: () => sfx('win') },
      { id: 'lose', name: 'lose 投降', when: '文字風景投降', tier: 'event', play: () => sfx('lose') },
      { id: 'record', name: 'record 新紀錄', when: '結算時打破個人／全場紀錄', tier: 'event', play: () => sfx('record') },
      { id: 'unlock', name: 'unlock 音效開啟', when: '音效剛打開、音效測試、取消靜音', tier: 'event', play: () => sfx('unlock') },
    ],
  },
  {
    title: '字力測驗',
    items: [
      { id: 'flip', name: 'flip 翻牌', when: '每翻一張牌', tier: 'hit', play: () => sfx('flip') },
      { id: 'chance', name: 'chance 機會牌', when: '翻到機會牌、效果發動', tier: 'event', play: () => sfx('chance') },
      { id: 'turn1', name: 'turn 換 1P', when: '輪到 1P', tier: 'hit', play: () => sfx('turn', 1) },
      { id: 'turn2', name: 'turn 換 2P', when: '輪到 2P', tier: 'hit', play: () => sfx('turn', 2) },
      { id: 'deny', name: 'deny 不是你的回合', when: '非輪到的人按鍵', tier: 'hit', play: () => sfx('deny') },
    ],
  },
  {
    title: '工人智慧（只有單音）',
    items: [
      { id: 'z-drop', name: '開始落下', when: '開場倒數完、方塊開始掉', tier: 'hit', play: () => tone(440, 0.06) },
      { id: 'z-new', name: '新方塊出現', when: '每塊新方塊生出來', tier: 'ui', play: () => tone(880, 0.03, 'square', 0.02) },
      { id: 'z-hold-hi', name: '停住（吻合 90% 以上）', when: '按停住鍵，當下位置很準', tier: 'hit', play: () => tone(880, 0.12) },
      { id: 'z-hold-lo', name: '停住（吻合 90% 以下）', when: '按停住鍵，位置不太準', tier: 'hit', play: () => tone(330, 0.12) },
      { id: 'z-ok', name: '落定：很好', when: '方塊落定，評價「很好」', tier: 'hit', play: () => tone(520, 0.07) },
      { id: 'z-plain', name: '落定：普通', when: '方塊落定，評價普通', tier: 'hit', play: () => tone(196, 0.09, 'triangle', 0.05) },
      { id: 'z-auto', name: '落定：自己掉到底', when: '沒按停住，自己掉到底', tier: 'hit', play: () => tone(110, 0.14) },
      { id: 'z-lv', name: '下一個字', when: '完成一個字、換下一個', tier: 'hit', play: () => { tone(660, 0.08); window.setTimeout(() => tone(880, 0.1), 90) } },
      { id: 'z-done', name: '完成等對手', when: '對戰時先拼完，等對方', tier: 'hit', play: () => tone(784, 0.1) },
    ],
  },
  {
    title: '文字風景（只有單音）',
    items: [
      { id: 'w-link', name: '點連結', when: '每點一個維基連結', tier: 'ui', play: () => tone(523, 0.04, 'square', 0.03) },
      { id: 'w-back', name: '上一頁', when: '按「上一頁」', tier: 'ui', play: () => tone(330, 0.05, 'square', 0.03) },
    ],
  },
]

function switchMode(m: AudioMode | null) {
  setAudioMode(m)
  location.reload()
}

async function testA() {
  await testAudio()
  poll()
  add(`A 全站音效（${info.value?.mode === 'html' ? '相容模式' : 'Web Audio'}）：狀態 ${info.value?.state ?? '沒有'}（應該聽到「叮叮叮」）`)
}

function testB() {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
    const a = new AC()
    const o = a.createOscillator()
    const g = a.createGain()
    o.type = 'square'
    o.frequency.value = 880
    g.gain.value = 0.06
    o.connect(g).connect(a.destination)
    o.start()
    o.stop(a.currentTime + 0.4)
    const st0 = a.state
    void a.resume().catch(() => {})
    window.setTimeout(() => {
      add(`B 新建 Web Audio：建立時 ${st0}，0.6 秒後 ${a.state}，時間走到 ${a.currentTime.toFixed(2)} 秒（應該聽到一聲「嗶」）`)
      void a.close().catch(() => {})
    }, 600)
  } catch (e) {
    add(`B 新建 Web Audio：失敗 ${(e as Error).message}`)
  }
}

/** 產生一段 0.4 秒、880Hz 的 WAV（不用外部檔案） */
function beepWav(): string {
  const rate = 22050
  const n = Math.round(rate * 0.4)
  const buf = new ArrayBuffer(44 + n * 2)
  const v = new DataView(buf)
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)))
  w(0, 'RIFF'); v.setUint32(4, 36 + n * 2, true); w(8, 'WAVE'); w(12, 'fmt ')
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true)
  v.setUint32(24, rate, true); v.setUint32(28, rate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true)
  w(36, 'data'); v.setUint32(40, n * 2, true)
  for (let i = 0; i < n; i++) v.setInt16(44 + i * 2, Math.sin((2 * Math.PI * 660 * i) / rate) > 0 ? 6000 : -6000, true)
  return URL.createObjectURL(new Blob([buf], { type: 'audio/wav' }))
}

function testC() {
  const url = beepWav()
  const el = new Audio(url)
  el.play()
    .then(() => add('C 一般 <audio>：播放成功（應該聽到一聲「嗶」）'))
    .catch((e: Error) => add(`C 一般 <audio>：被擋住 ${e.name}`))
    .finally(() => window.setTimeout(() => URL.revokeObjectURL(url), 2000))
}

onMounted(() => {
  ua.value = navigator.userAgent
  poll()
  timer = window.setInterval(poll, 500)
})
onBeforeUnmount(() => {
  window.clearInterval(timer)
  setBgm(null)
})

// 背景音樂：播著音樂試聽音效，對照大小聲
const BGM_GAME: Record<BgmId, string> = { zuzi: '工人智慧', match: '字力測驗', bingo: '字體 X 光', wiki: '文字風景' }
const bgmIds = Object.keys(BGM_TRACKS) as BgmId[]
</script>

<template>
  <main data-nav-lock class="mx-auto flex max-w-4xl flex-col gap-6 p-6">
    <header class="flex flex-wrap items-center gap-4">
      <PixelTitle text="音效測試" size="clamp(28px, 4vw, 44px)" />
      <NuxtLink to="/admin" class="ml-auto text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 管理後台</NuxtLink>
    </header>

    <section class="px-panel p-5">
      <h2 class="px-kicker">目前狀態（每 0.5 秒更新）</h2>
      <dl class="mt-3 grid grid-cols-[8em_1fr] gap-x-4 gap-y-1 text-sm">
        <dt class="text-[var(--c-dim)]">播放方式</dt>
        <dd>
          <b class="text-[var(--c-yellow)]">{{ info?.mode === 'html' ? '相容模式（合成成音檔再用 <audio> 播）' : 'Web Audio（即時合成）' }}</b>
        </dd>
        <dt class="text-[var(--c-dim)]">全站音效</dt>
        <dd>
          <b :class="info?.state === 'running' || info?.state === 'html 已解鎖' ? 'text-[var(--c-cyan)]' : 'text-[var(--c-red)]'">{{ info?.state ?? '沒有建立' }}</b>
          <span class="text-[var(--c-dim)]">（running＝在播放；suspended＝被擋住；interrupted＝被系統打斷）</span>
        </dd>
        <template v-if="info?.mode !== 'html'">
        <dt class="text-[var(--c-dim)]">音訊時鐘</dt>
        <dd>
          {{ info?.currentTime != null ? info.currentTime.toFixed(2) : '—' }} 秒
          <span v-if="ticking === true" class="text-[var(--c-cyan)]">在走</span>
          <span v-else-if="ticking === false" class="text-[var(--c-red)]">停住</span>
        </dd>
        </template>
        <dt class="text-[var(--c-dim)]">取樣率</dt>
        <dd>{{ info?.sampleRate ?? '—' }} Hz</dd>
        <dt class="text-[var(--c-dim)]">瀏覽器</dt>
        <dd class="break-all text-xs text-[var(--c-dim)]">{{ ua }}</dd>
      </dl>
    </section>

    <section class="px-panel p-5">
      <h2 class="px-kicker">依序按三個按鈕，記下哪幾個有聲音</h2>
      <div class="mt-4 flex flex-wrap gap-3">
        <button type="button" class="px-btn" @click="testA">A 全站音效（叮叮叮）</button>
        <button type="button" class="px-btn" @click="testB">B 新建 Web Audio（嗶）</button>
        <button type="button" class="px-btn" @click="testC">C 一般 &lt;audio&gt;（嗶）</button>
      </div>
      <ul class="mt-4 grid gap-1 text-sm">
        <li v-for="(l, i) in log" :key="i">{{ l }}</li>
        <li v-if="!log.length" class="text-[var(--c-dim)]">（還沒測試）</li>
      </ul>
    </section>

    <section class="px-panel p-5">
      <h2 class="px-kicker">背景音樂（各遊戲循環播放）</h2>
      <p class="mt-2 text-xs text-[var(--c-dim)]">
        音樂檔不修改，只在播放時調音量：四首調到一樣大，音效再比音樂大聲一點。可以一邊播音樂一邊試聽下面的音效，對照大小聲。
      </p>
      <table class="mt-3 w-full text-sm">
        <tbody>
          <tr v-for="id in bgmIds" :key="id" class="border-t border-[var(--c-blue)]">
            <td class="w-[4.5em] py-1">
              <button type="button" class="px-btn px-btn--ghost px-btn--sm" data-no-click @click="setBgm(bgmState.id === id ? null : id)">{{ bgmState.id === id ? '■' : '▶' }}</button>
            </td>
            <td class="w-[6em] py-1" :class="bgmState.id === id ? 'text-[var(--c-yellow)]' : ''">{{ BGM_GAME[id] }}</td>
            <td class="py-1">{{ BGM_TRACKS[id].artist }} - {{ BGM_TRACKS[id].title }}</td>
            <td class="w-[7em] py-1 text-right text-[var(--c-dim)]">音量 {{ Math.round(bgmVolume(id) * 100) }}%</td>
          </tr>
        </tbody>
      </table>
      <p v-if="bgmState.id && !bgmState.playing" class="mt-2 text-xs text-[var(--c-red)]">還沒播出來：點一下畫面或按任一鍵（瀏覽器要先有操作）；或已按 M 靜音。</p>
      <div class="mt-4 flex flex-wrap items-center gap-3 text-sm">
        <span class="text-[var(--c-dim)]">這台電腦的音樂大小：</span>
        <button
          v-for="l in BGM_LEVELS"
          :key="l.v"
          type="button"
          class="px-btn px-btn--sm"
          :class="bgmState.level === l.v ? '' : 'px-btn--ghost'"
          data-no-click
          @click="setBgmLevel(l.v)"
        >
          {{ l.label }}
        </button>
        <span class="text-xs text-[var(--c-dim)]">（只改音樂，音效不變；現場喇叭太吵或太小聲時用）</span>
      </div>
    </section>

    <section class="px-panel p-5">
      <h2 class="px-kicker">所有音效（點一下試聽）</h2>
      <p class="mt-2 text-xs text-[var(--c-dim)]">音量分三級、同一級一樣大：小＝日常操作（約與音樂同大）、中＝遊戲回饋（比音樂大 6 dB）、大＝大事件（比音樂大 10 dB）。</p>
      <div v-for="g in SOUND_GROUPS" :key="g.title" class="mt-4">
        <h3 class="text-sm text-[var(--c-yellow)]">{{ g.title }}</h3>
        <table class="mt-1 w-full text-sm">
          <tbody>
            <tr v-for="it in g.items" :key="it.id" class="border-t border-[var(--c-blue)]">
              <td class="w-[4.5em] py-1"><button type="button" class="px-btn px-btn--ghost px-btn--sm" data-no-click @click="it.play()">▶</button></td>
              <td class="w-[13em] py-1">{{ it.name }}</td>
              <td class="w-[7em] py-1" :class="it.tier === 'event' ? 'text-[var(--c-yellow)]' : it.tier === 'ui' ? 'text-[var(--c-dim)]' : ''">{{ TIER_LABEL[it.tier] }}</td>
              <td class="py-1 pl-4 text-[var(--c-dim)]">{{ it.when }}</td>
            </tr>
          </tbody>
        </table>
      </div>
    </section>

    <section class="px-panel p-5">
      <h2 class="px-kicker">切換播放方式（這台電腦記住；切換後會重新整理）</h2>
      <div class="mt-4 flex flex-wrap gap-3">
        <button type="button" class="px-btn px-btn--ghost px-btn--sm" :disabled="info?.mode === 'html'" @click="switchMode('html')">相容模式</button>
        <button type="button" class="px-btn px-btn--ghost px-btn--sm" :disabled="info?.mode === 'web'" @click="switchMode('web')">Web Audio</button>
        <button type="button" class="px-btn px-btn--ghost px-btn--sm" @click="switchMode(null)">恢復預設（Safari＝相容模式，其他＝Web Audio）</button>
      </div>
    </section>

    <section class="px-panel p-5 text-sm text-[var(--c-dim)]">
      <h2 class="px-kicker">怎麼看</h2>
      <ul class="mt-3 grid gap-1">
        <li>・三個都沒聲音：問題在電腦或分頁（音量、輸出裝置、Safari 分頁靜音），不是網頁。</li>
        <li>・只有 C 有聲音：這台的 Web Audio 不出聲，請用「相容模式」（Safari 預設就是），A 應該就會有聲音。</li>
        <li>・A、C 有聲音、B 沒有：正常。這台的 Web Audio 不出聲，但遊戲已經用相容模式，不受影響（B 只用來測 Web Audio）。</li>
        <li>・B、C 有聲音、A 沒有：全站那組沒被叫醒，是程式的問題。</li>
        <li>・畫面寫 running 但音訊時鐘「停住」：瀏覽器跟輸出裝置接不上，換輸出裝置或重開 Safari。</li>
      </ul>
    </section>
  </main>
</template>
