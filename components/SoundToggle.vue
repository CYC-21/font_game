<script setup lang="ts">
/**
 * 右下角「聲音」開關（全站共用，2026-12-14）。
 * 通用版預設關閉（音效＋背景音樂），按這顆打開；選擇記在這台裝置。
 * 電腦也可以按 M（遊戲中 M 無效，但這顆按鈕隨時可以按）。
 * 不加 data-nav、tabindex -1：方向鍵選單不會跳到這裡。
 */
const fx = useGameFx()
const on = computed(() => !fx.state.muted)
</script>

<template>
  <button
    type="button"
    class="sound-btn"
    :class="{ on }"
    tabindex="-1"
    :aria-pressed="on"
    :aria-label="on ? '聲音開著，按一下關閉' : '聲音關著，按一下打開'"
    @click="fx.toggleMute()"
  >
    <svg viewBox="0 0 12 9" aria-hidden="true" shape-rendering="crispEdges">
      <path d="M3 0h1v9H3V8H2V7H0V2h2V1h1z" />
      <path v-if="on" d="M6 2h1v1h1v3H7v1H6zM8 0h1v1h1v1h1v5h-1v1H9v1H8V8h1V7h1V2H9V1H8z" />
      <path v-else class="x" d="M6 2h1v1h1v1h1V3h1V2h1v1h-1v1H9v1h1v1h1v1h-1V6H9V5H8v1H7v1H6V6h1V5h1V4H7V3H6z" />
    </svg>
    <span>聲音 {{ on ? '開' : '關' }}</span>
    <kbd class="kb-only">M</kbd>
  </button>
</template>

<style scoped>
.sound-btn {
  position: fixed;
  right: 12px;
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
  background: rgba(5, 4, 26, 0.85);
  border: 2px solid var(--c-blue);
  cursor: pointer;
}
.sound-btn svg {
  width: 16px;
  height: 12px;
  fill: currentColor;
}
.sound-btn .x {
  fill: var(--c-red);
}
.sound-btn.on {
  color: var(--c-cyan);
  border-color: var(--c-cyan);
}
/*
 * 滑鼠移上去只稍微變亮，不換顏色：開（青）／關（灰）要一按就看得出來。
 * 2026-12-14 修：原本 hover 變黃，按完游標還在上面就一直是黃的；手機點過後 hover 會黏住，要換頁才恢復。
 * 所以 hover 只給真的有滑鼠的裝置。
 */
@media (hover: hover) and (pointer: fine) {
  .sound-btn:hover {
    filter: brightness(1.35);
  }
}
.sound-btn kbd {
  padding: 0 0.35em;
  font: inherit;
  color: var(--c-night);
  background: var(--c-dim);
}
/* 手機：縮小一點，貼在最底那條（各遊戲底部都留了 22px 給音樂 credit） */
@media (hover: none), (pointer: coarse), (max-width: 640px) {
  .sound-btn {
    right: 6px;
    bottom: 3px;
    padding: 0 0.5em;
    font-size: 11px;
  }
}
</style>
