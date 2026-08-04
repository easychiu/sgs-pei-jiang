# 禁近似戰役 · 批159 chunk1 pass2 台帳

- **範圍**: pass1解剖報告(`scratchpad/_deapprox_chunk1_pass1.md`)涵蓋的15筆戰法
- **角色**: 第二棒動刀(sonnet), 依pass1工單落地 + 否決/改良權
- **user終令**: 「把全部的近似都修掉 禁止近似 必須完整實作」+「都參考WIKI戰法本文實作」
- **中途新指令**: 統籌轉達agy日版wiki查證結果(`scratchpad/_deapprox_anchor_wiki_raw.txt`), 傲睨王侯/丹陽兵由B錨升格為A建

---

## 逐筆分類對照(pass1 → pass2終判)

| # | 戰法 | pass1分類 | pass2終判 | 說明 |
|---|---|---|---|---|
| 1 | 一力拒守 | C清 | **維持C** | 驗證無_todo/_est殘留, 判定屬實 |
| 2 | 一身是膽 | C清 | **維持C** | 同上 |
| 3 | 三軍之眾 | B×2 | **維持B**, _todo強化 | agy查證日版wiki「查無」, 無法交叉比對; 補充待取得方式與嚴禁編數字提醒 |
| 4 | 上兵伐謀 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 5 | 丹陽兵 | B×2+A×1(A卡B) | **升格全A建** | 統籌轉達agy wiki查證確認機制存在(跨回合資源池+消耗式減傷+衰減), 兌換係數收斂至單一具名常數DANYANG_CONV(現值1.0, 誠實揭露為placeholder) |
| 6 | 以逸待勞 | A(sameTargets) | **落地** | block×3+ctrlImmuneChance加sameTargets, 零新原語(拼裝既有機制) |
| 7 | 偽書相間 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 8 | 傲睨王侯 | B×2 | **升格全A建** | agy查證日版wiki逐句對照現行實作: 觸發條件/單體全暴露/全場暴露三段數值(15%/20%)完全吻合非近似; 唯一真近似點(maxStacks:5假設恆3人隊)改globalPoolShare動態均分 |
| 9 | 先登死士 | C清 | **維持C** | 驗證無_todo/_est殘留 |
| 10 | 克敵制勝 | A(dot具名化工程) | **落地** | 前置完成全庫dot具名化掃描(22筆未具名dot中14筆補齊), ifTargetHas改精確三態陣列 |
| 11 | 刀出如霆 | A(張苞優先選標)+C(其餘) | **落地** | preferAllyName新原語; 其餘(掠陣/倒戈perHit)C清維持 |
| 12 | 剛柔並濟 | B(疊加上限) | **維持B**, _todo強化 | agy查證日版wiki「查無」; 補充待取得方式 |
| 13 | 功不唐捐 | A×2(nativeOnly/autoUndispel範圍) | **落地1+訂正1** | nativeOnly接線落地; autoUndispel範圍經複查pass1描述已stale(批63早已擴及6個控制欄位), 更正記錄, 真殘留(amp/mitig/statAdds數值型debuff)維持_todo, 非本批範圍(需先設計debuff方向判斷規則) |
| 14 | 勇者得前 | A(one-shot amp) | **落地** | amp新增consumeOnUse, 取代dur:2近似 |
| 15 | 勠力同心 | C清 | **維持C** | 驗證無_todo/_est殘留 |

**否決/改良記錄**:
- 傲睨王侯的破綻分配規則: pass1建議「3敵均攤5/5/5落地」, pass2依wiki確認後採用**動態均分**(依當下存活敵軍數計算, 3人隊時與pass1建議結果相同=零回歸, 但非3人隊時正確依比例分配, 較pass1建議更泛化正確)。
- 丹陽兵的陶謙topup邏輯: pass1原設想沿用「base+2%topup」疊加式(比照舊版mitig拆法), pass2改為**直接替換上限至0.40**(因新機制mitigPct語意是「這一下最多能抵擋的比例上限」, 非常駐折算值, 兩種拆法語意不同, 疊加式在新架構下不適用)。
- 功不唐捐autoUndispel範圍: pass1報告稱「僅接線k=="dot"」, pass2查證rollAutoUndispel()實際docstring/呼叫點後發現此描述**已stale**——批63(早於本批)已擴大接線至stun/silence/disarm/chaos/ambush/taunt共6個具名狀態家族, 非僅dot一家。已更正top-level `_note`揭露正確現況, 未計入本批新工作量(非本批落地, 是複核既有成果)。

---

