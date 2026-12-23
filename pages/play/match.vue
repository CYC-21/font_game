<script setup lang="ts">
import type { Player, PlayMode } from '~/types'
import { getGame } from '~/utils/games'
import { useBgm } from '~/utils/bgm'
import { formatDuration } from '~/utils/stats'
import { CHANCE_EFFECTS, MAX_COMBO, ROTATE_MS, type ChanceId } from '~/utils/matchChance'
import { BOARD_COLS, BOARD_PAIRS, CHANCE_CARDS } from '~/utils/matchDeck'
import { MATCH_LIMIT_SEC } from '~/composables/useMatchGame'

// 背景音樂（循環播放；credit 顯示在畫面底部，見 utils/bgm.ts）
useBgm('match')

const game = getGame('match')!
const g = useMatchGame()
const { mode, sides, board, current, phase, banner, assign, combo, remainingSec, timeUp, outcomes, totalPairs, gain, pendingDesignate, stage } = g

// 開發時可用 ?chance=rotate 之類的參數，強制機會牌效果方便測試（正式網站無效）
if (import.meta.dev) {
  const q = useRoute().query.chance
  if (typeof q === 'string' && CHANCE_EFFECTS.some((e) => e.id === q)) g.debugChance.value = q as ChanceId
}
const rotateMs = `${ROTATE_MS}ms`

const session = ref<{ players: Player[]; mode: PlayMode } | null>(null)
const fx = useGameFx()

/* ───────── 這台裝置的最佳紀錄（只記單人） ───────── */
const { best, submit } = useBest('match')
const hiLabel = computed(() => (best.value ? `${best.value.value}` : '----'))
const newRecord = ref(false)

/* ───────── 放大看牌（2026-12-14：重點是觀察文字造型） ───────── */
type Tone = 'p1' | 'p2' | 'solo' | 'none'
type Zoom = { imgs: string[]; name?: string; tag?: string; tone?: Tone; back?: string }
const zoom = ref<Zoom | null>(null)
const ownerTag = (o: 0 | 1 | null) => (o === null ? '未配對' : mode.value === 'solo' ? '已配對' : o === 0 ? '1P' : '2P')
const ownerTone = (o: 0 | 1 | null): Tone => (o === null ? 'none' : mode.value === 'solo' ? 'solo' : o === 0 ? 'p1' : 'p2')
/** 盤面上配對好的牌：整組兩張＋字型名稱（翻開中的牌已經放大在比對區，不另外開） */
function zoomCard(idx: number) {
  const c = board.value.find((x) => x.idx === idx)
  if (!c || c.kind !== 'pair' || c.state !== 'matched') return
  zoomPair(c.pairId, `[data-card="${idx}"]`)
}
function zoomPair(pairId: string, back?: string) {
  const cards = board.value.filter((c) => c.pairId === pairId)
  const c = cards[0]
  if (!c) return
  zoom.value = { imgs: cards.map((x) => x.img), name: c.font, tag: ownerTag(c.owner), tone: ownerTone(c.owner), back }
}
/** 比對區的圖點一下：全螢幕放大（配對成功才給名稱） */
function zoomStage() {
  const st = stage.value
  if (!st?.imgs.length) return
  const ok = st.verdict === 'ok'
  zoom.value = {
    imgs: st.imgs,
    name: ok ? st.font : undefined,
    tag: ok && mode.value === 'duel' && st.to !== undefined ? `${st.to + 1}P` : undefined,
    tone: !ok ? 'none' : mode.value === 'solo' ? 'solo' : st.to === 1 ? 'p2' : 'p1',
  }
}
function closeZoom() {
  const back = zoom.value?.back
  zoom.value = null
  // 用鍵盤打開的話，選框回到原本那張
  if (back) nextTick(() => document.querySelector(back) && navFocus(back))
}
const isZoomable = (c: { kind: string; state: string }) => c.kind === 'pair' && c.state === 'matched'

/** 結算：這一局的所有字型 */
const fontList = computed(() => {
  const seen = new Set<string>()
  const out: { pairId: string; font: string; imgs: string[]; owner: 0 | 1 | null }[] = []
  for (const c of board.value) {
    if (c.kind !== 'pair' || seen.has(c.pairId)) continue
    seen.add(c.pairId)
    out.push({ pairId: c.pairId, font: c.font, imgs: imgsOf(c.pairId), owner: c.owner })
  }
  // 拿到的排前面（1P、2P），沒配對的最後
  const rank = (o: 0 | 1 | null) => (o === null ? 2 : o)
  return out.sort((a, b) => rank(a.owner) - rank(b.owner))
})

function begin(payload: { players: Player[]; mode: PlayMode }) {
  zoom.value = null
  newRecord.value = false
  session.value = payload
  g.start(payload.players, payload.mode)
  navRefresh()
}

/** 回選單 */
function toMenu() {
  zoom.value = null
  g.stop()
  session.value = null
}

/** 同樣的模式再玩一局 */
function again() {
  if (session.value) begin(session.value)
}

async function quit() {
  if (phase.value !== 'over' && !(await askConfirm({ text: '確定離開？這一局不會記錄。', ok: '離開', cancel: '繼續玩' }))) return
  toMenu()
}

watch(phase, (p) => {
  if (p === 'over' || p === 'intro') navRefresh()
  if (p !== 'over' || mode.value !== 'solo') return
  const o = outcomes.value[0]
  if (o) newRecord.value = submit(o.points, `${o.side.pairs} 對・翻牌 ${o.side.attempts} 次`)
})

/* 結算節奏：慶祝播完才開成績、「再玩一次」先鎖一下、新紀錄蓋章（composables/useResultStage.ts） */
const { show: showResult, recordOn, lockLeft } = useResultStage({
  over: () => phase.value === 'over',
  record: () => (newRecord.value ? `${outcomes.value[0]?.points ?? 0} 分` : null),
})

