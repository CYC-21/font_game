/**
 * 選單用的方向鍵／確定（鍵盤；通用版不支援手把）。
 * - 方向鍵或 WASD、Enter／空白＝確定、Esc＝返回。
 * - 疊層：最後註冊的先收到；回傳 false 表示沒處理、交給下一層。
 *   base: true 的放在最底層（全畫面通用的選取）。
 * - 只有真的被處理時才擋掉瀏覽器預設動作（不影響捲動、遊戲按鍵）。
 */
export type NavKey = 'up' | 'down' | 'left' | 'right' | 'ok' | 'back'
type Handler = (k: NavKey) => boolean | void

const stack: Handler[] = []

/** 由上往下問，有人處理就停；回傳有沒有被處理 */
function emit(k: NavKey): boolean {
  for (let i = stack.length - 1; i >= 0; i--) {
    if (stack[i]!(k) !== false) return true
  }
  return false
}

const KEY_CODES: Record<string, NavKey> = {
  ArrowUp: 'up',
  ArrowDown: 'down',
  ArrowLeft: 'left',
  ArrowRight: 'right',
  KeyW: 'up',
  KeyS: 'down',
  KeyA: 'left',
  KeyD: 'right',
  Enter: 'ok',
  NumpadEnter: 'ok',
  Space: 'ok',
  Escape: 'back',
}

function onKey(e: KeyboardEvent) {
  if (!stack.length || e.metaKey || e.ctrlKey || e.altKey || e.defaultPrevented) return
  const t = e.target as HTMLElement | null
  if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.tagName === 'SELECT' || t.isContentEditable)) return
  const k = KEY_CODES[e.code] ?? (e.key === 'Enter' ? 'ok' : e.key === ' ' ? 'ok' : e.key === 'Escape' ? 'back' : null)
  if (!k) return
  if ((k === 'ok' || k === 'back') && e.repeat) return
  if (emit(k)) e.preventDefault()
}

export function usePadNav(handler: Handler, opts: { base?: boolean } = {}) {
  onMounted(() => {
    if (opts.base) stack.unshift(handler)
    else stack.push(handler)
    if (stack.length === 1) window.addEventListener('keydown', onKey)
  })
  onBeforeUnmount(() => {
    const i = stack.lastIndexOf(handler)
    if (i >= 0) stack.splice(i, 1)
    if (!stack.length) window.removeEventListener('keydown', onKey)
  })
}
