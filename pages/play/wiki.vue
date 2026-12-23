<script setup lang="ts">
import { getGame } from '~/utils/games'
import { useBgm } from '~/utils/bgm'
import { getWikiLevel, WIKI_LEVELS, wikiBase, wikiMaxPoints, type WikiLevelId } from '~/utils/scoring'
import { WIKI_PAIR_COUNT } from '~/utils/wikiBank'

// 背景音樂（循環播放；credit 顯示在畫面底部，見 utils/bgm.ts）
useBgm('wiki')

const game = getGame('wiki')!

/* ───────── 難度（選擇記在這台裝置；沒有題目的難度不顯示） ───────── */
const LEVEL_KEY = 'arcade.wiki.level'
const levels = WIKI_LEVELS.filter((l) => WIKI_PAIR_COUNT[l.id])
const level = ref<WikiLevelId>('easy')
const rule = computed(() => getWikiLevel(level.value))
onMounted(() => {
  const saved = WIKI_LEVELS.find((l) => l.id === localStorage.getItem(LEVEL_KEY))
  if (saved && WIKI_PAIR_COUNT[saved.id]) level.value = saved.id
})
function setLevel(id: WikiLevelId) {
  if (!WIKI_PAIR_COUNT[id]) return
  level.value = id
  try {
    localStorage.setItem(LEVEL_KEY, id)
  } catch {
    /* 無痕模式存不了就算了 */
  }
}

const g = useWikiGame(level)
const { phase, pair, intro, page, loading, loadError, countdown, path, steps, timeLeft, completed, gaveUp, points, canBack, hintTargets } = g

const limitMin = computed(() => rule.value.limitSec / 60)

/* ───────── 這台裝置的最佳紀錄（每個難度一筆；入門級沿用分級以前的紀錄） ───────── */
const { best, submit } = useBest('wiki', () => (level.value === 'easy' ? undefined : level.value))
const hiLabel = computed(() => (best.value ? `${best.value.value}` : '----'))
const newRecord = ref(false)

/* ───────── 流程 ───────── */
const playing = computed(() => phase.value !== 'idle')

function begin() {
  newRecord.value = false
  void g.start()
}

function toMenu() {
  g.stop()
}

function again() {
  g.stop()
  begin()
}

async function quit() {
  if (phase.value === 'over') return toMenu()
  if (!(await askConfirm({ text: '確定離開？這一局不會記錄。', ok: '離開', cancel: '繼續玩' }))) return
  toMenu()
}

async function surrender() {
  if (!(await askConfirm({ text: '確定投降？這一局不記分。', ok: '投降', cancel: '繼續找' }))) return
  g.giveUp()
}

watch(phase, (p) => {
  navRefresh()
  if (p !== 'over' || !completed.value || !pair.value) return
  newRecord.value = submit(points.value, `${pair.value.start} → ${pair.value.end}・${steps.value} 步・${usedSec.value} 秒`)
})

/* 結算節奏：慶祝播完才開成績、「再玩一次」先鎖一下、新紀錄蓋章（composables/useResultStage.ts） */
const { show: showResult, recordOn, lockLeft } = useResultStage({
  over: () => phase.value === 'over',
  record: () => (newRecord.value ? `${points.value} 分` : null),
})
onBeforeUnmount(() => {
  cancelReveal()
  window.clearTimeout(hoverTimer)
})

/** 有滑鼠的電腦：換頁後游標自動放進「找連結」。手機不要（會一直跳出鍵盤） */
const finePointer = import.meta.client && window.matchMedia('(hover: hover) and (pointer: fine)').matches

/* ───────── 內文點擊：只認條目連結；目錄只捲動、不算步數 ───────── */
const article = ref<HTMLElement | null>(null)
function onArticleClick(e: MouseEvent) {
  const t = e.target as HTMLElement
  if (!t.closest('a')) return
  e.preventDefault()
  const toc = t.closest<HTMLElement>('a[data-anchor]')
  if (toc) {
    const h = article.value?.querySelector(`[id="${CSS.escape(toc.dataset.anchor!)}"]`)
    if (h) reveal(h, 'start')
    return
  }
  const a = t.closest<HTMLElement>('a[data-wiki]')
  if (a) void g.go(a.dataset.wiki!)
}

/* 滑鼠停在連結上一下（或按下去的瞬間）就先在背景載入那一頁，點下去時幾乎不用等 */
let hoverTimer: number | undefined
const linkOf = (e: Event) => (e.target as HTMLElement).closest<HTMLElement>('a[data-wiki]')
function onArticleOver(e: PointerEvent) {
  if (e.pointerType !== 'mouse') return
  window.clearTimeout(hoverTimer)
  const a = linkOf(e)
  if (a) hoverTimer = window.setTimeout(() => g.prefetch(a.dataset.wiki!), 90)
}
function onArticleDown(e: PointerEvent) {
  const a = linkOf(e)
  if (a) g.prefetch(a.dataset.wiki!)
}

/**
 * 把目標捲進畫面。上方的圖片可能晚一點才載入、把版面撐開，
 * 所以之後再檢查幾次，跑掉了就再對準（玩家自己滾動就不再插手）。
 */
