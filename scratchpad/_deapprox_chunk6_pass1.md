# 禁近似戰役 · 批164 chunk6 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 76–90 筆（`items[75..89]`，共 15 戰法）
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（本 15 筆無逐名新裁決）
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk5_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk5_ledger.md`（**否決教訓**：溯江 `maxPerRound` 已被 `hitFlags` 每回合重置涵蓋；counter 鎖攻擊者是全庫標準讀法——**提工單前先驗證既有機制真的沒涵蓋**）
  - **權威資料**: 雙引擎共用 `docs/data/tactics_parsed.json`（根目錄 `data/tactics_parsed.json` 多筆滯後，**禁止**作現行行為依據）
  - **本文**: `data/tactics.json` effectText
  - **新可用原語**(chunk5 落地 + 可複用): `hitCoefs` / `multPerBuffType`+`coefPerBuffType` / `destroyEquip` / `mostDebuffs`+`countWeakStates` / `elseHeal` / `treatAsLeaderForEffects`+`isLeaderCtx`；另本 chunk 相關既有: `scaleCompare`/`scaleCompareOf` / `activeFired` who ally|enemy / `coefFromStack` / `teamDamageSplit`+`hpBelow` / `ifTargetHpAbove` / `decay` / `prepOnly` rateup / `sameTargets` / `ratePerTarget` / `viaMainFire` / `teamIntelSum`

## 範圍名單（pool items[75..89]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 76 | 眾志成城 | true | true | B_anchor |
| 77 | 神機妙算 | false | true | A_build |
| 78 | 神機莫測 | false | true | A_build |
| 79 | 神火計 | false | true | B_anchor |
| 80 | 移花接木 | false | true | A_build |
| 81 | 符命自立 | true | true | A_build |
| 82 | 箕形陣 | false | true | A_build |
| 83 | 結盟 | false | true | A_build |
| 84 | 絕地反擊 | false | true | A_build |
| 85 | 經天緯地 | false | true | A_build |
| 86 | 義心昭烈 | false | true | A_build |
| 87 | 義膽雄心 | false | true | A_build |
| 88 | 聚石成金 | false | true | A_build |
| 89 | 肉身鐵壁 | false | true | A_build |
| 90 | 胡笳十八拍 | true | false | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 76 | 眾志成城 | 0 殘(曲線) | **C** rate0.36+teamIntelSum+minTroop；scaleDiv 曲線族不單開 B；pool B_anchor 滯後 | 低 |
| 77 | 神機妙算 | 2 | **A×2** silence≈發動失敗；activeFired 在成功後非嘗試時；coefLeader/scaleCompare **C** | **高** |
| 78 | 神機莫測 | 2–3 | **A** 相2「已混亂」時序(extraHits 先於主 chaos)；n:2 子集≠自身外全體；缺 ifTargetHasNot | **高** |
| 79 | 神火計 | 1 | **A** 灼燒段 34% 缺 scaleCompare（主段無此句）；主 68%/主將灼燒 **C**；pool B 滯後 | **高** |
| 80 | 移花接木 | 1 | **A** 轉移窗 per-event×rate vs 本文 per-round 啟動後窗內必觸；healBoost **C** | 中 |
| 81 | 符命自立 | 2–3 | **A** decay→amp 非會心/奇謀；rateup 無遞減+_est 常駐；玉璽主幹機制錯位 | **高** |
| 82 | 箕形陣 | 1 | **A** 隨機副將分派未建(sub1/sub2 固定位)；敵主將-40% **C** | 中 |
| 83 | 結盟 | 3 | **A×3** 異性鎖定/功能性增益鏡像/僅治療半邊；rate0.55 **C** | **高** |
| 84 | 絕地反擊 | 0 | **C** stack+coefFromStack R5；pool 滯後 | 低 |
| 85 | 經天緯地 | 0 | **C** activeFired who:ally + 攻心 self 額外；user 卡面已定稿 | 低 |
| 86 | 義心昭烈 | 3–4 | **A** 減傷 val0.14≠20%；hpBelow0.4≠80%；分攤 dur1≠2；mitig 無「僅主動」 | **高** |
| 87 | 義膽雄心 | 1 殘 | **A**(精煉) sameTargets 未綁；奇偶/scaleIfLeader **C** | 中 |
| 88 | 聚石成金 | 2 | **A** mitig 全傷害≠主動+突擊；**B/A** 黃巾條件 scale 缺 faction 標 | 中 |
| 89 | 肉身鐵壁 | 0 | **C** redirect 主/副拆分 + ifTargetHpAbove + 孫權 topup | 低 |
| 90 | 胡笳十八拍 | 2B | **B** 治療率/減傷% 本文與 effectText 皆缺；n:2 結構 **C** | **高**(錨) |

**曲線族（350/375）**: 眾志 scaleDiv、義心 mitig scale、箕形 amp scale 等——**不單獨升格 B**（chunk1–5 慣例）。

**chunk5 新原語對本 chunk**: `hitCoefs`/`multPerBuffType`/`coefPerBuffType`/`destroyEquip`/`mostDebuffs`/`elseHeal`/`treatAsLeaderForEffects` **無直接消費缺口**（本 15 筆無逐 hit 遞增 coef / 功能性狀態計數 / 破壞裝備 / 弱體選標 / 潛龍副將主將效果同構）。可複用: `scaleCompare`（神火 extraHits 需延伸）、`sameTargets`（義膽）、`ifTargetHasNot`（莫測）、`activeOnly` 族（需擴到 mitig 入傷路徑）。

**否決防呆（本棒自檢）**:
- 不把「每回合最多 1 次」類工單丟給已被 `hitFlags` 覆蓋的路徑，除非 grep 證實 `everyHit`/`maxStack` 繞過節流。
- counter/反擊「敵軍單體」在無戰報翻案前**不**單開隨機選標工單（chunk5 溯江否決）。
- 曲線常數 alone → 不開 B；缺機制/缺數字本體才 B。

---

## 76. 眾志成城

### 本文（data/tactics.json）
> 戰鬥中，自身每回合有18%→36%機率（受我軍全體智力之和影響）治療我軍兵力最低武將（治療率48%→96%，受智力影響），並對敵軍隨機單體造成一次謀略傷害（傷害率48%→96%，受智力影響）

### 現行實作摘要（docs）
- COMMAND / coef:0.96 / rate:0.36 / **rateScale:"teamIntelSum"** / rateScaleBase:300 / **scaleDiv:777**（批104 user 實測錨：滿紅智隊頂多 ~80%）
- effects[0] heal ally 0.96 scale:intel **targetSel:"minTroop"** **viaMainFire:true**
- `_todo`: 僅曲線常數待更多樣本（批77 文案已過期於批104 半實測後仍掛「待校準」敘述）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 36% 機率 + 隊智和 | 首句 | **C清** | rate0.36 + teamIntelSum（批77 截圖裁決） |
| 治療兵力最低 96% | 中段 | **C清** | minTroop≡mostDamaged 選目前兵力最低（engine TARGETSEL_MIN）；_note 寫 mostDamaged 為文案滯後 |
| 隨機單體謀傷 96% | 末句 | **C清** | 頂層 coef+viaMainFire 同骰 |
| scaleDiv 曲線 | 縮放 | **C清**(曲線族) | 半實測 D≈777；**不單開 B** |

### A/B 工單
- 無強制 A。第二棒：可清 pool 滯後 `est/todo/B_anchor`；可選縮寫 `_todo` 為「曲線已有 1250→80% 錨，更多點可選」。

### 消費端
- `teamIntelSum` / `rateScaleOf`：`docs/engine.js` ~L193–209
- `viaMainFire` heal：fire 主路徑

---

## 77. 神機妙算 ⚠ 高優先

### 本文（2024-06-25 增強）
> 戰鬥中，敵軍群體（2 人）發動主動戰法時，有 25%→35% 機率令其發動失敗並對其造成謀略傷害（傷害率 100%，受智力影響，並基於雙方智力差額外提高），自身為主將時，基礎傷害率提升至 128%

### 現行實作摘要
- PASSIVE / when:{on:**activeFired**, who:**enemy**} / rate:0.35 / coef:1 / **coefLeader:1.28** / n:2
- **scaleCompare**:{stat:intel, div:350}
- effects[0] **silence** enemy dur:1（表達「發動失敗」）
- `_todo`: 殘留 silence 持續性高估 + 事件粒度「成功後」vs「嘗試時」

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 敵發動主動時 35% | 事件 | **C清**(掛鉤方向) / **A建**(粒度) | who:enemy 廣播正確；**activeFired 在 fire===true 之後**，敵已成功放出效果才反制 |
| 令其發動失敗 | 核心 | **A建** | **silence 1 回合**≈禁下次主動，**非取消當次已成功施放** |
| 謀傷 100%/主將 128% | 傷害 | **C清** | coef+coefLeader（批74 修 dead-path） |
| 雙方智力差提高 | 縮放 | **C清** | t.scaleCompare 接在 activeFired 主 coef 段 |
| 群體 2 人 | 監聽池 | **C清** | n:2 與歷史模型一致；事件本身是「任一人發動」逐事件 |

### A 項精確工單

#### A1 — 「發動失敗」= 取消當次施放（非事後 silence）

**原文**：「令其**發動失敗**並對其造成謀略傷害」

**現行偷法**：監聽成功後的 activeFired → 再上 silence（當次主動效果已落地）+ 謀傷。

**精確建法**（需驗證既有是否已有 cancel 原語——**grep 全庫無 failActive/cancelCast**）:
1. 新掛點建議：主動 rate 擲中、**applyEffects/主 coef 之前**的 `beforeActiveFire` / `activeAttempt` 事件
2. 持有者對 firer 擲 35%：成功則 **跳過該次主動整段**（coef/effects/extraHits 皆不執行）+ 對 firer 結算謀傷
3. 失敗則 firer 正常施放
4. **禁**繼續用 silence 頂替並寫「方向正確略高估」

**grep 證據**:
- `activeFired` 呼叫在 fire 成功後：`docs/engine.js` activeFiredFor / sgz `active_fired_for`
- silence 段 `_note` 自承批12 近似

**驗收**: 敵主動被神機攔下時，戰報無該主動效果、有謀傷；未被攔時無 silence 殘留 1 回合。

#### A2 — 事件粒度對齊「嘗試發動時」

與 A1 同掛點；若 A1 落地則 A2 自然滿足。若暫只能 post-success：維持 `_todo`，**不可**標 C。

### B 項
- 無（35%/100%/128% 本文齊）。曲線 div350 不單開 B。

### 消費端
- `coefLeader` activeFired 路徑：~L8615–8627
- `scaleCompareOf`：~L8629

---

## 78. 神機莫測 ⚠ 高優先

### 本文
> 使敵軍單體（1人）混亂，持續2回合。對自身外的敵我全體依次進行判定：若目標未混亂，有25%→35%機率使其混亂，持續2回合；若目標已混亂（敵軍），對其造成謀略傷害（傷害率87.5%→175%，受智力影響）；若目標已混亂（友軍），解除其所有負面狀態，若自身為主將時，使其造成的傷害提升6%→12%（受智力影響），持續2回合。

### 現行實作摘要
- ACTIVE / rate:0.65 / coef:0
- effects: chaos enemy n:1 → chaos enemy n:2 rate0.35 ratePerTarget → amp ally if chaos ifLeader → dispel ally if chaos → chaos ally n:2 rate0.35 ratePerTarget
- extraHits: coef1.75 ifTargetHas:chaos n:2（**fireExtraHits 先於 applyEffects**）
- 頂層無 `_todo`（批150 曾標「已精確」）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 必中 1 敵混亂 | 首句 | **C清** | chaos n:1 |
| 依次判定 自身外全體 | 次句 | **A建** | 拆成敵 n:2 + 友 n:2，**非單一 5 人遍歷**；抽樣池可重疊/漏人 |
| 未混亂 → 35% 上混亂 | 分支 | **A建**(閘) | 缺 **ifTargetHasNot:chaos**，已混亂者仍可能佔 n 名額 |
| 已混亂敵 → 175% | 分支 | **A建**(時序) | extraHits 在主 chaos **之前**，只打**進技能前**已混亂者；本技能剛上的主目標**吃不到**當次 175% |
| 已混亂友 → 解負面+主將 amp | 分支 | **C清** | dispel+amp 順序正確（amp 在 dispel 前） |
| ratePerTarget 獨立骰 | 「依次」 | **C清** | ratePerTarget:true |

### A 項精確工單

#### A1 — 相序：先主段混亂，再「已混亂」傷害

**原文因果**：先「使敵軍單體混亂」，再「依次判定…若已混亂（敵軍）造成傷害」→ 主目標在判定相位應已處於混亂。

**精確建法**:
1. 主 chaos n:1 套用後，再對**含主目標在內**的敵方已混亂者結算 175%（同技能內可見新 chaos）
2. 或 extraHits 改 post-effects 通道 / 拆 effects 級 hit + ifTargetHas:chaos 掛在 chaos 段之後
3. **禁**依賴「進技能前殘留混亂」才能打出 175% 的隱性前提

#### A2 — 自身外全體 + 未混亂閘

**精確建法**:
1. 統一遍歷 `allUnitsExcept(self)`（敵 3+友 2 或依存活），每人一分支
2. 上混亂段加 `ifTargetHasNot:"chaos"`（或等價）
3. 已混亂敵：hit 1.75；已混亂友：dispel+條件 amp

**grep**: fireExtraHits 先於 applyEffects（engine 主 fire 路徑）；chaos 無 ifTargetHasNot

**驗收**: 開場全乾淨 → 主目標必混亂且**同次**可吃 175%；其餘每人獨立 35%；已混亂友只走淨化不重複骰上混亂。

### B 項
- 可選 wiki：相2「已混亂」是否含本技能剛上的混亂（若官方戰報顯示主目標同次不吃 175%，則 A1 可改 C）。**建議列入查證名單**，但不阻塞 A2 閘門。

---

## 79. 神火計 ⚠ 高優先

### 本文
> 戰鬥中，每次成功發動主動戰法時，有 40%→80% 機率對敵軍全體發動謀略攻擊（傷害率 34%→68%，受智力影響），若目標有灼燒狀態則對其造成謀略傷害（傷害率 34%，受智力影響，**並基於雙方智力差額外提高**）；自身為主將時，造成謀略傷害後有 25%→50% 機率對目標施加灼燒狀態（傷害率 34%，受智力影響），持續 1 回合

### 現行實作摘要
- PASSIVE / when:{on:activeFired} / coef:0.68 / rate:0.8 / n:3
- extraHits: coef0.34 ifTargetHas:灼燒 n:3（**無 scaleCompare**）
- effects[0] dot 灼燒 0.34 ifLeader rate:0.5
- `_todo`: 殘留灼燒段智力差未建

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 成功主動後 80% 全體 68% | 主段 | **C清** | activeFired + coef0.68 |
| 有灼燒則再 34%+智力差 | 括號 | **A建** | extraHits 僅 0.34；**scaleCompare 未接**（且 fireExtraHits **不讀** t/eh.scaleCompare） |
| 主將 50% 上灼燒 1 回 | 末句 | **C清** | ifLeader+rate0.5 同原子（非另掛 dealtDamage） |

### A 項精確工單

#### A1 — 灼燒 extraHits 接 scaleCompare

**原文**：僅「若目標有灼燒…34%…**並基於雙方智力差額外提高**」帶智力差；主 68% **只有**「受智力影響」（kind:intel 即可）。

**精確建法**:
1. 在 `fireExtraHits` 逐目標 coef 乘 `scaleCompareOf(atk, dest, eh.scaleCompare || t.scaleCompare)`（建議 **eh.scaleCompare**，避免誤加到主段）
2. 資料：extraHits[0] 加 `scaleCompare:{stat:"intel",div:350}`（div 曲線族不單開 B）
3. **禁**把 t.scaleCompare 掛戰法頂層誤放大主 68%（神機妙算主段才該掛頂層）

**grep 證據**:
- 主 activeFired 路徑已有 t.scaleCompare：~L8609–8629
- `fireExtraHits` 內 coef 直接 `eh.coef`，**無** scaleCompare 字樣

**驗收**: 無灼燒只吃 68%；有灼燒再吃 34%×智力差倍率；主段不受差縮放。

### B 項
- 無（pool B_anchor 指殘留曲線/差——機制屬 A，常數不單開 B）。

---

## 80. 移花接木 ⚠ 中優先

### 本文
> 使敵我全體受到治療提升18%（受自身最高屬性影響），並將敵軍全體受到治療的26%（受自身最高屬性影響）轉移到自身，持續1回合。發動機率為50%。

### 現行實作摘要
- ACTIVE / rate:0.5 / coef:0
- healBoost enemy/ally val:0.18 scale:maxStat dur:1
- heal self ofDamage:0.26 scale:maxStat when:{on:healed, who:enemy} dur:1
- `_todo`: per-event×t.rate vs per-round 啟動窗

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 敵我治療提升 18% 1 回 | 前半 | **C清** | 雙 healBoost；隨 ACTIVE 發動套用 |
| 敵治療 26% 轉移自身 | 後半 | **C清**(比例) / **A建**(窗) | ofDamage+on:healed 比例正確；**監聽常駐在 onHealEffectTacs**，每次敵被治各擲 t.rate0.5 |
| 發動率 50% | 末句 | **A建**(語意) | 本文=整技能 50% 啟動 1 回合窗；現行≈每治療事件 50% |

### A 項精確工單

#### A1 — per-round 啟動窗（先驗證再動）

**驗真（防溯江式否決）**:
- `onHealEffectTacs` 含 `type==="active"` 且無 `t.when.on` 的戰法（~L1502）→ 移花轉移段**裝備即監聽**，不依賴本回合是否 ACTIVE 擲中
- healBoost 無 when → 僅 ACTIVE fire 的 applyEffects 套用 → 與 50% 綁定 **正確**

**精確建法**:
1. 轉移段改「僅在本技能成功發動後的 1 回合窗內」生效：`armWatch`/`requireWatch` 族（chunk4）或 `windowArmed` 旗標 + on:healed 檢查
2. 窗內：敵治療 **100%** 觸發 26% 轉移（不再每事件擲 t.rate）
3. 窗外：零轉移
4. **禁**用 EV「平均轉移次數」折成調低 ofDamage

**驗收**: 未發動回合敵被大治 → 自身 0 吸；發動後 1 回合內敵每次被治皆吸 26%（受 maxStat）。

### B 項
- 無。

---

## 81. 符命自立 ⚠ 高優先

### 本文
> 戰鬥前2回合中任一回合，自身獲得玉璽效果：提高50%→100%會心機率（觸發時兵刃傷害提高100%）及奇謀機率（觸發時謀略傷害提高100%），每回合逐漸降低，直至戰鬥第8回合降至0；自身為主將時，提高自身主動戰法發動機率12.5%→25%（準備戰法則提升17.5%→35%），每回合逐漸降低，直至戰鬥第8回合降至0。

### 現行實作摘要
- PASSIVE
- effects[0] **decay** v0:1 rounds:8（消費端預設 target:["**amp**"] → 開場 +100% **輸出 amp** 線性歸零）
- effects[1] rateup 0.35 prepOnly ifLeader dur:99 **_est**
- effects[2] rateup 0.25 ifLeader dur:99 **_est**
- `_todo`: crit 遞減缺口；leader rateup 已接 ifLeader

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 玉璽 會心/奇謀機率 100% 遞減至 R8 | 主幹 | **A建** | decay→**amp 增傷**，非 critUp 機率；且無「擲骰觸發」 |
| 觸發時傷害 +100% | 括號 | **C/讀法** | 多為會心/奇謀命中倍率的本文說明；若引擎 crit 基礎倍率已含加倍則不必另建 |
| 主將主動 +25% / 準備 +35% 遞減 | 後半 | **A建** | 兩段 rateup **常駐 99 回合無遞減**；數值 _est 但 25/35 與本文滿級一致（可去 _est 後接 decay） |

### A 項精確工單

#### A1 — 玉璽 = 遞減 critUp（兵刃）+ critUp（謀略）

**現行偷法**：`k:"decay"` 只進 `Unit.amp()`（~L1984），等於每下傷害固定 +left/total×100%，**必中增傷**。

**精確建法**:
1. 會心：`critUp` dmgType:phys val:1.0，奇謀：`critUp` dmgType:intel val:1.0
2. 需 **critUp 支援 decay 曲線** 或 每回合 everyRound 重寫 val=1.0×(8-r+1)/8 至 R8 歸零（新原語 `decayCrit` / `critUp`+`decayWith`）
3. 現有 decay 可保留作他戰法 amp 遞減，**不可**再當玉璽本體

#### A2 — 主將 rateup 同步遞減

**精確建法**:
1. rateup 25% + prepOnly 額外 10%（合計 prep 35%）僅 ifLeader
2. 同 8 回合線性歸零（everyRound 刷新或 decay 擴 target 含 rateup）
3. 去掉 `_est`（滿級數字本文齊）

**驗收**: R1 近必會心/奇謀（機率層）；R8 後機率≈0；非主將無 rateup；主將 rateup 隨回合掉，非 99 回合滿值。

### B 項
- 可選：「戰鬥前 2 回合中任一回合獲得」是開場即有 vs R1–2 內觸發一次——建議 wiki/戰報，不阻塞 A1/A2 主幹（開場 decay8 為合理預設）。

---

## 82. 箕形陣 ⚠ 中優先

### 本文
> 戰鬥前 3 回合，使敵軍主將造成傷害降低 20%→40%（受武力影響），並使我軍隨機副將受到兵刃傷害降低 10%→20%，另一名副將受到謀略傷害降低 10%→20%

### 現行實作摘要
- FORMATION→command / 
- amp enemyLeader -0.4 scale:force scaleAtPrep dur:3
- mitig sub1 0.2 dmgType:phys；mitig sub2 0.2 dmgType:intel
- `_todo`: 隨機分派未建

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 敵主將輸出 -40% 3 回 | 前半 | **C清** | enemyLeader+scaleAtPrep |
| 隨機副將物防 / 另一謀防 | 後半 | **A建** | **固定** sub1=物 / sub2=謀，**非開場隨機洗牌** |

### A 項精確工單

#### A1 — 開場隨機互斥分派

**精確建法**:
1. 新原語建議：`randomPairAssign` 或 effects 帶 `randomRole:["physMitig","intelMitig"]` 於 fight 建隊後對 index1/2 **洗牌一次**綁定
2. 數值仍 0.2 / dmgType 分 phys|intel / dur:3
3. **禁** EV「平均每人各 10% 雙防」合併

**grep**: who:sub1/sub2 固定 allies[1]/[2]

**驗收**: 多次戰鬥 sub 物/謀防歸屬約 50/50；同一場內兩副將角色互斥且不中途交換。

### B 項
- 無。

---

## 83. 結盟 ⚠ 高優先

### 本文（2023-10-25 增強）
> 選擇一名異性友軍，持續 2 回合，目標受到治療效果或功能性增益狀態時，自身有 45%→90% 機率獲得相同效果（治療效果為 50%）（發動機率 30%→55%）

### 現行實作摘要
- ACTIVE / rate:0.55 / coef:0
- 僅 effects[0]: heal self ofDamage:0.5 when:{on:healed, who:**otherAlly**} rate:0.9
- **無** 異性篩選、**無** 單人鎖定、**無** buff 鏡像
- `_todo`: 長文雙缺口

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 發動率 55% | 主動 | **C清** | rate:0.55（增強版） |
| 選 1 名異性友軍 2 回 | 鎖定 | **A建** | 完全未建；監聽 **全體** otherAlly |
| 目標被治療 → 自身 90% 得 50% 治療 | 治療鏡像 | **C清**(半) / **A建**(對象) | ofDamage0.5+rate0.9 數字對；**對象過寬** |
| 目標得功能性增益 → 自身同效果 | 狀態鏡像 | **A建** | **零**；buffed 事件只帶 kind+extendFn，無複製 payload |

### A 項精確工單

#### A1 — 異性選標 + 跨回合鎖定 + 事件源過濾

**精確建法**:
1. 發動時 pick 1 名異性友軍（需 generals 性別欄；缺則 B 標性別資料）
2. `u.allyLock = target` dur:2（新狀態，非 lockTarget 敵方）
3. on:healed / on:buffed 僅當 `evtTarget===allyLock` 才擲 90%

#### A2 — 功能性增益鏡像

**精確建法**:
1. `buffed` payload 擴充完整效果快照（或 `mirrorBuff` 專用事件）
2. 90% 將同 k/val/dur/… 套到 self（治療已用 ofDamage0.5 特化）
3. 與 countActiveBuffTypes 9 家族對齊「功能性」清單（可與淑懿同源）

**驗收**: 同性友軍永不被鎖；非鎖對象被治/上 buff 不觸發；鎖對象被治 → 50% 量治療自身；鎖對象得先攻 → 自身也得先攻。

### B 項
- 性別欄是否齊：建議查 `docs/data/generals.json`；缺則先 A 骨架用 tag，性別篩選標 B。

---

## 84. 絕地反擊

### 本文
> 戰鬥中，自己每次受到兵刃傷害時，武力提高 3→6 點，最大疊加 10 次；第 5 回合時，根據疊加次數對敵軍全體造成兵刃傷害（傷害率 60%→120%，每次提高 7%→14% 傷害率）

### 現行實作摘要
- PASSIVE
- stat force stackKey perStack:6 maxStacks:10 when:{on:damaged,dmgType:phys} stackId:jdfj_force
- dot enemy n:3 kind:phys when.rounds:[5] **coefFromStack**:{id, base:1.2, per:0.14}
- 無 `_todo`

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 受傷疊武力 | **C清** | per-target stack + phys 限定 |
| R5 全體 120%+14%/層 | **C清** | coefFromStack 真動態，非 EV |

### A/B
- 無。清 pool 滯後。

---

## 85. 經天緯地

### 本文
> 戰鬥中，我軍全體發動主動戰法及突擊戰法時，自身有35%→70%概率（受智力影響）會對敵軍單體發動謀略攻擊（傷害率 50%→100%，受智力影響），若由自身觸發，則額外有50%機率使我軍群體（2 人）獲得5%→10%攻心（造成謀略傷害時，恢復自身基於傷害量的一定兵力），持續2回合，可疊加3次攻心值；自身為主將時，攻心效果提高至10%→20%。

### 現行實作摘要
- PASSIVE / when:{on:activeFired, who:ally} / coef:1 / rate:0.7 / rateScale:intel
- effects[0] lifesteal ally n:2 val:0.1 valLeader:0.2 dur:2 maxStack:3 rate:0.5 dmgType:intel when:{on:activeFired, who:self}
- 批123 user 卡面定稿；activeFired 含主動+突擊；perEvent 節流

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 友軍主動/突擊 → 70% 謀傷 | **C清** | |
| 自身觸發額外攻心 50% | **C清** | who:self 獨立於主骰 |
| 主將 20% / 可疊 3 | **C清** | valLeader+maxStack |

### A/B
- 無。清 pool。

---

## 86. 義心昭烈 ⚠ 高優先

### 本文
> 戰鬥中，自身造成治療效果時，使其受到的主動戰法傷害降低10%→20%（受智力影響），持續1回合，當自身兵力首次低於40%→80%時，使我軍全體受到傷害時會分攤25%→50%傷害，持續2回合

### 現行實作摘要
- COMMAND / when:{**hpBelow:0.4**}
- effects[0] mitig self val:**0.14** dur:1 scale:intel when:{on:**dealtHeal**}
- effects[1] teamDamageSplit ally val:0.5 dur:**1**
- 頂層 `_todo` 已清（批146），但 **數值/門檻與現行本文不一致**（_note 仍寫舊版「30%→40% / 持續1回合」）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 造成治療 → 主動戰法減傷 20% 1 回 | 前半 | **A建** | dealtHeal 掛鉤 **C**；val **0.14≠0.20**；**無僅主動**限定（且 mitig 入傷路徑不傳 isActive） |
| 其 = 誰 | 代詞 | **A/可選B** | who:self；若「其」=被治療者則應 who 跟隨 heal 目標（建議戰報） |
| 首次低於 **80%** 分攤 50% **2 回** | 後半 | **A建** | hpBelow:**0.4**、split dur:**1** 對齊**舊本文** 40%/1 回，與現行 80%/2 回衝突 |

### A 項精確工單

#### A1 — 數字對齊現行本文（零新原語）

1. `when.hpBelow: 0.8`（滿級 80%）
2. teamDamageSplit `dur: 2`
3. mitig `val: 0.2`
4. 同步刷新過期 _note（勿再寫 30→40%/1 回）

#### A2 — 「主動戰法傷害」限定

**現行**: `damage()` 內 `dst.addbonus("mitig", kind, isNormal)` **只傳 isNormal**（~L2277）；applyEffects 的 `activeOnly` 旗標 **僅 k==="amp"**（~L6467）。

**精確建法**:
1. 引擎：`addbonus("mitig", …)` 傳入 isActive/isCharge；`activeOnly`/`chargeOnly` 寫入允許 k 含 mitig
2. 資料：mitig 加 `activeOnly:true`（僅主動；本文未提突擊）
3. **禁**用全類型 20% 減傷頂替

#### A3 — 「其」對象（可選並行）

若戰報顯示減傷在**被治隊友**身上：mitig who 改事件 heal 目標（dealtHeal 的 hurt），非 self。

**驗收**: 滿級門檻 80% 首次觸發；分攤持續 2 回；減傷 20% 只擋主動戰法。

### B 項
- 「其」對象若無戰報可暫 who:self + note；不阻塞 A1/A2。

---

## 87. 義膽雄心 ⚠ 中優先

### 本文
> 戰鬥中，奇數回合會對敵軍單體造成92%→184%兵刃傷害並降低武力32→64點，持續2回合，偶數回合會對敵軍群體（2人）造成38%→76%謀略傷害（受智力影響）並降低智力17→34點，持續2回合；自身為主將時，降低屬性效果受自身對應屬性影響

### 現行實作摘要
- PASSIVE / coef:1.84 / when.parity:odd
- stat force -64 odd + scaleIfLeader；dot 0.76 even n:2；stat intel -34 even + scaleIfLeader
- `_todo`: 傷害與 debuff **同目標綁定**未建（判②）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 奇偶互斥傷害+降屬 | 主幹 | **C清** | parity+everyRound |
| 主將 scale 降屬 | 末句 | **C清** | scaleIfLeader |
| 「造成傷害**並**降低」同目標 | 回指 | **A建** | 頂層 coef 與 effects 各 pickTargets，可能降到沒挨打的人 |

### A 項精確工單

#### A1 — sameTargets 綁定

**精確建法**:
1. 奇數：主 coef 寫 mainHitTgts；force debuff `sameTargets:true`
2. 偶數：dot 與 intel debuff 互綁 sameTargets（或主段改 effects 序）
3. 確認 passive+parity 路徑透傳 mainHitTgts（**先 grep 再動**；無透傳則補引擎，勿只改資料）

**grep**: sameTargets 全庫 22 筆 precedent；passive parity 路徑是否寫 mainHitTgts

**驗收**: 奇數被打的那 1 人必被降武力；偶數中 76% 的 2 人=降智力的 2 人。

### B 項
- 無。

---

## 88. 聚石成金 ⚠ 中優先

### 本文
> 奇數回合發動時，我軍全體統率提升34→68點，(對黃巾武將生效時受主將魅力影響)。並使敵軍魅力低於我軍主將的武將陷入禁療狀態，持續2回合。偶數回合發動，我軍受到的主動以及突擊戰法傷害降低12→24%。(對黃巾武將生效時，受統帥影響)持續2回合

### 現行實作摘要
- ACTIVE / rate:0.5
- stat command +68 parity odd；mitig 0.24 parity even；healblock ifStatCompare charm vs leader
- `_todo`: 黃巾條件 scale

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 奇偶互斥 | 結構 | **C清** | e.when.parity |
| 禁療 魅力<主將 | 奇數 | **C清** | ifStatCompare |
| 主動+突擊減傷 24% | 偶數 | **A建** | 裸 mitig **全來源**減傷（普攻也吃） |
| 黃巾才 scale | 兩括號 | **A建**+**B錨**(資料) | 固定 val；generals 無黃巾子標籤 |

### A 項精確工單

#### A1 — mitig 限主動|突擊

同義心 A2 引擎擴充後：
- 方案：兩段 mitig `activeOnly` + `chargeOnly` 各 0.24，或單一 `activeOrChargeOnly` 旗標
- damage() 必須把 isActive/isCharge 傳入 mitig addbonus

#### A2 — 黃巾條件 scale（依賴資料）

1. generals 加 `tags:["黃巾"]` 或子 faction
2. `scaleIfTargetTag` / `scaleIfCasterTag` 僅黃巾套用 charm/command scale
3. 無標籤前 **維持固定值** + `_todo`，不杜撰「群=黃巾」

### B 項（建議 wiki）
- 黃巾武將官方清單（哪些群將算黃巾）
- 不阻塞 A1

---

## 89. 肉身鐵壁

### 本文
> 戰鬥中，為友軍分擔傷害（為副將分擔15%→30%，為友軍主將分擔30%→60%）（分擔的兵刃傷害額外受自身統率影響降低）；當友軍兵力高於70%時，使其造成的兵刃傷害和謀略傷害提高12%→18%（受統率影響），若主將為孫權，提高的基礎值增加至20%→30%。

### 現行實作摘要
- redirect leader share0.6 + subs share0.3 scale:command
- amp 0.18 ifTargetHpAbove:0.7；amp 0.12 topup ifLeaderIs:孫權 + 同門檻
- 無 `_todo`

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 主將 60%/副將 30% 分擔 | **C清** | 拆 who，非均值 0.45 |
| 友軍>70% amp 18% | **C清** | ifTargetHpAbove |
| 孫權 30% | **C清** | base+topup |

### A/B
- 無。清 pool。曲線 scale 不單開 B。

---

## 90. 胡笳十八拍 ⚠ 高優先(錨)

### 本文
- `data/tactics.json`：**effectText 缺失**（NO TEXT）
- corrections 殘句：`恢復我軍兩人兵力，並使其受到的傷害降低，持續2回合。`（**無百分比**）

### 現行實作摘要
- ACTIVE / rate:0.5 / coef:0
- heal ally coef:**0.5** n:2 dur:2 **_est**
- mitig ally val:**0.2** n:2 dur:2 **_est**

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 治療 2 人 持續 2 回 | 結構 | **C清** | n:2 |
| 治療率數字 | 缺 | **B錨** | coef0.5 _est |
| 減傷% 數字 | 缺 | **B錨** | val0.2 _est |
| 減傷同批 2 人 | 「其」 | **C清** | mitig n:2 |

### A 項
- **暫無**（無數字不可瞎填；禁用胡笳餘音 122%/26% 直接覆寫——餘音本文不同）

### B 項錨點（**建議 wiki/截圖查證**）
1. 滿級治療率（及是否受智力影響）
2. 滿級減傷%（及是否受屬性影響）
3. 發動機率是否 50%（現行 rate0.5 無本文可證）
4. 取得：遊戲內卡面截圖、中/日 wiki「胡笳十八拍」頁

**升格後 A 草稿**: 填 coef/val/scale；去 `_est`；必要時補 effectText 回 `data/tactics.json`（資料修復批，非本 pass1）。

---

## 統計

| 分類 | 筆數 | 戰法 |
|---|---|---|
| **C 清**（無強制工單） | 4 | 眾志成城、絕地反擊、經天緯地、肉身鐵壁 |
| **A 建為主** | 10 | 神機妙算、神機莫測、神火計、移花接木、符命自立、箕形陣、結盟、義心昭烈、義膽雄心、聚石成金 |
| **B 錨** | 1+可選 | **胡笳十八拍**（主）；莫測時序/結盟性別/聚石黃巾/符命獲得時點（可選） |
| pool 標註滯後需清 | 多 | 眾志 B_anchor、神火 B_anchor、絕地/經天/肉身等 todo 空轉 |

（15=4C+10A+1B。義膽為 sameTargets 精煉、優先低於機制錯位筆；強制高優先 A 約 8 筆。）

### 高優先動刀序（建議第二棒）

1. **義心昭烈** — 純資料三數值錯位 + mitig 來源限定（影響面大、部分零原語）
2. **神火計** — extraHits scaleCompare 接線（原語主路徑已有）
3. **神機妙算** — 取消當次主動（新掛點，橫切）
4. **符命自立** — 玉璽 crit 遞減（機制錯位）
5. **神機莫測** — 相序 + 全體遍歷
6. **結盟** — 鎖定 + buff 鏡像（大）
7. **移花接木 / 箕形 / 聚石 mitig / 義膽 sameTargets**
8. **胡笳** — 等 B 錨數字

---

## 新原語 / 引擎擴充彙總（本 chunk 需求）

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `beforeActiveFire` / 取消當次主動 | 神機妙算 | **需新** | 替代 silence 事後近似 |
| `eh.scaleCompare`（fireExtraHits） | 神火計 | **半既有** | 函式有、extraHits 未接 |
| 啟動窗 armed + on:healed | 移花接木 | **可複用** armWatch 族 | per-round 窗 vs per-event |
| critUp 遞減 / decay→crit | 符命自立 | **需新或擴** | 現 decay 只進 amp |
| rateup 遞減 | 符命自立 | **需擴** | everyRound 刷新或 decay 擴 |
| 開場 randomPairAssign | 箕形陣 | **需新** | sub1/sub2 洗牌 |
| allyLock + 事件源過濾 | 結盟 | **需新** | 異於 lockTarget |
| buffed 完整複製 payload | 結盟 | **需擴** | 現僅 kind+extendFn |
| mitig 傳 isActive/isCharge + activeOnly 對 mitig | 義心昭烈、聚石成金 | **需擴** | 現僅 amp+mitig 只收 isNormal |
| sameTargets 透傳 passive/parity | 義膽雄心 | **或既有** | 先驗證路徑 |
| 黃巾 tag + 條件 scale | 聚石成金 | **需資料+原語** | 判 B |
| 技能內 chaos 後再判定已混亂 | 神機莫測 | **改序** | 非新 k 亦可 |

**chunk5 新原語本棒未消費**: hitCoefs / multPerBuffType / coefPerBuffType / destroyEquip / mostDebuffs / elseHeal / treatAsLeaderForEffects。

---

## B 錨 wiki 查證名單

| 戰法 | 查什麼 | 優先 | 備註 |
|---|---|---|---|
| **胡笳十八拍** | 滿級治療率、減傷%、發動率、是否受智力/統率影響 | **P0** | effectText 空；_est 不可升格 A |
| 神機莫測 | 主目標同技能是否吃 175%（新上混亂是否算「已混亂」） | P1 | 定 A1 時序 |
| 結盟 | 武將性別欄完整性；「功能性增益」複製範圍 | P1 | |
| 聚石成金 | 黃巾武將清單 | P2 | 不阻塞主動/突擊 mitig |
| 符命自立 | 玉璽是否開場即有 vs 前 2 回觸發 | P2 | |
| 義心昭烈 | 「其」=自身或被治者 | P2 | |

**不查（曲線族豁免）**: 眾志 scaleDiv 精細點、義心/箕形 scale 350vs375、神火/神機 scaleCompare div。

---

## 第二棒注意（自 chunk5 否決複盤）

1. **先 grep 再提工單**：尤其「每回合最多 N 次」、選標「敵軍單體」、已有 flag 的節流。
2. **權威檔**: 只改 `docs/data/tactics_parsed.json` + 雙引擎；勿信根目錄 parsed。
3. **義心昭烈** 頂層無 `_todo` ≠ 已精確——本文與實作數字漂移，以 `data/tactics.json` 為準。
4. **神火** 勿把 scaleCompare 掛頂層誤傷主 68%。
5. **胡笳** 無錨禁止填數；可先不動或只補 effectText 來源註記。

---

*本檔為 pass1 唯讀解剖產出；不修改任何專案原始碼或資料檔。*
)
