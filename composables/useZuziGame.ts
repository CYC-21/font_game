import type { Player } from '~/types'
import {
  BOX,
  PAD_BOT,
  PAD_TOP,
  PAD_X,
  ZUZI_FONT,
  ZUZI_WEBFONTS,
  buildChar,
  cloneChar,
  gradeInfo,
  loadZuziFont,
  popFor,
  renderOriginal,
  renderPlaced,
  scoreChar,
  type GlyphFont,
  type ZuziChar,
  type ZuziPiece,
} from '~/utils/zuziEngine'
import { loadJfText } from '~/composables/useJfFonts'
import { pickWord } from '~/utils/zuziBank'
import { zuziAccPoints, zuziPieceSpeed, zuziPoints, zuziQuality, zuziSpeedPoints, zuziWeight } from '~/utils/scoring'

/**
 * 工人智慧：一個字一關，每個字切成約 5 塊依序落下。
 * 落下時左右移動、按住加速，按停住鍵（或點盤面）停住；掉到底會自動停。
 * 每過一關（一個字）落下速度加快，同一關內速度固定；越後面的字分數佔比越重。
 * （2026-12-08 曾改成全程固定速度、各字等重；2026-12-09 使用者確認要的是「逐關加快」，改回來，
 *  並在進下一關前預告「下一字加速」。）
 *
 * 通用版只有單人（活動版的分割畫面對戰已拿掉；lanes 仍保留陣列形式，只會有一條）。
 * 操作：鍵盤（A D／← → 對準、S／↓ 加速、空白／Enter 停住）或手機按鈕（press）、點盤面停住。
 */

/** 每個字從畫面頂端落到正確高度要幾秒：第一個字 → 最後一個字（中間依進度平均），同一個字內不變 */
export const ZUZI_TRAVEL_FIRST = 3.2
export const ZUZI_TRAVEL_LAST = 1.7
/**
 * 左右移動一律一格一格走（字框 560px）。方塊出現的位置也對齊這個格子，
 * 所以只要按對次數，一定能剛好移到正確位置。
 */
const STEP = 8
/** 按住後多久開始連發；連發間隔（按久了會變快） */
const REPEAT_DELAY = 0.16
const REPEAT_SLOW = 0.055
const REPEAT_FAST = 0.03
const REPEAT_FAST_AFTER = 0.45
/** 方塊出現時離正確位置幾格（隨機左右） */
const SPAWN_STEPS: [number, number] = [9, 20]
/** 按住加速鍵時落下速度的倍數 */
const SOFT_DROP = 4

export const BOARD_W = BOX + PAD_X * 2
export const BOARD_H = PAD_TOP + BOX + PAD_BOT

/** 按鍵配置：兩組都能用 */
interface KeySet {
  left: string[]
  right: string[]
  drop: string[]
  lock: string[]
}
export const KEYS_1P: KeySet = { left: ['KeyA'], right: ['KeyD'], drop: ['KeyS'], lock: ['Space'] }
export const KEYS_2P: KeySet = {
  left: ['ArrowLeft'],
  right: ['ArrowRight'],
  drop: ['ArrowDown'],
  lock: ['Enter', 'NumpadEnter'],
}

export type ZuziPhase = 'idle' | 'loading' | 'ready' | 'play' | 'over'

export interface ZuziSlot {
  ch: string
  thumb: string | null
  pct: number | null
  weight: number
  travel: number
}

export interface ZuziCharResult {
  ch: string
  pct: number
  /** 這個字平均省下的時間比例（0～1，還沒乘吻合程度） */
  speed: number
  weight: number
  placed: string
  original: string
}

/** 畫面用的玩家狀態（reactive） */
export interface ZuziLane {
  player: Player
  slots: ZuziSlot[]
  charIndex: number
  finished: boolean
  results: ZuziCharResult[]
  accuracy: number
  /** 時間加分的比例（0～1，已乘吻合程度、加權平均） */
  speed: number
  accPoints: number
  speedPoints: number
  points: number
  grade: { mark: string; line: string } | null
}

interface Pop {
  text: string
  x: number
  y: number
  color: string
  life: number
  max: number
}

interface Particle {
  x: number
  y: number
  vx: number
  vy: number
  life: number
  s: number
  color: string
}

