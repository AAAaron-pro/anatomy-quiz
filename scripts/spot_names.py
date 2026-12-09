"""全部單元的構造英文名（含括號裡的別名）→ runtime/names.js，給看圖指認判「寫成另一個構造」用（runtime/app.js spotCheck，N-01）。

各單元的 data.js 很大（0.5–1.8 MB），單元頁只載入這份小清單，不載入別單元的 data.js。
data.js 改了（重新組裝、unit_merge）之後要重跑：python3 scripts/spot_names.py；tests/e2e_quiz_round3.mjs 會檢查兩邊一致。
"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]


def names(root: Path = ROOT) -> list[str]:
    reg = json.loads((root / "shared" / "units.js").read_text(encoding="utf-8").split("=", 1)[1].rstrip().rstrip(";"))
    out = set()
    for u in reg:
        p = root / u["id"] / "data.js"
        if not p.exists():
            continue
        s = p.read_text(encoding="utf-8")
        d = json.loads(s[s.index("{"): s.rindex("}") + 1])
        out.update(x["en"] for x in d["units"].values() if isinstance(x.get("en"), str) and x["en"].strip())
    return sorted(out)


def render(ns: list[str]) -> str:
    return "/* 由 scripts/spot_names.py 產生，不要手改 */\nwindow.VR_NAMES = " + json.dumps(ns, ensure_ascii=False, separators=(",", ":")) + ";\n"


if __name__ == "__main__":
    ns = names()
    (ROOT / "runtime" / "names.js").write_text(render(ns), encoding="utf-8")
    print(f"runtime/names.js：{len(ns)} 個名稱")
