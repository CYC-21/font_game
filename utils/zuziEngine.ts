/**
 * 工人智慧：切字與比對引擎（從「俄羅斯方塊」原型移植）。
 *
 * 一個字的處理流程：
 * 1. 用遊戲字型把字畫到 560×560 的點陣（裁掉空白、置中）。
 * 2. 互相連在一起的像素算同一塊。
 * 3. 超過 7 塊就把最小塊併到最近的一塊；不到 5 塊就挑最大塊，在中段墨最少的地方直線切開
 *    （「上」這種切不動的字，會放寬切刀範圍再切）。
 * 4. 邊緣半透明的像素分給最近的一塊，讓每塊邊緣平滑。
 * 5. 比對：玩家放好的所有塊 vs 原字，算重疊率（交集 ÷ 聯集）。
 */
// 內附字型：jf open 粉圓 2.1（justfont/open-huninn-font，SIL OFL 1.1，原檔未修改，只改檔名）；
// 授權檔在 assets/zuzi/OFL.txt，網站上也放一份在 /fonts/jf-openhuninn/OFL.txt
import fontUrl from '~/assets/zuzi/huninn.ttf?url'

export const BOX = 560
/** 盤面左右留白（方塊可以移到字框外一點） */
export const PAD_X = 120
export const PAD_TOP = 36
export const PAD_BOT = 96

/** 出題用的字型：font-family＋字重（切字、缺字偵測、畫面上的字都用同一套） */
export interface GlyphFont {
  family: string
  weight: number
  name: string
}

/**
 * 每局隨機一套 justfont 網路字型（2026-12-08 使用者指定）。
 * id＝justfont 的字體名稱；family／weight 和通靈之王的字型表一致（同一套字共用同一份下載）。
 */
export const ZUZI_WEBFONTS: (GlyphFont & { id: string })[] = [
  { id: 'jf-openhuninn', family: 'jf-openhuninn', weight: 400, name: '粉圓' },
  { id: 'jf-lanyanghei-extraheavy', family: 'jf-lanyanghei', weight: 920, name: '蘭陽黑體 W10' },
  { id: 'jf-jinxuan-extrabold', family: 'jf-jinxuan', weight: 800, name: '金萱八分糖' },
]

/**
 * 備用字型：justfont 連不上（沒網路、網域未授權）時改用專案內的粉圓。
 * 粉圓是開源字型（SIL OFL），可以放在公開網站。
 */
export const ZUZI_FONT: GlyphFont & { url: string } = { family: 'ZuziGlyph', weight: 400, url: fontUrl as string, name: '粉圓' }

/** 每個字目標切成幾塊 */
const AIM_PIECES = 5
const MAX_PIECES = 7

let fontReady: Promise<void> | null = null
export function loadZuziFont(): Promise<void> {
  if (!fontReady) {
    const face = new FontFace(ZUZI_FONT.family, `url(${ZUZI_FONT.url})`)
    fontReady = face.load().then((f) => {
      document.fonts.add(f)
    })
  }
  return fontReady
}

export interface ZuziPiece {
  sprite: HTMLCanvasElement
  targetX: number
  targetY: number
  w: number
  h: number
  lx: Int16Array
  ly: Int16Array
  n: number
  phase: 'idle' | 'wait' | 'fall' | 'locked'
  x: number
  y: number
  /** 落下用 */
  wait: number
  spawnY: number
  vy: number
  age: number
  /** 停住時的評語 */
  label?: string
}

export interface ZuziChar {
  ch: string
  canvas: HTMLCanvasElement
  ghost: HTMLCanvasElement
  solid: Uint8Array
  refCount: number
  pieces: ZuziPiece[]
  ink: { minX: number; minY: number; maxX: number; maxY: number }
  pi: number
  done: boolean
  result: { inter: number; union: number; iou: number } | null
}

/* ───────── 點陣化 ───────── */

function boundsAlpha(image: ImageData, threshold: number) {
  const { data, width, height } = image
  let minX = width
  let minY = height
  let maxX = -1
  let maxY = -1
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      if (data[(y * width + x) * 4 + 3]! >= threshold) {
        if (x < minX) minX = x
        if (y < minY) minY = y
        if (x > maxX) maxX = x
        if (y > maxY) maxY = y
      }
    }
  }
  if (maxX < 0) return null
  return { minX, minY, maxX, maxY }
}

