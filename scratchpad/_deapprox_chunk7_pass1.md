# 禁近似戰役 · 批165 chunk7 pass1 唯讀解剖報告

- **範圍**: `scratchpad/_deapprox_pool.json` 第 91–105 筆（`items[90..104]`，共 15 戰法）
- **日期**: 2026-08-05
- **角色**: 第一棒解剖手（**唯讀**，不改任何專案檔；本檔為唯一產出）
- **第二棒**: 依本工單動刀
- **user 終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **裁決台帳**: `scratchpad/_recheck_user_rulings.md`（本 15 筆無逐名新裁決；**截圖>wiki**；wiki 本文可能整段過時——若實作與本文對不上但 `_note` 聲稱曾照更早版本文建，標「疑wiki過時」供查證而非直接判實作錯）
- **校準來源**:
  - 上棒格式/判準: `scratchpad/_deapprox_chunk6_pass1.md`
  - 統籌終判: `scratchpad/_deapprox_chunk6_ledger.md`（**否決教訓**：結盟 A2 功能性增益鏡像因 `buffedFor` 架構成本不對稱否決；聚石黃巾 scale 因 **faction 無細分類資料** 否決——**資料維度不存在的別開工單，標 B 類資料缺口即可**）
  - **權威資料**: 雙引擎共用 `docs/data/tactics_parsed.json`（根目錄 `data/tactics_parsed.json` 多筆滯後，**禁止**作現行行為依據）
  - **本文**: `data/tactics.json` effectText（另有 `activationRate` 欄可作發動率錨）
  - **新可用原語**（chunk6 落地 + 可複用）: `cancelActiveCast` / `activeWindow`+`requireActiveWindow` / `subRoleSwapped` / `allyLock`+`requireAllyLock` / `recipientSel:selfAndAlly` / decay `critUp`+`rateup` 通道 / mitig `activeOnly`+`chargeOnly`；另本 chunk 相關既有: `t.cd`+`tacCd` / `ifTargetHas` / `k:"either"`+`choices` / `destroyEquip` / `stepMitig`+`selfAmp` / `ifStackMaxed` / `splash` / `teamMaxSpeed` / `coefIfLeaderIs` / `kindByStat:maxForceIntel` / `replacesMain` / `deferSettle` / `countAllyFaction` / `when.from`/`until` / `everyRound` / `block`+`roundExpireAt` / `rigorous` / `noBasicAttack`（對稱禁主動缺口參考）

## 範圍名單（pool items[90..104]）

| # | nameZh | pool.est | pool.todo | pool.hint |
|---|---|---|---|---|
| 91 | 臨機制勝 | false | true | A_build |
| 92 | 臻於至善 | true | true | A_build |
| 93 | 舌戰群儒 | false | true | A_build |
| 94 | 萬軍奪帥 | true | true | A_build |
| 95 | 蓄勢待發 | true | false | A_build |
| 96 | 蕙質蘭心 | false | true | A_build |
| 97 | 藤甲兵 | false | true | A_build |
| 98 | 虎侯 | false | true | A_build |
| 99 | 虎衛軍 | false | true | A_build |
| 100 | 虎踞鷹揚 | false | true | A_build |
| 101 | 裸衣血戰 | false | true | A_build |
| 102 | 西涼鐵騎 | false | true | A_build |
| 103 | 解煩衛 | true | true | A_build |
| 104 | 象兵 | false | true | A_build |
| 105 | 赴湯蹈火 | true | true | A_build |

## 總覽速覽

| # | 名稱 | 近似項數 | 分類摘要 | 優先 |
|---|---|---|---|---|
| 91 | 臨機制勝 | 2–3 | **A×2** rate EV 折算與真 cd 雙重懲罰；已中毒→隨機三態第二份 dot 未建（原語已齊） | **高** |
| 92 | 臻於至善 | 3B | **B** 本文殘缺/無翻倍回合機率/魅力無消費路徑；四維 16% 多 `_est` | **高**(錨) |
| 93 | 舌戰群儒 | 0 殘(曲線) | **C** activeFired+rateup 已精確；scaleDiv 曲線族不單開 B | 低 |
| 94 | 萬軍奪帥 | 1 | **A** 破壞=`destroyEquip` 既有原語未接線；maxSpeed 五段 **C**；rate0.6+cd1 **C** | **高** |
| 95 | 蓄勢待發 | 多B | **B** wiki 本文過短無任何%；first/everyRound dodge 結構方向 **C** 但數值全 `_est` | **高**(錨) |
| 96 | 蕙質蘭心 | 1 | **A**「首次降至4層」閾值觸發仍常駐 mitig；蘭心 stepMitig+selfAmp+反應 heal **C** | 中 |
| 97 | 藤甲兵 | 0 | **C** mitig phys+dotBurnPenalty+兀突骨 coefIfLeaderIs | 低 |
| 98 | 虎侯 | 0 | **C** when.on 陣列 attacked|dealtDamage + stackKey 統率 + coef 反傷 | 低 |
| 99 | 虎衛軍 | 0 | **C** guardFor:leader counter+selfStack+lossScaleMax+典韋/許褚 | 低 |
| 100 | 虎踞鷹揚 | 0 | **C** stackPer:attack+immune disarm+splash ifStackMaxed | 低 |
| 101 | 裸衣血戰 | 1 | **A**「戰鬥中無法發動主動」完全未建；連擊/倒戈/降統 **C** | **高** |
| 102 | 西涼鐵騎 | 1 | **A** 馬騰統領→會心受速度影響（條件式 scale 覆寫）未建；critUp 25%×3 回 **C** | 中 |
| 103 | 解煩衛 | 1 | **A**「速度×40%提高傷害」缺原語；teamMaxSpeed/replacesMain/kindByStat/韓當 **C** | **高** |
| 104 | 象兵 | 1B | **C** deferSettle+灼燒 splash/chaos；**B** 蠻族計數——資料無「蠻族」標籤（對稱聚石黃巾否決） | 中 |
| 105 | 赴湯蹈火 | 4–5 | **A×多** 回合窗/每回合率/1次抵禦/嚴密 dur2/群體2-3 全缺席；現狀 times:5 常駐過強 | **高** |

