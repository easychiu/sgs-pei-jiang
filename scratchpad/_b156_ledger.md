# 批156台帳: 重啟檢查戰役收尾技術債專批

## 工項A: 捨身救主 doubleTrigger 死資料接線(hit()核心)

### 本文核對(data/tactics.json, id cmo0yccet000kg8f8mlhspzix)
effectText逐字引句:「...該效果降低5次後，自身受到傷害時有17.5%→35%機率（受統率影響）將該次傷害
視為2次（傷害數值不變），以額外觸發反擊、急救等效果。」——子句確實存在，非批126杜撰/舊版殘影。
結論: **接線**(非除名)。

### 缺口診斷(比批145揭露更深一層)
批145只揭露「hit()/damage()消費端完全不讀hookKind:"doubleTrigger"」，本批複查發現還有第二層缺口:
push端(k==="preDmgHook"註冊, engine.js ~6837/sgz.py apply_effects k=="preDmgHook"分支)過去只複製
val/step/max/hits/rate/dmgType/pct/delayRounds/reducePct/dur/selfAmp 十一個欄位，唯獨doubleTrigger
真正需要的 afterSteps/scale 兩個欄位**從未透傳**給實際掛鉤物件——即使只補hit()端消費邏輯，若不補
push端，dt_hook.afterSteps/scale 讀到的永遠是undefined，門檻形同虛設、scale縮放失效。雙重死資料。

### 實作(雙引擎對稱)
1. **push端**: `preDmgHook` 註冊新增透傳 `afterSteps/scale/scaleDiv/base` 四欄位(engine.js
   `Unit`建構式preDmgHook分支/sgz.py `apply_effects` k=="preDmgHook"分支)。對其餘既有hookKind
   (probVoid/probMitig/stepMitig/deferSettle)是undefined的no-op，零回歸。
2. **反擊迴圈抽出為共用函式**: engine.js `fireCounters(dst, src, dmg, isNormal, kind, onDeal)`/
   sgz.py `fire_counters(dst, src, dmg, is_normal, kind, on_deal)` —— 從 `hit()` 原本內嵌的
   `dst.counters` 迴圈原樣搬出(純搬移, 逐行等價), 讓正常路徑與doubleTrigger重播路徑共用同一份
   邏輯，避免複製貼上兩份日後各自漂移。
3. **hit()尾端新增doubleTrigger消費**(counterGuards段之後、`return dmg`之前): 讀
   `dst.preDmgHooks`(JS)/`dst.pre_dmg_hooks`(PY)裡 hookKind==="doubleTrigger" 的掛鉤；
   `afterSteps`門檻讀同陣列裡本戰法自己的 non-selfAmp `stepMitig` 掛鉤之 `hits`(該值已在
   本次 `damage()` 呼叫內就地遞增)；門檻通過後 `rate × rateScaleOf(dst, scale, scaleDiv, base)`
   擲骰命中則：重播 `onEvent(dst, src, isNormal, dmg, kind)`(驅動急救等 `on:"damaged"` 反應式,
   受既有hitFlags同回合最多1次節流——重播只是給第一次未命中機率骰的戰法多一次獨立骰的機會)
   + 重播 `fireCounters(...)`(反擊)。**不**重播 `onDeal`(src的dealtDamage反應, 本文未提及)、
   **不**重複扣troop(dmg數值不變, 對應本文「傷害數值不變」明文)。無掛鉤時 `find()`/`next()`
   恆回傳 undefined/None，直接早退，對全庫其餘單位零行為差、零額外開銷。

### 斷言(sgz.py demo(), #485起)
- **485/485a**: 資料層前置(afterSteps:5/rate:0.35/scale:command) + push端欄位透傳mutation檢定
  (過去afterSteps/scale不會出現在註冊後的掛鉤物件上)。
- **486(回歸不變性, 對應user令(a))**: N=50場獨立`hit()`呼叫(無doubleTrigger掛鉤的一般單位)，
  onEvent/onDeal皆恰觸發1次、troop扣減量恰為dmg，與HEAD既有行為一致。
- **487(mutation test, 對應user令(b))**: stepMitig步數以5次真實受擊餵到afterSteps門檻，掛合成
  counter(ofDamage:0.1)，`random.random`/`Math.random` mock為恆0.0——onEvent重播1次(共2次)、
  counter觸發2次(src.troop減損=dmg×0.1×2)、dst.troop僅扣dmg一次。**拿掉hit()尾端doubleTrigger
  消費端(或push端afterSteps/scale透傳)此斷言必炸**。
- **488(afterSteps門檻gating)**: stepMitig步數僅2次(未達門檻5)，即使rate擲骰恆命中，
  doubleTrigger仍不應觸發(onEvent僅1次/counter僅1次)。

JS側對稱驗證: `scratchpad/_b156_smoke_js.js`(485-488全數OK + 20場隨機對局smoke, 其中1場含
SP典韋自然跑過真實doubleTrigger路徑無異常)。

