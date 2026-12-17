# 霓虹牌管理後台

獨立網站來源：<https://github.com/ythsc0529/neoncardmanager>。與遊戲共用 Firebase Authentication／Firestore；維持 Spark，不使用 Cloud Functions、Storage、附件或付費服務。

## 停權申訴（2026-12-17更新）

新增「停權申訴」收件匣，待處理／調查中／已結案三分類、count摘要與20件游標分頁。詳情可查看玩家原因及原停權快照，保存審查結果、內部備註與不可覆寫的操作紀錄；結案結果必填。申訴本身不會自動解禁，仍由原案件人工處置。玩家端原因必填且每個有效處分版本僅能提交一件，停權者可送件，但不能讀私有案件與備註。

本輪25組獨立Emulator測試通過，內建瀏覽器桌面／390px手機收件與審查通過。新增appeals及appealReceipts規則、appeals.status + submittedAt複合索引，完整快照現10個索引。本輪已取得最新雲端規則合併並完成驗證／部署；正式發布與索引就緒結果見docs/publication-2026-12-17.md。

## 使用

- 指定管理員使用帳號密碼登入，頁首顯示受保護名單中的管理者名稱。右上「修改密碼」驗證目前密碼後更新自己的密碼，成功重新登入。
- 「檢舉收件匣」分待處理、調查中、已結案，可依原因、日期、對象類型篩選，每頁20件。案件可保存內部備註、處理結果、結案原因及不可覆寫操作紀錄。
- 「玩家管理」列出所有 users 文件，依UID穩定游標分頁，每頁20位；缺名稱也保留，不一次下載全部玩家。點選查看等級、EXP、角色數、稱號、排位、五種模式勝敗、通行證及資源，並連結檢舉統計與歷史。缺少欄位顯示「—」，不推算最後上線時間或即時在線狀態，不自動補寫玩家進度。
- 名稱開頭／完整UID查詢位於收件匣；NPC使用完整識別碼查詢。改名後仍以UID追溯案件快照。檢舉統計每次四個count，全部玩家總數使用一次count聚合，不下載全部文件。
- 停權需開啟案件、輸入玩家可見原因，再選暫時停權／永久停權／確認無違規，二次確認。暫時可選預設時長或自訂1分鐘至365天。玩家下次登入看原因與期限。內部備註不給玩家。

## 正式網站目前狀態

Firebase登入、三組指定員工帳號、UID名單、網域、管理Web App、App Check、規則與NPC名單已設定，正式玩家清單可讀。員工只需在網站輸入指定帳號及原本密碼，不需要真實信箱。使用紀錄與全站App Check實際狀態見 [2026-12-16啟用紀錄](docs/activation-2026-12-16.md)。遊戲端新入口／通知仍待遊戲更新。

## 本機

```powershell
npm ci
# Java17及Firebase CLI，固定本機端口；若已有Emulator可直接使用
firebase emulators:start --only 'firestore,auth' --project demo-neoncard-reporting --config firebase.local.json
# 另一終端機
npm run dev
```

預覽 <http://127.0.0.1:4175/preview/report-admin.html>；加 `?mobile` 查看390px。與遊戲預覽共用4175，不任意關閉其他服務。本機路由移除正式配置、連線demo Emulator，與公開dist完全分離。

本機管理帳號由 `node tools/provision-admins.cjs` 以不回顯stdin接受一行JSON陣列，欄位username/password/displayName。不要把密碼存為檔案、命令列參數或shell歷史。工具固定localhost，不建立正式帳號、不重設已改密碼。Emulator重啟需重新建立本機帳號，不匯出Auth密碼資料。`node tools/seed-preview.cjs` 僅建立示範玩家與案件，不改管理帳號。

```powershell
npm test
npm run build
git diff --check
```

測試使用獨立demo規則／收件匣專案，帳密與目錄測試只清理自己的文件。涵蓋25組規則、收件匣、真實SDK帳密與改密碼、全玩家分頁、缺名稱／欄位、UID、資源及檢舉歷史。不得對正式玩家做寫入測試。

## 正式設定與發布

1. 同一Firebase專案 `neoncard-c4e2c` 啟用Email/Password。依指定帳號建立 `帳號@admin.neoncard.invalid`（僅內部識別，不收信），透過安全介面設定初始密碼。取得各自UID，以Console/IAM建立 `reportAdmins/{UID}`，enabled=true、username、displayName。普通使用者及Google登入的舊管理者無案件權限。忘記密碼由具IAM權限者重設；網站只提供本人改密碼。
2. 註冊此管理網站的Firebase Web App／App Check及正式網域；在config.js填公開Web設定與公開App Check site key（現為reCAPTCHA Enterprise免費無付款模式）。空白key時網站拒絕初始化，不暫時開放權限。保留遊戲原Google登入與既有App Check全站設定；實查Firestore目前UNENFORCED，未經原遊戲雙端驗證不要直接切成全站強制。
3. 取得最新正式Firestore規則，與firebase/reporting.rules逐項合併，檢查全域或重疊allow；測試後才依另行授權部署。此快照不能直接覆蓋未知正式規則。索引10個，依firebase/reporting.indexes.json合併並等待Ready；NPC名單由可信IAM工具匯入，正常網站不能寫。
4. `npm run build` 後僅部署dist。Netlify設定在netlify.toml，可使用獨立免費靜態站；也可透過Firebase Hosting Spark。推GitHub不代表已部署網站或設定Firebase權限。遊戲新增檢舉與停權入口仍須按遊戲自己的發布流程處理。

沒有管理名單或App Check設定時保持拒絕。Authentication使用者清單不由前端Admin SDK列出；「所有玩家」指已建立遊戲users資料的帳號，未建立遊戲資料的Auth登入帳號不在此清單。

## 資料與維護

reports、收據與限流獨立保存，玩家不可讀案件；NPC分類核對受保護名單，參戰資料仍是客戶端聲明。網站移除長篇說明，案件驗證程度與資料來源欄位仍保存，不因分類自動判決。處分是遊戲服務限制，P2P／跨RTDB與修改客戶端的防繞過能力有限，不能宣稱可信全程伺服器判定。

Firestore與遊戲共用免費額度。清單每頁20、沒有無限即時監聽；聚合及規則依賴也消耗讀取。每筆檢舉三份寫入，處理至少兩份、處分四份。手動檢查Firebase Usage、管理者名單、NPC及索引；不自動停權、不提供任意刪除歷史或自動TTL。額度用完須等恢復，不自動升級或綁付款。

申訴每件兩份寫入（私有案件及最小收據）；審查兩份寫入（案件及append-only事件）。限制由受保護的停權版本控制，玩家不可刪改重設；申訴長文索引已排除。第一版審查結果只供後台查看，玩家收件成功不代表已解除停權。
