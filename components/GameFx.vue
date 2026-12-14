<script setup lang="ts">
import { _fxRuntime, sfx, testAudio, YBSG_COLORS } from '~/composables/useGameFx'
import { inGame } from '~/utils/inGame'

/**
 * 共用特效圖層（放在 app.vue 一次就好）：跳字、中央大字、閃光、粒子／彩帶、震動。
 * 不擋滑鼠；粒子只在有東西時才開動畫，平常不耗電。
 */
const { state, particles, setWake, init } = _fxRuntime()
const canvas = ref<HTMLCanvasElement | null>(null)
let raf = 0
let last = 0
let dpr = 1

function resize() {
  const c = canvas.value
  if (!c) return
  dpr = Math.min(window.devicePixelRatio || 1, 2)
  c.width = Math.round(window.innerWidth * dpr)
  c.height = Math.round(window.innerHeight * dpr)
}

function frame(t: number) {
  const c = canvas.value
  const g = c?.getContext('2d')
  if (!c || !g) return
  const dt = Math.min(0.05, (t - last) / 1000 || 0.016)
  last = t
  g.setTransform(dpr, 0, 0, dpr, 0, 0)
  g.clearRect(0, 0, window.innerWidth, window.innerHeight)
  for (let i = particles.length - 1; i >= 0; i--) {
    const p = particles[i]!
    p.life -= dt
    if (p.life <= 0 || p.y > window.innerHeight + 40) {
      particles.splice(i, 1)
      continue
    }
    p.vy += p.g * dt
    if (p.confetti) p.vx += Math.sin(t / 300 + i) * 8 * dt
    p.x += p.vx * dt
    p.y += p.vy * dt
    p.rot += p.spin * dt
    // 透明度也分段（不做平滑淡出）
    g.globalAlpha = Math.min(1, Math.ceil(p.life * (p.confetti ? 1.2 : 2.2) * 3) / 3)
    g.fillStyle = p.color
    if (p.confetti) {
      // 彩帶不旋轉（旋轉會反鋸齒變糊），用高度忽大忽小假裝在翻
      const hh = Math.max(2, Math.round(p.s * Math.abs(Math.cos(p.rot)) * 0.6))
      g.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.s), hh)
    } else {
      // 像素方塊，對齊整數格看起來比較 8-bit
      g.fillRect(Math.round(p.x), Math.round(p.y), Math.round(p.s), Math.round(p.s))
    }
  }
  g.globalAlpha = 1
  if (particles.length) raf = requestAnimationFrame(frame)
  else {
    raf = 0
    g.clearRect(0, 0, window.innerWidth, window.innerHeight)
  }
}

function start() {
  if (raf) return
  last = performance.now()
  raf = requestAnimationFrame(frame)
}

