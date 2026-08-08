# 批177 對帳台帳 — 仁德載世6.19%減傷歸屬訂正 + 援其必攻單層mostDamaged event-driven重建

user裁決2026-08-08「那個6.19是仁德載世的減傷」，訂正批176 `yuanqibigong_two_tier_20260808` 把戰報
8行減傷全數誤掛到援其必攻名下、解讀出不存在的「雙層結構」。user追加細則：「援其必攻單層12%正確，
但受益者=被標記的人——即便治療是2人群體或全體3人，只有首位觸發12%（單一受益者，非所有受療者）」。

## 一、仁德載世本文有無6.19%這句

**有**。`data/tactics.json`「仁德載世」effectText：

> 每回合治療我軍群體（2-3人，治療率34%→68%，受智力影響），**並使其受到傷害降低4%（受智力影響），
> 持續1回合**，且有5%→10%機率對敵軍單體施加虛弱（無法造成傷害）狀態，持續1回合，自身為主將時，
> 施加虛弱狀態的機率提高至12.5%→25%

基礎值是**4%**（非批177任務單初始猜測的6%），且本文明文scale受智力影響。

## 二、建模形狀

`docs/data/tactics_parsed.json`「仁德載世」`effects[1]`（mitig段）**早已存在**（批28/82/114建置，
非本批新建）：

```json
{"k":"mitig","who":"ally","val":0.04,"dur":1,"scale":"intel","scaleAtPrep":true,
 "everyRound":true,"n":2,"nMax":3}
```

目標n/nMax與heal段（effects[0]）完全對稱——3人份、val基於caster（劉備）自身intel縮放（與各別受療者
無關）。戰報中「關羽/法正/劉備」3人皆同一數值6.19%，精確吻合此結構（即使關羽已滿血heal=0，仍列入
mitig，因mitig與heal共用同一份dests，非獨立選標）。**本效果無需任何修改，維持現狀。**

只在`_note3`新增一段驗算記錄（batch177確認），未動功能欄位。

## 三、6.19%縮放反推

0.0619 / 0.04 = 1.5475。現行`scaleOf/SCALE_G(v,div,base) = max(0,1+(v-base)/div)`，未帶
`e.scaleDiv`/`e.scaleBase`時div=350（全域SCALE預設）/base=100（標準基準點）。

解 `1+(intel-100)/350 = 1.5475` → **intel ≈ 291.625**——落在批176
（`weizhenhuaxia_rate_chain_20260808`）同款反推方法論確立的「戰內即時素質典型值250~400」合理值域
內，**擬合成功**，與現行div:350公式自洽，免修/CONFIRMED。

**350 vs 375曲線族caveat**：本效果`_note2`（批35 C）早已揭露曲線族未定。本次樣本若改代入div:375，
解得intel≈305.3，**同樣落在合理值域**——兩曲線族本樣本皆可自洽解釋，**非排他性證據**，不足以在
350/375之間仲裁（僅機鑑先識/警戒已有六點實測錨點佐證375，本效果不套用）。已記錄至新錨點
`rendezaishi_mitig_scale_20260808`。

## 四、援其必攻修正

**本文**（`data/bingshu.json`）：「為損失兵力最多的友軍恢復兵力時，使其受到傷害降低，持續1回合。」

「其」= 損失兵力最多的友軍（**mostDamaged**）——本文自帶單一受益者選標準則，天然只選1人，
**與user追加細則「單一受益者」完全吻合**，不需要另外發明「首位/標記」機制。劉備即本場mostDamaged
（剛承受856藤甲自傷+160灼燒DoT，troop全隊最低），與user「首位受療者」措辭在本樣本下重合。

批176舊實作 `{who:ally, val:0.12, rate:0.4, everyRound:true, targetSel:mostDamaged}`——
target/value部分已對（12.00%精確吻合、mostDamaged選標也對），問題只在**觸發機制**：`rate:0.4
everyRound`是「dealtHeal無bs管線」的機率softfix近似，非本文明示的event-driven「恢復兵力時」語意。

**修正**：`docs/data/bingshu_parsed.json`援其必攻改為：

```json
{"k":"mitig","who":"ally","val":0.12,"dur":1,"targetSel":"mostDamaged","when":{"on":"dealtHeal"}}
```

移除`rate`/`everyRound`，新增兵書層級dealtHeal反應式管線（`onDealHealBs`/`on_deal_heal_bs`，對稱既有
`onDealBs`/dealtDamage方向），首次補上heal方向消費端。

