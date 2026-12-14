<script setup lang="ts">
/**
 * 字力測驗「比對區」（2026-12-14）：翻開的牌一律放大顯示在這裡，不用另外點。
 * 第一張翻開就放大；第二張翻開後兩張並排、顯示結果（配對成功時顯示字型名稱）。
 * 會一直留著，直到下一次翻牌，所以盤面上的牌可以照常快快翻回去。
 * 點圖可以全螢幕放大。
 */
import type { MatchStage } from '~/composables/useMatchGame'

const props = defineProps<{ stage: MatchStage | null; duel: boolean }>()
defineEmits<{ zoom: [] }>()

const kicker = computed(() => {
  const s = props.stage
  if (!s) return '翻開的牌會放大在這裡'
  if (s.verdict === null) return '再翻一張，找同一套字型'
  if (s.verdict === 'miss') return '不是同一套字型'
  return s.note ? `配對成功！${s.note}` : '配對成功！'
})
const tone = computed(() => {
  const s = props.stage
  if (!s?.verdict) return ''
  if (s.verdict === 'miss') return 'miss'
  if (!props.duel) return 'ok'
  return s.to === 1 ? 'ok p2' : 'ok p1'
})
/** 名稱越長字越小 */
const nameSize = computed(() => {
  const n = [...(props.stage?.font ?? '')].length
  return n <= 8 ? 'm' : n <= 16 ? 's' : 'xs'
})
</script>

<template>
  <section class="stage px-panel" :class="tone" aria-live="polite">
    <div class="head">
      <p class="kicker">{{ kicker }}</p>
      <p v-if="stage?.verdict === 'ok' && stage.font" class="name" :class="`size-${nameSize}`">{{ stage.font }}</p>
    </div>
    <div class="slots">
      <button
        v-for="k in 2"
        :key="k"
        type="button"
        class="slot"
        :class="{ empty: !stage?.imgs[k - 1] }"
        :disabled="!stage?.imgs[k - 1]"
        :aria-label="stage?.imgs[k - 1] ? `第 ${k} 張（點一下全螢幕放大）` : '還沒翻開'"
        data-nav-skip
        @click="$emit('zoom')"
      >
        <img v-if="stage?.imgs[k - 1]" :src="stage.imgs[k - 1]" alt="" draggable="false">
        <span v-else class="q px-num">?</span>
      </button>
    </div>
  </section>
</template>

<style scoped>
.stage {
  display: flex;
  flex-direction: column;
  gap: 8px;
  min-width: 0;
  min-height: 0;
  padding: 10px;
}
.head {
  display: flex;
  flex-direction: column;
  justify-content: center;
  min-height: 2.6em;
  text-align: center;
}
.kicker {
  font-family: var(--font-display);
  font-size: clamp(14px, 1.2vw, 18px);
  font-weight: 900;
  line-height: 1.3;
  color: var(--c-dim);
}
.ok .kicker {
  color: var(--c-teal);
}
.ok.p1 .kicker {
  color: var(--c-yellow);
}
.ok.p2 .kicker {
  color: var(--c-cyan);
}
.miss .kicker {
  color: var(--c-red);
}
/* 長字型名稱：在空白處換行、整串放不下才硬換；兩行長度接近 */
.name {
  font-family: var(--font-display);
  font-weight: 900;
  line-height: 1.2;
  color: var(--c-white);
  word-break: normal;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.name.size-m {
  font-size: clamp(20px, 2vw, 30px);
}
.name.size-s {
  font-size: clamp(16px, 1.5vw, 22px);
}
.name.size-xs {
  font-size: clamp(13px, 1.15vw, 17px);
}
/* 兩格：寬螢幕上下排、直向手機左右排；大小依剩下的空間（container query） */
.slots {
  flex: 1;
  min-height: 0;
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  gap: 10px;
  container-type: size;
}
.slot {
  flex: none;
  width: min(100cqw, calc((100cqh - 10px) / 2));
  aspect-ratio: 1;
  padding: 0;
  background: #fff;
  border: 3px solid var(--c-white);
  cursor: zoom-in;
}
.slot.empty {
  background: rgba(5, 4, 26, 0.6);
  border: 3px dashed var(--c-blue);
  cursor: default;
}
.slot img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
}
.q {
  font-size: clamp(28px, 3vw, 48px);
  color: var(--c-blue);
}
.ok .slot:not(.empty) {
  border-color: var(--c-teal);
}
.ok.p1 .slot:not(.empty) {
  border-color: var(--c-yellow);
}
.ok.p2 .slot:not(.empty) {
  border-color: var(--c-cyan);
}
.miss .slot:not(.empty) {
  border-color: var(--c-red);
}
@media (max-aspect-ratio: 4/5) {
  .stage {
    padding: 6px 8px 8px;
    gap: 4px;
  }
  .head {
    min-height: 2.2em;
  }
  .slots {
    flex-direction: row;
  }
  .slot {
    width: min(calc((100cqw - 10px) / 2), 100cqh);
  }
}
</style>
