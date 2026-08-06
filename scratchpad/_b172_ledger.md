# 批172台帳: 麾軍結陣(台版新戰法全新收錄)

user截圖裁決(2026-08-06, 全文見scratchpad/_recheck_user_rulings.md「台版新戰法收錄: 麾軍結陣」
節)+補充裁決(同日): S/指揮/發動率100%/目標自己/全兵種。事件戰法, 兌換條件=群陣營五星武將×3
(user評註「門檻很低」)。

本文(Lv10滿級): 「自帶戰法為主動戰法時生效: 戰鬥前4回合, 自身主動戰法發動率提升3.3%→6%
(滿級6%), 若為準備戰法則提升6.6%→12%(滿級12%), 受武力統率之和影響; 戰鬥第5回合行動前,
執行3-6次(執行次數受我軍全體武力與統帥之和影響), 隨機對敵方單體造成兵刃傷害(傷害率108%
滿級, 受我方全體已造成兵刃傷害影響)或治療我軍兵力最低的友軍(治療率108%滿級, 受我方已造成
治療量影響)」。

## data/tactics.json 新增(本批例外授權, 僅此一筆)

source:"EVENT"/kind:"COMMAND"/quality:"S"/effectText=本文全文/exchangeCondition:"群陣營五星
武將×3"/sources:["事件戰法"]/troopLimit全兵種/_note記user評註+「傳承出處(哪些武將可攜帶)未在
截圖中提及」揭露(非「待補」——user已明確裁決兌換條件, 唯獨「哪位武將可掛」屬generals.json配置
範疇, 本批未動generals不越權)。

## 三段機制與新原語

### 段0: nativeGate(自帶戰法類型前提, 新頂層欄位)

「自帶戰法為主動戰法時生效」是整條麾軍結陣的生效前提(持有者自己的native/自帶戰法type,
非隊伍構成——與既有teamGate.leaderTypes軸線不同: leaderTypes查的是「隊伍主將」單一角色,
nativeGate查的是「持有者自己」)。新欄位`nativeGate:{types:["active"]}`, Unit建構時期
(this.tactics/self.tactics過濾階段, 與teamGate同一個`_gate_ok()`函式內)一次性判定:
`nativeTypeOf(rawTactics)`/`native_type_of(_raw_tactics172)`掃描該單位完整(過濾前)戰法清單
找出`native===true`那一條讀其type, 不在`nativeGate.types`清單內則整條麾軍結陣被過濾掉(不進
`this.tactics`, 不進任何後續派發通道)。「準備戰法」屬`type:"active"`的`prep:1`子類, 故只需
檢查`type==="active"`即涵蓋準備與非準備兩種自帶主動戰法, 加成分流見段1。

engine.js: `docs/engine.js` Unit建構式`this.tactics`過濾迴圈新增`nativeGate`分支(緊接teamGate
判定之後, 同一個`.filter()`); 新增`nativeTypeOf()`/`nativeIsPrep()`小工具函式(teamGateOk同段)。
sgz.py: `Unit.__init__`的`_gate_ok(t)`新增`nativeGate`分支; 新增`native_type_of()`/
`native_is_prep()`(team_gate_ok同段)。

### 段1: rateup(前4回合自身主動戰法發動率提升, valIfNativePrep+forcePlusCommand新原語)

`effects[0]`: `k:"rateup", who:"self", val:0.06, valIfNativePrep:0.12, nativeOnly:true,
dur:4, scale:"forcePlusCommand", scaleBase:200, scaleAtPrep:true`。

- **valIfNativePrep**(新原語, k=="rateup"效果專屬欄位): 對稱既有`valLeader`(依「施放者是否
  為隊伍主將」二擇一)命名/消費慣例, 但判斷軸改為「持有者自己native tactic是否為準備戰法
  (prep===1)」, 讀`nativeIsPrep(caster.tactics)`/`native_is_prep(caster.tactics)`。優先序:
  valLeader(若同時存在且caster為主將)>valIfNativePrep>val(預設)。
- **scale:"forcePlusCommand"**(新原語, `rateScaleOf`/`rate_scale_of`同批新增分支): 對稱既有
  `intelPlusCharm`(批115)「雙屬性相加」複合縮放但改force+command, 即
  `1+((force+command)-base)/div`。需搭配`scaleBase:200`(force/command各自100基準之和,
  對稱intelPlusCharm呼叫慣例)一併使用, 否則預設base=100會系統性偏移(雙屬性和基準點應為
  200)。曲線斜率(div)未提供, 沿用預設`RATE_SCALE_DEFAULT_DIV`(≈384.6, 太平道法曲線),
  `_est`標記待user樣本校準。
