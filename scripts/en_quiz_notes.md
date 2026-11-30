# 題庫英譯：審查紀錄與原題疑點（2026-12-01）

譯者與審查者照原題翻譯、沒有更正題目內容；下列是英譯修正紀錄，以及原題本身可疑、需要人決定的地方。

## 第 1 批 審查紀錄

驗證指令通過（ok 92）。逐題比對 92 題；另以腳本核對：原為純英文的欄位逐字未動、數字與頁碼集合一致、無全形標點與中文、填空題幹不含 clozeAns／clozeAccept／clozeAcceptAdd 任何字串、提示字數相符、[Figure] 與 uterine tube／oviduct 用法符合跨批次規則。mc 正解位置、詳解代號（A–D、其他選項）逐題核對無誤。


- `q_ai_boar_glands_mc`｜q｜`Bulbourethral Gland (BuG, bulbourethral gland)` → `Bulbourethral Gland (BuG)`｜中文括號譯出後與前面的英文重複，題幹出現同一個詞兩次。
- `q_ai_ewe_vestibule_sa`｜rubric[2]｜`routine transvaginal AI is feasible in the cow` → `routine transcervical AI is feasible in the cow`｜同題題幹把「經陰道人工授精」定為 Transcervical AI，rubric 要用同一個詞；transvaginal AI 在英文也容易被誤解成別的技術。
- `q_ai_gen_f_tubular_4layers_sa`｜q｜`the four histological layers of the bovine …` → `the four histological layers (Mucosa, Submucosa, Muscularis, Serosa) of the bovine …`｜譯者只留原英文句，中文題幹列出的四層名稱被漏掉（keyConcepts 正是考這四層），補回括號。
- `q_ai_ram_tract_sigmoid_mc`｜opts[0]｜`… together with the levator penis (Levator penis)` → `… together with the levator penis`｜同題其他三個選項都沒有重複括號，只有 A 多一個，格式不一致會讓 A 顯眼。


- `clozeAcceptAdd`（12 題）全數保留：都是講義名、NAV 拉丁名、單複數或講義縮寫（`icm`），沒有會讓錯答案過關的項目。`q_ai_sow_whole_tract_cloze` 的 `polyovulatory ovaries` 與 `q_ai_boar_sigmoid_penis_cloze` 的 `spiral glans penis` 比較寬，但都是正確同義說法，保留。
- 禽類題（`q20` 詳解、`q_sa6` rubric）的 oviduct 保留；`q_ai_cow_whole_tract_cloze` 的 `OD = Oviduct (uterine tube)` 是講義圖例照抄。
- 規則 4 拿掉中文修飾語的三個選項（`q_gen_1` D、`q_gen_5` A、`q_ai_cl_010` A）維持譯者做法：都是干擾項，留下的就是原題作者自己寫的英文，正解不受影響。
- 「term (Term)」式的重複括號 87 處（例：`closed castration (Closed castration)`、`the stallion (Stallion)`），來自原題「中文（English）」寫法，意思沒錯所以沒動；若想讓英文版更乾淨，可用腳本把大小寫不計完全相同的括號整批拿掉。
- 7 題中英對照題幹只留原英文句：除上面補的一題外，其餘英文與中文等義（`q_ai_bull_glands_sa` 英文 "semen characteristics" 比中文「精液成分與體積特徵」略簡，未動）。


1. `q_ai_ram_prostate_sa`｜keyConcepts[3] `Urethral gland (Cowper's) secretion`：Cowper's gland 是 bulbourethral gland，不是 urethral gland。系統拿長度 > 3 的單字比對，學生寫正確的 bulbourethral 反而對不上 "urethral"。建議改成 `Bulbourethral (Cowper's) gland secretion`。
2. `q_ai_gen_male_muscles_4_mc`｜正解選項 C 說坐骨海綿體肌「壓迫背靜脈」，詳解卻說「壓迫坐骨弓靜脈」；而 `q_ai_dog_tie_mc`／`_sa` 把壓迫陰莖背靜脈歸給 M. ischiourethralis。同一題庫內說法互相打架，正解選項的敘述需要統一。
3. `q_ai_stallion_glands_cloze`｜現有 `clozeAccept` 含 `glans penis`：題目問的是勃起後的特殊形態（Mushroom glans），只答 glans penis 等於沒答到重點卻會過關。建議從 accept 移除。
4. `q3`｜選項 A `Cowper's gland` 與 D `Bulbourethral Gland` 是同義詞（2021 原卷如此，逐字保留）。
5. `q_ai_cow_palpation_ai_sa`｜精簡版拼字錯誤 `submucoasally`；且寫 Gartner's ducts 在 "cranial vestibule"，與 `q_ai_gen_vagina_epithelium_mc` 選項 C「前陰道底壁黏膜下」不一致。
6. `q_ai_sow_whole_tract_cloze`｜題幹「外觀如一串葡萄狀」幾乎直接給出答案 Grape-like polyovulatory ovaries（原題如此，英譯 'bunch of grapes' 已避開 accept 字串）。
7. `q_gen_3`｜詳解「公馬中央縱隔退化僅殘留於頭端（背側極）」：公馬睪丸長軸近水平，頭端是頭側極不是背側極。
8. `q_ai_gen_spermatic_cord_3d_mc`｜詳解「維持體溫 4-7 度低於體溫之環境」原句不通（譯為 4-7 degrees below body temperature）；`q_ai_ewe_vestibule_sa` rubric[3]「文獻 p.33 vs p.45」應是講義頁碼而非文獻。

## 第 1 批 譯者疑點

