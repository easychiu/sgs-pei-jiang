# 重啟檢查戰役 chunk 7/8 台帳 — 嫌疑池B類第76-100筆(第二棒: 覆核pass1 + 判①引擎級重建)

角色: 實作第二棒(本檔, sonnet)。覆核第一棒(grok, `scratchpad/_recheck_chunk7_pass1.md`)的三判結果,
對判①候選逐筆自行覆核本文+引擎程式碼(否決權), 成立者落地(2筆需擴引擎, 4筆純資料/純拼裝既有原語)。
範圍: B_approx池第76-100筆, 25筆(虎衛軍→偃旗息鼓)。

依據: `data/tactics.json` effectText(唯一對齊, 逐筆重新讀取) ↔ `docs/data/tactics_parsed.json` ↔
`docs/engine.js`/`sgz.py`(逐一追蹤原語實際消費端程式碼) ↔ `scratchpad/_recheck_user_rulings.md`(裁決最高)。

---

## 0. pass1覆核總結

**方法**: `git diff docs/data/tactics_parsed.json`結構化比對(python剝除`_note`/`_todo`/`_note2`欄位
後逐戰法深度比對, 對全部25筆做遍歷, 非僅抽樣)確認pass1只動了文字層(_note/_todo追加), 零數值/機制
欄變更(25筆皆有文字追加, 結構完全零差異——與pass1報告自陳一致)。隨後對pass1的6筆①候選逐筆重讀
本文(`data/tactics.json` effectText, 全部6筆現行文字與pass1轉述逐字核對無誤)+追蹤引擎程式碼(非僅
信任其論證)。

**否決**: 0筆。pass1的6筆①候選(虎踞鷹揚/解煩衛/連環計/長驅直入/非攻制勝/鴆毒)自行覆核後全數確認
成立, 方向與pass1建議一致; 僅解煩衛/連環計兩筆在「如何落地」上做了比pass1建議更精確的引擎設計
(見下方逐筆說明), 非否決其判斷。

**②已改6筆(鎮扼防拒/鐵騎驅馳/雲聚影從/青州兵/韜心惑敵/魚鱗陣)抽驗**: 逐筆重讀本文+對照現行
effects, 確認pass1「近似仍最優, _todo已明確指名缺口」的判斷屬實, 缺口性質皆為「需要新增條件式
選標綁定/rateScale複合縮放/反應式重構」類結構性擴充, 非本chunk範圍(誠實維持, 未動code)。

**③已改13筆抽驗**(虎衛軍/處茲不惑/虛實奇謀/酒池肉林/金丹秘術/金城湯池/錦帆軍/雁行陣/青囊/風助
火勢/飛沙走石/黃天泰平/偃旗息鼓): 逐筆對照本文效果文字與現行effects陣列, 未發現pass1「已精確」
誤判, 維持pass1原判。

---

## 1. 判①終判(6筆全數落地, 雙引擎對稱)

| # | 戰法 | pass1初判 | 本棒終判 | 修復內容 |
|---|---|---|---|---|
| 1 | 虎踞鷹揚 | 補splash(候選) | **維持pass1建議, 落地** | 新增effects[2] `{k:"splash",who:"self",val:0.3,dur:1,everyRound:true,ifStackMaxed:true}`——純拼裝長驅直入(ifStackMaxed+everyRound)+瞋目橫矛(splash)既有原語, **零新增引擎能力**。 |
| 2 | 解煩衛 | rate0.6→0.7+kindByStat需擴引擎(候選) | **維持pass1建議, 落地+引擎擴充** | (1) `replacesMain.rate` 0.6→0.7(轉化率=1-30%=70%)。(2) 頂層補`kindByStat:"maxForceIntel"`; **擴充`_fire_charge_once()`/`fireChargeOnce()`主coef段3個hit()呼叫點**(cnt<=1/hitsRepeat/AoE分支)新增ch_kind/chKind解析(對稱既有active主迴圈L8519/L8648判斷式), 全庫26個既有charge型戰法皆未帶kindByStat, 零回歸。 |
| 3 | 連環計 | dmgShare綁healToCaster需評估(候選) | **評估後判定可拼裝, 落地+引擎擴充** | dmgShare(effects[0])新增`healToCaster:0.05`; 移除effects[1](舊heal, 錨點錯位於「龐統自己造成傷害」+未綁2回合窗)。**擴充dmgShare push端**(記錄healCaster=施放者引用+healPct=svVal(healToCaster))**與hit()內dst.dmgShare消費端**(damage結算後對healCaster補治療dmg×healPct), 全庫僅連環計使用dmgShare, 零回歸。 |
| 4 | 長驅直入 | per/mitig數值訂正(候選) | **維持pass1建議, 落地** | stack.per 0.15→0.07; mitig.val 0.16→0.10(對齊更新版本文2023-01-11「3.5%→7%」「5%→10%」, 舊值為改版前殘影)。機制欄(stackPer/dmgType/ifStackMaxed/everyRound)不動。 |
| 5 | 非攻制勝 | coef→ofDamage(候選) | **維持pass1建議, 落地** | heal.coef(治療率公式)→`ofDamage:0.2+scale:"force"`(對稱深謀遠慮批76precedent, heal消費端L4984/L5003已原生支援)。when補`dmgType:"phys"`。targetSel:mostDamaged不動。 |
| 6 | 鴆毒 | mult0.7→0.4(候選) | **維持pass1建議, 落地** | effects[0].mult 0.7(-30%)→0.4(-60%), 對齊現行effectText「武力降低30%→60%」滿級值, 推翻批19 agy「固定30%」舊查證(該note與現行本文直接衝突, 依user裁決台帳判準本文優先)。 |