**曲線族（350/375）**: 舌戰 rateup scaleDiv、蕙質 mitig scale 等——**不單獨升格 B**（chunk1–6 慣例）。

**chunk6 新原語對本 chunk**: `cancelActiveCast`/`activeWindow`/`subRoleSwapped`/`allyLock`/`recipientSel:selfAndAlly`/`decay critUp+rateup`/`mitig activeOnly+chargeOnly` **無直接消費缺口**（本 15 筆無移花啟動窗/箕形副將洗牌/結盟異性鎖/符命玉璽遞減/僅主動減傷同構）。可複用既有: `t.cd`（臨機 rate 回填）、`ifTargetHas`+`either`/`choices`（臨機分支）、`destroyEquip`（萬軍）、`when.from/until`+`everyRound`+`block`+`rigorous`（赴湯）。

**否決防呆（本棒自檢 + chunk6 ledger）**:
- **資料維度不存在 → B 缺口，不開工單**: 象兵「蠻族」與聚石「黃巾」同根因——`generals.faction` 僅魏/蜀/吳/群，無 tags/subFaction。`countAllyFaction` 函式雖在，傳 `"蠻族"` 永遠 0。
- EV 折算一律 **A建**（臨機 rate 0.55→0.35 且已有真 cd 仍掛折算值 = 雙重懲罰）。
- 曲線常數 alone → 不開 B。
- 不把「每回合最多 1 次」類工單丟給已被 hitFlags/counter 節流覆蓋的路徑（虎衛已有每回合最多 1 次，**C**）。
- 截圖/wiki 衝突時標「疑wiki過時」；臻於至善/蓄勢待發本文明顯殘缺，優先 B 查證而非用 `_est` 升格。

---

## 91. 臨機制勝 ⚠ 高優先

### 本文（data/tactics.json）
> 對敵軍群體（2人）施加中毒狀態，每回合持續造成傷害（傷害率60%→120%，受智力影響），持續2回合，若敵軍已有中毒狀態，則使其隨機獲得灼燒（受智力影響）、叛逃（受武力或智力最高一項影響，無視防禦）、沙暴（受智力影響）狀態中的一種，每回合持續造成傷害（傷害率60%→120%），持續2回合，該戰法發動後會進入1回合冷卻。

- `activationRate`: **0.55**（權威欄；parsed 誤用折算值）

### 現行實作摘要（docs）
- ACTIVE / rate:**0.35** / coef:0 / n:2 / **cd:1**
- effects[0] only: `dot` enemy coef1.2 dur2 scale:intel n:2（**無 name/中毒具名**；**無已中毒分支**）
- `_todo` 仍寫「引擎無法判斷是否已中毒」——**stale**（`ifTargetHas` 批16 即有）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 發動率 55% + 1 回合 CD | 末句+activationRate | **A建** | **EV 折算 rate=0.35** 且已有真 `cd:1` → 雙重懲罰（因利制權等同族已改「真 rate+真 cd」） |
| 中毒 120%×2 對 2 人 | 首句 | **C清** | n:2 + coef1.2；宜補 `name:"中毒"` 供具名閘 |
| 已中毒→隨機灼燒/叛逃/沙暴第二份 120% | 中段 | **A建** | **完全省略**；_todo 誤稱引擎不能判狀態 |
| 叛逃：武/智較高+無視防禦 | 子句 | **A建**(隨分支) | 需 `kindByStat:maxForceIntel`+`pierce:true`（才辯機捷/十面 precedent） |

### A 項精確工單

#### A1 — 發動率回填 0.55，保留 `cd:1`（禁 EV 雙重懲罰）

**原文/錨**: effectText「1回合冷卻」+ `activationRate:0.55`；corrections 自承 `p/(1+p)=0.55/1.55≈0.35`。

**現行偷法**: 批52 已上真冷卻後，rate 仍停在折算 0.35。

**精確建法**:
1. `rate: 0.55`（對齊 `data/tactics.json.activationRate` 與因利制權同款 pattern）
2. 保留 `cd:1`（`engine.js` ~L9080/L9258 `tacCd` 已消費）
3. 清 `_note` 內 EV 折算敘述

**grep 證據**: `docs/engine.js` 批52 冷卻攔截；`engine_limitations.md` §2 列本戰法已補 cd；`因利制權` rate0.55+cd1。

**驗收**: 成功發動後下 1 回合 onCd 跳過；非 CD 回合以 55% 擲骰（非 35%）。

#### A2 — 「已中毒」第二份隨機三態 dot

**原文**:「若敵軍**已有中毒**狀態，則使其**隨機**獲得灼燒/叛逃/沙暴**中的一種**…傷害率60%→120%」

**現行偷法**: 僅一份中毒；第二份同等傷害完全消失（穩態低估）。

