<script setup lang="ts">
import { getGame } from '~/utils/games'
import { useBgm } from '~/utils/bgm'
import { FONTKING } from '~/utils/scoring'
import { DIFFICULTY_LABELS, FK_MODES, FK_ROUNDS, MIX_FAMILIES, WEIGHT_FAMILIES, fontStack, mixPool, weightPool, type FkDifficulty, type FkMode } from '~/utils/fontkingBank'

// 背景音樂（循環播放；credit 顯示在畫面底部，見 utils/bgm.ts）
useBgm('fontking')

/**
 * 通靈之王（單人）：選模式／難度 → 10 題四選一 → 結算。
 * 滑鼠、觸控直接點選項；鍵盤 1～4 直接作答，或方向鍵／WASD 移動、Enter／空白確定。
 */
const game = getGame('fontking')!
const g = useFontkingGame()
const { phase, mode, difficulty, round, q, ready, answered, chosen, timeRatio, limitSec, combo, history, points, scoreParts, feedback, correctCount, rank, avgSec } = g

/* ───────── 模式、難度（選擇記在這台裝置） ───────── */
const DIFFS: FkDifficulty[] = ['easy', 'normal', 'master']
const MODES: FkMode[] = ['mix', 'weight']
const PICK_KEY = 'arcade.fontking.pick'
const pickMode = ref<FkMode>('mix')
const pickDiff = ref<FkDifficulty>('normal')
onMounted(() => {
  const [m, d] = (localStorage.getItem(PICK_KEY) ?? '').split(':')
  if (MODES.includes(m as FkMode)) pickMode.value = m as FkMode
  if (DIFFS.includes(d as FkDifficulty)) pickDiff.value = d as FkDifficulty
})
watch([pickMode, pickDiff], ([m, d]) => {
  try {
    localStorage.setItem(PICK_KEY, `${m}:${d}`)
  } catch {
    /* 無痕模式存不了就算了 */
  }
})

/* ───────── 這台裝置的最佳紀錄（分數已依模式、難度加權，共用一筆） ───────── */
const { best, submit } = useBest('fontking')
const hiLabel = computed(() => (best.value ? `${best.value.value}` : '----'))
const newRecord = ref(false)

