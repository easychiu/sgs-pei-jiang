# 禁近似戰役 · 批165 chunk7 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk7_pass1.md`)涵蓋的15筆戰法(pool第91-105筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **插隊工單(統籌轉交, agy 2026-08-05查證wiki到貨, 統籌已審)**:
  1. 臻於至善(日版名「至善極地」, 王異頁) — 五維(含魅力)+18→36點/每回合18%→36%機率(各維獨立判定,
     受相應屬性影響)使該屬性上升效果翻倍(1回合)。
  2. 蓄勢待發(日版名「伏機即動」, 事件戰法219年2月【定軍討淵】) — 自身+10%→20%智力與統率,
     獲先攻但無法造成傷害; 每回合17.5%→35%機率(受智力)給我軍1~2名10%→20%迴避(受智力)。

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 91 | 臨機制勝 | A建×2(rate回填+randomStatusDot) | **落地** | rate 0.35→0.55(禁EV雙重懲罰)+新原語randomStatusDot(已中毒隨機三態) |
| 92 | 臻於至善 | B錨(P0) | **B錨落地** | wiki到貨全文重建: 五維flat add含魅力+新原語statDoubleChance |
| 93 | 舌戰群儒 | C清(曲線族) | **維持C** | scaleDiv曲線族未定, 沿用預設, 豁免 |
| 94 | 萬軍奪帥 | A建×1(destroyEquip接線) | **落地** | 純資料, 接線既有destroyEquip原語(批163) |
| 95 | 蓄勢待發 | B錨(P0) | **B錨落地** | wiki到貨全文重建: 自身智統+dodge重建+amp(-1)虛弱 |
| 96 | 蕙質蘭心 | A建×1(閾值觸發) | **落地** | 新hookKind statBuffOnHits橋接stepMitig疊層計數器 |
| 97 | 藤甲兵 | C清 | **維持C** | 驗證無殘留 |
| 98 | 虎侯 | C清 | **維持C** | 驗證無殘留 |
| 99 | 虎衛軍 | C清 | **維持C** | 驗證無殘留 |
| 100 | 虎踞鷹揚 | C清 | **維持C** | 驗證無殘留 |
| 101 | 裸衣血戰 | A建×1(noActive) | **落地** | 新原語noActive(對稱noBasicAttack) |
| 102 | 西涼鐵騎 | A建×1(scaleIfLeaderIs) | **落地** | 新原語scaleIfLeaderIs(條件式scale覆寫) |
| 103 | 解煩衛 | A建×1(coefSpeedFactor) | **落地** | 新原語coefSpeedFactor(charge主coef速度比例加成) |
| 104 | 象兵 | C(核心)+B(蠻族資料) | **B不開工單** | 蠻族細分類缺口, 對稱聚石黃巾/南蠻渠魁同根因否決 |
| 105 | 赴湯蹈火 | A建×多(結構性重建) | **落地** | block+grantRigorous合一(同一次骰)+expireRounds+回合窗+真機率 |

**pool.json**: 沿用chunk1-6慣例不寫回(唯讀快照)。

---

## A建落地(7筆戰法, 共7個新/擴充原語)

### 1. 臨機制勝(A1+A2)

**A1**: 原文「1回合冷卻」+`activationRate:0.55`——舊版rate停在EV折算值0.35, 與批52已上真cd:1形成雙重懲罰(EV rate+真cd同時掛)。訂正: rate回填0.55, 保留cd:1, 對齊因利制權同款「真rate+真cd」precedent。

**A2**: 原文「若敵軍已有中毒狀態,則使其隨機獲得灼燒/叛逃/沙暴狀態中的一種」——舊_todo誤稱「引擎無法判斷是否已中毒」(ifTargetHas批16即有, 純未接線)。新原語`k:"randomStatusDot"`: 對dests(who:enemy+n:2+ifTargetHas:"中毒", gatePool filter-then-pick精確解出已中毒候選池)內每個目標**各自獨立**三選一施加dot, 不可用既有`k:"either"`(該原語只操作單一tgt遞迴呼叫, 對n>1群體無法逐一獨立擇一)。效果陣列相序: randomStatusDot排在主中毒段**之前**, 確保讀到「這次中毒尚未套上之前」的舊狀態。叛逃分支`kindByStat:"maxForceIntel"+pierce:true`(比照才辯機捷)。

### 2. 萬軍奪帥(A1)

原文「進入遇襲、破壞、禁療、計窮、繳械狀態,每種狀態獨立判定」——「破壞(禁用裝備)」5態之一, 批163決水潰城已建`k:"destroyEquip"`但本戰法未接線(舊_todo自承)。接線: 同其餘4段選標一致(targetSel:maxSpeed+rate0.45), 五態控制狀態終於全數獨立判定。純資料工單, 零引擎改動。

