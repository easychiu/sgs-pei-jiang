# 禁近似戰役 · 批160 chunk2 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 16–30 筆（共 15 戰法）
- **日期**: 2026-08-04
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: sonnet 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk1_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk1_ledger.md`
  - **上棒優點沿用**: 消費端 grep 證據盡量落到 `docs/engine.js` / 既有原語先例
  - **上棒被修正處校準**:
    1. 傲睨「分配規則」靠 agy 日版 wiki 解錨升格 A 建 → **疑似缺錨先別急著判死，標『建議wiki查證』**
    2. 丹陽兵機制建、係數留錨 → 機制可 A、純數字無錨維持 B / placeholder

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 16 | 十二奇策 | 0 殘留 | **C** 批46/125/126 已精確 | 低 |
| 17 | 十勝十敗 | 0 殘留 | **C** 主將洞察減傷+casterIsLeader 治療 | 低 |
| 18 | 合軍聚眾 | 1 | **A** 休整應用 `regen` 而非 `heal` dur:99 | 中 |
| 19 | 國之楨榦 | 0 殘留 | **C** 批110 user 卡面全文重建 | 低 |
| 20 | 國士將風 | 1 | **A** 友軍三段各自 n:1 重抽（缺 sameTargets） | 中 |
| 21 | 圍師必闕 | 0 殘留 | **C** 批136 三點裁決已落地；頂層舊英文 `_note` stale | 低 |
| 22 | 坐斷東南 | 0 殘留 | **C** 批144 五選一+主將首回合+preferUnheld | 低 |
| 23 | 垂心萬物 | 3+1疑 | **A×3**（偶數治療 n/coef/rateScale）+ 主將+100% **建議wiki查證** | **高** |
| 24 | 大戟士 | 2 | **A×2**（普攻觸發 EV n=3；張郃「連擊」假造成 extraHits） | **高** |
| 25 | 天下無雙 | 0 殘留 | **C** 批126/145 duel 互鎖 | 低 |
| 26 | 奇兵間道 | 1 | **A** skipPrep everyRound 資源池 ≠ 發動時擲骰 | 中 |
| 27 | 奇計良謀 | 0 殘留 | **C** targetSel+dmgType 已精確 | 低 |
| 28 | 奉令平虜 | 1 | **B** 「功能性增益」官方清單/抵禦·護盾延長語意 | 中 |
| 29 | 奪魂挾魄 | 0 殘留 | **C** stackKey 雙面偷取 maxStacks:2 | 低 |
| 30 | 奮矛英姿 | 0 殘留 | **C** 批142 passive+everyN+stackKey 反應式 | 低 |

**曲線族（350/375/335/385）**: 本 chunk 多筆 amp/mitig/rateup 帶 scale 但除數未經實測——依上棒/ledger 慣例 **不單獨升格 B**（非「本文缺數字」），僅在各筆殘留觀察註記；**十二奇策 rateup 已有 user 錨 scaleDiv:335，屬 C**。

---

## 16. 十二奇策

### 本文（data/tactics.json，2022-07-13 增強）
> 移除敵軍群體（1→2 人）增益狀態，提高我軍全體 1 回合 3%→6% 主動戰法發動機率（受智力影響）並使其下次發動主動戰法後，對敵軍單體造成謀略攻擊（傷害率 51%→102%，受智力影響）

### 現行實作摘要
- ACTIVE / rate 0.45 / coef:0
- effects[0] `rateup` who:ally val:0.06 dur:1 scale:intel **scaleDiv:335**（批46 user 官方卡七點反解）
- effects[1] `dispel` what:buffs n:1 nMax:2 independentTarget
- effects[2] `armConsume` who:ally
- effects[3] `strike` ifArmed when.on:activeFired who:ally coef:1.02 kind:intel n:1
- 頂層 `_todo`/`_est`: **無**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 舊「發動當下謀傷」/ coef 誤掛 | **C清** | 批125 armConsume+ifArmed 延後；批126 firer 消費 |
| dispel 1–2 人 | **C清** | 批24 |
| rateup 曲線 335 | **C清** | 批46 實測錨，非 350 預設猜測 |

### A/B 工單
- 無。第二棒：清空 pool 標記即可。

### 消費端 grep 證據（供自檢）
- `armConsume` / `ifArmed` / `armedConsume`：`docs/engine.js` ~L1074–1075, L4942–4948, L5593–5595, L5765
- `activeFired` who:ally 廣播：~L1396–1407, L8739

---

## 17. 十勝十敗

### 本文
> 戰鬥前2回合，使我軍主將獲得洞察狀態（免疫所有控制效果），受到的兵刃傷害和謀略傷害降低25%→50%。若我軍主將發動主動或突擊戰法時，自身有30%機率治療我軍單體（治療率25%→50%，受智力影響）。（注：治療效果為2025年4月新增）

### 現行實作摘要
- COMMAND / rate 1
- effects[0] `mitig` who:leader val:0.5 dur:2
- effects[1] `insight` who:leader dur:2
- effects[2] `heal` who:ally n:1 coef:0.5 scale:intel rate:0.3 when:{on:activeFired, who:ally, **casterIsLeader:true**}
- `_todo`/`_est`: 無

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 主將洞察+50% 雙傷減 | **C清** | who:leader + mitig 無 dmgType=全類型 |
| 主將發動主動/突擊→30% 治療 | **C清** | active 路徑 `activeFired`（engine ~L8739）；charge 路徑 `doNormalAttack` 內 fire 後 `activeFiredFn`（~L3752）——**主動與突擊皆廣播**；`casterIsLeader` 篩「事件發動者=主將」而非持有者 |

### A/B 工單
- 無。

---

## 18. 合軍聚眾 ⚠

### 本文
> 戰鬥中，使自己獲得**休整**狀態（每回合恢復一定兵力，回復率 62%→124%，受統率和智力較高一項影響）。

### 現行實作摘要
- PASSIVE / rate 1
- effects[0] `heal` who:self coef:1.24 dur:99 scale:**maxCommandIntel**（批76 補 scale）
- 頂層 **`_est: true`**（pool 亦 est:true）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 休整狀態 | 「獲得**休整**狀態（每回合恢復…）」 | **A建** | 用 `heal`+dur:99 走 passive `healOnly` 每回合重套；**無具名休整**（`u.regens` / status 休整） |

### A 項精確工單

**原文**：「使自己獲得休整狀態（每回合恢復一定兵力，回復率 62%→124%，受統率和智力較高一項影響）」

**現行偷法**：`k:"heal"` coef:1.24 dur:99 scale:maxCommandIntel——數值與縮放已對，但**狀態族錯誤**（非休整；不進 `countActiveBuffTypes` 休整桶；不可被「延長功能性增益/驅散休整」類邏輯看見）。

**精確建法**（零新原語，拼既有）：
1. 改 `k:"regen"` who:self coef:1.24 scale:"maxCommandIntel" dur:99（或引擎休整慣用「戰鬥中」長 dur）
2. 消費端：`docs/engine.js` `k==="regen"` → `u.regens` + tick 逐回合（~L1045–1049, L1949–1952）；具名 `"休整"`
3. 先例：乘敵不虞 / 嬰城自守（批 K / 批87）active 上的休整已用 regen；本戰法為 passive 常駐，更應直接 regen 而非 healOnly 偽裝
4. 改完後 **拔頂層 `_est`**

**驗收**：持有者 regens 含休整；每回合 tick 恢復；被計入功能性增益「休整」類。

### B 項
- 無（滿級 124% 與 maxCommandIntel 本文有錨）。

---

## 19. 國之楨榦

### 本文來源
- `data/tactics.json`：**無源文條目**（批95 一度判幽靈）
- 權威本文（批110 user 卡面 2026-07-23 Lv10）：  
  > 戰鬥中，我軍全體統率提升（提升值相當於自身統率的20%）並獲得10%倒戈和攻心（受統率影響）；且敵軍每有一個指揮或被動戰法，我軍群體（2-3人）受到兵刃傷害降低3%（受統率影響）

### 現行實作摘要
- COMMAND / SP 盧植自帶
- effects[0] `stat` command **addOfCasterStat:0.2** who:ally（全隊）
- effects[1] `lifesteal` val:0.1 scale:command scaleAtPrep（單一 k 表達倒戈+攻心）
- effects[2] `mitig` phys **valPerEnemyCmdPassive:0.03** n:2 nMax:3 scale:command scaleAtPrep
- `_todo`/`_est`: 無

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 幽靈誤殺 / 倍率×1.2 誤讀 | **C清** | 批109 復活 + 批110 全文重建 |
| 敵指揮/被動計數減傷 | **C清** | `valPerEnemyCmdPassive` + `countEnemyCmdPassive` |

### A/B 工單
- 無。曲線族 350 預設不升 B。

### 消費端
- `addOfCasterStat`：stat 分支（批106 濟貧好施 precedent）
- `valPerEnemyCmdPassive`：engine.js ~L6313+, L6447+；`countEnemyCmdPassive` ~L734

---

## 20. 國士將風 ⚠

### 本文
> 戰鬥前 3 回合，使自己及友軍單體獲得先攻（優先行動）和必中（無視規避和抵禦狀態命中目標）狀態，造成的兵刃傷害和謀略傷害提高 10%→20%（受速度影響）

### 現行實作摘要
- COMMAND / rate 1 / prep 1
- effects[0–2]：self amp:0.2 / first / surehit，dur:3，amp scale:speed scaleAtPrep
- effects[3–5]：ally n:1 各一條 amp / first / surehit（**無 sameTargets**）
- 頂層 `_todo` 批145 已清（舊「遺漏友軍」stale）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 友軍單體份額存在 | **C清** | 批 C 已補 effects[3–5] |
| 「自己及友軍單體」同一友軍拿滿三態 | **A建** | 三條 ally n:1 **各自 random**，可 amp→甲、先攻→乙、必中→丙 |

### A 項精確工單

**原文**：「使**自己及友軍單體**獲得先攻和必中…（並）造成的…傷害提高」

**現行偷法**：self 三段綁自己 OK；ally 三段各 `n:1` 獨立 `pickTargets`，**未** `sameTargets`。

**精確建法**（零新原語，對稱以逸待勞/奪魂挾魄）：
1. effects[3] amp who:ally n:1（寫入 mainHitTgts / 或作為錨段）
2. effects[4] first、[5] surehit：加 **`sameTargets:true`**（必要時 n:1）
3. 確認 first/surehit 走通用 dests 且吃 sameTargets（engine dests ~L5956+；stat 先例 sameTargets 批81）

**驗收**：單次 prep，恰好 1 名友軍同時持有 amp+first+surehit；第三人不得只拿到其中一態。

### B 項
- 曲線 350/375：不單獨開 B（全庫慣例）。

---

## 21. 圍師必闕

### 本文
> 戰鬥中，當敵軍群體（2人）處於潰逃或叛逃狀態時壓制敵軍，使敵軍造成的謀略傷害降低19.5%→39%（受統率影響，觸發後每回合遞減1/3），戰鬥第2回合，使敵軍全體進入叛逃狀態（傷害率60%→120%，受武力或智力最高一項影響，無視防禦），持續2回合；自身為主將時，謀略傷害降低值提升至22.5%→45%

### 現行實作摘要
- effects[0] amp enemy n:3 val:-0.39 dmgType:intel scale:command scaleAtPrep  
  **ifEnemyCountHas:{statuses:["潰逃","叛逃"],min:2}** everyRound broadcast  
  **triggerDecayRounds:3** recheckAfterWhen
- effects[1] amp -0.06 ifLeader（差額 top-up → 主將 45%）同閘同衰減
- effects[2] dot name:叛逃 coef:1.2 dur:2 undispellable kindByStat:maxForceIntel pierce when.rounds:**[2]** n:3
- 頂層 `_note` 仍殘留**英文舊抱怨**（「dot 在 prep 太早 / DSL 無 per-effect when」）——**機制上已過期**（批125/135/136）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 壓制方向誤 mitig 我軍 | **C清** | 批125 → amp 敵方 intel |
| 閘門含水攻等泛 dot | **C清** | 批136 白名單僅潰逃/叛逃 |
| 遞減 1/3 | **C清** | triggerDecayRounds:3 |
| 第2回合一次叛逃+無法清除 | **C清** | rounds:[2] + undispellable；非 from:2 每回合重施 |
| 頂層英文 `_note` | **文件 stale** | 非行為近似；第二棒可順手改寫/刪，**非必開 A** |

### A/B 工單
- 無行為工單。可選：清理頂層 stale `_note` 指向批136。

---

## 22. 坐斷東南

### 本文（2024-07-03）
> 自身及友軍單體成功發動普通攻擊後，自身有 37.5%→75% 機率隨機獲得連擊、洞察、先攻、必中、破陣狀態的 1 種，優先獲得不同的狀態，持續 2 回合；自身為主將時，首回合行動前自身有 37.5%→75% 機率隨機獲得連擊、洞察、必中狀態的一種，持續 1 回合

### 現行實作摘要
- type:passive / rate:0.75  
- when:{on:dealtDamage, who:ally, **normalOnly:true**}
- **choices**×5（extra/insight/first/surehit/pierce val:1）+ statusKey + preferUnheld
- **leaderFirstRoundChoice** rate:0.75，候選僅連擊/洞察/必中 dur:1
- effects:[]（狀態全在 choices / leader 欄）
- `_todo`: 無；`_real` 自承批144 完整

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 任意傷害誤觸 | **C清** | normalOnly |
| choices 死欄位 | **C清** | dealtDamageFor 接 pickChoicePreferUnheld |
| 優先不同狀態 | **C清** | statusKey + preferUnheld |
| 破陣 50% | **C清** | val:1 對齊破陣教義 |
| 主將首回合獨立池 | **C清** | leaderFirstRoundChoiceFor ~L7724+ |

### A/B 工單
- 無。（詮釋揭露 a/b 見既有 `_note`，屬工程已決策項，不重開）

---

## 23. 垂心萬物 ⚠ 高優先

### 本文
> 奇數回合有35%→70%機率（受智力影響）使我軍武力最高的武將獲得兵刃傷害提升10%→20%（受智力影響，持續至其下次行動前）：若該武將未處於連擊狀態，則使其對敵軍單體發動一次普通攻擊；若已處於連擊狀態，則改為由自身對敵軍單體造成一次謀略傷害（傷害率94%→188%，受智力影響）。偶數回合有35%→70%機率（受智力影響）治療我軍**2人**（治療率**43%→86%**，受智力影響）。

### 現行實作摘要
- COMMAND rate:**0.7** rateScale:**intel** when.parity:**odd**
- [0] amp maxForce val:0.2 dmgType:phys scale:intel scaleAtPrep dur:1
- [1] proxyNormal srcSel:maxForce ifNoExtra
- [2] proxyHit coef:**1.88** ifHasExtra checkSrcSel:maxForce
- [3] heal everyRound when.parity:even rate:**0.7** coef:**0.94** n:**1** targetSel:minTroop scale:intel  
  （**無 rateScale**）
- [4] strike coef:1 ifProxyTargetIsLeader sameTarget when.on:proxyNormal  
  （**本文無「敵主將額外 100%」字樣**）
- 批145 已修 proxyHit coef 0.9→1.88 與 proxyNormal 事件廣播

### 近似項清單與分類

| 項 | 原文 | 分類 | 說明 |
|---|---|---|---|
| 奇數：連擊/非連擊雙分支 + 188% | — | **C清** | proxyNormal / proxyHit 批52i+145 |
| 奇數 70% 受智力 | — | **C清** | 頂層 rate+rateScale:intel |
| 偶數治療人數 | 「治療我軍**2人**」 | **A建** | 現行 n:**1** + minTroop |
| 偶數治療率 | 「43%→**86%**」 | **A建** | 現行 coef:**0.94**（疑與 94% 謀傷下限混淆） |
| 偶數 70% 受智力 | 「35%→70%（受智力）」 | **A建** | e.rate:0.7 **缺 rateScale:intel**（頂層 rateScale 只綁奇數 when） |
| proxy 命中敵主將 +100% 兵刃 | **本文無** | **建議wiki查證**（先不判死） | 批126 寫入、批145 接線；可能是舊文/他技殘影或未入 wiki 的隱藏句。**禁止第二棒無錨刪改前先查**；若 wiki/卡面皆無 → 再升 A 拆除 |

### A 項精確工單

#### A1. 偶數治療 2 人 + 係數 86%
1. effects[3]：`n:2`（可考慮去掉 targetSel:minTroop，或保留「優先殘血」若 wiki 有；**本文僅「2人」無最低兵力**——建議 **n:2 隨機/預設群體**，勿獨創 minTroop 除非查證）
2. `coef:0.86`（滿級 86%）

#### A2. 偶數機率受智力
1. effects[3] 加 `rateScale:"intel"`（對稱頂層；scaleDiv 沿用預設 350，曲線不另開 B）

#### A3. 主將 +100%（條件）
1. 先 **wiki/卡面查證**「垂心萬物」全文是否含敵主將加傷
2. 有 → 維持 [4] 並在 `_note` 引來源；無 → 刪 effects[4] 與死事件依賴

### 消費端
- proxyNormal/proxyHit：engine.js ~L5922–5945
- proxyNormal 事件廣播：批145 ~L5929+

### 殘留觀察
- amp「持續至其下次行動前」用 dur:1：全庫回合粒度慣例，**不單開 A**（除非 user 要求 action-lock 新原語）。

---

## 24. 大戟士 ⚠ 高優先

### 本文（2024-04-17）
> 將槍兵進階為大戟士：我軍全體武力提高 7→14 點，**進行普通攻擊時**，有 35% 機率對敵軍單體造成兵刃傷害（傷害率 61%→122%）；若張郃統領，則發動機率提高為 40% 且**張郃獲得 22.5%→45% 連擊**

### 現行實作摘要
- type:**command** / rate:0.35 / coef:1.22 / **n:3**
- rateIfLeaderIs:{names:"張郃", rate:0.4}（批145）
- effects[0] stat force +14 who:ally
- extraHits[0] coef:1.22 rate:0.45 ifLeaderIs:張郃（**把「連擊狀態」建成額外一段傷害**）
- 頂層 `_note` **自承** n=3 是「3 人各自可能觸發」的 **EV 代理**，非真普攻掛鉤

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 普攻時 35% 追傷 | 「**進行普通攻擊時**，有 35%…」 | **A建** | command 每回合擲骰 × n:3 EV，**非**每位我軍普攻 instance |
| 張郃 45% 連擊 | 「張郃獲得…**連擊**」 | **A建** | extraHits 再打一段 122%，**不是** `extra`/`連擊` 狀態 |

### A 項精確工單

#### A1. 普攻觸發（禁 everyRound EV）

**精確建法**（反應式，批159 家族可用）：
1. 拆除「頂層 coef + n:3 當 command 每回合火」驅動傷害的路徑（保留 stat +14）
2. 改為效果級或戰法級：  
   `when:{on:"dealtDamage", who:"ally", normalOnly:true}` + rate:0.35（張郃統領時 rate 0.4）  
   + `strike`/`hit` kind:phys coef:1.22 n:1  
   或 `k:"normalRider"` 族（弓腰姬批106 precedent：掛在每次真正普攻 instance）
3. rateIfLeaderIs 應作用在**該反應觸發率**，不是 command 大回合 rate（若仍用 command 殼，需保證不再雙重 fire）
4. **禁止**用 n:3 假裝三人隊期望次數

**grep 證據**：
- dealtDamage + normalOnly：奮矛英姿 / 坐斷東南
- normalRider：engine 弓腰姬路徑
- rateIfLeaderIs 頂層：~L8551–8565（需評估是否改掛效果級 rate / rateIfLeaderIs）

#### A2. 張郃連擊狀態
1. 刪「連擊≈extraHits 一段傷」近似
2. 改：`ifLeaderIs:"張郃"`（或張郃本人 who）`k:"extra"` val 對應連擊、或 `extra` 機率欄位——**以引擎連擊狀態既有建模為準**（坐斷 choices 的 extra；`u` 連擊欄）
3. 本文「獲得 45% 連擊」= 連擊**狀態/機率**，不是「再結算一次大戟士傷害」
4. 若引擎 `extra` 是「多一次普攻」整型/機率，對齊全庫「X% 連擊」讀法（參 user 裁決：X% 獲得狀態優先機率）

**驗收**：
- 3 人隊每人普攻各自 35% 追傷；無人普攻的回合不應憑空 3 次 EV
- 張郃主將時：追傷率 40% + 張郃持有連擊 45%（戰報/狀態列可見連擊，而非僅多一段 122% 兵刃）

---

## 25. 天下無雙

### 本文
> 對敵軍單體發起決鬥，決鬥雙方輪流向對方普通攻擊 3 次，自己率先出手。決鬥途中，雙方不受繳械和震懾狀態影響，並且可以觸發群攻狀態和突擊戰法；自身為主將時，決鬥前使自身受到傷害降低 3.5%→7%（受武力影響），持續 2 回合（發動機率 25%→35%）

### 現行實作摘要
- ACTIVE rate:0.35
- [0] mitig 0.07 scale:force ifLeader dur:2
- [1] duel rounds:3 first:self immune:[disarm,stun] allowSplash allowCharge
- 批145：duel 兩端 `doNormalAttack(..., forcedTgt)` 互鎖

### 分類
| 項 | 分類 |
|---|---|
| coef=3 單向近似 | **C清**（duel 子迴圈） |
| 「向對方」隨機選標 | **C清**（forcedTgt） |
| 主將減傷無 ifLeader | **C清**（批26） |

### A/B 工單
- 無。

---

## 26. 奇兵間道 ⚠

### 本文
> 戰鬥中，自身發動需要準備的主動戰法時，有75%機率（受武力影響）減少1回合準備時間；戰鬥前4回合，自身主動戰法造成的傷害提高15%→30%（受武力影響）；第5回合時，若自身兵力低於50%，獲得22.5%→45%倒戈，直到戰鬥結束；否則自身主動戰法發動率提升3%→6%，直到戰鬥結束。

### 現行實作摘要
- [0] **skipPrep** rate:0.75 rateScale:force dur:1 **everyRound**
- [1] amp 0.3 dur:4 scale:force **activeOnly**
- [2] lifesteal 0.45 everyRound when:{from:5, hpBelow:0.5}
- [3] rateup 0.06 everyRound when:{from:5, hpAbove:0.5}
- 第5回合雙分支：批 A 真條件（非 EV 0.5 折算）**C清**（已知 everyRound 動態重判 vs「第5回合快照」微差已揭露）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 前4回主動+30% | **C清** | activeOnly |
| 低血倒戈 / 高血 rateup | **C清** | hpBelow/hpAbove |
| 準備時 75% 減準備 | **A建** | everyRound 先塞 `skipPrepDur` 資源，≠「**發動需要準備的主動時**」擲骰 |

### A 項精確工單

**原文**：「自身**發動需要準備的主動戰法時**，有75%機率（受武力影響）減少1回合準備時間」

**現行偷法**：each own-round `skipPrep` → `skipPrepDur=1`（再衰減）；消耗點在 prep 分支 `skipPrepDur>0`（engine ~L8644–8653）。未發動準備戰法的回合可能浪費；也非「該次發動」獨立擲骰。

**精確建法**（優先既有原語）：
1. **首選**：`k:"skipPrepChance"` val:0.75——消費端已在 needsPrep 判定時 `rnd() < u.skipPrepChance`（~L8644–8646），語意=發動時擲骰  
2. **缺口**：現 `skipPrepChance` **無 rateScale:force** → 需最小擴充：消費點改 `rnd() < rateScaleOf(u,"force") * chance` 或授予時寫入已縮放值（每回合重算 force 更準）  
3. 去掉 everyRound skipPrep 資源池路徑，避免雙重跳過

**驗收**：無準備戰法的回合不預先「存」skip；每次 prep 擲骰成功進入準備前，獨立 75%×武力曲線判定是否當回合 fire。

---

## 27. 奇計良謀

### 本文（2023-06-14）
> 戰鬥前 3 回合，使敵軍武力最高的武將造成的兵刃傷害降低 16%→32%（受速度影響），使敵軍智力最高的武將造成的謀略傷害降低 16%→32%（受速度影響）

### 現行
- amp -0.32 dur:3 scale:speed scaleAtPrep targetSel:maxForce dmgType:phys
- amp -0.32 … targetSel:maxIntel dmgType:intel

### 分類
| 項 | 分類 |
|---|---|
| 雙 max 篩選 + dmgType | **C清**（批25 R19） |

### A/B 工單
- 無。（曲線 350 不升 B）

---

## 28. 奉令平虜

### 本文
> 戰鬥中，友軍獲得功能性增益時有17.5%→35%機率(受統率影響，自身為主將時基礎值提升至20%→40%)延長1回合:此效果每觸發3次，治療友軍單體(治療率20%→40%，受已損兵力影響)且若友軍智力高於武力則獲得5%→10%攻心，否則獲得5%→10%倒戈，持續1回合

### 現行實作摘要
- 單一 `extendBuff` when.on:**buffed** who:ally  
  rate:0.35 rateLeader:0.4 rateScale:command extendBy:1 counterEvery:3  
  onEveryN: heal ofMissingTroop coef:0.4 + lifesteal 0.1 eventTarget
- 效果級 **`_todo` 仍在**（pool len:196）：block/盾無時長；功能增益清單未經官方逐項驗證

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| buffed 延長 + 每3次治療/攻心倒戈 | **C清**（機制，批64） | ofMissingTroop / rateLeader / eventTarget 綁定 |
| 「功能性增益」外延 | **B錨** | 引擎自定 9 類（insight/first/surehit/dodge/rigorous/extra/pierce/regen/lifesteal）；**建議wiki查證**官方列表 |
| 抵禦/警戒/護盾「延長1回合」 | **B錨** | 次數型/量值型無回合；**建議wiki查證**是否計入及如何延長 |

### B 項錨點需求（嚴禁編清單）

1. **功能性增益官方清單**  
   - 缺：是否含淨化類/抵御/援護/盾等  
   - 取得：日版 wiki 狀態一覽、卡面 tooltip、戰報「延長了XX」行  
2. **抵禦延長語意**  
   - 缺：+1 次？無視？不觸發？  
   - 取得：實戰延長抵禦的戰報

### A 項
- 機制骨架已精確；**不**在無錨下擴 block 廣播。

---

## 29. 奪魂挾魄

### 本文
> 偷取敵軍單體 19→38 點武力、智力、速度、統率（受智力影響），持續 2 回合，可疊加 2 次

### 現行
- 8× stat stackKey perStack ±38 maxStacks:2 scale:intel；敵四維 sameTargets；己四維增益
- 批145 清空 stale `_todo`

### 分類
| 項 | 分類 |
|---|---|
| 可疊加2次 / 點非% / 同目標 | **C清** |

### A/B 工單
- 無。

---

## 30. 奮矛英姿

### 本文
> 每次普通攻擊後，降低敵方15點統率，並將其轉化為自身的武力，直到戰鬥結束；每第4次普通攻擊時，傷害提高100%，並對敵軍全體造成傷害。（注：固定數值，無「受X影響」）

### 現行
- type:**passive**（批142 自 charge 改正）
- [0][1] stat stackKey perStack ±15 when.dealtDamage **normalOnly**
- everyN:{count:4,on:attack} + extraHits coef:1 n:3（AoE）
- `_todo`: 無

### 分類
| 項 | 分類 |
|---|---|
| 誤標 charge 導致每普攻噴 AoE | **C清**（批142） |
| 統率→武力真疊加 | **C清**（stackKey 反應式） |
| 每4次 100% 全體 | **C清**（everyN+extraHits） |

### A/B 工單
- 無。

---

## 結尾統計

| 分類 | 筆數（戰法） | 戰法列表 |
|---|---|---|
| **純 C清** | 9 | 十二奇策、十勝十敗、國之楨榦、圍師必闕、坐斷東南、天下無雙、奇計良謀、奪魂挾魄、奮矛英姿 |
| **含 A建** | 5 | 合軍聚眾、國士將風、垂心萬物、大戟士、奇兵間道 |
| **含 B錨** | 1 | 奉令平虜 |
| **建議wiki查證（未升格）** | 2 議題 | 垂心萬物·敵主將+100%；奉令平虜·功能增益清單/抵禦 |

| 優先 | 戰法 | 理由 |
|---|---|---|
| **高** | 垂心萬物 | 偶數段 n/coef 與本文直接矛盾（真錯級） |
| **高** | 大戟士 | 普攻觸發 EV + 連擊語義雙假 |
| 中 | 合軍聚眾 | 休整原語錯族 |
| 中 | 國士將風 | sameTargets |
| 中 | 奇兵間道 | skipPrep 時點 |
| 中 | 奉令平虜 | B 清單 |
| 低 | 其餘 9 | pool 標記滯後為主 |

**pool 滯後提醒**：多筆 `_todo`/`todo:true` 已在歷史批次清空行為缺口但 pool 仍標 A_build（十二奇策、國士將風、圍師必闕、坐斷東南、天下無雙、奪魂挾魄、奮矛英姿等）——第二棒對 **C 列** 以「清空 pool + 確認無 `_approx`/`_est` 殘留」為主，勿重做。

---

## 新原語彙總（本 chunk 預估；第二棒可合併既有）

| 原語/改動 | 用途 | 既有？ | 說明 |
|---|---|---|---|
| `regen` 置換 `heal` | 合軍聚眾 | **既有** | 休整具名化 |
| `sameTargets` on first/surehit | 國士將風 | **既有** | 友軍三態同人 |
| heal n/coef/rateScale 資料修正 | 垂心萬物 | 資料 only | 無新原語 |
| 普攻反應追傷（dealtDamage normalOnly 或 normalRider） | 大戟士 | **既有家族** | 拆 EV n=3 |
| 張郃 `extra`/連擊狀態 | 大戟士 | **既有** | 取代 extraHits 假連擊 |
| `skipPrepChance` + **force rateScale** | 奇兵間道 | 半既有 | 消費端擴 scale；或每回合重寫 chance |
| （可選）拆除 ifProxyTargetIsLeader | 垂心萬物 | — | **僅 wiki 否證後** |

**不需要**為本 chunk 新造：danyangFill / resourceMitig / globalPoolShare 等批159 原語。

---

## B錨 · 建議 wiki 查證名單

| 戰法 | 查什麼 | 升格條件 |
|---|---|---|
| **垂心萬物** | 全文是否含「proxy/普攻命中敵主將後額外兵刃 100%」或等價句 | 有→維持 A 接線並引源；**無→A 拆除 effects[4]** |
| **奉令平虜** | 「功能性增益」官方列表；抵禦/護盾/警戒是否觸發延長、延長語意 | 列表到位→對齊廣播白名單；抵禦有定義→再 A 建次數型 |
| （可選）**大戟士** | 張郃「45% 連擊」是狀態機率還是「大戟追傷再動一次」 | 若 wiki 寫成追傷二段，則 A2 改寫，不硬套 extra |
| （可選）**合軍聚眾** | 休整是否可被驅散/延長（確認 regen 具名必要） | 通常不必等 wiki，全文已寫「休整狀態」 |

**曲線族 350/375**：本 chunk 國士將風 / 奇計良謀 / 奇兵 amp 等——**wiki 通常查不到除數**；維持「需實測樣本」觀察，**不進 B 工單**（與 chunk1 一身是膽 / ledger 曲線處理一致）。

---

## 第二棒施工順序建議

1. **垂心萬物** A1+A2（資料三行級，零引擎）→ 並行 wiki 垂心主將句  
2. **國士將風** sameTargets（資料）  
3. **合軍聚眾** heal→regen（資料 + 斷言 tick）  
4. **奇兵間道** skipPrepChance 路徑（小引擎）  
5. **大戟士** A1+A2（機制級，需斷言：按普攻次數觸發 / 連擊狀態）  
6. **奉令平虜** 等 wiki；C 列清 pool  

**閘門期望**（動刀後）：`lint_tactics.py`、`sgz.py test`、相關 JS smoke；大戟士/垂心建議 mutation 斷言。

---

## 校準自檢（對齊 ledger 教訓）

| 檢查 | 本報告做法 |
|---|---|
| 缺錨不判死 | 垂心主將+100%、奉令清單 → **建議wiki查證** |
| 機制可建係數可留 | 大戟士觸發機制 A；連擊% 本文有 45% 不缺錨 |
| 歷史大批次舊戶 | 十二奇策/圍師/垂心/奮矛：C 為主，垂心仍挖出偶數段真錯 |
| 消費端證據 | 各 A 筆附 engine 行號/先例 |
| 反應式 ≠ everyRound 近似 | 大戟士、奇兵 skipPrep 明確反對 EV/每回合資源偽裝 |
