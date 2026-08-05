# 禁近似戰役 · 批163 chunk5 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk5_pass1.md`)涵蓋的15筆戰法(pool第61-75筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **B錨wiki**: agy 2026-08-05查證(`scratchpad/_deapprox_anchor_wiki5_raw.txt`), 統籌審閱後轉交裁決(見下方逐筆說明)

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 61 | 水淹七軍 | A建×1 | **落地** | stack.per=0+amp nMax:3 |
| 62 | 江天長焰 | B錨(5層再發) | **維持_todo, 兩版本衝突** | 見下方B錨說明 |
| 63 | 決水潰城 | A建×1 | **落地** | 新原語destroyEquip |
| 64 | 淑懿之德 | A建×2 | **落地** | multPerBuffType(A1)+coefPerBuffType(A2) |
| 65 | 深藏若虛 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 66 | 溯江搖櫓 | A建×2(可選) | **否決** | 見下方否決說明 |
| 67 | 潛龍陣 | A建×1+B錨 | **A1落地, A2維持_todo** | treatAsLeaderForEffects |
| 68 | 火神英風 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 69 | 無當飛軍 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 70 | 燕人咆哮 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 71 | 獅子奮迅 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 72 | 疾風驟雨 | A建×1(P0) | **落地** | 新原語hitCoefs |
| 73 | 白毦兵 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 74 | 白馬義從 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 75 | 監統震軍 | A建×3 | **落地** | A1延長排除混亂/A2 mostDebuffs/A3 elseHeal |

**pool.json**: 沿用chunk1-4慣例不寫回(唯讀快照)。

---

## A建落地(7筆戰法, 共9個子工單)

### 1. 水淹七軍(A1)

原文「使敵軍群體受到兵刃傷害提升10%→20%」——舊版effects[2]的`stack`段(who:self, per:0.1)把這句話錯誤地重複建模成施法者自身phys輸出額外+10%/層(至多+30%)，與effects[1]的`amp`段(who:enemy, val:0.2)語意雙載且對象相反(amp才是原文真正指涉的「敵軍受到傷害」，stack卻加在「施法者輸出」上)。

**落地**：stack段`per`改為0(純計數器，保留`stackPer:"cast"`供`ifCasterStackAtLeast`等次數門檻讀取)；amp段補`nMax:3`對齊原文「敵軍群體（2-3人）」。零新原語，資料層修正。

### 2. 疾風驟雨(A1, P0優先)

原文「傷害率39%→78%，每次提升6%」——舊版`coef:0.84`是三/四次均值EV折算(78/84/90之均)，明確違反禁近似令。

**新原語`t0.hitCoefs`(陣列)**：4擊分別78%/84%/90%/96%，供hitsRepeat迴圈第i次讀`hitCoefs[i]`(超出陣列長度時取最後一格，供n:3/nMax:4隨機次數相容)。頂層`coef`改為0.78(首擊值，僅作真值閘門，實際傷害完全由hitCoefs決定)。雙引擎`fireTacticExec()`/`_fire_tactic_exec()`hitsRepeat迴圈內新增`_coefForHit163`/`_coef_for_hit163`計算式。

### 3. 淑懿之德(A1+A2)

**A1**：原文「我軍主將每擁有1種功能性狀態，使其智力、統率提升1.5%→3%」——批126曾提出`multPerBuffType`欄位名但兩引擎皆未真正落地(sgz.py舊分支`"count_active_buff_types" in dir()`恆假，engine.js完全無此分支)。舊版用`alwaysOn:true`+固定`mult:1.03`近似(僅N=1情形)。

**落地**：新增`e.multPerBuffType({types,per,maxCount})`真消費端(k=="stat"族)，types沿用引擎既有`countActiveBuffTypes()`9家族。N需逐回合動態重算——改`everyRound:true`+`e.when:{from:1}`(**不可用空物件`{}`**：sgz.py的`hw = e.get("when") or t.get("when")`對Python而言空dict falsy會被or運算子跳過，錯誤回退吃到`t.when:{from:3}`；engine.js的`e.when || t.when`因JS空物件truthy則行為正確——雙引擎不對稱陷阱，改用`{from:1}`在兩引擎下皆truthy且round>=1恆成立，等效「無條件」)+`rate:1`(效果自身不應繼承`t.rate:0.5`謀傷段機率)。移除`scaleAtPrep`(改live評估)。

