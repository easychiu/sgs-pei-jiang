"use strict";
// 批51: 全池聯賽制武將評分 —— 離線 Node 管線(不在瀏覽器執行)。
// 批52: 客串評分修正 —— 批51診斷: anchor-primary(武將分只算自己當隊長那隊的勝率)系統性低估
// 輔助/治療核。原因是 matchmaker 決選管線的 anchor 隊隊友是「該anchor視角下的最佳搭子」,
// 對治療/謀士這類「自己當隊長時發揮有限、但塞進別人的攻擊隊才強」的武將並不公平——批51雖已
// 設計 guestWinRate 欄位, 但客串隊來源僅「湊巧被其他anchor選中當隊友」, 實測全池193名中只有
// 43名有任何客串出場record(guestMatches>0), 其餘(含華佗/賈詡/呂布/郭嘉等)guestWinRate皆為
// null——客串樣本太稀疏, 形同虛設。本批新增「主動建客串隊」: 對每位武將明確嘗試塞入強力
// 主將隊, 用同一套決選比較(主將排列×兵種雙方案×傳承戰法貪心)產生一支專屬客串隊, 不再被動
// 依賴「湊巧被選中」。詳見下方 buildGuestTeams。
//
// 四階段:
//   A) 建隊池 —— 對全部 193 名武將(POOL 全池, buildPool 已排除無效卡, 見下方查證註解)各跑
//      matchmaker 決選管線(複用 docs/matchmaker.js, 直接 Node require, 不碰引擎/戰鬥數學),
//      每將取 top-2 隊, 同隊(依 sorted 武將名 key)去重合併。
//   A2) 建客串隊(批52新增) —— 對每位武將M, 從隊池取mmWin最高的N個「強力方陣」當候選主將隊,
//      各自嘗試「M頂替一個副將位」, 用同一套決選比較(主將排列×兵種雙方案×傳承戰法)選出M的
//      最佳客串隊, 取分數最高的一隊併入隊池(去重: 若巧合等於既有隊, 只補記sourceAnchors)。
//   A3) 三幻神絕對基準注入(批101新增) —— 把 docs/app.js META_T0_TEAMS(遊戲公認T0強隊: 皇馬槍/
//      富貴騎/法官盾, meta定稿三將+兵種+傳承)當「固定隊」塞進隊池, 標記 fixed:true+label,
//      去重時meta配置優先覆寫(見 injectFixedTeams)。用途: 外部真實基準錨點, 供異常偵測——
//      這三隊理論上應在全池聯賽勝率名列前茅, 若明顯偏低即管線systematic bias警訊。
//   B0) 建構固定參考隊 gauntlet(批143新增, 取代舊「隨機K個池內對手」) —— user裁決
//      2026-07-30「先把網頁推薦的T0跟幻神隊伍 當作你的天梯對戰參考隊伍」: 自建隊(anchor/guest)
//      品質不可信(matchmaker決選管線的主將/兵書挑選已實錘系統性偏誤), 聯賽評分基準改為「vs
//      固定參考隊集」而非「vs隨機抽樣的自建隊」。參考隊來源=scratchpad/meta_t0_teams.js
//      loadAllFixedTeams()(四幻神user校正定稿 + sgsdeck站版T0全套), 每個cfg視為獨立參考隊
//      (不依成員名單去重——同名單不同配書如「富貴騎」/「富貴騎site」仍是2個獨立參考點, user
//      裁決保留兩者: 「配置不同=不同參考點」), 過濾成員名單有人不在POOL的參考隊(見
//      buildRefGauntlet+meta_t0_teams.js批143新增的filterFixedTeamsByPool)。詳見 buildRefGauntlet。
//   B) 聯賽(批143改造) —— 隊池內每一隊 vs 全部可用參考隊(gauntlet, 非隨機抽樣), 每對局 n=150
//      模擬, 用 SGZ.simulate 真實對戰(非啟發式), 統計場次加權勝率。池內若有隊本身即某參考隊
//      (同teamKey, 因A3已把參考隊注入池中當challenger)則對gauntlet評分時跳過該筆自打, 分母
//      對應減一。詳見 runLeague。
//   C) 評分 —— 武將分 = combine(anchorWinRate, guestWinRate), 取兩者較高者(該將「最強表現」,
//      無論是當隊長或當客串), 樣本量不足時退回可用的那個。詳見 aggregateGeneralScore。批143後
//      anchorWinRate/guestWinRate的分母對象已從「隨機K個池內對手」變成「全部參考隊gauntlet」,
//      評分方法論(取max)本身不變, 但數字與批143前的ratings.json不可直接比較(見metadata註記)。
//
// 查證(2026-07-09): raw docs/data/generals.json 193 筆, SGZ.buildPool 後 POOL 仍為 193 筆
// (Object.keys(POOL).length === 193, 逐一比對 generals.json 每筆 name 均在 POOL 內), 故本批
// 「全池」= Object.keys(POOL) 全部 193 名, 無需額外過濾 type:none(那是戰法層級欄位, 非武將
// 層級, 武將本身沒有「無效卡」的概念殘留在 buildPool 輸出)。
//
// 可重現性: SGZ.simulate 內部戰鬥擲骰用裸 Math.random()(非參數化種子), 為讓「隊伍選誰當對手」
// 與「戰鬥本身的隨機性」兩者都可重現, 本腳本啟動時整體 monkey-patch globalThis.Math.random 為
// mulberry32 固定種子 PRNG(僅本離線 Node 進程內生效, 不影響瀏覽器端 app.js/engine.js 本體)。
//
// 用法: node docs/league.js [--gen=N] [--n=N] [--topPerGeneral=N] [--seed=N] [--quick]
//   [--guestCand=N] [--guestComboN=N] [--out=path] [--refN=N]
//   --quick: 大幅縮小規模的煙霧測試模式(供開發驗證管線正確性, 非正式評分產出)。
//   --out: 輸出路徑覆寫(預設 docs/data/ratings.json 或 --quick 時 docs/data/ratings.quick.json)。
//   批101新增, 供驗證/測試時導到 scratchpad/ 之類的路徑, 避免蓋掉正式產物。
//   --refN: 參考隊gauntlet大小覆寫(預設: 正式模式用全部可用參考隊, --quick用前6支), 供測試時
//   進一步縮小/放大gauntlet規模。批143新增。
//   批143移除 --k(舊「每隊vs K個隨機池內對手」參數)——聯賽對手抽樣已改為固定參考隊gauntlet
//   (全部可用參考隊, 非隨機抽樣), K已無意義, 見下方 buildRefGauntlet/runLeague。
const fs = require("fs");
const path = require("path");
const { loadMetaT0Teams, loadAllFixedTeams, paramsForFixedTeam, filterFixedTeamsByPool } = require(path.join(__dirname, "..", "scratchpad", "meta_t0_teams.js"));  // 批116: 全套注入; 批120: 固定隊實戰兵書; 批143: 過濾工具(gauntlet建構用)

