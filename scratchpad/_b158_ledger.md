# 批158台帳: 威武並昭「看破」機率制重修

**開頭鐵律記錄**: 批157的「減法扣點」模型(`mit = max(0, mitAfterPierce - ignoreMitigVal)`)是統籌
過度推導, user 2026-08-04裁決「33%受速度影響 發動看破 不是33%-24%藤甲 不要自作主張」明確駁回,
本批全面重修，取代批157原有結算公式。

## 1. 問題診斷

批157把本文「自身每回合獲得16.5%→33%看破（受速度影響，持續1回合，造成傷害時無視目標一定比例的
受到傷害降低效果）」誤讀成「33%是無視減傷的幅度」，據此發明了 `mit - ignoreMitigVal` 減法扣點公式，
並把「受速度影響」錯接到縮放**扣點量的數值**上（`scale:"speed"` + `scaleOf()`）。

但原文語法其實是「每回合**獲得**33%[的]看破」——33%是「這一回合是否獲得看破狀態」這件事本身的
**發動機率**（受速度影響縮放），不是「無視多少減傷」的幅度。一旦當回合成功判定，造成傷害時對目標的
mitig是**完全無視（歸零）**，不是按33%打折扣。

## 2. 新模型

- `rate:0.33` + `rateScale:"speed"`（機率欄，沿用全庫既有 `effects[].rate`+`rateScale` 機率縮放慣例，
  曲線走 `rateScaleOf()`，非 `scaleOf()`；無威武並昭專屬實測錨點，沿用預設 `RATE_SCALE_DEFAULT_DIV`
  ≈384.6，對稱十二奇策/一身是膽等既有戰法在缺乏專屬校準樣本時的既有慣例，不擅自杜撰除數）。
- `val:1`（binary旗標，純粹代表「本回合是否持有看破狀態」，不再是批157時代的扣點量數值）。
- `dur:1` + `everyRound:true` 不變（每回合重新擲骰判定）。
- 移除批157的 `scale:"speed"` 欄位（用於縮放扣點量的數值曲線，現行val已是binary旗標不需要）。

## 3. 消費端變更（engine.js / sgz.py）

`damage()` 的 mit 計算式：

- 舊（批157）：`mit = max(0, mitAfterPierce - max(0, src.addbonus("ignoreMitig")))`（減法扣點）
- 新（批158）：`mit = src.addbonus("ignoreMitig") > 0 ? 0 : mitAfterPierce`（二元歸零）

看破狀態存在與否之間**無中間值**——不再有「16.5%半級部分抵銷」這種按幅度折算的行為。

`applyEffects()`/`apply_effects()` 的 push 端本身**不需要改動邏輯**：由於進到 `k=="ignoreMitig"` 分支
代表通用 `eRate` 前置區塊（`e.rate`+`e.rateScale`）+ `everyRound` 分支已經判定成功（機率已在更早的
閘門擲骰過），這裡只負責「記錄本回合已持有看破」，屬全域既有 `everyRound`+`rate`+`rateScale` 機制
（批30/批59/無雙CO批2 既有原語拼裝），**零引擎新增能力**，只是資料層+ `damage()` mit 公式改了。

`svVal(e.val)`/`sv_val(e["val"])` 呼叫維持不動：因為 `e.scale` 已被移除，這兩個函式對缺 `scale` 的
效果本就是no-op passthrough，保留呼叫純粹是零額外行為差異下的最小改動（未特地簡化成直接讀
`e.val`，降低diff面積）。

`effDesc()`（engine.js顯示層）：`case "ignoreMitig"` 從 `看破·無視受到傷害降低${p(val)}${d}` 改為
`看破·完全無視受到傷害降低${d}`（不再顯示val%，因val已非可讀百分比，對稱既有 `k=="pierce"` /
`"insight"` 等binary狀態顯示慣例）。sgz.py無TRACE機制，無對應顯示層改動。

## 4. lint_tactics.py 同步

