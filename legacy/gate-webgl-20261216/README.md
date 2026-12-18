# 首頁石牆開場 WebGL 版封存（2026-12-16～12-18）

這裡是 2026-12-16 首頁石牆開場的即時算圖版：用 WebGL1 在使用者的裝置上畫濕石牆、掌印上色、火焰趾墊點燃、牆裂開、白光進森林。

2026-12-18 退役：使用者覺得動畫太粗糙，改用預先算好的影片（也不想吃使用者裝置的效能）。現在的首頁播 `media/gate/` 的影片，見 `shared/gate.js` 與 `DESIGN.md` 的 2026-12-18。

- `gate-gl.js`：原本的 `shared/gate-gl.js`（`window.HubGateGL`）
- `gate_gl_shots.mjs`：原本的 `tests/gate_gl_shots.mjs`（截圖與基本檢查）
- `gate_dev.html`：原本的 `tests/fixtures/gate_dev.html`（開發用的單獨頁面）

三個檔都取自 commit `3e15ac1`，內容一字未改。

**這是封存，網站不會載入**：`index.html` 已經不引用 `gate-gl.js`，`shared/gate.js` 也不再找 `HubGateGL`；檔案裡寫的路徑（`shared/gate-gl.js`、`tests/fixtures/gate_dev.html`）是當時的位置，放在這裡直接打開或執行不會正常運作；`scripts/cache_bust.py` 也不會處理這裡。

要拿回來研究：`git checkout 3e15ac1 -- shared/gate-gl.js tests/gate_gl_shots.mjs tests/fixtures/gate_dev.html`（`shared/gate.js` 也要一起取回 12-16 的版本，才會用到 WebGL 版）。
