<script setup lang="ts">
import { BGM_TRACKS, bgmState } from '~/utils/bgm'

// 有背景音樂的畫面（四個遊戲）底部置中顯示 credit
const track = computed(() => (bgmState.id ? BGM_TRACKS[bgmState.id] : null))
</script>

<template>
  <p v-if="track" class="bgm-credit" aria-label="背景音樂出處">
    <span class="note" :class="{ on: bgmState.playing }">♪</span>{{ track.credit }}
  </p>
</template>

<style scoped>
.bgm-credit {
  position: fixed;
  left: 50%;
  bottom: 6px;
  z-index: 8800;
  transform: translateX(-50%);
  /* 左邊 justfont、右邊全螢幕＋聲音按鈕，左右對稱讓開 */
  max-width: calc(100vw - 560px);
  /* 手機（沒有全螢幕按鈕）：右下角留給「聲音」按鈕（SoundToggle），左右對稱讓開 */
  @media (hover: none), (pointer: coarse), (max-width: 640px) {
    max-width: calc(100vw - 170px);
    font-size: 10px;
  }
  overflow: hidden;
  white-space: nowrap;
  text-overflow: ellipsis;
  padding: 0.1em 0.6em;
  font-size: 11px;
  line-height: 1.6;
  color: var(--c-dim);
  background: rgba(5, 4, 26, 0.72);
  pointer-events: none;
}
.note {
  margin-right: 0.5em;
}
.note.on {
  color: var(--c-cyan);
  animation: bgm-beat 0.6s steps(2) infinite;
}
@keyframes bgm-beat {
  50% {
    color: var(--c-yellow);
  }
}
</style>
