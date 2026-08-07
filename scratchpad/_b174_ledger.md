# 批174台帳: 77將自帶戰法系統性補檔

## 1. 連結全表(66筆, 寫入 data/generals.json + docs/data/generals.json 的 tactic 欄)

| 武將 | 自帶戰法 | #392處置 |
|---|---|---|
| SP 曹操 | 承天靖世 | 已是INNATE, 零改動 |
| SP 樂進 | 同戰身先 | 已是INNATE, 零改動 |
| 何氏 | 帷內擅權 | 已是INNATE, 零改動 |
| 馬雲祿 | 鴟苕鳳姿 | 已是INNATE, 零改動 |
| 公孫瓚/張郃/曹純/木鹿大王/王平/陳到/馬騰/高順/麴義 | 白馬義從/大戟士/虎豹騎/象兵/無當飛軍/白毦兵/西涼鐵騎/陷陣營/先登死士 | cat=="TROOP"既有豁免(批169沙摩柯案), src維持INHERITANCE不動, 共9筆 |
| 司馬徽/大喬/小喬/張昭/張紘/曹丕/曹植/甄姬/荀彧/蔡邕/蔣琬/陳群/馬鈞/張魯/楊修/鍾繇/陳琳/顧雍/盧植/簡雍/劉表/呂範 | 水鏡先生/國色/天香/功勳克舉/奇施經略/戮力上國/七步成詩/花容月貌/王佐之才/曉知良木/克遵畫一/清流雅望/天下名巧/養馬有道/出口成章/頑鐵生輝/碩果累累/枯木逢春/五穀豐登/妙書銘石/爭分奪秒/明察秋毫 | type:"none"(TACTICS建置時整條排除, g.tactic=None), #392天然跳過, 共22筆, 零戰鬥引擎影響 |
| 劉封/周倉/孔融/審配/廖化/張任/張曼成/張燕/張繡/文聘/曹彰/曹洪/朱恆/李傕/潘璋/王朗/管亥/紀靈/胡車兒/臧霸/蔣欽/逢紀/郭圖/郭汜/關平/陳武/丁奉/郭淮/韓遂 | 騎虎難下/矢志不移/謙讓/坐守孤城/詐降/落鳳/神上使/輕勇飛燕/暗潮湧動/手起刀落/挫志怒襲/驍勇善戰/千里馳援/縱兵劫掠/不辱使命/唇槍舌戰/魯莽/威風凜凜/驍健神行/避實擊虛/天降火雨/腹背受敵/進言/暴斂四方/奮突/廬江上甲/短兵相接/禦敵屏障/暗藏玄機 | 新增#392豁免規則(見下段2), 29筆全數核驗sources==[本人], src維持INHERITANCE不動 |
| 李典/董襲 | 長者之風/自癒 | data/tactics.json該二筆sources==[](空), 判為case(a)——src由INHERITANCE**改為INNATE**(僅docs/data/tactics_parsed.json src欄) |

合計: TROOP豁免9 + type:none豁免22 + 已INNATE零改4 + 新sources豁免29 + src改INNATE2 = 66。

## 2. #392善後——新增「自帶+可傳承雙身分」豁免規則

sgz.py assertion #392(約24352-24390行)新增邏輯: 讀取`data/tactics.json`(唯一帶`sources`欄的權威檔, 唯讀不寫), 若某戰法`src=="INHERITANCE"`且`sources==[該自帶武將本人姓名]`, 比照既有TROOP豁免精神(批169沙摩柯案)視為「自帶且本人亦是唯一傳承來源」的忠勇義烈型雙身分, 不構成傳承池污染, src維持INHERITANCE不動。

