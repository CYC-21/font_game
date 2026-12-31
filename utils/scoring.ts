/**
 * 成績規則（全部集中在這裡）
 *
 * 通用版：每個遊戲各自記「這台裝置的最佳紀錄」，只記單人；雙人只分勝負、不記紀錄。
 * - 字力測驗、工人智慧、分合活字：0–1000 分，越高越好。
 * - 通靈之王：分數越高越好；各模式、難度共用一筆，滿分依難度是 900～1200。
 * - 文字風景：分數越高越好；三個難度各記一筆，滿分依難度是 1000／1500／2000。
 * - 字體 X 光：完成秒數（答錯加秒），越少越好。
 */

export const GAME_MAX = 1000

const clamp = (n: number, min: number, max: number) => Math.min(max, Math.max(min, n))
const clamp01 = (n: number) => clamp(n, 0, 1)
const finalize = (n: number) => Math.round(clamp(n, 0, GAME_MAX))

export type DuelResult = 'win' | 'lose' | 'tie'

/* ───────── 字力測驗（對對碰）單人 ───────── */
/**
 * 看效率：最理想 attempts＝totalPairs；多翻 2×totalPairs 次以上只剩 20%。
 * 沒翻完（時間到）再乘上完成比例。
 */
export function matchPoints(o: { ownPairs: number; totalPairs: number; attempts: number }): number {
  if (o.totalPairs <= 0) return 0
  const attempts = Math.max(o.attempts, o.totalPairs)
  const efficiency = clamp(1 - (attempts - o.totalPairs) / (o.totalPairs * 2), 0.2, 1)
  const progress = clamp01(o.ownPairs / o.totalPairs)
  return finalize(GAME_MAX * efficiency * progress)
}

/* ───────── 工人智慧（單人） ───────── */
/**
 * 每個字一關、每過一關落下加快（同一關內不變）。
 * accuracy＝各字吻合度（0–100）依 weight 加權平均：越後面（越快）的字佔比越重。
 * 換算：floor 以下 0 分、ceil 以上滿分，中間依比例。
 * 吻合度另有判定容許值 MATCH_TOL（utils/zuziEngine.ts）。
 *
 * 時間加分（2026-12-15 使用者要求加入）：總分＝吻合分（最多 accMax）＋時間加分（最多 speedMax），滿分仍是 1000。
 * - 每塊方塊：跟「不加速、等它自己落到正確高度」相比省了多少時間。
 *   全程按住加速（×4）＝1，完全沒加速或掉到底自動停＝0。
 * - 每個字的速度 × 這個字的吻合程度（floor～ceil 換成 0～1）：亂丟得快拿不到加分。
 * - 各字依 weight 加權平均（跟吻合度一樣，越後面越重）。
 */
export const ZUZI = {
  floor: 45,
  ceil: 97,
  /** 吻合度最多拿幾分 */
  accMax: 800,
  /** 時間加分最多幾分 */
  speedMax: 200,
  /** 第一個字、最後一個字的加權（中間依進度平均分配） */
  weightFirst: 1,
  weightLast: 1.6,
}

/** t：這個字在整題中的進度（第一個字 0、最後一個字 1） */
export function zuziWeight(t: number): number {
  return ZUZI.weightFirst + (ZUZI.weightLast - ZUZI.weightFirst) * clamp01(t)
}

/** 吻合度（0–100）→ 0～1：floor 以下 0、ceil 以上 1 */
export function zuziQuality(pct: number): number {
  return clamp01((pct - ZUZI.floor) / (ZUZI.ceil - ZUZI.floor))
}

/**
 * 一塊方塊省了多少時間（0～1）。
 * travelSec：不加速落到正確高度要幾秒；realSec：實際落了幾秒；softDrop：加速倍數。
 */
export function zuziPieceSpeed(realSec: number, travelSec: number, softDrop: number): number {
  const fastest = travelSec / softDrop
  return clamp01((travelSec - realSec) / (travelSec - fastest))
}

export function zuziAccPoints(accuracy: number): number {
  return Math.round(ZUZI.accMax * zuziQuality(accuracy))
}

/** speed：各字（速度 × 吻合程度）的加權平均，0～1 */
export function zuziSpeedPoints(speed: number): number {
  return Math.round(ZUZI.speedMax * clamp01(speed))
}

export function zuziPoints(accuracy: number, speed = 0): number {
  return finalize(zuziAccPoints(accuracy) + zuziSpeedPoints(speed))
}

/* ───────── 字體 X 光（單人計時） ───────── */
export const BINGO = {
  /** 每答錯一次加幾秒 */
  penaltySec: 5,
}

/* ───────── 通靈之王（單人） ───────── */
/**
 * 每題答對＝基本分＋速度加分（看剩餘時間）＋連擊加分，再乘上模式×難度的加權。
 * - 連擊加分（2026-12-23 使用者要求連擊也要算分）：連續答對的第 2 題起每題多 comboStep，最多 comboMax；答錯或超時歸零。
 * - 以「字型辨識・標準＝1」為基準（2026-12-08 使用者定），難度與字重模式往上加權，所以各模式、難度共用一筆最佳紀錄。
 * - 10 題全對、每題都是瞬間答對：550＋300＋150＝1000，再乘加權（900～1200）。
 *   活動版為了算總分封頂 1000；通用版沒有總分，不封頂，不然高難度最後幾題的速度、連擊會加不到分。
 */
export const FONTKING = {
  perCorrect: 55,
  /** 依剩餘時間比例，最多加這麼多 */
  speedBonus: 30,
  comboStep: 5,
  comboMax: 20,
  weight: {
    mix: { easy: 0.9, normal: 1, master: 1.1 },
    weight: { easy: 1, normal: 1.1, master: 1.2 },
  } as Record<'mix' | 'weight', Record<'easy' | 'normal' | 'master', number>>,
}

