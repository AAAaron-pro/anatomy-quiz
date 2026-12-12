// firestore.rules 的模擬器測試（b5 B5-14、b8 B8-02／B8-06、b4 E2）：在 Firestore 模擬器上跑
//   (1) 正式版 main（5db6869）的 shared/cloud.js、(2) 這版 shared/cloud.js、(3) 這版在 /preview/ 底下、(4) 舊版骨骼 legacy/bone-v10 的寫入形狀，
// 確認兩版程式都照樣能讀寫、預覽版只寫 pv_progress／pv_notes、別人的資料讀寫不到、超大與多餘欄位被拒、secrets 只開 images。
// cloud.js 是真的檔案（git show 取正式版），只把 gstatic 的 SDK 換成 npm 的 firebase（12.x；用到的 API 跟 10.4.0 一樣）並接到模擬器。
// 需要：Java、firebase-tools 下載過的模擬器 jar（~/.cache/firebase/emulators）、npm 套件 firebase＋@firebase/rules-unit-testing。
//   npm i --prefix /tmp/a_rules_fb firebase-tools @firebase/rules-unit-testing firebase && npx --prefix /tmp/a_rules_fb firebase setup:emulators:firestore
// 用法：FB_DIR=/tmp/a_rules_fb node tests/rules.test.mjs（RULES=其他規則檔 可以拿舊規則跑，看哪幾條擋不住）
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FB_DIR = path.resolve(process.env.FB_DIR || '/tmp/a_rules_fb');
const RULES = fs.readFileSync(process.env.RULES || path.join(ROOT, 'firestore.rules'), 'utf8');
const MAIN = '5db6869'; // 正式版（網站根目錄）目前的 commit
const req = createRequire(FB_DIR + '/');
const RUT = req('@firebase/rules-unit-testing');
const F = await import(pathToFileURL(req.resolve('firebase/firestore')).href);
F.setLogLevel('silent'); // 被規則擋下的寫入是預期的，不要洗版
const { doc, getDoc, getDocs, setDoc, deleteDoc, collection, collectionGroup, serverTimestamp, Timestamp } = F;

// ---- 模擬器：有 FIRESTORE_EMULATOR_HOST 就用現成的，否則自己開 jar ----
const freePort = () => new Promise(r => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => r(p)); }); });
let emu = null, HOST = '127.0.0.1', PORT;
if (process.env.FIRESTORE_EMULATOR_HOST) [HOST, PORT] = process.env.FIRESTORE_EMULATOR_HOST.split(':');
else {
  const dir = path.join(os.homedir(), '.cache/firebase/emulators'), jar = fs.existsSync(dir) && fs.readdirSync(dir).filter(f => /^cloud-firestore-emulator-.*\.jar$/.test(f)).sort().pop();
  if (!jar) { console.error('找不到 Firestore 模擬器 jar：先跑 npx firebase setup:emulators:firestore'); process.exit(2); }
  PORT = await freePort();
  emu = spawn('java', ['-jar', path.join(dir, jar), '--host', HOST, '--port', String(PORT)], { stdio: ['ignore', 'pipe', 'pipe'] });
  await new Promise((res, rej) => {
    let out = ''; const t = setTimeout(() => rej(new Error('模擬器 60 秒沒啟動：' + out.slice(-300))), 60000);
    const on = b => { out += b; if (/Dev App Server is now running/.test(out)) { clearTimeout(t); res(); } };
    emu.stdout.on('data', on); emu.stderr.on('data', on); emu.on('exit', c => rej(new Error('模擬器結束 ' + c + '：' + out.slice(-300))));
  });
}
PORT = +PORT;
const PROJECT = 'demo-aq-rules';
const env = await RUT.initializeTestEnvironment({ projectId: PROJECT, firestore: { host: HOST, port: PORT, rules: RULES } });

let pass = 0, failed = 0;
async function check(name, fn) {
  try { await fn(); pass++; console.log('PASS', name); }
  catch (e) { failed++; console.log('FAIL', name, '—', String(e && e.message || e).split('\n')[0]); }
}
const assert = (ok, msg) => { if (!ok) throw new Error(msg); };
const ok = p => RUT.assertSucceeds(p), no = p => RUT.assertFails(p);
const db = uid => uid ? env.authenticatedContext(uid).firestore() : env.unauthenticatedContext().firestore();
const admin = async fn => { let out; await env.withSecurityRulesDisabled(async c => { out = await fn(c.firestore()); }); return out; }; // withSecurityRulesDisabled 本身不回傳結果
const peek = p => admin(async d => { const s = await getDoc(doc(d, p)); return s.exists() ? s.data() : null; });
const count = p => admin(async d => (await getDocs(collection(d, p))).size);

