"""題目↔構造單元校正層的合約：python tests/quiz_units_test.py
- 校正層的題目、單元都存在且有內容（apply 會 assert）
- 組好的 <unit>/data.js 已套用校正（再套一次改 0 題）
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import quiz_units as QU  # noqa: E402

conf = json.loads(QU.SRC.read_text(encoding="utf-8"))
errs = []
for uid in conf:
    if uid.startswith("_"):
        continue
    s = (ROOT / uid / "data.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("{"): s.rindex("}") + 1])
    n = QU.apply(uid, d, conf)
    if n:
        errs.append(f"{uid}: data.js 還有 {n} 題沒套用校正（跑 python scripts/quiz_units.py）")
print("\n".join(errs) or f"OK（{sum(len(v) for k, v in conf.items() if not k.startswith('_'))} 題）")
sys.exit(1 if errs else 0)
