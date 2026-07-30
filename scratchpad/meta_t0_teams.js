"use strict";
// 批101 共用模組: 從 docs/app.js(唯讀, 絕不修改) 擷取 META_T0_TEAMS 區塊(三幻神/T0權威配置:
// 皇馬槍/富貴騎/法官盾三隊的 members 名字+inh meta定稿傳承+troop兵種), 供 docs/league.js(固定隊
// 注入聯賽隊池)與 scratchpad/gen_ladder_report.js(Top-30報告「vs三幻神」欄位模擬)共用同一份權威
// 資料, 避免兩處各自硬編副本, 日後 app.js 該區塊調整(如 user 校正 inh 配法)兩邊自動同步不必雙改。
//
// 做法: 純文字掃描(不 require/eval 整份 app.js——該檔含瀏覽器端 DOM 呼叫, Node 環境直接 require
// 會噴錯), 找到 "const META_T0_TEAMS = " 後用括號配對(忽略字串內的花括號)擷取物件字面量原始文字,
// 再用 vm.runInNewContext 求值(僅物件字面量資料, 無函式呼叫/副作用, 安全)。對格式改動具彈性
// (不依賴行號或確切縮排, 只要仍是「const META_T0_TEAMS = { ... };」的頂層物件字面量即可)。
const fs = require("fs");
const path = require("path");
const vm = require("vm");

function extractBalancedBraces(src, startIdx) {
  // startIdx 指向開頭的 '{'。逐字掃描配對花括號深度, 遇字串(含跳脫字元)時忽略內部字元。
  let depth = 0, inStr = null, esc = false;
  for (let i = startIdx; i < src.length; i++) {
    const c = src[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === inStr) inStr = null;
      continue;
    }
    if (c === '"' || c === "'" || c === "`") { inStr = c; continue; }
    if (c === "{") depth++;
    else if (c === "}") {
      depth--;
      if (depth === 0) return src.slice(startIdx, i + 1);
    }
  }
  throw new Error("META_T0_TEAMS 擷取失敗: 括號不平衡(docs/app.js 格式或許已變動)");
}

/** 讀取 docs/app.js(唯讀) 並回傳 META_T0_TEAMS 物件: {"皇馬槍": {tier,troop,title,blurb,members:[{name,inh}]}, ...} */
function loadMetaT0Teams(appJsPath) {
  const p = appJsPath || path.join(__dirname, "..", "docs", "app.js");
  const src = fs.readFileSync(p, "utf-8");
  const marker = "const META_T0_TEAMS = ";
  const idx = src.indexOf(marker);
  if (idx === -1) {
    throw new Error(`docs/app.js 找不到「${marker}」定義, meta_t0_teams.js 的擷取邏輯需要更新以對齊新格式`);
  }
  const braceStart = idx + marker.length;
  if (src[braceStart] !== "{") {
    throw new Error("META_T0_TEAMS 擷取失敗: 預期緊接 '{' 未找到(docs/app.js 格式或許已變動)");
  }
  const objText = extractBalancedBraces(src, braceStart);
  const teams = vm.runInNewContext(`(${objText})`, {}, { filename: "META_T0_TEAMS(docs/app.js, read-only extract)" });
  // 批109 權威覆寫層: user遊戲截圖(2026-07-23對戰畫面)實錄富貴騎真實配法——賈詡=靈機一動+嬰城自守,
  // app.js舊值(暫避其鋒+偽書相間)為誤植。app.js為協作方檔不直改, 在此extractor層覆寫, 兩個消費端
  // (league.js固定隊/報告頁vs三幻神欄)自動同步。app.js側修正待協作方同步後可刪本覆寫。
  // 另註: user截圖之賈詡為S3版, 本庫為通常版, 屬性差異待日後卡面資料。
  // 批139 法官盾主將位更正(user 2026-07-29:「法正當頭根本沒用阿」——統籌批101直接沿用app.js
  // META_T0_TEAMS的三將順序(法正在前=主將)未經user核可, 且與sgsdeck兩個變體(皆SP關羽主將)相悖。
  // 改為SP關羽主將+sgsdeck傳承配法; 第三位維持劉備(馬岱版另存T0·法關盾馬岱, 兩者皆在池內)。
  if (teams["法官盾"] && teams["法官盾"].members) {
    teams["法官盾"].members = [
      { name: "SP 關羽", inh: ["以寡敵眾", "擊其惰歸"] },
      { name: "SP 法正", inh: ["蓄勢待發", "非攻制勝"] },
      { name: "劉備", inh: ["魚鱗陣", "藤甲兵"] },
    ];
  }
  if (teams["富貴騎"] && teams["富貴騎"].members && teams["富貴騎"].members[2]
      && teams["富貴騎"].members[2].name === "賈詡") {
    teams["富貴騎"].members[2].inh = ["靈機一動", "嬰城自守"];
  }
  // 批111 第四基準隊: 拒馬弓(賽季新幻神, user 2026-07-23裁決常規賽季版=SP董卓主將)。
  // app.js無此隊, 於extractor層合成注入; 貂蟬/盧植傳承=user對戰截圖實錄; SP董卓傳承暫沿用
  // 截圖中蕭芷位(雁行陣+先登死士)為佔位(_est), 待user給SP董卓實戰配法修正。
  // SP董卓自帶尚斷鏈(generals.tactic=null, 待user卡面), kit不全先入隊參賽, 名次解讀需留意。
  teams["拒馬弓"] = {
    tier: "T0", troop: "弓",
    title: "拒馬弓", blurb: "SP董卓/SP貂蟬/SP盧植 · 弓 · 賽季新幻神(常規賽季版)",
    members: [
      { name: "SP 董卓", inh: ["因利制權", "剛柔並濟"] },   // user卡面實錄2026-07-23
      { name: "SP 貂蟬", inh: ["深藏若虛", "勠力同心"] },   // user對戰截圖實錄
      { name: "SP 盧植", inh: ["雁行陣", "先登死士"] },     // _est: 變體中蕭芷位釋出對(待user確認)
    ],
  };
  applySiteBookOverrides(teams);
  return teams;
}