**精確建法**（**相序**：必須在**新中毒套上之前**讀「已有」）:
1. 主段 `dot` 補 `name:"中毒"`（或 `dotName`），coef1.2 dur2 scale:intel n:2
2. **前置**一段（建議 effects 排在主中毒**之前**，同批目標）:
   - `k:"either"` + `choices` 三支（各 weight 等分）:
     - 灼燒: `dot` name灼燒 coef1.2 dur2 scale:intel
     - 叛逃: `dot` name叛逃 coef1.2 dur2 `kindByStat:"maxForceIntel"` `pierce:true`（**勿**只寫死 scale:force）
     - 沙暴: `dot` name沙暴 coef1.2 dur2 scale:intel
   - `ifTargetHas:"中毒"`（filter-then-pick 既有）
   - `who:"enemy"` `n:2`（與主段同池；若需嚴格同目標可再驗證 sameTargets 在「無 main coef」下是否可用——本戰法 coef=0，**禁**誤加 sameTargets 導致 dests 空，見現行 e[0]._note 批85）
3. 或 `choices` 戰法級擇一組 effects——但本文是「每人各自隨機一種」，效果級 `either` 更貼

**grep 證據**:
- `ifTargetHas` / `gatePool`: `docs/engine.js` TARGET_GATE_KEYS
- `k:"either"`: 鷹視狼顧、一身是膽
- `kindByStat:maxForceIntel`+`pierce` on dot: 才辯機捷等
- 舊 _todo「引擎無法判斷」**過期**

**驗收**: 目標進技能前已有中毒 → 同次再吃隨機第二份 120%×2；乾淨目標只吃中毒；不會每人固定只中毒。

### B 項
- 無阻塞。可選 wiki：第二份是否與新中毒**同批 2 人**、是否「改上」取代中毒（本文「使其隨機獲得」偏疊加）。

### 消費端
- `t.cd` / `u.tacCd`: fight 主迴圈 active 派發
- `ifTargetHas` + `either` + dot `kindByStat`/`pierce`

---

## 92. 臻於至善 ⚠ 高優先(錨)

### 本文
> 大幅提升自身武、智、統、速四維屬性，並有机率在特定回合使提升效果翻倍。，提升魅力。

（**明顯殘缺**：無任何百分比、無翻倍回合/機率數字、標點錯亂——**疑 wiki/爬取過時或截斷**）

### 現行實作摘要
- PASSIVE / rate1
- 四段 `stat` self mult:**1.16** dur99（force 無 `_est`；intel/command/speed 帶 `_est`）
- 無魅力；無翻倍

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 四維大幅提升 | 首句 | **B錨** | mult1.16 無本文數字；三維 `_est` |
| 特定回合有機率翻倍 | 次句 | **B錨** | 完全未建；缺回合/機率 |
| 提升魅力 | 末句 | **B錨**(+引擎) | charm 不進 `eff()`/`mods`；`stat:"charm"` 為孤兒 |

### A 項
- **暫無**（無可信滿級%不可瞎填；禁把 1.16 當已精確）
- 魅力若未來有錨：需先擴 `scale_of`/`eff("charm")` 或專屬 mods 通道，再 `stat`——**引擎前置**，非 data-only

### B 項錨點（**建議 wiki/截圖查證**）
1. 滿級四維提升幅度（% 或固定點）
2. 「特定回合」確切回合列表/窗 + 翻倍機率
3. 魅力提升數值與是否進戰鬥公式
4. 取得：王異卡面截圖、中/日 wiki「臻於至善」全文

**升格後 A 草稿**: 填四維；`everyRound`/`when.rounds`+條件二次 mult 或新原語 `buffMultOnRounds`；魅力引擎擴充後再接。

---

## 93. 舌戰群儒

### 本文
> 敵軍嘗試發動主動戰法時，有 15%→25% 機率令其發動機率降低 5%（受智力影響），並提高自己及隨機友軍主動戰法 2%→4%（受智力影響）發動機率，持續 1 回合

### 現行實作摘要
- PASSIVE(cat COMMAND) / when:{on:**activeFired**, who:**enemy**} / rate:0.25
- rateup eventTarget val:-0.05 dur1 scale:intel
- rateup ally val:0.04 dur1 n:2 scale:intel
- `_todo` 僅 scaleDiv 曲線未定

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 敵發動主動時 25% | **C清** | 反應式掛鉤；activeFired 粒度=成功後（引擎 fire 無「嘗試失敗」中間事件——與神機同款既有邊界，相對舊 EV 常駐已精確） |
| 降其發動率 5% 1 回 | **C清** | eventTarget + 負 rateup |
| 己+隨機友 +4% 1 回 | **C清** | n:2=自己+1 友 |
| scale 智力 / scaleDiv | **C清**(曲線族) | 不單開 B |

### A/B
- 無強制 A。第二棒可清 pool `todo` 滯後；曲線維持預設。

### 消費端
- `activeFired` who:enemy；`rateup`+`scale`；`who:eventTarget`

---

## 94. 萬軍奪帥 ⚠ 高優先

### 本文
> 使敵軍速度最快的武將速度降低42.5%→85%，並有22.5%→45%機率使其進入遇襲、破壞、禁療、計窮、繳械狀態，每種狀態獨立判定，持續2回合，該戰法發動後會進入1回合冷卻。

- `activationRate`: **0.6**（與 parsed rate 一致）

