# NTUVM 獸醫解剖學習台

把骨骼、生殖、禽類、神經、肌肉五個單元放在同一個網站。每個單元都是「講義圖譜＋構造頁＋刷題＋間隔複習」，登入 Google 後學習進度會跨裝置同步。

- 正式版：https://aaaaron-pro.github.io/anatomy-quiz/
- 預覽版：https://aaaaron-pro.github.io/anatomy-quiz/preview/（`hub-v1` 分支的最新狀態）
- 舊版骨頭 App（v10）：https://aaaaron-pro.github.io/anatomy-quiz/legacy/bone-v10/（保留不再維護）

## 單元與開放狀態

| 單元 | 資料夾 | 狀態 |
|---|---|---|
| 骨骼 | `bone/` | 開放 |
| 生殖 | `repro/` | 開放 |
| 禽類 | `avian/` | 開放 |
| 神經 | `neuro/` | 開放 |
| 肌肉 | `muscle/` | 開放 |

上鎖清單在 `shared/release.js`：`var LOCKED = [...]` 是正式版和預覽版都鎖，`var LOCKED_PROD = [...]` 是只鎖正式版、預覽版開放驗收。部署時會把該站上鎖單元的 `data.js` 與加密講義圖一起拿掉。本機（localhost、file://）開發時不鎖，網址加 `?lock=1` 可以模擬上鎖。目前兩份清單都是空的（2026-12-12 起神經、肌肉在正式版開放）。

## 功能

- 圖譜：講義圖上的標籤可以遮住、點選、放大；鍵盤 J/K 換目錄、←→ 換頁、↑↓ 換構造、F 收藏。講義圖本身可以單獨縮放（滑鼠滾輪、觸控板或手指兩指捏合、雙擊，放大後拖曳移動；鍵盤 + − 0；不會縮放整個網頁），圖上方的「放大版面」可以藏起頂列、目錄和縮圖列讓圖變大（只記在這台裝置）。每張圖可以按圖上方的「收藏」（再按一次取消），側欄「收藏圖譜」分頁依收藏時間列出收藏的圖、點了就跳過去；收藏存在進度紀錄裡（`favs`），登入後跟著進度一起同步。
- 構造頁（頂列「構造」；講義上的每一個構造一頁）：介紹、功能、構造之間的關係、跨物種比較（● 典型、完整存在／◐ 部分、較小、不恆定或形態位置不同／○ 沒有／– 講義與教科書沒有提到；神經、肌肉改成整理表）、考試重點。每張講義圖都標出講義頁碼；文字內容只有部分考點與跨物種格在句中註明講義頁或教科書，沒有逐項標出處。
- 刷題（頂列與手機分頁都叫「刷題」；題幹、選項全英文；詳解英文、下面一行附中文）：模式有刷題（不限題數）、10／30 分鐘測驗、整份考古卷；隨機出題時考古卷原題（含「Recalled past exam」回憶題）權重 3、對到考古重點的 2。生殖、禽類、神經、肌肉有選擇、填空；生殖、禽類、肌肉另有「問答題」（先寫再逐點自評，手機不出），生殖、神經、肌肉另有配合題。「看圖指認」（介面標題「刷題：圖上指認」）：骨骼只有看圖指認、頂列「刷題」就是它；神經、肌肉頂列有「看圖指認」入口；手機（寬 ≤640px）的「刷題」分頁在生殖、禽類、神經、肌肉可以在「看圖指認／選擇・填空」間切換；生殖、禽類在桌機與 iPad 沒有入口（網址 #spot 仍可開）。看圖指認可以隨機出題，或整張圖照由上而下、順時針、逆時針、隨機的順序練，也可以出「填圖卷」（一張圖標號 8–20 格，全部寫完再交卷）。
- 發音（肌肉、神經）：說明面板與構造頁的英文名後面有一顆喇叭，點了才向 Merriam-Webster 字典 API 查這個名稱裡的字（片語先查整個片語，查不到再逐字；先查 Medical Dictionary、查不到再查 Collegiate® Dictionary），然後依序播放真人發音；音檔從 MW 的伺服器串流，不存在 repo 裡（`runtime/pron.js`）。面板列出每個字的音標，點一個字只重播那個字；字典沒有收的字顯示「字典未收錄」。查過的結果存在這台裝置（`vr_pron_v1`），同一個字不會重查；每把金鑰每天最多 1,000 次查詢，超過或網路有問題時顯示「現在查不到，稍後再試」。依 MW 授權，只在使用者點喇叭時查、不預先查，面板下方一定附 MW 標誌與來源。
- 路徑・支配（`#path`，目前只有神經）：頂列「路徑・支配」，手機在「刷題」分頁的切換列。三個分頁：「路徑排序」（把打散的站點拖曳或用上移／下移排好再檢查）、「路徑填空」（空白流程圖依序寫每一站的英文名，有交叉的路徑另選在第幾站交叉，全部寫完再交卷，判分和看圖指認同一套）、「配對」（左邊點一下、右邊點一下連線，例如肌肉→神經；清單最後是十二對腦神經：每一對把有的纖維 Motor／Sensory／Parasympathetic 都按起來，可複選，依考點講義的腦神經支配總表）。考古出現過的題組排前面、標「考古」；中文名交卷後才顯示；有對應構造的站點、項目照填圖卷寫進對錯與複習排程，作答狀態不存。題目在 `scripts/practice/<單元>.json`（`cite` 的 T 開頭是考點講義，顯示「考點講義 p.N」；格式與檢查見 `scripts/assemble.py` 的 `check_practice`），組裝或 `--patch` 時驗證後放進 `data.js` 的 `practice`；沒有這個檔的單元沒有這一頁。完整組裝時頂列入口由樣板產生，`--patch` 不改 `index.html`，新加練習檔的單元要手動補頂列那一行。
- 複習：FSRS 間隔複習，可以填考試日期，系統依日期排每天的新學量。
- 同步：Google 登入後，進度存在 Firestore `users/{uid}/progress/{單元}`，多台裝置自動合併。
- 管理員校正：管理員登入後，圖譜多一個「校正」模式，可以拖拉、修改、新增標籤框，存檔後所有人都會看到。
- 筆記區（`notes/`）：自己挑構造做成捷徑小卡（英文名、中文名、標籤），點開可以打字或用 iPad／Apple Pencil 手寫、畫圖；構造頁按「＋ 筆記卡」也能加。單元頁頂列的 ✎ 按一下打開「臨時筆記」（蓋在右側單字介紹上，跟著目前看的構造，寫了才建卡），再按一下到完整筆記區；完整筆記區有「回到單元」。卡片與搜尋結果都標出醒目／重要／一般標示（只存本機，從單元資料推得）。卡片存在本機，登入後同步到 Firestore `users/{uid}/notes/{卡片 id}`（要先發布 `firestore.rules` 裡的 notes 規則）。預覽版（`/preview/`）的進度與筆記另存在 `users/{uid}/pv_progress`、`pv_notes`，第一次沒資料時讀一次正式版當起點、不回寫正式版；筆記只同步上次之後改過的卡（`sAt` 伺服器時間），換帳號、清過本機或超過一天才整包比對一次。

