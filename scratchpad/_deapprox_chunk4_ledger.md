# 禁近似戰役 · 批162 chunk4 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk4_pass1.md`)涵蓋的15筆戰法(pool第46-60筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **B錨wiki**: agy 2026-08-05查證(`scratchpad/_deapprox_anchor_wiki4_raw.txt`), 統籌已審並下達裁決(見下方逐筆說明)

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 46 | 擊其惰歸 | A建×2(A1/A2) | **全數落地** | 見下方詳述 |
| 47 | 整軍經武 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 48 | 文武雙全 | A建×1 | **全數落地** | 見下方詳述 |
| 49 | 暗箭難防 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 50 | 暫避其鋒 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 51 | 桃園結義 | B錨(溢出治療公式) | **wiki查無, _todo強化** | agy日版wiki查證僅絆效果空白頁 |
| 52 | 梳妝擲戟 | A建×1 | **全數落地** | 見下方詳述 |
| 53 | 槊血縱橫 | C清(pool滯後) | **維持C** | user 2026-07裁決錨, 驗證無殘留 |
| 54 | 槍舞如風 | A建×1 | **全數落地** | preferAllyName資料一行接線 |
| 55 | 機鑑先識 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 56 | 橫戈躍馬 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 57 | 權僭九鼎 | C清(pool滯後) | **維持C** | 驗證無`_todo`/`_est`殘留 |
| 58 | 死戰不退 | A建×1 | **全數落地** | 見下方詳述 |
| 59 | 毒泉拒蜀 | A建×3+B錨×2 | **B錨解除, 全數落地** | wiki精確建, 見下方詳述 |
| 60 | 氣凌三軍 | C清 | **維持C** | 驗證無`_todo`/`_est`殘留 |

**pool.json**: 沿用chunk1-3慣例不寫回(唯讀快照)。

---

## A建落地(6筆戰法, 共9個子工單)

### 1. 擊其惰歸(A1+A2)

原文「自身在下回合行動前，若受到超過最大兵力20%的傷害，則[heal+mitig]，否則[對敵軍全體154%兵刃傷害]」——舊版(批71)已歸零錯誤的頂層coef代打，但真正的「武裝窗+else分支」從未重建，heal/mitig兩效果誤常駐(不受「下回合行動前」窗口限制，戰鬥任何時刻受傷超過門檻即恆定觸發)。

**新機制三件組**：
- **`k:"armWatch"`**(新k)：ACTIVE成功發動時，隨非反應式effects派發一併觸發(無`e.when`，不被批23「非reactive略過`when.on`」防線擋下)，武裝`u.pendingElseWatch`/`pending_else_watch`（`{consumed,elseCoef,elseKind,nameZh}`）。
- **`e.requireWatch`**(新全域欄位)：掛在heal/mitig兩效果，對稱`requireJiuJi`「窗口授予閘門」精神——只有當下持有未consumed的武裝窗才放行，放行同時標記`consumed:true`（刻意不檢查`!consumed`本身作為互斥條件，避免heal/mitig兩效果在同一擊事件內互相攔截）。
- **`resolveArmedWatch(u, enemies)`/`resolve_armed_watch(u, enemies)`**(新模組層級函式)：對稱既有`resolvePendingShieldStrike`同一own_round-before-action掛點，但觸發方向相反——未消耗才觸發else分支（對敵全體154%兵刃傷害），一次性結算後清除pending。**呼叫時序關鍵**：必須置於`applyOwnTurnEffects(u)`**之前**（而非之後，與`resolvePendingShieldStrike`相對順序相反），否則會把本回合稍後才武裝的全新窗口一併誤結算掉。

`_todo`全清。

### 2. 文武雙全(A1)

原文「疊滿5次額外獲得10%心攻/倒戈」括號句——批149誤判「缺原語」（以為需要新的疊層對外查詢介面），複核發現`k:"stat"+e.stackKey`家族本身早在批42就內建`e.onMaxStacks`（該目標本地疊層池首次耗盡時觸發一次性子效果，`exploitCapped`/`exploit_capped`去重，傲睨王侯precedent），純粹是資料未接線。

**落地**：智力線(effects[0])補`onMaxStacks:[{k:"lifesteal",who:"eventTarget",val:0.1,dur:99,dmgType:"intel"}]`；武力線(effects[1])補同構`dmgType:"phys"`版本。零新增引擎能力。`_todo`全清。

### 3. 梳妝擲戟(A1)

原文「第2回合起，發動時額外使二者互相發動1次兵刃攻擊（傷害率155%）」——「二者」=敵軍主將×武力最高副將（皆非施法者），與`k:"duel"`（caster vs指定敵方單體，雙方各自真普攻）語意/結構皆不同，禁用duel頂替。