### 現行實作摘要
- ACTIVE / rate:0.6 / cd:1 / coef:0
- effects: stat speed mult:**0.15** targetSel:maxSpeed（`_est` 可摘——85%降=×0.15 字面）
- ambush / silence / disarm / healblock 各 rate0.45 + maxSpeed
- **缺 destroyEquip**（`_todo` 已承認 chunk5 原語就位、本戰法未接）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 速度最快、降速 85% | 首句 | **C清** | maxSpeed + mult0.15；可去 `_est` |
| 五態獨立 45%×2 回 | 中段 | **C清**(4/5) | 遇襲/計窮/繳械/禁療已拆 |
| **破壞（禁用裝備）** | 中段 | **A建** | **未建**；`k:"destroyEquip"` 決水潰城已落地 |
| 1 回 CD + 60% 發動 | 末句 | **C清** | rate0.6+cd1（非 EV 雙重；與臨機不同） |

### A 項精確工單

#### A1 — 接線 `destroyEquip`（純資料）

**原文**：「進入遇襲、**破壞**、禁療、計窮、繳械…每種狀態獨立判定」

**精確建法**:
```json
{ "k":"destroyEquip", "who":"enemy", "dur":2, "rate":0.45, "targetSel":"maxSpeed" }
```
（對齊決水潰城 + 本戰法其餘段選標）

**grep 證據**: `docs/data/tactics_parsed.json` 決水潰城 `destroyEquip`；`Unit.suppressed()` / `equipDisabledDur`；本條 `_todo` 批163 自承。

**驗收**: 45% 獨立骰；命中後裝備來源加成被 suppress；與其他四控可疊可各 miss。

### B 項
- 無。可選：破壞是否可被淨化（決水邊界已誠實揭露）。

---

## 95. 蓄勢待發 ⚠ 高優先(錨)

### 本文
> 盾/器械專屬。犧牲自身輸出換取全隊先攻與屬性提升，且每回合機率賦予我軍群體規避狀態。

（**無任何 → 箭頭或裸百分比**——爬取摘要級本文，**疑 wiki 過時/未回寫**）

### 現行實作摘要
- COMMAND / troopLimit SHIELD+SIEGE
- first ally dur99
- dodge ally prob:**0.2** `_est` everyRound n:2/nMax:3
- amp self val:**-0.1** `_est`
- 四維 ally mult:**1.1** 各 `_est`

### 分類

| 項 | 分類 | 說明 |
|---|---|---|
| 全隊先攻 | **C清** | k:first ally |
| 每回合機率群體規避 | **B錨**(數) / **C**(節奏) | everyRound 節奏已修；**0.2 與 2-3 人無本文** |
| 犧牲自身輸出 | **B錨** | -10% 純估 |
| 全隊屬性提升 | **B錨** | +10%×4 維純估 |

### A 項
- **暫無**（禁把 `_est` 升格為精確）

### B 項錨點
1. 自身輸出犧牲幅度（兵刃/謀略/全傷害？）
2. 全隊屬性：哪些維、% 或固定點
3. 規避：機率、持續、2 人/3 人/全體
4. 取得：事件戰法「陣斬夏侯淵」兌換卡面截圖、完整 wiki 本文

---

## 96. 蕙質蘭心

### 本文
> 戰鬥中，我軍全體統率提升10→20(受各自智力影響)，且自身獲得7層蘭心效果，每層使自身造成和受到傷害降低5%→10%;自身受到傷害時，消耗1層蘭心效果並有50%機率(受智力影響)治療我軍單體 (治療率111%→222%，受智力影響)，蘭心首次降至4層時，敵我全體造成的兵刃傷害降低10%→20%(受智力影響)。

### 現行實作摘要
- COMMAND
- stat command +20 scale:intel scaleAtPrep ally
- preDmgHook stepMitig val0.7 step-0.1 max7 **selfAmp:true**（雙向 10%/層）
- heal on:damaged rate0.5 coef2.22 scale+rateScale intel
- mitig phys 0.2×2（ally+enemy）**常駐**（應為首次降至 4 層）

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 全隊統率+20 受智 | 首句 | **C清** | scale+scaleAtPrep（「各自智力」以施放者智近似為全庫指揮慣例） |
| 7 層雙向 10% 受擊耗層 | 中段 | **C清** | stepMitig+selfAmp（批147） |
| 受傷 50% 治 222% | 中段 | **C清** | 真反應式 damaged（非 EV tick） |
| **首次降至 4 層** 敵我兵刃造成-20% | 末句 | **A建** | 雙 mitig **開戰即常駐**，不讀 hits |

### A 項精確工單

#### A1 — 閾值觸發「首次降至 4 層」

**原文**：「蘭心**首次降至4層時**，敵我全體造成的兵刃傷害降低10%→20%」

**現行偷法**: prep 即掛雙側 mitig 0.2 phys。

**精確建法**（需小原語橋，非純資料）:
1. 在 stepMitig 消費端（`damage()` hits 遞增後）偵測 **首次** `remainingLayers==4`（或 hits 從 2→3 對應 7→4 層：hits=3 → 剩餘 4）
2. 一次性對友軍+敵軍推送 `amp` **負值** val:-0.2 dmgType:phys scale:intel（「**造成**傷害降低」比 mitig 更貼字面；若維持雙 mitig 需在工單註明等價近似並經第二棒認可）
3. 或新旗標 `onStepMitigHits:{at:3, once:true, effects:[...]}` 掛在 preDmgHook 同物件
4. **禁**繼續常駐 mitig 並寫「方向正確」

**grep 證據**: `hookKind==="stepMitig"` + `selfAmp` ~L2348；`ifStackIdAtLeast` 只讀 ampLayers **不可**直接套 stepMitig hits（_todo 已述）。

**驗收**: 前 3 次受擊前無全場兵刃輸出減；第 3 次耗層使剩餘=4 後**一次**上debuff，之後不重複疊加。