/* ───────── 拿到一副牌：從盤面（或對手基地）飛進自己的基地 ───────── */
/** 正在飛的牌：落地前基地裡先留一個看不到的空位、對數也先不加 */
const arriving = reactive(new Set<string>())
const flies = ref<{ id: number; img: string; x: number; y: number; w: number; h: number; to: 0 | 1; steal: boolean }[]>([])
const bump = ref([0, 0])
const robbed = ref<number | null>(null)
let flySeq = 0
const imgsOf = (pairId: string) => board.value.filter((c) => c.pairId === pairId).map((c) => c.img)
const thumbOf = (pairId: string) => imgsOf(pairId)[0] ?? ''
const shownPairs = (i: number) => sides.value[i]!.pairs - [...arriving].filter((k) => k.startsWith(`${i}:`)).length
const centerOf = (r: DOMRect) => ({ x: r.left + r.width / 2, y: r.top + r.height / 2 })
const SIDE_COLORS = [['#ffe81a', '#ffb703', '#ffffff'], ['#46f2ff', '#2fd3a6', '#ffffff']]

// flush: 'pre'：在畫面更新前量位置（被搶的牌還在對手基地裡）
watch(gain, (e) => {
  if (!e) return
  void launch(e)
}, { flush: 'pre' })

async function launch(e: NonNullable<typeof gain.value>) {
  const key = `${e.to}:${e.pairId}`
  const imgs = imgsOf(e.pairId)
  let froms: DOMRect[] = []
  if (e.from === 'board') {
    froms = e.cards
      .map((idx) => document.querySelector(`[data-card="${idx}"]`)?.getBoundingClientRect())
      .filter((r): r is DOMRect => !!r)
  } else {
    const el = document.querySelector(`[data-owned="${e.pairId}"][data-side="${e.fromSide}"]`)
    const panel = document.querySelector(`.side-${(e.fromSide ?? 0) + 1}`)
    const r = el?.getBoundingClientRect() ?? panel?.getBoundingClientRect()
    if (r) froms = [r]
    if (panel) {
      fx.pop('搶！', centerOf(panel.getBoundingClientRect()), { tone: 'bad', size: 52 })
      fx.sfx('bad')
      fx.shake(1)
      robbed.value = e.fromSide ?? null
      window.setTimeout(() => (robbed.value = null), 700)
    }
  }
  arriving.add(key)
  await nextTick()
  const target = document.querySelector(`[data-owned="${e.pairId}"][data-side="${e.to}"]`)?.getBoundingClientRect()
  const reduced = window.matchMedia('(prefers-reduced-motion: reduce)').matches
  // 手機版看不到基地（大小是 0）：不飛，直接落地
  if (!target || !target.width || !froms.length || reduced) {
    arriving.delete(key)
    return land(e, target)
  }
  const list = froms.map((r, k) => ({
    id: ++flySeq,
    img: imgs[k % imgs.length] ?? '',
    x: r.left,
    y: r.top,
    w: r.width,
    h: r.height,
    to: e.to,
    steal: !!e.steal,
  }))
  flies.value = [...flies.value, ...list]
  await nextTick()
  const runs = list.map((f, k) => {
    const el = document.querySelector<HTMLElement>(`[data-fly="${f.id}"]`)
    if (!el) return Promise.resolve()
    const dx = target.left + target.width / 2 - (f.x + f.w / 2)
    const dy = target.top + target.height / 2 - (f.y + f.h / 2)
    const end = Math.max(target.width / f.w, 0.12)
    // 搶來的從小縮圖出發：中途放大，比較看得出「搶走了一副」
    const mid = e.steal ? 3.2 : Math.max(end * 1.6, 0.75)
    const lift = Math.min(180, Math.abs(dx) * 0.3 + 70)
    return el
      .animate(
        [
          { transform: 'translate(0px, 0px) scale(1)' },
          { transform: `translate(${dx * 0.45}px, ${dy * 0.45 - lift}px) scale(${mid})`, offset: 0.45 },
          { transform: `translate(${dx}px, ${dy}px) scale(${end})` },
        ],
        { duration: e.steal ? 650 : 450, delay: k * 80, easing: 'steps(12, end)', fill: 'forwards' },
      )
      .finished.catch(() => undefined)
  })
  await Promise.all(runs)
  const ids = new Set(list.map((f) => f.id))
  flies.value = flies.value.filter((f) => !ids.has(f.id))
  arriving.delete(key)
  land(e, target)
}

/** 落地：基地亮一下、對數跳一下 */
function land(e: NonNullable<typeof gain.value>, target?: DOMRect) {
  const panel = document.querySelector(`.side-${e.to + 1} .pairs`)
  const at = target ? centerOf(target) : panel ? centerOf(panel.getBoundingClientRect()) : null
  const b = [...bump.value]
  b[e.to] = (b[e.to] ?? 0) + 1
  bump.value = b
  fx.burst(at, { count: e.steal ? 30 : 16, colors: SIDE_COLORS[e.to] })
  if (e.steal) {
    fx.pop('搶到一副！', at, { tone: 'perfect', size: 30 })
    fx.sfx('great')
  } else fx.sfx('good')
}

