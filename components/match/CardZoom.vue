<script setup lang="ts">
/**
 * 字力測驗：放大看牌（2026-12-14）。
 * 遊戲重點是觀察文字造型：
 * - 翻開第二張牌時自動跳出（兩張並排比對），點一下才繼續
 * - 翻開的牌、配對好的牌、結算列表也都可以點開放大
 * 點任何地方、Enter、空白鍵或 Esc 關閉。時間照常走。
 */
const props = defineProps<{
  imgs: string[]
  /** 字型名稱：只有配對成功的牌才給（還沒配對就顯示名稱等於洩題） */
  name?: string
  /** 名稱上方的一行字（配對成功！／不是同一套字型） */
  kicker?: string
  /** 小標（1P／2P／未配對…） */
  tag?: string
  tone?: 'p1' | 'p2' | 'solo' | 'none' | 'good' | 'bad'
  /** 有值：底部按鈕顯示「▶ 繼續」並提示點一下繼續 */
  hint?: string
}>()
const emit = defineEmits<{ close: [] }>()

/** 剛跳出來的一小段時間不接受關閉：避免翻第二張時連點、一出來就被關掉 */
const openedAt = performance.now()
function close() {
  if (performance.now() - openedAt < 350) return
  emit('close')
}

/* 鍵盤：Enter／空白／Esc 一下就關（不用先移選框）。capture：比全站選框、對戰鍵位先收到 */
const KEYS = new Set(['Enter', 'NumpadEnter', 'Space', 'Escape'])
function onKey(e: KeyboardEvent) {
  if (!KEYS.has(e.code)) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (!e.repeat) close()
}
onMounted(() => window.addEventListener('keydown', onKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey, true))

/** 名稱越長字越小（一行放不下時在空白處換行，見 .name 的 CSS） */
const nameSize = computed(() => {
  const n = [...(props.name ?? '')].length
  return n <= 8 ? 'm' : n <= 16 ? 's' : 'xs'
})
</script>

<template>
  <div class="card-zoom" data-nav-scope role="dialog" aria-modal="true" :aria-label="name ? `${name}（放大）` : kicker ?? '放大的牌'" @click="close">
    <div class="box" :class="tone">
      <div v-if="kicker || tag || name" class="head">
        <p v-if="kicker || tag" class="kicker">
          <span v-if="tag" class="tag px-num">{{ tag }}</span>
          <span v-if="kicker">{{ kicker }}</span>
        </p>
        <p v-if="name" class="name" :class="`size-${nameSize}`">{{ name }}</p>
      </div>
      <div class="imgs" :class="{ two: imgs.length > 1 }">
        <img v-for="(src, i) in imgs" :key="i" :src="src" alt="" draggable="false">
      </div>
      <button class="px-btn px-btn--sm close" :class="hint ? '' : 'px-btn--ghost'" data-nav-back data-nav-default @click.stop="close">
        {{ hint ? '▶ 繼續' : '✕ 關閉' }}
      </button>
      <p v-if="hint" class="hint">{{ hint }}</p>
    </div>
  </div>
</template>

<style scoped>
.card-zoom {
  position: fixed;
  inset: 0;
  z-index: 40;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 12px;
  background: rgba(5, 4, 26, 0.95);
  cursor: zoom-out;
  animation: zoom-in 0.16s steps(4);
}
@keyframes zoom-in {
  from { opacity: 0; transform: scale(0.94); }
}
@media (prefers-reduced-motion: reduce) {
  .card-zoom { animation: none; }
}
.box {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 10px;
  max-width: 100%;
  max-height: 100%;
}
.head {
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 4px;
  max-width: min(92vw, 900px);
  text-align: center;
}
.kicker {
  display: flex;
  align-items: center;
  gap: 0.5em;
  font-family: var(--font-display);
  font-size: clamp(16px, 1.6vw, 22px);
  font-weight: 900;
  color: var(--c-dim);
}
.good .kicker {
  color: var(--c-teal);
}
.bad .kicker {
  color: var(--c-red);
}
.p1 .kicker {
  color: var(--c-yellow);
}
.p2 .kicker {
  color: var(--c-cyan);
}
/*
 * 字型名稱可能很長：
 * - balance：換行時各行長度接近，不會只剩一兩個字掉到下一行（孤行寡字）
 * - 不用 keep-all（2026-12-14 實測）：keep-all 讓整串中文變成一個「詞」，放不下時改由
 *   overflow-wrap 硬拆，balance 就管不到，會出現「金萱那提全／糖」這種孤字
 * - overflow-wrap: anywhere：只剩很長的英文單字放不下時才硬拆（不會超出畫面）
 */
.name {
  max-width: 100%;
  font-family: var(--font-display);
  font-weight: 900;
  line-height: 1.25;
  color: var(--c-white);
  word-break: normal;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.name.size-m {
  font-size: clamp(26px, 3vw, 42px);
}
.name.size-s {
  font-size: clamp(20px, 2.3vw, 32px);
}
.name.size-xs {
  font-size: clamp(16px, 1.8vw, 24px);
}
.tag {
  padding: 0.1em 0.45em;
  font-size: 0.75em;
  color: var(--c-night);
  background: var(--c-dim);
}
.solo .tag,
.good .tag {
  background: var(--c-teal);
}
.p1 .tag {
  background: var(--c-yellow);
}
.p2 .tag {
  background: var(--c-cyan);
}
.imgs {
  display: flex;
  gap: 12px;
}
/* 一張：盡量大；兩張：橫排（直向手機改上下排，見下方） */
.imgs img {
  display: block;
  width: min(86vw, calc(100dvh - 230px), 900px);
  aspect-ratio: 1;
  object-fit: contain;
  background: #fff;
  border: 4px solid var(--c-white);
  box-shadow: 8px 8px 0 var(--c-blue);
  user-select: none;
}
.imgs.two img {
  width: min(44vw, calc(100dvh - 230px), 640px);
}
.p1 .imgs img {
  border-color: var(--c-yellow);
}
.p2 .imgs img {
  border-color: var(--c-cyan);
}
.good .imgs img,
.solo .imgs img {
  border-color: var(--c-teal);
}
.bad .imgs img {
  border-color: var(--c-red);
}
.close {
  margin-top: 4px;
}
.hint {
  font-size: 12px;
  color: var(--c-dim);
}
@media (max-aspect-ratio: 4/5) {
  .imgs.two {
    flex-direction: column;
    gap: 8px;
  }
  .imgs.two img {
    width: min(88vw, calc((100dvh - 260px) / 2));
  }
}
</style>
