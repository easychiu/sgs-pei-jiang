# -*- coding: utf-8 -*-
"""批125: 自帶戰法本文vs實作審計後高確信修補(雙代理稽核 A+B)"""
import json
from pathlib import Path

p = Path(__file__).resolve().parents[1] / "docs" / "data" / "tactics_parsed.json"
data = json.loads(p.read_text(encoding="utf-8"))
by = {t["nameZh"]: t for t in data}
log = []


def note(t, msg):
    base = t.get("_note") or ""
    tag = " || 批125(自帶審計): "
    if "批125(自帶審計)" not in base:
        t["_note"] = (base + tag + msg).strip()
    log.append(f"{t['nameZh']}: {msg}")


# ---- 高: 十二奇策 — 102% 延後到「下次主動後」(armConsume+strike) ----
t = by["十二奇策"]
t["coef"] = 0
t["n"] = 1
# 保留 rateup + dispel, 加 armConsume / strike
effs = list(t.get("effects") or [])
# 清掉可能殘留的舊 strike/arm
effs = [e for e in effs if e.get("k") not in ("armConsume", "strike")]
effs.append({
    "k": "armConsume",
    "who": "ally",
    "_note": "批125: 武裝我軍全體「下次成功發動主動後」追加謀傷資格(once_consumable)。",
})
effs.append({
    "k": "strike",
    "ifArmed": True,
    "when": {"on": "activeFired", "who": "ally"},
    "coef": 1.02,
    "kind": "intel",
    "n": 1,
    "_note": (
        "批125: 本文「下次發動主動戰法後對敵軍單體謀略102%」——非本戰法 fire 當下出傷。"
        "ifArmed+activeFired who:ally; active_fired 在 apply_effects(arm) 之前廣播,"
        "同次十二奇策不會自吃武裝。"
    ),
})
t["effects"] = effs
t.pop("_todo", None)
note(t, "coef→0; armConsume+strike ifArmed 延後謀傷; rateup/dispel 維持")

# ---- 高: 江東小霸王 — 傷害並治療同骰 ----
t = by["江東小霸王"]
for e in t.get("effects") or []:
    if e.get("k") == "heal":
        e.pop("rate", None)
        e.pop("rateScale", None)
        e["viaMainFire"] = True
        e["_note"] = (
            "批125: 本文「50%機率造成兵刃並治療」單事件——去掉獨立 e.rate(舊聯合≈0.25);"
            "viaMainFire 與主 coef 共用 fire 骰; targetSel:mostDamaged 維持。"
        )
# 機率受武力
if not t.get("rateScale"):
    t["rateScale"] = "force"
note(t, "heal 去獨立 rate+viaMainFire; rateScale:force")

# ---- 高: 圍師必闕 — 第2回合叛逃 + 壓制語意 ----
t = by["圍師必闕"]
new_eff = []
for e in t.get("effects") or []:
    if e.get("k") == "dot":
        e["when"] = {"from": 2}
        e["who"] = "enemy"
        e["n"] = 3  # 全體
        e["_note"] = (
            "批125: 本文「戰鬥第2回合使敵軍全體進入叛逃」——e.when.from:2;"
            "引擎 e.when 已支援(舊_todo stale)。kindByStat+pierce 維持。"
        )
        new_eff.append(e)
    elif e.get("k") == "mitig":
        # 改為敵方造成謀略↓ = amp who:enemy 負值 dmgType intel
        # 保留兩段: base 0.39 + ifLeader topup 0.06 → 合併為 val/valLeader 更乾淨
        pass  # rebuild below
    else:
        new_eff.append(e)
# 重建壓制段(敵軍造成謀略傷害降低) base+主將 topup
new_eff.insert(0, {
    "k": "amp",
    "who": "enemy",
    "n": 3,
    "val": -0.39,
    "dur": 99,
    "dmgType": "intel",
    "scale": "command",
    "scaleAtPrep": True,
    "_note": (
        "批125: 本文「敵軍造成的謀略傷害降低39%(受統率)」——"
        "舊 mitig who:ally 誤成我軍減傷; 改 amp who:enemy 負值 dmgType:intel。"
        "遞減1/3 未建模(k:decay 是我方增傷衰減形, 語意不同)→揭露待後。"
    ),
})
new_eff.insert(1, {
    "k": "amp",
    "who": "enemy",
    "n": 3,
    "val": -0.06,
    "dur": 99,
    "dmgType": "intel",
    "ifLeader": True,
    "_note": "批125: 主將時再-6%→合計-45%。",
})
t["effects"] = new_eff
t["coef"] = 0
t.pop("_todo", None)
note(t, "叛逃 when.from:2; 壓制改敵方 intel amp-39%+主將-6%")

# ---- 高: 燕人咆哮 — whenLeader R6 + coefWhenLeader ----
t = by["燕人咆哮"]
t["when"] = {"rounds": [2, 4]}
t["whenLeader"] = {"rounds": [6]}
t["coef"] = 1.04
t["coefWhenLeader"] = 0.88
t["n"] = 3
t["kind"] = "phys"
t.pop("_todo", None)
note(t, "whenLeader R6 + coefWhenLeader 0.88(引擎批52 已接線)")

# ---- 高: 火神英風 — 去 prep:1 ----
t = by["火神英風"]
t["prep"] = 0
# 主將機率+10% → rateLeader 0.25 (15%+10%)
t["rateLeader"] = 0.25
t.pop("_todo", None)
note(t, "prep:0(本文無準備); rateLeader:0.25; 灼燒條件率仍待引擎 per-target rate")

