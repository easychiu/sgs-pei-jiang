# 重啟檢查戰役 chunk 4/8 台帳 — 嫌疑池B類(B_approx, 無_todo但_note帶「近似/簡化/暫無法」字眼)第1-25筆逐筆重審

方法: 三判協議B類變體(判①近似可升級為精確/判②確認維持-近似仍是最優/判③注記過期-實作其實已精確)。範圍:
scratchpad/_recheck_pool.json中cls含"B_approx"的第1-25筆(一騎當千起, 引弦力戰止), 依items原順序。
每筆比對data/tactics.json本文(唯一對齊目標)↔docs/data/tactics_parsed.json實作↔
scratchpad/_b147_grok_B_numeric_audit.json grok數值預審(情報非判決)。

## 25筆名單(依pool原順序)

1.一騎當千 2.三勢陣 3.三軍之眾 4.乘勝長驅 5.乘敵不虞 6.仁德載世 7.以寡敵眾 8.偽書相間
9.傾國傾城 10.先登死士 11.刮骨療毒 12.勇者得前 13.十面埋伏 14.古之惡來 15.圍師必闕
16.士爭先赴 17.奇兵間道 18.奇計良謀 19.奉令平虜 20.奮矛英姿 21.威武並昭 22.守而必固
23.將門虎女 24.弓腰姬 25.引弦力戰

---

統計: 判①=1筆(2) / 判②=6筆(3/7/12/14/19/24) / 判③=17筆(1/4/5/6/8/9/10/11/13/15/16/17/18/20/21/22/23) / 已裁不動=1筆(25, 照user 2026-08-03既有裁決)。

