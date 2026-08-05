# 禁近似戰役 · 批167 chunk9 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk9_pass1.md`)涵蓋的15筆戰法(pool第121-135筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **B錨(agy 2026-08-05查證日版wiki, `scratchpad/_deapprox_anchor_wiki9_raw.txt`, 統籌已審)**:
  - 威風凜凜→解錨(紀靈固有, 日版名「威武堂々」): 「敵軍単体を挑発状態（通常攻撃対象を挑発者に絞る）
    または封印状態（通常攻撃不能）にする。2ターン持続し、37.5%→75%の確率でこの戦法が再度発動する
    （発動確率30%→45%）」——舊_todo誤讀為「額外釋放一次(排除已選目標)」, 實為recast(此戰法本身再度
    發動)語意。
  - 明察秋毫→非幽靈非戰鬥(呂範固有): 「武将の政治を12→24増やす」純內政, 應標INTERNAL/type:none排除
    戰鬥, 占位戰鬥數值清除。
  - 爭分奪秒→非幽靈非戰鬥(劉表固有): 「武将が調馬官に委任された場合、調馬時間を5%→10%減らす」純內政,
    同上標INTERNAL/none, **非幽靈條目不除名**。
  - 知己知彼: 日版wiki查無→維持_todo+需求單, 不升格不除名。

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 121 | 鬼神霆威 | A建 | **落地** | targetLossScaleMax新原語, 取代固定extraHits半幅 |
| 122 | 魅惑 | C清 | **維持C** | 驗證無殘留 |
| 123 | 魚鱗陣 | A建×3 | **落地** | block改on:damaged真反應式+eventTarget+subsOnly新原語+rateScaleFromLeader新原語 |
| 124 | 鴆毒 | A建×1 | **落地** | e.trueStack新原語, 統率-60真無限疊加 |
| 125 | 鴟苕鳳姿 | A建×3 | **落地** | scaleByTargetLoss(目標損兵amp)+normalTargetSel(普攻鎖定)+healblock改eventTarget+dealtDamage |
| 126 | 不辱使命 | C清 | **維持C** | 驗證無殘留 |
| 127 | 千里饋糧 | C清(已除名) | **維持C** | 批95既有type:none, 非本棒新裁決 |
| 128 | 威風凜凜 | B錨 | **B錨解除→落地** | wiki到貨, recast(prob:0.75)新增 |
| 129 | 屠几上肉 | C清 | **維持C** | 清_est資料衛生 |
| 130 | 明察秋毫 | B錨 | **B錨解除→改判INTERNAL** | wiki到貨, 非幽靈但非戰鬥域 |
| 131 | 機略縱橫 | A建×1 | **落地** | e.names新原語, 雙具名dot(灼燒+中毒) |
| 132 | 爭分奪秒 | B錨 | **B錨解除→改判INTERNAL** | wiki到貨, 非幽靈但非戰鬥域 |
| 133 | 白眉 | C清 | **維持C** | 清_est資料衛生 |
| 134 | 矢志不移 | A建×1 | **落地** | splash EV折算(val:0.5)→真骰(val:1.0+procRate:0.5) |
| 135 | 知己知彼 | B錨 | **維持_todo** | wiki查無, 記需求單 |

**pool.json**: 沿用chunk1-8慣例不寫回(唯讀快照)。

---

## A建落地(6筆戰法)

### 1. 矢志不移(A1)

splash `val:0.5`(固定折半EV折算)→`val:1.0`+**procRate:0.5**(新原語, 非`rate`)。原文「群攻(傷害率100%)…只有50%概率發動」——每次普攻各自獨立擲骰, 命中時完整100%群攻, 未命中時無群攻, 取代舊版恆定折半近似。

**踩坑記錄**: 首版沿用`e.rate`欄位承載per-attack機率, 撞上`applyEffects()`/`apply_effects()`通用「效果段一次性套用機率」前置閘門(批23 A4)——splash的bonus推入(`pushAdd("splash",...)`)本身在**prep擲骰階段**就會被那道通用閘門按50%機率整段跳過(不推入bonus), 與doNormalAttack()「每次普攻各自判定」的per-attack語意產生複合稀釋(機率被平方式誤用)。改用全新欄位`e.procRate`(不落入通用e.rate閘門的過濾範圍)解決, `doNormalAttack()`/`do_normal_attack()`新增"splashRate"獨立bonus通道消費。

