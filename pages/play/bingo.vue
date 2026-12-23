<script setup lang="ts">
import type { Player, PlayMode } from '~/types'
import { getGame } from '~/utils/games'
import { useBgm } from '~/utils/bgm'
import { BINGO } from '~/utils/scoring'
import { BINGO_SETS } from '~/utils/bingoBank'
import { MARK } from '~/composables/useBingoGame'
import { formatTime } from '~/utils/stats'

// 背景音樂（循環播放；credit 顯示在畫面底部，見 utils/bgm.ts）
useBgm('bingo')

const game = getGame('bingo')!
const g = useBingoGame()
const { mode, phase, set, cells, tray, owner, used, sel, cur, winLine, winner, mistakes, message, badCell, badBone, totalSec, doneCount } = g

/* ───────── 這台裝置的最佳紀錄（只記單人，秒數越少越好） ───────── */
const { best, submit } = useBest('bingo')
const hiLabel = computed(() => (best.value ? formatTime(best.value.value) : '----'))
const newRecord = ref(false)

const playing = computed(() => phase.value !== 'idle')

function begin(payload: { players: Player[]; mode: PlayMode }) {
  newRecord.value = false
  g.start(payload.mode)
  navRefresh()
}
function again() {
  begin({ players: [], mode: mode.value })
}
function toMenu() {
  g.stop()
}
async function quit() {
  if (phase.value !== 'over' && !(await askConfirm({ text: '確定離開？這一局不會記錄。', ok: '離開', cancel: '繼續玩' }))) return
  toMenu()
}

watch(phase, (p) => {
  navRefresh()
  if (p !== 'over' || mode.value !== 'solo') return
  const sec = Math.round(totalSec.value * 10) / 10
  newRecord.value = submit(sec, `答錯 ${mistakes.value[1]} 次（含加秒）`)
})

const { show: showResult, recordOn, lockLeft } = useResultStage({
  over: () => phase.value === 'over',
  record: () => (newRecord.value ? formatTime(totalSec.value) : null),
})

const isWin = (pos: number) => !!winLine.value?.includes(pos)
/** 每個人佔了幾格 */
const ownedBy = (who: 1 | 2) => owner.value.filter((o) => o === who).length
/** 連線：從第一格中心畫到第三格中心（SVG viewBox 0–3，往外多延伸一點） */
const winSeg = computed(() => {
  const l = winLine.value
  if (!l || l.length < 3) return null
  const c = (i: number) => ({ x: (i % 3) + 0.5, y: Math.floor(i / 3) + 0.5 })
  const a = c(l[0]!)
  const b = c(l[2]!)
  const dx = (b.x - a.x) * 0.2
  const dy = (b.y - a.y) * 0.2
  return { x1: a.x - dx, y1: a.y - dy, x2: b.x + dx, y2: b.y + dy }
})
const duel = computed(() => mode.value === 'duel')
const WHO = [1, 2] as const

/* ───────── 成績圖（utils/shareCard.ts） ───────── */
const shareImg = useShareImage()
function shareResult() {
  void shareImg.run(game.title, () => {
    const solo = mode.value === 'solo'
    const m = mistakes.value
    return {
      game: game.title,
      title: resultTitle.value,
      big: solo ? formatTime(totalSec.value) : undefined,
      lines: solo
        ? [`答錯 ${m[1]} 次（+${(m[1] ?? 0) * BINGO.penaltySec} 秒）`, `題組「${set.value?.title ?? ''}」`]
        : [winner.value === 0 ? '九格佔滿，沒有人連成一線' : `${winner.value}P 先讓三格連成一線`, `答錯：1P ${m[1]} 次・2P ${m[2]} 次`, `題組「${set.value?.title ?? ''}」`],
      record: solo && newRecord.value,
      sections: [
        {
          heading: solo ? 'X 光結果' : '圈圈叉叉盤面',
          layout: 'grid' as const,
          cols: 3,
          items: cells.value.map((it, pos) => {
            const o = owner.value[pos] ?? 0
            return {
              imgs: [o ? it.solved : it.face],
              tone: o === 0 ? ('none' as const) : solo ? ('good' as const) : o === 1 ? ('p1' as const) : ('p2' as const),
              text: solo || o === 0 ? undefined : `${o === 1 ? '1P ○' : '2P ×'}${isWin(pos) ? ' ★' : ''}`,
            }
          }),
        },
      ],
    }
  })
}
const resultTitle = computed(() => {
  if (mode.value === 'solo') return 'CLEAR!'
  if (winner.value === 0) return '平手！'
  return `${winner.value}P 獲勝！`
})
</script>

