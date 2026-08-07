# 批175台帳: SP劉曄計定謀決改版重建 + 屬性計算公式對帳

來源: user自YouTube深度解析視頻轉錄(2026-08-06), 全文見
`scratchpad/_recheck_user_rulings.md`「2026-08-06 SP劉曄改版+屬性計算公式」節。

## 工項A: SP劉曄「計定謀決」改版重建

### 落地形狀
`docs/data/tactics_parsed.json` 「計定謀決」(SP劉曄自帶, src:INNATE, cat:PASSIVE) 三效果:

1. `k:"stealStat"` — 智力段: `stat:"intel"`, `victimSel:"maxIntel"`(敵軍智力最高單體),
   `recipientSel:"maxIntel"`(我軍智力最高單體, **不是**恆等於caster自己), `amount:24`,
   `scale:"intel"`, `scaleDiv:520`, `scaleBase:0`。
2. `k:"stealStat"` — 武力段(全新, 舊版完全沒有): `stat:"force"`, `victimSel:"maxForce"`,
   `recipientSel:"maxForce"`, 其餘同上(amount/scale/scaleDiv/scaleBase皆相同——武力段的
   量也是**受caster智力**縮放, 非受caster武力縮放, 依user本文「(受智力影響)」逐句精確)。
3. `k:"heal"` — 治療段, **原樣不動**(user裁決「照舊」): `who:"ally"`, `coef:0.64`,
   `scale:"intel"`, `n:1`, `when:{on:"activeFired"}`。

### 新原語
- `e.victimSel`(stealStat專屬, 對稱既有`e.recipientSel`) — 從victimPool中用
  `pickByCriterion`精確鎖定maxIntel/maxForce等準則單體, 取代舊「全體都各自貢獻」或
  「隨機N名」語意。落地於 `docs/engine.js`(applyEffects k==="stealStat"分支) +
  `sgz.py`(同分支) + `lint_tactics.py`(KNOWN_EFFECT_FIELDS stealStat專屬集合)。
- `e.scaleBase` / `SCALE_G`第3參數 / `scaleOf`第4參數(跨k通用, 對稱`rateScaleOf`既有
  `base`參數precedent) — 覆寫曲線基準點(預設100)。計定謀決用`scaleBase:0`表達
  `1+智力/520`(基準點0), 標準`1+(v-100)/520`式無法精確重現user錨點(v=0時應得1.0,
  標準式得0.8077, 差100/520)。落地於engine.js `SCALE_G`/`scaleOf`/`lockedScaleOf`,
  sgz.py `SCALE_G`/`scale_of`/`locked_scale_of`, 對稱雙引擎, 全部既有呼叫端零回歸
  (第3/4參數皆選填, 未傳=100)。