## 講義圖（加密）

repo 是公開的，所以生殖、禽類、神經、肌肉的講義圖**不以明文放進 git**：

1. 組裝時，`scripts/assemble.py` 把講義圖轉成 `<單元>/images/*.webp`。這個資料夾在 `.gitignore` 裡，不會進 git。
2. `scripts/encrypt_images.mjs` 再用 AES-256-GCM 把它們加密成 `<單元>/images.enc/*.webp.bin`，只有加密檔會進 git。
   - 同一張圖每次加密的結果都一樣，改圖時只會換到有變動的檔。
   - 一次刪除很多加密檔時，要加 `--prune` 才會執行。
3. 金鑰放在 repo 外面的 `../_private_backups/hub_image_key.txt`，另外在 Firestore `secrets/images` 存一份，欄位名稱是 `key`。
4. 瀏覽器端由 `shared/imgcrypt.js` 處理：使用者登入後，從 Firestore 讀金鑰，在本機解密後顯示。

能讀金鑰的帳號只有 `admins/{uid}` 和 `viewers/{uid}`，兩者都只能在 Firebase 控制台手動新增。要讓同學看講義圖，就在 `viewers` 集合加一份文件，文件 ID 填他的 uid。

> 白名單帳號可以從瀏覽器拿到金鑰，而且加密檔永遠留在公開的 git 歷史裡，金鑰外流後就收不回來。白名單只能給信任的人。

骨骼圖（`bone/images/`）本來就公開，所以維持明文。

## 開發

