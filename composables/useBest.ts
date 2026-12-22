import type { GameId } from '~/types'
import { getGame } from '~/utils/games'

/**
 * 這台裝置的最佳紀錄（每個遊戲各自一筆，只記單人）。
 * 有分難度的遊戲（文字風景）每個難度一筆：slot 當成另一個欄位存，例如「wiki:hard」；
 * 沒有 slot 的「wiki」是入門級，分級以前的舊紀錄都算在這裡。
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

type BestKey = GameId | `${GameId}:${string}`
type BestTable = Partial<Record<BestKey, BestRecord>>

function readAll(): BestTable {
  if (typeof localStorage === 'undefined') return {}
  try {
    return JSON.parse(localStorage.getItem(KEY) || '{}')
  } catch {
    return {}
  }
}

function writeAll(v: BestTable) {
  try {
    localStorage.setItem(KEY, JSON.stringify(v))
  } catch {
    // 無痕模式或空間滿了：存不了就算了，遊戲照玩
  }
}

const isBetterThan = (game: GameId, v: number, than: number) => (getGame(game)!.better === 'high' ? v > than : v < than)

/** slot：難度之類的分項（可以是 ref，切換時紀錄跟著換）；不給就是整個遊戲一筆 */
export function useBest(game: GameId, slot?: MaybeRefOrGetter<string | undefined>) {
  const meta = getGame(game)!
  const key = computed<BestKey>(() => {
    const s = toValue(slot)
    return s ? `${game}:${s}` : game
  })
  const best = ref<BestRecord | null>(null)
  watch(key, (k) => (best.value = readAll()[k] ?? null), { immediate: true, flush: 'sync' })

  /** 送出一局成績；回傳是不是新紀錄（第一次玩也算） */
  function submit(value: number, note?: string): boolean {
    const all = readAll()
    const cur = all[key.value]
    // 分數型 0 分不算紀錄
    if (meta.better === 'high' && value <= 0) return false
    if (cur && !isBetterThan(game, value, cur.value)) return false
    const rec: BestRecord = { value, at: Date.now(), note }
    all[key.value] = rec
    writeAll(all)
    best.value = rec
    return true
  }

  function reset() {
    const all = readAll()
    delete all[key.value]
    writeAll(all)
    best.value = null
  }

  return { best, submit, reset, better: meta.better }
}

/** 首頁用：每個遊戲一筆；有分難度的取各難度裡最好的 */
export function readAllBest(): Partial<Record<GameId, BestRecord>> {
  const out: Partial<Record<GameId, BestRecord>> = {}
  for (const [k, rec] of Object.entries(readAll())) {
    const game = k.split(':')[0] as GameId
    if (!rec || !getGame(game)) continue
    const cur = out[game]
    if (!cur || isBetterThan(game, rec.value, cur.value)) out[game] = rec
  }
  return out
}
