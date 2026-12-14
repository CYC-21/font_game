/**
 * 全螢幕（整頁）。2026-12-09 使用者要求。
 * - 瀏覽器規定要在「點擊或按鍵」當下才能進全螢幕，手把按鍵不算。
 * - Safari 16.4 以前只有 webkit 前綴版本，這裡一併處理。
 * - 在全螢幕裡按 Esc，瀏覽器會先退出全螢幕（這是瀏覽器規定，網頁擋不掉）。
 */
type WebkitDoc = Document & { webkitFullscreenElement?: Element | null; webkitExitFullscreen?: () => void }
type WebkitEl = HTMLElement & { webkitRequestFullscreen?: () => void }

export function isFullscreen(): boolean {
  const d = document as WebkitDoc
  return !!(d.fullscreenElement ?? d.webkitFullscreenElement)
}

export function fullscreenSupported(): boolean {
  const el = document.documentElement as WebkitEl
  return !!(el.requestFullscreen || el.webkitRequestFullscreen)
}

export function toggleFullscreen() {
  const d = document as WebkitDoc
  try {
    if (isFullscreen()) {
      if (d.exitFullscreen) void d.exitFullscreen().catch(() => {})
      else d.webkitExitFullscreen?.()
      return
    }
    const el = document.documentElement as WebkitEl
    if (el.requestFullscreen) void el.requestFullscreen().catch(() => {})
    else el.webkitRequestFullscreen?.()
  } catch {}
}
