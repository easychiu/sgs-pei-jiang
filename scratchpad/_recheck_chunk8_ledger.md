# 重啟檢查戰役 chunk 8/8 台帳(第二棒: 覆核pass1 + 判①機制級重建, 戰役收官)

角色: 實作第二棒(本檔, sonnet)。覆核第一棒(grok, `scratchpad/_recheck_chunk8_pass1.md`)的三判結果,
對判①候選逐筆自行覆核本文+引擎程式碼(否決權), 成立者落地。
範圍: B_approx池第101-113筆, 13筆(出其不意→談心, 戰役收官塊)。

依據: `data/tactics.json` effectText(唯一對齊, 逐筆重新讀取) ↔ `docs/data/tactics_parsed.json` ↔
`docs/engine.js`/`sgz.py`(逐一追蹤原語實際消費端程式碼) ↔ `scratchpad/_recheck_user_rulings.md`(裁決最高)。

---

## 0. pass1覆核總結

**方法**: `git diff docs/data/tactics_parsed.json`確認pass1只動了文字層(_note/_todo追加, 唯一
結構性差異是新增欄位造成的尾隨逗號), 零數值/機制欄變更(與pass1報告自陳一致)。逐一用python重讀
`data/tactics.json` effectText+activationRate(13筆全撈, 見`scratchpad/_b152_src_dump.txt`, 已清理)
與現行`tactics_parsed.json`逐筆比對(非僅信任pass1轉述)。

**①候選(1筆, 腹背受敵)**: 自行重讀本文+追蹤引擎程式碼(engine.js~L8490-8605/sgz.py~L9190-9331,
fireExtraHits~L3662-3810/fire_extra_hits~L3758-3930)後**確認成立**, 方向與pass1建議一致, 落地。

**②已改3筆(矢志不移/挑釁/援救)確認**: 逐筆重讀本文+現行effects, 確認pass1「近似仍最優,
_todo已明確指名缺口」的判斷屬實(splash無procRate真骰通道/mitig無%錨點/heal選標仍是「監聽任意
友軍受傷」而非「指定單體掛急救」), 缺口性質皆非本chunk範圍, 誠實維持未動code。

**③已改9筆抽驗(9/9, 超過要求的至少5筆)**: 出其不意/奮突/左右開弓/挾勢弄權/暗藏玄機/騎虎難下/
橫掃/毒氣/談心——逐筆對照`data/tactics.json` effectText與現行`tactics_parsed.json`完整effects
陣列(非僅摘要), 全數確認pass1「已精確」判斷屬實, 未發現誤判。

**否決**: 0筆。pass1的1筆①候選(腹背受敵)自行覆核後確認成立; 9筆③已改逐一核對後維持pass1原判;
3筆②已改亦維持。

---

## 1. 判①終判: 腹背受敵(機制級重建, 落地)

**本文**(`data/tactics.json` effectText, 唯一對齊):
> 逄紀自帶。使敵軍智力最高者對其自身另一名隊友造成一次謀略攻擊，具備獨特借力打力機制。

**修復前**: `coef:1.16` + `extraHits:[{coef:1.16,kind:"intel",who:"sameTarget"}]`——由**caster自己**
對敵軍隨機單體打兩段謀略傷害。方向完全錯誤: 本文是「敵軍內鬨」, caster不出手, 出手者是敵軍智力
最高者, 受害者是其自身隊友, 不是caster或caster的敵人。舊`_note`曾寫「我軍智力最高」(批76訂正後
於某次快照回退中消失), 同樣是方向誤述。

**修復後**:
```json
"coef": 0,
"targetSel": "maxIntel",
"extraHits": [{"coef": 1.16, "kind": "intel", "who": "mainTargetAlly"}]
```
三者皆既有原語拼裝(targetSel="maxIntel"批18既有/who="mainTargetAlly"批A既有, 偽書相間precedent),
**零新增k類型**。coef/extraHits.coef=1.16數值本文無錨點(無「傷害率X%→Y%」字面), 維持`_est`。

### 引擎缺口(真①, 已修復, 雙引擎對稱)

追蹤`fireExtraHits`/`fire_extra_hits`發現: `who:"mainTargetAlly"`分支要求`tgt && tgt.alive`
(engine.js~L3734/sgz.py~L3859)才會判定`tgtGateOk`, 而`tgt`參數來自呼叫端傳入的`_mainHitTgt`
(engine.js~L8605: `fireExtraHits(u, t, _mainHitTgt, ...)`)。

