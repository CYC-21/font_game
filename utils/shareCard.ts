/**
 * 成績圖（2026-12-14）：把結算畫面畫成一張 PNG，給玩家下載或分享。
 * 尺寸固定 1080×1920（9:16，限時動態）；主要內容全部放在正中間 1080×1350（4:5）的安全區裡，
 * 裁成 4:5 貼文也不會切到。內容太長就整塊等比縮小塞進安全區。安全區外只放日期、網址這類可有可無的資訊。
 * 全部在瀏覽器裡用 canvas 畫，不經過任何伺服器。
 *
 * 手機（觸控）且瀏覽器支援時跳出系統分享選單（可以直接存到相簿、傳 LINE）；
 * 其他情況直接下載檔案。
 */

export type ShareTone = 'p1' | 'p2' | 'good' | 'bad' | 'none'

export interface ShareItem {
  imgs: string[]
  text?: string
  tag?: string
  tone?: ShareTone
  /** quiz 用：題目句子，用題目的字體畫（family 是 css font-family，字型要已經載入） */
  sample?: { text: string; family: string; weight: number }
}

export interface ShareSection {
  heading: string
  /** list：一列一項（縮圖＋文字＋小標）；grid：格子排（一張圖＋下方小字）；flow：純文字接成一段（文字風景的路線）；quiz：兩欄題目卡（通靈之王） */
  layout: 'list' | 'grid' | 'flow' | 'quiz'
  cols?: number
  /** 圖片底色：預設白底；dark＝深色底（工人智慧的透明圖） */
  bg?: 'light' | 'dark'
  items: ShareItem[]
}

export interface ShareCardData {
  /** 遊戲名稱 */
  game: string
  /** CLEAR!／1P 獲勝！ */
  title: string
  /** 大數字（分數、秒數） */
  big?: string
  bigUnit?: string
  lines?: string[]
  record?: boolean
  sections?: ShareSection[]
}

const W = 1080
const PAD = 72
/** 9:16 成品 */
const OUT_H = 1920
/** 4:5 安全區（垂直置中） */
const SAFE_H = 1350
const SAFE_TOP = (OUT_H - SAFE_H) / 2
/** 安全區外框往內留的邊（外框本身畫在 18–40px） */
const SAFE_INSET = 56
const C = {
  night: '#05041a',
  panel: '#0c092c',
  blue: '#1c22b8',
  yellow: '#ffe81a',
  cyan: '#46f2ff',
  teal: '#2fd3a6',
  red: '#ff4d6d',
  white: '#f4f4ff',
  dim: '#9a9ad6',
}
const TONE: Record<ShareTone, string> = { p1: C.yellow, p2: C.cyan, good: C.teal, bad: C.red, none: C.dim }
const FAMILY = '"Cubic 11", "PingFang TC", "Noto Sans TC", system-ui, sans-serif'
const font = (size: number, weight = 400) => `${weight} ${size}px ${FAMILY}`

/**
 * 點陣字（俐方體11號）沒有的符號 → 換成它有的（2026-12-14）。
 * 沒換的話手機會改用系統字，↩ ▶ 這類還會變成彩色 emoji，和點陣風格不搭。
 * 俐方體有：→ ← ↓ × ○ ● ★ … ⋯ ・ ■ ▲ ▼；沒有：↩ ✕ ✗ ✓ ▶ ◀ 等。新增符號時記得在瀏覽器確認俐方體有沒有。
 */
const PIXEL_SAFE: Record<string, string> = {
  '↩': '←',
  '↪': '→',
  '✕': '×',
  '✖': '×',
  '✗': '×',
  '✘': '×',
  '❌': '×',
  '✓': '○',
  '✔': '○',
  '▶': '→',
  '◀': '←',
  '⭐': '★',
  '☆': '★',
}
const pixelSafe = (t: string) => t.replace(/\uFE0F/g, '').replace(/./gu, (ch) => PIXEL_SAFE[ch] ?? ch)
function pixelSafeData(d: ShareCardData): ShareCardData {
  const f = (t?: string) => (t === undefined ? t : pixelSafe(t))
  return {
    ...d,
    game: pixelSafe(d.game),
    title: pixelSafe(d.title),
    big: f(d.big),
    bigUnit: f(d.bigUnit),
    lines: d.lines?.map(pixelSafe),
    sections: d.sections?.map((s) => ({
      ...s,
      heading: pixelSafe(s.heading),
      items: s.items.map((i) => ({ ...i, text: f(i.text), tag: f(i.tag) })),
    })),
  }
}

