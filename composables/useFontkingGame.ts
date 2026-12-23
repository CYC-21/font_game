import { fontkingScore } from '~/utils/scoring'
import { FK_MODES, FK_ROUNDS, buildQuestions, type FkDifficulty, type FkMode, type FkQuestion } from '~/utils/fontkingBank'
import { ensureFontLoaded, loadJfFonts } from '~/composables/useJfFonts'

/**
 * 通靈之王：一局 10 題，看句子四選一。
 * - 分數邊玩邊累計（utils/scoring.ts 的 fontkingScore：答對＋速度＋連擊），結束時的分數就是最佳紀錄比的分數。
 * - 答對 1.3 秒後自動下一題、答錯／超時 2.2 秒後自動下一題（不用按）。
 * - YBSG：1.5 秒內答對。
 */
/** failed＝字型服務連不上：題目就是認字型，用系統字體沒得玩，請玩家重試（活動版是照玩） */
export type FkPhase = 'idle' | 'loading' | 'failed' | 'play' | 'over'

export interface FkAnswer {
  q: FkQuestion
  chosen: string | null
  correct: boolean
  sec: number
  timeLeftRatio: number
}

const YBSG_SEC = 1.5
const NEXT_OK_MS = 1300
const NEXT_BAD_MS = 2200

