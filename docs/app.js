"use strict";
let RAW = {}, POOL = {}, TECH_OPTIONS = {};   // TECH_OPTIONS: 各欄可選特技名單(權威, 來自參考app)
let TAC_TYPE = {}, TAC_KIND = {};             // 戰法名→引擎type / 名→原始kind(分類來源)
let NONEQUIP = new Set();                      // 不可裝備(自帶INNATE / 內政INTERNAL),戰法選單一律排除
let TAC_TIER = {};                            // 戰法名→品質階 S/A/B
let TAC_DATA = {};                            // 戰法名→完整解析物件(coef/rate/n/effects/_est), 供效果摘要生成
let TAC_LIST = [];                            // 需求1: 戰法列表資料源(tactics_parsed.json原始物件陣列, 已排除EXCLUDED_TACTICS)
// 需求4(UI四項, app.js層): 戰法列表/選單一律不得列出的名單, 集中管理於此一個 Set——目前
// root data(tactics_parsed.json)已將三軍之眾標為 type:"none"(資料層修正, 由資料維護者處理,
// 非本檔改動), load()內既有的「type:"none"併入EXCLUDED_TACTICS」邏輯已能自動涵蓋它; 這裡
// 仍保留具名的"三軍之眾"字面量作 defense-in-depth(若資料層未來又回歸誤植, 這裡不受影響)。
// 本常數只服務 app.js 自己的戰法列表/選單渲染, 不跨檔案匯出——matchmaker.js 的傳承戰法指派
// 邏輯由資料維護者另行處理(該檔本次未改動, 見 git diff)。
const EXCLUDED_TACTICS = new Set(["三軍之眾"]);
// 批56: 內政將(不上陣戰鬥)——單一來源取自 matchmaker.js 的清單, 選卡/選將清單一律排除。
const INTERNAL_GENERALS = (typeof Matchmaker !== "undefined" && Matchmaker.INTERNAL_GENERALS) || new Set();
let EQUIP_SRC = {};                           // 特技名→原文效果說明(equips_effects_source.json)
let RATINGS = null;                           // 批51: 武將名→{winRate,tier,rank,teams,...}(data/ratings.json), 缺失時維持null優雅降級
let RATINGS_META = null;                      // ratings.json.metadata(天梯頁說明)
let LADDER_TEAMS = [];                        // 去重後的聯賽隊伍榜(依 winRate 降冪, 見 buildLadderTeams)
// 批65 user裁決: 單將排名廢除(「不是真實陣容對戰 沒意義」), 天梯僅隊伍榜(ladderMode/ladderTier已移除)。
let ladderTroop = "", ladderLimit = 50;
const FACBG = { "魏": "var(--魏)", "蜀": "var(--蜀)", "吳": "var(--吳)", "群": "var(--群)" };
const STATN = { force: "武力", intel: "智力", command: "統率", speed: "速度", all: "全屬性" };
const TYPEN = { active: "主動", charge: "突擊", command: "指揮", passive: "被動" };
const TROOPS = ["騎", "盾", "弓", "槍", "器"];
const cardSrc = n => "cards/" + encodeURIComponent(n) + ".webp";
const teams = { A: [null, null, null], B: [null, null, null] };
const troops = { A: "", B: "" };                  // "" = 自動(依隊伍適性)
const campLv = { A: 10, B: 10 };                  // 批36: 兵種營等級(0~10)。預設10——玩家後期普遍滿級
const bsel = { A: [null, null, null], B: [null, null, null] };  // 各將兵書(null=預設主兵書)
const eqsel = { A: [{}, {}, {}], B: [{}, {}, {}] };            // 各將裝備 {type:[特技,...]} 每欄最多2(雙特技)→全身最多8
const EQUIP_SLOTS = [{ t: "武器", l: "武器" }, { t: "防具", l: "護甲" }, { t: "坐騎", l: "馬匹" }, { t: "寶物", l: "寶物" }];
const eqSlot = (cfg, t) => { const v = cfg && cfg[t]; return Array.isArray(v) ? v.filter(Boolean) : (v ? [v] : []); };  // 容錯: 舊字串/新陣列
const eqNames = cfg => EQUIP_SLOTS.flatMap(s => eqSlot(cfg, s.t).map(n => s.t + "·" + n));   // 攤平成複合鍵"type·name"名單(最多8)→引擎合併effects(同名跨欄位如"無畏"靠複合鍵不互蓋, 引擎按基底名稱去重只生效一件)
function eqByType(g, type) {
  const opts = (TECH_OPTIONS[type] || []).slice();           // 權威通用特技名單
  for (const e of Object.values(SGZ.equips())) {              // 加上該將專屬特技(專屬不在通用名單)
    if (e.type === type && e.exclusive && (e.exclusive === g.name || e.exclusive.includes(g.name)) && !opts.includes(e.name)) opts.push(e.name);
  }
  if (!opts.length) return Object.values(SGZ.equips()).filter(e => e.type === type && (!e.exclusive || e.exclusive === g.name)).map(e => e.name);  // 後備: 名單未載入
  return opts;
}
function eqSummary(cfg) {
  const on = EQUIP_SLOTS.map(s => [s, eqSlot(cfg, s.t)]).filter(([, v]) => v.length);
  return on.length ? on.map(([s, v]) => `${s.l[0]}·${v.join("+")}`).join(" ") : "無";
}
const builds = { A: [null, null, null], B: [null, null, null] }; // 養成(null=預設: 進階滿+主屬性)
const inhsel = { A: [[], [], []], B: [[], [], []] };           // 各將傳承戰法(最多2)
let TACTIC_NAMES = [];                                          // 全戰法名(供傳承選)
let SEASON_MODS = {}, CURRENT_SEASON = null;                    // 賽季修正 / 當前賽季 id
let BASE_GENERALS = [];                       // 原始武將列表(重建 POOL 用)
let BASE_TACTICS = [];                        // 原始戰法列表
let BASE_BINGSHU = [], BASE_BONDS = [], BASE_EQUIPS = [];
let DOUWEI_DATA = null;                       // docs/data/douwei.json
let CUSTOM_GENS = [];                         // 英雄命世自創/都尉 raw 列表(進配將)
const CUSTOM_LS_KEY = "sgsMingshiCustoms_v1";
const MINGSHI_SEASON = "pk_yingxiong_mingshi";
const STAT4 = ["force", "intel", "command", "speed"];
const STATLAB = { force: "武", intel: "智", command: "統", speed: "速" };
const maxAdv = g => (g.stars >= 5 ? 5 : 4);
const poolSize = (adv, col) => 50 + adv * 10 + (col ? 10 : 0);   // 加點池: 50 + 進階×10 + 典藏×10
const primaryStat = g => STAT4.reduce((a, b) => g.base[b] > g.base[a] ? b : a);
function defaultBuild(g) {                          // 預設: 進階滿、不典藏、點全加最高屬性
    const adv = maxAdv(g);
    return { advance: adv, collection: false, alloc: { [primaryStat(g)]: poolSize(adv, false) } };
}
const getBuild = (side, i) => builds[side][i] || defaultBuild(POOL[teams[side][i]]);
const combatPct = bd => (bd.advance + (bd.collection ? 1 : 0)) * 0.02;   // 進階/典藏: 每階+2%攻防
const buildAdd = (bd, bsOn) => ({ ...bd.alloc, amp: bsOn ? combatPct(bd) : 0, mitig: bsOn ? combatPct(bd) : 0 });
// 兵書 6 類別(顏色/圖示) — PK 賽季: 1 主兵書 + 2 副兵書
const BINGSHU_CAT = {
  "作戰": { c: "#c0392b", i: "⚔" }, "虛實": { c: "#8e44ad", i: "🚩" }, "軍形": { c: "#2e86de", i: "🛡" },
  "九變": { c: "#16a085", i: "☯" }, "始計": { c: "#b7950b", i: "⛑" }, "用間": { c: "#7f8c8d", i: "🥷" },
};
const SUBS_MAX = 2;
const bsKey = (cat, nm) => cat + "·" + nm;
function catList(g) { return g.bingshuOptions ? Object.keys(g.bingshuOptions) : (g.bingshuCats || []); }
function mainsFor(g, cat) {                          // 該將該類別的主兵書(優先用 bingshuOptions)
  if (!cat) return [];
  if (g.bingshuOptions && g.bingshuOptions[cat]) return (g.bingshuOptions[cat].primary || []).map(nm => bsKey(cat, nm));
  return SGZ.mainByCat()[cat] || [];
}
function subsFor(g, cat) {
  if (!cat) return [];
  if (g.bingshuOptions && g.bingshuOptions[cat]) return (g.bingshuOptions[cat].secondary || []).map(nm => bsKey(cat, nm));
  return SGZ.subByCat()[cat] || [];
}
function defaultBingshuCfg(g) {
  const cat = catList(g)[0] || null;
  return { on: true, category: cat, main: mainsFor(g, cat)[0] || null, subs: subsFor(g, cat).slice(0, SUBS_MAX) };
}
const getBsel = (side, i) => bsel[side][i] || defaultBingshuCfg(POOL[teams[side][i]]);
const bsNames = cfg => cfg.on ? [...new Set([cfg.main, ...(cfg.subs || [])].filter(Boolean))] : [];
const bsLabel = k => (k && k.includes("·")) ? k.split("·")[1] : (k || "—");
function bselSummary(cfg) {
  if (!cfg.on) return "兵書：<b>關</b>";
  const m = BINGSHU_CAT[cfg.category] || { i: "📖" };
  return `<span style="color:${m.c || "var(--gold2)"}">${m.i} ${cfg.category || "—"}</span>・${bsLabel(cfg.main)}＋${(cfg.subs || []).filter(Boolean).length}副`;
}
function setAll(side, red) {                        // 一鍵滿紅(進階滿+典藏+主屬性+開兵書) / 白板
  teams[side].forEach((n, i) => {
    if (!n) return;
    const g = POOL[n];
    if (red) {
      const adv = maxAdv(g);
      builds[side][i] = { advance: adv, collection: true, alloc: { [primaryStat(g)]: poolSize(adv, true) } };
      bsel[side][i] = defaultBingshuCfg(g);
    } else {
      builds[side][i] = { advance: 0, collection: false, alloc: {} };
      bsel[side][i] = { on: false, category: null, main: null, subs: [] };
    }
  });
  renderSlots(side);
  $("#simResult").classList.add("hidden");
}
function teamParams(side) {                         // 收集一隊的模擬參數
  const names = [], bs = [], eq = [], ad = [], inh = [];
  teams[side].forEach((n, i) => {
    if (n) { names.push(n); bs.push(bsNames(getBsel(side, i))); eq.push(eqNames(eqsel[side][i])); ad.push(buildAdd(getBuild(side, i), getBsel(side, i).on)); inh.push((inhsel[side][i] || []).filter(Boolean)); }
  });
  return { names, bs, eq, ad, inh };
}
function optimizeTeam() {                           // 為我方試 5 兵種, 模擬找最佳
  const pa = teamParams("A"), pb = teamParams("B");
  if (!pa.names.length) { alert("先放我方武將"); return; }
  const hasB = pb.names.length > 0;
  const foe = hasB ? pb.names : ["呂布", "趙雲", "關羽"];   // 無敵方則對基準隊
  const tb = hasB ? effTroop("B") : null;
  let best = null;
  for (const tr of SGZ.TROOPS) {
    const r = SGZ.simulate(POOL, pa.names, foe, 1000, tr, tb, pa.bs, hasB ? pb.bs : null,
      pa.eq, hasB ? pb.eq : null, pa.ad, hasB ? pb.ad : null, pa.inh, hasB ? pb.inh : null, CURRENT_SEASON, campLv.A, hasB ? campLv.B : 0);
    if (!best || r.winA > best.win) best = { troop: tr, win: r.winA };
  }
  troops.A = best.troop;
  document.querySelector('.troop[data-side="A"]').value = best.troop;
  renderSlots("A");
  const res = $("#simResult"); res.classList.remove("hidden");
  res.innerHTML = `<div>🔧 我方最佳兵種：<b class="gold">${best.troop}</b>　勝率 <b class="gold">${(best.win * 100).toFixed(0)}%</b>　${hasB ? "vs 敵方" : "vs 基準隊"}</div>`;
}
const $ = s => document.querySelector(s);
const pct = v => (v * 100).toFixed(0);
const APT_PCT = { S: 1.2, A: 1.0, B: 0.85, C: 0.7, D: 0.55 };
const aptOf = (g, t) => g.apt[t] || "-";
const aptMul = (g, t) => APT_PCT[g.apt[t]] ?? 0.85;

function effTroop(side) {                          // 該隊實際採用兵種
  if (troops[side]) return troops[side];
  const m = teams[side].filter(Boolean);
  return m.length ? SGZ.teamTroop(POOL, m) : "騎";
}
function statStr(g, t, add) {                       // 套養成加點 + 兵種適性後的面板
  const m = aptMul(g, t), a = add || {};
  return STAT4.map(s => `${STATLAB[s]}${(g.base[s] + (a[s] || 0)) * m | 0}`).join(" ");
}
function aptBadges(g) {
  return TROOPS.map(t => `<span class="apt ${g.apt[t] || ""}">${t}${aptOf(g, t)}</span>`).join("");
}

function effText(e) {
  switch (e.k) {
    case "amp": return e.who === "enemy" && e.val < 0
      ? `削弱敵方傷害 ${pct(-e.val)}%` : `${e.who === "self" ? "自身" : "我方"}增傷 +${pct(e.val)}%`;
    case "mitig": return `${e.who === "self" ? "自身" : "我方"}減傷 ${pct(e.val)}%`;
    case "stun": return `控制敵方 ${e.dur} 回合`;
    case "heal": return `治療我方（治療率 ${pct(e.coef)}%）`;
    case "stat": { const d = ((e.mult || 1) - 1) * 100; const w = e.who === "enemy" ? "敵方" : (e.who === "self" ? "自身" : "我方");
      return `${w} ${STATN[e.stat] || e.stat} ${d >= 0 ? "+" : ""}${d.toFixed(0)}%`; }
    case "dot": return `持續傷害敵方（每回合 ${pct(e.coef)}%）`;
    case "settle": return `猛毒結算·疊滿爆發（基礎 ${pct(e.base)}%＋每層 ${pct(e.per)}%）`;
    case "extra": return `連擊／追擊（${e.val} 次）`;
    case "redirect": return `傷害轉移·代承 ${pct(e.share)}%`;
    case "stack": return `疊加增益（每回合 +${pct(e.per)}%，上限 ${e.max} 層）`;
    case "decay": return `衰減增益（開場 +${pct(e.v0)}%）`;
    case "swap": return `武智互換`;
    case "pierce": return `看破·無視減傷 ${pct(e.val)}%`;
    case "counter": return `反擊（${pct(e.coef)}%）`;
    case "insight": return `${e.who === "enemy" ? "敵方" : "我方"}洞察 ${e.dur} 回合`;
    case "rateup": return `${e.who === "leader" ? "主將" : "我方"}主動發動率 +${pct(e.val)}%`;
    case "chargeup": return `${e.who === "leader" ? "主將" : "我方"}突擊發動率 +${pct(e.val)}%`;
    case "first": return `${e.who === "leader" ? "主將" : "我方"}先手 ${e.dur} 回合`;
    case "lifesteal": return `倒戈 ${pct(e.val)}%（${e.dur} 回合）`;
    case "healblock": return `禁療敵方 ${e.dur} 回合`;
    case "shield": return `我方護盾（${e.dur} 回合）`;
    case "dodge": return `我方閃避 ${pct(e.prob)}%（${e.dur} 回合）`;
    case "taunt": return `嘲諷敵方 ${e.dur} 回合`;
    case "surehit": return `必中 ${e.dur} 回合`;
    case "disarm": return `繳械敵方 ${e.dur} 回合`;
    case "silence": return `計窮敵方 ${e.dur} 回合`;
    default: return e.k;
  }
}
function tacticHTML(g) {
  const t = g.tactic;
  if (!t) return `<div class="eff">${g.tacticName}（資料未建模）</div>`;
  const head = `${g.tacticName}　<small>[${TYPEN[t.type] || t.type}${t.coef ? ` · 傷害率 ${pct(t.coef)}%` : ""}${t.rate < 1 ? ` · 發動 ${pct(t.rate)}%` : ""}]</small>`;
  const fx = (t.effects || []).map(e => `<div class="eff">▸ ${effText(e)}</div>`).join("");
  return `<div class="eff" style="border-color:var(--gold2)"><b>${head}</b></div>${fx}`;
}
const facBadge = f => `<span class="fac" style="background:${FACBG[f] || "#777"}">${f}</span>`;

