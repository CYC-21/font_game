/**
 * 字力測驗「機會牌」效果。翻到機會牌時依 weight 隨機抽一個；
 * duelOnly 的效果單人模式不會抽到。
 *
 * 「第一張」＝這回合還沒翻開任何牌時翻到機會牌；
 * 「第二張」＝已經翻開一張牌後才翻到機會牌。
 */

export type ChanceId = 'peek' | 'lucky' | 'steal' | 'designate' | 'force' | 'rotate' | 'bomb'

export interface ChanceEffect {
  id: ChanceId
  title: string
  desc: string
  weight: number
  duelOnly?: boolean
  /** 翻開過的牌還不到一半時，只會抽到 early 的效果 */
  early?: boolean
}

export const CHANCE_EFFECTS: ChanceEffect[] = [
  { id: 'peek', title: '透視', desc: '所有牌亮 2 秒，看仔細！（機會牌只標位置）', weight: 1, early: true },
  // 2026-12-09：第一張抽到直接送一組；第二張抽到送第一張的正確配對
  { id: 'lucky', title: '幸運', desc: '送你正確答案！第一張抽到送一組，第二張抽到送它的配對', weight: 1, early: true },
  { id: 'steal', title: '搶奪', desc: '搶走對手一對', weight: 1, duelOnly: true },
  // 2026-12-09：不再送一組；這回合照常翻兩張（含指定牌共三張），下回合指定對手的第一張。只對戰才有意義
  { id: 'designate', title: '指定', desc: '這回合照常翻兩張，下回合由你指定對手的第一張牌', weight: 1, duelOnly: true },
  { id: 'force', title: '強迫', desc: '由對手幫你指定一張牌', weight: 1, duelOnly: true },
  { id: 'rotate', title: '翻轉', desc: '整個牌面逆時針轉 180 度', weight: 1 },
  { id: 'bomb', title: '炸彈', desc: '這回合結束！', weight: 1, early: true },
]

/** 曾被翻開過的牌數達到（不含機會牌的）總牌數 × 這個比例前，機會牌只會抽到 early 效果（透視、幸運、炸彈） */
export const CHANCE_UNLOCK_RATIO = 0.5

/** 對戰時一回合最多連續配對成功幾次（之後強制換人） */
export const MAX_COMBO = 2

export const PEEK_MS = 2000
export const ROTATE_MS = 900

/**
 * exclude：這一局已經出現過的效果（同一局不重複）
 * advanced：翻開過的牌是否已達一半；還沒的話只抽 early 效果
 */
export function drawChance(
  mode: 'solo' | 'duel',
  exclude: readonly ChanceId[] = [],
  advanced = true,
): ChanceEffect {
  const allowed = CHANCE_EFFECTS.filter((e) => (mode === 'duel' || !e.duelOnly) && (advanced || e.early))
  const fresh = allowed.filter((e) => !exclude.includes(e.id))
  // 效果種類比機會牌多，正常不會用完；保險起見用完才允許重複
  const pool = fresh.length ? fresh : allowed
  const total = pool.reduce((s, e) => s + e.weight, 0)
  let r = Math.random() * total
  for (const e of pool) {
    r -= e.weight
    if (r <= 0) return e
  }
  return pool[pool.length - 1]!
}
