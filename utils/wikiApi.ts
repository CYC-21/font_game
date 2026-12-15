/**
 * 文字風景：從中文維基百科抓條目（台灣正體），整理成只剩「可以點的條目連結」的 HTML。
 *
 * - 用 action=parse（variant=zh-tw）抓內文；Wikipedia API 允許跨網域（origin=*）。
 * - 只保留主條目空間的連結，改成 <a data-wiki="標題">（沒有 href，無法另開分頁）。
 * - 檔案、分類、說明頁、外部連結、紅字連結、註腳一律變成不能點的文字。
 */

const API = 'https://zh.wikipedia.org/w/api.php'

export interface WikiPage {
  /** 維基上的正式標題（可能是簡體，用來比對是否抵達） */
  title: string
  /** 台灣正體顯示用標題 */
  display: string
  html: string
}

/** 不是一般條目的命名空間（中英文名稱都擋） */
const NON_ARTICLE = new Set(
  [
    'wikipedia', 'wp', 'help', 'file', 'image', 'category', 'template', 'portal', 'special', 'talk', 'user',
    'mediawiki', 'module', 'draft', 'wikiproject', 'project', 'media', 'timedtext', 'gadget',
    '維基百科', '维基百科', '幫助', '帮助', '檔案', '文件', '分類', '分类', '模板', '主題', '主题', '使用者', '用户', '草稿', '特殊',
  ].map((s) => s.toLowerCase()),
)

function isArticleTitle(title: string): boolean {
  const i = title.indexOf(':')
  if (i <= 0) return true
  const ns = title.slice(0, i).trim().toLowerCase()
  return !NON_ARTICLE.has(ns) && !ns.endsWith(' talk') && !ns.endsWith('talk')
}

/** /wiki/xxx 的 href → 條目標題（解碼、去掉 #段落、底線換空白）；不是條目就回傳 null */
export function hrefToTitle(href: string | null): string | null {
  if (!href || !href.startsWith('/wiki/')) return null
  let t = href.slice(6).split('#')[0]!
  if (!t) return null
  try {
    t = decodeURIComponent(t)
  } catch {
    return null
  }
  t = t.replace(/_/g, ' ').trim()
  return isArticleTitle(t) ? t : null
}

async function call(params: Record<string, string>, signal?: AbortSignal) {
  const qs = new URLSearchParams({ format: 'json', formatversion: '2', origin: '*', ...params })
  // Wikimedia 建議網頁端用 Api-User-Agent 表明身分（不含個人資料）
  const res = await fetch(`${API}?${qs}`, { signal, headers: { 'Api-User-Agent': 'arcade-wordscape/1.0 (browser game)' } })
  if (!res.ok) throw new Error(`維基百科回應 ${res.status}`)
  const data = await res.json()
  if (data.error) throw new Error(data.error.info || '維基百科錯誤')
  return data
}

/** 不要的區塊：編輯鈕、註腳、參考資料、維護模板、座標… */
const DROP = [
  'style',
  'link',
  'script',
  // 維基百科本來就不會輸出這些，保險起見一律拿掉（不讓頁面內容帶進可執行或可送出的東西）
  'iframe',
  'object',
  'embed',
  'form',
  'input',
  'button',
  'textarea',
  'select',
  'noscript',
  'meta',
  'base',
  '.mw-editsection',
  'sup.reference',
  '.reference',
  '.reflist',
  '.references',
  'ol.references',
  '.mw-references-wrap',
  '.mw-cite-backlink',
  '.ambox',
  '.metadata',
  '.mbox-small',
  '#coordinates',
  '.geo-nondefault',
  '.mw-empty-elt',
  '.sistersitebox',
  '.noexcerpt',
  'span.mw-reflink-text',
]

/** 來源清單類段落的標題（開頭符合就整段拿掉） */
export const WIKI_REF_HEADING =
  /^(參考|参考|外部連結|外部链接|外部鏈接|外部連接|外部链结|註釋|注释|註解|注解|注釋|附註|附注|腳註|脚注|注腳|注脚|延伸閱讀|延伸阅读|擴展閱讀|扩展阅读|書目|书目|文獻|文献|資料來源|资料来源|來源|来源|出處|出处|引用)/

