/**
 * v-no-orphan：長段落的最後一行不要只剩一兩個字（遊戲規則用，2026-12-23）。
 *
 * 長句要排滿整行，不能用 text-wrap: balance（會提早斷行、右邊空一大塊）；
 * pretty 又擋不住中文的孤字。所以把每個 <li> 最後 KEEP 個字用「不可換行」的隱形字元（U+2060）黏在一起，
 * 要換行就整組一起換。直接改文字節點：Vue 之後更新文字會整段換掉，updated 時再黏一次。
 */
const WJ = '\u2060'
const KEEP = 5

function glue(li: Element) {
  const walker = document.createTreeWalker(li, NodeFilter.SHOW_TEXT)
  const nodes: Text[] = []
  while (walker.nextNode()) nodes.push(walker.currentNode as Text)
  let left = KEEP
  for (const n of nodes.reverse()) {
    const chars = [...n.data.replaceAll(WJ, '')]
    let end = chars.length
    // 結尾的空白不算
    if (left === KEEP) while (end > 0 && /\s/.test(chars[end - 1]!)) end--
    const from = Math.max(0, end - left)
    left -= end - from
    // 這段文字太短、還要往前黏（例如結尾是 <b>）：開頭也加一個
    const joint = from === 0 && end > 0 && left > 0 ? WJ : ''
    const text = chars.slice(0, from).join('') + joint + chars.slice(from, end).join(WJ) + chars.slice(end).join('')
    if (n.data !== text) n.data = text
  }
}

const run = (el: HTMLElement) => el.querySelectorAll('li').forEach(glue)

export default defineNuxtPlugin((nuxt) => {
  nuxt.vueApp.directive('no-orphan', { mounted: run, updated: run })
})
