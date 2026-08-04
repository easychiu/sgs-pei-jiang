# 批157: 看破語意錯置修正專批 — 台帳

user 2026-08-04裁決「有問題就要修」。批145揭露候審項: 「看破」的遊戲語意=無視目標的
「受到傷害降低」**效果**(mitig類buff), 現行實作疑似誤建成pierce(無視屬性減傷)。

## 0. 全庫盤點結果(工作1)

`grep "看破" data/tactics.json` 全庫**只有一筆**含此字面: **威武並昭**(SP馬超自帶, 皇馬槍隊主將)。

effectText: 「戰鬥中，自身每回合獲得16.5%→33%看破（受速度影響，持續1回合，造成傷害時無視目標
一定比例的受到傷害降低效果）；敵軍主將每回合行動前……」

其餘出現「看破」二字的位置皆非新戰法(逐一核對排除誤匹配疑慮, 對應user補充裁決「若grep出其他
筆先懷疑是誤匹配」):
- `data/tactics_backup.json`(舊版備份, 同一筆威武並昭的歷史快照, 非獨立戰法)
- `docs/data/tactics_parsed.json`/`docs/data/tactic_corrections.json`/`docs/data/
  tactics_overrides.json` 皆是威武並昭這一筆的parsed/corrections/overrides鏡像
- `docs/app.js:177` `case "pierce": return \`看破·無視減傷...\`;` — UI trace label文字,
  非戰法資料(見下方「未觸碰檔案」說明, 已知過期但依硬規則不得碰docs/app.js)
- `lint_tactics.py` R22(LIFESTEAL_CLAUSE_KW)的"看破"是無關的另一條既有規則(倒戈/攻心關鍵字
  掃描, 巧合共用"看破"二字但語意/管轄範圍完全不同, 未動)

**結論: 看破族全名單=威武並昭一筆, 與user補充裁決「應恰為1筆」精確吻合。**

## 1. 教義定版(user三輪裁決收斂, 記入scratchpad/_recheck_user_rulings.md)

**看破與破陣是對偶類型**:
- **破陣 = 無視「屬性」減傷**(兵刃傷害的統率減傷/謀略傷害的智力減傷, damage()裡的`deff`/
  `atk-deff`那一項) → 現行`k:"pierce"`建模**正確**, 全庫pierce正當用戶(破陣族)**一律不動**。
- **看破 = 無視「受到傷害降低xx%」類效果, 不限來源**(戰法/兵書/裝備/緣分/兵種營, 只要落在
  同一個`k:"mitig"` bucket裡皆算) → 新原語`k:"ignoreMitig"`(批157新增)。

圈定範圍歷經user三次收斂, 最終版(二次放寬後):
1. 一版(已推翻): 看破=無視「戰法」減傷(僅指揮/被動/陣法/兵種戰法來源) — 曾實作`tacticMitig()`
   輔助函式做src白名單過濾, 後續指示推翻, 已移除該函式(未殘留死代碼)。