const imgCache = new Map<string, Promise<HTMLImageElement | null>>()
function loadImg(src: string): Promise<HTMLImageElement | null> {
  if (!src) return Promise.resolve(null)
  let p = imgCache.get(src)
  if (!p) {
    p = new Promise((resolve) => {
      const img = new Image()
      img.onload = () => resolve(img)
      img.onerror = () => resolve(null)
      img.src = src
    })
    imgCache.set(src, p)
  }
  return p
}

/**
 * 換行：英數字串（含後面的空白）當一整塊、中文一個字一塊，盡量在空白處換行；
 * 一塊比整行還寬才硬拆。超過 maxLines 行時最後補「…」。
 */
function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number, maxLines: number): string[] {
  const tokens = text.match(/[\x21-\x7eÀ-ɏ]+\s*|\s+|./gu) ?? []
  const lines: string[] = []
  let line = ''
  const push = () => {
    lines.push(line.trimEnd())
    line = ''
  }
  for (const t of tokens) {
    if (ctx.measureText(line + t).width <= maxW) {
      line += t
      continue
    }
    if (line.trim()) push()
    if (ctx.measureText(t).width <= maxW) {
      line = t.trimStart()
      continue
    }
    for (const ch of t) {
      if (ctx.measureText(line + ch).width > maxW && line) push()
      line += ch
    }
  }
  if (line.trim()) push()
  // 孤行寡字：最後一行太短（3 個字以下）就從上一行借字下來，借到上一行還比最後一行長為止
  if (lines.length > 1 && lines.length <= maxLines) {
    const len = (t: string) => [...t.replace(/\s/g, '')].length
    let prev = lines[lines.length - 2]!
    let last = lines[lines.length - 1]!
    while (len(last) < 3 && len(prev) > len(last) + 2) {
      const chars = [...prev]
      // 英數字串整塊搬，中文一個字一個字搬
      const m = prev.match(/[\x21-\x7eÀ-ɏ]+\s*$/u)
      const take = m && m[0].trim() ? m[0] : chars[chars.length - 1]!
      const nextLast = take + last
      if (ctx.measureText(nextLast).width > maxW) break
      prev = prev.slice(0, prev.length - take.length).trimEnd()
      last = nextLast
      // 行首不放標點：被搬下來的是標點就再多帶一個字
      if (/^[，。、；：！？）」』》〉,.;:!?)]/.test(last) && prev) {
        const c = [...prev].pop()!
        prev = prev.slice(0, prev.length - c.length)
        last = c + last
      }
    }
    lines[lines.length - 2] = prev
    lines[lines.length - 1] = last
  }
  if (lines.length > maxLines) {
    const kept = lines.slice(0, maxLines)
    let last = kept[maxLines - 1]!
    while (last && ctx.measureText(`${last}…`).width > maxW) last = last.slice(0, -1)
    kept[maxLines - 1] = `${last}…`
    return kept
  }
  return lines
}

/**
 * 路線這種「一項一項」的文字：只在項目之間換行（條目名稱不拆開），
 * 單一項目比整行還寬才交給 wrap() 硬拆。最後一行只剩一項、上一行還有 3 項以上時，搬一項下來，避免孤零零一個。
 */
function wrapItems(ctx: CanvasRenderingContext2D, items: string[], maxW: number, maxLines: number): string[] {
  const rows: string[][] = []
  let cur: string[] = []
  const fits = (row: string[]) => ctx.measureText(row.join(' ')).width <= maxW
  for (const it of items) {
    if (fits([...cur, it])) {
      cur.push(it)
      continue
    }
    if (cur.length) rows.push(cur)
    cur = [it]
  }
  if (cur.length) rows.push(cur)
  if (rows.length > 1) {
    const last = rows[rows.length - 1]!
    const prev = rows[rows.length - 2]!
    if (last.length === 1 && prev.length >= 3 && fits([prev[prev.length - 1]!, ...last])) last.unshift(prev.pop()!)
  }
  const lines = rows.flatMap((row) => (fits(row) ? [row.join(' ')] : wrap(ctx, row.join(' '), maxW, maxLines)))
  if (lines.length <= maxLines) return lines
  const kept = lines.slice(0, maxLines)
  kept[maxLines - 1] = `${kept[maxLines - 1]} …`
  return kept
}

/** 白底方格裡等比例放圖 */
function drawSquare(ctx: CanvasRenderingContext2D, img: HTMLImageElement | null, x: number, y: number, s: number, border: string, bg = '#fff') {
  ctx.fillStyle = border
  ctx.fillRect(x - 4, y - 4, s + 8, s + 8)
  ctx.fillStyle = bg
  ctx.fillRect(x, y, s, s)
  if (!img) return
  const r = Math.min(s / img.naturalWidth, s / img.naturalHeight)
  const w = img.naturalWidth * r
  const h = img.naturalHeight * r
  ctx.drawImage(img, x + (s - w) / 2, y + (s - h) / 2, w, h)
}

