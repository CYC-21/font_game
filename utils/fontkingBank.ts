/**
 * 通靈之王題庫（移植自 jf-webfont-game「justfont 字體辨識大師」，原作者陳建中已同意借改，2026-12-08；
 * 2026-12-23 同意放進公開的通用版）。題庫、出題規則與活動版相同。
 *
 * 兩種模式：
 * - mix   字型辨識：精選＋台文＋手寫字體混在一起出題。答案是手寫字時，選項裡至少要有兩個手寫字。
 * - weight 字重辨識：同一套字體猜字重（原作規則不變），積分加權較高。
 *
 * id 對應 justfont 嵌入設定的 _setFont 名稱與 css class；family 是 justfont 註冊的 font-family（alias）。
 * tier：手寫字出現在哪個難度（1 熱銷、2 近年新作與作家系列、未填＝只在大師）。
 */

export type FkMode = 'mix' | 'weight'
export type FkDifficulty = 'easy' | 'normal' | 'master'
export type Fallback = 'hand' | 'sans' | 'serif'

export interface JfFont {
  id: string
  family?: string
  name: string
  weight: number
  fallback?: Fallback
  tier?: number
}

export const FALLBACKS: Record<Fallback, string> = {
  hand: '"Kaiti TC","BiauKai",serif',
  sans: '"PingFang TC","Noto Sans TC","Microsoft JhengHei",sans-serif',
  serif: '"Songti TC","Noto Serif TC","PMingLiU",serif',
}

export const familyOf = (f: JfFont) => f.family ?? f.id
export const fontStack = (f: JfFont) => `"${familyOf(f)}",${FALLBACKS[f.fallback ?? 'hand']}`

/* ───────── 手寫字體 ───────── */
export const HANDWRITING_FONTS: JfFont[] = [
  { id: 'jf-handyblack-w6', name: '巧黑 HandyBlack', weight: 600 },
  { id: 'jf-albatron-w6', name: '青雲 Albatron', weight: 600 },
  { id: 'pentouch-regular', name: '隨筆 Touch', weight: 600 },
  { id: 'jf-sunday', name: '日青 Sunday', weight: 600 },
  { id: 'jf-justwriting', name: '文正 justwriting', weight: 500 },
  { id: 'naughty', name: '玩童體 naughty', weight: 600 },
  { id: 'mei-a', name: '妹阿 mei-a', weight: 600 },
  { id: 'xinli-proportional', name: '新力', weight: 600 },
  { id: 'oyeh_handwriting', name: '葉書體', weight: 600, tier: 2 },
  { id: 'xionggu', name: '熊谷奶奶', weight: 600 },
  { id: 'jf-liao', name: '文強手寫體', weight: 500 },
  { id: 'chungtf', name: '鍾德輝手寫體', weight: 500 },
  { id: 'jf-hornedfrog', name: '角蛙體', weight: 500 },
  { id: 'meiyifont', name: '玫怡手寫體', weight: 500, tier: 2 },
  { id: 'duoduofont', name: '朵朵手寫體', weight: 500 },
  { id: 'drechifont', name: '追奇手寫體', weight: 500, tier: 1 },
  { id: 'huangli', name: '黃隸', weight: 400 },
  { id: 'lihsianti', name: '粒線體', weight: 500, tier: 1 },
  { id: 'jinghong', name: '驚鴻手書', weight: 500, tier: 2 },
  { id: 'kolliko', name: '口力口體', weight: 500, tier: 1 },
  { id: 'ennofont', name: '宜農手寫體', weight: 500, tier: 2 },
  { id: 'loksin', name: '洛神行書', weight: 500, tier: 1 },
  { id: 'wenwriting', name: '彣書', weight: 400, tier: 2 },
  { id: 'tsuhsianti', name: '粗線體', weight: 700, tier: 1 },
  { id: 'lebifont', name: '樂筆手寫體', weight: 600, tier: 2 },
  { id: 'amafont', name: '阿瑪手寫體', weight: 700, tier: 2 },
  { id: 'justinbeaverfont-fluffy', family: 'justinbeaverfont', name: '胖西手寫體—蓬蓬', weight: 700, tier: 1 },
  { id: 'justinbeaverfont-slim', family: 'justinbeaverfont', name: '胖西手寫體—瘦瘦', weight: 400, tier: 1 },
]

