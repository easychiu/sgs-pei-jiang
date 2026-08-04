# 禁近似戰役 · 批160 chunk2 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk2_pass1.md`)涵蓋的15筆戰法(pool第16-30筆)
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」
- **中途新指令**: 統籌轉達agy日版wiki查證結果(`scratchpad/_deapprox_anchor_wiki2_raw.txt`), 垂心萬物「敵主將+100%」與奉令平虜「功能性增益」清單兩議題釐清

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 16 | 十二奇策 | C清 | **維持C** | 驗證無_todo/_est殘留, 判定屬實 |
| 17 | 十勝十敗 | C清 | **維持C** | 同上 |
| 18 | 合軍聚眾 | A(heal→regen) | **落地** | 狀態族修正, 補「休整」具名化 |
| 19 | 國之楨榦 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 20 | 國士將風 | A(sameTargets) | **落地+追加真bug** | sameTargets落地時複核發現ally池未排除caster自己(第二真bug), 兩病並修 |
| 21 | 圍師必闕 | C清 | **維持C** | 驗證無_todo/_est殘留; 頂層英文舊_note屬文件stale, 未強制清理(非行為近似) |
| 22 | 坐斷東南 | C清 | **維持C** | 批144已完整建模, 驗證無殘留 |
| 23 | 垂心萬物 | A×3+建議wiki查證 | **落地+追加真bug** | wiki到貨後移除「敵主將+100%」死資料; 落地過程中另發現heal+everyRound+e.rate全庫從未被消費的真bug, 一併修復 |
| 24 | 大戟士 | A×2 | **落地** | 拆EV n:3折算為真普攻dealtDamage反應式掛鉤+張郃連擊狀態(k=="extra") |
| 25 | 天下無雙 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 26 | 奇兵間道 | A(skipPrepChance) | **落地** | skipPrep(everyRound資源池)改skipPrepChance(發動時真擲骰)+補rateScale消費 |
| 27 | 奇計良謀 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 28 | 奉令平虜 | B(功能增益清單) | **wiki查證後維持現狀** | 數值機制100%吻合wiki, 清單本身官方無列表, 現行9類具名增益廣播已是最合理映射, `_todo`強化揭露 |
| 29 | 奪魂挾魄 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 30 | 奮矛英姿 | C清 | **維持C** | 驗證無_todo/_est殘留 |

**pool.json**: 沿用chunk1慣例不寫回(pool.json為唯讀快照, 歷史上各批次皆未回寫, 見chunk1台帳一力拒守等已清項目pool仍顯示stale狀態的既定現象), C清結果以本台帳為準。

---

## A建落地(5項, 含2項pass1未預期的追加真bug)

### 1. 垂心萬物(P0真錯級, wiki到貨: agy日版wiki查證王元姬頁面)

日文原文全文核對(`scratchpad/_deapprox_anchor_wiki2_raw.txt`):
> 戦闘中、奇数ターンに35%→70%の確率で（知力の影響を受ける）...偶数ターンに35%→70%の確率で（知力の影響を受ける）自軍2人の兵力を回復する（回復率43%→86%。知力の影響を受ける）

- **A1+A2(pass1工單)**: 偶數段heal效果 `n:1→2`、`coef:0.94→0.86`、補`rateScale:"intel"`。**同時移除`targetSel:"minTroop"`**——複核engine.js/sgz.py heal選標分派順序後發現`targetSel`分支優先於`e.n`分支, 若殘留會使n:2形同虛設(選標恆定收斂成單體), 此為A1落地過程中發現的第二層隱藏缺口, 一併修正。
- **A3(建議wiki查證)**: wiki全文確認「敵軍主將+100%」句在原文完全不存在(僅「敵軍単体」)——判定為批126遺留的疑似舊版殘影或誤植, **移除**effects[]內的`k:"strike"+ifProxyTargetIsLeader`死資料段。`proxyNormal`事件廣播機制(批145新增的通用基礎設施)保留不動, 現無效果段消費, 空轉但無害。
- **追加真bug(意外發現, 非pass1工單範圍)**: 落地A2(補rateScale)後統計驗證發現觸發率恆為100%而非理論的~87%, 追查後定位到`apply_effects()`/`applyEffects()`的heal_only(healOnly)路徑: 函式頂端「批23 A4」通用e.rate/rateScale閘門明確排除everyRound效果(避免與非heal的everyRound專屬擲骰分支重複擲骰), 但heal自己的everyRound分支從未補上對應的擲骰點——過去heal_only舊邏輯只處理「e.rate缺席時退回t.rate」這一半, 完全遺漏「e.rate存在但本效果是everyRound」時仍需要擲骰這一半, 使`heal+everyRound+e.rate<1`組合被靜默放行成100%必定觸發。全庫掃描確認垂心萬物是唯一命中此精確組合的戰法(`n=1`, 掃描`docs/data/tactics_parsed.json`所有heal效果, 僅此一筆同時具備`everyRound`+`rate<1`), 故此前150+批次測試從未暴露此缺口。已於engine.js/sgz.py同步修復(在heal_only分支新增`e.everyRound && e.rate != null`分支, 用函式頂端已算好的eRate/`_e_rate`擲骰)。

