# 批176 對帳台帳 — user實戰詳細戰報校準(scratchpad/_b176_battle_report.md)

判準: user戰報 > 遊戲截圖 > wiki本文 > 既有實作(同_recheck_user_rulings.md鐵則)。

## 三分流總表

| # | 項目 | 分流 | 結論 |
|---|---|---|---|
| 1 | 藤甲兵自傷856 | **可校準修正** | 批141公式證偽, 改比例公式, engine.js+sgz.py+斷言#574/#437同步 |
| 2a | 威震華夏基礎35% | 吻合確認 | tactics_parsed.json rate:0.35 免修 |
| 2b | 武聖+5.00%(flat) | 吻合確認 | equips_parsed.json rateup val:0.05 nativeOnly 免修 |
| 2c | 虛實奇謀+12.83%(scaled) | 吻合確認 | 反推intel≈332.2, 落在典型值域, 既有公式免修 |
| 3 | 占卜-6.00% | 吻合確認(機制缺口舊揭露) | 數值6%精確吻合; 隨機單一類型+機率門檻仍是既有_est softfix, 本戰報未提供機率數字無法進一步校準 |
| 4 | 援其必攻12.00%/6.19% | **揭露(缺口)** | 12%基礎值吻合; 雙層結構+event-driven觸發+6.19%量級三項無法反推, 存錨點待user補樣本 |
| 5 | 仁德載世 219/488/0 | 吻合確認 | 三值差異可用「同一poolWant, 各自wounded pool clamp」機制完整解釋, 非公式矛盾 |
| 6a | 文武雙全+30 | 吻合確認 | perStack:30 flat 精確吻合 |
| 6b | 忍讓+3統率 | **揭露(全新缺口)** | 全庫查無任何忍讓數值實作(僅tech_options.json列名), 存錨點待user補截圖 |
| 6c | 定軍奇襲/齊射221 | **揭露(未知戰法)** | 「定軍奇襲」全庫查無, 與弓兵營BUILDING「齊射」同名巧合, 需user補完整戰法文字 |
| 6d | 火熾原燎160/普攻266/161 | 無法獨立驗證 | 缺caster/target屬性值, 公式結構未見矛盾, 不列校準候選 |
| 7 | 渲染層(失敗骰印/懲罰行序) | UI候選(不動code) | 兩點記錄如下 |

**桶計數**: 吻合確認 7 筆 / 可校準修正 1 筆 / 揭露(缺口) 3 筆 / 無法驗證(不計入三桶)1筆 / UI候選 1 筆(2小點)。

---

## 1. 藤甲兵自傷856(P0) — 可校準修正 [已落地]

**戰報**: 劉備(藤甲兵持有者, 正被姜維[火熾原燎]灼燒中)同回合連續兩行:
「藤甲兵」效果損兵856(9800→8944) → 緊接[火熾原燎]「灼燒」效果損兵160(8944→8784)。

**現行(批141)公式**: `bpDmg = dotTickDmg × bp.coef = 160 × 3.0 = 480`——與實測856相差376(78%), **證偽**。

**反推**: 856/160 = 5.35 ≈ 3.0/0.56 = 5.357(bp.coef/該筆dot自身coef之比, 而非bp.coef本身)。
設X=push當下「每單位coef基準額」(damage()公式`max(A,B)×coef`中max()部分, 對coef線性), 則
0.56X須圓整到160且3.0X須圓整到856——解出X僅存在於[285.17, 285.5)這一狹窄區間, 非巧合。

**結論**: 真實game行為 = 灼燒懲罰與本體DOT共用push當下同一份atk/def/troop/mit快照, 唯一差異是
main dot段用戰法自己的dotCoef(如0.56)而懲罰段改用bp.coef(3.0/兀突骨2.5)。新公式:
`bpDmg = dotTickDmg × (bp.coef / dotCoefUsed)`, 160×(3/0.56)≈857.14, 誤差<0.2%。

**實作**(不呼叫damage()第二次, 避免RNG流位移波及既有全部seeded斷言, 改用比例縮放既有d[0]代數等價寫法):
- `docs/engine.js`: k==="dot"施加端dotEntry新增第9欄(index 8)=dotCoef; dotSettle()改用比例公式,
  entry缺d[8]時零回歸退回舊公式。
- `sgz.py`: 對稱同步(_dot_entry追加_dot_coef, dot_settle()同款)。
- 斷言#574(新增, 3子項a/b/c)+斷言#437(a/d/e三處expect_total公式訂正, 機制驗證目標不變)。
- Node parity腳本交叉驗證雙引擎: `scratchpad/_b176_parity_dot_burn.js`(三案例逐位元吻合)。
- 錨點: `docs/data/calibration_anchors.json` → `dita_wodun_burn_penalty_20260808`。

---

## 2. 威震華夏發動率鏈(P0校準) — 吻合確認, 三段免修

