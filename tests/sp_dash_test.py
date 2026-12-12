"""跨物種表「–」的意義與有結論的格（b6 D17，使用者 12-10 決定保留「–」）：python3 tests/sp_dash_test.py
- 「–」＝講義與教科書沒有提到：runtime/app.js 單元頁圖例、跨物種大表圖例與分級說明都要這樣寫，不能再寫「資料不足」
- 文字已有結論的格不能是「–」：公貓恥骨膀胱陷凹（各家畜共有）＝●
- content_fixes.json 的單元修正都已套到 data.js（再套 --patch 不會多改）
- sp_audit.py 沒有新候選（判讀過的文字經台灣用語層換譯名後仍算判讀過）
"""
import contextlib
import copy
import io
import json
import re
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import assemble  # noqa: E402
import sp_audit  # noqa: E402

errs = []
app = (ROOT / "runtime" / "app.js").read_text(encoding="utf-8")
if "資料不足" in app:
    errs.append("app.js 還有「資料不足」")
for pat, where in ((r"– 講義與教科書沒有提到</p>", "單元頁圖例"), (r"spxGl\('u'\) \+ '講義與教科書沒有提到</span>", "跨物種大表圖例"), (r"或講義與教科書沒有提到（–）", "大表分級說明")):
    if not re.search(pat, app):
        errs.append(f"app.js {where}沒有寫「–＝講義與教科書沒有提到」")

repro = assemble.load_data(ROOT / "repro" / "data.js")
cell = repro["units"]["pubovesical-pouch"]["content"]["sp"][5]
if cell[0] != "y":
    errs.append(f"repro pubovesical-pouch 公貓應為 ●：{cell}")

for uid, *_ in assemble.UNITS:
    d = assemble.load_data(ROOT / uid / "data.js")
    d2 = copy.deepcopy(d)
    with contextlib.redirect_stdout(io.StringIO()):
        n = assemble.apply_fixes(uid, d2, patch=True)
    if n:
        errs.append(f"[{uid}] content_fixes.json 還有 {n} 筆單元修正沒套到 data.js（跑 python3 scripts/assemble.py --patch --only {uid}）")

ok = sp_audit.reviewed()
for uid in ("bone", "repro", "avian", "neuro"):
    d = assemble.load_data(ROOT / uid / "data.js")
    rows = [r for r in sp_audit.audit(d, (d.get("meta", {}).get("species") or {}).get("*")) if (uid, r[0], r[1], r[2], r[3]) not in ok]
    if rows:
        errs.append(f"[{uid}] sp_audit 有 {len(rows)} 筆新候選：{rows[:3]}")

print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
