<script setup lang="ts">
import { getGame } from '~/utils/games'
import { useBgm } from '~/utils/bgm'
import { HUOZI } from '~/utils/scoring'
import { HUOZI_SETS } from '~/utils/huoziBank'

// 背景音樂（循環播放；credit 顯示在畫面底部，見 utils/bgm.ts）
useBgm('huozi')
// 整頁禁止選取：長按拖曳部件時才不會變成選取文字（.no-select 在 assets/css/main.css）
useHead({ bodyAttrs: { class: 'no-select' } })

/**
 * 分合活字（單人）：五個缺了同一個部件的字、五片形狀不同的部件，把每一片放回它的字。
 * 拖曳，或先點部件再點字卡（鍵盤也是這樣玩）。
 */
const game = getGame('huozi')!
const g = useHuoziGame()
const { phase, set, chars, stack, boards, tray, placed, solved, bad, sel, tries, mistakes, message, elapsed, full, score } = g

/* ───────── 這台裝置的最佳紀錄 ───────── */
const { best, submit } = useBest('huozi')
const hiLabel = computed(() => (best.value ? `${best.value.value}` : '----'))
const newRecord = ref(false)

function begin() {
  newRecord.value = false
  void g.start()
}
function toMenu() {
  g.stop()
}
async function quit() {
  if (phase.value === 'over') return toMenu()
  g.setPaused(true)
  const ok = await askConfirm({ text: '確定離開？這一局不會記錄。', ok: '離開', cancel: '繼續玩' })
  g.setPaused(false)
  if (ok) toMenu()
}

const secText = computed(() => elapsed.value.toFixed(1))
watch(phase, (p) => {
  navRefresh()
  if (p !== 'over') return
  newRecord.value = submit(score.value.total, `「${set.value!.part}」・確認 ${tries.value} 次・${secText.value} 秒`)
})
const { show: showResult, recordOn, lockLeft } = useResultStage({
  over: () => phase.value === 'over',
  record: () => (newRecord.value ? `${score.value.total} 分` : null),
})

/* ───────── 拖曳（滑鼠、觸控共用） ───────── */
/** 觸控時把部件往上抬一點，手指才不會擋住 */
const TOUCH_LIFT = 46
const drag = ref<{ piece: number; x: number; y: number } | null>(null)
const overSlot = ref<number | null>(null)
/** 拖曳中的部件不在 .field 裡，拿不到 --card，開始拖的時候量一次字卡 */
const cardPx = ref(0)
let press: { piece: number; x: number; y: number; id: number; lift: number } | null = null
let justDragged = false

function down(e: PointerEvent, piece: number | null | undefined) {
  // 新的一次按下，後面的 click 就是真的點選
  justDragged = false
  if (phase.value !== 'play' || piece === null || piece === undefined || e.button !== 0 || press) return
  press = { piece, x: e.clientX, y: e.clientY, id: e.pointerId, lift: e.pointerType === 'mouse' ? 0 : TOUCH_LIFT }
  window.addEventListener('pointermove', move)
  window.addEventListener('pointerup', up)
  window.addEventListener('pointercancel', cancel)
}
function slotAt(x: number, y: number): number | null {
  const el = document.elementsFromPoint(x, y).find((n) => n instanceof HTMLElement && n.dataset.hzSlot !== undefined)
  return el ? Number((el as HTMLElement).dataset.hzSlot) : null
}
function move(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  if (!drag.value && Math.hypot(e.clientX - press.x, e.clientY - press.y) < 6) return
  if (!drag.value) {
    sel.value = null
    cardPx.value = document.querySelector('[data-hz-slot]')?.clientWidth ?? 0
  }
  const y = e.clientY - press.lift
  drag.value = { piece: press.piece, x: e.clientX, y }
  const s = slotAt(e.clientX, y)
  overSlot.value = s !== null && !solved.value[s] ? s : null
}
function up(e: PointerEvent) {
  if (!press || e.pointerId !== press.id) return
  if (drag.value) {
    const { piece } = drag.value
    if (overSlot.value === null) {
      if (g.slotOf(piece) >= 0) g.putBack(piece)
    } else if (overSlot.value !== g.slotOf(piece)) g.place(piece, overSlot.value)
    // 放開後瀏覽器可能還會補一個 click，不要當成點選
    justDragged = true
    window.setTimeout(() => (justDragged = false), 50)
  }
  cancel()
}
function cancel() {
  press = null
  drag.value = null
  overSlot.value = null
  window.removeEventListener('pointermove', move)
  window.removeEventListener('pointerup', up)
  window.removeEventListener('pointercancel', cancel)
}
onBeforeUnmount(cancel)
watch(phase, (p) => p !== 'play' && cancel())

