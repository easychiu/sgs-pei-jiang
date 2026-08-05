# 禁近似戰役 · 批166 chunk8 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk8_pass1.md`)涵蓋的15筆戰法(pool第106-120筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **B錨插隊(agy 2026-08-05查證日版wiki「才気煥発」, 統籌已審)**: 鋒芒畢露——馬忠頁+S指揮戰法頁,
  「自軍全体が準備戦法を発動する前に、75%の確率で7.5%→15%の会心・鬼謀効果を獲得する。2回重ねがけ
  可能。2ターンの間持続」。到貨後B錨解除, 併入本批A建落地。

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 106 | 連環計 | C清 | **維持C** | 驗證無殘留 |
| 107 | 鋒芒畢露 | B錨(P0) | **B錨落地** | wiki到貨全文重建: critUp stackKey+prepStart真疊層 |
| 108 | 錦囊妙計 | C清 | **維持C** | 驗證無殘留 |
| 109 | 鎮扼防拒 | A建×3 | **落地** | rateScale×3+guard新原語prefer_sub_exclude_self+alsoApply同一guard綁定 |
| 110 | 鐵騎驅馳 | A建×1(結構重建) | **落地** | activeFired反應式+ifStatCompare troop新特例+stackKey |
| 111 | 陷陣營 | A建×1 | **落地** | ifLeaderIsScale+ifLeaderIsRateScale高順雙scale疊乘 |
| 112 | 陷陣突襲 | A建×2 | **落地** | chargeOnly新原語+消除雙95%重疊結算 |
| 113 | 離月 | C清(曲線殘留) | **維持C** | overflowDiv/intelPlusCharm曲線族_est維持不動 |
| 114 | 雲聚影從 | A建×1 | **落地** | redirectPre.grantEffects新原語+jiuJi新增who:self分支 |
| 115 | 靈機一動 | A建×1 | **落地** | 補stat:charm段(魅力已入eff()管線, 純資料) |
| 116 | 青州兵 | A建×3 | **落地** | counter n:2真隨機+ifLeaderIsScale(曹操)+healScaleByTeamDmgTaken新原語 |
| 117 | 韜心惑敵 | A建×2 | **落地** | silence新增ratePerTarget+rateCompare/amp三閘(activeOnly+when+ifStatCompare+scaleCompare) |
| 118 | 顧盼生姿 | A建×1 | **落地** | stats陣列補charm |
| 119 | 飛熊軍 | C清(曲線殘留) | **維持C** | overflowDiv曲線族_est維持不動 |
| 120 | 高櫓連營 | A建×1 | **落地** | extraRate+extraRateScale新count-roll通道取代nMax均勻 |

**pool.json**: 沿用chunk1-7慣例不寫回(唯讀快照)。

---

## A建落地(10筆戰法)

### 1. 鎮扼防拒(A1+A2+A3)

**A1**: redirect/heal(併入alsoApply後)/dispel三效果補`rateScale:"intel"`——純資料, 消費端既有通用eRate通道(零新增)。

**A2**: 新guard值`"prefer_sub_exclude_self"`——「我軍單體(優先鎖定自身以外的副將)」, 對稱既有`random_sub`但額外排除caster自己(random_sub候選池未排除caster, caster若恰為副將可能選中自己)。三層fallback: (1)副將且非caster的存活者隨機挑一; (2)找不到時任何非caster的存活友軍; (3)全隊僅剩caster自己時落回caster(對稱random_sub「找不到轉嫁對象則不轉嫁」安全側收斂)。

**A3**: 新效果級欄位`e.alsoApply`(陣列)——redirect命中guard後, 就地(inline)以guard為caster、沿用本次已通過的判定(`rateChecked:true`, 不重新擲骰)套用子效果陣列(heal, who:"self")。使援護(redirect)與休整(heal)精確綁定同一位guard、共用同一次50%骰, 取代舊版兩效果各自獨立`n:1`選標可能選中不同人的近似。取代舊版獨立effects[1](heal)。

### 2. 鐵騎驅馳(A1, 結構性重建)

