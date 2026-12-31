/**
 * 分合活字題庫（2026-12-31 使用者指定的 9 組 × 5 字）。
 *
 * 每組是同一個部件、五個字；字和部件都是遊戲開始時直接從字型切出來的（utils/huoziEngine.ts），沒有圖檔。
 * box＝這個字的部件範圍 [左, 上, 右, 下]（字框 0–1000）。整塊都在範圍裡的筆畫就是部件，其他是剩下的字。
 *
 * 換字、加字、換字型都要重新量 box，而且要先確認：
 * - 字型真的有這個字（缺字時瀏覽器會拿系統字代替，看起來像有）。例如金萱沒有「嶌鄥鏠」、粉圓沒有「鯦」。
 * - 部件和旁邊的筆畫沒有相連。相連的字切不開，不能出題（例如粉圓的「費」、蘭陽黑體的「燒」、金萱半糖的「鍘」）。
 */
export interface HuoziFont {
  /** 畫面上顯示的字型名稱 */
  name: string
  family: string
  weight: number
  /** justfont 的字體名稱；沒有＝用專案內的粉圓（不用網路） */
  jf?: string
}

export interface HuoziSet {
  id: string
  part: string
  font: HuoziFont
  chars: { ch: string; box: [number, number, number, number] }[]
}

const LANYANG: HuoziFont = { name: '蘭陽黑體 W7', family: 'jf-lanyanghei', weight: 700, jf: 'jf-lanyanghei-bold' }
const JINXUAN: HuoziFont = { name: '金萱 半糖', family: 'jf-jinxuan', weight: 500, jf: 'jf-jinxuan-medium' }
/** 「鍘」從四分糖開始，金和貝就連在一起切不開；二分糖切得開，鍘和鑰的差異也最明顯 */
const JINXUAN_LIGHT: HuoziFont = { name: '金萱 二分糖', family: 'jf-jinxuan', weight: 200, jf: 'jf-jinxuan-light' }
const LATTE: HuoziFont = { name: '金萱那提 半糖', family: 'jf-jinxuanlatte', weight: 500, jf: 'jf-jinxuanlatte-medium' }
const CREAM: HuoziFont = { name: '凝書體', family: 'creamfont', weight: 400, jf: 'creamfont' }
/** family 要和 utils/zuziEngine.ts 的 ZUZI_FONT 一樣（同一個字型檔） */
const HUNINN: HuoziFont = { name: '粉圓', family: 'ZuziGlyph', weight: 400 }

export const HUOZI_SETS: HuoziSet[] = [
  {
    id: 'mu',
    part: '木',
    font: LANYANG,
    chars: [
      { ch: '朵', box: [105, 385, 892, 908] },
      { ch: '森', box: [125, 95, 877, 490] },
      { ch: '枯', box: [93, 92, 443, 907] },
      { ch: '極', box: [92, 95, 415, 908] },
      { ch: '林', box: [90, 95, 485, 908] },
    ],
  },
  {
    id: 'ri-lanyang',
    part: '日',
    font: LANYANG,
    chars: [
      { ch: '昔', box: [258, 507, 740, 907] },
      { ch: '旨', box: [233, 477, 763, 912] },
      { ch: '是', box: [282, 133, 717, 445] },
      { ch: '旦', box: [260, 148, 737, 720] },
      { ch: '旱', box: [258, 132, 740, 445] },
    ],
  },
  {
    id: 'huo',
    part: '火',
    font: LATTE,
    chars: [
      { ch: '災', box: [102, 410, 897, 917] },
      { ch: '炎', box: [142, 85, 868, 548] }, // 上面的火
      { ch: '灶', box: [98, 92, 477, 917] },
      { ch: '燒', box: [100, 83, 428, 917] },
      { ch: '焙', box: [102, 93, 452, 917] },
    ],
  },
  {
    id: 'niao',
    part: '鳥',
    font: JINXUAN,
    chars: [
      { ch: '鵝', box: [482, 82, 888, 902] },
      { ch: '鳧', box: [113, 73, 887, 703] },
      { ch: '鷲', box: [108, 388, 892, 923] },
      { ch: '鴻', box: [390, 85, 883, 908] },
      { ch: '鴕', box: [107, 85, 523, 908] },
    ],
  },
  {
    id: 'jin',
    part: '金',
    font: JINXUAN_LIGHT,
    chars: [
      { ch: '釭', box: [100, 83, 475, 862] },
      { ch: '鏡', box: [93, 90, 453, 863] },
      { ch: '鍘', box: [102, 85, 420, 863] },
      { ch: '鑰', box: [97, 92, 427, 858] },
      { ch: '針', box: [93, 82, 542, 875] },
    ],
  },
  {
    id: 'shui',
    part: '氵',
    font: JINXUAN,
    chars: [
      { ch: '江', box: [102, 95, 360, 872] },
      { ch: '溯', box: [95, 97, 305, 893] },
      { ch: '波', box: [105, 102, 348, 870] },
      { ch: '瀲', box: [103, 90, 332, 860] },
      { ch: '菠', box: [113, 262, 350, 892] },
    ],
  },
  {
    id: 'yu',
    part: '魚',
    font: CREAM,
    chars: [
      { ch: '蘇', box: [108, 225, 518, 895] },
      { ch: '薊', box: [108, 225, 575, 895] },
      { ch: '魯', box: [102, 85, 863, 675] },
      { ch: '鯨', box: [88, 93, 460, 888] },
      { ch: '鰹', box: [82, 93, 405, 887] },
    ],
  },
  {
    id: 'bei',
    part: '貝',
    font: HUNINN,
    chars: [
      { ch: '買', box: [105, 403, 893, 922] },
      { ch: '賣', box: [108, 532, 890, 922] },
      { ch: '貴', box: [112, 475, 887, 920] },
      { ch: '賢', box: [108, 505, 890, 922] },
      { ch: '圓', box: [248, 435, 755, 825] },
    ],
  },
  {
    id: 'ri-huninn',
    part: '日',
    font: HUNINN,
    chars: [
      { ch: '昭', box: [145, 182, 395, 795] },
      { ch: '照', box: [158, 163, 410, 678] },
      { ch: '明', box: [145, 183, 437, 780] },
      { ch: '萌', box: [150, 358, 442, 815] },
      { ch: '暇', box: [137, 182, 348, 797] },
    ],
  },
]

let last = ''
/** 隨機抽一組，不和上一局重複。offline：只抽不用網路的（專案內的粉圓） */
export function pickHuoziSet(offline = false): HuoziSet {
  const pool = HUOZI_SETS.filter((s) => (!offline || !s.font.jf) && s.id !== last)
  const s = pool[Math.floor(Math.random() * pool.length)]!
  last = s.id
  return s
}
