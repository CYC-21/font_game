import { getWikiLevel, wikiPoints, type WikiLevelId } from '~/utils/scoring'
import { fetchGoalInfo, fetchWikiIntro, fetchWikiPage, resolveTitles, type GoalInfo, type WikiPage } from '~/utils/wikiApi'
import { pickWikiPair, type WikiPair } from '~/utils/wikiBank'

/**
 * 文字風景：限時內只點條目連結，從起點走到終點。時間上限、題目範圍依難度（utils/scoring.ts 的 WIKI_LEVELS）。
 * - 每點一次連結、每按一次「上一頁」都算一步。
 * - 等維基頁面載入的時間不算進計時（網路慢不扣玩家的時間）。
 * - 通用版：沒有後端，成績只記成這台裝置的最佳紀錄（頁面那邊處理）。
 */

export type WikiPhase = 'idle' | 'ready' | 'play' | 'over'

export interface WikiStep {
  display: string
  /** 維基上的正式標題（結算時連回原條目） */
  title: string
  back: boolean
}

/** 開場倒數秒數 */
export const WIKI_COUNTDOWN = 3

export function useWikiGame(level: Ref<WikiLevelId>) {
  const rule = computed(() => getWikiLevel(level.value))
  const phase = ref<WikiPhase>('idle')
  const pair = ref<WikiPair | null>(null)
  const intro = ref('')
  const page = ref<WikiPage | null>(null)
  const loading = ref(false)
  const loadError = ref('')
  const countdown = ref(0)
  /** 走過的路（含上一頁），結算時顯示 */
  const path = ref<WikiStep[]>([])
  const steps = ref(0)
  const backs = ref(0)
  /** 已用秒數（不含載入時間） */
  const elapsed = ref(0)
  const completed = ref(false)
  const gaveUp = ref(false)
  const points = ref(0)
  const startedAt = ref(0)
  const endedAt = ref(0)
  /** 這一頁上「通往終點」的連結（data-wiki 的值）；有值就顯示提示 */
  const hintTargets = ref<string[]>([])

  /** 上一頁用的堆疊（正式標題） */
  let stack: string[] = []
  const cache = new Map<string, WikiPage>()
  let tick = 0
  let lastTick = 0
  let cdTimer = 0
  let goalInfo: GoalInfo | null = null
  let goalCtrl: AbortController | null = null
  /** 每頁算過的提示結果（上一頁回來不用重算） */
  const hintCache = new Map<string, string[]>()

  const timeLeft = computed(() => Math.max(0, rule.value.limitSec - elapsed.value))
  const canBack = computed(() => phase.value === 'play' && !loading.value && stack.length > 1)

  /* ───────── 音效・特效（共用） ───────── */
  const fx = useGameFx()
  const tone = (freq: number, dur: number, vol = 0.04) => fx.tone(freq, dur, 'square', vol)
  let warnedSec = -1

  /* ───────── 載入頁面 ───────── */
  /**
   * 同一頁同時只抓一次：滑鼠停在連結上就先「預先載入」，真的點下去時直接接手那個請求。
   * 預先載入最多同時 3 個，超過就取消最早的（避免滑鼠掃過整頁時一直打維基）。
   */
  const inflight = new Map<string, { p: Promise<WikiPage>; ctrl: AbortController; prefetch: boolean }>()
  const PREFETCH_MAX = 3

  function request(title: string, prefetch: boolean): Promise<WikiPage> {
    const hit = cache.get(title)
    if (hit) return Promise.resolve(hit)
    const running = inflight.get(title)
    if (running) {
      if (!prefetch) running.prefetch = false
      return running.p
    }
    const c = new AbortController()
    const p = (async () => {
      let lastErr: unknown
      // 偶爾網路抖一下：自動重試一次
      for (let i = 0; i < 2; i++) {
        try {
          const page = await fetchWikiPage(title, c.signal)
          cache.set(title, page)
          cache.set(page.title, page)
          return page
        } catch (e) {
          if ((e as Error).name === 'AbortError') throw e
          lastErr = e
        }
      }
      throw lastErr
    })()
    const entry = { p, ctrl: c, prefetch }
    inflight.set(title, entry)
    void p.catch(() => {}).finally(() => {
      if (inflight.get(title) === entry) inflight.delete(title)
    })
    if (prefetch) {
      const pre = [...inflight.entries()].filter(([, v]) => v.prefetch)
      while (pre.length > PREFETCH_MAX) {
        const [k, v] = pre.shift()!
        v.ctrl.abort()
        inflight.delete(k)
      }
    }
    return p
  }

  function load(title: string) {
    return request(title, false)
  }

  /** 滑鼠停在連結上：先在背景抓那一頁 */
  function prefetch(title: string) {
    if (phase.value !== 'play' || cache.has(title) || isGoalLink(title)) return
    void request(title, true).catch(() => {})
  }

  function abortAll() {
    for (const v of inflight.values()) v.ctrl.abort()
    inflight.clear()
  }

  /** 已知通往終點的連結（別名或提示找到的）：點了直接過關，不用等載入 */
  function isGoalLink(title: string) {
    return !!goalInfo && (goalInfo.aliases.has(title) || hintTargets.value.includes(title))
  }

  /* ───────── 提示：這一頁有沒有通往終點的連結 ───────── */
  async function checkHint(p: WikiPage) {
    hintTargets.value = []
    const info = goalInfo
    if (!info || phase.value === 'over' || !info.linkers.has(p.title)) return
    let found = hintCache.get(p.title)
    if (!found) {
      const doc = new DOMParser().parseFromString(p.html, 'text/html')
      const titles = [...new Set([...doc.querySelectorAll<HTMLElement>('a[data-wiki]')].map((a) => a.dataset.wiki!))]
      found = titles.filter((t) => info.aliases.has(t))
      if (!found.length) {
        // 連結寫的是別的寫法（繁簡、別名）：請維基幫忙換成正式標題再比對
        try {
          const map = await resolveTitles(titles, goalCtrl?.signal)
          found = titles.filter((t) => map.get(t) === info.title)
        } catch {
          return
        }
      }
      hintCache.set(p.title, found)
    }
    if (page.value?.title !== p.title || phase.value === 'over' || !found.length) return
    hintTargets.value = found
    fx.sfx('great')
    fx.pop('終點就在這頁！', { x: window.innerWidth / 2, y: window.innerHeight * 0.3 }, { tone: 'great', size: 34 })
  }

  function isGoal(p: WikiPage) {
    const g = pair.value!
    return p.title === g.endTitle || p.display === g.end || p.title === g.end
  }

  /* ───────── 流程 ───────── */
  async function start() {
    stop()
    pair.value = pickWikiPair(level.value)
    intro.value = ''
    page.value = null
    path.value = []
    steps.value = 0
    backs.value = 0
    elapsed.value = 0
    completed.value = false
    gaveUp.value = false
    points.value = 0
    loadError.value = ''
    stack = []
    hintTargets.value = []
    hintCache.clear()
    goalInfo = null
    goalCtrl = new AbortController()
    phase.value = 'ready'
    void fetchWikiIntro(pair.value.endTitle)
      .then((t) => (intro.value = t))
      .catch(() => {})
    const goalPair = pair.value
    void fetchGoalInfo(goalPair.endTitle, goalPair.end, goalCtrl.signal)
      .then((info) => {
        if (pair.value !== goalPair) return
        goalInfo = info
        if (page.value) void checkHint(page.value)
      })
      .catch(() => {})
    await prepare()
  }

  /** 先把起點頁載好，再倒數開始 */
  async function prepare() {
    const g = pair.value!
    loadError.value = ''
    loading.value = true
    try {
      const p = await load(g.startTitle)
      if (phase.value !== 'ready') return
      page.value = p
      stack = [p.title]
      path.value = [{ display: g.start, title: p.title, back: false }]
      loading.value = false
      void checkHint(p)
      countdown.value = WIKI_COUNTDOWN
      fx.sfx('count')
      cdTimer = window.setInterval(() => {
        countdown.value -= 1
        if (countdown.value > 0) fx.sfx('count')
        else {
          window.clearInterval(cdTimer)
          begin()
        }
      }, 1000)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      loading.value = false
      loadError.value = `起點頁面載入失敗：${(e as Error).message}`
    }
  }

  function begin() {
    fx.sfx('go')
    warnedSec = -1
    phase.value = 'play'
    startedAt.value = Date.now()
    lastTick = performance.now()
    const loop = (now: number) => {
      const dt = (now - lastTick) / 1000
      lastTick = now
      if (phase.value !== 'play') return
      if (!loading.value) elapsed.value = Math.min(rule.value.limitSec, elapsed.value + dt)
      if (elapsed.value >= rule.value.limitSec) return finish(false)
      // 剩 30 秒提醒、最後 10 秒每秒嗶一聲
      const left = Math.ceil(rule.value.limitSec - elapsed.value)
      if (left !== warnedSec && (left === 30 || left <= 10)) {
        warnedSec = left
        fx.sfx('warn')
        if (left === 30) fx.pop('剩 30 秒！', { x: window.innerWidth / 2, y: window.innerHeight * 0.3 }, { tone: 'bad', size: 34 })
      }
      tick = requestAnimationFrame(loop)
    }
    tick = requestAnimationFrame(loop)
  }

  /** 點了內文裡的連結 */
  async function go(title: string) {
    if (phase.value !== 'play' || loading.value) return
    if (isGoalLink(title)) {
      steps.value += 1
      path.value.push({ display: pair.value!.end, title: pair.value!.endTitle, back: false })
      finish(true)
      return
    }
    steps.value += 1
    loading.value = true
    loadError.value = ''
    tone(523, 0.04, 0.03)
    try {
      const p = await load(title)
      if (phase.value !== 'play') return
      page.value = p
      stack.push(p.title)
      path.value.push({ display: p.display, title: p.title, back: false })
      loading.value = false
      if (isGoal(p)) finish(true)
      else void checkHint(p)
    } catch (e) {
      if ((e as Error).name === 'AbortError') return
      // 沒載到不算步數
      steps.value -= 1
      loading.value = false
      loadError.value = `「${title}」載入失敗，請再點一次`
    }
  }

  /** 上一頁（也算一步） */
  function back() {
    if (!canBack.value) return
    stack.pop()
    const p = cache.get(stack[stack.length - 1]!)
    if (!p) return
    steps.value += 1
    backs.value += 1
    page.value = p
    path.value.push({ display: p.display, title: p.title, back: true })
    loadError.value = ''
    tone(330, 0.05, 0.03)
    void checkHint(p)
  }

  function giveUp() {
    if (phase.value !== 'play') return
    gaveUp.value = true
    finish(false)
  }

  function finish(ok: boolean) {
    if (phase.value !== 'play') return
    cancelAnimationFrame(tick)
    abortAll()
    loading.value = false
    hintTargets.value = []
    phase.value = 'over'
    completed.value = ok
    endedAt.value = Date.now()
    const g = pair.value!
    const seconds = Math.round(elapsed.value * 10) / 10
    points.value = wikiPoints({ completed: ok, seconds, steps: steps.value, shortest: g.shortest })
    if (ok) {
      const sub = `${steps.value} 步・${points.value} 分`
      if (steps.value <= g.shortest) {
        // 走出最短路徑＝YBSG
        fx.ybsg(null, `最短路徑 ${steps.value} 步`)
        window.setTimeout(() => fx.celebrate('GOAL!', { sub }), 900)
      } else fx.celebrate('GOAL!', { sub })
    } else if (gaveUp.value) fx.sfx('lose')
    else fx.timeUp('沒走到終點')

  }

  function stop() {
    cancelAnimationFrame(tick)
    window.clearInterval(cdTimer)
    abortAll()
    goalCtrl?.abort()
    loading.value = false
    hintTargets.value = []
    phase.value = 'idle'
  }

  onBeforeUnmount(stop)

  return {
    phase,
    pair,
    intro,
    page,
    loading,
    loadError,
    countdown,
    path,
    steps,
    backs,
    elapsed,
    timeLeft,
    completed,
    gaveUp,
    points,
    canBack,
    hintTargets,
    prefetch,
    start,
    prepare,
    go,
    back,
    giveUp,
    stop,
  }
}
