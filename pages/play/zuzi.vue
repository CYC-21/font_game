<script setup lang="ts">
import type { Player } from '~/types'
import { getGame } from '~/utils/games'
import { useBgm } from '~/utils/bgm'
import { ZUZI } from '~/utils/scoring'
import { ZUZI_WORDS } from '~/utils/zuziBank'
import { BOARD_H, BOARD_W, ZUZI_TRAVEL_FIRST } from '~/composables/useZuziGame'

// 背景音樂（循環播放；credit 顯示在畫面底部，見 utils/bgm.ts）
useBgm('zuzi')

// 整頁禁止選取：手指沒按準方向鍵、按在旁邊時，長按會變成選取文字（.no-select 在 assets/css/main.css）
// 掛在 body：iOS 長按空白處會去選附近的字，只擋按鈕區或遊戲區不夠
useHead({ bodyAttrs: { class: 'no-select' } })

const game = getGame('zuzi')!
const g = useZuziGame()
const { phase, lanes, loadError, banner } = g

const boardRatio = BOARD_W / BOARD_H

/** 鍵盤提示（電腦才顯示） */
const KEY_HINTS = [
  ['A D／← →', '對準'],
  ['S／↓', '加速'],
  ['空白／Enter', '停住'],
]

/* ───────── 這台裝置的最佳紀錄 ───────── */
const { best, submit } = useBest('zuzi')
const hiLabel = computed(() => (best.value ? `${best.value.value}` : '----'))
const newRecord = ref(false)

/* ───────── 流程 ───────── */
const playing = computed(() => phase.value !== 'idle')
let lastPlayers: Player[] = []

function begin(payload: { players: Player[] }) {
  newRecord.value = false
  lastPlayers = payload.players
  void g.start(payload.players)
}

function toMenu() {
  g.stop()
}

function again() {
  g.stop()
  begin({ players: lastPlayers })
}

/** 離開：遊戲先暫停，再問要不要離開 */
async function quit() {
  if (phase.value === 'over') return toMenu()
  g.setPaused(true)
  const ok = await askConfirm({ text: '確定離開？這一局不會記錄。', ok: '離開', cancel: '繼續玩' })
  if (ok) return toMenu()
  // 等兩格再恢復：按「繼續玩」的那一下不會被遊戲當成停住
  requestAnimationFrame(() => requestAnimationFrame(() => g.setPaused(false)))
}

watch(phase, (p) => {
  navRefresh()
  if (p !== 'over') return
  const l = lanes.value[0]
  if (l) newRecord.value = submit(l.points, `「${g.word.value}」吻合度 ${l.accuracy.toFixed(1)}%・時間加分 +${l.speedPoints}`)
})

/* 結算節奏：慶祝播完才開成績、「再玩一次」先鎖一下、新紀錄蓋章（composables/useResultStage.ts） */
const { show: showResult, recordOn, lockLeft } = useResultStage({
  over: () => phase.value === 'over',
  record: () => (newRecord.value ? `${lanes.value[0]?.points ?? 0} 分` : null),
})

/** 題目字（字格、開場字條）跟出題字型一致 */
const glyphStyle = computed(() => ({ fontFamily: `"${g.glyph.value.family}", var(--font-display)`, fontWeight: g.glyph.value.weight }))

const resultTitle = computed(() => (lanes.value[0]?.grade?.mark === 'YBSG' ? 'YBSG!' : 'FINISH!'))

/* ───────── 成績圖（utils/shareCard.ts） ───────── */
const shareImg = useShareImage()
function shareResult() {
  void shareImg.run(game.title, () => {
    const l = lanes.value[0]
    const rs = l?.results ?? []
    const cols = Math.max(4, Math.min(rs.length, 5))
    return {
      game: game.title,
      title: resultTitle.value,
      big: String(l?.points ?? 0),
      bigUnit: '分',
      lines: [`「${g.word.value}」吻合度 ${l?.accuracy.toFixed(1) ?? 0}%`, `吻合 ${l?.accPoints ?? 0} 分＋時間加分 ${l?.speedPoints ?? 0} 分`, `評價 ${l?.grade?.mark ?? '-'}　${l?.grade?.line ?? ''}`.trim()],
      record: newRecord.value,
      sections: [
        { heading: '你拼的字', layout: 'grid' as const, cols, bg: 'dark' as const, items: rs.map((r) => ({ imgs: [r.placed], text: `${r.pct}%`, tone: 'p1' as const })) },
        { heading: '原本的字', layout: 'grid' as const, cols, bg: 'dark' as const, items: rs.map((r) => ({ imgs: [r.original], tone: 'good' as const })) },
      ],
    }
  })
}