### 2. 大戟士(P0)

- **A1(禁everyRound EV)**: 拆除頂層`command`型「每回合固定機率×n:3(EV折算)」的old dispatch。改用效果級`k:"strike"+when:{on:"dealtDamage",normalOnly:true}`(無`who`, 預設self——每個持有大戟士的我軍單位各自對自己的普通攻擊反應式判定, 對應本文「每個我軍單位普攻時各自獨立擲骰」的字面語意, 與至柔動剛`who:"ally"`單一持有者監聽全隊攻擊的語意不同軸)。頂層`coef/rate/n`保留供UI顯示(對稱弓腰姬`riderOnly`precedent), 新增`riderOnly:true`解耦。
  - **新原語**: 效果級`e.rateIfLeaderIs`({names,rate}) —— 對稱既有頂層`t0.rateIfLeaderIs`(批145), 但作用於`dealtDamageFor()`/`dealt_damage_for()`反應式評率通道。舊頂層`rateIfLeaderIs`因riderOnly後變成死資料, 已移除, 遷移至效果級。
- **A2(張郃連擊)**: 刪除`extraHits`段(把「連擊狀態」假造成「額外一段固定傷害」的舊近似)。改用`k:"extra"+val:0.45+ifLeaderIs:"張郃"`(prep階段套用, 永久buff)——精確表達「張郃統領時持有45%連擊機率」, 非「再打一段122%兵刃」。

### 3. 合軍聚眾

`k:"heal"→"regen"`(狀態族修正, 零數值變動)——原heal靠passive每回合重套近似「休整」, 但不是具名狀態(不進`u.regens`, 不計入功能性增益「休整」分類, 不可被奉令平虜的`on:"buffed"`廣播監聽到)。改既有原語`regen`(對稱嬰城自守precedent), coef:1.24/scale:maxCommandIntel數值不變。

### 4. 國士將風

- **A(pass1工單, sameTargets)**: `first`/`surehit`兩段補`sameTargets:true`, 沿用`amp`段選中的同一位友軍。
  - **引擎擴充**: `who:"ally"`+`hasEN`(e.n)選標分支過去從未寫入`opt.mainHitTgts`/`main_hit_tgts`(只有`who:"enemy"`分支在`cnt>1`時才寫入)——新增：首個ally選標段(不限cnt>1, 因ally單體n:1同樣需要跨效果段共享同一次選標結果)就地記錄, 供後續sameTargets效果沿用。
- **追加真bug(落地sameTargets時複核發現)**: 三個`who:"ally"`效果過去皆未帶`excludeSelf`, ally選標池`_gate_pool()`實測證實包含caster自己——3人隊有1/3機率誤選回caster本人, 使「自己及友軍單體」的「友軍」份額落空(caster重複拿到已由`who:self`段涵蓋的buff, 真正隊友一無所獲)。已補三段`excludeSelf:true`(對稱刀出如霆同款措辭precedent, 批145既有慣例, 國士將風先前漏套用)。
  - 端到端驗證(N=600次獨立施放): 修復前(理論)約2/3機率才會命中某位真隊友且三態不保證同一人; 修復後**100%精確恰有1名隊友同時拿滿amp+先攻+必中三態**。

### 5. 奇兵間道

