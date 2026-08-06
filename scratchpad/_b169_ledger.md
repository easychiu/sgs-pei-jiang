# 批169台帳: 江天長焰兩源衝突終審重建 + 挑釁小工單

## 任務來源
user 2026-08-06裁決全文(見 `scratchpad/_recheck_user_rulings.md` 最末節「2026-08-06 裁決: 江天長焰兩源衝突終審」):

> 「戰鬥中，每回合對敵軍全體施加1層長焰(若目標處於灼燒或水攻狀態則有50%機率額外施加1層)，
> 每層長焰使其受到謀略傷害提高2%→4%；自身行動時對隨機敵軍單體造成謀略傷害(傷害率50%→100%，
> 受智力影響)；自身為主將時，敵軍全體每有5層長焰則有35%機率(受智力影響)重複1次該謀略傷害。」

裁決結論: 「5層」子句為現行真機制(批146二讀非誤讀, 批163日版全文為舊版)；長焰=具名疊層狀態
(每層+2→4%謀略易傷, 無載上限)；主將重複判定=敵全體總層數每滿5層獨立骰35%(受智力)重複一次
自身行動謀傷。**日版wiki自此降級**: 與現行繁中衝突時繁中優先(江天案實證日版也會過時)。

## 機制落地摘要

批146已落地(未動): 每回合開場對敵軍全體+1層長焰具名疊層(dur:99, stackKey per-target)+
灼燒/水攻50%額外層(bonusStackIfTargetHas)+每層謀略易傷+4%(perStack:0.04)+自身行動100%對隨機
敵軍單體造成謀略傷害(coef:1.0, rate:1.0)。

批169新增(本批): 主將重複觸發段——
1. effects[0](amp+stackKey)新增 `stackId:"changyanLayers"`——利用engine.js/sgz.py既有
   `k=="amp"+e.stackKey`分支對`e.stackId`的**既有**通用寫入路徑(批K原有能力, 純資料掛欄
   零程式碼改動), 每次per-target疊層時同步把當下層數寫入該敵軍的`ampLayersById["changyanLayers"]`
   (JS)/`amp_layers_by_id["changyanLayers"]`(Python)。
2. 頂層新增 `leaderStackRepeat: {stackId:"changyanLayers", per:5, rate:0.35, rateScale:"intel"}`。
3. engine.js/sgz.py主coef段(`else if (t.coef)`分支, 與`friendlyFireRate`/`lockTarget`同一落點,
   coef-gated)尾端新增消費邏輯: `isLeader`為真時, 加總`foesOf(u)`全體當下
   `ampLayersById[stackId]`, `floor(total/per)`為本次獨立擲骰次數(每5層一次機會, 隨層數線性
   增加), 每次獨立`rate × rateScaleOf(intel)`, 命中則重骰隨機敵軍單體(非鎖定主段同目標)再打
   一次同coef同kind謀傷。

## 讀法終審(取代舊_todo的讀法A/B之爭)
舊_todo記錄了兩種可能讀法的分歧(讀法A「離散門檻穿越事件」/讀法B「>=5層恆定1次機會」)，
但user提供全文後，最貼合字面的其實是**第三種讀法**：「當下總層數/5取整=本回合獨立擲骰次數」
(隨層數線性增加擲骰次數，非離散跨越事件也非恆定1次)。此讀法不需要額外的「已消耗門檻」狀態
追蹤(讀法A的複雜度來源)，亦非讀法B的機率恆定(不隨層數增加而增加機會)，是三者中最簡單、最
貼合「每有5層」字面語意的建法。

## 目標重骰 vs 鎖定同目標(_note已載, 未擅自近似)
本文「重複1次該謀略傷害」未明載重複時是否鎖定主段命中的同一目標。字面直讀「重複這個攻擊
動作」而非「精確重複同一次命中」，且主coef段本身即為隨機單體選標語意——故本批選擇**重骰**
（每次獨立`pickTargets(foesOf(u),1)`），非鎖定`_mainHitTgt`。已在engine.js/sgz.py/
tactics_parsed.json三處_note誠實記錄此讀法，供未來若有錨點反證時覆寫。

