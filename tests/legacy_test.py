"""舊站 legacy/bone-v10 的靜態守門：python3 tests/legacy_test.py（行為測試另見 tests/e2e_legacy.mjs）
- b5 B5-03：repo 內 git 追蹤的檔不含個人 email、本機路徑；舊站管理員改讀 Firestore admins/{uid}，不再寫 email 白名單
- b8 B8-01：tesseract.js 不用浮動版本（@5）、外部 <script src> 都要有 integrity＋crossorigin；動態載入也要帶 SRI

換 tesseract.js 版本時（要能連 jsDelivr）：
  查 5.x 最新版：curl -s https://data.jsdelivr.com/v1/packages/npm/tesseract.js | python3 -c "import json,sys;print([v['version'] for v in json.load(sys.stdin)['versions'] if v['version'].startswith('5.')][0])"
  算 SRI：curl -sL https://cdn.jsdelivr.net/npm/tesseract.js@<版本>/dist/tesseract.min.js | openssl dgst -sha384 -binary | openssl base64 -A
  把結果以 sha384-<base64> 填進 legacy/bone-v10/index.html 的 TESS_SRI，版本填 TESS_VER。
"""
import hashlib
import re
import subprocess
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
LEGACY = ROOT / "legacy/bone-v10/index.html"
src = LEGACY.read_text(encoding="utf-8")
errs = []
n = 0


def check(name, ok, detail=""):
    global n
    n += 1
    print(("ok  " if ok else "FAIL") + " " + name + ("" if ok else "：" + detail))
    if not ok:
        errs.append(name)


# ---- B5-03：個資 ----
# 原本白名單裡的 3 個 email 只存 sha256 前 16 碼（不讓本測試自己把 email 放回公開 repo）；Windows 使用者路徑一律不該出現
OLD_EMAIL_SHA = {"0b5fca664b9404a5", "f21cc41184ade7f2", "5767b003679869a4"}
EMAIL = re.compile(r"[\w.+-]+@[A-Za-z][\w-]*\.[A-Za-z][\w.]*")  # 網域開頭是數字的（tesseract.js@5.1.1）不算
WINPATH = re.compile(r"[A-Za-z]:(\\+|/)Users(\\+|/)", re.I)
tracked = subprocess.run(["git", "-C", str(ROOT), "ls-files", "-z"], capture_output=True, check=True).stdout.decode().split("\0")
hits = []
for rel in filter(None, tracked):
    p = ROOT / rel
    if not p.is_file():
        continue
    try:
        t = p.read_text(encoding="utf-8")
    except (UnicodeDecodeError, OSError):
        continue
    found = [m for m in EMAIL.finditer(t) if hashlib.sha256(m.group(0).lower().encode()).hexdigest()[:16] in OLD_EMAIL_SHA]
    found += list(WINPATH.finditer(t))
    hits += [f"{rel}:{t.count(chr(10), 0, m.start()) + 1}" for m in found]
check("git 追蹤的檔不含原白名單 email 與 Windows 本機使用者路徑", not hits, ", ".join(hits[:10]))

emails = EMAIL.findall(src)
check("舊站沒有任何 email 字串", not emails, ", ".join(emails[:5]))
check("舊站沒有 email 白名單變數", "ADMIN_EMAIL_WHITELIST" not in src)
check("舊站管理員改讀 Firestore admins/{uid}（同新站 shared/cloud.js）", "getDoc(doc(db, 'admins', user.uid))" in src)
m = re.search(r"function checkIsAdmin\(user\) \{(.*?)\n    \}", src, re.S)
check("checkIsAdmin 只比對 uid、不看 email", bool(m) and "uid" in m.group(1) and "email" not in m.group(1), m.group(1) if m else "找不到 checkIsAdmin")

# ---- B8-01：第三方腳本 ----
floating = re.findall(r"cdn\.jsdelivr\.net/npm/[\w.@/-]*?@(?!\$\{)(\d+(?:\.\d+)?)(?=[/'\"`])", src)
check("jsDelivr 沒有浮動版本（@5、@5.1 之類）", not floating, str(floating))
ver = re.search(r"const TESS_VER = '([^']*)'", src)
check("TESS_VER 是確切版本 x.y.z", bool(ver) and re.fullmatch(r"\d+\.\d+\.\d+", ver.group(1)) is not None, ver.group(1) if ver else "找不到 TESS_VER")

bad_tags = []
for tag in re.findall(r"<script\b[^>]*>", src, re.I):
    s = re.search(r"""\bsrc\s*=\s*["']([^"']+)""", tag, re.I)
    if s and re.match(r"(https?:)?//", s.group(1)):
        if not re.search(r"\bintegrity\s*=\s*[\"']sha(256|384|512)-", tag) or not re.search(r"\bcrossorigin\b", tag, re.I):
            bad_tags.append(tag)
check("外部 <script src> 都有 integrity＋crossorigin", not bad_tags, " | ".join(bad_tags))

loader = re.search(r"async function ensureOcrWorker\(\) \{(.*?)\n    \}\n", src, re.S)
body = loader.group(1) if loader else ""
check("動態載入 tesseract 設 integrity 與 crossOrigin、網址用 TESS_BASE",
      "s.integrity = TESS_SRI" in body and "s.crossOrigin = 'anonymous'" in body and "s.src = `${TESS_BASE}/tesseract.min.js`" in body, body[:200])
check("沒有 SRI 雜湊時不載第三方腳本", "!window.Tesseract && TESS_SRI" in body)
check("workerPath 鎖同一確切版本", "workerPath: `${TESS_BASE}/worker.min.js`" in body)
sri = re.search(r"const TESS_SRI = '([^']*)'", src)
check("TESS_SRI 已填 sha384（要能連 jsDelivr 才算得出，見本檔開頭）",
      bool(sri) and re.fullmatch(r"sha384-[A-Za-z0-9+/]{64}", sri.group(1)) is not None,
      repr(sri.group(1)) if sri else "找不到 TESS_SRI")

print(f"\n{n - len(errs)}/{n} 通過" + ("" if not errs else "；失敗：" + "、".join(errs)))
sys.exit(1 if errs else 0)
