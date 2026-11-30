# 2027 台灣行事曆

台灣 2027 年（民國 116 年）政府行政機關辦公日曆，給上班族用的排假小工具。純 HTML／CSS／JavaScript，不需要安裝或建置，直接打開 `index.html` 就能用，也可以放到 GitHub Pages。

## 功能

| 分頁 | 功能 |
| --- | --- |
| 總覽 | 下一個假期倒數、全年統計（放假 121 天、上班 244 天、每月上班天數）、連假清單（含補假說明與倒數）、「差一點就連起來」清單 |
| 月曆・拼假 | 12 個月全年月曆，國定假日、補假、週末、特休分色；點日期看放假原因；「點選請假」可以多日選取（點起點、再點終點，可跨月；電腦可按住滑鼠拖曳）或單日點選，即時計算連休與 CP 值，並建議「再請 1～2 天就能連休 N 天」 |
| 請假規劃 | 請假配置器（特休天數、分散／集中、避開月份、指定要休的日期）、CP 值排行榜、特休餘額追蹤 |
| 工具・分享 | 工作天計算機、匯出 .ics（Google／Apple／Outlook）、產生休假計畫圖片、分享連結 |
| 排班設定 | 週休二日（預設）、固定休星期幾、輪班循環（做四休二等），可選擇國定假日是否放假，也能逐日調整 |

設定和請假計畫存在瀏覽器的 localStorage，不會上傳到任何地方。

## 網站

GitHub Pages：<https://saltsearookie.github.io/calendar/>

第一次需要在 GitHub 開啟：repo 的 **Settings → Pages → Build and deployment**，Source 選 **Deploy from a branch**，分支選 `claude/taiwan-2027-calendar-features-umw4ni`（之後若合併到 `main` 就改選 `main`），資料夾選 `/ (root)`，按 Save。約 1～2 分鐘後網址就能打開。

## 向作者許願

「向作者許願」分頁透過 [FormSubmit](https://formsubmit.co/) 把內容寄到 `js/config.js` 裡的 `wishEmail`。

- 第一次有人送出時，FormSubmit 會寄一封 **Confirm your email** 到該信箱，點信裡的按鈕啟用後，之後的許願才會寄到。
- 啟用後 FormSubmit 會給一組隨機代碼，可以把 `wishEndpoint` 改成 `https://formsubmit.co/ajax/<代碼>`，信箱就不會出現在網頁原始碼裡。
- 送不出去時，頁面也提供「用自己的信箱寄」。

## Google 登入設定（雲端存檔）

使用者登入後，計畫會存到他自己 Google 雲端硬碟的應用程式專用資料夾（`drive.appdata` 權限，看不到其他檔案）。需要作者建立一次 OAuth 用戶端 ID：

1. 到 [Google Cloud Console](https://console.cloud.google.com/) 建立專案。
2. 「API 和服務 → 程式庫」啟用 **Google Drive API**。
3. 「OAuth 同意畫面」：使用者類型選「外部」，填應用程式名稱、支援信箱；範圍加入 `.../auth/drive.appdata`、`openid`、`email`、`profile`。
4. 「憑證 → 建立憑證 → OAuth 用戶端 ID」，類型選「網頁應用程式」，**已授權的 JavaScript 來源**填 `https://saltsearookie.github.io`。
5. 把用戶端 ID（`xxxx.apps.googleusercontent.com`）填到 `js/config.js` 的 `googleClientId`。
6. 同意畫面在「測試中」狀態時，只有加進「測試使用者」的帳號能登入；要開放給所有人，按「發布應用程式」。

`googleClientId` 留空時，雲端存檔會顯示「即將開放」，其他功能不受影響。

## 資料來源

行政院人事行政總處核定的《116 年（2027 年）政府行政機關辦公日曆表》：全年放假 121 天、3 天以上連假 9 個、沒有補行上班日。資料在 `js/data.js`，之後年份可以照同樣格式新增。

## 檔案

- `index.html`：頁面
- `css/style.css`：樣式（支援深色模式、手機版）
- `js/data.js`：2027 假日資料
- `js/core.js`：計算核心（排班模型、連假、請假配置器、工作天、ICS），不依賴 DOM
- `js/app.js`：介面
- `test/core.test.js`：測試，執行 `node --test test/*.test.js`
