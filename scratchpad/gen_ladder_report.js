// 天梯陣容完整配置報告生成器 → docs/ladder_report.html
// 傳承/兵書用聯賽同一套決定性邏輯重算(pickInheritTactics/defaultParamsFor, 批56同隊同結果), 即模擬實際所用配置。
// 批101: 新增「vs三幻神」實測欄——每隊(用其聯賽配置)分別 vs 皇馬槍/富貴騎/法官盾(docs/app.js
// META_T0_TEAMS meta定稿配置)各N=200場 SGZ.simulate, 供玩家對照「這隊打得贏遊戲公認T0嗎」。
// 批111起隊池已擴充第四幻神(拒馬弓), 本檔案T0_ORDER同步補上(先前遺漏, 本批一併補上)。
// 批117: 戰損比一級指標(user判準2026-07-24: 「幻神的意思當然是戰損比優秀」——幻神vs一般T0的
// 區別是交換比, 非單純名次)——Top-30每隊+四幻神隊皆附戰損比欄(讀自ratings.json teamsOut的
// exchangeRatio, docs/league.js算好寫入), vs四幻神各欄額外附該場對局的戰損比小字(即時
// SGZ.simulate()回傳的r.exchange, 非讀ratings.json——這是「這隊vs這個特定對手」的專屬值,
// 與teamOutRec.exchangeRatio「vsK個隨機對手的聚合值」是不同分母的兩件事, 不可混用)。
// 批143: 天梯評分基準已改為固定參考隊gauntlet(user裁決2026-07-30, 詳見docs/league.js檔頭)——
// 本報告的「vs四幻神」4欄沿用既有即時重算設計不變(仍是四幻神, 樣本N=VS_T0_N=200), 新增
// 「vs T0站版(除四幻神外)」一欄: 用同一套loadAllFixedTeams()+filterFixedTeamsByPool過濾出的
// 其餘sgsdeck站版T0隊當對手, 樣本較小(VS_T0SITE_N, 隊數多、控制總耗時), 顯示「T0站版平均」
// +勝率最低的3個「剋星」隊(而非逐隊全展開——欄位太多時的取捨, 見下方renderRow)。與docs/
// league.js寫入ratings.json teamsOut的vsRef分項(fourGods/t0Avg/worst3)是概念上對應的兩套
// 獨立量測(本檔即時重算用N=200/60抽樣, ratings.json的是聯賽跑批時用n=150的完整gauntlet結果),
// 兩者皆為估計值, 小幅差異屬正常抽樣誤差, 不是矛盾。
"use strict";
const path = require("path");
const fs = require("fs");
const { loadCtx } = require("./mm_harness.js");
const { loadMetaT0Teams, paramsForFixedTeam, loadAllFixedTeams, filterFixedTeamsByPool } = require("./meta_t0_teams.js");  // 批120: 固定隊實戰兵書; 批143: 站版T0全套+過濾工具
const { POOL, TAC_DATA, TAC_TIER, NONEQUIP, Matchmaker, SGZ, scenario } = loadCtx();

// ---- CLI 參數(批101新增 --out, 供測試導向 scratchpad/, 預設維持原輸出路徑不變) ----
const ARGS = process.argv.slice(2).reduce((a, s) => {
  const m = s.match(/^--([\w]+)(?:=(.*))?$/);
  if (m) a[m[1]] = m[2] === undefined ? true : m[2];
  return a;
}, {});
const OUT_OVERRIDE = ARGS.out ? path.resolve(String(ARGS.out)) : null;
const VS_T0_N = ARGS.vsN ? +ARGS.vsN : 200;   // 每隊 vs 四幻神各隊的模擬局數
const VS_T0SITE_N = ARGS.vsSiteN ? +ARGS.vsSiteN : 60;   // 批143: vs其餘T0站版隊的模擬局數(隊數多,較小以控制總耗時)
// 批143: --in 覆寫讀取的 ratings.json 路徑(預設仍是正式 docs/data/ratings.json 不變), 供
// --quick驗證時導向 docs/data/ratings.quick.json 或 scratchpad/ 下的其他測試輸出。
const IN_OVERRIDE = ARGS.in ? path.resolve(String(ARGS.in)) : null;

