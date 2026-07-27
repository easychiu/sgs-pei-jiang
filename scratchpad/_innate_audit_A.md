# 自帶戰法本文vs實作 審計 A

- 範圍: `scratchpad/_innate_half_A.json` 共 **55** 筆（一身是膽 … 沉斷機謀）
- 日期: 2026-07-27
- 權威序: `data/tactics.json.effectText` → `docs/data/tactics_parsed.json` → `docs/engine.js`/`sgz.py` → `docs/data/tactics_overrides.json`
- 方法: 拆 effectText 子句；對照 parsed 頂層 type/kind/coef/rate/n/prep/when/effects/extraHits；對可疑筆 grep 引擎消費點；**不改任何程式/資料**

## 總覽

| 項目 | 筆數 |
|------|------|
| 審查筆數 | **55** |
| 真錯 | **14**（高 **3** / 中 **8** / 低 **3**） |
| 存疑 | **9** |
| OK | **27** |
| 源文缺口（root 簡文/空文，實作另有來源或無法閉環） | **5** |

> 註: 舊帳本（`audit_text_impl_A.md` 的 169 筆 split_A）與本清單重疊有限；本報告以 **半 A 55 筆自帶** 為準，並以 **現行** `docs/data/tactics_parsed.json` 覆核（多數批 52–119 已修項目改標 OK）。

## 真錯清單（嚴重度 高/中/低）

| 戰法 | 持有者 | 嚴重度 | 本文子句 | 現行實作 | 建議修法 |
|------|--------|--------|----------|----------|----------|
| **十二奇策** | 荀攸 | **高** | 提高我軍全體主動率 1 回合，**並使其下次發動主動戰法後**對敵單體謀略 51%→**102%** | 頂層 `coef:1.02 n:1` 在**本戰法 fire 當下**直接出傷；`rateup`/`dispel` 正確 | `coef→0`；傷害改 `when:{on:"activeFired",who:"ally"}`（或效果級一次性 pending）掛在施放成功後 1 回合內；需處理「先自身 cast 買 buff + 再監聽隊友」雙事件鏈（corrections `_todo` 已記，引擎批 38 已有 who:ally 廣播） |
| **江東小霸王** | 孫策 | **高** | **單次** 25%→50% 機率「造成兵刃 **並** 治療」 | 頂層 `rate:0.5` 出傷 + `heal.rate:0.5` **再擲一次** → 聯合期望≈0.25 | heal 去掉獨立 `e.rate`（或改 `viaMainFire`/同一次 fire 綁定），與傷害共用同一骰 |
| **圍師必闕** | SP 朱儁 | **高** | ①敵 2 人潰逃/叛逃時壓制（謀略輸出↓39%/主將 45%）；②**第 2 回合**敵全體叛逃 120% 2 回合 | ① mitig 常駐、**無** 2 人狀態閘；② dot 於 **prep 即上**（_todo 仍寫「無 per-effect when」——**stale**：引擎已支援 `e.when`） | dot 加 `when:{from:2}`；壓制段加敵方狀態計數閘（`ifEnemyHas`/計數）；可選改 `amp who:enemy dmgType:intel` 對齊「敵軍造成↓」 |
| 南蠻渠魁 | 孟獲 | 中 | 未生效則 **+7% 機率**；受 **7 次普攻** 後震懾 1 回 | 固定 `rate:0.49`；無 pity、無受擊計數震懾 | 增 miss-pity / `on:attacked` 計數；震懾用每 N 次受普攻（引擎 everyN 僅自身普攻，需受擊計數） |
| 十面埋伏 | 程昱 | 中 | **先** 2 人禁療+叛逃 74%，**隨後對有負面** 敵謀略 96% | 頂層 `coef:0.96 n:2` 先打 2 人（不要求已有負面），再 sameTargets 掛 dot/healblock——**順序/閘門反** | coef 改 extraHits/`ifTargetHas` 負面池；或先 effects 再 `extraHits ifTargetHas` |
| 刀出如霆 | 關興 | 中 | 掠陣疊 **2** 次→受兵刃↑30%（可疊）；倒戈 30% 自身+友軍 | 隨機 1 敵常駐 amp+0.3；無 2 層門檻；倒戈 0.2857 已校 | per-effect `effectsPerHit` 或 stackCounter+perHit 粒度（_todo 已述架構阻塞） |
| 槍舞如風 | 張苞 | 中 | **本回合普攻後** 240%+掠陣；掠陣 2 層→自身武+40 | `extraHits coef:2.4` 掛在 **active fire 路徑**（非普攻後）；stat+40 每次當已集滿 | 改 charge/normalRider/本回合 once 旗標；掠陣 stackCounter |
| 垂心萬物 | 王元姬 | 中 | 代打普攻若目標為**敵主將**額外兵刃 **100%** | proxyNormal/proxyHit 無主將補刀（_todo 結構） | proxy 回傳 hit tgt → extraHits `ifSameTargetIsLeader` |
| 機鑑先識 | SP 荀彧 | 中 | 主將時前 2 回我軍受控 **75% 鏡射**敵單體 | `when.on:controlled` 僅 `amp val:0` 占位；鏡射未落地 | 擴 controlled 事件派發同名 CTRL 到敵（status mirror） |
| 江天長焰 | SP 周瑜 | 中 | 每有灼燒/水攻 +4% 機率；主將鎖定兵力最低 | 易傷 stack 已建；`rateLeader:0.7` 有；**缺** 動態 rate 與條件 targetSel | 擲骰前數敵方具名 dot；`targetSel` 條件式 minTroop |
| 亂世奸雄 | 曹操 | 中 | 主將時副將傷害為主將回 **10% 傷害量** | `heal coef:0.1 ifLeader` `_est`，非 ofDamage 跨單位 | dealtDamage who:ally + heal who:leader ofDamage（跨單位受益） |
| 天下無雙 | 呂布 | 中 | 雙方輪流普攻 3 次、豁免繳械震懾、可觸發群攻/突擊 | `coef:3` 單向 300%；無互攻/豁免 | 新「決鬥子迴圈」原語；或 3×proxyNormal 雙向 |
| 捨身救主 | SP 典韋 | 低 | 減傷降 5 次後 35% **視為 2 次傷害** | stepMitig 已建；事件重播未建 | 事件重播原語 |
| 振軍擊營 | 高覽 | 低 | rateup 限**有負面**友軍自帶 | rateup n:1 random，**無** debuff 過濾 | `ifTargetHas` debuff / hasDebuff 選標 |
| 槊血縱橫 | 馬超 | 低 | 群攻 54%；**主將** 60% | splash 固定 `val:0.6` | `valLeader` 或 base 0.54+ifLeader top-up |

