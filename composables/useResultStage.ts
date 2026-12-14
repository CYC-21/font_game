/**
 * 結算畫面的節奏（所有遊戲共用，2026-12-08）：
 * 1. 遊戲結束 → 先在遊戲畫面上播完慶祝大字（FINISH／WIN／TIME UP…），這段期間按鍵都不算。
 * 2. 大字播完才打開結算面板；有新紀錄就在面板上蓋「NEW RECORD」章＋彩帶（不再另外蓋一條大字擋住成績）。
 * 3. 面板打開後「再玩一次」先鎖幾秒（連點的人也看得到成績），解鎖後才自動選到它。
 * （通用版不會自動跳走。）
 */
export function useResultStage(o: {
  over: () => boolean
  /** 有新紀錄時回傳要顯示的副標（例如「820 分」），沒有就回傳 null */
  record?: () => string | null
  lockSec?: number
}) {
  const fx = useGameFx()
  const show = ref(false)
  const recordOn = ref(false)
  const lockLeft = ref(0)
  let timers: number[] = []
  let poll = 0
  let tick = 0

  function clear() {
    timers.forEach((t) => window.clearTimeout(t))
    timers = []
    window.clearInterval(poll)
    window.clearInterval(tick)
    poll = tick = 0
  }

  /** 等慶祝大字播完（畫面上沒有大字、而且安靜 350ms），最多等 7 秒 */
  function waitQuiet() {
    const t0 = Date.now()
    let quietSince = 0
    poll = window.setInterval(() => {
      const now = Date.now()
      if (fx.state.big) quietSince = 0
      else if (!quietSince) quietSince = now
      if ((now - t0 > 600 && quietSince && now - quietSince >= 350) || now - t0 > 7000) {
        window.clearInterval(poll)
        poll = 0
        open()
      }
    }, 100)
  }

  function open() {
    show.value = true
    const rec = o.record?.() ?? null
    // 通用版：鎖短一點（2026-12-14 以順暢優先）
    lockLeft.value = o.lockSec ?? 1
    if (rec)
      timers.push(
        window.setTimeout(() => {
          recordOn.value = true
          fx.newRecord(rec, { inline: true })
        }, 450),
      )
    navRefresh()
    tick = window.setInterval(() => {
      lockLeft.value -= 1
      if (lockLeft.value <= 0) {
        window.clearInterval(tick)
        tick = 0
        navRefresh()
      }
    }, 1000)
  }

  watch(o.over, (v) => {
    clear()
    show.value = false
    recordOn.value = false
    lockLeft.value = 0
    if (v) waitQuiet()
  })
  onBeforeUnmount(clear)

  return { show, recordOn, lockLeft }
}
