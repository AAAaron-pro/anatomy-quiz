"""assemble.py --patch 與英文對照層的合約：python3 tests/assemble_patch_test.py
- 五個單元的 data.js 已套到最新的 en_labels.json、tree_intro.json、台灣用語（再套一次結果不變；不一致就跑 python3 scripts/assemble.py --patch）
- 每個大分類（tree 第一層）都有中文介紹與英文名（b6 D12：神經、肌肉 6 個大分類原本沒有）
- apply_en：來源自帶英文（神經、肌肉重建版）而對照表沒寫的分組、圖版不算「缺」、也不被蓋掉；
  已套過的（含第三個值改正中文的）再套不算「缺」；中文改了又沒英文的照樣提醒
"""
import contextlib
import copy
import io
import tempfile
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import assemble  # noqa: E402

errs = []
for uid, *_ in assemble.UNITS:
    d = assemble.load_data(ROOT / uid / "data.js")
    for sx in d["tree"]:
        if not sx.get("intro") or not sx.get("en"):
            errs.append(f"[{uid}] 大分類 {sx['label']} 缺中文介紹或英文名")
    d2 = copy.deepcopy(d)
    out = io.StringIO()
    with contextlib.redirect_stdout(out):
        assemble.apply_en(uid, d2)
        assemble.apply_tree_intro(uid, d2)
        assemble.final_text(uid, d2)
    if d2 != d:
        errs.append(f"[{uid}] data.js 不是最新（跑 python3 scripts/assemble.py --patch --only {uid}）")
    if out.getvalue().strip():
        errs.append(f"[{uid}] 再套一次不該有提醒：{out.getvalue().strip()[:200]}")

# apply_en 的判斷（假資料，不讀 repo 設定）
cfg = {"x": {"tree": {"sex:A": ["大類", "Group"], "b2": ["舊名", "Old"], "b3": ["改正前", "Fixed", "改正後"]}}}
orig_root = assemble.ROOT
with tempfile.TemporaryDirectory() as tmp:
    (Path(tmp) / "scripts").mkdir()
    (Path(tmp) / "scripts" / "en_labels.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
    assemble.ROOT = Path(tmp)
    try:
        d = {"tree": [{"sex": "A", "label": "大類", "branches": [
            {"id": "b1", "label": "來源自帶", "en": "From source"},
            {"id": "b2", "label": "新名"},
            {"id": "b3", "label": "改正後", "en": "Fixed"}]}], "figs": {}}
        out = io.StringIO()
        with contextlib.redirect_stdout(out):
            assemble.apply_en("x", d)
        t = d["tree"][0]
        if t.get("en") != "Group":
            errs.append("apply_en 沒寫入大分類英文")
        if t["branches"][0]["en"] != "From source":
            errs.append("apply_en 不能蓋掉來源自帶的英文")
        msg = out.getvalue()
        if "tree b1" in msg or "tree b3" in msg:
            errs.append(f"來源自帶英文或已套過的不該算缺：{msg.strip()}")
        if "tree b2" not in msg or "en" in t["branches"][1]:
            errs.append("中文改了又沒英文的要提醒、且不套舊英文")
    finally:
        assemble.ROOT = orig_root
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