/* ───────── 指定／強迫：畫面上方大字條 ───────── */
const assignText = computed(() => {
  const a = assign.value
  if (!a) return null
  const by = nameOf(sides.value[a.chooser]!.player)
  const who = nameOf(sides.value[a.target]!.player)
  const k = KEYSET[a.chooser]
  if (a.reason === 'designate') return { title: `${by}：指定 ${who} 的第一張牌`, desc: `用 ${k.move} 移動選框，按 ${k.ok} 指定` }
  if (a.reason === 'force-first') return { title: `${by}：幫 ${who} 選第一張牌`, desc: `用 ${k.move} 移動選框，按 ${k.ok} 決定` }
  return { title: `${by}：幫 ${who} 選第二張牌`, desc: '如果剛好成對，這對就歸你！' }
})
/** 誰是目前「該動手」的人：代選時是代選者 */
const actor = computed(() => (assign.value ? assign.value.chooser : current.value))
/** 換人時在新的玩家面板上蓋一個「換你」章（只動 transform／opacity，不重排版面） */
const turnSeq = ref(0)
/** 對戰時兩人各自記住選框停在哪張牌，換回自己時接著用 */
const cursorOf: (number | null)[] = [null, null]
watch(actor, (now, before) => {
  if (mode.value !== 'duel' || phase.value === 'over' || phase.value === 'intro') return
  turnSeq.value += 1
  // 剛進入代選時已經有機會牌的音效；其他換人播換人音效（1P／2P 不同聲音）
  if (!(assign.value && assign.value.chooser === now)) fx.sfx('turn', now + 1)
  const on = document.querySelector<HTMLElement>('[data-card][data-nav-on]')
  if (on) cursorOf[before] = Number(on.dataset.card)
  const mine = cursorOf[now]
  if (mine !== null && mine !== undefined) navFocus(`[data-card="${mine}"]`)
})

/* ───────── 鍵位：1P＝WASD＋空白、2P＝方向鍵＋Enter；對戰時只有輪到的人能操作 ───────── */
const KEY_OWNER: Record<string, 0 | 1> = {
  KeyW: 0, KeyA: 0, KeyS: 0, KeyD: 0, Space: 0,
  ArrowUp: 1, ArrowDown: 1, ArrowLeft: 1, ArrowRight: 1, Enter: 1, NumpadEnter: 1,
}
const KEYSET = [
  { move: 'WASD', ok: '空白' },
  { move: '方向鍵', ok: 'Enter' },
] as const
const BOARD_PHASES = new Set(['play', 'busy', 'peek', 'assign', 'rotate'])
let deniedAt = 0
/** capture：比全站選框先收到；不是輪到的人按的鍵直接吃掉 */
function onTurnKey(e: KeyboardEvent) {
  if (!session.value || mode.value !== 'duel' || !BOARD_PHASES.has(phase.value)) return
  if (e.metaKey || e.ctrlKey || e.altKey) return
  if (document.querySelector('.confirm, .card-zoom')) return // 離開確認視窗／放大畫面開著：誰都可以按
  const owner = KEY_OWNER[e.code]
  if (owner === undefined || owner === actor.value) return
  e.preventDefault()
  e.stopImmediatePropagation()
  if (e.repeat || performance.now() - deniedAt < 600) return
  deniedAt = performance.now()
  fx.sfx('deny')
  const panel = document.querySelector(`.side-${actor.value + 1}`)?.getBoundingClientRect()
  fx.pop(`現在是 ${actor.value + 1}P`, panel ? { x: panel.left + panel.width / 2, y: panel.top + 30 } : null, { tone: 'bad', size: 26 })
}
onMounted(() => window.addEventListener('keydown', onTurnKey, true))
onBeforeUnmount(() => window.removeEventListener('keydown', onTurnKey, true))
const keysHint = computed(() =>
  mode.value === 'duel'
    ? '1P：WASD 移動・空白 翻牌　2P：方向鍵 移動・Enter 翻牌・Esc 離開'
    : '方向鍵／WASD 移動・Enter／空白 翻牌・Esc 離開',
)

const isFaceUp = (c: { state: string }) => c.state !== 'hidden'
const nameOf = (p: Player) => p.name || p.code

const resultTitle = computed(() => {
  if (mode.value === 'solo') return timeUp.value ? '時間到！' : 'CLEAR!'
  const [a, b] = outcomes.value
  if (!a || !b) return ''
  if (a.result === 'tie') return '平手！'
  return a.result === 'win' ? '1P 獲勝！' : '2P 獲勝！'
})
const timerWarn = computed(() => remainingSec.value <= 30)

/* ───────── 成績圖（utils/shareCard.ts） ───────── */
const shareImg = useShareImage()
function shareResult() {
  void shareImg.run(game.title, () => {
    const solo = mode.value === 'solo'
    const [a, b] = outcomes.value
    return {
      game: game.title,
      title: resultTitle.value,
      big: solo ? String(a?.points ?? 0) : `${a?.side.pairs ?? 0} : ${b?.side.pairs ?? 0}`,
      bigUnit: solo ? '分' : '對',
      lines: solo
        ? [`${a?.side.pairs ?? 0} / ${totalPairs.value} 對・翻牌 ${a?.side.attempts ?? 0} 次`]
        : [`1P 翻牌 ${a?.side.attempts ?? 0} 次・2P 翻牌 ${b?.side.attempts ?? 0} 次`],
      record: solo && newRecord.value,
      sections: [
        {
          heading: '本局字型',
          layout: 'list' as const,
          items: fontList.value.map((f) => ({
            imgs: f.imgs,
            text: f.font,
            tag: ownerTag(f.owner),
            tone: f.owner === null ? ('none' as const) : solo ? ('good' as const) : f.owner === 0 ? ('p1' as const) : ('p2' as const),
          })),
        },
      ],
    }
  })
}
</script>