<template>
  <main v-if="!playing" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6">
    <HiScoreBanner :label="hiLabel" :note="best?.note" />
    <ModeSelect :title="game.title" :subtitle="game.subtitle" :duel="game.duel" @start="begin" />
    <details class="rules px-panel">
      <summary class="px-kicker cursor-pointer">遊戲規則</summary>
      <ul v-no-orphan class="mt-3 grid gap-1 text-sm text-[var(--c-dim)]">
        <li>・九宮格每一格都是同一個字的不同字體。點一格，再從「骨架 X 光片」裡找出它的骨架（字的中心線）。答對的格子會變成 X 光片，骨架發光。</li>
        <li>・單人挑戰：把九格全部找完，每答錯一次加 {{ BINGO.penaltySec }} 秒，時間越短越好，會記成這台裝置的最佳紀錄。</li>
        <li>・<b class="text-[var(--c-yellow)]">雙人對戰＝圈圈叉叉</b>：1P 是 ○、2P 是 ✕，同一台裝置輪流。答對就在那格畫上你的記號並換人，答錯不換人、繼續找；先讓自己的三格連成一線（橫、直、斜）的人獲勝，九格佔滿沒連線算平手。不記紀錄。</li>
        <li class="kb-only">・鍵盤也可以：方向鍵移動選框、Enter 選擇、Esc 離開。</li>
        <li>・題組：{{ BINGO_SETS.map((s) => `「${s.title}」`).join('、') || '（還沒有題組）' }}，每局隨機一組。</li>
      </ul>
    </details>
    <NuxtLink to="/" class="text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 回首頁</NuxtLink>
  </main>

  <main v-else class="bingo" :class="{ duel }" data-in-game :data-nav-wait="phase === 'over' && !showResult ? '' : undefined">
    <header class="top">
      <button class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="quit">✕ 離開</button>
      <PixelTitle class="top-title" :text="game.title" size="clamp(20px, 2.4vw, 34px)" />
      <p v-if="mode === 'solo'" class="timer px-num">{{ formatTime(totalSec) }}</p>
    </header>
    <p class="msg" :class="duel ? `turn-${cur}` : ''">{{ message }}</p>

    <div class="play">
      <!-- 玩家面板（字力測驗同款）：單人＝進度；雙人＝○／✕，輪到誰誰亮 -->
      <div class="sides">
        <aside v-if="!duel" class="side px-panel solo-side">
          <p class="px-num tag">SOLO</p>
          <p class="count px-num">{{ doneCount }}<small> / 9</small></p>
          <p class="px-label px-num">答錯 {{ mistakes[1] }} 次<span class="pen"> (+{{ mistakes[1]! * BINGO.penaltySec }}s)</span></p>
        </aside>
        <template v-else>
          <aside
            v-for="who in WHO"
            :key="who"
            class="side px-panel"
            :class="[`side-${who}`, { active: cur === who && phase !== 'over' }]"
          >
            <div class="who">
              <p class="px-num tag">{{ who }}P</p>
              <svg class="side-mark" viewBox="0 0 100 100" aria-hidden="true">
                <circle v-if="who === 1" cx="50" cy="50" r="34" />
                <path v-else d="M20 20 80 80M80 20 20 80" />
              </svg>
            </div>
            <p class="px-label px-num">佔 {{ ownedBy(who) }} 格・答錯 {{ mistakes[who] }}</p>
            <p v-if="cur === who && phase === 'play'" class="turn blink px-num">▶ YOUR TURN</p>
            <p v-else-if="cur === who && phase === 'draw'" class="turn px-num">？</p>
          </aside>
          <p class="ooxx-hint">答對就畫上你的 {{ MARK[1] }}／{{ MARK[2] }}，<br>三格連成一線（橫、直、斜）獲勝</p>
        </template>
      </div>

      <section class="arena" :data-nav-scope="phase === 'play' ? '' : undefined">
        <div class="field">
          <!-- 九宮格：格子之間的藍線排成井字 -->
          <div class="grid9" :class="{ locked: phase !== 'play' }">
            <button
              v-for="(it, pos) in cells"
              :key="it.n"
              type="button"
              class="cell"
              :data-cell="pos"
              :class="{
                sel: sel === pos,
                xray: owner[pos],
                win: isWin(pos),
                shake: badCell === pos,
                [`own-${owner[pos]}`]: owner[pos] && duel,
                [`aim-${cur}`]: sel === pos && duel,
              }"
              :disabled="phase !== 'play' || !!owner[pos]"
              :aria-label="owner[pos] ? (duel ? `${owner[pos]}P 的 ${MARK[owner[pos]!]}` : '已找到骨架') : `第 ${pos + 1} 格`"
              @click="g.pickCell(pos)"
            >
              <img class="face" :src="it.face" alt="" draggable="false">
              <img v-if="owner[pos]" class="xbone" :src="it.bone" alt="" draggable="false">
              <!-- 雙人：佔領的大記號；選到但還沒答時顯示淡淡的「準備畫上」 -->
              <svg v-if="duel && (owner[pos] || sel === pos)" class="mark" :class="{ ghost: !owner[pos] }" viewBox="0 0 100 100" aria-hidden="true">
                <circle v-if="(owner[pos] || cur) === 1" cx="50" cy="50" r="32" />
                <path v-else d="M22 22 78 78M78 22 22 78" />
              </svg>
              <span v-if="!duel && owner[pos]" class="ok-mark px-num" aria-hidden="true">✓</span>
            </button>
            <svg v-if="winSeg && winner" class="win-line" :class="`by-${winner}`" viewBox="0 0 3 3" aria-hidden="true">
              <line :x1="winSeg.x1" :y1="winSeg.y1" :x2="winSeg.x2" :y2="winSeg.y2" />
            </svg>
          </div>

          <!-- 骨架 X 光片 -->
          <div class="tray px-panel" :class="{ armed: sel !== null && phase === 'play' }">
            <p class="tray-title">骨架 X 光片<span v-if="sel === null && phase === 'play'" class="tray-hint">先點一個字</span></p>
            <div class="bones">
              <button
                v-for="n in tray"
                :key="n"
                type="button"
                class="bone"
                :class="{ used: used.has(n), bad: badBone === n }"
                :disabled="phase !== 'play' || used.has(n)"
                :aria-label="used.has(n) ? '已用過的骨架' : '骨架'"
                @click="g.pickBone(n)"
              >
                <img :src="set?.items.find((x) => x.n === n)?.bone" alt="" draggable="false">
              </button>
            </div>
          </div>
        </div>
      </section>
    </div>

    <div v-if="phase === 'over' && showResult" class="result-wrap">
      <section class="result px-panel px-panel--hot" data-nav-scope>
        <p v-if="recordOn" class="new-record stamp px-num">★ NEW RECORD ★</p>
        <PixelTitle :text="resultTitle" size="clamp(32px, 5vw, 56px)" />
        <template v-if="mode === 'solo'">
          <p class="big-time px-num">{{ formatTime(totalSec) }}</p>
          <p class="text-sm text-[var(--c-dim)]">答錯 {{ mistakes[1] }} 次（+{{ mistakes[1]! * BINGO.penaltySec }} 秒）</p>
          <p class="mt-1 text-sm text-[var(--c-dim)]">最佳紀錄 {{ best ? formatTime(best.value) : '—' }}</p>
        </template>
        <template v-else>
          <p class="mt-3 text-[var(--c-dim)]">
            {{ winner === 0 ? '九格佔滿，沒有人連成一線' : `${winner}P（${MARK[winner!]}）先讓三格連成一線` }}
          </p>
          <p class="mt-1 text-sm text-[var(--c-dim)]">答錯：1P {{ mistakes[1] }} 次・2P {{ mistakes[2] }} 次</p>
        </template>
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
.bingo {
  /* X 光片的底色與發光色 */
  --film: #070b2e;
  --glow: var(--c-cyan);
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
  font-weight: 700;
  color: var(--c-white);
}
.msg.turn-1 {
  color: var(--c-yellow);
}
.msg.turn-2 {
  color: var(--c-cyan);
}

