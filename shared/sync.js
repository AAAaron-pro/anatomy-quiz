/* 單元頁的雲端同步：登入時先把雲端紀錄併進本機，之後本機每次存檔就（延遲）上傳。沒登入或離線時什麼都不做。 */
import { onUser, getProgress, putProgress } from './cloud.js';

const MOD = (window.VR_DATA && window.VR_DATA.meta && window.VR_DATA.meta.module) || '';
const M = window.HubMerge;
let timer = null, pending = false, signedIn = false;

function whenReady() {
  return new Promise(res => { (function t() { const VR = window.VR; if (VR && VR.Store && VR.Store.ready) res(VR); else setTimeout(t, 120); })(); });
}

async function push(VR) {
  if (!signedIn || !pending) return;
  pending = false;
  try { await putProgress(MOD, VR.Store.mem); setBadge('ok'); }
  catch (e) { pending = true; setBadge('err', e); }
}

function setBadge(state, err) {
  const b = document.getElementById('syncDot'); if (!b) return;
  b.dataset.s = state;
  b.title = state === 'ok' ? '已同步到雲端' : state === 'err' ? '雲端同步失敗，紀錄仍存在本機' + (err && err.code ? '（' + err.code + '）' : '') : '只存在本機（未登入）';
}

whenReady().then(VR => {
  if (!MOD) return;
  const save = VR.Store.save.bind(VR.Store);
  VR.Store.save = function () {
    save();
    pending = true;
    clearTimeout(timer); timer = setTimeout(() => push(VR), 20000); // 作答時不要每一題都上傳
  };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') push(VR); });
  onUser(async user => {
    signedIn = !!user;
    if (!user) { setBadge('local'); return; }
    try {
      const remote = await getProgress(MOD);
      const r = M.mergeState(VR.Store.mem, remote && remote.state);
      if (r.changed) { VR.Store.mem = r.state; save(); VR.render(); VR.toast && VR.toast('已合併其他裝置的學習紀錄'); }
      pending = true; await push(VR);
    } catch (e) { setBadge('err', e); }
  });
});
