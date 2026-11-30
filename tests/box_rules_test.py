"""框規則的自我檢查：拿使用者實際校正過的 6 張圖，確認自動規則讓框更接近人工結果、不會更差。
執行：python tests/box_rules_test.py"""
import copy
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import box_rules as B  # noqa: E402
import numpy as np  # noqa: E402
from PIL import Image  # noqa: E402


def iou(a, b):
    ix = max(0, min(a[0] + a[2], b[0] + b[2]) - max(a[0], b[0]))
    iy = max(0, min(a[1] + a[3], b[1] + b[3]) - max(a[1], b[1]))
    i = ix * iy
    return i / (a[2] * a[3] + b[2] * b[3] - i) if i else 0.0


def best(marks, f):
    return max((iou(m["box"], f["box"]) for m in marks if m["u"] == f["u"]), default=0)


fx = json.loads((ROOT / "tests/fixtures/box_corrections_2026-11-30.json").read_text(encoding="utf-8"))["views"]
if not all((ROOT / v["img"]).exists() for v in fx.values()):
    sys.exit("略過：本機沒有講義圖（repro/images 不進 git，先跑 scripts/assemble.py）")
before = after = 0.0
nchanged = 0
for k, v in fx.items():
    view = {"w": v["w"], "h": v["h"], "marks": copy.deepcopy(v["orig"])}
    B.merge_dups(view)
    B.pad(view, np.asarray(Image.open(ROOT / v["img"]).convert("L")))
    # 使用者動過的框：套規則後要更接近人工結果
    changed = [f for f in v["fixed"] if not any(o["u"] == f["u"] and o["box"] == f["box"] for o in v["orig"])]
    b = sum(best(v["orig"], f) for f in changed)
    a = sum(best(view["marks"], f) for f in changed)
    # 使用者沒動的框：只能長大蓋住原本的範圍，不可縮小、不可長到兩倍半以上
    for f in v["fixed"]:
        if f in changed:
            continue
        m = max((m for m in view["marks"] if m["u"] == f["u"]), key=lambda m: iou(m["box"], f["box"]))
        o, n = f["box"], m["box"]
        assert n[0] <= o[0] + 0.01 and n[1] <= o[1] + 0.01 and n[0] + n[2] >= o[0] + o[2] - 0.01 and n[1] + n[3] >= o[1] + o[3] - 0.01, f"{k} {f['u']} 框被縮小"
        assert n[2] * n[3] <= 2.5 * o[2] * o[3], f"{k} {f['u']} 框長太大 {o} → {n}"
    nb, na = abs(len(v["orig"]) - len(v["fixed"])), abs(len(view["marks"]) - len(v["fixed"]))
    print(f"{k:55s} 人工改過的 {len(changed):2d} 框 IoU 和 {b:.2f} → {a:.2f}  框數差 {nb} → {na}")
    assert na <= nb, f"{k} 套規則後框數離人工結果更遠"
    before, after, nchanged = before + b, after + a, nchanged + len(changed)
print(f"人工改過的框平均 IoU {before / nchanged:.3f} → {after / nchanged:.3f}")
assert after > before, "規則沒有讓框更接近人工校正"

# R2 不可併掉同頁不同行的同名標籤（神經講義同一構造在同頁出現多次要全部遮住）
v = {"w": 1000, "h": 1000, "marks": [{"u": "x", "box": [10, 10, 10, 3]}, {"u": "x", "box": [10, 20, 10, 3]}]}
assert B.merge_dups(v) == 0 and len(v["marks"]) == 2
# R1 補邊不可蓋進相鄰的框
# 白底上一整條黑字橫過兩個框：左框往右長，但停在兩框中間
im = np.full((1000, 1000), 255, np.uint8)
im[100:130, 50:400] = 0
v = {"w": 1000, "h": 1000, "marks": [{"u": "a", "box": [10, 10, 10, 3]}, {"u": "b", "box": [20.2, 10, 10, 3]}]}
B.pad(v, im)
assert v["marks"][0]["box"][0] + v["marks"][0]["box"][2] <= v["marks"][1]["box"][0] + 1e-6
# 外面沒有字的框不動
v = {"w": 1000, "h": 1000, "marks": [{"u": "a", "box": [60, 60, 10, 3]}]}
assert B.pad(v, im) == 0 and v["marks"][0]["box"] == [60, 60, 10, 3]
print("ok")
