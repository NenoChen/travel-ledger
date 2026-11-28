# 旅途帳本

GitHub Pages 用的靜態 PWA，無須安裝套件或建置。

## 部署到 GitHub Pages

1. 建立 GitHub repository，例如 `travel-ledger`。使用 GitHub Free 時可建立公開 repository。
2. 把解壓縮後的內容上傳至 `main` 分支根目錄。確認 `index.html`、`sw.js`、`manifest.webmanifest` 同層，保留 `icons/` 目錄及 `.nojekyll`。
3. 到 Settings → Pages，選擇 Deploy from a branch → `main` → `/(root)` → Save。
4. 部署完成後，從 Pages 設定頁開啟 HTTPS 網址。

## 使用方式

- 日常帳本按月份統計，旅行帳本按旅程統計。
- 旅行日期供顯示參考。機票或住宿若在出發前付款，也能記入旅程。
- 外幣以手動輸入的「每 1 單位外幣折合台幣」匯率逐筆換算，以換算後的台幣分加總。
- 點一筆明細即可編輯或刪除。可篩選分類明細，頁首總額及分類小計仍顯示全帳本範圍。
- 首次連線開啟，等「備份與安裝」顯示離線功能已就緒。iPhone 和 iPad 可從 Safari 的分享選單加入主畫面。
- 資料存於目前裝置與瀏覽器的本機儲存。換裝置、瀏覽器或網站路徑前，請先匯出 JSON，再於新位置還原。還原會取代該位置現有資料。請勿將私人備份上傳到公開 repository。

## 開發

以 `python3 -m http.server 8000` 啟動，開啟 `http://localhost:8000/`。
改動前端資產後請更新 `sw.js` 的快取版本，發布後關閉舊分頁或已安裝的 App，再重新開啟可啟用新版。