## dot具名化完成度(克敵制勝A建前置工程)

全庫掃描 `docs/data/tactics_parsed.json` 中 `k=="dot"` 效果段, 找出22筆缺 `e.name`/`e.dotName`/`DOT_NAME_BY_TACTIC`fallback的未具名條目(涉19個不同戰法名, 用武通神4筆重複)。

**補齊14個戰法名**(逐句核對`data/tactics.json`本文措辭+coef與滿級值對照吻合, 非猜測):

| 戰法 | 具名狀態 | 本文佐證 |
|---|---|---|
| 十面埋伏 | 叛逃 | 「施加2回合禁療及叛逃狀態(37%→74%)」coef:0.74=滿級74% |
| 四面楚歌 | 中毒 | 「施加中毒狀態(72%→144%)」coef:1.44=滿級144% |
| 威謀靡亢 | 叛逃 | 「使其陷入叛逃狀態(158%)」coef:1.58吻合 |
| 據水斷橋 | 潰逃 | 「造成潰逃狀態(39%→78%)」coef:0.78=滿級78% |
| 決水潰城 | 水攻 | 「施加破壞及水攻狀態(56%→112%)」coef:1.12=滿級112% |
| 無當飛軍 | 中毒 | 「施加中毒狀態(40%→80%)」coef:0.8=滿級80% |
| 累世立名 | 灼燒 | 「施加2回合灼燒狀態(38%→76%)」coef:0.76=滿級76% |
| 臨機制勝 | 中毒 | 「施加中毒狀態(60%→120%)」coef:1.2=滿級120% |
| 苦肉計 | 灼燒 | 「進入灼燒(61%→122%)」coef:1.22=滿級122% |
| 萬箭齊發 | 潰逃 | 「75%機率造成潰逃狀態(60%→120%)」coef1.2/rate0.75吻合 |
| 妖術 | 沙暴 | 「施加沙暴狀態(36%→72%)」coef:0.72=滿級72% |
| 左右開弓 | 潰逃 | 「若目標為騎兵則額外造成潰逃狀態(45%→90%)」coef0.9=滿級90% |
| 神上使 | 潰逃 | 「造成潰逃狀態(34%→68%)」coef:0.68=滿級68% |
| 刺傷 | 潰逃 | 「施加潰逃狀態(35%→70%)」coef:0.7=滿級70% |

**額外登記1個獨立具名**: 鴆毒 → "鴆毒"(本文用詞非全庫6個canonical名稱之一, 誠實登記為獨立狀態名, 不強行併入「中毒」——是否等價待user裁決)。

**殘留誠實不登記(4個戰法, 7筆效果)**: 士別三日、用武通神(4筆)、絕地反擊、義膽雄心——本文皆為「第N回合對敵軍造成一次性謀略/兵刃傷害」的排程爆發, 借k=="dot"+dur:1機制當延遲觸發載體(對稱鴆毒批19_note既有慣例), 非真正具名持續狀態, 本文查無狀態字樣, 不編造。

克敵制勝的`ifTargetHas`已從泛用`"dot"`改為精確`["潰逃","中毒","灼燒"]`陣列, 不再誤納水攻/沙暴/叛逃。

---

## B錨狀態

| 戰法 | wiki有無用上 | 現況 |
|---|---|---|
| 傲睨王侯 | **有**, 升格A建 | 見上表 |
| 丹陽兵 | **有**, 升格A建(機制)+單一常數(係數) | 見上表 |
| 三軍之眾 | 查無, 維持B | _todo已強化, 記錄wiki查證嘗試 |
| 剛柔並濟 | 查無, 維持B | _todo已強化, 記錄wiki查證嘗試 |

---

## 新原語清單