### B 項
- 曲線 350/375 不單開。
- 可選：「造成」用 amp 負 vs mitig 官方戰報差異。

---

## 97. 藤甲兵

### 本文
> 將盾兵進階為刀槍不入的藤甲兵：我軍全體受到兵刃傷害降低 12%→24%（受統率影響），但處於灼燒狀態時每回合額外損失兵力（傷害率 300%）；若兀突骨統領，則處於灼燒狀態時的損失兵力降低（傷害率 250%）

### 現行實作摘要
- TROOP COMMAND / mitig ally 0.24 scale:command dmgType:phys
- **dotBurnPenalty** statusName灼燒 coef:3 / coefIfLeaderIs 兀突骨 2.5
- 無 `_todo`

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 兵刃減傷 24% 受統 | **C清** | mitig+scale+dmgType |
| 灼燒自損 300%/兀突骨 250% | **C清** | dotBurnPenalty 鏈+斷言#437 族 |

### A/B
- 無。清 pool todo。曲線 scaleDiv 不單開 B。

---

## 98. 虎侯

### 本文
> 戰鬥中，友軍群體發動或受到普通攻擊時，自身有22.5%→45%機率使我軍全體統率提升7.5→15點，可疊加5次，持續2回合，並對敵軍單體造成兵刃傷害(傷害率33%→66%)

### 現行實作摘要
- when:{on:["attacked","dealtDamage"], who:"ally", normalOnly:true} / rate:0.45 / coef:0.66
- stat ally command add stackKey perStack15 max5 dur2
- 無 `_todo`（批147 已清「單事件」stale）

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 友軍發動或受普攻 | **C清** | on 陣列 + 批127 雙清單修復 |
| 統率疊 15×5 / 2 回 | **C清** | stackKey add |
| 敵單體 66% | **C清** | 頂層 coef 同事件 |

### A/B
- 無。清 pool。

---

## 99. 虎衛軍

### 本文
> 將盾兵進階為善固疆場的虎衛軍：戰鬥中，我軍主將即將受到普攻時，副將提高 6→12 武力，最多提高 5 次，並會分別對攻擊者造成兵刃傷害（傷害率 36%→72%，受各自損失兵力影響，最多提高 20%→40%），每回合最多觸發 1 次，若典韋或許褚統領，自身統率提高 25→50

### 現行實作摘要
- counter who:subs coef0.72 guardFor:leader selfStack force+12×5 lossScaleMax:0.4
- stat self command+50 ifLeaderIs:[典韋,許褚]
- 批151：已精確

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 主將受普攻→副將反擊 | **C清** | guardFor:leader |
| 武力疊 12×5 | **C清** | selfStack 真疊（非 EV） |
| 損兵提高最多 40% | **C清** | lossScaleMax |
| 每回合最多 1 次 | **C清** | counter 節流既有（chunk5 否決教訓：先驗證） |
| 典韋/許褚+50 統 | **C清** | ifLeaderIs |

### A/B
- 無。

---

## 100. 虎踞鷹揚

### 本文
> 戰鬥中，使自身免疫繳械（無法進行普通攻擊）狀態，普通攻擊之後，使自身造成兵刃傷害提高 3.5%→7%，最多疊加 4 次；疊滿4次後，使自身獲得群攻狀態（傷害率15%→30%），持續1回合

### 現行實作摘要
- stack per0.07 max4 stackPer:attack dmgType:phys
- immune types:[disarm] dur99
- splash val0.3 everyRound ifStackMaxed
- 批151 已補群攻

### 分類
| 項 | 分類 | 說明 |
|---|---|---|
| 免疫繳械 | **C清** | immune 非 insight 過寬 |
| 普攻疊兵刃 7%×4 | **C清** | stackPer:attack |
| 疊滿群攻 30% | **C清** | ifStackMaxed+splash |

### A/B
- 無。清 pool。

---

## 101. 裸衣血戰 ⚠ 高優先

### 本文（2020-06-03 更新為準）
> 戰鬥中無法發動主動戰法，戰鬥前 3 回合，獲得 45%→90% 連擊及 5%→10% 倒戈，並使自身及敵軍單體統率降低 40%

（原始版本另有「武力提高雙方降低統率的20%→40%」——**已被更新版取代**，勿當現行缺口回填，除非截圖證明更新版仍有）

### 現行實作摘要
- PASSIVE
- extra 0.9 dur3；lifesteal 0.1 dur3
- stat command mult0.6 self+enemy n:1 dur3
- **無**禁主動

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| **戰鬥中無法發動主動** | 首句代價 | **A建** | **完全省略** → 模擬中仍可放主動，高估輸出 |
| 前 3 回 90% 連擊 | 中段 | **C清** | k:extra val0.9 |
| 前 3 回 10% 倒戈 | 中段 | **C清** | lifesteal 0.1 |
| 己+敵單體統率-40% | 末句 | **C清** | mult0.6 n:1 |
| 舊版武+40% 半降統 | 原始版本 | **C清**(不建) | 更新版已刪；非殘影回填對象 |

### A 項精確工單

#### A1 — 自我禁主動（全程）

**原文**：「戰鬥中**無法發動主動戰法**」

**現行偷法**: 無任何 silence/禁主動旗標。

**精確建法**（優先序）:
1. **首選新原語**（對稱 `noBasicAttack`）: `k:"noActive"` / `u.noActive=true` 永久——不進 control 槽、不可淨化、不觸發「被計窮」類反應，僅跳過 `type===active` 派發（`engine.js` ~L9058 silence 閘旁新增 OR）
2. **次選資料拼裝**: `{k:"silence", who:"self", dur:99, undispellable:true}`——需驗證 undispellable 對 silence 純量是否生效；且會佔「計窮」語意/洞察清除路徑，**較不貼「自我限制」**
3. **禁**繼續省略並只寫 _todo