### 3. 蕙質蘭心(A1)

原文「蘭心首次降至4層時,敵我全體造成的兵刃傷害降低10%→20%」——舊版雙mitig(who:ally/enemy)開戰即常駐, 從未讀stepMitig疊層狀態("首次降至4層"閾值觸發本身仍是常駐近似, 批91/147皆已誠實揭露此殘留)。新hookKind`"statBuffOnHits"`(preDmgHook族新分支, 對稱既有`doubleTrigger`的`afterSteps`讀法precedent): 註冊一個獨立preDmgHook, `afterSteps:3`橋接同holder身上帶`selfAmp:true`的stepMitig(蕙質蘭心自己那款)的`hits`計數器, 首次達門檻時(hit()尾端消費, 對稱doubleTrigger)一次性套用內嵌`effects[]`(敵我雙向mitig), `fired`旗標防重複。舊常駐雙mitig段已移除, 併入橋接段。

### 4. 裸衣血戰(A1)

原文(2020-06-03更新版)首句「戰鬥中無法發動主動戰法」——舊版完全省略(舊_todo自承「引擎無自我施加silence的持久化機制」)。新原語`k:"noActive"`(對稱既有`noBasicAttack`設計): `caster.noActive=true`永久旗標(prep套用一次, 不進adds/mods等dispelUnit()掃描清單, 天然不可被淨化), 消費端於fight()主迴圈`t0.type==="active"`派發前新增`!u.noActive`閘門(兩個active派發分支: prep完成結算/本回合擲骰進入, 皆需擋下), 只跳過主動戰法本身, 指揮/被動/突擊/普攻/反擊不受影響。

### 5. 西涼鐵騎(A1)

原文「若馬騰統領,則提高會心機率受速度影響」——舊_todo詳述「條件式scale覆寫」表達力缺口(既有ifLeaderIs只能表達「base+topup(各自獨立val相加)」的雙態語意, 無法表達「同一base值本身在特定條件下改用縮放版本」)。新欄位`e.scaleIfLeaderIs:{names,scale,scaleDiv}`(掛在critUp效果上): 命中時把原本無條件的裸值`val`改乘`scaleOf(caster,scale)`取代裸值(**覆寫**, 非疊加topup), 未命中維持裸值不縮放。白馬義從「公孫瓚統領受速度影響」同族缺口, 可直接複用此欄位。

### 6. 解煩衛(A1)

原文「並額外受自身速度×40%影響提高傷害」——charge型戰法主coef段(`fireChargeOnce`/`_fire_charge_once`)過去無speed比例加成消費端(_todo判②已grep確認全庫無speedScale/ofSpeed消費)。新頂層欄位`t.coefSpeedFactor:0.4`, 消費: `coef' = coef × (1 + factor×(SCALE(speed)-1))`(採全域SCALE_G「受X影響」既有曲線, factor是這條scale delta的權重, 非scale本身), 僅套用傷害hit()段, 不影響replacesMain治療支路。**已知殘留**: 具體公式係數(0.4權重 vs 官方真實曲線)無戰報錨點佐證, 骨架已真建但精確曲線仍待未來實測, P2揭露。

### 7. 赴湯蹈火(A建×多, 結構性重建)

原文「戰鬥第2→6回合,每回合有25%→50%機率(受統率影響)使我軍群體(2-3人)獲得1次抵禦,並使其進入嚴密狀態(持續期間抵禦可疊加生效,且抵禦持續時間延長8回合),此效果持續2回合」——批147銳化揭露4項結構性不符(回合窗全缺/機率恆1無rateScale/times:5遠超「1次」/n:3固定非2-3人), 舊版=「開戰即無條件贈固定3人各5次永久全額格擋」遠強於本文。逐項訂正, 併入**單一**block效果段(取代舊版block+rigorous兩個獨立effects各自擲骰的雙骰不同步風險, 對稱pass1「(c)block段成功後alsoApply:rigorous, 第二棒選風險最低者」建議):
- `when:{from:2,until:6}`+`everyRound:true` = 回合窗
- `rate:0.5`+`rateScale:"command"` = 每回合真機率(受統率影響)
- `n:2,nMax:3` = 群體2-3人
- `times:1` = 獲得1次抵禦(取代times:5)
- `expireRounds:8`(既有原語, 決水潰城/坐釣鯨鰲同款) = 「抵禦持續時間延長8回合」的限時未消耗作廢語意
- 新欄位`grantRigorous:true`+`grantRigorousDur:2`: block命中(通過同一次共用eRate閘門+dests選標)時就地同步授予rigorous(「此效果持續2回合」), 徹底消除block/rigorous各自獨立擲骰的不同步可能性。

