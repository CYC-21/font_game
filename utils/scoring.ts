/**
 * 成績規則（全部集中在這裡）
 *
 * 通用版：每個遊戲各自記「這台裝置的最佳紀錄」，只記單人；雙人只分勝負、不記紀錄。
 * - 字力測驗、工人智慧：0–1000 分，越高越好。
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

/* ───────── 文字風景（單人） ───────── */
/**
 * 過關 completeBase＋越快越多（timeFullSec 秒以上沒有）＋越接近最短路線越多；
 * 沒走到（時間到或投降）不記成最佳紀錄。
 */
export const WIKI = {
  /** 時間上限 3 分鐘（2026-12-05 定案） */
  limitSec: 180,
  completeBase: 300,
  timeBonus: 350,
  /** 花 timeFullSec 秒以上，時間加分歸零（比上限短，才拉得開快慢） */
  timeFullSec: 90,
  stepBonus: 350,
  /** 比最短路線多 extraWorst 步以上，步數加分歸零 */
  extraWorst: 6,
}

export function wikiPoints(o: { completed: boolean; seconds: number; steps: number; shortest: number }): number {
  if (!o.completed) return 0
  const timeRatio = clamp01(1 - o.seconds / WIKI.timeFullSec)
  const extra = Math.max(0, o.steps - o.shortest)
  const stepRatio = clamp01(1 - extra / WIKI.extraWorst)
  return finalize(WIKI.completeBase + WIKI.timeBonus * timeRatio + WIKI.stepBonus * stepRatio)
}
