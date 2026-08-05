# 禁近似戰役 · 批162 chunk4 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 46–60 筆（`items[45..59]`，共 15 戰法）
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk3_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk3_ledger.md`（密計誅逆/形一陣/承天靖世 A 全落地；B 三筆 wiki 查無強化 `_todo`；消費端 grep 證據 + EV 一律 A + 曲線族 350/375 不單開 B）
  - **新可用原語**(chunk3 落地 + 批159/160): `srcWho:"leader"` / `teamGate.innateTypes:"allSame"` / `decay.decayTarget`+`mitigV0` / `k:"disableOneSkill"` / `coefFromStack` / `coefWhen` / `preferAllyName` / `excludeSelf` / `overflowStrike.accumScope:"teamHeal"` 等

## 範圍名單（pool items[45..59]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 46 | 擊其惰歸 | false | true | A_build |
| 47 | 整軍經武 | false | true | A_build |
| 48 | 文武雙全 | false | true | A_build |
| 49 | 暗箭難防 | false | true | A_build |
| 50 | 暫避其鋒 | false | true | A_build |
| 51 | 桃園結義 | false | true | B_anchor |
| 52 | 梳妝擲戟 | false | true | A_build |
| 53 | 槊血縱橫 | true | true | A_build |
| 54 | 槍舞如風 | false | true | A_build |
| 55 | 機鑑先識 | false | true | A_build |
| 56 | 橫戈躍馬 | false | true | A_build |
| 57 | 權僭九鼎 | true | false | A_build |
| 58 | 死戰不退 | false | true | A_build |
| 59 | 毒泉拒蜀 | false | true | B_anchor |
| 60 | 氣凌三軍 | false | true | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 46 | 擊其惰歸 | 2+ | **A×2**（ACTIVE 武裝窗 + else 分支；if 段誤常駐） | **高** |
| 47 | 整軍經武 | 0 殘留 | **C** parity+maxStat 已精確 | 低 |
| 48 | 文武雙全 | 1 | **A** 疊滿 5 次心攻/倒戈未建 | **高** |
| 49 | 暗箭難防 | 0 殘留 | **C** capture+altCoef 已精確 | 低 |
| 50 | 暫避其鋒 | 0 殘留 | **C** maxIntel/maxForce + dmgType 拆分 | 低 |
| 51 | 桃園結義 | 1B(+可 A) | **B** 我軍溢出治療縮放公式無錨；choices 本體已建 | **高**(錨) |
| 52 | 梳妝擲戟 | 1 | **A** 敵方主將↔副將互攻未建 | **高** |
| 53 | 槊血縱橫 | 0 殘留 | **C** 批146+user 主將60%裁決；pool est 滯後 | 低 |
| 54 | 槍舞如風 | 1 | **A** 關興 preferAllyName 未接（原語已有） | 中 |
| 55 | 機鑑先識 | 0 殘留 | **C** block 375+鏡射；「最多4次」略保守 | 低 |
| 56 | 橫戈躍馬 | 0 殘留 | **C** dmgType+when.from:3 | 低 |
| 57 | 權僭九鼎 | 0 殘留 | **C** stealFromHealed+518.1 錨；pool est 滯後 | 低 |
| 58 | 死戰不退 | 1 | **A** maxChain 每回合 vs 每次普攻 | 中 |
| 59 | 毒泉拒蜀 | 2A+2B | **A×2 + B×2**（淨化/清CD/疊層源；80%選標+異民族） | **高** |
| 60 | 氣凌三軍 | 0 殘留 | **C** 反擊+ifSub topup 批M | 低 |

**曲線族（350/375）**: 本 chunk 暫避其鋒/橫戈躍馬等 scale 除數未經實測——**不單獨升格 B**（與 chunk1–3 慣例一致）。機鑑先識警戒已有 user 六點錨 `scaleDiv:375`，屬 C。

**chunk3 新原語對本 chunk**: `preferAllyName` 直接解鎖槍舞如風 A1；其餘（`srcWho`/`teamGate.innateTypes`/`decayTarget`/`disableOneSkill`/`coefFromStack`/`coefWhen`）本 15 筆**無直接消費缺口**。

---

## 46. 擊其惰歸 ⚠ 高優先

### 本文（data/tactics.json）
> 自身在下回合行動前，若受到超過最大兵力 20% 的傷害，則恢復自身兵力（治療率 148%→296%，受統率影響）並降低 12.5%→25% 受到謀略傷害（受統率影響），持續 1 回合，否則對敵軍全體造成兵刃傷害（傷害率 77%→154%）

### 現行實作摘要
- ACTIVE / rate 0.4 / **coef:0** / n:3 / EVENT
- effects[0] `heal` self coef:2.96 scale:command when:{on:damaged,dmgAbove:2000}
- effects[1] `mitig` self val:0.25 dmgType:intel dur:1 scale:command when 同上
- 頂層 **`_todo`**: else 分支（未觸發 dmgAbove 時全體 154%）未建模；批71 已歸零幽靈頂層 coef:1.54

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| ACTIVE 成功才開窗 | 「自身在**下回合行動前**…」+ ACTIVE 40% | **A建** | if 段掛 `on:damaged` **常駐**進 `onHitEffectTacs`，**不需** 40% 發動即可觸發治療/減傷 |
| else 全體兵刃 154% | 「**否則**對敵軍全體…154%」 | **A建** | 完全未建；舊頂層 coef EV 代打已批71 拆掉，留下空缺 |
| dmgAbove 20% | 「超過最大兵力 20%」 | **C清** | `2000=START_TROOP×20%`，全庫兵力池常數慣例（對稱承天 6%） |
| 治療 296% + 謀略 mitig 25% | if 成功分支 | **C清** | 數值/scale/dmgType 與本文滿級一致 |

### A 項精確工單

#### A1 — ACTIVE 武裝窗（禁常駐 on:damaged）

**原文**：「自身在下回合行動前，若…」+ 戰法為主動 40%

**現行偷法**：ACTIVE 發動只空轉（effects 皆 `when.on`，非 reactive 呼叫跳過）；真正觸發走 `onHit` 廣播，**與是否發動無關**。

**精確建法**：
1. 發動成功時寫入 armed 旗標（建議 `k:"armWatch"` / `u.watchUntilOwn`），窗=「下次 own_round 開始前」
2. heal/mitig 的 `when.on:damaged` 加 **`ifArmed` / `requireWatch`** 閘門，僅窗內 + dmgAbove 才觸發，並標記 `watchTriggered=true`
3. 窗結束（下次 own_round 起手或 armed 到期）清旗標

**grep 證據**：
- `onHit`/`dmgAboveOk`：`docs/engine.js` ~L7953–8034
- ACTIVE 空轉防線：`applyEffects`「not reactive and e.when.on → skip」（批23）
- 批71 幽靈 coef 歸零：entry `_todo`/`_note`

**驗收**：未發動 ACTIVE 時受 >20% 傷**不**觸發治療；發動後、下次行動前才可觸發 if 段。

#### A2 — else 分支（窗結束未觸發 → 全體 154%）

**原文**：「否則對敵軍全體造成兵刃傷害（77%→154%）」

**現行偷法**：無；禁用頂層 coef EV 代打（批71 已定性真錯）。

**精確建法**：
1. 窗結束且 `!watchTriggered` → `hit` 敵全體 `coef:1.54` kind:phys（src=caster）
2. 需原語：`onWatchExpire` / `elseIfNotTriggered`（**新**；全庫尚無「反應式事件未發生」反向讀取）
3. 若 if 已觸發，else **不得**再打

**驗收**：窗內曾 dmgAbove → 只治療+mitig、零 AoE；窗內未達門檻 → 只 AoE、零治療。

### B 項
- 無（20%/296%/25%/154% 皆有本文數字）。

### 消費端 grep 證據
- dmgAbove 常數換算慣例：`docs/engine.js` ~L14–17, L7953–7956
- 批71 ladder 診斷：entry `_todo` 自述

---

## 47. 整軍經武

### 本文
> 戰鬥中奇數回合使自身受到傷害降低15%→30%(自身最高屬性影響)，偶數回合，自身統率智力提升15→30點。

### 現行實作摘要
- PASSIVE
- mitig self 0.3 dur:1 when.parity:odd scale:maxStat
- stat command +30 / intel +30 dur:1 when.parity:even
- `_todo`/`_est`: **無**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 奇/偶回合切換 | **C清** | `when.parity` 精確 |
| maxStat 縮放 mitig | **C清** | 批I `scale:"maxStat"` |
| 數值 30%/+30 | **C清** | 批134 與本文同步 |

### A/B 工單
- 無。第二棒：清 pool 滯後 `todo`。

---

## 48. 文武雙全 ⚠ 高優先

### 本文
> 戰鬥中，自己每次造成謀略傷害時，增加 15→30 點智力，最多疊加 5 次（疊滿5次額外獲得10%心攻）；每次造成兵刃傷害時，增加 15→30 點武力，最多疊加 5 次（疊滿5次額外獲得10%倒戈）

### 現行實作摘要
- PASSIVE
- effects[0] `stat` intel +stackKey perStack:30 maxStacks:5 when:{on:dealtDamage,dmgType:intel}
- effects[1] `stat` force 同構 dmgType:phys
- 頂層 **`_todo`**: 疊滿 5 次 10% 心攻/倒戈未建（批149 新查獲）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 謀傷→智 / 兵刃→武 各 5 層 | 線性疊加本體 | **C清** | dealtDamage+dmgType+stackKey 已精確 |
| 疊滿 5 次 +10% 心攻 | 「（疊滿5次額外獲得10%心攻）」 | **A建** | **完全未建** |
| 疊滿 5 次 +10% 倒戈 | 「（疊滿5次額外獲得10%倒戈）」 | **A建** | **完全未建**（與心攻同缺口，兩線獨立） |

### A 項精確工單

#### A1 — 疊滿門檻授予 lifesteal（心攻/倒戈）

**原文**：括號子句「疊滿5次額外獲得10%心攻/倒戈」

**現行偷法**：只建 perStack 線性本體；門檻獎勵零落地。

**精確建法**（擇一，優先既有能力）：
1. **擴充**：`k:"stat"+stackKey` 寫入可讀層數（如 `u.statStackLayers[key]`）+ 新閘 `ifStatStackAtLeast:{key,n:5}` 掛 `lifesteal` val:0.1（心攻線 intel / 倒戈線 phys——若引擎 lifesteal 需 `dmgType` 分流則對稱既有）
2. **並行計數器**：兩線各掛隱藏 `stackId`/`casterStackId` 於 dealtDamage，達 5 用既有 `ifStackIdAtLeast`/`ifCasterStackAtLeast` 授 lifesteal（避免兩線共用單一 `caster.stack` 互蓋）
3. **onMax 回調**：對稱 `armNormalFollow.onStackMax` 在第 5 層 push 時一次授予

**禁**：用固定 10% 開局 lifesteal 或 EV 折算「平均疊滿期望」代替門檻。

**grep 證據**：
- `ifStackIdAtLeast`：`docs/engine.js` ~L4949–4960
- `stat`+`stackKey` add 路由：批43/B 既有
- `armNormalFollow.onStackMax`：~L3642–3647（門檻觸發 precedent）
- entry `_todo` 已正確診斷「stat stack 無對外層數查詢」

**驗收**：智線第 5 層當下起有 10% 心攻；武線第 5 層起有 10% 倒戈；未滿 5 無；兩線互不干擾。

### B 項
- 無（10%/5 次皆有本文）。

---

## 49. 暗箭難防

### 本文
> 準備1回合，對敵軍群體（2人）發動一次兵刃攻擊（傷害率130%→260%）；並有30%→60%機率（受速度影響）捕獲敵軍單體武將（捕獲效果無法被淨化），使其無法行動和造成傷害、禁用指揮和被動戰法、進入禁療狀態，且無法被其友方武將選中，持續2回合；同時最多捕獲一名武將，若施放時已有敵軍武將被捕獲，則轉而對其造成兵刃傷害（傷害率265%→530%）。

### 現行實作摘要
- ACTIVE / prep:1 / coef:2.6 / rate:0.35 / n:2
- effects[0] `capture` rate:0.6 scale:speed dur:2 altCoef:5.3
- `_todo` 已清（批145：舊「非主將戰法失敗率」不在權威本文）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 260%×2 + 捕獲 + alt 530% | **C清** | 批52j capture 專屬狀態 |
| 無法被淨化 | **C清** | `dispelUnit` 刻意排除 `captured` |
| 捕獲完整控制包 | **C清** | 無法行動/禁用指揮被動/禁療/不可被友方選中 |

### A/B 工單
- 無。清 pool 滯後。

### 消費端
- `capture` / `altCoef`：`docs/engine.js` ~L5623–5640
- `dispelUnit` 排除 captured：~L3078

---

## 50. 暫避其鋒

### 本文
> 戰鬥開始後前 3 回合，使我軍智力最高的武將受到的兵刃傷害降低 20%→40%（受智力影響），使我軍武力最高的武將受到的謀略傷害降低 20%→40%（受智力影響）

### 現行實作摘要
- COMMAND
- mitig ally val:0.4 dur:3 scale:intel scaleAtPrep targetSel:maxIntel dmgType:phys
- mitig ally val:0.4 dur:3 scale:intel scaleAtPrep targetSel:maxForce dmgType:intel
- `_todo`/`_est`: **無**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 雙向定向減傷拆分 | **C清** | 批24 `dmgType` + targetSel |
| 同人兼最高智/武 | **C清** | 兩段獨立，可同吃（合理） |
| 曲線 350/375 | **殘留觀察** | 不單開 B |

### A/B 工單
- 無。

---

## 51. 桃園結義 ⚠ 高優先（B 錨）

### 本文
> 每回合有20%-40%概率觸發：治療我軍單體（1人，治療率約36%，受智力影響）；或對敵軍智力最低單體造成謀略傷害（傷害率約46%，受統率影響）；或對敵軍統率最低單體造成兵刃傷害（傷害率約46%，受武力影響）。傷害及治療受我軍溢出治療量影響。瞬發，當回合生效。

### 現行實作摘要
- COMMAND / rate:0.4 / choices 三分支 weight:1
  - heal ally n:1 coef:0.36 scale:intel
  - strike intel 0.46 targetSel:minIntel scale:command
  - strike phys 0.46 targetSel:minCommand scale:force
- 頂層 **`_todo`**: 「我軍溢出治療量」縮放未建模

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 三選一 40% | 首段 | **C清** | 批28 choices；批146 strike+scale 重建 |
| 溢出治療縮放輸出 | 「傷害及治療受**我軍溢出治療量**影響」 | **B錨** | 完全未乘；離月/飛熊 `overflowStrike` 是**另一次傷害**，語意不同且公式自 `_est` |

### B 項錨點需求（**建議wiki查證**）

1. **溢出治療如何改寫 36%/46%？**
   - 缺：倍率公式（線性？`1+overflow/D`？門檻階梯？）、D 除數、是否有上限
   - 缺：觸發後是否重置累計（離月/飛熊有「觸發後重置」明文；本戰法**無**）
   - 缺：「我軍溢出」= 全隊 `healOverflowAccum` 加總，抑或其他定義
   - 取得：卡面/戰報溢出量與治療·傷害實測對照；日版 wiki 數值表
   - 升格：有公式 → **A 建**（可复用/擴 `healOverflowAccum` 為 team 聚合 + heal/strike 讀 `overflowMult`；**不可**直接套離月 `overflowDiv:10000` 估）

### A 項（公式到位後）
- 機制骨架：team-wide 溢出累計 + 三分支輸出×mult；**禁**用固定 EV 加成代替。
- 注意：飛熊 `accumScope:"teamHeal"` 累的是 **healDoneAccum（實際治療量）**，本文要的是 **溢出**——不可混用。

### 消費端 grep 證據
- `overflowStrike` / `healOverflowAccum`：`docs/engine.js` ~L1543–1550, L7884–7918
- `accumScope:"teamHeal"`：~L7898–7905（飛熊；非溢出）
- choices 派發：批27B/9191 帶（sgz）/ engine 對稱

---

## 52. 梳妝擲戟 ⚠ 高優先

### 本文（2024-08-28 增強）
> 使敵軍主將受到兵刃傷害提高 7.5%→15%、武力最高的副將智力降低 50→100 點（自身為女性時，受魅力影響），持續 1 回合；戰鬥第 2 回合起，發動時額外使二者互相發動 1 次兵刃攻擊（傷害率 77.5%→155%）（發動機率 50%）

### 現行實作摘要
- ACTIVE / rate:0.5 / coef:0
- effects[0] `amp` enemyLeader val:0.15 dmgType:phys dur:1
- effects[1] `stat` enemy intel -100 targetSel:maxForce scale:charm scaleIfGender:Female dur:1
- 頂層 **`_todo`**: 第2回合起雙向互攻未建

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 主將兵刃易傷 15% | 首段 | **C清** | enemyLeader+dmgType:phys |
| 武最高副將 -100 智（女魅力縮放） | 首段 | **C清** | 批146 `scaleIfGender` |
| 二者互相 155% 兵刃 | 「使二者互相發動 1 次兵刃攻擊…155%」（R2+，50%） | **A建** | **完全未編碼** |

### A 項精確工單

#### A1 — 敵方內部雙向定額互攻（禁 duel 頂替）

**原文**：「使二者互相發動 1 次兵刃攻擊（傷害率 77.5%→155%）」——二者=敵主將 + 武力最高副將；**非**施法者參與。

**現行偷法**：未建。`k:"duel"`（天下無雙）= caster vs 敵單體**真普攻**輪流，結構全錯。

**精確建法**：
1. 新原語建議 `k:"mutualStrike"`（或 `crossHit`）：
   - `aSel:{who:"enemyLeader"}` + `bSel:{targetSel:"maxForce", who:"enemy"}`（b 排除主將若 maxForce 恰為主將——**建議wiki**：副將是否含主將？預設 **排除 leader**）
   - 各以 `coef:1.55` kind:phys 對對方 `hit()` 一次（定額傷害率，非 doNormalAttack）
   - 傷害源：各自為 src（主將打副將、副將打主將）
2. 觸發：`when:{from:2}` + `rate:0.5` 掛在 ACTIVE 成功後 effects（與主效果同次發動）
3. 頂層 ACTIVE rate:0.5 已是「發動機率 50%」——互攻段 **勿再** 獨立 0.5 雙重稀釋（本文「發動時額外」= 成功發動後的額外效果；增強版互攻率 50% 與主動率合一或為同骰——**建議**同骰跟隨主效果，若實測為獨立骰再拆）

**grep 證據**：
- `duel`：`docs/engine.js` ~L5670–5678（對照排除）
- `enemyLeader` / `targetSel:maxForce`：本戰法 effects 已用
- `scaleIfGender`：~L6272–6277

**驗收**：R1 發動無互攻；R2+ 發動有主將↔武最高副將各 155% 一次；caster 不進互攻。

### B 項（可選，不擋 A）
- 互攻 rate 是否獨立於主動 rate；maxForce 為主將時選誰。**建議wiki查證**。

---

## 53. 槊血縱橫

### 本文
> 戰鬥中，使自身獲得17→34點武力，並獲得群攻效果（普通攻擊時對目標同部隊其他武將造成傷害），群攻傷害率為27%→54%；自身為主將時，普通攻擊有17%→34%機率（受武力影響）改為選擇敵軍統率最低的武將為目標。

### 現行實作摘要
- type charge 通道 / rate:1 / coef:0
- stat force +34；splash val:0.54；normalLock ifLeader rate:0.34 target:minCommand scale:force
- `_todo`/`_est`: **無**（pool `est:true` **滯後**）

### 裁決
- `_recheck_user_rulings.md`：主將 60% 群攻=**已取消的舊版主將功能**（舊版殘影）；批146 已改回單一 54% + 真正建 normalLock。

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 群攻 54% 無主將分流 | **C清** | 對齊 user 裁決 + 本文 |
| 主將普攻鎖 minCommand 34%×武力 | **C清** | 批146 normalLock 泛化 |
| +34 武力 | **C清** | flat |

### A/B 工單
- 無。清 pool est/todo 滯後。**勿**回寫 valLeader:0.6。

### 消費端
- `splash` / `normalLock`：`docs/engine.js` ~L3515–3519, L5756–5760

---

## 54. 槍舞如風

### 本文
> 使自身及友軍單體（2-3人）獲得2次抵禦，持續1回合；並使自身本回合普通攻擊後，對目標造成一次兵刃傷害（傷害率240%）及施加掠陣狀態；掠陣狀態疊加2次時，移除該狀態並使自身提高40點武力（可疊加）。若與關興同時出戰，則友軍單體必定選擇關興。

### 現行實作摘要
- ACTIVE / rate:0.35
- block self times:2 expireRounds:1；block ally n:1 nMax:2 times:2 expireRounds:1
- armNormalFollow coef:2.4 stackName:掠陣 onStackMax:2 → force+40
- `_todo` 已清，但 `_note` **仍自承**關興偏好未建

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 自身+友軍 2–3 人抵禦 | 首段 | **C清** | self + ally n:1/nMax:2 |
| 普攻後 240%+掠陣→+40 武 | 中段 | **C清** | 批125/126 armNormalFollow |
| 關興同時出戰必選關興 | 末句 | **A建** | 隨機友軍；`_note` 稱無原語——**過期**：批159 已有 `preferAllyName` |

### A 項精確工單

#### A1 — preferAllyName:"關興"（資料接線，零新引擎）

**原文**：「若與關興同時出戰，則友軍單體必定選擇關興」

**現行偷法**：ally 段隨機；`_note` 誤稱引擎無能（刀出如霆批159 已建）。

**精確建法**：
1. effects[1]（ally block）補 **`preferAllyName:"關興"`**（對稱刀出如霆 `preferAllyName:"張苞"`）
2. 建議併補 **`excludeSelf:true`**（who:ally 池含 caster 時避免「友軍」抽回自己——對稱國士將風/刀出如霆）
3. 更新 stale `_note`（非行為）

**grep 證據**：
- `preferAllyName`：`docs/engine.js` ~L6161–6168；刀出如霆 effects 實例
- `excludeSelf`：批145/160

**驗收**：隊上有關興時 block 友軍段必中關興；無關興時隨機零回歸。

### B 項
- 無。

---

## 55. 機鑑先識

### 本文
> 準備回合使我軍群體(2-3人)獲得2次警戒，隨後每回合有21%→42%機率(受智力影響)使我軍群體(2-3人)獲得1次警戒(持續3回合，可重複獲得4次)；受到的傷害超過自身可攜帶最大兵力的6%時(最低100兵力)，使該次傷害降低20%→40%(受智力影響)並消耗一次警戒；自身為主將時，戰鬥前2回合，使我軍全體受到繳械、技窮、混亂、震懾狀態時，有37.5%→75%機率同時施加給敵軍單體，每回合每人最多生效一次

### 現行實作摘要
- COMMAND
- block ally times:2 n:2 nMax:3 scale:intel scaleDiv:**375** capVal:0.8 scaleAtPrep
- block everyRound rate:0.42 rateScale:intel when.until:3 times:1 同曲線
- amp val:0 載體 when:{on:controlled,who:ally,from:1,until:2} rate:0.75 ifLeaderIs:"SP 荀彧"
- `_todo`/`_est`: **無**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 警戒次數+消耗門檻 6% | **C清** | block + BLOCK_CONSUME_THRESHOLD |
| 曲線 375 + cap 80% | **C清** | calibration_anchors 六點實測 |
| 控制鏡射 75%×SP荀彧主將 | **C清** | `fireControlled` 真施加同 kind |
| 「可重複獲得4次」vs until:3 | **殘留觀察** | 窗內最多 3 次 extra < 原文 4；已 `_note` 誠實，**不開 A**（略保守非方向錯） |

### A/B 工單
- 無必做。可選：延長 everyRound 窗或加 cap 使最多 4 次——僅當 user 要求絕對對齊「4 次」時再開。

### 消費端
- `fireControlled`：`docs/engine.js` ~L4427–4464
- block 消耗：~L14–17, L2427

---

## 56. 橫戈躍馬

### 本文
> 戰鬥前 3 回合，使雙方全體造成的謀略傷害降低 15%→30%，第 3 回合起，使我軍全體造成的兵刃傷害提升 20%（受速度影響），持續到戰鬥結束

### 現行實作摘要
- COMMAND
- amp enemy/ally -0.3 dmgType:intel dur:3
- amp ally +0.2 dmgType:phys scale:speed when.from:3 dur:99 scaleAtPrep
- `_todo` 已清（批24）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 雙方謀略降傷 30%×3 | **C清** | dmgType:intel 雙 who |
| R3+ 兵刃 +20%×速度 | **C清** | when.from:3 已接線 |

### A/B 工單
- 無。

---

## 57. 權僭九鼎

### 本文
> 戰鬥中，敵軍受到治療時，有25%→50%機率(受統率影響)將其中6%→12%(受統率影響)轉移到自身；自身受到治療時，有25%→50%機率(受統率影響)提升2.5→5點統率和智力(受統率影響)，可疊加99次。

### 現行實作摘要
- COMMAND
- heal ofDamage:0.12 stealFromHealed rate:0.5 rateScale:command when:{on:healed,who:enemy}
- stat stats:[command,intel] perStack:5 maxStacks:99 rate:0.5 rateScale:command scaleDiv:**518.1** scaleAtPrep when:{on:healed,who:self}
- `_todo`/`_est`: **無**（pool `est:true` **滯後**——實測錨已落地）

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 轉移零和 12% | **C清** | 批112 stealFromHealed |
| 單擲雙漲 + prep 鎖 + 518.1 | **C清** | 批113 user 三裁決 |

### A/B 工單
- 無。清 pool est 滯後。

### 消費端
- `stealFromHealed`：`docs/engine.js` ~L5298–5318
- `scaleAtPrep` / warmPrepScaleLocks：批113/114

---

## 58. 死戰不退

### 本文
> 戰鬥中，使自己免疫混亂；自身受到傷害時，有80%機率獲得一層蓄威效果，可累積20層；普攻後，有50%機率（受武力影響）消耗一層蓄威對敵軍單體造成一次兵刃傷害（傷害率65%→130%），觸發後可繼續判定，每次觸發後機率降低8%，**每次普攻後最多觸發5次**。

### 現行實作摘要
- PASSIVE
- immune chaos；chargeAdd rate:0.8 max:20 when:damaged
- chargeConsume coef:1.3 rate:0.5 rateScale:force decayPer:0.08 maxChain:5 when:{on:dealtDamage,normalOnly:true}
- `_todo`/`_est`: **無**（但 maxChain 語意與本文有落差）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 免疫混亂 / 蓄威 20 / 鏈式 130% | 主體 | **C清** | 批A chargeAdd/Consume |
| 最多 5 次/次普攻 | 「**每次普攻後**最多觸發5次」 | **A建** | `chargeConsumedThisRound` **每全局回合**歸零；註解誤寫「每回合最多」——同回合第 2 次普攻（連擊/額外普攻）會共用 5 次額度 |

### A 項精確工單

#### A1 — maxChain 計數改「每次普攻事件」

**原文**：「每次普攻後最多觸發5次」

**現行偷法**：`chargeConsumedThisRound` 在 fight 主迴圈**每回合 tick**歸零（~L8564–8567），跨多次普攻共享。

**精確建法**：
1. 計數器改為 per-normal-attack（如 `chargeConsumedThisAtk`），於**每次** `dealtDamage`+`normalOnly` 進入 chargeConsume 前歸零，或 while 結束不跨事件保留
2. 同步註解/lint 文案「每回合」→「每次普攻」
3. 單次普攻內 while 鏈仍最多 5（既有 while 語意正確）

**grep 證據**：
- while+maxChain：`docs/engine.js` ~L5821–5860
- 逐回合歸零：~L8564–8567；`sgz.py` ~L9193–9197
- 本文字面：`data/tactics.json` 死戰不退 effectText

**驗收**：同回合兩次獨立普攻，各自可鏈至多 5 次（受蓄威層限制）。

### B 項
- 無。

---

## 59. 毒泉拒蜀 ⚠ 高優先（A+B）

### 本文
> 對敵軍單體施加猛毒（80%機率選擇統率最高的敵軍武將），持續2回合；每次該武將受到普通攻擊時疊加1層猛毒。猛毒疊滿3層或消失時（含淨化），對敵軍全體造成謀略傷害（傷害率75%→150%，每1層猛毒使傷害率提升20%→40%，受智力影響），並解除自身全部戰法的冷卻狀態；我軍異民族武將造成的非普通攻擊傷害同樣會疊加猛毒層數。戰法發動後進入1回合冷卻。

### 現行實作摘要
- ACTIVE / rate:0.6 / coef:0 / cd:1
- settle base:1.5 per:0.4 max:3 dur:2 init:1 n:1（選標硬編碼 max command 100%）
- 頂層 **`_todo`**: 淨化觸發；80% 選標；疊層來源過寬+異民族無資料

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 猛毒 2 回合 / 滿層或消失爆發 150%+40%×層 | 主爆發 | **C清** | settle 本體 |
| 1 回合 CD | 末句 | **C清** | `cd:1` |
| 淨化時提前爆發 | 「消失時（**含淨化**）」 | **A建** | dispel 不觸發 settle 結算 |
| 爆發時清自身全部戰法 CD | 「並解除自身全部戰法的冷卻狀態」 | **A建** | `settleTick` **無** `tacCd` 清空 |
| 80% 選統率最高 | 「80%機率選擇統率最高」 | **B錨** | 100% max(command)；20% 分支無本文 |
| 僅普攻+異民族非普攻疊層 | 疊層來源 | **A建**(源閘)+**B錨**(異民族) | `hit`/`damage` 任意傷害皆 `layers+=1`；generals 無異民族欄 |

### A 項精確工單

#### A1 — 淨化觸發 settle 爆發

**精確建法**：`dispelUnit` 清除 settle/猛毒 debuff 時，呼叫與 `settleTick` 相同的爆發路徑（對敵全體 + 清 caster CD），再移除 settle。

#### A2 — 爆發時清空 caster 全部 tacCd

**精確建法**：settle 爆發成功後 `caster.tacCd = {}`（或等價全 key 刪除）。**驗收**：毒泉 cd 中若爆發，毒泉本身及其他戰法 CD 皆解。

#### A3 — 疊層來源閘門（可先做普攻）

**精確建法**：settle 疊層點改讀「本次是否普攻」；普攻 → +1；非普攻 → 僅當 src 為異民族（待 B）才 +1。無異民族資料前：**至少**限制為 normalOnly，異民族支線等 B 升格後開（禁把所有非普攻當異民族）。

### B 項錨點需求（**建議wiki查證**）

1. **80% 選標語意**
   - 缺：20% 時選誰（隨機其餘？加權？）
   - 取得：戰報選標分布 / wiki
2. **異民族定義**
   - 缺：哪些武將算異民族；資料欄位（faction 不足）
   - 取得：官方異民族名單 / 卡面註記；升格後才動 generals 鐵律邊界（需 user 授權）

### 消費端 grep 證據
- settle 選標/爆發：`docs/engine.js` settle 分支 + `settleTick` ~（無 CD 清）
- 疊層：`sgz.py` ~L2895–2896（任意傷害 +1）
- dispel：`docs/engine.js` ~L3037+（未接 settle 爆發）

---

## 60. 氣凌三軍

### 本文
> 受到普通攻擊時對攻擊者進行一次反擊（傷害率 26%→52%），自身為副將時，傷害率提升至 37%→74%

### 現行實作摘要
- PASSIVE / coef:0.52 / when:{on:attacked}
- extraHits coef:0.22 who:sameTarget ifSub rate:1（批M base+topup）
- `_todo`/`_est`: **無**

### 近似項清單與分類

| 項 | 分類 | 說明 |
|---|---|---|
| 52% 反擊 + 副將 +22pp→74% | **C清** | 批M；ifSub 既有 |

### A/B 工單
- 無。清 pool 滯後。

### 消費端
- `on:attacked` + `fireExtraHits` / `ifSub`：批M `_note` + engine onHitFor

---

## 結尾統計

| 分類 | 筆數（戰法） | 戰法列表 |
|---|---|---|
| **純 C清** | 9 | 整軍經武、暗箭難防、暫避其鋒、槊血縱橫、機鑑先識、橫戈躍馬、權僭九鼎、氣凌三軍；（槍舞/死戰/文武/擊其/梳妝/桃園/毒泉 非純 C） |
| **含 A建** | 6 | 擊其惰歸、文武雙全、梳妝擲戟、槍舞如風、死戰不退、毒泉拒蜀 |
| **含 B錨** | 2 | 桃園結義、毒泉拒蜀（兼 A） |
| **建議wiki查證** | 6 議題 | 見下表 |

（重新計純 C：整軍經武、暗箭難防、暫避其鋒、槊血縱橫、機鑑先識、橫戈躍馬、權僭九鼎、氣凌三軍 = **8**；若槍舞在 A 接線前仍「機制主體 C」不計入純 C。）

| 分類 | 筆數 | 列表 |
|---|---|---|
| **純 C清** | 8 | 整軍經武、暗箭難防、暫避其鋒、槊血縱橫、機鑑先識、橫戈躍馬、權僭九鼎、氣凌三軍 |
| **含 A建** | 6 | 擊其惰歸、文武雙全、梳妝擲戟、槍舞如風、死戰不退、毒泉拒蜀 |
| **含 B錨** | 2 | 桃園結義、毒泉拒蜀 |
| **A+B 兼有** | 1 | 毒泉拒蜀 |

| 優先 | 戰法 | 理由 |
|---|---|---|
| **高** | 擊其惰歸 | if 常駐誤觸 + else 全缺（批71 拆錯後未補真建） |
| **高** | 梳妝擲戟 | 互攻整段零編碼 |
| **高** | 文武雙全 | 疊滿心攻/倒戈括號句零編碼 |
| **高** | 毒泉拒蜀 | 淨化/清CD/疊層源 + 雙 B 錨 |
| **高** | 桃園結義 | 溢出縮放 B 錨卡死完整度 |
| 中 | 槍舞如風 | preferAllyName 資料一行可解 |
| 中 | 死戰不退 | maxChain 粒度偏差 |
| 低 | 其餘 8 | pool 標記滯後為主 |

**pool 滯後提醒**：整軍經武、暗箭難防、暫避其鋒、槊血縱橫、機鑑先識、橫戈躍馬、權僭九鼎、氣凌三軍等 hint 仍 A_build/est，但行為已精確——第二棒對 **C 列** 以清空標記為主，**勿重做**。槊血縱橫 **禁止**恢復主將 60% 群攻。

---

## 新原語彙總（本 chunk 預估；第二棒可合併既有）

| 原語/改動 | 用途 | 既有？ | 說明 |
|---|---|---|---|
| ACTIVE `armWatch` + `ifArmed`/`requireWatch` | 擊其惰歸 A1 | **需新** | 發動後才開「下回合行動前」窗 |
| `onWatchExpire` / `elseIfNotTriggered` | 擊其惰歸 A2 | **需新** | 窗結束未 dmgAbove → else AoE |
| `statStackLayers` + `ifStatStackAtLeast`（或雙 stackId） | 文武雙全 A1 | **半既有** | ifStackIdAtLeast 有，stat+stackKey 層數未暴露 |
| `k:"mutualStrike"`（敵方兩單位定額互 hit） | 梳妝擲戟 A1 | **需新** | 禁 duel/真普攻頂替 |
| `preferAllyName:"關興"` | 槍舞如風 A1 | **既有** | 批159 刀出如霆；僅資料未掛 |
| `excludeSelf` on ally block | 槍舞如風 A1 建議 | **既有** | 批145 |
| charge chain 計數 per-attack 非 per-round | 死戰不退 A1 | **改既有** | 重命名/重掛歸零點 |
| dispel → settle 爆發鉤 | 毒泉拒蜀 A1 | **需新掛點** | settle 僅 dur/max |
| settle 爆發 `clearAllTacCd` | 毒泉拒蜀 A2 | **需新** | 現 settleTick 無 CD 操作 |
| settle 疊層 `normalOnly` + 異民族閘 | 毒泉拒蜀 A3 | **半新** | 普攻閘可先做；異民族等 B |
| choices 輸出 × team overflow mult | 桃園結義（B 後 A） | **半既有** | healOverflowAccum 有；team 聚合+乘在 heal/strike 無 |

**本 chunk 用不到但可用**（備忘）：`srcWho:leader` / `teamGate.innateTypes:allSame` / `decayTarget+mitigV0` / `disableOneSkill` / `coefFromStack` / `coefWhen` —— 無對應缺口。

---

## B錨 · 建議 wiki 查證名單

| 戰法 | 查什麼 | 升格條件 |
|---|---|---|
| **桃園結義** | 我軍溢出治療量如何縮放 36%/46%（公式、除數、上限、是否重置） | 有公式→A 建 team overflow mult |
| **毒泉拒蜀** | 「80% 選統率最高」的 20% 分支語意 | 有定義→選標原語 |
| **毒泉拒蜀** | 「異民族武將」名單/標記維度 | 有名單+user 允動 generals→疊層閘完整 |
| **梳妝擲戟**（可選） | 互攻 50% 是否獨立於主動率；maxForce 為主將時副將選誰 | 收緊 A1 選標/擲骰 |
| **機鑑先識**（可選） | 「可重複獲得 4 次」是否含準備段 2 次或僅 everyRound | 決定是否擴窗 |

---

## 第二棒動刀順序建議

1. **槍舞如風 A1**（`preferAllyName` 一行接線，快速全綠驗證原語復用）
2. **死戰不退 A1**（計數器歸零點小改，行為邊界清晰）
3. **文武雙全 A1**（疊滿 lifesteal；優先复用 stackId 族）
4. **擊其惰歸 A1→A2**（武裝窗 + else；真新原語，禁 coef EV）
5. **梳妝擲戟 A1**（mutualStrike 新原語）
6. **毒泉拒蜀 A1→A2→A3**（淨化+清CD+普攻疊層；B 等錨）
7. **桃園結義**：有 wiki/樣本前 **只強化 `_todo`**，不擅自估 overflowDiv
8. **C 列**：清 pool 滯後；槊血/權僭 清 est；**勿**回退批146 槊血

---

## 自檢備註（第一棒）

- 未改任何專案檔；未做 git 操作。
- 本文一律以 `data/tactics.json` effectText 為準；overrides 僅作背景。
- EV 折算：本 chunk 未發現新的「頂層 rate×窗長攤還」型（擊其惰歸舊 EV 已拆，缺的是真 else）。
- 反應式 vs 回合窗：擊其惰歸 if=事件；else=窗到期；桃園 choices=指揮每回合 rate，非 EV。
- 曲線族 350/375：不單開 B。
