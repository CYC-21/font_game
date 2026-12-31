# 電字遊樂場｜通用版

從活動版（`../電子遊樂場/`，字戀小聚 #124）改出來的長期版本：給一般老師、線上不特定使用者玩。
Nuxt 3（SPA）＋ Tailwind，**沒有後端**，可以直接放到 GitHub Pages 這類靜態網站空間。

## 和活動版的差別（2026-12-14 定）

- 不做總分、排行榜、代號、後台、頒獎；成績不上傳。
- 每個遊戲各自記「這台裝置的最佳紀錄」（瀏覽器 localStorage，`composables/useBest.ts`），只記單人；雙人只分勝負、不記紀錄。清除瀏覽資料、無痕模式、換裝置都會看不到。
- 全部單機：雙人＝同一台裝置輪流。
- 不支援手把（電腦仍可用鍵盤）；手機可玩。
- 盲字在背這版先不放（程式在活動版）。
- 通靈之王（2026-12-23 加入，原作者陳建中同意放進公開版）：單人，需要網路（字型即時從 justfont 載入）。題庫、出題規則和活動版相同（`utils/fontkingBank.ts`）。計分（`utils/scoring.ts` 的 `FONTKING`）：每題答對 55＋速度最多 30＋連擊每題多 5、最多 20，再乘難度加權，滿分 900～1200，不封頂。和活動版不同的地方：畫面上的分數就是記錄的分數（活動版的 SCORE 和積分是兩套）；兩種模式、三種難度共用一筆最佳紀錄（分數已依難度加權）；字型連不上時請玩家重試，不用系統字體硬玩。作者感謝（`components/FontkingCredit.vue`，連到 https://kiantiong.com）放在選單和結算畫面，不要收進規則。成績圖會畫出每一題的句子（用題目的字體）、玩家的選擇和正解。
- 文字風景（2026-12-14 加入）：單人，需要網路（條目即時從中文維基百科抓）；過關才記最佳紀錄，沒走到不記分。題庫在 `assets/wiki/題庫.md`，最短步數表 `assets/wiki/distances.json`（活動版的 17×14 組＋2026-12-15 新增起點 30、終點 16，現在 47×30 組，步數全部算完；2026-12-18 再新增終點 20 個，確定不了步數的 31 組不出題）。
- 文字風景難度（2026-12-17 定）：看這一題最少要幾步，入門級 2～3 步、困難級 4～6 步、挑戰級 7～10 步；每級的限時、分數在 `utils/scoring.ts` 的 `WIKI_LEVELS`，最佳紀錄分開記。目前入門級 2144 組、困難級 143 組（都是 4 步）；挑戰級沒有題目，選單上不顯示（有題目就會自動出現）。選單和遊戲規則不顯示各級的步數範圍。全部組合的步數與示範路線見 `文字風景_最短路徑總表.md`。

## 遊戲

| 遊戲 | 路徑 | 模式 | 最佳紀錄 |
|---|---|---|---|
| 字力測驗 | `/play/match` | 單人／雙人（同裝置輪流） | 分數（越高越好） |
| 工人智慧 | `/play/zuzi` | 單人 | 分數（越高越好） |
| 字體 X 光（九宮格） | `/play/bingo` | 單人／雙人圈圈叉叉（同裝置輪流） | 秒數（越少越好，答錯加秒） |
| 文字風景 | `/play/wiki` | 單人（需要網路） | 分數（越高越好，沒走到不記） |
| 通靈之王 | `/play/fontking` | 單人（需要網路） | 分數（越高越好） |
| 分合活字 | `/play/huozi` | 單人（沒有網路時只有粉圓的 2 組） | 分數（越高越好） |

規則與參數集中在 `utils/scoring.ts`；遊戲清單在 `utils/games.ts`。

結算畫面有「⬇ 存成圖片」：在瀏覽器裡用 canvas 畫成績圖（`utils/shareCard.ts`），手機跳系統分享選單（可存相簿、傳 LINE），電腦直接下載 PNG。不經過任何伺服器。
成績圖固定 1080×1920（9:16，限時動態）；主要內容都在正中間 1080×1350（4:5）的安全區（有外框的那塊），裁成 4:5 貼文也不會切到，內容太長會整塊等比縮小。安全區外只有日期、網址、justfont。

## 全站固定元素

- 左下角「justfont」（`components/JfMark.vue`，點了另開分頁到官網）。
- 右下角「聲音 開／關」（`components/SoundToggle.vue`），電腦旁邊還有「全螢幕」。
- 遊戲畫面底部中間是背景音樂 credit。
- 動態背景（`components/ArcadeBg.vue`：漸層、星空、往前移動的網格）墊在最底層（`z-index: -1`）。底色只能設在 `html`，`body` 不要設背景色，否則會把它整個蓋住。疊在網格上的小字要墊半透明底色。