/* ───────── 手機按鈕：按住才算（放開、手指滑出按鈕都算放開） ───────── */
function hold(act: 'left' | 'right' | 'drop', e: PointerEvent) {
  ;(e.currentTarget as HTMLElement).setPointerCapture?.(e.pointerId)
  g.press(act, true)
}
function release(act: 'left' | 'right' | 'drop') {
  g.press(act, false)
}
function lockNow() {
  g.tap(0)
}
</script>

<template>
  <main v-if="!playing" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6">
    <HiScoreBanner :label="hiLabel" :note="best?.note" />
    <ModeSelect :title="game.title" :subtitle="game.subtitle" :duel="false" @start="begin" />
    <details class="rules px-panel">
      <summary class="px-kicker cursor-pointer">遊戲規則</summary>
      <ul v-no-orphan class="mt-3 grid gap-1 text-sm text-[var(--c-dim)]">
        <li>・每局從題庫隨機出一個詞（{{ ZUZI_WORDS.length }} 題），每個字一關，會被切成約 5 塊依序落下。</li>
        <li>・淡淡的字是正確位置，左右對準、停在對的高度，拼得越準分數越高；掉到底會自動停。</li>
        <li class="touch-only">・手機：用下方的 ◀ ▶ 對準（按住連續移動）、按住 ▼ 加速，按「停住」或直接點盤面停住。</li>
        <li class="kb-only">・鍵盤：A D 或 ← → 對準、S 或 ↓ 加速、空白鍵或 Enter 停住（也可以點盤面）。Esc 離開。</li>
        <li>・每過一個字落下會加快（同一個字內不變，換字前會預告）；越後面的字在總分的佔比越重。差幾 px 以內都算對齊。</li>
        <li>・吻合分：吻合度 {{ ZUZI.floor }}% 以下 0 分、{{ ZUZI.ceil }}% 以上 {{ ZUZI.accMax }} 分。</li>
        <li>・<b class="text-[var(--c-yellow)]">時間加分</b>（最多 {{ ZUZI.speedMax }} 分）：按住加速讓方塊早點到位，省越多時間加越多；但要拼得準才算，亂丟拿不到。</li>
        <li>・總分最高 {{ ZUZI.accMax + ZUZI.speedMax }} 分，會記成這台裝置的最佳紀錄。</li>
      </ul>
    </details>
    <NuxtLink to="/" class="text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 回首頁</NuxtLink>
  </main>

  <main v-else class="zuzi" data-in-game :data-nav-lock="showResult ? undefined : ''" :data-nav-wait="phase === 'over' && !showResult ? '' : undefined">
    <header class="top">
      <button class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="quit">✕ 離開</button>
      <PixelTitle class="top-title" :text="game.title" size="clamp(20px, 2.4vw, 34px)" />
      <p class="hi px-num">
        <span class="hi-k">BEST</span> <b>{{ hiLabel }}</b>
      </p>
    </header>

    <div class="arena">
      <section v-for="(lane, i) in lanes" :key="lane.player.code" class="lane">
        <div class="lane-head">
          <span v-if="lane.slots.length" class="lv px-num">
            LV {{ lane.charIndex + 1 }}<small>/{{ lane.slots.length }}</small>
          </span>
          <span v-if="lane.slots.length" class="spd px-num">×{{ (ZUZI_TRAVEL_FIRST / (lane.slots[lane.charIndex]?.travel ?? ZUZI_TRAVEL_FIRST)).toFixed(1) }}</span>
          <ol class="slots" :style="glyphStyle">
            <li
              v-for="(sl, k) in lane.slots"
              :key="k"
              class="slot"
              :class="{ on: k === lane.charIndex && phase === 'play' && !lane.finished, done: sl.pct !== null }"
            >
              <img v-if="sl.thumb" :src="sl.thumb" alt="">
              <span v-else>{{ sl.ch }}</span>
              <small v-if="sl.pct !== null" class="px-num">{{ sl.pct }}</small>
            </li>
          </ol>
        </div>

        <!-- 盤面一律維持原始比例：依可用空間的寬或高，取較小的那邊縮放 -->
        <div class="board-area" :style="{ '--board-ratio': boardRatio }">
          <div class="board-wrap px-panel">
            <canvas :ref="(el) => g.attach(i, el as HTMLCanvasElement | null)" class="board" @pointerdown.prevent="g.tap(i)" />
            <p v-if="phase === 'loading'" class="loading">
              <span v-if="loadError" class="text-[var(--c-red)]">{{ loadError }}</span>
              <span v-else class="blink">切字中…</span>
            </p>
          </div>
        </div>

        <p class="keys kb-only">
          <span v-for="[k, label] in KEY_HINTS" :key="k"><kbd>{{ k }}</kbd>{{ label }}</span>
          <span><kbd>Esc</kbd>離開</span>
        </p>
      </section>
    </div>

    <!-- 手機按鈕：左手對準、右手加速／停住 -->
    <div class="pad touch-only" @contextmenu.prevent>
      <div class="pad-group">
        <button type="button" class="pad-btn" aria-label="往左" @pointerdown.prevent="hold('left', $event)" @pointerup="release('left')" @pointercancel="release('left')" @lostpointercapture="release('left')">◀</button>
        <button type="button" class="pad-btn" aria-label="往右" @pointerdown.prevent="hold('right', $event)" @pointerup="release('right')" @pointercancel="release('right')" @lostpointercapture="release('right')">▶</button>
      </div>
      <div class="pad-group">
        <button type="button" class="pad-btn" aria-label="加速" @pointerdown.prevent="hold('drop', $event)" @pointerup="release('drop')" @pointercancel="release('drop')" @lostpointercapture="release('drop')">▼</button>
        <button type="button" class="pad-btn pad-lock" @pointerdown.prevent="lockNow">停住</button>
      </div>
    </div>

    <Transition name="pop">
      <div v-if="banner" class="banner">
        <p class="banner-title" :style="glyphStyle">{{ banner.title }}</p>
        <p v-if="banner.desc" class="banner-desc">{{ banner.desc }}</p>
        <p class="banner-go px-num blink">READY</p>
      </div>
    </Transition>

    <div v-if="phase === 'over' && showResult" class="result-wrap">
      <section class="result px-panel px-panel--hot" data-nav-scope>
        <p v-if="recordOn" class="new-record stamp px-num">★ NEW RECORD ★</p>
        <PixelTitle :text="resultTitle" size="clamp(32px, 4.4vw, 56px)" />

        <div v-for="lane in lanes" :key="lane.player.code" class="score-card">
          <div class="grade-row">
            <span class="grade" :class="{ ybsg: lane.grade?.mark === 'YBSG' }">{{ lane.grade?.mark }}</span>
            <div class="text-left">
              <p class="acc px-num">{{ lane.accuracy.toFixed(1) }}<small>%</small></p>
              <p class="text-sm text-[var(--c-dim)]">{{ lane.grade?.line }}</p>
            </div>
          </div>
          <p class="pts px-num">{{ lane.points }}<small> 分</small></p>
          <p class="breakdown">吻合 <b class="px-num">{{ lane.accPoints }}</b>＋時間加分 <b class="px-num">{{ lane.speedPoints }}</b></p>
          <p class="text-sm text-[var(--c-dim)]">最佳紀錄 {{ best ? `${best.value} 分` : '—' }}</p>
          <p class="px-label mt-3">你拼的字</p>
          <div class="row">
            <figure v-for="(r, k) in lane.results" :key="k" class="cell">
              <img :src="r.placed" alt="">
              <figcaption class="px-num">{{ r.pct }}%</figcaption>
            </figure>
          </div>
        </div>

        <p class="px-label mt-4">原本的字</p>
        <div class="row">
          <figure v-for="(r, k) in lanes[0]?.results ?? []" :key="k" class="cell original">
            <img :src="r.original" alt="">
          </figure>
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
.hi-k {
  color: var(--c-orange);
  letter-spacing: 0.15em;
}
.zuzi {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  /* 底部多留 22px 給背景音樂 credit（BgmCredit） */
  padding: 1.5vh 2vw calc(1.5vh + 22px);
  gap: 1.2vh;
}
.top {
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

/* ───────── 盤面 ───────── */
.arena {
  flex: 1;
  min-height: 0;
  display: flex;
  justify-content: center;
  gap: 2vw;
}
.lane {
  flex: 1;
  min-width: 0;
  max-width: 1100px;
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 0.8vh;
}
.lane-head {
  display: flex;
  align-items: baseline;
  gap: 0.75rem;
  flex-wrap: wrap;
  justify-content: center;
}
.lv {
  font-size: clamp(18px, 1.8vw, 26px);
  font-weight: 700;
  color: var(--c-white);
}
.lv small {
  font-size: 0.6em;
  color: var(--c-dim);
}
.spd {
  font-size: clamp(14px, 1.3vw, 20px);
  color: var(--c-cyan);
}
.slots {
  display: flex;
  gap: 0.5rem;
}
.slot {
  position: relative;
  width: clamp(36px, 4.6vh, 56px);
  aspect-ratio: 1;
  display: grid;
  place-items: center;
  font-size: clamp(22px, 3vh, 34px);
  color: var(--c-dim);
  border: 3px solid var(--c-blue);
  background: rgba(5, 4, 26, 0.6);
}
.slot.on {
  color: var(--c-white);
  border-color: var(--c-orange);
  box-shadow: 0 0 14px rgba(255, 106, 19, 0.6);
}
.slot.done {
  border-color: var(--c-teal);
}
.slot img {
  width: 86%;
  height: 86%;
  /* 長按不跳出圖片選單 */
  pointer-events: none;
}
.slot small {
  position: absolute;
  right: -2px;
  bottom: -1.2em;
  font-size: 11px;
  color: var(--c-teal);
}
.board-area {
  flex: 1;
  min-height: 0;
  width: 100%;
  margin-top: 0.6vh;
  container-type: size;
  display: grid;
  place-items: center;
}
.board-wrap {
  position: relative;
  padding: 6px;
}
.board {
  display: block;
  width: min(100cqw - 12px, (100cqh - 12px) * var(--board-ratio));
  height: auto;
  cursor: pointer;
  background:
    radial-gradient(ellipse at 50% 40%, rgba(42, 18, 87, 0.65), transparent 70%),
    rgba(5, 4, 26, 0.7);
}
.loading {
  position: absolute;
  inset: 0;
  display: grid;
  place-items: center;
  font-size: 1.25rem;
  color: var(--c-cyan);
}
.keys {
  /* 墊底色，不被背景網格線干擾 */
  padding: 0.1rem 0.6rem;
  background: rgba(5, 4, 26, 0.72);
  display: flex;
  gap: 1rem;
  font-size: 0.85rem;
  color: var(--c-dim);
}
kbd {
  display: inline-block;
  min-width: 1.9em;
  margin-right: 0.3em;
  padding: 0.05em 0.4em;
  font-family: var(--font-num);
  text-align: center;
  color: var(--c-white);
  border: 2px solid var(--c-blue);
  box-shadow: 0 3px 0 var(--c-blue);
}

/* ───────── 開場 ───────── */
.banner {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 20;
  min-width: 360px;
  padding: 1.5rem 2.5rem;
  text-align: center;
  background: rgba(5, 4, 26, 0.92);
  border: 4px solid var(--c-yellow);
  box-shadow: 8px 8px 0 var(--c-blue);
  pointer-events: none;
}
.banner-title {
  font-size: clamp(40px, 5vw, 72px);
  color: var(--c-yellow);
  line-height: 1.2;
}
.banner-desc {
  margin-top: 0.5rem;
  color: var(--c-white);
}
.banner-go {
  margin-top: 0.75rem;
  font-weight: 700;
  color: var(--c-cyan);
  letter-spacing: 0.3em;
}
.pop-enter-active,
.pop-leave-active {
  transition: opacity 0.15s, transform 0.15s;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.9);
}

