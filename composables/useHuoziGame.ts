import { huoziScore } from '~/utils/scoring'
import { pickHuoziSet, type HuoziSet } from '~/utils/huoziBank'
import { cutHuoziSet, stackParts, type HuoziChar } from '~/utils/huoziEngine'
import { loadZuziFont } from '~/utils/zuziEngine'
import { loadJfText } from '~/composables/useJfFonts'

/**
 * 分合活字（單人）：一局一個部件、五個缺了它的字，和五片形狀不同的部件。
 * - 把五片都放上去才能按「確認」，一次看對錯；放對的固定，放錯的回到下面重放。
 * - 部件、字卡都用「第幾個字」（0–4）編號：部件 i 原本屬於字卡 i。
 * - 計時：確認後的動畫、離開確認視窗開著時不算。
 */
export type HuoziPhase = 'idle' | 'loading' | 'failed' | 'play' | 'check' | 'over'

const STEP_MS = 160
const BACK_MS = 900

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

export function useHuoziGame() {
  const fx = useGameFx()

  const phase = ref<HuoziPhase>('idle')
  const set = shallowRef<HuoziSet | null>(null)
  const chars = shallowRef<HuoziChar[]>([])
  /** 五片疊在一起的圖 */
  const stack = ref('')
  /** 字卡、部件在畫面上的順序 */
  const boards = ref<number[]>([])
  const tray = ref<number[]>([])
  /** 每張字卡上放了哪一片（null＝空的） */
  const placed = ref<(number | null)[]>([])
  /** 每張字卡第幾次確認才對（0＝還沒對） */
  const solved = ref<number[]>([])
  const bad = ref<Set<number>>(new Set())
  /** 目前拿著的部件 */
  const sel = ref<number | null>(null)
  const tries = ref(0)
  const mistakes = ref(0)
  const message = ref('')

  /* ───────── 計時 ───────── */
  const elapsed = ref(0)
  let acc = 0
  let from = 0
  let ticker = 0
  const tick = () => (elapsed.value = (acc + (from ? performance.now() - from : 0)) / 1000)
  function clockOn() {
    if (from) return
    from = performance.now()
    ticker = window.setInterval(tick, 100)
  }
  function clockOff() {
    if (from) acc += performance.now() - from
    from = 0
    window.clearInterval(ticker)
    tick()
  }

  let timers: number[] = []
  const later = (fn: () => void, ms: number) => timers.push(window.setTimeout(fn, ms))
  let runId = 0

  const full = computed(() => placed.value.length > 0 && placed.value.every((p) => p !== null))
  const doneCount = computed(() => solved.value.filter((n) => n > 0).length)
  const score = computed(() => huoziScore({ tries: solved.value, sec: elapsed.value }))

  /** 載字型＋切字；切不出來回傳 null */
  async function prepare(s: HuoziSet): Promise<HuoziChar[] | null> {
    const text = s.chars.map((c) => c.ch).join('')
    const f = s.font
    try {
      if (!f.jf) await loadZuziFont()
      else if (!(await loadJfText({ name: f.jf, family: f.family, weight: f.weight, text }))) return null
      return cutHuoziSet(s)
    } catch {
      return null
    }
  }

  async function start() {
    stop()
    phase.value = 'loading'
    const run = ++runId
    let s = pickHuoziSet()
    let list = await prepare(s)
    // justfont 連不上：改玩專案內粉圓的題目，不用網路
    if (!list && s.font.jf) {
      s = pickHuoziSet(true)
      list = await prepare(s)
    }
    const pile = list ? await stackParts(list) : ''
    // 載入時按了取消（或又重開一局）
    if (run !== runId || phase.value !== 'loading') return
    if (!list) {
      phase.value = 'failed'
      return
    }
    set.value = s
    chars.value = list
    stack.value = pile
    const ids = list.map((_, i) => i)
    boards.value = shuffle(ids)
    tray.value = shuffle(ids)
    placed.value = ids.map(() => null)
    solved.value = ids.map(() => 0)
    bad.value = new Set()
    sel.value = null
    tries.value = mistakes.value = 0
    acc = elapsed.value = 0
    message.value = `把「${s.part}」放回它的字`
    fx.resetCombo('hz')
    phase.value = 'play'
    fx.sfx('go')
    clockOn()
  }

  const slotOf = (piece: number) => placed.value.indexOf(piece)

  /** 把部件放到字卡上；字卡上原本有東西就對調（從下面拿的就換回下面） */
  function place(piece: number, slot: number) {
    if (phase.value !== 'play' || solved.value[slot]) return
    const next = [...placed.value]
    const src = slotOf(piece)
    const old = next[slot]!
    if (src >= 0) next[src] = old
    next[slot] = piece
    placed.value = next
    sel.value = null
    fx.sfx('flip')
    message.value = full.value ? '都放好了，按「確認」看對錯' : `把「${set.value!.part}」放回它的字`
  }

  /** 放回下面 */
  function putBack(piece: number) {
    if (phase.value !== 'play') return
    const src = slotOf(piece)
    if (src >= 0) placed.value = placed.value.map((p, i) => (i === src ? null : p))
    sel.value = null
    fx.sfx('click')
  }

  function tapPiece(piece: number) {
    if (phase.value !== 'play') return
    sel.value = sel.value === piece ? null : piece
    fx.sfx('select')
  }

  function tapSlot(slot: number) {
    if (phase.value !== 'play' || solved.value[slot]) return
    const here = placed.value[slot] ?? null
    if (sel.value === null) {
      if (here !== null) tapPiece(here)
      else {
        fx.sfx('deny')
        message.value = `請先選一片「${set.value!.part}」`
      }
    } else if (sel.value === here) putBack(here)
    else place(sel.value, slot)
  }

  function slotEl(slot: number) {
    return document.querySelector(`[data-hz-slot="${slot}"]`)
  }

  function confirm() {
    if (phase.value !== 'play' || !full.value) return
    phase.value = 'check'
    clockOff()
    sel.value = null
    tries.value += 1
    const todo = boards.value.filter((i) => !solved.value[i])
    const wrong: number[] = []
    todo.forEach((slot, k) => {
      const p = placed.value[slot]!
      // 一定要是這個字自己的部件，長得再像也不能互換
      const ok = p === slot
      if (!ok) wrong.push(slot)
      later(() => {
        if (ok) {
          solved.value = solved.value.map((n, i) => (i === slot ? tries.value : n))
          fx.hit(slotEl(slot), { key: 'hz', label: chars.value[slot]!.ch })
        } else {
          bad.value = new Set([...bad.value, slot])
          fx.miss(slotEl(slot), { key: 'hz', label: '✕' })
        }
      }, k * STEP_MS)
    })
    mistakes.value += wrong.length
    const end = (todo.length - 1) * STEP_MS
    if (!wrong.length) {
      later(finish, end + 500)
      return
    }
    message.value = `對 ${todo.length - wrong.length} 個，錯 ${wrong.length} 個`
    later(() => {
      placed.value = placed.value.map((p, i) => (wrong.includes(i) ? null : p))
      bad.value = new Set()
      message.value = `剩 ${wrong.length} 個，比比看寬窄和高低`
      phase.value = 'play'
      if (!paused) clockOn()
      navRefresh()
    }, end + BACK_MS)
  }

  let paused = false
  /** 離開確認視窗開著時不計時 */
  function setPaused(v: boolean) {
    paused = v
    if (v) clockOff()
    else if (phase.value === 'play') clockOn()
  }

  function finish() {
    phase.value = 'over'
    message.value = '全部歸位！'
    const sub = `${score.value.total} 分`
    fx.celebrate(tries.value === 1 ? 'PERFECT!' : 'CLEAR!', { sub })
  }

  function stop() {
    timers.forEach((t) => window.clearTimeout(t))
    timers = []
    clockOff()
    paused = false
    phase.value = 'idle'
  }
  onBeforeUnmount(stop)

  return {
    phase, set, chars, stack, boards, tray, placed, solved, bad, sel, tries, mistakes, message,
    elapsed, full, doneCount, score, slotOf,
    start, stop, place, putBack, tapPiece, tapSlot, confirm, setPaused,
  }
}