35.00%(rate:0.35) → +5.00%(武聖, flat rateup val:0.05 nativeOnly) → +12.83%(虛實奇謀, scaled)。

- **35%基礎**: `tactics_parsed.json`威震華夏rate:0.35, 逐位元吻合。
- **+5.00%武聖**: `equips_parsed.json`武聖 effects[0]={k:rateup, val:0.05, nativeOnly:true}(無scale, 恆定flat), 精確吻合。
- **+12.83%虛實奇謀**: effects[1]={k:rateup, val:0.08, scale:"intel", nativeOnly:true, ifLeaderAptIs:"S"}。
  引擎公式`rv = val × rateScaleOf(caster,"intel")`(RATE_SCALE_DEFAULT_DIV≈384.6154, base=100)。
  反推: 12.83%/8% = 1.60375 ⇒ intel ≈ 332.2 —— 落在engine.js docstring所述「戰內即時素質典型值250~400」
  範圍內, 屬合理可信值。**既有公式無需修改即可自洽重現觀測值**, 免修。

錨點: `weizhenhuaxia_rate_chain_20260808`(CONFIRMED_NO_CHANGE)。

---

## 3. 占卜-6.00% — 吻合確認(數值), 機制缺口為既有揭露

`data/bingshu.json`占卜raw text:「每回合有一定機率隨機獲得降低受到的兵刃或謀略傷害」(無精確數字)。
現行`bingshu_parsed.json`: `{k:mitig, who:self, val:0.06, dur:1, everyRound:true}`——數值**6%精確吻合**戰報。
但raw text明示「隨機獲得」(單一類型二選一)+「一定機率」(非必然), 現行是「每回合必定套用、兩類型同時」的
既有_note已自曝softfix(`"softfix: randomDmgType缺→全傷 mitig"`)。本戰報只證實**某一次觸發恰好只顯示謀略
一行**(與「隨機單一類型」假說相容, 但不足以推翻現行「兩類型同時」的近似, 也未提供缺失的機率數字)——
維持現狀, 不擅自杜撰機率值。

---

## 4. 援其必攻12.00%/6.19% — 揭露(缺口), 12%基礎維持不動

**戰報**: 劉備施放仁德載世治療後緊接援其必攻發動, 7行減傷: 劉備(12.00%×2類)+關羽(6.19%×2類)+
法正(6.19%×2類)+劉備再一次(6.19%×2類)——劉備同時吃到12.00%與6.19%兩段獨立減傷。

`data/bingshu.json`raw text完全無百分比:「為損失兵力最多的友軍恢復兵力時，使其受到傷害降低，持續1回合。」
現行`bingshu_parsed.json`: 單一效果`{k:mitig, who:ally, val:0.12, rate:0.4, everyRound:true, targetSel:mostDamaged}`
(_note已自曝softfix: 兵書無dealtHeal反應式管線, 用「每回合40%機率」近似「觸發於治療時」)。

三點落差(皆無法閉式反推, 存錨點):
1. 本文明確event-driven(「恢復兵力時」), 戰報時序(仁德載世治療→緊接援其必攻)吻合此假說, 非每回合機率骰。
2. 現行僅單一12%效果命中1人(mostDamaged); 戰報顯示雙層——施放者自身12.00%(獨立段)+我方全體
   (含施放者自己再疊一次)6.19%(獨立第二段, 4人份行, 非單一目標)。
3. 6.19%量級: 12.00/6.19=1.939, 嘗試scale:command/intel於合理屬性值域(187~400)皆無法同時擬合
   12.00與6.19兩個數字, 現有曲線族(350/375/384.6/335/520)均無整數解——不擅自杜撰新常數。

**處置**: 現行實作維持不動(12%基礎值本身吻合, 但觸發機制與雙層結構不吻合)。
錨點: `yuanqibigong_two_tier_20260808`(GAP_DISCLOSED, NOT FIXED)。

---

## 5. 仁德載世治療219/488/0 — 吻合確認(機制解釋一致)

法正219/劉備488/關羽0(滿血)。heal消費端`poolWant = hcoef × healTroopBase`為**單一nominal值**(基於
caster劉備自身屬性/healBase, 與目標無關), 對每個目標**各自獨立**套用同一nominal額度, 但受該目標
「當下wounded量」clamp(`Math.min(poolWant, hurt.wounded, ...)`慣例, 同regen/heal既有clamp設計)。
關羽全滿血(wounded=0)→heal=0精確解釋; 法正/劉備兩者差異(219 vs 488)可用「劉備當下wounded更高
故未被clamp、法正wounded較低故被clamp在219」完整解釋, 無需假設不同caster或不同coef。**機制自洽,
免修**(未逐位元反推219/488的絕對值, 因缺法正/劉備當下實際wounded與劉備intel數值, 但無矛盾)。

---

