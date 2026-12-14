/**
 * 字體 X 光（九宮格）題庫：自動讀取 assets/bingo/<題組代號>/ 裡的圖檔。
 *
 * 一個題組＝同一個字的 9 種字體，每一種要有三張圖（N＝1～9，編號一一對應）：
 * - face-N.jpg   字面
 * - solved-N.jpg 字面＋骨架（答對後顯示）
 * - bone-N.png   只有骨架線（透明底，當選項）
 * - meta.json    {"title": "題組名稱"}（選填）
 *
 * 新增題組：把原始素材（字N.jpg、對應字骨架N.jpg）放進一個資料夾，執行
 *   python3 scripts/bingo_import.py <素材資料夾> <題組代號> --title 題組名稱
 * 就會產生上面這些檔案，不用改程式。缺圖的題組會被略過。
 */

export interface BingoItem {
  /** 1～9 */
  n: number
  face: string
  solved: string
  bone: string
}

export interface BingoSet {
  id: string
  title: string
  items: BingoItem[]
}

const images = import.meta.glob('~/assets/bingo/*/*.{jpg,jpeg,png,webp}', {
  eager: true,
  query: '?url',
  import: 'default',
}) as Record<string, string>

const metas = import.meta.glob('~/assets/bingo/*/meta.json', { eager: true, import: 'default' }) as Record<
  string,
  { title?: string }
>

function buildSets(): BingoSet[] {
  const map = new Map<string, { title: string; items: Map<number, Partial<BingoItem>> }>()
  const entry = (id: string) => {
    let e = map.get(id)
    if (!e) map.set(id, (e = { title: id, items: new Map() }))
    return e
  }
  for (const [path, url] of Object.entries(images)) {
    const m = path.match(/\/bingo\/([^/]+)\/(face|solved|bone)-(\d)\.\w+$/i)
    if (!m) continue
    const n = Number(m[3])
    const items = entry(m[1]!).items
    const it = items.get(n) ?? { n }
    it[m[2]!.toLowerCase() as 'face' | 'solved' | 'bone'] = url
    items.set(n, it)
  }
  for (const [path, meta] of Object.entries(metas)) {
    const m = path.match(/\/bingo\/([^/]+)\/meta\.json$/)
    if (m && meta?.title) entry(m[1]!).title = meta.title
  }
  const sets: BingoSet[] = []
  for (const [id, e] of map) {
    const items: BingoItem[] = []
    for (let n = 1; n <= 9; n++) {
      const it = e.items.get(n)
      if (it?.face && it.solved && it.bone) items.push(it as BingoItem)
    }
    if (items.length === 9) sets.push({ id, title: e.title, items })
  }
  return sets.sort((a, b) => a.id.localeCompare(b.id))
}

export const BINGO_SETS = buildSets()

/** 隨機抽一組；盡量不要和上一局同一組 */
export function pickBingoSet(lastId?: string): BingoSet | undefined {
  const pool = BINGO_SETS.length > 1 ? BINGO_SETS.filter((s) => s.id !== lastId) : BINGO_SETS
  return pool[Math.floor(Math.random() * pool.length)]
}
