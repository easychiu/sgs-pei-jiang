# 禁近似戰役 · 批159 chunk1 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 前 15 筆
- **日期**: 2026-08-04
- **角色**: 第一棒解剖手（唯讀，不改任何專案檔）
- **第二棒**: sonnet 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（X%獲得狀態=機率非幅度 / 舊版殘影 / 滿級值教義值不是錯 / 破陣看破對偶）

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 1 | 一力拒守 | 0 殘留 | **C** 批145已清 | 低 |
| 2 | 一身是膽 | 0 殘留 | **C** 批145已重建 | 低 |
| 3 | 三軍之眾 | 2 | **B×2**（機率%/治療率%無錨） | 中 |
| 4 | 上兵伐謀 | 0 殘留 | **C** targetSel已精確 | 低 |
| 5 | 丹陽兵 | 3 | **B×2 + A×1**(A 卡 B) | **高** |
| 6 | 以逸待勞 | 1 | **A** sameTargets 綁治療對象 | 中 |
| 7 | 偽書相間 | 0 殘留 | **C** if/else 已精確 | 低 |
| 8 | 傲睨王侯 | 2 | **B×2**（破綻分配 / 曲線族） | 中 |
| 9 | 先登死士 | 0 殘留 | **C** 反應式雙分支已精確 | 低 |
| 10 | 克敵制勝 | 1 | **A**（dot 具名化工程） | **高** |
| 11 | 刀出如霆 | 1 | **A** 張苞優先選標未建；其餘 C | 中 |
| 12 | 剛柔並濟 | 1 | **B**（可疊加上限無數字） | 中 |
| 13 | 功不唐捐 | 2 | **A×2**（amp nativeOnly / autoUndispel 範圍） | **高** |
| 14 | 勇者得前 | 1 | **A**（下一個主動戰法 one-shot） | **高** |
| 15 | 勠力同心 | 0 殘留 | **C** hitsRepeat 已精確 | 低 |

---

## 1. 一力拒守

### 本文（data/tactics.json）
> 恢復自身兵力（治療率 134%→268%）並提高 10.5→21 統率，可疊加，持續 3 回合；自身為副將時，統率提升和兵力恢復受武力和智力較高一項影響

### 現行實作摘要
- ACTIVE / rate 0.55 / effects: heal(coef 2.68, scale maxForceIntel, scaleIfSub) + stat command(+21, maxStack:2, scaleIfSub)
- 頂層 `_todo`/`_est`: **皆 null**（pool 仍標 todo，屬池滯後）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| pushStatAdd 同 src 刷新去重無法疊加到 +42 | **C清** | 批145 複核：`maxStack:2` + `pushStatAdd` 第6參數早已為本戰法而生；連續觸發可達 +42 封頂。頂層 `_todo` 已清空。 |

### 殘留觀察（非本輪必動，供 sonnet 自檢）
- 本文只寫「可疊加」未寫「最多 2 次」。現行 `maxStack:2` 來自引擎 docstring 先例（批52），非本輪 `_todo`。若 user 要求字面零假設，才升級為 **B**（戰法詳情頁/戰報確認疊層上限）。**預設維持 C，不開 B 工單。**

### A/B 工單
- 無。第二棒：**清空 pool 標記 / 確認無殘留 `_approx` 字樣即可**。

---

## 2. 一身是膽

### 本文
> 2026-06-03 更新：洞察 + 四維 +40；每次免疫控制後或累計受最大兵力 7% 傷害後，70% 機率（受武力）獲 +7 戰鬥屬性，最多 7 次；主將滿 7 次後每回合可二選一：兵刃 33% 或治療 33%。

### 現行實作摘要
- PASSIVE：insight + stat all +40
- effects[2]：stat 四維 stackKey / perStack:7 / maxStacks:7 / rate:0.7 / rateScale:force / when.on:["dmgThreshold","ctrlImmune"] / stackId:`yishenshidan_combat`
- effects[3]：either + everyRound + ifLeader + ifStackIdAtLeast(7) → strike phys 0.33 | heal 0.33
- `_todo`/`_est`: null

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 舊版「受會心機率自我參照」+「七進七出無操作定義」 | **C清** | 批145 機制級重建完成；`dmgThreshold`/`ctrlImmune`/`ifStackIdAtLeast`/`either` 已接線 |