// 批65 user裁決: 單將排名/T階廢除——「不是真實陣容對戰 沒意義」。圖鑑不再畫單將徽章
// (leagueBadge保留空殼讓既有呼叫點零改動), 詳情頁聯賽行改為「此將所屬最強實戰隊伍」
// (真實陣容+該隊實測勝率), 不再出現全池第N名/T階等單將排名框架。
function leagueBadge() { return ""; }
function leagueWinRateLine(name) {
  const r = RATINGS && RATINGS[name];
  if (!r || r.winRate == null) return "";
  const isGuest = r.scoreSource === "guest";
  const repTeam = isGuest ? r.guestTeam : r.anchorTeam;
  if (!repTeam || !repTeam.team) return "";
  const teamWin = repTeam.winRate != null ? repTeam.winRate : r.winRate;
  const caveat = r.dataComplete === false
    ? `<span style="color:#8a7c5c">　⚠ 戰法資料未建模，僅供參考</span>` : "";
  return `<div class="sub" style="margin-top:4px">🏆 所屬最強實戰隊伍：[${repTeam.troop || "?"}兵] ${repTeam.team.join("／")}　勝率 <b class="gold">${pct(teamWin)}%</b>${caveat}</div>`;
}

function tacSummaryParts(t) {                                   // 戰法效果摘要組件(供選單短摘要+hover完整版共用)
  if (!t) return [];
  const parts = [];
  if (t.coef) parts.push(`傷害率${pct(t.coef)}%${t.n > 1 ? `×${t.n}人` : ""}${t.nMax && t.nMax > t.n ? `~${t.nMax}` : ""}`);
  if (t.rate < 1) parts.push(`${pct(t.rate)}%發動`);
  (t.effects || []).forEach(e => parts.push(effText(e)));
  return parts;
}
function tacSummary(name, full) {                               // 短摘要(≤40字,選單用) / 完整版(hover title用)
  const t = TAC_DATA[name];
  if (!t) return "";
  const parts = tacSummaryParts(t);
  if (!parts.length) return "";
  const est = t._est ? "（估）" : "";
  if (full) return parts.join("・") + est;
  let s = parts.join("·");
  if (s.length > 40) s = s.slice(0, 39) + "…";
  return s + est;
}

// 遊戲實際 T0 對手池（user 確認：皇馬槍／富貴騎／法官盾 = 當前環境 T0 等級）。
// 權威用途: (1) 敵方預設一鍵套用 (2)「天梯實戰評分」的主基準對手（真實模擬勝率）。
// 配置: 三將+兵種+傳承為 meta 定稿; 兵書/養成評分時用滿紅預設(defaultParamsFor)。
// 已知資料缺口: SP 郭嘉 generals.tactic 可能未連結「經天緯地」, 自帶不進模擬, 傳承仍生效。
const META_T0_TEAMS = {
  "皇馬槍": {
    tier: "T0", troop: "槍",
    title: "皇馬槍", blurb: "SP 馬超／SP 皇甫嵩／許攸 · 槍 · 遊戲實際 T0",
    members: [
      { name: "SP 馬超",   inh: ["當鋒摧決", "摧鋒斷刃"] },   // 批66 user校正: meta配法=當鋒+摧鋒斷刃(原agy查證誤植速乘其利)
      { name: "SP 皇甫嵩", inh: ["草船借箭", "威謀靡亢"] },
      { name: "許攸",      inh: ["解煩衛", "臨危救主"] },
    ],
  },
  "富貴騎": {
    tier: "T0", troop: "騎",
    title: "富貴騎", blurb: "SP 荀彧／SP 郭嘉／賈詡 · 騎 · 遊戲實際 T0",
    members: [
      { name: "SP 荀彧", inh: ["竭力佐謀", "刮骨療毒"] },
      { name: "SP 郭嘉", inh: ["奪魂挾魄", "上兵伐謀"] },
      { name: "賈詡",    inh: ["暫避其鋒", "偽書相間"] },
    ],
  },
  "法官盾": {
    tier: "T0", troop: "盾",
    title: "法官盾", blurb: "SP 法正／SP 關羽／劉備 · 盾 · 遊戲實際 T0",
    members: [
      { name: "SP 法正", inh: ["蓄勢待發", "非攻制勝"] },
      { name: "SP 關羽", inh: ["忠勇義烈", "以寡敵眾"] },
      { name: "劉備",    inh: ["藤甲兵", "草船借箭"] },
    ],
  },
};
// 向後相容別名（舊程式碼 / 預設鈕 data-preset 仍用 PRESET_TEAMS）
const PRESET_TEAMS = META_T0_TEAMS;
function applyPreset(key) {                  // 套用 T0 隊到敵方(B): 三將+兵種+傳承, 兵書/裝備/養成留預設後可一鍵滿紅
  const p = META_T0_TEAMS[key] || PRESET_TEAMS[key];
  if (!p) return;
  const missing = p.members.filter(m => !POOL[m.name]).map(m => m.name);
  if (missing.length) { alert(`T0 隊「${key}」缺少武將資料：${missing.join("、")}（資料可能已異動）`); return; }
  teams.B = p.members.map(m => m.name);
  troops.B = p.troop;
  bsel.B = [null, null, null];
  eqsel.B = [{}, {}, {}];
  builds.B = [null, null, null];
  inhsel.B = p.members.map(m => (m.inh || []).slice());
  const sel = document.querySelector('.troop[data-side="B"]');
  if (sel) sel.value = p.troop;
  setAll("B", true);                         // T0 對手預設滿紅, 與評分口徑一致
  $("#simResult").classList.add("hidden");
}

// ---- 天梯榜(聯賽 ratings.json) ----
// 資料僅含 team 三將 + troop + 勝率; 不含傳承/兵書(聯賽管線 matchmaker 內部有配, 但未寫回 ratings)。
// 帶入對戰時: 三將+兵種+預設兵書/養成, 傳承留空(使用者可再補), 避免假裝有完整配置。
function buildLadderTeams() {
  if (!RATINGS) return [];
  const seen = new Map();
  for (const rec of Object.values(RATINGS)) {
    if (!rec || !Array.isArray(rec.teams)) continue;
    for (const t of rec.teams) {
      if (!t || !Array.isArray(t.team) || t.team.length !== 3) continue;
      const key = t.team.slice().sort().join("|") + "@" + (t.troop || "");
      const prev = seen.get(key);
      if (!prev || (t.winRate || 0) > (prev.winRate || 0)
          || ((t.winRate || 0) === (prev.winRate || 0) && (t.matches || 0) > (prev.matches || 0))) {
        seen.set(key, {
          team: t.team.slice(),
          troop: t.troop || "",
          winRate: t.winRate || 0,
          matches: t.matches || 0,
          isGuestBuilt: !!t.isGuestBuilt,
        });
      }
    }
  }
  return Array.from(seen.values())
    .sort((a, b) => (b.winRate - a.winRate) || (b.matches - a.matches))
    .map((t, i) => Object.assign({ rank: i + 1 }, t));
}
/** 把聯賽隊伍寫入配將模擬的 A 或 B(直接複製到對戰) */
function applyLadderTeam(row, side, opts) {
  opts = opts || {};
  side = side === "B" ? "B" : "A";
  if (!row || !row.team || !row.team.length) return;
  const missing = row.team.filter(n => !POOL[n]);
  if (missing.length) {
    alert(`天梯隊缺少武將資料：${missing.join("、")}（POOL 可能未載入或資料異動）`);
    return;
  }
  teams[side] = row.team.map(n => n);
  while (teams[side].length < 3) teams[side].push(null);
  teams[side] = teams[side].slice(0, 3);
  troops[side] = row.troop || "";
  bsel[side] = [null, null, null];           // 預設兵書(依武將定位)
  eqsel[side] = [{}, {}, {}];
  builds[side] = [null, null, null];         // 預設滿紅養成
  // 傳承: 若呼叫端有帶 inh 則用, 否則空(聯賽 JSON 未存傳承)
  inhsel[side] = row.team.map((_, i) => {
    const src = (row.inh && row.inh[i]) || [];
    const a = src.slice(0, 2);
    while (a.length < 2) a.push(null);
    return a;
  });
  const sel = document.querySelector(`.troop[data-side="${side}"]`);
  if (sel) sel.value = troops[side];
  // 預設滿紅, 方便直接開打(與「一鍵滿紅」一致語意)
  if (opts.red !== false) setAll(side, true);
  else renderSlots(side);
  $("#simResult").classList.add("hidden");
  if (opts.goSim !== false) {
    document.querySelector('.tab[data-tab="sim"]').click();
    const teamsEl = document.querySelector(".teams");
    if (teamsEl) teamsEl.scrollIntoView({ behavior: "smooth", block: "start" });
  }
}
function renderLadderMeta() {
  const el = $("#ladderMeta");
  if (!el) return;
  if (!RATINGS) {
    el.textContent = "⚠ 未載入 ratings.json，天梯不可用（請確認 docs/data/ratings.json）";
    return;
  }
  const m = RATINGS_META || {};
  const parts = [];
  if (m.date) parts.push("評分日期 " + m.date);
  if (m.batch) parts.push(m.batch);
  if (m.generalsCovered != null) parts.push(`覆蓋 ${m.generalsCovered}/${m.generalsTotal || "?"} 將`);
  if (m.teamPoolSize != null) parts.push(`隊池 ${m.teamPoolSize}`);
  if (m.tierSplit) parts.push(`S${m.tierSplit.sCount}/A${m.tierSplit.aCount}/B${m.tierSplit.bCount}/C${m.tierSplit.cCount}`);
  parts.push(`去重隊伍 ${LADDER_TEAMS.length}`);
  el.textContent = parts.join(" · ") + "　·　＊聯賽僅記錄三將+兵種勝率, 帶入後傳承戰法請自行補(兵書/養成預設滿紅)";
}
let LADDER_VIEW = [];                           // 當前列表快照(按鈕 data-i 索引, 避免 JSON 塞 attribute)
function renderLadder() {
  const list = $("#ladderList");
  const countEl = $("#ladderCount");
  if (!list) return;
  if (!RATINGS) {
    list.innerHTML = `<div class="ladder-empty">無評分資料</div>`;
    if (countEl) countEl.textContent = "";
    LADDER_VIEW = [];
    return;
  }
  const q = (($("#ladderSearch") && $("#ladderSearch").value) || "").trim();
  const limit = ladderLimit || 50;

  {
    // 隊伍天梯(批65 user裁決: 單將天梯已移除——非真實陣容對戰無意義, 僅列真實隊伍)
    let rows = LADDER_TEAMS.slice();
    if (ladderTroop) rows = rows.filter(r => r.troop === ladderTroop);
    if (q) rows = rows.filter(r => r.team.some(n => n.includes(q)));
    const total = rows.length;
    rows = rows.slice(0, limit);
    LADDER_VIEW = rows;
    if (countEl) countEl.textContent = `顯示 ${rows.length} / ${total} 隊`;
    list.innerHTML = rows.map((r, i) => {
      const heads = r.team.map(n =>
        `<img class="ladder-head" src="${cardSrc(n)}" alt="${n}" title="${n}" onerror="this.style.visibility='hidden'">`
      ).join("");
      const badges = r.team.map(n => {                 // 批65: 不再附單將T階徽章(單將排名廢除), 僅名+陣營
        const g = POOL[n];
        return `<span class="ladder-nm">${n}${g ? " " + facBadge(g.faction) : ""}</span>`;
      }).join(" ");
      return `<div class="ladder-card" data-kind="team">
        <div class="ladder-rank">#${r.rank}</div>
        <div class="ladder-heads">${heads}</div>
        <div class="ladder-info">
          <div class="ladder-title"><span class="gold">[${r.troop || "?"}兵]</span> ${badges}
            ${r.isGuestBuilt ? `<span class="ladder-tag guest">客串建隊</span>` : ""}
          </div>
          <div class="ladder-wr">勝率 <b class="gold">${pct(r.winRate)}%</b>
            <span class="sub">· ${r.matches} 場 · ${r.team.join("／")}</span>
          </div>
        </div>
        <div class="ladder-actions">
          <button type="button" class="primary ladder-apply" data-side="A" data-i="${i}">帶入我方</button>
          <button type="button" class="ladder-apply" data-side="B" data-i="${i}">帶入敵方</button>
        </div>
      </div>`;
    }).join("") || `<div class="ladder-empty">沒有符合篩選的隊伍</div>`;
  }

  list.querySelectorAll(".ladder-apply").forEach(b => {
    b.onclick = () => {
      const row = LADDER_VIEW[+b.dataset.i];
      if (!row || !row.team || row.team.length !== 3) {
        alert("此列沒有完整三將代表隊可帶入");
        return;
      }
      applyLadderTeam(row, b.dataset.side, { red: true, goSim: true });
    };
  });
}
function initLadderUi() {
  // 批65: 模式切換/T階篩選已移除(user裁決單將排名廢除, 天梯=純隊伍榜)
  const bind = (id, fn) => { const el = $(id); if (el) el.oninput = el.onchange = fn; };
  bind("#ladderSearch", () => renderLadder());
  bind("#ladderTroop", () => { ladderTroop = $("#ladderTroop").value; renderLadder(); });
  bind("#ladderLimit", () => { ladderLimit = +$("#ladderLimit").value || 50; renderLadder(); });
  renderLadderMeta();
  renderLadder();
}