# ---- 高: 鎮扼防拒 — 受擊驅敵增益 ----
t = by["鎮扼防拒"]
effs = list(t.get("effects") or [])
if not any(e.get("k") == "dispel" and (e.get("when") or {}).get("on") == "damaged" for e in effs):
    effs.append({
        "k": "dispel",
        "who": "enemy",
        "what": "buffs",
        "n": 1,
        "rate": 0.4,
        "when": {"on": "damaged"},
        "_note": (
            "批125: 本文「受擊時機率移除攻擊者增益」——on:damaged + who:enemy n:1 沿用"
            "ambient tgt=攻擊者(on_hit apply_effects(holder,src,...)); what:buffs。"
            "舊_todo 稱無原語為 stale。"
        ),
    })
t["effects"] = effs
t.pop("_todo", None)
note(t, "補 damaged→dispel buffs 攻擊者 rate0.4")

# ---- 中: 十面埋伏 — 先 debuff 再傷有負面 ----
t = by["十面埋伏"]
t["coef"] = 0
t["kind"] = "intel"
t["n"] = 2
t["effects"] = [
    {
        "k": "healblock",
        "who": "enemy",
        "n": 2,
        "dur": 2,
        "_note": "批125: 本文先對2人禁療+叛逃, 後對有負面謀傷。",
    },
    {
        "k": "dot",
        "who": "enemy",
        "coef": 0.74,
        "dur": 2,
        "n": 2,
        "sameTargets": True,
        "kind": "phys",
        "pierce": True,
        "kindByStat": "maxForceIntel",
        "_note": "叛逃; sameTargets 綁禁療同一批。",
    },
]
t["extraHits"] = [
    {
        "coef": 0.96,
        "kind": "intel",
        "n": 2,
        "ifTargetHas": "dot",
        "_note": (
            "批125: 「隨後對有負面狀態的敵軍謀略96%」——effects 套叛逃後 extraHits "
            "ifTargetHas:dot(近似負面; 剛上的叛逃可命中)。"
        ),
    }
]
note(t, "coef0+先healblock/dot再extraHits ifTargetHas:dot")

# ---- 中: 淵然難測 — 易傷疊3 ----
t = by["淵然難測"]
for e in t.get("effects") or []:
    if e.get("k") == "amp" and e.get("val", 0) > 0:
        e["stackKey"] = True
        e["maxStacks"] = 3
        e["dur"] = 99
        e["_note"] = "批125: 本文可疊加3次——stackKey+maxStacks:3(密計誅逆 precedent)。"
note(t, "amp stackKey maxStacks:3")

# ---- 中: 高櫓連營 — amp 疊2 ----
t = by["高櫓連營"]
for e in t.get("effects") or []:
    if e.get("k") == "amp":
        e["stackKey"] = True
        e["maxStacks"] = 2
        e["_note"] = (e.get("_note") or "") + " | 批125: 可疊加2次 stackKey+maxStacks:2"
note(t, "amp stackKey maxStacks:2")

# ---- 低: 槊血縱橫 — splash 54%/主將60% ----
t = by["槊血縱橫"]
for e in t.get("effects") or []:
    if e.get("k") == "splash":
        e["val"] = 0.54
        e["valLeader"] = 0.6
        e["_note"] = "批125: 非主將54%/主將60%——val+valLeader(引擎 splash 需讀 valLeader, 見 sgz/engine 本批)。"
note(t, "splash val0.54 valLeader0.6")

# ---- 低: 振軍擊營 — rateup 需有負面友軍 ----
t = by["振軍擊營"]
for e in t.get("effects") or []:
    if e.get("k") == "rateup":
        # 友軍有負面: 用 ifTargetHas 陣列常見控制+dot
        e["ifTargetHas"] = ["stun", "silence", "disarm", "chaos", "dot", "weak"]
        e.pop("randomTarget", None)
        e["_note"] = (
            "批125: 本文「有負面狀態的友軍」——ifTargetHas 控制/dot/weak 閘;"
            "nativeOnly 維持自帶 rateup。"
        )
note(t, "rateup ifTargetHas 負面閘")

# ---- 低: 處茲不惑 — 三獨立 DoT ----
t = by["處茲不惑"]
t["coef"] = 0
t["n"] = 2
t["effects"] = [
    {
        "k": "dot",
        "who": "enemy",
        "n": 2,
        "coef": 0.68,
        "dur": 2,
        "kind": "intel",
        "rate": 0.6,
        "name": "灼燒",
        "_note": "批125: 灼燒獨立60%判定 kind:intel",
    },
    {
        "k": "dot",
        "who": "enemy",
        "n": 2,
        "coef": 0.68,
        "dur": 2,
        "kind": "intel",
        "rate": 0.6,
        "name": "中毒",
        "independentTarget": True,
        "_note": "批125: 中毒獨立60%; independentTarget 另選標",
    },
    {
        "k": "dot",
        "who": "enemy",
        "n": 2,
        "coef": 0.68,
        "dur": 2,
        "kind": "phys",
        "rate": 0.6,
        "name": "潰逃",
        "independentTarget": True,
        "_note": "批125: 潰逃獨立60% kind:phys(受武力)",
    },
]
t.pop("_todo", None)
note(t, "三獨立 dot rate0.6 灼燒/中毒/潰逃")

p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("OK updated", p)
for line in log:
    print(" -", line)
