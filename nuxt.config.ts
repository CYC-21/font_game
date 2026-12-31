// https://nuxt.com/docs/api/configuration/nuxt-config
export default defineNuxtConfig({
  compatibilityDate: '2025-06-01',
  devtools: { enabled: false },
  ssr: false,
  modules: ['@nuxtjs/tailwindcss'],
  css: ['~/assets/css/main.css'],
  app: {
    baseURL: process.env.NUXT_APP_BASE_URL || '/',
    head: {
      title: '電字遊樂場',
      htmlAttrs: { lang: 'zh-Hant' },
      meta: [
        { name: 'viewport', content: 'width=device-width, initial-scale=1, viewport-fit=cover' },
        { name: 'theme-color', content: '#05041a' },
      ],
    },
  },
  hooks: {
    // 背景音樂（4 首約 20MB）不要預先下載：Nuxt 預設會在每一頁加 <link rel="prefetch"> 把它們先抓下來，
    // 但聲音預設是關的，手機會白白耗流量。真的要播時 <audio> 才去抓。（2026-12-14）
    'build:manifest'(manifest) {
      for (const key in manifest) {
        const e = manifest[key]!
        if (e.assets) e.assets = e.assets.filter((a) => !a.endsWith('.mp3'))
        if (key.endsWith('.mp3')) {
          e.prefetch = false
          e.preload = false
        }
      }
    },
  },
  nitro: {
    prerender: {
      routes: ['/', '/play/match', '/play/zuzi', '/play/bingo', '/play/wiki', '/play/fontking', '/play/huozi'],
    },
  },
})