const clickPiece = (i: number) => !justDragged && g.tapPiece(i)
const clickSlot = (i: number) => !justDragged && g.tapSlot(i)

/* ───────── 顯示 ───────── */
const pct = (n: number) => `${(n * 100).toFixed(2)}%`
/** 部件在字卡上：對齊「正確部件的中心」，太寬、太高、太小一看就知道 */
function onBoard(piece: number, slot: number) {
  const p = chars.value[piece]!
  const s = chars.value[slot]!
  return { width: pct(p.w), height: pct(p.h), left: pct(s.cx - p.w / 2), top: pct(s.cy - p.h / 2) }
}
/** 部件在字卡外（下面、拖曳中）：和字卡同一個比例 */
const sized = (piece: number) => ({ '--w': chars.value[piece]!.w, '--h': chars.value[piece]!.h })
const isPlaced = (piece: number) => placed.value.includes(piece)
const tryText = (n: number) => (n === 1 ? '一次放對' : `第 ${n} 次放對`)

// 五片都放好：鍵盤的選框直接跳到「確認」
watch(full, (v) => v && phase.value === 'play' && void nextTick(() => navFocus('[data-hz-confirm]')))

const title = computed(() => (tries.value === 1 ? '一次到位！' : tries.value === 2 ? '眼光很準！' : '全部歸位！'))
const partsText = computed(() => `放對 ${score.value.place}＋時間 ${score.value.time}`)
const partList = [...new Set(HUOZI_SETS.map((s) => s.part))].map((p) => `「${p}」`).join('')

/* ───────── 成績圖（utils/shareCard.ts） ───────── */
const shareImg = useShareImage()
function shareResult() {
  void shareImg.run(game.title, () => ({
    game: `${game.title}・「${set.value!.part}」`,
    title: title.value,
    big: String(score.value.total),
    bigUnit: '分',
    lines: [`確認 ${tries.value} 次・${secText.value} 秒`, partsText.value],
    record: newRecord.value,
    sections: [
      {
        heading: `同一個「${set.value!.part}」，五種樣子（${set.value!.font.name}）`,
        layout: 'grid' as const,
        cols: 3,
        items: [
          ...boards.value.map((i) => ({
            imgs: [chars.value[i]!.full],
            text: tryText(solved.value[i]!),
            tone: solved.value[i] === 1 ? ('good' as const) : ('none' as const),
          })),
          { imgs: [stack.value], text: '疊在一起看', tone: 'none' as const },
        ],
      },
    ],
  }))
}
</script>

