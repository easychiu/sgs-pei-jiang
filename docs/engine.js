// 三國志戰略版 配將引擎 — sgz.py 的 JS 移植(瀏覽器/node 通用)
// 兵種由「隊伍」決定; 各武將只有對該兵種的適性(S/A/B/C/D)決定屬性發揮。克制為隊伍兵種 vs 隊伍兵種。
// 原語: coef amp mitig stun heal stat dot settle extra redirect stack decay swap pierce counter
//       silence disarm insight first taunt shield dodge surehit rateup
"use strict";
(function (root) {
  const ROUNDS = 8, START_TROOP = 10000, MORALE = 100;
  const CITY = 20, FACTION = 1.10;                   // 城建滿(武智統速各+20) + 陣營滿(全屬性+10%), 雙方皆有
  // 批138(user權威說明2026-07-29): 兵種營不再是全兵種共用的單一常數——四兵種分流定義見下方
  // CAMP_PCT_PER_LV/CAMP_STAT_PER_LV(緊鄰CAMP_TROOP_TACTIC, 兵種營三合一效果集中一處)。
  // 舊 CAMP=4(全兵種全域無條件平加, 早於campLv機制存在——批4+5引入, 比campLv機制早了31個
  // 批次才在批36出現)已移除, 見該處完整批注。
  // 批35 D: block(抵禦/警戒) 消耗門檻 —— grok查證機鑑先識原文「受到的傷害超過自身可攜帶
  // 最大兵力的6%時(最低100兵力)」才消耗1次警戒。max(START_TROOP×6%, 100) —— 本引擎
  // START_TROOP恆為10000(單一兵力池常數, 無「可攜帶最大兵力」與「當下兵力」之分), 6%=600
  // 本身已遠大於100下限, 下限條款只在極端自訂規模才會生效, 此處仍照原文寫出以求精確。
  const BLOCK_CONSUME_THRESHOLD = Math.max(START_TROOP * 0.06, 100);
  // 批159(禁近似戰役chunk1 pass2, 丹陽兵資源池機制, user/統籌裁決2026-08-04「機制精確建,
  // 兌換係數用單一具名常數承載+_todo註明待戰報樣本」): 「每回合開始前, 根據上一回合我軍
  // 全體造成的兵刃傷害獲得一定比例丹陽兵」——日版wiki(agy查證, scratchpad/
  // _deapprox_anchor_wiki_raw.txt)與繁中本文皆確認機制存在但均未給兌換比例數字(「一定数」/
  // 「一定比例」)。DANYANG_CONV是此比例的唯一具名常數(丹陽兵池以「傷害等效單位」計量, 與
  // preDmgHook消費端hookKind:"resourceMitig"的1:1傷害抵消慣例一致, 見damage()消費端),
  // 現值1.0(=identity mapping, 上回合造成多少兵刃傷害就獲得多少單位丹陽兵)是「無資訊時
  // 最保守的中性預設」而非精確校準值——刻意不選一個「看起來合理」的百分比(如10%/30%)偽裝
  // 精確度, 待user戰報樣本(戰報可見丹陽兵池數量)校準前, 誠實維持此placeholder, 見
  // tactics_parsed.json丹陽兵._todo。
  const DANYANG_CONV = 1.0;
  // 「受X影響」屬性縮放旋鈕。輸入為戰鬥內即時素質 caster.eff(stat)(已含城建/陣營/適性/
  // 加點/賽季/戰鬥中buff, 典型值 250~400, 而非卡面裸值)。公式取社群拆解(巴哈姆特高等陣容
  // 戰法論/NGA數據貼): 屬性100=面板基準值(SCALE=1.0), 每+350點效果翻倍(v=450時SCALE=2.0)。
  // 仍是可調校準旋鈕, 之後有更多實測數據可再調整斜率/錨點。
  // 批35: SCALE_G(v, div) —— 曲線族原語泛化。除數預設350(向後相容, 傷害/治療/多數增減益類走
  // 這條), 但 docs/data/calibration_anchors.json → status_scale_375_20260704(user 機鑑先識
  // 警戒六點實測, 荀彧智力478.84~389.72, 六點小數點後兩位精確吻合)證實「狀態效果」(block/
  // 部分%值狀態類)這一族走除數375的獨立曲線(375點翻倍, 而非350)。e.scaleDiv(效果級可選欄位)
  // 覆蓋預設除數, 供逐效果標記走哪條曲線 —— 不擅自把全域 SCALE 從350改成375, 只有明確有實測
  // 錨點佐證的效果才標 scaleDiv:375(見 tactics_parsed.json「機鑑先識」)。
  // 批175(SP劉曄計定謀決改版, 屬性計算公式對帳): SCALE_G 第3參數 base(選填, 預設100,
  // 對稱rateScaleOf既有第4參數base同款設計, 見批59該函式docstring) —— user視頻實測公式
  // 「偷取量=24×(1+智力/520)」的基準點是0(v=0時倍率恰為1.0), 標準 1+(v-100)/div 式無法
  // 精確重現(該式div=520時v=0得0.8077, 差100/520)。新增此選填第3參數(未傳時=100, 對全部
  // 既有呼叫端零回歸)供scaleOf(見下方第4參數base透傳)以e.scaleBase:0表達「基準點非100」
  // 的曲線族, 不另立平行公式/常數。
  const SCALE_G = (v, div, base) => Math.max(0, 1 + (v - (base != null ? base : 100)) / (div || 350));
  const SCALE = v => SCALE_G(v, 350);
  const SCALE_CLAMP = 1.5;                            // amp/mitig 縮放後上限保護: |val| <= 1.5
  // 批35: scaleOf 第三參數 scaleDiv(可選) —— 效果級 e.scaleDiv 透傳, 預設350(SCALE 向後相容)。
  // 批I(禁近似令-scale/比較族): scale==="maxStat" —— 動態取施放者當下四維(force/intel/
  // command/speed, 不含魅力)中最高一項代入SCALE_G, 取代「受自身最高屬性影響」的固定取值
  // 近似(扶危定傾/剛柔並濟/整軍經武等, 見engine_limitations.md第12/6.6節鏡像缺口)。零新增
  // 呼叫點: 全庫既有svVal/svMult/svAdd/lockedScaleOf一律透過此函式讀取scale倍率, scale
  // 欄位本身早已是全域已知欄位, 只是多一個合法字串值, prep鎖定沿用lockedScaleOf既有委派。
  // 批175: 第4參數 base(選填) —— 效果級e.scaleBase透傳(對稱rateScaleOf既有base參數), 供
  // 「基準點非100」的曲線族(計定謀決24×(1+智力/520), e.scaleBase:0)表達, 未傳時所有分支
  // 沿用SCALE_G預設base=100, 對既有全部呼叫端零回歸。
  const scaleOf = (caster, scale, scaleDiv, base) => {
    if (!scale) return 1;
    if (scale === "maxStat") return SCALE_G(Math.max(caster.eff("force"), caster.eff("intel"), caster.eff("command"), caster.eff("speed")), scaleDiv, base);
    // 批74: scale==="maxForceIntel" —— 「受武力和智力較高一項影響」(一力拒守本文批H0更新版),
    // 對稱maxStat分支但只比較武/智兩維, 命名對稱既有kindByStat==="maxForceIntel"慣例(英雄
    // 命世), 見sgz.py scale_of同批詳細註解。零回歸: 既有資料無此字串值。
    if (scale === "maxForceIntel") return SCALE_G(Math.max(caster.eff("force"), caster.eff("intel")), scaleDiv, base);
    // 批76: scale==="maxCommandIntel"/"maxSpeedCommand" —— 對稱maxForceIntel既有分支(批74),
    // 純粹是「取兩維最高者」家族再新增兩組具體維度組合(合軍聚眾「受統率和智力較高一項影響」/
    // 因利制權「受速度和統率較高一項影響」), 命名與消費模式完全比照既有先例, 零新增呼叫點,
    // 既有資料無此字串值不受影響。
    if (scale === "maxCommandIntel") return SCALE_G(Math.max(caster.eff("command"), caster.eff("intel")), scaleDiv, base);
    if (scale === "maxSpeedCommand") return SCALE_G(Math.max(caster.eff("speed"), caster.eff("command")), scaleDiv, base);
    // 批165(禁近似戰役chunk7 pass2, 臻於至善A1): charm不再特例讀caster.charm裸值——
    // eff(stat)本身早已泛化支援任意stat鍵(含mods/statAdds/stack, 見Unit.eff()定義處),
    // charm=="charm"時eff()回傳this.charm(無mods時)逐位元等同舊讀法, 但現在k:"stat"+
    // stat:"charm"效果(臻於至善「魅力提升」)pushMod後才能真正被讀到, 移除孤兒欄位問題。
    return SCALE_G(caster.eff(scale), scaleDiv, base);
  };
  // 批I: e.stat==="maxStat" —— 動態解析為 u 當下四維最高的一項欄位名, 供 k==="stat" 效果
  // 動態選定要加成哪個屬性(形一陣「自身最高屬性+30→60點」)。與 scale==="maxStat"(見上)
  // 共用「四維中最高一項」語意, 但消費端不同(這裡回傳屬性欄位名字串, 上面回傳縮放倍數)。
  const resolveStatField = (u, stat) => {
    if (stat !== "maxStat") return stat;
    const stats4 = ["force", "intel", "command", "speed"];
    return stats4.reduce((best, s) => (u.eff(s) > u.eff(best) ? s : best), stats4[0]);
  };
  // 批I: ifStatCompare —— 比較「參照方」(caster自身或我軍主將)vs「目標」同一屬性的大小,
  // 決定效果/extraHits段是否生效(布林gate, 對稱ifTargetHas但比較的是「屬性大小」而非
  // 「狀態有無」)。spec: {stat, op("gt"/"gte"/"lt"/"lte", 預設"gt"), vs("caster"預設/
  // "leader")}。op 語意固定為「參照方 op 目標」方向。見 sgz.py statCompareOk 同名對稱函式
  // 詳細註解(三筆真實案例驗證此形狀已是最小通用形)。
  const statCompareOk = (ref, target, allies, spec) => {
    if (!spec || !target) return false;
    const stat = spec.stat || "force";
    const op = spec.op || "gt";
    const vs = spec.vs || "caster";
    const refU = (vs === "leader" && allies && allies.length) ? allies[0] : ref;
    if (!refU) return false;
    // 禁近似令-批L: stat==="hpPct" —— 比較雙方「兵力百分比」(troop/START_TROOP)而非傳統
    // 四維屬性, 供先登死士「若兵力百分比低於攻擊者」這類跨單位血量比較(對稱既有when.hpBelow/
    // hpAbove只認caster自身, 這裡是ref/target雙方各自讀u.hpPct, 走既有ifStatCompare的op/vs
    // 骨架, 零新增比較邏輯, 只新增一種可讀的stat名稱)。
    // 批165: charm併入eff(stat)通用讀法(見scaleOf同批註解), 不再特例讀裸值。
    // 批166(禁近似戰役chunk8 pass2, 鐵騎驅馳A1): stat==="troop" —— 比較雙方「絕對兵力」
    // (u.troop本身, 非hpPct的百分比)。鐵騎驅馳原文「若該敵軍武將當前兵力低於我軍主將」是
    // 絕對量比較, 與hpPct(troop/START_TROOP)語意不同(兩隊若非同時滿編/同時掛彩, hpPct
    // 同分但troop不同的邊角案例會被誤判), 對稱既有hpPct特例分支直接讀u.troop裸值。
    const rv = stat === "hpPct" ? refU.hpPct : stat === "troop" ? refU.troop : refU.eff(stat);
    const tv = stat === "hpPct" ? target.hpPct : stat === "troop" ? target.troop : target.eff(stat);
    if (op === "gt") return rv > tv;
    if (op === "gte") return rv >= tv;
    if (op === "lt") return rv < tv;
    if (op === "lte") return rv <= tv;
    return false;
  };
  // 無雙CO批2新原語: ifSelfAllyRank / ifSelfAllyRankNot —— caster自身某項數值是否為「我方
  // 存活隊友中最高/最低」的效果級條件閘門, 對稱既有ifTargetIsRank/ifTargetIsRankNot(那是
  // 「目標」在enemies池的排名判斷; 這是「caster自己」在allies池的排名判斷), 但刻意不重用
  // pickByCriterion(allies,準則)===caster的寫法: pickByCriterion同值(tie)時依陣列順序(隊伍
  // 位置)保留先出現者, 對「自身是否為隊上最高」這種應該與位置無關的比較語意是錯誤的方向依賴
  // (caster若恰巧排在隊伍後面, 即使與真正最高者同值也會被判定「不是」, 但排在前面的另一個
  // 同值者反而被判定「是」——結果取決於隊伍陣列順序, 不符「自身武力高於其他友軍」原文的本意:
  // 「高於」應是與位置無關的全稱量詞比較)。改為直接的「caster數值嚴格 > 每一位其他存活隊友
  // 的數值」比較, 平手(tie)一律不算「高於」, 結果不受隊伍順序影響。
  //
  // spec: {stat, rank}。stat 支援四維(force/intel/command/speed)、"charm"(批165起併入
  // u.eff("charm")通用讀法, 不再特例裸值, 見scaleOf同批註解)、"apt"(兵種適性, 讀
  // aptPct(u.g,u.ttype)——APT_PCT字母S/A/B/C/D轉數值1.20/1.00/0.85/0.70/0.55單調遞減,
  // 供純潔之花「兵種適性為我方最低」使用, 對稱既有ifStatCompare stat=="hpPct"等特例字串
  // 慣例)。rank: "max"(預設)caster須嚴格大於每個他人;
  // "min" caster須嚴格小於每個他人。
  //
  // 無其他存活隊友時(caster是隊伍唯一存活者)一律回傳false(而非真空為真)——刻意選擇, 理由:
  // (a) 純潔之花原文明確要求「且其他友軍在場時」才成立, 若真空為真會與此明文條件矛盾, 本原語
  // 供兩戰法共用, 統一採「無他人可比較時視為條件不成立」使同一原語語意不因掛載戰法而異;
  // (b) 鬼神之女原文雖無此顯式排除句, 但此邊角情形(全隊僅剩caster自己)下語意上「自身武力
  // 高於[空集合]」是否該算真, 原文未明確定義, 保守取false使其落到「反之」分支——該分支的
  // k:"counter" targetSel:"maxForce" 在只剩caster一人的ally池下會合理地選中caster自己,
  // 非死鎖, 已誠實揭露此邊角案例的設計選擇於co_wushuang.json鬼神之女_note。
  function selfAllyRankOk(caster, allies, spec) {
    if (!spec || !caster) return false;
    const stat = spec.stat || "force";
    const rank = spec.rank || "max";
    const val = u => stat === "apt" ? aptPct(u.g, u.ttype) : u.eff(stat);  // 批165: charm併入eff()通用讀法
    const selfV = val(caster);
    const others = (allies || []).filter(a => a && a.alive && a !== caster);
    if (!others.length) return false;
    return rank === "min" ? others.every(a => selfV < val(a)) : others.every(a => selfV > val(a));
  }
  // 批I: scaleCompare —— 施放者vs目標同一屬性「差值」代入縮放曲線, 對稱scaleOf(單方固定
  // 屬性)但讀取雙方差值(神機妙算「並基於雙方智力差額外提高」)。spec: {stat(預設"intel"),
  // div(選填, 預設350)}。diff=0時倍率=1.0(無額外加成)。見 sgz.py scaleCompareOf 同名對稱
  // 函式詳細註解。
  const scaleCompareOf = (caster, target, spec) => {
    if (!spec || !target) return 1;
    const stat = spec.stat || "intel";
    const div = spec.div || 350;
    const cv = caster.eff(stat), tv = target.eff(stat);  // 批165: charm併入eff()通用讀法, 不再特例裸值
    return Math.max(0, 1 + (cv - tv) / div);
  };
  // 批35: capValOf(v, capVal) —— 效果級可選欄位 e.capVal(值上限), 縮放後 clamp。慣例「狀態效果
  // 上限=基礎值×2」(錨點: 機鑑先識 40%→80% cap)不自動套用(每個效果的「基礎值」需自行定義,
  // 無法在此泛化推得), 逐效果顯式標 e.capVal(如機鑑先識 val:0.4 → capVal:0.8)。未標則不 clamp
  // (向後相容既有資料, 只受既有 SCALE_CLAMP/block 0~1 clamp 等既有保護)。
  // 批67: 符號感知(sign-aware)化 —— 原實作只用 Math.min(v,capVal), 隱含假設 v/capVal 恆為
  // 正值(批35當時唯一使用者「block」的 val 恆為 0~1 百分比, min() 已足夠)。摧鋒斷刃「造成
  // 傷害降低(受武力影響)」的 val 為負值(-0.2 基值, 描述的是負向的「降低量」), capVal:0.5 的
  // 語意是「量級(magnitude)上限50%」而非「數值上限0.5」——v 為負時 Math.min(v,capVal) 是
  // no-op(-0.6 已經 < 0.5, 不會被夾住), 需改成依 v 正負分流: v<0 時夾下限 -capVal, v>=0 維持
  // 既有 Math.min 上限。既有全部呼叫點(block, val/capVal 皆恆正)v>=0, 走 Math.min 分支, 結果
  // 與批35原實作逐位元相同, 零回歸。
  const capValOf = (v, capVal) => {
    if (capVal == null) return v;
    return v < 0 ? Math.max(v, -capVal) : Math.min(v, capVal);
  };
  // 批35 B: 「受X影響」狀態值類效果(block 為主, 現行機鑑先識警戒) 的「準備階段鎖定」語意
  // —— 效果的 scale 縮放值(scaleOf 結果)在 prep 階段(第一次掃描到該效果, 不論它本身是否於
  // prep 就實際套用)算定並鎖住, 之後(如 everyRound 補層段延後到第2/3回合才擲骰命中)一律沿用
  // 鎖定值, 不因戰鬥中智力浮動(如中途獲得的 stat buff)重新計算。見 docs/data/
  // calibration_anchors.json → status_scale_375_20260704 laws: 「數值鎖定準備階段: 裝備
  // (出奇馬)在戰法計算前生效算入, 開戰後智力變動不影響」——與 heal 的 healBase 準備階段鎖定
  // 兵力快照同一慣例(第二次獨立確認)。用「效果物件本身」當 Map 鍵(同一效果物件的 prep 掃描與
  // 之後任何回合的重新套用共用同一把鎖, 天然對應同一戰法同一效果段); 只用於帶 e.scale 的
  // block(機鑑先識等狀態值類效果的代表原語), 不擴大到其餘所有 k(amp/mitig/stat 等目前無
  // 對應實測樣本佐證「準備階段鎖定」是否同樣適用, 保守只鎖 block, 見批35 brief B段)。
  function lockedScaleOf(caster, e) {
    if (!e.scale) return 1;
    if (!caster.scaleLock) caster.scaleLock = new Map();
    let v = caster.scaleLock.get(e);
    if (v === undefined) { v = scaleOf(caster, e.scale, e.scaleDiv, e.scaleBase); caster.scaleLock.set(e, v); }
    return v;
  }
  // 批7: 發動率類「受X影響」縮放 —— 獨立常數, 與上面 SCALE(每+350翻倍) 不是同一條曲線。
  // user 實測太平道法(黃巾/張角, docs/data/calibration_anchors.json → rate_scale): 智力484.6
  // 才翻倍(對比 SCALE 只要+350即450), 反解 c=0.002598(6組獨立點一致到小數第6位, 取0.0026)。
  // chargeup 尚無獨立實測, 暫共用同常數(假設同曲線, 待未來樣本校準)。
  const RATE_SCALE_C = 0.0026;                        // 對應除數 1/0.0026≈384.6(太平道法曲線, RATE_SCALE_DEFAULT_DIV 的等價斜率寫法, 兩者數學等價, 保留常數名稱向後相容)
  const RATE_SCALE_DEFAULT_DIV = 1 / RATE_SCALE_C;    // ≈384.6154 —— rateup/chargeup 預設曲線除數(向後相容, 未標 e.scaleDiv 的既有資料沿用此值, 結果與舊版 RATE_SCALE_C 逐位元一致)
  // 批46 A: e.scaleDiv(比照 amp/mitig 的 scaleOf 第三參數慣例) —— 效果級可選欄位, 覆蓋預設除數,
  // 供逐效果標記走哪條「發動機率受X影響」曲線。實測依據: 十二奇策(docs/data/
  // calibration_anchors.json → shierqice_20260707) user七點齊發精確收斂 D=335.1±0.15, 與太平道法
  // 的384.6是兩條不同斜率的獨立曲線(同語意「受智力影響提高發動機率」, 但不同戰法数值出處不同,
  // 比照 SCALE_G 的 375/350 慣例, 不擅自把預設384.6改掉, 只在有明確實測錨點佐證的效果才標
  // scaleDiv:335)。
  // 批59: 第4參數 base(選填, 預設100) —— 雁行陣本文明寫具體公式「(統率+570)/570」, 代入標準
  // 1+(v-100)/div 型無法精確重現(該公式在v=0時應得1.0, 但標準式在div=570時v=0得0.8246,
  // 兩者恆差100/570, 即公式的「基準點」是0而非100), 純代數上等價於把公式改寫成
  // 1+(v-base)/div 且base=0。新增此選填第4參數(預設100, 對所有既有呼叫端=不傳第4引數時
  // 100% 零回歸)僅為了讓雁行陣這類「基準點非100」的既有官方公式可被精確表達, 不改變其餘
  // 曲線族(rateup/chargeup/十二奇策等)的既有行為。
  // 批74: scale==="maxStat" —— 對稱scaleOf()既有maxStat特判分支(動態取施放者當下四維最高
  // 一項), 但這裡是rateScaleOf自己的1+(v-base)/div曲線族, 過去完全不認得此字串。剛柔並濟
  // 「受最高屬性影響」機率段(mitig/amp/immune, 見sgz.py同批rate_scale_of註解)首次需要。
  // 批77: scale==="teamIntelSum"(第5參數teamSum選填) —— 眾志成城「自身每回合有18%→36%機率
  // (受我軍全體智力之和影響)治療...並...造成謀略傷害」, 發動率的縮放依據不是施放者「個人」
  // 屬性(既有全部rateScaleOf呼叫皆是caster.eff(單一屬性)), 而是「整支隊伍3人智力總和」——
  // 過去rateScaleOf完全不支援跨單位聚合縮放, 只能讀caster自己。新增teamSum參數(呼叫端於
  // fight()主迴圈算好alliesOf(u)全隊智力和後傳入, 見fight()對應段sumStatOf()), 傳入時優先
  // 於caster.eff(scale)本身;未傳(其餘既有呼叫端一律不傳第5引數)時fallback caster.eff("intel")
  // (單人近似, 理論上不會被實際觸發, 純防禦)。base用第4參數(眾志成城傳300=3人×100基準,
  // 見rateScaleBase docstring), 使teamSum=300(隊伍3人皆恰為基準值100)時倍率=1.0, 對應本文
  // 36%即為此基準點下的滿級值; div沿用預設RATE_SCALE_DEFAULT_DIV(未獨立測得team曲線, 假設
  // 與個體同斜率的線性疊加——3人各自韋太平道法曲線1+(v_i-100)/384.6相加即等於
  // 1+(Σv_i-300)/384.6, 純代數推導非隨意套用, 但實測樣本仍缺, 標_est見tactics_parsed.json
  // 「眾志成城」_note, 待user樣本校準)。
  const rateScaleOf = (caster, scale, scaleDiv, base, teamSum) => {
    const div = scaleDiv || RATE_SCALE_DEFAULT_DIV;
    const b = base != null ? base : 100;
    if (scale === "maxStat") return 1 + (Math.max(caster.eff("force"), caster.eff("intel"), caster.eff("command"), caster.eff("speed")) - b) / div;
    if (scale === "teamIntelSum") return 1 + ((teamSum != null ? teamSum : caster.eff("intel")) - b) / div;
    // 批115: scale==="intelPlusCharm" —— 對稱maxStat/teamIntelSum既有雙/多屬性複合分支慣例,
    // 離月mitig段「機率(受智力和魅力影響)」首次需要「兩項固定屬性相加」的複合縮放依據(非
    // 「取兩者較高一項」的maxXxx族, 是「兩者相加」)。intel走caster.eff("intel")(戰中可被buff
    // 拉高的即時值), charm走caster.charm(魅力全庫既有慣例是靜態面板值, 見上面charm分支同樣
    // 直讀不經eff()——戰鬥中無魅力buff機制, 兩者結果恆相同, 故是否scaleAtPrep鎖定對charm
    // 分量無影響, 只對intel分量有意義, 見tactics_parsed.json離月mitig效果_note)。呼叫端須另外
    // 傳base(建議200=intel/charm各自100基準之和, 對稱teamIntelSum「N人×100」precedent), 未傳
    // 時仍用預設100(單屬性基準, 對雙屬性複合而言會系統性偏移, 呼叫端不應省略)。曲線斜率沿用
    // 預設RATE_SCALE_DEFAULT_DIV(未獨立測得複合曲線是否同斜率, 見離月mitig效果_note _est標記)。
    if (scale === "intelPlusCharm") return 1 + ((caster.eff("intel") + caster.eff("charm")) - b) / div;
    // 批172: scale==="forcePlusCommand" —— 麾軍結陣「戰鬥前4回合, 自身主動戰法發動率提升
    // ...受武力統率之和影響」, 對稱intelPlusCharm(批115)同款「兩項固定屬性相加」複合縮放
    // (非maxXxx族取較高一項), 只是改成force+command兩維。呼叫端(k==="rateup"分支)須傳
    // e.scaleBase:200(force/command各自100基準之和, 對稱intelPlusCharm「呼叫端須另傳
    // base:200」既有慣例), 未傳時退回預設100會系統性偏移(雙屬性和在基準點應為200而非100)。
    // 曲線斜率沿用預設RATE_SCALE_DEFAULT_DIV(未獨立測得本戰法專屬曲線, _est標記, 見
    // tactics_parsed.json麾軍結陣_note)。
    if (scale === "forcePlusCommand") return 1 + ((caster.eff("force") + caster.eff("command")) - b) / div;
    // 批172: scale==="teamForceCommandSum"(第5參數teamSum選填) —— 麾軍結陣「執行次數受我軍
    // 全體武力與統帥之和影響」, 對稱teamIntelSum(批77)但改為雙屬性(force+command)之和而非
    // 單一屬性, 呼叫端(burstActionFor())算好sumStatOf(allies,"force")+sumStatOf(allies,
    // "command")後以第5參數teamSum傳入。base建議600(3人×200基準, 兩屬性各100×3人, 對稱
    // teamIntelSum「3人×100=300」precedent), 未傳teamSum時fallback caster自己的force+
    // command和(單人近似, 理論上不會被實際觸發, 純防禦, 對稱teamIntelSum同款fallback)。
    // 曲線斜率同上未經實測, 見burstActionFor()呼叫端docstring N執行次數映射式的誠實揭露。
    if (scale === "teamForceCommandSum") return 1 + ((teamSum != null ? teamSum : (caster.eff("force") + caster.eff("command"))) - b) / div;
    // 批165: charm併入通用eff(scale)讀法(見scaleOf同批註解), 移除特例分支。
    return scale ? 1 + (caster.eff(scale) - b) / div : 1;
  };
  // 批113: lockedRateScaleOf —— 對稱既有 lockedScaleOf(批35 B, 鎖「數值縮放」的 scaleOf 結果),
  // 但鎖的是「發動機率縮放」的 rateScaleOf 結果。過去 rateScaleOf 每次呼叫都用 caster 當下即時
  // 屬性重算, 對「指揮戰法, 加多少/多容易觸發在準備階段就定好」語意(權僭九鼎user裁決
  // 2026-07-24)無鎖定機制——見 e.scaleAtPrep 消費端(healedFor() 內對本函式與 lockedScaleOf
  // 的呼叫擇一)。快取鍵沿用同一套「效果物件本身」慣例, 但用獨立的 Map(caster.rateScaleLock,
  // 與 caster.scaleLock 分開儲存, 避免同一個效果物件 e 同時需要「數值縮放」與「機率縮放」兩把鎖
  // 時互相覆寫——block 等既有 lockedScaleOf 呼叫點不消費 rateScale, 兩個 Map 現階段不會有
  // 相同鍵但不同語意值衝突的情形, 純粹是保守分離、語意各自獨立)。
  // 批114(指揮戰法增減益prep鎖定全庫掃蕩): 新增第3/4參數 scaleField/divField(選填,
  // 預設"rateScale"/"rateScaleDiv", 省略時=批113原行為零回歸) —— rateup/chargeup(k=="rateup"/
  // "chargeup")的「數值本身受屬性影響」縮放歷史上借用rateScaleOf曲線但欄位名是e.scale/
  // e.scaleDiv(非e.rateScale/e.rateScaleDiv, 見該k分支rv/cv計算式), 過去lockedRateScaleOf
  // 硬編死讀e.rateScale, 無法供rateup/chargeup的prep鎖定使用。加此參數後呼叫端可
  // lockedRateScaleOf(caster,e,"scale","scaleDiv")借同一把鎖(仍以效果物件e本身+caster當
  // 快取鍵, 同一效果物件只會屬於單一k分支, 不會有「同一e同時需要兩種field組合」的鍵衝突)。
  function lockedRateScaleOf(caster, e, scaleField, divField) {
    const sf = scaleField || "rateScale", df = divField || "rateScaleDiv";
    if (!e[sf]) return 1;
    if (!caster.rateScaleLock) caster.rateScaleLock = new Map();
    let v = caster.rateScaleLock.get(e);
    // 批172: base欄位選取泛化 —— 過去寫死「sf==="rateScale"才讀e.rateScaleBase, 否則一律
    // undefined(視同100)」, 麾軍結陣rateup段用scale:"forcePlusCommand"+e.scaleBase:200(雙
    // 屬性和基準點), 若沿用舊寫死邏輯prep鎖定路徑會讀不到e.scaleBase(非scaleAtPrep的即時
    // 路徑, 呼叫端另傳e.scaleBase, 不受此函式影響; 但scaleAtPrep:true時只走這裡, 若不補上
    // 會使prep鎖定值系統性偏移)。改為依sf動態選欄位名: sf==="rateScale"讀e.rateScaleBase
    // (既有行為零回歸), 其餘(現況即sf==="scale", k==="rateup"/"chargeup"消費端)讀e.scaleBase
    // (新增, 未設定時undefined→rateScaleOf內部視同100, 既有未設scaleBase的rateup/chargeup
    // 資料零回歸)。
    if (v === undefined) { const baseField = sf === "rateScale" ? "rateScaleBase" : "scaleBase"; v = rateScaleOf(caster, e[sf], e[df], e[baseField]); caster.rateScaleLock.set(e, v); }
    return v;
  }
  // 批113: warmPrepScaleLocks —— e.scaleAtPrep(通用旗標, 本批新增)的實際「鎖定時機」實作:
  // 「因為是指揮戰法, 所以加多少/多容易觸發在準備階段就定好」(user裁決2026-07-24)不能只靠
  // lockedScaleOf/lockedRateScaleOf既有的「首次實際觸發時鎖定」語意——反應式效果(如
  // on:"healed")的「首次觸發」時間點是隨戰鬥進程隨機的(取決於何時真的發生一次治療事件),
  // 可能發生在戰鬥中段(此時caster可能已被其他效果buff過), 並不等於「開戰準備階段當下屬性」;
  // 且同一戰法內若有多個各自獨立鎖定的效果段(如權僭九鼎批113前的統率/智力兩效果), 谁先實際
  // 觸發谁就先鎖定, 若两者不同時觸發, 後鎖定者會讀到已被前者的buff墊高的屬性, 兩者鎖定值
  // 不一致(批113 user裁決前的實際bug, 見tactics_parsed.json權僭九鼎_note)。本函式在battle
  // 真正開打前(fight()主迴圈 applyPassives({prep:true}) 完成之後, 亦即全部裝備/兵書/戰法的
  // prep一次性效果皆已套用完畢、回合迴圈尚未開始之時)對每個單位主動「預熱」快取, 確保鎖定值
  // ==開戰準備階段當下屬性, 與該效果實際何時首次觸發、觸發順序皆無關。
  //
  // 批114(指揮戰法增減益prep鎖定全庫掃蕩, user定則2026-07-24「指揮戰法增減益幾乎都是準備
  // 階段」): 掃描範圍由「只掃onHealEffectTacs(on:healed單一事件族)」泛化為「掃該單位
  // 全部type===command戰法的全部效果」——批113原版只覆蓋on:healed這一種反應式,
  // user定則明確是「指揮戰法增減益」全體通用(常駐/everyRound/任何when.on事件族皆算),
  // 若效果帶e.scaleAtPrep就該在prep預熱, 不應只挑on:healed這一種。不再檢查e.when.on
  // 的值(移除舊版「!e.when || e.when.on !== healed」閘門)——常駐效果(無e.when)、
  // everyRound效果、任何on:X反應式效果只要帶e.scaleAtPrep皆一視同仁預熱, 通用不寫死戰法名/
  // 事件名。k===rateup/chargeup分支的「數值受屬性影響」歷史上借用rateScaleOf曲線但
  // 欄位名是e.scale/e.scaleDiv(非e.rateScale, 見該k分支rv/cv消費端), 故對這兩種k改呼叫
  // lockedRateScaleOf(u, e, "scale", "scaleDiv")借同一把rate鎖(而非lockedScaleOf)——
  // 語意與消費端保持一致(該處縮放的是「機率曲線」rateScaleOf, 非「數值曲線」scaleOf, 只是
  // 借用e.scale當欄位名, 見lockedRateScaleOf批114新增參數註解)。其餘k(amp/mitig/stat/
  // critUp/critDmgUp/lifesteal/stealStat/block等既有全部, 見svVal/svMult/svAdd/stealStat/
  // block消費端)e.scale皆走scaleOf曲線, 用lockedScaleOf。e.rateScale(若同時存在, 與e.scale
  // 語意/消費端各自獨立, 見無雙CO批2原註解)一律用lockedRateScaleOf預設欄位。
  function warmPrepScaleLocks(u) {
    for (const t of (u.tactics || [])) {
      if (t.type !== "command") continue;
      for (const e of (t.effects || [])) {
        if (!e.scaleAtPrep) continue;
        if (e.k === "rateup" || e.k === "chargeup") { if (e.scale) lockedRateScaleOf(u, e, "scale", "scaleDiv"); }
        else if (e.scale) lockedScaleOf(u, e);
        if (e.rateScale) lockedRateScaleOf(u, e);
      }
    }
  }
  // 批77: sumStatOf —— 隊伍(存活成員)某屬性加總, 供rateScaleOf的teamIntelSum通道使用(「發動率
  // 受我軍全體智力之和影響」, 眾志成城首例)。只加總存活單位(陣亡武將不再貢獻我軍集體判定,
  // 比照全庫「我軍全體」類效果排除陣亡者的既有慣例——co_wushuang.json「我軍全體智力+18」等
  // stat效果亦只施加於pool.filter(alive)), 沿用既有.eff(stat)取戰鬥內即時屬性(含buff/debuff)。
  const sumStatOf = (units, stat) => units.filter(v => v.alive).reduce((s, v) => s + v.eff(stat), 0);
  // 批18: 傷兵池(治療上限) —— user 遊戲實測: 受到的傷害按「當時回合數」轉化為「可救援(計入
  // 傷兵池, 治療只能回這部分)」vs「不可救援(直接陣亡, 治療無法挽回)」, 轉化率隨回合遞減
  // (見 docs/data/calibration_anchors.json → wounded_pool)。1~3回合90%、4~6回合80%、
  // 7~8回合67.5%(原文65~70%取中值)。準備階段(CUR_R=0)算第1回合檔(尚未進入回合迴圈, 但
  // 兵書/裝備/被動等準備階段效果如 dot/settle 快照造成的傷害仍需計入傷兵池)。
  const WOUNDED_RATES = [0.90, 0.90, 0.90, 0.80, 0.80, 0.80, 0.675, 0.675];  // index 0 = 第1回合
  const woundedRate = r => WOUNDED_RATES[Math.max(0, Math.min(WOUNDED_RATES.length, r || 1) - 1)];
  // 批33: 治療(heal)絕對量公式全局換裝 —— 舊公式 want = coef×SCALE(scale屬性)×caster.troop×0.10
  // 疑似系統性高估(見 engine_limitations.md 第18節: 陷陣營樣本高估1.6~2倍, 且形狀錯誤——
  // 治療量不應隨施放者「當下」兵力增減, 官方戰報顯示同一施放者兵力隨戰鬥推移下降時治療量不變)。
  // 初版曾裁決 want=506×coef×SCALE(不乘兵力), 但 user 補測華佗2(智力228/準備階段兵力9600/
  // 青囊96%→實測755)推翻該版本: 506那組樣本(青囊96%/智力284→742)恰好是施放者準備階段兵力
  // ~8433的巧合摺疊(506≈0.06×8433), 換一個準備兵力不同(9600)的樣本立刻對不上(506版預測
  // 663, 誤差14%; 而"×準備階段兵力"版預測755.2, 誤差0.03%)。
  // 最終公式(docs/data/calibration_anchors.json → heal_formula_resolved_20260704, 後續更新):
  //   want = coef(治療率) × HEAL_TROOP_C(0.06) × 施放者準備階段鎖定兵力 × SCALE(scale屬性,預設intel)
  // 「準備階段鎖定」語意: 指揮/兵種/兵書/被動類 heal(常駐急救型)的治療量以「開戰準備階段的
  // 兵力」定格(華佗1當下兵力8611~8781持續變動但治療恆742, 非隨當下兵力浮動), 故用
  // caster.healBase(prep時存的 troop×HEAL_TROOP_C 快照, 見 Unit 建構)而非 caster.troop×常數。
  // active主動直療型(如刮骨療毒, 施放當下即時觸發的治療, 非受傷反應式)用施放當下即時兵力
  // (caster.troop)。刮骨樣本初次核對曾疑似-11%偏差(疑主動型基底常數有異), 後證實該樣本
  // 傷兵池已耗盡、觀測值為封頂後殘值(非公式未封頂前的真實want), 與公式無關——主動直療型與
  // 反應式急救型共用同一套公式(HEAL_TROOP_C), 不分型態另設基底常數, 僅兵力取值時點不同。
  // 驗證樣本: 陷陣營60%/智力379.02/準備兵力8439→546(反解值, 弱錨點); 青囊96%/智力228/
  // 準備兵力9600→755(強錨點, user新補測, 0.03%誤差)。
  // 補充參考樣本(第三批戰報, 未落地到具體戰法資料——「離月」在本庫查無此戰法, 疑user口誤/
  // 待查證, 暫不修改任何tactics資料, 僅記錄公式驗證結果供未來核對): 直療68%/貂蟬智力397/
  // 開場兵力8580→曹操622×2+陸遜627, v2公式(want=0.68×0.06×8580×SCALE(397))預測647.1,
  // 殘差約-3%~-4%(可能戰內智力浮動), 在既有容忍帶內, 不阻塞, 亦不改動公式常數。
  const HEAL_TROOP_C = 0.06;
  const COUNTER = { "騎": "盾", "盾": "弓", "弓": "槍", "槍": "騎" };

  // 批(狀態疊加語意對齊, 2026-07-12): NAMED_STATUS —— 具名狀態註冊表(雙引擎共用慣例, 對稱
  // sgz.py 同名常數逐字對稱; lint_tactics.py 另維護精簡對照副本供 R36 核對, 三份需同步維護,
  // 本庫無跨語言共用機制, 依現行「對稱」手動雙寫慣例)。user權威規則(見
  // docs/data/calibration_anchors.json → status_stacking_rule_20260711/status_stacking_
  // detail_20260712/control_status_rule_20260712): 具名狀態現分五類(狀態疊加精修批新增後
  // 三類):
  //   "unique"(唯一/覆蓋): 同單位全場只存在一個實例, 再施加同名狀態覆蓋舊的(刷新, 保留最新
  //     來源/數值), 不會因多來源疊加而雙倍觸發機率/雙倍生效(如休整)。
  //   "multi"(可共存): 多個來源各自獨立存在、全部生效(如反擊/攻心/倒戈, 各來源獨立判定/
  //     結算/到期, 不互相覆蓋)。
  //   "overwrite_fallback"(覆蓋+到期回退): 同單位可能有多個來源, 目前生效者=最新(優先序
  //     最高)且仍在自己duration窗內者; 該來源到期後回退成次新仍在窗內者的值, 全部到期才
  //     消失(如急救)。
  //   "accumulate"(累積): 新施加的次數/層數直接加總到現有(如警戒)。
  //   "conditional"(條件式): 依持有者當下是否處於某輔助狀態, 在不同疊加行為間切換(如
  //     抵禦: 預設「有剩餘不補不刷」, 持有者處於「嚴密」時例外改累積)。
  //   "unique_strongest"(唯一+同等或更強擋新): 同單位全場只存在一個實例, 但只有「嚴格更
  //     強」(以dur近似強度)的新施加才覆蓋, 同等或更弱的新施加完全失效, 是既有偽報
  //     (fakeReport)same-or-stronger規則的推廣(如繳械/計窮/震懾/混亂/先攻/遇襲/洞察/嘲諷)。
  // 本批("狀態疊加精修"批, 2026-07-12)落地: 灼燒/中毒/潰逃/水攻/沙暴/叛逃(DoT家族, 改
  // refresh/唯一)、警戒(accumulate)、抵禦(conditional, 嚴密偵測+「有剩餘不補不刷」)、急救
  // (unique→overwrite_fallback細化)、攻心/倒戈(multi語意不變, 但底層改真正多實例清單取代
  // addbonus加總標量)、繳械/計窮/震懾/混亂/先攻/遇襲/洞察/嘲諷(pending→unique_strongest)。
  // 虛弱(clamp效果, 分析後判定現行push_add/amp機制OBSERVATIONALLY等價於unique_strongest,
  // 未改動底層機制)。其餘user仍未裁決的具名狀態(現無)mode維持"pending"(維持現行行為不變,
  // 純粹記錄以供未來裁決/lint參照, R36對pending狀態不作結構核對, 不阻塞現行行為)。
  const NAMED_STATUS = {
    // ---- 已確認 overwrite_fallback(覆蓋+到期回退) ----
    "急救": {
      mode: "overwrite_fallback",
      engine: "reactive heal(k===\"heal\", when.on:attacked/damaged); 見 Unit 建構子 "
             + "this._healCandidates 蒐集(依戰法→兵書→裝備優先序) + suppressedNamedStatus"
             + "(getter, 每次存取依當下ownRound動態算出目前生效者) + onHitFor() 消費端檢查"
             + "該集合放行/跳過",
      note: "陷陣營/青囊書(長健)/三軍之眾/草船借箭/雲聚影從/擊其惰歸/蕙質蘭心/援救等皆授予"
           + "急救; 多來源同時存在時, 目前生效者=優先序最高(裝備>兵書>戰法, 同類別內取後"
           + "蒐集者)且仍在自己when回合窗內(roundOk)的那個; 若最高優先者的窗已過而次高優先"
           + "者仍在窗內, 回退成次高優先者(見status_stacking_detail_20260712範例: 陷陣營+"
           + "草船借箭)。tie-break優先序本身為本次實作的顯式假設, 供未來覆核",
    },
    // ---- 已確認 unique(覆蓋, 同單位唯一實例, 覆蓋後舊來源徹底消失不回退) ----
    "休整": {
      mode: "unique",
      engine: "regen(k===\"regen\", this.regens list, 以 upsertNamedStatus 鍵=\"休整\" 去重,"
             + "全場至多1筆, 同名再施加覆蓋刷新)",
      note: "乘敵不虞為現行唯一 k===\"regen\" 實例。已知殘留缺口: 部分戰法(如金丹秘術)改用"
             + "k===\"heal\" + when.from/until(非 when.on 反應式)表達同類「每回合恢復」語意, "
             + "該通路現行仍逐回合獨立重擲/未納入本次去重範圍。狀態疊加精修批: user規則明確"
             + "要求急救改overwrite_fallback(見上), 並提及「休整同理若有多來源, 不確定比照"
             + "急救+標記」——本批保守不動休整現行的單槽覆蓋(無回退)實作(user自陳不確定,"
             + "依「無法判斷時保守維持既有行為」原則不擅自比照擴大, 標記待user後續裁決)",
    },
    // ---- 已確認 multi(可共存, 多實例並存) ----
    "反擊": {
      mode: "multi",
      engine: "counter(k===\"counter\", this.counters list, 以 upsertNamedStatus 鍵="
             + "[\"反擊\", e] 去重: 同一來源重複施加只刷新自己那筆, 不同來源各自獨立並存)",
      note: "hit() 逐一走訪 counters 清單每個實例, 各自獨立擲 prob/結算傷害, 互不影響",
    },
    "攻心": {
      mode: "multi",
      engine: "lifesteal(k===\"lifesteal\", this.lifesteals list, 以 upsertNamedStatus 鍵="
             + "[\"攻心倒戈\", e] 去重: 同一來源重複施加只刷新自己那筆, 不同來源各自獨立"
             + "並存, hit() 逐筆結算加總回復量)",
      note: "狀態疊加精修批(user追加規則, coordinator訊息): 前批(623afc4)用 "
           + "addbonus(\"lifesteal\") 把多個來源加總成單一標量, 總量雖數學正確(對val線性"
           + "可加)但遺失個別來源獨立到期追蹤與戰報歸因能力, user糾正改真正多實例清單"
           + "(比照反擊 this.counters 做法), 見 hit() 對應段落與 pushLifesteal()",
    },
    "倒戈": {
      mode: "multi",
      engine: "同攻心, lifesteal(this.lifesteals list, 見上)",
      note: "同上。批100補充(user裁決2026-07-22, 見calibration_anchors.json "
           + "status_stacking_lifesteal_same_tactic_20260722): multi(可共存)描述的是"
           + "『跨戰法』多實例並存, 同一戰法內部的倒戈不會疊加——去重鍵[\"攻心倒戈\", e]是"
           + "效果物件本身參考, 若同一戰法的資料層誤建多個各自不同val的lifesteal effect物件"
           + "(如酒池肉林批M曾建R1..R8共8段), 引擎會將它們視為8個互不相干的來源全部並存加總, "
           + "這不是引擎bug而是資料層必須遵守『同戰法只建一個lifesteal物件』的紀律, 見酒池肉林"
           + "批100修法(收斂為單一effect)。",
    },
    // ---- 已確認 accumulate(累積, 新施加次數加總到現有) ----
    "警戒": {
      mode: "accumulate",
      engine: "block(次數型格擋, this.block list, val<1.0/val>=0.999為分界, 見pushBlock()"
             + "──同源同值合併次數, 不同來源/不同值各自成一筆, 消耗時皆先進先出逐筆扣減,"
             + "總可用次數=全部筆數總和, 即「累積」的可觀察結果)",
      note: "與抵禦同族(counted-charge家族), 但疊加規則不同(抵禦預設「有剩餘不補不刷」,"
           + "見下)。user規則: 新施加的次數加總到現有(如折衝施加2次→現有+2)",
    },
    // ---- 已確認 conditional(依當下是否處於「嚴密」在不同疊加行為間切換) ----
    "抵禦": {
      mode: "conditional",
      engine: "同警戒, block(val>=1.0全擋), 見pushBlock(): 預設(非嚴密)「有剩餘不補不刷,"
             + "歸零才套用新來源」(existingN=同dmgType既有次數總和, >0時新施加整個忽略,"
             + "===0才push); 持有者處於「嚴密」(this.rigorous>0, 赴湯蹈火施加)時例外改累積"
             + "(同警戒的同源合併/不同源並存邏輯)",
      note: "user規則(2026-07-12追加修正, 更正本批較早版本誤植的「取代成最新值」寫法):"
           + "抵禦=有剩餘次數時新施加不補不刷(如身上1次, 折衝禦侮再給2次仍維持1次不變);"
           + "只有現有次數歸零才套用新來源的次數。例外: 持有者處於「嚴密」狀態(赴湯蹈火"
           + "戰法施加)時→改累積(add疊加)",
    },
    // ---- 已確認 unique_strongest(唯一+同等或更強擋新, 偽報same-or-stronger規則的推廣) ----
    "計窮": {
      mode: "unique_strongest",
      engine: "this.silence(單一剩餘回合數欄位), applyControlDur() 統一處理: 新dur須嚴格"
             + "大於現有值才覆蓋+觸發fireControlled反彈廣播, 同等或更弱完全失效(不覆蓋/不"
             + "疊加/不延長/不重新廣播)",
      note: "user規則(control_status_rule_20260712): 控制類「不動作」狀態(繳械/計窮/震懾/"
           + "混亂)= 唯一+「同等或更強擋新」, 是既有偽報(fakeReport)same-or-stronger規則的"
           + "推廣, 以dur近似強度。不含監統震軍機變「繳械狀態增加1回合」的extendDur延長機制"
           + "(需新原語, 待後批)",
    },
    "繳械": { mode: "unique_strongest", engine: "this.disarm(同計窮, 單一欄位), applyControlDur() 同上", note: "同計窮" },
    "震懾": { mode: "unique_strongest", engine: "this.stun(同計窮, 單一欄位), applyControlDur() 同上", note: "同計窮" },
    "混亂": { mode: "unique_strongest", engine: "this.chaos(同計窮, 單一欄位), applyControlDur() 同上", note: "同計窮" },
    // ---- 追加規則(coordinator訊息, 2026-07-12): 先攻/遇襲/洞察/嘲諷/虛弱 比照控制類同套
    // unique_strongest規則, 由pending轉正 ----
    "先攻": {
      mode: "unique_strongest",
      engine: "this.first(單一剩餘回合數欄位), 改用 applyControlDur() 統一處理(fireControlled"
             + "對 kind===\"first\" 本就no-op不廣播, 只借用其「新dur須嚴格大於現有值才覆蓋」"
             + "判斷, 不影響其餘語意)",
      note: "user規則(2026-07-12追加): 先攻/遇襲/洞察/嘲諷/虛弱與繳械/計窮/震懾/混亂同規則"
           + "(唯一+同等或更強擋新), 由pending轉正",
    },
    "遇襲": {
      mode: "unique_strongest",
      engine: "this.ambush(同first, 單一欄位), applyControlDur() 同上(insight/immuneTo免疫"
             + "邏輯不變, 只有通過免疫檢查後才進入同等或更強比較)",
      note: "同先攻",
    },
    "洞察": {
      mode: "unique_strongest",
      engine: "this.insight(單一剩餘回合數欄位, 免控buff), applyControlDur() 同上——「施加時"
             + "同時解除既有控制」這個副作用現在也隨主判斷gate: 只有本次insight施加確實通過"
             + "『同等或更強』檢查才觸發解除控制, 較弱的insight施加完全跳過(不解控、不覆蓋)",
      note: "同先攻",
    },
    "嘲諷": {
      mode: "unique_strongest",
      engine: "this.tauntBy/this.tauntDur(單一欄位組) —— 新dur須嚴格大於現有tauntDur才會"
             + "同時更新tauntBy(改指向新施加者)與tauntDur, 否則兩者皆維持原值(tauntBy不因"
             + "較弱的新嘲諷施加而變更目標)",
      note: "同先攻",
    },
    "虛弱": {
      mode: "unique_strongest",
      engine: "amp(val:-1.0, 走 this.adds 清單, 現行多來源仍走pushAdd既有(kind,src)去重/"
             + "共存機制, 本批未改動底層amp/adds通道)",
      note: "user規則要求虛弱比照unique_strongest, 但虛弱是「總amp<=-1即封頂全歸零」的clamp"
           + "效果(非線性可加): 分析後確認「多來源共存加總」與「唯一+同等或更強覆蓋」在此"
           + "clamp語意下OBSERVATIONALLY等價(weak的持續時間=所有已施加來源中最晚到期者,"
           + "兩種實作方式算出的『weak還剩幾回合』結果相同)——本批因此未改動pushAdd/amp底層"
           + "機制, 只重新歸類mode為unique_strongest並記錄此判斷供覆核",
    },
    // ---- 已確認 refresh(刷新覆蓋, 唯一/非共存) ----
    "灼燒": {
      mode: "refresh",
      engine: "dot(this.dots list, 以狀態名(dots[3], 解析不到時退而用來源戰法名)為鍵, 見"
             + "k===\"dot\"分支: 同鍵新施加時整筆取代舊的(用最新coef/dur/來源), 不同鍵各自"
             + "並存; resolveDotName/countNamedStatuses 依名稱分組計數, 供dmgFromStatus等"
             + "橫切效果讀取)",
      note: "DoT家族(灼燒/水攻/中毒/潰逃/沙暴/叛逃共6種具名狀態, 見dmgFromStatus清單)之一。"
           + "user規則: 同名DoT新施加時覆蓋舊的, 不並存多個(前批this.dots.push不去重, 把DoT"
           + "當共存清單是錯的, 已改refresh)",
    },
    "中毒": { mode: "refresh", engine: "同灼燒, dot(DoT家族之一)", note: "同上" },
    "潰逃": {
      mode: "refresh",
      engine: "同灼燒, dot(DoT家族之一, 見 dmgFromStatus 清單/左右開弓「若目標為騎兵則額外"
             + "造成潰逃狀態」)",
      note: "同上; 附帶記錄DoT家族另兩員(水攻/沙暴)+叛逃, 同規則(refresh)",
    },
  };

  const APT_PCT = { S: 1.20, A: 1.00, B: 0.85, C: 0.70, D: 0.55 };
  // 批175(屬性計算公式對帳, user YouTube視頻轉錄): 仙人tag特例——適性B/C係數高於一般武將
  // (B=115%/C=100%, 取代一般85%/70%; S/A/D未提及維持通用APT_PCT不變)。左慈/于吉/華佗
  // (g.tags包含"仙", 批169已入庫)三將受益。
  const APT_RANK = { S: 4, A: 3, B: 2, C: 1, D: 0 };
  const TROOPS = ["騎", "盾", "弓", "槍", "器"];
  // 批36: 兵種營建築(Lv0~10) —— 錨點 docs/data/calibration_anchors.json → troop_camp「三合一」:
  // (1) 每級一項兵種專屬效果(見批138) (2) Lv10附贈對應兵種戰法(attach邏輯, 見下方
  // CAMP_TROOP_TACTIC/Unit建構式)。
  //
  // 批138(user權威說明2026-07-29, 逐字): 「盾10級-2.5%每級0.25%減傷 10級額外多第五回合恢復
  // 我方群體(2人)一定兵力 / 騎10級移動速度不影響戰鬥 10級額外戰鬥首回合速度+20(準備階段戰法
  // 區) / 槍10級+2.5%每級0.25%傷害 10級額外多第三回合我軍單體獲得破陣一回合 / 弓10級+10全
  // 屬性(素質) 10級額外多駐守時首回合我軍全體對敵方額外傷害1~2次(傷害很低100~200)」——取代
  // 批36「全兵種套用同一支+0.25%造成傷害amp」的錯誤假設(當時只查證到槍兵營一種, 誤以為四兵種
  // 通用, 該常數原名CAMP_DMG_PER_LV, 本批拆分/更名為下方CAMP_PCT_PER_LV)。逐兵種核對結果:
  //   盾: 受到傷害-0.25%/級(mitig, 非amp)——舊實作方向錯誤, 給盾兵隊「+2.5%造成傷害」而非
  //       正確的「-2.5%受到傷害」(舊trace橫幅印「+2.50%盾兵傷害」, 攻防方向與user描述相反)。
  //       此問題批137已發現但未裁決方向(見calibration_anchors.json open_questions.
  //       camp_dmg_direction_question), 本批user一次性給出四兵種權威分流說明一併解決。
  //   槍: 造成傷害+0.25%/級(amp)——與舊實作行為一致, 四兵種中唯一維持不變者。
  //   弓: 全屬性(武智統速)+1/級(Lv10=+10)——與舊有全域CAMP=4常數衝突, 見下方CAMP_STAT_PER_LV
  //       批注的釐清結論。
  //   騎: 戰鬥中無效果(移動速度屬大地圖機制, 不影響戰鬥數值)——舊實作誤把騎兵也套用
  //       +0.25%/級造成傷害amp, 本批移除。
  //   器: 維持無戰鬥效果不變(負重純大地圖, 見CAMP_TROOP_TACTIC器→null; 舊實作誤套用amp,
  //       本批一併移除——器械本就不參與常規對戰模擬, 此變更對實際模擬結果零影響, 純粹是
  //       為了讓「僅槍/盾/弓三兵種各自有明確效果, 其餘一律無效果」語意收斂一致)。
  //
  // CAMP_PCT_PER_LV: 盾(mitig)/槍(amp)共用幅度, 每級0.25%(campLv=0時任一兵種皆不套用, 與
  // 批36既有campLv門檻語意一致)。
  const CAMP_PCT_PER_LV = 0.0025;
  // CAMP_STAT_PER_LV: 弓專用, 每級全屬性(武智統速)+1(Lv10=+10), 直接取代舊有全域CAMP=4常數
  // (定義於docs/engine.js檔頭, 批4+5引入——早於campLv機制存在, 該常數當時是「全兵種全域無條件
  // 套用+4」, 依據單一戰報截圖「弓兵營全屬性提升了4」, 但截圖未記錄當時的兵種營等級, 直到批36
  // (晚了31個批次)才出現campLv概念, 舊CAMP=4從未真正與campLv整合, 是遺留自campLv機制存在前
  // 年代的技術債)。新資訊明確給出「Lv10=+10」精確邊界值(=每級+1), 舊+4缺乏等級脈絡(很可能
  // 是當時未滿級的樣本, 或早期粗略估計), 予以取代, 且比照盾/槍同款「僅限對應兵種+campLv>0
  // 才套用」的語意(舊CAMP=4連campLv=0/任何兵種都無條件套用, 與campLv機制的等級門檻精神
  // 相悖)。詳見docs/data/calibration_anchors.json troop_camp._resolved_batch138。
  const CAMP_STAT_PER_LV = 1;
  // 兵種(隊伍) → 該兵種營Lv10附贈戰法名稱(見 tactics_parsed.json cat/src:"BUILDING" 五筆)。
  // 器械營「負重」無戰鬥內效果(type:"none", 已被 buildPool 的 t.type!=="none" 過濾, 不進
  // TACTICS 表), 故器械不掛(對稱書寫仍列出, 值為 null, 供 attach 邏輯統一走同一張表)。批138:
  // 逐一核對user今日權威描述與現行四筆本文/實作(破軍/守禦/齊射/疾馳), 結論全數吻合, 無需修正
  // ——槍「第三回合我軍單體獲得破陣一回合」=破軍(when.rounds:[3], pierce dur:1, who:self)/
  // 盾「第五回合恢復我方群體(2人)兵力」=守禦(when.rounds:[5], heal n:2, who:ally)/騎「戰鬥
  // 首回合速度+20」=疾馳(when.rounds:[1], stat speed add:20)/弓「駐守時首回合全體對敵方額外
  // 傷害1~2次(100~200低傷)」=齊射(when.rounds:[1], n:1/nMax:2, coef:0.3——實測傷害量落於
  // 100~200區間, 見sgz.py demo()批138新增斷言驗證; 「駐守限定」條件既有_todo已知未實作,
  // 非本批範圍)。
  const CAMP_TROOP_TACTIC = { "槍": "破軍", "盾": "守禦", "弓": "齊射", "騎": "疾馳", "器": null };
  let BINGSHU = {}, MAIN_BY_CAT = {}, SUB_BY_CAT = {};  // 兵書: 名稱→效果; 類別→主/副兵書們
  let TACTICS = {};                                 // 名稱→戰法(供傳承查詢)
  let BONDS = [], EQUIPS = {};                       // 緣分(隊伍級) / 裝備(自身)
  let SEASON_MODS = {};                              // 賽季修正 {id:[mod]}
  let TRACE = null, CUR_R = 0;                        // 推演日誌: TRACE=陣列時記錄事件; CUR_R=當前回合(0=準備)
  // 遊戲式戰報批: CUR_PHASE("broadcast"相一全局/"action"相二逐單位行動輪) + CUR_ACTOR(當前
  // 行動單位名, broadcast時為null) —— 於 fight() 主迴圈固定幾個切點更新(回合頂端廣播段/
  // 每單位輪到行動時), 之後(含巢狀反應式onHit/dealtDamage/activeFired觸發)所有 lg() 呼叫
  // 皆自動歸屬當下的 phase/actor, 不需逐一修改~150處既有呼叫點(JS單執行緒同步呼叫, 巢狀
  // 觸發仍在同一單位的行動輪內完成, 歸屬天然正確)。
  let CUR_PHASE = "broadcast", CUR_ACTOR = null;
  // 批52i: fight 期回呼(proxyNormal 代打完整普攻含突擊)
  let _FIGHT_CTX = { onHit: null, onDeal: null, alliesOf: null, foesOf: null, activeFired: null };
  // 批61: setFightCtxForTest —— 純測試用途, 對稱sgz.py測試腳本直接對_FIGHT_CTX(該檔為模組層級
  // 可變dict, 天然可由外部逐key賦值, 見roll_ctrl_immune_gate/apply_team_split等測試前置)逐key
  // 賦值的既有慣例。engine.js的_FIGHT_CTX是模組內閉包變數(非export物件, 外部無法直接觸及),
  // 且fight()內部是整個重新賦值(`_FIGHT_CTX = {...}`)而非逐key mutate, 若直接export
  // _FIGHT_CTX參照, 測試腳本拿到的只是模組載入當下那個{onHit:null,...}初始物件的一次性快照,
  // 之後fight()重新賦值不會反映到測試腳本手上的舊參照。本函式改用Object.assign原地mutate
  // (不改動fight()內既有的整體賦值寫法, 純粹新增這個輔助函式, 對fight()呼叫路徑零影響),
  // 讓測試腳本呼叫SGZ.setFightCtxForTest({alliesOf:...})時能穩定影響同一個物件, 供
  // applyTeamSplit()等依賴_FIGHT_CTX.alliesOf的機制在fight()語境之外也能被直接測試(對稱
  // sgz.py parity測試腳本手法)。
  function setFightCtxForTest(overrides) { Object.assign(_FIGHT_CTX, overrides); }
  // 遊戲式戰報批: 依文字內容粗分 etype(供UI分類/顯示, 不影響任何戰鬥邏輯/不改既有文字),
  // 讓既有呼叫點免逐一手動標記; src(來源戰法/特技名)/status(狀態關鍵字)為best-effort擷取,
  // 個別呼叫點若有更精確資訊可用第二參數meta覆蓋(見下方lg定義, Object.assign meta在後)。
  const STATUS_KEYWORDS = ["震懾", "計窮", "繳械", "混亂", "遇襲", "虎嗔", "偽報", "捕獲", "嘲諷", "洞察"];
  function classifyLogText(t) {
    let src = null;
    let m = t.match(/戰法【([^】]+)】/);
    if (m) src = m[1];
    else if ((m = t.match(/〔特技·([^〕]+)〕/))) src = m[1];
    let etype = null;
    if (/開始行動/.test(t)) etype = "start";
    else if (/發動戰法|戰法【[^】]+】(?:（|效果|急救效果)|〔兵書〕(?:（|$)|〔裝備〕|〔特技·|〔緣分〕|〔(?:被動|陣法|兵種|指揮)〕|效果段生效|進入預備/.test(t)) etype = "tactic";
    else if (/普通攻擊|陷入繳械，無法普通攻擊/.test(t)) etype = "attack";
    else if (/損兵|規避了攻擊|會心|奇謀觸發|反擊|代[承打]|護盾吸收|抵禦生效|警戒生效|傷害延後|傷害降低|傷害提升|獲得破陣|受傷回饋/.test(t)) etype = "attack";
    else if (/狀態過期|狀態解除|效果結束/.test(t)) etype = "expire";
    else if (/受到【.+】傷害|延後傷害分期結算|猛毒|虎嗔結算|疊[層滿]/.test(t)) etype = "dot";
    else if (/治療|回復|回饋|偷取|倒戈回復|執行來自/.test(t)) etype = "heal";
    else if (/陷入|免疫|驅散|身上已存在同等或更強|控制免疫|被控制/.test(t)) etype = "status";
    let status = null;
    const hit = STATUS_KEYWORDS.find(k => t.includes(k));
    if (hit) status = hit;
    return { etype, src, status };
  }
  const lg = (t, meta) => { if (TRACE) TRACE.push(Object.assign({ r: CUR_R, phase: CUR_PHASE, actor: CUR_ACTOR }, classifyLogText(t), { t }, meta)); };
  function seasonModsFor(POOL, g, idx, team, scenario) {
    const out = { aptAdd: 0, aptS: false, flat: 0, mult: 1.0 };
    for (const m of (scenario ? (SEASON_MODS[scenario] || []) : [])) {
      if (m.type === "faction_scale") {
        const facs = team.map(n => POOL[n].faction);
        const top = Math.max(0, ...[...new Set(facs)].map(f => facs.filter(x => x === f).length));
        if (top >= (m.partialThreshold ?? 2)) out.mult *= 1 + (top >= team.length ? (m.fullBonus ?? 0.1) : (m.partialBonus ?? 0.07));
      } else if (m.type === "apt_add" && g.gender === m.gender) out.aptAdd += m.value ?? 0.15;
      else if (m.type === "apt_override" && idx < (m.maxSlots ?? 2)) out.aptS = true;
      else if (m.type === "stat_flat") out.flat += m.all ?? 0;
    }
    return out;
  }
  const rnd = () => Math.random();

  const moraleMult = m => 0.007 * Math.min(m, 100) + 0.30;  // 士氣上限100(戰報: 士氣110.4傷害不變, 超過100按100算)
  function counterMult(a, b) {
    if (a === "器" || b === "器") return b === "器" ? 1.15 : 0.85;
    if (COUNTER[a] === b) return 1.15;
    if (COUNTER[b] === a) return 0.85;
    return 1.0;
  }
  const APT_PCT_XIAN = { B: 1.15, C: 1.00 };            // 批175: 仙人tag特例覆寫表(僅B/C, 見上方APT_PCT批注)
  const aptPct = (g, troop) => {
    const letter = g.apt[troop];
    if (g.tags && g.tags.includes("仙") && APT_PCT_XIAN[letter] != null) return APT_PCT_XIAN[letter];
    return APT_PCT[letter] ?? 0.85;
  };
  function bestTroop(apt) {
    let best = "騎", r = -1;
    for (const t of TROOPS) { const rr = APT_RANK[apt[t]] ?? -1; if (rr > r) { r = rr; best = t; } }
    return best;
  }
  function teamTroop(POOL, team) {                 // 一隊的建議兵種: 三人對該兵種適性總和最高
    let best = "騎", bs = -1;
    for (const t of TROOPS) {
      const s = Math.round(team.reduce((a, n) => a + aptPct(POOL[n], t), 0) * 1e4) / 1e4; // 抹平浮點誤差, 平手時與 sgz.py 同取先序
      if (s > bs) { bs = s; best = t; }
    }
    return best;
  }

  function defaultBingshu(g) {                       // 預設主兵書: 首個可用類別的主兵書
    for (const c of (g.bingshuCats || [])) if (MAIN_BY_CAT[c]) return MAIN_BY_CAT[c][0];
    return null;
  }

  // 批57(user裁決2026-07-13): 緣分不分 CO/SP 開頭 —— 呂玲綺/SP呂玲綺/CO呂玲綺 視為同一人。
  // 比對時雙方(隊伍名/緣分成員名)一律剝前綴取 base 名, 且以「不同 base 人數」計數(緣分成員表
  // 同列 曹丕+CO曹丕 只算一個人頭, 對齊遊戲「湊齊 N 位不同武將」語意)。
  const bondBase = n => String(n || "").replace(/^(SP|CO)\s*/, "");
  function activeBonds(team) {                       // 隊伍湊齊 triggerCount 人即觸發
    const bases = new Set(team.map(bondBase));
    return BONDS.filter(b => new Set((b.generals || []).map(bondBase).filter(n => bases.has(n))).size >= (b.triggerCount || 99));
  }

  function buildPool(generals, tactics, bingshu, bonds, equips, seasonMods) {
    SEASON_MODS = seasonMods || {};
    const TAC = {};
    for (const t of tactics) if (t.type !== "none") TAC[t.nameZh] = t;
    TACTICS = TAC;
    // 批10: 資料衛生防禦 —— 載入時掃描 |amp.val| > 3 的極端值並印警告(不擋), 供資料層儘早
    // 發現如「coef 誤重複灌入 amp.val」這類系統性錯誤(見批10 corrections 仲裁)。只警告,
    // 不修改資料本身(修正應在 tactics_parsed.json/corrections 層完成)。
    for (const t of tactics) {
      for (const e of (t.effects || [])) {
        if (e.k === "amp" && typeof e.val === "number" && Math.abs(e.val) > 3) {
          console.warn(`[tactics data] ${t.nameZh || "?"}: amp.val=${e.val} 超過 |3| 常見範圍, 疑似資料異常(如 coef 誤灌入 amp.val)`);
        }
      }
    }
    BINGSHU = {}; MAIN_BY_CAT = {}; SUB_BY_CAT = {}; BONDS = bonds || []; EQUIPS = {};
    for (const b of (bingshu || [])) {
      const key = b.category + "·" + b.name;        // 複合鍵(同名跨類別不撞)
      BINGSHU[key] = b;
      const m = b.type === "主兵書" ? MAIN_BY_CAT : SUB_BY_CAT;
      (m[b.category] = m[b.category] || []).push(key);
    }
    for (const e of (equips || [])) {
      EQUIPS[e.type + "·" + e.name] = e;             // 複合鍵(同名跨欄位不撞, 同兵書precedent)
      if (!(e.name in EQUIPS)) EQUIPS[e.name] = e;    // 純名稱 fallback(向後相容; 同名跨type時保留先出現者, 呼叫端應改用複合鍵)
    }
    const POOL = {};
    for (const raw of generals) {
      if (!raw.stats) continue;
      const st = raw.stats;
      POOL[raw.name] = {
        name: raw.name, faction: raw.faction || "?", stars: raw.stars,
        apt: raw.affinity || {}, bingshuCats: raw.availableBingshu || [],
        bingshuOptions: raw.bingshuOptions || null,
        gender: raw.gender, growth: raw.growthStats || null,
        base: { force: st["武力"] ?? 80, intel: st["智力"] ?? 80, command: st["統率"] ?? 90, speed: st["速度"] ?? 70 },
        charm: st["魅力"] ?? 60,                    // 魅力: 只供 scale:"charm" 查表, 不進戰鬥四維 eff()
        cost: raw.cost ?? 0,                        // 無雙CO批2: cost值——source JSON(generals.json/
        // co_wushuang.json)既有欄位, 過去buildPool()從未取用(戰鬥引擎無讀取需求), 純潔之花
        // (CO小喬)「我軍cost值最高的武將」targetSel:maxCost 首次需要此欄位, 現補上透傳。
        // 批170(種族標籤引擎接線): tags(選填, 字串陣列, 如["蠻"]/["黃"]/["仙"])——批169已在
        // generals.json兩檔落地種族標籤欄位(蠻族6筆/黃巾3筆/仙人3筆, 見scratchpad/
        // _recheck_user_rulings.md 2026-08-06裁決), 過去buildPool()從未取用(該欄位直到本批
        // 才有消費端需求)。缺欄位時 raw.tags undefined, ?? [] 保底空陣列, 使u.g.tags.includes()
        // 系列讀法對全庫其餘190筆無tags的武將零回歸(恆回傳false, 等同「無此標籤」)。
        tags: raw.tags || [],
        tacticName: raw.tactic || "—", tactic: raw.tactic ? (TAC[raw.tactic] || null) : null,
      };
    }
    return { POOL, TAC };
  }

  // 批24 D1: teamGate(隊伍構成前提) —— 判斷隊伍陣營組成是否符合戰法宣告的前提。
  // "allDiff": 三名武將陣營兩兩不同(潛龍陣「我軍三名武將陣營均不相同時」); "allSame":
  // 三名武將陣營皆相同(供未來同類戰法使用, 目前全庫無此案例但一併支援對稱語意)。
  // factions 為隊伍全體(含自己)的陣營陣列, 已在 fight() 建構 Unit 前準備好傳入。
  // 批76: gate.apt(可選, 對稱既有gate.factions) —— 「三名武將兵種適性均不相同」(武鋒陣)
  // 前提判斷。apts 為隊伍全體對「本隊共用兵種」各自的適性等級陣列(S/A/B/C/D, 見 fight()
  // 建構 Unit 前準備好傳入, 對稱既有factions參數)。與factions是兩個獨立可選欄位, 同一
  // teamGate物件可只設其中一個(現況全庫僅武鋒陣用apt, 潛龍陣仍只用factions, 互不影響)。
  // 批148(重啟檢查戰役chunk4, 三勢陣): gate.leaderTypes(可選, 對稱既有factions/apt) ——
  // 「主將自帶突擊或者主動戰法時」前提判斷。leaderType 為隊伍主將(index 0)自帶(native,
  // g.tactic)戰法的 type 值(如 "active"/"charge"/"passive"/"command"/undefined, 非
  // team全體陣列——單一純量, 與factions/apts的per-member陣列不同層級, 因原文只限定
  // 「主將」一人的自帶戰法型別, 不是隊伍全體的集合條件)。
  // 批161(重啟檢查戰役chunk3, 形一陣A1): gate.innateTypes(可選, 對稱既有factions/apt) ——
  // 「我軍三名武將自帶戰法類型相同時」前提判斷。innateTypes 為隊伍全體(含自己)各自自帶
  // (native, g.tactic)戰法的 type 值陣列(如 ["command","command","command"]/含 undefined
  // 表示該員無自帶戰法或自帶被動/指揮以外), 與 factions/apt 同層級(per-member 陣列, 全隊
  // 集合條件), 不同於 leaderTypes(僅主將一人的單一純量)。"allSame": 三人自帶戰法type皆相同
  // 且皆為有效值(any undefined 直接視為不符合"類型相同"的前提, 不把「三人都沒自帶戰法」
  // 這種degenerate情形誤判為滿足)。
  // 批163(禁近似戰役chunk5 pass2, 潛龍陣A1): isLeaderCtx(u, allies) —— 「身份向」主將判斷
  // 統一入口, 對稱既有全庫散落的 allies[0]===caster/u 裸比對(該寫法本身無誤, 只是無法容納
  // 潛龍陣「副將可以觸發戰法的主將效果」這種『非實際主將但視同主將』的例外情形)。原文只賦予
  // 潛龍陣持有隊伍的兩名副將「觸發能力」, 不是「變成真主將」——故只在u.treatAsLeaderForEffects
  // 為真時OR放行, 不影響allies[0]本身的真實定義(alliesOf(u)[0]===u這條「誰是隊伍主將」的判斷
  // 完全不變, 只有「是否放行主將專屬效果」這一步驟額外放寬)。只套用在「泛用(任一主將皆同一
  // 待遇)」的身份向判斷族(e.ifLeader/e.rateLeader/e.coefLeader/e.valLeader/e.scaleIfLeader/
  // e.skipPrepRateLeader/t0.rateLeader/t0.whenLeader/t0.coefWhenLeader等), 刻意不覆蓋「具名
  // (檢查caster.g.name是否為特定武將)」族(e.ifLeaderIs/e.nIfLeaderIs/e.mitigPctIfLeaderIs/
  // e.leaderBonus等)——潛龍陣要的是『副將也能觸發主將專屬分支』, 不是『副將被冒充成某個具名
  // 武將』, 兩者語意不同不可混用(見tactics_parsed.json潛龍陣effects段A1註解)。同理不影響
  // e.ifSub/e.scaleIfSub(「副將」方向判斷維持嚴格看allies[0]!==caster, 潛龍陣只是新增能力
  // 而非讓副將的原有身分消失, 見同批A1註解)。
  function isLeaderCtx(u, allies) {
    if (!allies) return false;
    // 批171(潛龍陣沒收分支): 真實主將(allies[0]===u)若被leaderStatusRevoked標記, 對「身份向」
    // 主將效果族一律視為非主將(壓制其自身持有戰法的主將分支), 不影響u.treatAsLeaderForEffects
    // 那條OR分支(副將能力與此旗標零交集, 見leaderStatusRevoked定義處docstring)。
    if (allies[0] === u) return !u.leaderStatusRevoked;
    return !!u.treatAsLeaderForEffects;
  }
  // 批171(潛龍陣沒收分支): tacticHasLeaderEffect(t) —— 判定一戰法(t, 含頂層/effects[]/
  // extraHits[]/choices[])是否帶有任一已知「主將效果」原語欄位, 供潛龍陣沒收分支開戰時掃描
  // 真實主將(team[0])自身持有(native+inherit)戰法用(見fight()內潛龍陣後處理段)。完整判定集
  // (台帳見scratchpad/_b171_ledger.md)分兩族: 「身份向」(該效果本身的觸發/取值依「持有者
  // 是否恰為隊伍主將」切換, 消費端多半已統一經isLeaderCtx()判斷, 即使切換, 這裡仍需能
  // 「偵測」出來供沒收判定用)——ifLeader/rateLeader/coefLeader/valLeader/scaleIfLeader/
  // skipPrepRateLeader/targetLossScaleIfLeader/leaderMitig/rateStatusBonus.ifLeader/
  // whenLeader/coefWhenLeader/ammoReloadLeader/leaderStackRepeat/targetSelIfLeader/
  // leaderFirstRoundChoice/selfSpeedIfLeader; 「具名向」(該效果依「隊伍主將是否恰為特定
  // 具名武將」切換, 語意上仍是「因為持有者=主將這件事而有特殊行為」的主將效果, 只是額外
  // 疊加身份比對)——ifLeaderIs/ifLeaderIsScale/ifLeaderIsRateScale/scaleIfLeaderIs/
  // nIfLeaderIs/mitigPctIfLeaderIs/leaderBonus/maxStackIfLeaderIs/coefIfLeaderIs(頂層+
  // dotBurnPenalty巢狀)/extendDur.leaderOverride/rateIfLeaderIs(頂層+效果級)/ifLeaderAptIs。
  // 刻意不含(不同軸, 非「持有者=主將」語意): when.casterIsLeader(反應式事件「觸發者」身份
  // 過濾, 判的是這次事件誰打的而非本戰法持有者是誰)、eh.ifSameTargetIsLeader/
  // e.ifProxyTargetIsLeader(判的是敵方主將, 目標側而非我方持有者側)——三者維持現行行為,
  // 不受潛龍陣沒收分支影響。
  function tacticHasLeaderEffect(t) {
    if (!t) return false;
    if (t.rateLeader != null || t.coefLeader != null || t.whenLeader || t.coefWhenLeader != null
      || t.ammoReloadLeader || t.leaderStackRepeat || t.targetSelIfLeader || t.leaderFirstRoundChoice
      || t.coefIfLeaderIs || t.rateIfLeaderIs) return true;
    const scanE = (e) => !!(e && (e.ifLeader || e.rateLeader != null || e.coefLeader != null
      || e.valLeader != null || e.scaleIfLeader || e.skipPrepRateLeader != null
      || e.targetLossScaleIfLeader || e.leaderMitig || e.selfSpeedIfLeader
      || e.ifLeaderIs || e.ifLeaderIsScale || e.ifLeaderIsRateScale || e.scaleIfLeaderIs
      || e.nIfLeaderIs || e.mitigPctIfLeaderIs || e.leaderBonus || e.maxStackIfLeaderIs
      || e.ifLeaderAptIs
      || (e.rateStatusBonus && e.rateStatusBonus.ifLeader)
      || (e.dotBurnPenalty && e.dotBurnPenalty.coefIfLeaderIs)
      || (e.extendDur && e.extendDur.leaderOverride)));
    if ((t.effects || []).some(scanE)) return true;
    if ((t.extraHits || []).some(eh => eh && (eh.ifLeader || eh.ifLeaderIs))) return true;
    if ((t.choices || []).some(ch => ch && (ch.ifLeader || scanE(ch) || (ch.effects || []).some(scanE)))) return true;
    return false;
  }
  // 批172(麾軍結陣): nativeTypeOf/nativeIsPrep —— 「自帶(native)戰法」自身的type/prep讀取
  // 小工具, 對稱既有teamGate家族「隊伍構成前提」但這裡是「持有者自己」層級(自帶戰法為主動
  // 戰法時整戰法才生效, 若自帶為準備戰法則加成加倍), 供下方nativeGate過濾(Unit建構式)與
  // k==="rateup"分支e.valIfNativePrep共用同一份「找出這個單位的native tactic」邏輯, 避免
  // 兩處各自重複掃描寫法。tactics陣列可以是尚未套用teamGate過濾的原始concat結果(建構式呼叫
  // 時機), 也可以是caster.tactics(已過濾, 但native項本身不會被teamGate/nativeGate自己過濾
  // 掉, 因native項通常無teamGate/nativeGate, 見下方nativeGate過濾迴圈保證), 兩種呼叫時機
  // 皆可安全使用。
  function nativeTypeOf(tactics) {
    const nt = (tactics || []).find(t => t.native);
    return nt ? nt.type : undefined;
  }
  function nativeIsPrep(tactics) {
    const nt = (tactics || []).find(t => t.native);
    return !!(nt && nt.prep);
  }
  function teamGateOk(gate, factions, apts, leaderType, innateTypes) {
    if (!gate) return true;
    if (gate.factions) {
      const uniq = new Set(factions).size;
      if (gate.factions === "allDiff" && uniq !== factions.length) return false;
      if (gate.factions === "allSame" && uniq !== 1) return false;
    }
    if (gate.apt) {
      const a = apts || [];
      const uniqA = new Set(a).size;
      if (gate.apt === "allDiff" && uniqA !== a.length) return false;
      if (gate.apt === "allSame" && uniqA !== 1) return false;
    }
    if (gate.leaderTypes) {
      if (!gate.leaderTypes.includes(leaderType)) return false;
    }
    if (gate.innateTypes === "allSame") {
      const it = innateTypes || [];
      const uniqIt = new Set(it).size;
      if (uniqIt !== 1 || it.some(x => !x)) return false;
    }
    return true;                                    // 未知 gate 種類/皆無: 保守放行(不擋), 避免資料錯字導致戰法整組消失
  }
  // 禁近似令-批K: countAllyFaction(faction_count_scale族) —— 數出隊伍(allies, 含自己)中
  // 陣營恰為 faction 的存活人數。與 teamGateOk(只回傳布林值allDiff/allSame)不同層級: 這裡
  // 回傳實際計數, 供 rateFactionBonus(見 applyEffects eRate 計算段)線性縮放觸發率使用
  // (南蠻渠魁/象兵「部隊每多1名蠻族武將額外提高X%機率」)。
  function countAllyFaction(allies, faction) {
    if (!faction) return 0;
    return (allies || []).filter(a => a.alive && a.g && a.g.faction === faction).length;
  }
  // 批170(種族標籤引擎接線): countAllyTag(faction_count_scale族, 對稱countAllyFaction) ——
  // 數出隊伍(allies, 含自己)中持有指定種族標籤(tag, 如"蠻"/"黃"/"仙")的存活人數。與
  // countAllyFaction的差異: faction(陣營: 魏/吳/蜀/群)是既有粗粒度欄位, 蠻族/黃巾/仙人等
  // 武將全數混在faction:"群"裡無法細分(見象兵/南蠻渠魁/聚石成金/毒泉拒蜀舊_todo「資料模型
  // 缺乏細分類標籤」重複揭露四次的同根因限制), 批169已在generals.json補上g.tags細分類欄位
  // (見buildPool tags透傳), 本函式供rateTagBonus(南蠻渠魁)/reducePctTagBonus(象兵)等
  // 「部隊每多1名XX族武將額外提高」語意線性縮放使用, 對稱既有rateFactionBonus消費模式。
  function countAllyTag(allies, tag) {
    if (!tag) return 0;
    return (allies || []).filter(a => a.alive && a.g && Array.isArray(a.g.tags) && a.g.tags.includes(tag)).length;
  }
  // 批170: hasTag(u, tag) —— 單體版本, 供ifCasterTag/ifLeaderTag/ifTargetTag等布林gate共用
  // (u可能已陣亡/無g/tags缺欄, 全部安全短路回傳false)。
  function hasTag(u, tag) {
    return !!(u && u.g && Array.isArray(u.g.tags) && u.g.tags.includes(tag));
  }
  function hasAnyTag(u, tags) {
    const arr = Array.isArray(tags) ? tags : [tags];
    return arr.some(t => hasTag(u, t));
  }
  // 批170(種族標籤引擎接線, 聚石成金A2/A3): tagScaleFactor(u, caster, allies, spec) —— 「對
  // 黃巾武將生效時, 受主將魅力/統帥影響」語意: spec={tag, scale, scaleDiv, from}, 只有當u
  // (本次效果的受益/受影響目標)持有spec.tag標籤時才回傳scaleOf()縮放倍率, 否則回傳1(維持
  // 原效果flat值不受影響, 對稱既有e.scale全域縮放, 但這裡是「僅特定標籤子集才縮放, 其餘
  // 固定值」的條件式版本——舊_todo(批90/批164複核)明確指出「現行scale欄位無法表達條件式
  // 縮放(僅特定陣營才scale, 其餘不scale)」, 本函式即為該缺口的解方)。spec.from==="leader"
  // 時縮放基準讀隊伍主將(allies[0])的屬性而非u自己或caster(原文明寫「受主將魅力/統帥影響」,
  // 非「受目標/施放者自身屬性影響」, 與既有ifStatCompare vs:"leader"是同一種「查詢隊伍主將
  // 這個位置」的既有慣例, 對稱移植)。scaleOf()本身可接受任意unit作第一參數(全庫既有呼叫點
  // scaleOf(u,...)/scaleOf(caster,...)混用precedent, 非caster專屬), 故直接複用不需新函式。
  function tagScaleFactor(u, caster, allies, spec) {
    if (!spec) return 1;
    if (!hasTag(u, spec.tag)) return 1;
    const ref = spec.from === "leader" ? (allies && allies[0]) : caster;
    if (!ref || !ref.alive) return 1;
    return scaleOf(ref, spec.scale, spec.scaleDiv);
  }
  // 批110新原語: countEnemyCmdPassive(enemy_tactic_count_scale族) —— 數出敵軍全隊(enemies,
  // 3人, 不論生死——本統計是「敵方隊伍組成」的靜態盤點, 非「當下存活」判定)身上 this.tactics
  // 中 type 為 "command" 或 "passive" 者的總數(逐條計數, 非去重: 兩名敵軍武將各自帶同名
  // 戰法算兩條)。國之楨榦「敵軍每擁有一個指揮或被動戰法, 我軍群體受到兵刃傷害降低3%(受統率
  // 影響)」首次落地——敵方戰鬥中kit組成固定不變(不含臨時debuff/dispel後果, 那些不影響「配備了
  // 哪些戰法」這件事本身), 逐次呼叫(command型逐回合重套用同一效果)結果恆等冪等, 故不需要開戰
  // 快照機制, 現場計算即可, 供 applyEffects k==="mitig"+e.valPerEnemyCmdPassive 消費(見其定義處)。
  //
  // 批136工單A(user裁決2026-07-29「只算戰法欄位 兵種陣法兵書送的不算」)計數範圍收窄 —— 舊版
  // 無條件納入 this.tactics 全部 type command/passive 者, 但 this.tactics(見 Unit 建構式組成)
  // 除了武將「戰法欄位」本尊(自帶INNATE 1條+傳承INHERITANCE最多2條)外, 還混入非戰法欄位來源
  // 的偽戰法(兵書效果_bsNm/_bondNm走另外的 this.bs/緣分獨立管線, 本就不進 this.tactics, 從未
  // 被本函式誤計, 無需額外排除；真正污染源只有下列三種, 皆混在 this.tactics 陣列裡):
  //   (1) 屯田建設_campBuilding(兵種營Lv10附贈戰法, 如守禦/破軍/齊射/疾馳——CAMP_TROOP_TACTIC
  //       注入, 見其定義處/this.tactics.push(_campBuilding:true)呼叫點, 隨兵種營等級白送全隊
  //       唯一持有者, 非武將個人配置)。
  //   (2) 裝備特技proc(e.proc注入, 見_eqObjs迴圈this.tactics.push({...,proc:true})呼叫點——
  //       來自裝備觸發的特技, 引擎內部借用「偽戰法」物件形狀方便共用派發管線, 但概念上不是
  //       「戰法」, sgz.py既有註解逕稱其為「特技偽戰法」, 見addbonusFor()排除chargeup精確判斷)。
  //   (3) 戰法本身雖走INNATE/INHERITANCE正常路徑(未帶(1)(2)任何標記), 但屬於陣法
  //       (cat:"FORMATION", 如魚鱗陣)或兵種限定戰法(cat:"TROOP", 如藤甲兵)類別——這兩類雖佔用
  //       一個傳承欄位, 但user裁決明確排除, 不計入「戰法欄位」統計。判準只認cat(而非src): 魚鱗陣/
  //       藤甲兵皆標src:"INHERITANCE"(表示它們可經由傳承池取得), 但src不等於「傳承到的必屬戰法
  //       欄位本體」——是否算戰法欄位由cat決定(COMMAND/PASSIVE/ACTIVE/BURST/INTERNAL=戰法本體
  //       五類; FORMATION/TROOP/BUILDING=非戰法欄位來源三類, 見tactics_parsed.json全庫cat列舉)。
  // 實測案例(法官盾=SP法正/SP關羽/劉備+meta傳承, troop:盾, campLv:10): 舊版數到9, 新版收斂為
  // 6(虛實奇謀/蓄勢待發/非攻制勝/忠勇義烈/以寡敵眾/仁德載世——三人各自「1自帶+2傳承」中屬
  // COMMAND/PASSIVE本類者; SP關羽自帶水淹七軍與劉備傳承草船借箭皆type:"active", 早被既有type
  // 過濾擋下, 非本批新增排除對象; 劉備傳承藤甲兵cat:TROOP + 兵種營Lv10附贈守禦cat:BUILDING
  // 才是本批新排除的3條差額)。
  function countEnemyCmdPassive(enemies) {
    let n = 0;
    for (const u of (enemies || [])) {
      n += (u.tactics || []).filter(t =>
        (t.type === "command" || t.type === "passive")
        && !t._campBuilding && !t.proc
        && t.cat !== "FORMATION" && t.cat !== "TROOP" && t.cat !== "BUILDING"
      ).length;
    }
    return n;
  }
  // 批134新原語: countEnemyDotTypes(dot_type_diversity族) —— 數出敵軍全體(只計存活單位)
  // 身上目前持有的「持續傷害狀態」(u.dots清單, 具名於dots[3])不同名稱的種類數(同名多層/
  // 多人不重複計)。u.dots的每一筆條目定義上皆為持續傷害狀態(見k==="dot"施加端/dotSettle()
  // 結算), 不需要再用白名單篩選, 對稱countNamedStatuses(單體版本, 但那個需要候選names白
  // 名單, 這裡是team-wide無過濾), 供興雲布雨「敵軍每持有1種持續傷害狀態, 便治療我軍單體
  // 一次」的heal.coefPerEnemyDotType消費(見applyEffects k==="heal"分支)。
  function countEnemyDotTypes(enemies) {
    const names = new Set();
    for (const fo of (enemies || [])) {
      if (!fo.alive) continue;
      for (const d of fo.dots) if (d[3]) names.add(d[3]);
    }
    return names.size;
  }
  // 禁近似令-批K: countActiveBuffTypes(rate_self_dynamic族) —— 數出 u 當下持有的「功能性
  // 增益狀態」種類數(僅認連擊/洞察/先攻/必中/破陣五種, 對應臥薪嘗膽本文列舉的候選池), 供
  // rateBonusPerBuffType(見 applyEffects eRate 計算段)動態加成觸發率使用。
  // 批106: 新增rigorous(嚴密)/regen(休整)/lifesteal(攻心/倒戈)三種類型鍵——onBuffedEffectTacs
  // docstring(見其定義處)早已明文本引擎「功能性增益」全家族=9種(連擊/洞察/先攻/必中/破陣/
  // 規避/嚴密/休整/攻心倒戈), 本函式過去只實作前6種(臥薪嘗膽當時只需要這6種), 弓腰姬「依自身
  // 擁有的功能性增益數量」(user戰報實錘: 現場N值含攻心/倒戈)需要完整9家族才能精確計數, 故補
  // 齊後3種, 對臥薪嘗膽(types陣列本就只含前5種)零回歸。
  function countActiveBuffTypes(u, types) {
    if (!u || !types || !types.length) return 0;
    let n = 0;
    for (const ty of types) {
      if (ty === "extra" && u.addbonus("extra") > 0) n++;
      else if (ty === "insight" && u.insight > 0) n++;
      else if (ty === "first" && u.first > 0) n++;
      else if (ty === "surehit" && u.surehitDur > 0) n++;
      else if (ty === "pierce" && u.addbonus("pierce") > 0) n++;
      else if (ty === "dodge" && u.dodgeDur > 0) n++;
      else if (ty === "rigorous" && u.rigorous > 0) n++;
      else if (ty === "regen" && u.regens && u.regens.length > 0) n++;
      else if (ty === "lifesteal" && u.lifesteals && u.lifesteals.length > 0) n++;
    }
    return n;
  }
  class Unit {
    constructor(g, ttype, bsName, eqName, add, inherit, season, teamFactions, campLv, isCampHolder, teamApts, leaderType, teamInnateTypes) {
      // 批63(控制狀態per-instance結構重構, user裁決「控制族也要重構,全建令照做」): 必須是
      // 建構子第一件事——下面this.stun=0等賦值會立刻觸發下方set stun()等setter讀取this._ctrl。
      // 見class尾端get/set accessor pair群組的大段註解(對稱sgz.py _make_ctrl_property()
      // 模組層級註解, 兩處文字對應)。
      this._ctrl = {};
      this.g = g; this.ttype = ttype; this.troop = START_TROOP; this.stun = 0;
      this.campLv = campLv || 0;                   // 批36: 兵種營等級(0~10, 隊伍級, 見 fight() 呼叫端), 0=不啟用(向後相容既有全部呼叫點)
      // 批33: healBase —— 準備階段鎖定的治療基準兵力快照(troop×HEAL_TROOP_C), 供指揮/兵種/
      // 兵書/被動類 heal(常駐急救型)使用, 使治療量不隨後續戰鬥中兵力增減而變動(見上方
      // HEAL_TROOP_C 常數註解); 建構時 troop 尚未受戰鬥影響, 此處快照即「開戰準備階段兵力」。
      this.healBase = this.troop * HEAL_TROOP_C;
      this.silence = 0; this.disarm = 0; this.insight = 0; this.first = 0;  // 控制細分: 計窮/繳械/洞察(免控) + 先攻(優先行動, 剩餘回合數)
      this.chaos = 0;                              // 批12 ModeF: 混亂(不鎖行動, 但普攻/單體主動戰法改為敵我不分隨機選目標), 剩餘回合數
      // 英雄命世/柳沁·杯弓蛇影: 恐懼 —— 與混亂完全不同。持有者「造成傷害或施加控制時」
      // 依 fearFailBase(預設20%)/若處於潰逃|叛逃則 fearFailFlee(預設40%) 機率失敗(本文)。
      this.fearDur = 0;
      this.fearFailBase = 0.2;
      this.fearFailFlee = 0.4;
      this.ambush = 0;                              // 批18: 遇襲(先攻的反面, 遲緩) —— 剩餘回合數, 行動排序時與 first 一併算 effFirst(見 fight() 排序鍵)
      // 批76: normalKindOverride —— 「普通攻擊轉為謀略傷害」(深謀遠慮)類轉換式修飾。過去
      // doNormalAttack() 對普攻本體(hit(u,tgt,1.0,"phys",...))寫死kind="phys", 全庫無任何
      // 途徑能真正把「普攻」本身(非額外追加一段攻擊)的傷害類型換成謀略。null=向後相容既有
      // 全部普攻(維持"phys"), 由k==="convertNormal"效果(見applyEffects消費端)設定。
      this.normalKindOverride = null;
      // 批89: normalCoefOverride —— 對稱normalKindOverride, 但補齊「轉換後傷害率」這個過去
      // 完全遺失的維度。批76落地convertNormal時只搬過去kind(傷害類型), doNormalAttack()對
      // 普攻本體的coef仍寫死1.0, 導致深謀遠慮「普攻轉為謀略傷害(傷害率60%→120%)」的120%被
      // 硬編碼1.0吃掉(轉換後傷害率降回100%基準, 比原文低估約17%), 全庫稽核(批89)發現此為
      // convertNormal落地時的遺漏而非刻意設計。null=向後相容既有全部普攻(維持1.0基準),
      // 由k==="convertNormal"效果(若帶e.coef)設定, 見applyEffects消費端。
      this.normalCoefOverride = null;
      // 批167(禁近似戰役chunk9, 鴟苕鳳姿A2): normalTargetSel —— 「普通攻擊...且鎖定敵方
      // 兵力最低單體」(engine_limitations.md§13缺口)。null=向後相容既有全部普攻(維持隨機
      // 選標, pickTarget()原行為), 由k==="normalTargetSel"效果(見applyEffects消費端)設定
      // 固定targetSel準則字串(如"minTroop"), 消費見pickTarget()。
      this.normalTargetSel = null;
      // 狀態疊加精修批(user規則 status_stacking_detail_20260712): 嚴密 —— 赴湯蹈火「賦予我軍
      // 群體抵禦狀態與特殊護盾『嚴密』」的第二個狀態(過去只建模了抵禦/block那一半, 嚴密本身
      // 完全未編碼)。本批新增此欄位純粹作為「持有者是否處於嚴密」的偵測旗標(單一剩餘回合數
      // 欄位, 對稱insight/first等既有簡單buff慣例), 供 pushBlock() 判斷抵禦(block val>=1.0)
      // 例外改累積(見其定義); 『特殊護盾』本身若還有額外機制則仍未編碼, 該部分揭露維持原狀
      // 不變, 本欄位只承接user規則明確要求的「偵測嚴密決定抵禦刷新或累積」這一件事。
      this.rigorous = 0;
      // 批105(user戰報實錘2026-07-23: 「[賈詡]由於『剛毅』的效果, 『受到兵刃傷害增加』對其
      // 無效」): 剛毅(gangyi) —— 虛實奇謀effects[2]過去誤用insight(全免控制)近似, 但戰報明示
      // 剛毅≠控制免疫, 而是「持有期間, 敵方來源的『受到傷害提高』類效果施加到持有者時被擋」
      // (施加瞬間擋掉, 非機率規避)。剩餘回合數欄位, 對稱insight/first/rigorous既有簡單buff慣例
      // (取max, 非疊加; 逐回合遞減; 廣播on:"buffed")——刻意不掛進_ctrl/applyControlDur那套
      // unique_strongest控制族(stun/silence/disarm/chaos/ambush/first/insight/tauntDur共8個
      // NAMED_STATUS), 因為剛毅語意上不是「控制/免控制」, 是純粹的「施加點查核擋一種debuff」,
      // 借用該套件反而過度複雜(無same-or-stronger覆蓋語意需求)。
      // 批140(user 2026-07-29實錘「SP法正的戰法會提供剛毅, 剛毅會讓SP朱的圍師必闕有機率掛不上
      // 法官盾」+日版wiki SP法正頁逐字覆核): 批105的「100%無條件擋下」是誤讀——wiki原文「剛毅
      // 状態では17.5%→35%(知力に影響される)の確率で弱体効果を無効化する」明示剛毅是「機率性
      // 弱體免疫」, 每次弱體施加各自獨立擲骰, 非必定擋下。改為 gangyiBlocks(u)(見其定義處)
      // 統一查核函式, 消費 this.gangyiBlockRate(下方新增欄位)。
      this.gangyi = 0;
      // 批140新增: 剛毅期間, 每次弱體效果施加嘗試被無效化的機率——k==="gangyi"施加(=剛毅
      // grant)瞬間, 用施放者(法正)當下intel算好鎖定(對稱dodgeProb「施加瞬間鎖定機率」既有
      // precedent, 見k==="dodge"分支), 不隨戰中持有者(受贈的2-3名友軍, 未必是法正本人)自己
      // 屬性變動重算, 詳見k==="gangyi"施加點與tactics_parsed.json虛實奇謀effects[2]._note
      // 縮放基準判定理由。gangyi<=0時此值語意上失效(gangyiBlocks()短路), decayDurations()
      // 到期時一併歸零(對稱dodgeDur/dodgeProb到期清除慣例)。
      this.gangyiBlockRate = 0;
      this.wounded = 0;                             // 批18: 傷兵池 —— 累積「可救援」量(受到的傷害按當時回合轉化率折算, 見 WOUNDED_RATES); 治療結算上限=min(治療量, wounded, START_TROOP-troop)
      // 批107: per來源(戰法/兵書/裝備/緣分/普攻)統計 —— Map<來源名, {fires,dmg,heal}>, 供
      // 「對戰列表」統計層(trace()尾端輸出+simulate()collectStats選項)彙總。key沿用既有TRACE
      // 來源字串慣例(effectSrcName()/t.nameZh/"普攻"/"反擊"等, 不另造名), 恆常累積(非TRACE
      // 限定, 見 statFire/statDmg/statHeal 定義處)。
      this.stat = new Map();
      // 自帶 + 傳承; 自帶戰法(g.tactic)淺拷貝附加 native:true 旗標(供 rateup/chargeup 的 nativeOnly
      // 修飾判斷「這是不是自帶戰法」, 如太平道法只加成張角自帶的五雷轟頂)。淺拷貝而非直接改
      // TACTICS 共享物件, 避免多個武將共用同一戰法物件時互相污染(如兩人都自帶白眉)。
      // 批24 D1: teamGate —— 開戰時(建構Unit當下, teamFactions已由fight()備妥)判定一次,
      // 不滿足前提的戰法整條從 this.tactics 過濾掉(不進入後續 cmdPassiveSrcs/onHitTacs/
      // onHitEffectTacs 等衍生快取, 亦不會被 applyPassives/回合迴圈讀到, 等同整戰法不生效)。
      const _rawTactics172 = (g.tactic ? [Object.assign({ effects: [] }, g.tactic, { native: true })] : []).concat((inherit || []).map(nm => TACTICS[nm]).filter(Boolean));
      // 批172(麾軍結陣): nativeGate —— 「自帶戰法為主動戰法時生效」是持有者自身層級的前提
      // (與teamGate的隊伍構成層級不同軸, 亦與leaderTypes的「隊伍主將」單一角色不同, 這裡是
      // 「持有者自己的native tactic type」), 開戰建構Unit當下(this.tactics尚未過濾前的完整
      // 清單)算好一次即可, 不受teamGate過濾順序影響(native項本身通常不帶nativeGate/
      // teamGate, 見nativeTypeOf()docstring)。
      const _nativeType172 = nativeTypeOf(_rawTactics172);
      this.tactics = _rawTactics172
        .filter(t => {
          const ok = teamGateOk(t.teamGate, teamFactions || [], teamApts || [], leaderType, teamInnateTypes || []);
          if (!ok) { if (TRACE) lg(`【${g.name}】戰法【${t.nameZh}】不滿足隊伍構成前提(teamGate), 整戰法不生效`); return false; }
          if (t.nativeGate) {
            const gok = (t.nativeGate.types || []).includes(_nativeType172);
            if (!gok && TRACE) lg(`【${g.name}】戰法【${t.nameZh}】自帶戰法類型(${_nativeType172})不滿足nativeGate(需${(t.nativeGate.types || []).join("/")}), 整戰法不生效`);
            return gok;
          }
          return true;
        });
      // 英雄命世: 僅 extraHits/when 的戰法可能缺 effects，統一補空陣列避免 applyEffects 崩潰
      for (const _t of this.tactics) if (!_t.effects) _t.effects = [];
      // 批36: 兵種營Lv10附贈戰法 attach —— 原文是「我軍隨機單體/群體」觸發(一整隊只發生一次),
      // 而非「隊上每個單位各自獨立擁有這個被動」。故只有 fight() 指定的單一「持有者」
      // (isCampHolder===true, 每隊隨機挑1人, 見 fight() 呼叫端)才實際 push 進 this.tactics;
      // 其餘同隊隊友仍受 campLv 的屬性%加成(下方amp段, 對每個Unit都算, 因原文那一支是「全隊
      // 造成傷害」的隊伍級加成, 與Lv10戰法是三合一裡各自獨立的兩支), 但不會各自重複攻得
      // Lv10戰法(避免3人隊「破軍/守禦」各自觸發3次的過量bug——已用鏡像對局實測驗證修正前後
      // 差異, 見sgz.py demo() 97-101號assert)。依「本隊實際兵種(ttype, 隊伍級)」查表
      // CAMP_TROOP_TACTIC, 命中且 TACTICS 已載入該名稱(器械營"負重"因 type:"none" 被
      // buildPool 過濾, 表中值為 null 或查無則不掛)才 push。必須在此處(cmdPassiveSrcs/
      // onHitTacs/onHitEffectTacs/onDealTacs 等衍生快取產生之前)插入, 因五戰法皆 type:"passive"
      // 會被那些快取掃描到(對比裝備proc戰法是charge型, 晚插入也不影響, 見下方_eqObjs迴圈)。
      // 淺拷貝加 _campBuilding 標記(供TRACE/除錯辨識, 不影響戰鬥邏輯分派)。
      if (this.campLv >= 10 && isCampHolder) {
        const campTacName = CAMP_TROOP_TACTIC[ttype];
        const campTac = campTacName && TACTICS[campTacName];
        if (campTac) this.tactics.push(Object.assign({}, campTac, { _campBuilding: true }));
      }
      // 批18: fakeReport(偽報) 加強 —— 記錄「自己的指揮/被動戰法」名稱集合, 供 eff()/addbonus()
      // 判斷某條 adds/mods/statAdds 是否來自「本單位自己的指揮/被動戰法」(而非兵書/裝備/緣分/
      // 隊友戰法, 這些沒有 src 或 src 不在此集合中, 不受偽報影響)。user 實測: 偽報命中後,
      // 受害者「已生效」的指揮/被動效果(如暫避其鋒的減傷、太史慈神射的連擊)當下就失效, 到期
      // 才恢復 —— 故不能只靠 fight() 主迴圈抑制「本回合擲骰」(那只擋得住還沒生效的coef段/onHit
      // 反應), prep 階段已套用進 adds/mods/statAdds 的常駐效果需要在讀取時（eff/addbonus）過濾掉。
      this.cmdPassiveSrcs = new Set(this.tactics.filter(t => t.type === "command" || t.type === "passive").map(t => t.nameZh).filter(Boolean));
      const _bn = Array.isArray(bsName) ? bsName : (bsName ? [bsName] : []);
      // 狀態疊加語意對齊批: 每筆兵書效果淺拷貝附加 _bsNm(來源兵書名), 對稱既有裝備 _eqNm
      // 慣例(見下方 _eqAll) —— applyPassives() 對 u.bs 呼叫 applyEffects() 時傳入的 "t" 是
      // 匿名合成物件({effects: eff, kind: "phys"}, 無 nameZh), 反擊/急救/休整等具名狀態實例
      // 需要來源顯示名(srcName, 供未來戰報「執行來自【X】的【狀態】」)時單靠 t.nameZh 取不到,
      // 故補標在效果本身上(見 effectSrcName() 讀取優先序)。淺拷貝(不動 BINGSHU 原始共享物件),
      // 與既有 _eqNm 做法一致。
      const _bsAll = _bn.flatMap(nm => ((BINGSHU[nm] && BINGSHU[nm].effects) || []).map(e => Object.assign({}, e, { _bsNm: nm })));  // 兵書(主+副)合併; 缺 effects 欄降級空陣列(同 sgz.py .get)
      this.bs = _bsAll.filter(e => !(e.when && e.when.on));
      // 批22: 兵書效果級 e.when.on(急救類反應式治療, 如三軍之眾「戰鬥第2-4回合自身獲得急救」)
      // —— 與裝備 onHitEq 同慣例, 兵書效果本無獨立回合窗機制(applyPassives 只在 prep/healOnly
      // 套用整包 this.bs), 帶 e.when.on 的效果分離到此陣列, 於 onHit() 反應式事件點結算。
      // 兵書批E0: 排除 activeFired / prepStart / dealtDamage（各有專用管線）; 批177新增排除
      // dealtHeal（見下方 onDealHealBs, 對稱 onDealBs(dealtDamage方向) 補上heal方向, 援其必攻
      // 首次消費者）——若不排除, e.when.on==="dealtHeal" 的效果會被本陣列靜默誤收(onHit() 只認
      // attacked/damaged, 從未真正檢查 dealtHeal, 過去這類資料只是靜默無效, 同批K activeFired
      // 排除理由)。
      this.onHitBs = _bsAll.filter(e => e.when && e.when.on && e.when.on !== "activeFired" && e.when.on !== "prepStart" && e.when.on !== "dealtDamage" && e.when.on !== "dealtHeal");
      // 禁近似令-批K: activeFiredBs(once_consumable/engine_wiring_gaps_misc族) —— 兵書效果
      // 走 self.bs 獨立管線, 過去只有 onHitBs(on:damaged/attacked方向)接線, 沒有對稱
      // activeFired(自身/我軍/敵軍成功發動主動戰法時)方向的消費端, 導致「每次成功發動主動
      // 戰法時...」措辭的兵書效果(如逆鱗)只能無聲被 onHitBs 的迴圈誤判(該迴圈只認
      // attacked/damaged, 從未真正檢查 on 值是否為 activeFired, 過去這類資料只是靜默無效)。
      // 從 onHitBs 中排除 activeFired 者, 另建此陣列, 於 activeFiredFor() 補上對稱消費端。
      this.activeFiredBs = _bsAll.filter(e => e.when && e.when.on === "activeFired");
      // 兵書批E0: prepStartBs —— 進入準備時（後發先至「發動需準備戰法時獲先攻」）
      this.prepStartBs = _bsAll.filter(e => e.when && e.when.on === "prepStart");
      // 兵書批E0: onDealBs —— 造成傷害後（勝而益強「普攻成功後機率回血」）
      this.onDealBs = _bsAll.filter(e => e.when && e.when.on === "dealtDamage");
      // 兵書批177: onDealHealBs —— 造成治療後（援其必攻「為損失兵力最多的友軍恢復兵力時，使其
      // 受到傷害降低」, 對稱 onDealBs(dealtDamage方向) 既有兵書級消費端, 首次補上heal(dealtHeal)
      // 方向, 取代舊版「dealtHeal無bs管線→每回合機率softfix」的近似）。消費端見 dealtHealFor()。
      this.onDealHealBs = _bsAll.filter(e => e.when && e.when.on === "dealtHeal");
      const _eq = Array.isArray(eqName) ? eqName : (eqName ? [eqName] : []);
      const _eqSeen = new Set();                      // 同名特技(跨type, 如四欄皆有的"無畏")遊戲規則只生效一件: 依基底名稱去重, 先出現者為準
      const _eqObjs = _eq.map(nm => EQUIPS[nm]).filter(Boolean).filter(e => !_eqSeen.has(e.name) && (_eqSeen.add(e.name), true));
      // 狀態疊加語意對齊批: 過去只有帶 e.when 的效果才淺拷貝附加 _eqNm(供 TRACE 標名), 無
      // when 的效果(如荊棘/灼裂的 counter 反擊效果, 皆無 when 欄)直接沿用原物件、沒有 _eqNm
      // ——導致這類效果的具名狀態實例(反擊等)透過 effectSrcName() 讀取來源顯示名時落空(t 是
      // applyPassives() 對 u.eq 呼叫時的匿名合成物件, 無 nameZh; e 又沒有 _eqNm)。改為無條件
      // 淺拷貝+標記, 涵蓋所有裝備效果(不分是否帶 when), 對 TRACE/既有讀取端零影響(多了一個
      // 從未被讀過的欄位), 只是把來源追蹤範圍從「僅反應式效果」擴大到「全部裝備效果」。
      const _eqAll = _eqObjs.flatMap(e => (e.effects || []).map(eff => Object.assign({}, eff, { _eqNm: e.name })));   // 裝備(4欄)合併(已去重); nm 可為複合鍵"type·name"或純名稱(向後相容, 見 buildPool 註記); 每筆淺拷貝附加 _eqNm(供 TRACE 標名, 不動原資料物件)
      // 批8: 效果級回合窗(effect.when) —— 裝備效果不像戰法有獨立 when 欄(合併進 eq 陣列時已失去
      // 個別戰法邊界), 故 when 掛在「單條效果」本身(e.when, 非 t.when)。無 when 的效果照舊在準備
      // 階段(prep)一次性套用(this.eq); 帶 when 的效果分離到 delayedEq, 於回合迴圈開始時(與戰法
      // when 窗口同一時點)逐條檢查 roundOk 是否符合, 符合則一次性套用(whenFired 慣例, 用效果物件
      // 本身去重)。帶 rate 的額外擲骰(如赳螑 50%機率)。
      this.eq = _eqAll.filter(e => !e.when);
      this.delayedEq = _eqAll.filter(e => e.when && !e.when.on);
      // 批22: 裝備效果級 e.when.on(急救類反應式治療, 如長健/青囊書「戰鬥首回合受傷時回復
      // 10%兵力」) —— 與上面 delayedEq(回合視窗一次性套用)不同語意: on:"damaged"/"attacked"
      // 是「受傷當下觸發」, 不是「特定回合開啟時套用一次」。與 onHitEffectTacs(戰法版本)
      // 對應的裝備版本, 在 onHit() 反應式事件點結算, 同樣可與 e.when.until/from 等回合窗口
      // 欄位並存(round_ok 檢查)。
      // 批G: 明確排除 on==="dealtDamage"(見下方新增的 onDealEq), 對稱戰法級
      // onHitEffectTacs/onDealEffectTacs 的白名單收斂慣例(過去truthy檢查會讓dealtDamage被
      // 誤當成damaged/attacked放行, 與onDealEq觸發路徑重複結算)。
      this.onHitEq = _eqAll.filter(e => e.when && (e.when.on === "attacked" || e.when.on === "damaged"));
      // 批G: 裝備效果級 e.when.on==="dealtDamage"(「自身造成傷害時/後」反應式, 對比onHitEq的
      // attacked/damaged是「自己受擊」視角, 這裡是「自己打人」視角)——過去裝備管線只有onHitEq
      // (受擊方向), 沒有對稱onDealTacs/onDealEffectTacs(造成傷害方向)的裝備級消費端, 導致
      // 「首回合首次造成傷害時附加一次額外兵刃傷害」(衝陣)這類裝備只能退化用首回合dot近似。
      // 掛在 dealtDamage() 對 src(施加傷害的一方)掃描, 與 onHitEq 完全對稱。
      this.onDealEq = _eqAll.filter(e => e.when && e.when.on === "dealtDamage");
      // 裝備 proc(普攻後觸發, 如 昭烈12%繳械/踩踏額外傷): 包成偽突擊(charge)戰法附加, 走既有 charge 觸發路徑(普攻後 rate 擲骰)。
      // 偽戰法不在戰法庫, 不參與同名戰法去重與 NONEQUIP 過濾; nameZh 預設「特技·名」供 TRACE 辨識。
      // proc:true 旗標 → 標記為「特技偽戰法」, 非真突擊戰法: 日後若加 chargeup(突擊發動率加成)原語, 必須排除 t.proc===true(user 明確指示: 特技不吃突擊加成, 例虎豹騎/三勢陣/經天緯地/陷陣突襲)。
      for (const e of _eqObjs) if (e.proc) this.tactics.push({ type: e.proc.type || "charge", rate: e.proc.rate ?? 1, coef: e.proc.coef || 0, kind: e.proc.kind || "phys", n: e.proc.n || 1, nMax: e.proc.nMax || 0, effects: e.proc.effects || [], nameZh: e.proc.nameZh || ("特技·" + e.name), prep: 0, when: null, proc: true });
      const a = add || {}, sm = season || {};      // 養成加值 + 賽季修正
      const apt = (sm.aptS ? 1.20 : aptPct(g, ttype)) + (sm.aptAdd || 0);
      const scm = sm.mult || 1.0, flat = sm.flat || 0;
      // 屬性管線(戰報結算順序 準備→士氣→適性→建築→裝備→戰法): (基礎+加點+賽季flat)×適性×賽季乘 → +城建CITY → ×陣營FACTION → +兵種營(弓限定, 見下方campStat)
      // (裝備 stat "add" 平加效果由 applyEffects/prep 於本管線之後套用, 見 eff() 的 statAdds; 戰法 mult buff 又在其後, 見 eff() 的 mods)
      // 批69(user裁決2026-07-16): 陣營滿+10%須「三個同陣營才有」——混編隊科技加成歸零。
      // 過去無條件×FACTION抹掉了混陣營懲罰, 致聯賽浮出無視陣營的屬性堆疊怪隊(參考APP評T3)。
      const facMult = (teamFactions && teamFactions.length === 3 && teamFactions.every(f => f === teamFactions[0])) ? FACTION : 1.0;
      // 批138: 兵種營全屬性flat僅弓兵種、且僅campLv>0時套用(見CAMP_STAT_PER_LV批注), 取代舊有
      // 全兵種無條件套用的CAMP常數。此變數與amp/mitig分支(下方)共用同一組campLv/ttype判斷,
      // 但因屬性管線(pipe)必須在this.adds陣列存在前算完(this.force等在下面幾行已賦值), 故
      // 獨立計算, 不透過adds機制(adds是傷害倍率, 不是四維屬性本身)。
      const campStat = (ttype === "弓" && this.campLv > 0) ? this.campLv * CAMP_STAT_PER_LV : 0;
      const pipe = (base, alloc) => ((base + (alloc || 0) + flat) * apt * scm + CITY) * facMult + campStat;
      this.force = pipe(g.base.force, a.force); this.intel = pipe(g.base.intel, a.intel);
      this.command = pipe(g.base.command, a.command); this.speed = pipe(g.base.speed, a.speed);
      this.charm = g.charm || 60;                  // 魅力: 城建/陣營是否加成不明, 保守用裸值不縮放(供 scale:"charm" 查表)
      this.cost = g.cost ?? 0;                     // 無雙CO批2: cost值(源自generals資料cost欄, 見buildPool), 供targetSel:"maxCost"/casterIsCostMax(純潔之花)查詢, 不進戰鬥四維eff()(同charm定位, 純供選標比較用)
      this.mods = []; this.adds = []; this.dots = []; this.statAdds = [];  // statAdds: 屬性平加(裝備 stat.add, [stat, add, dur, src]); 在 eff() 中於 mods 乘算前先加
      if (a.amp) this.adds.push(["amp", a.amp, 9999]);    // 進階/典藏 攻防加成
      if (a.mitig) this.adds.push(["mitig", a.mitig, 9999]);
      // 批138(取代舊批36「全兵種套用同一支+0.25%造成傷害amp」): 兵種營三合一其中一支(另兩支
      // 見上方campStat/下方Lv10附贈戰法attach), 四兵種分流——槍造成傷害+amp/盾受到傷害-mitig/
      // 弓全屬性(已在上方pipe以campStat套用)/騎與器戰鬥中無效果(不推入任何adds)。campLv=0時
      // 任何兵種皆不推入(向後相容, adds為空陣列不影響任何既有戰鬥數學)。
      if (this.campLv > 0) {
        if (ttype === "槍") this.adds.push(["amp", this.campLv * CAMP_PCT_PER_LV, 9999, "兵種營"]);
        else if (ttype === "盾") this.adds.push(["mitig", this.campLv * CAMP_PCT_PER_LV, 9999, "兵種營"]);
        // 弓: 全屬性已由上方campStat套用進pipe(), 此處不重複推入adds。騎/器: 戰鬥中無效果。
      }
      this.settle = null; this.guardian = null; this.guardShare = 0; this.guardDur = 0; this.guardNormalOnly = false;  // guardDur: 代承剩餘回合, 歸零清 guardian; guardNormalOnly: 只代承普攻傷害(如 援助), 戰法傷害不轉移
      // 時序一致化(2026-07 批次): ownRound —— 該單位自己的行動輪計數(1=第1次輪到自己), 於
      // fight() 主迴圈進入該單位這輪處理時遞增(見該處註解)。取代settle/coefFromStack一次性
      // 視窗註冊 + everyRound逐回合重擲(A.2/A.3) 過去使用的全局CUR_R基準——這兩類機制屬
      // 「持有者自身進程」(user權威規則), 「第N回合」應指該持有者自己第N個行動輪, 非全局
      // 戰鬥回合數。對稱 sgz.py own_round。
      this.ownRound = 0;
      this.stack = null; this.decay = null; this.swap = 0; this.dmgShare = null;
      // 批119工單A: dotBurnPenalty(藤甲兵灼燒懲罰標記) —— 對稱既有dmgShare「持久旗標+dur
      // 到期清除」慣例(見decayDurations()), 由k=="mitig"分支e.dotBurnPenalty companion施加
      // (見其定義處), dotSettle()消費(每回合檢查是否處於指定具名DoT狀態, 命中則額外自損)。
      this.dotBurnPenalty = null;
      // 批106: normalAtkRiders(k=="normalRider"註冊清單) —— 「普攻前」單體傷害rider(弓腰姬
      // 「發動普通攻擊前對敵軍單體造成兵刃傷害」首次落地), 見doNormalAttack()內
      // fireNormalAtkRiders()消費端詳細註解。buffCountArmed(k=="buffCountArm"註冊旗標) ——
      // 「訂閱語意」: 弓腰姬prep階段執行到自己這一步才開始「監聽」後續on:"buffed"事件, 之前
      // (同一場prep掃描中排在她之前的其他單位/戰法)已施加的增益不計入(user戰報裁決: 凌統若
      // 比孫尚香先觸發, 那些先攻就吃不到弓腰姬的武力素質), 見buffedFor() k=="statOnBuff"
      // 消費端詳細註解。
      this.normalAtkRiders = []; this.buffCountArmed = false;
      // 狀態疊加語意對齊批: 反擊(counter)為 NAMED_STATUS 已確認的 "multi"(可共存)具名狀態
      // —— user權威規則: 多來源各自獨立存在、全部生效, 不像急救/休整那樣同名覆蓋。改單一
      // 欄位 this.counter(object|null) 為清單 this.counters(array of objects), 每筆各自獨立
      // 的 {coef, kind, prob, dur, normalOnly, statusName, srcName, _key}, 由
      // upsertNamedStatus() 以 key=["反擊", e] 寫入(同一來源重複施加只刷新自己那筆, 不同來源
      // 各自並存), hit() 逐筆結算(見其對應段落)、decayDurations() 逐筆遞減到期清除(見其對應
      // 段落)。下方 counter getter/setter 保留向後相容捷徑, 供既有測試/呼叫端 `u.counter =
      // {...}`/`u.counter == null` 等舊寫法沿用(讀寫第一筆), 正式套用路徑(applyEffects
      // k==="counter" 分支)一律直接操作 this.counters 全清單。
      this.counters = [];
      // 狀態疊加精修批(user追加規則, 2026-07-12 coordinator訊息, 併入status_stacking_detail_
      // 20260712批): 攻心/倒戈與反擊同族, 改為 NAMED_STATUS "multi"(可共存)具名狀態的真正
      // 多實例清單 —— 前批(623afc4)用 addbonus("lifesteal") 把多個倒戈/攻心來源加總成單一
      // 標量(見 hit() 舊碼), 總回復量雖然數學上正確(對val線性可加), 但遺失個別來源的獨立
      // 到期追蹤與未來戰報歸因能力, user此次明確要求改真正多實例清單(比照 this.counters
      // 的 upsertNamedStatus 寫法): 每筆 {val, dur, statusName, srcName, _key}, 同來源(同一
      // 效果物件)重複施加只刷新自己那一筆, 不同來源各自並存、各自到期(見 decayDurations()),
      // hit() 逐筆結算(取代舊 ls=src.addbonus("lifesteal") 單一標量寫法)。攻心/倒戈在資料層
      // 皆是同一個 k==="lifesteal" 原語(無欄位區分兩者是「攻心」還是「倒戈」這兩個遊戲內
      // 不同戰法族群共用的中文名), statusName 統一標記 "攻心/倒戈"(供未來戰報使用, 非擅自
      // 二選一裁定, 見 pushLifesteal()/upsert 呼叫處)。
      this.lifesteals = [];
      // 禁近似令-批K: regens(engine_wiring_gaps_misc族) —— 「每回合恢復一次兵力,持續N回合」
      // 的休整/regen類狀態獨立逐回合累計治療清單(對稱this.dots的傷害版, 見tick()消費端),
      // 取代乘敵不虞「引擎active heal不讀dur,實際只治1次=2倍低估, 改用單次折算216%近似」的
      // 缺口——改為真正逐回合各自結算108%, 不需要把2回合份折算成單次數值。每筆[healAmt, left]。
      this.regens = [];
      // 禁近似令-批K: preDmgHook —— 「傷害結算前攔截修正」統一掛鉤, 取代 pre_damage_intercept
      // 族長年的「hit()只有事後廣播、無法在troop-=dmg之前修改本次dmg」缺口(見engine_limitations.md
      // 該節/no_approx_inventory.json pre_damage_intercept族)。掛在 damage() 內部(src/dst 兩個
      // 方向皆消費同一個陣列欄位, 見 damage() 對應段落), 每筆 {hookKind, val, step, max, hits,
      // rate, dmgType, pct, delayRounds, reducePct, dur}:
      //   probVoid(攻擊方自己掛, 消費src.preDmgHooks): 每次造成傷害時rate機率本次傷害乘(1-val)
      //     (val=1即完全歸零, 挫銳「造成傷害時65%機率完全無法造成傷害」)。
      //   probMitig(防禦方自己掛, 消費dst.preDmgHooks): 每次受到傷害時rate機率本次傷害額外
      //     乘(1-val)(承天靖世「受到謀略傷害有X%機率可被統帥屬性降低」)。
      //   stepMitig(防禦方自己掛): 每次受到傷害必定按目前hits數算出(val+step×min(hits,max))
      //     的比例減傷, hits每次受擊+1(不歸零, 上限max次不再繼續遞減, 捨身救主「每次受到傷害後
      //     該減傷效果降低3%,上限降低30次」)。
      //   deferSettle(防禦方自己掛): 每次受到傷害時, pct比例的本次傷害移出, 按(1-reducePct)
      //     打折後平均攤到delayRounds回合(於tick()逐回合扣血), 而非當下立即扣(象兵「將傷害的
      //     25%-50%延後於3回合內逐步結算,並使結算傷害降低10%-20%」)。
      // dur: 掛鉤本身的有效期(回合數, tick()遞減歸零移除); deferSettle已排出的隊列不受dur影響,
      // 獨立於deferredDmg欄位持續攤還到底(即使觸發hook本身已到期, 已排入隊的錢仍要付完)。
      this.preDmgHooks = [];
      this.deferredDmg = [];  // deferSettle 排隊中的分期傷害: [{amt, left}], tick() 逐回合扣血遞減
      // 禁近似令-批K: preAttackHooks(engine_wiring_gaps_misc族) —— 「自身即將受到普通攻擊時」
      // 反應式清單(見 doNormalAttack() 消費端), 與 preDmgHooks(傷害已確定發生後的攔截/修正)
      // 是不同時機點: 這裡是「即將被打」這件事本身的觸發, 供雲聚影從/益其金鼓等使用。
      this.preAttackHooks = [];
      // 禁近似令-批K: armedConsume(once_consumable族) —— 「本次施放已武裝一份一次性追加觸發
      // 資格, 待我軍(含自己)下次成功發動主動戰法時消耗」的旗標(十二奇策), 見 k==="armConsume"
      // (施放端)/k==="strike"+e.ifArmed(消費端, 消費後歸null)。null=尚未武裝(向後相容既有
      // 全部未使用此機制的資料)。
      this.armedConsume = null;
      // 禁近似令-批K: guardStackN(counter_target_binding族) —— counterGuards觸發反擊成功時,
      // 「反擊執行者自己」或「被反擊的攻擊者」額外累積的疊層計數(古之惡來對攻擊者施加降傷/
      // 虎衛軍反擊者自身統率提升), 見 hit() 內 counterGuards 迴圈消費端。Map<counterGuards
      // 條目本身, 已疊層數>, 惰性建立, 掛在「反擊執行者」(gu)身上(與該筆counterGuards條目
      // 本身綁定, 不同條目各自獨立計數)。
      this.guardStackN = null;
      // 批A(11筆高嚴重重建): charge —— 「可消耗資源池」(死戰不退「蓄威」), 與既有 stack(傷害
      // 增益倍率, 疊層本身就是最終傷害的一部分)語意不同: charge.n 是「剩餘可消耗次數」, 消耗後
      // n 遞減, 不直接影響任何傷害倍率(是否觸發下一次攻擊的資源, 而非攻擊力大小本身)。
      // {n: 目前層數, max: 上限} | null(未曾獲得過任何層時為 null, 惰性建立)。
      this.charge = null;
      this.chargeConsumedThisAtk = 0;  // 批162(禁近似戰役chunk4 A建, 死戰不退A1): 單次普攻觸發次數計數(對應原文「每次普攻後最多觸發5次」——單位是「這一次普攻」而非「這一回合」), 於k==="chargeConsume"每次反應式進入時重置為0(取代舊版chargeConsumedThisRound跨整回合共用計數, 見該處_note)
      // 批28 B1: 守護式反擊(counter.guardFor) —— 「A受擊時, B代為反擊」的方向(如虎衛軍
      // 「我軍主將即將受到普攻時, 副將反擊」), 與 this.counter(持有者自己受擊自己反擊)方向
      // 相反, 掛在「被保護者」(如主將)身上一份清單, 每個元素是{unit(反擊執行者), coef, kind,
      // prob}, 見 applyEffects 的 guardFor 分支與 hit() 內的觸發判斷。與 guardian(傷害轉移
      // 代承)是不同機制, 可並存不衝突。
      this.counterGuards = [];
      // 批J(禁近似令-transfer轉移族): absorbGuards —— redirect.guardFor:"leader" 的登記清單,
      // 對稱 counterGuards(守護式反擊) 但語意是「代為承受這一次普攻傷害本身」而非「代為反擊」
      // (古之惡來「...隨後為我軍主將承擔此次普通攻擊」)。與常駐 guardian(redirect 一般模式,
      // %分擔every hit直到guardDur到期)不同: 這是「僅此一次(已被guardFor鎖定觸發的這次普攻)
      // +可配比例(e.share, 預設1.0=全額)」的單次轉移, 每個 absorbGuards 項每回合最多觸發1次
      // (hitFlags 節流, 同 counterGuards 慣例), 見 applyEffects 的 redirect.guardFor 分支與
      // hit() 內對應判斷。
      this.absorbGuards = [];
      this.tauntBy = null; this.tauntDur = 0;      // 嘲諷: 被嘲諷時強制普攻/單體戰法指向 tauntBy, 剩餘回合
      this.shield = null;                          // 護盾: {amt, dur, undispellable, ctrlImmune} 吸收固定量傷害, 先於兵力扣減; ctrlImmune見k==="shield"分支/rollShieldCtrlImmune()
      // 批61新原語: ctrlImmuneChance —— 「下次受到控制狀態時X%機率(可受scale影響)免疫」的
      // per-instance一次性機率控制免疫(以逸待勞), 與shieldCtrlImmune(護盾存續期間反覆判定,
      // 不消耗)不同: 本欄位在「下一次控制施加嘗試」當下即消耗歸null(不論本次擲骰命中與否,
      // 見rollNextCtrlImmune()/rollCtrlImmuneGate())。{prob,scale,scaleDiv}或null。
      this.ctrlImmuneChance = null;
      // 批159 A建(丹陽兵資源池): _physDmgThisRound(本回合累計造成兵刃傷害, 見damage()尾端
      // 累計/k==="danyangFill"讀取後歸零) + danyangPool(丹陽兵池存量, 僅持有者/caster使用,
      // 隊友身上的preDmgHook.holder引用同一個caster物件, 消費端見damage() hookKind==
      // "resourceMitig")。兩者對絕大多數不涉及丹陽兵的戰鬥零開銷(維持undefined直到首次
      // 寫入, ||0/||undefined短路), 此處顯式初始化純為可讀性。
      this._physDmgThisRound = 0; this.danyangPool = 0;
      // 批61新原語: autoUndispelChance —— 「自身施加的負面狀態有X%機率(可受scale影響)不可被
      // 驅散」(功不唐捐), 施加時(而非資料撰寫時靜態e.undispellable)動態擲骰決定該次施加是否
      // 加上undispellable旗標。現僅接線k==="dot"施加點(見dotEntry構築處rollAutoUndispel()呼叫),
      // 範圍不含amp/mitig/statAdds數值型debuff與stun/silence/disarm/chaos/ambush等控制欄位
      // (後者為裸duration數值, 無per-instance旗標儲存空間, 擴充需結構性改造, 見functionAutoUndispel
      // 定義處詳細技術理由)。{prob,scale,scaleDiv}或null。
      this.autoUndispelChance = null;
      // 批61新原語: teamSplitDur/teamSplitRatio —— 「我軍全體受到傷害時分攤X%傷害」(義心昭烈)
      // 團隊傷害分攤, 對稱既有guardDur(單一固定代承者%分擔)但這裡是N人(當下存活我軍數)平均
      // 分攤, 廣播套用在隊伍全體身上(見k==="teamDamageSplit"分支), 消費端見hit()內
      // applyTeamSplit()。teamSplitDur:剩餘回合數(0=未啟用), teamSplitRatio:分攤比例(已滿級
      // scale, 若適用)。
      this.teamSplitDur = 0; this.teamSplitRatio = 0;
      // 無雙CO批5新原語: ifShieldSurvives 的pending記錄(伏盾反攻「下回合行動前若自身護盾仍
      // 存在, 則對敵軍造成傷害」) —— {coef,n,nMax,kind,nameZh}或null, 見k==="ifShieldSurvives"
      // 分支(設定)/resolvePendingShieldStrike()(消費, fight()主迴圈own_round-before-action掛點)。
      this.pendingShieldStrike = null;
      // 批162(禁近似戰役chunk4 A建, 擊其惰歸A1+A2): pendingElseWatch —— 「自身在下回合行動前,
      // 若受到超過X的傷害則[if分支], 否則[else分支]」的武裝窗記錄, {consumed,elseCoef,
      // elseKind,nameZh}或null。ACTIVE成功發動時由k==="armWatch"效果段設定(見其分支定義);
      // if分支(e.requireWatch閘門的on:"damaged"反應式)命中時設consumed=true(見onHitEffectTacs
      // 效果級派發e.requireWatch判斷式); 窗口到期(u自己下次own_round行動前)由
      // resolveArmedWatch()一次性結算else分支並清除(見其函式定義, 對稱pendingShieldStrike同一
      // own_round-before-action掛點, 但觸發方向相反: 未消耗才fire)。取代批71拆掉的錯誤EV
      // 代打(舊頂層coef恆定每回合40%對全體造成傷害, 完全不檢查「受到>20%兵力傷害」前提)。
      this.pendingElseWatch = null;
      this.block = [];                              // 批22: 次數型格擋(抵禦/警戒同族) —— [{val, n, src}], 消耗順序見 hit(); val=1.0全擋/0.x部分減傷, n=剩餘次數
      this.ammo = {};                               // 批52g: 彈藥計數(高櫓連營) name->剩餘
      this.captured = 0;                            // 批52j: 捕獲(暗箭難防)不可淨化
      this.dodgeProb = 0; this.dodgeDur = 0;        // 規避: 機率完全迴避一次傷害
      this.dodgeDmgType = null;                     // 批G: 規避限定的傷害類型(phys/intel), null=不分類型(向後相容既有全域規避)
      this.surehitDur = 0;                          // 必中: 無視對方 dodge
      this.untargetableDur = 0;                     // 無雙CO批2新原語 k:"untargetable" —— 剩餘回合數, >0時doNormalAttack()的普攻隨機選標池排除此單位(純潔之花「不會被選定為普通攻擊目標」), 對稱既有dodgeDur簡單duration旗標慣例(見k=="untargetable"施放端/decayDurations()到期遞減/doNormalAttack()消費端三處)
      // 批164(禁近似戰役chunk6 pass2, 移花接木A1): activeWindowDur —— 剩餘回合數, >0時代表
      // 「本ACTIVE戰法上次成功發動後的啟動窗仍開啟中」, 供on:"healed"等reactive效果的
      // e.requireActiveWindow閘門(見healedFor()消費端)判斷「這個回合是否處於窗內」, 取代舊版
      // 「每次治療事件各自獨立擲t.rate」的per-event近似(移花接木「發動機率為50%」應是整個
      // 戰法一次性啟動的機率, 非每次治療事件各自50%)。由k=="activeWindow"效果段(見其分支)於
      // ACTIVE本次成功發動、effects[]正常(非reactive)派發時設定, 對稱dodgeDur/untargetableDur
      // 簡單duration旗標慣例(見k=="activeWindow"施放端/decayDurations()到期遞減/
      // healedFor()消費端三處)。
      this.activeWindowDur = 0;
      // 批161(重啟檢查戰役chunk3, 承天靖世A1新原語): disabledTactic/disabledTacticDur ——
      // 「威懾（使目標一個戰法失效，除陣法外）」單一具名戰法失效狀態, 取代舊版誤用silence
      // (計窮=全部主動戰法失效)的過強近似。disabledTactic存放被選中失效的那個戰法物件參照
      // (單一slot, 對應原文「一個戰法」; 非陣列, 每次成功威懾直接覆寫成新選中的目標, 對稱
      // dodgeDur等簡單duration旗標慣例, 但多存一個物件參照供比對)。disabledTacticDur剩餘
      // 回合數, >0時失效; 消費端見主派發迴圈`for (const t0 of u.tactics)`頂端新增的
      // `t0===u.disabledTactic`跳過判斷。施放端(k:"disableOneSkill")從dst.tactics過濾掉
      // cat==="FORMATION"(除陣法外)後隨機挑一個。
      this.disabledTactic = null; this.disabledTacticDur = 0;
      // 批163(禁近似戰役chunk5 pass2, 決水潰城A1新原語): equipDisabledDur —— 「破壞(禁用裝備)」
      // 狀態剩餘回合數, >0時suppressed()對flags.fromEquip標記的stat/amp/mitig條目一律視為
      // 抑制(見k:"destroyEquip"施加端與suppressed()/udFlags新增段落)。逐回合遞減同disabledTacticDur。
      this.equipDisabledDur = 0;
      // 批163(禁近似戰役chunk5 pass2, 潛龍陣A1): treatAsLeaderForEffects —— 「副將可以觸發
      // 戰法的主將效果」旗標, 預設false(向後相容); 由fight()建構完隊伍A/B後統一掃描設定
      // (見 new Unit(...) 呼叫端下方的潛龍陣後處理段), 消費端見isLeaderCtx()定義處。
      this.treatAsLeaderForEffects = false;
      // 批171(潛龍陣沒收分支): leaderStatusRevoked —— 「若我軍主將的任意持有戰法擁有主將
      // 效果, 使其失去該效果且屬性提升值降低為2.5%→5%」旗標, 只可能為true於team[0](真實
      // 主將)本人身上(供subs的treatAsLeaderForEffects毫無交集, 兩旗標各自獨立, 副將能力
      // 不受此影響)。預設false(向後相容); 由fight()建構完隊伍A/B後統一掃描設定(見潛龍陣
      // treatAsLeaderForEffects同款後處理段, tacticHasLeaderEffect()判定集), 消費端見
      // isLeaderCtx()定義處(涵蓋「身份向」全族)與全庫散落「具名向」(ifLeaderIs等)raw消費點
      // 逐一補掛(見各自"批171"註解), k=="stat"+e.multRevoked(潛龍陣自身15%→5%屬性降級)。
      this.leaderStatusRevoked = false;
      // 批164(禁近似戰役chunk6 pass2, 箕形陣A1): subRoleSwapped —— 隊伍級(全體成員同值)開場
      // 一次性硬幣(由fight()建構隊伍A/B後統一掃描設定, 見潛龍陣treatAsLeaderForEffects同款
      // 後處理段), true時who:"sub1"/"sub2"的index1/2互換, 表達「隨機副將防兵刃, 另一名防
      // 謀略」(取代舊版sub1=index1固定防兵刃/sub2=index2固定防謀略的近似)。預設false(向後
      // 相容, 未帶箕形陣的隊伍恆為false, sub1/sub2解析行為不變)。消費端見who==="sub1"/"sub2"
      // dests解析處。
      this.subRoleSwapped = false;
      // 批164(禁近似戰役chunk6 pass2, 結盟A1): allyLock/allyLockDur —— 「選擇一名異性友軍,
      // 持續2回合」的鎖定對象與剩餘回合數(對稱lockTarget鎖定敵方目標的既有慣例, 但方向是
      // 我方友軍且限異性), 由k=="allyLock"效果段於ACTIVE本次成功發動時選定(見其分支), 供
      // healedFor()等reactive通道的e.requireAllyLock閘門(見其消費端)判斷「這次事件的對象是否
      // 剛好是鎖定的那一位」。allyLock為null代表未鎖定或隊中無異性友軍。
      this.allyLock = null;
      this.allyLockDur = 0;
      // 批164(禁近似戰役chunk6 pass2, 神機妙算A1): _castCancelled —— 「令其發動失敗」旗標,
      // 由activeFiredFor()內t.cancelActiveCast消費端於本次主動戰法fire成功但被敵軍反制時
      // 標記為true, 供fight()主迴圈fireTacticExec()呼叫前讀取後跳過本次結算, 讀取後立即
      // 歸位false(見其消費端註解)。
      this._castCancelled = false;
      // 無雙CO批3新原語 k:"noBasicAttack" —— 永久旗標(prep套用一次, 無dur/不衰減), 不進
      // adds/mods等dispelUnit()會掃描的清單, 天然「不可被淨化」(原文明確要求)。消費端見
      // doNormalAttack()頂端, 只跳過「普通攻擊本身」(含連擊/濺射/everyN, 皆普攻直接延伸),
      // 突擊(charge)/主動/反擊不受影響(坐釣鯨鰲「戰鬥中無法發動普通攻擊(無法被淨化)」)。
      this.noBasicAttack = false;
      // 批165(禁近似戰役chunk7 pass2, 裸衣血戰A1新原語, 對稱noBasicAttack): noActive ——
      // 「戰鬥中無法發動主動戰法」永久旗標(prep套用一次, 不進adds/mods等dispelUnit()掃描
      // 清單, 天然不可被淨化)。只擋t0.type==="active"的派發(指揮/被動/突擊/普攻/反擊不受
      // 影響), 消費端見fight()主迴圈active派發前的!u.noActive閘門。
      this.noActive = false;
      // 批70(user抓錯登記): noBasicAttackDur —— k:"noBasicAttack"的限時變體, 對稱既有
      // untargetableDur簡單duration旗標慣例(施放端e.dur存在時走此欄位並取max merge/
      // decayDurations()逐回合遞減/doNormalAttack()消費端與永久版this.noBasicAttack做OR
      // 判定, 見三處消費端)。士別三日「戰鬥前3回合，無法進行普通攻擊」過去誤用k:"disarm"
      // (dur:3)近似, 有三處偏差(可被驅散/佔用真繳械槽位造成敵方繳械白吃免疫/被
      // ifTargetHas:"disarm"誤判), 改用本欄位精確表達「自我限制、非控制狀態」的語意: 不進
      // adds/mods/_ctrl等dispelUnit()掃描清單(天然不可被淨化, 同this.noBasicAttack),
      // 不佔用_ctrl.disarm(敵方真繳械不受影響), targetHas(u,"disarm")正確回傳false。
      this.noBasicAttackDur = 0;
      // 無雙CO批3新原語: blockConsumedCount(全戰鬥單調遞增, 不因block補充/到期而歸零) ——
      // 「累計消耗抵禦次數」計數器, 每次hit()內dst.consumeBlock()真正消耗到一層(非no-op)時
      // +1, 供k=="blockConsumeReact"掛鉤讀取算傷害率(坐釣鯨鰲「傷害率為累計消耗抵禦次數
      // ×52%」)。blockConsumeHooks: 「自身抵禦/警戒被消耗時」反應式清單(對稱preDmgHooks/
      // preAttackHooks既有掛鉤陣列慣例), 每筆{ifEnemyHasStatus, coefPerConsume, kind},
      // 見hit()內consumeBlock()消費端與k=="blockConsumeReact"施放端(applyEffects)。
      this.blockConsumedCount = 0;
      this.blockConsumeHooks = [];
      // 無雙CO批3新原語: shanrangCount(「受禪」累計次數, 達e.threshold即觸發質變後歸零重新
      // 累積, 見k=="shanrang"消費端/co_wushuang.json受禪稱帝_note詮釋揭露) /
      // liWeiChengdiCount(「立魏稱帝」質變觸發總次數, 含擊殺retrigger, 純供verification/
      // 統計觀察用, 不影響戰鬥數學), 見fireLiWeiChengdi()。
      this.shanrangCount = 0;
      this.liWeiChengdiCount = 0;
      // 無雙CO批4新原語: contestRound/contestCount(「角力」動態衰減機率計數器, 見
      // fireContestPre()/preAttackHook新hookKind:"contestPre") —— 掛在光環持有者(caster)
      // 自己身上的『本回合已觸發次數』, 與liWeiChengdiCount等同批既有計數器欄位同慣例,
      // 惰性於own_round變動時比對contestRound並歸零重置(見fireContestPre()詳細docstring)。
      this.contestRound = 0;
      this.contestCount = 0;
      // contestTotalCount: 全戰鬥單調遞增(不隨own_round重置)的「終身觸發總次數」, 對稱
      // liWeiChengdiCount/blockConsumedCount等既有「全戰鬥累計、純供verification/統計觀察
      // 用, 不影響戰鬥數學」計數器慣例——與contestCount(受own_round重置, 驅動機率遞減的
      // 戰鬥數學本身)是不同用途的兩個欄位: 除錯parity腳本時發現, 若只用contestCount在戰鬥
      // 結束當下讀值判斷「這場battle是否曾經觸發過」, 會因contestCount在battle最後一個
      // own_round若剛好0次觸發而遺漏戰鬥中段其實已觸發過的事實(contestCount只反映『最新
      // 一個own_round』的次數, 非全戰鬥累計), 造成端到端統計低估。
      this.contestTotalCount = 0;
      // winTotalCount/loseTotalCount: 對稱contestTotalCount(全戰鬥單調遞增, 不隨own_round
      // 重置)——勝方分支(連擊/破陣/反擊/先攻/必中2~3種)/敗方分支(治療)各自的機率骰命中
      // 總次數(不論之後授予的buff是否已因dur:1到期而消失)。同款除錯動機: 勝方分支授予的
      // 效果dur:1(僅維持1回合), 若靠戰鬥結束當下檢查「目標身上是否還有這些buff」判斷
      // 「是否曾經授予過」, 會因buff早已到期清除而系統性低估(幾乎只能捕捉到battle最後一次
      // 攻擊恰好觸發的個案), 見parity腳本除錯記錄。
      this.winTotalCount = 0;
      this.loseTotalCount = 0;
      // user權威裁決(2026-07-13): 角力的兩次普攻是完整真實普攻(走doNormalAttack()全pipeline,
      // 非單純hit()), 而doNormalAttack()本身會消費tgt.preAttackHooks——若角力第二拍(u反打
      // ally)命中的tgt正是ally本人(角力設計上刻意如此, 見下方fireContestPre), ally身上同樣
      // 掛著(who:"ally"廣播全隊)一份contestPre鉤子, 會遞迴重新呼叫fireContestPre本身。
      // contestBusy: 持有者(caster)層級的重入防護旗標, fireContestPre()一進入(通過機率骰
      // 判定之後)即設true, 兩拍角力結束後(finally)重設回false——「角力內的普攻不再觸發
      // 堅強之花本身」(user裁決)僅擋同一個caster的contestPre自我連鎖, 不影響其餘hookKind
      // (redirectPre/healAllyPre)或其他caster的contestPre(理論上可有多個持有者)。
      this.contestBusy = false;
      this.healblock = 0;                           // 批8: 禁療(healblock) 剩餘回合, >0 時 heal 效果對其無效
      this.huchen = null;                           // 批52d: 虎嗔(將門虎女負面狀態, 可被 dispel debuffs 清除)
      this.whenFired = new Set();                   // 條件觸發(when.rounds/from/until) 已套用效果的戰法(一次性), 依戰法物件去重; 批8: delayedEq(裝備效果級when)共用同一個 Set(效果物件本身去重, 不與戰法物件撞)
      this.scaleLock = null;                        // 批35 B: 「準備階段鎖定」的 scale 縮放值快取, Map<效果物件, scaleOf結果>, 惰性建立(見 lockedScaleOf)
      this.rateScaleLock = null;                    // 批113: 對稱scaleLock, 但鎖rateScaleOf(發動機率縮放)結果, Map<效果物件, rateScaleOf結果>, 惰性建立(見 lockedRateScaleOf/warmPrepScaleLocks)
      // 批42: exploitLayers —— 「持有者對本單位(受害目標)累積的疊層負面buff」計數器, Map<效果
      // 物件, 已疊層數>, 掛在**目標**(受害者)身上而非持有者(與stack/scaleLock等「掛在自己
      // 身上」的既有欄位方向相反, 因為疊層語意是「敵人身上累積的破綻層數」, 不是「自己累積的
      // 增傷層數」)。惰性建立。見傲睨王侯(k:"stat"+e.stackKey/e.maxStacks): 敵軍目標受普攻時
      // 觸發1層(該目標降3%可疊), 用「效果物件」當鍵天然對應「同一張卡的疊層」不會跟其他戰法的
      // stat效果撞鍵; 掛在目標身上則天然對應「疊層只對這個特定目標累積, 不同敵人各自獨立計數」
      // (foesOf(holder)全體共用同一個效果物件, 但各自的 exploitLayers 是自己 Unit 實例上的
      // 獨立Map, 天然不互相干擾)。
      this.exploitLayers = null;
      // 禁近似令-批K: ampLayersById(dynamic_coef_from_counter族) —— k:"amp"+e.stackKey+
      // e.stackId 的字串鍵索引版本(見該分支詳細註解), 惰性建立(null直到第一次疊層才建物件)。
      this.ampLayersById = null;
      this.exploitCapped = null;                    // 批42: 同上, Set<效果物件> —— 記錄該目標「本效果已達maxStacks上限並觸發過onMaxStacks」, 防止之後每次疊層(已封頂不再增加)重複觸發onMaxStacks次數效果(如傲睨王侯「單體破綻全觸發→虛弱+受傷提高」只應在剛好達到15/5層那一次觸發, 非之後同目標若又被攻擊而重複觸發)。
      // 批42: exploitGlobal —— 「持有者(施放者/caster)」視角的跨目標累計觸發次數計數器,
      // Map<效果物件, {n, fired}>, 掛在持有者(而非目標)身上, 對應原文「場上所有破綻觸發後」
      // (15個破綻分布全體敵軍, 不論落在哪個目標身上, 全數觸發完才算數, 與exploitLayers的
      // 「單一目標各自累積到maxStacks」是兩個不同層級的計數, 前者跨目標加總、後者單目標各自
      // 封頂)。fired旗標防止15層全觸發後, 之後同陣營若還有普攻事件持續進來時重複觸發
      // globalEffects(全域效果只應觸發一次, 對應「觸發後」的一次性語意, 非常駐狀態)。
      this.exploitGlobal = null;
      this.healRoundsFired = null;                  // 批15: heal 效果 e.when.rounds(明確列出的特定回合)的「每回合各觸發一次」去重, Map<效果物件, Set<已觸發回合數>>, 惰性建立(見 applyEffects 的 heal 分支)
      this.tacCd = {};                              // 批52: 戰法冷卻 {nameZh: 剩餘回合}
      // 批83: 準備戰法佇列 —— 真實語意「本回合讀條、下回合結算」(威震華夏/刀出如霆/杯蛇等
      // prep:1)。舊版僅「ownRound===1 禁止發動」近似。鍵=戰法物件參考(不可用 nameZh:
      // 自帶+同名傳承會撞 key, 同回合「進準備又立刻結算」)。下個 own_round 無再擲骰直接 fire。
      // skipPrepDur: 錦囊妙計「跳過1回合準備」——>0 時 prep 成功擲骰當回合直接結算並消耗。
      this.prepPending = new Map();
      this.skipPrepDur = 0;
      // 兵書批E0: forcePrepDur —— 謀定後動「無準備主動改需1回合準備」；skipPrepChance —— 疾戰突圍 20% 跳過準備
      this.forcePrepDur = 0;
      this.skipPrepChance = 0;
      this.hitFlags = new Set();                    // 反應式觸發(when.on) 本回合已觸發的戰法, 每回合重置(防無限鏈)
      // 批58: counterFireCount —— counter(反擊)效果級「每回合最多觸發N次」上限(e.maxPerRound)
      // 的計數器, 鍵=counter效果物件本身(同hitFlags慣例, 用物件參考當鍵), 值=本回合(該持有者
      // own_round週期內)已觸發次數。與hitFlags(Set, 只記「有沒有」)不同, 這裡要記「幾次」
      // (maxPerRound可能>1), 故用Map。見hit()內counters消費迴圈與decayDurations()重置。
      this.counterFireCount = new Map();
      // 批64: reactFireCount —— 對稱counterFireCount, 但通用化為「跨k類型/跨反應式派發函式」
      // 皆可共用的e.maxPerRound計數器(鍵=效果物件本身, 值=本回合已觸發次數), 供healedFor()
      // (離月C8圖文不符覆核: 本文「每回合最多觸發5次」, 過去healedFor()只有hitFlags布林節流
      // 死鎖在「每回合最多1次」, 較本文更嚴格, 屬反向圖文不符)首次使用; 未來其餘反應式派發
      // 函式(onHitFor/dealtDamageFor/activeFiredFor/dealtHealFor)若也需要「每回合最多N次」
      // 皆可比照沿用同一個Map, 不需各自另建專屬計數器。
      this.reactFireCount = new Map();
      // 批64: buffExtendCount —— 奉令平虜「此效果每觸發3次」的終身觸發次數計數器(鍵=效果物件
      // 本身, 值=本場戰鬥累計成功觸發(延長)次數), 對稱批62 rateDecayCount「終身不隨回合重置」
      // 慣例(「每觸發3次」是全場累計語意, 非每回合歸零), 見buffedFor()消費端(n % counterEvery
      // === 0時套用e.onEveryN)。與per-target的stackKey(exploitLayers)計數方向不同: 這裡是
      // 「持有者自己這個buff-extend機制被啟動的次數」(舊_todo所稱selfTriggerCount缺口)。
      this.buffExtendCount = new Map();
      // 批62新原語: rateDecayStep族 —— 「該戰法每次發動後, 自身未來發動率永久降低X」的
      // 終身(不隨回合重置)自我遞減計數器, 鍵=ACTIVE戰法物件本身(t0, 同counterFireCount
      // 慣例用物件參考當鍵, 支援多戰法/多持有者各自獨立計數), 值=本場戰鬥累計成功發動次數。
      // 同戰身先「該戰法每次發動後發動率降低10%，但自身速度提升10%→20%」——語意判讀(_note
      // 詳細揭露於tactics_parsed.json): 「自身速度提升」段(effects[]的k:"stat")批26 B2已
      // 確認「自身」=施放者本人、且為單次滿級flat值(非疊加), 與本欄位處理的「發動率降低」
      // 段是並列的兩個獨立子句, 同一主詞(施放者自己), 故本欄位比照掛在施放者(caster/u)
      // 身上, 而非隨機受益隊友。與批4 contestPre的contestCount刻意不同: contestCount「每
      // 回合重置」是因其掛在「即將受到普攻」這種單回合內可能多次觸發的反應式事件上(角力);
      // 而本欄位掛的是ACTIVE戰法本身的「本回合是否發動」判定, 全場每個own_round至多判定
      // 1次, 若採回合重置設計, 遞減值在下一次判定前必已歸零, 「降低10%」將永遠是不可觀測
      // 的no-op——故本欄位刻意設計為終身單調遞增、不隨own_round重置, 見fight()主迴圈
      // fire判定式消費端(baseRate -= rateDecayStep×count)與fire成功後遞增點。
      this.rateDecayCount = new Map();
      // 批125(JS對稱補正, 對稱sgz.py Unit.__init__同批註解): 6個Python-only原語(lockFocus/
      // duel/either/armNormalFollow/extendAllyAppliedDebuff/normalLock)所需的持有者狀態欄位,
      // 過去JS完全缺席(applyEffects從armConsume直接落到strike, 無對應k分支, 見批125診斷)。
      // ratePity: R32(南蠻渠魁ratePity)——鍵=tactic物件本身(對稱sgz.py id(tactic)整數鍵,
      // JS Map原生支援物件鍵更直接), 值=miss時累加的機率補償(見fireTacticExec同批新增消費點)。
      this.ratePity = new Map();
      // focusTarget/ampVsLock: k==="lockFocus"(虎痴)——每回合鎖定一名敵軍, 持有者對其攻擊
      // 額外增傷ampVsLock(見damage()內amp計算新增判斷式)。
      this.focusTarget = null;
      this.ampVsLock = 0.0;
      // armNormalFollow: k==="armNormalFollow"(槍舞如風)——武裝「本回合普攻後追加一次攻擊+
      // 具名疊層」的一次性標記, {coef,kind,stackName,onStackMax,onMaxStat}, 消費端見
      // doNormalAttack()內!u.noBasicAttack區塊之後的新增段落。
      this.armNormalFollow = null;
      // normalLock: k==="normalLock"(陷陣突襲)——「普攻時以rate機率強制鎖定敵方主將」標記,
      // {rate,target}, 消費端見doNormalAttack()選標之前的新增段落。
      this.normalLock = null;
      // 批31 A 修復: 過去只檢查 t.when.on 是否為真(truthy), 未限定具體事件值, onHit() 內部
      // 迴圈也只用 t0.when.on==="attacked" 排除普攻限定的不符情形, 對其餘任何 on 值(包含
      // 批27新增的"dealtDamage"/本批"activeFired")一概放行當成"damaged"處理——潛伏bug,
      // 全庫過去只有 attacked/damaged 兩種 t.when.on 值從未真正暴露, 本批新增 activeFired
      // 後士爭先赴首次踩中(除正確的「自身發動主動戰法觸發」外, 還被 onHit() 誤判成「受擊
      // 觸發」額外多發動一次)。收斂為明確白名單。
      // 批127根治(P0雙引擎數值分歧統籌事故追查, 第2筆): onValues(t)取代裸===比對 —— 舊寫法
      // 「t.when.on === "attacked" || t.when.on === "damaged"」對 t.when.on 為陣列時(如虎侯
      // 批126改成 when.on:["attacked","dealtDamage"]表達OR語意)恆假(陣列與字串===永不相等),
      // 導致虎侯全庫唯一使用陣列on值的戰法從未進入onHitTacs、整個「友軍受普攻時...」機制
      // 靜默失效(fires恆0, 見scratchpad/b127_huhou_js.json實測對照sgz.py on_hit_tacs的_on_in()
      // 陣列感知寫法fires≈8/場)。上方3901行舊註解「全庫沒有任何資料把on寫成陣列」的假設已被
      // 批126打破, onHitTacs卻沒跟著更新——對稱sgz.py on_hit_tacs用_on_in()輔助函式(見1520行)
      // 的既有陣列感知寫法, 這裡改用同檔案既有的onValues(e)(見3902行, 因函式宣告會hoist,
      // 提前於此呼叫合法, 對稱1348行selfReactEffectTacs既有呼叫先例)。
      // 批127根治(P0雙引擎數值分歧統籌事故追查, 第2筆): onValues(t)取代裸===比對 —— 舊寫法
      // 「t.when.on === "attacked" || t.when.on === "damaged"」對 t.when.on 為陣列時(如虎侯
      // 批126改成 when.on:["attacked","dealtDamage"]表達OR語意)恆假(陣列與字串===永不相等),
      // 導致虎侯全庫唯一使用陣列on值的戰法從未進入onHitTacs、整個「友軍受普攻時...」機制
      // 靜默失效(fires恆0, 見scratchpad/b127_huhou_js.json實測對照sgz.py on_hit_tacs的_on_in()
      // 陣列感知寫法fires≈8/場)。上方3901行舊註解「全庫沒有任何資料把on寫成陣列」的假設已被
      // 批126打破, onHitTacs卻沒跟著更新——對稱sgz.py on_hit_tacs用_on_in()輔助函式(見1520行)
      // 的既有陣列感知寫法, 這裡改用同檔案既有的onValues(e)(見3902行, 因函式宣告會hoist,
      // 提前於此呼叫合法, 對稱1348行selfReactEffectTacs既有呼叫先例)。
      this.onHitTacs = this.tactics.filter(t => (t.type === "passive" || t.type === "command") && t.when && onValues(t).some(v => v === "attacked" || v === "damaged"));  // 預篩: 絕大多數單位為空, hit 熱路徑 O(0)
      // 批22: 效果級 e.when.on(急救類反應式治療, 如陷陣營/長健/雲聚影從「受到傷害時XX%機率
      // 獲得治療」) —— 與上面 t.when.on(戰法級, 整個戰法都是反應式)不同: 這類戰法本身有其他
      // 常駐效果(如陷陣營的武力/統率平加)需要在 prep 階段就套用, 只有其中的 heal 效果段是
      // 「受傷當下才觸發」的反應式語意, 不能把整個戰法標成 t.when.on(那樣會連帶讓武力/統率
      // 平加也不在 prep 套用, 語意跑掉)。onHitEffectTacs 收集這類「戰法本身無 t.when, 但至少
      // 一個效果帶 e.when.on」的戰法, onHit() 只讀取/結算符合的個別效果(不影響同戰法其餘無
      // e.when 的效果, 那些已在 prep 由 applyPassives 正常套用)。
      // 批23: 型別放寬含 active —— 過去只認 passive/command(「戰法本身有其他常駐效果, 只有
      // heal段是反應式」的典型模式, 如陷陣營/雲聚影從)。但草船借箭一類 type:"active" 戰法也有
      // 同樣模式(「使我軍獲得急救狀態, 受傷時機率觸發治療」是active發動後掛的一個反應式buff,
      // 不是常駐), 過去完全沒有機制承接, 只能誤把heal當成active發動當下的常駐治療(0分bug)。
      // 放寬後active戰法帶e.when.on的效果同樣走onHit()反應式結算, 該戰法主coef/其餘無when
      // 效果仍照常經由主動擲骰路徑(t0.rate)發動觸發(兩者互不干擾, 見applyEffects內新增的
      // opt.reactive閘門, 確保e.when.on效果不會在active擲骰命中時被重複套用)。
      // 批31 A 修復: 同上(onHitTacs)——過去用 truthy 檢查, 導致帶 e.when.on:"dealtDamage"
      // (批27)的效果(深謀遠慮/白衣渡江/非攻制勝)被誤收進 onHitEffectTacs, 在 onHit() 的效果級
      // 迴圈裡又額外多觸發一次, 與正確的 onDealEffectTacs 觸發路徑重複結算。收斂為明確白名單。
      this.onHitEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && (e.when.on === "attacked" || e.when.on === "damaged")));
      // 狀態疊加語意對齊批: 急救(reactive heal, k==="heal"+when.on)為 NAMED_STATUS 已確認的
      // "unique"(唯一/覆蓋)具名狀態 —— user權威規則: 同單位若有多個來源(戰法/兵書/裝備)
      // 各自獨立掛反應式治療(如陷陣營+青囊書皆授予急救), 全場只應有一個急救實例生效, 不疊
      // 雙倍觸發機率。過去 onHitEffectTacs/onHitEq/onHitBs 三條反應式清單各自獨立蒐集, onHit()
      // 逐一檢查全部候選並各自擲率觸發, 等同「共存」——不符合唯一狀態規則。
      //
      // 狀態疊加精修批(user規則 status_stacking_detail_20260712): 急救 = 「覆蓋+到期回退」
      // (overwrite-with-fallback), 不是前批的「唯一dedup永久丟棄舊來源」——前批在建構時
      // 一次性算出 suppressedNamedStatus(靜態Set, 整場戰鬥固定), 被裁決為「非最新」的來源
      // 整場都不會生效, 即使「最新」來源自己的持續回合窗已經到期; user糾正: 每個施加急救的
      // 來源應各自追蹤(rate/倍率+duration窗), 當前生效的用「最新來源」, 但最新來源到期時,
      // 若有更早來源仍在自己的窗內, 急救不消失、生效rate回退成該更早來源的值, 所有來源都
      // 到期才真正消失(例: 陷陣營3回合(1-3)+第1回合草船覆蓋, 草船到期但陷陣營窗還在→回退
      // 陷陣營rate)。
      //
      // 實作: 建構時只蒐集候選(依 戰法→兵書→裝備 順序, 此順序=優先序/「最新來源」的既有
      // tie-break慣例不變, 見 NAMED_STATUS["急救"].note), 不在此處算出永久suppression集合。
      // 改為 this.suppressedNamedStatus 定義成 getter(見下方 get alive 屬性旁的定義), 每次
      // 存取時依「當下 this.ownRound」動態算出: 由高優先(=清單最後面, 最新)到低優先依序
      // 檢查候選自己的 when(until/from/rounds等既有回合窗欄位, 如陷陣營 when.until:3) 是否
      // 仍在 this.ownRound 內(roundOk), 第一個仍在窗內者即為目前生效者(即使它是較舊來源,
      // 只要更新來源已到期——回退語意), 其餘全部(不論是否在窗內)回傳為suppressed。全部
      // 到期(無人在窗內)則所有候選都算suppressed(全部消失)。onHitFor() 呼叫端沿用既有
      // `holder.suppressedNamedStatus.has(e)` 寫法不必改動即可取得新語意(getter在每次access
      // 時重新計算, 天然反映當下ownRound)。
      // 舊行為相容性: 建構完成當下(ownRound預設0, 尚未開戰)存取本getter, 對「候選的when無
      // 回合窗欄位」(如demo()合成戰法只帶when.on無until/from)的情形, roundOk對「無rounds/
      // from/until/parity/every」的when恆真, 與前批靜態版行為逐位元相同。
      this._healCandidates = [];  // 急救候選效果物件參考, 依 戰法→兵書→裝備 順序蒐集(此順序即優先序)
      for (const _t of this.onHitEffectTacs) {
        for (const _e of (_t.effects || [])) {
          if (_e.k === "heal" && _e.when && (_e.when.on === "attacked" || _e.when.on === "damaged")) this._healCandidates.push(_e);
        }
      }
      for (const _e of this.onHitBs) {
        if (_e.k === "heal" && _e.when && (_e.when.on === "attacked" || _e.when.on === "damaged")) this._healCandidates.push(_e);
      }
      for (const _e of this.onHitEq) {
        if (_e.k === "heal" && _e.when && (_e.when.on === "attacked" || _e.when.on === "damaged")) this._healCandidates.push(_e);
      }
      // 批27 A: on:"dealtDamage" —— 「自身造成傷害時/後」反應式掛鉤(對比 onHitTacs 的
      // attacked/damaged 是「自己受擊」視角, 這裡是「自己打人」視角, 如白衣渡江「造成兵刃
      // 傷害時25%→50%機率使敵軍單體繳械」)。掛在 hit() 傷害結算後對 src(施加傷害的一方)
      // 掃描, 與 onHitTacs/onHitEffectTacs 完全對稱(戰法級 vs 效果級 兩種顆粒度)。
      // dmgType(選填, "phys"/"intel"): 區分「造成兵刃傷害時」vs「造成謀略傷害時」兩種不同
      // 觸發條件(白衣渡江 disarm 段只在兵刃傷害後觸發, silence 段只在謀略傷害後觸發), 沿用
      // amp/mitig 既有 dmgType 欄位命名慣例, 無此欄位視為兩種傷害類型皆可觸發(向後相容)。
      // 批87: onDealEffectTacs 型別白名單補上 "charge" —— 稽核發現奮矛英姿(type:"charge")
      // 的effects[1](k:"stat"+e.stackKey+when:{on:"dealtDamage"})雖已在批K正確重建反應式
      // 疊層結構, 卻因本白名單過去只收 passive/command/active 三型、不含 charge, 導致此效果
      // 從未被收進任何單位的 onDealEffectTacs——dealtDamageFor() 早退閘門(!holder.onDealTacs.
      // length && !holder.onDealEffectTacs.length && !holder.onDealEq.length 時直接return)
      // 與本函式頂端 applyEffects() 的 e.when.on 反應式閘門(非opt.reactive呼叫一律continue)
      // 雙重擋下, 使該效果段自建置以來實質死碼(node trace實測: 持有者自身武力全場8回合恆定
      // 不變, 從未疊層)。與同款「普通攻擊後...疊層」但type=passive的奮突(見其effects[1]
      // disarm+when.dealtDamage, 已透過現行passive白名單正確運作)形成鮮明對照, 確認問題出在
      // 型別白名單而非疊層機制本身。charge型戰法本身透過doNormalAttack()的t.rate擲骰決定
      // 「是否在本次普通攻擊後觸發」, 與被動/指揮/主動三型走同一份onDeal廣播機制並不衝突
      // (doNormalAttack()自身對charge效果的直接呼叫—— 2811行fireChargeOnce()內
      // applyEffects(u,tgt,t,al,fo)——因無opt.reactive早已跳過帶e.when.on的效果段, 不會與
      // 廣播機制重複觸發)。全庫掃描僅奮矛英姿/引弦力戰兩筆charge型戰法帶此結構, 後者為同款
      // 死碼, 一併受益修復(結構相同, 未逐筆覆核其個別數值, 已於批87報告揭露)。
      // 批127根治(同上onHitTacs同款陣列盲點, 見其詳細註解): 虎侯 when.on 陣列同時含
      // "dealtDamage"(對稱sgz.py on_deal_tacs 的 isinstance(...,(list,tuple)) 陣列感知寫法,
      // 見1601行), 這裡同樣改用onValues(t)取代裸===比對。
      this.onDealTacs = this.tactics.filter(t => (t.type === "passive" || t.type === "command") && t.when && onValues(t).some(v => v === "dealtDamage"));
      this.onDealEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active" || t.type === "charge") && (t.effects || []).some(e => e.when && e.when.on === "dealtDamage"));
      // 批31 A: on:"activeFired" —— 「自身成功發動主動(或突擊)戰法時/後」反應式掛鉤(對比
      // onDealTacs 的「造成傷害」視角, 這裡是「戰法本身成功擲骰命中fire」視角, 不要求真的造成
      // 傷害, 如士爭先赴「成功發動自帶主動戰法前，50%機率對敵軍2人造成兵刃傷害」——現行版本把
      // 這條獨立成一個常駐coef+rate的passive戰法, 與「是否真的有主動戰法成功發動」完全脫鉤,
      // 屬v14盲測抓到的「條件觸發簡化為無條件」同族缺口)。掛在 fight() 主迴圈 active/charge
      // 型戰法 fire===true 判定通過後, 對施放者 u 自身掃描其 activeFiredTacs(戰法級)/
      // activeFiredEffectTacs(效果級), 與 onDealTacs/onDealEffectTacs 完全對稱(戰法級 vs
      // 效果級 兩種顆粒度), 只是事件觸發點不同(自身戰法命中 vs 自身造成傷害)。when.timing
      // (選填, "before"/"after"): 統一在 fire 判定通過、實際套用觸發戰法效果之前廣播(貼近
      // before 語意, after 措辭的戰法一律視同無差別, 見 engine_limitations.md 新增節)。
      this.activeFiredTacs = this.tactics.filter(t => (t.type === "passive" || t.type === "command") && t.when && t.when.on === "activeFired");
      this.activeFiredEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "activeFired"));
      // 批58新原語: on:"prepStart" —— 「單位開始準備(進入prep)其自帶準備戰法時」反應式掛鉤
      // (千里走單騎「自身準備發動自帶準備戰法時,有35%→70%機率...」user抓錯: 舊版誤植為開戰
      // prep無條件常駐發動, 見tactics_parsed.json該條_note)。觸發點掛在 fight() 主迴圈既有
      // 「t0.prep && u.ownRound===1」prep gating 判斷式旁(見其呼叫端 prepStart(u)), 對稱
      // activeFired 掛在 fire===true 判定通過後。與 activeFiredTacs/activeFiredEffectTacs
      // 同款戰法級/效果級雙粒度設計, 但比照批43 C on:"healed" precedent「新事件類型不強制一次
      // 補齊所有粒度」—— 目前僅千里走單騎(self)/鋒芒畢露(who:"ally", 見其_todo)兩個消費者
      // 皆為效果級用法, 故只建 prepStartEffectTacs(效果級), 不建 prepStartTacs(戰法級)/
      // prepStartBs(兵書級), 待未來真有戰法需要時再補(同 on:"healed" 現況)。
      // 效果級消費端(見 prepStart() 定義)刻意不像 activeFiredEffectTacs 那樣逐效果各自獨立
      // 擲骰 —— 千里走單騎「獲得洞察並提高武力」+反擊三效果須共用同一次判定(一次70%機率決定
      // 是否三者同時生效, 而非三顆各自獨立骰子近似同一次觸發, 見批2鬼神之女_note「各自獨立
      // 重擲, 近似同一次觸發」的既有較低精度做法——千里走單騎三效果無分支互斥, 可以做到真正
      // 同一次判定, 不比照批2近似), 故消費端對同一戰法內所有when.on==="prepStart"的效果只讀
      // 「陣列中第一個」的rate/rateScale做單一擲骰, 其餘效果不重複寫入rate(見千里走單騎_note)。
      this.prepStartEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "prepStart"));
      // 批43 C: on:"healed" —— 「(自身/我軍/敵軍)受到治療時」反應式掛鉤, 與 onHitTacs(受擊
      // 視角)/onDealTacs(造成傷害視角)/activeFiredTacs(自身發動視角) 完全對稱(戰法級 vs 效果級
      // 兩種顆粒度), 只是事件觸發點改在 heal 效果實際結算(applyEffects 的 k==="heal" 分支,
      // hurt.troop 已扣減傷兵池/回補之後)之後, 對**受治療的那個單位(hurt, 事件的"dst")**
      // 掃描 —— 對稱 onHit 以受擊者為錨點廣播(而非 dealtDamage 以施加者為錨點), 因為本族
      // 全庫候選(權僭九鼎「自身受到治療時+5統率智力, 可疊加」「敵軍受治療時偷取12%」)兩句皆是
      // 「以接受治療的單位」為敘述主詞的receiver-framed語意, 與onHit(以受擊者為主詞)同構。
      // 「自身造成治療效果時」(caster-framed, 如義心昭烈)是相反方向(以施法者/健者為主詞,
      // 對稱dealtDamage), 本次不建caster-framed的第二個事件方向(見engine_limitations.md新增
      // 節說明, 該族維持既有停損近似, 非本次healed事件涵蓋範圍)。批31precedent: 新事件類型
      // 不強制一次補齊裝備/兵書層級掛鉤(activeFired當年也未補onHitEq/onHitBs同款), 此處
      // onHealEffectTacs 僅涵蓋戰法效果層級, 現無資料需要裝備/兵書層級的heal反應式。
      this.onHealTacs = this.tactics.filter(t => (t.type === "passive" || t.type === "command") && t.when && t.when.on === "healed");
      // 批64(離月C8覆核附帶發現的dead-path修復): 篩選條件由嚴格!t.when放寬為
      // !(t.when && t.when.on)(比照批61 onDealHealEffectTacs同款放寬與安全性論證)——
      // 離月(t.when={from:3}, 只該閘控頂層coef「第3回合起謀略傷害」段)與竊幸乘寵
      // (t.when={rounds:[1,3,5,7]}, 只該閘控奇數回合傷害段)兩戰法的效果級on:"healed"監聽
      // 因嚴格篩選被整戰法排除, 反應式heal/mitig段自批K/批M重建以來從未真正觸發過(實跑
      // C8覆核時發現real-unit的onHealEffectTacs為空)。兩戰法本文的healed監聽子句皆無回合
      // 閘門(離月_note早已聲明「heal不受when閘控」的設計意圖), 放寬後恢復本意。安全性:
      // t.when窗口路徑(applyOwnTurnEffects(3))呼叫applyEffects未傳reactive, 內部通用
      // 「非reactive時e.when.on一律跳過」閘門本就排除這些效果; healOnly路徑同樣被該閘門
      // 排除——兩條channel天然互斥不重複觸發, 與批61論證完全相同。事件式t.when(on)仍排除
      // (避免與onHealTacs戰法級清單重複收錄)。
      this.onHealEffectTacs = this.tactics.filter(t => !(t.when && t.when.on) && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "healed"));
      // 批61新原語: on:"dealtHeal" —— 「自身造成治療效果時」反應式掛鉤(caster-framed, 對稱
      // dealtDamage「自己造成傷害時」, 與on:"healed"receiver-framed「自己受到治療時」方向相反,
      // 見批43 engine_limitations.md「義心昭烈需要的是caster-framed方向, healed事件是
      // receiver-framed, 兩者不對應」的既有揭露, 本批補上這個相反方向)。掛在 heal 效果實際
      // 結算(applyEffects 的 k==="heal" 分支, hurt.troop 已回補)之後, 對**施放這次治療的
      // 施法者(caster, 事件的施法者本人)**掃描——對稱dealtDamage以src(造成傷害的一方)為
      // 錨點廣播(而非healed以受治療者hurt為錨點)。
      //
      // 篩選條件刻意用 !(t.when && t.when.on)(而非其餘effectTacs慣例的嚴格!t.when) ——
      // 義心昭烈需要在同一個戰法物件內, 一個效果走本反應式事件(mitig, e.when.on:"dealtHeal"),
      // 另一個效果走戰法級t.when={hpBelow:0.4}的回合視窗一次性觸發(teamDamageSplit)。若嚴格
      // 排除任何t.when存在的戰法(如onDealEffectTacs慣例), 則t.when.hpBelow一設定, 本反應式
      // 事件就再也掃描不到義心昭烈, mitig效果將完全失效(見applyOwnTurnEffects「(3)頂層
      // t.when窗口」呼叫applyEffects時未傳opt.reactive, 該次呼叫內部的通用「非reactive時
      // e.when.on一律跳過」閘門本就會排除mitig效果, 不會與本反應式事件衝突/重複觸發——兩條
      // channel天然互斥, 放寬篩選條件是安全的)。t.when.on(dealtDamage/healed/activeFired等
      // 事件式t.when)仍然排除, 避免與那些戰法級反應式清單(onDealTacs/onHealTacs等)重複收錄
      // 同一戰法。
      this.onDealHealEffectTacs = this.tactics.filter(t => !(t.when && t.when.on) && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "dealtHeal"));
      // 批64新原語: on:"buffed" —— 「(自身/我軍)獲得功能性增益時」receiver-framed反應式事件
      // (奉令平虜「友軍獲得功能性增益時有17.5%→35%機率(受統率影響,主將時20%→40%)延長1回合」
      // 首次落地, 46筆圖文不符稽核B5「實作完成度全庫最低」戰法)。「功能性增益」範圍=引擎具名
      // 增益狀態家族(洞察insight/先攻first/必中surehit/規避dodge/嚴密rigorous/連擊extra/破陣
      // pierce/休整regen/攻心倒戈lifesteal, 對稱countActiveBuffTypes()既有分類學), 刻意排除:
      // (a)純heal(已有獨立on:"healed"事件不重複); (b)amp/mitig/stat等數值型增益(遊戲語境
      // 「功能性增益」指具名狀態, 非數值加成, 對稱弓腰姬addPerBuffType.types既有判讀);
      // (c)block抵禦/警戒(次數型無回合時長, 「延長1回合」語意不適用, 見buffedFor()註解)。
      // 篩選條件比照批61 onDealHealEffectTacs的放寬形式!(t.when && t.when.on)(排除事件式
      // t.when避免與戰法級反應式清單重複收錄, 但容許t.when.hpBelow等回合視窗共存)。
      this.onBuffedEffectTacs = this.tactics.filter(t => !(t.when && t.when.on) && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "buffed"));
      // 批62新原語: on:"enemyLeaderAction" —— 「敵軍主將每回合行動前」反應式掛鉤(威武並昭),
      // 與既有 onHitTacs(受擊視角)/onDealTacs(造成傷害視角)/activeFiredTacs(自身發動視角)/
      // onDealHealEffectTacs(自身造成治療視角) 皆不同錨點: 這裡的觸發時點不取決於「持有者
      // 自己」的任何動作, 而是取決於「持有者的敵方隊伍主將」即將行動這一事件, 見fight()主
      // 迴圈resolveEnemyLeaderAction()呼叫端(掛在每個單位own_round-before-action既有掛點,
      // 對稱resolvePendingShieldStrike, 但檢查主體從「u自己」換成「u的敵方持有者」, 詳見該
      // 函式docstring)。收集「戰法本身無t.when(不走戰法級整段反應式), 但至少一個效果帶
      // e.when.on==="enemyLeaderAction"」的戰法, 供resolveEnemyLeaderAction()逐一結算。
      this.enemyLeaderActionEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "enemyLeaderAction"));
      // 批52h: on:"controlled" —— 友軍被施加控制時反彈(機鑑先識)
      this.onCtrlEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => e.when && e.when.on === "controlled"));
      // 禁近似令-批L: on:"dmgThreshold"(自身累計受傷達門檻)/on:"ctrlImmune"(自身免疫控制事件)
      // —— 一身是膽「每次免疫控制狀態後或每次累計受最大兵力7%傷害後...」需要的兩個新反應式
      // 事件, 純自身視角(不做ally/enemy跨隊廣播, 現無資料需要, 見fireSelfReactive註解), 故
      // 用單一預篩陣列(selfReactEffectTacs)涵蓋兩者, 由呼叫端(fireSelfReactive的onName參數)
      // 決定要精確比對哪一個事件名。onValues(e)把e.when.on正規化成陣列(單一效果可同時掛兩個
      // 事件名, 共用同一份stackKey疊層計數, 見k==="critUp"+e.stackKey消費端, 對稱既有
      // e.eitherK/e.ifLeaderIs的字串或陣列慣例)。
      this.selfReactEffectTacs = this.tactics.filter(t => !t.when && (t.type === "passive" || t.type === "command" || t.type === "active") && (t.effects || []).some(e => onValues(e).some(v => v === "dmgThreshold" || v === "ctrlImmune")));
      this.lockedTargets = new Map();               // 批12 ModeG: lockTarget:true 戰法的鎖定目標, 鍵=戰法物件本身(同一戰法物件跨回合重用同一 Map)
      // 批16: 原語擴充包 —— 新增狀態欄位(現有資料無新欄位, 皆維持0/null預設值, 行為零變化)
      this.atkCount = new Map();                     // everyN: 自身普攻次數計數器, 鍵=戰法物件本身(同一戰法物件跨回合重用同一 Map)
      // 批145(重啟檢查戰役chunk1): atkedNCount —— 「被攻擊次數」計數器(方向與atkCount相反,
      // 見tickAtkedN()), 鍵=效果物件本身(非戰法物件, 因同一戰法可能有多個各自獨立計數的
      // effects段)。南蠻渠魁「自身受到7次普攻後進入1回合震懾狀態」發現e.when.everyN欄位資料
      // 已存在(批126寫入)但engine.js/sgz.py從未真正消費(onHitFor()/on_hit_for()的
      // onHitEffectTacs段落完全未讀取此欄位, 導致該效果實際上以t.rate=0.49的機率「每次」受
      // 普攻都可能觸發震懾, 而非精確的「恰好第7次」, 嚴重偏離原文語意)。
      this.atkedNCount = new Map();
      // 皇馬槍定稿: jiuJiUntil —— 急救授予窗(草船借箭等 active 成功發動後掛在受益單位上)。
      // 語意: 該單位 ownRound 在 jiuJiUntil 以內(含)時, 可被 requireJiuJi 的反應式 heal 放行;
      // 0 表示未授予。相二 ownRound(非全局 CUR_R)。
      this.jiuJiUntil = 0;
      this.immune = [];                              // immuneTo: [type, dur] 陣列(單項控制免疫, 對比 insight 全免); O(小陣列)線性掃描, 資料上每單位條數<5
      // 禁近似令-批L: dmgAccum —— 自身累計受傷計數器(全戰鬥單調遞增, 不因治療/傷兵池消耗
      // 而回退, 與this.wounded[可被治療消耗的池]是不同語意的兩個獨立計數)。一身是膽「每次
      // 累計受最大兵力7%傷害後」需要跨事件持續累加再偵測門檻跨越次數, 見bumpDmgAccum()。
      this.dmgAccum = 0;
      this.hpBelowFired = new Set();                 // hpPct: when.hpBelow(一次性, 首次跨越即觸發) 已觸發的戰法, 依戰法物件去重
      this.fakeReportDur = 0;                        // fakeReport(偽報): 剩餘回合數, >0 時指揮/被動 coef 擲骰段與 onHit 反應式觸發受抑制(prep已套用效果不回收)
      // 批115新原語: healOverflowAccum —— 自身累計「造成溢出治療量」計數器(全戰鬥期間累計,
      // 不隨回合重置; 對稱dmgAccum「累計受傷」的姊妹欄位但方向相反: 這裡計的是「自己身為
      // 施療者時, 因傷兵池已空或目標已滿編而被浪費掉的治療量」, 即heal效果want-actual差值),
      // 供k=="overflowStrike"(離月「第3回合起自身行動後對敵軍單體造成謀略傷害, 受自身造成
      // 溢出治療量影響, 觸發後重置累計進度」)消費: 每次caster自己的heal效果結算(applyEffects
      // k=="heal"分支)或regen逐回合tick(dotSettle())時累加, overflowStrikeFor()於own_round
      // 行動結算尾讀取後歸零, 見該處呼叫端。全域欄位(非離月專屬), 供未來其餘「溢出XX量」戰法
      // 共用同一累計原語。
      this.healOverflowAccum = 0;
      // 批147(飛熊軍, 重啟檢查chunk3): healDoneAccum —— 自身累計「實際造成的治療量」(actual
      // 本身, 非healOverflowAccum的浪費/溢出量), 供k=="overflowStrike"新增accumScope:
      // "teamHeal"模式消費(飛熊軍「受我軍全體累計造成治療量影響」是team-wide總治療量, 非
      // 離月式self-only溢出量): 觸發時對alliesOf(u)逐一加總healDoneAccum, 成功觸發後歸零
      // 全隊。全域欄位(非飛熊軍專屬)。
      this.healDoneAccum = 0;
      // 批172(麾軍結陣): dmgDoneAccum —— 自身累計「實際造成的兵刃傷害量」(kind==="phys"專屬,
      // 對稱healDoneAccum但方向為傷害/攻擊側而非治療側), 全戰鬥期間累計、不隨回合重置(對比
      // _physDmgThisRound是丹陽兵專屬的「本回合」累計, 每回合讀取後歸零, 語意/生命週期皆不同,
      // 兩者各自獨立, 互不干擾)。供burstActionFor()「隨機對敵方單體造成兵刃傷害(受我方全體
      // 已造成兵刃傷害影響)」消費: team-wide逐盟友加總後代入縮放公式, 見damage()尾端累計點/
      // burstActionFor()定義處docstring。刻意不歸零(本文「受...影響」為讀取型縮放修飾語,
      // 未見「消耗/重置」字樣, 與飛熊軍healDoneAccum(teamHeal)「觸發後明文重置」不同, 見
      // burstActionFor()詳細取捨說明)。全域欄位(非麾軍結陣專屬, 供未來其餘「累計造成兵刃
      // 傷害」戰法共用)。
      this.dmgDoneAccum = 0;

    }
    // 狀態疊加語意對齊批: counter 向後相容捷徑 —— 反擊已改為 this.counters(清單, 支援多實例
    // 並存, 見建構子內對應欄位註解與 applyEffects k==="counter" 分支/hit() 消費端), 但既有
    // 測試/呼叫端可能沿用 `u.counter = {...}`(直接賦值單一物件) / `u.counter == null`(讀取)
    // 這類舊寫法。此 getter/setter 讓舊寫法繼續運作(讀: 回傳 counters[0] 或 null; 寫: 整個
    // 取代 counters 為單一實例清單, 對稱舊行為「賦值即覆蓋」)。正式套用路徑(戰法/兵書/裝備
    // 效果實際生效時)一律走 upsertNamedStatus(this.counters, ...), 不透過此 accessor, 也不
    // 建議新程式碼呼叫 setter(會直接清空既有多實例, 與"multi"共存語意衝突, 僅供測試/一次性
    // 初始化情境使用)。
    get counter() { return this.counters.length ? this.counters[0] : null; }
    set counter(val) { this.counters = val == null ? [] : [Object.assign({}, val)]; }
    get alive() { return this.troop > 0; }
    // 狀態疊加精修批(user規則 status_stacking_detail_20260712): 急救「覆蓋+到期回退」的
    // 動態裁決 —— 見建構子內 this._healCandidates 蒐集處的完整規則說明。每次存取都重新
    // 掃描 this._healCandidates(高優先/最新在清單尾端), 找出當下(this.ownRound)第一個仍
    // 在自己when窗內(roundOk)的候選當作「目前生效者」, 其餘一律回傳為suppressed(含窗外
    // 的舊來源與非目前生效者的候選)。全部到期(無人在窗內)則所有候選皆suppressed。回傳一個
    // 新建的 Set(每次存取即時計算, 非快取——候選數量通常<=3, 對onHitFor()的呼叫頻率而言
    // 成本可忽略), 供既有 `holder.suppressedNamedStatus.has(e)` 呼叫慣例不必改動。
    get suppressedNamedStatus() {
      let activeE = null;
      for (let i = this._healCandidates.length - 1; i >= 0; i--) {
        const cand = this._healCandidates[i];
        if (roundOk({ when: cand.when || {} }, this.ownRound)) { activeE = cand; break; }
      }
      return new Set(this._healCandidates.filter(c => c !== activeE));
    }
    // 批18: fakeReport(偽報) 期間, 來源為「自己的指揮/被動戰法」(src ∈ cmdPassiveSrcs) 的條目
    // 暫停參與計算(到期自動恢復, 不刪除條目本身 —— 條目仍在 adds/mods/statAdds 陣列裡, tick()
    // 到期照舊遞減/移除, 只是這裡讀取時跳過)。src 為 null/undefined(兵書/裝備/緣分/其他來源)
    // 或不在 cmdPassiveSrcs 中(隊友戰法/傳承戰法皆有各自 nameZh, 但這裡只關心「自己」的指揮/
    // 被動, 傳承戰法若也是 command/passive 型態一樣會被記入 cmdPassiveSrcs, 符合 user 描述的
    // 「指揮/被動戰法」泛用語意, 不分自帶/傳承)不受影響。
    // 批24: src 可能帶「:尾碼」區分同源多條目(rateup 的 :prepOnly/nativeOnly、dmgType 的
    // :phys/:intel, 見 pushAdd 呼叫端), 但 cmdPassiveSrcs 只存純戰法名(nameZh, 不含尾碼)。
    // 比對前先去除尾碼(取第一個':'之前的部分)還原成純戰法名, 避免帶尾碼的 src 永遠比對不到
    // cmdPassiveSrcs、讓偽報(fakeReport)抑制對這類條目完全失效(修正批16 rateup/chargeup
    // 尾碼慣例引入時就存在的潛在比對錯位, 批24新增的 dmgType 尾碼沿用同一約定一併受益)。
    // 批103: flags(可選, 第2參數, 向後相容既有全部呼叫點) —— 施放者歸因升級: suppressed()
    // 現為「持有效果的單位自己偽報」(舊路徑, 名稱比對) 與「施放者(可能是另一個單位)偽報」
    // (新路徑, 物件參照比對) 的統一查核點。新路徑優先判定(cross-unit, 不論持有者是誰,
    // flags.srcTacType 為 "command"/"passive" 且 flags.srcCaster 當下偽報中即暫停——明確
    // 排除"active"/"charge"來源, 對稱user裁決「偽報只禁指揮/被動」, 不能只查srcTacType
    // truthy否則主動/突擊來源也會被誤擋); 條目未帶新歸因欄位(flags缺或無srcTacType, 如
    // 虎嗔/counterGuard等未經applyEffects t.type閘門的直接pushAdd呼叫, 見批103_note)時退回
    // 舊路徑(僅認「持有者自己」的cmdPassiveSrcs比對), 不使既有行為回歸。
    suppressed(src, flags) {
      if (flags && (flags.srcTacType === "command" || flags.srcTacType === "passive") && flags.srcCaster && flags.srcCaster.fakeReportDur > 0) return true;
      // 批163(禁近似戰役chunk5 pass2, 決水潰城A1新原語): 破壞(禁用裝備) —— 統一查核點, 對稱
      // 上一行既有偽報抑制設計原則(同一函式、同一批呼叫端, 只是換一組來源判準)。**不可**用src
      // 比對(裝備批次呼叫的合成t無nameZh, src恆為null——見applyEffects()「const src = t.nameZh
      // || null」註解「兵書/裝備/緣分無nameZh → null」, 若沿用src比對本判斷永遠不會命中, 曾在
      // 開發階段實測踩坑發現此陷阱)。改讀flags.fromEquip(見applyEffects() udFlags單點注入,
      // 讀自e本身的_eqNm——effect層級, 不受batch層級t.nameZh缺席影響)。
      if (flags && flags.fromEquip && this.equipDisabledDur > 0) return true;
      if (!src || this.fakeReportDur <= 0) return false;
      const base = src.includes(":") ? src.slice(0, src.indexOf(":")) : src;
      return this.cmdPassiveSrcs.has(base);
    }
    eff(stat) {
      if (this.swap && (stat === "force" || stat === "intel")) stat = stat === "force" ? "intel" : "force";
      let v = this[stat];
      for (const [s, add, , src, flags] of this.statAdds) if ((s === stat || s === "all") && !this.suppressed(src, flags)) v += add;  // 裝備平加(獨立階段, 在陣營/兵種營後、戰法乘算前)
      for (const [s, m, , src, flags] of this.mods) if ((s === stat || s === "all") && !this.suppressed(src, flags)) v *= m;
      // 禁近似令-批K: this.stack.statField/statPerVal(dynamic_coef_from_counter族) —— 對稱
      // amp() 讀 this.stack.per×this.stack.n 的既有寫法, 供 k:"stat"+e.fromStack 註記的
      // 「stat屬性隨同一枚stack計數器動態成長」(弓腰姬, 見其註冊端註解), 即時讀取當下層數,
      // 天然跟隨stack.n逐回合變化同步, 不需要每回合重新pushStatAdd。
      if (this.stack && this.stack.statField === stat) v += (this.stack.statPerVal || 0) * this.stack.n;
      return v;
    }
    // 批24 D2: dmgType(可選) —— 只加總「該條目未宣告 dmgType, 或宣告的 dmgType 與呼叫端指定
    // 的 dmgType 相符」的項目, 供 amp/mitig 依「兵刃/謀略」傷害類型過濾(見 damage() 呼叫端)。
    // dmgType 省略(undefined)時完全維持原行為(不分類型全部加總), 向後相容全庫既有未帶
    // dmgType 的 amp/mitig 資料。
    // 批28 B3: isNormal(可選) —— 只加總「該條目未宣告 normalOnly, 或宣告 normalOnly 且本次
    // isNormal 為 true」的項目, 供 amp 表達「僅普攻傷害提升」(見至柔動剛)。未傳(undefined,
    // 如dot/counter/settle等非普攻傷害路徑)時安全側不套用 normalOnly 加成。
    // 批31 A: isActive(可選, 對稱於 isNormal) —— 只加總「該條目未宣告 activeOnly, 或宣告
    // activeOnly 且本次 isActive 為 true」的項目, 供 amp 表達「僅主動戰法傷害提升」(如
    // 士爭先赴「提高自帶主動戰法傷害」)。未傳(undefined)時安全側不套用 activeOnly 加成。
    // 批40 B: isCharge(可選, 尾端新增, 向後相容) —— 對稱 isActive, 供 amp 表達「僅突擊戰法
    // 傷害提升/降低」(一鼓作氣/藏刀「突擊戰法造成傷害提升/降低」)。批31 A 原本把「突擊」
    // 傷害也標記 isActive=true(見 fight() 主迴圈突擊擲骰呼叫點), 誤將「主動戰法」與「突擊
    // 戰法」兩個game機制上互斥的分類(士爭先赴明確是「自帶主動戰法」, 不含突擊; 一鼓作氣/
    // 藏刀明確只講「突擊戰法」, 不含主動)混為一談——本批修正呼叫點改傳 isCharge, isActive
    // 維持只在真正 t.type==="active" 時為 true(見下方呼叫點修正)。
    // 批159(禁近似令chunk1 A建): isNative(可選, 尾端新增, 向後相容既有全部呼叫點) —— 對稱
    // isActive/isCharge, 供 amp 表達「僅自身自帶(native)戰法造成的傷害生效」(功不唐捐「自身
    // 自帶主動戰法傷害提升」)。與 addbonusFor() 既有的 nativeOnly(依「本次擲骰判定發動率的
    // 戰法t」判斷) 不同維度: addbonus() 這裡依「造成本次傷害的具體戰法是否為caster自帶」判斷,
    // 呼叫端(damage()→hit()/Unit.amp())沿同一條「isActive」既有傳遞鏈補傳t.native, 未傳
    // (undefined)時安全側不套用nativeOnly加成(與isActive/isCharge同一慣例)。
    addbonus(kind, dmgType, isNormal, isActive, isCharge, dotStatus, isNative) {
      let s = 0;
      let consumed = null;  // 批159 A建(勇者得前): consumeOnUse 待移除清單, 見下方註解
      for (const a of this.adds) {
        if (a[0] !== kind) continue;
        const f = a[4];
        if (this.suppressed(a[3], f)) continue;
        if (dmgType && f && f.dmgType && f.dmgType !== dmgType) continue;
        if (f && f.normalOnly && isNormal !== true) continue;
        if (f && f.activeOnly && isActive !== true) continue;
        if (f && f.chargeOnly && isCharge !== true) continue;
        if (f && f.nativeOnly && isNative !== true) continue;  // 批159 A建: 功不唐捐
        // 禁近似令-批L: dmgFromStatus(僅amp) —— 帶此限定的條目只在本次傷害是「dot結算且其
        // 具名狀態在清單內」(dotStatus命中f.dmgFromStatus)時才計入, 一般傷害路徑(dotStatus
        // 未傳/undefined)一律跳過這類條目, 見才辯機捷。
        if (f && f.dmgFromStatus && !(dotStatus && f.dmgFromStatus.includes(dotStatus))) continue;
        s += a[1];
        // 批159 A建(勇者得前): consumeOnUse(僅k==="amp") —— 「下一個主動戰法傷害提升」
        // one-shot語意: 本條amp通過以上全部過濾(含activeOnly:true, 保證isActive===true才
        // 走到這裡)、確定真正計入本次主動戰法傷害後即視為「已用掉」, 標記待移除(不可在
        // for...of迭代中直接splice this.adds, 故先收集、迴圈結束後統一過濾清除)。取代舊版
        // dur:2「賭時序」近似(tick()先於下回合active結算導致dur:1必過期, dur:2又會連帶
        // 增幅次回合普攻與非「下一個」的後續主動戰法, 見tactics_parsed.json勇者得前._note)。
        if (kind === "amp" && f && f.consumeOnUse && isActive === true) (consumed || (consumed = [])).push(a);
      }
      if (consumed) this.adds = this.adds.filter(a => !consumed.includes(a));
      // 批161(重啟檢查戰役chunk3, 形一陣A2): decay.target包含"mitig"時, 受到傷害降低(mitig)
      // 也隨同一份decay倒數曲線遞減(取代舊版「輸出遞減+受到傷害flat不遞減」的不對稱近似,
      // 形一陣「造成及受到傷害降低30%,此效果每回合降低10%」兩者應同曲線)。用獨立mitigV0
      // (而非沿用decay.v0本身正負號)——decay.v0對amp是負值(降低自身輸出), mitig方向相反
      // (正值=降低受到傷害), 兩者物理意義不同不可共用同一個帶號數值, 避免符號誤用需額外
      // 心算轉換, 資料直接寫兩個獨立的正確符號值更不易出錯。
      if (kind === "mitig" && this.decay && (this.decay.target || []).includes("mitig")) {
        s += (this.decay.mitigV0 ?? 0) * this.decay.left / this.decay.total;
      }
      // 批164(禁近似戰役chunk6 pass2, 符命自立A1): decay.target包含"critUp"時, 會心/奇謀機率
      // 隨同一份decay倒數曲線遞減——取代舊版「decay預設target:["amp"]誤把玉璽『提高會心/奇謀
      // 機率』表達成必中的輸出增傷(amp)」的機制錯位(見符命自立資料_note詳述, k==="decay"
      // 分支不再對本戰法帶target:["amp"])。critUpV0(獨立正值, 對稱decay.mitigV0慣例)不分
      // dmgType(phys會心/intel奇謀共用同一份滿級值與同一條遞減曲線, 對應原文「100%會心...及
      // 奇謀機率...每回合逐漸降低」一體適用兩者), 故不判斷呼叫端傳入的dmgType, 兩種傷害類型
      // 的critUp呼叫皆會計入此加成。
      if (kind === "critUp" && this.decay && (this.decay.target || []).includes("critUp")) {
        s += (this.decay.critUpV0 ?? 0) * this.decay.left / this.decay.total;
      }
      return s;
    }
    // rateup/chargeup 專用: 依戰法 t 的 prep/native 屬性, 只加總「修飾旗標吻合」的 adds 項。
    // adds[4] = flags({prepOnly,nativeOnly,inheritedOnly}|undefined, 見 pushAdd)。無旗標
    // (undefined/{}) 的加成一律計入(如虎豹騎的 chargeup 沒有 prepOnly/nativeOnly 限制)。
    // 批8: inheritedOnly(nativeOnly 反向) —— 只加「非自帶」(傳承)戰法, 如竭力佐謀「非自帶
    // 主動戰法發動率+100%」; !t.native 即傳承(Unit 建構時自帶戰法才標 native:true)。
    addbonusFor(kind, t) {
      let s = 0;
      for (const a of this.adds) {
        if (a[0] !== kind) continue;
        const f = a[4];
        if (this.suppressed(a[3], f)) continue;
        if (f && f.prepOnly && !t.prep) continue;
        if (f && f.nativeOnly && !t.native) continue;
        if (f && f.inheritedOnly && t.native) continue;
        s += a[1];
      }
      // 批125: stack.stackTo(陷陣突襲「stack累積轉為chargeup, 非傷害amp」)——見k==="stack"
      // 分支/amp()新增not stackTo判斷式。stackTo為泛用重定向(非寫死"chargeup"), 任何以
      // addbonusFor(kind,...)讀取的加成種類(現行rateup/chargeup)皆可作為redirect目標, 對稱
      // sgz.py addbonusFor同批新增段落。
      if (this.stack && this.stack.stackTo === kind) s += this.stack.per * this.stack.n;
      // 批164(禁近似戰役chunk6 pass2, 符命自立A2): decay.target包含"rateup"時, 主動戰法發動率
      // 加成也隨同一份decay倒數曲線遞減(玉璽「主將時提高自身主動戰法發動機率...每回合逐漸
      // 降低」)。prepOnly(準備戰法, t.prep真)/非prepOnly(一般主動戰法)兩個滿級值不同(本戰法
      // 25%/35%), 各自獨立欄位(decay.rateupV0/rateupPrepV0, 對稱decay.mitigV0既有慣例)依
      // t.prep決定讀哪一個。leader-only限定已在k==="decay"建構時依isLeaderCtx(caster,allies)
      // 判斷只在真為主將時才寫入這兩個欄位(非主將時undefined, ??0短路為0, 見其建構處註解),
      // 不可對整個decay效果掛e.ifLeader(會連坐擋掉本應對全員生效的critUp遞減)。
      if (kind === "rateup" && this.decay && (this.decay.target || []).includes("rateup")) {
        const rv0 = t.prep ? (this.decay.rateupPrepV0 ?? 0) : (this.decay.rateupV0 ?? 0);
        s += rv0 * this.decay.left / this.decay.total;
      }
      return s;
    }
    // 同來源(戰法名)同種效果預設刷新而非疊加。批52 maxStack: 允許同 src 追加至多 N 層。
    // src=null/undefined(兵書/裝備/緣分, 開戰只套一次) 不做去重, 維持原行為。
    // 批64: 回傳寫入的entry陣列(過去無回傳值, 全部既有呼叫端皆不讀取回傳值, 零回歸)——供
    // buffedFor()(奉令平虜「延長1回合」)取得剛寫入的加成條目直接entry[2]+=1延長剩餘回合;
    // maxStack滿層refresh路徑回傳same[0](該來源第一層, 延長語意上任一層皆等價代表)。
    pushAdd(kind, val, dur, src, flags, maxStack) {
      // 批121防線: Number.isFinite守衛 —— 國之楨榦valPerEnemyCmdPassive×批114 scaleAtPrep
      // 互動追查(effDesc顯示層NaN, 見其修復處docstring)暴露「資料/計算式若疏漏可能讓NaN流入
      // pushAdd」的風險面, 即使本次確認實際套用路徑(applyEffects k==="mitig"分支mv計算式)
      // 本身正確、未受污染(sgz.py斷言#393c/d已驗證), 仍在this.adds寫入的唯一入口補通用防線:
      // addbonus()逐條`s += a[1]`對NaN零抵抗——一旦寫入, 同kind(如全部mitig)全數永久NaN化,
      // 且每回合重新套用同一效果亦不會自癒(NaN+任何數仍是NaN), 危害面遠大於單次顯示錯字。
      // 非有限值(NaN/±Infinity/undefined轉數字後皆非finite)時不寫入this.adds(對戰鬥結果零
      // 影響, 即完全攔截), 只留TRACE警告行(戰報可見, 非靜默吞錯, 供debug循線)。回傳與正常
      // 路徑同形狀的entry(kind/val/dur/src/flags五元陣列, 但未實際push進this.adds的detached
      // 物件)供既有呼叫端(如「連擊」/「破陣」buffedFor回呼直接entry[2]+=1)解構安全, 不因
      // 回傳null/undefined引發連鎖TypeError(見docs/engine.js k==="extra"/"pierce"分支bEnt
      // 用法, 對稱sgz.py push_add同批防線, 兩引擎一致)。
      if (!Number.isFinite(val)) {
        if (TRACE) lg(`　⚠ ${this.nm} pushAdd防線攔截: kind=${kind} src=${src || "?"} val=${val}(非有限值, 未寫入this.adds)`);
        return [kind, val, dur, src, flags];
      }
      if (src) {
        const same = this.adds.filter(a => a[0] === kind && a[3] === src);
        if (maxStack) {
          if (same.length >= maxStack) { for (const a of same) a[2] = Math.max(a[2], dur); return same[0]; }
        } else this.adds = this.adds.filter(a => !(a[0] === kind && a[3] === src));
      }
      const entry = [kind, val, dur, src, flags];
      this.adds.push(entry);
      return entry;
    }
    pushMod(stat, mult, dur, src, flags, maxStack) {
      if (src) {
        const same = this.mods.filter(m => m[0] === stat && m[3] === src);
        if (maxStack) {
          if (same.length >= maxStack) { for (const m of same) m[2] = Math.max(m[2], dur); return; }
        } else this.mods = this.mods.filter(m => !(m[0] === stat && m[3] === src));
      }
      this.mods.push([stat, mult, dur, src, flags]);
    }
    pushStatAdd(stat, add, dur, src, flags, maxStack) {
      if (src) {
        const same = this.statAdds.filter(a => a[0] === stat && a[3] === src);
        if (maxStack) {
          if (same.length >= maxStack) { for (const a of same) a[2] = Math.max(a[2], dur); return; }
        } else this.statAdds = this.statAdds.filter(a => !(a[0] === stat && a[3] === src));
      }
      this.statAdds.push([stat, add, dur, src, flags]);
    }
    // 批22: block(次數型格擋, 抵禦/警戒同族) —— 與 shield/mitig 語意不同: 不是持續減傷/固定量
    // 吸收池, 而是「剩餘次數」計次器, 每次受擊消耗1次(而非按傷害量扣減), val=1.0時完全格擋
    // 該次傷害、val=0.x時該次傷害打折(如警戒 -75.35%≈val:0.7535)。
    //
    // 狀態疊加精修批(user規則 status_stacking_detail_20260712 + 追加修正, coordinator訊息
    // 2026-07-12): 引擎既有慣例(NAMED_STATUS["抵禦"]既有註解/describeEffect顯示)以
    // val>=1.0 為「抵禦」(全擋)、val<1.0 為「警戒」(部分減傷)的判準——user明確裁決兩者疊加
    // 語意不同, 不再共用同一套「同源疊次數」規則:
    //   - 警戒(val<1.0): 累積(accumulate) —— 新施加的次數加總到現有(不論同源或不同來源皆
    //     計入總可用次數; 同源同值仍合併進同一筆, 不同來源/不同值各自成一筆, 兩者在
    //     consumeBlock() 消耗時皆先進先出逐筆扣減, 總「目前可用次數」等於全部筆數總和)。
    //   - 抵禦(val>=1.0): **「有剩餘次數時新施加不補不刷」**(user追加修正, 更正本批較早
    //     版本誤植的「取代成最新值」寫法) —— 身上已有抵禦次數(同dmgType的既有格擋層總數
    //     >0)時, 新施加的抵禦**完全被忽略**(不覆蓋/不補充/不刷新, 現有次數原封不動, 如
    //     身上剩1次, 折衝禦侮再給2次仍維持1次不變); 只有現有次數已耗盡(0, 含從未施加過)
    //     時, 新來源的次數才真正生效(直接套用其值)。例外: 持有者當下處於「嚴密」狀態
    //     (this.rigorous>0, 赴湯蹈火戰法施加)時, 改為累積(與警戒同規則: 同源同值合併,
    //     不同來源各自並存加總)。
    // 批G: dmgType(可選, 尾端新增, 向後相容既有全部呼叫點)—— 對稱 amp/mitig 既有的 dmgType
    // 過濾慣例(批24 D2), 限定此格擋只對該類型(phys/intel)傷害生效, 省略時維持原行為(不分
    // 類型, 任何傷害皆可消耗, 如「抵禦」「警戒」既有全域格擋)。榮光「受到謀略傷害時, 有4%
    // 機率完全免疫此次傷害」需要限定只對 intel 傷害生效, 過去 block 無此過濾維度。
    // 無雙CO批3新原語: roundExpireAt(可選, 尾端新增, 向後相容既有全部呼叫點) —— 「持續N回合,
    // 過期未消耗則作廢」的計時型格擋(坐釣鯨鰲「獲得1次抵禦, 持續1回合」)。與既有block預設
    // 「不限時, 持續到被消耗為止」(機鑑先識等全庫既有資料)語意並存不衝突: 只有帶此欄位的
    // entry才受 expireTimedBlocks() 清理(見其定義處docstring技術理由: 為何用「相一全局
    // round-start」而非既有decayDurations()逐單位掛點), 省略(undefined)時完全維持原行為。
    pushBlock(val, n, src, dmgType, roundExpireAt) {
      const isDeflect = val >= 0.999;  // 抵禦(全擋) vs 警戒(部分減傷), 對稱既有 TRACE/describeEffect 顯示判準
      if (isDeflect && this.rigorous <= 0) {
        // 抵禦, 非嚴密: 有剩餘(同dmgType既有格擋層總次數>0)時新施加完全忽略; 歸零時才
        // 真正套用新來源的次數。
        const existingN = this.block.reduce((s, b) => s + (b.val >= 0.999 && b.dmgType === dmgType ? b.n : 0), 0);
        if (existingN > 0) return;               // 仍有剩餘: 新施加的抵禦不補不刷, 忽略
        this.block.push({ val, n, src, dmgType, roundExpireAt });
        return;
      }
      // 警戒(恆累積), 或 抵禦+嚴密(例外改累積): 同源同值合併次數(貼合原文「總次數」疊次
      // 語意), 不同來源/不同值各自新增一筆並存(consumeBlock 逐筆消耗, 總可用次數仍是加總)
      const existed = src && this.block.find(b => b.src === src && Math.abs(b.val - val) < 1e-9 && b.dmgType === dmgType);
      if (existed) {
        existed.n += n;
        if (roundExpireAt != null) existed.roundExpireAt = existed.roundExpireAt == null ? roundExpireAt : Math.max(existed.roundExpireAt, roundExpireAt);
      } else this.block.push({ val, n, src, dmgType, roundExpireAt });
    }
    // 狀態疊加精修批(user追加規則, coordinator訊息): 攻心/倒戈(multi可共存具名狀態) 便利
    // 方法, 對稱 pushBlock/pushAdd —— 供 applyEffects k==="lifesteal" 分支與測試harness
    // 直接呼叫, 內部走 upsertNamedStatus(以 ["攻心倒戈", src] 為鍵: 同一來源重複施加只刷新
    // 自己那一筆, 不同來源各自並存)。
    // 批103: srcCaster/srcTacType(可選, 尾端新增, 向後相容既有全部呼叫點) —— 施放者歸因,
    // 對稱 applyEffects k==="lifesteal" 分支實際寫入的欄位形狀, 供測試harness/未來呼叫端
    // 建構「已在場的跨單位倒戈」情境時一併掛上(見 hit() 消費端讀取)。
    pushLifesteal(val, dur, src, statusName, srcCaster, srcTacType) {
      upsertNamedStatus(this.lifesteals, ["攻心倒戈", src ?? null], {
        val, dur: dur ?? 99, statusName: statusName || "攻心/倒戈", srcName: src ?? null,
        srcCaster, srcTacType,
      });
    }
    // 消耗一次格擋(若有, 且該格擋層未限定類型或類型與本次傷害相符): 從陣列中第一筆符合條件者
    // (先加的先消耗, 貼合戰報「總次數」單一計數語意)扣1次, n<=0時整筆移除。回傳消耗到的 val
    // (0=無格擋可消耗, 呼叫端不應觸發)。
    // 批G: dmgType(可選)—— 本次傷害類型(phys/intel), 只消耗 b.dmgType 為 undefined(不分類型,
    // 既有全域格擋)或與 dmgType 相符的格擋層, 類型不符的格擋層略過不消耗。向後相容: 全庫既有
    // 格擋資料皆未帶 dmgType, 行為完全不變。
    consumeBlock(dmgType) {
      for (let i = 0; i < this.block.length; i++) {
        const b = this.block[i];
        if (b.dmgType != null && b.dmgType !== dmgType) continue;
        b.n -= 1;
        const val = b.val;
        if (b.n <= 0) this.block.splice(i, 1);
        return val;
      }
      return 0;
    }
    // 批16: immuneTo —— 單項控制免疫(對比 insight 全免)。immune 陣列存 [type, dur], type ∈
    // stun/silence/disarm/chaos。isImmuneTo(type) 供控制施加處查詢(同 insight 判斷點並列)。
    isImmuneTo(type) { return this.immune.some(([ty]) => ty === type); }
    pushImmune(types, dur) { for (const ty of (types || [])) this.immune.push([ty, dur ?? 1]); }
    // 批63(控制狀態per-instance結構重構, user裁決「控制族也要重構,全建令照做」, 承批61
    // rollAutoUndispel()「僅接dot族, 控制欄位為裸標量無per-instance儲存」的範圍限定揭露):
    // stun/silence/disarm/chaos/ambush/first/insight/tauntDur共8個NAMED_STATUS
    // "unique_strongest"(唯一+同等或更強擋新)族成員(見805afb3狀態疊加精修批六類清單; 虛弱
    // weak不在此列——它走amp/this.adds清單既有機制, 早已是「有結構的多實例儲存」而非裸標量,
    // 見sgz.py NAMED_STATUS["虛弱"]note, 排除於本次重構範圍外), 從「裸duration數字」改為
    // per-instance結構{dur,undispellable,src}(或該key不存在於this._ctrl=未生效/0), 使
    // autoUndispel能對這8個欄位標記「這個實例不可被驅散」(對稱dot既有dots[2]布林旗標)。
    //
    // 相容層設計(「最小改動面、最大相容」, 對稱sgz.py _make_ctrl_property()): 對外仍以
    // 「純數字duration」getter/setter介面讀寫每個欄位——讀透過getter回傳this._ctrl[field].dur
    // 或0, 讓全庫既有`u.stun > 0`/`if (!u.silence)`等讀點完全零改動即可運作。寫: 一般「純量
    // 賦值」(u.stun = 3、u.stun = Math.max(0, u.stun - 1)、decayDurations()逐回合遞減/insight
    // 解控副作用/collectDebuffTokens() transferDebuff搬移/demo()測試harness字面賦值等既有
    // 寫法)一律走下方_setCtrlDur()產生的setter: 若目標欄位「已有」現存instance, 只更新其
    // .dur(保留undispellable/src不變, decay逐回合倒數計時所需語意); 若「沒有」現存instance,
    // 建立全新預設instance({dur,undispellable:false,src:null})。
    //
    // 真正「這是一次全新施加, 應套用全新來源/驅散旗標, 完全取代舊實例」的語意, 只有
    // applyControlDur()(stun/silence/disarm/chaos/ambush/first/insight共用的upsert入口)與
    // taunt自己的客製鏡像邏輯(k==="taunt"分支, 因taunt是tauntBy/tauntDur雙欄位組, 不直接
    // 呼叫applyControlDur())兩處需要, 改呼叫下方_writeCtrlInstance()直接寫入全新dict(略過
    // setter的preserve語意)。此外dispelUnit()(驅散)/collectDebuffTokens()(transferDebuff
    // 收集候選)這兩處「讀」undispellable旗標決定要不要處理該欄位, 見ctrlNotUD()。全庫其餘
    // 讀寫點(含decayDurations()/測試harness/insight解控副作用等)完全不需要感知新結構, 純粹
    // 透過getter/setter介面透明運作。
    //
    // 順帶收益(非本批必要交付, 供未來參考): 未來監統震軍extendDur控制延長(「普攻後延長友軍
    // 身上已有的一個控制/負面狀態1回合」, 見applyControlDur()註解「不包含...延長既有持續時間
    // 語意本身」段落既有揭露)若要落地, 落點會是: 讀this._ctrl[field]取得該欄位當下的instance
    // (若存在), 對其.dur直接+1(不透過applyControlDur()的「唯一+同等或更強擋新」比較邏輯,
    // 因為這是「延長現有」而非「施加新的」), 保留原.undispellable/.src不變。per-instance結構
    // 恰好使這個「只改dur, 不動其餘欄位」的操作有明確且乾淨的資料介面可以直接寫(批63之前,
    // 純數字欄位下, 「延長現有」與「施加新的」在寫入端完全無法區分, 是同一個`u.stun = X`
    // 賦值, 這正是extendDur遲遲無法落地的結構性障礙之一)。此段純粹記錄落點供未來實作者參考,
    // 非本批交付範圍。
    _setCtrlDur(field, val) {
      if (val == null || val <= 0) { delete this._ctrl[field]; return; }
      const inst = this._ctrl[field];
      if (inst) inst.dur = val;                 // 保留現有undispellable/src(倒數計時/純量賦值語意, 見上方大段註解)
      else this._ctrl[field] = { dur: val, undispellable: false, src: null };
    }
    get stun() { const i = this._ctrl.stun; return i ? i.dur : 0; }
    set stun(v) { this._setCtrlDur("stun", v); }
    get silence() { const i = this._ctrl.silence; return i ? i.dur : 0; }
    set silence(v) { this._setCtrlDur("silence", v); }
    get disarm() { const i = this._ctrl.disarm; return i ? i.dur : 0; }
    set disarm(v) { this._setCtrlDur("disarm", v); }
    get chaos() { const i = this._ctrl.chaos; return i ? i.dur : 0; }
    set chaos(v) { this._setCtrlDur("chaos", v); }
    get ambush() { const i = this._ctrl.ambush; return i ? i.dur : 0; }
    set ambush(v) { this._setCtrlDur("ambush", v); }
    get first() { const i = this._ctrl.first; return i ? i.dur : 0; }
    set first(v) { this._setCtrlDur("first", v); }
    get insight() { const i = this._ctrl.insight; return i ? i.dur : 0; }
    set insight(v) { this._setCtrlDur("insight", v); }
    get tauntDur() { const i = this._ctrl.tauntDur; return i ? i.dur : 0; }
    set tauntDur(v) { this._setCtrlDur("tauntDur", v); }
    // 批16: everyN —— 自身每第N次普攻觸發指定戰法效果的計數器。傳回是否達標(達標即歸零重計)。
    // 批70(R20登記): cfg.once(新原語) —— 「累積達成第count次即觸發, 僅觸發一次, 之後永不
    // 再觸發」的一次性里程碑變體, 對稱既有「每達標N次就重觸發」的重複計數器語意(奮矛英姿
    // 「每第4次普通攻擊」, cfg.once缺省/false時原樣沿用舊行為, zero regression)。兵無常勢
    // 「累積進行第3次普通攻擊時」(無「每」字, 一次性里程碑, 對比奮矛英姿有「每」字的重複語意)
    // 首次使用。實作: 沿用同一個atkCount Map, once模式下觸發後寫入哨兵值-1(而非歸零重計)
    // 表示「已永久觸發過」, 下次呼叫先短路檢查此哨兵值直接回傳false, 不再遞增計數(對稱
    // sgz.py tick_every_n()同名分支)。
    tickEveryN(t) {
      const cfg = t.everyN; if (!cfg) return false;
      const prev = this.atkCount.get(t) || 0;
      if (cfg.once && prev < 0) return false;  // 里程碑已觸發過(哨兵值-1), 永久停止計數
      const cnt = prev + 1;
      if (cnt >= (cfg.count || 1)) { this.atkCount.set(t, cfg.once ? -1 : 0); return true; }
      this.atkCount.set(t, cnt); return false;
    }
    // 批145(重啟檢查戰役chunk1): tickAtkedN(e, n) —— tickEveryN()的鏡像(「被攻擊次數」而非
    // 「自身攻擊次數」), 供 onHitEffectTacs(見 onHitFor())的 e.when.everyN 欄位消費。鍵用
    // 效果物件e本身(對稱atkCount鍵用t, 但這裡每個effects段各自獨立累計, 非整戰法共用一份計
    // 數)。無 cfg.once milestone 變體(南蠻渠魁等現行用例皆為「每滿N次重觸發」的重複計數器
    // 語意, 且 e.when.everyN 現行資料形狀是裸數字非物件, 與 t.everyN 的 {on,count,once} 物件
    // 形狀不同, 保持最小化, 待未來若有 once 語意需求再擴充為物件形狀)。
    tickAtkedN(e, n) {
      const prev = this.atkedNCount.get(e) || 0;
      const cnt = prev + 1;
      if (cnt >= (n || 1)) { this.atkedNCount.set(e, 0); return true; }
      this.atkedNCount.set(e, cnt); return false;
    }
    // 批26 B2: stack.stackPer=="cast" 專用遞增入口 —— 原文常見「每次發動後傷害率提升X」(如
    // 水淹七軍/陷陣突襲), 是「本戰法每次成功發動」才+1層, 與回合數無關。round模式(預設)沿用
    // fight() 主迴圈既有逐回合遞增, 呼叫此方法對round模式應為no-op。
    applyStackCast() {
      if (this.stack && (this.stack.stackPer || "round") === "cast") this.stack.n = Math.min(this.stack.max, this.stack.n + 1);
    }
    // 批16: hpPct —— 自身兵力百分比(troop/START_TROOP), 供 when.hpBelow/hpAbove 檢查
    get hpPct() { return this.troop / START_TROOP; }
    // 批24 D2: amp(dmgType) —— dmgType 傳入時只加總該類型(或未宣告類型)的 amp 加成; decay
    // 目前無 dmgType 概念(全庫暫無「僅對特定傷害類型decay」的戰法), 維持無條件全額計入, 與
    // 呼叫端的 dmgType 過濾無關(不受影響, 向後相容)。批28 B3: isNormal(可選) —— 過濾 normalOnly
    // 標記的加成(僅普攻傷害生效, 見至柔動剛)。批31 A: isActive(可選) —— 過濾 activeOnly
    // 標記的加成(僅主動戰法傷害生效, 見士爭先赴)。批40 B: isCharge(可選) —— 過濾 chargeOnly
    // 標記的加成(僅突擊戰法傷害生效, 見一鼓作氣/藏刀)。批76: stack.dmgType(可選, 見k==="stack"
    // 消費端) —— 過去stack無條件全額計入(上方舊註解稱「全庫暫無僅對特定傷害類型疊層的戰法」,
    // 奮突「普通攻擊之後, 使自己造成兵刃傷害提高...」本身即是反例: 疊層應只放大兵刃傷害, 過去
    // 連謀略傷害也一併被放大), 現比照amp加成早已支援的dmgType過濾補上, 未設stack.dmgType時
    // 維持無條件全額計入(零回歸既有全部stack用例)。
    amp(dmgType, isNormal, isActive, isCharge, dotStatus, isNative) {
      let a = this.addbonus("amp", dmgType, isNormal, isActive, isCharge, dotStatus, isNative);
      // 批125: stack.stackTo(見k==="stack"分支/addbonusFor()新增段落)——陷陣突襲「stack累積
      // 應轉為chargeup而非傷害amp」, 設stackTo時本stack份額改由addbonusFor(kind===stackTo)
      // 讀取, 這裡不再重複計入amp(對稱sgz.py amp()同批新增的not stackTo判斷式)。
      if (this.stack && !this.stack.stackTo && (!this.stack.dmgType || !dmgType || this.stack.dmgType === dmgType)) a += this.stack.per * this.stack.n;
      // 批161(重啟檢查戰役chunk3, 形一陣A2): decay.target(可選陣列, 預設["amp"], 對稱既有
      // stack.stackTo/dmgType選填式擴充寫法)——只有"amp"在此陣列內才計入(向後相容既有全部
      // decay用例, 過去唯一消費端就是這裡且無條件計入)。"mitig"通道見下方addbonus()新增段落。
      if (this.decay && (this.decay.target || ["amp"]).includes("amp")) a += this.decay.v0 * this.decay.left / this.decay.total;
      return a;
    }
    // 時序重構(2026-07): DoT/持續效果的「掉血/回血」結算 —— 取代舊「回合末全體同時 tick()」,
    // 改於該單位輪到行動時、行動前呼叫(見 fight() 主迴圈)。與 decayDurations() 成對(掉血/
    // 回血 vs 持續遞減到期), 合稱取代舊 tick()。只結算 troop 增減, 不動任何持續回合數。
    dotSettle() {
      for (const d of this.dots) {
        this.troop -= d[0]; this.wounded += d[0] * woundedRate(CUR_R); fireSelfReactive(this, "dmgThreshold", bumpDmgAccum(this, d[0]));  // 批18: dot 掉血同樣按當前回合轉化率計入傷兵池; 禁近似令-批L: 一身是膽累積傷害門檻
        // 遊戲式戰報批: DoT逐回合掉血過去無TRACE(僅施加瞬間可能有訊息), 補上讓「行動段」內
        // 能看到DoT持續傷害這一步(user需求「開始行動→狀態過期/DoT→戰法/普攻→結算」)。
        if (TRACE && d[0] >= 1) lg(`　▸ ${this.nm} 受到【${d[3] || "持續傷害"}】傷害 -${Math.round(d[0])}`, { etype: "dot", status: d[3] || null });
        // 批107: dot逐tick傷害歸來源戰法(d[5]=施放caster/d[6]=統計來源名, 見k==="dot"施加端)。
        // 不計statFire(施放當下main coef段已計過一次「發動」, tick本身是延續結算非重新觸發)。
        if (d[5]) statDmg(d[5], d[6] || d[3] || "持續傷害", d[0]);
        // 批176(user實戰戰報856自傷校準, calibration_anchors.json dita_wodun_burn_penalty_
        // 20260808, 徹底取代批141「d[0]×bp.coef」設計): user 2026-08-08戰報逐字轉錄——劉備
        // (藤甲兵持有者)於[姜維][火熾原燎]灼燒下, 同一回合「藤甲兵」懲罰損兵856、灼燒本體
        // 損兵160(dotCoef=0.56)。批141公式d0×bp.coef=160×3=480, 與實測856相差78%, 不成立。
        // 反推: 856/160=5.35≈3/0.56=5.357(bp.coef/dotCoef之比, 非bp.coef本身)——精確解區間
        // (令X=push時共用的atk/def/troop/mit「每單位coef」基準額, 0.56X圓整到160且3.0X圓整到
        // 856的X僅存在於[285.17,285.5)這一狹窄範圍, 兩個獨立圓整同時吻合並非巧合)。真實game
        // 行為 = 灼燒懲罰與灼燒本體共用push當下同一份atk/def/troop/mit快照, 唯一差異是main dot
        // 段用戰法自己的dotCoef(如0.56)而懲罰段改用bp.coef(3.0/兀突骨2.5)——即damage()公式
        // 「coef之外的所有乘數共同」故對coef線性成正比(base=max(...)×coef, max()本身不含coef,
        // 見damage()首段), bpDmg = d0 × (bp.coef / 本筆dot的dotCoef) 精確等價於「獨立重新呼叫
        // 一次damage()但改用bp.coef」, 且不需要真的再呼叫damage()(避免消耗額外rnd(), 保持
        // 既有seeded測試的RNG流不變——若目標fearDur>0或掛preDmgHooks, 真的呼叫damage()兩次會
        // 額外擲骰, 破壞既有全部斷言, 故採用「比例縮放既有d0」的等價寫法, 非改呼叫damage()本身)。
        // dotEntry[8]=push時的dotCoef(見k==="dot"施加端本批新增欄位), 缺席(其餘尚未補建的
        // dot push點, 如randomStatusDot/dotBurstNow衍生entry)時回退舊版d0×bp.coef(向後相容,
        // 保守不放大也不縮小既有行為)。「同一人只有一筆」/歸屬/statDmg等既有語意全部不變。
        if (this.dotBurnPenalty && d[3] === this.dotBurnPenalty.statusName) {
          const bp = this.dotBurnPenalty;
          const dotCoefUsed = d.length > 8 ? d[8] : null;
          const bpDmg = (dotCoefUsed != null && dotCoefUsed > 0) ? d[0] * (bp.coef / dotCoefUsed) : d[0] * bp.coef;
          this.troop -= bpDmg; this.wounded += bpDmg * woundedRate(CUR_R);
          fireSelfReactive(this, "dmgThreshold", bumpDmgAccum(this, bpDmg));
          // 歸屬: 與本體同一來源(該筆DoT的caster d[5]/統計tag d[6], user裁決「該筆傷害應
          // 歸屬於造成該灼燒的戰法/施放者」)——與上方本體傷害(d[0])分開結算(各自獨立troop
          // 扣減/wounded累計/statDmg呼叫), 是「本體+懲罰」兩段各自的實際損兵, 非同一筆傷害
          // 算兩次。
          if (d[5]) statDmg(d[5], d[6] || d[3] || "持續傷害", bpDmg);
          if (TRACE && bpDmg >= 1) lg(`　▸ ${this.nm} 藤甲兵中【${bp.statusName}】狀態, 灼燒懲罰額外損兵 -${Math.round(bpDmg)}(獨立傷害率${Math.round(bp.coef * 100)}%, 來源:${d[6] || d[3]})`, { etype: "dot", status: bp.statusName, src: d[6] || null });
        }
      }
      // 禁近似令-批K: regens(engine_wiring_gaps_misc族) —— 對稱上方dots掉血, 逐回合按登記
      // 金額治療(受傷兵池/START_TROOP上限雙重夾住, 沿用heal效果既有相同clamp慣例)。
      if (this.regens.length) {
        for (const rg of this.regens) {
          const actual = Math.max(0, Math.min(rg[0], this.wounded, START_TROOP - this.troop));
          this.troop += actual; this.wounded -= actual;
          // 批115: healOverflowAccum累計(regen逐tick版, 對稱k=="heal"分支同名累計, 見其註解)
          // —— rg[0]是本次tick「原本想回復」的量, actual是傷兵池/滿編clamp後的實得量, 差值
          // 累加到rg[4](施放這筆regen狀態的caster)身上。
          if (rg[4] && rg[0] > actual) rg[4].healOverflowAccum = (rg[4].healOverflowAccum || 0) + (rg[0] - actual);
          // 批147: healDoneAccum累計(regen逐tick版, 對稱k=="heal"分支) —— actual本身(真正
          // 治到的量, 非浪費量), 供overflowStrike的accumScope:"teamHeal"消費。
          if (rg[4] && actual > 0) rg[4].healDoneAccum = (rg[4].healDoneAccum || 0) + actual;
          // 遊戲式戰報批: 逐回合治療過去無TRACE, 用既有rg[2]/rg[3](狀態名/來源名, 見k==="regen"
          // 施加處註解)組成user指定格式「執行來自【來源】的【狀態】」。
          if (TRACE && actual >= 1) lg(`　▸ ${this.nm} 執行來自【${rg[3] || "?"}】的【${rg[2] || "持續治療"}】, 回復+${Math.round(actual)}`, { etype: "heal", status: rg[2] || null, src: rg[3] || null });
          // 批107: regen逐tick治療歸來源(rg[4]=施放caster, rg[3]=統計來源名)。同dot慣例, 不計statFire。
          if (rg[4]) statHeal(rg[4], rg[3] || "休整", actual);
        }
      }
      // 禁近似令-批K: preDmgHook(pre_damage_intercept族) deferSettle 排出的分期傷害逐回合
      // 攤還扣血, 獨立於觸發它的 hook 本身是否仍存活。
      if (this.deferredDmg.length) {
        let paid = 0;
        for (const q of this.deferredDmg) {
          this.troop -= q.amt; this.wounded += q.amt * woundedRate(CUR_R); paid += q.amt;
          fireSelfReactive(this, "dmgThreshold", bumpDmgAccum(this, q.amt));  // 禁近似令-批L
        }
        if (TRACE && paid >= 1) lg(`　▸ ${this.nm} 延後傷害分期結算 -${Math.round(paid)}`);
      }
    }
    // 時序重構(2026-07): 狀態持續回合遞減/到期清除 —— 取代舊「回合末全體同時 tick()」, 改於
    // 該單位輪到行動時、行動後呼叫(見 fight() 主迴圈)。與 dotSettle() 成對(掉血/回血已在
    // 行動前結算), 只負責「持續回合數-1、歸零則清除」, 不再重複扣血/回血。
    // +1補償清除(時序重構user權威規則): 舊「回合末全體同時tick()」模型下, 效果若在準備階段
    // 之外的回合中途施加, 當回合末的全域tick()會立即消耗1單位duration, 即使該單位本回合根本
    // 還沒真正「用滿」這1回合, 故舊碼多處對dur做 +1 補償。新模型逐單位在「自己行動之後」才-1
    // (此處), 準備階段dur=N的buff在該單位第1~N個行動輪生效、第N輪後清除, 戰中施加的狀態亦
    // 自然對齊, 不再需要+1補償, 已全庫移除(唯一保留: tacCd 戰法冷卻寫入端的 +1, 見 fight()
    // 主迴圈 fire 分支註解 —— 冷卻是「本單位自己行動時設下, 同一行動輪內緊接著的
    // decayDurations 就會立刻扣1」的自我參照場景, 與外部施加的debuff/buff時序不同, 不補償會
    // 讓 cd=1 完全失效, 故此欄位維持既有 +1 寫法, 不在本次移除範圍內)。
    //
    // 時序徹底一致化批: stack.stackPer==="round" 的逐回合遞增已移出本方法, 改到 tickStack()
    // (行動前呼叫, 見其定義與 fight() 主迴圈呼叫點) —— 前批(時序一致化)曾將此遞增掛在
    // decayDurations()(該單位行動後), 對局歸因發現這使爬坡比「行動前遞增」晚1輪(長驅直入
    // -7.6pp, 見交接文件), 不符合「行動前檢查」規則。本方法自此batch起只負責「持續回合數-1、
    // 歸零則清除」與hitFlags/tacCd等行動後才該結算的狀態, 不再相關stack遞增。
    tickStack() {
      if (this.stack && (this.stack.stackPer || "round") === "round") this.stack.n = Math.min(this.stack.max, this.stack.n + 1);
    }
    decayDurations() {
      // 遊戲式戰報批: 到期偵測前先記錄控制類欄位的「之前」值(純讀取, 不影響下方任何既有
      // 邏輯), 供本方法末尾統一補一則「解除」TRACE訊息(user需求「狀態過期」)。
      const _ctrlBefore = { stun: this.stun, silence: this.silence, disarm: this.disarm, chaos: this.chaos, ambush: this.ambush, fearDur: this.fearDur };
      this.dots = this.dots.filter(d => {
        const keep = --d[1] > 0;
        if (!keep && TRACE) lg(`　▸ ${this.nm}【${d[3] || "持續傷害"}】狀態過期`, { etype: "expire", status: d[3] || null });
        return keep;
      });
      if (this.regens.length) this.regens = this.regens.filter(rg => {
        const keep = --rg[1] > 0;
        if (!keep && TRACE) lg(`　▸ ${this.nm} 執行來自【${rg[3] || "?"}】的【${rg[2] || "持續治療"}】效果結束`, { etype: "expire", status: rg[2] || null, src: rg[3] || null });
        return keep;
      });
      this.mods = this.mods.filter(m => --m[2] > 0);
      this.adds = this.adds.filter(a => --a[2] > 0);
      this.statAdds = this.statAdds.filter(a => --a[2] > 0);   // 裝備平加到期移除(如 疾馳 speed+25 dur:2)
      this.stun = Math.max(0, this.stun - 1);
      this.silence = Math.max(0, this.silence - 1);
      this.disarm = Math.max(0, this.disarm - 1);
      this.chaos = Math.max(0, this.chaos - 1);      // 批12 ModeF: 混亂 逐回合遞減
      this.fearDur = Math.max(0, this.fearDur - 1);  // 英雄命世: 恐懼 逐回合遞減
      this.insight = Math.max(0, this.insight - 1);
      this.first = Math.max(0, this.first - 1);       // 先攻: 逐回合遞減(dur=N 覆蓋前 N 回合, 如「戰鬥前3回合」)
      this.ambush = Math.max(0, this.ambush - 1);     // 批18: 遇襲 逐回合遞減(先攻的反面, 遲緩)
      // 遊戲式戰報批: 五種主要控制效果(震懾/計窮/繳械/混亂/遇襲)到期時補一則「解除」TRACE
      // (對稱既有施加時的「陷入X」訊息), 讓UI action段能顯示「狀態過期」——只在此刻(方法末尾
      // 前)讀取_ctrlBefore/當前值比較, 不影響上方任一行既有遞減邏輯本身。
      if (TRACE) {
        const _CTRL_ZH = { stun: "震懾", silence: "計窮", disarm: "繳械", chaos: "混亂", ambush: "遇襲" };
        for (const _k of Object.keys(_CTRL_ZH)) if (_ctrlBefore[_k] > 0 && this[_k] <= 0) lg(`　▸ ${this.nm}【${_CTRL_ZH[_k]}】狀態解除`, { etype: "expire", status: _CTRL_ZH[_k] });
        if (_ctrlBefore.fearDur > 0 && this.fearDur <= 0) lg(`　▸ ${this.nm}【恐懼】狀態解除`, { etype: "expire", status: "恐懼" });
      }
      this.rigorous = Math.max(0, this.rigorous - 1); // 狀態疊加精修批: 嚴密 逐回合遞減(同insight/first慣例)
      this.gangyi = Math.max(0, this.gangyi - 1);     // 批105: 剛毅 逐回合遞減(同insight/first/rigorous慣例)
      if (this.gangyi <= 0) this.gangyiBlockRate = 0;  // 批140: 到期一併清除機率鎖定值(對稱dodgeDur/dodgeProb到期清除慣例)
      this.healblock = Math.max(0, this.healblock - 1);  // 批8: 禁療 逐回合遞減
      this.captured = Math.max(0, this.captured - 1);    // 批52j: 捕獲自然到期
      this.swap = Math.max(0, this.swap - 1);
      // 批52d: 虎嗔到期自然結算
      if (this.huchen) {
        this.huchen.left -= 1;
        if (this.huchen.left <= 0) settleHuchen(this, false);
      }
      if (this.decay && --this.decay.left <= 0) this.decay = null;
      // 禁近似令-批K: preDmgHook 到期清除(見 Unit 建構式註解) + deferredDmg 持續回合遞減
      // (deferSettle 排出的分期傷害獨立於觸發它的 hook 本身是否仍存活, 已排入隊的錢仍要付完)。
      if (this.preDmgHooks.length) this.preDmgHooks = this.preDmgHooks.filter(h => --h.dur > 0);
      if (this.preAttackHooks.length) this.preAttackHooks = this.preAttackHooks.filter(h => --h.dur > 0);
      if (this.deferredDmg.length) this.deferredDmg = this.deferredDmg.filter(q => --q.left > 0);
      this.tauntDur = Math.max(0, this.tauntDur - 1);
      if (this.tauntDur <= 0) this.tauntBy = null;
      if (this.guardDur) { this.guardDur = Math.max(0, this.guardDur - 1); if (this.guardDur <= 0) { this.guardian = null; this.guardShare = 0; this.guardNormalOnly = false; } }  // 代承到期: 清 guardian(如 援助 首回合援護 dur:1)
      if (this.teamSplitDur) { this.teamSplitDur = Math.max(0, this.teamSplitDur - 1); if (this.teamSplitDur <= 0) this.teamSplitRatio = 0; }  // 批61: 分攤傷害到期(義心昭烈, 對稱guardDur慣例)
      this.dodgeDur = Math.max(0, this.dodgeDur - 1);
      if (this.dodgeDur <= 0) { this.dodgeProb = 0; this.dodgeDmgType = null; }  // 批G: 到期一併清除類型限定, 避免下次無條件dodge誤沿用舊的殘留類型過濾
      this.untargetableDur = Math.max(0, this.untargetableDur - 1);  // 無雙CO批2: 免普攻選中 逐回合遞減(同dodgeDur慣例)
      this.noBasicAttackDur = Math.max(0, this.noBasicAttackDur - 1);  // 批70: 限時禁普攻 逐回合遞減(同untargetableDur慣例)
      this.activeWindowDur = Math.max(0, this.activeWindowDur - 1);  // 批164(移花接木A1): ACTIVE啟動窗 逐回合遞減(同untargetableDur慣例)
      this.allyLockDur = Math.max(0, this.allyLockDur - 1);  // 批164(結盟A1): 異性友軍鎖定 逐回合遞減(同untargetableDur慣例)
      if (this.allyLockDur <= 0) this.allyLock = null;  // 到期清除鎖定參照(對稱dodgeDur到期清除dodgeProb慣例)
      // 批161(承天靖世A1): 威懾(disableOneSkill) 逐回合遞減(同untargetableDur慣例), 到期時
      // 一併清除disabledTactic物件參照(對稱dodgeDur/dodgeProb到期清除慣例, 避免持有stale
      // 參照——雖無害因主派發迴圈只在dur>0時才可能命中比對, 但清乾淨較不易誤導debug)。
      this.disabledTacticDur = Math.max(0, this.disabledTacticDur - 1);
      if (this.disabledTacticDur <= 0) this.disabledTactic = null;
      this.equipDisabledDur = Math.max(0, this.equipDisabledDur - 1);  // 批163(決水潰城A1): 破壞(禁用裝備) 逐回合遞減(同disabledTacticDur慣例)
      this.surehitDur = Math.max(0, this.surehitDur - 1);
      if (this.shield && --this.shield.dur <= 0) this.shield = null;
      // 批23 A2: 反擊到期清除(過去 dur 幽靈欄位從不遞減, 帶時限的反擊變永久)。狀態疊加語意
      // 對齊批: 改逐筆處理 this.counters(多實例清單, multi具名狀態) —— 每個獨立實例各自
      // 遞減 dur、各自到期清除, 互不影響(某個來源的反擊到期不影響其他來源的反擊繼續生效)。
      if (this.counters.length) {
        for (const _c of this.counters) _c.dur -= 1;
        // 遊戲式戰報批: 到期(dur<=0)發TRACE, 借用既有statusName/srcName(見pushCounter/反擊
        // 施加處註解「供未來戰報執行來自X的反擊」)——現在是「未來」了。
        if (TRACE) for (const _c of this.counters) if (_c.dur <= 0) lg(`　▸ ${this.nm}【${_c.statusName || "反擊"}】(來源:${_c.srcName || "?"})效果結束`, { etype: "expire", status: _c.statusName || null, src: _c.srcName || null });
        this.counters = this.counters.filter(_c => _c.dur > 0);
      }
      // 狀態疊加精修批(user追加規則): 攻心/倒戈到期清除, 逐筆處理 this.lifesteals(多實例
      // 清單, multi具名狀態) —— 對稱上方 counters 慣例, 每個獨立來源各自遞減dur、各自到期
      // 清除, 互不影響。
      if (this.lifesteals.length) {
        for (const _l of this.lifesteals) _l.dur -= 1;
        if (TRACE) for (const _l of this.lifesteals) if (_l.dur <= 0) lg(`　▸ ${this.nm}【${_l.statusName || "攻心/倒戈"}】(來源:${_l.srcName || "?"})效果結束`, { etype: "expire", status: _l.statusName || null, src: _l.srcName || null });
        this.lifesteals = this.lifesteals.filter(_l => _l.dur > 0);
      }
      if (this.dmgShare && --this.dmgShare.dur <= 0) this.dmgShare = null;  // 禁近似令-批K: dmgShare 到期清除(對稱counter既有慣例)
      if (this.dotBurnPenalty && --this.dotBurnPenalty.dur <= 0) this.dotBurnPenalty = null;  // 批119工單A: dotBurnPenalty到期清除(對稱dmgShare既有慣例, 藤甲兵dur:99實務上恆定全戰鬥不會真正到期)
      this.hitFlags.clear();                           // 受擊觸發(when.on) 每回合各戰法重置一次觸發額度
      this.counterFireCount.clear();                   // 批58: counter maxPerRound 計數, 每回合(own_round週期)重置, 與 hitFlags 同cadence
      this.reactFireCount.clear();                      // 批64: 通用化maxPerRound計數(healedFor等), 每回合重置, 與 hitFlags/counterFireCount 同cadence
      if (this.immune.length) this.immune = this.immune.filter(a => --a[1] > 0);  // 批16: immuneTo 逐回合遞減
      this.fakeReportDur = Math.max(0, this.fakeReportDur - 1);  // 批16: 偽報 逐回合遞減
      this.skipPrepDur = Math.max(0, this.skipPrepDur - 1);      // 批83: 跳過準備 逐回合遞減
      // 批52: 戰法冷卻逐回合遞減
      if (this.tacCd) {
        const next = {};
        for (const k of Object.keys(this.tacCd)) { const v = this.tacCd[k] - 1; if (v > 0) next[k] = v; }
        this.tacCd = next;
      }
    }
    // 時序重構(2026-07)後保留: dotSettle()+tickStack()+decayDurations() 的合併捷徑, 供「模擬
    // 該單位自己完整一輪(掉血+疊層遞增+持續遞減)」的既有測試/呼叫端沿用(fight() 主迴圈本身
    // 已改為分開呼叫, 不再呼叫 tick(), 見該處 dotSettle→死亡檢查→tickStack→
    // applyOwnTurnEffects→行動→decayDurations 新時序)。時序徹底一致化批: 補上 tickStack()
    // (本批新增), 維持本捷徑方法與真實fight()主迴圈時序一致。
    tick() {
      this.dotSettle();
      this.tickStack();
      this.decayDurations();
    }
  }

  // 傷害公式旋鈕(批3 重塑): 社群拆解(知乎菜頭50級傷害模型 + B站櫻謀詭計錨點), 用實測錨點反解常數。
  // 錨點(兵10000/coef1.0/士氣100/無增減傷, moraleMult(100)=1.0 已併入取樣, 取隨機帶中值1.0):
  //   錨1 屬性差0   → 實測 ≈476 傷害 ⇒ DMG_A = 476/sqrt(10000) = 4.76
  //   錨2 屬性差200 → 實測 ≈764 傷害 ⇒ DMG_B = (764-476)/200 = 1.44
  //   錨3 屬性差大負值(保底) → 實測 ≈90  傷害 ⇒ DMG_FLOOR = 90/sqrt(10000) = 0.9
  // 之後有更多實測數據(不同兵力/等級)可再校準, 目前僅50級單一等級係數樣本, 折入常數中。
  const DMG_A = 4.76, DMG_B = 1.44, DMG_FLOOR = 0.9;
  function damage(src, dst, coef, kind, srcTroop, isNormal, isActive, isCharge, forcePierce, dotStatus, isNative) {
    const troop = srcTroop == null ? src.troop : srcTroop;
    const atk = kind === "intel" ? src.eff("intel") : src.eff("force");
    // 英雄命世: forcePierce 無視統率/智力「屬性」帶來的防禦(def=0), 蕭芷「無視防禦」。
    // 批137(user權威裁決2026-07-29, 三筆破陣傷害實測錨點+DoT側交叉驗證): 破陣/無視防禦僅無視
    // 「屬性(統率/智力)帶來的減傷」(即本行 def=0), 不無視陣法/指揮技/兵書等其餘減傷來源
    // (mitig, 見下方——過去 forcePierce 誤把 mit 也一併歸零, 實測證實目標的減傷(圍師必闕壓制/
    // 密計誅逆猶豫/分而疾戰等)在破陣傷害下仍然生效, 見 calibration_anchors.json pierce_dmg_20260729)。
    const def = forcePierce ? 0 : (kind === "intel" ? dst.eff("intel") : dst.eff("command"));
    const troopSqrt = Math.sqrt(Math.max(0, troop));
    let base = Math.max(DMG_A * troopSqrt + DMG_B * (atk - def), DMG_FLOOR * troopSqrt) * coef;
    base *= counterMult(src.ttype, dst.ttype);     // 克制: 隊伍兵種 vs 隊伍兵種
    base *= moraleMult(MORALE);
    // 批22: 輸出減益疊加上限 -90%(戰報實測: 荀彧-50%疊到-90.00%封頂, 輸出至少保留10%)。
    // 與 SCALE_CLAMP(±1.5, 單一效果值縮放後的per-effect clamp)是不同層級: 這裡是「多個amp
    // 效果加總後」的合計下限。例外: 虛弱(無法造成傷害)類戰法既有慣例用單一 amp val:-1.0
    // 精確歸零當回合傷害(克敵制勝/威謀靡亢/臨戰先登, 見批15/17/19), 這是「無法造成傷害」的
    // 二元語意, 不是「%減益疊加」, 故 amp 總和 <= -1.0 時維持完全歸零(不受-90%封頂影響),
    // 只在 -1.0 < 總和 < -0.9 這個「多重%減益疊加但尚未到虛弱程度」的區間套用-90%下限。
    // 批24 D2: dmgType 過濾 —— amp()/addbonus("mitig") 傳入本次傷害的 kind(phys/intel), 只
    // 加總「未宣告 dmgType 或宣告類型與本次相符」的加成/減傷, 讓「兵刃傷害提高/謀略傷害降低」
    // 這類定向效果不再誤及不該覆蓋的另一種傷害類型(見 e.dmgType 呼叫端, applyEffects k==="amp"/"mitig"分支)。
    // 批28 B3: isNormal(可選) —— 傳入本次傷害是否為普攻, 供 amp()/addbonus("mitig") 過濾
    // normalOnly 標記的加成/減傷(僅普攻傷害生效/受影響, 見至柔動剛「降低我軍及敵軍全體普通
    // 攻擊傷害35%」)。批31 A: isActive(可選, 對稱於 isNormal) —— 傳入本次傷害是否為主動
    // 戰法所致, 供 amp() 過濾 activeOnly 標記的加成(僅主動戰法傷害生效, 見士爭先赴)。批40 B:
    // isCharge(可選, 對稱isActive) —— 傳入本次傷害是否為突擊戰法所致, 供 amp() 過濾
    // chargeOnly 標記的加成(僅突擊戰法傷害生效/降低, 見一鼓作氣/藏刀)。
    // 批52j: 捕獲狀態無法造成傷害
    if (src.captured > 0) return 0;
    // 英雄命世: 恐懼 —— 「造成傷害…有機率失敗」(與混亂無差別選標完全不同, 見 fearFailChance)
    if (src.fearDur > 0) {
      const fp = fearFailChance(src);
      if (rnd() < fp) {
        if (TRACE) lg(`　▸ ${src.nm} 因恐懼，造成傷害失敗（${Math.round(fp * 100)}%）`);
        return 0;
      }
    }
    let totalAmp = src.amp(kind, isNormal, isActive, isCharge, dotStatus, isNative);  // 禁近似令-批L: dotStatus(可選, 尾端新增, 向後相容既有全部呼叫點)—— 供k==="dot"分支傳入該次dot的具名狀態(才辯機捷 e.dmgFromStatus 過濾用); 批159: isNative同理(功不唐捐 nativeOnly)
    // 批125: ampVsLock —— 虎痴(k==="lockFocus")僅對focusTarget額外增傷, 對稱sgz.py damage()
    // 同批新增段落(刻意放在damage()而非amp()內: amp()有大量既有測試直接呼叫u.amp()單元測試,
    // 不想讓那些呼叫牽扯dst語意; damage()本身已同時持有src/dst兩端, 是更自然的判斷點)。
    if (src.ampVsLock && src.focusTarget === dst) totalAmp += src.ampVsLock;
    base *= totalAmp <= -1 ? 0 : 1 + Math.max(-0.9, totalAmp);
    // 禁近似令-批K: forcePierce(可選, 尾端新增, 向後相容既有全部呼叫點) —— dot 效果級 e.pierce:true
    // 專用(見 applyEffects k==="dot"分支), 取代「無視防禦」與「無視統率智力(atk-def公式本身)」
    // 被迫混用src.addbonus("pierce")(會連帶影響caster所有其他傷害來源, 而非只影響這一個dot段)
    // 的舊近似(獅子奮迅「叛逃狀態...無視防禦」, engine_wiring_gaps_misc族)。
    // 批137(user權威裁決2026-07-29「破陣只針對素質(謀略=智力 兵刃=統帥)帶來的減傷 不是無視
    // 陣法或指揮技能的減傷」): forcePierce 過去誤把 mit 也一併強制歸零(見上方 def 段註解),
    // 三筆百計多謀破陣傷害實測錨點(法正1052/馬岱1010/甘寧486)+圍師必闕叛逃DoT側交叉驗證
    // (密計誅逆「猶豫」減傷414/448/643三筆戰報明確顯示扣減%仍生效)一致證實: 目標身上的
    // mitig(陣法/指揮技/兵書/控制debuff等一切非「屬性差值」的減傷來源)在破陣/無視防禦傷害下
    // 依然正常生效, 不應被forcePierce一併清零。故本行移除forcePierce分支, mit恆按正常公式
    // 計算(forcePierce此後只透過上方def=0生效, 不再滲透進mit這一層), src.addbonus("pierce")
    // 部分穿透機制不受影響(維持原樣, 與forcePierce彼此獨立正交)。見
    // calibration_anchors.json pierce_dmg_20260729 完整實測數據與推導過程。
    // 批157(看破語意錯置修正, user 2026-08-04裁決): 新增 ignoreMitig ——「看破」(威武並昭)
    // 的遊戲語意是「無視目標一定比例『的減傷效果』」, 過去唯一入口 src.addbonus("pierce") 是
    // 「乘法折算目前mit值的X%」(勝戰/堅強之花/虎痴/坐斷東南等既有「破陣」族沿用CO批4 user已
    // 審核的既有慣例, 本批不動), 但 user 提供的實戰證言(oracle, 2026-08-04)「SP馬超觸發看破
    // 後, 不太懼怕藤甲」明確要求「看破期間藤甲兵(mitig 24%)的減傷對其攻擊近乎無效」——乘法
    // 折算(33%看破 × 24%藤甲 = 剩16.08%mit, 仍有顯著減傷殘留)與此行為不符。
    // user 2026-08-04圈定範圍二次放寬(取代較早的「僅戰法來源」草案): 看破無視「所有『受到
    // 傷害降低xx%』類效果, 不限來源」——戰法(藤甲兵/軍民同心)、兵書(掩虛6%, 見
    // bingshu_parsed.json)、裝備/緣分皆算, 因為它們全部落地在同一個k=="mitig" bucket裡(此
    // Unit.adds陣列, 見addbonus("mitig",...)消費端), 判定條件簡化成單一條件「效果類型=mitig」,
    // 不再需要區分來源。仍然不動: 屬性減傷(deff, 破陣pierce的地盤, 走force_pierce獨立通道,
    // 完全不在mit這個bucket裡)/兵種克制(counterMult, 另一乘法層)/規避·抵禦(dodge/block, 免傷
    // 而非減傷%, 根本不在mit bucket裡)。經查證: 兵種營Lv10的-2.5%受傷(CAMP_PCT_PER_LV)確實
    // 也是用 this.adds.push(["mitig", camp_lv*CAMP_PCT_PER_LV, 9999, "兵種營", ...]) 注入同一顆
    // mitig bucket(非獨立乘區), 故本次一併納入看破可無視範圍(user「若不是走mitig效果鏈就維持
    // 不受影響」的但書條件不成立, 見scratchpad/_b157_ledger.md記錄此項查證)——此圈界批158不動。
    // 批158(機率制重修, user 2026-08-04裁決「33%受速度影響 發動看破 不是33%-24%藤甲 不要
    // 自作主張」駁回批157): 批157把「每回合...獲得16.5%→33%看破」誤讀成「33%是無視減傷的
    // 幅度」, 據此發明的「減法扣點」(mit-ignoreMitigVal, 上一段所述)是統籌過度推導, 已被
    // user推翻。原文語法其實是「每回合[獲得]33%[的]看破」——33%是『這一回合是否獲得看破狀態』
    // 這件事本身的發動機率(受速度影響縮放, 見tactics_parsed.json威武並昭effects[0].rate+
    // rateScale:"speed", 沿用全庫既有effects[].rate+rateScale機率縮放慣例, applyEffects()
    // 通用eRate前置區塊+everyRound分支已完整支援, 無需引擎新增擲骰邏輯), 一旦當回合成功
    // 判定, 造成傷害時對目標的mitig是完全無視(歸零), 並非按33%打折扣。ignoreMitig 現在只是
    // 一個「存在即代表本回合已判定成功, 数值本身不再有意義」的binary旗標(val 恆為1, 見
    // tactics_parsed.json effects[0]._note4), 疊在既有pierce乘法折算「之後」(mitAfterPierce
    // 先算完才判定是否歸零), 兩者彼此獨立正交、對既有pierce族(勝戰/堅強之花/虎痴/坐斷東南)
    // 零回歸——這些戰法從未寫入ignoreMitig bucket, src.addbonus("ignoreMitig")對它們恆為0。
    const pierceKeep = 1 - Math.min(1, src.addbonus("pierce"));
    // 批164: 補傳isActive/isCharge(damage()既有參數, 過去只傳isNormal)供上方新增的mitig
    // activeOnly/chargeOnly旗標過濾(見addbonus()內activeOnly/chargeOnly定義處註解)。
    const mitAfterPierce = dst.addbonus("mitig", kind, isNormal, isActive, isCharge) * pierceKeep;
    // 批158: 二元歸零(取代批157的減法扣點) —— 看破狀態存在(src.addbonus("ignoreMitig")>0)則
    // 本次mit直接歸零(完全無視mitAfterPierce, 不論其原始值多大), 不存在則mit=mitAfterPierce
    // 原樣, 兩態之間無中間值(不再有「未滿級部分抵銷」這種按幅度折算的行為)。
    const mit = src.addbonus("ignoreMitig") > 0 ? 0 : mitAfterPierce;
    base *= Math.max(0.1, 1 - mit);
    // 禁近似令-批K: preDmgHook —— 「傷害結算前攔截修正」(pre_damage_intercept族, 見 Unit
    // 建構式 this.preDmgHooks 註解)。攻擊方(src)自己掛的 probVoid 與防禦方(dst)自己掛的
    // probMitig/stepMitig/deferSettle 皆在此處(amp/mitig/crit皆已算完之後, 隨機帶之前)消費,
    // 與 crit 同屬「這一下攻擊有沒有命中某個離散事件」的獨立判定層, 不受 amp -90%封頂/crit
    // 隨機帶影響, 也不影響它們。
    if (src.preDmgHooks && src.preDmgHooks.length) {
      for (const h of src.preDmgHooks) {
        if (h.dmgType && h.dmgType !== kind) continue;
        if (h.hookKind === "probVoid" && rnd() < (h.rate || 0)) {
          base *= Math.max(0, 1 - (h.val ?? 1));
          if (TRACE) lg(`　▸ ${src.nm} 攻擊結算前被攔截, 本次傷害降低${Math.round((h.val ?? 1) * 100)}%`);
        } else if (h.hookKind === "stepMitig" && h.selfAmp) {
          // 批147(蕙質蘭心): selfAmp旗標——同一組val/step/max/hits既表達「受到傷害降低」(dst
          // 迴圈消費, 每次受擊遞增hits)也表達「造成傷害降低」(此處src迴圈消費, 只讀不遞增,
          // 避免同一層數被雙重消耗), 對應原文「每層使自身造成和受到傷害降低5%→10%」單一疊層
          // 同時影響雙方向。與捨身救主(同款hookKind:"stepMitig"但無selfAmp旗標, 純防禦方向)
          // 互不干擾。
          const effHits = Math.min(h.hits, h.max ?? 30);
          const cur = Math.max(0, (h.val ?? 0) + (h.step ?? 0) * effHits);
          if (cur > 0) base *= Math.max(0, 1 - cur);
        }
      }
    }
    if (dst.preDmgHooks && dst.preDmgHooks.length) {
      for (const h of dst.preDmgHooks) {
        if (h.dmgType && h.dmgType !== kind) continue;
        if (h.hookKind === "probMitig") {
          if (rnd() < (h.rate || 0)) {
            base *= Math.max(0, 1 - (h.val || 0));
            if (TRACE) lg(`　▸ ${dst.nm} 受到傷害結算前被攔截降低${Math.round((h.val || 0) * 100)}%`);
          }
        } else if (h.hookKind === "stepMitig") {
          const effHits = Math.min(h.hits, h.max ?? 30);
          const cur = Math.max(0, (h.val ?? 0) + (h.step ?? 0) * effHits);
          if (cur > 0) base *= Math.max(0, 1 - cur);
          h.hits += 1;
        } else if (h.hookKind === "deferSettle") {
          const deferAmt = base * (h.pct || 0);
          base -= deferAmt;
          const rounds = h.delayRounds || 3;
          dst.deferredDmg = dst.deferredDmg || [];
          dst.deferredDmg.push({ amt: (deferAmt * (1 - (h.reducePct || 0))) / rounds, left: rounds });
          if (TRACE) lg(`　▸ ${dst.nm} ${Math.round(deferAmt)}傷害延後結算(降低${Math.round((h.reducePct || 0) * 100)}%後分${rounds}回合)`);
        } else if (h.hookKind === "resourceMitig") {
          // 批159 A建(丹陽兵): 消耗共享資源池(h.holder.danyangPool)抵擋這一下傷害, 上限
          // h.mitigPct比例(陶謙統領時已在push端算好較高值), 消耗量=實際折抵掉的傷害額
          // (1:1傷害等效單位, 池不足時只折抵到池耗盡為止, 非「全有全無」的機率式probMitig)。
          const holder = h.holder;
          if (holder && holder.danyangPool > 0) {
            const want = base * (h.mitigPct ?? 0);
            const consumed = Math.min(holder.danyangPool, want);
            if (consumed > 0) {
              base -= consumed;
              holder.danyangPool -= consumed;
              if (TRACE) lg(`　▸ ${dst.nm} 消耗丹陽兵${Math.round(consumed)}, 抵擋謀略傷害(丹陽兵剩餘${Math.round(holder.danyangPool)})`);
            }
          }
        }
      }
    }
    // 批H: 會心(兵刃暴擊)/奇謀(謀略暴擊)真擲骰層 —— 禁近似令下取代全庫14筆「crit-ev」期望值
    // 折算(見 no_approx_inventory.json crit_system_primitive族/engine_limitations.md本節)。
    // 機制: 每次造成傷害時, 先擲一次crit判定, rate=src此刻所有「會心/奇謀機率」來源加總
    // (k==="critUp", 依dmgType分流: dmgType="phys"=會心/兵刃暴擊, dmgType="intel"=奇謀/謀略
    // 暴擊, 與amp/mitig既有dmgType路由慣例完全一致, 呼叫端傳入的kind本就已是phys/intel);
    // 命中則本次傷害額外乘上(1+critMult), critMult=1.0(官方戰報實測基準「觸發會心,
    // 兵刃傷害提升100.00%」, 見calibration_anchors.json crit節)+critDmgUp累加(k==="critDmgUp",
    // 「會心傷害/奇謀傷害+X%」幅度修飾語, 如華服/長慮, 同dmgType路由, 未命中crit則此層不
    // 生效也不消費critDmgUp)。與amp是「機率來源(critUp)」與「幅度來源(critDmgUp)」分離、
    // 但透過同一個離散事件(擲骰命中與否)耦合的雙層設計, 不同於amp的單一靜態疊加值。
    // 乘法層疊順序: 疊在amp/mitig之後(倍率獨立於±4%隨機帶之前) —— crit是「這一下攻擊有沒有
    // 命中會心」的二元判定, 不應被視為amp累加的一部分(amp封頂-90%/總和<=-1虛弱語意不應牽動
    // crit判定), 也不應被隨機帶±4%「稀釋」掉critRate本身的擲骰獨立性(±4%是每次攻擊都有的
    // 基礎浮動, crit是額外的、獨立擲一次的二元事件, 兩者互不影響, 詳見engine_limitations.md
    // 本節「與amp/mitig/±4%隨機帶的結算順序」)。
    const critRate = src.addbonus("critUp", kind, isNormal, isActive, isCharge);
    if (critRate > 0 && rnd() < critRate) {
      const critBonus = 1.0 + src.addbonus("critDmgUp", kind, isNormal, isActive, isCharge);
      base *= (1 + critBonus);
      if (TRACE) lg(`　▸ ${src.nm} 觸發${kind === "phys" ? "會心" : "奇謀"}, ${kind === "phys" ? "兵刃" : "謀略"}傷害提升${(critBonus * 100).toFixed(2)}%`);
    }
    // 傷害不浮動(user權威規則2026-07-11): 同條件傷害為定值, 移除舊±4%隨機帶
    // (早期存疑保留, 現經user確認遊戲傷害數字不浮動)。會心仍是離散擲骰(上方), 非連續浮動。
    const finalDmg = Math.max(0, base);
    // 批159 A建(丹陽兵資源池前置): 累計src本回合造成的兵刃傷害總量(_physDmgThisRound),
    // 供k==="danyangFill"(見applyEffects同批新增分支)於下回合開始前讀取「上一回合我軍全體
    // 造成的兵刃傷害」並歸零重新計數。掛在damage()尾端(全庫唯一傷害結算出口, 涵蓋普攻/主動/
    // 突擊/dot/反擊/裝備反彈等全部來源, 對應本文「我軍全體造成的兵刃傷害」無來源限定的語意)
    // ——只在kind==="phys"(兵刃, 非謀略)且src為有效Unit時累計, 對戰鬥結果零副作用(純統計
    // 累加, 不影響傷害本身)。
    if (kind === "phys" && src) src._physDmgThisRound = (src._physDmgThisRound || 0) + finalDmg;
    // 批172(麾軍結陣資源池前置): dmgDoneAccum累計(對稱上方_physDmgThisRound「本回合」計數
    // 但這個是「全戰鬥累計不歸零」版, 供burstActionFor() accumScope式team-wide讀取消費,
    // 見Unit建構式this.dmgDoneAccum宣告處docstring)。同一finalDmg同時累計進兩個獨立欄位
    // (各自不同消費者/不同生命週期), 互不影響。
    if (kind === "phys" && src) src.dmgDoneAccum = (src.dmgDoneAccum || 0) + finalDmg;
    return finalDmg;
  }
  // 批61新原語: applyTeamSplit —— 義心昭烈「當自身兵力首次低於30%→40%時，使我軍全體受到
  // 傷害時會分攤25%→50%傷害，持續1回合」的團隊傷害分攤(damage-split)機制。設計取捨(見
  // 該戰法k==="teamDamageSplit"施加端註解): 廣播套用於我軍全體(每個alive隊友皆設定
  // teamSplitDur/teamSplitRatio), hit()結算「dst最終應承受的這一份傷害」時呼叫本函式,
  // 把其中 ratio 比例的份額除以「當下存活我軍人數」(dst自己也算1人)均攤給包含dst在內的
  // 全體隊友, dst自己只淨承受 amt×(1-ratio) + 自己那一份 amt×ratio/n = amt×(1-ratio×(n-1)/n)。
  //
  // 掛點: hit()內「dst最終要付的這一筆troop」有兩處(guardian分擔後的dShare/無guardian的
  // 全額dmg), 皆先經過本函式轉換再真正扣troop——對稱既有guardian/absorbGuards(單一固定
  // 代承者)與dmgShare(隨機拉1人分攤, 但不減少dst自己的份, 純加成打法)這兩族「跨單位傷害
  // 轉移」precedent, 但這裡是N人平均分攤(true split, 減少dst份額+均攤給隊友), 用
  // _FIGHT_CTX.alliesOf(dst)取得dst自己的隊伍(對稱dmgShare既有寫法), 非遞迴呼叫hit()(直接
  // 扣troop, 避免雙方皆持有類似機制時的無窮遞迴風險, 同dmgShare既有設計原則)。
  //
  // 不影響 onEvent/onDeal 回傳的 dmg 參數(呼叫端仍讀原始未分攤的dmg) —— 與guardian/
  // absorbGuards既有行為一致(這兩者也不改動傳給onEvent/onDeal的dmg), 語意上「這次攻擊造成
  // 了多少傷害」應反映攻擊方的輸出, 不受防守方内部如何分攤影響, 見hit()呼叫端dmg參數用途
  // (e.ofDamage等傷害比例效果本就该读攻擊本身的量, 非分攤後的個人承受量)。
  function applyTeamSplit(dst, amt, wr) {
    if (!(amt > 0) || !(dst.teamSplitDur > 0) || !_FIGHT_CTX.alliesOf) return amt;
    const mates = _FIGHT_CTX.alliesOf(dst).filter(x => x.alive);  // 含dst自己
    const n = mates.length;
    if (n <= 1) return amt;  // 只剩自己一人, 無從分攤
    const ratio = Math.max(0, Math.min(1, dst.teamSplitRatio || 0));
    if (ratio <= 0) return amt;
    const shared = amt * ratio;
    const perShare = shared / n;
    for (const m of mates) {
      if (m === dst) continue;
      m.troop -= perShare; m.wounded += perShare * wr;
      fireSelfReactive(m, "dmgThreshold", bumpDmgAccum(m, perShare));
      if (TRACE) lg(`　▸ ${dst.nm} 分攤傷害 ${Math.round(perShare)} 給 ${m.nm}`);
    }
    return amt - shared + perShare;  // dst自己: (1-ratio)份 + 自己那一份perShare
  }
  // 批156(重啟檢查戰役收尾, 捨身救主doubleTrigger接線): fireCounters() —— 從 hit() 抽出的
  // 反擊(dst.counters多實例清單)結算段, 抽出理由: 捨身救主doubleTrigger消費端(見 hit() 尾端)
  // 需要「同一下傷害事件」把反擊結算再跑一次(第二次獨立擲prob/maxPerRound判定, 傷害數值dmg
  // 不重算, 只是多一次觸發機會), 抽成獨立函式讓正常路徑與doubleTrigger重播路徑共用同一份邏輯,
  // 避免複製貼上兩份日後各自漂移。行為與抽出前逐行等價(純搬移, 零回歸)。
  function fireCounters(dst, src, dmg, isNormal, kind, onDeal) {
    for (const c of dst.counters.slice()) {
      if (!(dst.alive && src.alive)) break;   // 前一個反擊實例可能已把 src 打死, 死者不再被反擊
      if (c.normalOnly && !isNormal) continue;  // 批G: normalOnly限定只在普攻(isNormal=true)時觸發, 省略時向後相容
      // 批58: c.maxPerRound(選填) —— 「每回合最多觸發N次」上限(千里走單騎「每回合最多觸發1次」
      // user抓錯: 舊版完全無此上限)。省略時向後相容(無上限, 全庫既有counter資料行為不變)。
      // 用 counterFireCount(Map, 鍵=counter實例c本身, 每回合於decayDurations()隨hitFlags同cadence
      // 重置)計數已觸發次數, 達上限則跳過(不擲prob, 不計入額外嘗試), 未達上限才繼續往下擲prob。
      if (c.maxPerRound != null && (dst.counterFireCount.get(c) || 0) >= c.maxPerRound) continue;
      if (rnd() >= (c.prob ?? 1)) continue;
      // 行為稽核修復(批M): c.dynamicKind —— 原文「對應類型的傷害(受對應屬性影響)」(溯江搖櫓)
      // 意指反擊傷害類型應與「這次受到的傷害類型」動態一致(被兵刃打→兵刃反擊, 被謀略打→
      // 謀略反擊), 取代舊有counter固定用grant時儲存的kind值(不隨每次觸發的來襲傷害類型變動)。
      // 帶dynamicKind時直接用本次hit()呼叫傳入的kind參數(來襲攻擊的實際類型), 省略時向後
      // 相容維持原行為(c.kind固定值)。kind本身已決定傷害縮放屬性(phys用武力/intel用智力,
      // 內建於damage()公式), 不需額外scale欄位。
      const ck = c.dynamicKind ? kind
        : (c.kindByStat === "maxForceIntel" ? (dst.eff("force") >= dst.eff("intel") ? "phys" : "intel")
          : (c.kind || "phys"));
      // 禁近似令-批K: c.ofDamage(engine_wiring_gaps_misc族) —— 對稱heal既有e.ofDamage慣例
      // (依本次觸發事件的實際傷害量比例輸出), 取代反擊固定用coef重新計算一次全新damage()的
      // 舊近似(裝備「受到普通攻擊時,反彈5%傷害」——反彈的是「這一下實際承受的傷害量」的5%,
      // dmg是本次已經過block/shield折算後的實際傷害量)。
      const cd = c.ofDamage != null ? dmg * c.ofDamage : damage(dst, src, c.coef ?? 1, ck); src.troop -= cd; src.wounded += cd * woundedRate(CUR_R);
      fireSelfReactive(src, "dmgThreshold", bumpDmgAccum(src, cd));  // 禁近似令-批L
      statFire(dst, c.srcName || "反擊"); statDmg(dst, c.srcName || "反擊", cd);  // 批107
      if (TRACE) lg(`　↩ ${dst.nm} 反擊 ${src.nm} 損兵 ${Math.round(cd)}，剩餘 ${Math.max(0, Math.round(src.troop))}`);
      // 批52e/f: 反擊亦計「造成傷害」(文武雙全等); 零傷(抵禦/虛弱)仍觸發
      if (onDeal && dst.alive) onDeal(dst, src, false, ck, cd);
      // 批58: 本次反擊已成功結算(通過normalOnly/maxPerRound/prob三道閘門), 若有maxPerRound
      // 上限才計數(省略時不建立Map條目, 避免無上限的既有counter資料無謂增長Map)。
      if (c.maxPerRound != null) dst.counterFireCount.set(c, (dst.counterFireCount.get(c) || 0) + 1);
    }
  }
  function hit(src, dst, coef, kind, isNormal, onEvent, onDeal, isActive, isCharge, forcePierce, srcTag, isNative) {  // 批31 A: isActive(可選, 尾端新增, 向後相容既有全部呼叫點)—— 傳入本次傷害是否為主動戰法所致; 批40 B: isCharge(可選, 對稱isActive)—— 傳入本次傷害是否為突擊戰法所致; 英雄命世: forcePierce(可選, 第10參)透傳damage; 批107: srcTag(可選, 第11參, 尾端新增, 向後相容既有全部呼叫點)—— 本次傷害歸屬的統計來源名(戰法名/"普攻"等), 供對戰列表統計層(見hit()尾端 statDmg 呼叫點); 批159: isNative(可選, 第12參, 尾端新增, 向後相容)—— 傳入本次傷害是否為caster自帶戰法所致(功不唐捐 nativeOnly)
    // 禁近似令-批K: wasAlive(engine_wiring_gaps_misc族, on-kill事件) —— 記錄本次命中前dst是否
    // 存活, 供下方「本次命中後dst.troop<=0」的擊殺判定精準抓「這一下才是致命一擊」(而非對已死
    // 單位重複觸發), 見虎痴 pierce.onKill 消費端。
    const wasAlive = dst.troop > 0;
    if (!src.surehitDur && dst.dodgeDur && (dst.dodgeDmgType == null || dst.dodgeDmgType === kind) && rnd() < dst.dodgeProb) {  // 規避: 完全迴避一次傷害(必中無視); 批G: dodgeDmgType限定只對該類型(phys/intel)生效, null=向後相容不分類型
      if (TRACE) lg(`　→ ${dst.nm} 規避了攻擊`);
      if (onEvent) onEvent(dst, src, isNormal, 0, kind);  // 批39 C: 補傳kind(本次傷害類型), 供onHit()對稱dealtDamage的e.when.dmgType過濾(見下方onEvent呼叫端與onHit定義)
      return;
    }
    let dmg = damage(src, dst, coef, kind, undefined, isNormal, isActive, isCharge, forcePierce, undefined, isNative);  // 批28 B3/批31 A/批40 B: 傳入isNormal/isActive/isCharge供amp()過濾normalOnly/activeOnly/chargeOnly標記的加成; 英雄命世: forcePierce透傳; 批159: isNative透傳(功不唐捐 nativeOnly)
    // 批22: block(次數型格擋, 抵禦/警戒同族) —— 判定順序 dodge→block→shield→傷害(見紅線指示)。
    // 每次受擊消耗1次(不論本次傷害量多寡), val=1.0(如「抵禦」)完全格擋歸零本次傷害,
    // val=0.x(如「警戒」-75.35%)按比例打折。用光即從陣列移除, 供 TRACE 顯示「剩餘N層」。
    // 批35 D: BLOCK_CONSUME_THRESHOLD —— grok查證機鑑先識原文「受到的傷害超過自身可攜帶
    // 最大兵力的6%時(最低100兵力)」才消耗1次警戒並減傷(見 engine_limitations.md 第30節/
    // tactic_corrections.json「機鑑先識」)。過去版本無門檻, 每次受擊必消耗, 高估警戒觸發
    // 頻率(低傷害的普攻/持續傷害也會誤耗掉寶貴的警戒層數)。用本次「格擋前原始傷害」dmg
    // 與 BLOCK_CONSUME_THRESHOLD(=START_TROOP×6%, 下限100)比較, 未達門檻則不消耗、不減傷,
    // 照常全額打進去(與抵禦/警戒完全跳過同義)。
    if (dst.block.length && dmg > BLOCK_CONSUME_THRESHOLD) {
      // 批G: 傳入本次傷害類型kind, 只消耗未限定類型或類型相符的格擋層(見consumeBlock docstring);
      // TRACE用的殘餘層數b改為consumeBlock內部消耗後的那一筆(第一筆符合dmgType條件者), 而非
      // 恆定讀取block[0](dmgType過濾後可能消耗到非索引0的格擋層)。
      const matchIdx = dst.block.findIndex(bb => bb.dmgType == null || bb.dmgType === kind);
      const b = matchIdx >= 0 ? dst.block[matchIdx] : null;
      const blockVal = dst.consumeBlock(kind);
      dmg *= Math.max(0, 1 - blockVal);
      if (TRACE && b) lg(`　▸ ${dst.nm} ${blockVal >= 1 ? "抵禦" : "警戒"}生效` + (blockVal < 1 ? `（減傷${Math.round(blockVal * 100)}%）` : "") + `（剩餘${b.n > 0 ? b.n : 0}層）`);
      // 無雙CO批3新原語: blockConsumeHooks 消費端(坐釣鯨鰲「每當自身抵禦被消耗時...」) ——
      // b非null(真的消耗到一層, 非「無格擋可消耗」的no-op)才觸發。累計消耗次數計數器
      // (blockConsumedCount)不論本次消耗的是抵禦或警戒、也不論下方hook條件是否命中都要+1
      // (對應原文「自身抵禦被消耗時」事件本身, 非「觸發傷害次數」), 累計次數持續整場單調
      // 遞增。非遞迴設計: 直接扣troop(對稱既有counter反擊/counterGuards「不經hit(), 不遞迴」
      // 慣例), 避免雙方皆持有此機制時(如鏡像對局)透過hit()互相消耗對方block造成無窮遞迴。
      if (b) {
        dst.blockConsumedCount = (dst.blockConsumedCount || 0) + 1;
        if (dst.blockConsumeHooks && dst.blockConsumeHooks.length && _FIGHT_CTX.foesOf) {
          const wrBC = woundedRate(CUR_R);
          for (const h of dst.blockConsumeHooks) {
            const victims = _FIGHT_CTX.foesOf(dst).filter(x => x.alive && targetHas(x, h.ifEnemyHasStatus));
            for (const v of victims) {
              const rCoef = (h.coefPerConsume || 0) * dst.blockConsumedCount;
              const rdmg = damage(dst, v, rCoef, h.kind || "phys");
              v.troop -= rdmg; v.wounded += rdmg * wrBC;
              fireSelfReactive(v, "dmgThreshold", bumpDmgAccum(v, rdmg));
              statFire(dst, h.srcTag || "反擊"); statDmg(dst, h.srcTag || "反擊", rdmg);  // 批107
              if (onDeal && dst.alive) onDeal(dst, v, false, h.kind || "phys", rdmg);
              if (TRACE) lg(`　▸ ${dst.nm} 抵禦被消耗(累計第${dst.blockConsumedCount}次) → ${v.nm} 兵刃傷害 ${Math.round(rdmg)}（傷害率${Math.round(rCoef * 100)}%）`);
            }
          }
        }
      }
    }
    if (dst.shield && dst.shield.amt > 0) {                        // 護盾: 先於兵力扣減吸收傷害
      const absorb = Math.min(dst.shield.amt, dmg);
      dst.shield.amt -= absorb; dmg -= absorb;
      if (TRACE && absorb > 0) lg(`　▸ ${dst.nm} 護盾吸收 ${Math.round(absorb)}` + (dst.shield.amt <= 0 ? "（已破盾）" : ""));
      if (dst.shield.amt <= 0) dst.shield = null;
    }
    // 批107: 對戰列表統計層 —— 此刻dmg已經過damage()基礎公式+block/shield折算, 是這一下
    // 攻擊「實際輸出」的最終量(guardian/absorbGuards/teamSplit只決定敵方由誰承受, 不改變
    // src輸出了多少), 故在此(guardian分流之前)單點記帳, 涵蓋本函式所有下游分支, 不重複計算。
    statDmg(src, srcTag, dmg);
    const wr = woundedRate(CUR_R);        // 批18: 傷兵池 —— 本次受到的傷害按當前回合轉化率計入(準備階段 CUR_R=0 用第1回合檔)
    // 批J(禁近似令-transfer轉移族): absorbGuards(單次全額代承, redirect.guardFor:"leader")
    // —— 優先於下方常駐 guardian(%分擔every hit直到guardDur到期)判斷: 只在普攻(isNormal)時,
    // 找第一個「本回合(對該代承者而言)尚未觸發過」的登記項, 把「這一下」攻擊的傷害(依
    // ag.share, 預設1.0=全額)轉給該代承者, dst 只承受剩餘部分(share<1時); 找到就處理完這一下
    // 的兵力轉移, 不再落入下方 guardian 常駐邏輯(兩者互斥擇一, 避免同一下傷害被兩套機制各自
    // 折算一次, 造成傷害量憑空增減)。節流鍵沿用 counterGuards 慣例(掛在代承者自己的 hitFlags
    // 上, 而非 dst 身上——「每個代承單位每回合最多代承1次」, 對應原文guardFor機制既有的節流
    // 語意)。
    let absorbed = false;
    if (isNormal && dst.alive) {
      for (const ag of dst.absorbGuards) {
        if (!ag.unit.alive || ag.unit === dst) continue;
        if (ag.unit.hitFlags.has(ag)) continue;
        if (rnd() >= (ag.prob ?? 1)) continue;
        ag.unit.hitFlags.add(ag);
        const aShare = ag.share ?? 1.0, aAmt = dmg * aShare, dAmt = dmg * (1 - aShare);
        ag.unit.troop -= aAmt; ag.unit.wounded += aAmt * wr;
        fireSelfReactive(ag.unit, "dmgThreshold", bumpDmgAccum(ag.unit, aAmt));  // 禁近似令-批L: 一身是膽累積傷害門檻(見bumpDmgAccum/fireSelfReactive註解), 涵蓋範圍對稱wounded
        if (dAmt > 0) { dst.troop -= dAmt; dst.wounded += dAmt * wr; fireSelfReactive(dst, "dmgThreshold", bumpDmgAccum(dst, dAmt)); }
        if (TRACE) lg(`　▸ ${ag.unit.nm} 代${dst.nm}承受此次普攻傷害 ${Math.round(aAmt)}` + (aShare < 1 ? `（${dst.nm}自行承受剩餘${Math.round(dAmt)}）` : ""));
        absorbed = true;
        break;
      }
    }
    if (!absorbed) {
      const g = dst.guardian;
      if (g && g.alive && g !== dst && !(dst.guardNormalOnly && !isNormal)) {
        const gShare = dmg * dst.guardShare, dShareRaw = dmg * (1 - dst.guardShare);
        g.troop -= gShare; g.wounded += gShare * wr;
        fireSelfReactive(g, "dmgThreshold", bumpDmgAccum(g, gShare));  // 禁近似令-批L
        const dShare = applyTeamSplit(dst, dShareRaw, wr);  // 批61: 義心昭烈team split(見其定義處)
        dst.troop -= dShare; dst.wounded += dShare * wr;
        fireSelfReactive(dst, "dmgThreshold", bumpDmgAccum(dst, dShare));  // 禁近似令-批L
      }  // normalOnly 援護: 戰法傷害(isNormal=false)不轉移
      else { const finalDmg = applyTeamSplit(dst, dmg, wr); dst.troop -= finalDmg; dst.wounded += finalDmg * wr; fireSelfReactive(dst, "dmgThreshold", bumpDmgAccum(dst, finalDmg)); }  // 禁近似令-批L; 批61: applyTeamSplit
    }
    if (TRACE) lg(`　→ ${dst.nm} 損兵 ${Math.round(dmg)}，剩餘 ${Math.max(0, Math.round(dst.troop))}` + (dst.troop <= 0 ? " 【擊破】" : ""));
    // 禁近似令-批K: onKillGrants(engine_wiring_gaps_misc族) —— 「這一下」把dst由存活打至
    // 陣亡(wasAlive且現在troop<=0)時, 消費src身上登記的擊殺獎勵清單(見k==="pierce"+e.onKill
    // 註冊端), 取代虎痴「破陣(擊敗鎖定目標後無視統率智力)需擊敗鎖定目標才獲得, 約後半場生效
    // →val×0.5折算」的EV近似, 改為真正「擊敗目標的那一刻」才授予, 之後常駐到戰鬥結束。
    if (wasAlive && dst.troop <= 0 && src.alive && src.onKillGrants && src.onKillGrants.length) {
      for (const g of src.onKillGrants) {
        if (g.kind === "pierce") src.pushAdd("pierce", g.val, g.dur ?? 99, "onKill:pierce");
        if (TRACE) lg(`　▸ ${src.nm} 擊敗${dst.nm}, 獲得破陣(無視統率智力)`);
      }
      src.onKillGrants = [];
    }
    // 批162(禁近似戰役chunk4 A建, 毒泉拒蜀A3): s.normalOnly(選填, 於k=="settle"效果段設定
    // settle記錄時寫入, 對應e.normalOnly) —— 限定「只有普通攻擊才疊加猛毒層數」(原文「每次
    // 該武將受到普通攻擊時疊加1層猛毒」), 取代過去「任意來源傷害皆疊層」的過寬近似(戰法傷害
    // 也會誤疊層, 較原文寬鬆, 使猛毒提前爆發)。省略時維持既有零回歸(密計誅逆等其餘settle
    // 用例不受影響)。
    // 批170(種族標籤引擎接線, 毒泉拒蜀B建): s.attackerTagBonus(選填, 種族標籤字串, 見k=="settle"
    // 效果段設定settle記錄時寫入, 對應e.attackerTagBonus)——「我軍異民族武將造成的非普通攻擊
    // 傷害同樣會疊加猛毒層數」, 解除批162遺留_todo(generals.json當時缺種族細分類欄位,
    // 批169已補上g.tags)。normalOnly與attackerTagBonus是OR關係(疊層條件符合任一即觸發):
    // 普攻(isNormal)無條件疊層, 非普攻僅當攻擊者(src)持有attackerTagBonus指定標籤時才疊層。
    if (dst.settle && (!dst.settle.normalOnly || isNormal || (dst.settle.attackerTagBonus && hasTag(src, dst.settle.attackerTagBonus)))) dst.settle.layers = Math.min(dst.settle.max, dst.settle.layers + 1);
    // 禁近似令-批K: dmgShare(engine_wiring_gaps_misc族) —— 「使其任一目標受到傷害時會回饋X%
    // 傷害給其他敵軍」的傷害轉嫁給隊友機制(連環計), 與既有redirect(轉移給我方指定守護者,
    // 承受方向)/absorbGuards/counter(還擊來源自己)方向都不同——這裡是「dst自己已經吃了這下
    // 傷害之後, 額外再拉一個dst的隊友一起分攤」, 用 _FIGHT_CTX.alliesOf(dst) 取得dst自己的
    // 隊伍(對dst而言的「我方」, 即src視角的敵方隊伍), 排除dst自己後隨機選一位分攤val×dmg。
    // dmg>0(含被block/shield折算後的實際值)才觸發, 避免對零傷害攻擊也拉一個隊友陪打。
    if (dmg > 0 && dst.dmgShare && dst.alive && _FIGHT_CTX.alliesOf) {
      const mates = _FIGHT_CTX.alliesOf(dst).filter(x => x.alive && x !== dst);
      if (mates.length) {
        const buddy = mates[Math.floor(rnd() * mates.length)];
        const shareAmt = dmg * dst.dmgShare.pct;
        buddy.troop -= shareAmt; buddy.wounded += shareAmt * wr;
        fireSelfReactive(buddy, "dmgThreshold", bumpDmgAccum(buddy, shareAmt));  // 禁近似令-批L
        if (TRACE) lg(`　▸ ${dst.nm} 受傷回饋 ${Math.round(shareAmt)} 給 ${buddy.nm}`);
      }
      // 批151(重啟檢查chunk7): dmgShare.healCaster/healPct —— 連環計本文「相當於傷害值2.5%→5%
      // 的治療給龐統自身」(受智力影響, 與上方pct同一顆scale於push時已算好, 見k==="dmgShare"
      // 落地端svVal), 與上面「回饋X%給其他敵軍」是dst受傷同一刻的兩個獨立比例效果, 非互斥
      // (原資料曾誤用effects[1]單獨heal+when.on:"dealtDamage"錯誤綁在「龐統自己造成傷害」而非
      // 「鐵鎖目標任一受到傷害」, 且未綁2回合窗, 見連環計_note)。healCaster可能與buddy是不同
      // 單位(healCaster是我方施法者, buddy是dst自己隊伍裡的敵軍), 兩段各自獨立生效。dmgShare
      // 目前僅連環計一個消費者, 新增此欄位對其餘既有資料零回歸(healCaster/healPct未設時恆為
      // undefined/0, 下方判斷式恆不觸發)。
      if (dst.dmgShare.healCaster && dst.dmgShare.healCaster.alive && dst.dmgShare.healPct) {
        const hc = dst.dmgShare.healCaster;
        const healAmt = dmg * dst.dmgShare.healPct;
        const before = hc.troop;
        hc.troop = Math.min(START_TROOP, hc.troop + healAmt);
        statHeal(hc, "連環計", hc.troop - before);
        if (TRACE && hc.troop - before >= 1) lg(`　▸ ${hc.nm} 鐵鎖連環回饋 +${Math.round(hc.troop - before)}`);
      }
    }
    // 批8: 倒戈 —— 造成傷害時按比例回復自身兵力(以本次造成的傷害量 dmg 為基準), 上限
    // START_TROOP。狀態疊加精修批(user追加規則, coordinator訊息): 攻心/倒戈為 NAMED_STATUS
    // "multi"(可共存)具名狀態, 改逐一走訪 src.lifesteals(多實例清單, 對稱上方 dst.counters
    // 反擊的逐筆結算慣例) —— 每個獨立來源各自按自己的 val 回復, 總回復量=各實例加總(數學上
    // 與前批 ls=src.addbonus("lifesteal") 單一標量寫法完全等價, 因回復量對val線性可加:
    // sum(val_i)×dmg == sum(val_i×dmg); 差異在於現在逐筆結算, 使個別來源在decayDurations()
    // 各自獨立到期、未來可各自於TRACE歸因, 不再是單一去向不明的加總值)。
    // 批G: lifestealGiven(倒戈效果量加成) —— 對稱既有healGiven(施放的治療×(1+val)), 掛在
    // src(倒戈觸發者)自己身上, 使倒戈本身回復的兵力量再乘上(1+val); 這是「自身攻心效果+X%」
    // 的自我buff(長慮), 不是具名狀態多實例, 維持既有addbonus加總語意不變, 對所有倒戈實例
    // 套用同一個加成倍率(只算一次, 迴圈外先算好, 避免每筆重複addbonus)。
    if (src.lifesteals.length && src.alive) {
      const givenMult = Math.max(0, 1 + src.addbonus("lifestealGiven"));
      for (const _ls of src.lifesteals.slice()) {
        // 批103: 施放者歸因(user裁決「倒戈都會失效」)——本筆倒戈來自command/passive戰法且其
        // 施放者(可能是隊友, 非src本人)當下偽報中時, 本回合暫停生效(暫停非移除, 條目仍在
        // src.lifesteals裡, decayDurations()到期照舊處理, 偽報過期後自動恢復生效)。
        if ((_ls.srcTacType === "command" || _ls.srcTacType === "passive") && _ls.srcCaster && _ls.srcCaster.fakeReportDur > 0) continue;
        // 批123: dmgType 過濾(經天攻心「造成謀略傷害時」); 未帶=全類型(倒戈零回歸)
        if (_ls.dmgType && _ls.dmgType !== kind) continue;
        const before = src.troop;
        src.troop = Math.min(START_TROOP, src.troop + dmg * _ls.val * givenMult);
        statHeal(src, _ls.srcName || "攻心/倒戈", src.troop - before);  // 批107
        if (TRACE && src.troop - before >= 1) lg(`　▸ ${src.nm} 倒戈回復 +${Math.round(src.troop - before)}（來源:${_ls.srcName || "?"}）`);
      }
    }
    // 批33: onEvent/onDeal 補傳 dmg(本次結算後的實際傷害量, 已經過block/shield/代承折算,
    // 與寫入 wounded 池的量一致) —— 供 e.ofDamage(傷害比例治療) 反應式heal使用, 見
    // onHit()/dealtDamage() 呼叫端與 applyEffects() heal 分支(opt.dmg)。
    // 批39 C: 補傳kind(本次傷害類型, phys/intel) —— 供onHit()對when.dmgType/e.when.dmgType過濾
    // (對稱dealtDamage自批27起就有的dmgType過濾, 見下方dealtDamage定義), 修正damaged/attacked
    // 反應式路徑過去完全不分兵刃/謀略傷害觸發(剛勇無前/剛烈不屈「受到兵刃傷害時」誤及謀略傷害)。
    if (onEvent) onEvent(dst, src, isNormal, dmg, kind);
    // 批27 A: on:"dealtDamage" —— src(施加本次傷害的一方)反應式觸發, 只在非規避(確實造成
    // 傷害, 含被完全格擋/護盾吸收歸零的情形——「造成傷害」語意上仍是「打出了這一擊」, 只是
    // 傷害量被防禦手段抵銷, 與「規避=攻擊未命中」不同, 故僅 dodge 分支排除, block/shield
    // 歸零不排除)時才觸發, 傳入 kind 供 dmgType(兵刃/謀略)過濾判斷。
    if (onDeal && src.alive) onDeal(src, dst, isNormal, kind, dmg);
    // 批52d: 虎嗔 —— 實際受傷疊層, 滿 maxHits 立即結算+震懾
    if (dmg > 0 && dst.huchen && dst.alive) {
      dst.huchen.hits = Math.min(dst.huchen.maxHits, dst.huchen.hits + 1);
      if (dst.huchen.hits >= dst.huchen.maxHits) settleHuchen(dst, true);
    }
    // 反擊: 直接還擊 src(不經 hit, 不遞迴)。狀態疊加語意對齊批: 反擊為 NAMED_STATUS 已確認
    // 的 "multi"(可共存)具名狀態, 改逐一走訪 dst.counters(多實例清單) —— 每個獨立來源各自
    // 判定 prob/結算傷害, 全部生效(不像過去單一 dst.counter 只有一份, 多來源時後者覆蓋前者)。
    // 先淺拷貝快照(.slice())再迭代, 對稱 counterGuards/absorbGuards 既有防禦性快照慣例,
    // 避免結算過程中(理論上不會, 但保留彈性)增刪 counters 造成迭代期間清單變動的不確定行為。
    fireCounters(dst, src, dmg, isNormal, kind, onDeal);
    // 批28 B1: 守護式反擊(counterGuards) —— dst(如隊伍主將)受到普攻時, 由登記在
    // dst.counterGuards 裡的其他單位(如副將)代為反擊 src, 而非 dst 自己還手(見虎衛軍
    // 「我軍主將即將受到普攻時, 副將...對攻擊者造成兵刃傷害」)。只在普攻(isNormal=true)
    // 時觸發; 每個守護單位每回合最多觸發1次(對應原文「每回合最多觸發1次」), 用 hitFlags
    // 以 guardian 自身+效果物件為鍵節流(與 when.on 反應式的既有節流慣例一致)。
    if (isNormal && dst.alive && src.alive) {
      for (const g of dst.counterGuards) {
        const gu = g.unit;
        if (!gu.alive || gu === dst) continue;
        if (gu.hitFlags.has(g)) continue;
        if (rnd() < (g.prob ?? 1)) {
          gu.hitFlags.add(g);
          const gk = g.kind || "phys";
          // 批91(chunk09 finding-09-6): g.lossScaleMax —— 「受各自損失兵力影響,最多提高X%」
          // (虎衛軍), 依反擊者(gu)自身當下已損失兵力比例(0~1, 對稱既有hpPct/START_TROOP慣例)
          // 線性縮放本次反擊coef, 上限為lossScaleMax(如0.4=最多+40%)。省略此欄位時 gCoef 就是
          // 原本的 g.coef(向後相容, 零回歸)。
          const gCoef = g.lossScaleMax ? (g.coef ?? 1) * (1 + Math.max(0, Math.min(1, (START_TROOP - gu.troop) / START_TROOP)) * g.lossScaleMax) : (g.coef ?? 1);
          const gd = damage(gu, src, gCoef, gk);
          src.troop -= gd; src.wounded += gd * woundedRate(CUR_R);
          fireSelfReactive(src, "dmgThreshold", bumpDmgAccum(src, gd));  // 禁近似令-批L
          statFire(gu, g.srcTag || "反擊"); statDmg(gu, g.srcTag || "反擊", gd);  // 批107
          if (TRACE) lg(`　↩ ${gu.nm}(守護${dst.nm}) 反擊 ${src.nm} 損兵 ${Math.round(gd)}，剩餘 ${Math.max(0, Math.round(src.troop))}`);
          // 批52f: 守護反擊零傷仍觸發 dealtDamage
          if (onDeal && gu.alive) onDeal(gu, src, false, gk, gd);
          // 禁近似令-批K: counter_target_binding族 —— guardFor反擊觸發後, 額外副作用精確
          // 綁定到「這一次」的攻擊者(src)或反擊執行者自己(gu), 不透過 applyEffects 的 who
          // 派發(hit()無隊伍context, 見上方 g.debuffAttacker/g.selfStack 註冊處註解)。
          if (g.debuffAttacker && src.alive) {
            const da = g.debuffAttacker;
            src.pushAdd("amp", -(da.val || 0), da.dur ?? 1, "counterGuard:debuffAttacker", da.dmgType ? { dmgType: da.dmgType } : undefined);
            if (TRACE) lg(`　▸ ${src.nm} 被${gu.nm}反擊命中, 造成傷害降低${Math.round((da.val || 0) * 100)}%(${(da.dur ?? 1)}回合)`);
          }
          if (g.selfStack) {
            const ss = g.selfStack;
            if (!gu.guardStackN) gu.guardStackN = new Map();
            const already = gu.guardStackN.get(g) || 0;
            if (ss.max == null || already < ss.max) {
              const layers = already + 1;
              gu.guardStackN.set(g, layers);
              const total = (ss.perVal || 0) * layers;
              gu.pushStatAdd(ss.statField || "force", total, ss.dur ?? 99, "counterGuard:selfStack");
              if (TRACE) lg(`　▸ ${gu.nm} 守護反擊疊層 第${layers}層（累計${STAT_ZH[ss.statField] || ss.statField || "武力"}+${total.toFixed(1)}）`);
            }
          }
        }
      }
    }
    // 批156(重啟檢查戰役收尾, 捨身救主doubleTrigger死資料接線, 批145誠實揭露至今): dst.preDmgHooks
    // 若有 hookKind:"doubleTrigger"(捨身救主本文「該效果降低5次後...有17.5%→35%機率〔受統率
    // 影響〕將該次傷害視為2次〔傷害數值不變〕, 以額外觸發反擊、急救等效果」) —— 無此掛鉤時
    // dst.preDmgHooks 陣列裡不會有任何 hookKind==="doubleTrigger" 的項目, find() 恆回傳
    // undefined, 本段直接早退, 對全庫其餘單位(絕大多數preDmgHooks為空陣列或只有其他hookKind)
    // 零行為差、零額外開銷(熱路徑一次find()+短路)。afterSteps 門檻讀同一份preDmgHooks陣列裡
    // 屬於本戰法自己的 stepMitig 掛鉤(批126同一戰法push端依序註冊, 見push端註解——選non-selfAmp
    // 的stepMitig, 避免誤讀蕙質蘭心那款selfAmp旗標的異種stepMitig), 其 hits 在上方 damage()
    // 呼叫內就地遞增(見 damage() dst.preDmgHooks 消費段), 此刻讀到的已是「這一下」計入後的值。
    // rate 語意沿用批149裁定的「preDmgHook消費端內部per-hit機率」慣例(h.rate, 非額外閘門)。
    // 只重播「反擊」(fireCounters, 抽出後與正常路徑共用同一份邏輯, 各自獨立重新擲prob/
    // maxPerRound判定)與「受到傷害」事件廣播(onEvent, 驅動 onHitEffectTacs 的急救類 on:"damaged"
    // 反應式heal——同回合每單位每戰法仍受 hitFlags 節流最多觸發1次, 這次重播只是給第一次未命中
    // 機率骰的戰法「多一次獨立骰的機會」, 不會使已成功觸發者重複觸發), 不重播 onDeal(src的
    // dealtDamage反應, 本文未提及)、不重複扣 troop(dmg數值不變, 只重放事件觸發, 對應本文
    // 「傷害數值不變」明文)。
    if (dst.preDmgHooks && dst.preDmgHooks.length && dst.alive) {
      const dtHook = dst.preDmgHooks.find(h => h.hookKind === "doubleTrigger");
      if (dtHook) {
        const stepHook = dst.preDmgHooks.find(h => h.hookKind === "stepMitig" && !h.selfAmp);
        const stepsSoFar = stepHook ? Math.min(stepHook.hits, stepHook.max ?? 30) : 0;
        const stepsOk = dtHook.afterSteps == null || stepsSoFar >= dtHook.afterSteps;
        if (stepsOk) {
          const dtRate = (dtHook.rate || 0) * rateScaleOf(dst, dtHook.scale, dtHook.scaleDiv, dtHook.base);
          if (rnd() < dtRate) {
            if (TRACE) lg(`　▸ ${dst.nm} 捨身救主觸發, 本次傷害視為2次（額外觸發反擊/急救等效果）`);
            if (onEvent) onEvent(dst, src, isNormal, dmg, kind);
            fireCounters(dst, src, dmg, isNormal, kind, onDeal);
          }
        }
      }
      // 批165(禁近似戰役chunk7 pass2, 蕙質蘭心A1新hookKind, 對稱doubleTrigger既有afterSteps
      // 讀法): statBuffOnHits —— 「(selfAmp版)stepMitig首次累計滿afterSteps次受擊(即層數
      // 首次降至7-afterSteps)」時, 一次性套用hook.effects[](本戰法對應「首次降至4層時,
      // 敵我全體造成的兵刃傷害降低X%」)。fired旗標防止之後每次受擊重複套用(原文「首次」
      // 語意, 非每次降層都重觸發; 一旦套用即持續生效, 見effects[]自身dur設定)。與
      // doubleTrigger的差異: 這裡讀的是**同一持有者(dst)自己身上**帶selfAmp:true的stepMitig
      // 掛鉤(蕙質蘭心「自身受到傷害時消耗1層」, 而非doubleTrigger讀的非selfAmp版本, 見
      // 兩者各自hookKind定義處/tactics_parsed.json蕙質蘭心._note)。
      if (dst.preDmgHooks && dst.preDmgHooks.length && dst.alive) {
        const sbHook = dst.preDmgHooks.find(h => h.hookKind === "statBuffOnHits");
        if (sbHook && !sbHook.fired) {
          const stepHook165 = dst.preDmgHooks.find(h => h.hookKind === "stepMitig" && h.selfAmp);
          const steps165 = stepHook165 ? Math.min(stepHook165.hits, stepHook165.max ?? 30) : 0;
          if (sbHook.afterSteps != null && steps165 >= sbHook.afterSteps) {
            sbHook.fired = true;
            const bAllies165 = (_FIGHT_CTX.alliesOf ? _FIGHT_CTX.alliesOf(dst) : null) || [dst];
            const bEnemies165 = (_FIGHT_CTX.foesOf ? _FIGHT_CTX.foesOf(dst) : null) || [];
            applyEffects(dst, null, { effects: sbHook.effects || [], nameZh: null }, bAllies165, bEnemies165, { rateChecked: true });
            if (TRACE) lg(`　▸ ${dst.nm} 蘭心首次降至4層, 敵我全體兵刃傷害降低生效`);
          }
        }
      }
    }
    // 禁近似令-批K: hit() 補 return dmg(過去無回傳值, 呼叫端一律另讀 damage() 的回傳值)——
    // 供 fireExtraHits 的 eh.lifesteal(engine_wiring_gaps_misc族)讀取「這一段 extraHits 自己
    // 造成的實際傷害量」計算自我回血, 純新增不影響任何既有呼叫端(過去全部呼叫點皆未讀取
    // hit() 回傳值, 零回歸)。
    return dmg;
  }
  function roundOk(t, r) {                          // 條件觸發(when): 回合是否符合戰法的發動窗口
    const w = t.when;
    if (!w) return true;
    if (w.rounds) return w.rounds.includes(r);
    if (w.from != null && r < w.from) return false;
    if (w.until != null && r > w.until) return false;
    // 批16: parity(奇偶回合) + every(每N回合) —— 與 rounds/from/until 可並存(皆通過才算符合)
    if (w.parity === "odd" && r % 2 !== 1) return false;
    if (w.parity === "even" && r % 2 !== 0) return false;
    if (w.every && r % w.every !== 0) return false;
    return true;
  }
  // 批16: hpPct 觸發 —— 每回合窗口檢查自身兵力百分比(troop/START_TROOP)。hpBelow: 首次跨越即觸發
  // (一次性, whenFired慣例); hpAbove: 持續窗(只要條件成立, 每回合都可能觸發, 不去重)。
  // 與 roundOk 分開的獨立判定(hpPct 條件不是回合數, 需讀 unit.troop, 故不塞進 roundOk)。
  function hpOk(t, u) {
    const w = t.when;
    if (!w) return true;
    if (w.hpBelow != null && !(u.hpPct < w.hpBelow)) return false;
    if (w.hpAbove != null && !(u.hpPct > w.hpAbove)) return false;
    return true;
  }
  function extraCount(ex) { const i = Math.floor(ex); return i + (rnd() < ex - i ? 1 : 0); }
  // 批16: ifTargetHas —— 效果/extraHits 段條件: 只對「已有該狀態」的目標生效/結算。
  // dot: dots 陣列非空(=正在持續掉血); 控制類(stun/silence/disarm/chaos/insight): 對應欄位>0。
  // 批52d: 虎嗔結算
  function settleHuchen(u, early) {
    const h = u.huchen;
    if (!h) return;
    u.huchen = null;
    const caster = h.caster;
    const hits = Math.min(h.hits || 0, h.maxHits || 3);
    const coef = (h.base ?? 0.20) + hits * (h.per ?? 0.30);
    if (caster && caster.alive && u.alive) {
      const dmg = damage(caster, u, coef, h.kind || "phys");
      u.troop -= dmg; u.wounded += dmg * woundedRate(CUR_R);
      fireSelfReactive(u, "dmgThreshold", bumpDmgAccum(u, dmg));  // 禁近似令-批L
      statFire(caster, h.src || "虎嗔"); statDmg(caster, h.src || "虎嗔", dmg);  // 批107
      if (TRACE) lg(`　▸ 虎嗔結算 → ${u.nm} 傷${Math.round(dmg)}（率${Math.round(coef * 100)}%${early ? ", 提前" : ""}）`);
    }
    if (early && u.alive) u.stun = Math.max(u.stun, 1);  // 1 回合震懾(時序重構: dur原值不補償+1)
    if (caster && caster.alive) {
      caster.pushAdd("amp", h.ampOnSettle ?? 0.08, 99, h.src || "虎嗔", { dmgType: "phys" }, h.ampMaxStack ?? 99);
    }
  }
  // 時序一致化(2026-07 批次) A.2: settle(結算傷害·猛毒, 密計誅逆) 疊滿層數/倒數歸零的爆發
  // 判定 —— 從舊「回合末全體同時檢查」(for u of [...A,...B], 全局回合cadence)改為持有者(u,
  // 中毒目標)自己的行動輪結算, 比照 dotSettle() 掛點(u 自己行動前, 爆發可能致死, 與DoT對稱
  // 處理, 見 fight() 主迴圈呼叫點: settleTick(u, alliesOf(u)))。爆發/倒數判斷邏輯本身不變,
  // 只改cadence基準。模組層級函式(對稱 settleHuchen), 供 fight() 主迴圈與測試直接呼叫。
  // team: u 所屬隊伍(A 或 B 陣列), 爆發時對其中存活單位造成傷害(singleTarget 時僅打 u 本人)。
  // 批162(禁近似戰役chunk4 A建, 毒泉拒蜀A1+A2): fireSettleBurst(u, s, team) —— 爆發核心從
  // settleTick()抽出為獨立模組層函式, 供settleTick()自身(疊滿/倒數路徑)與dispelUnit()(「消失
  // 時, 含淨化」路徑, 見其定義處)共用同一段爆發邏輯, 避免兩處各自重寫一次日後行為分歧。
  // s.clearCasterCdOnBurst(選填, 於k=="settle"效果段設定settle記錄時寫入, 對應e.clearCasterCdOnBurst)
  // ——爆發時額外清空s.caster自身全部戰法冷卻(u.tacCd), 毒泉拒蜀「並解除自身全部戰法的冷卻
  // 狀態」首次使用; 省略時維持既有零回歸(密計誅逆等其餘settle用例不受影響)。
  function fireSettleBurst(u, s, team) {
    const stackLayers = s.perStackFrom ? ((u.ampLayersById && u.ampLayersById[s.perStackFrom]) || 0) : s.layers;
    const targets = s.singleTarget ? [u] : team;
    for (const v of targets) if (v.alive) { const sd = damage(s.caster, v, s.base + s.per * stackLayers, s.kind, s.snap); v.troop -= sd; v.wounded += sd * woundedRate(CUR_R); fireSelfReactive(v, "dmgThreshold", bumpDmgAccum(v, sd)); statDmg(s.caster, s.srcTag || "猛毒", sd); }  // 批107
    if (s.caster) statFire(s.caster, s.srcTag || "猛毒");  // 批107: settle結算(疊滿/倒數)整體計一次「發動」, 不逐目標重複計
    if (s.clearCasterCdOnBurst && s.caster && s.caster.alive) {
      s.caster.tacCd = {};
      if (TRACE) lg(`　▸ ${s.caster.nm} 解除自身全部戰法冷卻（〔${s.srcTag || "猛毒"}〕結算爆發）`);
    }
  }
  function settleTick(u, team) {
    const s = u.settle;
    if (!s) return;
    if (s.layers >= s.max || s.left <= 1) {
      fireSettleBurst(u, s, team);
      u.settle = null;
    } else s.left -= 1;
  }
  // 無雙CO批5: e.ifShieldSurvives 的延遲結算 —— 「own_round相二」(單位自己行動前)檢查點,
  // 對稱settleTick/dotSettle既有掛點(見fight()主迴圈呼叫序: dotSettle()→tickStack()→
  // applyOwnTurnEffects()→settleTick()→本函式), 刻意放在settleTick()之後, 使本回合任何
  // DoT/settle對caster自身護盾的消耗都已結算完畢, 讀到的u.shield是「行動前最新」狀態。刻意
  // 不受u.stun/u.captured影響(DoT/settle等既有own_round-before-action機制皆不因持有者被
  // 控制而跳過, 本函式對稱比照, 故main迴圈呼叫點刻意放在stun/captured判斷之前)。一次性:
  // 進入本函式後無論護盾是否仍存在都立即清除pending(不重複觸發)。模組層級函式(對稱
  // settleTick/settleHuchen), 供fight()主迴圈直接呼叫。
  function resolvePendingShieldStrike(u, enemies) {
    const rec = u.pendingShieldStrike;
    if (!rec) return;
    u.pendingShieldStrike = null;                    // 一次性: 不論觸發與否, 檢查後立即清除
    if (!u.alive) return;
    if (!(u.shield && u.shield.amt > 0)) { if (TRACE) lg(`　▸ ${u.nm} 護盾已不存在，〔${rec.nameZh || "?"}〕延遲反擊未觸發`); return; }
    const pool = (enemies || []).filter(x => x.alive);
    const cnt = rec.nMax ? rec.n + Math.floor(rnd() * (rec.nMax - rec.n + 1)) : rec.n;
    const dests = pickTargets(pool, cnt);
    if (!dests.length) return;
    if (TRACE) lg(`　▸ ${u.nm} 護盾仍存在，〔${rec.nameZh || "?"}〕觸發延遲反擊`);
    statFire(u, rec.nameZh || "?");  // 批107
    for (const v of dests) hit(u, v, rec.coef, rec.kind, false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, undefined, undefined, undefined, rec.nameZh || "?");
  }
  // 批162(禁近似戰役chunk4 A建, 擊其惰歸A1+A2): resolveArmedWatch(u, enemies) —— 「自身在
  // 下回合行動前, 若受到超過X的傷害則[if分支], 否則[else分支]」的武裝窗到期結算。對稱
  // resolvePendingShieldStrike()同一own_round-before-action掛點(見fight()主迴圈呼叫序), 但
  // 觸發方向相反: 後者「條件仍成立才觸發」, 本函式「條件(if分支)未曾在窗內成立才觸發else」。
  // u.pendingElseWatch由k==="armWatch"效果段於ACTIVE成功發動時設定(見其分支), if分支(帶
  // e.requireWatch的on:"damaged"反應式)命中時設consumed=true(見onHitEffectTacs效果級派發)。
  // 一次性: 不論是否觸發else, 檢查後立即清除pendingElseWatch(下次ACTIVE再成功發動才重新武裝)。
  function resolveArmedWatch(u, enemies) {
    const w = u.pendingElseWatch;
    if (!w) return;
    u.pendingElseWatch = null;                        // 一次性: 不論觸發與否, 檢查後立即清除
    if (w.consumed) return;                            // if分支已在窗內成立(受到門檻傷害), else不觸發
    if (!u.alive) return;
    const pool = (enemies || []).filter(x => x.alive);
    if (!pool.length) return;
    if (TRACE) lg(`　▸ ${u.nm}〔${w.nameZh || "?"}〕武裝窗到期未消耗，觸發「否則」分支`);
    statFire(u, w.nameZh || "?");
    for (const v of pool) hit(u, v, w.elseCoef, w.elseKind, false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, undefined, undefined, undefined, w.nameZh || "?");
  }
  // 批62新原語: resolveEnemyLeaderAction(u, alliesOfU, enemiesOfU) —— 威武並昭「敵軍主將
  // 每回合行動前，自身有33%概率（受雙方速度差影響）對敵軍速度低於自身的武將發動1次普通攻擊
  // （每回合最多判定3次）；若自身為主將，每次判定成功後提升自身9點速度（受雙方速度差影響，
  // 可疊加）」完整反應式落地。與resolvePendingShieldStrike()同一own_round-before-action掛點
  // (見fight()主迴圈呼叫序), 但檢查主體相反: 後者是「u自己」的pending記錄, 本函式是「u的
  // 敵方隊伍」是否有人持有本效果——u是即將行動的單位, 只在u恰為其隊伍主將
  // (alliesOfU[0]===u)時才是「敵軍主將即將行動」這個事件本身, 此時掃描enemiesOfU(u的敵方
  // 隊伍, 即持有者holder所在的那一隊)裡是否有人掛enemyLeaderActionEffectTacs, 逐一結算。
  //
  // 語意判讀(_note詳細揭露於tactics_parsed.json「威武並昭」, 此處只重述技術要點, 供工程覆核):
  // 1) 「每回合最多判定3次」: 敵軍主將每回合只行動1次(本引擎own_round逐單位遞增, 不會同回合
  //    多次行動), 若解讀成「3個不同判定時機」會與「行動前」單一時點矛盾。改採「同一個行動前
  //    時點上, 連續做e.judgeCount(預設3)次各自獨立的33%擲骰, 各自獨立選標」的詮釋——對稱
  //    「最多」二字(找不到合格目標池時提前跳出, 未必真的擲滿3次)。
  // 2) 「對敵軍速度低於自身的武將」: 每次判定各自從當下「速度低於holder」的候選池(alliesOfU
  //    全體)重新隨機挑一位, 非固定鎖定同一目標——原文未明示是否鎖定, 採每次判定各自獨立選標
  //    (與「各自獨立判定」的精神一致)。
  // 3) 「受雙方速度差影響」: 復用既有scaleCompareOf(施放者vs本次選定目標的速度差值代入縮放
  //    曲線, 批I新增), 同時套用在33%基礎機率與主將速度+9點兩處(原文兩處皆標此修飾語)。
  // 4) 「每次判定成功後提升自身9點速度…可疊加」: pushStatAdd 不傳 src(對稱既有「src為假值時
  //    略過去重, 每次呼叫皆新增獨立實例」慣例, 見 Unit.pushStatAdd), 達成真正無上限疊加,
  //    而非同src刷新覆蓋。
  function resolveEnemyLeaderAction(u, alliesOfU, enemiesOfU) {
    if (!u.alive || alliesOfU[0] !== u) return;   // 只在u是自己隊伍主將時才是「敵軍主將行動前」事件本身
    for (const holder of enemiesOfU) {
      if (!holder.alive) continue;
      for (const t of holder.enemyLeaderActionEffectTacs) {
        for (const e of t.effects) {
          if (!e.when || e.when.on !== "enemyLeaderAction") continue;
          const judgeCount = e.judgeCount ?? 3;
          for (let i = 0; i < judgeCount && holder.alive; i++) {
            const pool = alliesOfU.filter(x => x.alive && x.eff("speed") < holder.eff("speed"));
            if (!pool.length) continue;   // 本次判定找不到合格目標: 不擲骰, 不佔用計數(對稱既有「未中不留痕跡」慣例)
            const v = pool[Math.floor(rnd() * pool.length)];
            const sc = e.rateCompare ? scaleCompareOf(holder, v, e.rateCompare) : 1;
            const rate = Math.max(0, Math.min(1, (e.rate ?? 0.33) * sc));
            if (rnd() >= rate) continue;
            if (TRACE) lg(`　▸ ${holder.nm}〔${t.nameZh}〕敵軍主將行動前判定成功(第${i + 1}次, 機率${(rate * 100).toFixed(1)}%) → 追加普攻 ${v.nm}`);
            statFire(holder, t.nameZh);  // 批107: 威武並昭類判定本身計一次「發動」(其產出的攻擊傷害走doNormalAttack內部"普攻"歸屬, 兩者各自獨立記帳不重疊)
            // 批66(user抓錯): 本文「發動1次普通攻擊」——原實作為裸hit(isNormal=false), 既不算
            // 普攻也不觸發突擊proc/連擊/濺射, SP馬超核心輸出循環(追擊→突擊)整條斷裂。改走
            // doNormalAttack全管線+forcedTgt鎖定本判定選中的目標(速度較低者)。holder的我方=
            // enemiesOfU(其本隊)、敵方=alliesOfU(u隊)。遞迴安全: 本事件由敵主將行動觸發,
            // 追加普攻本身不會再觸發enemyLeaderAction。
            doNormalAttack(holder, enemiesOfU, alliesOfU, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, null, true, true, v);
            if (e.selfSpeedIfLeader && enemiesOfU[0] === holder && !holder.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
              const spdBase = e.selfSpeedVal ?? 9;
              const spd = e.rateCompare ? spdBase * sc : spdBase;
              holder.pushStatAdd("speed", spd, e.selfSpeedDur ?? 99, undefined);
              if (TRACE) lg(`　▸ ${holder.nm} 主將身分, 判定成功速度+${spd.toFixed(1)}(可疊加)`);
            }
          }
        }
      }
    }
  }
  function targetHas(u, type) {
    if (!u) return false;
    // 批I(禁近似令-scale/比較族): type 可為陣列 —— OR語意, 只要命中其中任一單一type即算
    // 符合(深藏若虛「震懾/計窮/繳械/混亂任一」/百步穿楊/橫掃千軍), 遞迴呼叫自身逐一比對。
    // 呼叫端 ifTargetHasNot 沿用同一函式再取反, De Morgan's律自動給出正確的「皆非」語意,
    // 不需要對 ifTargetHasNot 額外處理陣列語意。
    if (Array.isArray(type)) return type.some(t => targetHas(u, t));
    if (type === "dot") return u.dots.length > 0;
    if (type === "huchen" || type === "虎嗔") return !!u.huchen;
    if (type === "capture" || type === "捕獲" || type === "captured") return (u.captured || 0) > 0;
    if (type === "stun" || type === "silence" || type === "disarm" || type === "chaos" || type === "insight") return u[type] > 0;
    // 兵書批E0: control/控制 —— 硬控任一(震懾/計窮/繳械/混亂), 供以治擊亂等 ifTargetHas
    if (type === "control" || type === "控制") return targetHas(u, ["stun", "silence", "disarm", "chaos"]);
    if (type === "fear" || type === "恐懼") return (u.fearDur || 0) > 0;
    // 批I: weak/虛弱 —— 偵測「amp總和<=-1」(無法造成傷害的虛弱狀態, 挫志怒襲等戰法用amp
    // val:-1.0表達), 對稱既有extra/群攻用addbonus查詢的慣例。
    if (type === "weak" || type === "虛弱" || type === "weakened") return u.addbonus("amp") <= -1;
    // 批C: 群攻(extra)狀態查詢——對稱sgz.py target_has同名分支, 見其詳細註解(引弦力戰「若已
    // 處於群攻狀態」需要判斷持有者自身是否已有extra加成)。
    if (type === "extra" || type === "群攻") return u.addbonus("extra") > 0;
    // 批52g: 具名 dot(水攻/沙暴…)
    // 批167(禁近似戰役chunk9, 機略縱橫A1): d[7](選填, 雙/多態dot別名陣列, 見k=="dot"
    // 消費端e.names) —— 「造成灼燒，中毒狀態」單一dot實例同時具備兩個具名, d[3](主名,
    // 已登記「灼燒」)不變(TRACE顯示/dotBurnPenalty等既有消費端維持讀主名), 這裡額外
    // OR比對d[7]別名陣列(如["中毒"]), 使ifTargetHas("中毒")也能命中同一筆dot。
    if (u.dots.some(d => d[3] === type || (Array.isArray(d[7]) && d[7].includes(type)))) return true;
    return false;
  }
  function countNamedStatuses(u, names) {
    if (!u || !names || !names.length) return 0;
    const want = new Set(names), found = new Set();
    for (const d of u.dots) {
      if (d[3] && want.has(d[3])) found.add(d[3]);
      // 批167(禁近似戰役chunk9, 機略縱橫A1): 別名陣列(d[7])同樣納入計數, 對稱targetHas()同批新增。
      if (Array.isArray(d[7])) for (const alias of d[7]) if (want.has(alias)) found.add(alias);
    }
    return found.size;
  }

  // 狀態疊加語意對齊批: keyEq —— upsertNamedStatus 的鍵比對, 對稱 sgz.py 用 Python tuple
  // (值相等即視為同鍵) 的語意。JS 無原生 tuple 相等, key 可能是純字串(unique模式, 如"急救")
  // 或 [statusName, 效果物件參考] 二元陣列(multi模式, 如反擊); 陣列時逐元素用 === 比對
  // (效果物件參考相同即視為同一來源, 對稱 Python id(e) 相等)。
  function keyEq(a, b) {
    if (Array.isArray(a) && Array.isArray(b)) return a.length === b.length && a.every((v, i) => v === b[i]);
    return a === b;
  }
  // 狀態疊加語意對齊批: 具名狀態清單通用「插入或覆蓋」原語(對稱 sgz.py upsert_named_status)。
  // lst: 狀態實例清單(如 u.counters), 每筆皆為物件。key: 本次施加的去重鍵——
  //   unique(唯一狀態, 如急救/休整): 傳 statusName 字串本身(所有來源共用同一把鑰匙, 後蓋前,
  //   全場至多1實例)。
  //   multi(可共存狀態, 如反擊): 傳 [statusName, 來源效果物件] 二元陣列(各來源各自一把鑰匙,
  //   同一來源重複施加只刷新自己那筆, 不同來源互不影響、全部並存)。
  // 找到相同 key 的既有實例則整筆取代(保留最新來源/數值, 對應 user 規則「再施加同名狀態會
  // 覆蓋舊的」); 找不到則新增。就地修改 lst(不回傳新陣列), 對稱既有 pushAdd/pushMod 等呼叫慣例。
  function upsertNamedStatus(lst, key, payload) {
    // 批64: 回傳寫入的實例p(過去無回傳值, 全部既有呼叫端皆不讀取回傳值, 零回歸)——供
    // buffedFor()(奉令平虜「延長1回合」)取得剛寫入的具名狀態實例直接p.dur+=1延長。
    const p = Object.assign({}, payload, { _key: key });
    for (let i = 0; i < lst.length; i++) {
      if (lst[i] && keyEq(lst[i]._key, key)) { lst[i] = p; return p; }
    }
    lst.push(p);
    return p;
  }
  // 狀態疊加語意對齊批: 具名狀態實例的來源顯示名(供未來戰報「執行來自【X】的【狀態】」,
  // 對稱 sgz.py effect_src_name)。優先序: 效果自帶的裝備/兵書標名(_eqNm/_bsNm, 見 Unit 建構子
  // 合併裝備/兵書效果時附加, 供 applyPassives() 對 u.eq/u.bs 呼叫 applyEffects 時 "t" 是匿名
  // 合成物件、取不到 nameZh 的情形) > 戰法本身 nameZh(t 為真實戰法物件時)。兩者皆缺(理論上
  // 不應發生)則回傳 null, 不擅自杜撰來源名。
  function effectSrcName(t, e) {
    return e._eqNm || e._bsNm || e._bondNm || (t && t.nameZh) || null;
  }
  // 批107: 對戰列表統計層 —— per單位per來源(戰法/兵書/裝備/緣分/普攻/反擊...) 發動/殺敵/救援
  // 三數字累積。掛點=既有TRACE來源上下文處(見各呼叫端), tag 沿用既有戰報行印的來源字串
  // (effectSrcName()/t.nameZh/"普攻"/"反擊"等), 不另造名。恆開(非TRACE限定, 輕量Map操作),
  // 供 fight()/simulate() 皆可讀取。u 為 null/未存活不記(防禦性, 呼叫端理論上皆存活單位)。
  function statBucket(u, tag) {
    if (!u || !u.stat) return null;
    const key = tag || "其他";
    let b = u.stat.get(key);
    if (!b) { b = { fires: 0, dmg: 0, heal: 0 }; u.stat.set(key, b); }
    return b;
  }
  function statFire(u, tag) { const b = statBucket(u, tag); if (b) b.fires += 1; }
  function statDmg(u, tag, amt) { if (!(amt > 0)) return; const b = statBucket(u, tag); if (b) b.dmg += amt; }
  function statHeal(u, tag, amt) { if (!(amt > 0)) return; const b = statBucket(u, tag); if (b) b.heal += amt; }
  // 批107: 對戰列表文字呈現 —— CJK/全形字元視覺寬度2, 供對齊排版(仿遊戲「對戰列表」畫面)。
  function visualWidth(s) {
    let w = 0;
    for (const ch of String(s)) {
      const c = ch.codePointAt(0);
      w += (c >= 0x1100 && (c <= 0x115F || c === 0x2329 || c === 0x232A ||
        (c >= 0x2E80 && c <= 0xA4CF && c !== 0x303F) || (c >= 0xAC00 && c <= 0xD7A3) ||
        (c >= 0xF900 && c <= 0xFAFF) || (c >= 0xFE30 && c <= 0xFE6F) ||
        (c >= 0xFF00 && c <= 0xFF60) || (c >= 0xFFE0 && c <= 0xFFE6) ||
        (c >= 0x20000 && c <= 0x3FFFD))) ? 2 : 1;
    }
    return w;
  }
  function padDisplay(s, width) { return s + " ".repeat(Math.max(0, width - visualWidth(s))); }
  // 批107: unitStatsRows —— 該單位的統計列(3個自帶戰法全列, 即使發動:0亦顯示; 其餘有資料的
  // 來源如兵書/兵種營/緣分/普攻/反擊等依殺敵+救援總量由大到小接續列出)。
  function unitStatsRows(u) {
    const rows = [], seen = new Set();
    for (const t of u.tactics) {
      if (!t.nameZh) continue;
      const b = u.stat.get(t.nameZh) || { fires: 0, dmg: 0, heal: 0 };
      rows.push({ tag: t.nameZh, fires: b.fires, dmg: b.dmg, heal: b.heal });
      seen.add(t.nameZh);
    }
    const extra = [];
    for (const [tag, b] of u.stat) {
      if (seen.has(tag)) continue;
      if (!(b.fires || b.dmg || b.heal)) continue;
      extra.push({ tag, fires: b.fires, dmg: b.dmg, heal: b.heal });
    }
    extra.sort((a, b) => (b.dmg + b.heal) - (a.dmg + a.heal));
    return rows.concat(extra);
  }
  // 批107: unitStatsReport —— 單位彙總(兵力餘量/總殺敵/總救援, 遊戲頂欄同款用於對帳) + 全部
  // 統計列。總殺敵/總救援刻意由「u.stat全體來源加總」算出(而非另一套獨立計數), 使
  // 「每將各行殺敵相加==該將總殺敵」這條對帳鐵則天生成立(見批107 spec)。
  function unitStatsReport(u) {
    // 對帳鐵則(user要拿這個抓漏): 每將各行殺敵/救援相加必須恆等於該將總殺敵/總救援。totalKill/
    // totalHeal 刻意由「已四捨五入的rows本身」加總算出(而非各自獨立對原始浮點值Math.round()),
    // 避免多筆各自獨立捨入造成的顯示層級誤差(如0.4+0.4+0.4=1.2各自捨0但總和捨1的假性不一致)
    // ——此寫法下鐵則在rows已定案後對總欄「必然」成立, 非統計上大機率成立。
    const rows = unitStatsRows(u).map(r => ({ tag: r.tag, fires: r.fires, dmg: Math.round(r.dmg), heal: Math.round(r.heal) }));
    const totalKill = rows.reduce((s, r) => s + r.dmg, 0);
    const totalHeal = rows.reduce((s, r) => s + r.heal, 0);
    return { name: u.nm, side: u.side, troopRemain: Math.max(0, Math.round(u.troop)), totalKill, totalHeal, rows };
  }
  // 批107: battleListLines —— 「═══ 對戰列表 ═══」文字區塊(六將×全戰法行, 對齊排版)。
  function battleListLines(units) {
    const lines = ["═══ 對戰列表 ═══"];
    for (const u of units) {
      const rep = unitStatsReport(u);
      lines.push(`【${rep.side}】${rep.name}　兵力餘量:${rep.troopRemain}　總殺敵:${rep.totalKill}　總救援:${rep.totalHeal}`);
      for (const row of rep.rows) {
        lines.push(`　　${padDisplay(row.tag, 16)}發動:${String(row.fires).padStart(3)}　殺敵:${String(row.dmg).padStart(6)}　救援:${String(row.heal).padStart(6)}`);
      }
    }
    return lines;
  }
  // 批52g: 戰法名→默認 dot 狀態名
  const DOT_NAME_BY_TACTIC = {
    "水淹七軍": "水攻", "興雲布雨": "水攻", "興雲佈雨": "水攻", "風聲鶴唳": "水攻",
    "呼風喚雨": "水攻", "飛沙走石": "沙暴", "天降火雨": "灼燒", "火熾原燎": "灼燒",
    "焰焚箕軫": "灼燒", "神火計": "灼燒", "火燒連營": "灼燒", "楚歌四起": "沙暴",
    // 批119工單A驗收時發現的阻塞性登記缺口(非工單A/B/C本身範圍, 但直接阻擋驗收要求的
    // 「郝昭系燒燙隊vs法官盾, 藤甲兵該被燒穿」對照能否觀測到效果): 金城湯池(郝昭自帶)的
    // dot段(k==="dot", 本文「對敵軍群體造成兵刃傷害及灼燒狀態」)過去未登記進本表, 也無
    // e.name/e.dotName, 使resolveDotName()回傳null, TRACE顯示退化成通用「持續傷害」而非
    // 「灼燒」——導致任何依賴具名狀態"灼燒"的機制(ifTargetHas:"灼燒"/本批新增
    // dotBurnPenalty等)對郝昭造成的dot一律偵測不到(郝昭自己的灼燒從未被任何消費端認得)。
    // calibration_anchors.json haozhao_dot_20260714(user 2026-07-14戰報逐字記錄)本身即以
    // 「灼燒」稱呼此傷害(user_quote「郝昭智力396.47...灼燒321」等5點), 佐證此具名狀態本應
    // 是「灼燒」, 純粹是批52g建表時的登記遺漏(全庫掃描新發現, 非本次3工單既定範圍, 但屬於
    // 阻擋驗收本身可觀測性的直接阻塞項, 一併修復)。
    "金城湯池": "灼燒",
    // 批153(重啟檢查戰役sweep終審, 判①機制半邊缺失, 對稱批119金城湯池precedent同型登記
    // 遺漏): 以下5筆dot效果本文皆明確具名施加狀態, 過去皆未登記進本表也無e.name, 使
    // resolveDotName()回傳null, 讓ifTargetHas(如五雷轟頂rateStatusBonus檢查「水攻狀態、
    // 沙暴狀態」/克敵制勝檢查「潰逃、中毒或灼燒狀態」/才辯機捷「自身施加的灼燒、水攻、中毒、
    // 潰逃、沙暴、叛逃狀態」傷害加成)等跨戰法具名狀態機制一律偵測不到:
    // 沉沙決水「施加水攻狀態」/放火「施加灼燒狀態」/誘敵深入「施加沙暴狀態」/熯天熾地
    // 「並施加灼燒狀態」。機略縱橫「造成灼燒，中毒狀態」為雙具名(灼燒+中毒同時), 但
    // resolveDotName()/e.name僅支援單一字串, 現行引擎無法讓同一筆dot效果同時滿足兩個
    // ifTargetHas名稱(需嘛新增雙態存儲欄位嘛拆兩筆效果各自完整coef造成傷害翻倍, 兩者皆非
    // 現有原語可無損表達)——判②真建不出, 本批僅登記主名「灼燒」(較常見/較多下游消費端,
    // 且OR語意的ifTargetHas检查如克敵制勝/五雷已可命中), 「中毒」次名缺口另於
    // tactics_parsed.json機略縱橫._todo記錄, 待未來新增雙態欄位原語時一併補上。
    "沉沙決水": "水攻",
    "放火": "灼燒",
    "誘敵深入": "沙暴",
    "熯天熾地": "灼燒",
    "機略縱橫": "灼燒",
    // 批159(禁近似戰役chunk1 pass2, 克敵制勝A建前置工程): 全庫dot具名化掃描——克敵制勝
    // 「若目標處於潰逃、中毒或灼燒狀態」需要ifTargetHas對具名dot比對(而非泛用k=="dot"存在
    // 即算), 需先讓全庫dot效果都有正確具名, 否則ifTargetHas收窄後反而漏判(見
    // tactics_parsed.json克敵制勝._note詳述判準)。逐筆核對data/tactics.json本文措辭確認
    // (非猜測): 每筆皆有本文明文「施加XX狀態」/「造成XX」字樣佐證, coef數值亦與滿級值
    // 對照吻合(見下方各行, 對稱金城湯池/沉沙決水等既有precedent的查證方式)。
    "十面埋伏": "叛逃",     // 本文「施加2回合禁療及叛逃狀態(37%→74%)」, dot coef:0.74=滿級74%
    "四面楚歌": "中毒",     // 本文「施加中毒狀態,每回合持續造成傷害(72%→144%)」, coef:1.44=滿級144%
    "威謀靡亢": "叛逃",     // 本文「使其陷入叛逃狀態,持續造成傷害(158%)」, coef:1.58吻合
    "據水斷橋": "潰逃",     // 本文「造成潰逃狀態,每回合持續造成傷害(39%→78%)」, coef:0.78=滿級78%
    "決水潰城": "水攻",     // 本文「施加破壞(禁用裝備)狀態及水攻狀態,持續傷害(56%→112%)」, coef:1.12=滿級112%(dot段對應水攻; 破壞/禁用裝備另一子句非本效果範圍)
    "無當飛軍": "中毒",     // 本文「施加中毒狀態,持續造成傷害(40%→80%)」, coef:0.8=滿級80%
    "累世立名": "灼燒",     // 本文「施加2回合灼燒狀態(38%→76%)」, coef:0.76=滿級76%
    "臨機制勝": "中毒",     // 本文「施加中毒狀態,持續造成傷害(60%→120%)」, coef:1.2=滿級120%(「若敵軍已有中毒狀態則隨機獲得灼燒/叛逃/沙暴」的OR分支另為_todo記錄的未建模缺口, 非本次命名範圍)
    "苦肉計": "灼燒",       // 本文「使敵軍單體進入灼燒(61%→122%)及混亂狀態」, coef:1.22=滿級122%
    "萬箭齊發": "潰逃",     // 本文「75%機率造成潰逃狀態,持續傷害(60%→120%)」, coef:1.2/rate:0.75吻合
    "妖術": "沙暴",         // 本文「施加沙暴狀態,持續造成傷害(36%→72%)」, coef:0.72=滿級72%
    "左右開弓": "潰逃",     // 本文「如果目標為騎兵則額外造成潰逃狀態(45%→90%)」, coef:0.9=滿級90%, ifEnemyTroop:"騎"吻合
    "神上使": "潰逃",       // 本文「對敵軍全體造成潰逃狀態,持續傷害(34%→68%)」, coef:0.68=滿級68%
    "刺傷": "潰逃",         // 本文「施加潰逃狀態(35%→70%)」, coef:0.7=滿級70%
    // 鴆毒: 本文用詞是「施加鴆毒...1回合後毒發」, 並非全庫其餘6個canonical dot名稱
    // (水攻/沙暴/灼燒/中毒/潰逃/叛逃)之一的字面用詞——雖遊戲機制上「鴆毒」極可能等價於
    // 「中毒」大類, 但本文從未使用「中毒狀態」四字明確稱呼, 為免臆測強行併入中毒(可能與
    // 官方實際判定不符), 誠實登記為獨立具名「鴆毒」(供未來若有戰法明確寫「若目標處於鴆毒
    // 狀態」時可精確匹配), 不併入克敵制勝等既有OR名單(那些只認水攻/沙暴/灼燒/中毒/潰逃/
    // 叛逃6個canonical名稱的措辭, 鴆毒是否算「中毒」留待user/未來戰報裁決, 見
    // scratchpad/_deapprox_chunk1_ledger.md)。
    "鴆毒": "鴆毒",
    // 士別三日/用武通神/絕地反擊/義膽雄心: 本文皆為「第N回合對敵軍造成一次性謀略/兵刃傷害」
    // 的排程爆發(無任何「施加XX狀態」措辭), 現行實作借用k=="dot"+dur:1機制純粹當「延遲觸發
    // 傷害載體」使用(對稱鴆毒批19_note「改用dot(dur:1)取代舊版settle」的既有慣例), 非真正
    // 具名持續狀態——本文查無出處, 誠實不登記(避免為湊全而編造不存在的狀態名), 殘留清單見
    // scratchpad/_deapprox_chunk1_ledger.md。
  };
  function resolveDotName(e, t) {
    // 批167(禁近似戰役chunk9, 機略縱橫A1): e.names(陣列, 選填) —— 雙/多態dot具名(「造成
    // 灼燒，中毒狀態」單一實例同時具備兩個具名)。陣列第一項作為主名(對稱既有單一字串行為,
    // TRACE顯示/dotBurnPenalty/dotKey覆蓋比對等既有消費端讀d[3]維持不變), 其餘項見
    // resolveDotAliasNames()。
    if (Array.isArray(e.names) && e.names.length) return e.names[0];
    return e.name || e.dotName || DOT_NAME_BY_TACTIC[t.nameZh || ""] || null;
  }
  // 批167(禁近似戰役chunk9, 機略縱橫A1): resolveDotAliasNames —— e.names陣列第2項起(次名),
  // 存入dots[7](見k=="dot"消費端), targetHas()/countNamedStatuses()額外OR比對此陣列。
  function resolveDotAliasNames(e) {
    return (Array.isArray(e.names) && e.names.length > 1) ? e.names.slice(1) : null;
  }
  // 批16: dispel(驅散/淨化) —— 移除目標身上對應方向(buffs=正向增益/debuffs=負向減益)的條目,
  // 略過帶 undispellable 旗標(flags.undispellable, 見 pushAdd/pushMod/pushStatAdd 呼叫端 udFlags)的條目。
  // buffs: amp(正值)/mitig(正值)/stat mult>1或add>0/rateup/chargeup/shield/dodge/surehit/lifesteal/healBoost/healGiven/counter/pierce/extra/first/insight
  // debuffs: amp(負值)/mitig(負值)/stat mult<1或add<0 + 控制欄位(stun/silence/disarm/chaos/dot/healblock/fakeReport/swap)
  // 只挪動「數值型」adds/mods/statAdds 依正負號分類; 控制欄位(debuffs專屬)直接歸零/清空。
  // 批J(禁近似令-transfer轉移族): notUD 從 dispelUnit 內部提出成共用函式(原僅 dispelUnit
  // 本地閉包), 供新增的 collectDebuffTokens 一併重用同一份「是否可被驅散/轉移」判斷, 避免
  // 兩處各自維護一份 undispellable 判斷式而日後改動時彼此漂移。
  function notUD(entry) { return !(entry[4] && entry[4].undispellable); }
  // 批63: 控制狀態(stun/silence/disarm/chaos/ambush/first/insight/tauntDur)per-instance
  // undispellable旗標查詢, 回傳true=可被驅散/轉移(對稱既有notUD()服務adds/mods/statAdds/dots
  // 的判斷慣例, 兩者刻意同款命名風格但參數形狀不同——notUD(entry)吃扁平[.,.,.,src,flags]陣列,
  // 這裡吃(unit,field名稱字串)因為控制族底層是_ctrl物件而非扁平陣列)。供dispelUnit()/
  // collectDebuffTokens()共用, 避免兩處各自維護一份判斷式而日後改動時彼此漂移(同notUD()自己
  // 的註解設計理由)。對稱sgz.py ctrl_not_ud()。
  function ctrlNotUD(u, field) {
    const inst = u._ctrl[field];
    return !(inst && inst.undispellable);
  }
  function dispelUnit(u, what) {
    const isBuff = a => (a[0] === "amp" || a[0] === "mitig") ? a[1] > 0 : true;   // 除 amp/mitig 外的 adds 種類(rateup/chargeup/healBoost/healGiven/lifesteal/pierce/extra)一律視為buff
    if (what === "buffs") {
      u.adds = u.adds.filter(a => !(isBuff(a) && notUD(a)));
      u.mods = u.mods.filter(m => !((m[1] >= 1) && notUD(m)));
      u.statAdds = u.statAdds.filter(a => !((a[1] >= 0) && notUD(a)));
      if (u.shield && !u.shield.undispellable) u.shield = null;
      if (u.block.length) u.block = [];      // 批22: block(抵禦/警戒)為防禦性增益, 同 shield 慣例被 buffs 驅散清除(現有資料未帶 undispellable block)
    } else {  // debuffs
      u.adds = u.adds.filter(a => !((a[0] === "amp" || a[0] === "mitig") && a[1] < 0 && notUD(a)));
      u.mods = u.mods.filter(m => !((m[1] < 1) && notUD(m)));
      u.statAdds = u.statAdds.filter(a => !((a[1] < 0) && notUD(a)));
      u.dots = u.dots.filter(d => d[2]);                 // 保留 undispellable(d[2]=true)的 dot, 清除其餘
      u.huchen = null;                                   // 批52d: 虎嗔為負面狀態, 草船/刮骨可清
      // 批63: stun/silence/disarm/chaos/ambush改per-instance結構{dur,undispellable,src},
      // 逐欄位檢查undispellable後才清零(功不唐捐等來源標記的實例應跳過, 對稱上方adds/mods/
      // statAdds/dots既有notUD()判斷慣例, 見ctrlNotUD())。healblock/fakeReportDur/fearDur
      // 維持既有無條件歸零(裸標量, 不在本次控制族重構範圍——它們不屬於805afb3「唯一+同等或
      // 更強擋新」六類清單的unique_strongest族, 見rollAutoUndispel()註解技術理由揭露)。
      for (const cf of ["stun", "silence", "disarm", "chaos", "ambush"]) if (ctrlNotUD(u, cf)) u[cf] = 0;
      u.healblock = 0; u.fakeReportDur = 0;
      u.fearDur = 0;  // 英雄命世: 恐懼為負面狀態, 可被驅散
      // 批52j: captured 不清除(無法被淨化)
      // 批162(禁近似戰役chunk4 A建, 毒泉拒蜀A1): 猛毒(settle)「消失時(含淨化)」提前結算爆發
      // —— u.settle過去完全不在dispelUnit()掃描範圍內(settle是獨立欄位, 非adds/mods/dots/
      // 控制族任一既有清單), 淨化毒泉拒蜀的猛毒debuff時應提前爆發(對稱到期/疊滿的既有
      // settleTick()爆發路徑, 見fireSettleBurst()共用核心), 卻從未觸發。s.dispelTriggersBurst
      // (選填, 於k=="settle"效果段設定settle記錄時寫入, 對應e.dispelTriggersBurst)限定只有
      // 顯式opt-in的settle用例才受此路徑影響(密計誅逆等其餘settle用例本文未提及「淨化提前
      // 結算」, 維持既有零回歸, 若被淨化只是單純清除, 不觸發爆發)。team用_FIGHT_CTX.alliesOf
      // (u)取得u自己所屬隊伍(對稱settleTick()既有team參數慣例的「對敵軍全體」語意, u所屬隊伍
      // 即是相對s.caster的敵軍), 測試harness若未設定_FIGHT_CTX.alliesOf則安全側退回[u]單體
      // (對稱既有dmgShare/teamSplit等既有_FIGHT_CTX.alliesOf防禦式讀取慣例)。
      if (u.settle && u.settle.dispelTriggersBurst) {
        const _dbTeam = (_FIGHT_CTX.alliesOf && _FIGHT_CTX.alliesOf(u)) || [u];
        fireSettleBurst(u, u.settle, _dbTeam);
        u.settle = null;
      }
    }
    if (TRACE) lg(`　▸ ${u.nm} 被驅散〔${what === "buffs" ? "增益" : "減益"}〕`);
  }
  // 無雙CO批3新原語: expireTimedBlocks —— 「持續N回合, 過期未消耗則作廢」的計時型格擋
  // (block/抵禦, 見 pushBlock() roundExpireAt 參數)相一全局round-start清理, 對稱既有
  // e.broadcast「回合開頭、任何單位行動前, 全體批次」慣例(見 fight() 主迴圈
  // applyPassives({broadcastOnly:true}) 呼叫點旁的新增呼叫), 但方向是清理而非施加。與既有
  // block預設「不限時, 持續到被消耗為止」(機鑑先識等全庫既有資料, 未帶 roundExpireAt)並存
  // 不衝突, 完全不受影響(零回歸)。
  //
  // 為何不沿用既有 decayDurations()(該持有者自己行動後逐回合遞減)掛點: 該掛點對「自我授予、
  // 需要在『其他人』回合被消耗」的防禦性資源有時序死角——授予(applyOwnTurnEffects, 該持有者
  // 行動前)與遞減(decayDurations, 該持有者行動後)在同一次主迴圈疊代內緊鄰, 中間只夾著持有者
  // 「自己」的行動, 若沿用該掛點, dur:1 的資源會在授予的同一輪內、其他單位(含之後才輪到的
  // 敵軍)真正有機會消耗它之前就被清除, 等同從未存在過(untargetable/block等「自我授予的防禦
  // 性資源」皆有此結構性時序死角, 非本次新發現, 但既有untargetable尚未有實測樣本佐證此細節,
  // 本批選擇用新的「相一」掛點迴避而非沿用可能有缺口的舊掛點, 已誠實揭露設計理由)。改用
  // 「相一全局round-start」掃描(在*任何人*行動前、包含新一輪開始時才清理), 使「這一回合
  // 獲得、未被消耗」的資源能存活到「下一次全局round-start」才被清除。
  //
  // 誠實揭露(禁近似令, 實測驗證發現的時序邊界, 對稱sgz.py expire_timed_blocks()同段揭露):
  // 「該回合內所有單位皆有機會消耗」並非嚴格成立——本引擎回合內行動順序依速度排序(見 fight()
  // 主迴圈 order 排序), 持有者(如坐釣鯨鰲)在其own_round的行動前才透過 applyOwnTurnEffects
  // 授予本回合的抵禦, 故只有「本回合出手順序排在持有者之後」(=速度比持有者慢, 在同一全局
  // 回合 order 陣列中排在持有者後面)的攻擊者才有機會消耗到「這一回合」授予的那一份; 速度比
  // 持有者快的攻擊者在本回合稍早已出手完畢(那時尚未取得本回合抵禦), 只能消耗到「上一回合
  // 遺留、尚未被本回合開頭 expireTimedBlocks 清除」的舊抵禦(若有)。實測驗證(N=1場全速較慢
  // 單一敵軍): 8回合全部成功消耗(block_consumed_count=8, 自身零損兵); 對速度比持有者快的
  // 敵軍則需要至少一名較慢隊友才能觀測到消耗(見 sgz.py demo() 256號測試設計)。此為「持續1
  // 回合」概念套進本引擎既有「相二逐單位own_round速度排序」時序模型後的真實副作用(非bug,
  // 是時序模型與game design語意映射的必然取捨), 已誠實揭露, 非隱藏性能落差。
  function expireTimedBlocks(units) {
    for (const u of units) {
      if (!u.block || !u.block.length) continue;
      u.block = u.block.filter(b => {
        if (b.roundExpireAt == null) return true;
        const keep = CUR_R < b.roundExpireAt;
        if (!keep && TRACE) lg(`　▸ ${u.nm}【${b.val >= 1 ? "抵禦" : "警戒"}】(來源:${b.src || "?"})過期未使用, 作廢`);
        return keep;
      });
    }
  }
  // 無雙CO批3新原語: fireLiWeiChengdi —— 「立魏稱帝」質變結算(受禪稱帝), 獨立模組層函式
  // (比照 dispelUnit/settleHuchen 等既有慣例), 供 k==="shanrang" 達門檻時呼叫, 亦可供未來
  // 其他「事件計數→質變爆發」戰法沿用(通用可重用, 只要能提供 caster/enemies/opt.{hits,coef,
  // maxChain} 三組參數)。清除自身負面狀態(dispelUnit, 既有debuffs通道, 不可淨化的旗標
  // (undispellable)本就不受影響)+隨機 hits 次(預設3)兵刃或謀略攻擊, 每次獨立隨機目標
  // (對稱既有hitsRepeat慣例, 允許重複命中同一目標)、每次獨立擲骰決定兵刃/謀略(本文「兵刃
  // 或謀略攻擊」的選擇規則不明, 禁近似令採「每次獨立50/50」並在co_wushuang.json受禪稱帝
  // 條目_note誠實揭露此詮釋)。
  //
  // 擊殺retrigger: 若這 hits 次攻擊中任一次把目標由存活打至陣亡(wasAlive模式, 對稱 hit()
  // 內既有 onKillGrants 判斷式「這一下才是致命一擊」), 整套「立魏稱帝」(清負面+重新hits次
  // 攻擊)再執行一次, 直到本輪無擊殺發生或達 maxChain 上限(預設5)為止——本文「若通過稱帝
  // 效果擊殺敵方武將, 將再次發動稱帝效果」未言明: (a)「再次發動」是指僅補一次攻擊還是重新
  // 執行整套(清負面+3次攻擊); (b)同一波3次攻擊內若有多次擊殺是否疊加觸發多次retrigger;
  // (c)retrigger鏈式上限。禁近似令詮釋(見co_wushuang.json受禪稱帝條目_note誠實揭露):
  // (a)重新執行整套(更貼合「發動稱帝效果」字面, 非「追加一次攻擊」); (b)同一波內只要至少
  // 一次擊殺即整套再觸發一次(不逐一擊殺各自疊加, 避免單波多殺時鏈長暴衝); (c)maxChain=5
  // 防死循環的保守值。非遞迴(while迴圈), 避免極端連續擊殺情境下的呼叫堆疊風險。
  function fireLiWeiChengdi(caster, enemies, opt) {
    opt = opt || {};
    const hits = opt.hits ?? 3;
    const coef = opt.coef ?? 2.08;
    const maxChain = opt.maxChain ?? 5;
    let chain = 0, again = true;
    while (again && chain < maxChain && caster.alive) {
      again = false;
      chain += 1;
      caster.liWeiChengdiCount = (caster.liWeiChengdiCount || 0) + 1;
      dispelUnit(caster, "debuffs");
      if (TRACE) lg(`　▸ ${caster.nm} 觸發【立魏稱帝】(第${chain}波): 清除自身負面狀態`);
      statFire(caster, "立魏稱帝");  // 批107: 每一波各自計一次發動
      for (let i = 0; i < hits; i++) {
        if (!caster.alive) break;
        const pool = enemies.filter(x => x.alive);
        if (!pool.length) break;
        const v = pool[Math.floor(rnd() * pool.length)];
        const wasAlive = v.alive;
        const kind = rnd() < 0.5 ? "phys" : "intel";
        hit(caster, v, coef, kind, false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, true, undefined, undefined, "立魏稱帝");
        if (wasAlive && !v.alive) {
          again = true;
          if (TRACE) lg(`　▸ ${caster.nm} 稱帝攻擊擊殺${v.nm}, 將再次發動稱帝效果`);
        }
      }
    }
  }
  // 批J(禁近似令-transfer轉移族): collectDebuffTokens —— 供 k:"transferDebuff" 使用, 掃描
  // pool(存活單位陣列)內每個單位當下持有的「負面狀態」具體實例, 回傳 token 陣列, 每個 token
  // = {kind(供依種類分組挑選), unit(持有者), move(dest,dur)=>把這個實例從unit搬到dest}。
  // 分類口徑刻意與既有 dispelUnit 的 debuffs 分支完全一致(負值amp/mitig、mult<1的mods、
  // 負值statAdds、dot、stun/silence/disarm/chaos/healblock/fakeReport/ambush/huchen), 不另立
  // 新標準, 確保「什麼算負面狀態」全庫只有一套定義。move() 內部同時完成「來源移除」與「目的地
  // 重建」兩步, 避免呼叫端分兩步做時忘記其中一步、或順序錯置導致資料读取到已移除的實例。
  function collectDebuffTokens(pool) {
    const out = [];
    for (const u of pool) {
      // 批J: notUD(undispellable) 過濾 —— 與 dispelUnit 一致, 標記 undispellable 的實例不可
      // 被驅散, 同理也不該能被 transferDebuff 這個「移除來源實例」的操作繞過, 故一併排除。
      for (const a of u.adds) if ((a[0] === "amp" || a[0] === "mitig") && a[1] < 0 && notUD(a)) {
        out.push({ kind: a[0], unit: u, move: (dest, dur) => { u.adds.splice(u.adds.indexOf(a), 1); dest.pushAdd(a[0], a[1], dur, a[3]); } });
      }
      for (const m of u.mods) if (m[1] < 1 && notUD(m)) {
        out.push({ kind: "mod:" + m[0], unit: u, move: (dest, dur) => { u.mods.splice(u.mods.indexOf(m), 1); dest.pushMod(m[0], m[1], dur, m[3]); } });
      }
      for (const s of u.statAdds) if (s[1] < 0 && notUD(s)) {
        out.push({ kind: "stat:" + s[0], unit: u, move: (dest, dur) => { u.statAdds.splice(u.statAdds.indexOf(s), 1); dest.pushStatAdd(s[0], s[1], dur, s[3]); } });
      }
      for (const d of u.dots) if (!d[2]) {   // d[2]=undispellable旗標(見dot k-type施加處), 對稱dispelUnit保留undispellable dot的慣例
        // 狀態疊加精修批: 轉移時一併保留 d[4](refresh覆蓋比對鍵, 見k==="dot"分支新增註解)——
        // 若不保留, 轉移後的DoT會退化成「無鍵」永遠不參與同名覆蓋比對(保守起見延續既有鍵)。
        out.push({ kind: "dot:" + (d[3] || "?"), unit: u, move: (dest, dur) => { u.dots.splice(u.dots.indexOf(d), 1); dest.dots.push([d[0], dur, d[2], d[3], d[4], d[5], d[6], d[7]]); } });  // 批107: 一併攜帶d[5]/d[6](施放者/統計來源名), 轉移後仍歸因回原施放者; 批167: 一併攜帶d[7](別名陣列, 機略縱橫A1)
      }
      // 批63: stun/silence/disarm/chaos/ambush(per-instance結構)新增ctrlNotUD()守門——對稱
      // 本函式上方大段註解原本就聲明的「與dispelUnit同樣略過undispellable旗標的條目」承諾,
      // 過去這幾個欄位是裸標量無per-instance儲存, 該承諾對它們形同虛設; 本批補上結構後才真正
      // 兌現。healblock/fakeReport維持既有無條件可轉移(不在本次控制族重構範圍)。
      if (u.stun > 0 && ctrlNotUD(u, "stun")) out.push({ kind: "stun", unit: u, move: (dest, dur) => { u.stun = 0; dest.stun = Math.max(dest.stun, dur ?? 1); } });
      if (u.silence > 0 && ctrlNotUD(u, "silence")) out.push({ kind: "silence", unit: u, move: (dest, dur) => { u.silence = 0; dest.silence = Math.max(dest.silence, dur ?? 1); } });
      if (u.disarm > 0 && ctrlNotUD(u, "disarm")) out.push({ kind: "disarm", unit: u, move: (dest, dur) => { u.disarm = 0; dest.disarm = Math.max(dest.disarm, dur ?? 1); } });
      if (u.chaos > 0 && ctrlNotUD(u, "chaos")) out.push({ kind: "chaos", unit: u, move: (dest, dur) => { u.chaos = 0; dest.chaos = Math.max(dest.chaos, dur ?? 1); } });
      if (u.healblock > 0) out.push({ kind: "healblock", unit: u, move: (dest, dur) => { u.healblock = 0; dest.healblock = Math.max(dest.healblock, dur ?? 1); } });
      if (u.fakeReportDur > 0) out.push({ kind: "fakeReport", unit: u, move: (dest, dur) => { u.fakeReportDur = 0; dest.fakeReportDur = Math.max(dest.fakeReportDur, dur ?? 1); } });
      if (u.ambush > 0 && ctrlNotUD(u, "ambush")) out.push({ kind: "ambush", unit: u, move: (dest, dur) => { u.ambush = 0; dest.ambush = Math.max(dest.ambush, dur ?? 1); } });
      if (u.huchen) out.push({ kind: "huchen", unit: u, move: (dest) => { dest.huchen = u.huchen; u.huchen = null; } });
    }
    return out;
  }
  // 批J: pickN —— 通用「從陣列隨機挑n個不重複元素」, 對稱既有 pickTargets(Unit專用, 含.alive
  // 過濾), 但這裡的元素是任意值(如 kind 字串), 不做 alive 過濾。n>=陣列長度時回傳整份洗牌拷貝。
  function pickN(arr, n) {
    const pool = arr.slice(), out = [];
    for (let i = 0; i < n && pool.length; i++) { const idx = Math.floor(rnd() * pool.length); out.push(pool[idx]); pool.splice(idx, 1); }
    return out;
  }
  function pickTarget(units, attacker, allyPool) {            // 普攻/單體戰法: 隨機挑一個存活敵軍(不再固定打兵力最高); 嘲諷: 攻擊者身上有 tauntBy 時強制指向該目標
    if (attacker && attacker.tauntDur && attacker.tauntBy && attacker.tauntBy.alive && units.includes(attacker.tauntBy)
        && !(allyPool && attacker.tauntBy.captured)) return attacker.tauntBy;
    const live = units.filter(u => u.alive && !(allyPool && u.captured));
    if (!live.length) return null;
    // 批167(禁近似戰役chunk9, 鴟苕鳳姿A2): attacker.normalTargetSel —— 「普通攻擊...且鎖定
    // 敵方兵力最低單體」(engine_limitations.md§13缺口, 首次落地), 持有者的普攻改用
    // pickByCriterion固定準則挑選(取代隨機)。!allyPool限定只在真正的敵方選標情境生效
    // (allyPool情境是揀選友軍/自身池, 與「鎖定敵方」語意無關); 混亂狀態走pickTargetChaos
    // 獨立分支不受影響(控制狀態覆蓋個人選標偏好, 與taunt同一取捨)。未帶此欄位的既有全部
    // 單位(attacker.normalTargetSel恆為null)零回歸。
    if (attacker && attacker.normalTargetSel && !allyPool) {
      const picked = pickByCriterion(live, attacker.normalTargetSel);
      if (picked) return picked;
    }
    return live[Math.floor(rnd() * live.length)];
  }
  // 批12 ModeF: 混亂(chaos)單體選標 —— 普攻/單體主動戰法目標選擇改為「敵我不分」: 從友軍+敵軍
  // (排除自己)中隨機挑一個存活目標, 而非只從敵方挑。非混亂狀態時退回一般 pickTarget(含嘲諷判定)。
  // 群體/AoE 戰法在混亂下維持原邏輯不變(近似, 見呼叫端註解)。
  function pickTargetChaos(u, allies, foes) {
    if (!u.chaos) return pickTarget(foes, u);
    const pool = allies.concat(foes).filter(x => x.alive && x !== u);
    if (!pool.length) return pickTarget(foes, u);   // 保底: 沒有其他存活單位(理論上不會發生, 至少u自己還在foes/allies之外)時退回一般選標
    const v = pool[Math.floor(rnd() * pool.length)];
    if (TRACE && allies.includes(v)) lg(`　▸ ${u.nm} 混亂誤擊友軍 → ${v.nm}`);
    return v;
  }
  function pickTargets(units, n) {                  // 群體戰法: 隨機挑 n 個不重複存活目標
    const live = units.filter(u => u.alive);
    if (live.length <= n) return live;
    const pool = live.slice(), out = [];
    for (let i = 0; i < n && pool.length; i++) { const idx = Math.floor(rnd() * pool.length); out.push(pool[idx]); pool.splice(idx, 1); }
    return out;
  }
  // 批18: targetSel(指定選標準則) —— user 實測: 混亂只影響「隨機」選目標的主動/突擊/普攻,
  // 「指定」類戰法(按準則選目標: 兵力最低/武力最高/智力最低/我方最殘等)不受混亂影響, 因為
  // 這些戰法根本不是隨機選標, 而是每次發動當下依準則重新篩選(非鎖定, 見批12/避實擊虛的
  // lockTarget vs 依屬性選標之辨)。KEY_FN: 準則→(單位→比較值), CMP: "min"取最小/"max"取最大。
  // 批163(禁近似戰役chunk5 pass2, 監統震軍A2/A3共用): countWeakStates(u) —— 「弱體狀態數量」
  // 計數(見TARGETSEL_KEY.mostDebuffs/hasNoWeakState共用)。CTRL六態(對稱既有多處CTRL_K慣例
  // 集合: stun/silence/disarm/chaos/tauntDur/fearDur)各自>0各計1層, u.dots(持續傷害狀態)
  // 逐條各計1層。healblock刻意不計入(監統震軍效果[0].extendAllyAppliedDebuff本身把healblock
  // 當CTRL延長對象, 但「弱體數量」這裡的最小defensible集合維持CTRL六態+dot, 見同批A2/A3
  // _note誠實揭露此邊界)。
  function countWeakStates(u) {
    if (!u || !u.alive) return 0;
    let n = 0;
    if (u.stun > 0) n++;
    if (u.silence > 0) n++;
    if (u.disarm > 0) n++;
    if (u.chaos > 0) n++;
    if (u.tauntDur > 0) n++;
    if (u.fearDur > 0) n++;
    n += (u.dots || []).length;
    return n;
  }
  const TARGETSEL_KEY = {
    minTroop: u => u.troop, maxForce: u => u.eff("force"), minIntel: u => u.eff("intel"),
    maxIntel: u => u.eff("intel"), minCommand: u => u.eff("command"), mostDamaged: u => u.troop,
    maxTroop: u => u.troop,  // 批45 C: 兵力最高準則(對稱minTroop), 見engine_limitations.md第17節——
    // 過去只有minTroop(=mostDamaged, 兵力最低=最受損)一種方向, 「兵力最高」的敵軍/我軍選標
    // 缺口(定謀貴決「使敵軍兵力最高的武將...」)長年只能誠實揭露維持無targetSel近似, 現補上。
    maxSpeed: u => u.eff("speed"),  // 批G: 速度最快準則(對稱既有maxForce/maxIntel/maxTroop準則
    // 家族), 萬軍奪帥「使敵軍速度最快的武將降速」過去因準則家族缺這個具體枚舉值, 只能退化套用
    // 全體敵軍(較原文寬鬆, 高估), 現補上, 非新機制, 純粹是準則枚舉表補一個成員。
    maxCommand: u => u.eff("command"),  // 無雙CO批1: 統率最高準則(對稱既有minCommand, 方向相反),
    // 過去TARGETSEL_KEY只有minCommand(統率最低)一種方向, 「統率最高」的敵軍選標缺口(武聖之子
    // 「降低敵軍統率最高的武將統率」)長年只能誠實揭露維持無targetSel近似, 現補上。不加入
    // TARGETSEL_MIN(見下方), 使pickByCriterion對此準則用max()而非min()。
    maxCost: u => u.cost,  // 無雙CO批2: cost值最高準則——純潔之花(CO小喬)「我軍cost值最高的
    // 武將...cost值相同時,選擇位置靠前的武將」需要的選標依據。u.cost 為本批新增的 Unit 欄位
    // (見建構式, 讀自 g.cost, 源頭是 generals.json/co_wushuang.json 既有 cost 資料欄, 過去
    // 從未被戰鬥引擎讀取)。tie-break「位置靠前」不需額外程式碼: pickByCriterion() 用嚴格 >
    // 比較(見其實作), 同值時陣列中先出現者(=隊伍index較小=位置較前)維持既有best不被取代,
    // 天然滿足「cost值相同時選位置靠前」語意。不加入TARGETSEL_MIN(方向為max)。
    // 批76: maxApt —— 兵種適性等級最高準則(武鋒陣「兵種適性較高的副將」)。u.g.apt[u.ttype]
    // 是S/A/B/C/D字母等級, 借用既有APT_RANK(見bestTroop()同一張表)轉成可比較數值; 缺欄位
    // 時視為-1(排最低)。搭配 who:"subs"(既有機制, 見4421-4426行「who==='subs'+targetSel」
    // 分支) 即可從兩名副將中精確挑出適性較高者, 不新增其餘任何呼叫端。
    maxApt: u => APT_RANK[(u.g.apt || {})[u.ttype]] ?? -1,
    // 批163(禁近似戰役chunk5 pass2, 監統震軍A2): mostDebuffs —— 「弱體狀態數量最多」準則,
    // 取代舊誤用mostDamaged(=兵力損失最多, 與「弱體層數/種類」是完全不同維度, 見同批A2
    // _note詳述選標真錯發現)。countWeakStates()計數CTRL六態(stun/silence/disarm/chaos/
    // tauntDur/fearDur, 對稱既有onHit()等處引擎自身CTRL_K慣例集合)各>0各計1 + u.dots.length
    // (逐條持續傷害狀態各計1)——禁近似令下先建「至少CTRL+dot」defensible最小集(pass1工單
    // 原話), 「弱體」是否應計入易傷amp/屬性下降等更廣義維度無官方/wiki錨點可裁, 誠實保留
    // 待future(不阻塞本次A2最小集落地, 見tactic-level _note)。
    mostDebuffs: u => countWeakStates(u),
  };
  const TARGETSEL_MIN = new Set(["minTroop", "minIntel", "minCommand", "mostDamaged"]);  // maxTroop/maxSpeed故意不加入此集合, 使pickByCriterion對它們用max()而非min()
  function pickByCriterion(units, sel) {
    const keyFn = TARGETSEL_KEY[sel];
    if (!keyFn) return null;                        // 未知準則: 呼叫端應退回一般選標(保守, 不是無聲吃掉)
    const live = units.filter(u => u.alive);
    if (!live.length) return null;
    const wantMin = TARGETSEL_MIN.has(sel);
    let best = live[0], bestV = keyFn(best);
    for (const u of live.slice(1)) {
      const v = keyFn(u);
      if (wantMin ? v < bestV : v > bestV) { best = u; bestV = v; }
    }
    return best;
  }
  // 批B(filter-then-pick修正): 目標資格gate統一判定 —— 對稱 sgz.py _target_gate_ok/
  // _has_target_gate/_gate_pool 模組層級註解。ifTargetHas/ifTargetHasNot/ifStatCompare/
  // ifTargetHpAbove/ifTargetHpBelow/ifSelfStatCompare/ifTargetIsRank/ifTargetIsRankNot/
  // whoNames 這些效果級欄位共同的性質: 是否命中「純粹取決於候選單位u自身當下狀態/屬性」,
  // 與u是否被隨機選中無關(選前選後獨立評估必得到同一個布林值)。過去 applyEffects/
  // fireExtraHits 的 who==="enemy"/"ally" 隨機選標分支一律「先 pickTargets 隨機挑n個,
  // 挑完才用這些gate過濾」——若隨機挑中不合格目標, 過濾後dests變空/縮水, 明明池中另有合格
  // 目標卻白白錯過(隔離實測橫掃千軍案例: 對1個已計窮+1個乾淨的敵組, 應100%命中計窮目標,
  // 舊實作只29/50命中, 見批B交接文件)。正解: 有這類gate時應「先過濾出合格池, 再從合格池
  // pickTargets」(filter-then-pick)。不含 sameTargets/ifSameTargetIsLeader——這兩者語意是
  // 「事後檢查這次隨機結果是否恰好是某個特定對象」, 本質上就是要在挑選動作發生後才能判斷
  // (等同於「抽到大獎的機率」, pre-filter會把機率語意錯改成必中), 不適用本原語。
  const TARGET_GATE_KEYS = ["ifTargetHas", "ifTargetHasNot", "ifStatCompare", "ifTargetHpAbove",
    "ifTargetHpBelow", "ifSelfStatCompare", "ifTargetIsRank", "ifTargetIsRankNot", "whoNames",
    "ifTargetTag"];  // 批170: ifTargetTag(種族標籤版whoNames, 見targetGateOk消費端)
  function hasTargetGate(e) {
    return TARGET_GATE_KEYS.some(k => e[k] != null);
  }
  // ifTargetIsRank/ifTargetIsRankNot 用: spec.stat -> 準則名。原為 applyEffects 內部區域
  // 變數, 批B抽到頂層供 targetGateOk 與既有選後過濾共用同一份邏輯(對稱 sgz.py _rank_key)。
  function rankKeyOf(spec) {
    return spec.stat === "intel" ? "maxIntel" : "maxForce";
  }
  function targetGateOk(u, e, ref, allies, enemies) {
    if (e.ifTargetHas && !targetHas(u, e.ifTargetHas)) return false;
    if (e.ifTargetHasNot && targetHas(u, e.ifTargetHasNot)) return false;
    if (e.ifStatCompare && !statCompareOk(ref, u, allies, e.ifStatCompare)) return false;
    if (e.ifTargetHpAbove != null && !(u.hpPct > e.ifTargetHpAbove)) return false;
    if (e.ifTargetHpBelow != null && !(u.hpPct < e.ifTargetHpBelow)) return false;
    if (e.ifSelfStatCompare) {
      const spec = e.ifSelfStatCompare, opFn = {
        gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b,
      }[spec.op || "gt"];
      if (!opFn(u.eff(spec.statA), u.eff(spec.statB))) return false;
    }
    if (e.ifTargetIsRank) {
      const champ = pickByCriterion(enemies, rankKeyOf(e.ifTargetIsRank));
      if (u !== champ) return false;
    }
    if (e.ifTargetIsRankNot) {
      const specs = Array.isArray(e.ifTargetIsRankNot) ? e.ifTargetIsRankNot : [e.ifTargetIsRankNot];
      const champs = specs.map(s => pickByCriterion(enemies, rankKeyOf(s)));
      if (champs.includes(u)) return false;
    }
    if (e.whoNames) {
      const wn = Array.isArray(e.whoNames) ? e.whoNames : [e.whoNames];
      if (!(u.g && wn.includes(u.g.name))) return false;
    }
    // 批170(種族標籤引擎接線): e.ifTargetTag —— 對稱上方whoNames(具名白名單), 改比對候選
    // 目標u是否持有指定種族標籤(g.tags, 批169新落地)。太平道法「黃巾軍副將」首次使用(取代
    // 批52g whoNames白名單: 該白名單含"張寶"/"張梁"兩個generals.json/docs/data/generals.json
    // 皆查無此名的死條目——本遊戲僅有SP版張寶/張梁作為可選武將, 純白名單寫入時的過度保守
    // 冗餘, 遷移至tags後與現行3名真實黃巾武將(張角/SP張寶/SP張梁)集合完全等價, 見
    // scratchpad/_b170_ledger.md遷移記錄)。
    if (e.ifTargetTag && !hasAnyTag(u, e.ifTargetTag)) return false;
    return true;
  }
  // filter-then-pick: 若e帶任何目標資格gate, 回傳過濾後的合格候選池(供pickTargets隨機挑選
  // 前使用); 無gate則原樣回傳pool(不新增array, 維持原隨機行為零改動)。
  function gatePool(pool, e, ref, allies, enemies) {
    return hasTargetGate(e) ? pool.filter(u => targetGateOk(u, e, ref, allies, enemies)) : pool;
  }
  // 批12 ModeG: lockTarget —— 戰法首次發動時透過 pickTarget 正常選標, 之後每次發動重用同一目標
  // (以戰法物件本身為鍵存進 caster.lockedTargets), 而非每次重新隨機選。若鎖定目標已陣亡: 依 brief
  // 保守決策(來源文字未說明死亡後是否重新鎖定), 視為「本次發動找不到有效目標」回傳 null, 不重新選
  // 新目標(不做隱式重新鎖定, 避免無根據臆測遊戲行為)。
  function resolveLockedTarget(u, t, foes) {
    if (u.lockedTargets.has(t)) {
      const locked = u.lockedTargets.get(t);
      return (locked && locked.alive) ? locked : null;  // 鎖定目標已陣亡 -> 本次無有效目標(不重新選)
    }
    const picked = pickTarget(foes, u);
    if (picked) u.lockedTargets.set(t, picked);
    return picked;
  }
  // 無雙CO批4新原語: pickRandomN(pool, min, max) —— 「隨機選N種」通用抽樣: 先均勻決定本次要
  // 選幾個(min~max含端點), 再從pool無放回抽選該數量。partial-Fisher-Yates手法對稱既有
  // pickTargets()(見上方), 但抽樣對象是任意物件陣列(如效果描述), 不像pickTargets那樣預設
  // 對Unit做.alive過濾——呼叫端若需要過濾應自行對pool先行篩選。對稱sgz.py pick_random_n()。
  // 堅強之花(CO大喬)「隨機獲得連擊,35%破陣,172%反擊,先攻,必中的2~3種效果」首次使用,
  // 亦可供未來其他「隨機選N種效果/選項」戰法沿用(非本戰法專屬窄機制)。
  function pickRandomN(pool, min, max) {
    const n = Math.min(pool.length, min + Math.floor(rnd() * (Math.max(min, max) - min + 1)));
    const copy = pool.slice(), out = [];
    for (let i = 0; i < n && copy.length; i++) {
      const idx = Math.floor(rnd() * copy.length);
      out.push(copy[idx]);
      copy.splice(idx, 1);
    }
    return out;
  }
  // 無雙CO批4(最終批)新增: fireContestPre(h, tgt, u, allySide, enemySide, onHit, onDeal) ——
  // 堅強之花(CO大喬)「即將受到普通攻擊時...角力...」完整反應式級聯, 獨立模組層函式(比照
  // fireLiWeiChengdi()「事件計數→質變爆發」慣例, 供 preAttackHook 新 hookKind:"contestPre"
  // 於 doNormalAttack() 消費端呼叫, 見其呼叫點)。h: 掛在tgt(即將受普攻者)身上的hook條目
  // (見k==="preAttackHook"註冊端新增欄位), 內含caster(CO大喬本人物件參考)/src(戰法名)/
  // 全部數值參數。tgt: 即將受普攻的我方單位(僅供TRACE辨識, 不參與選標邏輯——本文『即將受到
  // 普通攻擊時』觸發主體與『武力最高的友軍』受益對象是兩個獨立概念, 見co_wushuang.json
  // 堅強之花_note詳細揭露)。u: 敵軍攻擊者(即將發動普攻的那個敵人)。allySide/enemySide:
  // 分別對應tgt/caster所在隊伍的完整名單與其敵對隊伍完整名單(即doNormalAttack視角的fo/al,
  // 已從u的座標系換算成ally的座標系, 見呼叫端)。
  //
  // 流程(逐項禁近似令詮釋揭露見co_wushuang.json堅強之花_note, 此處只重述技術實作要點):
  // 1) 持有者(caster)存活檢查+重入防護(contestBusy)+own_round變動偵測歸零contestCount
  //    (「新回合重置機率」)。
  // 2) baseRate(scale:baseRateScale)-rateDecayStep×contestCount(地板0)算出本次動態機率,
  //    擲骰未中則整段不觸發(不消耗any後續狀態)。
  // 3) 命中後 contestCount+1, 從allySide挑maxForce(武力最高的友軍, 可能是tgt本人/caster
  //    本人/隊伍任何一位存活者), 對其套用amp(ampVal×scale, dur:ampDur)。
  // 4) 角力(user權威裁決2026-07-13, 取代舊版純hit()設計): 雙方各自發動一次「完整真實普通
  //    攻擊」(我方先出手)——直接呼叫doNormalAttack()(而非單純hit()), 突擊(charge)proc/
  //    連擊(extra)/濺射(splash)/普攻後everyN掛鉤/反擊鏈皆正常觸發, 對稱一般普攻的完整
  //    結算深度。目標用既有嘲諷(taunt)機制暫時鎖定(角力雙方彼此指定, 而非doNormalAttack
  //    內建的隨機選標), 結算後還原原本的taunt狀態(不殘留副作用)。傷害比較值用「敵方全隊
  //    troop戰前戰後總和差」量測(涵蓋splash/extra可能命中主目標以外的隊友, 對應本文「包含
  //    武將的戰法,裝備,特性所造成的傷害」——傷害本身透過damage()公式已inherent含amp/mitig/
  //    會心等全部加成, 這裡量測的是「這一整次攻擊行動」的總產出而非單一hit()的coef×基礎值)。
  //    contestBusy重入防護: 角力第二拍(u反打ally)若命中ally本人, ally身上同樣掛著
  //    contestPre鉤子(who:"ally"廣播全隊), doNormalAttack()消費端見其對本旗標的檢查,
  //    確保「角力內的普攻不再觸發堅強之花本身」(user裁決)。
  // 5) 依比較結果二擇一觸發勝方(pickRandomN從winPool隨機2~3種, 各自沿用既有k派發落地)或
  //    敗方(heal, scale:healScale)分支, 皆以winProb/loseProb(各自scale)機率閘門控管;
  //    平手(傷害恰好相等)不觸發任一分支。
  function fireContestPre(h, tgt, u, allySide, enemySide, onHit, onDeal) {
    const caster = h.caster;
    if (!caster || !caster.alive || caster.contestBusy) return;
    if (caster.contestRound !== caster.ownRound) { caster.contestRound = caster.ownRound; caster.contestCount = 0; }
    const baseRate = (h.baseRate ?? 0) * (h.baseRateScale ? scaleOf(caster, h.baseRateScale) : 1);
    const rate = Math.max(0, baseRate - (h.rateDecayStep ?? 0) * caster.contestCount);
    if (rnd() >= rate) return;
    // ally必須先找到才算「真正觸發」(contestCount遞增/機率遞減) —— 找不到合格友軍(理論上
    // 不會發生, allySide恆含tgt自己, 純防禦性檢查)時視為本次判定無效, 不消耗遞減額度, 亦
    // 不佔用「本回合第N次觸發」的計數(對稱下方loseProb/winProb「未中不留痕跡」的既有慣例)。
    const ally = pickByCriterion(allySide, "maxForce");
    if (!ally) return;
    caster.contestCount += 1;
    caster.contestTotalCount += 1;
    if (TRACE) lg(`　▸ ${caster.nm}〔堅強之花〕觸發(本回合第${caster.contestCount}次, 機率${(rate * 100).toFixed(1)}%)——${tgt.nm}即將受到${u.nm}普攻, 對象友軍: ${ally.nm}`);
    applyEffects(caster, ally, { effects: [{ k: "amp", who: "eventTarget", val: h.ampVal, scale: h.ampScale, dur: h.ampDur ?? 1 }], kind: "phys", nameZh: h.src },
      allySide, enemySide, { reactive: true, rateChecked: true, evtTarget: ally });
    caster.contestBusy = true;
    let allyDmg = 0, uDmg = 0;
    try {
      // 角力第一拍: ally(已獲amp)先出手, 完整真實普攻(含突擊/連擊/濺射/everyN), 強制鎖定
      // u為目標(暫借既有taunt機制, 結算後還原, 不殘留)。
      const beforeEnemyTotal = enemySide.reduce((s, x) => s + x.troop, 0);
      const savedAllyTauntBy = ally.tauntBy, savedAllyTauntDur = ally.tauntDur;
      ally.tauntBy = u; ally.tauntDur = 1;
      doNormalAttack(ally, allySide, enemySide, onHit, onDeal, null, true, true);
      ally.tauntBy = savedAllyTauntBy; ally.tauntDur = savedAllyTauntDur;
      allyDmg = beforeEnemyTotal - enemySide.reduce((s, x) => s + x.troop, 0);
      // 角力第二拍: u若存活才回擊(可能已被第一拍打死), 同理完整真實普攻+taunt鎖定ally。
      if (u.alive && ally.alive) {
        const beforeAllyTotal = allySide.reduce((s, x) => s + x.troop, 0);
        const savedUTauntBy = u.tauntBy, savedUTauntDur = u.tauntDur;
        u.tauntBy = ally; u.tauntDur = 1;
        doNormalAttack(u, enemySide, allySide, onHit, onDeal, null, true, true);
        u.tauntBy = savedUTauntBy; u.tauntDur = savedUTauntDur;
        uDmg = beforeAllyTotal - allySide.reduce((s, x) => s + x.troop, 0);
      }
    } finally {
      caster.contestBusy = false;
    }
    if (TRACE) lg(`　▸ 角力: ${ally.nm}造成${Math.round(allyDmg)} vs ${u.nm}造成${Math.round(uDmg)}`);
    if (allyDmg > uDmg) {
      const winProb = (h.winProb ?? 0) * (h.winProbScale ? scaleOf(caster, h.winProbScale) : 1);
      if (rnd() < winProb) {
        caster.winTotalCount += 1;
        const chosen = pickRandomN(h.winPool || [], h.winPickMin ?? 2, h.winPickMax ?? 3);
        const grantEffects = chosen.map(ce => Object.assign({ who: "eventTarget" }, ce));
        applyEffects(caster, ally, { effects: grantEffects, kind: "phys", nameZh: h.src }, allySide, enemySide,
          { reactive: true, rateChecked: true, evtTarget: ally });
        if (TRACE) lg(`　▸ ${ally.nm} 角力勝, 獲得${chosen.map(c => c.k).join("/")}`);
      }
    } else if (allyDmg < uDmg) {
      const loseProb = (h.loseProb ?? 0) * (h.loseProbScale ? scaleOf(caster, h.loseProbScale) : 1);
      if (rnd() < loseProb) {
        caster.loseTotalCount += 1;
        applyEffects(caster, ally, { effects: [{ k: "heal", who: "eventTarget", coef: h.healPct, scale: h.healScale }], kind: "phys", nameZh: h.src },
          allySide, enemySide, { reactive: true, rateChecked: true, evtTarget: ally });
        if (TRACE) lg(`　▸ ${ally.nm} 角力敗, 獲得治療`);
      }
    }
    // 平手(傷害恰好相等): 本文未明, 依禁近似令不臆造——不觸發勝敗任一分支(角力本身的真實
    // 扣血/amp已生效, 不受平手影響)。
  }

  // 批106: fireNormalAtkRiders —— 「普攻前」單體傷害rider消費端(弓腰姬「發動普通攻擊前對
  // 敵軍單體造成兵刃傷害；依自身擁有的功能性增益數量額外提傷」首次落地; 註冊端見applyEffects
  // k=="normalRider"分支)。與既有k=="charge"(每次doNormalAttack()呼叫只擲骰一次, 不隨連擊/
  // 追擊次數增加, 見fireChargeOnce())不同: 這裡掛在doNormalAttack()內部「每一次真正發生的
  // 普攻instance」(主攻擊本體+每一次連擊extra命中, 各自獨立呼叫), 每次都完整重新觸發一次
  // 弓腰姬整包(主傷+功能性增益加成傷), 精確對應user戰報實測「連擊2次=弓腰姬整包跑2輪(裸衣
  // 血戰連擊實錄)」。目標=獨立隨機敵軍單體(與本次普攻真正打中的目標無關——user戰報實測:
  // 普攻打趙雲/甘寧, 弓腰姬打馬超/太史慈; 同一輪的主傷+加成傷共用同一次獨立選標, 非各自
  // 獨立重新選標), 100%發動(rate預設1)。加成傷=主傷×bonusPerBuff×N(N=countActiveBuffTypes
  // 即時快照, 於本次觸發當下重新讀取, 隨戰鬥中buff增減浮動——與武力增益段的event-driven
  // 累計計數器是兩個獨立概念, 不共用同一份計數, 見buffedFor() k=="statOnBuff"註解)、獨立
  // hit(可各自觸發會心, user戰報實錄: 加成傷「觸發會心兵刃傷害提升100%」, 與主傷各自判定)。
  // 偽報(fakeReport)抑制: 對稱applyOwnTurnEffects()既有fr102閘門(「指揮/被動戰法失效」),
  // 本函式不經過那條通道(直接掛在doNormalAttack()內部, 非那4條既有command/passive派發
  // 通路之一), 故需在此處補一份等價檢查。
  function fireNormalAtkRiders(u, allies, enemies, onHit, onDeal) {
    if (!u || !u.alive || !u.normalAtkRiders || !u.normalAtkRiders.length) return;
    if (u.fakeReportDur > 0) return;
    const fo = (enemies || []).filter(x => x.alive);
    if (!fo.length) return;
    for (const rc of u.normalAtkRiders) {
      if (rnd() >= (rc.rate ?? 1)) continue;
      const rtgt = fo[Math.floor(rnd() * fo.length)];
      if (TRACE) lg(`【${u.side}】${u.nm} 執行來自【${rc.nameZh}】的『${rc.nameZh}』效果`);
      statFire(u, rc.nameZh);  // 批107: normalRider(弓腰姬批106)歸其戰法名, 每次觸發各自計一次發動
      hit(u, rtgt, rc.coef, rc.kind, false, onHit, onDeal, undefined, undefined, undefined, rc.nameZh);
      const cnt = countActiveBuffTypes(u, rc.buffTypes || []);
      if (TRACE) lg(`　▸ ${u.nm} 擁有【${cnt}】個增益`);
      if (cnt > 0 && rc.bonusPerBuff) hit(u, rtgt, rc.coef * rc.bonusPerBuff * cnt, rc.kind, false, onHit, onDeal, undefined, undefined, undefined, rc.nameZh);
    }
  }
  // 批52i: 完整普通攻擊管線(垂心萬物 proxyNormal 與主迴圈普攻共用)
  // 批66: forcedTgt(選配第9參數) —— 指定主目標的完整普攻(威武並昭「對敵軍速度低於自身的
  // 武將發動1次普通攻擊」: 目標由戰法規則選定, 但攻擊本身須走全管線含突擊proc/連擊/濺射/
  // preAttackHooks)。缺省undefined=原pickTargetChaos選標, 全庫既有呼叫零回歸。
  function doNormalAttack(u, allies, enemies, onHit, onDeal, activeFiredFn, allowExtra, allowCharge, forcedTgt) {
    if (!u || !u.alive || u.disarm) return null;
    onHit = onHit || _FIGHT_CTX.onHit;
    onDeal = onDeal || _FIGHT_CTX.onDeal;
    activeFiredFn = activeFiredFn || _FIGHT_CTX.activeFired;
    const alliesOf = _FIGHT_CTX.alliesOf || (() => allies);
    const foesOf = _FIGHT_CTX.foesOf || (() => enemies);
    const al = typeof alliesOf === "function" ? alliesOf(u) : allies;
    const fo = typeof foesOf === "function" ? foesOf(u) : enemies;
    // 無雙CO批2新原語: k:"untargetable" 消費端 —— 「排除出普攻隨機目標池」(純潔之花「不會被
    // 選定為普通攻擊目標」)。只影響本函式的隨機選標(pickTargetChaos, 含混亂下的敵我雙側池)
    // 用的候選陣營池, 不影響 fo 本身(splash/charge 突擊仍用原始 fo, 見下方——原文明確限定
    // 「普通攻擊目標」, charge/突擊戰法是另一機制, 未提及一併排除, 保守不擴大範圍)。退化行為
    // (禁近似令誠實揭露的詮釋選擇): 若過濾後 foFilt 變空(該陣營所有存活單位同時皆
    // untargetableDur>0, 極端邊角情況), 回退用未過濾的 fo——避免出現「這一側存活但無人可被
    // 普攻選中」的死鎖(找不到目標會導致 fight() 主迴圈判定戰鬥提前結束, 比「這回合誤打到一個
    // 本不該被選中的人」更嚴重的失真)。
    const foFilt = fo.filter(x => !(x.alive && x.untargetableDur > 0));
    const foAtk = foFilt.some(x => x.alive) ? foFilt : fo;
    // 批125: normalLock(陷陣突襲) —— 選標前可能強制敵主將, 對稱sgz.py doNormalAttack()同名
    // 段落(此前JS完全缺席, 帶此k的效果只設定了旗標卻從未被消費, 見applyEffects新增
    // k==="normalLock"分支)。
    if (forcedTgt == null && u.normalLock && fo.length) {
      const nl = u.normalLock;
      // 批146(重啟檢查chunk2): nl.scale/nl.scaleDiv(可選)——槊血縱橫「受武力影響」首次需要
      // 動態縮放的鎖定機率(既有唯一precedent陷陣突襲rate:0.68為固定值), 對稱sgz.py同批段落。
      let nlRate = nl.rate ?? 0.68;
      if (nl.scale) nlRate = Math.max(0, Math.min(1, nlRate * rateScaleOf(u, nl.scale, nl.scaleDiv)));
      if (rnd() < nlRate) {
        // 批125(R9補實作): nl.target 真正讀值分支——取代無條件fo[0]的隱性假設(欄位存入卻
        // 從未被讀取的孤兒狀態, 見lint R9)。批146: 泛化非"enemyLeader"分支改用pickByCriterion
        // (對稱targetSel既有選標準則庫), 取代先前「僅enemyLeader一種硬編碼」的缺口。
        const nlTarget = nl.target || "enemyLeader";
        const el = nlTarget === "enemyLeader" ? ((fo[0] && fo[0].alive) ? fo[0] : null) : pickByCriterion(fo, nlTarget);
        if (el) { forcedTgt = el; if (TRACE) lg(`　▸ ${u.nm} 普攻鎖定 ${el.nm}`); }
      }
    }
    let tgt = (forcedTgt && forcedTgt.alive) ? forcedTgt : pickTargetChaos(u, al, foAtk);   // 批66: forcedTgt優先(見簽名註解)
    if (!tgt) return null;
    // 無雙CO批3新原語: noBasicAttack —— 「戰鬥中無法發動普通攻擊」(坐釣鯨鰲)消費端。true 時
    // 完全跳過「普通攻擊本身」(preAttackHooks反應/主攻擊hit()/splash濺射/extra連擊/everyN,
    // 皆為普攻的直接延伸——本文限定「普通攻擊」), 但 tgt 已在上方解析完成, 供下方charge/突擊
    // 沿用同一目標語意(既有cnt<=1突擊沿用tgt慣例不變)。主動戰法(u.tactics的active/command
    // 擲骰派發, 在 fight() 主迴圈呼叫本函式之前就已各自獨立結算完畢)與反擊(hit()內dst.counters
    // 迴圈, 由「受到攻擊」觸發, 與本函式是否執行完全無關)皆不受影響, 對應原文「僅普通攻擊」的
    // 限定範圍(禁近似令: 保守不擴大排除範圍)。批70: 併入noBasicAttackDur(限時變體, >0時同樣
    // 視為無法普攻, 士別三日「戰鬥前3回合」首次使用, 見Unit建構式/k==="noBasicAttack"分支)。
    if (!(u.noBasicAttack || u.noBasicAttackDur > 0)) {
    // 禁近似令-批K: preAttackHooks(pre_damage_intercept鄰居, engine_wiring_gaps_misc族) ——
    // 「自身即將受到普通攻擊時」的真反應式掛鉤點(區別於existing preDmgHooks, 那是攻擊/防禦方
    // 傷害已確定要發生後的修正; 這裡是「即將被打」這件事本身觸發, 傷害是否照常落在tgt身上都
    // 還未定), 取代 redirect/heal 過去只能「prep一次性擲骰決定整場有無」的EV折算, 改為每次
    // 真正要挨打前才擲骰判定(見雲聚影從 redirectPre/益其金鼓 healAllyPre)。掛在tgt身上(即將
    // 受擊的那一方), 只在普攻路徑觸發(原文皆明寫「即將受到普通攻擊」)。
    if (tgt.preAttackHooks && tgt.preAttackHooks.length) {
      const tgtMates = fo.filter(x => x.alive && x !== tgt);
      for (const h of tgt.preAttackHooks) {
        // 無雙CO批4: hookKind:"contestPre"(堅強之花「角力」)自帶動態衰減機率(見
        // fireContestPre()), 不吃這裡專為redirectPre/healAllyPre設計的通用固定h.rate閘門
        // (該兩者才用h.rate; contestPre的h.rate恆為undefined, 不受影響)。
        // 批92: h.rateScale(雲聚影從「50%機率(受武力影響)」缺口修復)——觸發率本身乘上
        // rateScaleOf(tgt, h.rateScale, h.rateScaleDiv)並clamp[0,1], 比照全庫既有rateScaleOf
        // 慣例; 區別於下面healAllyPre分支讀的h.scale(那個縮放的是治療係數, 語意獨立不共用
        // 欄位)。未設rateScale的既有戰法(healAllyPre益其金鼓/contestPre堅強之花)h.rateScale
        // 恆為undefined, 此處不生效, 零回歸。
        let hRate = h.rate ?? 1;
        if (h.rateScale) hRate = Math.max(0, Math.min(1, hRate * rateScaleOf(tgt, h.rateScale, h.rateScaleDiv)));
        if (h.hookKind !== "contestPre" && rnd() >= hRate) continue;
        if (h.hookKind === "redirectPre" && tgtMates.length) {
          let guard = tgtMates[0];
          if (h.guard === "max_force") for (const a of tgtMates) if (a.eff("force") > guard.eff("force")) guard = a;
          if (TRACE) lg(`　▸ ${tgt.nm} 觸發代承(preAttack), 改由 ${guard.nm} 承受此次普通攻擊`);
          // 批166(禁近似戰役chunk8 pass2, 雲聚影從A1): h.grantEffects(陣列, 選填) —— 「使…
          // 武將獲得反擊效果和急救狀態, 持續1回合, 隨後使該友軍為自身承受」——反擊/急救授予窗
          // 應僅給「本次真正代承的guard」1回合, 而非常駐套用整支隊伍。guard確定後就地(inline)
          // 以guard為caster、沿用本次已通過的preAttackHooks判定(rateChecked:true, 不重新
          // 擲骰)套用子效果(子效果的who應寫"self", 相對guard而非原tgt)。對稱鎮扼防拒
          // e.alsoApply(redirect族grant包)同族設計, 但這裡掛在preAttackHooks(hookKind
          // grantEffects)。guard的allies/enemies=tgt(原holder)視角的fo/al互換(guard∈fo)。
          if (h.grantEffects && h.grantEffects.length && guard.alive) {
            applyEffects(guard, null, { effects: h.grantEffects, kind: "phys", nameZh: h.src }, fo, al, { rateChecked: true });
          }
          tgt = guard;
        } else if (h.hookKind === "healAllyPre" && tgtMates.length) {
          const recv = tgtMates[Math.floor(rnd() * tgtMates.length)];
          if (recv.alive && !recv.healblock) {
            const hcoefH = (h.coef ?? 0.5) * (h.scale ? scaleOf(tgt, h.scale) : 1);
            const want = hcoefH * (tgt.troop * HEAL_TROOP_C);
            const actual = Math.max(0, Math.min(want, recv.wounded, START_TROOP - recv.troop));
            const before = recv.troop;
            recv.troop += actual; recv.wounded -= actual;
            if (TRACE && recv.troop - before >= 1) lg(`　▸ ${tgt.nm} 觸發即將受擊治療(preAttack) → ${recv.nm} +${Math.round(recv.troop - before)}`);
          }
        } else if (h.hookKind === "contestPre") {
          fireContestPre(h, tgt, u, fo, al, onHit, onDeal);
        }
      }
    }
    // 無雙CO批4: u.alive 存活檢查(新增, 向後相容) —— contestPre的角力可能讓u(敵軍攻擊者)
    // 於此處之前就已陣亡(如我方角力先出手直接打死u), 陣亡單位不應再發動這一下「原本」的
    // 普通攻擊。對既有redirectPre/healAllyPre兩個hookKind無影響(兩者皆不造成傷害, u必然
    // 仍存活), 純粹是本批新增contestPre才會真正觸發此分支。
    // 批167(禁近似戰役chunk9, 鴟苕鳳姿A1): u.addbonus("ampTargetLossMax") —— 「普通攻擊
    // 傷害提高X%(受目標損失兵力影響)」自身普攻增傷, 過去用固定amp(val:0.8)近似, 與目標
    // 當下損兵比例無關。amp()/addbonus()一路只吃caster自身屬性, 無法讀取「本次攻擊目標」
    // (engine_limitations.md§12「依目標狀態縮放」缺口, 對稱鬼神霆威A1同一缺口但那裡走
    // charge主coef段, 這裡是普攻主段, 消費點不同但精神一致)。獨立通道"ampTargetLossMax"
    // (見applyEffects k==="amp"+e.targetLossScaleMax push端)存最大值(0.8), 這裡讀tgt(本次
    // 普攻目標)的損兵比例(0~1連續)動態算出這一下的真實倍率, 未帶此加成的既有全部單位
    // (_atlMax恆為0)乘數維持1, 零回歸。
    const _atlMax = u.addbonus("ampTargetLossMax", u.normalKindOverride || "phys", true);
    const _atlMult = (_atlMax > 0 && tgt) ? (1 + Math.max(0, Math.min(1, (START_TROOP - tgt.troop) / START_TROOP)) * _atlMax) : 1;
    if (u.alive) { hit(u, tgt, (u.normalCoefOverride ?? 1.0) * _atlMult, u.normalKindOverride || "phys", true, onHit, onDeal, undefined, undefined, undefined, "普攻"); statFire(u, "普攻"); }  // 批76: normalKindOverride(見Unit建構式)——深謀遠慮「普攻轉為謀略傷害」, 未設定時維持"phys"(零回歸); 批89: normalCoefOverride——同上補上傷害率倍率, 未設定時維持1.0基準(零回歸); 批107: srcTag="普攻"+發動計數; 批167: ×_atlMult(鴟苕鳳姿目標損兵動態縮放, 見上方)
    // 批106: 主攻擊本體這一下普攻instance觸發一次弓腰姬類「普攻前」rider(見fireNormalAtkRiders()定義)
    if (u.alive) fireNormalAtkRiders(u, al, fo, onHit, onDeal);
    // 禁近似令-批K: splash(splash_aoe_primitive族) —— 普攻命中tgt後, 若u持有splash加成
    // (val=濺射比例), 同時對tgt「同部隊其他武將」(即tgt所在敵隊除tgt外的存活成員)造成
    // splashRatio倍率的兵刃傷害, 與extra(重新隨機挑一個全新目標, 不保證同隊)語意不同——
    // 這裡精確鎖定tgt本人的隊友, 真正的多目標同時結算(瞋目橫矛/象兵)。
    const splashRatio = u.addbonus("splash");
    if (splashRatio > 0) {
      // 批167(矢志不移A1): splashRate通道存在時真骰判定(取代舊版val EV折算), 通道為0
      // (未帶e.rate的既有splash戰法)則維持零回歸的無骰必觸發。
      const splashRate = u.addbonus("splashRate");
      if (splashRate <= 0 || rnd() < splashRate) {
        for (const mate of fo) if (mate !== tgt && mate.alive) hit(u, mate, splashRatio, "phys", true, onHit, onDeal, undefined, undefined, undefined, "普攻");
      }
    }
    if (allowExtra !== false) {
      for (let i = 0; i < extraCount(u.addbonus("extra")); i++) {
        const nt = pickTargetChaos(u, al, foAtk);  // 無雙CO批2: 連擊/追擊(extra)本質仍是普通攻擊的延伸, 同樣套用untargetable過濾(見foAtk定義處)
        if (nt) { hit(u, nt, 1.0, "phys", true, onHit, onDeal, undefined, undefined, undefined, "普攻"); statFire(u, "普攻"); }  // 批107: 每次連擊各自計一次「普攻」發動
        // 批106: 每一次連擊額外普攻各自獨立觸發一次弓腰姬類rider(user戰報實測: 連擊2次=
        // 整包跑2輪), 對稱上方主攻擊本體的呼叫點。
        if (nt && u.alive) fireNormalAtkRiders(u, al, fo, onHit, onDeal);
      }
    }
    for (const t of u.tactics) {
      if (t.everyN && t.everyN.on === "attack" && u.tickEveryN && u.tickEveryN(t)) {
        if (t.extraHits) fireExtraHits(u, t, tgt, alliesOf, foesOf, onHit, onDeal);
        if (t.effects && t.effects.length) applyEffects(u, tgt, t, al, fo);
      }
    }
    // 臨危救主等: everyN.on=="allyTeamAttack" —— 任意友軍本次主普攻行動成功後, 對同隊
    // 每位 holder 掃描並 tickEveryN(計數掛在 holder 上、以戰法物件為鍵)。達標則對該 t 的
    // effects 做**一次** rate 判定(取首個帶 e.rate 的效果, 含 rateScale), 成功後以
    // rateChecked 同套 heal+mitig。連擊不另計次(每行動主普攻 1 次, 見臨危救主 _note)。
    for (const holder of al) {
      if (!holder.alive) continue;
      for (const t of holder.tactics) {
        const en = t.everyN;
        if (!en || en.on !== "allyTeamAttack") continue;
        if (!holder.tickEveryN || !holder.tickEveryN(t)) continue;
        const rateEff = (t.effects || []).find(e => e.rate != null);
        let evRate = rateEff ? (rateEff.rate ?? 1) : (t.rate ?? 1);
        if (rateEff && rateEff.rateScale) {
          const rs = rateEff.scaleAtPrep ? lockedRateScaleOf(holder, rateEff) : rateScaleOf(holder, rateEff.rateScale, rateEff.rateScaleDiv);
          evRate = Math.max(0, Math.min(1, evRate * rs));
        }
        if (rnd() >= evRate) continue;
        if (t.effects && t.effects.length) applyEffects(holder, tgt, t, al, fo, { rateChecked: true });
      }
    }
    }  // 無雙CO批3: end if (!u.noBasicAttack)
    // 批125: armNormalFollow(槍舞如風) —— 本回合普攻後追擊, 對稱sgz.py doNormalAttack()同名
    // 段落(此前JS完全缺席)。與no_basic_attack guard同級(非其內部), 即使本回合因故未能完成
    // 普攻本體, 只要tgt已解析且存活, 追擊仍會觸發(對稱sgz.py同段縮排關係)。
    if (u.armNormalFollow && tgt && tgt.alive) {
      const anf = u.armNormalFollow;
      hit(u, tgt, anf.coef ?? 2.4, anf.kind || "phys", false, onHit, onDeal, undefined, undefined, undefined, "掠陣追擊");
      // 批125(named_stacks鍵穩定性修正, 對稱sgz.py同批註解): 用stackName字串本身當鍵(而非
      // 每次觸發都重新建立的anf物件參照)——物件參照恆相異, 逐次觸發永遠疊不到onStackMax
      // 門檻, 改用「同名即同一疊層」的穩定語意。
      const key = anf.stackName || "掠陣";
      if (!tgt.namedStacks) tgt.namedStacks = {};
      tgt.namedStacks[key] = (tgt.namedStacks[key] || 0) + 1;
      if (tgt.namedStacks[key] >= (anf.onStackMax ?? 2)) {
        tgt.namedStacks[key] = 0;
        const oms = anf.onMaxStat || {};
        if (oms && Object.keys(oms).length) {
          u.pushStatAdd(oms.stat || "force", oms.add ?? 40, oms.dur ?? 99, "掠陣");
          if (TRACE) lg(`　▸ ${tgt.nm}身上〔${key}〕疊滿, ${u.nm} 獲得 ${oms.stat || "force"}+${oms.add ?? 40}`);
        }
      }
      u.armNormalFollow = null;  // 一次
    }
    if (allowCharge !== false) {
      // 批124解煩: fireChargeOnce(caster, t) —— 抽出 caster 參數, 供 teamMaxSpeed 以 holder
      // 為施放者結算(觸發者可為隊內速度最快的友軍, 非持有者本人)。既有路徑 caster===u。
      const fireChargeOnce = (caster, t) => {
        if (!caster || !caster.alive) return;
        statFire(caster, t.nameZh);  // 批107: charge型戰法本次突擊發動成功(含recast重入呼叫各自計一次), +1發動
        // 批94(user戰報裁決, 解煩衛互斥轉化) —— t.effects 內若含 e.replacesMain:true 的
        // 效果(如解煩衛heal), 本次結算最開頭先用該效果自身 e.rate 當「轉化率」擲一次骰,
        // 決定本次是「轉化」(只套用該效果, 主coef攻擊/extraHits整段跳過)或「維持原樣」
        // (只有主coef攻擊, 該效果不生效), 二者恆互斥——取代舊有「主coef攻擊必定觸發(頂層
        // t.rate已在外層判定過本次要突擊) + 該效果又依自己的e.rate獨立擲一次骰」的雙獨立
        // 擲骰結構(舊結構下, 攻擊100%觸發、heal額外60%機率疊加, 而非文字「或」字暗示的互斥
        // 擇一)。實測依據: 遊戲戰報(2026-07-22, 5張戰報)兩次「解煩[預備]」觸發皆為純治療
        // (無兵刃傷害), 證實原文「機率發動兵刃攻擊或轉化為治療效果」的「或」字是互斥語意
        // (見tactics_parsed.json解煩衛_note)。effObj複製一份effects, 把rmEff.rate改寫成
        // 1(已轉化, 保證applyEffects內對同一效果的e.rate判定必過)或0(未轉化, 保證必被跳過),
        // 避免applyEffects對同一效果的rate再擲一次骰(骰兩次會使機率被錯誤地二次篩選)。全庫
        // 僅解煩衛使用replacesMain, 其餘26個charge型戰法(一騎當千/摧鋒斷刃等)effects皆無
        // 此旗標, rmEff恆為undefined, transformed維持null, 下方`transformed !== true`恆真、
        // effObj===t, 零回歸。
        let transformed = null;
        let effObj = t;
        const rmEff = (t.effects || []).find(e => e.replacesMain);
        if (rmEff) {
          const p = Math.max(0, Math.min(1, rmEff.rate ?? 1));
          transformed = rnd() < p;
          effObj = Object.assign({}, t, { effects: t.effects.map(e => e === rmEff ? Object.assign({}, e, { rate: transformed ? 1 : 0 }) : e) });
          if (TRACE) lg(`　▸ ${caster.nm}〔${t.nameZh}〕轉化骰(${Math.round(p * 100)}%)：${transformed ? "轉化為治療效果" : "維持兵刃攻擊"}`);
        }
        // 批102(user裁決2026-07-22當鋒摧決fakeReport從未實際命中的追加發現) —— 單體charge
        // (cnt<=1, 見下方分支)結算完主coef段後, 尾端applyEffects()呼叫(見本函式最後
        // `if (!t.effectsPerHit) applyEffects(...)`)過去從未傳opt.mainHitTgts, 導致效果
        // 陣列裡帶e.sameTargets:true的條目(見上方sameTargets分支docstring: dests讀
        // opt.mainHitTgts, 未傳則恆為[])精確資源全部落空——當鋒摧決fakeReport效果本身正
        // 帶n:1+sameTargets:true(批82新增, 意在「偽報對攻擊目標」精確綁定), 使其在真實
        // 對局中對此charge型戰法完全不曾套用成功(TRACE只會看到「發動突擊」與損兵行, 卻
        // 從未出現「陷入偽報」行), 是本批(102)診斷對照跑出「修前後勝率逐位元不變」時
        // 額外揪出的獨立缺口(與applyOwnTurnEffects()本身的fr102閘門修復彼此獨立, 但唯有
        // 一併修好, 批102主線修復才有機會在真實對局中被觀測到)。修法: cnt<=1分支hit()後
        // 記錄_chargeSingleTgt102=[tgt](這一下命中的單一目標), 尾端applyEffects()呼叫傳入
        // {mainHitTgts:_chargeSingleTgt102}, 對稱既有hitsRepeat+effectsPerHit分支(批85)
        // 逐hit傳mainHitTgts:[v]的既有手法。group(cnt>1無hitsRepeat)分支維持不動(全庫目前
        // 無此組合+sameTargets的實例, 不擴大本次修復範圍)。
        // 批124解煩: caster 的友/敵池——teamMaxSpeed 跨單位觸發時 caster 可能≠u, 需用
        // alliesOf/foesOf(caster)(fallback 到本次普攻 al/fo, 孤立測試無 _FIGHT_CTX 時)。
        const cAl = (typeof alliesOf === "function" ? alliesOf(caster) : null) || al;
        const cFo = (typeof foesOf === "function" ? foesOf(caster) : null) || fo;
        let _chargeSingleTgt102 = null;
        // 批134: t.coefIfLeaderIs({names,coef}) —— 隊伍主將(cAl[0], 不論是否為caster本人)
        // 武將名匹配names時, 整段charge主coef改用指定覆寫值, 取代t.coef本身。對稱既有
        // dotBurnPenalty.coefIfLeaderIs(mitig k專屬companion, 見其詳細註解)同名欄位/判斷式,
        // 但這裡是頂層charge型戰法的主coef(而非companion懲罰係數)。解煩衛「若韓當統領,
        // 傷害率提升至36%→72%」首次落地於此消費點——過去頂層coef被誤設為韓當統領時的
        // 滿級值(0.72), 無條件套用給所有情況(非韓當統領亦高估); 訂正後t.coef改回基礎滿級值
        // (0.36), 韓當統領時由本欄位覆寫回0.72。未帶t.coefIfLeaderIs的既有全部charge型戰法
        // 維持原行為(零回歸)。
        let coefEff134 = t.coef;
        if (t.coefIfLeaderIs && !caster.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
          const cil = t.coefIfLeaderIs;
          const cilNames = Array.isArray(cil.names) ? cil.names : [cil.names];
          const ldr134 = cAl && cAl[0];
          if (ldr134 && ldr134.g && cilNames.includes(ldr134.g.name)) coefEff134 = cil.coef;
        }
        // 批151(重啟檢查chunk7): t.kindByStat==="maxForceIntel" —— charge型戰法主coef段過去
        // 只讀死板t.kind, 不像active主迴圈(L8519)/extraHits/dot/counter早已支援kindByStat動態
        // 擇高。解煩衛「傷害率...受武力或智力較高一項影響」首次落地於此消費點(替代方案「只在
        // 資料寫kindByStat」會是死欄位偽修復, 因charge此分派點過去完全不讀)。對稱既有
        // kindByStat==="maxForceIntel"判斷式(atk.eff("force")>=atk.eff("intel")?"phys":"intel"),
        // 用caster(本次突擊真正的施放者, teamMaxSpeed下可能≠u)屬性判定。全庫26個既有charge型
        // 戰法皆未帶t.kindByStat, chKind恆等於t.kind, 零回歸。
        const chKind = t.kindByStat === "maxForceIntel" ? (caster.eff("force") >= caster.eff("intel") ? "phys" : "intel") : t.kind;
        // 批165(禁近似戰役chunk7 pass2, 解煩衛A1新原語): t.coefSpeedFactor —— 「並額外受
        // 自身速度×40%影響提高傷害」, charge主coef段過去無speed比例加成消費端(_todo判②已
        // grep確認全庫無speedScale/ofSpeed)。採全域SCALE_G「受X影響」既有曲線(對稱scale:
        // "speed"既有消費慣例, 不另立speed/100公式), factor(如0.4)是這條scale delta的權重
        // (非scale本身): coef' = coef × (1 + factor×(SCALE(speed)-1))——speed=100(基準)時
        // factor不影響coef, speed越高加成越多。僅套用於本函式傷害hit()段(coefEff165), 不
        // 影響replacesMain治療支路(heal.scale已自行處理縮放, 見effects[1])。curve曲線本身
        // (是否採/100等其餘公式)無官方錨點佐證, 已誠實維持_todo標記待實測, 見tactics_parsed.
        // json解煩衛._note。
        let coefEff165 = coefEff134;
        if (t.coefSpeedFactor && transformed !== true) {
          coefEff165 = coefEff134 * (1 + t.coefSpeedFactor * (scaleOf(caster, "speed") - 1));
        }
        if (t.coef && transformed !== true) {
          // 批D(R32): 對稱 sgz.py 同名分支(見其詳細註解) —— 突擊分派過去無條件只對已選定
          // 的單一 tgt 打一次, 不讀頂層 n/nMax/hitsRepeat, 「對敵軍全體」(一騎當千)AoE與
          // 「發動三次隨機打擊」(摧鋒斷刃 hitsRepeat)皆被靜默塌縮成單體單次。cnt<=1 維持
          // 原行為零回歸。
          let cnt = t.n || 1;
          if (t.nMax) cnt = cnt + Math.floor(rnd() * (t.nMax - cnt + 1));
          if (cnt <= 1) {
            // 批167(禁近似戰役chunk9, 鬼神霆威A1): t.targetLossScaleMax —— 「額外提高傷害
            // (受目標損失兵力影響, 最多提高X%)」, 取代舊版固定extraHits半幅二元近似(見
            // tactics_parsed.json鬼神霆威舊_note)。對稱既有counterGuards的g.lossScaleMax
            // (批91, 但那讀反擊者自身損兵), 這裡改讀目標(tgt)的損兵比例, 只在
            // t.targetLossScaleIfLeader(選填)/t.targetLossScaleIfTargetHpBelow(選填)兩個
            // 條件閘門(對稱t.coefIfLeaderIs同款「頂層charge主coef條件覆寫」慣例)皆通過時,
            // 才對這一下的coef疊乘(1+lostPct×targetLossScaleMax); 未帶此欄位的既有全部
            // charge型戰法(全庫26筆)coefFinal===coefEff165, 零回歸。
            let coefFinal167 = coefEff165;
            if (t.targetLossScaleMax && tgt) {
              const passLeader167 = !t.targetLossScaleIfLeader || isLeaderCtx(caster, cAl);
              const passHp167 = t.targetLossScaleIfTargetHpBelow == null || tgt.hpPct < t.targetLossScaleIfTargetHpBelow;
              if (passLeader167 && passHp167) {
                const lostPct167 = Math.max(0, Math.min(1, (START_TROOP - tgt.troop) / START_TROOP));
                coefFinal167 = coefEff165 * (1 + lostPct167 * t.targetLossScaleMax);
              }
            }
            hit(caster, tgt, coefFinal167, chKind, false, onHit, onDeal, undefined, true, !!t.forcePierce, t.nameZh);
            _chargeSingleTgt102 = [tgt];  // 批102: 供尾端applyEffects()的e.sameTargets精確沿用這一下命中的單一目標(見上方docstring)
          } else if (t.hitsRepeat) {
            // 批67: t.effectsPerHit —— 對稱批52g「active型hitsRepeat逐hit套effects」慣例
            // (見上方 !u.noBasicAttack 區塊/fight()主迴圈同名旗標), 首次擴充到 charge 型。
            // 過去 charge 分支不論 hitsRepeat 與否, effects 恆在迴圈結束後對「doNormalAttack
            // 一開始選定的 tgt」套用一次(單一post-loop呼叫)——摧鋒斷刃「每次命中後,若目標
            // 武力低於自身,使其造成傷害降低」需要「這一下命中的那個目標v」而非與3次獨立
            // 選標脫鉤的起始tgt, 故新增逐hit呼叫。effectsPerHit 未設(全庫其餘既有charge型
            // 戰法, 含AoE的一騎當千)時 t.effectsPerHit 為 falsy, 下方 if 恆不觸發, 行為與
            // 批67前逐位元相同, 零回歸(唯一使用者摧鋒斷刃本身過去也從未設過此欄位)。
            for (let i = 0; i < cnt; i++) {
              const v = pickTarget(cFo);
              if (v) {
                hit(caster, v, coefEff165, chKind, false, onHit, onDeal, undefined, true, !!t.forcePierce, t.nameZh);
                // 批85: 補 opt.mainHitTgts:[v] —— e.sameTargets 族效果(批82新增, 摧鋒斷刃amp)
                // 只讀 opt.mainHitTgts, 不吃這裡的顯式 tgt/v 參數(見 applyEffects sameTargets
                // 分支/126號測試「未傳 mainHitTgts 時應落空」向後相容設計), 過去逐hit呼叫從未
                // 補這個參數, 此缺口因批82(sameTargets)晚於批67(effectsPerHit)加入而從未被
                // 驗證覆蓋到(對稱 sgz.py 同批修正)。
                if (t.effectsPerHit) applyEffects(caster, v, effObj, cAl, cFo, { mainHitTgts: [v] });
              }
            }
          } else {
            for (const v of pickTargets(cFo, cnt)) hit(caster, v, coefEff165, chKind, false, onHit, onDeal, undefined, true, !!t.forcePierce, t.nameZh);
          }
        }
        // 批94: extraHits 屬「主攻擊」的延伸段, 轉化時一併跳過(見上方rmEff註解); 全庫
        // 27個charge型戰法目前無人同時具備extraHits+replacesMain, transformed恆為null時
        // `transformed !== true`恆真, 零回歸。
        if (t.extraHits && transformed !== true) fireExtraHits(caster, t, tgt, alliesOf, foesOf, onHit, onDeal);
        // 批67: effectsPerHit 時已逐 hit 套過(見上方), 此處跳過避免對 tgt 二次套用
        // (對稱批52g active型的同款 !t.effectsPerHit 後衛guard)。批102: 補傳
        // opt.mainHitTgts(_chargeSingleTgt102, cnt<=1時為[tgt]、其餘分支為null→不傳,
        // 維持這些分支原有零回歸行為), 見上方docstring。
        if (!t.effectsPerHit) applyEffects(caster, tgt, effObj, cAl, cFo, _chargeSingleTgt102 ? { mainHitTgts: _chargeSingleTgt102 } : undefined);
      };
      // 英雄命世: 跑一次 charge + recast 掃描(caster 可能為 holder≠u)
      const runChargeWithRecast = (caster, t) => {
        if (TRACE) lg(`【${caster.side}】${caster.nm} 發動突擊【${t.nameZh}】`);
        fireChargeOnce(caster, t);
        for (const rt of caster.tactics) {
          for (const re of (rt.effects || [])) {
            if (re.k === "recast") {
              if (re.when && !roundOk({ when: re.when }, caster.ownRound)) continue;
              let p = re.prob ?? re.rate ?? 1;
              if (re.scale) p = Math.max(0, Math.min(1, p * scaleOf(caster, re.scale, re.scaleDiv)));
              if (rnd() < p) {
                if (TRACE) lg(`　▸ ${caster.nm}〔${rt.nameZh}〕觸發recast機率(${Math.round(p * 100)}%)，再次發動突擊【${t.nameZh}】`);
                fireChargeOnce(caster, t);
              }
            }
          }
        }
        // 批166(禁近似戰役chunk8 pass2, 陷陣突襲A1): 標記本次firer是透過charge(突擊)路徑
        // 觸發activeFired, 供t.chargeOnly閘門(見activeFiredFor)判讀「這次是主動還是突擊」。
        caster._lastFireKind = "charge";
        if (activeFiredFn) activeFiredFn(caster);
      };
      for (const t of u.tactics) {
        // 批124解煩: teamMaxSpeed —— 持有者自己 doNormalAttack 的 charge 迴圈: 若 t.teamMaxSpeed
        // 且 holder 不是隊內 maxSpeed, 跳過不 fire(改由下方「任意單位普攻後掃描」路徑在最快者
        // 普攻時以 holder 為 caster 發動)。holder 自己是最快時仍走本路徑, 避免與掃描路徑雙重 fire。
        if (t.teamMaxSpeed) {
          const champ = pickByCriterion(al, "maxSpeed");
          if (u !== champ) continue;
        }
        const up = t.proc ? 0 : u.addbonusFor("chargeup", t);
        if (t.type === "charge" && rnd() < t.rate + up) {
          // 批66: 突擊proc過去完全不記名(傷害行與普攻無法區分), 戰報比對時被誤判「0次發動」
          // ——遊戲戰報有顯示突擊發動, 補齊(純TRACE顯示, 不影響戰鬥數學; sgz.py無TRACE機制免對稱)。
          runChargeWithRecast(u, t);
        }
      }
      // 批124解煩: 任意單位 u 普攻成功後, 掃描 alliesOf(u) 每人的 charge 戰法; 若 t.teamMaxSpeed
      // 且 u === pickByCriterion(allies,"maxSpeed"), 以 holder 為 caster 執行 fireChargeOnce
      // (含 replacesMain 轉化骰/coef 兵刃/治療)。holder===u 時已由上方自身迴圈處理, 此處跳過
      // 避免雙重 fire。平手速度與 pickByCriterion 一致(位置靠前)。
      if (u.alive) {
        const champ124 = pickByCriterion(al, "maxSpeed");
        if (u === champ124) {
          for (const holder of al) {
            if (!holder || !holder.alive || holder === u) continue;
            for (const t of (holder.tactics || [])) {
              if (t.type !== "charge" || !t.teamMaxSpeed) continue;
              const up = t.proc ? 0 : holder.addbonusFor("chargeup", t);
              if (rnd() < t.rate + up) runChargeWithRecast(holder, t);
            }
          }
        }
      }
    }
    return tgt;
  }

  // 批16: choices(擇一分支) —— 戰法欄 choices:[{weight, effects,...}], 發動時按權重隨機選一組
  // 效果套用(預設均分, 無 weight 視為1)。回傳中選分支物件本身(供 Object.assign 覆寫基礎戰法的
  // coef/kind/effects/extraHits/n/nMax 等欄位; 分支未提供的欄位保留基礎戰法原值)。
  function pickChoice(choices) {
    const ws = choices.map(c => c.weight ?? 1);
    const total = ws.reduce((a, b) => a + b, 0);
    let x = rnd() * total;
    for (let i = 0; i < choices.length; i++) { x -= ws[i]; if (x <= 0) return choices[i]; }
    return choices[choices.length - 1];
  }
  // 批144(坐斷東南精確重建): statusKeyHeld —— 查詢 u 目前是否持有 choices 分支所代表的
  // 「五選一狀態候選池」其中一種(連擊/洞察/先攻/必中/破陣), 供 pickChoicePreferUnheld
  // 落地本文「優先獲得不同的狀態」語意(已持有的種類優先從候選池剔除)。五個key各自對應
  // 既有原語的實際存儲欄位(逐一讀原始碼核對, 非猜測): 連擊(extra)/破陣(pierce)皆走
  // pushAdd/addbonus 加成清單(見 k==="extra"/"pierce" 分支), 洞察(insight)/先攻(first)是
  // u 上的剩餘回合數整數欄位(applyControlDur 遞增), 必中是 u.surehitDur。與 targetHas()
  // 刻意分開(不擴充該泛用函式): targetHas 是「檢查敵我任一單位的通用狀態」語意, 這裡是
  // 本戰法choices自身candidate pool的專屬對應表, 只需覆蓋這5個key, 未來若有其他戰法需要
  // 同款「持有查詢」可再評估併入targetHas。
  function statusKeyHeld(u, key) {
    if (!u) return false;
    if (key === "extra") return u.addbonus("extra") > 0;
    if (key === "insight") return u.insight > 0;
    if (key === "first") return u.first > 0;
    if (key === "surehit") return (u.surehitDur || 0) > 0;
    if (key === "pierce") return u.addbonus("pierce") > 0;
    return false;
  }
  // 批144: pickChoicePreferUnheld —— 對稱pickChoice, 但若choices分支帶e.statusKey, 優先從
  // 「u尚未持有該狀態」的分支中加權抽選(本文「優先獲得不同的狀態」); 若候選池內帶statusKey
  // 的分支全數已持有(或分支本身無statusKey), 退回全池抽選(不會因為五種都持有就直接不給,
  // 語意上仍是「隨機獲得一種」, 只是這次無法避免重複)。對既有choices戰法(魅惑/桃園結義等,
  // 分支皆無statusKey)零行為差異——filter條件`!c.statusKey`恆真, fresh===choices。
  function pickChoicePreferUnheld(u, choices) {
    const fresh = choices.filter(c => !c.statusKey || !statusKeyHeld(u, c.statusKey));
    return pickChoice(fresh.length ? fresh : choices);
  }
  // 批13: extraHits —— 多段傷害(兵刃+謀略雙段/主傷+補刀等單一 coef/kind/n 無法表達的戰法)。
  // 戰法欄 "extraHits":[{coef,kind,n,nMax,rate,who,_note}]: 主 coef 結算後逐段獨立處理,
  // 每段各自 rate 擲骰(預設1必發)、選目標、hit()。who 可選: "sameTarget"(沿用主 coef 段已
  // 選定的(單體)目標, 如屠几上肉 兵刃+謀略同目標/一騎當千 主將加成同目標)、"enemyLeader"
  // (固定打敵方主將 foes[0], 如百騎劫營/暗藏玄機 額外段明確打敵軍主將)、不填則預設
  // pickTargets(敵方, 依 n/nMax)。與主 coef 段完全獨立(各自的 kind 可不同, 如兵刃主傷+謀略
  // 補刀), 不與 hitsRepeat/lockTarget 互斥(hitsRepeat/lockTarget 只影響主 coef 段的選標方式,
  // extraHits 段固定用上述規則)。
  // 批88: mainHitTgts(選填, 對稱applyEffects既有opt.mainHitTgts) —— 供eh.sameTargets(新增)
  // 使用: 「對敵軍群體(N人)造成傷害...若目標武力較高則額外補刀」這類措辭, 過去補刀段的
  // gatePool候選池恆為foesOf(u)全體敵軍, 與主coef段實際命中的那N人脫鉤(帷內擅權: 主coef
  // 命中2人, 補刀卻可能打中完全沒被主段傷害命中的第3人)。eh.sameTargets:true 時把候選池
  // 限縮為mainHitTgts(過濾存活), 其餘gatePool過濾(ifStatCompare等)照舊在此限縮後的池上進行。
  function fireExtraHits(u, t, tgt, alliesOf, foesOf, onHit, onDeal, mainHitTgts) {
    if (!t.extraHits) return;
    // 批52f: 預解析 srcSel —— 判定「武力/智力最高是否同一人」供 sameSrcCoef(眾望所歸)
    const agentSrcs = t.extraHits.filter(eh => eh.srcSel).map(eh => pickByCriterion(alliesOf(u), eh.srcSel));
    const samePerson = t.sameSrcCoef != null && agentSrcs.length >= 2
      && agentSrcs[0] != null && agentSrcs.every(s => s === agentSrcs[0]);
    for (const eh of t.extraHits) {
      // 批52续: eh.when 回合窗口。時序徹底一致化批: 改用u(持有者)自己ownRound, 取代全局CUR_R
      // (單一持有者自參照進程, 非團隊廣播)。
      if (eh.when && !roundOk({ when: eh.when }, u.ownRound)) continue;
      // 批62: eh.ifCasterStackAtLeast —— extraHits段級對稱 applyEffects() 的
      // e.ifCasterStackAtLeast(批K既有原語, 見其詳細註解), 過去只接線在effects[]陣列的
      // 通用前置檢查段, extraHits段(fireExtraHits, 獨立於applyEffects的另一條派發路徑)完全
      // 未讀取此欄位。水淹七軍「第四次施放後,對有水攻狀態的敵軍造成兵刃攻擊」需要extraHits
      // 段(group目標+ifTargetHas過濾水攻狀態, 見下方既有ifTargetHas支援)搭配「施放次數
      // (u.stack.n)達門檻才觸發」的條件閘門, effects[]陣列無法表達「一次性群體傷害(非dot)
      // 命中所有具名狀態符合的敵軍」這種語意(需要n>1的group選標+ifTargetHas pool過濾組合,
      // 只有extraHits有此能力, 見下方dests解析), 故本欄位補齊此通道而非另建新k。
      if (eh.ifCasterStackAtLeast != null && !(u.stack && u.stack.n >= eh.ifCasterStackAtLeast)) continue;
      // 批44 A: eh.ifLeaderIs —— extraHits 段級「隊伍主將(allies[0])的武將名須匹配指定值」
      // 條件閘門, 對稱 applyEffects() 的 e.ifLeaderIs(見其詳細註解)。用於白毦兵等「若XX統領,
      // 主段傷害更高」家族的 base(頂層coef, 無條件)+top-up(extraHits段, sameTarget+
      // ifLeaderIs)拆法——頂層coef是command型戰法固有的主傷害段, 無法像effects段那樣掛
      // ifLeaderIs, 改用extraHits補一段「命中同一目標的差額傷害」達成等價的base+topup效果。
      if (eh.ifLeaderIs) { const names = Array.isArray(eh.ifLeaderIs) ? eh.ifLeaderIs : [eh.ifLeaderIs]; const al = alliesOf(u); if (!(al && al[0] === u && u.g && names.includes(u.g.name)) || u.leaderStatusRevoked) continue; }  // 批171: 潛龍陣沒收分支
      // 批52: eh.ifLeader / ifSub —— 僅主將/僅副將時結算此 extraHits 段
      if (eh.ifLeader) { const al = alliesOf(u); if (!(al && al[0] === u) || u.leaderStatusRevoked) continue; }  // 批171: 潛龍陣沒收分支
      if (eh.ifSub) { const al = alliesOf(u); if (!(al && al[0] !== u)) continue; }
      // 無雙CO批2新原語: eh.ifSelfAllyRank / eh.ifSelfAllyRankNot —— extraHits段級對稱
      // applyEffects() 的 e.ifSelfAllyRank(見 selfAllyRankOk() 詳細docstring)。鬼神之女
      // (CO呂玲綺)「若自身武力高於其他友軍, 將釋放無雙亂舞, 對敵方群體(2-3人)造成兵刃傷害」
      // ——頂層coef=0(不無條件命中), 改用extraHits段(gated by ifSelfAllyRank)搭配戰法頂層
      // t.rate+t.rateScale(既有原語, 見fight()主迴圈command型「每回合以資料rate擲骰」既有
      // 機制)表達「每回合行動時, 有48%機率(受武力影響)」的外層判定+「若自身武力最高」的內層
      // 分支選擇, 兩者合一次成: 每回合48%(scale:force)骰中才會呼叫本段, 呼叫到才依當下即時
      // 屬性判斷是否仍滿足ifSelfAllyRank(非骰中當下鎖定, 隨隊伍存活狀態/屬性buff動態變化)。
      if (eh.ifSelfAllyRank && !selfAllyRankOk(u, alliesOf(u), eh.ifSelfAllyRank)) continue;
      if (eh.ifSelfAllyRankNot && selfAllyRankOk(u, alliesOf(u), eh.ifSelfAllyRankNot)) continue;
      // 英雄命世/劍拔弩張: ifAllyMaxCommandControlled —— 我軍統率最高處於控制時才結算此段
      if (eh.ifAllyMaxCommandControlled) {
        const mc = pickByCriterion(alliesOf(u), "maxCommand");
        if (!mc || !mc.alive || !targetHas(mc, ["stun", "silence", "disarm", "chaos"])) continue;
      }
      // 批52f: 代理出手(srcSel) —— 我軍屬性最高者發動, hit 的 src 為該友軍(文武等 dealtDamage 掛其身)
      // 英雄命世/技高一籌: 先解析 atk, 再以 rateScale(出手者屬性)縮放 eh.rate 後擲骰
      let atk = u;
      if (eh.srcSel) {
        atk = pickByCriterion(alliesOf(u), eh.srcSel);
        if (!atk || !atk.alive) continue;
      }
      let ehRate = eh.rate ?? 1;
      if (eh.rateScale) ehRate = Math.max(0, Math.min(1, ehRate * rateScaleOf(atk, eh.rateScale, eh.rateScaleDiv)));
      if (rnd() >= ehRate) continue;
      const coef = (samePerson && eh.srcSel) ? t.sameSrcCoef : eh.coef;
      const n = eh.n || 1;
      const cnt = eh.nMax ? n + Math.floor(rnd() * (eh.nMax - n + 1)) : n;
      let dests;
      // 批18: targetSel(指定選標準則) —— 段級欄位, 優先於 who 的其餘規則(sameTarget/enemyLeader/
      // 隨機)。如 上兵伐謀「分別對兵力最低、武力最高、智力最低的敵將」三段各自不同準則。
      // 批A(11筆高嚴重重建): eh.who === "mainTargetAlly" —— 「(主coef段已選定的目標)轉而對
      // 其友軍單體發動攻擊」(偽書相間「若目標處於混亂狀態則使目標對其友軍單體發動攻擊」)。
      // 方向反轉: atk 不是持有者 u 自己, 而是 tgt(main段命中的敵方目標)本身被強制出手;
      // dests 則是 tgt 自己那一側的隊友(從 u 的視角看, tgt 那一側正是 foesOf(u), 即 u 的
      // 敵方隊伍——tgt 的隊友 = u 的其他敵人, 排除 tgt 自己)。與既有「u 打某個目標」的所有
      // who 值方向相反, 屬於全新的「事件目標反過來打自己人」語意, 現有 sameTarget/
      // enemyLeader/預設 泛用選標都無法表達此反轉方向, 故新增獨立 who 值。
      let mainTargetAllyAtk = null;
      if (eh.who === "mainTargetAlly") {
        // ifTargetHas/ifTargetHasNot(若有指定)在此特殊路徑要檢查的是 tgt 本身(main段已選定的
        // 目標, 即將被強制出手的那一位)是否具備該狀態, 而非檢查 dests(tgt的隊友, 承受傷害的
        // 那一方)——與下方共用的「dests 事後過濾」慣例方向不同, 故這裡提前判斷, 並把 eh 上的
        // ifTargetHas/ifTargetHasNot 標記為已處理(避免下面共用過濾段再次誤用 dests 錯誤過濾)。
        const tgtGateOk = tgt && tgt.alive
          && (!eh.ifTargetHas || targetHas(tgt, eh.ifTargetHas))
          && (!eh.ifTargetHasNot || !targetHas(tgt, eh.ifTargetHasNot));
        if (tgtGateOk) {
          const tgtSide = foesOf(u).filter(v => v.alive && v !== tgt);  // tgt自己那一側其餘存活隊友
          if (tgtSide.length) { mainTargetAllyAtk = tgt; dests = [tgtSide[Math.floor(rnd() * tgtSide.length)]]; }
          else dests = [];
        } else dests = [];
      }
      else if (eh.targetSel) { const picked = pickByCriterion(foesOf(u), eh.targetSel); dests = picked ? [picked] : []; }
      else if (eh.who === "sameTarget") dests = tgt && tgt.alive ? [tgt] : [];        // 沿用主段已選定的(單體)目標
      else if (eh.who === "enemyLeader") { const fl = foesOf(u)[0]; dests = (fl && fl.alive) ? [fl] : []; }  // 固定打敵方主將(index 0)
      else if (cnt <= 1 && tgt && tgt.alive && !eh.who) dests = [tgt];   // 未指定 who 且單體: 沿用主段目標(向後相容預設行為)
      else {
        // 批B: filter-then-pick(對稱 applyEffects 同名修正, 見 gatePool 頂層註解) —— eh帶
        // ifTargetHas/ifStatCompare等資格gate時, 先過濾foesOf(u)成合格池再pickTargets, 避免
        // 「隨機挑中不合格目標, 過濾後dests落空」(百步穿楊 extraHits ifTargetHas陣列案例:
        // 對1個已控制+1個乾淨的敵組, 應100%命中控制中的目標)。
        // 批88: eh.sameTargets —— 候選池限縮為主coef段實際命中的那一批目標(mainHitTgts, 過濾
        // 存活), 而非foesOf(u)全體敵軍, 使補刀只可能命中「剛被主段傷害命中」的目標(見帷內
        // 擅權: 主coef命中2人群體時, extraHits補刀應只在這2人中依ifStatCompare篩選, 不應
        // 波及完全未受主段命中的第3名敵軍)。未設或mainHitTgts未傳入(如反應式等非群體命中
        // 呼叫路徑)時維持原foesOf(u)全體候選池, 向後相容零回歸。
        const fo = eh.sameTargets ? (mainHitTgts || []).filter(x => x.alive) : foesOf(u);
        dests = pickTargets(gatePool(fo, eh, atk, alliesOf(atk), fo), cnt);
      }
      if (mainTargetAllyAtk) atk = mainTargetAllyAtk;    // 覆寫本段攻擊者為 tgt 本身(見上方who==="mainTargetAlly"分支)
      // 批16: ifTargetHas —— extraHits 段結算前檢查, 只對「已有該狀態」的目標結算此段傷害。
      // 批A: who==="mainTargetAlly" 時 ifTargetHas/ifTargetHasNot 已在上方針對 tgt(main段
      // 目標本身)提前判斷過(見該分支註解), 這裡跳過(避免對 dests=tgt的隊友 誤重複套用同一個
      // 條件, 那些隊友身上通常沒有該狀態, 會被錯誤過濾掉)。
      if (eh.ifTargetHas && eh.who !== "mainTargetAlly") dests = dests.filter(v => targetHas(v, eh.ifTargetHas));
      // 批I(禁近似令-scale/比較族): eh.ifStatCompare —— extraHits 段結算前檢查, 只對
      // 「參照方(攻擊者atk自身或其隊伍主將)vs目標」屬性比較成立的目標結算此段傷害(竊幸乘寵
      // 「若自身智力高於目標則額外造成一次謀略傷害」), 對稱effects段的e.ifStatCompare
      // (見applyEffects), 共用statCompareOk()。
      if (eh.ifStatCompare) dests = dests.filter(v => statCompareOk(atk, v, alliesOf(atk), eh.ifStatCompare));
      // 批31 B: ifSameTargetIsLeader —— extraHits 段結算前檢查, 只對「(主coef段隨機選定的)
      // 目標剛好就是敵方隊伍固定位置的主將(foes[0])」時才結算此段傷害, 精確表達原文「若目標
      // (普攻/主傷段隨機選定的對象)為敵軍主將，額外造成傷害」這種條件分支。取代舊有EV折算
      // 近似(如暗藏玄機過去用1/3機率折算「隊伍3人之一為主將」的近似觸發率)。
      if (eh.ifSameTargetIsLeader) { const fl = foesOf(u)[0]; const leader = (fl && fl.alive) ? fl : null; dests = dests.filter(v => v === leader); }
      // 批A: eh.kindByStat === "maxForceIntel" —— 傷害類型不是固定寫死的 phys/intel, 而是
      // 依「攻擊者(atk)本身武力/智力較高的一項」動態決定(偽書相間「類型取決於目標武力、智力
      // 較高的一項」——這裡的「目標」在mainTargetAlly反轉語意下就是atk=tgt本身)。與批34
      // 胡笳餘音(遇到同類「取較高者」措辭時只能靜態近似取intel, 見tactic_corrections.json
      // 該筆_note)不同, 這裡改為真正動態比較atk.eff("force")與atk.eff("intel"), 更精確。
      const ehKind = eh.kindByStat === "maxForceIntel" ? (atk.eff("force") >= atk.eff("intel") ? "phys" : "intel") : (eh.kind || "phys");
      // 行為稽核修復(批M): eh.k —— extraHits段本身不一定是傷害, 也可以是「隨main段目標重新
      // 結算」的狀態/DOT標記(對稱effects[]既有k欄位語意), 取代hit()傷害派發, 改呼叫
      // applyEffects()套用單一效果(見錦帆軍「潰逃」標記: 過去掛在effects[]僅prep階段套用
      // 一次, dur:2回合後永久消失, 之後不會隨每回合主coef段命中新目標而重新施加; 改移入
      // extraHits並補k欄位後, fireExtraHits每回合fire成功時都會重新呼叫, 標記才能真正跟隨
      // 每回合實際命中目標)。dests沿用上方既有解析(含sameTarget/targetSel/ifTargetHas等
      // 既有過濾, who/n覆寫成"enemy"/1不沿用eh.who原值, 因dests在此已解析完成, 只是把每個
      // 已選定的v精確餵給applyEffects的tgt參數, 對稱主coef段沿用_mainHitTgt的既有機制,
      // 見applyEffects who:"enemy"+hasEN+cnt<=1+tgt有效時直接dests=[tgt]的既有分支)。
      if (eh.k) {
        for (const v of dests) applyEffects(atk, v, { effects: [Object.assign({}, eh, { who: "enemy", n: 1 })], kind: ehKind, nameZh: t.nameZh }, alliesOf(atk), foesOf(atk), { rateChecked: true });
        continue;
      }
      // 批105: eh.stageName(選填, 通用原語, 對稱上方k==="dotBurstNow"分支同名欄位) —— 水淹
      // 七軍第四次施放後的extraHits段顯示「水淹七軍-決戰」, 引擎不硬編戰法名, 只認欄位是否存在。
      if (TRACE && dests.length) lg(`　▸ ${eh.stageName ? `執行【${eh.stageName}】的傷害效果，` : ""}${t.nameZh || "?"}〔額外段${eh.srcSel ? "·出手" + eh.srcSel : ""}${eh.targetSel ? "·" + eh.targetSel : ""}${mainTargetAllyAtk ? "·mainTargetAlly(" + atk.nm + "被迫出手)" : ""}〕${ehKind === "intel" ? "謀略" : "兵刃"}傷害(${Math.round(coef * 100)}%) by ${atk.nm} → ${dests.map(v => v.nm).join("、")}` + (eh._note ? `（${eh._note}）` : ""));
      // 禁近似令-批K: eh.lifesteal(engine_wiring_gaps_misc族) —— 「僅限本extraHits段自身傷害
      // 的回復欄位」, 對稱既有 lifesteal(持有者身上的standing addbonus, 對該單位往後所有
      // 傷害都生效)但顆粒度縮小到只讀這一段的dmg(不透過addbonus通道, 避免誤及本戰法主coef段
      // 等其他傷害來源), 供錦帆軍「若目標已潰逃則造成兵刃攻擊並恢復傷害量的30%兵力」——取代
      // 「30%傷害量回血未建模(保守)」的既有缺口。
      // 批164(禁近似戰役chunk6 pass2, 神火計A1): eh.scaleCompare —— extraHits段對稱主coef段
      // 的 t.scaleCompare(見上方activeFiredFor消費點), 逐目標讀atk vs v的屬性差值代入縮放
      // (神火計「若目標有灼燒狀態則對其造成謀略傷害34%, 並基於雙方智力差額外提高」——此句
      // 智力差縮放只掛在「已灼燒」extraHits分支, 不可誤放主段68%, 故掛eh層級而非t層級)。
      // 未帶eh.scaleCompare的既有全部extraHits資料coef不變(scaleCompareOf無spec回傳1, 但這裡
      // 直接短路跳過整個縮放乘法, 零效能/行為差異)。
      for (const v of dests) {
        const ehCoef = eh.scaleCompare ? coef * scaleCompareOf(atk, v, eh.scaleCompare) : coef;
        const ehDmg = hit(atk, v, ehCoef, ehKind, false, onHit, onDeal, undefined, undefined, !!eh.forcePierce, t.nameZh);
        if (eh.lifesteal && ehDmg > 0 && atk.alive) {
          const before = atk.troop;
          atk.troop = Math.min(START_TROOP, atk.troop + ehDmg * eh.lifesteal);
          if (TRACE && atk.troop - before >= 1) lg(`　▸ ${atk.nm} extraHits倒戈回復 +${Math.round(atk.troop - before)}`);
        }
      }
    }
  }

  const STAT_ZH = { force: "武力", intel: "智力", command: "統率", speed: "速度", all: "全屬性", charm: "魅力" };
  function effDesc(k, e, caster, enemies) {          // 把15原語效果翻成可讀中文(供日誌); caster 供 scale 縮放後實際值顯示; enemies(批121新增, 選填) 供 e.valPerEnemyCmdPassive 等「依敵軍現況計數」原語算真實基值(見下方baseVal)
    const p = v => Number.isFinite(v) ? Math.round(Math.abs(v) * 100) + "%" : "?%";   // 防 undefined/NaN(疊層型效果 val 不在此欄), 顯示層不崩
    const d = e.dur && e.dur < 90 ? `(${e.dur}回合)` : "";
    // 批35 B: k==="block" 顯示用 lockedScaleOf(準備階段鎖定值, 與實際套用時一致), 其餘 k 維持
    // scaleOf 即時值(現階段僅 block 有實測樣本佐證鎖定語意, 見 lockedScaleOf 註解)。
    const scOf = k === "block" ? lockedScaleOf : (c, ee) => scaleOf(c, ee.scale, ee.scaleDiv);
    const sfx = e.scale && caster ? `〔受${STAT_ZH[e.scale] || e.scale}影響, ×${scOf(caster, e).toFixed(2)}〕` : "";
    // 批121修復: baseVal(取代下方直讀e.val) —— 國之楨榦mitig段帶e.valPerEnemyCmdPassive時本身
    // 無e.val(真值=valPerEnemyCmdPassive×countEnemyCmdPassive(enemies), 見applyEffects
    // k==="mitig"分支消費端mv計算式同款公式), 過去本行直接讀e.val(此效果為undefined)→
    // undefined*scOf(...)=NaN→p(NaN)顯示"?%"、且case"mitig"的`val>=0`判斷式對NaN恆為false誤落
    // "易傷+?%"分支(trace戰報實錘: 「SP盧植〔指揮〕國之楨榦 → 易傷+?%」, 本應為「減傷+X%」)。
    // 純顯示層缺陷——applyEffects實際套用路徑的mv計算式(k==="mitig"分支)早已valPerEnemyCmdPassive
    // 優先於e.val正確排序在scale/locked縮放之前, sgz.py斷言#393c/d已驗證實際套用值非NaN、按N
    // 精確比例縮放, 未受污染; 但顯示錯誤仍會誤導user戰報判讀, 故仍需修。未帶
    // valPerEnemyCmdPassive的既有全部效果(e.val正常有值)zero回歸(baseVal===e.val)。
    const baseVal = e.valPerEnemyCmdPassive != null ? e.valPerEnemyCmdPassive * countEnemyCmdPassive(enemies) : e.val;
    // 批67: capValOf(e.capVal) —— TRACE顯示值過去未套用capVal(只有實際套用路徑svVal才clamp),
    // 摧鋒斷刃 capVal:0.5 上線後兩者會不一致(顯示46%但實際套用已被capVal夾到與46%相同不衝突,
    // 但force>330時顯示會超過50%而實際套用被夾在50%), 補上與svVal同款clamp使戰報文字與實際
    // 套用值一致(純顯示層修正, 不影響戰鬥數學本身, 見effects段k=="amp"分支svVal)。
    const val = (e.scale && caster) ? capValOf(Math.max(-SCALE_CLAMP, Math.min(SCALE_CLAMP, baseVal * scOf(caster, e))), e.capVal) : baseVal;
    const mult = (e.scale && caster) ? 1 + ((e.mult ?? 1) - 1) * scOf(caster, e) : e.mult;
    switch (k) {
      case "amp": return (e.who === "enemy" && val > 0 ? `易傷+${p(val)}${d}` : (val >= 0 ? `增傷+${p(val)}${d}` : `減傷${p(val)}${d}`)) + sfx;
      case "mitig": return (val >= 0 ? `減傷+${p(val)}${d}` : `易傷+${p(val)}${d}`) + sfx;
      // 批H: critUp(會心/奇謀機率, 依dmgType分流顯示中文名)/critDmgUp(會心/奇謀傷害幅度加成,
      // 疊在基礎+100%之上), 見 damage() 對稱段落。
      case "critUp": return `${e.dmgType === "intel" ? "奇謀" : "會心"}機率+${p(val)}${d}` + sfx;
      case "critDmgUp": return `${e.dmgType === "intel" ? "奇謀" : "會心"}傷害+${p(val)}${d}` + sfx;
      case "stun": return `震懾·全禁${d || "(1回合)"}`;
      case "silence": return `計窮·禁主動戰法${d || "(1回合)"}`;
      case "disarm": return `繳械·禁普攻${d || "(1回合)"}`;
      case "chaos": return `混亂(敵我不分)${d || "(1回合)"}`;
      case "fear": return `恐懼·傷/控失敗${p(e.failProb ?? 0.2)}${d || "(1回合)"}`;
      case "insight": return `洞察·免疫控制${d || "(1回合)"}`;
      case "gangyi": return `剛毅·機率免疫弱體效果${d || "(1回合)"}`;  // 批140: 舊文案「免疫受到傷害提高施加」是批105殘留(當時只擋易傷), 剛毅重建後涵蓋控制/屬性下降/易傷/降傷/DoT五類且改機率性, 更新描述避免UI誤導
      case "first": return "先攻·優先行動";
      case "ambush": return `遇襲(遲緩)${d || "(1回合)"}`;
      // 批106: e.addOfCasterStat顯示分支 —— 若沿用既有「無e.add時顯示×mult」的else分支,
      // e.mult/e.scale皆未設會使mult退回預設值1, 顯示「全屬性 ×1.00」誤導成看似無效果的
      // no-op(實際上是以caster當下屬性值為基數的flat平移, 非乘法縮放, 見k=="stat"分支
      // e.addOfCasterStat消費端), 故獨立一支明確顯示「移交X%(以施放者屬性為基數)」。
      // 批113(統籌抓到的顯示bug修復): e.stackKey+e.add===true(add型stackKey疊層家族, 批43 A,
      // 虎侯/權僭九鼎等) —— e.add在這族是「選add分支還是mult分支」的路由旗標(布林true, 非
      // 數值本身), 真正單層量級讀e.perStack。過去沒有獨立分支, 落到下面的通用「e.add != null」
      // 分支, 該分支假設e.add本身就是要顯示的數值——`e.add * scaleOf(...)`把true當數值1相乘,
      // 顯示結果變成單純的scale值本身(如「統率 +2.03」), 而非真正的每層增量(perStack×scale,
      // 如「統率 +10.2」), 使用者難以由TRACE判讀實際疊層速率。獨立分支正確讀e.perStack, 並用
      // lockedScaleOf(而非即時scaleOf)保持與k==="stat"&&e.stackKey實際套用分支(見上方消費端)
      // 一致的「準備階段鎖定」語意(否則顯示值會隨戰鬥中屬性浮動, 與實際套用的鎖定值不符,
      // 顯示層與數學層打架)。支援e.stats(批113單擲雙漲新增, 權僭九鼎統率/智力合併單一觸發源
      // 首次使用)——多維度用"/"連接顯示。
      case "stat": {
        if (e.addOfCasterStat != null) return `${STAT_ZH[e.stat] || e.stat} 移交${p(e.addOfCasterStat)}(以施放者屬性為基數)${d}`;
        if (e.stackKey && e.add === true) {
          const perStack = e.perStack ?? 0.03;
          const stFields = e.stats || [e.stat];
          const perLayerScale = (e.scale && caster) ? lockedScaleOf(caster, e) : 1;
          const perLayer = perStack * perLayerScale;
          const sfxLocked = (e.scale && caster) ? `〔受${STAT_ZH[e.scale] || e.scale}影響, ×${perLayerScale.toFixed(2)}〕` : "";
          return `${stFields.map(s => STAT_ZH[s] || s).join("/")} 每層+${perLayer.toFixed(1)}${d}${sfxLocked}`;
        }
        return e.add != null ? `${STAT_ZH[e.stat] || e.stat} +${(e.scale && caster ? e.add * scaleOf(caster, e.scale) : e.add)}${d}${sfx}` : `${STAT_ZH[e.stat] || e.stat} ×${(mult ?? 1).toFixed(2)}${d}${sfx}`;
      }
      case "dot": return `持續傷害${d}`;
      case "extra": return `額外攻擊+${e.val}`;
      case "stack": return "疊加增傷";
      case "decay": return "遞減增傷(開場高)";
      case "swap": return `武智互換${d}`;
      case "pierce": return "無視減傷";
      case "ignoreMitig": return `看破·完全無視受到傷害降低${d}`;  // 批158: val已改為binary旗標(恆為1, 非扣點量), 不再顯示%數(對稱既有k=="pierce"/"insight"等binary狀態的顯示慣例); 機率(rate+rateScale)由通用eRate前置區塊的失敗/成功TRACE行另外顯示, 見damage() mit段二元歸零消費
      case "counter": return "反擊";
      case "redirect": return `代承傷害(分擔${Math.round((e.share ?? 0.3) * 100)}%)`;
      case "settle": return "猛毒·結算傷害";
      case "heal": return "治療";
      case "taunt": return `嘲諷·強制指向施放者${d || "(1回合)"}`;
      case "shield": return `護盾${e.amt ? "+" + Math.round(e.amt) : ""}${e.pct ? "(相當於" + p(e.pct) + "兵力)" : ""}${d}` + sfx;
      case "dodge": return `規避${p(e.prob ?? 0)}${d}`;
      case "block": { const bv = (e.scale && caster) ? Math.max(0, Math.min(1, capValOf((e.val ?? 1.0) * lockedScaleOf(caster, e), e.capVal))) : (e.val ?? 1.0); return `${bv >= 1 ? "抵禦" : `警戒(減傷${p(bv)})`}(${e.times ?? 1}次)` + sfx; }
      case "surehit": return `必中·無視規避${d}`;
      case "healblock": return `禁療·無法被治療${d || "(1回合)"}`;
      case "lifesteal": return `倒戈·造成傷害回復${p(val)}${d}` + sfx;
      case "immune": return `控制免疫〔${(e.types || []).join("、")}〕${d || "(1回合)"}`;
      case "healBoost": return `受治療效果${val >= 0 ? "+" : ""}${p(val)}${d}` + sfx;
      case "healGiven": return `施放治療效果${val >= 0 ? "+" : ""}${p(val)}${d}` + sfx;
      case "dispel": return `驅散〔${e.what === "buffs" ? "增益" : "減益"}〕`;
      case "fakeReport": return `偽報·被動指揮戰法失效${d || "(1回合)"}`;
      // rateup/chargeup 的 scale 用獨立的 rateScaleOf(非上面 amp/mitig/stat 共用的 scaleOf/SCALE),
      // 故不沿用外層算好的 val/sfx, 另外用 rateScaleOf 算實際值(批7; 批46 A: e.scaleDiv 透傳)。
      case "rateup": case "chargeup": {
        const rsfx = e.scale && caster ? `〔受${STAT_ZH[e.scale] || e.scale}影響〕` : "";
        // 批114: e.scaleAtPrep時顯示改用lockedRateScaleOf(u,e,"scale","scaleDiv")(prep鎖定值),
        // 與實際套用端(k=="rateup"/"chargeup"分支rv/cv, 見下方消費點)一致, 對稱既有block顯示
        // 已用lockedScaleOf的慣例(見上方case "block")。未標時零回歸(即時rateScaleOf)。
        const rv = e.scale && caster ? e.val * (e.scaleAtPrep ? lockedRateScaleOf(caster, e, "scale", "scaleDiv") : rateScaleOf(caster, e.scale, e.scaleDiv)) : e.val;
        const label = k === "rateup" ? "主動戰法發動機率" : "突擊發動機率";
        return `${label}+${p(rv)}${d}${rsfx}`;
      }
      // 批125: 6個新原語顯示文案(取代先前完全缺席時落到下方default的raw k名, 見批125診斷
      // trace「▸ lockFocus → 李典」「▸ duel → 呂布、曹仁、于禁」——那是舊fallback落到後方
      // 通用dests描述行, 現行各k分支已有專屬TRACE行提前continue不再經過這裡; 本段補上的是
      // 效果級e.rate(either/extendAllyAppliedDebuff/normalLock皆帶)未命中時, 函式頂端
      // eRate-miss通用trace行仍會呼叫到effDesc(k,...), 需要有意義的文案而非raw k名)。
      case "lockFocus": return `鎖定敵軍單體(對其攻擊${e.ampVsLock ? "+" + p(e.ampVsLock) : ""})${d}`;
      case "duel": return `決鬥(輪流普攻${e.rounds ?? 3}次)`;
      case "armNormalFollow": return `普攻後追擊+${e.stackName || "掠陣"}${e.coef ? "(" + p(e.coef) + ")" : ""}`;
      case "either": return `二選一子效果(${(e.choices || []).length}選1)`;
      case "extendAllyAppliedDebuff": return `延長友軍施加的負面狀態${e.val ?? 1}回合`;
      case "normalLock": return `普攻鎖定敵方主將${e.rate != null ? p(e.rate) : ""}`;
      default: return k;
    }
  }
  // 批43 C: healed(反應式派發, on:"healed") —— 「(自身/我軍/敵軍)受到治療時」事件, 掛在
  // applyEffects() 的 k==="heal" 分支結算完成(hurt.troop 已回補)之後呼叫。與 onHit/dealtDamage/
  // activeFired(定義在 fight() 內部, 閉包用 A/B/alliesOf/foesOf 全局隊伍狀態)不同, applyEffects
  // 本身是模組層級函式(與 fight 同層, 見上方 hit()/applyEffects()/fight() 三者皆為頂層函式),
  // 無法直接看到 fight() 內的 onHit 等閉包 —— 但不需要: heal 效果的 hurt(受治療者)保證來自
  // 呼叫端傳入的 allies 陣列(見 heal 分支 for (const a of allies) 篩選 hurt 的既有邏輯), 故
  // 「hurt 的敵隊」天然就是同一次 applyEffects() 呼叫已持有的 enemies 參數, 不需要額外的
  // alliesOf/foesOf 全域查找。只支援效果級(onHealEffectTacs, 見 Unit 建構式), 不支援戰法級
  // (onHealTacs 陣列已建但本函式未讀取, 現無資料需要「整個戰法都是on:healed反應式」這種粒度,
  // 比照批31 activeFired precedent, 新事件類型不強制一次補齊所有粒度, 見 Unit 建構式該陣列
  // 註解), 也不支援 t.coef/extraHits 主傷害段(現無資料需要「受治療時對敵造成傷害」這種
  // 複合語意, 只有 stat/heal 等非傷害效果段, 故省略 hit() 呼叫路徑, 保持函式精簡)。
  function healedFor(hurt, caster, actual, allies, enemies) {
    if (actual <= 0) return;                        // 未實際回復(傷兵池已空/滿編)不觸發, 對應「受到治療」語意本身要求真的有治療發生
    // 候選持有者分四組, 各自對應wantWho比對值與正確的allies/enemies定向(遞迴呼叫applyEffects
    // 時必須以holder自身視角傳入, 而非一律沿用hurt的視角——ally/otherAlly組holder與hurt同隊,
    // 沿用原allies/enemies; enemy組holder是hurt的敵隊成員, 對它而言allies/enemies方向相反,
    // 需對調傳入, 否則該holder的戰法會把自己隊友誤判成敵人反之亦然):
    const groups = [
      { holders: [hurt], wantWho: undefined, al: allies, en: enemies },              // self: holder===hurt本人(未指定who或"self")
      { holders: allies, wantWho: "ally", al: allies, en: enemies },                 // ally: hurt同隊(含自己)
      { holders: allies.filter(a => a !== hurt), wantWho: "otherAlly", al: allies, en: enemies },  // otherAlly: hurt同隊, 排除自己
      { holders: enemies, wantWho: "enemy", al: enemies, en: allies },               // enemy: hurt的敵隊(對holder而言方向相反)
      // 行為稽核修復(批M): who:"leader" —— 「我軍主將恢復兵力時」精確事件過濾(竊幸乘寵),
      // 對稱既有self/ally/otherAlly/enemy四組。只在hurt(本次被治療者)恰好是其隊伍主將
      // (allies[0])時才納入holders候選(任一隊友皆可能持有此監聽效果); hurt非主將時本組
      // holders為空陣列, 不會有任何效果被結算(等同「非主將恢復兵力時, 此監聽不觸發」)。
      { holders: (hurt === allies[0]) ? allies : [], wantWho: "leader", al: allies, en: enemies },
    ];
    for (const { holders, wantWho, al, en } of groups) {
      for (const holder of holders) {
        if (!holder.alive || !holder.onHealEffectTacs.length) continue;
        if (holder.fakeReportDur) continue;         // 批16: 偽報 —— 抑制反應式觸發, 同 onHit/dealtDamage/activeFired 慣例
        for (const t of holder.onHealEffectTacs) {
          for (const e of t.effects) {
            if (!e.when || e.when.on !== "healed") continue;
            // who:"self"(顯式寫出)與省略who欄位視為同義(對稱onHit/dealtDamage省略即self的既有
            // 慣例, 但healed是全新事件, 不像那些歷史資料已固定只用「省略」寫法——為了資料撰寫
            // 直覺(「自身受到治療時」寫who:"self"更明確易讀), 此處額外正規化"self"→undefined
            // 再比對, 零風險放寬(不影響ally/otherAlly/enemy三組的既有嚴格比對)。
            const eWho = e.when.who === "self" ? undefined : e.when.who;
            if ((eWho || undefined) !== wantWho) continue;
            // 時序徹底一致化批: 改用holder(反應式效果持有者)自己ownRound, 取代全局CUR_R。
            if (!roundOk({ when: e.when }, holder.ownRound)) continue;
            // 批64(離月C8圖文不符覆核): e.maxPerRound —— 對稱批58 counter.maxPerRound, 通用化
            // 為healedFor()也可用的「每回合最多觸發N次」上限(reactFireCount, 計數而非布林)。
            // 過去healedFor()一律用hitFlags(布林, 每回合最多1次)節流, 但離月本文明寫「每回合
            // 最多觸發5次」——實跑engine覆核後確認hitFlags確實把5次上限鎖死成1次(比本文更嚴格,
            // 反向圖文不符, 非誤報)。帶e.maxPerRound的效果改走reactFireCount計數節流; 未帶此
            // 欄位的既有on:"healed"效果(權僭九鼎等)沿用hitFlags(向後相容, 零回歸)。
            if (e.maxPerRound != null) { if ((holder.reactFireCount.get(e) || 0) >= e.maxPerRound) continue; }
            else if (holder.hitFlags.has(e)) continue;   // 同回合每單位每效果最多觸發1次(防無限鏈), 沿用 onHit/dealtDamage 共用的 hitFlags 慣例
            let evRate = e.rate ?? t.rate ?? 1;
            // 批59: e.rateScale —— healedFor()是獨立於applyEffects()通用eRate前置區塊的另一條
            // rate判定路徑(呼叫applyEffects時rateChecked:true, 見下方), 過去完全未消費此欄位,
            // 對稱activeFiredEffectTacs等既有e.rateScale補線寫法(見其註解)。權僭九鼎「機率(受
            // 統率影響)」/離月「機率(受智力影響)」首次使用此通道的屬性縮放。
            // 批113: e.scaleAtPrep —— 「指揮戰法, 觸發機率受X影響」也要「準備階段就定好」的
            // user裁決(權僭九鼎), 改用lockedRateScaleOf(prep階段已由warmPrepScaleLocks預熱鎖定)
            // 取代即時rateScaleOf, 使發動機率不隨戰鬥中holder自身屬性浮動(含自己疊層buff墊高
            // 自己統率的自我餵養)重新計算。未標e.scaleAtPrep的既有效果(離月等)行為不變。
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            // 批164(禁近似戰役chunk6 pass2, 移花接木A1): e.requireActiveWindow —— 只在
            // holder.activeWindowDur>0(母ACTIVE戰法本回合仍在啟動窗內, 見k=="activeWindow"
            // 施放端)時才放行, 取代舊版每次治療事件各自獨立擲evRate(=t.rate)的per-event近似
            // (移花接木「發動機率為50%」是整個戰法一次性啟動機率, 非每次治療事件各自50%)。
            // 帶此旗標的效果完全不吃evRate擲骰(視窗已由母戰法fire成功一次性判定過); 未帶此
            // 旗標的既有全部on:"healed"效果(權僭九鼎等)零回歸, 仍走原evRate擲骰路徑。
            // 批164(禁近似戰役chunk6 pass2, 結盟A1): e.requireAllyLock —— 只在hurt(本次受治療
            // 者)恰好是holder.allyLock(見k=="allyLock"施放端, 「選擇一名異性友軍」鎖定對象)
            // 時才放行, 取代舊版who:"otherAlly"監聽「隊中任一其他人」的過寬近似(結盟「選擇
            // 一名異性友軍」語意上只鎖定那一位, 非全隊廣播)。holder無鎖定對象(allyLock為
            // null, 如隊中無異性友軍)時恆不觸發。
            if (e.requireAllyLock) { if (hurt !== holder.allyLock) continue; }
            if (e.requireActiveWindow) { if (!(holder.activeWindowDur > 0)) continue; }
            else if (rnd() >= evRate) continue;
            if (e.maxPerRound != null) holder.reactFireCount.set(e, (holder.reactFireCount.get(e) || 0) + 1);
            else holder.hitFlags.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】效果（受到治療觸發）發動`);
            statFire(holder, t.nameZh);  // 批107
            applyEffects(holder, hurt, { effects: [e], kind: t.kind || "phys", nameZh: t.nameZh }, al, en, { rateChecked: true, reactive: true, healAmt: actual });
          }
        }
      }
    }
  }
  // 批61新原語: dealtHealFor —— 「自身造成治療效果時」反應式派發(caster-framed,
  // on:"dealtHeal"), 對稱healedFor(receiver-framed, on:"healed")但錨點換成caster(施放這次
  // 治療的施法者)而非hurt(接受治療的人)。義心昭烈「自身造成治療效果時，使其受到的主動戰法
  // 傷害降低7%→14%」——本戰法本身無heal子句(治療來自其他戰法), 「其」判讀為caster自己
  // (「每當我治療了誰, 我自己獲得防禦buff」的自我觸發, 見tactics_parsed.json該戰法_note
  // 詳細語意判讀), 掛who:"self"(省略即self)對應self組(holders:[caster])。
  //
  // 只支援效果級(onDealHealEffectTacs, 見Unit建構式), 不支援戰法級(比照批31 activeFired/
  // 批43 healed precedent「新事件類型不強制一次補齊所有粒度」)。groups沿用healedFor同款
  // self/ally/otherAlly/enemy四組, 但wantWho比對的「同隊」關係換成相對caster而非hurt(如
  // who:"ally"這裡表示「與施放這次治療的人同隊」, 不是「與被治療的人同隊」——雖然多數情況
  // 下两者是同一支隊伍, 但caster/hurt可能分屬不同队伍時語意會分岔, 見dealtDamage同款以src
  // 為錨點的既有設計原則)。tgt參數(applyEffects第2參)沿用hurt(對稱onHit/dealtDamage把
  // 「事件的另一方」當tgt傳入的既有慣例, 供未來who:"eventTarget"精確選標使用)。
  function dealtHealFor(hurt, caster, actual, allies, enemies) {
    if (actual <= 0) return;                        // 未實際回復不觸發, 對應「造成治療」語意本身要求真的有治療發生
    const groups = [
      { holders: [caster], wantWho: undefined, al: allies, en: enemies },              // self: holder===caster本人(未指定who或"self")
      { holders: allies, wantWho: "ally", al: allies, en: enemies },                   // ally: caster同隊(含自己)
      { holders: allies.filter(a => a !== caster), wantWho: "otherAlly", al: allies, en: enemies },  // otherAlly: caster同隊, 排除自己
      { holders: enemies, wantWho: "enemy", al: enemies, en: allies },                 // enemy: caster的敵隊(對holder而言方向相反)
    ];
    for (const { holders, wantWho, al, en } of groups) {
      for (const holder of holders) {
        // 批177: 早退條件補上 onDealHealBs(對稱onDealBs早退guard補線), 否則只帶兵書層級
        // dealtHeal反應式(無戰法層級onDealHealEffectTacs)的持有者(援其必攻)會被提前擋掉,
        // 永遠進不到下方 onDealHealBs 迴圈。
        if (!holder.alive || (!holder.onDealHealEffectTacs.length && !(holder.onDealHealBs && holder.onDealHealBs.length))) continue;
        if (holder.fakeReportDur) continue;         // 批16: 偽報 —— 抑制反應式觸發, 同 onHit/dealtDamage/activeFired 慣例
        for (const t of holder.onDealHealEffectTacs) {
          for (const e of t.effects) {
            if (!e.when || e.when.on !== "dealtHeal") continue;
            const eWho = e.when.who === "self" ? undefined : e.when.who;
            if ((eWho || undefined) !== wantWho) continue;
            // 時序徹底一致化批慣例: 改用holder(反應式效果持有者)自己ownRound, 取代全局CUR_R。
            if (!roundOk({ when: e.when }, holder.ownRound)) continue;
            if (holder.hitFlags.has(e)) continue;   // 同回合每單位每效果最多觸發1次(防無限鏈), 沿用 onHit/dealtDamage 共用的 hitFlags 慣例
            let evRate = e.rate ?? t.rate ?? 1;
            // 批114(指揮戰法增減益prep鎖定全庫掃蕩): dealtHealFor()是獨立於applyEffects()通用
            // eRate前置區塊的另一條rate判定路徑(同healedFor(), 見line~3504), e.scaleAtPrep時
            // 改用lockedRateScaleOf(prep鎖定)取代即時rateScaleOf。以下onHit/onDeal/activeFired/
            // buffed/prepStart等各反應式派發函式的獨立evRate計算段同批比照補線, 不逐一重複説明。
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            if (rnd() >= evRate) continue;
            holder.hitFlags.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】效果（自身造成治療觸發）發動`);
            statFire(holder, t.nameZh);  // 批107
            applyEffects(holder, hurt, { effects: [e], kind: t.kind || "phys", nameZh: t.nameZh }, al, en, { rateChecked: true, reactive: true, healAmt: actual });
          }
        }
        // 兵書批177: onDealHealBs —— 造成治療後（援其必攻等), 對稱onDealBs(dealtDamage方向,
        // 見dealtDamageFor()同名段落)既有兵書級消費端, 首次補上heal(dealtHeal)方向。e.targetSel
        // (若有, 如援其必攻mostDamaged)交由下方applyEffects內建的pickByCriterion解析, 與本次
        // 觸發事件的hurt(哪個受療者觸發本次廣播)無關(每次觸發都獨立重新evaluate ally pool)——
        // tgt仍傳hurt(對稱onDealHealEffectTacs既有慣例, 供未來who:"eventTarget"精確選標使用),
        // 但無targetSel的效果若用了who:"eventTarget"才會真正讀到tgt, 有targetSel的效果(本批
        // 援其必攻)由pickByCriterion決定實際目標, 不受tgt影響。
        if (holder.onDealHealBs && holder.onDealHealBs.length) {
          for (const e of holder.onDealHealBs) {
            const ew = e.when || {};
            const eWho = ew.who === "self" ? undefined : ew.who;
            if ((eWho || undefined) !== wantWho) continue;
            if (!roundOk({ when: ew }, holder.ownRound)) continue;
            if (holder.hitFlags.has(e)) continue;
            let evRate = e.rate ?? 1;
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            if (rnd() >= evRate) continue;
            holder.hitFlags.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm}〔兵書·${e._bsNm || "兵書"}〕（自身造成治療觸發）`);
            applyEffects(holder, hurt, { effects: [e], kind: "phys" }, al, en, { rateChecked: true, reactive: true, healAmt: actual });
          }
        }
      }
    }
  }
  // 批64新原語: buffedFor —— 「(自身/我軍)獲得功能性增益時」receiver-framed反應式派發
  // (on:"buffed"), 對稱healedFor(receiver-framed on:"healed")以gained(剛獲得增益的單位)為
  // 錨點廣播。奉令平虜「友軍獲得功能性增益時有17.5%→35%機率(受統率影響, 自身為主將時基礎值
  // 提升至20%→40%)延長1回合: 此效果每觸發3次, 治療友軍單體(治療率20%→40%, 受已損兵力影響)
  // 且若友軍智力高於武力則獲得5%→10%攻心, 否則獲得5%→10%倒戈, 持續1回合」首次落地——46筆
  // 圖文不符稽核B5判定「實作完成度全庫最低」(effects=[]全空白, 4缺口環環相扣), 本批以下列
  // 對應關係逐缺口補齊: (1)「友軍獲得功能性增益時」=本事件(on:"buffed", 廣播點見applyEffects
  // 各具名增益k分支的buffedFor()呼叫); (2)「延長1回合」=extendFn閉包(呼叫端逐k類型提供
  // 「+1剩餘回合」的具體操作: adds條目entry[2]+=1/具名狀態實例.dur+=1/insight等_ctrl scalar
  // setter+=1——批63 per-instance重構後setter保留undispellable/src恰好使「延長現有」有乾淨
  // 介面, 見_setCtrlDur()「延長現有vs施加新的」註解段的預言落點); (3)「此效果每觸發3次」=
  // holder.buffExtendCount終身計數器(見Unit建構式註解, 舊_todo所稱selfTriggerCount);
  // (4)「若友軍智力高於武力則攻心否則倒戈」=引擎中攻心/倒戈本就是同一個k:"lifesteal"原語
  // (見NAMED_STATUS「攻心」/「倒戈」條目: 兩者engine欄位完全相同, statusName統一"攻心/倒戈"),
  // 兩分支數值又完全相同(5%→10%,持續1回合), 屬性互比只決定顯示名——機械上單一lifesteal效果
  // 即精確表達(非近似!), 不需ifSelfStatCompare分支(該原語批K已存在, 若未來兩分支數值分岔
  // 可隨時掛上)。
  //
  // 消費端語意(僅k:"extendBuff"效果, 其餘k暫不支援本事件, 比照批31 activeFired/批43 healed
  // precedent「新事件類型不強制一次補齊所有粒度」, 未來有資料需要時再走applyEffects generic
  // 路由): 擲骰(e.rate+e.rateLeader+e.rateScale/rateScaleDiv, 對稱applyEffects通用eRate
  // 前置區塊的欄位語意)→命中則extendFn(e.extendBy預設1)延長該增益+計數器+1→累計每滿
  // e.counterEvery次, 對隨機存活我軍1人(「治療友軍單體」無選標準則, 依批F慣例隨機1人; 由
  // 本函式自行pick再以evtTarget傳入, 使onEveryN內heal與lifesteal兩效果以who:"eventTarget"
  // 精確綁定同一人——對稱strike.thenAmp「atomic綁定同一目標」的既有設計動機)套用e.onEveryN
  // 效果陣列。
  //
  // 節流設計(刻意無hitFlags/maxPerRound): 本文無「每回合最多N次」措辭, 且每個buff事件各自
  // 獨立擲骰是原文語意本身(prep階段各戰法開場增益齊發時逐一判定亦屬之); 遞迴安全由
  // opt.noBuffedEvent斷路保證——onEveryN授予的攻心/倒戈本身也是功能性增益, 若任其再廣播
  // buffed事件會形成「增益→事件→每3次→新增益→事件...」自我餵養鏈(收斂級數但深度不定),
  // 統一在onEveryN的applyEffects呼叫傳noBuffedEvent:true, 其內部所有增益k分支的buffedFor()
  // 呼叫直接早退, 鏈長恆為1, 無遞迴(此narrowing僅影響「奉令平虜自己授予的攻心/倒戈不再
  // 觸發自己的延長判定」這一極窄自我參照角落, 已於tactics_parsed.json _note揭露)。
  //
  // uAllies/uEnemies重定向: 呼叫端傳入的allies/enemies是「施放增益的caster」視角, 增益
  // 受益者gained絕大多數與caster同隊(who:self/ally/leader/subs), 但保守起見仍以gained實際
  // 所屬隊伍重定向(對稱healedFor的enemy組「對holder而言方向相反需對調傳入」同款考量)。
  function buffedFor(gained, allies, enemies, buffKind, extendFn, opt) {
    if (opt && opt.noBuffedEvent) return;           // 遞迴斷路(見上方節流設計註解)
    const uAllies = (allies && allies.includes(gained)) ? allies : enemies;
    const uEnemies = uAllies === allies ? enemies : allies;
    if (!uAllies || !uAllies.length) return;
    const groups = [
      { holders: [gained], wantWho: undefined },     // self: holder===gained本人(未指定who或"self")
      { holders: uAllies, wantWho: "ally" },         // ally: gained同隊(含自己), 奉令平虜「友軍」用此組
    ];
    for (const { holders, wantWho } of groups) {
      for (const holder of holders) {
        if (!holder.alive || !holder.onBuffedEffectTacs || !holder.onBuffedEffectTacs.length) continue;
        if (holder.fakeReportDur) continue;         // 批16: 偽報 —— 抑制反應式觸發, 同 onHit/dealtDamage/healed 慣例
        for (const t of holder.onBuffedEffectTacs) {
          for (const e of t.effects) {
            // 批106: 放寬e.k閘門(原只認"extendBuff")——新增"statOnBuff"分支(見下方), 兩者
            // 共用前面when/who/roundOk判定, 內部再各自分派, 避免重複一份判定邏輯。
            if (!e.when || e.when.on !== "buffed" || (e.k !== "extendBuff" && e.k !== "statOnBuff")) continue;
            const eWho = e.when.who === "self" ? undefined : e.when.who;
            if ((eWho || undefined) !== wantWho) continue;
            if (!roundOk({ when: e.when }, holder.ownRound)) continue;
            if (e.k === "statOnBuff") {
              // 批106: 弓腰姬「每有一次功能性增益施加到自身+18武力, 最多疊加5次」——事件驅動
              // (非即時快照計數, 見k=="stat"+e.addPerBuffType/countActiveBuffTypes()舊分支
              // _note棄用理由)。訂閱語意: holder.buffCountArmed(見k=="buffCountArm"註冊端)
              // 為false時, 代表holder自己的弓腰姬prep註冊尚未執行到(prep掃描順序中排在gained
              // 這次增益事件的施放者「之後」), 此次事件不計入(user戰報裁決)。
              if (!holder.buffCountArmed) continue;
              let ev2Rate = e.rate ?? t.rate ?? 1;
              if (e.rateScale) ev2Rate = Math.max(0, Math.min(1, ev2Rate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
              if (rnd() >= ev2Rate) continue;
              holder.pushStatAdd(e.stat || "force", e.add ?? 0, e.dur ?? 99, effectSrcName(t, e) || t.nameZh, undefined, e.maxStack);
              if (TRACE) lg(`【${holder.side}】${holder.nm} 執行來自【${t.nameZh}】的『${t.nameZh}』效果（獲得增益${buffKind}觸發）: +${e.add ?? 0}${STAT_ZH[e.stat || "force"] || ""}`);
              statFire(holder, effectSrcName(t, e) || t.nameZh);  // 批107: 純加成觸發(無dmg/heal), 仍計發動
              continue;
            }
            let evRate = e.rate ?? t.rate ?? 1;
            if (e.rateLeader != null && uAllies[0] === holder) evRate = e.rateLeader;  // 主將時基礎值替代(奉令平虜20%→40%)
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            if (rnd() >= evRate) continue;
            if (extendFn) extendFn(e.extendBy ?? 1);
            if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】效果（友軍獲得增益觸發）發動: 延長 ${gained.nm} 的增益(${buffKind}) ${e.extendBy ?? 1} 回合`);
            statFire(holder, t.nameZh);  // 批107
            const n = (holder.buffExtendCount.get(e) || 0) + 1;
            holder.buffExtendCount.set(e, n);
            if (e.counterEvery && e.onEveryN && n % e.counterEvery === 0) {
              const pool = uAllies.filter(a => a.alive);
              const picked = pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
              if (TRACE && picked) lg(`　▸ ${holder.nm}【${t.nameZh}】累計觸發${n}次, 對 ${picked.nm} 施放追加效果`);
              if (picked) applyEffects(holder, picked, { effects: e.onEveryN, kind: t.kind || "phys", nameZh: t.nameZh }, uAllies, uEnemies, { rateChecked: true, reactive: true, evtTarget: picked, noBuffedEvent: true });
            }
          }
        }
      }
    }
  }
  // 禁近似令-批L: onValues(e) —— 把 e.when.on 正規化成陣列(單一字串包成單元素陣列, 本已是
  // 陣列則原樣回傳, 無 on 回傳空陣列)。對稱既有 e.ifLeaderIs/e.eitherK/e.statOptions「單值
  // 或陣列皆可」慣例, 讓單一效果可同時掛兩個(或以上)反應式事件名共用同一份 stackKey 疊層
  // 計數(見 fireSelfReactive/selfReactEffectTacs), 一身是膽「每次免疫控制狀態後**或**每次
  // 累計受傷達門檻後」需要 dmgThreshold/ctrlImmune 兩個事件共用同一組「最多觸發7次」封頂,
  // 若各自獨立掛兩個效果物件, k==="critUp"+e.stackKey 的疊層計數器以效果物件本身(id(e))為
  // 鍵, 兩個不同物件會各自疊到7層(合計最多14層), 與本文「最多觸發7次」不符。此處只新增
  // on 值可為陣列的正規化, 不改動既有任何只認字串 on 值的既有比對式(如 onHitTacs 等既有
  // prefilter 仍用 === 比對, 不受影響, 因為它們過濾的 on 值集合(attacked/damaged/dealtDamage/
  // activeFired/healed/controlled)目前全庫沒有任何資料把 on 寫成陣列)。
  function onValues(e) {
    const on = e && e.when && e.when.on;
    if (on == null) return [];
    return Array.isArray(on) ? on : [on];
  }
  // 禁近似令-批L: bumpDmgAccum(u, amt) —— 累計u自身因傷害(含代承/反擊/dot/延遲結算等一切
  // 途徑)實際扣減的兵力量, 偵測本次增量是否使累計值跨越新的「最大兵力7%」門檻(可能一次跨越
  // 多格, 如單次巨量傷害), 回傳新跨越的格數(0=未跨越)。呼叫端(hit()/tick()/settleHuchen()/
  // fight()主迴圈settle結算)在各自「這個單位的troop因傷害而減少」的既有分支旁, 與this.wounded
  // 更新並列呼叫, 涵蓋範圍與wounded完全對稱(凡wounded有算的傷害來源, dmgAccum同步計入), 確保
  // 「自身累計受...傷害」是「這個單位自己實際承受的傷害總量」的忠實累加, 不遺漏任何結算路徑。
  function bumpDmgAccum(u, amt) {
    if (!u || !u.alive || !(amt > 0)) return 0;
    const thr = START_TROOP * 0.07;
    const before = u.dmgAccum || 0;
    u.dmgAccum = before + amt;
    return Math.floor(u.dmgAccum / thr) - Math.floor(before / thr);
  }
  // 禁近似令-批L: fireSelfReactive(u, onName, times) —— on:"dmgThreshold"/on:"ctrlImmune"
  // 專用的自身反應式派發(純自身視角, 不做跨隊broadcast——現無資料需要"ally"/"enemy"監聽這兩個
  // 新事件, 若未來有需要可仿fireControlled/onHitFor補上broadcastHolders廣播, 現維持最小可用
  // 形狀)。times: 本次事件應觸發幾次獨立判定(dmgThreshold單次巨量傷害可能一次跨越多格門檻,
  // 每格各自獨立擲骰; ctrlImmune恆為1)。每次呼叫用「合成單效果戰法」重新呼叫applyEffects,
  // 沿用其既有e.rate/e.rateLeader擲骰+k==="critUp"+e.stackKey疊層consumption, 不另造一套
  // 機率/疊層邏輯。
  function fireSelfReactive(u, onName, times) {
    if (!u || !u.alive || !(times > 0) || !u.selfReactEffectTacs || !u.selfReactEffectTacs.length) return;
    const allies = (_FIGHT_CTX.alliesOf && _FIGHT_CTX.alliesOf(u)) || [u];
    const foes = (_FIGHT_CTX.foesOf && _FIGHT_CTX.foesOf(u)) || [];
    for (let i = 0; i < times; i++) {
      for (const t of u.selfReactEffectTacs) {
        for (const e of t.effects) {
          if (!onValues(e).includes(onName)) continue;
          // 時序徹底一致化批: 改用u(自身反應式持有者)自己ownRound, 取代全局CUR_R。
          if (!roundOk({ when: e.when }, u.ownRound)) continue;
          applyEffects(u, null, { effects: [e], kind: t.kind || "phys", nameZh: t.nameZh }, allies, foes, { reactive: true });
        }
      }
    }
  }
  // 禁近似令-批L: resolveMaxStack(caster, e, allies) —— 對稱既有coefLeader/rateLeader(基礎值
  // +主將時改用替代值)家族, 但套用維度是maxStack(疊層上限本身, 一個「封頂」整數, 不像coef/
  // rate是可累加的數值, 無法用base+topup相加手法表達「條件式提高上限」), 改用「符合條件則
  // 整個替換成另一個上限值」的覆寫式讀取。先登死士「可疊加4次;若麴義統領,則可疊加5次」——
  // e.maxStackIfLeaderIs:{who:"麴義"或陣列(OR), max:5} 於施放者(caster)恰為隊伍主將
  // (allies[0]===caster)且武將名匹配時, 用max覆蓋e.maxStack(4)。未帶e.maxStackIfLeaderIs
  // 或條件不成立時原樣回傳e.maxStack(向後相容既有全部stealStat/rateup資料)。
  function resolveMaxStack(caster, e, allies) {
    let ms = e.maxStack;
    if (e.maxStackIfLeaderIs && !caster.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
      const names = Array.isArray(e.maxStackIfLeaderIs.who) ? e.maxStackIfLeaderIs.who : [e.maxStackIfLeaderIs.who];
      if (allies && allies[0] === caster && caster.g && names.includes(caster.g.name)) ms = e.maxStackIfLeaderIs.max;
    }
    return ms;
  }
  // 批52h: 控制施加事件(機鑑先識反彈) —— onlySlower=速度慢於持有者的友軍才有
  function fireControlled(victim, kind, dur, allies, enemies) {
    if (!victim || !victim.alive || !["stun", "silence", "disarm", "chaos"].includes(kind)) return;
    let team, foes;
    if (allies && allies.includes(victim)) { team = allies; foes = enemies; }
    else if (enemies && enemies.includes(victim)) { team = enemies; foes = allies; }
    else return;
    for (const holder of team) {
      if (!holder.alive || !holder.onCtrlEffectTacs || !holder.onCtrlEffectTacs.length) continue;
      if (holder.fakeReportDur) continue;
      for (const t of holder.onCtrlEffectTacs) {
        for (const e of t.effects) {
          if (!e.when || e.when.on !== "controlled") continue;
          const who = e.when.who;
          if (who === "self" && holder !== victim) continue;
          if (who === "enemy") continue;
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk({ when: e.when }, holder.ownRound)) continue;
          if (e.ifLeaderIs) {
            const names = Array.isArray(e.ifLeaderIs) ? e.ifLeaderIs : [e.ifLeaderIs];
            if (!(team[0] === holder && holder.g && names.includes(holder.g.name)) || holder.leaderStatusRevoked) continue;  // 批171: 潛龍陣沒收分支
          } else if (e.ifLeader && (!(team[0] === holder) || holder.leaderStatusRevoked)) continue;  // 批171: 潛龍陣沒收分支
          if (e.onlySlower && victim.eff("speed") >= holder.eff("speed")) continue;
          const flag = "ctrlReflect:" + (e._id || "") + ":" + (victim.nm || "");
          // use object identity via hitFlags Set with composite key object
          const flagKey = { k: "ctrlReflect", e, v: victim };
          // hitFlags is Set of mixed keys; use string key
          const fstr = "ctrlReflect|" + t.nameZh + "|" + victim.nm + "|" + kind;
          if (holder.hitFlags.has(fstr)) continue;
          if (rnd() >= (e.rate ?? 1)) continue;
          holder.hitFlags.add(fstr);
          const dests = pickTargets(foes, e.n || 1);
          if (!dests.length) continue;
          if (TRACE) lg(`【${holder.side}】${holder.nm}【${t.nameZh}】控制反彈 ${kind} → ${dests[0].nm}`);
          applyEffects(holder, dests[0], {
            effects: [{ k: kind, who: "enemy", n: 1, dur }],
            nameZh: t.nameZh, kind: t.kind || "intel",
          }, team, foes, { rateChecked: true, noCtrlReflect: true });
        }
      }
    }
  }
  // 狀態疊加精修批(追加規則6, user權威規則 control_status_rule_20260712): 控制類「不動作」
  // 狀態(繳械 disarm/計窮 silence/震懾 stun/混亂 chaos) = 唯一 + 「同等或更強擋新」——既有
  // 偽報(fakeReport, 見 k==="fakeReport" 分支)「身上已存在同等或更強的偽報效果→不覆蓋」
  // 規則的推廣, 以 dur(持續回合數)近似「強度」: 目標已有該控制且現有dur>=新施加的dur時,
  // 新施加**完全失效**(不覆蓋/不疊加/不延長, 也不重新觸發 fireControlled 反彈廣播——過去
  // u.stun = Math.max(u.stun, e.dur) 這類寫法雖然「數值」上等同(max()本身已隱含「較大者
  // 存活」), 但仍會無條件重新呼叫 fireControlled() 廣播「被施加控制」事件, 即使這次施加
  // 因較弱而被實質擋下, 語意上不應視為「有效施加」而重新觸發反彈鏈); 新的更強(dur嚴格
  // 大於現有值)才真正覆蓋+廣播。與 fakeReport 同用嚴格大於(>, 非>=)判準,「同等」視為
  // 「不夠強, 應擋下」(對稱fakeReport `if (newDur > u.fakeReportDur)`)。
  // **不包含**: 監統震軍機變「繳械狀態增加1回合」式的「延長既有持續時間」語意本身(區分
  // 「延長現有」vs「施加新的」)——applyControlDur() 這個函式仍只表達後者(單純比較新舊dur取
  // 較強)。無雙CO批1新增的 extendDur 原語(見下方 resolveDur())走不同路線: 不改動本函式的
  // 「同等或更強擋新」比較邏輯本身, 而是在「算出這次要套用的dur數值」這一步(呼叫
  // applyControlDur/pushStatAdd 之前)插入一次機率骰: 命中則把 dur 疊加一段隨機延長量, 再拿
  // 這個「已延長」的最終值去跟目標身上的舊值比較——語意上等同「這次施加的效果, 有機率是被
  // 加強過的版本」, 而非「找到目標身上既有的那份效果, 原地延長它」。武聖之子首次使用。
  //
  // 追加規則(coordinator訊息, 2026-07-12): 先攻(first)/遇襲(ambush)/洞察(insight)/嘲諷
  // (taunt, 見k==="taunt"分支另有tauntBy/tauntDur雙欄位客製寫法, 不直接呼叫本函式)/虛弱
  // 比照同套規則, 由pending轉正為unique_strongest, 一併沿用本函式(ctype傳入"first"/
  // "ambush"/"insight"等非四大控制類型時, fireControlled() 內部既有的
  // `!["stun","silence","disarm","chaos"].includes(kind)` 守門會直接no-op, 不會誤廣播,
  // 故可安全重用同一份「同等或更強比較」邏輯)。
  //
  // 批63(控制狀態per-instance結構重構)追加: target._ctrl[field] 現為per-instance結構
  // {dur,undispellable,src}(見class Unit尾端get/set accessor群組大段註解), 本函式是這7個
  // 欄位(stun/silence/disarm/chaos/ambush/first/insight, taunt另有自己的客製鏡像邏輯見
  // k==="taunt"分支)共用的「新實例覆蓋」upsert入口——gate通過後改呼叫_writeCtrlInstance()
  // 直接寫入全新instance(取代setter的preserve語意, 因為這是一次全新的施加, 不是既有實例在
  // 倒數計時)。新增可選參數(對稱dot k==="dot"分支既有rollAutoUndispel(caster)接線慣例,
  // 見該函式註解): caster——功不唐捐「自身施加的負面狀態機率不可驅散」的施法者, gate通過後
  // 才會rollAutoUndispel(caster)(短路: caster為null/undefined或未持有autoUndispelChance時
  // 該函式不消耗rnd(), 對既有全部呼叫端zero regression)。first/insight呼叫端刻意留caster
  // 未傳(undefined)——這兩個是buff而非「自身施加的負面狀態」, 功不唐捐語意上不應套用(見
  // k==="insight"/k==="first"呼叫端註解)。udStatic——對稱dot的e.undispellable靜態旗標,
  // 與caster的動態roll以||合併(任一命中即undispellable=true)。src——來源顯示名
  // (effectSrcName(t,e)), 供未來戰報「執行來自X的狀態」/「已處於X狀態」使用(現況尚無消費端
  // 讀取, 純粹bookkeeping, 對稱反擊/攻心倒戈/休整既有srcName欄位「供未來戰報」的同款不阻塞
  // 先行落地慣例, 見effectSrcName()註解)。
  // 回傳 true=已套用(dur嚴格提升), false=被同等或更強的既有狀態擋下(無任何變化, 未消費
  // caster的autoUndispelChance判定、未寫入新src, 對稱「被擋下不觸發fireControlled」語意的
  // 延伸)。
  function _writeCtrlInstance(target, field, dur, ud, src) {
    // 批63: 控制狀態「全新實例覆蓋」共用寫入, 供applyControlDur()與k==="taunt"分支共用
    // (taunt不走applyControlDur(), 見其註解)——直接寫入全新{dur,undispellable,src}, 略過
    // setter的preserve語意(那是給「既有實例只是duration在倒數/純量賦值」場景用的, 這裡是
    // 「一次全新施加, 應該有全新來源/驅散旗標, 完全取代舊實例」)。
    target._ctrl[field] = { dur, undispellable: !!ud, src: src ?? null };
  }
  function applyControlDur(target, field, dur, ctype, allies, enemies, noCtrlReflect, caster, udStatic, src) {
    if (dur <= target[field]) return false;
    const ud = !!udStatic || rollAutoUndispel(caster);
    _writeCtrlInstance(target, field, dur, ud, src);
    if (!noCtrlReflect) fireControlled(target, ctype, dur, allies, enemies);
    return true;
  }
  // 無雙CO批5新原語: shieldCtrlImmune —— 護盾存在期間, 機率完全免疫被施加控制狀態(伏盾反攻
  // 「護盾存在期間受到控制狀態時有80%(受統率影響)的機率免疫」)。接線: 沿用既有insight(全免)/
  // isImmuneTo(單項免疫)同一組「控制施加前置檢查」(stun/silence/disarm/chaos/ambush, 皆走
  // applyControlDur()這個「唯一+同等或更強擋新」upsert入口), 新增第三道防線, 判定順序
  // insight→isImmuneTo→shieldCtrlImmune(任一命中即免疫, 短路求值; 未持有護盾/護盾無
  // ctrlImmune設定時直接回傳false不消耗rnd(), 對既有戰法self-check的rnd()呼叫序列零回歸)。
  // 刻意不擴及taunt(嘲諷)——engine既有規則明文「insight 不擋嘲諷」(見CTRL_K定義處註解), 若讓
  // 這個機率式護盾免疫反而擋得比全免的洞察更廣, 會與既有免疫層級(insight⊇isImmuneTo)矛盾,
  // 保守不擴權限。虛弱(weaken)則無獨立k分支/離散施加事件可接(NAMED_STATUS「虛弱」條目:
  // 由amp/stat累加emergent判定addbonus("amp")<=-1, 非離散施加事件, 見該處註解), 現有引擎
  // 架構下無法安全掛勾, 誠實不做(此二者取捨已記錄於co_wushuang.json伏盾反攻_note)。
  function rollShieldCtrlImmune(u) {
    const ci = (u.shield && u.shield.amt > 0) ? u.shield.ctrlImmune : null;
    if (!ci) return false;
    const p = Math.max(0, Math.min(1, (ci.prob ?? 0) * (ci.scale ? scaleOf(u, ci.scale, ci.scaleDiv) : 1)));
    return rnd() < p;
  }
  // 批61新原語: rollNextCtrlImmune —— 以逸待勞「下次受到控制狀態時25%→40%機率(受智力影響)
  // 免疫」的per-instance一次性機率控制免疫。與rollShieldCtrlImmune(護盾存續期間可反覆判定,
  // 不消耗)不同: u.ctrlImmuneChance是「下一次控制施加嘗試」專用的一次性pending旗標——本函式
  // 一旦被呼叫(代表「這次確實有一個控制狀態正嘗試施加到u身上」這個事件發生了), 不論隨後擲骰
  // 是否命中免疫, 都立即消耗歸null(語意解讀: 本文「下次受到控制狀態時X%機率免疫」的「下次」
  // 指「下一次控制施加嘗試」這個事件本身, 而非「下一次成功免疫」——事件發生即算數, 見
  // 以逸待勞_note揭露此解讀)。未設定時直接回傳false且不消耗rnd(), 對既有戰法zero regression。
  function rollNextCtrlImmune(u) {
    const nc = u.ctrlImmuneChance;
    if (!nc) return false;
    u.ctrlImmuneChance = null;  // 下次=僅消耗這一次控制施加嘗試, 無論命中與否(見上方註解)
    const p = Math.max(0, Math.min(1, (nc.prob ?? 0) * (nc.scale ? scaleOf(u, nc.scale, nc.scaleDiv) : 1)));
    return rnd() < p;
  }
  // 批61: rollCtrlImmuneGate —— 統一「控制施加前置檢查」第三道防線的組合閘門, 取代5個施加點
  // (stun/silence/disarm/chaos/ambush)原本各自單獨呼叫rollShieldCtrlImmune()。刻意不用
  // `rollShieldCtrlImmune(u) || rollNextCtrlImmune(u)`短路寫法直接內嵌在呼叫點——兩個判定源
  // 彼此獨立(不同戰法各自的機制), 短路求值會讓「護盾判定已命中免疫」時跳過
  // rollNextCtrlImmune()的呼叫, 使一次性pending旗標「本次不消耗、留到下次控制施加才判定」,
  // 與「下一次控制施加嘗試即消耗」的設計意圖不符。本函式改用兩個獨立陳述式確保兩者永遠都會
  // 被求值(各自的消耗/擲骰副作用皆保證發生), 最後才取OR判斷是否免疫。
  function rollCtrlImmuneGate(u) {
    const shieldImmune = rollShieldCtrlImmune(u);
    const nextImmune = rollNextCtrlImmune(u);
    return shieldImmune || nextImmune;
  }
  // 批61新原語: rollAutoUndispel —— 功不唐捐「戰鬥第2回合起，自身施加的負面狀態有35%→70%
  // 機率(受智力影響)不可被驅散」。與資料撰寫時的靜態e.undispellable(作者決定某效果永遠
  // undispellable)不同, 本函式是runtime依caster當下是否持有autoUndispelChance動態擲骰,
  // 每次呼叫(=每次真的有一個負面狀態正被施加)各自獨立判定。
  //
  // 範圍(批61落地時僅接線k==="dot"; 批63(控制狀態per-instance結構重構, user裁決「控制族也要
  // 重構,全建令照做」)擴大接線stun/silence/disarm/chaos/ambush/taunt共6個控制族欄位, 見
  // applyControlDur()/k==="taunt"分支呼叫端)——技術理由回顧: dot當時已有現成per-instance
  // undispellable儲存欄位(dots[2]布林), 是「負面狀態」中最乾淨可對應的家族; stun/silence/
  // disarm/chaos/ambush/first/insight/tauntDur等控制類欄位當時是裸duration數值(u.stun=3
  // 之類), dispelUnit()對它們無條件歸零, 完全沒有per-instance旗標儲存空間——批63已將這8個
  // 欄位(對稱805afb3狀態疊加精修批「唯一+同等或更強擋新」六類清單全部成員, 虛弱除外——它走
  // amp/adds既有機制, 非裸標量, 見sgz.py NAMED_STATUS["虛弱"]note)從純數字改造成
  // {dur,undispellable,src}結構(見class Unit尾端get/set accessor群組+applyControlDur()新增
  // 註解段落), dispelUnit()/collectDebuffTokens()亦已改為逐欄位檢查undispellable(見
  // ctrlNotUD())。本函式接線範圍現況: stun/silence/disarm/chaos/ambush(經applyControlDur()
  // 的udStatic/caster參數)/taunt(經k==="taunt"分支自己的鏡像邏輯)共6個「自身施加的負面
  // 狀態」欄位會roll本函式; first/insight(buff, 非負面狀態)刻意不傳caster給
  // applyControlDur(), 使本函式短路回傳false(見兩者呼叫端註解)。amp/mitig/statAdds數值型
  // debuff仍未接線——「是否為debuff」需視效果簽章(正負號/who目標)逐k類型判斷(如k==="amp"
  // 分支本身依who==="enemy"&&v>0時會轉譯成負mitig, 同一段程式碼有多重簽章分岔), 統一在
  // 一處(udFlags計算點)注入會需要逐分支複製「是否為debuff」的判斷式, 誤判風險高(這類數值型
  // buff/debuff在本引擎慣例上也較少被稱為「狀態」, 多是「傷害提升/降低」的直接敘述), 維持
  // 批61揭露的範圍限定, 非本批範圍。
  function rollAutoUndispel(caster) {
    const c = caster && caster.autoUndispelChance;
    if (!c) return false;
    const p = Math.max(0, Math.min(1, (c.prob ?? 0) * (c.scale ? scaleOf(caster, c.scale, c.scaleDiv) : 1)));
    return rnd() < p;
  }
  // 英雄命世/柳沁: 恐懼失敗率 —— 本文「造成傷害或施加控制時，有20%機率失敗…若處於叛逃或潰逃
  // 狀態，則基礎機率提升至40%」。潰逃/叛逃以具名 DoT 狀態名判定(與 engine 既有 dots[3] 慣例)。
  function hasFleeOrDefect(u) {
    if (!u || !u.dots) return false;
    return u.dots.some(d => d[3] === "潰逃" || d[3] === "叛逃");
  }
  function fearFailChance(u) {
    if (!u || !(u.fearDur > 0)) return 0;
    if (hasFleeOrDefect(u)) return u.fearFailFlee ?? 0.4;
    return u.fearFailBase ?? 0.2;
  }
  /** 持有恐懼者嘗試「施加控制」時的失敗判定(與造成傷害各自獨立擲骰) */
  function fearBlocksControl(caster) {
    if (!caster || !(caster.fearDur > 0)) return false;
    const p = fearFailChance(caster);
    if (rnd() < p) {
      if (TRACE) lg(`　▸ ${caster.nm} 因恐懼，施加控制失敗（${Math.round(p * 100)}%）`);
      return true;
    }
    return false;
  }
  // 批140(user 2026-07-29實錘+日版wiki SP法正頁逐字覆核「剛毅状態では17.5%→35%(知力に影響
  // される)の確率で弱体効果を無効化する」): gangyiBlocks —— 剛毅統一弱體施加查核閘門。持有
  // 剛毅(u.gangyi>0)期間, 每次有弱體效果要施加到該單位時呼叫本函式一次(只消耗一次rnd()),
  // 以u.gangyiBlockRate(k==="gangyi"施加瞬間已用施放者法正當下intel縮放鎖定的機率, 見
  // Unit建構子this.gangyiBlockRate欄位註解)機率無效化該次施加。取代批105舊有「who==="enemy"
  // 時100%無條件擋下」的過窄+必定實作(見tactics_parsed.json虛實奇謀effects[2]._note詳細
  // 判讀)。呼叫端(見下方k==="amp"/"mitig"/"stat"/"dot"/"stun"/"silence"/"disarm"/"chaos"/
  // "ambush"/"taunt"/"fear"施加點, 涵蓋清單見tactics_parsed.json同一則_note(a)-(e)五類)一律
  // 只在who==="enemy"(=u是caster的對手, 這次施加來自敵方施放者)時才呼叫, 我方自身增益/已在
  // 場的既有弱體不受影響(gangyiBlocks()只攔截「新施加」這一個時間點, 不掃描/驅散既有狀態)。
  function gangyiBlocks(u) {
    if (!u || !(u.gangyi > 0)) return false;
    const p = u.gangyiBlockRate || 0;
    return p > 0 && rnd() < p;
  }
  /** 剛毅阻擋時的統一TRACE訊息(user批105戰報用語「[XX]由於『剛毅』的效果,『YY』對其無效」)。 */
  function gangyiBlockMsg(u, label) {
    return `　▸ ${u.nm} 由於【剛毅】的效果，「${label}」對其無效`;
  }
  // 無雙CO批1新原語: extendDur(機率延長持續回合) —— e.extendDur:{prob,min,max,scale,scaleDiv,
  // leaderOverride} 效果級可選欄位。resolveDur() 統一算出「這次要套用的最終dur」: 以機率prob
  // (可受scale縮放, 同amp/mitig/stat既有svVal「已滿級的基礎值×scaleOf(caster,scale)」慣例,
  // 非rateScaleOf——extendDur/recast皆非「主動戰法發動率」語意, 與rateup/chargeup專屬的
  // rateScaleOf曲線不是同一族, 見resolveDur/maybeRecast共用此慣例)擲骰, 命中則對基礎dur額外
  // 疊加randInt(min,max)(含端點)回合。呼叫端(disarm/stat等套dur處)改用本函式取代直接讀e.dur。
  //
  // leaderOverride(選填, {names,dur,prob,min,max,scale,scaleDiv}): 隊伍主將(allies[0], 不論
  // 是否恰為caster本人)的武將名匹配names(字串或陣列, OR語意)時, 整個改用leaderOverride自己
  // 的dur(取代e.dur當基礎值)與prob/min/max/scale/scaleDiv(取代e.extendDur自身同名欄位)。
  // 刻意判斷「隊伍主將的身份」而非「caster自身的身份」——武聖之子(CO關平的自帶戰法, caster
  // 恆為CO關平本人)原文「主將為關羽時」講的是「若這支隊伍的主將(可能是與caster不同的另一位
  // 武將)恰為關羽」, 與既有ifLeaderIs「caster自己須同時是主將且是該武將」的語意方向不同
  // (ifLeaderIs是「持有此效果的人=該武將且=主將」, 這裡是「這支隊伍的主將=該武將, 不要求
  // caster本人就是主將」——CO關平自己不可能「是關羽」, 若沿用ifLeaderIs的caster-is-leader
  // 判斷式此條件將恆假, 故不可直接重用該判斷式, 只借用其「武將名比對」精神另立新判斷)。
  //
  // 亦刻意不採用「額外掛一段效果(不論是ifLeaderIs或本判斷式), 兩段效果並存」的丹陽兵
  // precedent寫法——因本欄位常掛在targetSel(如武聖之子的maxCommand)之下, 若拆成兩個獨立
  // effects各自重新targetSel選標, 第一段套用後目標的即時屬性(u.eff())已改變(如統率已被
  // 扣減), 第二段可能選到不同的人, 造成「一個效果變成兩個人各挨一次」的目標漂移(與原文
  // 「單一目標」語意不符)。nested在同一個effect、只做一次targetSel解析之下可完全避免此
  // 問題, 見co_wushuang.json武聖之子_note詳細揭露。武聖之子(關羽為主將時2~4回合 vs 一般
  // 90%機率1~3回合)首次使用。
  function resolveDur(e, caster, allies) {
    if (!e.extendDur) return e.dur;  // 未帶extendDur時100%保留原始e.dur(含undefined皆原樣
    // 透傳), 零行為改變——使本函式可安全套用在disarm/stat既有全部呼叫點, 不影響全庫其餘
    // 數千筆從未使用extendDur的既有效果(呼叫端過去讀e.dur/e.dur??1的既有寫法, 結果逐位元
    // 相同, 見下方呼叫端)。
    let baseDur = e.dur ?? 1;
    let ed = e.extendDur;
    if (ed.leaderOverride && !(caster && caster.leaderStatusRevoked)) {  // 批171: 潛龍陣沒收分支
      const lo = ed.leaderOverride;
      const names = Array.isArray(lo.names) ? lo.names : [lo.names];
      const leader = allies && allies[0];
      if (leader && leader.g && names.includes(leader.g.name)) {
        if (lo.dur != null) baseDur = lo.dur;
        ed = lo;
      }
    }
    const prob = ed.scale ? Math.max(0, Math.min(1, (ed.prob ?? 1) * scaleOf(caster, ed.scale, ed.scaleDiv))) : (ed.prob ?? 1);
    if (rnd() < prob) {
      const lo2 = ed.min ?? 0, hi2 = ed.max ?? lo2;
      baseDur += lo2 + Math.floor(rnd() * (hi2 - lo2 + 1));
    }
    return baseDur;
  }
  // 時序一致化(2026-07 批次) A.3: opt.ownTurn(可選) —— 對稱 opt.healOnly, 但用於
  // everyRound(逐回合重擲) 效果的「該持有者自己行動輪」cadence 通道(見 fight() 主迴圈新增
  // applyOwnTurnEffects() 呼叫端), 取代舊「applyPassives({healOnly:true}) 全局回合頂端」
  // 通道對 everyRound 非heal效果的處理。opt.healOnly=true 呼叫路徑自本批起收斂為「只處理
  // k==="heal"」(嚴格heal-only, 見下方頂端閘門), everyRound 非heal效果專屬 opt.ownTurn=true
  // 通道(兩者互斥, 見下方 everyRound 分支 roundBasis 判斷)。
  function applyEffects(caster, tgt, t, allies, enemies, opt) {
    opt = opt || {};
    const src = t.nameZh || null;                     // 效果來源標籤: 戰法名(兵書/裝備/緣分無 nameZh → null, 不去重)
    // 批103: 施放者歸因(user裁決: 董卓被偽報後「他帶的指揮技能跟被動技能施加額外武力或倒戈
    // 等都會失效」)——批102(d)節誠實記錄的跨單位歸因缺口全建: command/passive戰法造成的
    // 存量buff(amp/mitig/stat/rateup/lifesteal等)掛載「施放者(caster)參照+來源型別
    // (tacType)」, 供讀取端 suppressed() 在施放者本人(不論持有者是自己或隊友)當下偽報中時
    // 暫停套用(暫停非移除, 偽報過期自動恢復)。active(主動)/charge(突擊)來源不受影響(user
    // 裁決明文限定只禁指揮/被動, 見批102當鋒摧決本文「偽報(禁用被動戰法及指揮戰法)」)。
    // opt.tacType(可選) —— 供內部遞迴呼叫(onMaxStacks/globalEffects子效果、以及
    // applyOwnTurnEffects channel-5 的e.when泛化通道)顯式透傳「原始母戰法的type」: 這些
    // 呼叫端合成匿名 t wrapper({effects:[...]}) 不帶 .type 欄位, 若不透傳會在遞迴layer遺失
    // 歸因(見各呼叫點新增的 tacType 參數)。未傳(絕大多數呼叫, 直接以真實戰法物件呼叫)時
    // 直接讀 t.type。
    const tacType = opt.tacType !== undefined ? opt.tacType : t.type;
    const attrFlags = (tacType === "command" || tacType === "passive") ? { srcCaster: caster, srcTacType: tacType } : null;
    // 批H: opt.onlyKinds(可選, 陣列) —— 限定本次只處理 k 在此清單內的效果段, 其餘一律跳過。
    // 唯一用途: active型戰法在主coef攻擊之前, 先套用施放者自身的 critUp/critDmgUp 會心buff
    // (只傳 onlyKinds:["critUp","critDmgUp"]), 讓「提高自身X%會心機率...隨後造成攻擊」這類
    // 戰法(百步穿楊/左右開弓)的主AoE本身也能吃到真會心擲骰(取代舊有把會心EV折入coef本身的
    // 近似)。因pushAdd以src(戰法名+dmgType尾碼)去重, 主coef段結束後的常規applyEffects呼叫會
    // 以同一src刷新覆蓋(非疊加)本效果, 故pre-coef先套一次+post-coef再刷新一次不會會心率翻倍。
    for (const e of (t.effects || [])) {
      // 禁近似令-批K: e.eitherK(dynamic_coef_from_counter族/target_rank_branch鄰居) —— 陣列,
      // 本次觸發隨機擇一k值頂替e.k本身(溯江搖櫓「使隨機敵軍單體進入計窮或震懾狀態」——本文
      // 明確是兩個控制狀態擇一觸發, 而非固定套用其中一種), 取代舊有「簡化為固定stun, 未表達
      // 計窮或震懾的擇一語意」近似。每次觸發各自重新擲骰(非prep鎖定, 反應式觸發本身就該每次
      // 獨立判定選中哪一種)。
      const k = e.eitherK ? e.eitherK[Math.floor(rnd() * e.eitherK.length)] : e.k;
      if (opt.onlyKinds && !opt.onlyKinds.includes(k)) continue;  // 批H: 限定只處理指定k(pre-coef會心套用, 見上方註解)
      // 行為稽核修復(批M): opt.onlyAlwaysOn —— 母戰法帶t.when(反應式閘門)時, prep階段仍需
      // 套用「與反應式子句並列的無條件常駐子句」(e.alwaysOn:true, 如剛烈不屈「統率+38」),
      // 此旗標限定只放行這些效果, 其餘(含反應式本體)一律跳過(改由onHit等既有反應式路徑
      // 處理, 不受影響, 見applyPassives()呼叫端)。
      if (opt.onlyAlwaysOn && !e.alwaysOn) continue;
      // 批77: opt.onlyViaMainFire —— 對稱onlyKinds/onlyAlwaysOn, 限定本次只處理帶
      // e.viaMainFire:true的效果段(見k==="heal"分支e.viaMainFire頂層docstring/
      // fireTacticExec()新增呼叫點), 其餘一律跳過。唯一用途: command/passive型戰法主coef段
      // fire成功後, 補套「本應與coef共用同一次擲骰」的效果(眾志成城heal), 不重複套用其餘
      // (若有)未標記viaMainFire的效果——本戰法effects[]目前僅此一段, 但保留過濾以防未來
      // 同戰法混掛非viaMainFire效果時被誤套。
      if (opt.onlyViaMainFire && !e.viaMainFire) continue;
      // 批125(R9補實作, 對稱sgz.py同批段落): e.perHit + e.hitIndex —— 對稱onlyKinds/
      // onlyAlwaysOn/onlyViaMainFire, 限定「hitsRepeat+effectsPerHit」逐hit套用時, 只有
      // hitIndex恰好等於本次呼叫opt.onlyHitIndex的效果才生效(震駭四境「第1擊後易傷/第2擊
      // 後計窮」——過去兩效果皆帶e.n:1但無hitIndex區分, 每次hitsRepeat迴圈呼叫都會把兩效果
      // 一併套用, 造成兩次hitsRepeat各自重複套用兩個debuff, 高估成2次amp+2次silence)。未帶
      // e.perHit的效果不受影響(opt.onlyHitIndex未傳入呼叫端時亦不影響任何既有戰法, 見
      // fireTacticExec()新增的onlyHitIndex呼叫點)。
      if (e.perHit && e.hitIndex != null && opt.onlyHitIndex !== e.hitIndex) continue;
      // 批35 B: block 的「準備階段鎖定」scale 值優先算定, 放在所有 continue 閘門(healOnly/
      // skipWhenEffects/when.on/rate/ifLeader/everyRound...)之前 —— 必須確保 prep 呼叫
      // (fight() 開場的 applyPassives({prep:true, skipWhenEffects:true}))第一次掃描到
      // 帶 e.when(如機鑑先識 everyRound 段的 when:{until:3})的 block 效果時就把鎖算好,
      // 否則若鎖定邏輯放在 skipWhenEffects/everyRound 等後面的閘門之後, 帶 e.when 的
      // everyRound block 效果會在 prep 呼叫被 skipWhenEffects 閘門提前 continue 掉,
      // 導致 lockedScaleOf 從未在 prep 階段被呼叫過、鎖定值錯誤地延後到未來真正命中
      // 的那一回合才用當時(可能已變動)的即時智力算定, 违反「準備階段鎖定」語意本身。
      // 批119工單C(批118診斷產物3(a)節: block鎖定時機不一致): 本行是批35B遺留的「prep掃描
      // 進行中就提前鎖」機制, 早於批113/114的warmPrepScaleLocks(u)(prep掃描「完全結束後」
      // 才統一鎖定全部scaleAtPrep效果, 見其定義處docstring)——兩者鎖定的並非同一個時間點:
      // 若某單位的block效果在較早的cat/較早的陣列位置被處理, 而同一輪prep內稍後另一單位的
      // 效果本應調整前者的屬性, 本行的早鎖值會漏接這個調整, 其餘52筆scaleAtPrep效果(不經
      // 本行, 只由warmPrepScaleLocks鎖定)不會漏接。補e.scaleAtPrep閘門: 帶scaleAtPrep:true
      // 的block效果(現行全庫僅機鑑先識×2筆)不再由本行提前鎖, 改完全交給warmPrepScaleLocks
      // (u.tactics全掃, 於fight()主迴圈prep「完全結束後」執行, 不受本函式skipWhenEffects
      // 等continue閘門影響, 天然涵蓋原本要靠本行搶在skipWhenEffects之前鎖定的when.until
      // 場景, 見該函式)對齊到與其餘52筆完全相同的統一時機。未帶scaleAtPrep(或顯式false)
      // 的block效果(現行全庫僅以逸待勞×3筆, type:"active", 批113/114的scaleAtPrep範圍
      // 本不涵蓋非command型戰法, warmPrepScaleLocks(u)本身也只掃u.tactics內type==="command"
      // 者, 見其頂端閘門, 完全不會鎖到這3筆)——本行維持原行為(仍需要提前鎖, 否則這3筆將永遠
      // 不會被任何機制鎖定), 零回歸。
      if (k === "block" && e.scale && !e.scaleAtPrep) lockedScaleOf(caster, e);
      // 時序一致化(2026-07 批次) A.3: opt.healOnly 自本批起收斂為嚴格「指揮/被動逐回合只跑
      // 治療」語意(不再放行everyRound, 對稱opt.ownTurn文件註解)——everyRound非heal效果改由
      // 下面 opt.ownTurn 閘門專屬處理(該持有者自己行動輪cadence, 而非全局回合)。
      if (opt.healOnly && k !== "heal") continue;
      // 時序徹底一致化批: ownTurn/broadcastOnly 依 e.broadcast 旗標互斥分流 —— 帶broadcast的
      // everyRound效果(相一全局round-start, 如高櫓連營)只在broadcastOnly===true通道放行; 其餘
      // (絕大多數)everyRound效果(相二逐單位own_round)只在ownTurn===true通道放行。
      if (opt.ownTurn && !(e.everyRound && !e.broadcast)) continue;
      if (opt.broadcastOnly && !(e.everyRound && e.broadcast)) continue;
      // 批136工單B: opt.onlyRecheck —— 圍師必闕「戰鬥第2回合自己施加的叛逃, 當回合就要讓
      // 「敵軍≥2人有潰逃/叛逃」的everyRound壓制閘門吃到」(user 2026-07-29裁決原文「就是每
      // 回合會檢查一次敵人叛逃或潰逃狀態 有就上壓制 包含第二回合自己上的叛逃」)。channel(1)
      // (everyRound, opt.ownTurn, 見applyOwnTurnEffects)在channel(5)(e.when泛化, 本回合dot
      // 真正落地處)之前執行, 若某everyRound效果的閘門依賴「本戰法自己這回合稍後才會施加」的
      // 狀態(圍師必闕R2的everyRound壓制 vs 同一戰法R2才觸發的叛逃dot), channel(1)那次評估
      // 會漏接。補這個opt-in(e.recheckAfterWhen, 效果級旗標)第二次重擲通道(applyOwnTurnEffects
      // 新增channel, 見其定義處), 在channel(5)之後、同一回合內對「帶此旗標的everyRound效果」
      // 重新跑一次判定+套用(pushAdd同kind+同src refresh, 冪等, 非疊加)。未帶
      // e.recheckAfterWhen的既有全部everyRound效果不受影響(opt.onlyRecheck只由新增channel
      // 傳入, 既有channel(1)呼叫點未傳此opt, 零回歸; rate<1的機率效果不會被這條新通道多擲
      // 一次, 因為它們沒有這個旗標, 從未進入這個通道)。
      if (opt.onlyRecheck && !e.recheckAfterWhen) continue;
      // 批18: e.when 泛化(非 heal 種類) —— heal 早已支援效果級 when(見下方 k==="heal" 分支的
      // opt.healOnly 閘門), 但其餘效果種類(amp/settle/stat/…)過去若帶 e.when 而母戰法無 t.when,
      // 會在 prep 階段(opt.skipWhenEffects=true 時, 見 fight() 呼叫端)被無聲當成「無 when 的常駐
      // 效果」立即套用, 忽略 e.when 指定的回合窗口(如 密計誅逆的 settle when:{rounds:[6]}/
      // 工神的 amp when:{from:4}, 見 _todo 揭露)。此處在 prep 呼叫時跳過這些效果, 改由 fight()
      // 回合迴圈的通用 e.when 掃描(仿 delayedEq 慣例)在視窗開啟時才套用, 見下方呼叫端。
      if (opt.skipWhenEffects && k !== "heal" && e.when && !t.when) continue;
      // 批23: e.when.on(反應式, 受擊當下觸發) 效果只應在 onHit() 事件點結算(opt.reactive=true
      // 的合成單效果呼叫), 不應在準備階段/主動主迴圈擲骰(fire=rnd()<t0.rate)/charge突擊等
      // 一般路徑被無條件套用。過去(草船借箭0分bug之一)heal 的 e.when.on 只被 heal 分支自己
      // 內部的 opt.healOnly 閘門過濾(見下方 k==="heal"), 但一般 active 主動戰法擲骰命中時
      // 呼叫 applyEffects() 完全不經過 opt.healOnly, 導致帶 e.when.on 的 heal 效果被當成
      // 「無 when 的常駐效果」在戰法觸發當下立即無條件治療一次, 與 onHit 反應式觸發疊加,
      // 造成雙重結算。此處統一擋下: 非 opt.reactive 呼叫時, 任何 k 只要帶 e.when.on 就跳過
      // (改由 onHit() 事件點才會結算, 見 onHitEffectTacs/onHitEq/onHitBs 呼叫端)。
      if (!opt.reactive && e.when && e.when.on) continue;
      // 批23 A4: 效果級 e.rate 折算一致性 —— 過去只有 onHit(反應式)/delayedEq(裝備回合窗)
      // 兩條路徑會讀 e.rate(見呼叫端各自的 evRate = e.rate ?? t.rate ?? 1 判定), 其餘路徑
      // (prep/active主動/charge突擊/when視窗一次性套用)完全忽略 e.rate, 造成同一戰法內
      // 「有的效果段折機率、有的沒折」(如草船借箭80%/魚鱗陣heal段25%/援救50%)。修法: 在
      // 這裡統一補上判定(套用時 rnd()<e.rate, 比EV折算更接近真實方差, 見批23 A4 brief)。
      // opt.rateChecked: 呼叫端(onHit/delayedEq 的合成單效果呼叫)已自行讀取並擲骰過同一個
      // e.rate, 傳此旗標避免在這裡對同一效果重複擲骰(機率會被平方, 造成低估)。
      // 批52续: e.rateLeader / rateSub —— 主將/副將時用不同觸發率
      let eRate = e.rate;
      if (e.rateLeader != null && isLeaderCtx(caster, allies)) eRate = e.rateLeader;  // 批163: 潛龍陣treatAsLeaderForEffects放行(見isLeaderCtx定義)
      if (e.rateSub != null && allies && allies[0] !== caster) eRate = e.rateSub;
      // 禁近似令-批K: rateFactionBonus(faction_count_scale族) —— 依隊伍陣營構成人數線性加成
      // 觸發率(南蠻渠魁/象兵「部隊每多一名蠻族武將額外提高X%機率」)。額外加成=per×max(0,
      // 隊伍中該陣營人數-1)(「每多一名」=超過持有者自己以外的同陣營人數), 見countAllyFaction()。
      if (e.rateFactionBonus && eRate != null) {
        const cnt = countAllyFaction(allies, e.rateFactionBonus.faction);
        eRate = Math.max(0, Math.min(1, eRate + (e.rateFactionBonus.per || 0) * Math.max(0, cnt - 1)));
      }
      // 批170(種族標籤引擎接線, 南蠻渠魁A建): rateTagBonus —— 對稱上方rateFactionBonus, 用
      // countAllyTag(細分類標籤)取代countAllyFaction(粗粒度陣營"群", 過去無法排除同陣營非
      // 蠻族武將的過寬近似, 見effects[0]._note舊揭露「(1)」項)。「部隊每多1名蠻族武將額外
      // 提高15%」= per×max(0, 蠻族人數-1)。
      if (e.rateTagBonus && eRate != null) {
        const cnt = countAllyTag(allies, e.rateTagBonus.tag);
        eRate = Math.max(0, Math.min(1, eRate + (e.rateTagBonus.per || 0) * Math.max(0, cnt - 1)));
      }
      // 禁近似令-批K: rateBonusPerBuffType(rate_self_dynamic族) —— 依自身當下持有的功能性
      // 增益「種類數」動態加成觸發率(臥薪嘗膽「依自身連擊/洞察/先攻/必中/破陣的狀態數,每多
      // 一種提高5%→10%機率」), 取代e.rate只能是靜態擲骰值的既有限制, 見countActiveBuffTypes()。
      if (e.rateBonusPerBuffType && eRate != null) {
        const cnt = countActiveBuffTypes(caster, e.rateBonusPerBuffType.types || []);
        eRate = Math.max(0, Math.min(1, eRate + (e.rateBonusPerBuffType.per || 0) * cnt));
      }
      // 無雙CO批2新原語: e.rateScale / e.rateScaleDiv —— 效果級「觸發機率本身受屬性影響」
      // 縮放, 對稱既有頂層 t.rateScale/t.scaleDiv(command/passive/active「每回合以資料rate
      // 擲骰」既有機制, 見fight()主迴圈, 太平道法已實際使用), 但這裡是 effects[] 陣列內單一
      // 效果自己的 e.rate(非戰法整體頂層rate)。過去 effects[] 層級只有 e.scale(供amp/mitig/
      // stat/rateup等「數值本身」縮放, 用途各異的既有欄位, 語意早已被occupied)可縮放「值」,
      // 沒有對應機制縮放「這個效果本身觸發與否的機率」——鬼神之女(CO呂玲綺)「每回合行動時,
      // 有48%機率(受武力影響)執行以下效果」的反之分支(stat/counter/rateup三效果皆掛
      // everyRound+e.rate, 需要「機率受武力影響」而非「數值受武力影響」)首次需要此欄位, 與
      // e.scale同層級但語意/消費端完全獨立(不衝突, 同一效果可同時有e.scale縮放值+e.rateScale
      // 縮放機率, 各自作用於不同東西)。用 rateScaleOf(獨立於SCALE_G的另一條曲線, 見其定義處),
      // 對稱「rateup/chargeup的scale」一貫使用rateScaleOf而非scaleOf的既有原則(觸發率/發動率
      // 類縮放曲線家族, 非數值/傷害類縮放曲線家族)。夾clamp在[0,1](機率語意, 避免疊加後失真)。
      // 批59: e.rateScaleBase(選填) —— 對稱rateScaleOf新增的第4參數(見其定義處), 雁行陣
      // 「(統率+570)/570」需要base:0(而非預設100)才能精確表達, 傳入時該效果零回歸(其餘
      // 效果不傳此欄位, base沿用預設100, 行為完全不變)。
      // 批114: e.scaleAtPrep時改用lockedRateScaleOf(caster,e)(prep鎖定, 預設欄位rateScale/
      // rateScaleDiv/rateScaleBase皆已透傳, 見其批114擴充參數), 取代即時rateScaleOf——
      // 本前置區塊為prep/active/charge/everyRound/broadcast共用的通用eRate計算, 覆蓋面最廣。
      // 未標e.scaleAtPrep的既有效果零回歸。
      if (e.rateScale && eRate != null) eRate = Math.max(0, Math.min(1, eRate * (e.scaleAtPrep ? lockedRateScaleOf(caster, e) : rateScaleOf(caster, e.rateScale, e.rateScaleDiv, e.rateScaleBase))));
      // 批52g: ratePerTarget/rateStatusBonus —— 逐目標擲骰, 跳過全局一次 rate
      const perTgtRate = !!(e.ratePerTarget || e.rateStatusBonus);
      // 每回合自參照時序修正批: e.everyRound 效果本身在下方(批30分支)有自己專屬的 evRate 擲骰
      // (見「if (e.everyRound && k !== "heal")」分支), 該分支與此處共用同一份 e.rate(經
      // rateLeader/rateSub/rateFactionBonus/rateBonusPerBuffType 調整後的 eRate) —— 過去此處
      // 不排除 everyRound 效果, 導致 ownTurn/healOnly/broadcastOnly 呼叫時對同一效果的同一個
      // rate 擲兩次骰(此處一次+批30分支一次), 機率被平方(如0.32→0.1024, 較原文嚴重低估),
      // 正是本函式上方註解「避免在這裡對同一效果重複擲骰,機率會被平方,造成低估」原本要防的事,
      // 但當時只顧到 onHit/delayedEq 呼叫端(靠 opt.rateChecked 旗標排除), 遺漏了 everyRound
      // 分支這個「內部也會自己擲一次」的第二個重複來源(對稱 sgz.py 同名修正)。修法: 比照
      // opt.rateChecked 的既有排除慣例, 對 e.everyRound 效果直接跳過此處擲骰, 把「擲骰」這件事
      // 完全交給批30分支自己處理(該分支的 evRate 已改讀這裡算好的 eRate, 見其定義處), 使每個
      // everyRound 效果全函式只擲一次骰(而非零次或兩次)。
      // 批149(重啟檢查戰役chunk5, 挫銳preDmgHook雙重擲骰真bug修復): k==="preDmgHook"排除 ——
      // preDmgHook效果的e.rate語意是「掛鉤本身消費時(damage()內probVoid/doubleTrigger等
      // hookKind分支)的機率參數」(見下方k==="preDmgHook"註冊分支, e.rate原樣複製進h.rate),
      // 不是「這個效果段本身要不要註冊掛鉤」的機率——挫銳「造成傷害時32.5%→65%機率無法造成
      // 傷害」是每次攻擊獨立per-hit判定(damage()內h.rate擲骰), 掛鉤註冊(u.preDmgHooks.push)
      // 本身應無條件發生(COMMAND型戰法, t.rate=1恆定生效)。過去此處通用eRate閘門未排除
      // preDmgHook, 使同一個e.rate:0.65欄位被消費兩次: (1)此處決定「要不要註冊掛鉤」(65%機率
      // 才註冊, 35%機率整場從未掛上, 對稱sgz.py實測驗證約50%機率結果為hooks=[]的雙重擲骰
      // bug); (2)damage()內probVoid分支h.rate再擲一次「這一下要不要被攔截」。複合機率使
      // 「至少一次攻擊被攔截」的真實效果遠低於本文的「每次攻擊獨立65%機率」, 且35%機率整場
      // 完全零效果(而非本文的「至少偶爾會擋下」)。對稱既有k==="capture"排除precedent(capture
      // 的rate已在k分支內部處理, 不吃此處的rate失敗閘門), 補k!=="preDmgHook"使掛鉤註冊
      // 100%無條件發生, e.rate完整保留給damage()內per-hit判定消費, 不再重複擲骰。
      if (!opt.rateChecked && !perTgtRate && !e.everyRound && k !== "preDmgHook" && eRate != null && rnd() >= eRate) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔${Math.round(eRate * 100)}%機率〕未觸發`); continue; }
      // 批52g: ifCasterNames —— 施放者武將名須在名單(太平道法黃巾主將含 SP)
      if (e.ifCasterNames) {
        const cn = Array.isArray(e.ifCasterNames) ? e.ifCasterNames : [e.ifCasterNames];
        if (!(caster.g && cn.includes(caster.g.name))) continue;
      }
      // 批170(種族標籤引擎接線): e.ifCasterTag —— 效果級「施放者須持有指定種族標籤(tags,
      // 如"蠻"/"黃"/"仙")」條件閘門, 對稱既有e.ifCasterNames(具名白名單), 但改比對批169新
      // 落地的g.tags細分類(取代generals.json faction=="群"這種混雜蠻族/黃巾/其餘無歸屬武將
      // 的過寬近似, 見countAllyTag docstring同根因說明)。接受單一字串或陣列(OR語意, 對稱
      // ifCasterNames)。太平道法「自身為黃巾軍主將時」首次使用(取代批52g ifCasterNames白名單)。
      if (e.ifCasterTag && !hasAnyTag(caster, e.ifCasterTag)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限${Array.isArray(e.ifCasterTag) ? e.ifCasterTag.join("/") : e.ifCasterTag}族〕${caster.nm}非該標籤, 未觸發`); continue; }
      // 批170: e.ifLeaderTag —— 效果級「隊伍主將(allies[0])須持有指定種族標籤」條件閘門,
      // 對稱既有e.ifLeaderIs(比對主將"武將名"), 這裡改比對主將"種族標籤"。象兵「若統領為
      // 蠻族」首次使用(統領=allies[0], 與caster是否為主將本身無關——象兵持有者未必是主將)。
      if (e.ifLeaderTag && !hasAnyTag(allies && allies[0], e.ifLeaderTag)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限主將持${Array.isArray(e.ifLeaderTag) ? e.ifLeaderTag.join("/") : e.ifLeaderTag}標籤〕未觸發`); continue; }
      // 批26: e.ifLeader —— 效果級「施放者須為隊伍主將(index 0)」條件閘門。原文常見「自身為
      // 主將時，額外XX」措辭(南蠻渠魁/江東小霸王/酒池肉林等), 過去無對應原語, 該效果段只能
      // 被迫「無條件對所有施放者套用」(高估非主將情形)或完全不建模。allies[0] 是隊伍主將慣例
      // (同 who==="leader" 分支既有假設), 只在 caster 就是 allies[0] 時才放行本效果段。
      if (e.ifLeader && !isLeaderCtx(caster, allies)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限主將〕${caster.nm}非主將, 未觸發`); continue; }  // 批163: 潛龍陣treatAsLeaderForEffects放行
      // 批52: e.ifSub —— 施放者須為副將; e.ifGender —— Male/Female
      if (e.ifSub && (!allies || allies[0] === caster)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限副將〕${caster.nm}為主將, 未觸發`); continue; }
      if (e.ifGender) {
        const gmap = { "男": "Male", "女": "Female", male: "Male", female: "Female", Male: "Male", Female: "Female" };
        const want = gmap[e.ifGender] || e.ifGender;
        const got = gmap[(caster.g && caster.g.gender) || ""] || ((caster.g && caster.g.gender) || "");
        if (got !== want) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限${want}〕未觸發`); continue; }
      }
      // 批44 A: e.ifLeaderIs —— 效果級「隊伍主將(allies[0])的武將名須匹配指定值」條件閘門,
      // 對稱既有 e.ifLeader(布林, 只判斷「是否為主將」)。原文常見TROOP兵種戰法「若XX統領,
      // 數值提升/額外效果」措辭(白毦兵/丹陽兵/先登死士/藤甲兵/西涼鐵騎/白馬義從等8筆家族,
      // 見 engine_limitations.md), 過去只有「是否為主將」(ifLeader)與「chargeup專屬曹純
      // 力²硬編碼」(leaderBonus)兩種機制, 皆無法表達「主將須為特定武將(可代入任意人選)」這種
      // 通用條件。判斷式與 ifLeader 相同(allies[0]===caster), 額外比對 allies[0].g.name===
      // e.ifLeaderIs(指定武將的中文名, 與 tactics_parsed.json _todo 內文一致, 如"陳到")。也接受
      // 陣列(如虎衛軍「若典韋或許褚統領」, OR 語意: 名字在陣列內任一即符合)。與 ifLeader 是不同
      // 的判斷(ifLeaderIs 蘊含 ifLeader, 但額外要求身份匹配), 兩者不會同時出現在同一效果上,
      // 若同時存在則兩個條件皆需滿足(允許但無實際資料使用此組合)。
      if (e.ifLeaderIs) { const names = Array.isArray(e.ifLeaderIs) ? e.ifLeaderIs : [e.ifLeaderIs]; if (!(allies && allies[0] === caster && caster.g && names.includes(caster.g.name)) || caster.leaderStatusRevoked) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限${names.join("/")}統領〕${caster.nm}非${names.join("/")}或非主將, 未觸發`); continue; } }  // 批171: 潛龍陣沒收分支
      // 批78: e.ifLeaderAptIs —— 效果級「隊伍主將(allies[0])對其當前兵種的適性字母」絕對值
      // 條件閘門, 對稱既有 e.ifLeaderIs(比對主將"武將名"), 這裡改比對主將"兵種適性等級"(虛實
      // 奇謀「若我軍主將當前兵種適應性為A, 則使其...；若為S則使其...」——與施放者(caster)本身
      // 是否為主將無關, 純粹查詢隊伍主將這個位置當下的適性字母, 借用既有 u.g.apt[u.ttype]
      // 欄位(對稱 aptPct()/maxApt targetSel 既有讀法, 見 bestTroop() 同一張 APT_RANK 表)。
      // 接受單一字母或陣列(OR語意, 對稱 ifLeaderIs 陣列慣例)。與 who:"leader" 是不同軸: who
      // 決定「效果套用給誰」, 這裡決定「效果是否成立」, 兩者常搭配使用(虛實奇謀 who:"leader"+
      // ifLeaderAptIs 同掛一效果)但各自獨立, 即使 who 不是 leader 理論上仍可用本欄位查詢隊伍
      // 主將的適性狀態(如「若我軍主將適性為S, 則使全隊XX」這類跨目標條件, 目前無此類資料但
      // 架構上不排除)。主將不存在/已陣亡/無適性資料時 apt 為 null, 一律視為不符合。
      if (e.ifLeaderAptIs) {
        const aptWant = Array.isArray(e.ifLeaderAptIs) ? e.ifLeaderAptIs : [e.ifLeaderAptIs];
        const ld = allies && allies[0];
        const aptGot = (ld && ld.alive && ld.g) ? (ld.g.apt || {})[ld.ttype] : null;
        if (!(aptGot && aptWant.includes(aptGot)) || caster.leaderStatusRevoked) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限主將適性${aptWant.join("/")}〕主將適性為${aptGot || "?"}, 未觸發`); continue; }  // 批171: 潛龍陣沒收分支
      }
      // 無雙CO批2新原語: e.ifSelfAllyRank / e.ifSelfAllyRankNot —— 見 selfAllyRankOk() 頂層
      // 定義處詳細docstring。caster自身條件(非per-target過濾), 故與ifLeaderIs同層級, 放在
      // dests解析之前, 不成立則整個效果段跳過。鬼神之女(CO呂玲綺)「若自身武力高於其他友軍」
      // (正) / 「反之」(負, ifSelfAllyRankNot)、純潔之花(CO小喬)「若自身兵種適性為我方最低」
      // (正, stat:"apt", rank:"min") 首次落地。
      if (e.ifSelfAllyRank && !selfAllyRankOk(caster, allies, e.ifSelfAllyRank)) continue;
      if (e.ifSelfAllyRankNot && selfAllyRankOk(caster, allies, e.ifSelfAllyRankNot)) continue;
      // 英雄命世: e.ifAllyMaxCommandControlled —— 我軍統率最高須處於控制(stun/silence/disarm/chaos), 陳翊AOE
      if (e.ifAllyMaxCommandControlled) {
        const mc = pickByCriterion(allies, "maxCommand");
        if (!mc || !(mc.stun > 0 || mc.silence > 0 || mc.disarm > 0 || mc.chaos > 0)) continue;
      }
      // 批43 B: e.ifStackMaxed —— 效果級「施放者自身的 k==="stack" 疊層(見 u.stack, 批26既有
      // 「每次發動/普攻+1層增傷」原語)已疊滿(caster.stack.n>=caster.stack.max)」條件閘門。
      // 原文族「疊加N次後, 使我軍全體減傷X%, 持續2回合」(如長驅直入「疊加5次後...降低16%...
      // 持續2回合」)過去只能在 prep 一次性套用 mitig(整場恆定, 與「疊滿才生效」的後半場窗口
      // 完全錯位, 見批43 B前的既有_approx近似)。搭配 e.everyRound(逐回合重新判定, 見下方)
      // 即可精確表達「每回合檢查一次, 疊滿才觸發, 未疊滿則本回合不生效」, 使 mitig 真正延後到
      // caster.stack.n 首次達到 max 的那個回合才開始生效(而非prep就套用整場)。與 k==="stack"
      // 本身(掛在 caster/holder 身上累計自身層數, 不像 exploitLayers 是掛在受害目標身上的
      // 疊層機制)是不同的計數器, 兩者不衝突——ifStackMaxed 只是讀取既有 stack.n/stack.max
      // 狀態做條件判斷, 不修改/不新增計數邏輯本身, 成本低(對比批42 exploitLayers/批43 A
      // add型疊層需要新增整套計數/封頂/onMaxStacks原語, 本欄位只是既有stack狀態的讀取閘門)。
      if (e.ifStackMaxed && !(caster.stack && caster.stack.n >= caster.stack.max)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限疊層已滿〕${caster.nm}尚未疊滿(${caster.stack ? caster.stack.n : 0}/${caster.stack ? caster.stack.max : "?"}), 未觸發`); continue; }
      // 禁近似令-批K: e.ifCasterStackAtLeast(數值) —— 對稱既有 e.ifStackMaxed(僅認「已疊滿」
      // 這個特例), 這裡是通用門檻「caster.stack.n 是否達到指定層數」(水淹七軍「第三次及之後
      // 施放」= stack.n>=2 才觸發settle式即時結算/「第四次施放後」= stack.n>=3 才觸發
      // extraHits, hit_count_stage_trigger族——stack.n 本身已由 stackPer:"cast" 於每次成功
      // 發動時遞增, 只是過去無「讀取層數作為另一段效果觸發條件」的原語)。
      if (e.ifCasterStackAtLeast != null && !(caster.stack && caster.stack.n >= e.ifCasterStackAtLeast)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限疊層達${e.ifCasterStackAtLeast}〕${caster.nm}僅${caster.stack ? caster.stack.n : 0}層, 未觸發`); continue; }
      // 批145(重啟檢查戰役chunk1): e.ifStackIdAtLeast({id,n}) —— 對稱既有e.ifCasterStackAtLeast,
      // 但讀的是k=="stat"/"amp"/"mitig"+e.stackKey家族寫入的具名疊層計數器(caster.ampLayersById
      // [id], 批K既有e.stackId消費端, 見上方k=="stat"+stackKey分支)而非caster.stack.n(k=="stack"
      // 那套獨立計數器)。一身是膽2026-06-03官方機制改版「自身為主將時,觸發滿7次後,每回合可
      // 執行以下之一...」需要「另一個效果(k=="either"的每回合選擇動作)是否放行」讀取「戰鬥屬性
      // 提升」那組stackKey疊層是否已達7層——ifCasterStackAtLeast讀的是k=="stack"族(stackPer
      // 驅動的單一全域計數器), 與exploitLayers/ampLayersById(批42/43per-target/per-caster具名
      // 疊層族)是完全不同的兩套儲存, 過去無橋接兩者的條件閘門。caster.ampLayersById缺席(從未
      // 疊過層)時視為0層, 不觸發(safe-false, 對稱ifCasterStackAtLeast同款「未達標視為false」)。
      if (e.ifStackIdAtLeast != null) {
        const _sidLv = (caster.ampLayersById && caster.ampLayersById[e.ifStackIdAtLeast.id]) || 0;
        if (_sidLv < e.ifStackIdAtLeast.n) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限具名疊層${e.ifStackIdAtLeast.id}達${e.ifStackIdAtLeast.n}〕${caster.nm}僅${_sidLv}層, 未觸發`); continue; }
      }
      // 禁近似令-批K: e.ifEnemyTroop(兵種字串, "騎"/"盾"/"弓"/"槍"/"器") —— 兵種由「隊伍」
      // 決定(非個別武將), enemies[0].ttype 即代表整支敵隊的兵種, 只在敵隊兵種恰好符合指定
      // 值時本效果才生效(左右開弓「如果目標為騎兵則額外造成潰逃狀態」, engine_wiring_gaps_misc
      // 族「依隊伍兵種類型」分支, 過去引擎完全無法區分兵種, 只能對全體目標近似套用)。
      if (e.ifEnemyTroop && !(enemies && enemies.length && enemies[0].ttype === e.ifEnemyTroop)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限敵隊為${e.ifEnemyTroop}兵〕敵隊為${enemies && enemies[0] ? enemies[0].ttype : "?"}, 未觸發`); continue; }
      // 無雙CO批3新原語: e.ifNoEnemyHasStatus —— caster視角「敵軍全體」聚合條件閘門(與既有
      // e.ifTargetHas「已選定的單一目標是否有該狀態」不同層級: 那是對「這個目標」查詢, 這裡是
      // 「整個敵方陣營裡, 有沒有任何一個存活的人」查詢), 只在敵軍全體皆不持有指定具名狀態時
      // 才放行本效果段(targetHas 對陣列引數天然支援OR語意, 見其定義)。坐釣鯨鰲(CO朱然)
      // 「每回合若沒有敵軍處於灼燒狀態, 則獲得1次抵禦」首次落地。
      if (e.ifNoEnemyHasStatus && enemies && enemies.some(x => x.alive && targetHas(x, e.ifNoEnemyHasStatus))) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限敵軍皆無${e.ifNoEnemyHasStatus}〕敵軍已有人持有此狀態, 未觸發`); continue; }
      // 禁近似令-批K: e.once(通用版) —— 對稱既有 everyRound/onHit 等個別路徑各自的 e.once
      // 檢查(見 onHitFor 等), 這裡補上「不論從哪條路徑呼叫都成立」的通用一次性消耗閘門, 用
      // caster.whenFired(不隨回合重置的持久化去重狀態)以效果物件本身為鍵。淵然難測「首回合
      // 觸發時, 若...否則...」的兩個互斥分支各自只應觸發一次(不論母戰法是走反應式戰法級或
      // 效果級路徑)。
      if (e.once && caster.whenFired.has(e)) { continue; }
      if (e.once) caster.whenFired.add(e);
      // 禁近似令-批K: e.ifArmed(once_consumable族, k:"armConsume"/"strike"配對) —— 「消耗態
      // 狀態機」通用旗標門檻: 只有 caster.armedConsume.active 為真才放行(見k==="strike"消費端
      // 與k==="armConsume"施放端)。十二奇策「並使其下次發動主動戰法後,對敵軍單體造成謀略
      // 攻擊」——armConsume(who:self, 十二奇策成功發動當下套用)武裝一次性資格, strike(掛在
      // e.when.on:"activeFired",who:"ally", 監聽包含自己在內的我軍任一人下次成功發動主動
      // 戰法)命中時消耗掉這份資格並造成傷害, 不消耗則不觸發(未被武裝時視為條件不成立)。
      if (e.ifArmed && !(caster.armedConsume && caster.armedConsume.active)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔待消耗武裝〕${caster.nm}尚未取得可消耗的觸發資格, 未觸發`); continue; }
      // 批125(R32/R9補實作): e.ifEnemyCountHas —— 圍師必闕「敵軍群體2人處於潰逃/叛逃/dot」
      // 才壓制, 對稱sgz.py applyEffects()同名段落(此前JS完全缺席, 圍師必闕的壓制效果在JS/
      // 網頁與聯賽端靜默無條件套用, 未受此閘門節制)。{statuses:[...], min:N} —— 敵軍存活者中
      // 持有任一具名狀態(OR語意, 見targetHas)的人數須達min才放行本效果段。
      if (e.ifEnemyCountHas) {
        const cfg = e.ifEnemyCountHas;
        const sts = cfg.statuses || [];
        const nHas = (enemies || []).filter(fo => fo.alive && sts.some(s => targetHas(fo, s))).length;
        if (nHas < (cfg.min ?? 1)) { if (TRACE) lg(`　▸ ${effDesc(k, e, caster, enemies)}〔限敵軍≥${cfg.min ?? 1}人持有${sts.join("/")}〕僅${nHas}人, 未觸發`); continue; }
      }
      // 批30 A: 非heal效果的逐回合重擲通道(e.everyRound) —— 過去只有 k==="heal" 在
      // opt.healOnly(見 applyPassives 的逐回合呼叫)這條路徑下逐回合重新掃描/擲骰套用, 其餘
      // k(amp/mitig/block/stat/...)一旦在 prep 套用一次就不會再被重新判定, 導致「每回合X%
      // 機率獲得1次抵禦/減傷」類戰法(機鑑先識/揮兵謀勝/魚鱗陣/枕戈坐甲等, 見
      // engine_limitations.md 第11節/25節)只能 EV 折算或截斷成一次性。修法: 把 heal 既有的
      // 「when視窗判定 + rounds去重 + rate擲骰」邏輯泛化成任何 k 皆可掛的通用閘門, 用
      // e.everyRound(效果級旗標, opt-in)標記「這個效果不在 prep 套用一次, 改在每回合常駐
      // 通道重新判定」。與 heal 共用同一份 healRoundsFired/whenFired 去重狀態(鍵是效果物件
      // 本身, heal 與 everyRound 不會撞鍵, 因為同一個效果物件只會是其中一種)。
      //
      // 語意與 heal 完全對稱: 非 heal 效果只有帶 e.everyRound 才會走到這裡(否則在函式開頭的
      // top-level 過濾就被跳過); 帶 everyRound 的效果在**非** opt.healOnly/opt.ownTurn 呼叫
      // 路徑(prep/active/charge/when視窗)一律跳過(不套用), 因為它只該由這兩條常駐通道結算
      // —— 對稱於 heal 在其他路徑各自決定是否觸發、不依賴這裡的慣例。
      //
      // 時序一致化(2026-07 批次) A.3: opt.ownTurn===true 時,「每回合」重擲改採該持有者
      // (caster)自己的行動輪計數(caster.ownRound)為基準, 取代 opt.healOnly 舊路徑的全局
      // CUR_R ——機鑑先識「每回合21%→42%機率獲得1次警戒」等 e.everyRound 效果, user權威規則
      // 「回合」對持有者自身的漸進/計數機制=該持有者自己的行動輪。opt.healOnly===true(現
      // 嚴格heal-only, 見上方頂端閘門)與 opt.ownTurn===true 為互斥的兩種呼叫模式, 不會同時
      // 為真時走到此分支處理同一效果(opt.healOnly===true 時 k!=="heal" 已在頂端被擋下)。
      //
      // 時序徹底一致化批: opt.broadcastOnly===true 時(e.broadcast標記的相一全局round-start
      // 廣播, 如高櫓連營), 改用全局CUR_R(user權威規則的唯一例外), 不隨caster own_round個別
      // 結算。與ownTurn互斥(廣播類效果只由broadcastOnly通道呼叫, 見上方頂端閘門e.broadcast分流)。
      if (e.everyRound && k !== "heal") {
        // 批35 B: block 的「準備階段鎖定」scale 值已在函式最頂端(所有 continue 閘門之前)
        // 算定, 此處不需重複呼叫 lockedScaleOf(見上方新增的閘門與其註解)。
        if (!(opt.healOnly || opt.ownTurn || opt.broadcastOnly)) continue;
        const roundBasis = opt.broadcastOnly ? CUR_R : caster.ownRound;
        const hw = e.when || t.when;
        if (hw) {
          if (!roundOk({ when: hw }, roundBasis)) continue;
          // 批A(11筆高嚴重重建): e.when.hpBelow/hpAbove(效果級) —— 過去 hpBelow/hpAbove 只在
          // 戰法級(t.when, 見 fight() 主迴圈 754 行後段的獨立 hpOk 判斷)受理, everyRound 通道
          // 的 hw(可能是 e.when 也可能 fallback 到 t.when)只走 roundOk, 從不檢查 hp。奇兵間道
          // 「第5回合時, 若自身兵力低於50%...否則...」這類「同一戰法內, 某些effects段是常駐
          // buff(前4回合amp), 另一些段要依動態兵力%分流」的複合語意, 過去因「戰法級t.when會
          // 連帶鎖住其餘不需要hp條件的effects段」而卡住, 只能退回EV折算近似(見奇兵間道舊
          // _note)。現在 hpBelow/hpAbove 也認 e.when(效果自身), 不強制整條戰法共用同一個
          // when, 讓「同戰法內部分effects段各自獨立hp條件」成為可能。hpOk(t,u) 讀 t.when, 這裡
          // 用合成 {when:hw} 呼叫沿用同一份函式(hpOk 不管傳入的 t 是真戰法還是合成物件)。
          if (hw.hpBelow != null || hw.hpAbove != null) { if (!hpOk({ when: hw }, caster)) continue; }
          if (hw.rounds) {
            if (!caster.healRoundsFired) caster.healRoundsFired = new Map();
            let seen = caster.healRoundsFired.get(e);
            if (!seen) { seen = new Set(); caster.healRoundsFired.set(e, seen); }
            if (seen.has(roundBasis)) continue;
            seen.add(roundBasis);
          }
        } else if (e.once) {
          if (caster.whenFired.has(e)) continue;
          caster.whenFired.add(e);
        }
        // 每回合自參照時序修正批: 改讀 eRate(函式頂端已算好, 含 rateLeader/rateSub/
        // rateFactionBonus/rateBonusPerBuffType 調整後的最終值), 取代直接重讀原始 e.rate
        // (後者會漏掉 rateLeader 等調整——例如仁德載世「自身為主將時,施加虛弱狀態的機率提高
        // 至12.5%→25%」, 若這裡繼續讀 e.rate=0.1, 主將時仍會錯用基礎值而非 rateLeader=0.25
        // 調整後的值)。eRate 為 null(效果本身無 rate/rateLeader/rateSub, 且無
        // rateFactionBonus/rateBonusPerBuffType 可疊加)時 fallback 到 t.rate ?? 1, 與舊行為
        // e.rate ?? t.rate ?? 1 在「效果無 rate」情形下完全等價(零回歸)。
        // 批105: perTgtRate(ratePerTarget)效果——群體機率判定應交給下方逐目標filter各自獨立
        // 擲骰(神機莫測precedent既有per-target擲骰通道), 這裡若不跳過, 會在per-target filter
        // 之前多一層「全體共用一次骰」的閘門, 使群體buff退化成「全發或全不發」而非各自獨立
        // (虛實奇謀剛毅user戰報實錘2026-07-23: 賈詡/荀攸各自獨立擲骰結果, 互不連動——「[賈詡]
        // …因機率沒有生效」「[荀攸]…沒有生效」為per-unit獨立行, 非同一次骰共用結果)。
        if (!perTgtRate) {
          const evRate = eRate != null ? eRate : (t.rate ?? 1);
          if (rnd() >= evRate) { if (TRACE) lg(`　▸ ${caster.nm} 〔${t.nameZh || "?"}〕每回合判定〔${Math.round(evRate * 100)}%機率〕未觸發`); continue; }
          // 批107: 指揮/被動逐回合效果段(e.everyRound)本回合判定成功 —— +1發動(對齊遊戲「機鑑
          // 先識發動:N=N回合」顯示慣例)。dmg/heal本身由下方通用who/dests派發邏輯各自的hit()/
          // statHeal點記帳, 這裡只計「這一段這一回合觸發了」這件事本身。
          statFire(caster, effectSrcName(t, e) || t.nameZh || "?");
        }
        // 通過閘門後不 continue —— 落到下方通用 who/dests 派發邏輯(amp/mitig/block/...),
        // 走與 prep 套用相同的效果分派, 只是改成每回合重新判定/套用一次。
      } else if (e.when && k !== "heal" && !e.everyRound) {
        // 批32 R23: e.when(非heal/非everyRound效果) 的回合窗口檢查 —— 過去只有「母戰法無
        // t.when 時, opt.skipWhenEffects=true 的 prep 呼叫會跳過此效果(留給 fight() 回合
        // 迴圈通用掃描處理, 見上方754行)」這一種路徑會尊重 e.when; 其餘直接呼叫
        // applyEffects() 的路徑(尤其 active 型戰法擲骰命中後, fight() 主迴圈直接呼叫)完全
        // 不檢查 e.when, 導致「奇數回合...偶數回合...」這類需要用 e.when.parity 切分同一
        // 戰法內兩組互斥效果的 active 戰法(飛沙走石), 即使補了 e.when.parity 也會被無條件
        // 套用(奇偶兩組效果同時生效, 塌縮成常駐雙倍輸出, 即R23要抓的缺口本身)。此處補上
        // 通用檢查: 任何非heal/非everyRound效果只要帶 e.when, 就先驗證當前回合是否落在窗口
        // 內, 不符合則跳過該效果段。
        //
        // 時序一致化(2026-07 批次) A.2, 時序徹底一致化批(最終定案): k==="settle"(密計誅逆等
        // 猛毒式閾值爆發)/e.coefFromStack(絕地反擊等自身疊層驅動爆發)/以及其餘所有when-gated
        // 非heal/非everyRound效果(工神/橫戈躍馬/武鋒陣/士別三日/用武通神等團隊buff與自參照
        // 戰法)的 e.when 一次性視窗註冊, 一律屬「持有者(caster)自身進程」, 「第N回合」改用
        // caster.ownRound(該持有者自己第N個行動輪)為基準, 取代全局CUR_R —— user最終裁決:
        // 除e.broadcast(相一: 持有者每回合對他人廣播施加新狀態層, 如高櫓連營, 極少數實例)外,
        // 一律相二逐單位own_round(含團隊buff如陷陣營/金丹秘術類, 各受益者自己回合結算, 戰報
        // 實證見交接文件)。此分支為通用防禦閘門(不論呼叫路徑為何皆會核對), 實際註冊入口見
        // fight() 主迴圈 applyOwnTurnEffects() 內專屬一次性視窗掃描(該處已用caster.ownRound
        // 預篩+whenFired去重, 這裡的核對是二次防禦, 語意需一致)。
        const roundBasis2 = e.broadcast ? CUR_R : caster.ownRound;
        if (!roundOk({ when: e.when }, roundBasis2)) continue;
      }
      if (k === "heal") {
        if (opt.noHeal) continue;
        if ((e.coef ?? 0.8) < 0) continue;              // 批10: 資料衛生防禦 —— 負 heal coef(如機略縱橫類 dot 誤標成 heal 負值)一律視為0並跳過, 避免資料錯誤反而扣友軍血
        // 批15: 指揮/被動的 heal 在 opt.healOnly(每回合無條件常駐掃描, 見 applyPassives 的
        // 逐回合呼叫)這條路徑下, 過去無視 t.when/t.rate/e.once, 每回合必定結算 —— 「第N回合
        // 治療一次」類戰法(如撫輯軍民/桃園結義/士別三日)被無聲放大成每回合治療(~8倍/回合數倍)。
        // 修正: 僅在 healOnly 常駐路徑套用下列語意閘門(其餘呼叫路徑, 如 when 視窗一次性套用/
        // active主動/charge突擊/onHit反應式, 呼叫前已各自決定是否該觸發, 不應再被此處二次過濾):
        //   1) e.when(效果級, 優先) 或 t.when(戰法級) 存在 → 用 roundOk 檢查回合是否落在視窗
        //      內, 不符合則本回合不治療。e.when 用途: 同一戰法內其餘效果(如撫輯軍民的
        //      mitig/amp)是「前3回合就生效」的常駐buff(無 when, 準備階段套用), 但 heal 段是
        //      「第4回合單次觸發」—— 兩者時間窗不同, 不能共用同一個 t.when(會連帶把 mitig/amp
        //      也延後到第4回合才套用), 故 heal 效果自己帶 e.when 覆蓋, 不影響同戰法其他效果
        //      的準備階段套用時機。
        //      - when.rounds(明確列出的單一/多個回合, 如「第4回合」「第3、5回合」): 語意是
        //        「只在這些特定回合各觸發一次」, 用 whenFired(效果+回合組合去重, 同 delayedEq
        //        慣例)確保 rounds:[3,5] 這種多回合列表在第3、第5回合各自觸發一次、不重複、
        //        也不會在其他回合誤觸發。
        //      - when.from/until(範圍視窗, 如「第3回合起, 持續3回合」「第5回合起」): 語意是
        //        「這幾回合每回合都要治療」(休整/持續恢復類戰法, 如金丹秘術/詐降/魚鱗陣),
        //        故只用 roundOk 檢查是否在窗內, 不做 whenFired 去重(讓窗內每回合都能重新
        //        擲骰/治療)。
        //   2) e.once === true(單次治療語意, 無 when 亦適用) → 觸發過一次即不再結算, 同樣用
        //      whenFired 去重。
        //   3) 無 when(e.when/t.when 皆無)且無 e.once → 維持原行為: 每回合持續治療(急救/
        //      休整類戰法本意如此)。
        //   以上都通過後, 若 e.rate 缺席才擲 t.rate 骰(rate<1 時只有部分回合真正治療, 而非
        //   年年必中)。
        if (opt.healOnly) {
          // 批77: e.viaMainFire —— 此heal效果不透過healOnly常駐通道獨立擲骰(改由main coef段
          // 本次fire成功時, fireTacticExec()以opt.onlyViaMainFire另外呼叫一次applyEffects()
          // 套用, 見該處新增分支)。眾志成城「有O%機率...治療...並...造成謀略傷害」本文明確
          // 兩效果共用同一次擲骰, 但引擎舊架構把頂層coef(main迴圈fire)與effects[](healOnly
          // 逐回合獨立擲骰)拆成兩條各自擲骰的通道——即使兩者共用同一個t.rate數值, 仍是兩次
          // 獨立事件(機率被平方, 而非原文單一事件語意)。標記viaMainFire的heal效果在這裡直接
          // 跳過(不擲骰、不治療), 統一交給main coef fire成功時的補套呼叫處理, 使兩效果精確
          // 共用同一次擲骰結果。
          if (e.viaMainFire) continue;
          // 時序徹底一致化批(戰報實證: 左慈金丹秘術/夏侯惇陷陣營): 改用caster(=呼叫端的u,
          // 即持有者自己)ownRound為基準, 取代全局CUR_R —— healOnly現改於fight()主迴圈逐單位
          // 處理輪到u時呼叫(u自己行動輪, 行動前), 取代舊「回合迴圈頂端全體單位批次」通道,
          // 使「戰鬥前N回合我軍全體休整/回血」類團隊buff在各受益單位(=持有者)自己的行動輪
          // 結算, 與戰報實測時序一致(相二逐單位)。
          const hw = e.when || t.when;
          if (hw) {
            if (!roundOk({ when: hw }, caster.ownRound)) continue;
            if (hw.rounds) {                              // 明確列出的特定回合: 每個列出的回合各觸發一次(回合特定去重鍵, 而非整場只觸發一次)
              if (!caster.healRoundsFired) caster.healRoundsFired = new Map();  // Map<effect物件, Set<已觸發的回合數>>, 惰性建立(僅 rounds 型 heal 需要)
              let seen = caster.healRoundsFired.get(e);
              if (!seen) { seen = new Set(); caster.healRoundsFired.set(e, seen); }
              if (seen.has(caster.ownRound)) continue;
              seen.add(caster.ownRound);
            }
            // from/until(範圍視窗): 不去重, 窗內每回合都可能治療(休整類戰法本意如此, 如金丹秘術/詐降/魚鱗陣)
          } else if (e.once) {
            if (caster.whenFired.has(e)) continue;
            caster.whenFired.add(e);
          }
          // 批G: t.rate 僅在 e.rate 缺席時才擲骰 —— 過去此處無條件讀 t.rate, 但 e.rate 本身
          // 早已被上方「批23 A4: 效果級 e.rate 折算一致性」通用閘門(函式開頭, 對所有 k 統一
          // 處理, 見 1246 行)擲骰判定過一次, 若這裡帶 e.rate 又重複讀 e.rate 骰一次會使機率
          // 被平方(0.1×0.1≈0.01, 而非期望的0.1)。修正: e.rate 存在時, 通用閘門已完整處理該
          // 效果本回合是否觸發, 這裡不再二次擲骰(直接放行); 只有 e.rate 缺席(該效果未自帶
          // 機率)時才退回擲 t.rate(戰法整體觸發率), 使「奇數回合X%機率/偶數回合Y%機率」這類
          // 同一戰法內 heal 自身機率隨 parity 變動的語意可用 e.rate 精確表達(錦囊妙計: 奇數
          // 32%/偶數75%), 同時不影響既有僅帶 t.rate 的 heal 資料(向後相容零回歸)。
          //
          // 批160(禁近似戰役chunk2, 真bug修復): 上面這段註解的前提「e.rate已被批23 A4通用
          // 閘門擲過一次」對 e.everyRound 效果不成立——函式頂端該通用閘門明確排除 everyRound
          // 效果(`!e.everyRound` 那個條件, 見 4835 行, 目的是避免與下方非heal的everyRound
          // 專屬擲骰分支重複擲骰), 但 heal 自己的 everyRound 分支(這裡)從未補上對應的擲骰點
          // ——過去只處理「e.rate缺席時退回t.rate」這一半, 完全遺漏「e.rate存在但本效果是
          // everyRound」時仍需要擲骰這一半, 使 heal+everyRound+e.rate<1 組合被靜默放行成
          // 100%必定觸發(e.rate形同虛設)。全庫掃描確認垂心萬物是唯一命中此組合的戰法(批160
          // 新補rateScale:intel前, rate:0.7已存在但從未真正被消費, 本文「35%→70%機率(受智力
          // 影響)治療我軍2人」的機率語意此前從未生效, 每個偶數回合恆定100%觸發)。修法:
          // everyRound且e.rate存在時, 在此處用函式頂端已算好的eRate(已套用rateLeader/
          // rateSub/rateScale/rateScaleDiv等調整)擲骰, 對稱非heal的everyRound分支既有
          // evRate=eRate慣例。
          if (e.everyRound && e.rate != null) {
            if (eRate != null && rnd() >= eRate) continue;
          } else if (e.rate == null && rnd() >= (t.rate ?? 1)) continue;
        }
        // 批52: heal 選標對齊原文 —— 過去一律「我方最殘一人」, 忽略 who/e.n/targetSel,
        // 導致「恢復自身」「治療我軍主將」「我軍群體2人/全體」全部失真(engine_limitations #1)。
        // 現與 amp/mitig 等效果共用 who/n/nMax/targetSel 語意:
        //   who:self → 施放者; who:leader → 我方主將; who:subs → 副將全體;
        //   who:eventTarget → 反應式事件單位(急救/ofDamage 類);
        //   targetSel → 依準則挑 1 人; e.n(/nMax) → 隨機挑 N 名可治療友軍;
        //   預設(who=ally 且無 n) → 維持舊行為「最殘 1 人」(單體向後相容)。
        // 禁療(healblock) 者一律不進可治療池; 批F: 補captured過濾(對稱sgz.py既有行為, 被捕獲
        // 單位不應被選為heal目標, 過去engine.js此處遺漏, 屬雙引擎同步缺口, 隨heal選標改造一併補上)。
        const whoH = e.who || "ally";
        const pool = allies.filter(a => a.alive && !a.healblock && !a.captured);
        let hurts = [];
        if (e.targetSel) {
          const picked = pickByCriterion(pool, e.targetSel);
          hurts = picked ? [picked] : [];
        } else if (whoH === "self") {
          hurts = (caster.alive && !caster.healblock) ? [caster] : [];
        } else if (whoH === "leader") {
          hurts = (allies[0] && allies[0].alive && !allies[0].healblock) ? [allies[0]] : [];
        } else if (whoH === "subs") {
          hurts = allies.slice(1).filter(a => a.alive && !a.healblock);
        } else if (whoH === "eventTarget") {
          const et = opt.evtTarget;
          hurts = (et && et.alive && !et.healblock) ? [et] : [];
        } else if (e.all) {
          // 批F: e.all(新原語) —— 「我軍全體」精確表達, 對稱amp/mitig/stat等效果種類既有
          // 「who:ally且無n → 全體」通用慣例(見上方dests的預設分支 `dests = allies.filter(...)`)。
          // heal過去無此路徑, 無n時一律落到下方「預設(單體, min troop)」分支, 導致「我軍全體」
          // 語意的戰法(如金丹秘術「我軍全體獲得...休整狀態」)被誤治成全軍僅1人, 漏治其餘友軍。
          hurts = pool.slice();
        } else if (e.n != null) {
          const n = e.n;
          const cnt = e.nMax != null ? n + Math.floor(rnd() * (e.nMax - n + 1)) : n;
          // preferLowest/sharedPool: 優先兵力最低的 N 人; 否則隨機 N 人(群體治療通例)
          if (e.preferLowest || e.sharedPool) hurts = pool.slice().sort((a, b) => a.troop - b.troop).slice(0, cnt);
          else hurts = pickTargets(pool, cnt);
        } else {
          // 批F: 此分支為「單體, 無who/n/targetSel明示」的最終後備 —— 過去(批52前)是全域唯一
          // 行為(全庫heal一律套用), 現僅限「本文確實只描述我軍單體, 且未指定特定選標準則(如
          // 兵力最低/損失最多)」的戰法才會落到這裡, 語意應是「隨機挑1人」而非「固定選最殘」。
          // 批F資料全掃已將全庫「本文明示兵力最低/損失最多」的heal效果都改掛顯式targetSel、
          // 「本文明示群體N人」的都改掛e.n、「本文明示隨機/單體無準則」的都改掛e.n:1、反應式
          // 急救類都改掛who:eventTarget —— 理論上不應再有戰法會落到此分支(全庫掃描後仍保留
          // 此行為僅作最終防禦性後備, 避免未來新戰法資料一時漏標時直接治療對象變成空陣列)。
          // 維持既有min-troop實作(非改隨機)是刻意選擇: 此為向後相容的安全後備值, 不代表「預設
          // 補最殘」是被允許的全域慣例(那條慣例已於批F移除, 全庫戰法皆改顯式選標, 見上方各
          // 分支), 只是「萬一資料遺漏時」的保守後備、而非常態路徑。
          let hurt0 = null;
          for (const a of pool) if (!hurt0 || a.troop < hurt0.troop) hurt0 = a;
          hurts = hurt0 ? [hurt0] : [];
        }
        // 批75: heal選標結果記錄進opt.mainHitTgts(對稱既有enemy-coef段/who=="enemy"非CTRL
        // 效果段已有的「命中目標記錄供後續e.sameTargets效果段沿用」慣例, 見上方who==="enemy"
        // 分支「若尚未有opt.mainHitTgts才更新」同款寫法) —— 過去只有傷害段(coef/非CTRL enemy
        // 效果)會寫入這份共用記錄, heal完全不寫入, 導致「治療我軍單體並提升『其』統率」這類
        // 「heal與後續效果段須綁定同一人」的複合語意(勠力同心)因heal與stat各自獨立
        // pickTargets(allyPool,1)做獨立隨機抽樣而選到不同人。只在尚未被更早的效果段設定過時
        // 才寫入(避免覆蓋掉更早、更明確的記錄), 對既有全部heal資料零回歸(該欄位純新增讀取,
        // 沒有任何既有消費端會因此改變行為, 除非效果段自己明確帶上e.sameTargets選擇讀取)。
        if (opt.mainHitTgts == null) opt.mainHitTgts = hurts;
        const ofDamageScaleMult = e.ofDamage != null ? (e.scale ? lockedScaleOf(caster, e) : 1) : 1;
        // 批52: scaleIfSub / scaleIfLeader —— 僅副將/主將套用 scale
        let scaleOk = true;
        if (e.scaleIfSub) scaleOk = !!(allies && allies[0] !== caster);
        if (e.scaleIfLeader) scaleOk = isLeaderCtx(caster, allies);  // 批163: 潛龍陣treatAsLeaderForEffects放行
        // 批134: e.coefPerEnemyDotType(dot_type_diversity族) —— coef本身=係數×countEnemyDotTypes
        // (enemies)(取代e.coef, 對稱既有e.valPerEnemyCmdPassive「係數×countEnemyCmdPassive」
        // 慣例, 見k==="mitig"分支baseVal同款設計), 興雲布雨「敵軍每持有1種持續傷害狀態,便
        // 治療我軍單體一次」首次落地。未帶此欄位的既有全部heal資料維持原行為(零回歸)。
        const baseHc = e.coefPerEnemyDotType != null ? e.coefPerEnemyDotType * countEnemyDotTypes(enemies) : (e.coef ?? 0.8);
        // 批166(禁近似戰役chunk8 pass2, 陷陣營A1/青州兵A2): e.ifLeaderIsScale({names,scale,
        // scaleDiv}) —— 「若高順統領,則...治療率將額外受統率影響」/「若曹操統領,治療額外受
        // 統率影響」——條件式疊乘一個「額外」scale係數(乘積, 非topup疊加值), 只在caster所屬
        // 隊伍主將的具名武將match時生效, 對稱既有e.scaleIfLeaderIs(critUp覆寫式縮放)但這裡是
        // 「疊乘在原有scale之上」而非「覆寫取代」——原文用詞「額外受...影響」暗示在既有基礎上
        // 疊加一層縮放, 而非改用另一種縮放取代原本那個。
        const ilScale = (e.ifLeaderIsScale && !caster.leaderStatusRevoked && allies && allies[0] && allies[0].g &&  // 批171: 潛龍陣沒收分支
          (Array.isArray(e.ifLeaderIsScale.names) ? e.ifLeaderIsScale.names : [e.ifLeaderIsScale.names]).includes(allies[0].g.name))
          ? scaleOf(caster, e.ifLeaderIsScale.scale, e.ifLeaderIsScale.scaleDiv) : 1;
        // 批166(禁近似戰役chunk8 pass2, 青州兵A3): e.healScaleByTeamDmgTaken({div}) ——
        // 「總治療率...額外受敵軍造成傷害影響」——我軍全體「敵軍已對我方造成的累計傷害」
        // (逐盟友u.dmgAccum加總, 批L既有累計器, 全戰鬥單調遞增)代入曲線縮放本次治療倍率,
        // mult=1+teamDmg/div(div=_est佔位常數, 曲線殘留待戰報校準, 不阻塞骨架落地)。敵軍
        // 輸出越高, 這次群體回血越多, 對稱overflowStrike「溢出量/累計量代入係數」既有設計
        // 精神, 但這裡讀的是「受到的傷害」而非「造成的溢出治療」, 各自獨立累計器互不干擾。
        const teamDmgScale = e.healScaleByTeamDmgTaken
          ? (1 + Math.max(0, (allies || []).reduce((s, a) => s + (a.dmgAccum || 0), 0)) / (e.healScaleByTeamDmgTaken.div || 10000))
          : 1;
        const hcoef = baseHc * (e.scale && e.ofDamage == null && scaleOk ? scaleOf(caster, e.scale) : 1) * ilScale * teamDmgScale;
        const healTroopBase = t.type === "active" ? caster.troop * HEAL_TROOP_C : caster.healBase;
        // 批A(11筆高嚴重重建): e.ofDamage 原本只讀 opt.dmg(傷害比例治療, 批33), on:"healed"
        // 反應式(批43 C)呼叫 healedFor() 時傳的是 opt.healAmt(本次觸發事件的實際治療量), 從未
        // 被此處讀取——ofDamage 的欄位語意其實已是「本次觸發事件的量」的通用比例治療(docstring
        // 早已這樣描述, 只是實作只接上了dmg一種事件來源), 這裡補上 opt.healAmt 分支(結盟「目標
        // 受到治療效果時,自身有機率獲得相同(治療)效果(治療效果為50%)」的鏡像治療, 見結盟落地)。
        // dmg 優先於 healAmt(兩者不會同時非null, 因 dealtDamage/onHit 與 healed 是互斥事件)。
        const ofEventAmt = opt.dmg != null ? opt.dmg : opt.healAmt;
        const poolWant = (e.ofDamage != null && ofEventAmt != null) ? e.ofDamage * ofDamageScaleMult * ofEventAmt : hcoef * healTroopBase;
        const shared = !!e.sharedPool;
        // 批89(深藏若虛): e.timesRandom([min,max]) —— 「每回合治療N次(N為min~max均勻隨機整數)」
        // 重複次數原語, 對稱既有hitsRepeat(傷害段的多次獨立命中)但作用在heal段。本次healOnly/
        // when視窗等呼叫已判定「這次要治療」之後, 整套「逐目標實際回復」流程(下方for迴圈本體)
        // 重複執行timesCount次——各次獨立讀當下hurt.troop/hurt.wounded即時值(故傷勢隨每次治療
        // 遞減, 非同一份快照重複套用同一扣血), sharedPool的remain池每次重複各自重新裝滿poolWant
        // (現行全庫僅深藏若虛使用且非sharedPool, 純防禦性設計, 零交互風險)。未帶e.timesRandom
        // 時timesCount恆為1, 對既有全部heal資料零回歸(逐位元等同原單次迴圈)。
        const timesCount = e.timesRandom ? (e.timesRandom[0] + Math.floor(rnd() * (e.timesRandom[1] - e.timesRandom[0] + 1))) : 1;
        for (let _healRep = 0; _healRep < timesCount; _healRep++) {
        let remain = shared ? poolWant : null;
        for (const hurt of hurts) {
          if (!hurt) continue;
          const before = hurt.troop;
          const boostMult = Math.max(0, 1 + hurt.addbonus("healBoost")) * Math.max(0, 1 + caster.addbonus("healGiven"));
          if (shared && (remain == null || remain <= 0)) break;
          // 批64: e.ofMissingTroop —— 「治療率X%, 受已損兵力影響」(奉令平虜)的治療基準: 治療量
          // =coef×(受療者已損兵力), 取代屬性公式基準(healTroopBase×scale)——受療者越殘血治療
          // 越多, 逐目標各自計算(與coef/scale屬性公式、ofDamage事件量比例互斥擇一, 三者分別
          // 對應「屬性基準/事件量基準/已損兵力基準」三種本文措辭)。語意判讀: 「已損兵力」=
          // 受療者(治療對象)的已損失兵力(START_TROOP-troop), 非施放者的——本文「治療友軍單體
          // (治療率20%→40%, 受已損兵力影響)」的修飾對象是該次治療本身, 遊戲慣例此措辭指
          // 受療者傷勢(對稱「傷勢越重補越多」的急救型設計), 已於tactics_parsed.json _note揭露
          // 此判讀。實際回復仍受既有wounded傷兵池/滿編雙重clamp(見下方actual計算), 不變。
          const perWant = e.ofMissingTroop ? (e.coef ?? 0.8) * Math.max(0, START_TROOP - hurt.troop) : poolWant;
          const want = shared ? remain * boostMult : perWant * boostMult;
          const actual = Math.max(0, Math.min(want, hurt.wounded, START_TROOP - hurt.troop));
          hurt.troop += actual; hurt.wounded -= actual;
          // 批115新原語: healOverflowAccum累計 —— want(本次原本想回復的量)減actual(傷兵池已空
          // 或目標已滿編clamp後實際回復的量)之差=本次「浪費掉」的治療量, 累加到caster(施療者
          // 本人, 非hurt受療者)身上, 供k=="overflowStrike"消費(離月「受自身造成溢出治療量
          // 影響」)。全域通用(任何heal效果結算皆計入, 不限特定戰法), caster是誰身上的heal
          // 事件就累加到誰(勠力同心/深藏若虛等她主動施放的一切治療皆計入, 對稱user本文「她為
          // 施療者的所有heal事件」全稱範圍)。
          if (want > actual) caster.healOverflowAccum = (caster.healOverflowAccum || 0) + (want - actual);
          // 批147: healDoneAccum累計 —— actual本身(真正治到的量), 供overflowStrike的
          // accumScope:"teamHeal"消費(飛熊軍「受我軍全體累計造成治療量影響」)。
          if (actual > 0) caster.healDoneAccum = (caster.healDoneAccum || 0) + actual;
          // 批112: e.stealFromHealed —— 權僭九鼎「敵軍受到治療時...將其中12%轉移到自身」的
          // 「轉移」語意補全: 過去(批J)只落地「自身獲得12%」半句, 敵方那次治療完全未被扣減
          // (單純鏡像複製, 非「轉移」)。本效果只能經healedFor()/healed_for()的on:"healed"
          // 反應式路徑觸發(見上方「批23: e.when.on」閘門, 非opt.reactive呼叫一律跳過帶
          // e.when.on的效果段, 故tgt在此處恆為healedFor()傳入的原始「這次被治療的敵軍」,
          // 不會是prep/active/charge等其他呼叫路徑遺留的無關值)——此處hurt是本效果的heal
          // 受益人(who:"self"→holder自己, 即施放者caster), tgt(applyEffects頂層參數)才是
          // 「敵方這次被治療的人」, 兩者為不同單位。
          // 轉移量=actual(holder剛剛實際獲得的治療量, 已含holder自身troop/wounded雙重clamp,
          // 而非扣ofDamage理論want值)——「轉移」語意為zero-sum: 我方實際收多少, 敵方就精確
          // 扣多少; 若holder已滿編/傷兵池已空而實際收不到, 本次即無實際轉移(非漏洞, 是「轉移」
          // 字面義的自然結果, 非user本文額外要求的獨立扣減)。非damage()結算(不吃減傷/不觸發
          // 受傷反應式dmgThreshold/不算殺敵, 直接troop/wounded記帳, 對稱heal本身troop+=/
          // wounded-=記帳方式做鏡射回滾, 詳見heal_amt=actual即為這次事件量, ofEventAmt同源)。
          // 防禦性clamp: min(actual, ofEventAmt, tgt.troop)——ofEventAmt(本次原始治療事件總量)
          // 上限確保理論上不會超過事件量本身(即使極端屬性縮放下ofDamage×scale可能>1也不會
          // 反噬扣過量); tgt.troop上限避免扣成負數(理論上tgt.troop剛被外層heal加過ofEventAmt,
          // 恆>=steal, 此為雙重防禦非必要但保留)。統計歸因(批107)刻意不計: 不呼叫statDmg/
          // statHeal記這筆扣減, 對帳鐵則(分行殺敵和==總計)因此不受影響(遊戲怎麼算不確定,
          // 保守歸「其他」=不進任何per-tag統計列, 而非猜測算進SP董卓的殺敵), 見_note全文。
          if (e.stealFromHealed && tgt && tgt.alive && tgt !== hurt) {
            const steal = Math.max(0, Math.min(actual, ofEventAmt != null ? ofEventAmt : actual, tgt.troop));
            if (steal > 0) {
              tgt.troop -= steal; tgt.wounded += steal;
              if (TRACE) lg(`　▸ ${tgt.nm}的治療被【${t.nameZh}】轉移了${Math.round(steal)}`);
            }
          }
          if (shared) remain -= boostMult > 0 ? actual / boostMult : actual;
          if (TRACE && hurt.troop - before >= 1) lg(`　▸ 治療 ${hurt.nm} +${Math.round(hurt.troop - before)}(傷兵池餘${Math.round(hurt.wounded)})` + (e.ofDamage != null && ofEventAmt != null ? `（${opt.dmg != null ? "傷害" : "治療"}量比例治療×${(e.ofDamage * ofDamageScaleMult * 100).toFixed(1)}%）` : (e.scale ? `（受${STAT_ZH[e.scale] || e.scale}影響, 實際治療率${Math.round(hcoef * 100)}%）` : "")) + (boostMult !== 1 ? `（治療加成×${boostMult.toFixed(2)}）` : ""));
          statHeal(caster, effectSrcName(t, e) || t.nameZh, hurt.troop - before);  // 批107: 即時heal效果歸屬caster(施放者)的統計來源(不重複計statFire, 母效果的觸發已在其呼叫端計過)
          healedFor(hurt, caster, hurt.troop - before, allies, enemies);
          dealtHealFor(hurt, caster, hurt.troop - before, allies, enemies);  // 批61: 「自身造成治療效果時」caster-framed事件(義心昭烈), 對稱healedFor(receiver-framed)並列呼叫
        }
        }  // 批89: end for(_healRep) timesRandom重複迴圈
        continue;
      }
      // 皇馬槍定稿: k==="jiuJi" —— 急救授予窗(草船借箭「使我軍群體(2人)獲得急救狀態」)。
      // active 成功發動時挑 n 名友軍, 寫入 u.jiuJiUntil = max(既有, u.ownRound+dur);
      // 反應式 heal(requireJiuJi) 僅當 eventTarget.jiuJiUntil >= ownRound 才 ofDamage 治療。
      // 相二 ownRound(非全局 CUR_R)。對稱 sgz.py 同名分支。
      if (k === "jiuJi") {
        // 批166(禁近似戰役chunk8 pass2, 雲聚影從A1): e.who==="self" —— 對稱既有who=="self"
        // 全庫慣例(dests=[caster]單體早退), 供雲聚影從redirectPre grantEffects就地授予「本次
        // 真正代承的guard」1回合jiuJi窗(caster在此inline呼叫語境=guard本人), 取代舊版恆定
        // 「隨機挑n名友軍」的草船借箭專屬邏輯(未帶此欄位的既有全部jiuJi資料零回歸)。
        const destsJ = e.who === "self" ? (caster.alive ? [caster] : []) : (() => {
          const poolJ = allies.filter(a => a.alive);
          const nJ = e.n ?? 2;
          const nMaxJ = e.nMax;
          const cntJ = nMaxJ != null ? nJ + Math.floor(rnd() * (nMaxJ - nJ + 1)) : nJ;
          return pickTargets(poolJ, cntJ);
        })();
        const durJ = e.dur ?? 2;
        for (const v of destsJ) v.jiuJiUntil = Math.max(v.jiuJiUntil || 0, v.ownRound + durJ);
        continue;
      }
      // 禁近似令-批K: k==="regen"(engine_wiring_gaps_misc族) —— 「每回合恢復一次兵力,持續N
      // 回合」的休整類狀態, 登記到目標的this.regens清單(見tick()消費端逐回合各自結算), 取代
      // 「heal效果不讀dur, 只結算一次, 折算成單次coef×dur近似(2倍低估)」的既有缺口。coef/
      // scale/healTroopBase公式與heal effects完全同款(僅治療對象選標簡化為self/leader/
      // targetSel/預設全體, 本戰法族群通常只需單體, 無heal完整who矩陣的必要)。
      if (k === "regen") {
        const whoR = e.who || "ally";
        const poolR = allies.filter(a => a.alive && !a.healblock && !a.captured);
        let targetsR;
        if (e.targetSel) { const picked = pickByCriterion(poolR, e.targetSel); targetsR = picked ? [picked] : []; }
        // 批87: e.sameTargets —— 對稱既有 heal/一般dests-resolution 的 e.sameTargets 慣例
        // (沿用 opt.mainHitTgts, 即同一效果陣列內較早的效果段已選定的那批目標), 供嬰城自守
        // 「休整」段精確沿用「立即治療」段(effects[0], heal)已選定的同一批2人, 而非regen
        // 過去唯一支援的「self/leader/targetSel/(無這些時)我方全體」四選項——原本若直接把
        // heal改成regen但不補此選項, who:"ally"+e.n:2 的 e.n 不會被regen讀取(regen無e.n/
        // nMax矩陣, 只有這裡列出的四種), 會靜默塌縮成「我方全體」(3人)而非本文「同一批2人」,
        // 高估受益人數。heal分支既有「若opt.mainHitTgts尚未設定則寫入」慣例(見k==="heal"
        // 分支), 故排在effects[]陣列中heal之後的regen效果可直接沿用。
        else if (e.sameTargets) targetsR = (opt.mainHitTgts || []).filter(a => a.alive && !a.healblock && !a.captured);
        else if (whoR === "self") targetsR = (caster.alive && !caster.healblock) ? [caster] : [];
        else if (whoR === "leader") targetsR = (allies[0] && allies[0].alive && !allies[0].healblock) ? [allies[0]] : [];
        else targetsR = poolR.slice();
        const hcoefR = (e.coef ?? 0.8) * (e.scale ? scaleOf(caster, e.scale) : 1);
        const healTroopBaseR = t.type === "active" ? caster.troop * HEAL_TROOP_C : caster.healBase;
        const amtR = hcoefR * healTroopBaseR;
        // 狀態疊加語意對齊批: 休整(regen)為 NAMED_STATUS 已確認的 "unique"(唯一/覆蓋)具名
        // 狀態 —— 同單位再施加同名(休整)狀態應覆蓋舊實例(刷新, 保留最新來源/數值), 不新增
        // 第二筆(過去無條件 push, 若同單位有兩個regen來源會變成"共存"疊加, 不符合唯一狀態
        // 規則)。regens 沿用既有 [amt, dur] 清單形狀(對稱 dots 慣例, 見 decayDurations()/
        // dotSettle() 消費端只讀取前兩格), 延伸第3/4格存放狀態名/來源顯示名(供未來戰報
        // 「執行來自【X】的【狀態】」)。以"休整"為固定鍵: 找到既有筆(第3格==="休整")則整筆
        // 取代, 找不到則新增, 全場至多1筆——與 upsertNamedStatus() 同一套「找key覆蓋否則
        // 新增」邏輯, 但因 regens 是 array-of-array 而非 array-of-object 形狀, 這裡用等價的
        // 內聯寫法(而非直接呼叫該共用函式, 避免為了共用而改動既有array慣例)。
        const rgSrcName = effectSrcName(t, e);
        for (const v of targetsR) {
          // 批107: rgPayload[4]=caster(施放者), 供dotSettle()逐回合治療結算時歸因回caster的
          // 對戰列表統計(rgSrcName/rg[3]沿用當統計來源名tag)。
          const rgPayload = [amtR, e.dur ?? 2, "休整", rgSrcName, caster];
          const rgIdx = v.regens.findIndex(rg => rg.length > 2 && rg[2] === "休整");
          if (rgIdx >= 0) v.regens[rgIdx] = rgPayload; else v.regens.push(rgPayload);
          if (TRACE) lg(`　▸ ${v.nm} 獲得休整(每回合恢復${Math.round(amtR)}, 持續${e.dur ?? 2}回合)`);
          // 批64: 休整(regen)為具名功能性增益, 廣播on:"buffed"(奉令平虜); 延長閉包對本次寫入
          // 的regens條目rgPayload[1]+=1(dur欄, 見decayDurations()/dotSettle()消費端讀取格位)。
          buffedFor(v, allies, enemies, "休整", by => { rgPayload[1] += by; }, opt);
        }
        continue;
      }
      if (k === "settle") {
        let tg = null;
        // 禁近似令-批K: e.perStackFrom(dynamic_coef_from_counter族) —— 選標改為「敵軍中該
        // stackId疊層數最高者」(對應「最終降傷施加次數」——被施加最多次的那個目標), 取代
        // 預設的「統率最高」選標(密計誅逆settle結算的目標必須與另一段amp-stackKey疊層的
        // 目標一致, 而非泛用統率最高)。
        if (e.perStackFrom) {
          for (const x of enemies) if (x.alive) {
            const lv = (x.ampLayersById && x.ampLayersById[e.perStackFrom]) || 0;
            const bestLv = tg ? ((tg.ampLayersById && tg.ampLayersById[e.perStackFrom]) || 0) : -1;
            if (lv > bestLv) tg = x;
          }
        // 批162(禁近似戰役chunk4 B錨解除, 毒泉拒蜀): e.rateMaxCommand(選填, 0~1) —— 「80%機率
        // 選擇統率最高的敵軍武將」, 20%落回引擎預設單體選標(pickTarget, 對稱普攻/單體戰法既有
        // 隨機規則, 日版wiki agy查證確認20%分支語意即為此, 見scratchpad/
        // _deapprox_anchor_wiki4_raw.txt朵思大王頁全文)。省略時維持既有100%確定性max(command)
        // 選標(密計誅逆等其餘settle用例零回歸)。
        } else if (e.rateMaxCommand != null && rnd() >= e.rateMaxCommand) {
          tg = pickTarget(enemies, caster);
        } else {
          for (const x of enemies) if (x.alive && (!tg || x.eff("command") > tg.eff("command"))) tg = x;
        }
        if (tg) {
          tg.settle = {
            layers: e.init ?? 1, max: e.max ?? 3, left: e.dur ?? 2, caster, snap: caster.troop,
            base: e.base ?? 1.5, per: e.per ?? 0.4, kind: t.kind || "intel",
            perStackFrom: e.perStackFrom || null,
            // 禁近似令-批K: e.singleTarget(true) —— 結算只打tg本人(密計誅逆「對敵軍單體造成
            // 一次斬殺傷害」), 省略時維持既有行為(打tg所在整隊, 猛毒既有慣例)。
            singleTarget: !!e.singleTarget,
            srcTag: effectSrcName(t, e) || t.nameZh,  // 批107: 供settleTick()結算時統計歸屬
            // 批162(禁近似戰役chunk4 A建, 毒泉拒蜀A1+A2): 兩個opt-in旗標, 見fireSettleBurst()/
            // dispelUnit()docstring——dispelTriggersBurst: 「消失時(含淨化)」提前結算爆發;
            // clearCasterCdOnBurst: 爆發時額外清空s.caster自身全部戰法冷卻。省略時皆為false,
            // 密計誅逆等其餘settle用例零回歸。
            dispelTriggersBurst: !!e.dispelTriggersBurst,
            clearCasterCdOnBurst: !!e.clearCasterCdOnBurst,
            // 批162(禁近似戰役chunk4 A建, 毒泉拒蜀A3): normalOnly(選填) —— 「只有普通攻擊才
            // 疊加猛毒層數」, 見hit()內dst.settle.layers消費端docstring。省略時零回歸。
            normalOnly: !!e.normalOnly,
            // 批170(種族標籤引擎接線, 毒泉拒蜀B建): attackerTagBonus(選填, 字串種族標籤)——
            // 「我軍異民族武將造成的非普通攻擊傷害同樣會疊加猛毒層數」, 取代批162遺留_todo
            // (該筆_todo唯一阻塞點正是「generals.json缺種族細分類欄位」, 批169已補上g.tags,
            // 本批接線消費)。dst(=tg, 持有猛毒的敵方單位)受到的所有傷害, 攻擊者(hit()內的
            // src)必然是tg的敵對方即「我軍」視角(dst本身是被朵思大王一方施加猛毒的敵人, 任何
            // 打到dst的攻擊天然來自我軍這一側, 無需額外比對「是否同隊」), 故只需查src是否持有
            // 此標籤, 見hit()內dst.settle.layers消費端docstring。省略時維持normalOnly單一
            // 閘門零回歸(密計誅逆等其餘settle用例不受影響, 該欄位恆為undefined)。
            attackerTagBonus: e.attackerTagBonus || null,
          };
          if (TRACE) lg(`　▸ 猛毒·結算傷害 → ${tg.nm}`);
        }
        continue;
      }
      if (k === "redirect") {
        // 批J(禁近似令-transfer轉移族): e.guardFor==="leader" —— 「單次全額代承」模式(古之惡來
        // 「我軍主將即將受到普攻時...隨後為我軍主將承擔此次普通攻擊」), 對稱既有 counter 的
        // guardFor:"leader"(守護式反擊), 但這裡是「代為承受」而非「代為反擊」。不走下方常駐
        // guardian(%分擔每一下直到guardDur到期)的路徑, 改登記進 allies[0].absorbGuards, 由
        // hit() 在主將受普攻時只轉移「這一下」的傷害(不影響後續攻擊), 每回合限觸發1次(見
        // hit() 內 absorbGuards 節流)。與 counterGuards 是兩份獨立清單, 可並存(同一次guardFor
        // 觸發時兩者互不干擾, 各自的 hitFlags 節流鍵不同)。
        if (e.guardFor === "leader") {
          if (allies.length && allies[0].alive) allies[0].absorbGuards.push({ unit: caster, share: e.share ?? 1.0, prob: e.prob ?? 1 });
          continue;
        }
        let guard = caster;
        if (e.guard === "max_force") { for (const a of allies) if (a.alive && (guard === caster || a.eff("force") > guard.eff("force"))) guard = a; }
        // 批J: e.guard==="random_sub" —— 代承者=隨機一位「當下存活」的非主將副將(夢中弒臣
        // 「如果自己為主將，則使隨機副將為自己分擔20%→40%傷害」), 與既有 max_force(取武力
        // 最高) 同層級但改採均勻隨機。若無存活副將(全滅或本隊僅1人), guard 落回 caster 本身
        // ——下方 `a !== guard` 判斷會使 recipients(=[caster], 因 who:"leader" 時 caster 即
        // allies[0])被排除, 天然等同「找不到可轉嫁對象則不轉嫁」(不無中生有), 而非另尋他法
        // 硬湊一個轉嫁對象。此隨機挑選在效果套用當下(戰鬥前2回合首次生效時)決定一次, 之後
        // 隨 guardDur 持續固定, 不逐回合/逐次攻擊重新抽選(與既有 max_force 挑選時機一致)。
        else if (e.guard === "random_sub") {
          const subs = allies.filter(a => a.alive && a !== allies[0]);
          guard = subs.length ? subs[Math.floor(rnd() * subs.length)] : caster;
        }
        // 批166(禁近似戰役chunk8 pass2, 鎮扼防拒A2): e.guard==="prefer_sub_exclude_self" ——
        // 「我軍單體(優先鎖定自身以外的副將)」——與既有random_sub的差異: random_sub的候選池
        // (非主將全體)未排除caster自己(caster若恰為副將, 可能選中自己, 與「自身以外」矛盾)。
        // 三層fallback: (1)副將且非caster的存活者隨機挑一(最貼合「優先...副將」); (2)找不到
        // 時退而求其次, 任何非caster的存活友軍(如caster自己是主將且隊上僅1名副將已陣亡,
        // 仍優先「非自己」這個較弱條件); (3)全隊只剩caster自己存活時別無選擇, 落回caster本身
        // (與random_sub同款「找不到轉嫁對象則不轉嫁」安全側收斂)。
        else if (e.guard === "prefer_sub_exclude_self") {
          const subsExSelf = allies.filter(a => a.alive && a !== allies[0] && a !== caster);
          if (subsExSelf.length) guard = subsExSelf[Math.floor(rnd() * subsExSelf.length)];
          else {
            const anyExSelf = allies.filter(a => a.alive && a !== caster);
            guard = anyExSelf.length ? anyExSelf[Math.floor(rnd() * anyExSelf.length)] : caster;
          }
        }
        // 批G: who 分流(leader/subs) —— 過去無條件對「除guard外的全體allies」套用同一share,
        // 不像其他k類型已支援who:leader(僅index0主將)/who:subs(index0以外副將)分流, 導致
        // 「為副將分擔30%/為主將分擔60%」這類依受益者身份給不同share值的戰法(肉身鐵壁)只能
        // 合併成單一均值近似。省略who(或who:"ally", 向後相容既有全部資料)時維持原行為。
        let recipients;
        if (e.who === "leader") recipients = (allies[0] && allies[0].alive) ? [allies[0]] : [];
        else if (e.who === "subs") recipients = allies.slice(1).filter(a => a.alive);
        else recipients = allies;
        // 批75: e.n(選填) —— 從上方who分流後的recipients池隨機篩選至多e.n人, 對稱全庫既有
        // pickTargets()隨機子集慣例(廬江上甲「並為友軍單體分擔40%傷害」=從隊友池隨機挑1人,
        // 而非無條件套用到整個who分流後的全體——舊版who:"ally"(=省略e.n之既有行為)使護衛
        // 範圍放大成「除guard外全體」, 3人隊時等於2人, 較本文「單體」多近2倍)。省略e.n時維持
        // 原行為(全體套用, 向後相容既有全部redirect資料)。篩選發生在guard/captured排除
        // 「之前」的原始recipients上、篩選時額外過濾掉guard/captured再交給pickTargets, 避免
        // guard本身佔用隨機名額導致實際命中人數少於e.n。
        if (e.n != null) {
          const pool = recipients.filter(a => a.alive && a !== guard && !a.captured);
          recipients = pickTargets(pool, e.n);
        }
        for (const a of recipients) if (a.alive && a !== guard && !a.captured) { a.guardian = guard; a.guardShare = e.share ?? 0.3; a.guardDur = e.dur ?? 99; a.guardNormalOnly = !!e.normalOnly; }  // 讀 e.dur(預設99=近似全程, 向後相容) + e.normalOnly(只代承普攻); 到期由 tick 清除
        if (TRACE) lg(`　▸ ${guard.nm} 代承友軍傷害(分擔${Math.round((e.share ?? 0.3) * 100)}%${e.dur && e.dur < 90 ? `, ${e.dur}回合` : ""})`);
        // 批166(禁近似戰役chunk8 pass2, 鎮扼防拒A3): e.alsoApply(陣列, 選填) —— 「使我軍單體
        // 獲得以下效果: 援護友軍全體, 並進入休整狀態(...)」——援護(redirect)與休整(heal)是
        // 同一次50%骰命中後, 授予「同一位」guard的兩個並列效果, 而非各自獨立擲骰/各自獨立選標
        // (那樣redirect與heal可能選中不同人, 且觸發率各自獨立疊乘)。改在guard確定後,
        // 就地(inline)以guard為caster、原樣沿用本次已通過的判定(不重新擲骰, rateChecked:true)
        // 套用e.alsoApply內的子效果(子效果的who應寫"self", 相對guard而非原caster)。對稱
        // 赴湯蹈火grantRigorous(同一次骰同步授予)/雲聚影從未來redirectPre grant包同族設計,
        // 但這裡是通用陣列而非單一固定子效果, 供redirect族戰法泛用。guard若因找不到候選而落回
        // caster本身(見上方guard選標fallback), alsoApply仍正常套用在caster自己身上(合理: 找不到
        // 別人代承時, 效果理應留在自己身上, 而非憑空消失)。
        if (guard.alive && e.alsoApply && e.alsoApply.length) {
          applyEffects(guard, null, { effects: e.alsoApply, kind: t.kind || "phys", nameZh: t.nameZh }, allies, enemies, { rateChecked: true });
        }
        continue;
      }
      // 批J(禁近似令-transfer轉移族): stealStat —— 偷屬性原語(雁行陣「使我軍統率最低單體
      // 偷取敵軍全體10點統率」)。核心約束: 不能無中生有——從每個victim實際扣除
      // min(欲偷量, victim現有可扣量(=其當下effective值, 不得扣至負數)), 施放者/受益者
      // 只獲得「所有victim實際被扣除量」的加總(而非固定填e.amount, 若victim現有量不足10點
      // 就只能偷到那麼多)。與既有 k:"stat" 的差異: k:"stat" 是無條件疊加, 不檢查/不連動另一方;
      // stealStat 是「一方扣多少, 另一方就恰好收多少」的成對操作, 且扣除量會先被victim現有值
      // 封頂。recipientSel(targetSel準則字串, 見TARGETSEL_KEY)從allies挑受益者, 省略時預設
      // caster本身。
      if (k === "stealStat") {
        // 禁近似令-批K: e.statOptions(陣列) —— 「任一屬性(隨機)」語意(至柔動剛「偷取來源智/
        // 統/速任一屬性」), 每次觸發隨機從陣列選一個屬性欄位, 取代固定只認e.stat單一屬性的
        // 既有近似(過去只能挑一個代表屬性, 現精確表達三選一隨機)。
        // 批97(顧盼生姿重建): e.stats(陣列) —— 「同時偷取多項屬性, 但victim/recipient的隨機
        // 選標只共用同一次」語意, 與e.statOptions(三選一, 每次只挑「一個」)不同: e.stats是
        // 「全部都偷」。若把武力/智力/統率拆成3個各自獨立的stealStat效果條目, 3次各自的
        // victimPool/recipient隨機選標可能各自挑到不同敵軍/不同友軍受益者, 與原文「偷取敵軍
        // [一名]男性武將...給自身和友軍[單體]」單一locked victim+單一locked受益者組合、三維
        // 同時共用同一次選標的語意不符。故victimPool/recipients的選標移到statFields迴圈之外
        // 只跑一次(見下方), 各statField在同一次選標結果上各自跑扣/收。未帶e.stats的既有資料
        // (雁行陣/先登死士/至柔動剛)行為完全不變(仍是單一e.stat或e.statOptions三選一, 包成
        // 單元素陣列後迴圈跑1次, 與舊行為逐位元等價)。
        const statFields = e.stats ? e.stats
          : (e.statOptions ? [e.statOptions[Math.floor(rnd() * e.statOptions.length)]] : [e.stat]);
        // 批114: e.scaleAtPrep時改用lockedScaleOf(prep鎖定, 見svVal同款註解), 取代即時scaleOf
        // ——先登死士/雁行陣/至柔動剛(stealStat族, 見批113附錄清單)若標此旗標, 偷取量本身
        // 「受X屬性影響」的幅度不隨戰鬥中caster屬性浮動重算。未標時零回歸(即時scaleOf)。
        const wantEach = (e.amount ?? 0) * (e.scale ? (e.scaleAtPrep ? lockedScaleOf(caster, e) : scaleOf(caster, e.scale, e.scaleDiv, e.scaleBase)) : 1);
        // 批97: e.recipientSel === "selfAndAlly" —— 受益者=施放者本人(必定)+隨機一名其他
        // 存活友軍(擇一), 對稱全庫既有「自身及友軍單體」近似慣例(who:"ally"+e.n=2, 批23 R13)
        // 但那條路徑是「N人皆隨機從整個ally池挑」(自身未必入選, 3人隊約1/3機率漏掉自身)。
        // 顧盼生姿原文「自身」是definite(必為caster本人), 只有「友軍單體」那位才是indefinite,
        // 此特例值精確表達兩者定語不同(不是兩者都不定), 比套用既有n:2近似更貼合本文。
        let recipients;
        if (e.recipientSel === "selfAndAlly") {
          const others = allies.filter(a => a.alive && a !== caster);
          const pick = others.length ? others[Math.floor(rnd() * others.length)] : null;
          recipients = [caster, pick].filter(u => u && u.alive);
        } else {
          const single = e.recipientSel ? pickByCriterion(allies, e.recipientSel) : caster;
          recipients = (single && single.alive) ? [single] : [];
        }
        if (recipients.length && wantEach > 0) {
          // 禁近似令-批L: e.victimIsTgt —— 受害者精確鎖定「本次反應式事件的另一方」(tgt, 本函式
          // 第2參數, 於onHit()反應式呼叫時=攻擊者src), 對稱既有who==="eventTarget"精確選標
          // 精神但走stealStat自己的early-return targeting(在general dests/who解析區塊之前
          // 就continue掉, 不經過那條pipeline), 故不能複用opt.evtTarget(那是給victim/dst本身
          // 用的, 見onHitFor的evtTarget:dst)。先登死士「偷取其[攻擊者]10.5→21點統率」需要
          // 精確鎖定攻擊者本人, 而非既有victimPool(enemies全體)。
          let victimPool = e.victimIsTgt ? (tgt && tgt.alive ? [tgt] : []) : (e.who === "ally" ? allies : enemies).filter(x => x.alive);
          // 禁近似令-批L: e.ifStatCompare —— stealStat有自己的targeting早退路徑(不經過通用
          // dests區塊的既有ifStatCompare過濾, 見該區塊「if (e.ifStatCompare) dests = ...」),
          // 故在此局部重新套用同一個statCompareOk()比較, 語意與通用路徑完全一致(ref=caster,
          // target=victim逐一比對)。先登死士「若兵力百分比低於攻擊者」= stat:"hpPct",op:"lt"。
          if (e.ifStatCompare) victimPool = victimPool.filter(v => statCompareOk(caster, v, allies, e.ifStatCompare));
          // 批97: e.victimGender —— 受害者性別過濾(顧盼生姿「敵軍一名[男性]武將」), 對稱既有
          // e.ifGender(施放者自身性別的binary開關, 整段效果是否生效)但這是victim側池過濾:
          // victimPool先篩出符合性別者, 若該性別敵軍當下不存在, victimPool變空陣列, 本次
          // 偷取對每個statField都會total=0(不觸發任何扣/收), 精確對應「無目標不觸發」語意
          // (而非退化為對任意性別都生效的寬鬆近似)。
          if (e.victimGender) {
            const gmap = { "男": "Male", "女": "Female", male: "Male", female: "Female", Male: "Male", Female: "Female" };
            const want = gmap[e.victimGender] || e.victimGender;
            victimPool = victimPool.filter(v => (gmap[(v.g && v.g.gender) || ""] || ((v.g && v.g.gender) || "")) === want);
          }
          // 批175(SP劉曄計定謀決改版): e.victimSel(targetSel準則字串, 對稱既有e.recipientSel
          // 走pickByCriterion) —— 「偷取敵軍智力最高武將」/「偷取敵軍武力最高武將」需要victim
          // 側精確鎖定「(可能已被ifStatCompare/victimGender篩過的)victimPool中準則最高/低者
          // 單體」, 而非既有「全體都各自貢獻」(雁行陣)或「隨機N名」(victimN, 顧盼生姿)語意。
          // pickByCriterion支援maxIntel/maxForce等既有準則字串(見TARGETSEL表), 找不到候選
          // (victimPool篩選後為空)時victimPool塌縮為空陣列, 本次偷取total=0不觸發, 與既有
          // victimGender「無目標不觸發」語意一致, 不無中生有。
          if (e.victimSel) { const one = pickByCriterion(victimPool, e.victimSel); victimPool = (one && one.alive) ? [one] : []; }
          // 批97: e.victimN —— 「敵軍[一名]武將」單體語意: 從(可能已被victimGender篩過的)
          // victimPool隨機挑e.victimN名, 取代既有「victimPool內全員都各自貢獻」的全體語意
          // (雁行陣「敵軍全體」)。未帶e.victimN的既有資料維持原行為(零回歸)。
          if (e.victimN != null) victimPool = pickTargets(victimPool, e.victimN);
          // 禁近似令-批L: resolveMaxStack —— 「可疊加4次;若麴義統領則可疊加5次」, 見其定義註解。
          const ms = resolveMaxStack(caster, e, allies);
          for (const statField of statFields) {
            // 禁近似令-批L: maxStack封頂時「雙方都不記帳」——先檢查受益者這一側是否已達上限,
            // 若已封頂則整次偷取視為no-op(僅刷新雙方既有同src疊層的dur, 不再產生新的扣/收記錄),
            // 避免「受害者被扣但受益者因pushStatAdd內部封頂靜默no-op收不到」的無中生有bug。
            // 批97: 推廣至recipients(可能多名)——逐一檢查各recipient是否已達上限, 篩出仍可
            // 收益的子集(creditable); 只有全員(自身+友軍)都已封頂時才整次no-op(自身/友軍疊層
            // 進度可能不同步, 一方封頂不應阻擋另一方繼續收益)。
            let creditable = recipients;
            if (ms != null) {
              creditable = recipients.filter(r => r.statAdds.filter(a => a[0] === statField && a[3] === src).length < ms);
              if (!creditable.length) {
                for (const r of recipients) for (const a of r.statAdds) if (a[0] === statField && a[3] === src) a[2] = Math.max(a[2], e.dur ?? 1);
                for (const v of victimPool) for (const a of v.statAdds) if (a[0] === statField && a[3] === src) a[2] = Math.max(a[2], e.dur ?? 1);
                continue;
              }
            }
            let total = 0;
            for (const v of victimPool) {
              const avail = Math.max(0, v.eff(statField));
              const actual = Math.min(wantEach, avail);
              if (actual > 0) { v.pushStatAdd(statField, -actual, e.dur ?? 1, src, undefined, ms); total += actual; }
            }
            if (total > 0) {
              // 批97: total(單一victimPool扣除量之和)「複製」授予creditable內每一位recipient
              // (而非均分)——對應顧盼生姿「給自身和友軍單體」語意(兩者各自拿到完整偷取量,
              // 非"作為共享池由兩人分食")。
              for (const r of creditable) {
                r.pushStatAdd(statField, total, e.dur ?? 1, src, undefined, ms);
                if (TRACE) lg(`　▸ ${r.nm} 偷取${STAT_ZH[statField] || statField} +${total.toFixed(1)}(來源實際扣除量之和, 不無中生有; 同批複製授予多名受益者)`);
              }
            }
          }
        }
        continue;
      }
      // 批J: transferMitig —— 把「敵方(或指定來源側)當下實際持有的正向mitig(傷害降低)buff
      // 實例」整個搬到我方(或指定去向側)隨機一人身上(雁行陣「轉移傷害降低: 將敵軍隨機武將的
      // 傷害降低效果轉移至我軍隨機武將」)。若來源側當下沒有任何人持有這樣的buff, 不觸發(轉移
      // 0, 不無中生有, 不得無來源憑空生出一份mitig buff給接收方)。轉移=移動(從來源陣列真的
      // splice移除該實例)而非複製, val照抄來源實例原值, dur改用e.dur(對應原文「持續1回合」,
      // 非沿用來源剩餘時長)。
      if (k === "transferMitig") {
        const fromPool = (e.from === "ally" ? allies : enemies).filter(x => x.alive);
        const toPool = (e.to === "ally" ? allies : enemies).filter(x => x.alive);
        const candidates = [];
        for (const u of fromPool) for (const a of u.adds) if (a[0] === "mitig" && a[1] > 0) candidates.push({ unit: u, entry: a });
        if (candidates.length && toPool.length) {
          const pick = candidates[Math.floor(rnd() * candidates.length)];
          const dest = toPool[Math.floor(rnd() * toPool.length)];
          pick.unit.adds.splice(pick.unit.adds.indexOf(pick.entry), 1);
          dest.pushAdd("mitig", pick.entry[1], e.dur ?? 1, src);
          if (TRACE) lg(`　▸ 轉移傷害降低: ${pick.unit.nm} → ${dest.nm}(減傷${Math.round(pick.entry[1] * 100)}%)`);
        }
        continue;
      }
      // 批J: transferDebuff —— 把「我方(或指定來源側)群體當下實際持有的負面狀態」隨機挑
      // e.n~e.nMax種「不同種類」(而非同種類的多個實例)整個搬到敵方(或指定去向側)隨機單位身上
      // (雁行陣「轉移負面狀態: 將友軍群體隨機1-2種負面狀態轉移至隨機敵軍」)。與現有dispelUnit
      // 共用同一套「什麼算負面狀態」分類(負值amp/mitig、mult<1的mods、負值statAdds、dot、
      // stun/silence/disarm/chaos/healblock/fakeReport/ambush/huchen), 確保口徑一致不新開
      // 一套分類標準。若來源側當下完全沒有負面狀態, 轉移0種(不無中生有); 若只有1種可轉移即使
      // e.nMax要求2種也只轉移現有的那1種(轉移量=來源實際擁有量, 不硬湊到位)。
      if (k === "transferDebuff") {
        const fromPool = (e.from === "enemy" ? enemies : allies).filter(x => x.alive);
        const toPool = (e.to === "enemy" ? enemies : allies).filter(x => x.alive);
        const tokens = collectDebuffTokens(fromPool);
        if (tokens.length && toPool.length) {
          const kinds = [...new Set(tokens.map(x => x.kind))];
          const wantN = e.nMax != null ? (e.n ?? 1) + Math.floor(rnd() * (e.nMax - (e.n ?? 1) + 1)) : (e.n ?? 1);
          const chosenKinds = pickN(kinds, Math.min(wantN, kinds.length));
          for (const kd of chosenKinds) {
            const matches = tokens.filter(x => x.kind === kd);
            const tok = matches[Math.floor(rnd() * matches.length)];
            const dest = toPool[Math.floor(rnd() * toPool.length)];
            tok.move(dest, e.dur ?? 1);
            if (TRACE) lg(`　▸ 轉移負面狀態(${kd}): ${tok.unit.nm} → ${dest.nm}`);
          }
        }
        continue;
      }
      // 批52j: capture(捕獲, 暗箭難防) —— 已有則 altCoef 直傷; 否則 rate 捕獲(不可淨化)
      if (k === "capture") {
        const captives = enemies.filter(x => x.alive && x.captured > 0);
        if (captives.length) {
          const v = captives[0], coef = e.altCoef ?? 5.3;
          hit(caster, v, coef, e.kind || t.kind || "phys", false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, true, undefined, undefined, effectSrcName(t, e) || t.nameZh, !!t.native);  // 批159: isNative透傳(功不唐捐 nativeOnly)
          if (TRACE) lg(`　▸ 捕獲已存在 → ${v.nm} 追加兵刃${Math.round(coef * 100)}%`);
        } else {
          let r = e.rate ?? 1;
          if (e.scale) r = Math.min(1, r * rateScaleOf(caster, e.scale, e.scaleDiv));
          if (opt.rateChecked || rnd() < r) {
            const pool = enemies.filter(x => x.alive && !x.captured);
            const destsC = pickTargets(pool, e.n || 1);
            const dur = e.dur ?? 2;
            for (const u of destsC) {
              u.captured = Math.max(u.captured, dur);
              u.healblock = Math.max(u.healblock, dur);
              if (TRACE) lg(`　▸ ${u.nm} 被捕獲(${dur}回合, 不可淨化)`);
            }
          }
        }
        continue;
      }
      // 禁近似令-批K: armConsume(once_consumable族施放端) —— 武裝一份一次性追加觸發資格
      // (見 Unit 建構式 this.armedConsume 註解/e.ifArmed 頂層閘門/k==="strike"消費端)。
      if (k === "armConsume") {
        const whoAC = e.who || "self";
        const destsAC = whoAC === "self" ? (caster.alive ? [caster] : []) : allies.filter(a => a.alive);
        for (const uu of destsAC) { uu.armedConsume = { active: true }; if (TRACE) lg(`　▸ ${uu.nm} 取得下次隊友發動主動戰法後的追加觸發資格`); }
        continue;
      }
      // 批125新原語族(對稱sgz.py applyEffects()同名6分支, 逐行移植——此前JS完全缺席這6個k,
      // applyEffects從armConsume直接落到strike, 帶這些k的效果在prep階段被無聲當成raw k名
      // 顯示、實際機制從未執行, 見批125診斷trace「▸ lockFocus → 李典」「▸ duel → 呂布、
      // 曹仁、于禁」這類generic fallback行)。
      // lockFocus(虎痴): 每回合鎖定一名敵軍為focusTarget, 持有者對其造成的傷害額外增傷
      // ampVsLock(見damage()內amp計算新增判斷式)。無e.who/e.n篩選(對稱sgz.py: 固定從全體
      // 存活敵軍中隨機挑一人, 不讀e.who/e.n)。
      if (k === "lockFocus") {
        const pool = enemies.filter(x => x.alive);
        if (pool.length) {
          caster.focusTarget = pool[Math.floor(rnd() * pool.length)];
          caster.ampVsLock = Number(e.ampVsLock) || 0;
          if (TRACE) lg(`　▸ ${caster.nm} 鎖定 ${caster.focusTarget.nm}（對其攻擊額外增傷${Math.round(caster.ampVsLock * 100)}%）`);
        }
        continue;
      }
      // duel(天下無雙): 對敵軍單體發起決鬥, 雙方各自輪流做一次真實普通攻擊(do_normal_attack,
      // 非重新選標的獨立傷害段), 決鬥期間雙方按e.immune清單暫時清除disarm/stun, 結束後還原
      // (對稱sgz.py: 不強制雙方鎖定互打對方, 各自沿用do_normal_attack既有隨機選標, 見
      // tactics_parsed.json天下無雙_todo誠實揭露的殘留近似)。e.first(可選, "self"預設/
      // "enemy")決定每一輪誰先攻——現行全庫資料唯一值為"self", enemy分支為批125新增的真實
      // 讀值分支(取代先前寫死self先攻), 零回歸。e.allowSplash無獨立閘門: doNormalAttack()
      // 本身若持有者帶splash加成即自動觸發, 不受此欄位開關(現行資料唯一值true, 語意上已
      // 恆真, 非缺口, 見tactics_parsed.json同戰法_todo揭露)。
      if (k === "duel") {
        const tgtD = (tgt && tgt.alive) ? tgt : (enemies.length ? pickTargets(enemies, 1)[0] : null);
        if (tgtD) {
          const rd = e.rounds ?? 3;
          const saved = [];
          for (const uu of [caster, tgtD]) {
            saved.push([uu, uu.disarm, uu.stun]);
            if ((e.immune || []).includes("disarm")) uu.disarm = 0;
            if ((e.immune || []).includes("stun")) uu.stun = 0;
          }
          const firstEnemy = e.first === "enemy";  // 批125(R9補實作): 真正讀值, 取代先前寫死self先攻
          // 批145(重啟檢查戰役chunk1): 補傳forcedTgt(doNormalAttack簽名第9參數, 見其定義
          // 「forcedTgt優先」註解) —— 過去兩側呼叫皆未傳第9參數, 使雙方各自走pickTargetChaos()
          // 獨立隨機選標(3v3以上混戰時, caster/tgtD這rd輪實際各打到誰皆為隨機, 非鎖定彼此互
          // 打), 與原文「雙方輪流向對方普通攻擊」的「向對方」字面語意不符(舊_todo(批125)誠實
          // 揭露此殘留近似)。forcedTgt在對方存活時優先於隨機選標(doNormalAttack內
          // `let tgt = (forcedTgt && forcedTgt.alive) ? forcedTgt : pickTargetChaos(...)`),
          // 使caster攻擊時強制打tgtD、tgtD攻擊時強制打caster, 精確表達「向對方」。
          for (let i = 0; i < rd; i++) {
            if (!firstEnemy) {
              if (caster.alive && tgtD.alive) doNormalAttack(caster, allies, enemies, undefined, undefined, undefined, true, !!e.allowCharge, tgtD);
              if (caster.alive && tgtD.alive) doNormalAttack(tgtD, enemies, allies, undefined, undefined, undefined, true, !!e.allowCharge, caster);
            } else {
              if (caster.alive && tgtD.alive) doNormalAttack(tgtD, enemies, allies, undefined, undefined, undefined, true, !!e.allowCharge, caster);
              if (caster.alive && tgtD.alive) doNormalAttack(caster, allies, enemies, undefined, undefined, undefined, true, !!e.allowCharge, tgtD);
            }
          }
          for (const [uu, d, s] of saved) { uu.disarm = d; uu.stun = s; }
        }
        continue;
      }
      // armNormalFollow(槍舞如風): 武裝「本回合普攻後追加一次攻擊+具名疊層」的一次性標記,
      // 消費端見doNormalAttack()內!u.noBasicAttack區塊之後的新增段落。
      if (k === "armNormalFollow") {
        caster.armNormalFollow = {
          coef: e.coef ?? 2.4, kind: e.kind || "phys",
          stackName: e.stackName || "掠陣", onStackMax: e.onStackMax ?? 2,
          onMaxStat: e.onMaxStat || null,
        };
        if (TRACE) lg(`　▸ ${caster.nm} 取得本回合普攻後追加攻擊資格〔${caster.armNormalFollow.stackName}〕`);
        continue;
      }
      // either(鷹視狼顧): 二選一隨機執行choices陣列其中一個子效果(對稱既有e.eitherK的k值
      // 擇一, 但這裡是「整個子效果物件」擇一, 子效果可自帶val/dur/stackKey等, 遞迴呼叫
      // applyEffects, 沿用本次呼叫的rateChecked語意——本k本身通常已被everyRound+e.rate的
      // 外層擲骰放行過, 子效果不應再重複擲骰; 轉發opt.reactive/opt.evtTarget供子效果若帶
      // e.when.on使用)。
      if (k === "either") {
        const ch = e.choices || [];
        if (ch.length) {
          const pick = ch[Math.floor(rnd() * ch.length)];
          applyEffects(caster, tgt, { effects: [pick], kind: t.kind || "phys", nameZh: t.nameZh },
            allies, enemies, { rateChecked: true, reactive: opt.reactive, evtTarget: opt.evtTarget });
        }
        continue;
      }
      // 批165(禁近似戰役chunk7 pass2, 臻於至善A1新原語): statDoubleChance —— 「每回合X%機率
      // (受相應屬性影響, 各自獨立判定)使該屬性上升效果倍增(持續1回合)」。who:"self"早退分支
      // (不進dests迴圈, 對稱either/armNormalFollow既有寫法), 需與e.everyRound搭配(母戰法5個
      // 效果各自獨立everyRound+e.rate+e.rateScale=自身該維, 見上方通用eRate前置區塊, 已含
      // rateScale處理, 走到此處代表本次判定已通過)。e.stat=要翻倍的那個基礎stat效果對應的
      // 屬性欄位; e.baseAdd=該基礎stat效果本身的平加量(對應臻於至善「四維/魅力+18→36」滿級
      // flat add, 見wiki原文「18→36上昇」不帶%記號, 與同段「毎ターン18%→36%の確率」明確帶%
      // 形成對比, 判讀為絕對數值平加而非乘算%——資料撰寫時與對應k=="stat"+e.add效果保持同值)。
      // 「翻倍」對flat add族是單純再加一次同量(v=base+base=2×base, 平加天然疊加, 不像mult
      // 需要換算比例)——用**不同src**(附加"_dbl_"尾碼)的第二筆pushStatAdd達成, 不可與基礎
      // add共用同一個src(push_stat_add同stat+同src會filter-then-push覆蓋掉基礎的99回合常駐
      // 平加, 誤用會被錯誤截斷成只剩1回合)。
      if (k === "statDoubleChance") {
        if (caster.alive) {
          const statField165 = resolveStatField(caster, e.stat);
          const addAmt165 = e.baseAdd != null ? e.baseAdd : 0;
          if (addAmt165) caster.pushStatAdd(statField165, addAmt165, e.dur ?? 1, (src || t.nameZh || "?") + "_dbl_" + statField165, attrFlags || undefined);
          if (TRACE) lg(`　▸ ${caster.nm} ${STAT_ZH[statField165] || statField165}提升效果本回合翻倍`);
        }
        continue;
      }
      // extendAllyAppliedDebuff(監統震軍): 對evt_target(本次「友軍施加負面」事件裡被施加負面
      // 的那個敵人, 見when.on:"debuffed"反應式派發端補傳)身上所有CTRL/dot的剩餘回合數+val
      // (簡化: 對稱sgz.py同名分支, 逐一延長CTRL欄位與dots陣列的dur, 非新建「debuff剩餘回合
      // 延長」通用原語, 範圍收斂在本k專屬)。
      if (k === "extendAllyAppliedDebuff") {
        const evtT = opt.evtTarget;
        if (evtT && evtT.alive) {
          const addVal = Number(e.val) || 1;
          // 批163(禁近似戰役chunk5 pass2, 監統震軍A1): 原文「混亂與偽報狀態不適用」——移除
          // chaos(混亂), 偽報(fakeReportDur)本就從未在此列表內(獨立u.fakeReportDur欄位,
          // 非CTRL類延長對象), 過去只有chaos一項真正需要排除的殘留缺口。
          for (const fld of ["stun", "silence", "disarm", "healblock"]) {
            if ((evtT[fld] || 0) > 0) evtT[fld] = evtT[fld] + addVal;
          }
          for (const d of evtT.dots) {
            if (d.length > 1 && typeof d[1] === "number") d[1] = d[1] + addVal;
          }
          if (TRACE) lg(`　▸ ${caster.nm} 延長 ${evtT.nm} 身上負面狀態 ${addVal} 回合`);
        }
        continue;
      }
      // normalLock(陷陣突襲): 標記「普攻時以rate機率強制鎖定敵方主將」, 消費端見
      // doNormalAttack()選標之前的新增段落。e.ifLeader(本k專屬手動檢查, 對稱sgz.py: ifLeader
      // 為全域已知欄位但只在「dests泛化路徑」生效, early-continue的本k繞過該路徑, 需自行
      // 檢查)——只有施放者恰為隊伍主將(allies[0])時才武裝此標記。
      if (k === "normalLock") {
        if (e.ifLeader && !isLeaderCtx(caster, allies)) { continue; }  // 批163: 潛龍陣treatAsLeaderForEffects放行
        // 批146: scale/scaleDiv透傳(見doNormalAttack()消費端, 槊血縱橫「受武力影響」首次使用)。
        caster.normalLock = { rate: e.rate ?? 0.68, target: e.target || "enemyLeader", scale: e.scale, scaleDiv: e.scaleDiv };
        if (TRACE) lg(`　▸ ${caster.nm} 普攻將有${Math.round((caster.normalLock.rate) * 100)}%機率鎖定敵方主將`);
        continue;
      }
      // 禁近似令-批K: strike(once_consumable族消費端) —— 由 e.ifArmed 頂層閘門(見上方)確保
      // 只有 caster.armedConsume.active 為真才會執行到這裡, 對敵軍(targetSel 準則或隨機單體)
      // 造成一次即時傷害後消耗掉這份資格(十二奇策「並使其下次發動主動戰法後,對敵軍單體造成
      // 謀略攻擊」——與戰法頂層coef段的差異: 頂層coef是「本戰法自己發動當下」的傷害, 這裡是
      // 「buff生效期間, 我軍任一人(含自己)下一次成功發動主動戰法」時才觸發的延遲、單次消耗
      // 傷害, 兩者時機完全不同, 不可能用同一個頂層coef欄位表達)。
      if (k === "strike") {
        // 禁近似令-批K: e.sameTarget(true) —— 沿用本次applyEffects呼叫傳入的tgt(通常=本
        // 戰法主段/disarm等狀態效果剛剛命中的同一人), 而非重新targetSel/隨機選(驍健神行
        // 「如果目標已經被繳械則造成兵刃攻擊」——需要與effects陣列內排在前面的disarm效果
        // 精確命中同一人, 且靠陣列內順序執行, 使disarm先於本段套用完成)。e.ifTargetHas
        // (可選) —— 只在該目標已符合狀態時才出手(取代extraHits版「傷害在施加繳械前判定」
        // 的執行順序缺陷: extraHits與effects是兩個獨立陣列, fireExtraHits在本戰法effects
        // 套用之前就已執行完畢, 無法讀到「本次」才剛套用的disarm; 改成effects陣列內的
        // sameTarget+ifTargetHas, 陣列本身依序執行, 天然解決了先後次序問題)。
        const poolS = enemies.filter(x => x.alive);
        let v;
        if (e.sameTarget) { v = (tgt && tgt.alive) ? tgt : null; if (v && e.ifTargetHas && !targetHas(v, e.ifTargetHas)) v = null; }
        else if (e.targetSel) { v = pickByCriterion(enemies, e.targetSel); if (v && e.ifTargetHas && !targetHas(v, e.ifTargetHas)) v = null; }
        else {
          // 無雙CO批2修復: 隨機選標分支改「filter-then-pick」(對稱批B頂層模組註解的既有原則,
          // 見gatePool) —— 過去先從poolS隨機挑1個才用ifTargetHas事後過濾, 若隨機挑中不合格
          // 目標會直接判定「這次沒有合格目標」(v=null, 本次不出手), 即使池中另有合格目標也
          // 白白錯過(與批B修正的「先隨機挑、挑完才過濾」同一種bug形狀)。純潔之花(CO小喬)
          // 「對處於混亂,計窮,灼燒狀態的敵軍」需要在有合格目標時精確命中(而非看運氣命中),
          // 改為先用ifTargetHas過濾出合格池, 再從合格池隨機挑。無ifTargetHas時完全維持原行為
          // (向後相容; 全庫目前唯一既有用例驍健神行用sameTarget分支, 不受此改動影響)。
          const gated = e.ifTargetHas ? poolS.filter(x => targetHas(x, e.ifTargetHas)) : poolS;
          v = gated.length ? gated[Math.floor(rnd() * gated.length)] : null;
        }
        if (v) {
          // 批76: e.scale(可選) —— strike過去完全不讀/不乘scaleOf(驍健神行「受速度影響」等
          // 「受X屬性影響」修飾語缺口), kind:phys/intel本身的攻防差已內建武力/智力(見damage()),
          // 但「速度」等非kind預設載體屬性需要額外scale縮放係數才能表達, 對稱amp/heal等效果
          // 早已支援的e.scale*scaleOf()寫法補上, 無e.scale時scaleOf()回傳1(零回歸既有全部
          // strike用例)。
          const strikeCoef = (e.coef ?? 1) * (e.scale ? scaleOf(caster, e.scale, e.scaleDiv) : 1);
          hit(caster, v, strikeCoef, e.kind || t.kind || "intel", false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, undefined, undefined, undefined, effectSrcName(t, e) || t.nameZh);
          if (TRACE) lg(`　▸ ${caster.nm} 觸發追加攻擊 → ${v.nm}`);
          // 無雙CO批2新原語: e.thenAmp —— strike命中後, 對同一個v(剛被打的那個目標)額外套用
          // 一段amp debuff(降低其造成的傷害), 與傷害本身atomic綁定同一目標、同一次觸發(不像
          // 另開一個independent的k=="amp"效果段那樣需要sameTargets+opt.mainHitTgts跨呼叫
          // 共享機制才能命中同一人——strike的反應式派發路徑(activeFiredEffectTacs, 見
          // fight()主迴圈)每個效果各自獨立呼叫一次applyEffects(), 彼此的opt.mainHitTgts不
          // 共享, sameTargets在此context下無法跨越兩個effects物件銜接, 故改在strike內部直接
          // fused處理, 保證同一次骰=同一個目標=傷害+debuff同時發生或同時不發生)。純潔之花
          // (CO小喬)「並使其造成的傷害降低30%(受武力影響), 持續1回合」首次使用。
          if (e.thenAmp) {
            const ta = e.thenAmp;
            const rawVal = ta.val ?? 0;
            const tv = ta.scale ? Math.max(-SCALE_CLAMP, Math.min(SCALE_CLAMP, rawVal * scaleOf(caster, ta.scale, ta.scaleDiv))) : rawVal;
            v.pushAdd("amp", tv, ta.dur ?? 1, src ? src + ":thenAmp" : "thenAmp");
            if (TRACE) lg(`　▸ ${v.nm} 造成的傷害降低${Math.round(Math.abs(tv) * 100)}%（來自${caster.nm}追加效果, ${ta.dur ?? 1}回合）`);
          }
        }
        if (e.ifArmed) caster.armedConsume = null;
        continue;
      }
      // 批A(11筆高嚴重重建): chargeConsume —— 「可消耗資源池」的消耗端(死戰不退「普攻後,有50%
      // 機率(受武力影響)消耗一層蓄威造成一次兵刃傷害,觸發後可繼續判定,每次觸發後機率降低8%,
      // 每回合最多觸發5次」)。掛在 when:{on:"dealtDamage",normalOnly:true} 反應式(普攻確實
      // 命中造成傷害後), caster 即普攻的發動者本身。遞迴鏈式判定: 首次機率 e.rate(受
      // e.scale/e.scaleDiv縮放, 對應「受武力影響」), 每次成功消耗1層+造成e.coef傷害給隨機
      // 敵軍單體, 機率遞減 e.decayPer(預設0.08), 直到(a)未命中 或(b)蓄威層數耗盡 或(c)本回合
      // 已觸發次數達 e.maxChain(預設5, 讀 caster.chargeConsumedThisAtk 計數, 見下方「本次進入
      // 即歸零」)為止。與既有反應式k的「單次判定」慣例不同, 這是本效果自己內部的
      // while迴圈鏈式判定(因為「觸發後可繼續判定」的語意本身就是同一個事件裡的連鎖反應,
      // 非跨事件的重複觸發)。
      // 批162(禁近似戰役chunk4 A建, 死戰不退A1): 原文「每次普攻後最多觸發5次」——計數單位是
      // 「這一次普攻」, 非「這一回合」。舊版chargeConsumedThisRound於fight()主迴圈每回合開始
      // 才歸零一次, 若持有者同一回合內普攻2次以上(如連擊/額外普攻造成多次dealtDamage事件),
      // 5次額度會被同回合內所有普攻共用(較原文寬鬆的反向: 較原文嚴格, 第2次普攻能觸發的次數
      // 被第1次普攻擠壓)。改為caster.chargeConsumedThisAtk, 於本k段每次反應式進入(即每次
      // dealtDamage+normalOnly事件, 對應「一次普攻」)當下立即歸零, 使5次上限精確限定在單一
      // 普攻事件內的鏈式判定, 同回合內多次普攻各自獨立擁有滿額5次。
      if (k === "chargeConsume") {
        if (!caster.charge || caster.charge.n <= 0) { continue; }
        caster.chargeConsumedThisAtk = 0;
        let curRate = e.rate ?? 0.5;
        if (e.scale) curRate *= rateScaleOf(caster, e.scale, e.scaleDiv);
        const decayPer = e.decayPer ?? 0.08;
        const maxChain = e.maxChain ?? 5;
        let chained = 0;
        // opt.rateChecked: 外層 dealtDamageFor 的效果級派發(見 2196 行 evRate/rnd() 判斷)已經
        // 用 e.rate 擲過一次骰才呼叫到這裡(對稱capture的opt.rateChecked慣例)——若已檢查過,
        // 第一層視為「首次判定已經命中」直接consume, 不再重擲一次(避免雙重擲骰造成機率減半);
        // 若未經檢查(如測試腳本直接呼叫), 則第一層也要自行擲骰(rnd() < curRate)。
        let firstIteration = true;
        while (caster.charge.n > 0 && caster.chargeConsumedThisAtk < maxChain) {
          const hitThis = (firstIteration && opt.rateChecked) ? true : rnd() < Math.max(0, curRate);
          firstIteration = false;
          if (!hitThis) break;
          caster.charge.n -= 1;
          caster.chargeConsumedThisAtk += 1;
          chained += 1;
          const pool = enemies.filter(x => x.alive);
          const v = pool.length ? pool[Math.floor(rnd() * pool.length)] : null;
          if (v) {
            // 批107: 首層已由外層dealtDamage反應式派發點計過一次「發動」(見dealtDamageFor()),
            // 第2層起是本效果內部鏈式判定自行延伸的額外觸發, 各自獨立計一次。
            if (chained >= 2) statFire(caster, effectSrcName(t, e) || t.nameZh);
            hit(caster, v, e.coef ?? 1, e.kind || t.kind || "phys", false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, true, undefined, undefined, effectSrcName(t, e) || t.nameZh, !!t.native);  // 批159: isNative透傳(功不唐捐 nativeOnly)
            if (TRACE) lg(`　▸ ${caster.nm} 消耗蓄威第${chained}層 → ${v.nm} 兵刃傷害(${Math.round((e.coef ?? 1) * 100)}%)（剩餘蓄威${caster.charge.n}層, 本次普攻已觸發${caster.chargeConsumedThisAtk}/${maxChain}次）`);
          }
          curRate -= decayPer;
        }
        continue;
      }
      // 無雙CO批3新原語: shanrang(受禪) —— 「事件計數器+閾值質變」複合原語(受禪稱帝), 掛在
      // when:{on:"activeFired", who:"ally"} 反應式(友軍發動主動戰法時觸發, 沿用既有
      // activeFired 廣播管線; e.rate=0.48 已由 activeFiredFor() 效果級派發擲過骰(見其呼叫端
      // rateChecked:true), 這裡不重擲)。opt.evtTarget = 本次事件實際發動主動戰法的那個友軍
      // (見 activeFiredFor() 效果級派發新增的 evtTarget 補傳, 對稱既有 onHit/dealtDamage 的
      // eventTarget 慣例)。「友軍」語意排除自身觸發自己(who:"ally"廣播天然含持有者自己, 見
      // activeFiredFor() 既有 alliesOf(u) 含u本身慣例——但本戰法「友軍(2人)」明確指其他隊友,
      // 非自身, 故在此另加 opt.evtTarget===caster 的排除判斷, 範圍收斂在本k專屬, 不新增全域
      // when欄位)。
      if (k === "shanrang") {
        const firer = opt.evtTarget;
        if (!firer || firer === caster || !firer.alive || !caster.alive) continue;
        // user權威裁決(2026-07-13, 取代原「稱帝後重新累積可再稱帝」的擇一詮釋): 「稱帝之後
        // 就不會再稱帝了, 意思是只稱帝一次」——立魏稱帝整場最多觸發一次(非週期制)。稱帝後
        // (caster.liWeiChengdiCount>0, 即已呼叫過 fireLiWeiChengdi 至少一次)受禪完全停止
        // 觸發: 不再累積計數、不再複製屬性、主將 leaderMitig 亦隨之自然停止(因 leaderMitig
        // 只在受禪實際觸發時才套用, 受禪不再觸發, mitig 自然不再重新套用, 不需要另外的停止
        // 開關)。與擊殺retrigger(見 fireLiWeiChengdi 內部 while 迴圈)不衝突——那是「同一次」
        // 稱帝事件內的連鎖(擊殺→整套再執行一次, 仍在同一次 fireLiWeiChengdi() 呼叫內完成,
        // 不會被此處的一次性閘門攔下), 不是開啟第二輪受禪累積週期。
        if (caster.liWeiChengdiCount > 0) continue;
        caster.shanrangCount = (caster.shanrangCount || 0) + 1;
        // 「獲得友軍單體16%的屬性」——複製(非偷取: firer 自身數值不扣減, 與既有 k=="stealStat"
        // 的「一方扣多少另一方就恰好收多少」語意不同, 這裡是單純複製一份百分比快照)firer 當下
        // 四維(force/intel/command/speed, 對齊既有 stat:"all" 的四維定義, 不含魅力)的 e.pct
        // (預設0.16), 累加(pushStatAdd 同 src+maxStack封頂, 對稱既有「同一戰法名同來源疊N層」
        // 慣例)到 caster 自身, 持續到戰鬥結束(dur:99), 每次「受禪」皆疊加一份(不刷新覆蓋前
        // 一份, 因每次呼叫皆用同一個src「累加」語意, 貼合本文「累加, 持續到戰鬥結束」)。
        // maxStack 上限(預設20)為技術性防禦值——48%機率×最多2名隊友×8回合理論觸發次數遠低於
        // 此, 純防禦, 非文本規則, 已誠實揭露。
        const pct = e.pct ?? 0.16;
        const statFields = e.stats || ["force", "intel", "command", "speed"];
        for (const stF of statFields) {
          const amt = firer.eff(stF) * pct;
          if (amt > 0) caster.pushStatAdd(stF, amt, 99, src || "受禪", undefined, e.maxStack ?? 20);
        }
        if (TRACE) lg(`　▸ ${caster.nm}「受禪」第${caster.shanrangCount}次(來自${firer.nm}, 獲得其單體${Math.round(pct * 100)}%屬性)`);
        // 「自身為主將時, 觸發受禪時, 我方全體受到的傷害降低12%(受智力影響), 持續2回合」——
        // 每次受禪皆套用(含第3次「同時」達門檻觸發稱帝的那一次, 兩者不互斥, 皆是「受禪」),
        // dur:2覆蓋刷新(同源pushAdd預設語意, 每次受禪重新刷新成2回合, 非疊加)。
        const isLeaderNow = isLeaderCtx(caster, allies);  // 批163: 潛龍陣treatAsLeaderForEffects放行
        if (isLeaderNow && e.leaderMitig) {
          const lm = e.leaderMitig;
          const rawMv = lm.val ?? 0.12;
          const mv = lm.scale ? Math.max(-SCALE_CLAMP, Math.min(SCALE_CLAMP, rawMv * scaleOf(caster, lm.scale, lm.scaleDiv))) : rawMv;
          for (const a of allies) if (a.alive) a.pushAdd("mitig", mv, lm.dur ?? 2, (src || "受禪") + ":主將減傷");
          if (TRACE) lg(`　▸ ${caster.nm}為主將, 觸發受禪 → 我方全體減傷${Math.round(mv * 100)}%(${lm.dur ?? 2}回合)`);
        }
        // 「第三次「受禪」時, 觸發「立魏稱帝」效果」——達 e.threshold(預設3)即質變。user權威
        // 裁決: 整場僅此一次, 不歸零計數器重新開始(counter 維持在 threshold 或以上, 純供
        // debug/驗證觀察「曾經累積到多少」, 不影響任何後續行為——後續受禪已被本效果最頂端
        // 的 liWeiChengdiCount>0 閘門永久擋下)。
        const threshold = e.threshold ?? 3;
        if (caster.shanrangCount >= threshold) fireLiWeiChengdi(caster, enemies, e.ascend || {});
        continue;
      }
      // 無雙CO批3新原語: noBasicAttack(坐釣鯨鰲「戰鬥中無法發動普通攻擊(無法被淨化)」) ——
      // 永久旗標, 無dur(prep套用一次, 不進adds/mods/statAdds等dispelUnit()會掃描的清單,
      // 天然「不可被淨化」)。消費端見 doNormalAttack() 頂端。
      if (k === "noBasicAttack") {
        // 批70: e.dur存在時走限時變體noBasicAttackDur(max merge, 對稱untargetableDur施放端
        // 慣例), 否則維持既有永久旗標分支(坐釣鯨鰲既有資料無e.dur, 完全沿用原行為, zero
        // regression)。士別三日「戰鬥前3回合，無法進行普通攻擊」(e.dur:3)首次使用限時分支。
        if (caster.alive) {
          if (e.dur != null) caster.noBasicAttackDur = Math.max(caster.noBasicAttackDur, e.dur);
          else caster.noBasicAttack = true;
        }
        continue;
      }
      // 批165(禁近似戰役chunk7 pass2, 裸衣血戰A1新原語, 對稱noBasicAttack): noActive ——
      // 「戰鬥中無法發動主動戰法」永久旗標(prep套用一次, 無dur/不衰減, 不進adds/mods等
      // dispelUnit()會掃描的清單, 天然「不可被淨化」)。消費端見fight()主迴圈t0.type==="active"
      // 派發前的!u.noActive閘門, 只跳過「主動戰法本身」, 指揮/被動/突擊/普攻/反擊不受影響。
      if (k === "noActive") {
        if (caster.alive) caster.noActive = true;
        continue;
      }
      // 無雙CO批3新原語: blockConsumeReact(坐釣鯨鰲「每當自身抵禦被消耗時...」) —— 登記一份
      // 反應式掛鉤到 caster.blockConsumeHooks(對稱既有 preDmgHooks/preAttackHooks 掛鉤陣列
      // 慣例), 由 hit() 內 dst.consumeBlock() 真正消耗到一層時消費(見該處實作)。永久掛鉤,
      // 無dur(prep套用一次)。
      if (k === "blockConsumeReact") {
        if (caster.alive) caster.blockConsumeHooks.push({ ifEnemyHasStatus: e.ifEnemyHasStatus, coefPerConsume: e.coefPerConsume ?? 0, kind: e.kind || "phys", srcTag: effectSrcName(t, e) || t.nameZh });  // 批107: srcTag供hit()內blockConsumeHooks消費端統計歸屬
        continue;
      }
      // 批106: normalRider(prep一次性註冊, 消費端見doNormalAttack()內fireNormalAtkRiders())
      // —— 弓腰姬「發動普通攻擊前對敵軍單體造成兵刃傷害；依自身擁有的功能性增益數量額外提傷」
      // 首次落地。與既有k=="stack"(掛在damage()的amp()/eff()讀取端, 每回合固定套用一次既有
      // 傷害流程上)不同: 這是「整包獨立傷害(主傷+增益加成傷, 各自獨立hit可各自會心)」, 且
      // 觸發頻率是「doNormalAttack()內每一次真正發生的普攻instance(主攻擊本體+每一次連擊
      // extra)」而非「每回合一次」(user戰報實錘連擊2次=弓腰姬整包跑2輪, 見批66「發動1次普通
      // 攻擊」全pipeline先例); 目標=獨立隨機敵軍單體(與本次普攻真正命中的目標無關, 主傷+
      // 加成傷共用同一次獨立選標, user戰報實錘: 普攻打趙雲/甘寧, 弓腰姬打馬超/太史慈, 不同
      // 目標)。只需註冊一次(prep, t.type=passive/command常規派發, 只是本效果本身無e.when,
      // 不受批106新增riderOnly旗標影響——riderOnly只擋「頂層coef每回合擲骰」的old dispatch,
      // 不影響effects[]本身在prep的正常一次性套用/註冊), 用e(效果物件本身)去重防止極端情形下
      // 重複註冊。
      if (k === "normalRider") {
        if (caster.alive && !caster.normalAtkRiders.some(r => r._e === e)) {
          caster.normalAtkRiders.push({
            _e: e, coef: e.coef ?? 0, kind: e.kind || t.kind || "phys",
            bonusPerBuff: e.bonusPerBuff ?? 0, buffTypes: e.buffTypes || [],
            rate: e.rate ?? t.rate ?? 1, nameZh: t.nameZh || "?",
          });
        }
        continue;
      }
      // 批106: buffCountArm(prep一次性「訂閱」旗標, 對稱noBasicAttack寫法) —— 弓腰姬武力
      // 增益段改event-driven(見buffedFor() k=="statOnBuff"消費端)後, 需要一個「從此刻起開始
      // 監聽」的時間錨點(user戰報裁決: 凌統若比孫尚香先觸發, 那些先攻不計入)——onBuffedEffectTacs
      // 是prep前就已靜態建好的清單(見Unit建構式), 若不額外掛此旗標, buffedFor()的監聽器會從
      // t=0(單位建構當下)就視為「已訂閱」, 無法表達「prep掃描順序中, 排在弓腰姬自己這一步
      // 之前的增益事件不算」的時序語意。設caster.buffCountArmed=true(t.effects陣列順序:
      // 本效果排在k=="normalRider"之後, 皆於同一次prep pass的applyEffects()呼叫內依序處理,
      // 不影響時序——真正決定「排在弓腰姬之前/之後」的是CAT_ORDER迴圈的單位遍歷順序, 見
      // applyPassives()/buffedFor()呼叫端)。
      if (k === "buffCountArm") {
        if (caster.alive) caster.buffCountArmed = true;
        continue;
      }
      // 批52i: proxyNormal/proxyHit(垂心萬物代打完整普攻/連擊謀略)
      if (k === "proxyNormal") {
        const atk = e.srcSel ? pickByCriterion(allies, e.srcSel) : caster;
        if (atk && atk.alive) {
          const ex = atk.addbonus("extra");
          if (!(e.ifNoExtra && ex > 0) && !(e.ifHasExtra && ex <= 0)) {
            const hitTgt = doNormalAttack(atk, allies, enemies);
            // 批145(重啟檢查戰役chunk1, 真bug發現+修復): when.on:"proxyNormal"事件廣播 ——
            // 批126已在垂心萬物新增k:"strike"+when.on:"proxyNormal"+e.ifProxyTargetIsLeader
            // 效果段(意圖表達「proxyNormal代打命中敵軍主將後,額外100%兵刃傷害」), 但
            // doNormalAttack()呼叫端過去從未接住其回傳值(命中的目標單位), 也從未有任何程式碼
            // 廣播"proxyNormal"這個事件名——換言之when.on:"proxyNormal"是完全死資料(對稱
            // 南蠻渠魁when.everyN同批發現的「資料寫了但引擎端漏接」模式), applyEffects()通用
            // 閘門要求非opt.reactive呼叫時任何帶e.when.on的效果一律continue跳過, 使批126原意
            // 的strike效果段自寫入以來從未真正觸發過。修復: 接住hitTgt, 對同一戰法effects[]內
            // 其餘帶when.on==="proxyNormal"的效果段以reactive:true呼叫applyEffects, tgt=hitTgt
            // (供e.sameTarget沿用), 供caster=atk(代打的那個人, 而非orchestrator本身, 對應「這
            // 一下攻擊」的延伸動作)。e.ifProxyTargetIsLeader(新條件旗標, 僅本k消費, 未使用泛用
            // 通道): hitTgt必須就是enemies[0](敵方主將)才放行, 否則跳過(對應「若目標為敵軍
            // 主將」)。
            if (hitTgt) {
              for (const pe of (t.effects || [])) {
                if (!(pe.when && pe.when.on === "proxyNormal")) continue;
                if (pe.ifProxyTargetIsLeader && hitTgt !== enemies[0]) continue;
                applyEffects(atk, hitTgt, { effects: [pe], kind: t.kind || "phys", nameZh: t.nameZh }, allies, enemies, { reactive: true });
              }
            }
          }
        }
        continue;
      }
      if (k === "proxyHit") {
        let checker = e.checkSrcSel ? pickByCriterion(allies, e.checkSrcSel) : caster;
        if (!checker) checker = caster;
        const ex = checker ? checker.addbonus("extra") : 0;
        if (!(e.ifNoExtra && ex > 0) && !(e.ifHasExtra && ex <= 0)) {
          let srcU = e.srcSel ? pickByCriterion(allies, e.srcSel) : caster;
          if (!srcU || !srcU.alive) srcU = caster;
          const v = pickTargetChaos(srcU, allies, enemies);
          if (v && e.coef) hit(srcU, v, e.coef, e.kind || "phys", false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, undefined, undefined, undefined, effectSrcName(t, e) || t.nameZh);
        }
        continue;
      }
      // 批72新增原語: k==="selfDamage" —— 「對自己造成傷害」代價子句(苦肉計「對自己造成兵刃
      // 傷害(傷害率40%)」首次落地, 見tactics_parsed.json該效果_note全文判讀)。刻意直接呼叫
      // damage()結算後手動扣troop/計入wounded池, 不經hit() —— 若改走hit(caster, caster, ...)
      // 會讓caster自己的dodge/block/shield/guardian/counter等防禦鏈介入(尤其counter: dst.counters
      // 會對src=caster自己觸發反擊, src又是caster本人, 造成自傷被無意義地二次結算), 這些防禦
      // 機制的語意對象是「抵禦外來攻擊」, 不應套用在施放者自願承受的代價子句上。對稱既有
      // counter反擊/redirect轉移「不經hit(), 不遞迴」慣例(見hit()內counter分支/applyEffects
      // k==="redirect"分支), 直接算一次damage()、手動結算。effects[]內順序照本文置於最前(自傷
      // 在前), 故本次施放內若同戰法後段有mitig(自身減傷)增益, 此刻尚未套用, 不會反向削弱這
      // 一次自傷(mitig只影響之後2回合『受到』的傷害, 非本次施放同批的自傷代價)。對稱sgz.py
      // apply_effects同名k分支。
      if (k === "selfDamage") {
        if (caster.alive && e.coef) {
          const sdKind = e.kind || t.kind || "phys";
          const sdDmg = damage(caster, caster, e.coef, sdKind, undefined, undefined,
                                (t.type === "active") || null, undefined, undefined, undefined, !!t.native);  // 批159: isNative透傳(功不唐捐 nativeOnly)
          caster.troop -= sdDmg;
          caster.wounded += sdDmg * woundedRate(CUR_R);
          fireSelfReactive(caster, "dmgThreshold", bumpDmgAccum(caster, sdDmg));
          if (TRACE) lg(`　▸ ${caster.nm} 對自己造成兵刃傷害 ${Math.round(sdDmg)}，剩餘 ${Math.max(0, Math.round(caster.troop))}`);
        }
        continue;
      }
      const who = e.who || "ally";
      const CTRL_K = k === "stun" || k === "silence" || k === "disarm" || k === "taunt" || k === "chaos" || k === "fear";  // 控制/嘲諷/恐懼類: 按戰法 n/nMax 選目標數; 恐懼≠混亂(見 k==="fear")
      let dests;
      // 批23 A1: 效果級 e.n(可配 e.nMax) —— 非CTRL效果(amp/mitig/stat/dot/healblock/rateup/…)
      // 過去無條件把 who:"enemy"/"ally" 放大成全體敵軍/我軍, 大量原文寫「單體」「目標」「我軍
      // 2人」的非控制效果被系統性高估成全體(見批23清單: 謙讓/殿後/破甲/談心/追傷/兵鋒/舌戰
      // 群儒/八門金鎖陣/進言/江東小霸王/眾動萬計/國士將風等)。修法: 有 e.n 時比照 CTRL_K
      // 群體控制的既有選標邏輯(pickTargets 隨機不重複; 單體時優先鎖定 tgt, 與 CTRL_K 慣例
      // 一致), 只是讀 e.n/e.nMax(效果自身欄位)而非 t.n/t.nMax(戰法頂層, CTRL_K 專用, 維持
      // 不變)。無 e.n 時完全維持原行為(全體敵軍/我軍), 向後相容 —— 大量「全體」條目依賴現行為。
      const hasEN = e.n != null;
      // 英雄命世: taunt+allySelect/ally 的 targetSel 只指定「被攻擊的友軍」(forceTarget),
      // 不可再拿去挑 dests(被嘲的敵人)——否則 who:enemy 時 dests 塌成敵方 maxCommand 1 人,
      // 皇甫宏「嘲諷敵軍全體」會靜默失效。dests 改走下方 who/e.n 路徑。
      const tauntAllyForce = k === "taunt" && (e.tauntTarget === "allySelect" || e.tauntTarget === "ally");
      // 批18: targetSel(指定選標準則) —— 效果級欄位, 優先於 who 的預設隨機/群體邏輯: 依準則
      // (兵力最低/武力最高/智力最低/我方最殘等)在對應陣營(enemy用敵方, 其餘用我方)挑單一目標。
      // 「指定」不受混亂(chaos)影響(混亂只亂「隨機」選目標的普攻/主動/突擊, 見 pickTargetChaos
      // 呼叫端與本函式頂層 tgt 參數 —— targetSel 在此處直接決定 dests, 完全不經過受混亂影響的
      // tgt/pickTargets 隨機路徑)。
      // 批164(禁近似戰役chunk6 pass2插隊, 胡笳餘音user截圖到貨2026-08-05): e.recipientSel===
      // "selfAndAlly"(既有原語, 批97, 原僅k==="stealStat"自己的targeting早退路徑消費, 見
      // stealStat「受益者」段落docstring)——泛化至通用dests解析鏈最前面, 供amp/mitig等其餘
      // k類型的「自身及友軍單體」(必為caster本人+隨機一名其他友軍, definite+indefinite雙
      // 受益者)措辭使用(胡笳餘音「使自身及友軍單體造成傷害提高...受到傷害降低...」)。與
      // stealStat自己的版本各自獨立實作(不共用同一段程式碼, 那邊有自己早退的targeting管線),
      // 但語意/選標邏輯完全一致(隨機池只在「其他友軍」中挑1人, 不會重複挑中caster自己)。
      if (e.recipientSel === "selfAndAlly") {
        const others164 = allies.filter(a => a.alive && a !== caster);
        const pick164 = others164.length ? others164[Math.floor(rnd() * others164.length)] : null;
        dests = [caster, pick164].filter(u => u && u.alive);
      }
      else if (e.targetSel && !tauntAllyForce) {
        // 禁近似令-批K: who==="subs"+targetSel(counter_target_binding/split-ev族) —— pool
        // 限縮到「副將二人」(allies.slice(1)), 供「損失兵力較多的副將/另一名副將」這類只在
        // 兩名副將之間比較(而非全隊)的targetSel使用(三勢陣, 對稱既有enemy/ally兩種pool)。
        // 批106: e.excludeSelf(truthy, 選填) —— pool 額外排除caster本人, 供「移交/贈與給
        // 友軍」這類「友軍」語意上排除施放者自身的效果使用(濟貧好施「將自身屬性移交給兵力
        // 最低友軍」首次落地: 若不排除, caster自己剛好是隊上兵力最低者時會選中自己, 使「自身
        // -40%」與「受贈+40%」在同一次施放內完全抵銷, 淪為靜默no-op, 與「移交給[另一人]」的
        // 原文語意不符)。未設此欄位的既有全部targetSel資料(全庫既有全部使用場景)行為不變
        // (pool含caster本人, 零回歸)。
        let pool = who === "enemy" ? enemies : (who === "subs" ? allies.slice(1) : allies);
        if (e.excludeSelf) pool = pool.filter(u => u !== caster);
        const picked = pickByCriterion(pool, e.targetSel);
        dests = picked ? [picked] : [];
      }
      else if (who === "self") dests = caster.alive ? [caster] : [];
      // 批42: who:"eventTarget" —— 精確鎖定「本次反應式事件的事件單位本身」(如 when.who:"enemy"
      // 廣播監聽敵軍受普攻時, 事件單位是「被打的那個敵人」, 而非泛用敵軍全體/隨機N人)。過去
      // onHit()/dealtDamage() 呼叫 applyEffects() 傳入的 tgt 參數固定是「觸發本次事件的另一方」
      // (如受擊事件傳 src=攻擊者), 沒有任何管道能表達「效果套用對象=事件單位自己」這種語意
      // (見傲睨王侯「敵軍目標受普攻時, 該目標降3%」——目標是被打的那個敵人, 不是打人的攻擊者,
      // 也不是敵軍全體/隨機選)。opt.evtTarget(見 onHitFor/dealtDamageFor 呼叫端新增的第7參數)
      // 由事件迴圈直接傳入「事件單位本身」, 與既有 tgt(攻擊者/施法目標)語意分離, 兩者互不干擾
      // (未傳 opt.evtTarget 的既有呼叫路徑, who:"eventTarget" 會落空回傳[], 等同無效——只有
      // 明確走事件廣播且明確傳入 evtTarget 的新資料才會用到, 零回歸)。
      else if (who === "eventTarget") dests = (opt.evtTarget && opt.evtTarget.alive) ? [opt.evtTarget] : [];
      else if (who === "leader") dests = (allies[0] && allies[0].alive) ? [allies[0]] : [];  // 批8: 主將限定(隊伍 index 0)
      else if (who === "enemyLeader") dests = (enemies[0] && enemies[0].alive) ? [enemies[0]] : [];  // 批52: 敵軍主將
      else if (who === "subs") dests = allies.slice(1).filter(a => a.alive);  // 批13: 副將群限定(隊伍 index 0 以外; 如鋒矢陣/箕形陣副將分化段)
      // 批30 C: who:"sub1"/"sub2"(副將固定位置分派) —— 「subs」只能讓兩名副將套用同一份效果,
      // 無法表達「副將A只防兵刃, 副將B只防謀略」這種依隊伍固定位置(而非動態屬性準則)分派相異
      // 效果的語意(見箕形陣, engine_limitations.md 第25節/16節)。sub1=allies[1](副將A,
      // index 1), sub2=allies[2](副將B, index 2), 對稱於既有 who:"leader"=allies[0] 慣例。
      // 三人隊固定編制(index 0=主將/1/2=副將), 若隊伍不足3人或該位置陣亡則 dests 為空陣列。
      // 批164(禁近似戰役chunk6 pass2, 箕形陣A1): allies[0].subRoleSwapped(隊伍級開場硬幣,
      // 見Unit建構式該欄位docstring/fight()建構隊伍A/B後的箕形陣後處理段)為true時index1/2
      // 互換, 表達「隨機副將」(取代舊版固定index1=sub1/index2=sub2的近似)。未帶箕形陣的隊伍
      // 此旗標恆為false, 行為完全不變(零回歸)。
      else if (who === "sub1") { const i1 = (allies[0] && allies[0].subRoleSwapped) ? 2 : 1; dests = (allies[i1] && allies[i1].alive) ? [allies[i1]] : []; }
      else if (who === "sub2") { const i2 = (allies[0] && allies[0].subRoleSwapped) ? 1 : 2; dests = (allies[i2] && allies[i2].alive) ? [allies[i2]] : []; }
      // 批45 A: e.sameTargets —— 「對敵軍群體(N人)造成傷害並降低其XX」這類措辭, 過去主 coef 段
      // (pickTargets)與效果段(who:"enemy"+e.n, 走下方 CTRL_K/hasEN 分支自己的 pickTargets)各自
      // 獨立擲骰選標, 3人隊只有1/3機率同組(見 engine_limitations.md 對應節, 全庫掃描 R29)。
      // e.sameTargets:true 時直接沿用主 coef 段記錄的 opt.mainHitTgts(見 fight() 主迴圈
      // _mainHitTgts, 只在群體(vs.length>1)結算時才有值), 過濾存活後作為 dests, 不再獨立
      // pickTargets——確保「造成傷害」與「降低其XX」精確命中同一批目標, 對稱單體版本既有的
      // _mainHitTgt(t.lockTarget/t.targetSel等既有沿用慣例)。未傳 opt.mainHitTgts 的呼叫路徑
      // (prep/reactive/choices分支未帶等)dests 落空回傳[], 向後相容(只有明確要求且母戰法主
      // coef段確實命中>=2人群體時才會生效)。
      else if (e.sameTargets) dests = (opt.mainHitTgts || []).filter(x => x.alive);
      else if (who === "enemy") {
        // 批B(filter-then-pick修正): e帶ifTargetHas/ifTargetHasNot/ifStatCompare等目標
        // 資格gate時, 先把enemies過濾成合格池, 下方CTRL_K/hasEN隨機選標分支才從合格池
        // pickTargets(而非「先隨機挑、挑完才用gate過濾」——見gatePool頂層註解)。無gate的
        // 效果enemyPool與enemies是同一份array, 完全維持原隨機行為不變。
        const enemyPool = gatePool(enemies, e, caster, allies, enemies);
        if (CTRL_K) {                                 // 群體控制(n>1 或有 nMax)隨機挑不重複目標; 單體優先鎖定 tgt
          // 批26: CTRL類效果優先讀 e.n/e.nMax(效果自身欄位), 無則fallback到t.n/t.nMax(戰法
          // 頂層, 舊行為, 向後相容)。原本CTRL_K只認頂層n/nMax, 導致同一戰法內「多段各自不同
          // 目標數的chaos/stun等控制效果」(如神機莫測「1名必中混亂 + 另外N名各自獨立機率判定
          // 混亂」)無法用單一戰法頂層n表達出兩種不同的目標數, 被迫二選一近似成同一個n。
          const n = hasEN ? e.n : (t.n || 1);
          const nMax = hasEN ? e.nMax : t.nMax;
          const cnt = nMax ? n + Math.floor(rnd() * (nMax - n + 1)) : n;
          // 批61新原語: e.randomTarget(truthy旗標) —— 強制真隨機選標, 忽略ambient tgt(反應式
          // dealtDamage/onHit等派發時預設沿用「觸發本次事件的另一方」)。原文明寫「隨機」
          // (如溯江搖櫓「隨機敵軍單體」)且該反應式效果又緊跟在「自身造成傷害時」之後時, tgt
          // 天然=本次攻擊命中的那個敵人, 若不加此旗標, 「隨機」會被tgt-follow default蓋過,
          // 使受debuff者恆等於被攻擊者(而非真正獨立於攻擊目標的隨機挑選)——與原文「隨機」
          // 語意不符, 見溯江搖櫓_note詳細揭露此判讀與旗標用途。
          // 批88: e.independentTarget(truthy旗標, 對稱e.randomTarget) —— 單體active戰法目標
          // 綁定新預設(見fight()主迴圈applyEffects呼叫端L6517註解)的opt-out: 原文若明確要求
          // 「另一名敵軍/其他敵軍單體」等獨立於主coef段命中目標的語意, 標記此旗標使該效果
          // 略過新的ambient tgt(=_mainHitTgt)follow, 強制走pickTargets真隨機選標; 與既有
          // e.randomTarget行為完全等價, 僅語意標籤不同(randomTarget原為反應式事件tgt-follow
          // 設計, independentTarget專指本次新增的單體active預設)。
          dests = cnt <= 1 ? ((tgt && tgt.alive && !e.randomTarget && !e.independentTarget) ? [tgt] : pickTargets(enemyPool, 1)) : pickTargets(enemyPool, cnt);
        } else if (hasEN) {                            // 批23 A1: 非CTRL效果讀 e.n/e.nMax
          // 批146(重啟檢查chunk2): e.nIfLeaderIs({names,n}) —— 對稱sgz.py同批段落, 無當飛軍
          // 「若王平統領,則改為對敵軍全體施加中毒」首次使用。
          let nEff = e.n;
          if (e.nIfLeaderIs && !caster.leaderStatusRevoked && allies && allies[0] === caster && caster.g) {  // 批171: 潛龍陣沒收分支
            const nilNames = Array.isArray(e.nIfLeaderIs.names) ? e.nIfLeaderIs.names : [e.nIfLeaderIs.names];
            if (nilNames.includes(caster.g.name)) nEff = e.nIfLeaderIs.n;
          }
          const cnt = e.nMax ? nEff + Math.floor(rnd() * (e.nMax - nEff + 1)) : nEff;
          dests = cnt <= 1 ? ((tgt && tgt.alive && !e.randomTarget && !e.independentTarget) ? [tgt] : pickTargets(enemyPool, 1)) : pickTargets(enemyPool, cnt);
          // 批45 A: 若本效果本身是「首次」命中群體(cnt>1)的來源(無 coef 段可沿用時, 如誘敵深入
          // coef=0, dot+amp 兩個效果皆為 effects 陣列內的同層 sibling), 就地更新 opt.mainHitTgts,
          // 讓本戰法內排在後面、帶 e.sameTargets 的效果可以沿用「前一個效果實際命中的那一批
          // 目標」, 不必一定要來自頂層 coef 段。只在尚未有 opt.mainHitTgts(未被 coef 段設定過)
          // 時才更新, 避免覆蓋掉更早、更明確的 coef 段記錄。
          if (cnt > 1 && opt.mainHitTgts == null) opt.mainHitTgts = dests;
        } else dests = enemies.filter(x => x.alive);
      }
      else if (hasEN) {                                 // 批23 A1: who="ally"(含預設) 非CTRL效果讀 e.n/e.nMax(如「我軍2人」「自己及友軍單體」)
        let allyPool = gatePool(allies, e, caster, allies, enemies);  // 批B: filter-then-pick(見gatePool頂層註解)
        // 批145(重啟檢查戰役chunk1): e.excludeSelf —— 過去只有 targetSel 分支(見上方)接線此
        // 旗標, hasEN(e.n/e.nMax)分支從未讀取, 導致「自身及友軍單體」這類措辭(自身已由另一個
        // who:"self"效果段涵蓋, 本段who:"ally"應限定「另一名隊友」)在3人隊有1/3機率誤選回
        // caster自己(刀出如霆「自身及友軍單體獲得倒戈」, 若ally段誤中caster自身, 會與self段
        // 的倒戈重複疊加, 高估自身增益)。零回歸: 既有全部 hasEN+who:"ally" 資料皆未設此旗標。
        if (e.excludeSelf) allyPool = allyPool.filter(u => u !== caster);
        const cnt = e.nMax ? e.n + Math.floor(rnd() * (e.nMax - e.n + 1)) : e.n;
        // 批159 A建(刀出如霆): e.preferAllyName(字串或陣列) —— 「若與XX同時出戰, 友軍單體必定
        // 選擇XX」選標優先, 對稱既有targetSel(準則挑選)但這裡是「具名武將優先」而非屬性排名。
        // 只在cnt<=1(單體選標)時生效(本欄位目前僅張苞用例, 本文語意即單體); pool內若有名字
        // 命中(allyPool已過濾alive/healblock/excludeSelf等既有gate)的存活友軍, 直接鎖定該員,
        // 忽略tgt-follow/randomTarget/隨機池, 找不到才落回既有cnt<=1隨機/tgt-follow邏輯(向後
        // 相容, 未帶此欄位的既有全部hasEN+who:"ally"資料零回歸)。
        if (cnt <= 1 && e.preferAllyName) {
          const wantNames = Array.isArray(e.preferAllyName) ? e.preferAllyName : [e.preferAllyName];
          const named = allyPool.find(u => u.g && wantNames.includes(u.g.name));
          if (named) { dests = [named]; }
          else dests = ((tgt && tgt.alive && allies.includes(tgt) && !e.randomTarget && !(e.excludeSelf && tgt === caster)) ? [tgt] : pickTargets(allyPool, 1));
        }
        else dests = cnt <= 1 ? ((tgt && tgt.alive && allies.includes(tgt) && !e.randomTarget && !(e.excludeSelf && tgt === caster)) ? [tgt] : pickTargets(allyPool, 1)) : pickTargets(allyPool, cnt);
        // 批160(禁近似戰役chunk2 A建): 若本效果是本次呼叫內首個who:"ally"(hasEN)選標段,
        // 就地記錄opt.mainHitTgts, 供本戰法內排在後面、帶e.sameTargets的效果沿用同一位
        // (批)友軍——對稱既有who:"enemy"分支(見上方cnt>1時的opt.mainHitTgts寫入慣例), 但
        // 這裡刻意不限cnt>1(國士將風「自己及友軍單體」是單體n:1, 仍需要讓first/surehit兩段
        // 沿用amp段選中的那一位友軍, 而非各自獨立pickTargets導致三態分散到不同人身上)。只在
        // 尚未被設定時才寫入, 避免覆蓋掉更早、更明確的記錄(對稱既有慣例)。
        if (opt.mainHitTgts == null) opt.mainHitTgts = dests;
      }
      else dests = allies.filter(a => a.alive);
      // 批16: ifTargetHas —— 效果段條件, 只對「已有該狀態」的目標生效; 選目標後過濾(不影響選目標邏輯本身)
      if (e.ifTargetHas) dests = dests.filter(u => targetHas(u, e.ifTargetHas));
      // 批A(11筆高嚴重重建): ifTargetHasNot —— ifTargetHas的反向(只對「尚未有該狀態」的目標
      // 生效), 對稱既有正向版本, 獨立欄位(非在ifTargetHas上加negate旗標)以維持既有呼叫端
      // 零改動、新舊資料互不干擾。偽書相間「若目標已混亂則...(否則)施加混亂」的否則分支
      // ——用ifTargetHasNot:"chaos"精確表達「僅未混亂的目標才施加混亂」, 與extraHits段的
      // ifTargetHas:"chaos"(僅已混亂才強制打友軍)形成互斥的if/else對, 避免同回合對已混亂
      // 目標重複刷新chaos(雖然dur:1的重複刷新本身無害, 但精確表達原文"否則"的互斥語意仍
      // 優於放任兩分支都生效)。
      if (e.ifTargetHasNot) dests = dests.filter(u => !targetHas(u, e.ifTargetHasNot));
      // 批I(禁近似令-scale/比較族): ifStatCompare —— 比較「參照方(施放者/我軍主將)vs目標」
      // 同一屬性大小, 只對比較成立的目標生效(摧鋒斷刃「自身武力較高」/聚石成金「敵軍魅力
      // 低於我軍主將」), 對稱ifTargetHas/ifTargetHasNot但比較的是「屬性大小」而非「狀態
      // 有無」, 見statCompareOk()。
      if (e.ifStatCompare) dests = dests.filter(u => statCompareOk(caster, u, allies, e.ifStatCompare));
      // 禁近似令-批K: e.ifTargetHpAbove/ifTargetHpBelow —— 對稱既有when.hpAbove/hpBelow
      // (只認caster自身), 這裡是「已選定的效果目標(受益者)自己」兵力百分比條件(肉身鐵壁
      // 「當友軍兵力高於70%時」——受益的是友軍而非施放者自己, engine既有hpOk只查caster,
      // 無法表達「他方單位」的血量條件)。
      if (e.ifTargetHpAbove != null) dests = dests.filter(u => u.hpPct > e.ifTargetHpAbove);
      if (e.ifTargetHpBelow != null) dests = dests.filter(u => u.hpPct < e.ifTargetHpBelow);
      // 禁近似令-批K: e.ifSelfStatCompare(spec:{statA,statB,op}) —— 「已選定的效果目標自己」
      // 兩項屬性大小互比(與ifStatCompare的「參照方vs目標」跨單位比較方向不同, 這裡同一單位
      // 自己的兩個屬性互比), 淵然難測「若傷害來源武將武力高於智力則...否則...」需要判斷
      // 「觸發本次反應式的攻擊者自己」武力vs智力。
      if (e.ifSelfStatCompare) {
        const spec = e.ifSelfStatCompare, opFn = {
          gt: (a, b) => a > b, gte: (a, b) => a >= b, lt: (a, b) => a < b, lte: (a, b) => a <= b,
        }[spec.op || "gt"];
        dests = dests.filter(u => opFn(u.eff(spec.statA), u.eff(spec.statB)));
      }
      // 禁近似令-批K: ifTargetIsRank/ifTargetIsRankNot(target_rank_branch族) —— 「已選定的
      // 目標是否恰好符合某屬性排名準則」的事後判斷, 與 targetSel(依準則主動挑目標)方向相反。
      // spec: {stat:"force"|"intel", rank:"max"|"min"}。閉月「依目標恰好是不是武力/智力最高
      // 分三支」: 混亂分支 ifTargetIsRank(武力最高) / 計窮分支 ifTargetIsRank(智力最高) /
      // 否則分支 ifTargetIsRankNot([武力最高,智力最高])(兩者皆不是才生效)。用既有
      // pickByCriterion(enemies, 準則)找出當下真正的排名冠軍, 與 dests 內每個目標比對是否
      // 為同一人(嚴格 unit 物件相等, 因排名冠軍全隊唯一)。rankKeyOf 批B已抽到頂層(供
      // targetGateOk共用, 見其定義處), 這裡不再重複定義。
      if (e.ifTargetIsRank) {
        const champ = pickByCriterion(enemies, rankKeyOf(e.ifTargetIsRank));
        dests = dests.filter(u => u === champ);
      }
      if (e.ifTargetIsRankNot) {
        const specs = Array.isArray(e.ifTargetIsRankNot) ? e.ifTargetIsRankNot : [e.ifTargetIsRankNot];
        const champs = specs.map(s => pickByCriterion(enemies, rankKeyOf(s)));
        dests = dests.filter(u => !champs.includes(u));
      }
      // 批52g: whoNames —— 只對武將名在名單內的目標(黃巾副將含 SP)
      if (e.whoNames) {
        const wn = Array.isArray(e.whoNames) ? e.whoNames : [e.whoNames];
        dests = dests.filter(u => u.g && wn.includes(u.g.name));
      }
      // 批170: e.ifTargetTag —— 對稱上方whoNames, dests最終過濾(見targetGateOk同名分支docstring)
      if (e.ifTargetTag) dests = dests.filter(u => hasAnyTag(u, e.ifTargetTag));
      // 批52g: 逐目標 rate + rateStatusBonus(水攻/沙暴各+20%)
      if (perTgtRate && dests.length) {
        dests = dests.filter(d => {
          // 批105: 改用 eRate(函式頂端已算好, 含 rateLeader/rateSub/rateFactionBonus/
          // rateBonusPerBuffType/rateScale 調整後的最終值)取代重讀原始 e.rate —— 過去僅
          // 五雷轟頂/神機莫測用過 perTgtRate, 兩者皆無 rateScale, e.rate===eRate 零回歸;
          // 虛實奇謀剛毅段(rateScale:"intel")是首次「perTgtRate+rateScale」組合, 若沿用原始
          // e.rate 會漏掉智力縮放, 使 25%→50%(受智力影響)的高階值退化成一律用基礎rate, 精確度
          // 倒退。
          let r = eRate != null ? eRate : (e.rate ?? 1);
          // 批166(禁近似戰役chunk8 pass2, 韜心惑敵A1): e.rateCompare(spec:{stat,div}) ——
          // 對稱既有resolveEnemyLeaderAction()內部同名欄位(威武並昭「受雙方速度差影響」),
          // 泛化到通用perTgtRate逐目標機率通道: 每個目標各自依「施放者vs該目標」同一屬性差值
          // (scaleCompareOf)縮放本次判定機率, 精確表達「受雙方智力差影響」這類逐目標動態機率
          // 縮放(區別於既有e.rateScale只讀施放者單方屬性)。韜心惑敵「首回合機率使敵軍全體陷入
          // 計窮,每個目標獨立判定(受雙方智力差影響)」首次使用: 需要perTgtRate(逐目標獨立骰,
          // 取代整段效果單一擲骰的舊近似)與rateCompare(智力差縮放)兩者同時成立。
          if (e.rateCompare) r = Math.max(0, Math.min(1, r * scaleCompareOf(caster, d, e.rateCompare)));
          const b = e.rateStatusBonus;
          if (b) {
            const needL = !!b.ifLeader;
            if (!needL || isLeaderCtx(caster, allies)) {  // 批163: 潛龍陣treatAsLeaderForEffects放行
              const nst = countNamedStatuses(d, b.statuses || []);
              r = r + Math.min(b.maxBonus ?? 99, nst * (b.per ?? 0));
            }
          }
          const passed = rnd() < r;
          // 批105: per-unit「因機率沒有生效」TRACE行(user戰報實錘: 賈詡/荀攸各自獨立一行,
          // 非群體共用一行)。刻意只對k==="gangyi"觸發(範圍收斂於本批新建狀態, 不擴及既有
          // 五雷轟頂/神機莫測等其餘perTgtRate消費戰法的既有TRACE慣例, 避免無關戰法的戰報格式
          // 意外變動)。
          if (!passed && TRACE && k === "gangyi") lg(`　▸ ${d.nm} 來自【${caster.nm}】【${effectSrcName(t, e) || t.nameZh || "?"}】的「剛毅」效果因機率沒有生效`);
          return passed;
        });
      }
      if (TRACE && dests.length) lg(`　▸ ${effDesc(k, e, caster, enemies)} → ${dests.map(u => u.nm).join("、")}`);
      // scale:"intel"|"force"|"command"|"speed"|"charm" 縮放(以施放者戰鬥內即時素質為準):
      // amp/mitig 的 val 直接乘 SCALE, clamp 到 ±SCALE_CLAMP 防止極端值; stat 的 mult 對
      // 1.0 的偏移量(增益/削弱幅度)乘 SCALE, 1.0 本身(無效果)不受縮放影響。
      // 批52c: scaleIfSub / scaleIfLeader
      const scaleOkE = () => {
        if (!e.scale) return false;
        if (e.scaleIfSub && !(allies && allies[0] !== caster)) return false;
        if (e.scaleIfLeader && !isLeaderCtx(caster, allies)) return false;  // 批163: 潛龍陣treatAsLeaderForEffects放行
        // 批146(重啟檢查chunk2): scaleIfGender —— 對稱sgz.py同名分支(見其docstring)。梳妝擲戟
        // 「智力降低50→100點(自身為女性時, 受魅力影響)」首次使用: 非女性施放者仍降智力固定
        // 100點, 只是不受魅力縮放(對比e.ifGender整段效果binary開關, 這裡只影響scale是否生效)。
        if (e.scaleIfGender) {
          const gmap = { "男": "Male", "女": "Female", male: "Male", female: "Female", Male: "Male", Female: "Female" };
          const want = gmap[e.scaleIfGender] || e.scaleIfGender;
          const got = gmap[(caster.g && caster.g.gender) || ""] || ((caster.g && caster.g.gender) || "");
          if (got !== want) return false;
        }
        return true;
      };
      // 批67: e.scaleDiv/e.capVal 透傳(取代舊版只傳 e.scale, 曲線除數恆用全域預設350的缺口)
      // —— svVal() 過去是全庫唯一「有 scale 就一定用全域預設 SCALE_G(除數350)」的消費點, 與
      // block 等其餘曲線消費點(scaleOf/lockedScaleOf 皆傳 e.scaleDiv)不對稱, 摧鋒斷刃「造成
      // 傷害降低」需要 scaleDiv:153.33(見 calibration_anchors.json cuifeng_curve_20260714)+
      // capVal:0.5(單次封頂, 縮放後 clamp, capValOf 批67已改符號感知可處理負值)才第一次踩到
      // 這個缺口(過去全庫 k=="amp"/"mitig" 效果從未有人標過 scaleDiv/capVal)。既有呼叫點
      // e.scaleDiv/e.capVal 皆為 undefined 時, scaleOf 第三參數退回預設350、capValOf 因
      // capVal==null 直接原樣通過, 逐位元零回歸。
      // 批114(指揮戰法增減益prep鎖定全庫掃蕩): e.scaleAtPrep旗標時全部三者改讀
      // lockedScaleOf(caster,e)(prep階段已由warmPrepScaleLocks預熱鎖定)取代即時scaleOf,
      // 使amp/mitig/stat(mult/add)/critUp/critDmgUp/lifesteal(其k分支皆經由此三函式縮放,
      // 見各自消費點)的增減益幅度不隨戰鬥中caster屬性浮動重新計算。未標e.scaleAtPrep的既有
      // 全部效果行為不變(沿用即時scaleOf, 零回歸)。svMult/svAdd未標時原樣不傳scaleDiv
      // (既有既知缺口, 非本批範圍, 見批67 svVal docstring), lockedScaleOf內部一律讀
      // e.scaleDiv——僅新標e.scaleAtPrep的效果才因此吃到scaleDiv, 對這些新標效果而言是更
      // 精確而非回歸(該欄位過去在svMult/svAdd路徑上本就被忽略, 現無新資料因此改變行為)。
      const svVal = v => scaleOkE() ? capValOf(Math.max(-SCALE_CLAMP, Math.min(SCALE_CLAMP, v * (e.scaleAtPrep ? lockedScaleOf(caster, e) : scaleOf(caster, e.scale, e.scaleDiv)))), e.capVal) : v;
      const svMult = m => scaleOkE() ? 1 + (m - 1) * (e.scaleAtPrep ? lockedScaleOf(caster, e) : scaleOf(caster, e.scale)) : m;
      const svAdd = a => scaleOkE() ? a * (e.scaleAtPrep ? lockedScaleOf(caster, e) : scaleOf(caster, e.scale)) : a;
      // 批16: undispellable 旗標 —— 效果加此欄則 dispel 略過(附加進 pushAdd/pushMod 的 flags, 供 dispelUnit 讀取)
      // 批24 D2: dmgType 旗標 —— amp/mitig 效果可選填 e.dmgType:"phys"|"intel", 限定只對該類型
      // 傷害生效(damage() 結算時依 kind 過濾, 見 amp()/addbonus() 的 dmgType 參數)。與
      // undispellable 合併進同一個 flags 物件(pushAdd/pushMod 第5參數), 兩者互不干擾。
      // 批28 B3: normalOnly 旗標 —— amp/mitig 效果可選填 e.normalOnly:true, 限定只對普攻傷害
      // 生效/受影響(見至柔動剛「降低我軍及敵軍全體普通攻擊傷害35%」)。
      // 批31 A: activeOnly 旗標(僅 amp 支援, 對稱於 normalOnly) —— 效果可選填 e.activeOnly:true,
      // 限定只對主動戰法傷害生效(見士爭先赴)。批40 B: chargeOnly 旗標(同族, 對稱activeOnly)
      // —— 效果可選填 e.chargeOnly:true, 限定只對突擊戰法傷害生效(見一鼓作氣「突擊戰法造成
      // 傷害提升12%」/藏刀「突擊戰法造成傷害降低5%」)。
      // 批H: critUp/critDmgUp(會心/奇謀機率與傷害幅度) 與 amp/mitig 共用同一套 dmgType/
      // normalOnly/ifLeader/ifLeaderIs 條件旗標與 dtSrc 尾碼去重慣例(見 damage() 對稱段落
      // 消費 addbonus("critUp"/"critDmgUp", dmgType, ...)), 故並列進下列判斷式。
      const CRIT_KINDS = k === "amp" || k === "mitig" || k === "critUp" || k === "critDmgUp";
      const normalOnly = CRIT_KINDS && !!e.normalOnly;
      // 批164(禁近似戰役chunk6 pass2, 義心昭烈A2/聚石成金A1): activeOnly/chargeOnly 由僅
      // k==="amp" 擴至 k==="mitig" —— 過去 mitig 只有 dmgType/normalOnly 兩種傷害路徑過濾
      // 旗標(CRIT_KINDS 早已含 mitig, 見上方 normalOnly 定義), 缺 activeOnly/chargeOnly 使
      // 「僅主動戰法傷害降低」「僅主動以及突擊戰法傷害降低」這類本文措辭只能落地成「全來源
      // 傷害(含普攻)都減傷」的過寬近似(義心昭烈「使其受到的主動戰法傷害降低」/聚石成金
      // 「我軍受到的主動以及突擊戰法傷害降低」)。damage()呼叫addbonus("mitig",...)同批補傳
      // isActive/isCharge(見下方mitAfterPierce), 與amp()既有慣例完全對稱, 零回歸(未標
      // e.activeOnly/e.chargeOnly的既有全部mitig資料行為不變)。
      const activeOnly = (k === "amp" || k === "mitig") && !!e.activeOnly;
      const chargeOnly = (k === "amp" || k === "mitig") && !!e.chargeOnly;
      const nativeOnly = k === "amp" && !!e.nativeOnly;  // 批159 A建(功不唐捐): 對稱activeOnly/chargeOnly, 限定只對「caster自帶(native)戰法所致」的傷害生效
      const ifLeaderTopup = CRIT_KINDS && !!e.ifLeader;  // 批41 B: 見下方dtSrc註解
      const ifLeaderIsTopup = CRIT_KINDS && !!e.ifLeaderIs;  // 批44 A: 同ifLeaderTopup, 見下方dtSrc註解
      // 批91(chunk10 finding-10-1): stackTopup 尾碼 —— 對稱ifLeader/ifLeaderIs同族「base+
      // top-up共用dtSrc互相覆蓋」問題, 但這裡的topup來源是k==="stackCounter"的e.onMaxStacks
      // 子效果(見上方k==="stackCounter"分支呼叫applyEffects時 nameZh:t.nameZh 透傳, 使topup
      // 子效果與同戰法頂層常駐amp算出相同src)。血刃爭鋒「額外提高自身普攻傷害(消耗3層酣斗觸發)」
      // 與頂層常駐amp(75%普攻傷害)兩者皆normalOnly:true、皆無dmgType, dtSrc完全相同
      // ("血刃爭鋒:normalOnly"), 滿3層觸發時topup amp(33%)會把base amp(75%)整個覆蓋(pushAdd
      // 同kind+同src「刷新」語意), 淨效果從75%驟降為33%, 與原文「額外提高」(75%基礎上疊加)
      // 相反。補e.stackTopup:true(僅資料端掛在onMaxStacks子效果上, 母段/其餘一般amp/mitig段
      // 不受影響)區分dtSrc, 讓兩者並存疊加(0.75+0.33=1.08)。
      const stackTopup = CRIT_KINDS && !!e.stackTopup;
      // 禁近似令-批L: e.dmgFromStatus(陣列, 僅k==="amp") —— 才辯機捷「自身施加的灼燒、水攻、
      // 中毒、潰逃、沙暴、叛逃狀態造成的傷害提升90%」跨戰法橫切限定範圍(這6種具名dot狀態由
      // 任何戰法施加時都算, 非本效果專屬某一段固定coef)。damage()結算dot傷害時(k==="dot"分支
      // 呼叫damage()的呼叫點)會傳入該次dot實際解析出的具名狀態(resolveDotName, 與u.dots[3]
      // 同一份值), addbonus("amp",...)新增dotStatus參數比對: 帶dmgFromStatus的amp條目只在
      // dotStatus命中清單內才計入, 未帶此欄位的既有全部amp條目不受影響(dotStatus為undefined
      // 時等同falsy, 帶dmgFromStatus的條目會被跳過——但一般傷害路徑本就不該吃到這個限定範圍的
      // 加成, 故此為正確行為而非副作用)。
      const dmgFromStatus = (k === "amp" && e.dmgFromStatus) ? e.dmgFromStatus : null;
      // 批103: udFlags 是本函式內 amp/mitig/critUp/critDmgUp(CRIT_KINDS)與 stat(add/mult)
      // 共用的唯一flags建構點(下方多個k分支皆共用同一個udFlags變數, 見各自pushAdd/pushMod/
      // pushStatAdd呼叫), 在此單點注入attrFlags(施放者歸因)即可讓上述全部kind自動繼承歸因,
      // 不需逐一call site修改。
      const consumeOnUse = k === "amp" && !!e.consumeOnUse;  // 批159 A建(勇者得前): 對稱activeOnly/nativeOnly, 標記後amp()addbonus()消費一次即從adds移除(one-shot)
      // 批163(禁近似戰役chunk5 pass2, 決水潰城A1新原語): fromEquip —— 對稱上方attrFlags(施放
      // 者歸因)的單點注入設計, 供suppressed()判斷此條amp/mitig/stat(add/mult)條目是否來自裝備。
      // 不可沿用src比對(見下方"const src = t.nameZh || null"註解: 裝備/兵書/緣分批次呼叫的
      // 合成t無nameZh, src恆為null, 無法用src辨識來源), 改讀e本身的_eqNm(見Unit建構式裝備
      // 效果淺拷貝附加此欄位)——e層級每條效果各自獨立, 不受batch層級t.nameZh缺席影響。
      const fromEquip = e._eqNm || null;
      const udBase = (e.undispellable || e.dmgType || normalOnly || activeOnly || chargeOnly || nativeOnly || consumeOnUse || dmgFromStatus || fromEquip) ? { undispellable: !!e.undispellable, dmgType: e.dmgType, normalOnly, activeOnly, chargeOnly, nativeOnly, consumeOnUse, dmgFromStatus, fromEquip } : null;
      const udFlags = (udBase || attrFlags) ? Object.assign({}, udBase, attrFlags) : undefined;
      // dmgType 存在時, src 附加類型尾碼區分 dedup key(同一戰法內若有兩條不同 dmgType 的
      // amp/mitig, 如暫避其鋒「智力最高者減兵刃傷害」+「武力最高者減謀略傷害」, 兩者若共用
      // 同一個 src(戰法名)會被 pushAdd 的「同kind+同src刷新」去重機制互相蓋掉, 見 rateup 的
      // 既有 prepOnly/nativeOnly 尾碼慣例同理)。批28 B3: normalOnly 同理附加尾碼。批31 A/
      // 批40 B: activeOnly/chargeOnly 同理附加尾碼。
      // 批41 B: ifLeader top-up 尾碼 —— 圍師必闕修R27時新增「基礎mitig(無條件0.39)+差額
      // mitig(ifLeader:true,0.06)」的base+top-up拆法(比照水淹七軍dot的既有precedent, 但dot
      // 走 u.dots.push 不去重, amp/mitig走pushAdd同kind+同src會覆蓋), 若不加尾碼兩條mitig
      // (who同ally, dmgType同intel)會共用dtSrc, 後套用的ifLeader top-up會把基礎段整個蓋掉。
      // 補尾碼":ifLeader"區分(同leaderBonus既有的":leaderBonus"尾碼慣例, 見k==="chargeup"分支),
      // 讓兩條並存疊加。
      let dtSrc = (src && e.dmgType) ? src + ":" + e.dmgType : src;
      if (normalOnly && src) dtSrc = (dtSrc || src) + ":normalOnly";
      if (activeOnly && src) dtSrc = (dtSrc || src) + ":activeOnly";
      if (chargeOnly && src) dtSrc = (dtSrc || src) + ":chargeOnly";
      if (nativeOnly && src) dtSrc = (dtSrc || src) + ":nativeOnly";  // 批159 A建: 對稱activeOnly/chargeOnly尾碼慣例
      if (dmgFromStatus && src) dtSrc = (dtSrc || src) + ":dmgFromStatus";  // 禁近似令-批L: 避免與同戰法內其餘amp段共用dtSrc互相覆蓋(才辯機捷目前只有單一amp段, 此尾碼為未來多段並存預留)
      if (ifLeaderTopup && src) dtSrc = (dtSrc || src) + ":ifLeader";
      // 批44 A: ifLeaderIs top-up 尾碼 —— 同批41 B ifLeader top-up的理由(避免base段+差額段
      // 共用dtSrc被pushAdd同kind+同src去重互相覆蓋), 用於白毦兵等「若XX統領, 數值更高」家族的
      // base(無條件)+top-up(ifLeaderIs:"XX")拆法。
      if (ifLeaderIsTopup && src) dtSrc = (dtSrc || src) + ":ifLeaderIs";
      // 批91: stackTopup 尾碼(見上方宣告處註解) —— 血刃爭鋒onMaxStacks子效果專用, 避免與
      // 頂層常駐amp(同戰法名+同normalOnly, 無此尾碼)共用dtSrc互相覆蓋。
      if (stackTopup && src) dtSrc = (dtSrc || src) + ":stackTopup";
      // 批110新原語: e.valPerEnemyCmdPassive(enemy_tactic_count_scale族) —— 「敵軍每有一個
      // 指揮或被動戰法, 我軍...降低X%」措辭(國之楨榦), 取代舊有「conditional-count clause
      // 無DSL原語, 直接省略」的缺口(見tactics_parsed.json批109 _todo)。value = 每條敵方指揮/
      // 被動戰法貢獻的固定係數 × countEnemyCmdPassive(enemies)(見其定義處), 只在效果帶此欄位
      // 時才計算(未帶此欄位的既有全部mitig/amp資料為undefined, 短路為0且下方分支不讀
      // enemyCmdPassiveN, 零回歸), 供下方 k==="mitig" 分支消費(與 e.scale 縮放各自獨立疊乘,
      // 對稱 e.val 本身也可與 e.scale 並存的既有慣例)。
      const enemyCmdPassiveN = e.valPerEnemyCmdPassive != null ? countEnemyCmdPassive(enemies) : 0;
      // 批110修復: e.addOfCasterStat 施放者屬性快照 —— 批106落地時(濟貧好施)recipient恆為
      // excludeSelf:true 篩出的單一外部目標, caster.eff(f) 全函式只在該單一迭代讀一次, 從未
      // 暴露問題; 國之楨榦「我軍全體」(who:ally, 無excludeSelf, dests天然含caster本人)首次讓
      // dests 內出現「caster自己也是受益target之一」且同批還有其餘友軍——若沿用舊寫法逐u即時
      // 呼叫 caster.eff(f), dests[0]若恰為caster本人(隊伍慣例主將=index 0), 其自身那筆
      // pushStatAdd 會先改變 caster 當下值, 導致排在它後面的其餘友軍讀到「已被自舉加成過」的
      // caster.eff(f)(如command被自己的效果拉高後, 其餘友軍反而多收到20%×1.2而非20%×1.0),
      // 使受贈量隨dests陣列順序失真, 违反本文「提升值相當於自身[原始]統率的20%」對全體一致的
      // 語意(所有受益者應收到同一個基準值, 不因處理順序而異)。修法: 在dests迴圈外快照一次
      // caster當下四維(此次施放前的即時值, 不受本次效果任何一次push影響), k=="stat"分支
      // 全部改讀此快照而非即時caster.eff(f)。對批106濟貧好施(單一外部recipient, 迴圈只跑
      // 一次, snapshot與即時值本就相等)零回歸。
      // 兵書批E0: snap 含 charm(仙姿 charm→武/智); addOfCasterStat 可為數字(同屬性%)或字串(來源屬性+addRate)
      const casterStatSnap = e.addOfCasterStat != null
        ? { force: caster.eff("force"), intel: caster.eff("intel"), command: caster.eff("command"), speed: caster.eff("speed"), charm: caster.eff("charm") || 0 }  // 批165: charm併入eff()通用讀法
        : null;
      for (const u of dests) {
        // 批A(11筆高嚴重重建): k==="amp"+e.stackKey —— 對稱既有k==="stat"+e.stackKey(批42/43,
        // exploitLayers per-target疊層), 補上amp的per-target疊層變體。密計誅逆「使敵軍單體
        // (隨機)造成的最終傷害降低15%,持續2回合,最多疊加3次」——疊層對象是「被隨機選中的那個
        // 敵方單位」, 每次選中(可能重複選到同一人也可能選到不同人, 隨機性沿用既有pickTargets)
        // 就疊1層, 封頂maxStacks(3層)。刻意只做「per-target層數計數+累計總值重算後pushAdd
        // 刷新覆蓋」核心邏輯, 不搬既有stat stackKey的onMaxStacks/globalMax/e.add(平點)三個
        // 延伸功能(密計誅逆本身無「疊滿後額外效果」或「跨目標累計觸發全場效果」的原文語意,
        // 硬搬會增加未使用的複雜度且無資料驗證其正確性, 精簡版足夠表達本戰法需求; 若未來有
        // 戰法需要amp版onMaxStacks/globalMax再擴充, 屆時比照stat stackKey的模式加回)。用
        // 獨立Map(u.ampLayers, 與stat的exploitLayers分開, 避免不同k共用同一份計數器混淆語意)。
        if (k === "amp" && e.stackKey) {
          if (!u.ampLayers) u.ampLayers = new Map();
          const already = u.ampLayers.get(e) || 0;
          if (e.maxStacks == null || already < e.maxStacks) {
            // 批146(重啟檢查chunk2): e.bonusStackIfTargetHas({statuses,rate}) —— 江天長焰
            // 「若敵軍已處於灼燒或水攻狀態, 則有50%機率額外疊加1層」, 對稱sgz.py同批段落。
            let bonusAdd = 0;
            const bsith = e.bonusStackIfTargetHas;
            if (bsith && targetHas(u, bsith.statuses) && rnd() < (bsith.rate ?? 0.5)) bonusAdd = 1;
            let layers = already + 1 + bonusAdd;
            if (e.maxStacks != null) layers = Math.min(layers, e.maxStacks);
            u.ampLayers.set(e, layers);
            const perStack = e.perStack ?? svVal(e.val);
            const totalVal = perStack * layers;
            // 批125: who==="enemy" 且正值 → 易傷(負 mitig), 對稱下方非 stackKey 分支;
            // 淵然難測「傷害來源受到傷害提升」疊3 必須走 mitig。
            // 批140: 剛毅查核擴及 perStack<0(who:enemy時=「造成傷害降低」疊層debuff, 見
            // gangyiBlocks()涵蓋清單(c)), 取代舊版僅perStack>0且100%必定擋下的過窄實作;
            // 疊層計數(上方u.ampLayers.set)本身不受阻擋影響, 只有這次實際套用被機率擋下
            // (對稱下方非stackKey分支同一取捨)。
            if (who === "enemy" && perStack !== 0 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, perStack > 0 ? "易傷疊層" : "降傷疊層")); }
            else if (who === "enemy" && perStack > 0) u.pushAdd("mitig", -totalVal, e.dur, dtSrc, udFlags);
            else u.pushAdd("amp", totalVal, e.dur, dtSrc, udFlags);
            // 禁近似令-批K: e.stackId(dynamic_coef_from_counter族) —— 同時把本次疊層數寫進
            // 字串鍵索引 u.ampLayersById[stackId], 供另一個獨立效果(k==="settle"+e.perStackFrom,
            // 見其消費端)跨效果讀取「這個目標身上, 這個具名疊層計數器目前疊了幾層」, 解決
            // JSON序列化下兩個效果物件無法互相持有物件參考(只能用共同約定的字串id間接引用)
            // 的問題(密計誅逆「第6回合斬殺傷害率100%+25%×最終降傷施加次數」——settle結算時
            // 需要讀取「本段amp-stackKey疊層」的當下層數代入coef公式)。
            if (e.stackId) { u.ampLayersById = u.ampLayersById || {}; u.ampLayersById[e.stackId] = layers; }
            if (TRACE) lg(`　▸ ${u.nm} 疊層 第${layers}層（累計易傷/減傷${(totalVal * 100).toFixed(1)}%）`);
          }
          // 已達maxStacks: 語意上「這個目標已無法再疊」, 不做任何pushAdd(既有累計值維持不變,
          // 對稱stat stackKey的continue慣例, 差別是這裡沒有其餘k要處理無需continue跳出迴圈)。
        }
        else if (k === "amp") {
          let v = svVal(e.val); const ms = e.maxStack;
          // 批136工單B: e.triggerDecayRounds(可選) —— 圍師必闕「(壓制)觸發後每回合遞減1/3」
          // 本文明字(user 2026-07-29裁決「遞減計數獨立於重檢, 觸發後計數起跑」——不因閘門
          // 逐回合重新判定通過就重置回滿值, 是「首次通過閘門的那一刻」開始的獨立時鐘, 之後
          // 不論後續每回合重新判定gate是true或false, 只要gate通過就套用「以那個起點回合起算,
          // 每經過1回合線性衰減掉1/e.triggerDecayRounds」的當前值——0回合差=100%原值(如39%),
          // 1回合差=2/3(26%), 2回合差=1/3(13%), 3回合差以上=0)。走到這裡代表本效果已通過上方
          // ifEnemyCountHas等全部前置閘門(確定要套用), 記錄「這個(caster,效果物件參照)組合
          // 第一次真正走到這裡的caster.ownRound」為起點, 用Map存在caster身上(以效果物件參照
          // 為鍵, 對稱既有ampLayers「per-(target,效果)計數」慣例, 但這裡是per-(caster,效果)
          // ——不可把此狀態存在e本身: TACTICS表內同一戰法物件會被多個caster共享參照, 存在e上
          // 會讓不同caster的觸發時間互相污染)。未帶e.triggerDecayRounds的既有全部amp效果不
          // 受影響(v維持svVal(e.val)原值, 零回歸)。
          // 批166(禁近似戰役chunk8 pass2, 韜心惑敵A2): e.scaleCompare(spec:{stat,div}) ——
          // amp的v在此已於per-dest迴圈(for u of dests)內逐一計算, 天然可讀到「本次這個u」,
          // 補上「施放者vs本次這個目標」同一屬性差值縮放(scaleCompareOf, 對稱既有t.scaleCompare/
          // eh.scaleCompare族但這裡是效果級val本身), 精確表達「受雙方智力差影響」這類逐目標
          // 動態magnitude縮放(區別於e.scale只讀施放者單方屬性)。韜心惑敵「敵軍智力低於自身
          // 的武將造成主動戰法傷害降低15%→30%(受雙方智力差影響)」首次使用。
          if (e.scaleCompare) v *= scaleCompareOf(caster, u, e.scaleCompare);
          if (e.triggerDecayRounds) {
            if (!caster.decayTriggerRound) caster.decayTriggerRound = new Map();
            if (!caster.decayTriggerRound.has(e)) caster.decayTriggerRound.set(e, caster.ownRound);
            const decayStage = caster.ownRound - caster.decayTriggerRound.get(e);
            v *= Math.max(0, 1 - decayStage / e.triggerDecayRounds);
          }
          // 批105: 剛毅(gangyi)查核 —— who==="enemy"&&v>0時, 本效果會轉譯成負mitig套用到目標
          // u身上(=u的『受到傷害』被提高, gangyiBlocks()涵蓋清單(d)); who==="enemy"&&v<0時
          // 是直接negative amp(=u『造成的傷害』被降低, 涵蓋清單(c), 圍師必闕「(壓制)造成謀略
          // 傷害降低」正屬此類——user 2026-07-29實錘「SP朱的圍師必闕有機率掛不上法官盾」的
          // 具體案例, 批105舊版只查核v>0這一支, 完全漏接圍師必闕這種v<0的壓制段)。
          // 批140: 改用gangyiBlocks(u)機率查核(取代舊版u.gangyi>0直接100%必定擋下), 對稱user
          // 戰報實錘「[賈詡]由於『剛毅』的效果, 『受到兵刃傷害增加』對其無效」的用語但改為機率
          // 事件。dmgType措辭沿用e.dmgType(phys/intel), 未帶則用通用「傷害」。
          if (who === "enemy" && v !== 0 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, v > 0 ? `受到${e.dmgType === "intel" ? "謀略" : e.dmgType === "phys" ? "兵刃" : ""}傷害增加` : `造成${e.dmgType === "intel" ? "謀略" : e.dmgType === "phys" ? "兵刃" : ""}傷害降低`)); }
          // 批167(禁近似戰役chunk9, 鴟苕鳳姿A1): e.scaleByTargetLoss(truthy旗標, 非數值本身
          // ——量級仍讀e.val, 對稱既有stackKey/scaleAtPrep等布林路由旗標慣例) —— 本amp效果
          // 改推入獨立"ampTargetLossMax"通道(消費見doNormalAttack()普攻主段, 讀取當次攻擊
          // 目標的損兵比例動態縮放), 不進一般"amp"通道(那裡只吃caster自身固定值, 無法表達
          // 「受目標損失兵力影響」)。
          else if (e.scaleByTargetLoss) u.pushAdd("ampTargetLossMax", v, e.dur, dtSrc, udFlags, ms);
          else who === "enemy" && v > 0 ? u.pushAdd("mitig", -v, e.dur, dtSrc, udFlags, ms) : u.pushAdd("amp", v, e.dur, dtSrc, udFlags, ms);
        }
        // 禁近似令-批K: k==="dmgShare"(engine_wiring_gaps_misc族) —— 「使其任一目標受到傷害時
        // 會回饋X%傷害給其他敵軍」的傷害轉嫁給隊友機制(連環計), 消費端見 hit() 內 dst.dmgShare
        // 判斷式。取代舊有「用amp(敵全體固定+15%受傷)作EV代理近似, 方向類似但觸發條件/轉移
        // 對象皆與原文不同」的結構性近似。
        else if (k === "dmgShare") {
          // 批151(重啟檢查chunk7): e.healToCaster(可選) —— 連環計「相當於傷害值X%的治療給
          // 龐統自身」與「回饋X%傷害給其他敵軍」同一顆scale(intel)分別各自svVal()一次(各自
          // 獨立套用capVal/scaleAtPrep等既有svVal機制), healCaster固定存caster(本效果的施放者
          // 本人引用, 非u——u是中鐵鎖連環的敵方目標), 供 hit() 內 dst.dmgShare 消費端讀取。
          u.dmgShare = { pct: svVal(e.val), dur: e.dur ?? 2, healCaster: e.healToCaster ? caster : null, healPct: e.healToCaster ? svVal(e.healToCaster) : 0 };
          if (TRACE) lg(`　▸ ${u.nm} 中鐵鎖連環(受傷回饋${(svVal(e.val) * 100).toFixed(1)}%給隊友${e.healToCaster ? `, ${(svVal(e.healToCaster) * 100).toFixed(1)}%治療給${caster.nm}` : ""})`);
        }
        else if (k === "mitig" && e.stackKey) {
          // 禁近似令-批K: mitig+e.stackKey(對稱既有amp+e.stackKey per-target疊層變體, 見上方
          // k==="amp"分支)——離月「友軍受到治療時,40%機率+3%減傷,可疊5層,持續2回合」需要
          // 每次觸發對目標疊1層(而非固定值), 沿用amp的ampLayers計數器與相同的疊層演算法。
          if (!u.ampLayers) u.ampLayers = new Map();
          const already = u.ampLayers.get(e) || 0;
          if (e.maxStacks == null || already < e.maxStacks) {
            const layers = already + 1;
            u.ampLayers.set(e, layers);
            const perStack = e.perStack ?? svVal(e.val);
            const totalVal = perStack * layers;
            // 批140: 剛毅查核 —— who==="enemy"&&totalVal<0時是「受到傷害提高」疊層debuff(涵蓋
            // 清單(d)), 對稱k==="amp"+stackKey分支同一取捨(疊層計數本身不受阻擋, 只擋這次
            // 實際套用)。全庫既有唯一使用場景(離月)who==="ally"恆為正值buff, 不受影響, 純為
            // 未來若有who:enemy的mitig+stackKey debuff資料預先補齊, 零回歸。
            if (who === "enemy" && totalVal < 0 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, `受到${e.dmgType === "intel" ? "謀略" : e.dmgType === "phys" ? "兵刃" : ""}傷害增加疊層`)); }
            else u.pushAdd("mitig", totalVal, e.dur, dtSrc, udFlags);
            if (e.stackId) { u.ampLayersById = u.ampLayersById || {}; u.ampLayersById[e.stackId] = layers; }
          }
        }
        else if (k === "mitig") {
          // 批110: e.valPerEnemyCmdPassive優先於e.val(見上方dests迴圈外enemyCmdPassiveN宣告處
          // 詳細註解) —— 國之楨榦「敵軍每有一個指揮或被動戰法, 我軍降低3%(受統率影響)」:
          // 原始值=係數×N, 再經svVal()套用e.scale(command)縮放, 兩段縮放各自獨立(N由戰場現況
          // 決定「基準量」, scale再依施放者統率縮放「每一份的幅度」, 與原文「受統率屬性影響」
          // 修飾整體語意一致)。未帶此欄位的既有全部mitig資料維持原行為(mv=svVal(e.val), 零回歸)。
          // 批170(聚石成金A3): e.scaleIfTargetTag(見tagScaleFactor docstring)——「(對黃巾武將
          // 生效時,受統帥影響)」, 對非黃巾標籤的u乘1(flat值不受影響), 未帶此欄位時同樣乘1
          // (既有全部mitig資料零回歸)。
          const mv = svVal(e.valPerEnemyCmdPassive != null ? e.valPerEnemyCmdPassive * enemyCmdPassiveN : e.val) * tagScaleFactor(u, caster, allies, e.scaleIfTargetTag);
          // 批105: 剛毅(gangyi)查核 —— 「受到傷害提高」施加通道之二。k==="mitig"本身
          // who==="enemy"&&val<0時是直接負mitig(不經上方k==="amp"分支轉譯, 見掣刀斫敵等真實
          // 資料precedent「使敵軍單體受到的兵刃傷害提高X%」直接用k:"mitig"+who:"enemy"+
          // val:負值表達), 與上方amp分支是同一組「受到傷害提高」語意的兩條獨立實作通道(涵蓋
          // 清單(d)), 剛毅查核比照辦理。批140: 改用gangyiBlocks(u)機率查核(取代舊版
          // u.gangyi>0直接100%必定擋下)。
          if (who === "enemy" && mv < 0 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, `受到${e.dmgType === "intel" ? "謀略" : e.dmgType === "phys" ? "兵刃" : ""}傷害增加`)); }
          else u.pushAdd("mitig", mv, e.dur, dtSrc, udFlags, e.maxStack);
          // 批119工單A: e.dotBurnPenalty(mitig k專屬companion) —— 藤甲兵本文完整句「我軍全體
          // 受到兵刃傷害降低...但處於灼燒狀態時每回合額外損失兵力(傷害率300%);若兀突骨統領,
          // 則...降低(傷害率250%)」, 過去只落地前半句mitig減傷, 灼燒懲罰半句完全缺失(見
          // tactics_parsed.json舊_todo「巧婦難為無米之炊」)。「誰有藤甲兵減傷誰就有灼燒懲罰」
          // ——直接掛在同一mitig效果物件上, 綁同一組dests(不新增獨立effect/獨立dests解析),
          // 對每個受益者u標記u.dotBurnPenalty(dur比照本效果e.dur, 藤甲兵為99=恆定全戰鬥),
          // 消費端見dotSettle()。
          // 兀突骨統領值選: e.dotBurnPenalty.coefIfLeaderIs比對隊伍主將(allies[0])武將名,
          // 對稱既有e.ifLeaderIs(批44 A)判斷式, 但這裡是「取代懲罰係數」而非「整段效果生效
          // 與否」的閘門(懲罰本身無條件存在, 只有量級250%/300%二選一)——不能借用頂層
          // e.ifLeaderIs(那會連本效果核心減傷段也一併被擋下, 與原文「不論誰統領核心減傷皆
          // 生效」矛盾), 故在此companion內部自行判斷, 於施加當下(prep, 主將身分全戰恆定)
          // 一次性決定, 不隨戰中重算。
          if (e.dotBurnPenalty) {
            const bp = e.dotBurnPenalty;
            let bpCoef = bp.coef;
            if (bp.coefIfLeaderIs && !caster.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
              const names = Array.isArray(bp.coefIfLeaderIs.names) ? bp.coefIfLeaderIs.names : [bp.coefIfLeaderIs.names];
              if (allies && allies[0] && allies[0].g && names.includes(allies[0].g.name)) bpCoef = bp.coefIfLeaderIs.coef;
            }
            u.dotBurnPenalty = { statusName: bp.statusName || "灼燒", coef: bpCoef, kind: e.dmgType || e.kind || t.kind || "phys", dur: e.dur ?? 99 };
          }
        }
        // 批H: critUp(會心/奇謀機率, val加法累積) / critDmgUp(會心/奇謀傷害幅度, 疊在基礎
        // +100%之上) —— 走與amp/mitig相同的pushAdd加法疊加通道, 由 damage() 於傷害結算時
        // 讀 addbonus("critUp"/"critDmgUp", dmgType, ...) 消費(見該函式對稱段落), dmgType
        // 依本文用詞路由: "phys"=會心(兵刃暴擊)/"intel"=奇謀(謀略暴擊)。與amp/mitig的差異
        // 純粹是消費端不同(amp直接乘傷害基數, critUp是擲骰rate/critDmgUp是命中後幅度), 資料
        // 層加法疊加/scale/ifLeader/dmgType等既有原語組合全部原樣沿用, 零新增targeting邏輯。
        // critUp+e.stackKey(對稱k==="amp"+e.stackKey, 見上方詳細註解) —— 逆鱗「受到傷害時,
        // 3%機率獲得10%會心,可疊加2次」需要per-target疊層(裝備效果src固定為null, push_add
        // 的max_stack去重機制以src為鍵, 對裝備效果不生效, 必須用獨立的id(e)鍵疊層計數器,
        // 與amp/stat的stackKey機制完全對稱, 只是掛在critLayers/crit_layers獨立Map, 避免與
        // ampLayers/exploitLayers混淆)。
        else if (k === "critUp" && e.stackKey) {
          if (!u.critLayers) u.critLayers = new Map();
          const already = u.critLayers.get(e) || 0;
          if (e.maxStacks == null || already < e.maxStacks) {
            const layers = already + 1;
            u.critLayers.set(e, layers);
            const perStack = e.perStack ?? svVal(e.val);
            const totalVal = perStack * layers;
            u.pushAdd("critUp", totalVal, e.dur, dtSrc, udFlags);
            if (TRACE) lg(`　▸ ${u.nm} 會心疊層 第${layers}層（累計會心機率${(totalVal * 100).toFixed(1)}%）`);
          }
        }
        else if (k === "critUp") {
          // 批165(禁近似戰役chunk7 pass2, 西涼鐵騎A1新原語): e.scaleIfLeaderIs({names,scale,
          // scaleDiv}) —— 「若馬騰統領,則提高會心機率受速度影響」的條件式scale**覆寫**(非
          // 疊加topup): 對稱既有e.ifLeaderIs(布林門)但這裡不是「門檻」而是「命中時把原本
          // 無條件的裸值改用scale縮放版本, 未命中維持裸值不縮放」, 與白毦兵/丹陽兵那種
          // 「base+額外topup(各自獨立val相加)」的雙態語意不同(topup無法表達「同一個base值
          // 本身在特定條件下改用縮放版本」), 見tactics_parsed.json西涼鐵騎._todo舊揭露。
          // 用allies[0](隊伍主將, 不論是否為caster本人, 對稱ifLeaderIs既有判斷式)武將名比對。
          let cuVal165 = e.val;
          if (e.scaleIfLeaderIs && !caster.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
            const cuNames = Array.isArray(e.scaleIfLeaderIs.names) ? e.scaleIfLeaderIs.names : [e.scaleIfLeaderIs.names];
            if (allies && allies[0] && allies[0].g && cuNames.includes(allies[0].g.name)) {
              cuVal165 = e.val * scaleOf(caster, e.scaleIfLeaderIs.scale, e.scaleIfLeaderIs.scaleDiv);
            }
          }
          u.pushAdd("critUp", svVal(cuVal165), e.dur, dtSrc, udFlags, e.maxStack);
        }
        else if (k === "critDmgUp") u.pushAdd("critDmgUp", svVal(e.val), e.dur, dtSrc, udFlags, e.maxStack);
        // 批16: immuneTo(單項控制免疫) —— isImmuneTo(k) 只免疫清單內控制類型, 與 insight(全免) 並列判斷
        // 批52h: 成功施加後 fireControlled(機鑑反彈); opt.noCtrlReflect 時跳過
        // 批63: applyControlDur()呼叫新增caster/udStatic/src三參數(見其上方大段註解)——
        // caster持有autoUndispelChance(功不唐捐)時, 成功套用的實例會標記undispellable;
        // src供未來戰報來源顯示(effectSrcName(t,e))。
        // 批140: 剛毅查核(涵蓋清單(a)控制族) —— 在既有fear/insight/isImmuneTo/shield/next三道
        // 防線之前新增第四道: who==="enemy"時, 剛毅持有者以gangyiBlocks(u)機率擋下本次控制
        // 施加嘗試(獨立於insight全免/isImmuneTo單項免疫/rollCtrlImmuneGate機率免疫, 剛毅未持有
        // 或機率不中時完全不影響既有判定鏈)。
        else if (k === "stun") { if (fearBlocksControl(caster)) { /* 恐懼: 施加控制失敗 */ } else if (who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "震懾")); } else if (!u.insight && !u.isImmuneTo("stun") && !rollCtrlImmuneGate(u)) { if (applyControlDur(u, "stun", e.dur ?? 1, "stun", allies, enemies, opt.noCtrlReflect, caster, !!e.undispellable, effectSrcName(t, e))) { if (TRACE) lg(`　▸ ${u.nm} 陷入震懾(全禁)`); } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的震懾效果，本次不覆蓋`); } else { fireSelfReactive(u, "ctrlImmune", 1); if (TRACE) lg(`　▸ ${u.nm} 免疫震懾`); } }  // 禁近似令-批L: 免疫格擋觸發ctrlImmune事件(一身是膽)
        else if (k === "silence") { if (fearBlocksControl(caster)) { } else if (who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "計窮")); } else if (!u.insight && !u.isImmuneTo("silence") && !rollCtrlImmuneGate(u)) { if (applyControlDur(u, "silence", e.dur ?? 1, "silence", allies, enemies, opt.noCtrlReflect, caster, !!e.undispellable, effectSrcName(t, e))) { if (TRACE) lg(`　▸ ${u.nm} 陷入計窮(禁主動戰法)`); } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的計窮效果，本次不覆蓋`); } else { fireSelfReactive(u, "ctrlImmune", 1); if (TRACE) lg(`　▸ ${u.nm} 免疫計窮`); } }
        else if (k === "disarm") { if (fearBlocksControl(caster)) { } else if (who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "繳械")); } else if (!u.insight && !u.isImmuneTo("disarm") && !rollCtrlImmuneGate(u)) { if (applyControlDur(u, "disarm", resolveDur(e, caster, allies) ?? 1, "disarm", allies, enemies, opt.noCtrlReflect, caster, !!e.undispellable, effectSrcName(t, e))) { if (TRACE) lg(`　▸ ${u.nm} 陷入繳械(禁普攻)`); } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的繳械效果，本次不覆蓋`); } else { fireSelfReactive(u, "ctrlImmune", 1); if (TRACE) lg(`　▸ ${u.nm} 免疫繳械`); } }
        else if (k === "chaos") { if (fearBlocksControl(caster)) { } else if (who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "混亂")); } else if (!u.insight && !u.isImmuneTo("chaos") && !rollCtrlImmuneGate(u)) { if (applyControlDur(u, "chaos", e.dur ?? 1, "chaos", allies, enemies, opt.noCtrlReflect, caster, !!e.undispellable, effectSrcName(t, e))) { if (TRACE) lg(`　▸ ${u.nm} 陷入混亂(敵我不分)`); } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的混亂效果，本次不覆蓋`); } else { fireSelfReactive(u, "ctrlImmune", 1); if (TRACE) lg(`　▸ ${u.nm} 免疫混亂`); } }  // 批12 ModeF
        // 英雄命世/柳沁: 恐懼 —— 本文「造成傷害或施加控制時有20%失敗(叛逃/潰逃40%)」, 絕非混亂
        // 施加恐懼本身不走 fearBlocksControl(恐懼非震懾/計窮等硬控列表; 本文括號定義的是持有者失敗率)
        else if (k === "fear" && who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "恐懼")); }  // 批140: 剛毅查核(涵蓋清單(a))
        else if (k === "fear") {
          const newDur = e.dur ?? 1;
          if (newDur > (u.fearDur || 0)) {
            u.fearDur = newDur;
            let base = e.failProb ?? 0.2;
            let flee = e.failProbFlee ?? 0.4;
            // 失敗率「受智力影響」: 施加時以施放者 scale 鎖定(對稱 rateScale 慣例)
            if (e.scale || e.failScale) {
              const sc = scaleOf(caster, e.failScale || e.scale, e.scaleDiv);
              base = Math.max(0, Math.min(1, base * sc));
              flee = Math.max(0, Math.min(1, flee * sc));
            }
            u.fearFailBase = base;
            u.fearFailFlee = flee;
            if (TRACE) lg(`　▸ ${u.nm} 陷入恐懼（傷/控失敗${Math.round(base * 100)}%，潰逃叛逃${Math.round(flee * 100)}%）`);
          } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的恐懼效果，本次不覆蓋`);
        }
        // 狀態疊加精修批(追加規則): 洞察比照unique_strongest——只有本次施加確實「同等或
        // 更強」而真的套用(applyControlDur回傳true)時, 才觸發解除既有控制的副作用; 較弱的
        // 洞察施加完全跳過(不解控、不覆蓋dur)。
        // 批63: 洞察是buff(非「自身施加的負面狀態」), 刻意不傳caster(留undefined)——
        // rollAutoUndispel(undefined)恆回傳false不消耗rnd(), 洞察實例的undispellable只能靠
        // udStatic(資料若明確標記)決定, 不會因caster持有功不唐捐而自動獲得(見
        // applyControlDur()新增註解)。「施加時同時解除既有控制」這個副作用維持既有無條件
        // 行為不變(不檢查stun/silence/disarm/chaos/ambush的undispellable旗標——
        // undispellable語意上只保護against dispelUnit()這類明確的「驅散」效果, 不延伸到
        // 洞察這個不同機制的副作用, 屬本批明確的實作取捨, 非user另有明文裁決)。
        // 批64: 洞察為具名功能性增益, 成功套用(applyControlDur回傳true)後廣播on:"buffed"事件
        // (奉令平虜); 延長閉包經_ctrl setter(+=1保留undispellable/src, 見_setCtrlDur()註解)。
        else if (k === "insight") { if (applyControlDur(u, "insight", e.dur ?? 1, "insight", allies, enemies, opt.noCtrlReflect, undefined, !!e.undispellable, effectSrcName(t, e))) { u.stun = 0; u.silence = 0; u.disarm = 0; u.chaos = 0; u.ambush = 0; buffedFor(u, allies, enemies, "洞察", by => { u.insight = u.insight + by; }, opt); } }
        // 批105: 剛毅(gangyi) —— 新建狀態, 取代虛實奇謀effects[2]過去誤用的insight(全免控制)。
        // 簡單duration buff, 對稱insight/first/rigorous既有寫法(取max, 非疊加; 廣播
        // on:"buffed"), 不掛_ctrl控制族(理由見Unit建構子this.gangyi欄位註解)。實際擋下弱體
        // 施加的效果見gangyiBlocks()查核與其涵蓋清單(見該函式定義處註解)。
        // 批140: e.blockRate/e.blockRateScale(選填, 對稱既有rate/rateScale命名慣例) ——
        // 剛毅狀態本身的「弱體施加無效化機率」(wiki本文17.5%→35%), 與e.rate/e.rateScale(剛毅
        // 這個buff本身被「授予」的機率25%→50%)是兩個獨立數值, 不可共用欄位。用施放者(caster,
        // 法正)當下intel算好後鎖定存入u.gangyiBlockRate(縮放基準判定理由見
        // tactics_parsed.json虛實奇謀effects[2]._note), 取max(同gangyi dur慣例, 防止多來源
        // 疊加時互相覆蓋成較弱值——雖然現況全庫僅虛實奇謀單一來源, 為未來擴充保守處理)。
        else if (k === "gangyi") {
          u.gangyi = Math.max(u.gangyi, e.dur ?? 1);
          if (e.blockRate != null) {
            const gbr = Math.max(0, Math.min(1, e.blockRate * (e.blockRateScale ? rateScaleOf(caster, e.blockRateScale, e.blockRateScaleDiv) : 1)));
            u.gangyiBlockRate = Math.max(u.gangyiBlockRate || 0, gbr);
          }
          buffedFor(u, allies, enemies, "剛毅", by => { u.gangyi += by; }, opt);
        }
        else if (k === "immune") { u.pushImmune(e.types, e.dur); if (TRACE) lg(`　▸ ${u.nm} 獲得控制免疫〔${(e.types || []).join("、")}〕`); }  // 批16: immuneTo
        // 狀態疊加精修批(追加規則): 先攻比照unique_strongest
        // 批63: 先攻同insight, 是buff, 刻意不傳caster(見上方insight分支註解同理)
        // 批64: 先攻同insight廣播on:"buffed"(成功套用時)。
        else if (k === "first") { if (applyControlDur(u, "first", e.dur ?? 1, "first", allies, enemies, opt.noCtrlReflect, undefined, !!e.undispellable, effectSrcName(t, e))) buffedFor(u, allies, enemies, "先攻", by => { u.first = u.first + by; }, opt); }
        // 批76: convertNormal —— 「普通攻擊轉為X傷害」真轉換(取代額外追加一段攻擊的近似)。
        // dests常搭配who:"leader"(深謀遠慮「我軍主將普通攻擊轉為謀略傷害」——傳承戰法, 持有者
        // 未必是主將, 故用既有who:"leader"選標而非who:"self"), 直接改寫u.normalKindOverride
        // (見Unit建構式/doNormalAttack()消費端), 常駐(dur無需追蹤, 對稱其餘"直到戰鬥結束"類
        // 一次性設定寫法, 如teamGate/pierce等)。
        else if (k === "convertNormal") { u.normalKindOverride = e.kind || "intel"; if (e.coef != null) u.normalCoefOverride = e.coef; }  // 批89: e.coef(可選)——轉換後普攻本體的傷害率倍率(深謀遠慮1.2), 見Unit建構式normalCoefOverride註解
        // 批167(禁近似戰役chunk9, 鴟苕鳳姿A2): k==="normalTargetSel" —— 「普通攻擊...且
        // 鎖定敵方兵力最低單體」(engine_limitations.md§13缺口, 首次落地), 設定持有者
        // normalTargetSel旗標(見Unit建構式/pickTarget()消費端), e.sel(targetSel準則字串,
        // 預設"minTroop")。
        else if (k === "normalTargetSel") { u.normalTargetSel = e.sel || "minTroop"; }
        // 狀態疊加精修批: 嚴密(赴湯蹈火賦予, 見 Unit 建構子 this.rigorous 欄位註解) —— 純
        // 偵測旗標buff, 對稱既有first/insight單值buff慣例(取max, 不套用unique_strongest,
        // 非user規則列舉的9個具名狀態之一, 屬本批為實作抵禦conditional例外開關新增的輔助
        // 欄位)。
        // 批64: 嚴密同屬具名增益, 廣播on:"buffed"(max()刷新無「是否真的套用」訊號, 每次施加
        // 皆廣播——「獲得」語意涵蓋刷新, 見buffedFor()註解)。
        else if (k === "rigorous") { u.rigorous = Math.max(u.rigorous, e.dur ?? 1); buffedFor(u, allies, enemies, "嚴密", by => { u.rigorous += by; }, opt); }
        // 批18: ambush(遇襲, 先攻的反面/遲緩) —— 不鎖行動(仍可行動), 只影響排序(見 fight() 的
        // effFirst 三檔排序鍵)。insight(全免)/immuneTo(單項免疫)可免, 同其他控制類慣例。
        // 狀態疊加精修批(追加規則): 遇襲比照控制類同套unique_strongest(唯一+同等或更強擋新)
        // 批63: 傳caster/udStatic/src(遇襲屬「自身施加的負面狀態」, 接功不唐捐, 同stun/
        // silence/disarm/chaos)
        else if (k === "ambush") { if (who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "遇襲")); } else if (!u.insight && !u.isImmuneTo("ambush") && !rollCtrlImmuneGate(u)) { if (applyControlDur(u, "ambush", e.dur ?? 1, "ambush", allies, enemies, opt.noCtrlReflect, caster, !!e.undispellable, effectSrcName(t, e))) { if (TRACE) lg(`　▸ ${u.nm} 陷入遇襲(行動遲滯)`); } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的遇襲效果，本次不覆蓋`); } else { fireSelfReactive(u, "ctrlImmune", 1); if (TRACE) lg(`　▸ ${u.nm} 免疫遇襲`); } }  // 批140: 剛毅查核(涵蓋清單(a))前置於insight/immune判定
        // 批61新原語: k==="ctrlImmuneChance" —— 以逸待勞「下次受到控制狀態時25%→40%機率(受
        // 智力影響)免疫」, 設定u.ctrlImmuneChance(一次性pending), 消費見rollNextCtrlImmune()/
        // rollCtrlImmuneGate()(已接線於上方stun/silence/disarm/chaos/ambush五個施加點)。
        else if (k === "ctrlImmuneChance") {
          u.ctrlImmuneChance = { prob: e.prob ?? 0, scale: e.scale || null, scaleDiv: e.scaleDiv };
          if (TRACE) lg(`　▸ ${u.nm} 獲得下次受控免疫的待觸發判定〔${Math.round((e.prob ?? 0) * 100)}%〕`);
        }
        // 批61新原語: k==="autoUndispel" —— 功不唐捐「自身施加的負面狀態有35%→70%機率(受智力
        // 影響)不可被驅散」, 設定u.autoUndispelChance(who:"self"時u即caster), 消費見
        // rollAutoUndispel()(現僅接線k==="dot"施加點, 見dotEntry構築處, 範圍/技術理由詳見該
        // 函式docstring)。
        else if (k === "autoUndispel") {
          u.autoUndispelChance = { prob: e.prob ?? 0, scale: e.scale || null, scaleDiv: e.scaleDiv };
          if (TRACE) lg(`　▸ ${u.nm} 自身施加的負面狀態獲得機率不可驅散〔${Math.round((e.prob ?? 0) * 100)}%〕`);
        }
        // 批61新原語: k==="teamDamageSplit" —— 義心昭烈「我軍全體受到傷害時分攤25%→50%傷害」,
        // 廣播套用在dests(who:"ally"預設全體存活我軍)身上, 消費見hit()內applyTeamSplit()。
        // ratio用caster(施放者)自身屬性縮放(若e.scale), 非個別受益目標u的屬性。
        else if (k === "teamDamageSplit") {
          const ratio = e.scale ? Math.max(0, Math.min(1, (e.val ?? 0) * scaleOf(caster, e.scale, e.scaleDiv))) : (e.val ?? 0);
          u.teamSplitRatio = ratio;
          u.teamSplitDur = Math.max(u.teamSplitDur || 0, e.dur ?? 1);
          if (TRACE) lg(`　▸ ${u.nm} 加入我軍分攤傷害〔${Math.round(ratio * 100)}%〕`);
        }
        // 批42: e.stackKey(truthy旗標) —— stat 效果的「每次觸發對目標疊加1層」模式, 取代既有
        // add/mult 二選一的「單次套用」語意。原文族: 傲睨王侯「敵軍目標受普攻時觸發1個破綻,
        // 該目標降3%武智統速(受智力影響)可疊加」——每次事件命中對「這一個目標」疊1層, 疊層數
        // 上限 e.maxStacks(該目標本地破綻池耗盡), 用「效果物件」當Map鍵掛在目標身上
        // (u.exploitLayers, 見Unit建構式註解), 每層量級 e.perStack(預設0.03)×lockedScaleOf
        // (「數值鎖定準備階段」慣例, calibration_anchors.json aoni_wanghou laws「prep鎖定再證」
        // ——同場多層恆定%, 不因戰鬥中智力浮動重算)。用pushMod(同src同stat「刷新覆蓋」既有慣例)
        // 每次重新算「當前層數×每層量級」的總乘數並覆寫, 天然等同疊加(因為新值已包含新層數),
        // 不需要另外的疊加型pushXxx原語。
        // 禁近似令-批K: e.fromStack(dynamic_coef_from_counter族, stat版) —— 「本效果不自己
        // 疊層, 改為註記同一持有者身上既有k:"stack"計數器(this.stack, 由stack效果驅動amp的
        // 既有per-caster疊層通道)額外驅動一個stat屬性」, 註記後交給 eff() 的即時讀取(見其
        // 對 this.stack.statField/statPerVal 的消費, 對稱既有 this.stack.per×this.stack.n
        // 驅動amp的寫法)天然隨u.stack.n逐回合成長同步變動, 不需要每回合重新pushStatAdd。供
        // 弓腰姬「依自身擁有的功能性增益數量額外提傷並疊加武力」——傷害段(stack驅動amp)與武力
        // 段用同一個計數器動態同步, 取代舊有「取單層滿級值18點靜態近似, 與傷害段動態疊層不
        // 同步」的做法。若u.stack尚未建立(effects陣列順序異常)則安全側no-op。
        else if (k === "stat" && e.fromStack) {
          if (u.stack) { u.stack.statField = e.stat; u.stack.statPerVal = e.perStackVal ?? 0; }
        }
        else if (k === "stat" && e.stackKey) {
          if (!u.exploitLayers) u.exploitLayers = new Map();
          const already = u.exploitLayers.get(e) || 0;
          // 批159 A建(禁近似戰役chunk1 pass2, 傲睨王侯升格): e.globalPoolShare(truthy) ——
          // 對稱既有e.maxStacks(每目標本地池固定上限, 全庫既有用例如虎侯), 但這裡「本地池上限」
          // 不是寫死常數, 而是e.globalMax(場上總量, 如15個破綻)在「首次真正觸發時當下存活的
          // 敵軍」之間平均分配(向下取整, 餘數依陣列順序分給前面的敵軍多1顆——15個破綻÷3敵=
          // 5/5/5整除場合零回歸舊版硬編maxStacks:5; 若非3人隊或首次觸發時已有敵軍陣亡, 按
          // 「當下存活敵軍平均分配」動態計算, 而非死板假設恆為3人隊)。日版wiki原文(agy查證,
          // scratchpad/_deapprox_anchor_wiki_raw.txt)「間隙は敵軍全体に分散しており」(破綻
          // 分散在全體敵軍間)未載明確切分配公式, 均分是wiki語意範圍內最直接的讀法(非任意
          // 編造), 分配結果一次性快照存於caster.exploitShareBase(整場戰鬥固定, 不隨後續
          // 敵軍陣亡重算——wiki同樣未提及陣亡重分配規則, 保守維持首次分配結果不變動)。
          let effMaxStacks = e.maxStacks;
          if (e.globalPoolShare && e.globalMax != null) {
            if (!caster.exploitShareBase) {
              const aliveEnemies = enemies.filter(x => x.alive);
              const n = Math.max(1, aliveEnemies.length);
              caster.exploitShareBase = { list: aliveEnemies, base: Math.floor(e.globalMax / n), extra: e.globalMax % n };
            }
            const sb = caster.exploitShareBase;
            const idx = sb.list.indexOf(u);
            effMaxStacks = sb.base + (idx >= 0 && idx < sb.extra ? 1 : 0);
          }
          // 批42: 該目標本地破綻池若已耗盡(達effMaxStacks), 語意上「已無破綻可觸發」——之後同一
          // 目標再受普攻, 不應再刷新/計入任何東西(非「持續疊加但封頂」, 是「這個池子空了」)。
          // 用 continue(跳過dests迴圈本次u, 非return——本函式外層還有t.effects的其餘效果段
          // 待處理, return會誤將它們一併跳過)避免重複pushMod/誤增全場計數。
          if (effMaxStacks != null && already >= effMaxStacks) continue;
          const layers = already + 1;
          u.exploitLayers.set(e, layers);
          // 禁近似令-批K: e.stackId(dynamic_coef_from_counter族, 對稱amp/mitig+stackKey既有
          // stackId寫入) —— 絕地反擊「自己每次受兵刃傷害+3→6點武力,最大疊加10次;第5回合根據
          // 疊加次數對敵軍全體造成傷害」需要另一個獨立的dot效果(見k==="dot"+e.coefFromStack
          // 消費端)跨效果讀取「自己身上這個具名疊層計數器目前疊了幾層」, 供第5回合AoE傷害的
          // coef動態代入, 與ampLayersById共用同一個字串鍵命名空間(self-stacking時u===caster)。
          if (e.stackId) { u.ampLayersById = u.ampLayersById || {}; u.ampLayersById[e.stackId] = layers; }
          const sc = lockedScaleOf(caster, e);
          // 批43 A: e.add(平點疊層) —— 批42 stackKey原先只支援 e.stat+mult(逐層%乘算, 如傲睨
          // 王侯), 全庫兄弟遷移掃描發現「可疊加N次」家族另有平點(add)疊層形態(如虎侯「+15點
          // 統率, 可疊加5次」——每層固定+15點, 非百分比)。同一 stackKey 骨架(exploitLayers計數
          // /maxStacks封頂/onMaxStacks/globalMax全部沿用不變), 差別只在最終套用的原語(pushMod
          // mult vs pushStatAdd add)與量級公式(mult是"1-per×layers×sc"的乘法衰減, add是單純
          // "perStack×layers×sc"的疊加平點, 無0.95下限保護的必要, 平點不會出現mult型「全屬性
          // 歸零/負值」的極端情形)。e.add(truthy旗標, 非數值本身——量級仍讀e.perStack, 沿用
          // 既有欄位命名, add僅作為「選add分支還是mult分支」的路由旗標避免新增額外欄位)。
          const perStack = e.perStack ?? 0.03;
          if (e.add) {
            const totalAdd = perStack * layers * sc;
            // 批113: e.stats(陣列, 對稱既有k==="stealStat"+e.stats「同一次觸發同時套用多項
            // 屬性, 但只共用同一次選標/疊層計數」精神) —— 權僭九鼎「統率+智力兩維同時增加」
            // user裁決(2026-07-24): 過去統率/智力各自獨立成一個effect物件、各自獨立50%擲骰
            // (見tactics_parsed.json權僭九鼎批113前_note), 兩維可能各自觸發不同次數(層數不
            // 同步)。改為單一effect物件帶e.stats:["command","intel"], 共用同一份
            // exploitLayers疊層計數(layers)與同一份lockedScaleOf鎖定值(sc)——單一次擲骰
            // (單一e.rate判定)同時決定兩維是否同時各自+totalAdd, 天然保證兩維層數恆相等。
            // 未帶e.stats的既有資料(虎侯等)退回單一e.stat(向後相容, 零回歸)。
            const statFields = e.stats || [e.stat];
            for (const st of statFields) u.pushStatAdd(st, totalAdd, e.dur ?? 99, src, udFlags);
            if (TRACE) lg(`　▸ ${u.nm} 疊層 第${layers}層（累計${statFields.map(st => STAT_ZH[st] || st).join("/")}+${totalAdd.toFixed(1)}, 受${STAT_ZH[e.scale] || e.scale}影響）`);
          } else {
            const totalMult = 1 - Math.min(0.95, perStack * layers * sc);  // 0.95下限防止全屬性歸零/負值(既有SCALE_CLAMP同族安全側保護, 本效果無實測樣本佐證超過maxStacks後的極端行為, 保守夾住)
            u.pushMod(e.stat, totalMult, e.dur ?? 99, src, udFlags);
            if (TRACE) lg(`　▸ ${u.nm} 破綻 第${layers}層（累計${STAT_ZH[e.stat] || e.stat}×${totalMult.toFixed(3)}, 受${STAT_ZH[e.scale] || e.scale}影響）`);
          }
          // 批42: e.onMaxStacks(效果陣列, 選填) —— 該目標本地破綻池首次耗盡(layers達maxStacks)
          // 時額外套用的一次性效果段(如傲睨王侯「單目標破綻全觸發→1回合虛弱+受傷提高15%持續2
          // 回合」), 用exploitCapped(Set<效果物件>)去重, 確保同一目標只觸發一次(之後即使繼續
          // 被普攻, layers已封頂不再增加, 也不重複觸發此段)。用合成單效果戰法遞迴呼叫
          // applyEffects: caster仍傳原持有者(holder, 保持scale=智力縮放的基準人物不變, 對應
          // 「受智力影響」是持有者的智力, 非目標的), 目標則靠who:"eventTarget"+opt.evtTarget:u
          // 精確指定為u(此目標), 不能用who:"self"(那會需要caster=u, 但caster換成u會連帶讓
          // scale錯誤地改用目標智力, 兩者互斥, 故採eventTarget機制解耦「持有者(scale基準)」
          // 與「效果套用目標」)。
          if (e.onMaxStacks && effMaxStacks != null && layers >= effMaxStacks) {
            if (!u.exploitCapped) u.exploitCapped = new Set();
            if (!u.exploitCapped.has(e)) {
              u.exploitCapped.add(e);
              if (TRACE) lg(`　▸ ${u.nm} 破綻全觸發（本地池耗盡, ${layers}/${effMaxStacks}）`);
              for (const sub of e.onMaxStacks) applyEffects(caster, null, { effects: [sub], kind: t.kind || "phys" }, allies, enemies, { reactive: true, evtTarget: u, tacType });  // 批103: tacType透傳(合成t無.type, 見applyEffects頂端attrFlags註解)
            }
          }
          // 批42: e.globalMax/e.globalEffects(選填) —— 持有者視角跨目標累計觸發次數(不論落在
          // 哪個目標身上, 每次成功疊層都+1, 見exploitGlobal掛在caster/holder身上而非目標),
          // 達到e.globalMax(原文「場上所有破綻」15個)且尚未觸發過時, 套用e.globalEffects
          // (如傲睨王侯「敵軍群體2人武智統速降20%」)。fired旗標防重複觸發(一次性語意)。
          if (e.globalMax != null && e.globalEffects) {  // 走到這裡代表上面已通過「本地池未耗盡」的continue閘門(見already>=maxStacks時已continue跳過), 故此處必為新層, 不需再額外檢查capped
            if (!caster.exploitGlobal) caster.exploitGlobal = new Map();
            const g = caster.exploitGlobal.get(e) || { n: 0, fired: false };
            if (!g.fired) {
              g.n += 1;
              if (g.n >= e.globalMax) {
                g.fired = true;
                if (TRACE) lg(`　▸ ${caster.nm} 破綻全場觸發（累計${g.n}/${e.globalMax}）`);
                for (const sub of e.globalEffects) applyEffects(caster, null, { effects: [sub], kind: t.kind || "phys" }, allies, enemies, { reactive: true, tacType });  // 批103: tacType透傳
              }
            }
            caster.exploitGlobal.set(e, g);
          }
        }
        // 批62新原語: stackCounter —— 「持有者對目標累積純計數疊層(無伴隨數值效果), 滿層
        // 消耗(可選歸零重新累積)並觸發onMaxStacks」, 血刃爭鋒「酣斗」首次落地。與既有
        // k==="stat"+e.stackKey(exploitLayers, 批42)的差異: 那族每疊1層都立即對目標套用
        // 漸增的stat mult/add數值效果(傲睨王侯「該目標降3%可疊」), 而「酣斗」本身疊層時
        // 不對目標產生任何屬性/傷害效果, 純粹是「集滿3層」的計數門檻——若強行沿用k=="stat"
        // 分支(e.perStack:0的零效果stat mod), 每層仍會憑空push一筆毫無意義的stat mod(語意
        // 不乾淨), 故獨立新k, 只做計數+onMaxStacks觸發, 不寫入任何mods/adds/statAdds。
        // 共用同一個 u.exploitLayers Map儲存(鍵=效果物件本身, 與k=="stat"+stackKey/
        // k=="amp"+stackKey/k=="critUp"+stackKey等既有per-target疊層家族天然不互相干擾,
        // 不同k各自的效果物件是不同的鍵), 但完全獨立分支(不觸碰既有k=="stat"+stackKey程式碼,
        // 零回歸風險)。
        //
        // e.resetOnMax(選填, truthy) —— 滿層觸發onMaxStacks後, 是否歸零重新累積(可重複觸發)。
        // 與既有exploitCapped「一次性封頂, 之後永遠不再觸發」(傲睨王侯語意)相反: 血刃爭鋒
        // 「消耗全部酣斗效果」明確是消耗動作(疊滿3層→清空→可從0重新疊起), 「額外提升效果不可
        // 疊加」指的是後續onMaxStacks授予的自身增傷buff本身不逐次累加(靠onMaxStacks子效果
        // 沿用既有pushAdd同src「刷新覆蓋」慣例天然滿足, 非本欄位職責), 不是「疊層計數只能
        // 觸發一次」。省略e.resetOnMax時維持既有exploitCapped一次性封頂語意(向後相容, 供未來
        // 若有其餘戰法需要「純計數無數值效果+一次性capstone」組合可沿用)。
        else if (k === "stackCounter") {
          if (!u.exploitLayers) u.exploitLayers = new Map();
          const already = u.exploitLayers.get(e) || 0;
          const maxN = e.maxStacks ?? 99;
          if (!e.resetOnMax && u.exploitCapped && u.exploitCapped.has(e)) continue;  // 一次性封頂語意(向後相容exploitCapped慣例): 已觸發過就不再累積/不再重複觸發
          const layers = Math.min(maxN, already + 1);
          u.exploitLayers.set(e, layers);
          if (TRACE) lg(`　▸ ${u.nm} 累積〔${effectSrcName(t, e) || t.nameZh || "?"}〕層數 第${layers}層`);
          if (layers >= maxN) {
            if (TRACE) lg(`　▸ ${u.nm} 疊層已滿(${layers}/${maxN})，觸發消耗效果`);
            if (e.onMaxStacks) {
              for (const sub of e.onMaxStacks) applyEffects(caster, null, { effects: [sub], kind: t.kind || "phys", nameZh: t.nameZh }, allies, enemies, { reactive: true, evtTarget: u, tacType });  // 批103: tacType透傳
            }
            if (e.resetOnMax) u.exploitLayers.set(e, 0);
            else { if (!u.exploitCapped) u.exploitCapped = new Set(); u.exploitCapped.add(e); }
          }
        }
        else if (k === "stat") {
          const ms = e.maxStack; const statField = resolveStatField(u, e.stat);
          // 禁近似令-批K: e.addPerBuffType({types,per}) —— rate_self_dynamic族的stat版本
          // (原供弓腰姬「每多1個功能性增益狀態,提高自身9→18點武力」動態疊加使用; 批106:
          // user戰報實錘此段實為「事件驅動」而非「當下即時計數快照」——凌統先攻等增益是逐次
          // 個別觸發+18各自累計, 非隨當下持有種類數浮動, 弓腰姬改走k=="buffCountArm"+
          // buffedFor()新增k=="statOnBuff"事件監聽通道(見其定義), 不再使用本分支; addPerBuffType
          // 保留為通用原語供未來其餘「讀當下增益種類數驅動stat」的戰法使用, 非死代碼)。add=
          // per×count(封頂由呼叫端於e.maxCount控制)。
          // 無雙CO批1: 三分支統一改用resolveDur(e, caster, allies)取代直接讀e.dur —— 對從未
          // 帶e.extendDur的既有效果(全庫絕大多數)完全零行為改變(resolveDur在e.extendDur缺席
          // 時原樣透傳e.dur, 見其定義處註解), 只在帶e.extendDur時才會依機率延長, 供武聖之子
          // 「降低敵軍統率最高武將統率, 持續1回合, 並有90%機率增加1~3持續回合」使用。
          // 批106: e.addOfCasterStat(transfer轉移族, stat版) —— 濟貧好施「將自身屬性的
          // 20%→40%移交給兵力最低友軍」語意重建: 過去誤用mult(受贈者自身屬性再放大),
          // 本欄位改讀「施放者(caster)當下各屬性值」為基數, ×係數轉flat add, 精確表達
          // 「以捐贈方數值為基準的平移」(取代victim現有值封頂的stealStat語意——這裡caster
          // 必定有此數值可捐, 非「偷取, 可能不足額」)。stat:"all"時武/智/統/速四維各自獨立
          // 讀caster.eff(該欄位)(不含魅力charm——stat:"all"字面就是四維, 見下方fields定義,
          // 批165起charm雖已併入eff()通用讀法可被stat效果修改, 但"all"語意仍天然只及於四維,
          // 無需另外exclude), 既有stat:"all"單一劃一數值機制無法表達「各自基數不同」
          // 的per-stat轉移, 故拆成4個獨立pushStatAdd呼叫。user戰報實錘(2026-07-23批106):
          // 受贈者增量精確等於施放者同回合減量(平移, 非各自獨立百分比), 只要本效果與自身
          // mult:0.6減損段共用同一次t.effects陣列迴圈、且本效果排在減損段「之前」(讀取caster
          // 當下值早於自身被打折), 兩者自然鏡射相等(受贈0.4×原值==自身損失0.4×原值)。
          // 批110: 改讀dests迴圈外的casterStatSnap(見上方宣告處詳細註解)取代即時caster.eff(f)
          // ——國之楨榦「我軍全體」(dests含caster本人)首次暴露單一外部recipient(濟貧好施)
          // 從未出現的「caster自己那筆push先發生, 污染後續友軍讀到的caster.eff(f)」順序依賴
          // 問題, snapshot使全部受益者(含caster自己)一致讀到「施放前那一刻」的基準值。
          if (e.addOfCasterStat != null) {
            // 兵書批E0: 字串=來源屬性名 + e.addRate(蠻勇非勇 智+=武×16% / 仙姿 武智+=魅力×6%)
            if (typeof e.addOfCasterStat === "string") {
              const srcStat = e.addOfCasterStat;
              const rate = e.addRate != null ? e.addRate : 1;
              const base = casterStatSnap[srcStat] != null ? casterStatSnap[srcStat] : 0;
              u.pushStatAdd(statField, base * rate, resolveDur(e, caster, allies), src, udFlags, ms);
            } else {
              const fields = e.stat === "all" ? ["force", "intel", "command", "speed"] : [statField];
              for (const f of fields) {
                const amt = casterStatSnap[f] * e.addOfCasterStat;
                u.pushStatAdd(f, amt, resolveDur(e, caster, allies), src, udFlags, ms);
              }
            }
          }
          else if (e.addPerBuffType) {
            const cnt = Math.min(e.addPerBuffType.maxCount ?? 99, countActiveBuffTypes(caster, e.addPerBuffType.types || []));
            u.pushStatAdd(statField, svAdd((e.addPerBuffType.per ?? 0) * cnt), resolveDur(e, caster, allies), src, udFlags, ms);
          }
          // 批163(禁近似戰役chunk5 pass2, 淑懿之德A1新原語, 對稱sgz.py同批段落, 取代批126於
          // engine.js從未落地的缺口——jS原本完全無multPerBuffType消費端, pass1「sgz.py已有
          // e.multPerBuffType分支」複核後發現sgz.py那個分支本身是死代碼(見sgz.py同批註解),
          // 本批兩引擎同時真正落地): e.multPerBuffType({types,per,maxCount})——「每擁有1種
          // 功能性狀態,提升X%」, mult=1+per×countActiveBuffTypes(caster,types)(封頂maxCount,
          // 對稱既有addPerBuffType)。用svMult()縮放(delta=mult-1受e.scale/e.scaleAtPrep影響,
          // 與既有mult分支一致)。用caster(施放者)計數, 對稱addPerBuffType同款設計。
          else if (e.multPerBuffType) {
            const cnt = Math.min(e.multPerBuffType.maxCount ?? 99, countActiveBuffTypes(caster, e.multPerBuffType.types || []));
            const mv = svMult(1 + (e.multPerBuffType.per ?? 0) * cnt);
            if (who === "enemy" && mv < 1 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, `${STAT_ZH[statField] || statField}降低`)); }
            else u.pushMod(statField, mv, resolveDur(e, caster, allies), src, udFlags, ms);
          }
          // 批140: 剛毅查核 —— who==="enemy"時, e.add<0(平點降低)/e.mult<1(乘算降低)是屬性
          // 下降debuff(gangyiBlocks()涵蓋清單(b), 如武聖之子「降低敵軍統率最高武將統率」);
          // addOfCasterStat/addPerBuffType兩支(轉移/事件計數族)全庫既有全部使用場景皆
          // who:"ally"贈與機制, 刻意不查核(見tactics_parsed.json虛實奇謀effects[2]._note
          // 範圍界定說明)。
          else if (e.add != null) {
            // 批170(聚石成金A2): e.scaleIfTargetTag(見tagScaleFactor docstring)——「(對黃巾
            // 武將生效時,受主將魅力影響)」, 非黃巾標籤目標乘1(維持既有flat +68點不變); 未帶
            // 此欄位的既有全部stat.add資料同樣乘1(零回歸)。
            const av = svAdd(e.add) * tagScaleFactor(u, caster, allies, e.scaleIfTargetTag);
            if (who === "enemy" && av < 0 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, `${STAT_ZH[statField] || statField}降低`)); }
            // 批167(禁近似戰役chunk9, 鴆毒A1): e.trueStack —— 本文明寫「可無限疊加」(無封頂
            // 字樣)時, 取代舊版同src(t.nameZh)刷新覆蓋(每次重施只刷新為單次值, 無法表達
            // 無限疊加語意)。傳undefined取代src, 對稱既有「src為假值時pushStatAdd略過去重,
            // 每次呼叫皆新增獨立實例」慣例(見resolveEnemyLeaderAction()「威武並昭」selfSpeedIfLeader
            // 段落precedent), 每次命中各自成一筆獨立statAdds entry, 永久累加不刷新、不封頂。
            else u.pushStatAdd(statField, av, resolveDur(e, caster, allies), e.trueStack ? undefined : src, udFlags, ms);
          }
          else {
            // 批171(潛龍陣沒收分支): e.multRevoked(選填) —— 持有者(u, who:"self"時即caster
            // 本人)恰為leaderStatusRevoked=true的真實主將時, 改用此替代mult(潛龍陣自身四維
            // 15%→5%屬性提升降級, 見tactics_parsed.json._note)取代e.mult。未帶此欄位的既有
            // 全部stat.mult資料維持原行為(零回歸)。
            const mv = svMult((e.multRevoked != null && u.leaderStatusRevoked) ? e.multRevoked : (e.mult ?? 1));
            if (who === "enemy" && mv < 1 && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, `${STAT_ZH[statField] || statField}降低`)); }
            else u.pushMod(statField, mv, resolveDur(e, caster, allies), src, udFlags, ms);
          }
        }  // 裝備平加(add)與乘算(mult)擇一; 批52 maxStack; 批I: e.stat==="maxStat"動態解析(resolveStatField); 批106: e.addOfCasterStat(見上方詳細註解)
        // 批23 A3: dot 結算優先讀 e.kind(戰法整體是兵刃 t.kind="phys", 但灼燒/水攻類 dot 段
        // 依原文「受智力影響」應走謀略傷害類型, 過去誤用 t.kind 導致傷害類型錯位, 如天降火雨
        // 兵刃戰法掛的灼燒本應是 intel 類, 若戰法整體改記 kind="phys" 會連帶把 dot 也算成
        // 兵刃), 無 e.kind 時 fallback t.kind(向後相容既有無 e.kind 的 dot 資料)。
        else if (k === "huchen") {
          // 批52d: 虎嗔(將門虎女負面狀態)
          u.huchen = {
            base: e.base ?? e.coef ?? 0.20,
            per: e.per ?? 0.30,
            hits: 0,
            maxHits: e.maxHits ?? 3,
            left: e.dur ?? 1,
            caster,
            kind: e.kind || t.kind || "phys",
            src: t.nameZh || "虎嗔",
            ampOnSettle: e.ampOnSettle ?? 0.08,
            ampMaxStack: e.ampMaxStack ?? 99,
          };
          if (TRACE) lg(`　▸ ${u.nm} 陷入虎嗔`);
        }
        // 批140: 剛毅查核 —— who==="enemy"時DoT(灼燒/中毒/潰逃/叛逃等具名持續傷害狀態)屬弱體
        // 施加(gangyiBlocks()涵蓋清單(e))。圍師必闕「(叛逃)DoT」正是user 2026-07-29實錘案例
        // 的另一段(與amp壓制段合稱user描述的「圍師必闕有機率掛不上」, 見amp分支同批註解)。
        // 用if/else包住整段(而非continue), 阻擋時完全不呼叫damage()/不寫入u.dots(無任何副
        // 作用殘留, 對稱「這次施加從未發生」的語意, 而非「施加了但傷害是0」)。
        else if (k === "dot" && who === "enemy" && gangyiBlocks(u)) {
          if (TRACE) lg(gangyiBlockMsg(u, "持續傷害狀態"));
        }
        else if (k === "dot") {
          // 批52续: e.coefLeader —— 主將時更高傷害率
          let dotCoef = e.coef ?? 0.5;
          if (e.coefLeader != null && isLeaderCtx(caster, allies)) dotCoef = e.coefLeader;  // 批163: 潛龍陣treatAsLeaderForEffects放行
          // 禁近似令-批K: e.coefFromStack(dynamic_coef_from_counter族) —— coef不是固定值,
          // 而是「基礎值+每層增量×caster身上具名疊層計數器(見k==="stat"+e.stackKey+e.stackId
          // 消費端寫入ampLayersById)的當下層數」。絕地反擊「第5回合根據(自己受兵刃傷害觸發的)
          // 疊加次數對敵軍全體造成傷害(60%→120%,每次+7%→14%)」——取代舊有「第5回合單一觸發
          // 用EV rate=0.125折算全戰鬥期望值」的近似, 改為真正逐次疊加後、在第5回合精確讀取
          // 當下疊層數代入coef公式(base+per×layers)。
          if (e.coefFromStack) {
            const layers = (caster.ampLayersById && caster.ampLayersById[e.coefFromStack.id]) || 0;
            dotCoef = (e.coefFromStack.base ?? 0) + (e.coefFromStack.per ?? 0) * layers;
          }
          // 批68撤銷(user權威錨點haozhao_dot_20260714, 郝昭金城湯池灼燒五點戰報逐字記錄):
          // 移除批60的 `if (e.scale) dotCoef *= scaleOf(caster, e.scale, e.scaleDiv);` 接線
          // ——決定性雙重計算檢驗: 同敵智下施放智396→464傷害比實測1.205, 純公式(atk-def已
          // 內建屬性差, 無額外倍率)預測1.207(吻合, 誤差<0.2%), 疊批60×scaleOf(intel)倍率
          // 預測1.333(偏離實測10%+, 明顯過高)。damage()裡「受X屬性影響」的語意本就內建於
          // atk/def的選擇(kind==="intel"時atk=施放者智力/def=目標智力, 否則atk=施放者武力/
          // def=目標統率, 見上方damage()), e.scale再乘一次同屬性的scaleOf()等於用同一份
          // 「受X影響」重複計算兩次(kind一次+scale一次), 這才是批59發現的「scale死欄位」
          // 真正該有的下場: 資料早已正確記載該用哪個屬性(即e.kind/t.kind), 死欄位不需要被
          // 接線, 需要的是確認kind本身歸屬正確(批68一併核對37筆scale段的kind, 5筆不符已
          // 直接修正kind並清空scale, 見tactics_parsed.json各段_note)。dot照舊只走
          // damage(caster,u,dotCoef,kind)這唯一路徑, 不再有第二層縮放。詳見
          // calibration_anchors.json haozhao_dot_20260714(user五點原始戰報/回歸擬合/
          // 雙重計算判定式, 此定則同時適用未來所有DoT類效果)。
          // 禁近似令-批K: e.pierce:true —— 「無視防禦」(獅子奮迅叛逃狀態), 強制本段 dot 傷害
          // 完全無視目標 mitig(見 damage() 的 forcePierce 第9參數), 與 caster 自身的 pierce
          // 累加值(會影響caster所有傷害來源)無關, 只影響這一個dot段本身。
          // 批52g: dots[3]=具名狀態(水攻/沙暴…)
          // 禁近似令-批L: dotStatusName 只解析一次, 同時餵給 damage()(供 e.dmgFromStatus 過濾,
          // 才辯機捷)與 dots[3](既有具名狀態標籤, 供 ifTargetHas/rateStatusBonus 等既有消費端),
          // 確保兩處讀到的是同一份名稱, 不會出現「兩套獨立解析結果不一致」的情形。
          const dotStatusName = resolveDotName(e, t);
          // 狀態疊加精修批(user規則 status_stacking_detail_20260712): DoT(灼燒/中毒/潰逃/
          // 水攻/沙暴/叛逃等具名持續傷害狀態) = 刷新(refresh)覆蓋, 唯一(非共存)——前批
          // u.dots.push 不去重, 把DoT當共存清單是錯的(同名DoT會疊加成多份逐回合掉血, 高估
          // 傷害); 改為「同名DoT(以狀態名為鍵)新施加時覆蓋舊的(用最新的coef/dur/來源),
          // 不並存多個」。
          // 鍵優先用可解析的具名狀態(dotStatusName, 如灼燒/水攻…); 解析不到時(DOT_NAME_
          // BY_TACTIC未收錄的其餘dot效果)退而用來源戰法名(src)當鍵——同一戰法重複施加自己
          // 的DoT視為同一狀態覆蓋刷新, 不同(尚未具名的)戰法各自的DoT仍視為彼此獨立(保守不
          // 變, 對稱急救/block等本批「無法判斷時保守維持既有行為」的原則)。只影響「找相同
          // 鍵是否覆蓋」的判斷(dots[4], 本批新增第5欄), dots[3](具名狀態本身)欄位值不變,
          // 不影響 targetHas/dmgFromStatus 等既有讀取端。
          const dotKey = dotStatusName || src;
          // 批61: 功不唐捐「自身施加的負面狀態有X%機率不可被驅散」——caster持有autoUndispelChance
          // 時, 每次施加dot皆獨立擲骰(見rollAutoUndispel()), 命中則OR進本次dot的undispellable
          // 旗標(||e.undispellable, 資料撰寫時的靜態旗標優先/並存, 兩者皆可使其undispellable)。
          const dotUD = !!e.undispellable || rollAutoUndispel(caster);
          // 批87: e.kindByStat === "maxForceIntel" —— dot 傷害類型不再只能靜態寫死 e.kind/
          // t.kind, 而是依施放者當下武力/智力較高一項動態決定(十面埋伏/圍師必闕本文「受武力
          // 或智力最高一項影響」——過去 dot 分支結構性不支援 kindByStat(僅主coef段/extraHits/
          // activeFiredFor 三處既有支援, 見批A/批75), 兩筆資料只能靜態選 kind:"phys" 且未
          // _note揭露為近似)。對稱既有主coef段(6448行)/extraHits段(2967行)的同名判斷式, 僅
          // 新增這一個判斷分支, e.kindByStat 缺席時完整維持原行為 e.kind||t.kind||"intel"
          // (零回歸)。
          const dotKind = e.kindByStat === "maxForceIntel" ? (caster.eff("force") >= caster.eff("intel") ? "phys" : "intel") : (e.kind || t.kind || "intel");
          // 批107: dotEntry[5]=caster/[6]=srcTag(施放者+統計來源名, 供dotSettle()逐回合掉血
          // 時歸因回caster的對戰列表統計), 沿用第7/8欄新增(對稱既有dots[4]新增擴充慣例), 不
          // 影響既有只讀前5欄的消費端(collectDebuffTokens/decayDurations等)。
          // 批176(user實戰戰報856自傷校準錨點dita_wodun_burn_penalty_20260808): dotEntry[8]=
          // 本次push實際採用的dotCoef(即上方damage()呼叫的coef參數)——供dotSettle()的
          // dotBurnPenalty(藤甲兵灼燒懲罰)改用「與d[0]同一push快照按比例縮放」取代批141的
          // 「d[0]×bp.coef」設計(見dotSettle()"批176"註解詳細推導: 856實測值僅能用
          // d0×(bp.coef/此次dotCoef)精確重現, d0×bp.coef會系統性低估近半)。
          const dotEntry = [damage(caster, u, dotCoef, dotKind, undefined, undefined, undefined, undefined, !!e.pierce, dotStatusName), e.dur, dotUD, dotStatusName, dotKey, caster, effectSrcName(t, e) || t.nameZh, resolveDotAliasNames(e), dotCoef];
          const dotIdx = u.dots.findIndex(dd => dd.length > 4 && dd[4] === dotKey);
          if (dotIdx >= 0) u.dots[dotIdx] = dotEntry; else u.dots.push(dotEntry);
          // 遊戲式戰報批: DoT施加瞬間過去無TRACE(見上方dotSettle()逐回合掉血的對應補充), 用
          // effectSrcName(既有函式, 供未來戰報「執行來自X的狀態」的來源顯示名)組訊息。
          if (TRACE) lg(`　▸ ${u.nm} 陷入【${dotStatusName || "持續傷害"}】狀態（來源:${effectSrcName(t, e) || "?"}，每回合${Math.round(dotEntry[0])}，持續${e.dur}回合）`, { etype: "status", status: dotStatusName || null, src: effectSrcName(t, e) || null });
        }
        // 批165(禁近似戰役chunk7 pass2, 臨機制勝A2新原語): randomStatusDot —— 「若敵軍已有
        // 中毒狀態,則使其隨機獲得灼燒/叛逃/沙暴狀態中的一種,同等傷害率再疊一份」。dests(本效果
        // 的who:"enemy"+n:2+ifTargetHas:"中毒", 已由上方通用dests解析段用gatePool
        // filter-then-pick精確解出「已中毒的敵軍(至多2人)」候選池)內每個目標**各自獨立**
        // 擲一次三選一——不可用既有k=="either"(鷹視狼顧precedent): 該原語只操作單一tgt並
        // 遞迴呼叫applyEffects, 對n>1的群體dests無法逐一各自獨立擇一(整批只會擲同一次骰選
        // 同一種狀態套給所有人, 與原文「隨機獲得...中的一種」逐人独立語意不符), 故新增本k
        // 直接在dests迴圈內部逐一處理。傷害寫入機制與k=="dot"一致(u.dots push, dotKey用
        // 選中狀態名, 與主段中毒dotKey="中毒"不同鍵故並存疊加, 非覆蓋刷新)——效果陣列相序
        // 要求本段排在主中毒段**之前**(見tactics_parsed.json臨機制勝effects[0]._note), 讀到
        // 的才是「這次中毒尚未套上之前」的舊狀態。
        else if (k === "randomStatusDot") {
          const rsdChoices = e.choices || [];
          if (rsdChoices.length) {
            const pick = rsdChoices[Math.floor(rnd() * rsdChoices.length)];
            const rsdKind = pick.kindByStat === "maxForceIntel" ? (caster.eff("force") >= caster.eff("intel") ? "phys" : "intel") : (pick.kind || t.kind || "intel");
            const rsdName = pick.name || null;
            const rsdDur = pick.dur ?? e.dur ?? 2;
            const rsdUD = !!pick.undispellable || !!e.undispellable || rollAutoUndispel(caster);
            const rsdDmg = damage(caster, u, pick.coef ?? 0.5, rsdKind, undefined, undefined, undefined, undefined, !!pick.pierce, rsdName);
            const rsdKey = rsdName || ((src ? src : "?") + ":rsd");
            const rsdEntry = [rsdDmg, rsdDur, rsdUD, rsdName, rsdKey, caster, effectSrcName(t, e) || t.nameZh];
            const rsdIdx = u.dots.findIndex(dd => dd.length > 4 && dd[4] === rsdKey);
            if (rsdIdx >= 0) u.dots[rsdIdx] = rsdEntry; else u.dots.push(rsdEntry);
            if (TRACE) lg(`　▸ ${u.nm} 已中毒, 額外隨機陷入【${rsdName || "持續傷害"}】狀態（每回合${Math.round(rsdEntry[0])}，持續${rsdDur}回合）`, { etype: "status", status: rsdName || null });
          }
        }
        // 批62新原語: dotBurstNow —— 「立即結算(剩餘回合×每回合傷害一次打出), 不清除狀態」
        // (水淹七軍「第三次及之後施放時,有40%機率(受武力影響)立即結算敵軍全體的水攻傷害(不
        // 清除狀態)」)。與既有k=="settle"(猛毒/密計誅逆疊層爆發, 結算後u.settle=null清除)
        // 語意相反——這裡是「把DoT剩餘總傷害提前支付一次, 但DoT本身完全不受影響, 之後仍照常
        // 按原排程逐回合繼續扣血」, 等同一次性額外bonus傷害(而非「兌現後歸零」的結算), 精確
        // 對應原文「不清除狀態」的明文要求。e.statusName(選填)——只結算u.dots中具名狀態符合
        // 此名稱者(dots[3], 見dot k-type施加處dotStatusName), 省略時結算該目標身上全部dot。
        // 讀u.dots既有[damage,dur,undispellable,statusName,dotKey]結構(每格皆已是k=="dot"
        // 分支push階段用caster當下屬性算定的快照數字, 見dotSettle()逐回合只重播dots[0]的既有
        // 慣例), 不新增任何欄位, 只是把「dots[0]×dots[1]」(每回合傷害×剩餘回合數=尚未結算的
        // 總傷害)提前當下一次性扣血, dots陣列本身(含dur)完全不動, 之後dotSettle()/
        // decayDurations()仍按原節奏繼續運作。
        else if (k === "dotBurstNow") {
          let burst = 0;
          for (const d of u.dots) {
            if (e.statusName && d[3] !== e.statusName) continue;
            const amt = d[0] * d[1];
            if (amt <= 0) continue;
            u.troop -= amt; u.wounded += amt * woundedRate(CUR_R); fireSelfReactive(u, "dmgThreshold", bumpDmgAccum(u, amt));
            burst += amt;
          }
          // 批105: e.stageName(選填, 通用原語, 非戰法專屬) —— 「同一戰法依施放次數/階段顯示
          // 不同名稱」的戰報階段名(水淹七軍第三次+施放顯示「水淹七軍-軍神」, 見tactics_parsed.
          // json effects[]資料層填值, 引擎本身不硬編任何戰法名, 只認這個通用欄位是否存在)。
          if (TRACE && burst > 0) {
            const stagePfx = e.stageName ? `執行【${e.stageName}】的結算效果，` : "";
            lg(`　▸ ${stagePfx}${u.nm}【${e.statusName || "持續傷害"}】狀態提前結算(剩餘回合傷害一次打出,狀態不清除) -${Math.round(burst)}`, { etype: "dot", status: e.statusName || null });
          }
        }
        // 批64: 連擊(extra)為具名功能性增益, 廣播on:"buffed"(奉令平虜); 延長閉包對pushAdd
        // 回傳的adds條目entry[2]+=1(僅在dur為有限數字時, 防undefined dur的NaN污染)。
        // 兵書批E0: extra 接 scale/rateScale（奇正相生「受智力影響」）；曲線用 rateScaleOf（機率族）
        else if (k === "extra") {
          let _exVal = e.val;
          if (e.scale) _exVal = e.val * (e.scaleAtPrep ? lockedRateScaleOf(caster, e, "scale", "scaleDiv") : rateScaleOf(caster, e.scale, e.scaleDiv));
          else if (e.rateScale) _exVal = e.val * (e.scaleAtPrep ? lockedRateScaleOf(caster, e) : rateScaleOf(caster, e.rateScale, e.rateScaleDiv));
          const bEnt = u.pushAdd("extra", _exVal, e.dur, src);
          buffedFor(u, allies, enemies, "連擊", by => { if (Number.isFinite(bEnt[2])) bEnt[2] += by; }, opt);
        }
        // 禁近似令-批K: splash(splash_aoe_primitive族) —— 「普攻命中目標時, 濺射傷害給目標
        // 同部隊其他武將」的真群攻, 取代extra(額外傷害輸出, 施放者視角常駐加成)近似(瞋目橫矛/
        // 象兵「群攻(普攻時對同部隊其他武將濺射70%/50%傷害)」)。val=濺射傷害率(相對於普攻本身
        // 100%的比例), 累加式(pushAdd, 同extra/pierce既有慣例), 消費端見 doNormalAttack()。
        else if (k === "splash") {
          // 批125: e.valLeader —— 槊血縱橫「群攻54%/主將60%」; 對稱 rateup/lifesteal valLeader
          const _spVal = (e.valLeader != null && isLeaderCtx(caster, allies)) ? e.valLeader : e.val;  // 批163: 潛龍陣treatAsLeaderForEffects放行
          u.pushAdd("splash", _spVal, e.dur, src);
          // 批167(禁近似戰役chunk9, 矢志不移A1): e.procRate(**刻意不用e.rate**——applyEffects()
          // 通用eRate前置閘門會把任何效果的e.rate當成「這個效果段這次要不要套用」的一次性
          // 機率消耗掉, 若沿用e.rate會使splash推入bonus本身在prep擲骰階段就被那道通用閘門
          // 攔下, 與doNormalAttack()每次攻擊各自判定的per-attack語意衝突、機率被複合稀釋,
          // 踩坑記錄見下方) —— 濺射本身帶機率(取代舊版val EV折算, 如「群攻100%但只有50%
          // 機率發動」不再寫成val:0.5固定折半, 而是val:1.0+procRate:0.5真骰)。另開獨立
          // "splashRate"加成通道(同dur/src, 累加式), 消費端doNormalAttack()讀取後對splash
          // 判定骰(rnd()<splashRate)才觸發；未帶e.procRate的既有splash戰法(瞋目橫矛/象兵/
          // 橫掃千軍/虎踞鷹揚)splashRate通道恆為0, 消費端維持無骰必觸發(零回歸)。
          if (e.procRate != null) u.pushAdd("splashRate", e.procRate, e.dur, src);
        }
        // 批26 B2: e.stackPer(可選, "round"預設/"cast") —— 過去疊層只有「每回合+1層」(見下方
        // fight() 主迴圈 tick 遞增), 原文常見「每次發動後傷害率提升X」(如水淹七軍/陷陣突襲)是
        // 「本戰法每次成功發動」才+1層, 與回合數無關。"cast"模式改由 applyStackCast() 在戰法
        // 命中/發動結算處呼叫遞增(見 fight() fire 分支)。刻意不覆寫既有 e.per 語意(per 一直是
        // "每層增傷倍率"數值欄位), 新增獨立欄位避免型別混淆。
        // 批37 B: 第三種遞增時機 "attack" —— 「每次普通攻擊後+1層」(如奮突「普通攻擊之後...
        // 最多疊加3次」), 掛在 dealtDamage 事件點(普攻確實命中造成傷害後遞增, 見 dealtDamage()
        // 頂端), 繳械/震懾無普攻的回合不會誤疊層(較舊的 round 近似精確)。
        // 批86: 第四種遞增時機 "dealtDamage" —— 「每次造成XX傷害後+1層」, 不限普攻(涵蓋普攻/
        // 兵刃戰法/突擊等任何造成傷害的手段), 對比"attack"模式硬性要求isNormal(僅普通攻擊)。
        // 長驅直入「戰鬥中，每次造成兵刃傷害後...」原文主語是「每次造成兵刃傷害」而非「每次
        // 普通攻擊」, 過去漏建stackPer導致落回預設"round"逐回合白嫖ramp(疊層與是否真的打中
        // 兵刃傷害完全脫鉤)——本模式改依e.dmgType(kind===stack.dmgType)精確限定觸發傷害類型,
        // 不看isNormal, 見dealtDamage()新增判斷式。
        else if (k === "stack") {
          // 批52续: 已有 stack 不重置 n(避免 charge 重入清零)
          const sp = e.stackPer || "round";
          // 批76: 疊層計數器統一掛在caster(施放者)身上並由dests內每個u共享同一個物件參照
          // (取代過去「for(u of dests)各自建立獨立stack物件」的寫法) —— 長驅直入「每次造成
          // 兵刃傷害後, 使我軍全體造成的兵刃傷害提升...」的疊層次數應僅由caster自己的兵刃
          // 命中驅動(dealtDamage事件掛在src=caster本身遞增, 見dealtDamage()頂端stackPer:
          // "attack"分支), 但收益(amp加成讀取)應由我軍全體(who:"ally")共享同一份n。用JS物件
          // 參照天然做到「一次遞增, 全隊同步」, 不需額外廣播機制。who:"self"(dests=[caster]
          // 僅一人)時行為與過去完全一致(caster.stack===caster.stack, 零回歸)。
          // 批86: driver欄位(新增) —— 記錄「這份共享stack物件的真正持有者(caster)是誰」。
          // who:"ally"廣播下dests內每個u都指向同一個caster.stack物件參照, 若dealtDamage事件
          // 只認"src.stack.stackPer===sp"、不進一步核對src是否就是caster本人, 會讓任何一個
          // 共享此物件的隊友造成傷害都誤觸發遞增(收益共享≠驅動也共享, 見長驅直入「每次造成
          // 兵刃傷害後」主語省略=持有者自己, 非我軍全體任一人)。stackPer:"dealtDamage"消費端
          // (dealtDamage()新增分支)以此欄位限定只有caster自己的傷害才能推進n。
          if (!(caster.stack && caster.stack.stackPer === sp)) {
            caster.stack = { per: e.per ?? 0.1, max: e.max ?? 5, n: 0, stackPer: sp, dmgType: e.dmgType || null, driver: caster, stackTo: e.stackTo || null };
          } else {
            caster.stack.per = e.per ?? caster.stack.per;
            caster.stack.max = e.max ?? caster.stack.max;
            if (e.dmgType) caster.stack.dmgType = e.dmgType;
            // 批125: stackTo(見amp()/addbonusFor()新增段落)——陷陣突襲「stack累積轉為chargeup,
            // 非傷害amp」, 對稱既有dmgType刷新慣例(只在本次e帶值時覆寫)。
            if (e.stackTo) caster.stack.stackTo = e.stackTo;
          }
          u.stack = caster.stack;
        }
        // 批161(重啟檢查戰役chunk3, 形一陣A2): e.decayTarget(可選陣列, 預設["amp"], 對稱既有
        // e.dmgType/e.stackTo等選填擴充寫法)+e.mitigV0(可選, decayTarget含"mitig"時的受到
        // 傷害降低起始值, 獨立正值, 見amp()/addbonus()消費端註解)——供「造成及受到傷害降低
        // X%, 此效果每回合降低Y%」這類雙通道同曲線遞減的戰法(形一陣)用單一decay物件驅動兩邊,
        // 取代「decay管輸出+另開一段flat mitig管受到傷害」的不對稱寫法。未帶e.decayTarget時
        // target默認["amp"], 對既有全部decay用例零回歸。
        // 批164(禁近似戰役chunk6 pass2, 符命自立A1/A2): e.critUpV0(decayTarget含"critUp"時的
        // 會心/奇謀機率起始值, 見addbonus()消費端)+e.rateupV0/e.rateupPrepV0(decayTarget含
        // "rateup"時的主動/準備戰法發動率加成起始值, 見addbonusFor()消費端)。rateup兩欄位
        // leader-only: 用isLeaderCtx(caster,allies)在建構當下判斷(而非對整個decay效果掛
        // e.ifLeader連坐擋掉critUp部分, 見addbonusFor()消費端註解), 非主將時兩欄位皆
        // undefined(消費端??0短路為0, 等同未生效)。
        else if (k === "decay") {
          const rateupLeaderOk = isLeaderCtx(caster, allies);
          u.decay = {
            v0: e.v0 ?? 0.5, left: e.rounds ?? 8, total: e.rounds ?? 8,
            target: e.decayTarget || ["amp"], mitigV0: e.mitigV0,
            critUpV0: e.critUpV0,
            rateupV0: rateupLeaderOk ? e.rateupV0 : undefined,
            rateupPrepV0: rateupLeaderOk ? e.rateupPrepV0 : undefined
          };
        }
        // 禁近似令-批K: preDmgHook 註冊 —— 見 Unit 建構式 this.preDmgHooks 詳細註解與 damage()
        // 消費端。e.hookKind 決定方向與語意(probVoid=攻擊方自己掛/probMitig,stepMitig,
        // deferSettle=防禦方自己掛), who 決定掛在誰身上(挫銳 who:"enemy" 掛在目標敵人身上,
        // 之後該敵人自己出手攻擊時消費 src.preDmgHooks; 承天靖世/象兵/捨身救主 who:"self"或
        // "ally" 掛在自己/我軍身上, 之後受到攻擊時消費 dst.preDmgHooks)。
        else if (k === "preDmgHook") {
          // 批159 A建(丹陽兵): hookKind:"resourceMitig" —— 「受到謀略傷害時, 消耗丹陽兵可
          // 抵擋其中18%→36%謀略傷害」的共享資源池減傷。與既有probMitig(固定%機率折算, 無
          // 消耗)不同: 這裡的mitigPct是「上限比例」而非機率, 實際折抵金額還受h.holder
          // (=丹陽兵持有者caster, 我軍全體共享同一個物件參照, 對稱既有k==="stack"共享池
          // 設計)的danyangPool存量限制(見damage()消費端 hookKind==="resourceMitig"分支)。
          // mitigPctIfLeaderIs(選填, {names, val})——陶謙統領時上限比例改為val(對稱既有
          // e.nIfLeaderIs讀取caster.g.name/allies[0]===caster判斷慣例), 未命中時用e.mitigPct。
          let mitigPct = e.mitigPct;
          if (e.mitigPctIfLeaderIs && !caster.leaderStatusRevoked && allies && allies[0] === caster && caster.g) {  // 批171: 潛龍陣沒收分支
            const milNames = Array.isArray(e.mitigPctIfLeaderIs.names) ? e.mitigPctIfLeaderIs.names : [e.mitigPctIfLeaderIs.names];
            if (milNames.includes(caster.g.name)) mitigPct = e.mitigPctIfLeaderIs.val;
          }
          // 批170(種族標籤引擎接線, 象兵A建): e.reducePctTagBonus({tag, per, ifLeaderTag})——
          // 「若統領為蠻族，部隊每多1名蠻族武將結算的傷害額外降低5%→10%」。ifLeaderTag(選填)
          // 先閘門「隊伍主將(allies[0])須持有該標籤」(統領為蠻族), 通過才用countAllyTag()
          // 疊加reducePct(對稱rateFactionBonus/rateTagBonus的「每多1名」= per×max(0,人數-1)
          // 公式, 蠻族人數含自己)。未帶此欄位或閘門未過時reducePct維持e.reducePct原值(既有
          // 全部preDmgHook用例零回歸, 只有本批新標欄位的象兵受影響)。
          let reducePct = e.reducePct;
          if (e.reducePctTagBonus) {
            const rtb = e.reducePctTagBonus;
            const leaderOk = !rtb.ifLeaderTag || hasAnyTag(allies && allies[0], rtb.ifLeaderTag);
            if (leaderOk) {
              const cnt = countAllyTag(allies, rtb.tag);
              reducePct = Math.min(1, (reducePct || 0) + (rtb.per || 0) * Math.max(0, cnt - 1));
            }
          }
          u.preDmgHooks.push({
            hookKind: e.hookKind, val: e.val, step: e.step, max: e.max, hits: 0,
            rate: e.rate, dmgType: e.dmgType, pct: e.pct, delayRounds: e.delayRounds,
            reducePct, dur: e.dur ?? 99, selfAmp: e.selfAmp,
            // 批156(重啟檢查戰役收尾, 捨身救主doubleTrigger接線): afterSteps/scale/scaleDiv/base
            // —— 過去只有hookKind:"doubleTrigger"這一個消費者需要這四個欄位(見hit()尾端消費端),
            // 其餘既有hookKind(probVoid/probMitig/stepMitig/deferSettle)完全不讀取, 新增這幾個
            // 欄位對它們是undefined的no-op, 零回歸。afterSteps=需先累積滿的stepMitig步數門檻
            // (捨身救主「該效果降低5次後」), scale/scaleDiv/base=供rateScaleOf()「受統率影響」
            // 觸發率縮放(見push端註冊時e.scale原樣透傳, 同preAttackHook既有e.scale慣例)。
            afterSteps: e.afterSteps, scale: e.scale, scaleDiv: e.scaleDiv, base: e.base,
            holder: e.hookKind === "resourceMitig" ? caster : undefined, mitigPct,
            // 批165(禁近似戰役chunk7 pass2, 蕙質蘭心A1新hookKind"statBuffOnHits"): effects
            // (待套用效果陣列)+fired(一次性旗標)——對其餘既有hookKind是undefined的no-op,
            // 零回歸。見hit()尾端消費端(對稱doubleTrigger既有afterSteps讀法)。
            effects: e.effects, fired: false,
          });
          if (TRACE) lg(`　▸ ${u.nm} 獲得傷害結算前攔截〔${e.hookKind}〕`);
        }
        // 批159 A建(丹陽兵): k==="danyangFill" —— 「每回合開始前, 根據上一回合我軍全體造成的
        // 兵刃傷害獲得一定比例丹陽兵(可疊加), 丹陽兵數量每回合衰減10%」。掛在everyRound+
        // broadcast(相一全局round-start廣播通道, 對稱高櫓連營precedent, applyPassives
        // ({broadcastOnly:true})於fight()主迴圈回合頂端/任何單位行動前呼叫)——執行時當下
        // caster身上每個ally的_physDmgThisRound累計值正是「上一回合」的總量(本回合尚未有
        // 任何單位行動, 不會有新傷害寫入), 讀取後立即歸零供本回合重新計數。時序取「先衰減
        // 再補充」(pass1工單二選一, 本批選定並揭露, 無戰報可驗證何者為真, 若未來樣本反證
        // 需調換順序無架構性阻礙)。
        else if (k === "danyangFill") {
          let lastRoundPhysDmg = 0;
          for (const a of allies) { lastRoundPhysDmg += (a._physDmgThisRound || 0); a._physDmgThisRound = 0; }
          const decayPct = e.decayPct ?? 0.1;
          const conv = e.conv ?? DANYANG_CONV;
          caster.danyangPool = Math.max(0, (caster.danyangPool || 0) * (1 - decayPct)) + lastRoundPhysDmg * conv;
          if (TRACE) lg(`　▸ ${caster.nm} 丹陽兵池結算: 衰減${Math.round(decayPct * 100)}%後+上回合我軍兵刃傷害${Math.round(lastRoundPhysDmg)}×${conv} = 現存${Math.round(caster.danyangPool)}`);
        }
        // 禁近似令-批K: k==="preAttackHook" 註冊 —— 見 Unit 建構式 this.preAttackHooks 詳細
        // 註解與 doNormalAttack() 消費端。e.hookKind: "redirectPre"(即將受到普攻時,依guard
        // 準則轉由隊友代承, 雲聚影從)/"healAllyPre"(即將受到普攻時,治療隨機隊友, 益其金鼓)/
        // 無雙CO批4新增"contestPre"(即將受到普攻時,觸發角力, 堅強之花, 見fireContestPre())。
        // e.rate=每次觸發機率(每次普攻前重新擲骰, 非prep一次性; contestPre不用此欄位, 改用
        // 下方baseRate系列自己的動態衰減機率), dur=常駐(整場戰鬥有效)。
        else if (k === "preAttackHook") {
          u.preAttackHooks.push({
            hookKind: e.hookKind, rate: e.rate, guard: e.guard, coef: e.coef, scale: e.scale, dur: e.dur ?? 99,
            // 批92: rateScale/rateScaleDiv(雲聚影從「受武力影響」觸發率縮放)——與上面e.scale
            // (healAllyPre專用, 縮放的是治療係數而非觸發率)獨立欄位, 比照全庫rateScale/
            // rateScaleDiv命名慣例, 消費端見doNormalAttack()對h.rateScale的判讀。
            rateScale: e.rateScale, rateScaleDiv: e.rateScaleDiv,
            // 批166(禁近似戰役chunk8 pass2, 雲聚影從A1): grantEffects(陣列, 選填, 僅
            // hookKind:"redirectPre"讀取)——guard確定後就地inline套用的子效果, 見
            // doNormalAttack()對h.grantEffects的消費端。
            grantEffects: e.grantEffects,
            // 無雙CO批4新增: hookKind:"contestPre"(堅強之花「角力」)專屬欄位, 其餘hookKind
            // (redirectPre/healAllyPre)不讀這些欄位(皆為undefined, 無副作用)。caster/src供
            // fireContestPre()回溯持有者身分(動態衰減機率計數器掛在caster身上, 非掛在受益的
            // tgt/ally身上——command型光環廣播給全隊, 但機率遞減狀態是持有者單一份共用, 非
            // 各隊友各自獨立一份, 見co_wushuang.json堅強之花_note詳細揭露)。
            caster, src,
            baseRate: e.baseRate, baseRateScale: e.baseRateScale, rateDecayStep: e.rateDecayStep,
            ampVal: e.ampVal, ampScale: e.ampScale, ampDur: e.ampDur,
            winProb: e.winProb, winProbScale: e.winProbScale, winPickMin: e.winPickMin, winPickMax: e.winPickMax, winPool: e.winPool,
            loseProb: e.loseProb, loseProbScale: e.loseProbScale, healPct: e.healPct, healScale: e.healScale,
          });
          if (TRACE) lg(`　▸ ${u.nm} 獲得即將受擊觸發〔${e.hookKind}〕`);
        }
        else if (k === "swap") u.swap = Math.max(u.swap, e.dur ?? 1);
        // 禁近似令-批K: e.onKill(engine_wiring_gaps_misc族) —— 不立即套用pierce, 改登記到
        // u.onKillGrants(待hit()偵測到u親手擊敗某目標時才真正授予, 見hit()消費端), 供虎痴
        // 「如果擊敗目標，會使自身獲得破陣狀態，直到戰鬥結束」精確表達條件觸發時機(取代舊有
        // 「首回合即常駐生效, 無條件全程無視減傷」的高估)。
        else if (k === "pierce" && e.onKill) { u.onKillGrants = u.onKillGrants || []; u.onKillGrants.push({ kind: "pierce", val: e.val, dur: 9999 }); }
        // 批64: 破陣(pierce)為具名功能性增益, 廣播on:"buffed"(奉令平虜), 同extra分支慣例。
        else if (k === "pierce") { const bEnt = u.pushAdd("pierce", e.val, e.dur, src); buffedFor(u, allies, enemies, "破陣", by => { if (Number.isFinite(bEnt[2])) bEnt[2] += by; }, opt); }
        // 批157: 看破(ignoreMitig) —— 獨立於「破陣」(pierce, 乘法折算mit)的新原語。同款具名
        // 功能性增益廣播慣例(buffedFor, 對稱pierce分支), TRACE文字用「看破」與「破陣」區分
        // (buffKind僅影響顯示字串, 不影響任何判定邏輯, 見buffedFor()docstring)。
        // 批158(機率制重修, 見damage() mit段/tactics_parsed.json威武並昭effects[0]._note4):
        // 這行本身不變(仍是無條件push, 因為進到這裡代表上方通用eRate/everyRound機率閘門已經
        // 判定成功, 見applyEffects()頂端eRate前置區塊——rate:0.33+rateScale:"speed"已在那裡
        // 擲骰完畢, 這裡只負責「記錄本回合已持有看破」)。e.val 現在恆為 1(binary旗標, 不再是
        // 批157時代的扣點量), pushAdd直接寫入(不再需要svVal()數值縮放包裝——批158移除了
        // e.scale欄位, svVal()對缺scale的效果本就是no-op passthrough, 故此處等價於直接push
        // e.val, 保留svVal()呼叫純粹是零額外行為差異下的最小改動)。消費端見 damage() mit段
        // 二元判斷 src.addbonus("ignoreMitig")>0。
        else if (k === "ignoreMitig") { const bEnt = u.pushAdd("ignoreMitig", svVal(e.val), e.dur, src); buffedFor(u, allies, enemies, "看破", by => { if (Number.isFinite(bEnt[2])) bEnt[2] += by; }, opt); }
        // 批A(11筆高嚴重重建): chargeAdd —— 「可消耗資源池」的獲得端(死戰不退「自身受到傷害時,
        // 有80%機率獲得一層蓄威效果,可累積20層」), 對稱既有stack但語意不同(見Unit建構式
        // this.charge註解: charge是「剩餘可消耗次數」的資源池, 非傷害增益倍率)。掛在
        // on:"damaged"反應式(見onHitFor/onHit()呼叫端), e.rate已在外層(反應式擲骰通道)判定
        // 過, 這裡只需純粹+1層封頂(不重複擲骰)。
        else if (k === "chargeAdd") {
          if (!u.charge) u.charge = { n: 0, max: e.max ?? 20 };
          u.charge.max = e.max ?? u.charge.max;
          u.charge.n = Math.min(u.charge.max, u.charge.n + 1);
          if (TRACE) lg(`　▸ ${u.nm} 蓄威+1層(現${u.charge.n}/${u.charge.max})`);
        }
        // 批23 A2: counter 讀 e.dur(過去是幽靈欄位, 從不寫入/遞減 —— 「反擊持續1回合」等
        // 帶時限的反擊被無聲變成常駐/永久, 見還擊/千里走單騎等)。dur 預設99(=常駐被動慣例,
        // 向後相容無 dur 欄位的既有反擊資料)。dur 記在 counter 物件上, tick() 逐回合遞減,
        // 歸零時清除(見 tick() 對應段落)。
        // 批28 B1: guardFor(守護式反擊) —— e.guardFor === "leader" 時, u(此效果解析出的
        // who=subs等目標)不掛自己的counter, 改把自己登記進「隊伍主將」的 counterGuards
        // 清單, 由 hit() 在主將受擊時代為觸發還擊(見虎衛軍「我軍主將即將受到普攻時, 副將
        // ...對攻擊者造成兵刃傷害」)。只支援 guardFor:"leader", 其餘 who 仍走原本路徑。
        else if (k === "counter") {
          if (e.guardFor === "leader" && allies.length && allies[0].alive) {
            // 禁近似令-批K: e.debuffAttacker/e.selfStack(counter_target_binding族) —— guardFor
            // 反擊觸發後, 「同一次」額外副作用精確綁定到「觸發本次反擊的攻擊者」(古之惡來
            // 「使其造成兵刃傷害降低9%→18%」——同一次猛擊命中的那個攻擊者本人, 而非泛用
            // who:enemy全體)或反擊執行者「自己」的疊層增益(虎衛軍「副將提高6→12武力,最多
            // 提高5次」——每次成功反擊+1層, 累加, 見 hit() counterGuards 消費端一併處理這兩
            // 個欄位)。原樣透傳到 counterGuards 條目上, 供 hit() 內對 src(攻擊者)/gu(反擊者)
            // 直接施加, 不經過 applyEffects 的 who/dests 派發(hit()無隊伍context, 見 hit()
            // 內consumeGuardExtra() 詳細註解)。
            // 英雄命世: counter 別名 coef←val, prob←rate
            // 批91(chunk09 finding-09-6): e.lossScaleMax(選填) —— 「受各自損失兵力影響,最多
            // 提高X%」(虎衛軍「傷害率36%→72%,受各自損失兵力影響,最多提高20%→40%」)——反擊者
            // 自身當下已損失兵力比例(0~1)線性縮放本次反擊的傷害輸出, 上限由此欄位指定(取滿級
            // 值0.4)。原樣透傳到 counterGuards 條目, 供 hit() 內消費(見其對應段落)。
            allies[0].counterGuards.push({ unit: u, coef: e.coef ?? e.val ?? 1, kind: e.kind || "phys", prob: e.prob ?? e.rate ?? 1, debuffAttacker: e.debuffAttacker || null, selfStack: e.selfStack || null, lossScaleMax: e.lossScaleMax ?? null, srcTag: effectSrcName(t, e) || t.nameZh });  // 批107: srcTag供hit()內counterGuards消費端統計歸屬
          } else {
            // 批G: e.normalOnly —— 對稱既有redirect(guardNormalOnly)/amp/mitig已支援的
            // normalOnly慣例, 限定此反擊只在受到普通攻擊(isNormal=true)時觸發, 省略時向後
            // 相容(任意傷害來源皆可觸發反擊)。荊棘「受到普通攻擊時，反彈5%傷害」需要此限定。
            //
            // 狀態疊加語意對齊批: 反擊為 NAMED_STATUS 已確認的 "multi"(可共存)具名狀態 ——
            // user權威規則: 多來源各自獨立存在、全部生效(與急救/休整的「唯一, 覆蓋」相反)。
            // 改用 upsertNamedStatus() 寫入 u.counters(清單), 鍵=["反擊", e]: 同一來源(同一
            // 個效果物件, 如同一戰法每次prep重新套用/重複觸發when視窗)重複施加只刷新自己那
            // 一筆(不無限疊加), 不同來源(不同戰法/兵書/裝備各自的counter效果, e 物件參考
            // 天然不同)各自獨立新增一筆、全部並存, hit() 逐筆結算(見其對應段落)。srcName/
            // statusName 供未來戰報「執行來自【X】的【反擊】」顯示用。
            // 批62: e.rateScale/e.rateScaleDiv —— counter 的觸發機率(prob)本身受屬性影響縮放
            // (同戰身先「17.5%→35%機率（受統率影響）...反擊」), 過去 counter 只讀 e.prob/e.rate
            // 的裸值, 無任何縮放通道(對稱批59「機率閘門屬性縮放系統性修」6通道之外的第7個殘留
            // 缺口, 該批未涵蓋counter是因為counter是upsertNamedStatus常駐儲存+hit()事後消費,
            // 不像其餘6通道走反應式eRate即時擲骰前置區塊)。比照block既有「準備階段鎖定」慣例:
            // 於施放/授予當下用施放者(caster)當時的屬性一次性算出縮放後的prob並存入counters
            // 條目, 之後hit()消費時直接讀這個已算定的prob(不隨戰鬥中屬性浮動重算), 對無
            // e.rateScale的既有全庫counter資料(下方 ?? 1 fallback)零回歸。
            const counterProb = (e.prob ?? e.rate ?? 1) * (e.rateScale ? rateScaleOf(caster, e.rateScale, e.rateScaleDiv) : 1);
            upsertNamedStatus(u.counters, ["反擊", e], {
              coef: e.coef ?? e.val ?? 1, kind: e.kind || "phys", prob: Math.max(0, Math.min(1, counterProb)), dur: e.dur ?? 99,
              normalOnly: !!e.normalOnly, statusName: "反擊", srcName: effectSrcName(t, e),
              // 行為稽核修復(批M): dynamicKind —— 見hit()消費端註解(溯江搖櫓「對應類型的傷害」)
              dynamicKind: !!e.dynamicKind,
              // 英雄命世/劍拔弩張: kindByStat:"maxForceIntel" —— 反擊當下依反擊者武/智較高決定類型
              kindByStat: e.kindByStat || null,
              // 批58: maxPerRound(選填) —— 「每回合最多觸發N次」上限透傳, 見hit()消費端counterFireCount
              maxPerRound: e.maxPerRound ?? null,
            });
          }
        }
        else if (k === "taunt") {
          // 英雄命世: 恐懼攔截「施加控制」(嘲諷屬控制語意)
          if (fearBlocksControl(caster)) { /* skip this dest */ }
          // 批140: 剛毅查核(涵蓋清單(a)) —— who==="enemy"時(u是caster的對手)機率擋下本次嘲諷施加
          else if (who === "enemy" && gangyiBlocks(u)) { if (TRACE) lg(gangyiBlockMsg(u, "嘲諷")); }
          else {
          // 禁近似令-批K: e.tauntTarget(force_attack_reverse族) —— 反向taunt, 被強制攻擊的
          // 目標不再永遠是「caster自己」, 可改指定:
          //   "leader": 目標=我方隊伍主將(武鋒陣「主將優先成為敵軍戰法目標」, dests=enemies,
          //     每個敵人u的tauntBy改指向allies[0]而非caster)。
          //   "select": 依e.targetSel從敵軍挑一個「被攻擊」的目標(定謀貴決「使敵軍兵力最高的
          //     武將嘲諷我軍全體」, dests=allies, 我方全隊tauntBy皆指向該敵人)。
          //   "allySelect"/"ally": 從我軍依 targetSel 挑(皇甫宏 maxCommand)。
          // 省略e.tauntTarget維持既有行為(u.tauntBy=caster), 向後相容既有全部taunt資料。
          let forceTarget = caster;
          if (e.tauntTarget === "leader") forceTarget = (allies && allies[0] && allies[0].alive) ? allies[0] : null;
          else if (e.tauntTarget === "select") forceTarget = e.targetSel ? pickByCriterion(enemies, e.targetSel) : null;
          else if (e.tauntTarget === "allySelect" || e.tauntTarget === "ally")
            forceTarget = e.targetSel ? pickByCriterion(allies, e.targetSel) : caster;
          if (forceTarget) {
            // 狀態疊加精修批(追加規則): 嘲諷比照unique_strongest——新dur須嚴格大於現有
            // tauntDur, tauntBy才會一併更新(改指向新施加者), 否則兩者皆維持原值(tauntBy
            // 不因較弱的新嘲諷施加而變更目標)。
            const newTauntDur = e.dur ?? 1;
            if (newTauntDur > u.tauntDur) {
              u.tauntBy = forceTarget;
              // 批63: 嘲諷不走applyControlDur()(tauntBy/tauntDur雙欄位客製寫法, 見上方
              // 註解), 但tauntDur底層現與其餘7個控制族欄位共用per-instance結構(class Unit
              // 尾端get/set accessor群組), 這裡是它自己的「upsert入口」, 對稱
              // applyControlDur()內部同一套_writeCtrlInstance()全新覆蓋寫法(而非走setter的
              // preserve語意)——功不唐捐(caster.autoUndispelChance)一併接線, 嘲諷屬「自身
              // 施加的負面狀態」(強制攻擊指定目標對受害者不利), 故照樣傳caster(與stun/
              // silence/disarm/chaos/ambush同一待遇, 不同於insight/first)。
              const tauntUd = !!e.undispellable || rollAutoUndispel(caster);
              _writeCtrlInstance(u, "tauntDur", newTauntDur, tauntUd, effectSrcName(t, e));
              if (TRACE) lg(`　▸ ${u.nm} 被迫優先攻擊 ${forceTarget.nm}`);
            } else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的嘲諷效果，本次不覆蓋`);
          }
          } // end fearBlocksControl else
        }
        else if (k === "shield") {
          // 英雄命世: shield 別名 pct←val(若 val 像比例 <2, 蕭芷俘兵盾)
          const shPct = e.pct != null ? e.pct : (typeof e.val === "number" && e.val < 2 ? e.val : null);
          // 無雙CO批5新原語: e.scale/e.scaleDiv —— pct(兵力比例)受屬性縮放, 對稱heal
          // wantEach/stealStat等既有「基礎值×(e.scale?scaleOf(caster,e.scale,e.scaleDiv):1)」
          // 消費慣例(伏盾反攻護盾10%「受統率影響」, 過去因k:"shield"分支無scale參數只能
          // 套用文本基礎值, 見co_wushuang.json該戰法_note)。amt(固定量)維持原樣不受scale
          // 影響(本文僅pct那句標註「受統率影響」)。
          const shPctScaled = (shPct != null && e.scale) ? shPct * scaleOf(caster, e.scale, e.scaleDiv) : shPct;
          const amt = (e.amt ?? 0) + (shPctScaled ? shPctScaled * caster.troop : 0);
          // 無雙CO批5新原語: e.shieldCtrlImmune:{prob,scale,scaleDiv} —— 護盾存在期間, 被
          // 施加控制狀態時以機率(可受scale縮放)完全免疫該次施加。掛在shield物件本身(而非u
          // 的獨立欄位), 使「護盾存在期間」與「享有此機率免疫」天生綁定同一生命週期(shield
          // 被打破/到期/驅散→shield物件本身被設null, ctrlImmune自然一併消失, 不需額外dur
          // 追蹤)。消費端見rollShieldCtrlImmune()/stun|silence|disarm|chaos|ambush五個
          // applyControlDur()前置閘門(伏盾反攻CO星彩首次使用)。
          u.shield = { amt: (u.shield ? u.shield.amt : 0) + amt, dur: e.dur ?? 99, undispellable: !!e.undispellable, ctrlImmune: e.shieldCtrlImmune || null };  // 時序重構: dur原值不補償+1(decayDurations於該單位行動輪之後遞減)
        }
        // 無雙CO批5新原語: ifShieldSurvives —— 延遲條件傷害(伏盾反攻「下回合行動前若自身
        // 護盾仍然存在, 則對敵軍群體造成傷害」)。套用當下(主動戰法命中瞬間, 本分支執行的
        // 當下)不立即結算, 只在u(who:"self"時即caster自己)身上掛一筆pending記錄; 真正的
        // 條件檢查+傷害延後到u「下一次own_round行動前」才結算(對稱DoT/settle既有
        // own_round-before-action掛點, 見resolvePendingShieldStrike()/fight()主迴圈
        // settleTick()之後呼叫點), 一次性(檢查後無論觸發與否立即清除pending, 不重複結算)。
        // 傷害率(coef)本文未如護盾/免疫兩句標註「受統率影響」, 不套用scale。
        else if (k === "ifShieldSurvives") {
          u.pendingShieldStrike = { coef: e.coef ?? 1, n: e.n || 1, nMax: e.nMax, kind: e.kind || "phys", nameZh: t.nameZh };
          if (TRACE) lg(`　▸ ${u.nm} 註記〔${t.nameZh || "?"}〕延遲判定: 下回合行動前若護盾仍存在則反擊`);
        }
        else if (k === "dodge") { u.dodgeProb = Math.min(1, (e.prob ?? e.val ?? 0.2) * scaleOf(caster, e.scale, e.scaleDiv)); u.dodgeDur = Math.max(u.dodgeDur, e.dur ?? 1); u.dodgeDmgType = e.dmgType ?? null; buffedFor(u, allies, enemies, "規避", by => { u.dodgeDur += by; }, opt); }  // 批G: e.dmgType限定規避類型; 英雄命世: dodge 別名 prob←val; 批64: 規避為具名功能性增益, 廣播on:"buffed"(奉令平虜); 批76: 補e.scale縮放(因利制權"受速度和統率較高一項影響"), 過去dodge從未消費e.scale, 無e.scale時scaleOf()回傳1(零回歸), clamp(1)避免縮放後機率超過100%
        // 無雙CO批2新原語: untargetable(免被普攻選中) —— u.untargetableDur 剩餘回合數旗標
        // (對稱dodge的max-merge慣例, 同源/異源皆取較大dur, 不疊加), 消費端見doNormalAttack()
        // 頂端「排除出普攻隨機目標池」過濾(含全隊皆不可選時的退化回退, 詳見該處註解)。純潔之花
        // (CO小喬)「若自身兵種適性為我方最低,且其他友軍在場時,小喬將不會被選定為普通攻擊目標」
        // 首次落地; 「且其他友軍在場時」由本效果掛的ifSelfAllyRank條件天然滿足(見該原語:
        // 無其他存活友軍時回傳false, 見selfAllyRankOk()docstring)。
        else if (k === "untargetable") { u.untargetableDur = Math.max(u.untargetableDur, e.dur ?? 1); }
        // 批164(禁近似戰役chunk6 pass2, 移花接木A1): activeWindow —— 「發動機率為50%」是整個
        // ACTIVE戰法一次性啟動的機率(本效果隨母戰法本次成功發動的一般effects[]派發一併觸發,
        // 與healBoost兩段同一時點, 對稱既有untargetable簡單duration旗標慣例), 設定
        // u.activeWindowDur供on:"healed"反應式的e.requireActiveWindow閘門判斷(見healedFor()
        // 消費端)「這個回合是否處於窗內」, 取代舊版「轉移段每次治療事件各自獨立擲t.rate」的
        // per-event近似——窗開啟後1回合內任何敵軍受治療事件皆100%轉移, 窗外則0%(消費端不再
        // 讀t.rate)。
        else if (k === "activeWindow") { u.activeWindowDur = Math.max(u.activeWindowDur, e.dur ?? 1); }
        // 批164(禁近似戰役chunk6 pass2, 結盟A1): allyLock —— 「選擇一名異性友軍」。從u(who:
        // "self"預期)所在隊伍(allies)隨機挑1名性別與u相異、存活、非u本人的友軍, 鎖定
        // dur回合(見allyLock/allyLockDur欄位docstring)。gmap沿用既有e.victimGender/e.ifGender
        // 同款中英別名正規化(見stealStat victimGender消費端同款寫法)。隊中無異性友軍(如同
        // 性別3人隊)時allyLock維持null, 本次鎖定靜默落空(不無中生有假造對象)。
        else if (k === "allyLock") {
          const gmap164 = { "男": "Male", "女": "Female", male: "Male", female: "Female", Male: "Male", Female: "Female" };
          const myGender164 = gmap164[(u.g && u.g.gender) || ""] || ((u.g && u.g.gender) || "");
          const pool164 = allies.filter(a => a.alive && a !== u && a.g && a.g.gender && (gmap164[a.g.gender] || a.g.gender) !== myGender164);
          const picked164 = pool164.length ? pool164[Math.floor(rnd() * pool164.length)] : null;
          if (picked164) {
            u.allyLock = picked164;
            u.allyLockDur = e.dur ?? 2;
            if (TRACE) lg(`　▸ ${u.nm} 選定異性友軍 ${picked164.nm} 結盟（持續${e.dur ?? 2}回合）`);
          } else {
            u.allyLock = null; u.allyLockDur = 0;
            if (TRACE) lg(`　▸ ${u.nm} 隊中無異性友軍，結盟未能鎖定目標`);
          }
        }
        // 批161(重啟檢查戰役chunk3, 承天靖世A1): disableOneSkill(威懾) —— 「使目標一個戰法
        // 失效(除陣法外), 持續X回合」。從u(=威懾對象)的u.tactics隨機挑一個cat!=="FORMATION"
        // 的戰法, 設為u.disabledTactic(單一slot, 覆寫式——每次成功威懾都是全新一次判定, 對應
        // 原文「一個」而非累積疊加多個)。消費端見主派發迴圈`for (const t0 of u.tactics)`頂端
        // 的t0===u.disabledTactic跳過; decayDurations()逐回合遞減到期清除。合格池為空(該員
        // 只有陣法/無任何戰法)時本次威懾靜默落空, 不強行disable陣法(禁近似令鐵律——「除陣法
        // 外」是明確排除語意, 不可為了「總要有效果」而破例)。
        else if (k === "disableOneSkill") {
          const pool = (u.tactics || []).filter(tt => tt.cat !== "FORMATION");
          if (pool.length) {
            u.disabledTactic = pool[Math.floor(rnd() * pool.length)];
            u.disabledTacticDur = Math.max(u.disabledTacticDur, e.dur ?? 1);
            if (TRACE) lg(`　▸ ${u.nm} 遭威懾, 戰法【${u.disabledTactic.nameZh || "?"}】失效(${u.disabledTacticDur}回合)`);
            // 批161(承天靖世A2): e.casterStackId(可選) —— 每次成功威懾, 在caster(施放者)身上
            // 累加一個具名計數器(caster.ampLayersById, 對稱既有k:"amp"/"stat"+stackId寫入
            // 慣例, 但寫在caster而非目標身上——這裡要的是「本場累計成功威懾次數」, 供另一段
            // k:"dot"+e.coefFromStack讀取同一個id動態放大每回合傷害率, 見effects[2]_note)。
            // 無上限(原文「傷害率...+X%*威懾次數」未給次數上限, 不擅自封頂)。
            if (e.casterStackId && caster.alive) {
              caster.ampLayersById = caster.ampLayersById || {};
              caster.ampLayersById[e.casterStackId] = (caster.ampLayersById[e.casterStackId] || 0) + 1;
            }
          }
        }
        // 批163(禁近似戰役chunk5 pass2, 決水潰城A1新原語, 對稱disableOneSkill/威懾precedent):
        // destroyEquip(破壞, 禁用裝備) —— 「造成破壞(禁用裝備)狀態」, 持續期間目標身上裝備
        // 來源的stat(add/mult)/amp/mitig加成暫停生效(見suppressed()新增分支+applyEffects()
        // udFlags單點注入的flags.fromEquip標記, 與既有偽報fakeReport抑制指揮/被動的機制同一
        // 設計原則但換一組來源判準)。u.equipDisabledDur(單一duration欄位, 覆寫式取Math.max,
        // 對稱untargetableDur/disabledTacticDur慣例)逐回合遞減, 見decayDurations()。
        // **已知邊界(誠實揭露, 不阻塞本次A建骨架)**: 本次落地涵蓋裝備的stat(add/mult)/amp/
        // mitig/critUp/critDmgUp(udFlags共用注入點覆蓋的k家族, 見其定義處docstring), 但
        // **不涵蓋**裝備的lifesteal(攻心倒戈, 走獨立this.lifesteals清單非adds)/反應式觸發
        // 效果(onHitEq/onDealEq/delayedEq/preDmgHooks等獨立事件掛鉤通道, 未經suppressed()
        // 統一查核)——「禁用裝備」精確範圍(是否含這些額外類型)無官方/wiki錨點可裁, 待future
        // 若有錨點再收緊, 見決水潰城tactic-level _note。
        else if (k === "destroyEquip") {
          u.equipDisabledDur = Math.max(u.equipDisabledDur || 0, e.dur ?? 1);
          if (TRACE) lg(`　▸ ${u.nm} 遭破壞, 裝備效果失效(${u.equipDisabledDur}回合)`);
        }
        // 批22: block(次數型格擋, 抵禦/警戒同族) —— times:N(剩餘次數), val:1.0全擋/0.x部分減傷
        // (如警戒基礎40%受智力影響)。同源(同一戰法名 src)再次施加時疊加次數(pushBlock 內部
        // 處理), 不像 pushAdd/pushMod 的「同源刷新覆蓋」慣例 —— 貼合戰報「目前抵禦總次數為N」
        // 的疊次語意。val 的 scale 縮放用 0~1 專屬 clamp(非 svVal 的 ±SCALE_CLAMP, 因 block
        // val 是「減傷比例」語意, 不應為負值或超過1.0全擋)。
        else if (k === "block") {
          // 批35 B: block 的 scale 縮放改用 lockedScaleOf(準備階段鎖定, 見上方常數區註解) 取代
          // 直接呼叫 scaleOf —— 同一效果物件(e)不論在 prep 或稍後 everyRound 補層才實際套用,
          // 縮放倍率都固定用「第一次掃描到該效果時」(即 prep 階段, 見 applyEffects 內
          // e.everyRound 閘門的 primeScaleLock 呼叫)算出的值, 不隨戰鬥中智力變動重算。
          // 批35 A: capValOf 套用 e.capVal(值上限, 縮放後 clamp), 在既有 0~1 clamp 之前先夾一次
          // (機鑑先識 val:0.4 capVal:0.8 → 最終仍受 min(1) 保護, 但 capVal 通常更嚴格先生效)。
          const bVal = e.scale ? Math.max(0, Math.min(1, capValOf((e.val ?? 1.0) * lockedScaleOf(caster, e), e.capVal))) : (e.val ?? 1.0);
          // 無雙CO批3新原語: e.expireRounds —— 「持續N回合, 過期未消耗則作廢」的計時型格擋
          // (見 pushBlock() roundExpireAt 參數/expireTimedBlocks() docstring技術理由), 省略
          // 時 roundExpireAt 為 undefined, 完全維持既有「不限時, 持續到被消耗為止」行為
          // (向後相容全庫既有block資料零回歸)。
          const roundExpireAt = e.expireRounds != null ? CUR_R + e.expireRounds : undefined;
          u.pushBlock(bVal, e.times ?? 1, src, e.dmgType, roundExpireAt);  // 批G: e.dmgType 限定格擋類型(榮光「受謀略傷害時完全免疫」等), 省略時向後相容(不分類型)
          if (TRACE) lg(`　▸ ${u.nm} 獲得${bVal >= 1 ? "抵禦" : `警戒(減傷${Math.round(bVal * 100)}%)`}(${e.times ?? 1}次)` + (roundExpireAt != null ? `（限本回合內使用, 逾期作廢）` : ""));
          // 批165(禁近似戰役chunk7 pass2, 赴湯蹈火A1): e.grantRigorous —— 「並使其進入嚴密
          // 狀態」與本次抵禦授予是**同一句話、同一次骰**(非各自獨立e.rate二次判定)。過去
          // block/rigorous各自獨立成兩個effects段, 各自的everyRound+e.rate各自擲骰, 會產生
          // 「有嚴密無抵禦」或「有抵禦無嚴密」的邊界不精確(見_todo批147銳化揭露)。折衷方案:
          // 併入同一個block效果段, 命中(本段已通過上方共用eRate閘門+dests選標)時就地同步
          // 授予rigorous, 徹底消除雙骰不同步的可能性(對稱pass1「(c)block段成功後alsoApply:
          // rigorous, 第二棒選風險最低者」建議)。dur取e.grantRigorousDur(赴湯蹈火本文「此
          // 效果持續2回合」, 與block自身的roundExpireAt=8是兩個不同的時窗, 不可混用)。
          if (e.grantRigorous) {
            u.rigorous = Math.max(u.rigorous || 0, e.grantRigorousDur ?? e.dur ?? 2);
            if (TRACE) lg(`　▸ ${u.nm} 同時進入嚴密狀態(${e.grantRigorousDur ?? e.dur ?? 2}回合)`);
          }
        }
        // 批64: 必中(surehit)為具名功能性增益, 廣播on:"buffed"(奉令平虜)。
        else if (k === "surehit") { u.surehitDur = Math.max(u.surehitDur, e.dur ?? 1); buffedFor(u, allies, enemies, "必中", by => { u.surehitDur += by; }, opt); }
        else if (k === "healblock") { if (!u.isImmuneTo("healblock")) u.healblock = Math.max(u.healblock, e.dur ?? 1); }  // 批8: 禁療 —— heal 套用處(applyEffects 開頭)已排除 healblock 中的目標; 批C: isImmuneTo("healblock")查詢方法自批16即存在但施加端從未讀取(對稱ambush的既有寫法, 見上方k==="ambush"分支), 補上判斷式使k=="immune"(types含healblock)真正生效
        // 批162(禁近似戰役chunk4 A建, 擊其惰歸A1): armWatch —— 「自身在下回合行動前, 若受到
        // 超過X的傷害則[if分支], 否則[else分支]」的武裝窗設定端。無e.when(非反應式), 隨母戰法
        // (ACTIVE)本次成功發動時的非反應式effects派發一併觸發(對稱onMaxStacks等既有「本次觸發
        // 順帶」慣例), 寫入u.pendingElseWatch(見Unit建構式該欄位docstring)供resolveArmedWatch()
        // (fight()主迴圈own_round-before-action掛點)於u下次行動前結算else分支, 及onHitEffectTacs
        // 效果級派發的e.requireWatch閘門(見其判斷式)供if分支(on:"damaged"反應式)在窗內優先消耗。
        else if (k === "armWatch") {
          u.pendingElseWatch = { consumed: false, elseCoef: e.elseCoef ?? 0, elseKind: e.elseKind || t.kind || "phys", nameZh: t.nameZh };
          if (TRACE) lg(`　▸ ${u.nm} 取得〔${t.nameZh}〕「否則」分支的武裝窗（下回合行動前結算）`);
        }
        // 批162(禁近似戰役chunk4 A建, 梳妝擲戟A1): mutualStrike —— 敵方陣營內部兩個單位(敵主將
        // +敵方武力最高的副將, 皆非施法者本人)互相發動一次定額兵刃攻擊, 與duel(caster vs指定
        // 敵方單體, 雙方各自真普攻)語意/結構皆不同, 禁用duel頂替。無e.when.on(非反應式), 隨母
        // 戰法(ACTIVE)本次成功發動時的非反應式effects派發一併觸發; e.when(round窗口, 如
        // {from:2})不經generic skipWhenEffects/e.when.on閘門(那兩者只涵蓋prep流程/反應式路徑,
        // ACTIVE主coef段effects[]派發從未有等效機制), 由本k自行呼叫roundOk()判定。
        else if (k === "mutualStrike") {
          if (e.when && !roundOk({ when: e.when }, caster.ownRound)) continue;
          const leaderA = enemies[0];
          const candidatesB = enemies.filter(x => x !== enemies[0]);
          const b = pickByCriterion(candidatesB, e.bTargetSel || "maxForce");
          if (!(leaderA && leaderA.alive && b && b.alive)) continue;
          const msCoef = e.coef ?? 1, msKind = e.kind || t.kind || "phys", msTag = effectSrcName(t, e) || t.nameZh;
          statFire(caster, msTag);
          if (TRACE) lg(`　▸ 〔${msTag}〕觸發互攻: ${leaderA.nm} ↔ ${b.nm}`);
          hit(leaderA, b, msCoef, msKind, false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, undefined, undefined, undefined, msTag);
          if (leaderA.alive && b.alive) hit(b, leaderA, msCoef, msKind, false, _FIGHT_CTX.onHit, _FIGHT_CTX.onDeal, undefined, undefined, undefined, msTag);
        }
        // 批8: 倒戈 —— 實際回血在 hit() 結算傷害後(見 hit() 內 lifesteal 段), 這裡只掛加成值。
        // 狀態疊加精修批(user追加規則): 攻心/倒戈為multi(可共存)具名狀態, 改走
        // upsertNamedStatus 寫入 u.lifesteals(清單), 鍵=["攻心倒戈", e]: 同一來源(同一效果
        // 物件, 如同一戰法每次prep重新套用/重複觸發when視窗)重複施加只刷新自己那筆(不無限
        // 疊加), 不同來源(不同戰法/兵書/裝備各自的lifesteal效果, 效果物件參考天然不同)各自
        // 獨立新增一筆、全部並存(取代前批 pushAdd 通用adds混合清單+addbonus加總單一標量的
        // 寫法; 對稱上方 k==="counter" 分支同款 upsertNamedStatus 慣例, 用效果物件參考而非
        // effectSrcName當鍵——後者可能重複, 只有物件本身參考天然唯一)。
        else if (k === "lifesteal") {
          // 批64: 攻心/倒戈為具名功能性增益, 廣播on:"buffed"(奉令平虜); upsertNamedStatus現
          // 回傳寫入實例(批64新增回傳值), 延長閉包直接lsEnt.dur+=1。注意奉令平虜自己onEveryN
          // 授予的攻心/倒戈不會再廣播(opt.noBuffedEvent斷路, 見buffedFor()節流設計註解)。
          // 批84: e.valLeader —— 對稱rateup分支既有寫法(見下方k==="rateup"詳細docstring),
          // 施放者為隊伍主將時整個改用此替代值取代e.val。經天緯地「自身為主將時,攻心效果
          // 提高至10%→20%」首次落地(舊資料寫valLeader但本分支從未讀取, 是R9登記缺口兼真
          // 缺口——欄位寫了但引擎不讀, 批84對賬時發現並補上消費端, 而非僅補白名單)。
          // 批110: svVal()縮放接線 —— 本k分支過去讀e.val/e.valLeader皆為裸值, 從未套用
          // e.scale(全庫掃描: 既有全部17筆k=="lifesteal"效果皆未帶e.scale, scaleOkE()對
          // e.scale為falsy時原樣回傳v, 故本次接線對既有資料零回歸)。國之楨榦「10%倒戈和攻心
          // (受統率影響)」首次需要「攻心/倒戈量值本身受施放者統率縮放」, 比照amp/mitig/
          // dmgShare等既有k分支同樣的svVal()包裹寫法(對稱svVal定義處docstring「stat的mult
          // 對1.0的偏移量乘SCALE」一段所述縮放家族), 供e.scale:"command"接線。
          const lsVal = svVal((e.valLeader != null && isLeaderCtx(caster, allies)) ? e.valLeader : e.val);  // 批163: 潛龍陣treatAsLeaderForEffects放行
          // 批103: 施放者歸因(user點名「倒戈」在範圍內) —— srcCaster/srcTacType掛在攻心/倒戈
          // 實例上, 供 hit() 結算處(this.lifesteals消費點)查核施放者當下是否偽報中。
          // 批122: e.maxStack/e.maxStacks —— 經天緯地「可疊加3次攻心值」。同效果物件可並存
          // 最多N層(hit()對lifesteals逐筆加總, 多層=多份val), 鍵=["攻心倒戈",e,slot]; 滿層後
          // 再觸發只刷新最短剩餘dur那層(不無限疊)。未帶maxStack時維持舊鍵=["攻心倒戈",e]
          // 單例刷新(全庫其餘lifesteal零回歸)。
          const lsMs = e.maxStack || e.maxStacks || 0;
          // 批123(user 經天緯地全文): e.dmgType —— 「造成謀略傷害時」回復; 寫入實例供 hit()
          // 消費端過濾(kind 不符跳過該層)。未帶 dmgType 的倒戈/攻心(全庫多數)零回歸=全類型。
          const lsPayload = {
            val: lsVal, dur: e.dur ?? 99, statusName: "攻心/倒戈", srcName: effectSrcName(t, e),
            srcCaster: attrFlags ? caster : undefined, srcTacType: attrFlags ? tacType : undefined,
            dmgType: e.dmgType || null,
          };
          let lsEnt;
          if (lsMs > 1) {
            const same = u.lifesteals.filter(ls => Array.isArray(ls._key) && ls._key[0] === "攻心倒戈" && ls._key[1] === e);
            if (same.length < lsMs) {
              const used = new Set(same.map(ls => ls._key[2]));
              let slot = 0; while (used.has(slot)) slot++;
              lsEnt = upsertNamedStatus(u.lifesteals, ["攻心倒戈", e, slot], lsPayload);
            } else {
              lsEnt = same.reduce((a, b) => (a.dur <= b.dur ? a : b));
              lsEnt.dur = Math.max(lsEnt.dur, e.dur ?? 99);
              lsEnt.val = lsVal;
              if (e.dmgType) lsEnt.dmgType = e.dmgType;
            }
          } else {
            lsEnt = upsertNamedStatus(u.lifesteals, ["攻心倒戈", e], lsPayload);
          }
          buffedFor(u, allies, enemies, "攻心/倒戈", by => { lsEnt.dur += by; }, opt);
        }
        else if (k === "rateup") {                       // 提高(自身或對象)主動戰法發動機率
          // 無雙CO批2新原語: e.valLeader —— 效果級「施放者為隊伍主將時, 整個改用此替代值」,
          // 對稱既有 rateLeader(e.rate的主將替代值)/coefLeader(t.coef的主將替代值)家族命名
          // 慣例, 但這裡作用於 e.val(本k讀取的數值本身)。刻意不採用「base(無條件低值)+topup
          // (ifLeader:true額外高值)兩條rateup並存相加」的既有ifLeaderTopup(CRIT_KINDS專屬,
          // amp/mitig/critUp/critDmgUp家族)拆法——那套機制的「兩條並存」依賴dtSrc補尾碼區分
          // dedup key, k=="rateup"自己另有一套rSrc(依prepOnly/nativeOnly/inheritedOnly組尾碼)
          // 不含ifLeader維度, 若比照CRIT_KINDS硬套會造成base與topup同rSrc互相覆蓋(見下方rSrc
          // 定義); 更關鍵的是base+topup兩條各自對應apply_effects()一次遍歷中的同一個效果陣列
          // 位置, 若鬼神之女(CO呂玲綺)「自帶主動戰法發動率提升8%(自身為主將時提升至15%)」
          // 掛在everyRound+e.rate的機率觸發之下, base與topup會各自獨立擲骰(兩次骰), 造成「這
          // 回合恰好只有topup擲中、base沒擲中」的非預期部分套用(15%topup單獨生效但base 8%
          // 未生效, 语意錯亂)。改用單一效果+valLeader: 同一次e.rate擲骰(單一機率判定)命中後,
          // 依caster是否為主將二擇一決定用哪個值, 保證同一次觸發只會產生一個確定結果(8%或
          // 15%擇一, 不會兩者部分疊加或都不生效), 對稱既有rateLeader/coefLeader的「單一觸發,
          // 值依身份切換」語意, 非「多觸發, 值疊加」語意。
          // 批172: e.valIfNativePrep —— 麾軍結陣「若(自帶)為準備戰法則提升...為12%」, 對稱
          // 既有e.valLeader(依「施放者是否為隊伍主將」二擇一)命名/消費慣例, 但判斷軸改為
          // 「持有者自己的native tactic是否為準備戰法(prep===1)」, 見nativeIsPrep()定義。
          // 優先序: valLeader(若同時存在且caster為主將)>valIfNativePrep>val(預設), 與既有
          // valLeader分支彼此獨立不衝突(全庫目前無戰法同時需要兩者, 但保守維持valLeader優先
          // 以防未來疊加案例, 對稱本函式一貫「先特化條件、後退回預設」的既有寫法順序)。
          const rvBase = (e.valLeader != null && isLeaderCtx(caster, allies)) ? e.valLeader
            : (e.valIfNativePrep != null && nativeIsPrep(caster.tactics)) ? e.valIfNativePrep : e.val;  // 批163: 潛龍陣treatAsLeaderForEffects放行
          // scale: 施放當下(caster 戰鬥內即時素質)用 rateScaleOf(獨立於全域 SCALE) 縮放實際加成
          // (批7: 太平道法「受智力影響」, 見 docs/data/calibration_anchors.json → rate_scale)。
          // prepOnly/nativeOnly/inheritedOnly(批8, nativeOnly反向) 修飾旗標存進 adds[4], 由
          // addbonusFor() 在主動擲骰處依戰法屬性篩選加總。批46 A: e.scaleDiv(選填) —— 覆蓋預設
          // 除數384.6, 供不同曲線族的rateup戰法各自標記(見十二奇策 scaleDiv:335, calibration_
          // anchors.json → shierqice_20260707)。批172: e.scaleBase(選填) —— 覆蓋預設基準點100,
          // 供forcePlusCommand等雙屬性和族群(基準點應為200而非100)標記, 見rateScaleOf同批
          // 新增分支docstring；未標時rateScaleOf內部base!=null判斷式沿用預設100, 既有全部
          // 單屬性rateup資料零回歸。
          // 批114: e.scaleAtPrep時改用lockedRateScaleOf(caster,e,"scale","scaleDiv")(prep鎖定,
          // 見warmPrepScaleLocks/effDesc同款), 取代即時rateScaleOf。未標時零回歸。
          const rv = e.scale ? rvBase * (e.scaleAtPrep ? lockedRateScaleOf(caster, e, "scale", "scaleDiv") : rateScaleOf(caster, e.scale, e.scaleDiv, e.scaleBase)) : rvBase;
          const rBase = (e.prepOnly || e.nativeOnly || e.inheritedOnly) ? { prepOnly: !!e.prepOnly, nativeOnly: !!e.nativeOnly, inheritedOnly: !!e.inheritedOnly } : null;
          // 批103: 施放者歸因併入rateup自己的flags(user點名adds「rateup」在範圍內)。
          const flags = (rBase || attrFlags) ? Object.assign({}, rBase, attrFlags) : undefined;
          // 同一戰法(如太平道法)可能有多條 rateup(一般 + prepOnly 額外), src 相同的話 pushAdd
          // 的「同kind+同src刷新」去重會把前一條蓋掉; 用 flags 組出不同的 dedup key 尾碼區分,
          // 讓語意不同的兩條並存, 但同語意(同flags組合)的仍正常刷新不疊加。
          const rSrc = (src && flags) ? src + ":" + ["prepOnly", "nativeOnly", "inheritedOnly"].filter(f => flags[f]).join("") : src;
          // 禁近似令-批L: e.maxStack/e.maxStackIfLeaderIs(可疊加N次) —— 先登死士「降低其
          // 1.5%→3%主動戰法發動率,可疊加4次(若麴義統領則5次)」, val用負值表達「降低」(見
          // damage()呼叫端fight()主迴圈的addbonusFor("rateup",...)對任意來源的rateup adds
          // 一視同仁加總, 負值天然表達debuff方向, 無需另立新k)。
          u.pushAdd("rateup", rv, e.dur, rSrc, flags, resolveMaxStack(caster, e, allies));
          // 批83: rateup 可附帶 skipPrep —— 錦囊妙計「+100% 自帶主動且有 X% 跳過1回合準備」。
          // 與 rateup 同一次觸發/同一目標; skipPrepRate 為附加子判定(主將可用 skipPrepRateLeader)。
          if (e.skipPrepRate != null || e.skipPrep) {
            let spR = e.skipPrepRate != null ? e.skipPrepRate : 1;
            if (e.skipPrepRateLeader != null && isLeaderCtx(caster, allies)) spR = e.skipPrepRateLeader;  // 批163: 潛龍陣treatAsLeaderForEffects放行
            if (rnd() < spR) {
              u.skipPrepDur = Math.max(u.skipPrepDur || 0, e.skipPrepDur ?? e.dur ?? 1);
              if (TRACE) lg(`　▸ ${u.nm} 獲得【跳過準備】(${u.skipPrepDur}回合)`);
            }
          }
        }
        else if (k === "skipPrep") {                     // 批83: 獨立原語——直接授予跳過準備狀態
          u.skipPrepDur = Math.max(u.skipPrepDur || 0, e.dur ?? 1);
          if (TRACE) lg(`　▸ ${u.nm} 獲得【跳過準備】(${u.skipPrepDur}回合)`);
        }
        // 兵書批E0: forcePrep —— 謀定後動「無需準備的主動改為需準備1回合」
        else if (k === "forcePrep") {
          u.forcePrepDur = Math.max(u.forcePrepDur || 0, e.dur ?? 99);
          if (TRACE) lg(`　▸ ${u.nm} 獲得【強制準備】(${u.forcePrepDur}回合)`);
        }
        // 兵書批E0: skipPrepChance —— 疾戰突圍「準備戰法有機率跳過準備」
        // 批160(禁近似戰役chunk2 A建): 補e.scale/e.rateScale消費——奇兵間道「自身發動需要
        // 準備的主動戰法時,有75%機率(受武力影響)減少1回合準備時間」首次需要屬性縮放此值
        // (過去skipPrepChance恆讀e.val裸值, 疾戰突圍等既有兵書用例本文無「受X影響」措辭,
        // 零回歸)。本k是passive prep階段一次性授予(非everyRound資源池), 縮放在授予當下算好
        // 即等同「準備階段鎖定」, 不需額外scaleAtPrep旗標(對稱extra k既有e.scale/e.rateScale
        // 消費寫法, 見上方k==="extra"分支)。
        else if (k === "skipPrepChance") {
          let _spcVal = e.val ?? 0.2;
          if (e.scale) _spcVal *= scaleOf(caster, e.scale, e.scaleDiv);
          else if (e.rateScale) _spcVal *= rateScaleOf(caster, e.rateScale, e.rateScaleDiv);
          _spcVal = Math.min(1, _spcVal);
          u.skipPrepChance = Math.max(u.skipPrepChance || 0, _spcVal);
          if (TRACE) lg(`　▸ ${u.nm} 獲得【跳過準備機率】${Math.round((u.skipPrepChance || 0) * 100)}%`);
        }
        else if (k === "chargeup") {                    // 提高(自身或對象)突擊戰法發動機率; 排除 t.proc===true 特技偽戰法見突擊擲骰處註解
          // chargeup 同樣支援 scale(未有實測前與 rateup 共用預設曲線, 假設同曲線, 見上方常數註解); e.scaleDiv 比照 rateup 透傳(批46 A, 目前 chargeup 尚無獨立實測需要非預設曲線的樣本, 保留擴充點)
          // 批114: e.scaleAtPrep時改用lockedRateScaleOf(caster,e,"scale","scaleDiv")(對稱rateup
          // 同批補線), 取代即時rateScaleOf。未標時零回歸(全庫現無chargeup掛此旗標, 純架構
          // 通用化補線, 供未來若有chargeup戰法比照裁決)。
          const cv = e.scale ? e.val * (e.scaleAtPrep ? lockedRateScaleOf(caster, e, "scale", "scaleDiv") : rateScaleOf(caster, e.scale, e.scaleDiv)) : e.val;
          const cflags = (e.prepOnly || e.nativeOnly) ? { prepOnly: !!e.prepOnly, nativeOnly: !!e.nativeOnly } : undefined;
          const cSrc = (src && cflags) ? src + ":" + ["prepOnly", "nativeOnly"].filter(f => cflags[f]).join("") : src;
          u.pushAdd("chargeup", cv, e.dur, cSrc, cflags);
          // 曹純特例(虎豹騎): 若隊伍主將(index 0, allies[0])===本效果指定 general 且恰為本 u,
          // 額外發動機率受武力影響。二次曲線 extra% = force^2 * k(注意 k 擬合的是「%數值」本身,
          // 如 force=373.83 時 force^2*k≈4.47, 代表 4.47%, 需 /100 換算成 addbonus 用的小數比例),
          // 錨點見 docs/data/calibration_anchors.json → hubaoqi_caochun(user 實測: 武力373.83→額外
          // 4.46%, 145.78→0.63%, 123.78→0.53%)。src 另加尾碼避免 pushAdd 同 kind+src 去重把兩筆效果互相蓋掉。
          if (e.leaderBonus && allies[0] === u && u.g.name === e.leaderBonus.general && !u.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
            const lb = e.leaderBonus;
            const extra = Math.pow(u.eff("force"), 2) * lb.k / 100;
            u.pushAdd("chargeup", extra, e.dur, src ? src + ":leaderBonus" : "leaderBonus");
            if (TRACE) lg(`　▸ ${u.nm}〔${lb.general}統領〕突擊發動機率額外+${Math.round(extra * 1000) / 10}%〔受武力影響, 武${Math.round(u.eff("force"))}〕`);
          }
        }
        // 批16: healBoost(受到的治療×(1+val)) / healGiven(施放的治療×(1+val)) —— 掛加成值, 實際套用在 heal 結算處(applyEffects 開頭 heal 分支)
        // 批147(飛熊軍): e.ifLeaderIs topup —— healBoost不屬CRIT_KINDS(amp/mitig/critUp/
        // critDmgUp)家族, 無既有dtSrc自動加尾碼機制(見上方ifLeaderIsTopup), 手動加尾碼避免
        // base(16%常駐)+topup(董卓統領+4%=20%)兩段同src互相覆蓋(比照leaderBonus同款手法)。
        else if (k === "healBoost") u.pushAdd("healBoost", e.val, e.dur, e.ifLeaderIs ? (src ? src + ":ifLeaderIs" : "ifLeaderIs") : src);
        else if (k === "healGiven") u.pushAdd("healGiven", e.val, e.dur, src);
        // 批G: lifestealGiven(倒戈效果量×(1+val)) —— 對稱healGiven, 實際套用在hit()倒戈結算處。
        else if (k === "lifestealGiven") u.pushAdd("lifestealGiven", e.val, e.dur, src);
        // 批16: fakeReport(偽報) —— 中招者被動+指揮戰法失效: 每回合擲骰的coef段與onHit反應被抑制
        // (prep已套用效果不回收, 近似)。insight 可免(同其他控制類慣例)。
        // 批22: 偽報疊加規則(戰報實測「身上已存在同等或更強的偽報效果」→不覆蓋) —— 新 dur
        // (以 e.dur 近似「強度」, 剩餘回合越多視為越強)必須 > 現有 fakeReportDur 才覆蓋,
        // 否則本次施加跳過(不刷新/不縮短), 並 TRACE 記錄「已存在同等或更強」。與既有其他控制類
        // (stun/silence/…)的 Math.max 慣例不同: 那些是「取較大值」語意(仍會刷新到較大值本身,
        // 只是不會變小), 偽報是「若新的不夠強則完全不生效」(連刷新都不做), 貼合原文用詞
        // 「已存在同等或更強的偽報效果」暗示的二元判定(而非簡單取max, 雖數值結果與取max相同,
        // 但需要能表達「本次施加被完全拒絕」的語意與對應TRACE訊息)。
        else if (k === "fakeReport") {
          if (u.insight) { if (TRACE) lg(`　▸ ${u.nm} 洞察免疫偽報`); }
          else {
            const newDur = e.dur ?? 1;
            if (newDur > u.fakeReportDur) { u.fakeReportDur = newDur; if (TRACE) lg(`　▸ ${u.nm} 陷入偽報(被動/指揮戰法失效)`); }
            else if (TRACE) lg(`　▸ ${u.nm} 身上已存在同等或更強的偽報效果，本次不覆蓋`);
          }
        }
        // 批16: dispel(驅散/淨化) —— 移除目標 adds/mods/dots/控制欄位中對應方向(buffs/debuffs)的條目,
        // 略過標記 undispellable 的條目(adds/mods 第6欄, dots 第3欄)。
        else if (k === "dispel") {
          dispelUnit(u, e.what || "debuffs");
          // 批119工單B: e.stats(dispel k專屬companion) —— 「單擲四效」重構: 扶危定傾本文
          // 「自身每回合有20→40%概率...淨化我軍主將並使武智統提升1.5→3%」過去拆成4個獨立
          // effects物件(dispel+3個stat mult), 各自獨立rate:0.4+everyRound擲骰, 使淨化與
          // 武智統提升機率不同步(4次獨立骰而非1次)。合併為單一dispel效果攜帶e.stats
          // companion, 共用dispel本身已通過的同一次eRate/rnd()判定(函式頂端通用閘門, 見
          // applyEffects頂端), 不另外擲骰, 精確對應「單一擲骨,過則淨化+三維同發」。
          // svMult()讀e.scale/e.scaleAtPrep(本效果頂層, 對應原文3個stat段共用的
          // scale:"intel"/scaleAtPrep:true, dispel本身從不讀e.scale, 借用零衝突)。
          // e.statMaxStack(取代舊pushMod同src「同來源刷新覆蓋」語意)使「可疊加」(user裁決:
          // dur:2窗內多層並存)落地, 上限依合理界(見資料層_note)。
          if (e.stats) {
            const mv = svMult(e.statMult ?? 1);
            const statDur = e.statDur ?? resolveDur(e, caster, allies);
            for (const st of e.stats) u.pushMod(resolveStatField(u, st), mv, statDur, src, udFlags, e.statMaxStack);
            if (TRACE) lg(`　▸ ${u.nm} 淨化同時 ${e.stats.map(s => STAT_ZH[s] || s).join("/")} ×${mv.toFixed(3)}〔可疊加, 上限${e.statMaxStack ?? "∞"}層〕`);
          }
        }
      }
    }
  }

  function fight(POOL, teamA, troopA, teamB, troopB, bsA, bsB, eqA, eqB, addA, addB, inhA, inhB, scenario, campLvA, campLvB, collectStats) {  // 批107: collectStats(可選, 尾端新增, 向後相容既有全部呼叫點) —— true時戰鬥結束回傳值附加stats(對戰列表結構化統計)+TRACE時額外印文字區塊; 預設false, 對simulate()聯賽批量呼叫零額外開銷(見trace()/simulate()呼叫端)
    troopA = troopA || teamTroop(POOL, teamA);
    troopB = troopB || teamTroop(POOL, teamB);
    bsA = bsA || teamA.map(n => defaultBingshu(POOL[n]));
    bsB = bsB || teamB.map(n => defaultBingshu(POOL[n]));
    eqA = eqA || teamA.map(() => null);
    eqB = eqB || teamB.map(() => null);
    addA = addA || teamA.map(() => null);
    addB = addB || teamB.map(() => null);
    inhA = inhA || teamA.map(() => null);
    inhB = inhB || teamB.map(() => null);
    // 批36: 兵種營等級(0~10, 隊伍級——全隊共用一座對應兵種的營, 與 troopA/troopB 同顆粒度)。
    campLvA = campLvA || 0; campLvB = campLvB || 0;
    // Lv10附贈戰法原文是「我軍隨機單體/群體」觸發一次(非每個單位各自擁有), 故隨機挑隊上1人
    // 當「持有者」(見 Unit 建構子 isCampHolder 參數), 該隊其餘人只吃屬性%加成、不重複附戰法。
    const holderIdxA = campLvA >= 10 ? Math.floor(rnd() * teamA.length) : -1;
    const holderIdxB = campLvB >= 10 ? Math.floor(rnd() * teamB.length) : -1;
    const factionsA = teamA.map(n => POOL[n].faction), factionsB = teamB.map(n => POOL[n].faction);  // 批24 D1: teamGate 判定依據(隊伍全體陣營陣列)
    // 批76: teamGate 判定依據(隊伍全體對本隊共用兵種troopA/troopB各自的適性等級陣列, 武鋒陣
    // 「三名武將兵種適性均不相同時」前提所需), 對稱既有factionsA/factionsB。
    const aptsA = teamA.map(n => (POOL[n].apt || {})[troopA]), aptsB = teamB.map(n => (POOL[n].apt || {})[troopB]);
    // 批148: teamGate 判定依據(隊伍主將index 0自帶戰法的type值, 三勢陣「主將自帶突擊或
    // 主動戰法時」前提所需), 對稱既有factionsA/aptsA, 但這是單一純量非per-member陣列。
    const leaderTypeA = teamA.length ? (POOL[teamA[0]].tactic || {}).type : undefined;
    const leaderTypeB = teamB.length ? (POOL[teamB[0]].tactic || {}).type : undefined;
    // 批161(重啟檢查戰役chunk3, 形一陣A1): teamGate 判定依據(隊伍全體各自自帶戰法的type值
    // 陣列, 對稱factionsA/aptsA的per-member形狀, 供gate.innateTypes==="allSame"使用)。
    const innateTypesA = teamA.map(n => (POOL[n].tactic || {}).type);
    const innateTypesB = teamB.map(n => (POOL[n].tactic || {}).type);
    const A = teamA.map((n, i) => Object.assign(new Unit(POOL[n], troopA, bsA[i], eqA[i], addA[i], inhA[i], seasonModsFor(POOL, POOL[n], i, teamA, scenario), factionsA, campLvA, i === holderIdxA, aptsA, leaderTypeA, innateTypesA), { nm: n, side: "我" }));
    const B = teamB.map((n, i) => Object.assign(new Unit(POOL[n], troopB, bsB[i], eqB[i], addB[i], inhB[i], seasonModsFor(POOL, POOL[n], i, teamB, scenario), factionsB, campLvB, i === holderIdxB, aptsB, leaderTypeB, innateTypesB), { nm: n, side: "敵" }));
    // 批163(禁近似戰役chunk5 pass2, 潛龍陣A1): 「副將可以觸發戰法的主將效果」—— 隊伍若持有
    // 「潛龍陣」(teamGate已在Unit建構子內判過, 仍留在u.tactics內代表隊伍前提已滿足), 該隊
    // index 1/2(=真實主將allies[0]以外的兩名副將, 與潛龍陣本身由誰實際持有無關——「主將」
    // 恆指allies[0], 見全庫isLeaderCtx既有慣例)各自標記treatAsLeaderForEffects=true, 供
    // isLeaderCtx()在判斷「是否視為主將」時額外放行(見其定義處docstring)。只在隊伍實際帶
    // 潛龍陣時才標記, 未帶潛龍陣的隊伍此旗標維持預設undefined(falsy), 零回歸。
    for (const team of [A, B]) {
      if (team.length > 1 && team.some(u => u.tactics.some(t => t.nameZh === "潛龍陣"))) {
        for (let i = 1; i < team.length; i++) team[i].treatAsLeaderForEffects = true;
      }
    }
    // 批171(潛龍陣沒收分支): 「若我軍主將的任意持有戰法擁有主將效果, 使其失去該效果且
    // 屬性提升值降低為2.5%→5%」——隊伍若持有潛龍陣, 掃描真實主將team[0]自身(native+
    // inherit)全部持有戰法, 只要任一筆tacticHasLeaderEffect()判定為真(判定集見其定義處
    // docstring/scratchpad/_b171_ledger.md), 即標記team[0].leaderStatusRevoked=true——
    // isLeaderCtx()對該員的「身份向」全族分支自動壓制、全庫散落「具名向」raw消費點各自
    // 讀此旗標壓制(見各自"批171"註解)、潛龍陣自身k=="stat"效果讀e.multRevoked改用5%
    // (見tactics_parsed.json潛龍陣._note)。與treatAsLeaderForEffects互相獨立(此旗標只可能
    // 落在team[0]身上, 副將能力不受影響, 見leaderStatusRevoked定義處docstring)。未帶潛龍陣
    // 的隊伍此旗標維持預設false, 零回歸。
    for (const team of [A, B]) {
      if (team.length > 1 && team.some(u => u.tactics.some(t => t.nameZh === "潛龍陣"))) {
        const leader171 = team[0];
        if (leader171.tactics.some(t => tacticHasLeaderEffect(t))) leader171.leaderStatusRevoked = true;
      }
    }
    // 批164(禁近似戰役chunk6 pass2, 箕形陣A1): 「使我軍隨機副將受到兵刃傷害降低...另一名
    // 副將受到謀略傷害降低」——隊伍若持有箕形陣, 開場擲一次硬幣決定該隊who:"sub1"/"sub2"
    // 是否互換index1/2(見subRoleSwapped消費端), 全隊成員同值(單一硬幣, 非逐成員各自擲)。
    // 只在隊伍實際帶箕形陣時才擲, 未帶的隊伍此旗標維持預設false, 零回歸。
    for (const team of [A, B]) {
      if (team.length > 1 && team.some(u => u.tactics.some(t => t.nameZh === "箕形陣"))) {
        const swapped = rnd() < 0.5;
        for (const u of team) u.subRoleSwapped = swapped;
      }
    }
    // 批117: 戰損比一級指標 —— remainOf(team)=該邊「當下」存活troop和(殲滅時全員troop<=0,
    // Math.max(0,·)天然歸零, 無需額外分支), 供fight()三處return點共用回傳remainA/remainB。
    // 起始兵力=team.length×START_TROOP(讀模組常數×實際隊伍人數, 非硬編30000——Unit建構子
    // 恆以START_TROOP起始, 見上方 new Unit(...) 呼叫, 見simulate()算lossA/lossB處)。
    const remainOf = team => team.reduce((s, u) => s + Math.max(0, u.troop), 0);
    const setA = new Set(A);
    const alliesOf = u => setA.has(u) ? A : B, foesOf = u => setA.has(u) ? B : A;
    const bondsA = activeBonds(teamA), bondsB = activeBonds(teamB);
    const pt = eff => ({ effects: eff, kind: "phys" });
    const CAT_ORDER = ["PASSIVE", "FORMATION", "TROOP", "COMMAND"];   // 準備階段嚴格順序: 被動→陣法→兵種→指揮
    const CAT_LABEL = { PASSIVE: "被動", FORMATION: "陣法", TROOP: "兵種", COMMAND: "指揮" };
    const catOf = t => CAT_ORDER.includes(t.cat) ? t.cat : "COMMAND";
    const applyPassives = opt => {                  // 被動/陣法/兵種/指揮(依序) + 兵書/裝備/緣分
      // 時序徹底一致化批: opt.broadcastOnly(可選) —— 相一全局round-start廣播通道(e.broadcast
      // 標記的極少數實例, 如高櫓連營), 於fight()主迴圈回合頂端、任何單位行動前呼叫, 對稱既有
      // opt.healOnly(現已改移入applyOwnTurnEffects逐單位通道, 見其定義)。
      for (const cat of CAT_ORDER)
        for (const u of [...A, ...B]) {
          if (!u.alive) continue;
          for (const t of u.tactics) {           // 同將多個同類: 戰法格順序(陣列順序)決定先後
            if ((t.type === "passive" || t.type === "command") && catOf(t) === cat) {
              // everyN 戰法(臨危救主 allyTeamAttack / 兵無常勢 on:attack 等): 效果只由
              // doNormalAttack 的 everyN 掛點套用, 不走 prep/healOnly(避免 heal 裸 rate
              // 每回合 healOnly、mitig prep 套一次後消失)。
              if (t.everyN) continue;
              if (t.when && !(opt.healOnly || opt.broadcastOnly)) {
                // 行為稽核修復(批M): e.alwaysOn —— 戰法整體帶t.when(反應式閘門)時, prep階段
                // 原本整段跳過(含所有effects[]), 但少數戰法把「無條件常駐子句」與「反應式子句」
                // 誤寫在同一個t.when戰法內(如剛烈不屈「統率+38」本應與反應式反擊各自獨立, 卻
                // 因戰法整體帶t.when而只剩反應式路徑能套用, 變成「機率觸發時才生效」)。補一個
                // 窄範圍例外: 若effects[]內有e.alwaysOn:true標記的效果, 仍在此處以
                // onlyAlwaysOn旗標限定只套用這些效果(其餘含反應式本體一律維持原樣跳過, 改由
                // 下方when反應式路徑處理, 零回歸)。onHit()等反應式路徑之後仍可能再次套用同一個
                // alwaysOn效果(pushAdd/pushStatAdd同src去重規則會刷新覆蓋而非疊加, 無副作用)。
                if ((t.effects || []).some(e => e.alwaysOn)) applyEffects(u, null, t, alliesOf(u), foesOf(u), Object.assign({}, opt, { onlyAlwaysOn: true }));
                continue;
              }
              if (TRACE && opt.prep) lg(`【${u.side}】${u.nm}〔${CAT_LABEL[cat]}〕${t.nameZh}`);
              applyEffects(u, null, t, alliesOf(u), foesOf(u), opt);
            }
            // 批124解煩: teamMaxSpeed charge —— prep 時套用 non-when/non-replacesMain 效果
            // (解煩衛全體提速+36 必須開戰即生效, 不能只在 charge fire 時才套)。只在 opt.prep
            // 路徑處理; heal/replacesMain 等戰鬥觸發效果仍只走 doNormalAttack charge 段。
            // 掛在 CAT_ORDER 首個 cat 時執行一次即可(用 cat===CAT_ORDER[0] 避免每 cat 重套)。
            else if (opt.prep && t.type === "charge" && t.teamMaxSpeed && cat === CAT_ORDER[0]) {
              const prepEffs = (t.effects || []).filter(e => !e.when && !e.replacesMain);
              if (prepEffs.length) {
                if (TRACE) lg(`【${u.side}】${u.nm}〔charge·prep〕${t.nameZh}`);
                applyEffects(u, null, Object.assign({}, t, { effects: prepEffs }), alliesOf(u), foesOf(u), opt);
              }
            }
          }
        }
      for (const u of [...A, ...B]) {
        if (!u.alive) continue;
        if (u.bs.length) { if (TRACE && opt.prep) lg(`【${u.side}】${u.nm}〔兵書〕`); applyEffects(u, null, pt(u.bs), alliesOf(u), foesOf(u), opt); }
        if (u.eq.length) { if (TRACE && opt.prep) lg(`【${u.side}】${u.nm}〔裝備〕`); applyEffects(u, null, pt(u.eq), alliesOf(u), foesOf(u), opt); }
      }
      for (const [team, bds] of [[A, bondsA], [B, bondsB]])         // 緣分: 隊伍級(無everyRound/broadcast效果, broadcastOnly無需傳遞)
        if (team.length) for (const bd of bds) {
          if (TRACE && opt.prep) lg(`【${team[0].side}】〔緣分〕${bd.name}`);
          // 批107: _bondNm(緣分名, 對稱既有_bsNm/_eqNm每效果標名慣例) —— 每筆effect淺拷貝附加,
          // 供effectSrcName()/統計層歸屬「緣分:bd.name」。刻意不用t.nameZh(applyEffects內
          // `const src = t.nameZh || null` 這行把t.nameZh同時當成push_add/push_mod/push_stat_add
          // 的去重鍵src——緣分過去恆為null故「不去重」, 若改設t.nameZh會使緣分的amp/mitig/stat
          // 疊加意外變成「同名覆蓋」, 破壞既有戰鬥數值, 見批107修復紀錄與sgz.py同款教訓)。
          applyEffects(team[0], null, pt(bd.effects.map(eff => Object.assign({}, eff, { _bondNm: bd.name }))), team, foesOf(team[0]), opt);
        }
    };
    // 時序一致化(2026-07 批次) A.2+A.3, 時序徹底一致化批(最終定案): 「該持有者自己的行動輪」
    // cadence 掃描 —— 取代舊「全局回合」cadence, 於 fight() 主迴圈逐單位處理輪到 u 時呼叫(見
    // 下方回合迴圈, 呼叫點在 dotSettle() 之後、settleTick() 之前, 即「行動前檢查」)。本批起
    // 統一收斂**所有**團隊/自參照回合窗機制(除e.broadcast相一全局廣播外, user最終裁決「其餘
    // 一律相二逐單位own_round」), 取代舊「回合迴圈頂端全體單位批次檢查」(healOnly常駐治療/
    // t.when窗口首次開啟套用/裝備delayedEq回合窗/e.when泛化非heal 四條channel皆已移除, 邏輯
    // 併入此處):
    //   (1) A.3 everyRound(如機鑑先識「每回合21%→42%機率獲得1次警戒」): 逐 u.tactics/u.bs/
    //       u.eq 呼叫 applyEffects(..., {ownTurn:true}), 由該函式內部閘門只放行帶
    //       e.everyRound 且非e.broadcast的效果並依 ownRound 判定視窗/rate。
    //   (2) healOnly(戰報實證: 左慈金丹秘術/夏侯惇陷陣營「戰鬥前N回合我軍全體...」團隊buff
    //       之回血/急救觸發, 在各受益單位(=持有者)自己行動輪結算, 非全局round-start): 逐
    //       u.tactics/u.bs/u.eq 呼叫 applyEffects(..., {healOnly:true}), roundOk內部已改用
    //       caster(=u).ownRound(見applyEffects k==="heal"分支)。
    //   (3) 頂層t.when窗口(passive/command, 非on反應式, 如陷陣營/工神/士別三日等): 窗口首次
    //       開啟時套用一次(dot/amp/stat/settle等非heal效果), 改用u.ownRound判定。
    //   (4) 裝備效果級回合窗(delayedEq, 如應變/反間/明略): 改用u.ownRound。
    //   (5) e.when 泛化(非heal/非everyRound/非broadcast, 含settle/coefFromStack/工神/橫戈躍馬/
    //       武鋒陣等team-wide buff與士別三日/用武通神/竊幸乘寵等自參照戰法): 統一改用u.ownRound
    //       (user最終裁決: 除相一廣播外一律own_round, 不再區分settle/coefFromStack與其餘
    //       team-wide buff——過去「其餘when-gated效果待user確認」的B類清單已裁決完畢)。
    // 批102: fakeReport(偽報)——user裁決「被偽報者的『指揮』與『被動』戰法失效一回合」
    // (先前批16-24只做到「已生效adds/mods讀取端過濾(suppressed())」+「主迴圈main coef段
    // 擲骰跳過」+「onHit反應式觸發跳過」三處, 唯獨本函式applyOwnTurnEffects——command/passive
    // 戰法「自己回合」的4條派發通路(everyRound重套用/healOnly/t.when一次性視窗/e.when泛化)
    // 完全沒檢查fakeReportDur, 是實際運作中最大的缺口: 長驅直入(徐晃, command)的
    // mitig(everyRound:true)、金城湯池(郝昭, command)的heal/dot(e.when.parity)、酒池肉林
    // (董卓, passive)的stat/lifesteal(e.when.rounds)皆經由此函式逐回合授予/重套用, 偽報
    // 命中後這些「指揮/被動戰法」理應整段失效, 但過去無論fakeReportDur是否>0, 本函式對
    // command/passive戰法的4條通路皆無條件照常派發, 使team-wide指揮增益完全不受偽報影響
    // ——這正是董卓隊(董卓/徐晃/郝昭)vs皇馬槍(當鋒摧決持有者)模擬勝率虛高的根源(邊際拆解
    // 實錘徐晃/郝昭指揮引擎是主力)。修法: fr=u.fakeReportDur>0時, 本函式對u自己的
    // command/passive戰法(4條通路, 不含u.bs/u.eq——偽報只禁被動/指揮戰法, 不禁兵書/裝備,
    // 見當鋒摧決effectText「偽報(禁用被動戰法及指揮戰法)」)全數跳過派發, 對稱fight()
    // 主迴圈「批16: fakeReport」main coef段既有抑制(見下方t0.type/u.fakeReportDur分支)。
    // (d)取捨(誠實記錄, 不做更深的架構變更): 本修法只擋「本回合(caster視角)重新派發/續命」
    // ——team-wide buff若在caster尚未偽報的前一回合已授予且dur>1(如長驅直入mitig everyRound
    // dur:2), 該筆已存在於「受益隊友」身上的mod/add在caster本回合偽報期間不會被追溯清空
    // (現行suppressed()讀取端過濾是以「持有效果的單位自己的cmdPassiceSrcs」為判準——即只
    // 認「自己對自己」的指揮/被動來源, 不認「caster是否偽報」, 是跨單位歸因的架構性限制;
    // 若要完整堵死需替team-wide adds/mods額外掛「來源caster參考」並在suppressed()內檢查
    // caster.fakeReportDur, 屬資料結構層級變更, 本批不做)。實際暴露: 至多1輪(dur:2其中
    // 已過1輪)的殘留mitig量, 且只要偽報仍在下一輪就不會被續命, 窗口小。
    const applyOwnTurnEffects = (u) => {
      const fr102 = u.fakeReportDur > 0;
      if (fr102 && TRACE && u.tactics.some(t => t.type === "passive" || t.type === "command")) lg(`〔偽報〕${u.nm}的指揮/被動失效`);
      for (const t of u.tactics) {
        if ((t.type === "passive" || t.type === "command") && !fr102 && !t.everyN) applyEffects(u, null, t, alliesOf(u), foesOf(u), { ownTurn: true });
      }
      if (u.bs.length) applyEffects(u, null, pt(u.bs), alliesOf(u), foesOf(u), { ownTurn: true });
      if (u.eq.length) applyEffects(u, null, pt(u.eq), alliesOf(u), foesOf(u), { ownTurn: true });

      // (2) healOnly: 逐回合治療(含兵書/裝備), 改於u自己行動輪(行動前)呼叫, 取代舊「回合
      // 迴圈頂端applyPassives({healOnly:true})全體批次」通道。
      for (const t of u.tactics) {
        if ((t.type === "passive" || t.type === "command") && !fr102 && !t.everyN) applyEffects(u, null, t, alliesOf(u), foesOf(u), { healOnly: true });
      }
      if (u.bs.length) applyEffects(u, null, pt(u.bs), alliesOf(u), foesOf(u), { healOnly: true });
      if (u.eq.length) applyEffects(u, null, pt(u.eq), alliesOf(u), foesOf(u), { healOnly: true });

      // (3) 頂層t.when窗口(passive/command, 非on): 窗口首次開啟時套用一次非傷害效果。改用
      // u.ownRound(取代舊全局rnd), 於u自己行動輪(行動前)檢查。原「回合迴圈頂端全體單位批次
      // 檢查」通道已移除。批102: 加上!fr102——偽報期間跳過(不標記whenFired, 若窗口是
      // parity/every等會重開的類型, 偽報退去後仍可在下次窗口正常觸發; 若是rounds:[N]單一
      // 特定回合的一次性窗口, 恰好撞上偽報則該回合永久錯過, 符合「失效一回合」的真實代價)。
      for (const t of u.tactics) {
        if (t.everyN) continue;  // everyN 戰法不走 t.when 一次性視窗通道
        if ((t.type === "passive" || t.type === "command") && !fr102 && t.when && !t.when.on
            && roundOk(t, u.ownRound) && !u.whenFired.has(t)) {
          const w = t.when;
          // 批16: hpPct —— when.hpBelow(一次性, 首次跨越即觸發)/when.hpAbove(持續窗, 不去重)
          if (w.hpBelow != null || w.hpAbove != null) {
            if (!hpOk(t, u)) continue;
            if (w.hpBelow != null) {
              if (u.hpBelowFired.has(t)) continue;
              u.hpBelowFired.add(t);
            }
            if (rnd() >= (t.rate ?? 1)) continue;
            applyEffects(u, null, t, alliesOf(u), foesOf(u), { noHeal: true });
            if (w.hpBelow != null) u.whenFired.add(t);
            continue;
          }
          u.whenFired.add(t);
          if (rnd() >= (t.rate ?? 1)) continue;
          // 批15: noHeal:true —— heal 效果改由上面 healOnly 通道統一處理, 避免不同去重鍵
          // (t vs e)各自判定造成同一視窗開啟的回合heal被套用兩次(雙倍治療)。
          applyEffects(u, null, t, alliesOf(u), foesOf(u), { noHeal: true });
        }
      }

      // (4) 裝備效果級回合窗(delayedEq) —— 與t.when窗口同一時點(u自己行動輪, 行動前)檢查,
      // 改用u.ownRound(取代舊全局rnd)。
      if (u.delayedEq && u.delayedEq.length) {
        for (const e of u.delayedEq) {
          if (!roundOk({ when: e.when }, u.ownRound) || u.whenFired.has(e)) continue;
          u.whenFired.add(e);
          if (e.rate != null && rnd() >= e.rate) continue;
          applyEffects(u, null, { effects: [e], kind: "phys", n: e.n || 1, nMax: e.nMax || 0 }, alliesOf(u), foesOf(u), { rateChecked: true });
        }
      }

      // (5) e.when 泛化(非heal/非everyRound/非broadcast, 含settle/coefFromStack與其餘所有
      // team-wide/自參照回合窗效果): 掃描「母戰法無t.when」的passive/command戰法, 找出其中
      // 帶e.when的效果, 視窗開啟時一次性套用(from/until範圍視窗不去重, 讓窗內每回合都能重新
      // 套用, 同heal慣例)。改用u.ownRound(取代舊全局rnd)。
      for (const t of u.tactics) {
        if (!(t.type === "passive" || t.type === "command") || t.when || fr102 || t.everyN) continue;  // 母戰法有 t.when 的走上面(3)t.when掃描; 批102: fr102(偽報)期間整段跳過; everyN 僅掛點套用
        for (const e of t.effects) {
          if (e.k === "heal" || e.everyRound || e.broadcast || !e.when) continue;  // heal(上面(2)已處理)/everyRound(ownTurn:true已處理)/broadcast(相一, round-start通道處理)不進這裡
          if (u.whenFired.has(e)) continue;
          if (!roundOk({ when: e.when }, u.ownRound)) continue;
          if (e.when.rounds) u.whenFired.add(e);  // rounds(明確列出的特定回合): 一次性去重(同 delayedEq/heal 慣例)
          if (TRACE) lg(`【${u.side}】${u.nm}（自身第${u.ownRound}行動輪）〔${t.nameZh}〕效果段生效`);
          // 批103: tacType:t.type透傳 —— 本通道合成匿名t wrapper不帶.type, 若不傳applyEffects
          // 頂端會讀到undefined而遺漏施放者歸因(酒池肉林stat/lifesteal等e.when.rounds效果
          // 正是經此通道派發, 見上方(5)channel docstring)。此處t為外層真實戰法物件(已由上一行
          // if判斷式確保t.type∈{"passive","command"}), 直接透傳即可。
          applyEffects(u, null, { effects: [e], kind: t.kind || "phys", n: t.n || 1, nMax: t.nMax || 0, nameZh: t.nameZh }, alliesOf(u), foesOf(u), { noHeal: true, tacType: t.type });
        }
      }

      // (6) 批136工單B: recheckAfterWhen —— 對稱channel(1)(everyRound), 但只重新處理帶
      // e.recheckAfterWhen旗標的effects(見applyEffects opt.onlyRecheck閘門詳細理由), 在
      // channel(5)(剛結束, 本回合e.when效果如圍師必闕R2叛逃dot已在此落地)之後補一次判定,
      // 使channel(1)那次(彼時本回合dot尚未施加)可能漏接的「本回合稍後才成立」閘門條件重新
      // 有機會生效。現況全庫只有圍師必闕2段everyRound amp掛此旗標, 對其餘全部戰法(無此旗標)
      // 零影響——opt.onlyRecheck閘門確保未掛旗標的everyRound效果連續兩次呼叫(channel(1)+
      // 本channel)只有第一次真正處理, 第二次被continue跳過, 不會被重複套用/重複擲骰。
      //
      // 陷阱記錄(實作時debug發現): 圍師必闕的2段amp效果帶broadcast:true(相一全局round-start
      // cadence, 見e.broadcast定義), 這代表它們平常根本不經過channel(1)(ownTurn), 而是經由
      // fight()主迴圈另一處applyPassives({broadcastOnly:true})(回合迴圈頂端、任何單位行動前
      // 的全域批次)派發——若這裡只用{ownTurn:true,onlyRecheck:true}呼叫, opt.ownTurn的既有
      // 閘門`!(e.everyRound && !e.broadcast)`會因e.broadcast===true而直接continue跳過, 本
      // channel等於完全沒有機會真正重新套用到圍師必闕(空跑)。故兩種cadence(ownTurn/
      // broadcastOnly)各呼叫一次, 對稱channel(1)/相一broadcastOnly呼叫點的既有ownTurn/
      // broadcastOnly二分——未來若有非broadcast的everyRound效果也想要recheckAfterWhen語意,
      // 第一次呼叫(ownTurn)即可涵蓋, 不需再改動本處。
      for (const t of u.tactics) {
        if ((t.type === "passive" || t.type === "command") && !fr102 && !t.everyN) {
          applyEffects(u, null, t, alliesOf(u), foesOf(u), { ownTurn: true, onlyRecheck: true });
          applyEffects(u, null, t, alliesOf(u), foesOf(u), { broadcastOnly: true, onlyRecheck: true });
        }
      }
    };
    // 批144新原語: leaderFirstRoundChoiceFor —— own_round首回合行動前(u即將行動, 但尚未真正
    // 行動), 若u是自己隊伍主將, 檢查u身上帶頂層t.leaderFirstRoundChoice({rate,choices})的
    // passive/command戰法, 獨立於t.when判定一次「首回合行動前」機率骰。坐斷東南「自身為
    // 主將時, 首回合行動前自身有37.5%→75%機率隨機獲得連擊/洞察/必中其中一種, 持續1回合」
    // ——這是與戰法主體(「自身及友軍單體成功發動普通攻擊後...」, 掛t.when:{on:"dealtDamage",
    // who:"ally",normalOnly:true})完全獨立的第二個觸發時機/機率/候選池。若沿用同一組
    // t.effects/t.choices欄位表達, 會被dealtDamageFor()的choices合成視圖(Object.assign
    // 覆寫effects鍵)整段吃掉, 二者無法共存於同一組欄位——故獨立開一個頂層欄位, 由本函式
    // (對稱overflowStrikeFor同款「繞過t.when本身, 專職掃描command/passive戰法效果」設計)在
    // u自己「首回合、行動前」的固定時間點(fight()主迴圈resolveEnemyLeaderAction之後、
    // stun/captured判定之前, 精確對應原文「行動前」)結算, 不受戰法本身t.when是否存在/為何
    // 值影響。fakeReportDur/captured比照fight()主迴圈「偽報/捕獲禁用指揮與被動」既有慣例,
    // 本欄位邏輯上是同一枚passive戰法的一部分, 應共享同一組「戰法本身是否可發動」閘門。
    // 「優先獲得不同的狀態」語意(見pickChoicePreferUnheld)刻意只用在主段(t.choices), 不
    // 套用在這裡: 對照data/tactics.json歷史版本(2020-01-08舊版「自身為主將時,優先獲得不同
    // 的狀態」把此修飾語掛在主將分支上; 現行2024-07-03版本把「優先獲得不同的狀態」移到主
    // 5選1候選池那句話的句尾, 主將的「首回合行動前」已被改寫成完全獨立的新句子, 不再重複
    // 這句修飾語), 現行本文的字面結構顯示此修飾語只屬於主段, 主將分支改用裸pickChoice較
    // 貼近本文字面(禁近似令: 不擅自把主段的修飾語延伸套用到未明文提及的分支)。
    const leaderFirstRoundChoiceFor = (u) => {
      if (u.ownRound !== 1) return;
      if (u.fakeReportDur || u.captured) return;
      if (!(alliesOf(u) && alliesOf(u)[0] === u) || u.leaderStatusRevoked) return;   // 僅主將; 批171: 潛龍陣沒收分支
      for (const t of u.tactics) {
        if (!(t.type === "passive" || t.type === "command")) continue;
        const cfg = t.leaderFirstRoundChoice;
        if (!cfg || !cfg.choices || !cfg.choices.length) continue;
        if (rnd() >= (cfg.rate ?? 1)) continue;
        const pick = pickChoice(cfg.choices);
        if (!pick || !pick.effects || !pick.effects.length) continue;
        if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t.nameZh}】（首回合行動前）發動`);
        statFire(u, t.nameZh);  // 批107
        applyEffects(u, null, { effects: pick.effects, kind: t.kind || "phys", nameZh: t.nameZh }, alliesOf(u), foesOf(u), { noHeal: true });
      }
    };
    // 批115新原語: overflowStrikeFor —— own_round行動結算尾(u這回合的完整行動, 含全部戰法
    // 派發+普通攻擊, 皆已結束後才呼叫; 對稱applyOwnTurnEffects的「行動前」掛點但方向相反,
    // 見fight()主迴圈doNormalAttack()之後、decayDurations()之前的呼叫點), 對敵軍單體造成
    // 傷害, 傷害率依「自身累計造成的溢出治療量」(u.healOverflowAccum, 見k=="heal"分支/
    // dotSettle()regen tick兩處新增累計, Unit建構式docstring)動態縮放, 觸發後累計歸零。
    // 離月「第3回合起,自身行動後對敵軍單體造成謀略傷害,傷害率受自身造成溢出治療量影響,
    // 觸發後重置累計進度」首次落地此新原語。
    //
    // 效果級k=="overflowStrike"(掛在command/passive戰法的effects[]內), 消費e.when(僅讀
    // roundOk()認得的.from/.until/.rounds/.parity/.every欄位, 判斷「第N回合起」的門檻; 效果
    // 本身另掛e.when.on(本批新增marker值"ownActionEnd", 不對應任何既有事件派發函式, 純作用
    // 是讓applyEffects()頂端「非opt.reactive呼叫一律跳過帶e.when.on效果」的既有通用閘門
    // (見批23, 4046行附近)把本效果從channel(3)/(5)/prep/main-coef等一般派發路徑全部擋下,
    // 因為本函式繞過applyEffects()整個k分派管線、直接呼叫hit()結算單體傷害, 不需要也不應該
    // 被那些路徑重複套用——對稱mitig/heal兩效果借用e.when.on="healed"達到「只被自己專屬
    // 反應式函式讀取」同一設計原則, 唯一差別是這裡改讀e.when.on的呼叫端是本函式而非healedFor)。
    // 掃描u身上command/passive戰法的effects(理論上未來可有多筆, 各自獨立判定+各自讀寫自己
    // 施放者u的同一份healOverflowAccum——目前全庫僅離月一筆使用, 保守設計支援未來擴充同名
    // 原語的第二筆資料)。fr102/silence比照fight()主迴圈「計窮時跳過主動/指揮/被動」與
    // applyOwnTurnEffects()「fakeReportDur期間指揮/被動戰法失效」既有慣例(本效果屬於command
    // 型戰法的一部分, 邏輯上應與同戰法其餘部分共享同一組「戰法本身是否可發動」閘門)。
    // 批172新原語: burstActionFor —— 麾軍結陣「戰鬥第5回合行動前, 執行3-6次(執行次數受我軍
    // 全體武力與統帥之和影響), 隨機對敵方單體造成兵刃傷害(傷害率受我方全體已造成兵刃傷害
    // 影響)或治療我軍兵力最低的友軍(治療率受我方已造成治療量影響)」首次落地。對稱
    // leaderFirstRoundChoiceFor(own_round固定時點+頂層旗標繞過t.effects/t.choices一般派發
    // 通道)設計思路, 但本效果是「N次迴圈, 每次獨立分支, 兩分支各自不同targeting/縮放依據」,
    // 無法用單一choices/effects陣列表達, 故獨立頂層欄位t.burstAction(掛在command/passive
    // 戰法上)+專職函式。掛點: fight()主迴圈leaderFirstRoundChoiceFor(u)呼叫點之後、stun/
    // captured判定之前(對應原文「行動前」)。閘門: fakeReportDur(偽報)/silence(計窮:跳過
    // 主動/指揮/被動既有慣例)/captured三者皆檔——比leaderFirstRoundChoiceFor(僅擋
    // fakeReportDur/captured, 理由「單純buff授予不受控制狀態影響」)更嚴格, 因本效果實質是
    // 造成傷害/治療的主動行動, 語意上更貼近「指揮戰法本體的一部分」(比照overflowStrikeFor
    // 的fakeReportDur/silence雙閘門慣例)。
    //
    // 頂層t.burstAction:{round(預設5), nBase(預設3), nMax(預設6), nScaleDiv, nScaleBase
    // (預設600), dmgCoef, dmgKind, dmgAccumDiv(預設10000), healCoef, healAccumDiv(預設
    // 10000), branchRate(預設0.5)}。
    //
    // N執行次數: 以teamForceCommandSum(見rateScaleOf同批新增分支)算出mult, 在[nBase,nMax]
    // 區間內線性內插(mult=1.0時=nBase, 之後每+1單位mult按比例往nMax逼近, 夾在[nBase,nMax]
    // 之間)——本文僅給「3-6次, 受我軍全體武力與統帥之和影響」文字描述, 未給精確映射公式,
    // 線性內插是誠實揭露的保守假設而非本文明示數字(見tactics_parsed.json麾軍結陣_note待
    // 實測標記)。
    //
    // 分支選擇: 每次執行獨立擲一次branchRate(預設0.5)二擇一——本文原文「...造成傷害...或
    // 治療...」僅表達兩種可能結果, 未給機率分配, 50/50為統籌建模假設(同上, _note揭露待
    // user樣本校準)。
    //
    // 傷害/治療係數縮放: dmgCoef×(1+Σally.dmgDoneAccum/dmgAccumDiv), healCoef×(1+
    // Σally.healDoneAccum/healAccumDiv) —— 沿用overflowStrikeFor既有「1+累計量/除數(預設
    // 10000)」曲線公式(批115/147precedent), 但刻意不歸零累計: 本戰法原文「受我方(全體)已
    // 造成傷害/治療量影響」是純粹讀取型縮放依據修飾語(措辭同「受智力影響」等既有曲線族),
    // 未見「消耗/重置」字樣, 與飛熊軍healDoneAccum(accumScope:teamHeal)「觸發後明文重置累計
    // 進度」的原文明確不同, 故本效果讀取後不清零(dmgDoneAccum/healDoneAccum持續累加, 供
    // 本效果與未來其他消費者共同讀取, 對稱既有多消費者共存設計精神)。
    //
    // 傷害分支直接呼叫hit()(繞過applyEffects, 對稱overflowStrikeFor同款單體傷害呼叫);
    // 治療分支借道applyEffects合成單一k:"heal"效果(who:"ally"+無e.n/targetSel=既有「我方
    // 最殘一人」預設選標, 精確對應原文「治療我軍兵力最低的友軍」, 見heal k分支選標docstring),
    // 取代手刻heal內部邏輯, 對稱既有elseHeal(酒池肉林等)/急救(3801行)呼叫慣例。
    const burstActionFor = (u) => {
      if (u.fakeReportDur || u.silence || u.captured) return;
      const allies = alliesOf(u), foes = foesOf(u);
      for (const t of u.tactics) {
        if (!(t.type === "command" || t.type === "passive")) continue;
        const cfg = t.burstAction;
        if (!cfg) continue;
        if (u.ownRound !== (cfg.round || 5)) continue;
        if (!u._burstActionFired) u._burstActionFired = new Set();
        if (u._burstActionFired.has(t)) continue;   // 全戰鬥僅第5回合出現一次, 此去重純防禦(避免未來resolvePendingXxx等重入路徑意外重複呼叫)
        u._burstActionFired.add(t);
        const teamSum = sumStatOf(allies, "force") + sumStatOf(allies, "command");
        const nMult = rateScaleOf(u, "teamForceCommandSum", cfg.nScaleDiv, cfg.nScaleBase != null ? cfg.nScaleBase : 600, teamSum);
        const nBase = cfg.nBase != null ? cfg.nBase : 3;
        const nMax = cfg.nMax != null ? cfg.nMax : 6;
        let n = Math.round(nBase + (nMax - nBase) * Math.max(0, nMult - 1));
        n = Math.max(nBase, Math.min(nMax, n));
        if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t.nameZh}】（第${u.ownRound}回合行動前）執行${n}次`);
        for (let i = 0; i < n; i++) {
          if (rnd() < (cfg.branchRate != null ? cfg.branchRate : 0.5)) {
            const dmgAccum = allies.reduce((s, a) => s + Math.max(0, a.dmgDoneAccum || 0), 0);
            const dmgMult = 1 + dmgAccum / (cfg.dmgAccumDiv || 10000);
            const tgt = pickTarget(foes, u);
            if (tgt) {
              statFire(u, t.nameZh);
              hit(u, tgt, (cfg.dmgCoef || 0) * dmgMult, cfg.dmgKind || t.kind || "phys", false, onHit, dealtDamage, undefined, undefined, undefined, t.nameZh);
            }
          } else {
            const healAccum = allies.reduce((s, a) => s + Math.max(0, a.healDoneAccum || 0), 0);
            const healMult = 1 + healAccum / (cfg.healAccumDiv || 10000);
            statFire(u, t.nameZh);
            applyEffects(u, null, { effects: [{ k: "heal", who: "ally", coef: (cfg.healCoef || 0) * healMult }], kind: "phys", nameZh: t.nameZh }, allies, foes, { reactive: true });
          }
        }
      }
    };
    const overflowStrikeFor = (u) => {
      if (u.fakeReportDur || u.silence) return;
      for (const t of u.tactics) {
        if (!(t.type === "command" || t.type === "passive")) continue;
        for (const e of (t.effects || [])) {
          if (e.k !== "overflowStrike") continue;
          if (!roundOk({ when: e.when }, u.ownRound)) continue;
          // 批147(飛熊軍): e.ifLeader —— 「我軍主將每回合行動時」, 本函式逐u掃描(u未必是
          // 隊伍主將, 兵種戰法可能掛在任意持有者身上), 補與全庫既有ifLeader慣例一致的閘門。
          if (e.ifLeader && (!(alliesOf(u)[0] === u) || u.leaderStatusRevoked)) continue;  // 批171: 潛龍陣沒收分支
          // 批147: e.rate —— 離月本段(唯一既有用例)無機率(每回合必定觸發), 飛熊軍「有60%
          // 機率」需要獨立擲骰閘門; 失手時直接continue不歸零累計(「觸發後重置累計進度」隱含
          // 只有真正觸發才重置, 失手則保留累計延續到下回合)。
          if (e.rate != null && rnd() >= e.rate) continue;
          // 批147: e.accumScope:"teamHeal" —— 飛熊軍「受我軍全體累計造成治療量影響」是
          // team-wide總治療量(healDoneAccum, 逐盟友加總), 區別於離月「受自身造成溢出治療量
          // 影響」的self-only healOverflowAccum(預設行為, 未帶此欄位時零回歸)。
          const teamMode = e.accumScope === "teamHeal";
          const accumUnits = teamMode ? alliesOf(u) : [u];
          const overflow = teamMode
            ? accumUnits.reduce((s, a) => s + Math.max(0, a.healDoneAccum || 0), 0)
            : Math.max(0, u.healOverflowAccum || 0);
          const div = e.overflowDiv || 10000;
          const mult = 1 + overflow / div;
          const dmgCoef = (e.coef || 0) * mult;
          const foes = foesOf(u);
          const targets = e.n && e.n > 1 ? pickTargets(foes, e.n) : [pickTarget(foes, u)].filter(Boolean);
          if (targets.length && dmgCoef > 0) {
            if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t.nameZh}】行動結算(累計${teamMode ? "我軍全體" : "溢出"}治療${Math.round(overflow)}, 傷害率${Math.round(dmgCoef * 10000) / 100}%, ${targets.length}目標)`);
            statFire(u, t.nameZh);
            for (const v of targets) hit(u, v, dmgCoef, e.kind || t.kind || "intel", false, onHit, dealtDamage, undefined, undefined, undefined, t.nameZh);
          }
          // 觸發後累計歸零(user本文明文, 不論本次傷害是否命中皆歸零, 只要視窗開啟+機率通過
          // +未被計窮/偽報阻擋)。teamMode歸零全隊各自的healDoneAccum, 非僅u自己。
          for (const a of accumUnits) { if (teamMode) a.healDoneAccum = 0; else a.healOverflowAccum = 0; }
        }
      }
    };
    // 批38 A: 跨單位事件廣播 —— e.when.who/t.when.who(選填, 預設"self"向後相容零變化)。
    // 過去 onHit/dealtDamage/activeFired 只掃描「事件發生的那個單位自己」攜帶的反應式戰法/
    // 效果(見上方各陣列皆以「持有者=事件單位本身」為前提預篩+觸發), 無法表達「任一友軍受擊/
    // 造成傷害/發動主動戰法時, 我(持有者, 可能是另一個單位)也跟著觸發」這類跨單位監聽語意
    // (歷輪盲測點名最大殘餘原語缺口, 見 engine_limitations.md 21/27節「跨單位事件廣播」
    // 未解決缺口列表: 虎侯/十二奇策/經天緯地/神機妙算/舌戰群儒/騎虎難下等)。
    // who:"ally" —— 監聽對象是「事件單位所在隊伍的任一人(含事件單位自己)」, 持有者也必須
    // 在同一隊(廣播範圍限同隊, 不含對面)。who:"otherAlly" —— 同"ally", 但明確排除事件單位
    // 自己(對應原文「除自己之外的友軍...時」這類措辭, 如騎虎難下)。who:"enemy" —— 監聽對象
    // 是「事件單位所在隊伍的敵對隊伍任一人」, 持有者必須在敵對那一隊。實作: broadcastHolders
    // (evtUnit, who) 回傳所有「應該被視為此事件監聽對象」的持有者候選隊伍(ally/otherAlly→
    // evtUnit自己隊伍全體; enemy→evtUnit的敵隊全體), self(未指定或"self")仍走原本「持有者
    // ===事件單位」路徑, 不受此廣播擴充影響(零回歸)。效能: 每次事件多掃隊伍其餘1~2人的預篩
    // 陣列(已是O(小常數)), 3000場預算內可忽略(見驗收效能數字)。
    const broadcastHolders = (evtUnit, who) => {
      if (who === "ally" || who === "otherAlly") return alliesOf(evtUnit);
      if (who === "enemy") return foesOf(evtUnit);
      return null;                                    // "self"/未指定: 不走廣播, 呼叫端維持原本 dst/src 自身路徑
    };
    const onHit = (dst, src, isNormal, dmg, kind) => {          // 反應式觸發(when.on): 被普攻(attacked)/受任意傷害(damaged) 時掛到 hit() 事件點; 批33: dmg(可選, 尾端新增)—— 本次觸發事件的實際傷害量, 供 e.ofDamage 傷害比例治療使用; 批38 A: 新增who:"ally"/"otherAlly"/"enemy"跨單位廣播(見上方broadcastHolders/onHitFor); 批39 C: 新增kind(可選, 尾端新增, 向後相容既有呼叫點皆未傳)—— 本次傷害類型(phys/intel), 供when.dmgType/e.when.dmgType過濾(對稱dealtDamage的dmgTypeOk)
      const dmgTypeOk = dt => !dt || dt === kind;  // dmgType 過濾: 未指定該欄位視為兵刃/謀略皆可觸發(向後相容), 與dealtDamage的dmgTypeOk同慣例
      const onHitFor = (dst, src, isNormal, dmg, holder, wantWho) => {  // 批38 A: 抽出可重用核心 —— holder(效果持有者)可能不同於dst(受擊/受傷的事件單位本身), wantWho: 本次呼叫只處理與此匹配的when.who(undefined/"self"→只認持有者自身受擊之既有語意; "ally"/"enemy"→只認持有者從隊友/敵軍廣播監聽到的受擊事件, 避免self掃描與廣播掃描重複觸發同一條)
        if (!holder.alive || (!holder.onHitTacs.length && !holder.onHitEffectTacs.length && !holder.onHitEq.length && !holder.onHitBs.length)) return;
        if (holder.fakeReportDur) return;             // 批16: 偽報 —— 抑制 onHit 反應式觸發(被動/指揮戰法失效)
        // 批38 A: who:"otherAlly" 與 who:"ally" 共用同一組廣播候選隊伍(見broadcastHolders),
        // 差別只在「事件單位本身是否算數」——otherAlly 明確排除 holder===dst(受擊者自己)的
        // 情形(對應原文「除自己之外」), ally 則含自己。用 whoOk 統一比對 w.who 是否等於
        // wantWho(嚴格字串相等, "otherAlly"!=="ally", 兩者是各自獨立的 when.who 值, 不會
        // 互相誤放行), 再另外用 holder!==dst 這條額外閘門收斂 otherAlly 的範圍。
        const whoOk = w => (w && w.who) === wantWho || (!wantWho && !(w && w.who));  // wantWho未傳(undefined)時只放行無who欄位(含"self")的既有寫法; 傳"ally"/"otherAlly"/"enemy"時只放行明確標記該值的新寫法
        const otherAllyOk = () => holder !== dst;      // who:"otherAlly" 額外要求: 持有者不是本次事件單位自己
        // 批A(11筆高嚴重重建): dmgAbove(可選數值) —— 對稱dealtDamage同名旗標(見其註解), 這裡
        // 是「受到傷害超過X」句型(承天靖世「我軍收到高於最大兵力6%的傷害時」, dmgAbove:600,
        // START_TROOP=10000×6%)的傷害量閾值閘門, dmg為此次onHit事件的實際傷害量。
        const dmgAboveOk = w => w.dmgAbove == null || (dmg != null && dmg > w.dmgAbove);
        for (const t0 of holder.onHitTacs) {
          if (!whoOk(t0.when)) continue;
          if (wantWho === "otherAlly" && !otherAllyOk()) continue;
          // 批127根治(同上onHitTacs/onDealTacs陣列盲點): 這裡是per-event gating(區分attacked
          // 限普攻/damaged任意傷害皆觸發), 舊寫法對on為陣列(虎侯)一樣恆假、從未真正收斂為
          // 「只認普攻」限制, 改用onValues(t0)陣列感知判斷, 對稱sgz.py on_hit_for()同名段落
          // (_ton_list = ...; if "attacked" in _ton_list and "damaged" not in _ton_list and not
          // is_normal: continue, 見7601行)。另補t0.when.normalOnly顯式旗標查核(虎侯資料本身
          // 也帶normalOnly:true, 雙重保險, 對稱sgz.py同段落緊接著的normalOnly查核)。
          {
            const _onVals0 = onValues(t0);
            if (_onVals0.includes("attacked") && !_onVals0.includes("damaged") && !isNormal) continue;
            if (t0.when.normalOnly && !isNormal) continue;
          }
          if (!dmgTypeOk(t0.when.dmgType)) continue;  // 批39 C: 戰法級when.dmgType過濾(如剛勇無前/剛烈不屈「受到兵刃傷害時」限定)
          if (!dmgAboveOk(t0.when)) continue;
          // 批22: when.on 反應式戰法過去完全不檢查 rounds/from/until/parity/every(只認 on 事件本身),
          // 導致「戰鬥首回合獲得急救(受傷時回血)」這類「反應式觸發+回合窗口限定」的複合語意無法
          // 表達(如 長健/青囊書: 首回合內受傷才會回血, 而非全程)。roundOk() 對「無 rounds/from/
          // until/parity/every」的戰法一律回傳 true(見其實作), 故此檢查對絕大多數既有 when.on
          // 戰法(只帶 on, 無回合欄位)是無副作用的 no-op, 只在新資料明確加上回合窗口時才生效。
          // 時序徹底一致化批: 改用holder(反應式戰法持有者)自己ownRound, 取代全局CUR_R。
          if (!roundOk(t0, holder.ownRound)) continue;
          if (holder.hitFlags.has(t0)) continue;             // 同回合每單位每戰法最多觸發1次(防無限鏈), 鍵用t0(戰法原始物件)不受choices合成視圖影響
          // 批C: t.rateLeader —— 主將時採用較高觸發率(對稱既有active型戰法頂層rateLeader分派,
          // 見fight()主迴圈「批52续: t.rateLeader」段; 淵然難測發現此欄位雖已存在於資料但從未
          // 被本反應式onHitFor()讀取, 是「資料寫了但引擎端遺漏對應讀取」的死欄位, 本次補上)。
          let fireRate = t0.rate;
          if (t0.rateLeader != null && alliesOf(holder) && alliesOf(holder)[0] === holder && !holder.leaderStatusRevoked) fireRate = t0.rateLeader;  // 批171: 潛龍陣沒收分支
          // 批52: rateScaleIfGender —— 女性持有者觸發率受 rateScale 屬性縮放(魅惑)
          if (t0.rateScaleIfGender && t0.rateScale) {
            const gmap = { "男": "Male", "女": "Female", Male: "Male", Female: "Female", male: "Male", female: "Female" };
            const want = gmap[t0.rateScaleIfGender] || t0.rateScaleIfGender;
            const got = gmap[(holder.g && holder.g.gender) || ""] || ((holder.g && holder.g.gender) || "");
            if (got === want) fireRate = t0.rate * rateScaleOf(holder, t0.rateScale, t0.rateScaleDiv);
          } else if (t0.rateScale) {
            // 批59: t0.rateScale(無rateScaleIfGender時) —— 過去這個欄位只在搭配rateScaleIfGender
            // (魅惑專屬組合)才會被消費, 未搭配時(如淵然難測「25%→50%機率(受統率影響,自身為
            // 主將時,基礎機率提升至30%→60%)」的單純戰法級t.rateScale)是死欄位, 完全不影響
            // fireRate。此處補上無條件消費分支, 對稱activeFiredFor()既有t.rateScale寫法(見
            // fight()主迴圈「無雙CO批2: t.rateScale」段), 在rateLeader調整後的fireRate基礎上
            // 再乘上屬性縮放倍率(clamp 0..1, 機率語意)。
            fireRate = Math.max(0, Math.min(1, fireRate * rateScaleOf(holder, t0.rateScale, t0.rateScaleDiv)));
          }
          if (rnd() >= fireRate) continue;
          holder.hitFlags.add(t0);
          // 批27 C: choices(擇一分支) —— 過去 onHit() 反應式路徑完全不讀 t0.choices(見
          // engine_limitations.md §8: 魅惑「混亂/計窮/虛弱」三選一只能固定選其中一種, choices
          // 寫入也不會被消費), 主動/指揮/被動的常駐輪詢派發路徑(fight()主迴圈)已支援 choices,
          // 這裡補上同一套邏輯(先 pickChoice 選分支, 再用合成視圖 t 讀 coef/kind/effects/
          // extraHits, t0 保留給 hitFlags 去重/roundOk 等以物件本身為鍵的邏輯, 不受選分支影響)。
          const t = t0.choices ? Object.assign({}, t0, pickChoice(t0.choices)) : t0;
          if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】（${holder === dst ? "受擊觸發" : "友軍/敵軍受擊觸發"}）發動`);
          statFire(holder, t.nameZh);  // 批107: 反應式觸發(on:"attacked"/"damaged")
          if (t.coef) hit(holder, src, t.coef, t.kind, false, onHit, dealtDamage, undefined, undefined, undefined, t.nameZh);
          if (t.extraHits) fireExtraHits(holder, t, src, alliesOf, foesOf, onHit, dealtDamage);  // 批13: 受擊觸發類多段傷害(如剛烈不屈 反擊後群體額外段)
          if (t.effects.length) applyEffects(holder, src, t, alliesOf(holder), foesOf(holder), { reactive: true, dmg, evtTarget: dst });  // 批23: 戰法級when.on本身即反應式, 標記reactive供內部e.when.on效果(若有)一致判定; 批33: 傳入dmg供e.ofDamage使用; 批42: evtTarget=dst(事件單位本身)供who:"eventTarget"精確選標(如傲睨王侯"敵軍目標受普攻時,該目標降3%")
        }
        // 批22: 效果級 e.when.on(急救類反應式治療, 見 onHitEffectTacs 註解) —— 戰法本身無 t.when
        // (其餘效果如武力/統率平加仍在 prep 正常套用, 不受影響), 只有帶 e.when.on 的個別效果在
        // 此處反應式結算。用「合成單效果戰法」(effects:[e])呼叫 applyEffects, 讓 heal 分支的
        // 傷兵池/healBoost/healGiven 邏輯完整適用, 觸發率取 e.rate ?? t.rate ?? 1(效果自身優先,
        // 無則沿用戰法整體 rate)。去重鍵用效果物件本身(而非戰法物件), 因同一戰法可能有多個
        // e.when.on 效果, 需各自獨立節流(防同回合多次觸發同一效果)。
        for (const t of holder.onHitEffectTacs) {
          for (const e of t.effects) {
            // 狀態疊加語意對齊批: 急救(unique具名狀態)去重後被覆蓋的反應式heal效果整個跳過
            // (不擲率也不治療), 見 Unit 建構子 suppressedNamedStatus 建構時裁決註解。跳過
            // 非常便宜的早退檢查, 放在最前面。
            if (holder.suppressedNamedStatus.has(e)) continue;
            if (!e.when || !e.when.on) continue;
            if (!whoOk(e.when)) continue;
            if (wantWho === "otherAlly" && !otherAllyOk()) continue;
            // 批127根治(同上onHitTacs陣列盲點, 效果級版本): onValues(e)取代裸===比對。
            if (onValues(e).includes("attacked") && !onValues(e).includes("damaged") && !isNormal) continue;
            if (e.when.normalOnly && !isNormal) continue;
            if (!dmgTypeOk(e.when.dmgType)) continue;  // 批39 C: 效果級when.dmgType過濾
            if (!dmgAboveOk(e.when)) continue;
            // 批167(禁近似戰役chunk9, 魚鱗陣A1): e.when.subsOnly —— 「副將受到傷害時」限定,
            // 排除事件單位(dst)恰為其所在隊伍主將(index0)的情形, 對稱既有e.when.normalOnly
            // 等布林閘門。搭配e.when.who:"ally"廣播(監聽整隊, 含holder自己), 使兩名副將任一
            // 受傷皆可觸發持有者(不論持有者本人是主將或副將)反應。
            if (e.when.subsOnly) { const _sal = alliesOf(dst); if (!_sal || !_sal.length || _sal[0] === dst) continue; }
            // 皇馬槍定稿: e.requireJiuJi —— 急救授予窗(草船借箭)。僅當 eventTarget
            // (本次受傷單位 dst) 的 jiuJiUntil >= 其 ownRound 時才放行 ofDamage heal;
            // 授予由 k:"jiuJi" 於 active 成功發動時寫入。
            if (e.requireJiuJi) {
              if (!(dst && (dst.jiuJiUntil || 0) >= dst.ownRound)) continue;
            }
            // 批162(禁近似戰役chunk4 A建, 擊其惰歸A1): e.requireWatch —— 對稱requireJiuJi同一
            // 「窗口授予閘門」精神, 但方向是「本次受擊的holder自己身上是否有ACTIVE成功發動時
            // 武裝的pendingElseWatch窗(見k==="armWatch"分支/Unit建構式該欄位docstring)」。無此
            // 武裝窗時整段跳過(取代舊版「不論是否武裝, 受擊超過門檻即恆定治療+減傷」的誤常駐
            // bug)。命中放行的同時標記consumed:true(供resolveArmedWatch()判斷else分支不再
            // 觸發)——刻意不檢查!consumed(僅檢查窗是否存在): 同一擊事件內heal/mitig兩效果依序
            // 走到這裡各自獨立判定, 若改成互斥(第一個吃consumed後第二個就被擋下)會誤傷「同一次
            // 命中應治療+減傷同時生效」的並列子句語意; 窗內若再次受到門檻傷害仍可再次觸發(視為
            // 條件式重新評估, 非one-shot), 直到resolveArmedWatch()於下回合行動前才真正清除窗。
            if (e.requireWatch) {
              if (!holder.pendingElseWatch) continue;
              holder.pendingElseWatch.consumed = true;
            }
            // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
            if (!roundOk({ when: e.when }, holder.ownRound)) continue;
            // 批145(重啟檢查戰役chunk1): e.when.everyN —— 「被攻擊第N次」計數器方向(與
            // t.everyN.on=="attack"自身攻擊方向相反, 見Unit.tickAtkedN()), 確定性計數觸發
            // (未達N次不觸發, 恰好第N次保證觸發, 觸發後歸零重計)。南蠻渠魁「自身受到7次普攻
            // 後進入1回合震懾狀態」資料早已帶此欄位(批126)但engine.js/sgz.py從未真正讀取消費
            // ——過去evRate回退t.rate(該戰法主段49%發動機率, 與本句語意完全無關)使此效果變成
            // 「每次受普攻都有49%機率」觸發, 而非精確「恰好第7次」保證觸發, 是完全誤讀機率
            // 語意來源的真bug(非近似), 本批修復。
            if (e.when.everyN) { if (!holder.tickAtkedN(e, e.when.everyN)) continue; }
            if (holder.hitFlags.has(e)) continue;
            // 禁近似令-批K: e.once(反應式on:damaged/on:dealtDamage/on:activeFired/on:healed
            // 皆共用此效果級迴圈) —— hitFlags只提供「同回合節流」(見holder.hitFlags每回合
            // tick()清空), 無法表達「整場戰鬥內只消耗一次」(誓守無降「自身2回合內受到下一次
            // 謀略傷害時,計窮敵軍主將」的『下一次』=單次消耗, 而非每回合都可能重新觸發)。
            // whenFired(見Unit建構式)是「效果物件去重, 不隨回合重置」的既有欄位(既有when.rounds
            // /e.once等機制早已使用), 借用同一份持久化去重狀態表達reactive路徑的一次性消耗。
            if (e.once && holder.whenFired.has(e)) continue;
            // 批145: e.when.everyN 存在時, evRate 不應回退 t.rate(母戰法主段機率, 語意不同的
            // 另一件事) —— 計數已在上方 tickAtkedN() 精確判定「是否恰好第N次」, 這裡預設視為
            // 保證觸發(evRate=1), 除非效果自己另外明確帶 e.rate(允許「第N次時仍有X%機率」的
            // 複合語意, 為未來擴充預留, 現行南蠻渠魁無此複合需求)。
            let evRate = e.when.everyN ? (e.rate ?? 1) : (e.rate ?? t.rate ?? 1);
            // 批59: e.rateScale —— onHitEffectTacs效果級反應式派發(獨立於applyEffects()通用
            // eRate前置區塊, 呼叫applyEffects時rateChecked:true, 見下方), 過去完全未消費此
            // 欄位。承天靖世「機率(受統帥影響)威懾隨機敵軍」/蕙質蘭心「機率(受智力影響)治療」
            // 首次使用此通道的屬性縮放。
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            // 批166(禁近似戰役chunk8 pass2, 陷陣營A1): e.ifLeaderIsRateScale({names,scale,
            // scaleDiv}) —— 對稱上方k=="heal"分支新增的e.ifLeaderIsScale(magnitude版), 但這裡
            // 縮放的是觸發機率本身(陷陣營「若高順統領,則觸發率...將額外受統率影響」, 基礎40%
            // 觸發率本無scale, 只有高順統領時才條件式疊乘一層command縮放)。
            if (e.ifLeaderIsRateScale && !holder.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
              const ilAl = alliesOf(holder);
              const ilNames = Array.isArray(e.ifLeaderIsRateScale.names) ? e.ifLeaderIsRateScale.names : [e.ifLeaderIsRateScale.names];
              if (ilAl && ilAl[0] && ilAl[0].g && ilNames.includes(ilAl[0].g.name)) {
                evRate = Math.max(0, Math.min(1, evRate * rateScaleOf(holder, e.ifLeaderIsRateScale.scale, e.ifLeaderIsRateScale.scaleDiv)));
              }
            }
            // 批167(禁近似戰役chunk9, 魚鱗陣A2): e.rateScaleFromLeader(陣列) —— 觸發率受
            // 【我軍主將】(非施放者/持有者自身, 對稱既有e.rateScale讀holder自身單一屬性但
            // 這裡改讀alliesOf(holder)[0]的屬性, 不論holder本人是否即為主將)複數屬性複合
            // 縮放, 逐項疊乘(魚鱗陣「受主將武力和統率影響」武+統雙屬複合曲線形狀無實測樣本
            // 佐證乘/加/取高, 疊乘沿用既有雙屬複合慣例如陷陣營ifLeaderIsRateScale單屬precedent
            // 的組合擴充, 曲線殘留_est, 待戰報校準)。
            if (e.rateScaleFromLeader) {
              const flAl = alliesOf(holder);
              if (flAl && flAl[0] && flAl[0].alive) {
                for (const st of e.rateScaleFromLeader) evRate = Math.max(0, Math.min(1, evRate * rateScaleOf(flAl[0], st)));
              }
            }
            if (rnd() >= evRate) continue;
            holder.hitFlags.add(e);
            if (e.once) holder.whenFired.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】急救效果（${holder === dst ? "受擊觸發" : "友軍/敵軍受擊觸發"}）發動`);
            statFire(holder, t.nameZh);  // 批107
            applyEffects(holder, src, { effects: [e], kind: t.kind || "phys", nameZh: t.nameZh }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, dmg, evtTarget: dst });  // 批23 A4: 這裡已擲過 e.rate, 避免 applyEffects 通用閘門重複擲骰; reactive:true 供內部 e.when.on 閘門判定放行; 批33: dmg供e.ofDamage使用; 批42: evtTarget供who:"eventTarget"
          }
        }
        // 批22: 裝備效果級 e.when.on(見 onHitEq 註解) —— 同上, 用合成單效果戰法呼叫 applyEffects
        for (const e of holder.onHitEq) {
          // 狀態疊加語意對齊批: 急救(unique具名狀態)去重, 同 onHitEffectTacs 迴圈註解。
          if (holder.suppressedNamedStatus.has(e)) continue;
          if (!whoOk(e.when)) continue;
          if (wantWho === "otherAlly" && !otherAllyOk()) continue;
          // 批127根治(同上onHitTacs陣列盲點, 裝備效果級版本): onValues(e)取代裸===比對。
          if (onValues(e).includes("attacked") && !onValues(e).includes("damaged") && !isNormal) continue;
          if (e.when.normalOnly && !isNormal) continue;
          if (!dmgTypeOk(e.when.dmgType)) continue;  // 批39 C: 裝備效果級when.dmgType過濾
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk({ when: e.when }, holder.ownRound)) continue;
          if (holder.hitFlags.has(e)) continue;
          let evRate = e.rate ?? 1;
          // 批59: e.rateScale —— 對稱同函式onHitEffectTacs段同款補線, 裝備效果級反應式過去
          // 同樣完全未消費此欄位。
          if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
          if (rnd() >= evRate) continue;
          holder.hitFlags.add(e);
          if (TRACE) lg(`【${holder.side}】${holder.nm}〔特技·${e._eqNm || "?"}〕（${holder === dst ? "受擊觸發" : "友軍/敵軍受擊觸發"}）發動`);
          statFire(holder, e._eqNm || "裝備");  // 批107
          applyEffects(holder, src, { effects: [e], kind: "phys" }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, dmg, evtTarget: dst });  // 批23 A4/reactive: 已擲過 e.rate; 批33: dmg供e.ofDamage使用; 批42: evtTarget供who:"eventTarget"
        }
        // 批22: 兵書效果級 e.when.on(見 onHitBs 註解) —— 同上, 用合成單效果戰法呼叫 applyEffects
        for (const e of holder.onHitBs) {
          // 狀態疊加語意對齊批: 急救(unique具名狀態)去重, 同 onHitEffectTacs 迴圈註解。
          if (holder.suppressedNamedStatus.has(e)) continue;
          if (!whoOk(e.when)) continue;
          if (wantWho === "otherAlly" && !otherAllyOk()) continue;
          if (e.when.on === "attacked" && !isNormal) continue;
          if (!dmgTypeOk(e.when.dmgType)) continue;  // 批39 C: 兵書效果級when.dmgType過濾
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk({ when: e.when }, holder.ownRound)) continue;
          if (holder.hitFlags.has(e)) continue;
          let evRate = e.rate ?? 1;
          // 批59: e.rateScale —— 對稱同函式onHitEffectTacs段同款補線, 兵書效果級反應式過去
          // 同樣完全未消費此欄位。
          if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
          if (rnd() >= evRate) continue;
          holder.hitFlags.add(e);
          if (TRACE) lg(`【${holder.side}】${holder.nm}〔兵書〕（${holder === dst ? "受擊觸發" : "友軍/敵軍受擊觸發"}）發動`);
          statFire(holder, e._bsNm || "兵書");  // 批107
          applyEffects(holder, src, { effects: [e], kind: "phys" }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, dmg, evtTarget: dst });  // 批23 A4/reactive: 已擲過 e.rate; 批33: dmg供e.ofDamage使用; 批42: evtTarget供who:"eventTarget"
        }
      };
      if (!dst.alive) return;
      onHitFor(dst, src, isNormal, dmg, dst, undefined);   // 既有語意: 持有者=事件單位自己(who未指定/"self")
      // 批38 A: 廣播 —— dst(受擊/受傷的那個單位)所在隊伍的隊友(who:"ally"持有者)與敵隊
      // (who:"enemy"持有者)也一併掃描。候選陣列含 dst 自己, 但 whoOk() 只放行明確 who
      // 欄位匹配的條目, 不會與上面的 self 路徑(whoOk 要求 who 欄位為空)重複觸發同一筆。
      for (const holder of alliesOf(dst)) onHitFor(dst, src, isNormal, dmg, holder, "ally");
      for (const holder of alliesOf(dst)) onHitFor(dst, src, isNormal, dmg, holder, "otherAlly");  // 批38 A: who:"otherAlly"(排除dst自己, 見騎虎難下「除自己之外的友軍受到普通攻擊時」)
      for (const holder of foesOf(dst)) onHitFor(dst, src, isNormal, dmg, holder, "enemy");
    };
    const dealtDamage = (src, dst, isNormal, kind, dmg) => {  // 批27 A: 反應式觸發(when.on:"dealtDamage") —— 自己造成傷害(對 dst)後掛到 hit() 事件點, 與 onHit(自己受擊視角)對稱; 批33: dmg(可選, 尾端新增)—— 本次觸發事件的實際傷害量, 供 e.ofDamage 使用; 批38 A: 新增who:"ally"/"enemy"跨單位廣播(對稱onHit, 見 broadcastHolders/dealtDamageFor)
      // 批37 B: stackPer:"attack" —— 「每次普通攻擊後疊加1層」(如奮突「普通攻擊之後...最多
      // 疊加3次」)。過去只有 "round"(逐回合)/"cast"(每次發動)兩種遞增模式, 普攻疊層只能用
      // round 近似(繳械/震懾回合無普攻仍會錯誤地繼續疊層)。掛在 dealtDamage 事件點(普攻確實
      // 命中造成傷害後), 置於 onDealTacs 早退判斷之前(有 stackPer:"attack" 疊層的單位未必
      // 同時有 when.on:"dealtDamage" 反應式戰法, 不能被該早退擋掉)。此段是src自身狀態變化,
      // 與who廣播無關, 維持只對src本身執行, 不隨廣播迴圈重複執行。
      if (isNormal && src.alive && src.stack && src.stack.stackPer === "attack") src.stack.n = Math.min(src.stack.max, src.stack.n + 1);
      // 批86: stackPer:"dealtDamage" —— 「每次造成XX傷害後+1層」, 不限普攻(涵蓋普攻/兵刃戰法/
      // 突擊等任何造成傷害的手段, 對比上面"attack"模式硬性要求isNormal), 改依e.dmgType(kind
      // ===stack.dmgType)精確限定觸發的傷害類型(長驅直入「每次造成兵刃傷害後...」——原文主語
      // 是「造成兵刃傷害」而非「普通攻擊」, 過去漏建stackPer落回預設"round"逐回合白嫖ramp,
      // 現改認dealtDamage事件本身+dmgType過濾, 取代round近似)。driver閘門(見k==="stack"新增
      // driver欄位docstring)——src必須就是這份共享stack物件的真正持有者(caster)本人, 疊層
      // 才推進; who:"ally"廣播下其餘共享此物件的隊友造成傷害不應重複驅動(收益共享≠驅動共享)。
      // 與"attack"分支各自獨立if(非else if): 兩者是互斥的stackPer字串值, 不會有單一stack物件
      // 同時滿足兩個條件而重複遞增。
      if (src.alive && src.stack && src.stack.stackPer === "dealtDamage" && src === src.stack.driver
          && (!src.stack.dmgType || src.stack.dmgType === kind)) {
        src.stack.n = Math.min(src.stack.max, src.stack.n + 1);
      }
      const dealtDamageFor = (src, dst, isNormal, kind, dmg, holder, wantWho) => {  // holder: 效果持有者(可能不同於src本身); wantWho: 同onHitFor慣例
        // 批G: 早退判斷補上onDealEq(裝備效果級dealtDamage), 否則只帶裝備級dealtDamage反應式
        // (無戰法級onDealTacs/onDealEffectTacs)的持有者會在此處被提前擋掉, 永遠進不到下方
        // onDealEq迴圈(衝陣「首回合首次造成傷害時」若無其他戰法級dealtDamage反應式戰法陪同,
        // 會被此早退邏輯完全跳過)。
        // 兵書批E0: 早退含 onDealBs
        if (!holder.alive || (!holder.onDealTacs.length && !holder.onDealEffectTacs.length && !holder.onDealEq.length && !(holder.onDealBs && holder.onDealBs.length))) return;
        if (holder.fakeReportDur) return;             // 批16: 偽報 —— 抑制反應式觸發(被動/指揮戰法失效), 與 onHit 同慣例
        const whoOk = w => (w && w.who) === wantWho || (!wantWho && !(w && w.who));
        const dmgTypeOk = dt => !dt || dt === kind;   // dmgType 過濾: 未指定視為兵刃/謀略皆可觸發(向後相容)
        // 批A(11筆高嚴重重建): dmgAbove(可選數值) —— 「造成大於X的傷害時」句型(密計誅逆「當我軍
        // 主將造成大於300的傷害時」)的傷害量閾值閘門, 對稱既有dmgType(傷害種類過濾)。dmg為
        // undefined時(理論上dealtDamage事件必傳, 保守起見仍防呆)視為不通過(嚴格>比較, 0/undefined
        // 皆不算超過任何正數門檻)。戰法級/效果級皆支援(下方兩處呼叫點)。
        const dmgAboveOk = w => w.dmgAbove == null || (dmg != null && dmg > w.dmgAbove);
        // casterIsLeader(見activeFiredFor同名旗標註解) —— dealtDamage事件的「觸發者」是src
        // (造成本次傷害的那個單位), 與holder(廣播後的持有者, 可能是隊友)分開; 密計誅逆「我軍
        // 主將造成傷害」要求src本身是其隊伍主將, 而非holder是主將。
        const casterIsLeaderOk = w => !w.casterIsLeader || (alliesOf(src)[0] === src);
        for (const t0 of holder.onDealTacs) {           // 戰法級: 整個戰法都是「造成傷害時」反應式(如白衣渡江拆成兩個獨立戰法段時可用此形式)
          if (!whoOk(t0.when)) continue;
          if (!dmgTypeOk(t0.when.dmgType)) continue;
          if (!dmgAboveOk(t0.when)) continue;
          if (!casterIsLeaderOk(t0.when)) continue;
          if (t0.when.normalOnly && !isNormal) continue; // 批37 B: when.normalOnly —— 限「普通攻擊」造成的傷害才觸發(如奮突「普通攻擊之後」; dmgType:"phys" 無法區分普攻與兵刃戰法傷害, 需獨立旗標)
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk(t0, holder.ownRound)) continue;
          if (holder.hitFlags.has(t0)) continue;        // 同回合每單位每戰法最多觸發1次(防無限鏈), 與 onHit 共用同一 hitFlags(不同方向的觸發各自用不同t/e鍵, 不會互相誤判); 鍵用t0(原始戰法物件), 不受choices合成視圖影響
          // 批59: t.rateLeader/t.rateScale —— 對稱onHitTacs既有寫法(該處已支援, 見onHitFor()),
          // 過去onDealTacs(戰法級dealtDamage反應式)完全不讀這兩個欄位(lint_tactics.py
          // PER_SHAPE_TOP_FIELDS["reactive:dealtDamage"]註解明確標記此缺口「若未來新增必須
          // 同步在此登記+補dealtDamageFor()讀取」), 全庫目前無戰法使用(坐斷東南/監統震軍皆
          // 未設rateLeader/rateScale), 純粹補齊通道完整性, 對既有資料零回歸。
          let dealRate = t0.rate;
          if (t0.rateLeader != null && alliesOf(holder) && alliesOf(holder)[0] === holder && !holder.leaderStatusRevoked) dealRate = t0.rateLeader;  // 批171: 潛龍陣沒收分支
          if (t0.rateScale) dealRate = Math.max(0, Math.min(1, dealRate * rateScaleOf(holder, t0.rateScale, t0.rateScaleDiv)));
          if (rnd() >= dealRate) continue;
          holder.hitFlags.add(t0);
          // 批144(坐斷東南重建發現的系統性引擎缺口): choices(擇一分支) —— 過去 dealtDamageFor()
          // 完全不讀 t0.choices(對稱onHitFor()批27 C已支援的pickChoice解析, 唯獨dealtDamage方向
          // 這條戰法級通道被漏掉), 使坐斷東南「普攻後隨機獲得連擊/洞察/先攻/必中/破陣其中一種」
          // 的5-way choices從未真正被消費(過去這裡的t恆等於t0, t.effects讀到的是頂層effects,
          // choices整段死欄位, 見坐斷東南_note批144詳細發現)。這裡補上同一套解析, 並用
          // pickChoicePreferUnheld取代裸pickChoice——坐斷東南本文「優先獲得不同的狀態」需要
          // 「已持有的狀態從候選池剔除後再骰」語意(見其定義docstring)。全庫僅坐斷東南choices
          // 分支帶e.statusKey, 對其餘既有dealtDamage+choices戰法(目前無, 見R32 lint)/其餘
          // choices戰法(魅惑/桃園結義等, 走onHit/main dispatch, 皆無statusKey)零行為差異
          // (pickChoicePreferUnheld在無statusKey時完全等同pickChoice)。
          const t = t0.choices ? Object.assign({}, t0, pickChoicePreferUnheld(holder, t0.choices)) : t0;
          if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】（${holder === src ? "造成傷害觸發" : "友軍/敵軍造成傷害觸發"}）發動`);
          statFire(holder, t.nameZh);  // 批107
          // 批32 B: targetSel(依準則選標) —— 過去 dealtDamage 的 coef 傷害段固定命中 dst(觸發
          // 本次事件的同一目標), 沒有讀取 t.targetSel 這條路徑, 導致原文「對負傷最高之敵造成
          // 謀略傷害」(選標準則與觸發目標無關, 如監統震軍)只能被迫近似或完全不建模。比照主動
          // 戰法主迴圈既有的 targetSel 判斷式, 若戰法帶 targetSel 則改用準則選標, 找不到符合
          // 準則的目標時不出手(而非退回 dst, 避免誤傷/誤選)。
          if (t.targetSel) {
            const dv = pickByCriterion(foesOf(holder), t.targetSel);
            // 批163(禁近似戰役chunk5 pass2, 監統震軍A3新原語): t.elseHeal(選填, {coef,targetSel})
            // ——「若敵軍中無人處於弱體狀態，則改為治療我軍已損兵力最多的單體」。只在
            // t.targetSel==="mostDebuffs"且選出的目標弱體數量為0(=敵軍全體皆無弱體, 而非
            // 「找不到任何存活敵人」那種dv本身為null的情形——那種情形兩分支皆不出手)才切換到
            // 治療分支; 命中即互斥(不會同時打謀傷又治療, 對稱原文「則改為」的替代語意, 非疊加)。
            if (t.elseHeal && t.targetSel === "mostDebuffs" && dv && countWeakStates(dv) === 0) {
              applyEffects(holder, null, { effects: [{ k: "heal", who: "ally", coef: t.elseHeal.coef ?? t.coef, targetSel: t.elseHeal.targetSel || "mostDamaged", scale: t.elseHeal.scale, scaleDiv: t.elseHeal.scaleDiv }], kind: t.kind || "intel", nameZh: t.nameZh }, alliesOf(holder), foesOf(holder), { reactive: true });
            } else if (dv) hit(holder, dv, t.coef, t.kind, false, onHit, dealtDamage, undefined, undefined, undefined, t.nameZh);
          } else if (t.coef) hit(holder, holder === src ? dst : (foesOf(holder)[0] || dst), t.coef, t.kind, false, onHit, dealtDamage, undefined, undefined, undefined, t.nameZh);  // 廣播情形(holder!==src)下, 觸發事件的原始dst未必是holder的敵人(可能同隊), 退回holder自己的固定敵方位0近似選標(見同批B節遷移逐筆核對是否需要targetSel精確指定)
          if (t.extraHits) fireExtraHits(holder, t, holder === src ? dst : null, alliesOf, foesOf, onHit, dealtDamage);
          if (t.effects.length) applyEffects(holder, holder === src ? dst : null, t, alliesOf(holder), foesOf(holder), { reactive: true, dmg });  // 批33: 傳入dmg供e.ofDamage使用
        }
        // 效果級: 戰法本身有其他常駐效果, 只有部分效果段是「造成傷害時」反應式(如白衣渡江本身
        // 是常駐 command, disarm/silence 兩效果各自綁不同 dmgType, 與 onHitEffectTacs 同慣例)
        for (const t of holder.onDealEffectTacs) {
          for (const e of t.effects) {
            if (!e.when || e.when.on !== "dealtDamage") continue;
            if (!whoOk(e.when)) continue;
            if (!dmgTypeOk(e.when.dmgType)) continue;
            if (!dmgAboveOk(e.when)) continue;
            if (!casterIsLeaderOk(e.when)) continue;
            if (e.when.normalOnly && !isNormal) continue; // 批37 B: when.normalOnly(效果級) —— 同上, 限普攻傷害觸發
            // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
            if (!roundOk({ when: e.when }, holder.ownRound)) continue;
            // 批52e: everyHit/maxStack —— 每次造成傷害可同回合多次(文武雙全); 預設每效果每回合1次
            const multi = !!(e.everyHit || e.maxStack);
            if (!multi && holder.hitFlags.has(e)) continue;
            if (e.once && holder.whenFired.has(e)) continue;  // 禁近似令-批K: 見onHitFor同款e.once註解
            // 批52f: 預設不要求 dmg>0(抵禦/虛弱歸零仍算); 僅 e.requireDmg===true 才過濾
            if ((e.requireDmg != null ? e.requireDmg : false) && !(dmg > 0)) continue;
            let evRate = e.rate ?? t.rate ?? 1;
            // 批160(禁近似戰役chunk2 A建): e.rateIfLeaderIs({names,rate}) —— 對稱既有頂層
            // t0.rateIfLeaderIs(批145, 只作用在command/passive/active「每回合固定擲骰」old
            // dispatch的baseRate), 這裡是效果級dealtDamage反應式派發專屬——大戟士「進行普通
            // 攻擊時35%機率追傷;若張郃統領,則發動機率提高為40%」拆成真普攻掛鉤(when.on:
            // dealtDamage+normalOnly)後, 原本掛在頂層的rateIfLeaderIs需要在這條反應式評率
            // 路徑也能生效, 否則「張郃統領40%」會隨EV折算路徑一起被拆除而失傳。用holder自己
            // 的隊伍(alliesOf(holder))判斷主將身份(而非src, 對稱本函式其餘holder自身身份判斷
            // 慣例, 如ifLeaderIs/ifLeader), 覆寫後仍可再被下方e.rateScale等比例縮放。
            if (e.rateIfLeaderIs && !holder.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
              const ril = e.rateIfLeaderIs;
              const rilNames = Array.isArray(ril.names) ? ril.names : [ril.names];
              const ldr160 = alliesOf(holder)[0];
              if (ldr160 && ldr160.g && rilNames.includes(ldr160.g.name)) evRate = ril.rate;
            }
            // 批59: e.rateScale —— onDealEffectTacs效果級反應式派發過去完全未消費此欄位,
            // 對稱onHitEffectTacs同款補線(見其註解)。藏器待時「機率(受武力影響)附帶破陣」
            // 首次使用此通道的屬性縮放。
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            if (rnd() >= evRate) continue;
            if (!multi) holder.hitFlags.add(e);
            if (e.once) holder.whenFired.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】效果（${holder === src ? "造成傷害觸發" : "友軍/敵軍造成傷害觸發"}）發動`);
            statFire(holder, t.nameZh);  // 批107
            // 批167(禁近似戰役chunk9, 鴟苕鳳姿A3): 補opt.evtTarget(holder===src時=dst, 本次
            // 造成傷害的那個目標)——過去onDealEffectTacs效果級派發從未傳此參數, 使
            // who:"eventTarget"(對稱onHitEffectTacs早已支援的既有精確選標, 見evtTarget:dst
            // 慣例)在dealtDamage方向完全落空回傳[](who==="eventTarget"消費端見applyEffects
            // dests解析), 純加法補線, 未使用此who值的既有全部onDealEffectTacs效果零回歸。
            applyEffects(holder, holder === src ? dst : null, { effects: [e], kind: t.kind || "phys", nameZh: t.nameZh }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, dmg, evtTarget: holder === src ? dst : null });  // 已擲過 e.rate, 避免重複擲骰; reactive 供 e.when.on 閘門放行; 批33: dmg供e.ofDamage使用
          }
        }
        // 批G: 裝備效果級 e.when.on==="dealtDamage"(見 onDealEq 註解) —— 同上, 用合成單效果戰法
        // 呼叫applyEffects, 對稱onHitEq(受擊方向)的既有裝備級消費端。
        for (const e of holder.onDealEq) {
          const ew = e.when;
          if (!whoOk(ew)) continue;
          if (!dmgTypeOk(ew.dmgType)) continue;
          if (!dmgAboveOk(ew)) continue;
          if (!casterIsLeaderOk(ew)) continue;
          if (ew.normalOnly && !isNormal) continue;
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk({ when: ew }, holder.ownRound)) continue;
          if (holder.hitFlags.has(e)) continue;
          let evRate = e.rate ?? 1;
          // 批59: e.rateScale —— 對稱同函式onDealEffectTacs段同款補線, 裝備效果級dealtDamage
          // 反應式過去同樣完全未消費此欄位。
          if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
          if (rnd() >= evRate) continue;
          holder.hitFlags.add(e);
          statFire(holder, e._eqNm || "裝備");  // 批107
          // 批G: e.coef(可選)—— 對稱onDealTacs的t.coef直傷派發, 讓裝備效果級dealtDamage也能
          // 表達「附加一次額外傷害」(而非只能是amp/mitig/heal等buff類effects), 衝陣「首次造成
          // 傷害時附加一次額外兵刃傷害」需要此直接傷害輸出, 沿用觸發本次事件的同一目標dst。
          if (e.coef && holder === src && dst && dst.alive) hit(holder, dst, e.coef, e.kind || "phys", false, onHit, dealtDamage, undefined, undefined, undefined, e._eqNm || "裝備");
          applyEffects(holder, holder === src ? dst : null, { effects: [e], kind: "phys" }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, dmg });
        }
        // 兵書批E0: onDealBs —— 造成傷害後（勝而益強等）
        if (holder.onDealBs && holder.onDealBs.length) {
          for (const e of holder.onDealBs) {
            const ew = e.when || {};
            if (!whoOk(ew)) continue;
            if (ew.normalOnly && !isNormal) continue;
            if (!dmgTypeOk(ew.dmgType)) continue;
            if (!roundOk({ when: ew }, holder.ownRound)) continue;
            if (holder.hitFlags.has(e)) continue;
            let evRate = e.rate ?? 1;
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            if (rnd() >= evRate) continue;
            holder.hitFlags.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm}〔兵書·${e._bsNm || "兵書"}〕（造成傷害觸發）`);
            applyEffects(holder, holder === src ? dst : null, { effects: [e], kind: "phys" }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, dmg });
          }
        }
      };
      if (!src.alive) return;
      dealtDamageFor(src, dst, isNormal, kind, dmg, src, undefined);  // 既有語意: 持有者=事件單位自己(who未指定/"self")
      // 批38 A: 廣播 —— src(本次造成傷害的那個單位)所在隊伍的隊友(who:"ally"持有者)與敵隊
      // (who:"enemy"持有者)也一併掃描。
      for (const holder of alliesOf(src)) dealtDamageFor(src, dst, isNormal, kind, dmg, holder, "ally");
      for (const holder of foesOf(src)) dealtDamageFor(src, dst, isNormal, kind, dmg, holder, "enemy");
    };
    const activeFired = (u) => {  // 批31 A: 反應式觸發(when.on:"activeFired") —— 自己成功發動主動/突擊戰法時掛到 fight() 主迴圈事件點, 與 dealtDamage(自己造成傷害視角)/onHit(自己受擊視角)對稱; 只認「自身」戰法成功fire這件事本身, 不要求造成傷害; 批38 A: 新增who:"ally"/"enemy"跨單位廣播(見 broadcastHolders/activeFiredFor) —— 解決十二奇策「我軍全體下次發動主動戰法後」/經天緯地「我軍全體發動主動/突擊戰法時」(who:"ally")、神機妙算/舌戰群儒「敵軍發動主動戰法時」(who:"enemy")這一族全庫最大殘餘原語缺口(見engine_limitations.md 21/27節)
      const activeFiredFor = (u, holder, wantWho) => {  // holder: 效果持有者(可能不同於u=實際發動主動戰法的單位); wantWho: 同onHitFor慣例
        if (!holder.alive || (!holder.activeFiredTacs.length && !holder.activeFiredEffectTacs.length && !holder.activeFiredBs.length)) return;
        if (holder.fakeReportDur) return;             // 批16: 偽報 —— 抑制反應式觸發(被動/指揮戰法失效), 與 onHit/dealtDamage 同慣例
        const whoOk = w => (w && w.who) === wantWho || (!wantWho && !(w && w.who));
        // 批A(11筆高嚴重重建): casterIsLeader —— 「(我軍)主將發動主動/突擊戰法時」這類措辭
        // (十勝十敗)要求觸發事件的u(實際發動者)本身必須是其隊伍主將(index 0), 而非「持有者
        // holder是主將」(who:"ally"廣播的holder未必等於u——十勝十敗常由非主將的副將攜帶,
        // 持有者篩選現有ifLeader/ifLeaderIs管的是holder自身的身份, 不是「這次事件是誰觸發的」)。
        // 用u所在隊伍(alliesOf(u))的index0比對u本身, 與holder是否為主將無關。
        const casterIsLeaderOk = w => !w || !w.casterIsLeader || (alliesOf(u)[0] === u);
        // 無雙CO批2新原語: casterIsCostMax —— 對稱上方casterIsLeader(批A), 但比對準則從
        // 「u是否為隊伍主將(index 0)」換成「u是否為隊伍cost值最高的武將(targetSel:"maxCost",
        // 見TARGETSEL_KEY, 同值時位置靠前者勝出)」。純潔之花(CO小喬)「我軍cost值最高的武將
        // ...發動主動戰法或突擊戰法時」需要的觸發者身份判定, 與casterIsLeader同層級(判斷
        // 「這次事件是誰觸發的」, 非holder自己的身份)、同呼叫慣例(用pickByCriterion(alliesOf(u),
        // "maxCost")找出u所在隊伍當下真正的cost冠軍, 與u本身做嚴格物件相等比較)。
        const casterIsCostMaxOk = w => !w || !w.casterIsCostMax || (u === pickByCriterion(alliesOf(u), "maxCost"));
        for (const t of holder.activeFiredTacs) {      // 戰法級: 整個戰法都是「(自身/我軍/敵軍)成功發動主動戰法時」反應式(如士爭先赴/十二奇策/神機妙算)
          if (!whoOk(t.when)) continue;
          if (!casterIsLeaderOk(t.when)) continue;
          if (!casterIsCostMaxOk(t.when)) continue;
          // 批166(禁近似戰役chunk8 pass2, 陷陣突襲A1): t.chargeOnly —— 「自身成功發動突擊
          // 戰法後」精確限定僅突擊(非任意主動)才觸發本戰法。u._lastFireKind(fight()主迴圈
          // active分支/runChargeWithRecast各自標記, 見其呼叫點)記錄本次firer(u, 實際發動
          // 主動/突擊的那個單位, 不論holder是否為u本人)這次走的是active還是charge路徑。
          // 未帶t.chargeOnly的既有全部activeFiredTacs資料零回歸。
          if (t.chargeOnly && u._lastFireKind !== "charge") continue;
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk(t, holder.ownRound)) continue;
          // 批123(user 經天緯地全文 2026-07-27): 「當我軍全體發動主動/突擊戰法時…有機率對敵
          // 單體謀略攻擊」= **每次**友軍成功發動皆獨立擲骰。舊 hitFlags 把跨單位監聽
          // (who:ally/enemy)鎖成 holder 整個 own_round 窗格最多 1 次, 多主動隊(富貴騎)輸出
          // 腰斬。修法: wantWho 為 ally/enemy 時改「每事件可 proc」(perEvent); 自身監聽
          // (wantWho 未指定/self)仍用 hitFlags 每窗格 1 次防無限鏈(經天只 hit 不發 active,
          // 本隊無鏈; 自觸發族維持舊節流)。對稱 sgz.py active_fired_for。
          const perEvent = (wantWho === "ally" || wantWho === "enemy");
          if (!perEvent && holder.hitFlags.has(t)) continue;        // 自身監聽: 同窗格每戰法最多1次
          // 批123精修(user 經天緯地定稿本文): 「若由自身觸發，則**額外**有50%機率…攻心」——
          // 攻心是自身觸發時的**獨立額外判定**, 不吃主段 70% 謀傷骰(舊: t.rate 失敗則整包
          // continue, 攻心被主骰綁死, 與「額外」不符)。順序: ① firer===holder 時先套
          // e.when.who:"self" 效果(各效果自帶 e.rate); ② 再擲 t.rate 決定主謀傷/extraHits/
          // 其餘非 self 效果。友軍觸發: ①跳過, 只走 ②。
          if (t.effects && t.effects.length && holder === u) {
            const selfExtra = t.effects.filter(e => e.when && e.when.on === "activeFired" && e.when.who === "self");
            if (selfExtra.length) {
              applyEffects(holder, null, Object.assign({}, t, { effects: selfExtra }), alliesOf(holder), foesOf(holder), { reactive: true, evtTarget: u });
            }
          }
          // 無雙CO批2: t.rateScale(對稱頂層fire-dispatch既有t.rateScale, 見fight()主迴圈)——
          // 這裡是活躍反應式(activeFiredTacs)整戰法級的t.rate, 過去無屬性縮放支援, 現補上
          // 使「戰法級」與「效果級」(e.rateScale, 見下方兩處)的rateScale語意一致(同名欄位
          // 在不同層級皆生效, 不因掛在戰法或效果而異)。
          const tFireRate = t.rateScale ? Math.max(0, Math.min(1, t.rate * rateScaleOf(holder, t.rateScale, t.rateScaleDiv))) : t.rate;
          if (rnd() >= tFireRate) continue;
          if (!perEvent) holder.hitFlags.add(t);
          if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】（${holder === u ? "自身發動主動戰法觸發" : "友軍/敵軍發動主動戰法觸發"}）發動`);
          statFire(holder, t.nameZh);  // 批107
          // 批164(禁近似戰役chunk6 pass2, 神機妙算A1): t.cancelActiveCast —— 「令其發動失敗」
          // 精確取代舊silence(1回合)事後近似。標記u._castCancelled=true, 供fight()主迴圈
          // t0.type==="active"呼叫activeFired(u)後、真正呼叫fireTacticExec()執行coef/
          // effects/extraHits之前讀取(見該呼叫點), 讀到則整段跳過(u本次主動戰法視為未能
          // 結算任何傷害/效果)。cd/stack計數已在activeFired(u)呼叫前定案, 不因後來被攔截而
          // 撤銷——「發動失敗」語意上是「這一手嘗試被打斷」, 非「這一手從未存在過」, 與
          // 原文「令其發動失敗」(失敗的是這一手的效果落地, 非追溯抹除已耗費的冷卻/次數)
          // 一致, 維持既有cd/stack慣例不回滾。
          if (t.cancelActiveCast) u._castCancelled = true;
          let mainHitTgt = null;
          if (t.coef) {
            const cnt = t.nMax ? (t.n + Math.floor(rnd() * (t.nMax - t.n + 1))) : t.n;
            const vs = pickTargets(foesOf(holder), cnt);
            // 批I(禁近似令-scale/比較族): t.scaleCompare —— 本段傷害係數依「施放者vs本次命中
            // 目標」同一屬性的差值額外縮放(神機妙算「並基於雙方智力差額外提高」), 對稱效果級
            // e.scale但讀取雙方差值而非施放者單一固定值, 見scaleCompareOf()。逐目標各自計算,
            // 無此欄位則行為完全不變(向後相容)。
            // 英雄命世: kindByStat 主段 + forcePierce 透傳
            const afKind = t.kindByStat === "maxForceIntel" ? (holder.eff("force") >= holder.eff("intel") ? "phys" : "intel") : t.kind;
            // 批74(神機妙算dead-path修復): t.coefLeader —— 反應式派發路徑的「主將時基礎傷害率
            // 替換值」。coefLeader(批K新增)過去僅接線於fight()主迴圈_fireTacticExec的一般派發
            // 路徑(coefEff計算, 見其註解), 神機妙算自批38改type:passive+when.on:"activeFired"
            // 後走本路徑, 補coefLeader欄位也不會被讀取——批73帳本複核證實其「主將時128%=基礎
            // 100%+28%」設計意圖自批52起以extraHits[0](who:"sameTarget"+n:2恆無mainHitTgt)死碼
            // 形式存在, 從未生效。本批依本文「傷害率100%...自身為主將時, 基礎傷害率提升至128%」
            // 改用coef:1.0+coefLeader:1.28整段替換式表達(對稱coefEff同名欄位語意), 主將判準=
            // holder(效果持有者, 本段傷害的實際施放者)是其隊伍index0, 與效果級ifLeader同慣例。
            // 無coefLeader欄位時afCoef原樣=t.coef, 對既有全部activeFired反應式戰法零回歸。
            // 對稱sgz.py active_fired_for()同名新增。
            // 謀略「傷害率受智力影響」= kind:intel 走 atk−def 公式(專案定則), 非再×SCALE。
            const afAl = alliesOf(holder);
            const afCoef = (t.coefLeader != null && afAl && afAl[0] === holder) ? t.coefLeader : t.coef;
            for (const v of vs) {
              const c = t.scaleCompare ? afCoef * scaleCompareOf(holder, v, t.scaleCompare) : afCoef;
              hit(holder, v, c, afKind, false, onHit, dealtDamage, true, undefined, !!t.forcePierce, t.nameZh, !!t.native);  // 批31 A: 本段傷害本身即「主動戰法發動觸發的反應式傷害」, isActive=true供同戰法/其他戰法的e.activeOnly amp判定; 批159: isNative透傳(功不唐捐 nativeOnly)
            }
            if (vs.length === 1) mainHitTgt = vs[0];
          }
          if (t.extraHits) fireExtraHits(holder, t, mainHitTgt, alliesOf, foesOf, onHit, dealtDamage);
          // 無雙CO批3: evtTarget:u。主骰成功後的非 self 效果(self 已在上方獨立套過, 不重套)
          if (t.effects && t.effects.length) {
            const mainFx = t.effects.filter(e => !(e.when && e.when.on === "activeFired" && e.when.who === "self"));
            if (mainFx.length) applyEffects(holder, mainHitTgt, Object.assign({}, t, { effects: mainFx }), alliesOf(holder), foesOf(holder), { reactive: true, evtTarget: u });
          }
        }
        // 效果級: 戰法本身有其他常駐效果, 只有部分效果段是「(自身/我軍/敵軍)成功發動主動戰法時」反應式
        // 批123: perEvent 同戰法級(who:ally/enemy 每事件可 proc; self 仍 hitFlags 節流)
        const perEventFx = (wantWho === "ally" || wantWho === "enemy");
        for (const t of holder.activeFiredEffectTacs) {
          for (const e of t.effects) {
            if (!e.when || e.when.on !== "activeFired") continue;
            if (!whoOk(e.when)) continue;
            if (!casterIsLeaderOk(e.when)) continue;
            if (!casterIsCostMaxOk(e.when)) continue;
            // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
            if (!roundOk({ when: e.when }, holder.ownRound)) continue;
            if (!perEventFx && holder.hitFlags.has(e)) continue;
            let evRate = e.rate ?? t.rate ?? 1;
            // 無雙CO批2: e.rateScale —— 此反應式派發點(activeFiredEffectTacs)是獨立於
            // applyEffects()通用eRate前置區塊的另一條rate判定路徑(見函式docstring「已擲過
            // e.rate, 避免重複擲骰」, 呼叫applyEffects時rateChecked:true), 故上方通用eRate
            // 區塊新增的e.rateScale支援不會自動涵蓋這裡, 需在此另補一份同款判斷(對稱寫法,
            // 見上方applyEffects()的eRate計算段落)。純潔之花(CO小喬)「小喬有60%機率(受武力
            // 影響)對...造成兵刃傷害」首次使用。
            if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));
            if (rnd() >= evRate) continue;
            if (!perEventFx) holder.hitFlags.add(e);
            if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】效果（${holder === u ? "自身發動主動戰法觸發" : "友軍/敵軍發動主動戰法觸發"}）發動`);
            statFire(holder, t.nameZh);  // 批107
            // 無雙CO批3: evtTarget:u(對稱上方戰法級路徑新增同款, 見其註解) —— 受禪稱帝
            // (CO曹丕)「友軍成功發動主動戰法後...」首次需要精確鎖定「哪一位友軍」的驅動來源。
            applyEffects(holder, null, { effects: [e], kind: t.kind || "phys", nameZh: t.nameZh }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, evtTarget: u });  // 已擲過 e.rate, 避免重複擲骰; reactive 供 e.when.on 閘門放行
          }
        }
        // 禁近似令-批K: 兵書效果級 e.when.on==="activeFired"(見 activeFiredBs 註解) —— 同上,
        // 用合成單效果戰法呼叫 applyEffects, 對稱 onHitBs(受擊方向)的既有兵書級消費端。
        // 批123: perEvent 同戰法級(大謀不謀等「每次主動」兵書應每事件可 proc)
        for (const e of holder.activeFiredBs) {
          if (!whoOk(e.when)) continue;
          if (!casterIsLeaderOk(e.when)) continue;
          if (!casterIsCostMaxOk(e.when)) continue;
          // 時序徹底一致化批: 改用holder自己ownRound, 取代全局CUR_R。
          if (!roundOk({ when: e.when }, holder.ownRound)) continue;
          if (!perEventFx && holder.hitFlags.has(e)) continue;
          let evRate = e.rate ?? 1;
          if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(holder, e) : rateScaleOf(holder, e.rateScale, e.rateScaleDiv))));  // 無雙CO批2: 同上兩處e.rateScale(對稱寫法)
          if (rnd() >= evRate) continue;
          if (!perEventFx) holder.hitFlags.add(e);
          if (TRACE) lg(`【${holder.side}】${holder.nm}〔兵書〕（${holder === u ? "自身發動主動戰法觸發" : "友軍/敵軍發動主動戰法觸發"}）發動`);
          statFire(holder, e._bsNm || "兵書");  // 批107
          // 無雙CO批3: evtTarget:u(對稱上方兩處新增同款)。
          applyEffects(holder, null, { effects: [e], kind: "phys" }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, evtTarget: u });
        }
      };
      if (!u.alive) return;
      activeFiredFor(u, u, undefined);                 // 既有語意: 持有者=事件單位自己(who未指定/"self")
      // 批38 A: 廣播 —— u(本次成功發動主動/突擊戰法的單位)所在隊伍的隊友(who:"ally"持有者)
      // 與敵隊(who:"enemy"持有者)也一併掃描。
      for (const holder of alliesOf(u)) activeFiredFor(u, holder, "ally");
      for (const holder of foesOf(u)) activeFiredFor(u, holder, "enemy");
    };
    // 批58新原語: prepStart —— 反應式觸發(when.on:"prepStart") —— 單位開始準備(進入prep)其
    // 自帶(native)準備戰法時掛到 fight() 主迴圈既有「t0.prep && u.ownRound===1」prep gating
    // 判斷點(見其呼叫端), 與 activeFired(自己成功發動視角, 掛在fire===true判定通過後)對稱但
    // 事件語意不同——這裡「進入準備」的定義本身就是「這一輪不會真的發動」, 不要求傷害/效果
    // 結算成功。只建效果級(prepStartEffectTacs), 不建戰法級/兵書級, 見該陣列定義處註解。
    const prepStart = (u) => {
      const prepStartFor = (u, holder, wantWho) => {
        if (!holder.alive || !holder.prepStartEffectTacs.length) return;
        if (holder.fakeReportDur) return;              // 批16: 偽報 —— 抑制反應式觸發, 同 onHit/dealtDamage/activeFired 慣例
        const whoOk = w => (w && w.who) === wantWho || (!wantWho && !(w && w.who));
        const casterIsLeaderOk = w => !w || !w.casterIsLeader || (alliesOf(u)[0] === u);
        const casterIsCostMaxOk = w => !w || !w.casterIsCostMax || (u === pickByCriterion(alliesOf(u), "maxCost"));
        for (const t of holder.prepStartEffectTacs) {
          // 批58: 同一戰法內, 凡when.on==="prepStart"(且who/casterIsLeader/casterIsCostMax皆
          // 吻合本次wantWho)者視為一組, 共用同一次擲骰判定(見prepStartEffectTacs定義處註解
          // ——千里走單騎「獲得洞察並提高武力」+反擊三效果須同時生效, 而非各自獨立重擲近似
          // 同一次觸發)。只讀「組內第一個」效果(lead)的rate/rateScale代表整組的判定機率,
          // 其餘效果不應重複填寫rate(見千里走單騎_note資料撰寫慣例)。dedup鍵用lead(效果物件
          // 本身, 對稱既有effectTacs「鍵用e非t」慣例, 避免同一戰法內若同時混有其他事件類型的
          // 效果段時彼此hitFlags誤判)。
          const group = t.effects.filter(e => e.when && e.when.on === "prepStart" && whoOk(e.when) && casterIsLeaderOk(e.when) && casterIsCostMaxOk(e.when));
          if (!group.length) continue;
          const lead = group[0];
          if (!roundOk({ when: lead.when }, holder.ownRound)) continue;
          if (holder.hitFlags.has(lead)) continue;      // 同回合每單位每組最多觸發1次(防無限鏈), 與 onHit/activeFired 共用同一 hitFlags
          let evRate = lead.rate ?? t.rate ?? 1;
          if (lead.rateScale) evRate = Math.max(0, Math.min(1, evRate * (lead.scaleAtPrep ? lockedRateScaleOf(holder, lead) : rateScaleOf(holder, lead.rateScale, lead.rateScaleDiv))));
          if (rnd() >= evRate) { if (TRACE) lg(`　▸ ${holder.nm} 戰法【${t.nameZh}】準備發動判定〔${Math.round(evRate * 100)}%機率〕未觸發`); continue; }
          holder.hitFlags.add(lead);
          if (TRACE) lg(`【${holder.side}】${holder.nm} 戰法【${t.nameZh}】（${holder === u ? "自身" : "友軍/敵軍"}準備發動自帶準備戰法觸發）`);
          applyEffects(holder, null, { effects: group, kind: t.kind || "phys", nameZh: t.nameZh }, alliesOf(holder), foesOf(holder), { rateChecked: true, reactive: true, evtTarget: u });
        }
      };
      if (!u.alive) return;
      prepStartFor(u, u, undefined);                   // 既有語意: 持有者=事件單位自己(who未指定/"self")
      for (const holder of alliesOf(u)) prepStartFor(u, holder, "ally");
      for (const holder of foesOf(u)) prepStartFor(u, holder, "enemy");
      // 兵書批E0: prepStartBs —— 持有者自身進入準備時結算（後發先至）
      if (u.prepStartBs && u.prepStartBs.length) {
        for (const e of u.prepStartBs) {
          if (!roundOk({ when: e.when }, u.ownRound)) continue;
          if (u.hitFlags.has(e)) continue;
          let evRate = e.rate ?? 1;
          if (e.rateScale) evRate = Math.max(0, Math.min(1, evRate * (e.scaleAtPrep ? lockedRateScaleOf(u, e) : rateScaleOf(u, e.rateScale, e.rateScaleDiv))));
          if (rnd() >= evRate) continue;
          u.hitFlags.add(e);
          if (TRACE) lg(`【${u.side}】${u.nm}〔兵書·${e._bsNm || "兵書"}〕（準備發動觸發）`);
          applyEffects(u, null, { effects: [e], kind: "phys" }, alliesOf(u), foesOf(u), { rateChecked: true, reactive: true, evtTarget: u });
        }
      }
    };
    // 批52i: proxyNormal 代打完整普攻用
    _FIGHT_CTX = { onHit, onDeal: dealtDamage, alliesOf, foesOf, activeFired };
    if (TRACE) {                                    // 準備階段標頭: 兵種 + 城建/陣營
      CUR_R = 0; CUR_PHASE = "broadcast"; CUR_ACTOR = null;  // 遊戲式戰報批: 準備階段全屬全局訊息, 無行動段概念
      lg(`〔採用兵種〕我方 ${troopA}兵　·　敵方 ${troopB}兵`);
      // 批98: 陣營科技橫幅改實況顯示——批69後+10%須三同陣營, 舊橫幅無條件印「陣營滿」誤導混編隊戰報(數值層一直正確, 純顯示修正)
      const facTag = us => (us.length === 3 && us.every(x => x.g.faction === us[0].g.faction)) ? `${us[0].g.faction}陣營滿 +${Math.round((FACTION - 1) * 100)}%` : "混編無陣營加成";
      lg(`〔城建滿〕全員 武智統速 各+${CITY}　〔陣營科技〕我方 ${facTag(A)}　·　敵方 ${facTag(B)}`);
      // 批36: 兵種營等級標頭 —— 僅任一方 campLv>0 才印(0=舊行為, 不多噪音); Lv10額外標註附贈戰法名(若有)
      // 批138: campNote改分兵種正確描述(舊版無條件印「+X%該兵種傷害」, 對盾/弓/騎皆錯——盾
      // 實際是減傷而非增傷, 弓是全屬性而非傷害%, 騎則戰鬥中完全無效果)。
      if (campLvA > 0 || campLvB > 0) {
        const campNote = (lv, tt) => {
          if (!lv) return "無";
          let effDesc;
          if (tt === "槍") effDesc = `+${(lv * CAMP_PCT_PER_LV * 100).toFixed(2)}%造成傷害`;
          else if (tt === "盾") effDesc = `-${(lv * CAMP_PCT_PER_LV * 100).toFixed(2)}%受到傷害`;
          else if (tt === "弓") effDesc = `+${lv * CAMP_STAT_PER_LV}全屬性`;
          else if (tt === "騎") effDesc = "戰鬥中無效果";
          else effDesc = "無戰鬥效果";                // 器
          const tacNm = lv >= 10 ? CAMP_TROOP_TACTIC[tt] : null;
          return `Lv${lv}（${effDesc}${tacNm ? "　Lv10附贈【" + tacNm + "】" : ""}）`;
        };
        lg(`〔兵種營〕我方 ${campNote(campLvA, troopA)}　·　敵方 ${campNote(campLvB, troopB)}`);
      }
    }
    applyPassives({ noHeal: true, prep: true, skipWhenEffects: true });    // 依序套用並記錄各類戰法; skipWhenEffects: 批18 e.when泛化, 非heal效果帶e.when且母戰法無t.when時prep階段不套用, 改由回合迴圈通用掃描
    // 批113: warmPrepScaleLocks —— 全部prep一次性效果(裝備/兵書/戰法)已套用完畢、回合迴圈
    // 尚未開始的這個時間點, 即「開戰準備階段」本尊, 對每個單位預熱e.scaleAtPrep旗標效果的
    // scale/rateScale鎖定值(見該函式詳細docstring)。必須放在上面applyPassives(prep)之後
    // (否則equip/bingshu的prep屬性加成尚未套用, 鎖到的會是「更早的、不含equip/bingshu」的
    // 屬性, 與user「裝備在戰法計算前生效算入」既有慣例不符, 見lockedScaleOf/status_scale_
    // 375_20260704 laws同款要求), 也必須放在回合迴圈開始前(否則失去「不受戰鬥中buff影響」
    // 的鎖定意義)。
    for (const u of [...A, ...B]) warmPrepScaleLocks(u);
    if (TRACE) {                                    // 備戰後面板(含適性) + 預備戰法
      lg("〔備戰面板〕屬性 = (基礎+加點+城建)×兵種適性×陣營");
      for (const u of [...A, ...B]) {
        const ap = (u.g.apt || {})[u.ttype] || "—";
        lg(`【${u.side}】${u.nm}（${u.ttype}兵·適性${ap}）　武${Math.round(u.eff("force"))} 智${Math.round(u.eff("intel"))} 統${Math.round(u.eff("command"))} 速${Math.round(u.eff("speed"))}`);
      }
      for (const u of [...A, ...B]) for (const t of u.tactics) if (t.type === "active" && t.prep) lg(`【${u.side}】${u.nm} 戰法【${t.nameZh}】為準備戰法(成功發動後下回合結算；可被跳過準備取消)`);
    }
    // 批107: collectStats時附加對戰列表結構化統計(+TRACE時額外印文字區塊), 供trace()/
    // simulate({collectStats:true})讀取。gate在collectStats本身(非TRACE), 使simulate()
    // 單獨要統計但不要TRACE文字時仍可拿到stats而不必開銷TRACE陣列。定義一次, 供下方3個
    // return點共用(向後相容: collectStats省略/false時完全零開銷, 只多一個閉包宣告)。
    const _statsReport = () => {
      if (!collectStats) return undefined;
      const rep = [...A, ...B].map(unitStatsReport);
      if (TRACE) for (const line of battleListLines([...A, ...B])) lg(line);
      return rep;
    };

    for (let r = 1; r <= ROUNDS; r++) {
      CUR_R = r; CUR_PHASE = "broadcast"; CUR_ACTOR = null;  // 遊戲式戰報批: 回合頂端相一全局broadcast段起點(見下方applyPassives({broadcastOnly:true}))
      // 時序一致化(2026-07 批次) A.1: 舊「回合迴圈頂端、全體單位stack同時+1層」(全局回合
      // cadence)已移除 —— stackPer==="round" 的逐回合遞增改到該單位自己行動後(見
      // Unit.decayDurations() 對應段落與其註解), 比照decayDurations掛點。
      // 批162(禁近似戰役chunk4 A建, 死戰不退A1): 舊版chargeConsumedThisRound逐回合歸零(全回合
      // 共用5次額度)已移除——原文「每次普攻後最多觸發5次」的計數單位是「單次普攻事件」, 現改
      // 由caster.chargeConsumedThisAtk於k==="chargeConsume"每次反應式進入時自行歸零(見該處),
      // 不再需要回合層級的批次重置。
      // 時序徹底一致化批(最終定案): 舊「回合迴圈頂端、全體單位批次檢查」四條channel(healOnly
      // 常駐治療/t.when窗口首次開啟套用/裝備delayedEq回合窗/e.when泛化非heal)已全數移除, 邏輯
      // 併入 applyOwnTurnEffects(u)(見其定義), 於回合迴圈下方逐單位處理輪到u時、u自己行動前
      // 呼叫, 改用u.ownRound為基準(取代全局r/CUR_R) —— user最終裁決: 除e.broadcast(相一:
      // 持有者每回合對他人廣播施加新狀態層, SP周瑜長焰/SP袁紹高櫓連營等極少數實例)外, 一律
      // 相二逐單位own_round(含團隊buff如陷陣營/工神/金丹秘術, 各受益單位=持有者自己行動輪
      // 結算, 戰報實證見交接文件)。
      // 相一全局round-start廣播(e.broadcast標記): 回合開頭、任何單位行動前, 全體批次用全局
      // CUR_R處理, 不隨個別持有者own_round結算(user權威規則的唯一例外)。
      applyPassives({ broadcastOnly: true });
      // 無雙CO批3新原語: expireTimedBlocks —— 對稱上方同一「相一」cadence, 清理計時型格擋
      // (e.expireRounds, 見 pushBlock()/該函式docstring技術理由), 坐釣鯨鰲「持續1回合」首次
      // 使用。放在 applyPassives({broadcastOnly:true}) 之後、行動順序排序之前(任何單位行動
      // 前), 使本回合稍早(其實是「上一輪」, 因本呼叫在r迴圈頂端)授予、未被消耗的計時格擋
      // 在此清理, 不影響本回合稍後才要新授予的全新格擋(見該函式docstring時序推導)。
      expireTimedBlocks([...A, ...B]);
      // 行動順序: 先攻(first)優先於速度; 同速平手隨機(先打亂再穩定排序, 修 A 隊固定先手偏差)
      // 批18: 遇襲(ambush, 先攻的反面/遲緩) —— 三檔 effFirst: 只有先攻→最先(1); 先攻+遇襲同時
      // 存在→抵消, 視為普通(0, 按速度排); 只有遇襲→排最後(-1, 遇襲者之間仍按速度排)。
      const effFirst = u => (u.first > 0 ? 1 : 0) - (u.ambush > 0 ? 1 : 0);
      const order = [...A, ...B].filter(u => u.alive);
      for (let i = order.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [order[i], order[j]] = [order[j], order[i]]; }
      order.sort((x, y) => (effFirst(y) - effFirst(x)) || (y.eff("speed") - x.eff("speed")));
      for (const u of order) {
        if (!u.alive) continue;  // 本回合稍早已被擊殺(其他單位的攻擊), 不再結算/行動
        // 遊戲式戰報批: 輪到u行動, 之後(含本單位行動觸發的巢狀反應式, 如對方反擊/守護代承)
        // 所有lg()皆歸屬u這個「行動段」, 直到下一位輪到才切換(見CUR_ACTOR定義處說明)。
        CUR_PHASE = "action"; CUR_ACTOR = u.nm;
        // 時序一致化(2026-07 批次): ownRound —— 該單位自己第N個行動輪, 在此遞增(輪到u這次
        // 處理即算u自己的1個行動輪, 不論之後是否因震懾/捕獲/DoT致死而略過實際行動, 與
        // decayDurations()「即使跳過行動仍要遞減持續」的既有慣例一致, 供settle/coefFromStack
        // 一次性視窗註冊+everyRound逐回合重擲(見下方 applyOwnTurnEffects 呼叫)以此為「第N
        // 回合」的比較基準, 取代全局CUR_R(user權威規則: 「回合」對持有者自身的漸進/計數機制
        // =該持有者自己的行動輪)。
        u.ownRound += 1;
        // 遊戲式戰報批: 行動段起點標記, 帶當下素質快照(供UI hover/點選面板顯示, 需求3)。
        if (TRACE) lg(`【${u.side}】${u.nm} 開始行動（第${u.ownRound}輪）`, {
          etype: "start",
          stats: { force: Math.round(u.eff("force")), intel: Math.round(u.eff("intel")), command: Math.round(u.eff("command")), speed: Math.round(u.eff("speed")), troop: Math.max(0, Math.round(u.troop)) },
        });
        // 時序重構(2026-07, user權威規則): DoT跟隨被上狀態的人 —— 輪到該單位行動時才結算它
        // 自己的DoT(取代舊「回合末全體同時tick()」), 取代處見下方 decayDurations()。
        u.dotSettle();
        if (!u.alive) continue;  // DoT致死: 死亡不行動(也不再decayDurations, 已死無意義)
        // 時序徹底一致化批(本批新增): stack.stackPer==="round"(如乘勝長驅/弓腰姬——批86後長驅
        // 直入已改stackPer:"dealtDamage", 不再是本模式的例子, 見dealtDamage()新增分支)的逐回合
        // 遞增, 移到這裡(u自己行動前, dotSettle之後、applyOwnTurnEffects之前) —— 取代前批(時序一致化)
        // 誤放decayDurations()(行動後)的做法。對局歸因發現「行動後遞增」使爬坡比「行動前遞增」
        // 晚1輪(長驅直入-7.6pp, 見交接文件), 不符合user權威規則「回合開始、行動前就會檢查」,
        // 故拆出獨立方法tickStack()移到行動前, 使u這回合行動時已吃到當回合的疊層值。
        u.tickStack();
        // 批162(禁近似戰役chunk4 A建, 擊其惰歸A1+A2): resolveArmedWatch延遲結算 —— 必須置於
        // applyOwnTurnEffects(u)之前(而非之後, 與resolvePendingShieldStrike的相對順序相反!):
        // 本次要結算的是「上次(前一個own_round)成功發動ACTIVE時武裝的窗口」, 若放在
        // applyOwnTurnEffects(u)之後, 會連本回合稍後(u自己行動時)才成功發動的ACTIVE剛設下的
        // 全新武裝窗一併(誤)在同一輪結算掉, 窗口等於形同虛設(武裝後立即到期, 從未真正跨越到
        // 「下回合行動前」)。置於此處(u自己這回合尚未行動、pendingElseWatch必為上一輪遺留狀態)
        // 才能精確對應「下回合行動前」的時序語意。
        resolveArmedWatch(u, foesOf(u));
        if (!u.alive) continue;  // 理論上此擊不會反彈致caster死亡(hit()只傷敵方), 比照既有慣例保留覆核
        // 時序一致化(2026-07 批次) A.2+A.3: u 作為「持有者」的兩類自身進程機制, 於u自己行動
        // 前結算(比照dotSettle掛點, 與DoT/settle爆發同屬「先結算才行動」語意) ——
        // applyOwnTurnEffects(u): u 作為施放者/擁有者身分(everyRound重擲+settle/coefFromStack
        // 視窗註冊); settleTick(u, alliesOf(u)): u 作為settle持有者身分(猛毒疊層爆發/倒數,
        // 可能致死, 故其後需再次覆核alive)。settleTick 為模組層級函式(對稱settleHuchen, 見其
        // 定義), 這裡傳入u自己的隊伍供爆發時全隊結算。
        applyOwnTurnEffects(u);
        settleTick(u, alliesOf(u));
        if (!u.alive) continue;  // settle爆發致死: 死亡不行動(與DoT致死同語意)
        // 無雙CO批5: ifShieldSurvives延遲結算, 對稱settleTick掛點(u自己行動前), 見該函式docstring
        resolvePendingShieldStrike(u, foesOf(u));
        if (!u.alive) continue;  // 理論上此擊不會反彈致caster死亡(hit()只傷敵方), 比照既有慣例保留覆核
        // 批62: 威武並昭「敵軍主將行動前」時點——u即將行動, 若u是自己隊伍主將, 檢查u的敵方
        // 隊伍是否有人持有本效果並結算(對稱resolvePendingShieldStrike同一掛點, 見其函式定義
        // 詳細docstring)。此追加普攻可能擊殺u本人(u若恰好是速度較低的一方), 故其後同樣需要
        // alive覆核, 死亡不行動(與DoT/settle致死同語意)。
        resolveEnemyLeaderAction(u, alliesOf(u), foesOf(u));
        if (!u.alive) continue;
        // 批144: 坐斷東南「自身為主將時, 首回合行動前...」獨立觸發(見leaderFirstRoundChoiceFor
        // 定義docstring), 精確對應「行動前」時點——置於stun/captured判定之前(是否能真正行動
        // 與此buff授予無關, 授予本身不受控制狀態影響, 對稱本區塊其餘「行動前」掛點)。
        leaderFirstRoundChoiceFor(u);
        // 批172: 麾軍結陣「戰鬥第5回合行動前, 執行3-6次...」——置於leaderFirstRoundChoiceFor
        // 之後、stun/captured判定之前, 精確對應「行動前」時點(對稱本區塊其餘「行動前」掛點慣例),
        // 詳見burstActionFor()定義docstring。
        burstActionFor(u);
        if (u.stun || u.captured) {
          if (TRACE) lg(`【${u.side}】${u.nm} 被控制(${u.captured ? "捕獲" : "震懾"})，無法行動`);
          u.decayDurations();  // 雖跳過行動, 持續仍需遞減(否則震懾永不解除)
          continue;
        }
        if (!pickTarget(foesOf(u))) { u.decayDurations(); break; }
        if (u.silence && TRACE) lg(`【${u.side}】${u.nm} 陷入計窮，無法發動主動戰法`);
        if (!u.silence) for (const t0 of u.tactics) {   // 自帶 + 傳承: 各自獨立附加發動(計窮時跳過主動/指揮/被動)
          // 批161(承天靖世A1): 威懾(disableOneSkill) —— 本回合此戰法恰為被威懾指定失效的
          // 那一個(u.disabledTactic物件參照比對, 單一slot), 整條跳過(不占用whenFired/cd等
          // 任何派發副作用), 對稱u.silence(全部主動失效)但範圍收斂到單一戰法。
          if (u.disabledTactic === t0) continue;
          // 批16: fakeReport(偽報) —— 抑制指揮/被動每回合擲骰的coef段(prep已套用效果不回收, 不影響主動戰法)
          // 批52j: 捕獲禁用指揮與被動
          if ((t0.type === "command" || t0.type === "passive") && (u.fakeReportDur || u.captured)) continue;
          let fire = false;
          // 批18: choices/extraHits 派發 —— coef=0 且頂層 effects 為空、內容完全放在 choices[].effects
          // 或 extraHits 裡的主動戰法(如三選一分支型/上兵伐謀式多段指定選標), 過去
          // (t0.coef || t0.effects.length) 兩者皆假則永遠不會觸發(choices/extraHits 只在 fire 之後
          // 才被讀取, 若從未 fire 等於整個戰法失效 —— 全庫掃描發現暗潮洶湧/暗潮湧動已是此模式且
          // 從未真正發動過)。加上 t0.choices.length / t0.extraHits.length 這兩個額外判斷條件, 讓
          // 「內容全在 choices/extraHits 裡」的戰法也能正常擲骰派發。
          // 批32 R23: active 型戰法過去完全不檢查 t.when(roundOk), 只有 command/passive 分支
          // (下一行elif)才會擲骰前先驗回合窗口——導致需要 t.when.parity 切分奇偶互斥效果的
          // active 戰法(如飛沙走石)無法用頂層 when 精確表達。補上 roundOk(t0, r) 對稱於
          // command/passive 既有判斷, 對唯一既有帶 t.when 的 active 戰法(移花接木, when僅含
          // dur鍵)無回歸(roundOk 對未知鍵一律回傳true)。
          // 批52: 冷卻攔截 + 發動成功後寫入 cd+1
          const onCd = !!(t0.cd && u.tacCd && (u.tacCd[t0.nameZh] || 0) > 0);
          const isLeader = isLeaderCtx(u, alliesOf(u));  // 批163(潛龍陣A1): 涵蓋t0.rateLeader/whenLeader/coefWhenLeader三者的共用主將旗標, 潛龍陣treatAsLeaderForEffects放行
          let baseRate = t0.rate;
          if (isLeader && t0.rateLeader != null) baseRate = t0.rateLeader;
          // 批145(重啟檢查戰役chunk1): t0.rateIfLeaderIs({names,rate}) —— 對稱既有
          // t0.coefIfLeaderIs(批134, charge型主coef專屬)/效果級ifLeaderIs(批44), 這裡是
          // COMMAND/PASSIVE/ACTIVE型戰法頂層發動率(t0.rate)依「隊伍主將是否為特定武將」切換。
          // 大戟士「若張郃統領,則發動機率提高為40%(較無條件版本35%)」首次落地——過去
          // ifLeaderIs只在效果級/extraHits段級生效, 沒有對應「頂層t.rate依主將身份切換」的
          // 判斷點(fire=rnd()<baseRate發生在效果層級擲骰之前, 當下effects[]尚未進入applyEffects
          // 迴圈), batch44(engine_limitations.md§42)當時評估為8筆TROOP家族3筆未解缺口之一,
          // 此為其中之一(大戟士「部分落地」殘留段)。放在rateLeader(泛用「任一主將」加成)之後、
          // rateScale(屬性縮放乘數)之前——rateIfLeaderIs是「特定武將」比rateLeader更窄的覆寫,
          // 覆寫後仍可再被rateScale等比例縮放(零回歸: 未帶此欄位的既有全部戰法不受影響)。
          if (t0.rateIfLeaderIs && !u.leaderStatusRevoked) {  // 批171: 潛龍陣沒收分支
            const ril = t0.rateIfLeaderIs;
            const rilNames = Array.isArray(ril.names) ? ril.names : [ril.names];
            const ldr145 = alliesOf(u)[0];
            if (ldr145 && ldr145.g && rilNames.includes(ldr145.g.name)) baseRate = ril.rate;
          }
          // 批52i: rateScale 頂層發動率受屬性縮放
          // 批77: t0.rateScaleBase(頂層, 新增) —— 過去這裡從未forward第4參數(base), 全庫既有
          // 頂層t0.rateScale資料皆用固定屬性字串+預設base:100足夠。眾志成城「發動率受我軍全體
          // 智力之和影響」首次需要非100基準(300=3人×100基準, 見rateScaleOf docstring)——補上
          // t0.rateScaleBase透傳(未設時undefined, rateScaleOf內部base!=null判斷式沿用預設100,
          // 全庫既有資料零回歸)。scale==="teamIntelSum"時額外算出隊伍(alliesOf(u))存活成員
          // 智力總和當第5參數teamSum傳入(其餘scale值不受影響, teamSum留undefined,
          // rateScaleOf內部fallback caster.eff("intel")單人近似不會被觸發)。
          if (t0.rateScale) {
            const teamSum77 = t0.rateScale === "teamIntelSum" ? sumStatOf(alliesOf(u), "intel") : undefined;
            baseRate = Math.min(1, baseRate * rateScaleOf(u, t0.rateScale, t0.scaleDiv, t0.rateScaleBase, teamSum77));
          }
          // 批62新原語: t0.rateDecayStep —— 「該戰法每次發動後, 自身未來發動率永久降低X」
          // (同戰身先「該戰法每次發動後發動率降低10%」), 讀取u.rateDecayCount(見Unit建構式
          // 詳細docstring, 終身單調遞增、不隨own_round重置)算出本次動態baseRate, 地板0(對稱
          // contestPre既有「地板0」慣例)。命中後的遞增見下方fire成功分支。
          if (t0.rateDecayStep) baseRate = Math.max(0, baseRate - t0.rateDecayStep * (u.rateDecayCount.get(t0) || 0));
          // 批52续: when + whenLeader(主將專屬額外回合)
          // 禁近似令-批K: firedViaLeaderWindow(leader_dual_base_coef族) —— 記錄本次fire是
          // 「透過whenLeader額外開放的回合視窗」通過, 而非base t.when本身通過, 供下方
          // t0.coefWhenLeader(僅在透過whenLeader視窗fire時才切換的coef分支)判斷(燕人咆哮
          // 「自身為主將時,第6回合對敵軍全體發動兵刃攻擊(44%→88%,不同於第2/4回合的104%)」
          // ——base視窗(第2/4回合)不論是否主將皆用基礎coef, 只有透過whenLeader開的額外視窗
          // (第6回合)才切換成不同的coefWhenLeader值)。
          let firedViaLeaderWindow = false;
          // 時序徹底一致化批(最終定案): 頂層t.when/whenLeader回合窗改用u(施放者)自己的ownRound
          // 為基準(取代全局r) —— user最終裁決「除相一廣播外一律相二逐單位」, 這條main主迴圈
          // coef/choices/extraHits派發路徑(如燕人咆哮/竊幸乘寵/用武通神/盛氣凌敵/以寡敵眾/
          // 兵無常勢/義膽雄心/鷹視狼顧等頂層t.when戰法的真正傷害輸出)過去只用非heal effects
          // 泛化通道核對到when(見applyOwnTurnEffects), 但main coef本身的fire判定仍讀全局r,
          // 是本批需一併修正的殘留缺口。目前全庫唯一帶t.when且需維持全局CUR_R的相一廣播實例
          // (高櫓連營/江天長焰)皆無頂層t.when(when:null), 故此處統一改ownRound不影響它們
          // (不涉及, 零回歸)。
          const whenOk = (tt) => {
            if (tt.when && tt.when.on) return false;
            // 批91(金城湯池precedent): coefWhen —— 獨立於t.when的「僅限制主coef段fire判定」
            // 回合窗。母戰法故意不設t.when(讓effects[]走e.when泛化逐回合重判, 見
            // applyOwnTurnEffects clause(5)/prep階段skipWhenEffects, 兩者皆只檢查t.when本身
            // 是否truthy, 讀不到也不該讀到coefWhen), 但main coef段(本區塊每回合固定機率擲骰
            // 派發, 見下方fire=rnd()<baseRate)仍需要一個獨立的回合窗限制(如金城湯池「每2回合
            // 輪流執行」, 治療/灼燒兩效果已用e.when.parity精確表達交替, 但主coef攻擊段過去
            // 只能靠頂層t.when:{every:2}表達同樣的「每2回合」, 卻因此連帶把dot/disarm效果錯誤
            // 導向applyOwnTurnEffects的一次性clause(3)通道, 全場最多套用1次)。coefWhen優先權
            // 最高, 只在此whenOk()內被讀取。
            if (tt.coefWhen) return roundOk({ when: tt.coefWhen }, u.ownRound);
            if (roundOk(tt, u.ownRound)) return true;
            if (isLeader && tt.whenLeader && roundOk({ when: tt.whenLeader }, u.ownRound)) { firedViaLeaderWindow = true; return true; }
            if (!tt.when && !tt.whenLeader) return true;
            return false;
          };
          const hasProxy = (t0.effects || []).some(e => e.k === "proxyNormal" || e.k === "proxyHit");
          // 批89: skipPrepFirstRound(頂層旗標) —— 「若該戰法首回合發動則無需準備」(決水潰城)
          // 的自我條件式跳過準備, 與既有skipPrepDur(外部授予的可消耗資源池, 如錦囊妙計)是兩種
          // 不同語意: skipPrepDur是「別的戰法給我一次跳過準備的機會」, 本欄位是「這個戰法自己
          // 只在首回合(u.ownRound===1)有這個豁免, 不需要任何外部授予」。u.ownRound在此處已於
          // 本單位行動段開頭遞增完成(見fight()主迴圈「u.ownRound += 1」, 早於此fire判定式),
          // 故ownRound===1精確對應「首回合」(該持有者自己的第1個行動輪, 對稱全庫「回合」= own_
          // round的既有定則)。不消耗任何資源池(非pool, 每次u.ownRound===1天然只成立一次, 不需
          // 額外歸零邏輯), 第2回合起u.ownRound!==1, 條件自然不再成立, 精確對應「僅首回合」。
          const selfSkipPrepFirst = !!(t0.skipPrepFirstRound && u.ownRound === 1);
          // 批83: 準備戰法真實語意(威震華夏/刀出如霆/杯蛇/威謀等 prep≥1)
          //   A) 上回合已讀條(prepPending) → 本 own_round 無再擲骰, 直接 fire 結算傷害/效果
          //   B) 本回合擲骰成功 + prep + 無 skipPrep(含skipPrepDur/skipPrepFirstRound皆無)
          //      → 進入 prepPending, 本回合不 fire(並對 native 廣播 prepStart, 供千里走單騎等)
          //   C) 本回合擲骰成功 + prep + skipPrepDur>0 或 skipPrepFirstRound且首回合 → 跳過
          //      準備, 當回合 fire, 消耗 skipPrepDur(skipPrepFirstRound非資源池, 不消耗)
          //   D) 無 prep → 舊行為(當回合擲骰 fire)
          // 取代舊版「!(prep && ownRound===1)」僅擋首動一次的近似。
          // 批165(禁近似戰役chunk7 pass2, 裸衣血戰A1): !u.noActive —— 「戰鬥中無法發動主動
          // 戰法」自我限制, 兩個active派發分支(prep完成結算/本回合擲骰進入)皆需擋下(只擋
          // t.type==="active", 指揮/被動/突擊/普攻不受本旗標影響)。
          if (t0.type === "active" && !u.noActive && u.prepPending.has(t0)) {
            fire = true;
            u.prepPending.delete(t0);
            if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t0.nameZh}】準備完成，發動`);
          } else if (t0.type === "active" && !u.noActive && (t0.coef || t0.effects.length || (t0.choices && t0.choices.length) || (t0.extraHits && t0.extraHits.length)) && whenOk(t0) && !onCd) {
            // rateup: 提高自身主動戰法發動機率(如白眉/錦囊); addbonusFor 依 t.prep/t.native 篩選
            if (rnd() < baseRate + u.addbonusFor("rateup", t0)) {
              // 兵書批E0: forcePrep —— 無準備主動視同 prep:1（謀定後動）
              const needsPrep = !!(t0.prep || (u.forcePrepDur > 0 && !t0.prep));
              // 兵書批E0: skipPrepChance —— 疾戰突圍等
              const chanceSkip = needsPrep && u.skipPrepChance > 0 && rnd() < u.skipPrepChance;
              if (needsPrep && !(u.skipPrepDur > 0) && !selfSkipPrepFirst && !chanceSkip) {
                u.prepPending.set(t0, true);
                if (t0.native || (u.forcePrepDur > 0 && !t0.prep)) prepStart(u);  // 強制準備也廣播 prepStart（後發先至）
                if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t0.nameZh}】進入準備(下回合結算)`);
                fire = false;
              } else {
                if (needsPrep && u.skipPrepDur > 0) {
                  u.skipPrepDur = 0;                   // 消耗「跳過準備」(錦囊授予)
                  if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t0.nameZh}】跳過準備，立即發動`);
                } else if (needsPrep && selfSkipPrepFirst) {
                  if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t0.nameZh}】首回合發動，無需準備`);
                } else if (needsPrep && chanceSkip) {
                  if (TRACE) lg(`【${u.side}】${u.nm} 戰法【${t0.nameZh}】跳過準備（機率），立即發動`);
                }
                fire = true;
              }
            }
          }
          // 批106: !t0.riderOnly —— 弓腰姬「普攻前」傷害改綁到doNormalAttack()內每一次真正
          // 的普攻instance(見fireNormalAtkRiders()), 不再是「每回合固定擲骰觸發一次」的既有
          // command/passive coef派發模型。riderOnly:true(頂層旗標)讓本戰法完全跳過這條每回合
          // 一次的old dispatch(即使t0.coef維持1.22供app.js等既有UI「傷害率」顯示不受影響——
          // 兩者刻意解耦, coef純資訊性欄位, 實際觸發改由k=="normalRider"效果的e.coef驅動)。
          // 批142(奮矛英姿機制級重做, user裁決2026-07-30「不是突擊戰法,回去重做」發現的連帶
          // 系統性缺口): !t0.everyN —— 這條「每回合固定擲骰」old dispatch過去完全不檢查
          // t0.everyN, 只要t0.extraHits.length truthy(不論coef是否為0)就會被本條件式的OR
          // 子句撈中, 對帶t0.extraHits+t0.everyN(on:"attack")組合的戰法(如本戰法奮矛英姿「每
          // 第4次普通攻擊時...」+兵無常勢「累積第3次普通攻擊時」)每回合(而非每N次普攻)重複
          // fireExtraHits()——與applyOwnTurnEffects()既有的三處!t0.everyN排除(見上方(3)/(5)/
          // healOnly通道)是同一族缺口, 但那三處排除的是ownTurn/healOnly「常駐效果」通道, 從未
          // 排除到這條「主coef+choices+extraHits」的old dispatch。node實測(scratchpad/
          // test_everyN_passive.js, 複刻奮矛英姿改type:passive後的資料形狀跑5回合真實fight()):
          // 額外段每回合皆觸發(含第4回合因兩條路徑重疊而觸發2次), 而非僅第4回合觸發1次——證實
          // 「僅將奮矛英姿type由charge改passive」不足以修正本任務, 必須一併補上此處排除, everyN
          // 戰法一律只能透過doNormalAttack()/do_normal_attack()內的專屬everyN掛點(見tickEveryN()
          // 呼叫點)觸發, 不應被這條「每回合固定擲骰」通道重複派發。全庫目前僅兵無常勢/奮矛英姿
          // 兩筆同時具備t0.everyN+extraHits(且type屬command/passive), 前者過去因此每回合誤觸發
          // 「第3次普通攻擊」里程碑(未曾被本批之前的任何斷言覆蓋到, 屬本批意外揪出的既有latent
          // bug, 一併修正; 對稱sgz.py同批段落)。臨危救主雖亦帶everyN但on:"allyTeamAttack"(走
          // 另一條獨立掛點, 見doNormalAttack()「臨危救主等」段落)且coef=0/無extraHits/無choices,
          // 本就不會被下方OR子句撈中, 加此排除對其零回歸。
          else if ((t0.type === "command" || t0.type === "passive") && !t0.riderOnly && !t0.everyN && (t0.coef || (t0.choices && t0.choices.length) || (t0.extraHits && t0.extraHits.length) || hasProxy || t0.ratePerTarget) && !(t0.when && t0.when.on) && whenOk(t0) && !onCd) {
            // 批125(R32補實作, 對稱sgz.py _fire_tactic_exec()同批段落——此前JS完全缺席,
            // 南蠻渠魁/江天長焰/火神英風三戰法的ratePity/rateBonusPerEnemyStatus/
            // ratePerTarget/rateStatusBonus/targetSelIfLeader在網頁與聯賽端從未生效):
            // ratePity(miss時累加的機率補償)/rateBonusPerEnemyStatus(依敵軍具名狀態人數
            // 加成)疊到baseRate; t0.ratePerTarget戰法本身不在此處全域擲骰, 標記fire=true並
            // 把算好的門檻值暫存, 稍後main coef段逐敵獨立擲骰時讀取(見fireTacticExec內新增
            // 分支/t0._pendingRatePerTarget)。
            let br = baseRate + (u.ratePity.get(t0) || 0);
            if (t0.rateBonusPerEnemyStatus) {
              const cfg = t0.rateBonusPerEnemyStatus;
              const sts = cfg.statuses || [];
              const cnt = foesOf(u).filter(fo => fo.alive && sts.some(s => targetHas(fo, s))).length;
              br += (cfg.per || 0) * cnt;
            }
            br = Math.max(0, Math.min(1, br));
            if (t0.ratePerTarget) {
              fire = true;
              t0._pendingRatePerTarget = br;
            } else {
              fire = rnd() < br;
              if (!fire && t0.ratePity) u.ratePity.set(t0, (u.ratePity.get(t0) || 0) + t0.ratePity);
              else if (fire && t0.ratePity) u.ratePity.set(t0, 0);
            }
          }  // 指揮/被動: 每回合以資料 rate 擲骰; 批52续: whenLeader + extraHits 亦可觸發; 批52i: proxyNormal
          // 批52g: ammo —— 主將每回合補箭, 耗盡不發射(高櫓連營)
          if (fire && t0.ammo != null && t0.nameZh) {
            if (u.ammo[t0.nameZh] == null) u.ammo[t0.nameZh] = t0.ammo | 0;
            if (isLeader && t0.ammoReloadLeader) u.ammo[t0.nameZh] += t0.ammoReloadLeader | 0;
            if (u.ammo[t0.nameZh] <= 0) fire = false;
          }
          if (fire) {
            // 批52: 發動成功後進入冷卻。寫入 cd+1: 本單位這輪 decayDurations() 先扣1, 剩餘 cd
            // 個完整行動輪不可再發。時序重構(2026-07)保留此 +1: 冷卻是「本單位自己行動時設下,
            // 同一行動輪內緊接著的 decayDurations() 就會立刻扣1」的自我參照場景, 與外部施加的
            // debuff/buff(已全庫移除+1補償, 見 Unit.decayDurations() 上方註解)時序性質不同 ——
            // 不補償會讓 cd=1 完全失效(下個行動輪立即可再發), 故此欄位維持既有 +1 寫法, 不在
            // 本次移除範圍內(已標記待user確認, 見交接文件時序重構節)。
            if (t0.cd && t0.nameZh) u.tacCd[t0.nameZh] = (t0.cd | 0) + 1;
            // 批62: t0.rateDecayStep 命中後遞增終身計數(見上方baseRate消費點/Unit建構式
            // rateDecayCount詳細docstring), 使下次判定的baseRate進一步降低。
            if (t0.rateDecayStep) u.rateDecayCount.set(t0, (u.rateDecayCount.get(t0) || 0) + 1);
            // 批26 B2: stack.stackPer=="cast" —— 本戰法本次成功發動(fire), 若 u 身上已有
            // stackPer=="cast" 的疊層狀態則遞增1層(見 applyStackCast() 定義)。與round模式
            // (上方主迴圈逐回合遞增)互斥判斷, 不會重複遞增。
            u.applyStackCast();
            // 批31 A: on:"activeFired" —— 只有 type==="active"(真正的主動戰法)才算「成功發動
            // 主動戰法」事件, command/passive 常駐擲骰(fire 判定式共用同一 if 區塊, 但語意是
            // 「每回合固定擲骰」而非「發動主動戰法」)不觸發此事件。置於 applyStackCast() 之後、
            // 實際套用觸發戰法本身效果之前, 讓士爭先赴一類「成功發動...前」的反應式效果搶在
            // 本次觸發戰法的傷害/效果結算前廣播(見 activeFired() 定義處對 before/after 語意
            // 取捨的說明)。
            // 批166(禁近似戰役chunk8 pass2, 陷陣突襲A1): 標記本次firer是透過active(主動)
            // 路徑觸發activeFired, 對稱上方runChargeWithRecast同批標記, 供t.chargeOnly閘門
            // (見activeFiredFor)判讀。
            if (t0.type === "active") { u._lastFireKind = "active"; activeFired(u); }
            // 無雙CO批1: fireTacticExec —— 抽出「t0已成功fire後的完整效果結算」(choices合成/
            // 主coef段/extraHits/尾端applyEffects派發)為具名函式, 供本批新原語recast(k:"recast")
            // 重用: recast觸發時對同一t0(剛成功發動的主動戰法)重新呼叫本函式完整結算一次,
            // 不重新擲骰fire、不重複cd/stack計數(只在真正首次發動時才該發生, 見上方呼叫點)、
            // 不重新廣播activeFired(避免非預期二次觸發其他監聽者的反應式效果, 見下方recast
            // 掃描的呼叫點只呼叫fireTacticExec()一次, 不重複上面這些步驟)。純重構, 抽出前後
            // 對「正常(非recast)發動」路徑行為零改變(緊接著立即呼叫一次, 見下方)。
            const fireTacticExec = () => {
            // 批16: choices(擇一分支) —— 發動時按權重隨機選一組效果(coef/kind/effects/extraHits/n/nMax
            // 可各自覆寫基礎戰法), 套用到本次發動; 未中選的分支本次不生效。權重預設均分。t0 為原始
            // 戰法物件(供 addbonusFor/whenFired 等以物件本身為鍵的邏輯保持穩定, 不因選分支而變動),
            // t 為「本次觸發實際使用」的合成視圖(不修改 t0 本身)。
            const t = t0.choices ? Object.assign({}, t0, pickChoice(t0.choices)) : t0;
            if (TRACE) lg(`【${u.side}】${u.nm} 發動戰法【${t.nameZh}】` + (t.when ? `（第${r}回合條件）` : ""));
            statFire(u, t.nameZh);  // 批107: active/charge/command/passive主coef段本次fire成功(含recast重入呼叫), +1發動
            let _mainHitTgt = null;   // 批13: 記錄主 coef 段命中的(單體)目標, 供 extraHits 同目標段(如屠几上肉 兵刃+謀略打同一人)沿用
            let _mainHitTgts = null;  // 批45 A: 記錄主 coef 段命中的(群體)目標陣列, 供效果段 e.sameTargets 沿用同一批目標(對稱 _mainHitTgt 的單體版本)——群體目標沿用原語, 見 applyEffects 的 opt.mainHitTgts/e.sameTargets
            // 批H: active型戰法「提高自身X%會心機率...隨後造成攻擊」(百步穿楊/左右開弓)——在主coef
            // 攻擊之前先套用施放者自身的critUp/critDmgUp會心buff, 使該次AoE本身得以吃到真會心擲骰
            // (取代舊有把會心EV折入coef本身的近似)。post-coef的常規applyEffects會以同一src刷新覆蓋
            // 本效果(不疊加, 見applyEffects opt.onlyKinds註解), 故不會會心率翻倍。只對active型套用
            // (command/passive的crit走prep階段applyPassives, 不經此路徑; 其coef段多為0無主攻擊)。
            if (t0.type === "active") applyEffects(u, null, t, alliesOf(u), foesOf(u), { onlyKinds: ["critUp", "critDmgUp"] });
            // 禁近似令-批K: coefEff(leader_dual_base_coef族) —— 頂層coef「主將/非主將兩個
            // 完全不同基礎係數分支」, 取代「基礎值+單一topup」既有慣例力有未逮之處(神機妙算
            // 「coef=1.28僅主將分支,非主將應為基礎值100%」——t0.coefLeader優先權高於t.coef,
            // 只在isLeader時切換; t0.coefWhenLeader優先權最高但只在fire恰好透過whenLeader
            // 額外視窗通過時才切換, 兩者可獨立存在於同一戰法(視需要組合), 皆省略時完全維持
            // t.coef既有行為, 向後相容全庫既有資料)。
            // 批163(禁近似戰役chunk5 pass2, 淑懿之德A2新原語): t0.coefPerBuffType({types,per})
            // —— 「傷害率12.5%→25%×功能性增益狀態數」, coef本身=係數×countActiveBuffTypes(u,
            // types)(對稱既有e.addPerBuffType/e.multPerBuffType的stat族設計, 但這裡是頂層
            // coef乘算, 供main coef段/hitsRepeat/targetSel/plain群體AoE等全部fireTacticExec
            // 分支共用同一個coefEff值)。優先權低於coefWhenLeader/coefLeader(與其互斥, 全庫
            // 現無戰法同時使用兩族, 保留優先序供未來組合)。N=0時coefEff=0(該次不擲骰仍會
            // 呼叫hit()但coef=0=零傷害, 對稱本文「×功能性增益狀態數」在0種狀態時的字面解讀,
            // 非「0種狀態時仍按固定值打」)。
            const coefEff = (firedViaLeaderWindow && t0.coefWhenLeader != null) ? t0.coefWhenLeader
              : (isLeader && t0.coefLeader != null) ? t0.coefLeader
              : (t0.coefPerBuffType != null) ? (t0.coefPerBuffType.per || 0) * countActiveBuffTypes(u, t0.coefPerBuffType.types || [])
              : t.coef;
            // 批161(禁近似戰役chunk3 A建, 密計誅逆A1): t0.srcWho==="leader" —— 主coef段(本區塊
            // 下方「else if (t.coef)」群體AoE分支)的真正攻擊者(hit()的src, 決定傷害公式讀誰的
            // 屬性、dealtDamage反應式事件以誰為src廣播)改為隊伍主將, 而非持有本戰法的caster/u
            // (密計誅逆「使主將對敵軍全體造成一次兵刃傷害」——持有者馬岱只是誘發者, 真正出手/
            // 傷害讀值的是隊伍主將, 兩者在馬岱非主將時是不同單位)。主將陣亡時本次不出手(hitSrc
            // 為null, 下方群體AoE分支整段skip, 不無中生有改用caster頂替)。u(caster/持有者)本身
            // 的觸發判定(baseRate/rateScale/cd/statFire等)完全不變, 只有「這一下傷害算誰打的」
            // 換成主將——與effects[0]的when.casterIsLeader天然呼應(若這次AoE恰好對某敵造成
            // >300傷害, dealtDamage事件會正確以leader為src廣播, 使該效果的casterIsLeader檢查
            // 通過, 兩個子句共用同一套「主將出手」語意, 非巧合)。僅套用於本區塊下方單一分支
            // (無targetSel/hitsRepeat/ratePerTarget的plain群體coef段——密計誅逆自身即此形狀),
            // 其餘分支不受影響(t0.srcWho未設時hitSrc===u, 對既有全部戰法零回歸)。
            let hitSrc = u;
            if (t0.srcWho === "leader") {
              const al = alliesOf(u);
              hitSrc = (al[0] && al[0].alive) ? al[0] : null;
            }
            // 批71(火燒連營頭號發現修復, 對稱sgz.py同批註解): 過去這整個目標選取區塊只在
            // `if (t.coef)` 為真時才執行, 但 hitsRepeat+effectsPerHit(每次獨立選標、逐hit套用
            // effects) 這個組合的「選標+套用effects」職責與「頂層coef是否代表一次真實攻擊」
            // 其實是兩件事——火燒連營(灼燒dot的真正傷害早已由effects[]內的dot效果承載, 頂層
            // coef是與dot.coef數值重複的孤兒欄位, 見批71 tactics_parsed.json._note)修復時若
            // 單純把coef歸零, 會連帶讓這整段if判斷式skip掉, hitsRepeat「隨機施放2次」的選標
            // 迴圈與effectsPerHit的逐hit套用dot都會一併消失(真正的機制被誤傷, 而非只移除幽靈
            // 傷害)。故本批把觸發條件擴充為 `t.coef || (t.hitsRepeat && t.effectsPerHit)`, 並
            // 把區塊內每一個 hit() 傷害呼叫各自包一層 `if (t.coef)`(coef===0時只做選標/套用
            // effects, 不再打出對應的即時傷害), 使「選標與effects套用」和「頂層coef本身是否
            // 代表真實傷害輸出」徹底解耦。對既有coef>0的全部戰法(含摧鋒斷刃等既有hitsRepeat
            // 案例)行為零改變(該分支這裡本來就會進入, if(t.coef)內層guard恆真)。
            // 批152(重啟檢查chunk8, 對稱sgz.py同批註解): 同一病灶再現於 t.targetSel ——
            // 腹背受敵「使敵軍智力最高者對其自身另一名隊友造成一次謀略攻擊」(借力打力,
            // caster本身不出手, 傷害改由 extraHits.who="mainTargetAlly" 承載, 見該分支
            // ~L3721註解)需要頂層 targetSel:"maxIntel" 先選出「敵軍智力最高者」寫入
            // _mainHitTgt, 再由 fireExtraHits(u, t, _mainHitTgt, ...) 讀取當作 tgt 轉為
            // mainTargetAllyAtk。但 coef===0 時舊版本整段 if 判斷式跳過, targetSel 分支
            // (下方 `else if (t.targetSel)`)根本進不去, _mainHitTgt 恆為 null,
            // fireExtraHits 收到 tgt=null 直接判定 tgtGateOk=false(見該函式 `tgt && tgt.alive`
            // 檢查), mainTargetAlly 段dests=[]靜默失效——與批71 hitsRepeat+effectsPerHit
            // 是同一種「選標與coef是否代表真實傷害輸出」耦合過緊的病灶, 比照批71解法擴充。
            // 已全庫掃描: 目前無任何既有戰法帶 coef===0 且 targetSel(見lint_tactics.py
            // R32 _ACPA_SHARED 登記註解), 純新增能力, 對既有 coef>0 戰法零回歸(該分支
            // 本來就會進入, `if (t.coef)` 內層guard恆真)。
            if (t.coef || t.targetSel || (t.hitsRepeat && t.effectsPerHit)) {
              // 批166(禁近似戰役chunk8 pass2, 高櫓連營A1): t.extraRate(+t.extraRateScale/
              // extraRateScaleDiv, 選填) —— 「每回合發射2次,有50%機率(受武力影響)額外發射
              // 1次」——取代舊版nMax均勻擲骰(cnt=n+randint(0,nMax-n), 固定50/50無scale)的
              // count-roll新通道: cnt=n+(單次判定<extraRate×rateScaleOf(...)?1:0), 精確表達
              // 「要不要多打這1發」是一個獨立機率閘門(可scale), 而非「在[n,nMax]區間均勻亂數」。
              // 與t.nMax互斥(帶extraRate時忽略nMax, 未帶時完全維持原行為, 零回歸)。
              let cnt = t.extraRate != null
                ? t.n + (rnd() < Math.max(0, Math.min(1, t.extraRate * (t.extraRateScale ? rateScaleOf(u, t.extraRateScale, t.extraRateScaleDiv) : 1))) ? 1 : 0)
                : (t.nMax ? (t.n + Math.floor(rnd() * (t.nMax - t.n + 1))) : t.n);
              // 批52g: ammo 限制本回合發射次數
              if (t0.ammo != null && t0.nameZh) {
                const left = u.ammo[t0.nameZh] || 0;
                cnt = Math.min(cnt, Math.max(0, left));
                u.ammo[t0.nameZh] = left - cnt;
              }
              // 批12 ModeB: hitsRepeat —— 「隨機單體攻擊X次/重複X次,每次獨立選擇目標」= N次獨立單體
              // 抽樣(可重複命中同一目標), 非 pickTargets 的 N 人不重複群攻。逐次呼叫 pickTarget
              // (每次重新擲骰), 而非一次性呼叫 pickTargets(不重複)。維持只打敵方(不套用 ModeF 混亂
              // 敵我不分, brief 僅明確要求普攻與單體主動戰法目標受混亂影響, hitsRepeat 屬多段傷害coef
              // 迴圈不在明確範圍內, 維持保守foes-only)。
              // 批12 ModeG: lockTarget —— 單體(cnt<=1)coef傷害目標改用 resolveLockedTarget(首次發動
              // pickTarget 選定後, 之後每次發動重用同一目標); 群體(cnt>1)/hitsRepeat 不套用鎖定語意
              // (lockTarget 資料上僅用於單體戰法, 群體/多段傷害維持原邏輯)。
              // 批18: targetSel(指定選標準則) —— 戰法級欄位, 主coef段按準則選單一目標(如避實擊虛
              // 「統率最低」), 優先於 lockTarget/hitsRepeat/隨機群體(不受混亂影響, 每次發動當下依
              // 準則重新篩選, 與 lockTarget 的「首次選定後鎖定沿用」語意方向相反, 不可混用)。
              // 批52g: effectsPerHit —— 每次 hitsRepeat 後立即套 effects(五雷震懾)
              const isActiveDmg = t0.type === "active" ? true : undefined;  // 批31 A: 供e.activeOnly amp判定「本段傷害是否為主動戰法所致」; command/passive走同一段程式碼但非主動戰法, 傳undefined(安全側不套用activeOnly加成, 見addbonus()註解)
              const isNativeDmg = isActiveDmg ? !!t0.native : undefined;  // 批159 A建(功不唐捐): 供e.nativeOnly amp判定「本段傷害是否為caster自帶戰法所致」——只在isActiveDmg為true(確實是主動戰法傷害)時才有意義計算t0.native, 非主動戰法路徑維持undefined安全側(對稱isActiveDmg同一慣例, activeOnly已先行過濾, nativeOnly是其子集限定, 不需要在activeOnly=false時另外傳值)
              // 英雄命世: 主coef kindByStat(maxForceIntel) + forcePierce 透傳 hit→damage
              // 批75: kindByStat新增"random5050"值——齊射「造成兵刃或謀略傷害」選擇規則本文
              // 未明言依據(非武/智較高, 純隨機), 對稱co_wushuang.json受禪稱帝(shanrang族)
              // 「每次獨立50/50」既有詮釋先例, 於本次activation對整組cnt個目標統一擲一次骰
              // (非逐目標各自獨立擲骰——本戰法單次activation本就只有1~2個目標, 每次activation
              // 視為一次「攻擊」的類型決定, 比逐目標各自骰更貼合「造成一次攻擊」的措辭; 僅在
              // 主coef此一分派點消費, extraHits/counter/activeFiredFor等其餘既有kindByStat
              // 消費點沿用原有maxForceIntel-only判斷, 未擴充, 全庫目前唯一使用者為齊射)。
              const hitKind = t.kindByStat === "maxForceIntel" ? (u.eff("force") >= u.eff("intel") ? "phys" : "intel")
                : t.kindByStat === "random5050" ? (rnd() < 0.5 ? "phys" : "intel") : t.kind;
              const fp = !!t.forcePierce;
              const effPerHit = !!t.effectsPerHit;
              // 批125(R32補實作, 對稱sgz.py同批段落, 火神英風「分別有X%機率」+targetSelIfLeader
              // 「自身為主將時鎖定兵力最低」此前JS完全缺席): ratePerTarget——不用單一全域擲骰,
              // 對每個存活敵軍獨立擲骰(門檻=上方fire判定式暫存的t0._pendingRatePerTarget, 若
              // 未暫存則退回t.rate; 主將時改用t.rateLeader), 命中的敵人各自造成coef傷害;
              // rateStatusBonus依該敵是否持有具名狀態額外加成本次機率。優先權最高(高於
              // targetSelIfLeader/targetSel/lockTarget/hitsRepeat)。
              if (t.ratePerTarget && t.coef) {
                let rBase = t._pendingRatePerTarget;
                delete t._pendingRatePerTarget;
                if (rBase == null) rBase = t.rate || 0;
                if (isLeader && t.rateLeader != null) rBase = t.rateLeader;
                const rsb = t.rateStatusBonus || {};
                const sts = rsb.statuses || [];
                const bon = Number(rsb.bonus) || 0;
                for (const v of foesOf(u).filter(x => x.alive)) {
                  let rr = rBase + (sts.some(s => targetHas(v, s)) ? bon : 0);
                  rr = Math.max(0, Math.min(1, rr));
                  if (rnd() < rr) {
                    hit(u, v, coefEff, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg);
                    _mainHitTgt = v;
                  }
                }
              }
              else if (t.targetSelIfLeader && isLeader) { const v = pickByCriterion(foesOf(u), t.targetSelIfLeader); if (v) { if (t.coef) hit(u, v, coefEff, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg); _mainHitTgt = v; } }
              else if (t.targetSel) { const v = pickByCriterion(foesOf(u), t.targetSel); if (v) { if (t.coef) hit(u, v, coefEff, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg); _mainHitTgt = v; } }
              else if (t.lockTarget && cnt <= 1 && !t.hitsRepeat) { const v = resolveLockedTarget(u, t0, foesOf(u)); if (v) { if (t.coef) hit(u, v, coefEff, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg); _mainHitTgt = v; } }  // lockTarget 鍵用 t0(原始戰法物件), 避免 choices 每次合成新物件破壞跨回合鎖定
              else if (t.hitsRepeat) {
                // 批76: 補齊 _mainHitTgts(群體版本)記錄——過去 hitsRepeat 只更新 _mainHitTgt
                // (單體, 每次迴圈覆寫, 迴圈結束後只剩「最後一次」命中的目標), 從未填入
                // _mainHitTgts(複數), 導致本戰法尾端(t.type==="active"時)呼叫 applyEffects()
                // 傳入的 opt.mainHitTgts 恆為 null, e.sameTargets 效果段(暴斂四方「2次攻擊
                // 目標獨立判定」需要禁療綁定實際命中的目標)完全讀不到真實命中批次, 被迫沿用
                // 呼叫端另一個獨立的 pickTargetChaos() 隨機挑選(與本次真實命中的目標脫鉤)。
                // 現逐次收集進 _hitsRepeatTgts, 迴圈結束後若命中>=1次即賦值給 _mainHitTgts,
                // 供 e.sameTargets 精確沿用(對稱既有群體 coef 段 vs.length>1 時的既有寫法)。
                const _hitsRepeatTgts = [];
                // 批163(禁近似戰役chunk5 pass2, 疾風驟雨A1): t0.hitCoefs(選填, 陣列) —— 「每次
                // 提升6%」逐hit精確遞增係數陣列, 取代t.coef單一均值近似(見tactics_parsed.json
                // 該戰法_todo詳述: 原coef:0.84是三/四次均值EV折算, 禁近似令下必須逐hit陣列)。
                // 與既有perHit+hitIndex(單一索引on/off開關語意)不同構, 這裡是「每個索引各自
                // 不同數值」——第i次hit用hitCoefs[i], 超出陣列長度(如n:3但hitCoefs定義4格供
                // nMax:4使用)時取最後一格(封頂延伸, 對稱多數「至多X次」戰法的既有慣例)。省略
                // t0.hitCoefs時完全維持既有coefEff行為(全庫其餘hitsRepeat戰法零回歸)。
                const _hc163 = t0.hitCoefs;
                for (let i = 0; i < cnt; i++) {
                  const v = pickTarget(foesOf(u), u);
                  if (v) {
                    const _coefForHit163 = (_hc163 && _hc163.length) ? _hc163[Math.min(i, _hc163.length - 1)] : coefEff;
                    if (t.coef) hit(u, v, _coefForHit163, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg);
                    _mainHitTgt = v;
                    _hitsRepeatTgts.push(v);
                    // 批125(R9補實作): 傳入onlyHitIndex:i, 供e.perHit+e.hitIndex效果段精確
                    // 綁定「這一次(第i次)命中」(見applyEffects頂端新增filter, 震駭四境首次使用)。
                    if (effPerHit && t.type === "active") applyEffects(u, v, t, alliesOf(u), foesOf(u), { onlyHitIndex: i });
                  }
                }
                if (_hitsRepeatTgts.length) _mainHitTgts = _hitsRepeatTgts;
              }
              else if (t.coef) {
                if (hitSrc) {
                  // 批168(禁近似戰役chunk10 A建, 落雷A1): t.friendlyFireRate(選填) —— 「對隨機
                  // 其他單體(有5%機率對友軍釋放)」小機率越界打己方, 取代舊版恆定foesOf(u)選標
                  // (5%友軍誤傷子句過去完全未實作)。命中時改從alliesOf(u)排除caster自身的存活
                  // 池選標, ally池為空(如己方僅剩自己一人)時安全回退foesOf(u)。下方amp等後續
                  // 效果段(who:"enemy"+e.n:1, 見applyEffects who==="enemy"分支dests)天生
                  // tgt-follow(不論ambient tgt實際上是敵是友, 只要非null/存活即直接沿用, 見
                  // 該分支docstring)——本次_mainHitTgt若命中友軍, 「並使其受到的謀略傷害提高」
                  // 段會自動命中同一名被誤傷的友軍, 完全不需要改動amp效果段本身(僅選標池需
                  // 擴充, 對稱pass1工單「amp/dmg段本身可沿用既有,關鍵只在dest池」判準)。未帶
                  // t.friendlyFireRate的既有全部active戰法零回歸(擲骰式子句只在此欄位存在時
                  // 求值)。
                  let pool168 = foesOf(u);
                  if (t.friendlyFireRate && rnd() < t.friendlyFireRate) {
                    const allyPool168 = alliesOf(u).filter(a => a.alive && a !== u);
                    if (allyPool168.length) pool168 = allyPool168;
                  }
                  const vs = pickTargets(pool168, cnt);
                  for (const v of vs) hit(hitSrc, v, coefEff, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg);
                  if (vs.length === 1) _mainHitTgt = vs[0]; else _mainHitTgts = vs;
                  // 批169(江天長焰兩源衝突終審, user 2026-08-06裁決5層子句為真機制): t.leaderStackRepeat
                  // ({stackId, per, rate, rateScale, rateScaleDiv}, 選填) —— 「自身為主將時，敵軍全體
                  // 長焰每達到5層，有35%機率（受智力影響）重複1次該謀略傷害」。與friendlyFireRate同一個
                  // plain單體/AoE coef分支尾端消費(對稱其coef-gated登記慣例), 只在isLeader為真時求值:
                  // 讀取foesOf(u)全體當下u.ampLayersById[stackId](本效果的effects[0]同批新增e.stackId
                  // 寫入, 每回合開場per-target疊層時同步累計, 見上方k==="amp"+e.stackKey分支), 加總後
                  // floor(total/per)得到「本次應獨立擲骰的次數」(每5層一次機會, 10層兩次, 以此類推,
                  // 全文明確用「每達到5層」非「達到5層後恆定」, 故隨層數線性增加擲骰次數——即_todo舊
                  // 分析的讀法A/B之爭, 本批經user提供全文終審, 讀法A"離散門檻穿越"與讀法B"連續達標
                  // 恆定"皆非本文字面: 本文是「每5層一次獨立骰」而非「門檻穿越事件」或「>=5層恆定
                  // 1次機會」, 三者實為不同讀法, 本文最貼合的是「當下總層數/5取整=本回合擲骰次數」,
                  // 每次獨立35%×rateScaleOf(intel), 命中則重新pickTargets(foesOf(u),1)選一個(可能與
                  // 主段不同的)隨機敵軍單體再打一次同coef同kind謀略傷害)。目標重骰而非鎖定主段目標,
                  // 因本文「重複1次該謀略傷害」語意上指「重複這個攻擊動作」而非「精確重複同一次命中」,
                  // 且主coef段本身即為「隨機敵軍單體」選標, 語意上每次重複視為一次新的隨機單體攻擊
                  // (_note記此讀法, 本文未明載是否鎖定同目標)。未帶t.leaderStackRepeat的既有全部戰法
                  // 零回歸(江天長焰為全庫首例)。
                  if (t.leaderStackRepeat && isLeader) {
                    const lsr = t.leaderStackRepeat;
                    const totalLayers169 = foesOf(u).reduce((s, x) => s + ((x.ampLayersById && x.ampLayersById[lsr.stackId]) || 0), 0);
                    const rolls169 = Math.floor(totalLayers169 / (lsr.per || 5));
                    for (let i169 = 0; i169 < rolls169; i169++) {
                      const rr169 = (lsr.rate || 0) * (lsr.rateScale ? rateScaleOf(u, lsr.rateScale, lsr.rateScaleDiv) : 1);
                      if (rnd() < Math.max(0, Math.min(1, rr169))) {
                        const rv169 = pickTargets(foesOf(u), 1)[0];
                        if (rv169) {
                          hit(hitSrc, rv169, coefEff, hitKind, false, onHit, dealtDamage, isActiveDmg, undefined, fp, t.nameZh, isNativeDmg);
                          if (TRACE) lg(`　▸ ${u.nm} 主將重複觸發【${t.nameZh}】謀略傷害（敵全體長焰${totalLayers169}層/5=${rolls169}次骰, 第${i169 + 1}次命中）`);
                        }
                      }
                    }
                  }
                }
              }  // 批45 A: 群體(vs.length>1)額外記錄完整目標陣列; 批161: hitSrc(=leader若t0.srcWho:"leader", 否則=u)取代u作攻擊來源
            }
            if (t.extraHits) fireExtraHits(u, t, _mainHitTgt, alliesOf, foesOf, onHit, dealtDamage, _mainHitTgts);  // 批13: 多段傷害(兵刃+謀略雙段/主傷+補刀等); 批88: 補傳_mainHitTgts, 供eh.sameTargets(帷內擅權群體補刀候選池限縮)沿用
            // 批12 ModeF: 混亂下單體主動戰法目標改敵我不分(pickTargetChaos); 群體/AoE(who=enemy 全體/
            // n>1)維持 applyEffects 內部既有邏輯不變 —— 這裡傳入的 tgt 只影響「單體優先鎖定」分支,
            // 群體戰法本就走 pickTargets(enemies,...) 不受此參數影響(近似, 群體戰法混亂下仍只打敵方)。
            // 批12 ModeG: lockTarget 的 applyEffects 目標(單體效果destination)同樣改用鎖定目標
            // (與混亂互斥: lockTarget 戰法目前資料上未與 chaos 共存, 若未來衝突以 lockTarget 優先,
            // 因 lockTarget 語意更明確針對特定戰法設計)。
            // 批52g: effectsPerHit 已逐 hit 套過, 跳過二次
            // 批88(單體active戰法目標綁定根治, root cause見掣刀斫敵/振軍擊營/挾勢弄權全庫稽核):
            // 過去 cnt<=1(_mainHitTgt 已設定, 主coef段確實命中單體) 時, 這裡仍無條件重新呼叫
            // pickTargetChaos() 對 effects[] 獨立擲骰選標, 與主coef段命中的目標各自獨立、互不
            // 相關(3人隊實測約65-70%機率不同人, 見掣刀斫敵scratchpad/_engine_probe.js實測)。
            // 遊戲文本慣例「對敵單體造成傷害並使其X」的「其/該目標」幾乎總是回指主段命中的
            // 同一目標, 故改為: _mainHitTgt truthy 時直接沿用(不再重新擲骰), 只有 _mainHitTgt
            // 為 null(主coef段本身是群體/coef=0純狀態戰法/尚未命中單體)時才維持原
            // pickTargetChaos() 行為(含混亂敵我不分, 零回歸)。lockTarget 分支不變
            // (resolveLockedTarget 本身跨呼叫一致, 不受此問題影響)。個別效果若原文明確要求
            // 「另一名敵軍」等獨立於主目標的語意, 用e.independentTarget:true opt-out(見
            // applyEffects CTRL_K/hasEN 分支新增的 !e.independentTarget 判斷), 或沿用既有
            // e.randomTarget(兩者效果相同, 語意上independentTarget專指本次新預設的opt-out)。
            if (t.type === "active" && !t.effectsPerHit) applyEffects(u, t.lockTarget ? resolveLockedTarget(u, t0, foesOf(u)) : (_mainHitTgt || pickTargetChaos(u, alliesOf(u), foesOf(u))), t, alliesOf(u), foesOf(u), { mainHitTgts: _mainHitTgts });  // 批45 A: 傳入本次主coef段的群體目標陣列, 供 e.sameTargets 沿用
            else if (hasProxy) {
              // 批52i: 垂心萬物等 proxyNormal command —— fire 後套 effects(noHeal, heal 走 everyRound)
              applyEffects(u, pickTargetChaos(u, alliesOf(u), foesOf(u)), t, alliesOf(u), foesOf(u), { noHeal: true });
            }
            else if (t0.choices) {
              // 批27 B: command/passive 型戰法帶 choices —— 過去 pickChoice() 抽出的分支 t 只有
              // coef/extraHits 段會在上面被讀取套用, t.effects(分支自帶的效果, 如桃園結義三選一
              // 之一的heal)完全被憑空丟棄(見 engine_limitations.md §18a: applyEffects 對
              // command/passive 型戰法的呼叫管道是 applyPassives(), 讀的是 u.tactics 原始 t0,
              // 從未經過 pickChoice 解析)。此處補上: 只在 t0.choices 為真(=本次 t 是 choices
              // 合成視圖, 非 u.tactics 原始物件)時才呼叫 applyEffects(u, ..., t, ...) 套用分支的
              // effects, 且僅限於此(不對一般無choices的command/passive戰法重複套用——那些戰法
              // 的effects已由applyPassives()的prep/healOnly通道正確處理, 此處若無腦補上會造成
              // 雙重結算)。opt預設(noHeal:false, 未傳healOnly): 分支的heal效果視為「本次觸發的
              // 一次性治療」, 與applyPassives的healOnly常駐掃描是互斥的兩個通道: choices戰法的
              // t0.effects本身為空(內容全在choices[].effects裡), healOnly通道對空effects陣列
              // 天然no-op, 不會與此處重複治療。
              applyEffects(u, _mainHitTgt, t, alliesOf(u), foesOf(u), { mainHitTgts: _mainHitTgts });
            }
            // 批77: e.viaMainFire —— command/passive型戰法主coef段(上方)本次fire已成功時,
            // 補套「本應與coef共用同一次擲骰」的effects[]段(眾志成城heal, 見k==="heal"分支
            // opt.healOnly頂端e.viaMainFire skip的docstring)。只在effects[]內確實有標記
            // viaMainFire的效果時才呼叫(避免對全庫其餘command/passive戰法零回歸——它們的
            // effects[]沒有任何效果帶此旗標, some()恆false, 這個新分支對它們完全不觸發,
            // 與既有 hasProxy/t0.choices 兩個既有分支同層級但互斥條件不同, 三者不會同時為真:
            // 眾志成城無proxyNormal無choices)。opt.onlyViaMainFire限定只套用被標記的效果段
            // (見其定義); mainHitTgts沿用本次主coef段記錄(對稱其餘分支)。
            else if ((t0.type === "command" || t0.type === "passive") && (t.effects || []).some(e => e.viaMainFire)) {
              applyEffects(u, pickTargetChaos(u, alliesOf(u), foesOf(u)), t, alliesOf(u), foesOf(u), { onlyViaMainFire: true, mainHitTgts: _mainHitTgts });
            }
            };
            // 批164(禁近似戰役chunk6 pass2, 神機妙算A1): u._castCancelled —— activeFired(u)
            // 廣播期間, 若敵軍持有t.cancelActiveCast的反應式戰法(神機妙算)判定成功, 會在此
            // 呼叫前標記此旗標(見activeFiredFor()消費點)。標記後跳過fireTacticExec()本身
            // (coef/effects/extraHits皆不執行, 精確表達「令其發動失敗」)及下方recast掃描
            // (整手都沒發動效果, 無「再次發動一次」的基礎可言), 消費後立即清除旗標(u物件
            // 存活整場戰鬥, 不清除會誤傷下一次真正成功發動的主動戰法)。未被攔截(旗標
            // 為false/undefined)時完全維持原行為, 零回歸。
            if (u._castCancelled) {
              u._castCancelled = false;
              if (TRACE) lg(`　▸ ${u.nm}【${t0.nameZh}】發動被攔截, 未能結算`);
            } else {
              fireTacticExec();
              // 無雙CO批1新原語: recast —— t0(自身剛成功發動的主動戰法)有機率(scale可受屬性
              // 影響)在同回合再執行一次。掃描u身上所有戰法的effects, 每個k==="recast"效果各自
              // 獨立判定(e.when窗口如parity奇偶 + prob×scale機率, scale沿用resolveDur同一套
              // 「已滿級基礎值×scaleOf(caster,scale)」慣例, 非rateScaleOf), 命中則呼叫
              // fireTacticExec()重新完整結算一次(不重新擲骰fire/不重複cd與stack計數/不重新
              // 廣播activeFired)。刻意不在fireTacticExec內部呼叫本段recast掃描(即不遞迴檢查),
              // 防無限遞迴——recast觸發出的這次重新執行本身不會再次觸發任何recast判定(見
              // co_wushuang.json玉肌花貌_note/R20揭露)。只在t0.type==="active"時掃描(原文
              // 「自身發動主動戰法時」明確限定主動戰法, command/passive的常駐擲骰不算「發動」)。
              if (t0.type === "active") {
                for (const rt of u.tactics) {
                  for (const re of (rt.effects || [])) {
                    if (re.k === "recast") {
                      if (re.when && !roundOk({ when: re.when }, u.ownRound)) continue;
                      let p = re.prob ?? re.rate ?? 1;  // 英雄命世: recast 別名 prob←rate(周劭/沈姮)
                      if (re.scale) p = Math.max(0, Math.min(1, p * scaleOf(u, re.scale, re.scaleDiv)));
                      if (rnd() < p) {
                        if (TRACE) lg(`　▸ ${u.nm}〔${rt.nameZh}〕觸發recast機率(${Math.round(p * 100)}%)，再次發動【${t0.nameZh}】`);
                        fireTacticExec();
                      }
                    }
                  }
                }
              }
            }
          }
        }
        // 批52i: 普攻管線與 proxyNormal 共用 doNormalAttack(含連擊/everyN/突擊)
        if (!u.disarm) {
          if (TRACE) lg(`【${u.side}】${u.nm} 普通攻擊`);
          doNormalAttack(u, alliesOf(u), foesOf(u), onHit, dealtDamage, activeFired);
        } else if (TRACE) lg(`【${u.side}】${u.nm} 陷入繳械，無法普通攻擊`);
        // 批115: own_round行動結算尾 —— u這回合的完整行動(全部戰法派發+普通攻擊)已結束,
        // 讀取overflowStrike效果(見overflowStrikeFor()定義docstring), 對稱applyOwnTurnEffects
        // (行動前)但掛點相反, 置於decayDurations()之前(與doNormalAttack同屬「行動段」內)。
        overflowStrikeFor(u);
        // 時序重構(2026-07, user權威規則): 該單位行動後才持續-1(取代舊回合末全體tick())。
        // dotSettle()已在本單位行動前結算過掉血, 此處只負責持續回合數遞減/到期清除, 與
        // hitFlags(每輪節流)重置 —— 皆對「這一單位」而言, 於它自己這輪行動之後。
        u.decayDurations();
      }
      // 時序重構(2026-07)+時序一致化(2026-07 批次 A.2): 舊「for (const u of [...A,...B])
      // u.tick()」回合末全體同時結算已移除 —— DoT掉血已在上方行動迴圈內, 各單位輪到自己行動
      // 時由 dotSettle() 個別結算; 持續回合遞減已在各單位行動後由 decayDurations() 個別結算;
      // settle(猛毒疊層爆發/倒數)過去在此以「for (const u of [...A,...B]), 全局回合cadence」
      // 逐一結算, 本批已改為 settleTick(u)——於u(持有者/中毒目標)自己的行動輪、行動前結算
      // (比照dotSettle掛點, 見上方行動迴圈 applyOwnTurnEffects/settleTick 呼叫點), 此處全局
      // 迴圈已整段移除。
      CUR_PHASE = "broadcast"; CUR_ACTOR = null;  // 遊戲式戰報批: 本回合行動輪已結束, 之後的戰鬥結束判定訊息不屬於任何人的行動段
      // 批8: 殲滅(kill) —— ROUNDS 回合內一方全滅, 對比「判定勝」(打滿8回合按剩餘兵力比較)。
      // 批117: remainA/remainB —— 殲滅場的殲滅邊天然remainOf()=0(全員troop已<=0), 非殲滅邊
      // 為當下實際存活troop和, 供simulate()戰損比彙總(見simulate() exchange計算)。
      if (!A.some(u => u.alive)) { if (TRACE) lg(`〔戰鬥結束〕敵方【殲滅】我方，第${r}回合`); return { winner: "B", rounds: r, kill: true, remainA: remainOf(A), remainB: remainOf(B), stats: _statsReport() }; }
      if (!B.some(u => u.alive)) { if (TRACE) lg(`〔戰鬥結束〕我方【殲滅】敵方，第${r}回合`); return { winner: "A", rounds: r, kill: true, remainA: remainOf(A), remainB: remainOf(B), stats: _statsReport() }; }
    }
    const ta = remainOf(A), tb = remainOf(B);
    const winner = ta >= tb ? "A" : "B";
    if (TRACE) lg(`〔戰鬥結束〕【判定勝(剩餘兵力)】${winner === "A" ? "我方" : "敵方"}　我方剩餘${Math.round(ta)}　敵方剩餘${Math.round(tb)}`);
    return { winner, rounds: ROUNDS, kill: false, remainA: ta, remainB: tb, stats: _statsReport() };
  }

  function trace(POOL, teamA, teamB, troopA = null, troopB = null, bsA = null, bsB = null, eqA = null, eqB = null, addA = null, addB = null, inhA = null, inhB = null, scenario = null, campLvA = 0, campLvB = 0) {
    TRACE = []; CUR_R = 0; CUR_PHASE = "broadcast"; CUR_ACTOR = null;   // 跑一場並記錄事件日誌
    // 批107: trace()恆為單場診斷用途, collectStats:true零感知效能成本(相較聯賽simulate()動輒
    // 千萬場), 附加stats(對戰列表結構化統計)+TRACE文字尾部「═══ 對戰列表 ═══」區塊。
    const r = fight(POOL, teamA, troopA, teamB, troopB, bsA, bsB, eqA, eqB, addA, addB, inhA, inhB, scenario, campLvA, campLvB, true);
    const log = TRACE; TRACE = null;
    // 遊戲式戰報批: 從log(單一事實來源, 每單位行動輪起點的etype:"start"事件)派生
    // roundOrder[r]=[依序單位名](需求2: 左側行動順序欄)與statsSnapshot[r][unit]=素質快照
    // (需求3), 不在fight()內部另存一份平行狀態(避免兩份資料日後互相漂移)。向後相容: log本身
    // 結構不變(仍是陣列, 僅每筆多了幾個欄位), 舊渲染端(如只讀.t/.r的呼叫端)不受影響。
    const roundOrder = {}, statsSnapshot = {};
    for (const e of log) {
      if (e.etype === "start" && e.actor != null) {
        (roundOrder[e.r] || (roundOrder[e.r] = [])).push(e.actor);
        if (e.stats) (statsSnapshot[e.r] || (statsSnapshot[e.r] = {}))[e.actor] = e.stats;
      }
    }
    return { ...r, log, roundOrder, statsSnapshot };
  }
  // 批107: opt.collectStats(可選, 尾端新增第18參, 向後相容既有全部呼叫點——既有呼叫端如
  // matchmaker.js/gen_ladder_report.js等聯賽批量呼叫皆未傳此參數, 預設undefined/false, 零
  // 額外開銷) —— true時額外累積N場per單位per來源統計並取平均, 供跟遊戲單場對照或看期望值
  // (見batch107效能量測: 1000場開關耗時差)。
  function simulate(POOL, teamA, teamB, n = 2000, troopA = null, troopB = null, bsA = null, bsB = null, eqA = null, eqB = null, addA = null, addB = null, inhA = null, inhB = null, scenario = null, campLvA = 0, campLvB = 0, opt = {}) {
    let a = 0, rs = 0, killA = 0, killB = 0;          // 批8: 殲滅(kill) vs 判定勝(8回合打滿按剩餘兵力) 分開統計
    // 批117: 戰損比一級指標(user判準: 「幻神的意思當然是戰損比優秀」——幻神vs一般T0的區別是
    // 交換比, 非單純名次) —— remainASum/remainBSum逐場累加fight()回傳的remainA/remainB(各邊
    // 存活troop和, 殲滅時該邊天然0), 取平均avgRemainA/avgRemainB。起始兵力=隊伍人數×
    // START_TROOP(讀模組常數×實際傳入的teamA/teamB長度, 不硬編30000——Unit建構子恆以
    // START_TROOP起始, 見fight()內 new Unit(...) 呼叫, 全部n場對同一組teamA/teamB恆定不變)。
    let remainASum = 0, remainBSum = 0;
    const startTroopA = teamA.length * START_TROOP, startTroopB = teamB.length * START_TROOP;
    const collectStats = !!opt.collectStats;
    // 統計累積: Map<單位名, Map<來源tag, {fires,dmg,heal}>> —— 以「單位名」而非side分組(A/B
    // 陣營每場對局身分固定不變, 名字即唯一鍵), 逐場加總後除以n取平均(見迴圈尾端)。
    const statAcc = collectStats ? new Map() : null;
    for (let i = 0; i < n; i++) {
      const r = fight(POOL, teamA, troopA, teamB, troopB, bsA, bsB, eqA, eqB, addA, addB, inhA, inhB, scenario, campLvA, campLvB, collectStats);
      if (r.winner === "A") { a++; if (r.kill) killA++; } else if (r.kill) killB++;
      rs += r.rounds;
      remainASum += r.remainA; remainBSum += r.remainB;
      if (collectStats && r.stats) {
        for (const rep of r.stats) {
          let m = statAcc.get(rep.name);
          if (!m) { m = new Map(); statAcc.set(rep.name, m); }
          for (const row of rep.rows) {
            let acc = m.get(row.tag);
            if (!acc) { acc = { fires: 0, dmg: 0, heal: 0 }; m.set(row.tag, acc); }
            acc.fires += row.fires; acc.dmg += row.dmg; acc.heal += row.heal;
          }
        }
      }
    }
    // 批117: avgRemainA/avgRemainB(平均剩兵) → lossA/lossB(起始-平均剩兵, 起始讀實際值非硬編)
    // → exchange=lossB/lossA(我方視角: 敵損/我損, >1=賺; 防除零用Math.max(lossA,1)墊底分母
    // ——我方零損失時分母改用1兵而非0, 避免Infinity/NaN污染輸出JSON, 且lossB>0時仍能得到一個
    // 夠大的有限數值正確反映「近乎完美交換」)。
    const avgRemainA = remainASum / n, avgRemainB = remainBSum / n;
    const lossA = startTroopA - avgRemainA, lossB = startTroopB - avgRemainB;
    const exchange = lossB / Math.max(lossA, 1);
    const out = {
      winA: +(a / n).toFixed(3), winB: +(1 - a / n).toFixed(3), rounds: +(rs / n).toFixed(1),
      killRate: +((killA + killB) / n).toFixed(3), killA: +(killA / n).toFixed(3), killB: +(killB / n).toFixed(3),
      judgeA: +((a - killA) / n).toFixed(3), judgeB: +((n - a - killB) / n).toFixed(3),  // 判定勝(剩餘兵力比較, 非殲滅)分邊統計
      avgRemainA: +avgRemainA.toFixed(1), avgRemainB: +avgRemainB.toFixed(1),           // 批117: 平均剩兵(雙方)
      lossA: +lossA.toFixed(1), lossB: +lossB.toFixed(1),                               // 批117: 平均損兵(雙方, 起始-平均剩兵)
      exchange: +exchange.toFixed(3),                                                   // 批117: 我方視角戰損比=敵損/我損, >1=賺
    };
    if (collectStats) {
      out.avgStats = [...statAcc.entries()].map(([name, m]) => ({
        name,
        rows: [...m.entries()].map(([tag, acc]) => ({
          tag, fires: +(acc.fires / n).toFixed(2), dmg: +(acc.dmg / n).toFixed(1), heal: +(acc.heal / n).toFixed(1),
        })),
      }));
    }
    return out;
  }

  function score(POOL, team, troop) {
    troop = troop || teamTroop(POOL, team);
    const g = team.map(n => POOL[n]);
    const attr = g.reduce((s, x) => s + (Math.max(x.base.force, x.base.intel) + x.base.command + x.base.speed) * aptPct(x, troop), 0);
    const kinds = new Set();
    for (const x of g) if (x.tactic) { kinds.add(x.tactic.type); for (const e of x.tactic.effects) kinds.add(e.k); }
    const aptBonus = Math.round(g.reduce((s, x) => s + aptPct(x, troop), 0) / 3 * 80);
    const sameFac = new Set(g.map(x => x.faction)).size === 1 ? 40 : 0;
    return Math.round(attr / 3 + kinds.size * 25 + aptBonus + sameFac);
  }
  const baseName = n => n.replace("SP ", "").replace("SP", "");
  function recommend(POOL, { pool, k = 3, top = 8 } = {}) {
    const names = pool || Object.keys(POOL), out = [];
    for (let i = 0; i < names.length; i++) for (let j = i + 1; j < names.length; j++) for (let l = j + 1; l < names.length; l++) {
      const c = [names[i], names[j], names[l]];
      if (new Set(c.map(baseName)).size < 3) continue;
      out.push(c);
    }
    out.sort((a, b) => score(POOL, b) - score(POOL, a));
    return out.slice(0, top).map(c => [c, score(POOL, c), teamTroop(POOL, c)]);
  }

  const API = { buildPool, simulate, trace, score, recommend, fight, teamTroop, aptPct, bestTroop, TROOPS,
    defaultBingshu, activeBonds, seasonModsFor, mainByCat: () => MAIN_BY_CAT, subByCat: () => SUB_BY_CAT, bingshu: () => BINGSHU,
    bonds: () => BONDS, equips: () => EQUIPS,
    Unit, hit, damage, pickTarget, pickTargets, pickTargetChaos, resolveLockedTarget, applyEffects, roundOk, fireExtraHits,
    hpOk, targetHas, dispelUnit, pickChoice, pickByCriterion, settleTick, countEnemyCmdPassive,
    resolveDur, selfAllyRankOk, doNormalAttack,
    fireLiWeiChengdi, expireTimedBlocks, fireContestPre, pickRandomN, scaleOf, rateScaleOf,
    rollShieldCtrlImmune, resolvePendingShieldStrike, resolveArmedWatch, fireSettleBurst,
    rollNextCtrlImmune, rollCtrlImmuneGate, rollAutoUndispel, applyTeamSplit, dealtHealFor, setFightCtxForTest,
    resolveEnemyLeaderAction, scaleCompareOf,
    applyControlDur, collectDebuffTokens, ctrlNotUD,
    buffedFor, healedFor, lockedScaleOf, lockedRateScaleOf, warmPrepScaleLocks };  // 批113: lockedScaleOf(過去未匯出)/lockedRateScaleOf/warmPrepScaleLocks供測試腳本直接驗證權僭九鼎prep鎖定(e.scaleAtPrep)機制, 同sgz.py locked_scale_of/locked_rate_scale_of/warm_prep_scale_locks(模組層級函式向來可直接呼叫)直接測  // 批64: buffedFor/healedFor供parity測試腳本直接驗證on:"buffed"事件(奉令平虜extendBuff延長/counterEvery計數/onEveryN套用)與on:"healed"的e.maxPerRound每回合N次上限(離月C8修正), 同sgz.py buffed_for/healed_for(模組層級函式向來可直接呼叫)直接測  // 批63: applyControlDur/collectDebuffTokens/ctrlNotUD供測試腳本直接驗證控制狀態per-instance結構重構(gate通過才roll全新覆蓋/transferDebuff排除undispellable候選/逐欄位undispellable查詢, 同sgz.py apply_control_dur/collect_debuff_tokens/ctrl_not_ud直接測); 批62: resolveEnemyLeaderAction供測試腳本直接驗證威武並昭「敵軍主將行動前」時點+3次獨立判定統計+minSpeed(ifStatCompare)選標(同sgz.py resolve_enemy_leader_action直接測); scaleCompareOf(批I既有函式, 過去未匯出)本批一併補上供parity腳本直接呼叫同一條「雙方屬性差值縮放」公式比對  // 批16 新原語供測試腳本直接驗證內部機制(同 sgz.py 直接測 Unit/hit); 批45 C: pickByCriterion供測試腳本直接驗證targetSel(如maxTroop)選標方向; 時序一致化(2026-07批次)A.2: settleTick供測試腳本直接驗證settle倒數/爆發邏輯(對稱sgz.py settle_tick); 無雙CO批1: resolveDur供測試腳本直接驗證extendDur機率延長機制(同sgz.py resolve_dur直接測); 無雙CO批2: selfAllyRankOk供測試腳本直接驗證ifSelfAllyRank比較邏輯, doNormalAttack供測試腳本直接驗證untargetable普攻選標排除(同sgz.py resolve_dur/self_ally_rank_ok/do_normal_attack直接測); 無雙CO批3: fireLiWeiChengdi/expireTimedBlocks供測試腳本直接驗證立魏稱帝結算/計時型格擋清理(同sgz.py fire_li_wei_chengdi/expire_timed_blocks直接測); 無雙CO批4: fireContestPre/pickRandomN供測試腳本直接驗證堅強之花角力級聯/隨機N選抽樣(同sgz.py fire_contest_pre/pick_random_n直接測), scaleOf供測試腳本直接驗證縮放係數(過去批次皆用已知公式手算比對值, 本批新增直接匯出供更精確驗證); 無雙CO批5: rollShieldCtrlImmune/resolvePendingShieldStrike供測試腳本直接驗證伏盾反攻shieldCtrlImmune機率免疫/ifShieldSurvives延遲反擊(同sgz.py roll_shield_ctrl_immune/resolve_pending_shield_strike直接測); 批59: rateScaleOf(獨立於scaleOf的機率縮放曲線, 見其定義處docstring)供測試腳本直接驗證機率閘門縮放公式(對稱scaleOf既有匯出理由), sgz.py rate_scale_of本為模組層級函式向來可直接呼叫, engine.js過去無對應匯出, 本批補上使雙引擎parity測試腳本皆可直接呼叫同一條公式函式比對; 批61: rollNextCtrlImmune/rollCtrlImmuneGate/rollAutoUndispel/applyTeamSplit/dealtHealFor供測試腳本直接驗證以逸待勞ctrlImmuneChance一次性機率控制免疫/功不唐捐autoUndispel施加時機率標記不可驅散/義心昭烈teamDamageSplit團隊傷害分攤與dealtHeal caster-framed治療事件(同sgz.py roll_next_ctrl_immune/roll_ctrl_immune_gate/roll_auto_undispel/apply_team_split/dealt_heal_for直接測)
  if (typeof module !== "undefined" && module.exports) module.exports = API;
  root.SGZ = API;
})(typeof globalThis !== "undefined" ? globalThis : this);
