import { JF_WEBFONT, jfConfigured } from '~/utils/jfWebfont'
import { createJfLoader, type JfRequest } from '~/utils/jfLoader'

/**
 * 載入 justfont 網路字型（通用版只有工人智慧用）。
 * 通靈之王用的批次載入（loadJfFonts、ensureFontLoaded）留在活動版。
 */

let loader: ReturnType<typeof createJfLoader> | null = null

function getLoader() {
  return (loader ??= createJfLoader(JF_WEBFONT.projectId, { timeoutMs: JF_WEBFONT.timeoutMs, debug: import.meta.dev }))
}

const wait = (ms: number) => new Promise<void>((r) => window.setTimeout(r, ms))

/**
 * 要一套字體的幾個字，等它真的載好（最多 timeoutMs）。
 * 回傳 true＝可以用；false＝沒設定／服務沒回應／逾時（呼叫的人改用備用字型）。
 */
export async function loadJfText(req: JfRequest, timeoutMs = 6000): Promise<boolean> {
  if (!jfConfigured()) return false
  const { ok, ready } = await getLoader().request([req])
  if (!ok) return false
  return (await Promise.race([ready.get(req.name) ?? Promise.resolve(false), wait(timeoutMs).then(() => false)])) === true
}