---

## B錨落地(2筆, wiki到貨)

### 8. 臻於至善(wiki: 至善極地)

**wiki引文**: 「戦闘中、自身の武力・知力・統率・速度・魅力が18→36上昇し、毎ターン18%→36%の確率（それぞれの属性に基づき、別々に判定が行われ、相応の属性の影響を受ける）で属性上昇効果が倍増する（1ターン持続）」

**判讀**: 「18→36上昇」不帶%記號, 與同段「毎ターン18%→36%の確率」明確帶%形成對比(同一wiki作者刻意區分單位)——判讀為絕對數值平加(flat add), 非百分比乘算。取代舊版`_est mult:1.16`(誤植為約16%乘算, 幅度與表示法皆與wiki不符, 且原本只有四維無魅力)。

**落地**:
- 五維(含魅力)各`{k:"stat",who:"self",stat:X,add:36,dur:99}`(滿級值, 取右側端點, 對稱全庫慣例)
- 新原語`k:"statDoubleChance"`×5(每維獨立): `who:"self"`早退分支(不進dests迴圈, 對稱either/armNormalFollow), `everyRound:true`+`rate:0.36`+`rateScale:X`(受**該維自身**影響, 對應wiki「相応の属性の影響を受ける」)。命中時用**不同src**(附加`"_dbl_"`尾碼)的第二筆`pushStatAdd`/`push_stat_add`疊加**同量**(flat add族「翻倍」=同量再加一次, 非乘算複利: 36+36=72), 持續1回合。不可與基礎add共用同一個src(同stat+同src會filter-then-push覆蓋掉基礎的99回合常駐平加)。

**魅力引擎泛化(同步完成)**: 舊版`scale_of()`/`stat_compare_ok()`/`self_ally_rank_ok()`/`scale_compare_of()`/`rate_scale_of()`等函式對`charm`特例讀`caster.charm`裸值繞過`eff()`(全庫既有註解「戰鬥中無魅力buff機制, 不經eff()」)——經查`eff(stat)`本身早已泛化支援任意stat鍵(`this[stat]`+statAdds+mods+stack, 對charm完全通用), 只是consumption端從未讀取。本批將上述函式的charm特例分支全數改為走通用`eff("charm")`路徑(engine.js/sgz.py雙引擎, 共7處), 移除孤兒欄位缺口, 使`k:"stat"+stat:"charm"`效果首次真正生效, 且對既有全部資料(從未有任何charm mod)零回歸(無mod時`eff("charm")`恆等於`.charm`裸值)。

### 9. 蓄勢待發(wiki: 伏機即動)

**wiki引文**: 「戦闘中、自身が10%→20%の知力と10%→20%の統率を獲得して先攻状態となるが、ダメージを与えられなくなる。毎ターン17.5%→35%の確率(知力の影響を受ける)で、自軍1~2名に1ターンの間、10%→20%の回避効果(知力の影響を受ける)を付与する。」

**判讀**: 舊版中文摘要本文(`data/tactics.json`)「盾/器械專屬。犧牲自身輸出換取全隊先攻與屬性提升，且每回合機率賦予我軍群體規避狀態」過短/無任何%數字, 被pass1判定「疑wiki過時」。本批查證後**推翻**此初判——舊中文摘要才是失準的過時版本, 日版wiki全文精確得多。

**落地**(全數effects重建, 4項舊`_est`全部移除):
- `{k:"stat",who:"self",stat:"intel",mult:1.2,dur:99}` — 自身智力+20%(滿級, 取代舊版全隊force+10%的錯誤維度/幅度雙重近似)
- `{k:"stat",who:"self",stat:"command",mult:1.2,dur:99}` — 自身統率+20%
- `{k:"first",who:"self",dur:99}` — 自身先攻(wiki明載「自身が...先攻状態となる」, 訂正舊版who:ally的「全隊先攻」誤讀)
- `{k:"amp",who:"self",val:-1,dur:99}` — 自身完全無法造成傷害(wiki「ダメージを与えられなくなる」=歸零, 非折算; 沿用全庫既有「虛弱=amp(self,-1)」慣例, 克敵制勝/威謀靡亢/臨戰先登同款, 取代舊版-10%折算的懸殊低估)
- `{k:"dodge",who:"ally",n:1,nMax:2,prob:0.2,scale:"intel",dur:1,everyRound:true,rate:0.35,rateScale:"intel"}` — 每回合機率(受智力)群體1-2人規避(受智力), 訂正舊版2-3人的人數區間+補齊機率的智力縮放(rateScale)