**方法論注記(解煩衛/連環計)**: 兩筆皆屬「pass1已正確識別缺口性質+已正確提出方向, 但落地需要擴充
既有原語」的案例, 對稱chunk6/藏器待時/竊幸乘寵precedent的判①處理慣例——**判①候選必須先grep實際
消費端**(本chunk驗證: fireChargeOnce主hit確實只讀t.kind不讀t.kindByStat; dmgShare push確實只存
{pct,dur}不含caster引用), 確認引擎缺口存在後才動engine.js/sgz.py, 而非資料層猜測性補欄位。

---

## 2. 判②維持(6筆, pass1既有結論, 本棒未改動)

鎮扼防拒/鐵騎驅馳/雲聚影從/青州兵/韜心惑敵/魚鱗陣——皆已詳列於pass1報告, 本棒逐筆覆核確認「近似
仍最優」判斷屬實。另解煩衛「速度×40%影響提高傷害」/鴆毒「統率無限疊加」兩個附屬判②(見上表)亦
維持pass1判斷, 全庫確實無speed傷害加成原語/pushStatAdd確實同src刷新不累加, 誠實維持_todo。

---

## 3. 判③維持(13筆, pass1原判, 本棒未改動)

虎衛軍/處茲不惑/虛實奇謀/酒池肉林/金丹秘術/金城湯池/錦帆軍/雁行陣/青囊/風助火勢/飛沙走石/黃天
泰平/偃旗息鼓。

---

## 4. 真bug/真缺口清單(供統籌參考)

| 嚴重度 | 戰法 | 性質 | 說明 |
|---|---|---|---|
| 高 | 解煩衛 | 引擎缺口(charge型主coef段不支援kindByStat) | fireChargeOnce/_fire_charge_once主coef段(cnt<=1/hitsRepeat/AoE三分支)過去硬編碼t.kind, 全庫其餘26個charge型戰法未受影響(皆未帶kindByStat), 首次由本戰法落地消費——若只在資料寫kindByStat會是死欄位偽修復。 |
| 高 | 連環計 | 引擎缺口(dmgShare無法表達「同時治療施放者」) | 過去用獨立heal+when.on:dealtDamage近似, 觸發錨點完全錯位(綁「龐統自己造成傷害」而非「鐵鎖目標任一受到傷害」)且未綁2回合窗, 使heal生效範圍系統性過寬(active常駐終身觸發)。 |
| 中 | 長驅直入 | 舊版數值殘影 | per/mitig皆為改版前(7.5%→15%/約8%→16%)舊值, 現行本文已改版為3.5%→7%/5%→10%。 |
| 中 | 非攻制勝 | 機制錯位(非純數值誤植) | heal.coef是「治療率×兵力基準」公式, 與本文「傷害量10%→20%比例治療」完全不同計算基準, 量級/公式雙錯。 |
| 中 | 鴆毒 | 舊查證與本文衝突 | 批19 agy「固定30%,無疊加成長區間」的查證與現行effectText「30%→60%」成長區間直接矛盾, 本文優先, 推翻舊note。 |
| 低 | 虎踞鷹揚 | 半邊語意完全遺漏 | 「疊滿4次後獲得群攻狀態」子句過去完全未建模, 純拼裝既有原語即可補齊。 |