反應式統率debuff重建, 取代舊版prep全體一次性`mult:0.85` EV近似(已移除)。

- `when:{on:"activeFired",who:"ally"}`(我軍全體發動主動或突擊戰法後, 既有原語, charge路徑亦含在內)
- `n:1+randomTarget`(隨機敵1人)
- `ifStatCompare:{stat:"troop",op:"gt",vs:"leader"}`——**新增絕對兵力比較特例**(對稱既有`stat==="hpPct"`分支, 直接讀`u.troop`裸值而非百分比)。op方向: `statCompareOk`比較語意為「參照方(vs:leader=我軍主將) op 目標」, 「該敵軍兵力低於我軍主將」= 主將troop > 目標troop, 故op須為`"gt"`(**首版誤寫op:"lt", 經直接單元測試發現方向反了, 已訂正**, 見「已知殘留/踩坑記錄」)。
- `stackKey+perStack:0.15+dur:3`(每次-15%可疊加, 對稱既有stat+stackKey mult族/傲睨王侯precedent, 無maxStacks上限——本文未寫封頂, 依0.95下限保護防止全屬性歸零)

### 3. 陷陣營(A1)

新效果級欄位`e.ifLeaderIsScale`/`e.ifLeaderIsRateScale`({names,scale,scaleDiv})——「若高順統領,則觸發率和治療率將額外受統率影響」。條件式**疊乘**(非topup疊加值)一個「額外」scale係數: ifLeaderIsScale作用於heal的hcoef(magnitude), ifLeaderIsRateScale作用於`onHitEffectTacs`評率段落的evRate(觸發機率)。僅在caster所屬隊伍主將的具名武將match時生效, 對稱既有`e.scaleIfLeaderIs`(critUp覆寫式縮放)但這裡是「疊乘在原有scale之上」而非「覆寫取代」——原文用詞「額外受...影響」暗示疊加一層縮放。乘積斜率沿用全域SCALE_G預設(曲線殘留, 待戰報校準)。

### 4. 陷陣突襲(A1+A2)

**A1**: 頂層新增`t.chargeOnly:true`(新原語, 對稱activeOnly/nativeOnly族)——「自身成功發動突擊戰法後」精確限定僅突擊(非任意主動)觸發。搭配新增`u._lastFireKind`(engine.js)/`u._last_fire_kind`(sgz.py)標記: `runChargeWithRecast`/`_run_charge_with_recast`尾端標記`"charge"`, fight()主迴圈`t0.type==="active"`分支標記`"active"`, `activeFiredFor`/`active_fired_for`戰法級迴圈新增閘門`if (t.chargeOnly && u._lastFireKind !== "charge") continue;`。取代舊版activeFired亦吃任意主動成功的過寬近似。

**A2**: 移除舊`extraHits[0]`(who:"sameTarget", coef:0.95)——與頂層`t.coef:0.95`在同一次activeFired派發中對同一目標重複結算(雙重95%)。頂層coef段本身已是「對目標發動1次兵刃攻擊」的完整精確落地, extraHits[0]純屬冗餘複本, 刪除即消除雙重結算(純資料變更, 零引擎改動)。extraHits[1](R2+額外攻擊段)維持不動。

### 5. 雲聚影從(A1)

`preAttackHook`效果新增陣列欄位`e.grantEffects`(新原語)——「使…武將獲得反擊效果和急救狀態, 持續1回合」精確表達僅授予「本次真正代承的guard」, 取代舊版effects[1](counter who:ally targetSel:maxForce, 常駐隊級)與effects[2](heal on:damaged, 未綁代承窗)兩段獨立常駐效果(已移除)。

實作: `doNormalAttack`/`do_normal_attack`的`redirectPre`消費分支, guard確定後就地(inline)以guard為caster、沿用本次已通過的preAttackHooks判定(不重新擲骰)套用子效果陣列: (a)`counter`(反擊, dur:1僅guard本人); (b)`jiuJi`(急救授予窗, dur:1)。