### A/B 工單
- 無。曲線族 scaleDiv 350 預設與傲睨同慣例，未經實測——**不升級為 B**（與全庫無專屬錨點慣例一致，非「本文缺數字」）。

---

## 3. 三軍之眾

### 本文
> 第2-4回合獲得急救狀態，每次受到傷害時有一定機率恢復兵力。

### 現行實作摘要
- type none / rate 0.45
- effects[0]：`heal` who:`eventTarget` coef:**1.0** when.on:`damaged` from:2 until:4 rate:0.45 **`_est:true`**
- 機制面：反應式 `on:damaged` + 回合窗 + eventTarget — **已精確**（舊 EV 總量近似已淘汰）

### 近似項清單與分類

| 項 | 原文引句 | 分類 | 說明 |
|---|---|---|---|
| 觸發機率 | 「有**一定機率**恢復兵力」 | **B錨** | 本文無 %。現行 `e.rate=0.45` 借戰法 `activationRate` 滿級值，屬合理慣例但**非本文明示**。 |
| 治療率 | 「恢復兵力」（無治療率 X%→Y%） | **B錨** | `coef:1.0`（=100% 基礎屬性公式）標 `_est`，無文字錨點。 |

### B 項錨點需求

1. **觸發機率 %**
   - 缺：每次受擊急救觸發率（滿級）
   - 取得：帶「三軍之眾」武將進場 → 戰法詳情頁截圖；或戰報中急救觸發/未觸發行數統計（建議 ≥20 次受擊樣本）
2. **治療率 %（或絕對公式）**
   - 缺：每次觸發恢復兵力相對治療率（或相對已損/最大兵力公式）
   - 取得：同場戰報「來自【三軍之眾】恢復兵力 XXX」+ 當下施療者智力/兵力，反解 coef；或詳情頁若寫治療率則直接抄

### A 項
- **無**（機制已是 per-event `on:damaged`，禁止改回 everyRound 擲骰）

### 嚴禁
- 不得把 `_est` coef 改成任意「看起來合理」的數字後清標；必須有錨才改值。

---

## 4. 上兵伐謀

### 本文
> 分別對敵軍兵力最低、武力最高、智力最低的武將發動 1 次謀略攻擊（傷害率 64%→128%，受智力影響）

### 現行實作
- 3 段 `extraHits`，各自 `targetSel`: minTroop / maxForce / minIntel，coef 1.28 kind intel
- effects 空；`_todo` null

### 分類
| 項 | 分類 |
|---|---|
| 舊「隨機 3 目標」/ lockTarget 誤用 | **C清**（批18 targetSel 精確落地） |

### A/B 工單
- 無。

---

## 5. 丹陽兵 ⚠ 高優先

### 本文（現行 2024-08-28）
> 將盾兵進階為丹陽兵：我軍全體統率提升 18→36；且**每回合開始前，根據上一回合我軍全體造成的兵刃傷害獲得一定比例丹陽兵，可疊加**（我軍受到謀略傷害時，**將消耗丹陽兵可抵擋其中 18%→36% 謀略傷害**，**丹陽兵數量每回合衰減 10%**）；若陶謙統領，則抵擋比例提升至 20%→40%

### 現行實作
- command: stat command +36；mitig intel val **0.18** 常駐；陶謙 ifLeaderIs top-up +0.02 → 0.20
- 頂層 `_todo`（仍在）：兩轉換公式全無數字錨點，停用 `_approx` 改列 todo

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 上回合兵刃傷害 → 丹陽兵池 | 「獲得**一定比例**丹陽兵」 | **B錨** | **完全未建**（無池） |
| 池量 ↔ 謀略減傷 % 兌換 | 「消耗丹陽兵可抵擋其中 18%→36%」 | **B錨** | 無消耗；直接 flat mitig 18%（滿級上限打對折 EV） |
| 每回合衰減 10% + 動態補充 | 「每回合衰減 10%」+ 依上回合輸出補充 | **A建**（**卡 B**） | 無；常駐 mitig 假裝「平均存量」 |