// 批120: 四幻神實戰兵書接線 —— sgsdeck_t0_teams.json 已由 scratchpad/b120_apply_bs.js 解析出
// 各site隊成員的實戰兵書(members[].bs, 每人3本或null=解析失敗/無資料)。四幻神(app.js/合成注入
// 來源)本身沒有兵書欄位, user裁決(批120指示): 用「同陣容site版」的解析結果頂進去——
//   皇馬槍 ← 皇馬槍site；富貴騎 ← 富貴騎site；法官盾 ← 法關盾馬岱；拒馬弓 ← 太師弓
// 依成員姓名比對(非位置, 因site版與app.js版的members順序/人選可能不同, 如法官盾第3位是劉備而
// 法關盾馬岱第3位是馬岱, 姓名對不上的成員自然拿不到bs, 維持null)。此處只寫入 members[].bs
// (null=沿用下游 defaultParamsFor 預設), 不改動既有 inh 欄位。
function applySiteBookOverrides(teams) {
  const SITE_SOURCE = { "皇馬槍": "皇馬槍site", "富貴騎": "富貴騎site", "法官盾": "法關盾馬岱", "拒馬弓": "太師弓" };
  let sg;
  try {
    sg = JSON.parse(fs.readFileSync(path.join(__dirname, "sgsdeck_t0_teams.json"), "utf-8"));
  } catch (e) {
    return; // 資料檔缺失時四幻神原樣返回(全員bs維持undefined, 下游一律走defaultParamsFor預設)
  }
  const byKey = new Map(sg.teams.map(t => [t.key, t]));
  for (const [t0Key, siteKey] of Object.entries(SITE_SOURCE)) {
    const t0 = teams[t0Key];
    const site = byKey.get(siteKey);
    if (!t0 || !site) continue;
    const bsByName = new Map(site.members.map(m => [m.name, m.bs || null]));
    for (const m of t0.members) {
      const bs = bsByName.get(m.name);
      m.bs = bs || null;
      m._note = (m._note ? m._note + "; " : "") +
        `批120: 兵書來源=${siteKey}(sgsdeck站版同陣容解析結果)` +
        (bs ? `` : `, 該成員在來源隊解析失敗或無資料, bs維持null(下游退回defaultParamsFor預設)`);
    }
  }
}