// ---- 參數(可由 CLI 覆寫) ----
const ARGS = process.argv.slice(2).reduce((a, s) => {
  const m = s.match(/^--([\w]+)(?:=(.*))?$/);
  if (m) a[m[1]] = m[2] === undefined ? true : m[2];
  return a;
}, {});
const QUICK = !!ARGS.quick;
const SEED = ARGS.seed ? +ARGS.seed : 20260709;                 // 固定亂數種子(對稱本專案批50慣例日期式種子)
const TOP_PER_GENERAL = ARGS.topPerGeneral ? +ARGS.topPerGeneral : (QUICK ? 1 : 2);   // 每將取top-N隊
const LEAGUE_N = ARGS.n ? +ARGS.n : (QUICK ? 20 : 150);          // 每對局模擬局數
const REF_N_OVERRIDE = ARGS.refN ? +ARGS.refN : null;            // 批143: gauntlet大小手動覆寫(測試用)
const GEN_LIMIT = ARGS.gen ? +ARGS.gen : (QUICK ? 12 : Infinity); // 建隊池只處理前N名武將(quick模式用)
// 建隊管線參數(批48-49精算決選的縮小版——全池跑193次, 精度可略降但需守住「找得到能打的隊」)
const MM_OPTS = QUICK
  ? { stage1Limit: 60, stage2Keep: 4, stage2N: 24, stage3N: 40, comboN: 24, topOut: TOP_PER_GENERAL }
  : { stage1Limit: 100, stage2Keep: 5, stage2N: 40, stage3N: 100, comboN: 40, topOut: TOP_PER_GENERAL };
// 批52: 客串隊建構參數 —— 每位武將嘗試頂替進前 GUEST_CAND_ANCHORS 名「最強方陣」(依 stage A
// 決選 mmWin 排序)當候選, 用 GUEST_COMBO_N 樣本數的組合比較(主將排列×兵種雙方案)選最佳客串隊。
const GUEST_CAND_ANCHORS = ARGS.guestCand ? +ARGS.guestCand : (QUICK ? 3 : 6);
const GUEST_COMBO_N = ARGS.guestComboN ? +ARGS.guestComboN : (QUICK ? 16 : 30);
// 批101: 輸出路徑覆寫(供驗證/測試用, 不干擾正式跑的預設路徑 docs/data/ratings(.quick).json)。
const OUT_OVERRIDE = ARGS.out ? path.resolve(String(ARGS.out)) : null;

// ---- 可重現亂數: mulberry32(對稱 scratchpad/funnel_validate.js 批50既有做法) ----
function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6D2B79F5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rng = mulberry32(SEED);
Math.random = rng;   // 全局覆寫: 整條管線(matchmaker模擬+聯賽配對+聯賽模擬)皆可重現。僅限本離線 Node 進程。

const { loadCtx } = require(path.join(__dirname, "..", "scratchpad", "mm_harness.js"));
const ctx = loadCtx();
const { SGZ, Matchmaker, POOL } = ctx;

function log(msg) { console.log(`[${new Date().toISOString().slice(11, 19)}] ${msg}`); }
function fmtMs(ms) { const s = ms / 1000; return s < 60 ? `${s.toFixed(1)}s` : `${(s / 60).toFixed(1)}min`; }

// ---- A. 建隊池 ----
// 每位武將呼叫 Matchmaker.run 拿 top-N 隊, 隊伍以「排序後武將名陣列」當 key 去重(不同 anchor
// 可能收斂到同一隊, 如張飛跑出的第2隊剛好是呂布的第1隊)。去重後保留：teamKey -> {team(原順序,
// 第一人為主將), troop, bs, inh, ad, win(對gauntlet的決選勝率, 僅供debug參考不是聯賽分數),
// sourceAnchors(哪些anchor產出過這隊, 供debug)}。
async function buildTeamPool() {
  const allNames = Object.keys(POOL);
  const names = GEN_LIMIT === Infinity ? allNames : allNames.slice(0, GEN_LIMIT);
  log(`A. 建隊池開始 — ${names.length}名武將 × top-${TOP_PER_GENERAL}隊, 參數=${JSON.stringify(MM_OPTS)}`);
  const teamMap = new Map();      // teamKey -> team record
  const perGeneralTeams = {};     // generalName -> [teamKey,...]（該將入選的隊, 供評分階段anchor/客串判定）
  const t0 = Date.now();
  let errCount = 0;
  for (let i = 0; i < names.length; i++) {
    const anchorName = names[i];
    perGeneralTeams[anchorName] = perGeneralTeams[anchorName] || [];
    try {
      const res = await Matchmaker.run(ctx, anchorName, MM_OPTS);
      for (const r of res.top) {
        const teamKey = r.team.slice().sort().join("|");
        if (!teamMap.has(teamKey)) {
          // 批51: Matchmaker.run 的結果不含 eq(決選管線本身不配裝備, defaultParamsFor 的
          // eq 恆為 names.map(()=>[])——空陣列), 這裡明確補上對稱值, 避免誤用 ad 佔位造成
          // simulate 的裝備參數與加點參數混淆(曾在草稿中誤寫 recA.ad.map(()=>[]), 已修正)。
          teamMap.set(teamKey, {
            team: r.team, troop: r.troop, bs: r.bs, eq: r.team.map(() => []), inh: r.inh, ad: r.ad,
            mmWin: r.win, sourceAnchors: [],
          });
        }
        teamMap.get(teamKey).sourceAnchors.push(anchorName);
        for (const member of r.team) {
          perGeneralTeams[member] = perGeneralTeams[member] || [];
          if (!perGeneralTeams[member].includes(teamKey)) perGeneralTeams[member].push(teamKey);
        }
      }
    } catch (e) {
      errCount++;
      log(`  [WARN] ${anchorName} matchmaker失敗, 跳過: ${e.message}`);
    }
    if ((i + 1) % 10 === 0 || i === names.length - 1) {
      const elapsed = Date.now() - t0;
      const etaMs = (elapsed / (i + 1)) * (names.length - i - 1);
      log(`  進度 ${i + 1}/${names.length} — 已花 ${fmtMs(elapsed)}, 預估剩餘 ${fmtMs(etaMs)}, 隊池目前 ${teamMap.size} 隊`);
    }
  }
  log(`A. 建隊池完成 — ${teamMap.size} 隊(去重後), 耗時 ${fmtMs(Date.now() - t0)}, 失敗 ${errCount} 名`);
  return { teamMap, perGeneralTeams };
}

