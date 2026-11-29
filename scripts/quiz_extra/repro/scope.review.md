# 範圍調整審查（r08、r09 血管題 → 指認／位置題）

依據：講義 Male p.1 寫明「angiology, lymphatic system & nervous system — Next year」。血管（含淋巴）題保留 id、降為圖上指認或位置題，加 `"scope": "next-year"`。圖上標籤已對照 `repro/images/male/` 的 p.71、p.72、p.75、p.76、p.77 圖確認；`node tests/quiz_extra.test.mjs` 全部通過（11 檔、105 題）。

| id | 原本考什麼 | 改成什麼 | 依據頁碼 |
|---|---|---|---|
| q_ai_cl_071 | 包皮內襯在穹窿折返 | 未改（非血管） | — |
| q_ai_cl_072 | 露出龜頭與尿道外口 | 未改（非血管） | — |
| q_ai_cl_073 | 陰莖骨在交配的角色 | 未改（非血管） | — |
| q_ai_cl_074 | 龜頭長部靜脈血第一站流入龜頭球（靜脈回流去向）｜邊界：units 首位是 pars-longa-glandis，但題目考的是靜脈回流 | 看圖指認 p.76 上圖，target deep-veins-of-glans-penis；units 改為 deep-veins-of-glans-penis 為主 | Male p.75、p.76 |
| q_ai_cl_075 | pars longa glandis 填空 | 未改（非血管） | — |
| q_ai_cl_076 | 龜頭淺靜脈英文填空（位置提示） | 保留填空；詳解刪去往外陰部靜脈的回流路徑 | Male p.75、p.76 |
| q_ai_cl_077 | 簡答：包皮兩個動脈來源的起源（內陰部→陰莖動脈→背動脈；股深動脈→陰部腹壁幹） | 簡答改為位置描述：包皮支在龜頭球區離開陰莖；外陰部動靜脈從腹股溝穿出、經淺腹股溝淋巴結旁、到包皮頭側 | Male p.72、p.75 |
| q_ai_cl_078 | 深支與哪條動脈吻合（陰莖球動脈） | 位置單選：深支在龜頭處貼著尿道海綿體走（答 B） | Male p.75、p.76 |
| q_ai_cl_079 | 看圖指認淺支（已是指認題） | 保留；詳解精簡 | Male p.75、p.76 |
| q_ai_cl_080 | 包皮淋巴第一站（淋巴引流）｜邊界：units 首位是 prepuce，但 p.1 把淋巴系統列為下學年 | 看圖指認 p.72，target superficial-inguinal-lymph-node | Male p.1、p.72 |
| q_ai_cl_081 | 坐骨尿道肌纖維環圍住陰莖背靜脈共同幹及作用 | 看圖指認 p.75，target dorsal-artery-and-vein-of-penis；units 拿掉 ischiourethralis-muscle | Male p.72、p.75、p.76 |
| q_ai_cl_082 | 腹股溝管內與精索同行的血管與神經 | 保留位置題；選項只留血管（神經也屬下學年）；詳解刪起源細節 | Male p.72；Guide 8th p.151、p.154 |
| q_ai_cl_083 | 陰莖深靜脈填空（題幹含與陰莖球靜脈會合、再匯入大靜脈） | 保留填空；題幹改為 p.72 標籤位置（Artery of bulb 正上方、從陰莖腳出來） | Male p.72、p.75、p.77 |
| q_ai_cl_084 | 腹側會陰動脈填空（題幹含分出尾直腸、陰囊背側動脈） | 保留填空；題幹改為 p.71 標籤位置與分布區域 | Male p.71、p.72、p.75 |
| q_ai_cl_085 | Urethral 與 Urethral branch 的起源 | 位置單選：Urethral 在陰莖球頭側（坐骨弓處），Urethral branch 在前列腺旁（答 D） | Male p.71、p.72 |
| q_ai_cl_086 | 內陰部靜脈走行與注入內髂靜脈 | 位置單選：骨盆後部側壁、沿坐骨棘往坐骨弓、與同名動脈並行（答 B） | Male p.72、p.75、p.77 |
| q_ai_cl_087 | 輸精管動脈起源的物種差異 | 看圖指認 p.71，target artery-of-ductus-deferens | Male p.71 |
| q_ai_cl_088 | 公、母犬尾膀胱動脈各由哪條動脈分出 | 看圖指認 p.71，target caudal-vesical-artery | Male p.71 |
| q_ai_cl_089 | 看圖指認陰莖背動脈（已是指認題） | 保留；詳解刪分支順序 | Male p.71、p.72、p.75 |
| q_ai_cl_090 | 簡答：頭膀胱動脈起源、臍動脈胚胎殘跡、分布 | 改為看圖指認單選 p.71，target cranial-vesical-artery | Male p.71 |

## 待協調者決定
- 074、080 的 units 首位不是血管，是依題目內容判為脈管題（靜脈回流、淋巴引流）。若只想照「主單元」判斷，可依上表的原本題意還原。
- p.71 現在有 4 題指認（087、088、089、090），加上 r10 的 092 也在 p.71，同一張圖的題目偏多。
- r02、r03 的睪丸血管題屬陰囊體溫調節，依指示未改。r01–r07 其他題沒有檢查是否涉及神經／淋巴。
- p.76 圖 A（dog_bg_vasc_a_p76）的標記：`artery-of-the-bulbus-glandis` 框住的其實是「…and artery of bulbus penis」那行，`vein-of-the-penis` 框住整個 Right dorsal artery and vein of penis 標籤，標記名稱可能要修正（未改，這次也沒用這張圖出指認題）。