/* ───────── 多字重字體（字重模式＋精選） ───────── */
export interface WeightFamily {
  family: string
  title: string
  masterOnly: boolean
  fonts: JfFont[]
}

function weightFamily(
  family: string,
  title: string,
  prefix: string,
  fallback: Fallback,
  list: [string, string, number][],
  masterOnly = false,
): WeightFamily {
  return {
    family,
    title,
    masterOnly,
    fonts: list.map(([suffix, label, weight]) => ({ id: `${family}-${suffix}`, family, name: prefix + label, weight, fallback })),
  }
}

const SUGAR: [string, string, number][] = [
  ['ultralight', '一分糖', 100],
  ['light', '二分糖', 200],
  ['book', '三分糖', 300],
  ['regular', '四分糖', 400],
  ['medium', '半糖', 500],
  ['semibold', '六分糖', 600],
  ['bold', '七分糖', 700],
  ['extrabold', '八分糖', 800],
  ['heavy', '九分糖', 900],
]

export const WEIGHT_FAMILIES: WeightFamily[] = [
  weightFamily(
    'xingothic-tc',
    '信黑體',
    '信黑體繁體',
    'sans',
    [
      ['w1', 'W1', 100],
      ['w2', 'W2', 200],
      ['w3', 'W3', 300],
      ['w4', 'W4', 400],
      ['w5', 'W5', 500],
      ['w6', 'W6', 600],
      ['w7', 'W7', 700],
      ['w8', 'W8', 800],
      ['w10', 'W10', 950],
    ],
    true,
  ),
  weightFamily('jf-jinxuan', '金萱', '金萱', 'sans', SUGAR),
  weightFamily('jf-jinxuanlatte', '金萱那提', '金萱那提', 'sans', SUGAR),
  weightFamily('jf-lanyangming', '蘭陽明體', '蘭陽明體', 'serif', [
    ['light', 'W2', 200],
    ['book', 'W3', 300],
    ['regular', 'W4', 400],
    ['medium', 'W5', 500],
    ['semibold', 'W6', 600],
    ['bold', 'W7', 700],
  ]),
  weightFamily('jf-lanyanghei', '蘭陽黑體', '蘭陽黑體', 'sans', [
    ['bold', 'W7', 700],
    ['extrabold', 'W8', 800],
    ['heavy', 'W9', 900],
    ['extraheavy', 'W10', 920],
    ['black', 'W11', 940],
  ]),
]

const WEIGHT_FONTS = WEIGHT_FAMILIES.flatMap((f) => f.fonts)

/** 精選與台文額外用到的字體 */
const EXTRA_FONTS: JfFont[] = [
  { id: 'jf-bunguan', name: 'jf 文源楷書', weight: 400 },
  { id: 'jf-kamabit', name: '柑仔蜜', weight: 700, fallback: 'sans' },
  { id: 'matsunoha-tc', name: '松韻', weight: 300, fallback: 'serif' },
  { id: 'tearsfont', name: '淚體', weight: 300 },
  { id: 'creamfont', name: '凝書體', weight: 400 },
  { id: 'twroadfont', name: '臺灣道路體', weight: 400, fallback: 'sans' },
  { id: 'burnfont', name: '激燃正體', weight: 900, fallback: 'sans' },
  // justfont 原始嵌入碼中斜體的 alias 也是 burnfont，會與正體互相覆蓋，所以改名 burnfont-italic
  { id: 'burnfont_italic', family: 'burnfont-italic', name: '激燃斜體', weight: 900, fallback: 'sans' },
  { id: 'lithue', name: '日花', weight: 400, fallback: 'sans' },
]