### B 項錨點需求（嚴禁編數字）

1. **兌換比例**：每 1 點（或每 1% 最大兵力）上回合兵刃傷害 → 幾單位「丹陽兵」？
   - 取得：客戶端逆向 / 官方數值表；或連續多回合戰報：R{n} 我方兵刃總傷 → R{n+1} 開場丹陽兵數量變化
2. **消耗兌換**：抵擋 X% 謀略傷害時，消耗多少丹陽兵？池歸零後是否完全無減傷？
   - 取得：受謀略打時戰報「丹陽兵抵擋」相關行 + 池剩餘；詳情頁若有公式文案
3. **陶謙 40%**：是「同一消耗公式下上限 % 改 40」還是「基礎轉換率也變」——需同一套樣本對照有/無陶謙

### A 項精確工單（錨點到位後才動；先寫接口供引擎排程）

**子句**：「每回合開始前…獲得一定比例丹陽兵…受謀略傷害時消耗丹陽兵可抵擋其中 18%→36%…每回合衰減 10%」

**現行近似**：`mitig dmgType:intel val:0.18`（+陶謙 0.02）常駐 EV，**無池、無消耗、無上回合掛鉤、無衰減**。

**精確建法**：
1. **跨回合記憶**：每回合結束記錄我軍全體 `dealtPhysDmgThisRound`（或等效）。
2. **回合開始前**：`pool += f(prevRoundPhysDmg)`（f 的係數來自 B 錨）；可疊加。
3. **每回合衰減**：`pool *= 0.9`（時序：補充前 or 後 — 需戰報對齊；預設「先衰減再補充」或「先補充再衰減」二選一寫死前先確認）。
4. **受謀略傷害 pre-intercept**：`preDmgHook` 消費端（`docs/engine.js` damage() 內 `dst.preDmgHooks`，約 L2171+；`hookKind:probMitig` 族已有 per-hit 攔截）。
   - 需新 hookKind 或擴充：例如 `hookKind:"resourceMitig"`：`if pool>0: base *= (1 - mitigPct); pool -= cost(dmg or flat)`。
5. **mitigPct**：滿級 0.36（陶謙 0.40），**不是**現在的 0.18 對折。

**既有半成品 grep 證據**：
- `preDmgHooks` / `hookKind:probMitig|stepMitig`：`docs/engine.js` ~L1044–1056, L2171–2207
- `chargeAdd` 資源池（層數型，死戰不退）：`docs/engine.js` ~L6972–6981 — **語意近但單位是層不是傷害衍生量**，丹陽兵可能要獨立 `danyangPool` 或泛化 `resourcePool:{id, n, decay, fillFrom}`
- 陶謙 `ifLeaderIs`：effects[2] 已有，精確建時改掛在 resourceMitig 的 val/pct 上

**第二棒注意**：在 B 錨到位前，**不得**把 0.18 改成 0.36 假裝精確（那是另一種假精確）。可選：維持 0.18 + 保留 `_todo`，或暫時 **拔掉 mitig 改 0 + 只留統率** 並標「未建模」——由 user/協調者選；pass1 建議 **維持現狀 + 強化 _todo 指向本工單**，避免無錨硬改。

---

## 6. 以逸待勞

### 本文
> 治療我軍群體（2 人，治療率 77%→154%，受智力影響），並**使其**下 3 次受到傷害分別降低（50%/37.5%/25%，受智力），且**下次**受到控制狀態時有 40% 機率免疫

### 現行實作
- heal n:2 coef 1.54 scale intel
- block ×3：val 0.5 / 0.375 / 0.25，**各 n:1 獨立選標**
- ctrlImmuneChance n:1 prob 0.4
- 頂層 `_todo` 已清（批145 清 insight 舊文）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 下 3 次分別 50/37.5/25 | **C清**（機制） | 3×block 陣列順序精確，非 decay-avg |
| 下次控制 40% 免疫 | **C清** | `ctrlImmuneChance` 批61 |
| 「使其」= 被治療的同一批 2 人 | **A建** | block/ctrlImmune 各自 n:1 重抽，與 heal 的 2 人脫鉤 |