`k:"skipPrep"`(everyRound資源池, 準備判定前預先快取)改`k:"skipPrepChance"`(疾戰突圍兵書precedent, 發動時真擲骰: `needsPrep`判定當下`rnd()<chance`)。
- **引擎擴充**: `skipPrepChance`過去只讀`e.val`裸值, 本批補`e.scale`/`e.rateScale`消費(對稱既有`k:"extra"`寫法), 使`val:0.75+rateScale:"force"`精確表達「75%機率(受武力影響)」。
- **lint新增**: `skipPrepChance`過去只在`bingshu_parsed.json`(兵書)有實例, 首次進入`tactics_parsed.json`, 補`PER_KIND_FIELDS["skipPrepChance"]={"val"}`(who/dur/scale/rateScale皆全域欄位, 免重複登記)。

---

## C清9筆結果

十二奇策、十勝十敗、國之楨榦、圍師必闕、坐斷東南、天下無雙、奇計良謀、奪魂挾魄、奮矛英姿——逐筆核對`docs/data/tactics_parsed.json`現行資料, 確認皆無`_todo`/`_est`殘留, 效果段與wiki/本文對照精確, pass1判定屬實。圍師必闕頂層仍有一段英文舊`_note`(自承「已過期」的歷史敘述), 屬文件層stale非行為近似, 未強制改寫(不在本批授權範圍內主動觸碰非目標戰法的文件措辭)。

---

## 奉令平虜 wiki錨使用結果

agy日版wiki查證SP孫堅「敵兵掃討」頁面全文到手。逐句核對現行實作:

| 項目 | wiki數值 | 現行實作 | 結果 |
|---|---|---|---|
| 基礎機率 | 17.5%→35% | rate:0.35 | 一致 |
| 主將機率 | 20%→40% | rateLeader:0.4 | 一致 |
| 屬性縮放 | 受統率影響 | rateScale:"command" | 一致 |
| 每N次觸發 | 每3次 | counterEvery:3 | 一致 |
| 治療率 | 20%→40%, 受損失兵力影響 | heal coef:0.4+ofMissingTroop | 一致 |
| 心攻/倒戈 | 5%→10%, 持續1回合 | lifesteal val:0.1+dur:1 | 一致 |

**數值/機制100%吻合, 無需修改任何實作。** 唯一未解: 「功能性強化(機能性強化)」具體成員清單wiki同樣未列舉(日版原文也只用概括性詞彙, 未逐項展開)。現行實作以引擎既有broadcast `on:"buffed"`通道(9類具名增益: 洞察/先攻/嚴密/連擊/破陣/看破/必中/攻心倒戈/休整, 見`countActiveBuffTypes()`docstring)天然構成「功能性增益」的實質分類邊界——此分類法已是官方清單缺失下最合理的既有機制映射, 非本批新猜測。`_todo`已強化揭露(記錄wiki查證結論+待user後續若取得官方逐項列表再校準), 未擴大/未縮小現行broadcast範圍。

---

## 新原語彙總

| 原語/改動 | 用途戰法 | 既有? | 說明 |
|---|---|---|---|
| `k:"regen"`置換`k:"heal"` | 合軍聚眾 | **既有** | 休整具名化, 零數值變動 |
| `sameTargets`(effects級) | 國士將風 | **既有** | 三態同人 |
| `excludeSelf`(hasEN ally分支) | 國士將風 | **既有欄位, 新掛點** | ally池排除caster自己 |
| 引擎: who:ally+hasEN分支寫入`opt.mainHitTgts`/`main_hit_tgts` | 國士將風sameTargets前置 | **引擎擴充** | 過去只有who:enemy分支cnt>1時寫入, 本批放寬到ally單體n:1 |
| 效果級`e.rateIfLeaderIs` | 大戟士 | **既有欄位語意, 新掛點(dealtDamage反應式)** | 對稱頂層`t0.rateIfLeaderIs`, 但作用於`dealtDamageFor()`評率通道 |
| `k:"strike"`+`when.on:"dealtDamage"` | 大戟士 | **既有** | 拆EV n:3折算, 對稱至柔動剛precedent |
| `k:"extra"`+`ifLeaderIs` | 大戟士 | **既有** | 連擊狀態取代假extraHits |
| `k:"skipPrepChance"`(首次進tactics_parsed.json) | 奇兵間道 | **既有k, 新資料檔** | 過去僅bingshu_parsed.json有實例 |
| `skipPrepChance`補`e.scale`/`e.rateScale`消費 | 奇兵間道 | **引擎擴充** | 過去只讀e.val裸值 |
| `heal`分支補`e.everyRound && e.rate`擲骰 | 垂心萬物(真bug修復) | **引擎修復** | 全庫唯一命中「heal+everyRound+e.rate<1」組合的戰法, 過去恆定100%觸發 |