/* ───────── 流程 ───────── */
function begin() {
  newRecord.value = false
  void g.start(pickMode.value, pickDiff.value)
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

const levelText = computed(() => `${FK_MODES[mode.value].label}・${DIFFICULTY_LABELS[difficulty.value]}`)

watch(phase, (p) => {
  navRefresh()
  if (p !== 'over') return
  newRecord.value = submit(points.value, `${levelText.value}・答對 ${correctCount.value}/${FK_ROUNDS}`)
})

/* 結算節奏：慶祝播完才開成績、「再玩一次」先鎖一下、新紀錄蓋章（composables/useResultStage.ts） */
const { show: showResult, recordOn, lockLeft } = useResultStage({
  over: () => phase.value === 'over',
  record: () => (newRecord.value ? `${points.value} 分` : null),
})

/* 換題時選框回到第一個選項 */
watch(round, () => navRefresh())
watch(ready, (r) => r && navRefresh())

/* 鍵盤 1～4 直接作答 */
function onKey(e: KeyboardEvent) {
  if (phase.value !== 'play' || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
  const n = Number(e.key)
  if (!Number.isInteger(n) || n < 1 || n > 4) return
  const opt = q.value?.options[n - 1]
  if (opt && !document.querySelector('.confirm')) g.answer(opt.id)
}
onMounted(() => window.addEventListener('keydown', onKey))
onBeforeUnmount(() => window.removeEventListener('keydown', onKey))

const partsText = computed(() => `答對 ${scoreParts.value.base}＋速度 ${scoreParts.value.speed}＋連擊 ${scoreParts.value.combo}`)

/* ───────── 成績圖（utils/shareCard.ts） ───────── */
const shareImg = useShareImage()
function shareResult() {
  void shareImg.run(game.title, () => ({
    game: `${game.title}・${levelText.value}`,
    title: rank.value.title,
    big: String(points.value),
    bigUnit: '分',
    lines: [
      `答對 ${correctCount.value} / ${FK_ROUNDS} 題${avgSec.value === null ? '' : `・平均 ${avgSec.value.toFixed(1)} 秒`}`,
      partsText.value,
    ],
    record: newRecord.value,
    sections: [
      {
        heading: '本局題目和我的選擇',
        layout: 'quiz' as const,
        items: history.value.map((h) => {
          const mine = h.q.options.find((o) => o.id === h.chosen)?.name
          return {
            imgs: [],
            sample: { text: h.q.phrase, family: fontStack(h.q.font), weight: h.q.font.weight },
            text: h.correct ? `✓ ${h.q.answer.name}` : `✗ ${mine ?? '超時沒選'}`,
            tag: h.correct ? undefined : `正解 ${h.q.answer.name}`,
            tone: h.correct ? ('good' as const) : ('bad' as const),
          }
        }),
      },
    ],
  }))
}

/* ───────── 顯示 ───────── */
const counts = {
  mix: { easy: mixPool('easy').length, normal: mixPool('normal').length, master: mixPool('master').length },
  weight: { easy: weightPool('easy').length, normal: weightPool('normal').length, master: weightPool('master').length },
}
const handCount = MIX_FAMILIES.filter((f) => f.hand).length
const weightTotal = WEIGHT_FAMILIES.reduce((n, f) => n + f.fonts.length, 0)

const timerSegs = 20
const litSegs = computed(() => Math.ceil(timeRatio.value * timerSegs))
const timerTone = computed(() => (timeRatio.value <= 0.25 ? 'danger' : timeRatio.value <= 0.5 ? 'warn' : ''))

function optState(id: string) {
  if (!answered.value || !q.value) return ''
  if (id === q.value.answer.id) return 'correct'
  if (id === chosen.value) return 'wrong'
  return 'dim'
}
</script>

<template>
  <main v-if="phase === 'idle'" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6">
    <HiScoreBanner :label="hiLabel" :note="best?.note" />
    <ModeSelect :title="game.title" :subtitle="game.subtitle" :duel="false" @start="begin">
      <div class="picks modes" role="radiogroup" aria-label="模式">
        <button v-for="m in MODES" :key="m" type="button" role="radio" class="pick" :class="{ on: pickMode === m }" :aria-checked="pickMode === m" @click="pickMode = m">
          <span class="pick-name">{{ FK_MODES[m].label }}</span>
          <span class="pick-desc">{{ FK_MODES[m].desc }}</span>
        </button>
      </div>
      <div class="picks diffs" role="radiogroup" aria-label="難度">
        <button v-for="d in DIFFS" :key="d" type="button" role="radio" class="pick" :class="{ on: pickDiff === d }" :aria-checked="pickDiff === d" @click="pickDiff = d">
          <span class="pick-name">{{ DIFFICULTY_LABELS[d] }}</span>
          <span class="pick-desc">{{ FK_MODES[pickMode].diffDesc[d] }}</span>
        </button>
      </div>
    </ModeSelect>
    <details class="rules px-panel">
      <summary class="px-kicker cursor-pointer">遊戲規則</summary>
      <ul v-no-orphan class="mt-3 grid gap-1 text-sm text-[var(--c-dim)]">
        <li>・一局 {{ FK_ROUNDS }} 題，看句子是用哪一款 justfont 字體寫的，四選一。<b class="text-[var(--c-white)]">需要網路</b>（字型即時從 justfont 載入）。</li>
        <li>・<b class="text-[var(--c-yellow)]">字型辨識</b>：精選、台文、手寫字混在一起出題（共 {{ MIX_FAMILIES.length }} 套，手寫 {{ handCount }} 套），每題 {{ FK_MODES.mix.times.normal }} 秒。</li>
        <li>・<b class="text-[var(--c-yellow)]">字重辨識</b>：同一套字體猜字重（{{ WEIGHT_FAMILIES.length }} 套、{{ weightTotal }} 個字重），比較難，分數加權較高。</li>
        <li>・目前選的「{{ FK_MODES[pickMode].label }}・{{ DIFFICULTY_LABELS[pickDiff] }}」：{{ FK_MODES[pickMode].diffDesc[pickDiff] }}，{{ counts[pickMode][pickDiff] }} 套字體，<template v-if="pickMode === 'mix'">每題 {{ FK_MODES.mix.times[pickDiff] }} 秒，</template>分數 ×{{ FONTKING.weight[pickMode][pickDiff] }}。</li>
        <li>・每題答對 {{ FONTKING.perCorrect }} 分＋<b class="text-[var(--c-white)]">速度加分</b>（越快越多，最多 {{ FONTKING.speedBonus }}）＋<b class="text-[var(--c-white)]">連擊加分</b>（連續答對第 2 題起每題多 {{ FONTKING.comboStep }}，最多 {{ FONTKING.comboMax }}；答錯或超時重算），再乘上難度加權。</li>
        <li>・1.5 秒內答對是 YBSG！</li>
        <li class="kb-only">・鍵盤：1～4 直接作答，或方向鍵／WASD 移動、Enter 確定，Esc 離開。</li>
      </ul>
    </details>
    <FontkingCredit />
    <NuxtLink to="/" class="text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 回首頁</NuxtLink>
  </main>

  <!-- 載入字型 -->
  <main v-else-if="phase === 'loading' || phase === 'failed'" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6 text-center">
    <template v-if="phase === 'loading'">
      <p class="px-kicker blink text-xl">字型載入中…</p>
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
  <main v-else class="fk" data-in-game :data-nav-lock="showResult ? undefined : ''" :data-nav-wait="phase === 'over' && !showResult ? '' : undefined">
    <header class="top">
      <button class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="quit">✕ 離開</button>
      <PixelTitle class="top-title" :text="game.title" size="clamp(20px, 2.4vw, 34px)" />
      <span class="px-tag level">{{ levelText }}</span>
      <p class="hi px-num">
        <span class="hi-k">BEST</span> <b>{{ hiLabel }}</b>
      </p>
    </header>

    <p class="hud px-num">
      <span><small>Q</small> {{ Math.min(round + 1, FK_ROUNDS) }}<small>/{{ FK_ROUNDS }}</small></span>
      <span><small>SCORE</small> <b>{{ points }}</b></span>
      <span><small>COMBO</small> <b class="combo">{{ combo }}</b></span>
    </p>

    <div class="timer" :class="timerTone" :title="`每題 ${limitSec} 秒`">
      <i v-for="k in timerSegs" :key="k" :class="{ lit: k <= litSegs }" />
    </div>

    <section v-if="q" class="paper">
      <p class="hint">{{ q.hint }}</p>
      <p class="sample jf-text" :class="[q.font.id, { hidden: !ready }]">{{ q.phrase }}</p>
      <p v-if="!ready" class="wait blink px-num">LOADING…</p>
    </section>

    <section v-if="q" class="options" :data-nav-scope="phase === 'play' ? '' : undefined">
      <button
        v-for="(o, i) in q.options"
        :key="`${round}-${o.id}`"
        type="button"
        class="option"
        :class="optState(o.id)"
        :data-fk-opt="o.id"
        :disabled="!ready || answered"
        data-nav
        @click="g.answer(o.id)"
      >
        <span class="key px-num">{{ i + 1 }}</span>
        <span class="name" :class="answered ? ['jf-text', o.font.id] : []">{{ o.name }}</span>
      </button>
    </section>

    <p class="feedback" :class="feedback ? (feedback.ok ? 'good' : 'bad') : ''">{{ feedback?.text ?? ' ' }}</p>
    <p class="keys kb-only">鍵盤：1～4 作答・方向鍵移動・Enter 確定・Esc 離開</p>

    <!-- 結算 -->
    <div v-if="phase === 'over' && showResult" class="result-wrap">
      <section class="result px-panel px-panel--hot" data-nav-scope>
        <p v-if="recordOn" class="new-record stamp px-num">★ NEW RECORD ★</p>
        <p class="px-kicker">{{ levelText }}</p>
        <PixelTitle :text="rank.title" size="clamp(32px, 4.4vw, 56px)" />
        <p class="mt-1 text-sm text-[var(--c-dim)]">{{ rank.desc }}</p>

        <div class="stats">
          <div><p class="px-label">答對</p><p class="stat px-num">{{ correctCount }}<small>/{{ FK_ROUNDS }}</small></p></div>
          <div><p class="px-label">平均秒數</p><p class="stat px-num">{{ avgSec === null ? '—' : `${avgSec.toFixed(1)}s` }}</p></div>
          <div><p class="px-label">分數</p><p class="stat pts px-num">{{ points }}</p></div>
        </div>
        <p class="mt-2 text-sm text-[var(--c-teal)]">{{ partsText }}</p>
        <p class="text-sm text-[var(--c-dim)]">最佳紀錄 {{ best ? `${best.value} 分` : '—' }}</p>

        <ol class="review">
          <li v-for="(h, k) in history" :key="k" :class="{ miss: !h.correct }">
            <span class="mark px-num">{{ h.correct ? '✓' : '✗' }}</span>
            <span class="r-sample jf-text" :class="h.q.font.id">{{ h.q.phrase }}</span>
            <span class="r-meta">
              <b>{{ h.q.answer.name }}</b>{{ h.q.note }}
              <small v-if="!h.correct">{{ h.chosen ? `（你選了 ${h.q.options.find((o) => o.id === h.chosen)?.name}）` : '（超時）' }}</small>
            </span>
            <span class="r-time px-num">{{ h.sec.toFixed(1) }}s</span>
          </li>
        </ol>

        <ResultNext :lock-left="lockLeft" :share="{ busy: shareImg.busy.value, note: shareImg.note.value }" @again="begin" @menu="toMenu" @share="shareResult" />
        <FontkingCredit class="mt-4" />
      </section>
    </div>
  </main>
</template>

<style scoped>
.rules {
  width: min(560px, 100%);
  padding: 1rem 1.25rem;
}

/* ───────── 模式、難度 ───────── */
.picks {
  display: grid;
  gap: 0.5rem;
}
.modes {
  margin-top: 1.25rem;
  grid-template-columns: 1fr 1fr;
}
.diffs {
  margin-top: 0.5rem;
  grid-template-columns: repeat(3, 1fr);
}
.pick {
  display: grid;
  align-content: start;
  gap: 0.2rem;
  min-height: 44px;
  padding: 0.6rem 0.5rem;
  color: var(--c-white);
  border: 3px solid var(--c-blue);
}
.pick.on {
  border-color: var(--c-yellow);
}
.pick.on .pick-name {
  color: var(--c-yellow);
}
.pick-desc {
  font-size: 0.75rem;
  line-height: 1.5;
  color: var(--c-dim);
}

/* ───────── 遊戲 ───────── */
.fk {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  /* 底部多留 22px 給背景音樂 credit（BgmCredit） */
  padding: 1.5vh 3vw calc(2vh + 22px);
  gap: 1.6vh;
}
.top {
  display: flex;
  align-items: center;
  gap: 1rem;
  flex-wrap: wrap;
}
.hi {
  margin-left: auto;
  font-size: clamp(16px, 1.6vw, 22px);
}
.hi-k {
  color: var(--c-orange);
  letter-spacing: 0.15em;
}
.hi b {
  color: var(--c-yellow);
  font-size: 1.3em;
}
.hud {
  display: flex;
  justify-content: center;
  gap: 2rem;
  align-items: baseline;
  font-size: clamp(16px, 1.6vw, 22px);
}
.hud small {
  color: var(--c-orange);
  font-size: 0.65em;
  letter-spacing: 0.12em;
}
.hud b {
  color: var(--c-yellow);
  font-size: 1.25em;
}
.hud .combo {
  color: var(--c-cyan);
}
/* 點陣計時條：一格一格熄掉 */
.timer {
  display: grid;
  grid-template-columns: repeat(20, 1fr);
  gap: 4px;
  height: 16px;
}
.timer i {
  background: rgba(70, 242, 255, 0.12);
}
.timer i.lit {
  background: var(--c-cyan);
}
.timer.warn i.lit {
  background: var(--c-yellow);
}
.timer.danger i.lit {
  background: var(--c-red);
}

/* 題目紙：白底、真正的字體（全站點陣風格的例外，跟文字風景內文一樣） */
.paper {
  position: relative;
  flex: 1;
  min-height: 0;
  display: grid;
  align-content: center;
  justify-items: center;
  gap: 1.5vh;
  padding: 3vh 4vw;
  background: #fbf8f1;
  color: #2d2a26;
  border: 4px solid var(--c-yellow);
  box-shadow: 8px 8px 0 var(--c-blue);
}
.hint {
  font-size: clamp(14px, 1.4vw, 18px);
  color: #6f675c;
}
.sample {
  font-size: clamp(36px, 5.4vw, 84px);
  line-height: 1.35;
  text-align: center;
  word-break: keep-all;
  overflow-wrap: anywhere;
}
.sample.hidden {
  visibility: hidden;
}
.wait {
  position: absolute;
  color: #6f675c;
}
.jf-text {
  -webkit-font-smoothing: antialiased;
  -moz-osx-font-smoothing: grayscale;
  font-smooth: auto;
  text-rendering: optimizeLegibility;
}

.options {
  display: grid;
  grid-template-columns: 1fr 1fr;
  gap: 1.2vh 1.5vw;
}
.option {
  display: flex;
  align-items: center;
  gap: 1rem;
  min-height: 9vh;
  padding: 0.6rem 1.2rem;
  text-align: left;
  font-size: clamp(18px, 2vw, 28px);
  color: var(--c-white);
  border: 3px solid var(--c-blue);
  background: rgba(5, 4, 26, 0.75);
  box-shadow: 4px 4px 0 var(--c-blue);
}
.option:not(:disabled):hover {
  border-color: var(--c-cyan);
}
.option .key {
  flex: none;
  width: 1.8em;
  height: 1.8em;
  display: grid;
  place-items: center;
  font-size: 0.75em;
  color: var(--c-night);
  background: var(--c-yellow);
}
.option.correct {
  border-color: var(--c-teal);
  background: rgba(0, 200, 160, 0.25);
}
.option.correct .key {
  background: var(--c-teal);
}
.option.wrong {
  border-color: var(--c-red);
  background: rgba(239, 68, 68, 0.25);
}
.option.wrong .key {
  background: var(--c-red);
  color: var(--c-white);
}
.option.dim {
  opacity: 0.5;
}
.option[data-nav-on] {
  outline-color: var(--c-yellow);
}
.feedback {
  min-height: 1.6em;
  text-align: center;
  font-size: clamp(16px, 1.6vw, 22px);
  font-weight: 700;
}
.feedback.good {
  color: var(--c-teal);
}
.feedback.bad {
  color: var(--c-orange);
}
.keys {
  align-self: center;
  /* 墊底色，不被背景網格線干擾 */
  padding: 0.1rem 0.6rem;
  background: rgba(5, 4, 26, 0.72);
  text-align: center;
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
  padding: 1.5rem;
  background: rgba(5, 4, 26, 0.75);
}
.result {
  width: min(980px, 100%);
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
  margin-top: 1rem;
  display: grid;
  grid-template-columns: repeat(3, 1fr);
  gap: 0.75rem;
}
.stat {
  font-size: 30px;
  font-weight: 700;
  color: var(--c-white);
}
.stat small {
  font-size: 0.5em;
  color: var(--c-dim);
}
.stat.pts {
  color: var(--c-yellow);
}
.review {
  margin-top: 1rem;
  display: grid;
  gap: 0.4rem;
  text-align: left;
}
@media (min-width: 1100px) {
  .review {
    grid-template-columns: 1fr 1fr;
    gap: 0.4rem 0.75rem;
  }
  .result {
    width: min(1280px, 100%);
  }
}
.review li {
  display: grid;
  grid-template-columns: 1.6em minmax(0, 1.3fr) minmax(0, 1fr) 3em;
  align-items: center;
  gap: 0.75rem;
  padding: 0.35rem 0.75rem;
  background: #fbf8f1;
  color: #2d2a26;
  border-left: 6px solid var(--c-teal);
}
.review li.miss {
  border-left-color: var(--c-red);
}
.mark {
  font-weight: 700;
}
.r-sample {
  font-size: 20px;
  white-space: nowrap;
  overflow: hidden;
  text-overflow: ellipsis;
}
.r-meta {
  font-size: 13px;
}
.r-meta small {
  display: block;
  color: #b91c1c;
}
.r-time {
  text-align: right;
  font-size: 12px;
  color: #6f675c;
}

/* ───────── 手機直向 ───────── */
@media (max-aspect-ratio: 4/5) {
  .fk {
    padding: 8px 3vw calc(8px + 22px);
    gap: 10px;
  }
  .top {
    gap: 0.6rem;
    flex-wrap: nowrap;
  }
  /* 難度說明在手機上一行只有三、四個字，不好讀：收起來，規則裡有寫 */
  .diffs .pick {
    align-content: center;
  }
  .diffs .pick-desc {
    display: none;
  }
  /* 模式・難度在手機標題列放不下（結算會寫） */
  .level {
    display: none;
  }
  .hud {
    justify-content: space-between;
    gap: 0.75rem;
  }
  .timer {
    gap: 3px;
    height: 12px;
  }
  .paper {
    padding: 1rem;
    box-shadow: 5px 5px 0 var(--c-blue);
  }
  .sample {
    font-size: clamp(34px, 11vw, 64px);
  }
  .options {
    grid-template-columns: 1fr;
    gap: 9px;
  }
  .option {
    min-height: 54px;
    padding: 0.4rem 0.9rem;
    font-size: 18px;
  }
  .result-wrap {
    padding: 0.75rem;
  }
  .result {
    padding: 1.25rem 0.9rem 1rem;
  }
  .stat {
    font-size: 26px;
  }
  .review li {
    grid-template-columns: 1.4em minmax(0, 1fr) 3em;
    gap: 0.1rem 0.5rem;
  }
  .r-meta {
    grid-column: 2;
    grid-row: 2;
  }
  .r-time {
    grid-column: 3;
    grid-row: 1;
  }
}
</style>
