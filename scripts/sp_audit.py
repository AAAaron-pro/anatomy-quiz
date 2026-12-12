"""跨物種表：符號（● y／◐ s／○ n／– u）和文字對不上的候選清單（使用者 2026-12-03：母馬卵巢髓質「有，但位置倒置」卻標 ●）。

2026-12-03 第二輪使用者要求嚴格：● 只給「典型、完整存在」；構造本身只有部分（僅具…部）、較小／細／薄／短、不明顯、退化、不恆定、位置或形態不同，一律 ◐。
PARTIAL 因此放得很寬，● 格只要有限定詞就跳出來人工判讀。
規則（結果要人工判讀，確認後寫進 scripts/exam_style.json 的 units.{key}.content.sp）：
  y 但文字說形態不同／倒置／退化／不發達／不恆定 → 應為 ◐
  y 但文字開頭是「無／沒有／缺」 → 應為 ○
  n 但文字開頭是「有」 → 應為 ● 或 ◐
  s 但文字開頭是「無／沒有」 → 應為 ○
判讀後維持原樣的記在 scripts/sp_audit_ok.json（文字改過就會再跳出來）；要改的寫進 scripts/content_fixes.json。
用法：python scripts/sp_audit.py [--only repro,avian]；沒有新候選時印 OK，否則結束碼 1。
"""
from __future__ import annotations

import json
import re
import sys
from pathlib import Path

import zh_terms

ROOT = Path(__file__).resolve().parents[1]
PARTIAL = re.compile(r"僅|只有|只具|只在|只剩|唯一|小|短|少|薄|細|弱|窄|淺|微|不明顯|不發達|較不|退化|殘|痕跡|缺|不具|不恆定|不一定|有時|偶|部分|局部|不完整|不全|不同|相反|倒置|顛倒|特化|融合|合併|併入|取代|萎縮|消失|簡單|簡化|雛形|原始|多數|大多|推測|非精子屏障|但")
NEG = re.compile(r"^(?:[^：:]{0,6}[：:])?\s*(?:無|沒有|缺|不具|未見|不存在)")
POS = re.compile(r"^(?:[^：:]{0,6}[：:])?\s*(?:有|具)")
# 「無」開頭但其實在講別的（例：無明顯差異）不算缺
NEG_OK = re.compile(r"^(?:[^：:]{0,6}[：:])?\s*無(?:明顯|顯著|特殊)?(?:差異|不同)")


def strip(t: str, name: str) -> str:
    t = t.replace(name + "：", "")
    return re.sub(r"^(公|母)?(牛|羊|豬|馬|犬|貓)\s*[：:]\s*", "", t)


def audit(d: dict, species: list[str] | None = None) -> list[tuple]:
    out = []
    for k, u in d["units"].items():
        sp = (u.get("content") or {}).get("sp") or []
        names = species or (["公牛", "公羊", "公豬", "公馬", "公犬", "公貓"] if u.get("sex") == "M" else ["母牛", "母羊", "母豬", "母馬", "母犬", "母貓"])
        for i, (g, t) in enumerate(sp):
            s = strip(t, names[i] if i < len(names) else "")
            why = None
            if g == "y" and NEG.search(s) and not NEG_OK.search(s):
                why = "●但寫沒有"
            elif g == "y" and PARTIAL.search(s):
                why = "●但寫形態不同／不發達"
            elif g == "n" and POS.search(s):
                why = "○但寫有"
            elif g == "s" and NEG.search(s) and not NEG_OK.search(s) and not PARTIAL.search(s):
                why = "◐但寫沒有"
            if why:
                out.append((k, i, g, t, why))
    return out


def reviewed() -> set:
    p = ROOT / "scripts" / "sp_audit_ok.json"
    # 判讀時的文字先過台灣用語層（zh_terms 換譯名不算文字改過，b6 D15）
    return {(r["u"], r["k"], r["i"], r["g"], zh_terms.fix_text(r["t"])) for r in json.loads(p.read_text(encoding="utf-8"))["ok"]} if p.exists() else set()


def main() -> None:
    ok = reviewed()
    only = sys.argv[sys.argv.index("--only") + 1].split(",") if "--only" in sys.argv else None
    total = 0
    for uid in ("bone", "repro", "avian", "neuro"):
        if only and uid not in only:
            continue
        p = ROOT / uid / "data.js"
        if not p.exists():
            continue
        s = p.read_text(encoding="utf-8")
        d = json.loads(s[s.index("{"): s.rindex("}") + 1])
        sp = (d.get("meta", {}).get("species") or {}).get("*")
        rows = [r for r in audit(d, sp) if (uid, r[0], r[1], r[2], r[3]) not in ok]
        total += len(rows)
        for k, i, g, t, why in rows:
            print(f"{uid}\t{k}\t{i}\t{g}\t{why}\t{t}")
    print("OK" if not total else f"共 {total} 筆候選")
    sys.exit(1 if total else 0)


if __name__ == "__main__":
    main()
