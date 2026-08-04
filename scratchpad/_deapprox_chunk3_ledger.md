# 禁近似戰役 · 批161 chunk3 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk3_pass1.md`)涵蓋的15筆戰法(pool第31-45筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **中途額度重置後統籌覆核指令**: (1)先git diff自查三檔現況補完sgz.py側消費端達成雙引擎對稱;
  (2)完成原工單剩餘項; (3)斷言#502起+台帳+全閘門。已逐項完成, 見下方各節。

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 31 | 威武並昭 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 32 | 定謀貴決 | B錨(易傷疊層上限) | **wiki查無, _todo強化** | agy日版wiki查證全查無此戰法詞條 |
| 33 | 定軍討將 | B錨(碎心耐性) | **wiki查無, _todo強化** | agy日版wiki查證全查無此戰法詞條 |
| 34 | 宜城之志 | C清(幽靈) | **維持C** | type:none幽靈佔位, `_est:true`符合預期 |
| 35 | 密計誅逆 | A建×3(A1/A2/A3) | **全數落地** | 見下方詳述 |
| 36 | 將行其疾 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 37 | 工神 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 38 | 帷內擅權 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 39 | 弓腰姬 | C清 | **維持C** | bonusPerBuff:0.175殘留觀察維持既有結論(非近似) |
| 40 | 形一陣 | A建×2(A1/A2) | **全數落地** | 見下方詳述 |
| 41 | 才辯機捷 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 42 | 扶危定傾 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 43 | 承天靖世 | A建×3(A1/A2×2) + B錨(第4句) | **A全數落地, B wiki查無** | 見下方詳述 |
| 44 | 捨身救主 | C清 | **維持C** | 批156已接線, 驗證無殘留 |
| 45 | 摧鋒斷刃 | C清 | **維持C** | user 2026-07-14權威錨, 驗證無殘留(pool est/todo滯後不動code) |

**pool.json**: 沿用chunk1/chunk2慣例不寫回(唯讀快照)。

---

## A建落地(3項戰法, 共7個子工單)

### 1. 密計誅逆(A1+A2+A3)

原文三句話對應三個獨立近似, 逐一精確重建:

**A1 — 禁EV折算 + 傷害源修正為主將(新原語`srcWho`)**
- 原文「戰鬥開始至第2回合間，每回合有25%→50%機率（受統率影響）使**主將**對敵軍全體造成一次兵刃傷害」——舊版`rate:0.125`(=0.5×2/8)是EV全場攤還折算, 且傷害源恆為持有者(馬岱)而非本文明指的「主將」。
- 落地: `rate`改回滿級`0.5`+補`rateScale:"command"`; 新增頂層`coefWhen:{until:2}`(金城湯池precedent既有機制, 僅限制main coef段fire判定回合窗, 不影響`t.when`本身讓`effects[]`走`e.when`泛化通道獨立判定); 新增頂層**`srcWho:"leader"`**(engine.js/sgz.py本批新增原語)——main coef群體AoE分支(`else if(t.coef)`形狀)的`hit()`實際src改為隊伍主將(`allies[0]`), 非caster/持有者; 主將陣亡時該回合不出手(`hitSrc`為`null`整段skip)。
- 效果: `damage()`公式吃到主將的統率/武力, `dealtDamage`反應式事件天然以主將為src廣播, 與effects[0]的`when.casterIsLeader`形成正確的因果鏈。

**A2 — effects[0]補`rateScale:"command"`**
- 原文首段「有50%機率（受統率影響）使敵軍單體最終傷害降低」——舊版只有`scale:command`縮放了val幅度, 未縮放`rate`本身。補`rateScale:"command"`(效果級eRate前置區塊既有, 對稱扶危定傾批149precedent), 零新增引擎程式碼。