- `PER_KIND_FIELDS["ignoreMitig"]` 註解更新：val已改為binary旗標，機率語意改由全域 `rate`+
  `rateScale` 承載。`rate`/`rateScale`/`rateScaleDiv` 本就是 `KNOWN_EFFECT_FIELDS` 全域欄位
  （line 570/737），**不需要**新增到 `PER_KIND_FIELDS["ignoreMitig"]` 白名單本身。
- 詞彙表「看破」條目更新：從「減法扣點」改為「二元歸零」描述。
- R43 header comment 更新：ignoreMitig 段落補上批158機率制說明。
- **新增 `KNOWN_EFFECT_FIELDS` 全域欄位 `_note4`**（對稱既有 `_note`/`_note2`/`_note3` 的累加式歷史
  記錄慣例，威武並昭ignoreMitig效果首次疊到第4層note）——這是本批唯一真正影響lint規則行為的變更
  （R9原本會把 `_note4` 判為引擎不讀的未知欄位，全庫掃描抓到1筆，已修）。
- R43測試fixture（`_base_tactic(effects=[{"k": "ignoreMitig", "val": 0.33/0.65, ...}])`）維持不動：
  R43只檢查 `e.get("k")` 是否為 `"ignoreMitig"`，不涉及val數值形狀，批158模型變更不影響R43規則
  本身是否觸發。

## 5. 斷言重寫（sgz.py demo() #489系列）

- **489a**（oracle驗證）：沿用批157即有結論（看破在場時應精確抵銷至=無牆），改寫措辭為「二元歸零」，
  結論本身不變（因批157測試用的ignoreMitig值0.33本就>目標mitig值0.24，兩種模型在該特定樣本下算出
  同一結果）。
- **489b**（核心mutation test，全新設計）：批157原「16.5%未滿級部分抵銷」測試在二元模型下已**失效**
  （不再有部分抵銷這回事），改寫為「看破值0.01（遠小於藤甲24%mitig）在二元歸零模型下仍應完全抵銷」
  ——這是能直接抓到「有沒有不小心把批157減法公式加回來」的關鍵防線：若mit公式被誤還原成減法，
  0.01远小於0.24，只能扣掉一點點，傷害會顯著低於「完全抵銷」的期望值，此斷言會直接翻紅。
- **489c**（pierce↔ignoreMitig疊加mutation test）：期望比值從 `(1-0.1)/(1-0.5)` 改為
  `(1-0.0)/(1-0.5)=2.0`（看破在場後mit恆為0，不再是按ignoreMitig值再扣一部分）。
- **489d/489e**（圈定範圍：兵書/兵種營不限來源）：邏輯不變（批158不動圈界），push值從0.5改為1
  （對齊新資料的binary慣例，但由於二元模型下數值大小本就不影響結果，這只是風格對齊非必要修改）。
- **489f（新增）**：機率制端到端接線驗證——用真實 `TACTICS["威武並昭"]` 資料（非合成效果）直接呼叫
  `apply_effects(..., own_turn=True)`，N=3000次試驗統計經驗發動率，應收斂至
  `rate(0.33) × rate_scale_of(speed=80)` 理論值（容差0.03）。此測試同時也是「everyRound族每次呼叫
  只擲一次骰」的迴歸防線：若被雙重擲骰，機率會被平方（0.33×0.948≈0.313 → 誤判成≈0.098），遠超容差
  必定翻紅。
- **489g（新增）**：速度縮放方向性驗證（對稱204一身是膽既有慣例）——速度80 vs 速度300兩組經驗發動率
  應分別收斂至各自的 `rate_scale_of()` 預測值，且高速度組顯著高於低速度組，證明 `rateScale:"speed"`
  確實生效、非死欄位。

全部斷言（含既有#1-488）雙引擎皆綠，見 `scratchpad/_b158_test.txt`。

## 6. JS smoke test

