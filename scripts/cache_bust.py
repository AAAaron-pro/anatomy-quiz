"""各頁 index.html 引用的本站 .js／.css 加上 ?v=<內容雜湊>，檔案一改網址就變，瀏覽器（尤其 iPad Safari）不會拿舊快取。

assemble.py 組完會呼叫；只改了 runtime／shared 等檔案沒重新組裝時，直接跑：python scripts/cache_bust.py
"""
from __future__ import annotations

import hashlib
import re
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
PAGES = ["index.html", "bone/index.html", "repro/index.html", "avian/index.html", "neuro/index.html", "muscle/index.html", "notes/index.html"]
REF = re.compile(r'((?:src|href)=")((?!https?:|//|#)[^"?#]+\.(?:js|css))(?:\?v=[0-9a-f]*)?(")')


def apply(root: Path = ROOT) -> int:
    n = 0
    for rel in PAGES:
        p = root / rel
        if not p.exists():
            continue
        s = p.read_text(encoding="utf-8")

        def ver(m):
            f = (p.parent / m.group(2)).resolve()
            if not f.is_file():
                return m.group(0)
            return f'{m.group(1)}{m.group(2)}?v={hashlib.sha1(f.read_bytes()).hexdigest()[:8]}{m.group(3)}'

        t = REF.sub(ver, s)
        if t != s:
            p.write_text(t, encoding="utf-8")
            n += 1
    return n


if __name__ == "__main__":
    print(f"快取版本號：更新 {apply()} 個頁面")
