/**
 * 手把也能按的確認視窗（取代瀏覽器的 confirm()，那個手把按不到）。
 * const ok = await askConfirm({ text: '確定離開？', ok: '離開', cancel: '繼續玩' })
 */
export interface ConfirmReq {
  id: number
  text: string
  ok: string
  cancel: string
  resolve: (v: boolean) => void
}

const req = shallowRef<ConfirmReq | null>(null)
let seq = 0

export function askConfirm(o: { text: string; ok?: string; cancel?: string }): Promise<boolean> {
  req.value?.resolve(false)
  return new Promise((resolve) => {
    req.value = { id: ++seq, text: o.text, ok: o.ok ?? '確定', cancel: o.cancel ?? '取消', resolve }
  })
}

export function useNavConfirmState() {
  function answer(v: boolean) {
    const r = req.value
    req.value = null
    r?.resolve(v)
    navRefresh()
  }
  return { req, answer }
}
