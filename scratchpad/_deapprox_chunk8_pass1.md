# 禁近似戰役 · 批166 chunk8 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 106–120 筆（`items[105..119]`，共 15 戰法）
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（本 15 筆**無逐名新裁決**；**截圖>wiki**；wiki 本文可能整段過時）
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk7_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk7_ledger.md`（**上棒 7 項 A 建零否決滿分，保持**）
  - **權威資料**: 雙引擎共用 `docs/data/tactics_parsed.json`（根目錄 `data/tactics_parsed.json` 可能滯後，**禁止**作現行行為依據）
  - **本文**: `data/tactics.json` effectText（另有 `activationRate` 欄可作發動率錨）
  - **新可用原語**（chunk7 落地 + 可複用，本棒再擴）:
    - `randomStatusDot`（群體獨立骰）
    - `statBuffOnHits`（層數橋接）
    - `noActive`
    - `scaleIfLeaderIs`（條件 scale 覆寫）
    - `coefSpeedFactor`
    - `grantRigorous`（同骰授予）
    - `statDoubleChance`（每屬性獨立翻倍）
    - **魅力已入 `eff()` 管線**（`scaleOf`/`rateScaleOf`/`statCompareOk`/`selfAllyRankOk` 等 charm 特例已改讀 `eff("charm")`——**靈機一動 / 顧盼生姿 魅力段舊「架構否決」過期**）
  - 另本 chunk 相關既有: `dmgShare`+`healToCaster` / `activeFired` who:ally|enemy / `ifStatCompare`(+`hpPct`) / `activeOnly`+`chargeOnly`(amp/mitig) / `skipPrep*` / `overflowStrike`+`accumScope:teamHeal` / `redirectPre` / `stealStat`+`recipientSel:selfAndAlly` / `normalLock` / `stackTo` / `scaleCompare`/`rateCompare` / `guard:random_sub` / `excludeSelf` / `sharedPool`+`preferLowest` / `ammo`+`ammoReloadLeader`

## 範圍名單（pool items[105..119]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 106 | 連環計 | false | true | A_build |
| 107 | 鋒芒畢露 | true | true | A_build |
| 108 | 錦囊妙計 | false | true | A_build |
| 109 | 鎮扼防拒 | false | true | A_build |
| 110 | 鐵騎驅馳 | false | true | A_build |
| 111 | 陷陣營 | false | true | B_anchor |
| 112 | 陷陣突襲 | false | true | A_build |
| 113 | 離月 | true | true | B_anchor |
| 114 | 雲聚影從 | false | true | A_build |
| 115 | 靈機一動 | false | true | A_build |
| 116 | 青州兵 | false | true | A_build |
| 117 | 韜心惑敵 | false | true | A_build |
| 118 | 顧盼生姿 | false | true | A_build |
| 119 | 飛熊軍 | true | true | B_anchor |
| 120 | 高櫓連營 | false | true | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 106 | 連環計 | 0 | **C** dmgShare+healToCaster 已對齊「鐵鎖受傷→回饋+治龐統」同觸發窗 | 低 |
| 107 | 鋒芒畢露 | 多B | **B** 本文無任何%；critUp 結構占位 val:0 | **高**(錨) |
| 108 | 錦囊妙計 | 0 | **C** 奇/偶率+native rateup+skipPrep+主將治 | 低 |
| 109 | 鎮扼防拒 | 3 | **A×3** rateScale 未接；preferSub≠self 未建；redirect∥heal 異標 | **高** |
| 110 | 鐵騎驅馳 | 1–2 | **A** 遇襲 **C**；統率 debuff 仍 EV 全體一次性（缺 activeFired+兵力條件+疊加） | **高** |
| 111 | 陷陣營 | 1 | **C** 武統+急救主幹；**A** 高順「觸發率/治療率額外受統」未接（曲線殘留不單開 B） | 中 |
| 112 | 陷陣突襲 | 2 | **A** 突擊-only 閘未建（activeFired 亦吃主動）；頂層 coef 與 extraHits[0] 雙 95% 重疊嫌疑；chargeup/normalLock/stackTo **C** | **高** |
| 113 | 離月 | 0 殘(曲線) | **C** 三段真反應/overflowStrike 已建；overflowDiv=10000 曲線族不單開 B | 低 |
| 114 | 雲聚影從 | 1 | **A** 反擊+急救應僅授予「本次代承者 1 回」；redirectPre 主幹 **C** | 中 |
| 115 | 靈機一動 | 1 | **A** 魅力段——chunk7 後 charm∈eff()，舊架構否決 **stale** | **高** |
| 116 | 青州兵 | 3 | **A** counter 2 人/前 2 回窗；曹操 ifLeaderIs 統率；敵軍傷害縮放治療 | **高** |
| 117 | 韜心惑敵 | 2–3 | **A** 首回合計窮缺 rateCompare；R2 amp 缺 when.from+ifStatCompare+activeOnly | **高** |
| 118 | 顧盼生姿 | 1 | **A** 偷魅力——charm∈eff() 後可接 stealStat | **高** |
| 119 | 飛熊軍 | 0 殘(曲線) | **C** healBoost+董卓 topup+overflowStrike teamHeal；overflowDiv 曲線殘留 | 低 |
| 120 | 高櫓連營 | 1 | **A** 「50% 受武力額外發射」n/nMax 均勻無 rateScale；ammo/amp 疊/繳械 **C** | 中 |

**曲線族（350/375 / overflowDiv）**: 離月/飛熊 overflowDiv、陷陣營高順雙 scale 斜率——**不單獨升格 B**（chunk1–7 慣例）。

**chunk7 新原語對本 chunk**:
- **魅力 eff()** → 直接解鎖 **靈機一動 / 顧盼生姿** 魅力段 A 建（舊 _todo「架構限制」過期）。
- `randomStatusDot`/`statBuffOnHits`/`noActive`/`scaleIfLeaderIs`/`coefSpeedFactor`/`grantRigorous`/`statDoubleChance`：**本 15 筆無直接消費缺口**（可作拼裝參考）。
- 可複用既有: `activeFired` who:ally（鐵騎）、`ifStatCompare`（韜心/鐵騎）、`activeOnly`（韜心 amp）、`scaleCompare`/`rateCompare`（雙方智力差）、`redirectPre` grant 擴（雲聚）、`extraRate` 新通道（高櫓）。

**否決防呆（本棒自檢 + chunk6/7 ledger）**:
- **資料維度不存在 → B 缺口，不開工單**: 本 chunk **無**蠻族/黃巾細分類同款否決項。
- EV 折算一律 **A建**（鐵騎統率 debuff EV；鎮扼舊 share-EV 已修但 rateScale 仍缺）。
- 曲線常數 alone → 不開 B（離月/飛熊 overflowDiv、高順雙 scale 斜率）。
- 截圖/wiki 衝突時標「疑wiki過時」；本 15 筆無截圖裁決，鋒芒本文殘缺優先 **B 查證**。
- 上棒 7A 零否決：**可建則開工單，不因「舊 _todo 說引擎不能」而停**——先 grep 原語是否已落地。

---

## 106. 連環計

### 本文（data/tactics.json，取 2024-06-25 更新版）
> 準備 1 回合，對敵軍全體釋放鐵鎖連環，使其任一目標受到傷害時會回饋 7.5%→15%（受智力影響）傷害給其他敵軍、相當於傷害值 2.5%→5% 的治療（受智力影響）給龐統自身，持續 2 回合，並發動謀略攻擊（傷害率 78%→156%，受智力影響）

- `activationRate`: **0.35**

### 現行實作摘要（docs）
- ACTIVE / intel / coef:**1.56** / rate:0.35 / n:3 / prep:1
- effects[0]: `dmgShare` enemy val:**0.15** scale:intel dur:2 **healToCaster:0.05**
- 批151 已移除錯錨 `heal+ofDamage+when.on:dealtDamage`（綁「龐統自己造成傷害」且終身有效）

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| prep1 + 156% 謀略 | **C清** | 頂層 coef/prep/rate 對齊 |
| 鐵鎖回饋 15%→其他敵 | **C清** | dmgShare hit() 消費 |
| 傷害值 5% 治龐統 | **C清** | healToCaster 與 val **同觸發**、同 2 回合窗 |
| 受智力影響 | **C清** | scale:intel 推送時鎖定 |

### A/B
- **無強制工單**。pool `todo:true` 滯後，第二棒可清。
- 可選 wiki：回饋對象「其他敵軍」隨機 1 人 vs 均攤——現行隨機 1 buddy，本文「給其他敵軍」未強制均攤。

### 消費端
- `dst.dmgShare` + `healCaster`/`healPct`：`docs/engine.js` hit()

---

## 107. 鋒芒畢露 ⚠ 高優先(錨)

### 本文
> 我軍準備發動戰法時機率提升會心與奇謀幾率，可疊加，顯著提升爆發。

（**無任何 → 箭頭或裸百分比**——摘要級本文，**疑 wiki 過時/未回寫**）

### 現行實作摘要
- COMMAND / rate1 / n:2 nMax:3
- 雙 `critUp` ally val:**0** dur99 dmgType phys|intel，`when:{on:prepStart, who:ally}`
- `_note` 自承：結構占位、模擬中**不產生**任何會心/奇謀加成

### 分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 準備發動時 | 首句 | **C清**(節奏) | prepStart who:ally（比照千里走單騎） |
| 會心+奇謀 | 中段 | **C清**(機制骨架) | 雙 critUp dmgType 分流 |
| 可疊加 | 中段 | **B錨** | 無 maxStacks/每層值 |
| 具體 % / 持續 | （缺） | **B錨** | val:0 占位；曾估 15% 已棄 |

### A 項
- **暫無**（禁把 val:0 或歷史 15% 估値升格為精確）

### B 項錨點（**建議 wiki/截圖查證**）
1. 每次準備觸發的會心 / 奇謀提升幅度（%→% 或滿級單值）
2. 持續回合（1 回？至準備結束？整場？）
3. 疊加上限與是否可被淨化
4. 受益：我軍群體 2–3 人是否正確（頂層 n:2/nMax:3 與效果 who:ally 是否一致）
5. 取得：傳承卡面截圖、中/日 wiki「鋒芒畢露」全文

**升格後 A 草稿**: 填雙 `critUp` val + `stackKey`/`maxStacks` + 合理 `dur`；保留 prepStart。

---

## 108. 錦囊妙計

### 本文
> 戰鬥中，奇數回合有 16%→32% 機率（受智力影響），偶數回合有 37.5%→75% 機率（受智力影響）使友軍單體的自帶主動戰法發動率提高 100% 且有 17.5%→35% 機率跳過 1 回合準備，持續 1 回合；自身為主將時，觸發時治療我軍兵力最低單體（治療率50%→100%，受智力影響）並使跳過機率提高至 50%→100%。

### 現行實作摘要
- COMMAND
- rateup odd rate0.32 / even rate0.75：n:1 randomTarget nativeOnly val1 dur1 skipPrepRate0.35 skipPrepRateLeader1 skipPrepDur1 rateScale:intel scaleAtPrep
- heal ifLeader mostDamaged 對稱奇偶率 coef1 scale:intel
- `_todo`:「無」

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 奇 32% / 偶 75% 受智 | **C清** | when.parity + rateScale |
| 友軍單體自帶 +100% | **C清** | n:1 + nativeOnly（批81 修全隊灌水） |
| 35% 跳過準備 / 主將 100% | **C清** | skipPrep* 族已接 prepPending |
| 主將治最殘 100% | **C清** | ifLeader + mostDamaged |

### A/B
- **無**。清 pool todo。

### 消費端
- rateup + skipPrepRate/Leader；parity everyRound

---

## 109. 鎮扼防拒 ⚠ 高優先

### 本文
> 戰鬥中，每回合有50%機率（受智力影響）使我軍單體（優先鎖定自身以外的副將）獲得以下效果：援護友軍全體，並進入休整狀態（每回合恢復一次兵力，回復率96%→192%，受智力影響），持續1回合；此外，1回合內每次受到普通攻擊時，有27.5%→55%機率（受智力影響）解除攻擊者的增益狀態。

### 現行實作摘要
- redirect everyRound rate0.5 share1 guard:**max_force** dur1
- heal ally coef1.92 rate0.5 n:1 scale:intel（**獨立選標**）
- dispel buffs who:enemy n:1 rate0.55 when.on:damaged
- `_todo` 批151：preferSub≠self / sameTarget bundle / rateScale 三項未建

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 每回 50% 援護+休整 1 回 | 首段 | **C清**(節奏/數) | everyRound+rate0.5+share1+heal1.92 |
| **受智力影響**（觸發率） | 括號 | **A建** | rate/rateScale:**未接**（redirect/heal/dispel 皆無 rateScale） |
| **優先自身以外副將** | 選標 | **A建** | guard:max_force（武力最高，可為主將/自己） |
| 援護者=休整者同一人 | 因果 | **A建** | redirect 與 heal **各自獨立選標** |
| 受普攻 55% 解攻擊者增益 | 末段 | **C清**(機制) | damaged→dispel what:buffs；缺 rateScale 併 A1 |

### A 項精確工單

#### A1 — 三效果接 `rateScale:"intel"`（純資料優先）

**原文**:「50%機率（**受智力影響**）」「55%機率（**受智力影響**）」

**精確建法**:
1. redirect / heal / dispel 三段均補 `rateScale:"intel"`（可選 `scaleAtPrep:true` 指揮慣例）
2. 消費端：`applyEffects` 通用 `e.rate`×`rateScaleOf` 已存在（無雙 CO 批2）——**零新原語**

**驗收**: 高智力觸發率明顯高於裸 50%/55%；三骰各自受智。

#### A2 — 選標「優先自身以外的副將」

**原文**:「我軍單體（**優先鎖定自身以外的副將**）」

**現行偷法**: `guard:"max_force"` / heal 隨機 n:1。

**精確建法**（第二棒選一）:
1. **新 targetSel / guard**: 例 `preferSubExcludeSelf`：存活友軍中優先 `role≠leader && u≠caster`，若無則 fallback 其他非己友軍，再 fallback 任意
2. 或拼裝：`who:"ally"` + `excludeSelf:true` + 新 rank「副將優先」（`guard:"random_sub"` 是 redirect 傷害分擔語意，**不宜**直接誤用在「選誰獲得援護狀態」除非確認同一消費端）
3. redirect 與 heal **必須共用**此選標（見 A3）

**grep 證據**: `excludeSelf` 已有；`guard:"random_sub"` 批J 存在但語意=代承分擔；TARGETSEL 無 preferSub。

#### A3 — redirect 與 heal 綁定同一副將

**原文**:「獲得以下效果：援護…**並**進入休整」——同一「我軍單體」。

**精確建法**:
1. 方案 (a) 單一 composite / `alsoApply`：redirect 命中 dests 後同 dests 推 heal
2. 方案 (b) 新 `sameDestsAsPrev:true` 或 bundle 效果
3. **禁**維持兩段獨立 n:1（系統性「援護 A、休整 B」）

**驗收**: 戰報同一回合援護者=休整受益者；無交叉。

### B 項
- 無阻塞數字（50% flat / 192% / 55% 本文齊）。
- 可選：「優先」是否嚴格副將-only 或副將優先可 fallback。

### 消費端
- redirect / heal rate 通道；需擴選標 + 同 dest 綁定

---

## 110. 鐵騎驅馳 ⚠ 高優先

### 本文（2023-09-13 更新版）
> 戰鬥前 2 回合，使敵軍全體處於遇襲狀態（行動滯後），我軍全體發動主動或突擊戰法後，隨機選擇一名敵軍武將，若該敵軍武將當前兵力低於我軍主將，則降低其 7.5%→15% 統率，持續 3 回合，可疊加

### 現行實作摘要
- ambush enemy dur:**2**（批18 已精確）
- stat enemy command mult:**0.85** dur3（**prep 全體一次性**，`_note` 自承 EV）
- troopLimit: CAVALRY

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 前 2 回敵全體遇襲 | 首句 | **C清** | ambush dur2 |
| 我軍主動/突擊後 | 觸發 | **A建** | **無** activeFired；改 prep 一次性 |
| 隨機敵 1 人 | 選標 | **A建** | 全體 who:enemy |
| 兵力低於我軍主將 | 條件 | **A建** | **未建** |
| 統率-15%×3 回可疊 | 數值 | **A建**(結構) / 數值本體對 | mult0.85 對，但無 stackKey 疊加 |

### A 項精確工單

#### A1 — 反應式統率 debuff 重建（禁 EV）

**原文**:「**我軍全體**發動**主動或突擊**戰法後，**隨機**一名敵軍，**若當前兵力低於我軍主將**，則降統率 15%，持續 3 回合，**可疊加**」

**精確建法**:
```json
{
  "k": "stat",
  "who": "enemy",
  "n": 1,
  "randomTarget": true,
  "stat": "command",
  "mult": 0.85,
  "dur": 3,
  "stackKey": true,
  "when": { "on": "activeFired", "who": "ally" },
  "ifStatCompare": { "stat": "troop", "op": "lt", "vs": "leader" }
}
```
（欄位名以第二棒對齊 lint；語意固定）

**引擎缺口（小擴）**:
1. `ifStatCompare` 現僅四維 + `hpPct`（百分比），**無絕對兵力 `troop`**。本文「當前兵力」= 絕對 troop 比較，非 hpPct。
   - **擴**: `stat==="troop"` → 讀 `u.troop`（對稱 hpPct 特例，~3 行）
   - **禁**默默改用 hpPct（同 START_TROOP 時等價，但傷兵/非滿編開場等邊角不同）
2. `activeFired` who:ally：**已有**（批38；經天緯地 precedent）——主動 **與** 突擊皆呼叫 `activeFired`（charge 路徑 `runChargeWithRecast` 尾呼叫 `activeFiredFn`）
3. 疊加：`stackKey` on stat mult 族需確認 push 為疊層而非覆蓋——第二棒對齊既有「可疊加降屬」precedent

**刪**: prep 常駐全體 mult0.85 段。

**grep 證據**:
- `activeFired` who:ally：engine.js ~L8837+
- charge 後 `activeFiredFn(caster)`：runChargeWithRecast
- `ifStatCompare` + vs:leader：statCompareOk；聚石成金 vs:leader
- 批151 `_todo` 自承半邊缺失

**驗收**: 無主動/突擊時敵統率不掉；每次友軍 active/charge 成功後對 1 隨機敵（僅 troop&lt;主將 troop）疊 -15%×3 回；前 2 回遇襲獨立存在。

### B 項
- 無。可選疊加上限（本文未寫 max——可不設 cap 或 wiki）。

---

## 111. 陷陣營

### 本文（2024-04-09 更新版）
> 將盾兵進階為無往不利的陷陣營：我軍全體武力、統率提高 11→22 點，戰鬥前 3 回合獲得急救狀態，受到傷害時有 40% 機率獲得治療（治療率 30%→60%，受智力影響）；若高順統領，則觸發率和治療率將額外受統率影響

### 現行實作摘要
- stat ally force/command add:**22** dur99
- heal eventTarget coef0.6 rate0.4 scale:intel when.on:damaged until:3
- 高順分支：**未建**

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 武/統 +22 全隊 | **C清** | flat add |
| 前 3 回急救 40%→60% 智 | **C清** | damaged+until:3+rate（批22 時序） |
| **高順→觸發率/治療率額外受統** | **A建** | ifLeaderIs 可判斷；雙 scale 未接 |

### A 項精確工單

#### A1 — 高順統領雙 scale

**原文**:「若**高順**統領，則**觸發率**和**治療率**將**額外**受統率影響」

**精確建法**（骨架真建；乘算斜率屬曲線殘留）:
1. 基礎維持 `rate:0.4` + `rateScale` 無 或僅 intel；`scale:"intel"`
2. 高順時：
   - 觸發率：`rateScale` 改為同時吃 command（或 `rateScale:"maxCommandIntel"` / 新 `rateScale:"intelAndCommand"` 乘積——**「額外」偏乘積或二次 scale，非 max**）
   - 治療率：`scale` 雙屬性（intel×command 或 base intel + ifLeaderIs topup 段 scale:command——topup 加值需公式，**乘積更貼「額外受…影響」**）
3. 閘門：`ifLeaderIs:"高順"`（既有）
4. **曲線 350/375 不單開 B**；無戰報時採全域 SCALE 預設並 `_note` 揭露

**驗收**: 非高順隊與現狀一致；高順隊同智力下觸發/治療隨統率上升。

### B 項
- 不開「缺百分比」B（本文無額外固定%）。
- 可選戰報校準雙 scale 斜率（曲線族）。

---

## 112. 陷陣突襲 ⚠ 高優先

### 本文
> 戰鬥中，自身突擊戰法發動機率提高7.5%→15%（自身為副將時，受武力影響）且自身成功發動突擊戰法後，對目標發動1次兵刃攻擊（傷害率47.5%→95%，第2回合起，有34%→68%機率額外攻擊1名敵軍並使自身突擊戰法發動率提高1.5%→3%）；自身為主將時，普通攻擊有34%→68%機率鎖定敵軍主將。

### 現行實作摘要
- PASSIVE / when.on:**activeFired** / coef:**0.95** / rate1
- chargeup ifLeader 0.15；ifSub 0.15 scale:force
- stack per0.03 max6 stackPer:cast **stackTo:chargeup**
- normalLock ifLeader rate0.68 enemyLeader
- extraHits[0]: coef0.95 sameTarget（突擊後補刀）
- extraHits[1]: coef0.95 rate0.68 when.from:2（第 2 回起額外 1 敵）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 突擊發動率 +15% 主/副拆分 | 首句 | **C清** | ifLeader / ifSub+scale |
| 突擊成功後 95% 補刀 | 中段 | **A建**(精度) | activeFired 亦在 **主動** fire 時觸發；且 **頂層 coef + extraHits[0] 雙 95%** 重疊嫌疑 |
| R2+ 68% 額外攻擊 +3% 突擊率 | 中段 | **C清**(主) | extraHits[1]+stackTo chargeup |
| 主將普攻 68% 鎖敵主 | 末句 | **C清** | normalLock |
| 舊 _todo「每回合無條件 95%」 | — | **部分 stale** | when.on:activeFired 已非 command 每回擲骰；但非「僅突擊」 |

### A 項精確工單

#### A1 — 僅「突擊成功」觸發（非任意 active）

**原文**:「自身成功發動**突擊**戰法後」

**現行**: `when.on:"activeFired"` 在 `t0.type==="active"` **與** charge `runChargeWithRecast` 尾皆會廣播 → **主動成功也吃補刀**（高估）。

**精確建法**:
1. 擴 `when.chargeOnly:true`（或 `when.on:"chargeFired"` 專事件）於 activeFiredFor：僅當本次 firer 事件來源為 charge 時放行
2. 傳入標記：charge 路徑設 `u._lastFireKind="charge"` / active 路徑 `"active"`，activeFiredFor 讀取
3. 效果級 extraHits 同步吃同一閘

**grep 證據**: fight 主迴圈 `if (t0.type === "active") activeFired(u)`；`runChargeWithRecast` 尾 `activeFiredFn(caster)`。

#### A2 — 消除 95% 雙重結算

**原文**:「對目標發動**1次**兵刃攻擊（傷害率…95%）」

**現行**: 頂層 `coef:0.95` 與 `extraHits[0].coef:0.95 sameTarget` 在 activeFired 派發路徑上**可能連打兩次**。

**精確建法**（第二棒擇一）:
1. 頂層 `coef:0`，保留 extraHits[0] 為唯一補刀；或
2. 刪 extraHits[0]，僅頂層 coef + sameTarget 選標（需確認 activeFired 主 coef 目標=「突擊目標」——charge 的 tgt 是否傳入 activeFired 作 evtTarget/mainHit）

**驗收**: 每次突擊成功對突擊目標恰 1 次 95%；R2+ 另骰 68% 第二人。

#### A3 —（可選）stack max:6

本文未寫疊加上限；max:6 為引擎需要的 cap。不單開 B；可 wiki。

### B 項
- 無阻塞%。可選：補刀是否共享突擊會心/破陣。

### 消費端
- activeFiredFor + fireExtraHits；charge 標記閘；stackTo chargeup 已落地

---

## 113. 離月

### 本文
> 戰鬥中，自身受到治療時有20%→40%機率(受智力影響)治療友軍單體(治療率34%→68%，受智力影響)，每回合最多觸發5次；友軍受到治療時，有20%→40%機率(受智力和魅力影響)使其受到傷害降低1.5%→3%(受智力影響)，可疊加5次，持續2回合；第3回合起，自身行動後對敵軍單體造成謀略傷害(傷害率34%→68%，受自身造成溢出治療量影響，觸發後重置累計進度)。

### 現行實作摘要
- heal on:healed rate0.4 rateScale:intel coef0.68 n:1 maxPerRound:5
- mitig eventTarget val0.03 stack max5 dur2 on:healed who:ally rateScale:**intelPlusCharm** rateScaleBase:200
- overflowStrike coef0.68 kind:intel overflowDiv:**10000** `_est` when ownActionEnd from:3
- 頂層 coef 已歸零

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 自身受療→轉療 40%/68%/上限5 | **C清** | 真反應 + maxPerRound |
| 友軍受療→減傷疊 智+魅力 | **C清** | intelPlusCharm |
| R3+ 溢出治療打擊 | **C清** | overflowStrike 真累計+重置 |
| overflowDiv 曲線 | **C清**(曲線族) | 不單開 B；待戰報 |

### A/B
- **無強制 A**。pool hint B_anchor / est 屬曲線殘留，**不升格 B 工單**。
- 第二棒可清 pool todo 或保留 `_est` 揭露。

### 消費端
- healedFor；overflowStrikeFor；healOverflowAccum

---

## 114. 雲聚影從

### 本文
> 戰鬥中，自身即將受到普通攻擊時，有50%機率（受武力影響）使我軍武力最高的單體武將獲得反擊效果（傷害率50%→100%）和急救狀態（受到傷害時，有15%→30%機率恢復自身兵力，治療率50%→100%，受武力影響），持續1回合，隨後使該友軍為自身承受此次普通攻擊。

### 現行實作摘要
- preAttackHook redirectPre guard:max_force rate0.5 rateScale:force
- counter ally targetSel:maxForce coef1（**常駐隊級**，非 1 回合僅代承者）
- heal eventTarget on:damaged rate0.3 coef1 scale:force（**未綁代承窗**）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 即將受普攻 50% 受武 代承 | 首句 | **C清** | redirectPre 真逐次骰 |
| 武力最高獲反擊 100% | 中段 | **A建**(授予窗) | counter 常駐 maxForce，非「僅本次代承 1 回」 |
| 急救 30%→100% 受武 1 回 | 中段 | **A建**(授予窗) | heal on:damaged 無「僅代承者持有 1 回急救狀態」 |
| 隨後代承本次普攻 | 末句 | **C清** | redirectPre 順序 |

### A 項精確工單

#### A1 — redirectPre 命中時 grant 包（反擊+急救 1 回）

**原文**:「使…武將**獲得**反擊效果…和急救狀態…**持續1回合**，隨後使該友軍為自身承受」

**精確建法**:
1. 擴 `hookKind:"redirectPre"` 支援 `grantEffects:[{k:counter...},{k:heal 或 firstAid 狀態...}]` 或 `onRedirectGrant`
2. 僅對 **本次選中的 guard** 推送 counter dur1 + 急救（受損 30% 治 100% scale:force）dur1
3. **刪/停用** 常駐 counter who:ally 與常駐 damaged heal（避免全隊/全時宽鬆）
4. 若急救已有 named status 通道，優先狀態；否則 effect 級 when.on:damaged 掛在 guard 身上 1 回

**grep 證據**: redirectPre ~L3773；批151 `_todo` 自承 grant 包未建模。

**驗收**: 未代承時無反擊/急救；代承成功僅該武將 1 回合內具反擊+急救；代承結束後狀態消失。

### B 項
- 無。

---

## 115. 靈機一動 ⚠ 高優先

### 本文
> （騎兵、器械專屬）使我軍群體（2-3人）智力、統率、魅力提升7.5點→15點（受智力影響），可疊加，持續2-3回合。

- `activationRate`: **0.55**；troopLimit: CAVALRY+SIEGE

### 現行實作摘要
- ACTIVE rate0.55 n:2 nMax:3
- stat intel +15 / command +15，scale:intel，n:2 nMax:3，dur:**3**
- **無 charm**；`_todo` 批92：「charm 僅供 scale 查表，eff() 不讀」

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 2–3 人 / 55% / 騎器 | **C清** | n/nMax + troopLimit + rate |
| 智/統 +15 受智 / 3 回 | **C清** | dur 滿級取 3 |
| **魅力 +15** | **A建** | 舊架構否決 **已過期**（chunk7 魅力入 eff） |
| 可疊加 | **C清**(慣) | 需確認 stat add stack；未寫 max 不開 B |

### A 項精確工單

#### A1 — 補 `stat:"charm"` 段（純資料 + 已通消費）

**原文**:「智力、統率、**魅力**提升…15 點（受智力影響）」

**精確建法**:
```json
{
  "k": "stat",
  "who": "ally",
  "stat": "charm",
  "add": 15,
  "dur": 3,
  "scale": "intel",
  "n": 2,
  "nMax": 3
}
```

**grep 證據**（chunk7 ledger）:
- `scaleOf`/`eff("charm")` 批165
- 臻於至善已落地 `stat` charm flat
- 舊 `_todo` 批92 **stale**

**驗收**: 魅力面板/eff 上升；受 charm scale 的戰法（如顧盼 scale:charm）數值隨之變。

### B 項
- 無。

---

## 116. 青州兵 ⚠ 高優先

### 本文（2021-09-29 重做版）
> 將槍兵進階為沖堅毀銳的青州兵：戰鬥前 2 回合，使我軍群體（2 人）受到普通攻擊時對攻擊者進行一次反擊（傷害率 36%→72%），第三回合回合開始時依次為我軍全體恢復兵力，優先完全恢復我軍兵力最低單體，再恢復我軍其他單體（總治療率 90%→180%，受武力影響，額外受敵軍造成傷害影響）；若曹操統領，治療額外受統率影響

### 現行實作摘要
- counter who:**subs** coef0.72 dur:**2**（副將全體，非嚴格 2 人）
- heal R3 coef1.8 scale:force sharedPool preferLowest n:3
- 曹操 / 敵軍傷害縮放：**未建**

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 前 2 回群體 **2 人** 反擊 72% | 首段 | **A建** | who:subs（副將數≠2）；dur2≈前 2 回但非 when 窗 |
| R3 總治 180% 最殘優先 | 中段 | **C清** | sharedPool+preferLowest |
| 受武力影響 | 中段 | **C清** | scale:force |
| **額外受敵軍造成傷害影響** | 中段 | **A建** | **未建** |
| **曹操統領→額外受統率** | 末句 | **A建** | ifLeaderIs 未接 |

### A 項精確工單

#### A1 — 反擊：n:2 + 前 2 回窗

**精確建法**:
1. counter 目標改「我軍 2 人」（非固定 subs）：`who:"ally", n:2` 或 `n:2` + 優先規則（本文未指定選哪 2 人——可 random 2 / 非主將優先；**缺錨時標可選 B**）
2. 時間窗：`when:{until:2}` 或 counter 支援 `until`/`from`；若 counter 僅 dur，需擴消費端在 own_round&gt;2 不觸發
3. normalOnly 若尚未：本文「受到**普通攻擊**」→ `normalOnly:true`（批G counter 已支援）

#### A2 — 曹操 ifLeaderIs 治療 scale 併統率

**精確建法**: 對稱陷陣營高順——`ifLeaderIs:"曹操"` 時 heal `scale` 雙 force+command（乘積或 maxCommandForce 類）；曲線殘留不單開 B。

#### A3 — 治療「受敵軍造成傷害影響」

**原文**: 總治療率「**額外受敵軍造成傷害影響**」

**現行**: 無。

**精確建法**:
1. 累計「敵軍造成的傷害」= 我軍合計 `dmgAccum`（自身受傷累計，批L 已有）在 R3 治療前讀 `sum(allies.dmgAccum)`
2. 新欄位例 `healScaleByTeamDmgTaken:{div:10000}` 或復用 overflow 風格 `mult = 1 + teamDmg / div`
3. 曲線 div **_est** 不單開 B；骨架真建

**grep 證據**: `dmgAccum` / `bumpDmgAccum`；heal sharedPool 批 F。

**驗收**: 敵輸出越高 R3 奶越高；曹操隊同條件再隨統率升。

### B 項（可選）
- 前 2 回「群體 2 人」固定選標規則（哪 2 人）若需嚴格 wiki。

---

## 117. 韜心惑敵 ⚠ 高優先

### 本文
> 戰鬥首回合，有17.5%→35%機率(受雙方智力差影響)使敵軍全體陷入計窮狀態，，每個目標獨立判定，持續1回合；戰鬥第2回合，使敵軍智力低於自身的武將造成主動戰法傷害降低15%→30%(受雙方智力差影響)，持續3回合。

### 現行實作摘要
- silence enemy rate0.35 dur1（**無** rateCompare / 首回合窗顯式）
- amp enemy val:**-0.3** dur3（**全體全傷害**，無 when.from:2 / ifStatCompare / activeOnly）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 首回合 35% 計窮獨立判定 | 首句 | **C清**(骨架) | silence rate0.35；指揮 prep≈R1 |
| **受雙方智力差**（計窮率） | 括號 | **A建** | 固定 0.35，無 rateCompare |
| R2 起智低於己→主動傷害-30%×3 | 次句 | **A建** | 全體-30% 全傷害，缺三閘 |

### A 項精確工單

#### A1 — 計窮率接雙方智力差

**精確建法**:
1. silence 段：`rateCompare:{stat:"intel"}` 或 per-target `rate * scaleCompareOf(caster, target, {stat:"intel"})`
2. 威武並昭 / 神機妙算 precedent：`scaleCompareOf` 已存在；需確認 silence 的 per-target rate 路徑讀 rateCompare（若僅 enemyLeaderStrike 讀，則擴 applyEffects 對 CTRL 的 per-dest rate）

#### A2 — amp 三段精確化（多半資料）

```json
{
  "k": "amp",
  "who": "enemy",
  "val": -0.3,
  "dur": 3,
  "activeOnly": true,
  "when": { "from": 2 },
  "ifStatCompare": { "stat": "intel", "op": "gt" },
  "scaleCompare": { "stat": "intel", "div": 350 }
}
```

說明:
- `activeOnly:true`：**既有**（amp 批31/164）——「**主動戰法**傷害降低」
- `ifStatCompare op:gt`：參照方(caster)智力 **gt** 目標 → 目標智力低於自身
- `when.from:2`：第 2 回合起套用（持續 3→涵蓋 R2–R4；若 from 在 everyRound 重套需對齊「第 2 回合施加一次 dur3」vs「R2–R4 每回刷新」——本文「戰鬥第2回合，使…持續3回合」偏 **R2 施加一次**）
- 雙方智力差影響 **幅度**：`scaleCompare` 縮放 val（曲線 div 殘留）

**刪**: 無條件全體 amp。

**驗收**: 智高於我的敵不受 -30%；普攻/突擊/不吃 activeOnly；R1 無此 debuff；計窮率隨智力差變。

### B 項
- scaleCompare div 曲線不單開 B。

---

## 118. 顧盼生姿 ⚠ 高優先

### 本文
> 偷取敵軍一名男性武將17.5→35點武力、智力、統率、魅力給自身和友軍單體（受魅力影響），持續2回合，可疊加2次

- `activationRate`: **0.45**（官方調整公告截圖批97 已確認技名/本文）

### 現行實作摘要
- stealStat stats:**[force,intel,command]** amount35 scale:charm victimGender:Male victimN:1 recipientSel:selfAndAlly dur2 maxStack2
- **缺 charm**；`_todo` 批97 以「charm 不進 eff」否決

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 男武將 1 / 自身+友軍單體 / 35 點 / 2 回疊 2 | **C清** | 批97 重建 |
| 受魅力影響 | **C清** | scale:charm→現走 eff("charm") |
| **偷魅力** | **A建** | stats 陣列補 `"charm"`；消費已通 |

### A 項精確工單

#### A1 — `stats` 加入 `"charm"`

**精確建法**:
```json
"stats": ["force", "intel", "command", "charm"]
```

**grep 證據**: chunk7 魅力入 eff；stealStat push_stat_add 寫 statAdds；臻於至善 charm 平加 precedent。

**驗收**: 受害者 charm eff 降、自身與友軍 charm 升；影響 scale:charm 戰法。

### B 項
- 無。

---

## 119. 飛熊軍

### 本文
> 將騎兵進階為飛熊軍：我軍全體受到的治療效果提升16%（董卓統領時，治療效果提升20%）；我軍主將每回合行動時，有60%機率對敵軍群體（2人）造成謀略傷害（傷害率64%，受我軍全體累計造成治療量影響，觸發後重置累計進度）。

### 現行實作摘要
- healBoost 0.16 + ifLeaderIs 董卓 topup 0.04
- overflowStrike coef0.64 kind:intel n:2 rate0.6 ifLeader accumScope:**teamHeal** overflowDiv:10000 `_est` when ownActionEnd

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 治療 +16% / 董卓 +20% | **C清** | base+topup 批147 |
| 主將行動 60%→2 人 64% 隊治療累計 | **C清** | overflowStrike 真建模 |
| overflowDiv | **C清**(曲線族) | 不單開 B |

### A/B
- **無強制 A**。pool B_anchor/est 僅曲線。清或保留 `_est` 揭露。

---

## 120. 高櫓連營

### 本文（現行版）
> 戰鬥開始時，架起箭樓，填裝 10 次（次數為 0 時將失效），每回合發射 2 次，有 50% 機率（受武力影響）額外發射 1 次，對敵軍單體造成兵刃傷害（每次目標獨立選擇，傷害率 41%→82%）並有 50% 機率使其受到傷害提高 3%→6%，可疊加 2 次，首回合額外造成繳械效果，每回合有 37.5%→75% 機率無法普通攻擊，持續 2 回合；自身為主將時，每回合會填裝 1 次

### 現行實作摘要
- ammo:10 ammoReloadLeader:1
- coef0.82；n:2 nMax:3（**均勻 50% 額外 1 發**，無 force scale）
- amp val0.06 stack max2 rate0.5 n:1 broadcast
- disarm rate0.75 dur2 broadcast everyRound

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 填裝 10 / 主將 +1/回 | 首/末 | **C清** | ammo 族批73 |
| 每回 2 發 + 單體 82% | 中段 | **C清** | n=2 底 |
| **50% 受武力額外 +1 發** | 中段 | **A建** | nMax 均勻 randint，**無 rateScale** |
| 受傷 +6% 疊 2 | 中段 | **C清** | stackKey maxStacks:2 |
| 繳械 75%×2 回 | 中段 | **C清** | disarm broadcast |
| 首回合額外繳械 | 原文 | **C清**/核 | 每回 disarm 含首回；「額外」是否首回更高——本文「首回合額外造成繳械」可讀為首回必有繳械通道，現行每回 75% 含首回 **方向可接受**；若嚴格「首回額外一層」可再核 |

### A 項精確工單

#### A1 — 額外發射機率 + rateScale:force

**原文**:「每回合發射 2 次，有 **50% 機率（受武力影響）額外發射 1 次**」

**現行**: `cnt = n + randint(0, nMax-n)` 均勻 50/50，**武力無關**。

**精確建法**（批59/147 已調研）:
```
cnt = n + (rnd() < extraRate * rateScaleOf(caster, "force") ? 1 : 0)
```
- 新頂層欄位例：`extraRate:0.5` + `extraRateScale:"force"`（或 `t.rateScale` 專供 extra）
- **取代** nMax 均勻通道（本戰法）；其他仍用 n/nMax 的戰法零回歸
- 屬**新建 count-roll 縮放通道**，非補接既有 rateScale 布林閘

**grep 證據**: 本條 `_todo`/`_note` 批59 停損結論；n/nMax 消費於 fight 發射計數。

**驗收**: 高武力額外第 3 發機率 &gt; 低武力；底 2 發固定。

### B 項
- 無。

---

## 統計

| 分類 | 筆數 | 戰法 |
|---|---|---|
| **C 清**（無強制工單） | 4 | 連環計、錦囊妙計、離月、飛熊軍 |
| **A 建為主** | 10 | 鎮扼防拒、鐵騎驅馳、陷陣營、陷陣突襲、雲聚影從、靈機一動、青州兵、韜心惑敵、顧盼生姿、高櫓連營 |
| **B 錨為主** | 1 | **鋒芒畢露** |

**15 = 4C + 10A + 1B**（離月/飛熊僅 overflowDiv 曲線殘留→C；陷陣營主幹 C 但高順段 A→歸 A；鋒芒整體 B。）

### 高優先動刀序（建議第二棒）

1. **靈機一動 / 顧盼生姿** — 魅力入 eff 後**純資料**補 charm（零/微引擎，對齊 chunk7）
2. **韜心惑敵** — activeOnly + ifStatCompare + when.from（多半資料）
3. **鐵騎驅馳** — activeFired 反應式重建 + troop 比較小擴
4. **鎮扼防拒** — rateScale 資料 + 選標/同 dest 綁定
5. **陷陣突襲** — chargeOnly 閘 + 雙 95% 去重
6. **青州兵** — counter 窗/2 人 + 曹操 + 敵傷縮放
7. **高櫓連營** — extraRate+force scale 新通道
8. **雲聚影從** — redirectPre grant 包
9. **陷陣營** — 高順雙 scale
10. **鋒芒畢露** — 等 B 錨

---

## 新原語 / 引擎擴充彙總（本 chunk 需求）

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `stats` 補 `"charm"` | 靈機一動、顧盼生姿 | **資料**（消費已通） | chunk7 魅力 eff |
| `rateScale:"intel"`×3 | 鎮扼防拒 | **資料** | 通用 e.rate 通道 |
| preferSubExcludeSelf 選標/guard | 鎮扼防拒 | **需新** | 優先非己副將 |
| sameDests / alsoApply heal | 鎮扼防拒 | **需新或拼** | 援護=休整同一人 |
| `when.on:activeFired, who:ally` + stat stack | 鐵騎驅馳 | **既有拼裝** | 刪 EV 全體 |
| `ifStatCompare` stat:`troop` | 鐵騎驅馳 | **小擴** | 絕對兵力 vs leader |
| ifLeaderIs + 雙 scale（intel×command） | 陷陣營、青州兵 | **半既有** | ifLeaderIs 有；乘積 scale 或可新建 |
| `when.chargeOnly` / fireKind 標記 | 陷陣突襲 | **需新** | 僅突擊觸發 |
| 頂層 coef 與 extraHits[0] 去重 | 陷陣突襲 | **資料** | 禁雙 95% |
| redirectPre `grantEffects` | 雲聚影從 | **需擴** | 反擊+急救 1 回僅代承者 |
| counter n:2 + until:2 + normalOnly | 青州兵 | **半既有** | normalOnly 有；n/窗或需擴 |
| heal 受 team dmgAccum 縮放 | 青州兵 | **需新** | 敵造成傷≈我方 dmgAccum 和 |
| silence/amp `rateCompare`/`scaleCompare` | 韜心惑敵 | **半既有** | 函式有；CTRL/amp 接線核 |
| amp `activeOnly`+`ifStatCompare`+`when.from` | 韜心惑敵 | **既有拼裝** | |
| `extraRate`+`extraRateScale` 取代 nMax 均勻 | 高櫓連營 | **需新** | count-roll 縮放通道 |
| overflowDiv 戰報校準 | 離月、飛熊軍 | **曲線殘留** | 不開 B 工單 |

---

## B 錨 wiki 查證名單

| 優先 | 戰法 | 缺什麼 | 建議來源 |
|---|---|---|---|
| **P0** | **鋒芒畢露** | 會心/奇謀每次 +%（或滿級值）、持續、疊加上限、受益人數 | 傳承卡面截圖；中/日 wiki 全文 |
| P2（可選） | 青州兵 | 前 2 回「群體 2 人」固定選誰 | wiki/戰報 |
| P2（可選） | 陷陣突襲 | 補刀疊層 max；雙擊是否分享突擊詞條 | 戰報 |
| P2（可選） | 鎮扼防拒 | 「優先副將」嚴格度 fallback | wiki 一句 |
| — | 離月/飛熊 overflowDiv | 曲線校準 | 戰報樣本（**非阻塞**） |
| — | 陷陣營/青州兵 雙 scale | 斜率 | 戰報（**非阻塞**） |

**本 chunk 無**「資料維度缺口（蠻族/黃巾）」類 B。

---

## 與 pool.json 標註差異（供第二棒/統籌）

| 戰法 | pool.hint | pass1 終判 | 說明 |
|---|---|---|---|
| 連環計 | A_build | **C** | healToCaster 已落地，todo 滯後 |
| 錦囊妙計 | A_build | **C** | 完整 |
| 離月 | B_anchor | **C** | 機制真建；僅曲線 |
| 飛熊軍 | B_anchor | **C** | 同上 |
| 鋒芒畢露 | A_build | **B** | 無數字不可 A |
| 靈機/顧盼 | A_build | **A**（升級） | charm 否決因 chunk7 解除 |
| 其餘 A_build | A_build | **A** | 與 pool 一致方向 |

**pool.json**: 沿用慣例本棒**不寫回**（唯讀快照）。

---

*本檔為 chunk8 pass1 唯一產出。嚴禁本棒改專案檔 / git。*