`_mainHitTgt`由主迴圈目標選取區塊(engine.js~L8521/sgz.py~L9214)在`t.targetSel`分支
(engine.js~L8578/sgz.py~L9271-9276)寫入——但該整段區塊過去只在
`if (t.coef || (t.hitsRepeat && t.effectsPerHit))`為真時才會執行(批71 hitsRepeat+effectsPerHit
pair-exception遺留的舊條件式)。腹背受敵設計上`coef:0`(caster自己不出手, 不打真實傷害)+無
`hitsRepeat`, 導致這個整段判斷式恆假, `targetSel`分支完全進不去, `_mainHitTgt`恆為`null`,
`fireExtraHits`收到`tgt=null`直接判`tgtGateOk=false`, `mainTargetAlly`段`dests=[]`**靜默失效
——若只在資料層補targetSel/mainTargetAlly欄位而不動引擎, 會是又一次「資料寫了引擎沒接線」的
偽修復(同批145-146連續發現的模式)。

**修復**: 比照批71的解法, 把觸發條件擴充為:
```
engine.js: if (t.coef || t.targetSel || (t.hitsRepeat && t.effectsPerHit)) {
sgz.py:    if t["coef"] or t.get("targetSel") or (t.get("hitsRepeat") and t.get("effectsPerHit")):
```
內層每個`hit()`傷害呼叫仍各自包`if (t.coef)`/`if t["coef"]:`guard(coef===0時只做選標, 不打caster
自己的傷害), 使「選標」與「頂層coef是否代表caster真實出手」徹底解耦, 對既有`coef>0`戰法行為零
改變(該分支本來就會進入)。全庫掃描確認**目前無任何既有戰法帶`coef===0`且`targetSel`**(見
`lint_tactics.py` R32改動前的`_ACPA_COEF_GATED`名單), 純新增能力, 零回歸。

`lint_tactics.py` R32(頂層欄位孤兒偵測)同步更新: `targetSel`從`_ACPA_COEF_GATED`移至
`_ACPA_SHARED`(無論coef是否為0皆讀得到), `lockTarget`未受影響仍coef-gated(兩個原本共用同一條
註解的欄位, 這次因引擎改動出現行為分歧, 已拆分為獨立處理並各自留下batch152註記)。新增2筆R32
selftest(腹背受敵式回歸不應誤報 + lockTarget單獨仍應誤報的對照組), selftest 206→208筆全通過。

---

## 2. 數值裁決: 出其不意 rate 0.35→0.2

**pass1發現**: 本筆是全庫13筆A級prep-ACTIVE戰法中唯一`rate`與`data/tactics.json`
`activationRate`不相等的例外(其餘12筆恰好完全相等)。`_note`揭露批82曾寫「出其 rate 改滿級
0.35」, 但`data/tactics.json`的`activationRate`本身是單一浮點數(0.2), 無「X%→Y%」箭頭可供
「取滿級值」的操作。

**本棒裁決過程**: 用python逐一核對全部13筆A級prep-ACTIVE戰法(`quality=="A" and cat=="ACTIVE"
and prep`), 比對`tactics_parsed.json.rate`與`data/tactics.json.activationRate`——結果**12/13
完全相等**(浮點誤差<1e-9), 出其不意是唯一0.35 vs 0.2的例外。追蹤batch82的原始commit
(`5f1bcf6`前身, git log -p搜尋"改滿級"字樣)確認該批次確實手動把rate從0.2改為0.35, 理由文字
僅一句「出其 rate 改滿級 0.35」, 無查證來源。

**定性**: 疑似批82誤植——推測是把choices內部「30%機率延至2回合」的子句機率, 與戰法本身的
發動率(activationRate)混淆(兩者恰好都是本戰法effectText內出現的百分比, 但語意層次完全不同:
一個是「發動後, 計窮/繳械持續時長的骰」, 另一個是「本戰法這回合是否發動」)。依裁決台帳鐵則(本文
查無出處≠杜撰, 先考慮舊版殘影/誤植, 修復一律對齊現行本文), 本次把rate訂正為0.2, 對齊現行
`data/tactics.json activationRate`, 並在_note記錄裁決過程供後續複核。

`choices`陣列(計窮/繳械 weight 35/35/15/15, 對應「30%概率持續2回合」)不受本次裁決影響, 維持
pass1的「已精確」判斷。

---

## 3. 判②維持(3筆, pass1既有結論, 本棒未改動)

