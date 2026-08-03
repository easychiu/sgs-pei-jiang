# 重啟檢查戰役 chunk 7/8 pass1 — 嫌疑池B類第76-100筆(資料層 triage)

**角色**: 實作第一棒(本檔)。第二棒 sonnet 覆核判定並做引擎級/機制欄重建。  
**範圍**: B_approx 第76-100筆, 25筆(虎衛軍→偃旗息鼓)。  
**硬規則**: 本棒只改 `docs/data/tactics_parsed.json` 的 `_note`/`_todo` 文字 + 本報告; **禁改數值/機制欄、禁 git**。

方法: 三判協議(chunk6 pass1/ledger 格式)  
- **判①候選**: 機制半邊缺失 / 條件子句被吃 / 數值無出處疑舊版殘影 — **不改機制**, 工單寫清+引擎消費端證據  
- **判②已改**: 近似仍最優 — 升格頂層 `_todo`  
- **判③已改**: 註記過期、實作已精確 — 清理/標過期 + 追加「批151複核」

**chunk6 教訓已內化**:
1. 提①前先 grep 引擎消費端(白毦兵: fireExtraHits 無 who 時 `cnt<=1` 已 sameTarget 向後相容 — 勿偽修復)
2. 建議改欄前確認該 k 分支真讀哪些欄(獅子奮迅: dot 的 `scale` 批68已死 — 勿改死欄位)

依據: `data/tactics.json` effectText(唯一對齊) ↔ `docs/data/tactics_parsed.json` ↔  
`scratchpad/_b147_grok_B_numeric_audit.json`(情報) ↔ `scratchpad/_recheck_user_rulings.md`(裁決最高)

---

## 25筆名單

1.虎衛軍 2.虎踞鷹揚 3.處茲不惑 4.虛實奇謀 5.解煩衛 6.連環計 7.酒池肉林  
8.金丹秘術 9.金城湯池 10.錦帆軍 11.鎮扼防拒 12.鐵騎驅馳 13.長驅直入 14.雁行陣  
15.雲聚影從 16.青囊 17.青州兵 18.非攻制勝 19.韜心惑敵 20.風助火勢  
21.飛沙走石 22.魚鱗陣 23.鴆毒 24.黃天泰平 25.偃旗息鼓

---

## 統計

| 初判 | 筆數 | 名單 |
|---|---|---|
| ①候選 | 6 | 虎踞鷹揚, 解煩衛*, 連環計, 長驅直入, 非攻制勝, 鴆毒* |
| ②已改(_todo) | 8 | 解煩衛*(speed×40%), 鎮扼防拒, 鐵騎驅馳, 雲聚影從, 青州兵, 韜心惑敵, 魚鱗陣, 鴆毒*(無限疊) |
| ③已改(已精確) | 14 | 虎衛軍, 處茲不惑, 虛實奇謀, 酒池肉林, 金丹秘術, 金城湯池, 錦帆軍, 雁行陣, 青囊, 風助火勢, 飛沙走石, 黃天泰平, 偃旗息鼓 + (解煩衛/鴆毒機制面部分③見分表) |

\*解煩衛/鴆毒同時含①與②工單。  
純③計 13 筆 + 無②殘留者; 上表②含複合筆, 去重後 25。

**去重總覽**: ①6 / ②(含複合殘留)8 / ③13 純精確 = 6+8+13-2複合重算… 實際 25 筆各一主判如下表。

| 主判 | 筆數 | 名單 |
|---|---|---|
| ①候選 | 6 | 虎踞鷹揚, 解煩衛, 連環計, 長驅直入, 非攻制勝, 鴆毒 |
| ②已改 | 6 | 鎮扼防拒, 鐵騎驅馳, 雲聚影從, 青州兵, 韜心惑敵, 魚鱗陣 |
| ③已改 | 13 | 虎衛軍, 處茲不惑, 虛實奇謀, 酒池肉林, 金丹秘術, 金城湯池, 錦帆軍, 雁行陣, 青囊, 風助火勢, 飛沙走石, 黃天泰平, 偃旗息鼓 |

(解煩衛主判①, 另附② speed×40%; 鴆毒主判①, 另附②無限疊。)

---

## 逐筆表