function chip(ctx: CanvasRenderingContext2D, text: string, right: number, cy: number, bg: string, size = 28) {
  ctx.font = font(size, 700)
  const w = ctx.measureText(text).width + 20
  ctx.fillStyle = bg
  ctx.fillRect(right - w, cy - size / 2 - 6, w, size + 12)
  ctx.fillStyle = C.night
  ctx.textAlign = 'left'
  ctx.textBaseline = 'middle'
  ctx.fillText(text, right - w + 10, cy + 1)
  return w
}

export async function renderShareCard(raw: ShareCardData, baseURL = '/'): Promise<Blob> {
  const d = pixelSafeData(raw)
  await Promise.all([document.fonts.load(font(40, 400)), document.fonts.load(font(40, 900))]).catch(() => undefined)
  // 題目句子的網路字型（遊戲中已經載過，這裡只是確認）；最多等 3 秒，載不到就用備用字畫
  const samples = (d.sections ?? []).flatMap((s) => s.items.flatMap((i) => (i.sample ? [i.sample] : [])))
  await Promise.race([
    Promise.all(samples.map((q) => document.fonts.load(`${q.weight} 40px ${q.family}`, q.text).catch(() => undefined))),
    new Promise((r) => window.setTimeout(r, 3000)),
  ])
  const urls = (d.sections ?? []).flatMap((s) => s.items.flatMap((i) => i.imgs))
  const imgs = new Map<string, HTMLImageElement | null>()
  await Promise.all(urls.map(async (u) => imgs.set(u, await loadImg(u))))

  // 先把主要內容畫在夠高的草稿上，量出實際高度，再縮放貼進 9:16 成品的 4:5 安全區
  const draft = document.createElement('canvas')
  draft.width = W
  draft.height = 6000
  const ctx = draft.getContext('2d')!
  ctx.fillStyle = C.night
  ctx.fillRect(0, 0, W, draft.height)
  ctx.textBaseline = 'alphabetic'
  ctx.textAlign = 'center'

  let y = 60
  ctx.font = font(30)
  ctx.fillStyle = C.dim
  ctx.fillText('電字遊樂場', W / 2, y)
  y += 76
  ctx.font = font(60, 900)
  ctx.fillStyle = C.yellow
  ctx.fillText(d.game, W / 2, y)

  y += 120
  ctx.font = font(92, 900)
  ctx.fillStyle = C.white
  for (const l of wrap(ctx, d.title, W - PAD * 2, 2)) {
    ctx.fillText(l, W / 2, y)
    y += 100
  }
  y -= 100

  if (d.record) {
    y += 64
    ctx.font = font(34, 700)
    ctx.fillStyle = C.cyan
    ctx.fillText('★ NEW RECORD ★', W / 2, y)
  }

  if (d.big) {
    y += 160
    ctx.font = font(150, 700)
    const bw = ctx.measureText(d.big).width
    ctx.font = font(48)
    const uw = d.bigUnit ? ctx.measureText(d.bigUnit).width + 16 : 0
    const x0 = W / 2 - (bw + uw) / 2
    ctx.textAlign = 'left'
    ctx.font = font(150, 700)
    ctx.fillStyle = C.yellow
    ctx.fillText(d.big, x0, y)
    if (d.bigUnit) {
      ctx.font = font(48)
      ctx.fillStyle = C.dim
      ctx.fillText(d.bigUnit, x0 + bw + 16, y)
    }
    ctx.textAlign = 'center'
  }

  ctx.font = font(34)
  ctx.fillStyle = C.dim
  for (const raw of d.lines ?? []) {
    for (const l of wrap(ctx, raw, W - PAD * 2, 2)) {
      y += 54
      ctx.fillText(l, W / 2, y)
    }
  }

  for (const s of d.sections ?? []) {
    y += 90
    ctx.textAlign = 'left'
    ctx.font = font(36, 700)
    ctx.fillStyle = C.yellow
    ctx.fillText(s.heading, PAD, y)
    y += 28

    if (s.layout === 'flow') {
      ctx.font = font(36)
      ctx.fillStyle = C.white
      const lines = wrapItems(ctx, s.items.map((i) => i.text ?? ''), W - PAD * 2, 14)
      for (const l of lines) {
        y += 56
        ctx.fillText(l, PAD, y)
      }
    } else if (s.layout === 'quiz') {
      // 兩欄、由左到右再往下；白紙底、左邊色條表示對錯，答錯的多一行正解
      const gap = 16
      const cw = (W - PAD * 2 - gap) / 2
      const ch = 172
      const fit = (text: string, size: number, min: number, maxW: number, f: (n: number) => string) => {
        let n = size
        for (ctx.font = f(n); n > min && ctx.measureText(text).width > maxW; ctx.font = f(n)) n -= 1
      }
      ctx.textBaseline = 'middle'
      s.items.forEach((it, k) => {
        const x = PAD + (k % 2) * (cw + gap)
        const top = y + Math.floor(k / 2) * (ch + gap)
        const good = it.tone === 'good'
        ctx.fillStyle = '#fbf8f1'
        ctx.fillRect(x, top, cw, ch)
        ctx.fillStyle = TONE[it.tone ?? 'none']
        ctx.fillRect(x, top, 12, ch)
        const tx = x + 30
        const tw = cw - 30 - 16
        const q = it.sample
        if (q) {
          ctx.fillStyle = '#2d2a26'
          fit(q.text, 46, 16, tw, (n) => `${q.weight} ${n}px ${q.family}`)
          ctx.fillText(q.text, tx, top + 48)
        }
        ctx.fillStyle = good ? '#0b7a5c' : '#b91c1c'
        fit(it.text ?? '', 30, 18, tw, (n) => font(n, 700))
        ctx.fillText(it.text ?? '', tx, top + (it.tag ? 102 : 116))
        if (it.tag) {
          ctx.fillStyle = '#2d2a26'
          fit(it.tag, 28, 18, tw, (n) => font(n, 700))
          ctx.fillText(it.tag, tx, top + 142)
        }
      })
      ctx.textBaseline = 'alphabetic'
      const rows = Math.ceil(s.items.length / 2)
      y += rows * ch + (rows - 1) * gap
    } else if (s.layout === 'list') {
      const thumb = 112
      const rowH = thumb + 32
      for (const it of s.items) {
        const top = y
        const tone = TONE[it.tone ?? 'none']
        ctx.fillStyle = C.panel
        ctx.fillRect(PAD, top, W - PAD * 2, rowH)
        ctx.strokeStyle = C.blue
        ctx.lineWidth = 4
        ctx.strokeRect(PAD + 2, top + 2, W - PAD * 2 - 4, rowH - 4)
        let x = PAD + 20
        for (const u of it.imgs.slice(0, 2)) {
          drawSquare(ctx, imgs.get(u) ?? null, x, top + 16, thumb, tone)
          x += thumb + 14
        }
        const tagW = it.tag ? chip(ctx, it.tag, W - PAD - 20, top + rowH / 2, tone) + 20 : 0
        ctx.font = font(38, 700)
        ctx.fillStyle = C.white
        ctx.textAlign = 'left'
        ctx.textBaseline = 'middle'
        const lines = wrap(ctx, it.text ?? '', W - PAD - 20 - tagW - (x + 10), 2)
        const lh = 48
        lines.forEach((l, k) => ctx.fillText(l, x + 10, top + rowH / 2 + (k - (lines.length - 1) / 2) * lh))
        ctx.textBaseline = 'alphabetic'
        y += rowH + 12
      }
      y -= 12
    } else {
      const cols = s.cols ?? 5
      const gap = 18
      const cell = (W - PAD * 2 - gap * (cols - 1)) / cols
      const hasText = s.items.some((i) => i.text)
      const cellH = cell + (hasText ? 52 : 0)
      const rowsN = Math.ceil(s.items.length / cols)
      s.items.forEach((it, k) => {
        // 最後一排不滿時置中
        const row = Math.floor(k / cols)
        const inRow = row === rowsN - 1 ? s.items.length - row * cols : cols
        const offset = ((cols - inRow) * (cell + gap)) / 2
        const cx = PAD + offset + (k % cols) * (cell + gap)
        const cy = y + 8 + Math.floor(k / cols) * (cellH + gap)
        drawSquare(ctx, imgs.get(it.imgs[0] ?? '') ?? null, cx + 4, cy + 4, cell - 8, TONE[it.tone ?? 'none'], s.bg === 'dark' ? '#100c38' : '#fff')
        if (it.text) {
          ctx.font = font(30, 700)
          ctx.fillStyle = TONE[it.tone ?? 'none'] === C.dim ? C.white : TONE[it.tone ?? 'none']
          ctx.textAlign = 'center'
          ctx.fillText(it.text, cx + cell / 2, cy + cell + 40)
        }
      })
      const rows = Math.ceil(s.items.length / cols)
      y += 8 + rows * cellH + (rows - 1) * gap
    }
    ctx.textAlign = 'center'
  }

  const contentH = Math.ceil(y + 40)

  const out = document.createElement('canvas')
  out.width = W
  out.height = OUT_H
  const o = out.getContext('2d')!
  o.fillStyle = C.night
  o.fillRect(0, 0, W, OUT_H)
  o.imageSmoothingQuality = 'high'

  // 主要內容：等比縮小（不放大）貼進安全區，上下置中
  const availH = SAFE_H - SAFE_INSET * 2
  const sc = Math.min(1, availH / contentH)
  const dw = W * sc
  const dh = contentH * sc
  o.drawImage(draft, 0, 0, W, contentH, (W - dw) / 2, SAFE_TOP + SAFE_INSET + (availH - dh) / 2, dw, dh)

  // 安全區外框（裁成 4:5 時剛好是整張圖的外框）
  o.strokeStyle = C.blue
  o.lineWidth = 12
  o.strokeRect(18, SAFE_TOP + 18, W - 36, SAFE_H - 36)
  o.strokeStyle = C.cyan
  o.lineWidth = 4
  o.strokeRect(34, SAFE_TOP + 34, W - 68, SAFE_H - 68)

  // 安全區外（限時動態才看得到）：上面日期、下面網址＋justfont，加一點點陣裝飾
  const now = new Date()
  const date = `${now.getFullYear()}/${now.getMonth() + 1}/${now.getDate()}`
  const host = /^(localhost|127\.|\[::1\])/.test(location.host) ? '' : location.host + baseURL.replace(/\/$/, '')
  const dots = [C.yellow, C.cyan, C.teal, C.red, C.blue]
  for (let k = 0; k < 18; k++) {
    o.fillStyle = dots[k % dots.length]!
    const x = 60 + k * 56
    o.fillRect(x, 96 + (k % 3) * 14, 14, 14)
    o.fillRect(W - x - 14, OUT_H - 110 - (k % 3) * 14, 14, 14)
  }
  o.textAlign = 'center'
  o.textBaseline = 'alphabetic'
  o.font = font(40, 700)
  o.fillStyle = C.white
  o.fillText(date, W / 2, SAFE_TOP - 70)
  o.font = font(30)
  o.fillStyle = C.dim
  o.fillText(host ? `${host}・justfont` : 'justfont', W / 2, SAFE_TOP + SAFE_H + 96)

  return await new Promise<Blob>((resolve, reject) =>
    out.toBlob((b) => (b ? resolve(b) : reject(new Error('toBlob failed'))), 'image/png'),
  )
}