## 存疑

| 戰法 | 持有者 | 說明 |
|------|--------|------|
| 一身是膽 | 趙雲 | 會心自參照放大、七進七出無操作定義（_todo）；主機制 insight/stat/critUp 雙事件已建 → 非真錯 |
| 傲睨王侯 | 許攸 | 破綻每敵 5 層均攤、曲線 350/385 混用；機制方向正確 |
| 坐斷東南 | 孫權 | choices 5 選 1 已建；「優先不同態」未建；主將首回 3 選 1 簡化為 insight |
| 密計誅逆 | 馬岱 | root 簡文；settle 未讀 amp 疊層（動態 coef）；實作細節超出現有簡文 |
| 暗箭難防 | 馬忠 | 主將被捕獲→隊友戰法 30% 失敗未建（_todo）；主路徑 capture+altCoef 530% 已建 |
| 扶危定傾 | SP 皇甫嵩 | 淨化機率「受統率」rateScale 仍缺；單擲+可疊加已批 119 修 |
| 校勝帷幄 | 陸抗 | 攻心用 lifesteal 是否限謀略傷害需戰報；redirect 30% 方向 OK |
| 奉令平虜 | SP 孫堅 | extendBuff 鏈已重建；每 3 次治療/攻心倒戈分支需戰報核數值 |
| 水淹七軍 | SP 關羽 | 現行已有 ifCasterStackAtLeast / dotBurstNow / extraHits 第 4 次；parsed `_todo` **stale**，暫列存疑待回歸戰報 |

## 源文缺口

