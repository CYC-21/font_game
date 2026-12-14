<script setup lang="ts">
/**
 * 左下角固定顯示「justfont」（全站共用，2026-12-14 使用者要求）。
 * 點了另開分頁到 justfont 官網（不會離開遊戲）。tabindex -1：方向鍵選單不會跳到這裡。
 */
</script>

<template>
  <a class="jf-mark" href="https://www.justfont.com/" target="_blank" rel="noopener" tabindex="-1">justfont</a>
</template>

<style scoped>
.jf-mark {
  position: fixed;
  left: 12px;
  bottom: 8px;
  z-index: 8900;
  padding: 0.2em 0.6em;
  font-size: 12px;
  line-height: 1.4;
  letter-spacing: 0.04em;
  color: var(--c-white);
  background: rgba(5, 4, 26, 0.85);
  border: 2px solid var(--c-blue);
  text-decoration: none;
}
/* hover 只給有滑鼠的裝置（手機點過後 hover 會黏住） */
@media (hover: hover) and (pointer: fine) {
  .jf-mark:hover {
    color: var(--c-yellow);
    border-color: var(--c-yellow);
  }
}
/* 手機：跟右下角「聲音」按鈕一樣縮小，貼在最底那條 */
@media (hover: none), (pointer: coarse), (max-width: 640px) {
  .jf-mark {
    left: 6px;
    bottom: 3px;
    padding: 0 0.5em;
    font-size: 11px;
  }
}
</style>
