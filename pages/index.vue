<script setup lang="ts">
import { GAMES } from '~/utils/games'
import { formatTime } from '~/utils/stats'

// 這台裝置的最佳紀錄（存在瀏覽器裡，進首頁時讀一次）
const bests = ref<ReturnType<typeof readAllBest>>({})
onMounted(() => (bests.value = readAllBest()))

function bestLabel(id: (typeof GAMES)[number]['id'], better: 'high' | 'low') {
  const b = bests.value[id]
  if (!b) return null
  return better === 'low' ? formatTime(b.value) : `${b.value} 分`
}
</script>

<template>
  <main class="mx-auto flex min-h-[100dvh] max-w-6xl flex-col px-5 pb-16 pt-10">
    <header class="text-center">
      <h1>
        <PixelTitle text="電字遊樂場" size="clamp(48px, 10vw, 128px)" />
      </h1>
      <p class="press px-num blink mt-6">PRESS START</p>
    </header>

    <section class="mt-10 grid gap-5 sm:grid-cols-2 lg:grid-cols-5">
      <NuxtLink
        v-for="(g, i) in GAMES"
        :key="g.id"
        :to="g.path"
        class="station px-panel sm:last:odd:col-span-2 lg:last:odd:col-span-1"
      >
        <span class="px-label px-num">STAGE {{ String(i + 1).padStart(2, '0') }}</span>
        <h2 class="mt-2 text-xl font-black leading-snug text-[var(--c-yellow)]">{{ g.title }}</h2>
        <p class="mt-1 text-sm text-[var(--c-dim)]">{{ g.subtitle }}</p>
        <div class="mt-4 flex flex-wrap items-center gap-2">
          <span v-for="t in g.tags" :key="t" class="px-tag">{{ t }}</span>
          <span class="best px-num">
            BEST <b>{{ bestLabel(g.id, g.better) ?? '----' }}</b>
          </span>
        </div>
      </NuxtLink>
    </section>

    <footer class="mt-auto pt-12 text-center text-xs text-[var(--c-dim)]">
      <!-- 墊一層底色，才不會被背景的網格線干擾 -->
      <span class="inline-block bg-[rgba(5,4,26,0.72)] px-3 py-1">最佳紀錄只存在這台裝置的瀏覽器裡（清除瀏覽資料或用無痕模式會不見）</span>
    </footer>
  </main>
</template>

<style scoped>
.press {
  font-size: clamp(20px, 3vw, 36px);
  letter-spacing: 0.15em;
  color: var(--c-white);
}
.station {
  display: block;
  padding: 1.25rem 1.4rem 1.4rem;
  transition: transform 0.1s, border-color 0.1s;
}
.station:hover {
  transform: translateY(-3px);
  border-color: var(--c-cyan);
}
.best {
  margin-left: auto;
  font-size: 0.85rem;
  color: var(--c-orange);
}
.best b {
  color: var(--c-yellow);
}
</style>