**grep 證據**:
- silence 閘: ~L9058-9059 `if (!u.silence)`
- `noBasicAttack` 自我限制 precedent: 士別三日 / Unit 建構 ~L1225+
- 全庫無 silence who:self 先例

**驗收**: 持有裸衣的單位 8 回合內 active 戰法 fire 次數=0；連擊/倒戈/降統仍正常；敵方對其上的真計窮/洞察交互不誤傷（若用 noActive）。

### B 項
- 無（更新版數字齊）。若 user 截圖仍含舊版武加，再標「疑wiki過時」重開。

---

## 102. 西涼鐵騎

### 本文（2019-12-04 增強）
> 將騎兵進階為橫行天下的西涼鐵騎：戰鬥前 3 回合，提高我軍全體 12.5%→25% 會心機率（觸發時兵刃傷害提高 100%）；若馬騰統領，則提高會心機率受速度影響

### 現行實作摘要
- critUp ally val0.25 dur3 dmgType:phys
- 無馬騰條件 scale
- `_todo` 詳述 scaleIfLeaderIs 缺口

### 分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 前 3 回全體會心 25% | 主句 | **C清** | critUp 真擲骰（批H） |
| 會心時兵刃+100% | 括號 | **C清** | 引擎會心倍率既有（非本戰法獨有欄） |
| **馬騰統領→受速度影響** | 條件句 | **A建** | 固定 25% 無條件；缺「條件式 scale **覆寫**」 |

### A 項精確工單

#### A1 — `scaleIfLeaderIs`（或等價）條件式 scale 覆寫

**原文**：「若**馬騰**統領，則提高會心機率**受速度影響**」

**現行偷法**: 無條件 25%；馬騰隊無任何加成差異。

**精確建法**:
1. 新欄位例: `scaleIfLeaderIs:{names:["馬騰"], scale:"speed"}` 掛在 critUp 效果——**僅**主將為馬騰時對 **同一 val 0.25** 再乘 `scaleOf(speed)`；非馬騰維持裸 0.25
2. **禁**用「base 25% + ifLeaderIs topup 另一段」相加模型（_todo 已證明語意是覆寫縮放非疊加）
3. 對稱缺口: 白馬義從「公孫瓚→發動率受速度」同族

**grep 證據**: `ifLeaderIs` 僅布林門/獨立 topup；`critUp` 消費 `addbonus("critUp")`；`scaleOf` 既有。

**驗收**: 非馬騰主將 → 會心率=0.25；馬騰主將 → 0.25×SCALE(speed)（具體 clamp 沿用全域曲線，曲線族不單開 B）。

### B 項
- 可選: 馬騰時是否仍保底 25% 再乘 scale，或 scale 完全取代——本文「受速度影響」通常=在基礎上縮放。

---

## 103. 解煩衛 ⚠ 高優先

### 本文
> 將槍兵進階為百戰百勝的解煩衛：我軍全體速度提升18→36點，速度最快的武將普通攻擊後，有30%機率對敵軍單體造成一次傷害（傷害率18%→36%，受武力或智力較高一項影響，並額外受自身速度×40%影響提高傷害），若未發動則改為恢復我軍單體兵力（治療率36%→72%，受武力或智力較高一項影響）；若韓當統領，傷害率提升至36%→72%

### 現行實作摘要
- charge / teamMaxSpeed / coef:0.36 / kindByStat:maxForceIntel
- coefIfLeaderIs 韓當 0.72
- heal replacesMain rate:**0.7** coef0.72 scale maxForceIntel
- 提速 +36 ally
- **缺**速度×40% 傷害加成（`_todo` 判②）

### 分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 全體速+36 | 首段 | **C清** | prep 落地 |
| 隊最快普攻後突擊 | 觸發 | **C清** | teamMaxSpeed |
| 30% 傷 / 70% 治互斥 | 分支 | **C清** | replacesMain rate0.7（user 戰報批94/151） |
| 武/智較高 | 縮放 | **C清** | kindByStat charge 主 hit 已接 |
| 韓當 72% | 條件 | **C清** | coefIfLeaderIs |
| **速度×40% 提高傷害** | 子句 | **A建** | **全庫無** speed 比例加成消費端 |

### A 項精確工單

#### A1 — charge 主 hit 速度比例加成

**原文**：「並額外受自身速度×**40%**影響提高傷害」

**精確建法**:
1. 新欄位例: `t.coefSpeedFactor:0.4` 或 `eh/t.speedDmgFactor:0.4`
2. `fireChargeOnce` 主 `hit()`/`damage()` 前: `coef' = coef * (1 + k * f(speed))`——**f 需定義**（常見: speed/100 或 scaleOf 曲線）；**無戰報前**建議 `coef *= (1 + 0.4 * (speed/100))` 字面或對齊全庫「受屬性影響」曲線並在 _note 標待實測
3. 僅傷害支路（非 replacesMain 治療）

**grep 證據**: `fireChargeOnce` 讀 coefIfLeaderIs/kindByStat；**無** speedScale/ofSpeed 消費（_todo 已 grep）。

**驗收**: 高遠低速同 force/intel 時，傷害支路傷害隨 speed 上升；治療支路不變。

### B 項
- 速度貢獻公式曲線（若不用字面 /100）可列 P2 查證，**不阻塞**原語骨架。

---

## 104. 象兵