/* ───────── 版面：［玩家面板］［九宮格］［X 光片］ ───────── */
.play {
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.5vw;
}
.sides {
  display: flex;
  flex-direction: column;
  gap: 1rem;
  width: clamp(150px, 15vw, 220px);
}
.side {
  position: relative;
  padding: 0.9rem 1rem;
  text-align: center;
  opacity: 0.55;
}
.solo-side,
.side.active {
  opacity: 1;
}
.side-1.active {
  border-color: var(--c-yellow);
  box-shadow: 0 0 0 3px var(--c-night), 6px 6px 0 var(--c-yellow);
}
.side-2.active {
  border-color: var(--c-cyan);
  box-shadow: 0 0 0 3px var(--c-night), 6px 6px 0 var(--c-cyan);
}
.who {
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 0.6rem;
}
.tag {
  font-weight: 700;
  color: var(--c-dim);
}
.side-1 .tag {
  color: var(--c-yellow);
}
.side-2 .tag {
  color: var(--c-cyan);
}
.side-mark {
  width: clamp(40px, 4.5vw, 64px);
  height: clamp(40px, 4.5vw, 64px);
  fill: none;
  stroke-width: 12;
  stroke-linecap: square;
}
.side-1 .side-mark {
  stroke: var(--c-yellow);
}
.side-2 .side-mark {
  stroke: var(--c-cyan);
}
.count {
  margin: 0.4rem 0 0.2rem;
  font-size: clamp(36px, 4vw, 56px);
  font-weight: 700;
  line-height: 1;
  color: var(--c-white);
}
.count small {
  font-size: 0.4em;
  color: var(--c-dim);
}
.pen {
  color: var(--c-red);
}
.turn {
  margin-top: 0.5rem;
  font-weight: 700;
  color: var(--c-yellow);
}
.side-2 .turn {
  color: var(--c-cyan);
}
.ooxx-hint {
  font-size: 12px;
  line-height: 1.6;
  text-align: center;
  color: var(--c-dim);
}

