/* 上鎖的單元：首頁點不進去（灰色＋鎖鍊），直接開單元網址也只顯示「校正中」。
   LOCKED＝正式版與 /preview/ 都鎖；LOCKED_PROD＝只鎖正式版、預覽版開放驗收（合併到 main 也不會解鎖正式版）。
   部署時 scripts/pages_prep.sh 讀這兩行：正式版拿掉兩份清單的資料檔，/preview/ 只拿掉 LOCKED 的。
   部署用的是 main 那份 pages_prep.sh，它對預覽版只看 hub-v1 這個檔的 LOCKED 那一行，所以預覽版要開放的單元必須放 LOCKED_PROD、不能留在 LOCKED。
   只是介面鎖：沒被拿掉的資料檔仍是公開的靜態檔。
   本機（localhost、127.0.0.1、file://）開發時不鎖；網址加 ?lock=1 可在本機模擬正式版（只能加鎖、不能解鎖）。 */
(function () {
  var LOCKED = [];
  var LOCKED_PROD = ['muscle', 'neuro'];
  if (!/\/preview\//.test(location.pathname)) LOCKED = LOCKED.concat(LOCKED_PROD);
  var local = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname), sim = !!window.HUB_FORCE_LOCK;
  try { if (/[?&]lock=1(&|$)/.test(location.search)) sessionStorage.setItem('hub_sim_lock', '1'); sim = sim || sessionStorage.getItem('hub_sim_lock') === '1'; } catch (e) {}
  window.HUB_LOCKED = local && !sim ? [] : LOCKED;
  window.hubLocked = function (id) { return window.HUB_LOCKED.indexOf(id) >= 0; };
})();
