# 霓虹牌管理後台

- 此倉庫是管理網站唯一來源，與 neoncard 遊戲、官網、啟動器分開維護。
- 同一 Firebase 專案，Spark 架構；不新增付費服務、Functions、Storage 或付款方式。
- 管理者需 Firebase password provider 及受保護 reportAdmins UID 名單，不使用 users.admin；禁止將密碼、私鑰或 token 寫入原始碼、文件、測試輸出。
- 玩家資料目前僅供查閱；處分維持案件、事件、私有處分與最小玩家通知原子保存，禁止一般玩家修改，事件不可覆寫刪除。
- 視覺測試使用 localhost:4175 與 Codex 內建瀏覽器，桌面與390px手機。可由遊戲的 scratch/preview-server.cjs 或本倉庫 npm run dev 提供，先確認佔用者。
- npm test 使用 localhost Auth9098／Firestore8085 Emulator；不以正式玩家做寫入測試。
- npm run build 僅複製5份 runtime 至 dist。只部署 dist，不公開測試、工具、規則、指南、node_modules 或 artifacts。
- Firebase 規則／索引須先與最新正式規則合併；本倉庫 firebase 是測試與部署準備用快照，不因網站發布而自動覆蓋遊戲規則。
- 發布及雲端設定需使用者明確授權。2026-12-16已依要求完成Firebase與後台設定；不得因此順便發布遊戲、www、Android，或在未讀最新雲端規則時直接覆蓋。
- 正式Firestore App Check實查UNENFORCED，後台使用Enterprise token，UID規則強制授權；不要依舊指南假定全站已強制，也不要未驗證原遊戲就擅自切換。詳見docs/activation-2026-12-16.md。
