import type { Player } from '~/types'
import { BOARD_PAIRS, CHANCE_CARDS, loadPairs } from '~/utils/matchDeck'
import {
  CHANCE_EFFECTS,
  CHANCE_UNLOCK_RATIO,
  drawChance,
  MAX_COMBO,
  PEEK_MS,
  ROTATE_MS,
  type ChanceEffect,
  type ChanceId,
} from '~/utils/matchChance'
import { matchPoints, type DuelResult } from '~/utils/scoring'

/** 一局的總時限（秒） */
/** 2026-12-14：4×4 盤面（7 組）改成 3 分鐘 */
export const MATCH_LIMIT_SEC = 180
/**
 * 2026-12-14：翻開的牌一律放大顯示在盤面旁的「比對區」（stage），不用另外點。
 * 比對區會一直留著最後翻開的兩張，直到下一次翻牌，所以盤面上的牌可以照常快快翻回去。
 */
const MATCH_SHOW_MS = 450
const MISMATCH_SHOW_MS = 800/** 機會牌內容停留多久才發動（通用版 2026-12-14：以順暢優先，3.2 秒縮成 2 秒） */
const CHANCE_SHOW_MS = 2000

export interface MatchCard {
  /** 卡片身分（不隨翻轉改變）；畫面上的位置看它在 board 陣列中的順序 */
  idx: number
  kind: 'pair' | 'chance'
  pairId: string
  img: string
  /** 字型名稱（配對成功後才顯示） */
  font: string
  state: 'hidden' | 'up' | 'matched' | 'used'
  /** 這張牌曾經被翻開過（透視不算） */
  seen?: boolean
  /** 被誰拿到（0＝1P、1＝2P） */
  owner: 0 | 1 | null
  /** 機會牌翻開後顯示的效果 */
  effect?: ChanceEffect
}

export interface MatchSide {
  player: Player
  pairs: number
  attempts: number
  /** 拿到的牌組（依拿到的順序），畫面上「基地」顯示用 */
  owned: string[]
}

/** 拿到一副牌（畫面播飛牌動畫用）：從盤面飛來，或從對手基地搶來 */
export interface GainEvent {
  id: number
  to: 0 | 1
  pairId: string
  from: 'board' | 'side'
  /** from＝board：從哪幾張牌飛出 */
  cards: number[]
  /** from＝side：從誰的基地搶來 */
  fromSide?: 0 | 1
  steal?: boolean
}

export interface MatchOutcome {
  side: MatchSide
  result: DuelResult | null
  points: number
}

/** 由另一位玩家代為選牌（指定／強迫） */
export interface AssignState {
  chooser: 0 | 1
  target: 0 | 1
  reason: 'designate' | 'force-first' | 'force-second'
}

/** 比對區：最後翻開的牌（放大顯示） */
export interface MatchStage {
  imgs: string[]
  /** null＝只翻了一張；ok／miss＝兩張的結果；gift＝機會牌送的 */
  verdict: null | 'ok' | 'miss'
  font?: string
  /** 配對成功時拿到這組的人 */
  to?: 0 | 1
  note?: string
}

export type MatchPhase = 'intro' | 'play' | 'busy' | 'peek' | 'assign' | 'rotate' | 'over'

type Banner = {
  title: string
  desc?: string
  tone: 'good' | 'bad' | 'info' | 'chance' | 'p1' | 'p2'
  big?: boolean
  /** 有值就在字條下方顯示倒數條（毫秒） */
  ms?: number
}

function shuffle<T>(arr: T[]): T[] {
  const a = [...arr]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}

