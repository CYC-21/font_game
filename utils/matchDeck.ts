/**
 * 字力測驗題庫：自動讀取 assets/cards/same-style/ 的圖片，兩張一組。
 * 新增題目只要丟圖片進去，不用改程式。
 *
 * 檔名（2026-12-14 起）：「字型名稱 a.jpg」「字型名稱 b.jpg」一組，例如 源石黑體 a.jpg／源石黑體 b.jpg。
 * 舊格式 pair-01-a-源石黑體.jpg 也還能讀（字型名稱寫在 a、b 其中一張即可，AI 匯出的 -100 會忽略）。
 */

export interface MatchPair {
  pairId: string
  a: string
  b: string
  /** 字型名稱（舊格式沒寫時顯示「字型 01」） */
  font: string
}

/** 每局機會牌張數 */
export const CHANCE_CARDS = 2
/** 每局盤面用幾組（7 組＋2 張機會牌＝16 張，4×4） */
export const BOARD_PAIRS = 7
/** 盤面一排幾張 */
export const BOARD_COLS = 4

const files = import.meta.glob('~/assets/cards/same-style/*.{jpg,jpeg,png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

/** 整理名稱：NFC（macOS 檔名是 NFD，日文假名會被拆開）、底線當空格、連續空白合併 */
const tidy = (s: string) => s.normalize('NFC').replace(/_/g, ' ').replace(/\s+/g, ' ').trim()

/** 檔名裡 a／b 後面的部分 → 字型名稱；空的或只有數字（-100）就當沒寫 */
function fontFromRest(rest: string | undefined): string {
  if (!rest) return ''
  const name = tidy(rest.replace(/-\d+$/, '')) // 去掉 AI 匯出的 -100
  return /^\d*$/.test(name) ? '' : name
}

export function loadPairs(): MatchPair[] {
  const map = new Map<string, Partial<MatchPair> & { fa?: string; fb?: string }>()
  for (const [path, url] of Object.entries(files)) {
    const file = path.split('/').pop()!.normalize('NFC')
    let id: string
    let side: 'a' | 'b'
    let font: string
    // 舊格式：pair-01-a.jpg、pair-01-a-100.jpg、pair-01-a-源石黑體.jpg
    const old = file.match(/^(pair-\d+)-(a|b)(?:-(.*))?\.(?:jpe?g|png|webp)$/i)
    // 新格式：源石黑體 a.jpg（字型名稱和 a／b 之間空一格；多打的空白、底線都沒關係）
    const neu = file.match(/^(.+?)[\s_-]+(a|b)\.(?:jpe?g|png|webp)$/i)
    if (old) {
      id = old[1]!.toLowerCase()
      side = old[2]!.toLowerCase() as 'a' | 'b'
      font = fontFromRest(old[3])
    } else if (neu) {
      font = tidy(neu[1]!)
      id = `font:${font}`
      side = neu[2]!.toLowerCase() as 'a' | 'b'
    } else continue
    const entry = map.get(id) ?? { pairId: id }
    entry[side] = url
    entry[side === 'a' ? 'fa' : 'fb'] = font
    map.set(id, entry)
  }
  return [...map.values()]
    .filter((p) => !!p.a && !!p.b)
    .map((p) => ({
      pairId: p.pairId!,
      a: p.a!,
      b: p.b!,
      font: p.fa || p.fb || `字型 ${p.pairId!.replace(/^pair-/, '')}`,
    }))
}