let revealTimers: number[] = []
function cancelReveal() {
  revealTimers.forEach((t) => window.clearTimeout(t))
  revealTimers = []
}
function reveal(el: Element, block: 'center' | 'start' = 'center') {
  cancelReveal()
  el.scrollIntoView({ block })
  for (const ms of [150, 400, 800, 1400]) {
    revealTimers.push(
      window.setTimeout(() => {
        const box = article.value?.getBoundingClientRect()
        if (!box || !el.isConnected) return
        const r = el.getBoundingClientRect()
        const off =
          block === 'start' ? Math.abs(r.top - box.top) > 24 : r.top < box.top + box.height * 0.15 || r.bottom > box.bottom - box.height * 0.15
        if (off) el.scrollIntoView({ block })
      }, ms),
    )
  }
}

/* 捲動時游標底下的連結不要一直變色：捲動中暫時不反應滑鼠 */
const scrolling = ref(false)
let scrollTimer: number | undefined
function onScroll() {
  scrolling.value = true
  window.clearTimeout(scrollTimer)
  scrollTimer = window.setTimeout(() => (scrolling.value = false), 160)
}

/* ───────── 頁內找連結（不是搜尋維基百科，只找這一頁可以點的連結） ───────── */
const finder = ref<HTMLInputElement | null>(null)
const query = ref('')
const hits = shallowRef<HTMLElement[]>([])
const hitIdx = ref(0)
let searchTimer: number | undefined

function clearHits() {
  for (const el of hits.value) el.classList.remove('hit', 'hit-cur')
  hits.value = []
  hitIdx.value = 0
}
function runSearch() {
  clearHits()
  const q = query.value.trim().toLowerCase()
  if (!q || !article.value) return
  // 只比對畫面上看得到的連結文字，不比對連結背後的條目名稱：
  // 例如「Q」連到「點 (印刷)」，搜「印刷」找到「Q」會讓人看不懂（2026-12-15 使用者回報）
  const list = [...article.value.querySelectorAll<HTMLElement>('a.wl')].filter((a) =>
    (a.textContent || '').toLowerCase().includes(q),
  )
  for (const el of list) el.classList.add('hit')
  hits.value = list
  focusHit(0)
}
function focusHit(i: number) {
  const list = hits.value
  if (!list.length) return
  list[hitIdx.value]?.classList.remove('hit-cur')
  hitIdx.value = (i + list.length) % list.length
  const el = list[hitIdx.value]!
  el.classList.add('hit-cur')
  reveal(el)
}
watch(query, () => {
  window.clearTimeout(searchTimer)
  searchTimer = window.setTimeout(runSearch, 120)
})
function onFindKey(e: KeyboardEvent) {
  if (e.isComposing) return
  if (e.key === 'Escape') {
    closeFind()
    return
  }
  if (e.key !== 'Enter') return
  e.preventDefault()
  const cur = hits.value[hitIdx.value]
  // Ctrl／⌘＋Enter：直接點目前這個連結
  if ((e.ctrlKey || e.metaKey) && cur?.dataset.wiki) return void g.go(cur.dataset.wiki)
  focusHit(hitIdx.value + (e.shiftKey ? -1 : 1))
}
const findLabel = computed(() => {
  if (!query.value.trim()) return ''
  return hits.value.length ? `${hitIdx.value + 1}/${hits.value.length}` : '沒有'
})
/**
 * 找連結平常收起來（2026-12-14 使用者要求），按放大鏡才展開。
 * 電腦（有滑鼠）一直展開：它就擺在標題列右邊，不佔內文空間，換頁時游標也自動放進去。
 */