**新原語`k:"mutualStrike"`**：`enemies[0]`固定為A方（敵主將），`bTargetSel`（預設`"maxForce"`）在排除`enemies[0]`後的候選池選出B方，各自以`e.coef`/`e.kind`對另一方`hit()`一次（定額傷害，非真普攻）。`e.when`（round窗）不經generic skipWhenEffects/e.when.on閘門（那兩者只涵蓋prep流程/反應式路徑），由k本身自行呼叫`roundOk()`/`round_ok()`判定。刻意不掛獨立`e.rate`——頂層ACTIVE已是「發動機率50%」，本效果隨ACTIVE本次成功發動同骰觸發（「發動時額外」語意），若再掛獨立0.5會雙重稀釋成25%。`_todo`全清。

### 4. 槍舞如風(A1)

原文「若與關興同時出戰，則友軍單體必定選擇關興」——battle146誤判「引擎無此原語」，複核發現battle159已建`preferAllyName`（刀出如霆張苞precedent），純資料未接線。

**落地**：effects[1]（ally block段）補`preferAllyName:"關興"`+`excludeSelf:true`（對稱刀出如霆precedent，排除caster自身避免與effects[0]重複格擋）。零新增引擎能力。

### 5. 死戰不退(A1)

原文「每次普攻後最多觸發5次」——計數單位是「單次普攻事件」，舊版`chargeConsumedThisRound`/`charge_consumed_this_round`在fight()主迴圈每回合開始才歸零一次，若持有者同一回合內普攻2次以上（連擊/額外普攻各自觸發獨立dealtDamage事件），5次額度會被同回合所有普攻事件共用（較原文嚴格，第2次普攻能觸發的次數被第1次擠壓）。

**落地**：Unit欄位重命名`chargeConsumedThisRound`→`chargeConsumedThisAtk`（`charge_consumed_this_round`→`charge_consumed_this_atk`），移除fight()主迴圈的逐回合批次歸零，改為`k==="chargeConsume"`每次反應式進入（即每次普攻事件）當下立即歸零。單次普攻內while鏈式判定語意本身不變（仍是maxChain=5的while迴圈）。同步改寫sgz.py demo()既有斷言#172c/d/新增172d（原172c測試假設回歸不再成立，已改寫為驗證「單次普攻封頂5次」+「同回合第2次普攻獨立事件可再消耗滿額5層」）。

### 6. 毒泉拒蜀(A1+A2+A3, 含B錨解除)

**agy日版wiki查證(朵思大王頁)全文**：
> 敵軍単体（80%の確率で統率の最も高い敵軍武将を選ぶ）に猛毒を付与し、2ターンの間持続する。猛毒を付与された敵軍は通常攻撃を受ける、または味方の蛮族武将によるダメージを受ける時、猛毒のスタックが1増加する（最大スタックは3まで）。敵武将の猛毒が最大スタックまで貯まると、朵思大王の所持戦法の冷却時間がリセットされる。猛毒は最大スタックまで貯まるか、持続時間が終了した時点で猛毒を全て消費し、敵軍全体に計略ダメージを与える。（ダメージ率は75%→150%、蓄積された猛毒スタックが1毎にダメージ率がさらに20%→40%増加し、知力の影響を受ける）この戦法は一度発動後に、冷却時間が1ターンの間発生する

wiki將「疊滿→CD重置」與「疊滿或到期→AoE爆發」拆成兩句獨立敘述，但**中文權威本文**（`data/tactics.json`effectText，依本戰役鐵律優先於wiki）將兩者合併為單一組合子句：「猛毒疊滿3層或消失時（含淨化），對敵軍全體造成謀略傷害...，並解除自身全部戰法的冷卻狀態」——故本批CD重置不限於「疊滿」單一路徑，疊滿/到期/淨化三種爆發觸發路徑皆一併清空施放者全部戰法冷卻。

**A1 — 淨化提前結算爆發**：新Unit方法`fireSettleBurst(u,s,team)`/`fire_settle_burst(u,s,team)`從`settleTick`/`settle_tick`抽出為共用核心；`dispelUnit`/`dispel_unit`（debuffs方向）新增掛點——若`u.settle`存在且帶opt-in旗標`dispelTriggersBurst:true`，提前呼叫`fireSettleBurst`結算（team用`_FIGHT_CTX.alliesOf(u)`/`_FIGHT_CTX["allies_of"](u)`取得u自己所屬隊伍），再清空`u.settle`。opt-in旗標確保密計誅逆等其餘settle用例零回歸。

