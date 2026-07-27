# 自帶戰法本文vs實作 審計 B

- 範圍: `scratchpad/_innate_half_B.json` **56** 筆（淑懿之德 … 鷹視狼顧）
- 日期: 2026-07-27
- 權威: `data/tactics.json.effectText`（滿級箭頭右側）→ `docs/data/tactics_parsed.json` → `docs/engine.js` / `sgz.py` 消費端
- 方法: 逐子句拆 effectText；對 parsed 頂層欄位 + effects/extraHits/when/rateLeader 等；必要時回查 engine 原語（含「_todo 稱做不到」是否 stale）
- 已知可忽略: 純 `_est` 曲線常數、顯示層、已誠實揭露且方向正確的結構近似

## 總覽

| 項 | 筆數 |
|---|---|
| 審查筆數 | **56** |
| 真錯 | **14**（高 **3** / 中 **7** / 低 **4**） |
| 存疑 | **12** |
| OK（含已知揭露近似、方向正確） | **25** |
| 源文缺口 | **5** |

> 註: 一筆戰法可有多子句；表內「真錯」以**最重子句**歸類。OK 含經批76–123 已修且本批複核吻合者。

## 真錯清單（嚴重度 高/中/低）

| 戰法 | 持有者 | 嚴重度 | 本文子句 | 現行實作 | 建議修法 |
|------|--------|--------|----------|----------|----------|
| **燕人咆哮** | 張飛 | **高** | 自身為主將時，**第6回合**對敵軍全體兵刃 44%→**88%** | `when.rounds:[2,4]`+coef1.04；第6回合完全不觸發（刻意移除錯誤 whenLeader）；`extraHits:[]` | 需「僅 extraHits/獨立段在 R6 觸發、主 coef 不跟」的掛鉤，或 `whenLeader`+`coefWhenLeader:0.88`（引擎已有 coefWhenLeader 欄位敘述，需確認消費端是否已接線）；至少主將 R6 補 88% |
| **火神英風** | 祝融夫人 | **高** | 前2回對敵軍**全體分別** 7.5%→15%（灼燒目標 35%→70%）兵刃 142%；無準備回合敘述 | 頂層 `rate:0.15 n:2/nMax:3` 一骰定群；**無**灼燒條件加倍；且 `prep:1`（本文無 prep，會把 fire 延後 1 回合，與 until:2 視窗錯位） | 移除 prep:1；ratePerTarget 或 hitsRepeat 逐目標獨立骰；灼燒率用 per-target rateStatusBonus/ifTargetHas 於選標後重擲（若引擎 fire 前 rate 無法依目標調，需擴充） |
| **鎮扼防拒** | 滿寵 | **高** | 受擊時**機率移除攻擊者增益** | 僅 redirect+heal；`_todo` 稱「無移除增益原語」 | **stale 揭露**: `dispel`+`what:"buffs"` 已存在（engine.js dispelUnit）。補 `dispel who:enemy n:1 what:buffs rate:0.4 when:{on:"damaged"}`（或 on attacked） |
| 火燒連營 | 陸遜 | 中 | 若目標**已有灼燒**則引爆全體 62%/主將70%；灼燒**傳遞**；引爆後主將 30% 震懾 | extraHits+ifTargetHas 灼燒已建，但 hitsRepeat+effectsPerHit 使**剛上的燒也可引爆**（略寬）；傳遞未建；stun 隨 hit 30% 非嚴格綁引爆 | 引爆改「施放前已有灼燒」閘門（或 extraHits 在 apply burn 前、且排除本段新建）；補傳遞；stun 掛引爆成功路徑 |
| 虎痴 | 許褚 | 中 | **每回合選一名敵軍鎖定**，對其傷害+33%；擊敗後破陣 | amp self +33% **全局**；pierce+onKill 已對；**鎖定單目標未建**（lockTarget 對 coef=0 passive 無效已刪） | 需 per-target lock / 僅對鎖定目標生效的 amp（或 taunt-lock 原語）；勿用全局 amp |
| 虎侯 | SP 許褚 | 中 | 友軍**發動或**受到普通攻擊時 45%… | 僅 `when:{on:attacked,who:ally}`；**發動**（dealtDamage+normalOnly+who:ally）半邊缺失 | 雙 when 監聽或拆偽戰法第二 entry；否則觸發次數約腰斬 |
| 淑懿之德 | SP 步練師 | 中 | 主將**每擁有1種功能性狀態**，智/統 **+1.5%→3%（疊乘）**；R3 起 50% 謀傷×狀態數 | stat mult 1.03 **flat 一次**（only 1 狀態量級）；R3/rateScale 已對 | 接 functional-buff count × mult / coefFromStack 類；主傷 coef 亦應 × 狀態數 |
| 監統震軍 | 沮授 | 中 | **延長友軍施加的負面狀態1回合**；普攻後負傷最高謀傷 | 謀傷段 when+targetSel+coef 已對；**延長 debuff 未建**（heal 無條件近似分支） | 友軍造成 debuff 時 extendDur/buffed 對稱的 debuff 延長；heal 加「敵無負面」閘門 |
| 淵然難測 | SP 曹真 | 中 | 使傷害來源受傷提升 3%→6%，**可疊加3次** | amp val0.06 n:1，**無 maxStacks/stackKey** → 同 src 刷新非疊 3 | amp+stackKey maxStacks:3 |
| 處茲不惑 | 徐庶 | 低 | 灼燒/中毒/潰逃 **各 30%→60% 獨立**判定 | 單條 dot 0.68 必上 | 三條獨立 dot+rate0.6+分屬性 kind |
| 震駭四境 | 王雙 | 低 | **發動2次**單體兵刃，**分別**附受傷提升與計窮 | 單次 coef3.56 + 兩 debuff 同套 | hitsRepeat:2 + effectsPerHit 分段 debuff，或 extraHits 第二段 |
| 鷹視狼顧 | 司馬懿 | 低 | 前4回 80% 得 **攻心或奇謀**（各最多疊2）；R5 起 1→2 人 154% | 攻心/奇謀 **各獨立 80%**（可同回雙拿）；疊2 未建；R5 n/nMax/coef 大致對 | eitherK/choices 二選一；stackKey max2；dur 常駐疊層 |
| 陷陣突襲 | 張遼 | 低 | 主將時普攻 **68% 鎖定敵主將**；突擊後疊 **突擊率+3%** | 普攻鎖主未建；stack 用 **amp 近似 chargeup** | do_normal_attack 讀 lockTarget+ifLeader；stack 路由 chargeup |
| 高櫓連營 | SP 袁紹 | 低 | 受傷提高 3%→6%，**可疊加2次** | amp 0.06 無 stackKey/maxStacks | amp+stackKey maxStacks:2（密計誅逆 precedent） |

