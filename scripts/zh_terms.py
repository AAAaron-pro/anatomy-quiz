"""台灣用語層：組好的資料裡中文的大陸用語、異體字改成台灣慣用（使用者定案：一律台灣繁體；對抗式檢查 b6 D14）。

講義來源（repo 外）與修正層原文（content_fixes／en_content 的中文當比對鍵，不能改）都還寫舊詞，
所以在組裝最後（assemble.py build_unit）與直接改寫 data.js 的腳本（exam_style.py、assemble.py --patch）統一換掉，
再用同一張表檢查：換完還有命中就報錯。legacy（舊版紀錄對照）不動。

RULES 依序套用，前面的是看語境的特例（「盆腔神經」是骨盆神經、不是骨盆腔神經；吻合網絡＝吻合網），後面是一般規則；
每條的「改成」不能再被同一條比對到（可重複套用）。新增詞請同時補 tests/zh_terms_test.py。
"""
from __future__ import annotations

import re

RULES = [
    (r"(?<!骨)盆腔神經", "骨盆神經"),          # pelvic nerve（含「盆腔神經叢」→ 骨盆神經叢）
    (r"(?<!骨)盆腔(?=部)", "骨盆"),            # 尿道盆腔部＝尿道骨盆部
    (r"(?<!骨)盆腔(?=入口)", "骨盆"),          # pelvic inlet＝骨盆入口
    (r"(?<!骨)盆腔", "骨盆腔"),
    (r"吻合網絡", "吻合網"),
    (r"網絡", "網路"),
    (r"去甲腎上腺素", "正腎上腺素"),
    (r"信號", "訊號"),
    (r"呈遞", "呈現"),
    (r"(?<![交分邊])界面", "介面"),          # 「交界面」「分界面」是正確用法，不動
    (r"（法氏囊", "（華氏囊"),                  # 已在「腔上囊（…）」括號裡，不再重複寫腔上囊
    (r"法氏囊", "華氏囊（腔上囊）"),
    (r"細胞因子", "細胞激素"),
    (r"粘", "黏"),
    (r"優化", "最佳化"),
    (r"內窺鏡", "內視鏡"),
    (r"骶", "薦"),
    (r"睾", "睪"),
    (r"附睪", "副睪"),
    (r"(?<![迴返流送退])回腸(?!道)", "迴腸"),  # 「流回腸道」不是迴腸
    (r"緊致", "緊緻"),
    # 同一構造在不同單元譯名不同（b6 D15，使用者 12-10 要統一）：先照國家教育研究院樂詞網，樂詞網沒收的照講義多數寫法。
    # 每組依據見 /home/user/redteam/a_text/PROGRESS.md「D15」；要改回講義寫法就刪掉該條再跑 assemble.py --patch。
    (r"莖舌骨", "莖突舌骨"),                    # stylohyoid：樂詞網 stylohyoid 莖突舌骨、M. stylohyoideus 莖突舌骨肌
    (r"(?<!人的)舌骨體", "基舌骨"),            # basihyoid：樂詞網無此條；骨骼講義「基舌骨，對應人的舌骨體」（那句的舌骨體是人的，不換）
    (r"莖乳突孔", "莖乳孔"),                    # stylomastoid foramen：樂詞網無此條；骨骼講義 27 處寫莖乳孔
    (r"吻／尾翼孔", "翼前孔／翼後孔"),
    (r"吻翼孔", "翼前孔"),                      # rostral／caudal alar foramen：樂詞網無此條；骨骼講義「翼前孔＋翼後孔＝翼管」
    (r"尾翼孔", "翼後孔"),
    (r"篩骨孔", "篩孔"),                        # ethmoidal foramina：樂詞網無此條；骨骼講義 23 處寫篩孔
    (r"(?<!側)頭腸繫膜", "頭側腸繫膜"),         # cranial／caudal mesenteric：樂詞網無此條；禽類 45 處寫頭側／尾側（cranial／caudal 一律譯頭側／尾側）
    (r"(?<!側)尾腸繫膜(?=動脈)", "尾側腸繫膜"),  # 禽類「尾腸繫膜靜脈」＝coccygeomesenteric vein（尾＝尾部），不換
    (r"卵泡", "濾泡"),                          # follicle：樂詞網 follicle 濾泡、ovarian follicle 卵巢濾泡
    (r"橫膈膜", "橫膈"),                        # diaphragm：樂詞網 Diaphragm 橫膈；橫膈膜（取第一個）
    (r"強膜", "鞏膜"),                          # sclera：樂詞網 sclera 鞏膜、scleral ring 鞏膜環
    (r"鼓索(?!神經)", "鼓索神經"),              # chorda tympani：樂詞網 chorda tympani nerve 鼓索神經
    (r"眼球縮肌", "眼球後縮肌"),                # retractor bulbi：樂詞網無此條；神經 11 處、肌肉 7 處，取多數
    (r"上眼瞼提肌|提上眼瞼肌", "提上瞼肌"),     # levator palpebrae superioris：樂詞網 musculus levator palpebrae superioris 提上瞼肌
    (r"頸總動脈", "總頸動脈"),                  # common carotid artery：樂詞網 Common carotid artery 總頸動脈
]
_RULES = [(re.compile(p), r) for p, r in RULES]
CHECK = re.compile("|".join(f"(?:{p})" for p, _ in RULES))


def fix_text(s: str) -> str:
    for p, r in _RULES:
        s = p.sub(r, s)
    return s


def apply(d: dict) -> int:
    """就地改寫 d 裡所有字串（legacy 除外），回傳改了幾個字串。"""
    n = 0

    def walk(o):
        nonlocal n
        if isinstance(o, dict):
            items = o.items()
        elif isinstance(o, list):
            items = enumerate(o)
        else:
            return
        for k, v in list(items):
            if isinstance(v, str):
                t = fix_text(v)
                if t != v:
                    o[k] = t
                    n += 1
            else:
                walk(v)

    for k, v in d.items():
        if k != "legacy":
            walk(v)
    return n


def find(d: dict) -> list:
    """還沒換掉的詞（legacy 除外），回傳 [詞, ...]。"""
    import json
    text = json.dumps({k: v for k, v in d.items() if k != "legacy"}, ensure_ascii=False)
    return sorted({m.group(0) for m in CHECK.finditer(text)})