export interface FontkingScore {
  total: number
  /** 三項都已乘上加權，加起來等於 total */
  base: number
  speed: number
  combo: number
}

export function fontkingScore(o: {
  mode: 'mix' | 'weight'
  difficulty: 'easy' | 'normal' | 'master'
  /** 依作答順序；timeLeftRatio 為作答當下剩餘時間比例 0–1 */
  answers: { correct: boolean; timeLeftRatio: number }[]
}): FontkingScore {
  let base = 0
  let speed = 0
  let combo = 0
  let streak = 0
  for (const a of o.answers) {
    if (!a.correct) {
      streak = 0
      continue
    }
    base += FONTKING.perCorrect
    speed += FONTKING.speedBonus * clamp01(a.timeLeftRatio)
    combo += Math.min(FONTKING.comboMax, FONTKING.comboStep * streak)
    streak++
  }
  const w = FONTKING.weight[o.mode][o.difficulty]
  const total = Math.round((base + speed + combo) * w)
  const s = Math.round(speed * w)
  const c = Math.round(combo * w)
  return { total, base: total - s - c, speed: s, combo: c }
}

/* ───────── 分合活字（單人） ───────── */
/**
 * 每個字看第幾次確認才放對，再加時間加分；一次全對而且 timeFull 秒內＝1000。
 */
export const HUOZI = {
  /** 第 1、2、3 次確認放對的分數；第 4 次以後都算最後一個 */
  perChar: [160, 100, 60, 30],
  timeMax: 200,
  /** 這個秒數以內拿滿時間加分，到 timeZero 秒歸零（中間依比例） */
  timeFull: 20,
  timeZero: 120,
}

/** tries：每個字第幾次確認才對（0＝還沒對） */
export function huoziScore(o: { tries: number[]; sec: number }): { total: number; place: number; time: number } {
  const last = HUOZI.perChar.length - 1
  const place = o.tries.reduce((a, n) => a + (n ? HUOZI.perChar[Math.min(n - 1, last)]! : 0), 0)
  const time = Math.round(HUOZI.timeMax * clamp01((HUOZI.timeZero - o.sec) / (HUOZI.timeZero - HUOZI.timeFull)))
  return { total: finalize(place + time), place, time }
}

/* ───────── 文字風景（單人） ───────── */
/**
 * 難度分級（2026-12-17 使用者定）：看「起點到終點最少要幾步」。
 * 入門級 2～3 步、困難級 4～6 步、挑戰級 7～10 步；1 步太簡單、超過 10 步太難，都不出題。
 * 沒有題目的難度不顯示在選單上；選單和規則也不寫各級的步數範圍（2026-12-18 使用者定）。
 *
 * 總分＝過關分＋時間加分＋步數加分；沒走到（時間到或投降）不記分。
 * - 過關分：入門級固定 300；最短步數從第 4 步起每多一步 +100（4 步 400、6 步 600、10 步 1000）。
 * - 時間加分：越快越多，花 timeFullSec 秒以上歸零（比時間上限短，才拉得開快慢）。
 * - 步數加分：越接近最短路線越多，比最短多 extraWorst 步以上歸零。
 * 滿分：入門級 1000、困難級 1500、挑戰級 2000。入門級的算法跟分級以前完全一樣，舊紀錄可以直接比。
 */
export type WikiLevelId = 'easy' | 'hard' | 'expert'

export interface WikiLevel {
  id: WikiLevelId
  name: string
  /** 最短步數的範圍（含頭尾） */
  min: number
  max: number
  /** 時間上限 */
  limitSec: number
  timeBonus: number
  timeFullSec: number
  stepBonus: number
  extraWorst: number
}

export const WIKI_LEVELS: WikiLevel[] = [
  // 1 步（起點頁面就有終點連結）太簡單，不出題；3 分鐘是 2026-12-05 定案
  { id: 'easy', name: '入門級', min: 2, max: 3, limitSec: 180, timeBonus: 350, timeFullSec: 90, stepBonus: 350, extraWorst: 6 },
  { id: 'hard', name: '困難級', min: 4, max: 6, limitSec: 300, timeBonus: 450, timeFullSec: 180, stepBonus: 450, extraWorst: 10 },
  { id: 'expert', name: '挑戰級', min: 7, max: 10, limitSec: 480, timeBonus: 500, timeFullSec: 300, stepBonus: 500, extraWorst: 15 },
]

export function getWikiLevel(id: WikiLevelId): WikiLevel {
  return WIKI_LEVELS.find((l) => l.id === id)!
}

/** 最短步數屬於哪一級；不出題的（1 步、超過 10 步）回傳 null */
export function wikiLevelOf(shortest: number): WikiLevel | null {
  return WIKI_LEVELS.find((l) => shortest >= l.min && shortest <= l.max) ?? null
}

/** 過關分 */
export function wikiBase(shortest: number): number {
  return 300 + 100 * Math.max(0, shortest - 3)
}

/** 這一級最高能拿幾分 */
export function wikiMaxPoints(l: WikiLevel): number {
  return wikiBase(l.max) + l.timeBonus + l.stepBonus
}

export function wikiPoints(o: { completed: boolean; seconds: number; steps: number; shortest: number }): number {
  const l = wikiLevelOf(o.shortest)
  if (!o.completed || !l) return 0
  const timeRatio = clamp01(1 - o.seconds / l.timeFullSec)
  const extra = Math.max(0, o.steps - o.shortest)
  const stepRatio = clamp01(1 - extra / l.extraWorst)
  return Math.round(wikiBase(o.shortest) + l.timeBonus * timeRatio + l.stepBonus * stepRatio)
}
