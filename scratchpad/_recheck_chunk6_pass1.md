# 重啟檢查戰役 chunk 6/8 pass1 — 嫌疑池B類第51-75筆(資料層 triage)

**角色**: 實作第一棒(本檔)。第二棒 sonnet 覆核判定並做引擎級/機制欄重建。  
**範圍**: B_approx 第51-75筆, 25筆(獅子奮迅→虎痴)。  
**硬規則**: 本棒只改 `docs/data/tactics_parsed.json` 的 `_note`/`_todo` 文字 + 本報告; **禁改數值/機制欄、禁 git**。

方法: 三判協議(chunk5 ledger 格式)
- **判①候選**: 近似可升級精確/機制半邊缺失 — **不改機制**, 工單寫清留給 sonnet
- **判②已改**: 近似仍最優 — 升格頂層 `_todo`
- **判③已改**: 註記過期、實作已精確 — 清理/標過期 + 追加「批150複核」

依據: `data/tactics.json` effectText(唯一對齊) ↔ `docs/data/tactics_parsed.json` ↔  
`scratchpad/_b147_grok_B_numeric_audit.json`(情報) ↔ `scratchpad/_recheck_user_rulings.md`(裁決最高)

---

## 25筆名單

1.獅子奮迅 2.用武通神 3.當鋒摧決 4.白毦兵 5.白衣渡江 6.白馬義從 7.百步穿楊  
8.百計多謀 9.益其金鼓 10.瞋目橫矛 11.神射 12.神機莫測 13.移花接木 14.竊幸乘寵  
15.竭忠盡智 16.箕形陣 17.絕地反擊 18.經天緯地 19.義膽雄心 20.聚石成金  
21.臨鋒決敵 22.至柔動剛 23.苦肉計 24.藏器待時 25.虎痴

---

## 統計

| 初判 | 筆數 | 名單 |
|---|---|---|
| ①候選 | 7 | 獅子奮迅, 白毦兵, 白馬義從, 益其金鼓, 神射, 竊幸乘寵, 藏器待時 |
| ②已改(_todo) | 4 | 移花接木, 箕形陣, 義膽雄心, 聚石成金 |
| ③已改(已精確) | 14 | 用武通神, 當鋒摧決, 白衣渡江, 百步穿楊, 百計多謀, 瞋目橫矛, 神機莫測, 竭忠盡智*, 絕地反擊, 經天緯地, 臨鋒決敵, 至柔動剛, 苦肉計, 虎痴 |

\*竭忠盡智機制③, 但 **mult:0.7 數值疑似誤植** 記入報告供 sonnet 改數值欄(本棒不改)。

---

## 逐筆表