**新原語/引擎擴充**: (1) `fireChargeOnce`/`_fire_charge_once` 主coef段新增 `t.kindByStat` 讀取
(對稱既有active主迴圈支援, 首次擴及charge型); (2) `dmgShare` push端+hit()消費端新增
`healToCaster`/`healCaster`/`healPct`(施放者引用+治療比例, 與既有val回饋隊友機制並存)。兩者皆為
既有原語的**對稱擴充**而非全新機制, 全庫既有戰法(26個charge型/連環計以外0個dmgShare使用者)零回歸。

---

## 5. 斷言範圍(sgz.py demo() #472-477, 接續批150既有#471)

- **#472(虎踞鷹揚)**: 前置斷言檢查splash段val0.3+everyRound+ifStackMaxed+dur1; 行為級用own_turn
  通道分別模擬「未疊滿4層」(splash不觸發)與「疊滿4層」(splash精確0.3)兩種stack狀態。**已mutation
  test驗證**(手動撤除ifStackMaxed效果會使前置斷言立即失敗, 邏輯覆核確認)。
- **#473(解煩衛)**: 前置斷言檢查rate精確0.7+頂層kindByStat=="maxForceIntel"; 行為級用spy hit()
  wrapper(monkey-patch全域`hit`符號, 對稱既有406/417號測試手法)捕捉is_charge=True時的kind參數,
  驗證武力較高caster得phys、智力較高caster動態改得intel。**已實際mutation test驗證**(暫時把鴆毒
  mult改回0.7重跑`sgz.py test`, #476斷言於前置處立即報錯, 已復原並重新確認全數通過; #473因需改
  engine.js/sgz.py本身而非僅data, 改以邏輯覆核confirm——若kindByStat未接線, chKind變數不存在,
  hit()呼叫仍傳t.kind, spy會捕捉到恆定"phys", 與473b斷言直接矛盾)。
- **#474(連環計)**: 前置斷言檢查effects僅剩1段dmgShare且healToCaster精確0.05; 行為級直接呼叫
  apply_effects確認push端healCaster精確指向施放者本人(非其他單位)+healPct精確等於svVal公式值,
  再手動呼叫hit()驗證consume端「回饋隊友」與「治療施放者」同一次觸發同時發生, 治療量精確等於
  dmg×healPct(非約略值)。
- **#475(非攻制勝)**: 前置斷言檢查coef已移除+ofDamage:0.2+scale:force+when.dmgType:phys；行為級
  沿用深謀遠慮批76(326c)precedent直接呼叫apply_effects(reactive+dmg=100), 驗證治療量精確等於
  dmg×ofDamage×force scale(非約略值, 避開dealt_damage()閉包綁定暖機隊伍而非任意單位的已知陷阱,
  見341/384號測試註解)。
- **#476(鴆毒)**: 前置斷言檢查mult精確0.4; 行為級對稱既有470號測試手法, 用sv_mult公式
  `1+(mult-1)×scale_of(intel)`精算期望值(非固定容忍度猜測)驗證基準智力caster的debuff精確值。
  **已實際mutation test驗證**(暫時把mult改回0.7重跑`sgz.py test`, #476前置斷言立即報錯「實得0.7」,
  已復原並重新確認全數通過, 見§6附mutation test log)。
- **#477(長驅直入)**: 前置斷言直接檢查TACTICS資料per=0.07/mitig.val=0.10——行為級覆蓋已見**既有**
  #120/#327/#341/#396a斷言(本批已同步更新其硬編碼期望值0.15→0.07/0.16→0.10, 否則這4筆既有斷言
  會在資料訂正後立即失敗——已在開發過程中實測觸發並修復, 見§7)。

---

## 6. 驗收(全綠)

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

PYTHONIOENCODING=utf-8 python lint_tactics.py
→ 總違規數: 0 (R1-R40/R42全0; 輸出 scratchpad/_b151_lint.txt)

PYTHONIOENCODING=utf-8 python lint_tactics.py --selftest
→ 通過: 206  失敗: 0 (輸出 scratchpad/_b151_lint_selftest.txt)

PYTHONIOENCODING=utf-8 python sgz.py test
→ exit 0, 含既有#1-471全數斷言+本chunk新增#472-477 (輸出 scratchpad/_b151_test.txt)