/** 每位玩家的即時狀態（大量像素資料，不放進 reactive） */
interface LaneRt {
  chars: ZuziChar[]
  pops: Pop[]
  particles: Particle[]
  hold: number
  holding: boolean
  moveDir: -1 | 0 | 1
  moveHeld: number
  nextRepeat: number
  dropHeld: boolean
  /** 連續停得好（YBSG／完美）的次數 */
  combo: number
  /** 目前這塊實際落了幾秒（時間加分用；加速時照真實時間算） */
  fallReal: number
  /** 每個字、每一塊省下的時間比例（0～1） */
  speeds: number[][]
  canvas: HTMLCanvasElement | null
  ctx: CanvasRenderingContext2D | null
}

const YBSG_COLORS = ['#ffe81a', '#46f2ff', '#ffb000', '#2fd3a6']

export function useZuziGame() {
  const phase = ref<ZuziPhase>('idle')
  const word = ref('')
  /** 這局出題用的字型（每局隨機一套 justfont；連不上時是備用的粉圓） */
  const glyph = shallowRef<GlyphFont>(ZUZI_FONT)
  const lanes = ref<ZuziLane[]>([])
  const loadError = ref('')
  const banner = ref<{ title: string; desc?: string } | null>(null)
  const startedAt = ref(0)
  const endedAt = ref(0)

  let rts: LaneRt[] = []
  /** 每塊方塊出現時離正確位置幾格（正負＝左右），兩位玩家共用，確保公平 */
  let spawnPlan: number[][] = []
  let raf = 0
  let last = 0
  let dpr = 1
  let timers: number[] = []
  let displayFont = 'sans-serif'

  const weightOf = (i: number, n: number) => zuziWeight(n > 1 ? i / (n - 1) : 0)
  const travelOf = (i: number, n: number) => {
    const t = n > 1 ? i / (n - 1) : 0
    return ZUZI_TRAVEL_FIRST + (ZUZI_TRAVEL_LAST - ZUZI_TRAVEL_FIRST) * t
  }
  /** 第 i 個字的速度倍數（相對第一個字） */
  const speedOf = (lane: ZuziLane, i: number) => ZUZI_TRAVEL_FIRST / (lane.slots[i]?.travel ?? ZUZI_TRAVEL_FIRST)

  function later(fn: () => void, ms: number) {
    timers.push(window.setTimeout(fn, ms))
  }

  /* ───────── 音效 ───────── */
  // 音效走共用特效（可按 M 靜音）
  const fx = useGameFx()
  function tone(freq: number, dur: number, type: OscillatorType = 'square', vol = 0.045) {
    fx.tone(freq, dur, type, vol)
  }

  /* ───────── 開局 ───────── */

  function newRt(): LaneRt {
    return {
      chars: [],
      pops: [],
      particles: [],
      hold: 0,
      holding: false,
      moveDir: 0,
      moveHeld: 0,
      nextRepeat: 0,
      dropHeld: false,
      combo: 0,
      fallReal: 0,
      speeds: [],
      canvas: null,
      ctx: null,
    }
  }

  function attach(i: number, el: HTMLCanvasElement | null) {
    const rt = rts[i]
    if (!rt || rt.canvas === el) return
    rt.canvas = el
    if (!el) {
      rt.ctx = null
      return
    }
    dpr = Math.min(window.devicePixelRatio || 1, 2)
    el.width = Math.round(BOARD_W * dpr)
    el.height = Math.round(BOARD_H * dpr)
    rt.ctx = el.getContext('2d')
    displayFont = getComputedStyle(document.documentElement).getPropertyValue('--font-display').trim() || 'sans-serif'
  }

  async function start(players: Player[]) {
    stop()
    rts = players.map(() => newRt())
    lanes.value = players.map((p) => ({
      player: p,
      slots: [],
      charIndex: 0,
      finished: false,
      results: [],
      accuracy: 0,
      speed: 0,
      accPoints: 0,
      speedPoints: 0,
      points: 0,
      grade: null,
    }))
    phase.value = 'loading'
    loadError.value = ''
    // 這局隨機一套 justfont 字型；連不上就改用專案內的粉圓
    const pick = ZUZI_WEBFONTS[Math.floor(Math.random() * ZUZI_WEBFONTS.length)]!
    // 抽題；題目裡有字型缺字就換一題
    const tried: string[] = []
    let built: ZuziChar[] | null = null
    for (let k = 0; k < 6 && !built; k++) {
      const w = pickWord(tried)
      tried.push(w)
      let font: GlyphFont = pick
      // 題目的字＋開場字條的「」
      const jfOk = await loadJfText({ name: pick.id, family: pick.family, weight: pick.weight, text: `${w}「」` })
      if (phase.value !== 'loading') return
      if (!jfOk) {
        try {
          await loadZuziFont()
          font = ZUZI_FONT
        } catch {
          loadError.value = '字型載入失敗，請檢查網路'
          return
        }
      }
      await document.fonts.load(`${font.weight} 820px "${font.family}"`, w).catch(() => undefined)
      await nextFrame()
      const list: ZuziChar[] = []
      for (const ch of w) {
        const c = buildChar(ch, font)
        if (!c) break
        list.push(c)
      }
      if (list.length === [...w].length) {
        built = list
        word.value = w
        glyph.value = font
      }
    }
    if (!built) {
      loadError.value = '題庫的字在這套字型裡找不到'
      return
    }
    const n = built.length
    spawnPlan = built.map((c) =>
      c.pieces.map(() => {
        const steps = SPAWN_STEPS[0] + Math.floor(Math.random() * (SPAWN_STEPS[1] - SPAWN_STEPS[0] + 1))
        return Math.random() < 0.5 ? -steps : steps
      }),
    )
    rts.forEach((rt, i) => {
      rt.chars = i === 0 ? built! : built!.map(cloneChar)
    })
    for (const lane of lanes.value) {
      lane.slots = built.map((c, i) => ({ ch: c.ch, thumb: null, pct: null, weight: weightOf(i, n), travel: travelOf(i, n) }))
    }
    phase.value = 'ready'
    banner.value = {
      title: `「${word.value}」`,
      desc: `${n} 個字・每過一個字加快，越後面分數越重`,
    }
    startLoop()
    later(() => {
      banner.value = null
      startedAt.value = Date.now()
      phase.value = 'play'
      rts.forEach((_, i) => arm(i, 0))
      tone(440, 0.06)
    }, 2400)
  }

  function nextFrame() {
    return new Promise((r) => requestAnimationFrame(() => r(null)))
  }

  function arm(li: number, index: number) {
    const rt = rts[li]!
    const lane = lanes.value[li]!
    lane.charIndex = index
    rt.holding = false
    const char = rt.chars[index]!
    char.pi = 0
    char.done = false
    for (const p of char.pieces) p.phase = 'idle'
    const first = char.pieces[0]!
    first.phase = 'wait'
    first.wait = index === 0 ? 0.4 : 0.9
    if (index > 0) {
      pushPop(rt, `LV ${index + 1}`, BOX / 2, BOX / 2 - 24, '#ff6a13', 1.1)
      pushPop(rt, `速度 ×${speedOf(lane, index).toFixed(1)}`, BOX / 2, BOX / 2 + 24, '#46f2ff', 1.1)
      tone(660, 0.08)
      later(() => tone(880, 0.1), 90)
    }
  }

  function spawn(li: number, piece: ZuziPiece) {
    const lane = lanes.value[li]!
    const char = rts[li]!.chars[lane.charIndex]!
    const travel = lane.slots[lane.charIndex]!.travel
    const startY = -piece.h - 18
    piece.phase = 'fall'
    piece.spawnY = startY
    piece.vy = (piece.targetY - startY) / travel
    piece.age = 0
    rts[li]!.fallReal = 0
    const steps = spawnPlan[lane.charIndex]?.[char.pi] ?? SPAWN_STEPS[0]
    piece.x = clampX(piece, piece.targetX + steps * STEP)
    piece.y = startY
  }

  /** 限制在盤面內，而且停在跟正確位置對齊的格子上 */
  function clampX(p: ZuziPiece, x: number) {
    const lo = p.targetX - Math.floor((p.targetX + PAD_X - 4) / STEP) * STEP
    const hi = p.targetX + Math.floor((BOX + PAD_X - p.w - 4 - p.targetX) / STEP) * STEP
    return Math.min(hi, Math.max(lo, x))
  }

  function activePiece(li: number) {
    const rt = rts[li]
    const lane = lanes.value[li]
    if (!rt || !lane || lane.finished) return null
    const char = rt.chars[lane.charIndex]
    const p = char?.pieces[char.pi]
    return p && p.phase === 'fall' ? p : null
  }

  function step(li: number, dir: number) {
    const p = activePiece(li)
    if (p) p.x = clampX(p, p.x + dir * STEP)
  }

  /* ───────── 操作 ───────── */

  /** 這個按鍵屬於哪位玩家、做什麼 */
  function keyAction(code: string): { li: number; act: keyof KeySet } | null {
    const sets: [number, KeySet][] = [[0, KEYS_1P], [0, KEYS_2P]]
    for (const [li, set] of sets) {
      for (const act of ['left', 'right', 'drop', 'lock'] as const) if (set[act].includes(code)) return { li, act }
    }
    return null
  }

  function onKeyDown(e: KeyboardEvent) {
    // 已被選單（例如離開確認）吃掉的按鍵不算
    if (phase.value !== 'play' || paused || e.defaultPrevented) return
    const k = keyAction(e.code)
    if (!k) return
    e.preventDefault()
    const rt = rts[k.li]
    if (!rt) return
    if (k.act === 'lock') {
      if (!e.repeat) lockPiece(k.li, false)
      rt.moveDir = 0
      return
    }
    if (k.act === 'drop') {
      rt.dropHeld = true
      return
    }
    const dir = k.act === 'left' ? -1 : 1
    // 連發由遊戲自己控制（不用系統的按鍵重複），各台電腦手感一致
    if (e.repeat && rt.moveDir === dir) return
    startMove(k.li, dir)
  }

  function startMove(li: number, dir: -1 | 1) {
    const rt = rts[li]!
    rt.moveDir = dir
    rt.moveHeld = 0
    rt.nextRepeat = REPEAT_DELAY
    step(li, dir)
  }

  /* ───────── 暫停（離開確認視窗開著時） ───────── */

  let paused = false
  function setPaused(v: boolean) {
    paused = v
    for (const rt of rts) {
      rt.moveDir = 0
      rt.dropHeld = false
    }
  }

  /* ───────── 手機按鈕 ───────── */

  /** 手機畫面上的按鈕：按下／放開（左右可按住連續移動、加速要按住） */
  function press(act: 'left' | 'right' | 'drop', down: boolean) {
    const rt = rts[0]
    if (!rt) return
    if (!down) {
      if (act === 'drop') rt.dropHeld = false
      else if ((act === 'left' && rt.moveDir === -1) || (act === 'right' && rt.moveDir === 1)) rt.moveDir = 0
      return
    }
    if (phase.value !== 'play' || paused) return
    if (act === 'drop') rt.dropHeld = true
    else startMove(0, act === 'left' ? -1 : 1)
  }

  function onKeyUp(e: KeyboardEvent) {
    const k = keyAction(e.code)
    const rt = k && rts[k.li]
    if (!k || !rt) return
    if (k.act === 'drop') rt.dropHeld = false
    if ((k.act === 'left' && rt.moveDir === -1) || (k.act === 'right' && rt.moveDir === 1)) rt.moveDir = 0
  }

  function lockPiece(li: number, auto: boolean) {
    const rt = rts[li]!
    const lane = lanes.value[li]!
    if (phase.value !== 'play' || rt.holding || lane.finished) return
    const char = rt.chars[lane.charIndex]
    if (!char) return
    const piece = char.pieces[char.pi]
    if (!piece || piece.phase !== 'fall') return
    piece.phase = 'locked'
    // 時間加分：跟不加速相比省了多少（掉到底自動停的不算）
    const travel = lane.slots[lane.charIndex]!.travel
    const quick = auto ? 0 : zuziPieceSpeed(rt.fallReal, travel, SOFT_DROP)
    ;(rt.speeds[lane.charIndex] ??= []).push(quick)
    const label = popFor(piece.x - piece.targetX, piece.y - piece.targetY, auto)
    piece.label = label
    const color = label === '完美' ? '#46f2ff' : label === '歪了' || label === '太慢了' ? '#ff6a13' : '#ffe81a'
    pushPop(rt, label, piece.x + piece.w / 2, piece.y + piece.h / 2, color)
    const cx = piece.x + piece.w / 2
    const cy = piece.y + piece.h / 2
    // 又快又準：小小提示有時間加分
    if (quick >= 0.6 && label !== '歪了' && label !== '太慢了') pushPop(rt, '快！', cx, cy - 40, '#2fd3a6', 0.7)
    if (label === 'YBSG' || label === '完美') {
      burst(rt, cx, cy)
      rt.combo += 1
      if (label === 'YBSG') fx.sfx('perfect')
      else if (rt.combo >= 2) fx.sfx('combo', rt.combo)
      else fx.sfx('great')
      if (rt.combo >= 2) pushPop(rt, `COMBO ×${rt.combo}`, cx, cy + 42, rt.combo >= 4 ? '#46f2ff' : '#ffb000', 0.95)
      if (rt.combo >= 2) burst(rt, cx, cy)
    } else {
      if (label !== '很好') {
        if (rt.combo >= 3) pushPop(rt, 'COMBO BREAK', cx, cy + 42, '#ff6a13', 0.8)
        rt.combo = 0
      }
      if (label === '很好') tone(520, 0.07)
      else if (auto) tone(110, 0.14)
      else tone(196, 0.09, 'triangle', 0.05)
    }

    char.pi++
    if (char.pi < char.pieces.length) {
      const next = char.pieces[char.pi]!
      next.phase = 'wait'
      next.wait = 0.34
      return
    }
    // 這個字完成
    char.done = true
    char.result = scoreChar(char)
    const pct = Math.round(char.result.iou * 100)
    const slot = lane.slots[lane.charIndex]!
    slot.pct = pct
    slot.thumb = renderPlaced(char, 96)
    pushPop(rt, `${pct}%`, BOX / 2, 28, '#ffe81a', 1)
    rt.holding = true
    rt.hold = 0.8
    if (lane.charIndex + 1 < rt.chars.length) {
      // 預告：下一個字會變快（停留久一點讓玩家看到）
      rt.hold = 1.4
      later(() => {
        pushPop(rt, '下一字加速 ▲', BOX / 2, BOX / 2, '#ff6a13', 1.0)
        if (li === 0) fx.sfx('warn')
      }, 250)
    }
    tone(pct >= 90 ? 880 : 330, 0.12)
  }

  function pushPop(rt: LaneRt, text: string, x: number, y: number, color: string, life = 0.85) {
    rt.pops.push({ text, x, y, color, life, max: life })
  }

  function burst(rt: LaneRt, x: number, y: number) {
    for (let i = 0; i < 12; i++) {
      rt.particles.push({
        x,
        y,
        vx: (Math.random() - 0.5) * 160,
        vy: -40 - Math.random() * 90,
        life: 0.45 + Math.random() * 0.2,
        s: 3 + Math.random() * 4,
        color: Math.random() < 0.5 ? '#ffe81a' : '#46f2ff',
      })
    }
  }

  /* ───────── 結算 ───────── */

  function laneDone(li: number) {
    const lane = lanes.value[li]!
    lane.finished = true
    const rt = rts[li]!
    rt.moveDir = 0
    rt.dropHeld = false
    let wsum = 0
    let acc = 0
    let spd = 0
    lane.results = rt.chars.map((c, i) => {
      c.result ??= scoreChar(c)
      const pct = c.result.iou * 100
      const w = lane.slots[i]!.weight
      const list = rt.speeds[i] ?? []
      // 沒放完的塊（理論上不會）當作沒加速
      const speed = list.length ? list.reduce((a, b) => a + b, 0) / Math.max(list.length, c.pieces.length) : 0
      wsum += w
      acc += w * pct
      spd += w * speed * zuziQuality(pct)
      return { ch: c.ch, pct: Math.round(pct), speed, weight: w, placed: renderPlaced(c, 220), original: renderOriginal(c, 220) }
    })
    lane.accuracy = wsum ? acc / wsum : 0
    lane.speed = wsum ? spd / wsum : 0
    lane.grade = gradeInfo(lane.accuracy)
    if (lanes.value.every((l) => l.finished)) finish()
  }

  function finish() {
    phase.value = 'over'
    endedAt.value = Date.now()
    const list = lanes.value
    for (const lane of list) {
      lane.accPoints = zuziAccPoints(lane.accuracy)
      lane.speedPoints = zuziSpeedPoints(lane.speed)
      lane.points = zuziPoints(lane.accuracy, lane.speed)
    }
    // 結束特效（共用）
    const l = list[0]!
    if (l.grade?.mark === 'YBSG') fx.ybsg(null, '神乎其技')
    later(() => fx.celebrate(l.grade?.mark === 'YBSG' ? 'PERFECT!' : 'FINISH!', { sub: `吻合度 ${l.accuracy.toFixed(1)}%・${l.points} 分`, win: l.accuracy >= 78 }), l.grade?.mark === 'YBSG' ? 900 : 0)
  }

  /* ───────── 迴圈 ───────── */

  function startLoop() {
    cancelAnimationFrame(raf)
    last = performance.now()
    const frame = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000)
      last = now
      if (!paused) rts.forEach((_, i) => update(i, dt))
      rts.forEach((_, i) => draw(i))
      raf = requestAnimationFrame(frame)
    }
    raf = requestAnimationFrame(frame)
  }

  function update(li: number, dt: number) {
    const rt = rts[li]!
    const lane = lanes.value[li]!
    for (const p of rt.particles) {
      p.life -= dt
      p.x += p.vx * dt
      p.y += p.vy * dt
      p.vy += 90 * dt
    }
    rt.particles = rt.particles.filter((p) => p.life > 0)
    for (const pop of rt.pops) pop.life -= dt
    rt.pops = rt.pops.filter((p) => p.life > 0)
    if (phase.value !== 'play' || lane.finished) return

    if (rt.holding) {
      rt.hold -= dt
      if (rt.hold <= 0) {
        rt.holding = false
        if (lane.charIndex + 1 >= rt.chars.length) laneDone(li)
        else arm(li, lane.charIndex + 1)
      }
      return
    }
    const char = rt.chars[lane.charIndex]
    const piece = char?.pieces[char.pi]
    if (!piece) return
    if (piece.phase === 'wait') {
      piece.wait -= dt
      if (piece.wait <= 0) {
        spawn(li, piece)
        tone(880, 0.03, 'square', 0.02)
      }
      return
    }
    if (piece.phase === 'fall') {
      piece.age += rt.dropHeld ? dt * SOFT_DROP : dt
      rt.fallReal += dt
      piece.y = piece.spawnY + piece.vy * piece.age
      if (rt.moveDir) {
        rt.moveHeld += dt
        while (rt.moveHeld >= rt.nextRepeat) {
          step(li, rt.moveDir)
          rt.nextRepeat += rt.moveHeld > REPEAT_FAST_AFTER ? REPEAT_FAST : REPEAT_SLOW
        }
      }
      if (piece.y + piece.h / 2 >= BOX - 2) lockPiece(li, true)
    }
  }

  function draw(li: number) {
    const rt = rts[li]!
    const lane = lanes.value[li]!
    const c = rt.ctx
    if (!c) return
    c.setTransform(dpr, 0, 0, dpr, 0, 0)
    c.clearRect(0, 0, BOARD_W, BOARD_H)
    const ox = PAD_X
    const oy = PAD_TOP

    // 字框格線
    c.strokeStyle = 'rgba(70, 242, 255, 0.07)'
    c.lineWidth = 1
    for (let g = 0; g <= BOX; g += 56) {
      c.beginPath()
      c.moveTo(ox + g + 0.5, oy)
      c.lineTo(ox + g + 0.5, oy + BOX)
      c.moveTo(ox, oy + g + 0.5)
      c.lineTo(ox + BOX, oy + g + 0.5)
      c.stroke()
    }

    const char = rt.chars[lane.charIndex]
    if (char && phase.value !== 'ready') {
      c.globalAlpha = 0.22
      c.drawImage(char.ghost, ox, oy)
      c.globalAlpha = 1
      const ink = char.ink
      bracket(c, ox + ink.minX - 12, oy + ink.minY - 12, ink.maxX - ink.minX + 24, ink.maxY - ink.minY + 24)
      for (const p of char.pieces) if (p.phase === 'locked') c.drawImage(p.sprite, ox + p.x, oy + p.y)
      const active = char.pieces[char.pi]
      if (active && active.phase === 'fall') {
        // 對齊輔助：方塊左右邊界往下的虛線（2026-12-08 加粗換亮黃，比較看得到）
        c.save()
        c.strokeStyle = '#ffe81a'
        c.lineWidth = 3
        c.setLineDash([12, 8])
        c.beginPath()
        c.moveTo(ox + active.x, oy + active.y + active.h)
        c.lineTo(ox + active.x, oy + BOX)
        c.moveTo(ox + active.x + active.w, oy + active.y + active.h)
        c.lineTo(ox + active.x + active.w, oy + BOX)
        c.stroke()
        c.restore()
        c.save()
        c.shadowColor = 'rgba(255, 106, 19, 0.95)'
        c.shadowBlur = 22
        c.drawImage(active.sprite, ox + active.x, oy + active.y)
        c.restore()
      }
    }

    for (const p of rt.particles) {
      c.globalAlpha = Math.max(0, p.life * 2)
      c.fillStyle = p.color
      c.fillRect(ox + p.x, oy + p.y, p.s, p.s)
    }
    c.globalAlpha = 1
    c.textAlign = 'center'
    c.textBaseline = 'middle'
    for (const pop of rt.pops) {
      const k = pop.life / pop.max
      c.globalAlpha = Math.max(0, Math.min(1, k * 1.4))
      const y = oy + pop.y - (pop.max > 5 ? 0 : (1 - k) * 28)
      c.font = `900 ${pop.text.length > 6 ? 30 : 36}px ${displayFont}`
      c.lineWidth = 6
      c.strokeStyle = '#05041a'
      if (pop.text === 'YBSG') {
        const letters = [...pop.text]
        const gap = 30
        letters.forEach((ch, i) => {
          const x = ox + pop.x + (i - (letters.length - 1) / 2) * gap
          const wob = Math.sin(performance.now() / 110 + i) * 6
          c.strokeText(ch, x, y + wob)
          c.fillStyle = YBSG_COLORS[i % YBSG_COLORS.length]!
          c.fillText(ch, x, y + wob)
        })
      } else {
        c.strokeText(pop.text, ox + pop.x, y)
        c.fillStyle = pop.color
        c.fillText(pop.text, ox + pop.x, y)
      }
    }
    c.globalAlpha = 1
  }

  function bracket(c: CanvasRenderingContext2D, x: number, y: number, w: number, h: number) {
    const L = 16
    c.strokeStyle = '#46f2ff'
    c.lineWidth = 3
    c.beginPath()
    c.moveTo(x, y + L)
    c.lineTo(x, y)
    c.lineTo(x + L, y)
    c.moveTo(x + w - L, y)
    c.lineTo(x + w, y)
    c.lineTo(x + w, y + L)
    c.moveTo(x, y + h - L)
    c.lineTo(x, y + h)
    c.lineTo(x + L, y + h)
    c.moveTo(x + w - L, y + h)
    c.lineTo(x + w, y + h)
    c.lineTo(x + w, y + h - L)
    c.stroke()
  }

  function stop() {
    paused = false
    cancelAnimationFrame(raf)
    for (const t of timers) window.clearTimeout(t)
    timers = []
    for (const rt of rts) {
      rt.moveDir = 0
      rt.dropHeld = false
      rt.holding = false
    }
    banner.value = null
    phase.value = 'idle'
  }

  /** 點盤面＝停住 */
  function tap(li: number) {
    if (phase.value === 'play' && !paused) lockPiece(li, false)
  }

  onMounted(() => {
    window.addEventListener('keydown', onKeyDown)
    window.addEventListener('keyup', onKeyUp)
  })
  onBeforeUnmount(() => {
    stop()
    window.removeEventListener('keydown', onKeyDown)
    window.removeEventListener('keyup', onKeyUp)
  })

  return {
    phase,
    word,
    glyph,
    lanes,
    loadError,
    banner,
    attach,
    start,
    stop,
    tap,
    press,
    setPaused,
  }
}