**A2**：原文「傷害率12.5%→25%×功能性增益狀態數」——舊版coef恆為靜態0.25(僅N=1)。新增頂層`t0.coefPerBuffType({types,per})`，接線於`fireTacticExec()`/`_fire_tactic_exec()`main coef段`coefEff`計算式，優先權低於coefWhenLeader/coefLeader。N=0時coef=0。

### 4. 決水潰城(A1)——全庫「破壞(禁用裝備)」零原語缺口首例

原文「造成破壞（禁用裝備）狀態」——全庫掃描發現此缺口非本戰法獨有(萬軍奪帥同缺口，見下方"連帶發現"段)。

**新原語`k:"destroyEquip"`**：`u.equipDisabledDur`(逐回合遞減)>0時，`Unit.suppressed()`對`flags.fromEquip`標記的stat(add/mult)/amp/mitig/critUp/critDmgUp條目視為抑制。

**踩坑記錄(重要，供未來同類工作參考)**：最初設計用`src`比對`u.eqNames`(裝備名稱集合)判斷來源，**完全不work**——`applyEffects()`頂端`src = t.get("nameZh")`，而裝備批次呼叫的合成`t`(如`pt(u.eq)`)無`nameZh`，`src`恆為`None`/`null`。改用`udFlags`單點注入機制(對稱既有`attrFlags`施放者歸因設計)：在`ud_base`/`udBase`構造處讀`e.get("_eqNm")`(effect層級，不受batch層級`t.nameZh`缺席影響)寫入`flags.fromEquip`，`suppressed()`改讀`flags.fromEquip`。已移除誤導性的`eqNames`欄位。

### 5. 監統震軍(A1+A2+A3)

**A1**：原文「混亂與偽報狀態不適用」——`extendAllyAppliedDebuff`的CTRL延長清單原含chaos，移除(偽報`fakeReportDur`本非CTRL延長清單成員，無需另外排除)。

**A2**：原文「對弱體狀態數量最多的敵軍單體造成謀略傷害」——舊版`targetSel:"mostDamaged"`(=兵力損失最多)是選標真錯，與「弱體層數/種類最多」是完全不同維度。新`targetSel:"mostDebuffs"`+新函式`countWeakStates()`/`count_weak_states()`：CTRL六態(stun/silence/disarm/chaos/taunt/fear)各>0各計1+`dots.length`逐條各計1。**已知邊界**：healblock/易傷amp/屬性下降等更廣義「弱體」定義未計入(禁近似令下先建「至少CTRL+dot」defensible最小集，符合pass1工單原話)。

**A3**：原文「若敵軍中無人處於弱體狀態，則改為治療我軍已損兵力最多的單體」——舊版完全未建模(無條件永遠打謀傷)。新頂層欄位`t.elseHeal({coef,targetSel,scale})`：`fight()`主迴圈dealtDamage戰法級dispatch在`targetSel==="mostDebuffs"`且選出目標弱體數為0時，改呼叫合成單效果heal取代hit()，兩分支互斥。

### 6. 潛龍陣(A1)——最大範圍橫切修改

原文「...且可以觸發戰法的主將效果」——過去完全未建模。

**新機制**：`fight()`建構隊伍A/B後，若隊伍持有潛龍陣，該隊index1/2(=真實主將`allies[0]`以外的兩名副將)標記`u.treatAsLeaderForEffects`/`u.treat_as_leader_for_effects = true`。新增統一判斷入口`isLeaderCtx(u,allies)`/`is_leader_ctx(u,allies)`，取代全庫**14處**「身份向」leader檢查(`e.ifLeader`/`e.rateLeader`/`e.coefLeader`/`e.valLeader`/`e.scaleIfLeader`×2處/`e.skipPrepRateLeader`/`rateStatusBonus.ifLeader`/`leaderMitig`受禪/`normalLock.ifLeader`/tactic級`t0.rateLeader`+`whenLeader`+`coefWhenLeader`共用的`isLeader`旗標)的原始`allies[0]===caster`裸比對，改用該旗標OR放行。**刻意不觸及**具名族(`e.ifLeaderIs`/`e.nIfLeaderIs`/`e.mitigPctIfLeaderIs`/`e.leaderBonus`)及`e.ifSub`/`e.scaleIfSub`(副將方向判斷維持嚴格)。零回歸：未攜帶潛龍陣的隊伍，全員旗標維持預設false。

A2(主將效果沒收+屬性5%)維持`_todo`，見下方B錨說明。

---

## A建否決(1筆戰法, 2個子工單)——第二棒否決權行使記錄

### 溯江搖櫓 A1(pass1工單: 補maxPerRound)——**否決**