### 公式精確值驗證(斷言#570)
`偷取量 = 24 × (1 + caster.eff("intel") / 520)`。isolated apply_effects()測試: caster
eff(intel)=260時, 實得偷取量=36.0000, 與手算`24×(1+260/520)=36`逐位元吻合(intel/force
兩段皆同一公式)。雙引擎(Python斷言#570 / Node smoke `570a`/`570b`)皆綠。

### eff()基準確認
`caster.eff("intel")`讀的是「戰內有效智力」——Unit建構式pipe:
`(base+alloc+flat)×apt×賽季乘 + CITY(城建) )×FACTION(陣營) + campStat(弓兵營)`,
已含兵種係數(apt)/陣營協力(FACTION)/城建(CITY+campStat), 符合user「兵種加成+陣營協力+
兵書後的戰內智力」描述的**前半段**(兵種+陣營+城建)。

**但有一個誠實揭露的順序缺口**: 「兵書後」這半句未必成立——`applyPassives()`內部是
**兩個獨立for迴圈**: 先跑全部PASSIVE/FORMATION/TROOP/COMMAND類戰法(計定謀決屬此,
cat:PASSIVE, 全域最優先一類), 迴圈跑完才輪到兵書(`if (u.bs.length) applyEffects(...)`)。
若caster持有「蠻勇非勇」一類智力加成兵書, 該兵書的+16%尚未套用時計定謀決就已讀值算出
steal量, 導致該量會略低於「完全套用兵書後」的理論值。

**未在本批調整**: 全域dispatch順序是engine.js/sgz.py的applyPassives()核心結構, 牽動全庫
所有PASSIVE/COMMAND類戰法與全部兵書交互, 修改風險/回歸面遠超單一戰法批次範圍, 依
「硬規則」不擅自變更全局系統。**待user專批裁決**是否需要讓PASSIVE類戰法晚於兵書(或至少
讓計定謀決這類「戰內屬性steal」類效果改讀prep完全結算後的快照)。

### 被動戰法結算順序
user描述「被動戰法結算順序較高(先於一般)」——查證後確認**已由既有機制滿足**, 未新增
額外排序: `applyPassives()`的`CAT_ORDER = ["PASSIVE","FORMATION","TROOP","COMMAND"]`
本就使PASSIVE類戰法(計定謀決cat:"PASSIVE")優先於FORMATION/TROOP/COMMAND三類結算。
上述「早於兵書」的順序缺口不屬於「被動戰法結算順序較低」這句話涵蓋範圍(user原話比較
的是被動vs一般戰法, 非被動vs兵書), 故列為獨立誠實揭露項, 不視為此句本身的缺口。

### 偷取=零和轉移
已改用既有`stealStat`族原語(對稱雁行陣/先登死士/顧盼生姿precedent), 真正zero-sum:
victim現有量不足時只能偷到那麼多(`min(wantEach, avail)`), 不無中生有。取代舊版兩個獨立
`k:"stat"`各自`add:∓24`、彼此無連動的近似(舊版即使敵方智力為0, 我方仍固定拿24, 且雙方
增減量不保證相等)。

### calibration_anchors.json
已新增 `sp_liuye_jidingmoujue_20260806` 條目(公式/曲線基準點/實作位置/被動順序caveat
全部記載), 見該檔案。

---

## 工項B: 屬性計算公式對帳

| # | 項目 | user視頻公式 | 引擎現值 | 結論 |
|---|---|---|---|---|
| B-1 | 兵種係數 | S=120%/A=100%/B=85%/C=70% | `APT_PCT={S:1.20,A:1.00,B:0.85,C:0.70,D:0.55}` (engine.js L529 / sgz.py L282) | **完全吻合, 免修**(斷言#573) |
| B-2 | 仙人tag特例 | B=115%/C=100%(取代通用85%/70%) | 舊版無此特例(仙人tag批169已入庫但未接適性係數) | **確認缺口, 已修**: 新增`APT_PCT_XIAN={B:1.15,C:1.00}`, `aptPct()`/`apt_pct()`讀`g.tags`含"仙"時覆寫(斷言#572, 左慈/于吉/華佗三將受益) |
| B-3 | 國家隊係數 | 國家隊10%/官渡2+1=7%/非國家隊0 | `FACTION=1.10`(全同陣營三人時×1.10) | 我方無「國家隊/官渡」子系統, 僅有「同陣營三人」簡化模型, **10%一項吻合**, 官渡7%子情境不適用(記錄, 未實作缺失系統, 非本批範圍) |
| B-4 | 城建科技(弓兵營+10) | 滿級弓兵營全屬性+10 | 兩套並存: (a) `campStat`=弓兵種限定+campLv×1(Lv10=+10, **與user描述逐位元吻合**); (b) `CITY=20`——**無條件**套用於雙方所有單位所有屬性(不分兵種/城建等級), 與(a)是完全獨立的第二套"城建"常數 | **(a)吻合免修。(b)是額外的、user視頻未提及的全域+20系統**, 誠實記錄差異, 依硬規則(城建全局系統別亂動)**不擅改**, 待user裁決CITY=20是否應移除/調整/或代表視頻未涵蓋的另一機制 |
| B-5 | 蠻勇非勇兵書×16% | 兵書加成=以上各項之和×16% | `docs/data/bingshu_parsed.json`「蠻勇非勇」: `k:"stat", stat:"intel", addOfCasterStat:"force", addRate:0.16` — 效果=「智力 += 戰內有效武力×16%」 | 與**官方wiki本文**(`data/bingshu.json`: 「提高自身智力屬性，提高數值等同於自身武力屬性的16%」)逐字吻合。user視頻公式欄「蠻勇=以上各項之和×16%」應理解為「蠻勇非勇對intel的加成=(caster戰內有效force,即前段兵種/陣營/城建算完的力)×16%」的簡化敘述, 與現行實作**語意一致**(intel的16%加成基數正是「以上各項算完的force」), ×16%數值本身**吻合免修** |

### 各項結論摘要
- **B-1兵種係數**: 免修, 逐位元吻合。
- **B-2仙人特例**: 缺口已修(engine.js `aptPct`/sgz.py `apt_pct`新增tag覆寫分支, 斷言#572
  + Node smoke `572a-d`雙引擎綠)。
- **B-3國家隊係數**: 我方無此子系統, 記錄不適用, 未新增(非本批範圍, 需user後續裁決是否
  要建整套「國家隊/官渡」陣營科技系統)。
- **B-4城建**: 弓兵營+10吻合; 但另有一個user視頻未提及的全域CITY=20常數同時存在——
  記錄差異待裁, 未動(全局系統, 硬規則明文禁止本批擅動)。
- **B-5蠻勇非勇**: ×16%數值吻合, 現行force→intel的addOfCasterStat機制已精確對應官方wiki
  本文, 免修。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

- `lint_tactics.py`: 全綠(0違規), 見 `scratchpad/_b175_lint_final.txt` / `_b175_gate.txt`。
- `python sgz.py test`(--selftest等效, 全庫214+6+新增筆全部assert): 全綠, 斷言#569-573
  新增, 見 `scratchpad/_b175_test.txt`。
- `node --check docs/engine.js`: OK。
- Node smoke(`scratchpad/_b175_smoke_js.js` → `_b175_smoke_js_out.txt`): 17項ALL PASS
  (569雙選標a/b/d/e/f/g/h/i八項、570公式精確值a/b兩項、572仙人tag a/b/c(×2)/d(×2)六項、
  571治療端到端一項)。

## 新原語清單
- `e.victimSel`(stealStat專屬字串, targetSel準則) — engine.js/sgz.py/lint_tactics.py。
- `e.scaleBase` / `SCALE_G`第3參數 / `scaleOf`第4參數(跨k通用) — engine.js/sgz.py/
  lint_tactics.py。
- `APT_PCT_XIAN`(engine.js)/`APT_PCT_XIAN`(sgz.py) — 仙人tag適性覆寫表, 非資料層原語,
  純引擎常數, 無需lint登記。

## 斷言範圍
sgz.py `demo()` 新增 #569-573(5組, 覆蓋雙選標targeting/520公式精確值/治療零回歸/仙人
適性mutation test/兵種係數對帳), 並更新既有#413(舊版k=="stat"結構斷言→新版stealStat
結構斷言, 隨戰法本身改版同步更新, 非新增獨立編號)。Node smoke另以等價方式覆蓋
JS引擎側#569/#570/#572/#571(JS端因activeFired反應式closure封裝於fight()內部, 改用
端到端fight()+stat bucket統計驗證, 與Python版本原理一致)。

## 未在本批處理、待user裁決的項目
1. 計定謀決PASSIVE類戰法早於兵書dispatch順序(見工項A「eff基準確認」段)。
2. B-3國家隊/官渡陣營科技子系統(我方引擎目前無此模型)。
3. B-4 CITY=20全域城建常數與弓兵營campStat=10是否重複/是否應合併或移除(全局系統,
   本批依硬規則不擅動)。
