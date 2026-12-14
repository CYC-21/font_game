<script setup lang="ts">
/** 選單畫面上方的「這台裝置最佳紀錄」（各遊戲共用） */
defineProps<{ label: string; note?: string }>()
</script>

<template>
  <div class="hi-banner">
    <p class="px-num">
      <span class="hi-k">BEST</span>
      <span class="hi-v">{{ label }}</span>
    </p>
    <p class="hi-n">{{ note || '這台裝置的最佳紀錄' }}</p>
  </div>
</template>

<style scoped>
.hi-banner {
  text-align: center;
}
.hi-banner .px-num {
  display: flex;
  align-items: baseline;
  justify-content: center;
  gap: 0.75rem;
  font-weight: 700;
}
.hi-k {
  color: var(--c-orange);
  letter-spacing: 0.15em;
}
.hi-v {
  font-size: 32px;
  color: var(--c-yellow);
}
.hi-n {
  margin-top: 0.15rem;
  color: var(--c-dim);
  font-size: 0.8rem;
}
</style>