/*
 * 九宮格＋X 光片：大小依剩下的空間（container query）
 * 寬螢幕：九宮格 3 格寬＋X 光片約 1.9 格寬
 */
.arena {
  flex: 1;
  min-width: 0;
  align-self: stretch;
  display: grid;
  place-items: center;
  container-type: size;
}
.field {
  --cell: min(calc((100cqh - 20px) / 3), calc((100cqw - 70px) / 4.9));
  --bone: calc(var(--cell) * 0.56);
  display: flex;
  align-items: center;
  gap: 24px;
}
/* 格子之間露出的藍色＝井字線 */
.grid9 {
  position: relative;
  display: grid;
  grid-template-columns: repeat(3, var(--cell));
  grid-template-rows: repeat(3, var(--cell));
  gap: 8px;
  background: var(--c-blue);
}
.cell {
  position: relative;
  width: var(--cell);
  height: var(--cell);
  padding: 0;
  overflow: hidden;
  background: #fff;
  border: 0;
  outline: 0 solid transparent;
}
.cell img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  user-select: none;
}
.cell:not(:disabled):hover {
  outline: 4px solid var(--c-cyan);
  outline-offset: -4px;
}
/* 選到的字：粗框（雙人用輪到的人的顏色） */
.cell.sel {
  z-index: 1;
  outline: 6px solid var(--c-orange);
  outline-offset: -6px;
}
.cell.sel.aim-1 {
  outline-color: var(--c-yellow);
}
.cell.sel.aim-2 {
  outline-color: var(--c-cyan);
}

/* 找到骨架＝變成 X 光片：深色底、字變淡影、骨架發光 */
.cell.xray {
  background: var(--film);
  background-image:
    linear-gradient(rgba(70, 242, 255, 0.07) 1px, transparent 1px),
    linear-gradient(90deg, rgba(70, 242, 255, 0.07) 1px, transparent 1px);
  background-size: 12.5% 12.5%;
}
.cell.xray .face {
  filter: invert(1);
  mix-blend-mode: screen;
  opacity: 0.28;
}
.xbone {
  position: absolute;
  inset: 0;
  filter: brightness(0) invert(1) drop-shadow(0 0 2px var(--glow)) drop-shadow(0 0 5px var(--glow));
}
.own-1 {
  --glow: var(--c-yellow);
}
.own-2 {
  --glow: var(--c-cyan);
}
.ok-mark {
  position: absolute;
  top: 4%;
  right: 6%;
  font-size: calc(var(--cell) * 0.18);
  line-height: 1;
  color: var(--c-teal);
}
/* 圈圈叉叉的大記號 */
.mark {
  position: absolute;
  inset: 8%;
  width: 84%;
  height: 84%;
  fill: none;
  stroke-width: 11;
  stroke-linecap: square;
  pointer-events: none;
}
.own-1 .mark {
  stroke: var(--c-yellow);
}
.own-2 .mark {
  stroke: var(--c-cyan);
}
.mark:not(.ghost) {
  opacity: 0.9;
  filter: drop-shadow(0 0 0 var(--c-night)) drop-shadow(3px 3px 0 var(--c-night));
}
.mark.ghost {
  opacity: 0.35;
}
.aim-1 .mark.ghost {
  stroke: var(--c-yellow);
}
.aim-2 .mark.ghost {
  stroke: var(--c-cyan);
}
.cell.win {
  animation: win-blink 0.5s steps(1) 4;
}
@keyframes win-blink {
  50% { filter: brightness(1.5); }
}
.win-line {
  position: absolute;
  inset: 0;
  width: 100%;
  height: 100%;
  overflow: visible;
  pointer-events: none;
  z-index: 2;
}
.win-line line {
  stroke-width: 0.14;
  stroke-linecap: square;
  stroke: var(--c-yellow);
}
.win-line.by-2 line {
  stroke: var(--c-cyan);
}
.cell.shake {
  animation: shake 0.3s steps(4);
}
@keyframes shake {
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
}
.grid9.locked .cell {
  cursor: default;
}