| # | 名稱 | 初判 | 發現(逐子句) | 建議(sonnet 工單) |
|---|---|---|---|---|
| 1 | 獅子奮迅 | ①候選 | 本文: 2-3人兵刃118%+自身主動率+15%2回合+50%叛逃(102%2回合,受武/智最高,無視防禦)。實作: coef1.18 n2-3 / rateup0.15 / dot rate0.5 coef1.02 pierce name叛逃 皆對; **dot.scale:"force" 未對齊「武力或智力最高一項」**。 | 改 `effects[0].scale` → `"maxForceIntel"`(批74既有原語)。行為: 高智低武 caster 叛逃傷應吃智力縮放。 |
| 2 | 用武通神 | ③已改 | 第2/4/6/8回合 75/105/135/165% 謀傷 n:2 scale:intel 四段 when.rounds 精確。舊平均值近似已淘汰。 | 無。grok missing 低位=滿級取B誤報。 |
| 3 | 當鋒摧決 | ③已改 | charge0.35 coef1.82 + fakeReport n1 sameTargets 對齊普攻後182%謀傷+偽報1回合。 | 無。 |
| 4 | 白毦兵 | ①候選 | 12%攻心+普攻後45%謀傷110%/陳到130% 數值對; **陳到 extraHits 預設隨機選標**, 非「對攻擊目標」。 | `extraHits[0]` 補 `who:"sameTarget"`(fireExtraHits 既有)。確認 charge 路徑 tgt 透傳。 |
| 5 | 白衣渡江 | ③已改 | 首回合 block×1; 兵刃傷→50%繳械2回合; 謀傷→50%計窮1回合; 每回合分別限1次。反應式已落地。 | 無。 |
| 6 | 白馬義從 | ①候選 | 先攻2回合+主動率+10% 對; 公孫瓚速度縮放 scaleDiv:1003 對; **「效果持續改為4回合」完全未建模**(first/rateup 皆 dur:2)。行軍速度不建模正確。 | 公孫瓚時 first+rateup 覆寫 `dur:4`(ifLeaderIs 段, 同src刷新); 或 durLeader/leaderOverride。非公孫瓚維持2。 |
| 7 | 百步穿楊 | ③已改 | user裁決 ACTIVE rate0.35 相符。critUp25%×2 + coef1.8 全體 + extraHits0.6 控制態 topup→240%。**extraHits.coef0.6=240%-180% 算術, grok「疑似杜撰」誤報**。 | 無(機制/數值已對齊現行更新版)。 |
| 8 | 百計多謀 | ③已改 | 每回合75%逃兵140% forcePierce + 並立75%治療40% scale:intel。全域 pierce 幽靈已清。 | 無。 |
| 9 | 益其金鼓 | ①候選 | 嘲諷+即將受普攻時治療75% 反應式(preAttackHook healAllyPre)已精確; **scale:"force" 仍近似「武/智最高一項」**。 | `effects[0].scale` → `"maxForceIntel"`(healAllyPre 讀 h.scale 已支援)。 |
| 10 | 瞋目橫矛 | ③已改 | 武力+50 + splash0.7 群攻2回合 精確。 | 無。 |
| 11 | 神射 | ①候選 | 連擊+普攻目標統率-25可疊加 機制對; **effects[2] 武力 perStack:-25 現行本文無「武力」子句**(僅統率)。_note 舊稱「統率與武力」已標過期。perStack-25=滿級5→25; extra val1=連擊教義。 | **刪 effects[2] 武力 debuff 整段**(疑似舊版殘影/誤植); 保留 command 段。更新 _note 對齊單屬性。 |
| 12 | 神機莫測 | ③已改 | 必中混亂1 + 敵我其餘各35% ratePerTarget + 已混亂敵 extraHits175% + 已混亂友 dispel+主將 amp12%。舊_note「友軍結構性缺口/見_todo」過期已標。 | 無。extraHits 與 chaos 獨立 pickTargets 為已知可接受近似。 |
| 13 | 移花接木 | ②已改 | healBoost×2 +18% scale:maxStat + 敵治療26%轉移 on:healed 已精確(批82 scale 已補, 舊「healBoost不吃scale」過期)。**殘留: per-event 50% vs 本文 per-round 發動率顆粒度**。 | 維持; 已升格 `_todo`。若未來要 per-round 窗, 需「本回合已啟動則事件必觸發」原語。 |
| 14 | 竊幸乘寵 | ①候選 | 副將時主將治療→自身 ofDamage20% 反應式已建; **「使其恢復量降低20%」主將扣減半邊仍缺**(現為鏡像加成不扣主將)。奇數回合90%+智高額外傷120% ifStatCompare 精確。 | `effects[0]` 補 `stealFromHealed:true`(權僭九鼎批112 先例), 使 20% 自真轉移。 |
| 15 | 竭忠盡智 | ③已改* | 降速 n1-2 + 混亂2回合 + 友方1次抵禦; rate0.5。機制對。**數值: mult:0.7 在 scale 公式下基準 -30%, 本文「降低15%」應≈mult:0.85** — 疑似誤植。 | sonnet 改 `effects[0].mult` → `0.85`(或依實測校準); 本棒不改數值欄。 |
| 16 | 箕形陣 | ②已改 | 敵主將 amp-40% scale force 前3回合 + sub1 兵刃 mitig20% + sub2 謀略 mitig20% 類型拆分已精確; **「隨機」哪名副將防哪類 → 固定 sub1/sub2**。 | 維持; `_todo` 記 randomPairAssign 原語缺口。 |
| 17 | 絕地反擊 | ③已改 | 受傷疊武力 max10 + 第5回合 coefFromStack(1.2+0.14×層) 全體兵刃 精確。 | 無。 |
| 18 | 經天緯地 | ③已改 | 我軍主動/突擊→70%謀傷100%; 自身觸發→50%群體2人攻心10%/主將20% maxStack3。批122/123 卡面已落地。 | 無。 |
| 19 | 義膽雄心 | ②已改 | 奇偶互斥傷害+降屬 + scaleIfLeader 已精確; **傷害段與 debuff 獨立 pickTargets, 無 sameTargets 同目標綁定**(audit 已知低優先)。 | 維持; `_todo` 記 sameTargets 精煉。確認 passive+parity 主 coef 的 mainHitTgts 透傳後再接。 |
| 20 | 聚石成金 | ②已改 | 奇數統率+68 / 偶數 mitig24% / 魅力&lt;主將禁療 ifStatCompare 精確; **「對黃巾武將生效時受魅力/統帥影響」缺 faction 細分+條件式 scale**。 | 維持; `_todo` 已升格。待 generals 黃巾標籤 + 條件 scale 原語。 |
| 21 | 臨鋒決敵 | ③已改 | 連擊+immune disarm 1回合。insight 全免已淘汰。 | 無。 |
| 22 | 至柔動剛 | ③已改 | 雙邊普攻 mitig35% + 受傷偷屬 + 我軍普攻後 strike106% rateScale intel **effects[3] 已落地**; 頂層_note 多處「未建模」為批B/M 歷史, 已標過期。 | 無。 |
| 23 | 苦肉計 | ③已改 | selfDamage40% + 灼燒122% + 混亂 + 己兵刃 mitig30%。 | 無。 |
| 24 | 藏器待時 | ①候選 | 前2回合普攻 mitig20% + 第3回合起 pierce 破陣 rate30% 已 when.from:3; **rateup 自帶主動+8% 仍常駐無回合窗**(頂層_note 自承)。 | `effects[2]` 補 `when:{from:3}`(對稱 pierce; 形一陣 when.from 先例)。驗證 applyOwnTurnEffects 窗內刷新。 |
| 25 | 虎痴 | ③已改 | 每回合 lockFocus + ampVsLock33%; 擊殺 pierce val1 onKill。**破陣無% = 教義100%, grok val:1 誤報模式b**。 | 無。 |

