# Firebase與正式後台啟用

應用提交 `6d89427d9c61f380899cb96baf2e84ff93b780a2` 已推送獨立neoncardmanager/main，Netlify deploy `6b2166f7623d83078639a2d3` 為production／ready，網址 <https://neoncardmanager.netlify.app>。本紀錄取代12月15日「僅靜態站、正式資料尚未啟用」狀態；舊紀錄保留為歷史。

使用者2026-12-16明確要求直接處理Firebase登入及後台設定。已透過既有Google登入還原Firebase CLI授權，啟用Email/Password、加入管理網域、註冊獨立管理Web App。三個指定員工帳號與受保護reportAdmins UID角色已建立，名稱與指定一致；以OAuth管理API建立，未寫入任何玩家users文件。密碼只經不回顯stdin／記憶體，未存入檔案、原始碼或輸出，不使用真實收信信箱，不寄驗證郵件。

管理Web App使用獨立reCAPTCHA Enterprise score-based key，僅允許neoncardmanager.netlify.app，不含localhost或全網域；App Check token TTL86400秒、風險門檻0.5、自動更新。Cloud Billing確認billingEnabled=false，未綁卡、未升級Blaze。無付款時使用免費額度、超額拒絕；供應商額度依組織共用，不承諾無限。[官方免費額度](https://docs.cloud.google.com/recaptcha/docs/billing-information)、[Spark與App Check](https://firebase.google.com/docs/app-check/web/recaptcha-enterprise-provider)。公開config.js僅含公開Web設定與site key。

已下載最新正式Firestore規則，與原先匯出完全相符（30行users權限與預設拒絕）；核對後部署已測試的檢舉、收據、限流、管理角色、append-only事件、處分／通知規則。保留必要的原遊戲users權限，增加有效停權查核，未引入全域允許。正式規則SHA256：`5b77cf2cb6ffd3ab6f16989f7973b676323d813f44de9a8935689bed92f3ce73`。50個NPC受保護名單已原子建立，不覆寫既有名單。

本次實際查核Firestore App Check全站設定為 **UNENFORCED**，與舊本機指南「已強制」描述不同。本輪未更改這項全站設定，也未關閉或繞過驗證；後台SDK取得token，聚合查詢明確攜帶App Check token。規則仍以登入provider與受保護UID強制管理權限。未來若要啟用全站ENFORCED，須先實際確認原遊戲Web／Android JS請求都有有效attestation，避免阻斷既有玩家。

驗證：20組本機Emulator測試全通過（原17組，加Enterprise、v3相容及缺key／錯provider拒絕）。正式IAB實際登入三個指定管理員，名稱正確；44份現有玩家文件20+20+4分頁可讀，玩家詳情顯示12項遊戲資料欄位；未輸出玩家名單或進度。四份公開JS/CSS/config與dist位元組一致、六條私有來源路徑404。正式無寫入測試案件、無套用真玩家停權、無修改指定初始密碼；確認後登出驗證帳號。

九個索引已全部READY；正式IAB已實際確認待處理、調查中、已結案皆正常回傳空清單，NPC識別碼查詢與歷史聚合成功，改密碼入口可開啟。遊戲來源中的新檢舉入口、停權通知與既有後端查核仍待遊戲自己的正式發布；本輪沒有提交／推送遊戲、同步www、打包Android或部署遊戲站。