**關鍵設計**：`targetSel:"mostDamaged"`在每次dealtHeal觸發時皆**獨立重新evaluate整個ally
pool**（`pickByCriterion`/`pick_by_criterion`不讀取觸發本次事件的`hurt`/`tgt`參數）——已用單元測試
驗證：即使觸發事件的是「非mostDamaged」的另一個受療者（如法正被治療觸發事件），受益者仍正確收斂到
mostDamaged（劉備），不依賴猜測heal目標陣列的內部疊代順序。`hitFlags`同回合每效果限1次的既有機制，
天然滿足「單一受益者/不重複疊加」語意。

## 五、引擎工程改動（雙引擎對稱）

- `docs/engine.js`：
  - `onHitBs`過濾新增排除`dealtHeal`（否則被靜默誤收，同批K activeFired排除理由）。
  - 新增`this.onDealHealBs`陣列（Unit建構式）。
  - `dealtHealFor()`早退guard補上`onDealHealBs`；新增消費迴圈（對稱`dealtDamageFor()`內
    `onDealBs`消費區塊風格）。
- `sgz.py`：`on_hit_bs`/`on_deal_heal_bs`/`dealt_heal_for()`同步鏡像修改。
- 兩引擎行為透過`scratchpad/_b177_parity.js`（Node直接require `docs/engine.js`）逐位元交叉驗證，
  22項檢查全PASS，與`sgz.py`側斷言#575/#576完全對稱。

## 六、斷言範圍

`sgz.py` demo()新增斷言 **#575**（仁德載世mitig段6.19%量級校準：結構前置+白箱`scale_of`公式精確值
+mutation對照組div=375區辨力+端到端`apply_effects`黑箱驗證）與 **#576**（援其必攻結構前置+
`on_deal_heal_bs`架構收錄+單一受益者收斂到mostDamaged而非觸發事件的hurt+hitFlags去重+雙來源疊加
非互斥的劉備案例最終值0.1819）。

## 七、閘門結果（PYTHONIOENCODING=utf-8）

| 項目 | 結果 |
|---|---|
| `python lint_tactics.py`（全量） | exit 0，0違規（見`scratchpad/_b177_lint_full.txt`） |
| `python lint_tactics.py --selftest` | exit 0，通過220/失敗0（見`scratchpad/_b177_lint_selftest.txt`） |
| `python sgz.py test`（demo自檢全量，含#575/#576） | exit 0（見`scratchpad/_b177_test.txt`） |
| `node --check docs/engine.js` | OK |
| `node --check docs/app.js` | OK |
| `python -m py_compile sgz.py` | OK |
| smoke: `sgz.py sim 劉備,關羽,法正 / 諸葛亮,姜維,龐統` | exit 0，端到端跑完無崩潰 |
| Node parity（`scratchpad/_b177_parity.js`，engine.js側獨立驗證#575/#576） | 22項全PASS |

## 八、改動檔案清單

- `docs/data/bingshu_parsed.json`：援其必攻 effects[0] 重建（who/val不變，移除rate/everyRound，
  新增targetSel+when.on:dealtHeal，_note全面訂正）。
- `docs/data/tactics_parsed.json`：仁德載世 effects[1] 新增`_note3`驗算記錄（功能欄位不變）。
- `docs/data/calibration_anchors.json`：`yuanqibigong_two_tier_20260808`標記SUPERSEDED並訂正為
  `corrected_attribution`子物件；新增`rendezaishi_mitig_scale_20260808`錨點。
- `docs/engine.js`：`onHitBs`排除dealtHeal、新增`onDealHealBs`、`dealtHealFor()`新增消費區塊。
- `sgz.py`：鏡像上列engine.js改動；demo()新增斷言#575/#576。
- `scratchpad/_b177_parity.js`（新建）：Node parity驗證腳本。
- `scratchpad/_b177_test.txt`／`_b177_lint_full.txt`／`_b177_lint_selftest.txt`／
  `_b177_smoke_py_out.txt`（新建）：閘門輸出存檔。

## 九、殘留caveat（誠實揭露，不擅自杜撰）

1. **350 vs 375曲線族**：本樣本對兩者皆自洽，非排他性證據，維持既有350預設不變。
2. **「被標記者/首位」精確定義**：本樣本下與mostDamaged完全重合，無法排除「另有一套與mostDamaged
   不一致的優先序」的可能性（例如若未來樣本出現「非mostDamaged的隊友被治療、卻仍是mostDamaged的
   人得到12%」以外的組合）。已在`_note`與calibration_anchors中誠實記錄，待更多戰報樣本才能完全
   排除歧義。
3. 未修改`data/tactics.json`、`data/bingshu_parsed.json`（根目錄版）、`generals.json`，未進行任何
   git操作。