function onKey(e: KeyboardEvent) {
  if (e.code !== 'KeyM' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  if (inGame()) return // 遊戲中 M 無效（避免誤按）
  useGameFx().toggleMute()
}

/** 所有像素按鈕按下去都有一聲「嗶」 */
function onClick(e: MouseEvent) {
  const b = (e.target as HTMLElement | null)?.closest?.('.px-btn, .px-tap')
  // data-no-click：按鈕自己會出聲（例如 /sound 的試聽鈕），不要再疊一聲「嗶」
  if (b && !(b as HTMLButtonElement).disabled && !b.hasAttribute('data-no-click')) sfx('click')
}

onMounted(() => {
  init()
  resize()
  setWake(start)
  window.addEventListener('resize', resize)
  window.addEventListener('keydown', onKey)
  window.addEventListener('click', onClick, true)
})
onBeforeUnmount(() => {
  setWake(null)
  cancelAnimationFrame(raf)
  window.removeEventListener('resize', resize)
  window.removeEventListener('keydown', onKey)
  window.removeEventListener('click', onClick, true)
})

/** 震動套在整個頁面上 */
watch(
  () => state.shake,
  (lv) => {
    const el = document.getElementById('__nuxt')
    if (!el) return
    el.classList.remove('fx-shake-1', 'fx-shake-2')
    if (lv) {
      void el.offsetWidth
      el.classList.add(`fx-shake-${lv}`)
    }
  },
)
</script>

<template>
  <div class="fx" aria-hidden="true">
    <canvas ref="canvas" class="fx-canvas" />

    <div v-if="state.flash" :key="state.flash.id" class="fx-flash" :style="{ background: state.flash.color }" />

    <span
      v-for="p in state.pops"
      :key="p.id"
      class="fx-pop"
      :class="[`t-${p.tone}`, { ybsg: p.ybsg }]"
      :style="{ left: `${p.x}px`, top: `${p.y}px`, fontSize: `${p.size}px` }"
    >
      <template v-if="p.ybsg">
        <i v-for="(ch, i) in [...p.text]" :key="i" :style="{ color: YBSG_COLORS[i % YBSG_COLORS.length], animationDelay: `${i * 0.07}s` }">{{ ch }}</i>
      </template>
      <template v-else>{{ p.text }}</template>
    </span>

    <div v-if="state.big" :key="state.big.id" class="fx-big" :class="`t-${state.big.tone}`" :style="{ animationDelay: `${state.big.ms - 350}ms` }">
      <div class="fx-big__band">
      <p class="fx-big__t">
        <i v-for="(ch, i) in [...state.big.text]" :key="i" :style="{ animationDelay: `${i * 0.04}s` }">{{ ch }}</i>
      </p>
      <p v-if="state.big.sub" class="fx-big__s">{{ state.big.sub }}</p>
      </div>
    </div>

  </div>

  <!-- 音效開啟／測試結果（可以點，所以放在不擋滑鼠的 .fx 外面） -->
  <div v-if="!state.muted" class="fx-audio">
    <p v-if="state.audioCheck?.ok" :key="state.audioCheck.id" class="fx-audio-box ok">
      ♪ 音效已開啟：應該剛聽到「叮叮叮」<br />
      <small>沒聽到？檢查電腦音量／輸出裝置，以及 Safari 分頁有沒有被靜音；還是不行請開 /sound 詳細測試</small>
    </p>
    <button v-else-if="state.audioCheck" :key="state.audioCheck.id" type="button" class="fx-audio-box fail" tabindex="-1" @click="testAudio">
      ✕ 瀏覽器沒有放行音效（狀態：{{ state.audioCheck.state }}）<br />
      <small>Safari：設定 → 網站 → 自動播放 → 這個網站改「允許所有自動播放」，重新整理後再點這裡測試；詳細測試請開 /sound</small>
    </button>
    <button v-else-if="!state.audioReady" type="button" class="fx-audio-box lock" tabindex="-1" @click="testAudio">
      <span class="blink"><PixelIcon name="mute" :px="2" /></span> 音效還沒開：點這裡測試音效（或點畫面／按鍵盤任一鍵）
    </button>
  </div>
</template>

<style>
/* 整頁震動（套在 #__nuxt） */
@keyframes fx-shake {
  0% { transform: translate(0, 0); }
  20% { transform: translate(calc(var(--fx-a) * -1), calc(var(--fx-a) * 0.5)); }
  40% { transform: translate(var(--fx-a), calc(var(--fx-a) * -0.5)); }
  60% { transform: translate(calc(var(--fx-a) * -0.6), calc(var(--fx-a) * -0.4)); }
  80% { transform: translate(calc(var(--fx-a) * 0.6), calc(var(--fx-a) * 0.3)); }
  100% { transform: translate(0, 0); }
}
.fx-shake-1 { --fx-a: 5px; animation: fx-shake 0.28s steps(5) 1; }
.fx-shake-2 { --fx-a: 11px; animation: fx-shake 0.36s steps(6) 2; }
@media (prefers-reduced-motion: reduce) {
  .fx-shake-1, .fx-shake-2 { animation: none; }
}
</style>

<style scoped>
.fx {
  position: fixed;
  inset: 0;
  z-index: 9000;
  pointer-events: none;
  overflow: hidden;
}
.fx-canvas {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
}
.fx-flash {
  position: absolute;
  inset: 0;
  animation: fx-flash 0.35s ease-out forwards;
}
@keyframes fx-flash {
  from { opacity: 1; }
  to { opacity: 0; }
}

/* 跳字 */
.fx-pop {
  position: absolute;
  transform: translate(-50%, -50%);
  font-family: var(--font-display);
  font-weight: 900;
  white-space: nowrap;
  letter-spacing: 0.04em;
  /* 點陣描邊：8 個方向的硬陰影（不模糊），再加一層往下的影子 */
  --o: 3px;
  text-shadow:
    var(--o) 0 0 var(--c-night), calc(var(--o) * -1) 0 0 var(--c-night),
    0 var(--o) 0 var(--c-night), 0 calc(var(--o) * -1) 0 var(--c-night),
    var(--o) var(--o) 0 var(--c-night), calc(var(--o) * -1) var(--o) 0 var(--c-night),
    var(--o) calc(var(--o) * -1) 0 var(--c-night), calc(var(--o) * -1) calc(var(--o) * -1) 0 var(--c-night),
    0 calc(var(--o) * 2) 0 var(--c-night);
  animation: fx-pop 1s steps(14) forwards;
}
.fx-pop.ybsg {
  animation-duration: 1.4s;
}
.fx-pop i {
  display: inline-block;
  font-style: normal;
  animation: fx-wob 0.24s steps(2) infinite alternate;
}
@keyframes fx-pop {
  0% { transform: translate(-50%, -50%) scale(0.3); opacity: 0; }
  12% { transform: translate(-50%, -60%) scale(1.25); opacity: 1; }
  22% { transform: translate(-50%, -62%) scale(1); }
  75% { transform: translate(-50%, -95%) scale(1); opacity: 1; }
  100% { transform: translate(-50%, -115%) scale(0.95); opacity: 0; }
}
@keyframes fx-wob {
  from { transform: translateY(-4px); }
  to { transform: translateY(4px); }
}
.t-good { color: var(--c-yellow); }
.t-great { color: var(--c-cyan); }
.t-perfect { color: var(--c-yellow); }
.t-bad { color: var(--c-orange); }
.t-info { color: var(--c-white); }
.t-chance { color: #c78bff; }
.t-gold { color: var(--c-yellow); }

/* 中央大字 */
.fx-big {
  position: absolute;
  inset: 0;
  display: grid;
  align-content: center;
  text-align: center;
  animation: fx-big-out 0.3s linear forwards;
}
/* 中央大字墊一條實心底板：後面的畫面、彩帶都不會干擾字 */
.fx-big__band {
  padding: 0.35em 1rem 0.45em;
  background: var(--c-night);
  border-top: 6px solid var(--c-yellow);
  border-bottom: 6px solid var(--c-yellow);
  box-shadow: 0 -12px 0 var(--c-blue), 0 12px 0 var(--c-blue);
  animation: fx-band-in 0.25s steps(4) both;
}
.fx-big.t-perfect .fx-big__band {
  border-color: var(--c-cyan);
}
.fx-big.t-bad .fx-big__band {
  border-color: var(--c-red);
}
@keyframes fx-band-in {
  from { transform: scaleY(0); }
  to { transform: none; }
}
.fx-big__t {
  font-family: var(--font-display);
  font-weight: 900;
  font-size: clamp(56px, 11vw, 160px);
  line-height: 1;
  letter-spacing: 0.06em;
  text-shadow: 0.06em 0.06em 0 var(--c-blue);
}
.fx-big__t i {
  display: inline-block;
  white-space: pre;
  font-style: normal;
  animation: fx-drop 0.36s steps(4) both;
}
.fx-big.t-perfect .fx-big__t i:nth-child(4n + 1) { color: var(--c-yellow); }
.fx-big.t-perfect .fx-big__t i:nth-child(4n + 2) { color: var(--c-cyan); }
.fx-big.t-perfect .fx-big__t i:nth-child(4n + 3) { color: var(--c-amber); }
.fx-big.t-perfect .fx-big__t i:nth-child(4n) { color: var(--c-teal); }
.fx-big__s {
  margin-top: 0.6em;
  font-size: clamp(18px, 2.2vw, 30px);
  font-weight: 700;
  color: var(--c-white);
  animation: fx-drop 0.3s 0.3s steps(3) both;
}
@keyframes fx-drop {
  from { transform: translateY(-0.6em) scale(1.6); opacity: 0; }
  to { transform: none; opacity: 1; }
}
@keyframes fx-big-out {
  0%, 32% { opacity: 1; }
  33%, 65% { opacity: 0.6; }
  66%, 98% { opacity: 0.3; }
  100% { opacity: 0; visibility: hidden; }
}
.fx-audio {
  position: fixed;
  right: 12px;
  /* 讓出右下角的「聲音」按鈕（SoundToggle） */
  bottom: 40px;
  z-index: 9001;
  max-width: min(560px, calc(100vw - 24px));
}
.fx-audio-box {
  display: block;
  margin: 0;
  padding: 0.35em 0.7em;
  font: inherit;
  font-size: 13px;
  font-weight: 700;
  line-height: 1.5;
  text-align: left;
  border: 2px solid var(--c-night);
  box-shadow: 4px 4px 0 var(--c-night);
}
.fx-audio-box small {
  font-size: 11px;
  font-weight: 400;
}
button.fx-audio-box {
  cursor: pointer;
}
.fx-audio-box.lock {
  color: var(--c-night);
  background: var(--c-yellow);
}
.fx-audio-box.ok {
  color: var(--c-night);
  background: var(--c-cyan, #3ff0ff);
}
.fx-audio-box.fail {
  color: var(--c-white, #fff);
  background: #c8102e;
}
@media (prefers-reduced-motion: reduce) {
  .fx-pop, .fx-pop i, .fx-big__t i { animation-duration: 0.01s; }
}
</style>
