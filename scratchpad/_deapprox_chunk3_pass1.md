# 禁近似戰役 · 批161 chunk3 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 31–45 筆（`items[30..44]`，共 15 戰法）
- **日期**: 2026-08-04
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: sonnet 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk2_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk2_ledger.md`（上棒 5 個 A 建工單全數採納零否決——維持同級：消費端 grep 證據、EV 折算一律 A、曲線族 350/375 不單開 B、疑似缺錨標『建議wiki查證』）
  - **新可用原語**(批159/160): `danyangFill` / `resourceMitig` / `globalPoolShare` / `preferAllyName` / `consumeOnUse` / `skipPrepChance` / `rateIfLeaderIs` / 真連擊 `k:"extra"` 授予

## 範圍名單（pool items[30..44]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 31 | 威武並昭 | false | true | A_build |
| 32 | 定謀貴決 | false | true | A_build |
| 33 | 定軍討將 | false | true | B_anchor |
| 34 | 宜城之志 | true | false | A_build |
| 35 | 密計誅逆 | false | true | A_build |
| 36 | 將行其疾 | false | true | A_build |
| 37 | 工神 | false | true | A_build |
| 38 | 帷內擅權 | false | true | A_build |
| 39 | 弓腰姬 | true | false | A_build |
| 40 | 形一陣 | false | true | A_build |
| 41 | 才辯機捷 | false | true | A_build |
| 42 | 扶危定傾 | false | true | A_build |
| 43 | 承天靖世 | false | true | B_anchor |
| 44 | 捨身救主 | false | true | A_build |
| 45 | 摧鋒斷刃 | true | true | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 31 | 威武並昭 | 0 殘留 | **C** 批158 看破機率制 + enemyLeaderStrike | 低 |
| 32 | 定謀貴決 | 1 | **B** 易傷「可疊加」上限無錨；反向 taunt 已建 | 中 |
| 33 | 定軍討將 | 1 | **B** 「碎心耐性」無操作定義；主段數值已準 | **高**(錨) |
| 34 | 宜城之志 | 0（幽靈） | **C** user 確認幽靈 + overrides invalid | 低 |
| 35 | 密計誅逆 | 3+ | **A×3+**（EV 前2回傷害 / 傷害源主將 / R6 動態 coef） | **高** |
| 36 | 將行其疾 | 0 殘留 | **C** extraHits+ifSameTargetIsLeader 已精確 | 低 |
| 37 | 工神 | 0 殘留 | **C** flat amp+first+when.from:4 | 低 |
| 38 | 帷內擅權 | 0 殘留 | **C** 攻心+條件補刀 sameTargets | 低 |
| 39 | 弓腰姬 | 0 行為 / 1 數值est | **C** 機制精確；bonusPerBuff 戰報 est 殘留觀察 | 低 |
| 40 | 形一陣 | 2 | **A×2**（teamGate 自帶類型相同；mitig 不遞減） | **高** |
| 41 | 才辯機捷 | 0 殘留 | **C** dmgFromStatus+healGiven | 低 |
| 42 | 扶危定傾 | 0 殘留 | **C** maxStat mitig+ifLeader top-up+單擲四效 | 低 |
| 43 | 承天靖世 | 3+1B | **A×3 + B**（威懾≠silence / EV 結算傷 / 無視防禦；第4句幅度缺錨） | **高** |
| 44 | 捨身救主 | 0 殘留 | **C** stepMitig+doubleTrigger 批156 已接線 | 低 |
| 45 | 摧鋒斷刃 | 0 殘留 | **C** user 2026-07-14 錨 + hitsRepeat charge | 低 |

**曲線族（350/375）**: 本 chunk 多筆 amp/mitig 帶 scale 但除數未經實測——**不單獨升格 B**（與 chunk1/2 慣例一致）。

---

## 31. 威武並昭

### 本文（data/tactics.json）
> 戰鬥中，自身每回合獲得16.5%→33%看破（受速度影響，持續1回合，造成傷害時無視目標一定比例的受到傷害降低效果）；敵軍主將每回合行動前，自身有16.5%→33%機率（受雙方速度差影響）對敵軍速度低於自身的武將發動1次普通攻擊；若自身為主將，每次判定成功後提升自身9點速度（受雙方速度差影響，可疊加）。

### 現行實作摘要
- PASSIVE / rate 1
- effects[0] `ignoreMitig` val:1 dur:1 rate:0.33 rateScale:speed everyRound（批158：33%=機率，看破在場則 mitig 二元歸零）
- effects[1] `enemyLeaderStrike` when.on:enemyLeaderAction rate:0.33 rateCompare.speed judgeCount:3 selfSpeedIfLeader +9
- `_todo`/`_est`: **無**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 看破 33% 當幅度 / pierce 近似 | **C清** | 批158 user 裁決「機率發動、在場則完全無視 mitig」 |
| 敵主將行動前追擊用 extra 連擊近似 | **C清** | 批62 enemyLeaderStrike + doNormalAttack 全管線 |
| judgeCount:3 | **C清** | 同行動前時點連續獨立 3 次擲骰（engine docstring 已定案） |

### A/B 工單
- 無。第二棒：清空 pool 滯後 `todo` 即可。

### 消費端 grep 證據
- `ignoreMitig` 二元歸零：`docs/engine.js` ~L2199–2202
- `resolveEnemyLeaderAction` / `judgeCount`：~L2736–2786
- 裁決：`scratchpad/_recheck_user_rulings.md` 批158 覆寫

---

## 32. 定謀貴決 ⚠

### 本文
> 使敵軍兵力最高的武將嘲諷我軍全體，並使其受到的傷害提高 10%→20%（可疊加），持續 1 回合

### 現行實作摘要
- ACTIVE / rate 0.5 / coef 0
- effects[0] `amp` enemy val:0.2 dur:1 targetSel:maxTroop
- effects[1] `taunt` who:ally tauntTarget:select targetSel:maxTroop dur:1
- 頂層 **`_todo`**: 可疊加上限本文未給次數，維持單次不疊加

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 反向嘲諷（我軍被迫集火敵單體） | 「嘲諷我軍全體」 | **C清** | 批K `tauntTarget:"select"` 已精確 |
| maxTroop 選標 | 「兵力最高」 | **C清** | `targetSel:"maxTroop"` |
| 易傷可疊加上限 | 「受到的傷害提高…（可疊加）」 | **B錨** | 無 maxStack；同 src 刷新覆蓋 |

### B 項錨點需求（**建議wiki查證**）

1. **易傷疊層上限**
   - 缺：可疊幾層（2？3？無限？）
   - 取得：卡面/戰報連續觸發「受到傷害提高」層數 UI；日版 wiki 註記

### A 項
- 機制骨架已精確；**不**在無錨下擅自設 maxStack。

---

## 33. 定軍討將 ⚠

### 本文
> 準備1回合，對敵軍全體造成兵刃傷害(傷害率98%→196%)，並使敵軍造成的傷害降低16%→32%(受武力影響)，效果持續2回合；隨後2回合我軍全體獲得碎心耐性。

### 現行實作摘要
- ACTIVE / rate 0.35 / coef 1.96 / n:3 / prep:1
- effects[0] `amp` enemy val:-0.32 dur:2 scale:force
- 頂層 **`_todo`**: 「碎心耐性」全庫零原語、零施加端，未建模（禁近似，不沿用舊「免疫計窮」）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 196% 全體 + 敵傷 -32%×武力 | **C清** | 數值/選標與本文一致 |
| 碎心耐性 2 回合我軍全體 | **B錨** | 名稱無操作定義；**建議wiki查證** |

### B 項錨點需求（**建議wiki查證**）

1. **「碎心」是什麼狀態？「耐性」如何作用？**
   - 缺：碎心由誰施加？耐性=免疫碎心 / 減免碎心傷害 / 其他？
   - 取得：SP 黃忠日版 wiki、狀態一覽、戰報出現「碎心」「耐性」行
   - 升格：定義到位 → A 建 `immune`/`statusResist` 類；若確認為舊「免疫計窮」改版殘影 → 對齊現行 wiki 用詞建

### A 項
- 主段無需重做；**嚴禁**用 silence immune 頂替碎心耐性。

---

## 34. 宜城之志

### 本文
- `data/tactics.json`：**無源文條目**
- overrides：`invalid:true` + `_placeholder:true`（user 確認遊戲內查無此戰法，幽靈條目）

### 現行實作摘要
- type:`none` / effects:[] / `_est:true` / cat:PASSIVE src:INHERITANCE
- `sgz.py` 斷言：`"宜城之志" not in TACTICS`

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 幽靈佔位 | **C清** | 與萬軍取將/內政幽靈同流程；不進戰鬥 |

### A/B 工單
- 無。第二棒：可清 pool 的 A_build 滯後；**勿**編造 effectText。

---

## 35. 密計誅逆 ⚠ 高優先

### 本文
> 減益，鎖定敵軍群體（3人）。戰鬥中，我軍主將對敵軍造成300以上傷害時，有25%→50%機率（受統率影響）使該敵軍單體最終傷害降低7.5%→15%，持續2回合，最多疊加3次。此外，戰鬥開始至第2回合間，每回合有25%→50%機率（受統率影響）使主將對敵軍全體造成一次兵刃傷害（傷害率12.5%→25%，受主將統率影響）。戰鬥第6回合，自身對敵軍單體造成兵刃傷害（傷害率100%+12.5%→25%×已賦予的最終傷害降低次數）。

### 現行實作摘要
- COMMAND / kind:phys / **coef:0.25 / rate:0.125** / n:3 / prep:1
- effects[0] `amp` enemy val/perStack:-0.15 stackKey maxStacks:3 dur:2 scale:command scaleAtPrep when:{on:dealtDamage,who:ally,casterIsLeader,dmgAbove:300} rate:0.5
- effects[1] `settle` base:1 per:0.25 max:3 dur:2 init:0 when:{rounds:[6]} n:1 randomTarget
- 頂層 **`_todo`**: 第6回合動態 coef 未接 amp 疊層（承認 settle 靜態 base/per）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 前2回合每回合 50% 主將全體兵刃 | 「戰鬥開始至第2回合間，每回合有25%→50%…使**主將**對敵軍全體…25%」 | **A建** | 頂層 `rate:0.125(=0.5×2/8)` **EV 折算全場**；且傷害源是持有者（馬岱）非主將 |
| 降傷觸發機率受統率 | 「有…機率（**受統率影響**）」 | **A建** | rate:0.5 **無 rateScale**；scale:command 只縮放 val 幅度 |
| 第6回合 100%+25%×降傷次數 | 「傷害率100%+…×已賦予的最終傷害降低次數」 | **A建** | settle 猛毒倒數模型 + **未掛** `stackId`/`perStackFrom`（引擎已有能力） |
| 主將>300 傷疊降傷 | 首段 | **C清** | dmgAbove+casterIsLeader+stackKey 已精確 |

### A 項精確工單

#### A1 — 禁 EV：前2回合主將全體兵刃（**必做**）

**原文**：「戰鬥開始至第2回合間，每回合有25%→50%機率（受統率影響）使主將對敵軍全體造成一次兵刃傷害（傷害率12.5%→25%，受主將統率影響）」

**現行偷法**：command 頂層 coef:0.25 + rate:0.125 走「每回合固定擲骰 old dispatch」全場期望攤還；src=持有者。

**精確建法**：
1. **拆除**頂層 coef/rate 對該子句的 EV 驅動（coef→0 或拆出效果級，避免全場誤觸）
2. 新增效果級（建議 `k` 走既有 strike / 或 command 效果級 coef 段 + when）：
   - `when:{until:2}` 或 `rounds:[1,2]` + **`everyRound:true`**
   - `rate:0.5` + **`rateScale:"command"`**
   - `who:"enemy"` `n:3`（全體）`coef:0.25` `kind:"phys"`
   - **傷害源=主將**：需 `hitAs:"leader"` / `srcWho:"leader"`（**新掛點**，全庫尚無「效果傷害以 allies[0] 為 src」欄位；grep 無 asLeader/fromLeader）
   - 傷害縮放：`scale:"command"` 且以**主將**統率求值（若 hitAs leader，scaleOf 自然吃 leader）
3. 持有者馬岱為副將時仍須觸發（指揮常駐），不可 `ifLeader` 擋掉整段

**grep 證據**：
- command/passive old dispatch：`docs/engine.js` ~L8733+
- EV 禁令：本戰役 user 終令 + chunk2 大戟士 A1 同型

**驗收**：僅 R1–R2 各自獨立 ~50%×統率曲線觸發；傷害統計歸主將；R3+ 零觸發；全場期望不再被 0.125 稀釋。

#### A2 — 降傷觸發 rateScale

**原文**：機率「受統率影響」

**精確建法**：effects[0] 補 `rateScale:"command"`（效果級 eRate 前置區塊既有，對稱扶危定傾批149）

**grep**：applyEffects 通用 eRate + `rateScaleOf` ~L4770 帶

#### A3 — 第6回合動態斬殺（禁 settle 假猛毒）

**原文**：「戰鬥第6回合，自身對敵軍單體造成兵刃傷害（傷害率100%+12.5%→25%×已賦予的最終傷害降低次數）」

**現行偷法**：`k:"settle"`（猛毒倒數/疊滿爆發）+ 靜態 base/per；`_todo` 自承未讀 amp 層數。引擎批K 已備 `stackId` + `perStackFrom`，**資料未掛**。

**精確建法**（優先序）：
1. effects[0] amp 補 **`stackId:"miji_finalDmgDown"`**（或等價 id）——寫入 `u.ampLayersById`（~L6394–6399）
2. **不要**用 settle 倒數：改 `k:"strike"`（或 coef 段）`when:{rounds:[6]}` `n:1`，coef = `1.0 + 0.25 * layers`
3. 層數讀取：
   - **既有**：`settle`+`perStackFrom`+`singleTarget` 可讀**目標側** `ampLayersById`（~L2707, L5364–5380）——但 settle 語意/時序仍是猛毒，**不推薦**硬套
   - **較潔淨**：strike/hit 路徑新增讀 target-side layers（或 settle 改「註冊當下立即結算一次」旗標）——第二棒擇一，驗收以「R6 當下單體、coef 隨該目標（或全場累計——見下）層數」為準
4. **語意歧義（建議wiki查證，不擋 A 骨架）**：「已賦予的最終傷害降低次數」= 該目標當前層 / 全場歷史施加總次數？工單預設 **目標當前 stackKey 層**（與 perStackFrom 既有設計一致）；若 wiki 指全場累計 → 改 caster 側計數器

**驗收**：R6 必打 1 敵；0 層=100%；3 層=175%；非 R6 不炸。

### B 項
- 可選：**降傷次數跨目標加總 vs 單目標層** —— 標『建議wiki查證』，不擋 A3 預設目標側。

---

## 36. 將行其疾

### 本文
> 普通攻擊後，對隨機敵軍單體發動一次兵刃攻擊（傷害率 158%）；若命中敵軍主將，則使其進入計窮（無法發動主動戰法）狀態，持續 2 回合（發動機率 30%→60%）

### 現行實作摘要
- CHARGE / coef 1.58 / rate 0.6
- extraHits[0] `silence` dur:2 **ifSameTargetIsLeader:true**
- 頂層英文 `_note` 仍寫「unconditional silence」——**文件 stale**，行為已批87 修正

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 命中主將才計窮 | **C清** | fireExtraHits 讀 ifSameTargetIsLeader（~L2961 帶） |
| 158% / 60% | **C清** | 與本文滿級一致 |

### A/B 工單
- 無。可清 pool；可選清理頂層 stale 英文 `_note`（非行為）。

---

## 37. 工神

### 本文
> 戰鬥前3回合，使我軍全體獲得先攻（優先行動）狀態，我軍主將造成傷害提升15% → 30%，我軍副將造成傷害提升7.5% → 15%；第四回合開始，我軍全體造成傷害降低15%，持續2回合

### 現行實作摘要
- COMMAND
- amp leader +0.3 dur:3；amp subs +0.15 dur:3（批87 自 decay 誤用改正 flat）
- amp ally -0.15 dur:2 when.from:4
- first ally dur:3

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 前3回 flat 加減傷 / 先攻 | **C清** | 無遞減措辭，flat 正確 |
| 第4回合起 -15%×2 | **C清** | e.when.from 批18 已消費 |

### A/B 工單
- 無。

---

## 38. 帷內擅權

### 本文
> 自身獲得5%攻心（可疊加，持續至戰鬥結束），並對敵軍群體（2人）造成謀略傷害（傷害率64%→128%，受智力影響），若目標武力高於自身，則額外對其造成一次謀略傷害（傷害率49%→98%，受智力影響）。

### 現行實作摘要
- ACTIVE / coef 1.28 / rate 0.7 / n:2
- effects[0] lifesteal self 0.05 dur:99
- extraHits coef 0.98 kind:intel ifStatCompare force op:lt（caster.force < target.force）**sameTargets:true**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 主傷 2 人 + 條件補刀同目標 | **C清** | 批79/88 |
| 5% 攻心 | **C清** | lifesteal 0.05 |

### 殘留觀察（不開工單）
- 「攻心可疊加」未給上限——同 chunk1 一力拒守慣例，預設 C。

### A/B 工單
- 無。

---

## 39. 弓腰姬

### 本文
> 普通攻擊發動前，對敵軍單體造成兵刃傷害（傷害率61%→122%）；自身處於強化狀態時，額外造成兵刃傷害（傷害率10%→20%×強化狀態層數）並提升武力9→18點，最多疊加5次

### 現行實作摘要
- PASSIVE + **riderOnly:true**（跳過每回合 old dispatch）
- normalRider coef:1.22 bonusPerBuff:**0.175** buffTypes 9 族 rate:1
- buffCountArm + statOnBuff force +18 maxStack:5 when.on:buffed
- 批106 user 3 張戰報裁決重建

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 普攻前 rider / 連擊各觸發 | **C清** | fireNormalAtkRiders 掛 doNormalAttack |
| 武力事件驅動 +18×5 | **C清** | buffCountArm 時序 + statOnBuff |
| bonusPerBuff 0.175 | **殘留觀察** | 本文字面 20%×N；戰報反解 17.5%–19.25% 取中。user 戰報 > wiki 字面時維持 est；**不開 A**（機制已對），亦**不單開 B**（非「完全無數字」） |

### A/B 工單
- 無必做。第二棒可：pool `est:true` 與頂層無 `_est` 對齊策略（保留效果 `_note` 揭露 0.175 來源即可）。

### 消費端
- `fireNormalAtkRiders` ~L3438–3451；`buffCountArm`/`statOnBuff` 批106

---

## 40. 形一陣 ⚠ 高優先

### 本文（2023-10-11 增強定稿）
> 我軍三名武將**自帶戰法類型相同**時，戰鬥中，自身最高屬性提高 30→60 點，友軍群體（2人）造成及受到傷害降低 15%→30%，此效果每回合降低 5%→10%，該效果結束後，每回合使其造成傷害提高 8%→16%，受到傷害提高 1%，可疊加

### 現行實作摘要
- FORMATION / command 型套用 / **無 teamGate**
- decay ally n:2 v0:-0.3 rounds:3（造成傷害降低遞減 ✓）
- mitig ally n:2 val:0.3 dur:3（**受到**傷害降低 **flat 不遞減** ✗）
- amp +0.16 / mitig -0.01 from:4 stackKey maxStacks:5 n:2
- stat self maxStat +60

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 三名自帶類型相同才生效 | 「自帶戰法類型相同時」 | **A建** | **無任何 teamGate**——任意隊組成皆全效果 |
| 受到傷害降低亦每回合降 | 「造成**及受到**傷害降低…每回合降低」 | **A建** | mitig flat 3 回合；僅 decay 管輸出側 |
| maxStat +60 / 後段可疊加 | 其餘 | **C清** | maxStat / stackKey 已建 |

### A 項精確工單

#### A1 — teamGate：自帶戰法類型 allSame

**原文**：「我軍三名武將自帶戰法類型相同時」

**現行偷法**：無 gate（對照三勢陣/潛龍陣/武鋒陣皆有 teamGate）。

**精確建法**：
1. 擴充 `teamGateOk`：新增如 `gate.innateTypes:"allSame"`（或 `leaderTypes` 的全隊版 `innateTypes` 陣列 allSame）
2. 資料：`teamGate:{innateTypes:"allSame"}`
3. fight 建構 Unit 時傳入三人 native 戰法 type（對稱既有 leaderType 只傳主將——需 **team 全體 native types 陣列**）
4. matchmaker.js `teamGateOkLocal` 同步

**grep 證據**：
- `teamGateOk`：`docs/engine.js` ~L702–718（僅 factions/apt/leaderTypes）
- 三勢陣 precedent：`teamGate:{factions:"allDiff",leaderTypes:[...]}`

**驗收**：三自帶 type 不一致時整戰法不進 tactics；一致時全效果生效。

#### A2 — 受傷害降低同步遞減

**原文**：「造成及受到傷害降低 30%，此效果每回合降低 10%」

**現行偷法**：decay 只寫 `u.decay` 進 **amp()**；mitig 獨立 flat。

**精確建法**（擇一）：
1. **擴 decay**：decay 同時影響 amp 與 mitig（或 `decayTarget:["amp","mitig"]`）
2. **資料拆段**：mitig 改用可遞減機制（若有 `triggerDecayRounds` 反向／多段 when 階梯）
3. 禁止維持「只衰輸出、不衰減傷」的不對稱

**驗收**：友軍 2 人 R1 減傷 30% / R2 20% / R3 10% / R4+ 0（與造成傷害 decay 同曲線）。

### B 項
- 無（後段「可疊加」maxStacks:5 為安全上限，同扶危慣例不單開 B）。

---

## 41. 才辯機捷

### 本文
> 戰鬥中，自身施加的灼燒、水攻、中毒、潰逃、沙暴、叛逃狀態造成的傷害提升45%→90%；自身施加的休整、急救狀態恢復兵力時，恢復量提升15%→30%。

### 現行實作摘要
- amp self 0.9 dur:99 **dmgFromStatus** 六態
- healGiven self 0.3 dur:99

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 六態 DoT 限定加傷 | **C清** | 批L dmgFromStatus |
| 休整/急救施療 +30% | **C清** | healGiven |

### A/B 工單
- 無。

---

## 42. 扶危定傾

### 本文
> 戰鬥首回合，使我軍全體受到的傷害降低19.5→39%(受自身最高屬性影響)，自身為主將時基礎值提升至21→42%。自身每回合有20→40%概率(受統率影響)淨化我軍主將並使武智統提升1.5→3%(受智力影響。可疊加，持續2回合)

### 現行實作摘要
- mitig ally 0.39 dur:1 scale:maxStat scaleAtPrep
- mitig ally +0.03 dur:1 ifLeader（主將 top-up 至 42%）
- dispel leader debuffs rate:0.4 everyRound rateScale:command stats 三維 statMult:1.03 statDur:2 statMaxStack:5 scale:intel

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 首回合 maxStat 減傷 + 主將 +3pp | **C清** | 批I/批C |
| 單擲淨化+三維 / rateScale 統率 | **C清** | 批119+批149 |

### 殘留觀察
- statMaxStack:5 非本文明示——同 chunk1 一力拒守，**不開 B**。

### A/B 工單
- 無。

---

## 43. 承天靖世 ⚠ 高優先

### 本文
> 戰鬥中，每回合開始有6%→12%機率（受統帥影響）威懾敵軍全體（使目標一個戰法失效，除陣法外），持續一回合；每回合結束時對敵軍（2～3人）造成謀略傷害（傷害率5%→10%+5%→10%*威懾次數，受統帥影響，無視防禦）；我軍收到高於最大兵力6%的傷害時，有6%→12%概率（受統帥影響）威懾隨機敵軍；自身為主將時，戰鬥前三回合我軍受到謀略傷害有17.5%→35%機率可被統帥屬性降低。

### 現行實作摘要
- COMMAND / kind:intel / **coef:0.15 / rate:1** / n:2 nMax:3
- effects[0] silence enemy n:3 everyRound broadcast rate:0.12 rateScale:command（「威懾」）
- effects[1] silence n:1 when damaged ally dmgAbove:600 rate:0.12 rateScale:command
- 頂層 **`_todo`**: 第4句 35% 機率有錨，但**降低幅度 h.val 無數字**

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 威懾=使**一個**戰法失效(除陣法) | 括號定義 | **A建** | 用 **silence(計窮=全主動失效)** 過強近似 |
| 每回合結束謀傷 10%+10%×威懾次數 | 第2句 | **A建** | 頂層 coef **0.15 EV 折算**（基礎+期望層）；**無威懾計數器**；非「回合結束」專掛 |
| 無視防禦 | 第2句 | **A建** | 未掛 forcePierce |
| 受高傷額外威懾 | 第3句 | **C清** | dmgAbove:600 + damaged who:ally |
| 主將前3回謀傷機率降低 | 第4句 | **B錨** | 機率 35% 有錨；**折扣幅度無數字**（preDmgHook+probMitig 可接，缺 val） |

### A 項精確工單

#### A1 — 威懾 ≠ silence

**原文**：「威懾…（使目標**一個**戰法失效，除陣法外）」

**現行偷法**：`k:"silence"`（計窮：無法發動主動）。

**精確建法**：
1. 新原語或擴充：`disableOneSkill` / 威懾狀態——隨機（或規則）選中目標**一條非 FORMATION** 戰法，1 回合內不可發動
2. 與 fakeReport（壓指揮/被動 coef）/ silence（全主動）對偶，**禁止**繼續 silence 頂替
3. 同步 effects[0] 與 effects[1] 兩處「威懾」

**建議wiki查證**（不擋 A 骨架）：失效選哪條（隨機/最近/主動優先）？陣法是否含兵種？

#### A2 — 禁 EV：回合結束謀傷 + 威懾次數動態

**原文**：「每回合結束時對敵軍（2～3人）造成謀略傷害（傷害率5%→10%+5%→10%*威懾次數…）」

**現行偷法**：coef:0.15×rate:1 每回合 old dispatch 期望攤還。

**精確建法**：
1. 頂層 coef→0；改效果級 strike everyRound（或 end-of-round 掛點）coef = `0.10 + 0.10 * 威懾次數`
2. 威懾次數：caster/team 計數器（每次成功威懾 +1，或當前場上被威懾人數——**建議wiki查證**語意；工單預設 **本場累計成功威懾次數**）
3. `n:2` `nMax:3`；`scale`/`rateScale` 走 **command（統帥）** 非 intel 代餐
4. **forcePierce:true**（無視防禦，既有 hit 第10參 ~L2115+）

#### A3 — 第4句（機制可建、幅度 B）

- 機率：`preDmgHook` hookKind:`probMitig` rate:0.35 rateScale:command when until:3 ifLeader dmgType:intel
- **val 缺錨 → 見 B**，不杜撰折扣%

### B 項錨點需求（**建議wiki查證**）

1. **第4句「可被統帥屬性降低」的基礎折扣%**
   - 缺：h.val 起點（例如 30%？隨統率曲線？）
   - 取得：完整卡面/日 wiki/戰報減傷數字反解
2. （可選）威懾選技規則、威懾次數定義

---

## 44. 捨身救主

### 本文
> 戰鬥中，自身受到傷害降低45%→90%，每次受到傷害後，該減傷效果降低1.5%→3%（上限為降低30次）。該效果降低5次後，自身受到傷害時有17.5%→35%機率（受統率影響）將該次傷害視為2次（傷害數值不變），以額外觸發反擊、急救等效果。

### 現行實作摘要
- preDmgHook stepMitig val:0.9 step:-0.03 max:30
- preDmgHook doubleTrigger afterSteps:5 rate:0.35 scale:command
- 批156 已接線消費端（hit 尾端重播 onEvent+fireCounters，不雙倍扣血）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 階梯減傷 + 雙觸發 | **C清** | 批156 死資料復活完成 |

### A/B 工單
- 無。

---

## 45. 摧鋒斷刃

### 本文
> 普通攻擊之後，對敵軍單體造成3次兵刃傷害（每次傷害率33%→66%，各自獨立選擇目標），若目標武力低於自身，則使其造成的傷害降低10%→20%（受武力影響），持續1回合。

### 現行實作摘要
- CHARGE / coef 0.66 / rate 0.45 / n:3 hitsRepeat effectsPerHit
- amp -0.2 ifStatCompare force gt sameTargets scale:force scaleDiv:153.33 capVal:0.5 maxStack:3
- user 2026-07-14 權威本文 + calibration_anchors cuifeng_curve_20260714
- `_todo` 已清空（批145）；pool `est:true` **滯後**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 3 次獨立選標 + 條件降傷曲線 | **C清** | 批67/D/85 |

### A/B 工單
- 無。清 pool est/todo 滯後。

---

## 結尾統計

| 分類 | 筆數（戰法） | 戰法列表 |
|---|---|---|
| **純 C清** | 10 | 威武並昭、宜城之志、將行其疾、工神、帷內擅權、弓腰姬、才辯機捷、扶危定傾、捨身救主、摧鋒斷刃 |
| **含 A建** | 3 | 密計誅逆、形一陣、承天靖世 |
| **含 B錨** | 3 | 定謀貴決、定軍討將、承天靖世（兼 A） |
| **建議wiki查證** | 5 議題 | 見下表 |

| 優先 | 戰法 | 理由 |
|---|---|---|
| **高** | 密計誅逆 | EV 全場攤還 + 傷害源非主將 + R6 動態 coef 三重真近似 |
| **高** | 承天靖世 | 威懾語意錯置 + 結算傷 EV + 缺無視防禦 |
| **高** | 形一陣 | 陣法前提完全未閘 + 減傷不遞減 |
| 中 | 定軍討將 | 碎心耐性 B 錨 |
| 中 | 定謀貴決 | 易傷疊層 B 錨 |
| 低 | 其餘 10 | pool 標記滯後為主 |

**pool 滯後提醒**：威武並昭、將行其疾、工神、帷內擅權、才辯機捷、扶危定傾、捨身救主、摧鋒斷刃等 `_todo`/hint 仍 A_build，但行為已精確——第二棒對 **C 列** 以清空標記為主，**勿重做**。宜城之志 維持 type:none。

---

## 新原語彙總（本 chunk 預估；第二棒可合併既有）

| 原語/改動 | 用途 | 既有？ | 說明 |
|---|---|---|---|
| `hitAs`/`srcWho:"leader"`（效果傷害以主將為 src） | 密計誅逆 A1 | **需新掛點** | 馬岱持有時主將打出 25% 全體 |
| amp `stackId` + strike R6 動態 coef（或 settle 立即結算） | 密計誅逆 A3 | **半既有** | stackId/perStackFrom 引擎有，資料未掛；settle 語意不宜 |
| effects `rateScale` 補線 | 密計誅逆 A2 | **既有** | 扶危批149 precedent |
| `teamGate.innateTypes:"allSame"` + 全員 native type 傳入 | 形一陣 A1 | **擴充 teamGate** | 對稱 factions/apt/leaderTypes |
| decay 涵蓋 mitig 或雙通道遞減 | 形一陣 A2 | **擴充** | 現 decay 只進 amp() |
| 威懾 `disableOneSkill`（除陣法） | 承天靖世 A1 | **需新原語** | 禁止 silence 頂替 |
| 威懾次數計數 + 動態 coef + forcePierce | 承天靖世 A2 | **半既有** | forcePierce 既有；計數器新 |
| preDmgHook probMitig（待 val 錨） | 承天靖世 第4句 | **既有** | 卡在 B 幅度 |

**本 chunk 用不到**（備忘）：`danyangFill` / `resourceMitig` / `globalPoolShare` / `preferAllyName` / `consumeOnUse` / `skipPrepChance` / `rateIfLeaderIs` / `k:"extra"` 連擊——無對應缺口。

---

## B錨 · 建議 wiki 查證名單

| 戰法 | 查什麼 | 升格條件 |
|---|---|---|
| **定軍討將** | 「碎心」「碎心耐性」定義與持續 | 有操作定義→A 建耐性；確認=舊免疫計窮改版→對齊現行本文 |
| **定謀貴決** | 易傷 20% 可疊加上限 | 有數字→補 maxStack |
| **承天靖世** | 第4句謀傷降低**幅度**基礎% | 有 val→preDmgHook+probMitig 落地 |
| **承天靖世**（可選） | 威懾選哪條戰法；「威懾次數」累計規則 | 收緊 A1/A2 選技與計數 |
| **密計誅逆**（可選） | R6「降傷施加次數」目標層 vs 全場累計 | 校正 A3 讀取側 |

---

## 第二棒動刀順序建議

1. **密計誅逆** A1→A2→A3（EV 與 src 錯是 P0 真近似）
2. **承天靖世** A1 威懾語意 → A2 動態傷+forcePierce（B 第4句等錨）
3. **形一陣** A1 teamGate → A2 mitig 遞減
4. B 錨：定軍討將 / 定謀 / 承天第4句 —— **有 wiki 再動**，無則維持 `_todo` 誠實揭露
5. C 列：清 pool 滯後標記；將行其疾可選清 stale 英文 `_note`