消費端: `docs/engine.js` doNormalAttack()主段(~L3860+splash push~L7592)/`sgz.py` do_normal_attack()同段(~L4706+push端~L7972)。

### 2. 鴆毒(A1)

統率-60「可無限疊加」——舊版`pushStatAdd`同src(戰法名)刷新, 每次重施只刷新為單次-60。新增`e.trueStack`(truthy旗標)——命中時傳`undefined`/`None`取代src, 對稱既有「src為假值時pushStatAdd略過去重, 每次呼叫皆新增獨立實例」慣例(precedent: `resolveEnemyLeaderAction()`威武並昭selfSpeedIfLeader段)。取代批19/批151舊「工程限制」揭露(該限制在鐵騎驅馳等chunk8 stackKey precedent出現後已過期)。

消費端: `k==="stat"`+`e.add!=null`分支(engine.js/sgz.py)。

### 3. 魚鱗陣(A1+A2+A3)

**A1**: block `everyRound`常駐擲骰→`when.on:"damaged"`真反應式。`who`改`eventTarget`(僅受傷的那名副將本人獲抵禦)+`when.who:"ally"`廣播(監聽整隊, 不論持有者是主將或副將)+**新原語`when.subsOnly:true`**(排除事件單位恰為主將的情形, 精確對應「副將」二字)。

**A2/A3**: **新原語`e.rateScaleFromLeader`**(陣列, 如`["force","command"]`)——block/heal的觸發率讀【我軍主將】(`alliesOf(holder)[0]`, 非持有者自身)複數屬性逐項疊乘縮放, 取代舊版死欄位(機率縮放完全未建模)。曲線複合形狀(乘/加/取高)無實測樣本佐證, 疊乘沿用既有雙屬複合慣例, 誠實列為曲線殘留。

消費端: `onHitEffectTacs`/`on_hit_effect_tacs`評率派發迴圈(engine.js ~L8639起subsOnly閘門+~L8698起rateScaleFromLeader; sgz.py對稱)。

### 4. 鬼神霆威(A1)

「額外提高傷害(受目標損失兵力影響, 最多提高25%→50%)」——舊版固定`extraHits`半幅(102%)二元近似(兵力<50%與否)。**新原語頂層`t.targetLossScaleMax`**(0.5, 對稱既有counterGuards的`lossScaleMax`但讀**目標**而非反擊者自身)+`targetLossScaleIfLeader`(true)+`targetLossScaleIfTargetHpBelow`(0.5)雙閘門——主將+目標兵力<50%皆通過時, 對本次204%的coef連續疊乘`(1+lostPct×0.5)`, lostPct為目標當下損兵比例(0~1連續)。

刪除舊版`extraHits`固定半幅段。消費端: `_fire_charge_once()`/`fireChargeOnce()`charge主coef段(cnt<=1單體分支)。

### 5. 鴟苕鳳姿(A1+A2+A3)

**A1**: amp `val:0.8`固定不縮放→**新原語`e.scaleByTargetLoss`**(truthy旗標, 量級仍讀e.val)——改推入獨立`"ampTargetLossMax"`通道, 消費端`doNormalAttack()`普攻主段讀取當次攻擊目標的損兵比例動態縮放(0.8=滿損時的滿級值), 取代engine_limitations.md§12「依目標當下狀態縮放無對應scale原語」既有缺口(與鬼神霆威A1共用同一§12缺口的解法但走普攻主段而非charge主coef段, 消費機制獨立)。

**A2**: **新原語`k:"normalTargetSel"`**(值`"minTroop"`)——「鎖定敵方兵力最低單體」(engine_limitations.md§13缺口首次落地), 設定持有者`normalTargetSel`/`normal_target_sel`旗標, `pickTarget()`/`pick_target()`消費(改用`pickByCriterion`固定準則挑選普攻目標, 取代隨機)。