function buildBoard(): MatchCard[] {
  const pairs = shuffle(loadPairs()).slice(0, BOARD_PAIRS)
  const cards: Omit<MatchCard, 'idx'>[] = []
  for (const p of pairs) {
    cards.push({ kind: 'pair', pairId: p.pairId, img: p.a, font: p.font, state: 'hidden', owner: null })
    cards.push({ kind: 'pair', pairId: p.pairId, img: p.b, font: p.font, state: 'hidden', owner: null })
  }
  for (let i = 0; i < CHANCE_CARDS; i++) {
    cards.push({ kind: 'chance', pairId: `chance-${i}`, img: '', font: '', state: 'hidden', owner: null })
  }
  return shuffle(cards).map((c, idx) => ({ ...c, idx }))
}

const other = (p: 0 | 1): 0 | 1 => (p === 0 ? 1 : 0)

export function useMatchGame() {
  const fx = useGameFx()
  /** 這一回合翻開時「之前沒看過」的牌：兩張都沒看過還配中＝YBSG（盲翻命中） */
  const fresh = new Set<number>()
  let warnedSec = -1
  /** 兩張牌中間的位置（特效跳字用） */
  function midOf(...idx: number[]) {
    const pts = idx
      .map((i) => document.querySelector(`[data-card="${i}"]`)?.getBoundingClientRect())
      .filter((r): r is DOMRect => !!r)
    if (!pts.length) return null
    return {
      x: pts.reduce((s, r) => s + r.left + r.width / 2, 0) / pts.length,
      y: pts.reduce((s, r) => s + r.top + r.height / 2, 0) / pts.length,
    }
  }

  const mode = ref<'solo' | 'duel'>('solo')
  const sides = ref<MatchSide[]>([])
  const board = ref<MatchCard[]>([])
  const current = ref<0 | 1>(0)
  const selected = ref<number[]>([])
  const phase = ref<MatchPhase>('intro')
  /** big＝畫面中央大提示（開場、機會牌）；其餘為上方小提示，不擋盤面 */
  // shallowRef：flash() 要用 === 比對「還是不是同一張字條」，深層 ref 會包成 proxy 而永遠比不到（2026-12-08 修：字條原本不會自己消失）
  const banner = shallowRef<Banner | null>(null)
  const assign = ref<AssignState | null>(null)
  const combo = ref(0)
  /** 「指定」效果：對手下回合的第一張由 by 指定 */
  const pendingDesignate = ref<{ by: 0 | 1; target: 0 | 1 } | null>(null)
  const startedAt = ref(0)
  const endedAt = ref(0)
  const now = ref(Date.now())
  const timeUp = ref(false)
  const chances = ref<ChanceId[]>([])
  const outcomes = ref<MatchOutcome[]>([])
  /** 曾被翻開過的牌數（不含機會牌） */
  const seenCount = ref(0)
  /** 最近一次拿到牌（畫面播飛牌動畫） */
  const gain = shallowRef<GainEvent | null>(null)
  const stage = shallowRef<MatchStage | null>(null)
  let gainSeq = 0
  function emitGain(e: Omit<GainEvent, 'id'>) {
    gain.value = { ...e, id: ++gainSeq }
  }
  /** 開發測試用：強制下一張機會牌的效果 */
  const debugChance = ref<ChanceId | null>(null)
  let timers: number[] = []
  let ticker: number | undefined

  const totalPairs = computed(() => board.value.filter((c) => c.kind === 'pair').length / 2)
  /** 翻開過幾張牌後，機會牌才會抽到全部效果 */
  const unlockAt = computed(() =>
    Math.ceil(board.value.filter((c) => c.kind === 'pair').length * CHANCE_UNLOCK_RATIO),
  )
  /** 是否已解鎖全部機會效果 */
  const chanceUnlocked = computed(() => seenCount.value >= unlockAt.value)
  const remainingSec = computed(() => {
    if (!startedAt.value) return MATCH_LIMIT_SEC
    const end = endedAt.value || now.value
    return Math.max(0, MATCH_LIMIT_SEC - (end - startedAt.value) / 1000)
  })

  const nameOf = (i: 0 | 1) => {
    const p = sides.value[i]?.player
    return p ? p.name || p.code : ''
  }
  const cardAt = (idx: number) => board.value.find((c) => c.idx === idx)!

  function later(fn: () => void, ms: number) {
    timers.push(window.setTimeout(fn, ms))
  }
  function clearTimers() {
    timers.forEach((t) => window.clearTimeout(t))
    timers = []
  }
  function flash(b: Banner, ms: number) {
    banner.value = b
    later(() => {
      if (banner.value === b) banner.value = null
    }, ms)
  }

  /* ───────── 開局／結束 ───────── */

  function start(players: Player[], m: 'solo' | 'duel') {
    stop()
    mode.value = m
    sides.value = players.map((player) => ({ player, pairs: 0, attempts: 0, owned: [] }))
    board.value = buildBoard()
    selected.value = []
    chances.value = []
    outcomes.value = []
    assign.value = null
    pendingDesignate.value = null
    combo.value = 0
    seenCount.value = 0
    timeUp.value = false
    fresh.clear()
    warnedSec = -1
    fx.resetCombo()
    fx.sfx('start')
    endedAt.value = 0
    startedAt.value = 0
    current.value = m === 'duel' ? (Math.random() < 0.5 ? 0 : 1) : 0
    phase.value = 'intro'
    stage.value = null
    banner.value = {
      title: m === 'duel' ? `${nameOf(current.value)} 先攻！` : 'READY?',
      desc: m === 'duel'
        ? `配對成功可以繼續翻（最多連續 ${MAX_COMBO} 次）`
        : `${Math.round(MATCH_LIMIT_SEC / 60)} 分鐘內翻完所有牌`,
      tone: 'info',
      big: true,
    }
    later(() => {
      banner.value = null
      phase.value = 'play'
      fx.sfx('go')
      startedAt.value = Date.now()
      ticker = window.setInterval(() => {
        now.value = Date.now()
        // 最後 10 秒每秒嗶一聲
        const left = Math.ceil(remainingSec.value)
        if (phase.value !== 'over' && left <= 10 && left > 0 && left !== warnedSec) {
          warnedSec = left
          fx.sfx('warn')
        }
        if (phase.value !== 'over' && remainingSec.value <= 0) {
          timeUp.value = true
          finish()
        }
      }, 250)
    }, 1100)
  }

  function stop() {
    clearTimers()
    window.clearInterval(ticker)
  }

  function checkEnd(): boolean {
    const done = board.value.filter((c) => c.kind === 'pair').every((c) => c.state === 'matched')
    if (done) finish()
    return done
  }

  function finish() {
    if (phase.value === 'over') return
    clearTimers()
    window.clearInterval(ticker)
    phase.value = 'over'
    banner.value = null
    assign.value = null
    endedAt.value = Date.now()
    flipBackSelected()
    fresh.clear()

    const total = totalPairs.value
    const list = sides.value
    outcomes.value = list.map((side, i) => {
      let result: DuelResult | null = null
      if (mode.value === 'duel') {
        const opp = list[i === 0 ? 1 : 0]!
        result = side.pairs > opp.pairs ? 'win' : side.pairs < opp.pairs ? 'lose' : 'tie'
      }
      // 雙人只分勝負、不算分；單人換算 0–1000 分（存成這台裝置的最佳紀錄，見 match.vue）
      const points = mode.value === 'solo' ? matchPoints({ ownPairs: side.pairs, totalPairs: total, attempts: side.attempts }) : 0
      return { side, result, points }
    })

    // 結束特效
    if (timeUp.value) fx.timeUp(mode.value === 'duel' ? undefined : `配對 ${list[0]!.pairs} / ${total} 對`)
    window.setTimeout(() => {
      if (mode.value === 'solo') {
        const done = list[0]!.pairs >= total
        if (done) fx.celebrate('CLEAR!', { sub: `${outcomes.value[0]!.points} 分` })
        else if (!timeUp.value) fx.sfx('finish')
        return
      }
      const [x, y] = outcomes.value
      if (x?.result === 'tie') fx.celebrate('DRAW', { win: false })
      else {
        const w = x?.result === 'win' ? x : y
        fx.celebrate(`${w?.side.player.name || w?.side.player.code} WIN!`)
      }
    }, timeUp.value ? 1300 : 300)
  }

  /* ───────── 翻開進度 ───────── */

  // 任何牌翻開或配對時，記錄「曾被翻開過」；達到一半後機會牌才會抽到全部效果
  watch(
    () => board.value.map((c) => c.state).join(','),
    () => {
      let n = 0
      for (const c of board.value) {
        if (c.kind !== 'pair') continue
        if (c.state === 'up' || c.state === 'matched') c.seen = true
        if (c.seen) n++
      }
      seenCount.value = n
    },
  )

  /* ───────── 回合 ───────── */

  function flipBackSelected() {
    for (const i of selected.value) {
      const c = cardAt(i)
      if (c.state === 'up') c.state = 'hidden'
    }
    selected.value = []
  }

  /** 換人（單人模式只重設 combo）；會決定下一個 phase */
  function switchTurn(reason?: string) {
    combo.value = 0
    if (mode.value === 'solo') {
      phase.value = 'play'
      return
    }
    current.value = other(current.value)
    const pd = pendingDesignate.value
    if (pd && pd.target === current.value && hasHiddenPairCard()) {
      pendingDesignate.value = null
      beginAssign({ chooser: pd.by, target: pd.target, reason: 'designate' })
      return
    }
    phase.value = 'play'
    // 換人音效在頁面上依「誰的回合」播（match.vue），這裡不重複
    // 一般換人不跳字條（畫面上的玩家面板會自己蓋「換你」章）；只有特殊原因才說明
    if (reason) flash({ title: `換 ${nameOf(current.value)}`, desc: reason, tone: current.value === 0 ? 'p1' : 'p2' }, 1300)
  }

  function hasHiddenPairCard() {
    return board.value.some((c) => c.kind === 'pair' && c.state === 'hidden')
  }

  function canPick(card: MatchCard) {
    if (card.state !== 'hidden') return false
    if (phase.value === 'assign') return card.kind === 'pair'
    return phase.value === 'play' && !selected.value.includes(card.idx)
  }

  function pick(idx: number) {
    const card = cardAt(idx)
    if (!card || !canPick(card)) return

    if (phase.value === 'assign') {
      handleAssign(card)
      return
    }

    if (card.kind === 'pair' && !card.seen) fresh.add(idx)
    card.state = 'up'
    if (card.kind === 'chance') {
      resolveChance(card)
      return
    }
    fx.sfx('flip')
    selected.value = [...selected.value, idx]
    if (selected.value.length === 1) stage.value = { imgs: [card.img], verdict: null }
    if (selected.value.length === 2) evaluatePair({ countCombo: true })
  }

  /**
   * 判定 selected 的兩張。
   * awardTo：配對成功時給誰（強迫效果會送給對手）；預設目前玩家。
   */
  function evaluatePair(opts: { countCombo: boolean; awardTo?: 0 | 1 }) {
    const me = current.value
    sides.value[me]!.attempts += 1
    phase.value = 'busy'
    const [a, b] = selected.value.map(cardAt)
    const at = midOf(a!.idx, b!.idx)
    fresh.clear()
    if (a!.pairId === b!.pairId) {
      const to = opts.awardTo ?? me
      stage.value = { imgs: [a!.img, b!.img], verdict: 'ok', font: a!.font, to, note: to === me ? undefined : `這對送給 ${nameOf(to)}` }
      fx.hit(at, { key: `p${to}`, label: to === me ? 'PAIR!' : '送出一對' })
      // 通用版拿掉「盲翻命中 YBSG」大特效（2026-12-14 以順暢優先）
      later(() => {
        a!.state = 'matched'
        b!.state = 'matched'
        a!.owner = to
        b!.owner = to
        sides.value[to]!.pairs += 1
        sides.value[to]!.owned.push(a!.pairId)
        emitGain({ to, pairId: a!.pairId, from: 'board', cards: [a!.idx, b!.idx] })
        selected.value = []
        if (checkEnd()) return
        if (to !== me) {
          switchTurn(`這對送給了 ${nameOf(to)}`)
          return
        }
        if (mode.value === 'duel' && opts.countCombo) {
          combo.value += 1
          if (combo.value >= MAX_COMBO) {
            switchTurn(`連續 ${MAX_COMBO} 次，強制換人`)
            return
          }
        }
        phase.value = 'play'
        // 字型名稱顯示在比對區；對戰時提醒可以再翻
        if (mode.value === 'duel') flash({ title: '再翻一次', tone: 'good' }, 900)
      }, MATCH_SHOW_MS)
    } else {
      stage.value = { imgs: [a!.img, b!.img], verdict: 'miss' }
      fx.miss(at, { key: `p${me}`, label: 'MISS' })
      later(() => {
        flipBackSelected()
        switchTurn()
      }, MISMATCH_SHOW_MS)
    }
  }

  /* ───────── 由對手代選 ───────── */

  /** 提示文字在頁面上用大字條顯示（match.vue 的 assign-bar），這裡只負責開場音效／大字 */
  function beginAssign(a: AssignState) {
    assign.value = a
    phase.value = 'assign'
    banner.value = null
    fx.sfx('chance')
    if (a.reason === 'designate') fx.big('指定！', { sub: `${nameOf(a.chooser)} 幫 ${nameOf(a.target)} 選第一張牌`, tone: 'gold', ms: 1400 })
  }

  function handleAssign(card: MatchCard) {
    const a = assign.value!
    assign.value = null
    banner.value = null
    card.state = 'up'
    fx.sfx('flip')
    selected.value = [...selected.value, card.idx]
    if (selected.value.length === 1) stage.value = { imgs: [card.img], verdict: null }
    if (a.reason === 'force-second') {
      // 已有第一張 → 判定；成對的話送給代選的對手
      evaluatePair({ countCombo: false, awardTo: a.chooser })
      return
    }
    // designate／force-first：目前玩家接著自己翻下一張
    phase.value = 'play'
    flash({ title: `${nameOf(a.target)} 請翻下一張`, tone: 'info' }, 1600)
  }

  /* ───────── 機會牌 ───────── */

  function randomOpenPairId(): string | undefined {
    const ids = [...new Set(board.value.filter((c) => c.kind === 'pair' && c.state === 'hidden').map((c) => c.pairId))]
      .filter((id) => board.value.filter((c) => c.pairId === id).every((c) => c.state === 'hidden'))
    return ids[Math.floor(Math.random() * ids.length)]
  }

  function awardPair(pairId: string, to: 0 | 1) {
    const cards: number[] = []
    for (const c of board.value) {
      if (c.pairId === pairId) {
        c.state = 'matched'
        c.owner = to
        cards.push(c.idx)
      }
    }
    sides.value[to]!.pairs += 1
    sides.value[to]!.owned.push(pairId)
    emitGain({ to, pairId, from: 'board', cards })
    const pc = board.value.filter((c) => c.pairId === pairId)
    stage.value = { imgs: pc.map((c) => c.img), verdict: 'ok', font: pc[0]?.font, to, note: '幸運！' }
  }

  function resolveChance(card: MatchCard) {
    phase.value = 'busy'
    let effect = drawChance(mode.value, chances.value, chanceUnlocked.value)
    if (import.meta.dev && debugChance.value) {
      effect = CHANCE_EFFECTS.find((e) => e.id === debugChance.value) ?? effect
    }
    card.effect = effect
    chances.value = [...chances.value, effect.id]
    banner.value = { title: `機會！${effect.title}`, desc: effect.desc, tone: 'chance', big: true, ms: CHANCE_SHOW_MS }
    fx.sfx('chance')
    fx.burst(midOf(card.idx), { count: 24, colors: ['#c78bff', '#ffe81a', '#46f2ff'] })

    later(() => {
      card.state = 'used'
      banner.value = null
      const me = current.value
      const firstIdx = selected.value[0]
      const first = firstIdx !== undefined ? cardAt(firstIdx) : null

      switch (effect.id) {
        case 'peek': {
          // 已翻開的第一張保持翻開
          phase.value = 'peek'
          later(() => (phase.value = 'play'), PEEK_MS)
          return
        }

        case 'lucky': {
          if (first) {
            // 第二張抽到：直接給第一張的對應牌
            awardPair(first.pairId, me)
            selected.value = []
            if (checkEnd()) return
            phase.value = 'play'
            flash({ title: '幸運！', desc: '送你它的配對', tone: 'good' }, 1400)
            return
          }
          // 第一張抽到：直接送一組（優先送兩張都沒翻過的）
          const pairId =
            randomOpenPairId() ??
            board.value.filter((c) => c.kind === 'pair' && c.state === 'hidden')[0]?.pairId
          if (pairId) awardPair(pairId, me)
          selected.value = []
          if (checkEnd()) return
          phase.value = 'play'
          flash({ title: '送你一組！', desc: '繼續翻牌', tone: 'good' }, 1400)
          return
        }

        case 'steal': {
          const opp = other(me)
          const owned = [...new Set(board.value.filter((c) => c.owner === opp).map((c) => c.pairId))]
          if (!owned.length) {
            card.effect = { ...effect, title: '搶奪落空' }
            flash({ title: '對手還沒有牌可以搶', desc: '改送透視', tone: 'info' }, 2200)
            phase.value = 'peek'
            later(() => (phase.value = 'play'), PEEK_MS)
            return
          }
          const pairId = owned[Math.floor(Math.random() * owned.length)]!
          for (const c of board.value) if (c.pairId === pairId) c.owner = me
          sides.value[opp]!.pairs -= 1
          sides.value[opp]!.owned = sides.value[opp]!.owned.filter((id) => id !== pairId)
          sides.value[me]!.pairs += 1
          sides.value[me]!.owned.push(pairId)
          emitGain({ to: me, pairId, from: 'side', cards: [], fromSide: opp, steal: true })
          phase.value = 'play'
          return
        }

        case 'designate': {
          // 不送牌：這回合照常翻（已翻開的第一張保留），下回合由你指定對手的第一張
          if (mode.value === 'duel') pendingDesignate.value = { by: me, target: other(me) }
          phase.value = 'play'
          if (mode.value === 'duel') {
            flash({ title: `下回合由你指定 ${nameOf(other(me))} 的第一張牌`, desc: first ? '請翻下一張' : '這回合照常翻兩張', tone: 'good' }, 2800)
          }
          return
        }

        case 'force': {
          if (!hasHiddenPairCard()) {
            phase.value = 'play'
            return
          }
          beginAssign({ chooser: other(me), target: me, reason: first ? 'force-second' : 'force-first' })
          return
        }

        case 'rotate': {
          phase.value = 'rotate'
          later(() => {
            board.value = [...board.value].reverse()
            phase.value = 'play'
          }, ROTATE_MS)
          return
        }

        case 'bomb':
        default: {
          flipBackSelected()
          if (mode.value === 'solo') {
            sides.value[me]!.attempts += 2
            flash({ title: '翻牌次數 +2', tone: 'bad' }, 1800)
          }
          switchTurn('炸彈！回合結束')
        }
      }
    }, CHANCE_SHOW_MS)
  }

  onBeforeUnmount(stop)

  return {
    mode,
    sides,
    board,
    current,
    phase,
    banner,
    assign,
    combo,
    chanceUnlocked,
    seenCount,
    unlockAt,
    remainingSec,
    timeUp,
    outcomes,
    totalPairs,
    debugChance,
    gain,
    stage,
    pendingDesignate,
    start,
    stop,
    pick,
    canPick,
  }
}
