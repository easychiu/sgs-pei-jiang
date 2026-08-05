# 禁近似戰役 · 批164 chunk6 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk6_pass1.md`)涵蓋的15筆戰法(pool第76-90筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **插隊工單(user 2026-08-05, 統籌轉交)**:
  1. 胡笳餘音(data/tactics.json有條目)user遊戲截圖到貨, 截圖優先於過時wiki本文, 依截圖精確重建。
  2. 胡笳十八拍(蔡文姬自帶, parsed-only無本文)user終裁「自帶就是胡笳餘音, 十八拍除名合併」——
     整條目自`docs/data/tactics_parsed.json`移除(比照萬軍奪帥/鷹視除名前例), `docs/data/generals.json`
     蔡文姬`tactic`欄位已由統籌改為「胡笳餘音」(本批未動generals檔), 本批負責清查全庫殘留引用+
     端到端冒煙驗證。

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 76 | 眾志成城 | C清(曲線族) | **維持C** | 驗證無`_todo`/`_est`殘留(曲線常數豁免) |
| 77 | 神機妙算 | A建×1(P0) | **落地** | 新原語`cancelActiveCast`取代silence近似 |
| 78 | 神機莫測 | A建×2 | **落地** | 175%傷害段移入effects[]相序修正+`ifTargetHasNot`全體遍歷 |
| 79 | 神火計 | A建×1 | **落地** | `eh.scaleCompare`真接線 |
| 80 | 移花接木 | A建×1 | **落地** | 新原語`k:"activeWindow"`+`e.requireActiveWindow`啟動窗 |
| 81 | 符命自立 | A建×2 | **落地** | decay擴充`critUp`/`rateup`雙通道取代舊版誤掛amp |
| 82 | 箕形陣 | A建×1 | **落地**(純引擎, 資料零改動) | 新原語`Unit.subRoleSwapped`隨機互換sub1/sub2 |
| 83 | 結盟 | A建×3 | **A1落地, A2否決(維持_todo)** | allyLock異性鎖定落地; buff鏡像因架構成本不對稱否決 |
| 84 | 絕地反擊 | C清 | **維持C** | 驗證無殘留 |
| 85 | 經天緯地 | C清 | **維持C** | 驗證無殘留 |
| 86 | 義心昭烈 | A建×2 | **落地** | 3處數值對齊本文+mitig補`activeOnly` |
| 87 | 義膽雄心 | A建×1 | **落地** | 奇數段移入extraHits+偶數段補`sameTargets` |
| 88 | 聚石成金 | A建×1+B錨 | **A1落地, A2否決(維持_todo)** | mitig拆`activeOnly`+`chargeOnly`; 黃巾細分類資料缺口不可安全建模 |
| 89 | 肉身鐵壁 | C清 | **維持C** | 驗證無殘留 |
| 90 | 胡笳十八拍 | B錨(P0) | **除名合併**(user終裁) | 查證仍無數字, user裁定「自帶=胡笳餘音」, 整條目移除 |
| 插隊 | 胡笳餘音 | (非chunk6原範圍) | **B錨落地** | user遊戲截圖到貨, 補回50%機率amp段+`recipientSel`泛化 |

**pool.json**: 沿用chunk1-5慣例不寫回(唯讀快照)。

---

## A建落地(10筆戰法, 共11個子工單 + 1筆插隊)

### 1. 神機妙算(A1, P0)

原文「令其發動失敗並對其造成謀略傷害」——舊版`silence(1回合)`是事後近似(表達「未來1回合不能再發動」, 與「這一次發動失敗」的瞬間阻斷語意不同)。

**落地**: 新原語頂層`t.cancelActiveCast:true`。`activeFiredFor()`/`active_fired_for()`於t.rate(35%)判定成功後標記`u._castCancelled`/`u._cast_cancelled = true`, fight()主迴圈於`activeFired(u)`廣播後、真正呼叫`fireTacticExec()`/`_fire_tactic_exec()`執行coef/effects/extraHits之前讀取此旗標, 讀到則整段跳過(該次主動戰法視為完全未結算任何傷害/效果), 讀取後立即歸位false。cd/stack計數已在`activeFired(u)`呼叫前定案, 不因後來被攔截而撤銷(語意上是「這一手嘗試被打斷」, 非「這一手從未存在過」)。effects[0]的silence已移除。

