/* 筆記區的雲端同步（筆記區與單元頁共用）：登入後讀雲端全部卡片 → 比 updatedAt，新的贏 → 本機較新的推上去。
   本機改了就延遲幾秒再同步；分頁切走時立刻送。本機筆記屬於另一個帳號時不合併、不上傳（同 sync.js）。
   狀態用 hubnotes-sync 事件廣播：local（未登入）、busy、ok、err、rules（雲端規則還沒開放筆記）、other（屬於別的帳號）。 */
import { onUser, listNotes, putNote } from './cloud.js';

const N = window.HubNotes;
const QUIET = 4000;
let uid = null, busy = false, again = false, timer = null, state = 'local', lastErr = null;

function set(s, err) {
  state = s; lastErr = err || null;
  try { dispatchEvent(new CustomEvent('hubnotes-sync', { detail: { state: s, error: err && (err.code || err.message) } })); } catch (e) {}
}
export function syncState() { return { state, error: lastErr && (lastErr.code || lastErr.message), uid }; }

export async function syncNotes() {
  if (!N) return;
  if (!uid) { set('local'); return; }
  if (busy) { again = true; return; }
  const me = uid, o = N.owner();
  if (o && o !== me && N.hasLocal()) { set('other'); return; }
  if (o !== me) N.claim(me);
  busy = true; set('busy');
  try {
    const remote = await listNotes(me);
    if (remote == null || uid !== me) throw Object.assign(new Error('帳號已切換'), { code: 'switched' });
    const local = N.items(), p = N.plan(local, remote);
    for (const id of p.pull) await N.applyRemote(id, remote[id]);
    Object.keys(local).forEach(id => { const L = local[id], R = remote[id]; if (L.dirty && R && +R.updatedAt === +L.updatedAt) N.markClean(id, L.updatedAt); });
    for (const id of p.push) {
      if (uid !== me) break;
      const d = await N.toDoc(id); if (!d) continue;
      if (d.ink && d.ink.length > 890000) { set('err', { code: 'too-large', message: (d.en || d.zh || id) + ' 的手寫太大，雲端存不下' }); continue; }
      await putNote(id, d, me);
      N.markClean(id, d.updatedAt);
    }
    if (state === 'busy') set('ok');
  } catch (e) {
    set(e && e.code === 'permission-denied' ? 'rules' : 'err', e);
  } finally {
    busy = false;
    if (again) { again = false; schedule(500); }
  }
}

function schedule(ms) { clearTimeout(timer); timer = setTimeout(syncNotes, ms); }

if (N) {
  addEventListener('hubnotes-change', e => { if (!(e.detail && e.detail.remote) && uid) schedule(QUIET); });
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden' && uid && N.dirtyCount()) syncNotes(); });
  onUser(u => { uid = u ? u.uid : null; if (uid) syncNotes(); else set('local'); });
}
