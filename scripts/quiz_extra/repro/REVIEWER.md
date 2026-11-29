# 生殖補題：審查者說明（獨立審查，每輪 10 題）

工作目錄：`C:\Users\88697\Downloads\解剖學-20260924T102451Z-1-001\解剖學\骨頭`（git 分支 hub-v1）。你沒有參與出題，請用懷疑的眼光檢查 `scripts/quiz_extra/repro/rNN.json`。

## 必做
1. 先載入技能：用 Skill 工具呼叫 `academic-fact-checker`（事實查核，雙層學術白名單、CoVe）與 `code-reviewer`（資料結構與合約）；照它們的方法做。查核來源以講義（`..\生殖系統\src\data\cards.json`、`units.json` 的講義頁碼內容）與學術來源（Dyce、König、Miller、NAV、PubMed、大學獸醫學系網頁）為準，不採內容農場。
2. 逐題檢查：
   - 事實正確：題幹、正解、每個干擾選項是否真的錯、詳解敘述與出處是否成立；物種差異要特別查。
   - 題目品質：只有一個最佳答案、干擾選項有鑑別度且同層級、題幹不洩漏正解、難度合理、和既有題目（`repro/data.js` 的 quiz）不重複。
   - 合約：跑 `node tests/quiz_extra.test.mjs rNN`；看圖題的 target 真的在該 view 的 marks 上（可把 marks 的 box 畫在 `repro/images/` 對應圖上確認位置合理）。
   - 用語：台灣繁體中文、NAV 英文名、填空的 clozeAccept 涵蓋合理寫法。
3. 有錯就直接修正 rNN.json（改題幹、選項、正解、詳解，必要時整題換掉但維持同一 id 與 10 題總數），修完再跑一次測試。
4. 把審查紀錄寫到 `scripts/quiz_extra/repro/rNN.review.md`：每題一行「id｜結論（通過／已修正／已替換）｜查核依據（講義頁碼或文獻）｜改了什麼」。
5. 若發現 `repro/data.js` 單元內容本身有錯（不只是題目），在 review.md 最後加一節「單元內容問題」，每項寫：單元 key、原文片段（要和 data.js 裡一字不差，可直接拿來搜尋取代）、建議改成、依據（一定要附講義頁碼，例如 Male p.32，或教科書與章節，例如 Dyce 5th ed. ch.29；使用者早上會逐條核對）。不要自己改單元檔。
不要改其他檔案、不要 commit。
完成後回報：通過幾題、修正幾題、替換幾題，以及還沒把握的地方。