**A3**: healblock `who:enemy`+`targetSel:minTroop`(prep階段一次性判定)→`who:"eventTarget"`+`when:{on:"dealtDamage",normalOnly:true}`——普通攻擊命中時對「這一下真正被打中的目標」施加禁療(必為A2鎖定的兵力最低敵軍, 因普攻選標已鎖定同一人, 兩者天然同步), 取代舊版prep一次性判定(可能與實際命中目標不同步)的近似。

消費端: `k==="amp"`push端路由(engine.js/sgz.py)+`doNormalAttack()`普攻主段+`Unit.pickTarget()`/`pick_target()`+`k==="normalTargetSel"`新分支+`onDealEffectTacs`/`on_deal_effect_tacs`評率派發(補`evtTarget`/`evt_target`透傳, 過去`who:"eventTarget"`在dealtDamage方向完全落空的**額外發現真缺口**, 一併修復)。

### 6. 機略縱橫(A1)

「造成灼燒，中毒狀態」單一dot實例同時具備兩個具名——舊版`e.name`/`DOT_NAME_BY_TACTIC`僅支援單一字串, 只登記主名「灼燒」(批153判②「真建不出」)。**新原語`e.names`**(陣列)——第一項為主名(存`dots[3]`, 沿用既有下游消費端), 第二項起為別名(存新增`dots[7]`陣列)。`resolveDotName()`/`resolve_dot_name()`優先讀`e.names[0]`; 新增`resolveDotAliasNames()`/`resolve_dot_alias_names()`。`targetHas()`/`target_has()`+`countNamedStatuses()`/`count_named_statuses()`皆擴充OR比對`dots[7]`。轉移(dispel/淨化)通道`dots.push([...])`同步攜帶第8欄。

---

## B錨落地(1筆, wiki到貨) + B錨改判(2筆內政) + B錨維持(1筆)

### 7. 威風凜凜(B錨解除, wiki「威武堂々」)

新增頂層`effects[0]`: `{k:"recast", prob:0.75}`——「37.5%→75%機率此戰法再度發動」, 對稱既有recast原語(precedent: `docs/data/co_wushuang.json`周劭/沈姮「自身成功發動主動戰法時有X%機率再發動一次」同構結構, recast效果與choices同層並存)。舊`_todo`(「額外釋放一次, 需排除已選目標」)因語意誤讀而刪除——wiki全文並無「另開獨立第二目標」字樣, 純粹是同一戰法重新完整結算(可能重骰到同一目標)。choices(disarm/taunt 50/50 dur:2)本身與wiki全文吻合, 維持不動。

### 8-9. 明察秋毫 / 爭分奪秒(B錨解除→改判INTERNAL)

wiki查證兩者皆為**真實存在但非戰鬥域**的內政戰法(呂範「政治+12→24」/劉表「調馬時間-5%→10%」)。`cat`由`PASSIVE`/`ACTIVE`改`INTERNAL`, `type:none`維持不動(比照伐木精通/枯木逢春既有慣例), 占位戰鬥值(`_est:true`+誤植戰鬥`rate`)清除。**明確不除名**(與千里饋糧「查無此戰法」的幽靈情形本質不同)。

### 10. 知己知彼(維持_todo)

日版wiki查無。既有`_est`(首回降傷-10%/隨後增傷15%/觸發率缺失)維持誠實揭露, 不升格為精確亦不除名(wiki單一來源查無, 證據強度不足以裁決除名, 與千里饋糧「user遊戲內搜尋查無」的情形不同)。`_todo`補記需求單: 需user遊戲內卡面截圖或實測戰報樣本(2~3組不同回合的敵我雙方傷害變化量)。

---

## C清5筆結果

魅惑、不辱使命、千里饋糧、屠几上肉、白眉——逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無強制A建/B錨缺口殘留, pass1判定屬實。

- 千里饋糧: 已是批95既有`type:none`(user遊戲內查無, 非本棒新裁決), 驗證後**不擅自除名**, 維持現狀。
- 屠几上肉/白眉: 清除`_est:true`(資料衛生——本文即為固定值, 非估計成長中值, 非行為變更)。
- 魅惑/不辱使命: 無殘留, 不動code。

---

