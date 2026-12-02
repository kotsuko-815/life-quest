# LIFE QUEST (PWA)

GitHub → Vercel にデプロイして、iPhone のホーム画面アプリとして使います。

## デプロイ手順
1. このフォルダ一式を GitHub リポジトリに push（ルート直下に index.html が来る形）
2. Vercel で「Add New → Project」→ リポジトリを Import
   - Framework Preset: **Other**
   - Build Command / Output Directory: 空欄のまま（静的サイト）
3. Deploy → 発行された https:// の URL を iPhone の **Safari** で開く
4. 共有ボタン → 「ホーム画面に追加」

## 更新したとき
`sw.js` の `CACHE_VERSION`（例: life-quest-v1 → v2）を上げて push すると、確実に新しい版に切り替わります。

## 注意
- データは localStorage 保存（端末・ブラウザごと）。ホーム画面アプリは Safari とは別領域のため、
  Safari で入れたデータはホーム画面版には引き継がれません。引っ越しは「JSONバックアップ」→「復元」で。