```powershell
python scripts/assemble.py            # 從各單元來源組裝 data.js、index.html、圖片；有金鑰時會順便更新加密檔
python scripts/assemble.py --only repro
python scripts/assemble.py --patch      # 來源不在手邊時：只把新的內容修正、英文對照、目錄介紹、3D 介紹設定、台灣用語套到已組好的 data.js
python scripts/exam_style.py           # 考古題風格層（短題幹、補題、fnfix、explainFix）直接套到已組好的 data.js；unit_merge.py、quiz_units.py 同理
node tests/merge.test.mjs             # 進度合併
node tests/notes_store.test.mjs       # 筆記區的本機儲存與同步比對
FB_DIR=<裝了 firebase-tools 與 @firebase/rules-unit-testing 的資料夾> node tests/rules.test.mjs   # firestore.rules（Firestore 模擬器，要 java）
node tests/e2e_notes.mjs              # 筆記區瀏覽器測試（桌機＋iPad＋手機）
node tests/quiz_extra.test.mjs        # 補充題庫合約（選擇題 4 選項、題幹不洩答等）
node tests/imgcrypt.test.mjs          # 加密格式、repo 與 git 歷史沒有明文講義圖
node tests/e2e_hub.mjs                # 首頁與各單元的瀏覽器測試（桌機＋iPad），需要本機 Chrome
node tests/smoke_errors.mjs           # 每頁沒有 JS 錯誤或 404
python tests/ext3d_test.py            # 「想看 3D 模型？」介紹小視窗的設定層（scripts/ext3d.json → meta.ext3d）
node tests/e2e_ext3d.mjs              # 「想看 3D 模型？」連結區與介紹小視窗的瀏覽器測試（桌機＋手機）
bash tests/pages_prep.test.sh         # 部署前處理（上鎖）
```

單元內容的來源都在 repo 外，由 `assemble.py` 讀進來：

| 單元 | 來源 |
|---|---|
| 骨骼 | `../骨骼v2` |
| 生殖 | `../生殖系統` |
| 禽類 | `../禽類解剖` |
| 神經 | `../神經/v3`（`scripts/build.py` 產生 `app/data.js`） |
| 肌肉 | `../肌肉/v1`（`scripts/build.py` 產生 `app/data.js`） |

肌肉、神經沒有跨物種表：`meta.noSp` 讓構造頁改顯示整理表（肌肉「起止點・支配・作用」、神經「位置・連結・功能」），導覽列拿掉「跨物種」、加上「看圖指認」（`meta.spotToo`）；題庫直接寫英文（`meta.quizEn`）。這類單元的檢查是 `tests/noSp_quiz.test.mjs`（資料合約）與 `tests/e2e_noSp.mjs`（桌機、iPad、手機實測）。

查核修正不改動來源，改寫在 `scripts/content_fixes.json` 和 `scripts/mark_fixes.json`，組裝時才套用；要修正的原文找不到時，組裝會直接失敗（`--patch` 只補套還沒套過的構造修正）。寫檔前 `scripts/zh_terms.py` 把大陸用語、異體字換成台灣用語（盆腔→骨盆腔、去甲腎上腺素→正腎上腺素等），也統一同一構造在不同單元的譯名（強膜→鞏膜、頸總動脈→總頸動脈等，先照國家教育研究院樂詞網，沒收的照講義多數寫法，依據寫在每條規則旁），換完還有命中或有簡體字就報錯。生殖補充題放在 `scripts/quiz_extra/repro/`，每一輪的審查紀錄與單元改動清單見 `UNIT_CHANGES.md`。

## 結構

```
index.html, shared/hub.js, shared/forest.js   首頁
notes/                  筆記區（notes.js 頁面、ink.js 手寫板）；shared/notes-store.js 本機儲存、shared/notes-sync.js 雲端同步
shared/                 共用：雲端登入與同步（cloud.js、sync.js）、進度合併、考試排程、校正、上鎖、講義圖解密
runtime/app.js          單元頁共用的圖譜 runtime
bone/ repro/ avian/ neuro/ muscle/   各單元（data.js、index.html 由 assemble.py 產生）
legacy/bone-v10/        舊版骨頭 App
firestore.rules         Firestore 規則（要到 Firebase 控制台發布才會生效）
.github/workflows/      GitHub Pages 部署
```

## 部署

GitHub Pages 的來源設定是 GitHub Actions。`.github/workflows/pages.yml` 會把 `main` 部署到網站根目錄、`hub-v1` 部署到 `/preview/`，部署前先跑 `scripts/pages_prep.sh` 處理上鎖。

- `main` 有推送時：直接部署。
- `hub-v1` 有推送時：`github-pages` 環境只允許 `main` 部署，所以由 `preview-ping.yml` 觸發 `pages.yml`，再以 `main` 的身分部署。

## 授權

程式碼採 MIT 授權（見 `LICENSE`）。講義圖版權屬原作者，僅供課程學習使用。
