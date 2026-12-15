# 霓虹牌管理後台獨立發布

- 網址：<https://neoncardmanager.netlify.app>
- 倉庫：<https://github.com/ythsc0529/neoncardmanager>
- 本機唯一來源：`D:/專案/neoncardmanager`。
- 應用來源提交：`1aa861bcaf85943a2543a8b46c803c3d46d93991`，已推送main。
- Netlify site：`526d622f-c708-4146-b49c-aa51b96b6bfa`，deploy：`6b210534b241965527c35c01`，production／ready，臺北2026-12-15 17:15:32建立。

使用者明確授權獨立後台GitHub及網站。只發布dist五份靜態runtime，沒有遊戲、www、Android或Firebase規則部署，沒有變更付款或升級Firebase方案。網站目前手動部署，尚未接Git自動部署；僅推GitHub不代表網站更新。

已完成：標題改為霓虹牌管理後台、移除指定長提示；帳密登入與本人改密碼；待處理／調查中／已結案收件匣；玩家名稱／UID查詢；全部users依UID每頁20位與總數；等級、EXP、角色數、排位、模式勝敗、通行證與資源；檢舉歷史、原子操作紀錄、暫時／永久停權與確認無違規。查閱不修改玩家進度，缺欄位顯示—。

驗證：獨立倉庫17組Emulator測試通過；4175／Codex內建瀏覽器桌面與390px手機實際查看26位示範玩家20+6分頁、數據詳情、缺欄位與無水平溢出。正式四份JS／CSS／公開配置逐位元組符合dist，HTML核對標題與目錄結構；AI_GUIDE、AGENTS、README、preview、tools與規則六條來源路徑404。正式內建瀏覽器看到預期的拒絕存取提示。

**正式資料功能尚未啟用。** config.js的App Check公開site key仍空白，初始化即拒絕，登入按鈕停用。Firebase CLI授權目前不可用；尚未取得最新雲端規則、建立正式三組帳密及受保護UID名單，也未部署九個索引或匯入NPC名單。三組指定帳號只在本機Emulator，密碼沒有進版本庫或此文件。不得把此靜態發布當作正式玩家查詢／檢舉處理已可用。

後續需完成：重新授權Firebase、註冊管理Web網域與App Check公開key、啟用Email/Password並建立指定帳號與UID名單、比對最新規則與索引，依明確授權合併部署，再驗證正式登入／查詢。不得以移除App Check或開放所有人暫代。
