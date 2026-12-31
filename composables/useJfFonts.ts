import { JF_WEBFONT, jfConfigured } from '~/utils/jfWebfont'
import { createJfLoader, type JfRequest } from '~/utils/jfLoader'
import { ALL_FONTS, familyOf, fontStack, type FkQuestion, type JfFont } from '~/utils/fontkingBank'

/**
 * 載入 justfont 網路字型（通靈之王、工人智慧、分合活字用，其他頁面不會碰到 justfont）。
 *
 * 通靈之王：
 * - 開局時一次把這 10 題要用的「字體＋字」交給 justfont：題目句子，以及作答後選項名稱要換成該字體顯示的字。
 * - 每題開始前等該字體真的載好才計時（ensureFontLoaded）。
 * - 回傳 'active'（成功）、'inactive'（服務沒回應／網域未授權）、'disabled'（還沒填專案編號）。
 */
export type JfStatus = 'active' | 'inactive' | 'disabled'

let loader: ReturnType<typeof createJfLoader> | null = null

/** 每個字體一個 class：.字體id { font-family; font-weight } */
function injectFontRules() {
  if (document.getElementById('jf-font-rules')) return
  const css = ALL_FONTS.map((f) => `.${f.id}{font-family:${fontStack(f)};font-weight:${f.weight};}`).join('\n')
  const style = document.createElement('style')
  style.id = 'jf-font-rules'
  style.textContent = css
  document.head.appendChild(style)
}

function reqOf(f: JfFont, text: string): JfRequest {
  return { name: f.id, family: familyOf(f), weight: f.weight, text }
}

/** 通靈之王、工人智慧共用同一個載入器：同一套字只下載一份 */
function getLoader() {
  return (loader ??= createJfLoader(JF_WEBFONT.projectId, { timeoutMs: JF_WEBFONT.timeoutMs, debug: import.meta.dev }))
}

/**
 * 其他遊戲用：要一套字體的幾個字，等它真的載好（最多 timeoutMs）。
 * 回傳 true＝可以用；false＝沒設定／服務沒回應／逾時（呼叫的人改用備用字型）。
 */
export async function loadJfText(req: JfRequest, timeoutMs = 6000): Promise<boolean> {
  if (!jfConfigured()) return false
  const { ok, ready } = await getLoader().request([req])
  if (!ok) return false
  return (await Promise.race([ready.get(req.name) ?? Promise.resolve(false), wait(timeoutMs).then(() => false)])) === true
}

/** 開局：把這局所有題目用到的字一次要齊 */
export async function loadJfFonts(questions: FkQuestion[]): Promise<JfStatus> {
  injectFontRules()
  if (!jfConfigured()) return 'disabled'
  const list: JfRequest[] = []
  for (const q of questions) {
    list.push(reqOf(q.font, q.phrase))
    for (const o of q.options) list.push(reqOf(o.font, o.name))
  }
  const { ok, ready } = await getLoader().request(list)
  if (!ok) return 'inactive'
  // 第一題的字體先等好（最多 4 秒），其他的在背景繼續載
  const first = questions[0]
  if (first) await Promise.race([ready.get(first.font.id), wait(4000)])
  return 'active'
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/** 等某個字體的某段文字真的可以畫了（最多等 4 秒） */
export async function ensureFontLoaded(f: JfFont, text: string): Promise<void> {
  const jf = loader?.readyOf(f.id)
  if (jf) await Promise.race([jf, wait(4000)])
  if (!document.fonts?.load) return
  await Promise.race([
    document.fonts.load(`${f.weight} 48px "${familyOf(f)}"`, text).then(() => undefined, () => undefined),
    wait(1500),
  ])
}
