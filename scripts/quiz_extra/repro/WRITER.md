# 生殖補題：出題者說明（每輪 10 題）

工作目錄：`C:\Users\88697\Downloads\解剖學-20260924T102451Z-1-001\解剖學\骨頭`（git 分支 hub-v1）。

## 要做的事
1. 讀 `scripts/quiz_extra/repro/plan.json`，取第 N 輪（rounds[N-1]）的 10 個單元 key。
2. 讀每個單元的內容：`repro/data.js`（`window.VR_DATA`；`units[key]` 有 en、zh、sex、tier、apps、content.intro/inter/fnMain/fnPts/sp/exam/rel、verify），以及它出現的圖（`figs[fig].views[].marks` 的 u/box）。原始講義對應頁碼在單元的 verify / 內容裡，講義原文在 `..\生殖系統\` 下（`src/data/cards.json`、`src/data/units.json`）可查。
3. 為每個單元寫 1 題（共 10 題）。若某單元內容太薄出不了好題，可改用 plan.json 的 spare 或同輪其他單元多出一題，但總數維持 10。
4. 寫進 `scripts/quiz_extra/repro/rNN.json`（NN 兩位數，例如 r01.json），內容是 10 題的 JSON 陣列。id 用 `q_ai_cl_` + 三位數，第 N 輪用 (N-1)*10+1 到 N*10（第 1 輪 001–010）。
5. 跑 `node tests/quiz_extra.test.mjs rNN`，全過才算完成。不要改其他檔案、不要 commit。

## 題型配比（每輪）
- 6 題單選 `mc`：4 個選項、`ans` 0–3、選項是同類構造或同層級敘述、有鑑別度（同一張圖的鄰近構造、相似功能、相似物種差異），不可出現「以上皆是／皆非」。正解位置分散。
- 1 題看圖單選：`mc` 加 `fig`、`view`、`showImage: true`、`target`（要問的單元 key，必須在那個 view 的 marks 裡），題幹「看圖指認：圖中深色框是哪一個構造？」類型；選項是同圖其他標籤的名稱。
- 2 題填空 `cloze`：`clozeAns` 是英文正式名（NAV），`clozeAccept` 列出可接受寫法（含 clozeAns、常見同義、講義用語）。題幹寫明「英文名稱」並給提示字數。
- 1 題簡答 `sa`：`keyConcepts` 3 個英文或中英要點，`explain` 開頭放「⚡ 精簡版：」一行，再寫完整解析。

## 每題欄位
`{ "id", "type", "q", "sex": "M"|"F", "badges": [] 或 ["important"]（單元 tier 為 key 時）, "examRef": null, "fig": 單元第一個出現的圖或 null, "view": 對應 view 或 null, "showImage": false（看圖題 true）, "explain", "units": [主單元, 可加 1–2 個相關單元], 依題型 "opts"/"ans" 或 "clozeAns"/"clozeAccept" 或 "keyConcepts" }`

## 硬規則（違反就退件；第 1–2 輪 20 題有 13 題要修，多半是這兩條）
1. **題幹不可洩漏答案**：任何選項的字串、填空答案或其可接受寫法，都不可出現在題幹；也不要在題幹放和正解選項相同的關鍵描述詞（例如題幹寫「與皮膚緊密結合」、正解選項也寫「與皮膚緊密結合」）。測試會自動擋「選項／填空答案字串出現在題幹」。
2. **提示不可把定義寫完**：提示只能給位置、圖上方向或字數，不能把該構造的定義、組織特徵一次寫完，讓人不看圖、不懂也能答。
3. 詳解提到選項代號（A–D）時，要和 opts 的順序一致。
4. 看圖題的 fig/view 要指向題目實際在問的那張圖，target 一定要在那張圖的 marks 裡（測試會檢查，也會檢查打光沒被關掉）。

## 內容規則
- 台灣繁體中文；構造名用「中文（English）」；不得有簡體字。
- 只考講義範圍與單元內容支持的事實；跨物種差異只寫有把握的，不確定就不考。
- 詳解要說明為什麼對、其他選項為什麼錯，並附出處（講義頁碼，例如「Male p.35」，或教科書 Dyce／König）。
- 題幹不可含正解的名稱或明顯字根。
- 不要和既有題目重複（既有題目在 `repro/data.js` 的 quiz 陣列）。
完成後回報：寫了哪 10 題（id、單元、題型、一句話題意），以及哪些地方你沒把握。
