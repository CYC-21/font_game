import type { HuoziSet } from '~/utils/huoziBank'

/**
 * 分合活字：把字切成「部件」和「剩下的字」。
 *
 * 1. 用題目的字型把字畫到點陣。
 * 2. 互相連在一起的像素算同一塊；整塊都在題庫量好的範圍（box）裡，就是部件。
 * 3. 邊緣半透明的像素跟著旁邊那一塊走，邊緣才平滑。
 */

/** 點陣大小（畫面上最大約 230 CSS px，兩倍螢幕也夠清楚） */
const S = 600
/** 字級、基線的位置（字框的比例）；題庫的 box 是用這個位置量的，改了要重量 */
const EM = 0.864
const BASE = 0.83
const SOLID = 110

/** 剩下的字：深藍；部件：淺藍（同實體教具的配色） */
const REST: RGB = [63, 72, 160]
const PART: RGB = [74, 165, 215]
type RGB = [number, number, number]

export interface HuoziChar {
  ch: string
  /** 缺了部件的字（整個字框） */
  rest: string
  /** 完整的字，部件是淺藍色（整個字框） */
  full: string
  /** 部件（裁到剛好） */
  part: string
  /** 部件的寬、高與中心位置（字框的 0–1） */
  w: number
  h: number
  cx: number
  cy: number
}

function draw(ch: string, family: string, weight: number): ImageData {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d', { willReadFrequently: true })!
  ctx.font = `${weight} ${S * EM}px "${family}"`
  ctx.textAlign = 'center'
  ctx.textBaseline = 'alphabetic'
  ctx.fillText(ch, S / 2, S * BASE)
  return ctx.getImageData(0, 0, S, S)
}

/** 每個像素屬於誰：0＝空白、1＝部件、2＝剩下的字 */
function classify(img: ImageData, box: [number, number, number, number]): Uint8Array {
  const alpha = (i: number) => img.data[i * 4 + 3]!
  const [bx0, by0, bx1, by1] = box.map((v) => (v / 1000) * S) as [number, number, number, number]
  const out = new Uint8Array(S * S)
  for (let i = 0; i < S * S; i++) {
    if (out[i] || alpha(i) < SOLID) continue
    const cells = [i]
    out[i] = 2
    let inside = true
    for (let k = 0; k < cells.length; k++) {
      const p = cells[k]!
      const x = p % S
      const y = (p / S) | 0
      if (x < bx0 || x > bx1 || y < by0 || y > by1) inside = false
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          const nx = x + dx
          const ny = y + dy
          if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue
          const n = ny * S + nx
          if (!out[n] && alpha(n) >= SOLID) {
            out[n] = 2
            cells.push(n)
          }
        }
      }
    }
    if (inside) for (const p of cells) out[p] = 1
  }
  // 半透明邊緣：跟最近的那一塊
  const edge: [number, number][] = []
  for (let i = 0; i < S * S; i++) {
    if (out[i] || !alpha(i)) continue
    const x = i % S
    const y = (i / S) | 0
    let who = 0
    let best = 99
    for (let dy = -2; dy <= 2; dy++) {
      for (let dx = -2; dx <= 2; dx++) {
        const nx = x + dx
        const ny = y + dy
        if (nx < 0 || ny < 0 || nx >= S || ny >= S) continue
        const v = out[ny * S + nx]!
        const d = dx * dx + dy * dy
        if (v && d < best) {
          best = d
          who = v
        }
      }
    }
    if (who) edge.push([i, who])
  }
  for (const [i, who] of edge) out[i] = who
  return out
}

function paint(img: ImageData, own: Uint8Array, color: (who: number) => RGB | null) {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  const o = ctx.createImageData(S, S)
  for (let i = 0; i < S * S; i++) {
    const rgb = own[i] ? color(own[i]!) : null
    if (rgb) o.data.set([...rgb, img.data[i * 4 + 3]!], i * 4)
  }
  ctx.putImageData(o, 0, 0)
  return c
}

function cutChar(ch: string, box: [number, number, number, number], family: string, weight: number): HuoziChar | null {
  const img = draw(ch, family, weight)
  const own = classify(img, box)
  let x0 = S
  let y0 = S
  let x1 = -1
  let y1 = -1
  let rest = 0
  for (let i = 0; i < S * S; i++) {
    if (own[i] === 2) rest++
    if (own[i] !== 1) continue
    const x = i % S
    const y = (i / S) | 0
    if (x < x0) x0 = x
    if (x > x1) x1 = x
    if (y < y0) y0 = y
    if (y > y1) y1 = y
  }
  // 切不出來（字型換了版本、拿到的不是這套字）：這組不能玩
  if (x1 < 0 || !rest) return null
  const w = x1 - x0 + 1
  const h = y1 - y0 + 1
  const crop = document.createElement('canvas')
  crop.width = w
  crop.height = h
  crop.getContext('2d')!.drawImage(paint(img, own, (o) => (o === 1 ? PART : null)), -x0, -y0)
  return {
    ch,
    rest: paint(img, own, (o) => (o === 2 ? REST : null)).toDataURL(),
    full: paint(img, own, (o) => (o === 1 ? PART : REST)).toDataURL(),
    part: crop.toDataURL(),
    w: w / S,
    h: h / S,
    cx: (x0 + w / 2) / S,
    cy: (y0 + h / 2) / S,
  }
}

/** 切一整組；有任何一個字切不出來就回傳 null。字型要先載好 */
export function cutHuoziSet(set: HuoziSet): HuoziChar[] | null {
  const list = set.chars.map((c) => cutChar(c.ch, c.box, set.font.family, set.font.weight))
  return list.every((c) => c !== null) ? (list as HuoziChar[]) : null
}

/** 五個部件對齊中心疊在一起（結算畫面、成績圖） */
export async function stackParts(chars: HuoziChar[]): Promise<string> {
  const c = document.createElement('canvas')
  c.width = c.height = S
  const ctx = c.getContext('2d')!
  ctx.globalAlpha = 0.32
  for (const it of chars) {
    const img = new Image()
    img.src = it.part
    await img.decode()
    ctx.drawImage(img, (S - it.w * S) / 2, (S - it.h * S) / 2)
  }
  return c.toDataURL()
}