// ---- A2. 建客串隊(批52新增) ----
// 動機: 批51的客串樣本純粹「湊巧被其他anchor選中當隊友」, 193名中僅43名有任何客串record——
// 對治療/謀士類(自己當隊長時發揮有限, 塞進別人的強力輸出隊才強)完全失效(如華佗0客串場次)。
// 本函式對每位武將M主動嘗試「頂替進強力方陣」, 不再被動等待被選中。
//
// 做法: 取隊池中 mmWin(決選階段對gauntlet勝率)最高的方陣, 依序嘗試 GUEST_CAND_ANCHORS 個
// (跳過與M同源SP/本體撞名的方陣, 見 baseOf), 對每個候選方陣分別嘗試「M頂替副將位1」與「M頂替
// 副將位2」兩種頂替, 用與 matchmaker stage3 相同的組合比較(leaderPermutations×top2Troops→
// pickInheritTactics→vsGauntletWinRate小樣本)算出該候選客串隊的實力分, 取全部候選中分數最高
// 的一隊當M的客串隊, 併入 teamMap(去重: 若該隊組合恰好已存在於隊池, 只需標記M入selection,
// 不重複建隊——這種情況下該隊在聯賽的角色照舊, M透過 perGeneralTeams 掛勾即可分到客串場次)。
//
// 成本控制: 只取「單一最佳」客串隊(不像anchor隊取top-2), 且用小樣本(GUEST_COMBO_N)組合比較
// (同 matchmaker stage3 comboN 用途, 只是這裡的候選數少很多, 不需要 stage1/stage2 篩選——
// 候選方陣本身已是全池最強隊, 不需要再從193^2組合中海選)。
function baseOf(n) { return (n || "").replace(/^SP\s*/, ""); }

async function buildGuestTeams(teamMap, perGeneralTeams) {
  const { POOL, BONDS, TAC_DATA, TAC_TIER, NONEQUIP, scenario } = ctx;
  const allNames = Object.keys(POOL);
  const names = GEN_LIMIT === Infinity ? allNames : allNames.slice(0, GEN_LIMIT);
  const gauntlet = Matchmaker.buildGauntlet(POOL);

  // 強力方陣候選池: 依 mmWin 降冪排序, 供每位武將依序嘗試頂替(跳過撞名者各自往下取)。
  const strongSquads = Array.from(teamMap.values()).slice().sort((a, b) => b.mmWin - a.mmWin);

  log(`A2. 建客串隊開始 — ${names.length}名武將 × 前${GUEST_CAND_ANCHORS}強方陣候選, comboN=${GUEST_COMBO_N}`);
  const t0 = Date.now();
  let addedNew = 0, mergedExisting = 0, skipped = 0;

  for (let i = 0; i < names.length; i++) {
    const m = names[i];
    const mBase = baseOf(m);
    let bestCand = null;   // {team, troop, inh, params, win, teamKey}
    let tried = 0;
    for (const squad of strongSquads) {
      if (tried >= GUEST_CAND_ANCHORS) break;
      const squadBases = squad.team.map(baseOf);
      if (squadBases.includes(mBase)) continue;               // M自己(或其SP/本體)已在此方陣, 跳過
      tried++;
      // 對兩個副將位(index1/index2)各嘗試一次頂替, 主將位保留給方陣原主將(該方陣之所以強,
      // 主將位的統領/主動戰法安排通常已對其量身優化, 用heuristicScore粗評兩個頂替位何者較優,
      // 避免每個候選都跑2次完整組合比較(2倍成本)。
      const anchor = POOL[squad.team[0]];
      const cand1 = POOL[squad.team[1]], cand2 = POOL[squad.team[2]];
      const scoreReplace1 = Matchmaker.heuristicScore(POOL, BONDS, anchor, POOL[m], cand2);   // M替掉位1
      const scoreReplace2 = Matchmaker.heuristicScore(POOL, BONDS, anchor, cand1, POOL[m]);   // M替掉位2
      const candTeam = scoreReplace1 >= scoreReplace2
        ? [squad.team[0], m, squad.team[2]]
        : [squad.team[0], squad.team[1], m];

      // 組合比較: 主將排列(語意過濾)×兵種雙方案, 各跑小樣本, 取最佳配置(同 matchmaker stage3)。
      const leaderPerms = Matchmaker.leaderPermutations(POOL, candTeam);
      for (const perm of leaderPerms) {
        const troops2 = Matchmaker.top2Troops(POOL, perm);
        for (const troop of troops2) {
          const factions = perm.map(n => POOL[n] && POOL[n].faction);
          const inh = Matchmaker.pickInheritTactics(POOL, TAC_DATA, TAC_TIER, NONEQUIP, perm, troop, factions);
          const params = Matchmaker.defaultParamsFor(POOL, perm);
          params.inh = inh;
          const win = Matchmaker.vsGauntletWinRate(POOL, perm, params, gauntlet, GUEST_COMBO_N, scenario, troop);
          if (!bestCand || win > bestCand.win) bestCand = { team: perm, troop, inh, params, win };
        }
      }
    }

    if (!bestCand) { skipped++; continue; }   // 找不到不撞名的候選方陣(極端情況, 如全池同源撞名), 略過
    const teamKey = bestCand.team.slice().sort().join("|");
    if (!teamMap.has(teamKey)) {
      teamMap.set(teamKey, {
        team: bestCand.team, troop: bestCand.troop, bs: bestCand.params.bs,
        eq: bestCand.team.map(() => []), inh: bestCand.inh, ad: bestCand.params.ad,
        mmWin: bestCand.win, sourceAnchors: [], isGuestBuilt: true,
      });
      addedNew++;
    } else {
      mergedExisting++;   // 巧合已存在於隊池(如兩位武將客串出同一隊), 沿用既有隊記錄即可
    }
    for (const member of bestCand.team) {
      perGeneralTeams[member] = perGeneralTeams[member] || [];
      if (!perGeneralTeams[member].includes(teamKey)) perGeneralTeams[member].push(teamKey);
    }
    if ((i + 1) % 20 === 0 || i === names.length - 1) {
      const elapsed = Date.now() - t0;
      const etaMs = (elapsed / (i + 1)) * (names.length - i - 1);
      log(`  進度 ${i + 1}/${names.length} — 已花 ${fmtMs(elapsed)}, 預估剩餘 ${fmtMs(etaMs)}, 隊池目前 ${teamMap.size} 隊`);
    }
  }
  log(`A2. 建客串隊完成 — 新增${addedNew}隊/併入既有${mergedExisting}隊/略過${skipped}名, 隊池共${teamMap.size}隊, 耗時 ${fmtMs(Date.now() - t0)}`);
  return { teamMap, perGeneralTeams };
}