### A 項精確工單

**原文**：「治療我軍群體（2 人）…並**使其**下 3 次…且下次…免疫」

**現行偷法**：heal 選 2 人寫入 `opt.mainHitTgts`（heal 分支 `docs/engine.js` ~L5090–5098 已會寫）；但 block/ctrlImmuneChance 用 `who:ally n:1` **不讀** sameTargets，各自 random 1 人。

**精確建法**（零新原語，拼既有）：
1. effects[0] heal 維持 n:2（負責寫 mainHitTgts）
2. 三個 block + ctrlImmuneChance：加 **`sameTargets:true`**，且 **n:2**（或僅 sameTargets 吃 mainHitTgts 長度）
3. 確認 block 消費端走通用 dests 且支援 sameTargets（`docs/engine.js` dests ~L5956–5965；若 block 專用分支未吃 sameTargets → 補接線，對稱 regen 批87 已支援 sameTargets ~L5217–5225）

**grep 證據**：
- heal → mainHitTgts：engine.js ~L5090–5098
- sameTargets dests：~L5956–5965
- regen sameTargets 先例：~L5217–5225（嬰城自守）

**驗收**：同一次發動，2 名被治療者各持有 3 層遞減 block + 1 次 ctrlImmuneChance；第三人不得莫名獲得。

---

## 7. 偽書相間

### 本文
> 對敵軍單體謀略 206%；若目標已混亂 → 強制其打友軍 186%（類型取武/智高）；否則上混亂 1 回合

### 現行
- coef 2.06；extraHits mainTargetAlly + kindByStat maxForceIntel + ifTargetHas chaos
- chaos + ifTargetHasNot chaos
- `_todo` null

### 分類
| 項 | 分類 |
|---|---|
| 若/否則分支 | **C清**（批A 新原語落地） |

### A/B 工單
- 無。

---

## 8. 傲睨王侯

### 本文
> 發現 **15 個**敵軍破綻，**分布全體敵軍**；敵受普攻觸發 1 個 → 該目標四維 -3%（受智力）可疊；單目標破綻全觸發 → 虛弱 1 回合 + 受傷 +15% 持續 2 回合；**場上全部 15 觸發** → 敵群體 2 人四維 -20% 至戰鬥結束

### 現行
- when.on attacked who enemy；stackKey perStack 0.03 maxStacks:**5** scaleDiv **385** globalMax 15
- onMaxStacks：amp -1 dur1 + mitig -0.15 dur2
- globalEffects：stat enemy n:2 mult 0.8
- `_todo` 仍在（分配近似 + 曲線族未裁決）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 15 破綻均攤每敵 maxStacks:5 | **B錨** | 本文只說「分布全體」，未給分配規則（5/5/5？動態？） |
| onMaxStacks / globalEffects 的 intel scale 曲線 350 vs 385 | **B錨**（次要） | 主段已有 user 錨 scaleDiv=385；子段沿用 350 預設 |

### B 項錨點需求

1. **破綻分配規則**
   - 缺：15 點如何分布（固定均分 / 隨機 / 主將優先 / 隨陣亡重分配）
   - 取得：
     - 戰法詳情或機制說明文；
     - 實戰：3 人隊 vs 2 人隊（敵僅 2 活）開場/中段「破綻」層數 UI 或戰報；
     - 敵一人陣亡後剩餘破綻是否重分配
2. **子效果曲線**（虛弱後易傷 / 全破 -20%）
   - 缺：是否同樣吃 385 曲線
   - 取得：已知智力的傲睨持有者戰報，反解 -3% 層與 -15%/-20% 是否同除數（主段已有 `calibration_anchors.json aoni_wanghou_20260707`）

### A 項
- 機制骨架（attacked 反應 / stackKey / onMaxStacks / globalMax）**已精確**，不重做。
- 分配規則錨定後：可能需 `globalPool` 按規則 `assign` 到各敵 `maxStacks`，而非寫死 5。

---

## 9. 先登死士

### 本文
> 免疫遇襲；受傷害時 60%（受統率）→ 若己方兵力% < 攻擊者則偷 21 統率，否則 -3% 主動發動率；可疊 4（麴義 5）