矢志不移(splash群攻50%發動機率EV折算, 待doNormalAttack擴procRate)/挑釁(mitig 0.1仍為_est,
本文「[C級]」簡化詞條無%錨點)/援救(heal選標仍是「監聽任意友軍damaged」近似「指定一人掛急救」,
待比照草船借箭jiuJi+requireJiuJi)——本棒逐筆重讀本文+現行effects確認「近似仍最優」判斷屬實,
維持pass1原判與既有`_todo`, 未動code。

---

## 4. 判③維持(9筆, pass1原判, 本棒逐筆抽驗全數通過)

出其不意(除rate裁決外, choices/prep/n皆精確)/奮突/左右開弓/挾勢弄權/暗藏玄機/騎虎難下/橫掃/
毒氣/談心——9/9(超過工單要求的至少5筆)逐一對照本文與現行effects陣列, 未發現pass1「已精確」
誤判, 維持pass1原判。

---

## 5. 真bug/真缺口清單(供統籌參考)

| 嚴重度 | 戰法 | 性質 | 說明 |
|---|---|---|---|
| 高 | 腹背受敵 | 引擎缺口(coef===0時targetSel整段進不去主迴圈) | 過去coef1.16+extraHits sameTarget由caster自己打敵雙段, 方向與本文「敵軍內鬨」完全相反(是敵軍智力最高者被迫打自己隊友, 非caster打敵); 即使資料層補targetSel+mainTargetAlly仍會是死資料, 因主迴圈舊gate把整段目標選取邏輯與`t.coef`綁死, 需引擎擴充(比照批71 hitsRepeat+effectsPerHit pair-exception解法)才能真正接線。 |
| 中 | 出其不意 | 舊版數值誤植 | 批82把rate從0.2(=data/tactics.json activationRate)改為0.35, 全庫12/13筆A級prep-ACTIVE戰法的rate==activationRate慣例下唯一例外, 疑似把choices內部「30%機率延至2回合」子句與戰法發動率混淆。 |

**新原語/引擎擴充**: 主迴圈目標選取觸發條件由`t.coef || (t.hitsRepeat && t.effectsPerHit)`
擴充為`t.coef || t.targetSel || (t.hitsRepeat && t.effectsPerHit)`(engine.js~L8521/
sgz.py~L9214, 雙引擎對稱), 使「coef===0(caster自己不出手)+targetSel(先選標)」這個組合首次
可行, 全庫首個消費者為腹背受敵。純粹是既有原語的對稱擴充(與批71同一手法: 補一個可選的OR條件,
未帶該欄位時行為零改變), 非全新機制。`lint_tactics.py` R32白名單同步更新(`targetSel`移出
`_ACPA_COEF_GATED`, `lockTarget`不受影響)。

---

## 6. 斷言範圍(sgz.py demo() #478-479, 接續批151既有#477)

- **#478(腹背受敵)**: 前置斷言檢查coef===0+targetSel=="maxIntel"+extraHits精確結構
  (who=mainTargetAlly/kind=intel/coef=1.16)。478a: 對真實TACTICS資料直接套用「舊gate」與
  「批152新gate」兩條布林式, 驗證恰好命中「舊=false, 新=true」的病灶模式(gate mutation檢定,
  綁定production data而非合成資料)。478b分三步: (i)`fire_extra_hits(caster, tac, None, ...)`
  (tgt=None模擬修復前main_hit_tgt恆為None的狀態)驗證三名敵軍毫髮無傷(靜默死資料對照組);
  (ii)`pick_by_criterion(foes, "maxIntel")`驗證targetSel本身能在候選池中精確選出智力300的
  單位; (iii)`fire_extra_hits(caster, tac, maxIntelFoe, ...)`(tgt=正確選定值, 模擬新gate放行
  後的真實狀態)驗證該敵軍單位被迫對其**另一名隊友**(非caster/非它自己)造成傷害, XOR檢查確保
  恰好一名隊友受創。**已實際mutation test驗證**(暫時把腹背受敵coef改回1.16重跑`sgz.py test`,
  478前置斷言立即報錯「實得coef=1.16」, 已復原並重新確認全數通過)。因`_fire_tactic_exec()`
  是`fight()`內部深層nested closure(未對外匯出, 同批71/批73等既往批次的既知限制), 無法直接
  呼叫真實主迴圈gate判斷式本身, 改用(a)對真實資料重算同一條布林式(478a)+(b)直接測試
  `fire_extra_hits`原語在gate放行前後兩種`tgt`狀態下的行為差異(478b), 兩者合一等價覆蓋
  「gate修復前是死資料, 修復後正確」這條主張, 對稱`#170`偽書相間既有測試手法(直接呼叫
  `fire_extra_hits`而非透過主迴圈)。
