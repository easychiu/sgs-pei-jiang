# 禁近似戰役 · 批167 chunk9 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 121–135 筆（`items[120..134]`，共 15 戰法）
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（本 15 筆**無逐名新裁決**；**截圖>wiki**；wiki 本文可能整段過時）
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk8_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk8_ledger.md`（**上棒 10A+1B 落地，C4 維持**）
  - **權威資料**: 雙引擎共用 `docs/data/tactics_parsed.json`（根目錄 `data/tactics_parsed.json` 可能滯後，**禁止**作現行行為依據）
  - **本文**: `data/tactics.json` effectText（另有 `activationRate` 欄可作發動率錨）
  - **新可用原語**（chunk8 落地 + 可複用，本棒再擴）:
    - `alsoApply`（同骰授予）
    - `prefer_sub_exclude_self`
    - `ifStatCompare` troop
    - `ifLeaderIsScale` + `ifLeaderIsRateScale`
    - `chargeOnly` + `_lastFireKind`
    - `h.grantEffects`（redirectPre）
    - `healScaleByTeamDmgTaken`
    - `extraRate` count-roll
    - `rateCompare` + `scaleCompare` 泛化
  - 另本 chunk 相關既有: `lossScaleMax`（**反擊者自身**損兵縮放，虎衛軍）/ `ifTargetHpBelow` / `ifLeader` / `rateScaleIfGender` / `choices` / `block`+`everyRound` / `splash` / `targetSel:minTroop` / `lockTarget`（**僅戰法 coef/effects，不進普攻**）/ `DOT_NAME_BY_TACTIC` 單名 / `pushStatAdd` 同 src 刷新 vs 無 src/maxStack 真疊

## 範圍名單（pool items[120..134]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 121 | 鬼神霆威 | false | true | A_build |
| 122 | 魅惑 | false | true | A_build |
| 123 | 魚鱗陣 | false | true | A_build |
| 124 | 鴆毒 | true | true | A_build |
| 125 | 鴟苕鳳姿 | false | true | A_build |
| 126 | 不辱使命 | false | true | A_build |
| 127 | 千里饋糧 | true | false | A_build |
| 128 | 威風凜凜 | false | true | A_build |
| 129 | 屠几上肉 | true | false | A_build |
| 130 | 明察秋毫 | true | false | A_build |
| 131 | 機略縱橫 | false | true | B_anchor |
| 132 | 爭分奪秒 | true | false | A_build |
| 133 | 白眉 | true | false | A_build |
| 134 | 矢志不移 | false | true | A_build |
| 135 | 知己知彼 | true | false | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 121 | 鬼神霆威 | 1–2 | **A** 主將+低血「受目標損失兵力」連續縮放未建；固定 extraHits 半幅二元近似 | **高** |
| 122 | 魅惑 | 0 | **C** choices 三控 + rateScaleIfGender 女+intel | 低 |
| 123 | 魚鱗陣 | 3 | **A×3** block 非受擊反應；雙段率缺主將武/統 rateScale；heal 率同 | **高** |
| 124 | 鴆毒 | 1 | **A** 統率-60「可無限疊加」仍同 src 刷新；武-60%/毒發 **C** | **高** |
| 125 | 鴟苕鳳姿 | 3 | **A×3** 目標損兵縮放 amp；普攻鎖 minTroop；禁療應掛普攻命中非 prep 一次 | **高** |
| 126 | 不辱使命 | 0 | **C** 220% 兵刃 + 30% 震懾 | 低 |
| 127 | 千里饋糧 | 0 | **C** 幽靈已 `type:none`（user 查無）；無工單 | 低 |
| 128 | 威風凜凜 | 多B+1A | **B** 本文摘要無%；choices 骨架在；75% 二段/prep/群體語意待錨 | **高**(錨) |
| 129 | 屠几上肉 | 0 | **C** phys1.5+intel extraHits1.5；`_est` 滯後衛生 | 低 |
| 130 | 明察秋毫 | 全B | **B** 占位本文+`type:none`；待查證是否幽靈 | **高**(錨) |
| 131 | 機略縱橫 | 1 | **A** 灼燒+中毒雙具名；單名「灼燒」登記半邊（pool 標 B 過時） | 中 |
| 132 | 爭分奪秒 | 全B | **B** 占位本文+`type:none` | **高**(錨) |
| 133 | 白眉 | 0 | **C** rateup 12%；`_est` 滯後衛生 | 低 |
| 134 | 矢志不移 | 1 | **A** 群攻 50% 真骰仍 EV val0.5；武力 ramp **C** | **高** |
| 135 | 知己知彼 | 多B | **B** 摘要無%；-10%/+15% 皆 `_est`；「有机率」無 rate | **高**(錨) |

**曲線族（350/375 / overflowDiv）**: 本 15 筆**無**單獨升格 B 的曲線殘留（魚鱗主將雙屬 rateScale 斜率、鬼神/鴟苕損兵線性曲線——骨架落地後曲線可 `_est` 不單開 B）。

**chunk8 新原語對本 chunk**:
- `alsoApply` / `prefer_sub_exclude_self` / `chargeOnly` / `grantEffects` / `healScaleByTeamDmgTaken` / `extraRate` / `rateCompare`+`scaleCompare` / troop `ifStatCompare`：**本 15 筆無直接消費缺口**（可作拼裝參考）。
- 可複用既有: `lossScaleMax` 精神→**目標**損兵版（鬼神/鴟苕）、`ifLeader`+`ifTargetHpBelow`（鬼神已半用）、`when.on:damaged`+block（魚鱗）、`splash`+procRate（矢志）、`pushStatAdd` maxStack/無 src（鴆毒）、`choices`+hitsRepeat/excludePrev（威風）。

**否決防呆（本棒自檢 + chunk6–8 ledger）**:
- **資料維度不存在 → B 缺口，不開工單**: 本 chunk **無**蠻族/黃巾類；**有**幽靈/占位本文（千里饋糧已除名 C；明察/爭分/知己/威風 → B 查證）。
- EV 折算一律 **A建**（矢志 splash val0.5；鬼神固定 extra 半幅；魚鱗 everyRound 非受擊）。
- 曲線常數 alone → 不開 B。
- 截圖/wiki 衝突時標「疑wiki過時」；威風/知己/明察/爭分本文明顯殘缺，**優先 B 查證**而非用 `_est` 升格 A。
- 上棒慣例：**可建則開工單**——鴆毒無限疊加舊「工程限制」過期（`pushStatAdd` 無 src / `maxStack` 真疊已存在）；機略雙具名可 `e.names` 擴充，**不**因批153「待 user 裁決」而停標 A。

---

## 121. 鬼神霆威 ⚠ 高優先

### 本文（data/tactics.json）
> 普通攻擊之後，對攻擊目標再次發起一次兵刃攻擊（傷害率 102%→204%），自身為主將且當目標兵力低於 50% 時，額外提高傷害（受目標損失兵力影響，最多提高 25%→50%）

- `activationRate`: **0.35**（BURST/S/EVENT）

### 現行實作摘要（docs）
- CHARGE / phys / coef:**2.04** / rate:0.35 / n:1
- `extraHits[0]`: coef:**1.02** / sameTarget / `ifLeader:true` / `ifTargetHpBelow:0.5`
- `_todo`: 承認連續動態曲線未建，固定半幅二元近似

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 普攻後再打 204% 兵刃 | 首段 | **C清** | charge coef2.04 rate0.35 |
| 主將 + 目標兵力&lt;50% | 條件 | **C清**(閘) | ifLeader + ifTargetHpBelow:0.5 **已接** |
| **額外提高傷害，受目標損失兵力，最多+50%** | 末段 | **A建** | 固定再打 **102%** 一段（≈滿級+50%的半幅/中點），**與損失比例無關** |

### A 項精確工單

#### A1 — 目標損兵連續縮放（取代固定 extraHits 半幅）

**原文**:「**額外提高傷害**（**受目標損失兵力影響**，最多提高 **25%→50%**）」——在「主將且目標&lt;50%」閘門內，對**本次 204% 那一下**做倍率加成，非另開與損失無關的固定第二段。

**現行偷法**: 條件成立時**永遠**再結算 coef1.02 獨立 hit（二元開關 + 固定半幅）。

**精確建法**（第二棒選一）:
1. **首選**: 主 coef 段條件式 bonus：
   - 閘: `ifLeader` + `ifTargetHpBelow:0.5`（既有）
   - 倍率: `coef *= 1 + lostPct * targetLossScaleMax`，`targetLossScaleMax:0.5`（滿級）
   - `lostPct = clamp((START_TROOP - target.troop) / START_TROOP, 0, 1)`（對稱虎衛 `lossScaleMax` 公式，但讀**目標**非自身）
2. 或 `extraHits` 改為「同一下的倍率補丁」而非獨立 hit（避免三連段視覺/統計）
3. **刪**: 固定 `extraHits coef:1.02` 半幅近似

**新原語需求**: `targetLossScaleMax`（或 `lossScaleMax`+`lossScaleWho:"target"`）——消費端 hit/charge/extraHits 在算 coef 時讀**目標**損兵比例。既有 `lossScaleMax` **僅** counterGuards 讀**反擊者自身**，**不可**直接誤用。

**禁**: 用 caster `scale:force` 或 `maxStat` 冒充「目標損失兵力」。

**grep 證據**:
- `ifTargetHpBelow` / `ifLeader`: engine.js dests filter + extraHits 條件
- `lossScaleMax`: engine.js hit() counterGuards ~L2735（self only）
- `engine_limitations.md` §12「依目標狀態縮放」

**驗收**: 非主將或目標≥50% → 僅 204%；主將+目標低血 → 加成隨目標損兵 0→50% 連續上升，滿損≈+50%（非固定再+102% 段）。

### B 項
- 無阻塞數字（204%/50%/0.35 本文齊）。
- 可選: 「最多+50%」是乘算 (×1.5) 還是加算傷害率 (+50pp)——建議戰報一句；預設乘算與虎衛 lossScaleMax 同構。

### 消費端
- charge 主 fire + extraHits 條件；需擴 **target** 損兵 scale

---

## 122. 魅惑

### 本文
> 自身受到普通攻擊時，有 22.5%→45% 機率使攻擊者進入混亂（攻擊和戰法無差別選擇目標）、計窮（無法發動主動戰法）、虛弱（無法造成傷害）狀態的一種，持續 1 回合，若自身為女性，觸發機率額外受智力影響

- `activationRate`: **1**

### 現行實作摘要
- PASSIVE / rate:**0.45** / when.on:**attacked**
- `choices`×3: chaos / silence / amp val:-1（虛弱），均分 weight
- `rateScaleIfGender:"Female"` + `rateScale:"intel"`

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 受普攻 45% 三選一 1 回 | **C清** | on_hit + choices 批27 |
| 女+智力縮放觸發率 | **C清** | rateScaleIfGender 批52；批73 實跑驗證 |

### A/B
- **無強制工單**。pool `todo:true` 滯後，第二棒可清。
- 可選衛生: silence 分支缺顯式 `n:1`（chaos/amp 有）；若 on_hit 路徑已鎖攻擊者則行為正確，否則補 n:1 保險。

### 消費端
- on_hit_for + pick_choice；rateScaleIfGender

---

## 123. 魚鱗陣 ⚠ 高優先

### 本文
> 戰鬥中，我軍副將統率提升27.5→55；且前3回合副將受到傷害時有12.5%→25%機率(受主將武力和統率影響)獲得1次抵禦，第5回合起，主將受到傷害時有12.5%→25%機率(受主將武力和統率影響)獲得治療(治療率15%→30%，受統率影響)。

- `activationRate`: **1**（FORMATION/S）

### 現行實作摘要
- COMMAND
- stat subs command **add:55** dur99
- block subs val1 times1 **everyRound** rate0.25 when.until:3（**非** on:damaged）
- heal leader coef0.3 scale:command rate0.25 when.from:5 **on:damaged**
- `_todo` 批151: block 改反應式 + 雙段 rateScale 主將 force/command

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 副將統率 +55 flat | 首句 | **C清** | stat.add:55（批26 mult→add） |
| **前3回副將受傷害時** 25% 獲1次抵禦 | 中段 | **A建** | everyRound 回合初擲骰，**非**每次受擊判定 |
| **受主將武力與統率影響**（抵禦率） | 括號 | **A建** | rateScale **未接**；亦非「主將」屬性源 |
| 第5回起主將**受傷害時** 25% 治 30% 受統 | 末段 | **C清**(時序/治) | on:damaged+from:5+coef0.3+scale:command |
| **受主將武/統影響**（治療觸發率） | 括號 | **A建** | heal 無 rateScale；無 from-leader |

### A 項精確工單

#### A1 — block 改 `when.on:"damaged"` 真反應式

**原文**:「副將**受到傷害時**有…機率獲得1次抵禦」

**精確建法**:
```json
{
  "k": "block",
  "who": "subs",
  "val": 1,
  "times": 1,
  "rate": 0.25,
  "when": { "on": "damaged", "until": 3 },
  "who": "eventTarget"
}
```
（who 語意: 僅受傷的副將本人獲抵禦——`eventTarget` 或 who:subs + victim 過濾；**禁**維持 everyRound 全副將同步骰。）

**grep**: onHitEffectTacs 已支援 e.when.on damaged；block push 既有。

#### A2 — 兩段觸發率 `rateScale` 讀**主將**武力+統率

**原文**:「受**主將**武力和統率影響」（抵禦率 + 治療率各一）

**精確建法**:
1. 新: `rateScaleFrom:"leader"` + 複合 `rateScale:"forceAndCommand"`（或分兩次乘 `rateScaleOf(leader,force)*rateScaleOf(leader,command)` 再歸一——曲線族可 `_est`）
2. 套在 block 與 heal 的 **rate** 通道（非 heal 的 scale:command 治療量——該段已對「治療率受統率」）

**禁**: 用陣法持有者自身 force 冒充主將。

#### A3 — heal 段補同一套主將雙屬 rateScale

與 A2 同構，掛在 effects heal 的 rate 上。

### B 項
- 無阻塞數字（55/25%/30%/from5 齊）。
- 可選: 主將武×統複合曲線形狀（和/積/max）——戰報校準，不阻塞骨架。

### 消費端
- block onHit 反應；rateScaleOf 需 **leader 源** + 雙屬

---

## 124. 鴆毒 ⚠ 高優先

### 本文
> 對敵軍單體施加鴆毒，使其武力降低30%→60%（受智力影響），持續1回合；1回合後毒發，對目標造成謀略傷害（傷害率113%→226%，受智力影響），並使其統率降低30→60點（受智力影響），可無限疊加，持續到戰鬥結束。發動機率為70%。

- `activationRate`: **0.7**

### 現行實作摘要
- ACTIVE / rate0.7 / n:1
- stat force **mult:0.4** dur1 scale:intel n:1（批151 已對齊 -60%）
- dot coef:**2.26** dur1 n:1（毒發）
- stat command **add:-60** dur99 scale:intel n:1（**同 src 刷新**，`_est`+`_todo` 無限疊加）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 武-60%×1 回受智 | 首段 | **C清** | mult0.4 scale:intel |
| 1 回後毒發 226% 謀略 | 中段 | **C清** | dot dur1（非 settle） |
| 統率-60 點受智至戰鬥結束 | 末段 | **C清**(單次) | add-60 dur99 scale:intel |
| **可無限疊加** | 末段 | **A建** | pushStatAdd **同戰法名 src 刷新**，重施不累加 |

### A 項精確工單

#### A1 — 統率 debuff 真無限疊加

**原文**:「統率降低30→60點…**可無限疊加**，持續到戰鬥結束」

**精確建法**（對齊 `pushStatAdd` 既有語意）:
1. **方案 (a)**: 不傳 src（或 src 每次施放唯一）→ 每次 push 新實例累加
2. **方案 (b)**: `stackKey` + 高/無 `maxStacks`（對稱鐵騎 stackKey 族）
3. **方案 (c)**: `maxStack:99` + 同 src 允許多筆（見 pushStatAdd maxStack 分支）

**刪**: 「工程限制無法疊加」舊 `_note` 否決——chunk8 鐵騎已證明 stack 通道可建。

**驗收**: 同一目標被鴆毒命中 N 次 → 統率 flat 累扣 ≈ N×(60×intelScale)，非永遠 -60。

### B 項
- 無。數字滿級齊（0.4/2.26/60/0.7）。

### 消費端
- k===stat add 分支 pushStatAdd；DOT 名「鴆毒」已登記獨立具名（不併入中毒 canonical）

---

## 125. 鴟苕鳳姿 ⚠ 高優先

### 本文（2024-07-03 更新增強版）
> 戰鬥中，自身普通攻擊傷害提高 40%→80%（受目標損失兵力影響）且鎖定敵方兵力最低單體，且普通攻擊時有 35%→70% 機率使目標進入禁療狀態，持續 1 回合

（原始版本含「第5回合起才鎖定」——**以 2024-07-03 增強版為準**：開戰即鎖）

- `activationRate`: **1**

### 現行實作摘要
- PASSIVE
- amp self val:**0.8** dur99 **normalOnly**（**固定**，無目標損兵）
- healblock enemy rate0.7 n:1 **targetSel:minTroop** dur1（**疑 prep 一次**，非普攻時）
- `_todo`: §12 目標縮放 + §13 普攻鎖標

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 普攻傷害 +80% | 首段 | **C清**(幅) | amp normalOnly val0.8 |
| **受目標損失兵力影響** | 括號 | **A建** | 固定 80%，早期高估/殘血低估 |
| **鎖定敵方兵力最低** | 中段 | **A建** | **未建**；普攻仍隨機（engine_limitations §13） |
| **普通攻擊時** 70% 禁療目標 1 回 | 末段 | **A建** | healblock prep 向 minTroop 一次；**非**「本次普攻命中者」 |

### A 項精確工單

#### A1 — amp 受**目標**損失兵力縮放

**精確建法**:
- amp 消費端（addbonus 結算普攻傷害時）讀**當次攻擊目標** `lostPct`，`val_eff = 0.8 * f(lostPct)` 或 `val_eff = 0.8 * lostPct`（「受影響」常見讀法：滿損才滿 80%；若為「基礎+損兵加成」需 wiki 一句）
- 新原語例: `e.targetLossScale:true` / `scaleBy:"targetLostTroop"`（§12 缺口正式落地）
- **對稱**鬼神 A1 的 target 損兵公式，可共用

#### A2 — 普攻目標鎖定 minTroop

**精確建法**（§13 修法方向）:
- 戰法級 `normalAttackTargetSel:"minTroop"`（或 Unit 旗標由 passive 掃描寫入）
- `doNormalAttack`/`pickTarget`：有旗標則 `pickByCriterion(fo, minTroop)`，否則隨機
- 2024 增強版：**整場**鎖定，非 from:5

#### A3 — 禁療掛「普攻命中時」對**該目標**

**精確建法**:
```json
{
  "k": "healblock",
  "who": "eventTarget",
  "dur": 1,
  "rate": 0.7,
  "when": { "on": "dealtDamage" },
  "normalOnly": true
}
```
（或 onHit 攻擊者側 everyN.on:attack 後 apply；**禁** prep 對 minTroop 一次）

**刪**: 無 when 的 prep healblock + targetSel minTroop 錯位（鎖標應在普攻選標，禁療應在命中）。

### B 項
- 可選: amp 與 lostPct 的精確函數（線性滿額 vs 基礎+bonus）——戰報/wiki；不阻塞 A2/A3。

### 消費端
- amp() 普攻；pickTarget；dealtDamage/on attack 反應

---

## 126. 不辱使命

### 本文
> 對敵軍單體造成一次兵刃攻擊（傷害率110% → 220%），并有15% → 30%概率施加震懾狀態（無法行動），持續1回合

- `activationRate`: **0.4**

### 現行實作摘要
- ACTIVE / phys / coef:**2.2** / rate0.4 / n:1
- stun enemy dur1 rate:**0.3**

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 220% 兵刃 | **C清** | 頂層 coef |
| 30% 震懾 1 回 | **C清** | e.rate 批23/24 |

### A/B
- **無**。清 pool todo。

---

## 127. 千里饋糧

### 本文
- `data/tactics.json`：**無條目**

### 現行實作摘要
- `type:"none"` / `_est` / heal+force `_note`: 批95 幽靈排除——user 遊戲內搜尋查無（2026-07-22）；matchmaker 過濾

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 整條幽靈 | **C清**(已除名) | 對稱七步成詩 type:none；**無動刀工單** |

### A/B
- **無**。若日後遊戲出現同名，依截圖重建（非本棒）。
- pool `hint:A_build` **滯後**。

---

## 128. 威風凜凜 ⚠ 高優先(錨)

### 本文
> 紀靈自帶。對敵單體造成嘲諷或繳械，並有機率額外釋放一次造成群體控制。

（**無任何 → 箭頭或裸百分比**——摘要級；`activationRate:0.45` 欄有）

### 現行實作摘要
- ACTIVE / rate0.45 / n:1 / **prep:1**
- choices 50/50: disarm dur2 n1 / taunt dur2 n1
- `_todo`: **75%** 額外再施一次、排除已選目標——**完全未建模**

### 分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 嘲諷或繳械擇一 | 中段 | **C清**(骨架) | choices 均分 |
| 單體 | 中段 | **C清** | e.n:1 |
| 準備回合 / 持續 / 額外段% / 「群體控制」 | （缺） | **B錨** | prep:1 與 75% 二段來自舊 `_todo`/慣例，**本文無錨** |
| 75% 二段排除已選 | `_todo` 敘 | **A建**(錨到後) | 未建；需 excludePrev 選標 |

### A 項
- **暫緩**至 B 錨到貨；錨到後草稿:
  1. 補全文數字（dur/prep/二段率/是否群體）
  2. 二段: `rate:0.75` + 再 roll choices + `excludeTargets: firstDest`（新或 hitsRepeat+exclude）
  3. 若「群體控制」= 第二段 n&gt;1，改 n

### B 項錨點（**建議 wiki/截圖查證**）
1. 完整 effectText（中/日 wiki「威風凜凜」/紀靈自帶）
2. 嘲諷/繳械持續回合、是否準備 1 回
3. 「額外釋放一次」機率（`_todo` 稱 75%——**需截圖確認**）
4. 第二段目標數（單體獨立選 vs 群體）
5. 發動率 45% 是否滿級

**升格後 A 草稿**: 保留 choices；加第二段獨立選標；核 prep。

---

## 129. 屠几上肉

### 本文
> 對敵軍單體發動兵刃攻擊(150%)與謀略攻擊(150%)。

- `activationRate`: **0.35**

### 現行實作摘要
- ACTIVE / coef:**1.5** phys + extraHits coef:**1.5** kind:**intel** / rate0.35 / n:1
- `_est:true`（**滯後**——本文即寫 150%/150%，非估計成長中值）

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 兵刃 150% + 謀略 150% 同目標 | **C清** | 批13 拆段 |

### A/B
- **無強制工單**。可選衛生: 清 `_est`（非行為）。
- 可選 wiki: 是否有成長區間（本文無 → 區間）——不阻塞。

---

## 130. 明察秋毫 ⚠ 高優先(錨)

### 本文
> 【待核實】可能是提升偵察效果或減少戰鬥中負面狀態判定概率的補位名稱。

### 現行實作摘要
- `type:"none"` / effects:[] / `_est`

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 全文占位 | **B錨** / 資料缺口 | 無法 A；可能幽靈（對稱千里饋糧） |

### B 項錨點
1. 遊戲內/傳承是否存在「明察秋毫」
2. 若存在：完整卡面截圖 effectText
3. 若不存在：user 裁決除名（維持 type:none）

### A 項
- **無**（禁臆造機制）

---

## 131. 機略縱橫

### 本文
> 準備1回合，對敵軍群體（2人）造成灼燒，中毒狀態，每回合持續造成傷害（傷害率29% → 58%，受智力影響），持續2回合

- `activationRate`: **0.45**

### 現行實作摘要
- ACTIVE / prep1 / rate0.45 / n:2
- dot enemy coef:**0.58** dur2 n:2
- `DOT_NAME_BY_TACTIC["機略縱橫"]="灼燒"`（**僅**灼燒）
- `_todo` 批153: 中毒次名「真建不出」待雙態原語

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| prep1 / 2 人 / 58%×2 回 / 智 | 全文 | **C清** | 頂層+dot |
| **灼燒，中毒** 雙具名同時 | 中段 | **A建** | 只登記「灼燒」；純「中毒」檢查會漏 |

### A 項精確工單

#### A1 — 雙具名 dot（單次傷害、雙狀態標籤）

**原文**:「造成**灼燒，中毒**狀態」——**一個**持續傷害實例，同時具備兩個具名（供 `ifTargetHas` 雙向命中）。

**精確建法**:
1. 新: `e.names:["灼燒","中毒"]` 或 `e.dotNames:[...]`
2. `resolveDotName` / `u.dots` 存儲 / `targetHas` / `countNamedStatuses` 支援陣列或複合鍵
3. **禁**: 拆兩筆各 coef0.58（傷害翻倍）；**禁**只留單名並稱完成

**對批153「待 user 裁決」**: 禁近似令下屬**可建引擎擴充**，標 A 開工；成本為正交小擴（單一戰法驅動但原語可復用）。

### B 項
- pool `hint:B_anchor` **過時**——數字齊，非缺錨。

### 消費端
- resolveDotName / ifTargetHas / dots tick

---

## 132. 爭分奪秒 ⚠ 高優先(錨)

### 本文
> 【待核實】可能為提升行動順位或縮短準備回合類的戰法機制。

### 現行實作摘要
- `type:"none"` / effects:[] / `_est`

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 全文占位 | **B錨** / 資料缺口 | 同明察 |

### B 項錨點
1. 是否存在於遊戲/wiki
2. 完整效果與發動率（欄位 0.4 是否可靠）
3. 幽靈則維持 type:none

---

## 133. 白眉

### 本文
> 自身主動戰法發動幾率提高12%。

- `activationRate`: **1**

### 現行實作摘要
- PASSIVE / rateup self val:**0.12** dur99
- `_est:true`（**滯後**——本文即 12%）

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 主動發動率 +12% | **C清** | rateup 0.12 |

### A/B
- **無**。可選清 `_est`。

---

## 134. 矢志不移 ⚠ 高優先

### 本文
> 前2回合獲得群攻（傷害率50% → 100%）狀態但只有50%概率發動群攻（普通攻擊時對目標同部隊其他武將造成傷害）效果，第3回合起每回合提高7.5 → 15武力，持續 5 回合。

- `activationRate`: **1**

### 現行實作摘要
- splash self val:**0.5** dur2（**EV**: 100%×50%→固定 0.5，**無真骰**）
- force ramp rounds 3–7: +15/+30/+45/+60/+75（**C**，批75 已刪第8 段溢）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 前 2 回群攻 100% 濺射同隊 | 首段 | **C清**(機制) | splash 批K/75 |
| **只有 50% 概率發動群攻** | 首段 | **A建** | val:0.5 **EV 折算**；doNormalAttack 見 splash&gt;0 **必觸發** |
| 第3起每回+15 武×5 回 | 末段 | **C清** | 五段 absolute refresh |

### A 項精確工單

#### A1 — splash 真 50% 骰（禁 EV）

**原文**:「群攻（傷害率 **100%**）…**只有 50% 概率**發動」

**精確建法**:
```json
{ "k": "splash", "who": "self", "val": 1.0, "rate": 0.5, "dur": 2 }
```
- 消費端 `doNormalAttack` splash 分支: `if (splashRatio>0 && rnd()<procRate)` 再對 mates hit
- `procRate` 來自 add 條目或並行 `splashRate` buff；未帶 rate 時維持 val 必觸發（零回歸瞋目橫矛等）

**刪**: val:0.5 充當機率折算。

**grep 證據**: engine.js ~L3818 `splashRatio = u.addbonus("splash")` 無骰；`_todo` 批152 自承。

**驗收**: 前 2 回約半數普攻無濺射；濺射命中時為 **100%** 兵刃比而非 50%。

### B 項
- 無。

---

## 135. 知己知彼 ⚠ 高優先(錨)

### 本文
> 首回合降低敵我雙方傷害，隨後我方行動時有机率提升全體造成的傷害，具備控制節奏能力。

（**無任何百分比**——摘要級 EVENT/S）

### 現行實作摘要
- COMMAND
- amp enemy val:**-0.1** dur1 `_est`（僅敵方輸出側；我方減傷未建）
- amp ally val:**0.15** dur99 when.from:2（**無 rate**，與「有机率」字面衝突）

### 分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 首回降敵我傷害 | 首句 | **B錨** | -10% 敵 amp `_est`；我方 mitig **缺** |
| 隨後有机率升我方傷害 | 次句 | **B錨** | +15% 常駐 from:2，**無 rate** |

### A 項
- **暫無**（禁把 -10%/+15% 升格為精確）

### B 項錨點（**建議 wiki/截圖查證**）
1. 首回合敵我傷害降低的**具體 %**（是否對稱、是否分造成/受到）
2. 「隨後」起始回合、增傷 %、**機率**、持續（1 回/至終場）
3. 是否限定兵種/主將
4. 來源: EVENT 卡面截圖；中/日 wiki「知己知彼」

**升格後 A 草稿**: 首回雙向 mitig 或 amp；後續 amp+rate+合理 dur；刪無依據 `_est`。

---

## 統計

| 分類 | 筆數 | 戰法 |
|---|---|---|
| **C 清**（無強制工單） | 5 | 魅惑、不辱使命、千里饋糧、屠几上肉、白眉 |
| **A 建為主** | 6 | 鬼神霆威、魚鱗陣、鴆毒、鴟苕鳳姿、機略縱橫、矢志不移 |
| **B 錨為主** | 4 | 威風凜凜、明察秋毫、爭分奪秒、知己知彼 |

**15 = 5C + 6A + 4B**

### 高優先動刀序（建議第二棒）

1. **矢志不移** — splash `val:1+rate:0.5` 消費端小擴（EV→真骰，禁近似核心）
2. **鴆毒** — 統率無限疊（資料/既有 pushStatAdd，微或零引擎）
3. **魚鱗陣** — block on:damaged + 主將雙屬 rateScale（資料+中擴）
4. **鬼神霆威** — targetLossScaleMax 取代固定 extraHits（與鴟苕共用原語）
5. **鴟苕鳳姿** — 目標損兵 amp + 普攻 minTroop 鎖 + 禁療 on 普攻
6. **機略縱橫** — e.names 雙具名
7. **B 錨四筆** — 等 wiki/截圖（威風可並行查 75% 二段）

---

## 新原語 / 引擎擴充彙總（本 chunk 需求）

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `targetLossScaleMax` / 目標損兵 scale | 鬼神霆威、鴟苕鳳姿 | **需新** | 對稱 lossScaleMax 但讀 target；amp 與 coef 兩消費點 |
| 刪固定 extraHits 半幅 | 鬼神霆威 | **資料** | 條件 bonus 併入主段 |
| block `when.on:damaged` | 魚鱗陣 | **既有拼裝** | 去 everyRound EV |
| `rateScaleFrom:"leader"` + 雙屬 force&command | 魚鱗陣 | **需新** | 觸發率讀主將武×統 |
| stat add 無限疊（無 src / maxStack / stackKey） | 鴆毒 | **既有** | 舊「工程限制」**stale** |
| `normalAttackTargetSel:"minTroop"` | 鴟苕鳳姿 | **需新** | §13 普攻讀 targetSel |
| healblock on dealtDamage + normalOnly + eventTarget | 鴟苕鳳姿 | **既有拼裝** | 取代 prep 一次 |
| splash `rate`/`procRate` | 矢志不移 | **需小擴** | doNormalAttack 真骰 |
| `e.names` 多態 dot 具名 | 機略縱橫 | **需新** | resolveDotName/targetHas |
| 威風二段 excludePrev | 威風凜凜 | **錨後 A** | 類似 hitsRepeat 排除 |
| 知己/明察/爭分 全文 | B×3+ | **B 錨** | 禁 `_est` 升格 |

**chunk8 原語本棒直接消費**: 無強制；可參考 `alsoApply` 同骰、鐵騎 stackKey、`ifTargetHpBelow` 既線。

---

## B 錨 wiki 查證名單

| 優先 | 戰法 | 缺什麼 | 建議來源 |
|---|---|---|---|
| **P0** | **知己知彼** | 首回降傷%、隨後增傷%、機率、持續、是否敵我雙向 | EVENT 卡面截圖；中/日 wiki |
| **P0** | **威風凜凜** | 全文%；prep；嘲諷/繳械 dur；額外釋放率（疑 75%）；二段單體/群體 | 紀靈自帶截圖；wiki |
| **P0** | **明察秋毫** | 是否存在 + 全文；或確認幽靈除名 | 遊戲搜尋/傳承圖鑑 |
| **P0** | **爭分奪秒** | 同上 | 同上 |
| P2（可選） | 鴟苕鳳姿 | amp 與 lostPct 函數形狀 | 戰報 |
| P2（可選） | 鬼神霆威 | +50% 乘/加 | 戰報 |
| P2（可選） | 魚鱗陣 | 主將武×統 rate 曲線 | 戰報（**非阻塞**） |
| — | 千里饋糧 | 已 user 查無 | **不查**除非復出 |

**本 chunk 資料維度缺口**: 明察/爭分（及已關閉的千里饋糧）屬**條目/本文缺失**，非 faction 細分類型。

---

## 與 pool.json 標註差異（供第二棒/統籌）

| 戰法 | pool.hint | pass1 終判 | 說明 |
|---|---|---|---|
| 魅惑 | A_build | **C** | 三控+女智已精，todo 滯後 |
| 不辱使命 | A_build | **C** | 完整 |
| 千里饋糧 | A_build | **C** | 幽靈已 none |
| 屠几上肉 | A_build | **C** | 雙 150% 已精；est 衛生 |
| 白眉 | A_build | **C** | 12% 已精；est 衛生 |
| 機略縱橫 | B_anchor | **A** | 數字齊；雙具名可建 |
| 威風凜凜 | A_build | **B** | 本文無% |
| 知己知彼 | A_build | **B** | 本文無% |
| 明察秋毫 | A_build | **B** | 占位 |
| 爭分奪秒 | A_build | **B** | 占位 |
| 鬼神/魚鱗/鴆毒/鴟苕/矢志 | A_build | **A** | 與 pool 方向一致 |

**pool.json**: 沿用 chunk1–8 慣例本棒**不寫回**（唯讀快照）。

---

## 與 user 裁決台帳對照

- 本 15 筆**無名單級新裁決**。
- **截圖>wiki** 對威風/知己/明察/爭分特別適用——摘要/`【待核實】` 不可當滿級錨。
- 破陣/看破/胡笳等教義與本 chunk **無直接交集**。
- 千里饋糧延續批95 user「查無」→ type:none，**維持 C**。