// ---- 需求2: 儲存配對的隊伍(localStorage) ----
// 快照涵蓋 user 明確指定的六項 A+B 狀態: teams(選將)/inhsel(傳承)/bsel(兵書)/eqsel(裝備)/
// builds(養成)/troops(兵種)。多組可存, 以「名稱」為鍵(同名視為覆蓋, 覆蓋前 confirm)。
const PAIR_SAVE_KEY = "sgsSavedPairs_v1";
const escHtml = s => String(s).replace(/[&<>"']/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
function loadSavedPairs() {
  try { const v = JSON.parse(localStorage.getItem(PAIR_SAVE_KEY) || "[]"); return Array.isArray(v) ? v : []; }
  catch { return []; }
}
function writeSavedPairs(list) {
  try { localStorage.setItem(PAIR_SAVE_KEY, JSON.stringify(list)); return true; }
  catch (e) { alert("儲存失敗（瀏覽器儲存空間已滿或處於隱私模式）：" + e.message); return false; }
}
function snapshotSide(side) {
  return {
    teams: teams[side].slice(),
    inhsel: inhsel[side].map(a => (a || []).slice()),
    bsel: bsel[side].map(x => x ? JSON.parse(JSON.stringify(x)) : null),
    eqsel: eqsel[side].map(x => JSON.parse(JSON.stringify(x || {}))),
    builds: builds[side].map(x => x ? JSON.parse(JSON.stringify(x)) : null),
    troops: troops[side] || "",
  };
}
function applySideSnapshot(side, s) {
  if (!s) return;
  const pad3 = (arr, mk) => { const a = (arr || []).slice(0, 3); while (a.length < 3) a.push(mk()); return a; };
  teams[side] = pad3(s.teams, () => null);
  inhsel[side] = pad3(s.inhsel, () => []).map(a => (a || []).slice());
  bsel[side] = pad3(s.bsel, () => null);
  eqsel[side] = pad3(s.eqsel, () => ({})).map(x => x || {});
  builds[side] = pad3(s.builds, () => null);
  troops[side] = s.troops || "";
  const sel = document.querySelector(`.troop[data-side="${side}"]`);
  if (sel) sel.value = troops[side] || "";
}
function defaultPairName() {
  const a = teams.A.filter(Boolean)[0] || "我方", b = teams.B.filter(Boolean)[0] || "敵方";
  return `${a} vs ${b}`;
}
function savePairPrompt() {
  if (!teams.A.some(Boolean) || !teams.B.some(Boolean)) { alert("兩邊各至少放 1 名武將才能儲存配對"); return; }
  const name = prompt("為這組配對命名：", defaultPairName());
  if (name === null) return;                       // 使用者取消
  const trimmed = name.trim();
  if (!trimmed) { alert("名稱不可空白"); return; }
  const list = loadSavedPairs();
  const idx = list.findIndex(p => p.name === trimmed);
  if (idx >= 0 && !confirm(`已存在同名配對「${trimmed}」，要覆蓋嗎？`)) return;
  const entry = { name: trimmed, ts: Date.now(), A: snapshotSide("A"), B: snapshotSide("B") };
  if (idx >= 0) list[idx] = entry; else list.push(entry);
  if (!writeSavedPairs(list)) return;
  refreshPairSelect();
  $("#pairLoadSelect").value = String(idx >= 0 ? idx : list.length - 1);
  alert(`已儲存配對「${trimmed}」`);
}
function refreshPairSelect() {
  const list = loadSavedPairs();
  const sel = $("#pairLoadSelect");
  sel.innerHTML = list.length
    ? list.map((p, i) => `<option value="${i}">${escHtml(p.name)}</option>`).join("")
    : `<option value="">（尚無已存配對）</option>`;
}
function loadPairSelected() {
  const list = loadSavedPairs();
  const sel = $("#pairLoadSelect");
  const entry = list[+sel.value];
  if (!entry) { alert("請先儲存或選擇一組已存配對"); return; }
  applySideSnapshot("A", entry.A);
  applySideSnapshot("B", entry.B);
  renderSlots("A"); renderSlots("B");
  $("#simResult").classList.add("hidden");
  document.querySelector('.tab[data-tab="sim"]').click();
  const missing = [...teams.A, ...teams.B].filter(n => n && !POOL[n]);
  alert(missing.length
    ? `已載入配對「${entry.name}」，但下列武將資料已異動、暫時顯示空位：${missing.join("、")}`
    : `已載入配對「${entry.name}」`);
}
function deletePairSelected() {
  const list = loadSavedPairs();
  const sel = $("#pairLoadSelect");
  const idx = +sel.value;
  const entry = list[idx];
  if (!entry) return;
  if (!confirm(`刪除已存配對「${entry.name}」？`)) return;
  list.splice(idx, 1);
  writeSavedPairs(list);
  refreshPairSelect();
}

// ---- 需求3: 模擬/推演明細結束後返回配將設定頁(不清空目前隊伍配置) ----
function backToMatchmaking() {
  closeModal();                                     // 若由推演明細(modal)呼叫: 關閉覆蓋層, 底下配將頁本就未被清空
  document.querySelector('.tab[data-tab="sim"]').click();
  const teamsEl = document.querySelector('.teams');
  if (teamsEl) teamsEl.scrollIntoView({ behavior: "smooth", block: "start" });
}

// ---- 英雄命世：都尉 / 自創武將進配將 ----
function rebuildPool() {
  const gens = BASE_GENERALS.concat(CUSTOM_GENS);
  const tacs = BASE_TACTICS.slice();
  // 確保自創的 tactic 在庫裡
  for (const c of CUSTOM_GENS) {
    if (c._tacticObj && c._tacticObj.nameZh && !tacs.find(x => x.nameZh === c._tacticObj.nameZh)) {
      tacs.push(c._tacticObj);
    }
  }
  if (DOUWEI_DATA && Array.isArray(DOUWEI_DATA.douwei)) {
    for (const d of DOUWEI_DATA.douwei) {
      if (d.tactic && d.tactic.nameZh && !tacs.find(x => x.nameZh === d.tactic.nameZh)) tacs.push(d.tactic);
    }
  }
  RAW = {};
  gens.forEach(x => { RAW[x.name] = x; });
  TAC_TYPE = {}; TAC_TIER = {}; TAC_KIND = {}; TAC_DATA = {};
  NONEQUIP = new Set();
  EXCLUDED_TACTICS.clear();
  EXCLUDED_TACTICS.add("三軍之眾");
  tacs.forEach(x => {
    TAC_TYPE[x.nameZh] = x.type;
    if (x.quality) TAC_TIER[x.nameZh] = x.quality;
    if (x.cat) TAC_KIND[x.nameZh] = x.cat;
    if (x.src === "INNATE" || x.cat === "INTERNAL") NONEQUIP.add(x.nameZh);
    if (x.type === "none") EXCLUDED_TACTICS.add(x.nameZh);
    TAC_DATA[x.nameZh] = x;
  });
  POOL = SGZ.buildPool(gens, tacs, BASE_BINGSHU, BASE_BONDS, BASE_EQUIPS, SEASON_MODS).POOL;
  // 自創：aptS 天賦 → 適性全 S；statMult 已烘焙進 stats
  for (const c of CUSTOM_GENS) {
    if (!POOL[c.name]) continue;
    if (c._aptS) {
      TROOPS.forEach(tp => { POOL[c.name].apt[tp] = "S"; });
    }
    POOL[c.name].isCustom = true;
    POOL[c.name].customMeta = { master: c._master, talents: c._talents || [], inherit: c._inherit };
  }
  TACTIC_NAMES = tacs.filter(x => !EXCLUDED_TACTICS.has(x.nameZh)).map(x => x.nameZh).sort((a, b) => a.localeCompare(b, "zh"));
  TAC_LIST = tacs.filter(x => !EXCLUDED_TACTICS.has(x.nameZh));
  $("#stat") && ($("#stat").textContent = `${Object.keys(POOL).length} 武將 · ${TAC_LIST.length} 戰法` + (CUSTOM_GENS.length ? ` · 自創${CUSTOM_GENS.length}` : ""));
}
function saveCustoms() {
  try {
    // 不存 _tacticObj 大物件可再從 douwei 重建；存必要欄位
    const slim = CUSTOM_GENS.map(c => {
      const o = Object.assign({}, c);
      delete o._tacticObj;
      return o;
    });
    localStorage.setItem(CUSTOM_LS_KEY, JSON.stringify(slim));
  } catch (e) { console.warn("save customs failed", e); }
}
function loadCustomTactic(c) {
  if (c._tacticObj) return c._tacticObj;
  const dw = DOUWEI_DATA && DOUWEI_DATA.douwei.find(d => d.name === c._douwei);
  return dw && dw.tactic ? dw.tactic : null;
}
/** 由拜師名將 + 都尉模板 + 天賦 生成 generals.json 相容 raw */
function buildCustomRaw({ displayName, douweiName, masterName, inherit, talentIds }) {
  const master = BASE_GENERALS.find(x => x.name === masterName) || RAW[masterName];
  if (!master || !master.stats) throw new Error("拜師名將不存在: " + masterName);
  const dw = (DOUWEI_DATA && DOUWEI_DATA.douwei.find(d => d.name === douweiName)) || null;
  const rate = Math.max(0.8, Math.min(1, inherit != null ? +inherit : (DOUWEI_DATA && DOUWEI_DATA.defaultInherit) || 0.95));
  const multStat = (obj) => {
    const out = {};
    for (const k of Object.keys(obj || {})) out[k] = Math.round((obj[k] || 0) * rate * 100) / 100;
    return out;
  };
  let stats = multStat(master.stats);
  let baseStats = multStat(master.baseStats);
  let growthStats = Object.assign({}, master.growthStats || {});
  // 天賦
  const talents = DOUWEI_DATA ? (DOUWEI_DATA.talents || []).filter(t => (talentIds || []).includes(t.id)) : [];
  let statMult = 1;
  let aptS = false;
  let extraMitig = 0, extraLifesteal = 0;
  for (const t of talents) {
    if (t.statMult) statMult *= t.statMult;
    if (t.aptS) aptS = true;
    if (t.mitig) extraMitig += t.mitig;
    if (t.lifesteal) extraLifesteal += t.lifesteal;
  }
  if (statMult !== 1) {
    const scale = o => { const r = {}; for (const k of Object.keys(o)) r[k] = Math.round(o[k] * statMult * 100) / 100; return r; };
    stats = scale(stats);
    baseStats = scale(baseStats);
  }
  const tac = dw && dw.tactic ? JSON.parse(JSON.stringify(dw.tactic)) : null;
  if (tac && (extraMitig || extraLifesteal)) {
    tac.effects = tac.effects || [];
    if (extraMitig) tac.effects.push({ k: "mitig", who: "self", val: extraMitig, dur: 8, _note: "天賦堅壁" });
    if (extraLifesteal) tac.effects.push({ k: "lifesteal", who: "self", val: extraLifesteal, dur: 8, _note: "天賦攻心" });
  }
  const name = displayName || (`${douweiName}·${masterName}`);
  // 避免與常駐武將撞名
  let finalName = name;
  let n = 2;
  while (BASE_GENERALS.some(g => g.name === finalName) || CUSTOM_GENS.some(g => g.name === finalName)) {
    finalName = name + n;
    n++;
  }
  const affinity = Object.assign({}, master.affinity || {});
  if (aptS) TROOPS.forEach(tp => { affinity[tp] = "S"; });
  const raw = {
    name: finalName,
    faction: master.faction || "群",
    stars: master.stars || 5,
    cost: master.cost || 7,
    isSp: false,
    affinity,
    stats,
    baseStats,
    growthStats,
    tactic: tac ? tac.nameZh : null,
    availableBingshu: (master.availableBingshu || ["作戰", "虛實", "軍形", "九變"]).slice(),
    gender: (dw && dw.gender) || master.gender || "Male",
    bingshuOptions: master.bingshuOptions || null,
    _douwei: douweiName || null,
    _master: masterName,
    _inherit: rate,
    _talents: (talentIds || []).slice(),
    _aptS: aptS,
    _tacticObj: tac,
    _custom: true,
  };
  return raw;
}
/** 英雄命世：一鍵把 12 都尉以預設拜師注入配將池（可選） */
/** 從 douwei.json 同步最新自帶戰法到既有自創/都尉；unchanged 時回 false */
function refreshDouweiTactics(c) {
  if (!c || !c._douwei || !DOUWEI_DATA) return false;
  const dw = DOUWEI_DATA.douwei.find(d => d.name === c._douwei);
  if (!dw || !dw.tactic) return false;
  const next = JSON.parse(JSON.stringify(dw.tactic));
  const prev = c._tacticObj ? JSON.stringify(c._tacticObj) : "";
  if (prev === JSON.stringify(next) && c.tactic === next.nameZh) return false;
  c._tacticObj = next;
  c.tactic = next.nameZh;
  return true;
}

function ensureSeasonDouweiInPool(force) {
  if (CURRENT_SEASON !== MINGSHI_SEASON || !DOUWEI_DATA) return 0;
  let added = 0;
  let refreshed = 0;
  for (const d of DOUWEI_DATA.douwei) {
    const existing = CUSTOM_GENS.filter(c => c._douwei === d.name);
    if (existing.length) {
      // 已有同名都尉：技能 JSON 變更時同步（force 不重複 seed）
      for (const c of existing) {
        if (refreshDouweiTactics(c)) refreshed++;
      }
      continue;
    }
    if (CUSTOM_GENS.some(c => c.name === d.name || c.name.startsWith(d.name + "·"))) {
      // 僅名稱撞到但無 _douwei 標記：force 時仍嘗試掛上戰法
      if (force) {
        for (const c of CUSTOM_GENS.filter(x => x.name === d.name || x.name.startsWith(d.name + "·"))) {
          c._douwei = d.name;
          if (refreshDouweiTactics(c)) refreshed++;
        }
      }
      continue;
    }
    const master = d.defaultMaster && (BASE_GENERALS.find(g => g.name === d.defaultMaster) || RAW[d.defaultMaster])
      ? d.defaultMaster
      : (BASE_GENERALS.find(g => g.stars >= 5) || BASE_GENERALS[0]).name;
    try {
      const raw = buildCustomRaw({
        displayName: d.name,
        douweiName: d.name,
        masterName: master,
        inherit: DOUWEI_DATA.defaultInherit || 0.95,
        talentIds: ["shenjing"],
      });
      raw._autoSeed = true;
      const tac = d.tactic ? JSON.parse(JSON.stringify(d.tactic)) : null;
      if (tac) {
        raw._tacticObj = tac;
        raw.tactic = tac.nameZh;
      }
      CUSTOM_GENS.push(raw);
      added++;
    } catch (e) {
      console.warn("seed douwei failed", d.name, e);
    }
  }
  if (added || refreshed) {
    saveCustoms();
    rebuildPool();
  }
  return added + refreshed;
}

function openDouweiBuilder() {
  if (CURRENT_SEASON !== MINGSHI_SEASON) {
    alert("請先將賽季切換為「英雄命世」");
    return;
  }
  if (!DOUWEI_DATA || !DOUWEI_DATA.douwei || !DOUWEI_DATA.douwei.length) {
    alert("都尉資料未載入(data/douwei.json)");
    return;
  }
  const masters = BASE_GENERALS.map(g => g.name).filter(n => !INTERNAL_GENERALS.has(n)).sort((a, b) => a.localeCompare(b, "zh"));
  const box = $("#modal .modal-box");
  box.className = "modal-box tr-box";
  const talentHtml = (DOUWEI_DATA.talents || []).map(t =>
    `<label class="dw-talent"><input type="checkbox" value="${t.id}"> ${t.name}（${t.cost}點）${t.label ? " · " + t.label : ""}</label>`
  ).join("");
  const listHtml = CUSTOM_GENS.length
    ? CUSTOM_GENS.map((c, i) =>
      `<div class="dw-item">
        <b class="gold">${c.name}</b>
        <span class="sub">拜師 ${c._master} · 繼承 ${Math.round((c._inherit || 1) * 100)}% · 天賦 ${(c._talents || []).join("+") || "無"}</span>
        <button type="button" data-del="${i}">刪除</button>
      </div>`).join("")
    : `<div class="sub">尚未建立自創武將</div>`;

  box.innerHTML = `
    <h2 class="gold">英雄命世 · 都尉／自創武將</h2>
    <p class="sub">技能本文對齊巴哈國際服解析（流雲千變／破釜沉舟／堅如磐石等），以引擎原語真實結算。
      切換賽季至英雄命世時會<strong>自動把 12 都尉加入選將池</strong>（預設拜師+身經百戰）。亦可自訂拜師再建一版。</p>
    <div class="dw-actions" style="margin:8px 0">
      <button type="button" id="dwSeedAll" class="primary">一鍵確保 12 都尉在池中</button>
      <button type="button" id="dwCloseTop">關閉</button>
    </div>
    <div class="dw-form">
      <label>都尉 <select id="dwName">${DOUWEI_DATA.douwei.map(d =>
        `<option value="${d.name}" data-master="${d.defaultMaster || ""}">${d.name}${d.tier ? " [" + d.tier + "]" : ""}${d.blurb ? " — " + d.blurb : ""}</option>`).join("")}</select></label>
      <label>拜師名將 <input id="dwMaster" list="dwMasterList" placeholder="輸入武將名" autocomplete="off">
        <datalist id="dwMasterList">${masters.map(n => `<option value="${n}">`).join("")}</datalist></label>
      <label>顯示名稱 <input id="dwDisp" placeholder="預設：都尉本名（可改成 周劭·陸遜）"></label>
      <label>繼承比例 <input id="dwInherit" type="number" min="0.8" max="1" step="0.01" value="${DOUWEI_DATA.defaultInherit || 0.95}"> （遊戲約 80%～100%）</label>
      <div class="dw-talents"><b>天賦（可多選）</b><div class="dw-talent-list">${talentHtml}</div></div>
      <div class="dw-actions">
        <button type="button" id="dwCreate" class="primary">建立／覆寫並加入配將池</button>
        <button type="button" id="dwClose">關閉</button>
      </div>
    </div>
    <h3 class="gold2" style="margin-top:16px">配將池內都尉／自創（${CUSTOM_GENS.length}）— 選將可直接搜名字</h3>
    <div class="dw-list">${listHtml}</div>
    <p class="sub" style="margin-top:10px">自帶戰法已寫入戰法庫；點選將槽即可搜「周劭」「皇甫宏」等上陣並跑真實模擬。</p>`;

  const syncMaster = () => {
    const sel = $("#dwName");
    const opt = sel && sel.selectedOptions[0];
    if (opt && opt.dataset.master && !$("#dwMaster").value) $("#dwMaster").value = opt.dataset.master;
  };
  $("#dwName").onchange = () => { $("#dwMaster").value = ""; syncMaster(); };
  syncMaster();
  if ($("#dwSeedAll")) $("#dwSeedAll").onclick = () => {
    const n = ensureSeasonDouweiInPool(true);
    const total = CUSTOM_GENS.filter(c => c._douwei).length;
    alert(n
      ? `已同步 ${n} 筆都尉戰法／種子；池內都尉 ${total} 名`
      : `12 都尉已在池中（共 ${total} 名可選），技能已與最新資料對齊`);
    openDouweiBuilder();
  };
  if ($("#dwCloseTop")) $("#dwCloseTop").onclick = () => closeModal();

  $("#dwCreate").onclick = () => {
    const douweiName = $("#dwName").value;
    const masterName = ($("#dwMaster").value || "").trim();
    if (!masterName || !RAW[masterName] && !BASE_GENERALS.find(g => g.name === masterName)) {
      alert("請選擇有效的拜師名將");
      return;
    }
    const inherit = +$("#dwInherit").value;
    const talentIds = Array.from(box.querySelectorAll(".dw-talent input:checked")).map(x => x.value);
    try {
      const raw = buildCustomRaw({
        displayName: ($("#dwDisp").value || "").trim() || null,
        douweiName,
        masterName,
        inherit,
        talentIds,
      });
      // 還原 tactic 物件供 TAC_DATA
      const tac = loadCustomTactic(raw) || (DOUWEI_DATA.douwei.find(d => d.name === douweiName) || {}).tactic;
      if (tac) {
        raw._tacticObj = JSON.parse(JSON.stringify(tac));
        raw.tactic = raw._tacticObj.nameZh;
      }
      CUSTOM_GENS.push(raw);
      saveCustoms();
      rebuildPool();
      // 刷新 AI 列表
      if ($("#aiAnchorList")) {
        $("#aiAnchorList").innerHTML = Object.keys(POOL).filter(n => !INTERNAL_GENERALS.has(n))
          .sort((a, b) => (RAW[b].stars || 0) - (RAW[a].stars || 0)).map(n => `<option value="${n}">`).join("");
      }
      alert(`已建立「${raw.name}」並加入配將池。可在選將中搜尋選用。`);
      openDouweiBuilder(); // 刷新列表
    } catch (e) {
      alert("建立失敗：" + e.message);
    }
  };
  $("#dwClose").onclick = () => closeModal();
  box.querySelectorAll("[data-del]").forEach(b => {
    b.onclick = () => {
      const i = +b.dataset.del;
      const name = CUSTOM_GENS[i] && CUSTOM_GENS[i].name;
      if (!confirm(`刪除自創「${name}」？`)) return;
      // 從隊伍移除
      for (const s of ["A", "B"]) {
        teams[s] = teams[s].map(n => n === name ? null : n);
      }
      CUSTOM_GENS.splice(i, 1);
      saveCustoms();
      rebuildPool();
      renderSlots("A"); renderSlots("B");
      openDouweiBuilder();
    };
  });
  $("#modal").classList.remove("hidden");
}

async function load() {
  const j = u => fetch(u).then(r => r.json()).catch(() => []);
  const jo = u => fetch(u).then(r => r.json()).catch(() => ({}));
  const [g, t, bs, bo, eq, sm, to, esrc, ratings, co, douwei] = await Promise.all([
    fetch("data/generals.json").then(r => r.json()),
    fetch("data/tactics_parsed.json").then(r => r.json()),
    j("data/bingshu_parsed.json"), j("data/bonds_parsed.json"), j("data/equips_parsed.json"),
    jo("data/season_modifiers.json"), jo("data/tech_options.json"), jo("data/equips_effects_source.json"),
    jo("data/ratings.json"),
    jo("data/co_wushuang.json"),
    jo("data/douwei.json")]);
  DOUWEI_DATA = douwei && douwei.douwei ? douwei : null;
  if (ratings && ratings.generals) {
    RATINGS = ratings.generals;
    RATINGS_META = ratings.metadata || null;
    LADDER_TEAMS = buildLadderTeams();
  }
  if (co && Array.isArray(co.generals)) g.push(...co.generals);
  if (co && Array.isArray(co.tactics)) t.push(...co.tactics);
  if (co && Array.isArray(co.bonds)) bo.push(...co.bonds);
  // 都尉自帶戰法併入戰法庫
  if (DOUWEI_DATA && Array.isArray(DOUWEI_DATA.douwei)) {
    for (const d of DOUWEI_DATA.douwei) {
      if (d.tactic && d.tactic.nameZh && !t.find(x => x.nameZh === d.tactic.nameZh)) t.push(d.tactic);
    }
  }
  BASE_GENERALS = g.slice();
  BASE_TACTICS = t.slice();
  BASE_BINGSHU = bs; BASE_BONDS = bo; BASE_EQUIPS = eq;
  try {
    const saved = JSON.parse(localStorage.getItem(CUSTOM_LS_KEY) || "[]");
    if (Array.isArray(saved)) CUSTOM_GENS = saved;
  } catch (_) { CUSTOM_GENS = []; }
  // 還原／刷新自創戰法物件（localStorage 不存 _tacticObj；技能改版後強制同步最新 douwei.json）
  for (const c of CUSTOM_GENS) {
    if (c._douwei && DOUWEI_DATA) refreshDouweiTactics(c);
  }
  TECH_OPTIONS = to;
  ["武器特技", "防具特技", "坐騎特技", "寶物特技", "通用屬性加成類"].forEach(cat => {
    (esrc[cat] || []).forEach(x => { if (x["特技名稱"] && !EQUIP_SRC[x["特技名稱"]]) EQUIP_SRC[x["特技名稱"]] = x["效果說明"]; });
  });
  SEASON_MODS = sm;
  rebuildPool();
  const sc = await j("data/scenarios.json");
  if (sc.length) {
    const ss = $("#season");
    ss.innerHTML = sc.map((s, i) => `<option value="${i}">${s.name}</option>`).join("");
    // 預設選英雄命世(若有)，否則最後一季
    let defIdx = sc.findIndex(s => s.id === MINGSHI_SEASON);
    if (defIdx < 0) defIdx = sc.length - 1;
    ss.value = String(defIdx);
    const showSeason = () => {
      const s = sc[+ss.value];
      CURRENT_SEASON = s ? s.id : null;
      const mods = (SEASON_MODS[CURRENT_SEASON] || []).map(m => m.label).join("・");
      let info = s ? "　" + (s.coreMechanics || []).join("・") + (mods ? "　✦特色生效: " + mods : "") : "";
      if (CURRENT_SEASON === MINGSHI_SEASON) {
        const n = ensureSeasonDouweiInPool(false);
        info += `　· 都尉可選 ${CUSTOM_GENS.filter(c => c._douwei).length} 名` + (n ? `（已自動加入 ${n}）` : "");
      }
      $("#seasonInfo").textContent = info;
      const btn = $("#douweiBtn");
      if (btn) {
        const on = CURRENT_SEASON === MINGSHI_SEASON;
        btn.classList.toggle("hidden", !on);
        btn.textContent = on ? `＋ 都尉／自創武將（池內 ${CUSTOM_GENS.length}）` : "＋ 都尉／自創武將";
      }
      // 刷新選將 datalist
      if ($("#aiAnchorList")) {
        $("#aiAnchorList").innerHTML = Object.keys(POOL).filter(n => !INTERNAL_GENERALS.has(n))
          .sort((a, b) => (RAW[b].stars || 0) - (RAW[a].stars || 0)).map(n => `<option value="${n}">`).join("");
      }
      renderSlots("A"); renderSlots("B");
      renderDex();
    };
    ss.onchange = showSeason; showSeason();
  }
  if ($("#douweiBtn")) $("#douweiBtn").onclick = openDouweiBuilder;
  $("#stat").textContent = `${Object.keys(POOL).length} 武將 · ${TAC_LIST.length} 戰法` + (CUSTOM_GENS.length ? ` · 自創${CUSTOM_GENS.length}` : "");
  initTabs();
  ["A", "B"].forEach(s => {
    const sel = document.querySelector(`.troop[data-side="${s}"]`);
    sel.innerHTML = `<option value="">自動</option>` + TROOPS.map(x => `<option>${x}</option>`).join("");
    sel.onchange = () => { troops[s] = sel.value; renderSlots(s); $("#simResult").classList.add("hidden"); };
    // 批36: 兵種營Lv選擇(0~10, 預設10——玩家後期普遍滿級), 選項標註各級傷害%供對照
    const clSel = document.querySelector(`.camplv[data-side="${s}"]`);
    clSel.innerHTML = Array.from({ length: 11 }, (_, lv) => `<option value="${lv}">${lv === 0 ? "0（不啟用）" : lv + "（+" + (lv * 0.25).toFixed(2) + "%" + (lv === 10 ? "＋附贈戰法" : "") + "）"}</option>`).join("");
    clSel.value = String(campLv[s]);
    clSel.onchange = () => { campLv[s] = +clSel.value; $("#simResult").classList.add("hidden"); };
    document.querySelector(`.redall[data-side="${s}"]`).onclick = () => setAll(s, true);
    document.querySelector(`.blankall[data-side="${s}"]`).onclick = () => setAll(s, false);
    renderSlots(s);
  });
  document.querySelectorAll(".preset-btn").forEach(b => b.onclick = () => applyPreset(b.dataset.preset));
  $("#runSim").onclick = runSim;
  if ($("#ladderScore")) $("#ladderScore").onclick = () => runLadderScore();
  $("#trace").onclick = openTrace;
  $("#optimize").onclick = optimizeTeam;
  $("#clearSim").onclick = () => { for (const s of ["A", "B"]) { teams[s] = [null, null, null]; bsel[s] = [null, null, null]; eqsel[s] = [{}, {}, {}]; builds[s] = [null, null, null]; inhsel[s] = [[], [], []]; } renderSlots("A"); renderSlots("B"); $("#simResult").classList.add("hidden"); };
  $("#runRec").onclick = runRec;
  $("#aiAnchorList").innerHTML = Object.keys(POOL).filter(n => !INTERNAL_GENERALS.has(n)).sort((a, b) => (RAW[b].stars || 0) - (RAW[a].stars || 0)).map(n => `<option value="${n}">`).join("");
  $("#runAi").onclick = runAiMatch;
  $("#dexSearch").oninput = renderDex;
  $("#modal").onclick = e => { if (e.target.id === "modal") closeModal(); };
  // 需求2: 存隊伍(儲存/載入配對) — localStorage 讀寫皆在 refreshPairSelect/savePairPrompt/loadPairSelected 內完成
  $("#pairSaveBtn").onclick = savePairPrompt;
  $("#pairLoadBtn").onclick = loadPairSelected;
  $("#pairDelBtn").onclick = deletePairSelected;
  refreshPairSelect();
  // 需求1: 戰法列表(圖鑑分頁)
  $("#tacDexSearch").oninput = renderTacDex;
  renderTacDexChips();
  renderTacDex();
  renderDex();
  // 天梯榜(聯賽 ratings)
  initLadderUi();
}
function initTabs() {
  document.querySelectorAll(".tab").forEach(b => b.onclick = () => {
    document.querySelectorAll(".tab").forEach(x => x.classList.remove("active"));
    document.querySelectorAll(".panel").forEach(x => x.classList.remove("active"));
    b.classList.add("active"); $("#" + b.dataset.tab).classList.add("active");
  });
}

function statBars(g, tr, alloc) {                  // 武智統速 + 加點(含適性)
  const m = aptMul(g, tr);
  return STAT4.map(s => {
    const v = (g.base[s] + (alloc[s] || 0)) * m;
    const add = alloc[s] ? `<i>+${alloc[s]}</i>` : "";
    return `<span class="st">${STATLAB[s]}<b>${v | 0}</b>${add}</span>`;
  }).join("");
}
function renderSlots(side) {
  const tr = effTroop(side);
  const sel = document.querySelector(`.troop[data-side="${side}"]`);
  if (sel && !troops[side] && sel.options[0]) sel.options[0].text = `自動（${tr}）`;  // 選項可能尚未填入(初次render早於兵種下拉建立)
  const box = document.querySelector(`.team[data-side="${side}"] .slots`);
  box.innerHTML = "";
  for (let i = 0; i < 3; i++) {
    const n = teams[side][i], g = n && POOL[n];
    const d = document.createElement("div");
    if (g) {
      const bd = getBuild(side, i), bc = getBsel(side, i);
      const act = g.tactic && g.tactic.type === "active" ? '<span class="gact">動</span>' : "";
      const inh = inhsel[side][i] || [];
      d.className = "gcard-sim";
      d.innerHTML = `
        <div class="grole ${i === 0 ? "main" : ""}">${i === 0 ? "主將" : "副將"}・總兵力 10000</div>
        <div class="gport" style="background-image:url('${cardSrc(n)}')"></div>
        <div class="gtag">${facBadge(g.faction)}<span class="gnm">${n}</span>${act}</div>
        <div class="glv">Lv50・採用 <b>${tr}兵</b></div>
        <div class="gapt">${aptBadges(g)}</div>
        <div class="gstats">${statBars(g, tr, bd.alloc)}</div>
        <div class="grow gtac">⚔ <span title="${(g.tactic ? tacSummaryParts(g.tactic).join("・") : "資料未建模").replace(/"/g, "&quot;")}">${g.tacticName}</span>　${[0, 1].map(k => `<button class="tac${inh[k] ? " on" : ""}" data-k="${k}" title="${inh[k] ? tacSummary(inh[k], true).replace(/"/g, "&quot;") || "點選戰法" : "點選戰法"}">${inh[k] || "＋戰法"}</button>`).join("")}</div>
        <div class="grow">${bselSummary(bc)} <button class="book" title="兵書">📖</button></div>
        <div class="grow">${buildSummary(bd)} <button class="cog" title="養成">⚙</button></div>
        <div class="grow">🛡 ${eqSummary(eqsel[side][i])} <button class="equip" title="裝備(武器/護甲/馬匹/寶物)">＋</button></div>`;
      d.querySelector(".gport").onclick = () => openPicker(side, i);
      d.querySelector(".gtag").onclick = () => openPicker(side, i);
      d.querySelector(".cog").onclick = () => openBuild(side, i);
      d.querySelector(".book").onclick = () => openBingshu(side, i);
      d.querySelectorAll(".tac").forEach(b => b.onclick = () => openTactic(side, i, +b.dataset.k));
      d.querySelector(".equip").onclick = () => openEquip(side, i);
    } else {
      d.className = "gcard-sim empty";
      d.innerHTML = `<div class="gempty">＋<br>點選武將</div>`;
      d.onclick = () => openPicker(side, i);
    }
    box.appendChild(d);
  }
  const filled = teams[side].filter(Boolean);
  const bonds = filled.length ? SGZ.activeBonds(filled) : [];
  const bn = document.createElement("div");
  bn.className = "bondbar";
  bn.textContent = bonds.length ? `🔗 緣分：${bonds.map(b => b.name).join("、")}` : "";
  box.appendChild(bn);
}
function runSim() {
  const A = [], B = [], bsA = [], bsB = [], eqA = [], eqB = [], adA = [], adB = [], inA = [], inB = [];
  teams.A.forEach((n, i) => { if (n) { A.push(n); bsA.push(bsNames(getBsel("A", i))); eqA.push(eqNames(eqsel.A[i])); adA.push(buildAdd(getBuild("A", i), getBsel("A", i).on)); inA.push((inhsel.A[i] || []).filter(Boolean)); } });
  teams.B.forEach((n, i) => { if (n) { B.push(n); bsB.push(bsNames(getBsel("B", i))); eqB.push(eqNames(eqsel.B[i])); adB.push(buildAdd(getBuild("B", i), getBsel("B", i).on)); inB.push((inhsel.B[i] || []).filter(Boolean)); } });
  if (!A.length || !B.length) { alert("兩邊各至少放 1 名武將"); return; }
  const ta = effTroop("A"), tb = effTroop("B");
  const r = SGZ.simulate(POOL, A, B, 3000, ta, tb, bsA, bsB, eqA, eqB, adA, adB, inA, inB, CURRENT_SEASON, campLv.A, campLv.B);
  const res = $("#simResult"); res.classList.remove("hidden");
  res.innerHTML = `
    <div class="bar"><div class="a" style="width:${r.winA * 100}%">${pct(r.winA)}%</div>
    <div class="b" style="width:${r.winB * 100}%">${pct(r.winB)}%</div></div>
    <div>我方[${ta}兵] <b class="gold">${pct(r.winA)}%</b> 勝　·　敵方[${tb}兵] <b class="gold">${pct(r.winB)}%</b> 勝　·　平均 ${r.rounds} 回合</div>
    ${r.killA != null ? `<div style="font-size:13px;color:#b8a987;margin-top:4px">我方 殲滅${pct(r.killA)}%＋判定${pct(r.judgeA)}%　·　敵方 殲滅${pct(r.killB)}%＋判定${pct(r.judgeB)}%　<span style="color:#8a7c5c">(判定=8回合打滿按剩餘兵力)</span></div>` : ""}
    <div style="font-size:13px;color:#9a8b6a;margin-top:6px">${A.join("／")}　vs　${B.join("／")}</div>
    <div style="margin-top:12px"><button id="backToMM" class="back-btn">← 返回配將</button></div>`;
  $("#backToMM").onclick = backToMatchmaking;
}

// ---- 天梯實戰評分（鐵律）----
// 唯一允許的強度指標 = 真實對戰勝率（SGZ.simulate 場次勝/負）。
// 禁止：heuristicScore、SGZ.score、戰法/兵種/緣分/適性加權、紙面分數、聯賽歷史分充當本場分。
// 對手池：僅 META_T0_TEAMS（皇馬槍／富貴騎／法官盾 = 遊戲實際 T0 + meta 定稿傳承）。
// 顯示的「分」= 對三支 T0 平均勝率 × 100（純粹換算，無加權）。
const LADDER_SCORE_N = 1000;                    // 每支 T0 場數（3×1000=3000 場，對齊單次模擬量級）
function ladderScoreGrade(avgWin) {
  // 僅依「真實平均勝率」分級標籤（非獨立加權分）
  if (avgWin >= 0.58) return { tier: "S", label: "可壓 T0", desc: "對多數遊戲 T0 有優勢（純勝率）" };
  if (avgWin >= 0.48) return { tier: "A", label: "T0 水準", desc: "與遊戲 T0 五五開（純勝率）" };
  if (avgWin >= 0.38) return { tier: "B", label: "近 T0", desc: "能周旋，整體略遜（純勝率）" };
  if (avgWin >= 0.28) return { tier: "C", label: "低於 T0", desc: "對 T0 勝率偏低（純勝率）" };
  return { tier: "D", label: "難打 T0", desc: "需大幅調整（純勝率）" };
}
function buildT0ScoreFoes() {
  const foes = [];
  for (const [key, p] of Object.entries(META_T0_TEAMS)) {
    const names = p.members.map(m => m.name);
    if (names.some(n => !POOL[n])) continue;
    foes.push({
      key,
      names,
      troop: p.troop,
      label: `${p.title || key}（T0）`,
      blurb: p.blurb || "",
      source: "t0",
      inh: p.members.map(m => (m.inh || []).slice()),  // meta 定稿，禁止貪心覆寫
    });
  }
  return foes;
}
/** T0 對手參數：只用 meta 傳承 + 滿紅兵書/養成。禁止 pickInheritTactics 戰法加權指派。 */
function foeT0Params(foe) {
  const names = foe.names;
  const troopB = foe.troop;
  const base = Matchmaker.defaultParamsFor(POOL, names, { withBingshu: true });
  const inh = (foe.inh || []).map(a => (a || []).filter(Boolean).slice(0, 2));
  return { names, troop: troopB, bs: base.bs, eq: base.eq || names.map(() => []), ad: base.ad, inh };
}
async function runLadderScore() {
  if (typeof Matchmaker === "undefined" || !Matchmaker.defaultParamsFor) {
    alert("Matchmaker 未載入，無法進行天梯實戰評分");
    return;
  }
  const pa = teamParams("A");
  if (pa.names.length < 1) { alert("請先配置我方武將"); return; }
  if (pa.names.length < 3) {
    if (!confirm(`我方目前只有 ${pa.names.length} 將，仍要以現有配置對 T0 評分嗎？`)) return;
  }
  const t0Foes = buildT0ScoreFoes();
  if (!t0Foes.length) {
    alert("無法載入遊戲 T0 對手（META_T0_TEAMS / POOL 缺將）");
    return;
  }

  const ta = effTroop("A");
  const res = $("#simResult");
  res.classList.remove("hidden");
  const totalJobs = t0Foes.length;
  const tStart = performance.now ? performance.now() : Date.now();
  const yieldTick = () => new Promise(r => setTimeout(r, 0));
  let done = 0;

  res.innerHTML = `<div class="ls-progress">
    <h3 class="gold" style="margin:0 0 8px">🏆 天梯實戰評分（只認真實對戰）</h3>
    <div class="sub">唯一指標：<b>SGZ.simulate</b> vs 遊戲 T0（皇馬槍／富貴騎／法官盾）各 <b>${LADDER_SCORE_N}</b> 場 · 禁止戰法/兵種加權</div>
    <div class="ls-bar"><div id="lsBarFill" class="ls-bar-fill" style="width:0%"></div></div>
    <div id="lsStage" class="sub">準備中…</div>
  </div>`;

  const t0Rows = [];
  for (const foe of t0Foes) {
    const stage = $("#lsStage");
    if (stage) stage.textContent = `真實對戰：${foe.label}（${foe.troop}兵）· ${LADDER_SCORE_N} 場…`;
    const fill = $("#lsBarFill");
    if (fill) fill.style.width = Math.round((done / totalJobs) * 100) + "%";
    await yieldTick();
    const fp = foeT0Params(foe);                 // meta 傳承 + 滿紅；無戰法加權指派
    const r = SGZ.simulate(
      POOL, pa.names, fp.names, LADDER_SCORE_N,
      ta, fp.troop,
      pa.bs, fp.bs, pa.eq, fp.eq, pa.ad, fp.ad, pa.inh, fp.inh,
      CURRENT_SEASON, campLv.A, 10
    );
    done++;
    if (fill) fill.style.width = Math.round((done / totalJobs) * 100) + "%";
    t0Rows.push({
      foe, n: LADDER_SCORE_N,
      winA: r.winA, winB: r.winB, rounds: r.rounds,
      killA: r.killA, killB: r.killB, judgeA: r.judgeA, judgeB: r.judgeB,
    });
  }

  // 唯一強度數字 = 對三支 T0 的場次勝率平均（無加權）
  const avgWin = t0Rows.reduce((s, x) => s + x.winA, 0) / t0Rows.length;
  const avgRounds = t0Rows.reduce((s, x) => s + x.rounds, 0) / t0Rows.length;
  const winsOver50 = t0Rows.filter(x => x.winA >= 0.5).length;
  const grade = ladderScoreGrade(avgWin);
  const elapsed = Math.round(((performance.now ? performance.now() : Date.now()) - tStart) / 1000);
  const score100 = Math.round(avgWin * 1000) / 10;   // 僅勝率×100 顯示，非獨立加權分
  const totalGames = t0Foes.length * LADDER_SCORE_N;
  const se = Math.sqrt(Math.max(1e-9, avgWin * (1 - avgWin) / totalGames));
  const ci = 1.96 * se;

  const inhEmpty = pa.inh.every(arr => !arr || !arr.filter(Boolean).length);
  const warnInh = inhEmpty
    ? `<div class="ls-warn">⚠ 我方傳承為空：勝率反映「僅自帶+兵書」。T0 使用 meta 定稿傳承，請補齊後重測。</div>` : "";

  const t0Sorted = t0Rows.slice().sort((a, b) => b.winA - a.winA);
  const detailHtml = t0Sorted.map((x, idx) => {
    const cls = x.winA >= 0.55 ? "good" : x.winA >= 0.45 ? "mid" : "bad";
    return `<tr class="ls-${cls}">
      <td>${idx + 1}</td>
      <td><span class="ls-src">T0</span> <b>${x.foe.key}</b> ${x.foe.names.join("／")}</td>
      <td>${x.foe.troop}兵</td>
      <td><b>${pct(x.winA)}%</b></td>
      <td>${x.rounds.toFixed(1)}</td>
      <td>${x.killA != null ? pct(x.killA) + "%" : "—"}</td>
      <td>${x.n}</td>
      <td><button type="button" class="ls-load" data-i="${idx}">設為敵方</button></td>
    </tr>`;
  }).join("");

  res.innerHTML = `
    <div class="ls-report">
      <h3 class="gold" style="margin:0 0 6px">🏆 實戰結果 · vs 遊戲 T0（無加權）</h3>
      <div class="ls-summary">
        <div class="ls-grade l${grade.tier}"><span class="ls-tier">${grade.tier}</span>
          <div><b>${grade.label}</b><div class="sub">${grade.desc}</div></div>
        </div>
        <div class="ls-scoreblock">
          <div class="ls-score">${pct(avgWin)}%<small> 平均勝率</small></div>
          <div class="sub">顯示分 <b class="gold">${score100}</b> = 勝率×100（無戰法/兵種/緣分加權）</div>
          <div class="sub">±${(ci * 100).toFixed(1)}pt（粗估）· 壓制過半 T0 ${winsOver50}/${t0Rows.length}
            · 均回合 ${avgRounds.toFixed(1)} · 共 ${totalGames} 場 · ${elapsed}s</div>
          <div class="sub">${t0Sorted.map(x => `${x.foe.key} ${pct(x.winA)}%`).join(" · ")}</div>
        </div>
      </div>
      ${warnInh}
      <div class="ls-method sub">
        <b>鐵律</b>：強度只看 <code>SGZ.simulate</code> 真實對戰勝敗。
        對手固定為遊戲實際 T0 <b>皇馬槍 · 富貴騎 · 法官盾</b>（meta 定稿傳承 + 滿紅兵書/養成）。
        我方 = 畫面當前配置 [${ta}兵] ${pa.names.join("／")}。
        <br><b>禁止</b>：戰法加權、兵種適性加權、緣分分、啟發式 score、用歷史聯賽分代替本場對戰。
        <br>等級 S/A/B/C/D 只是對「平均勝率」的標籤，不是另一套分數。
      </div>
      <div class="ls-table-wrap">
        <table class="ls-table">
          <thead><tr>
            <th>#</th><th>T0 對手</th><th>兵</th><th>我方勝率</th><th>均回合</th><th>殲滅</th><th>場數</th><th></th>
          </tr></thead>
          <tbody>${detailHtml}</tbody>
        </table>
      </div>
      <div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap">
        <button id="backToMM" class="back-btn">← 返回配將</button>
        <button id="lsRerun" class="primary">再打一次</button>
      </div>
    </div>`;

  res.querySelectorAll(".ls-load").forEach(b => {
    b.onclick = () => {
      const x = t0Sorted[+b.dataset.i];
      if (!x || !x.foe.key) return;
      applyPreset(x.foe.key);
      alert(`已將 T0「${x.foe.key}」設為敵方。可再按「模擬對戰」打 3000 場。`);
    };
  });
  $("#backToMM").onclick = backToMatchmaking;
  $("#lsRerun").onclick = () => runLadderScore();
}

function openTrace() {                                         // 推演明細: 跑一場並顯示「遊戲式」逐回合戰報
  const A = [], B = [], bsA = [], bsB = [], eqA = [], eqB = [], adA = [], adB = [], inA = [], inB = [];
  teams.A.forEach((n, i) => { if (n) { A.push(n); bsA.push(bsNames(getBsel("A", i))); eqA.push(eqNames(eqsel.A[i])); adA.push(buildAdd(getBuild("A", i), getBsel("A", i).on)); inA.push((inhsel.A[i] || []).filter(Boolean)); } });
  teams.B.forEach((n, i) => { if (n) { B.push(n); bsB.push(bsNames(getBsel("B", i))); eqB.push(eqNames(eqsel.B[i])); adB.push(buildAdd(getBuild("B", i), getBsel("B", i).on)); inB.push((inhsel.B[i] || []).filter(Boolean)); } });
  if (!A.length || !B.length) { alert("兩邊各至少放 1 名武將"); return; }
  const ta = effTroop("A"), tb = effTroop("B");
  const r = SGZ.trace(POOL, A, B, ta, tb, bsA, bsB, eqA, eqB, adA, adB, inA, inB, CURRENT_SEASON, campLv.A, campLv.B);
  openTraceReport(r, A, B);                                    // 文字戰報(可再切 3D 回放)
}

function openTraceReport(r, A, B, initialCur) {                // 文字戰報 UI; r = SGZ.trace() 結果(單場 log)
  if (_battle3dPlayer) { try { _battle3dPlayer.destroy(); } catch (_) {} _battle3dPlayer = null; }
  const maxR = r.log.reduce((m, x) => Math.max(m, x.r), 0);
  const tabs = ["準備階段"].concat(Array.from({ length: maxR }, (_, i) => "回合" + (i + 1)));
  let cur = Math.max(0, Math.min(maxR, initialCur | 0));       // 從 3D 返回時可還原 LOG 分頁
  const box = $("#modal .modal-box");
  box.className = "modal-box tr-box";                          // 較寬版面; closeModal() 會重置
  const winTxt = r.winner === "A" ? `我方勝 · ${r.rounds}回合` : `敵方勝 · ${r.rounds}回合`;
  // 引擎trace結構化批: log 每筆若帶 phase 欄位即視為新結構(見 engine.js lg())。向後相容:
  // 舊格式(僅{r,t})或空log時, render() 內 isStructured 分支會退回原本的純文字堆渲染。
  const isStructured = r.log.length === 0 || r.log.every(x => "phase" in x);
  const sideOf = n => A.includes(n) ? "我" : "敵";
  const statLine = st => st ? `武${st.force} 智${st.intel} 統${st.command} 速${st.speed} 兵${st.troop}` : "資料不明";
  let segs = [];   // 本回合依 etype:"start" 切出的行動段, 每筆{actor,stats,lines}; render() 時重建
  const open3d = () => {
    if (typeof Battle3D === "undefined" || !Battle3D.open) {
      alert("3D 回放模組未載入(battle3d.js)");
      return;
    }
    if (_battle3dPlayer) { try { _battle3dPlayer.destroy(); } catch (_) {} _battle3dPlayer = null; }
    box.className = "modal-box tr-box b3d-box";
    box.innerHTML = "";
    _battle3dPlayer = Battle3D.open(box, {
      log: r.log, teamA: A, teamB: B,
      winner: r.winner, rounds: r.rounds, kill: r.kill,
      cardSrc,
      startRound: cur,                                         // 從 LOG 目前分頁對齊入場
      onBack: (backRound) => openTraceReport(r, A, B, backRound != null ? backRound : cur), // 同一場 log, 不重跑
    });
  };
  const render = () => {
    const roundLog = r.log.filter(x => x.r === cur);
    segs = [];
    let bodyHtml;
    if (!isStructured) {
      const lines = roundLog.map(x => `<div class="logln">${x.t}</div>`).join("") || `<div class="logln" style="color:#8a7c5c">（此回合無事件）</div>`;
      bodyHtml = `<div class="tracelog">${lines}</div>`;
    } else {
      const broadcastLines = roundLog.filter(x => x.phase === "broadcast");
      const actionLines = roundLog.filter(x => x.phase === "action");
      // 需求2: 依 start 標記切段(不用角色名當key——雙方若巧合同名武將, 各自仍是獨立段落)。
      for (const e of actionLines) {
        if (e.etype === "start") segs.push({ actor: e.actor, stats: e.stats, lines: [] });
        if (segs.length) segs[segs.length - 1].lines.push(e);
      }
      const orderHtml = segs.length ? segs.map((s, i) => `
        <div class="tr-order-item side-${sideOf(s.actor) === "我" ? "A" : "B"}">
          <img class="tr-avatar" src="${cardSrc(s.actor)}" data-seg="${i}" onerror="this.style.visibility='hidden'">
          <span class="tr-nm" data-seg="${i}" title="跳到行動段">${s.actor}</span>
        </div>`).join("")
        : `<div class="tr-order-empty">（此階段無逐一行動順序）</div>`;
      // 需求5: 相一全局broadcast段(如江天長焰), 顯示在該回合最前並標明「回合開始」。
      const broadcastHtml = broadcastLines.length ? `
        <div class="tr-seg tr-seg-broadcast">
          <div class="tr-seg-head">🌐 <b>${cur === 0 ? "準備階段" : "回合開始"}</b></div>
          ${broadcastLines.map(x => `<div class="logln etype-${x.etype || "none"}">${x.t}</div>`).join("")}
        </div>` : "";
      // 需求4: 行動段內容(開始行動→狀態過期/DoT→戰法/普攻→結算, 依engine.js既有結算順序原樣呈現)。
      const segsHtml = segs.map((s, i) => `
        <div class="tr-seg" id="trSeg${i}">
          <div class="tr-seg-head">
            <img class="tr-avatar-sm" src="${cardSrc(s.actor)}" data-seg="${i}" onerror="this.style.visibility='hidden'">
            <b class="tr-seg-nm" data-seg="${i}" title="顯示素質">${s.actor}</b>
            <span class="tr-seg-side side-${sideOf(s.actor) === "我" ? "A" : "B"}">${sideOf(s.actor) === "我" ? "我方" : "敵方"}</span>
            <span class="tr-seg-stats">${statLine(s.stats)}</span>
          </div>
          ${s.lines.map(x => `<div class="logln etype-${x.etype || "none"}">${x.t}</div>`).join("")}
        </div>`).join("");
      bodyHtml = `<div class="tr-layout">
          <div class="tr-order">${orderHtml}</div>
          <div class="tr-main">${broadcastHtml}${segsHtml}${(!broadcastHtml && !segsHtml) ? `<div class="logln" style="color:#8a7c5c">（此回合無事件）</div>` : ""}</div>
        </div>`;
    }
    // LOG 頁固定入口: 先看文字戰報, 再點下方 CTA 才進 3D(本次新增); 不重跑 trace
    box.innerHTML = `<div class="tr-toolbar">
        <button type="button" id="trBack" class="back-btn">← 返回配將</button>
      </div>
      <h2 class="gold">📜 推演明細　<small style="color:#b8a987">${winTxt}</small></h2>
      <div class="tr-3d-cta" id="tr3dCta" title="進入 3D 戰場回放">
        <div class="tr-3d-cta-copy">
          <b>🎬 3D 戰鬥回放</b>
          <span>用本場戰報 log 可視化 · 從「${cur === 0 ? "準備階段" : "回合" + cur}」開始 · 可倍速/同步 log/音效 · 不重跑模擬</span>
        </div>
        <button type="button" id="tr3d" class="primary">進入 3D 回放 →</button>
      </div>
      <div id="trTabs" class="catchips" style="margin:6px 0"></div>
      ${bodyHtml}
      <div id="trStatPop" class="tr-statpop hidden"></div>`;
    const trBack = box.querySelector("#trBack");
    if (trBack) trBack.onclick = backToMatchmaking; // 返回配將設定頁, 不清空隊伍
    // 整塊 CTA(含按鈕)只綁一次, 避免 button+容器雙重觸發 open3d
    const tr3dCta = box.querySelector("#tr3dCta");
    if (tr3dCta) tr3dCta.onclick = open3d;
    const tabsEl = box.querySelector("#trTabs");
    if (tabsEl) {
      tabsEl.innerHTML = tabs.map((t, i) => `<button type="button" class="catchip${i === cur ? " on" : ""}" data-i="${i}">${t}</button>`).join("");
      tabsEl.querySelectorAll(".catchip").forEach(b => b.onclick = () => { cur = +b.dataset.i; render(); });
    }
    if (!isStructured || !segs.length) return;
    // 需求2: 左側行動順序欄點角色名 → 跳到該回合該角色的行動段(高亮閃一下確認)
    box.querySelectorAll(".tr-order-item .tr-nm").forEach(el => el.onclick = () => {
      const seg = $("#trSeg" + el.dataset.seg);
      if (!seg) return;
      seg.scrollIntoView({ block: "start", behavior: "smooth" });
      seg.classList.add("flash");
      setTimeout(() => seg.classList.remove("flash"), 1200);
    });
    // 需求3: 點角色(頭像)或hover → 顯示武/智/統/速/當前兵力(側欄頭像 + 行動段標頭頭像/姓名皆可觸發)
    const pop = $("#trStatPop");
    const showPop = (el, i) => {
      const s = segs[i]; if (!s) return;
      pop.innerHTML = `<b class="gold2">${s.actor}</b><br>${statLine(s.stats)}`;
      const bb = box.getBoundingClientRect(), eb = el.getBoundingClientRect();
      pop.style.left = Math.max(4, eb.left - bb.left) + "px";
      pop.style.top = (eb.bottom - bb.top + 4) + "px";
      pop.classList.remove("hidden");
    };
    const hidePop = () => pop.classList.add("hidden");
    box.querySelectorAll(".tr-avatar, .tr-avatar-sm, .tr-seg-nm").forEach(el => {
      const i = +el.dataset.seg;
      el.onmouseenter = () => showPop(el, i);
      el.onmouseleave = hidePop;
      el.onclick = e => { e.stopPropagation(); showPop(el, i); };
    });
    box.onclick = e => { if (!e.target.closest(".tr-avatar,.tr-avatar-sm,.tr-seg-nm")) hidePop(); };
  };
  render();
  $("#modal").classList.remove("hidden");
}

function runRec() {
  // 紙面粗篩 ONLY：SGZ.recommend 使用適性/多樣性啟發式，禁止當成強度評分。
  // 強度必須用配將頁「天梯實戰評分」（vs T0 真實模擬）。
  const f = $("#recFaction").value;
  const pool = f ? Object.keys(POOL).filter(n => POOL[n].faction === f) : null;
  const list = SGZ.recommend(POOL, { pool, top: 10 });
  $("#recList").innerHTML = list.map(([team, _sc, tr], i) =>
    `<li data-team='${JSON.stringify(team)}' data-troop="${tr}"><span><b class="gold">#${i + 1} [${tr}兵]</b> ${team.join("　／　")}</span><span class="sc" style="color:#8a7c5c;font-size:12px">紙面粗篩</span></li>`).join("");
  document.querySelectorAll("#recList li").forEach(li => li.onclick = () => {
    teams.A = [...JSON.parse(li.dataset.team)]; troops.A = li.dataset.troop; bsel.A = [null, null, null]; eqsel.A = [{}, {}, {}]; builds.A = [null, null, null]; inhsel.A = [[], [], []];
    document.querySelector(`.troop[data-side="A"]`).value = li.dataset.troop;
    renderSlots("A");
    document.querySelector('.tab[data-tab="sim"]').click();
    alert("已帶入我方。此為紙面粗篩，請按「🏆 天梯實戰評分」用真實對戰量強度。");
  });
}

const STAGE_LABEL = {
  stage1: "① 候選粗篩（非評分・僅縮小搜索）",
  stage2: "② 真實模擬海選（vs 天梯）",
  stage3: "③ 真實模擬決選（vs 天梯）",
};
async function runAiMatch() {
  const anchor = $("#aiAnchorSearch").value.trim();
  if (!anchor || !POOL[anchor]) { alert("請輸入正確的武將名（可從下拉建議選）"); return; }
  const btn = $("#runAi"); btn.disabled = true;
  const prog = $("#aiProgress"); prog.classList.remove("hidden");
  const fill = $("#aiBarFill"), stxt = $("#aiStageTxt");
  $("#aiResult").innerHTML = "";
  fill.style.width = "0%"; stxt.textContent = "準備中…";
  const STAGE_W = { stage1: 0.05, stage2: 0.45, stage3: 0.50 };   // 各階段佔進度條權重(海選最耗時佔比高)
  const STAGE_BASE = { stage1: 0, stage2: 5, stage3: 50 };
  const onProgress = (stage, pct) => {
    const base = STAGE_BASE[stage] || 0, w = (STAGE_W[stage] || 0) * 100;
    fill.style.width = Math.min(100, base + w * (pct / 100)) + "%";
    stxt.textContent = `${STAGE_LABEL[stage] || stage}　${pct}%`;
  };
  const t0 = performance.now();
  try {
    const res = await Matchmaker.run(
      // 批53: 傳入 RATINGS(data/ratings.json的.generals, 批51/52全池聯賽制評分) 供「M為拼圖」
      // 路徑(matchmaker.js stage1Guest)當強核種子來源。RATINGS 可能為 null(ratings.json 載入
      // 失敗/缺檔), stage1Guest 內已對此優雅退化(見該函式註解), 不影響「M為核心」路徑。
      { POOL, BONDS: SGZ.bonds(), TAC_DATA, TAC_TIER, NONEQUIP, scenario: CURRENT_SEASON, RATINGS },
      anchor,
      // 批49: 新增決選前「主將排列×兵種雙方案」組合快篩(comboN), 為維持總時長預算(<45s),
      // 海選 stage2N 從60降到50、comboN取50(對稱user規格「必要時海選n降到50補償」)。
      // 批54: 天梯從6隊(GAUNTLET_DEF)換成8隊強天梯(vs頂尖天梯), 每候選的模擬成本隨天梯隊數
      // 等比增加(+33%), 實測4案例(華雄/華佗/呂布/馬鈞)平均耗時逼近甚至偶爾超過45s預算
      // (單次51s)——僅調stage3N不夠(stage2/決選前組合快篩comboN成本佔比更高, 因每候選要跑
      // leaderPerms(最多3)×兵種雙方案(最多2)組合, 乘數效應比stage3單次大樣本更敏感), 改為
      // stage2N 50→42、comboN 50→40、stage3N 500→380 同步下修(各降約15~24%), 找回時長
      // 餘裕。大樣本精算階段的統計誤差仍在可接受範圍(380局/敵隊×8敵隊=3040局精算樣本,
      // 與批49-53時期6隊×500局=3000局精算樣本量同級, 精度未明顯犧牲)。
      { stage1Limit: 150, stage2Keep: 20, stage2N: 42, comboN: 40, stage3N: 380, topOut: 5, onProgress }
    );
    const ms = Math.round(performance.now() - t0);
    stxt.textContent = `完成　耗時 ${(ms / 1000).toFixed(1)} 秒`;
    fill.style.width = "100%";
    renderAiResults(anchor, res.top, res.gauntlet);
  } catch (e) {
    console.error(e);
    stxt.textContent = "發生錯誤：" + e.message;
  } finally {
    btn.disabled = false;
  }
}
function renderAiResults(anchor, top, gauntlet) {
  const box = $("#aiResult");
  if (!top.length) { box.innerHTML = `<div class="sub">找不到合適隊伍</div>`; return; }
  const gLabel = gauntlet.map(g => g.label).join("・");
  // 批54: 天梯從「6支手選中等隊」換成「聯賽實測頂尖隊」(RATINGS存在時, 見matchmaker.js
  // buildGauntlet), 勝率語意也隨之改變——不再是「vs泛用中等對手」, 而是「vs頂尖天梯」,
  // 50%左右已代表能與頂尖強敵五五開(本身已是強隊), 不是「弱」。UI明確標註基準, 避免
  // 使用者誤解(尤其批53前的舊天梯下, 好隊勝率普遍飽和95~100%, 使用者若沿用舊直覺可能
  // 誤以為新的50~70%代表隊伍變弱, 實則是天梯基準變嚴)。
  box.innerHTML = `<div class="sub" style="margin:8px 0">決選勝率 = <b>真實模擬</b>（SGZ.simulate vs 天梯），非戰法/兵種加權。<br>
    海選/決選天梯：${gLabel}<br>
    <span style="color:#9a8b6a">＊階段①僅縮小候選（非強度分）；②③才是對戰勝率。權威 T0 強度請用配將頁「天梯實戰評分」打皇馬槍/富貴騎/法官盾。</span></div>` +
    top.map((r, i) => {
      const heads = r.team.map(n => `<div class="ai-head" style="background-image:url('${cardSrc(n)}')" title="${n}"></div>`).join("");
      const inhTxt = r.team.map((n, k) => (r.inh[k] || []).length ? `${n}：${r.inh[k].join("＋")}` : "").filter(Boolean).join("　");
      const bsTxt = r.team.map((n, k) => (r.bs[k] || []).length ? `${n}：${(r.bs[k] || []).map(bsLabel).join("＋")}` : "").filter(Boolean).join("　");
      // 批53: M角色徽章 —— leader(核心陣容, M當主將)/support(拼圖式, M頂替進他人強核當副將),
      // 讓使用者一眼看出這隊「強在哪裡」(是M自己扛, 還是M搭上了現成強核), 呼應user訴求
      // 「配將器結果卡標註M角色+推薦理由」。
      const roleTag = r.anchorRole === "support"
        ? `<span class="ai-role ai-role-support" title="${anchor}頂替進他人強核當副將, 隊伍強度主要來自其他兩位">拼圖・副將</span>`
        : `<span class="ai-role ai-role-leader" title="${anchor}為隊伍核心">核心・主將</span>`;
      return `<div class="ai-card">
        <div class="ai-rank">#${i + 1}</div>
        <div class="ai-heads">${heads}</div>
        <div class="ai-info">
          <div class="ai-team">${r.team.join("　／　")}　<span class="gold">[${r.troop}兵]</span>　${roleTag}</div>
          <div class="ai-win">真實模擬勝率 <b class="gold">${pct(r.win)}%</b>　平均 ${r.rounds.toFixed(1)} 回合　<span style="color:#9a8b6a">(vs 天梯 · 非加權分)</span></div>
          ${inhTxt ? `<div class="sub">傳承戰法：${inhTxt}</div>` : ""}
          ${bsTxt ? `<div class="sub">兵書：${bsTxt}</div>` : ""}
          ${r.reason ? `<div class="sub" style="color:#9a8b6a">推薦理由：${r.reason}</div>` : ""}
        </div>
        <button class="primary ai-apply" data-i="${i}">帶入模擬</button>
      </div>`;
    }).join("");
  box.querySelectorAll(".ai-apply").forEach(b => b.onclick = () => {
    const r = top[+b.dataset.i];
    teams.A = [...r.team]; troops.A = r.troop;
    bsel.A = r.team.map((n, k) => {
      const names = r.bs[k] || [];
      if (!names.length) return { on: false, category: null, main: null, subs: [] };
      const cat = (names[0].split("·")[0]) || null;
      return { on: true, category: cat, main: names[0] || null, subs: names.slice(1) };
    });
    eqsel.A = [{}, {}, {}];
    builds.A = r.team.map((n) => { const g = POOL[n]; const a = r.ad[r.team.indexOf(n)] || {}; const alloc = {}; STAT4.forEach(s => { if (a[s]) alloc[s] = a[s]; }); return { advance: maxAdv(g), collection: false, alloc }; });
    inhsel.A = r.team.map((n, k) => { const a = (r.inh[k] || []).slice(); while (a.length < 2) a.push(null); return a; });
    document.querySelector(`.troop[data-side="A"]`).value = r.troop;
    renderSlots("A");
    document.querySelector('.tab[data-tab="sim"]').click();
  });
}

// ---- 需求1: 戰法列表(圖鑑分頁) — 讀 TAC_LIST(已排除 EXCLUDED_TACTICS, 見 load()), 可搜尋+依品質/類型篩選 ----
let tacDexType = "全部", tacDexTier = "全部";
const TAC_DEX_TIERS = ["全部", "S", "A", "B"];
function renderTacDexChips() {
  const typeBox = $("#tacDexTypeChips");
  typeBox.innerHTML = TAC_CHIPS.map(c => `<button class="catchip${c === tacDexType ? " on" : ""}" data-c="${c}">${c}</button>`).join("");
  typeBox.querySelectorAll(".catchip").forEach(b => b.onclick = () => { tacDexType = b.dataset.c; renderTacDexChips(); renderTacDex(); });
  const tierBox = $("#tacDexTierChips");
  tierBox.innerHTML = TAC_DEX_TIERS.map(c => `<button class="catchip${c === tacDexTier ? " on" : ""}" data-c="${c}">${c}</button>`).join("");
  tierBox.querySelectorAll(".catchip").forEach(b => b.onclick = () => { tacDexTier = b.dataset.c; renderTacDexChips(); renderTacDex(); });
}
function renderTacDex() {
  const q = ($("#tacDexSearch").value || "").trim();
  const names = TAC_LIST.map(x => x.nameZh)
    .filter(n => !q || n.includes(q))
    .filter(n => tacDexType === "全部" || tacCat(n) === tacDexType)
    .filter(n => tacDexTier === "全部" || tacTier(n) === tacDexTier)
    .sort((a, b) => (TIER_RANK[tacTier(a)] ?? 9) - (TIER_RANK[tacTier(b)] ?? 9) || a.localeCompare(b));
  $("#tacDexCount").textContent = `共 ${names.length} 個戰法`;
  $("#tacDexGrid").innerHTML = names.map(n => {
    const tier = tacTier(n), badge = tier ? `<span class="tier t${tier}">${tier}</span>` : "";
    // 無雙(CO)疊加: 有 effectText(完整官方本文, 見 docs/data/co_wushuang.json)者優先顯示本文,
    // 供user逐字勘誤——現行tacSummary只吐得出「+0%/99回合」這類結構化摘要, 無法核對原文用字。
    // 未來其他戰法若也補上effectText, 同樣自動走本文顯示分支(非CO專屬判斷, 純看欄位是否存在)。
    const srcT = TAC_DATA[n];
    const full = (srcT && srcT.effectText) ? escHtml(srcT.effectText) : tacSummary(n, true);
    return `<div class="tacdex-card">
      <div class="tacdex-card-head">${badge}<b class="gold2">${n}</b><span class="tacdex-card-cat">${tacCat(n)}</span></div>
      <div class="tacdex-card-eff">${full || "（無可顯示效果摘要）"}</div>
    </div>`;
  }).join("") || `<div class="sub tacdex-empty">無符合條件的戰法</div>`;
}
function renderDex() {
  const q = ($("#dexSearch").value || "").trim();
  const names = Object.keys(POOL).filter(n => !q || n.includes(q))
    .sort((a, b) => (RAW[b].stars || 0) - (RAW[a].stars || 0) || a.localeCompare(b));
  $("#dexGrid").innerHTML = names.map(n => {
    const g = POOL[n], bt = SGZ.bestTroop(g.apt);
    return `<div class="gcard" data-n="${n}">
      ${leagueBadge(n)}
      <img src="${cardSrc(n)}" loading="lazy" alt="${n}"
           onerror="this.style.background='var(--'+'${g.faction}'+')';this.removeAttribute('src')">
      <div class="info"><div class="nm">${n}</div>
      <div class="sub">${g.faction} · 主${bt}${aptOf(g, bt)}</div></div></div>`;
  }).join("");
  document.querySelectorAll(".gcard").forEach(c => c.onclick = () => showDetail(c.dataset.n));
}

function openPicker(side, idx) {
  const isMingshi = CURRENT_SEASON === MINGSHI_SEASON;
  // 英雄命世：都尉/自創排前面，方便選
  const names = Object.keys(POOL).filter(n => !INTERNAL_GENERALS.has(n)).sort((a, b) => {
    const ca = !!(RAW[a] && RAW[a]._custom), cb = !!(RAW[b] && RAW[b]._custom);
    if (isMingshi && ca !== cb) return ca ? -1 : 1;
    return (RAW[b].stars || 0) - (RAW[a].stars || 0) || a.localeCompare(b, "zh");
  });
  const box = $("#modal .modal-box");
  box.innerHTML = `<h2 class="gold">選擇武將（${side === "A" ? "我方" : "敵方"}）</h2>
    ${isMingshi ? `<p class="sub" style="margin:4px 0">英雄命世：都尉／自創已排在列表前；亦可搜「周劭」「皇甫宏」等</p>` : ""}
    <input id="pickSearch" placeholder="搜尋武將／都尉…" style="width:100%;padding:9px;margin:8px 0;background:#2a2018;color:var(--ink);border:1px solid var(--line);border-radius:6px">
    <div class="pick-grid"></div>`;
  const draw = q => box.querySelector(".pick-grid").innerHTML =
    names.filter(n => !q || n.includes(q) || (RAW[n] && RAW[n]._douwei && RAW[n]._douwei.includes(q))
      || (RAW[n] && RAW[n].tactic && String(RAW[n].tactic).includes(q))).map(n => {
      const raw = RAW[n];
      const custom = raw && raw._custom;
      let tag = "";
      if (custom) {
        const dw = DOUWEI_DATA && DOUWEI_DATA.douwei.find(d => d.name === (raw._douwei || n));
        const tier = dw && dw.tier ? dw.tier : "都尉";
        tag = `<span class="dw-pick-tag">${tier}</span>`;
      }
      return `<div class="pick${custom ? " pick-dw" : ""}" data-n="${n}">${facBadge(POOL[n].faction)} ${tag}${n}</div>`;
    }).join("");
  const bind = () => box.querySelectorAll(".pick").forEach(p => p.onclick = () => {
    teams[side][idx] = p.dataset.n; bsel[side][idx] = null; eqsel[side][idx] = {}; builds[side][idx] = null; inhsel[side][idx] = []; renderSlots(side); closeModal();
  });
  draw(""); bind();
  box.querySelector("#pickSearch").oninput = e => { draw(e.target.value.trim()); bind(); };
  $("#modal").classList.remove("hidden");
}
function showDetail(n) {
  const g = POOL[n], raw = RAW[n], bt = SGZ.bestTroop(g.apt);
  const box = $("#modal .modal-box");
  const dw = raw && raw._douwei && DOUWEI_DATA
    ? DOUWEI_DATA.douwei.find(d => d.name === raw._douwei)
    : (DOUWEI_DATA && DOUWEI_DATA.douwei.find(d => d.name === n)) || null;
  const dwLine = dw
    ? `<div class="sub" style="margin:6px 0;color:var(--gold2)">英雄命世 · 都尉 ${dw.tier || ""} · 拜師 ${raw._master || dw.defaultMaster || "—"}
        ${dw.blurb ? " · " + dw.blurb : ""}</div>
       ${dw.tactic && dw.tactic._real ? `<div class="sub" style="margin:4px 0;line-height:1.45">${dw.tactic._real}</div>` : ""}`
    : "";
  box.innerHTML = `<div class="detail">
    <img src="${cardSrc(n)}" onerror="this.style.display='none'" alt="${n}">
    <div class="meta"><h2 class="gold" style="margin:0">${facBadge(g.faction)} ${n} ${leagueBadge(n)}
      <small style="color:#b8a987">${"★".repeat(raw.stars || 5)} ${g.gender === "Female" ? "♀" : "♂"}</small></h2>
      ${dwLine}
      <div style="margin:10px 0">兵種適性：${aptBadges(g)}</div>
      <div class="sub">可用兵書：${(g.bingshuCats || []).join("／") || "—"}</div>
      ${leagueWinRateLine(n)}
      <div class="stat-row"><span><b>武</b> ${g.base.force | 0}</span><span><b>智</b> ${g.base.intel | 0}</span>
      <span><b>統</b> ${g.base.command | 0}</span><span><b>速</b> ${g.base.speed | 0}</span></div>
      <div class="sub">↑ 基礎面板；戰鬥時 ×隊伍兵種適性%（最佳：${bt}${aptOf(g, bt)} → ${statStr(g, bt)}）</div>
      <h3 class="gold" style="margin:14px 0 4px">自帶戰法</h3>
      ${tacticHTML(g)}
    </div></div>
    <div style="text-align:right;margin-top:12px"><button id="toSim" class="primary">加入我方</button></div>`;
  box.querySelector("#toSim").onclick = () => {
    const i = teams.A.indexOf(null); if (i < 0) { alert("我方已滿"); return; }
    teams.A[i] = n; bsel.A[i] = null; eqsel.A[i] = {}; builds.A[i] = null; inhsel.A[i] = []; renderSlots("A"); closeModal();
    document.querySelector('.tab[data-tab="sim"]').click();
  };
  $("#modal").classList.remove("hidden");
}
let _battle3dPlayer = null;                                      // 3D 戰報回放實例(單例); closeModal 時銷毀 WebGL
function closeModal() {
  if (_battle3dPlayer) { try { _battle3dPlayer.destroy(); } catch (_) {} _battle3dPlayer = null; }
  $("#modal").classList.add("hidden");
  $("#modal .modal-box").className = "modal-box";                 // 重置 openTrace/b3d 加的 .tr-box/.b3d-box
}

function buildSummary(bd) {
  const al = STAT4.filter(k => bd.alloc[k] > 0).map(k => `${STATLAB[k]}+${bd.alloc[k]}`).join(" ");
  return `進階${bd.advance}${bd.collection ? " 典藏" : ""}・攻防+${Math.round(combatPct(bd) * 100)}%・加點 ${al || "未配"}`;
}
function openBuild(side, i) {
  const n = teams[side][i], g = POOL[n], max = maxAdv(g);
  const bd = JSON.parse(JSON.stringify(getBuild(side, i)));   // 工作副本
  const box = $("#modal .modal-box");
  const render = () => {
    const pool = poolSize(bd.advance, bd.collection);
    const left = pool - STAT4.reduce((s, k) => s + (bd.alloc[k] || 0), 0);
    box.innerHTML = `<h2 class="gold">${n}・養成加點</h2>
      <div class="brow">進階 <select id="bAdv"></select>
        　<label><input type="checkbox" id="bCol"${bd.collection ? " checked" : ""}> 典藏（+10點）</label></div>
      <div class="brow">攻防加成 <b class="gold">+${Math.round(combatPct(bd) * 100)}%</b>（進階/典藏每階 +2%攻 +2%防）</div>
      <div class="brow">加點可分配 <b class="gold">${pool}</b> 點，剩餘 <b id="bLeft" style="${left < 0 ? "color:#e36" : "color:var(--gold2)"}">${left}</b></div>
      <div class="balloc">${STAT4.map(k => `<label>${STATLAB[k]}<input type="number" min="0" data-k="${k}" value="${bd.alloc[k] || 0}"></label>`).join("")}</div>
      <div class="brow" style="color:#9a8b6a">面板（主兵種 ${SGZ.bestTroop(g.apt)}）：${statStr(g, SGZ.bestTroop(g.apt), bd.alloc)}</div>
      <div style="text-align:right;margin-top:14px">
        <button id="bAuto">主屬性全加</button>　<button id="bSave" class="primary">套用</button></div>`;
    const adv = box.querySelector("#bAdv");
    adv.innerHTML = Array.from({ length: max + 1 }, (_, x) => `<option${x === bd.advance ? " selected" : ""}>${x}</option>`).join("");
    adv.onchange = () => { bd.advance = +adv.value; render(); };
    box.querySelector("#bCol").onchange = e => { bd.collection = e.target.checked; render(); };
    box.querySelectorAll(".balloc input").forEach(inp => inp.onchange = () => { bd.alloc[inp.dataset.k] = Math.max(0, +inp.value || 0); render(); });
    box.querySelector("#bAuto").onclick = () => { bd.alloc = { [primaryStat(g)]: poolSize(bd.advance, bd.collection) }; render(); };
    box.querySelector("#bSave").onclick = () => {
      if (pool - STAT4.reduce((s, k) => s + (bd.alloc[k] || 0), 0) < 0) { alert("超出可分配點數"); return; }
      builds[side][i] = bd; renderSlots(side); closeModal();
    };
  };
  render();
  $("#modal").classList.remove("hidden");
}

function bsDesc(key) {                                          // 兵書效果小字(key = cat·name 複合鍵)
  if (!key) return "";
  const b = SGZ.bingshu()[key];
  if (!b) return "";
  const fx = (b.effects || []).map(effText).join("・");
  return fx || "";
}
function openBingshu(side, i) {
  const n = teams[side][i], g = POOL[n], bd = getBuild(side, i);
  const cfg = JSON.parse(JSON.stringify(getBsel(side, i)));
  const cats = catList(g);
  const box = $("#modal .modal-box");
  const render = () => {
    const mains = mainsFor(g, cfg.category);
    const subs = subsFor(g, cfg.category);
    const pct = cfg.on ? Math.round(combatPct(bd) * 100) : 0;
    box.innerHTML = `<h2 class="gold">${n}・兵書</h2>
      <div class="brow"><label><input type="checkbox" id="bsOn"${cfg.on ? " checked" : ""}> 開啟兵書（PK：主1＋副2）</label>
        　攻防加成 <b class="gold">+${pct}%</b><span style="color:#9a8b6a;font-size:13px">（進階/典藏，需開兵書）</span></div>
      <div id="bsBody" style="${cfg.on ? "" : "opacity:.4;pointer-events:none"}">
        <div class="brow">類別：<span class="catchips"></span></div>
        <div class="brow">大兵書 <select id="bsMain"></select>
          <div class="sub" id="bsMainDesc">${bsDesc(cfg.main)}</div></div>
        <div class="brow">小兵書 <select class="bsSub" data-x="0"></select> <select class="bsSub" data-x="1"></select>
          <div class="sub" id="bsSubDesc0">${bsDesc((cfg.subs || [])[0])}</div>
          <div class="sub" id="bsSubDesc1">${bsDesc((cfg.subs || [])[1])}</div></div>
      </div>
      <div style="text-align:right;margin-top:14px"><button id="bsSave" class="primary">套用</button></div>`;
    const chips = box.querySelector(".catchips");
    chips.innerHTML = cats.length ? cats.map(c => { const m = BINGSHU_CAT[c] || {}; const on = c === cfg.category;
      return `<button class="catchip" data-c="${c}" style="border-color:${m.c || "#777"};color:${on ? "#15100c" : (m.c || "#ccc")};background:${on ? (m.c || "#777") : "transparent"}">${m.i || ""} ${c}</button>`; }).join("")
      : '<span style="color:#9a8b6a">此武將可用兵書待補（Gemini）</span>';
    chips.querySelectorAll(".catchip").forEach(b => b.onclick = () => {
      cfg.category = b.dataset.c;
      cfg.main = mainsFor(g, cfg.category)[0] || null;
      cfg.subs = subsFor(g, cfg.category).slice(0, SUBS_MAX);
      render();
    });
    const mainSel = box.querySelector("#bsMain");
    mainSel.innerHTML = mains.map(x => `<option value="${x}"${x === cfg.main ? " selected" : ""}>${bsLabel(x)}</option>`).join("") || `<option value="">—</option>`;
    mainSel.onchange = () => { cfg.main = mainSel.value || null; box.querySelector("#bsMainDesc").textContent = bsDesc(cfg.main); };
    box.querySelectorAll(".bsSub").forEach(sel => {
      const x = +sel.dataset.x;
      sel.innerHTML = `<option value="">無</option>` + subs.map(s => `<option value="${s}"${s === (cfg.subs || [])[x] ? " selected" : ""}>${bsLabel(s)}</option>`).join("");
      sel.onchange = () => { cfg.subs = cfg.subs || []; cfg.subs[x] = sel.value || null; box.querySelector("#bsSubDesc" + x).textContent = bsDesc(sel.value || null); };
    });
    box.querySelector("#bsOn").onchange = e => { cfg.on = e.target.checked; render(); };
    box.querySelector("#bsSave").onclick = () => { bsel[side][i] = cfg; renderSlots(side); closeModal(); };
  };
  render();
  $("#modal").classList.remove("hidden");
}

const TAC_CHIPS = ["全部", "主動", "被動", "指揮", "陣法", "兵種", "突擊"];
const TYPE2CAT = { active: "主動", passive: "被動", command: "指揮", charge: "突擊" };
const KIND2CAT = { FORMATION: "陣法", TROOP: "兵種", ACTIVE: "主動", PASSIVE: "被動", COMMAND: "指揮", BURST: "突擊", INTERNAL: "內政" };
function tacCat(name) {                                        // 戰法分類: 取自資料 kind, 後備 type
  return KIND2CAT[TAC_KIND[name]] || TYPE2CAT[TAC_TYPE[name]] || "其他";
}
const tacTier = name => TAC_TIER[name] || null;               // 品質階 S/A/B(無則 null)
const TIER_RANK = { S: 0, A: 1, B: 2 };
function teamHasCat(side, cat, exI, exK) {                     // 同隊(含自帶)是否已佔該分類, 排除(exI,exK)欄
  for (let gi = 0; gi < 3; gi++) {
    const nm = teams[side][gi]; if (!nm) continue;
    const g = POOL[nm];
    if (g && tacCat(g.tacticName) === cat) return true;       // 自帶戰法也計入
    const a = inhsel[side][gi] || [];
    for (let kk = 0; kk < a.length; kk++) { if (gi === exI && kk === exK) continue; if (a[kk] && tacCat(a[kk]) === cat) return true; }
  }
  return false;
}
function openTactic(side, i, k) {                              // 選武將卡第 k 個戰法欄(單選, 點即替換)
  const n = teams[side][i];
  const cur = (inhsel[side][i] || [])[k] || null;
  const lockedCats = ["陣法", "兵種"].filter(c => teamHasCat(side, c, i, k));  // 同隊已佔→不能再選
  let cat = "全部";
  const box = $("#modal .modal-box");
  box.innerHTML = `<h2 class="gold">${n}・戰法 ${k + 1}</h2>
    <div class="brow">目前：<b class="gold">${cur || "空"}</b>　<button id="tacClr">清除此欄</button></div>
    <div id="tacChips" class="catchips" style="margin:6px 0"></div>
    <input id="tacSearch" placeholder="搜尋戰法…" style="width:100%;padding:9px;margin:8px 0;background:#2a2018;color:var(--ink);border:1px solid var(--line);border-radius:6px">
    <div class="pick-grid"></div>`;
  const chipsBox = box.querySelector("#tacChips"), grid = box.querySelector(".pick-grid");
  const set = tac => {                                         // 寫入第 k 欄(固定2欄, 不與另一欄重複)
    const a = (inhsel[side][i] || []).slice(); while (a.length < 2) a.push(null);
    if (tac && a[1 - k] === tac) a[1 - k] = null;
    a[k] = tac;
    inhsel[side][i] = a;
    renderSlots(side); closeModal();
  };
  const drawChips = () => {
    chipsBox.innerHTML = TAC_CHIPS.map(c => {
      const lk = lockedCats.includes(c);
      return `<button class="catchip${c === cat ? " on" : ""}${lk ? " locked" : ""}" data-c="${c}"${lk ? " disabled" : ""}>${c}${lk ? "🔒" : ""}</button>`;
    }).join("");
    chipsBox.querySelectorAll(".catchip:not([disabled])").forEach(b => b.onclick = () => { cat = b.dataset.c; drawChips(); draw(); });
  };
  const draw = () => {
    const q = box.querySelector("#tacSearch").value.trim();
    const items = TACTIC_NAMES.filter(t => !NONEQUIP.has(t) && (cat === "全部" || tacCat(t) === cat) && (!q || t.includes(q)))
      .sort((a, b) => (TIER_RANK[tacTier(a)] ?? 9) - (TIER_RANK[tacTier(b)] ?? 9));   // S→A→B→未分級
    grid.innerHTML = items.slice(0, 150).map(t => {
      const lk = lockedCats.includes(tacCat(t)) && t !== cur;   // 該分類同隊已佔
      const tier = tacTier(t), badge = tier ? `<span class="tier t${tier}">${tier}</span>` : "";
      const full = tacSummary(t, true);
      const title = lk ? `同隊已有${tacCat(t)}戰法` : full;
      const sub = tacSummary(t, false);
      return `<div class="pick${t === cur ? " on" : ""}${lk ? " locked" : ""}" data-t="${t}"${title ? ` title="${title.replace(/"/g, "&quot;")}"` : ""}>${badge}${t}${sub ? `<div class="sub">${sub}</div>` : ""}</div>`;
    }).join("");
    grid.querySelectorAll(".pick:not(.locked)").forEach(p => p.onclick = () => set(p.dataset.t));
  };
  drawChips(); draw();
  box.querySelector("#tacSearch").oninput = draw;
  box.querySelector("#tacClr").onclick = () => set(null);
  $("#modal").classList.remove("hidden");
}