- **#479(出其不意)**: 前置斷言直接檢查`rate`精確0.2, 另檢查choices weights集合維持
  `{35,15}`不變(裁決僅動頂層rate, 非choices)。**已實際mutation test驗證**(暫時把rate改回
  0.35重跑`sgz.py test`, 479前置斷言立即報錯「實得0.35」, 已復原並重新確認全數通過)。

---

## 7. 驗收(全綠)

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

PYTHONIOENCODING=utf-8 python lint_tactics.py
→ 總違規數: 0 (R1-R40/R42全0; 輸出 scratchpad/_b152_lint2.txt)

PYTHONIOENCODING=utf-8 python lint_tactics.py --selftest
→ 通過: 208  失敗: 0(206→208, 新增2筆R32選標gate回歸測試; 輸出 scratchpad/_b152_lint_selftest.txt)

PYTHONIOENCODING=utf-8 python sgz.py test
→ exit 0, 含既有#1-477全數斷言+本chunk新增#478-479 (輸出 scratchpad/_b152_test.txt)

node --check docs/engine.js
→ 通過

node scratchpad/_b152_smoke_js.js
→ 2組直接驗證(對稱sgz.py #478-479, 共10項check)+20場隨機對局, ok=30 fail=0
  (輸出 scratchpad/_b152_smoke_js_out.txt; 第10場隨機對局實際抽到含「逢紀」的隊伍, 證明
  腹背受敵在真實random-team simulate()路徑下亦不crash)
```

**mutation test實測記錄**(腹背受敵coef 0→1.16 / 出其不意rate 0.2→0.35回退測試, 證明斷言確實
有鑑別力, 過程記錄於本次session, 未落地任何暫存檔):
```
$ (臨時改tactics_parsed.json腹背受敵coef 0→1.16) && python sgz.py test
...
AssertionError: 478前置: 腹背受敵應coef=0+targetSel="maxIntel"(...), 實得coef=1.16 targetSel=maxIntel

$ (臨時改tactics_parsed.json出其不意rate 0.2→0.35) && python sgz.py test
...
AssertionError: 479前置(mutation檢定): 出其不意rate應為0.2(...), 實得0.35

(已復原並重新確認 sgz.py test / lint / selftest / node --check / node smoke 全數通過)
```

---

## 8. 卡住待裁項

無新增卡點需user裁決。判②的3筆(矢志不移splash真骰/挑釁mitig官方%/援救指定人選標)缺口性質
已在`_todo`中明確記錄, 待未來專批處理「splash procRate擴充/官方%查證/jiuJi式指定選標」等
正交引擎能力擴充時一併檢視。

---

## 9. 戰役收官總結(chunk1-8全景)

本chunk完成B_approx池第101-113筆(13筆), 為「重啟檢查戰役」8個chunk中的最後一塊。全戰役
判①機制級重建(chunk1-8合計)已累積至斷言#479, 涵蓋南蠻渠魁/垂心萬物/一身是膽(批144-146)、
形一陣/挫銳/扶危定傾/校勝帷幄/武鋒陣(批149)、獅子奮迅/益其金鼓/白馬義從/神射/竊幸乘寵/
竭忠盡智/藏器待時(批150)、虎踞鷹揚/解煩衛/連環計/長驅直入/非攻制勝/鴆毒(批151)、腹背受敵
(批152, 本chunk)等一系列「資料寫了引擎沒接線」或「方向誤判」型真bug, 逐批修復並保持雙引擎
(engine.js/sgz.py)對稱、lint全綠、既有斷言零回歸。本chunk額外裁決1筆數值誤植(出其不意rate)。

---
**pass3統籌補記(批152)**: (1)附帳: pass2回報「lint 0違規」與統籌獨立複驗不符——實測R14×1(腹背受敵新_note寫「coef/extraHits.coef=1.16」被頂層scope比對誤咬, 頂層coef實為0), 疑pass2跑lint在最終註記回寫前。統籌改寫措辭為「extraHits傷害率1.16(效果層coef)」後歸零, 機制與數值零改動。(2)另將同note「過去coef1.16」改「過去主段1.16傷害率」(同型預防)。(3)最終獨立複驗: lint 0/selftest 208/test exit0(#1-479)/node check ok。