function rasterGlyph(ch: string, font: GlyphFont) {
  const S = 1040
  const c = document.createElement('canvas')
  c.width = S
  c.height = S
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.fillStyle = '#fff4dc'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  ctx.font = `${font.weight} 820px "${font.family}"`
  ctx.fillText(ch, S / 2, S / 2)
  const img = ctx.getImageData(0, 0, S, S)
  const b = boundsAlpha(img, 32)
  if (!b) return null
  const bw = b.maxX - b.minX + 1
  const bh = b.maxY - b.minY + 1
  const margin = 34
  const avail = BOX - margin * 2
  const scale = Math.min(avail / bw, avail / bh)
  const dw = Math.max(1, Math.round(bw * scale))
  const dh = Math.max(1, Math.round(bh * scale))
  const dx = Math.round((BOX - dw) / 2)
  const dy = Math.round((BOX - dh) / 2)
  const out = document.createElement('canvas')
  out.width = BOX
  out.height = BOX
  const o = out.getContext('2d', { willReadFrequently: true })!
  o.imageSmoothingEnabled = true
  o.imageSmoothingQuality = 'high'
  o.drawImage(c, b.minX, b.minY, bw, bh, dx, dy, dw, dh)
  return { canvas: out, image: o.getImageData(0, 0, BOX, BOX) }
}

/* ───────── 缺字偵測 ───────── */

const sigCache = new Map<string, string>()
function rawSig(ch: string, family: string, weight: number): string {
  const key = `${family}:${weight}:${ch}`
  const hit = sigCache.get(key)
  if (hit) return hit
  const c = document.createElement('canvas')
  c.width = 200
  c.height = 200
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.font = `${weight} 140px "${family}"`
  ctx.fillStyle = '#000'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(ch, 16, 150)
  const data = ctx.getImageData(0, 0, 200, 200).data
  let hash = 0
  let n = 0
  for (let i = 3; i < data.length; i += 16) {
    const a = data[i]!
    hash = (hash * 33 + a) | 0
    if (a > 40) n++
  }
  const sig = `${hash}.${n}`
  sigCache.set(key, sig)
  return sig
}

/** 這套字型沒有這個字（瀏覽器改用系統字補）就回傳 true */
export function isMissing(ch: string, font: GlyphFont = ZUZI_FONT): boolean {
  const { family, weight } = font
  const sig = rawSig(ch, family, weight)
  if (Number(sig.split('.')[1]) < 12) return true
  if (sig === rawSig('￾', family, weight) || sig === rawSig('͸', family, weight)) return true
  // 跟「不存在的字型」（＝瀏覽器預設補字）畫出來一樣，就是這套字沒有這個字。
  // 同樣字重比，粗字重時瀏覽器補上的系統粗體才比得出來。
  // justfont 只給有要過的字，所以沒要過的字也會被判定成缺字（正確行為）。
  if (sig === rawSig(ch, 'ZuziNoSuchFont', weight)) return true
  return sig === rawSig(ch, 'serif', weight) && sig === rawSig(ch, 'sans-serif', weight)
}

/* ───────── 切塊 ───────── */

function labelComponents(solid: Uint8Array): number[][] {
  const w = BOX
  const label = new Int32Array(w * w).fill(-1)
  const groups: number[][] = []
  for (let i = 0; i < solid.length; i++) {
    if (!solid[i] || label[i] !== -1) continue
    const id = groups.length
    const cells: number[] = []
    const stack = [i]
    label[i] = id
    while (stack.length) {
      const p = stack.pop()!
      cells.push(p)
      const x = p % w
      const y = (p / w) | 0
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= w || ny >= w) continue
          const n = ny * w + nx
          if (!solid[n] || label[n] !== -1) continue
          label[n] = id
          stack.push(n)
        }
      }
    }
    groups.push(cells)
  }
  return groups
}

function centroid(cells: number[]): [number, number] {
  let x = 0
  let y = 0
  for (const i of cells) {
    x += i % BOX
    y += (i / BOX) | 0
  }
  const n = cells.length || 1
  return [x / n, y / n]
}

function mergeClosest(groups: number[][]) {
  let si = 0
  for (let i = 1; i < groups.length; i++) if (groups[i]!.length < groups[si]!.length) si = i
  const c = centroid(groups[si]!)
  let bi = -1
  let bd = Infinity
  for (let i = 0; i < groups.length; i++) {
    if (i === si) continue
    const c2 = centroid(groups[i]!)
    const d = (c[0] - c2[0]) ** 2 + (c[1] - c2[1]) ** 2
    if (d < bd) {
      bd = d
      bi = i
    }
  }
  groups[bi] = groups[bi]!.concat(groups[si]!)
  groups.splice(si, 1)
}