**A3 — R6結算動態coef(禁settle假猛毒)**
- 原文「戰鬥第6回合，自身對敵軍單體造成兵刃傷害（傷害率100%+25%×已賦予的最終傷害降低次數）」——舊`_todo`自承「動態coef缺口」, 但複核後發現**引擎早已具備此能力**(批K既有原語`e.stackId`+`k=="settle"+e.perStackFrom`, 見engine.js~L6393-6399/sgz.py~L7144-7151, sgz.py demo()甚至早有合成假資料測試#218驗證此能力), 純粹是密計誅逆自己的資料從未接線。
- 落地: effects[0]補`stackId:"miji_finalDmgDown"`; effects[1](settle)補`perStackFrom:"miji_finalDmgDown"`+移除死欄位`randomTarget:true`(settle消費端自有選標邏輯, 從未讀取此欄位)。`base:1/per:0.25/max:3`三值原本就精確對應「100%+25%×次數(最多3層)」, 零額外數值編造。
- 副作用: `perStackFrom`同時也把settle的目標選標從「統率最高」改為「該stackId疊層數最高者」, 精確對應原文「已賦予的最終降傷次數」隱含的『鎖定累積層數最深的敵人』語意, 舊`_todo`的歧義疑慮一併解消。

### 2. 形一陣(A1+A2)

**A1 — teamGate: 自帶戰法類型相同前提**
- 原文「我軍三名武將**自帶戰法類型相同時**」——舊版完全無teamGate, 任意隊伍組成皆全效果生效。
- 落地: 新原語`teamGate.innateTypes:"allSame"`(對稱既有`factions`/`apt`/`leaderTypes`三閘)。engine.js `teamGateOk()`/matchmaker.js `teamGateOkLocal()`/sgz.py `team_gate_ok()`三處新增分支, 讀取隊伍全體(非僅主將)各自自帶(native)戰法的`type`值陣列, 三人皆相同(且皆非`undefined`)才放行。Unit建構子新增第13參`teamInnateTypes`(JS)/`team_innate_types`(Python), fight()呼叫端補齊`innateTypesA/B`陣列, matchmaker.js `pickInheritTactics`同步補算。

**A2 — decay雙通道同步遞減(造成+受到傷害)**
- 原文「造成**及受到**傷害降低30%，此效果每回合降低10%」——舊版只有`decay`效果管『造成』(輸出)方向, 『受到』方向由一個獨立flat `mitig`(val:0.3,dur:3,不遞減)硬湊近似, 兩者本應同步歸零卻各走各的(3回合後受到傷害降低仍卡在30%, 造成傷害降低已歸零)。
- 落地: 新增`e.decayTarget`(可選陣列, 預設`["amp"]`, 向後相容零回歸)+`e.mitigV0`(可選, `decayTarget`含`"mitig"`時的受到傷害降低起始正值, 與`v0`對amp的負值方向相反, 各自獨立符號避免混淆)。`Unit.amp()`/`addbonus("mitig")`新增讀取分支。原本獨立的flat mitig效果段已**移除**, 改由單一decay物件同時驅動兩個方向(R1:30%/R2:20%/R3:10%/R4+:0%, 完全同步)。

### 3. 承天靖世(A1+A2)

**A1 — 威懾語意精確化(新原語`disableOneSkill`)**
- 原文「威懾（使目標**一個**戰法失效，除陣法外）」——舊版誤用`k:"silence"`(計窮=全部主動戰法失效)過強近似。
- 落地: 新原語`k:"disableOneSkill"`——從目標`u.tactics`隨機挑一個`cat!=="FORMATION"`的戰法, 設為`u.disabledTactic`/`u.disabled_tactic`(單一slot, 覆寫式, 對應「一個」而非累加)。Unit新增`disabledTactic`/`disabledTacticDur`欄位(對稱`untargetableDur`簡單duration旗標慣例), `decayDurations()`逐回合遞減到期清除。消費端: 主派發迴圈`for (const t0 of u.tactics)`頂端新增`if (u.disabledTactic === t0) continue;`(FORMATION類型天生不進這條dispatch, 「除陣法外」自然滿足, 零額外判斷)。effects[0]/[1]兩處觸發皆已改用此原語。

**A2 — 第2句禁EV + 威懾次數動態放大 + 補pierce**
- 原文「每回合結束時對敵軍（2～3人）造成謀略傷害（傷害率5%→10%+5%→10%*威懾次數，受統帥影響，無視防禦）」——舊版靠頂層`coef:0.15×rate:1`把「固定+動態複合傷害率」EV折算成單一機率數字, 且完全遺漏「威懾次數」動態放大, 也未掛`forcePierce`。
- 落地: 新增effects[2] `k:"dot"+e.everyRound`(逐回合重擲通道, AoE群體2~3人)+`e.coefFromStack`(批K既有原語, 對稱絕地反擊precedent, `dotCoef=base+per×caster.ampLayersById[id]`)讀取effects[0]/[1]新增的`casterStackId`(新掛點)累計計數器——每次成功威懾, caster身上具名計數器+1, 供本段動態放大coef。`base:0.1/per:0.1`精確對應原文滿級值。`e.pierce:true`(dot既有『無視防禦』欄位, 對稱獅子奮迅precedent)補上。
- 時序取捨(誠實揭露): 原文「回合結束時」, 但引擎僅有『相一全局回合開始廣播』與『相二持有者own_round』兩種既有cadence(user終裁「除相一廣播外一律相二」), 全庫從未有『回合結束』獨立掛點——不新建第三種全局cadence架構(架構決策非本批資料修復授權範圍), 改用`e.everyRound`預設的『相二: caster own_round』掛點, 與effects[0]的『相一: 全局回合開始』刻意區分開, 但非100%精確重現『回合結束』的絕對時間點, 已在資料`_note`誠實記錄此殘留取捨。
- 頂層: `coef:0.15→0.1`(單純供UI顯示的資訊性欄位)+`riderOnly:true`(對稱大戟士/弓腰姬precedent, 使頂層main coef dispatch完全跳過, 不與effects[2]雙重結算)。

---

## C清10筆結果

威武並昭、宜城之志、將行其疾、工神、帷內擅權、弓腰姬、才辯機捷、扶危定傾、捨身救主、摧鋒斷刃——逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無`_todo`/`_est`殘留(宜城之志`_est:true`為幽靈佔位既有正確狀態, 非殘留), 效果段與wiki/本文對照精確, pass1判定屬實。

---

## B錨3筆wiki查證結果

agy日版wiki查證(`site:wikiwiki.jp/shinsen-wiki`)三筆:

| 戰法 | 查什麼 | wiki結果 |
|---|---|---|
| 定軍討將 | 「碎心」「碎心耐性」定義與持續 | **查無**對應詞條(含異體字「討/斬」) |
| 定謀貴決 | 易傷20%可疊加上限 | **查無**對應詞條(日版wiki僅收錄SP劉曄固有戰法「計定謀決」, 與本戰法非同一詞條) |
| 承天靖世 | 第4句謀傷降低幅度基礎% | **查無**對應詞條(SP曹操/固有戰法「承天靖世」日版尚未收錄) |

三筆皆**查無**(見`scratchpad/_deapprox_anchor_wiki3_raw.txt`)。三筆`_todo`已強化揭露此查證結果, 維持不擅自編數字/不杜撰機制, 列入B錨wiki查無清單, 進user需求單(待user提供完整卡面截圖/戰報樣本反解數值後再校準)。

---

## 新原語彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `srcWho:"leader"`(頂層) | 密計誅逆A1 | **新原語** | main coef群體AoE分支的hit()實際src改為隊伍主將 |
| `stackId`+`perStackFrom`(amp/settle) | 密計誅逆A3 | **既有能力, 資料未接線** | engine既有`e.stackId`+`k=="settle"+e.perStackFrom`, 密計誅逆自己的資料從未使用 |
| `teamGate.innateTypes:"allSame"` | 形一陣A1 | **新原語** | 對稱既有factions/apt/leaderTypes三閘, Unit建構子新增第13參teamInnateTypes貫穿 |
| `decay.decayTarget`+`decay.mitigV0` | 形一陣A2 | **新原語** | 單一decay物件同時驅動amp(輸出)與mitig(受到傷害)雙通道同曲線遞減 |
| `k:"disableOneSkill"` | 承天靖世A1 | **新原語** | 「威懾=使目標一個戰法失效,除陣法外」, Unit新增disabledTactic/disabledTacticDur欄位+主派發迴圈skip判斷 |
| `disableOneSkill`效果級`casterStackId` | 承天靖世A2 | **新掛點** | 每次成功威懾在caster身上累加具名計數器 |
| `dot`+`coefFromStack`讀caster自身計數器 | 承天靖世A2 | **既有能力(絕地反擊precedent)** | 對稱既有dot+coefFromStack, 首次讀取由另一段效果(disableOneSkill)寫入的計數器 |

lint_tactics.py同步更新: `_ACPA_SHARED`新增`srcWho`(R32孤兒欄位白名單)、`PER_KIND_FIELDS["decay"]`新增`decayTarget`/`mitigV0`、新增`PER_KIND_FIELDS["disableOneSkill"]={"casterStackId"}`、`ENGINE_CAPABILITY_ALIASES`新增4個別名條目(「使目標一個戰法失效」/「除陣法外」/「威懾次數」/「造成及受到傷害降低」/「此效果每回合降低」, R20-drift消音)。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#502-504**(3組, 對應3筆A建戰法), 每組皆為端到端mutation test:

- **#502 密計誅逆**: (a)資料層前置(rate/rateScale/coefWhen/srcWho/stackId/perStackFrom)/(b)`round_ok()`純函式精確驗證coefWhen放行R1-2、擋下R3+(不透過stat聚合以避免effects[0]反應式觸發共用同一tactic名稱標籤污染判定)/(c)`settle_tick()`+`perStackFrom`直接驗證3層vs0層傷害比精確1.75/(d)全場真`fight()`統計驗證: 合成隔離戰法(移除effects[1] settle避免R6"自身"出手污染)確認main coef段傷害正確歸屬主將、持有者為0
- **#503 形一陣**: (a)`team_gate_ok()`純函式四組正反案例/(b)真Unit建構(team_innate_types貫穿)驗證形一陣teamGate通過/擋下/(c)decay雙通道直接驗證R1→R2→R3→R4清零四階段amp與mitig完全同步+舊式decay(無target欄位)零回歸
- **#504 承天靖世**: (a)disableOneSkill選標直接驗證N=500次零命中FORMATION+兩候選均勻分布/(b)casterStackId計數器精確累加5次/(c)dot+coefFromStack直接驗證3層vs0層傷害比精確4.0/(d)pierce:true(無視防禦)對高智力目標傷害顯著高於無pierce

同步校正1筆stale既有斷言(非本批新增, 因資料變動而失效需修正):
- **#350**(原批88): 舊版檢查`effects[0].k=="silence"`+`.silence>0`人數統計, 本批改為檢查`k=="disableOneSkill"`+`.disabledTactic is not None`人數統計(架構遷移後的正確驗證方式, 「全體恆命中N人」的選標邏輯本身不受k改名影響)。

JS smoke對稱: `scratchpad/_b161_smoke_js.js`(39項check, 對稱demo()斷言502-504行為), 3次獨立執行皆39/39全綠。另以既有`scratchpad/_b159_smoke_js.js`(49項check+20場隨機對局)重跑確認engine.js整體改動零回歸。matchmaker.js新增`teamGateOkLocal`第5參`innateTypes`亦以直接呼叫+`pickInheritTactics()`端到端零崩潰驗證。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b161_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗 | `scratchpad/_b161_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#502-504) | exit 0, 全數通過(3次獨立重跑穩定) | `scratchpad/_b161_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過 | — |
| `python -c "ast.parse(sgz.py)"` | 通過 | — |
| `node scratchpad/_b161_smoke_js.js` | ok=39 fail=0(3次獨立重跑穩定) | `scratchpad/_b161_smoke_js_out.txt` |
| `node scratchpad/_b159_smoke_js.js`(既有回歸) | ok=49 fail=0 | `scratchpad/_b161_regression_smoke.txt` |
| matchmaker.js `teamGateOkLocal`/`pickInheritTactics` | 直接呼叫零崩潰 | — |

## 已知殘留(誠實揭露, 非本批可解)

1. **承天靖世effects[2]「回合結束」時序**: 引擎無獨立『回合結束』全局cadence, 改用`e.everyRound`預設的『持有者own_round』掛點, 與原文字面『回合結束』非100%精確對齊, 已在資料`_note`誠實記錄。
2. **承天靖世第4句(主將前3回合謀傷折扣幅度)**: 機制骨架可建(`preDmgHook+probMitig`), 唯一卡住的是折扣幅度基礎值本文完全未給, wiki查無, 待user補樣本。
3. **定軍討將「碎心耐性」**: 全庫零筆出現此狀態的操作定義, wiki查無, 待user補樣本。
4. **定謀貴決易傷疊層上限**: 本文未給明確次數, wiki查無, 待user補樣本。