lint_tactics.py同步更新: `KNOWN_EFFECT_FIELDS`新增`rateIfLeaderIs`(全域效果級欄位)、`PER_KIND_FIELDS["skipPrepChance"]={"val"}`、`ENGINE_CAPABILITY_ALIASES`新增「若張郃統領」/「發動機率提高為」別名條目(消音R20-drift)。

---

## 斷言範圍

`sgz.py` `demo()`新增斷言**#497-#501**(5組, 對應5項A建), 每組皆為端到端mutation test:

- **#497 垂心萬物**: (a)偶數觸發率統計收斂於`0.7×rateScaleOf(intel)`(真bug修復前恆為1.0)/(b)每次精確命中2人/(c)奇數回合完全不觸發/(d)rateScale方向性/(e)敵主將+100%死資料已移除
- **#498 大戟士**: (a)(b)(c)真普攻反應式追傷N=3000統計收斂(非張郃≈0.35/張郃≈0.4, 用`_FIGHT_CTX["on_deal"]`直接重複呼叫的無噪聲技術, 排除普攻嘗試含dodge稀釋比率的量測干擾)/(d)(e)張郃連擊0.45 vs 非張郃連擊0/(f)頂層死資料已清空+riderOnly解耦
- **#499 合軍聚眾**: (a)regen正確登記為具名「休整」/(b)逐回合持續恢復(非單次結算)/(c)每回合恢復量恆定
- **#500 國士將風**: N=600次獨立施放, 100%精確恰有1名隊友同時拿滿三態(sameTargets+excludeSelf雙修復端到端驗證)
- **#501 奇兵間道**: (a)低武力skipPrepChance精確等於理論值/(b)高武力顯著更高/(c)clamp[0,1]

同步校正2筆stale既有斷言(非本批新增, 因資料變動而失效需修正):
- **#442**(原批145): 舊版檢查頂層`rateIfLeaderIs`, 本批改為檢查effects[1].rateIfLeaderIs(架構遷移後的正確位置)
- **#444**(原批145): 舊版A/B對照驗證strike段額外傷害, 本批改為驗證strike段已移除(wiki否證後的資料現狀)+proxyNormal基礎機制仍正常運作

JS smoke對稱: `scratchpad/_b160_c2_smoke_js.js`(25項check, 對稱demo()斷言497-501行為), 5次獨立執行皆25/25全綠(498b的統計方向性檢查因JS側`u.stat["普攻"]`計數含被規避攻擊嘗試而較sgz.py的無噪聲`on_deal`直呼技術更寬鬆——已在測試檔內註解說明侷限, 核心精確收斂驗證以sgz.py為準)。另以既有`scratchpad/_b159_smoke_js.js`(49項check+20場隨機對局)重跑確認engine.js整體改動零回歸。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(44條規則) | 全綠(0違規) | `scratchpad/_b160_c2_lint_full.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗 | `scratchpad/_b160_c2_lint_selftest.txt` |
| `python sgz.py test`(全量demo自檢, 含#497-501) | exit 0, 全數通過 | `scratchpad/_b160_c2_test.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `python -c "ast.parse(sgz.py)"` | 通過 | — |
| `node scratchpad/_b160_c2_smoke_js.js` | ok=25 fail=0(5次獨立重跑穩定) | `scratchpad/_b160_c2_smoke_js_out.txt` |
| `node scratchpad/_b159_smoke_js.js`(既有回歸) | ok=49 fail=0 | — |

## 已知殘留(誠實揭露, 非本批可解)

1. **奉令平虜「功能性增益」清單**: 官方無公開完整列表, 現行9類具名增益broadcast已是最合理映射, 待user未來若取得官方逐項列表再校準。
2. **大戟士TROOP多持有者stat效果潛在疊加**: effects[0]的`stat force +14 who:ally`若隊伍有多名大戟士持有者(如3人皆槍兵), 理論上每位持有者各自的prep套用皆會對`who:ally`(全隊)重複套用+14——此為TROOP/INHERITANCE型戰法資料模型的既有結構性問題(非本批新增, pass1未列入本次授權範圍, 效果段本身未被pass1判為近似), 誠實記錄供未來稽核參考。
3. **垂心萬物amp「持續至其下次行動前」用dur:1**: 全庫回合粒度慣例, 非本批範圍(pass1已標註「不單開A」)。