1. `q3` 選項：A「Cowper's gland」與 D「Bulbourethral Gland」是同義詞（原卷如此，詳解也說是互斥線索）。考古題英文逐字照抄，所以兩個選項仍是同義。
2. `q_ai_ram_prostate_sa` keyConcepts 第 4 條「Urethral gland (Cowper's) secretion」：Cowper's gland 是 bulbourethral gland，不是 urethral gland。原文已是英文，照抄。系統比對時 "urethral" 仍會命中 bulbourethral 以外的答案，建議人工改成 "Bulbourethral (Cowper's) gland secretion"。
3. `q_ai_gen_male_muscles_4_mc` 選項 C 說坐骨海綿體肌「壓迫背靜脈阻斷回流」，詳解卻寫「壓迫坐骨弓靜脈」，兩處不一致（一般說法是把陰莖腳壓向坐骨弓阻斷靜脈回流；壓迫陰莖背靜脈在本題庫 `q_ai_dog_tie_*` 是歸給 M. ischiourethralis）。照譯。
4. `q_ai_cow_palpation_ai_sa` 精簡版（原文英文）：(a) 拼字錯誤 "submucoasally" 照抄；(b) 寫 Gartner's ducts 位於 "cranial vestibule"，但 `q_ai_gen_vagina_epithelium_mc` 選項 C 寫的是「前陰道底壁黏膜下」，兩題位置不一致。
5. `q_gen_3` 詳解「公馬中央縱隔退化僅殘留於頭端（背側極）邊緣」：公馬睪丸長軸接近水平，頭端通常是頭側極而非背側極。照譯為 "head extremity (dorsal pole)"。
6. `q_ai_gen_spermatic_cord_3d_mc` 詳解「維持體溫 4-7 度低於體溫之環境」語句不通，譯為 "an environment 4-7 degrees below body temperature"。
7. `q_ai_ewe_vestibule_sa` rubric 第 4 條「文獻 p.33 vs p.45」：有頁碼，應該是指講義而非文獻；譯為 "the sources at p.33 vs p.45"。
8. `q_ai_tom_pelvic_urethra_mc`「貓下泌尿道症候群（FLUTD）」：FLUTD 的 D 是 disease，譯為 "feline lower urinary tract disease (FLUTD)" 以符合縮寫。


9. `q_ai_stallion_glands_cloze`：現有 `clozeAccept` 含 "glans penis" 與 "bell-shaped glans"。題幹中文是「龜頭膨大呈鐘形或傘蓋狀」，直譯就等於把這兩個可接受答案寫在題幹上，所以題幹改用描述性的 "the head of the penis"（詳解仍用 glans penis）。"bell" 仍在題幹（原題如此）。建議人工檢討是否把 "glans penis" 從 accept 移除（只答 glans penis 並沒有答到題目問的勃起形態）。
10. `q_ai_sow_whole_tract_cloze`：題幹「外觀如一串葡萄狀」譯成 'bunch of grapes'，與答案 Grape-like polyovulatory ovaries 部分重疊（原題即如此，照譯）。此題原本沒有 `clozeAccept`，已加 `clozeAcceptAdd`（grape-like ovaries 等）。
11. `q_ai_cl_017`：題幹「肌纖維由頭背側斜向尾腹側」若譯出 "obliquely" 會提示答案中的 oblique，改為只寫走向 "run from craniodorsal toward caudoventral"（意思不變）。
12. `q_ai_sow_cervix_cloze`：題幹避開 accept 內的 "pads"／"interdigitating"，改用 "cushion-like projections that alternate and interlock"。
13. 提示字數已核對：`q_ai_cl_002` spermatogonium = 14 字母；`q_ai_cl_007` septula(7) + testis(6)。


14. 中英對照題幹（7 題：`q_ai_ram_prostate_sa`、`q_ai_bull_glands_sa`、`q_ai_boar_glands_sa`、`q_ai_dog_tie_sa`、`q_ai_ewe_vestibule_sa`、`q_ai_gen_f_tubular_4layers_sa`、`q_ai_cow_palpation_ai_sa`）：只保留原本的英文句子（逐字），不另外重譯中文以免重複。其中兩題的英文比中文略簡：
    - `q_ai_bull_glands_sa`：中文是「精液成分與體積特徵」，英文只寫 "semen characteristics"。
    - `q_ai_gen_f_tubular_4layers_sa`：中文列出四層名稱（Mucosa、Submucosa、Muscularis、Serosa），英文只寫 "the four histological layers"。
15. 規則 4（選項只留英文）造成中文修飾語被拿掉的地方：`q_gen_1` D「腹內斜肌本體」→ Internal abdominal oblique；`q_gen_5` A「繖部表面」→ Fimbriae；`q_ai_cl_010` A「腹內斜肌尾側肌纖維」→ Internal abdominal oblique。`q_lab_canine` 選項去掉量詞「條」。
16. 講義原文英文與 `units[].en` 主名不同時，原有英文照抄、純中文處才用主名：Urethralis（主名 urethral muscle）、Fossa glandis（glans fossa）、Pars disseminata（disseminate prostate）、Septa／septula testis（septa testis）、Vesicular gland／Seminal vesicle（seminal vesicles）、Deferent duct（ductus deferens）。
17. 輸卵管：哺乳類一律 uterine tube；`q_ai_cow_whole_tract_cloze` 講義圖例 "OD = Oviduct" 照抄並補 "(uterine tube)"。禽類題（`q20` 詳解、`q_sa6` rubric）用 oviduct，因為禽類的 oviduct 是整條生殖道（含 uterus、vagina，SST 所在的 UVJ 也在其中），寫 uterine tube 會錯；若仍要統一請告知。
18. 題號標籤：`[比較]`→`[Comparison]`、`[實習跑台]`→`[Lab practical]`、`[通論]`→`[General]`、`[物種專論]`→`[Species-specific]`、`[填空]`→`[Fill in]`；`q_ai_cl_008`「看圖指認：」→`[Figure]`。
19. 全形標點（（）、。：／＋）一律改半形；`q_ai_cl_014` 的 ①–⑧ 保留。
20. `clozeAcceptAdd` 共加 12 題：講義別名、NAV 拉丁名、單複數（bursa ovarica、diverticulum preputiale、pulvini cervicales、antrum folliculi、m. retractor penis、m. ischiocavernosus 等）。其中 `q_ai_gen_male_muscles_4_cloze`、`q_ai_sow_whole_tract_cloze`、`q_ai_boar_sigmoid_penis_cloze`、`q_ai_tom_pelvic_urethra_cloze` 原本完全沒有 `clozeAccept`，只答 "retractor penis"／"ischiocavernosus" 會被判錯，建議優先採用。

## 第 2 批 審查紀錄

驗證指令通過（ok 37）。逐題比對 37 題；另以腳本核對：數字與頁碼集合一致、無全形標點與中文、填空題幹不含 clozeAns／clozeAccept／clozeAcceptAdd 任何字串、提示字數相符（bulb of penis 4+2+5、crus penis 4+5、fossa glandis 5+7、uterus masculinus 6+10）。mc 正解位置、詳解代號與「Other options」對應逐題核對無誤。


- `q_ai_cl_018`｜q｜`Figure identification: Which structure is the label …` → `[Figure] Which structure is the label …`｜跨批次統一。
- `q_ai_cl_024`｜q｜`Figure identification: …` → `[Figure] …`｜同上。
- `q_ai_cl_031`｜q｜`Figure identification: …` → `[Figure] …`｜同上。
- `q_ai_cl_048`｜q｜`Figure identification: …` → `[Figure] …`｜同上。
- `q_ai_cl_053`｜q｜`Figure identification: …` → `[Figure] …`｜同上。
- `q_ai_cl_023`｜explain｜`from the end of the oviduct (tip of the uterine horn)` → `from the end of the uterine tube (tip of the uterine horn)`｜母犬，哺乳類輸卵管用 uterine tube；這句是中文敘述的翻譯，不是講義引句。
- `q_ai_cl_043`｜explain｜`(the junction of oviduct and uterus)` → `(the junction of uterine tube and uterus)`｜同上。同段講義引句 `ovary to the termination of oviduct`、`the termination of oviduct` 照抄未動。
- `q_ai_cl_049`｜opts[0]｜`is of the vascular (musculocavernous) type` → `is of the vascular cavernous type`｜原選項只有「血管海綿體型」，括號裡的同義詞是增譯；改用題庫自己的英文（批次 1 `q_ai_stallion_glands_cloze` 題幹的 Vascular cavernous）。
- `q_ai_cl_049`｜explain｜`is of the vascular type (musculocavernous type, Musculocavernous type; …` → `is of the vascular cavernous type (musculocavernous type, Musculocavernous type; …`｜和選項 A 用同一個詞，詳解才對得上。
- `q_ai_cl_054`｜explain｜`(also called the vascular type)` → `(also called the vascular cavernous type)`｜原文是「又稱血管海綿體型」，同上統一。（`q_ai_cl_038` 原文是「血管型」，維持 vascular type。）


- `clozeAcceptAdd`（025、037 兩題）保留：只是補連字號版與加 the 的講義名。
- notes B 的名詞取捨（seminal vesicle、penile shaft／Body of penis、Proper ligament of ovary、Parietal vaginal tunic、Crus penis、glans fossa／fossa glandis、Deferent duct 引用）都是「選項與引句保留原英文、敘述用 units 主名」，同一題內選項與詳解對得上，未動。
- 防洩題改寫（034、037、045 題幹不用 bulb／crus／fossa）確認有效。
- 物種寫法與批次 1 略有不同（本批 male dog／tomcat，批次 1 dog／tom），不影響作答，未統一。
- 「term (Term)」式重複括號 52 處，處理方式同 review_1（未動，可用腳本整批清）。


1. `q_ai_cl_039` vs `q_ai_cl_054`｜039 詳解「家畜中只有公犬具有大型陰莖骨」，054 詳解「家畜中只有犬、貓有陰莖骨」。並排讀像互相矛盾，建議 039 改成「犬（貓的很小）」之類一致的說法。
2. `q_ai_cl_049`／`q_ai_cl_054`／`q_ai_cl_038`｜同一種陰莖型別在題庫裡有「血管海綿體型」「肌海綿體型」「血管型」三種叫法，049 的正解選項用的是講義與 Dyce 都沒有直接寫的「血管海綿體型」。建議全題庫定一個主名（Dyce：musculocavernous）。
3. `q_ai_cl_016`／`018`／`019`／`021`｜講義把淺腹股溝環叫「淺鞘膜環 superficial vaginal ring」，題庫有的題跟講義、有的題用標準名 superficial／deep inguinal ring，021 還要另外解釋兩者是同一個。標準解剖學的 vaginal ring 只有一個（在深腹股溝環處），學生容易混亂，需決定要不要全部加註。
4. `q_ai_cl_026`／`035`／`044`｜詳解引用的期刊出處與數字（Animals 2024;14(15):2252；Clinical Theriogenology 2023;15:9642；Equine Vet J 2016;48(4):490–495 的 95%／34%；AAEP Proceedings 2015 vol. 61）譯者與審查都沒有查證，原樣保留。
5. `q_ai_cl_032`｜選項 C「公羊與閹公牛尿道結石」：臨床上好發的是去勢公羊（wether），原文寫公羊，照譯 rams。屬干擾項，不影響正解。
6. `q_ai_cl_022`｜題幹圖名「睪丸下降主要步驟」是中文標題，譯成 'Main steps of testicular descent'；若講義該頁有英文原標題應改用原文。另 `q_ai_cl_042`、`054` 題幹／詳解提到「講義以中文標出」的地方只能寫 labeled in Chinese，學生在英文版看不到那個中文詞。

## 第 2 批 譯者疑點

驗證指令已通過（ok 37）。另外自查：無全形標點、填空題題幹不含 clozeAns／clozeAccept 任何一項、opts 正解位置與詳解代號逐題核對過。


1. **q_ai_cl_045**（答案 fossa glandis）：題幹「有一個深凹／這個深凹」譯成 deep depression，刻意不用 fossa，否則等於送出答案的一半。詳解中才用 glans fossa／fossa glandis。
2. **q_ai_cl_037**（答案 crus penis）：題幹「分成左右兩條」譯成 a left and a right part，不用 crura／limbs。
3. **q_ai_cl_034**（答案 bulb of penis）：題幹「陰莖海綿體起始段」譯成 initial segments of the corpora cavernosa（不用 crura）、「膨大的起始部」譯成 enlarged initial part（不用 bulb）。原題幹本來就沒點名球海綿體肌，照樣用描述句。


4. **儲精囊**：units 主名是 seminal vesicles (vesicular gland)，但同題 units 又有 neck of vesicular gland、wall of vesicular gland。我全批統一用 seminal vesicle；q_ai_cl_030 題幹保留原有英文寫成 seminal vesicle (Vesicular gland)。
5. **陰莖體**：units 主名 penile shaft。q_ai_cl_048 選項原文是「陰莖體（Body of penis）」，依規則 4 留 Body of penis，該題詳解也跟著用 body of penis；其他題（036、037、041、042）用 penile shaft。
6. **卵巢固有韌帶**：units 主名 ovarian ligament，但 q_ai_cl_023、043 選項原有英文是 Proper ligament of ovary，依規則 4 保留；043 詳解第一次出現時寫 proper ligament of the ovary (ovarian ligament)。
7. **子宮圓韌帶**：units 主名 round ligament，選項原有英文 Round ligament of uterus 保留，詳解用 round ligament of the uterus。
8. **壁層鞘膜**：units 主名 parietal layer of vaginal tunic；q_ai_cl_024 選項原有英文 Parietal vaginal tunic／Visceral vaginal tunic 保留，該題詳解跟選項走，其餘題用 parietal layer of vaginal tunic。
9. **陰莖腳**：units 主名 crus of penis，clozeAns 是 crus penis；q_ai_cl_041 選項保留原文 Crus penis，敘述句用 crus of penis。
10. **龜頭窩**：units 主名 glans fossa，clozeAns 是 fossa glandis；詳解敘述用 glans fossa，答案行與引用講義原文處保留 fossa glandis。
11. **輸精管**：統一 ductus deferens（複數 ductus deferentes）；講義原文 Deferent duct／Orifice of Deferent duct 屬引用，原樣保留。sa 題 q_ai_cl_027 的 keyConcepts 原本就是英文 deferent duct，照抄。
12. **血管海綿體型／肌海綿體型**（q_ai_cl_049、054、038）：兩個中文詞對應同一個英文概念。049 選項 A 原文只有「血管海綿體型」，譯成 vascular (musculocavernous) type（括號是為了讓學生認得標準名稱，嚴格說多了一個同義詞）；詳解照原文順序寫 vascular type (musculocavernous type, …)。
13. **淺／深鞘膜環 vs 淺／深腹股溝環**：q_ai_cl_018 依講義與 units 用 superficial／deep vaginal ring；q_ai_cl_019、021 詳解裡原文寫「深腹股溝環／淺腹股溝環」的地方照譯成 deep／superficial inguinal ring。同一構造兩套叫法是原題就有的，未統一。
14. **公犬**：統一 male dog（引用圖名時用 dog penis）；公貓 tomcat、閹公牛 steers、仔公豬 male piglets。q_ai_cl_032 選項 C「公羊」譯 rams（臨床上尿石多見於去勢公羊 wether，但原文是公羊，照譯）。


15. **q_ai_cl_042** 詳解：「講義 p.42 中文標『陰莖中膈』」→ 改成 handout p.42 labels it in Chinese（中文字本身無法出現）。
16. **q_ai_cl_054** 題幹：「以中文標出『海綿體小柱』」→ the 'trabeculae of the corpus cavernosum' are labeled in Chinese。
17. **q_ai_cl_046、049** 題幹：inner layer of prepuce（包皮內層）、Double fold of prepuce（包皮雙層褶）的中文括號直接刪除。
18. 「中文（English）」重複型括號：兩者相同時多半保留為「term (Handout Label)」形式，少數完全重複處併成一個，意思沒有增減。


19. **q_ai_cl_025**：加 counter-current heat exchanger、counter-current exchanger（現有清單有空格版與無連字號版，缺這兩個連字號版）。
20. **q_ai_cl_037**：加 crus of the corpus cavernosum、crus of the corpus cavernosum penis（現有清單有不含 the 的版本；講義 p.78 標 Crus of corpus cavernosum）。
21. 其餘 4 題（029、034、045、050）現有清單已涵蓋講義名與 NAV 名，未加。


22. **q_ai_cl_039 vs q_ai_cl_054**：039 詳解說「家畜中只有公犬具有大型陰莖骨」，054 詳解說「家畜中只有犬、貓有陰莖骨」。兩句不算矛盾（一個說大型），但並排讀會覺得不一致。
23. **q_ai_cl_021**：「閉鎖式去勢要連壁層鞘膜一起綁」與「仔公豬發生率約 1/200（Male p.19）」為講義數字，無法查證，照譯。
24. **q_ai_cl_026、035、044** 的文獻出處（Animals 2024;14(15):2252；Clinical Theriogenology 2023;15:9642；Equine Vet J 2016;48(4):490–495 的 95%／34%；AAEP Proceedings 2015 vol. 61）我沒有查證，卷期頁碼與數字原樣保留。
25. **q_ai_cl_030**：詳解引講義原句 open on the bladder entry of urethra（英文不通順），屬引用，逐字保留。q_ai_cl_051 的 locate on the urethra and behind the prostate、q_ai_cl_054 的 Contain large amount cavernous tissue 同理。
26. **q_ai_cl_033** 選項 D／詳解：「只有散在部、沒有體部的是公羊」— 小反芻獸確實如此，照譯；但選項 A 詳解說公牛「體部小、散在部發達」，兩處用的英文是 body of prostate／disseminate prostate（units 主名），不是 pars disseminata。
27. **q_ai_cl_022** 題幹的圖名「睪丸下降主要步驟」是中文標題，譯成 'Main steps of testicular descent'；若講義該頁其實有英文原標題，應改用原文。

## 第 3 批 審查紀錄

逐題比對 in_3.json／out_3.json 完成。驗證指令通過（ok 48）。
另外用腳本核對：正解代號（正解 X ↔ Correct answer: X ↔ `ans`）、(A)–(D) 代號順序、頁碼與所有數字、原本就是英文的選項與 keyConcepts 逐字未動、填空題幹不含 `clozeAns`／`clozeAccept` 任何字串、提示字數與字母數、看圖題一律 `[Figure]`、無 "Figure identification"、無中文字元。全部通過。


- q_ai_cl_071｜explain｜`(the fornix of prepuce, fornix of prepuce; in the figure …` → `(the fornix of prepuce; in the figure …`｜原文「包皮穹窿，fornix of prepuce」中英並列，譯後同一名稱重複兩次。
- q_ai_cl_071｜opts[2]（C，誘答）｜`It penetrates deep to the bulbus glandis there …` → `It penetrates into the deep part of the bulbus glandis there …`｜原文「穿入龜頭球深部」是穿進龜頭球裡面；"deep to" 在解剖英文是「位於其深面」，方向意思不同。
- q_ai_cl_079｜explain (B)｜`The deep branch runs deep to the corpus spongiosum …` → `The deep branch runs deeper to reach the corpus spongiosum …`｜原文「往深部走到尿道海綿體」；"runs deep to" 會被讀成「走在尿道海綿體的深面」。


- q_ai_cl_099 題幹把「腹膜褶」譯成 "double-layered sheet of peritoneum"（避開答案 genital fold 的 fold）。屬規則 5 的描述性改寫，語意等同 fold，保留。
- q_ai_cl_058（slender strand）、q_ai_cl_100（tubular structure）同屬避免洩題的改寫，保留。
- q_ai_cl_062 explain「B 錯：…左右對調」譯成中性的 "interchanges the positions of …"，沒有照字面寫 left-right（原文本身不精確，見下）。保留。
- q_ai_cl_087／088／090 選項只有圖上標籤原字（Caudal vesical、Middle rectal、Prostatic、Umbilical、Cranial vesical、Ureteral branch），沒有 artery；符合規則 4，四個選項互不重複，保留。
- 「陰莖體」：units 有列 penile shaft 的題（q_ai_cl_070）寫 "penile shaft (body of the penis)"，其餘題寫 "body of the penis"（原文引 Guide 的 Body of penis）。兩種寫法都對，全站是否統一由主控決定。
- 本批沒有任何 `clozeAcceptAdd`，無需刪減。
- 本批沒有哺乳類 oviduct 用字；uterine tube 用法正確。


1. q_ai_cl_099｜題幹「這是一片腹膜褶」「這片腹膜褶的英文名稱」：中文原題就露出答案「生殖褶」的「褶」。英譯已改寫避開，中文版若仍保留需另行處理。
2. q_ai_cl_062｜explain「B 錯：把兩組肌肉與底下的構造左右對調了」：選項 B 實際是把「正中」與「兩側」對調，不是左右對調。
3. q_ai_cl_084｜提示「7＋8＋6 個字母」只對應 ventral perineal artery，但詳解與 `clozeAccept` 同時接受 perineal artery（8＋6）。提示與可接受答案不一致。
4. q_ai_cl_057｜題幹靠中文「提韌帶／懸韌帶」的差異出題，英文兩者都是 penile suspensory ligament，對比在英文版消失；題幹括號已直接給出英文名，題目仍可作答（考的是連接與作用）。
5. q_ai_cl_068｜題幹必然出現 scrotum，與答案 scrotal raphe 第一個字同字根（原題既有，無法避免）。
6. q_ai_cl_056｜題幹「講義拼作 Turnica」是講義筆誤，照譯保留。
7. q_ai_cl_094｜explain D「子宮圓韌帶…連在輸卵管末端與腹膜鞘突底部之間」：與講義 Female p.34 的寫法一致（批次 4 的 q_ai_cl_134 也引同一句），但一般教科書寫子宮角頭端；照講義即可，僅提醒。
8. q_ai_cl_071、072、075｜講義圖上只有中文標籤（包皮壁、包皮底部、外尿道口、包皮開口、龜頭前端），英文是譯者的說明性翻譯，學生在講義上看不到這些英文字。

## 第 3 批 譯者疑點

驗證指令已通過（ok 48）。沒有任何題目給 `clozeAcceptAdd`（現有 `clozeAccept` 已含單元主名與 NAV 別名）。


1. `q_ai_cl_058`（答案 tendinous cord）題幹「這條細索」：直譯 cord 會直接給出答案第二個字，改譯 "slender strand"。
2. `q_ai_cl_099`（答案 genital fold）題幹「這是一片腹膜褶」「這片腹膜褶的英文名稱」：直譯 peritoneal fold 會給出答案的 fold，改譯 "a double-layered sheet of peritoneum"／"this sheet of peritoneum"。原中文題幹的「褶」其實同樣露出半個答案，是否接受請人工決定。
3. `q_ai_cl_100`（答案 mesoductus deferens）題幹「一條……管道」：直譯 duct 會強烈暗示 ductus，改譯 "tubular structure"。題幹的 "two peritoneal folds" 保留（只和備選答案 deferential fold 重疊）。
4. `q_ai_cl_068`（答案 scrotal raphe）題幹本來就有「陰囊」，英文 scrotum 與答案第一個字 scrotal 同字根，屬原題既有情況，照譯未改；「外面這一條線」譯 "this external line"，沒有用 raphe。


5. `q_ai_cl_057`：講義中文標「陰莖提韌帶」，系統單元名「陰莖懸韌帶」，兩者英文都是 penile suspensory ligament，中文的對比在英文裡消失。題幹改寫成 "labelled in Chinese with a name that literally means 'lifting ligament of the penis' (penile suspensory ligament, which is the unit name used in this system)"。
6. `q_ai_cl_071`：「包皮壁」→ 'preputial wall'、「包皮底部」→ 'bottom of the prepuce'（都註明 labelled in Chinese）。
7. `q_ai_cl_072` 詳解 (C)：「外尿道口」→ 'external urethral opening'、「包皮開口」→ 'preputial opening'（註明 in Chinese）。
8. `q_ai_cl_075` 詳解：「龜頭前端」→ 'front end of the glans'。
9. `q_ai_cl_055` 題幹「（講義以中文標示）」照譯為 "labelled in Chinese in the handout"。


10. 尿道外口：單元主名是 "urethral orifice"，講義圖標是 External urethral orifice。`q_ai_cl_063`、`q_ai_cl_072` 題幹首次出現寫 "urethral orifice (external urethral orifice)"，選項與其餘一律用 "urethral orifice"。
11. 陰莖體：單元主名 "penile shaft"。`q_ai_cl_070`（單元列在 units）用 "penile shaft (body of the penis)"；`q_ai_cl_060` 原文英文就是 penile shaft。其他題（units 未列此單元、原文引 Guide 的 Body of penis）用 "body of the penis"。全站若要統一請指定。
12. 陰莖海綿體：依單元主名用 "corpus cavernosum"（複數 corpora cavernosa）；原文括號已寫 Corpus cavernosum penis 的地方保留原字。陰莖白膜首次用主名 "tunica albuginea of the corpus cavernosum penis"，之後簡稱 tunica albuginea。
13. `q_ai_cl_059`：依單元主名，導管寫 "duct of vesicular gland"、腺體寫 "seminal vesicle"，同一題兩種字根並存（單元 en 為 "seminal vesicles (vesicular gland)"）。
14. `q_ai_cl_087`、`q_ai_cl_088`、`q_ai_cl_090`（看圖題）：選項原為「尾膀胱動脈（Caudal vesical）」這類，依規則 4 只留英文，結果是圖上標籤原樣 "Caudal vesical"／"Middle rectal"／"Prostatic"／"Umbilical"／"Cranial vesical"／"Ureteral branch"，沒有 artery 一字。若希望選項寫完整的 "Caudal vesical artery" 等，需人工決定。
15. 「看圖指認：」「看圖：」開頭的題目一律改成 `[Figure]` 標籤（`q_ai_cl_065`、`074`、`079`、`080`、`081`、`087`–`092`）。原文不是方括號標籤，依規則 2「看圖類」處理。
16. `q_ai_cl_073`：詳解引用的單元內容中文句「提供陰莖骨性剛性以利交配插入」譯為 'provides bony rigidity to the penis to aid intromission during copulation'；「2021 考古題 Q6」譯 "2021 past exam Q6"。


17. `q_ai_cl_062` 詳解「B 錯：把兩組肌肉與底下的構造左右對調了」：選項 B 實際上是把「正中」與「兩側」對調，不是左右對調。英文譯成中性的 "interchanges the positions of the two sets of muscles and the structures beneath them"，沒有寫 left-right。
18. `q_ai_cl_094` 詳解 D：「子宮圓韌帶……連在輸卵管末端與腹膜鞘突底部之間」。一般描述是由子宮角頭端（卵巢固有韌帶的延續）到腹膜鞘突；「輸卵管末端」的說法請對照 Female p.34 原文。照譯為 "between the end of the uterine tube and the bottom of the vaginal process of the peritoneum"。
19. `q_ai_cl_056` 題幹「講義拼作 Turnica」：照譯保留（"the handout spells it Turnica"）。
20. `q_ai_cl_084`：詳解說「寫 perineal artery 也算對」，`clozeAccept` 也確實有收，僅提醒題幹提示字數（7＋8＋6）只對應 ventral perineal artery。

## 第 4 批 審查紀錄

逐題比對 in_4.json／out_4.json 完成。驗證指令通過（ok 45）。
另外用腳本核對：正解代號（正解 X ↔ Correct answer: X ↔ `ans`）、「X 錯」代號順序、頁碼與所有數字、原本就是英文的選項（如 q_ai_cl_128）與 keyConcepts 逐字未動、填空題幹不含 `clozeAns`／`clozeAccept`／`clozeAcceptAdd` 任何字串、提示字數與字母數、看圖題一律 `[Figure]`、無 "Figure identification"、無中文字元。全部通過。


- q_ai_cl_125｜explain｜`there are no vesicular glands (handout p.61)` → `there are no seminal vesicles (handout p.61)`｜「儲精囊」的單元主名（講義用字）是 seminal vesicles，批次 3（q_ai_cl_059）也用 seminal vesicles；跨批次統一。
- q_ai_cl_136｜explain｜`channels built of connexins (connexin; in the ovary mainly Cx37 and Cx43)` → `channels built of connexins (in the ovary mainly Cx37 and Cx43)`｜括號內重複一次 connexin，是中英並列殘留。


- `clozeAcceptAdd` 兩題都合理，保留：q_ai_cl_127（infundibulum of the uterine tube／of the oviduct，只是既有 accept 加冠詞）、q_ai_cl_153（external os of the cervix、external uterine orifice，後者是 NAV ostium uteri externum 的英文寫法）。不會讓錯答案過關。
- oviduct 只出現在三處，都符合規定：q_ai_cl_134（講義引句 termination of oviduct）、q_ai_cl_150（原文英文 oviductal sperm reservoir）、q_ai_cl_127 的 `clozeAcceptAdd` 別名。其餘哺乳類輸卵管一律 uterine tube。
- 用字風格與批次 3 略有不同但都正確，未改：本批用美式拼法 labeled（批次 3 用 labelled）；構造名多加冠詞（the deep artery of the penis、the bulb of the penis，批次 3 多寫 deep artery of penis、bulb of penis）。若全站要統一拼法請主控指定。
- q_ai_cl_203 選項 B「腹股溝管內口」直譯 internal opening of the inguinal canal（未改成 deep inguinal ring），忠於原文，保留。


1. q_ai_cl_147｜explain「排卵時繖會把開口封住，防止卵母細胞跑進腹膜腔（transperitoneal migration）」：transperitoneal migration 一般指卵母細胞經腹膜腔移到對側輸卵管，放在這裡當括號註解語意不對；這句是否真出自 Guide p.168–169 需對原書。
2. q_ai_cl_122、127、143、146｜既有 `clozeAccept` 含中文答案（提肛肌、漏斗部、卵巢繫膜、卵丘）。測驗改全英文後，學生打中文仍會算對；是否移除需主控在原資料處理（不在輸出欄位內）。
3. q_ai_cl_103｜輸入 `units` 把 vaginal cavity 的中文名寫成「陰道腔」，應為「鞘膜腔」（網站單元中文名錯誤，不在輸出欄位內）。
4. q_ai_cl_136｜explain「連接子（connexin …）」：中文「連接子」通常對應 connexon（六聚體半通道），括號英文卻是 connexin（蛋白）。英文照括號譯。
5. q_ai_cl_153｜題幹本身寫出「圖左下角另註 Os: Orifice」，等於提示答案第三個字 os（且 External cervical orifice 也在 accept 內）；原題設計如此，照譯。
6. q_ai_cl_202｜母豬排卵前濾泡「約 1 cm 以下／每個不到約 1 cm」：常見教科書數值約 0.8–1.2 cm，「以下」略偏低；排序不受影響。
7. q_ai_cl_143｜講義拼字 Mesovarioum 是原文筆誤，詳解照抄並註明。
8. q_ai_cl_111｜講義 p.57 只有中文標籤「包皮底部」，英文 'bottom of the prepuce' 是譯者的說明性翻譯。

## 第 4 批 譯者疑點

驗證指令已通過（ok 45）。另外自查：正解代號、「X 錯」代號順序、頁碼、引用題號 id 與原文逐題一致；填空題幹未出現任何可接受答案字串；輸出非 ASCII 字元只有 `– → ² ⚡ α —`。


1. 題幹開頭「看圖指認：」一律譯成 `[Figure]`（依規則 2「看圖類 → [Figure]」）。共 5 題：q_ai_cl_105、114、123、135、149。
2. 「講義」→ `Handout`／`handout p.xx`；「書頁 p.xx」→ `book page p.xx`；「正解 X」→ `Correct answer: X.`；「X 錯：」→ `X is wrong:`；「易混淆」→ `Easily confused:`；「出處」→ `Source:`。
3. 輸卵管一律用 units 主名 `uterine tube`；講義原文引句裡的 `oviduct`（如 termination of oviduct）照抄不改。
4. 濾泡鞘膜／濾泡膜 → `theca folliculi`（units 主名），內層／外層 → `theca interna`／`theca externa`；助孕素、黃體素 → `progesterone`；輻射冠＝放射冠 → `corona radiata`。


1. **q_ai_cl_147**，詳解「排卵時繖會把開口封住，防止卵母細胞跑進腹膜腔（transperitoneal migration）」：這句掛在 Guide 8th ed. p.168–169 之下，我無法確認 Guide 有這個說法；而且 transperitoneal migration 一般指卵母細胞經腹膜腔跑到對側輸卵管，放在這裡當括號註解語意不太對。已照譯，建議人工對原書。
2. **q_ai_cl_202**，選項與詳解寫母豬排卵前濾泡「約 1 cm 以下／每個不到約 1 cm」：常見教科書數值是約 0.8–1.2 cm，「以下」略偏低。排序本身沒問題，照譯。
3. **q_ai_cl_136**，詳解「連接子（connexin，…Cx37、Cx43）」：中文「連接子」通常對應 connexon（半通道），括號英文卻是 connexin（蛋白）。英文照原括號，譯成 `channels built of connexins (connexin; ...)`。
4. **q_ai_cl_103**，輸入 `units` 裡 `vaginal cavity` 的中文名是「陰道腔」，應為「鞘膜腔」（這是鞘膜的腔，不是陰道）。不在輸出欄位內，但網站上的中文名可能要改。
5. **q_ai_cl_122、127、143、146** 的既有 `clozeAccept` 含中文答案（提肛肌、漏斗部、卵巢繫膜、卵丘）。測驗改全英文後是否保留，請主控決定；我沒有動。
6. **q_ai_cl_143**：講義拼字 `Mesovarioum` 是原文筆誤，詳解中照抄（譯為 spelled Mesovarioum on the handout）。


- **q_ai_cl_111**：講義 p.57 的中文標籤「包皮底部」譯成 `'bottom of the prepuce'`，並註明 labels it in Chinese。學生在講義上看到的是中文，這個英文是我譯的，沒有講義原文可對。
- **q_ai_cl_125**：「儲精囊」譯成 `vesicular glands`（獸醫慣用），未用 seminal vesicles。
- **q_ai_cl_201** 選項 D：原為「出血體（Corpus hemorrhagicum）…白體（Corpus albicans）」，依規則 4 只留英文並改為句中小寫。
- **q_ai_cl_134** 選項 D：「輸卵管的末端」譯 `The termination of the uterine tube (...)`；詳解保留講義原句 `termination of oviduct`。
- **q_ai_cl_140** 題幹的「濾泡腔」譯 `follicular cavity`，詳解才出現 `antrum`（本題不是考名稱，純粹用字選擇）。
- **q_ai_cl_152** 選項 A「環形褶」譯 `annular folds`；詳解引講義母牛處照抄 `annular rings`。
- **q_ai_cl_154** 詳解「母牛在講義中『是』屏障物種」的強調，譯成大寫 `IS`。
- **q_ai_cl_203** 選項 B「腹股溝管內口」直譯 `internal opening of the inguinal canal`（未改成 deep inguinal ring）。
- **q_ai_cl_130、148** 的 `keyConcepts` 原本是「英文（中文）」：英文逐字保留，只刪中文括號。**q_ai_cl_139** 的 `keyConcepts` 原為中文，譯成關鍵字式英文。
- **clozeAcceptAdd** 只加兩題：q_ai_cl_127（`infundibulum of the uterine tube`、`infundibulum of the oviduct`）、q_ai_cl_153（`external os of the cervix`、`external uterine orifice`）。其餘填空題既有 accept 已足夠。
- 規則 5（題幹洩題）：本批沒有需要改寫成描述性說法的題目；題幹中「English（中文）」的標籤只留英文，都不是該題答案。

## 第 5 批 審查紀錄

逐題比對 in_5／out_5 完成。正解位置、選項順序、數字、頁碼、方向、否定都沒有發現錯誤；填空題的字母數提示與 `clozeAns` 全部相符；沒有中文字元。驗證指令通過（ok 48）。


- q_ai_cl_156｜q｜`Figure identification: which structure…` → `[Figure] Which structure…`｜「看圖指認：」統一為 `[Figure]`
- q_ai_cl_161｜q｜`Figure identification: in the upper right…` → `[Figure] In the upper right…`｜同上
- q_ai_cl_205｜q｜`Figure identification: in the vestibular part…` → `[Figure] In the vestibular part…`｜同上
- q_ai_cl_174｜q｜`Figure identification: in the plate…` → `[Figure] In the plate…`｜同上
- q_ai_cl_184｜q｜`Figure identification: in the ventral view…` → `[Figure] In the ventral view…`｜同上
- q_ai_cl_186｜q｜`Figure identification: in the right figure…` → `[Figure] In the right figure…`｜同上
- q_ai_cl_188｜q｜`the winding duct … (a segment of the oviduct)` → `the winding tube … (a segment of the tube that conveys the oocytes from the ovary to the uterine horn)`｜哺乳類不用 oviduct；但直接寫 uterine tube 會給出答案 Descending uterine tube 三個字中的兩個，所以改成描述句（兩條規則都滿足）

- q_ai_cl_207｜q｜`the fimbriae (fimbriae)` → `the fimbriae`
- q_ai_cl_197｜q｜`a homologous (homologous) structure` → `a homologous structure`
- q_ai_cl_162｜explain｜`the genital fold (genital fold)` → `the genital fold`
- q_ai_cl_172｜explain｜`The gubernaculum of the gonad (gubernaculum)` → `The gubernaculum of the gonad`
- q_ai_cl_179｜explain｜`the hymen (hymen)` → `the hymen`
- q_ai_cl_187｜explain｜`Ovarian bursa (ovarian bursa) = enclosed` → `Ovarian bursa = enclosed`
- q_ai_cl_187｜explain｜`the infundibulum (infundibulum, the expanded part…` → `the infundibulum (the expanded part…`
- q_ai_cl_187｜keyConcepts[0]｜`…mesovarium and mesosalpinx (mesovarium + mesosalpinx)` → `…mesovarium and mesosalpinx`
- q_ai_cl_190｜explain｜`the uterine papilla (uterine papilla)` → `the uterine papilla`
- q_ai_cl_195｜explain｜`the dorsal and ventral commissures (dorsal and ventral commissures)` → `the dorsal and ventral commissures`

未動：大小寫不同的重複（例如 `suburethral diverticulum (Suburethral diverticulum)`、`broad ligament (Broad ligament)`）保留，括號內是講義標籤的原樣寫法。

- q_ai_cl_160 `constrictor vulvae m.`：講義式縮寫，等價寫法。
- q_ai_cl_162 `excavatio vesicogenitalis`：NAV 名。
- q_ai_cl_188 `descending part of the uterine tube`：現有 accept 已有不帶 the 的同一寫法。
- q_ai_cl_195 `dorsal commissure of the vulva`：同上。

1. **頁碼互相打架**：同一張母犬腹側觀＋卵巢囊縱切小圖，q_ai_cl_163／164／165 寫 Female **p.63**（圖例 a–f），q_ai_cl_181／182／183／184／185／187／207／208 寫 Female **p.74**（圖例 a–r、標號 1–12）。其中一組頁碼可能寫錯，要對講義。
2. **q_ai_cl_197**：題幹與出處寫 p.77 腹腔深層解剖圖，詳解的「注意」卻寫「講義 p.78 左側觀圖只標 v. ovarica」；p.78 在 q_ai_cl_196 是骨盆腔左側觀線圖。
3. **q_ai_cl_191**：正解選項 B 寫「精子與卵、胚胎經過這裡時會受到調控」，詳解引 Evans 只說精子與卵；「胚胎」沒有出處。
4. **q_ai_cl_161／193／194 與 q_ai_cl_189**：p.62 標號 26 前三題寫 Clitoridal fossa，189 寫 Clitoral fossa；161 的選項 C 也是 Clitoral fossa。要對講義拼法後統一。
5. **q_ai_cl_194**：詳解說 p.64 圖例寫 C = Clitoris fossa、照片標 CF，是講義自己不一致。
6. **q_ai_cl_204**：詳解「偶爾（rarely）」中英語氣不同，譯成 occasionally (rarely)。
7. **q_ai_cl_156**：題幹叫「深色框」，詳解寫「紅框」。
8. **q_ai_cl_162**：學生若答人醫用語 vesicouterine（剛好也是 13 個字母）要不要算對，目前沒收。
9. **q_ai_cl_169**：keyConcepts 第 3 條英文 "of the opposite sex" 與中文「該性別本來應該退化的那條」說法不完全相同（英文原樣保留）。
10. **q_ai_cl_176**：題目依賴講義照片上的中文註記；全英文版只能寫成 "annotated in Chinese" 並把兩個註記意譯。
11. **q_ai_cl_171／180**：「兔、鼠的雙子宮」譯成 rabbit and rat；講義 p.25 若寫 mouse 要改。

## 第 5 批 譯者疑點

1. **q_ai_cl_188**（cloze，答案 Descending uterine tube）
   題幹「那條彎彎曲曲的管子（輸卵管的一段）」直譯成 "tube ... (a segment of the uterine tube)" 會直接給出答案三個字中的兩個（uterine、tube）。改成 "the winding duct ... (a segment of the oviduct)"。意思沒變，但請確認接受用 oviduct（講義 p.34、p.63 自己也用 oviduct）。

2. **q_ai_cl_183**（cloze，答案 Vulvar cleft）
   題幹「標號 11 指陰唇」譯成 "points to the labia"，沒有用講義標籤原文 Vulvar lip，否則題幹就露出答案的第一個字 vulvar。詳解裡照樣寫出 11 Vulvar lip。


3. **頁碼互相打架（最需要人看）**：同一張母犬腹側觀＋卵巢囊縱切小圖，
   - q_ai_cl_163／164／165 說在 **Female p.63**（圖例 a–f、右上角卵巢囊縱切小圖）；
   - q_ai_cl_181／182／183／184／185／187／207／208 說在 **Female p.74**（圖例 a、c、f、i、j、o–r，標號 1–12，右上卵巢囊縱切小圖 d、e、9、10）。
   可能是講義兩頁各有一張，也可能其中一組頁碼寫錯。兩組都照原文譯。

4. **q_ai_cl_197**：題幹與出處寫「Female **p.77** 腹腔深層解剖圖標出 v. ovarica」，詳解的「注意」卻寫「講義 **p.78** 左側觀圖只標 v. ovarica」（p.78 在 q_ai_cl_196 是骨盆腔左側觀線圖）。p.77／p.78 何者為準需核對，照譯。

5. **q_ai_cl_161／193／194 vs q_ai_cl_189**：講義 p.62 標號 26 的拼法，前三題寫 **Clitoridal fossa**，q_ai_cl_189 詳解寫 **Clitoral fossa**。照各題原文保留。q_ai_cl_161 選項 C 原文是「陰蒂窩（Clitoral fossa）」，照留 Clitoral fossa。

6. **q_ai_cl_194**：詳解寫 p.64「圖例寫 C = Clitoris fossa，照片上標 CF」，圖例縮寫與照片不符是講義本身的問題，照譯。

7. **q_ai_cl_204**：詳解「它偶爾（rarely）會病理性擴大」，中文「偶爾」與括號英文 rarely 語氣不同，譯成 "occasionally (rarely)"，未統一。

8. **q_ai_cl_156**：題幹叫「深色框」，詳解第一句寫「紅框標 suburethral diverticulum」。照譯成 dark box／red box。

9. **q_ai_cl_191**：選項 B 說「精子與卵、胚胎經過這裡時會受到調控」，詳解引 Evans 只說「精子與卵」。照譯。


10. **q_ai_cl_176**：詳解引講義照片上的中文註記「卵巢系膜（背面）」「排卵窩（腹面）」。輸出不能有中文，改為 'mesovarium (dorsal surface)' 與 'ovulation fossa (ventral surface)'，並說明是 Chinese annotations。

11. **q_ai_cl_171／180**：「兔、鼠的雙子宮」譯成 "the rabbit and rat"（「鼠」未指明大鼠或小鼠，講義 p.25 原文若寫 mouse 請改）。

12. **環狀褶**：q_ai_cl_155、q_ai_cl_177 的「環狀褶」依講義 p.28 用語譯成 **annular rings**；q_ai_cl_166 選項 C 的「環狀皺襞」譯成 annular fold。

13. **卵巢固有韌帶**：依 units 主名一律用 **ovarian ligament**（q_ai_cl_165 詳解第一次出現處寫 "ovarian (proper) ligament" 以對上講義的 Proper/ovarian ligament）。q_ai_cl_186 選項為純中文，改用講義標籤原文：Ascending uterine tube／Ovarian ligament／Opening of the ovarian bursa／Uterine horn。

14. **尿道外口**：依 units 主名用 **urethral orifice**；講義標籤 Ext. urethral ostium、Urethral opening 在引用處保留原文。q_ai_cl_189 選項的「子宮外口」用 external uterine ostium（講義 Ext. uterine ostium）。

15. **q_ai_cl_169**：keyConcepts 原本就是「英文（中文）」形式，英文逐字保留、只刪中文括號。第 3 條英文 "of the opposite sex" 與中文「該性別本來應該退化的那條」說法略有出入，未改。「間質細胞／支持細胞」譯成 interstitial cells／sustentacular cells，沒有另加 Leydig／Sertoli。

16. **題首「看圖指認：」**（q_ai_cl_156、161、205、174、184、186）沒有方括號，譯成 "Figure identification:"，未改成 `[Figure]` 標籤。若其他批次統一用 `[Figure]`，這 6 題要一起改。

17. 「講義」一律譯 Handout（如 Handout Female p.38）；「Evans 解剖指引」譯 Evans' dissection guide；「下學年範圍」譯 next academic year's syllabus；「xx 單元」（ovulation-fossa、transverse-fold、endometrial-fold、caruncle）保留為 unit 名。


- q_ai_cl_160：`constrictor vulvae m.`（講義 p.62 式縮寫寫法）
- q_ai_cl_162：`excavatio vesicogenitalis`（NAV）
- q_ai_cl_188：`descending part of the uterine tube`
- q_ai_cl_195：`dorsal commissure of the vulva`

未加但請人判斷：q_ai_cl_162 學生若答人醫用語 **vesicouterine**（剛好也是 13 個字母、符合提示）要不要算對；講義與 NAV 都不是這個字，所以沒加。

## 第 6 批 審查紀錄

逐題比對 in_6／out_6 完成。正解位置、選項順序、數字、方向、否定都沒有發現錯誤；avian 2021 考古題的英文題幹、選項、keyConcepts 以程式比對確認逐字未動；沒有中文字元。驗證指令通過（ok 104）。

- q_ai_cl_198｜q｜`Figure identification: in the deep dissection…` → `[Figure] In the deep dissection…`｜「看圖指認：」統一為 `[Figure]`
- q_ai_cl_199｜clozeAcceptAdd｜`["cervical"]` → 刪除整欄｜cervical 是 8 個字母，和題幹提示「7 個字母」不符；題幹本身就有 cervical canal，收了等於題幹給答案；講義紅字原文是 annular。原本的 `clozeAccept`（含整詞 cervical rings）沒動
- q_ai_cl_210｜keyConcepts[1]｜`Homologue of the penis (female homologue of the penis); consists…` → `Female homologue of the penis; consists…`｜同一句寫兩次
- av_2021_q15｜explain｜`the cranial vena cava lies inside…` → `the cranial vena cava (the "Superior vena cava" of option B) lies inside…`｜詳解用 cranial、選項 B 是考古題原文 Superior，學生對不起來；加一個對照括號，選項本身未動。這是唯一一處加字，不要的話刪掉括號即可

- 禽類題的 oviduct（av_2021_q20、sa4、sa6）依規則保留。
- qn33／qa15 選項寫成 `Tactile (Meissner) corpuscle`、`Lamellated (Pacinian) corpuscle`：units 主名加人名，四個選項寫法一致，詳解的口訣要靠人名才看得懂。
- qa22 選項 B 用 `Sphincter pupillae`，沒有照 units 寫成 `Sphincter (constrictor) pupillae`：題幹問的就是 "constricts the pupil"，選項出現 constrictor 會洩題。
- qn5 題幹與詳解用 ventral／dorsal striatum，沒有用 units 主名 Corpus striatum：這題的詳解正在區分 striatum 與 corpus striatum。
- qe9／qe11 選項 `Rostral (superior)`、`Caudal (inferior) cerebellar peduncle` 對應原文的「吻側（上）」「尾側（下）」。
- q_ai_cl_198 選項只留圖上拉丁標籤（V. cava caudalis 等）：這題考的是圖上標籤。
- 中文口訣（qn7、qn14、qn16、qn23、qa12、qn33、qn37、qn41、qn42）只能譯意思，押韻效果沒了，內容都對。

1. **av_2021_q25**：選項 D（眼瞼邊緣有 bristle feathers）在 King & McLelland 也是成立的敘述，可能與正解 C 同時為真，詳解沒有交代 D 為何錯。詳解「上眼瞼只在睡眠時閉合」也和一般說法（睡眠時主要是下眼瞼上提）有出入。要對講義 p.71 原文。
2. **av_2021_q15**：選項 B「Superior vena cava」是人醫用語（禽類是成對的 cranial venae cavae）；選項為考古題原文未動，只在詳解加了對照括號。
3. **qa9**：選項 A 寫「腹正中裂」（ventral median fissure），詳解寫「腹正中溝頂端」（ventral median sulcus），原文前後不一致，照字面各自譯。
4. **q_ai_cl_199**：詳解寫「填 cervical rings 也算對」，但題幹提示是 1 個字、7 個字母；現有 accept 收整詞 cervical rings，單字 cervical 沒收。
5. **av_2021_q23**：題幹 kidneys (renal divisions)，詳解自己說「選項中以 6 最符合」，題意鬆散。
6. **av_2021_q20**：詳解「陰道（輸卵管）」譯成 the vagina (oviduct)，括號寫法容易被讀成同義（陰道是輸卵管的末段）。
7. **qn10、qn13**：原詳解在比較講義中文名與標準中文名（帶狀核／屏狀核、灰白節／灰結節）；全英文版只能改成一句描述，兩個中文名沒有留下。覺得沒意義可整句刪。
8. **qn27、qa10**：詳解自己註明 S2–S4、T1–L2(L3) 是人的節段，犬不同；題目照講義出。
9. **qn20**：詳解指出講義 p.77 與 p.79 的小腦腳顏色標示相反。
10. **qn16**：詳解指出講義 p.68 編號 10 誤印為 brachium of superior colliculus。
11. **qn5**：詳解指出講義把蒼白球列入背側紋狀體，與教科書定義不同。

## 第 6 批 譯者疑點

驗證指令已通過（ok 104）。avian 2021 考古題的英文題幹、選項、keyConcepts 以程式比對確認與輸入逐字相同。


1. **av_2021_q25**　選項 D「There are some bristle feathers at the margins of the lids」在禽類解剖書（King & McLelland）也是成立的敘述，可能與正解 C 同時為真；詳解沒有交代 D 為何錯。另外詳解「上眼瞼只在睡眠時閉合」與一般說法（睡眠時主要是下眼瞼上提閉眼）有出入。建議對講義 p.71 原文。
2. **av_2021_q15**　選項 B 是考古題原文「Superior vena cava」（人醫用語），詳解「前腔靜脈」我譯成 cranial vena cava，選項與詳解用字不同，學生可能對不起來。要不要在詳解補「(superior vena cava)」請人決定。
3. **qa9**　選項 A 寫「腹正中裂」（Ventral median fissure），詳解卻寫「腹正中溝頂端」；照字面譯成 ventral median sulcus，原文前後不一致。
4. **av_2021_q23**　題幹「kidneys (renal divisions)」，詳解自己說「選項中以 6 最符合」，題目本身語意鬆散，照譯。
5. **av_2021_q20**　詳解「陰道（輸卵管）」照譯成 the vagina (oviduct)；陰道其實是輸卵管的末段，括號寫法容易誤會成同義。


6. **qn10**　詳解「講義中文寫『帶狀核』，教科書多稱『屏狀核』」：輸出不能有中文，改成「The Chinese name printed in the handout for the claustrum differs from the Chinese name used in most textbooks.」兩個中文名稱本身沒有留下。
7. **qn13**　同上，「講義名詞表中文寫『灰白節』，標準譯名『灰結節』」改成描述句。若覺得這兩句在全英文版沒有意義，可以整句刪掉。
8. **口訣**（qn7、qn14、qn16、qn23、qa12、qn33、qn37、qn41、qn42）：中文順口溜只能譯意思（例：'cruciate = motor, coronal = sensory'、'L sees, M hears'、'LR6, RB6, DO4, all the rest 3'），押韻與字數效果沒了。qn16「上看下聽」譯成 'the upper (superior) one sees, the lower (inferior) one hears'，但選項依 units 用 rostral／caudal colliculus。


9. **qn5**　units 把「紋狀體」對到 Corpus striatum，但這題詳解正好在區分 striatum（尾核＋殼核）與 corpus striatum（再加蒼白球），所以題幹與詳解用 ventral／dorsal striatum，沒有用 units 主名。選項 D 依 units 主名寫 Accumbens nucleus，詳解保留講義原文 nucleus accumbens。qe5、qe15 的「紋狀體」也譯 striatum。
10. **q_ai_cl_198**　選項原為「中文（拉丁圖標）」，依規則 4 只留括號內的圖上標籤（V. cava caudalis、Ureter、Aorta abdominalis、V. ovarica），沒有換成 units 主名 ovarian vein／caudal vena cava，因為這題考的是圖上標籤。
11. **qn33、qa15**　用「Tactile (Meissner) corpuscle」「Lamellated (Pacinian) corpuscle」：units 主名加上人名，因為詳解的口訣與「Pacinain／Pacinian」拼字說明需要人名才看得懂。
12. **上／下 與 吻側／尾側**：選項依 units 主名用 rostral／caudal（colliculus、cerebellar peduncle）；原文明寫「下丘」「下小腦腳」「下橄欖核」或引講義英文的地方保留 inferior／superior（qn2、qn14、qe8、qe9、qe11、qn20）。qe9、qe11 選項原文有「吻側（上）」「尾側（下）」，譯成 Rostral (superior)／Caudal (inferior) cerebellar peduncle。
13. **qn2、qe8**　「下橄欖核」譯 inferior olivary nucleus（units 主名是 Olivary nucleus，但原文指明 inferior，講義英文也是 inferior olivary nucleus）。
14. **qe14**　「基底核（Meynert）」譯 Basal nucleus (Meynert)；qe5 的「基底核間接路徑」譯 basal nuclei，兩者不同構造。
15. **舌前 2/3、後 1/3**（qn35、qa13、qa14）譯成 rostral 2/3、caudal 1/3。
16. **qa24**　題幹「鐙骨底板」譯 footplate of the stapes，詳解「基底部」譯 base。
17. **q_ai_cl_210**　題幹「陰蒂（Clitoris）」翻譯後前後相同，併成「The clitoris」。「完整解析」譯 Full explanation。


18. **q_ai_cl_199**　加了 `clozeAcceptAdd: ["cervical"]`。理由：詳解明寫「填 cervical rings 也算對」，現有 clozeAccept 只收整詞 "cervical rings"，學生若只填空格那一個字 cervical 會被判錯。但題幹提示是「7 個字母」，cervical 是 8 個字母，要不要收請人決定；不要就刪掉這一欄。