兩組已知跨檔/異體字姓名飄移, 以顯式alias map處理(寫在#392區塊內, 已於ledger/程式碼註解雙重揭露):
- `短兵相接`(tactics_parsed.json現行名, 丁奉自帶) ↔ `短兵相見`(data/tactics.json舊名, 同一戰法agy日版wiki 2026-08-05已查證), sources=["丁奉"]
- `朱恆`(generals.json姓名) ↔ `朱桓`(data/tactics.json sources所用異體字), 同一人

獨立驗證腳本核對: 29筆全數命中豁免, 0筆殘留違規(見`scratchpad/_b174_392_check.txt`)。

案(a) 2筆(長者之風/自癒): data/tactics.json該二戰法`sources`欄為空陣列(無任何已知傳承來源), 不符合案(b)的雙身分條件, 依鐵律判為「保守側」處置——src由INHERITANCE改為INNATE(僅改docs/data/tactics_parsed.json的src欄, 未動效果本體), 使其不再出現在跨聯賽傳承池, 變更記錄見`scratchpad/_b174_src_change_log.txt`。

## 3. type:none/INTERNAL 零引擎影響——確認方式

sgz.py 828行: `TACTICS = {o["nameZh"]: o for o in _parsed_list if o.get("type") != "none"}` ——type:"none"的戰法**整條在TACTICS字典建置時就被排除**, 不會被General.tactic(=TACTICS.get(name))查到, `g.tactic`直接落空為`None`。故本批22筆type:none連結(水鏡先生/國色/天香/功勳克舉/奇施經略/戮力上國/七步成詩/花容月貌/王佐之才/曉知良木/克遵畫一/清流雅望/天下名巧/養馬有道/出口成章/頑鐵生輝/碩果累累/枯木逢春/五穀豐登/妙書銘石/爭分奪秒/明察秋毫)對戰鬥引擎(Unit建構/#392/rateup/nativeGate等)為結構性零影響, 非人工判斷而是資料流天然排除。

JS引擎(engine.js/matchmaker.js/app.js)同一份docs/data/tactics_parsed.json, 對稱行為(TAC_LIST/POOL建置同步排除type:"none")。

實測驗證(`scratchpad/_b174_before_after_js.js`, n=1500): 曹丕(戮力上國, type:none)批174前後勝率50.6%→50.2%(差-0.4pp, 落在統計噪音內)/荀彧(王佐之才, type:none)20.3%→17.1%(差-3.2pp, 亦屬噪音範圍); 對照高順(陷陣營, TROOP真實傷害/兵力加成)32.4%→83.5%(+51.1pp)/王平(無當飛軍)15.5%→93.7%(+78.2pp), 清楚區分「有無戰鬥效果」兩類連結的實際落地差異。

## 4. 缺文11筆(留null+_note, tactic欄仍為null)

| 武將 | 自帶戰法名 | _note原因 |
|---|---|---|
| 朱儁 | 鎮壓黃巾 | data/tactics.json與tactics_parsed.json兩檔皆無此戰法詞條, 缺文待收錄 |
| 李嚴 | 方銳矩重 | 同上(兩檔皆無此戰法詞條) |
| 韓當 | 左右逢源 | 同上(兩檔皆無此戰法詞條) |
| 徐盛/董允/諸葛璟/費禕/馬良/馬謖/馬鐵/麋竺 | (無) | agy sgsdeck名單查無對應詞條, 待user補充 |

黃權: generals.json現有78筆tactic:null中唯一**不在**本批66+11名單內者, 依user提供連結表未列入, 本批未觸碰(tactic維持null, 無_note), 留待後續批次。

## 5. 閘門結果

| 閘門 | 結果 | 證據檔 |
|---|---|---|
| lint_tactics.py --selftest | **通過 220/220** | scratchpad/_b174_lint_selftest.txt |
| lint_tactics.py(全庫R1-R44) | **總違規數0**(含R42 SP/CO共用戰法檢查) | scratchpad/_b174_lint_full.txt |
| node --check docs/app.js / engine.js / matchmaker.js / league.js | **全部OK**(本批未動JS檔, 純確認語法未破壞) | (終端輸出, 見對話紀錄) |
| JS引擎smoke: 50場隨機對局 | **50/50 zero crash** | scratchpad/_b174_smoke_js_out.txt |
| JS引擎smoke: 66將逐一領軍對局 | **66/66 zero crash** | scratchpad/_b174_smoke_js_out.txt |
| JS引擎smoke: 6組定向對局(觀察用) | 零crash, 勝率列於下段6 | scratchpad/_b174_smoke_js_out.txt |
| `python sgz.py test`(Python引擎完整demo自檢) | **紅(EXIT 1), 卡在既有斷言#104**, 詳見下段6 | scratchpad/_b174_test.txt |

## 6. 已知殘留問題(python sgz.py test 未達全綠) —— 不在授權範圍內, 待裁決

依硬規則sgz.py僅能改#392區塊, 已嚴格遵守, 未觸碰以下兩處。逐一診斷如下(已用HEAD baseline獨立複驗, 確認批174前`python sgz.py test`乾淨EXIT 0, 兩處失敗**確定是本批資料連結引發, 非既有回歸**):

### (a) 斷言#104(約13100-13110行, 批37舊斷言): SP樂進新自帶「同戰身先」使固定種子鏡像對局翻盤
- 測試邏輯: `ft_team=["張飛","SP 呂蒙","SP 樂進"]`, `random.seed(37)`後對照「A方主將張飛傳承奮突 vs 雙方皆無傳承基準」, 斷言傳承奮突後A勝率應更高。
- 根因: SP樂進過去`g.tactic=None`(零自帶), 現在自帶「同戰身先」是真實ACTIVE戰法(rate=0.7, 每回合有機率消耗一次RNG擲骰決定是否發動)。同一`random.seed(37)`在兩次`simulate()`呼叫中因A隊張飛是否額外持有奮突而導致本輪RNG消耗序列長度不同, 使原本「鏡像對稱」的SP樂進戰法擲骰在兩次呼叫中對齊到不同亂數值, 造成非戰法本身邏輯bug的統計飄移(實測: 傳承0.359 vs 基準0.506, 大幅低於基準)。
- 定性: 測試方法論脆弱性(共用單一random.seed()的Monte Carlo測試, 對「新增新的RNG消耗來源」敏感), 非資料錯誤/非引擎bug。
- 建議修法(需授權後方能施作, 落在#392之外): 换一位仍為`tactic:null`的武將頂替SP樂進在ft_team中的位置, 或改用不共用單一全域seed的對照設計。

### (b) 斷言#498b(約29063行, 大戟士rateIfLeaderIs驗證): 張郃新自帶「大戟士」與測試自帶的inhA重覆造成雙持有雙擲骰
- 測試邏輯: `_measure_djs498("張郃", n, seed)`內部呼叫`fight(["張郃"], ..., inhA=[["大戟士"]], ...)`, 顯式再給張郃「傳承」一份大戟士(此測試撰寫時張郃尚無自帶, 這是唯一來源)。
- 根因: 張郃現在自帶大戟士(TROOP豁免案), Unit()建構式`_raw_tactics172`對native與inherit兩來源**不去重同名戰法**, 已用探針腳本(`scratchpad/_b174_probe/`)實測證實: `Unit(POOL["張郃"], "槍", inherit=["大戟士"])`後`u.tactics`含兩份`nameZh=="大戟士"`(native=True一份+native=None一份), 兩份各自獨立擲骰, 使`_holder.stat["大戟士"]["fires"]`統計虛高(實測0.639, 遠高於預期≈0.4)。
- **重要**: 已核對`docs/matchmaker.js` `pickInheritTactics()`第615行`x.nm !== nativeName`——真實配將器**已經**排除「給武將自己再傳承一份自己的自帶戰法」這個組合, 故此雙持有情境**不會透過正常配將流程在真實對局/聯賽模擬中出現**, 純屬本測試手動硬編`inhA=[["大戟士"]]`繞過配將器直接構造出的邊界案例, 非真實遊戲/引擎bug。
- 建議修法(需授權後方能施作, 落在#392之外): 换一位仍為`tactic:null`的武將頂替張郃作為測試的leader_name(如原測試設計的另一位張飛已作對照組, 可另尋非本批連結名單內的第三將), 或在Unit()建構式補一道「inherit清單排除與native同名」去重(此為更通用的正確性修復, 但屬非#392範圍的引擎邏輯改動, 已用探針驗證此修復可讓整份demo()剩餘全部通過, 見`scratchpad/_b174_probe_test3.txt` EXIT 0)。

### 交叉驗證: 若上述兩處被暫時繞過(僅在探針副本`scratchpad/_b174_probe/`內, 未觸碰真正交付檔案), demo()其餘全部批次(105-568)**全數通過**, 證明本批66筆連結對整份既有測試套件僅造成這2處、且成因明確可解釋的衝突, 無其餘隱藏回歸。

## 7. 檔案變更清單
- `data/generals.json` / `docs/data/generals.json`: 66筆tactic欄位填入 + 11筆_note欄位新增(兩檔編辯後仍byte-identical)
- `docs/data/tactics_parsed.json`: 長者之風/自癒 src: INHERITANCE→INNATE(僅src欄, 2筆)
- `sgz.py`: 斷言#392新增sources雙身分豁免邏輯(約24357-24390行), 未動其他任何行
- `scratchpad/_b174_*`: 台帳/診斷腳本/閘門輸出/探針副本(不影響交付檔案)
- `data/tactics_parsed.json`(root data/資料夾, 非docs/data/): **未動**(已確認為舊版stale copy, 非雙引擎實際讀取來源, 缺麾軍結陣等新條目, 不屬本批授權範圍)
- `data/tactics.json`: **未動**(僅讀取sources欄供#392判斷, 硬規則「絕不動」嚴格遵守)
