# 舊首頁封存（2026-12-16 改版前）

這裡是 2026-12-16 首頁改成「石牆＋掌印開場」之前的首頁：果凍字 NTUVM＋背景潑漆＋「想做什麼？點一下就開始」快捷按鈕，點一下畫面會出水波紋、字母彈開，再滑進森林。

- `index.old.html`：當時的 `index.html`
- `hub.old.js`：當時的 `shared/hub.js`

兩個檔都取自 commit `57e7e38`，內容一字未改。

**這是封存，不是能用的頁面**：檔名刻意改掉、放在這個資料夾，裡面的相對路徑（`shared/…`）指不到正確位置，直接打開不會正常運作；`scripts/cache_bust.py` 也不會處理這裡。

## 要還原成舊首頁

二擇一：

1. 把兩個檔複製回去：`index.old.html` → 根目錄 `index.html`，`hub.old.js` → `shared/hub.js`，再跑 `python3 scripts/cache_bust.py`。
2. 直接從 git 取回：`git checkout 57e7e38 -- index.html shared/hub.js`，再跑 `python3 scripts/cache_bust.py`。

還原後新首頁用到的 `shared/gate.js`、`shared/paw.js`、`media/gate/`（12-16 的 WebGL 版 `gate-gl.js` 已在 12-18 移到 `legacy/gate-webgl-20261216/`）不會再被載入，可以留著不管；測試（`tests/e2e_gate.mjs` 等）要一起換回舊版。