// ---- 把真的 cloud.js 接到模擬器：每個帳號一個假 SDK 資料夾（放在 FB_DIR 底下，裸的 'firebase/…' 才找得到） ----
const SHIM = fs.mkdtempSync(path.join(FB_DIR, '.aq-rules-'));
fs.writeFileSync(path.join(SHIM, 'package.json'), '{"type":"module"}');
let seq = 0;
async function program(src, uid, pathname = '/anatomy-quiz/bone/') {
  const dir = path.join(SHIM, uid); fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'firebase-app.js'), `import { initializeApp as init } from 'firebase/app'; let n = 0;
    export function initializeApp(c) { return init(Object.assign({}, c, { projectId: ${JSON.stringify(PROJECT)} }), ${JSON.stringify(uid)} + '-' + Date.now() + '-' + (n++)); }`);
  fs.writeFileSync(path.join(dir, 'firebase-auth.js'), `export function getAuth() { return {}; }
    export function onAuthStateChanged(a, fn) { setTimeout(() => fn({ uid: ${JSON.stringify(uid)}, displayName: '測試 ' + ${JSON.stringify(uid)} }), 0); }
    export async function getRedirectResult() { return null; } export class GoogleAuthProvider {}
    export async function signInWithPopup() {} export async function signInWithRedirect() {} export async function signOut() {}`);
  fs.writeFileSync(path.join(dir, 'firebase-firestore.js'), `export * from 'firebase/firestore';
    import { getFirestore as g, connectFirestoreEmulator, setLogLevel } from 'firebase/firestore'; setLogLevel('silent');
    export function getFirestore(a) { const d = g(a); connectFirestoreEmulator(d, ${JSON.stringify(HOST)}, ${PORT}, { mockUserToken: { sub: ${JSON.stringify(uid)} } }); return d; }`);
  const s = src.replace("'https://www.gstatic.com/firebasejs/10.4.0/'", "'./'");
  assert(s !== src, 'cloud.js 的 SDK 網址找不到');
  const file = path.join(dir, 'cloud-' + (seq++) + '.mjs'); fs.writeFileSync(file, s);
  globalThis.location = { pathname }; // cloud.js 載入時看網址決定是不是預覽版
  const C = await import(pathToFileURL(file).href);
  delete globalThis.location;
  await new Promise(r => C.onUser(u => { if (u) r(); }));
  return C;
}
const MAIN_SRC = execFileSync('git', ['-C', ROOT, 'show', MAIN + ':shared/cloud.js'], { encoding: 'utf8' });
const NEW_SRC = fs.readFileSync(path.join(ROOT, 'shared/cloud.js'), 'utf8');

// 兩版 notes-store toDoc 的文件形狀（main 與這版欄位相同）
const card = (t, text = '筆記', extra = {}) => Object.assign({ mod: 'repro', key: 'testis', en: 'Testis', zh: '睪丸', href: 'unit/testis', tags: ['考前'], createdAt: t, updatedAt: t, hasText: true, hasInk: false, deleted: false, text, ink: '' }, extra);
const tomb = t => ({ mod: 'repro', key: 'ovary', deleted: true, createdAt: t, updatedAt: t });
const mem = n => ({ units: { ['k' + n]: { fsrs: { due: 1, reps: n } } }, qwrong: {}, qz: 0, sessions: [], prefs: { newPerDay: 10 }, savedAt: 1700000000000 + n });