---

## 數值覆核(本文查無出處 → 疑似舊版殘影/誤植; 本棒不改數值欄)

| 戰法 | 欄位 | 實作 | 本文 | 定性 |
|---|---|---|---|---|
| 神射 | effects[2] force perStack:-25 | 有武力 debuff | 僅「統率降低5→25」 | **疑似舊版殘影或誤植**(整段宜刪) |
| 竭忠盡智 | effects[0].mult:0.7 | 基準約-30%速 | 「速度降低15%」 | **疑似誤植**(宜≈0.85) |
| 百步穿楊 | extraHits.coef:0.6 | 60% topup | 240%-180%=60% | 有出處(topup 算術), 非杜撰 |
| 虎痴 | pierce.val:1 | 100%破陣 | 破陣無%註明 | 教義值(裁決模式b), 非杜撰 |
| 神射 | extra.val:1 / perStack:-25 | 連擊+滿級-25 | 連擊2次 / 5→25 | 教義/滿級值, 非杜撰 |

其餘 grok missing 低位%(A%→B% 的 A)一律 **滿級取B 誤報模式a**。

---

## 本棒已做資料層改動

| 檔 | 改動 |
|---|---|
| `docs/data/tactics_parsed.json` | 25 筆皆追加「批150複核」`_note` 文字; 4 筆升格 `_todo`(移花接木/箕形陣/義膽雄心/聚石成金); 神機莫測/至柔動剛/神射 過期措辭標註 |
| 本報告 | `scratchpad/_recheck_chunk6_pass1.md` |

**未改**: 任何 coef/rate/val/mult/effects 結構/其他檔/git。

---

## 給 sonnet 的優先工單(①)

1. **神射** — 刪武力 debuff(真疑似誤植, 行為高估)  
2. **竭忠盡智** — mult 0.7→0.85(數值誤植)  
3. **白馬義從** — 公孫瓚 dur:4  
4. **竊幸乘寵** — stealFromHealed  
5. **藏器待時** — rateup when.from:3  
6. **獅子奮迅 / 益其金鼓** — scale→maxForceIntel  
7. **白毦兵** — extraHits who:sameTarget  

---

## 驗收

```
python -c "import json;json.load(open('docs/data/tactics_parsed.json',encoding='utf-8'))"
→ JSON OK

python lint_tactics.py
→ 總違規數: 0 (R1–R40/R42 全 0)
```

本棒 pass1 完成。第二棒 sonnet 請依上方①工單做機制/數值欄重建與行為級驗證。