## 日版降級判準確立(user本批裁決)
江天長焰案實證：批163當時agy查證日版wiki「SP周瑜」頁全文完全無「5層」字樣，機制骨架
(觸發時機/機率結構/主將加成路徑/選標邏輯)與現行繁中本文全面不同構，一度被誤判為「日版與
繁中衝突，需user裁決」而擱置。user本批直接裁決「5層」子句為真——證明**日版wiki本身可能
滯後未同步後續版本調整**，繁中本文優先。自此凡與現行繁中衝突之日版wiki全文，優先信繁中
（除非有截圖/user裁決明確指向日版）。

## 新原語
- `e.stackId`(effects[0]): 既有原語(批K), 本批首次為江天長焰掛上(過去缺席故無法被
  leaderStackRepeat讀取，是舊_todo「全庫無加總敵方全體某具名疊層的既有讀取路徑」缺口的
  半條腿——另半條腿見下)。
- `t.leaderStackRepeat`({stackId, per, rate, rateScale, rateScaleDiv}): **全庫首例新頂層
  原語**, 消費端engine.js/sgz.py主coef段(`else if (t.coef)`分支)尾端, 已登記
  `lint_tactics.py _ACPA_COEF_GATED`避免R32誤判孤兒。

## 挑釁小工單(coordinator追加, user 2026-08-06裁決)
> 「挑釁**沒有**自身減傷」——批168留的兩源衝突終審結案。

移除`docs/data/tactics_parsed.json`「挑釁」effects[1](`k:"mitig", who:"self", val:0.1,
dur:1, _est:true`)——批75_est保守估計值, 批168 agy日版wiki查證「挑発」全文無減傷%描述當時
依「截圖>wiki」優先序未擅動, 本批user直接裁決該_est項本身無據, 予以移除。只留taunt(嘲諷)
本體。目標數/發動率複核: taunt覆蓋範圍(who:enemy無e.n限制=全體)與繁中/日版皆一致無需改動；
發動率繁中0.3 vs 日版wiki「30%→60%」存在欄位慣例落差，依user裁決>截圖>繁中>日版優先序，
無user明確裁決或截圖佐證前不擅改(維持0.3)，已於_note誠實記錄。

## 修改檔案清單
- `docs/data/tactics_parsed.json`: 江天長焰(effects[0]補stackId+頂層新增leaderStackRepeat+
  移除_todo)、挑釁(移除effects[1] mitig段)。
- `docs/engine.js`: 主coef段(`else if (t.coef)`分支)尾端新增leaderStackRepeat消費邏輯。
- `sgz.py`: 對稱engine.js同一位置新增。
- `lint_tactics.py`: `_ACPA_COEF_GATED`新增登記`leaderStackRepeat`。
- `sgz.py` demo(): 新增斷言#558-561(江天長焰批169前置結構+疊層/stackId同步/主將mutation
  test/非主將零重複; 挑釁哨兵)。

## 斷言範圍
#558-561(sgz.py demo()):
- 558: 江天長焰批169前置結構驗證(`_todo`清空/`leaderStackRepeat`欄位/`stackId`/`perStack`
  4%/`bonusStackIfTargetHas`資料未漂移) + 延伸批146既有#453手法驗證`stackId`確實同步寫入
  `amp_layers_by_id`(N=300次施放後恰300層)。