### 現行
- immune ambush；stealStat + rateup 雙 when.on damaged + ifStatCompare hpPct 互斥 + rateScale/scale command + maxStackIfLeaderIs 麴義

### 分類
| 項 | 分類 |
|---|---|
| 舊 EV 單分支 debuff | **C清**（批L 真雙分支反應式） |

### A/B 工單
- 無。

---

## 10. 克敵制勝 ⚠ 高優先

### 本文
> 普通攻擊之後，對攻擊目標再發一次謀略（90%→180%，受智力）；**若目標處於潰逃、中毒或灼燒狀態**，則有 **85%** 機率使目標虛弱 1 回合

### 現行
- charge coef 1.8（追擊謀略）
- effects[0]：amp enemy val -1 dur1 **ifTargetHas:"dot"** rate 0.85
- `_todo` 長文：dot 泛用過寬（含水攻/沙暴/叛逃）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 虛弱條件過寬 | **A建** | 本文三態 vs engine 六態 dot；真錯（未授權觸發） |
| 85% 機率 | **C清** | e.rate:0.85 已精確（舊 note 70% 是文件殘影） |

### A 項精確工單

**原文**：「若目標處於**潰逃、中毒或灼燒**狀態」

**現行偷法**：`ifTargetHas:"dot"` → `u.dots.length>0`，**水攻/沙暴/叛逃也算**。

**精確建法**：
1. **資料工程（前置）**：全庫 `k:"dot"` 具名化
   - 凡來源為潰逃/中毒/灼燒的效果補 `e.name` / `e.dotName`
   - 擴充 `DOT_NAME_BY_TACTIC`（`docs/engine.js` ~L2875, L2909；`resolveDotName` ~L2882+）對「潰逃」「中毒」fallback（現幾乎只有水攻/沙暴/灼燒）
2. **本戰法**：`ifTargetHas: ["潰逃","中毒","灼燒"]`（陣列 OR 既有，橫掃千軍 precedent）
3. **雙引擎**：engine.js + sgz.py 的 `targetHas` / `ifTargetHas` 對具名 dot 比對必須走 `resolveDotName` 結果，不能只認 `"dot"` 泛標

**grep 證據**：
- ifTargetHas：engine.js ~L61, L2883+
- DOT_NAME_BY_TACTIC / resolveDotName：~L2875–2909
- 虛弱 amp val:-1：臨戰先登/威謀靡亢 precedent

**嚴禁捷徑**：不可只改本筆 ifTargetHas 陣列卻不補全庫具名（會導致潰逃/中毒偵測失靈，見現行 `_todo` 分析）。

**建議工序**：獨立 PR「dot 具名化」→ 再改克敵制勝一行。

---

## 11. 刀出如霆

### 本文
> 準備 1 回合；兵刃 180%×3 + 掠陣；自身及友軍單體 30% 倒戈 2 回合；掠陣 2 層 → 兵刃易傷 30% 可疊；張苞同場友軍必選張苞

### 現行
- hitsRepeat + effectsPerHit；stackCounter 掠陣；lifesteal self/ally perHit hitIndex:0 excludeSelf；val **0.2857**
- `_todo` null

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 友軍倒戈 perHit 亂抽 / 含自己 | **C清** | 批145 perHit+hitIndex+excludeSelf |
| 掠陣逐 hit | **C清** | ambient tgt + effectsPerHit |
| val 0.2857 vs 字面 30% | **非近似** | `_note2`：批33 倒戈公式三樣本反解（`calibration_anchors.json` heal_formula_resolved…side_findings.daoge），屬公式校準非 EV 偷懶 |
| 張苞同場友軍必選張苞 | **A建** | 全文 grep 戰法條目：**零**「張苞」字樣；ally lifesteal 仍 randomTarget |

### A 項精確工單：張苞優先

**原文**：「若與張苞同時出戰，友軍單體必定選擇張苞。」

**現行偷法**：完全未建模；`lifesteal who:ally randomTarget excludeSelf` 純隨機。