<template>
  <main v-if="!session" class="flex min-h-[100dvh] flex-col items-center justify-center gap-6 p-6">
    <HiScoreBanner :label="hiLabel" :note="best?.note" />
    <ModeSelect :title="game.title" :subtitle="game.subtitle" :duel="game.duel" @start="begin" />
    <details class="rules px-panel">
      <summary class="px-kicker cursor-pointer">遊戲規則</summary>
      <ul v-no-orphan class="mt-3 grid gap-1 text-sm text-[var(--c-dim)]">
        <li>・{{ BOARD_COLS }}×{{ BOARD_COLS }} 盤面：{{ BOARD_PAIRS }} 組牌＋{{ CHANCE_CARDS }} 張機會牌。翻兩張牌，找出「同一套字型」的一對；配對成功可以繼續翻（最多連續 {{ MAX_COMBO }} 次），失敗換人。</li>
        <li>・<b class="text-[var(--c-yellow)]">翻開的牌會放大在盤面旁的比對區</b>，仔細比對筆畫、字腔、收筆這些細節；最後翻開的兩張會一直留著，直到下一次翻牌。點比對區的圖可以全螢幕放大。</li>
        <li>・配對成功會顯示字型名稱，結算時列出這局全部的字型。</li>
        <li>・盤面有 {{ CHANCE_CARDS }} 張機會牌，翻到就隨機發動；一半的牌被翻開過之前，只會抽到透視、幸運、炸彈：</li>
        <li v-for="e in CHANCE_EFFECTS" :key="e.id" class="sub">
          <b class="text-[var(--c-yellow)]">{{ e.title }}</b>：{{ e.desc }}<span v-if="e.duelOnly">（對戰限定）</span><span v-if="!e.early">（過半後）</span>
        </li>
        <li>・直接點牌翻開。限時 {{ Math.round(MATCH_LIMIT_SEC / 60) }} 分鐘。</li>
        <li>・單人挑戰：翻牌次數越少分數越高（最高 1000 分），會記成這台裝置的最佳紀錄。</li>
        <li>・雙人對戰：同一台裝置輪流翻，翻完或時間到時，拿到比較多對的人獲勝（不記紀錄）。</li>
        <li class="kb-only">・鍵盤也可以：單人用方向鍵或 WASD 移動、Enter 或空白鍵翻牌；雙人時 1P 用 WASD＋空白、2P 用方向鍵＋Enter。Esc 離開。</li>
      </ul>
    </details>
    <NuxtLink to="/" class="text-sm text-[var(--c-dim)] hover:text-[var(--c-cyan)]">← 回首頁</NuxtLink>
  </main>

  <main v-else class="match" data-in-game :data-nav-wait="phase === 'over' && !showResult ? '' : undefined">
    <header class="top">
      <button class="px-btn px-btn--ghost px-btn--sm" data-nav-back @click="quit">✕ 離開</button>
      <PixelTitle :text="game.title" size="clamp(22px, 2.4vw, 34px)" />
      <p class="keys kb-only">{{ keysHint }}</p>
      <p class="timer px-num" :class="{ warn: timerWarn }">{{ formatDuration(remainingSec) }}</p>
    </header>

    <div class="arena" :class="{ solo: mode === 'solo' }">
      <div class="sides">
      <aside
        v-for="(s, i) in sides"
        :key="s.player.code"
        class="side px-panel"
        :class="[`side-${i + 1}`, { active: actor === i && phase !== 'over', robbed: robbed === i, 'order-last': i === 1 }]"
      >
        <p v-if="turnSeq && actor === i && mode === 'duel' && phase !== 'over'" :key="turnSeq" class="turn-stamp" aria-hidden="true">
          {{ assign ? '換你選' : '換你！' }}
        </p>
        <p class="px-num tag">{{ mode === 'solo' ? 'SOLO' : i === 0 ? '1P' : '2P' }}</p>
        <p :key="bump[i]" class="pairs px-num" :class="{ bump: bump[i] }">{{ shownPairs(i) }}<small> / {{ totalPairs }} 對</small></p>
        <p class="px-label px-num">翻牌 {{ s.attempts }} 次</p>
        <template v-if="mode === 'duel' && phase !== 'over'">
          <p v-if="assign && assign.chooser === i" class="turn turn-assign blink">▶ 請{{ assign.reason === 'designate' ? '指定' : '代選' }}一張</p>
          <p v-else-if="assign && assign.target === i" class="wait-assign">等對手幫你選…</p>
          <p v-else-if="current === i" class="turn blink">▶ YOUR TURN</p>
          <p v-if="actor === i" class="keyset px-num kb-only">{{ KEYSET[i]!.move }}＋{{ KEYSET[i]!.ok }}</p>
          <p v-if="current === i && !assign" class="px-label px-num mt-1">COMBO {{ combo }} / {{ MAX_COMBO }}</p>
          <p v-if="pendingDesignate && pendingDesignate.target === i && !assign" class="pending">
            下回合第一張<br>由 {{ nameOf(sides[pendingDesignate.by]!.player) }} 指定
          </p>
        </template>
        <!-- 基地：拿到的牌 -->
        <ul class="base">
          <li
            v-for="pid in s.owned"
            :key="pid"
            :data-owned="pid"
            :data-side="i"
            :class="{ ghost: arriving.has(`${i}:${pid}`) }"
            @click="zoomPair(pid)"
          >
            <img :src="thumbOf(pid)" alt="" draggable="false">
          </li>
        </ul>
      </aside>
      </div>

      <section
        class="board"
        :class="[
          { locked: phase !== 'play' && phase !== 'assign', rotating: phase === 'rotate' },
          assign ? `assign-${assign.chooser + 1}` : '',
          mode === 'duel' ? `turn-${actor + 1}` : '',
        ]"
        :style="{ '--rotate-ms': rotateMs, '--cols': BOARD_COLS }"
        :data-nav-scope="phase === 'over' ? undefined : ''"
      >
        <MatchCard
          v-for="(c, pos) in board"
          :key="c.idx"
          :data-card="c.idx"
          data-nav
          :card="c"
          :pos="pos + 1"
          :face-up="isFaceUp(c)"
          :peeking="phase === 'peek'"
          :clickable="g.canPick(c)"
          :zoomable="isZoomable(c)"
          @pick="g.pick"
          @zoom="zoomCard"
        />
      </section>

      <!-- 比對區：翻開的牌放大在這裡（2026-12-14） -->
      <MatchStage :stage="stage" :duel="mode === 'duel'" @zoom="zoomStage" />
    </div>

    <!-- 指定／強迫：大字條＋整個畫面框成代選者的顏色 -->
    <div v-if="assignText && assign" class="assign-frame" :class="`by-${assign.chooser + 1}`" aria-hidden="true" />
    <div v-if="assignText && assign" class="assign-bar" :class="`by-${assign.chooser + 1}`">
      <p class="assign-title"><span class="arrow">▶</span>{{ assignText.title }}<span class="arrow">◀</span></p>
      <p class="assign-desc">{{ assignText.desc }}</p>
    </div>

    <!-- 飛行中的牌 -->
    <div class="flies" aria-hidden="true">
      <div
        v-for="f in flies"
        :key="f.id"
        :data-fly="f.id"
        class="fly"
        :class="[`to-${f.to + 1}`, { steal: f.steal }]"
        :style="{ left: `${f.x}px`, top: `${f.y}px`, width: `${f.w}px`, height: `${f.h}px` }"
      >
        <img :src="f.img" alt="">
      </div>
    </div>

    <Transition name="pop">
      <div v-if="banner" class="banner" :class="[banner.tone, banner.big ? 'big' : 'toast']">
        <p class="banner-title">{{ banner.title }}</p>
        <p v-if="banner.desc" class="banner-desc">{{ banner.desc }}</p>
        <i v-if="banner.ms" class="banner-bar" :style="{ animationDuration: `${banner.ms}ms` }" />
      </div>
    </Transition>

    <div v-if="phase === 'over' && showResult" class="result-wrap">
      <section class="result px-panel px-panel--hot" data-nav-scope>
        <PixelTitle :text="resultTitle" size="clamp(36px, 5vw, 64px)" />
        <p v-if="recordOn" class="new-record stamp px-num">★ NEW RECORD ★</p>
        <div class="outcomes mt-6 grid gap-4" :class="outcomes.length > 1 ? 'grid-cols-2' : ''">
          <article v-for="(o, i) in outcomes" :key="o.side.player.code" class="score-card">
            <template v-if="mode === 'solo'">
              <p class="px-label px-num">{{ o.side.pairs }} 對・翻牌 {{ o.side.attempts }} 次</p>
              <p class="pts px-num">{{ o.points }}<small> 分</small></p>
              <p class="text-sm text-[var(--c-dim)]">最佳紀錄 {{ best ? `${best.value} 分` : '—' }}</p>
            </template>
            <template v-else>
              <p class="name px-num" :class="i === 0 ? 'text-[var(--c-yellow)]' : 'text-[var(--c-cyan)]'">{{ i === 0 ? '1P' : '2P' }}</p>
              <p class="pts px-num">{{ o.side.pairs }}<small> 對</small></p>
              <p class="px-label px-num">翻牌 {{ o.side.attempts }} 次</p>
            </template>
          </article>
        </div>
        <section class="fonts">
          <p class="px-kicker">本局字型<span class="fonts-hint">點一下放大</span></p>
          <ul class="font-list">
            <li v-for="f in fontList" :key="f.pairId">
              <button type="button" class="font-item" :class="ownerTone(f.owner)" :data-font="f.pairId" @click="zoomPair(f.pairId, `[data-font='${f.pairId}']`)">
                <span class="thumbs"><img v-for="(src, k) in f.imgs" :key="k" :src="src" alt="" draggable="false"></span>
                <span class="font-text">
                  <span class="font-name">{{ f.font }}</span>
                  <span class="font-tag px-num">{{ ownerTag(f.owner) }}</span>
                </span>
              </button>
            </li>
          </ul>
        </section>
        <ResultNext :lock-left="lockLeft" :share="{ busy: shareImg.busy.value, note: shareImg.note.value }" @again="again" @menu="toMenu" @share="shareResult" />
      </section>
    </div>

    <MatchCardZoom v-if="zoom" :imgs="zoom.imgs" :name="zoom.name" :tag="zoom.tag" :tone="zoom.tone" @close="closeZoom" />
  </main>
