<script setup lang="ts">
import type { Player, PlayMode } from '~/types'

/**
 * 遊戲開始前的選單（通用版，取代活動版的代號登入）：
 * 單人挑戰（記最佳紀錄）／雙人對戰（同一台裝置輪流，不記紀錄）。
 */
const props = defineProps<{ title: string; subtitle: string; duel: boolean }>()
// 預設 slot：開始按鈕上方的設定（文字風景放難度選擇）
const emit = defineEmits<{ start: [payload: { players: Player[]; mode: PlayMode }] }>()

const P1: Player = { code: '1P', name: '1P' }
const P2: Player = { code: '2P', name: '2P' }

function go(mode: PlayMode) {
  useGameFx().sfx('start')
  emit('start', { players: mode === 'duel' ? [P1, P2] : [P1], mode })
}
</script>

<template>
  <section class="mode-select px-panel">
    <PixelTitle :text="props.title" size="clamp(36px, 9vw, 64px)" />
    <p class="mt-2 text-[var(--c-dim)]">{{ props.subtitle }}</p>
    <slot />
    <div class="btns">
      <button type="button" class="px-btn text-lg" data-nav-default @click="go('solo')">▶ 單人挑戰</button>
      <button v-if="props.duel" type="button" class="px-btn px-btn--teal text-lg" @click="go('duel')">▶ 雙人對戰</button>
    </div>
    <p v-if="props.duel" class="note">雙人對戰：同一台裝置輪流玩，不記紀錄</p>
  </section>
</template>

<style scoped>
.mode-select {
  width: min(560px, 100%);
  padding: 2rem 1.5rem 1.5rem;
  text-align: center;
}
.btns {
  margin-top: 1.75rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 1rem;
}
.btns .px-btn {
  min-width: 10em;
}
.note {
  margin-top: 1rem;
  font-size: 0.85rem;
  color: var(--c-dim);
}
</style>