**已知殘留**: `activeFired`事件廣播粒度仍是「敵軍成功發動後」而非「嘗試發動的擲骰瞬間」(若敵軍該回合根本沒有主動戰法進入rate擲骰, 不會有activeFired事件可監聽)——但相較舊EV折算, 現在至少精確對應「敵軍真的在打主動戰法」的因果關係且真正取消整段結算, 屬方向性精確化。

### 2. 神機莫測(A1+A2)

**A1(相序修正)**: 原文「使敵軍單體混亂...對自身外的敵我全體依次進行判定...若目標已混亂(敵軍),造成謀略傷害」——舊版175%傷害段掛在`extraHits`, 但`fireExtraHits()`固定在`applyEffects(effects[])`**之前**執行, 導致175%檢查的是「進入本次施放前」的混亂狀態, 主目標(effects[0]剛施加的必中混亂)因果上晚於extraHits結算, 從未吃到當次175%(除非上回合已殘留混亂)。**落地**: 175%傷害段移入`effects[]`並置於主chaos之後、35%機率chaos嘗試段之前(改用`k:"dot"` + `ifTargetHas:"chaos"` + `dur:1`即時單次結算, 對稱絕地反擊/義膽雄心既有precedent), extraHits陣列已移除。

**A2(全體遍歷)**: 兩段35%機率chaos嘗試(敵/友各一)補`ifTargetHasNot:"chaos"`(既有原語, filter-then-pick, 見`gatePool`), 精確表達「若目標未混亂」前提, 排除已混亂目標佔用候選名額。

### 3. 神火計(A1)

原文「若目標有灼燒狀態則對其造成謀略傷害34%, 並基於雙方智力差額外提高」——`scaleCompareOf()`函式早已存在(神機妙算已用), 但`fireExtraHits()`從未讀取`eh.scaleCompare`。**落地**: `fireExtraHits`/`fire_extra_hits`新增消費`eh.scaleCompare`(掛在eh層級而非t層級, 避免誤放大主段68%), 資料`extraHits[0]`補`scaleCompare:{stat:"intel",div:350}`。

### 4. 移花接木(A1)

原文「發動機率為50%」——舊版轉移段(`heal`+`ofDamage`+`on:"healed"`)每次敵方受治療事件各自獨立擲`t.rate=0.5`, 與「整個戰法一次性啟動」的per-round語意不符。**新原語`k:"activeWindow"`**: ACTIVE本次成功發動(50%機率判定通過)時, 隨非反應式effects[]派發一併觸發, 設定`u.activeWindowDur`/`u.active_window_dur = 1`。轉移段補`e.requireActiveWindow:true`, `healedFor()`/`healed_for()`新增消費: 只在`holder.activeWindowDur>0`時才放行(不再吃evRate擲骰), 窗外0%轉移、窗內100%轉移。`Unit.activeWindowDur`剩餘回合數逐回合遞減(`decayDurations()`/`decay_durations()`)。

### 5. 符命自立(A1+A2)