</template>

<style scoped>
.new-record {
  margin-top: 0.5rem;
  font-weight: 700;
  color: var(--c-cyan);
  letter-spacing: 0.15em;
}
.rules {
  width: min(560px, 100%);
  padding: 1rem 1.25rem;
}
.match {
  display: flex;
  flex-direction: column;
  height: 100vh;
  height: 100dvh;
  /* 底部多留 22px 給背景音樂 credit（BgmCredit） */
  padding: 1.5vh 2vw calc(2vh + 22px);
  gap: 1.5vh;
}
.top {
  display: flex;
  align-items: center;
  gap: 1.25rem;
}
.keys {
  margin-left: auto;
  font-size: 12px;
  color: var(--c-dim);
}
.timer {
  font-size: clamp(24px, 3vw, 40px);
  font-weight: 700;
  color: var(--c-white);
}
.timer.warn {
  color: var(--c-red);
}
/*
 * 寬螢幕：［玩家面板］［盤面］［比對區］
 * --bw＝盤面邊長：高度放得下、而且三欄加起來不超過畫面寬
 * 比對區寬＝(盤面 − 100px) / 2，裡面兩張上下排剛好
 */
.arena {
  --side-w: clamp(150px, 15vw, 230px);
  --bw: min(calc(100dvh - 140px), calc((96vw - var(--side-w) - 5vw + 50px) / 1.5));
  flex: 1;
  min-height: 0;
  display: flex;
  align-items: center;
  justify-content: center;
  gap: 2.5vw;
}
.sides {
  display: flex;
  flex-direction: column;
  gap: 1.5rem;
  width: var(--side-w);
  max-height: 100%;
}
.arena > .stage {
  width: calc((var(--bw) - 100px) / 2);
  height: var(--bw);
}
.board {
  display: grid;
  grid-template-columns: repeat(var(--cols), 1fr);
  gap: clamp(6px, 1vh, 12px);
  width: var(--bw);
  aspect-ratio: 1;
}
.board.locked {
  cursor: progress;
}
.board.rotating {
  animation: board-rotate var(--rotate-ms) ease-in-out forwards;
}
@keyframes board-rotate {
  from { transform: rotate(0deg); }
  to { transform: rotate(-180deg); }
}
/* 代選時，盤面外框用代選者的顏色（一格一格閃） */
.board {
  position: relative;
}
/* 閃爍只改 ::after 的 opacity（獨立圖層），不用每次重畫整個盤面 */
.board.assign-1::after,
.board.assign-2::after {
  content: '';
  position: absolute;
  inset: -14px;
  border: 6px solid var(--c-yellow);
  pointer-events: none;
  will-change: opacity;
  animation: px-flicker 0.6s steps(1) infinite;
}
.board.assign-2::after {
  border-color: var(--c-cyan);
}
@keyframes px-flicker {
  50% { opacity: 0; }
}
/* 選框顏色跟著「該動手的人」 */
.board.turn-2 :deep(.mcard[data-nav-on]) {
  outline-color: var(--c-cyan);
}