const findOpen = ref(finePointer)
function openFind() {
  findOpen.value = true
  nextTick(() => {
    finder.value?.focus()
    finder.value?.select()
  })
}
function closeFind() {
  query.value = ''
  if (!finePointer) findOpen.value = false
}
/* Ctrl／⌘＋F 改成跳到「找連結」 */
function onGlobalKey(e: KeyboardEvent) {
  if (phase.value === 'play' && (e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') {
    e.preventDefault()
    openFind()
  }
}
onMounted(() => window.addEventListener('keydown', onGlobalKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onGlobalKey))

// 換頁：回到最上面、清掉搜尋並收起來（手機）、（電腦）游標放回「找連結」
watch(page, () => {
  cancelReveal()
  hits.value = []
  query.value = ''
  if (!finePointer) findOpen.value = false
  nextTick(() => {
    article.value?.scrollTo({ top: 0 })
    if (phase.value === 'play' && finePointer) finder.value?.focus()
  })
})
watch(phase, (p) => {
  if (p === 'play' && finePointer) nextTick(() => finder.value?.focus())
})
/* ───────── 提示：這頁有通往終點的連結就發光 ───────── */
function markGoal() {
  const set = new Set(hintTargets.value)
  article.value?.querySelectorAll<HTMLElement>('a.wl').forEach((a) => a.classList.toggle('goal-link', set.has(a.dataset.wiki!)))
}
watch([hintTargets, page], () => nextTick(markGoal))
function showGoal() {
  const el = article.value?.querySelector('a.goal-link')
  if (el) reveal(el)
}

const wikiUrl = (title: string) => `https://zh.wikipedia.org/zh-tw/${encodeURIComponent(title.replace(/ /g, '_'))}`

/* ───────── 顯示 ───────── */
const clock = computed(() => {
  const s = Math.ceil(timeLeft.value)
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
})
const urgent = computed(() => phase.value === 'play' && timeLeft.value <= 30)
const usedSec = computed(() => Math.round((rule.value.limitSec - timeLeft.value) * 10) / 10)
const extra = computed(() => Math.max(0, steps.value - (pair.value?.shortest ?? 0)))
const resultTitle = computed(() => (completed.value ? 'GOAL!' : gaveUp.value ? 'GIVE UP' : 'TIME UP!'))
/** 路線列太長時只顯示最後幾步 */
const PATH_SHOW = 7
const pathTail = computed(() => path.value.slice(-PATH_SHOW))
const pathHidden = computed(() => Math.max(0, path.value.length - PATH_SHOW))

/** 過關分：入門級固定，其他依最短步數 */
const baseText = computed(() => {
  const lo = wikiBase(rule.value.min)
  const hi = wikiBase(rule.value.max)
  return lo === hi ? `${lo}` : `${lo}～${hi}（最短步數越多越高）`
})

/* ───────── 成績圖（utils/shareCard.ts） ───────── */
const shareImg = useShareImage()
/**
 * 成績圖要不要畫出自己走的路線（2026-12-15 使用者要求：分享時可以不暴雷）。
 * 預設「不顯示」；選擇記在這台裝置。
 */
const SHARE_PATH_KEY = 'arcade.wiki.sharePath'
const sharePath = ref(false)
onMounted(() => {
  sharePath.value = localStorage.getItem(SHARE_PATH_KEY) === '1'
})
function setSharePath(on: boolean) {
  sharePath.value = on
  try {
    localStorage.setItem(SHARE_PATH_KEY, on ? '1' : '0')
  } catch {
    /* 無痕模式存不了就算了 */
  }
}
function shareResult() {
  void shareImg.run(game.title, () => {
    const p = pair.value!
    const route = path.value.map((s, k) => ({ imgs: [], text: k ? `${s.back ? '↩' : '→'} ${s.display}` : s.display }))
    if (!completed.value) route.push({ imgs: [], text: `⋯ ${p.end}` })
    return {
      game: `${game.title}・${rule.value.name}`,
      title: resultTitle.value,
      big: completed.value ? String(points.value) : undefined,
      bigUnit: '分',
      lines: [
        `${p.start} → ${p.end}`,
        completed.value ? `${usedSec.value} 秒・${steps.value} 步（最短 ${p.shortest} 步）` : `走了 ${steps.value} 步，還沒走到`,
        ...(sharePath.value ? [] : ['路線保密中，換你挑戰看看！']),
      ],
      record: newRecord.value,
      sections: sharePath.value ? [{ heading: '你走的路線', layout: 'flow' as const, items: route }] : [],
    }
  })
}
</script>

<template>
  <main v-if="!playing" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6">
    <HiScoreBanner :label="hiLabel" :note="best?.note" />
    <ModeSelect :title="game.title" :subtitle="game.subtitle" :duel="false" @start="begin">
      <div class="levels" role="radiogroup" aria-label="難度">
        <button
          v-for="l in levels"
          :key="l.id"
          type="button"
          role="radio"
          class="lv"
          :class="{ on: level === l.id }"
          :aria-checked="level === l.id"
          @click="setLevel(l.id)"
        >
          {{ l.name }}
        </button>
      </div>
    </ModeSelect>
    <details class="rules px-panel">
      <summary class="px-kicker cursor-pointer">遊戲規則</summary>
      <ul v-no-orphan class="mt-3 grid gap-1 text-sm text-[var(--c-dim)]">
        <li>・每局隨機抽一組起點和終點，{{ rule.name }}共 {{ WIKI_PAIR_COUNT[level] }} 組。</li>
        <li>・從起點的維基百科條目出發，<b class="text-[var(--c-white)]">只能點內文裡的連結</b>，走到終點條目就過關。</li>
        <li>・{{ rule.name }}限時 {{ limitMin }} 分鐘；等頁面載入的時間不算。<b class="text-[var(--c-white)]">需要網路</b>（條目即時從中文維基百科抓）。</li>
        <li>・每點一次連結算一步，按「上一頁」也算一步。</li>
        <li>・每組都事先算過，一定走得到終點。</li>
        <li>・走到「有通往終點連結」的頁面時，上方會出現提示，那個連結也會發光。</li>
        <li>・「找連結」可以搜尋這一頁的連結（手機要先按標題旁的放大鏡），用 ▲ ▼ 切換；點目錄只會捲動，不算步數。</li>
        <li class="kb-only">・鍵盤：Ctrl／⌘＋F 跳到找連結，Enter 下一個、Ctrl／⌘＋Enter 直接點。</li>
        <li>・{{ rule.name }}積分：過關 {{ baseText }}＋越快越多（最多 {{ rule.timeBonus }}，{{ rule.timeFullSec }} 秒以上沒有）＋越接近最短路線越多（最多 {{ rule.stepBonus }}，多 {{ rule.extraWorst }} 步以上沒有），滿分 {{ wikiMaxPoints(rule) }}。每個難度各記一筆最佳紀錄；沒走到不記分。</li>
        <li class="mt-2 text-xs">・條目內容來自中文維基百科，依 CC BY-SA 4.0 授權使用。</li>
      </ul>
    </details>
    <NuxtLink to="/" class="text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 回首頁</NuxtLink>
  </main>

  <main v-else class="wiki" data-in-game :data-nav-lock="showResult ? undefined : ''" :data-nav-wait="phase === 'over' && !showResult ? '' : undefined">
    <header class="top">
      <button class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="quit">✕ 離開</button>
      <PixelTitle class="top-title" :text="game.title" size="clamp(20px, 2.4vw, 34px)" />
      <p class="hi px-num">
        <span class="hi-k">BEST</span> <b>{{ hiLabel }}</b>
      </p>
    </header>

    <section v-if="pair" class="hud">
      <div class="goal px-panel">
        <p class="px-label">起點</p>
        <p class="goal-from">{{ pair.start }}</p>
        <p class="arrow">▼</p>
        <p class="px-label">終點</p>
        <p class="goal-to">{{ pair.end }}</p>
        <p v-if="intro" class="goal-intro">{{ intro }}</p>
      </div>

      <div class="meter px-panel" :class="{ urgent }">
        <p class="px-label">TIME</p>
        <p class="clock px-num" :class="{ blink: urgent }">{{ clock }}</p>
      </div>
      <div class="meter px-panel">
        <p class="px-label">STEPS</p>
        <p class="clock px-num">{{ steps }}</p>
        <p class="px-label px-num shortest">最短 {{ pair.shortest }} 步</p>
      </div>

      <div class="actions">
        <button class="px-btn back-btn" :disabled="!canBack" @click="g.back()">← 上一頁<span class="plus">（+1 步）</span></button>
        <button class="px-btn px-btn--ghost px-btn--sm" :disabled="phase !== 'play'" @click="surrender">投降</button>
      </div>

      <ol class="path">
        <li v-if="pathHidden" class="more">…{{ pathHidden }}</li>
        <li v-for="(s, k) in pathTail" :key="k" :class="{ back: s.back, cur: k === pathTail.length - 1 }">
          <span v-if="s.back" class="px-num">↩</span>{{ s.display }}
        </li>
      </ol>
    </section>

    <section class="reader px-panel">
      <div v-if="page" class="reader-head">
        <h1 class="page-title">{{ page.display }}</h1>
        <button v-if="!findOpen" type="button" class="find-toggle" :disabled="phase !== 'play'" @click="openFind">
          <svg viewBox="0 0 16 16" aria-hidden="true" shape-rendering="crispEdges"><path d="M5 1h5v1h1v1h1v5h-1v1h-1v1H5V9H4V8H3V3h1V2h1zm0 2v5h5V3zm6 7h2v1h1v1h1v2h-2v-1h-1v-1h-1z" /></svg>
          找連結
        </button>
        <label v-else class="finder">
          <span class="px-label">找連結</span>
          <input
            ref="finder"
            v-model="query"
            class="finder-input"
            type="search"
            enterkeyhint="next"
            placeholder="輸入字詞…"
            autocomplete="off"
            spellcheck="false"
            :disabled="phase !== 'play'"
            @keydown="onFindKey"
          >
          <span class="finder-count px-num">{{ findLabel }}</span>
          <button type="button" class="find-step" :disabled="hits.length < 2" aria-label="上一個" @click="focusHit(hitIdx - 1)">▲</button>
          <button type="button" class="find-step" :disabled="hits.length < 2" aria-label="下一個" @click="focusHit(hitIdx + 1)">▼</button>
          <button v-if="!finePointer" type="button" class="find-step find-close" aria-label="收起找連結" @click="closeFind">✕</button>
        </label>
      </div>
      <Transition name="drop">
        <div v-if="hintTargets.length && phase === 'play' && pair" class="hint-bar">
          <span class="hint-icon px-num">!</span>
          <span class="hint-text">這一頁有通往終點「<b>{{ pair.end }}</b>」的連結！</span>
          <button class="px-btn px-btn--sm" @click="showGoal">帶我過去</button>
        </div>
      </Transition>
      <div
        v-if="page"
        ref="article"
        class="article"
        :class="{ scrolling }"
        @click="onArticleClick"
        @auxclick.prevent
        @scroll.passive="onScroll"
        @pointerover="onArticleOver"
        @pointerdown="onArticleDown"
        @wheel.passive="cancelReveal"
        @touchstart.passive="cancelReveal"
      >
        <!-- eslint-disable-next-line vue/no-v-html -->
        <div class="wiki-body" v-html="page.html" />
        <!-- 只寫台灣正體的條目名稱：正式標題可能是簡體（例：短视频），不顯示出來 -->
        <p class="credit">
          本頁文字取自中文維基百科（zh.wikipedia.org）〈{{ page.display }}〉條目，依 CC BY-SA 4.0
          授權使用。為了遊戲，本頁移除了註腳、參考資料與外部連結，並把條目連結改成遊戲內跳轉；圖片授權請見各圖片在維基共享資源的說明頁。
        </p>
      </div>
      <p v-if="loading && phase === 'play'" class="loading"><span class="blink">LOADING…</span></p>
      <p v-if="loadError && phase === 'play'" class="toast">{{ loadError }}</p>
    </section>

    <!-- 開場：亮出題目、倒數 -->
    <div v-if="phase === 'ready' && pair" class="result-wrap">
      <section class="intro px-panel px-panel--hot" data-nav-scope>
        <p class="px-kicker">從</p>
        <p class="big-from">{{ pair.start }}</p>
        <p class="px-kicker mt-2">走到</p>
        <p class="big-to">{{ pair.end }}</p>
        <p v-if="intro" class="mt-3 text-sm text-[var(--c-dim)]">{{ intro }}</p>
        <p class="mt-4 text-[var(--c-white)]">{{ rule.name }}・最短 {{ pair.shortest }} 步就到得了，限時 {{ limitMin }} 分鐘</p>
        <p v-if="loadError" class="mt-4 text-[var(--c-red)]">{{ loadError }}</p>
        <div v-if="loadError" class="mt-3 flex justify-center gap-3">
          <button class="px-btn" data-nav-default @click="g.prepare()">重試</button>
          <button class="px-btn px-btn--ghost" @click="toMenu">選單</button>
        </div>
        <p v-else-if="countdown > 0" class="count px-num">{{ countdown }}</p>
        <p v-else class="mt-6 blink text-[var(--c-cyan)]">準備起點頁面…</p>
      </section>
    </div>

    <!-- 結算 -->
    <div v-if="phase === 'over' && pair && showResult" class="result-wrap">
      <section class="result px-panel px-panel--hot" data-nav-scope>
        <p v-if="recordOn" class="new-record stamp px-num">★ NEW RECORD ★</p>
        <PixelTitle :text="resultTitle" size="clamp(36px, 5vw, 64px)" />
        <p class="mt-2 text-[var(--c-dim)]">{{ pair.start }} → {{ pair.end }}</p>

        <div class="stats">
          <div>
            <p class="px-label">時間</p>
            <p class="stat px-num">{{ completed ? `${usedSec}s` : '—' }}</p>
          </div>
          <div>
            <p class="px-label">步數</p>
            <p class="stat px-num">{{ steps }}</p>
            <p class="px-label px-num">最短 {{ pair.shortest }}{{ completed ? `・多 ${extra} 步` : '' }}</p>
          </div>
          <div>
            <p class="px-label">積分</p>
            <p class="stat pts px-num">{{ completed ? points : '—' }}</p>
          </div>
        </div>

        <!-- 標明這是玩家自己走的路線，不是標準答案 -->
        <p class="route-label px-label">你走的路線</p>
        <ol class="route" data-nav-skip>
          <li v-for="(s, k) in path" :key="k" :class="{ back: s.back }">
            <span v-if="k" class="sep px-num">{{ s.back ? '↩' : '→' }}</span>
            <a :href="wikiUrl(s.title)" target="_blank" rel="noopener">{{ s.display }}</a>
          </li>
          <li v-if="!completed" class="miss"><span class="sep px-num">⋯</span>{{ pair.end }}</li>
        </ol>

        <p class="mt-2 text-xs text-[var(--c-dim)]">點條目名稱可以看維基百科原文（CC BY-SA 4.0）</p>
        <!-- 成績圖要不要畫路線：分享時可以不暴雷 -->
        <div class="share-path" role="radiogroup" aria-label="成績圖要不要顯示路線">
          <span class="px-label">成績圖</span>
          <button type="button" role="radio" class="sp-opt" :class="{ on: !sharePath }" :aria-checked="!sharePath" @click="setSharePath(false)">不顯示路線</button>
          <button type="button" role="radio" class="sp-opt" :class="{ on: sharePath }" :aria-checked="sharePath" @click="setSharePath(true)">顯示我的路線</button>
        </div>
        <ResultNext :lock-left="lockLeft" :share="{ busy: shareImg.busy.value, note: shareImg.note.value }" @again="again" @menu="toMenu" @share="shareResult" />
      </section>
    </div>
  </main>
</template>

<style scoped>
.rules {
  width: min(560px, 100%);
  padding: 1rem 1.25rem;
}
.levels {
  margin-top: 1.25rem;
  display: grid;
  /* 有題目的難度幾個就分幾欄 */
  grid-auto-flow: column;
  grid-auto-columns: 1fr;
  gap: 0.5rem;
}
.lv {
  min-height: 44px;
  padding: 0.5rem 0.25rem;
  border: 3px solid var(--c-blue);
  color: var(--c-white);
  line-height: 1.4;
}
.lv.on {
  border-color: var(--c-yellow);
  color: var(--c-yellow);
}
.hi-k {
  color: var(--c-orange);
  letter-spacing: 0.15em;
}

.wiki {
  display: grid;
  grid-template-columns: minmax(240px, 300px) 1fr;
  grid-template-rows: auto 1fr;
  height: 100dvh;
  /* 底部多留 22px 給背景音樂 credit（BgmCredit） */
  padding: 1.5vh 2vw calc(1.5vh + 22px);
  gap: 1.2vh 1.5vw;
}
.top {
  grid-column: 1 / -1;
  display: flex;
  align-items: center;
  gap: 1.25rem;
}
.hi {
  margin-left: auto;
  font-size: clamp(16px, 1.6vw, 22px);
}
.hi b {
  color: var(--c-yellow);
  font-size: 1.3em;
}

/* ───────── 左側 HUD ───────── */
.hud {
  min-height: 0;
  overflow: auto;
  display: flex;
  flex-direction: column;
  gap: 0.9rem;
}
.goal {
  padding: 0.9rem 1rem;
  text-align: center;
}
.goal-from {
  font-size: 18px;
  color: var(--c-white);
}
.arrow {
  margin: 0.2rem 0;
  color: var(--c-dim);
  font-size: 12px;
}
.goal-to {
  font-size: clamp(24px, 2.2vw, 32px);
  font-weight: 700;
  color: var(--c-yellow);
  text-shadow: 3px 3px 0 var(--c-blue);
}
.goal-intro {
  margin-top: 0.5rem;
  font-size: 12px;
  line-height: 1.6;
  color: var(--c-dim);
  text-align: left;
  display: -webkit-box;
  -webkit-line-clamp: 4;
  -webkit-box-orient: vertical;
  overflow: hidden;
}
.meter {
  padding: 0.6rem 1rem;
  text-align: center;
}
.clock {
  font-size: clamp(32px, 3.4vw, 48px);
  font-weight: 700;
  line-height: 1.1;
  color: var(--c-white);
}
.meter.urgent {
  border-color: var(--c-red);
}
.meter.urgent .clock {
  color: var(--c-red);
}
.actions {
  display: grid;
  gap: 0.6rem;
}
.path {
  display: flex;
  flex-direction: column;
  gap: 0.25rem;
  font-size: 13px;
  color: var(--c-dim);
}
.path li {
  padding-left: 0.9rem;
  border-left: 3px solid var(--c-blue);
}
.path li.back {
  color: var(--c-dim);
  opacity: 0.8;
}
.path li.cur {
  color: var(--c-white);
  border-left-color: var(--c-cyan);
}
.path .more {
  border-left-style: dashed;
}

/* ───────── 條目內文 ───────── */
.reader {
  position: relative;
  min-height: 0;
  display: flex;
  flex-direction: column;
  padding: 0;
  overflow: hidden;
}
.reader-head {
  display: flex;
  align-items: center;
  gap: 1rem;
  padding: 0.7rem 1.5rem 0.6rem;
  border-bottom: 3px solid var(--c-blue);
}
.page-title {
  flex: 1;
  min-width: 0;
  font-size: clamp(24px, 2.2vw, 34px);
  font-weight: 700;
  color: var(--c-white);
}
.finder {
  display: flex;
  align-items: center;
  gap: 0.5rem;
}
.finder-input {
  width: clamp(160px, 16vw, 240px);
  padding: 0.35rem 0.6rem;
  font-size: 16px;
  color: var(--c-white);
  background: rgba(5, 4, 26, 0.8);
  border: 2px solid var(--c-blue);
  outline: none;
}
.finder-input:focus {
  border-color: var(--c-cyan);
  box-shadow: 0 0 10px rgba(70, 242, 255, 0.4);
}
.find-step {
  width: 1.9em;
  height: 1.9em;
  font-size: 12px;
  color: var(--c-cyan);
  background: rgba(5, 4, 26, 0.8);
  border: 2px solid var(--c-blue);
}
.find-toggle {
  display: inline-flex;
  align-items: center;
  gap: 0.4em;
  padding: 0.3em 0.7em;
  font-size: 14px;
  color: var(--c-cyan);
  background: rgba(5, 4, 26, 0.8);
  border: 2px solid var(--c-blue);
  white-space: nowrap;
}
.find-toggle svg {
  width: 1.1em;
  height: 1.1em;
  fill: currentColor;
}
.find-toggle:disabled {
  opacity: 0.4;
}
.find-close {
  color: var(--c-dim);
}
.find-step:disabled {
  opacity: 0.35;
}
.finder-input::-webkit-search-cancel-button {
  filter: invert(1);
}
.finder-count {
  min-width: 3.5em;
  font-size: 14px;
  color: var(--c-yellow);
}
/*
 * 內文：系統字型＋淺色紙底、深色字。
 * 維基條目裡很多表格、資訊框、導覽框自帶「淺色底」的行內樣式，
 * 放在深色底上會變成白底淺字看不清楚，所以內文區照維基原本的淺色底來排。
 */
.article {
  /* 維基內文是唯一不用點陣效果的地方：要好讀 */
  -webkit-font-smoothing: antialiased;
  text-rendering: optimizeLegibility;
  flex: 1;
  min-height: 0;
  overflow-y: auto;
  padding: 1rem 1.5rem 2rem;
  font-family: system-ui, -apple-system, 'PingFang TC', 'Noto Sans TC', 'Microsoft JhengHei', sans-serif;
  font-size: 17px;
  line-height: 1.8;
  letter-spacing: 0.02em;
  color: #1f1d2b;
  background: #f7f5ef;
  overflow-wrap: anywhere;
}
.article.scrolling :deep(a) {
  pointer-events: none;
}
.credit {
  clear: both;
  margin-top: 2.5rem;
  padding-top: 0.75rem;
  border-top: 1px dashed #c9c4dc;
  font-size: 12px;
  line-height: 1.6;
  color: #6b6880;
}
.hint-bar {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  padding: 0.5rem 1.5rem;
  font-size: 16px;
  color: #111;
  background: var(--c-yellow);
  border-bottom: 3px solid var(--c-orange);
}
.hint-bar b {
  font-weight: 800;
}
.hint-bar .px-btn {
  margin-left: auto;
}
.hint-icon {
  display: grid;
  place-items: center;
  width: 1.6em;
  height: 1.6em;
  font-weight: 700;
  color: var(--c-yellow);
  background: #111;
  animation: blink 0.8s steps(2) infinite;
}
@keyframes blink {
  50% {
    opacity: 0.3;
  }
}
.drop-enter-active,
.drop-leave-active {
  transition:
    opacity 0.15s,
    transform 0.15s;
}
.drop-enter-from,
.drop-leave-to {
  opacity: 0;
  transform: translateY(-8px);
}
.loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 1.5rem;
  color: var(--c-cyan);
  background: rgba(5, 4, 26, 0.55);
}
.toast {
  position: absolute;
  left: 50%;
  bottom: 1rem;
  transform: translateX(-50%);
  padding: 0.5rem 1rem;
  color: var(--c-white);
  background: rgba(120, 20, 30, 0.92);
  border: 2px solid var(--c-red);
}