function cellBounds(cells: number[]) {
  let minX = BOX
  let minY = BOX
  let maxX = 0
  let maxY = 0
  for (const i of cells) {
    const x = i % BOX
    const y = (i / BOX) | 0
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  return { minX, minY, maxX, maxY, w: maxX - minX + 1, h: maxY - minY + 1 }
}

/** 切刀的範圍與兩半的最小比例；一般用 STRICT，切不動（例如「上」）才放寬 */
interface CutRule {
  lo: number
  hi: number
  minPart: number
}
const STRICT: CutRule = { lo: 0.28, hi: 0.72, minPart: 0.14 }
const LOOSE: CutRule = { lo: 0, hi: 1, minPart: 0.2 }

/** 沿一個方向，在中段（預設 28%–72%）墨最少的地方切一刀 */
function splitCells(cells: number[], axis: 'h' | 'v', rule: CutRule = STRICT): [number[], number[]] | null {
  const b = cellBounds(cells)
  const horizontal = axis === 'h'
  const start = horizontal ? b.minY : b.minX
  const end = horizontal ? b.maxY : b.maxX
  const span = end - start
  if (span < 16) return null
  const hist = new Uint32Array(span + 1)
  for (const i of cells) hist[(horizontal ? (i / BOX) | 0 : i % BOX) - start]!++
  const a0 = Math.floor(span * rule.lo)
  const a1 = Math.floor(span * rule.hi)
  let best = Math.floor(span / 2)
  let bestV = Infinity
  for (let v = a0; v <= a1; v++) {
    if (hist[v]! < bestV) {
      bestV = hist[v]!
      best = v
    }
  }
  const cut = start + best
  const A: number[] = []
  const B: number[] = []
  for (const i of cells) ((horizontal ? (i / BOX) | 0 : i % BOX) <= cut ? A : B).push(i)
  const minPart = Math.max(80, Math.floor(cells.length * rule.minPart))
  if (A.length < minPart || B.length < minPart) return null
  return [A, B]
}

/**
 * 放寬時（「上」這種一筆連到底、一般切法切不動的字）：
 * 兩個方向都在「墨量對半」的位置附近找墨最少的地方切，取切過最少墨的那一刀。
 */
function looseSplit(cells: number[]): [number[], number[]] | null {
  let best: { parts: [number[], number[]]; cost: number } | null = null
  for (const axis of ['h', 'v'] as const) {
    const b = cellBounds(cells)
    const horizontal = axis === 'h'
    const start = horizontal ? b.minY : b.minX
    const span = (horizontal ? b.maxY : b.maxX) - start
    if (span < 16) continue
    const hist = new Uint32Array(span + 1)
    for (const i of cells) hist[(horizontal ? (i / BOX) | 0 : i % BOX) - start]!++
    let acc = 0
    let median = 0
    for (let v = 0; v <= span; v++) {
      acc += hist[v]!
      if (acc >= cells.length / 2) {
        median = v
        break
      }
    }
    const r = Math.floor(span * 0.12)
    let cut = median
    for (let v = Math.max(0, median - r); v <= Math.min(span, median + r); v++) if (hist[v]! < hist[cut]!) cut = v
    const A: number[] = []
    const B: number[] = []
    for (const i of cells) ((horizontal ? (i / BOX) | 0 : i % BOX) - start <= cut ? A : B).push(i)
    if (Math.min(A.length, B.length) < cells.length * 0.2) continue
    if (!best || hist[cut]! < best.cost) best = { parts: [A, B], cost: hist[cut]! }
  }
  return best?.parts ?? null
}

function sliceGroups(groups: number[][], target: number) {
  const total = groups.reduce((n, g) => n + g.length, 0)
  let guard = 0
  while (groups.length > MAX_PIECES && guard++ < 24) mergeClosest(groups)
  guard = 0
  while (groups.length < target && guard++ < 10) {
    const order = groups.map((_, i) => i).sort((a, b) => groups[b]!.length - groups[a]!.length)
    let done = false
    for (const rule of [STRICT, LOOSE]) {
      for (const i of order) {
        // 放寬時只切夠大的塊，避免把小碎片越切越碎
        if (rule === LOOSE && groups[i]!.length < total * 0.3) continue
        const b = cellBounds(groups[i]!)
        const axis = b.h >= b.w ? 'h' : 'v'
        const parts =
          rule === LOOSE
            ? looseSplit(groups[i]!)
            : (splitCells(groups[i]!, axis, rule) ?? splitCells(groups[i]!, axis === 'h' ? 'v' : 'h', rule))
        if (parts) {
          groups.splice(i, 1, parts[0], parts[1])
          done = true
          break
        }
      }
      if (done) break
    }
    if (!done) break
  }
  return groups
}

function tint(src: HTMLCanvasElement, color: string) {
  const c = document.createElement('canvas')
  c.width = src.width
  c.height = src.height
  const ctx = c.getContext('2d')!
  ctx.drawImage(src, 0, 0)
  ctx.globalCompositeOperation = 'source-in'
  ctx.fillStyle = color
  ctx.fillRect(0, 0, c.width, c.height)
  return c
}

function buildPiece(cells: number[], soft: number[], image: ImageData): ZuziPiece {
  const all = cells.concat(soft)
  let minX = BOX
  let minY = BOX
  let maxX = 0
  let maxY = 0
  for (const i of all) {
    const x = i % BOX
    const y = (i / BOX) | 0
    if (x < minX) minX = x
    if (y < minY) minY = y
    if (x > maxX) maxX = x
    if (y > maxY) maxY = y
  }
  const pw = maxX - minX + 1
  const ph = maxY - minY + 1
  const sprite = document.createElement('canvas')
  sprite.width = pw
  sprite.height = ph
  const ctx = sprite.getContext('2d')!
  const img = ctx.createImageData(pw, ph)
  const src = image.data
  for (const i of all) {
    const di = (((i / BOX) | 0) - minY) * pw * 4 + ((i % BOX) - minX) * 4
    const si = i * 4
    img.data[di] = src[si]!
    img.data[di + 1] = src[si + 1]!
    img.data[di + 2] = src[si + 2]!
    img.data[di + 3] = src[si + 3]!
  }
  ctx.putImageData(img, 0, 0)
  const lx = new Int16Array(cells.length)
  const ly = new Int16Array(cells.length)
  cells.forEach((c, k) => {
    lx[k] = (c % BOX) - minX
    ly[k] = ((c / BOX) | 0) - minY
  })
  return {
    sprite,
    targetX: minX,
    targetY: minY,
    w: pw,
    h: ph,
    lx,
    ly,
    n: cells.length,
    phase: 'idle',
    x: minX,
    y: minY,
    wait: 0,
    spawnY: 0,
    vy: 0,
    age: 0,
  }
}

/** 把一個字切成數塊；字型裡沒有這個字回傳 null */
export function buildChar(ch: string, font: GlyphFont = ZUZI_FONT): ZuziChar | null {
  if (isMissing(ch, font)) return null
  const raster = rasterGlyph(ch, font)
  if (!raster) return null
  const { canvas, image } = raster
  const solid = new Uint8Array(BOX * BOX)
  let refCount = 0
  for (let i = 0; i < BOX * BOX; i++) {
    if (image.data[i * 4 + 3]! >= 128) {
      solid[i] = 1
      refCount++
    }
  }
  if (refCount < 350) return null
  const groups = sliceGroups(labelComponents(solid), AIM_PIECES)
  const label = new Int32Array(BOX * BOX).fill(-1)
  groups.forEach((cells, id) => {
    for (const i of cells) label[i] = id
  })
  // 邊緣半透明像素分給最近的一塊
  const soft: number[][] = groups.map(() => [])
  const data = image.data
  for (let y = 0; y < BOX; y++) {
    for (let x = 0; x < BOX; x++) {
      const i = y * BOX + x
      if (data[i * 4 + 3]! < 24 || label[i] !== -1) continue
      let best = -1
      let bestD = 99
      for (let dy = -2; dy <= 2; dy++) {
        for (let dx = -2; dx <= 2; dx++) {
          if (!dx && !dy) continue
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= BOX || ny >= BOX) continue
          const lab = label[ny * BOX + nx]!
          if (lab < 0) continue
          const d = dx * dx + dy * dy
          if (d < bestD) {
            bestD = d
            best = lab
          }
        }
      }
      if (best >= 0) soft[best]!.push(i)
    }
  }
  const pieces = groups.map((cells, id) => buildPiece(cells, soft[id]!, image))
  // 每局落下順序隨機
  for (let i = pieces.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[pieces[i], pieces[j]] = [pieces[j]!, pieces[i]!]
  }
  const sb = cellBounds(Array.from(solid.keys()).filter((i) => solid[i]))
  return {
    ch,
    canvas,
    ghost: tint(canvas, '#7ef6e0'),
    solid,
    refCount,
    pieces,
    ink: { minX: sb.minX, minY: sb.minY, maxX: sb.maxX, maxY: sb.maxY },
    pi: 0,
    done: false,
    result: null,
  }
}