/** 檔名：電字遊樂場-字力測驗-20261214-1530.png */
export function shareFileName(game: string) {
  const d = new Date()
  const p = (n: number) => String(n).padStart(2, '0')
  return `電字遊樂場-${game}-${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}-${p(d.getHours())}${p(d.getMinutes())}.png`
}

/** 手機：系統分享選單；電腦（或不支援分享）：下載 */
export async function saveOrShare(blob: Blob, filename: string, title: string): Promise<'shared' | 'downloaded' | 'cancelled'> {
  const file = new File([blob], filename, { type: 'image/png' })
  const touch = window.matchMedia('(hover: none), (pointer: coarse)').matches
  if (touch && navigator.canShare?.({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title })
      return 'shared'
    } catch (e) {
      if ((e as Error).name === 'AbortError') return 'cancelled'
      // 分享失敗（例如權限）就改成下載
    }
  }
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = filename
  document.body.appendChild(a)
  a.click()
  a.remove()
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000)
  return 'downloaded'
}

/** 頁面用：產生成績圖並下載／分享，busy 期間按鈕顯示「產生中…」 */
export function useShareImage() {
  const busy = ref(false)
  const note = ref('')
  // 在 setup 裡先拿好（之後按按鈕時已經不在 setup 裡）
  const baseURL = useRuntimeConfig().app.baseURL || '/'
  async function run(game: string, data: () => ShareCardData) {
    if (busy.value) return
    busy.value = true
    note.value = ''
    try {
      const blob = await renderShareCard(data(), baseURL)
      const r = await saveOrShare(blob, shareFileName(game), `電字遊樂場・${game}`)
      note.value = r === 'downloaded' ? '已下載成績圖' : ''
    } catch (e) {
      console.error(e)
      note.value = '成績圖產生失敗，請再試一次'
    } finally {
      busy.value = false
    }
  }
  return { busy, note, run }
}