.article :deep(p),
.article :deep(ul),
.article :deep(ol),
.article :deep(dl),
.article :deep(blockquote) {
  margin: 0 0 0.9em;
}
.article :deep(ul) {
  list-style: square;
  padding-left: 1.5em;
}
.article :deep(ol) {
  list-style: decimal;
  padding-left: 1.8em;
}
.article :deep(h2),
.article :deep(h3),
.article :deep(h4) {
  margin: 1.4em 0 0.5em;
  font-weight: 700;
  color: #2a1257;
}
.article :deep(h2) {
  font-size: 24px;
  padding-bottom: 0.2em;
  border-bottom: 2px solid #c9c4dc;
}
.article :deep(h3) {
  font-size: 20px;
}
.article :deep(h4) {
  font-size: 18px;
}
.article :deep(a.wl) {
  color: #1d4ed8;
  text-decoration: underline;
  text-decoration-thickness: 1px;
  text-underline-offset: 3px;
  cursor: pointer;
}
.article :deep(a.wl:hover) {
  color: #c2410c;
  text-decoration-thickness: 2px;
}
.article :deep(a.wl.hit) {
  background: rgba(255, 200, 0, 0.35);
  box-shadow: 0 0 0 2px rgba(255, 176, 0, 0.6);
}
.article :deep(a.wl.hit-cur) {
  color: #111;
  background: #ffe81a;
  box-shadow: 0 0 0 3px #ff6a13;
  text-decoration: none;
}
/* 通往終點的連結（提示） */
.article :deep(a.wl.goal-link) {
  color: #111;
  background: #ffd84d;
  box-shadow: 0 0 0 3px #ff6a13;
  text-decoration: none;
  animation: goal-pulse 0.9s ease-in-out infinite alternate;
}
@keyframes goal-pulse {
  from {
    box-shadow: 0 0 0 2px #ff6a13;
  }
  to {
    box-shadow:
      0 0 0 5px #ff6a13,
      0 0 14px 6px rgba(255, 106, 19, 0.55);
  }
}
/* 目錄 */
.article :deep(.toc) {
  display: inline-block;
  min-width: 240px;
  max-width: 100%;
  margin: 0.25rem 0 1.25rem;
  padding: 0.6rem 1.1rem 0.7rem;
  font-size: 15px;
  line-height: 1.7;
  background: #eeebf7;
  border: 1px solid #c9c4dc;
}
.article :deep(.toc summary) {
  cursor: pointer;
  font-weight: 700;
}
.article :deep(.toc ol) {
  margin: 0.4rem 0 0;
  padding: 0;
  list-style: none;
}
.article :deep(.toc .toc-l1) {
  padding-left: 1.3em;
}
.article :deep(.toc .toc-l2) {
  padding-left: 2.6em;
}
.article :deep(.toc-link) {
  color: #1d4ed8;
  cursor: pointer;
}
.article :deep(.toc-link:hover) {
  color: #c2410c;
}
.article :deep(.toc-num) {
  margin-right: 0.3em;
  color: #6b6880;
}
.article :deep(img) {
  display: inline-block;
  max-width: 100%;
  height: auto;
}
.article :deep(figure),
.article :deep(.thumb) {
  margin: 0 0 1em;
  max-width: 320px;
}
.article :deep(figcaption),
.article :deep(.thumbcaption) {
  font-size: 13px;
  line-height: 1.5;
  color: #55526a;
}
.article :deep(table) {
  margin: 0 0 1em;
  border-collapse: collapse;
  font-size: 14px;
  line-height: 1.5;
}
.article :deep(th),
.article :deep(td) {
  padding: 0.3em 0.5em;
  border: 1px solid #c9c4dc;
  vertical-align: top;
}
.article :deep(th) {
  background: #eae7f5;
}
.article :deep(.infobox) {
  float: right;
  clear: right;
  width: min(320px, 40%);
  margin: 0 0 1em 1.25em;
  background: #f1eff8;
}
.article :deep(.navbox),
.article :deep(.navbox-styles) {
  width: 100%;
  font-size: 13px;
}
/* 導覽框左欄標題在手機上太窄，會變成一行一個字（孤字）：至少留 5 個字寬，表格太寬就左右滑 */
.article :deep(.navbox th),
.article :deep(.navbox-group) {
  min-width: 5em;
  text-wrap: balance;
}
.article :deep(.hatnote) {
  font-size: 14px;
  color: #55526a;
  padding-left: 1.5em;
}
.article :deep(.mw-heading) {
  clear: both;
}