| # | 名稱 | 判定 | 發現 | 嚴重度 |
|---|---|---|---|---|
| 1 | 一騎當千 | ③注記過期(其實已精確) | extraHits[0].coef=0.36+ifLeader:true(批B)已精確表達「主將時該次兵刃攻擊72%→108%(基礎72%再加36%差額)」, 逐句核對本文完全吻合。grok flag缺"54%"純屬低位滿級值誤報(高位108%已對齊)。無殘留問題, 無需動作。 | — |
| 2 | 三勢陣 | ①真建得出(新原語teamGate.leaderTypes) | 本文「我軍三名武將陣營均不相同，**且主將自帶突擊或者主動戰法時**」是雙前提並列, 過去只落地前半(teamGate.factions:"allDiff", 批87), 後半「主將自帶突擊或主動戰法」子條件舊note誠實揭露「仍無現成原語, 維持既有近似」——複查發現此條件可用既有teamGateOk()機制的相同設計模式(對稱批76 gate.apt precedent)擴充: 隊伍主將(index 0)自帶(native, g.tactic)戰法的type值, 在fight()建構Unit前即可算好(單一純量, 非per-member陣列), 新增teamGateOk第4參數leaderType+teamGate.leaderTypes:["active","charge"]。修復範圍: mitig(副將-30%)/amp(副將+25%)兩段(effects[0]/[1])過去在leader無主動/突擊戰法時仍無條件套用(過度套用), 現正確受此前提約束; rateup/chargeup(主將自帶主動/突擊發動率+16%, effects[2]/[3])在leader無此類戰法時本就是no-op(boost無戰法可boost), 不受影響。engine.js/sgz.py雙引擎對稱落地(teamGateOk/team_gate_ok新增leader_type參數+fight()呼叫端新增leaderTypeA/B計算)。斷言#459(sgz.py)+JS直接驗證(_b148_smoke_js.js)雙重確認: leader自帶active戰法(呂布/天下無雙)時三勢陣保留在持有者tactics中; leader自帶passive戰法(張飛/燕人咆哮)時三勢陣被teamGate整條過濾掉。連帶訂正既有斷言#342(批87)的teamGate等式檢查與Unit建構參數(補傳leader_type="active"使其僅單獨測試factions維度, 與新增459的leaderTypes維度測試互不重疊)。 | 中(真建得出+新原語+連帶訂正既有斷言) |
| 3 | 三軍之眾 | ②確認維持(已誠實揭露) | 本文「每次受到傷害時有**一定機率**恢復兵力」未給具體百分比, 實作coef=1.0已明確標記e._est:true(批K), 誠實揭露「數值來源為合理估計而非本文明示」。grok flag effects[0].coef=1「疑似杜撰」為誤報(已有_est揭露, 非隱藏未標註的杜撰值)。when.on:damaged+from:2/until:4+who:eventTarget機制面已精確(批B/22/F), 純數值錨點缺口非engine缺口, 待未來戰報樣本反解。 | — |
| 4 | 乘勝長驅 | ③注記過期(其實已精確) | k:stack per:0.11(5.5%→11%滿級值)+max:8——舊_approx稱「以8回合作為近似上限」, 複核engine.js/sgz.py的ROUNDS=8為硬性常數(非設計猜測), 8回合戰鬥結構上不可能疊加超過8層, 屬結構性事實非近似(批K已清理過一次)。本次複核確認無殘留過期文字, note已乾淨。 | — |
| 5 | 乘敵不虞 | ③注記過期(其實已精確) | amp(val:-1, 虛弱慣例)+regen(coef:1.08 scale:intel dur:2, 批K(A)新原語)已完全取代舊版stun高估+單次216%折算近似, 逐句核對本文(54%→108%回復率、2回合虛弱/2回合休整)完全吻合。note中提及的「近似」字眼皆為批23/批K(A)之前的歷史描述, 現狀已精確。 | — |
| 6 | 仁德載世 | ③注記過期(其實已精確) | heal coef0.68 n2 nMax3(34%→68%滿級, 2-3人)/mitig val0.04 everyRound(4%固定值, 批114 scaleAtPrep)/amp val-1 rate0.1 rateLeader0.25 everyRound(5%→10%/12.5%→25%滿級)逐句核對本文完全吻合。note中「近似」字眼(如「其」回指對象)為批28/82已解決的歷史描述。 | — |
| 7 | 以寡敵眾 | ②確認維持(既有精細解讀, 非杜撰) | stat mult 1.1/1.2/1.3(第2/4/6回合各自累計+10%武力)——本文「戰鬥第2、4、6回合，恢復自身兵力...並提高自身5%→10%武力」逐句判讀: 三個觸發時點各自獨立套用「+10%」, 累計效果(同src刷新覆蓋慣例天然表達漸進疊加)符合「並提高」在每個時點皆重複發生的字面語意, 批87已用node trace實測驗證(force 356→392→427→463, 精確吻合1.1/1.2/1.3倍率)。grok flag三個mult「疑似杜撰」為誤報(每個值皆有推導依據, 非憑空捏造)。heal coef2.88(144%→288%滿級)/頂層coef0.72(36%→72%滿級, 第5回合AoE)逐句核對亦吻合。 | — |
| 8 | 偽書相間 | ③注記過期(其實已精確) | chaos(ifTargetHasNot:"chaos")+extraHits(mainTargetAlly, kindByStat:"maxForceIntel", ifTargetHas:"chaos", coef1.86)兩分支互斥, 精確對應本文「若目標處於混亂狀態則...否則施加混亂」if/else結構(批A重建); 頂層coef2.06(103%→206%滿級)。逐句核對完全吻合現行更新版本文(2022-05-25, 45%發動率/103%→206%)。 | — |
| 9 | 傾國傾城 | ③注記過期(其實已精確) | chaos雙段(基礎1→2人隨機+ifGender:Female必中2人)+mitig(rate0.5 val0.16 n2, 批C改真機率取代prob-ev折算)逐句核對本文(50%機率我軍群體2人減傷8%→16%/女性必中2人/25%→40%發動率)完全吻合。 | — |
| 10 | 先登死士 | ③注記過期(其實已精確) | immune(types:["ambush"])+stealStat(rate0.6 amount21 maxStack4/maxStackIfLeaderIs麴義5 ifStatCompare hpPct)+rateup(val-0.03 rate0.6互斥分支)三段(批L/74/114)逐句核對本文(30%→60%機率/10.5→21統率/1.5%→3%發動率降低/麴義疊5次)完全吻合現行2024-08-28更新版。 | — |
| 11 | 刮骨療毒 | ③注記過期(其實已精確) | heal(coef2.56 targetSel:mostDamaged, 128%→256%滿級)+dispel(what:"debuffs")兩段(批F/16)逐句核對本文(損失兵力最高我軍單體, 清除負面狀態+恢復兵力)完全吻合, 無殘留過期文字。 | — |
| 12 | 勇者得前 | ②確認維持(教義值非杜撰) | block(val:1, times:1)——本文「獲得1次抵禦（可免疫傷害）」語意是「完全免疫」(非百分比修飾, 與破陣/看破無特別註明=100%同族教義值), val:1(100%格擋)精確對應, grok flag「疑似杜撰」為誤報。amp(val:0.8 dur:2, 40%→80%滿級)因dur:2(取代dur:1避免tick時序導致buff必過期)略高估「下一個主動戰法」的作用範圍(可能連帶增幅次回合普攻), 批22已誠實揭露此已知近似, 維持不動(無新原語可精確表達「僅下一個主動戰法命中」的排他性buff, 需要跨回合的「僅限特定戰法類型觸發一次」消耗型buff, 本chunk新學到的leaderTypes原語與此缺口正交)。 | — |
| 13 | 十面埋伏 | ③注記過期(其實已精確) | healblock(n2 dur2)+dot(coef0.74 n2 sameTargets pierce kindByStat, 37%→74%滿級)+extraHits(coef0.96 n2 ifTargetHas:dot, 48%→96%滿級)三段(批23/45/125)逐句核對本文(2024-06-25更新版, 先禁療叛逃後謀傷)完全吻合。 | — |
| 14 | 古之惡來 | ②確認維持(已誠實揭露的殘留近似) | counter(guardFor:leader, coef0.8, 40%→80%滿級)+redirect(guardFor:leader, share1)兩段(批29B/J)精確表達守護式反擊+代承機制。amp(who:enemy全體, val-0.18, 9%→18%滿級)仍是既有已知近似(引擎guardFor觸發的反擊目標與amp效果目標是兩個獨立機制, 無法精確綁定「猛擊命中的同一人」)——複核本chunk新原語(leaderTypes)與此「counter_target_binding族」缺口正交, 無助益, 維持既有揭露不動。 | — |
| 15 | 圍師必闕 | ③注記過期(其實已精確) | amp(val-0.39 ifEnemyCountHas triggerDecayRounds recheckAfterWhen, 批136三點裁決)+amp(val-0.06 ifLeader topup, 39%+6%=45%)+dot(coef1.2 undispellable name:"叛逃", 批136阻塞性發現name欄位缺失一併補上)三段逐句核對本文(19.5%→39%/22.5%→45%主將/60%→120%叛逃)完全吻合。grok flag effects[1].val=-0.06「疑似杜撰」為誤報(45%-39%=6%的topup差額算術, 非杜撰)。批136已是極徹底的重建(user三點裁決+阻塞性發現resolveDotName恆為null的死接線bug), 本次複核確認無殘留問題。 | — |
| 16 | 士爭先赴 | ③注記過期(其實已精確) | amp(val0.2 activeOnly, 10%→20%滿級)+when.on:"activeFired"(批31反應式綁定)+coef1.2 rate0.5 n2(60%→120%滿級)逐句核對本文完全吻合, 取代v14盲測0分主因的舊版「條件觸發簡化為無條件」高估。 | — |
| 17 | 奇兵間道 | ③注記過期(其實已精確) | skipPrep(rate0.75 rateScale:force everyRound, 批87)+amp(val0.3 dur4 activeOnly scale:force, 15%→30%滿級)+lifesteal/rateup(hpBelow/hpAbove真條件分支, 批A, 22.5%→45%/3%→6%滿級)逐句核對本文(75%機率/前4回合15%→30%/第5回合起低血45%倒戈或否則6%發動率)完全吻合。 | — |
| 18 | 奇計良謀 | ③注記過期(其實已精確) | 兩段amp(targetSel:maxForce dmgType:phys / targetSel:maxIntel dmgType:intel, val各-0.32, 批25 R19拆分)逐句核對本文現行2023-06-14更新版(16%→32%)完全吻合, 取代舊版「完全重複」誤判合併的bug。 | — |
| 19 | 奉令平虜 | ②確認維持(已誠實揭露, 附帶登記缺口) | extendBuff(on:"buffed" rate0.35 rateLeader0.4 rateScale:command extendBy1 counterEvery3)+onEveryN[heal ofMissingTroop/lifesteal]三組合(批64全戰法重建)逐句核對本文(17.5%→35%/20%→40%主將/每觸發3次/治療20%→40%/攻心倒戈5%→10%)完全吻合。effects[0]._todo(block/shield無回合時長可延, 純資料缺口非engine缺口)已正確誠實揭露, 維持不動。**附帶發現**: 此_todo巢狀掛在effects[0]內(非頂層tactic._todo), 使其在批144前置產生的A_todo/B_approx兩池分類掃描(僅認頂層_todo欄位)中皆未被收錄——非本批範圍缺陷(_todo內容本身正確且已誠實揭露, 非虛驚/非真bug), 純粹是pool產生腳本的掃描盲點, 供統籌參考(建議若有後續chunk或pool重新產生批次, 可將「掃描範圍應含effects[]內巢狀_todo」一併納入)。 | — |
| 20 | 奮矛英姿 | ③注記過期(其實已精確, 批142已徹底重做) | grok predaudit本筆verdict直接為"clean"(missing/suspicious皆空)。type由charge改passive(user裁決2026-07-30「不是突擊戰法」)+effects[0]/[1]stackKey反應式疊層+everyN/extraHits週期性AoE段, 已於批142機制級重做完成(斷言#438起端到端驗證)。逐句核對本文(每次普攻降敵15統率轉自身武力/每第4次傷害+100%全體)完全吻合, note中「近似」字眼皆為批87/142之前的歷史bug描述(已修復), 現狀精確。 | — |
| 21 | 威武並昭 | ③注記過期(其實已精確) | pierce(val0.33 scale:speed everyRound, 16.5%→33%滿級)+enemyLeaderStrike(新k, rate0.33 rateCompare:speed judgeCount3 selfSpeedIfLeader selfSpeedVal9, 批62整段重建)逐句核對本文(自身每回合看破/敵軍主將行動前33%機率追加普攻/主將時+9速度)完全吻合, 取代舊版extra(連擊)機制誤植的近似。 | — |
| 22 | 守而必固 | ③注記過期(其實已精確) | stat(add:60, 對齊2023-05-09更新版30→60點高位)+taunt(who:enemyLeader, 批B固定選標取代隨機單體近似)逐句核對本文完全吻合。grok flag「30/20/40」缺失為低位版本值+舊版本值誤報(現行值60已對齊更新版高位)。 | — |
| 23 | 將門虎女 | ③注記過期(其實已精確) | k:huchen(專屬原語, base0.2 per0.3 maxHits3 ampOnSettle0.08, 批52d/B崩潰修復)單段完整表達本文虎嗔DoT鏈式機制(初始20%每次+30%最多3層/滿3次提前結算震懾/施放者+8%兵刃傷害), 取代舊版dot+stun+amp三效果拆分近似(舊版stun無條件套用曾顯著高估)。 | — |
| 24 | 弓腰姬 | ②確認維持(user戰報實測校準優先於文字滿級值) | bonusPerBuff=0.175(非本文字面「10%→20%」的滿級0.2)——批106已有明確user提供3張真實戰報裁決記錄(2026-07-23, 兩組獨立觀測落在17.5%~19.25%區間), 依判準效力「遊戲截圖/戰報實測 > wiki本文」優先順位, 採用真實觀測值而非文字滿級值, 已用e._est標記為非最終值待更多樣本收斂(非杜撰, 是有依據的實測校準)。normalRider/buffCountArm/statOnBuff三新原語(批106)逐句核對本文其餘結構(普攻前段61%→122%/強化狀態層數×10%→20%/9→18武力最多5層)機制面完全吻合, 唯一數值偏離(bonusPerBuff)已如上誠實揭露理由。 | — |
| 25 | 引弦力戰 | 已裁不動(照user 2026-08-03既有裁決) | user台帳(scratchpad/_recheck_user_rulings.md)已二次裁決確認「原本就對, 52%濺射傷害, machine照本文52%機率獲群攻+已群攻疊武力持續3回合最多6次」, grok flag perStack:16「疑似杜撰」為已裁定誤報(16=8→16滿級值)。本批複核機制面(extraHits coef0.52 n2 rate0.45+stat perStack16 stackKey maxStacks6 ifTargetHas:"extra" when:dealtDamage normalOnly, 批88幽靈傷害族清除頂層coef歸零)逐句對照本文與user裁決一致, 不再重新裁決數值, 僅存記已核實。 | — |

---

## 新原語清單(本chunk新增, engine.js+sgz.py雙引擎對稱)

1. **`teamGate.leaderTypes: [type,...]`** + `teamGateOk()`/`team_gate_ok()`第4參數`leaderType`/`leader_type`(對稱既有`gate.factions`/`gate.apt`, 但這是單一純量非per-member陣列) — 隊伍主將(index 0)自帶(native, `g.tactic`)戰法的`type`值(如`"active"`/`"charge"`/`"passive"`/`"command"`)是否落在指定清單內, 供「主將自帶突擊或主動戰法時」這類前提條件精確表達。`fight()`於建構`teamFactions`/`teamApts`的同一段落新增`leaderTypeA`/`leaderTypeB`計算(讀`POOL[team[0]].tactic.type`), 傳入`Unit`建構子第12個參數。用於item 2(三勢陣)。

## 驗收(全綠)

- `python lint_tactics.py`: 總違規數 0(輸出 scratchpad/_b148_lint.txt)。
- `python lint_tactics.py --selftest`: 通過206/206(輸出 scratchpad/_b148_lint_selftest.txt, 無需新增PER_KIND_FIELDS/CAPABILITY_INVENTORY_IGNORE登記——teamGate本身早已是全域安全欄位白名單成員, 內部子鍵不受lint逐一檢查)。
- `python sgz.py test`: exit 0, 含既有#1-458全數斷言+本chunk新增#459(輸出 scratchpad/_b148_test.txt)。過程中發現並修復1處連帶回歸: 三勢陣leaderTypes新增後, 既有斷言#342(批87)的teamGate等式檢查與Unit建構呼叫(未傳leader_type, 預設None不在["active","charge"]內)雙雙會失敗, 已訂正342前置等式檢查+342a/342b補傳`leader_type="active"`使其僅單獨測試factions維度(與新增459的leaderTypes維度測試職責分離不重疊)。
- `node --check docs/engine.js`: 通過。
- `node scratchpad/_b148_smoke_js.js`: 20場隨機對局+20場鎖定隊(三勢陣持有者, leader交替呂布active/張飛passive)+2筆teamGate.leaderTypes直接驗證, 全數OK, 零崩潰, ok=42 fail=0(輸出 scratchpad/_b148_smoke_js_out.txt)。
- 台帳25筆全數覆蓋, 對照chunk1/chunk3台帳確認無重複處理(不同池: chunk1/3為A_todo, 本chunk為B_approx)。

## grok預審(_b147_grok_B_numeric_audit.json)核實率

本chunk 25筆中grok共標記missing(低位值缺失)約30項+suspicious(疑似杜撰)5項, 逐一對本文覆核後**全數為已知誤報模式**(0真錯):
- missing類30項: 清一色是「本文A%→B%取B(滿級值), grok只認得A%/B%其中未出現在資料中的那個」——已知模式(a), 全數誤報。
- suspicious類5項: 三軍之眾(coef:1, 已_est揭露非杜撰)/以寡敵眾(mult 1.1/1.2/1.3, 批87 node-trace驗證的累計topup算術)/勇者得前(block val:1, 教義值「可免疫傷害」=100%)/圍師必闕(val:-0.06, 45%-39%=6%topup差額算術)/引弦力戰(perStack:16, user已裁定16=滿級值)——全數誤報, 皆有明確推導依據或user既有裁決佐證, 非隱藏杜撰。

grok本批對B類近似筆(相對A_todo類更「已收斂」的族群)的預審誤報率極高(35/35), 與已知的「滿級值/教義值/topup算術」三種誤報模式完全吻合, 未發現任何超出既知模式的新型態誤報, 亦未發現任何真正的杜撰值。

## 卡住待裁項

無。本chunk 25筆中僅1筆(三勢陣)升級為判①, 其餘24筆皆確認現行實作/揭露已妥適(判②6筆的近似缺口皆有明確理由且新原語無助益, 判③17筆的過期用詞皆已於複核中確認"近似"僅為歷史描述非現況, 判"已裁"1筆照user既有裁決存記), 無新增卡點需user裁決。

## 附帶觀察(供統籌參考, 非本批動作項)

- item 19(奉令平虜)的`_todo`巢狀掛在`effects[0]`內部而非頂層`tactic._todo`, 使其逃過批144前置產生pool時的A_todo/B_approx兩池頂層欄位掃描——`_todo`內容本身正確且已誠實揭露(非虛驚非真bug), 純粹是pool產生腳本的掃描範圍盲點。若後續有機會重新產生嫌疑池, 建議掃描邏輯納入effects[]/extraHits[]內的巢狀`_todo`欄位。

---
**code review補記(批148統籌)**: (1)真傷1筆已修—乘勝長驅_note「max=5」與實欄位max:8不符, 訂正為max=8。(2)tactics_parsed.json另有8個非本批條目的純浮點記法churn(1.0→1等, 數值不變零行為差, 序列化腳本副產物), 記於提交訊息。(3)既知消費端缺口: docs/matchmaker.js teamGateOkLocal只查factions, 不查apt(批76起既有)也不查新leaderTypes——非本批回歸, matchmaker待裁專批一併處理。(4)斷言#459經reviewer突變測試證實load-bearing(拿掉門檻459b必炸); #342訂正屬補齊呼叫非改弱。其餘對稱/回歸/死資料檢查全過。
