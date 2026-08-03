# 重啟檢查戰役 chunk 8/8 pass1 — 嫌疑池B類第101-113筆(資料層 triage, 戰役收官)

**角色**: 實作第一棒(本檔)。第二棒 sonnet 覆核判定並做引擎級/機制欄重建。  
**範圍**: B_approx 第101-113筆, 13筆(出其不意→談心)。  
**硬規則**: 本棒只改 `docs/data/tactics_parsed.json` 的 `_note`/`_todo` 文字 + 本報告; **禁改數值/機制欄、禁 git**。

方法: 三判協議(chunk6/7 pass1 格式)  
- **判①候選**: 機制半邊缺失 / 條件子句被吃 / 數值無出處疑舊版殘影 — **不改機制**, 工單寫清+引擎消費端證據  
- **判②已改**: 近似仍最優 — 升格頂層 `_todo`  
- **判③已改**: 註記過期、實作已精確 — 清理/標過期 + 追加「批152複核」

**chunk6/7 教訓已內化**:
1. 提①前先 grep 引擎消費端(既有原語可拼則勿偽「缺引擎」)
2. 建議改欄前確認該 k 分支真讀哪些欄(勿改死欄位)

依據: `data/tactics.json` effectText(唯一對齊) ↔ `docs/data/tactics_parsed.json` ↔  
`scratchpad/_b147_grok_B_numeric_audit.json`(情報) ↔ `scratchpad/_recheck_user_rulings.md`(裁決最高)

---

## 13筆名單

1.出其不意 2.奮突 3.左右開弓 4.挾勢弄權 5.暗藏玄機 6.矢志不移  
7.腹背受敵 8.騎虎難下 9.挑釁 10.援救 11.橫掃 12.毒氣 13.談心

---

## 統計

| 主判 | 筆數 | 名單 |
|---|---|---|
| ①候選 | 1 | 腹背受敵 |
| ②已改 | 3 | 矢志不移, 挑釁, 援救 |
| ③已改 | 9 | 出其不意, 奮突, 左右開弓, 挾勢弄權, 暗藏玄機, 騎虎難下, 橫掃, 毒氣, 談心 |

(無 hasSrc:false 特案; 挑釁等低星雖本文短, 皆有 effectText, 照常逐子句比對。)

---

## 逐筆表

| # | 名稱 | 初判 | 發現(逐子句) | 建議(sonnet 工單) |
|---|---|---|---|---|
| 1 | 出其不意 | ③已改 | prep1 + n2 + choices 計窮/繳械 weight 35/35/15/15 → **恰好** 50/50 狀態 × **30%** 延2回合(非「近似」)。舊 note「權重70/30 近似」過期。 | 無機制工單。rate 0.35 vs src actRate 0.2 見數值覆核(不改)。 |
| 2 | 奮突 | ③已改 | stack per0.12 max3 stackPer:attack dmgType:phys + disarm rate0.35 when dealtDamage normalOnly。全文精確。 | 無。audit missing 6%=滿級取B。 |
| 3 | 左右開弓 | ③已改 | critUp0.13 pre-coef 真擲骰 + coef1.8 + dot0.9/2/force ifEnemyTroop:騎。精確。 | 無。 |
| 4 | 挾勢弄權 | ③已改 | coef1.86 intel + chaos dur1。精確。 | 無。 |
| 5 | 暗藏玄機 | ③已改 | charge coef1.44 追打 + extraHits intel0.92 **ifSameTargetIsLeader**(批31 條件分支)。精確。 | 無。 |
| 6 | 矢志不移 | ②已改 | 武力 ramp R3–7 +15…+75 **正確**(pushStatAdd 同src刷新=累計絕對值)。splash val0.5=群攻100%×50% **EV**, 非真骰。 | 擴 splash 消費端 procRate; 資料 val→1.0+rate0.5。`_todo` 已升格。 |
| 7 | 腹背受敵 | ①候選 | 本文=**敵軍智力最高者打自己隊友**(內鬨)。現行 caster 雙段 1.16 **方向全錯**; 舊 note「我軍智力最高」亦誤。 | 見下方①工單(mainTargetAlly+targetSel 既有可拼)。**勿**只改 note。 |
| 8 | 騎虎難下 | ③已改 | when attacked otherAlly + healblock eventTarget + rate0.35 coef0.72 n2。精確。 | 無。 |
| 9 | 挑釁 | ②已改 | taunt n3 dur1 **精確**; mitig0.1 為 `_est`(C級簡化詞條無%錨)。 | 維持 `_est`+effects[1]._todo; 查得官方%再覆寫。 |
| 10 | 援救 | ②已改 | 數值 0.75/0.5/dur2/intel **對**; 「指定一人掛急救」選標仍鬆(監聽任意友軍 damaged)。 | 比照草船借箭 jiuJi+requireJiuJi。`_todo` 已升格。 |
| 11 | 橫掃 | ③已改 | splash val0.4 dur1 群攻40%。精確。 | 無。 |
| 12 | 毒氣 | ③已改 | prep1 coef1 + dot0.5/2/intel name中毒。精確。 | 無。 |
| 13 | 談心 | ③已改 | immune chaos dur3 n1 rate0.45。精確。 | 無。 |

---

## ①候選細節: 腹背受敵(消費端 grep 證據)

**本文**(唯一對齊):  
> 逄紀自帶。使敵軍智力最高者對其自身另一名隊友造成一次謀略攻擊，具備獨特借力打力機制。