| # | 名稱 | 初判 | 發現(逐子句) | 建議(sonnet 工單) |
|---|---|---|---|---|
| 1 | 虎衛軍 | ③已改 | 主將受普攻→副將 force 疊+12×5 + 反擊72% lossScaleMax0.4; 典韋/許褚 command+50。全精確。 | 無。audit add:50 / missing 低% = 滿級取B 誤報。 |
| 2 | 虎踞鷹揚 | ①候選 | immune disarm + stackPer:attack per0.07 max4 dmgType:phys **已精確**; **「疊滿4次後群攻15%→30% 持續1回合」完全未建模**(無 splash)。 | 新增 `{k:"splash",who:"self",val:0.3,dur:1,everyRound:true,ifStackMaxed:true}`。消費端: `ifStackMaxed` L4701 + `k==="splash"` L6736 皆既有(長驅直入/瞋目橫矛 precedent)。**勿**只改 note。 |
| 3 | 處茲不惑 | ③已改 | 三獨立 dot rate0.6 coef0.68 n:2(灼燒/中毒 intel、潰逃 phys) 對齊。 | 無。_real 70% 過期(本文68%)。 |
| 4 | 虛實奇謀 | ③已改 | ifLeaderAptIs A/S 分支 + gangyi blockRate0.35 批140 精確。 | 無。mult1.08=滿級8%。 |
| 5 | 解煩衛 | ①候選(+②) | teamMaxSpeed/提速+36/replacesMain/coefIfLeaderIs 韓當 **主幹在**。(1) heal.rate:0.6≠本文「30%傷害否則治療」→轉化率應≈**0.7**(fireChargeOnce L3447-3452 以 rate 為轉治療機率)。(2) 主傷「武/智較高」: charge 主 hit **不讀** kindByStat(僅 t.kind; 對比 active L8519)——資料加 kindByStat 會是**死欄位**, 需先擴 fireChargeOnce。(3) **速度×40%** 全庫無消費端 →②。 | ① rate 0.6→0.7; ① 擴 fireChargeOnce 讀 kindByStat:maxForceIntel 後再落地; ② speed 加成新原語。 |
| 6 | 連環計 | ①候選 | dmgShare0.15 精確(hit L2364)。heal ofDamage0.05 **when:dealtDamage 錯錨**: 本文是「鐵鎖目標受傷時」非「龐統造成傷害時」; 且 active 常駐使 heal 終身觸發, 未綁 dur2 窗。 | dmgShare 消費端加 healToCaster/ofDamage:0.05(+scale:intel), 移除永久 dealtDamage heal。 |
| 7 | 酒池肉林 | ③已改 | 男 force ramp + 倒戈單段0.04 + coefWhen.from:5 + 主將 amp1/3。 | 無。audit ramp 中間 add 非杜撰。 |
| 8 | 金丹秘術 | ③已改 | dodge2回合35% + heal from:3 all 58%至戰終。 | 無。舊 until:5 敘述過期。 |
| 9 | 金城湯池 | ③已改 | disarm 不可淨化; 奇治/偶燒+coefWhen.every:2。 | 無。 |
| 10 | 錦帆軍 | ③已改 | 潰逃45% + 已潰逃追打110%+30%吸血 + 甘寧會心。 | 無。 |
| 11 | 鎮扼防拒 | ②已改 | redirect+heal+dispel 主幹在; 選標/同人綁定/rateScale 仍近似。 | 維持; `_todo` 已升格。 |
| 12 | 鐵騎驅馳 | ②已改 | ambush2 精確; 統率-15% 被建成 prep 全體一次性(條件/觸發/疊加皆 EV 揉掉)。 | 需 activeFired+隨機敵+兵力<主將+可疊 stat。`_todo` 已升格。 |
| 13 | 長驅直入 | ①候選 | stackPer:dealtDamage 機制對; **數值舊版殘影**: per:0.15/mitig:0.16 vs 更新版本文 **7%/10%**。 | per→0.07; mitig.val→0.10。機制欄勿動 ifStackMaxed。 |
| 14 | 雁行陣 | ③已改 | 三 transfer 原語 + rateScaleDiv570 精確。 | 無。rate0.333≈35% 基率。 |
| 15 | 雲聚影從 | ②已改 | redirectPre+counter+急救主幹在; 反擊/急救與「僅代承者1回合」綁定仍鬆。 | 低優先 `_todo`。 |
| 16 | 青囊 | ③已改 | 統率+40 n2 dur4 + 急救 on:damaged until4。 | 無。 |
| 17 | 青州兵 | ②已改 | counter+ R3 分池治療在; 曹操統率 scale/敵傷影響/前2回合窗 缺口。 | `_todo` 已升格。 |
| 18 | 非攻制勝 | ①候選 | when:dealtDamage from:3 + mostDamaged 觸發對; **coef:0.5 是治療率公式, 本文是傷害量 10%→20%** → 應 ofDamage:0.2+scale:force(+dmgType:phys)。消費端 heal L4984 已支援 ofDamage×scale。 | coef→ofDamage:0.2, scale:force, dmgType:phys。對稱深謀遠慮批76。 |
| 19 | 韜心惑敵 | ②已改 | silence0.35 在; amp 為全傷害全體近似(缺 activeOnly/智較低/from:2)。 | `_todo` 已升格。 |
| 20 | 風助火勢 | ③已改 | 154% + 灼燒閘 228% extraHits。 | 無。 |
| 21 | 飛沙走石 | ③已改 | 奇偶 parity + swap 已落地; 沙暴dot note 仍寫「互換近似」**過期**(swap 已獨立)。 | 無機制工單; note 已標過期。 |
| 22 | 魚鱗陣 | ②已改 | +55/block 前3/heal from5 主幹在; block 非受擊反應式; rateScale 主將武統 缺。 | `_todo` 已升格。block val:1=抵禦教義。 |
| 23 | 鴆毒 | ①候選(+②) | 毒發226% dot 對; **武力 mult:0.7(-30%) vs 本文30%→60% 滿級應≈0.4**; effects note「agy固定30%」**對抗行 effectText**, 依裁決以本文為準。統率無限疊=同src刷新 →②。 | ① mult 0.7→0.4; ② 無限疊工程限制維持 todo。 |
| 24 | 黃天泰平 | ③已改 | 自混亂+敵計窮2 + rate0.4 prep1。 | 無。 |
| 25 | 偃旗息鼓 | ③已改 | amp 謀略+25% n2 + 主210%。 | 無。 |

