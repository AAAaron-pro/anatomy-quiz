# 生殖單元內容改動清單（補題審查時發現的錯誤）

規則：講義原文有寫的照講義；講義沒寫、只依教科書的改動，只在「不和講義原文衝突」時才改。若教科書和講義原文衝突，先不改單元，列在最下方「待使用者決定」。

這些改動寫在 `scripts/content_fixes.json`（組裝時套用，原始資料夾 `..\生殖系統` 不動）。每條都可以逐一核對；有疑問就把那一條從 content_fixes.json 刪掉再組裝即可還原。

| 輪 | 單元 | 原本 | 改成 | 依據 | 講義依據 |
|---|---|---|---|---|---|
| 1 | tunica-vaginalis | 鞘膜為「閉合性」漿膜囊；正常出生後鞘膜環閉合、鞘膜腔與腹膜腔分離（fnPts、inter、rel 共 4 處） | 家畜鞘膜環終生開放，鞘膜腔經鞘膜環與腹膜腔相通（人類才閉合）；鞘膜環過大時腸管可進入鞘膜腔成疝 | 講義 Male p.7（鞘膜腔與腹膜腔相通）；Dyce, Sack & Wensing 雄性生殖器章；König & Liebich | 講義有寫（Male p.7 鞘膜腔與腹膜腔相通） |
| 1 | head-of-epididymis | 上皮具「長纖毛（Stereocilia）」（2 處） | 不會擺動的立體纖毛（stereocilia），負責吸收管腔液、濃縮精子 | Dellmann 組織學（副睪管假複層柱狀上皮＋立體纖毛）；Hess, Anim Reprod 2015 | 講義沒寫，只依教科書；不衝突講義 |
| 2 | deep-vaginal-ring | fnMain：允許精索與提睪肌通過；rel：提睪肌經深鞘膜環穿出；inter：「分離延伸並穿過」 | 只有精索內容物（輸精管、睪丸血管與神經）經鞘膜環；提睪肌在壁層鞘膜外側伴行、不穿過此環 | Dyce 雄性生殖器章；König & Liebich；同單元 intro 本來就寫「不經此環」 | 講義沒寫，只依教科書；同單元 intro 本來就這樣寫，不衝突講義 |
| 2 | deep-vaginal-ring | 深、淺鞘膜環分別為腹股溝管的「腹側與背側」開口；鞘膜腔的「腹側」開口 | 深環＝背側（腹腔端）腹膜開口、淺環＝腹側（陰囊端）腱膜開口；鞘膜腔的腹腔端開口 | 講義 Male p.32（由上而下 Deep vaginal ring → Inguinal canal → Superficial vaginal ring）；superficial-vaginal-ring 單元本身寫法 | 講義有寫（Male p.32 由上而下 Deep vaginal ring → Inguinal canal → Superficial） |
| 2 | artery-of-ductus-deferens | 由「腹側會陰動脈」分出；屬「骨盆腔內內陰部動脈分支系統」 | 臍動脈（反芻類、馬）或前列腺動脈（犬）分出；屬髂內動脈臟側支系統 | Dyce；Miller's Anatomy of the Dog；同單元 intro 第 1 句與 fnPts 本來就這樣寫 | 講義沒寫，只依教科書；同單元自相矛盾，不衝突講義 |
| 3 | inguinal-canal | rel：深腹股溝環為「腹膜層面開口」；鞘膜環「位於深環外側」 | 深環＝腹內斜肌尾緣與腹股溝韌帶間的肌腱膜開口（腹膜層開口是鞘膜環）；鞘膜環位於深環處、貼深環腹腔面 | Dyce；講義 Male p.15 第四步（Inguinal ring 與 Vaginal ring 標在同處）；同單元 intro／exam 本來就這樣寫 | 講義有寫（Male p.15）＋教科書；不衝突講義 |
| 3 | vaginal-ring | clin：「鞘膜環過大或閉合不全」致疝或鞘膜積水；inter：建立「陰道腔」 | 家畜鞘膜環終生開放，環口過寬時腸管滑入鞘膜腔成腹股溝（陰囊）疝；vaginal cavity 是「鞘膜腔」 | Dyce；講義 Male p.15（Vaginal cavity）、p.19（公豬發生率 1/200） | 講義有寫（Male p.15、p.19） |
| 3 | inguinal-ring | 「骨性/筋膜性」界標；腹股溝管的「腹側」入口（2 處） | 肌肉/腱膜性界標；腹腔端入口 | Dyce；講義 Male p.32；同單元 intro 第 1 句與 exam | 講義有寫（Male p.32 方向）＋教科書；不衝突講義 |
| 3 | spermatic-cord | 精索自腹股溝深環（deep vaginal ring）延伸至睪丸背緣 | 自鞘膜環（位於腹股溝深環處；講義 p.32 標作 Deep vaginal ring）延伸至睪丸附睪頭端 | Dyce；講義 Male p.32 | 講義有寫（Male p.32 標籤）＋教科書；不衝突講義 |
| 3 | testicular-artery | 起自腹主動脈「腰動脈水平」、經腹股溝管進入精索（2 處） | 起自腹主動脈（腎動脈與後腸繫膜動脈之間），在鞘膜環處進入精索 | Dyce；犬屍體血管研究（Revista Veterinaria, UNNE） | 講義沒寫，只依教科書；不衝突講義 |
| 3 | scrotal-ligament | 位於陰囊底部正中線、連陰囊中隔；去勢要切陰囊韌帶否則血腫；提睪肌錨定點 | 左右各一，連副睪尾處壁層鞘膜與陰囊壁底；閉鎖式去勢才分離陰囊韌帶（開放式分離副睪尾韌帶）；功能是把睪丸固定在陰囊底 | Dyce；講義 Male p.14；大動物外科教材 | 講義有寫（Male p.14 位置）＋外科教科書；不衝突講義 |


## 待使用者決定（教科書與講義原文衝突，單元先不改）

| 輪 | 單元 | 講義原文 | 教科書說法 | 目前處理 |
|---|---|---|---|---|
| 1 | tunica-vaginalis（題目 q_ai_cl_010） | Male p.8：Tunica vaginalis = Peritoneum + Transversus abdominis fascia | Dyce：鞘膜漿膜只來自腹膜鞘膜突，腹橫筋膜變成精索內筋膜、融合在壁層外面 | 單元不改；題目照講義出題，詳解並列兩種說法 |