2. **定版**: 看破=無視「所有『受到傷害降低xx%』類效果, 不限來源」——判定條件簡化為單一條件
   「效果類型=mitig」, 不看來源。經查證: 兵種營Lv10的-2.5%受傷(`CAMP_PCT_PER_LV`)確實也是
   `push_add("mitig", camp_lv*CAMP_PCT_PER_LV, 9999, "兵種營", ...)`注入同一顆mitig bucket(非
   獨立乘區), 故user「若不是走mitig效果鏈就維持不受影響」的但書條件**不成立**, 兵種營mitig
   也在看破可無視範圍內(已用斷言#489e驗證)。

**仍然不動(排除範圍)**: 屬性減傷(deff, 破陣pierce的地盤, 走`force_pierce`獨立通道, 完全不在
mit這個bucket裡)/兵種克制(`counterMult`, 另一乘法層)/規避·抵禦(dodge/block, 免傷而非減傷%,
根本不在mit bucket裡)。

## 2. 新原語: `k:"ignoreMitig"`

**公式**(engine.js/sgz.py `damage()`同段落, 雙引擎逐字對稱):
```
pierceKeep      = 1 - min(1, src.addbonus("pierce"))                    # 既有破陣乘法折算, 不動
mitAfterPierce  = dst.addbonus("mitig", kind, isNormal) * pierceKeep
mit             = max(0, mitAfterPierce - max(0, src.addbonus("ignoreMitig")))  # 看破: 減法扣點(新)
base *= max(0.1, 1 - mit)
```

**為什麼是減法扣點而非沿用pierce的乘法折算**: user實戰證言(oracle, 2026-08-04)「SP馬超觸發
看破後, 不太懼怕藤甲」——若沿用乘法折算(24%藤甲 × (1-33%看破) = 剩16.08%mit, 仍有顯著減傷
殘留), 與此行為不符。減法扣點(`max(0, mitig - ignoreMitig)`)在看破值(33%)大於目標mitig值
(24%)時精確歸零, 才能重現「近乎不懼怕」的口述行為(見斷言#489, 誤差<1e-6, 精確相等非約略)。

**資料層**(`docs/data/tactics_parsed.json`威武並昭): `k`從`"pierce"`改`"ignoreMitig"`,
val/dur/scale/everyRound四欄數值原封不動(0.33/1/"speed"/true)。

**附帶修復**: 舊pierce分支從未對e.val套用`svVal()`(scale縮放), 導致「受速度影響」的原文語意
在**實際結算路徑上從未生效**(只有TRACE顯示層effDesc計算了縮放值, 顯示與結算脫節)——本批新增
的ignoreMitig分支順手補上`svVal(e.val)`包裹, 使speed縮放首次真正接線(戰報實測: SP馬超速度
隨戰鬥推進提升, 看破值從52%漲到62%, 見`scratchpad/_b157_hm_vs_fg.txt` [R1]~[R8])。**舊pierce
分支(勝戰/堅強之花/虎痴/坐斷東南等)保持原樣未修**(它們皆無`e.scale`欄位, 這個既有缺口對它們
從未造成任何實際影響, 不動它們零風險)。

## 3. Pierce(破陣)正當用戶名單(全數不動)

| 戰法 | val | 備註 |
|---|---|---|
| 勝戰(兵書) | 0.65 | 「破陣65%」, CO批4 user已審核 |
| 堅強之花(CO大喬) | 0.35 | 「破陣35%」, CO批4 user已審核 |
| 虎痴(許褚) | 1.0(onKill) | 「擊敗目標後無視統率智力」, 批K onKill機制 |
| 坐斷東南(SP孫權) | 1.0 | choices 5選1其中一支, 批144重建, 破陣val=1.0(user鐵則「無標%=100%」) |
| 天崩地摧甲(6080行文本) | 0.2(rate 0.3) | 「15%→30%機率附帶10%→20%破陣」 |
| 百計多謀(陳宮)/十面埋伏/圍師必闕/威謀靡亢/獅子奮迅/蕭芷·堅如磐石 | — | 走`forcePierce`頂層/dot效果級`e.pierce:true`(100%全免通道), 非list-level`k:"pierce"`, 不在本批R43管轄範圍(另一獨立機制, 批137已處理) |

全部經R43 selftest+全庫lint掃描交叉驗證, 現況零違規。

## 4. 引擎變更清單

- `docs/engine.js` `damage()`: 新增`ignoreMitig`減法扣點消費(見上方公式), 新增`Unit`未增設
  額外方法(`tacticMitig()`曾建又移除, 見上方教義收斂記錄, 無殘留死代碼)。
- `docs/engine.js` `applyEffects()`: 新增`k === "ignoreMitig"`分支(`pushAdd("ignoreMitig",
  svVal(e.val), ...)` + `buffedFor(..., "看破", ...)`廣播, 對稱`pierce`分支既有寫法)。
- `docs/engine.js` `effDesc()`: 新增`case "ignoreMitig"`顯示分支(`看破·無視受到傷害降低X%`)。
- `sgz.py` 對稱三處(`damage()`/`apply_effects()` k=="ignoreMitig"分支)。sgz.py無TRACE機制,
  無effDesc對應物需要改。
- `docs/data/tactics_parsed.json`: 威武並昭k改名(見上)。

## 5. lint新規則

- **R43**(看破↔破陣對偶原語不得互借): 效果文含「看破」但用`k:"pierce"`建模 → 違規(應改
  `ignoreMitig`); 效果文含「破陣/無視統率智力/無視防禦」但用`k:"ignoreMitig"`建模 → 違規
  (應改`pierce`)。7組selftest案例(含威武並昭正/反例、勝戰/堅強之花/虎痴既有正當用戶零誤報)。
- **R44**(破陣無標百分比=100%鐵則, 工單第4點「順帶檢查」發現現行lint確實無此防線, 補上):
  子句含「破陣/無視防禦/無視統率智力」但無百分比修飾語時, 對應`k:"pierce"`效果`val`須為
  `1.0`(user批137/144既有鐵則, 過去僅人工個案覆核, 現機械化)。僅單一pierce候選時才歸因(對稱
  R24多候選退回慣例)。5組selftest案例。
- 兩規則已註冊進`RULES`列表, 全庫掃描(`docs/data/tactics_parsed.json`386筆戰法)**零違規**
  (pierce/ignoreMitig現況全部合規)。
- `PER_KIND_FIELDS["ignoreMitig"] = {"val"}` + `KNOWN_EFFECT_FIELDS`補`"_note3"`(消解R9
  「未知欄位」誤報, 供威武並昭資料層新增的沿革note使用) + `ENGINE_CAPABILITY_ALIASES`補
  「看破」條目(消解R20-drift「新原語未登記」警告)。

## 6. 斷言(sgz.py demo(), #489起)

| # | 內容 | 結果 |
|---|---|---|
| 489 | oracle行為級驗證: 看破(33%)>藤甲兵mitig(24%)時, 傷害應**精確**等於無牆基準(誤差<1e-6, 非約略) | 通過 |
| 489b | 未滿級看破(16.5%)<mitig(24%)時應**部分**抵銷(mit_final=7.5%), 精確比值比對 | 通過 |
| 489c | pierce(破陣)↔ignoreMitig(看破)疊加互不干擾+mutation test(精確比值反推, 拿掉/改錯消費端必炸) | 通過 |
| 489d | 圈定範圍二次放寬: 兵書(掩虛6%, src=None)mitig被看破精確無視 | 通過 |
| 489e | 圈定範圍二次放寬: 兵種營(2.5%, src="兵種營")mitig被看破精確無視 | 通過 |

雙引擎parity: `scratchpad/_b157_smoke_js.js`直接呼叫`SGZ.damage()`/`SGZ.Unit.pushAdd()`複刻
全部489系列(含資料層k改名檢查+20場隨機對局smoke), 33/33通過, 比值精確吻合sgz.py版本(基礎
數值不同因JS版用真實POOL將領、PY版用合成低屬性測試單位, 但兩者的mit變化比值皆精確等於理論值
1.4/1.8等, 證明雙引擎公式一致)。

## 7. 皇馬槍 vs 法官盾 (僅觀察, 非驗收標準)

腳本: `scratchpad/_b157_run_hm_vs_fg.js`(單場trace, 不動`_t0_reports.js`多場輸出檔), 輸出:
`scratchpad/_b157_hm_vs_fg.txt`。

| | 批157前(既有`_t0_report_皇馬槍_vs_法官盾.txt`, 聯賽#19舊結果) | 批157後 |
|---|---|---|
| 勝負 | 法官盾勝(判定, 8回合) | 法官盾勝(判定, 8回合) — **未翻盤** |
| 我方(皇馬槍)餘兵 | 13688 | 23247 |
| 敵方(法官盾)餘兵 | 24148 | 23356 |
| 差距 | 10460(法官盾大幅領先) | 109(幾乎打平) |

看破值戰報實測從52%漲到62%(受速度縮放, svVal接線首次生效), 已足以蓋過藤甲兵+魚鱗陣的減傷,
差距從萬級收斂到百級——修正方向正確且效果顯著, 但單場判定勝負未翻盤(仍差109兵, 屬於「幾乎
打平」而非「逆轉」)。此為觀察記錄, 非驗收標準(工單原文「僅觀察非驗收標準」)。

## 8. 閘門結果(全綠, PYTHONIOENCODING=utf-8)

- `node --check docs/engine.js` → OK
- `python -c "py_compile...sgz.py"` → OK
- `python lint_tactics.py --selftest` → **220通過/0失敗**(`scratchpad/_b157_lint_selftest.txt`)
- `python lint_tactics.py`(全庫) → **全部規則0違規**(`scratchpad/_b157_lint_full.txt`)
- `python sgz.py test` → **exit 0**, 343處「驗證通過」(`scratchpad/_b157_test.txt`)
- `node scratchpad/_b157_smoke_js.js` → **exit 0**, 33/33通過(`scratchpad/_b157_smoke_js_out.txt`)

## 9. 未觸碰檔案(硬規則範圍外, 誠實揭露已知缺口供後續批次接手)

- `docs/app.js:177` `case "pierce": return \`看破·無視減傷...\`;` — 瀏覽器UI trace顯示層,
  現在其實只會被真正的破陣(pierce)戰法命中(威武並昭已改用ignoreMitig, 不會再走這個case),
  文案裡的「看破」二字已過期(應該只留「無視減傷」, 不該再提「看破」), 但`docs/app.js`不在
  本批硬規則允許清單內, 未修改。**建議後續批次一併補上`case "ignoreMitig"`顯示分支+訂正
  pierce文案**(對稱engine.js effDesc本批已做的修改)。

## 10. 卡住項

無。工單全數完成, 無需user裁決的殘留缺口。
