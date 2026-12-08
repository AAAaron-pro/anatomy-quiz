"""首頁進度分母的合約：python3 tests/units_total_test.py
- shared/units.js 每個單元的 total ＝ 該單元 data.js 實際可學的單元數（算法同 runtime/app.js 的 STUDY_UNITS：有 content、不是 generic、tier 不是 ref）
  兩邊不一致時，全部學完首頁也到不了 100%、考試計畫永遠算出還要新學
- 直接改寫 data.js 的腳本用的 unit_merge.sync_total：數字不同才改 units.js、其他欄位與格式不動
"""
import contextlib
import io
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import unit_merge  # noqa: E402

errs = []
src = (ROOT / "shared" / "units.js").read_text(encoding="utf-8")
reg = json.loads(src.split("=", 1)[1].rstrip().rstrip(";"))
app = (ROOT / "runtime" / "app.js").read_text(encoding="utf-8")
if "return U[k].content && !U[k].generic && U[k].tier !== 'ref'; });" not in app:
    errs.append("runtime/app.js 的 STUDY_UNITS 算法改了：這支測試與 scripts/unit_merge.py sync_total、assemble.py study_total 要跟著改")
for u in reg:
    if not u.get("ready"):
        continue
    s = (ROOT / u["id"] / "data.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("{"): s.rindex("}") + 1])
    n = sum(1 for x in d["units"].values() if x.get("content") and not x.get("generic") and x.get("tier") != "ref")
    if u.get("total") != n:
        errs.append(f"[{u['id']}] shared/units.js total={u.get('total')}，data.js 實際可學 {n} 個（跑 python scripts/unit_merge.py --only {u['id']} 或重新組裝）")

# sync_total：在暫存資料夾裡試，不動 repo
with tempfile.TemporaryDirectory() as t:
    (Path(t) / "shared").mkdir()
    p = Path(t) / "shared" / "units.js"
    p.write_text(src, encoding="utf-8")
    root, unit_merge.ROOT = unit_merge.ROOT, Path(t)
    try:
        d = {"units": {"a": {"content": {}}, "b": {"content": {"x": 1}}, "c": {"content": {"x": 1}, "generic": True}, "d": {"content": {"x": 1}, "tier": "ref"}, "e": {"content": {"x": 1}, "tier": "key"}}}
        with contextlib.redirect_stdout(io.StringIO()):
            unit_merge.sync_total("repro", d)
        got = json.loads(p.read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
        if [u["total"] for u in got if u["id"] == "repro"] != [2]:
            errs.append("sync_total 沒有把 total 改成可學單元數")
        if [dict(u, total=0) for u in got] != [dict(u, total=0) for u in reg] or not p.read_text(encoding="utf-8").startswith("window.HUB_UNITS = [\n {"):
            errs.append("sync_total 不能動到其他欄位或格式")
        before = p.stat().st_mtime_ns
        unit_merge.sync_total("repro", d)
        if p.stat().st_mtime_ns != before:
            errs.append("數字沒變時不該重寫 units.js")
    finally:
        unit_merge.ROOT = root
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
