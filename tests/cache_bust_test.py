"""scripts/cache_bust.py 的合約：python3 tests/cache_bust_test.py（只在暫存資料夾裡跑，不會改 repo 的檔）
- HTML 的 src／href、JS 裡的 import（靜態、動態）與動態插入的 css／data.js 都帶 ?v=
- 最底層的檔案一改，一路往上（引用它的 JS → HTML）的版本號都跟著變
- 同一個模組在每個地方的網址一樣；重跑一次沒有變動；import 有循環會中止
- 真的網站：從各頁實際載入的 JS 一路追 import，找出會被瀏覽器載入的資料夾（不拿 cache_bust.JS_DIRS 當範圍：它漏了資料夾時這裡才抓得到，b9 C04）；
  這些資料夾都要在 JS_DIRS 裡，跑完之後沒有任何不帶版本號的本站 import
"""
import re
import shutil
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import cache_bust  # noqa: E402

errs = []


def check(ok, msg):
    if not ok:
        errs.append(msg)


def ver(text, name):
    m = re.search(re.escape(name) + r"\?v=([0-9a-f]{8})", text)
    return m.group(1) if m else None


with tempfile.TemporaryDirectory() as t:
    r = Path(t)
    for d in ("shared", "notes", "runtime", "repro", "bone"):
        (r / d).mkdir()
    (r / "repro/index.html").write_text('<link rel="stylesheet" href="../runtime/app.css"><script src="data.js"></script>\n<script type="module" src="../shared/sync.js?v=00000000"></script>\n<a href="https://x.test/a.js">x</a>', encoding="utf-8")
    (r / "runtime/app.css").write_text("body{}", encoding="utf-8")
    (r / "repro/data.js").write_text("window.VR_DATA={}", encoding="utf-8")
    (r / "bone/data.js").write_text("window.VR_DATA={b:1}", encoding="utf-8")
    (r / "shared/cloud.js").write_text("const SDK = 'https://www.gstatic.com/x/'; import(SDK + 'firebase-app.js');\nexport const a = 1;\n", encoding="utf-8")
    (r / "shared/imgcrypt.js").write_text("import { a } from './cloud.js';\n", encoding="utf-8")
    (r / "shared/sync.js").write_text("import('./imgcrypt.js');\r\nPromise.all([import('./cloud.js'), import(\"./quick.js\")]);\r\n", encoding="utf-8", newline="")
    (r / "shared/quick.js").write_text("css('../notes/quick.css'); const m = await import('../notes/ink.js'); const gone = './nope.js';\n", encoding="utf-8")
    (r / "notes/quick.css").write_text("a{}", encoding="utf-8")
    (r / "notes/ink.js").write_text("export const ink = 1;\n", encoding="utf-8")
    (r / "notes/notes.js").write_text("import { a } from '../shared/cloud.js';\ns.src = '../' + mod + '/data.js';\n", encoding="utf-8")
    n1 = cache_bust.apply(r)
    read = lambda p: (r / p).read_bytes().decode("utf-8")
    html, sync, img, quick, notes = read("repro/index.html"), read("shared/sync.js"), read("shared/imgcrypt.js"), read("shared/quick.js"), read("notes/notes.js")
    check(n1 == 5, f"第一次應該改 4 個 JS＋1 頁，實際 {n1}")
    check(all(ver(html, x) for x in ("app.css", "data.js", "sync.js")) and "https://x.test/a.js\"" in html, "HTML 的本站引用要帶版本號、外站不動")
    check(ver(sync, "imgcrypt.js") and ver(sync, "cloud.js") and ver(sync, "quick.js"), "動態 import（單、雙引號）要帶版本號")
    check(ver(img, "cloud.js") == ver(sync, "cloud.js") == ver(notes, "cloud.js"), "同一個模組在每個地方的網址要一樣")
    check(ver(quick, "quick.css") and ver(quick, "ink.js") and "'./nope.js'" in quick, "動態插入的 css／js 要帶版本號；指不到檔案的字串不動")
    check(ver(notes, "/data.js") and "firebase-app.js'" in read("shared/cloud.js"), "筆記頁動態載入的 data.js 要帶版本號；外站 SDK 不動")
    check("\r\n" in sync and "\r\r" not in sync, "換行要照原樣（不轉 CRLF／LF）")
    check(cache_bust.apply(r) == 0, "重跑一次不該有變動")
    # 改最底層的 cloud.js：imgcrypt.js、sync.js 的內容與 HTML 裡 sync.js 的版本號都要變
    (r / "shared/cloud.js").write_text(read("shared/cloud.js") + "export const b = 2;\n", encoding="utf-8")
    cache_bust.apply(r)
    check(ver(read("shared/imgcrypt.js"), "cloud.js") != ver(img, "cloud.js"), "cloud.js 改了，引用它的版本號要變")
    check(ver(read("shared/sync.js"), "imgcrypt.js") != ver(sync, "imgcrypt.js"), "底層改了，上一層（imgcrypt.js）的版本號要變")
    check(ver(read("repro/index.html"), "sync.js") != ver(html, "sync.js"), "底層改了，HTML 裡入口（sync.js）的版本號要變")
    # 改別的單元的 data.js：筆記頁的 data.js 版本號要變
    (r / "bone/data.js").write_text("window.VR_DATA={b:2}", encoding="utf-8")
    cache_bust.apply(r)
    check(ver(read("notes/notes.js"), "/data.js") != ver(notes, "/data.js"), "任一單元的 data.js 改了，筆記頁的版本號要變")
    (r / "notes/ink.js").write_text("import '../shared/quick.js';\n", encoding="utf-8")
    try:
        cache_bust.apply(r)
        check(False, "import 有循環要中止")
    except SystemExit:
        pass