export const ALL_FONTS: JfFont[] = [...HANDWRITING_FONTS, ...WEIGHT_FONTS, ...EXTRA_FONTS]
const byId = new Map(ALL_FONTS.map((f) => [f.id, f]))
const font = (id: string) => byId.get(id)!
const weightIds = (family: string) => WEIGHT_FAMILIES.find((f) => f.family === family)!.fonts.map((f) => f.id)

/* ───────── 題目句子（含組合附加符號與擴充區漢字，修改時請保留原字元） ───────── */
export const PHRASES = [
  '今天也要好好吃飯',
  '下雨天適合想念一個人',
  '咖啡涼了，故事還沒說完',
  '把快樂寫在明信片上',
  '週末一起去海邊看夕陽',
  '謝謝你一直都在',
  '早安，今天天氣真好',
  '生日快樂，願你天天開心',
  '慢慢來，比較快',
  '再見了，夏天的風',
  '這杯奶茶半糖少冰',
  '山上的星星特別亮',
  '記得帶傘出門喔',
  '貓咪在窗邊睡午覺',
  '每個字都有自己的個性',
  '見字如面，展信平安',
  '人生就像一場旅行',
  '晚上吃火鍋好不好',
  '明天的事明天再說',
  '你是我最好的朋友',
  '老闆，來一碗牛肉麵',
  '努力的人運氣不會太差',
  '風吹過稻田的聲音',
  '請勿在教室內奔跑',
  '冬天最適合喝熱湯',
  '把握當下，珍惜眼前人',
  '搭上末班車回家',
  '外婆做的菜最好吃',
  '書桌上堆滿了回憶',
  '今天的月亮好圓',
  '聽說巷口開了新的麵包店',
  '一起去看煙火吧',
  '寫一封信給十年後的自己',
  '早點睡，不要熬夜',
  '雨停了，天空出現彩虹',
  '好想放一個長假',
]

export const TAIWANESE_PHRASES = [
  '好--ah，súi--ah，咱Tâi-oân！',
  '我會當kā玻璃吞--lo̍h-khì而且bē傷身體',
  '請手扞好勢，跤徛予在',
  'TÂI-OÂN HÚ-SIÂᴺ KÀU-HŌE-PÒ',
  '買賣算分，相請無論',
  'Âng súi, o͘ tōa-pān',
  'Ba̍k-tsiu khuànn-kuân, bô khuànn-kē.',
  '無通生食，哪有通曝乾',
  '教囝學泅，毋通教囝𬦰樹',
  '人𠢕，天咧做對頭',
  '扭掠 hô͘-lî 跳過 pîn-tōaⁿ ê 狗仔',
  '收瀾收 hōo 焦，hōo 你生一 ê 有𡳞脬',
  'Bē-hiáu thì-thâu, tú-tio̍h hô͘-chhiu.',
]

/** 台文字體出題時，用台文句子的機率 */
const TAIWANESE_PHRASE_RATE = 0.35

/* ───────── 字型辨識（混合）用的「字體家族」 ───────── */
export interface FontFam {
  key: string
  name: string
  fonts: JfFont[]
  /** 輕鬆難度用的標準字重 */
  standard: JfFont
  /** 手寫字 */
  hand: boolean
  /** 支援台文 */
  taiwanese: boolean
  /** 從哪個難度開始出現：1 輕鬆、2 標準、3 大師 */
  tier: number
}

const HAND_IDS = new Set(HANDWRITING_FONTS.map((f) => f.id))

function fam(name: string, ids: string[], standardId?: string): Omit<FontFam, 'taiwanese' | 'tier'> {
  const fonts = ids.map(font)
  return { key: ids[0]!, name, fonts, standard: font(standardId ?? ids[0]!), hand: ids.every((id) => HAND_IDS.has(id)) }
}