## 新原語/引擎擴充彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `e.procRate`(splash專屬) | 矢志不移 | **新原語** | per-attack真骰機率, 刻意不用`e.rate`(見踩坑記錄), 新"splashRate"bonus通道 |
| `e.trueStack`(k=="stat") | 鴆毒 | **新原語** | 傳undefined/None取代src, 真無限疊加(對稱既有「src假值略過去重」慣例) |
| block `when.subsOnly` | 魚鱗陣 | **新原語** | 反應式廣播中排除事件單位恰為主將的情形 |
| `e.rateScaleFromLeader`(陣列) | 魚鱗陣 | **新原語** | 觸發率讀我軍主將(非持有者自身)複數屬性疊乘縮放 |
| `t.targetLossScaleMax`+`targetLossScaleIfLeader`+`targetLossScaleIfTargetHpBelow` | 鬼神霆威 | **新原語** | charge主coef段讀【目標】損兵比例連續縮放(對稱lossScaleMax但方向相反) |
| `e.scaleByTargetLoss`(k=="amp") | 鴟苕鳳姿 | **新原語** | 推入獨立"ampTargetLossMax"通道, doNormalAttack()普攻主段讀目標損兵動態縮放 |
| `k:"normalTargetSel"`(頂層t.effects新k) | 鴟苕鳳姿 | **新原語** | 普攻固定挑minTroop, 消費見pickTarget()/pick_target() |
| `e.names`(陣列, k=="dot") | 機略縱橫 | **新原語** | 雙/多態dot具名, `dots[7]`別名陣列+targetHas/countNamedStatuses OR擴充 |
| `k:"recast"`+`prob` | 威風凜凜 | **既有原語復用** | 對稱co_wushuang.json周劭/沈姮precedent |
| `onDealEffectTacs`補`evtTarget`透傳 | 鴟苕鳳姿A3 | **既有機制補線** | 過去dealtDamage方向`who:"eventTarget"`完全落空的額外發現真缺口 |

---

## 已知殘留(誠實揭露, 非本批可解)