## 孤行寡字

全站預設 `text-wrap: balance`（`assets/css/main.css`），短字各行等長、不會最後一行只剩一兩個字；文字風景的維基長段落用 `pretty`。遊戲規則（`.rules`）也用 `pretty`（`balance` 會讓長句提早斷行），清單加 `v-no-orphan`（`plugins/no-orphan.ts`）把每條最後 5 個字黏在一起。成績圖在 `utils/shareCard.ts` 的 `wrap()`／`wrapItems()` 另外處理（最後一行太短就從上一行借字；路線只在條目之間換行）。新增文字時不要用 `<br>` 硬斷，交給瀏覽器排。

## 手機

- 直向（高比寬長）時各遊戲會換成手機版面（各頁的 `@media (max-aspect-ratio: 4/5)`）。
- 工人智慧在觸控螢幕下方有 ◀ ▶ ▼ 停住 按鈕；點盤面也是停住。整頁不能長按選取（按在按鈕旁邊時才不會誤選文字），做法是 `useHead` 在 body 掛 `no-select`（`assets/css/main.css`）。
- 工人智慧計分（2026-12-15）：吻合分最多 800＋時間加分最多 200。時間加分＝每塊跟「不加速」相比省下的時間比例 × 該字吻合程度，各字加權平均（`utils/scoring.ts` 的 `ZUZI`）。這之前的最佳紀錄是純吻合度算的（滿分也是 1000），可能比新算法高。
- `kb-only`／`touch-only` class（`assets/css/main.css`）：鍵盤說明只在電腦顯示、手機按鈕只在觸控螢幕顯示。

## 字力測驗的題庫

4×4 盤面：每局從 `assets/cards/same-style/` 隨機抽 7 組，加上 2 張機會牌，限時 3 分鐘（`utils/matchDeck.ts`、`composables/useMatchGame.ts`）。
翻開的牌放大顯示在盤面旁的比對區（`components/match/MatchStage.vue`，寬螢幕在右邊、直向手機在盤面下方），最後兩張留到下一次翻牌；配對成功會顯示字型名稱，結算列出整局的字型。

通用版特效減量（以順暢優先）：粒子／彩帶約三分之一、不震畫面不閃光，設定在 `composables/useGameFx.ts` 的 `FX_AMOUNT`、`FX_SHAKE`、`FX_FLASH`。

檔名就是字型名稱：`源石黑體 a.jpg`＋`源石黑體 b.jpg` 一組（2026-12-14 起，目前 24 組）。舊格式 `pair-01-a-字型名稱.jpg` 也還能讀。詳見該資料夾的 README。

## 字體 X 光（九宮格）的題組

題組放在 `assets/bingo/<題組代號>/`，每局隨機一組，丟進去就會出現，不用改程式（`utils/bingoBank.ts`）。

新增一組：準備一個資料夾，放 9 張字面與 9 張「字面＋紫色骨架」（檔名照舊版九宮格的規則）：

```
字1.jpg ～ 字9.jpg                 字面（正方形、白底黑字）
對應字骨架1.jpg ～ 對應字骨架9.jpg   同編號的字面＋紫色（約 #9628F0）骨架線
```

再執行（需要 Python 3 與 Pillow）：

```bash
python3 scripts/bingo_import.py <素材資料夾> <題組代號> --title 題組名稱
```

會產生 `face-N.jpg`、`solved-N.jpg`、`bone-N.png`（自動把紫色骨架線抽成透明圖）和 `meta.json`。目前有一組：`zi`（「字」）。

## 分合活字的題庫

每局隨機一組：五個字都少了同一個部件，把切下來的五片放回去，全部放好才能按「確認」。題庫在 `utils/huoziBank.ts`（2026-12-31 使用者指定）：

| 部件 | 字型 | 字 |
|---|---|---|
| 木 | 蘭陽黑體 W7 | 朵森枯極林 |
| 日 | 蘭陽黑體 W7 | 昔旨是旦旱 |
| 火 | 金萱那提 半糖 | 災炎灶燒焙（炎是上面的火） |
| 鳥 | 金萱 半糖 | 鵝鳧鷲鴻鴕 |
| 金 | 金萱 二分糖（半糖的鍘切不開） | 釭鏡鍘鑰針 |
| 氵 | 金萱 半糖 | 江溯波瀲菠 |
| 魚 | 凝書體 | 蘇薊魯鯨鰹 |
| 貝 | 粉圓 | 買賣貴賢圓 |
| 日 | 粉圓 | 昭照明萌暇 |

