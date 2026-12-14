import { nextTick } from 'vue'
import type { NavKey } from '~/composables/usePadNav'

/**
 * 全畫面通用的鍵盤選取（電腦用；手機觸控時不顯示選框）。
 *
 * 不用每頁寫：按鈕、連結、<summary>、[data-nav] 都自動成為可選的東西，
 * 方向鍵依「畫面上的實際位置」找最近的一個（翻轉的盤面也照樣對）。
 *
 * 頁面用屬性控制：
 * - data-nav           ：一定可選（即使是 disabled 的按鈕，例如還不能翻的牌）
 * - data-nav-default   ：進到這個畫面時先選這個
 * - data-nav-scope     ：只在這一塊裡面選（結算畫面、確認視窗、牌桌）；最後一個看得到的為準
 * - data-nav-lock      ：遊戲進行中，方向鍵與確定鍵留給遊戲（只剩「返回」有用）
 * - data-nav-back      ：按手把「選單」鍵或 Esc 時按下它（例如「✕ 離開」）
 * - data-nav-skip      ：不要選到這裡面的東西
 * - data-nav-wait      ：有它在畫面上時按鍵全部不算（結算動畫播放中、「下一組」還鎖著）
 *
 * 目前選到的元素會加上 data-nav-on 屬性（用屬性不用 class，Vue 重畫 class 時才不會被洗掉）。
 */

const SEL = '[data-nav], a[href], button, summary, [role="button"]'
let cur: HTMLElement | null = null
/** 觸控裝置在按過鍵盤之前不顯示選框（選框是給鍵盤用的） */
let keysUsed = false
const touchFirst = () =>
  typeof window !== 'undefined' && window.matchMedia('(hover: none), (pointer: coarse)').matches

function visible(el: Element) {
  if (!el.getClientRects().length) return false
  return getComputedStyle(el).visibility !== 'hidden'
}

function usable(el: HTMLElement) {
  if (el.closest('[data-nav-skip], [aria-hidden="true"]')) return false
  if (!el.hasAttribute('data-nav') && (el as HTMLButtonElement).disabled) return false
  return visible(el)
}

function context(): { root: HTMLElement | null; locked: boolean } {
  const scopes = document.querySelectorAll<HTMLElement>('[data-nav-scope]')
  for (let i = scopes.length - 1; i >= 0; i--) if (visible(scopes[i]!)) return { root: scopes[i]!, locked: false }
  if (document.querySelector('[data-nav-lock]')) return { root: null, locked: true }
  return { root: document.getElementById('__nuxt') ?? document.body, locked: false }
}

const list = (root: ParentNode) => [...root.querySelectorAll<HTMLElement>(SEL)].filter(usable)

function mark(el: HTMLElement | null, scroll = true) {
  if (cur && cur !== el) cur.removeAttribute('data-nav-on')
  cur = el
  if (!el) return
  el.setAttribute('data-nav-on', '')
  // 讓鍵盤 Enter／空白不會又去按到「之前用滑鼠點過、還在 focus」的按鈕
  const a = document.activeElement as HTMLElement | null
  if (a && a !== document.body && a !== el && !/^(INPUT|TEXTAREA|SELECT)$/.test(a.tagName)) a.blur()
  if (scroll) el.scrollIntoView({ block: 'nearest', inline: 'nearest' })
}

function pickDefault(root: ParentNode, items: HTMLElement[]) {
  return [...root.querySelectorAll<HTMLElement>('[data-nav-default]')].find(usable) ?? items[0] ?? null
}

const isValid = (root: HTMLElement, items: HTMLElement[]) => !!cur && cur.isConnected && root.contains(cur) && items.includes(cur)