## 存疑

| 戰法 | 持有者 | 子句/問題 | 說明 |
|------|--------|-----------|------|
| 溯江搖櫓 | SP 呂蒙 | 計窮/震懾「每回合最多1次」 | 已掛 dealtDamage+eitherK；是否 hitFlags 節流需再 trace；counter 近似「對應類型」已 dynamicKind |
| 火燒連營 | 陸遜 | 引爆略寬 | 見真錯表；已有 _note 誠實 |
| 神機妙算 | 諸葛亮 | 發動失敗→silence 1 回 | 方向對、略長；activeFired=成功後非嘗試時 |
| 神火計 | 周瑜 | 智力差額外提高 | extraHits 灼燒補刀已建；scaleCompare 未掛 |
| 竊幸乘寵 | 張讓 | 主將恢復量降低20% | 現為 ofDamage 鏡像自療，**不扣**主將治療量 |
| 符命自立 | 袁術 | 玉璽會心/奇謀衰減 | decay 近似增傷衰減，非真 critUp/奇謀機率衰減；rateup ifLeader 已對 |
| 義膽雄心 | 姜維 | 偶數謀傷用 dur1 DoT；同目標 | 週期對、載體近似；debuff 與傷害獨立 pickTargets |
| 聚石成金 | SP 張梁 | 黃巾條件 scale | 資料模型無黃巾標籤，固定值；禁療魅力比較是否接線待核 |
| 肉身鐵壁 | 周泰 | 友軍兵力>70% 才 +18%；孫權主將 +30% | amp 常駐 18%；ifLeaderIs 孫權未建 |
| 蕙質蘭心 | SP 黃月英 | 蘭心層傷輸出也降；首次降至4層觸發 | preDmgHook 防禦向；進攻降傷/閾值觸發仍近似 |
| 虛實奇謀 | SP 法正 | 「不受負面」廣於 insight | insight 只擋硬控；剛毅/適性分支已修 |
| 錦囊妙計 | SP 諸葛亮 | heal 與 rateup 是否同目標同觸發 | skipPrep 已接線；heal 獨立擲骰可能不同步 rateup 觸發 |

## 源文缺口

| 戰法 | 持有者 | 問題 |
|------|--------|------|
| **胡笳十八拍** | 蔡文姬 | `data/tactics.json` **effectText 空**；parsed heal/mitig 皆 `_est` |
| **監統震軍** | 沮授 | 定稿本文為極簡摘要；完整數值見 parsed `_real`（外部文），無法僅以 effectText 閉環驗收延長/114%/92% |
| **竭忠盡智** | 田豐 | 簡文「降速+混亂+抵禦」；無滿級數值錨（降速幅度等依 _est/慣例） |
| **鎮扼防拒** | 滿寵 | 簡文；機率/治療率依 corrections 與 _note（50%/96%） |
| **震駭四境** | 王雙 | 簡文「2次攻擊+受傷提升+計窮」；356%/30% 依 `_real` |