<template>
  <main v-if="phase === 'idle'" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6">
    <HiScoreBanner :label="hiLabel" :note="best?.note" />
    <ModeSelect :title="game.title" :subtitle="game.subtitle" :duel="false" @start="begin" />
    <details class="rules px-panel">
      <summary class="px-kicker cursor-pointer">遊戲規則</summary>
      <ul v-no-orphan class="mt-3 grid gap-1 text-sm text-[var(--c-dim)]">
        <li>・上面五個字都少了<b class="text-[var(--c-yellow)]">同一個部件</b>，下面是切下來的五片。看起來是同一個部件，但寬窄、高低、筆畫的長短都不一樣，每一片都只有一個正確的位置。</li>
        <li>・把部件拖到字上；也可以先點部件，再點字。放上去的部件可以再拖走、對調。</li>
        <li>・五片都放好後按「確認」，一次看對錯。放對的會固定，放錯的回到下面重放。</li>
        <li>・每個字第一次確認就放對 {{ HUOZI.perChar[0] }} 分，之後依序是 {{ HUOZI.perChar.slice(1).join('、') }} 分；再加時間加分，最多 {{ HUOZI.timeMax }} 分（{{ HUOZI.timeFull }} 秒內全拿，{{ HUOZI.timeZero }} 秒歸零）。</li>
        <li>・共 {{ HUOZI_SETS.length }} 組題目（{{ partList }}），每局隨機一組。部件都是直接從 justfont 的字型切下來的；沒有網路時只會出現粉圓的題目。</li>
        <li class="kb-only">・鍵盤也可以：方向鍵移動選框、Enter 選擇、Esc 離開。</li>
      </ul>
    </details>
    <NuxtLink to="/" class="text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 回首頁</NuxtLink>
  </main>

  <!-- 載入字型 -->
  <main v-else-if="phase === 'loading' || phase === 'failed'" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6 text-center">
    <template v-if="phase === 'loading'">
      <p class="px-kicker blink text-xl">切字中…</p>
      <button type="button" class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="toMenu">取消</button>
    </template>
    <template v-else>
      <p class="text-lg text-[var(--c-red)]">字型載不進來，請確認網路後再試一次</p>
      <div class="flex gap-3">
        <button type="button" class="px-btn" data-nav-default @click="begin">重試</button>
        <button type="button" class="px-btn px-btn--ghost" data-nav-back @click="toMenu">選單</button>
      </div>
    </template>
  </main>

  <!-- 遊戲 -->
  <main v-else class="hz" data-in-game :data-nav-scope="phase === 'play' ? '' : undefined" :data-nav-wait="phase === 'check' || (phase === 'over' && !showResult) ? '' : undefined">
    <header class="top">
      <button class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="quit">✕ 離開</button>
      <PixelTitle class="top-title" :text="game.title" size="clamp(20px, 2.4vw, 34px)" />
      <p class="timer px-num">{{ secText }}</p>
    </header>
    <p class="msg" role="status">{{ message }}</p>

    <section class="arena">
      <div class="field" :class="{ holding: sel !== null || drag }">
        <div class="boards">
          <button
            v-for="i in boards"
            :key="i"
            type="button"
            class="board"
            :data-hz-slot="i"
            :class="{ solved: solved[i], bad: bad.has(i), over: overSlot === i, sel: placed[i] !== null && sel === placed[i] }"
            :disabled="phase !== 'play' || !!solved[i]"
            :aria-label="solved[i] ? `${chars[i]!.ch}，已放對` : placed[i] === null ? '缺部件的字' : '缺部件的字，已放上部件'"
            @pointerdown="down($event, solved[i] ? null : placed[i])"
            @click="clickSlot(i)"
          >
            <img class="whole" :src="chars[i]!.rest" alt="" draggable="false">
            <img
              v-if="placed[i] !== null"
              class="on"
              :class="{ lifted: drag?.piece === placed[i] }"
              :src="chars[placed[i]!]!.part"
              :style="onBoard(placed[i]!, i)"
              alt=""
              draggable="false"
            >
            <span v-if="solved[i]" class="ok-mark px-num" aria-hidden="true">✓</span>
          </button>
        </div>

        <div class="tray px-panel">
          <button
            v-for="(i, k) in tray"
            :key="i"
            type="button"
            class="piece"
            :class="{ gone: isPlaced(i), sel: sel === i && !isPlaced(i) }"
            :style="sized(i)"
            :disabled="phase !== 'play' || isPlaced(i)"
            :aria-label="`第 ${k + 1} 片「${set!.part}」`"
            @pointerdown="down($event, i)"
            @click="clickPiece(i)"
          >
            <img v-if="!isPlaced(i)" :class="{ lifted: drag?.piece === i }" :src="chars[i]!.part" alt="" draggable="false">
          </button>
        </div>
      </div>
    </section>

    <div class="foot">
      <button type="button" class="px-btn text-lg" :disabled="phase !== 'play' || !full" data-hz-confirm @click="g.confirm">確認</button>
    </div>
    <p class="keys kb-only">拖曳部件到字上・鍵盤：方向鍵移動・Enter 選擇・Esc 離開</p>

    <!-- 拖曳中的部件 -->
    <div v-if="drag" class="ghost" :style="{ ...sized(drag.piece), '--card': `${cardPx}px`, left: `${drag.x}px`, top: `${drag.y}px` }">
      <img :src="chars[drag.piece]!.part" alt="" draggable="false">
    </div>

    <!-- 結算 -->
    <div v-if="phase === 'over' && showResult" class="result-wrap">
      <section class="result px-panel px-panel--hot" data-nav-scope>
        <p v-if="recordOn" class="new-record stamp px-num">★ NEW RECORD ★</p>
        <PixelTitle :text="title" size="clamp(30px, 4.6vw, 52px)" />
        <p class="points px-num">{{ score.total }}<small> 分</small></p>
        <p class="text-sm text-[var(--c-teal)]">{{ partsText }}</p>
        <p class="text-sm text-[var(--c-dim)]">確認 {{ tries }} 次・放錯 {{ mistakes }} 片・{{ secText }} 秒・最佳紀錄 {{ best ? `${best.value} 分` : '—' }}</p>

        <p class="compare-title">同一個「{{ set!.part }}」，五種樣子</p>
        <div class="compare">
          <figure v-for="i in boards" :key="i">
            <img :src="chars[i]!.full" :alt="chars[i]!.ch">
            <figcaption :class="{ first: solved[i] === 1 }">{{ tryText(solved[i]!) }}</figcaption>
          </figure>
          <figure class="pile">
            <img :src="stack" alt="五片部件疊在一起">
            <figcaption>疊在一起看</figcaption>
          </figure>
        </div>
        <p class="text-xs text-[var(--c-dim)]">字型：{{ set!.font.name }}</p>

        <ResultNext :lock-left="lockLeft" :share="{ busy: shareImg.busy.value, note: shareImg.note.value }" @again="begin" @menu="toMenu" @share="shareResult" />
      </section>
    </div>
  </main>