const FEATURED = [
  fam('蘭陽黑體', weightIds('jf-lanyanghei'), 'jf-lanyanghei-bold'),
  fam('蘭陽明體', weightIds('jf-lanyangming'), 'jf-lanyangming-regular'),
  fam('金萱', weightIds('jf-jinxuan'), 'jf-jinxuan-regular'),
  fam('金萱那提', weightIds('jf-jinxuanlatte'), 'jf-jinxuanlatte-regular'),
  fam('柑仔蜜', ['jf-kamabit']),
  fam('松韻', ['matsunoha-tc']),
  fam('淚體', ['tearsfont']),
  fam('凝書體', ['creamfont']),
  fam('臺灣道路體', ['twroadfont']),
  fam('激燃體', ['burnfont', 'burnfont_italic']),
  fam('粗線體', ['tsuhsianti']),
  fam('粒線體', ['lihsianti']),
  fam('胖西手寫體', ['justinbeaverfont-slim', 'justinbeaverfont-fluffy']),
  fam('日花', ['lithue']),
]

/** 支援台文的字體（原作台文模式的 18 套） */
const TAIWANESE = [
  ...['jf-lanyangming-light', 'jf-lanyanghei-bold', 'jf-jinxuan-ultralight', 'jf-jinxuanlatte-ultralight'],
  ...['jf-bunguan', 'jf-kamabit', 'tearsfont', 'creamfont', 'twroadfont', 'lithue', 'tsuhsianti', 'justinbeaverfont-slim'],
  ...['amafont', 'ennofont', 'lebifont', 'meiyifont', 'drechifont', 'duoduofont'],
]
const TAIWANESE_EXTRA = [
  fam('jf 文源楷書', ['jf-bunguan']),
  fam('阿瑪手寫體', ['amafont']),
  fam('宜農手寫體', ['ennofont']),
  fam('樂筆手寫體', ['lebifont']),
  fam('玫怡手寫體', ['meiyifont']),
  fam('追奇手寫體', ['drechifont']),
  fam('朵朵手寫體', ['duoduofont']),
]

/** 精選＋台文＋其餘手寫字，合成一個不重複的家族清單 */
export const MIX_FAMILIES: FontFam[] = (() => {
  const list: FontFam[] = []
  const seen = new Set<string>()
  const add = (f: Omit<FontFam, 'taiwanese' | 'tier'>, tier: number) => {
    if (f.fonts.some((x) => seen.has(x.id))) return
    f.fonts.forEach((x) => seen.add(x.id))
    list.push({ ...f, taiwanese: TAIWANESE.includes(f.key), tier })
  }
  // 精選、台文：每個難度都會出現（原作規則）
  FEATURED.forEach((f) => add(f, 1))
  TAIWANESE_EXTRA.forEach((f) => add(f, 1))
  // 其他手寫字：依熱門程度分難度
  HANDWRITING_FONTS.forEach((f) => add(fam(f.name, [f.id]), f.tier ?? 3))
  return list
})()

const TIER_OF: Record<FkDifficulty, number> = { easy: 1, normal: 2, master: 3 }
export const mixPool = (d: FkDifficulty) => MIX_FAMILIES.filter((f) => f.tier <= TIER_OF[d])
export const weightPool = (d: FkDifficulty) => WEIGHT_FAMILIES.filter((f) => d === 'master' || !f.masterOnly)

/* ───────── 模式設定 ───────── */
export const DIFFICULTY_LABELS: Record<FkDifficulty, string> = { easy: '輕鬆', normal: '標準', master: '大師' }

export interface FkRank {
  min: number
  title: string
  desc: string
}

export const FK_MODES: Record<
  FkMode,
  { label: string; desc: string; times: Record<FkDifficulty, number>; diffDesc: Record<FkDifficulty, string>; ranks: FkRank[] }