**精確建法**：
1. 資料：ally 段加選標優先，例如 `preferAllyName:"張苞"` / `targetName:"張苞"`（名稱依引擎既有慣例；先 grep `prefer`/`ifAlly`/`nameIs` 選標家族）
2. 語意：友軍中存在存活張苞 → 倒戈必給張苞；否則維持 random 1 友軍
3. 若無現成原語：最小新欄位 `preferName` 於 dests/heal/lifesteal 選標（雙引擎），全庫可復用

**驗收**：場上有張苞時 100 次發動 ally 倒戈全落張苞；無張苞時行為與現行 random 一致。

---

## 12. 剛柔並濟

### 本文
> 每回合開始：60%（受最高屬性）兵力最低友軍 mitig +6%（受最高屬性）**可疊加** 2 回合；60% 兵力最高敵 amp -6% **可疊加** 2 回合；自身行動時 35% 我軍全體免疫禁療，各目標獨立 1 回合

### 現行
- mitig/amp：everyRound broadcast rateScale maxStat scale maxStat — **機率與幅度縮放已精確**
- immune healblock everyRound rateScale maxStat
- `_todo`：僅殘「可疊加」無上限次數 → 現行同源 push_add **刷新不疊**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 最高屬性 scale/rateScale | **C清** | 批I/74/85/145 |
| mitig/amp「可疊加」 | **B錨** | 本文無「最多 N 次」；無法誠實寫 maxStacks |

### B 項錨點需求
- 缺：減傷/降傷 buff 最多疊幾層（或是否無限）
- 取得：戰法詳情頁；或連觸多回合戰報看同一目標 mitig 數值是刷新 6% 還是 12%/18%…

### A 項（錨點後）
- `stackKey:true` + `maxStacks:N` + per-stack val（對稱一力拒守/奪魂挾魄）；雙引擎 pushAdd 多層路徑已有

---

## 13. 功不唐捐 ⚠ 高優先

### 本文
> 自身**自帶主動戰法**傷害提升 15%→30%，並獲得 15%→30% 攻心；戰鬥第 2 回合起，自身施加的**負面狀態**有 35%→70%（受智力）不可被驅散

### 現行
- amp val 0.3 dur 99 **`_est:true`**（註：無 native 限定，泛用增傷）
- lifesteal 0.3
- autoUndispel prob 0.7 scale intel when.from:2（**僅接線 k==dot**）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 「自帶主動」限定 | **A建** | amp 有 activeOnly，**無** nativeOnly；rateup 才有 nativeOnly |
| 負面狀態不可驅散 | **A建**（範圍） | autoUndispel 只覆蓋 dot，不含控制/數值 debuff |

### A 項精確工單

#### A1. 自帶主動傷害 +30%

**原文**：「自身**自帶主動戰法**傷害提升 15%→30%」

**現行偷法**：裸 `amp val:0.3` — 普攻/傳承主動/突擊皆可能吃到（視 isActive 預設），**高估**。

**精確建法**：
1. 資料：`activeOnly:true`（amp 既有，士爭先赴 precedent，engine.js ~L6148–6158, addbonus ~L1589–1606）
2. **新接線 `nativeOnly` 到 amp 路徑**（現僅 rateup/chargeup ~L1617–1628, L7202+）：
   - `damage()`/`hit()` 呼叫鏈傳入「本次傷害來源戰法 `t.native`」
   - `addbonus("amp", …)` 增加對 flags.nativeOnly 的過濾（對稱 rateup 讀 t.native）
   - pushAdd 寫入 flags.nativeOnly；dtSrc 尾碼 `:nativeOnly` 防去重蓋掉
3. 最終：`{k:"amp", val:0.3, activeOnly:true, nativeOnly:true, dur:99}`，**去掉 `_est`**

**grep 證據**：
- activeOnly amp：engine.js ~L1589–1606, L6148+
- nativeOnly rateup：~L1617–1628, L7202+
- 本戰法 `_note` 已自陳「amp 從未接線 nativeOnly」

#### A2. 負面狀態 70% 不可驅散

**原文**：「自身施加的**負面狀態**有 35%→70%…不可被驅散」

**現行**：`autoUndispel` 僅 dot 路徑（effects[2]._note 長文自陳）