/* 指定／強迫的大字條 */
.assign-bar {
  position: fixed;
  left: 50%;
  top: 6px;
  z-index: 22;
  transform: translateX(-50%);
  padding: 0.2rem 1.6rem 0.3rem;
  text-align: center;
  color: var(--c-night);
  background: var(--c-yellow);
  border: 4px solid var(--c-night);
  box-shadow: 0 0 0 4px var(--c-yellow), 8px 8px 0 4px var(--c-blue);
  pointer-events: none;
  white-space: nowrap;
}
.assign-bar.by-2 {
  background: var(--c-cyan);
  box-shadow: 0 0 0 4px var(--c-cyan), 8px 8px 0 4px var(--c-blue);
}
.assign-title {
  font-family: var(--font-display);
  font-size: clamp(20px, 1.9vw, 30px);
  font-weight: 900;
  line-height: 1.25;
}
.assign-title .arrow {
  margin: 0 0.4em;
  animation: arrow-blink 0.5s steps(1) infinite;
}
@keyframes arrow-blink {
  50% { opacity: 0; }
}
.assign-desc {
  font-size: clamp(12px, 0.85vw, 14px);
  line-height: 1.3;
  font-weight: 700;
}
.assign-frame {
  position: fixed;
  inset: 0;
  z-index: 21;
  border: 10px solid var(--c-yellow);
  pointer-events: none;
  will-change: opacity;
  animation: px-flicker 0.6s steps(1) infinite;
}
.assign-frame.by-2 {
  border-color: var(--c-cyan);
}