/* ───────── 結算 ───────── */
.result-wrap {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1.5rem;
  background: rgba(5, 4, 26, 0.7);
}
.result {
  width: min(1080px, 100%);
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
.score-card {
  padding: 0.9rem 1rem;
  border: 2px solid var(--c-blue);
  background: rgba(5, 4, 26, 0.6);
}
.card-name {
  font-weight: 800;
}
.grade-row {
  margin-top: 0.4rem;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 1rem;
}
.grade {
  font-family: var(--font-display);
  font-size: 64px;
  font-weight: 900;
  line-height: 1;
  color: var(--c-cyan);
  text-shadow: 4px 4px 0 var(--c-blue);
}
.grade.ybsg {
  background: linear-gradient(90deg, var(--c-yellow), var(--c-cyan), var(--c-amber), var(--c-teal));
  -webkit-background-clip: text;
  background-clip: text;
  color: transparent;
  font-size: 44px;
}
.acc {
  font-size: 32px;
  font-weight: 700;
  color: var(--c-white);
}
.acc small {
  font-size: 0.5em;
}
.breakdown {
  margin-top: 0.15rem;
  font-size: 14px;
  color: var(--c-dim);
}
.breakdown b {
  font-weight: 700;
  color: var(--c-teal);
}
.pts {
  margin-top: 0.2rem;
  font-size: 36px;
  font-weight: 700;
  color: var(--c-yellow);
}
.row {
  display: flex;
  justify-content: center;
  gap: 0.5rem;
  margin-top: 0.5rem;
}
.cell {
  width: clamp(48px, 7vw, 96px);
}
.cell img {
  width: 100%;
  aspect-ratio: 1;
  background: rgba(5, 4, 26, 0.6);
  border: 2px solid var(--c-yellow);
}
.cell.original img {
  border-color: var(--c-teal);
}
.cell figcaption {
  margin-top: 0.15rem;
  font-size: 12px;
  color: var(--c-white);
}
.cell.original figcaption {
  color: var(--c-orange);
}

.pts small {
  font-size: 0.45em;
  color: var(--c-dim);
}
.lane-head .slots {
  margin-left: 0.5rem;
}
.score-card {
  margin-top: 1rem;
}

/* ───────── 手機按鈕 ───────── */
.pad {
  display: flex;
  justify-content: space-between;
  gap: 12px;
  user-select: none;
  -webkit-user-select: none;
  -webkit-touch-callout: none;
}
.pad-group {
  display: flex;
  gap: 10px;
}
.pad-btn {
  width: 64px;
  height: 56px;
  font-family: var(--font-num);
  font-size: 24px;
  color: var(--c-white);
  background: rgba(28, 34, 184, 0.55);
  border: 3px solid var(--c-cyan);
  box-shadow: 3px 3px 0 var(--c-blue-dark);
  touch-action: none;
}
.pad-btn:active {
  transform: translate(2px, 2px);
  box-shadow: 1px 1px 0 var(--c-blue-dark);
  background: rgba(70, 242, 255, 0.35);
}
.pad-lock {
  width: 96px;
  font-family: var(--font-display);
  font-size: 20px;
  color: var(--c-night);
  background: linear-gradient(180deg, var(--c-yellow), var(--c-amber) 60%, var(--c-orange));
}

/* ───────── 手機直向 ───────── */
@media (max-aspect-ratio: 4/5) {
  .zuzi {
    padding: 8px 3vw calc(8px + 22px);
    gap: 8px;
  }
  .top {
    gap: 0.6rem;
  }
  .slot {
    width: 34px;
    font-size: 20px;
  }
  .banner {
    min-width: 0;
    width: 88vw;
    padding: 1rem 1.25rem;
  }
  .result-wrap {
    padding: 1rem;
  }
  .result {
    padding: 1.25rem 1rem;
  }
}
</style>
