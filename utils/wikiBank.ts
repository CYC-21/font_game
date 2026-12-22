/**
 * 文字風景題庫：直接編輯 assets/wiki/題庫.md。
 * 「## 起點」「## 終點」兩個詞池，一行一個詞；每局各抽一個配成一題。
 * 空行、# 開頭的行會略過（編輯器自動加的 \# 也會略過）。
 */
import raw from '~/assets/wiki/題庫.md?raw'
import dist from '~/assets/wiki/distances.json'
import { getWikiLevel, WIKI_LEVELS, type WikiLevelId } from '~/utils/scoring'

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

/**
 * 這個難度的所有組合：題庫裡有、距離表有算過、最短步數在這一級範圍內（utils/scoring.ts 的 WIKI_LEVELS）。
 * 距離表沒有的組合、或記成 0 的（沒有確定步數）都不出題。
 */
export function wikiPairs(level: WikiLevelId): WikiPair[] {
  const { min, max } = getWikiLevel(level)
  const list: WikiPair[] = []
  for (const start of WIKI_POOLS.start) {
    for (const end of WIKI_POOLS.end) {
      const d = DIST.pairs[start]?.[end]
      if (d === undefined || d < min || d > max) continue
      if (DIST.exclude?.[start]?.[end]) continue
      list.push({ start, end, startTitle: DIST.canon[start] ?? start, endTitle: DIST.canon[end] ?? end, shortest: d })
    }
  }
  return list
}

/** 各難度的題數；0 題的難度不顯示在選單上 */
export const WIKI_PAIR_COUNT = Object.fromEntries(WIKI_LEVELS.map((l) => [l.id, wikiPairs(l.id).length])) as Record<WikiLevelId, number>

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
export function pickWikiPair(level: WikiLevelId): WikiPair {
  const all = wikiPairs(level)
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
