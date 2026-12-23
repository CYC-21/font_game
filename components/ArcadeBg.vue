<script setup lang="ts">
/** KV 背景：夜空漸層、像素星點與十字星光、透視格線地板 */
const COLORS = ['#f4f4ff', '#f4f4ff', '#3b46c9', '#2fd3a6', '#c9c9e8']

const stars = Array.from({ length: 70 }, () => ({
  left: `${Math.random() * 100}%`,
  top: `${Math.random() * 62}%`,
  size: [3, 4, 5, 6][Math.floor(Math.random() * 4)],
  color: COLORS[Math.floor(Math.random() * COLORS.length)],
  delay: `${(Math.random() * 4).toFixed(2)}s`,
}))

const sparkles = Array.from({ length: 6 }, () => ({
  left: `${4 + Math.random() * 92}%`,
  top: `${4 + Math.random() * 55}%`,
  scale: 0.6 + Math.random() * 0.8,
  delay: `${(Math.random() * 3).toFixed(2)}s`,
}))
</script>

<template>
  <div class="arcade-bg" aria-hidden="true">
    <span
      v-for="(s, i) in stars"
      :key="`s${i}`"
      class="star"
      :style="{ left: s.left, top: s.top, width: `${s.size}px`, height: `${s.size}px`, background: s.color, animationDelay: s.delay }"
    />
    <span
      v-for="(s, i) in sparkles"
      :key="`k${i}`"
      class="sparkle"
      :style="{ left: s.left, top: s.top, transform: `scale(${s.scale})`, animationDelay: s.delay }"
    />
    <div class="horizon">
      <div class="floor"><div class="grid" /></div>
    </div>
  </div>
</template>

<style scoped>
.arcade-bg {
  position: fixed;
  inset: 0;
  z-index: -1;
  overflow: hidden;
  pointer-events: none;
  background: linear-gradient(180deg, #05041a 0%, #070523 45%, #160a3a 72%, #2a1257 100%);
}

.star {
  position: absolute;
  opacity: 0.85;
  animation: twinkle 4s steps(2) infinite;
}

.sparkle {
  position: absolute;
  width: 30px;
  height: 30px;
  background:
    linear-gradient(#e8e8ff, #e8e8ff) center / 6px 30px no-repeat,
    linear-gradient(#e8e8ff, #e8e8ff) center / 30px 6px no-repeat;
  animation: twinkle 3s steps(2) infinite;
}
.sparkle::before,
.sparkle::after {
  content: '';
  position: absolute;
  top: 12px;
  width: 6px;
  height: 6px;
  background: #3b46c9;
}
.sparkle::before { left: -10px; }
.sparkle::after { right: -10px; }

@keyframes twinkle {
  50% { opacity: 0.25; }
}

.horizon {
  position: absolute;
  left: 0;
  right: 0;
  bottom: 0;
  height: 40vh;
  perspective: 260px;
  perspective-origin: 50% 0%;
  overflow: hidden;
  /* 再亮會干擾疊在上面的小字 */
  opacity: 0.5;
  -webkit-mask-image: linear-gradient(to bottom, transparent 0%, #000 45%);
  mask-image: linear-gradient(to bottom, transparent 0%, #000 45%);
}

.floor {
  position: absolute;
  left: -60%;
  right: -60%;
  top: 0;
  height: 200%;
  overflow: hidden;
  transform-origin: top center;
  transform: rotateX(62deg);
}

/* 比地板高一格，往下移一格就接回原位；只動 transform（交給顯示卡），不用每一格重畫，遊戲中不拖慢 */
.grid {
  position: absolute;
  inset: -45px 0 0;
  background-image:
    linear-gradient(to bottom, #3b5bff 2px, transparent 2px),
    linear-gradient(to right, #2fd3a6 2px, transparent 2px);
  background-size: 60px 45px;
  animation: grid-move 1.2s linear infinite;
  will-change: transform;
}

@keyframes grid-move {
  to { transform: translate3d(0, 45px, 0); }
}

@media (prefers-reduced-motion: reduce) {
  .star,
  .sparkle,
  .grid {
    animation: none;
  }
}
</style>