pass1初判「缺『每回合最多1次』上限」。**第二棒查核後推翻**：複核`onDealEffectTacs()`/`on_deal_effect_tacs()`消費端(effects[]陣列內帶`when.on:"dealtDamage"`的效果段)發現，該路徑`const multi=!!(e.everyHit||e.maxStack); if(!multi && holder.hitFlags.has(e)) continue;`——本效果未帶`e.everyHit`/`e.maxStack`，故天然受`hitFlags`(每回合逐效果重置一次)節流成「每回合最多觸發1次」，與原文語意完全一致，非缺口。**否決不動**，不擅自加上不需要的`e.maxPerRound`欄位(加了反而是雙重節流，無實際效果差異但增加資料噪音)。

### 溯江搖櫓 A2(pass1工單: counter改隨機敵選標)——**否決**

pass1標記「可選並行」，提出兩種讀法(嚴格隨機敵單體 vs 維持counter鎖攻擊者)。第二棒複核：「受到傷害時...對敵軍單體造成...傷害」是全庫「受擊反擊」類戰法的標準措辭模板，「受到傷害」的唯一明確關聯對象就是這次造成傷害的攻擊者本人，若讀成「隨機敵方單位」則本效果在自己未被瞄準的情形下也可能打到毫不相干的第三人，與「反擊」機制的直覺相悖，且全庫未查得任何反例佐證。本批查無wiki/戰報錨點可翻案(agy本輪查證範圍為江天長焰/潛龍陣，未涵蓋本戰法)。**依現有證據權重維持counter鎖定攻擊者讀法，否決A2重建**，保留pass1標記供未來若有戰報樣本可裁決。

兩筆否決理由已詳細記入`docs/data/tactics_parsed.json`溯江搖櫓對應effects的`_note`。

---

## C清7筆結果

深藏若虛、火神英風、無當飛軍、燕人咆哮、獅子奮迅、白毦兵、白馬義從——逐筆核對`docs/data/tactics_parsed.json`現行資料，確認皆無`_todo`/`_est`殘留，pass1判定屬實(pool.json標記滯後，非code缺陷，本批不動code)。

---

## B錨2筆wiki查證結果

| 戰法 | 查什麼 | wiki結果 | 處置 |
|---|---|---|---|
| 江天長焰 | 「敵軍全體長焰每達到5層，35%機率再發動一次」精確語意 | agy日版SP周瑜頁全文查得，但**與中文本文兩版本機制完全衝突**——日版全文：每回合敵軍全體謀略被傷+2-4%(可疊加)+每回合16-32%機率(主將20-40%,敵軍每1名燃燒/水溺者+2-4%)對敵單體謀傷73-146%+主將鎖定兵力最低單體；日版通篇**無任何「5層」字樣**，且「自身回合時對隨機敵軍單體造成一次謀傷」整句在日版根本不存在，改為「每回合獨立機率觸發」。依本戰役鐵律(中文為權威)+user本批指示(「繁中真有5層字樣→兩版衝突，記_todo留user裁，只建無爭議段」)——**判定為兩版本衝突**，禁止採信日版數值/結構覆蓋中文本文。無爭議段落(每回合+1層/50%額外疊層/每層+4%易傷/自身回合100%謀傷)兩版讀法一致，維持既有實作。**維持_todo**，待user對兩版衝突下裁決 |
| 潛龍陣 | 「副將觸發主將效果」定義+「主將效果」沒收分支細節 | agy日版wiki查無——`S陣法`頁面僅列出戰法名稱及事件戰法兌換武將清單，效果原文欄位空白未填寫 | A1(副將可觸發能力本身)不受影響已落地；A2(「主將效果」判定清單+沒收範圍)因定義本身無錨可依，**維持_todo**，強化記錄核心缺口(判定清單無官方/wiki錨點、「使其失去該效果」範圍不明)，待user提供戰報樣本或明確定義後再建 |

---

## 連帶發現(誠實揭露，超出chunk5範圍未動)

**萬軍奪帥**（非chunk5範圍）與決水潰城共享同一「破壞(禁用裝備)」缺口，其舊`_todo`聲稱「引擎無禁用裝備機制」已因本批destroyEquip落地而過期。已更正該`_todo`文字避免誤導未來排查，但**未實際落地**該戰法本身的effects[]接線(超出本次chunk5範圍)，留待未來批次比照決水潰城做法補上。

---