`jiuJi`原語**新增`e.who==="self"`特例分支**(對稱既有who:"self"全庫慣例, dests=[caster]單體早退)——舊版jiuJi恆定「隨機挑n名友軍」(草船借箭專屬邏輯), 無法精確鎖定guard本人, 補此分支後grantEffects才能精確授予guard(而非隨機池)。

急救的實際治療段: 新增effects[1](heal, requireJiuJi:true, when:{on:"damaged",who:"ally"})沿用**既有**jiuJi/requireJiuJi廣播機制(草船借箭precedent, 零新增消費端)——本效果掛在雲聚影從持有者自己身上, 廣播監聽"ally"受傷, eventTarget=實際受傷的guard, requireJiuJi閘門確保只有effects[0]剛授予jiuJi窗的guard才會被治療。rate:0.3(滿級30%)+rateScale:force+coef:1.0(滿級100%)+scale:force, 精確表達「受到傷害時,有15%→30%機率恢復自身兵力,治療率50%→100%,受武力影響」。

### 6. 靈機一動(A1, 純資料)

補`stat:charm`段——魅力已於chunk7批165併入`eff()`通用讀法, 舊「charm僅供scale查表不進eff()」架構否決過期。零引擎改動。

### 7. 青州兵(A1+A2+A3)

**A1**: counter段`who`改`"ally"`+`n:2`(對稱既有hasEN族真隨機2人選標), 取代舊版`who:"subs"`(固定副將2人, 排除主將被選中的可能性——本文「我軍群體(2人)」未限定必為副將)。

**A2**: 新增`e.ifLeaderIsScale`(同陷陣營同款原語)——曹操統領時治療率額外疊乘command縮放。

**A3**: 新增`e.healScaleByTeamDmgTaken`({div})——新原語, 「總治療率...額外受敵軍造成傷害影響」。我軍全體「敵軍已對我方造成的累計傷害」(逐盟友`dmgAccum`/`dmg_accum`加總, 既有累計器)代入治療倍率`mult=1+teamDmg/div`, div=10000為_est佔位曲線常數(骨架已真建, 待戰報校準)。

### 8. 韜心惑敵(A1+A2)

**A1**: silence效果新增`ratePerTarget:true`(逐目標各自獨立擲骰, 取代舊版整段效果單一次骰的近似, 精確表達本文「每個目標獨立判定」)+`rateCompare:{stat:"intel"}`——**新原語**, 泛化既有`resolveEnemyLeaderAction()`內部同名欄位(威武並昭「受雙方速度差影響」)至通用`perTgtRate`逐目標機率通道: 每個目標各自依「施放者vs該目標」智力差(`scaleCompareOf`)縮放本次判定機率。

**A2**: amp效果三閘精確化——`activeOnly:true`(限「主動戰法傷害」, 既有原語)+`when:{rounds:[2]}`(第2回合單次施加, dur:3涵蓋R2-R4)+`ifStatCompare:{stat:"intel"}`(預設op:gt vs:caster, 目標智力低於自身才成立)+`scaleCompare:{stat:"intel"}`——**新原語**, 對稱既有`t.scaleCompare`/`eh.scaleCompare`族但這裡是效果級val本身: amp的v在per-dest迴圈(`for u of dests`)內逐一計算, 天然可讀到「本次這個u」, 補上「施放者vs本次這個目標」智力差縮放magnitude, div沿用全域預設350曲線殘留。

### 9. 顧盼生姿(A1, 純資料)

`stats`陣列補`"charm"`——魅力已入eff()管線, 舊架構否決過期(同靈機一動)。零引擎改動。

### 10. 高櫓連營(A1)

頂層新增`t.extraRate:0.5`+`t.extraRateScale:"force"`(**新count-roll通道**), 取代舊版`nMax:3`均勻擲骰(`cnt=n+randint(0,nMax-n)`固定50/50無scale)——精確表達「每回合發射2次,有50%機率(受武力影響)額外發射1次」: `cnt = n + (單次判定<extraRate×rateScaleOf(force)?1:0)`, 高武力時額外發射機率高於基礎50%。接線於fight()主迴圈「ammo限制本回合發射次數」前的cnt計算段(帶ammo族的既有精確落點, 與nMax互斥, 未帶extraRate時完全維持原行為)。

