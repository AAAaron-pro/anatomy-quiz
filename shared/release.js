/* 正式版上鎖的單元：首頁點不進去（灰色＋鎖鍊），直接開單元網址也只顯示「校正中」。
   部署時 scripts/pages_prep.sh 讀這一行，正式版與 /preview/ 都拿掉上鎖單元的資料檔。
   只是介面鎖：資料檔仍是公開的靜態檔。
   本機（localhost、127.0.0.1、file://）開發時不鎖；網址加 ?lock=1 可在本機模擬正式版（只能加鎖、不能解鎖）。 */
(function () {
  var LOCKED = ['muscle', 'avian', 'neuro', 'repro'];
  var local = /^(localhost|127\.0\.0\.1|\[::1\]|)$/.test(location.hostname), sim = !!window.HUB_FORCE_LOCK;
  try { if (/[?&]lock=1(&|$)/.test(location.search)) sessionStorage.setItem('hub_sim_lock', '1'); sim = sim || sessionStorage.getItem('hub_sim_lock') === '1'; } catch (e) {}
  window.HUB_LOCKED = local && !sim ? [] : LOCKED;
  window.hubLocked = function (id) { return window.HUB_LOCKED.indexOf(id) >= 0; };
})();