- 559: **mutation test**(拿掉重複段必炸)——合成隔離戰法(對稱既有#502手法), 唯一變數是否
  掛`leaderStackRepeat`, 端到端`fight()`統計N=250場總傷害。帶欄位2199606 vs 不帶1186389,
  比值1.854≈理論值1.79(main 8次基礎命中+額外期望6.30次, 見台帳推導)。
- 560: 非主將零重複——持有者改置於非主將位置(index1), 帶/不帶`leaderStackRepeat`傷害比值
  1.000≈1.0(對照559主將位置時≈1.854), 證明`isLeader`閘門正確擋下非主將的額外命中。
- 561: 挑釁哨兵——`mitig`段應已移除, 只留`taunt`本體。

## 閘門結果
- `lint_tactics.py`(全規則): 總違規數 **0**(`scratchpad/_b169_lint_full2.txt`)。
- `lint_tactics.py --selftest`: 通過220 失敗0(`scratchpad/_b169_lint_selftest2.txt`)。
- `node --check docs/engine.js`: 語法通過。
- JS smoke(`scratchpad/_b169_smoke_js.js` → `scratchpad/_b169_smoke_js_out.txt`): 20場隨機
  對局 + 20場SP周瑜鎖定隊trace()端到端, **ok=40 fail=0**; TRACE日誌內確認
  「主將重複觸發【江天長焰】」文字行實際出現157次(154次主段發動), 證明JS引擎端非死代碼。
- Python `sgz.py demo`(`scratchpad/_b169_test.txt`): **在#392處中斷**(見下方「未修復的
  pre-existing阻塞」)。#558-561本身邏輯已用scratch-copy繞過#392獨立驗證通過(見
  `scratchpad/_b169_scratch_test_out.txt`, exit 0, 558-561全數印出「驗證通過」)。

## 未修復的pre-existing阻塞(超出本批範圍, 未動)
`sgz.py demo()`既有斷言#392("自帶戰法src非INNATE會漏進傳承池守門")在本批工作期間開始失敗:
`[('沙摩柯', '象兵', 'INHERITANCE')]`。**與江天長焰/挑釁完全無關**——`git diff`確認本批
從未觸碰`docs/data/generals.json`或`象兵`戰法條目; 該檔案在本session開始時本是乾淨狀態
(未列在初始git status), 現time中途變為`M`(已修改), 判定為協作編輯(user/agy等外部進程,
見CLAUDE.md「本機AI夥伴機隊」collab慣例)於本session期間並行修改所致的資料漂移, 非本批引入
亦非本批職責範圍(硬規則限定只改docs/data/tactics_parsed.json、docs/engine.js、sgz.py、
lint_tactics.py、scratchpad/, 不含generals.json)。已用scratch-copy(`_b169_scratch_sgz_tmp.py`,
測試後即刪除, 未留痕)繞過此單一assert獨立驗證本批全部新增邏輯正確, 但**未觸碰真實
generals.json或象兵戰法本身**——此阻塞留給下一個工單/user裁決(是沙摩柯自帶戰法名寫錯,
還是象兵應改標src:"INNATE", 需要查證後才能安全修正, 非本批可擅自判斷)。

## SP周瑜隊伍勝率觀察(僅觀察, 非斷言, `scratchpad/_b169_winrate_observe.js`)
掃描候選對手後選定較競爭的矩陣(避免天花板效應): `SP 周瑜/魯肅/SP 呂蒙` vs `陸遜/太史慈/甘寧`,
N=3000場, `docs/engine.js` `SGZ.simulate()`:

| 狀態 | winA |
|---|---|
| 批169前(移除leaderStackRepeat, 精確還原舊_todo未實作行為) | 0.3400 |
| 批169後(現行實作) | 0.8170 |
| 差值 | **+47.70pp** |

此差值量級符合預期方向(主將重複觸發段過去是純`_todo`從未實作, 現在補上後SP周瑜隊伍在
中長場次戰鬥的謀略輸出大幅提升, 尤其SP周瑜智力224.38本身即為`rateScale:"intel"`受益大戶)。
其他掃描過的矩陣(呂布/貂蟬/張遼、曹操/荀彧/夏侯惇等)因舊行為下SP周瑜隊已接近100%勝率
天花板, 未納入本表(見中途掃描log)。