/* ───────── 開場、結算 ───────── */
.result-wrap {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  background: rgba(5, 4, 26, 0.78);
}
.intro {
  width: min(640px, 100%);
  padding: 2rem 2.5rem;
  text-align: center;
}
.big-from {
  font-size: clamp(28px, 3vw, 40px);
  color: var(--c-white);
}
.big-to {
  font-size: clamp(40px, 5vw, 68px);
  font-weight: 700;
  color: var(--c-yellow);
  text-shadow: 4px 4px 0 var(--c-blue);
}
.count {
  margin-top: 1rem;
  font-size: 72px;
  font-weight: 700;
  color: var(--c-cyan);
}
.result {
  width: min(900px, 100%);
  max-height: 100%;
  overflow: auto;
  padding: 1.5rem 2rem 1.25rem;
  text-align: center;
}
.new-record {
  margin-bottom: 0.5rem;
  font-size: 20px;
  font-weight: 700;
  color: var(--c-orange);
  letter-spacing: 0.2em;
}
.stats {
  margin-top: 1.25rem;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 1rem;
}
.stat {
  font-size: 40px;
  font-weight: 700;
  color: var(--c-white);
}
.stat.pts {
  color: var(--c-yellow);
}
.route-label {
  margin-top: 1.25rem;
}
.share-path {
  margin-top: 1rem;
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 0.4rem 0.5rem;
}
.sp-opt {
  padding: 0.3rem 0.75rem;
  font-size: 14px;
  color: var(--c-dim);
  background: transparent;
  border: 2px solid var(--c-blue);
}
.sp-opt.on {
  color: var(--c-night);
  background: var(--c-cyan);
  border-color: var(--c-cyan);
}
@media (hover: hover) and (pointer: fine) {
  .sp-opt:not(.on):hover {
    color: var(--c-white);
    border-color: var(--c-cyan);
  }
}
.route {
  margin-top: 0.4rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 0.35rem 0.5rem;
  font-size: 15px;
}
.route li {
  color: #c9c6e8;
}
/* 按「上一頁」回到的條目：灰色、不搶眼（原本橘紅色，太醒目，像是正確答案） */
.route li.back {
  color: var(--c-dim);
}
.route li.miss {
  color: var(--c-dim);
}
.route a {
  color: inherit;
  text-decoration: underline;
  text-underline-offset: 3px;
}
.route a:hover {
  color: var(--c-cyan);
}
.route .sep {
  margin-right: 0.5rem;
  color: var(--c-dim);
}

