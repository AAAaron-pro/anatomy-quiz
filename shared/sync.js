/* 單元頁的雲端同步：登入時先把雲端紀錄併進本機，之後本機存檔就（延遲）上傳；上傳前一律先讀雲端再合併，
   兩台裝置交錯作答也不會互相覆蓋。本機紀錄記住屬於哪個帳號，換帳號時不合併、不上傳。沒登入或離線時什麼都不做。 */
import { onUser, getProgress, putProgress } from './cloud.js';

const MOD = (window.VR_DATA && window.VR_DATA.meta && window.VR_DATA.meta.module) || '';
const M = window.HubMerge;
const OWNER = 'hub_owner_uid';
const QUIET = 20000, MAX_GAP = 5 * 60000; // 停手 20 秒後上傳；連續作答時最多每 5 分鐘也送一次
let timer = null, pending = false, uid = null, busy = false, lastPush = 0;

function owner() { try { return JSON.parse(localStorage.getItem(OWNER) || 'null'); } catch (e) { return null; } }
function claim(id) { try { localStorage.setItem(OWNER, JSON.stringify(id)); } catch (e) {} }
function hasLocalRecords(VR) { return Object.keys(VR.Store.mem.units || {}).some(k => VR.Store.mem.units[k] && VR.Store.mem.units[k].fsrs); }

function whenReady() {
  return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 120); })(); });
}

function setBadge(state, err) {
  const b = document.getElementById('syncDot'); if (!b) return;
  b.dataset.s = state;
  b.title = state === 'ok' ? '已同步到雲端' : state === 'other' ? '這台裝置上的紀錄屬於另一個帳號，沒有同步（首頁登入選單可改用目前帳號）' :
    state === 'err' ? '雲端同步失敗，紀錄仍存在本機' + (err && err.code ? '（' + err.code + '）' : '') : '只存在本機（未登入）';
}

function schedule(VR, save, ms) { clearTimeout(timer); timer = setTimeout(() => { if (pending) syncNow(VR, save); }, ms); }

// 讀雲端 → 合併進本機（有變動就存檔並重畫）→ 把合併後的結果寫回雲端。整段綁定開始時的帳號。
async function syncNow(VR, save) {
  const me = uid;
  if (!me) return;
  if (busy) { schedule(VR, save, QUIET); return; }
  busy = true;
  let changed = false;
  try {
    const remote = await getProgress(MOD, me);
    if (uid !== me) return;
    const r = M.mergeState(VR.Store.mem, remote && remote.state);
    if (r.changed) { VR.Store.mem = r.state; save(); VR.render(); changed = true; }
    pending = false;
    const ok = await putProgress(MOD, VR.Store.mem, me);
    if (!ok) { pending = true; setBadge(uid ? 'err' : 'local'); return; }
    lastPush = Date.now(); setBadge('ok');
  } catch (e) { pending = true; setBadge('err', e); }
  finally {
    busy = false;
    if (pending && uid) schedule(VR, save, QUIET * 3); // 失敗或期間又有作答：稍後重試
  }
  return changed;
}

whenReady().then(VR => {
  if (!MOD) return;
  const save = VR.Store.save.bind(VR.Store);
  VR.Store.save = function () {
    save();
    pending = true;
    if (uid && Date.now() - lastPush > MAX_GAP) syncNow(VR, save); else schedule(VR, save, QUIET);
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && pending) syncNow(VR, save); });
  onUser(async user => {
    uid = null;
    if (!user) { setBadge('local'); return; }
    const o = owner();
    // 本機沒有任何學習紀錄時，直接歸給目前帳號（換帳號不會被舊的歸屬鎖住）
    if (o && o !== user.uid && hasLocalRecords(VR)) { setBadge('other'); VR.toast && VR.toast('這台裝置上的學習紀錄屬於另一個帳號，這次不會同步到你的雲端'); return; }
    if (o !== user.uid) claim(user.uid);
    uid = user.uid;
    const changed = await syncNow(VR, save);
    if (changed && VR.toast) VR.toast('已合併其他裝置的學習紀錄');
  });
});
