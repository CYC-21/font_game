<script setup lang="ts">
import type { MatchCard } from '~/composables/useMatchGame'

const props = defineProps<{ card: MatchCard; pos: number; faceUp: boolean; clickable: boolean; peeking: boolean; zoomable?: boolean }>()
const emit = defineEmits<{ pick: [idx: number]; zoom: [idx: number] }>()

/** 還能翻就翻；已經翻開的牌（2026-12-14）點了放大看細節 */
function onClick() {
  if (props.clickable) emit('pick', props.card.idx)
  else if (props.zoomable) emit('zoom', props.card.idx)
}
const matched = computed(() => props.card.state === 'matched')

const ownerClass = computed(() => (props.card.owner === null ? '' : `owner-${props.card.owner + 1}`))
/**
 * 透視（2026-12-09 使用者要求）：一般牌翻開讓大家看；機會牌不翻面，只在牌背標出「機會」，
 * 只透露位置、不透露內容。
 */
const peekPair = computed(() => props.peeking && !props.faceUp && props.card.kind === 'pair')
const peekChance = computed(() => props.peeking && !props.faceUp && props.card.kind === 'chance')
</script>

<template>
  <button
    type="button"
    class="mcard"
    :class="[ownerClass, { up: faceUp, clickable, zoomable: zoomable && !clickable, peeking: peekPair, 'peek-chance': peekChance, used: card.state === 'used', matched }]"
    :disabled="!clickable && !zoomable"
    :aria-label="faceUp ? (card.kind === 'chance' ? '機會牌' : matched ? `${card.font}（點一下放大）` : '已翻開的牌（點一下放大）') : `第 ${pos} 張牌`"
    @click="onClick"
  >
    <span class="inner">
      <span class="face back">
        <span v-if="peekChance" class="peek-mark">機會</span>
        <span v-else class="px-num no">{{ pos }}</span>
      </span>
      <span class="face front" :class="{ chance: card.kind === 'chance' }">
        <template v-if="card.kind === 'pair'">
          <img :src="card.img" alt="" draggable="false">
          <span v-if="matched" class="font-cap">{{ card.font }}</span>
          <span v-if="zoomable" class="zoom-mark" aria-hidden="true">
            <svg viewBox="0 0 16 16" shape-rendering="crispEdges"><path d="M5 1h4v1h1v1h1v4h-1v1h-1v1H5V8H4V7H3V3h1V2h1zm0 2v4h4V3z M10 9h2v1h1v1h1v1h1v2h-2v-1h-1v-1h-1v-1h-1z" fill="currentColor" fill-rule="evenodd"/></svg>
          </span>
        </template>
        <template v-else>
          <span class="chance-q">?</span>
          <span class="chance-label">{{ card.effect?.title ?? '機會' }}</span>
        </template>
      </span>
    </span>
  </button>
</template>

<style scoped>
.mcard {
  position: relative;
  aspect-ratio: 1;
  padding: 0;
  border: 0;
  background: transparent;
  perspective: 600px;
  cursor: default;
}
.mcard.clickable {
  cursor: pointer;
}
/* 鍵盤／手把選到的牌：框粗一點，一眼看得到 */
.mcard[data-nav-on] {
  z-index: 1;
  outline: 6px solid var(--c-yellow);
  outline-offset: 4px;
}
.inner {
  position: absolute;
  inset: 0;
  transform-style: preserve-3d;
  transition: transform 0.28s steps(6);
}
.up .inner,
.peeking .inner {
  transform: rotateY(180deg);
}
.face {
  position: absolute;
  inset: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  backface-visibility: hidden;
  -webkit-backface-visibility: hidden;
}
.back {
  background:
    repeating-linear-gradient(45deg, rgba(70, 242, 255, 0.08) 0 6px, transparent 6px 12px),
    linear-gradient(180deg, #1a1f8f, #10136a);
  border: 3px solid var(--c-blue);
  box-shadow: inset 0 0 0 2px rgba(70, 242, 255, 0.25);
}
.peek-chance .back {
  border-color: var(--c-yellow);
  box-shadow: inset 0 0 0 3px var(--c-orange);
}
.peek-mark {
  padding: 0.15em 0.4em;
  font-family: var(--font-display);
  font-weight: 900;
  font-size: clamp(12px, 1.3vw, 18px);
  color: var(--c-night);
  background: var(--c-yellow);
  box-shadow: 3px 3px 0 var(--c-orange);
}
.clickable:hover .back {
  border-color: var(--c-cyan);
  box-shadow: inset 0 0 0 2px var(--c-cyan);
}
.no {
  font-size: clamp(12px, 1.4vw, 18px);
  color: rgba(70, 242, 255, 0.55);
}
.front {
  transform: rotateY(180deg);
  background: #fff;
  border: 3px solid var(--c-white);
  overflow: hidden;
}
.front img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: cover;
  user-select: none;
}
.front.chance {
  flex-direction: column;
  gap: 0.1em;
  background: linear-gradient(180deg, var(--c-yellow), var(--c-orange));
  border-color: var(--c-cyan);
  color: var(--c-night);
  font-family: var(--font-display);
  font-weight: 900;
}
.chance-q {
  font-size: clamp(24px, 3.2vw, 44px);
  line-height: 1;
}
.chance-label {
  font-size: clamp(11px, 1.1vw, 15px);
}
.zoomable {
  cursor: zoom-in;
}
/* 配對成功後，牌的下緣顯示字型名稱 */
.font-cap {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  z-index: 1;
  padding: 0.15em 0.3em;
  overflow: hidden;
  font-size: clamp(10px, 1.1vw, 14px);
  font-weight: 700;
  line-height: 1.3;
  white-space: nowrap;
  text-overflow: ellipsis;
  color: var(--c-white);
  background: rgba(5, 4, 26, 0.82);
}
.owner-1 .font-cap {
  color: var(--c-yellow);
}
.owner-2 .font-cap {
  color: var(--c-cyan);
}
/* 放大鏡：提示翻開的牌可以點開看細節 */
.zoom-mark {
  position: absolute;
  top: 3px;
  right: 3px;
  z-index: 1;
  display: grid;
  place-items: center;
  width: clamp(16px, 1.6vw, 22px);
  height: clamp(16px, 1.6vw, 22px);
  color: var(--c-white);
  background: rgba(5, 4, 26, 0.75);
}
.zoom-mark svg {
  width: 75%;
  height: 75%;
}
.zoomable:hover .zoom-mark {
  color: var(--c-night);
  background: var(--c-yellow);
}
.used .front.chance {
  filter: saturate(0.4) brightness(0.8);
}
.owner-1 .front {
  border-color: var(--c-yellow);
  box-shadow: inset 0 0 0 3px var(--c-yellow);
}
.owner-2 .front {
  border-color: var(--c-cyan);
  box-shadow: inset 0 0 0 3px var(--c-cyan);
}
.matched .front::after {
  content: '';
  position: absolute;
  inset: 0;
  background: rgba(5, 4, 26, 0.12);
}
@media (prefers-reduced-motion: reduce) {
  .inner {
    transition: none;
  }
}
</style>
