# 批171台帳: 潛龍陣終審重建(沒收分支)

user截圖裁決(2026-08-06, 全文見scratchpad/_recheck_user_rulings.md「潛龍陣截圖裁決」節):
「我軍三名武將陣營均不相同時, 主將提升7.5%→15%武力/智力/速度/統率, 造成傷害降低15%, 副將
造成傷害提高7.5%→15%, 受到傷害降低7.5%→15%且可觸發戰法的主將效果; 若我軍主將的任意戰法
擁有主將效果, 使其失去該效果且屬性提升值降低為2.5%→5%」+ user解說: 主將位自帶戰法有主將技
→原15%降為5%; 副將所帶技能含主將技時會觸發。

三段語意: (a)主將四維+15%但造成傷害-15%(交換代價, 批24已建); (b)副將輸出+15%/受傷-15%+
treatAsLeaderForEffects(批163已建); (c)沒收分支——主將持有任何帶主將效果的戰法→該主將效果
失效+屬性加成15%→5%(批163擱置_todo, 本批主工單)。

## 「主將效果」判定集(tacticHasLeaderEffect/tactic_has_leader_effect)

盤點引擎全部已知「主將條件」原語欄位, 分兩族:

**身份向**(該效果本身依「持有者是否恰為隊伍主將(allies[0])」切換, 消費端多半已統一經
isLeaderCtx()/is_leader_ctx()判斷):
- 效果級: `ifLeader` `rateLeader` `coefLeader` `valLeader` `scaleIfLeader` `skipPrepRateLeader`
  `targetLossScaleIfLeader` `leaderMitig` `selfSpeedIfLeader`
  `rateStatusBonus.ifLeader`(巢狀)
- extraHits段級: `ifLeader`
- 戰法頂層: `rateLeader` `whenLeader` `coefWhenLeader` `ammoReloadLeader` `leaderStackRepeat`
  `targetSelIfLeader` `leaderFirstRoundChoice`

**具名向**(依「隊伍主將是否恰為特定具名武將」切換, 語意上仍是「因持有者=主將而有特殊行為」,
只是額外疊加身份比對, 語意上仍屬「主將效果」):
- 效果級: `ifLeaderIs` `ifLeaderIsScale` `ifLeaderIsRateScale` `scaleIfLeaderIs` `nIfLeaderIs`
  `mitigPctIfLeaderIs` `leaderBonus` `maxStackIfLeaderIs` `ifLeaderAptIs`
  `dotBurnPenalty.coefIfLeaderIs`(巢狀) `extendDur.leaderOverride`(巢狀) `rateIfLeaderIs`
- extraHits段級: `ifLeaderIs`
- 戰法頂層: `coefIfLeaderIs` `rateIfLeaderIs`

**刻意排除**(不同軸, 非「持有者=主將」語意, 維持現行行為不受潛龍陣沒收影響):
- `when.casterIsLeader` —— 反應式事件的「觸發者」身份過濾(判的是這次事件是誰打的, 不是
  本戰法持有者是誰; 持有者可以是任何人, 監聽「我軍主將發動主動戰法時」這類廣播)
- `eh.ifSameTargetIsLeader` / `e.ifProxyTargetIsLeader` —— 判的是敵方主將(目標側), 與我方
  「持有者是否為主將」完全無關

判定範圍涵蓋戰法頂層/effects[]/extraHits[]/choices[](含choices內巢狀effects[])。

## 落地三段

1. **偵測**: `tacticHasLeaderEffect(t)`(engine.js, isLeaderCtx定義處)/`tactic_has_leader_effect(t)`
   (sgz.py, is_leader_ctx定義處)——掃描單一戰法是否命中判定集任一欄位。fight()建構隊伍A/B後
   (與批163 treatAsLeaderForEffects同一段落), 若隊伍持有潛龍陣, 掃描真實主將team[0]自身
   (native+inherit)全部持有戰法, 任一筆命中即標記`team[0].leaderStatusRevoked = true`
   (engine.js)/`leader_status_revoked = True`(sgz.py)。與treatAsLeaderForEffects互相獨立
   (旗標只可能落在team[0]身上, 不影響副將能力)。