---

## B錨落地(1筆, wiki到貨)

### 11. 鋒芒畢露(wiki: 才気煥発)

**wiki引文**(agy 2026-08-05, 馬忠頁+S指揮戰法頁, 統籌已審): 「自軍全体が準備戦法を発動する前に、75%の確率で7.5%→15%の会心・鬼謀効果を獲得する。2回重ねがけ可能。2ターンの間持続」

**落地**: 雙critUp(會心phys/鬼謀intel)——val取滿級15%(每疊1層), rate:0.75(僅標effects[0]/lead, 與effects[1]共用同一次prepStart判定), stackKey+maxStacks:2(可疊2次, 滿級疊滿30%), dur:2(持續2回合)。觸發時點沿用既有`when:{on:"prepStart",who:"ally"}`(批58落地, 精確對應「準備戦法を発動する前に」)不變, 消費端沿用既有`k==="critUp"&&e.stackKey`分支(逆鱗precedent, 零引擎改動)。取代舊版雙critUp val:0占位+_todo(缺乏原文佐證的_est已棄, 全面精確重建)。

---

## C清4筆結果

連環計、錦囊妙計、離月(曲線殘留豁免)、飛熊軍(曲線殘留豁免)——逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無強制A建/B錨缺口殘留, pass1判定屬實, 本批不動code。

---

## 新原語/引擎擴充彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `ifStatCompare` stat:"troop" | 鐵騎驅馳 | **小擴** | 絕對兵力比較特例(對稱既有hpPct分支), engine.js/sgz.py statCompareOk同步新增 |
| `e.rateCompare`(泛化至perTgtRate通道) | 韜心惑敵A1 | **新原語泛化** | 對稱既有resolveEnemyLeaderAction內部同名欄位, 泛化至applyEffects()通用perTgtRate逐目標機率過濾迴圈 |
| `e.scaleCompare`(效果級val, amp分支) | 韜心惑敵A2 | **新原語泛化** | 對稱既有t.scaleCompare/eh.scaleCompare族, amp per-dest迴圈內逐目標magnitude縮放 |
| `guard:"prefer_sub_exclude_self"` | 鎮扼防拒A2 | **新guard值** | 對稱既有random_sub, 額外排除caster自己, 三層fallback |
| `e.alsoApply`(陣列, redirect族) | 鎮扼防拒A3 | **新原語** | guard確定後就地inline套用子效果, 同一次骰同步授予 |
| `t.chargeOnly`(戰法級)+`u._lastFireKind`標記 | 陷陣突襲A1 | **新原語** | activeFiredTacs戰法級迴圈新增閘門, 精確區分主動/突擊觸發來源 |
| `h.grantEffects`(preAttackHook.redirectPre) | 雲聚影從A1 | **新原語** | guard確定後就地inline套用子效果 |
| `k:"jiuJi"`+`e.who==="self"` | 雲聚影從A1 | **既有原語擴充** | 新增who:"self"特例分支, 精確鎖定caster本人而非隨機挑n人 |
| `e.ifLeaderIsScale`/`e.ifLeaderIsRateScale`(heal) | 陷陣營A1/青州兵A2 | **新原語** | 條件式疊乘額外scale係數(magnitude/rate), 對稱既有ifLeaderIs但是疊乘非topup |
| `e.healScaleByTeamDmgTaken`(heal) | 青州兵A3 | **新原語** | 我軍全體累計受敵傷害代入治療倍率(div _est佔位) |
| `t.extraRate`+`t.extraRateScale`(取代nMax均勻) | 高櫓連營A1 | **新count-roll通道** | 主fire迴圈cnt計算段新增, 與nMax互斥 |
| `stat:"charm"`/`stats`陣列補charm | 靈機一動/顧盼生姿 | **純資料**(消費已通) | chunk7批165魅力入eff()通用讀法 |

---

## 已知殘留(誠實揭露, 非本批可解)