/* 飛行中的牌 */
.flies {
  position: fixed;
  inset: 0;
  z-index: 25;
  pointer-events: none;
}
.fly {
  position: fixed;
  background: #fff;
  border: 3px solid var(--c-yellow);
  box-shadow: 4px 4px 0 var(--c-night);
  will-change: transform;
}
.fly.to-2 {
  border-color: var(--c-cyan);
}
.fly.steal {
  border-color: var(--c-red);
}
.fly img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.side {
  position: relative;
  width: 100%;
  padding: 1.1rem 1.2rem;
  text-align: center;
  opacity: 0.6;
}
/* 換人章：蓋在玩家面板上方，0.9 秒後自己消失 */
.turn-stamp {
  position: absolute;
  left: 50%;
  top: -0.9rem;
  z-index: 2;
  padding: 0.15rem 0.8rem;
  font-family: var(--font-display);
  font-size: clamp(18px, 1.6vw, 26px);
  font-weight: 900;
  white-space: nowrap;
  color: var(--c-night);
  background: var(--c-yellow);
  border: 3px solid var(--c-night);
  box-shadow: 4px 4px 0 var(--c-blue);
  pointer-events: none;
  will-change: transform, opacity;
  animation: turn-stamp 1.2s steps(1) forwards;
}
.side-2 .turn-stamp {
  background: var(--c-cyan);
}
@keyframes turn-stamp {
  0% { transform: translateX(-50%) scale(2.2); opacity: 0.4; }
  8% { transform: translateX(-50%) scale(1.5); opacity: 1; }
  16% { transform: translateX(-50%) scale(1); }
  75% { transform: translateX(-50%) scale(1); opacity: 1; }
  100% { transform: translateX(-50%) scale(1); opacity: 0; }
}
@media (prefers-reduced-motion: reduce) {
  .turn-stamp { animation-duration: 0.01s; }
}
.solo .side {
  opacity: 1;
}
.side.active {
  opacity: 1;
}
.side-1.active {
  border-color: var(--c-yellow);
  box-shadow: 0 0 0 3px var(--c-night), 6px 6px 0 var(--c-yellow);
}
.side-2.active {
  border-color: var(--c-cyan);
  box-shadow: 0 0 0 3px var(--c-night), 6px 6px 0 var(--c-cyan);
}
/* 被搶：紅框抖一下 */
.side.robbed {
  opacity: 1;
  border-color: var(--c-red);
  animation: robbed 0.35s steps(4) 2;
}
@keyframes robbed {
  25% { transform: translateX(-6px); }
  75% { transform: translateX(6px); }
}
.pairs.bump {
  animation: pairs-bump 0.4s steps(4);
}
@keyframes pairs-bump {
  0% { transform: scale(1.8); color: var(--c-yellow); }
  100% { transform: none; }
}
.side-2 .pairs.bump {
  animation-name: pairs-bump-2;
}
@keyframes pairs-bump-2 {
  0% { transform: scale(1.8); color: var(--c-cyan); }
  100% { transform: none; }
}
/* 基地：拿到的牌排成小格子 */
.base {
  margin-top: 0.75rem;
  display: grid;
  grid-template-columns: repeat(4, 1fr);
  gap: 4px;
  min-height: 2rem;
}
.base li {
  aspect-ratio: 1;
  background: #fff;
  border: 2px solid var(--c-white);
}
.side-1 .base li {
  border-color: var(--c-yellow);
}
.side-2 .base li {
  border-color: var(--c-cyan);
}
.base li {
  cursor: zoom-in;
}
.base li.ghost {
  visibility: hidden;
}
.base img {
  width: 100%;
  height: 100%;
  object-fit: cover;
}
.wait-assign {
  margin-top: 0.75rem;
  font-size: 0.85rem;
  color: var(--c-dim);
}
.turn-assign {
  font-size: 1.1rem;
}
.keyset {
  margin-top: 0.3rem;
  font-size: 0.8rem;
  color: var(--c-white);
}
.pending {
  margin-top: 0.6rem;
  padding: 0.3rem 0.4rem;
  font-size: 0.8rem;
  line-height: 1.4;
  color: var(--c-night);
  background: var(--c-orange);
}
.tag {
  font-weight: 700;
  color: var(--c-dim);
}
.side-1 .tag {
  color: var(--c-yellow);
}
.side-2 .tag {
  color: var(--c-cyan);
}
.name {
  margin-top: 0.25rem;
  font-size: clamp(16px, 1.5vw, 22px);
  font-weight: 800;
  word-break: break-all;
}
.pairs {
  margin: 0.75rem 0 0.25rem;
  font-size: clamp(36px, 4vw, 60px);
  font-weight: 700;
  line-height: 1;
  color: var(--c-white);
}
.pairs small {
  font-size: 0.35em;
  color: var(--c-dim);
}
.turn {
  margin-top: 0.75rem;
  font-family: var(--font-num);
  font-weight: 700;
  color: var(--c-yellow);
}
.side-2 .turn {
  color: var(--c-cyan);
}

/* 中央提示 */
.banner {
  position: fixed;
  left: 50%;
  top: 50%;
  transform: translate(-50%, -50%);
  z-index: 20;
  min-width: 320px;
  padding: 1.25rem 2.5rem;
  text-align: center;
  background: rgba(5, 4, 26, 0.92);
  border: 4px solid var(--c-cyan);
  box-shadow: 8px 8px 0 var(--c-blue);
  pointer-events: none;
}
.banner.good {
  border-color: var(--c-teal);
}
.banner.bad {
  border-color: var(--c-red);
}
.banner.chance {
  border-color: var(--c-yellow);
  background: linear-gradient(180deg, rgba(42, 18, 87, 0.96), rgba(5, 4, 26, 0.96));
}
.banner-title {
  font-family: var(--font-display);
  font-size: clamp(28px, 3.4vw, 48px);
  font-weight: 900;
  color: var(--c-yellow);
}
.banner.good .banner-title {
  color: var(--c-teal);
}
.banner-bar {
  display: block;
  height: 6px;
  margin-top: 0.8rem;
  background: var(--c-yellow);
  transform-origin: left;
  animation-name: banner-bar;
  animation-fill-mode: forwards;
  animation-timing-function: steps(16, end);
}
@keyframes banner-bar {
  from { transform: scaleX(1); }
  to { transform: scaleX(0); }
}
.banner-desc {
  margin-top: 0.25rem;
  color: var(--c-white);
}
.banner.toast {
  top: 1.5vh;
  transform: translateX(-50%);
  min-width: 0;
  padding: 0.4rem 1.5rem;
  border-width: 3px;
  box-shadow: 4px 4px 0 var(--c-blue);
}
.banner.toast .banner-title {
  font-size: clamp(18px, 1.8vw, 26px);
}
.banner.toast .banner-desc {
  margin-top: 0.1rem;
  font-size: 0.875rem;
}
/* 字條可能放字型名稱（很長）：標題、說明上下排，在空白處換行、不超出畫面 */
.banner {
  max-width: min(92vw, 720px);
}
.banner-title,
.banner-desc {
  word-break: normal;
  overflow-wrap: anywhere;
  text-wrap: balance;
  line-height: 1.25;
}
/* 換人：用該玩家的顏色，字也大一點 */
.banner.toast.p1,
.banner.toast.p2 {
  padding: 0.5rem 2rem;
  background: var(--c-yellow);
  border-color: var(--c-night);
  box-shadow: 0 0 0 3px var(--c-yellow), 6px 6px 0 3px var(--c-blue);
}
.banner.toast.p2 {
  background: var(--c-cyan);
  box-shadow: 0 0 0 3px var(--c-cyan), 6px 6px 0 3px var(--c-blue);
}
.banner.toast.p1 .banner-title,
.banner.toast.p2 .banner-title,
.banner.toast.p1 .banner-desc,
.banner.toast.p2 .banner-desc {
  color: var(--c-night);
}
.banner.toast.p1 .banner-title,
.banner.toast.p2 .banner-title {
  font-size: clamp(22px, 2.4vw, 34px);
}
.pop-enter-active,
.pop-leave-active {
  transition: opacity 0.15s, transform 0.15s;
}
.pop-enter-from,
.pop-leave-to {
  opacity: 0;
  transform: translate(-50%, -50%) scale(0.9);
}
.toast.pop-enter-from,
.toast.pop-leave-to {
  transform: translateX(-50%);
}