const RATINGS_PATH = IN_OVERRIDE || path.join(__dirname, "..", "docs", "data", "ratings.json");
const R = JSON.parse(fs.readFileSync(RATINGS_PATH, "utf-8"));
const meta = R.metadata || {};
const seen = new Map();
for (const rec of Object.values(R.generals || {})) {
  for (const t of (rec.teams || [])) {
    if (!t || !Array.isArray(t.team) || t.team.length !== 3) continue;
    const key = t.team.slice().sort().join("|") + "@" + (t.troop || "");
    const prev = seen.get(key);
    if (!prev || (t.winRate || 0) > (prev.winRate || 0)) seen.set(key, t);
  }
}
const identityKey = (names, troop) => names.slice().sort().join("|") + "@" + (troop || "");
const ALL_SORTED = [...seen.values()].sort((a, b) => b.winRate - a.winRate);
const TOP = ALL_SORTED.slice(0, 30);

// ---- 批101: 四幻神(遊戲公認T0, 批111擴充第四隊拒馬弓)固定配置 —— 讀自 docs/app.js
// META_T0_TEAMS(唯讀)+meta_t0_teams.js合成注入層, 與 docs/league.js 固定隊注入共用同一份
// 權威資料(scratchpad/meta_t0_teams.js), 不各自維護副本。
const T0_ORDER = ["皇馬槍", "富貴騎", "法官盾", "拒馬弓"];
const metaT0Raw = loadMetaT0Teams();
const T0_TEAMS = T0_ORDER.map(key => {
  const cfg = metaT0Raw[key];
  if (!cfg) throw new Error(`docs/app.js META_T0_TEAMS 缺「${key}」, gen_ladder_report.js 需對齊`);
  const names = cfg.members.map(m => m.name);
  const missing = names.filter(n => !POOL[n]);
  if (missing.length) throw new Error(`四幻神「${key}」缺武將資料: ${missing.join("、")}`);
  const inh = cfg.members.map(m => (m.inh || []).slice());
  // 批120: bs 優先用 cfg.members[].bs(sgsdeck站版同陣容實戰兵書解析結果, 見
  // scratchpad/meta_t0_teams.js applySiteBookOverrides/paramsForFixedTeam), 缺者逐人退回
  // defaultParamsFor預設, 讓「vs四幻神」欄的對局用上實戰配書而非全員預設守書。
  const params = paramsForFixedTeam(POOL, Matchmaker, cfg);
  return { key, title: cfg.title || key, team: names, troop: cfg.troop, inh, params };
});
const T0_IDENTITY = new Map(T0_TEAMS.map(t0 => [identityKey(t0.team, t0.troop), t0]));

// 批143: 除四幻神外, 其餘sgsdeck站版T0參考隊(user裁決2026-07-30「先把網頁推薦的T0跟幻神隊伍
// 當作你的天梯對戰參考隊伍」) —— 供「vs T0站版平均」+「剋星Top3」兩新欄位使用。過濾成員名單
// 有人不在POOL的參考隊(如T0·蘇信神火弓/T0·陳翊神火弓, 劇本自創將蘇信/陳翊不在
// docs/data/generals.json, 見meta_t0_teams.js批143新增的filterFixedTeamsByPool)。
const rawAllFixed = loadAllFixedTeams();
const FOUR_GODS_KEYS = new Set(T0_ORDER);
const { teams: filteredFixed, skipped: skippedFixed } = filterFixedTeamsByPool(rawAllFixed, POOL);
if (skippedFixed.length) {
  console.log(`[gen_ladder_report] 批143: 略過 ${skippedFixed.length} 支缺武將資料的參考隊 — ` +
    skippedFixed.map(s => `${s.key}(缺${s.missing.join("、")})`).join("、"));
}
const OTHER_T0_TEAMS = Object.entries(filteredFixed)
  .filter(([key]) => !FOUR_GODS_KEYS.has(key))
  .map(([key, cfg]) => {
    const names = cfg.members.map(m => m.name);
    const inh = cfg.members.map(m => (m.inh || []).slice());
    const params = paramsForFixedTeam(POOL, Matchmaker, cfg);
    return { key, title: cfg.title || key, team: names, troop: cfg.troop, inh, params };
  });