> = {
  mix: {
    label: '字型辨識',
    desc: '精選、台文、手寫字混在一起，看句子猜字體',
    times: { easy: 10, normal: 10, master: 10 },
    diffDesc: { easy: '標準字重・熱門字體', normal: '多種字重・加入新作', master: '全部字體・選到字重' },
    ranks: [
      { min: 0.9, title: '通靈之王', desc: 'justfont 的字你一眼就通靈，根本是字型圈的老朋友！' },
      { min: 0.7, title: '字型達人', desc: '黑體、明體、手寫字通通難不倒你，眼力相當可靠。' },
      { min: 0.5, title: '字體觀察家', desc: '已經抓到各款字體的特徵了，再多看幾次就能更上一層樓。' },
      { min: 0.3, title: '字體新手', desc: '開始分得出字體之間的差異了，多玩幾次會更準喔。' },
      { min: 0, title: '字體路人', desc: '每款字都長得很像？沒關係，這正是認識字體的開始！' },
    ],
  },
  weight: {
    label: '字重辨識',
    desc: '同一套字體，猜出是哪一個字重（分數加權較高）',
    times: { easy: 20, normal: 12, master: 8 },
    diffDesc: { easy: '每題 20 秒・字重差距大', normal: '每題 12 秒・隨機字重', master: '每題 8 秒・相鄰字重' },
    ranks: [
      { min: 0.9, title: '字重通靈王', desc: '差一級字重都逃不過你的眼睛，簡直是人體字重計！' },
      { min: 0.7, title: '字重達人', desc: '粗細拿捏精準，排版時的字重搭配一定很講究。' },
      { min: 0.5, title: '字重觀察家', desc: '已經抓到筆畫粗細的感覺了，多看幾套字會更準。' },
      { min: 0.3, title: '字重新手', desc: '相鄰字重真的很難分，多玩幾次眼睛會越來越敏銳。' },
      { min: 0, title: '字重路人', desc: '每個字重看起來都差不多？沒關係，這正是學習的開始！' },
    ],
  },
}

export const FK_ROUNDS = 10

/* ───────── 出題 ───────── */
export interface FkOption {
  id: string
  name: string
  /** 揭曉時用哪個字體顯示這個選項 */
  font: JfFont
  hand: boolean
}

export interface FkQuestion {
  font: JfFont
  answer: FkOption
  /** 補充說明（例如答案的字重） */
  note: string
  phrase: string
  hint: string
  options: FkOption[]
}

function shuffle<T>(arr: T[]): T[] {
  const a = arr.slice()
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1))
    ;[a[i], a[j]] = [a[j]!, a[i]!]
  }
  return a
}
const pick = <T>(arr: T[]): T => arr[Math.floor(Math.random() * arr.length)]!

/** 依序抽句子，用完再洗一次 */
function phraseDeck(list: string[]) {
  let deck: string[] = []
  return () => {
    if (!deck.length) deck = shuffle(list)
    return deck.pop()!
  }
}

function buildMix(d: FkDifficulty): FkQuestion[] {
  const pool = mixPool(d)
  const hands = pool.filter((f) => f.hand)
  const zh = phraseDeck(PHRASES)
  const tw = phraseDeck(TAIWANESE_PHRASES)
  const famOpt = (f: FontFam, shown: JfFont): FkOption => ({ id: f.key, name: f.name, font: shown, hand: f.hand })
  const fontOpt = (f: FontFam, x: JfFont): FkOption => ({ id: x.id, name: f.fonts.length > 1 ? x.name : f.name, font: x, hand: f.hand })

  return shuffle(pool)
    .slice(0, FK_ROUNDS)
    .map((f) => {
      const shown = d === 'easy' ? f.standard : pick(f.fonts)
      const phrase = f.taiwanese && Math.random() < TAIWANESE_PHRASE_RATE ? tw() : zh()
      let answer: FkOption
      let options: FkOption[]

      if (d === 'master') {
        // 大師：選項細分到字重，混入同一套的其他字重
        const siblingCount = Math.min(f.fonts.length - 1, pick([1, 2]))
        const siblings = shuffle(f.fonts.filter((x) => x !== shown)).slice(0, siblingCount)
        answer = fontOpt(f, shown)
        const picked = [answer, ...siblings.map((x) => fontOpt(f, x))]
        options = fillOthers(picked, f, pool, hands, (o) => fontOpt(o, pick(o.fonts)))
      } else {
        answer = famOpt(f, shown)
        options = fillOthers([answer], f, pool, hands, (o) => famOpt(o, o.standard))
      }
      return {
        font: shown,
        answer,
        note: d !== 'master' && f.fonts.length > 1 ? `（${shown.name}）` : '',
        phrase,
        hint: d === 'master' ? '這是哪一款字體、哪一個字重？' : '這是哪一款字體？',
        options: shuffle(options),
      }
    })
}

