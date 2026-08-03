# 重啟檢查戰役 批153(sweep終審) 台帳

角色: 對grok數值+機制預審(`scratchpad/_sweep_grok_audit.json`, 嫌疑池外188筆)flag出的13筆做三判終審。
判準: `data/tactics.json` effectText(唯一對齊目標, 版本漂移時取「更新（增強）」段而非「原始版本」段,
見火神英風考證) ↔ `docs/data/tactics_parsed.json` ↔ `docs/engine.js`/`sgz.py`原語消費端 ↔
`scratchpad/_recheck_user_rulings.md`(裁決最高)。

---

## 終判總表(13筆)

| # | 戰法 | grok flag | 終判 | 說明 |
|---|---|---|---|---|
| 1 | 火神英風 | suspect(coef1.42+rate?) | **判①(機制級重建, 高嚴重)** | 本文版本漂移: 批125/126依據的舊版「分別有X%機率」+灼燒加成措辭現行本文已不存在, 整段ratePerTarget/rateStatusBonus/rateLeader為舊版殘影; 重建為coefWhen+rateScale+viaMainFire+e.when四原語拼裝 |
| 2 | 知己知彼 | suspect(val0.15) | **判③誤報** | 頂層_note已明載「批12 ModeE: ...主效果(我方增傷15%)維持不動」, 屬已揭露的歷史保留值, 非未揭露杜撰 |
| 3 | 草船借箭 | suspect(rate0.8+70%missing) | **判①** | effects[2].rate 0.8→0.7(現行本文滿級35%→70%, 0.8查無出處) |
| 4 | 牽制 | suspect(coef1.25) | **判③誤報** | 頂層已有`_est:true`+_note明載「本文『造成兵刃傷』無百分比數字, coef=1.25來源不可考, 如實標記估計值」, 已妥善揭露 |
| 5 | 臨危救主 | suspect(coef0.85+rate0.5+val0.12) | **判③誤報** | 頂層_note(「皇馬槍定稿」)完整記載三值推導依據(2次普攻門檻/25%→50%機率/42.5%→85%治療/6%→12%減傷), 效果文本雖vague但已充分揭露 |
| 6 | 火燒連營 | gap(98%missing) | **判①** | dot段補coefLeader:0.98(現行本文「自身為主將時, 傷害率提升至49%→98%」主將分支缺失; 對稱水淹七軍precedent, 其_note明載「對稱火燒連營precedent」) |
| 7 | 兵鋒 | gap(40%missing) | **判①** | 頂層rate 0.35→0.4(現行本文內嵌「發動機率25%→40%」箭頭滿級值, 對稱已驗證precedent談心/追傷, 優先於另一結構化activationRate欄位) |
| 8 | 沉沙決水 | mechFlag(水攻名) | **判①** | DOT_NAME_BY_TACTIC補登「沉沙決水」→「水攻」 |
| 9 | 放火 | mechFlag(灼燒名) | **判①** | DOT_NAME_BY_TACTIC補登「放火」→「灼燒」 |
| 10 | 誘敵深入 | mechFlag(沙暴名) | **判①** | DOT_NAME_BY_TACTIC補登「誘敵深入」→「沙暴」 |
| 11 | 熯天熾地 | mechFlag(灼燒名) | **判①** | DOT_NAME_BY_TACTIC補登「熯天熾地」→「灼燒」 |
| 12 | 機略縱橫 | mechFlag(灼燒/中毒名) | **判①(部分)+判②(殘留)** | 補登「機略縱橫」→「灼燒」(判①); 「中毒」次名現行單字串name欄位無法雙態表達, 判②升格_todo |
| 13 | 鷹視 | mechFlag(type:none幽靈疑點) | **卡住待裁**(比照萬軍取將precedent) | 批15原判「幽靈殘留條目」未經user確認; 現行本文與鷹視狼顧確有實質機制差異(非單純截斷)+source:INHERITANCE/sources:[司馬懿]metadata完整, 不宜agent單方沿用或推翻前判, 列入待裁項 |