### 資料/文件同步
- `docs/data/tactics_parsed.json` 捨身救主 doubleTrigger 效果段 `_note` 追記批156接線說明；
  頂層 `_todo`(舊「未建模」揭露)已移除(問題已解決)。
- `lint_tactics.py`: `PER_KIND_FIELDS["preDmgHook"]` 旁的afterSteps註解、R20別名表(「傷害結算前
  攔截」)同步改寫為「已消費」狀態(afterSteps/doubleTrigger token不再是R20-drift缺口)。

---

## 工項B: docs/matchmaker.js teamGateOkLocal 補齊apt/leaderTypes閘

### 缺口
`teamGateOkLocal(gate, factions)` 過去只查 `gate.factions`，不查 `gate.apt`(engine.js `teamGateOk`
批76起支援, 武鋒陣「三名武將兵種適性均不相同」)也不查 `gate.leaderTypes`(批148新增, 三勢陣「主將
自帶突擊或主動戰法時」)——配將推薦端對這兩類陣法戰法過度樂觀放行(引擎戰鬥時仍會依真實apt/
leaderType正確過濾掉，只是matchmaker決選當下不知道，可能把名額浪費在事後才發現不生效的陣法上)。

### 實作(最小diff, 未整理/重排該檔其餘任何行)
1. `pickInheritTactics(POOL, TAC_DATA, TAC_TIER, NONEQUIP, team, troop, teamFactions)` 內新增
   `apts`/`leaderType` 兩個區域變數，計算方式對稱 engine.js `fight()` 呼叫端(`aptsA`/
   `leaderTypeA`)：`apts = team.map(n => (POOL[n]?.apt || {})[troop])`；
   `leaderType = team.length ? (POOL[team[0]]?.tactic || {}).type : undefined`。POOL/team/troop
   三者皆為該函式既有參數，未變動任何外部資料流。
2. `teamGateOkLocal(gate, factions, apts, leaderType)` 簽章新增後兩參數，補上 `gate.apt`(allDiff/
   allSame, 讀`apts`)與 `gate.leaderTypes`(白名單`includes`, 讀`leaderType`)兩段判斷，語意逐行
   對稱 `engine.js` 的 `teamGateOk`。
3. `apt`閘缺輸入(`apts`為`undefined`/空陣列)時**保守放行**(對稱engine.js「未知gate種類/皆無:
   保守放行」既有慣例)——本批呼叫端理論上恆有值，此為防禦性設計，非資料流變動。`leaderTypes`閘
   則是白名單語意，`undefined`(主將無自帶戰法或查無記錄)本就不在白名單內，`includes(undefined)`
   恆false，與engine.js同段行為一致，不算「輸入缺失保守放行」情形。
4. `teamGateOkLocal` 加入 `root.Matchmaker` 匯出列表(供E2E測試腳本直接驗證，對稱該檔既有
   `troopMismatch`/`holderHasActiveTactic`等匯出慣例)。

### 驗證: `scratchpad/_b156_mm_check.js`
- 直接呼叫 `teamGateOkLocal`：factions/apt/leaderTypes 三閘各自的允許/擋人案例(含apt閘輸入缺失
  保守放行、複合閘AND語意)共17項單元檢查全數OK。
- 端到端: 透過 `scratchpad/mm_harness.js` 載入真實POOL/TAC_DATA，確認武鋒陣資料帶`apt:"allDiff"`、
  三勢陣資料帶`leaderTypes`；並用`pickInheritTactics`交換主將(呂布=active自帶天下無雙 vs
  張飛=passive自帶燕人咆哮)驗證三勢陣不會被誤配給passive主將隊。
- 全數20項檢查OK，見`scratchpad/_b156_mm_check_out.txt`(若重跑請另存)。

diff行數: `docs/matchmaker.js` 本批實際新增約40行(pickInheritTactics內apts/leaderType計算
+teamGateOkLocal簽章與apt/leaderTypes兩段判斷+匯出列表1行)，未觸碰該檔其餘任何既有行(該檔
working tree另有Gemini協作的armGauntlet/isAtkProc等pre-existing未提交修改，非本批所為)。

---

## 閘門結果(全綠, PYTHONIOENCODING=utf-8)
- `lint_tactics.py --selftest`: 通過208 失敗0 (`scratchpad/_b156_lint_selftest.txt`)
- `lint_tactics.py`(全庫): 0違規 (`scratchpad/_b156_lint_full.txt`)
- `python3 sgz.py test`: exit 0, 全部斷言含新增#485-488通過 (`scratchpad/_b156_test.txt`)
- `node --check docs/engine.js`: OK
- `node --check docs/matchmaker.js`: OK
- `node scratchpad/_b156_smoke_js.js`: ok=30 fail=0 (`scratchpad/_b156_smoke_js_out.txt`)
- `node scratchpad/_b156_mm_check.js`: ok=20 fail=0

## 卡住項
無。兩工項皆完整接線+驗證閉環，未發現需user裁決的模糊點。