/** 補滿四個選項；答案是手寫字時，至少再放一個別的手寫字（選項裡手寫字 ≥ 2） */
function fillOthers(
  picked: FkOption[],
  answer: FontFam,
  pool: FontFam[],
  hands: FontFam[],
  make: (f: FontFam) => FkOption,
): FkOption[] {
  const out = [...picked]
  const used = new Set([answer.key])
  if (answer.hand && out.filter((o) => o.hand).length < 2) {
    const h = shuffle(hands.filter((x) => !used.has(x.key)))[0]
    if (h) {
      out.push(make(h))
      used.add(h.key)
    }
  }
  for (const o of shuffle(pool)) {
    if (out.length >= 4) break
    if (used.has(o.key)) continue
    out.push(make(o))
    used.add(o.key)
  }
  return out
}

function combinations<T>(items: T[], k: number): T[][] {
  if (k === 0) return [[]]
  const out: T[][] = []
  items.forEach((item, i) => combinations(items.slice(i + 1), k - 1).forEach((rest) => out.push([item, ...rest])))
  return out
}

/** 回傳 4 個由小到大的字重索引（含答案），難度決定彼此的距離 */
function pickWeightIndexes(count: number, answer: number, d: FkDifficulty): number[] {
  const others: number[] = []
  for (let i = 0; i < count; i++) if (i !== answer) others.push(i)
  if (d === 'master') {
    const starts: number[] = []
    for (let s = Math.max(0, answer - 3); s <= Math.min(answer, count - 4); s++) starts.push(s)
    const s = pick(starts)
    return [s, s + 1, s + 2, s + 3]
  }
  const asc = (a: number, b: number) => a - b
  if (d === 'normal') return [...shuffle(others).slice(0, 3), answer].sort(asc)
  // 輕鬆：在所有組合中挑「最小間距」最大的，讓字重盡量拉開
  const minGap = (idx: number[]) => Math.min(...idx.slice(1).map((v, j) => v - idx[j]!))
  const combos = combinations(others, 3).map((c) => [...c, answer].sort(asc))
  const widest = Math.max(...combos.map(minGap))
  return pick(combos.filter((c) => minGap(c) === widest))
}

function buildWeight(d: FkDifficulty): FkQuestion[] {
  const pool = weightPool(d)
  let fams: WeightFamily[] = []
  while (fams.length < FK_ROUNDS) fams = fams.concat(shuffle(pool))
  fams = fams.slice(0, FK_ROUNDS)
  // 盡量避免同一套字體連續出現
  for (let t = 0; t < 30 && fams.some((f, i) => i > 0 && f === fams[i - 1]); t++) fams = shuffle(fams)
  const used = new Set<string>()
  const zh = phraseDeck(PHRASES)
  return fams.map((f) => {
    const left = f.fonts.filter((x) => !used.has(x.id))
    const shown = pick(left.length ? left : f.fonts)
    used.add(shown.id)
    const idx = pickWeightIndexes(f.fonts.length, f.fonts.indexOf(shown), d)
    const opt = (x: JfFont): FkOption => ({ id: x.id, name: x.name, font: x, hand: false })
    return {
      font: shown,
      answer: opt(shown),
      note: '',
      phrase: zh(),
      hint: `這是「${f.title}」的哪一個字重？`,
      options: idx.map((i) => opt(f.fonts[i]!)),
    }
  })
}

export function buildQuestions(mode: FkMode, d: FkDifficulty): FkQuestion[] {
  return mode === 'weight' ? buildWeight(d) : buildMix(d)
}