// 批120: 供 docs/league.js injectFixedTeams / scratchpad/gen_ladder_report.js 共用的固定隊
// 兵書組裝——優先用 cfg.members[].bs(批120實戰解析結果, 每人3本), 缺者(null)退回
// Matchmaker.defaultParamsFor 該成員的預設兵書, 逐人獨立判斷(同隊可能部分人有自訂部分人預設)。
// eq/ad 兩欄仍全部沿用defaultParamsFor(本批不動裝備/加點, 只接兵書)。
function paramsForFixedTeam(POOL, Matchmaker, cfg) {
  const names = cfg.members.map(m => m.name);
  const base = Matchmaker.defaultParamsFor(POOL, names);
  const bs = cfg.members.map((m, i) => (Array.isArray(m.bs) && m.bs.length === 3) ? m.bs.slice() : base.bs[i]);
  return { names, bs, eq: base.eq, ad: base.ad };
}

// 批116: sgsdeck.com T0全套(user 2026-07-24令「都新增進去」)——29隊可跑(3劇本英雄缺將擋5隊)。
// loadMetaT0Teams()=四幻神(報告頁vs欄位用, 維持4欄); loadAllFixedTeams()=四幻神+site T0全套
// (league.js固定隊注入用)。site隊tier標"T0"與幻神"幻神"區分; user評註:「這都是遊戲常見隊伍,
// 雖然整體不如四幻神」——榜上期望排序: 幻神>site T0>雜牌, 本身就是校準oracle。
function loadAllFixedTeams(appJsPath) {
  const teams = loadMetaT0Teams(appJsPath);
  const fs2 = require("fs");
  const sg = JSON.parse(fs2.readFileSync(require("path").join(__dirname, "sgsdeck_t0_teams.json"), "utf-8"));
  const POOL_CHECK = null; // 注入端(league.js)自行過濾缺將隊
  for (const t of sg.teams) {
    if (t.members.some(m => m.inh.includes("?"))) continue;   // 資料不全跳過
    teams["T0·" + t.key] = {
      tier: "T0site", troop: t.troop, title: "T0·" + t.key,
      blurb: (t.note || "") + " (sgsdeck S26)",
      // 批120: 帶上實戰兵書解析結果(bs, 每人3本或null=解析失敗/無資料——見
      // scratchpad/b120_apply_bs.js/sgsdeck_t0_teams.json), 供下游 paramsForFixedTeam() 消費。
      members: t.members.map(m => ({ name: m.name, inh: m.inh.slice(), bs: m.bs || null })),
    };
  }
  return teams;
}

// 批143 純過濾工具(user裁決2026-07-30「天梯評分基準改為固定參考隊gauntlet」新增) —— 從
// loadAllFixedTeams()/loadMetaT0Teams() 回傳的原始物件中, 濾除任何成員名單有人不在 POOL 內的
// 參考隊。動機: sgsdeck_t0_teams.json 內 T0·蘇信神火弓 / T0·陳翊神火弓 兩隊含劇本自創將
// (蘇信/陳翊), 這兩人不在 docs/data/generals.json(POOL), 若照常組裝配置, 下游
// Matchmaker.defaultParamsFor(經 paramsForFixedTeam)會直接 throw(POOL[name] undefined 連鎖
// 存取)。純函式、無副作用(不在此處 console.log, 由呼叫端決定log格式與時機), 回傳
// { teams: 過濾後物件(保留原key), skipped: [{key, missing:[缺的武將名,...]}] }。
// 只新增此工具函式, 不改動既有 loadMetaT0Teams/loadAllFixedTeams/paramsForFixedTeam 的行為
// (既有呼叫端如 docs/league.js injectFixedTeams 已有自己的缺將判斷, 不受影響)。
function filterFixedTeamsByPool(teams, POOL) {
  const kept = {};
  const skipped = [];
  for (const [key, cfg] of Object.entries(teams || {})) {
    const names = (cfg.members || []).map(m => m.name);
    const missing = names.filter(n => !POOL[n]);
    if (missing.length) { skipped.push({ key, missing }); continue; }
    kept[key] = cfg;
  }
  return { teams: kept, skipped };
}

module.exports = { loadMetaT0Teams, loadAllFixedTeams, paramsForFixedTeam, filterFixedTeamsByPool };