---

## 數值覆核(本文查無出處 → 疑似舊版殘影/誤植; 本棒不改數值欄)

| 戰法 | 欄位 | 實作 | 本文 | 定性 |
|---|---|---|---|---|
| 長驅直入 | stack.per | 0.15 | 3.5%→**7%** | **舊版殘影**(舊 7.5%→15%) |
| 長驅直入 | mitig.val | 0.16 | 5%→**10%** | **舊版殘影**(舊約 8%→16%) |
| 非攻制勝 | heal.coef | 0.5 | 傷害量 **10%→20%** | **誤植/機制錯**(應 ofDamage:0.2) |
| 鴆毒 | force mult | 0.7(-30%) | 30%→**60%** | **疑似誤修/殘影**(應對齊滿級 -60%→mult0.4) |
| 解煩衛 | heal.rate(replacesMain) | 0.6 | 傷害支 30%→治療應 **0.7** | **疑似誤植/\_est 殘留** |
| 虎衛軍 | command add | 50 | 25→50 | 滿級值, 非杜撰 |
| 酒池肉林 | force ramp adds | 10..80 | 每回合+10 可疊 | ramp 中間值, 非杜撰 |
| 魚鱗陣 | block.val | 1 | 抵禦(無%) | 教義100%(裁決模式b) |
| 雁行陣 | rate | 0.333 | 35%×公式 | 基率+rateScale, 非杜撰 |

其餘 grok missing 低位%(A%→B% 的 A)一律 **滿級取B 誤報模式a**。

---

## 本棒已做資料層改動

| 檔 | 改動 |
|---|---|
| `docs/data/tactics_parsed.json` | 25 筆皆追加「批151複核」`_note`; 8 筆升格/寫入 `_todo`(解煩衛/鎮扼防拒/鐵騎驅馳/雲聚影從/青州兵/韜心惑敵/魚鱗陣/鴆毒) |
| 本報告 | `scratchpad/_recheck_chunk7_pass1.md` |

**未改**: 任何 coef/rate/val/mult/effects 結構/其他檔/git。

---

## 給 sonnet 的優先工單(①)

1. **長驅直入** — per 0.15→0.07、mitig 0.16→0.10(真舊版數值殘影, 行為高估約 1 倍疊層/減傷)  
2. **非攻制勝** — coef→ofDamage:0.2(+scale:force, dmgType:phys)(機制錯, heal 消費端已支援)  
3. **鴆毒** — mult 0.7→0.4 對齊本文滿級 60%(否決「agy 固定 30%」舊 note)  
4. **虎踞鷹揚** — 補 splash ifStackMaxed everyRound val0.3(既有原語可拼, 零新引擎)  
5. **解煩衛** — replacesMain rate 0.6→0.7; kindByStat **先擴 fireChargeOnce 再寫資料**(勿死欄位)  
6. **連環計** — dmgShare 綁 healToCaster 5%, 去掉終身 dealtDamage heal  

**② 不改機制, 已 `_todo`**: 鎮扼防拒 / 鐵騎驅馳 / 雲聚影從 / 青州兵 / 韜心惑敵 / 魚鱗陣 / 解煩衛·速度×40% / 鴆毒·無限疊。

---

## 驗收

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

PYTHONIOENCODING=utf-8 python lint_tactics.py
→ 總違規數: 0 (R1–R40/R42 全 0; 輸出 scratchpad/_b151_lint.txt)
```

**R35 注意**: 初稿 `_todo` 含「近似」且缺「未建模/誠實維持」訊號詞被 R35 軟性攔截(鎮扼防拒/鐵騎驅馳/雲聚影從 3 筆); 已改寫為「未建模/無對應原語/誠實維持」措辭後歸零。`_note` 可保留歷史「近似」敘述(R35 不掃 `_note`)。

本棒 pass1 完成。第二棒 sonnet 請依上方①工單做機制/數值欄重建與行為級驗證; 否決時比照 chunk6 白毦兵/獅子奮迅, 先追消費端再動欄。