// ---- A3. 三幻神絕對基準注入(批101 user裁決: 遊戲公認三大強隊當錨, 異常好抓) ----
// 動機: 隊池全部由 matchmaker 決選/客串建構管線「算出來」, 缺一個外部真實錨點——若管線某處
// 迴歸(如批52客串評分修正前的低估問題), 全池排名仍可能自洽但整體偏移而不自知。皇馬槍/富貴騎/
// 法官盾是遊戲內玩家公認的當前環境 T0 強隊(docs/app.js META_T0_TEAMS, 三將+兵種+傳承皆為user
// 校正過的meta定稿), 把這三隊也當「隊」塞進聯賽隊池、用同一套 SGZ.simulate 跟其餘所有隊互打,
// 若這三隊的聯賽勝率明顯不在頂層(理論上應該是全池數一數二), 即是管線systematic bias的警訊,
// 比單看武將排名分布更容易抓到異常(遊戲已驗證的強度基準 vs 管線算出的強度基準, 兩者對照)。
//
// 配置來源: meta定稿inh(user校正, 非pickInheritTactics算出來的)+defaultParamsFor的bs/eq/ad(與
// 隊池其餘隊伍同一套「兵書依定位選學派+滿紅」預設, 保持公平比較基準一致)。標記 fixed:true +
// label(如"三幻神·皇馬槍"), 供 aggregateGeneralScore 寫入 teamsOut 供報告頁識別(見該函式)。
//
// 去重規則: teamKey(=三將姓名排序後join)若與隊池既有隊(matchmaker巧合算出同一組三人)相同,
// meta配置優先覆寫(troop/bs/inh/ad全部改用meta定稿)——但保留原本的 sourceAnchors(避免抹除
// 「某將自己當隊長跑出這隊」的anchor歸屬, 影響該將的anchor/guest評分歸類)。
function injectFixedTeams(ctx, teamMap, perGeneralTeams) {
  const { POOL, Matchmaker } = ctx;
  let metaTeams;
  try {
    metaTeams = loadAllFixedTeams();  // 批116: 四幻神+sgsdeck T0全套(user令「都新增進去」), 缺將隊下方既有WARN過濾
  } catch (e) {
    log(`  [WARN] 三幻神權威配置讀取失敗(docs/app.js), 略過固定隊注入: ${e.message}`);
    return [];
  }

  // 批120修正: teamKey(=姓名排序join)碰撞合併問題 —— 四幻神(皇馬槍/富貴騎/法官盾/拒馬弓)偶爾
  // 與sgsdeck站版隊(T0·xxx)剛好是同一組3人(如皇馬槍/T0·皇馬槍site/T0·皇馬騎皆SP馬超+SP皇甫嵩+
  // 許攸; 富貴騎/T0·富貴騎site/T0·飛熊魏法騎皆SP荀彧+SP郭嘉+賈詡)。批120前bs=defaultParamsFor
  // 對這類碰撞完全無感(同名單必產生同一份預設bs, 誰蓋誰都一樣), 但批120起改用cfg.members[].bs
  // 後, 不同cfg對同一組人可能給出「不同的自訂兵書」——實測發現原本「後處理者整包覆寫」的寫法會
  // 讓「無兵書資料的T0·飛熊魏法騎(晚處理)」整個蓋掉「已解析好實戰兵書的富貴騎(早處理)」, 白做工。
  // 修法: 先分組(依teamKey), 組內逐「成員姓名」merge bs(取該teamKey群組內第一個提供非null bs的
  // cfg——四幻神原生cfg(key不含"T0·"前綴)在Object.entries順序上必然早於loadAllFixedTeams()後補
  // 的站版cfg, 天然取得優先權；同時亦能讓「四幻神原生cfg沒給的成員」被其他站版變體的實測資料
  // 補齊, 例如皇馬槍原生只給了SP皇甫嵩的書, 但T0·皇馬騎的許攸/SP馬超實戰配書可以順勢補上)。
  // team/troop/inh/label等結構性欄位仍以該teamKey群組內「第一個四幻神原生cfg, 若無則最後處理
  // 的站版cfg」為準(對稱既有「meta配置優先覆寫」慣例; 附帶修正一個潛在舊bug: 過去troop欄位也是
  // 整包被最後處理者覆寫, 可能讓「皇馬槍」的troop被同名單但不同兵種的「皇馬騎」蓋成"騎", 本次
  // 一併修正為固定用代表cfg自己的troop)。
  const groups = new Map();   // teamKey -> { bsByName: Map(name->bs[3]), primaryKey }
  for (const [key, cfg] of Object.entries(metaTeams)) {
    const names = (cfg.members || []).map(m => m.name);
    if (names.some(n => !POOL[n])) continue;   // 缺武將資料的下方主迴圈仍會記WARN, 這裡先跳過分組
    const teamKey = names.slice().sort().join("|");
    let g = groups.get(teamKey);
    if (!g) { g = { bsByName: new Map(), primaryKey: key, hasCanonical: !key.startsWith("T0·") }; groups.set(teamKey, g); }
    else if (!g.hasCanonical) {
      g.primaryKey = key;                                        // 尚無原生代表時, 代表隨處理順序更新(維持舊行為)
      if (!key.startsWith("T0·")) g.hasCanonical = true;          // 原生cfg一出現即鎖定為代表, 不再被後續站版cfg取代
    }
    for (const m of cfg.members) {
      if (Array.isArray(m.bs) && m.bs.length === 3 && !g.bsByName.has(m.name)) g.bsByName.set(m.name, m.bs);
    }
  }

  const injected = [];
  for (const [key, cfg] of Object.entries(metaTeams)) {
    const names = (cfg.members || []).map(m => m.name);
    const missing = names.filter(n => !POOL[n]);
    if (missing.length) {
      log(`  [WARN] 三幻神固定隊「${key}」缺武將資料: ${missing.join("、")}, 略過此隊注入`);
      continue;
    }
    const teamKey = names.slice().sort().join("|");
    const g = groups.get(teamKey);
    const label = `三幻神・${cfg.title || key}`;
    if (key !== g.primaryKey) {
      // 非代表cfg: 其bs已在上方分組階段貢獻進g.bsByName(若代表cfg缺這個成員的資料), 這裡只記錄
      // 摘要供log可見, 不重複寫teamMap(代表cfg統一處理該teamKey, 見下方)。
      injected.push({ key, label, team: names, troop: cfg.troop, teamKey, merged: true, mergedInto: g.primaryKey });
      continue;
    }
    const inh = cfg.members.map(m => (m.inh || []).slice());
    const base = Matchmaker.defaultParamsFor(POOL, names);       // eq/ad與缺資料成員的bs後備值
    const bs = names.map((n, i) => g.bsByName.get(n) || base.bs[i]);
    const prev = teamMap.get(teamKey);
    teamMap.set(teamKey, {
      team: names, troop: cfg.troop, bs, eq: names.map(() => []), inh, ad: base.ad,
      mmWin: prev ? prev.mmWin : null,
      sourceAnchors: prev ? prev.sourceAnchors.slice() : [],   // fixed優先覆寫配置, 但保留既有anchor歸屬(見上方註解)
      isGuestBuilt: prev ? !!prev.isGuestBuilt : false,
      fixed: true, label,
    });
    for (const member of names) {
      perGeneralTeams[member] = perGeneralTeams[member] || [];
      if (!perGeneralTeams[member].includes(teamKey)) perGeneralTeams[member].push(teamKey);
    }
    injected.push({ key, label, team: names, troop: cfg.troop, teamKey, merged: !!prev });
  }
  log(`A3. 三幻神固定隊注入完成 — ${injected.length}/${Object.keys(metaTeams).length} 隊成功注入` +
    `(${injected.map(x => `${x.key}${x.mergedInto ? `(併入${x.mergedInto})` : x.merged ? "(併入既有隊)" : "(新增)"}`).join("、")})`);
  return injected;
}