**精確建法**（分階段）：
1. **最小可交付**：擴到控制五件套（stun/silence/disarm/chaos/ambush）— 需 per-instance undispellable 儲存（現控制是裸 duration 純量）→ **結構改造**，高風險
2. **中間**：數值 debuff（amp/mitig/statAdds 負向）加 undispellable 旗標 — pushAdd flags 已有 undispellable 欄位，擴 rollAutoUndispel 呼叫點
3. sonnet 應先盤點 `dispelUnit`/`rollAutoUndispel` 全呼叫點（engine.js + sgz.py），出子工單再動

**驗收 A1**：傳承主動不增傷；自帶主動 +30%；普攻不增傷。  
**驗收 A2**：至少對本文最常見負面（dot+主要控制）有 undispellable 骰；範圍寫進 `_note` 若仍非全稱。

---

## 14. 勇者得前 ⚠ 高優先

### 本文
> 普通攻擊之後使自己獲得 **1 次抵禦**，並使**下一個主動戰法**的傷害提升 40%→80%

### 現行
- block times:1 val:1 — **精確**
- amp val:0.8 **dur:2** — note 自陳：dur1 會在 tick 先到期趕不上主動 → dur2，**連帶增幅次回合普攻，略高估**
- pool 標 est，live 無 `_est` 旗標但 note 承認高估

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 1 次抵禦 | **C清** | block 次數型 |
| 下一個主動 +80% | **A建** | dur:2 時間窗近似，非 one-shot 主動 |

### A 項精確工單

**原文**：「使**下一個主動戰法**的傷害提升 40%→80%」

**現行偷法**：`amp 0.8 dur:2` + 無 activeOnly — 窗口內普攻/非「下一個」也吃。

**精確建法**（建議新旗標，名稱示意）：
1. `{k:"amp", val:0.8, activeOnly:true, consumeOnUse:true}` 或 `charges:1`
2. 引擎：`damage()` 當 `isActive===true` 且本條 amp 被計入後，**立即移除**該 pushAdd entry（one-shot）
3. 不依賴 dur 跨回合賭時序；dur 可設 99 或直到消耗
4. 雙引擎 + lint 登記新欄位

**既有可拼？**
- `activeOnly`：有（士爭先赴）
- `armedConsume` / once_consumable：有，但面向 strike 追加包，**不是 amp 消耗**
- **結論：需小擴充 amp 消費語意**，非純資料

**grep 證據**：
- activeOnly：~L6148+
- armedConsume：~L1062, L5506+（參考 once 模式，勿直接濫用）

**驗收**：
- 普攻觸發後：1 block + 武裝 +80% 主動
- 下一次主動傷害確定吃 +80% 後，buff 消失
- 其間若先普攻，普攻**不應**吃 +80%
- 若主動未放至戰鬥結束，buff 可殘留（符合「下一個」未消費）

---

## 15. 勠力同心

### 本文
> 隨機執行 1→4 次：治療我軍單體（51%→102%，受智力），並提升統率 8→16（受智力），持續 2 回合，可疊加

### 現行
- hitsRepeat + effectsPerHit + n:1 nMax:4 coef:0
- heal 1.02 scale intel n:1
- stat command add:16 dur:2 maxStack:4 scale intel
- `_todo`/`_est` null（舊治療率 _est 與次數未建模皆已清）

### 分類
| 項 | 分類 |
|---|---|
| 1–4 次隨機執行 | **C清** | hitsRepeat 非傷害路徑已驗證 |
| 治療率/統率/持續 | **C清** | 批134/145 |

### A/B 工單
- 無。maxStack:4 取單次 activation 上限，跨多回合多次發動若遊戲允許更高疊層 — 僅當 user 戰報反證再開 B。

---

## 結尾統計

### 分類計數（以「近似項」為單位，非戰法數）

| 分類 | 項數 | 分佈 |
|---|---|---|
| **A 建** | **8** | 丹陽兵資源池(1,卡B)；以逸待勞 sameTargets(1)；克敵制勝 dot 具名(1)；刀出如霆張苞優先(1)；功不唐捐×2；勇者得前×1 |
| **B 錨** | **7** | 三軍之眾×2；丹陽兵×2；傲睨王侯×2；剛柔並濟×1 |
| **C 清** | **12+** | 一力拒守、一身是膽、上兵伐謀、以逸待勞機制段、偽書相間、先登死士、刀出如霆主體、剛柔 scale 段、勇者抵禦、勠力同心、克敵 85% 等 |