## 6. 其餘欄位

- **文武雙全+30(關羽武力428.57)**: `perStack:30, stackKey:true`, 精確吻合(flat點數非%), 免修。
- **忍讓+3統率(姜維296.20)**: 全庫掃描(data/*.json, docs/data/*.json)僅`tech_options.json`列出
  「忍讓」為科技選項**名稱字串**(與利爪/祝福/躲閃/冰魄/集智同列), **無任何數值/效果欄位**——
  與武聖(equips)/占卜·援其必攻(bingshu)不同, 忍讓是**全新未建模缺口**, 非既有實作偏差。
  記錄+3 flat command供未來建置科技系統首個實測錨點, 本批不新增科技系統骨架(單一樣本不足以
  判斷flat/scale, 且超出對帳範圍)。錨點: `renrang_flat_command_20260808`(TODO_UNIMPLEMENTED)。
- **定軍奇襲/齊射221**: 全庫掃描完全查無「定軍奇襲」條目。「齊射」本身存在但現行是弓兵營Lv10
  城建BUILDING贈送戰法(coef:0.3 _est), 與戰報顯示的「[定軍奇襲]的「齊射[預備]」效果」(母戰法+
  具名子效果巢狀顯示)語意不同, 姜維/龐統極可能持有本庫完全未收錄的兵書/戰法「定軍奇襲」,
  221傷害量無法歸因(不知施放者是誰的intel/force、coef為何)。錨點: `dingjunqixi_unknown_tactic_20260808`
  (TODO_UNKNOWN_TACTIC)。
- **火熾原燎灼燒160/定軍奇襲齊射221/普攻266與161**: 缺caster/target的force/intel/command獨立數值,
  無法反推期望傷害供比對; damage()公式結構本身未見矛盾(藤甲兵856案已驗證公式線性正確性), 不列
  校準候選, 僅記錄供未來若有更多戰報樣本時交叉比對。

---

## 7. 渲染層情報(UI候選, 不動code)

1. **失敗骰也印**: 戰報顯示「[關羽][躲閃]效果因機率沒有生效」「[關羽]來自[關羽][疾戰突圍]的
   「準備時間」效果因機率沒有生效」——真實遊戲UI連未命中的機率判定都會顯示一行。我方TRACE
   目前僅在成功套用效果時才lg()輸出, 沒有「機率判定失敗」的通用印行慣例。UI改進候選, 影響
   面極廣(全庫每個e.rate/rateScale判定點皆需補印), 不在本批範圍內動code。
2. **藤甲兵懲罰行序**: 戰報顯示「藤甲兵」懲罰行(856)先於「灼燒」本體行(160)顯示, 但engine.js/
   sgz.py的dotSettle()迴圈內是先印本體dot的TRACE(line ~2235)才印懲罰TRACE(line ~2259)——順序
   相反。本批的數值修正(比例公式)已改為push時預計算兩者共用同一快照, 與顯示順序無關, 純屬
   TRACE字串輸出先後的cosmetic差異, 不影響任何斷言/數值, 本批不調整輸出順序(需求單記錄之)。

---

## 閘門結果

- `lint_tactics.py`(全量): 0違規, exit 0。
- `lint_tactics.py --selftest`: 通過220/失敗0(含本批連帶修復批175遺留的R20-drift victimSel別名缺口)。
- `sgz.py test`(demo自檢全量, 含新斷言#574): exit 0, 完整輸出見`scratchpad/_b176_test.txt`。
- `node --check docs/engine.js` / `node --check docs/app.js`: 皆OK。
- `python -m py_compile sgz.py lint_tactics.py`: 皆OK。
- smoke: `sgz.py sim 劉備,關羽,法正 / 諸葛亮,姜維,龐統`(盾vs弓)端到端跑完無崩潰。
- Node parity腳本(engine.js側獨立驗證斷言#574三案例): `scratchpad/_b176_parity_dot_burn.js`全PASS。

## 斷言範圍

`sgz.py`新增斷言#574(藤甲兵灼燒懲罰公式重建, 3子項a/b/c); 既有斷言#437(a/d/e)三處expect_total公式
同步訂正為批176比例公式(437b/c/e的歸屬/去重/對帳鐵則驗證目標不變)。

## 需user補的截圖清單

1. **援其必攻**完整官方本文(含百分比數字)——校準6.19%量級與雙層結構/event-driven觸發機制。
2. **忍讓**完整科技說明文字或截圖——目前全庫零實作, 僅知flat+3統率一筆樣本。
3. **定軍奇襲**完整戰法/兵書說明文字或截圖——全庫完全未收錄, 221傷害量無法歸因施放者/公式。
4. (低優先)**占卜**完整官方本文百分比——現行「機率隨機二選一」缺機率數字, 現用「必定套用兩類型」
   softfix免強牴觸戰報但機制仍是近似。