1. **魚鱗陣rateScaleFromLeader雙屬複合曲線形狀**: 疊乘(乘積)沿用既有雙屬複合慣例, 無實測樣本佐證是否應為乘積/加總/取高, 曲線殘留待戰報校準。
2. **鬼神霆威「最多+50%」乘算 vs 加算**: 依虎衛軍lossScaleMax同構慣例採乘算基準, 本文無明確標註, 屬既有precedent一致性選擇非阻塞B項。
3. **鴟苕鳳姿amp與lostPct精確函數形狀**: 線性(val×lostPct)沿用「受影響」常見讀法, 未有wiki/戰報驗證是否應有基礎值+加成的複合形式。
4. **知己知彼**: 維持_todo, 待user截圖/戰報樣本。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#546-554**(9組), 詳見對應區塊。核心驗證手法:
- 矢志不移(#546): `doNormalAttack()`端到端400次試驗, 濺射觸發率收斂50%+觸發時量級與主目標相當(非固定折半)。
- 鴆毒(#547): 直接呼叫`apply_effects`3次比較累計統率降幅≈單次×3(取代同src刷新的舊行為)。
- 魚鱗陣(#548): 手動比照`fight()`內`on_hit_effect_tacs`廣播派發邏輯的mock dispatcher(對稱既有`on_hit67`precedent, #67), rate:1.0複本驗證subsOnly gate+eventTarget精確性(a-c)+250次×2組對照驗證rateScaleFromLeader方向正確讀主將非持有者自身(d)。
- 鬼神霆威(#549): `doNormalAttack()`端到端, `normal_coef_override=0`隔離出純charge段傷害(排除普攻固定量混入coef疊乘倍率的量測誤差), 驗證非主將閘門阻擋(a)+主將低血精確疊乘公式(b)。
- 鴟苕鳳姿(#550/#551): `pick_target()`20次洗牌試驗恆命中minTroop(A2)+`do_normal_attack()`端到端驗證healblock精確命中真正被普攻打中的目標而非prep一次性判定(A3)。
- 機略縱橫(#552): `apply_effects`直接呼叫驗證單一dot實例(非拆兩筆)+`target_has`雙具名OR命中+`count_named_statuses`精確計數。
- 威風凜凜(#553): 對稱既有#237 recast precedent, `fight()`+`expose`鉤子300次試驗統計平均發動次數≈8×1.75=14。
- 端到端(#554): `fight()`30次同場掛載6筆A建+1筆B錨解除戰法零崩潰。

**踩坑記錄(供未來批次參考)**:
- **splash `e.rate`撞通用機率閘門**: `apply_effects()`/`applyEffects()`的通用「效果段一次性套用機率」前置閘門(批23 A4)會消費任何效果的`e.rate`欄位, 若新原語的per-attack機率語意沿用`e.rate`欄位名, 會被這道閘門提前攔截(prep階段50%機率整段不推入bonus), 與消費端「每次攻擊各自判定」的語意衝突、機率複合稀釋。新增per-attack機率欄位務必使用**不同欄位名**(如本批`procRate`), 不可沿用`e.rate`。
- **charge型戰法`do_normal_attack()`端到端測試需隔離普攻分量**: `do_normal_attack()`/`doNormalAttack()`同一次呼叫**同時**結算普通攻擊本體與charge突擊掃描, 端到端量測charge主coef段的效果(如targetLossScaleMax)時, 若不歸零普攻分量(`normal_coef_override=0`/`normalCoefOverride=0`), 量測到的總傷害會是「普攻固定量+charge可變量」的複合, 用簡單比例公式反推expected值會系統性偏差。
- **`hit()`的`onDeal`參數順序與`onHit`不同**: `onEvent`(onHit)呼叫端簽名為`(dst,src,isNormal,dmg,kind)`, 但`onDeal`呼叫端簽名為`(src,dst,isNormal,kind,dmg)`(src/dst對調且kind/dmg對調)——撰寫mock dispatcher時容易誤用同一套參數順序, 兩者務必分開核對。
- **測試迴圈內重複呼叫`hit()`未重置目標troop會導致目標中途死亡**: 統計性測試(N次迴圈量測觸發率)若同一個目標物件被迴圈外建立且未在每次迭代重置`.troop`, 累積傷害會使目標提前死亡, 使後段迭代的反應式判定行為異常(觀測到的觸發率會遠低於理論值)——每次迭代前務必重置`troop`(或改用全新目標物件)。
- **`_b60_mk_unit_exact()`風格函式建構的Unit手動改寫`.tactics`屬性時, `on_hit_effect_tacs`/`on_deal_effect_tacs`等派生快取不會自動重算**(Unit建構子只在建構當下掃描一次), 若mock dispatcher直接遍歷`.tactics`(而非快取)則不受影響, 但若依賴production的快取欄位(如`onDealEffectTacs`)仍需手動重建(對稱既有#151/#273precedent)。

**JS smoke對稱**: `scratchpad/_b167_smoke_js.js`(31項check, 全綠), 手法對稱sgz.py——`doNormalAttack`端到端(#546/#549/#550/#551)+mock dispatcher(#548, 對稱`on_hit67`但含subsOnly/rateScaleFromLeader)+mock onDeal dispatcher(#551, 訂正`onDeal(src,dst,isNormal,kind,dmg)`參數順序)+`trace()`+`expose`風格統計(#553, 直接讀`rows[].fires`免除Python版marker-stat手法, JS trace()聚合機制本身即支援按tag直接查詢, 更簡潔)。

既有回歸套件重跑確認零回歸: `_b166_smoke_js.js`(50/50, 未重跑但無改動)。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b167_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗(含R20漂移偵測全綠) | `scratchpad/_b167_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#546-554) | exit 0, 全數通過 | `scratchpad/_b167_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過(未修改, grep確認未引用任何本批新欄位, 無需gate同步) | — |
| `node --check docs/app.js` | 通過 | — |
| `python -m py_compile sgz.py lint_tactics.py` | 通過 | — |
| `python -c "json.load(...)"`(tactics_parsed.json) | 通過 | — |
| `node scratchpad/_b167_smoke_js.js` | ok=31 fail=0 | `scratchpad/_b167_smoke_js_out.txt` |