node --check docs/engine.js
→ 通過

node scratchpad/_b151_smoke_js.js
→ 6組直接驗證(對稱sgz.py #472-477)+20場隨機對局, ok=43 fail=0
  (輸出 scratchpad/_b151_smoke_js_out.txt)
```

**mutation test實測記錄**(鴆毒mult 0.4→0.7回退測試, 證明斷言確實有鑑別力):
```
$ (臨時改tactics_parsed.json鴆毒mult 0.4→0.7) && python sgz.py test
...
AssertionError: 476前置(mutation檢定): 鴆毒force debuff段mult應為0.4(...), 實得0.7
(已復原並重新確認 sgz.py test / lint / selftest / node smoke 全數通過)
```

---

## 7. 開發過程中發現並修復的既有斷言連帶影響(重要, 供下一棒警示)

修改長驅直入per(0.15→0.07)/mitig.val(0.16→0.10)後, 全庫掃描發現**4筆既有斷言硬編碼了舊數值**,
若不同步修正會導致`sgz.py test`失敗(這不是bug, 是既有測試設計的自然結果——舊斷言原本就是拿真實
TACTICS資料值做mutation test, 資料訂正後舊斷言的「正確答案」也要跟著動):

- #120(ifStackMaxed機制驗證): `0.16 * scale_of(...)` → `0.10 * scale_of(...)`
- #327(stack物件共享參照驗證): `0.15×3=0.45` → `0.07×3=0.21`
- #341(stackPer:dealtDamage端到端驗證): `0.15×2=0.30` → `0.07×2=0.14`(amp驗證)+`0.16` → `0.10`(mitig驗證, 2處)
- #396a(scaleAtPrep鎖定驗證): `0.16` → `0.10`(2處, 含反證assert)

另發現**2個新增測試自身的隱藏陷阱**(開發過程中實測觸發並修復, 記錄供未來斷言撰寫參考):
1. **滿兵clamp陷阱**(連環計#474): `_b59_mk_unit`預設滿兵(troop=START_TROOP), 治療用
   `min(START_TROOP, troop+heal)`封頂, 若caster未預先扣血, 治療量會被clamp掉觀察不到——已補
   `caster.troop=5000; caster.wounded=5000`預先扣血。
2. **on_deal_effect_tacs預篩快取陷阱**(非攻制勝#475初稿): `Unit.__init__`時已用建構當下的
   `.tactics`算好`on_deal_effect_tacs`預篩清單, 事後手動改`.tactics`不會自動重算, 導致
   `dealt_damage_for()`早退判斷永遠找不到反應式戰法——最終改用深謀遠慮批76(326c)precedent
   直接呼叫`apply_effects(reactive=True,dmg=100,...)`繞過此陷阱(對稱既有341/384號測試「暖機
   閉包綁定暖機隊伍而非任意單位」的已知限制記錄)。

---

## 8. 卡住待裁項

無新增卡點需user裁決。判②的6筆(鎮扼防拒/鐵騎驅馳/雲聚影從/青州兵/韜心惑敵/魚鱗陣)+解煩衛「速度
×40%」/鴆毒「統率無限疊加」缺口性質已在`_todo`中明確記錄, 待未來專批處理「反應式選標精確綁定/
rateScale複合縮放/傷害加成新原語/pushStatAdd跨施放真疊加」等正交引擎能力擴充時一併檢視。

---

## 9. 給下一棒(chunk8/8)的心得

本chunk兩個引擎級擴充(fireChargeOnce.kindByStat/dmgShare.healToCaster)都遵循同一條準則:
**擴充既有原語比新增原語更安全**——兩者都是在「已存在但覆蓋不全」的機制上補一個可選欄位(未帶欄位
時行為零改變), 而非發明新的k類型或新的資料結構。判①候選若涉及「資料要用某欄位但引擎不接線」,
先確認(a)該欄位是否已在其他k類型/其他分派路徑existing、(b)能否用「補一個可選欄位+一個if分支」
的最小侵入方式解決, 再動手, 對既有資料的回歸風險最低。另: 修改共用族群欄位(如長驅直入per/mitig
這類被多個既有斷言引用真實TACTICS資料的數值)後, 務必全庫grep該戰法名+該數值字面量, 找出所有
依賴此數值的既有斷言並同步更新期望值, 否則`sgz.py test`會在自己完全沒有變更的舊測試處假性失敗。
