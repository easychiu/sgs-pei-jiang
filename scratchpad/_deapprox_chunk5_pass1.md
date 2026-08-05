# 禁近似戰役 · 批163 chunk5 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 61–75 筆（`items[60..74]`，共 15 戰法）
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（本 15 筆無逐名新裁決）
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk4_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk4_ledger.md`（擊其惰歸/文武雙全/梳妝/槍舞/死戰/毒泉 A 全落地；桃園 B 維持；新原語 armWatch/requireWatch/mutualStrike/fireSettleBurst+dispel 掛點/clearCasterCdOnBurst/rateMaxCommand/normalOnly/chargeConsumedThisAtk）
  - **權威資料**: 雙引擎共用 `docs/data/tactics_parsed.json`（`sgz.py` `DATA=docs/data`；`docs/app.js` fetch 同路徑）。根目錄 `data/tactics_parsed.json` **多筆滯後**（水淹/江天/決水/火神/燕人/獅子/疾風/白馬/監統等），**禁止**以根目錄檔作現行行為依據
  - **本文**: `data/tactics.json` effectText
  - **新可用原語**(chunk4 落地 + 既有可複用): `armWatch`/`requireWatch`/`resolveArmedWatch` / `mutualStrike` / `fireSettleBurst`+`dispelTriggersBurst` / `clearCasterCdOnBurst` / `rateMaxCommand` / `settle.normalOnly` / `chargeConsumedThisAtk`；另本 chunk 相關既有: `dotBurstNow`/`ifCasterStackAtLeast`/`skipPrepFirstRound`/`coefWhen`/`viaMainFire`/`timesRandom`/`nIfLeaderIs`/`coefWhenLeader`/`perHit`+`hitIndex`/`extendAllyAppliedDebuff`/`bonusStackIfTargetHas`/`countActiveBuffTypes`/`maxPerRound`/`eitherK`/`dynamicKind`

## 範圍名單（pool items[60..74]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 61 | 水淹七軍 | false | true | A_build |
| 62 | 江天長焰 | false | true | B_anchor |
| 63 | 決水潰城 | false | true | A_build |
| 64 | 淑懿之德 | false | true | A_build |
| 65 | 深藏若虛 | false | true | A_build |
| 66 | 溯江搖櫓 | false | true | A_build |
| 67 | 潛龍陣 | false | true | A_build |
| 68 | 火神英風 | false | true | A_build |
| 69 | 無當飛軍 | false | true | A_build |
| 70 | 燕人咆哮 | false | true | A_build |
| 71 | 獅子奮迅 | false | true | A_build |
| 72 | 疾風驟雨 | false | true | A_build |
| 73 | 白毦兵 | false | true | A_build |
| 74 | 白馬義從 | false | true | A_build |
| 75 | 監統震軍 | false | true | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 61 | 水淹七軍 | 1–2 殘 | **A×1**（stack.per 雙載同一「易傷」子句；amp n 2 vs 2–3）；多相主幹 **C** | 中 |
| 62 | 江天長焰 | 1B | **B** 主將「長焰合計 5 層再發一次」讀法無錨；本體長焰/必發謀傷 **C** | **高**(錨) |
| 63 | 決水潰城 | 1 | **A** 「破壞(禁用裝備)」零原語；水攻+首回跳 prep **C** | **高** |
| 64 | 淑懿之德 | 2 | **A×2** 每種功能性狀態 ×3% 屬性；謀傷 coef×狀態數；R3 窗 **C** | **高** |
| 65 | 深藏若虛 | 0 殘留 | **C** timesRandom 1–3 + 控制互斥 mitig | 低 |
| 66 | 溯江搖櫓 | 1–2 | **A** 造成傷害控 maxPerRound 未掛；counter 鎖攻擊者≠「敵軍單體」 | 中 |
| 67 | 潛龍陣 | 2A(+B) | **A** 副將觸發主將效果；**A/B** 主將有主將效果則沒收+屬性改 5% | **高** |
| 68 | 火神英風 | 0 殘留 | **C** 批153 新版 R2–4 攻擊+治療 / R5+ 武力；pool 滯後 | 低 |
| 69 | 無當飛軍 | 0 殘留 | **C** nIfLeaderIs 王平全體；舊 66% 降傷為誤讀 | 低 |
| 70 | 燕人咆哮 | 0 殘留 | **C** whenLeader+coefWhenLeader 0.88 | 低 |
| 71 | 獅子奮迅 | 0 殘留 | **C** rateup15% + 叛逃 pierce + kindByStat maxForceIntel | 低 |
| 72 | 疾風驟雨 | 1 | **A** 逐 hit +6% 仍用 coef0.84 **EV 均值**；禁療第3次 **C** | **高** |
| 73 | 白毦兵 | 0 殘留 | **C** 攻心+charge+陳到 topup | 低 |
| 74 | 白馬義從 | 0 殘留 | **C** 公孫瓚 first/rateup dur4+speed 縮放 | 低 |
| 75 | 監統震軍 | 2–3 | **A** 選標誤 mostDamaged；無「無人弱體→治療」分支；延長含混亂 | **高** |

**曲線族（350/375）**: 水淹 amp / 江天 amp scale 等未經實測——**不單獨升格 B**（chunk1–4 慣例）。

**chunk4 新原語對本 chunk**: `armWatch`/`mutualStrike`/`fireSettleBurst`/`rateMaxCommand`/`normalOnly`/`chargeConsumedThisAtk` 等 **無直接消費缺口**（本 15 筆無「下回合行動前 if/else 窗」「敵方互攻」「猛毒 settle 淨化爆發」同構）。可複用族: `maxPerRound`（溯江）、`countActiveBuffTypes`（淑懿）、`coefWhenLeader`（燕人已接）、`perHit`（疾風禁療已接）。

---

## 61. 水淹七軍 ⚠ 中優先

### 本文（data/tactics.json）
> 對敵軍群體（2 人）施加水攻效果（傷害率 48%→96%，受武力影響，自身為主將時，傷害率提升至 54%→108%），持續 2 回合；第二次及之後施放前，使敵軍群體（2-3 人）受到兵刃傷害提升 10%→20%（受武力影響），持續 1 回合；第三次及之後施放時，有 40% 機率（受武力影響）立即結算敵軍全體的水攻傷害（不清除狀態）；第四次施放後，對有水攻狀態的敵軍造成兵刃傷害（傷害率 104%→208%）

### 現行實作摘要（docs）
- ACTIVE / rate 0.5 / coef:0 / n:2
- effects[0] `dot` enemy coef:0.96 **coefLeader:1.08** dur:2 n:2（水攻）
- effects[1] `amp` enemy val:0.2 dmgType:phys scale:force **ifCasterStackAtLeast:1** n:2 dur:1
- effects[2] `stack` self per:0.1 max:3 stackPer:cast dmgType:phys
- effects[3] `dotBurstNow` 水攻 rate:0.4 rateScale:force **ifCasterStackAtLeast:2** stageName:水淹七軍-軍神
- extraHits[0] coef:2.08 ifTargetHas:水攻 **ifCasterStackAtLeast:3** stageName:水淹七軍-決戰
- 頂層 `_todo`: **docs 已清空**（批146 確認批62 已建 dotBurstNow/ifCasterStackAtLeast；根目錄 data 檔仍殘 stale _todo——忽略）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 水攻 96%/主將 108% | 第一句 | **C清** | 單 dot+coefLeader（批64 修雙 dot 去重 bug） |
| 第2+ 次敵方兵刃易傷 20% | 「第二次及之後…提升 10%→20%」 | **C清**(閘門) / **A建**(雙載) | ifCasterStackAtLeast:1 閘門正確；但 stack.per:0.1 又給 **施法者輸出** +10%/層，與「敵軍受到…提升」同句雙載，且 10%→20% 為**等級曲線**非每層遞增 |
| 易傷目標 2–3 人 | 「敵軍群體（2-3 人）」 | **A建** | amp 僅 n:2，無 nMax:3 |
| 第3+ 次 40% 即結算不清除 | 第三句 | **C清** | `dotBurstNow`+ifCasterStackAtLeast:2+rateScale force |
| 第4+ 次 208% 有水攻 | 第四句 | **C清** | extraHits+ifCasterStackAtLeast:3+ifTargetHas 水攻 |

### A 項精確工單

#### A1 — 消除 stack.per 對「敵方易傷」的雙載

**原文**：「使**敵軍群體**受到兵刃傷害提升 10%→20%」（滿級=固定 20% 易傷，非施法者自增傷）

**現行偷法**：amp(enemy,0.2) 已正確表達易傷；stack.per:0.1 另把施法者自身 phys 輸出每層 +10%（至多 +30%），等於同句機制做了兩遍且對象錯誤。

**精確建法**：
1. 保留 `stackPer:"cast"` 作為施放次數計數器（供 ifCasterStackAtLeast 閘門）
2. **`per:0`**（或等價「純計數、不進 amp 輸出」）——計數與傷害脫鉤
3. 易傷只留 effects[1] amp val:0.2 + ifCasterStackAtLeast:1 + dmgType:phys + scale:force
4. amp 補 **n:2 / nMax:3**（對齊「2-3 人」）

**禁**：用 EV「平均疊層」或保留雙通道「略高估但有 note」。

**grep 證據**：
- `ifCasterStackAtLeast` / `applyStackCast`：`docs/engine.js` ~L3952–3960, ~L5012；amp 段 _note 批105 時序
- `dotBurstNow`：~L7087–7099
- extraHits stageName：批105

**驗收**：第1 次施放無敵方易傷、施法者無 stack 增傷；第2 次起敵 2–3 人 +20% 兵刃易傷；施法者輸出不因 stack.per 額外爬升；第3/4 次門檻行為不變。

### B 項
- 無（各百分比/次數門檻本文齊；曲線 350/375 不單開 B）。

### 消費端
- stack / amp / dotBurstNow / fireExtraHits：見上

---

## 62. 江天長焰 ⚠ 高優先(錨)

### 本文
> 戰鬥中，每回合開始時對敵軍全體施加1層「長焰」（若敵軍已處於灼燒或水攻狀態，則有50%機率額外疊加1層）；每1層長焰使敵軍受到的謀略傷害提高2%→4%。自身回合時，對隨機敵軍單體造成一次謀略傷害（傷害率50%→100%，受智力影響）。自身為主將時，敵軍全體長焰每達到5層，有35%機率（受智力影響）使該次謀略傷害再次發動一次。

### 現行實作摘要
- COMMAND / coef:1 / rate:1 / n:1（批146 自舊版 146%×50% 漂移重建）
- effects[0] amp enemy everyRound+broadcast stackKey perStack:0.04 dmgType:intel scale:intel scaleAtPrep；**bonusStackIfTargetHas** {灼燒,水攻} rate:0.5
- **無** 主將「合計 5 層再發一次」任何建模
- `_todo`: 批146 明確 B 式讀法分歧 + 缺「敵方全體疊層加總」讀取

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 每回合開始全隊 +1 長焰 | 首句 | **C清** | everyRound+broadcast+stackKey |
| 灼燒/水攻 50% 額外 +1 | 括號 | **C清** | bonusStackIfTargetHas（批146 新原語） |
| 每層 +4% 謀略易傷 | 「每1層…2%→4%」 | **C清** | perStack:0.04；曲線族不單開 B |
| 自身回合 100% 隨機單體謀傷 | 「自身回合時…50%→100%」 | **C清** | coef:1 rate:1（非舊 0.5×1.46） |
| 主將 + 敵全體長焰達 5 層 → 35% 再發 | 末句 | **B錨** | 完全未建 |

### A 項
- **暫無**（B 升格前禁擅自選讀法 A/B 實作，見下）。

### B 項錨點需求（**建議 wiki/戰報查證**）

1. **「敵軍全體長焰每達到 5 層」聚合語意**
   - 缺：加總全隊各人長焰層？還是「任一敵人 ≥5」？還是「每人各自」？
   - 缺：讀法 A（每新跨 5/10/15… 各擲一次，需已消耗門檻）vs 讀法 B（只要總層 ≥5，每次主段傷害皆 35% 再發，層數更高不加次數）
2. **35% 受智力影響的縮放曲線**（有數字本體；縮放除數可後補，不單開 B）
3. 取得：日文 wiki 周瑜/SP 周瑜頁、實測戰報（主將、敵 3 人長焰層分佈 vs 再發次數）

**升格後 A 草稿**（勿在無錨時動工）：
- amp 掛 `stackId:"長焰"` 寫入 `ampLayersById`
- 新閘 `ifEnemyTeamStackSumAtLeast:{id,n:5}` + `ifLeader` + rate 0.35 rateScale:intel → extraHits sameTarget 或 re-fire 主 coef
- 讀法 B 較易（每發主段擲骰）；讀法 A 需 thresholdConsumed 狀態

### 消費端
- bonusStackIfTargetHas：engine 批146
- 敵方 stack 加總：**無**既有讀取（ifCasterStackAtLeast / ifStackIdAtLeast 皆 caster 側）

---

## 63. 決水潰城 ⚠ 高優先

### 本文
> 準備 1 回合，對敵軍群體（2-3人）造成破壞（禁用裝備）狀態及水攻狀態，每回合持續造成傷害（傷害率 56%→112%，受智力影響），持續 2 回合，若該戰法首回合發動則無需準備

### 現行實作摘要
- ACTIVE / prep:1 / rate:0.45 / coef:0 / n:2 nMax:3 / **skipPrepFirstRound:true**
- effects[0] dot enemy coef:1.12 dur:2 n:2 nMax:3（水攻）
- `_todo`: 「破壞(禁用裝備)」無原語

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 準備 1 / 首回合免 prep | 首尾句 | **C清** | prep:1 + skipPrepFirstRound（批89） |
| 水攻 DoT 112% 2 回合 2–3 人 | 中段 | **C清** | 純 dot；頂層 coef 已歸零（批45 雙重計算修） |
| 破壞（禁用裝備） | 「造成破壞（禁用裝備）狀態」 | **A建** | **完全未建**（全庫同缺口：挫銳類「破壞」亦缺） |

### A 項精確工單

#### A1 — 破壞 / 禁用裝備狀態

**原文**：與水攻並列的獨立狀態「破壞（禁用裝備）」

**現行偷法**：零；DOT_NAME 表只掛水攻名。

**精確建法**（需新原語，禁用「略降統率/略 pierce」頂替）：
1. 新狀態 `k:"destroyEquip"` / `equipDisable`（或具名 status）
2. 消費端：目標裝備加成（eq 帶來的 stat/特效）在狀態期間不生效；或引擎現有 eq 管線設 `u.equipDisabled` 閘
3. 與水攻 **同目標池**（sameTargets / 同 n:2–nMax:3）
4. dur 與水攻一致 2 回合（本文未寫破壞另有時長 → 同句「持續 2 回合」涵蓋）

**grep 證據**：
- `_todo` / engine_limitations / 兵法陣「破壞」同缺：`docs/data/tactic_corrections.json` 挫銳/決水
- skipPrepFirstRound：`docs/engine.js` ~L8878–8892

**驗收**：中水攻且 equip 加成被關；無破壞時 eq 正常；首回合發動無 prep 延遲。

### B 項
- 無（112%/2–3 人/首回跳 prep 本文齊）。若「禁用裝備」精確範圍（只關裝備主動？含兵書？）wiki 無則 **可選** 查證，不阻塞 A 骨架。

---

## 64. 淑懿之德 ⚠ 高優先

### 本文
> 戰鬥中，我軍主將每擁有1種功能性狀態，使其智力、統率提升1.5%→3%（受智力影響）；第3回合起，每回合有25%→50%機率（受智力影響）使其對敵軍單體造成1次謀略傷害（傷害率12.5%→25%×功能性增益狀態數）

### 現行實作摘要
- COMMAND / coef:0.25 / rate:0.5 / rateScale:intel / when:{from:3}
- effects[0][1] stat leader intel/command mult:1.03 scale:intel alwaysOn scaleAtPrep（**固定 3%，當 1 種狀態**）
- `_todo`: 每種功能性狀態 stacking 未建；when.from:3 假警報已刪

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| R3+ 50% 謀傷 25% | 第二句機率+窗 | **C清** | when.from:3 + rateScale + coef 0.25 |
| 屬性 +3%×狀態種類數 | 「每擁有1種…提升…3%」 | **A建** | 固定 mult:1.03（僅 N=1）；**資料未接** multPerBuffType |
| 謀傷 25%×狀態種類數 | 「25%×功能性增益狀態數」 | **A建** | 固定 coef:0.25（僅 N=1） |

### A 項精確工單

#### A1 — 主將屬性 × 功能性狀態數

**原文**：「每擁有 1 種功能性狀態，使其智力、統率提升 1.5%→3%」

**現行偷法**：flat 1.03 alwaysOn，與狀態數無關。

**精確建法**：
1. 引擎已有 `countActiveBuffTypes`（9 家族：連擊/洞察/先攻/必中/破陣/規避/嚴密/休整/攻心倒戈）
2. **sgz.py 已有** `e.multPerBuffType` 分支（批126，`1+per*N`）；**engine.js 無同名分支** → 第二棒須 **雙引擎對稱** 後再接資料
3. 資料：stat 兩段改 `multPerBuffType:0.03`（或 mult:1 + 動態），who:leader，每回合重算（**注意** scaleAtPrep 鎖定與「狀態數動態」衝突——屬性 base 可 prep 鎖 scale，**層數 N 必須每回合/每次 buffed 重算**，不可 prep 鎖死 N=0）
4. 建議掛 `on:"buffed"` 或 everyRound 刷新 leader 的 mod，避免只在 prep 拍一次快照

**禁**：用期望狀態數 EV 折成固定 6%/9%。

#### A2 — 謀傷 coef × 狀態數

**原文**：「傷害率 12.5%→25%×功能性增益狀態數」

**精確建法**：
1. 新或既有：`coefPerBuffType:0.25`（主 fire 前 `coef_eff = 0.25 * countActiveBuffTypes(leader)`）
2. N=0 時傷害 0（或跳過 fire）——需確認本文「×狀態數」在 0 狀態是否仍擲骰（建議 0 傷）
3. 計數對象=**我軍主將**（who:leader），非 caster 自己（若淑懿掛副將）

**grep 證據**：
- `countActiveBuffTypes`：engine.js ~L795–817
- `multPerBuffType`：僅 `sgz.py` ~L7557–7569；**JS 缺**
- `addPerBuffType` / `rateBonusPerBuffType` / 弓腰姬 `bonusPerBuff`：可作 shape 參考，但 stat 乘算與主 coef 乘算仍須接線

**驗收**：主將 0 種功能性 → +0% 屬性且謀傷 0；3 種 → +9% 智/統且謀傷 75%；R1–2 無謀傷擲骰；屬性從開戰即隨狀態變動。

### B 項
- 無（3%/25%/50% 本文齊）。「功能性狀態」清單以引擎 9 家族為準（弓腰姬/奉令平虜同源），除非 user 另裁。

---

## 65. 深藏若虛

### 本文
> 戰鬥中，每回合治療自身 1-3 次（治療率 19.5%→39%，受智力影響）並有 17.5%→35% 機率（受智力影響）使自身 1 回合內受到傷害降低 10%→20%（受智力影響，若自身行動時處於控制狀態，基礎值提升至 17.5%→35%）。

### 現行實作摘要
- PASSIVE
- heal self coef:0.39 scale:intel **timesRandom:[1,3]**
- mitig 0.2 rate:0.35 everyRound ifTargetHasNot 控制四態 + rateScale
- mitig 0.35 rate:0.35 everyRound ifTargetHas 控制四態（互斥全值）
- 無 `_todo`

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 1–3 次治療 | **C清** | timesRandom 批89 |
| 35% 減傷 20% / 控制時 35% | **C清** | 雙 mitig 互斥 + everyRound |
| 數值滿級 | **C清** | 與本文一致 |

### A/B 工單
- 無。第二棒：清 pool 滯後 `todo`。

---

## 66. 溯江搖櫓 ⚠ 中優先

### 本文
> 戰鬥中，每回合有 25%→50% 機率淨化自身，自身造成傷害時，有 17.5%→35% 機率使隨機敵軍單體進入計窮或震懾狀態，持續 1 回合，每回合最多觸發 1 次，受到傷害時，有 30%→60% 機率對敵軍單體造成對應類型的傷害（傷害率 25%→50%，受對應屬性影響）；自身為主將時，淨化的觸發機率提高 5%→10%

### 現行實作摘要
- PASSIVE / coef:0
- effects[0] eitherK silence|stun rate:0.35 when.on:dealtDamage randomTarget（**無 maxPerRound**）
- effects[1] counter coef:0.5 prob:0.6 **dynamicKind:true**（鎖**攻擊者**）
- effects[2] dispel self rate:0.5 rateLeader:0.6 everyRound
- docs 無 `_todo`（批146 清 stale）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 每回合淨化 50%/主將 60% | 首句+主將 | **C清** | dispel+rateLeader+everyRound |
| 造成傷害→計窮或震懾 35% | 「自身造成傷害時…」 | **C清**(掛鉤) / **A建**(上限) | when.on:dealtDamage+eitherK 已掛；**缺「每回合最多 1 次」** |
| 受傷→對應類型 50% | 「受到傷害時…對敵軍單體」 | **A建**(選標) | counter 僅回擊**攻擊者**；原文「敵軍單體」可為隨機；dynamicKind **C** |

### A 項精確工單

#### A1 — 控場 maxPerRound:1

**精確建法**：effects[0] 補 `maxPerRound:1`（既有 reactFireCount / 反應式 maxPerRound，批58/64）。

**驗收**：同回合造成 3 次傷害最多上 1 次控。

#### A2 — 受傷反傷選標（可選並行）

**精確建法**：若嚴格「隨機敵軍單體」→ 不用 counter 鎖 src；改 `when.on:damaged` + hit 隨機敵 + dynamicKind 自來襲 kind。若實測/wiki 證實鎖攻擊者，則標 C 並改 note。

**grep**：counter maxPerRound ~L2388；onDeal maxPerRound ~L4252–4271

### B 項
- 無（數字齊）。A2 若需戰報確認選標可標可選 wiki。

---

## 67. 潛龍陣 ⚠ 高優先

### 本文（2023 增強版）
> 我軍三名武將陣營均不相同時，主將提升 7.5%→15% 武力、智力、速度、統率，造成傷害降低 15%，副將造成傷害提高 7.5%→15%，受到傷害降低 7.5%→15% 且可以觸發戰法的主將效果；若我軍主將的任意戰法擁有主將效果，使其失去該效果且屬性提升值降低為 2.5%→5%

### 現行實作摘要
- FORMATION→command / teamGate.factions:allDiff
- 主將 self：四維 mult 1.15 + amp -0.15
- 副將 subs：amp +0.15 + mitig 0.15
- **未建**：副將觸發主將效果；主將有主將效果則沒收+屬性改 5%
- `_todo`: 僅後者

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 三營不同 teamGate | 前提 | **C清** | factions:allDiff |
| 主將 +15% 四維 / 輸出 -15% | 主將段 | **C清** | self stat+amp |
| 副將輸出 +15% / 減傷 15% | 副將段 | **C清** | who:subs（批24 修 ally 相抵 bug） |
| 副將可觸發戰法主將效果 | 「且可以觸發…主將效果」 | **A建** | **完全未建**（_todo 未寫此句） |
| 主將若有主將效果則失去 + 本陣屬性改 5% | 末句 | **A建** + **B錨**(定義) | 完全未建 |

### A 項精確工單

#### A1 — 副將「視同可觸發主將效果」

**原文**：副將「可以觸發戰法的主將效果」

**精確建法**：
1. 陣生效時對兩名副將設 `u.treatAsLeaderForEffects=true`（或 `leaderEffectProxy`）
2. 所有 `ifLeader` / `coefLeader` / `rateLeader` / `ifLeaderIs`（身份向）在判斷 `allies[0]===caster` 處改為「主將 **或** treatAsLeader」
3. **小心** ifLeaderIs「必須是某武將且為主將」具名語意——潛龍要的是「主將專屬分支對副將也開」，未必讓副將假扮主將名稱；建議只放寬 **ifLeader/coefLeader/rateLeader/whenLeader** 族，ifLeaderIs 具名仍看真實主將
4. 零回歸：無潛龍時行為不變

#### A2 — 主將戰法含主將效果 → 沒收 + 本陣屬性 15%→5%

**精確建法**：
1. 開戰掃描主將自帶+傳承戰法 effects/頂層是否含「主將效果」標記（見 B）
2. 若有：屏蔽那些效果（或 runtime 閘掉 ifLeader 分支）；潛龍四維 mult 改 **1.05**（非 1.15）
3. 主將 amp -15% 等是否同步削弱：本文只說「屬性提升值降低為 5%」，**輸出 -15% / 副將段維持**（按字面）

### B 項錨點（**建議 wiki 查證**）

1. **「主將效果」判定清單**：哪些戰法/欄位算（僅 ifLeader？含 rateLeader？含「自身為主將時」純文字？）
2. 「使其失去該效果」是去掉主將**全部**主將分支還是只關掉潛龍在意的那類？
3. 升格後 A2 才能免猜測掃描規則

### 消費端
- teamGate / who:subs：批24
- ifLeader 判斷散落 applyEffects / fire 主迴圈——A1 為橫切改動

---

## 68. 火神英風

### 本文（2022 增強版）
> 戰鬥開始第2～4回合，自身每回合有25%→50%機率（受武力影響）對敵軍全體發動兵刃攻擊（傷害率79%→158%）並治療我軍全體（治療率79%→158%，受武力影響）；第5回合起，我軍全體武力提升10→20點（受武力影響）

### 現行實作摘要（docs，批153 機制級重建）
- COMMAND / coef:1.58 / rate:0.5 / rateScale:force / n:3 / **coefWhen:{from:2,until:4}**
- heal ally 1.58 n:3 scale:force **viaMainFire:true**（與攻擊同骰）
- stat force add:20 n:3 scale:force when:{from:5}
- 無 `_todo`；已移除舊 rateLeader/灼燒加倍/舊 when 窗

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| R2–4 50% 全體 158% 兵刃 | **C清** | coefWhen+rateScale |
| 同骰治療全體 | **C清** | viaMainFire |
| R5+ 武力 +20 | **C清** | e.when.from:5；無頂層 t.when 衝突 |
| 舊版必中/免疫虛弱 | **不適用** | 原始版本段，現行以 2022 增強為準 |

### A/B 工單
- 無。清 pool 滯後。根目錄 data 檔仍是舊版——**勿回寫舊 0.15/1.42**。

---

## 69. 無當飛軍

### 本文
> 將弓兵進階為矢不虛發的無當飛軍：我軍全體統率、速度提高11點→22點，首回合對敵軍群體（2人）施加中毒狀態，每回合持續造成傷害（傷害率40%→80%，受智力影響），持續3回合；若王平統領，則改為對敵軍全體施加中毒狀態（傷害率40%→80%，受智力影響）。

### 現行實作摘要
- TROOP / stat command+speed +22 ally
- dot enemy 0.8 dur:3 n:2 **nIfLeaderIs:{names:王平,n:99}**
- 無 `_todo`（批146 清「66% 降傷」誤讀）

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 統率/速度 +22 | **C清** | |
| 中毒 2 人 80% / 王平全體 | **C清** | nIfLeaderIs；傷害率兩支相同 |
| 首回合施加 | **C清** | TROOP/command prep 一次套用 |

### A/B
- 無。清 pool。

---

## 70. 燕人咆哮

### 本文（2023 增強）
> 戰鬥第 2、4 回合，對敵軍全體造成兵刃攻擊（傷害率 52%→104%），若目標處於繳械或計窮狀態，則使目標統率降低 25%→50%，持續 2 回合；自身為主將時，第 6 回合對敵軍全體發動兵刃攻擊（傷害率 44%→88%）

### 現行實作摘要
- PASSIVE / coef:1.04 / n:3 / when.rounds:[2,4]
- **whenLeader.rounds:[6]** + **coefWhenLeader:0.88**
- stat command mult:0.5 dur:2 ifTargetHas:[disarm,silence]（OR 單段，避免雙乘）
- extraHits:[]（主段 coef 切換即可）

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| R2/4 104% 全體 | **C清** | |
| 繳械或計窮 → 統率×0.5 | **C清** | 陣列 OR |
| 主將 R6 88% | **C清** | coefWhenLeader 引擎批52/125 已接 |

### A/B
- 無。清 pool。**禁止**再拿 whenLeader 卻不設 coefWhenLeader（會回到 104% 錯值）。

---

## 71. 獅子奮迅

### 本文
> 對敵軍群體（2-3人）造成兵刃傷害（傷害率59%→118%）並使自身主動戰法發動機率提高7.5%→15%，持續2回合；且有50%機率使目標陷入2回合叛逃狀態（每回合持續造成傷害，傷害率51%→102%，受武力或智力最高一項影響，無視防禦）

### 現行實作摘要
- ACTIVE / coef:1.18 / rate:0.35 / n:2 nMax:3
- rateup self val:**0.15** dur:2
- dot 叛逃 coef:1.02 rate:0.5 pierce **kindByStat:maxForceIntel** sameTargets n:2 nMax:3
- 無 `_todo`

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 118% 群體 + rateup 15% | **C清** | val 已從 0.1 修回 0.15 |
| 50% 叛逃 102% 無視防禦 武智較高 | **C清** | pierce + kindByStat（批150；非死 scale） |

### A/B
- 無。清 pool。

---

## 72. 疾風驟雨 ⚠ 高優先

### 本文
> 隨機對敵軍單體造成3→4次兵刃攻擊(傷害率39→78%，每次提升6%)，第3次攻擊時額外附帶禁療狀態，持續1回合。

### 現行實作摘要
- ACTIVE / coef:**0.84** / rate:0.4 / n:3 nMax:4 / hitsRepeat / effectsPerHit
- healblock perHit hitIndex:2（第 3 擊）
- `_todo`: 逐 hit +6% 精確遞增仍缺；禁療已真建

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 3–4 次獨立選標 | 多段 | **C清** | hitsRepeat |
| 第 3 次禁療 | 「第3次攻擊時…禁療」 | **C清** | perHit+hitIndex:2（批146） |
| 每次 +6% 遞增 | 「每次提升6%」 | **A建** | **coef:0.84 = 三次均值 EV**（78/84/90 之均）；非逐 hit 陣列 |

### A 項精確工單

#### A1 — per-hit coef 陣列（禁 EV）

**原文**：滿級第 1 擊 78%，其後每擊 +6pp → 78% / 84% / 90% / 96%（第 4 擊）

**現行偷法**：單一 t.coef=0.84 均值攤還——**禁近似令下屬 EV 折算，一律 A 建**。

**精確建法**：
1. 新原語建議：`hitCoefs:[0.78,0.84,0.90,0.96]` 或 `coef:0.78` + `coefPerHitAdd:0.06`
2. hitsRepeat 迴圈第 i 次 `coef_eff = hitCoefs[i] ?? last`
3. **不可**沿用 perHit+hitIndex（那是 on/off，不是每索引不同 coef）
4. 與 n/nMax 隨機次數相容（只取前 k 個 coef）

**grep**：hitsRepeat 主迴圈 ~L9050+；coefFromStack/coefLeader 僅條件覆寫非索引

**驗收**：4 連擊傷害嚴格遞增；禁療僅第 3 段；期望總傷 ≠ 0.84×次數 的「假平坦」。

### B 項
- 無。

---

## 73. 白毦兵

### 本文（2024 增強）
> 將槍兵進階為攻無不破的白毦兵：我軍全體獲得 12% 攻心，且普通攻擊後有 20%→45% 機率對攻擊目標再次發起一次謀略攻擊（傷害率 55%→110%，受智力影響）；若陳到統領，則謀略攻擊更為強力（傷害率 65%→130%，受智力影響）

### 現行實作摘要
- charge / coef:1.1 / rate:0.45
- lifesteal ally 0.12
- extraHits coef:0.2 ifLeaderIs:陳到 rate:0.45（top-up→1.3；無 who 時 cnt=1 沿用主目標——批150 訂正）

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 12% 攻心 | **C清** | |
| 普攻後 45% 謀傷 110% | **C清** | charge 頂層 |
| 陳到 130% | **C清** | extraHits top-up |

### A/B
- 無。清 pool。

---

## 74. 白馬義從

### 本文
> 部隊行軍速度提高 25%→50%（非戰鬥…不建模）,我軍全體戰鬥前 2 回合獲得先攻並提高 5%→10% 主動戰法發動率；若公孫瓚統領，提高發動率受速度影響，且效果持續時間改為戰鬥開始後4回合

### 現行實作摘要
- first ally dur:2
- first ally dur:4 ifLeaderIs:公孫瓚（批150）
- rateup 0.1 dur:2
- rateup 0.10293 dur:4 scale:speed scaleDiv:1003 ifLeaderIs:公孫瓚
- 行軍速度：明文不建模

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 先攻+rateup 2 回合 | **C清** | |
| 公孫瓚 4 回合+速度縮放 | **C清** | first/rateup 雙段 ifLeaderIs；實測錨 scaleDiv:1003 |

### A/B
- 無。清 pool。殘謎 speed=100 基值 5.293% vs 卡面 5% 已誠實記錄，不單開 B。

---

## 75. 監統震軍 ⚠ 高優先

### 本文
> 戰鬥中，友軍使目標進入弱體狀態時，有19%→38%機率（受智力影響）使該弱體狀態持續時間延長1回合（混亂與偽報狀態不適用）；隨後自身發動普通攻擊時，對弱體狀態數量最多的敵軍單體造成謀略傷害（傷害率57%→114%，受智力影響），若敵軍中無人處於弱體狀態，則改為治療我軍已損兵力最多的單體（治療率46%→92%，受智力影響）。

### 現行實作摘要
- COMMAND / when:{on:dealtDamage,dmgType:phys} / coef:1.14 / **targetSel:mostDamaged**
- effects[0] **extendAllyAppliedDebuff** val:1 rate:0.38 rateScale:intel when debuffed byAlly
- **無**「無人弱體→治療」分支；docs `_todo` 僅記此分支
- extend 實作迴圈含 **chaos**（與本文「混亂不適用」衝突）；偽報(fakeReport)是否延長視實作是否掃到

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 友軍上弱體 38% 延長 1 回合 | 首句 | **C清**(主幹) / **A建**(排除) | extendAllyAppliedDebuff 已建；**未排除混亂/偽報** |
| 普攻後對**弱體數量最多**敵謀傷 114% | 次句 | **A建** | targetSel:**mostDamaged**=負傷最多≠弱體層數最多（**選標真錯**） |
| 無人弱體→治療 92% 最殘友 | 末句 | **A建** | **完全未建**（無條件永遠打謀傷） |

### A 項精確工單

#### A1 — 延長排除混亂與偽報

**精確建法**：extendAllyAppliedDebuff 消費端跳過 `chaos` / `fakeReport`（及本文點名不適用者）；其餘 CTRL+dot 仍 +1。

#### A2 — targetSel：弱體數量最多

**精確建法**：
1. 新 `targetSel:"mostDebuffs"` / `maxWeakCount`：對敵統計弱體個數（控制欄+dot 條數+負面 amp 等，與「弱體」遊戲定義對齊；至少 CTRL+dot）
2. 平手規則需定（建議兵力最低或位置前）
3. **替換** mostDamaged（該鍵留給治療支）

#### A3 — 無人弱體 → 治療分支

**精確建法**：
1. 主段 fire 前：`enemies.every(noWeak)` → heal ally mostDamaged coef:0.92；else hit mostDebuffs 1.14 intel
2. 需 `anyEnemyHasDebuff` / `countWeakStates` 聚合（可與 A2 共用）
3. 禁：無條件雙掛 heal+hit（會高估）

**grep**：
- extendAllyAppliedDebuff：engine.js ~L5818–5829（chaos 在延長列表內）
- targetSel mostDamaged：dealtDamage 路徑
- 弱體定義：gangyiBlocks 五類可參考

**驗收**：僅 1 敵有 2 控時謀傷鎖該敵；全場乾淨時只治療最殘友、零謀傷；延長永不加混亂/偽報回合。

### B 項
- 無必須 B（數字齊）。若「弱體」是否含易傷 amp 需官術語對齊，可選 wiki，不阻塞 A2 最小集（CTRL+dot）。

---

## 結尾統計

| 分類 | 筆數 | 列表 |
|---|---|---|
| **純 C清** | 7 | 深藏若虛、火神英風、無當飛軍、燕人咆哮、獅子奮迅、白毦兵、白馬義從 |
| **含 A建** | 7 | 水淹七軍、決水潰城、淑懿之德、溯江搖櫓、潛龍陣、疾風驟雨、監統震軍 |
| **含 B錨** | 2 | 江天長焰；潛龍陣（主將效果定義，兼 A） |
| **A+B 兼有** | 1 | 潛龍陣 |

| 優先 | 戰法 | 理由 |
|---|---|---|
| **高** | 疾風驟雨 | 逐 hit coef EV 均值，禁近似鐵令 |
| **高** | 淑懿之德 | 狀態數乘算雙缺口（屬性+謀傷）；JS 缺 multPerBuffType |
| **高** | 監統震軍 | 選標真錯 + 治療分支缺失 + 延長含混亂 |
| **高** | 決水潰城 | 破壞狀態全庫級缺口 |
| **高** | 潛龍陣 | 副將主將效果橫切 + 沒收分支 |
| **高** | 江天長焰 | 5 層再發 B 錨卡完整度 |
| 中 | 水淹七軍 | stack.per 雙載殘差；主幹已多相精確 |
| 中 | 溯江搖櫓 | maxPerRound 一行可解；counter 選標次之 |
| 低 | 其餘 7 | pool 標記滯後為主 |

**pool 滯後提醒**：深藏若虛、火神英風、無當飛軍、燕人咆哮、獅子奮迅、白毦兵、白馬義從 等 hint 仍 A_build，但 docs 行為已精確——第二棒對 **C 列** 以清空標記為主，**勿重做**。火神 **禁止** 回退批153 之前舊版窗/rate。

**根目錄 data/tactics_parsed.json 警告**：與 docs 嚴重分叉；第二棒只動 `docs/data/tactics_parsed.json`（及雙引擎）。若管線會從根目錄覆蓋 docs，須先修同步，否則落地會被沖掉。

---

## 新原語彙總（本 chunk 預估；第二棒可合併既有）

| 原語/改動 | 用途 | 既有？ | 說明 |
|---|---|---|---|
| stack 純計數（per:0）+ amp nMax:3 | 水淹 A1 | **資料修正** | 計數與易傷脫鉤 |
| `ifEnemyTeamStackSumAtLeast` + re-fire rate | 江天 B→A | **需新** | 敵方全體疊層加總 + 主將再發 |
| `k:"destroyEquip"` / equipDisabled | 決水 A1 | **需新** | 禁用裝備；挫銳等同缺口可共用 |
| `multPerBuffType` 雙引擎 + 動態 N | 淑懿 A1 | **半既有** | sgz 有、engine.js 無；資料未接 |
| `coefPerBuffType` / 主 coef×N | 淑懿 A2 | **需新**(或擴) | 謀傷×狀態數 |
| `maxPerRound:1` on dealtDamage 控 | 溯江 A1 | **既有** | 資料一行 |
| damaged→隨機敵 dynamicKind hit | 溯江 A2 | **半既有** | 改掛鉤，非 counter |
| `treatAsLeaderForEffects` 橫切 | 潛龍 A1 | **需新** | 副將觸發 ifLeader 族 |
| 主將效果掃描 + 屬性 1.05 | 潛龍 A2 | **需新** | 依 B 定義 |
| `hitCoefs[]` / `coefPerHitAdd` | 疾風 A1 | **需新** | 禁 EV 均值 |
| extend 排除 chaos/fakeReport | 監統 A1 | **改既有** | 消費端 filter |
| `targetSel:"mostDebuffs"` | 監統 A2 | **需新** | 取代誤用 mostDamaged |
| `ifNoEnemyDebuff` → heal 分支 | 監統 A3 | **需新** | 與主 coef 互斥 |

**本 chunk 用不到但可用**（備忘）：armWatch/requireWatch/mutualStrike/fireSettleBurst/rateMaxCommand/normalOnly/chargeConsumedThisAtk —— 無對應缺口。

---

## B錨 · 建議 wiki 查證名單

| 戰法 | 查什麼 | 升格條件 |
|---|---|---|
| **江天長焰** | 「敵軍全體長焰每達到 5 層」聚合方式 + 再發讀法 A（門檻穿越）vs B（≥5 每發擲骰） | 有錨→A 建 re-fire |
| **潛龍陣** | 「主將效果」官方/wiki 定義與哪些戰法算入；失去效果範圍 | 有清單→A2 掃描規則 |
| **決水潰城**（可選） | 破壞(禁用裝備) 精確關閉哪些加成 | 收緊 A1 消費端 |
| **溯江搖櫓**（可選） | 受傷反傷是否鎖攻擊者 | 決定 A2 是否必要 |
| **監統震軍**（可選） | 「弱體」是否含易傷/屬性下降 | 收緊 mostDebuffs 計數集 |

---

## 第二棒動刀順序建議

1. **溯江搖櫓 A1**（maxPerRound 一行，快速全綠）
2. **水淹七軍 A1**（stack.per:0 + amp nMax:3，資料向）
3. **疾風驟雨 A1**（hitCoefs 新原語，斷言易寫）
4. **監統震軍 A1→A2→A3**（延長排除 → 選標 → 治療互斥分支）
5. **淑懿之德 A1→A2**（先補 engine.js multPerBuffType 對稱，再 coef×N）
6. **決水潰城 A1**（destroyEquip 新狀態，全庫可共用）
7. **潛龍陣 A1**（副將 treatAsLeader）；**A2 等 B 錨**
8. **江天長焰**：有 wiki/戰報前 **只強化 `_todo`**，不擅自選讀法 A/B
9. **C 列 7 筆**：清 pool 滯後；**勿**回退火神 153 / 燕人 coefWhenLeader / 無當 nIfLeaderIs

---

## 自檢備註（第一棒）

- 未改任何專案檔（含引擎/ parsed）；未做 git 操作。
- 本文一律以 `data/tactics.json` effectText 為準；overrides 未另開。
- **權威 parsed = `docs/data/tactics_parsed.json`**；根目錄 `data/tactics_parsed.json` 多筆 stale，解剖以 docs 為準。
- EV 折算：疾風 coef0.84 **明確 A**；其餘未發現新的頂層 rate×窗長攤還型。
- 反應式 vs 回合窗：溯江造成傷害=事件；江天長焰施加=broadcast 回合頭；監統延長=debuffed 事件、謀傷=dealtDamage。
- 曲線族 350/375：不單開 B。
- 臨時 dump：`scratchpad/_chunk5_dump.json` / `_chunk5_docs_dump.json` / `_chunk5_compare.json` / `_chunk5_docs_summary.txt` 僅分析用，非交付物。