| 原語 | 用途戰法 | 引擎接線位置(engine.js / sgz.py) |
|---|---|---|
| `amp.nativeOnly` + `damage()/hit()/Unit.amp()/addbonus()`新增`isNative`參數 | 功不唐捐 | `addbonus()`過濾條件 + 全部`hit()`呼叫點透傳`t.native`(或`t0.native`) |
| `amp.consumeOnUse` | 勇者得前 | `Unit.addbonus()`內收集待移除清單, 迴圈結束後統一過濾(one-shot消費) |
| `stat.stackKey` + `globalPoolShare` | 傲睨王侯 | `k==="stat"&&e.stackKey`分支新增`caster.exploitShareBase`(JS)/`exploit_share_base`(PY)動態均分快照 |
| `preferAllyName` | 刀出如霆 | `hasEN`+`who:"ally"`選標分支, `cnt<=1`時優先鎖定具名友軍 |
| `preDmgHook.hookKind:"resourceMitig"` + `mitigPct`/`mitigPctIfLeaderIs` | 丹陽兵 | `damage()`內`dst.preDmgHooks`消費迴圈新分支, 讀`h.holder.danyangPool`共享池 |
| `k:"danyangFill"` + `decayPct`/`conv` | 丹陽兵 | `applyEffects()`新分支, 掛`everyRound+broadcast`全局round-start通道 |
| `DANYANG_CONV`(模組常數) | 丹陽兵 | engine.js/sgz.py模組層級, 現值1.0(placeholder, 待user戰報樣本校準) |
| `ifTargetHas`陣列(既有原語, 非新增) | 克敵制勝 | 沿用既有OR語意, 資料層改陣列 |
| `sameTargets`(既有原語, 非新增) | 以逸待勞 | 沿用既有`opt.mainHitTgts`消費, 資料層加旗標 |

lint_tactics.py同步更新: `PER_KIND_FIELDS["amp"/"preDmgHook"/"danyangFill"]`、`KNOWN_EFFECT_FIELDS`(`preferAllyName`/`globalPoolShare`/`conv`/`decayPct`)、`ENGINE_CAPABILITY_ALIASES`(`consumeOnUse`/`globalPoolShare`/`preferAllyName`三個新別名)、`CAPABILITY_INVENTORY_IGNORE`(`danyangFill`/`decayPct`/`mitigPct`/`mitigPctIfLeaderIs`四個窄用內部欄位)。

---

## 斷言範圍

sgz.py `demo()`新增斷言 **#490-#496**(7組, 對應7項A建), 每組皆為mutation test(拿掉修復即會失敗的行為級驗證), 非純資料層存在性檢查:

- #490 功不唐捐: 自帶主動 vs 傳承主動 vs 普攻三方比對
- #491 勇者得前: 首次消費後amp從adds移除, 次次不再吃加成
- #492 克敵制勝: 水攻不命中/潰逃命中 + 14筆dot具名化精確命中
- #493 以逸待勞: mainHitTgts內2人得buff, 第3人全無
- #494 刀出如霆: 20/20次精確鎖定張苞, 無張苞時落回隨機
- #495 傲睨王侯: 2人隊動態均分8/7(非死板5), 隔離驗證避免與globalMax全場觸發互相污染
- #496 丹陽兵: 衰減+補充+歸零重計 / 池不足只折抵到耗盡 / 池充足精確折抵36% / 陶謙topup 0.40

JS對稱: `scratchpad/_b159_smoke_js.js`(49項check, 對稱sgz.py #490-496行為, 外加20場隨機對局smoke), 全數通過(ok=49, fail=0)。

---

## 閘門結果(PYTHONIOENCODING=utf-8)

| 閘門 | 結果 | 存檔 |
|---|---|---|
| `lint_tactics.py`(43條規則) | 全綠(0違規) | `scratchpad/_b159_lint_full4.txt` |
| `lint_tactics.py --selftest` | 220通過/0失敗 | `scratchpad/_b159_lint_selftest3.txt` |
| `python sgz.py test`(全量demo自檢, 含#490-496) | exit 0, 全數通過 | `scratchpad/_b159_test7.txt` |
| `node --check docs/engine.js` | 通過 | — |
| `python -c "ast.parse(sgz.py)"` | 通過 | — |
| `node scratchpad/_b159_smoke_js.js` | ok=49 fail=0 | `scratchpad/_b159_smoke_js_out.txt` |

## 已知殘留(誠實揭露, 非本批可解)

1. **丹陽兵DANYANG_CONV**: 唯一殘留純數值缺口, 現值1.0(identity mapping placeholder), 待user戰報樣本校準。
2. **功不唐捐autoUndispel**: amp/mitig/statAdds數值型debuff仍未接線(需先設計「debuff方向判斷」規則跨越多個k分支簽章, 建議另立子工單)。
3. **傲睨王侯/丹陽兵曲線族**: onMaxStacks/globalEffects/preDmgHook段的intel scale除數(350 vs 375)未經實測樣本裁決, 沿用全域350預設。
4. **士別三日/用武通神/絕地反擊/義膽雄心**: dot效果段本文查無具名狀態字樣, 誠實不登記。
5. **三軍之眾/剛柔並濟**: B錨維持現狀, wiki查無, 待user後續戰報樣本。
6. **鴆毒**: 獨立具名"鴆毒"是否等價於"中毒"大類(供跨戰法OR判定使用)待user裁決。