## 全表（每筆一行）

| # | 戰法 | 持有者 | 判定 | 一句話結論 |
|---|------|--------|------|------------|
| 1 | 淑懿之德 | SP 步練師 | **真錯·中** | 狀態數疊乘未建(flat3%)；R3 謀傷+rateScale 已對 |
| 2 | 淵然難測 | SP 曹真 | **真錯·中** | 反應/主將率/首回繳械技窮已對；易傷疊3未建 |
| 3 | 溯江搖櫓 | SP 呂蒙 | **存疑** | 淨化 everyRound+rateLeader、反擊 dynamicKind、eitherK 已對；回合限次待 trace |
| 4 | 濟貧好施 | 魯肅 | **OK** | R2 移交 addOfCasterStat+minTroop；R3–5 heal/mitig 窗正確 |
| 5 | 火燒連營 | 陸遜 | **真錯·中** | 具名灼燒+條件引爆已有；傳遞缺、引爆略寬、震懾綁定鬆 |
| 6 | 火神英風 | 祝融夫人 | **真錯·高** | prep:1 與分別/灼燒率缺口；R3 武/治窗大致對 |
| 7 | 燕人咆哮 | 張飛 | **真錯·高** | R2/4 104%+條件降統對；主將 R6 88% 整段無 |
| 8 | 獅子奮迅 | 呂玲綺 | **OK** | 118%+rateup15%+叛逃50%×102% pierce；n 2–3 sameTargets |
| 9 | 登鋒陷陣 | 文醜 | **OK** | 現行版 208%+繳械2；無自減統/禁療（舊版作廢） |
| 10 | 白衣渡江 | 呂蒙 | **OK** | 首回 block×1；兵刃繳械/謀略計窮 dealtDamage 分通道 |
| 11 | 百計多謀 | 陳宮 | **OK** | 逃兵 forcePierce+1.4 rate0.75；獨立 heal0.75×40% |
| 12 | 監統震軍 | 沮授 | **真錯·中** / 源文簡 | 普攻後 mostDamaged 謀傷已對；延長負面未建 |
| 13 | 神射 | 太史慈 | **OK** | 連擊+普攻目標雙屬-25 可疊 stackKey |
| 14 | 神機妙算 | 諸葛亮 | **存疑/OK** | activeFired 敵主動+coef/coefLeader+scaleCompare；silence 近似 |
| 15 | 神機莫測 | 賈詡 | **OK** | 必中混亂+逐人35%+已亂175% extraHits+友軍解除/主將 amp |
| 16 | 神火計 | 周瑜 | **存疑** | activeFired 68% AoE+灼燒補刀+主將上燒；智力差曲線缺 |
| 17 | 竊幸乘寵 | 張讓 | **存疑** | 奇數 90%+ifStatCompare 120%；截療不扣主將 |
| 18 | 竭忠盡智 | 田豐 | **源文缺口** | 簡文；prep1 降速1–2+混亂+block 方向對 |
| 19 | 符命自立 | 袁術 | **存疑** | 主將 rateup 已 ifLeader；玉璽真會心衰減未建 |
| 20 | 精練策數 | 鍾會 | **OK** | 210% n2–3 prep1+disarm sameTargets |
| 21 | 累世立名 | 袁紹 | **OK** | 126% AoE+灼燒 intel76%×2；主將統+80 ifLeader 可疊 |
| 22 | 經天緯地 | SP 郭嘉 | **OK** | ally activeFired 70%×100%；自身觸發 50% 群體攻心疊3+主將20% |
| 23 | 義膽雄心 | 姜維 | **存疑** | 奇偶交替+scaleIfLeader 已對；偶數傷 DoT 載體/同標綁定近似 |
| 24 | 聚石成金 | SP 張梁 | **存疑** | 奇偶統/減傷互斥對；黃巾 scale 資料模型缺 |
| 25 | 肉身鐵壁 | 周泰 | **存疑** | redirect 主60/副30 已拆；血量閘/孫權 topup 缺 |
| 26 | 胡笳十八拍 | 蔡文姬 | **源文缺口** | 無 effectText；heal/mitig `_est` |
| 27 | 臨戰先登 | 樂進 | **OK** | rate1.0 +150%×2 + 自身虛弱1（非舊0.6） |
| 28 | 至柔動剛 | 王異 | **OK** | 雙邊普攻減傷35%+受擊偷屬+友軍普攻後謀傷 |
| 29 | 興雲布雨 | 于吉 | **OK** | from:2 全體水攻 72%×5 |
| 30 | 苦肉計 | 黃蓋 | **OK** | selfDamage40%+灼燒122%+混亂+兵刃減傷30% |
| 31 | 蕙質蘭心 | SP 黃月英 | **存疑** | 統率+蘭心 stepMitig+受傷治；4 層閾值/輸出降傷近似 |
| 32 | 虎侯 | SP 許褚 | **真錯·中** | 受擊半邊+統率疊5+66% 傷；「發動」半邊缺 |
| 33 | 虎痴 | 許褚 | **真錯·中** | 全局+33% 非鎖定；onKill 破陣已對 |
| 34 | 處茲不惑 | 徐庶 | **真錯·低** | 三 DoT 獨立判定塌單條 |
| 35 | 虛實奇謀 | SP 法正 | **存疑** | A/S 適性分支+剛毅 perTarget 已修；廣譜免負面≈insight |
| 36 | 計定謀決 | SP 劉曄/劉曄 | **OK** | 偷 maxIntel 智；activeFired 前 heal64% |
| 37 | 誓守無降 | 嚴顏 | **OK** | 洞察2人2回；once 受謀傷計窮敵主（已去絕對 until:2） |
| 38 | 連環計 | 龐統 | **OK** | dmgShare15%+ofDamage 治+156% prep1 |
| 39 | 酒池肉林 | 董卓 | **OK** | 男武/倒戈 ramp+R5 起 60% AoE；主將 amp≈80% |
| 40 | 金丹秘術 | 左慈 | **OK** | 前2 規避；from3 休整 58% |
| 41 | 金城湯池 | 郝昭 | **OK** | 不可淨化禁普攻；奇治/偶灼+ coefWhen every2 |
| 42 | 錦囊妙計 | SP 諸葛亮 | **存疑/OK** | 奇偶 rateup+skipPrep+主將 heal；觸發同步略鬆 |
| 43 | 錦帆百翎 | 甘寧 | **OK** | 自 50%會心/30%會心傷；主將友2 會心/倒戈 ifLeader |
| 44 | 鎮扼防拒 | 滿寵 | **真錯·高** / 源文簡 | 援護+休整每回率已 everyRound；**驅敵增益可建未建** |
| 45 | 長驅直入 | 徐晃 | **OK** | stackPer dealtDamage+dmgType phys；滿層 mitig |
| 46 | 閉月 | 貂蟬 | **OK** | redirect+三分支 ifTargetIsRank 已落地 |
| 47 | 陷陣突襲 | 張遼 | **真錯·低** | activeFired 補刀/extra 已對；普攻鎖主/chargeup 疊層近似 |
| 48 | 離月 | SP 貂蟬 | **OK** | healed 擴散治+減傷疊；R3+ overflowStrike |
| 49 | 雲聚影從 | 董白 | **OK** | preAttackHook 反擊/急救/代承 |
| 50 | 震駭四境 | 王雙 | **真錯·低** / 源文簡 | 兩擊塌單次 356%；debuff 未分段 |
| 51 | 青囊 | 華佗 | **OK** | 前4 統+2 急救 on damaged until4 |
| 52 | 顧盼生姿 | 鄒氏 | **OK** | 偷男四維→己+友；魅力維架構限制已揭露 |
| 53 | 飛沙走石 | SP 張寶 | **OK** | 奇數降智+水攻；偶數 swap+沙暴 |
| 54 | 高櫓連營 | SP 袁紹 | **真錯·低** | ammo/主將補彈/發射已建；amp 疊2 未建 |
| 55 | 鴆毒 | 李儒 | **OK** | 降武30%+1 回毒發 226%+統-60（無限疊≈刷新） |
| 56 | 鷹視狼顧 | 司馬懿 | **真錯·低** | R5 謀傷窗對；前4 攻心/奇謀應互斥二選一+疊2 |

## 引擎原語 stale 揭露（本批特別標出）

| 戰法 | 舊說法 | 實際 |
|------|--------|------|
| 鎮扼防拒 | 無移除增益原語 | `dispel`+`what:"buffs"` 可用 |
| 錦囊妙計（歷史） | 跳準備未建 | 批83 `skipPrepRate` 已接線（現行 OK） |
| 溯江搖櫓 _todo | dealtDamage 未掛 | 現行 effects[0] **已有** when.on:dealtDamage（_todo 文字 stale） |
| 燕人咆哮 | whenLeader 數值錯 | 現誠實不建 R6；仍與本文不符故列真錯 |

## 產出

- 本檔: `scratchpad/_innate_audit_B.md`
- JSON: `scratchpad/_innate_audit_B.json`