export function useFontkingGame() {
  const fx = useGameFx()

  const phase = ref<FkPhase>('idle')
  const mode = ref<FkMode>('mix')
  const difficulty = ref<FkDifficulty>('normal')

  const questions = shallowRef<FkQuestion[]>([])
  const round = ref(0)
  const q = computed(() => questions.value[round.value] ?? null)
  /** 字型還沒好之前先蓋住題目、不能作答 */
  const ready = ref(false)
  const answered = ref(false)
  const chosen = ref<string | null>(null)
  const timeRatio = ref(1)
  const combo = ref(0)
  const maxCombo = ref(0)
  const history = ref<FkAnswer[]>([])
  const scoreParts = computed(() => fontkingScore({ mode: mode.value, difficulty: difficulty.value, answers: history.value }))
  const points = computed(() => scoreParts.value.total)
  const feedback = ref<{ ok: boolean; text: string } | null>(null)
  let qStart = 0
  let pausedAt = 0
  let raf = 0
  let nextTimer = 0
  let lastSec = 0
  let runId = 0

  const limitSec = computed(() => FK_MODES[mode.value].times[difficulty.value])

  async function start(m: FkMode, d: FkDifficulty) {
    stop()
    mode.value = m
    difficulty.value = d
    phase.value = 'loading'
    const qs = buildQuestions(m, d)
    const run = ++runId
    const status = await loadJfFonts(qs)
    // 等字型時按了離開（或又重開一局）：這次的結果不用了
    if (run !== runId || phase.value !== 'loading') return
    if (status !== 'active') {
      phase.value = 'failed'
      return
    }
    questions.value = qs
    round.value = 0
    combo.value = 0
    maxCombo.value = 0
    history.value = []
    fx.resetCombo('fk')
    phase.value = 'play'
    fx.sfx('go')
    void showQuestion()
  }

  async function showQuestion() {
    window.clearTimeout(nextTimer)
    if (round.value >= FK_ROUNDS) return finish()
    const cur = q.value!
    ready.value = false
    answered.value = true // 字型就緒前先鎖住
    chosen.value = null
    feedback.value = null
    timeRatio.value = 1
    const at = round.value
    const run = runId
    await ensureFontLoaded(cur.font, cur.phrase)
    if (run !== runId || at !== round.value || phase.value !== 'play') return
    ready.value = true
    answered.value = false
    qStart = performance.now()
    lastSec = Math.ceil(limitSec.value)
    loop()
  }

  function loop() {
    cancelAnimationFrame(raf)
    const frame = () => {
      if (answered.value || phase.value !== 'play') return
      if (!pausedAt) {
        const limit = limitSec.value * 1000
        const elapsed = performance.now() - qStart
        timeRatio.value = Math.max(0, 1 - elapsed / limit)
        const secLeft = Math.ceil((limit - elapsed) / 1000)
        if (secLeft < lastSec) {
          lastSec = secLeft
          if (secLeft <= 3 && secLeft > 0) fx.sfx('count')
        }
        if (timeRatio.value <= 0) return answer(null)
      }
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  }

  /** 離開確認視窗開著時暫停計時 */
  function setPaused(v: boolean) {
    if (v && !pausedAt) pausedAt = performance.now()
    else if (!v && pausedAt) {
      qStart += performance.now() - pausedAt
      pausedAt = 0
    }
  }

  function optionEl(id: string): Element | null {
    return document.querySelector(`[data-fk-opt="${CSS.escape(id)}"]`)
  }

  function answer(id: string | null) {
    if (answered.value || !ready.value || phase.value !== 'play' || pausedAt) return
    answered.value = true
    cancelAnimationFrame(raf)
    const cur = q.value!
    const limit = limitSec.value * 1000
    const elapsed = Math.min(performance.now() - qStart, limit)
    const ratio = Math.max(0, 1 - elapsed / limit)
    const ok = id === cur.answer.id
    const before = scoreParts.value
    chosen.value = id
    history.value.push({ q: cur, chosen: id, correct: ok, sec: elapsed / 1000, timeLeftRatio: ratio })
    if (ok) {
      combo.value += 1
      maxCombo.value = Math.max(maxCombo.value, combo.value)
      const after = scoreParts.value
      const plus = `+${after.total - before.total}`
      const speedPlus = after.speed - before.speed
      const comboPlus = after.combo - before.combo
      const at = optionEl(cur.answer.id)
      if (elapsed / 1000 <= YBSG_SEC) fx.ybsg(at, `秒答 ${plus}`, { key: 'fk', flash: false })
      else fx.hit(at, { key: 'fk', label: plus })
      feedback.value = { ok: true, text: `答對了！${plus}（速度 +${speedPlus}${comboPlus ? `、${combo.value} 連擊 +${comboPlus}` : ''}）` }
    } else {
      combo.value = 0
      fx.miss(id ? optionEl(id) : null, { key: 'fk', label: id ? 'MISS' : 'TIME UP' })
      if (!id) fx.sfx('timeup')
      feedback.value = { ok: false, text: `${id ? '可惜！' : '時間到！'}正確答案是「${cur.answer.name}」${cur.note}` }
    }
    nextTimer = window.setTimeout(next, ok ? NEXT_OK_MS : NEXT_BAD_MS)
  }

  function next() {
    if (phase.value !== 'play') return
    if (pausedAt) {
      // 確認視窗開著：關掉後再跳
      nextTimer = window.setTimeout(next, 300)
      return
    }
    round.value += 1
    void showQuestion()
  }

  const correctCount = computed(() => history.value.filter((h) => h.correct).length)
  const rank = computed(() => {
    const r = correctCount.value / FK_ROUNDS
    return FK_MODES[mode.value].ranks.find((x) => r >= x.min)!
  })
  const avgSec = computed(() => {
    const ok = history.value.filter((h) => h.correct)
    return ok.length ? ok.reduce((a, h) => a + h.sec, 0) / ok.length : null
  })

  function finish() {
    if (phase.value !== 'play') return
    cancelAnimationFrame(raf)
    phase.value = 'over'
    const ok = history.value.filter((h) => h.correct)
    const sub = `${ok.length} / ${FK_ROUNDS} 題・${points.value} 分`
    if (ok.length === FK_ROUNDS) fx.celebrate('PERFECT!', { sub })
    else if (ok.length >= FK_ROUNDS * 0.5) fx.celebrate('FINISH!', { sub })
    else {
      fx.sfx('finish')
      fx.big('FINISH', { sub, tone: 'info' })
    }
  }

  function stop() {
    cancelAnimationFrame(raf)
    window.clearTimeout(nextTimer)
    pausedAt = 0
    phase.value = 'idle'
  }

  onBeforeUnmount(stop)

  return {
    phase,
    mode,
    difficulty,
    questions,
    round,
    q,
    ready,
    answered,
    chosen,
    timeRatio,
    limitSec,
    combo,
    maxCombo,
    history,
    points,
    scoreParts,
    feedback,
    correctCount,
    rank,
    avgSec,
    start,
    answer,
    setPaused,
    stop,
  }
}