2. **壓制**: `isLeaderCtx(u, allies)`改為: 若u恰為真實主將(allies[0]===u), 回傳
   `!u.leaderStatusRevoked`(取代原本恆真); 若u非真實主將, 回傳
   `!!u.treatAsLeaderForEffects`(不變)。此單點修改自動壓制全部「身份向」族約12處既有
   isLeaderCtx()呼叫點(rateLeader/coefLeader/valLeader/scaleIfLeader/skipPrepRateLeader/
   leaderMitig/rateStatusBonus.ifLeader/whenLeader/coefWhenLeader/ammoReloadLeader/
   leaderStackRepeat/targetSelIfLeader), 零額外改動。

   「具名向」族與少數尚未retrofit進isLeaderCtx的raw消費點, 逐一補掛
   `!caster.leaderStatusRevoked`(或對應變數名holder/u)條件, 共19處(engine.js/sgz.py對稱):
   - `selfSpeedIfLeader`(威武並昭「敵主將行動前」holder自身判定)
   - `t.coefIfLeaderIs`(charge型戰法頂層主coef覆寫)
   - `eh.ifLeaderIs` / `eh.ifLeader`(extraHits段級)
   - `resolveMaxStack`的`maxStackIfLeaderIs`
   - `fireControlled`的`ifLeaderIs`/`ifLeader`(受控反彈)
   - `resolveDur`的`extendDur.leaderOverride`
   - 主通用閘門`e.ifLeaderIs`(applyEffects頂端)
   - `e.ifLeaderAptIs`
   - `e.ifLeaderIsScale`(heal k)
   - `e.nIfLeaderIs`(n覆寫)
   - `dotBurnPenalty.coefIfLeaderIs`(藤甲兵灼燒懲罰companion)
   - `e.scaleIfLeaderIs`(critUp k)
   - `e.mitigPctIfLeaderIs`(preDmgHook resourceMitig)
   - `e.leaderBonus`(chargeup, 曹純虎豹騎)
   - `leaderFirstRoundChoiceFor`/`leader_first_round_choice_for`(坐斷東南首回合判定)
   - `overflowStrikeFor`的`e.ifLeader`(離月/飛熊軍)
   - `t0.rateLeader`(onHit/onDeal兩處反應式派發評率, 過去未經isLeaderCtx retrofit的殘留raw
     檢查點, 本批順手補齊, 與批163「14處」屬同一波遺漏)
   - `e.ifLeaderIsRateScale`(陷陣營觸發率scale)
   - `e.rateIfLeaderIs`(效果級, 大戟士)
   - `t0.rateIfLeaderIs`(頂層, 大戟士)

3. **潛龍陣自身15%→5%**: 新原語`multRevoked`(k=="stat"效果專屬, 選填替代mult)——持有者
   恰為leaderStatusRevoked=true的真實主將時, 改用`multRevoked`(1.05)取代`mult`(1.15)。
   潛龍陣四維effects[0..3]各自新增`multRevoked: 1.05`。消費端: engine.js applyEffects()
   k=="stat"分支else段/sgz.py apply_effects()同名分支else段。

## 硬規則落地確認

- 只改docs/data/tactics_parsed.json、docs/engine.js、sgz.py、lint_tactics.py(新增
  KNOWN_EFFECT_FIELDS["stat"]登記multRevoked+ENGINE_CAPABILITY_ALIASES R20-drift別名登記)、
  scratchpad/。data/tactics.json/docs/matchmaker.js皆未動(matchmaker.js對批163
  treatAsLeaderForEffects同款機制本就未追蹤, 本批比照不追蹤, 純戰鬥期機制不影響配將端
  推薦邏輯正確性, 只是分數精度議題, 留待後續若有需要再補)。無git操作。無編數字(15%/5%/2.5%
  三個數字皆逐字取自截圖原文)。雙引擎逐點對稱(engine.js↔sgz.py每處消費點一一對應)。

## 斷言

sgz.py demo() #567(scratchpad/_b171_test.txt): (a)主將無其餘主將效果戰法時四維滿額+15%與
造成傷害-15%並存(比值法消去apt%共同縮放因子, 精確1.15/-0.15)/(b)mutation test: 主將自身
持有帶ifLeader標記戰法時leaderStatusRevoked=True, 該戰法自己的+999分支被壓制、潛龍陣四維
比值精確降為1.05/(c)同一筆ifLeader戰法改掛副將身上仍正常經treatAsLeaderForEffects觸發(與
主將沒收狀態互不干擾, 零回歸)/(d)=同(a), 無主將效果戰法的主將全額15%。全部通過, exit 0,
批170既有566筆斷言零回歸。

engine.js: scratchpad/_b171_smoke_js.js——multRevoked:1.05靜態資料檢查(OK)+20場一般隨機
對局smoke(零crash)+20場鎖定潛龍陣+合成ifLeader戰法端到端(強制觸發沒收分支)smoke(零crash),
exit 0。engine.js無sgz.py同款expose測試鉤子(fight()未支援, 屬既有JS/Python功能落差,
非本批新增缺口), 故JS側走crash-smoke路線, 深度數值mutation test由sgz.py #567承擔(雙引擎
邏輯逐行對稱移植, 已交叉核對engine.js/sgz.py每個消費點一一對應)。

## 閘門結果

- `python lint_tactics.py`: 總違規數0(scratchpad/_b171_lint_full.txt)
- `python lint_tactics.py --selftest`: 219通過/1失敗——R20-drift失敗清單為批170遺留的7個
  未登記token(attackerTagBonus/ifCasterTag/ifLeaderTag/ifTargetTag/rateTagBonus/
  reducePctTagBonus/scaleIfTargetTag), 與git stash基準比對確認為批170既有debt、非本批
  引入(本批新增的multRevoked已補登記入ENGINE_CAPABILITY_ALIASES, 不在失敗清單內)
  (scratchpad/_b171_lint_selftest2.txt)
- `python sgz.py test`: exit 0, 全部567筆斷言通過(scratchpad/_b171_test.txt)
- `node --check docs/engine.js`: 通過
- `node scratchpad/_b171_smoke_js.js`: exit 0(scratchpad/_b171_smoke_js_out.txt)
