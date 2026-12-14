import type { PlayMode } from '~/types'
import { pickBingoSet, type BingoItem, type BingoSet } from '~/utils/bingoBank'
import { BINGO } from '~/utils/scoring'

/**
 * 字體 X 光（原「字骨架賓果」，2026-12-14 改名；移植自 小聚 124/九宮格遊戲，規則見該資料夾的「九宮格遊戲.md」）。
 *
 * 九宮格每格是同一個字的不同字體（字面），玩家先點一格字面，再從骨架選項裡挑出它的骨架。
 * - 雙人對戰（原玩法，圈圈叉叉：1P ○、2P ✕）：抽先攻；答對佔領該格並換人，答錯不換人、繼續選；先三格連線者勝，九格佔滿沒連線＝平手。不記紀錄。
 * - 單人挑戰（通用版新增）：計時把九格全部配對完，每答錯一次加 BINGO.penaltySec 秒；時間越短越好，記成這台裝置的最佳紀錄。
 */

export type BingoPhase = 'idle' | 'draw' | 'play' | 'over'
export type BingoOwner = 0 | 1 | 2

/** 雙人圈圈叉叉的記號 */
export const MARK = ['', '○', '✕'] as const

export const BINGO_LINES = [
  [0, 1, 2], [3, 4, 5], [6, 7, 8],
  [0, 3, 6], [1, 4, 7], [2, 5, 8],
  [0, 4, 8], [2, 4, 6],
] as const

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

