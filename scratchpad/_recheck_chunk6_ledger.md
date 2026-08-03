# 重啟檢查戰役 chunk 6/8 台帳 — 嫌疑池B類第51-75筆(第二棒: 覆核pass1 + 判①引擎級重建)

角色: 實作第二棒(本檔, sonnet)。覆核第一棒(grok, `scratchpad/_recheck_chunk6_pass1.md`)的三判結果,
對判①候選逐筆自行覆核本文+引擎程式碼(否決權), 成立者雙引擎對稱落地(本chunk全數已有原語,
零新增)。範圍: B_approx池第51-75筆, 25筆(獅子奮迅→虎痴)。

依據: `data/tactics.json` effectText(唯一對齊, 已逐筆重新讀取, 未僅信任pass1轉述) ↔
`docs/data/tactics_parsed.json`(pass1+本棒共同編輯對象) ↔ `docs/engine.js`/`sgz.py`(逐一
追蹤原語實際消費端程式碼, 非僅讀_note描述) ↔ `scratchpad/_recheck_user_rulings.md`(裁決最高)。

---

## 0. pass1覆核總結

**方法**: `git diff docs/data/tactics_parsed.json`(vs HEAD)結構化比對(剝除`_note`/`_todo`/
`_note2`欄位後逐戰法深度比對)確認pass1只動了文字層, 零數值/機制欄變更(25筆皆有文字追加, 結構
完全零差異)。隨後對pass1的7筆①候選逐筆重讀本文+追蹤引擎程式碼(非僅信任其論證), 對②/③各18筆
(4+14)做逐筆效果文字比對(見下方逐筆表), 並專項覆核pass1報告點名的「4個重點旗標」(神射
force debuff/竭忠盡智mult:0.7/百步穿楊extraHits coef:0.6/虎痴pierce val:1)。

**否決 1 筆**(白毦兵): pass1判①候選聲稱「陳到top-up extraHits走預設隨機選標, 需補
who:"sameTarget"」——覆核`sgz.py fire_extra_hits()`(3865-3871行)/`engine.js fireExtraHits()`
(3715-3722行)實際派發邏輯後發現: 白毦兵此extraHits段無n/nMax(cnt恆為1)、無who欄位, 命中既有
分支`elif cnt<=1 and tgt and tgt.alive and not who: dests=[tgt]`(sgz.py)/
`else if(cnt<=1&&tgt&&tgt.alive&&!eh.who) dests=[tgt]`(engine.js), 明確標註「未指定who且單體:
沿用主段目標(向後相容預設行為)」——此分支優先於「陣列尾端random pick_targets」分支, 故本效果
在陳到統領時**早已**精確鎖定與base(頂層coef=1.1)同一目標, 補who:"sameTarget"對行為零改變。
_note內「fireExtraHits無who時走預設隨機選標」一句與現行引擎行為不符(疑似該向後相容分支後於
批44新增, _note未回頭同步), 已在entry內訂正措辭, 判定改回③(已精確), 不改機制欄。

**1 筆修正方向(非否決, 但pass1的field選擇有誤)**(獅子奮迅): pass1建議「dot段scale:"force"→
scale:"maxForceIntel"」——覆核`sgz.py`/`engine.js`的`k=="dot"`分支發現**批68已明確撤銷dot對
`e.scale`的消費**(見批68 commit message「scale對dot而言語意上已是死欄位」, 及程式碼中大段
撤銷理由註解), dot傷害類型完全由`e.kind`/`e.kindByStat`決定, 若照pass1建議把scale值從"force"
改成"maxForceIntel", 只是把一個死欄位換成另一個死欄位, **行為零改變, 屬偽修復**(恰好正是批145
commit message警示的「資料寫了引擎沒接」模式, 但方向相反——這裡是資料改了、但引擎根本不讀該
欄位)。改用dot分支既有支援的`e.kindByStat:"maxForceIntel"`(批87新增, 十面埋伏/圍師必闕
precedent)精確落地, 移除死欄位scale。

**2 筆確認pass1判斷正確**(竭忠盡智mult數值/神射force debuff): 皆覆核公式/本文後確認pass1的
定性與方向正確, 直接採用其建議實作。