- 為讓`e.scaleBase`真正被消費, 泛化了兩處既有函式(全部向後相容, 未設scaleBase的既有rateup/
  chargeup資料零回歸): (a) k=="rateup"非prep-locked路徑`rateScaleOf(caster,e.scale,
  e.scaleDiv)`→追加第4參`e.scaleBase`; (b) `lockedRateScaleOf`/`locked_rate_scale_of`
  (scaleAtPrep:true鎖定路徑)過去寫死「sf==="rateScale"才讀rateScaleBase, 否則一律undefined
  (視同100)」, 改為依sf動態選欄位名(sf==="scale"時改讀`e.scaleBase`)。

### 段2: burstAction(第5回合行動前N次執行, 新頂層機制+teamForceCommandSum+dmgDoneAccum)

新頂層欄位`t.burstAction:{round:5, nBase:3, nMax:6, nScaleBase:600, dmgCoef:1.08,
dmgKind:"phys", dmgAccumDiv:10000, healCoef:1.08, healAccumDiv:10000, branchRate:0.5}`,
對稱既有`leaderFirstRoundChoice`(own_round固定時點+繞過effects/choices一般派發通道)設計,
專職函式`burstActionFor(u)`/`burst_action_for(u)`掛在fight()主迴圈
`leaderFirstRoundChoiceFor(u)`呼叫點之後、stun/captured判定之前(對應原文「行動前」)。閘門:
fakeReportDur(偽報)/silence(計窮)/captured三者皆擋(比leaderFirstRoundChoiceFor更嚴格, 因本
效果實質是造成傷害/治療的行動, 比照overflowStrikeFor的雙閘門慣例)。

- **N執行次數**: `scale:"teamForceCommandSum"`(新原語, `rateScaleOf`/`rate_scale_of`同批
  新增分支, 對稱既有`teamIntelSum`(批77)但改雙屬性(force+command)之和)——呼叫端算好
  `sumStatOf(allies,"force")+sumStatOf(allies,"command")`(team-wide, 對稱sum_stat_of既有
  單屬性版本呼叫兩次), 以teamSum第5參傳入; base=600(3人×200基準)。mult算出後在
  `[nBase,nMax]=[3,6]`區間內線性內插: `n=nBase+(nMax-nBase)×max(0,mult-1)`, 夾在區間內。
  本文僅文字敘述「3-6次, 受...之和影響」, 未給精確映射公式, 線性內插為誠實揭露的工程假設,
  `_est`標記待user樣本校準精確映射式。
  **雙引擎取整parity修正**: 原用裸`round()`(Python)vs`Math.round()`(JS), Python的
  round-half-to-even(如round(2.5)==2)與JS恆進位(Math.round(2.5)==3)在整數+0.5邊界值會
  不一致——改sgz.py用`math.floor(x+0.5)`精確對稱`Math.round`語意(n恆為正數, 此寫法在正數
  域與Math.round逐位元等價), 避免雙引擎在特定屬性和組合下算出不同N。
- **傷害/治療係數縮放**: `dmgDoneAccum`(新原語, 全戰鬥累計「造成的兵刃傷害量」, 對稱既有
  `healDoneAccum`(批147)但方向為攻擊側)——`damage()`/`damage()`(Python同名)尾端`kind===
  "phys"`分支新增累計點(與既有`_physDmgThisRound`並存, 各自獨立生命週期: 前者全戰鬥累計
  不歸零, 後者每回合歸零供丹陽兵消費)。傷害分支`dmgCoef×(1+ΣallyDmgDoneAccum/
  dmgAccumDiv)`, 治療分支`healCoef×(1+ΣallyHealDoneAccum/healAccumDiv)`, 沿用
  overflowStrikeFor既有「1+累計量/除數(預設10000)」曲線公式(批115/147precedent)。**刻意
  不歸零**累計(與飛熊軍healDoneAccum(accumScope:teamHeal)「觸發後明文重置累計進度」不同——
  本戰法原文「受...影響」是純讀取型縮放修飾語, 未見消耗/重置字樣, 保守不清零)。
- **分支選擇**: 每次執行獨立擲`branchRate`(預設0.5, 50/50)二擇一。本文「...或...」僅表達
  兩種可能結果未給機率分配, 50/50為統籌建模假設, `_est`標記。