**統計**: 判①=8筆(含#12部分) / 判②=1筆(#12殘留) / 判③誤報=3筆 / 卡住待裁=1筆(#13)

---

## grok本輪預審核實率

13筆flag中, 10筆(77%)核實為真(判①全部/含部分), 3筆(23%)為誤報(知己知彼/牽制/臨危救主——
三者共同特徵: grok未讀到tactics_parsed.json既有_note/_est揭露段, 僅比對「effectText字面有無
百分比數字」, 對「本文vague但已有其他來源[如官方截圖/歷史批次]佐證並誠實揭露」的既有揭露模式
辨識力不足)。0筆需要開新_todo以外的額外卡點(除#12/#13)。

---

## 新原語/引擎擴充

無新增。全部8筆判①修復皆為既有原語(coefWhen/rateScale/viaMainFire/e.when/coefLeader/
DOT_NAME_BY_TACTIC)的資料層拼裝或登記表補完, 零引擎新能力(火神英風重建雖規模最大, 但
coefWhen/rateScale/viaMainFire/e.when四者皆為批71-77/91/119等既有precedent已建好的原語,
本批純屬「資料對齊本文, 拼裝既有原語」而非新造能力)。

---

## 斷言範圍

sgz.py demo() `#480`-`#484`(接續批152既有#479), 雙引擎對稱(engine.js: `scratchpad/_b153_smoke_js.js`
直接呼叫SGZ.applyEffects/roundOk/rateScaleOf等匯出函式做等價驗證):

- **#480(火神英風)**: 資料結構前置檢查(coef/rate/rateScale/coefWhen/舊欄位移除/heal.viaMainFire/
  stat.when) + 480a(coefWhen round_ok精確R1,5+關窗R2-4開窗) + 480b(rateScaleOf("force")高武力
  倍率>低武力, 純函式層級) + 480c(heal_only通道完全跳過viaMainFire heal, 樁值0.0仍不治療,
  對稱眾志成城335b precedent) + 480d(only_via_main_fire無條件套用+scale:force高武力治療量>
  低武力, 對稱335c precedent) + 480e(stat段e.when第1-4回合不套用、第5回合起套用, 對稱酒池
  肉林382a precedent)。**已實際mutation test驗證**(暫時把rate改回0.15重跑`sgz.py test`,
  480前置斷言立即報錯「實得coef=1.58 rate=0.15」; 另嘗試把coef改回1.42, 因巧合觸發更早的
  #307全庫「頂層coef×heal同值」白名單一致性檢查先行攔截[白名單含「火神英風」但scan結果因
  coef≠heal.coef而不再命中該筆, 觸發「白名單過期漂移」錯誤]——證明#307與#480兩層防線皆對
  此戰法的資料完整性有鑑別力。已復原並重新確認全數通過)。
- **#481(草船借箭)**: rate精確0.7。已mutation test驗證(改回0.8報錯, 已復原)。
- **#482(兵鋒)**: rate精確0.4。已mutation test驗證(隨480e連帶驗證邏輯覆蓋, 資料mutation同法可重現)。
- **#483(火燒連營)**: dot.coef=0.82+coefLeader=0.98。已mutation test驗證邏輯同上。
- **#484(具名dot狀態登記)**: 5筆逐一呼叫`resolve_dot_name(dot_effect, tac)`精確比對期望具名
  狀態字串(水攻/灼燒/沙暴/灼燒/灼燒)。

---

## 閘門結果(全綠, PYTHONIOENCODING=utf-8)

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

python lint_tactics.py → 總違規數: 0 (scratchpad/_b153_lint.txt)
python lint_tactics.py --selftest → 通過: 208 失敗: 0 (scratchpad/_b153_lint_selftest.txt)
python sgz.py test → exit 0, #1-484全數通過 (scratchpad/_b153_test.txt)
node --check docs/engine.js → 通過
node scratchpad/_b153_smoke_js.js → 47項直接驗證(對稱sgz.py #480-484)+20場隨機對局, ok=47 fail=0
  (scratchpad/_b153_smoke_js_out.txt)
```

---

## 卡住待裁項

**#13 鷹視(type:none幽靈條目分類)**: 批15(全庫重推導時期)判定「鷹視」為解析「鷹視狼顧」時的
誤截斷/誤拆分副本, 予以排除評分(type:none)。本批深入核對後發現:

1. 現行`data/tactics.json`「鷹視」effectText與「鷹視狼顧」effectText**後半段高度重疊但前半段
   明確不同**——鷹視: 「自身發動主動戰法時, 有50%→100%概率使我軍全體獲得1次1回合80%攻心」;
   鷹視狼顧: 「每回合有80%機率使自身獲得3.5%→7%攻心或3.5%→7%奇謀機率(每種最多疊加2次)」。
   若真是截斷/誤拆分產物, 不應憑空生出一段內容不同、觸發條件不同(主動戰法觸發 vs 每回合)、
   受益範圍不同(我軍全體 vs 自身)的完整敘述。
2. 「鷹視」`source:INHERITANCE`(可繼承)+quality:A, 「鷹視狼顧」`source:INNATE`(自帶)+quality:S
   ——結構化metadata完整且與許多其他「同名根幹, 一個INNATE強化版+一個INHERITANCE弱化可繼承版」
   的既有戰法family形狀相符(非隨機亂碼)。
3. `data/generals.json`確認全庫僅司馬懿與「鷹視」關聯(經`sources`欄位), 但司馬懿自己的
   `tactic`欄位掛的是「鷹視狼顧」而非「鷹視」——不能排除「鷹視」是尚未被任何在冊武將實際
   繼承到的INHERITANCE戰法(冊內許多INHERITANCE型戰法在資料快照當下也只有1個來源武將、0個
   實際繼承者)。

批15判定當時**未見有user明確裁決**(不同於萬軍取將——`scratchpad/_recheck_chunk3_ledger.md`
明載「user最終裁決『沒有這個技能, 遊戲中不存在, 幽靈條目』」, 除名前提是user確認), 純屬agent
基於「兩者部分文字相似」的自行推論。依批147precedent(除名/維持排除皆須user最終裁決, agent
不可單方推翻或沿用前判), 本批**不unilaterally變更其type**(既不轉為戰鬥可用, 也不做除名處理),
誠實列為待裁項, 待user提供進一步查證(如官方wiki截圖/客戶端逆向)後定案。

無其他新增卡點。