## 新原語彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| stack.per=0(純計數器) + amp nMax:3 | 水淹七軍 | **資料修正** | 消除雙載近似 |
| `t0.hitCoefs`(陣列) | 疾風驟雨 | **新原語** | 逐hit精確係數，取代EV均值 |
| `e.multPerBuffType({types,per,maxCount})` | 淑懿之德A1 | **新原語**(取代批126死代碼) | k=="stat"族mult版addPerBuffType |
| `t0.coefPerBuffType({types,per})` | 淑懿之德A2 | **新原語** | 頂層coef×功能性狀態數 |
| `k:"destroyEquip"` + `u.equipDisabledDur` + `flags.fromEquip` | 決水潰城 | **新原語×3** | 全庫「破壞」狀態零原語缺口首例 |
| `extendAllyAppliedDebuff`排除chaos | 監統震軍A1 | **改既有** | 消費端filter |
| `targetSel:"mostDebuffs"` + `countWeakStates()` | 監統震軍A2 | **新原語** | 取代誤用mostDamaged |
| `t.elseHeal({coef,targetSel,scale})` | 監統震軍A3 | **新原語** | dealtDamage互斥治療分支 |
| `u.treatAsLeaderForEffects` + `isLeaderCtx(u,allies)` | 潛龍陣A1 | **新原語×2** | 橫切14處既有leader檢查統一入口 |

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#510-515**(6組，對應7筆A建戰法)：

- **#510 水淹七軍**：amp n=2/nMax=3 + stack.per=0 + 3次施放stack.n=3 + 疊層不再雙載自身phys輸出
- **#511 疾風驟雨**：hitCoefs資料層確認 + 400次試驗端到端`damage()`monkeypatch spy技術捕獲多個activation window，驗證逐hit嚴格遞增(非均值攤平)
- **#512 淑懿之德**：N=0時屬性零加成 + N=2種功能性狀態後智力動態提升 + `count_active_buff_types`精確計數 + coefPerBuffType公式驗證
- **#513 決水潰城**：裝備武力加成生效 + destroyEquip授予equipDisabledDur + 期間內加成被抑制 + 到期後恢復
- **#514 監統震軍**：延長排除混亂(a/b) + mostDebuffs精確選標(c) + A3端到端fight()測試(514d，統計性附加驗證)
- **#515 潛龍陣**：真主將旗標維持false + 兩名副將旗標為true + 副將自身ifLeader分支成功觸發 + 無潛龍陣時零回歸

JS smoke對稱：`scratchpad/_b163_smoke_js.js`(29項check，全綠)。因engine.js的`fight()`不像sgz.py提供`expose`測試鉤子，#511改用`Math.random`不可控但透過400次試驗+TRACE log文字解析`損兵`數值驗證遞增比例；#515改用直接`new SGZ.Unit()`建構+手動複製fight()內6行判斷邏輯驗證核心機制(已知雙引擎測試手法不對稱，於程式碼註解中誠實記錄)。

既有回歸套件重跑確認零回歸：`_b162_smoke_js.js`(37/37)、`_b161_smoke_js.js`(39/39)、`_b159_smoke_js.js`(49/49)、`_b160_c2_smoke_js.js`(25/25)。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b163_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗(含R20漂移偵測全綠) | `scratchpad/_b163_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢，含#510-515) | exit 0，全數通過 | `scratchpad/_b163_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過(本批未修改，不需teamGate同步) | — |
| `python -m py_compile sgz.py lint_tactics.py` | 通過 | — |
| `python -c "json.load(...)"`(tactics_parsed.json) | 通過 | — |
| `node scratchpad/_b163_smoke_js.js` | ok=29 fail=0 | `scratchpad/_b163_smoke_js_out.txt` |

## 已知殘留(誠實揭露，非本批可解)

1. **江天長焰「5層再發」**：中文本文與日版wiki機制完全衝突，無法排除任一版本，待user裁決。
2. **潛龍陣「主將效果」定義**：日版wiki查無效果原文，「主將效果」判定清單/沒收範圍無錨點可依，待user提供官方定義或戰報樣本。
3. **決水潰城destroyEquip已知邊界**：不涵蓋lifesteal(攻心倒戈，走獨立`lifesteals`清單)/裝備反應式觸發效果(onHitEq/onDealEq/delayedEq/preDmgHooks等獨立事件掛鉤通道)，僅涵蓋stat(add/mult)/amp/mitig/critUp/critDmgUp。
4. **監統震軍mostDebuffs「弱體」定義邊界**：僅CTRL六態+dot，未含易傷amp/屬性下降等更廣義維度，無官方/wiki錨點可裁。
5. **萬軍奪帥**：與決水潰城共享「破壞(禁用裝備)」缺口，`_todo`已更正但未實際落地，超出chunk5範圍。
