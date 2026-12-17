"""外部 3D 解剖（IVALA Learn）介紹小視窗設定（scripts/ext3d.json → meta.ext3d，使用者 2026-12-17）：python3 tests/ext3d_test.py
- 有設定：原樣寫進 meta.ext3d，去掉 _ 開頭的鍵
- 沒有設定（或設定檔是空的）：拿掉 meta.ext3d，其他 meta 不動
- 欄位檢查：url／join／guide 要是 https:// 開頭字串、related 要是非空的 [[英文, 中文說明], …]，否則報錯
- 實際資料：muscle、neuro、bone 的 meta.ext3d 是最新的，有三個 https 網址與非空 related；repro、avian 沒有 meta.ext3d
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


CFG = {"_註": "不該寫進去", "url": "https://u.example/3d", "join": "https://u.example/join", "guide": "https://u.example/guide",
       "related": [["Canine skull", "犬頭骨"], ["Canine spine", "脊椎"]]}


def run(cfg, meta=None):
    """用假的 scripts/ext3d.json 跑 apply_ext3d，回傳 (d, 例外訊息)。"""
    orig = assemble.ROOT
    with tempfile.TemporaryDirectory() as tmp:
        (Path(tmp) / "scripts").mkdir()
        (Path(tmp) / "scripts" / "ext3d.json").write_text(json.dumps(cfg, ensure_ascii=False), encoding="utf-8")
        assemble.ROOT = Path(tmp)
        d = {"meta": dict(meta or {}), "units": {}}
        try:
            assemble.apply_ext3d("x", d)
            return d, None
        except AssertionError as e:
            return d, str(e)
        finally:
            assemble.ROOT = orig


# 有設定：原樣寫入、去掉 _ 鍵
d, err = run({"_說明": "x", "x": copy.deepcopy(CFG)}, meta={"title": "t"})
need(err is None, f"不該報錯：{err}")
want = {k: v for k, v in CFG.items() if not k.startswith("_")}
need(d["meta"].get("ext3d") == want, f"meta.ext3d 不對：{d['meta'].get('ext3d')}")
need(d["meta"].get("title") == "t", "其他 meta 不該動")

# 沒有設定：拿掉 meta.ext3d
d, err = run({"other": copy.deepcopy(CFG)}, meta={"ext3d": {"url": "https://old"}, "title": "t"})
need(err is None and "ext3d" not in d["meta"] and d["meta"].get("title") == "t", f"沒有設定的單元要拿掉 meta.ext3d、其他 meta 不動：{d['meta']}")
d, err = run({}, meta={"ext3d": {}})
need(err is None and "ext3d" not in d["meta"], "設定檔是空的也要拿掉 meta.ext3d")

# 欄位檢查
bad = []
for f in ("url", "join", "guide"):
    bad += [(f"{f} 缺", {k: v for k, v in CFG.items() if k != f}), (f"{f} 是 http", CFG | {f: "http://u.example"}), (f"{f} 不是字串", CFG | {f: 1})]
bad += [("related 缺", {k: v for k, v in CFG.items() if k != "related"}), ("related 空", CFG | {"related": []}),
        ("related 不是清單", CFG | {"related": "Canine skull"}), ("related 一項只有一個", CFG | {"related": [["Canine skull"]]}),
        ("related 有空字串", CFG | {"related": [["Canine skull", ""]]}), ("related 一項是字串", CFG | {"related": ["Canine skull"]})]
for name, cfg in bad:
    _, err = run({"x": cfg})
    need(err and "scripts/ext3d.json" in err, f"{name} 要報錯並提示 scripts/ext3d.json：{err}")

# 實際資料
cfg = json.loads((ROOT / "scripts" / "ext3d.json").read_text(encoding="utf-8"))
need(sorted(k for k in cfg if not k.startswith("_")) == ["bone", "muscle", "neuro"], f"設定的單元應該是 muscle、neuro、bone：{list(cfg)}")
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
    if uid not in ("muscle", "neuro", "bone"):
        need(x is None, f"[{uid}] 不該有 meta.ext3d")
        continue
    need(isinstance(x, dict), f"[{uid}] 沒有 meta.ext3d")
    x = x or {}
    for f in ("url", "join", "guide"):
        need(isinstance(x.get(f), str) and x[f].startswith("https://"), f"[{uid}] meta.ext3d.{f} 不是 https 網址：{x.get(f)}")
    need(isinstance(x.get("related"), list) and len(x["related"]) > 0, f"[{uid}] meta.ext3d.related 是空的")
    need(not any(k.startswith("_") for k in x), f"[{uid}] meta.ext3d 不該有 _ 開頭的鍵")

print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