1. **陷陣營高順雙scale/青州兵曹操雙scale乘積斜率**: 沿用全域SCALE_G預設曲線, 無官方戰報錨點佐證具體斜率是否應為乘積而非其他複合形式, 骨架已真建, 精確曲線待未來實測樣本校準。
2. **青州兵healScaleByTeamDmgTaken.div=10000**: _est佔位常數(沿用離月/飛熊軍overflowDiv同量級預設), team-wide累計情境未針對隊伍規模重新校準, 曲線殘留, 待戰報樣本反解真實除數。
3. **韜心惑敵scaleCompare/rateCompare的div=350曲線斜率**: 沿用全域預設(神機妙算等既有precedent同斜率), 未針對本戰法獨立實測驗證是否同一曲線, 曲線殘留。
4. **陷陣突襲頂層type:"passive"+coef+rate:1近似**: 沿用批31 A既有結構性決策不動(取代理想的type:"charge"擲骰通道, 需要「主體展開成passive常駐buff+附掛偽charge子戰法傷害段」雙態機制, 目前無此通用原語), 本批僅解決chargeOnly觸發條件與雙95%重疊兩項真缺口, 此項既有近似維持不動, 與pass1工單範圍一致。
5. **鐵騎驅馳stackKey無maxStacks上限**: 本文未寫疊加封頂, 依引擎既有0.95下限保護(全屬性歸零防護)兜底, 若未來wiki/戰報顯示應有明確上限可再補。

---

## 踩坑記錄(供未來批次參考)

