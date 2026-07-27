# -*- coding: utf-8 -*-
"""批123: 外科修補經天緯地資料 — dmgType:intel + 本文對齊 _note"""
from pathlib import Path
import json

p = Path(__file__).resolve().parents[1] / "docs" / "data" / "tactics_parsed.json"
text = p.read_text(encoding="utf-8")
marker = '"nameZh": "經天緯地"'
idx = text.find(marker)
if idx < 0:
    raise SystemExit("經天緯地 not found")
idx2 = text.find('"nameZh":', idx + len(marker))
segment = text[idx:idx2 if idx2 > 0 else idx + 6000]

# 在 lifesteal 段加 dmgType: "intel"（若尚未有）
old_ls = '''    "k": "lifesteal",
    "who": "ally",
    "n": 2,
    "val": 0.1,
    "dur": 2,
    "maxStack": 3,
    "rate": 0.5,
    "when": {
     "on": "activeFired",
     "who": "self"
    },'''

new_ls = '''    "k": "lifesteal",
    "who": "ally",
    "n": 2,
    "val": 0.1,
    "dur": 2,
    "maxStack": 3,
    "rate": 0.5,
    "dmgType": "intel",
    "when": {
     "on": "activeFired",
     "who": "self"
    },'''

if "dmgType" in segment and '"k": "lifesteal"' in segment:
    # check if already has dmgType near lifesteal
    li = segment.find('"k": "lifesteal"')
    chunk = segment[li:li + 400]
    if '"dmgType"' in chunk:
        print("dmgType already present")
    else:
        if old_ls not in segment:
            raise SystemExit("old lifesteal block not found:\n" + repr(segment[li:li+350]))
        segment = segment.replace(old_ls, new_ls, 1)
        print("added dmgType:intel")
else:
    if old_ls not in segment:
        li = segment.find('"k": "lifesteal"')
        raise SystemExit("old lifesteal block not found:\n" + repr(segment[li:li+350]))
    segment = segment.replace(old_ls, new_ls, 1)
    print("added dmgType:intel")

# append authority note
old_tail = "非經天命中瞬間ofDamage。\""
new_tail = (
    "非經天命中瞬間ofDamage。"
    " | 批123(user全文2026-07-27): ①我軍每次主動/突擊→獨立70%(受智)謀傷100%; "
    "引擎 activeFired who:ally/enemy 改每事件可proc(舊hitFlags整窗格1次低估)。"
    "②「若該次效果由自身觸發」→攻心 e.when.who:self 僅 firer===holder 才套; "
    "③攻心「造成謀略傷害時」→dmgType:intel; ④可疊3/主將20%維持批122。\""
)
if old_tail not in segment:
    # try alternate ending
    if "批122: 攻心段修" in segment:
        i = segment.rfind("批122:")
        # find closing quote of _note
        j = segment.find('",', i)
        if j < 0:
            raise SystemExit("cannot find note end")
        # insert before closing
        insert = (
            " | 批123(user全文2026-07-27): ①每次主動/突擊獨立70%謀傷(perEvent); "
            "②自身觸發才攻心; ③dmgType:intel; ④叠3/主將20%維持。"
        )
        segment = segment[:j] + insert + segment[j:]
        print("appended note (alt)")
    else:
        raise SystemExit("note tail not found")
else:
    segment = segment.replace(old_tail, new_tail, 1)
    print("appended note")

text2 = text[:idx] + segment + text[idx2 if idx2 > 0 else idx + 6000:]
p.write_text(text2, encoding="utf-8")
t = next(x for x in json.loads(text2) if x["nameZh"] == "經天緯地")
e = t["effects"][0]
assert e.get("dmgType") == "intel", e
assert e.get("who") == "ally" and e.get("n") == 2
print("OK", {k: e[k] for k in e if not str(k).startswith("_")})
