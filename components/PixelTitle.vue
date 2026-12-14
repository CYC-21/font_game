<script setup lang="ts">
/** KV 風格大字：黃→橘漸層字面、藍色立體陰影、青色外框、發光 */
withDefaults(defineProps<{ text: string; size?: string }>(), { size: '48px' })
</script>

<template>
  <span class="px-title" :style="{ fontSize: size }">
    <span class="px-title__shadow" aria-hidden="true">{{ text }}</span>
    <span class="px-title__face">{{ text }}</span>
  </span>
</template>

<style scoped>
.px-title {
  position: relative;
  display: inline-block;
  font-family: var(--font-display);
  font-weight: 900;
  line-height: 1.15;
  letter-spacing: 0.06em;
}
.px-title__shadow {
  position: absolute;
  inset: 0;
  color: var(--c-blue);
  -webkit-text-stroke: 0.03em var(--c-cyan);
  text-shadow:
    0.025em 0.025em 0 var(--c-blue),
    0.05em 0.05em 0 var(--c-blue),
    0.075em 0.075em 0 var(--c-blue-dark),
    0.1em 0.1em 0 var(--c-cyan);
}
.px-title__face {
  position: relative;
  color: transparent;
  /* 硬切色帶（不漸層），比較像 8-bit */
  background: linear-gradient(180deg, #fff700 0 30%, #ffd200 30% 55%, #ff9a00 55% 78%, #ff5a00 78% 100%);
  -webkit-background-clip: text;
  background-clip: text;
}
</style>
