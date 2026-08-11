// 批50 共用載入器: 在 Node 環境重建瀏覽器端 app.js load() 的資料管線(POOL/BONDS/TAC_DATA/TAC_TIER/NONEQUIP),
// 供粗篩驗證實驗(funnel_validate.js)與後續量測腳本共用, 避免每支腳本各自重複載入邏輯。
"use strict";
const path = require("path");
const fs = require("fs");
const DOCS = path.join(__dirname, "..", "docs");

const SGZ = require(path.join(DOCS, "engine.js"));
global.SGZ = SGZ; // matchmaker.js 內用裸 SGZ 全域(瀏覽器 <script> 順序載入慣例), Node 端補齊
const Matchmaker = require(path.join(DOCS, "matchmaker.js"));

function readJson(rel, fallback) {
  const p = path.join(DOCS, "data", rel);
  if (!fs.existsSync(p)) return fallback;
  return JSON.parse(fs.readFileSync(p, "utf-8"));
}

function loadCtx() {
  const generals = readJson("generals.json", []);
  const tactics = readJson("tactics_parsed.json", []);
  const bingshu = readJson("bingshu_parsed.json", []);
  const bonds = readJson("bonds_parsed.json", []);
  const equips = readJson("equips_parsed.json", []);
  const seasonMods = readJson("season_modifiers.json", {});

  const TAC_TYPE = {}, TAC_TIER = {}, TAC_KIND = {}, TAC_DATA = {};
  const NONEQUIP = new Set();
  tactics.forEach(x => {
    TAC_TYPE[x.nameZh] = x.type;
    if (x.quality) TAC_TIER[x.nameZh] = x.quality;
    if (x.cat) TAC_KIND[x.nameZh] = x.cat;
    if (x.src === "INNATE" || x.cat === "INTERNAL") NONEQUIP.add(x.nameZh);
    TAC_DATA[x.nameZh] = x;
  });

  const { POOL } = SGZ.buildPool(generals, tactics, bingshu, bonds, equips, seasonMods);
  const BONDS = SGZ.bonds();

  const scenarios = readJson("scenarios.json", []);
  const scenario = scenarios.length ? scenarios[scenarios.length - 1].id : null;

  // CRN批: 補齊 RATINGS(對映 docs/app.js load() 的 jo("data/ratings.json")→.generals 流程,
  // 見該檔批51/53/54註解) —— 缺了這個, Matchmaker.buildGauntlet()/stage1Guest() 會靜默退化回
  // 舊手選弱天梯 GAUNTLET_DEF(批54已診斷這個天梯太弱, 稍強的隊伍就飽和在95~100%勝率, sim選
  // 傳承戰法的CRN配對增益會因為baseline早早封頂在1.0而大量欄位「無感」提前收斂成留空), 拿掉
  // 這個落差, 驗證腳本才是量測「production 路徑實際會發生的效能/行為」而非虛高的弱天梯數字。
  const ratingsRaw = readJson("ratings.json", null);
  const RATINGS = ratingsRaw && ratingsRaw.generals ? ratingsRaw.generals : null;

  return { POOL, BONDS, TAC_DATA, TAC_TIER, NONEQUIP, scenario, RATINGS, SGZ, Matchmaker };
}

module.exports = { loadCtx, SGZ, Matchmaker };
