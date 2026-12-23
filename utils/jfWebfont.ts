/**
 * justfont 網路字型的授權設定（通靈之王、工人智慧用）。
 *
 * 2026-12-08 改用新版載入器（utils/jfLoader.ts，移植自 小聚 124/webfont/）：只需要專案編號。
 * justfont 會比對「目前網址（含 port）」：活動網址與本機測試網址 http://localhost:3124
 * 都要在 justfont 後台加進允許清單，否則會拿不到字型（遊戲照樣能玩，改用系統字體顯示）。
 *
 * 各字體的 justfont 名稱＝utils/fontkingBank.ts 字型表的 id；font-family＝family（沒填就是 id）。
 */
export const JF_WEBFONT = {
  /** justfont 專案編號 */
  projectId: '58317',
  /** 等字型服務回應最多幾毫秒 */
  timeoutMs: 10000,
}

export const jfConfigured = () => !!JF_WEBFONT.projectId
