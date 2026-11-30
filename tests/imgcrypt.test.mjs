// 講義圖加密合約：瀏覽器 WebCrypto 解得開、輸出固定（改圖才換檔）、公開 repo 裡沒有明文講義圖、本機加密檔沒過期。
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { encryptOne, encryptAll, decryptOne, KEY_FILE, MODULES } from '../scripts/encrypt_images.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const isWebp = (b) => b.length > 12 && b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP';
let pass = 0;
const ok = (name) => { pass++; console.log('PASS ', name); };

// 1. 和 shared/imgcrypt.js 同一套 WebCrypto 呼叫解得開；同一張圖兩次輸出一樣、不同圖 IV 不同
const key = crypto.randomBytes(32), pt = Buffer.from('RIFF\0\0\0\0WEBPfake-image-bytes');
const enc = encryptOne(key, pt);
const k = await crypto.webcrypto.subtle.importKey('raw', key, 'AES-GCM', false, ['decrypt']);
const out = Buffer.from(await crypto.webcrypto.subtle.decrypt({ name: 'AES-GCM', iv: enc.subarray(0, 12) }, k, enc.subarray(12)));
assert.ok(out.equals(pt)); ok('WebCrypto 解密');
assert.ok(encryptOne(key, pt).equals(enc)); ok('同圖輸出固定');
assert.ok(!encryptOne(key, Buffer.concat([pt, Buffer.from('x')])).subarray(0, 12).equals(enc.subarray(0, 12))); ok('不同圖 IV 不同');
const bad = Buffer.from(enc); bad[20] ^= 1;
assert.throws(() => decryptOne(key, bad)); ok('密文被改會解密失敗');

// 2. encryptAll：只寫有變動的、刪掉來源已不在的
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'imgenc-'));
fs.mkdirSync(path.join(tmp, 'repro', 'images', 'male'), { recursive: true });
fs.writeFileSync(path.join(tmp, 'repro', 'images', 'male', 'a.webp'), pt);
fs.writeFileSync(path.join(tmp, 'repro', 'images', 'b.webp'), Buffer.from('RIFF\0\0\0\0WEBPother'));
assert.deepEqual(encryptAll(tmp, key, ['repro']), { written: 2, same: 0, removed: 0 });
fs.unlinkSync(path.join(tmp, 'repro', 'images', 'b.webp'));
assert.deepEqual(encryptAll(tmp, key, ['repro']), { written: 0, same: 1, removed: 1 });
assert.ok(decryptOne(key, fs.readFileSync(path.join(tmp, 'repro', 'images.enc', 'male', 'a.webp.bin'))).equals(pt));
fs.rmSync(tmp, { recursive: true, force: true }); ok('只更新有變動的檔');

// 3. git 會收進去的檔（已追蹤＋未忽略的新檔）不能有明文講義圖
const files = execFileSync('git', ['ls-files', '-co', '--exclude-standard', '--', ...MODULES], { cwd: ROOT, encoding: 'utf8' }).split('\n').filter(Boolean);
const leaks = files.filter((f) => /\/images\//.test(f) || (fs.existsSync(path.join(ROOT, f)) && isWebp(fs.readFileSync(path.join(ROOT, f)).subarray(0, 12))));
assert.deepEqual(leaks, []); ok(`repo 裡沒有明文講義圖（檢查 ${files.length} 個檔）`);
assert.ok(!files.some((f) => /hub_image_key/.test(f))); ok('金鑰不在 repo');

// 4. 有金鑰與明文圖的電腦：每張圖都有對得上的加密檔（忘了重跑加密會在這裡抓到）
if (fs.existsSync(KEY_FILE)) {
  const kk = Buffer.from(fs.readFileSync(KEY_FILE, 'utf8').trim(), 'base64');
  let n = 0;
  for (const m of MODULES) {
    const src = path.join(ROOT, m, 'images'); if (!fs.existsSync(src)) continue;
    for (const f of fs.readdirSync(src, { recursive: true }).filter((f) => f.endsWith('.webp'))) {
      const bin = path.join(ROOT, m, 'images.enc', f + '.bin');
      assert.ok(fs.existsSync(bin), '缺加密檔：' + bin);
      assert.ok(fs.readFileSync(bin).equals(encryptOne(kk, fs.readFileSync(path.join(src, f)))), '加密檔過期：' + bin);
      n++;
    }
  }
  ok(`本機 ${n} 張講義圖的加密檔都是最新`);
} else console.log('SKIP  沒有金鑰，略過加密檔新舊檢查');

console.log(`\n${pass} passed`);