---

## C清5筆結果

舌戰群儒(scaleDiv曲線族_todo豁免)、藤甲兵、虎侯、虎衛軍、虎踞鷹揚——逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無強制A建缺口殘留, pass1判定屬實, 本批不動code。

---

## 象兵(B, 資料維度缺口, 不開工單)

「若統領為蠻族,部隊每多1名蠻族武將結算的傷害額外降低5%→10%」——`generals.faction`僅魏/蜀/吳/群四值, 無「蠻族」細分類標籤(南蠻/黃巾等群陣營武將無法安全篩選)。對稱chunk6聚石成金A2/南蠻渠魁同根因否決, 維持`_todo`不硬編。

---

## 新原語/引擎擴充彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `k:"randomStatusDot"` + `e.choices` | 臨機制勝 | **新原語** | dests群體各自獨立三選一施加dot, 對稱either但支援n>1 |
| `destroyEquip`接線 | 萬軍奪帥 | **既有未接** | 決水潰城precedent, 純資料 |
| `hookKind:"statBuffOnHits"` + `afterSteps`(既有欄位擴充讀者)+`effects` | 蕙質蘭心 | **新hookKind** | 橋接stepMitig疊層計數器, 對稱doubleTrigger既有afterSteps讀法 |
| `k:"noActive"` | 裸衣血戰 | **新原語** | 對稱noBasicAttack, fight()主迴圈active派發前閘門 |
| `e.scaleIfLeaderIs:{names,scale,scaleDiv}` | 西涼鐵騎 | **新原語** | 條件式scale覆寫(非topup疊加), critUp消費端 |
| `t.coefSpeedFactor` | 解煩衛 | **新原語** | charge主coef速度比例加成, fireChargeOnce消費端 |
| `e.grantRigorous`+`e.grantRigorousDur` | 赴湯蹈火 | **新原語** | block命中時同一次骰同步授予rigorous |
| `e.expireRounds`(既有原語複用) | 赴湯蹈火 | **既有既有** | 決水潰城/坐釣鯨鰲同款「限時未消耗作廢」 |
| `k:"statDoubleChance"` + `e.stat`+`e.baseAdd` | 臻於至善 | **新原語** | who:self早退分支, 命中時第二筆push_stat_add疊加同量 |
| charm併入`eff()`通用讀法(scaleOf/statCompareOk/selfAllyRankOk/scaleCompareOf/rateScaleOf共7處) | 臻於至善 | **既有原語泛化** | 移除孤兒欄位, k:"stat"+stat:"charm"首次真正生效 |
| amp(self,val:-1)虛弱慣例複用 | 蓄勢待發 | **既有既有** | 沿用克敵制勝/威謀靡亢/臨戰先登同款「無法造成傷害」精確歸零 |