/* ───────── 手機直向（2026-12-14 通用版） ───────── */
@media (max-aspect-ratio: 4/5), (max-width: 760px) {
  .wiki {
    grid-template-columns: minmax(0, 1fr);
    grid-template-rows: auto auto minmax(0, 1fr);
    padding: 8px 8px calc(8px + 22px);
    gap: 6px;
  }
  .top {
    gap: 0.6rem;
  }
  .top :deep(.px-btn) {
    padding-inline: 0.6em;
  }
  .hi {
    font-size: 15px;
  }
  .hud {
    overflow: visible;
    display: grid;
    grid-template-columns: auto auto minmax(0, 1fr);
    gap: 6px;
  }
  .goal {
    grid-column: 1 / -1;
    display: flex;
    flex-wrap: wrap;
    align-items: baseline;
    justify-content: center;
    gap: 0.1rem 0.5rem;
    padding: 0.4rem 0.6rem;
  }
  .goal .px-label,
  .goal-intro,
  .path,
  .shortest {
    display: none;
  }
  .goal-from {
    font-size: 15px;
  }
  .arrow {
    margin: 0;
    font-size: 11px;
    transform: rotate(-90deg);
  }
  .goal-to {
    font-size: 20px;
    text-shadow: 2px 2px 0 var(--c-blue);
  }
  .meter {
    display: flex;
    align-items: center;
    gap: 0.4rem;
    padding: 0.3rem 0.6rem;
  }
  .clock {
    font-size: 22px;
  }
  /* 2026-12-14：iPhone 16 上「上一頁」比時間、步數框高又帶外凸陰影，看起來跑版 → 同一排等高、拿掉陰影 */
  .actions {
    grid-template-columns: minmax(0, 1fr) auto;
    align-items: stretch;
    gap: 6px;
  }
  .actions .px-btn {
    min-width: 0;
    height: 100%;
    padding: 0 0.6em;
    font-size: 14px;
    letter-spacing: 0;
    white-space: nowrap;
    border-width: 2px;
    box-shadow: none;
  }
  .actions .px-btn:active:not(:disabled) {
    transform: translate(1px, 1px);
    box-shadow: none;
  }
  .back-btn .plus {
    display: none;
  }
  .reader-head {
    flex-wrap: wrap;
    gap: 0.35rem 0.75rem;
    padding: 0.45rem 0.75rem;
  }
  .page-title {
    font-size: 20px;
    overflow: hidden;
    text-overflow: ellipsis;
    white-space: nowrap;
  }
  .finder {
    flex: 1 1 100%;
    min-width: 0;
  }
  .finder .px-label {
    display: none;
  }
  .finder-input {
    flex: 1;
    min-width: 0;
    width: auto;
  }
  .finder-count {
    min-width: 2.8em;
    font-size: 13px;
  }
  .hint-bar {
    flex-wrap: wrap;
    gap: 0.4rem 0.6rem;
    padding: 0.4rem 0.75rem;
    font-size: 14px;
  }
  .hint-text {
    flex: 1;
    min-width: 0;
  }
  .article {
    padding: 0.75rem 1rem 2rem;
    font-size: 16px;
    line-height: 1.75;
  }
  .article :deep(.infobox) {
    float: none;
    width: auto;
    margin: 0 0 1em;
  }
  .article :deep(table) {
    display: block;
    max-width: 100%;
    overflow-x: auto;
  }
  .article :deep(figure),
  .article :deep(.thumb),
  .article :deep(.tright),
  .article :deep(.tleft) {
    float: none;
    margin-inline: 0;
  }
  .article :deep(h2) {
    font-size: 20px;
  }
  .result-wrap {
    padding: 0.75rem;
  }
  .intro {
    padding: 1.5rem 1rem;
  }
  .result {
    padding: 1.25rem 1rem 1rem;
  }
  .stats {
    gap: 0.5rem;
  }
  .stat {
    font-size: 28px;
  }
}
</style>