/** 整個標題就是這些字時也拿掉（例：「連結」段落放的都是外部網站） */
export const WIKI_REF_HEADING_EXACT = /^(連結|链接|鏈接|相關連結|相关链接|相關鏈接|相關網站|相关网站|官方網站|官方网站|網站|网站)$/

/** 不能點的條目：網際網路檔案館（多半是「頁面存檔備份」的標記，2026-12-06 使用者定不可當路線） */
export const WIKI_BLOCKED = new Set(['互联网档案馆', '網際網路檔案館', '互聯網檔案館', '互联网档案', 'Internet Archive', 'Wayback Machine', '时光机 (互联网档案馆)'])

export function cleanHtml(raw: string): string {
  const doc = new DOMParser().parseFromString(`<div id="root">${raw}</div>`, 'text/html')
  const root = doc.getElementById('root')!
  root.querySelectorAll(DROP.join(',')).forEach((el) => el.remove())
  // 保險：拿掉所有 onclick 之類的事件屬性和 javascript: 網址
  root.querySelectorAll('*').forEach((el) => {
    for (const attr of [...el.attributes]) {
      const name = attr.name.toLowerCase()
      if (name.startsWith('on') || name === 'srcdoc' || (/^(href|src|xlink:href|action|formaction)$/.test(name) && /^\s*javascript:/i.test(attr.value))) {
        el.removeAttribute(attr.name)
      }
    }
  })
  // 參考資料、參考書目、參考文獻、外部連結、註釋這類段落都是來源清單，整段拿掉，連結不算（2026-12-06 使用者定）。
  // 「參見」保留，那是內容。子段落也一起拿掉，直到遇到同級或更高一級的標題。
  const levelOf = (el: Element) => {
    const h = el.matches('h1,h2,h3,h4,h5,h6') ? el : el.querySelector('h1,h2,h3,h4,h5,h6')
    return h ? Number(h.tagName[1]) : 9
  }
  root.querySelectorAll('.mw-heading, h2, h3, h4').forEach((h) => {
    if (!h.isConnected || (h.matches('h2,h3,h4') && h.closest('.mw-heading'))) return
    const text = (h.textContent || '').replace(/\s/g, '')
    if (WIKI_REF_HEADING.test(text) || WIKI_REF_HEADING_EXACT.test(text)) {
      const head = h
      const level = levelOf(head)
      let n = head.nextElementSibling
      while (n && !(n.matches('.mw-heading, h1, h2, h3, h4, h5, h6') && levelOf(n) <= level)) {
        const next = n.nextElementSibling
        // 頁尾的導覽框（navbox）也接在這些段落後面：裡面的連結算數（最短步數也有算進去），要留著
        if (!n.matches('.navbox, .navbox-styles') && !n.querySelector('.navbox')) n.remove()
        n = next
      }
      head.remove()
    }
  })
  // 連結：只留條目連結
  root.querySelectorAll('a').forEach((a) => {
    const title = a.classList.contains('new') ? null : hrefToTitle(a.getAttribute('href'))
    if (title && !WIKI_BLOCKED.has(title)) {
      const link = doc.createElement('a')
      link.setAttribute('data-wiki', title)
      link.setAttribute('role', 'button')
      link.className = 'wl'
      while (a.firstChild) link.appendChild(a.firstChild)
      a.replaceWith(link)
    } else {
      const span = doc.createElement('span')
      span.className = 'dead'
      while (a.firstChild) span.appendChild(a.firstChild)
      a.replaceWith(span)
    }
  })
  // 圖片：補 https、延遲載入
  root.querySelectorAll('img').forEach((img) => {
    const src = img.getAttribute('src')
    if (src?.startsWith('//')) img.setAttribute('src', `https:${src}`)
    const set = img.getAttribute('srcset')
    if (set) img.setAttribute('srcset', set.replace(/(^|,\s*)\/\//g, '$1https://'))
    img.setAttribute('loading', 'lazy')
    // 保留寬高：圖片還沒載入就先佔好位置，捲動定位才不會被晚到的圖片往下推
  })
  insertToc(doc, root)
  return root.innerHTML
}

/** 目錄：照維基百科的樣子放在導言後面；點了只會捲動到段落，不算步數 */
function insertToc(doc: Document, root: HTMLElement) {
  const heads = [...root.querySelectorAll<HTMLElement>('h2[id], h3[id], h4[id]')]
  if (heads.length < 2) return
  const nums = [0, 0, 0]
  const items = heads.map((h) => {
    const level = Number(h.tagName[1]) - 2
    nums[level]! += 1
    for (let i = level + 1; i < nums.length; i++) nums[i] = 0
    const num = nums.slice(0, level + 1).join('.')
    return { level, num, id: h.id, text: (h.textContent || '').trim() }
  })
  const box = doc.createElement('details')
  box.className = 'toc'
  box.open = true
  const sum = doc.createElement('summary')
  sum.textContent = '目錄'
  box.appendChild(sum)
  const ol = doc.createElement('ol')
  for (const it of items) {
    const li = doc.createElement('li')
    li.className = `toc-l${it.level}`
    const a = doc.createElement('a')
    a.className = 'toc-link'
    a.setAttribute('data-anchor', it.id)
    a.setAttribute('role', 'button')
    const n = doc.createElement('span')
    n.className = 'toc-num'
    n.textContent = it.num
    a.append(n, ` ${it.text}`)
    li.appendChild(a)
    ol.appendChild(li)
  }
  box.appendChild(ol)
  const first = heads[0]!
  const anchor = first.parentElement?.classList.contains('mw-heading') ? first.parentElement : first
  anchor.before(box)
}

export async function fetchWikiPage(title: string, signal?: AbortSignal): Promise<WikiPage> {
  const data = await call(
    {
      action: 'parse',
      page: title,
      prop: 'text|displaytitle',
      redirects: '1',
      variant: 'zh-tw',
      disableeditsection: '1',
      disabletoc: '1',
    },
    signal,
  )
  const p = data.parse
  const display = new DOMParser().parseFromString(p.displaytitle || p.title, 'text/html').body.textContent || p.title
  return { title: p.title, display, html: await convertMislabeledHan(cleanHtml(p.text), signal) }
}

/** 本來就會寫漢字的語言：這些標記裡的簡體／日文漢字是刻意的（例：「簡化字：年夜饭」），不轉 */
const HAN_LANGS = new Set(['zh', 'ja', 'ko', 'vi', 'lzh', 'yue', 'wuu', 'hak', 'nan', 'gan', 'cdo', 'cjy', 'hsn', 'cmn', 'za'])
const HAN = /[㐀-鿿]/

/**
 * 維基百科只會把「中文」的部分轉成台灣正體。有些條目把中文句子誤標成別的語言
 * （例：〈報紙〉把一段簡體中文標成中古英語 lang="enm"），那段就沒被轉換。
 * 找出「標成不寫漢字的語言、裡面卻有漢字」的文字，再請維基百科轉一次（多一個請求，只有這種頁面才會發生）。
 * 轉換失敗就維持原樣，不影響遊戲。
 */
async function convertMislabeledHan(html: string, signal?: AbortSignal): Promise<string> {
  const doc = new DOMParser().parseFromString(`<div id="root">${html}</div>`, 'text/html')
  const root = doc.getElementById('root')!
  const nodes: Text[] = []
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT)
  for (let n = walker.nextNode() as Text | null; n; n = walker.nextNode() as Text | null) {
    if (!HAN.test(n.data)) continue
    const lang = n.parentElement?.closest('[lang]')?.getAttribute('lang')
    if (!lang) continue
    if (HAN_LANGS.has(lang.toLowerCase().split('-')[0]!)) continue
    // 含維基語法符號的跳過（送去轉換會被當成語法解讀）
    if (/[<>&|{}[\]'~=_]/.test(n.data)) continue
    nodes.push(n)
  }
  if (!nodes.length) return html
  const batch = nodes.slice(0, 80)
  try {
    const text = batch.map((n, i) => `<span data-i="${i}">${n.data.trim()}</span>`).join('\n')
    const data = await call({ action: 'parse', contentmodel: 'wikitext', text, variant: 'zh-tw', prop: 'text', disablelimitreport: '1' }, signal)
    const out = new DOMParser().parseFromString(data.parse.text, 'text/html')
    out.querySelectorAll<HTMLElement>('span[data-i]').forEach((s) => {
      const n = batch[Number(s.dataset.i)]
      const core = n?.data.trim()
      // 簡轉繁是一字對一字：長度不同代表被維基語法改動過，保險起見不換
      if (n && core && s.textContent && s.textContent.length === core.length) n.data = n.data.replace(core, s.textContent)
    })
  } catch (e) {
    if (signal?.aborted) throw e
    return html
  }
  return root.innerHTML
}

/** 終點的一句話說明（台灣正體） */
export async function fetchWikiIntro(title: string, signal?: AbortSignal): Promise<string> {
  const data = await call(
    {
      action: 'query',
      prop: 'extracts',
      exintro: '1',
      explaintext: '1',
      exsentences: '1',
      titles: title,
      redirects: '1',
      converttitles: '1',
      variant: 'zh-tw',
    },
    signal,
  )
  const text: string = data.query?.pages?.[0]?.extract ?? ''
  return text.replace(/\s+/g, ' ').trim()
}

/* ───────── 終點提示用 ───────── */

export interface GoalInfo {
  /** 正式標題 */
  title: string
  /** 會連到終點的條目（正式標題），含透過重新導向連過去的 */
  linkers: Set<string>
  /** 終點的別名：正式標題、顯示標題、所有重新導向的名稱 */
  aliases: Set<string>
}

/** 開局時抓一次：哪些條目連得到終點、終點有哪些別名 */
export async function fetchGoalInfo(title: string, display: string, signal?: AbortSignal): Promise<GoalInfo> {
  const rd = await call({ action: 'query', titles: title, prop: 'redirects', rdlimit: 'max', rdnamespace: '0' }, signal)
  const redirects: string[] = (rd.query?.pages?.[0]?.redirects ?? []).map((r: { title: string }) => r.title)
  const names = [title, ...redirects]
  const linkers = new Set<string>()
  for (let i = 0; i < names.length; i += 50) {
    let cont: Record<string, string> = {}
    for (;;) {
      const d = await call(
        {
          action: 'query',
          titles: names.slice(i, i + 50).join('|'),
          prop: 'linkshere',
          lhnamespace: '0',
          lhlimit: 'max',
          lhshow: '!redirect',
          ...cont,
        },
        signal,
      )
      for (const p of d.query?.pages ?? []) for (const l of p.linkshere ?? []) linkers.add(l.title)
      if (!d.continue) break
      cont = d.continue
    }
  }
  return { title, linkers, aliases: new Set([title, display, ...redirects]) }
}

/** 把連結上寫的標題換成正式標題（繁簡、重新導向都會處理） */
export async function resolveTitles(titles: string[], signal?: AbortSignal): Promise<Map<string, string>> {
  const out = new Map<string, string>()
  for (let i = 0; i < titles.length; i += 50) {
    const batch = titles.slice(i, i + 50)
    const d = await call({ action: 'query', titles: batch.join('|'), redirects: '1', converttitles: '1' }, signal)
    const q = d.query ?? {}
    const map = (list?: { from: string; to: string }[]) => Object.fromEntries((list ?? []).map((x) => [x.from, x.to]))
    const norm = map(q.normalized)
    const conv = map(q.converted)
    const red = map(q.redirects)
    for (const t of batch) {
      let x = norm[t] ?? t
      x = conv[x] ?? x
      x = red[x] ?? x
      out.set(t, x)
    }
  }
  return out
}