**chunk6新原語本chunk未消費**: cancelActiveCast/activeWindow/subRoleSwapped/allyLock/recipientSel:selfAndAlly/decay critUp+rateup通道/mitig activeOnly+chargeOnly(本15筆無對應消費場景)。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#528-534**(7組, 對應7筆A建+2筆B錨中未被既有測試覆蓋的部分), 詳見對應區塊。核心驗證手法:
- 臨機制勝(#528): `apply_effects`直接呼叫比較「乾淨目標」vs「施放前已中毒目標」的dots具名狀態集合差異。
- 裸衣血戰(#529): marker主動戰法(+999武力)+`fight()`端到端, 持有noActive者vs對照組(無noActive)比較是否成功發動(對稱#519 cancelActiveCast手法)。
- 西涼鐵騎(#530): `apply_effects`+`addbonus("critUp",...)`直接比較非馬騰/馬騰統領兩態下的實際數值。
- 解煩衛(#531): `do_normal_attack()`+`hit()`間諜(spy)手法(對稱#406/#417既有precedent), 統一鎖定`speed=100`隔離confound後比較速度100 vs 450兩態coef。
- 赴湯蹈火(#532): `apply_effects(...,own_turn=True)`直接呼叫, 驗證同一次骰下block與rigorous精確命中同一批人+回合窗內外對照。
- 臻於至善(#533): `apply_effects`直接呼叫驗證五維flat add(含魅力)+statDoubleChance命中/未命中(rate=1.0 vs 0.0)兩態對照。
- 端到端(#534): `fight()` 30次同場掛載7筆A建+2筆B錨戰法零崩潰。

**連帶修復的既有測試**(結構性變動導致的必要更新, 非新增缺陷):
- `sgz.py` demo() #111(萬軍奪帥五態拆分): 舊斷言假設5種狀態(不含destroyEquip), 本批補上第6種(destroyEquip)並延伸端到端驗證equip_disabled_dur授予。
- `sgz.py` demo() #328(蓄勢待發舊_est版本假設): 舊「批84對賬警告」watchdog假設batch76年代的4段全隊stat+self負值amp結構, 本批B錨wiki到貨後結構已合法變更(self intel/command mult+amp val:-1+dodge新結構), 舊watchdog改寫為驗證新結構本身(自身智統提升/完全無法造成傷害/自身先攻)。
- `sgz.py` demo() #337e(fight()原始碼字面比對): 因裸衣血戰noActive在active派發判斷式插入`not u.no_active`, 舊字面比對字串不再逐位元相符, 更新比對字串(結構性語意不變)。
- `sgz.py` demo() #367(蕙質蘭心舊版常駐雙mitig假設): 舊斷言驗證effects陣列頂層兩段獨立mitig(who:ally/enemy)常駐生效, 本批A1落地後該假設不再成立(併入statBuffOnHits橋接), 改寫為驗證「首次降至4層」閾值觸發真正生效(未達閾值零加成/達閾值後敵我雙向觸發/第4次不重複套用)。
- `sgz.py` demo() #406/#417(解煩衛既有coefIfLeaderIs/teamMaxSpeed測試): coefSpeedFactor新增後, 測試單位卡面裸速度值會混入coef計算(confound), 統一鎖定`speed=100`(scaleOf基準值, 對稱#456「統一scale:command基準」同款隔離手法)隔離, 不影響原測試意圖(驗證coefIfLeaderIs覆寫邏輯本身)。

**JS smoke對稱**: `scratchpad/_b165_smoke_js.js`(46項check, 全綠), 手法對稱sgz.py惟裸衣血戰(noActive)/解煩衛(coefSpeedFactor)因engine.js無`expose`測試鉤子, 改用TRACE log文字解析(noActive)/`SGZ.scaleOf`直接驗證縮放公式分量(coefSpeedFactor, fireChargeOnce為doNormalAttack內部閉包無法從外部attach spy), 對稱chunk5-6既有揭露的雙引擎測試手法不對稱慣例(#511/#519precedent)。

既有回歸套件重跑確認零回歸: `_b164_smoke_js.js`(50/50)、`_b163_smoke_js.js`(29/29)、`_b162_smoke_js.js`(37/37)、`_b161_smoke_js.js`(39/39)、`_b159_smoke_js.js`(49/49)、`_b160_c2_smoke_js.js`(25/25)。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b165_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗(含R20漂移偵測全綠) | `scratchpad/_b165_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#528-534) | exit 0, 全數通過 | `scratchpad/_b165_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過(未修改, 無需gate同步; grep確認未引用任何本批新欄位) | — |
| `node --check docs/app.js` | 通過 | — |
| `python -m py_compile sgz.py lint_tactics.py` | 通過 | — |
| `python -c "json.load(...)"`(tactics_parsed.json) | 通過 | — |
| `node scratchpad/_b165_smoke_js.js` | ok=46 fail=0 | `scratchpad/_b165_smoke_js_out.txt` |
| 既有回歸套件(164/163/162/161/159/160c2) | 50/50, 29/29, 37/37, 39/39, 49/49, 25/25 全綠 | — |

---

## 已知殘留(誠實揭露, 非本批可解)

1. **解煩衛coefSpeedFactor精確曲線**: 「速度×40%影響提高傷害」的具體公式(本批採全域SCALE_G標準曲線+0.4權重)無官方戰報錨點佐證, 骨架已真建但精確係數待未來實測樣本校準, P2揭露。
2. **象兵蠻族細分類**: `generals.json`缺蠻族/南蠻等陣營細分類標籤(faction僅吳/群/蜀/魏四值), 資料模型缺口非引擎缺口, 待未來擴充陣營細分類(同聚石成金/南蠻渠魁同根因)。
3. **赴湯蹈火「抵禦持續時間延長8回合」精確語意**: 本批用既有`expireRounds`原語(「限時未消耗則作廢」)落地, 若未來wiki/戰報顯示應為「dur刷新」而非「限時作廢」語意, 可再調整, 不阻塞骨架。
4. **臻於至善「18→36」單位判讀**: 判讀為flat add(絕對點數)而非百分比, 依據是wiki原文同段落刻意區分「不帶%的屬性提升」與「帶%的機率」措辭對比, 屬有依據的合理推論而非直接讀出的%數字, 若未來有更精確錨點(如戰報實測數值)可覆核。
