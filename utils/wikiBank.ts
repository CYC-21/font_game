/**
 * 文字風景題庫：直接編輯 assets/wiki/題庫.md。
 * 「## 起點」「## 終點」兩個詞池，一行一個詞；每局各抽一個配成一題。
 * 空行、# 開頭的行會略過（編輯器自動加的 \# 也會略過）。
 */
import raw from '~/assets/wiki/題庫.md?raw'
import dist from '~/assets/wiki/distances.json'

function parse(text: string) {
  const pools = { start: [] as string[], end: [] as string[] }
  let cur: keyof typeof pools | null = null
  for (const line of text.split(/\r?\n/)) {
    const t = line.trim().replace(/^\\+/, '')
    if (/^##\s*起點/.test(t)) cur = 'start'
    else if (/^##\s*終點/.test(t)) cur = 'end'
    else if (t && !t.startsWith('#') && cur && !pools[cur].includes(t)) pools[cur].push(t)
  }
  return pools
}

export const WIKI_POOLS = parse(raw as string)

/* ───────── 出題：起點×終點隨機配對 ───────── */

/** 最短要幾步以上的組合不出（使用者定：4 步以上不要出現） */
export const WIKI_MAX_SHORTEST = 3
/** 太簡單的不出：起點頁面上直接就有終點連結（1 步）的組合（2026-12-15 使用者定：只留 2、3 步） */
export const WIKI_MIN_SHORTEST = 2

const DIST = dist as {
  canon: Record<string, string>
  pairs: Record<string, Record<string, number>>
  /** 步數夠短但不出題的組合（值是原因），例如示範路線要經過網際網路檔案館（2026-12-06 使用者定） */
  exclude?: Record<string, Record<string, string>>
}

export interface WikiPair {
  start: string
  end: string
  /** 維基上的正式標題 */
  startTitle: string
  endTitle: string
  /** 預先算好的最少點擊數 */
  shortest: number
}

/** 題庫裡、距離表也有算過、不太遠、也沒被排除的所有組合 */
export function wikiPairs(): WikiPair[] {
  const list: WikiPair[] = []
  for (const start of WIKI_POOLS.start) {
    for (const end of WIKI_POOLS.end) {
      const d = DIST.pairs[start]?.[end]
      if (d === undefined || d < WIKI_MIN_SHORTEST || d > WIKI_MAX_SHORTEST) continue
      if (DIST.exclude?.[start]?.[end]) continue
      list.push({ start, end, startTitle: DIST.canon[start] ?? start, endTitle: DIST.canon[end] ?? end, shortest: d })
    }
  }
  return list
}

const RECENT_KEY = 'arcade.wiki.recent'
const RECENT_MAX = 40

function loadRecent(): string[] {
  try {
    return JSON.parse(localStorage.getItem(RECENT_KEY) || '[]')
  } catch {
    return []
  }
}

/** 隨機抽一組；盡量避開這台電腦最近出過的組合、起點、終點 */
export function pickWikiPair(): WikiPair {
  const all = wikiPairs()
  if (!all.length) throw new Error('文字風景題庫沒有可用的組合')
  const recent = loadRecent()
  const key = (p: WikiPair) => `${p.start}→${p.end}`
  const lastStart = recent[0]?.split('→')[0]
  const lastEnd = recent[0]?.split('→')[1]
  const fresh = all.filter((p) => !recent.includes(key(p)) && p.start !== lastStart && p.end !== lastEnd)
  const pool = fresh.length ? fresh : all
  const pick = pool[Math.floor(Math.random() * pool.length)]!
  localStorage.setItem(RECENT_KEY, JSON.stringify([key(pick), ...recent.filter((k) => k !== key(pick))].slice(0, RECENT_MAX)))
  return pick
}