原文「戰鬥前2回合中任一回合...玉璽: 提高50%→100%會心/奇謀機率...每回合逐漸降低...主將時提高主動戰法發動機率12.5%→25%(準備戰法35%)...每回合逐漸降低」——舊版`decay`預設`target:["amp"]`把「提高會心/奇謀機率」誤表達成必中的輸出增傷(機制錯位); 兩段`rateup`常駐99回合無遞減。**落地**: `decay`擴充支援`decayTarget`含`"critUp"`/`"rateup"`兩個新通道(對稱批161既有`"mitig"`通道擴充手法)。`critUpV0:1.0`(不分dmgType, 會心/奇謀共用同一份數值與同一條8回合線性歸零曲線, 見`addbonus()`新增分支)。`rateupV0:0.25`/`rateupPrepV0:0.35`(依`t.prep`決定讀哪一個, 見`addbonusFor()`/`addbonus_for()`新增分支)。leader-only限定在`k=="decay"`施放端依`isLeaderCtx(caster,allies)`/`is_leader_ctx`判斷(非主將時兩欄位為`undefined`/`None`), **不**對整個decay效果掛`e.ifLeader`(會連坐擋掉本應對全員生效的critUp部分)。資料層兩段獨立`rateup`效果+舊`v0:1`已合併為單一`decay`效果。

### 6. 箕形陣(A1, 純引擎)

原文「使我軍隨機副將受到兵刃傷害降低...另一名副將受到謀略傷害降低」——舊版`who:"sub1"`/`who:"sub2"`固定index1/2, 非隨機分派。**落地**: 新原語`Unit.subRoleSwapped`/`sub_role_swapped`(隊伍級開場一次性硬幣, 全隊成員同值)。`fight()`建構隊伍A/B後, 若隊伍持有箕形陣, 擲一次`rnd()<0.5`決定該隊`subRoleSwapped`, 供`who=="sub1"`/`"sub2"`解析時互換index1/2。**資料層零改動**(who:"sub1"/"sub2"欄位本身不變, 語意已由引擎端隨機化)。

### 7. 結盟(A1落地, A2否決)

**A1(異性選標+跨回合鎖定+事件源過濾)落地**: 新原語`k:"allyLock"`——ACTIVE本次成功發動時, 從隊伍中隨機挑1名性別與自身相異、存活的友軍鎖定`u.allyLock`持續2回合(`generals.json`已有完整`gender`欄位, 172男/21女, 本批查證確認非資料缺口, 沿用既有`e.victimGender`/`e.ifGender`同款gmap中英別名正規化)。治療鏡像段補`e.requireAllyLock:true`——`healedFor()`/`healed_for()`只在`hurt`恰好是`holder.allyLock`時才放行, 取代舊版`who:"otherAlly"`監聽「隊中任一其他人」的過寬近似。

**A2(功能性增益狀態鏡像)第二棒複核後否決, 維持`_todo`**: 真正卡住的技術原因——`buffedFor()`/`buffed_for()`目前是「每個施加buff的k handler各自呼叫」的分散式架構(全庫約15+處呼叫點, 各自傳入`buffKind`字串標籤+`extendFn`「如何延長這個buff」閉包), 沒有單一「捕捉完整效果快照(k/val/dur/scale/…)供第三方原樣複製」的統一管道; 結盟需要的是後者。若要支援必須逐一retrofit全部`buffedFor()`呼叫點附加快照payload, 影響面遠超本戰法, 風險/工作量不對稱, 判斷非本chunk範圍可安全完成, 建議另立專批處理(對稱chunk5潛龍陣A2「主將效果」定義缺口的同款謹慎作法)。

### 8. 義心昭烈(A1+A2)

原文本文(`data/tactics.json`)vs資料三處數值漂移: `when.hpBelow`(0.4→**0.8**)、`teamDamageSplit.dur`(1→**2**)、`mitig.val`(0.14→**0.20**)——皆對應已被覆蓋的舊版本文殘留值, 非現行本文。**A2**: mitig補`activeOnly:true`(mitig擴充支援`activeOnly`, 見下方引擎擴充)——精確表達「使其受到的**主動戰法**傷害降低」, 取代舊版無此限定、全來源傷害(含普攻)都減傷的過寬近似。

### 9. 義膽雄心(A1)

