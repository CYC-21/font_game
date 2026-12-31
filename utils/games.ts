import type { GameId } from '~/types'

export interface GameMeta {
  id: GameId
  title: string
  subtitle: string
  path: string
  tags: string[]
  /** 可以同一台裝置兩人對戰 */
  duel: boolean
  /** 最佳紀錄怎麼比：high＝分數越高越好、low＝秒數越少越好 */
  better: 'high' | 'low'
}

export const GAMES: GameMeta[] = [
  {
    id: 'match',
    title: '字力測驗',
    subtitle: '同個風格對對碰',
    path: '/play/match',
    tags: ['單人', '雙人'],
    duel: true,
    better: 'high',
  },
  {
    id: 'zuzi',
    title: '工人智慧',
    subtitle: '對準落下的字塊，拼回原字',
    path: '/play/zuzi',
    tags: ['單人'],
    duel: false,
    better: 'high',
  },
  {
    id: 'bingo',
    title: '字體 X 光',
    subtitle: '幫文字找到正確的骨架',
    path: '/play/bingo',
    tags: ['單人', '雙人'],
    duel: true,
    better: 'low',
  },
  {
    id: 'wiki',
    title: '文字風景',
    subtitle: '限時內，只點連結從起點走到終點',
    path: '/play/wiki',
    tags: ['單人', '需要網路'],
    duel: false,
    better: 'high',
  },
  {
    id: 'fontking',
    title: '通靈之王',
    subtitle: '一眼認出 justfont 字體',
    path: '/play/fontking',
    tags: ['單人', '需要網路'],
    duel: false,
    better: 'high',
  },
  {
    id: 'huozi',
    title: '分合活字',
    subtitle: '同一個部件，放回它的字',
    path: '/play/huozi',
    tags: ['單人'],
    duel: false,
    better: 'high',
  },
]

export function getGame(id: string): GameMeta | undefined {
  return GAMES.find((g) => g.id === id)
}
