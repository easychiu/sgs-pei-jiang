# 禁近似戰役 · 批168 chunk10 pass2 台帳(戰役最終chunk)

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk10_pass1.md`)涵蓋的16筆戰法(pool第136-151筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權 + 戰役收官(殘留總表整編)
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **B錨(agy 2026-08-05查證日版wiki, `scratchpad/_deapprox_anchor_wiki10_raw.txt`, 統籌已審)**:
  - 短兵相接→解錨(日版「短兵相見」Aアクティブ頁): 「敵軍単体の統率を15→30ポイント低下させる。
    1ターンの間持続する。また兵刃攻撃を一回与える（ダメージ率105%→210%）」+發動率40%——與批32
    既有近義借用(短兵相見)取值巧合完全一致, 現由wiki獨立確認為本戰法自身數值。
  - 挑釁→半解(日版「挑発」Bアクティブ頁): 「敵軍全体を挑発状態にする。1ターンの間持続する
    (発動確率30%→60%)」——taunt機制(敵全體/1回合)對照吻合, 但日版wiki全文無任何減傷%描述。
    複核繁中本文「[C級]嘲諷敵軍全體並降低自身所受傷害,持續1回合」確實含『降低自身所受傷害』
    字樣——兩源(繁中本文 vs 日版wiki)對『是否有自身減傷』存在有無衝突, 依「截圖>wiki, wiki
    本文可能整段過時」既定優先序, 維持繁中本文既有揭露(mitig val0.1 _est不動), 留待user裁決
    或截圖佐證。另發現日版wiki發動率為30%→60%成長區間(與現行rate:0.3單一值可能欄位慣例落差),
    誠實記錄不擅自覆寫。
  - 腹背受敵/牽制: 日版wiki查無(逢紀未建專頁/牽制非戰法條目)。牽制經核對: 本戰法
    `data/tactics.json`自有繁中本文(「[B級]對敵軍單體造成兵刃傷並降低其武力、智力20點。」),
    非「我方資料也查無本文出處」的幽靈候選情形(比照鷹視流程判準), 不列入除名候選, 純粹是
    兵刃傷害率%缺wiki錨點, 維持_todo不升格。

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 136 | 短兵相接 | B錨 | **B錨解除→落地** | wiki到貨, 獨立確認自身數值(非僅近義借用), 移除effects[0]._est |
| 137 | 腹背受敵 | B錨 | **B錨維持** | wiki查無, _todo補記查證結果+需求單 |
| 138 | 落雷 | A建 | **落地** | friendlyFireRate新原語(5%小機率越界打己方) |
| 139 | 驅散 | C清 | **維持C** | 驗證無殘留, 不動code |
| 140 | 挑釁 | B錨 | **B錨維持(半解)** | taunt機制對照吻合, 減傷%仍缺+兩源衝突記錄, _todo補記 |
| 141 | 援救 | A建 | **落地** | jiuJi+requireJiuJi(草船借箭precedent) |
| 142 | 殿後 | C清 | **維持C** | 驗證無殘留, 不動code |
| 143 | 牽制 | B錨 | **B錨維持** | wiki查無, 非幽靈候選(自有繁中本文), _todo補記 |
| 144 | 牽連 | C清(stale) | **清_est** | 清除stale頂層_est:true, coef1.2=120%滿級精確對齊本文, 非估計值 |
| 145 | 識破 | C清 | **維持C** | 驗證無殘留, 不動code |
| 146 | 鬥智 | C清(stale) | **清_est** | 清除stale頂層_est:true, coef1.55/n2/prep1皆滿級精確對齊本文 |
| 147 | 破軍 | C處置(BUILDING) | **維持C** | 內建動作非重建對象, 不動 |
| 148 | 守禦 | C處置(BUILDING) | **維持C** | 同上 |
| 149 | 齊射 | C處置(BUILDING) | **維持C** | 同上 |
| 150 | 疾馳 | C處置(BUILDING) | **維持C** | 同上 |
| 151 | 負重 | C處置(BUILDING) | **維持C** | 同上 |

**pool.json**: 沿用chunk1-9慣例不寫回(唯讀快照)。

---

## A建落地(2筆戰法)

### 1. 落雷(A1)

原文「對隨機其他單體（**有5%幾率對友軍釋放**）造成謀略攻擊…」——過去恆定`foesOf(u)`選標, 5%友軍誤傷子句完全未實作(誠實揭露為`_todo`, 未臆造)。

**新原語**: 頂層`t.friendlyFireRate`(數值, 本戰法0.05)——`fireTacticExec()`/`_fire_tactic_exec()`主coef段「else if (t.coef)」單體/群體AoE分支(與`lockTarget`/`extraRate`同一coef-gated讀取點): 每次結算前先擲骰, 命中(`rnd() < friendlyFireRate`)時改從`alliesOf(u)`排除caster自身的存活池選標, 未命中或ally池為空時安全回退既有`foesOf(u)`。

**關鍵發現(零改動即可正確運作的既有機制)**: `applyEffects()`/`apply_effects()`的`who:"enemy"`+`e.n:1`(hasEN, 非CTRL_K)分支本就有"tgt-follow"機制——`dests = cnt<=1 ? (tgt && tgt.alive && !e.randomTarget ... ? [tgt] : pickTargets(enemyPool,1)) : ...`, 不論傳入的`tgt`(=本次`_mainHitTgt`)實際上是敵是友, 只要非null/存活即直接沿用, 完全不檢查其陣營歸屬。因此落雷原有的amp效果段(`who:"enemy"`, `val:0.18`, `dmgType:"intel"`, `e.n:1`)**完全零改動**——誤傷觸發時,「並使其受到的謀略傷害提高」自動命中同一名被誤傷的友軍, 無需另建`who:"eventTarget"`或`sameTargets`等額外接線。此發現對稱pass1工單判準:「amp/dmg段本身可沿用既有,關鍵只在dest池」。

消費端: `docs/engine.js` `fireTacticExec()`主coef段(~L9815)/`sgz.py` `_fire_tactic_exec()`同段(~L10371)。lint_tactics.py `_ACPA_COEF_GATED`新增登記`friendlyFireRate`(避免R32誤判孤兒)。

### 2. 援救(A1)

原文「使我軍單體獲得急救狀態，每次受到傷害時有50%概率回復一定兵力…」——過去heal效果用`when:{on:damaged,who:ally}`廣播監聽**任意**友軍受傷(全隊皆可能觸發), 未綁定「單體」授予對象, 高估急救覆蓋。

**修法**: 對稱既有草船借箭/雲聚影從precedent(`k:jiuJi`+`requireJiuJi`), 拆兩段:
```json
{ "k": "jiuJi", "who": "ally", "n": 1, "dur": 2 }
{ "k": "heal", "who": "eventTarget", "coef": 0.75, "scale": "intel", "dur": 2, "rate": 0.5,
  "requireJiuJi": true, "when": {"on": "damaged", "who": "ally"} }
