/**
 * 現在是不是在「遊戲畫面」裡（開始遊戲後到結算畫面，不含登入／選代號）。
 * 四個遊戲的遊戲畫面 <main> 都有 data-in-game。
 * 2026-12-09 使用者要求：遊戲中 F（全螢幕）、M（靜音）按鍵無效，避免玩家誤按。
 */
export function inGame(): boolean {
  return typeof document !== 'undefined' && !!document.querySelector('[data-in-game]')
}