原文「奇數回合...造成92%→184%兵刃傷害**並**降低武力32→64點」——舊版奇數段(武力debuff)透過`applyOwnTurnEffects()`/`apply_own_turn_effects()`「ownTurn everyRound」通道結算, 與主coef段(`fight()`主迴圈「每回合固定擲骰」dispatch)是**完全獨立**的兩次`applyEffects()`呼叫, 各自獨立`pickTargets`, 可能命中3人隊中不同的敵人(約2/3機率不同人)。**落地**: 奇數段移入`extraHits`(`k:"stat"`, 移除`e.n`/`e.everyRound`/`e.when`, 節奏改由頂層`t.when.parity:"odd"`天然涵蓋)——`fireExtraHits()`在主coef段`_mainHitTgt`確立**之後**才執行, 且`eh`未帶`eh.who`時預設`cnt<=1`沿用ambient tgt, 移入後天然綁定同一目標。偶數段(智力debuff)補`e.sameTargets:true`, 沿用dot段(`effects[0]`, `hasEN`)已寫入的`opt.mainHitTgts`(兩效果在同一次`applyOwnTurnEffects`呼叫內依序處理)。

### 10. 聚石成金(A1落地, A2否決)

**A1落地**: 原文「主動以及突擊戰法傷害降低12%→24%」——單一效果不可同時掛`activeOnly`+`chargeOnly`(兩旗標各自要求`isActive===true`/`isCharge===true`, 而單次傷害的`isActive`/`isCharge`互斥, 同掛會使該效果永遠不觸發)。拆為兩段並存(各自0.24, 分別限定主動/突擊來源), 取代舊版裸mitig全來源(含普攻)都減傷的過寬近似。

**A2(黃巾條件式scale)第二棒複核後否決, 維持`_todo`**: 查證`docs/data/generals.json`確認`faction`欄位僅吳/群/蜀/魏四值, 黃巾(及南蠻等)武將全數併入「群」陣營, 資料模型缺乏黃巾細分類標籤(與南蠻渠魁同根因限制)。即使補條件式scale原語仍無法安全篩出「黃巾武將」子集(群陣營同時含黃巾/南蠻/其餘無明確歸屬武將)——屬資料模型缺口而非引擎缺口, 禁近似令下不可用「群=黃巾」的錯誤子集頂替。

### 11. 胡笳餘音(插隊, user遊戲截圖到貨)

截圖全文:「治療我軍群體(2人, 治療率61%→122%, 受智力影響)並有50%機率使自身及友軍單體造成傷害提高13%→26%(受智力影響), 受到傷害降低13%→26%(受智力影響), 獨立判定, 持續2回合」+ 主動/S/發動率50%。

`data/tactics.json`現行本文為**舊版**, 完全缺「50%機率」與「造成傷害提高」兩要素(只有「受到傷害降低」半句且誤為恆定生效)。user裁決「截圖優先於過時wiki本文」。

**新增amp段**(補回截圖揭露而本文缺失的子句): `{k:"amp", recipientSel:"selfAndAlly", val:0.26, dur:2, scale:"intel", rate:0.5}`。

**mitig段訂正**: 補`rate:0.5`(舊版誤為恆定生效)+ 改`recipientSel:"selfAndAlly"`(取代舊版`e.n:2`, 舊版兩人皆隨機不保證含caster自己)。

**新原語`e.recipientSel:"selfAndAlly"`泛化**: 既有原語(批97, 原僅`k=="stealStat"`自己的targeting早退路徑消費, 顧盼生姙precedent)——本批泛化至`applyEffects`/`apply_effects`通用dests解析鏈最前面, 供amp/mitig等其餘k類型的「自身[必定]及友軍單體[另1名隨機]」definite+indefinite雙受益者措辭使用。與`stealStat`自己的版本各自獨立實作(不共用程式碼), 但語意/選標邏輯完全一致。

---

## 胡笳十八拍除名裁決(user終裁2026-08-05)

**背景**: pass1標記為B錨P0(蔡文姬自帶, `parsed-only`無`data/tactics.json`本文條目, 三處`_est`)。agy 2026-08-05查證`wikiwiki.jp/shinsen-wiki/`(日版wiki)結果: 蔡琰(蔡文姬)個人頁僅列出「胡笳十八拍」戰法名稱(作為繼承戰法「昏迷乱擾」的來源武將), 網站內**無**該戰法或蔡琰固有戰法的詳細效果全文/數值頁面(見`scratchpad/_deapprox_anchor_wiki6_raw.txt`)。

