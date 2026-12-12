/* 上鎖的單元：首頁點不進去（灰色＋鎖鍊），直接開單元網址也只顯示「校正中」。
   LOCKED＝正式版與 /preview/ 都鎖；LOCKED_PROD＝只鎖正式版、預覽版開放驗收（合併到 main 也不會解鎖正式版）。
   部署時 scripts/pages_prep.sh 讀這兩行：正式版拿掉兩份清單的資料檔，/preview/ 只拿掉 LOCKED 的。
   部署用的是 main 那份 pages_prep.sh，它對預覽版只看 hub-v1 這個檔的 LOCKED 那一行，所以預覽版要開放的單元必須放 LOCKED_PROD、不能留在 LOCKED。
   只是介面鎖：沒被拿掉的資料檔仍是公開的靜態檔。
   本機（localhost、127.0.0.1、file://）開發時不鎖；網址加 ?lock=1 或 window.HUB_FORCE_LOCK = true 可在本機模擬正式版（照清單鎖）；
   HUB_FORCE_LOCK 給陣列（例如 ['muscle']）＝本機模擬時再額外鎖這些單元（測試用）。只能加鎖、不能解鎖，非本機網域一律只看清單。
   2026-12-12 使用者決定神經、肌肉在正式版開放，兩份清單目前都是空的；機制保留給以後的新單元。 */
(function () {
  var LOCKED = [];
  var LOCKED_PROD = [];
  if (!/\/preview\//.test(location.pathname)) LOCKED = LOCKED.concat(LOCKED_PROD);
  var local = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname), f = window.HUB_FORCE_LOCK, sim = !!f;
  try { if (/[?&]lock=1(&|$)/.test(location.search)) sessionStorage.setItem('hub_sim_lock', '1'); sim = sim || sessionStorage.getItem('hub_sim_lock') === '1'; } catch (e) {}
  window.HUB_LOCKED = !local ? LOCKED : !sim ? [] : LOCKED.concat(Array.isArray(f) ? f : []);
  window.hubLocked = function (id) { return window.HUB_LOCKED.indexOf(id) >= 0; };
})();
