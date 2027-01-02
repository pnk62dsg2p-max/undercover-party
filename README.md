# 誰是臥底 Online V7

## V7 題庫升級
- 9 大分類，每類 300 組配對，共 2,700 組內建題目。
- 分類：地理、影音、卡通電影、人物、物品、歷史、生活日常、自然生物、綜合。
- 可勾選多個分類或全選混合抽題；可新增自訂配對題目。
- 支援 4–8 人、臥底與白板人數設定、平民自動計算、討論計時、投票與重連。

## Deploy to Render
1. 將本專案所有檔案上傳至 GitHub repository 根目錄，保留 `public` 資料夾結構。
2. Commit changes 到 `main`。
3. Render Web Service 使用該 GitHub repository，Build Command `npm install`，Start Command `npm start`。
4. 在 Render 手動部署選單選擇 Deploy latest commit；若已開啟 Auto-Deploy，commit 後會自動部署。

## Local
```bash
npm install
npm start
```

伺服器房間資料存放於記憶體，服務重新啟動後房間會清空。


## V7 題庫語言規則
- 一般英文縮寫與外來詞改為繁體中文表達。
- 外國人物與作品名稱保留正式名稱或台灣通行名稱（例如 C羅、J.K.羅琳、哆啦A夢）。


V7 新增同一支手機輪流看牌模式；原本 Socket.IO 多人連線模式保留。內建題庫每分類 600 組，共 5,400 組。