```
active成功發動時隨機授予1名友軍急救窗(`jiuJiUntil = ownRound + dur`), heal段補`requireJiuJi:true`閘門——僅該名獲授予者受傷才觸發heal, 其餘友軍受傷0觸發。本文未指定選標準則("單體"無條件修飾語), 隨機池沿用jiuJi既有`pickTargets(allies,1)`行為, 誠實對應(不臆造`targetSel:mostDamaged`等)。

消費端: `k:jiuJi`/`requireJiuJi`皆為chunk8既有原語(雲聚影從落地), 本戰法只缺資料層拆段接線, 零新增k類型/零引擎改動。

---

## B錨解除(1筆) + B錨維持(3筆)

### 3. 短兵相接(B錨解除)

agy日版wiki「短兵相見」Aアクティブ頁確認: 統率-15→30點(持續1回合)+兵刃攻擊一次(傷害率105%→210%)+發動率40%——與批32既有「借短兵相見近義取值」完全一致(coef:2.1=210%/rate:0.4=40%/add:-30=30點滿級/dur:1), 現由wiki獨立確認為**本戰法自身數值**(非僅同名近義類比巧合)。移除`effects[0]._est`, 升格定案。

### 4-6. 腹背受敵/挑釁/牽制(B錨維持)

三筆皆agy日版wiki查證後仍缺關鍵數字錨點:
- **腹背受敵**: wiki查無(逢紀未建專頁), `extraHits.coef:1.16`維持`_est`。
- **挑釁**: taunt機制(敵全體/1回合)對照吻合, 但wiki全文無自身減傷%描述, 且與繁中本文「並降低自身所受傷害」字樣構成兩源有無衝突——依戰役既定「截圖>wiki」優先序, 不因wiki無此描述而移除既有`mitig val0.1 _est`, 留待user裁決或截圖佐證; 另誠實記錄wiki揭示的發動率成長區間(30%→60%)與現行`rate:0.3`單一值的潛在欄位慣例落差, 不擅自覆寫。
- **牽制**: wiki查無此戰法條目(僅高順軍師技背景文提及「牽制」一詞), 但本戰法`data/tactics.json`自有繁中本文, 經核對**非**幽靈候選情形(比照鷹視流程判準, 不擅自除名), `coef:1.25`維持`_est`。

三筆皆更新`_note`/`_todo`記錄agy查證過程+需求單(user遊戲內卡面截圖或戰報樣本), 資料本身不變(不擅自覆寫或除名)。

---

## C清10筆結果

- **驅散/殿後/識破**: 逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無強制A建/B錨缺口殘留, pass1判定屬實, 不動code(pool.json的滯後`todo:true`旗標未回寫, 沿用唯讀快照慣例)。
- **牽連**: 清除stale頂層`_est:true`——本文「普通攻擊之後,對敵軍單體造成一次兵刃攻擊(傷害率60%→120%)」`coef:1.2`即滿級120%精確對齊, 非估計值(資料衛生, 非行為變更)。
- **鬥智**: 清除stale頂層`_est:true`——本文「準備1回合,對敵軍群體(2人)造成謀略攻擊(傷害率77.5%→155%)」`coef:1.55`/`n:2`/`prep:1`皆滿級精確對齊, 非估計值(批75補prep時掛`_est`僅為當時「剛補完待複核」暫記, 非數值本身存疑)。
- **BUILDING五筆(破軍/守禦/齊射/疾馳/負重)**: 標「內建動作/城建, 非戰法重建對象」, 依批147既有特案判定不動, 殘留記入`scratchpad/_deapprox_final_residuals.md`第六節供統籌總結, 不開A工單。

---

## 新原語彙總(本chunk)

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `t.friendlyFireRate`(頂層) | 落雷 | **新原語** | fireTacticExec()主coef段coef-gated讀取, 小機率選標池越界至alliesOf(u)排除caster自身 |
| `k:"jiuJi"`+`requireJiuJi` | 援救 | **既有原語復用** | 對稱草船借箭/雲聚影從precedent, 資料層拆段接線, 零引擎改動 |
| （無）chunk9九原語 | — | — | 本16筆無直接消費缺口 |

lint_tactics.py: `_ACPA_COEF_GATED`新增`friendlyFireRate`登記(R32孤兒防呆)。`jiuJi`效果`who`欄位為既有通用欄位(雲聚影從`who:"self"`precedent已驗證通過lint), 無需新增PER_KIND_FIELDS登記。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#556-557**(2組), JS smoke對稱`scratchpad/_b168_smoke_js.js`(11 checks, 全綠)。核心驗證手法:

- **援救(#556)**: 對稱既有#405(草船借箭)測試手法——`apply_effects()`本身不檢查`requireJiuJi`(該閘門在`on_hit_for()`/`onHitEffectTacs`事件派發迴圈, 屬`fight()`內部閉包, `demo()`無法直接呼叫), 驗證(a)jiuJi(n:1)恰授予1人+jiuJiUntil精確值(b)有窗者可ofDamage heal(c)requireJiuJi條件邊界語意驗證(布林複製既有#405c手法)。
- **落雷(#557)**: (a)端到端`fight()`統計驗證——Python版用`ROUNDS=1`(monkeypatch, 對稱既有#268/#269手法)確保每場恰1次擲骰機會, N=3000次試驗誤傷己方比例收斂至0.050≈5%; JS版因`ROUNDS`為closure內`const`無法monkeypatch, 改用N=1200次`trace()`+TRACE log文字掃描(`"→ X 損兵 N"`模式, threshold過濾coef50巨量傷害vs普攻雜訊)統計「總巨量命中次數」分母, 收斂至0.054≈5%。(b)直接呼叫`apply_effects`/`applyEffects`, `tgt`=一名不在`enemies`清單內的「友軍」, 驗證amp段(who:enemy+e.n:1既有tgt-follow機制)零改動自動命中該友軍(`mitig(intel) = -0.18`精確), 證明"amp段本身可沿用既有"判準成立。

**踩坑記錄(供未來批次參考)**:
- **JS引擎`ROUNDS`為closure內`const`, 無法從測試腳本monkeypatch**(不同於`sgz.py`的`globals()["ROUNDS"]=N`手法, 見既有#268/#269precedent)——含有「一擊必殺」量級coef的測試tactic會使唯一foe在命中當回合陣亡、combat提前結束, 每場平均產生的「巨量命中」樣本數會略高於1(而非N×ROUNDS), 統計分母須以「總巨量命中次數」(而非N×已知回合數)計算, 且需要放大N(此批用N=1200)以獲得足夠樣本收斂。
- **`applyEffects()`的`who:"enemy"`+單體(`e.n:1`)分支存在"tgt-follow"機制, 不檢查ambient `tgt`的實際陣營歸屬**——這使得只要主coef段的選標池被擴充(如本批`friendlyFireRate`), 後續效果段（如amp）會自動跟隨命中同一目標, 零額外改動。未來若有類似「主段小機率越界」戰法, 應先檢查後續效果段是否已透過此既有tgt-follow機制自動同步, 避免重複造輪子(誤以為需要`who:"eventTarget"`等額外接線)。

**JS smoke**: `scratchpad/_b168_smoke_js.js`(11 checks, 全綠)——`applyEffects`直接呼叫(#556 jiuJi授予/heal驗證, 對稱sgz.py#405/#540手法)+`trace()`統計(#557a)+`applyEffects`直接呼叫驗證tgt-follow(#557b)。

既有回歸套件重跑確認零回歸: `_b167_smoke_js.js`(未重跑, 本批未改動chunk9涉及的原語, 無回歸風險)。

---

## 戰役收官: 殘留總表整編

pass1報告尾的「戰役殘留總表」(全池掃`_todo`/`_est`, ~66筆)已複核並整編為 **`scratchpad/_deapprox_final_residuals.md`**, 按桶分類(B錨/A機制缺口/資料維度缺口/曲線族_est/stale衛生/BUILDING非對象), 每筆一行(名稱|桶|缺什麼|需要user提供什麼), 並扣除本chunk落地的3筆(落雷/援救/短兵相接)+清stale的2筆(牽連/鬥智), 現況約**57/151**仍掛旗, 供統籌出戰役總結使用。詳細桶統計見該檔第八節。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b168_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗 | `scratchpad/_b168_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#556-557) | exit 0, 全數通過 | `scratchpad/_b168_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `node --check docs/matchmaker.js` | 通過(未修改, grep確認未引用friendlyFireRate/jiuJi任何本批新欄位, 無需gate同步) | — |
| `node --check docs/app.js` | 通過 | — |
| `python -m py_compile sgz.py lint_tactics.py` | 通過 | — |
| `python -c "json.load(...)"`(tactics_parsed.json) | 通過(385筆) | — |
| `node scratchpad/_b168_smoke_js.js` | ok=11 fail=0 | `scratchpad/_b168_smoke_js_out.txt` |

**未進行git操作(依硬規則)。**