| 戰法 | 持有者 | 說明 |
|------|--------|------|
| **國之楨榦** | SP 盧植 | `data/tactics.json` **無條目**；權威在 `tactics_overrides.json` + parsed 批 110 重建（統率 20%/倒戈攻心/valPerEnemyCmdPassive）→ **實作 OK**，root 仍缺口 |
| 弓腰姬 | 孫尚香 | root 僅簡文；parsed 有 normalRider/buffCountArm（批 106） |
| 暗渡陳倉 | 鄧艾 | 簡文「極高謀略+震懾 2」；coef 2.6+stun 無法細核精確% |
| 毒泉拒蜀 | 朵思大王 | 簡文猛毒爆發；settle 建模，缺細項數值 |
| 揮兵謀勝 | 諸葛恪 | 簡文；block/heal/counter 近似 |

## 全表（每筆一行）

| # | 戰法 | 持有者 | 判定 | 一句話 |
|---|------|--------|------|--------|
| 1 | 一身是膽 | 趙雲 | 存疑 | 洞察+四維+會心疊層 OK；自參照/七進七出未閉環 |
| 2 | 亂世奸雄 | 曹操 | 真錯 | 副將傷害回主將 10% 仍 _est 非 ofDamage |
| 3 | 五雷轟頂 | 張角 | OK | hitsRepeat5+effectsPerHit+主將水沙震懾 bonus |
| 4 | 仁德載世 | 劉備 | OK | 每回 heal 2-3 + mitig + 虛弱 rate/rateLeader |
| 5 | 以逸待勞 | 法正 | OK | heal+三層 block+ctrlImmuneChance |
| 6 | 傲睨王侯 | 許攸 | 存疑 | 破綻 stack/onMaxStacks/global 已建，分配近似 |
| 7 | 刀出如霆 | 關興 | 真錯 | 180%×3 OK；掠陣 2 層門檻未建 |
| 8 | 剛烈不屈 | 夏侯惇 | OK | alwaysOn 統率 + damaged phys 84%×2 |
| 9 | 勇冠三軍 | 顏良 | OK | charge 180%+stun 1，rate 0.35 |
| 10 | 勇烈持重 | 程普 | OK | damaged 0.35 dispel+stun |
| 11 | 十二奇策 | 荀攸 | 真錯 | 102% 應掛「下次主動後」非當下 fire |
| 12 | 十勝十敗 | 郭嘉 | OK | 主將洞察+50%減傷 2 回 + activeFired heal |
| 13 | 十面埋伏 | 程昱 | 真錯 | 先傷後 DoT/缺「有負面」閘 |
| 14 | 南蠻渠魁 | 孟獲 | 真錯 | pity 與 7 普攻震懾缺失 |
| 15 | 古之惡來 | 典韋 | OK | guardFor leader + counter + redirect 單次普攻 |
| 16 | 固若金湯 | 曹仁 | OK | insight+taunt+統率 2 回 |
| 17 | 國之楨榦 | SP 盧植 | 缺口→實作OK | root 無文；override+parsed 批 110 對齊 |
| 18 | 國士將風 | 凌統 | OK | 己+友 先攻/必中/amp 前 3 回 |
| 19 | 圍師必闕 | SP 朱儁 | 真錯 | 第 2 回 DoT 時機與狀態閘皆錯/缺 |
| 20 | 坐斷東南 | 孫權 | 存疑 | 5-way choices 近似，去重/主將分支簡化 |
| 21 | 垂心萬物 | 王元姬 | 真錯 | 奇偶/代打大致 OK；主將 100% 補刀缺 |
| 22 | 天下無雙 | 呂布 | 真錯 | 決鬥塌成單向 300% |
| 23 | 奇兵間道 | 魏延 | OK | skipPrep/前 4 amp/第 5 hp 分支 |
| 24 | 奉令平虜 | SP 孫堅 | 存疑 | extendBuff 已建，細分數值待戰報 |
| 25 | 奮矛英姿 | 張姬 | OK | 普攻偷統率→武 + everyN 4 次 AoE |
| 26 | 威武並昭 | SP 馬超 | OK | 看破 everyRound + enemyLeaderStrike |
| 27 | 威震華夏 | 關羽 | OK | 146% 全體 + 繳械/計窮 rateLeader 65% |
| 28 | 定軍斬將 | 黃忠/SP 黃忠 | OK | 196% 全體 + 降傷 + 免疫計窮 |
| 29 | 密計誅逆 | 馬岱 | 存疑 | 簡文+降傷疊層 OK；第 6 回動態斬殺未閉 |
| 30 | 將行其疾 | 夏侯淵 | OK | 158% + extraHits silence ifSameTargetIsLeader |
| 31 | 將門虎女 | 關銀屏 | OK | huchen 原語完整鏈 |
| 32 | 工神 | 黃月英 | OK | 前 3 先攻/主副 amp + from:4 減傷 |
| 33 | 弓腰姬 | 孫尚香 | 缺口 | 簡文；normalRider 系實作存在 |
| 34 | 才辯機捷 | 伊籍 | OK | dmgFromStatus 90% + healGiven 30% |
| 35 | 扶危定傾 | SP 皇甫嵩 | 存疑 | 首回 mitig+主將差額+單擲淨化疊層；rate 受統率缺 |
| 36 | 抬棺決戰 | 龐德 | OK | prep1 dispel+255%（n=2；2-3 人 nMax 可再核） |
| 37 | 持軍毅重 | 于禁 | OK | 武+56 3 回 + 184% 群體 |
| 38 | 振軍擊營 | 高覽 | 真錯 | 禁療 OK；rateup 缺「有負面」 |
| 39 | 捨身救主 | SP 典韋 | 真錯 | stepMitig OK；視為 2 次未建 |
| 40 | 揮兵謀勝 | 諸葛恪 | 缺口 | 簡文；block→heal/counter 近似 |
| 41 | 搦戰群雄 | 華雄 | OK | 200%×2 + amp/mitig 25% |
| 42 | 暗渡陳倉 | 鄧艾 | 缺口 | 簡文 2.6+stun2 |
| 43 | 暗箭難防 | 馬忠 | 存疑 | capture+530% OK；主將被捕獲 debuff 未建 |
| 44 | 校勝帷幄 | 陸抗 | 存疑 | 奇謀+redirect+攻心；攻心限謀略否待核 |
| 45 | 槊血縱橫 | 馬超 | 真錯 | splash 有；非主將 54% 被 60% 高估 |
| 46 | 槍舞如風 | 張苞 | 真錯 | 抵禦 OK；240%/掠陣時機與計次錯 |
| 47 | 機鑑先識 | SP 荀彧 | 真錯 | 警戒 block 精準；控制鏡射占位 |
| 48 | 權僭九鼎 | SP 董卓 | OK | 偷治療+自療疊統智 |
| 49 | 死戰不退 | SP 龐德 | OK | immune 混亂 + chargeAdd/Consume 鏈 |
| 50 | 毒泉拒蜀 | 朵思大王 | 缺口 | 簡文 settle 爆發 |
| 51 | 水淹七軍 | SP 關羽 | 存疑 | 實作已大幅對齊；_todo 過期待戰報確認 |
| 52 | 江天長焰 | SP 周瑜 | 真錯 | 長焰疊層 OK；機率隨灼燒數/鎖定最低缺 |
| 53 | 江東小霸王 | 孫策 | 真錯 | 傷害+治療雙通道獨立 rate |
| 54 | 江東猛虎 | 孫堅 | OK | 嘲諷 sameTargets + 主將普攻 mitig |
| 55 | 沉斷機謀 | 張春華 | OK | 156% + 雙防 -30% sameTargets |

## 優先修補建議（半 A）

1. **高**: 十二奇策傷害時序；江東小霸王雙 rate；圍師必闕 `e.when.from:2` + 狀態閘  
2. **中**: 十面埋伏順序/ifTargetHas；南蠻 pity；槍舞 240% 綁普攻；垂心主將補刀；機鑑鏡射；江天動態 rate  
3. **低/資料**: 振軍有負面過濾；槊血 valLeader；root 補 國之楨榦/簡文戰法全文  

## 證據索引

- 清單快照: `D:\WorkGit\sangoslg\scratchpad\_innate_half_A.json`
- 實作: `D:\WorkGit\sangoslg\docs\data\tactics_parsed.json`
- 本文: `D:\WorkGit\sangoslg\data\tactics.json` + `docs\data\tactics_overrides.json`（國之楨榦）
- 引擎預設: `D:\WorkGit\sangoslg\scratchpad\engine_defaults_map.md`
- 十二奇策雙事件鏈: `docs\data\tactic_corrections.json` 十二奇策 `_todo`
- 機讀版: `D:\WorkGit\sangoslg\scratchpad\_innate_audit_A.json`
