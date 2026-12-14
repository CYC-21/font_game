import type { GameId } from '~/types'
import { getGame } from '~/utils/games'

/**
 * 這台裝置的最佳紀錄（每個遊戲各自一筆，只記單人）。
 *
 * 存在瀏覽器的 localStorage，不上傳。清除瀏覽資料、無痕模式、換裝置都會看不到。
 * 分數型（higher is better）存分數；計時型（lower is better）存秒數。
 */

export interface BestRecord {
  /** 分數或秒數 */
  value: number
  /** 達成時間（ms） */
  at: number
  /** 補充說明，例如「11 對・翻牌 14 次」 */
  note?: string
}

const KEY = 'arcade.best.v1'

function readAll(): Partial<Record<GameId, BestRecord>> {
  if (typeof localStorage === 'undefined') return {}
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

function writeAll(v: Partial<Record<GameId, BestRecord>>) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // 無痕模式或空間滿了：存不了就算了，遊戲照玩
  }
}

export function useBest(game: GameId) {
  const meta = getGame(game)!
  const best = ref<BestRecord | null>(readAll()[game] ?? null)

  const isBetter = (v: number, than: number) => (meta.better === 'high' ? v > than : v < than)

  /** 送出一局成績；回傳是不是新紀錄（第一次玩也算） */
  function submit(value: number, note?: string): boolean {
    const all = readAll()
    const cur = all[game]
    // 分數型 0 分不算紀錄
    if (meta.better === 'high' && value <= 0) return false
    if (cur && !isBetter(value, cur.value)) return false
    const rec: BestRecord = { value, at: Date.now(), note }
    all[game] = rec
    writeAll(all)
    best.value = rec
    return true
  }

  function reset() {
    const all = readAll()
    delete all[game]
    writeAll(all)
    best.value = null
  }

  return { best, submit, reset, better: meta.better }
}

/** 首頁用：一次讀出所有遊戲的最佳紀錄 */
export function readAllBest() {
  return readAll()
}
