<script setup lang="ts">
/**
 * 點陣小圖示（取代 emoji：emoji 是向量彩色字，跟全站點陣風格不搭）。
 * 每個圖示是一張字元格：一個字元＝一格像素，「.」＝透明。用 px 指定每格幾個螢幕像素（整數才銳利）。
 */
const props = withDefaults(defineProps<{ name: keyof typeof ICONS; px?: number }>(), { px: 2 })

const PALETTE: Record<string, string> = {
  y: '#ffe81a',
  o: '#ffb000',
  r: '#ff4d6d',
  c: '#46f2ff',
  t: '#2fd3a6',
  w: '#f4f4ff',
  d: '#9a9ad6',
  b: '#1c22b8',
  k: '#05041a',
}

const ICONS = {
  crown: [
    'y...y...y',
    'yy.yyy.yy',
    'yyyyyyyyy',
    'yyryyyryy',
    'yyyyyyyyy',
    'ooooooooo',
  ],
  mute: [
    '...w.....',
    '..ww.....',
    'wwww.r.r.',
    'wwww..r..',
    'wwww.r.r.',
    '..ww.....',
    '...w.....',
  ],
  pad: [
    '.ddddddddd.',
    'dddwddddcdd',
    'ddwwwddcdcd',
    'dddwddddcdd',
    'ddd.....ddd',
    '.d.......d.',
  ],
  full: [
    'www...www',
    'w.......w',
    'w.......w',
    '.........',
    'w.......w',
    'w.......w',
    'www...www',
  ],
  warn: [
    '....o....',
    '...ooo...',
    '...oko...',
    '..ookoo..',
    '..ookoo..',
    '.ooooooo.',
    '.oookooo.',
    'ooooooooo',
  ],
} as const

const grid = computed(() => ICONS[props.name] as readonly string[])
const w = computed(() => grid.value[0]!.length)
const h = computed(() => grid.value.length)
const cells = computed(() => {
  const out: { x: number; y: number; c: string }[] = []
  grid.value.forEach((row, y) => [...row].forEach((ch, x) => {
    if (ch !== '.') out.push({ x, y, c: PALETTE[ch] ?? ch })
  }))
  return out
})
</script>

<template>
  <svg
    class="px-icon"
    :viewBox="`0 0 ${w} ${h}`"
    :width="w * px"
    :height="h * px"
    shape-rendering="crispEdges"
    aria-hidden="true"
  >
    <rect v-for="(p, i) in cells" :key="i" :x="p.x" :y="p.y" width="1" height="1" :fill="p.c" />
  </svg>
</template>

<style scoped>
.px-icon {
  display: inline-block;
  vertical-align: middle;
  image-rendering: pixelated;
}
</style>