- **傷害分支**: 隨機單體敵軍(`pickTarget`/`pick_target`), 直接呼叫`hit()`(繞過applyEffects,
  對稱overflowStrikeFor)。**治療分支**: 借道`applyEffects`/`apply_effects`合成單一
  `k:"heal", who:"ally"`效果(無e.n/targetSel=既有「我方最殘一人」預設選標), 精確對應「治療
  我軍兵力最低的友軍」。

## 硬規則落地確認

只改: data/tactics.json(僅新增此條目)、docs/data/tactics_parsed.json、docs/engine.js、
sgz.py、lint_tactics.py(PER_KIND_FIELDS["rateup"]登記scaleBase/valIfNativePrep+R32
universal top fields登記nativeGate/burstAction+ENGINE_CAPABILITY_ALIASES登記7條新原語別名,
避免重演批170漏登)、scratchpad/。generals.json未動(無指定傳承對象)。無git操作。無編數字
(3.3/6/6.6/12/108%皆逐字取自截圖; scaleBase:200/nScaleBase:600/accumDiv:10000/
branchRate:0.5/N區間線性內插式皆標`_est`+`_todo`誠實揭露為工程假設, 非杜撰)。雙引擎逐點
對稱(engine.js↔sgz.py每處消費點一一對應, 含math.floor(x+0.5)取整parity修正)。

## 斷言

sgz.py demo() #568(scratchpad/_b172_test.txt): (a/b)nativeGate放行(自帶active非準備/
自帶active準備)/擋下(自帶passive)三案例, 直接查u.tactics成員資格; (c/d/e)直接
apply_effects()驗證rateup數值——自帶非準備0.06×forcePlusCommand縮放、自帶準備0.12×同縮放、
兩者比值精確2.0(不經完整fight(), 避免dur:4在8回合戰鬥結束前已衰減出adds列表); (f/g)
burstAction端到端(fight()+expose鉤子, 低/中/高三檔武統和): N執行次數用實際跑出的eff()值
代入production同款公式反推期望值比對(自我一致性, 非硬編數字), 恆落在[3,6]區間; (h)N次
執行後至少產生部分傷害或治療量(dmg+heal>0)。全部通過, exit 0, 批171既有567筆斷言零回歸。

engine.js: scratchpad/_b172_smoke_js.js——資料結構靜態檢查(nativeGate/burstAction/
valIfNativePrep/scaleBase欄位存在且數值正確, OK)+20場一般隨機對局smoke(零crash)+3組鎖定
隊伍案例(SP張寶/native=active非prep、SP黃忠/native=active準備、SP典韋/native=passive)各5次
重跑, 用TRACE文字log核對「執行N次」字樣出現與否(gate放行/擋下)+N值恆落在[3,6], 全數符合
預期, exit 0。engine.js無sgz.py同款expose測試鉤子(既有JS/Python功能落差, 非本批新增缺口),
深度數值mutation test由sgz.py #568承擔(雙引擎邏輯逐行對稱移植)。

## 閘門結果

- `python lint_tactics.py`: 總違規數0(scratchpad/_b172_lint_full.txt)
- `python lint_tactics.py --selftest`: 220通過/0失敗(scratchpad/_b172_lint_selftest2.txt;
  首次run抓到R9違規1筆+R20-drift 2個未登記token, 已修復/補登記後全綠)
- `python sgz.py test`: exit 0, 全部568筆斷言通過(scratchpad/_b172_test.txt)
- `node --check docs/engine.js`: 通過
- `node scratchpad/_b172_smoke_js.js`: exit 0(scratchpad/_b172_smoke_js_out.txt)

## 未實測/待user樣本校準清單(_est/_todo誠實揭露)

1. effects[0].scaleDiv未設(沿用預設384.6太平道法曲線), force+command和縮放曲線斜率未經實測。
2. burstAction.nScaleDiv未設(同上預設曲線)+N執行次數[3,6]區間線性內插映射式本身(本文只給
   「3-6次, 受...之和影響」文字, 無精確公式)。
3. burstAction.dmgAccumDiv/healAccumDiv沿用overflowStrikeFor既有預設10000, 本戰法專屬曲線
   未獨立驗證。
4. burstAction.branchRate:0.5(50/50傷害/治療分支)為統籌建模假設, 本文只寫「...或...」未給
   機率分配。

以上四項皆記於`docs/data/tactics_parsed.json`麾軍結陣條目`_todo`欄位, 待user未來提供戰報
樣本反推校準。
