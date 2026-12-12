"""路徑・支配練習題的組裝層（assemble.py check_practice／apply_practice）：python tests/practice_test.py
- 合約：id 不重複；路徑 ≥4 站、en 非空、cross 最多一站；配對 ≥3 對、options 不重複、b 都在 options、b 至少 2 種；cn.items 恰 12 筆、m／s／p 皆為布林且至少一個 true；u 是 "" 或存在的構造
- 沒有 scripts/practice/<unit>.json 的單元不留 practice；有的單元 data.js 已是最新（不一致就跑 python scripts/assemble.py --patch --only <unit>）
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
UNITS = {"u1": {}, "u2": {}}
st = lambda n, **k: [dict({"en": f"S{i}", "zh": "站", "u": "", "accept": []}, **(k if i == 0 else {})) for i in range(n)]
GOOD = {
    "paths": [{"id": "p1", "stations": st(4, u="u1", cross=True)}],
    "matches": [{"id": "m1", "pairs": [{"a": "A", "u": "u2", "b": "X"}, {"a": "B", "u": "", "b": "Y"}, {"a": "C", "u": "", "b": "X"}], "options": ["X", "Y", "Z"]}],
    "cn": {"items": [{"n": str(i), "en": "N", "u": "", "m": i % 2 == 0, "s": i % 3 == 0, "p": i % 2 == 1} for i in range(12)]},
}


def fails(name, mutate, want):
    x = copy.deepcopy(GOOD)
    mutate(x)
    try:
        assemble.check_practice("t", x, UNITS)
        errs.append(f"{name}：應該報錯卻通過")
    except AssertionError as e:
        if want not in str(e):
            errs.append(f"{name}：錯誤訊息沒有「{want}」：{e}")


try:
    assemble.check_practice("t", copy.deepcopy(GOOD), UNITS)
    x = copy.deepcopy(GOOD); del x["cn"]; x["paths"][0]["stations"][0].pop("cross")
    assemble.check_practice("t", x, UNITS)  # 沒有 cn、沒有交叉站也合法
except AssertionError as e:
    errs.append(f"合法資料被擋：{e}")
fails("id 重複", lambda x: x["matches"][0].update(id="p1"), "重複")
fails("路徑少於 4 站", lambda x: x["paths"][0].update(stations=st(3)), "少於 4 站")
fails("站名空白", lambda x: x["paths"][0]["stations"][2].update(en=" "), "沒有 en")
fails("u 不存在", lambda x: x["paths"][0]["stations"][1].update(u="nope"), "nope")
fails("兩站 cross", lambda x: x["paths"][0]["stations"][1].update(cross=True), "cross")
fails("配對少於 3 對", lambda x: x["matches"][0]["pairs"].pop(), "少於 3 對")
fails("b 不在 options", lambda x: x["matches"][0]["pairs"][0].update(b="W"), "不在 options")
fails("b 只有一種", lambda x: [p.update(b="X") for p in x["matches"][0]["pairs"]], "只有一種")
fails("options 重複", lambda x: x["matches"][0]["options"].append("Y"), "options 重複")  # runtime 用字串找右欄位置，重複會連錯
fails("配對 u 不存在", lambda x: x["matches"][0]["pairs"][1].update(u="nope"), "nope")
fails("cn 11 筆", lambda x: x["cn"]["items"].pop(), "12 筆")
fails("cn m 不是布林", lambda x: x["cn"]["items"][0].update(m="yes"), "true／false")
fails("cn 缺 p", lambda x: x["cn"]["items"][1].pop("p"), "true／false")
fails("cn 三個都 false", lambda x: x["cn"]["items"][0].update(m=False, s=False, p=False), "至少一個 true")

# apply_practice：有檔才放、沒檔就拿掉；可重複套用（整份覆寫）
orig_root = assemble.ROOT
with tempfile.TemporaryDirectory() as tmp:
    (Path(tmp) / "scripts" / "practice").mkdir(parents=True)
    (Path(tmp) / "scripts" / "practice" / "a.json").write_text(json.dumps(GOOD), encoding="utf-8")
    assemble.ROOT = Path(tmp)
    try:
        d = {"units": UNITS, "practice": {"old": 1}}
        assemble.apply_practice("a", d)
        assemble.apply_practice("a", d)
        if d.get("practice") != GOOD:
            errs.append("apply_practice 沒有整份覆寫成練習檔內容")
        d = {"units": UNITS, "practice": {"old": 1}}
        assemble.apply_practice("b", d)
        if "practice" in d:
            errs.append("沒有練習檔的單元不該有 practice")
    finally:
        assemble.ROOT = orig_root

# repo 裡的單元：data.js 的 practice 跟練習檔一致；沒有練習檔的單元沒有 practice
for uid, *_ in assemble.UNITS:
    d = assemble.load_data(ROOT / uid / "data.js")
    d2 = copy.deepcopy(d)
    with contextlib.redirect_stdout(io.StringIO()):
        assemble.apply_practice(uid, d2)
        assemble.final_text(uid, d2)
    if d2 != d:
        errs.append(f"[{uid}] data.js 的 practice 不是最新（跑 python scripts/assemble.py --patch --only {uid}）")
    if "practice" in d and not (ROOT / "scripts" / "practice" / f"{uid}.json").exists():
        errs.append(f"[{uid}] 沒有練習檔卻有 practice")
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