**A2 — 爆發時清空施放者全部戰法冷卻**：settle記錄新增opt-in旗標`clearCasterCdOnBurst`，`fireSettleBurst`內爆發成功後若旗標為真，`s.caster.tacCd={}`/`s["caster"].tac_cd={}`。三觸發路徑（疊滿/到期/淨化）皆走同一個`fireSettleBurst`，故均會清CD（依中文本文單一組合子句讀法）。

**A3 — 疊層來源閘門（普攻限定）**：settle記錄新增opt-in旗標`normalOnly`，`hit()`內`dst.settle.layers+=1`的既有邏輯改為`if (!dst.settle.normalOnly || isNormal)`才疊層，對應「每次該武將受到普通攻擊時疊加1層猛毒」。「我軍異民族武將造成的非普通攻擊傷害同樣會疊加猛毒層數」子句**維持`_todo`**——wiki已確認此機制真實存在（`味方の蛮族武将によるダメージを受ける時`），但`generals.json`/`data/generals.json`兩檔皆無「異民族/種族」欄位（僅`faction`：吳/群/蜀/魏四類），且兩檔列入本戰役鐵律禁碰清單，純資料維度缺失非engine可單方面解。**明確否決**：不擅自新增generals.json欄位（需user授權變更鐵律禁碰邊界）或於engine.js/sgz.py硬編具名武將白名單頂替缺失的資料維度（此非單一戰法自身文字明指的具名情境，屬跨戰法/跨武將的分類學屬性，不適用`preferAllyName`/`ifLeaderIs`等既有「單一具名」precedent）。

**B錨解除 — 80%選標**：新`e.rateMaxCommand`（settle專屬，選填0~1）——該機率選統率最高，餘下機率落回引擎預設單體選標（`pickTarget`/`pick_target`，對稱普攻/單體戰法既有隨機規則）。省略時維持既有100%確定性`max(command)`選標，密計誅逆等其餘settle用例零回歸。統計驗證：3人隊、1人統率極高，命中率收斂於理論值`0.8+0.2×(1/3)≈0.867`附近。

---

## C清8筆結果

整軍經武、暗箭難防、暫避其鋒、槊血縱橫、機鑑先識、橫戈躍馬、權僭九鼎、氣凌三軍——逐筆核對`docs/data/tactics_parsed.json`現行資料，確認皆無`_todo`/`_est`殘留，pass1判定屬實（部分為pool.json標記滯後，非code缺陷，本批不動code）。

---

## B錨2筆wiki查證結果

| 戰法 | 查什麼 | wiki結果 | 處置 |
|---|---|---|---|
| 桃園結義 | 我軍溢出治療量如何縮放36%/46%（公式/除數/上限/是否重置） | **查無**——日版wiki僅將「桃園結義」列為劉備·關羽·張飛之「絆效果」名稱，該頁章節內容空白未填寫 | `_todo`已強化記錄查證過程，維持禁近似令；user需求單：需卡面截圖/實測戰報樣本（至少2~3組不同「我軍累積溢出治療量」下的治療率偏移量）才能反解公式形狀 |
| 毒泉拒蜀 | 80%選標語意+異民族定義 | **有記載**（朵思大王頁全文，見上方A建落地說明） | 80%選標已全數落地（rateMaxCommand）；異民族部分機制確認但無可用資料源，`_todo`維持並強化理由 |

三筆(含承天靖世第4句/定軍討將/定謀貴決, 為chunk3遺留)wiki查證流程一致，皆見`scratchpad/_deapprox_anchor_wiki4_raw.txt`。

---

## 新原語彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `k:"armWatch"` + `e.requireWatch` + `resolveArmedWatch()`/`resolve_armed_watch()` | 擊其惰歸A1+A2 | **新原語×3** | 「自身在下回合行動前，若X則[if]，否則[else]」複合觸發三件組，武裝窗+窗口到期else結算 |
| `stat`+`stackKey`家族`onMaxStacks` | 文武雙全A1 | **既有能力, 資料未接線** | 批42既有機制（傲睨王侯首用），battle149誤判缺原語 |
| `k:"mutualStrike"` | 梳妝擲戟A1 | **新原語** | 敵方陣營內部兩單位（主將+maxForce副將）互相定額兵刃攻擊，禁用duel頂替 |
| `preferAllyName`+`excludeSelf` | 槍舞如風A1 | **既有** | 批159/145既有原語，battle146誤稱不支援 |
| `chargeConsumedThisAtk`/`charge_consumed_this_atk`（重命名+改歸零時機） | 死戰不退A1 | **改既有** | 由「每回合歸零」改為「每次普攻事件進入時歸零」 |
| `fireSettleBurst()`/`fire_settle_burst()`（重構抽出）+ `settle.dispelTriggersBurst`+`settle.clearCasterCdOnBurst`+`settle.normalOnly`+`settle.rateMaxCommand` | 毒泉拒蜀A1+A2+A3+B錨 | **新掛點+新旗標×4** | settle爆發核心共用化；`dispelUnit()`新增settle掛點；4個opt-in旗標皆零回歸既有settle用例（密計誅逆等） |