/* ───────── 比對 ───────── */

/**
 * 判定容許值（px，字框 560）：方塊落在正確筆畫外這麼近的地方也算對。
 * 2026-12-08 使用者覺得太難，從 0 放寬到 8（約字框的 1.4%，肉眼看幾乎是對齊的）。
 */
export const MATCH_TOL = 8

const dilateCache = new WeakMap<ZuziChar, { tol: number; mask: Uint8Array }>()
/** 原字筆畫往外擴 tol px（方形範圍，先橫後直） */
function dilatedSolid(char: ZuziChar, tol: number): Uint8Array {
  if (tol <= 0) return char.solid
  const hit = dilateCache.get(char)
  if (hit && hit.tol === tol) return hit.mask
  const W = BOX
  const tmp = new Uint8Array(W * W)
  for (let y = 0; y < W; y++) {
    // 往右擴
    let last = -Infinity
    for (let x = 0; x < W; x++) {
      if (char.solid[y * W + x]) last = x
      if (x - last <= tol) tmp[y * W + x] = 1
    }
    // 往左擴
    last = Infinity
    for (let x = W - 1; x >= 0; x--) {
      if (char.solid[y * W + x]) last = x
      if (last - x <= tol) tmp[y * W + x] = 1
    }
  }
  const out = new Uint8Array(W * W)
  for (let x = 0; x < W; x++) {
    let last = -Infinity
    for (let y = 0; y < W; y++) {
      if (tmp[y * W + x]) last = y
      if (y - last <= tol) out[y * W + x] = 1
    }
    last = Infinity
    for (let y = W - 1; y >= 0; y--) {
      if (tmp[y * W + x]) last = y
      if (last - y <= tol) out[y * W + x] = 1
    }
  }
  dilateCache.set(char, { tol, mask: out })
  return out
}

