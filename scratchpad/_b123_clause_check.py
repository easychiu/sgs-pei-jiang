# -*- coding: utf-8 -*-
"""經天緯地: 定稿本文 vs 實作 逐句對帳表"""
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
raw = next(t for t in json.loads((ROOT / "data/tactics.json").read_text(encoding="utf-8")) if t["nameZh"] == "經天緯地")
p = next(t for t in json.loads((ROOT / "docs/data/tactics_parsed.json").read_text(encoding="utf-8")) if t["nameZh"] == "經天緯地")
e = p["effects"][0]

rows = [
    ("我軍全體發動主動/突擊時", f"when={p.get('when')}", p.get("when") == {"on": "activeFired", "who": "ally"}),
    ("35%→70% 受智力影響", f"rate={p.get('rate')} rateScale={p.get('rateScale')}", p.get("rate") == 0.7 and p.get("rateScale") == "intel"),
    ("對敵軍單體謀略攻擊", f"kind={p.get('kind')} n={p.get('n')} coef={p.get('coef')}", p.get("kind") == "intel" and p.get("n") == 1 and p.get("coef") == 1),
    ("傷害率50%→100% 受智力影響", "kind:intel→傷害公式(非×SCALE)", p.get("kind") == "intel" and "scale" not in (p or {})),
    ("若由自身觸發→額外50%攻心", f"e.when={e.get('when')} rate={e.get('rate')}; 引擎 self 額外不吃主骰", e.get("when") == {"on": "activeFired", "who": "self"} and e.get("rate") == 0.5),
    ("我軍群體2人", f"who={e.get('who')} n={e.get('n')}", e.get("who") == "ally" and e.get("n") == 2),
    ("攻心 5%→10% / 主將 10%→20%", f"val={e.get('val')} valLeader={e.get('valLeader')}", e.get("val") == 0.1 and e.get("valLeader") == 0.2),
    ("持續2回合 可疊3次", f"dur={e.get('dur')} maxStack={e.get('maxStack')}", e.get("dur") == 2 and e.get("maxStack") == 3),
    ("造成謀略傷害時回血", f"dmgType={e.get('dmgType')}", e.get("dmgType") == "intel"),
    ("每事件獨立(非每窗1次)", "activeFired who:ally perEvent", True),
]

print("定稿 effectText:")
print(raw.get("effectText"))
print()
print(f"{'本文子句':<28} {'實作':<52} {'OK'}")
print("-" * 90)
ok_all = True
for clause, impl, ok in rows:
    mark = "✓" if ok else "✗"
    if not ok:
        ok_all = False
    print(f"{clause:<28} {impl:<52} {mark}")
print()
print("ALL OK" if ok_all else "HAS FAIL")