- **鐵騎驅馳ifStatCompare方向**: 初版誤寫`op:"lt"`(直覺按「目標兵力<主將」字面順序寫), 但`statCompareOk`的比較語意固定為「參照方(ref) op 目標(target)」, `vs:"leader"`時ref=我軍主將——「目標兵力低於主將」須表達為「主將(ref) > 目標」, 即`op:"gt"`。經直接呼叫`apply_effects`單元測試(非僅結構斷言)才發現此方向性錯誤, 印證「僅檢查欄位是否存在」不足以捕捉方向性語意錯誤, 必須搭配實際行為驗證。已於engine.js/sgz.py資料層訂正(op:"gt"), 斷言#537/JS smoke #537同步更新。
- **redirect/preAttackHook等everyRound效果的測試呼叫**: 直接呼叫`apply_effects`/`applyEffects`測試redirect(帶`everyRound:true`)時, 必須傳入`ownTurn:true`(JS: `{ownTurn:true}`)才能通過函式頂端「everyRound效果僅在healOnly/ownTurn/broadcastOnly呼叫路徑放行」的閘門, 且該閘門內的機率骰**不受**`rateChecked:true`影響(everyRound分支有自己獨立的evRate擲骰邏輯, 不讀rate_checked旗標)——測試若要隔離「選標/綁定邏輯」與「觸發率」兩件事, 需用rate:1.0的效果複本消除隨機性, 避免統計性斷言在正常擲骰下偶發失敗。
- **do_normal_attack/doNormalAttack孤立呼叫**: 若之前的demo()流程已呼叫過`fight()`, 模組層級的`_FIGHT_CTX`會殘留舊隊伍的allies_of/foes_of閉包——孤立呼叫`do_normal_attack`/`doNormalAttack`測試前必須手動覆寫`_FIGHT_CTX["allies_of"]`/`["foes_of"]`(或JS: `setFightCtxForTest`)為本次測試自建的隊伍對應, 否則會讀到完全無關的舊隊伍資料(對稱既有#202/#249測試precedent, 本批#540/JS smoke #540初版未做此隔離, 曾誤判guard/counter授予失敗)。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#535-545**(11組), 詳見對應區塊。核心驗證手法:
- 鋒芒畢露(#535): `apply_effects`直接呼叫3次比較累計會心值0.15→0.30→封頂0.30(stackKey疊層+maxStacks封頂)。
- 鎮扼防拒(#536): 200次(rate:1.0複本隔離觸發率統計特性)試驗確認guard恆排除caster自己+alsoApply精確綁定同一guard。
- 鐵騎驅馳(#537): ifStatCompare過濾正確性(100次試驗低兵力敵軍100%命中/高兵力0%命中)+stackKey疊層精確倍率驗證(0.85→0.7225)。
- 陷陣營(#538): heal直接呼叫比較高順vs非高順magnitude差異(ifLeaderIsScale疊乘)。
- 陷陣突襲(#539): 對稱#529手法, 註冊marker charge/active戰法+`fight()`端到端+`stat`統計bucket讀取fires計數, 比較charge路徑(觸發)vs active路徑(chargeOnly擋下)。
- 雲聚影從(#540): 對稱#202/#249手法, 直接呼叫`do_normal_attack`(手動覆寫`_FIGHT_CTX`)驗證grantEffects僅guard獲得, +jiuJi新增who:"self"分支獨立驗證。
- 靈機一動(#541): `apply_effects`直接呼叫驗證eff("charm")提升。
- 青州兵(#542): 100次試驗counter n:2主將偶被選中+heal直接呼叫比較曹操疊乘/累計傷害疊乘。
- 韜心惑敵(#543): 200次試驗智力差距對計窮率的影響(rateCompare)+amp直接呼叫比較低/高智力目標命中差異(ifStatCompare)。
- 高櫓連營(#544): 直接呼叫`rate_scale_of`比較低/高武力額外發射機率(不透過完整fight()隔離測試extraRate公式本身)。
- 端到端(#545): `fight()` 30次同場掛載10筆A建+1筆B錨戰法零崩潰。

**連帶修復的既有測試**(結構性變動導致的必要更新, 非新增缺陷):
- `sgz.py` demo() #374(顧盼生姿stealStat.stats斷言): 舊斷言假設三維(force/intel/command), 本批A1補charm後改四維斷言。
- `sgz.py` demo() #375c/d(混合敵隊male-only測試): 舊斷言假設charm維不應出現在victim的stat_adds(批97評估未建), 本批A1落地後charm維真正被消費, 改為斷言charm維應出現。
- `sgz.py` demo() #377a/b(魅力縮放生效測試): 舊版在apply_effects呼叫**後**才讀`scale_of(caster,"charm")`, 但本批A1新增charm偷取後caster自身也會在同一次事件內收到charm加成, 使呼叫後的scale_of讀到已墊高的charm值——改為呼叫**前**先快照scale_of, 避免「事前/事後」兩個不同縮放係數互相比較的錯位。
- `sgz.py` demo() #415(鎮扼防拒heal/dispel數值斷言): heal已併入redirect.alsoApply(取代舊版獨立top-level heal效果段), 斷言改由`redirect415["alsoApply"]`取得heal效果物件; dispel新增rateScale:intel後, 415b機率收斂測試改用`rate_scale_of(滿寵,intel)`動態算出期望值(取代死板0.55)。

**JS smoke對稱**: `scratchpad/_b166_smoke_js.js`(50項check, 全綠), 手法對稱sgz.py, 額外使用`SGZ.setFightCtxForTest`(對稱sgz.py手動覆寫`_FIGHT_CTX`)隔離#540的孤立`doNormalAttack`呼叫, `trace()`回傳的`r.stats[].rows[].fires`欄位讀取陷陣突襲觸發計數(對稱sgz.py `u.stat[tag]["fires"]`)。

既有回歸套件重跑確認零回歸: `_b165_smoke_js.js`(46/46)、`_b164_smoke_js.js`(50/50)、`_b163_smoke_js.js`(29/29)、`_b162_smoke_js.js`(37/37)。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b166_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗(含R20漂移偵測全綠) | `scratchpad/_b166_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#535-545) | exit 0, 全數通過 | `scratchpad/_b166_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過(未修改, 無需gate同步; grep確認未引用任何本批新欄位) | — |
| `node --check docs/app.js` | 通過 | — |
| `python -m py_compile sgz.py lint_tactics.py` | 通過 | — |
| `python -c "json.load(...)"`(tactics_parsed.json) | 通過 | — |
| `node scratchpad/_b166_smoke_js.js` | ok=50 fail=0 | `scratchpad/_b166_smoke_js_out.txt` |
| 既有回歸套件(165/164/163/162) | 46/46, 50/50, 29/29, 37/37 全綠 | — |
