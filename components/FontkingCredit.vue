<script setup lang="ts">
/** 通靈之王的作者感謝（選單、結算畫面都要看得到，不要收進遊戲規則；文字是使用者 2026-12-23 定的） */
</script>

<template>
  <a class="fk-credit" href="https://kiantiong.com" target="_blank" rel="noopener">
    <span class="star">★</span>
    <span>感謝<b>陳建中</b>捐贈本遊戲原始設計</span>
  </a>
</template>

<style scoped>
.fk-credit {
  display: inline-flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.2rem 0.6rem;
  max-width: 100%;
  padding: 0.6rem 1.1rem;
  font-size: 1rem;
  line-height: 1.5;
  color: var(--c-white);
  background: rgba(5, 4, 26, 0.75);
  border: 3px solid var(--c-teal);
}
.star {
  color: var(--c-yellow);
}
b {
  color: var(--c-cyan);
  text-decoration: underline;
  text-underline-offset: 3px;
}
@media (hover: hover) and (pointer: fine) {
  .fk-credit:hover {
    border-color: var(--c-cyan);
  }
}
</style>
