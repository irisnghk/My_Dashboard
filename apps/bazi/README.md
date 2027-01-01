# 八字命盤 BaZi Chart

單檔網頁版八字排盤（繁中／English）：四柱、十神、五行、身強身弱、健康分析、大運流年、干支合沖刑害，另有可選 AI 運程分析。

## 部署（GitHub Pages）
1. 建立新 repo，將本資料夾所有檔案上傳到 repo 根目錄（`index.html` 必須在根目錄）。
2. Repo → **Settings → Pages** → Source 選 **Deploy from a branch** → Branch 選 `main` / `(root)` → Save。
3. 約 1 分鐘後可用 `https://<你的username>.github.io/<repo名>/` 開啟。

## iPhone 使用
- 用 Safari 開啟上面網址 → 分享 → **加入主畫面**，即成 app 圖示。
- 匯出 PDF：按「匯出 PDF」→ 分享表單 → **列印** → 兩指放大預覽 → 分享 → 儲存到檔案。

## AI 運程分析
- 需要自己嘅 Anthropic API Key（`sk-ant-…`），喺「命盤」頁底輸入。
- Key 只存喺你部機嘅瀏覽器 localStorage，**唔好寫入 repo 或程式碼**。
- 干支關係列表唔使 API Key。

## 資料
- 已儲命盤同 API Key 都係儲喺瀏覽器本機，換瀏覽器／清除網站資料就會消失。