**「4個重點旗標」逐一裁決**:
1. 神射 `perStack:-25`(force段) — pass1判①已列入候選, 覆核本文確認**真bug**(本文查無「武力」
   子句, 已移除)。
2. 竭忠盡智 `mult:0.7` — pass1判①已列入候選, 覆核`sv_mult()`公式`1+(mult-1)*sc`後確認
   **真bug**(mult:0.7在基準scale=1時得-30%, 本文「降低15%」應為mult:0.85), 已修復。
3. 百步穿楊 `extraHits.coef:0.6` — 覆核本文「120%→240%」與「90%→180%」的算術差恰為60%
   (topup), 且user裁決台帳已明文「機制無爭議」, 確認pass1判定**無需動作**正確, 維持③。
4. 虎痴 `pierce.val:1` — 覆核本文「使自身獲得破陣狀態(造成傷害時無視目標的統率和智力)」全文
   無百分比修飾語, 依教義「無特別註明破陣=100%」(批裁決模式b precedent), 確認pass1判定
   **無需動作**正確, 維持③。

**②已改4筆(移花接木/箕形陣/義膽雄心/聚石成金)覆核**: 逐筆重讀本文+對照現行effects, 確認
pass1「近似仍最優, _todo已明確指名缺口」的判斷屬實(缺口皆為「引擎需要條件式scale/陣營細分/
randomPairAssign/sameTargets精煉」類結構性能力擴充, 非本chunk可用既有原語拼出), 維持②不改動。

**③已改14筆抽驗**: 用武通神/當鋒摧決/白衣渡江/百步穿楊/百計多謀/瞋目橫矛/神機莫測/竭忠盡智
(機制面)/絕地反擊/經天緯地/臨鋒決敵/至柔動剛/苦肉計/虎痴——逐筆對照本文效果文字與現行
effects陣列, 未發現pass1「已精確」誤判(除上述白毦兵1筆從①候選改判為③外, 其餘14筆維持
pass1原判)。

---

## 1. 判①終判(7筆, 全數落地, 雙引擎對稱, 零新增原語)

| # | 戰法 | pass1初判 | 本棒終判 | 修復內容 |
|---|---|---|---|---|
| 1 | 獅子奮迅 | scale→maxForceIntel(候選) | **改用kindByStat**(pass1建議field有誤, 見上方否決說明) | dot效果移除死欄位`scale:"force"`, 補`kindByStat:"maxForceIntel"`(批87既有原語) |
| 2 | 益其金鼓 | scale→maxForceIntel(候選) | **維持pass1建議, 落地** | preAttackHook效果`scale:"force"`→`"maxForceIntel"`(healAllyPre確實消費scale, 非死欄位, 已核對`do_normal_attack()`/`doNormalAttack()`) |
| 3 | 白馬義從 | first+rateup補dur:4(候選) | **維持pass1建議, 落地** | 新增`{k:"first",ifLeaderIs:"公孫瓚",dur:4}`(靠`apply_control_dur`「同等或更強擋新」語意疊在base之上); 既有公孫瓚rateup段dur由2改4 |
| 4 | 神射 | 刪force debuff(候選) | **維持pass1建議, 落地** | 移除effects中`stat.force`debuff段(本文查無出處, 疑似舊版殘影), 保留`stat.command`段 |
| 5 | 竊幸乘寵 | 補stealFromHealed(候選) | **維持pass1建議, 落地** | heal效果補`stealFromHealed:true`(對稱權僭九鼎批112既有原語), 使「使其恢復量降低20%」從鏡像加成改為真轉移(zero-sum) |
| 6 | 竭忠盡智 | mult:0.7→0.85(數值案) | **維持pass1建議, 落地** | `stat.mult`由0.7改0.85(本文「速度降低15%」固定值, sv_mult公式下0.7=-30%誤植, 0.85=-15%正確) |
| 7 | 藏器待時 | rateup補when.from:3(候選) | **維持pass1建議, 落地** | rateup效果補`when:{from:3}`(對稱形一陣批149precedent, 走`apply_own_turn_effects()`channel(5)「e.when泛化」非反應式通道; 已覆核`skip_when_effects`閘門+channel(5)掃描邏輯確認正確接線) |

