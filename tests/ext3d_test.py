"""IVALA 3D 外連覆寫層（scripts/ext3d.json → meta.ext3d，使用者 2026-12-17）：python3 tests/ext3d_test.py
- 搜尋詞推導：去掉括號內容、結尾的 muscle(s)
- 肌肉＝整理表標題含 match 的每一項；terms 覆寫並一律納入（key 要存在）；skip 排除；複合名稱沒覆寫就報錯
- 沒有設定的單元拿掉 meta.ext3d
- 實際的 muscle/data.js：meta.ext3d 是最新的、units 每個 key 都是構造且 term 非空；其他單元沒有 meta.ext3d
"""
import contextlib
import copy
import io
import json
import sys
import tempfile
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import assemble  # noqa: E402

errs = []


def need(ok, msg):
    if not ok:
        errs.append(msg)


# 推導規則
for en, want in [("Serratus dorsalis (Cranialis and caudalis)", "Serratus dorsalis"), ("External intercostal muscles", "External intercostal"),
                 ("Rotatores (Longi et breves)", "Rotatores"), ("Digastric muscle", "Digastric"), ("  Masseter ", "Masseter")]:
    need(assemble.ext3d_term(en) == want, f"ext3d_term({en!r}) 應為 {want!r}，得到 {assemble.ext3d_term(en)!r}")

MUS = [["Origin", "x"], ["Insertion", "y"], ["Innervation", "n"], ["Action", "a"]]
CFG = {"name": "IVALA 3D", "scene": "Scene", "url": "https://u", "join": "https://j", "guide": "https://g", "about": "https://a", "match": ["Innervation", "Action"]}


def unit(k, en, facts):
    return {"key": k, "en": en, "content": {"facts": facts}}


def run(cfg, units, meta=None):
    """用假的 scripts/ext3d.json 跑 apply_ext3d，回傳 (d, 例外訊息)。"""
    orig = assemble.ROOT
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "scripts").mkdir()
        (Path(tmp) / "scripts" / "ext3d.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
        assemble.ROOT = Path(tmp)
        d = {"meta": dict(meta or {}), "units": units}
        try:
            assemble.apply_ext3d("x", d)
            return d, None
        except AssertionError as e:
            return d, str(e)
        finally:
            assemble.ROOT = orig


base = {
    "a": unit("a", "Trapezius", MUS),
    "b": unit("b", "Serratus dorsalis (Cranialis and caudalis)", MUS),
    "c": unit("c", "External intercostal muscles", MUS),
    "joint": unit("joint", "Hinge joint (Ginglymus)", [["Axes", "1"], ["Movement", "flexion"]]),
    "half": unit("half", "Only action", [["Action", "a"]]),  # 只有 Action 沒有 Innervation：不算
    "nerve": unit("nerve", "Facial nerve", [["Motor", "m"]]),
    "comp": unit("comp", "Tensor and levator veli palatini", MUS),
    "plain": {"key": "plain", "en": "No content"},
}
d, err = run({"x": CFG | {"terms": {"comp": "veli palatini", "nerve": "Facial"}, "skip": ["c"]}}, copy.deepcopy(base))
need(err is None, f"不該報錯：{err}")
x = d["meta"].get("ext3d") or {}
need({k: x.get(k) for k in ("name", "scene", "url", "join", "guide", "about")} == {k: CFG[k] for k in ("name", "scene", "url", "join", "guide", "about")}, f"meta.ext3d 欄位不對：{x}")
need(x.get("units") == {"a": "Trapezius", "b": "Serratus dorsalis", "comp": "veli palatini", "nerve": "Facial"}, f"units 不對：{x.get('units')}")
need("match" not in x and "terms" not in x and "skip" not in x, "meta.ext3d 不該帶 match／terms／skip")

# 複合名稱沒覆寫要報錯
_, err = run({"x": CFG | {"terms": {}, "skip": []}}, copy.deepcopy(base))
need(err and "comp" in err and "terms" in err, f"複合名稱沒覆寫要報錯並提示 terms：{err}")
for en in ["Rectus capitis ventralis and lateralis", "Spinalis et semispinalis", "Foo, bar", "Foo (bar"]:
    _, err = run({"x": CFG | {"terms": {}, "skip": []}}, {"m": unit("m", en, MUS)})
    need(err and "scripts/ext3d.json" in err, f"{en!r} 沒覆寫要報錯：{err}")
# 加進 skip 就不報錯
_, err = run({"x": CFG | {"terms": {}, "skip": ["comp"]}}, copy.deepcopy(base))
need(err is None, f"skip 的複合名稱不該報錯：{err}")
# terms 的 key 不存在要報錯
_, err = run({"x": CFG | {"terms": {"nope": "X"}, "skip": []}}, {"a": unit("a", "Trapezius", MUS)})
need(err and "nope" in err, f"terms 的 key 不存在要報錯：{err}")
# 沒有設定的單元拿掉 meta.ext3d
d, err = run({"other": CFG | {"terms": {}, "skip": []}}, copy.deepcopy(base), meta={"ext3d": {"units": {}}, "title": "t"})
need(err is None and "ext3d" not in d["meta"] and d["meta"].get("title") == "t", f"沒有設定的單元要拿掉 meta.ext3d、其他 meta 不動：{d['meta']}")
d, err = run({}, copy.deepcopy(base))
need(err is None and "ext3d" not in d["meta"], "設定檔是空的也要拿掉 meta.ext3d")

# 實際資料
cfg = json.loads((ROOT / "scripts" / "ext3d.json").read_text(encoding="utf-8"))
for uid, *_ in assemble.UNITS:
    p = ROOT / uid / "data.js"
    if not p.exists():
        continue
    dd = assemble.load_data(p)
    d2 = copy.deepcopy(dd)
    with contextlib.redirect_stdout(io.StringIO()):
        assemble.apply_ext3d(uid, d2)
    need(d2 == dd, f"[{uid}] meta.ext3d 不是最新（跑 python3 scripts/assemble.py --patch --only {uid}）")
    x = dd["meta"].get("ext3d")
    if uid not in cfg:
        need(x is None, f"[{uid}] 沒有設定卻有 meta.ext3d")
        continue
    need(x and x.get("units"), f"[{uid}] 沒有 meta.ext3d.units")
    for k, t in (x or {}).get("units", {}).items():
        need(k in dd["units"], f"[{uid}] ext3d.units 的 {k} 不是構造")
        need(isinstance(t, str) and t.strip(), f"[{uid}] ext3d.units 的 {k} 沒有搜尋詞")
    need((x or {}).get("units", {}).get("trapezius") == "Trapezius", f"[{uid}] trapezius 應該是 Trapezius")
    need("hinge-joint" not in (x or {}).get("units", {}), f"[{uid}] 關節不該納入")

print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
