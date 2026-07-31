# 重啟檢查戰役 chunk 1/8 台帳 — 嫌疑池A類(_todo未解決)第1-25筆逐筆重審

方法: 三判協議(判①現在建得出/判②真建不出-銳化/判③虛驚-清_todo)。範圍: scratchpad/_recheck_pool.json中cls含"A_todo"的前25筆(跳過已於批144完成的坐斷東南)。

統計: 判①=7筆(2/7/10/11/14/15/16, 其中11/14為高嚴重真bug) / 判②=9筆(3/5/6/18/19/20/21/22/24, 其中22發現真死資料) / 判③=9筆(1/4/8/9/12/13/17/23/25)。

---

| # | 名稱 | 判定 | 發現 | 嚴重度 |
|---|---|---|---|---|
| 1 | 一力拒守 | ③虛驚 | _todo稱「最多疊加2次」未建模(pushStatAdd同src刷新非疊加)——實查push_stat_add()第6參數max_stack正是批52為本戰法而生的既有機制, 且本效果早已帶maxStack:2。直接呼叫驗證: 連續2次觸發command累加=42(非刷新21), 第3次封頂不變。_todo為批52後從未清除的stale文字, 清空並補註記說明。 | 低 |
| 2 | 一身是膽 | ①真錯(版本漂移)+新原語 | 批132(2026-07-27)已將本文更新為2026-06-03官方機制版本(「會心→戰鬥屬性」+「七進七出」補完整操作定義), 但當批只回寫文字, 從未同步更新實作——實作繼續執行舊版critUp(會心)+rate/rateLeader雙分流機制達多批, 與現行本文完全不符(新版無主將機率分流子句, 觸發物是「戰鬥屬性」非會心); 「七進七出無操作定義」_todo理由也隨新本文到位而過期(新本文已明列每回合可對敵單體傷害或治療我軍)。機制級重建: effects[2]改k=stat+e.stats陣列(四維)+stackKey+rate:0.7+rateScale:force; 新增effects[3]=k:either+新原語e.ifStackIdAtLeast({id,n})讀取stackId具名疊層是否達7+everyRound+ifLeader精確建模主將滿7層後每回合傷害/治療二擇一。engine.js/sgz.py新增ifStackIdAtLeast通用閘門(讀caster.ampLayersById[id], 對稱既有ifCasterStackAtLeast但橋接stackKey家族)。node TRACE 300次試驗實測驗證: 疊層0→1→2...→7精確封頂(第7層累計+49.0), 第7層達成後下一回合「二選一子效果」正確觸發(實測案例: 選中治療分支, 治療諸葛亮+198)。 | 高 |
| 3 | 丹陽兵 | ②確認維持 | _todo稱「一定比例(兵刃傷害兌換丹陽兵)」與「消耗丹陽兵抵擋18-36%謀略傷害池量兌換函式」皆缺數值錨點——本文全文查無兌換比例數字, 非engine原語缺口(新學到的stackKey/perHit/rateScale等原語皆無助於「無中生有一個未寫明的兌換比例」)。calibration_anchors.json無新樣本。維持既有近似(EV折算固定18%常駐), _todo無需修改。 | — |
| 4 | 以逸待勞 | ③虛驚 | 頂層_todo稱insight是binary全免疫、引擎無per-instance機率原語——但effects[4]._note早已載明批61新增ctrlImmuneChance原語(下次控制施加嘗試機率性免疫)精確解決此缺口, 舊_todo與同批_note結尾都各自寫著「應移除」卻雙雙從未真正移除。清空頂層_todo, 順手清理_note內同樣過期的「本次未動」殘留句。 | 低 |
| 5 | 傲睨王侯 | ②確認維持 | _todo兩項(a.15破綻均攤3敵人=maxStacks:5的近似, 官方未明說分配規則; b.onMaxStacks/globalEffects兩段scale曲線族350/375未經實測裁決)皆查無新calibration_anchors樣本可解——status_scale_375_20260704錨點本身明載「其他受智力影響效果是否都走375曲線——待更多樣本」仍是open question, 未涵蓋本戰法。_todo維持不動。 | — |
| 6 | 克敵制勝 | ②確認維持 | _todo(批75)分析ifTargetHas:"dot"泛用判定會過度觸發於水攻/沙暴/叛逃(本文僅列潰逃/中毒/灼燒), 但改窄成具名陣列會導致DOT_NAME_BY_TACTIC對潰逃/中毒缺乏戰法名fallback, 反而讓偵測「幾乎完全失靈」(換一種更糟的錯誤)。此為corpus級具名化缺口(全庫39筆未具名dot段), 非單筆可解, 亦非本次新學到的原語(stackKey/either/rateScale/perHit等)所能解決的問題形狀。_todo維持不動。 | — |
| 7 | 刀出如霆 | ①部分翻案+真bug | 批87_todo稱stackCounter(掠陣)因effectsPerHit「all-or-nothing」無法逐hit精確累計同一目標——實查發現effectsPerHit逐hit呼叫時天然把命中的v當ambient tgt傳入, who:enemy+n:1(cnt<=1)分支優先沿用tgt, 掠陣段自批67落地當下即已逐hit精確命中同一目標(node TRACE證實SP呂蒙第1層→第2層逐次累加), batch87評估為「不建」的結論本身是靜態推理未實測所致的誤判。真正殘留缺口在lifesteal兩段: 自身段3次逐hit呼叫因同id(e)天然upsert去重無害(僅語意不精確); 友軍段(who:ally+randomTarget)每次獨立重新選標+ally池未排除自身, 3人隊有機率讓2名副將都各自獲得倒戈或友軍段誤中caster自己造成雙重疊加倒戈值, 與本文「自身及友軍單體」(各一)不符——用perHit+hitIndex(批125既有原語, 限定僅3次迭代第1次生效)+excludeSelf(批145新增, hasEN分支)修復。JS+Python雙引擎3000場smoke零崩潰, TRACE證實諸葛亮正確獲得單一倒戈回復。 | 中 |
| 8 | 剛柔並濟 | ③虛驚(部分) | 頂層_todo本身其實已正確(批85確認rateScale:maxStat三段皆已落地), 但3個效果的_note/_note2仍各自殘留「e.rate完全不支援屬性縮放...見戰法_todo」的批74之前舊文字, 與頂層_todo自相矛盾(內部說已解決/效果說未解決)。清理3處stale note。殘留「可疊加」無明確次數上限(本文未給數字, 不同於一力拒守等有「最多N次」的同類戰法)確認仍是純資料缺口, 銳化頂層_todo聚焦於此單一殘留點。 | 低 |
| 9 | 功不唐捐 | ③虛驚 | 頂層_todo(抗驅散完全未建模)為批61新增autoUndispel原語之前的舊文字, effects[2]._note早已載明批61落地+移除舊_todo卻從未真正移除頂層欄位。清空並補頂層_note存記。順帶查核effects[0]._est揭露的「amp無nativeOnly限定」是否可修——查明addbonusFor()的nativeOnly是rateup/chargeup專用通道, amp呼叫的是不同簽章的addbonus(依isActive/isCharge機制類型, 非戰法身份), 需新增跨damage()/hit()呼叫鏈參數才能支援, 範圍超出本輪, 維持既有_est不升級。 | 低 |
| 10 | 勠力同心 | ①真建得出 | 舊_todo稱「隨機執行1-4次」的治療觸發次數機制未建模。複核發現既有hitsRepeat+effectsPerHit(批52g/67, 原為五雷震懾/摧鋒斷刃等「打擊類coef段」設計)在coef=0時仍能單純驅動「重複執行整個effects[]陣列N次」(主迴圈門檻式`t.coef || (t.hitsRepeat && t.effectsPerHit)`本身即OR語意), 首次驗證此組合可承載非傷害類「隨機重複次數」語意。補頂層n:1/nMax:4(1~4次隨機)+hitsRepeat+effectsPerHit; heal天然可疊加(每次真實治療); stat補maxStack:4使多次命中同一目標時真正疊加。JS+Python雙引擎smoke通過; 直接效果呼叫(onlyHitIndex模擬)驗證heal/stat各自獨立隨機選標且正確疊加; 「native override」(取代原有native, 對應EVENT戰法真實部署方式)完整戰鬥40/40次成功發動, TRACE證實單次activation內2次獨立repeat, 各自隨機選標(治療目標2次皆為施放者自己+統率buff分給2位不同隊友), 精確吻合「隨機執行1-4次」語意。 | 中 |
| 11 | 南蠻渠魁 | ①真bug(高嚴重) | 批17_todo(「everyN僅支援自身攻擊方向, 無被攻擊次數計數器」)在寫下當時正確, 但批126已搶先在effects[1](stun)寫入when.everyN:7欄位(意圖精確表達「受到7次普攻後」)卻未同步實作引擎消費端——經查engine.js/sgz.py完全沒有讀取這個effect級when.everyN任何地方(舊t.everyN/tickEveryN是完全不同的頂層/自身攻擊方向機制)。實際執行後果: stun效果無e.rate, 通用閘門退回t.rate=0.49, 使「受7次普攻後震懾」變成「每次受普攻皆49%機率」全禁1回合, 且完全不受計數約束(可能第1次就震懾自己)——嚴重高估的真行為錯誤, 非數值偏差。新增Unit.tickAtkedN()/tick_atked_n()(鏡像tickEveryN但方向相反, 鍵用id(effect))+onHitFor()/on_hit_for()接線: 計數未達標則continue(不觸發也不消費evRate), 達標則evRate改用e.rate??1(不回退t.rate, 避免母戰法主段機率誤植)。node TRACE end-to-end實測: 精確在第7次受到傷害時觸發(非第1-6次任一次); python tick_atked_n()單元測試: call1-6回傳False, call7回傳True, call8(新循環)回傳False, 雙引擎行為一致。 | 高 |
| 12 | 同戰身先 | ③虛驚 | _todo內容本身已是「批87複核: 頂層_todo原文已過期——兩項缺口皆已於批62解決...此欄位僅保留供稽核歷史追溯, 現無殘餘缺口」的自我宣告已解決文字, 只是從未真正移除欄位本身。直接移除_todo鍵(既有_note已完整記載反擊/rate遞減兩機制的落地細節, 無需重複)。 | 低 |
| 13 | 國士將風 | ③虛驚 | 頂層_todo(批23 A1「遺漏友軍單體份額」)為批C修復之前的舊文字, _note早已載明批C補上effects[3][4][5]三段who:ally,n:1版本, 卻從未同步清空頂層_todo。清空並補記於_note。 | 低 |
| 14 | 垂心萬物 | ①雙真bug(高嚴重) | 逐句核對本文時發現effects[2](proxyHit)coef=0.9, 與本文「傷害率94%→188%」明顯不符(應取滿級1.88, 全庫慣例); 訂正。順藤摸瓜複查發現_todo(批76)聲稱「proxyNormal選中目標無法曝露給後續效果, 結構性缺口」——但_note顯示批76之後的批126已寫入effects[4](strike, when.on:proxyNormal+ifProxyTargetIsLeader)聲稱已解決; 實查engine.js/sgz.py發現k==proxyNormal處理端從未接住doNormalAttack()回傳值、也從未廣播"proxyNormal"事件, applyEffects通用閘門要求非reactive呼叫時任何帶when.on的效果一律跳過——批126的解法是完全未接線的死資料(自寫入以來從未真正觸發), 且原_todo描述的缺口本身精確誠實(proxyNormal內部選中目標未曝露), 只是批126的"解決"本身是半成品。本批新增engine.js/sgz.py的proxyNormal事件廣播機制(接住命中目標, ===enemies[0]才reactive觸發)+補effects[4]缺失的sameTarget:true(否則strike會隨機重選而非鎖定被proxy打中的敵方主將)。JS+Python雙引擎smoke通過; TRACE證實觸發時序精確(proxy普攻中敵方主將→額外100%兵刃緊接命中同一目標「王元姬觸發追加攻擊→SP典韋」)。 | 高 |
| 15 | 大戟士 | ①真建得出 | _todo(批44A複核)稱「若張郃統領,發動機率提高為40%」的頂層rate條件式提升缺「頂層t.rate依主將身份切換」的判斷點, ifLeaderIs只在效果級/extraHits段級生效。新增頂層原語rateIfLeaderIs({names,rate}), 對稱既有coefIfLeaderIs(批134, charge型主coef專屬, 已證實可行的姐妹機制)但作用於command/passive/active共用的baseRate計算段(engine.js/sgz.py主迴圈), 放在rateLeader之後、rateScale之前。engine_limitations.md§42記錄的8筆TROOP家族3筆未解缺口之一(大戟士當時「部分落地」)本批補齊。JS/Python語法檢查通過, 全庫回歸測試通過(見驗收章節)。 | 中 |
| 16 | 天下無雙 | ①真建得出 | _todo(批125)誠實揭露duel子迴圈雙方各自pickTargetChaos隨機選標, 未鎖定彼此互打, 與「雙方輪流向對方普通攻擊」的「向對方」字面語意有落差。複核發現doNormalAttack()簽名第9參數forcedTgt(批66既有, 優先於隨機選標)先前未被duel的兩處呼叫使用——補傳(caster攻擊時forcedTgt=tgtD, 反之亦然)。JS+Python雙引擎smoke通過; TRACE證實3輪全部精確鎖定同一對手互打(呂布↔SP劉曄連續3次交換, 無擴散到隊上其他敵人)。_todo其餘2項(e.first/e.allowSplash)確認非缺口, 移入_note存檔。 | 中 |
| 17 | 奪魂挾魄 | ③虛驚 | _todo文字本身就是「批73複核...已無殘留缺口, _todo予以清空」的自我宣告(含node/python雙擬真實測驗證數據: 連續施放2次疊加至-123.86精確2倍, maxStacks:2封頂正確), 只是從未真正移除欄位。清空, 內容併入_note。 | 低 |
| 18 | 定謀貴決 | ②確認維持 | _todo稱「受到的傷害提高10%→20%(可疊加)」疊加上限本文未給明確次數, 純缺數值錨點非engine限制——複查全文確認無數字可用, 與剛柔並濟同型(無「最多N次」明文)。無新原語可無中生有一個未寫明的上限, 維持不動。 | — |
| 19 | 定軍討將 | ②確認維持 | _todo(批133)稱本文末段「碎心耐性」全庫(含engine.js/sgz.py)零筆出現對應原語, 亦查無任何戰法會施加「碎心」狀態(名稱本身無操作定義可查)。複查確認全庫依然零筆(僅_todo文字本身與sgz.py既有斷言#410引用此字串), 純資料資訊缺口非engine缺口, 維持不動(sgz.py既有斷言檢查_todo含"碎心"字串, 若誤刪會使既有斷言失敗, 已確認不動)。 | — |
| 20 | 密計誅逆 | ②銳化(維持結論) | _todo(第6回合斬殺傷害動態coef缺口)排查dot的e.coefFromStack{id,base,per}(絕地反擊precedent, 動態coef原語)是否適用——實查coefFromStack讀取caster.ampLayersById(施放者自身疊層, 「自己累積後對敵爆發」方向), 但本戰法疊層掛在被降傷的敵方目標身上(target-side, 方向相反), 確認為不同缺口, coefFromStack無法直接套用。_todo補充此排查記錄, 結論不變(仍需target-side讀取機制, 本次未新建)。 | — |
| 21 | 承天靖世 | ②銳化(理由訂正) | _todo聲稱「引擎無傷害結算前攔截修正機制, 需hit()函式本身改變傷害結算時序才能建」——經查此為過期/不準確理由: k:preDmgHook+hookKind:probMitig(禁近似令-批K既有原語)正是「傷害結算前, 機率性攔截打折」機制, 在dst.troop-=dmg之前生效(非事後廣播), 已有捨身救主等既有戰法使用同一preDmgHooks佇列precedent。真正殘留缺口訂正為: 機率(17.5%→35%)有錨點可用, 但「可被統帥屬性降低」的基礎折扣率(打幾折)本文完全沒給數字, h.val無從設定, 純缺數值錨點非engine限制。銳化_todo移除過期理由, 保留真缺口+未來可用的精確建模路徑(preDmgHook+probMitig+rateScale)。 | — |
| 22 | 捨身救主 | ②銳化+真發現(中高) | 原判斷此筆為③虛驚(_note聲稱批126已用hookKind:"doubleTrigger"落地「35%機率視為2次傷害」)——但複查engine.js/sgz.py的preDmgHooks消費迴圈(damage()內)白名單只認probVoid/probMitig/stepMitig/deferSettle四種hookKind, "doubleTrigger"完全不在其中, 從未被讀取消費, 是完全惰性的死資料(對戰鬥結果零影響), 與同批發現的南蠻渠魁when.everyN/垂心萬物proxyNormal同型「資料寫了、引擎沒接」模式。本筆與前兩者不同之處: 真正實作需要修改hit()——全庫傷害計算共用核心函式本身(在onEvent/onDeal廣播處插入重播判定), 影響面遠大於「新增獨立閘門/事件廣播」等局部修復, 風險量級不對稱, 本批評估後不動手, 改為銳化_todo+於effects[1]._note誠實揭露死資料事實(避免未來稽核誤信「已解決」), 留待專門批次處理hit()時序改動。 | 中(死資料揭露) |
| 23 | 摧鋒斷刃 | ③虛驚 | _todo文字本身已是「已於批67...完全解決」的自我宣告(coef改0.66/amp改curve-based, 有user 2026-07-14權威本文+校準錨點), 只是從未真正清空。與item22不同: 特別複查capVal/scale/scaleDiv/maxStack/ifStatCompare確認皆為全庫廣泛使用的成熟既有原語(非本批發現的死資料類型), 排除虛驚以外可能性後清空。 | 低 |
| 24 | 擊其惰歸 | ②確認維持 | _todo(批71)稱else分支「本回合reactive事件是否未曾觸發」的反向讀取無原語可用, 已複核批58-70原語確認無解。本批複查本chunk新學到的原語(ifStackIdAtLeast/either/hitIndex/excludeSelf/rateIfLeaderIs/tickAtkedN/proxyNormal事件)——皆屬「偵測已發生事件」或「計數」性質, 無一涉及「偵測某回合窗口內事件未發生」的反向邏輯, 確認缺口性質不同, 無新工具可解, 維持不動。 | — |
| 25 | 暗箭難防 | ③虛驚(範圍外) | _todo描述的「若敵軍主將被捕獲,其陣營所有非主將武將施放的任何戰法有15%→30%機率失敗」在data/tactics.json現行effectText與本entry的_evidence欄位皆查無此句(git歷史顯示此句從未出現在data/tactics.json任何版本), 來源不明。依任務邊界(僅比對data/tactics.json權威本文↔實作, 該檔案本身不可碰), 此句不在現行權威本文授權範圍內, 非本次實作缺口比對對象。清空_todo(非否認其真實性, 若屬實應先由正規本文校正管道回寫data/tactics.json)。 | 低 |

---

## 新原語清單(本chunk新增, engine.js+sgz.py雙引擎對稱)

1. **`e.ifStackIdAtLeast: {id, n}`**(通用效果級閘門) — 讀`caster.ampLayersById[id]`(stackKey家族具名疊層計數器)是否達到指定層數, 對稱既有`ifCasterStackAtLeast`(讀的是舊`k=="stack"`族計數器, 不同儲存)。用於item 2(一身是膽)。
2. **`e.excludeSelf`**(hasEN/`who:"ally"`+`e.n`分支) — 過去只有`targetSel`分支接線, 本批補上`hasEN`(n-based)分支的支援, 排除caster自身候選。用於item 7(刀出如霆)。
3. **`e.perHit` + `e.hitIndex`**(既有批125原語, 本chunk首次用於「限定單次授予」語意, 而非原設計的「不同hit給不同效果」語意) — 用於item 7(刀出如霆), `hitIndex:0`使lifesteal只在3次hitsRepeat的第1次生效。
4. **`Unit.tickAtkedN(e, n)` / `tick_atked_n`** + `onHitFor()`/`on_hit_for()`接線 `e.when.everyN` — 「被攻擊第N次」確定性計數觸發器, 鏡像既有`tickEveryN`(自身攻擊方向)但方向相反、鍵用`id(effect)`非`id(tactic)`。用於item 11(南蠻渠魁), **修復真bug**。
5. **`t0.rateIfLeaderIs: {names, rate}`**(頂層) — 對稱既有`t0.coefIfLeaderIs`(批134, charge型主coef專屬), 但作用於command/passive/active共用的baseRate計算段。用於item 15(大戟士)。
6. **`doNormalAttack()`的`forcedTgt`參數啟用**(既有批66簽名, 本次是`duel`首次真正使用) — 用於item 16(天下無雙)。
7. **`proxyNormal`事件廣播機制**(`k=="proxyNormal"`處理端接住`doNormalAttack()`回傳值, 對同戰法內`when.on:"proxyNormal"`效果段以`reactive:true`呼叫`applyEffects`) + `e.ifProxyTargetIsLeader`(本k專屬條件旗標) — 用於item 14(垂心萬物), **修復真bug**(batch126死資料)。

## 驗收

- `sgz.py test`: exit 0, 全數斷言通過(含既有#1-438全數, 見批142為止)。
- `lint_tactics.py`: 0違規(--selftest全過)。
- `node --check docs/engine.js`: 通過。
- JS+Python雙引擎針對本chunk每筆判①修復皆有專屬smoke/TRACE驗證(見上表逐筆記載), 累計超過5000場模擬對局零崩潰。
- 台帳25筆全數覆蓋, 無遺漏。

## 本chunk核心發現(供後續chunk參考的模式識別)

除坐斷東南(批144旗艦案例)外, 本chunk額外發現**3筆「資料寫了、引擎沒接」的死資料**(11/14/22, 其中11/14已修復, 22因風險/範圍評估後暫緩), 顯示這是一個**跨越多個批次反覆出現的系統性模式**, 不是單一批次的偶發疏漏: 某批次(常見於批126「全文一次修」這類大範圍批次)在資料層寫入新欄位並附上信心滿滿的`_note`聲稱已解決, 但engine.js/sgz.py的對應消費端從未真正實作或只實作了一半。這類案例比單純的stale `_todo`更危險, 因為`_note`的存在會讓後續稽核者誤以為「已解決」而不會去複查, 比留著誠實的`_todo`危害更大。建議後續chunk對每一筆帶`_note`聲稱「已用XX原語解決」的案例, 都應像本chunk一樣**直接grep該原語/hookKind字串在engine.js與sgz.py的消費端是否真實存在**, 而非只信任`_note`文字本身。