### 本文（2020-02-19）
> …戰鬥中受到傷害時，將傷害的 25%→50% 延後於 3 回合內逐步結算，並使結算傷害降低 10%→20%，自身有灼燒狀態時，獲得 50% 群攻及混亂狀態；若統領為蠻族，部隊每多 1 名蠻族武將結算的傷害額外降低 5%→10%

### 現行實作摘要
- preDmgHook deferSettle pct0.5 delayRounds3 reducePct0.2
- splash 0.5 + chaos self everyRound ifTargetHas:灼燒
- 蠻族條件 **未建**

### 分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 50% 傷延後 3 回結算 -20% | 主句 | **C清** | deferSettle 真分期 |
| 灼燒→群攻+混亂 | 中段 | **C清** | ifTargetHas+splash+chaos |
| 攻城/行軍 | 大地圖 | **C清**(戰鬥外) | 戰鬥引擎可不建 |
| **統領蠻族 + 每多1蠻族 reduce+10%** | 條件句 | **B錨**(資料) | 無「蠻族」維度 |

### A 項
- **不開**蠻族 scale 工單（對稱 chunk6 聚石黃巾否決）:
  - `generals.faction` ∈ {魏,蜀,吳,群}；孟獲/兀突骨/祝融等皆 **群**
  - `countAllyFaction(allies,"蠻族")` 永遠 0
  - 即使擴 `deferSettle.reducePctPerFaction` 也無法安全篩選

### B 項錨點
1. 官方「蠻族」武將清單（哪些群將/是否含沙摩柯蜀籍等）
2. 建議資料: `tags:["蠻族"]` 或 `subFaction`——**有標籤後**再 A: `ifLeaderTag:"蠻族"` + `reducePct += 0.1 * countAllyTag("蠻族")`（count 是否含主將需 wiki）

### 消費端（有資料後）
- `countAllyFaction` 已在；需改讀 tag 或擴 faction 枚舉
- `deferSettle` reducePct 動態化

---

## 105. 赴湯蹈火 ⚠ 高優先

### 本文
> 戰鬥第2→6回合，每回合有25%→50%機率（受統率影響）使我軍群體（2-3人）獲得1次抵禦，並使其進入嚴密狀態（持續期間抵禦可疊加生效，且抵禦持續時間延長8回合），此效果持續2回合

### 現行實作摘要
- COMMAND rate:**1** 無 when 窗
- block ally times:**5** `_est` val1（開戰滿層）
- rigorous ally dur:**99**
- `_todo` 批147 已銳化 4 項結構性不符

### 近似項清單與分類

| 項 | 原文 | 分類 | 現行偷法 |
|---|---|---|---|
| 第 2–6 回合窗 | 首句 | **A建** | 無 when.from/until；開戰即永久 |
| 每回 50%（受統） | 機率 | **A建** | rate=1 無 rateScale |
| 群體 2–3 人 | 目標 | **A建** | 固定 n:3 |
| 獲得 **1 次**抵禦 | 次數 | **A建** | times:5 `_est` 過強 |
| 嚴密 + 可疊抵禦 | 狀態 | **C清**(旗標) | rigorous 已接 pushBlock 累積例外 |
| 抵禦持續延長 8 回 | 括號 | **A建** | 未用 `roundExpireAt` |
| 此效果持續 2 回 | 末句 | **A建** | rigorous/授予窗 dur99 |

### A 項精確工單

#### A1 — 回合窗 + 每回合率 + 2–3 人 + 1 次抵禦 + 嚴密 2 回（既有原語拼裝為主）

**原文因果**: R2–R6 每回合獨立 50%（統率 scale）→ 命中則 2–3 人各得 **1** 次抵禦 + 嚴密，**此包**持續 2 回合；嚴密期間抵禦可疊；抵禦時長+8 回。

**精確建法**:
1. 頂層或效果: `everyRound:true` + `when:{from:2, until:6}`（own_round 窗，見高櫓/錦囊 precedent）
2. `rate:0.5` + `rateScale:"command"`（滿級 50%；或頂層 rate + 效果共享——**block 與 rigorous 必須同一次擲骰**，禁兩段各自 e.rate 造成「有嚴密無抵禦」）
3. `n:2, nMax:3`
4. block: `times:1`（或 `n:1` 依 pushBlock 欄位）, `val:1`, 可選 `roundExpireAt: CUR_R+8` 表達「延長8回合」——需施放端把「當前回合+8」寫入（可能要引擎在 k:block 讀 `e.durRounds:8` 轉 roundExpireAt）
5. rigorous: `dur:2`（對齊「此效果持續2回合」）
6. 聯動骰: 方案 (a) 單一 composite 效果；方案 (b) 第二段 `e.rate:1` 且僅在同一次 ownTurn 且共享 hitFlags；方案 (c) block 段成功後 `alsoApply:rigorous`——第二棒選風險最低者
7. **刪** times:5 開戰常駐

**grep 證據**:
- `when.from/until` + everyRound: 多處 command
- `block` + `rigorous` + pushBlock 嚴密累積: Unit.pushBlock / rigorous
- `roundExpireAt`: pushBlock ~L1868+
- `_todo` 批147 四項自承

**驗收**: R1 無授予；R2–R6 約 50%×統率；每次 +1 層非 +5；R7+ 不再新擲；嚴密約 2 回後不再例外累積（除非再授予）。

### B 項
- 「抵禦持續時間延長8回合」精確語意（expireAt vs dur 刷新）可 wiki；不阻塞 A1 骨架。
- 嚴密是否另有吸收池：本文未載，**不開**。

---

## 統計