type Dir = 'up' | 'down' | 'left' | 'right'
function nearest(dir: Dir, items: HTMLElement[]): HTMLElement | null {
  const a = cur!.getBoundingClientRect()
  const acx = a.left + a.width / 2
  const acy = a.top + a.height / 2
  let best: HTMLElement | null = null
  let bestScore = Infinity
  for (const el of items) {
    if (el === cur) continue
    const b = el.getBoundingClientRect()
    const bcx = b.left + b.width / 2
    const bcy = b.top + b.height / 2
    let main: number
    let gap: number
    let off: number
    if (dir === 'down' || dir === 'up') {
      const ok = dir === 'down' ? bcy > acy + 2 && b.top > a.top + 1 : bcy < acy - 2 && b.bottom < a.bottom - 1
      if (!ok) continue
      main = Math.max(0, dir === 'down' ? b.top - a.bottom : a.top - b.bottom)
      gap = Math.max(0, Math.max(a.left, b.left) - Math.min(a.right, b.right))
      off = Math.abs(bcx - acx)
    } else {
      const ok = dir === 'right' ? bcx > acx + 2 && b.left > a.left + 1 : bcx < acx - 2 && b.right < a.right - 1
      if (!ok) continue
      main = Math.max(0, dir === 'right' ? b.left - a.right : a.left - b.right)
      gap = Math.max(0, Math.max(a.top, b.top) - Math.min(a.bottom, b.bottom))
      off = Math.abs(bcy - acy)
    }
    const score = main + gap * 3 + off * 0.1
    if (score < bestScore) {
      bestScore = score
      best = el
    }
  }
  return best
}

function handle(k: NavKey): boolean {
  keysUsed = true
  // 結算動畫播放中／「下一組」還鎖著：按鍵全部吃掉、不做事（避免一直按確定直接跳走）
  if (document.querySelector('[data-nav-wait]')) {
    mark(null)
    return true
  }
  const { root, locked } = context()
  if (k === 'back') {
    // 先找目前區塊裡的（例如確認視窗的「取消」），沒有再找整頁的（例如「✕ 離開」）
    const find = (r: ParentNode) => [...r.querySelectorAll<HTMLElement>('[data-nav-back]')].find(usable)
    const el = (root && find(root)) || find(document)
    if (!el) return false
    el.click()
    return true
  }
  if (locked || !root) return false
  const items = list(root)
  if (!items.length) return false
  if (!isValid(root, items)) {
    // 還沒選任何東西：第一下只亮起預設的那一個，不會誤按
    mark(pickDefault(root, items))
    useGameFx().sfx('select')
    return true
  }
  if (k === 'ok') {
    const el = cur!
    if ((el as HTMLButtonElement).disabled) useGameFx().sfx('bad')
    else el.click()
    return true
  }
  const next = nearest(k, items)
  if (next) {
    mark(next)
    useGameFx().sfx('select')
  }
  return true
}

/** 重新整理目前選到的：不在畫面上了就改選預設的（換畫面、開結算、開確認視窗時呼叫） */
export function navRefresh() {
  if (typeof document === 'undefined') return
  void nextTick(() =>
    requestAnimationFrame(() => {
      const { root, locked } = context()
      if (locked || !root || document.querySelector('[data-nav-wait]')) return mark(null)
      if (!keysUsed && touchFirst()) return mark(null)
      const items = list(root)
      if (!isValid(root, items)) mark(pickDefault(root, items))
    }),
  )
}

/** 直接選某個元素（例如選完 1P 代號，自動跳到 2P） */
export function navFocus(target: string | HTMLElement) {
  if (typeof document === 'undefined') return
  void nextTick(() => {
    const el = typeof target === 'string' ? document.querySelector<HTMLElement>(target) : target
    if (el && usable(el)) mark(el)
  })
}

/** 給 app.vue 的 <ScreenNav /> 用：裝上最底層的選取 */
export function useScreenNavRoot() {
  usePadNav(handle, { base: true })
  const route = useRoute()
  watch(() => route.fullPath, navRefresh)
  /** 滑鼠點了什麼，選取框就跟到那裡（不捲動） */
  function onPointer(e: PointerEvent) {
    // 手機觸控：不顯示選框（選框是給鍵盤用的）
    if (e.pointerType !== 'mouse') return mark(null, false)
    const el = (e.target as HTMLElement | null)?.closest?.<HTMLElement>(SEL)
    if (el && usable(el)) mark(el, false)
  }
  onMounted(() => {
    navRefresh()
    window.addEventListener('pointerdown', onPointer, true)
  })
  onBeforeUnmount(() => window.removeEventListener('pointerdown', onPointer, true))
}