// 批117: 四幻神即使名次落在Top-30外仍需顯示戰損比欄(user指名「Top-30每隊+四幻神badge隊」,
// 見批101既有「皇馬槍#103」名次落後案例, 非在Top-30就不會被本迴圈渲染到)——在Top-30後方
// 額外附加尚未在其中的四幻神隊記錄(用ALL_SORTED的真實名次, 非另編假名次), dedup by identity。
const topIdentities = new Set(TOP.map(t => identityKey(t.team, t.troop)));
const extraT0Rows = T0_TEAMS
  .map(t0 => {
    const key = identityKey(t0.team, t0.troop);
    if (topIdentities.has(key)) return null;
    const rec = seen.get(key);
    if (!rec) return null;
    return { rec, rank: ALL_SORTED.indexOf(rec) + 1 };
  })
  .filter(Boolean);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tierOf = nm => TAC_TIER[nm] ? `<span class="q q${TAC_TIER[nm]}">${TAC_TIER[nm]}</span>` : "";
const TYPEN = { active: "主動", command: "指揮", charge: "突擊", passive: "被動" };
const vsCls = wr => wr >= 0.6 ? "vs-good" : wr >= 0.4 ? "vs-mid" : "vs-bad";   // >60%綠/40-60%黃/<40%紅(沿用docs/style.css ls-good/mid/bad同色階慣例)
// 批117: 戰損比色階(user判準: >1.5綠/1.0-1.5黃/<1.0紅)。xr為null(資料未算/舊ratings.json
// 未含exchangeRatio欄位, 見league.js批117)時回傳中性樣式, 顯示端另處理「—」文字。
const xrCls = xr => xr == null ? "xr-na" : xr > 1.5 ? "xr-good" : xr >= 1.0 ? "xr-mid" : "xr-bad";
const xrText = xr => xr == null ? "—" : xr.toFixed(2);