try {
  await admin(async d => {
    await setDoc(doc(d, 'admins/adm'), { note: '控制台手動加的' });
    await setDoc(doc(d, 'viewers/vw'), { note: '控制台手動加的' });
    await setDoc(doc(d, 'secrets/images'), { key: 'KEY-B64' });
    await setDoc(doc(d, 'secrets/other'), { key: '不該被讀到' });
    await setDoc(doc(d, 'quiz_data/q1'), { term: 'Femur', category: 'limb' });
    await setDoc(doc(d, 'categories/limb/images/femur_PNG'), { filename: 'femur.PNG', category: 'limb' });
    await setDoc(doc(d, 'categories/limb/images/femur_PNG/terms/q1'), { term: 'Femur', category: 'limb' });
    await setDoc(doc(d, 'users/bob/terms/x'), { secret: 'bob 的' });
    await setDoc(doc(d, 'users/bob/images/x'), { secret: 'bob 的' });
    await setDoc(doc(d, 'corrections/bone/views/v1'), { key: 'fig|v1', marks: '[]', by: 'adm' });
  });

  // ================= 正式版 main 的程式（網站根目錄，規則發布後仍在跑） =================
  const M = await program(MAIN_SRC, 'alice');
  await check('main：touchUser 寫得進 users/{uid}', async () => {
    await M.touchUser(); const u = await peek('users/alice'); assert(u && u.displayName === '測試 alice' && u.lastLogin, JSON.stringify(u));
  });
  await check('main：putProgress／putExamDate／getProgress 照常讀寫 progress', async () => {
    assert(await M.putProgress('repro', mem(1), 'alice'), 'putProgress 回 false');
    assert(await M.putExamDate('repro', '2027-01-15'), 'putExamDate 回 false');
    const r = await M.getProgress('repro', 'alice');
    assert(r && r.state && r.state.units.k1 && r.examDate === '2027-01-15', JSON.stringify(r));
  });
  await check('main：putNote（一般卡、墓碑）照常寫、listNotes 讀得到', async () => {
    const t = Date.now();
    assert(await M.putNote('repro~testis', card(t, 'main 寫的'), 'alice'), 'putNote 回 false');
    assert(await M.putNote('repro~ovary', tomb(t), 'alice'), '墓碑 putNote 回 false');
    const all = await M.listNotes('alice');
    assert(all['repro~testis'].text === 'main 寫的' && all['repro~ovary'].deleted === true && !('sAt' in all['repro~testis']), JSON.stringify(Object.keys(all)));
  });
  await check('main：講義圖金鑰（非白名單回 null）、讀校正、isAdmin', async () => {
    assert(await M.getImageKey() === null, '非白名單應拿不到金鑰');
    const c = await M.getCorrections('bone'); assert(c && Array.isArray(c['fig|v1']), JSON.stringify(c));
    assert(await M.isAdmin() === false, 'alice 不是管理員');
  });
  const MV = await program(MAIN_SRC, 'vw'), MA = await program(MAIN_SRC, 'adm');
  await check('main：白名單、管理員拿得到 secrets/images 金鑰；管理員寫、刪校正', async () => {
    assert(await MV.getImageKey() === 'KEY-B64' && await MA.getImageKey() === 'KEY-B64', '白名單／管理員要拿得到金鑰');
    await MA.putCorrection('bone', 'fig|v2', [{ x: 1 }]); assert((await peek('corrections/bone/views/fig~v2')).by === 'adm', '校正沒寫進去');
    await MA.putCorrection('bone', 'fig|v2', null); assert(await peek('corrections/bone/views/fig~v2') === null, '校正沒刪掉');
  });

  // ================= 這版的程式（正式網址） =================
  const N = await program(NEW_SRC, 'alice');
  await check('新程式：syncProgress（transaction）讀到 main 寫的、合併後寫回 progress；putExamDate', async () => {
    let seen = null;
    assert(await N.syncProgress('repro', 'alice', r => { seen = r; return Object.assign(mem(2), { units: Object.assign({}, r.state.units, mem(2).units) }); }), 'syncProgress 回 false');
    const r = await N.getProgress('repro', 'alice');
    assert(seen && seen.state.units.k1 && seen.at > 0 && r.state.units.k1 && r.state.units.k2 && r.examDate === '2027-01-15', JSON.stringify(r));
    assert(await N.putExamDate('repro', ''), 'putExamDate 回 false');
  });
  await check('新程式：touchUser、putNote 帶伺服器時間 sAt，main 舊程式寫的卡可以直接覆寫', async () => {
    await N.touchUser();
    assert(await N.putNote('repro~testis', card(Date.now(), '新程式改的'), 'alice'), 'putNote 回 false');
    const d = await peek('users/alice/notes/repro~testis'); assert(d.sAt instanceof Timestamp && d.text === '新程式改的', JSON.stringify(d));
  });
  await check('新程式：listNotes(since) 只拿 sAt 比 since 晚的卡；沒 sAt 的舊卡只在整包時出現；getNote 單張', async () => {
    const all = await N.listNotes('alice'), t = all['repro~testis'].sAt;
    assert(Number.isInteger(t) && t > 1.6e15 && all['repro~ovary'] && !('sAt' in all['repro~ovary']), 'sAt 要換成整數微秒：' + t);
    assert(Object.keys(await N.listNotes('alice', t)).length === 0, '沒有新寫的卡時增量應該是空的（最後一張不能每次重抓）');
    await N.putNote('c~new', card(Date.now(), '之後新加的', { mod: '', key: '' }), 'alice');
    const inc = await N.listNotes('alice', t);
    assert(Object.keys(inc).join() === 'c~new', '增量應只有 c~new：' + Object.keys(inc));
    await M.putNote('repro~ovary', card(Date.now(), 'main 又改了這張', { key: 'ovary' }), 'alice'); // 舊程式寫：不帶 sAt
    assert(!('repro~ovary' in await N.listNotes('alice', t)), '舊程式寫的（沒 sAt）增量查不到——靠 notes-sync 每天整包一次補');
    assert((await N.listNotes('alice'))['repro~ovary'].text === 'main 又改了這張', '整包要讀得到舊程式寫的');
    assert((await N.getNote('repro~ovary', 'alice')).text === 'main 又改了這張' && await N.getNote('nope', 'alice') === null, 'getNote');
  });

  // ================= 這版的程式在 /preview/ 底下 =================
  await admin(async d => {
    await setDoc(doc(d, 'users/alice/progress/avian'), { state: JSON.stringify(mem(7)), savedAt: 1, updatedAt: serverTimestamp(), examDate: '2027-02-01' });
    await setDoc(doc(d, 'users/alice/progress/bone'), { state: JSON.stringify(mem(9)), savedAt: 1, updatedAt: serverTimestamp(), examDate: '2027-01-01' });
  });
  const prodBefore = await admin(async d => {
    const o = {}; for (const c of ['progress', 'notes']) (await getDocs(collection(d, 'users/alice/' + c))).forEach(s => { o[c + '/' + s.id] = JSON.stringify(s.data()); }); return o;
  });
  const P = await program(NEW_SRC, 'alice', '/anatomy-quiz/preview/avian/');
  await check('預覽版：col() 換成 pv_ 前綴；正式網址不換', async () => {
    assert(P.col('progress') === 'pv_progress' && P.col('notes') === 'pv_notes' && N.col('progress') === 'progress', [P.col('progress'), N.col('progress')].join());
  });
  await check('預覽版：第一次讀正式版那份當起點，寫只寫 pv_progress', async () => {
    const r = await P.getProgress('avian', 'alice'); assert(r && r.state.units.k7 && r.examDate === '2027-02-01', '起點應是正式版那份：' + JSON.stringify(r));
    let seen = null;
    await P.syncProgress('avian', 'alice', x => { seen = x; return Object.assign(mem(8), { units: Object.assign({}, x.state.units, mem(8).units) }); });
    assert(seen && seen.state.units.k7, 'transaction 裡也要拿到正式版起點');
    const pv = await peek('users/alice/pv_progress/avian'); assert(pv && JSON.parse(pv.state).units.k8, 'pv_progress 沒寫進去');
    await P.putExamDate('avian', '2027-03-03');
    assert((await peek('users/alice/pv_progress/avian')).examDate === '2027-03-03', 'pv 考試日期');
    const again = await P.getProgress('avian', 'alice'); assert(again.state.units.k8 && again.examDate === '2027-03-03', '之後讀自己那份');
  });
  await check('預覽版：只存過考試日期（還沒有 state）時仍讀正式版的紀錄，考試日期用自己的', async () => {
    await P.putExamDate('bone', '2027-04-04');
    const r = await P.getProgress('bone', 'alice'); assert(r.state.units.k9 && r.examDate === '2027-04-04', JSON.stringify(r));
  });
  await check('預覽版：筆記第一次讀正式版的卡（拿掉 sAt），寫只寫 pv_notes；之後只讀 pv_notes', async () => {
    const seed = await P.listNotes('alice');
    assert(seed['repro~testis'] && !('sAt' in seed['repro~testis']), '起點應是正式版的卡、不帶 sAt：' + Object.keys(seed));
    assert(await P.putNote('repro~testis', card(Date.now(), '預覽版改的'), 'alice'), 'putNote 回 false');
    const own = await P.listNotes('alice');
    assert(Object.keys(own).join() === 'repro~testis' && own['repro~testis'].text === '預覽版改的' && own['repro~testis'].sAt > 0, '之後只讀 pv_notes：' + Object.keys(own));
    assert((await P.getNote('repro~testis', 'alice')).text === '預覽版改的', 'getNote 讀 pv_notes');
  });
  await check('預覽版：正式版的 progress／notes 一個位元組都沒變', async () => {
    assert(Object.keys(prodBefore).length >= 4, '對照組是空的：' + Object.keys(prodBefore));
    const after = await admin(async d => {
      const o = {}; for (const c of ['progress', 'notes']) (await getDocs(collection(d, 'users/alice/' + c))).forEach(s => { o[c + '/' + s.id] = JSON.stringify(s.data()); }); return o;
    });
    const diff = Object.keys(Object.assign({}, prodBefore, after)).filter(k => prodBefore[k] !== after[k]);
    assert(!diff.length, '正式版資料被預覽版改到了：' + diff);
  });

  // ================= 舊版骨骼 legacy/bone-v10 的寫入形狀 =================
  const A = db('alice'), B = db('bob');
  await check('legacy：users/{uid} 登入軌跡（email、displayName、lastLogin 毫秒）', () => ok(setDoc(doc(A, 'users/alice'), { email: 'a@example.com', displayName: '未知學生', lastLogin: Date.now() }, { merge: true })));
  await check('legacy：user_stats 存讀自己的；多餘欄位、dailyStats 亂塞、寫別人的被拒', async () => {
    await ok(setDoc(doc(A, 'user_stats/alice'), { maxCombo: 3, currentCombo: 1, dailyStats: { date: '2026-12-10', count: 4 }, lastUpdated: Date.now() }, { merge: true }));
    await ok(getDoc(doc(A, 'user_stats/alice')));
    await no(setDoc(doc(A, 'user_stats/alice'), { junk: 'x'.repeat(1000) }, { merge: true }));
    await no(setDoc(doc(A, 'user_stats/alice'), { dailyStats: { date: '2026-12-10', count: 1, blob: 'x' } }, { merge: true }));
    await no(setDoc(doc(A, 'user_stats/alice'), { maxCombo: 'a lot' }, { merge: true }));
    await no(setDoc(doc(B, 'user_stats/alice'), { maxCombo: 1 }));
    await no(getDoc(doc(B, 'user_stats/alice')));
  });
  await check('legacy：user_progress 照舊（自己的可寫可讀）', async () => {
    await ok(setDoc(doc(A, 'user_progress/alice_q1'), { userId: 'alice', quizId: 'q1', interval: 1 }));
    await ok(getDoc(doc(A, 'user_progress/alice_q1')));
  });
  await check('legacy：quiz_data 讀得到、寫不了；categories 底下的 images／terms 讀得到', async () => {
    await ok(getDocs(collection(A, 'quiz_data'))); await no(setDoc(doc(A, 'quiz_data/q1'), { term: 'x' }));
    await ok(getDoc(doc(A, 'categories/limb/images/femur_PNG'))); await ok(getDocs(collection(A, 'categories/limb/images/femur_PNG/terms')));
    await no(getDoc(doc(db(null), 'quiz_data/q1')));
  });
  await check('legacy：舊版的 collectionGroup(terms／images) 查詢照常可讀；未登入不行；任何路徑（含自己的 users 底下）都寫不了 terms／images', async () => {
    for (const p of ['categories/limb/images/femur_PNG/terms/q2', 'users/alice/terms/x', 'users/alice/images/x', 'terms/x', 'images/x'])
      await no(setDoc(doc(A, p), { term: 'x' }));
    await ok(getDocs(collectionGroup(A, 'terms'))); await ok(getDocs(collectionGroup(A, 'images')));
    await no(getDocs(collectionGroup(db(null), 'terms')));
  });

  // ================= 規則本身：別人、超大、多餘欄位、刪除、secrets =================
  await check('別人：讀寫不到 alice 的 users 文件、progress、notes、pv_progress、pv_notes；沒登入也不行', async () => {
    for (const p of ['users/alice', 'users/alice/progress/repro', 'users/alice/notes/repro~testis', 'users/alice/pv_progress/avian', 'users/alice/pv_notes/repro~testis']) {
      await no(getDoc(doc(B, p))); await no(getDoc(doc(db(null), p)));
    }
    await no(setDoc(doc(B, 'users/alice/progress/repro'), { examDate: '' }, { merge: true }));
    await no(setDoc(doc(B, 'users/alice/pv_progress/repro'), { examDate: '' }, { merge: true }));
    await no(setDoc(doc(B, 'users/alice/notes/x'), card(1)));
    await no(setDoc(doc(B, 'users/alice/pv_notes/x'), card(1)));
    await no(getDocs(collection(B, 'users/alice/notes')));
    await no(setDoc(doc(B, 'users/alice'), { displayName: 'x' }, { merge: true }));
  });
  await check('users/{uid}：多餘欄位、超長名字、lastLogin 型別不對、刪除都被拒', async () => {
    await no(setDoc(doc(A, 'users/alice'), { dump: 'x' }, { merge: true }));
    await no(setDoc(doc(A, 'users/alice'), { displayName: 'x'.repeat(201) }, { merge: true }));
    await no(setDoc(doc(A, 'users/alice'), { email: 'x'.repeat(321) }, { merge: true }));
    await no(setDoc(doc(A, 'users/alice'), { lastLogin: 'yesterday' }, { merge: true }));
    await no(deleteDoc(doc(A, 'users/alice')));
  });
  for (const c of ['progress', 'pv_progress']) await check(c + '：多餘欄位、savedAt 不是數字、state 超過 90 萬字、單元不在名單、examDate 格式錯都被拒；合法形狀可過', async () => {
    const p = 'users/alice/' + c + '/neuro';
    await ok(setDoc(doc(A, p), { state: '{}', savedAt: 1, updatedAt: serverTimestamp() }, { merge: true }));
    await no(setDoc(doc(A, p), { state: '{}', savedAt: 1, junk: 1 }, { merge: true }));
    await no(setDoc(doc(A, p), { savedAt: '1' }, { merge: true }));
    await no(setDoc(doc(A, p), { state: 'x'.repeat(900000) }, { merge: true }));
    await no(setDoc(doc(A, 'users/alice/' + c + '/hacked'), { examDate: '' }, { merge: true }));
    await no(setDoc(doc(A, p), { examDate: '明天' }, { merge: true }));
    await no(setDoc(doc(A, p), { updatedAt: 5 }, { merge: true }));
  });
  for (const c of ['notes', 'pv_notes']) await check(c + '：多餘欄位、文字超過上限、假的 sAt、超長 id／名稱都被拒；刪除被拒；sAt＝伺服器時間或不帶可過', async () => {
    const p = 'users/alice/' + c + '/repro~testis';
    await ok(setDoc(doc(A, p), card(5)));
    await ok(setDoc(doc(A, p), Object.assign(card(6), { sAt: serverTimestamp() })));
    await no(setDoc(doc(A, p), Object.assign(card(7), { sAt: Timestamp.fromMillis(Date.now() + 864e5) })));
    await no(setDoc(doc(A, p), Object.assign(card(7), { junk: 1 })));
    await no(setDoc(doc(A, p), card(7, 'x'.repeat(100000))));
    await no(setDoc(doc(A, p), card(7, '', { en: 'x'.repeat(201) })));
    await no(setDoc(doc(A, p), Object.assign(card(7), { updatedAt: '7' })));
    await no(setDoc(doc(A, 'users/alice/' + c + '/' + 'x'.repeat(161)), card(7)));
    await no(deleteDoc(doc(A, p)));
  });
  await check('secrets：白名單只讀得到 images，讀不到同集合別的文件；非白名單讀不到；沒人寫得了；不能自己加進 admins／viewers', async () => {
    const V = db('vw');
    await ok(getDoc(doc(V, 'secrets/images'))); await no(getDoc(doc(V, 'secrets/other'))); await no(getDoc(doc(db('adm'), 'secrets/other')));
    await no(getDoc(doc(A, 'secrets/images'))); await no(setDoc(doc(db('adm'), 'secrets/images'), { key: 'x' }));
    await no(setDoc(doc(A, 'admins/alice'), {})); await no(setDoc(doc(A, 'viewers/alice'), {}));
  });
  await check('校正：所有人可讀、非管理員寫不了', async () => {
    await ok(getDoc(doc(db(null), 'corrections/bone/views/v1')));
    await no(setDoc(doc(A, 'corrections/bone/views/v9'), { key: 'k', marks: '[]', by: 'alice' }));
  });
} finally {
  await env.cleanup().catch(() => {});
  fs.rmSync(SHIM, { recursive: true, force: true });
  if (emu) emu.kill();
}
console.log(`rules: ${pass}/${pass + failed} 通過${failed ? '（' + failed + ' 條失敗）' : ''}`);
process.exit(failed ? 1 : 0);