**否決**: 白毦兵(見上方0節, 改判③, 不改機制欄, 僅訂正_note誤導文字)。

---

## 2. 判②維持(4筆, pass1既有結論, 本棒未改動)

移花接木(per-event vs per-round顆粒度)/箕形陣(隨機副將分派)/義膽雄心(sameTargets精煉)/
聚石成金(黃巾陣營條件式scale+資料模型缺陣營細分)——皆已詳列於pass1報告, 本棒逐筆覆核確認
「近似仍最優」判斷屬實, 缺口性質皆為需要新原語/新資料欄位的結構性擴充, 非本chunk範圍。

---

## 3. 判③維持(18筆: pass1原14筆 + 本棒否決後新增白毦兵)

用武通神/當鋒摧決/白衣渡江/百步穿楊/百計多謀/瞋目橫矛/神機莫測/竭忠盡智(機制面, 數值面見判①)/
絕地反擊/經天緯地/臨鋒決敵/至柔動剛/苦肉計/虎痴/**白毦兵**(本棒否決①候選改判)。

---

## 4. 真bug/真缺口清單(供統籌參考)

| 嚴重度 | 戰法 | 性質 | 說明 |
|---|---|---|---|
| 高 | 獅子奮迅 | pass1建議欄位錯誤(方法論缺陷, 非資料本身錯誤) | pass1的scale→maxForceIntel建議若照做會是**偽修復**(dot分支批68已撤銷scale消費, 換欄位行為零改變)——本chunk最重要的方法論發現: **判①候選必須追蹤引擎程式碼實際消費路徑, 不能僅憑「引擎有此scale枚舉值」就假設任何k類型都會消費它**。與批145commit message「資料寫了引擎沒接」模式互為鏡像(這裡是「資料要改的欄位引擎已經不接」)。 |
| 中 | 神射 | 真bug(舊版殘影) | force debuff段本文查無出處, 已刪除 |
| 中 | 竭忠盡智 | 真bug(數值誤植) | mult:0.7應為0.85(基準scale下-30%誤植成-15%的兩倍) |
| 低 | 白馬義從/益其金鼓/竊幸乘寵/藏器待時 | 半邊缺失(現有原語可補) | 皆為本文完整語意的其中一個子句過去被漏接, 現有原語直接補齊 |

**無新增原語**——本chunk所有判①修復全數複用既有已存在的原語(`kindByStat`/`scale:"maxForceIntel"`/
`ifLeaderIs`+`apply_control_dur`/`stealFromHealed`/`when.from`+channel(5)), 純屬「原語已存在,
資料未跟進」或「pass1建議欄位有誤, 改用正確的既有原語」兩類, 零引擎新增能力需求, 零engine.js/
sgz.py行為性程式碼變更(僅sgz.py demo()新增斷言#465-471測試碼)。

---

## 5. 斷言範圍(sgz.py demo() #465-471, 接續批149既有#464)

逐筆mutation test驗證(對465做過完整撤除重跑確認會炸, 其餘6筆的「前置」斷言本身即直接讀
tactics_parsed.json欄位值, 撤除data變更即會立即失敗, 已通過邏輯覆核確認等效):

- **#465(獅子奮迅)**: 前置斷言直接檢查`kindByStat=="maxForceIntel"`且無`scale`欄位; 行為級
  比較武力較高caster(force=400,intel=100) vs 智力較高caster(force=100,intel=400)的dot每回合
  傷害, 精確等於各自「較高屬性」對應的phys/intel公式值, 且智力較高caster的傷害顯著高於「若
  kindByStat失效、死板fallback成phys用武力100結算」的錯誤推算值。**已實際mutation test驗證**
  (撤除kindByStat改回`scale:"force"`後重跑`sgz.py test`, 斷言於"465前置"處立即報錯, 隨後已
  復原並重新確認全數通過)。
- **#466(益其金鼓)**: 前置斷言檢查`scale=="maxForceIntel"`; 行為級透過真實`do_normal_attack()`
  (含`_FIGHT_CTX`手動重置, 對稱既有陷阱precedent)驗證智力較高holder的healAllyPre實際回補量
  顯著高於「scale死板停在force」時的分析推算值。
- **#467(白馬義從)**: 前置斷言檢查新增first段dur:4+既有rateup段dur改4; 行為級驗證公孫瓚統領
  時first/rateup dur皆為4, 非公孫瓚統領時維持基礎2回合。
- **#468(神射)**: 前置斷言直接檢查effects中`stat.force`段數為0、`stat.command`段數為1。
- **#469(竊幸乘寵)**: 前置斷言檢查`stealFromHealed===true`; 行為級透過真實`healed_for()`反應式
  路徑(比照權僭九鼎批112既有測試precedent, 手動注入`on_heal_effect_tacs`)對照steal開/關兩組,
  驗證帶steal組「主將+holder」合計增量精確等於治療毛額(zero-sum真轉移), 無steal對照組合計增量
  顯著超出毛額(舊鏡像加成憑空多產)。
- **#470(竭忠盡智)**: 前置斷言檢查`mult`精確等於0.85; 行為級驗證基準智力(100, scale=1.0)caster
  的速度降幅精確等於0.85(-15%)。
- **#471(藏器待時)**: 前置斷言檢查`when=={"from":3}`; 行為級驗證round1(prep階段, 窗口外)不套用
  rateup、round3(channel(5)視窗內)才套用, 對稱形一陣批149precedent的孤立測試手法(含
  `u.own_round`手動設定, 對稱武鋒陣#464既有precedent)。

---

## 6. 驗收(全綠)

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

PYTHONIOENCODING=utf-8 python lint_tactics.py
→ 總違規數: 0 (輸出 scratchpad/_b150_lint.txt)

PYTHONIOENCODING=utf-8 python lint_tactics.py --selftest
→ 通過: 206  失敗: 0 (輸出 scratchpad/_b150_lint_selftest.txt)

PYTHONIOENCODING=utf-8 python sgz.py test
→ exit 0, 含既有#1-464全數斷言+本chunk新增#465-471 (輸出 scratchpad/_b150_test.txt)

node --check docs/engine.js
→ 通過(engine.js本身未修改, 純data layer修復)

node scratchpad/_b150_smoke_js.js
→ 7組直接驗證(對稱sgz.py #465-471)+20場隨機對局, ok=41 fail=0
  (輸出 scratchpad/_b150_smoke_js_out.txt)
```

## 7. 結構性完整性檢查

`git diff HEAD -- docs/data/tactics_parsed.json`結構化比對(剝除`_note`/`_todo`/`_note2`後):
非文字欄位變更僅涉及7個戰法(獅子奮迅/白馬義從/益其金鼓/神射/竊幸乘寵/竭忠盡智/藏器待時), 與
本棒判①終判清單完全吻合, 確認: (a) pass1的25筆文字層修改未被本棒意外覆蓋/破壞; (b) 本棒未
touch判②/判③/白毦兵(否決)以外的任何機制/數值欄位; (c) 無越權修改。

## 8. 卡住待裁項

無新增卡點需user裁決。判②的4筆(移花接木/箕形陣/義膽雄心/聚石成金)缺口性質已在_todo中明確
記錄, 待未來專批處理「條件式scale」/「陣營細分標籤」/「randomPairAssign」/「sameTargets精煉」
等正交引擎能力擴充時一併檢視。

## 9. 給下一棒(chunk7/8)的心得

本chunk最大的方法論教訓(獅子奮迅案例): **judge①候選時, 「引擎support某個scale/欄位值」不等於
「這個k類型會消費它」**——同一個`scale`欄位名稱在不同k類型(dot vs preAttackHook/lifesteal/amp
等)下的消費狀態可能完全不同(dot批68已撤銷、其餘多數仍消費), 覆核判①候選時務必實際追蹤
`engine.js`/`sgz.py`該k分支的原始碼(尤其留意「批XX撤銷/移除」類註解), 不能只看「這個scale值
在scale_of()裡有定義」就假設任何呼叫端都會用到。