// ---- B0. 建構固定參考隊 gauntlet(批143新增) ----
// 動機見檔案頭註解: user裁決2026-07-30「先把網頁推薦的T0跟幻神隊伍 當作你的天梯對戰參考隊伍」。
// 來源: scratchpad/meta_t0_teams.js loadAllFixedTeams()(四幻神user校正定稿+sgsdeck站版T0全套)。
// 每個cfg視為獨立參考隊——刻意不依成員名單(teamKey)去重, 因為同名單不同配書(如「富貴騎」與
// 「富貴騎site」member相同但bs不同)在user規格下仍是「配置不同=不同參考點」, 各自代表一種
// 「這3人的其中一種強度上限」, 都該讓池內隊挑戰。bs/inh一律用該cfg自己的定稿配置
// (paramsForFixedTeam+meta inh), 不像池內challenger隊用defaultParamsFor自動配——參考隊是
// 「已知強度的權威基準」, 不該被自動配置邏輯稀釋。
// 過濾: 成員名單有任一不在POOL的參考隊(如T0·蘇信神火弓/陳翊神火弓, 劇本自創將蘇信/陳翊不在
// docs/data/generals.json)一律跳過並記WARN(filterFixedTeamsByPool, 純過濾工具無副作用)。
const FOUR_GODS_KEYS = ["皇馬槍", "富貴騎", "法官盾", "拒馬弓"];   // 供teamOutRec.vsRef.fourGods識別
function buildRefGauntlet(ctx) {
  const { POOL, Matchmaker } = ctx;
  let raw;
  try {
    raw = loadAllFixedTeams();
  } catch (e) {
    log(`  [WARN] 參考隊集讀取失敗(docs/app.js META_T0_TEAMS 或 sgsdeck_t0_teams.json), gauntlet將為空: ${e.message}`);
    return [];
  }
  const { teams: filtered, skipped } = filterFixedTeamsByPool(raw, POOL);
  for (const sk of skipped) log(`  [WARN] 參考隊「${sk.key}」缺武將資料(${sk.missing.join("、")}), 跳過此參考隊`);
  const gauntlet = [];
  for (const [key, cfg] of Object.entries(filtered)) {
    const names = cfg.members.map(m => m.name);
    const inh = cfg.members.map(m => (m.inh || []).slice());
    const params = paramsForFixedTeam(POOL, Matchmaker, cfg);   // bs優先用cfg定稿, 缺者退回defaultParamsFor
    gauntlet.push({
      key, title: cfg.title || key, team: names, troop: cfg.troop,
      bs: params.bs, eq: params.eq, ad: params.ad, inh,
      teamKey: names.slice().sort().join("|"),
      isFourGod: FOUR_GODS_KEYS.includes(key),
    });
  }
  const finalGauntlet = REF_N_OVERRIDE ? gauntlet.slice(0, REF_N_OVERRIDE)
    : (QUICK ? gauntlet.slice(0, 6) : gauntlet);
  log(`B0. 參考隊gauntlet建構完成 — 全套${Object.keys(raw).length}隊, 過濾${skipped.length}隊, 可用${gauntlet.length}隊` +
    ((REF_N_OVERRIDE || QUICK) ? `, 本次取前${finalGauntlet.length}隊` : "") +
    ` — (${finalGauntlet.map(g => g.key).join("、")})`);
  return { gauntlet: finalGauntlet, fullAvailableSize: gauntlet.length, skipped };
}

// ---- B. 聯賽: 固定參考隊gauntlet制(批143取代舊「隨機K個池內對手」抽樣) ----
// 每一池內隊 vs 全部可用參考隊(gauntlet), 非隨機抽樣(user規格: 「網頁推薦的T0跟幻神隊伍 當作
// 天梯對戰參考隊伍」——評分基準是固定、可重現、外部可信的隊伍集, 不是matchmaker自建隊互打的
// 自我循環)。若池內隊本身即某參考隊(同teamKey, 因A3已把參考隊注入池中當challenger), 對該筆
// gauntlet評分時跳過自打, 分母對應減一(不對自己評分)。
// 批117: 戰損比一級指標(user判準2026-07-24: 「幻神的意思當然是戰損比優秀」——幻神vs一般T0的
// 區別是交換比(贏且損兵極少), 非單純名次)。exchangeRatioOf(s)=lossAgainst總和/lossFor總和
// (敵損/我損, >1=賺; 防除零用Math.max(lossFor,1)墊底分母, 對稱docs/engine.js simulate()同款
// Math.max(lossA,1)處理), 供aggregateGeneralScore()/main()兩處讀取共用同一條公式。「總對總」
// (先加總全部lossFor/lossAgainst再相除)與「逐參考隊比值取平均」是不同算法, exchangeRatioOf
// 用前者(user規格「exchangeRatio照舊算(總對總)」), vsRef分項內的單筆exchangeRatio用後者
// (SGZ.simulate()直接回傳的r.exchange, 該筆對局自己的敵損/我損, 見下方)。
function exchangeRatioOf(s) {
  if (!s || !s.matches) return null;
  return s.lossAgainst / Math.max(s.lossFor, 1);
}
// 批143: teamOutRec.vsRef 分項——體積考量(523隊×最多36參考隊, 三位隊員各複製一份teamsOut,
// 若逐參考隊全存會讓ratings.json暴增), 只保留「供報告分欄」實際會用到的精簡摘要而非全部
// 明細: fourGods(四幻神各自的[winRate,n,exchangeRatio]三元組, 供UI四幻神4欄)、t0Avg(除四幻神外
// 其餘參考隊的平均勝率/戰損比, 供「vs T0平均」一欄)、worst3(勝率最低的3個參考隊, 供「剋星
// Top3」一欄)。原始逐參考隊明細不保留(如需要, 重新用quick/refN縮小gauntlet後重跑即可取得)。
function deriveVsRefSummary(refResults) {
  const fourGods = {};
  for (const r of refResults) if (r.isFourGod) fourGods[r.key] = [r.winRate, r.n, r.exchangeRatio];
  const others = refResults.filter(r => !r.isFourGod);
  let t0Avg = null;
  if (others.length) {
    const wrSum = others.reduce((s, r) => s + r.winRate, 0);
    const xrSum = others.reduce((s, r) => s + (r.exchangeRatio == null ? 0 : r.exchangeRatio), 0);
    t0Avg = { winRate: +(wrSum / others.length).toFixed(3), exchangeRatio: +(xrSum / others.length).toFixed(3), count: others.length };
  }
  const worst3 = refResults.slice().sort((a, b) => a.winRate - b.winRate).slice(0, 3)
    .map(r => ({ key: r.key, winRate: r.winRate, exchangeRatio: r.exchangeRatio }));
  return { fourGods, t0Avg, worst3 };
}
function runLeague(teamMap, gauntlet) {
  const teamKeys = Array.from(teamMap.keys());
  const nTeams = teamKeys.length;
  const gSize = gauntlet.length;
  log(`B. 聯賽開始(批143: 固定參考隊gauntlet制) — ${nTeams}隊 vs 全部${gSize}支參考隊, 每對局n=${LEAGUE_N}`);
  // 批117: stats新增lossFor(我方累計損兵)/lossAgainst(敵方累計損兵, 即我方造成的損失——方向
  // 刻意對調命名, lossAgainst越大代表「我方讓敵人流血越多」), 供聯賽結束後算exchangeRatio。
  // 批143: 新增vsRef(見deriveVsRefSummary, 逐隊算完整套gauntlet後才彙整寫入)。
  const stats = new Map();     // teamKey -> {wins, matches, lossFor, lossAgainst, vsRef}
  const t0 = Date.now();
  let totalMatchups = 0, totalSelfSkipped = 0, processed = 0;
  for (const key of teamKeys) {
    const rec = teamMap.get(key);
    const s = { wins: 0, matches: 0, lossFor: 0, lossAgainst: 0 };
    const refResults = [];
    for (const g of gauntlet) {
      if (g.teamKey === key) { totalSelfSkipped++; continue; }   // user規則: 自己在池內時跳過自打
      const r = SGZ.simulate(POOL, rec.team, g.team, LEAGUE_N, rec.troop, g.troop,
        rec.bs, g.bs, rec.eq, g.eq, rec.ad, g.ad, rec.inh, g.inh,
        ctx.scenario, 10, 10);
      s.wins += r.winA * LEAGUE_N; s.matches += LEAGUE_N;
      // 批117: A隊(我方rec)視角: 自己損兵=lossA(lossFor), 敵方(g)損兵=lossB(lossAgainst)。
      s.lossFor += r.lossA * LEAGUE_N; s.lossAgainst += r.lossB * LEAGUE_N;
      refResults.push({ key: g.key, isFourGod: g.isFourGod, winRate: r.winA, n: LEAGUE_N, exchangeRatio: r.exchange });
      totalMatchups++;
    }
    s.vsRef = deriveVsRefSummary(refResults);
    stats.set(key, s);
    processed++;
    if (processed % 50 === 0 || processed === nTeams) {
      const elapsed = Date.now() - t0;
      const etaMs = (elapsed / processed) * (nTeams - processed);
      log(`  進度 ${processed}/${nTeams}隊 — 已花 ${fmtMs(elapsed)}, 預估剩餘 ${fmtMs(etaMs)}, 累計對局 ${totalMatchups}`);
    }
  }
  log(`B. 聯賽完成 — 耗時 ${fmtMs(Date.now() - t0)}, 總對局 ${totalMatchups}場(略過自打 ${totalSelfSkipped}場, 應為${nTeams * gSize}扣除自打), 總模擬局數 ${totalMatchups * LEAGUE_N}`);
  return { stats, totalMatchups, totalSelfSkipped };
}

