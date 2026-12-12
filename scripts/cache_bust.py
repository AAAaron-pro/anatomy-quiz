"""本站的 .js／.css 引用加上 ?v=<內容雜湊>，檔案一改網址就變，瀏覽器（尤其 iPad Safari）不會拿舊快取。

兩層都要加，少一層就會出現「新的 sync.js 配到快取裡舊的 cloud.js」：
1. JS 檔裡的引用：import … from './x.js'、import('./x.js')、動態插入的 '../notes/x.css'（相對路徑、指向存在的檔案的字串），
   以及筆記頁動態載入的 '<單元>/data.js'（程式裡寫成 '/data.js'，版本＝全部單元 data.js 合起來的雜湊）。
2. 各頁 index.html 的 src／href。
被引用的檔案先改好再算雜湊，所以最底層的檔案一改，一路往上到 HTML 的網址都會變。
同一個模組在每個地方的網址必須一模一樣（網址不同瀏覽器會當成兩個模組各執行一次），所以 JS 裡的本站引用一律寫成上面這幾種字串，讓這支腳本統一改。

assemble.py 組完會呼叫；只改了 runtime／shared／notes 等檔案沒重新組裝時，直接跑：python scripts/cache_bust.py
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = ["index.html", "bone/index.html", "repro/index.html", "avian/index.html", "neuro/index.html", "muscle/index.html", "notes/index.html"]
JS_DIRS = ["shared", "notes", "runtime"]
REF = re.compile(r'((?:src|href)=")((?!https?:|//|#)[^"?#]+\.(?:js|css))(?:\?v=[0-9a-f]*)?(")')
JS_REF = re.compile(r"""(['"])(\.{1,2}/[^'"?#\s]+\.(?:js|css))(?:\?v=[0-9a-f]*)?\1""")
DATA_REF = re.compile(r"""(['"])(/data\.js)(?:\?v=[0-9a-f]*)?\1""")


def digest(b: bytes) -> str:
    return hashlib.sha1(b).hexdigest()[:8]


def rewrite(p: Path, sub) -> bool:
    """照原樣的換行讀寫（不轉 CRLF），內容有變才寫。"""
    with open(p, encoding="utf-8", newline="") as f:
        s = f.read()
    t = sub(s)
    if t != s:
        with open(p, "w", encoding="utf-8", newline="") as f:
            f.write(t)
    return t != s


def apply_js(root: Path = ROOT) -> int:
    files = [p for d in JS_DIRS for p in sorted((root / d).glob("*.js"))]
    data = digest(b"".join(digest(p.read_bytes()).encode() for p in sorted(root.glob("*/data.js"))))
    changed: set[Path] = set()
    for _ in range(len(files) + 1):  # import 鏈有幾層就要幾輪；沒有變動就停
        again = False
        for p in files:
            def ver(m, p=p):
                f = (p.parent / m.group(2)).resolve()
                return f"{m.group(1)}{m.group(2)}?v={digest(f.read_bytes())}{m.group(1)}" if f.is_file() else m.group(0)

            if rewrite(p, lambda s: DATA_REF.sub(lambda m: f"{m.group(1)}{m.group(2)}?v={data}{m.group(1)}", JS_REF.sub(ver, s))):
                changed.add(p)
                again = True
        if not again:
            return len(changed)
    raise SystemExit("版本號一直在變：JS 檔之間的 import 有循環，請先解開")


def apply(root: Path = ROOT) -> int:
    n = apply_js(root)
    for rel in PAGES:
        p = root / rel
        if not p.exists():
            continue

        def ver(m, p=p):
            f = (p.parent / m.group(2)).resolve()
            if not f.is_file():
                return m.group(0)
            return f"{m.group(1)}{m.group(2)}?v={digest(f.read_bytes())}{m.group(3)}"

        n += rewrite(p, lambda s: REF.sub(ver, s))
    return n


if __name__ == "__main__":
    print(f"快取版本號：更新 {apply()} 個檔案")