export function scoreChar(char: ZuziChar, tol = MATCH_TOL) {
  const ref = dilatedSolid(char, tol)
  const seen = new Uint8Array(BOX * BOX)
  let pCount = 0
  let inter = 0
  for (const p of char.pieces) {
    const dx = Math.round(p.x - p.targetX)
    const dy = Math.round(p.y - p.targetY)
    for (let k = 0; k < p.n; k++) {
      const x = p.targetX + p.lx[k]! + dx
      const y = p.targetY + p.ly[k]! + dy
      if (x < 0 || y < 0 || x >= BOX || y >= BOX) {
        pCount++
        continue
      }
      const i = y * BOX + x
      if (seen[i]) continue
      seen[i] = 1
      pCount++
      if (ref[i]) inter++
    }
  }
  // 容許範圍內都算「對到」：放得夠近時 inter＝pCount，聯集就是原字本身 → 100%
  const union = char.refCount + pCount - inter
  return { inter, union, iou: union ? inter / union : 0 }
}

/** 單塊停住時的評語 */
export function popFor(dx: number, dy: number, auto: boolean): string {
  if (auto) return '太慢了'
  const d = Math.hypot(dx, dy)
  if (d < 5) return 'YBSG'
  if (d < 10) return '完美'
  if (d < 18) return '很好'
  if (d < 32) return '差一點'
  return '歪了'
}

/** 整局吻合度 → 等級 */
export function gradeInfo(score: number): { mark: string; line: string } {
  if (score >= 99) return { mark: 'YBSG', line: '神乎其技' }
  if (score >= 95) return { mark: 'S', line: '原字回來了' }
  if (score >= 88) return { mark: 'A', line: '接得很準' }
  if (score >= 78) return { mark: 'B', line: '看得出是這個字' }
  if (score >= 66) return { mark: 'C', line: '有點歪' }
  if (score >= 52) return { mark: 'D', line: '歪得明顯' }
  return { mark: 'E', line: '扭得很開心' }
}

/** 把玩家放好的塊畫成一張圖（結算比對、進度縮圖用） */
export function renderPlaced(char: ZuziChar, size: number): string {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  const ctx = c.getContext('2d')!
  const scale = size / BOX
  for (const p of char.pieces) {
    if (p.phase !== 'locked') continue
    ctx.drawImage(p.sprite, p.x * scale, p.y * scale, p.w * scale, p.h * scale)
  }
  return c.toDataURL()
}

export function renderOriginal(char: ZuziChar, size: number): string {
  const c = document.createElement('canvas')
  c.width = size
  c.height = size
  c.getContext('2d')!.drawImage(char.canvas, 0, 0, size, size)
  return c.toDataURL()
}

/** 對戰用：複製一份切好的字給另一位玩家（切法、落下順序完全相同，位置各自獨立） */
export function cloneChar(char: ZuziChar): ZuziChar {
  return {
    ...char,
    pieces: char.pieces.map((p) => ({ ...p, phase: 'idle' as const, x: p.targetX, y: p.targetY, label: undefined })),
    pi: 0,
    done: false,
    result: null,
  }
}
