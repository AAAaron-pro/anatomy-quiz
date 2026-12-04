/* 講義圖加密：<unit>/images/**.webp（不進 git）→ <unit>/images.enc/**.webp.bin（進公開 repo）。
   格式＝12 bytes IV ＋ AES-256-GCM 密文（尾端含 16 bytes tag），瀏覽器用 WebCrypto 直接解（shared/imgcrypt.js）。
   IV 由 HMAC(金鑰, 明文) 推得：同一張圖每次輸出都一樣，改圖時 git 只會換有變動的檔。
   金鑰（32 bytes base64）放 repo 外：../_private_backups/hub_image_key.txt；第一次用 --new-key 產生。
   用法：node scripts/encrypt_images.mjs [--new-key] [--prune] */
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const KEY_FILE = path.resolve(ROOT, '..', '_private_backups', 'hub_image_key.txt');
export const MODULES = ['repro', 'avian', 'neuro', 'muscle'];

export function encryptOne(key, pt) {
  const ivKey = crypto.createHash('sha256').update('hub-img-iv').update(key).digest();
  const iv = crypto.createHmac('sha256', ivKey).update(pt).digest().subarray(0, 12);
  const c = crypto.createCipheriv('aes-256-gcm', key, iv);
  return Buffer.concat([iv, c.update(pt), c.final(), c.getAuthTag()]);
}

export function decryptOne(key, buf) {
  const d = crypto.createDecipheriv('aes-256-gcm', key, buf.subarray(0, 12));
  d.setAuthTag(buf.subarray(buf.length - 16));
  return Buffer.concat([d.update(buf.subarray(12, buf.length - 16)), d.final()]);
}

const walk = (dir) => fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }).flatMap((e) => e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]) : [];

// 回傳 {written, same, removed}；圖片資料夾不存在的單元整個略過（不刪它的 .bin）
export function encryptAll(root, key, modules = MODULES, prune = false) {
  const n = { written: 0, same: 0, removed: 0 };
  for (const m of modules) {
    const src = path.join(root, m, 'images'), dst = path.join(root, m, 'images.enc');
    if (!fs.existsSync(src)) { console.log(`[${m}] 沒有 images/，略過`); continue; }
    const want = new Set();
    for (const f of walk(src).filter((f) => f.endsWith('.webp'))) {
      const out = path.join(dst, path.relative(src, f) + '.bin'), pt = fs.readFileSync(f), enc = encryptOne(key, pt);
      want.add(out);
      if (fs.existsSync(out) && fs.readFileSync(out).equals(enc)) { n.same++; continue; }
      if (!decryptOne(key, enc).equals(pt)) throw new Error('加密自我檢查失敗：' + f);
      fs.mkdirSync(path.dirname(out), { recursive: true });
      fs.writeFileSync(out, enc); n.written++;
    }
    const gone = walk(dst).filter((f) => !want.has(f)); // 來源圖已刪掉的
    // 一次刪很多通常是 images/ 沒同步完整，不是真的刪圖：要加 --prune 才刪
    if (gone.length > 5 && !prune) throw new Error(`[${m}] 有 ${gone.length} 個加密檔找不到來源圖；確定要刪請加 --prune`);
    for (const f of gone) { fs.unlinkSync(f); n.removed++; }
  }
  return n;
}

export function readKey(create) {
  if (!fs.existsSync(KEY_FILE)) {
    if (!create) throw new Error(`找不到金鑰 ${KEY_FILE}；第一次請加 --new-key 產生`);
    fs.mkdirSync(path.dirname(KEY_FILE), { recursive: true });
    fs.writeFileSync(KEY_FILE, crypto.randomBytes(32).toString('base64') + '\n', { flag: 'wx' });
    console.log('已產生新金鑰：' + KEY_FILE + '（請把內容貼到 Firestore secrets/images 的 key 欄位）');
  }
  const key = Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'base64');
  if (key.length !== 32) throw new Error('金鑰長度不是 32 bytes：' + KEY_FILE);
  return key;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const n = encryptAll(ROOT, readKey(process.argv.includes('--new-key')), MODULES, process.argv.includes('--prune'));
  console.log(`加密完成：新寫入 ${n.written}、未變動 ${n.same}、刪除 ${n.removed}`);
}
