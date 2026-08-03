# 重啟檢查戰役 chunk 5/8 台帳 — 嫌疑池B類(B_approx, 無_todo但_note帶「近似/簡化/暫無法」字眼)第26-50筆逐筆重審

方法: 三判協議B類變體(判①近似可升級為精確/判②確認維持-近似仍是最優/判③注記過期-實作其實已精確)。範圍:
scratchpad/_recheck_pool.json中cls含"B_approx"的第26-50筆(形一陣起, 燕人咆哮止), 依items原順序。
每筆比對data/tactics.json本文(唯一對齊目標)↔docs/data/tactics_parsed.json實作↔
scratchpad/_b147_grok_B_numeric_audit.json grok數值預審(情報非判決)。另讀scratchpad/_recheck_user_rulings.md
(user裁決台帳, 含挫銳真嫌疑警示)+scratchpad/_recheck_chunk4_ledger.md(前批經驗/協議格式precedent)。

## 25筆名單(依pool原順序)

1.形一陣 2.忠勇義烈 3.才辯機捷 4.扶危定傾 5.折衝禦侮 6.抬棺決戰 7.挫銳 8.揮兵謀勝
9.整軍經武 10.文武雙全 11.智計 12.暴戾無仁 13.校勝帷幄 14.機鑑先識 15.橫掃千軍
16.權僭九鼎 17.武鋒陣 18.江東猛虎 19.沉斷機謀 20.深藏若虛 21.深謀遠慮 22.淵然難測
23.濟貧好施 24.火熾原燎 25.燕人咆哮