**統籌插隊補充**: 同批查證的「胡笳餘音」(user遊戲截圖到貨, 見上方落地11)與「胡笳十八拍」顯然同族(皆蔡文姬相關持續治療+雙向修正效果), 統籌去函user後**終裁**:「自帶就是胡笳餘音, 十八拍除名合併」。

**落地**:
1. `docs/data/tactics_parsed.json`整條目移除(比照萬軍奪帥/鷹視除名前例)。
2. `docs/data/generals.json`蔡文姬`tactic`欄位已由統籌改為「胡笳餘音」(本批**未動**generals檔, 統籌已完成)。
3. 全庫grep確認除名後零殘留引用: `docs/engine.js`/`sgz.py`(僅歷史批次註解提及, 非活躍程式碼引用)/`lint_tactics.py`/`docs/*.js`皆已核對乾淨。`docs/data/tactic_corrections.json`(evidence歸檔, 非活躍消費路徑)與`data/generals_backup*.json`/`data/tactics_backup.json`(歷史快照)刻意**不動**(archival性質, 非live資料)。
4. 端到端冒煙驗證: 蔡文姬(主將格, 自帶新胡笳餘音)完整跑一場`fight()`未拋例外(斷言#527/JS smoke #527)。

---

## C清4筆結果

眾志成城、絕地反擊、經天緯地、肉身鐵壁——逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無`_todo`/`_est`殘留, pass1判定屬實(pool.json標記滯後, 非code缺陷, 本批不動code)。

---

## 新原語/引擎擴充彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `t.cancelActiveCast` + `u._castCancelled` | 神機妙算 | **新原語** | 「發動失敗」真取消, 取代silence事後近似 |
| effects[]相序調整(175%dmg移入effects[], 排main chaos之後) | 神機莫測 | **資料重構** | 修正因果順序 |
| `eh.scaleCompare`(fireExtraHits消費) | 神火計 | **半既有** | 函式已存在, extraHits端補接線 |
| `k:"activeWindow"` + `e.requireActiveWindow` + `u.activeWindowDur` | 移花接木 | **新原語×3** | per-round啟動窗取代per-event近似 |
| `decay.decayTarget`擴充支援`"critUp"`/`"rateup"` + `critUpV0`/`rateupV0`/`rateupPrepV0` | 符命自立 | **新原語×3** | decay通道泛化(對稱批161既有mitig擴充手法) |
| `Unit.subRoleSwapped` + fight()隊伍後處理段 | 箕形陣 | **新原語** | 隊伍級50/50硬幣互換sub1/sub2 |
| `k:"allyLock"` + `e.requireAllyLock` + `u.allyLock`/`allyLockDur` | 結盟 | **新原語×3** | 異性鎖定+事件源過濾 |
| `mitig`擴充支援`activeOnly`/`chargeOnly`(原僅`k=="amp"`) | 義心昭烈、聚石成金 | **既有原語泛化** | `addbonus()`/`damage()`新增mitig分支消費 |
| extraHits承載義膽雄心奇數段(`k:"stat"`) + `e.sameTargets`(偶數段) | 義膽雄心 | **既有原語重組** | 目標綁定精確化 |
| `e.recipientSel:"selfAndAlly"`泛化(原僅`k=="stealStat"`) | 胡笳餘音 | **既有原語泛化** | 通用dests解析鏈最前面消費 |

**chunk5新原語本chunk未消費**: `hitCoefs`/`multPerBuffType`/`coefPerBuffType`/`destroyEquip`/`mostDebuffs`/`elseHeal`/`treatAsLeaderForEffects`(本15筆無逐hit遞增coef/功能性狀態計數/破壞裝備/弱體選標/潛龍副將主將效果同構)。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#516-527**(12組, 對應10筆A建戰法+2筆插隊), 詳見`sgz.py`對應區塊。核心驗證手法:
- 義心昭烈/聚石成金: 直接`addbonus()`呼叫驗證`activeOnly`/`chargeOnly`過濾(不經`damage()`隨機帶, 確定性)。
- 神火計: `fire_extra_hits()`直接呼叫比較有/無`scaleCompare`兩版本傷害差異。
- 神機妙算: 端到端`fight()`(rate強制1.0確定性攔截), 驗證敵方marker戰法(+999武力)未落地。
- 神機莫測: `apply_effects()`直接呼叫驗證dot額度(`u.dots[0][0]`, 因`k=="dot"`只是純函式計算掉血額存入`u.dots`, 實際troop扣減延後至`dot_settle()`, 非同步——本批debug過程踩坑後修正測試方法論, 已於程式碼註解記錄)+ `ifTargetHasNot`排除已混亂目標(用`dur=1`可被覆蓋成`2`的差異偵測, 而非依賴狀態設定器的max/overwrite語意假設)。
- 義膽雄心: `fire_extra_hits()`直接呼叫(奇數段)+ `apply_effects(...,own_turn=True)`(偶數段, 因`everyRound`效果只在`own_turn=True`通道派發, 非預設路徑)。
- 移花接木/結盟: `healed_for()`直接呼叫(**注意**: 簽名`(hurt, caster_unused, actual, allies, enemies)`——`allies`需為`hurt`自己的隊伍、`enemies`為`hurt`的敵隊, 方向與直覺相反, 本批debug踩坑後於程式碼註解詳細記錄; 亦需`troop`/`wounded`同步調整才能觀察到heal效果, 因heal結算clamp讀`hurt.wounded`傷兵池)。
- 箕形陣: 60次試驗端到端`fight()`統計驗證(sgz.py, 因有`expose`測試鉤子)+ JS側改用直接`applyEffects()`呼叫驗證`subRoleSwapped=true/false`兩態下`who:"sub1"/"sub2"`解析邏輯本身互換正確(因engine.js無`expose`, 對稱chunk5 #511既有揭露的雙引擎測試手法不對稱)。
- 符命自立: 直接`addbonus()`/`addbonus_for()`呼叫驗證R1滿值/leader-only/R8遞減至0三態。
- 胡笳餘音: `apply_effects()`直接呼叫驗證`recipientSel`必含caster+恰好2人。
- 胡笳十八拍除名: 端到端`fight()`冒煙(蔡文姬主將格)。

**JS smoke對稱**: `scratchpad/_b164_smoke_js.js`(50項check, 全綠), 手法對稱sgz.py惟#519/#524因engine.js無`expose`測試鉤子改用TRACE log文字解析/直接單元級呼叫驗證消費端邏輯(不驗證fight()內部硬幣擲骰本身), 對稱chunk5 #511既有揭露的雙引擎測試手法不對稱慣例。

既有回歸套件重跑確認零回歸: `_b163_smoke_js.js`(29/29)、`_b162_smoke_js.js`(37/37)、`_b161_smoke_js.js`(39/39)、`_b159_smoke_js.js`(49/49)、`_b160_c2_smoke_js.js`(25/25)。

**連帶修復的既有測試(架構重構導致的必要更新, 非新增缺陷)**:
- `sgz.py` demo() #102(義膽雄心舊測試): 舊測試假設奇數段仍在`effects[]`透過`own_turn`通道結算, 本批A1落地後該假設不再成立(奇數段移入extraHits), 已改寫為驗證「own_turn通道於奇數回合應完全no-op」+ 保留偶數段既有驗證。
- `sgz.py` demo() #191(義膽雄心scaleIfLeader測試): 改讀`extraHits`而非`effects[]`取得force debuff效果物件。
- `sgz.py` demo() #274(義心昭烈舊測試): hpBelow斷言由0.4更新為0.8, teamDamageSplit dur由1更新為2(對齊A1數值訂正), mitig讀取補傳`is_active=True`(對齊A2新增的activeOnly過濾)。
- `sgz.py` demo() #361(符命自立舊測試): 舊測試假設兩段獨立`rateup`+`e.ifLeader`, 本批A2重建為`decay`擴充通道後已無此結構, 改為驗證`addbonus_for("rateup",...)`的leader-only行為(功能等價, 手法更新)。
- `sgz.py` demo() #306b(擊其惰歸金絲雀自驗, 批71既有防線): 發現team_b預設3x諸葛亮(自帶神機妙算)與本批A1(cancelActiveCast真攔截)產生非預期confound——批164前神機妙算的silence近似不影響當次coef結算, 本批修好後35%機率真攔截張飛的擊其惰歸ACTIVE施放, 使#306b原本仰賴的「每回合必定能觀察到幽靈coef」確定性前提被打破。已於`_b71_spy_fight()`輔助函式內補「本次spy fight期間暫時歸零神機妙算rate」的隔離處理(finally還原), 使#306b繼續聚焦驗證其本來意圖(hit()間諜機制本身是否仍能偵測幽靈簽名), 不受神機妙算修好後的正確新行為干擾。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b164_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗(含R20漂移偵測全綠) | `scratchpad/_b164_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#516-527) | exit 0, 全數通過 | `scratchpad/_b164_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過(未修改, 無需gate同步; grep確認未引用任何本批新欄位) | — |
| `node --check docs/app.js` | 通過 | — |
| `python -m py_compile sgz.py lint_tactics.py` | 通過 | — |
| `python -c "json.load(...)"`(tactics_parsed.json) | 通過 | — |
| `node scratchpad/_b164_smoke_js.js` | ok=50 fail=0 | `scratchpad/_b164_smoke_js_out.txt` |
| 既有回歸套件(163/162/161/159/160c2) | 29/29, 37/37, 39/39, 49/49, 25/25 全綠 | — |

**lint踩坑記錄(供未來同類工作參考)**: 落地過程曾暫時引入R22(神火計, 因整段替換頂層`_todo`時誤刪了舊版已滿足R22豁免的「R22覆核」揭露段落, 而非新增真缺口)與R32/R9(多筆新欄位未登記進`PER_SHAPE_TOP_FIELDS`/`PER_KIND_FIELDS`/`ENGINE_CAPABILITY_ALIASES`/`CAPABILITY_INVENTORY_IGNORE`)三類lint違規, 已全數修復並確認為「資料/註冊表缺口」而非「機制缺口」——修復`_todo`時**append而非replace**既有揭露段落是本批得到的教訓, 已在ledger中記錄供未來批次留意。

---

## 已知殘留(誠實揭露, 非本批可解)

1. **結盟A2「功能性增益狀態」鏡像**: `buffedFor()`/`buffed_for()`分散式架構(15+處呼叫點各自傳`buffKind`+`extendFn`), 缺統一「捕捉完整效果快照供第三方複製」管道, 需另立專批評估retrofit全部呼叫點的影響面。
2. **聚石成金A2黃巾條件式scale**: `generals.json`缺黃巾/南蠻等陣營細分類標籤(faction僅吳/群/蜀/魏四值), 資料模型缺口非引擎缺口, 待未來擴充陣營細分類。
3. **神機妙算activeFired事件粒度**: 廣播時點是「敵軍成功發動後」而非「嘗試發動的擲骰瞬間」——若敵軍該回合根本沒有主動戰法進入rate擲骰, 不會有事件可監聽。已是方向性精確化(相較舊EV折算), 但非100%貼合「嘗試發動時」字面。
4. **符命自立「戰鬥前2回合中任一回合獲得玉璽」**: 是開場即有(現行接線)vs R1-2內觸發一次的字面差異, 無wiki/戰報可裁, 開場decay8為合理預設, 待user戰報樣本才能翻案(B可選, 不阻塞A1/A2主幹, pass1已定調不阻塞)。
5. **胡笳十八拍**: 已除名合併入胡笳餘音(user終裁), 不再是殘留缺口。
