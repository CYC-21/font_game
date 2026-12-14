/**
 * justfont 網路字型載入器（新版 API）。
 *
 * 移植自 小聚 124/webfont/（core/index.js、core/class.js、provider/justfont.js），2026-12-08。
 * 做法一樣：把「字體名稱＋要用到的字」POST 給 go.justfont.com，拿回只含這些字的 woff，
 * 再用瀏覽器的 FontFace 載入。和原版不同的地方：
 * - 不掃描整個頁面：通靈之王直接告訴載入器「哪個字體要哪些字」（題目一開局就知道）。
 * - 字體名稱直接用 justfont 的名稱（原版用 family＋字重名拼，激燃斜體 burnfont_italic 會拼錯）。
 * - 不需要 lodash-es。
 * - 每個字體回傳一個 Promise，題目可以準確等「這個字體真的好了」再開始計時。
 *
 * justfont 只給「已授權網域」字型：會把目前網址（含 port）送去比對，
 * 所以活動網址與本機測試網址都要在 justfont 後台加入允許清單。
 */

const API = 'https://go.justfont.com/jfont/api'

export interface JfRequest {
  /** justfont 的字體名稱，例如 jf-jinxuan-heavy、burnfont_italic */
  name: string
  /** 註冊到瀏覽器的 font-family */
  family: string
  weight: number | string
  style?: 'normal' | 'italic'
  /** 這次要用到的字 */
  text: string
}

interface FaceState {
  req: Omit<JfRequest, 'text'>
  chars: Set<string>
  /** 已經載好的字數（之後要更多字時，整包重抓：新的 FontFace 會蓋掉舊的） */
  syncedSize: number
  face: FontFace | null
  ready: Promise<boolean>
}

/** 去掉落單的 surrogate（半個字），完整的擴充區字（例如 5 碼的台文用字）保留 */
const LONE_SURROGATE = /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/g

function stripBreaks(text: string) {
  return text.replace(/[\r\n]/g, '')
}

export function createJfLoader(projectId: string | number, opts: { timeoutMs?: number; debug?: boolean } = {}) {
  const timeoutMs = opts.timeoutMs ?? 10000
  const fonts = new Map<string, FaceState>()

  /** 加入要用的字；回傳每個字體「載好了沒」的 Promise（true＝成功） */
  async function request(list: JfRequest[]): Promise<{ ok: boolean; ready: Map<string, Promise<boolean>> }> {
    const pending: FaceState[] = []
    for (const r of list) {
      let st = fonts.get(r.name)
      if (!st) {
        st = { req: { name: r.name, family: r.family, weight: r.weight, style: r.style }, chars: new Set(), syncedSize: 0, face: null, ready: Promise.resolve(false) }
        fonts.set(r.name, st)
      }
      for (const ch of stripBreaks(r.text)) st.chars.add(ch)
      if (st.chars.size > st.syncedSize && !pending.includes(st)) pending.push(st)
    }

    const ready = new Map<string, Promise<boolean>>()
    for (const r of list) ready.set(r.name, fonts.get(r.name)!.ready)
    if (!pending.length) return { ok: true, ready }

    const body = pending
      .flatMap((st) => [
        `fn=${encodeURIComponent(st.req.name)}`,
        `fs=${encodeURIComponent([...st.chars].join('').replace(LONE_SURROGATE, ''))}`,
      ])
      .join('&')
    const qs = new URLSearchParams({ o: `${location.protocol}//${location.host}`, p: String(projectId), t: 'woff' })

    let urls: Map<string, string>
    try {
      const ctrl = new AbortController()
      const timer = window.setTimeout(() => ctrl.abort(), timeoutMs)
      const res = await fetch(`${API}?${qs}`, {
        method: 'POST',
        body,
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        signal: ctrl.signal,
      })
      window.clearTimeout(timer)
      if (!res.ok) throw new Error(`HTTP ${res.status}`)
      const data = await res.json()
      if (data.error || data.err) throw new Error(`justfont error: ${data.err ?? data.error}`)
      // justfont 回傳的是 http:// 網址；正式網站是 https，http 字型會被瀏覽器擋（mixed content），一律改 https（實測可用）
      urls = new Map((data.fn as string[]).map((n, i) => [n, (data.fu as string[])[i]!.replace(/^http:\/\//, 'https://')]))
      if (opts.debug) console.info('[jf] 取得字型', [...urls.keys()])
    } catch (e) {
      console.warn('[jf] 字型服務沒有回應或網域未授權：', e)
      return { ok: false, ready }
    }

    const day = new Date().toISOString().slice(0, 10).replace(/-/g, '')
    for (const st of pending) {
      const url = urls.get(st.req.name)
      if (!url) {
        console.warn(`[jf] justfont 沒有回傳字體 ${st.req.name}（名稱錯誤或專案沒有這套字）`)
        continue
      }
      const size = st.chars.size
      const face = new FontFace(st.req.family, `url(${url}${url.includes('?') ? '&' : '?'}v=${day}) format("woff")`, {
        weight: String(st.req.weight),
        style: st.req.style ?? 'normal',
        display: 'swap',
      })
      const p = face
        .load()
        .then(() => {
          // 新的這包含所有字：加進去後把舊的拿掉
          document.fonts.add(face)
          if (st.face) document.fonts.delete(st.face)
          st.face = face
          st.syncedSize = Math.max(st.syncedSize, size)
          return true
        })
        .catch((err) => {
          console.warn(`[jf] 字體 ${st.req.name} 載入失敗`, err)
          return false
        })
      st.ready = p
      ready.set(st.req.name, p)
    }
    return { ok: true, ready }
  }

  /** 某個字體目前的載入狀態（沒要過就是 false） */
  function readyOf(name: string): Promise<boolean> {
    return fonts.get(name)?.ready ?? Promise.resolve(false)
  }

  return { request, readyOf }
}
