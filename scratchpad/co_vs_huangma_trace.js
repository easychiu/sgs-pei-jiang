// CO隊(關平/星彩/大喬, 槍) vs 皇馬槍(SP馬超/SP皇甫嵩/許攸, 槍) — 勝率 + 單場戰報推演
"use strict";
const path = require("path");
const fs = require("fs");
const DOCS = path.join(__dirname, "..", "docs");
const SGZ = require(path.join(DOCS, "engine.js"));
global.SGZ = SGZ;
const Matchmaker = require(path.join(DOCS, "matchmaker.js"));

const rj = rel => JSON.parse(fs.readFileSync(path.join(DOCS, "data", rel), "utf-8"));
const generals = rj("generals.json"), tactics = rj("tactics_parsed.json"),
  bingshu = rj("bingshu_parsed.json"), bonds = rj("bonds_parsed.json"),
  equips = rj("equips_parsed.json"), seasonMods = rj("season_modifiers.json");
// 比照 app.js load(): 合併 CO 疊加檔
const co = rj("co_wushuang.json");
generals.push(...co.generals); tactics.push(...co.tactics); bonds.push(...co.bonds);

const { POOL } = SGZ.buildPool(generals, tactics, bingshu, bonds, equips, seasonMods);
const scenarios = rj("scenarios.json");
const scenario = scenarios.length ? scenarios[scenarios.length - 1].id : null;

const teamA = ["CO關平", "CO星彩", "CO大喬"];          // 主將關平(武聖之子首回合繳械)
const teamB = ["SP 馬超", "SP 皇甫嵩", "許攸"];
const inhB = [["當鋒摧決", "速乘其利"], ["草船借箭", "威謀靡亢"], ["解煩衛", "臨危救主"]];

const pa = Matchmaker.defaultParamsFor(POOL, teamA);
const pb = Matchmaker.defaultParamsFor(POOL, teamB);
pb.inh = inhB;
// CO隊配傳承(fit-based, 同AI配將邏輯) —— 真實對局玩家會配滿
const TAC_DATA = {}, TAC_TIER = {}, NONEQUIP = new Set();
tactics.forEach(x => { TAC_DATA[x.nameZh] = x; if (x.quality) TAC_TIER[x.nameZh] = x.quality; if (x.src === "INNATE" || x.cat === "INTERNAL") NONEQUIP.add(x.nameZh); });
pa.inh = Matchmaker.pickInheritTactics(POOL, TAC_DATA, TAC_TIER, NONEQUIP, teamA, "槍", null);
console.log("CO隊傳承:", teamA.map((n, i) => n + "=" + (pa.inh[i] || []).join("+")).join("  "));

console.log("=== 勝率(N=2000, 槍vs槍) ===");
const r = SGZ.simulate(POOL, teamA, teamB, 2000, "槍", "槍",
  pa.bs, pb.bs, pa.eq, pb.eq, pa.ad, pb.ad, pa.inh, pb.inh, scenario, 10, 10);
console.log(`CO隊勝率: ${(r.winA * 100).toFixed(1)}%  平均回合: ${r.rounds.toFixed(1)}`);

console.log("\n=== 單場戰報推演 ===");
const tr = SGZ.trace(POOL, teamA, teamB, "槍", "槍",
  pa.bs, pb.bs, pa.eq, pb.eq, pa.ad, pb.ad, pa.inh, pb.inh, scenario, 10, 10);
const log = tr.log.map(x => `[R${x.r}${x.phase ? "/" + x.phase : ""}] ${x.t}`).join("\n");
fs.writeFileSync(path.join(__dirname, "co_vs_huangma_trace.txt"), log, "utf-8");
console.log("戰報行數:", tr.log.length, "→ scratchpad/co_vs_huangma_trace.txt");
console.log("勝方:", tr.winner !== undefined ? tr.winner : "(見戰報末)");