lint_tactics.py同步更新：`KNOWN_EFFECT_FIELDS`新增`requireWatch`；`PER_KIND_FIELDS`新增`armWatch:{elseCoef,elseKind}`/`mutualStrike:{coef,kind,bTargetSel}`，`settle`新增`rateMaxCommand`/`dispelTriggersBurst`/`clearCasterCdOnBurst`/`normalOnly`四欄位；`ENGINE_CAPABILITY_ALIASES`新增6條別名條目消音R20漂移偵測（armWatch/mutualStrike/settle四旗標）。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#505-509**（5組，對應6筆A建戰法，死戰不退併入既有#172c/d改寫）：

- **#505 文武雙全**：智力線/武力線各自疊滿5次觸發10%心攻/倒戈，未滿5次不觸發
- **#506 擊其惰歸**：requireWatch閘門邏輯（未武裝擋下/武裝放行/已消耗擋下）+ `resolve_armed_watch()`直接呼叫驗證A2（consumed不觸發else / 未consumed觸發else對敵全體154%）；端到端「武裝後受擊觸發heal」由既有#306c（`fight()`真實資料回歸測試，本批已修正index硬編碼改用k比對）覆蓋
- **#507 梳妝擲戟**：mutualStrike——R1(未達`from:2`)擋下、R2起敵主將↔武力最高副將互攻各155%、其餘副將不誤中
- **#508 死戰不退**：資料層字段確認（`maxChain:5`/Unit欄位重命名回歸點檢）；完整mutation test見改寫後的既有#172c/172d
- **#509 毒泉拒蜀**：rateMaxCommand統計命中率（N=400，收斂理論值0.867）+ normalOnly疊層閘門 + dispelTriggersBurst淨化提前結算 + clearCasterCdOnBurst解除全部戰法冷卻 + 零回歸驗證（settle無opt-in旗標時淨化不觸發爆發/CD重置）

JS smoke對稱：`scratchpad/_b162_smoke_js.js`（37項check，對稱demo()斷言505-509行為），全綠。既有`scratchpad/_b161_smoke_js.js`（39項check）/`_b159_smoke_js.js`（49項check+20場隨機對局）/`_b160_c2_smoke_js.js`（25項check）重跑確認engine.js整體改動零回歸。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`（44條規則） | 全綠（0違規） | `scratchpad/_b162_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗（含R20漂移偵測全綠） | `scratchpad/_b162_lint_selftest.txt` |
| `python sgz.py test`（全量demo自檢，含#505-509） | exit 0，全數通過 | `scratchpad/_b162_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過（本批未修改，不需teamGate同步） | — |
| `python -c "ast.parse(...)"`（sgz.py + lint_tactics.py） | 通過 | — |
| `node scratchpad/_b162_smoke_js.js` | ok=37 fail=0 | `scratchpad/_b162_smoke_js_out.txt` |
| `node scratchpad/_b161_smoke_js.js`（既有回歸） | ok=39 fail=0 | `scratchpad/_b162_regression_smoke1.txt` |
| `node scratchpad/_b159_smoke_js.js`（既有回歸） | ok=49 fail=0 | `scratchpad/_b162_regression_smoke2.txt` |
| `node scratchpad/_b160_c2_smoke_js.js`（既有回歸） | ok=25 fail=0 | `scratchpad/_b162_regression_smoke3.txt` |

## 已知殘留（誠實揭露，非本批可解）

1. **毒泉拒蜀「異民族非普攻疊層」**：wiki已確認機制存在，但`generals.json`/`data/generals.json`皆無異民族/種族資料維度，且兩檔為本戰役鐵律禁碰清單，純資料缺口。待user提供官方異民族名單或授權新增generals.json欄位後再建。
2. **桃園結義「我軍溢出治療量」縮放公式**：agy日版wiki查證查無任何記載（僅絆效果空白頁）。待user提供卡面截圖/實測戰報樣本反解公式後再校準，不可套用離月self-only公式近似（team-wide聚合語意/reset語意皆不同）。
3. **梳妝擲戟互攻50%是否獨立於主動率**：本批取「同骰跟隨主效果」保守解讀（見effects[2]._note），無實測樣本佐證，待user未來若有樣本可再裁決是否應獨立擲骰。