**現行**: `coef:1.16` + `extraHits[{coef:1.16, kind:intel, who:sameTarget}]` → **caster** 對隨機敵打兩段謀略; `_est:true`。

**既有原語可拼**(勿重造輪子):

| 元件 | 證據 | 用途 |
|---|---|---|
| `targetSel:"maxIntel"` | `engine.js` ~L8578 `pickByCriterion(foesOf(u), t.targetSel)` 寫入 `_mainHitTgt` | 鎖定敵軍智力最高者為「被操控出手者」 |
| `who:"mainTargetAlly"` | `engine.js` fireExtraHits ~L3728-3760; `sgz.py` ~L3848+; **偽書相間** precedent | 強制 tgt 對其隊友結算傷害(atk=tgt, 用**敵方自身**屬性) |
| `kind:"intel"` | extraHits 既有 | 謀略攻擊 |

**缺口(真①, 非「完全無原語」)**:

1. **引擎**: 主迴圈選標門檻 `if (t.coef || (t.hitsRepeat && t.effectsPerHit))`(~L8521) — `coef===0` 時 **整段跳過**, `targetSel` 無法單獨寫入 `_mainHitTgt`。  
   → 建議擴為 `t.coef || t.targetSel || (hitsRepeat…)`(或等價 selectOnly), 使「只選標不打 caster 傷」可行; 內層 `if (t.coef) hit(...)` 已支援 coef0 不打傷(~L8578)。
2. **資料**(第二棒改): `coef→0`, `targetSel:"maxIntel"`, `extraHits:[{who:"mainTargetAlly", kind:"intel", coef:<_est>}]`, **刪** caster 雙段 sameTarget。
3. **數值**: 本文**無數值錨點**; 1.16 維持 `_est`, 不得杜撰新數字。

**否決項**: 勿再寫「我軍智力最高 / srcSel:maxIntel(友軍池)」— `srcSel` 只掃 `alliesOf(u)`(`engine.js` ~L3708), 與本文敵軍方向相反。

---

## 數值覆核(本文查無出處 → 疑似舊版殘影/誤植/估計; 本棒不改數值欄)

| 戰法 | 欄位 | 實作 | 本文 | 定性 |
|---|---|---|---|---|
| 腹背受敵 | coef / extraHits.coef | 1.16×2 | **無數值** | **_est 設計值**(借力機制未建前的佔位); 重建後仍應 `_est` 至查得官方傷害率 |
| 挑釁 | mitig.val | 0.1 | 無% | **_est 保守估計**(教義/設計值模式, 已 `_todo`) |
| 出其不意 | rate | 0.35 | 無箭頭; src actRate=**0.2** | **疑似滿級慣例或誤植** — 全庫其餘 A-prep `src actRate==parsed rate`, 本筆唯一偏離; 批82 寫「改滿級0.35」。**不改**, 交 sonnet/user 裁定 |
| 矢志不移 | force add 15..75 | ramp 中間值 | 每回合+15×5 | **非杜撰**(累計絕對值建模, 同酒池肉林) |
| 矢志不移 | splash.val | 0.5 | 100%×50%機率 | **EV 折算**(非殘影; 見②) |
| 奮突等 | missing 低位% | — | A%→B% 的 A | **滿級取B 誤報模式a** |

其餘 grok missing 低位%(6%/6.5%/45%/93%/72%/46%/20%/36%/37.5%/20%/25%)一律 **滿級取B 誤報**。

談心 rate0.45 vs src actRate0.23: 本文明示「23%→45%」, 滿級取B, **非問題**。

---

## 本棒已做資料層改動

| 檔 | 改動 |
|---|---|
| `docs/data/tactics_parsed.json` | 13 筆皆追加「批152複核」`_note`; 3 筆升格/寫入 `_todo`(矢志不移/腹背受敵/援救); 挑釁 effects[1]._todo 追加批152 |
| 本報告 | `scratchpad/_recheck_chunk8_pass1.md` |
| 輔助 | `scratchpad/_b152_chunk8_dump.json`, `scratchpad/_b152_patch_chunk8.py`(可棄) |

**未改**: 任何 coef/rate/val/mult/effects 結構/其他檔/git。

---

## 給 sonnet 的優先工單

### ①(機制/引擎)

1. **腹背受敵** — 最高優先(戰役收官唯一①)  
   - 引擎: coef0 + targetSel 仍寫 `_mainHitTgt`  
   - 資料: coef0 + targetSel maxIntel + extraHits mainTargetAlly intel; 刪 caster 雙段  
   - 驗證: 出手者=敵智最高、受害者=其隊友、傷害 scale 用**敵方** intel; 3人隊全滅友軍時 dests 空不 crash  
   - 傷害率維持 `_est` 至有官方數字  

### ②(不改機制, 已 `_todo`)

- **矢志不移** — splash 50% 真骰(需消費端)  
- **挑釁** — mitig 官方% 待查  
- **援救** — 指定一人 jiuJi 窗  

### ③

其餘 9 筆無需機制工單。

---

## 驗收

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

PYTHONIOENCODING=utf-8 python lint_tactics.py
→ 總違規數: 0 (見 scratchpad/_b152_lint.txt)
```

本棒 pass1 完成(戰役 chunk8/8 收官)。第二棒 sonnet 請依上方①工單做機制/引擎重建與行為級驗證; 否決時比照 chunk6/7, 先追消費端再動欄。