// 批117: renderRow抽成函式(對稱Top-30與extraT0Rows共用同一套渲染, 見下方兩處呼叫點)——
// t=teamOutRec(讀自ratings.json, 含winRate/matches/exchangeRatio等), rank=真實名次(非陣列
// index, extraT0Rows的四幻神隊名次來自ALL_SORTED.indexOf, 可能是Top-30外的較大數字如#103)。
function renderRow(t, rank) {
  const inh = Matchmaker.pickInheritTactics(POOL, TAC_DATA, TAC_TIER, NONEQUIP, t.team, t.troop, null);
  const params = Matchmaker.defaultParamsFor(POOL, t.team);
  const members = t.team.map((n, mi) => {
    const g = POOL[n];
    const nat = g && g.tacticName && g.tacticName !== "—" ? g.tacticName : null;
    const natT = nat && TAC_DATA[nat];
    const inhList = (inh[mi] || []).map(nm => {
      const tt = TAC_DATA[nm];
      return `<div class="tac inh">${tierOf(nm)} ${esc(nm)} <small>${TYPEN[tt && tt.type] || ""}</small></div>`;
    }).join("") || `<div class="tac none">（無傳承）</div>`;
    const bs = (params.bs[mi] || []).map(b => esc(String(b).split("·").pop())).join("、") || "—";
    return `<div class="member">
      <div class="mname">${esc(n)} <small>${esc((g && g.faction) || "")}</small></div>
      <div class="tac nat">${nat ? `${tierOf(nat)} ${esc(nat)} <small>自帶·${TYPEN[natT && natT.type] || "?"}</small>` : `<span class="none">無自帶戰法</span>`}</div>
      ${inhList}
      <div class="bs">📖 ${bs}</div>
    </div>`;
  }).join("");

  // 批101: vs 四幻神各隊實測(該隊聯賽配置 vs 四幻神meta定稿配置, 各N=VS_T0_N場 SGZ.simulate)。
  // 批117: 附帶該場對局的即時exchange(SGZ.simulate()回傳, 我方視角敵損/我損, 見docs/engine.js
  // simulate()——這是「這隊vs這個特定對手」的專屬值, 與teamOutRec.exchangeRatio(vsK個隨機
  // 對手的聚合值)分母不同, 不可混用, 故各自獨立小字呈現)。
  const vsResults = T0_TEAMS.map(t0 => {
    const r = SGZ.simulate(POOL, t.team, t0.team, VS_T0_N, t.troop, t0.troop,
      params.bs, t0.params.bs, params.eq, t0.params.eq, params.ad, t0.params.ad, inh, t0.inh,
      scenario, 10, 10);
    return { key: t0.key, title: t0.title, winRate: r.winA, exchange: r.exchange };
  });
  const vsAvg = vsResults.reduce((s, x) => s + x.winRate, 0) / vsResults.length;
  const vsCells = vsResults.map(x =>
    `<span class="vscell ${vsCls(x.winRate)}">${esc(x.title)} <b>${(x.winRate * 100).toFixed(1)}%</b>` +
    `<small class="vsxr ${xrCls(x.exchange)}">戰損${xrText(x.exchange)}</small></span>`).join("");
  const vsRow = `<div class="vsrow"><span class="vslabel">vs 四幻神</span>${vsCells}` +
    `<span class="vscell avg ${vsCls(vsAvg)}">平均 <b>${(vsAvg * 100).toFixed(1)}%</b></span></div>`;

  // 批143: vs 其餘T0站版參考隊(除四幻神外, OTHER_T0_TEAMS)——樣本數較小(VS_T0SITE_N), 只顯示
  // 「T0站版平均」+勝率最低的3個「剋星」隊, 不逐隊全展開(user規格: 參考隊集擴大到30+支後欄位
  // 太多, 只展現平均+剋星Top3供快速判讀「這隊怕誰」)。
  const siteResults = OTHER_T0_TEAMS.map(site => {
    const r = SGZ.simulate(POOL, t.team, site.team, VS_T0SITE_N, t.troop, site.troop,
      params.bs, site.params.bs, params.eq, site.params.eq, params.ad, site.params.ad, inh, site.inh,
      scenario, 10, 10);
    return { key: site.key, title: site.title, winRate: r.winA, exchange: r.exchange };
  });
  const siteAvg = siteResults.length ? siteResults.reduce((s, x) => s + x.winRate, 0) / siteResults.length : null;
  const worst3 = siteResults.slice().sort((a, b) => a.winRate - b.winRate).slice(0, 3);
  const siteRow = siteResults.length ? `<div class="vsrow">` +
    `<span class="vslabel">vs T0站版(${siteResults.length}隊)</span>` +
    `<span class="vscell avg ${vsCls(siteAvg)}">T0站版平均 <b>${(siteAvg * 100).toFixed(1)}%</b></span>` +
    worst3.map(x =>
      `<span class="vscell ${vsCls(x.winRate)}">剋星・${esc(x.title)} <b>${(x.winRate * 100).toFixed(1)}%</b>` +
      `<small class="vsxr ${xrCls(x.exchange)}">戰損${xrText(x.exchange)}</small></span>`).join("") +
    `</div>` : "";

  // 批101: 此隊本身若恰為四幻神其中一隊(姓名集合+兵種相同), 行首加識別badge。
  const selfT0 = T0_IDENTITY.get(identityKey(t.team, t.troop));
  const badge = selfT0 ? `<span class="t0badge">👑 四幻神・${esc(selfT0.title)}</span>` : "";
  // 批117: 戰損比欄(user判準: 「幻神的意思當然是戰損比優秀」——與勝率並列顯示, 讀自
  // ratings.json teamOutRec.exchangeRatio(docs/league.js算好寫入, 見批117)。舊ratings.json
  // (本批未重跑正式資料)無此欄位時exchangeRatio為undefined, xrCls/xrText皆已對null/undefined
  // 一視同仁回傳「—」中性樣式, 不會顯示壞資料或拋例外。
  const xr = t.exchangeRatio == null ? null : t.exchangeRatio;
  // 批143: title文字更新——聯賽對手母體已從「K個隨機池內對手」改為「固定參考隊gauntlet」。
  const xrBadge = `<span class="xr ${xrCls(xr)}" title="敵損/我損, 聯賽vs固定參考隊gauntlet的加權平均(批143)">戰損比 ${xrText(xr)}</span>`;

  return `<div class="team">
    <div class="thead"><span class="rank">#${rank}</span>${badge}<span class="troop">${esc(t.troop || "?")}兵</span>
      ${xrBadge}<span class="wr">${(t.winRate * 100).toFixed(1)}%</span><small>${t.matches || 0} 場</small></div>
    <div class="members">${members}</div>
    ${vsRow}
    ${siteRow}
  </div>`;
}