| 分類 | 筆數 | 戰法 |
|---|---|---|
| **C 清**（無強制工單） | 5 | 舌戰群儒、藤甲兵、虎侯、虎衛軍、虎踞鷹揚 |
| **A 建為主** | 7 | 臨機制勝、萬軍奪帥、蕙質蘭心、裸衣血戰、西涼鐵騎、解煩衛、赴湯蹈火 |
| **B 錨為主** | 3 | **臻於至善**、**蓄勢待發**、象兵（蠻族資料；核心 defer **C**） |
| pool 標註滯後需清 | 多 | 舌戰/藤甲/虎侯/虎衛/虎踞 等 todo 空轉；萬軍 est 可摘 |

（15=5C+7A+3B。象兵核心機制 C、僅蠻族段 B，統計歸 B 欄「有錨缺口」以便 wiki 清單收錄。）

### 高優先動刀序（建議第二棒）

1. **臨機制勝** — rate0.55 回填（零引擎）+ 已中毒 either 三態（既有原語）
2. **萬軍奪帥** — destroyEquip 一行資料
3. **赴湯蹈火** — 結構性過強，純拼裝為主
4. **裸衣血戰** — noActive 自我限制（新原語或 undispellable silence）
5. **解煩衛** — coefSpeedFactor 接線
6. **西涼鐵騎** — scaleIfLeaderIs
7. **蕙質蘭心** — 4 層閾值橋
8. **臻於至善 / 蓄勢待發** — 等 B 錨；象兵蠻族等資料標籤

---

## 新原語 / 引擎擴充彙總（本 chunk 需求）

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| rate 回填 0.55 + 保留 cd | 臨機制勝 | **資料** | 禁 EV 與真 cd 雙重 |
| `ifTargetHas`+`either` 三態第二份 dot | 臨機制勝 | **既有拼裝** | _todo stale |
| `destroyEquip` 接線 | 萬軍奪帥 | **既有未接** | 決水 precedent |
| stepMitig hits→一次性 effects 橋 | 蕙質蘭心 | **需新/擴** | 閾值 4 層 |
| `noActive`（或 undispellable self silence） | 裸衣血戰 | **需新或拼** | 對稱 noBasicAttack |
| `scaleIfLeaderIs` 覆寫 scale | 西涼鐵騎 | **需新** | 非 topup 相加 |
| `coefSpeedFactor` / speed 傷害加成 | 解煩衛 | **需新** | fireChargeOnce |
| everyRound+when.from/until+rateScale+block×1+rigorous dur2+聯動骰 | 赴湯蹈火 | **多半既有** | 聯動骰需小心 |
| block `durRounds`→roundExpireAt | 赴湯蹈火 | **半既有** | pushBlock 已有 roundExpireAt |
| 蠻族 tag + reducePct 動態 | 象兵 | **B 資料** | 禁群=蠻族 |
| 魅力 mods 通道 | 臻於至善 | **B+引擎** | 等數字 |
| 條件二次翻倍 buff | 臻於至善 | **B+引擎** | 等回合/機率 |

**chunk6 新原語本棒未消費**: cancelActiveCast / activeWindow / subRoleSwapped / allyLock / recipientSel:selfAndAlly / decay critUp+rateup / mitig activeOnly+chargeOnly。

**chunk5 新原語本棒首次點名消費**: `destroyEquip`（萬軍）。

---

## B 錨 wiki/截圖查證名單

| 戰法 | 查什麼 | 優先 | 備註 |
|---|---|---|---|
| **臻於至善** | 四維%/翻倍回合與機率/魅力數值；完整卡面 | **P0** | 本文殘缺不可填 |
| **蓄勢待發** | 自損輸出%、屬性提升明細、規避率與人數 | **P0** | 事件戰法摘要本文 |
| **象兵** | 蠻族武將清單；reduce 是否含主將本人 | **P1** | 有標籤前不開工單 |
| 赴湯蹈火 | 「抵禦延長8回合」expire 語意 | P2 | 不阻塞骨架 |
| 解煩衛 | 速度×40% 公式（/100 vs 曲線） | P2 | |
| 臨機制勝 | 第二份三態是否疊加中毒 | P2 | |
| 西涼鐵騎 | 馬騰時 scale 是否保底 25% | P2 | |

**不查（曲線族豁免）**: 舌戰 scaleDiv 335vs384.6、蕙質 mitig 350vs375、西涼/解煩 scale 除數。

**疑 wiki 過時觀察**（供查證，非直接判錯）:
- 臻於至善、蓄勢待發 effectText 長度/資訊密度異常低，與 S 級戰法常見完整數值體例不符。
- 裸衣血戰本文含「更新/原始」雙版本；實作對齊 2020-06-03 更新版合理。

---

## 第二棒注意（自 chunk5–6 否決複盤）

1. **先 grep 再提工單**：虎衛「每回合最多1次」、虎侯雙事件——已覆蓋勿重開。
2. **權威檔**: 只改 `docs/data/tactics_parsed.json` + 雙引擎；勿信根目錄 parsed。
3. **臨機制勝** 已有 `cd:1` 時 **禁止**保留 0.35 EV rate。
4. **象兵蠻族 / 聚石黃巾** 同款：**無資料維度 = B，不硬建**。
5. **赴湯** block+rigorous 必須同骰；參 `_todo` 風險評估。
6. **臻於/蓄勢** 無錨禁止填數；可先不動或只標查證。
7. **截圖>wiki**：本批無新截圖；殘缺本文走 B 查證流。

---

*本檔為 pass1 唯讀解剖產出；不修改任何專案原始碼或資料檔。*