// ---- C. 評分(批52修正) ----
// 批51診斷: anchor-primary(武將分只算自己當隊長那隊的勝率)系統性低估輔助/治療核——華佗
// 22.8%墊底、SP龐德配爛隊19%, 但這類武將塞進別人的強力輸出隊(如諸葛亮隊)實測勝率可達
// 90%+(見批52 A2 buildGuestTeams的驗證)。user評分哲學是「整體勝率」, 不是「只看你能不能
// 自己扛隊」, 必須把「這位武將最強的真實貢獻方式」納入計分——輸出核大多自己當隊長就是最強
// 陣容, 但輔助/治療/謀士核往往要「進別人的隊」才發揮得出來, 兩者都是「整體勝率」的一部分。
//
// 批52評分公式: winRate(主分) = max(anchorWinRate, guestWinRate), 條件式取捨如下:
//   - 兩者都有足夠樣本(matches >= MIN_SAMPLE_MATCHES)時, 取較高者當主分——回答「這位武將
//     以他最擅長的方式加入隊伍, 打出的真實勝率是多少」, 對每位武將一致公平: 輸出核通常
//     anchor隊胜出(自己當核心火力最強), 輔助/治療核通常guest隊胜出(塞進強隊當潤滑劑更強),
//     两类都不會被另一半的短板拖累。
//   - 若一方樣本不足(<MIN_SAMPLE_MATCHES, 理論上不太會發生, 因為A2對每位武將都會嘗試建至少
//     一支客串隊——除非全池撞名跳過), 退回另一方; 兩者皆無則null(建隊徹底失敗的極端情況)。
//   - anchorWinRate/guestWinRate 原始值皆保留輸出(不只留max後的winRate), 供UI/複查對照——
//     使用者可同時看到「自己扛隊能打多少」與「客串能打多少」, 不是黑盒單一數字。
// isAnchor 判定沿用批51: sourceAnchors.includes(name)(涵蓋「自己的隊先被別的anchor產出過
// (去重碰撞)」的歸屬情況, 比 sourceAnchors[0]===name 更準確)。
const MIN_SAMPLE_MATCHES = LEAGUE_N;   // 至少一場對局(批143: 1支參考隊×LEAGUE_N局)的樣本量才採信

function aggregateGeneralScore(teamMap, stats, perGeneralTeams) {
  const ratings = {};
  for (const [name, teamKeys] of Object.entries(perGeneralTeams)) {
    if (!teamKeys.length) { ratings[name] = null; continue; }   // 建隊失敗(matchmaker錯誤跳過的將)
    let aWin = 0, aMatch = 0, gWin = 0, gMatch = 0;
    const teamsOut = [];
    for (const key of teamKeys) {
      const rec = teamMap.get(key);
      const s = stats.get(key);
      if (!s || !s.matches) continue;
      const isAnchor = rec.sourceAnchors.includes(name);
      if (isAnchor) { aWin += s.wins; aMatch += s.matches; }
      else { gWin += s.wins; gMatch += s.matches; }
      const teamOutRec = {
        team: rec.team, troop: rec.troop, winRate: s.wins / s.matches, matches: s.matches, isAnchor,
        isGuestBuilt: !!rec.isGuestBuilt,
        // 批117: 戰損比一級指標 —— exchangeRatio=敵損/我損(>1=賺), avgLossFor/avgLossAgainst
        // 為每場平均損兵(供UI顯示原始損兵量, 非只有比值黑盒), 皆由stats(見runLeague累計)算出。
        exchangeRatio: (() => { const e = exchangeRatioOf(s); return e == null ? null : +e.toFixed(3); })(),
        avgLossFor: +(s.lossFor / s.matches).toFixed(1),
        avgLossAgainst: +(s.lossAgainst / s.matches).toFixed(1),
        // 批143: vsRef分項(fourGods/t0Avg/worst3, 見deriveVsRefSummary註解)——供報告分欄
        // (scratchpad/gen_ladder_report.js), 不含逐參考隊完整明細(體積考量)。
        vsRef: s.vsRef,
      };
      // 批101: 三幻神固定隊旗標/標籤保留到 teams 記錄(供報告頁識別——app.js buildLadderTeams/
      // gen_ladder_report.js 的隊伍去重皆直接複製此物件, fixed/label 會隨之保留到顯示層)。
      if (rec.fixed) { teamOutRec.fixed = true; teamOutRec.label = rec.label; }
      teamsOut.push(teamOutRec);
    }
    teamsOut.sort((a, b) => b.winRate - a.winRate);
    const anchorTeams = teamsOut.filter(t => t.isAnchor);
    const guestTeams = teamsOut.filter(t => !t.isAnchor);
    const anchorWinRate = aMatch ? aWin / aMatch : null;
    const guestWinRate = gMatch ? gWin / gMatch : null;
    const anchorOk = aMatch >= MIN_SAMPLE_MATCHES;
    const guestOk = gMatch >= MIN_SAMPLE_MATCHES;
    // 批52主分: 兩者皆有效樣本時取較高者(該將「最強表現」); 否則退回有效的那個; 皆無則null。
    let winRate, scoreSource;
    if (anchorOk && guestOk) {
      if (anchorWinRate >= guestWinRate) { winRate = anchorWinRate; scoreSource = "anchor"; }
      else { winRate = guestWinRate; scoreSource = "guest"; }
    } else if (anchorOk) { winRate = anchorWinRate; scoreSource = "anchor"; }
    else if (guestOk) { winRate = guestWinRate; scoreSource = "guest"; }
    else { winRate = anchorWinRate ?? guestWinRate; scoreSource = anchorWinRate != null ? "anchor(樣本不足)" : (guestWinRate != null ? "guest(樣本不足)" : null); }
    ratings[name] = {
      winRate,                                    // 批52主分=max(anchor,guest)(樣本量足夠時), 見scoreSource
      scoreSource,                                 // 主分取自anchor還是guest, 供UI/複查對照
      matches: (scoreSource === "guest" || scoreSource === "guest(樣本不足)") ? gMatch : aMatch,
      anchorWinRate, anchorMatches: aMatch,        // 批52: 完整保留兩邊原始值(不只留max後的winRate)
      guestWinRate, guestMatches: gMatch,
      teams: teamsOut,
      anchorTeam: anchorTeams[0] || teamsOut[0],                            // 顯示用代表隊(勝率最高的anchor隊)
      guestTeam: guestTeams[0] || null,                                     // 批52新增: 顯示用代表客串隊(勝率最高)
      // 批51統籌補充: 自帶戰法是否已建模(POOL[name].tactic 存在與否)。83/193 武將戰法未建模
      // (既有資料缺失, 非本批引入), 其聯賽分是「被資料缺失壓低的地板分」而非真實強度——
      // 顯示層據此欄位降級樣式(灰色/半透明徽章+提示文字), 避免誤導使用者。
      dataComplete: !!(POOL[name] && POOL[name].tactic),
    };
  }
  return ratings;
}

