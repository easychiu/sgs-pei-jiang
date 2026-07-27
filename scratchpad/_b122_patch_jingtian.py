# -*- coding: utf-8 -*-
"""批122: 外科修補 docs/data/tactics_parsed.json 經天緯地（不整檔重 dump）"""
from pathlib import Path
import json

p = Path(__file__).resolve().parents[1] / "docs" / "data" / "tactics_parsed.json"
text = p.read_text(encoding="utf-8")

# 實際縮排: effects 元素 3 空格、欄位 4 空格、when 內 5 空格（見 _b122_show_jingtian.py）
old = """   {
    "k": "lifesteal",
    "who": "self",
    "val": 0.1,
    "dur": 2,
    "maxStack": 3,
    "rate": 0.5,
    "when": {
     "on": "activeFired",
     "who": "self"
    },
    "_note": "批82: 自身發動主動/突擊觸發經天時 50% 獲 10% 攻心 2 回合(可疊 3 近似 maxStack)。主將 20% 用 valLeader。",
    "valLeader": 0.2
   }"""

new = """   {
    "k": "lifesteal",
    "who": "ally",
    "n": 2,
    "val": 0.1,
    "dur": 2,
    "maxStack": 3,
    "rate": 0.5,
    "when": {
     "on": "activeFired",
     "who": "self"
    },
    "_note": "批122(user卡面全文): 「若由自身觸發，則額外有50%機率使我軍群體（2人）獲得5%→10%攻心」——who:self→ally + n:2 精確表達群體2人(先前僅self個人); when.on:activeFired who:self 維持「自身觸發」; val/valLeader/dur/maxStack/rate不變。引擎端同步接線e.maxStack真叠層(批122)。批82舊: 自身50%獲10%攻心。主將20%用valLeader。",
    "valLeader": 0.2
   }"""

# 限定在經天緯地區段，避免誤傷其他 lifesteal
marker = '"nameZh": "經天緯地"'
idx = text.find(marker)
if idx < 0:
    raise SystemExit("經天緯地 not found")
# 下一個 nameZh 為區段尾
idx2 = text.find('"nameZh":', idx + len(marker))
segment = text[idx:idx2 if idx2 > 0 else idx + 5000]
if old not in segment:
    raise SystemExit("old effect block not in 经天 segment")
segment2 = segment.replace(old, new, 1)

old_todo = (
    '  "_todo": "攻心應在經天謀傷命中後 ofDamage 回血且與主段 70% 同事件；'
    "現拆成自身 activeFired 50% 授 lifesteal, 屬近似, 與主段同事件的 ofDamage 回血機制未建模, 維持未解決。"
    "原文「使我軍群體（2人）獲得...攻心」的群體2人攻心亦未建模(現僅self個人吃到)。"
    '批84複核: 上述兩處缺口皆非本批範圍, 誠實維持。",\n'
)
if old_todo not in segment2:
    raise SystemExit("todo not in segment")
segment2 = segment2.replace(old_todo, "", 1)

old_note = "| 批82: 經天攻心段用 self activeFired + lifesteal 近似落地。\""
new_note = (
    "| 批82: 經天攻心段用 self activeFired + lifesteal 近似落地。"
    " | 批122: 攻心段修 who:ally n:2(卡面「我軍群體2人」)+maxStack真叠層引擎接線;"
    " 舊_todo「ofDamage同事件回血」判讀推翻——卡面語意是授予攻心buff, 非經天命中瞬間ofDamage。\""
)
if old_note not in segment2:
    raise SystemExit("note marker not in segment")
segment2 = segment2.replace(old_note, new_note, 1)

text2 = text[:idx] + segment2 + text[idx2 if idx2 > 0 else idx + 5000:]
p.write_text(text2, encoding="utf-8")

t = next(x for x in json.loads(text2) if x["nameZh"] == "經天緯地")
assert t["effects"][0]["who"] == "ally" and t["effects"][0]["n"] == 2
assert "_todo" not in t
print("OK", t["effects"][0])
