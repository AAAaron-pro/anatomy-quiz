"""首頁進度分母的合約：python3 tests/units_total_test.py
- shared/units.js 每個單元的 total ＝ 該單元 data.js 排得進複習的構造數（算法同 runtime/app.js 的 rvUnits：STUDY_UNITS（有 content、
  不是 generic、tier 不是 ref）裡圖上有它的框的，b12 B12-03）。兩邊不一致時，全部學完首頁也到不了 100%、考試計畫永遠算出還要新學
- shared/units.js 的 noFrame ＝ 可學但圖上沒有框的構造（首頁 shared/merge.js scope 用：這些不算已學，b15 N15-03）
- 組裝（assemble.py）與直接改寫 data.js 的腳本（unit_merge.sync_total）用同一支 unit_merge.study_total；sync_total 數字不同才改 units.js、其他欄位與格式不動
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
if "return U[k].content && !U[k].generic && U[k].tier !== 'ref'; });" not in app or "(RVU = STUDY_UNITS.filter(bestMark))" not in app or "if (m.u !== k) return;" not in app:
    errs.append("runtime/app.js 的 STUDY_UNITS／rvUnits／bestMark 算法改了：這支測試、scripts/unit_merge.py study_total、shared/plan.js rvCount 要跟著改")
asm = (ROOT / "scripts" / "assemble.py").read_text(encoding="utf-8")
if "def study_total" in asm or "unit_merge.study_total(d)" not in asm or "unit_merge.no_frame(d)" not in asm:
    errs.append("scripts/assemble.py 要用 unit_merge.study_total（同一支，不再各寫一份，b10 #9）")
for u in reg:
    if not u.get("ready"):
        continue
    s = (ROOT / u["id"] / "data.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("{"): s.rindex("}") + 1])
    views = {(f, v["id"]): v for f, fig in d["figs"].items() for v in fig["views"]}
    study = [k for k, x in d["units"].items() if x.get("content") and not x.get("generic") and x.get("tier") != "ref"]
    ok = [k for k in study if any(m["u"] == k for a in d["units"][k].get("apps") or [] for m in views.get((a["fig"], a["view"]), {}).get("marks", []))]
    n, nf = len(ok), sorted(set(study) - set(ok))
    if u.get("total") != n or unit_merge.study_total(d) != n:
        errs.append(f"[{u['id']}] shared/units.js total={u.get('total')}、study_total={unit_merge.study_total(d)}，data.js 排得進複習的 {n} 個（跑 python scripts/unit_merge.py --only {u['id']} 或重新組裝）")
    if u.get("noFrame") != nf or unit_merge.no_frame(d) != nf:
        errs.append(f"[{u['id']}] shared/units.js noFrame={u.get('noFrame')}、no_frame={unit_merge.no_frame(d)}，data.js 可學但圖上沒有框的是 {nf}（首頁靠這份清單不把它們算成已學，b15 N15-03）")

# sync_total：在暫存資料夾裡試，不動 repo
with tempfile.TemporaryDirectory() as t:
    (Path(t) / "shared").mkdir()
    p = Path(t) / "shared" / "units.js"
    p.write_text(src, encoding="utf-8")
    root, unit_merge.ROOT = unit_merge.ROOT, Path(t)
    try:
        ap = [{"fig": "f", "view": "v"}]  # b、e、g 有框；h 有內容但圖上沒有它的框（排不進複習）；a 沒內容；c generic；d 背景構造
        d = {"figs": {"f": {"views": [{"id": "v", "marks": [{"u": k} for k in "bcdeg"]}]}},
             "units": {"a": {"content": {}, "apps": ap}, "b": {"content": {"x": 1}, "apps": ap}, "c": {"content": {"x": 1}, "generic": True, "apps": ap},
                       "d": {"content": {"x": 1}, "tier": "ref", "apps": ap}, "e": {"content": {"x": 1}, "tier": "key", "apps": ap},
                       "g": {"content": {"x": 1}, "apps": ap + [{"fig": "nope", "view": "x"}]}, "h": {"content": {"x": 1}, "apps": ap}}}
        with contextlib.redirect_stdout(io.StringIO()):
            unit_merge.sync_total("repro", d)
        got = json.loads(p.read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
        if [(u["total"], u["noFrame"]) for u in got if u["id"] == "repro"] != [(3, ["h"])]:
            errs.append("sync_total 沒有把 total 改成排得進複習的構造數（b、e、g）、noFrame 改成可學但沒有框的（h）")
        if [dict(u, total=0, noFrame=0) for u in got] != [dict(u, total=0, noFrame=0) for u in reg] or not p.read_text(encoding="utf-8").startswith("window.HUB_UNITS = [\n {"):
            errs.append("sync_total 不能動到其他欄位或格式")
        before = p.stat().st_mtime_ns
        unit_merge.sync_total("repro", d)
        if p.stat().st_mtime_ns != before:
            errs.append("數字沒變時不該重寫 units.js")
    finally:
        unit_merge.ROOT = root
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
