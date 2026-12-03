/* Google 登入與 Firestore 進度存取。資料結構：
   users/{uid}                    → 顯示名稱、最後登入
   users/{uid}/progress/{module}  → { state: <JSON 字串，runtime Store.mem 的精簡版>, savedAt, examDate, updatedAt }
   連不上 Firebase（離線、被擋）時一律回傳 null，App 照常只用本機紀錄。 */
const SDK = 'https://www.gstatic.com/firebasejs/10.4.0/';
const CONFIG = {
  apiKey: 'AIzaSyAwObWPvCT4yBHcW6NiXLvPIEn4r96Wq8s', // Firebase 網頁金鑰本來就是公開的；資料靠 firestore.rules 保護
  authDomain: 'anatomy-quiz-7cb36.firebaseapp.com',
  projectId: 'anatomy-quiz-7cb36',
  storageBucket: 'anatomy-quiz-7cb36.firebasestorage.app',
  messagingSenderId: '111035488873',
  appId: '1:111035488873:web:8b4cbac3f7c56eefd5a0f8'
};

let fb = null, user = null, loading = null, redirectError = null;
const listeners = new Set();

function load() { return loading || (loading = doLoad()); }
async function doLoad() {
  try {
    const [app, auth, fs] = await Promise.all([
      import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')
    ]);
    const a = app.initializeApp(CONFIG);
    fb = { auth, fs, A: auth.getAuth(a), D: fs.getFirestore(a) };
    auth.onAuthStateChanged(fb.A, u => { user = u; listeners.forEach(fn => fn(u)); });
    try { await auth.getRedirectResult(fb.A); } catch (e) { redirectError = e; } // 整頁跳轉登入失敗（例如 Safari 擋第三方儲存）要讓畫面知道
    return fb;
  } catch (e) {
    console.warn('雲端同步暫時無法使用：', e && e.message);
    return null;
  }
}

export function onUser(fn) { listeners.add(fn); load().then(f => { if (!f) fn(null); }); if (fb) fn(user); return () => listeners.delete(fn); }
export function isReady() { return !!fb; }
export function takeRedirectError() { const e = redirectError; redirectError = null; return e; }
load(); // 頁面一載入就先下載 SDK，按登入時才不會因為等待而失去「使用者手勢」被 Safari 擋掉

export async function signIn() {
  const f = await load(); if (!f) throw new Error('連不上 Google 登入服務，請確認網路');
  const p = new f.auth.GoogleAuthProvider();
  try { await f.auth.signInWithPopup(f.A, p); }
  catch (e) {
    // iPad Safari 或擋彈出視窗時改用整頁跳轉
    if (/popup-blocked|operation-not-supported/i.test(e.code || '')) return f.auth.signInWithRedirect(f.A, p);
    if (/popup-closed-by-user|cancelled-popup-request/i.test(e.code || '')) return; // 使用者自己關掉視窗，不算錯誤
    throw e;
  }
}
export async function signOut() { const f = await load(); if (f) await f.auth.signOut(f.A); }

function slim(mem) {
  // 只同步排程需要的欄位；作答流水與舊版原始資料留在本機，避免文件超過 1 MB。
  // sessions＝每次測驗的摘要＋錯題（最多 60 次、每次最多 100 題），錯題本「依測驗」用，約數十 KB
  return { v: 2, units: mem.units || {}, qwrong: mem.qwrong || {}, qz: mem.qz || 0, sessions: mem.sessions || [], prefs: { newPerDay: (mem.prefs || {}).newPerDay, introduced: (mem.prefs || {}).introduced }, savedAt: mem.savedAt || Date.now() };
}

export async function getProgress(module, expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return null; // 途中換帳號就不讀
  const snap = await f.fs.getDoc(f.fs.doc(f.D, 'users', user.uid, 'progress', module));
  if (!snap.exists()) return null;
  const d = snap.data();
  let state = null; try { state = d.state ? JSON.parse(d.state) : null; } catch (e) { state = null; }
  return { state, examDate: 'examDate' in d ? d.examDate : null };
}

export async function putProgress(module, mem, expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return false; // 途中換帳號就不寫，避免 A 的紀錄寫進 B
  const s = slim(mem);
  await f.fs.setDoc(f.fs.doc(f.D, 'users', user.uid, 'progress', module),
    { state: JSON.stringify(s), savedAt: s.savedAt, updatedAt: f.fs.serverTimestamp() }, { merge: true });
  return true;
}

export async function putExamDate(module, date) {
  const f = await load(); if (!f || !user) return false;
  await f.fs.setDoc(f.fs.doc(f.D, 'users', user.uid, 'progress', module), { examDate: date || '', updatedAt: f.fs.serverTimestamp() }, { merge: true });
  return true;
}

export async function touchUser() {
  const f = await load(); if (!f || !user) return;
  try { await f.fs.setDoc(f.fs.doc(f.D, 'users', user.uid), { displayName: user.displayName || '', lastLogin: f.fs.serverTimestamp() }, { merge: true }); } catch (e) { /* 規則尚未套用時略過 */ }
}

// ---- 管理員校正標籤位置：corrections/{module}/views/{view id}，所有人可讀、只有 admins/{uid} 存在的帳號能寫 ----
const fixId = key => key.replace(/[\/|]/g, '~');
export async function getCorrections(module) {
  const f = await load(); if (!f) return null;
  const snap = await f.fs.getDocs(f.fs.collection(f.D, 'corrections', module, 'views'));
  const out = {};
  snap.forEach(d => { const x = d.data(); try { if (x.key && x.marks) out[x.key] = JSON.parse(x.marks); } catch (e) { /* 壞掉的那張略過 */ } });
  return out;
}
export async function putCorrection(module, key, marks) {
  const f = await load(); if (!f || !user) throw new Error('請先登入');
  const ref = f.fs.doc(f.D, 'corrections', module, 'views', fixId(key));
  if (!marks) return f.fs.deleteDoc(ref);
  return f.fs.setDoc(ref, { key, marks: JSON.stringify(marks), by: user.uid, updatedAt: f.fs.serverTimestamp() });
}
export async function isAdmin() {
  const f = await load(); if (!f || !user) return false;
  try { return (await f.fs.getDoc(f.fs.doc(f.D, 'admins', user.uid))).exists(); } catch (e) { return false; }
}

// ---- 講義圖解密金鑰：secrets/images.key，只有 firestore.rules 白名單（admins／viewers）讀得到；沒權限回 null、其他錯誤丟出 ----
export async function getImageKey() {
  const f = await load(); if (!f || !user) return null;
  // 沒權限＝null；離線或暫時失敗就丟錯，讓呼叫端稍後重試、不要誤報「未授權」
  try { const s = await f.fs.getDoc(f.fs.doc(f.D, 'secrets', 'images')); return s.exists() ? s.data().key || null : null; }
  catch (e) { if (e && e.code === 'permission-denied') return null; throw e; }
}

// ---- 筆記區：users/{uid}/notes/{卡片 id}，一張卡一份文件（手寫筆畫是 JSON 字串，firestore.rules 限 900 KB） ----
export async function listNotes(expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return null;
  const snap = await f.fs.getDocs(f.fs.collection(f.D, 'users', user.uid, 'notes'));
  const out = {};
  snap.forEach(d => { out[d.id] = d.data(); });
  return out;
}
export async function putNote(id, data, expectUid) {
  const f = await load(); if (!f || !user || (expectUid && user.uid !== expectUid)) return false;
  await f.fs.setDoc(f.fs.doc(f.D, 'users', user.uid, 'notes', id), data);
  return true;
}
