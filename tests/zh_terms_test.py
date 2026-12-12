"""台灣用語層的合約：python3 tests/zh_terms_test.py
- 五個單元組好的 data.js（legacy 除外）：簡體字 0、scripts/zh_terms.py 用語表命中 0（b6 D14：盆腔、網絡、去甲腎上腺素…共 58 處）
- 看語境的特例：盆腔神經＝骨盆神經、尿道盆腔部＝骨盆部、交界面不動、「流回腸道」不是迴腸、已在括號裡的法氏囊不重複寫腔上囊
- 每條規則套一次後就不再命中（可重複套用），「改成」本身不被檢查表抓到
- assemble.py 寫 data.js 前（組裝與 --patch）、exam_style.py 直接套用時都會跑這一層
"""
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(ROOT / "scripts"))
import zh_terms  # noqa: E402

SIMPLIFIED = __import__("re").compile(r"[体阴输肾产发经类图错题练习医兽动鸟猪猫马鸡与这们说时后会对过还没进开关见问记边复颅]")
errs = []
for uid in ("bone", "repro", "avian", "neuro", "muscle"):
    s = (ROOT / uid / "data.js").read_text(encoding="utf-8")
    d = json.loads(s[s.index("{"): s.rindex("}") + 1])
    left = zh_terms.find(d)
    if left:
        errs.append(f"[{uid}] data.js 還有大陸用語 {left}（跑 python3 scripts/assemble.py --patch --only {uid}）")
    if SIMPLIFIED.search(json.dumps(d, ensure_ascii=False)):
        errs.append(f"[{uid}] data.js 有簡體字")

cases = {
    "易混淆：盆腔神經為副交感神經": "易混淆：骨盆神經為副交感神經",
    "同屬盆腔神經叢區域": "同屬骨盆神經叢區域",
    "廣義尿道溝包含陰莖部與盆腔部": "廣義尿道溝包含陰莖部與骨盆部",
    "同在盆腔入口區": "同在骨盆入口區",
    "支撐盆腔內臟；骨盆腔矢狀切面": "支撐骨盆腔內臟；骨盆腔矢狀切面",
    "形成吻合網絡；供血網絡": "形成吻合網；供血網路",
    "上皮-結締組織界面；母胎界面；兩區交界面": "上皮-結締組織介面；母胎介面；兩區交界面",
    "腔上囊（法氏囊，B 細胞成熟處）": "腔上囊（華氏囊，B 細胞成熟處）",
    "法氏囊；T 細胞在胸腺成熟。": "華氏囊（腔上囊）；T 細胞在胸腺成熟。",
    "睪丸附睾頭端": "睪丸副睪頭端",
    "（回腸末端盲管）；血液流回腸道": "（迴腸末端盲管）；血液流回腸道",
    "去甲腎上腺素、信號、呈遞、細胞因子、粘稠、優化、內窺鏡、骶盆面、緊致": "正腎上腺素、訊號、呈現、細胞激素、黏稠、最佳化、內視鏡、薦盆面、緊緻",
    # b6 D15：跨單元同一構造統一譯名
    "莖舌骨、莖突舌骨肌；起於舌骨體（basihyoid）；基舌骨對應人的舌骨體": "莖突舌骨、莖突舌骨肌；起於基舌骨（basihyoid）；基舌骨對應人的舌骨體",
    "莖乳突孔；吻翼孔＋尾翼孔＝翼管；蝶鞍、吻／尾翼孔；篩骨孔": "莖乳孔；翼前孔＋翼後孔＝翼管；蝶鞍、翼前孔／翼後孔；篩孔",
    "頭腸繫膜動脈、頭腸繫膜淋巴結、尾腸繫膜動脈；尾腸繫膜靜脈；頭側腸繫膜動脈": "頭側腸繫膜動脈、頭側腸繫膜淋巴結、尾側腸繫膜動脈；尾腸繫膜靜脈；頭側腸繫膜動脈",
    "成熟卵泡；橫膈膜；強膜環；面神經（鼓索）、鼓索神經；眼球縮肌；上眼瞼提肌、提上眼瞼肌；頸總動脈": "成熟濾泡；橫膈；鞏膜環；面神經（鼓索神經）、鼓索神經；眼球後縮肌；提上瞼肌、提上瞼肌；總頸動脈",
}
for src, want in cases.items():
    got = zh_terms.fix_text(src)
    if got != want:
        errs.append(f"fix_text({src!r}) = {got!r}，應為 {want!r}")
    if zh_terms.fix_text(got) != got:
        errs.append(f"fix_text 不能重複套用：{src!r}")
    if zh_terms.CHECK.search(got):
        errs.append(f"換完還被檢查表抓到：{got!r}")
for _, r in zh_terms.RULES:
    if zh_terms.CHECK.search(r):
        errs.append(f"規則的「改成」{r!r} 會被檢查表抓到（重複套用會越改越長）")

d = {"units": {"a": {"content": {"intro": ["釋放去甲腎上腺素"], "sp": [["y", "盆腔"]]}}}, "legacy": {"cardUnits": {"盆腔": ["a"]}}}
if zh_terms.apply(d) != 2 or d["units"]["a"]["content"]["intro"] != ["釋放正腎上腺素"] or "盆腔" not in d["legacy"]["cardUnits"]:
    errs.append("apply 應改 units 裡的字串、不動 legacy")
if zh_terms.find(d):
    errs.append("apply 後 find 應為空")

asm = (ROOT / "scripts" / "assemble.py").read_text(encoding="utf-8")
if asm.count("final_text(uid, d)") < 2 or "zh_terms.find(d)" not in asm:
    errs.append("assemble.py 的組裝與 --patch 寫檔前都要經過 final_text（台灣用語＋檢查）")
if "zh_terms.apply(d)" not in (ROOT / "scripts" / "exam_style.py").read_text(encoding="utf-8"):
    errs.append("exam_style.py 直接套用時也要跑台灣用語層")
print("\n".join(errs) or "OK")
sys.exit(1 if errs else 0)