- 沒有圖檔：遊戲開始時直接從字型切（`utils/huoziEngine.ts`）。相連的筆畫算一塊，整塊都在題庫的 `box` 範圍裡就是部件。
- 換字、換字型前先確認兩件事：字型真的有這個字（缺字時瀏覽器會用系統字代替，看不出來），而且部件沒有和旁邊的筆畫相連（例如「費」切不開）。之後重新量 `box`。
- 每一片都一定要放回自己的字才算對，長得再像也不能互換（2026-12-31 使用者決定）。換字時要避開幾乎一模一樣的部件。
- 計分（`utils/scoring.ts` 的 `HUOZI`）：每個字第一次確認就放對 160 分，之後 100、60、30；時間加分最多 200（20 秒內全拿，120 秒歸零）。滿分 1000。

## 開發

```bash
npm install
npm run dev
```

打包成靜態網站：`npm run generate`，輸出在 `.output/public/`。
放在子路徑（例如 GitHub Pages 的 `/<repo>/`）時，打包前設定 `NUXT_APP_BASE_URL=/<repo>/`。

### GitHub Pages（自動部署）

`.github/workflows/deploy.yml`：**推到 main 分支才會部署**，平常在本機改、不推，網站不會動。

1. 用 GitHub Desktop 把這個資料夾建成 repo 並 Publish（`node_modules`、`.nuxt`、`.output` 已在 `.gitignore`，不會上傳）。
2. 第一次：GitHub 網頁 → repo → Settings → Pages → Source 選「GitHub Actions」。
3. 之後確定是穩定版再 Push origin，約 2–3 分鐘網站更新，網址 `https://<帳號>.github.io/<repo 名稱>/`。進度看 Actions 分頁；打包失敗時網站維持上一版。
4. 把 `<帳號>.github.io` 加進 justfont 後台的允許清單（通靈之王、工人智慧、分合活字的網路字型）。

想先存檔但不更新網站：在 GitHub Desktop 只 Commit、不 Push；或推到別的分支（只有 main 會部署）。

## 字型與音樂

- 工人智慧、通靈之王、分合活字用 justfont 網路字型（`utils/jfWebfont.ts`；字體清單在 `utils/zuziEngine.ts` 的 `ZUZI_WEBFONTS`、`utils/fontkingBank.ts`、`utils/huoziBank.ts`）。正式網址要加進 justfont 後台的允許清單；連不上時工人智慧、分合活字改用專案內的粉圓，通靈之王會請玩家重試。

## 字型授權

| 字型 | 檔案 | 授權 | 授權檔 |
|---|---|---|---|
| 俐方體11號 Cubic 11（介面字） | `assets/fonts/cubic-11/` | SIL OFL 1.1 | `assets/fonts/cubic-11/OFL.txt`，網站 `/fonts/cubic-11/OFL.txt` |
| jf open 粉圓 2.1（工人智慧的備用字、分合活字） | `assets/zuzi/huninn.ttf` | SIL OFL 1.1（漢字部分源自 Kosugi Maru，Apache-2.0） | `assets/zuzi/OFL.txt`，網站 `/fonts/jf-openhuninn/OFL.txt` |

粉圓來源：https://github.com/justfont/open-huninn-font （`font/jf-openhuninn-2.1.ttf` 原檔，只改檔名）。
OFL 規定：散布時要附上授權檔；不能單獨販售字型；若修改字型，不能沿用保留名稱「open huninn」「huninn」。
- 背景音樂在 `assets/bgm/`（原檔複製、只改檔名），credit 顯示在遊戲畫面底部（`utils/bgm.ts`）：
  - 工人智慧：Eric Skiff - A Night Of Dizzy Spells
  - 字力測驗：Jeremy Blake - Powerup!
  - 字體 X 光、通靈之王：Kubbi - Digestive biscuit（共用 `bingo.mp3`）
  - 文字風景、分合活字：Joshua McLean - Mountain Trials（共用 `wiki.mp3`）
- 音效沿用活動版；活動版的音效測試頁 `/sound`（連到管理後台）通用版已拿掉（2026-12-15）。**聲音預設關閉**（音效和背景音樂都是）：右下角「聲音」按鈕（手機也能按）或 M 鍵打開，選擇記在這台裝置（localStorage `arcade.sound`）。遊戲中也可以按右下角按鈕切換（M 鍵在遊戲中無效，避免誤按）。
