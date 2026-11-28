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

let fb = null, user = null;
const listeners = new Set();

async function load() {
  if (fb) return fb;
  try {
    const [app, auth, fs] = await Promise.all([
      import(SDK + 'firebase-app.js'), import(SDK + 'firebase-auth.js'), import(SDK + 'firebase-firestore.js')
    ]);
    const a = app.initializeApp(CONFIG);
    fb = { auth, fs, A: auth.getAuth(a), D: fs.getFirestore(a) };
    auth.onAuthStateChanged(fb.A, u => { user = u; listeners.forEach(fn => fn(u)); });
    try { const r = await auth.getRedirectResult(fb.A); if (r && r.user) user = r.user; } catch (e) { /* 沒有 redirect 結果 */ }
    return fb;
  } catch (e) {
    console.warn('雲端同步暫時無法使用：', e && e.message);
    return null;
  }
}

export function onUser(fn) { listeners.add(fn); load().then(f => { if (!f) fn(null); }); if (fb) fn(user); return () => listeners.delete(fn); }
export function currentUser() { return user; }

export async function signIn() {
  const f = await load(); if (!f) throw new Error('連不上 Google 登入服務，請確認網路');
  const p = new f.auth.GoogleAuthProvider();
  try { await f.auth.signInWithPopup(f.A, p); }
  catch (e) {
    // iPad Safari 或擋彈出視窗時改用整頁跳轉
    if (/popup|cancelled|blocked|operation-not-supported/i.test(e.code || e.message)) return f.auth.signInWithRedirect(f.A, p);
    throw e;
  }
}
export async function signOut() { const f = await load(); if (f) await f.auth.signOut(f.A); }

function slim(mem) {
  // 只同步排程需要的欄位；作答流水與舊版原始資料留在本機，避免文件超過 1 MB
  return { v: 2, units: mem.units || {}, qwrong: mem.qwrong || {}, prefs: { newPerDay: (mem.prefs || {}).newPerDay, introduced: (mem.prefs || {}).introduced }, savedAt: mem.savedAt || Date.now() };
}

export async function getProgress(module) {
  const f = await load(); if (!f || !user) return null;
  const snap = await f.fs.getDoc(f.fs.doc(f.D, 'users', user.uid, 'progress', module));
  if (!snap.exists()) return null;
  const d = snap.data();
  let state = null; try { state = d.state ? JSON.parse(d.state) : null; } catch (e) { state = null; }
  return { state, examDate: d.examDate || '', savedAt: d.savedAt || 0 };
}

export async function putProgress(module, mem) {
  const f = await load(); if (!f || !user) return false;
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
