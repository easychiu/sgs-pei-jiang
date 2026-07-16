// 天梯陣容完整配置報告生成器 → docs/ladder_report.html
// 傳承/兵書用聯賽同一套決定性邏輯重算(pickInheritTactics/defaultParamsFor, 批56同隊同結果), 即模擬實際所用配置。
"use strict";
const path = require("path");
const fs = require("fs");
const { loadCtx } = require("./mm_harness.js");
const { POOL, TAC_DATA, TAC_TIER, NONEQUIP, Matchmaker, SGZ } = loadCtx();

const R = JSON.parse(fs.readFileSync(path.join(__dirname, "..", "docs", "data", "ratings.json"), "utf-8"));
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
const TOP = [...seen.values()].sort((a, b) => b.winRate - a.winRate).slice(0, 30);

const esc = s => String(s).replace(/[&<>"]/g, c => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const tierOf = nm => TAC_TIER[nm] ? `<span class="q q${TAC_TIER[nm]}">${TAC_TIER[nm]}</span>` : "";
const TYPEN = { active: "主動", command: "指揮", charge: "突擊", passive: "被動" };

const rows = TOP.map((t, i) => {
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
  return `<div class="team">
    <div class="thead"><span class="rank">#${i + 1}</span><span class="troop">${esc(t.troop || "?")}兵</span>
      <span class="wr">${(t.winRate * 100).toFixed(1)}%</span><small>${t.matches || 0} 場</small></div>
    <div class="members">${members}</div>
  </div>`;
}).join("\n");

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
@media(prefers-color-scheme:light){body{filter:none}}
</style></head><body>
<h1>🏆 隊伍天梯完整配置 Top ${TOP.length}</h1>
<div class="meta">評分日期 ${esc(meta.date || "?")} · 隊池 ${esc(String(meta.teamPoolSize || "?"))} · 每隊約2萬場實測 · 批66b/67/68修正入評</div>
<div class="note">⚠ 傳承戰法/兵書為聯賽模擬實際使用的自動配置（配將器決定性指派，同隊同結果）——代表「此陣容在本模擬的最優近似配法」，非官方攻略配法。兵書/養成為預設滿紅。</div>
${rows}
</body></html>`;

fs.writeFileSync(path.join(__dirname, "..", "docs", "ladder_report.html"), html, "utf-8");
console.log("已生成 docs/ladder_report.html —", TOP.length, "隊");