> 丹陽 A 在 B 前不可落地，排程時算「阻塞項」。

### 戰法級待動清單（給 sonnet 排程）

| 優先 | 戰法 | 動作 |
|---|---|---|
| P0 | 功不唐捐 | 引擎：amp×nativeOnly 接線 + 資料 activeOnly+nativeOnly；評估 autoUndispel 擴範圍 |
| P0 | 勇者得前 | 引擎：amp one-shot / consumeOnActive + activeOnly；資料改掉 dur:2 近似 |
| P0 | 克敵制勝 | 資料工程：dot 具名化 → ifTargetHas 三態陣列 |
| P1 | 以逸待勞 | 資料：block×3 + ctrlImmune 加 sameTargets（必要時引擎補 block 接線） |
| P1 | 三軍之眾 | **等錨**；有錨後只改 rate/coef，機制不動 |
| P1 | 剛柔並濟 | **等錨** maxStacks；有錨後 stackKey |
| P1 | 傲睨王侯 | **等錨** 分配規則；曲線次要 |
| P1 | 丹陽兵 | **等錨** 兩兌換率；後建 resource pool + preDmgHook |
| P1 | 刀出如霆 | A：張苞優先選標（preferName 或等效） |
| P2 | C 組 7 筆 | pool 除名 / 文件對齊，無行為 diff |

### 需要的新原語 / 引擎工序彙總（給 sonnet）

| 原語/改動 | 用途戰法 | 狀態 | 建議接口 |
|---|---|---|---|
| **amp.nativeOnly**（+ damage 鏈傳 t.native） | 功不唐捐 | **半成品**：rateup 有、amp 無 | flags.nativeOnly + addbonus 過濾 + dtSrc 尾碼 |
| **amp.consumeOnUse / charges:1**（activeOnly 搭配） | 勇者得前 | **缺失** | damage() 計入後移除 entry |
| **sameTargets 用於 block/ctrlImmuneChance** | 以逸待勞 | **半成品**：heal/regen/dests 有；確認 block 路徑 | 可能純資料；否則補 dests |
| **dot 全庫具名化 + DOT_NAME_BY_TACTIC 擴充** | 克敵制勝（全家受益） | **資料工程** | e.name；fallback 潰逃/中毒 |
| **resourcePool / danyangPool + preDmgHook 消耗減傷** | 丹陽兵 | **半成品**：chargeAdd 層數池 + preDmgHooks 攔截 | 等 B 錨再定公式 |
| **破綻分配器**（可選） | 傲睨王侯 | 現 maxStacks:5 均攤 | 等 B 錨 |
| **autoUndispel 擴出 dot** | 功不唐捐 | 僅 dot | 控制純量需結構改造，可分期 |
| **preferAllyName / 張苞強制** | 刀出如霆 | **缺失**（條目無「張苞」） | 選標優先；可全庫復用 |

### 反應式 vs everyRound 紀律（本 chunk 複核）

- 三軍之眾、先登死士、傲睨王侯：**已是事件掛鉤**，禁止改回 everyRound EV。
- 丹陽兵：未來必須是「回合界線填充 + 受擊攔截」，**禁止**用 everyRound 擲骰模擬池。
- 勇者得前：觸發點是「普攻後」（charge 路徑既有），問題在 **buff 形狀** 非觸發頻率。

### 第二棒動刀前檢查清單

1. 讀本報告 + `_recheck_user_rulings.md`
2. 動引擎必雙端（engine.js + sgz.py）+ lint 白名單
3. B 項**禁止**填空數字；只許寫 `_todo` 錨點說明
4. C 項若只清 pool/殘字，勿改行為
5. 每筆收工：去掉對應 `_todo`/`_est`，或改寫為「僅餘 B 等待」

---

*pass1 結束。報告路徑：`scratchpad/_deapprox_chunk1_pass1.md`。*
