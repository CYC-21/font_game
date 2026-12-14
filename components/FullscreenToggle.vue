<script setup lang="ts">
/**
 * 右下角「全螢幕」按鈕＋F 鍵（全站共用；在「聲音」按鈕左邊，左下角給 justfont）。
 * 進入全螢幕後按鈕自動藏起來，畫面保持乾淨；再按 F 或 Esc 離開。
 * 遊戲畫面中 F 鍵無效（utils/inGame.ts）。
 * 不加 data-nav：手把按鍵瀏覽器不允許進全螢幕，選到了也沒用。
 */
import { fullscreenSupported, isFullscreen, toggleFullscreen } from '~/utils/fullscreen'
import { inGame } from '~/utils/inGame'

const supported = ref(false)
const full = ref(false)

function sync() {
  full.value = isFullscreen()
}

function onKey(e: KeyboardEvent) {
  if (e.code !== 'KeyF' || e.repeat || e.metaKey || e.ctrlKey || e.altKey) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return
  if (inGame()) return // 遊戲中 F 無效（避免誤按）
  e.preventDefault()
  toggleFullscreen()
}

onMounted(() => {
  supported.value = fullscreenSupported()
  sync()
  document.addEventListener('fullscreenchange', sync)
  document.addEventListener('webkitfullscreenchange', sync)
  window.addEventListener('keydown', onKey)
})
onBeforeUnmount(() => {
  document.removeEventListener('fullscreenchange', sync)
  document.removeEventListener('webkitfullscreenchange', sync)
  window.removeEventListener('keydown', onKey)
})
</script>

<template>
  <button v-if="supported && !full" type="button" class="fs-btn kb-only" tabindex="-1" @click="toggleFullscreen">
    <PixelIcon name="full" :px="2" />
    全螢幕<kbd>F</kbd>
  </button>
</template>

<style scoped>
.fs-btn {
  position: fixed;
  right: 132px;
  bottom: 8px;
  z-index: 8900;
  display: inline-flex;
  align-items: center;
  gap: 0.45em;
  padding: 0.2em 0.6em;
  font: inherit;
  font-size: 12px;
  line-height: 1.4;
  color: var(--c-dim);
  background: rgba(5, 4, 26, 0.8);
  border: 2px solid var(--c-blue);
  cursor: pointer;
  opacity: 0.75;
}
.fs-btn:hover {
  color: var(--c-yellow);
  border-color: var(--c-yellow);
  opacity: 1;
}
/* 很窄的視窗：底部那條放不下（會壓到音樂 credit），收起來，F 鍵照樣能用 */
@media (max-width: 640px) {
  .fs-btn {
    display: none;
  }
}
.fs-btn kbd {
  padding: 0 0.35em;
  font: inherit;
  color: var(--c-night);
  background: var(--c-dim);
}
.fs-btn:hover kbd {
  background: var(--c-yellow);
}
</style>