export function useBingoGame() {
  const fx = useGameFx()

  const mode = ref<PlayMode>('solo')
  const phase = ref<BingoPhase>('idle')
  const set = shallowRef<BingoSet | null>(null)
  /** 九宮格：每個位置放哪一個字面 */
  const cells = ref<BingoItem[]>([])
  /** 骨架選項的排列順序（item.n） */
  const tray = ref<number[]>([])
  /** 每格被誰拿下：0＝還沒、1＝1P、2＝2P（單人時答對都算 1） */
  const owner = ref<BingoOwner[]>([])
  /** 已經用掉的骨架（item.n） */
  const used = ref<Set<number>>(new Set())
  /** 目前選到的格子 */
  const sel = ref<number | null>(null)
  /** 雙人：輪到誰（1 或 2） */
  const cur = ref<1 | 2>(1)
  const winLine = ref<number[] | null>(null)
  /** 雙人結果：1、2 或 0（平手） */
  const winner = ref<0 | 1 | 2 | null>(null)
  const mistakes = ref([0, 0, 0])
  const message = ref('')
  /** 最近答錯的格子／骨架（畫面抖一下、標紅） */
  const badCell = ref<number | null>(null)
  const badBone = ref<number | null>(null)
  let badSeq = 0

  const startedAt = ref(0)
  const endedAt = ref(0)
  const now = ref(Date.now())
  let ticker = 0
  let timers: number[] = []

  const elapsed = computed(() => (startedAt.value ? ((endedAt.value || now.value) - startedAt.value) / 1000 : 0))
  /** 單人成績：秒數＋答錯加秒 */
  const totalSec = computed(() => elapsed.value + mistakes.value[1]! * BINGO.penaltySec)
  const doneCount = computed(() => owner.value.filter((o) => o).length)

  function later(fn: () => void, ms: number) {
    timers.push(window.setTimeout(fn, ms))
  }
  function clearAll() {
    timers.forEach((t) => window.clearTimeout(t))
    timers = []
    window.clearInterval(ticker)
    ticker = 0
  }

  function centerOf(selector: string) {
    const r = document.querySelector(selector)?.getBoundingClientRect()
    return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : null
  }

  function start(m: PlayMode) {
    clearAll()
    const s = pickBingoSet(set.value?.id)
    if (!s) {
      message.value = '題庫是空的：請先用 scripts/bingo_import.py 匯入題組'
      return
    }
    mode.value = m
    set.value = s
    cells.value = shuffle(s.items)
    tray.value = shuffle(s.items.map((it) => it.n))
    owner.value = Array(9).fill(0)
    used.value = new Set()
    sel.value = null
    winLine.value = null
    winner.value = null
    mistakes.value = [0, 0, 0]
    badCell.value = badBone.value = null
    startedAt.value = endedAt.value = 0
    fx.resetCombo()

    if (m === 'duel') {
      // 抽先攻：名字輪流亮，最後停在其中一位
      phase.value = 'draw'
      let n = 0
      const first: 1 | 2 = Math.random() < 0.5 ? 1 : 2
      const total = 13 + (first === 2 ? 1 : 0)
      const spin = () => {
        cur.value = (n % 2 === 0 ? 1 : 2) as 1 | 2
        message.value = `抽籤中… ${cur.value}P`
        fx.sfx('select')
        n++
        if (n < total) later(spin, 90 + n * 8)
        else {
          message.value = `${first}P 先攻！`
          fx.sfx('turn', first)
          later(() => {
            phase.value = 'play'
            startedAt.value = Date.now()
            turnMsg()
          }, 1000)
        }
      }
      spin()
      return
    }

    phase.value = 'draw'
    cur.value = 1
    message.value = 'READY?'
    later(() => {
      phase.value = 'play'
      fx.sfx('go')
      startedAt.value = Date.now()
      now.value = startedAt.value
      ticker = window.setInterval(() => (now.value = Date.now()), 100)
      message.value = '點一個字，再從 X 光片裡找出它的骨架'
    }, 1200)
  }

  function turnMsg() {
    message.value = `${cur.value}P（${MARK[cur.value]}）：點一個字，找出它的骨架`
  }

  function pickCell(pos: number) {
    if (phase.value !== 'play' || owner.value[pos]) return
    sel.value = pos
    fx.sfx('flip')
    message.value = mode.value === 'duel' ? `${cur.value}P（${MARK[cur.value]}）：這個字的骨架是哪一張？` : '這個字的骨架是哪一張？'
  }

  function pickBone(n: number) {
    if (phase.value !== 'play' || used.value.has(n)) return
    if (sel.value === null) {
      fx.sfx('deny')
      message.value = '請先點一個字'
      return
    }
    const pos = sel.value
    const who = mode.value === 'duel' ? cur.value : 1
    const at = centerOf(`[data-cell="${pos}"]`)
    if (cells.value[pos]!.n !== n) {
      // 答錯：格子抖一下、骨架標紅，不換人
      mistakes.value[who] = (mistakes.value[who] ?? 0) + 1
      const seq = ++badSeq
      badCell.value = pos
      badBone.value = n
      later(() => {
        if (badSeq === seq) badCell.value = badBone.value = null
      }, 520)
      fx.miss(at, { key: `p${who}`, label: mode.value === 'solo' ? `+${BINGO.penaltySec} 秒` : 'MISS' })
      message.value = '不對喔，再試一次！'
      return
    }
    // 答對：佔領這格
    const o = [...owner.value]
    o[pos] = who
    owner.value = o
    used.value = new Set([...used.value, n])
    sel.value = null
    fx.hit(at, { key: `p${who}`, label: mode.value === 'duel' ? MARK[who] : 'OK!' })

    if (mode.value === 'solo') {
      if (o.every((x) => x)) finish()
      else message.value = `${doneCount.value} / 9`
      return
    }
    const line = BINGO_LINES.find((l) => l.every((i) => o[i] === who))
    if (line) {
      winLine.value = [...line]
      winner.value = who
      finish()
      return
    }
    if (o.every((x) => x)) {
      winner.value = 0
      finish()
      return
    }
    cur.value = who === 1 ? 2 : 1
    fx.sfx('turn', cur.value)
    turnMsg()
  }

  function finish() {
    phase.value = 'over'
    endedAt.value = Date.now()
    window.clearInterval(ticker)
    ticker = 0
    sel.value = null
    if (mode.value === 'solo') {
      message.value = 'CLEAR!'
      later(() => fx.celebrate('CLEAR!', { sub: `${totalSec.value.toFixed(1)} 秒` }), 300)
      return
    }
    if (winner.value === 0) {
      message.value = '九格佔滿，平手！'
      later(() => fx.celebrate('DRAW', { win: false }), 300)
    } else {
      message.value = `${winner.value}P 連成一線，獲勝！`
      later(() => fx.celebrate(`${winner.value}P WIN!`), 500)
    }
  }

  function stop() {
    clearAll()
    phase.value = 'idle'
  }

  onBeforeUnmount(stop)

  return {
    mode,
    phase,
    set,
    cells,
    tray,
    owner,
    used,
    sel,
    cur,
    winLine,
    winner,
    mistakes,
    message,
    badCell,
    badBone,
    elapsed,
    totalSec,
    doneCount,
    start,
    stop,
    pickCell,
    pickBone,
  }
}