/* 結算 */
.result-wrap {
  position: fixed;
  inset: 0;
  z-index: 30;
  display: flex;
  align-items: center;
  justify-content: center;
  padding: 2rem;
  background: rgba(5, 4, 26, 0.7);
}
.result {
  width: min(720px, 100%);
  padding: 2.5rem 2rem 1.75rem;
  text-align: center;
}
.result {
  max-height: 100%;
  overflow-y: auto;
}
.fonts {
  margin-top: 1.25rem;
  text-align: left;
}
.fonts-hint {
  margin-left: 0.75em;
  font-size: 12px;
  color: var(--c-dim);
  letter-spacing: 0;
}
.font-list {
  display: grid;
  grid-template-columns: repeat(auto-fill, minmax(210px, 1fr));
  gap: 6px;
  margin-top: 0.5rem;
}
.font-item {
  display: flex;
  align-items: center;
  gap: 0.5rem;
  width: 100%;
  padding: 4px 6px 4px 4px;
  text-align: left;
  color: var(--c-white);
  background: rgba(5, 4, 26, 0.6);
  border: 2px solid var(--c-blue);
  cursor: zoom-in;
}
.font-item:hover,
.font-item[data-nav-on] {
  border-color: var(--c-yellow);
}
.thumbs {
  display: flex;
  flex: none;
  gap: 2px;
}
.thumbs img {
  width: 40px;
  height: 40px;
  object-fit: cover;
  background: #fff;
}
.font-name {
  flex: 1;
  min-width: 0;
  font-weight: 700;
  line-height: 1.3;
  /* 長字型名稱：各行等長、不留孤字（見 CardZoom.vue 的說明） */
  word-break: normal;
  overflow-wrap: anywhere;
  text-wrap: balance;
}
.font-text {
  flex: 1;
  min-width: 0;
  display: flex;
  flex-direction: column;
  align-items: flex-start;
  gap: 2px;
}
.font-tag {
  flex: none;
  padding: 0 0.35em;
  font-size: 11px;
  color: var(--c-night);
  background: var(--c-teal);
}
.font-item.p1 .font-tag {
  background: var(--c-yellow);
}
.font-item.p2 .font-tag {
  background: var(--c-cyan);
}
.font-item.none .font-tag {
  background: var(--c-dim);
}
.score-card {
  padding: 1rem;
  border: 2px solid var(--c-blue);
  background: rgba(5, 4, 26, 0.6);
}
.pts small {
  font-size: 0.45em;
  color: var(--c-dim);
}
.pts {
  margin-top: 0.5rem;
  font-size: 44px;
  font-weight: 700;
  color: var(--c-yellow);
}

/* ───────── 手機直向（高比寬長）：玩家資訊排在上面、盤面放大 ───────── */
@media (max-aspect-ratio: 4/5) {
  .match {
    padding: 8px 3vw calc(8px + 22px);
    gap: 8px;
  }
  .top {
    gap: 0.6rem;
  }
  .timer {
    margin-left: auto;
    font-size: 26px;
  }
  /* 直向：玩家資訊 → 盤面 → 比對區（吃掉剩下的高度） */
  .arena {
    display: grid;
    grid-template-columns: 1fr;
    grid-template-rows: auto auto minmax(0, 1fr);
    align-items: stretch;
    justify-items: stretch;
    gap: 8px;
  }
  .sides {
    display: grid;
    grid-template-columns: 1fr 1fr;
    gap: 10px;
    width: auto;
  }
  .solo .sides {
    grid-template-columns: 1fr;
  }
  .arena > .stage {
    width: auto;
    height: auto;
    min-height: 140px;
  }
  .side {
    width: auto;
    padding: 0.5rem 0.6rem;
  }
  .solo .side {
    display: flex;
    align-items: baseline;
    justify-content: center;
    gap: 1rem;
  }
  .pairs {
    margin: 0.2rem 0;
    font-size: 30px;
  }
  .solo .pairs {
    margin: 0;
  }
  .turn {
    margin-top: 0.3rem;
    font-size: 0.85rem;
  }
  .base {
    display: none;
  }
  .board {
    justify-self: center;
    /*
     * 比對區兩張左右排，每張最大約半個螢幕寬，所以比對區留約 250px 就夠；
     * 剩下都給盤面。矮螢幕（iPhone SE）至少讓盤面拿一半。
     */
    width: min(100%, max(calc(100dvh - 470px), calc((100dvh - 214px) * 0.5)));
  }
  .assign-bar {
    white-space: normal;
    width: 92vw;
    padding: 0.2rem 0.6rem 0.3rem;
  }
  .assign-title {
    font-size: 18px;
  }
  .banner {
    min-width: 0;
    width: 88vw;
    padding: 1rem 1.25rem;
  }
  .banner.toast {
    width: auto;
    max-width: 92vw;
  }
  .result {
    padding: 1.5rem 1rem 1.25rem;
  }
  .outcomes {
    margin-top: 1rem;
    gap: 8px;
  }
  .score-card {
    padding: 0.6rem;
  }
  .pts {
    margin-top: 0.2rem;
    font-size: 34px;
  }
  .font-list {
    grid-template-columns: 1fr;
  }
  .thumbs img {
    width: 32px;
    height: 32px;
  }
  .font-name {
    font-size: 14px;
  }
  .result-wrap {
    padding: 1rem;
  }
}
</style>
