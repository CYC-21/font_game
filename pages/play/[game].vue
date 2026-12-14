<script setup lang="ts">
import { getGame } from '~/utils/games'

// 每個遊戲都有自己的頁面；這裡只接打錯或舊的網址：
// 認得的遊戲（例如 /play/icebreaker）直接轉到它的頁面，不認得的顯示「找不到」。
const route = useRoute()
const game = getGame(String(route.params.game))
if (game && game.path !== route.path) await navigateTo(game.path, { replace: true })
</script>

<template>
  <main class="flex min-h-screen flex-col items-center justify-center gap-6 p-6">
    <p class="px-kicker">找不到這個遊戲</p>
    <NuxtLink to="/" class="px-btn">回首頁</NuxtLink>
  </main>
</template>