</template>

<style scoped>
.rules {
  width: min(560px, 100%);
  padding: 1rem 1.25rem;
}
.hz {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  /* 底部多留 22px 給背景音樂 credit（BgmCredit） */
  padding: 1.5vh 2vw calc(1.5vh + 22px);
  gap: 1vh;
}
.top {
  display: flex;
  align-items: center;
  gap: 1rem;
}
.timer {
  margin-left: auto;
  font-size: clamp(24px, 3vw, 40px);
  font-weight: 700;
  color: var(--c-white);
}
.msg {
  min-height: 1.6em;
  text-align: center;
  font-size: clamp(15px, 1.5vw, 20px);
  font-weight: 700;
  color: var(--c-white);
}

/*
 * 字卡一排五張、部件在下面，兩邊同一個比例（部件的大小就是線索，不能各自縮放）。
 * --card＝字卡邊長，依剩下的空間算（container query）。
 */
.arena {
  flex: 1;
  min-height: 0;
  display: grid;
  place-items: center;
  container-type: size;
}
.field {
  --card: min(calc((100cqw - 64px) / 5), calc((100cqh - 72px) / 1.86), 260px);
  display: flex;
  flex-direction: column;
  align-items: center;
  gap: 24px;
}
.boards {
  display: flex;
  flex-wrap: wrap;
  justify-content: center;
  gap: 16px;
}
.board {
  position: relative;
  width: var(--card);
  height: var(--card);
  padding: 0;
  background: #fff;
  border: 0;
  outline: 4px solid var(--c-blue);
  touch-action: none;
}
.board img {
  position: absolute;
  display: block;
  max-width: none;
  pointer-events: none;
}
.board .whole {
  inset: 0;
  width: 100%;
  height: 100%;
}
.holding .board:not(:disabled) {
  outline-color: var(--c-cyan);
}
.board:not(:disabled):hover {
  outline-color: var(--c-cyan);
}
.board.over,
.board.sel {
  outline: 6px solid var(--c-yellow) !important;
}
.board.solved {
  outline: 6px solid var(--c-teal);
}
.board.bad {
  outline: 6px solid var(--c-red);
  background: #ffe3e8;
  animation: shake 0.3s steps(4);
}
@keyframes shake {
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
}
.ok-mark {
  position: absolute;
  top: 0;
  right: 0;
  padding: 0.1em 0.35em;
  font-size: calc(var(--card) * 0.13);
  line-height: 1.2;
  color: var(--c-night);
  background: var(--c-teal);
}
.tray {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: center;
  gap: 8px;
  max-width: calc(var(--card) * 5 + 64px);
  min-height: calc(var(--card) * 0.4);
  padding: 8px 12px;
}
.piece,
.ghost {
  /* 比部件大一圈，細長的部件也好按 */
  width: calc(var(--card) * var(--w) + 20px);
  height: calc(var(--card) * var(--h) + 12px);
}
.piece {
  display: grid;
  place-items: center;
  padding: 0;
  min-width: 44px;
  min-height: 44px;
  border: 3px solid transparent;
  touch-action: none;
}
.piece img,
.ghost img {
  display: block;
  flex: none;
  width: calc(var(--card) * var(--w));
  height: calc(var(--card) * var(--h));
  max-width: none;
  pointer-events: none;
}
.piece:not(:disabled) {
  cursor: grab;
}
.piece:not(:disabled):hover {
  border-color: var(--c-cyan);
}
.piece.sel {
  border-color: var(--c-yellow);
  background: rgba(255, 232, 26, 0.16);
}
.piece.gone {
  border: 2px dashed rgba(154, 154, 214, 0.35);
}
.lifted {
  opacity: 0.25;
}
.ghost {
  position: fixed;
  z-index: 25;
  display: grid;
  place-items: center;
  transform: translate(-50%, -50%);
  pointer-events: none;
  filter: drop-shadow(0 6px 0 rgba(5, 4, 26, 0.45));
}
.foot {
  display: flex;
  justify-content: center;
}
.foot .px-btn {
  min-width: 9em;
}
.keys {
  align-self: center;
  /* 墊底色，不被背景網格線干擾 */
  padding: 0.1rem 0.6rem;
  background: rgba(5, 4, 26, 0.72);
  font-size: 12px;
  color: var(--c-dim);
}