function equipDesc(name) {                                      // 特技效果說明: 原文來源優先, 無則譯自effects, 再無則_todo註記
  if (!name) return "";
  if (EQUIP_SRC[name]) return EQUIP_SRC[name];
  const e = SGZ.equips()[name];
  if (!e) return "";
  const fx = (e.effects || []).map(effText).join("・");
  if (fx) return fx;
  if (e._todo) return "效果未建模：" + e._todo;
  return "效果未建模";
}
function openEquip(side, i) {
  const n = teams[side][i], g = POOL[n];
  const cfg = {};                                              // 工作副本: {type:[特技1,特技2]}
  for (const s of EQUIP_SLOTS) cfg[s.t] = eqSlot(eqsel[side][i], s.t).slice();
  const box = $("#modal .modal-box");
  box.innerHTML = `<h2 class="gold">${n}・裝備</h2>
    <div class="sub" style="margin:-4px 0 8px">每欄主特技+副特技(雙特技),全身最多8</div>` +
    EQUIP_SLOTS.map(s => {
      const list = eqByType(g, s.t), cur = cfg[s.t];
      const dd = k => `<select data-t="${s.t}" data-k="${k}"><option value="">${k ? "—副特技—" : "—主特技—"}</option>` +
        list.map(x => `<option${x === cur[k] ? " selected" : ""}>${x}</option>`).join("") + `</select>`;
      return `<div class="brow">${s.l}　${dd(0)} ${dd(1)}
        <div class="sub eqdesc" data-t="${s.t}" data-k="0">${equipDesc(cur[0])}</div>
        <div class="sub eqdesc" data-t="${s.t}" data-k="1">${equipDesc(cur[1])}</div></div>`;
    }).join("") +
    `<div style="text-align:right;margin-top:14px"><button id="eqSave" class="primary">套用</button></div>`;
  box.querySelectorAll("select[data-t]").forEach(sel => sel.onchange = () => {
    cfg[sel.dataset.t][+sel.dataset.k] = sel.value || null;
    const desc = box.querySelector(`.eqdesc[data-t="${sel.dataset.t}"][data-k="${sel.dataset.k}"]`);
    if (desc) desc.textContent = equipDesc(sel.value || null);
  });
  box.querySelector("#eqSave").onclick = () => {
    const out = {};
    for (const s of EQUIP_SLOTS) { const v = [...new Set(cfg[s.t].filter(Boolean))]; if (v.length) out[s.t] = v; }  // 去重+去空
    eqsel[side][i] = out; renderSlots(side); closeModal();
  };
  $("#modal").classList.remove("hidden");
}

load();
