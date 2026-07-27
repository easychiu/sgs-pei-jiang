# -*- coding: utf-8 -*-
"""批124: 解煩衛 teamMaxSpeed + 威謀靡亢 weak/叛逃 資料修正"""
import json
from pathlib import Path

p = Path(__file__).resolve().parents[1] / "docs" / "data" / "tactics_parsed.json"
data = json.loads(p.read_text(encoding="utf-8"))

for t in data:
    if t.get("nameZh") == "解煩衛":
        t["teamMaxSpeed"] = True
        for e in t["effects"]:
            if e.get("k") == "stat" and e.get("stat") == "speed":
                e["_note"] = (
                    "批124: 全體提速+36 於 prep 套用(teamMaxSpeed charge 的 non-when/non-replacesMain "
                    "效果在 applyPassives prep 掃描時落地), 非等到 charge 發動才提速; dur:99 戰鬥全程。"
                )
        base = t.get("_note") or ""
        t["_note"] = base + (
            " || 批124(皇馬槍定稿): 頂層 teamMaxSpeed:true——「速度最快者普攻時」觸發突擊"
            "(持有者非隊內最快則自身 charge 路徑跳過; 任意友軍普攻成功後若其為 "
            "pickByCriterion(allies,maxSpeed) 則以 holder 為 caster fireChargeOnce)。"
            "replacesMain 互斥轉化保留。提速段 prep 套用。平手速度與 pickByCriterion 一致(位置靠前)。"
        )
    if t.get("nameZh") == "威謀靡亢":
        t["effects"] = [
            {
                "k": "dot",
                "who": "enemy",
                "coef": 1.58,
                "dur": 2,
                "n": 2,
                "ifTargetHas": "weak",
                "kindByStat": "maxForceIntel",
                "pierce": True,
                "_note": (
                    "批124: 叛逃——ifTargetHas:weak(引擎 targetHas 對 amp 總和<=-1 即 weak) "
                    "取代舊 disarm 借用標記; kindByStat:maxForceIntel+pierce:true 對齊本文"
                    "「受武力或智力最高一項影響, 無視防禦」; 排在 amp 虛弱之前, 讀的是施放當下"
                    "既有殘留虛弱(不讀本次剛上的); n:2 群體。與下方 amp 各自 n:2 選標"
                    "(filter-then-pick 於已虛弱池 vs 獨立隨機2人): 本文「若目標已處於虛弱」"
                    "為殘留判定, 叛逃目標⊆當下已虛弱者。"
                ),
            },
            {
                "k": "amp",
                "who": "enemy",
                "val": -1,
                "dur": 2,
                "n": 2,
                "_note": (
                    "批124: 虛弱 amp val:-1(引擎 weak=amp<=-1); 刪除原 disarm 借用標記"
                    "(禁普攻副作用過強, 多禁普攻非本文); n:2 敵軍群體2人; 排在叛逃 dot 之後, "
                    "使上方 ifTargetHas:weak 只見舊殘留。"
                ),
            },
        ]
        t["_note"] = (
            "批124(皇馬槍定稿): 虛弱=amp-1(非 disarm); 叛逃 ifTargetHas:weak + "
            "kindByStat:maxForceIntel + pierce:true; 刪 disarm; 效果順序 dot→amp 保證"
            "「已處於」不讀本次剛上的; rate0.4 prep1 n2 維持。"
            " | 批19/81 舊 disarm 標記與三效不同目標問題已由本批收斂。"
        )

p.write_text(json.dumps(data, ensure_ascii=False, indent=1) + "\n", encoding="utf-8")
print("OK: updated", p)