/* ───────── 結算 ───────── */
.result-wrap {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 1rem;
  background: rgba(5, 4, 26, 0.75);
}
.result {
  width: min(820px, 100%);
  max-height: 100%;
  overflow: auto;
  padding: 1.25rem 1.5rem;
  text-align: center;
}
.new-record {
  margin-bottom: 0.5rem;
  font-size: 20px;
  font-weight: 700;
  color: var(--c-orange);
  letter-spacing: 0.2em;
}
.points {
  margin-top: 0.4rem;
  font-size: 48px;
  font-weight: 700;
  line-height: 1.2;
  color: var(--c-yellow);
}
.points small {
  font-size: 0.4em;
}
.compare-title {
  margin-top: 0.9rem;
  font-weight: 700;
  color: var(--c-white);
}
.compare {
  display: grid;
  grid-template-columns: repeat(6, 1fr);
  gap: 0.6rem;
  margin: 0.5rem 0;
}
.compare img {
  display: block;
  width: 100%;
  aspect-ratio: 1;
  background: #fff;
}
.compare figcaption {
  margin-top: 0.25rem;
  font-size: 12px;
  color: var(--c-dim);
}
.compare figcaption.first {
  color: var(--c-teal);
}
.pile img {
  outline: 3px solid var(--c-yellow);
}

/* ───────── 手機直向：字卡 3＋2，部件最多兩排 ───────── */
@media (max-aspect-ratio: 4/5) {
  .hz {
    padding: 8px 3vw calc(8px + 40px);
    gap: 6px;
  }
  .top {
    gap: 0.6rem;
  }
  .timer {
    font-size: 26px;
  }
  .field {
    --card: min(calc((100cqw - 28px) / 3), calc((100cqh - 90px) / 3.4));
    gap: 14px;
  }
  .boards {
    gap: 10px;
    max-width: calc(var(--card) * 3 + 24px);
  }
  .tray {
    gap: 4px;
    max-width: 100cqw;
    padding: 6px;
  }
  .piece {
    width: calc(var(--card) * var(--w) + 14px);
    height: calc(var(--card) * var(--h) + 10px);
  }
  .result {
    padding: 1rem;
  }
  .compare {
    grid-template-columns: repeat(3, 1fr);
  }
}
</style>