/* ───────── 骨架 X 光片 ───────── */
.tray {
  padding: 10px 12px 12px;
}
.tray-title {
  margin-bottom: 8px;
  font-family: var(--font-display);
  font-size: clamp(13px, 1.1vw, 16px);
  font-weight: 900;
  color: var(--c-cyan);
  text-align: center;
}
.tray-hint {
  margin-left: 0.6em;
  font-size: 0.85em;
  font-weight: 400;
  color: var(--c-dim);
}
.bones {
  display: grid;
  grid-template-columns: repeat(3, var(--bone));
  gap: 8px;
}
.bone {
  /* 寬高都寫死成正方形，不靠 aspect-ratio（iPhone Safari 對 <button> 的 aspect-ratio／百分比高度算法不同，圖會被壓扁） */
  width: var(--bone);
  height: var(--bone);
  aspect-ratio: 1;
  padding: 6%;
  background: var(--film);
  border: 3px solid var(--c-blue);
}
.bone img {
  display: block;
  width: 100%;
  height: 100%;
  object-fit: contain;
  filter: brightness(0) invert(1) drop-shadow(0 0 2px var(--c-cyan));
}
/* 選了字之後，X 光片框亮起來：提示「現在選這裡」 */
.tray.armed .bone:not(:disabled) {
  border-color: var(--c-cyan);
}
.bone:not(:disabled):hover {
  border-color: var(--c-yellow);
}
.bone.used {
  opacity: 0.12;
}
.bone.bad {
  border-color: var(--c-red);
  background: #3a0a18;
}

/* 結算 */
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
  width: min(560px, 100%);
  padding: 2rem 1.5rem 1.5rem;
  text-align: center;
}
.new-record {
  margin-bottom: 0.5rem;
  font-size: 20px;
  font-weight: 700;
  color: var(--c-orange);
  letter-spacing: 0.2em;
}
.big-time {
  margin-top: 0.75rem;
  font-size: 48px;
  font-weight: 700;
  color: var(--c-yellow);
}

/* ───────── 手機直向：玩家面板 → 九宮格 → X 光片（一列 5 張） ───────── */
@media (max-aspect-ratio: 4/5) {
  .bingo {
    padding: 8px 3vw calc(8px + 22px);
    gap: 6px;
  }
  .top {
    gap: 0.6rem;
  }
  .timer {
    font-size: 26px;
  }
  .msg {
    font-size: 14px;
  }
  .play {
    flex-direction: column;
    align-items: stretch;
    gap: 8px;
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    width: auto;
  }
  .sides:has(.solo-side) {
    grid-template-columns: 1fr;
  }
  .side {
    display: flex;
    align-items: center;
    justify-content: center;
    flex-wrap: wrap;
    gap: 0 0.6rem;
    padding: 0.4rem 0.6rem;
  }
  .side-mark {
    width: 30px;
    height: 30px;
  }
  .count {
    margin: 0;
    font-size: 28px;
  }
  .turn {
    width: 100%;
    margin-top: 0.1rem;
    font-size: 0.8rem;
  }
  .ooxx-hint {
    grid-column: 1 / -1;
    font-size: 11px;
    line-height: 1.4;
  }
  .ooxx-hint br {
    display: none;
  }
  .arena {
    flex: 1;
    min-height: 0;
  }
  .field {
    /* 九宮格 3 格高＋X 光片約 1.45 格高 */
    --cell: min(calc((100cqw - 16px) / 3), calc((100cqh - 70px) / 4.45));
    --bone: calc((var(--cell) * 3 + 16px - 24px - 32px) / 5);
    flex-direction: column;
    gap: 10px;
  }
  .grid9 {
    gap: 6px;
  }
  .tray {
    padding: 6px 8px 8px;
  }
  .tray-title {
    margin-bottom: 6px;
  }
  .bones {
    grid-template-columns: repeat(5, var(--bone));
    gap: 6px;
  }
}
</style>