const rows = [
  ...TOP.map((t, i) => renderRow(t, i + 1)),
  ...extraT0Rows.map(({ rec, rank }) => renderRow(rec, rank)),
].join("\n");

const html = `<!DOCTYPE html>
<html lang="zh-Hant"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1">
<title>隊伍天梯完整配置 · 三國志戰略版模擬器</title>
<style>
:root{--bg:#171310;--card:#221b14;--line:#3a2f22;--ink:#e8dcc8;--gold:#d4a850;--sub:#9a8a6e}
*{box-sizing:border-box;margin:0;padding:0}
body{background:var(--bg);color:var(--ink);font:15px/1.55 "Microsoft JhengHei",system-ui,sans-serif;padding:18px;max-width:1080px;margin:0 auto}
h1{color:var(--gold);font-size:1.35em;margin-bottom:4px}
.meta{color:var(--sub);font-size:.85em;margin-bottom:14px}
.note{background:#2a2018;border:1px solid var(--line);border-radius:8px;padding:8px 12px;font-size:.85em;color:var(--sub);margin-bottom:16px}
.team{background:var(--card);border:1px solid var(--line);border-radius:10px;margin-bottom:14px;overflow:hidden}
.thead{display:flex;align-items:center;gap:12px;padding:9px 14px;background:#2a2016;border-bottom:1px solid var(--line)}
.rank{color:var(--gold);font-weight:700;font-size:1.15em;min-width:44px}
.troop{background:#3a2c18;border:1px solid var(--line);border-radius:5px;padding:1px 8px;font-size:.9em}
.wr{color:var(--gold);font-weight:700;font-size:1.1em;margin-left:auto}
.thead small{color:var(--sub)}
.members{display:grid;grid-template-columns:repeat(auto-fit,minmax(240px,1fr));gap:1px;background:var(--line)}
.member{background:var(--card);padding:10px 14px}
.mname{font-weight:700;margin-bottom:6px}
.mname small{color:var(--sub);font-weight:400}
.tac{padding:2px 0;font-size:.94em}
.tac small{color:var(--sub)}
.tac.nat{border-bottom:1px dashed var(--line);padding-bottom:5px;margin-bottom:4px}
.none{color:#6a5c48}
.bs{margin-top:6px;font-size:.82em;color:var(--sub)}
.q{display:inline-block;width:17px;height:17px;line-height:17px;text-align:center;border-radius:4px;font-size:.75em;font-weight:700;margin-right:2px}
.qS{background:#8a5c20;color:#ffe2a8}.qA{background:#5c4a7a;color:#dcd0f0}.qB{background:#3a5c3a;color:#c8e8c8}
.t0badge{background:#5c3a10;border:1px solid #a87830;color:#ffdca0;border-radius:5px;padding:1px 8px;font-size:.85em;font-weight:700}
.vsrow{display:flex;flex-wrap:wrap;align-items:center;gap:6px;padding:8px 14px;background:#1c1610;border-top:1px solid var(--line)}
.vslabel{color:var(--sub);font-size:.82em;margin-right:2px}
.vscell{border-radius:5px;padding:2px 8px;font-size:.85em;border:1px solid var(--line)}
.vscell b{font-weight:700}
.vscell.avg{margin-left:auto;font-weight:700}
.vs-good{background:rgba(58,160,90,.16);color:#8fd6a0;border-color:rgba(58,160,90,.4)}
.vs-mid{background:rgba(201,162,39,.14);color:#e8cf7a;border-color:rgba(201,162,39,.4)}
.vs-bad{background:rgba(200,70,70,.14);color:#e89a9a;border-color:rgba(200,70,70,.4)}
.vsxr{display:block;font-size:.85em;opacity:.85;font-weight:400}
/* 批117: 戰損比欄+vs四幻神小字色階(user判準: >1.5綠/1.0-1.5黃/<1.0紅, 獨立於vs-*的勝率色階) */
.xr{border-radius:5px;padding:1px 8px;font-size:.85em;font-weight:700;border:1px solid var(--line)}
.xr-good{background:rgba(58,160,90,.16);color:#8fd6a0;border-color:rgba(58,160,90,.4)}
.xr-mid{background:rgba(201,162,39,.14);color:#e8cf7a;border-color:rgba(201,162,39,.4)}
.xr-bad{background:rgba(200,70,70,.14);color:#e89a9a;border-color:rgba(200,70,70,.4)}
.xr-na{background:transparent;color:var(--sub)}
.vsxr.xr-good{color:#8fd6a0}.vsxr.xr-mid{color:#e8cf7a}.vsxr.xr-bad{color:#e89a9a}.vsxr.xr-na{color:var(--sub)}
@media(prefers-color-scheme:light){body{filter:none}}
</style></head><body>
<h1>🏆 隊伍天梯完整配置 Top ${TOP.length}${extraT0Rows.length ? ` + ${extraT0Rows.length}` : ""}</h1>
<div class="meta">評分日期 ${esc(meta.date || "?")} · 隊池 ${esc(String(meta.teamPoolSize || "?"))} · 批66b/67/68修正入評 · 批101新增vs四幻神實測欄(各${VS_T0_N}場) · 批117新增戰損比欄 · 批143評分基準改固定參考隊gauntlet+新增vs T0站版平均/剋星Top3(各${VS_T0SITE_N}場, 共${OTHER_T0_TEAMS.length}支站版參考隊)</div>
<div class="note">⚠ 傳承戰法/兵書為聯賽模擬實際使用的自動配置（配將器決定性指派，同隊同結果）——代表「此陣容在本模擬的最優近似配法」，非官方攻略配法。兵書/養成為預設滿紅。「vs四幻神」欄為該隊 vs 遊戲公認T0強隊(皇馬槍/富貴騎/法官盾/拒馬弓, docs/app.js+meta_t0_teams.js定稿配置)的實測勝率, >60%綠/40~60%黃/&lt;40%紅, 各附該場對局的戰損比小字。「vs T0站版」欄(批143新增)=該隊 vs 其餘${OTHER_T0_TEAMS.length}支sgsdeck站版T0參考隊(除四幻神外)的「平均勝率」+勝率最低的3個「剋星」隊, 樣本較小(${VS_T0SITE_N}場/隊, 隊數多故不逐隊全展開)。「戰損比」欄=該隊聯賽vs固定參考隊gauntlet(批143: 四幻神+sgsdeck站版T0全套, user裁決2026-07-30「把網頁推薦的T0跟幻神隊伍當作天梯對戰參考隊伍」, 取代舊「隨機K個池內對手」)的敵損/我損加權平均(user判準: 幻神的意思即戰損比優秀), >1.5綠/1.0-1.5黃/&lt;1.0紅。名次落在Top-30外的四幻神隊仍附加顯示於列表末尾(真實名次)。批143前後的勝率/戰損比因對手母體改變不可直接比較, 詳見docs/data/ratings.json metadata.scoringMethod。</div>
${rows}
</body></html>`;

const OUT_PATH = OUT_OVERRIDE || path.join(__dirname, "..", "docs", "ladder_report.html");
fs.mkdirSync(path.dirname(OUT_PATH), { recursive: true });
fs.writeFileSync(OUT_PATH, html, "utf-8");
console.log(`已生成 ${OUT_PATH} —`, TOP.length, `隊(+${extraT0Rows.length}四幻神外圍) · vs四幻神各` + VS_T0_N + `場 · vsT0站版(${OTHER_T0_TEAMS.length}隊)各` + VS_T0SITE_N + "場 · 含戰損比欄");