# 真的網站會載入哪些 JS：各頁的 <script src> 加上 JS 之間的 import（含動態 import）
SRC_RE = re.compile(r'<script[^>]*\bsrc="((?!https?:|//)[^"?#]+\.js)')
seen, todo = set(), []
for rel in cache_bust.PAGES:
    if (ROOT / rel).is_file():
        todo += [((ROOT / rel).parent / m.group(1)).resolve() for m in SRC_RE.finditer((ROOT / rel).read_text(encoding="utf-8"))]
while todo:
    f = todo.pop()
    if f in seen or not f.is_file():
        continue
    seen.add(f)
    todo += [(f.parent / m.group(2)).resolve() for m in cache_bust.JS_REF.finditer(f.read_text(encoding="utf-8")) if m.group(2).endswith(".js")]
LOADED = sorted({str(f.parent.relative_to(ROOT)) for f in seen if f.name != "data.js"})
check({"shared", "notes", "runtime"} <= set(LOADED), f"追得到的 JS 資料夾太少（{LOADED}），這支測試的追蹤壞了")
missing = [d for d in LOADED if d not in cache_bust.JS_DIRS]
check(not missing, f"scripts/cache_bust.py 的 JS_DIRS 少了 {missing}：這些資料夾的 JS 會被頁面載入，裡面的 import 不會加版本號")

# 真的網站（複製到暫存資料夾再跑）
with tempfile.TemporaryDirectory() as t:
    r = Path(t)
    for d in sorted(set(LOADED) | set(cache_bust.JS_DIRS)):
        shutil.copytree(ROOT / d, r / d)
    for rel in cache_bust.PAGES + [str(p.relative_to(ROOT)) for p in ROOT.glob("*/data.js")]:
        if (ROOT / rel).is_file():
            (r / rel).parent.mkdir(parents=True, exist_ok=True)
            shutil.copy(ROOT / rel, r / rel)
    cache_bust.apply(r)
    check(cache_bust.apply(r) == 0, "真的網站：重跑一次不該有變動")
    imp = re.compile(r"""(?:\bfrom\s*|\bimport\s*\(?\s*)(['"`])([^'"`]+)\1""")
    for d in LOADED:
        for p in sorted((r / d).glob("*.js")):
            s = p.read_text(encoding="utf-8")
            for m in imp.finditer(s):
                u = m.group(2)
                if u.startswith((".", "/")) and "?v=" not in u:
                    errs.append(f"{d}/{p.name} 的 import {u!r} 沒有版本號（本站模組的引用要寫成 './x.js' 這種固定字串）")
    check(ver((r / "notes/notes.js").read_text(encoding="utf-8"), "/data.js"), "notes/notes.js 動態載入的 data.js 沒有版本號")
    for rel in cache_bust.PAGES:
        s = (r / rel).read_text(encoding="utf-8")
        for m in re.finditer(r'(?:src|href)="((?!https?:|//|#|data:)[^"]+\.(?:js|css))"', s):
            errs.append(f"{rel} 的 {m.group(1)} 沒有版本號")
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