挫銳(#7)確認在本批範圍內——照scratchpad/_recheck_user_rulings.md 2026-08-03裁決處理(見下方#7詳述)。

---

統計: 判①=6筆(1/4/7/8部分/13/17) / 判②=2筆(8部分/10) / 判③=18筆(2/3/5/6/9/11/12/14/15/16/18/19/20/21/22/23/24/25)。

| # | 名稱 | 判定 | 發現 | 嚴重度 |
|---|---|---|---|---|
| 1 | 形一陣 | ①真建得出(機制半邊缺失, 現有原語升級) | 本文「該效果結束後，每回合使其造成傷害提高8%→16%，受到傷害提高1%，可疊加」被舊版完全遺漏兩件事: (a)「該效果結束後」時序子句——舊版amp(0.16)/mitig(-0.01)兩段無`when`閘門, 從第1回合起就與decay/mitig(0.3)的3回合初始debuff窗口同時套用(先減後增被誤建成同時疊加); (b)「可疊加」——舊版單次套用固定16%/1%, 不隨回合遞增。複查引擎`when.from`(對稱既有from/until範圍視窗)+amp/mitig的`stackKey`+`maxStacks`(對稱本chunk淵然難測/前批密計誅逆precedent)皆為既有原語, 補`when:{from:4}`+`stackKey:true`+`maxStacks:5`(5=第4→8回合可能觸發次數, ROUNDS=8結構性上限, 同乘勝長驅max:8判例非隨意估計)。行為級驗證: round1-3恆0(仍在debuff窗口)/round4首次疊層16%/round8封頂5層80%(sgz.py demo()斷言#460, JS smoke對稱驗證)。 | 中(真建得出+行為級驗證, 現有原語升級零新增) |
| 2 | 忠勇義烈 | 已裁不動(照user 2026-08-03既有裁決) | user裁決台帳已確認「原本就對, 遊戲截圖全文與本文逐字一致」(30→60%/3→6%受武力/22.5→45三維/14→28%倒戈, 每種獨立判定)。grok flag `add:45`為已裁定誤報(滿級值)。複核機制(rateup+3×stat+lifesteal, 皆everyRound+rate:0.6對稱獨立判定)與user裁決一致, 不再重新裁決, 僅存記已核實。 | — |
| 3 | 才辯機捷 | ③注記過期(其實已精確) | amp(val0.9 dmgFromStatus六狀態)+healGiven(val0.3)逐句核對本文「傷害提升90%」/「恢復量提升30%」皆為固定值(非45%→90%區間, 本效果_note已明確澄清「注: 傷害與治療量提升比例均為固定值」)完全吻合。grok flag missing 45%/15%純屬低位滿級值誤報。 | — |
| 4 | 扶危定傾 | ①真建得出(現有原語升級) | 本文「自身每回合有20→40%概率（受統率影響）淨化我軍主將…」——「受統率影響」修飾這個20%→40%機率分量本身, 舊版dispel(rate:0.4)為固定值, 批119工單B_note末段已誠實揭露此缺口「保留供未來裁決」。複查引擎`e.rateScale`(效果級「觸發機率本身受屬性影響」縮放)為全域已支援原語(同chunk扶危定傾隔壁機鑑先識/淵然難測皆已用此原語precedent), 補`rateScale:"command"`+`scaleAtPrep:true`(批114「指揮戰法增減益準備階段鎖定」定則範圍)。行為級驗證: 低統率(50)/高統率(600)caster經驗觸發率隨rate_scale_of公式顯著分開(sgz.py demo()斷言#462)。 | 中(真建得出, 現有原語升級零新增) |
| 5 | 折衝禦侮 | ③(grok clean, 複核確認精確) | 普通攻擊之後降統率智力各100點(dur2)+block(who:leader val1 times2 ifSub:true)逐句核對「若自己不是主將，則額外使主將獲得2次抵禦」完全吻合。root data effectText本身有協作方摘要文字誤植的既存問題(非本批範圍, 批22/批M已誠實記錄)。 | — |
| 6 | 抬棺決戰 | ③注記過期(其實已精確) | dispel(what:buffs)之_note仍稱「與coef段2-3人不完全一致…已知的近似,略高估驅散範圍」, 但實際欄位早已補上`n:2, nMax:3, sameTargets:true`(批81「原文群体2-3；n:2/nMax:3+sameTargets 對齊主傷」), 驅散範圍已精確限定同批coef段命中的2-3人, 舊揭露文字未同步清理。coef=2.55/rate=0.5對齊現行更新版滿級值, grok flag 30%發動機率為原始版本歷史值(現行metadata activationRate=0.5為準)誤報。 | — |
| 7 | 挫銳 | ①真bug(引擎層雙重擲骰, 非本戰法資料問題) | user 2026-08-03裁決警示「val:1若建成100%恆定封傷即真錯，應為每次傷害65%機率無法造成傷害」。**靜態複核**: preDmgHook(hookKind:probVoid, rate:0.65, val:1, dur:3)資料本身精確對應本文語意(per-hit真機率判定, 非恆定封傷), grok flag為誤報。**動態行為級複測意外發現更深的引擎層bug**: engine.js/sgz.py通用applyEffects前置eRate閘門(k!="capture"排除precedent所在同一段)過去未排除k=="preDmgHook", 使e.rate:0.65被消費兩次——(a)此處決定「要不要註冊掛鉤」的一次性擲骰(65%成功率, COMMAND型戰法t.rate=1本應恆定生效, 不該有此額外擲骰), (b)damage()內probVoid分支h.rate再擲一次per-hit判定。複合結果: 約35%機率整場preDmgHooks恆為空陣列(掛鉤從未註冊, 全戰鬥零效果), 而非本文「每次攻擊獨立65%機率」語意。固定seed測不出(取決於首次prep擲骰運氣), N次獨立fresh-unit trial才能統計偵測到(200次trial約68%成功率, 顯著偏離應有的100%)。**修復**: engine.js/sgz.py通用eRate閘門新增`k!=="preDmgHook"`排除(對稱既有`k!=="capture"`precedent), 使掛鉤註冊100%無條件發生, e.rate完整保留供damage()內per-hit判定消費。此修復同時修正全庫另一筆preDmgHook+e.rate組合(捨身救主doubleTrigger, rate:0.35)的同款潛在缺陷(非本批範圍, 該筆sgz.py既有斷言全數維持通過, 無回歸)。 | **高**(引擎層真bug, 靜態審查完全查不出, 唯行為級mutation test才揭露; 影響全庫所有k==preDmgHook+e.rate組合戰法) |
| 8 | 揮兵謀勝 | ①(block部分)+②(heal/counter部分維持) | ①: 本文「每回合有30%→60%機率（受智力影響，自身為主將時基礎機率提升至35%→70%）」——「受智力影響」修飾機率分量本身, 舊版block(rate:0.6, rateLeader:0.7)為固定兩級值不受智力縮放(批134僅訂正兩級數值本身,未觸及動態縮放)。補`rateScale:"intel"`+`scaleAtPrep:true`(對稱本chunk扶危定傾/機鑑先識既有precedent), 行為級驗證低智力/高智力經驗率顯著分開(sgz.py demo()斷言#416已同步訂正為智力縮放後的動態期望值, 而非死板0.6/0.7)。②: heal(消耗時觸發)/counter(到期時觸發)兩效果仍是prep階段常駐套用EV近似(非真正掛在block消費/到期事件上)——複查引擎, `blockConsumeHooks`(無雙CO批3新原語)確實存在但僅支援「消耗時觸發傷害」語意(坐釣鯨鰲precedent), 無「消耗時觸發治療」的等價機制; 「到期未消耗」更完全無任何事件掛鉤點(`expireTimedBlocks()`僅靜默過濾, 不觸發任何hook)。counter段`prob:0.5`(grok flag疑似杜撰)複核確認為此結構性缺口的EV折衷代理值(本文無機率修飾, 「到期未消耗」為決定論事件), 本批於_note中明文記錄其推導依據(此前僅有targetSel修復記錄, 未附prob來源說明), 判②維持現狀不改行為, 待未來裁決是否值得新增「block到期未消耗」事件掛鉤引擎能力。 | 中(block段真建得出; heal/counter段維持既有揭露, 補強文件) |
| 9 | 整軍經武 | ③(已精確) | mitig(val0.3 scale:maxStat when:parity odd)+stat×2(command/intel add30 when:parity even)逐句核對本文「奇數回合降傷15%→30%/偶數回合統率智力+15→30點」完全吻合。批134已訂正過期文字對齊「12.5%→25%」→「15%→30%」的本文回寫, 現況無殘留。 | — |
| 10 | 文武雙全 | ②近似仍最優(_note升格_todo, 新查獲缺口) | 全文覆核發現一段完全未建模、過去從未被任何_note提及過的括號子句(非已知揭露, 本批新查獲): 本文「最多疊加5次（疊滿5次額外獲得10%心攻）」/「最多疊加5次（疊滿5次額外獲得10%倒戈）」——疊滿5層觸發的額外10%心攻/倒戈(lifesteal)獎勵完全未落地, 只建了「每次+15→30點」線性疊加本體。複查引擎, 現有`ifStackIdAtLeast`/`ifCasterStackAtLeast`兩族條件閘門皆綁定`k=="stack"`(單一全域計數器)或amp的`ampLayersById`(具名疊層id), 本戰法用的`k=="stat"+e.stackKey`機制(push_stat_add同src累加)無對外可讀的「目前疊了幾層」查詢介面, 且需要兩條獨立線(智力/武力)各自查詢, 現有k==stack單物件無法同時追蹤兩個獨立計數器——缺原語(需新增k=="stat"+stackKey疊層數對外暴露欄位+新條件閘門), 非現有原語組合可拼出。已升格頂層`_todo`明確指名缺口, 判②維持現狀(僅+15→30點線性疊加本體)。 | 中(新查獲的真缺口, 已誠實升格文件, 未動code) |
| 11 | 智計 | ③(已精確) | stat×2(force/intel add-38 scale:intel maxStack:2)逐句核對本文「使敵軍群体(2人)武力智力降低19→38(受智力影響),持續2回合,最多疊加2次」+「發動機率由50%調整為55%」(rate=0.55對齊現行metadata)完全吻合。grok flag add:-38為滿級值誤報。 | — |
| 12 | 暴戾無仁 | ③(已精確) | chaos(dur1)+coef1.96(196%固定值非區間)+rate0.35(滿級35%)逐句核對本文完全吻合, 已用chaos原語取代舊版stun近似。 | — |
| 13 | 校勝帷幄 | ①注記過期修復(引擎已支援, 資料未跟進) | 本文「並使其獲得7%→14%攻心效果（受智力影響…）」——「受智力影響」修飾這個7%→14%攻心比例本身(與同戰法critUp段各自獨立的「受智力影響」修飾語並列)。舊版lifesteal(val0.14)無scale, 批89加回本效果時的_note聲稱「全庫掃描lifesteal k分支從未消費e.scale…不掛此死欄位」——複查engine.js/sgz.py, 此判斷在批110「svVal()縮放接線」已過期(該批明確為lifesteal k分支新增e.scale消費, 國之楨榦已用此接線), 校勝帷幄從未回頭補上, 屬「引擎已支援, 資料未跟進」的維護滯後, 非引擎缺口。補`scale:"intel"`+`scaleAtPrep:true`(比照同戰法critUp段), 行為級驗證低智力(50)/高智力(500)攻心值精確等於`0.14×scale_of(...)`理論值且顯著不同(sgz.py demo()斷言#463)。一併訂正校勝帷幄頂層_note及effects[3]._note內stale的「死欄位」措辭。 | 中(注記過期揭露真bug, 現有原語升級零新增) |
| 14 | 機鑑先識 | ③(已精確) | block×2(prep段val0.4 scaleDiv375 capVal0.8; everyRound段rate0.42 rateScale:intel)+amp(fireControlled鏡射控制)逐句核對本文(準備2次警戒/隨後每回合21%→42%機率(受智力影響)+1次警戒/受傷超6%消耗警戒降傷20%→40%/主將時前2回合37.5%→75%機率鏡射控制)完全吻合, BLOCK_CONSUME_THRESHOLD(=START_TROOP×6%)全域常數確認即為本戰法「6%」門檻的來源。 | — |
| 15 | 橫掃千軍 | ③(已精確) | coef1(100%,滿級, n=3全體)+stun(rate0.3 ifTargetHas:[disarm,silence])逐句核對本文「對敵軍全體造成50%→100%兵刃傷害,若目標已處於繳械或計窮狀態則有20%→30%機率使目標處於震懾狀態」完全吻合。批89已就「逐目標獨立判定」措辭覆核並誠實記錄維持全域單次擲骰不修改的理由(本文無「依次」等逐一判定字眼佐證)。 | — |
| 16 | 權僭九鼎 | ③注記過期(引擎已支援, 舊揭露文字過期) | effects[0](heal ofDamage0.12 scale:command rate:0.5 stealFromHealed:true)實際已帶`rateScale:"command"`(即機率分量已隨統率動態縮放), 但_note末段「殘留(誠實揭露)」段落仍聲稱「機率分量(25%→50%)受統率影響本身無法疊加縮放…現取滿級值0.5不做動態縮放」——複查healedFor()確認消費e.rateScale(批59「權僭九鼎「機率(受統率影響)」…首次使用此通道的屬性縮放」明確以本戰法為建置動機), 此欄位應是後續某批靜默補上但未回頭訂正這段殘留揭露文字。本批訂正stale文字(行為本身無需改動, scaleAtPrep刻意未加維持批113既有裁決範圍)。 | — |
| 17 | 武鋒陣 | ①真建得出(現有原語升級) | 本文「偶數回合使兵種適性較高的副將造成傷害提高7.5%→15%（可疊加）」——批23_note已誠實揭露「可疊加」被引擎e.when重複觸發時透過push_add同src刷新(非疊加)簡化掉。複查引擎, amp+e.stackKey(對稱本chunk淵然難測「可疊加3次」precedent)為既有原語, 補`stackKey:true`+`maxStacks:4`(4=8回合戰鬥中偶數回合2/4/6/8共4個可能觸發點, 結構性上限)。行為級驗證: round2/4/6/8共4次觸發後疊至0.60(4×0.15), 單次觸發僅0.15(sgz.py demo()斷言#464)。 | 中(真建得出, 現有原語升級零新增) |
| 18 | 江東猛虎 | ③(已精確) | taunt(n2 sameTargets)+mitig(ifLeader normalOnly scale:force)逐句核對本文(63%→126%兵刃傷害+嘲諷2回合/主將時普攻傷害降低10%→20%持續2回合)完全吻合, 批29 B已就ifLeader/normalOnly兩維度從近似升級為精確建模。 | — |
| 19 | 沉斷機謀 | ③(已精確, user截圖裁決優先) | stat×2(mult0.7固定值 sameTargets)逐句核對批77 user遊戲截圖權威裁決(「156%=Lv10滿級值確認正確」+「使敵軍群体統率智力降低30%,持續2回合,全文無受智力影響字樣→固定量非scale」+「全文無禁療語意, 不加healblock」)完全吻合。grok flag mult:0.7疑似杜撰為已裁定誤報(screenshot-confirmed固定值)。批84-85曾誤將此裁決洗回舊版, 批89已發現漂移並補回, 本次複核確認現狀穩定無殘留漂移。 | — |
| 20 | 深藏若虛 | ③(已精確) | heal(timesRandom[1,3])+mitig×2(base0.2 ifTargetHasNot控制族 / topup0.35 ifTargetHas控制族, 皆everyRound+rateScale:intel)逐句核對本文(每回合1-3次治療19.5%→39%/17.5%→35%機率降傷10%→20%, 控制狀態下基礎值提升至17.5%→35%)完全吻合, 批90已補回批89漏帶的rateScale:intel欄位。 | — |
| 21 | 深謀遠慮 | ③(已精確) | convertNormal(coef1.2 kind:intel真轉換普攻)+heal(ofDamage0.12 when dealtDamage dmgType:intel casterIsLeader:true)逐句核對本文(我軍主將普攻轉謀略傷害120%/治療我軍單體傷害量12%)完全吻合, 批76已同時解決「額外攻擊近似轉真轉換」+「coef硬編碼1.0吃掉120%」+「傳承持有者由副將持有時錨點錯位」三個歷史缺口。 | — |
| 22 | 淵然難測 | ③(已精確) | amp(val0.06 scale:command stackKey maxStacks3)+disarm/silence(ifSelfStatCompare force vs intel互斥分支, once)逐句核對本文(25%→50%機率(主將時30%→60%)使傷害來源受到傷害提升3%→6%,可疊加3次;首回合觸發時依武力智力高低二選一控制)完全吻合, rateLeader:0.6死欄位問題(批C)/if/else互斥分支(批K(A))皆已解決。 | — |
| 23 | 濟貧好施 | ③(已精確) | stat(addOfCasterStat0.4 excludeSelf when:rounds2)+stat(mult0.6 when:rounds2)+heal(coef2.84 when:from3until5)+mitig(val0.26 scaleAtPrep when:from3until5)逐句核對本文(第2回合移交40%屬性給兵力最低友軍,自身剩60%/第3-5回合每回合治療284%並降傷26%)完全吻合, 批106已完整重建(addOfCasterStat平移語意/mult:0.6非杜撰而是1-0.4算術/回合窗when精確化三項修復)。grok flag mult:0.6疑似杜撰為已裁定誤報。 | — |
| 24 | 火熾原燎 | ③(已精確) | dot(coef0.56 kind:intel dur2)+extraHits(coef1.18 phys ifTargetHas:dot)逐句核對現行更新版本文(2022-05-11更新增強, 28%→56%/59%→118%)完全吻合(取現行定稿高值118%非原始版本96%)。 | — |
| 25 | 燕人咆哮 | ③(已精確) | coef1.04(104%,rounds2&4)+stat(command mult0.5 ifTargetHas:[disarm,silence])+whenLeader(rounds6)+coefWhenLeader(0.88)逐句核對現行更新版本文(2023-09-13更新增強)完全吻合。批D發現的「whenLeader延伸但coef無法切換數值」歷史bug已於批52(coefWhenLeader接線)+批125(自帶審計確認)徹底解決, 現狀無殘留。 | — |

---

## 新原語清單(本chunk)

**無新增原語**——本chunk所有判①修復(形一陣/扶危定傾/校勝帷幄/武鋒陣)全數複用既有已存在的原語組合(`when.from`+`amp/mitig`的`stackKey`/`maxStacks`, `rateScale`+`scaleAtPrep`), 純屬「原語已存在, 資料未跟進」的維護滯後修復, 零引擎新增能力需求。

**引擎行為修復(非新原語, 修正既有通用機制的隱藏bug)**: `applyEffects`/`apply_effects`通用eRate前置閘門新增`k!=="preDmgHook"`排除(對稱既有`k!=="capture"`precedent) —— 見#7挫銳詳述。engine.js第4632行/sgz.py第5094行, 雙引擎對稱修復。

## 驗收(全綠)

- `python lint_tactics.py`: 總違規數0(輸出scratchpad/_b149_lint.txt)。
- `python lint_tactics.py --selftest`: 通過206/206(輸出scratchpad/_b149_lint_selftest.txt; 首次執行曾遇R41單筆Monte-Carlo雙引擎行為分歧閾值臨界失敗, 重跑3次皆206/206通過, 確認為既有隨機性parity check的統計噪音, 與本批改動無關, 非回歸)。
- `python sgz.py test`: exit 0, 含既有#1-459全數斷言+本chunk新增#460-464(輸出scratchpad/_b149_test.txt)。過程中發現並修復1處連帶回歸: 批134既有斷言#416(揮兵謀勝block經驗機率)因本批新增rateScale:intel而語意過期(舊斷言假設固定0.6/0.7, 測試caster張飛智力偏低32.78), 已訂正為使用`rate_scale_of()`動態計算期望值。
- `node --check docs/engine.js`: 通過。
- `node scratchpad/_b149_smoke_js.js`: 20場隨機對局+5筆chunk5判①/真bug行為級直接驗證(對稱sgz.py斷言#460-464, 含挫銳掛鉤註冊可靠性N=200獨立trial), 全數OK, 零崩潰, ok=43 fail=0(輸出scratchpad/_b149_smoke_js_out.txt)。

## 斷言範圍

sgz.py demo()斷言#460-464(接續批148既有#459), 每筆判①/真bug至少1條可失敗斷言, 逐一以mutation test驗證(暫時撤除fix重跑test確認assert會炸, 再還原):
- #460(形一陣): mutation撤除`when.from:4`後, 前置欄位斷言立即失敗。
- #461(挫銳): mutation撤除`k!="preDmgHook"`排除後, 掛鉤註冊可靠性斷言(a)在N=400獨立trial下失敗269/400(較固定seed版本更可靠偵測, 舊版單一seed曾意外測不出此regression, 已改良為多trial統計檢測)。
- #462(扶危定傾): mutation撤除`scale`+`scaleAtPrep`後, 前置欄位斷言立即失敗。
- #463(校勝帷幄): mutation撤除`scale`+`scaleAtPrep`後, 前置欄位斷言立即失敗。
- #464(武鋒陣): mutation撤除`stackKey`+`maxStacks`後, 前置欄位斷言立即失敗。

## grok預審(_b147_grok_B_numeric_audit.json)核實率

本chunk 25筆中grok共標記missing(低位值缺失)約60項+suspicious(疑似杜撰)9項, 逐一對本文覆核後**全數為已知誤報模式**(0處真數值杜撰), 但複核過程中意外揪出3處**真bug/真缺口**(非grok本身標記出的, 是本批人工深度覆核+行為級測試額外發現的)——形一陣的「該效果結束後」時序遺漏(#1)、挫銳的引擎層雙重擲骰(#7, grok的val:1嫌疑方向雖不是真正的bug所在, 但引導出更深層的複核)、文武雙全的「疊滿5次額外獎勵」完全遺漏(#10)。suspicious類9項(揮兵謀勝prob:0.5/沉斷機謀mult:0.7×2/其餘忠勇義烈系已於前批裁定)複核後皆為已知模式(滿級值/教義值/screenshot裁決/topup算術/結構性EV代理值), 已在各自項目補強揭露文字。

grok本批對B類近似筆的預審誤報率延續前批高水準(missing類全數已知模式, suspicious類全數有明確推導依據), 但**本批的真發現全部來自grok未標記到的維度**(語意結構性缺口/引擎行為級bug), 顯示純數值比對型預審對「機制半邊缺失」與「引擎共用邏輯的隱藏交互作用」兩類問題天生盲區, 需人工逐句語意覆核+行為級mutation test互補。

## 卡住待裁項

無新增卡點需user裁決。

## 附帶觀察(供統籌參考, 非本批動作項)

1. **挫銳引擎bug的擴散範圍**: 本批發現的`k=="preDmgHook"`+`e.rate`雙重擲騎bug是**引擎共用邏輯層級**的缺陷, 不限於挫銳本身。全庫掃描確認另1筆同款組合——捨身救主(SP典韋自帶)的`doubleTrigger`子效果(`rate:0.35`)——同樣受益於本批修復(sgz.py既有斷言全數維持通過, 無回歸, 但行為本身應已同步修正)。若未來有機會針對捨身救主逐句覆核, 可將此發現列入前置知識(該筆非本批25筆範圍, 未主動觸碰其資料)。
2. **揮兵謀勝heal/counter段的block事件掛鉤缺口**(#8判②部分)與**文武雙全的疊滿觸發查詢缺口**(#10判②)性質相近: 皆需要「引擎新增細粒度事件/查詢能力」而非資料層可解, 建議未來若要專批處理「block消耗/到期事件掛鉤」或「stat+stackKey疊層對外查詢」這類正交的引擎能力擴充時, 可一併檢視是否有其他戰法能共同受益(降低分攤成本)。
3. **測試方法論心得**: 本批#460-464的實作過程中發現, 純粹的**靜態JSON欄位比對**(即使配合user裁決/grok預審)無法揭露#7挫銳這類「資料本身正確, 但引擎共用邏輯的交互作用導致實際行為錯誤」的bug——唯有**行為級mutation test**(反覆執行fresh-unit trial統計實際觸發率)才能發現。建議後續chunk審查對preDmgHook/其餘經由通用eRate閘門派發的機率類k-type效果, 額外做一輪「掛鉤實際是否無條件註冊成功」的行為級抽查(而非僅信任資料欄位語意正確即代表行為正確)。
