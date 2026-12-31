export type GameId = 'match' | 'zuzi' | 'bingo' | 'wiki' | 'fontking' | 'huozi'

/** solo＝單人、duel＝同一台裝置兩人對戰 */
export type PlayMode = 'solo' | 'duel'

/** 畫面上的玩家（同一台裝置：1P／2P） */
export interface Player {
  code: string
  name: string
}
