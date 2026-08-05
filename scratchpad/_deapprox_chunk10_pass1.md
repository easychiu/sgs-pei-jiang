# 禁近似戰役 · 批168 chunk10 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 136–151 筆（`items[135..150]`，共 **16** 戰法）——**戰役最終 chunk**
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（本 16 筆**無逐名新裁決**；**截圖>wiki**；wiki 本文可能整段過時）
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk9_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk9_ledger.md`（**上棒 6A+1B 落地 + 2INTERNAL + C5 維持**；知己知彼維持_todo）
  - **權威資料**: 雙引擎共用 `docs/data/tactics_parsed.json`（根目錄 `data/tactics_parsed.json` 可能滯後，**禁止**作現行行為依據）
  - **本文**: `data/tactics.json` effectText（另有 `activationRate` 欄可作發動率錨）
  - **新可用原語**（chunk9 落地 + 本棒可複用）:
    - `e.procRate`（splash per-attack 真骰，**禁**沿用 `e.rate` 撞通用閘門）
    - `e.trueStack`（stat 真無限疊加）
    - `when.subsOnly`（反應式廣播排除主將）
    - `e.rateScaleFromLeader`（觸發率讀主將複數屬性）
    - `t.targetLossScaleMax` + `targetLossScaleIfLeader` + `targetLossScaleIfTargetHpBelow`
    - `e.scaleByTargetLoss`（amp 讀目標損兵）
    - `k:"normalTargetSel"`
    - `e.names`（dot 多具名）
    - `k:"recast"` + `prob`
  - 另本 chunk 相關既有: `dispel` / `taunt` / `mitig` / `jiuJi`+`requireJiuJi`（草船借箭/雲聚影從）/ `mainTargetAlly`+`targetSel:maxIntel`（腹背）/ `ifSub` / `kindByStat:random5050` / `n`+`nMax` / `pierce` / BUILDING 兵種營 attach

## 範圍名單（pool items[135..150]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 136 | 短兵相接 | true | true | A_build |
| 137 | 腹背受敵 | true | true | A_build |
| 138 | 落雷 | false | true | A_build |
| 139 | 驅散 | false | true | A_build |
| 140 | 挑釁 | true | true | B_anchor |
| 141 | 援救 | false | true | A_build |
| 142 | 殿後 | false | true | A_build |
| 143 | 牽制 | true | false | A_build |
| 144 | 牽連 | true | false | A_build |
| 145 | 識破 | false | true | A_build |
| 146 | 鬥智 | true | false | A_build |
| 147 | 破軍 | true | true | B_anchor |
| 148 | 守禦 | true | true | B_anchor |
| 149 | 齊射 | true | true | B_anchor |
| 150 | 疾馳 | true | true | B_anchor |
| 151 | 負重 | true | false | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 136 | 短兵相接 | 全B | **B** 本文無任何%；coef/統率-30 借短兵相見 `_est`；骨架已建 | **高**(錨) |
| 137 | 腹背受敵 | 1B | **B** 機制 C（maxIntel+mainTargetAlly）；傷害率 1.16 `_est` | 中(錨) |
| 138 | 落雷 | 1 | **A** 5% 友軍誤傷未建；主傷+謀略易傷 **C** | **高** |
| 139 | 驅散 | 0 | **C** 全敵驅增益 + 己智力 +28/3 回 | 低 |
| 140 | 挑釁 | 1B | **B** 嘲諷 **C**；自身減傷 10% `_est` 無%錨 | 中(錨) |
| 141 | 援救 | 1 | **A** 指定一人急救窗未綁（宜 jiuJi）；數值面 **C** | **高** |
| 142 | 殿後 | 0 | **C** 武+30 / 副將統+40 / 2 回 | 低 |
| 143 | 牽制 | 1B | **B** 武/智-20 **C**；兵刃 coef1.25 無%錨 `_est` | 中(錨) |
| 144 | 牽連 | 0 | **C** charge 120% 對齊本文；頂層 `_est` **衛生** | 低 |
| 145 | 識破 | 0 | **C** 單體驅增益 + 智-18/2 回 | 低 |
| 146 | 鬥智 | 0 | **C** prep1 + 群 2 + 155%；頂層 `_est` **衛生** | 低 |
| 147 | 破軍 | 0* | **C** BUILDING 槍營 Lv10；**非戰法重建對象**（批147特案） | 低 |
| 148 | 守禦 | 0* | **C** BUILDING 盾營 Lv10；同上 | 低 |
| 149 | 齊射 | 0* | **C** BUILDING 弓營 Lv10；同上 | 低 |
| 150 | 疾馳 | 0* | **C** BUILDING 騎營 Lv10；同上 | 低 |
| 151 | 負重 | 0 | **C** BUILDING 器營 / `type:none` 大地圖；非戰鬥 | 低 |

\*BUILDING 四筆（+負重）既有 `_todo`/`_est` 為城建系統已知近似與資料衛生，**本戰役 A 建方法論不適用**（`data/tactics.json` 本就不收），判 **C 處置 / 非重建對象**，殘留保留供統籌總結而非第二棒開工單。

**曲線族（350/375 / overflowDiv）**: 本 16 筆**無**單獨升格 B 的曲線殘留。

**chunk9 新原語對本 chunk**:
- `procRate` / `trueStack` / `subsOnly` / `rateScaleFromLeader` / `targetLossScaleMax` / `scaleByTargetLoss` / `normalTargetSel` / `e.names` / `recast`：**本 16 筆無直接消費缺口**。
- 可複用既有: `jiuJi`+`requireJiuJi`（**援救 A1**）、選標管線擴 `friendlyFire`/`allyMiscast`（**落雷 A1**，新原語需求）。

**否決防呆（本棒自檢 + chunk6–9 ledger）**:
- **資料維度不存在 → B 缺口，不開工單**: 短兵相接全文無數值；腹背/挑釁/牽制 缺%錨；BUILDING 無 `tactics.json` 本文。
- EV 折算一律 **A建**: 本 chunk **無** EV 折算殘留（無 val 半幅 splash / everyRound 冒充受擊）。
- 曲線常數 alone → 不開 B。
- 內建/基礎動作：**有本文照常對照**（驅散/挑釁/援救/殿後/識破）；**無本文** →「內建動作/城建/內政，非戰法重建對象」**C 處置**（破軍/守禦/齊射/疾馳/負重）。
- 上棒慣例：**可建則開工單**——援救 jiuJi 既有 precedent（草船）；落雷友軍誤傷需新選標原語，**禁**用「恆定打敵」假裝已建。

**本 chunk 統計（pass1 終判）**:

| 分類 | 筆數 | 戰法 |
|---|---|---|
| **A建**（強制工單） | **2** | 落雷、援救 |
| **B錨**（資料/查證） | **4** | 短兵相接、腹背受敵、挑釁、牽制 |
| **C清**（含衛生/BUILDING 處置） | **10** | 驅散、殿後、牽連、識破、鬥智、破軍、守禦、齊射、疾馳、負重 |

---

## 136. 短兵相接 ⚠ 高優先(錨)

### 本文
- `data/tactics.json`：**無條目**（TEXT MISSING）
- corrections `_evidence`（批32）: 「對敵軍單體造成兵刃攻擊並降低其統率屬性，具備一定的破防效果」——**一個數字都沒有**
- 近義錨: **短兵相見**（有完整本文: 統率-15→30 點/1 回 + 兵刃 105%→210%，rate 0.4）

### 現行實作摘要（docs）
- ACTIVE / phys / coef:**2.1** / rate:0.4 / n:1
- stat command **add:-30** dur1 n:1（`_est:true`，比照短兵相見滿級）
- 頂層無 `_todo`；數值全在 effect `_est` + `_note`

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 對敵單體兵刃攻擊 | 首段 | **C清**(骨架) | coef 2.1 rate0.4 n1 |
| 降低其統率 | 中段 | **C清**(骨架) | stat command add -30 dur1 |
| **具體傷害率 / 統率降幅 / 持續** | 全文無數值 | **B錨** | 借短兵相見滿級 `_est` |

### A 項
- **無強制 A 工單**（機制骨架已對齊「單體兵刃+統率 debuff」，非行為近似）。

### B 項（阻塞升格）
1. 官方卡/截圖/wiki 精確：**傷害率 X%→Y%**、**統率降 Z 點或 %**、**持續回合**、發動率是否 40%。
2. 在取得錨點前：**禁**把 `_est` 升格為定案；亦**禁**因「與短兵相見同名近義」靜默刪 `_est`。

### 消費端
- 標準 active fire + applyEffects stat；無新原語。

---

## 137. 腹背受敵

### 本文（data/tactics.json）
> 逄紀自帶。使敵軍智力最高者對其自身另一名隊友造成一次謀略攻擊，具備獨特借力打力機制。

- `activationRate`: **0.45**（ACTIVE）

### 現行實作摘要
- ACTIVE / intel / **coef:0** / rate:0.45 / n:1
- `targetSel:"maxIntel"` + `extraHits[0]`: coef:**1.16** kind:intel `who:"mainTargetAlly"`
- `_est:true` + `_todo`: 傷害率 1.16 無本文錨
- 批152 已重建方向（敵內鬨，caster 不直傷）+ 引擎 `coef===0`+`targetSel` 通路

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 敵軍智力最高者出手打其隊友 | 全文機制 | **C清** | maxIntel + mainTargetAlly + coef0 |
| **傷害率 %** | 本文無 | **B錨** | extraHits coef 1.16 `_est` |
| 受智力影響？ | 本文無「受智力影響」 | **B可選** | kind:intel 預設 atk intel 縮放 |

### A 項
- **無**（機制已真建，非 EV/方向近似）。

### B 項
- 官方傷害率（及是否受智力影響）→ 覆寫 1.16 / scale 慣例。

### 消費端
- fireExtraHits `mainTargetAlly` 既有。

---

## 138. 落雷 ⚠ 高優先

### 本文
> 對隨機其他單體（有5%幾率對友軍釋放）造成謀略攻擊（傷害率85% → 170%，受智力影響），并使其受到的謀略傷害提高9% → 18%，持續2回合

- `activationRate`: **0.5**

### 現行實作摘要
- ACTIVE / intel / coef:**1.7** / rate:0.5 / n:1
- amp enemy val:**0.18** dur2 dmgType:intel n:1
- `_todo`: **5% 友軍誤傷完全未建**（恆定選敵）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 謀略 170% + 受謀略傷 +18%/2 回 | 主段 | **C清** | coef1.7 + amp dmgType intel |
| **5% 對友軍釋放** | 括號子句 | **A建** | 目標管線永不越界己方 |

### A 項精確工單

#### A1 — 5% 友軍誤傷（friendlyFire / allyMiscast）

**原文**:「對隨機其他單體（**有5%幾率對友軍釋放**）」

**現行偷法**: 永遠 `who:enemy` 隨機單體。

**精確建法**（第二棒選一）:
1. **首選新原語**（選標管線）: 頂層或效果級  
   `allyMiscastRate:0.05` / `friendlyFire:0.05`  
   ——每次發動先擲骰；中則從**己方存活非自身**（「其他單體」）隨機 1 人作為 dest，並對其結算主 coef + amp；未中則照常敵軍隨機 1 人。
2. 或 `choices` 權重 95/5 兩條完整效果路徑（敵 n1 / 友 n1）——較冗但零新 k 亦可（需確認 amp 對友軍語意：易傷加在友軍身上仍合理）。
3. **禁**: 用 5% 機率降低敵方傷害的 EV 折算冒充誤傷；**禁**靜默忽略子句。

**新原語需求**: 選標「小機率越界己方」——引擎現無（`_todo` 已掃全庫確認）。amp/dmg 段本身可沿用既有，關鍵只在 dest 池。

**驗收**: 大量 trial 友軍命中率收斂 ≈5%；友軍中彈時受謀略傷 amp 落在該友軍；敵軍路徑與現行一致。

### B 項
- 無阻塞數字（170%/18%/0.5/5% 齊）。

### 消費端
- active 目標選取（`pickTargets` / fight 主迴圈 dest 決議）需讀新旗標。

---

## 139. 驅散

### 本文
> 解除敵軍全體身上的增益效果，并提高自己14 → 28點智力，持續3回合

- `activationRate`: **0.3**

### 現行實作摘要
- ACTIVE / coef0 / rate0.3 / n:3
- stat self intel **add:28** dur3
- dispel enemy what:**buffs**（無 e.n = 全體敵軍）

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 敵全體驅增益 | **C清** | dispel what:buffs 批24 已補 |
| 己智力 +28/3 回 | **C清** | stat add28 |

### A/B
- **無強制工單**。pool `todo:true` 滯後，第二棒可清 flag。

---

## 140. 挑釁

### 本文
> [C級] 嘲諷敵軍全體並降低自身所受傷害，持續 1 回合。

- `activationRate`: **0.3**（簡化詞條，**無「→」百分比**）

### 現行實作摘要
- ACTIVE / coef0 / rate0.3 / n:3
- taunt enemy dur1
- mitig self val:**0.1** dur1（`_est` + `_todo`：官方%未知）

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 嘲諷敵全體 1 回 | **C清** | taunt n3 dur1 |
| **自身所受傷害降低 X%** | **B錨** | val0.1 批75 象徵性 `_est` |

### A 項
- **無**（減傷骨架已建，缺的是數字錨而非機制）。

### B 項
- 遊戲內卡面/截圖精確減傷%（及是否受屬性影響）→ 覆寫 mitig.val，清 `_est`。

---

## 141. 援救 ⚠ 高優先

### 本文
> 使我軍單體獲得急救狀態，每次受到傷害時有50%概率回復一定兵力（治療率37.5% → 75%，受智力影響），持續2回合

- `activationRate`: **0.4**

### 現行實作摘要
- ACTIVE / coef0 / rate0.4 / n:1
- heal `who:eventTarget` coef:**0.75** scale:intel dur2 rate0.5  
  `when:{on:damaged, who:ally}`
- `_todo`: **嚴格「指定一人掛急救，僅該人觸發」未建模**——現監聽**任意**友軍受傷

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 急救 2 回 / 50% / 治 75% 受智 | 數值 | **C清** | rate0.5 coef0.75 scale intel dur2 |
| **使我軍單體獲得急救**（僅持有者觸發） | 授予語意 | **A建** | ally 廣播，全隊任一受傷都可能治 |

### A 項精確工單

#### A1 — 指定單體急救窗（jiuJi 綁定）

**原文**:「使**我軍單體**獲得急救狀態，**每次受到傷害時**…」

**精確建法**（首選，零新原語）:
```json
// effects 建議拆兩段（對稱草船借箭）
{ "k": "jiuJi", "who": "ally", "n": 1, "dur": 2 }
// 可加 targetSel:mostDamaged 或 random 對「單體」；若 active 命中路徑已有 dest 則 who 對齊該 dest
{
  "k": "heal",
  "who": "eventTarget",
  "coef": 0.75,
  "scale": "intel",
  "rate": 0.5,
  "requireJiuJi": true,
  "when": { "on": "damaged", "who": "ally" }
}
```

**禁**: 維持無 `requireJiuJi` 的全隊廣播（高估急救覆蓋）。

**驗收**: 僅被授予 jiuJi 的那 1 名友軍受傷才可能觸發 heal；其餘友軍受傷 0 觸發。

### B 項
- 無阻塞數字。可選: 「單體」是隨機或最殘——本文未指定，`mostDamaged`/`random` 皆可標 `_est` 選標策略，**不阻塞 A1**。

### 消費端
- `k:jiuJi` + `requireJiuJi` 既有（草船/雲聚影從）；本戰法只缺資料接線。

---

## 142. 殿後

### 本文
> 提高自己15點→30點武力，如果自己為副將則額外提高20點→40點統率，持續2回合。

- `activationRate`: **0.25**

### 現行實作摘要
- ACTIVE / coef0 / rate0.25
- stat self force **add:30** dur2
- stat self command **add:40** dur2 **ifSub:true**

### 分類

| 項 | 分類 |
|---|---|
| 武 +30 / 2 回 | **C清** |
| 副將額外統 +40 | **C清**（ifSub 批M 已接） |

### A/B
- **無**。pool todo 滯後可清。

---

## 143. 牽制

### 本文
> [B級] 對敵軍單體造成兵刃傷並降低其武力、智力 20 點。

- `activationRate`: **0.35**（**兵刃傷無數值**；武/智 -20 點有錨）

### 現行實作摘要
- ACTIVE / phys / coef:**1.25** / rate0.35 / n:1
- stat force add:-20 / intel add:-20 dur1 n1
- 頂層 `_est:true`（coef 來源不可考，批76/90）

### 分類

| 項 | 分類 |
|---|---|
| 武/智 -20 點/1 回 | **C清** |
| **兵刃傷害率** | **B錨**（coef1.25 `_est`） |

### A 項
- **無**。

### B 項
- 官方傷害率 → 覆寫 coef，清 `_est`。

---

## 144. 牽連

### 本文
> 普通攻擊之後，對敵軍單體造成一次兵刃攻擊（傷害率60%→120%）。

- `activationRate`: **0.35**（BURST）

### 現行實作摘要
- CHARGE / phys / coef:**1.2** / rate0.35 / n:1 / effects:[]
- 頂層 `_est:true`（**與本文 120% 對齊，屬滯後衛生**）

### 分類

| 項 | 分類 |
|---|---|
| 普攻後 120% 兵刃 | **C清** | charge coef1.2 rate0.35 |

### A/B
- **無強制工單**。第二棒建議**清 `_est`**（本文滿級 120% 已錨定，非估計）。

---

## 145. 識破

### 本文
> 解除敵軍單體的增益效果，並降低其9點→18點智力，持續2回合。

- `activationRate`: **0.25**

### 現行實作摘要
- ACTIVE / coef0 / rate0.25
- dispel enemy buffs **n:1**
- stat intel **add:-18** dur2 n1

### 分類

| 項 | 分類 |
|---|---|
| 單體驅增益 + 智-18/2 回 | **C清** |

### A/B
- **無**。pool todo 滯後可清。

---

## 146. 鬥智

### 本文
> 準備1回合，對敵軍群體（2人）造成謀略攻擊（傷害率77.5%→155%）。

- `activationRate`: **0.3**

### 現行實作摘要
- ACTIVE / intel / coef:**1.55** / rate0.3 / n:**2** / **prep:1**
- 頂層 `_est:true`（批75 補 prep 時掛上；**數值已對齊本文**，屬滯後衛生）

### 分類

| 項 | 分類 |
|---|---|
| prep1 + 群2 + 155% 謀略 | **C清** |

### A/B
- **無強制工單**。第二棒建議**清 `_est`**。

---

## 147. 破軍 — 內建/城建，非戰法重建對象（C 處置）

### 本文
- `data/tactics.json`：**無**（BUILDING，本就不在武將戰法庫收錄範圍）
- 權威: `calibration_anchors.json` troop_camp + user 城建卡 + 批138 user 口述  
  「戰鬥第3回合，我軍隨機單體獲得破陣（造成傷害無視目標統率/智力），持續1回合」

### 現行實作摘要
- PASSIVE / cat:**BUILDING** / when.rounds:[3] / pierce self val1 dur1 / rate1
- `_todo`: 批147 特案——**A 類方法論不適用**；pierce 近似面板減傷 vs 真忽略屬性 屬 engine_limitations 已知範圍

### 分類
- **C 處置 / 非本戰役重建對象**（user 指定：無本文之內建類標註即 C）。
- 殘留 pierce 語義與「隨機單體=attach 持有者」模型維持既有誠實揭露，**不開 A 工單**。

---

## 148. 守禦 — 同上 C 處置

### 錨點摘要
- 第5回合恢復我軍群體隨機 2 人兵力；治療率查證 100%~126% 取保守 **coef:1.0** `_est`
- 現行: when.rounds:[5] / heal ally n:2 coef1 scale intel

### 分類
- **C 處置**。殘留: 治療率精確值 B 可選；「全體→單一持有者 attach」系統模型限制——非本棒 A。

---

## 149. 齊射 — 同上 C 處置

### 錨點摘要
- 駐守迎戰首回合；我軍全體對敵 1~2 目標兵刃或謀略；user: 傷害很低 100~200
- 現行: when.rounds:[1] / coef0.3 `_est` / n1 nMax2 / kindByStat:random5050
- `_todo` 含: 攻守角色未建模、全體→持有者1人、coef `_est`

### 分類
- **C 處置 / 非重建對象**。系統級殘留進「戰役殘留總表」，不進 pass2 A 工單。

---

## 150. 疾馳 — 同上 C 處置

### 錨點摘要
- 首回合我方全體騎兵速度 +20
- 現行: when.rounds:[1] / stat speed +20 who self（持有者1人近似）

### 分類
- **C 處置**。殘留: 全體→1人；名稱信度（批34 未經 user 騎營截圖，批138 口述已吻合 +20）。

---

## 151. 負重 — 同上 C 處置

### 錨點摘要
- 器械營 Lv10：大地圖移動速度，**無戰鬥內效果**
- 現行: `type:none` / cat BUILDING / 不 attach 進模擬

### 分類
- **C 處置**（內政/地圖向，非戰鬥戰法）。`_est` 可衛生保留或清，不影響引擎。

---

## 新原語需求彙總（本 chunk）

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `allyMiscastRate` / `friendlyFire`（選標） | 落雷 | **需新** | 5%  dest 池改己方「其他」單體 |
| `k:jiuJi` + `requireJiuJi` 接線 | 援救 | **既有** | 草船/雲聚影從 precedent，資料層拆段即可 |
| （無）chunk9 九原語 | — | — | 本 16 筆無直接缺口 |

---

## B錨 wiki/截圖查證名單（供統籌外包）

| 戰法 | 查什麼 | 現況 |
|---|---|---|
| **短兵相接** | 完整卡面：傷害率、統率降幅(點/%)、持續、發動率 | 無數值；現借短兵相見 |
| **腹背受敵** | 謀略傷害率%；是否受智力影響 | 機制已建；coef1.16 `_est` |
| **挑釁** | 自身減傷精確% | mitig 0.1 `_est` |
| **牽制** | 兵刃傷害率% | coef1.25 `_est`；-20 點已錨 |
| （可選）守禦 | 治療率 100% vs 126% | BUILDING，不阻塞 |
| （可選）齊射 | 官方傷害率；是否僅駐守 | BUILDING，不阻塞 |

**本 chunk 無需 agy 日版 wiki 幽靈排查**（無明察/爭分/知己類占位本文；BUILDING 已特案定性）。

---

## 第二棒工單優先序（建議）

1. **A · 援救** — jiuJi+requireJiuJi（低風險、既有原語、行為高估明確）
2. **A · 落雷** — friendlyFire 5%（需引擎選標擴；高可見度本文子句）
3. **衛生** — 牽連/鬥智 清錯掛 `_est`；驅散/殿後/識破 清滯後 pool todo
4. **B 維持** — 短兵相接/腹背/挑釁/牽制 等錨到貨再覆寫
5. **BUILDING 五筆** — **不動**（C 處置）

---

## 戰役殘留總表（全池掃 `_todo`/`_est`）

> 掃描對象: `docs/data/tactics_parsed.json` 中仍帶 `_todo` 或 `_est`（頂層或 effects/extraHits）且落在 `_deapprox_pool.json` 151 筆內者。  
> **用途**: 統籌出戰役總結；**非**本 pass1 開工單清單。  
> 分類說明:
> - **A機制缺口**: 行為/原語仍缺，可建或待原語  
> - **B資料缺口**: 機制在，缺數字/wiki/種族維度  
> - **曲線族/常數_est**: 350/375/overflowDiv 等，不單開 B  
> - **stale衛生**: 已落地但 `_todo` 未清空（含 chunk9「已落地清空」字樣）  
> - **BUILDING/系統**: 城建附贈，非武將戰法重建  
> - **type:none**: 已排除戰鬥/幽靈/內政  
> - **其他殘留**: `_todo:"無"` 或結構性決策備註（多為 pass 後未清旗）

### 一、仍可能要動手的 A 機制缺口（精煉）

| pool# | 戰法 | 殘留摘要 |
|---|---|---|
| 51 | 桃園結義 | 團隊溢出治療縮放三分支未建（overflowStrike 僅 self） |
| 59 | 毒泉拒蜀 | 異民族友軍非普攻疊猛毒——缺 generals 蠻族維度（偏 B 資料+條件） |
| 62 | 江天長焰 | 主將：敵全體長焰每5層35%再發動謀略——未建 |
| 67 | 潛龍陣 | 主將效果剝奪+屬性提升降為5%——wiki 空，機制未建 |
| 91 | 臨機制勝 | 歷史 landmine/殘 todo（需複核是否仍有真缺口） |
| 94 | 萬軍奪帥 | destroyEquip 原語已有（決水）——本戰法是否接線需複核 |
| 102 | 西涼鐵騎 | 馬騰統領時會心受速度——條件式 rateScale 未接 |
| 104 | 象兵 | 統領蠻族+每多1蠻族 mitig——缺種族計數維度 |
| 138 | **落雷** | **5% 友軍誤傷未建（本 chunk A）** |
| 141 | **援救** | **jiuJi 單體綁定未接（本 chunk A）** |

> 下列名義上仍掛「缺口」敘述但 **pass 已落地**，應歸 **stale 衛生**（勿重複開工）:  
> 鬼神霆威（targetLossScaleMax 已接）、解煩衛（coefSpeedFactor 已接）、裸衣血戰（noActive 已接）、赴湯蹈火（chunk7 A 已接）、魚鱗/鴆毒/機略/鴟苕（chunk9 已接）等。

### 二、B 資料 / 錨點殘留

| pool# | 戰法 | 殘留摘要 |
|---|---|---|
| 3 | 三軍之眾 | type:none 骨架在；rate/coef「有一定」無數值 |
| 5 | 丹陽兵 | DANYANG_CONV 兌換比無數字 |
| 12 | 剛柔並濟 | 主幹已建；個別子句殘留見 _todo |
| 28 | 奉令平虜 | 延長抵禦/護盾語意與功能增益清單 |
| 32 | 定謀貴決 | 易傷可疊上限無錨 |
| 33 | 定軍討將 | 「碎心」耐性狀態全庫零定義 |
| 43 | 承天靖世 | 第4句 wiki 查無 |
| 81 | 符命自立 | 玉璽獲得時序 R1-2 vs 開場（B 可選） |
| 92 | 臻於至善 | 魅力維等（魅力管線後續已擴，需複核是否仍真缺） |
| 135 | **知己知彼** | chunk9 wiki 查無；-10%/+15% `_est`；待截圖 |
| 136 | **短兵相接** | 全文無數值 `_est` |
| 137 | **腹背受敵** | 傷害率 1.16 `_est` |
| 140 | **挑釁** | mitig 0.1 `_est` |
| 143 | **牽制** | coef 1.25 `_est` |

### 三、曲線族 / 常數 `_est`（不阻塞骨架）

| pool# | 戰法 | 殘留 |
|---|---|---|
| 8 | 傲睨王侯 | onMaxStacks/global 曲線 350 vs 375 |
| 76 | 眾志成城 | teamIntelSum rateScaleBase/div |
| 79 | 神火計 | scaleCompare div:350 |
| 93 | 舌戰群儒 | scaleDiv 384.6 |
| 111 | 陷陣營 | 高順雙 scale 斜率 |
| 113 | 離月 | intelPlusCharm + overflowDiv |
| 116 | 青州兵 | healScaleByTeamDmgTaken.div=10000 |
| 117 | 韜心惑敵 | scaleCompare/rateCompare div |
| 119 | 飛熊軍 | overflowDiv=10000 team 情境 |

### 四、stale 衛生（建議統籌批清旗，非重建）

| pool# | 戰法 | 註 |
|---|---|---|
| 77 | 神機妙算 | cancelActiveCast 已落地 |
| 80 | 移花接木 | activeWindow 已落地 |
| 82 | 箕形陣 | subRoleSwapped 已落地 |
| 83 | 結盟 | allyLock 已落地 |
| 87 | 義膽雄心 | sameTargets 已落地 |
| 88 | 聚石成金 | activeOnly+chargeOnly 已落地；黃巾維維持_todo 另計 |
| 96 | 蕙質蘭心 | statBuff 閾值 hook 已落地 |
| 103 | 解煩衛 | coefSpeedFactor 已落地；曲線 P2 |
| 101 | 裸衣血戰 | noActive 已落地 |
| 121 | 鬼神霆威 | targetLossScaleMax 已落地；_todo 仍寫 extraHits 舊文 |
| 123–125,131 | 魚鱗/鴆毒/鴟苕/機略 | chunk9「已落地清空」字樣仍掛 |
| 107–110,112,114–115,118,120 | 鋒芒/錦囊/鎮扼/鐵騎/陷陣突襲/雲聚/靈機/顧盼/高櫓 等 | 多為 `_todo:"無"` 或結構備註，宜批量清 |

### 五、BUILDING / type:none（非重建）

| pool# | 戰法 | 註 |
|---|---|---|
| 34 | 宜城之志 | type:none + est |
| 127 | 千里饋糧 | 幽靈已 none |
| 147–150 | 破軍/守禦/齊射/疾馳 | 兵種營 Lv10；批147 特案 |
| 151 | 負重 | 器營地圖；type:none |

### 六、殘留計量（供總結儀表）

| 桶 | 約略筆數（pool 內 parsed 旗標） | 戰役含義 |
|---|---|---|
| 真 A 仍開 | **~8–10**（含本 chunk 落雷/援救；部分需複核是否 stale） | pass2 / 後續專批 |
| 真 B 錨 | **~14–18**（含知己/短兵/腹背/挑釁/牽制…） | wiki/截圖/戰報 |
| 曲線 only | **~9** | 不阻塞；待實測 |
| stale 清旗 | **~20+** | 資料衛生 sweep |
| BUILDING/none | **~8** | 排除或系統維護 |
| **parsed 仍掛旗合計** | **66 / 151** | 含大量「已修好未撕標籤」 |

---

## 斷言 / 閘門

本棒**唯讀**，不跑改檔閘門。第二棒落地後建議最小驗收:
- 援救: 僅 jiuJi 持有者受擊觸發 heal（對照草船 assert 風格）
- 落雷: N 次 trial 友軍命中率 ≈5%
- lint_tactics + sgz.py test + 既有 smoke 零回歸

---

## 附: 本 chunk 與「內建動作」處置對照

| 名稱 | 有 data/tactics.json 本文? | 處置 |
|---|---|---|
| 驅散 | 有 | 照常對照 → **C** |
| 挑釁 | 有（簡化 C 級） | 照常 → 嘲諷 C + 減傷 **B** |
| 援救 | 有 | 照常 → **A**（jiuJi） |
| 殿後 | 有 | 照常 → **C** |
| 識破 | 有 | 照常 → **C** |
| 破軍/守禦/齊射/疾馳 | **無** | **內建城建，非戰法重建對象 → C** |
| 負重 | **無** | **內建/地圖 type:none → C** |

---

**pool.json**: 沿用慣例不寫回（唯讀快照）。  
**本檔為 chunk10 pass1 唯一產出；嚴禁改專案檔 / git。**