// ---- T階切分: 按勝率分布分位數(參數化) ----
function assignTiers(ratings, { sTop = 0.10, aTop = 0.25, bTop = 0.50 } = {}) {
  const entries = Object.entries(ratings).filter(([, r]) => r && r.winRate != null);
  entries.sort((a, b) => b[1].winRate - a[1].winRate);
  const n = entries.length;
  entries.forEach(([name, r], i) => {
    const pct = (i + 1) / n;                      // 由高勝率往低排, pct=累積分位(1/n ~ 1.0)
    r.tier = pct <= sTop ? "S" : pct <= aTop ? "A" : pct <= bTop ? "B" : "C";
    r.rank = i + 1;
  });
  return { total: n, sCount: entries.filter(([, r]) => r.tier === "S").length,
    aCount: entries.filter(([, r]) => r.tier === "A").length,
    bCount: entries.filter(([, r]) => r.tier === "B").length,
    cCount: entries.filter(([, r]) => r.tier === "C").length };
}

// ---- main ----
async function main() {
  const t0 = Date.now();
  log(`批143 固定參考隊gauntlet制 開始 — seed=${SEED} quick=${QUICK} topPerGeneral=${TOP_PER_GENERAL} n=${LEAGUE_N} guestCand=${GUEST_CAND_ANCHORS} guestComboN=${GUEST_COMBO_N} refN覆寫=${REF_N_OVERRIDE || "(無, 用預設)"}`);
  const { teamMap, perGeneralTeams } = await buildTeamPool();
  await buildGuestTeams(teamMap, perGeneralTeams);
  const fixedTeamsInjected = injectFixedTeams(ctx, teamMap, perGeneralTeams);
  const { gauntlet, fullAvailableSize: gauntletFullSize, skipped: gauntletSkipped } = buildRefGauntlet(ctx);
  const { stats, totalMatchups, totalSelfSkipped } = runLeague(teamMap, gauntlet);
  const ratings = aggregateGeneralScore(teamMap, stats, perGeneralTeams);
  const tierStats = assignTiers(ratings);
  const fixedTeamsSummary = fixedTeamsInjected.map(f => {
    const s = stats.get(f.teamKey);
    // 批117: fixedTeams摘要一併附戰損比(exchangeRatio)+平均損兵雙欄, 對稱teamsOut(見
    // aggregateGeneralScore同款欄位), 供快速核對「幻神隊是否真的戰損比優秀」(user判準)
    // 而不必翻進generals[各成員].teams[]裡找。
    return {
      key: f.key, label: f.label, team: f.team, troop: f.troop, teamKey: f.teamKey,
      matches: s ? s.matches : 0, winRate: s && s.matches ? s.wins / s.matches : null,
      exchangeRatio: (() => { const e = exchangeRatioOf(s); return e == null ? null : +e.toFixed(3); })(),
      avgLossFor: s && s.matches ? +(s.lossFor / s.matches).toFixed(1) : null,
      avgLossAgainst: s && s.matches ? +(s.lossAgainst / s.matches).toFixed(1) : null,
    };
  });

  const totalMs = Date.now() - t0;
  const winRates = Object.values(ratings).filter(r => r && r.winRate != null).map(r => r.winRate);
  winRates.sort((a, b) => a - b);
  const pctile = p => winRates.length ? winRates[Math.min(winRates.length - 1, Math.floor(p * winRates.length))] : null;
  const scoreSourceCounts = Object.values(ratings).filter(Boolean).reduce((acc, r) => {
    acc[r.scoreSource] = (acc[r.scoreSource] || 0) + 1;
    return acc;
  }, {});

  const out = {
    metadata: {
      batch: "批143",
      generation: 4,                                  // 批51=1(anchor-primary), 批52=2(客串修正), 批E=3(戰法定稿對齊), 批143=4(固定參考隊gauntlet制)
      seed: SEED,
      date: "2026-07-30",                              // 固定字串(非硬編當前系統時間, user規格)
      poolSize: teamMap.size,                          // 隊池規模(含A建隊池+A2客串隊+A3參考隊注入)
      teamPoolSize: teamMap.size,                       // 相容批51欄位名(供舊程式碼/文件對照)
      generalsCovered: Object.keys(ratings).filter(n => ratings[n]).length,
      generalsTotal: Object.keys(POOL).length,
      matchCount: totalMatchups,                        // 批143: 「隊vs參考隊」配對數(見runLeague回傳, 已扣除自打)
      params: {
        topPerGeneral: TOP_PER_GENERAL, n: LEAGUE_N, leagueN: LEAGUE_N,
        tierCut: { sTop: 0.10, aTop: 0.25, bTop: 0.50 },
        mmOpts: MM_OPTS,
        guestCandAnchors: GUEST_CAND_ANCHORS, guestComboN: GUEST_COMBO_N,
        minSampleMatches: MIN_SAMPLE_MATCHES,
        // 批143: K/kOpponents(舊「每隊vs K個隨機池內對手」)已移除——聯賽對手抽樣改為固定
        // 參考隊gauntlet(全部可用參考隊, 非隨機抽樣), 詳見下方 gauntlet 欄位。
      },
      // 批143新增: 固定參考隊gauntlet摘要(取代舊「隨機K個池內對手」的抽樣參數)。
      gauntlet: {
        size: gauntlet.length,                          // 本次實際使用的參考隊數(quick/refN覆寫後)
        fullAvailableSize: gauntletFullSize,             // 過濾後全部可用參考隊數(未被quick/refN縮小前)
        refKeys: gauntlet.map(g => g.key),
        fourGodKeys: gauntlet.filter(g => g.isFourGod).map(g => g.key),
        skippedRefTeams: gauntletSkipped,                // 缺武將資料而跳過的參考隊(如T0·蘇信神火弓/陳翊神火弓)
        totalSelfSkipped,                                // 池內隊剛好等同某參考隊(同teamKey)而跳過自打的場次數
      },
      totalMatchups,                                     // 批143: 「隊vs參考隊」配對總數(已扣除自打)
      totalSimRounds: totalMatchups * LEAGUE_N,
      elapsedMs: totalMs,
      tierSplit: tierStats,
      winRateDistribution: { min: winRates[0], p25: pctile(0.25), median: pctile(0.5), p75: pctile(0.75), max: winRates[winRates.length - 1] },
      scoreSourceCounts,                                // 主分取自anchor/guest/樣本不足的人數分布, 供驗收核對
      // 批101: 三幻神固定隊注入結果總覽(供驗證: 入池/參賽/勝率是否合理——理論上應在全池數一數二,
      // 若明顯偏低, 是管線systematic bias的警訊)。完整每隊配置仍在 generals[各成員].teams[] 內
      // (帶 fixed:true/label, 見 aggregateGeneralScore), 這裡只放摘要方便快速核對。
      fixedTeams: fixedTeamsSummary,
      scoringMethod:
        "武將分 = max(anchorWinRate, guestWinRate)(兩者樣本量皆>=minSampleMatches時); 若僅一方有效樣本則退回該方; " +
        "皆無則null。anchorWinRate=該將自己當隊長跑出的隊伍(matchmaker決選top-2, 見buildTeamPool)之場次加權勝率; " +
        "guestWinRate=該將被動(湊巧被其他anchor選中當隊友, 批51既有機制)+主動建構(批52 buildGuestTeams: 對每將" +
        "嘗試頂替進全池前六強方陣, 取最佳一支)兩者合計的客串隊場次加權勝率。取max而非平均, 理由: 回答「這位武將" +
        "以他最擅長的方式加入隊伍, 真實整體勝率是多少」——輸出核通常自己當隊長最強(anchor胜出), 輔助/治療/謀士" +
        "核往往要進別人的強隊才發揮得出來(guest胜出), 取max讓兩類角色都用各自的最佳代表隊評分, 不被另一半的" +
        "結構性短板拖累; 純內政/無戰法建模的白板卡兩邊皆弱, 仍會落在低分區, 不受此修正影響。" +
        " 批143重要變更: anchorWinRate/guestWinRate的分母對象(對手母體)已從「隨機抽樣的K個池內" +
        "自建隊」改為「固定參考隊gauntlet」(見metadata.gauntlet)——user裁決2026-07-30: 自建隊" +
        "(matchmaker決選/客串管線)強制主將/兵書選擇的品質不可信, 評分基準須改用「網頁推薦的T0" +
        "跟幻神隊伍」(四幻神user校正定稿+sgsdeck站版T0全套, 過濾缺武將資料者)。取max的評分方法論" +
        "本身不變, 但winRate的絕對數值意義已改變(現在的0.7代表「vs全部參考隊平均7成勝率」, 不是" +
        "「vs隨機池內對手7成」), 批143前後的ratings.json winRate/tier不可直接比較——若見到某將" +
        "分數與舊資料差異大, 優先懷疑是母體改變而非戰力突變。app.js讀取的欄位(winRate/teams[]/" +
        "scoreSource/dataComplete等)結構與語意(0~1勝率)本身未變, 僅背後對手母體改變, 顯示邏輯" +
        "不需修改, 但數字解讀基準已不同。teamsOut每筆新增vsRef分項(fourGods四幻神各自勝率/戰損比" +
        "三元組、t0Avg除四幻神外其餘參考隊平均、worst3勝率最低的3個剋星參考隊)供報告分欄" +
        "(scratchpad/gen_ladder_report.js), 完整逐參考隊明細未保留(體積考量, 見docs/league.js " +
        "deriveVsRefSummary註解)。",
      note: "批143: 天梯評分基準改為固定參考隊gauntlet(user裁決2026-07-30「先把網頁推薦的T0跟" +
        "幻神隊伍 當作你的天梯對戰參考隊伍」)——Phase B(聯賽)不再隨機抽樣K個池內對手, 改為每隊" +
        "vs全部可用參考隊(scratchpad/meta_t0_teams.js loadAllFixedTeams(), 四幻神+sgsdeck站版T0" +
        "全套, 過濾成員名單有人不在POOL者如T0·蘇信神火弓/陳翊神火弓)。參考隊若同時也在池內" +
        "(同teamKey)則評分時跳過自打, 分母對應減一。exchangeRatio算法不變(總對總)。詳見" +
        "scoringMethod。承批E(戰法定稿對齊)之後, 底層戰法實作/傳承合法性過濾邏輯本次未變動——" +
        "本次數字差異全部來自「評分對手母體改變」, 非戰法數值調整。",
    },
    generals: ratings,
  };

  const outPath = OUT_OVERRIDE || path.join(__dirname, "data", QUICK ? "ratings.quick.json" : "ratings.json");
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, JSON.stringify(out, null, QUICK ? 2 : 0));
  log(`完成 — 寫入 ${outPath}, 總耗時 ${fmtMs(totalMs)}`);
  log(`隊池 ${teamMap.size} 隊 / 覆蓋 ${out.metadata.generalsCovered}/${out.metadata.generalsTotal} 將 / 總對局 ${out.metadata.totalMatchups} 場 / 總模擬局數 ${out.metadata.totalSimRounds}`);
  log(`T階切分: S=${tierStats.sCount} A=${tierStats.aCount} B=${tierStats.bCount} C=${tierStats.cCount} (共${tierStats.total})`);
  log(`主分來源: ${JSON.stringify(scoreSourceCounts)}`);
  log(`勝率分布: min=${out.metadata.winRateDistribution.min?.toFixed(3)} p25=${out.metadata.winRateDistribution.p25?.toFixed(3)} median=${out.metadata.winRateDistribution.median?.toFixed(3)} p75=${out.metadata.winRateDistribution.p75?.toFixed(3)} max=${out.metadata.winRateDistribution.max?.toFixed(3)}`);
}

main().catch(e => { console.error(e); process.exit(1); });