`scratchpad/_b158_smoke_js.js`（取代 `_b157_smoke_js.js`，內容全面改寫對稱sgz.py新版489系列，
含機率制端到端驗證489f/g，用 `Math.random` 覆寫做seeded RNG統計試驗）+ 20場隨機對局smoke。
輸出見 `scratchpad/_b158_smoke_js_out.txt`，`ok=37 fail=0`。

## 7. 皇馬vs法官盾 trace

`scratchpad/_b158_run_hm_vs_fg.js`（取代 `_b157_run_hm_vs_fg.js`）→ `scratchpad/_b158_hm_vs_fg.txt`。

| 版本 | 結果 | 我方餘 | 敵方餘 |
|---|---|---|---|
| 批157前(聯賽#19舊結果) | 法官盾勝(判定,8回合) | 13688 | 24148 |
| 批157(減法扣點, 已駁回) | 法官盾勝(判定,8回合) | 23247 | 23356 |
| 批158(機率制二元歸零) | **皇馬槍勝**(判定,8回合) | 18718 | 14574 |

trace逐回合可見看破確實是機率性觸發（非每回合固定生效）：
R1/R4/R7/R8命中（`看破·完全無視受到傷害降低`），R2/R3/R5/R6落空
（`SP 馬超〔威武並昭〕每回合判定〔51%機率〕未觸發`）——8回合中5次判定成功 vs 理論值33%×速度縮放
（受戰中速度buff推升，機率顯示45%~65%區間浮動，符合`rateScale:"speed"`即時縮放預期），符合單場
小樣本的合理波動範圍。批158回合命中時是完全免疫藤甲兵減傷（而非批157版本的16.08%殘留），使命中的
那幾個回合輸出顯著提升，此役由平手翻轉為皇馬槍小勝——**單場結果僅供trace驗證行為正確性，非用於
評分/天梯結論**（機率制本質上場次間會有變異，需league.js大樣本統計才能得出可靠評分，此非本批範圍）。

## 8. 閘門結果彙總

| 閘門 | 結果 | 檔案 |
|---|---|---|
| node --check docs/engine.js | 通過 | - |
| sgz.py import | 通過 | - |
| lint_tactics.py --selftest | 通過 220/0失敗 | scratchpad/_b158_lint_selftest.txt |
| lint_tactics.py（全庫掃描） | 通過 總違規數0 | scratchpad/_b158_lint_full.txt |
| python sgz.py test（含新增489f/489g） | 通過 exit 0 | scratchpad/_b158_test.txt |
| node scratchpad/_b158_smoke_js.js | 通過 ok=37 fail=0 | scratchpad/_b158_smoke_js_out.txt |
| 皇馬vs法官盾 trace | 已重跑 | scratchpad/_b158_hm_vs_fg.txt |

## 9. 修改檔案清單

- `docs/data/tactics_parsed.json` — 威武並昭 effects[0]（val/dur/rate/rateScale/everyRound + _note4）
- `docs/engine.js` — `damage()` mit公式二元化、push端註解、`effDesc()` `case "ignoreMitig"` 顯示文字
- `sgz.py` — `damage()` mit公式二元化、`apply_effects()` push端註解、demo() #489系列全面重寫
- `lint_tactics.py` — `KNOWN_EFFECT_FIELDS` 新增 `_note4`、`PER_KIND_FIELDS["ignoreMitig"]` 註解、
  詞彙表「看破」條目、R43 header comment
- `scratchpad/_b158_smoke_js.js`（新建，取代`_b157_smoke_js.js`的驗收角色）
- `scratchpad/_b158_run_hm_vs_fg.js` / `scratchpad/_b158_hm_vs_fg.txt`（新建）
- `scratchpad/_b158_test.txt` / `_b158_lint_selftest.txt` / `_b158_lint_full.txt` /
  `_b158_smoke_js_out.txt`（gate輸出存檔）

**未動**: `data/tactics.json`（硬規則絕不動）、`docs/app.js`（不在授權清單內，且「看破」字面出現處是
原始效果文字顯示，與本批val/rate資料形狀變更無關）。全程未執行任何git操作。
