# -*- coding: utf-8 -*-
"""
lint_tactics.py — 機械式一致性 linter(批20 核心工具, 長期保留)

讀 docs/data/tactics_parsed.json(引擎實際吃的資料) + 對應原文(tactics_overrides.json 優先,
否則 data/tactics.json 的 effectText/effectTarget), 逐戰法跑 9 條確定性規則(R1-R9), 找出
「原文有明確語意但 parsed 資料未正確反映、且未揭露」的違規, 輸出清單(名稱/規則/證據)。

設計原則(低誤報優先於高召回):
- 每條規則只咬"確定性"的錯位(能從原文正則抽出的明確語意 vs parsed 欄位不符), 不對模糊/
  概數措辭('約''左右''其中一種'語意不明) 做判斷。
- 任何有 _est/_todo/_note/_approx 揭露(戰法頂層或效果層級) 且揭露文字涵蓋該規則問題的,
  一律豁免(視為"已知且已誠實標註", 非本 linter 要追殺的對象)。
- type=="none" 的戰法(內政/幽靈條目, 不參與戰鬥) 全規則跳過。

用法:
    python lint_tactics.py --summary     # 人看的摘要(各規則違規數 + 前幾筆範例)
    python lint_tactics.py --json out.json   # 完整違規清單(供程式處理), 同時可加 --summary 印摘要
    python lint_tactics.py                # 預設等同 --summary

輸出 violation dict: {"name", "rule", "message", "evidence"}
"""
import argparse
import json
import os
import re
import subprocess
import sys

ROOT = os.path.dirname(os.path.abspath(__file__))
RAW_PATH = os.path.join(ROOT, "data", "tactics.json")
PARSED_PATH = os.path.join(ROOT, "docs", "data", "tactics_parsed.json")
OVERRIDES_PATH = os.path.join(ROOT, "docs", "data", "tactics_overrides.json")
GENERALS_PATH = os.path.join(ROOT, "docs", "data", "generals.json")  # R42專用: 雙引擎實際吃的武將資料(對稱sgz.py DATA路徑)

STAT_KW = ("武力", "智力", "統率", "統帥", "速度", "魅力")
CTRL_EFFECT_KINDS = {"stun", "silence", "disarm", "chaos", "ambush", "taunt"}
DAMAGE_HEAL_KINDS = {"amp", "mitig", "heal", "stat"}  # scale 可意義套用的效果種類(R1)

DMG_RANGE = re.compile(r"傷害率\s*(\d+(?:\.\d+)?)\s*%?\s*(?:→|~|-)\s*(\d+(?:\.\d+)?)\s*%?")
DMG_SINGLE = re.compile(r"傷害率\s*(\d+(?:\.\d+)?)\s*%")
HEAL_RANGE = re.compile(r"治療率\s*(\d+(?:\.\d+)?)\s*%?\s*(?:→|~|-)\s*(\d+(?:\.\d+)?)\s*%?")
DUR_RE = re.compile(r"持續\s*(\d+(?:\.\d+)?)\s*(?:[-~]\s*(\d+(?:\.\d+)?)\s*)?回合")
PROB_RE = re.compile(r"(\d+(?:\.\d+)?)\s*%\s*(?:→|~|-)?\s*(\d+(?:\.\d+)?)?\s*%?\s*(?:的)?\s*(?:機率|概率|幾率)")
RATE_NOT_TRIGGER = ("規避", "會心", "奇謀")

SINGLE_TARGET_RE = re.compile(r"單體(?:（\s*1\s*人\s*）)?")
GROUP_TARGET_RE = re.compile(r"群體\s*(?:（\s*(\d+)\s*人\s*）)?")
# 批F: 原本要求「人」後緊接右括號(\s*[)）]), 漏掉「（2-3 人，治療率...）」這種「人」與右括號
# 之間還夾了逗號+其他子句內容的常見寫法(仁德載世/金城湯池等「N-M 人」句型全庫核對18筆中
# 唯一的漏網案例, 因「人」前多一個空格+後面接逗號子句)。改用「同一括號內, 人後面允許非右括號
# 字元(不含右括號本身, 避免跨括號誤配到下一組全然無關的括號內容)直到右括號出現為止」, 仍要求
# 右括號存在(避免括號未閉合的異常文字誤配), 只是不再要求「人」與右括號之間淨空。
GROUP_RANGE_RE = re.compile(r"[（(]\s*(\d+)\s*[~～-]\s*(\d+)\s*人[^（）()]*[)）]")
ALL_TARGET_RE = re.compile(r"全體")

# 「擇一」需排除「選擇一名/選擇一個」(單純挑選單一目標的措辭, 非多效果分支擇一);
# 「之一」需排除「之一部」等非本義用法。經全庫核對(scratchpad choice_kw 排查), 「選擇一」
# 開頭的 4 筆(結盟/虎痴/鐵騎驅馳/閉月)皆是選目標措辭, 不是效果擇一分支, 故用負向前瞻
# 排除「選」字開頭的「擇一」。
CHOICE_KW_RE = re.compile(r"其中一種|三選一|二選一|之一(?!部)|(?<!選)擇一|狀態的一種|狀態中的一種")
DUR_ROUND_RE = re.compile(r"持續\s*(\d+)\s*回合")


def load_json(path, default=None):
    if not os.path.exists(path):
        return default
    with open(path, encoding="utf-8") as f:
        return json.load(f)


def load_raw_texts():
    """回傳 {name: {"effectText":.., "effectTarget":.., "kind":.., "activationRate":..}},
    overrides 的 effectText/type 已套用(與 reparse_effects.py 的 apply_overrides_to_raw 同邏輯,
    確保 linter 核對的原文與 reparse 產生 parsed 檔時所用的原文一致, 避免對著舊原文誤判)。"""
    raw_list = load_json(RAW_PATH, [])
    raw_by_name = {t["nameZh"]: dict(t) for t in raw_list}
    overrides = (load_json(OVERRIDES_PATH, {}) or {}).get("overrides", {})
    invalid_names = set()
    for name, ov in overrides.items():
        if ov.get("invalid"):
            invalid_names.add(name)
            continue
        r = raw_by_name.get(name)
        if not r:
            continue
        if "effectText" in ov:
            r["effectText"] = ov["effectText"]
        if "type" in ov:
            r["_override_type"] = ov["type"]
    return raw_by_name, invalid_names


DISCLOSURE_KEYS = ("_est", "_todo", "_note", "_note2", "_note_self", "_approx", "_real", "_conf")


def has_disclosure(p, extra_effects=()):
    """戰法頂層或指定效果是否已有揭露性標記。_src 只是來源URL不算揭露; _real/_conf 是整批重解
    年代("battle_parity"式)遺留的「附上真實效果全文+信心度」揭露慣例, 同樣視為已知且已誠實標註。"""
    for k in DISCLOSURE_KEYS:
        if p.get(k):
            return True
    for e in extra_effects:
        for k in DISCLOSURE_KEYS:
            if e.get(k):
                return True
    return False


VERSION_BLOCK_SEP = re.compile(r"\s*/\s*")


def split_version_blocks(txt):
    """部分戰法(如 火燒連營/累世立名/守而必固)的原始 effectText 是多個歷史版本(不同更新日期)
    的公告文字直接用 ' / ' 串接在同一個字串裡, 不同版本各自的「持續N回合」互不相干(對應
    不同版本的不同數值), 逐句規則若跨版本抓「全文第一個匹配」會誤把 A 版本的持續回合套到
    B 版本才有的效果上(v1 火燒連營/累世立名假陽性即因此產生)。用 ' / ' 切開版本區塊, 規則
    只在「同一區塊」內核對, 就不會跨版本誤配。無 ' / ' 分隔的文字回傳整段(仍视为單一區塊)。"""
    blocks = [b for b in VERSION_BLOCK_SEP.split(txt) if b.strip()]
    return blocks if blocks else [txt]


def split_clauses(txt):
    """依常見句界(。；;) 切子句, 供逐子句核對「受X影響」等局部語意, 避免跨子句誤綁。
    先按版本區塊切開(見 split_version_blocks), 只在各自區塊內再切句, 避免跨版本混抓。"""
    clauses = []
    for block in split_version_blocks(txt):
        clauses.extend(c for c in re.split(r"[。；;]", block) if c)
    return clauses


# ---------------------------------------------------------------------------
# R1: scale 缺失 —— 子句含「受X影響」但對應效果無 scale 且無揭露
#
# 「受X影響」的作用範圍常只是同一逗號分隔子句裡的「一個括號內數值」(如 嬰城自守
# 「治療率46%→92%,受智力影響」+「治療率31%→62%」兩個治療率同句但只有第一個有受X影響),
# 用「。；;」切出的粗粒度子句無法區分, 改用「緊鄰括號」窗口: 找「受X影響」往前最近的
# 一組「(數字%[→數字%])」, 只要求「數值最接近該括號數字」的效果需要 scale, 不要求同子句
# 所有同類效果都要 scale(避免嬰城自守類假陽性)。
# ---------------------------------------------------------------------------
NEAR_PCT_RE = re.compile(r"(\d+(?:\.\d+)?)\s*%?\s*(?:→|~|-)?\s*(\d+(?:\.\d+)?)?\s*%")
SCALE_INFLUENCE_RE = re.compile(r"受(武力|智力|統率|統帥|速度|魅力)(?:或(武力|智力|統率|統帥|速度|魅力))?(?:[或和及]\S{0,4})*影響")
# 批28 A2: R1 原用 has_disclosure(p, matched)(任一揭露欄位即豁免, 不論主題), 改主題綁定
# ——揭露文字須提到「scale/影響」相關關鍵字才算數(全庫核對: 現存scale相關揭露文字皆含
# "scale"字面或「受X影響」措辭, 見批28 A2稽核樣本), 避免同一效果因無關議題(如R19的
# dmgType/R21的點數修正)留下的舊_note連帶豁免掉真正的scale缺失。
R1_SCALE_TOPIC_KW = ("scale", "影響")


def _nearest_pct_before(clause, pos):
    """clause[:pos] 裡最後一個百分比數值(取範圍上限), 回傳 0~1 之間的浮點數或 None。"""
    best = None
    for m in NEAR_PCT_RE.finditer(clause[:pos]):
        best = m
    if best is None:
        return None
    v = float(best.group(2)) if best.group(2) else float(best.group(1))
    return round(v / 100, 4)


def check_r1(p, txt):
    violations = []
    effects = p.get("effects", [])
    if not effects:
        return violations
    for clause in split_clauses(txt):
        for sm in SCALE_INFLUENCE_RE.finditer(clause):
            hit_attrs = [g for g in sm.groups() if g]
            expect_val = _nearest_pct_before(clause, sm.start())
            # 批37 A: local 原本取「clause開頭到本次匹配」的全段(可能跨多個逗號分隔的獨立
            # 子片語, 見功不唐捐假陽性: "...傷害提升15%→30%,並獲得...,自身施加的負面狀態
            # 有35%→70%機率(受智力影響)不可被驅散"整句只用逗號分隔, 舊local會把句首"提升"
            # 誤判為"受智力影響"的動詞根據, 但"受智力影響"實際修飾的是後面的"機率"(抗驅散
            # 觸發率, 與amp/stat無關))。改為只取「本次匹配」往前最近一個逗號(，,)分隔的
            # 局部片語, 比照_nearest_pct_before"就近"精神, 避免跨越同句更早、不相干的動詞。
            # 批84: 補頓號(、)同列為局部窗口邊界——閉月「註：發動率由40%→60%提升至40%→75%、
            # 並使分擔傷害受智力影響」這則版本註記用頓號分隔兩個獨立的歷史變更(發動率調整/
            # 分擔傷害調整), 舊只認全形逗號會讓「提升」跨過頓號誤綁到「受智力影響」(本應只
            # 修飾「分擔傷害」=redirect.share, 該效果已有scale:"intel"; 「提升」其實描述的是
            # 前一句的發動率, 與此處amp虛弱效果無關), 與功不唐捐同一類「local跨越不相干動詞」
            # 假陽性, 頓號在中文書寫慣例上與逗號同屬子句內列舉/並列邊界, 一併列入邊界字元。
            local_start = max(clause.rfind("，", 0, sm.start()), clause.rfind(",", 0, sm.start()),
                               clause.rfind("、", 0, sm.start())) + 1
            local = clause[local_start:sm.start()]
            candidate_kinds = []
            if "治療" in local:
                candidate_kinds.append("heal")
            if "降低" in local or "減少" in local:
                candidate_kinds.append("mitig")
            if "提升" in local or "提高" in local or "增加" in local:
                candidate_kinds.extend(["amp", "stat"])
            if not candidate_kinds:
                continue
            # 傷害率子句(含「傷害率」但無治療/加值動詞於局部窗口內) 已由 kind 天然建模, 跳過
            if "傷害率" in local and "治療" not in local:
                continue
            matched = [e for e in effects if e.get("k") in candidate_kinds]
            if not matched:
                continue
            if expect_val is not None:
                # 依數值就近比對(coef 或 val, 誤差 5% 內視為同一子句所指效果), 縮小到單一效果,
                # 避免同句多個同類效果(如兩個heal)被無差別要求全部加scale。
                def _val_of(e):
                    return e.get("coef") if e.get("coef") is not None else e.get("val")
                scored = [(abs((_val_of(e) or 0) - expect_val), e) for e in matched if _val_of(e) is not None]
                if scored:
                    scored.sort(key=lambda x: x[0])
                    best_diff, best_e = scored[0]
                    if best_diff <= 0.06:
                        matched = [best_e]
            if any(e.get("scale") for e in matched):
                continue
            # 批37 A: matched 若已就近窄化到單一效果, 傳入該效果做效果級優先判斷(避免兄弟
            # 效果的無關_note連帶豁免); 窄化不到單一效果時維持戰法級掃描(舊行為, 避免因
            # 「多個候選都可能是那句話所指」而誤判成假陰性)。
            scope_effect = matched[0] if len(matched) == 1 else None
            if _topic_disclosed(p, R1_SCALE_TOPIC_KW, effect=scope_effect):
                continue
            violations.append({
                "name": p["nameZh"], "rule": "R1",
                "message": f"原文子句含「受{('/'.join(hit_attrs))}影響」但對應效果({'/'.join(sorted({e.get('k') for e in matched}))})無 scale 且無揭露",
                "evidence": clause.strip(),
            })
    return violations


# ---------------------------------------------------------------------------
# R2: 目標數錯位 —— coef>0 時, 原文目標描述(單體/群體N人/全體) 與 n/nMax 不符
# ---------------------------------------------------------------------------
def check_r2(p, txt):
    violations = []
    coef = p.get("coef") or 0
    if coef <= 0:
        return violations
    # hitsRepeat: n/nMax 語意被引擎重新定義為「同一(隨機)目標的重複命中次數」(如「隨機釋放
    # 2→4次」), 不是同時中招的目標人數, 與 R2 假設的「n=同時命中人數」完全不同語意, 跳過
    # (見 sgz.py apply_effects 主coef段 hitsRepeat 分支)。lockTarget 同理(單體鎖定, n本就是1)。
    if p.get("hitsRepeat"):
        return violations
    n = p.get("n")
    nmax = p.get("nMax")
    # 多版本區塊(' / ' 分隔的歷史更新公告)只在「含傷害率匹配」的那個區塊內找目標描述,
    # 避免跨版本誤配(見 split_version_blocks 說明)。取第一個含傷害率匹配的區塊。
    block = None
    dm = None
    for b in split_version_blocks(txt):
        m = DMG_RANGE.search(b) or DMG_SINGLE.search(b)
        if m:
            block, dm = b, m
            break
    if dm is None:
        return violations
    # 窗口: 只在「逗號/句界」切出的最近一個子片段裡找目標描述(比 R1 更緊, 因為目標描述
    # 通常緊貼在傷害率之前, 如「對敵軍單體造成...傷害率」), 避免抓到更早一個描述其他效果
    # (如「我軍群體(2人)」增益受眾)的人數片語(偃旗息鼓類假陽性)。
    starts = [block.rfind(ch, 0, dm.start()) for ch in "。；;，,"]
    window_start = max(starts) + 1
    # 批B(R2窗口溢出bug修復): 向前延伸(+40字, 涵蓋「傷害率X%）每次目標獨立選擇...」這類
    # 傷害率之後仍屬同一子句的尾隨修飾語)須以「下一個句界(。；;)」為硬上限, 不能無條件延伸
    # 滿40字——若命中的傷害率離句尾(；/。)很近(如暗箭難防「...傷害率260%）；並有60%概率
    # ...捕獲敵軍單體武將...」, 傷害率260%後僅8字就遇到句界；), +40字會直接跨越句界溢入
    # 下一個無關子句(「捕獲敵軍單體武將」), 導致window_end用該不相干子句裡的「敵軍單體」
    # 誤判目標數(見批B任務背景實測案例)。改用「+40字」與「下一個硬句界位置」取更近者
    # (min), 逗號(，,)不算硬句界(維持既有「傷害率後接，可能仍是同子句尾隨修飾」的行為
    # 不變, 只防止跨越；/。這種真正的子句邊界)。
    hard_ends = [block.find(ch, dm.start()) for ch in "。；;"]
    hard_ends = [e for e in hard_ends if e != -1]
    window_end = min(dm.start() + 40, min(hard_ends) if hard_ends else len(block))
    window = block[window_start:window_end]
    # 目標描述須是「敵軍」的目標(非「我軍」受眾描述的群體/單體), 用最近的「敵」字錨定範圍起點。
    enemy_pos = window.rfind("敵")
    if enemy_pos == -1:
        return violations
    window = window[enemy_pos:]

    expect_n, expect_nmax, desc = None, None, None
    grp_range = GROUP_RANGE_RE.search(window)
    grp = GROUP_TARGET_RE.search(window)
    if grp_range:
        expect_n, expect_nmax = int(grp_range.group(1)), int(grp_range.group(2))
        desc = f"({expect_n}~{expect_nmax}人)"
    elif grp and grp.group(1):
        expect_n = int(grp.group(1))
        desc = f"群體({expect_n}人)"
    elif SINGLE_TARGET_RE.search(window):
        expect_n = 1
        desc = "單體"
    elif ALL_TARGET_RE.search(window):
        desc = "全體"

    if desc is None:
        return violations

    # 批28 A2: 原用 has_disclosure(p)(任一頂層揭露欄位即豁免, 不論主題), 改主題綁定
    # ——沿用 R13 的目標數主題關鍵字(單體/目標/群體/全體/e.n等), 避免無關議題的舊_note
    # (如R14/R19/R21等其他規則的揭露)連帶豁免掉R2真正的目標數錯位。
    if desc == "全體":
        if n is not None and n < 3:
            if not _topic_disclosed(p, R13_TARGET_TOPIC_KW):
                violations.append({
                    "name": p["nameZh"], "rule": "R2",
                    "message": f"原文傷害段描述「全體」(應n>=3) 但 n={n}",
                    "evidence": window.strip(),
                })
        return violations

    if expect_n is not None and n != expect_n:
        if not _topic_disclosed(p, R13_TARGET_TOPIC_KW):
            violations.append({
                "name": p["nameZh"], "rule": "R2",
                "message": f"原文傷害段描述「{desc}」(應n={expect_n}) 但 parsed n={n}",
                "evidence": window.strip(),
            })
    if expect_nmax is not None and nmax != expect_nmax:
        if not _topic_disclosed(p, R13_TARGET_TOPIC_KW):
            violations.append({
                "name": p["nameZh"], "rule": "R2",
                "message": f"原文傷害段描述「{desc}」(應nMax={expect_nmax}) 但 parsed nMax={nmax}",
                "evidence": window.strip(),
            })
    return violations


# ---------------------------------------------------------------------------
# R3: 機率未建 —— 「X%機率」修飾主效果但 rate==1 且無 when.on 且無 _approx
# ---------------------------------------------------------------------------
EFFECT_KINDS_WITH_PROB = {"counter", "dodge"}                # 效果自帶 prob 欄位, 機率語意在效果層級已建模
# 批28 A2: R3 原用 has_disclosure(p)(任一頂層揭露欄位即豁免, 不論主題), 改主題綁定——
# 揭露文字須提到機率/rate/折算相關關鍵字才算數, 避免無關議題的舊_note連帶豁免掉真正的
# 「機率未建」缺口。
R3_RATE_TOPIC_KW = ("rate", "機率", "概率", "幾率", "prob", "折算", "-ev", "EV", "穩態")


def check_r3(p, txt):
    violations = []
    rate = p.get("rate")
    if rate is None or abs(rate - 1) > 1e-9:
        return violations
    if (p.get("when") or {}).get("on"):
        return violations
    if p.get("type") not in ("active", "command", "passive", "charge"):
        return violations
    dm = DMG_RANGE.search(txt) or DMG_SINGLE.search(txt)
    if not dm:
        return violations
    starts = [txt.rfind(ch, 0, dm.start()) for ch in "。；;/"]
    window = txt[max(starts) + 1:dm.start()]
    found = None
    for m in PROB_RE.finditer(window):
        after = window[m.end():m.end() + 2]
        if after.startswith(RATE_NOT_TRIGGER):
            continue
        if window.count("（", 0, m.start()) > window.count("）", 0, m.start()):
            continue
        if re.search(r"第\s*\d+\s*回合", window[m.end():]):
            continue
        found = m
    if found is None:
        return violations
    v = float(found.group(2)) if found.group(2) else float(found.group(1))
    if v >= 99.5:                                       # ~100% 機率描述, 不算「未建」
        return violations
    # 機率語意若已在「效果層級」的 prob 欄位建模(如 counter/dodge 自帶 prob, 與戰法整體
    # rate=1 是兩個不同的擲骰層), 就不算「未建」——只在效果層完全沒有對應 prob 時才算違規。
    prob01 = round(v / 100, 4)
    local_kind = None
    if "反擊" in window:
        local_kind = "counter"
    elif "規避" in window:
        local_kind = "dodge"
    if local_kind in EFFECT_KINDS_WITH_PROB:
        for e in p.get("effects", []):
            if e.get("k") == local_kind and e.get("prob") is not None \
                    and abs(e["prob"] - prob01) <= 0.06:
                return violations
    if _topic_disclosed(p, R3_RATE_TOPIC_KW):
        return violations
    violations.append({
        "name": p["nameZh"], "rule": "R3",
        "message": f"原文子句含「{found.group(0)}」修飾主效果, 但 rate=1(=必定觸發)且無揭露",
        "evidence": window.strip(),
    })
    return violations


# ---------------------------------------------------------------------------
# R4: 持續錯位 —— 「持續N回合」與效果 dur 不符(dur>=90 常駐慣例豁免)
# ---------------------------------------------------------------------------
KIND_KW = (
    ("治療", ("heal",)),
    ("震懾", ("stun",)),
    ("嘲諷", ("taunt",)),
    ("混亂", ("chaos",)),
    ("降低", ("mitig", "stat")), ("減傷", ("mitig",)), ("減少", ("mitig", "stat")),
    ("提升", ("amp", "stat")), ("提高", ("amp", "stat")), ("增加", ("amp", "stat")),
    # 批28 A2: 補 dot(持續傷害類狀態)關鍵字——原本完全缺席, 導致「陷入水攻/沙暴/灼燒/中毒
    # 狀態,持續N回合」這類子句的「持續N回合」找不到dot對應關鍵字, 回退比對到句子更早處的
    # 「降低/提升」等無關關鍵字, 誤把dot自己的持續回合拿去核對其他效果的dur(飛沙走石/水淹
    # 七軍等假陽性案例, 見批28 A2稽核記錄)。用「陷入」(常見引導詞)+常見dot狀態名。
    ("陷入", ("dot",)), ("水攻", ("dot",)), ("沙暴", ("dot",)), ("灼燒", ("dot",)), ("中毒", ("dot",)),
    ("潰逃", ("dot",)),
    ("計窮", ("silence",)), ("繳械", ("disarm",)),  # 批28 A2: 補silence/disarm關鍵字(原本缺席同dot類問題)
    ("必中", ("surehit",)), ("抵禦", ("block",)), ("警戒", ("block",)),
)
# 批28 A2: R4 原用 has_disclosure(p, [e])(該效果任一揭露欄位即豁免, 不論主題), 改主題綁定
# ——揭露文字須提到持續回合/dur相關關鍵字才算數, 避免同一效果因無關議題(如R19 dmgType
# 補丁)的_note連帶豁免掉真正的持續回合錯位。
R4_DUR_TOPIC_KW = ("dur", "回合", "持續", "常駐")


def _candidate_kinds_near(clause, pos):
    """在「持續N回合」匹配位置(pos)之前, 找最近的一個動作關鍵詞(見 KIND_KW), 決定它在描述
    哪一種效果; 只取最近的一個(同一子句可能先後描述多個效果, 各自接自己的「持續N回合」,
    如火燒連營同句先講灼燒dot持續3回合、後講震懾持續1回合)。"""
    best_kw, best_pos = None, -1
    for kw, kinds in KIND_KW:
        idx = clause.rfind(kw, 0, pos)
        if idx > best_pos:
            best_pos, best_kw = idx, kinds
    return best_kw


def check_r4(p, txt):
    violations = []
    effects = p.get("effects", [])
    if not effects:
        return violations
    seen = set()                                          # (效果id, expect_dur) 去重, 避免同一效果被多個「持續N回合」重複判定
    for clause in split_clauses(txt):
        for dm in DUR_ROUND_RE.finditer(clause):
            expect_dur = int(dm.group(1))
            candidate_kinds = _candidate_kinds_near(clause, dm.start())
            if not candidate_kinds:
                continue
            matched = [e for e in effects if e.get("k") in candidate_kinds]
            if not matched:
                continue
            for e in matched:
                cur = e.get("dur")
                if cur is None:
                    continue
                if cur >= 90:                                # 常駐慣例(全程生效)與「戰鬥中」對應者豁免
                    continue
                if abs(cur - expect_dur) <= 1e-9:
                    continue
                dedup_key = (id(e), expect_dur)
                if dedup_key in seen:
                    continue
                seen.add(dedup_key)
                # 批37 A: 傳入 effect=e 做效果級優先判斷(該效果自身 dur/持續 相關_note才算數,
                # 不再被其他兄弟效果的無關_note連帶豁免)。
                if _topic_disclosed(p, R4_DUR_TOPIC_KW, effect=e):
                    continue
                violations.append({
                    "name": p["nameZh"], "rule": "R4",
                    "message": f"原文「持續{expect_dur}回合」但效果{e.get('k')}.dur={cur}",
                    "evidence": clause.strip(),
                })
    return violations


# ---------------------------------------------------------------------------
# R5: 空效果 —— coef==0 且 effects 空 且無 extraHits/choices/proc 且原文有明確數值 且無揭露
# ---------------------------------------------------------------------------
NUM_HINT_RE = re.compile(r"(?:傷害率|治療率|提升|提高|降低|增加|機率|概率|幾率)\s*\d")
# 批28 A2: R5 原用 has_disclosure(p)(任一頂層揭露欄位即豁免, 不論主題), 改主題綁定——
# 揭露文字須提到「為何空/無原語/未落地」相關關鍵字才算數(全庫核對現存真正on-topic的
# 揭露文字皆會提到下列詞之一, 見批28 A2稽核樣本 奉令平虜/結盟/枯木逢春/鳩毒), 避免無關
# 議題的舊_note連帶豁免掉真正的「完全無效果落地」缺口。
R5_EMPTY_TOPIC_KW = ("無對應原語", "無此原語", "無法表達", "未落地", "不參與戰鬥", "type:none",
                     "保留_todo", "同一戰法", "誤標", "無效果")


def check_r5(p, txt):
    if (p.get("coef") or 0) != 0:
        return []
    if p.get("effects"):
        return []
    if p.get("extraHits") or p.get("choices") or p.get("everyN") or p.get("proc"):
        return []
    if not NUM_HINT_RE.search(txt):
        return []
    if _topic_disclosed(p, R5_EMPTY_TOPIC_KW):
        return []
    return [{
        "name": p["nameZh"], "rule": "R5",
        "message": "coef=0 且 effects/extraHits/choices 皆空, 但原文有明確數值描述, 且無揭露(無效果落地)",
        "evidence": txt[:80].strip(),
    }]


# ---------------------------------------------------------------------------
# R6: 雙重計算 —— coef>0 且 effects 含 counter(反應同源) 或 settle(同一傷害段)
# ---------------------------------------------------------------------------
# 批28 A2: 原用 has_disclosure(p, [e])(該效果任一揭露欄位即豁免, 不論主題), 改主題綁定
# ——揭露文字須提到重複計算/counter/settle相關關鍵字才算數。
R6_DOUBLE_COUNT_TOPIC_KW = ("重複計算", "雙重", "counter", "settle", "同一次傷害", "已人工確認")


def check_r6(p, txt):
    violations = []
    coef = p.get("coef") or 0
    if coef <= 0:
        return violations
    effects = p.get("effects", [])
    for e in effects:
        if e.get("k") in ("counter", "settle"):
            # 批37 A: 傳入 effect=e 做效果級優先判斷。
            if _topic_disclosed(p, R6_DOUBLE_COUNT_TOPIC_KW, effect=e):
                continue
            violations.append({
                "name": p["nameZh"], "rule": "R6",
                "message": f"頂層 coef={coef} 且 effects 含 {e.get('k')}(可能與主傷害段重複計算同一次傷害), 需人工確認",
                "evidence": txt[:80].strip(),
            })
    return violations


# ---------------------------------------------------------------------------
# R7: stack 方向 —— stack 效果 who=="enemy"(引擎只放大自身輸出, 方向必錯)
# ---------------------------------------------------------------------------
def check_r7(p, txt):
    violations = []
    for e in p.get("effects", []):
        if e.get("k") == "stack" and e.get("who") == "enemy":
            violations.append({
                "name": p["nameZh"], "rule": "R7",
                "message": "stack 效果 who=enemy: stack 語意是施放者自身逐回合疊層增傷, 套在敵方身上方向錯誤",
                "evidence": json.dumps(e, ensure_ascii=False),
            })
    return violations


# ---------------------------------------------------------------------------
# R8: 擇一缺失 —— 原文「其中一種/三選一/隨機獲得...之一」但無 choices 且無揭露
# ---------------------------------------------------------------------------
# 批28 A2: 原用 has_disclosure(p)(任一頂層揭露欄位即豁免, 不論主題), 改主題綁定——揭露
# 文字須提到擇一/choices相關關鍵字才算數。
R8_CHOICE_TOPIC_KW = ("choices", "擇一", "三選一", "二選一", "分支", "其中一種")


def check_r8(p, txt):
    if not CHOICE_KW_RE.search(txt):
        return []
    if p.get("choices"):
        return []
    if _topic_disclosed(p, R8_CHOICE_TOPIC_KW):
        return []
    return [{
        "name": p["nameZh"], "rule": "R8",
        "message": "原文含擇一措辭(其中一種/三選一/擇一等)但無 choices 且無揭露",
        "evidence": txt[:100].strip(),
    }]


# ---------------------------------------------------------------------------
# R9: 幽靈欄位 —— 效果帶引擎不讀的欄位, 或 rate/when 用在引擎不支援的路徑
# ---------------------------------------------------------------------------
# 引擎(sgz.py apply_effects)實際會讀的效果層級欄位(依 k 分類), 供比對是否有"寫了但引擎不讀"的欄位。
# 批23: n/nMax(A1, 非CTRL效果的效果級目標數) 與 rate(A4, 效果級機率折算一致性) 是跨所有k
# 種類通用的欄位(見 apply_effects 的 has_en/hasEN 與 e.rate 通用閘門判斷, 非per-kind限定),
# 故加進全域 KNOWN_EFFECT_FIELDS, 不需要為每個 k 逐一在 PER_KIND_FIELDS 補列。
KNOWN_EFFECT_FIELDS = {
    "k", "who", "dur", "durMax", "scale", "when", "targetSel", "ifTargetHas",
    "excludeSelf",  # 批106: targetSel選標pool額外排除caster本人(跨所有k種類通用, 與targetSel
    # 同層級的修飾旗標), 濟貧好施「移交給友軍」首次落地——不排除的話caster剛好是隊上兵力最低
    # 者時會選中自己, 使「自身-40%」與「受贈+40%」同一次施放內互相抵銷, 見engine.js/sgz.py
    # applyEffects()/apply_effects()對e.excludeSelf的targetSel pool過濾判斷。
    "undispellable", "_est", "_todo", "_note", "_note2", "_note3", "_note4", "_approx", "_src",
    # 批158: _note4 —— 對稱既有_note/_note2/_note3的「累加式歷史記錄」慣例(每次重大修正新增
    # 一層note而非覆寫舊note, 保留完整審核軌跡), 威武並昭ignoreMitig效果首次疊到第4層
    # (批9/30/35/157/158歷次修正各自留一層), 純文件性全域欄位, 不影響任何引擎消費邏輯。
    "n", "nMax", "rate", "ifLeader",  # ifLeader: 批26 B1, 施放者須為隊伍主將(index 0)才套用該效果段
    "ifLeaderIs",  # 批44 A: 施放者須為隊伍主將(index 0)且武將名匹配指定值(字串或陣列OR)才套用該效果段, 對稱ifLeader, 跨所有k種類通用
    "nIfLeaderIs",  # 批146(重啟檢查chunk2): {names,n}——對稱既有coefLeader/coefIfLeaderIs
    # 「主將時採用不同值」家族, 但覆寫的是e.n(目標人數)而非傷害率/係數。實作於通用dests解析
    # hasEN分支(見sgz.py/engine.js applyEffects同段落), 跨所有讀e.n的k種類通用(非dot專屬,
    # 無當飛軍dot效果首次使用僅是第一個實例)。
    "rateIfLeaderIs",  # 批160(禁近似戰役chunk2 A建): {names,rate}——對稱既有頂層
    # t0.rateIfLeaderIs(批145, 見_ACPA_SHARED登記), 但這裡是effects[]陣列內單一效果自己的
    # e.rate覆寫(dealtDamage反應式評率專屬通道, dealt_damage_for()/dealtDamageFor()新增
    # 讀取, 見該處註解), 與頂層版本是兩個獨立的欄位語意(頂層作用於command/passive/active
    # 「每回合固定擲骰」old dispatch; 效果級作用於onDealEffectTacs反應式派發), 跨所有k種類
    # 通用(非strike專屬), 大戟士「進行普通攻擊時35%機率追傷;若張郃統領,發動機率提高為
    # 40%」拆成真普攻掛鉤後首次於效果級使用。
    "stackTopup",  # 批91: CRIT_KINDS(amp/mitig/critUp/critDmgUp)專用的dtSrc topup尾碼旗標,
    # 對稱既有ifLeader/ifLeaderIs同族「base+topup共用dtSrc互相覆蓋」修法, 但topup來源是
    # k=="stackCounter"的e["onMaxStacks"]子效果(血刃爭鋒「消耗酣斗額外提高普攻傷害」, 見
    # engine.js/sgz.py CRIT_KINDS的dtSrc計算新增分支)。R9的check_r9()只掃描頂層effects[]
    # (不遞迴進onMaxStacks/globalEffects等子效果陣列), 故此欄位實際只會出現在onMaxStacks[]
    # 子效果物件上、R9從未真正檢查過這個位置——在此登記純粹是文件完整性(對稱其餘全域欄位
    # 逐一登記慣例), 非修復真實孤兒判定(該位置本就不受R9管轄)。
    "ifLeaderAptIs",  # 批78: 隊伍主將(allies[0])對其當前兵種的適性字母(u.g.apt[u.ttype])須匹配
    # 指定值(單一字母或陣列OR, 對稱ifLeaderIs但比對「適性等級」而非「武將名」)才套用該效果段,
    # 跨所有k種類通用, 與who(套用對象)是不同軸。虛實奇謀「若我軍主將當前兵種適應性為A/S」首次
    # 落地使用, 見engine.js/sgz.py applyEffects對e.ifLeaderAptIs的判斷。
    "maxStackIfLeaderIs",  # 禁近似令-批L: {who, max} —— 對稱coefLeader/rateLeader(基礎值+主將時
    # 替代值)家族, 但套用維度是maxStack本身(封頂整數, 無法像coef/rate用base+topup相加表達),
    # 施放者恰為隊伍主將且武將名匹配時整個覆寫e.maxStack為指定值。跨k種類通用(見resolveMaxStack/
    # resolve_max_stack, stealStat與rateup皆讀取), 先登死士「可疊加4次;若麴義統領則5次」首次落地。
    "everyRound",  # 批30 A: 非heal效果的逐回合重擲通道旗標, 跨所有k種類通用(見 apply_effects 的 e.everyRound 通用閘門判斷)
    "ifStackMaxed",  # 批43 B: 施放者自身k=="stack"疊層已滿(caster.stack.n>=caster.stack.max)才套用該效果段, 跨所有k種類通用(見 apply_effects 對 e.ifLeader 之後新增的判斷式), 搭配 everyRound 表達「疊加N次後才觸發」(如長驅直入)
    "scaleDiv", "capVal",  # 批35: 曲線族原語泛化 —— 與 scale 同層級的跨k通用欄位(任何帶 scale
    # 的效果都可選配), scaleDiv覆蓋SCALE縮放除數(預設350), capVal為縮放後值上限clamp,
    # 見 engine.js/sgz.py 的 SCALE_G/scale_of/cap_val_of + lockedScaleOf/locked_scale_of。
    # 批35當時全庫只有機鑑先識(block)實際使用, 但欄位本身語意不限定k=="block"; 批46 A:
    # rateup 效果也讀 e.scaleDiv(獨立於 SCALE_G 的另一條 rateScaleOf/rate_scale_of 曲線族,
    # 預設除數384.6, 十二奇策 scaleDiv:335, 見 rateScaleOf/rate_scale_of 定義處), 兩者共用
    # 同一個欄位名稱與「覆蓋預設除數」語意, 但各自的預設值/曲線函式彼此獨立(scaleDiv的具體
    # 數值意義依 k 決定用哪條 rateScaleOf 或 scaleOf 曲線, 非全域單一常數)。
    "scaleBase",  # 批175: 與scaleDiv同層級的跨k通用欄位——SCALE_G/scale_of新增第3/4參數base
    # (對稱rateScaleOf既有base參數precedent), 覆蓋SCALE_G曲線基準點(預設100)。計定謀決
    # 「偷取量=24×(1+智力/520)」首次使用(scaleBase:0, 使v=0時倍率恰為1.0, 標準基準點100
    # 式無法精確重現此user實測公式), 語意不限定k=="stealStat", 任何帶scale的效果皆可選配。
    "scaleAtPrep",  # 批113: 通用旗標(truthy) —— 「指揮戰法, 加多少/多容易觸發在準備階段就
    # 定好」(user裁決2026-07-24, 權僭九鼎疊層錨點案), 對稱既有scaleDiv/capVal同層級的跨k
    # 通用欄位, 但語意是「鎖定時機」而非「曲線形狀」: 標此旗標的效果, 其e.scale(數值縮放)與
    # e.rateScale(機率縮放)皆在開戰準備階段(fight()主迴圈apply_passives(prep=True)完成後、
    # 回合迴圈開始前)一次性鎖定, 之後不論該效果實際何時首次觸發、觸發順序為何、戰鬥中屬性如何
    # 浮動, 皆沿用鎖定值。見engine.js/sgz.py warmPrepScaleLocks/warm_prep_scale_locks(消費端,
    # 掃描onHealEffectTacs/on_heal_effect_tacs)+lockedRateScaleOf/locked_rate_scale_of(新增
    # 的機率縮放鎖定, 對稱既有lockedScaleOf/locked_scale_of數值縮放鎖定)。現階段全庫僅權僭
    # 九鼎(on:"healed"事件族)使用, 但欄位本身語意不限定戰法名/事件類型——未來其餘指揮戰法
    # 效果只要標此旗標即自動受益。
    "sameTargets",  # 批45 A: 沿用同一次apply_effects呼叫內先前已命中的群體目標(main_hit_tgts),
    # 取代「coef段與效果段各自獨立pick_targets」的舊近似, 跨所有k種類通用(見 apply_effects
    # 對 e.sameTargets 的判斷式, engine_limitations.md 第45節)。
    "ifTargetHasNot",  # 批A(11筆高嚴重重建): ifTargetHas的反向(只對「尚未有該狀態」的目標生效),
    # 跨所有k種類通用(對稱ifTargetHas本身即是全域欄位), 見engine.js/sgz.py applyEffects()/
    # apply_effects()對e.ifTargetHasNot的過濾判斷, 偽書相間首次落地, engine_limitations.md第46節。
    "kindByStat",  # 批A: extraHits段欄位(非effects段, 但PER_KIND_FIELDS掃描邏輯共用同一份白名單
    # 結構), 動態比較atk本身force/intel兩項屬性決定傷害類型, 見fireExtraHits()/fire_extra_hits(),
    # 偽書相間首次落地。
    "ratePerTarget", "rateStatusBonus",  # 批52g: 逐目標擲骰(取代單次全域e.rate擲骰), 跨所有k
    # 種類通用的機率結算模式旗標(見 apply_effects 對 e.rate 判定式前的 _per_tgt_rate/perTgtRate
    # 分流, 非任何k專屬), 目前全庫僅五雷轟頂(k=="stun")使用, 但欄位語意不限定k。rateStatusBonus
    # 為dict(statuses/per/maxBonus/ifLeader), 依目標身上具名狀態(水攻/沙暴)數量疊加機率, 內含
    # 巢狀ifLeader(主將時才套用此加成, 見 apply_effects 對 b.get("ifLeader") 的判斷)——與頂層
    # e.ifLeader(整段效果的主將閘門)是不同層級的概念, 此為「加成部分」限定主將, 基礎機率則不
    # 分主將/副將皆生效, 精確對應「基礎機率X%(全員)+主將時每種狀態額外+Y%」的複合語意。
    "ifCasterNames", "whoNames",  # 批52g: 施放者/目標武將名單過濾(太平道法「自身為黃巾軍主將時,
    # 黃巾副將同樣獲得...」), 跨所有k種類通用(見 apply_effects 對 e.ifCasterNames/e.whoNames 的
    # 判斷式, 位於 k 分派之前的共用前置檢查段), 目前全庫僅太平道法(k=="rateup")使用, 但欄位
    # 語意不限定k。ifCasterNames: 施放者武將名須在名單內; whoNames: 只對武將名在名單內的目標
    # (dests過濾)生效, 兩者常搭配使用(施放者身份判定+目標身份判定)。
    "ifCasterTag", "ifLeaderTag", "ifTargetTag",  # 批170(種族標籤引擎接線): 對稱上方
    # ifCasterNames(施放者)/whoNames(目標)具名白名單族, 改比對批169新落地的g.tags細分類
    # 種族標籤(如"蠻"/"黃"/"仙")而非具名武將。ifCasterTag: 施放者須持有指定標籤(跨k通用,
    # 見apply_effects k分派前共用前置檢查段); ifLeaderTag: 隊伍主將(allies[0])須持有指定
    # 標籤(對稱ifLeaderIs比對武將名, 這裡比對標籤, 象兵「若統領為蠻族」使用, 注意: 象兵實際
    # 是內嵌在reducePctTagBonus子物件內部消費, 非此處頂層閘門用法, 但欄位語意/gate_ok判斷式
    # 兩者共用同一份hasAnyTag/has_any_tag邏輯); ifTargetTag: dests過濾(對稱whoNames, 太平道法
    # 黃巾副將rateup段取代批52g whoNames白名單使用), 亦登記進_TARGET_GATE_KEYS供filter-then-
    # pick隨機選標池使用。單一字串或陣列皆可(OR語意, 對稱既有ifCasterNames/whoNames)。
    "rateTagBonus",  # 批170: 對稱既有rateFactionBonus(見下方faction_count_scale族登記), 但用
    # countAllyTag(種族標籤細分類)取代countAllyFaction(faction=="群"過寬近似)。{tag,per},
    # 南蠻渠魁「部隊每多1名蠻族武將額外提高15%機率」使用, 見apply_effects eRate計算段。
    "attackerTagBonus",  # 批170: k=="settle"效果段專屬(選填, 字串種族標籤)——settle記錄寫入
    # dst.settle.attacker_tag_bonus, 供hit()結算「攻擊者(src)持有指定標籤時, 非普攻傷害也
    # 疊加settle層數」(毒泉拒蜀「我軍異民族武將造成的非普通攻擊傷害同樣會疊加猛毒層數」),
    # 與既有normalOnly(同段, 純普攻限定)是OR關係(二擇一滿足即疊層)。
    "reducePctTagBonus",  # 批170: k=="preDmgHook"效果段專屬(選填, {tag,per,ifLeaderTag})——
    # 象兵「若統領為蠻族，部隊每多1名蠻族武將結算的傷害額外降低5%→10%」, ifLeaderTag先閘門
    # 隊伍主將是否持有該標籤, 通過才用countAllyTag線性疊加reducePct, 見preDmgHook註冊端。
    "scaleIfTargetTag",  # 批170: k=="stat"/k=="mitig"專屬(選填, {tag,scale,scaleDiv,from})——
    # 「對XX武將生效時, 受YY屬性影響」條件式縮放(僅目標持有指定標籤才套用scale, 其餘目標維持
    # flat值不受影響), 取代既有全域e.scale(對全部目標一視同仁)的缺口。聚石成金「對黃巾武將
    # 生效時受主將魅力/統帥影響」首次使用, from:"leader"時縮放基準讀隊伍主將(allies[0])屬性
    # 而非caster自身, 見tagScaleFactor/tag_scale_factor()。
    "onlySlower",  # 批52h: fire_controlled()/fireControlled() 專用的「僅速度慢於持有者的友軍
    # 才觸發反彈」條件(機鑑先識「速度比持有者慢的友軍」), 綁定 when.on:"controlled" 反應式事件
    # (非 apply_effects 的一般 k 分派路徑), 掛在哪個 k 值上純屬資料撰寫慣例(現用k=="amp"當
    # 占位容器, 見機鑑先識該效果_note「k:stat add:0為占位」同款慣例), 欄位語意不限定k, 故列
    # 為全域欄位而非PER_KIND_FIELDS["amp"]專屬。
    # 批B: ifSameTargetIsLeader 刻意不登記為全域已知欄位——批31 B新增此欄位時, 讀取邏輯只寫在
    # fire_extra_hits()/fireExtraHits()(extraHits段專屬), 從未接上 apply_effects()/applyEffects()
    # 的一般 effects[] 分派路徑(見sgz.py 1394行 eh.get("ifSameTargetIsLeader"), eh=extraHits
    # entry, 非effects entry)。若某戰法把此欄位直接掛在 effects[].k(如將行其疾的silence效果,
    # 非extraHits[]內), 該欄位會被引擎完全忽略, 是真正的幽靈欄位(對比kindByStat/ifTargetHasNot
    # 兩者在extraHits與effects兩種context下皆有對應讀取邏輯, 語意一致故可全域登記; 此欄位只有
    # extraHits一種context被實作, 不可比照全域登記, 否則會讓「掛在effects[]上不生效」的真缺口
    # 被白名單靜默放行)。將行其疾的用法屬於後者(effects[]直接掛, 非extraHits[]), 已移除該欄位
    # 並保留其誠實揭露(_todo已載明此為未解決的overshoot), 見tactic_corrections.json。
    # 批C: 批52續系列(rateLeader/rateSub/ifSub/ifGender/scaleIfSub/scaleIfLeader)在 apply_effects()/
    # applyEffects() 的效果級通用前置判斷段落實作(與 ifLeader/ifLeaderIs 同一層級, k 分派之前
    # 就讀取, 跨所有k種類通用), 但當時新增時遺漏同步登記進本白名單, 導致R9把這些真實可用的效果
    # 級欄位誤判成「引擎不讀的幽靈欄位」。核對位置: sgz.py 1605/1607行(rateLeader/rateSub,
    # 效果級「主將/副將時用不同觸發率」)、1629行(ifSub, 效果級「施放者須為副將」)、1632行
    # (ifGender, 效果級「施放者性別須匹配」)、1803/1805行(heal分支內scaleIfSub/scaleIfLeader,
    # 「僅副將/主將時套用scale縮放」)、2070/2072行(非heal效果的scaleIfSub/scaleIfLeader鏡像,
    # 同一組欄位名稱、同一語意, 只是掛在不同k分支各自實作, 故仍歸為全域已知欄位而非
    # PER_KIND_FIELDS["heal"]專屬)。對稱engine.js同名分支(1220-1223/1237-1240/1407-1410/
    # 1645-1649行)。
    "rateLeader", "rateSub",  # 批52續: 效果級「主將/副將時採用不同機率值」, 取代基礎e.rate
    "ifSub",  # 批52: 效果級「施放者須為隊伍副將(非index 0)」條件閘門, 對稱ifLeader
    "ifGender",  # 批52: 效果級「施放者性別須匹配Male/Female(或中文男/女)」條件閘門
    "scaleIfSub", "scaleIfLeader",  # 批52/52c: 「僅副將/主將身份時才套用e.scale縮放」旗標,
    # heal與非heal效果(如義膽雄心)各自有一份實作但欄位語意/名稱相同
    "scaleIfGender",  # 批146(重啟檢查chunk2): 對稱scaleIfSub/scaleIfLeader但依施放者性別判定,
    # 見sgz.py _scale_ok_for_e()/engine.js scaleOkE()同批新增分支, 梳妝擲戟首次使用
    "ifStatCompare",  # 批I(禁近似令-scale/比較族): 比較「參照方(施放者/我軍主將)vs目標」同一
    # 屬性大小, 決定效果段是否生效(布林gate, 對稱ifTargetHas但比較的是「屬性大小」而非「狀態
    # 有無」), 見sgz.py/engine.js stat_compare_ok()/statCompareOk()。跨所有k種類通用(k派發
    # 之前的共用前置檢查段), 且同一欄位名稱也用於extraHits段(eh.ifStatCompare, 見
    # fire_extra_hits()/fireExtraHits()), 對稱kindByStat/ifTargetHasNot兩種context皆有對應
    # 讀取邏輯的既有慣例, 摧鋒斷刃(vs預設"caster")/竊幸乘寵(extraHits段)/聚石成金(vs:"leader")
    # 首次落地, engine_limitations.md本批新節。
    "maxStack",  # 批52(補登記, R9登記缺口): 同來源(戰法名)同種效果允許至多N層獨立實例並存
    # (見push_add/push_mod/push_stat_add的max_stack參數), 跨所有k種類通用(pushAdd/pushMod/
    # pushStatAdd三者共用同一套機制), 智計/累世立名(批K)首次在資料層實際使用而發現此登記缺口
    # (欄位本身/引擎讀取邏輯自批52即存在, 純粹是R9白名單當時忘記登記)。
    # 禁近似令-批K新增跨k通用欄位 ------------------------------------------------------
    "once",  # 通用一次性消耗閘門(對稱既有everyRound內部的e.once, 本批擴充成apply_effects開頭
    # 的通用閘門, 任何k/任何呼叫路徑皆生效), 見Unit.whenFired/self.when_fired, 誓守無降/
    # 淵然難測首次落地, 見上方ENGINE_CAPABILITY_ALIASES「反應式一次性消耗」條目。
    "ifSelfStatCompare",  # 比較「已選定的效果目標自己」兩項屬性大小(同單位自己互比, 與
    # ifStatCompare的跨單位比較方向不同), 淵然難測首次落地, 見上方別名「同一單位自己兩屬性
    # 互比」條目。
    "ifTargetHpAbove", "ifTargetHpBelow",  # 已選定的效果目標(受益者)自己兵力百分比條件(與
    # 既有when.hpAbove/hpBelow只認caster自身不同), 肉身鐵壁首次落地, 見上方別名「他方單位
    # 血量條件」條目。
    "ifEnemyTroop",  # 敵隊兵種(兵種由隊伍決定)條件閘門, 左右開弓首次落地, 見上方別名「依
    # 隊伍兵種類型分支」條目。
    "ifCasterStackAtLeast",  # 施放者k=="stack"疊層數達門檻(對稱既有ifStackMaxed但門檻可調),
    # 見上方別名「疊加次數作為觸發條件」條目(目前資料尚未實際使用, 已建之engine capability)。
    "ifStackIdAtLeast",  # 批145(重啟檢查戰役chunk1): {id,n} —— 讀k=="stat"/"amp"/"mitig"+
    # e["stackKey"]家族寫入的具名疊層計數器(caster.ampLayersById/caster.amp_layers_by_id[id],
    # 批K既有e["stackId"]消費端), 與ifCasterStackAtLeast讀的caster.stack(k=="stack"族)是不同
    # 儲存, 對稱既有別名精神但橋接stackKey家族。一身是膽2026-06-03官方機制改版「主將觸發滿7次
    # 後每回合可執行以下之一」首次落地, 跨所有k種類通用(k派發之前的共用前置檢查段)。
    "ifArmed",  # once_consumable族: caster.armedConsume.active為真才放行, 十二奇策首次落地
    # (若使用, 見上方別名「消耗態狀態機」條目)。
    "ifTargetIsRank", "ifTargetIsRankNot",  # target_rank_branch族: 已選定目標是否恰為
    # pickByCriterion排名冠軍, 見上方別名「目標恰好符合排名準則」條目(目前資料尚未實際使用)。
    "rateFactionBonus",  # faction_count_scale族: 依隊伍陣營人數線性加成觸發率, 見上方別名
    # 「陣營計數」條目(目前資料尚未實際使用)。
    "rateBonusPerBuffType",  # rate_self_dynamic族: 依自身持有增益狀態種類數動態加成觸發率,
    # 見上方別名「依自身持有增益狀態數動態調整」條目(目前資料尚未實際使用)。
    "eitherK",  # 批K7: 陣列, 本次觸發隨機擇一k值頂替e.k本身(於k分派之前處理, 跨所有k種類通用),
    # 溯江搖櫓首次落地, 見上方別名「狀態擇一觸發」條目。
    "broadcast",  # 時序徹底一致化批: 跨所有k種類通用旗標, 搭配everyRound標記「相一: 持有者
    # 每回合對他人(敵/我)廣播施加新狀態層」的極少數實例(user權威裁決: SP周瑜江天長焰/SP袁紹
    # 高櫓連營同類, 對稱「大多數效果=相二逐單位own_round」的預設值)。broadcast=true時,
    # apply_effects()/applyEffects()的everyRound分支改用全局CUR_ROUND/CUR_R為回合基準且由
    # fight()主迴圈回合頂端apply_passives(broadcast_only=True)/applyPassives({broadcastOnly:true})
    # (任何單位行動前, 全體批次)呼叫, 不進逐單位own_round的apply_own_turn_effects()/
    # applyOwnTurnEffects()通道(該通道明確排除e.broadcast的effects, 見其函式定義)。目前全庫
    # 僅高櫓連營2個effects段使用(amp/disarm, 見tactic_corrections.json「高櫓連營」條目)。
    "alwaysOn",  # 行為稽核修復(批M): 跨所有k種類通用旗標——母戰法整體帶頂層t.when(反應式
    # 閘門)時, apply_passives()/applyPassives()原本於prep階段對整個戰法的effects[]一律跳過
    # (改由反應式路徑套用), 但少數戰法把「無條件常駐子句」與「反應式子句」誤寫在同一個
    # t.when戰法內(如剛烈不屈「統率+38」)。標記alwaysOn:true的效果, 即使母戰法帶t.when,
    # 仍會在prep階段額外套用一次(only_always_on/onlyAlwaysOn旗標限定, 見apply_effects()/
    # applyEffects()對應判斷式), 剛烈不屈首次落地。
    "extendDur",  # 無雙CO批1新原語: 機率延長持續回合(effect-level, {prob,min,max,scale,
    # scaleDiv,leaderOverride}) —— 效果套用時以機率prob(可受scale縮放)擲骰, 命中則對e.dur
    # 額外疊加randInt(min,max)回合, 見 engine.js/sgz.py resolveDur()/resolve_dur()。跨k種類
    # 通用欄位(現接線於disarm/stat套dur處, 見兩檔applyControlDur/apply_control_dur與
    # pushStatAdd/push_stat_add呼叫端改讀resolveDur()), 武聖之子(CO關平)「降低敵軍統率最高
    # 武將統率, 持續1回合, 並有90%機率增加1~3持續回合」首次落地。leaderOverride子欄位
    # (選填, {names,dur,prob,min,max,scale,scaleDiv}): 隊伍主將(非caster本人)身份匹配names
    # 時整個改用其自身的dur/prob/min/max/scale, 見resolveDur()詳細docstring/co_wushuang.json
    # 武聖之子_note(關羽為主將時2~4回合分支)。
    # 無雙CO批2新原語 ------------------------------------------------------------------
    "ifSelfAllyRank", "ifSelfAllyRankNot",  # caster自身某項數值是否為「我方存活隊友中最高/
    # 最低」的效果級條件閘門(spec:{stat,rank}), 對稱既有ifTargetIsRank/ifTargetIsRankNot但
    # 比較對象是caster自己vs allies池(非目標vs enemies池), 見engine.js/sgz.py
    # selfAllyRankOk()/self_ally_rank_ok()詳細docstring。跨k種類通用(k派發之前的共用前置
    # 檢查段, 且同一欄位名稱也用於extraHits段eh.ifSelfAllyRank/eh.ifSelfAllyRankNot, 見
    # fireExtraHits()/fire_extra_hits(), 對稱kindByStat/ifTargetHasNot兩種context皆有對應
    # 讀取邏輯的既有慣例)。stat支援四維/"charm"/"apt"(兵種適性, 讀aptPct(g,ttype)/
    # g.apt_pct(ttype))。無其他存活隊友時一律回傳False(見docstring設計理由)。鬼神之女
    # (CO呂玲綺)「若自身武力高於其他友軍...反之...」、純潔之花(CO小喬)「若自身兵種適性為
    # 我方最低」首次落地。
    "rateScale", "rateScaleDiv",  # 效果級「觸發機率本身受屬性影響」縮放, 對稱既有頂層
    # t.rateScale/t.scaleDiv(command/passive/active「每回合以資料rate擲骰」既有機制, 太平
    # 道法已用), 但作用於effects[]陣列內單一效果自己的e.rate(非戰法整體頂層rate), 與e.scale
    # (縮放「值」)語意/消費端完全獨立(可同時並存於同一效果, 各自作用不同東西)。用
    # rateScaleOf/rate_scale_of(獨立於SCALE_G的另一條曲線), 見apply_effects()/applyEffects()
    # 的eRate計算段落, 亦另外接線於activeFiredFor/active_fired_for反應式派發(戰法級t.rateScale
    # +效果級e.rateScale兩處, 見其實作)。鬼神之女「每回合行動時,有48%機率(受武力影響)」的
    # 反之分支/純潔之花「小喬有60%機率(受武力影響)」首次落地。
    # 批59: 補全B類機率閘門縮放缺口——healedFor/healed_for、onHit(Effect/Eq/Bs)、
    # onDeal(Effect/Eq)五條反應式效果級派發過去皆未消費e.rateScale(見engine.js/sgz.py對應
    # 註解「批59」), 現已補上, 與effects[]同層級語意不變, 沿用同一組KNOWN_EFFECT_FIELDS登記
    # (非新欄位, 純粹補齊消費端, 此處無需新增條目)。
    "rateScaleBase",  # 效果級「rateScaleOf/rate_scale_of曲線的基準點」(選填, 預設100) ——
    # 雁行陣本文明寫具體公式「(統率+570)/570」, 標準1+(v-100)/div型無法精確重現(基準點需為0
    # 而非100), 新增此欄位覆蓋基準點(見rateScaleOf/rate_scale_of第4參數docstring)。與
    # e.rateScale/e.rateScaleDiv同層級, 只在雁行陣三效果(stealStat/transferMitig/
    # transferDebuff)首次使用, 其餘效果不傳此欄位時預設100(零回歸)。
    "viaMainFire",  # 批77: 效果級旗標——標記此效果(眾志成城heal首例)不透過heal_only/healOnly
    # 常駐通道獨立擲骰, 改由command/passive型戰法主coef段(頂層fire, 已消耗掉頂層rate+
    # rateScale的那一次骰)本次fire成功時, _fire_tactic_exec()/fireTacticExec()以
    # only_via_main_fire/opt.onlyViaMainFire另外呼叫一次apply_effects()/applyEffects()套用,
    # 使兩效果精確共用同一次擲骰結果(取代舊架構「頂層coef與effects[]各自獨立擲骰, 即使共用
    # 同一機率值仍是機率被平方的兩次獨立事件」缺口)。見apply_effects()/applyEffects()
    # k=="heal"分支heal_only/opt.healOnly頂端的e["viaMainFire"]/e.viaMainFire skip、以及
    # only_via_main_fire/opt.onlyViaMainFire過濾閘門(函式頂端, 對稱only_kinds/onlyAlwaysOn)。
    "casterIsCostMax",  # when子欄位(非頂層effect欄位, 隨when一起巢狀, 比照既有casterIsLeader
    # 慣例不另立獨立技術白名單條目, 純文件登記): activeFired反應式的效果級/戰法級/兵書級旗標,
    # 限定觸發者u(而非持有者holder)必須是其隊伍cost值最高者(targetSel:"maxCost")才放行, 對稱
    # 既有casterIsLeader(限定u須為隊伍主將)但比對準則換成cost值。見
    # casterIsCostMaxOk/caster_is_cost_max_ok判斷式, 純潔之花(CO小喬)「我軍cost值最高的武將
    # ...發動主動戰法或突擊戰法時」首次落地。
    # 無雙CO批3新原語 ------------------------------------------------------------------
    "ifNoEnemyHasStatus",  # caster視角「敵軍全體」聚合條件閘門, 跨所有k種類通用(k派發之前的
    # 共用前置檢查段, 與e.ifEnemyTroop同層級) —— 敵軍全體(存活者)皆不持有指定具名狀態時才
    # 放行本效果段, 與既有e.ifTargetHas(檢查「已選定的單一目標」有無狀態)不同層級(那是對
    # 「這個目標」查詢, 這裡是「整個敵方陣營裡有沒有任何一個存活的人」查詢)。見
    # engine.js/sgz.py applyEffects()/apply_effects()對e.ifNoEnemyHasStatus的判斷式與
    # targetHas()/target_has()既有OR語意(值可為陣列)。坐釣鯨鰲(CO朱然)「每回合若沒有敵軍
    # 處於灼燒狀態, 則獲得1次抵禦」首次落地。
    # 批159新原語(禁近似戰役chunk1 pass2) --------------------------------------------
    "preferAllyName",  # 字串或陣列, 跨k種類通用(目前用於hasEN+who:"ally"選標分支cnt<=1情形,
    # 見applyEffects/apply_effects的dests解析) —— 「若與XX同時出戰, 友軍單體必定選擇XX」選標
    # 優先。pool內若有名字命中的存活合格友軍, 直接鎖定; 找不到才落回既有隨機/tgt-follow邏輯。
    # 刀出如霆「若與張苞同時出戰, 友軍單體必定選擇張苞」首次落地。
    "globalPoolShare",  # truthy旗標, 僅k=="stat"+e.stackKey專屬(對稱既有e.maxStacks, 但這裡是
    # 動態計算而非寫死常數) —— 「本地池上限」改為e.globalMax(場上總量)在首次真正觸發時當下
    # 存活的敵軍間平均分配(向下取整, 餘數依陣列順序分給前面的敵軍多1顆), 取代舊版「假設恆為
    # 3人隊每敵固定5個上限」的硬編近似。傲睨王侯首次落地, 見engine.js/sgz.py k=="stat"+
    # e.stackKey分支caster.exploitShareBase消費端。
    "conv", "decayPct",  # k=="danyangFill"專屬(見PER_KIND_FIELDS["danyangFill"]), 跨k場景
    # 目前僅此一處使用, 但欄位語意(轉換率/衰減率)本身不限定k, 與scaleDiv/capVal同層級的
    # 全域數值調校旋鈕慣例一致, 故登記為全域欄位而非PER_KIND_FIELDS專屬。
    # 批61新原語 --------------------------------------------------------------------
    "randomTarget",  # truthy旗標, 跨k種類通用(目前用於CTRL_K/hasEN選標分支, 見applyEffects/
    # apply_effects的dests解析cnt<=1分支) —— 強制真隨機選標, 忽略ambient tgt(反應式
    # dealtDamage/onHit等派發時預設沿用「觸發本次事件的另一方」)。原文明寫「隨機」且該反應式
    # 效果緊跟在「自身造成傷害時」之後時, tgt天然=本次攻擊命中的敵人, 若不加此旗標「隨機」
    # 會被tgt-follow default蓋過。溯江搖櫓「隨機敵軍單體」首次落地。
    # 批88新原語 --------------------------------------------------------------------
    "independentTarget",  # truthy旗標, 跨k種類通用(CTRL_K/hasEN選標分支, 對稱randomTarget)——
    # 批88單體active戰法目標綁定根治(fight()主迴圈applyEffects呼叫端, cnt<=1時ambient tgt
    # 改預設沿用主coef段_mainHitTgt, 不再重新呼叫pickTargetChaos()獨立選標)新增的opt-out:
    # 原文若明確要求「另一名敵軍/其他敵軍單體」等獨立於主coef段命中目標的語意, 標記此旗標使
    # 該效果略過新的ambient tgt follow, 強制走pickTargets真隨機選標。與randomTarget行為完全
    # 等價, 僅語意標籤區分「反應式事件tgt-follow的opt-out」(randomTarget)與「單體active新
    # 預設的opt-out」(independentTarget)兩個不同引入脈絡。十二奇策(dispel段, 結構性反例:
    # 「移除敵軍群體」與後段「對敵軍單體」是兩個不同目標子句)首次落地。
    # 批94新原語 --------------------------------------------------------------------
    "replacesMain",  # truthy旗標, 目前僅用於charge型戰法的effects[]單一效果——標記此效果與
    # 頂層coef主攻擊(含extraHits)共用同一次擲骰, 二者互斥(轉化命中則只套用本效果、主攻擊/
    # extraHits整段跳過; 未轉化則只有主攻擊, 本效果不生效), 對稱既有viaMainFire(command/
    # passive型「頂層coef與effects[]共用同一次擲骰」)但語意從「疊加共用」改為「互斥擇一」。
    # 見engine.js fireChargeOnce()/sgz.py _fire_charge_once()對e.replacesMain的判讀(rmEff/
    # rm_eff: 用該效果自身rate當轉化率擲一次骰, 決定transformed後, 把effects陣列複製一份、
    # 該效果的rate改寫成1或0, 避免apply_effects對同一效果的rate二次擲骰)。解煩衛(user遊戲
    # 戰報2026-07-22裁決: 「機率發動兵刃攻擊或轉化為治療效果」的「或」字為互斥語意, 2次
    # 「解煩[預備]」觸發皆為純治療無兵刃傷害, 取代舊有「攻擊必發+heal額外60%機率疊加」的
    # 雙獨立擲骰結構)首次落地。
    # 批125新原語族(R9登記, 對稱6個新k分支同批診斷) ---------------------------------
    "ifEnemyCountHas",  # 跨所有k種類通用條件閘門(k派發之前的共用前置檢查段, 與e.ifNoEnemyHasStatus
    # 同層級但方向不同: 那是「敵軍全體皆不持有」, 這裡是「敵軍持有指定狀態的人數達門檻」)——
    # {statuses:[...], min:N}, 敵軍存活者中持有任一指定具名狀態(OR語意, 見targetHas)的人數
    # 須達min才放行本效果段。圍師必闕「敵軍群體2人處於潰逃/叛逃/dot」才壓制首次使用, 見
    # engine.js/sgz.py applyEffects()/apply_effects()對e.ifEnemyCountHas的判斷式(此前JS
    # 完全缺席, 只有sgz.py單邊實作, 批125補齊JS對稱)。
    "hitIndex", "perHit",  # 跨所有k種類通用(k派發之前的共用前置檢查段, 對稱onlyKinds/
    # onlyAlwaysOn/onlyViaMainFire同層級但這是資料端欄位而非呼叫端opt)——限定「hitsRepeat+
    # effectsPerHit」逐hit套用時, 只有hitIndex恰好等於本次呼叫opt.onlyHitIndex/only_hit_index
    # 的效果才生效。震駭四境「第1擊後易傷/第2擊後計窮」首次使用(過去兩效果無此過濾, 每次
    # hitsRepeat迴圈呼叫都會把兩效果一併套用, 造成兩次hitsRepeat各自重複套用兩個debuff, 見
    # applyEffects()/apply_effects()頂端新增filter+fireTacticExec()/_fire_tactic_exec()
    # hitsRepeat迴圈呼叫端補傳onlyHitIndex/only_hit_index)。
    # 批136工單B新原語 ---------------------------------------------------------------
    "recheckAfterWhen",  # 跨所有k種類通用(k派發之前的共用前置檢查段, 對稱everyRound同層級但
    # 語意是「everyRound效果額外再吃一次本回合e.when效果落地後的狀態」)——圍師必闕「戰鬥
    # 第2回合自己施加的叛逃, 當回合就要讓「敵軍≥2人有潰逃/叛逃」的everyRound壓制閘門吃到」
    # (user 2026-07-29裁決)。標此旗標的everyRound效果, 在applyOwnTurnEffects/
    # apply_own_turn_effects既有channel(1)(everyRound, 本回合e.when效果尚未落地前)之外,
    # 額外於新增channel(6)(e.when泛化channel(5)之後)重新判定+套用一次(opt.onlyRecheck/
    # only_recheck閘門, 見engine.js/sgz.py applyEffects()/apply_effects()對此欄位的判斷式)。
    # 現況全庫僅圍師必闕2段everyRound amp掛用。
    # 批162新原語(禁近似戰役chunk4 A建) ------------------------------------------------
    "requireWatch",  # 擊其惰歸A1: 跨所有k種類通用(k派發之前的共用前置檢查段, 對稱既有
    # requireJiuJi「窗口授予閘門」精神, 但這裡讀的是caster自己身上的pendingElseWatch, 非
    # eventTarget的jiuJiUntil) —— 只有caster當下持有k=="armWatch"武裝的pendingElseWatch窗
    # (見PER_KIND_FIELDS["armWatch"])才放行本效果(取代舊版「不論是否武裝, 受擊超過門檻即
    # 恆定生效」的誤常駐bug); 命中放行同時標記該窗consumed:true, 供resolveArmedWatch()
    # (fight()主迴圈own_round-before-action掛點)判斷「否則」分支不再觸發。見engine.js/sgz.py
    # onHitEffectTacs/on_hit_effect_tacs效果級反應式派發對e.requireWatch的判斷式, 擊其惰歸
    # 首次落地。
}
PER_KIND_FIELDS = {
    "amp": {"val", "dmgType", "normalOnly", "activeOnly", "chargeOnly",
             "stackKey", "perStack", "maxStacks", "stackId", "dmgFromStatus", "triggerDecayRounds",
             "bonusStackIfTargetHas", "nativeOnly", "consumeOnUse", "recipientSel",
             # 批166(禁近似戰役chunk8 pass2, 韜心惑敵A2): scaleCompare({stat,div}) —— per-dest
             # 迴圈內逐目標讀「施放者vs該目標」同一屬性差值縮放val本身(magnitude), 對稱既有
             # t.scaleCompare/eh.scaleCompare族但這裡是效果級val, 見k=="amp"分支消費端。
             "scaleCompare",
             # 批167(禁近似戰役chunk9, 鴟苕鳳姿A1): scaleByTargetLoss(truthy旗標, 非數值本身
             # ——量級仍讀e.val) —— 改推入獨立"ampTargetLossMax"通道(消費見doNormalAttack()
             # 普攻主段, 讀取當次攻擊目標損兵比例動態縮放), 不進一般"amp"通道, 見k=="amp"
             # 分支消費端。
             "scaleByTargetLoss"},
    # 批159(禁近似戰役chunk1 pass2): nativeOnly(僅k=="amp") —— 對稱既有activeOnly/chargeOnly,
    # 限定只對「caster自帶(native)戰法所致」的傷害生效, 功不唐捐「自身自帶主動戰法傷害提升」
    # 首次落地, 見engine.js/sgz.py addbonus()新增isNative參數/damage()→hit()沿isActive既有
    # 傳遞鏈補傳t.native。consumeOnUse(僅k=="amp") —— 「下一個主動戰法」one-shot語意: 本條
    # amp通過activeOnly過濾、確定真正計入某次主動戰法傷害後即從adds陣列移除, 取代dur:2「賭
    # 時序」近似, 勇者得前首次落地, 見engine.js/sgz.py Unit.addbonus()新增consumeOnUse消費
    # 邏輯(收集待移除清單, 迴圈結束後統一過濾)。
    # 批146(重啟檢查chunk2): bonusStackIfTargetHas({statuses,rate}, 僅k=="amp"+stackKey) ——
    # 江天長焰「若敵軍已處於灼燒或水攻狀態, 則有50%機率額外疊加1層」首次使用, 見sgz.py
    # k=="amp"分支/engine.js同名分支消費端(bonusAdd邏輯)。
    # 批136工單B: triggerDecayRounds(int, 僅k=="amp") —— 圍師必闕「(壓制)觸發後每回合遞減
    # 1/3」本文明字。值=線性衰減到0所需的回合數(3=遞減1/3, 即每回合掉1/N原值), 起算點=
    # 「這個(caster,效果物件參照)組合第一次通過本效果全部前置閘門(確定要套用)」的那個
    # caster.ownRound/caster.own_round(user 2026-07-29裁決「遞減計數獨立於重檢, 觸發後
    # 計數起跑」), 見engine.js/sgz.py k=="amp"分支caster.decayTriggerRound/
    # caster.decay_trigger_round消費端。
    # 禁近似令-批L: dmgFromStatus(list, 僅k=="amp") —— 限定「只對這些具名dot狀態(灼燒/水攻/
    # 中毒/潰逃/沙暴/叛逃等)造成的傷害生效」跨戰法橫切範圍(才辯機捷「自身施加的灼燒、水攻、
    # 中毒、潰逃、沙暴、叛逃狀態造成的傷害提升90%」), 見engine.js/sgz.py damage()新增
    # dotStatus參數→addbonus("amp",...,dotStatus)過濾。
    # 批K: stackId(dynamic_coef_from_counter族) —— 額外把amp+stackKey的疊層數寫進字串鍵
    # 索引(u.ampLayersById/self.amp_layers_by_id), 供k=="settle"+e.perStackFrom跨效果讀取
    # (密計誅逆settle結算需要讀取這段amp疊層數代入coef公式, 見settle條目/上方別名
    # 「settle讀取指定疊層計數器」)。
    # 批A: k=="amp"+e.stackKey(per-target疊層變體, 對稱既有k=="stat"+stackKey, 但不支援
    # onMaxStacks/globalMax/e.add三個延伸, 見engine.js/sgz.py k==="amp"分支的ampLayers/
    # amp_layers計數器, 密計誅逆首次落地, engine_limitations.md第46節)。
    # 批164(禁近似戰役chunk6 pass2插隊, 胡笳餘音user截圖到貨): recipientSel(值僅
    # "selfAndAlly", 既有原語批97, 原僅k=="stealStat"自己的targeting早退路徑消費)——泛化至
    # 通用dests解析鏈最前面(applyEffects/apply_effects頂端, 見其新增段落), 供amp/mitig
    # 表達「自身[必定]及友軍單體[另1名隨機]」definite+indefinite雙受益者語意, 胡笳餘音amp
    # 段(50%機率造成傷害提高)首次使用。
    "critUp": {"val", "dmgType", "normalOnly", "stackKey", "perStack", "maxStacks",
               "scaleIfLeaderIs"},  # 批165(禁近似戰役chunk7 pass2, 西涼鐵騎A1新原語):
    # {names,scale,scaleDiv} —— 條件式scale覆寫(若ifLeaderIs命中, val改乘scaleOf, 非疊加
    # topup), 見engine.js/sgz.py k=="critUp"消費端。
    # 批H: 會心(兵刃暴擊)/奇謀(謀略暴擊)機率, 真擲骰(取代全庫14筆crit-ev EV折算, 見
    # no_approx_inventory.json crit_system_primitive族/engine_limitations.md本節)。val加法
    # 累積, dmgType路由"phys"=會心/"intel"=奇謀, stackKey+perStack+maxStacks對稱amp的
    # per-target疊層變體(逆鱗「受到傷害時3%機率獲得10%會心可疊加2次」首次使用此組合), 見
    # engine.js/sgz.py k=="critUp"分支(damage()讀addbonus("critUp",...)擲骰消費)。
    "critDmgUp": {"val", "dmgType", "normalOnly"},
    # 批H: 會心/奇謀傷害幅度加成(疊在critUp觸發後的基礎+100%之上, 如「+20%會心傷害」使
    # 觸發倍率變成120%), 純幅度修飾語, 若持有者無對應dmgType的critUp來源則不生效(見華服/
    # 長慮「幅度類修飾語缺乏機率類觸發事件」下游消費端precedent)。
    # 批164(禁近似戰役chunk6 pass2, 義心昭烈A2/聚石成金A1): activeOnly/chargeOnly由僅k=="amp"
    # 擴至k=="mitig"(對稱amp既有兩旗標), 見engine.js/sgz.py addbonus()/damage()同批新增
    # consumption——「僅主動戰法傷害降低」(義心昭烈)/「僅主動以及突擊戰法傷害降低」(聚石成金
    # 拆兩段各掛一個)首次落地。recipientSel(僅"selfAndAlly", 對稱amp同批新增登記)——見上方
    # amp同名欄位註解, 胡笳餘音mitig段同批首次使用。
    "mitig": {"val", "dmgType", "normalOnly", "stackKey", "perStack", "maxStacks", "dotBurnPenalty",
              "activeOnly", "chargeOnly", "recipientSel"},
    # 批K: mitig+stackKey(對稱既有amp+stackKey per-target疊層變體), 離月首次落地, 見上方
    # 別名「settle讀取指定疊層計數器」相鄰的stackKey家族說明(amp/mitig/critUp三者共用同一套
    # stackKey機制形狀, 僅消費端各自獨立)。
    # 批119工單A: mitig+dotBurnPenalty({statusName,coef,coefIfLeaderIs:{names,coef}}) ——
    # 「誰有藤甲兵減傷誰就有灼燒懲罰」companion欄位, 掛在同一mitig效果物件上(綁同一組dests,
    # 不新增獨立effect), 施加時額外標記受益者u.dotBurnPenalty(dur比照本效果), dotSettle()/
    # dot_settle()每回合消費(當下處於指定具名DoT狀態時額外自損, 公式比照k=="selfDamage"),
    # 見engine.js/sgz.py k=="mitig"分支/dotSettle()「批119工單A」註解。藤甲兵首次落地。
    "stun": set(), "disarm": set(),  # dmgType: 批24 D2, 兵刃/謀略傷害類型過濾; normalOnly: 批28 B3, 僅普攻傷害生效/受影響; activeOnly: 批31 A, 僅主動/突擊戰法傷害生效(amp限定)
    # 批166(禁近似戰役chunk8 pass2, 韜心惑敵A1): silence獨立於stun/disarm的空集合, 補
    # ratePerTarget(逐目標各自獨立擲骰, 既有原語泛化消費)+rateCompare({stat,div}, 新原語,
    # 對稱既有resolveEnemyLeaderAction()內部同名欄位)——每個目標各自依「施放者vs該目標」
    # 屬性差值縮放本次判定機率, 見applyEffects()通用perTgtRate過濾迴圈消費端。
    "silence": {"ratePerTarget", "rateCompare"},
    "chaos": set(), "ambush": set(), "insight": set(), "immune": {"types"}, "first": set(),
    "gangyi": {"blockRate", "blockRateScale", "blockRateScaleDiv"},
    # 批140: 剛毅狀態重建為機率性弱體免疫(user 2026-07-29實錘+日版wiki SP法正頁逐字覆核)——
    # blockRate/blockRateScale(選填, 對稱既有rate/rateScale命名慣例, 但語意是完全獨立的第二
    # 組數值) —— 剛毅狀態本身的「弱體施加無效化機率」(wiki本文17.5%→35%), 與e["rate"]/
    # e["rateScale"](剛毅這個buff本身被「授予」的機率25%→50%)不可共用欄位。engine.js/sgz.py
    # k=="gangyi"施加分支消費, 存入u.gangyiBlockRate/u.gangyi_block_rate(見其docstring), 供
    # gangyiBlocks()/gangyi_blocks()統一查核閘門讀取(接線於k=="amp"/"mitig"/"stat"/"dot"/
    # "stun"/"silence"/"disarm"/"chaos"/"ambush"/"taunt"/"fear"共11處施加點, 見各自_note)。
    # blockRateScaleDiv目前全庫未使用(僅rateScaleOf()第三參數選填曲線除數, 對稱既有
    # scaleDiv/rateScaleDiv慣例預留), 登記於此避免日後標記時觸發本規則。
    "stat": {"stat", "add", "mult",
              "stackKey", "perStack", "maxStacks", "onMaxStacks", "globalMax", "globalEffects",
              "addPerBuffType", "stackId", "fromStack", "perStackVal", "addOfCasterStat",
              "stats", "multPerBuffType",
              # 批167(禁近似戰役chunk9, 鴆毒A1): trueStack(truthy旗標) —— 本文明寫「可無限
              # 疊加」(無封頂字樣)時, 傳undefined/None取代src, 每次命中各自成一筆獨立
              # statAdds/stat_adds entry, 永久累加不刷新、不封頂, 見k=="stat"分支e.add!=null
              # 消費端。
              "trueStack",
              # 批171(潛龍陣沒收分支): multRevoked(選填) —— 持有者恰為leaderStatusRevoked=true
              # 的真實主將時, 改用此替代mult取代e.mult(潛龍陣自身四維15%→5%屬性提升降級),
              # 見engine.js/sgz.py k=="stat"分支else段消費端。
              "multRevoked"},
    # 批163(禁近似戰役chunk5 pass2, 淑懿之德A1新原語): multPerBuffType({types,per,maxCount})
    # —— addPerBuffType的乘算版本(mult=1+per×N取代add=per×N), 對稱既有addPerBuffType登記
    # 慣例。取代批126遺留的死代碼(sgz.py舊分支從未被消費、engine.js完全無此分支), 見
    # engine.js/sgz.py k=="stat"分支同批新增段落docstring。淑懿之德首次真正落地使用。
    # 批113: stats(陣列, 對稱既有k=="stealStat"+e["stats"]) —— add型stackKey疊層(e["add"]:true)
    # 「單一次擲骰/單一份疊層計數同時套用多項屬性」語意, 權僭九鼎「統率+智力兩維同時增加」
    # user裁決(2026-07-24)首次落地, 見engine.js/sgz.py k=="stat"&&e.stackKey分支e.add路由
    # 內的statFields/stat_fields迴圈。
    # 批K7: stackId(dynamic_coef_from_counter族) —— stat+stackKey額外把疊層數寫進amp_layers_by_id
    # (供k=="dot"+e.coefFromStack跨效果讀取, 絕地反擊)。fromStack+perStackVal(同族stat版) ——
    # 不自己疊層, 改讀同一持有者k=="stack"計數器(this.stack.n)即時驅動(弓腰姬批106前舊實作,
    # 現已改走k=="buffCountArm"+buffedFor() k=="statOnBuff"事件驅動通道, 見PER_KIND_FIELDS
    # ["statOnBuff"]/countActiveBuffTypes()註解; fromStack/perStackVal兩欄位仍為通用原語保留,
    # 非死代碼)。
    # 批K: addPerBuffType(rate_self_dynamic族stat版本) —— {types,per,maxCount}, 依自身持有
    # 增益狀態種類數動態疊加stat平加, 原供弓腰姬使用(現已改走上述event-driven通道)。
    # 批106: addOfCasterStat(transfer轉移族stat版本) —— 讀caster(施放者)當下該屬性值為基數,
    # ×係數轉flat add給who選定的目標(取代mult族「受贈者自身屬性再放大」的錯誤語意), 濟貧好施
    # 「將自身屬性的20%→40%移交給兵力最低友軍」首次落地, 見engine.js/sgz.py k=="stat"分支
    # 新增判斷式與該戰法tactics_parsed.json _note。
    # 批42: stackKey(truthy旗標)/perStack(每層量級)/maxStacks(單目標疊層上限)/onMaxStacks
    # (該目標本地池耗盡時額外套用的效果陣列)/globalMax(持有者跨目標累計觸發次數上限)/
    # globalEffects(全場觸發後套用的效果陣列) —— 傲睨王侯「敵軍目標受普攻時觸發1個破綻,
    # 該目標降3%可疊…單目標破綻全觸發→…全場破綻觸發後→…」per-target疊層+雙閾值原語,
    # 見 engine.js/sgz.py k=="stat"&&e.stackKey 分支與 engine_limitations.md 第40節。
    "dot": {"coef", "kind", "coefLeader", "pierce", "coefFromStack", "name", "names"},  # 批23 A3: e.kind(dot段自帶傷害類型, 優先於t.kind,
    # 批167(禁近似戰役chunk9, 機略縱橫A1): names(陣列, 選填) —— 雙/多態dot具名(「造成灼燒，
    # 中毒狀態」單一實例同時具備兩個具名), 陣列第一項為主名(d[3], 沿用既有e.name單一字串
    # 行為), 其餘項存入d[7]別名陣列, targetHas()/countNamedStatuses()額外OR比對, 見
    # resolveDotName()/resolveDotAliasNames()消費端。
    # 見damage()呼叫端); coefLeader: 批52續, 主將時採用較高傷害率(取代基礎e.coef), 見sgz.py
    # 2270-2273行/engine.js 1825-1827行, 火燒連營首次登記(雖然該戰法實際案例是extraHits段
    # 用ifLeader/ifSub互斥拆分, 非dot段本身用coefLeader, 但欄位本身確實只在k=="dot"分支實作)。
    # 批K: pierce(true, engine_wiring_gaps_misc族) —— 強制本段dot完全無視目標mitig(damage()
    # forcePierce參數), 獅子奮迅首次落地, 見上方別名「無視防禦」條目。
    # 批68: scale/scaleDiv刻意不登記於此——雖仍屬全域KNOWN_EFFECT_FIELDS白名單技術上不會被R9
    # 擋下, 但k=="dot"分支已撤銷對e.scale的消費(見engine.js/sgz.py k=="dot"分支批68註解),
    # 「受X屬性影響」語意改由上面的kind欄位承載(atk-def公式內建), scale對dot而言語意上已是
    # 死欄位(對稱批59發現/批60曾短暫接線又於批68撤銷的完整歷史, 見上方別名「持續傷害受屬性
    # 影響」條目)。全庫dot段的scale/scaleDiv欄位批68已清空(tactics_parsed.json), 若未來有人
    # 誤把scale加回某個dot效果, R9不會攔下(全域欄位), 需仰賴人工複核比對本表註解與
    # calibration_anchors.json haozhao_dot_20260714。
    "extra": {"val"}, "splash": {"val", "valLeader", "procRate"},  # 批K: splash; 批125: valLeader(槊血縱橫主將60%);
    # 批167(禁近似戰役chunk9, 矢志不移A1): procRate——per-attack真骰機率(刻意不用rate, 見
    # k=="splash"消費端踩坑記錄: rate會撞上apply_effects()通用一次性機率閘門)。
    # 消費於doNormalAttack/do_normal_attack(非damage()內), 瞋目橫矛/象兵/橫掃首次落地, 見上方
    # 別名「濺射」條目。
    "stack": {"per", "max", "stackPer", "dmgType", "stackTo"},  # stackPer: 批26 B2, "round"預設/"cast"每次發動遞增
    # 批125: stackTo(泛用重定向, 陷陣突襲「stack累積轉為chargeup而非傷害amp」首次使用)——
    # 見amp()/addbonus_for()新增not stackTo判斷式+redirect段落, 兩引擎已對稱落地。
    # dmgType: 批76, 限定疊層增傷只對指定傷害類型(phys/intel)生效, 見engine.js/sgz.py
    # amp()/addbonus消費端(奮突「使自己造成兵刃傷害提高」, 過去stack無條件全額計入連謀略
    # 傷害也放大, 對稱既有amp加成的dmgType過濾補上)。
    # 批161(重啟檢查戰役chunk3, 形一陣A2): decayTarget(可選陣列, 預設["amp"])+mitigV0(可選,
    # decayTarget含"mitig"時的受到傷害降低起始正值)——供「造成及受到傷害降低X%,每回合降低
    # Y%」雙通道同曲線遞減戰法(形一陣)用單一decay物件驅動amp(輸出)與mitig(受到傷害)兩個方向,
    # 取代「decay管輸出+另開一段flat mitig管受到傷害(不遞減)」的不對稱寫法。見engine.js/
    # sgz.py Unit.amp()/addbonus()新增decay.target讀取分支。
    # 批164(禁近似戰役chunk6 pass2, 符命自立A1+A2): decayTarget新增支援"critUp"/"rateup"
    # 兩通道(對稱既有"mitig"通道擴充手法)。critUpV0(critUp通道起始正值, 不分dmgType, 會心
    # /奇謀共用同一份數值與同一條遞減曲線)+rateupV0/rateupPrepV0(rateup通道的非prepOnly/
    # prepOnly兩個滿級起始值, 依t.prep決定讀哪一個)——供玉璽「提高會心/奇謀機率...主將時
    # 提高主動戰法發動機率(準備戰法則提升更多)...皆每回合遞減」取代舊版decay誤掛amp(機制
    # 錯位)+兩段rateup常駐99回合無遞減的雙重近似。leader-only限定在k=="decay"施放端依
    # is_leader_ctx(caster,allies)/isLeaderCtx(caster,allies)判斷(見其docstring), 非掛
    # e.ifLeader(會連坐擋掉critUp部分)。見engine.js/sgz.py addbonus()/addbonus_for()新增
    # critUp/rateup分支。符命自立為全庫三欄位首例。
    "decay": {"v0", "rounds", "decayTarget", "mitigV0", "critUpV0", "rateupV0", "rateupPrepV0"},
    "swap": set(), "pierce": {"val", "onKill"},
    # 批161(重啟檢查戰役chunk3, 承天靖世A1新原語): disableOneSkill——「威懾(使目標一個戰法
    # 失效,除陣法外)」, 從目標u.tactics隨機挑一個cat!="FORMATION"的戰法設為u.disabledTactic
    # (單一slot, 覆寫式)。casterStackId(可選)——每次成功威懾, 在caster身上累加具名計數器
    # (caster.ampLayersById), 供另一段k=="dot"+coefFromStack讀取同一id動態放大每回合傷害率
    # (承天靖世A2「威懾次數」)。who/dur/rate/rateScale/everyRound/broadcast/when皆全域欄位。
    "disableOneSkill": {"casterStackId"},
    # 批163(禁近似戰役chunk5 pass2, 決水潰城A1新原語, 對稱disableOneSkill precedent):
    # destroyEquip——「破壞(禁用裝備)」, u.equipDisabledDur>0時suppressed()對裝備來源
    # (u.eqNames)的stat/mods/adds條目視為抑制。無專屬欄位(who/dur/n/nMax/sameTargets皆
    # 全域欄位), 登記空集合避免R9誤判未知kind無登記。
    "destroyEquip": set(),
    "ignoreMitig": {"val"},  # 批157: 看破——與pierce對偶原語, 見damage() ignoreMitig消費端/R43。
    # who/dur/rate/rateScale/rateScaleDiv/everyRound皆全域欄位, 不重複列出; 本k僅專屬val
    # (批158機率制重修後, val已改為binary旗標(現行唯一用戶威武並昭恆寫1), 不再是批157時代
    # 「無視戰法mitig的扣點量」數值——真正的機率修飾語意改由全域rate+rateScale承載, 見damage()
    # 二元歸零消費端與tactics_parsed.json威武並昭effects[0]._note4; 對稱pierce登記val的既有
    # 慣例純粹保留欄位形狀); 不支援onKill, 現行唯一用戶威武並昭無此需求)。
    # 批K7: onKill(engine_wiring_gaps_misc族) —— 不立即套用, 改登記待hit()偵測到本單位親手
    # 擊敗某目標時才真正授予, 虎痴首次落地, 見上方別名「擊敗後授予」條目。
    "preAttackHook": {"hookKind", "coef", "scale", "guard",
                       "baseRate", "baseRateScale", "rateDecayStep",
                       "ampVal", "ampScale", "ampDur",
                       "winProb", "winProbScale", "winPickMin", "winPickMax", "winPool",
                       "loseProb", "loseProbScale", "healPct", "healScale",
                       # 批166(禁近似戰役chunk8 pass2, 雲聚影從A1): grantEffects(list, 僅
                       # hookKind=="redirectPre"讀取)——guard確定後就地inline套用的子效果,
                       # 見do_normal_attack()/doNormalAttack()對h["grantEffects"]的消費端。
                       "grantEffects"},
    # 批K7: engine_wiring_gaps_misc族 —— 「即將受到普通攻擊」真反應式掛鉤點, hookKind:
    # "redirectPre"(guard準則轉由隊友代承)/"healAllyPre"(coef/scale治療隨機隊友), 消費於
    # do_normal_attack()/doNormalAttack(), 雲聚影從/益其金鼓首次落地, 見上方別名「即將受到
    # 普通攻擊」條目。
    # 批92: rateScale/rateScaleDiv(雲聚影從「受武力影響」觸發率縮放缺口修復, 消費於
    # doNormalAttack()/do_normal_attack()對h.rateScale/h["rate_scale"]的新判讀)——不需在此
    # 逐k補列, 兩欄位早已登記於上方全域KNOWN_EFFECT_FIELDS(批62無雙CO批2「效果機率受屬性
    # 影響」條目, R9檢查式allowed=KNOWN_EFFECT_FIELDS|PER_KIND_FIELDS.get(k)|MISC_DISCLOSURE_
    # FIELDS三者聯集, 見本表開頭"故加進全域...不需要為每個k逐一在PER_KIND_FIELDS補列"註解),
    # 對preAttackHook自動生效, 無需重複註冊。
    # 無雙CO批4(最終批)新增hookKind:"contestPre"(堅強之花「角力」)專屬欄位——baseRate/
    # baseRateScale/rateDecayStep(動態衰減觸發機率, 每次觸發後遞減, own_round變動重置)/
    # ampVal/ampScale/ampDur(角力前對武力最高友軍套用的傷害提升)/winProb/winProbScale/
    # winPickMin/winPickMax/winPool(勝方分支隨機2~3種效果的候選池與機率)/loseProb/
    # loseProbScale/healPct/healScale(敗方分支治療)。消費於fireContestPre()/
    # fire_contest_pre(), 見engine.js/sgz.py同名函式docstring與co_wushuang.json堅強之花
    # _note詳細揭露(角力本身走完整do_normal_attack()/doNormalAttack()全pipeline, user
    # 權威裁決2026-07-13)。
    "regen": {"coef", "scale"},
    # 批K7: engine_wiring_gaps_misc族 —— 對稱dot的傷害版但方向是治療, 每回合各自結算, 消費
    # 於tick(), 乘敵不虞首次落地, 見上方別名「每回合恢復持續N回合」條目。
    "overflowStrike": {"coef", "kind", "overflowDiv", "accumScope"},
    # 批147(飛熊軍, 重啟檢查chunk3): accumScope:"teamHeal" —— 累計來源切換為team-wide
    # healDoneAccum(alliesOf(u)逐一加總, 觸發後歸零全隊), 區別於預設self-only
    # healOverflowAccum(離月既有用法, 未帶此欄位維持零回歸)。n/rate/ifLeader已在
    # KNOWN_EFFECT_FIELDS全域註冊(跨k通用), overflowStrikeFor()/overflow_strike_for()本批
    # 新增對三者的讀取消費, 見其docstring。
    # 批115新原語: own_round行動結算尾(自身完整行動——含全部戰法+普通攻擊——結束後才觸發,
    # 對稱applyOwnTurnEffects「行動前」但方向相反的新掛點overflowStrikeFor()/
    # overflow_strike_for()), 對敵軍單體造成傷害, 傷害率=coef×(1+healOverflowAccum/
    # overflowDiv)(overflowDiv預設10000)。healOverflowAccum為Unit新增累計欄位(全域, 見
    # engine.js/sgz.py Unit建構式), 累計「自身身為施療者的一切heal/regen效果因傷兵池已空/
    # 目標已滿編而被浪費掉的量」, 觸發後歸零。e["when"]["on"]刻意標記本批新增marker值
    # "ownActionEnd"(不對應任何既有反應式事件), 純作用是借用apply_effects()/applyEffects()
    # 既有的「非reactive呼叫一律跳過帶e.when.on效果」通用閘門, 使本效果不被channel(3)/(5)/
    # prep/main-coef等一般派發路徑誤套用(本k完全繞過apply_effects()的k分派管線, 由專屬新函式
    # 直接呼叫hit()結算)。離月「第3回合起,自身行動後對敵軍單體造成謀略傷害,傷害率受自身造成
    # 溢出治療量影響,觸發後重置累計進度」首次落地, 見tactics_parsed.json該戰法effects[2]
    # _note/_todo(f(overflow)曲線與overflowDiv皆為_est佔位, 待user戰報樣本校準)。
    # 批151(重啟檢查chunk7): healToCaster —— 連環計「相當於傷害值X%的治療給龐統自身」與val
    # (「回饋X%傷害給其他敵軍」)同一顆scale(intel), 消費端見hit()內dst.dmgShare.healCaster/
    # healPct(engine.js)/dst.dmg_share["healCaster"/"healPct"](sgz.py)。
    "dmgShare": {"val", "scale", "healToCaster"},
    # 批K7: engine_wiring_gaps_misc族 —— 目標受傷後額外對其隊友分攤傷害, 消費於hit(), 連環計
    # 首次落地, 見上方別名「受傷回饋隊友」條目。
    "counter": {"coef", "kind", "prob", "guardFor", "ofDamage", "debuffAttacker", "selfStack", "dynamicKind", "maxPerRound", "normalOnly", "lossScaleMax"},
    # 批91(chunk09 finding-09-6): lossScaleMax —— guardFor:"leader"分支專屬(counter_target_
    # binding族, 對稱debuffAttacker/selfStack同層級, 原樣透傳到counterGuards條目供hit()消費)。
    # 「受各自損失兵力影響,最多提高X%」(虎衛軍「傷害率36%→72%,受各自損失兵力影響,最多提高
    # 20%→40%」)——反擊者(guardFor執行者)自身當下已損失兵力比例(0~1, (START_TROOP-troop)/
    # START_TROOP)線性縮放本次反擊coef, 上限為此欄位指定值(取滿級0.4)。全庫首例, 見engine.js/
    # sgz.py hit()內counterGuards消費端新增分支。
    "selfDamage": {"coef", "kind"},
    # 批72新增: 「對自己造成傷害」代價子句原語(苦肉計「對自己造成兵刃傷害(傷害率40%)」首次
    # 落地)——施放時直接對caster自身走damage()結算(非hit(), 見engine.js/sgz.py applyEffects/
    # apply_effects k==="selfDamage"分支註解), 直接扣troop/計入wounded池。coef(傷害率)/
    # kind(phys/intel, 選填, 省略時fallback t.kind)兩欄位, 對稱既有dot/counter等k的coef+kind
    # 慣例。見上方別名「對自己造成傷害」條目(R20登記)。
    # 批62: normalOnly(批G既有引擎能力, 對稱既有redirect/amp/mitig已支援的normalOnly慣例,
    # 見engine.js「批G: e.normalOnly」註解)——限定此反擊只在受到普通攻擊(isNormal=true)時
    # 觸發, 引擎自批G即支援但全庫過去無任何counter效果實際使用過此欄位, 故PER_KIND_FIELDS
    # registration 缺口延遲至今才現形(非新能力, 純粹補登記)。同戰身先「1回合內受到普通攻擊
    # 後...對敵軍單體造成一次兵刃傷害」首次在counter上實際使用此欄位。
    # 行為稽核修復(批M): dynamicKind —— 反擊傷害類型改用觸發本次事件的「來襲攻擊」kind參數
    # (而非counter物件自身儲存的固定kind), 對稱既有normalOnly/ofDamage同層級旗標, 溯江搖櫓
    # 首次落地, 見engine.js/sgz.py hit()內counter消費端註解。
    # 批58: maxPerRound(選填, int) —— 「每回合最多觸發N次」上限, 對稱既有counterGuards
    # (guardFor:"leader"分支, 已用hitFlags硬編碼1次/回合)但這裡是「持有者自己受擊自己反擊」
    # 的一般counter路徑, 過去完全無此上限(每次受擊各自獨立擲prob, 同一回合被打幾次就可能反擊
    # 幾次)。省略時向後相容(無上限, 全庫既有counter資料行為不變)。見engine.js/sgz.py
    # counterFireCount/counter_fire_count(u自己own_round重置一次的Map/dict, 鍵=counter實例
    # 本身, 計數已觸發次數達maxPerRound即跳過, 不再擲prob), 千里走單騎「反擊...每回合最多
    # 觸發1次」首次落地(user抓錯: 舊版此上限完全未編碼)。全庫掃描(grep data/tactics.json
    # 「每回合最多」)另一筆counter族候選虎衛軍已由counterGuards硬編碼上限涵蓋, 不需此欄位。
    # guardFor: 批28 B1, 守護式反擊("leader"=登記進主將counter_guards, 由代為受擊者反擊)。
    # 批K: ofDamage(engine_wiring_gaps_misc族) —— 依本次受到的實際傷害量比例反彈(對稱heal
    # 既有ofDamage), 荊棘裝備首次落地(equips_parsed.json, 不受本linter掃描但登記備查), 見
    # 上方別名「counter依本次傷害量比例輸出」條目。debuffAttacker/selfStack(counter_target_
    # binding族) —— guardFor反擊觸發後對攻擊者/反擊執行者的額外副作用, 消費於hit()內
    # counter_guards迴圈(非apply_effects的k派發), 古之惡來/虎衛軍首次落地, 見上方別名
    # 「guardFor反擊精確綁定同一人」條目。
    "taunt": {"tauntTarget"},  # 批K: tauntTarget(force_attack_reverse族) —— "leader"/"select",
    # 定謀貴決/武鋒陣首次落地, 見上方別名「反向taunt」條目。
    "preDmgHook": {"hookKind", "val", "step", "max", "dmgType", "pct", "delayRounds", "reducePct",
                   "afterSteps", "selfAmp", "mitigPct", "mitigPctIfLeaderIs",
                   "effects"},  # 批165(禁近似戰役chunk7 pass2, 蕙質蘭心A1新hookKind
    # "statBuffOnHits"): effects(待套用效果陣列, 首次達afterSteps門檻時一次性套用), 對其餘
    # hookKind是no-op。見engine.js/sgz.py hit()尾端消費端。
    # 批159(禁近似戰役chunk1 pass2): hookKind:"resourceMitig"專屬——mitigPct(受到傷害時消耗
    # 共享資源池可抵擋的比例上限)/mitigPctIfLeaderIs({names,val}, 指定武將統領時上限比例改為
    # val, 對稱既有ifLeaderIs同族但作用在preDmgHook push端而非整段效果閘門)。丹陽兵首次落地,
    # 見engine.js/sgz.py damage()消費端hookKind==="resourceMitig"分支(讀取holder.danyangPool
    # 共享池, holder由push端存caster物件參照, 見k=="preDmgHook"分支)。
    "danyangFill": set(),  # 批159(禁近似戰役chunk1 pass2): 全新k, 僅用everyRound+broadcast+
    # decayPct(全域欄位, 見KNOWN_EFFECT_FIELDS)驅動, 本身無專屬效果欄位。「每回合開始前, 根據
    # 上一回合我軍全體造成的兵刃傷害獲得一定比例丹陽兵, 可疊加」+「丹陽兵數量每回合衰減10%」,
    # 丹陽兵首次落地, 見engine.js/sgz.py k=="danyangFill"分支(讀取ally._physDmgThisRound累計,
    # 寫入caster.danyangPool共享池)。
    # 批147(蕙質蘭心, 重啟檢查chunk3): selfAmp(true/省略) —— hookKind:"stepMitig"專屬旗標,
    # 同一組val/step/max/hits既表達「受到傷害降低」(dst迴圈消費, 既有)也表達「造成傷害降低」
    # (src迴圈新增消費, 只讀不遞增hits), 見damage()/engine.js同名分支docstring。
    # 批K: pre_damage_intercept族, 消費於damage()內, 見上方別名「傷害結算前攔截」條目。
    # 批125(R9登記) → 批156(消費端補上, 重啟檢查戰役收尾技術債專批): afterSteps(捨身救主
    # hookKind:"doubleTrigger"「降低5次後...35%機率將該次傷害視為2次」的門檻步數)——過去
    # 引擎反應式事件廣播每次傷害固定觸發一次, 無「同一次傷害重複廣播」的原語, 是資料寫了
    # 引擎沒接的死資料(批145誠實揭露)。批156新增: push端(preDmgHook註冊)補傳afterSteps/
    # scale/scaleDiv/base四欄位(過去只複製val/step/max/hits/rate/dmgType/pct/delayRounds/
    # reducePct/dur/selfAmp), hit()尾端(counterGuards段之後、return dmg之前, 對稱engine.js/
    # sgz.py)新增doubleTrigger消費: afterSteps門檻(讀同preDmgHooks陣列裡本戰法自己的
    # non-selfAmp stepMitig掛鉤hits)通過後, rate×rateScaleOf(dst,scale)擲骰命中則重播
    # onEvent(急救等on:"damaged"反應式)+fireCounters/fire_counters(反擊, 抽出既有反擊迴圈為
    # 共用函式), 不重複扣troop、不重播onDeal。現與同族stepMitig/probMitig/deferSettle一致,
    # 已消費, 非死資料。
    "strike": {"sameTarget", "coef", "kind", "thenAmp", "ifProxyTargetIsLeader"},  # 批K: once_consumable族消費端(十二
    # 奇策)/engine_wiring_gaps_misc族(驍健神行沿用tgt同目標追加攻擊)——coef/kind為本k實際
    # 使用的傷害參數(對稱dot/counter等其他k各自登記coef/kind的既有慣例, 非全域欄位);
    # targetSel/ifTargetHas/ifArmed皆屬既有全域或已登記欄位, 這裡額外只需登記sameTarget
    # (沿用tgt而非重新選標), 見上方別名「同一次觸發同一目標的追加傷害」條目。無雙CO批2新增
    # thenAmp({val,scale,scaleDiv,dur}): strike命中後對同一個目標fused套用一段amp debuff,
    # 保證傷害與debuff atomic綁定同一目標同一次觸發(反應式派發路徑每個effects物件各自獨立
    # apply_effects呼叫, sameTargets機制無法跨越銜接, 故不用另一個k=="amp"效果表達, 見k==
    # "strike"實作註解thenAmp區段), 純潔之花(CO小喬)「並使其造成的傷害降低30%」首次使用。
    # 本批同時修復strike隨機選標分支為filter-then-pick(見k=="strike"實作, 純bugfix非新欄位)。
    # 批125(R9登記, 資料端已用但引擎未消費, 誠實揭露非孤兒清除): ifProxyTargetIsLeader
    # (垂心萬物「proxyNormal命中敵主將後額外100%兵刃」)——proxyNormal(k=="proxyNormal")內部
    # 直接呼叫doNormalAttack()代打完整普攻, 其實際選中的目標是doNormalAttack()內部
    # pickTargetChaos()的私有變數, 不會透過_mainHitTgt/opt.evtTarget等既有機制曝露給同一
    # 戰法內排在後面的strike(when.on:"proxyNormal")效果段——該戰法_todo已詳細記錄此為結構性
    # 缺口(需擴充proxyNormal回傳其選中目標供後續效果鏈接), 禁近似令下不臆造。此處登記純粹是
    # 「資料層已宣告此欄位, 但目前無消費端」的誠實狀態(when.on:"proxyNormal"本身也不是任何
    # 反應式派發函式實際廣播的事件名, 純資料佔位)——若未來真正實作此鏈接機制, 應同步移除
    # 本則註解。
    "shield": {"amt", "pct", "shieldCtrlImmune"}, "dodge": {"prob"}, "surehit": set(),
    # 無雙CO批5: shieldCtrlImmune({prob,scale,scaleDiv}) —— 護盾存在期間, 被施加控制狀態時
    # 以機率(可受scale縮放)完全免疫該次施加, 掛在shield物件本身(u.shield.ctrlImmune)隨護盾
    # 生命週期存續。scale/scaleDiv本身已是KNOWN_EFFECT_FIELDS全域欄位(shield的pct亦受其
    # 縮放, 見k=="shield"分支), 不重複於此列出。伏盾反攻(CO星彩)首次落地。
    "ifShieldSurvives": {"coef", "kind"},
    # 無雙CO批5新原語: ifShieldSurvives(延遲條件傷害) —— 施放下一個own_round(持有者自己
    # 行動前)檢查施放者自身護盾是否仍存在(shieldHp>0), 存在則造成一次性延遲傷害, 見engine.js/
    # sgz.py resolvePendingShieldStrike()/resolve_pending_shield_strike()(對稱settleTick/
    # dotSettle既有own_round-before-action掛點)。coef/kind為本k實際使用的傷害參數(對稱dot/
    # counter/strike等其他k各自登記coef/kind的既有慣例, 非全域欄位); who/n/nMax屬既有全域
    # 欄位, 不重複列出。伏盾反攻(CO星彩)首次落地。
    "untargetable": set(),  # 無雙CO批2新原語: 免被普攻選中(dur/who皆屬既有全域欄位, 本k無
    # 額外專屬欄位)。u.untargetableDur/untargetable_dur剩餘回合數旗標, 消費端見
    # doNormalAttack()/do_normal_attack()「排除出普攻隨機目標池」過濾。純潔之花(CO小喬)
    # 「小喬將不會被選定為普通攻擊目標」首次落地。
    "healblock": set(), "lifesteal": {"val", "valLeader", "maxStack", "maxStacks", "dmgType"},
    "rateup": {"val", "prepOnly", "nativeOnly", "inheritedOnly", "valLeader",
               "skipPrep", "skipPrepDur", "skipPrepRate", "skipPrepRateLeader",
               # 批172(麾軍結陣): valIfNativePrep(依「持有者自己native tactic是否為準備戰法」
               # 二擇一, 對稱既有valLeader但判斷軸不同, 見engine.js/sgz.py nativeIsPrep()/
               # native_is_prep()消費端) + scaleBase(覆蓋rateScaleOf預設基準點100, 供
               # forcePlusCommand等雙屬性和族群標記, 見rateScaleOf同批新增分支)。
               "valIfNativePrep", "scaleBase"},
    "skipPrepChance": {"val"},  # 兵書批E0(疾戰突圍首例): 授予u.skipPrepChance機率值, 消費端
    # 見engine.js/sgz.py needsPrep判定當下rnd()<u.skipPrepChance(語意=發動時才擲骰, 對稱
    # k=="skipPrep"資源池但這裡是「每次判定各自機率」而非「預先存好的可消耗次數」)。批160
    # (禁近似戰役chunk2 A建, 奇兵間道首次於tactics_parsed.json使用此k, 過去僅見於
    # bingshu_parsed.json): 補e["scale"]/e["rateScale"]消費(engine.js/sgz.py同批新增段落),
    # scale/rateScale/who/dur皆為既有全域欄位(見KNOWN_EFFECT_FIELDS), 本k僅val為專屬欄位。
    # 批84: lifesteal.valLeader —— 對賬時發現經天緯地資料已寫valLeader(「自身為主將時,攻心
    # 效果提高至10%→20%」)但引擎lifesteal分支從未讀取(rateup分支才有), 屬既R9登記缺口
    # 兼真缺口雙重問題, 已補上engine.js/sgz.py k=="lifesteal"消費端(見兩檔案「批84」註解),
    # 此處連帶登記, 使valLeader在lifesteal下不再是幽靈欄位。
    # 批122: lifesteal.maxStack/maxStacks —— 經天緯地「可疊加3次攻心值」真叠層接線
    # (engine.js/sgz.py k=="lifesteal" 以 slot 鍵並存最多N層; 滿層刷新最短dur), 補白名單。
    # 批84: rateup.skipPrep/skipPrepDur/skipPrepRate/skipPrepRateLeader —— 批83新增「跳過
    # 準備」原語家族(見engine.js/sgz.py「批83」註解, ENGINE_CAPABILITY_ALIASES「跳過準備」
    # 條目), 落地時登記進PER_KIND_FIELDS漏了本表, 純粹R9登記缺口(非真缺口, 消費端批83已
    # 存在)。skipPrep: truthy旗標, 獨立原語直接授予跳過準備狀態; skipPrepDur: 跳過準備
    # 附加時搭配rateup使用時的持續回合數(預設沿用e.dur); skipPrepRate/skipPrepRateLeader:
    # rateup觸發時是否額外授予跳過準備狀態的子機率(主將可用不同值), 錦囊妙計「觸發時另有
    # 35%跳過準備(主將100%)」首次落地。
    # 無雙CO批2新增 valLeader: 效果級「施放者為隊伍主將時, 整個改用此替代值」取代e.val, 對稱
    # rateLeader(e.rate的主將替代值)/coefLeader(t.coef的主將替代值)命名家族但作用於e.val,
    # 保證同一次e.rate擲骰命中只產生一個確定結果(不像base+topup兩條rateup並存可能各自獨立
    # 擲骰造成部分套用), 見k=="rateup"分支valLeader實作註解。鬼神之女(CO呂玲綺)「自帶主動
    # 戰法發動率提升8%(自身為主將時提升至15%)」首次使用。目前僅k=="rateup"接線(未擴及
    # chargeup/amp/mitig等其他讀e.val的k, 見其定義處docstring技術理由——如需擴充應另行評估
    # 各k的dedup key機制是否相容, 非本批範圍)。
    "chargeup": {"val", "prepOnly", "nativeOnly", "leaderBonus"}, "healBoost": {"val"},
    "healGiven": {"val"}, "fakeReport": set(),
    "dispel": {"what", "stats", "statMult", "statDur", "statMaxStack"},
    # 批119工單B: dispel+stats/statMult/statDur/statMaxStack companion —— 「單擲四效」重構
    # (扶危定傾原4個獨立rate:0.4+everyRound效果〔dispel+3個stat mult〕合併為單一dispel效果,
    # 共用同一次擲骰), 對稱既有k=="stat"+e["stats"](批113, stackKey家族單擲雙漲)但這裡是
    # 「dispel觸發同時驅動stat mult」跨k companion, 非同k內部欄位。見engine.js/sgz.py
    # k=="dispel"分支「批119工單B」註解、tactics_parsed.json扶危定傾effects[2]._note。
    "heal": {"coef", "once", "rate", "ofDamage",
                                                                              "all", "preferLowest", "sharedPool", "maxPerRound",
                                                                              "ofMissingTroop", "timesRandom", "stealFromHealed",
                                                                              # 批166(禁近似戰役chunk8 pass2, 陷陣營A1/青州兵A2/A3):
                                                                              # ifLeaderIsScale({names,scale,scaleDiv})——條件式疊乘一個
                                                                              # 「額外」scale係數(magnitude, 乘積非topup); ifLeaderIsRateScale
                                                                              # (同結構)——同一族但縮放的是觸發率(evRate); healScaleByTeamDmgTaken
                                                                              # ({div})——我軍全體累計受敵傷害代入治療倍率, 三者見k=="heal"分支/
                                                                              # on_hit_effect_tacs評率計算消費端。
                                                                              "ifLeaderIsScale", "ifLeaderIsRateScale", "healScaleByTeamDmgTaken",
                                                                              # 皇馬槍定稿: requireJiuJi —— 急救授予窗閘門(草船借箭),
                                                                              # 僅 eventTarget.jiuJiUntil>=ownRound 才 ofDamage 治療。
                                                                              "requireJiuJi",
                                                                              # 批134: coefPerEnemyDotType(dot_type_diversity族) ——
                                                                              # coef本身=係數×count_enemy_dot_types(enemies), 取代e.coef,
                                                                              # 對稱既有e.valPerEnemyCmdPassive(見PER_KIND_FIELDS["mitig"]
                                                                              # 已登記)「係數×計數函式」慣例。興雲布雨「敵軍每持有1種持續
                                                                              # 傷害狀態,便治療我軍單體一次」首次落地, 見apply_effects/
                                                                              # applyEffects k=="heal"分支hcoef計算式。
                                                                              "coefPerEnemyDotType",
                                                                              # 批164(禁近似戰役chunk6 pass2, 移花接木A1新原語):
                                                                              # requireActiveWindow —— 只在holder.activeWindowDur/
                                                                              # active_window_dur>0(母ACTIVE戰法本回合仍在k=="activeWindow"
                                                                              # 設定的啟動窗內)時才放行, 取代舊版per-event各自擲t.rate的
                                                                              # 近似, 見healedFor()/healed_for()新增消費端。移花接木首次落地。
                                                                              "requireActiveWindow",
                                                                              # 批164(結盟A1新原語): requireAllyLock —— 只在hurt(本次受
                                                                              # 治療者)恰好是holder.allyLock/ally_lock(見k=="allyLock"施放
                                                                              # 端「選擇一名異性友軍」鎖定對象)時才放行, 取代舊版
                                                                              # who:"otherAlly"監聽「隊中任一其他人」的過寬近似, 見
                                                                              # healedFor()/healed_for()新增消費端。結盟首次落地。
                                                                              "requireAllyLock",
                                                                              # 批167(禁近似戰役chunk9, 魚鱗陣A3): rateScaleFromLeader(陣列)
                                                                              # —— 同k=="block"同名欄位(見上方PER_KIND_FIELDS["block"]),
                                                                              # 觸發率受我軍主將複數屬性複合縮放。
                                                                              "rateScaleFromLeader"},
    # 皇馬槍定稿: k=="jiuJi" —— active 成功發動時授予 n 名友軍急救窗(jiuJiUntil),
    # 供 heal.requireJiuJi 閘門消費。見 engine.js/sgz.py applyEffects k==="jiuJi"。
    "jiuJi": {"n", "dur"},
    # 批112: stealFromHealed(truthy旗標, transfer轉移族) —— 「敵軍受到治療時...將其中X%轉移到
    # 自身」的「轉移」語意補全(權僭九鼎)。只能與e.ofDamage+when.on:"healed"組合使用(見engine.js/
    # sgz.py k=="heal"分支): holder(施放者)經由healedFor()/healed_for()實際獲得的這筆治療量
    # (already-clamped actual), 同步從tgt(這次被治療的敵軍本人)troop等量扣回、wounded等量
    # 回補(直接記帳, 非damage()結算, 不算殺敵/不觸發受傷反應式)——真正的zero-sum轉移, 取代
    # 過去(批J)「自身獲得X%」半句鏡像複製(敵方治療完全未被扣減)的不完整落地。
    # 批89: timesRandom([min,max]) —— 「每回合治療N次(N為min~max均勻隨機整數)」重複次數
    # (深藏若虛「每回合治療自身1-3次」), 見engine.js/sgz.py k==="heal"分支times_count/timesCount
    # 計算, 對稱既有hitsRepeat(傷害段的多次獨立命中)但作用在heal段。
    # 批64(離月C8圖文不符覆核): maxPerRound(僅on:"healed"反應式heal生效) —— 對稱既有counter
    # 的同名欄位(見PER_KIND_FIELDS["counter"]), 通用化為healed_for()「每回合最多觸發N次」
    # 上限(react_fire_count計數器, 取代過去healed_for()一律用hit_flags(每回合最多1次)節流的
    # 較嚴格預設)。離月「自身受到治療時...每回合最多觸發5次」首次使用。
    # 批64(奉令平虜): ofMissingTroop(truthy) —— 「治療率X%, 受已損兵力影響」的治療基準:
    # 治療量=coef×受療者已損兵力(START_TROOP-troop), 取代屬性公式基準(coef×healBase×scale),
    # 與ofDamage(事件量基準)互斥擇一, 見engine.js/sgz.py heal分支perWant/per_want計算與
    # 「已損兵力=受療者的」語意判讀註解。奉令平虜onEveryN內heal首次使用。
    "extendBuff": {"extendBy", "counterEvery", "onEveryN"},
    # 批64(奉令平虜全戰法重建): k=="extendBuff" —— on:"buffed"事件(友軍獲得功能性增益時)的
    # 唯一消費k類型, 由buffedFor()/buffed_for()派發函式inline處理(不經applyEffects的k分派,
    # 對稱既有counter掛在hit()消費的「派發函式自持語意」慣例): 擲骰(rate/rateLeader/rateScale
    # 皆為既有全域欄位)命中則延長「觸發本次事件的那個增益」extendBy回合(預設1), 持有者終身
    # 計數器(buffExtendCount/buff_extend_count)每滿counterEvery次, 對隨機存活我軍1人(以
    # evtTarget傳入)套用onEveryN效果陣列(各效果掛who:"eventTarget"精確綁定同一人)。見
    # engine.js/sgz.py buffedFor()/buffed_for() docstring與奉令平虜tactics_parsed.json _note。
    "statOnBuff": {"stat", "add"},
    # 批106: k=="statOnBuff" —— on:"buffed"事件的第二種消費k類型(與extendBuff同層級, 一併由
    # buffedFor()/buffed_for()派發函式inline處理, 不經applyEffects的通用k分派), 弓腰姬「每有
    # 一次功能性增益施加到自身+18武力, 最多疊加5次」首次落地(取代舊fromStack即時計數快照,
    # 見engine.js/sgz.py countActiveBuffTypes()新增分支_note)。dur/maxStack/when/who皆為既有
    # 全域欄位, 本k只新增stat(欲加成的屬性名, 弓腰姬用"force")/add(平點加成量, 弓腰姬用18)。
    "buffCountArm": set(),
    # 批106: k=="buffCountArm" —— prep一次性「訂閱」旗標(見applyEffects/apply_effects同名
    # 分支), 只設caster.buffCountArmed=true, 不需任何額外欄位(who雖為既有全域欄位但本k實質
    # 恆自我作用, 資料層填"self"僅供文件可讀性)。
    "normalRider": {"coef", "kind", "bonusPerBuff", "buffTypes"},
    # 批106: k=="normalRider" —— 「普攻前」單體傷害rider(弓腰姬首次落地, 見engine.js/sgz.py
    # applyEffects()/apply_effects()同名分支+doNormalAttack()/do_normal_attack()內
    # fireNormalAtkRiders()/fire_normal_atk_riders()消費端)。prep一次性註冊到
    # caster.normalAtkRiders, 之後每一次真正的普攻instance(主攻擊本體+每一次連擊extra)各自
    # 觸發一次完整傷害包(主傷coef+功能性增益加成傷bonusPerBuff×N, N=countActiveBuffTypes(u,
    # buffTypes)即時快照)。rate為既有全域欄位(觸發率, 弓腰姬用1=100%)。
    # 批22: heal 的 rate 欄位 —— 效果級 e.when.on(急救類反應式治療, 如陷陣營/雲聚影從/長健/
    # 三軍之眾)專用的「本次觸發機率」(區分於戰法整體 t.rate), 見 engine.js/sgz.py 的
    # onHitEffectTacs/onHitEq/onHitBs 註解。
    # 批33: heal 的 ofDamage 欄位 —— 傷害比例治療(非屬性公式), 治療量=ofDamage×本次觸發事件的
    # 實際傷害量(dmg 由反應式呼叫端傳入), 與 coef/scale 屬性公式互斥擇一, 見草船借箭。
    # 批F: heal 選標對齊本文全面改造新增3個heal專屬欄位(who/n/nMax/targetSel已是全域欄位,
    # 不重複於此列出) —— all: 「我軍全體」精確表達(對稱amp/mitig/stat等效果種類既有
    # 「who:ally無n→全體」通用慣例, heal過去無此路徑, 見金丹秘術); preferLowest: 群體治療時
    # 優先完全恢復兵力最低者(青州兵「優先完全恢復我軍兵力最低單體」); sharedPool: 總治療量
    # 一次算出後依序填滿(對應「總治療率」分攤語意, 與preferLowest常搭配使用, 見青州兵/既有
    # sgz.py 批52 selftest 142號斷言)。三者皆只在 k=="heal" 分支實作(非跨k通用欄位), 故歸入
    # PER_KIND_FIELDS 而非 KNOWN_EFFECT_FIELDS。
    # 批J(禁近似令-transfer轉移族): redirect新增guardFor欄位——對稱既有counter的
    # guardFor:"leader"(守護式反擊), 這裡是「單次全額(或e.share指定比例)代承」模式: 登記進
    # allies[0].absorbGuards/absorb_guards, 由hit()在主將受普攻時只轉移「這一下」的傷害(古之
    # 惡來「...隨後為我軍主將承擔此次普通攻擊」), 見engine.js/sgz.py redirect分支對
    # e.guardFor==="leader"的判斷。guard欄位新增合法值"random_sub"(隨機非主將副將, 夢中弒臣
    # 「使隨機副將為自己分擔」), 沿用既有guard欄位本身(R9只檢查欄位名而非列舉值), 不需額外
    # 登記。
    # 批166(禁近似戰役chunk8 pass2, 鎮扼防拒A3): alsoApply(list)——guard確定後就地inline套用
    # 的子效果, 使援護與休整精確綁定同一位guard, 見k=="redirect"分支消費端。
    "redirect": {"guard", "share", "normalOnly", "guardFor", "alsoApply"},
    "settle": {"init", "max", "base", "per", "perStackFrom", "singleTarget", "rateMaxCommand",
               "dispelTriggersBurst", "clearCasterCdOnBurst", "normalOnly"},
    # 批K: perStackFrom(讀取指定stackId的疊層數代入coef公式)/singleTarget(結算只打單一目標
    # 而非整隊)(dynamic_coef_from_counter族), 密計誅逆首次落地, 見上方別名「settle讀取指定
    # 疊層計數器」條目。
    # 批162(禁近似戰役chunk4 B錨解除): rateMaxCommand(選填, 0~1) —— 選標機率分流: 該機率選
    # 統率最高, 餘下機率落回引擎預設單體選標(pickTarget/pick_target)。省略時維持既有100%
    # 確定性max(command), 毒泉拒蜀「80%機率選擇統率最高的敵軍武將」首次使用, 日版wiki agy
    # 查證確認20%分支語意, 見engine.js/sgz.py k=="settle"分支docstring。
    # 批162(禁近似戰役chunk4 A建): dispelTriggersBurst(選填, truthy) —— 「消失時(含淨化)」
    # 提前結算爆發(對稱到期/疊滿既有爆發路徑), 見engine.js/sgz.py fireSettleBurst/
    # fire_settle_burst()共用核心+dispelUnit()/dispel_unit()新增掛點。clearCasterCdOnBurst
    # (選填, truthy) —— 爆發時額外清空s.caster自身全部戰法冷卻。兩者皆opt-in, 省略時零回歸
    # (密計誅逆等其餘settle用例不受影響), 毒泉拒蜀「消失時(含淨化)...並解除自身全部戰法的
    # 冷卻狀態」首次同時使用兩旗標。
    # 批J: stealStat(偷屬性) —— stat(欲偷的屬性名)/amount(基礎欲偷量, 受scale縮放)/
    # recipientSel(targetSel準則字串, 從allies挑受益者, 省略時預設caster本身)。who/dur/scale/
    # scaleDiv/everyRound/rate皆屬KNOWN_EFFECT_FIELDS全域欄位, 不重複於此列出。見
    # engine.js/sgz.py k==="stealStat"分支, 雁行陣「使我軍統率最低單體偷取敵軍全體10點統率」
    # 首次落地, engine_limitations.md本批新節。
    "stealStat": {"stat", "amount", "recipientSel", "statOptions", "victimIsTgt",
                  "stats", "victimGender", "victimN", "victimSel"},
    # 批175(SP劉曄計定謀決改版): victimSel(targetSel準則字串, 如"maxIntel"/"maxForce") ——
    # 對稱既有recipientSel走pickByCriterion, 但作用於victim側(從victimPool中精確鎖定準則
    # 最高/低者單體), 取代既有「全體都各自貢獻」(victimPool無victimSel/victimN時)或「隨機
    # N名」(victimN)語意。「偷取敵軍智力最高武將...」首次落地, 見engine.js/sgz.py
    # k==="stealStat"消費端新增區塊。
    # 批K: statOptions(陣列) —— 每次觸發隨機從陣列選一個屬性欄位偷取(至柔動剛「任一屬性」),
    # 見上方別名「任一屬性隨機三選一」條目。
    # 禁近似令-批L: victimIsTgt(bool) —— 受害者精確鎖定「本次反應式事件的另一方」(apply_effects
    # 第2參數tgt, 於on_hit反應式呼叫時=攻擊者), 對稱who=="eventTarget"精確選標精神但stealStat
    # 有自己的targeting早退路徑不經過通用dests/who pipeline, 故另立此欄位。先登死士首次落地。
    # 批97: stats(陣列) —— 「同時偷取多項屬性, 但victim/recipient選標只共用同一次」(對稱
    # statOptions三選一但語意是「全部都偷」, 見k==="stealStat"分支註解), recipientSel也新增
    # 特例值"selfAndAlly"(受益者=施放者本人必定+隨機一名其他友軍, 兩者各拿完整偷取量);
    # victimGender("Male"/"Female"或中文男/女, victim池性別過濾, 對稱ifGender但是victim側
    # 而非caster側binary開關); victimN(從victim池隨機挑N名, 取代既有victimPool全員都各自
    # 貢獻的全體語意)。顧盼生姿(user 2026-07-22官方調整公告本文)首次落地三者。
    # 批J: transferMitig(把來源側當下實際持有的正向mitig buff實例整個搬到去向側隨機一人身上)
    # ——from/to(各為"enemy"/"ally", 指定來源/去向側)。dur屬KNOWN_EFFECT_FIELDS全域欄位。見
    # engine.js/sgz.py k==="transferMitig"分支, 雁行陣「轉移傷害降低」首次落地。
    "transferMitig": {"from", "to"},
    # 批J: transferDebuff(把來源側群體當下實際持有的負面狀態隨機挑n~nMax種不同種類整個搬到
    # 去向側隨機單位身上)——from/to同transferMitig。n/nMax/dur皆屬KNOWN_EFFECT_FIELDS全域
    # 欄位。見engine.js/sgz.py k==="transferDebuff"分支, 雁行陣「轉移負面狀態」首次落地。
    "transferDebuff": {"from", "to"},
    "block": {"val", "times", "expireRounds", "grantRigorous", "grantRigorousDur", "rateScaleFromLeader"},  # 批22: 次數型格擋(抵禦/警戒同族) —— val:1.0全擋/0.x部分減傷, times:剩餘次數
    # 批165(禁近似戰役chunk7 pass2, 赴湯蹈火A1): grantRigorous(布林)+grantRigorousDur(選填,
    # 未帶則fallback e.dur或2) —— 「並使其進入嚴密狀態」與抵禦授予同一次骰同步套用, 見
    # engine.js/sgz.py k=="block"消費端grantRigorous分支。
    # 批167(禁近似戰役chunk9, 魚鱗陣A2): rateScaleFromLeader(陣列) —— 觸發率受【我軍主將】
    # (非持有者自身)複數屬性複合縮放, 逐項疊乘, 見onHitEffectTacs評率消費端。
    # 無雙CO批3新增 expireRounds: 「持續N回合, 過期未消耗則作廢」的計時機制(對稱既有
    # e.broadcast「相一全局round-start」慣例但方向是清理), 與既有block「不限時, 持續到被
    # 消耗為止」(機鑑先識等全庫既有資料, 未帶此欄位)並存不衝突, 見engine.js/sgz.py
    # pushBlock()/push_block()新增roundExpireAt/round_expire_at參數與新增模組函式
    # expireTimedBlocks()/expire_timed_blocks()。坐釣鯨鰲(CO朱然)「獲得1次抵禦, 持續1回合」
    # 首次落地。
    "chargeAdd": {"max"},  # 批A(11筆高嚴重重建): 「可消耗資源池」獲得端(死戰不退「蓄威」),
    # max=封頂層數(預設20); 觸發機率靠effects級通用的e.rate(見KNOWN_EFFECT_FIELDS)+
    # when.on:"damaged"反應式擲骰通道, 非chargeAdd自身欄位。見engine.js/sgz.py Unit.charge/
    # self.charge欄位, engine_limitations.md第46節。
    "armWatch": {"elseCoef", "elseKind"},  # 批162(禁近似戰役chunk4 A建, 擊其惰歸A1+A2):
    # 「自身在下回合行動前, 若受到超過X的傷害則[if分支], 否則[else分支]」的武裝窗設定端。無
    # e.when(非反應式), 隨母戰法(ACTIVE)本次成功發動時的非反應式effects派發一併觸發, 寫入
    # caster.pendingElseWatch(見Unit建構式該欄位docstring)。elseCoef/elseKind=窗口到期未消耗
    # 時對敵軍全體造成的傷害率/類型(由resolveArmedWatch()讀取, fight()主迴圈own_round-
    # before-action掛點, 對稱既有resolvePendingShieldStrike同一時點但觸發方向相反)。if分支
    # (heal/mitig等)另掛e.requireWatch閘門(見KNOWN_EFFECT_FIELDS登記)消費同一份窗記錄。見
    # engine.js/sgz.py applyEffects()/apply_effects() k=="armWatch"分支, 擊其惰歸首次落地。
    "mutualStrike": {"coef", "kind", "bTargetSel"},  # 批162(禁近似戰役chunk4 A建, 梳妝擲戟A1):
    # 敵方陣營內部兩個單位(敵主將=enemies[0]固定+敵方武力最高的副將, 皆非施法者本人)互相發動
    # 一次定額兵刃攻擊, 與duel(caster vs指定敵方單體, 雙方各自真普攻)語意/結構皆不同, 禁用
    # duel頂替。coef/kind=定額傷害率/類型; bTargetSel(選填, 預設"maxForce")=另一方(排除
    # enemies[0]後)的選標準則, 供pickByCriterion/pick_by_criterion消費。when(選填,
    # {from:N}等round窗)由k本身自行呼叫roundOk()/round_ok()判定(非母戰法prep/反應式流程涵蓋
    # 範圍, 見engine.js/sgz.py k=="mutualStrike"分支docstring)。梳妝擲戟「第2回合起發動時
    # 額外使敵軍主將與武力最高的副將互相發動1次兵刃攻擊」首次落地。
    "chargeConsume": {"coef", "kind", "decayPer", "maxChain"},  # 批A: 「可消耗資源池」消耗端,
    # coef=每次消耗造成的傷害率, kind=傷害類型, decayPer=每次觸發後機率遞減量(預設0.08),
    # maxChain=單次普攻事件最多觸發次數(預設5, 見chargeConsumedThisAtk/charge_consumed_this_atk
    # ——批162改為每次k==="chargeConsume"反應式進入時歸零, 對應原文「每次普攻後最多觸發5次」,
    # 取代舊版chargeConsumedThisRound逐回合歸零的過寬計數)。基礎機率靠effects級通用的
    # e.rate/e.scale(見KNOWN_EFFECT_FIELDS)。
    "capture": {"altCoef"},  # 批52j: 捕獲(暗箭難防獨立狀態) —— altCoef(選填, 預設5.3): 已有
    # 敵軍武將被捕獲時, 本次改對該已捕獲者造成altCoef傷害率直傷(取代再次擲rate捕獲判定), 見
    # engine.js/sgz.py k=="capture"分支對e.altCoef的讀取。n/dur/rate/scale/scaleDiv 皆屬
    # KNOWN_EFFECT_FIELDS全域欄位(捕獲判定的目標數/持續回合/發動率/受速度等屬性縮放), 不重複
    # 於此列出。
    "proxyNormal": {"srcSel", "ifNoExtra", "ifHasExtra"},  # 批52i: 代理完整普通攻擊(垂心萬物
    # 「若其不處於連擊狀態則使...對敵軍單體發動一次普通攻擊」) —— srcSel(依準則挑選出手的
    # 我軍武將, 如maxForce=武力最高)、ifNoExtra/ifHasExtra(選填, 依代理出手者當下是否處於
    # 連擊狀態決定本效果是否觸發, 與proxyHit互斥搭配表達「非連擊才代打完整普攻, 連擊時改另一
    # 效果」的分支對), 見engine.js/sgz.py k=="proxyNormal"分支(doNormalAttack/do_normal_attack
    # 完整管線代打, 含突擊/everyN/連擊)。
    "proxyHit": {"srcSel", "checkSrcSel", "ifNoExtra", "ifHasExtra", "coef", "kind"},  # 批52i:
    # 代理單次直傷(垂心萬物「連擊時改謀略90%」分支) —— checkSrcSel(依準則挑選「檢查連擊狀態」
    # 的對象, 可與srcSel出手者不同人)、srcSel(依準則挑選實際出手的我軍武將)、ifNoExtra/
    # ifHasExtra(同proxyNormal, 依checkSrcSel挑出的人當下是否連擊決定觸發)、coef/kind(本次
    # 直傷的傷害率與類型, 對稱一般hit()呼叫), 見engine.js/sgz.py k=="proxyHit"分支。
    "convertNormal": {"kind", "coef"},  # 批76: 真轉換普通攻擊本體的傷害類型(取代額外追加一段攻擊的
    # 近似) —— kind(轉換後的傷害類型, 如"intel"), 見engine.js/sgz.py Unit.normalKindOverride
    # 欄位 + doNormalAttack()/do_normal_attack()消費端(深謀遠慮「我軍主將普通攻擊轉為謀略
    # 傷害」首次使用)。批89: coef(可選)——轉換後普攻本體的傷害率倍率(深謀遠慮1.2, 過去被
    # doNormalAttack()硬編碼1.0吃掉), 見normalCoefOverride/normal_coef_override消費端,
    # 對稱kind(傷害類型)但作用於倍率維度。
    "normalTargetSel": {"sel"},  # 批167(禁近似戰役chunk9, 鴟苕鳳姿A2): 「普通攻擊...且鎖定
    # 敵方兵力最低單體」(engine_limitations.md§13缺口, 首次落地), sel(targetSel準則字串,
    # 預設"minTroop") —— 設定持有者normalTargetSel/normal_target_sel旗標, 消費見
    # pickTarget()/pick_target()。
    "huchen": {"base", "per", "maxHits", "kind", "ampOnSettle", "ampMaxStack"},  # 批52d: 虎嗔
    # (將門虎女負面狀態, 專為本戰法建置的原語) —— base(初始結算傷害率, 預設0.20)、per(每次
    # 受傷疊加量, 預設0.30)、maxHits(滿幾次疊層立即提前結算, 預設3)、kind(結算時的傷害類型,
    # 預設沿用t.kind或"phys")、ampOnSettle(結算時施放者獲得的兵刃傷害amp加成, 預設0.08)、
    # ampMaxStack(該amp加成的疊加上限, 預設99=近似無上限), 見engine.js/sgz.py k=="huchen"
    # 分支對u.huchen狀態的建立, 以及settleHuchen()/結算函式對滿maxHits或到期時的提前/自然
    # 結算判斷。dur(維持回合數)/who/n(目標數)皆屬KNOWN_EFFECT_FIELDS全域欄位, 不重複列出。
    "recast": {"prob"},  # 無雙CO批1新原語: 被動效果——自身發動主動戰法後, 依機率(scale可受
    # 屬性影響, scale屬全域欄位不重複列出)在同回合再執行一次該主動戰法。不經過apply_effects
    # 的一般k派發路徑(fight()/fight主迴圈於t0成功fire後另闢專屬掃描點, 見engine.js/sgz.py
    # fireTacticExec()/_fire_tactic_exec()呼叫端與其後的recast掃描段), 只需prob(本k專屬,
    # 非KNOWN_EFFECT_FIELDS全域欄位, 對稱既有dodge同樣需要prob單獨登記)。when(奇偶回合等
    # 窗口, 玉肌花貌用parity)/scale/scaleDiv皆屬KNOWN_EFFECT_FIELDS全域欄位, 不重複於此列出。
    # 玉肌花貌(CO甄姬)「奇數回合自身發動主動戰法時40%機率(受魅力)再發動一次」首次落地。
    # 無雙CO批3新原語 ------------------------------------------------------------------
    "shanrang": {"pct", "stats", "threshold", "leaderMitig", "ascend"},  # 「事件計數器+閾值
    # 質變」複合原語(受禪稱帝)——掛在when:{on:"activeFired",who:"ally"}反應式(友軍發動主動
    # 戰法時觸發, 沿用既有activeFired廣播管線+批38 who:"ally"跨單位廣播), e.rate(全域欄位)
    # 為每次判定的觸發機率。pct: 複製友軍(evtTarget, 見engine.js/sgz.py新增evtTarget/
    # evt_target補傳)當下屬性的百分比(預設0.16); stats: 要複製的屬性欄位陣列(預設四維全部);
    # threshold: 累計次數達門檻(預設3)即觸發ascend; leaderMitig: {val,scale,scaleDiv,dur}
    # ——施放者為主將時每次觸發皆套用的我方全體減傷; ascend: {hits,coef,maxChain}——達門檻時
    # 交給fireLiWeiChengdi()/fire_li_wei_chengdi()結算的「立魏稱帝」參數(清自身負面+隨機N次
    # 兵刃或謀略攻擊, 擊殺可retrigger整套, maxChain防死循環)。maxStack屬KNOWN_EFFECT_FIELDS
    # 全域欄位(受禪屬性累加疊層上限), when/who/dur/n/nMax等亦皆全域欄位, 不重複於此列出。
    # 見engine.js/sgz.py k=="shanrang"分支/fireLiWeiChengdi()/fire_li_wei_chengdi()。受禪
    # 稱帝(CO曹丕)首次落地。
    "noBasicAttack": set(),  # 「戰鬥中無法發動普通攻擊(無法被淨化)」——永久旗標(prep套用
    # 一次, 無dur/不衰減, 不進adds/mods/statAdds等dispelUnit()/dispel_unit()會掃描的清單,
    # 天然不可被淨化), 本k無額外專屬欄位(恆定作用於caster自身, 不讀who)。消費端見
    # doNormalAttack()/do_normal_attack()頂端, 只跳過「普通攻擊本身」(含連擊/濺射/everyN,
    # 皆普攻直接延伸), 突擊(charge)/主動戰法/反擊不受影響。坐釣鯨鰲(CO朱然)首次落地。
    "blockConsumeReact": {"ifEnemyHasStatus", "coefPerConsume", "kind"},  # 「每當自身抵禦被
    # 消耗時...」反應式掛鉤——ifEnemyHasStatus: 觸發傷害段所需的敵軍具名狀態(對稱
    # ifTargetHas既有OR語意, 值可為陣列); coefPerConsume: 每次累計消耗次數對應的傷害率係數
    # (傷害率=coefPerConsume×累計消耗次數, 見blockConsumedCount/block_consumed_count全戰鬥
    # 單調遞增計數器); kind: 傷害類型(本k專屬需自行讀取, 不透過t.kind fallback, 對稱dot/
    # counter/strike等既有k各自登記kind慣例)。登記到caster.blockConsumeHooks/
    # block_consume_hooks清單, 由hit()內consumeBlock()/consume_block()真正消耗到一層時消費
    # (非遞迴設計, 見該處實作)。dur/who/n等皆全域欄位或本k不使用, 不重複於此列出。坐釣鯨鰲
    # (CO朱然)「每當自身抵禦被消耗時, 若有敵軍處於灼燒狀態, 則對處於灼燒狀態的敵軍造成一次
    # 兵刃傷害」首次落地。
    # 批61新原語(圖文不符稽核第一級真錯4筆) ------------------------------------------
    "ctrlImmuneChance": {"prob"},  # 以逸待勞「下次受到控制狀態時25%→40%機率(受智力影響)
    # 免疫」——per-instance一次性機率控制免疫, 掛u.ctrlImmuneChance/u.ctrl_immune_chance,
    # 消費見engine.js/sgz.py rollNextCtrlImmune()/roll_next_ctrl_immune()+組合閘門
    # rollCtrlImmuneGate()/roll_ctrl_immune_gate()(已接線stun/silence/disarm/chaos/ambush
    # 五個施加點)。who/n/scale/scaleDiv皆全域欄位, 不重複列出; 本k僅專屬prob(觸發機率本身,
    # 非套用在其他效果值上的縮放對象)。
    "autoUndispel": {"prob"},  # 功不唐捐「戰鬥第2回合起，自身施加的負面狀態有35%→70%機率
    # (受智力影響)不可被驅散」——施加時(而非資料撰寫時e.undispellable靜態旗標)動態擲骰決定
    # 該次施加是否加上undispellable旗標, 掛u.autoUndispelChance/u.auto_undispel_chance,
    # 消費見engine.js/sgz.py rollAutoUndispel()/roll_auto_undispel()(批61落地時僅接線
    # k=="dot"施加點; 批63控制狀態per-instance結構重構後已擴大接線stun/silence/disarm/
    # chaos/ambush/taunt共6個控制族欄位, 見apply_control_dur()/applyControlDur()新增
    # caster/ud_static/src參數)。who/scale/scaleDiv/when皆全域欄位, 不重複列出; 本k僅專屬prob。
    "teamDamageSplit": {"val"},  # 義心昭烈「當自身兵力首次低於30%→40%時，使我軍全體受到
    # 傷害時會分攤25%→50%傷害，持續1回合」——N人平均分攤團隊傷害(對比既有dmgShare純加成/
    # guardian單一固定代承者), 廣播套用u.teamSplitDur/teamSplitRatio(u.team_split_dur/
    # team_split_ratio)於全體我軍(who:"ally"預設無e.n即全體), 消費見engine.js/sgz.py
    # applyTeamSplit()/apply_team_split()(掛在hit()內dst最終應承受troop的結算點)。
    # who/dur/scale/scaleDiv皆全域欄位, 不重複列出; 本k僅專屬val(分攤比例, 對稱amp/mitig/
    # extra等其餘k各自登記val的既有慣例)。
    # 批62新原語(圖文不符稽核第一級真錯4筆, 第二組: 反擊/疊層族) ------------------------
    "stackCounter": {"maxStacks", "resetOnMax", "onMaxStacks"},
    # 血刃爭鋒「酣斗」——持有者對目標累積純計數疊層(無伴隨數值效果), 滿層消耗並觸發
    # onMaxStacks(子效果陣列, 見k=="stat"+stackKey既有onMaxStacks同名慣例), resetOnMax
    # (選填, truthy)——消耗後歸零重新累積(可重複觸發), 省略時維持既有exploitCapped一次性
    # 封頂語意(對稱傲睨王侯k=="stat"+stackKey既有行為)。見engine.js/sgz.py k=="stackCounter"
    # 分支, 對稱既有k=="stat"+e.stackKey(exploitLayers, 批42)但拿掉「每層立即套用漸增數值
    # debuff」的部分。who/n/when/everyRound等皆全域欄位, 不重複列出。
    "dotBurstNow": {"statusName", "stageName"},
    # 水淹七軍「第三次及之後施放時,40%機率(受武力影響)立即結算敵軍全體的水攻傷害(不清除
    # 狀態)」——把目標u.dots中(dots[0]×dots[1], 即每回合傷害×剩餘回合數)提前當下一次性
    # 扣血, dots陣列本身(含dur)完全不動, 與既有k=="settle"(結算後清除/歸零)語意相反。
    # statusName(選填)——只結算u.dots中具名狀態符合此名稱者(dots[3]), 省略時結算該目標
    # 身上全部dot。who/rate/rateScale/ifCasterStackAtLeast皆全域欄位, 不重複列出。見
    # engine.js/sgz.py k=="dotBurstNow"分支。
    # 批105: stageName(選填, 通用戰報階段名原語, 非k=="dotBurstNow"專屬語意, 但現況全庫僅
    # 本k實際消費此欄位, 故先登記於此; extraHits段的同名欄位eh.stageName因R9只掃effects[]
    # 不掃extraHits[], 不需額外登記)——「同一戰法依施放次數/階段顯示不同名稱」用途(水淹七軍
    # 第三次+施放顯示「水淹七軍-軍神」), 見engine.js/sgz.py k=="dotBurstNow"分支TRACE行。
    "enemyLeaderStrike": {"coef", "kind", "judgeCount", "rateCompare",
                           "selfSpeedIfLeader", "selfSpeedVal", "selfSpeedDur"},
    # 威武並昭「敵軍主將每回合行動前，自身有33%概率（受雙方速度差影響）對敵軍速度低於自身的
    # 武將發動1次普通攻擊（每回合最多判定3次）；若自身為主將，每次判定成功後提升自身9點速度
    # （受雙方速度差影響，可疊加）」——本k本身不經apply_effects()/applyEffects()的通用k派發
    # (掛在e.when.on=="enemyLeaderAction"時, 從通用前置閘門即被跳過, 見批23現有
    # 「非opt.reactive時e.when.on一律跳過」慣例), 純作為enemy_leader_action_effect_tacs/
    # enemyLeaderActionEffectTacs的資料容器, 由resolveEnemyLeaderAction()/
    # resolve_enemy_leader_action()直接讀取effects[]結算(對稱preAttackHook/preDmgHook等
    # 既有「純資料容器k, 由專屬函式消費」慣例, 見其docstring)。judgeCount(選填,預設3)——
    # 「每回合最多判定3次」詮釋為3次獨立擲骰(見上方函式docstring語意判讀第1點); rateCompare
    # (選填,{stat,div})——scaleCompareOf/scale_compare_of的spec, 表達「受雙方速度差影響」
    # (施放者vs本次選定目標的差值縮放, 同時套用在基礎機率與selfSpeedVal兩處); coef/kind——
    # 追加普攻的傷害參數(對稱dot/counter/strike等其他k各自登記coef/kind的既有慣例);
    # selfSpeedIfLeader/selfSpeedVal/selfSpeedDur——「若自身為主將,每次判定成功後提升自身X
    # 點速度,持續Y回合,可疊加」。rate(基礎機率, 全域欄位, 不重複列出)。見engine.js/sgz.py
    # k=="enemyLeaderStrike"資料/resolveEnemyLeaderAction()消費端。
    # 批125新原語族(6個Python-only原語JS對稱補齊同批診斷)------------------------------
    "lockFocus": {"ampVsLock"},  # 虎痴: 每回合鎖定一名敵軍為focusTarget(自身who:"enemy"/
    # n:1/everyRound皆為既有全域欄位), 持有者對其攻擊額外增傷ampVsLock, 見damage()新增
    # 判斷式(engine.js)/damage()同名段落(sgz.py)。
    "duel": {"rounds", "first", "immune", "allowSplash", "allowCharge"},  # 天下無雙: 對敵軍
    # 單體發起決鬥, 雙方各自輪流做一次真實普通攻擊, rounds次, 見k=="duel"消費端(呼叫
    # doNormalAttack()/do_normal_attack())。immune(陣列, disarm/stun可選)——決鬥期間暫時清除
    # 對應狀態。first("self"預設/"enemy")——批125補enemy分支真正讀值(取代先前寫死self先攻)。
    # allowCharge——傳給doNormalAttack()的allowCharge參數。allowSplash——現無獨立閘門(
    # doNormalAttack()本身若持有者帶splash加成即自動觸發, 不受此欄位開關, 現行資料唯一值
    # true語意上已恆真, 非缺口, 見tactics_parsed.json天下無雙_todo誠實揭露)。
    "armNormalFollow": {"coef", "kind", "onMaxStat", "onStackMax", "stackName"},  # 槍舞如風:
    # 武裝「本回合普攻後追加一次攻擊+具名疊層」的一次性標記, 見doNormalAttack()/
    # do_normal_attack()內!noBasicAttack區塊之後的消費段落。onMaxStat({stat,add,dur})——
    # 具名疊層滿onStackMax時授予施放者的屬性獎勵。
    "either": {"choices"},  # 鷹視狼顧: 二選一隨機執行choices陣列其中一個子效果(遞迴呼叫
    # applyEffects/apply_effects, 沿用當次呼叫的rateChecked/reactive/evtTarget語意), 見
    # k=="either"消費端。
    "extendAllyAppliedDebuff": {"val"},  # 監統震軍: 對evt_target(when:{on:"debuffed",
    # who:"enemy", byAlly:true}反應式派發的事件目標)身上既有CTRL類狀態(stun/silence/disarm/
    # chaos/healblock)與dots持續回合數皆+val, 見k=="extendAllyAppliedDebuff"消費端。
    "normalLock": {"target"},  # 陷陣突襲: 標記「普攻時以rate機率強制鎖定敵方主將」, 見
    # doNormalAttack()/do_normal_attack()選標前的消費段落。target(現行資料唯一值
    # "enemyLeader")批125已補真正讀值分支(取代先前無條件fo[0]的隱性假設)。
    "randomStatusDot": {"choices"},  # 批165(禁近似戰役chunk7 pass2, 臨機制勝A2新原語): 對dests
    # 內每個目標各自獨立三選一(choices陣列, 各子物件自帶name/coef/kind/kindByStat/pierce/dur)
    # 施加一份dot, 對稱既有k=="either"但支援n>1群體各自獨立擇一(either只操作單一tgt), 見
    # engine.js/sgz.py k=="randomStatusDot"消費端(effects迴圈內, dests已解析之後)。
    "statDoubleChance": {"stat", "baseAdd"},  # 批165(禁近似戰役chunk7 pass2, 臻於至善A1新原語):
    # who="self"早退分支(對稱either/armNormalFollow, 不進dests迴圈)。stat=要翻倍的基礎stat
    # 效果對應屬性欄位; baseAdd=該基礎stat效果本身的平加量(翻倍=同量再加一次, 用不同src的
    # 第二筆push_stat_add達成), 見engine.js/sgz.py k=="statDoubleChance"消費端。
}
# 資料撰寫慣例裡與戰鬥語意無關的雜項欄位(揭露/註解/來源標記), 任何 k 都可能帶, 不算幽靈:
MISC_DISCLOSURE_FIELDS = {"note", "name"}


def check_r9(p, txt):
    violations = []
    for e in p.get("effects", []):
        k = e.get("k")
        if k is None:
            violations.append({
                "name": p["nameZh"], "rule": "R9",
                "message": "effects 陣列內有物件缺少 k 欄位(非有效效果, 可能是誤放的筆記物件)",
                "evidence": json.dumps(e, ensure_ascii=False)[:120],
            })
            continue
        allowed = KNOWN_EFFECT_FIELDS | PER_KIND_FIELDS.get(k, set()) | MISC_DISCLOSURE_FIELDS
        extra_fields = set(e.keys()) - allowed
        if extra_fields:
            violations.append({
                "name": p["nameZh"], "rule": "R9",
                "message": f"效果 k={k} 含引擎不讀的未知欄位: {sorted(extra_fields)}",
                "evidence": json.dumps(e, ensure_ascii=False)[:150],
            })
        # when 只在 heal 種類 或 戰法級(t.when, 走 delayed_eq/round_ok) 有完整支援;
        # 批18已泛化 e.when 給非 heal 種類(見 sgz.py 796-803行), 故不再視為幽靈欄位, 此處不重複檢查。
    return violations


# ---------------------------------------------------------------------------
# R10: 選標缺失 —— 原文含「鎖定/兵力最低/武力最高/智力最低/統率最低/兵力最少/最殘/
# 損失兵力較多」等選標關鍵字, 但對應戰法/效果無 targetSel 且無揭露。
#
# targetSel 只在「效果實際依準則挑選單一目標」時才有意義——heal 效果本身天生固定選
# 「我方兵力最低一人」(見 engine_limitations.md #1 heal_only 通道), 不需要/不支援
# targetSel; mitig/amp 套用在角色集合(leader/subs/ally全體)上的选标(如「損失兵力較多的
# 副將」二選一分给不同副將)也不是 targetSel 能表達的「準則挑單一目標」語意, 屬於另一種
# 近似(engine_limitations 6.5/6.6一類), 這兩種情形本規則不強制要求 targetSel, 只在
# 「效果影響對象是 who=enemy/ally 的單體選定, 且原文明確用選標關鍵字描述該對象」時才視為
# 缺口。為降低誤報, 只在下列情形觸發:
#   - 命中選標關鍵字, 且
#   - 該子句同一版本區塊內存在 amp/mitig/dot/stun/silence/disarm/healblock/immune 等
#     「非heal」效果, 且這些效果都不是 who 對應 leader/subs 角色集合(這類角色選標非
#     targetSel 語意, 見上), 且
#   - 無 targetSel(戰法級/效果級/extraHits級皆無) 且無揭露
# ---------------------------------------------------------------------------
SELECT_KW_RE = re.compile(
    r"鎖定|兵力最低|武力最高|智力最低|統率最低|兵力最少|最殘|損失兵力較多|損失兵力最多|損失兵力較高"
)
ROLE_WHO = {"leader", "subs", "self"}
# 批28 A2: 原用 has_disclosure(p, non_heal_non_role)(這些效果任一揭露欄位即豁免, 不論主題),
# 改主題綁定——揭露文字須提到選標/targetSel相關關鍵字才算數。
R10_SELECT_TOPIC_KW = ("targetSel", "選標", "鎖定", "最低", "最高", "最殘", "選一名")


def _has_targetsel(p):
    if p.get("targetSel"):
        return True
    if any(e.get("targetSel") for e in p.get("effects", []) or []):
        return True
    if any(eh.get("targetSel") for eh in p.get("extraHits", []) or []):
        return True
    return False


def check_r10(p, txt):
    violations = []
    if not SELECT_KW_RE.search(txt):
        return violations
    if _has_targetsel(p):
        return violations
    # heal-only 戰法(唯一非role效果是 heal) 天生已用「我方最殘一人」通道, 不算缺口
    non_heal_non_role = [
        e for e in p.get("effects", []) or []
        if e.get("k") != "heal" and e.get("who") not in ROLE_WHO
    ]
    if not non_heal_non_role:
        return violations
    if _topic_disclosed(p, R10_SELECT_TOPIC_KW):
        return violations
    for clause in split_clauses(txt):
        m = SELECT_KW_RE.search(clause)
        if not m:
            continue
        # 批28 A2: 該子句若是描述heal目標選取(如「治療我軍兵力最低單體」), 屬heal-only既有
        # 豁免通道管轄範圍(見上方heal-only說明), 即使戰法內有其他非heal效果(如rateup)也不該
        # 被這句「治療...最低」選標語意連累——用「治療」是否緊鄰選標關鍵字局部窗口判斷此子句
        # 是否為heal選標敘述(而非真的在描述其他非heal效果的選標), 避免像錦囊妙計(select關鍵字
        # 只出現在heal子句, 但因戰法內另有rateup效果而被誤判整體缺targetSel)。
        local = clause[:m.start()]
        if "治療" in local[-10:] or "恢復" in local[-10:]:
            continue
        violations.append({
            "name": p["nameZh"], "rule": "R10",
            "message": f"原文含選標關鍵字「{m.group(0)}」但無 targetSel 且無揭露",
            "evidence": clause.strip(),
        })
        break
    return violations


# ---------------------------------------------------------------------------
# R11: 機制錯置 —— 原文「造成…傷害/攻擊」(真實傷害輸出) 但對應 effect 是
# amp/mitig(增減傷 debuff), 且該戰法無 coef/dot/extraHits 承載該傷害、無 _approx 揭露
# (抓火燒連營類: 「引爆對敵軍全體造成謀略攻擊」是一次真實傷害輸出, 不該只建模成amp易傷)。
#
# 只在「傷害動詞緊鄰目標」且同一版本區塊內完全没有 coef(戰法頂層, 非該子句自身已由頂層
# coef承載的情形除外)/dot/extraHits 可以對應「這一次」傷害輸出時才觸發, 避免對「先造成一次
# 傷害(頂層coef已表達)、又額外加註amp易傷副效果」的正常戰法(如水淹七軍dot+amp並存)誤判。
# ---------------------------------------------------------------------------
# 批28 A2: 排除「無法造成傷害/攻擊」(負面狀態的說明性後綴, 如虛弱「無法造成傷害」, 是描述
# 該debuff效果本身的語意註解, 非施放者對目標造成的真實傷害輸出), 避免與「對X造成傷害」的
# 正常語序混淆(仁德載世「施加虛弱(無法造成傷害)狀態」誤判為真實傷害輸出案例)。「無法」緊接
# 在「造成」之前(如"無法造成傷害"), 故用負向後顧(lookbehind)排除, 而非原本誤植的向前看
# (「無法」實際出現在「造成」之前, 非之後, 之前的 lookahead 寫法完全沒排除到)。
REAL_DMG_ACTION_RE = re.compile(r"(?:對[^。；;，,]{0,12}(?<!無法)造成[^。；;，,]{0,10}(?:攻擊|傷害)|引爆|焚營)")
# 批28 A2: 原用 has_disclosure(p, amp_mitig)(這些效果任一揭露欄位即豁免, 不論主題), 改
# 主題綁定——揭露文字須提到「第二次傷害/dot/extraHits/傷害段」相關關鍵字才算數。
R11_MISPLACE_TOPIC_KW = ("dot", "extraHits", "第二次傷害", "第二段", "傷害段", "coef", "承載")


def check_r11(p, txt):
    violations = []
    effects = p.get("effects", []) or []
    if not effects:
        return violations
    amp_mitig = [e for e in effects if e.get("k") in ("amp", "mitig")]
    if not amp_mitig:
        return violations
    dot_count = sum(1 for e in effects if e.get("k") == "dot")
    has_extra = bool(p.get("extraHits"))
    coef = p.get("coef") or 0
    for block in split_version_blocks(txt):
        for m in REAL_DMG_ACTION_RE.finditer(block):
            trigger_word = m.group(0)
            is_detonate = ("引爆" in trigger_word) or ("焚營" in trigger_word)
            if is_detonate:
                # 「引爆/焚營」宣告一次「獨立於DoT本體」的第二段傷害輸出——若同一版本區塊內
                # 已有DoT(灼燒本體, 對應「每回合持續造成傷害」子句)佔用了頂層coef/唯一dot,
                # 「引爆」這一段就必須有自己的傷害載體(第二個dot 或 extraHits), 否則等於這次
                # 傷害輸出被憑空丟棄、只剩下amp(易傷debuff)這個附帶效果。
                carrier_present = dot_count >= 2 or has_extra
                if not carrier_present:
                    if _topic_disclosed(p, R11_MISPLACE_TOPIC_KW):
                        continue
                    violations.append({
                        "name": p["nameZh"], "rule": "R11",
                        "message": f"原文「{trigger_word}」宣告獨立於主段的第二次傷害輸出, 但無額外 dot/extraHits 承載(僅有 amp/mitig 增減傷), 且無揭露",
                        "evidence": block.strip()[:120],
                    })
            else:
                # 一般「對X造成傷害/攻擊」: 若頂層coef==0 且無dot/extraHits, 且效果只有amp/mitig, 判定錯置
                if coef == 0 and dot_count == 0 and not has_extra:
                    if _topic_disclosed(p, R11_MISPLACE_TOPIC_KW):
                        continue
                    violations.append({
                        "name": p["nameZh"], "rule": "R11",
                        "message": f"原文「{trigger_word}」描述真實傷害輸出, 但 coef=0 且無 dot/extraHits 承載, 效果只有 amp/mitig(增減傷), 且無揭露",
                        "evidence": block.strip()[:120],
                    })
            break  # 每個版本區塊只報一次(避免同區塊多個傷害動詞重複產生違規)
    return violations


# ---------------------------------------------------------------------------
# R12: 清除/免疫缺失 —— 原文「清除/淨化/解除…狀態」但 effects 缺 dispel 且無揭露;
# 原文「免疫X狀態」(非「免疫所有控制」= insight 全免) 但缺 immune/insight 且無揭露。
# ---------------------------------------------------------------------------
DISPEL_KW_RE = re.compile(r"清除[^。；;，,]{0,10}(?:狀態|效果|負面)|淨化(?:自己|自身|我軍|其)?[^。；;，,]{0,6}(?:狀態|負面|效果)?|解除[^。；;，,]{0,10}(?:狀態|負面|效果)")
# 「可(以)免疫傷害」是抵禦/規避(shield/dodge)機制的固定括號註解措辭(解釋該狀態的效果, 非
# 宣告一個獨立的狀態免疫), 見 勇者得前/折衝禦侮(抵禦)/金丹秘術/妖術(規避/抵禦), 這幾筆
# 已用 shield/dodge 精確建模, 不屬 R12 要抓的「免疫X狀態但缺 immune/insight」語意, 排除
# ——用「免疫」後直接跟已知控制類狀態名(混亂/計窮/震懾/繳械/嘲諷/禁療/遇襲等, 對應 ctrl_k
# +ambush+healblock+taunt) 或「…狀態/效果」通用後綴來界定, 天然排除「免疫傷害」這個不同語意。
CONTROL_STATUS_NAMES = "混亂|計窮|震懾|繳械|嘲諷|禁療|遇襲"
IMMUNE_KW_RE = re.compile(rf"免疫(?!所有控制)(?:{CONTROL_STATUS_NAMES})|免疫(?!所有控制)(?!傷害)[^。；;，,、]{{0,8}}(?:狀態|效果)")
IMMUNE_ALL_RE = re.compile(r"免疫所有控制|洞察")
# 批28 A2: 原用 has_disclosure(p)(任一頂層揭露欄位即豁免, 不論主題), 改主題綁定——dispel
# 與 immune 是兩個不同子題, 各自要求揭露文字提到對應關鍵字才算數。
R12_DISPEL_TOPIC_KW = ("dispel", "清除", "淨化", "解除", "負面狀態", "負面效果")
R12_IMMUNE_TOPIC_KW = ("immune", "insight", "免疫", "洞察")


def check_r12(p, txt):
    violations = []
    effects = p.get("effects", []) or []
    has_dispel = any(e.get("k") == "dispel" for e in effects)
    has_immune_all = any(e.get("k") == "insight" for e in effects)
    immune_types_covered = set()
    for e in effects:
        if e.get("k") == "immune":
            immune_types_covered.update(e.get("types") or [])

    for clause in split_clauses(txt):
        dm = DISPEL_KW_RE.search(clause)
        if dm and not has_dispel:
            if not _topic_disclosed(p, R12_DISPEL_TOPIC_KW):
                violations.append({
                    "name": p["nameZh"], "rule": "R12",
                    "message": f"原文含清除/淨化/解除措辭「{dm.group(0)}」但 effects 無 dispel 且無揭露",
                    "evidence": clause.strip(),
                })

        im = IMMUNE_KW_RE.search(clause)
        if im and not IMMUNE_ALL_RE.search(clause):
            if not has_immune_all and not immune_types_covered:
                if not _topic_disclosed(p, R12_IMMUNE_TOPIC_KW):
                    violations.append({
                        "name": p["nameZh"], "rule": "R12",
                        "message": f"原文含免疫措辭「{im.group(0)}」但 effects 無 immune/insight 且無揭露",
                        "evidence": clause.strip(),
                    })
    return violations


# ---------------------------------------------------------------------------
# R13(批23 A1): 非CTRL效果目標數缺 e["n"] —— 原文明確「單體」「目標」「N人」描述某個非控制類
# 效果(amp/mitig/stat/dot/healblock/rateup/extra/insight/lifesteal/healBoost/healGiven/
# pierce/surehit/dodge/shield/swap/fakeReport/immune)的受眾範圍, 但該效果缺 e["n"](批23
# 新增: 有 e["n"] 才會限制目標數, 無則維持全體, 見 sgz.py/engine.js apply_effects 的
# has_en 判斷式)。
#
# CTRL_K 家族(stun/silence/disarm/taunt/chaos)不受本規則管轄(它們讀 t["n"]/t["nMax"], 早已
# 由既有機制正確處理群體/單體選標, 見 apply_effects 的 ctrl_k 分支)。heal/settle/redirect/
# dispel 也排除(各自有獨立選標邏輯, 不讀 R13 讀取的 e["n"]全體池慣例; heal 有專屬的 R33
# 規則負責, 見下方——批52/批F後 heal 已支援 who/e.n/targetSel/e.all, 不再是"固定選我方兵力
# 最低者"的舊行為, 但其選標語意與 amp/mitig/stat 等全體池效果不同款(who:eventTarget反應式/
# targetSel準則選標/e.all全體皆為heal特有分支), 故不直接併入本規則, 另開R33專屬處理;
# dispel 目前對 who 指定的整組 dests 生效, settle/redirect 有各自的目標決定方式, 見
# engine_limitations.md)。
#
# 只在效果的 who 對應「敵/我方全體池」(enemy/ally, 含未指定預設ally)時才有意義——who 為
# self/leader/subs 本身就是明確的角色選標, 不受"單體/N人"全體池語意影響, 不算本規則管轄範圍。
#
# 低誤報設計: 只在「效果緊鄰的局部窗口」內找到單體/N人措辭時才觸發, 用類似 R1 的「緊鄰窗口」
# 手法(該效果對應的關鍵詞在原文中定位, 非全文任意位置的單體/N人描述都算數)。
# ---------------------------------------------------------------------------
R13_NONCTRL_KINDS = {
    "amp", "mitig", "stat", "dot", "healblock", "rateup", "extra", "insight",
    "lifesteal", "healBoost", "healGiven", "pierce", "surehit", "dodge",
    "shield", "swap", "fakeReport", "immune",
}
R13_ROLE_WHO = {"self", "leader", "subs"}
# 效果動作關鍵詞(用於在原文中定位該效果對應的子句/局部窗口), 對應到 R13_NONCTRL_KINDS 的
# 常見中文動詞/名詞片語(不要求完全枚舉, 只取最常見、確定性高的觸發詞, 降低誤報)。
# 批28 A1 盲點b修復: dot 關鍵詞表原本只有「持續傷害/灼燒/中毒/水攻」四個緊鄰子字串, 漏掉
# 「每回合持續造成兵刃/謀略傷害」這種「持續」與「傷害」被「造成兵刃/謀略」隔開的常見措辭
# (v12盲測踩雷: 刺傷「每回合持續造成兵刃傷害」不含子字串「持續傷害」, 完全定位不到窗口)。
# 改用正則(見 R13_DOT_PATTERN_RE)取代純子字串表, 涵蓋「持續X造成Y傷害」的間隔寫法。
R13_KIND_VERB_MAP = {
    "amp": ("降低", "提升", "提高", "增加"), "mitig": ("降低", "減少"),
    "stat": ("提升", "提高", "降低", "點"),
    "healblock": ("禁療", "無法恢復兵力"), "rateup": ("發動機率",),
    "extra": ("連擊", "追擊"), "insight": ("免疫",), "immune": ("免疫",),
    "lifesteal": ("倒戈",), "shield": ("護盾",), "swap": ("武智互換",),
    "fakeReport": ("偽報",), "healBoost": ("治療",), "healGiven": ("治療",),
    "pierce": ("看破", "無視"), "surehit": ("必中",), "dodge": ("規避",),
}
# 批37 A: 「全體」宣告與該效果自身動詞的緊鄰距離門檻——若視窗內「全體」出現在該效果自身
# 動詞關鍵字(如stat的"提高"/"點")之前且距離在此字數內(如"我軍全體武力提高7→14點"), 視為
# 這個效果的目標已由"全體"明確宣告, 不應該再被視窗內"更後面、屬於另一個不相干子句"的
# 單體/群體措辭覆蓋(見大戟士假陽性: "我軍全體武力提高7→14點,進行普通攻擊時,有35%機率對
# 敵軍單體造成兵刃傷害"整句只用逗號分隔, "單體"其實是後面兵刃傷害段的目標描述, 與更早的
# stat效果無關, 但視窗涵蓋整句導致SINGLE_TARGET_RE誤中)。門檻選8字(略寬於"我軍全體武力"
# 4字距離, 但不會寬到吃進下一個獨立子句的目標宣告)。
R13_ALL_ADJACENT_LOOKBACK = 8


def _r13_all_target_adjacent(window, e, kind_verb_map=None):
    """視窗內是否有"全體"緊鄰(往前 R13_ALL_ADJACENT_LOOKBACK 字內)該效果自身的動詞關鍵字
    ——若是, 視為此效果的目標已被"全體"明確宣告, 呼叫端應優先採信, 不再繼續往視窗更後面
    掃描可能屬於其他子句的單體/群體措辭。"""
    kind_verb_map = kind_verb_map or R13_KIND_VERB_MAP
    kws = kind_verb_map.get(e.get("k"))
    if not kws:
        return False
    for kw in kws:
        idx = window.find(kw)
        if idx == -1:
            continue
        lookback = window[max(0, idx - R13_ALL_ADJACENT_LOOKBACK):idx]
        if ALL_TARGET_RE.search(lookback):
            return True
    return False


R13_ACTION_KW = (
    "降低", "提升", "提高", "增加", "減少",  # amp/mitig/stat 常見動詞
    "持續傷害", "灼燒", "中毒", "水攻",       # dot
    "禁療", "無法恢復兵力",                   # healblock
    "發動機率",                               # rateup
    "連擊", "追擊",                           # extra
    "免疫",                                   # insight/immune(注意: R12已管「免疫X狀態但缺immune/insight」,
                                               # R13管的是"有immune/insight但缺e.n"的目標數問題, 不重複)
    "倒戈",                                   # lifesteal
    "護盾",                                   # shield
    "武智互換",                               # swap
    "偽報",                                   # fakeReport
)
# dot 專用定位正則: 「持續」與「傷害」之間允許最多8字的任意間隔(涵蓋「造成兵刃」「造成謀略」
# 「造成」等常見插入語), 比純子字串表更能命中「每回合持續造成兵刃傷害」這類寫法。
R13_DOT_PATTERN_RE = re.compile(r"持續[^。；;，,]{0,8}傷害|灼燒|中毒|水攻")


def _r13_window_for_effect(txt, e):
    """在原文中找到與此效果種類相關的局部窗口(緊鄰"單體"/"N人"等描述的那一段)。
    用 R13_ACTION_KW 裡「這個效果k常見的動詞」定位——批28 A1 盲點b修復: 原本固定取動詞
    前後各20字, 漏掉「其」代詞回指單體目標的情形(如「壓制」原文「對敵軍單體造成一次兵刃
    攻擊...並使其統率降低10→20點」, 「單體」在句子前段, 距離「降低」超過20字, 舊窗口切不到;
    但「其」在近距離代指前面已宣告的單體目標)。改為: 先取「該動詞所在的完整子句」(比
    split_clauses 更寬的整句, 因為目標描述與動作描述通常同句), 再輔以動詞前後各20字的
    窄窗口作為次要嘗試——整句範圍涵蓋句首的「單體/群體/全體」宣告, 同時仍用窄窗口優先(避免
    整句範圍在少數情形误抓到不相關的其他語段)。回傳「整句」而非窄窗口, 交由呼叫端的
    SINGLE_TARGET_RE/GROUP_TARGET_RE 等在整句範圍內比對(這些正則本身已夠精確, 不需要窄窗口
    降噪; 窄窗口反而是本次盲點b的根因)。
    找不到明確錨點時回傳 None(不誤報)。"""
    k = e.get("k")
    if k == "dot":
        for clause in split_clauses(txt):
            m = R13_DOT_PATTERN_RE.search(clause)
            # 批134: dot效果恆為傷害輸出(k=="dot"從未有治療語意), 排除含「治療」的子句——
            # 興雲布雨「敵軍每持有1種持續傷害狀態,便治療我軍單體一次」這句的「持續傷害狀態」
            # 只是「敵軍當下持有的debuff種類」這個計數條件的敘述(修飾的是這句話自己的heal
            # 觸發次數, 非任何dot效果本身的目標), 因與同戰法下一句「水攻...每回合持續造成
            # 傷害」共用同一組R13_DOT_PATTERN_RE字面(「持續」+「傷害」緊鄰), split_clauses
            # 逐句掃描取「第一個命中」時會誤把治療子句的「單體」措辭套到水攻dot效果頭上(該
            # dot效果實際目標是「全體」, t.n=3, 加e.n=1會系統性低估成單體, 見治療子句才是
            # 真正缺口的地方——本批已在對應戰法補上missing的heal效果, 見docs/data/
            # tactics_parsed.json興雲布雨_note詳細說明)。若一個戰法「唯一」含dot關鍵字的
            # 子句剛好是治療句(理論上不應發生, dot效果對應的子句一定描述傷害而非治療), 保守
            # 回傳None(不誤報, 比照本函式一貫「找不到明確錨點時不判定」設計)。
            if m and "治療" not in clause:
                return clause
        return None
    if k not in R13_KIND_VERB_MAP:
        return None
    kws = R13_KIND_VERB_MAP.get(k)
    if not kws:
        return None
    for clause in split_clauses(txt):
        for kw in kws:
            idx = clause.find(kw)
            if idx == -1:
                continue
            # 回傳整句(而非動詞前後20字窄窗), 讓「單體」等宣告即使出現在句子前段(透過「其」
            # 代詞回指)也能被下游的 SINGLE_TARGET_RE/GROUP_TARGET_RE 掃到(見上方docstring)。
            return clause
    return None


# 批28 A2: R13 原本用 has_disclosure(p, [e])(任何揭露欄位即豁免, 不論主題)——同一戰法若
# 因完全無關的原因(如R21點數修正)在頂層留了 _note, 會連帶把R13的目標數缺口也豁免掉(v12
# 盲點a: 短兵相見/牽制的 _note 都是"stat.mult→stat.add修正"的R21揭露, 與R13的「單體/N人」
# 主題無關)。改用主題綁定豁免, 揭露文字須提到目標數相關關鍵字才算數。
# 同一組關鍵字也共用給 R2(頂層 n/nMax 目標數錯位, 語意同屬「目標數」主題, 見 R2 呼叫端),
# 命名保留 R13 前綴僅為歷史沿革, 非 R13 專屬。
R13_TARGET_TOPIC_KW = ("單體", "目標", "群體", "全體", "e.n", "e['n']", '"n"', "人)", "e[\"n\"]")


def check_r13(p, txt):
    violations = []
    effects = p.get("effects", []) or []
    if not effects:
        return violations
    seen_kinds = set()  # 同一戰法同一k只報一次(避免多個同k效果重複刷violation, 取第一個代表)
    for e in effects:
        k = e.get("k")
        if k not in R13_NONCTRL_KINDS:
            continue
        who = e.get("who", "ally")
        if who in R13_ROLE_WHO:
            continue
        if e.get("n") is not None:
            continue
        if k in seen_kinds:
            continue
        window = _r13_window_for_effect(txt, e)
        if window is None:
            continue
        # 批37 A: 若視窗內"全體"緊鄰該效果自身的動詞關鍵字(如"我軍全體武力提高7→14點"),
        # 視為此效果目標已被"全體"明確宣告, 不再繼續掃視窗更後面(可能屬於另一個不相干
        # 子句)的單體/群體措辭(大戟士假陽性根因: 視窗涵蓋整句, "對敵軍單體造成兵刃傷害"
        # 是後段獨立子句的目標描述, 與更早的stat效果無關, 見R13_ALL_ADJACENT_LOOKBACK說明)。
        if _r13_all_target_adjacent(window, e):
            continue
        expect_n, desc = None, None
        grp_range = GROUP_RANGE_RE.search(window)
        grp = GROUP_TARGET_RE.search(window)
        if grp_range:
            expect_n, desc = int(grp_range.group(1)), f"({grp_range.group(1)}~{grp_range.group(2)}人)"
        elif grp and grp.group(1):
            expect_n, desc = int(grp.group(1)), f"群體({grp.group(1)}人)"
        elif SINGLE_TARGET_RE.search(window):
            expect_n, desc = 1, "單體"
        else:
            continue  # 窗口內無明確單體/N人措辭(可能是"全體", 本規則不管全體情形, 全體=無e.n的既有向後相容行為)
        # 主題綁定豁免(批28 A2): 只有「提到目標數主題」的揭露才算數, 不再被無關的R21/其他
        # 揭露文字連帶豁免(見上方 R13_TARGET_TOPIC_KW 說明)。
        # 批37 A: 傳入 effect=e, 改為效果級優先——同一戰法其他兄弟效果(如decay)的揭露文字
        # 恰含"群體"不再連帶豁免本效果的e.n缺口(v16盲測: 形一陣amp/撫輯軍民heal即此問題)。
        if _topic_disclosed(p, R13_TARGET_TOPIC_KW, effect=e):
            continue
        seen_kinds.add(k)
        violations.append({
            "name": p["nameZh"], "rule": "R13",
            "message": f"原文描述效果(k={k})目標為「{desc}」但缺 e['n']={expect_n}(非CTRL效果無e.n時套用到全體, 過去系統性高估覆蓋人數, 見批23 A1)",
            "evidence": window.strip(),
        })
    return violations


# ---------------------------------------------------------------------------
# R14(批23): _note 數字矛盾 —— _note/_todo 內聲稱的具體數值(coef/dur/rate)與該戰法/效果
# 實際欄位值不一致(stale揭露: 揭露文字曾經正確, 但後續資料改動未同步更新, 見engine_limitations.md
# 維護規約「_note 聲稱的數值必須與資料實際值一致」)。
#
# 低誤報設計: 只抓「_note/_todo 明確寫出 coef=X/dur=X/rate=X」這種精確斷言句型(非模糊描述如
# "较高"、"偏低"), 且能從文字裡穩定抽出數字時才比對; 抽不到就不判定(保守)。
#
# 不含 n/nMax: 批23後 "e.n=X"/"n=X" 這類措辭在自由文字裡經常指「效果級 e.n」(而非戰法頂層
# n), 頂層 note 常敘述"補e.n=1"這種effect-scope斷言, 若拿來與頂層p["n"]比對會系統性誤判
# (兩個完全不同概念的欄位恰好同名)。coef/dur/rate 在頂層/效果層級的名稱雖然也重疊, 但語意
# 上較不易混淆(coef/rate 通常討論的就是"這句話所在scope"的coef/rate, 不像n有跨層級歧義),
# 保留這三個, 排除n/nMax以避免高誤報。
# 「原X=Y」「舊X=Y」「之前X=Y」「過去X=Y」「取代...折算X=Y」是敘述歷史舊值的常見措辭(非對
# 目前狀態的斷言), 用「比對數字前 HISTORICAL_LOOKBACK 字內是否出現歷史詞」排除, 而非單純
# 緊鄰前綴(舊版/過去等修飾詞與coef=之間常夾雜"的EV機率折算"這類描述性文字, 緊鄰式負向前瞻
# 抓不到, 需要窗口式排除)。
STALE_ASSERT_RE = re.compile(r"(coef|dur|rate)\s*[=＝]\s*(-?\d+(?:\.\d+)?)")
HISTORICAL_KW = ("原", "舊", "之前", "過去", "曾", "取代", "先前", "移除", "刪除")
HISTORICAL_LOOKBACK = 24
# 「頂層coef=0.68與dot重複計算,一併歸零」這類句型: 歷史詞出現在數字"之後"(描述該數值即將/
# 已經被清零\移除\改掉), 而非之前。lookahead窗口內出現這些詞同樣視為歷史/已變更值的敘述。
HISTORICAL_AFTER_KW = ("歸零", "已移除", "已刪除", "改為0", "清零", "已修正", "誤用", "誤標", "誤植")
HISTORICAL_LOOKAHEAD = 20


def _collect_disclosure_texts(p):
    """收集戰法頂層與所有效果層級的揭露文字(_note/_todo/_note2/_note_self), 供R14掃描斷言句。
    回傳 [(text, scope, field_getter)] —— scope 用於錯誤訊息標示, field_getter(field_name)
    用於查詢實際值(頂層查 p, 效果層級查該效果 dict)。"""
    out = []
    for k in ("_note", "_todo", "_note2", "_note_self"):
        if isinstance(p.get(k), str) and p.get(k):
            out.append((p[k], "頂層", p))
    for i, e in enumerate(p.get("effects", []) or []):
        for k in ("_note", "_todo", "_note2", "_note_self", "_approx"):
            if isinstance(e.get(k), str) and e[k]:
                out.append((e[k], f"effects[{i}](k={e.get('k')})", e))
    return out


def check_r14(p, txt):
    violations = []
    for text, scope, field_src in _collect_disclosure_texts(p):
        for m in STALE_ASSERT_RE.finditer(text):
            lookback = text[max(0, m.start() - HISTORICAL_LOOKBACK):m.start()]
            if any(kw in lookback for kw in HISTORICAL_KW):
                continue  # 「原/舊/之前/過去/曾/取代/先前 coef=X」是敘述歷史舊值, 非對目前狀態的斷言
            lookahead = text[m.end():m.end() + HISTORICAL_LOOKAHEAD]
            if any(kw in lookahead for kw in HISTORICAL_AFTER_KW):
                continue  # 「coef=X...一併歸零/已移除」是敘述"此數值已被清除/改掉", 歷史詞出現在數字之後
            field, claimed_str = m.group(1), m.group(2)
            claimed = float(claimed_str) if "." in claimed_str else int(claimed_str)
            actual = field_src.get(field)
            if actual is None:
                continue  # 欄位在該scope不存在(可能斷言的是另一個scope的欄位), 不誤判
            try:
                actual_num = float(actual)
                claimed_num = float(claimed)
            except (TypeError, ValueError):
                continue
            if abs(actual_num - claimed_num) > 1e-9:
                violations.append({
                    "name": p["nameZh"], "rule": "R14",
                    "message": f"{scope} 揭露文字聲稱 {field}={claimed}, 但實際 {field}={actual}(數字矛盾, stale揭露未同步)",
                    "evidence": text[:150].strip(),
                })
    return violations


# ---------------------------------------------------------------------------
# R15(批24 C): 屬性點數(stat add)主效果遺漏 —— 原文含「提高/降低/提升/減少 N點
# 統率/武力/智力/速度」(或「統率/速度提高N點」語序相反寫法), 但 effects 沒有對應
# stat 效果(k=="stat"且stat欄位匹配, add或mult皆可能, 只要求"有對應這個屬性的stat
# 效果存在", 不要求add的精確數值——精確數值比對已有既有的欄位回填/人工核對流程,
# R15只抓"完全遺漏, 主效果整段消失"這種最嚴重的情形), 且無揭露。
#
# 兩種常見語序皆需支援(見批24全庫核對, 28筆樣本):
#   (a) 「提高/降低/提升/減少 N[→M] 點 X」(動詞在前, 如"降低100點統率")
#   (b) 「X(、X2...) 提高/降低/提升/減少 N[→M] 點」(屬性名在前, 逗號/頓號分隔多個
#       屬性共用同一動詞+數值, 如"統率、速度提高11→22點")
#
# 低誤報設計: 只在"完全沒有任何一個stat效果匹配該屬性"時才報(不要求add數值精確,
# 那是其他既有流程的職責); type=="none"(內政類)由lint()主迴圈統一跳過; 有揭露
# (_todo/_note/_approx等, 常見於"caster-is-leader條件式疊加"一類複雜情境如威武並昭)
# 一律豁免。
# ---------------------------------------------------------------------------
STAT_NAME_ALT = "武力|智力|統率|統帥|速度|魅力"
STAT_ZH2K = {"武力": "force", "智力": "intel", "統率": "command", "統帥": "command", "速度": "speed", "魅力": "charm"}
R15_VERB_FIRST_RE = re.compile(
    rf"(?:提高|提升|增加|降低|減少)\s*\d+(?:\.\d+)?\s*(?:→|~|-)?\s*(?:\d+(?:\.\d+)?)?\s*點\s*({STAT_NAME_ALT})"
)
R15_STAT_FIRST_RE = re.compile(
    rf"(({STAT_NAME_ALT})(?:[、,，](?:{STAT_NAME_ALT}))*)\s*(?:提高|提升|增加|降低|減少)\s*\d+(?:\.\d+)?\s*(?:→|~|-)?\s*(?:\d+(?:\.\d+)?)?\s*點"
)
# 批28 A2: 原用 has_disclosure(p)(任一頂層揭露欄位即豁免, 不論主題), 改主題綁定——揭露
# 文字須提到屬性點數/stat相關關鍵字才算數。
R15_STAT_TOPIC_KW = ("stat", "點", "屬性", "武力", "智力", "統率", "統帥", "速度", "魅力")


def check_r15(p, txt):
    violations = []
    effects = p.get("effects", []) or []
    stat_effect_attrs = {e.get("stat") for e in effects if e.get("k") == "stat" and e.get("stat")}
    expect_attrs = set()
    for block in split_version_blocks(txt):
        for m in R15_VERB_FIRST_RE.finditer(block):
            expect_attrs.add(m.group(1))
        for m in R15_STAT_FIRST_RE.finditer(block):
            for name in re.split(r"[、,，]", m.group(1)):
                if name:
                    expect_attrs.add(name)
    if not expect_attrs:
        return violations
    missing = sorted({name for name in expect_attrs if STAT_ZH2K.get(name) not in stat_effect_attrs})
    if not missing:
        return violations
    if _topic_disclosed(p, R15_STAT_TOPIC_KW):
        return violations
    violations.append({
        "name": p["nameZh"], "rule": "R15",
        "message": f"原文含屬性點數描述({'/'.join(missing)}), 但 effects 無對應 stat 效果(k=='stat'且stat欄位匹配), 且無揭露(疑似主效果遺漏)",
        "evidence": txt[:100].strip(),
    })
    return violations


# ---------------------------------------------------------------------------
# 文字揭露輔助: 只承認「有實質文字內容」的揭露(_todo/_note/_note2/_note_self/_approx 為
# 非空字串), 排除裸 bool 旗標(如 _est:true 本身不含任何解釋性文字, 不能拿來當作"任何問題
# 都已揭露"的萬用通行證)。R16/R17/R18 都吃過"has_disclosure() 太寬鬆導致真違規被無關的
# 舊揭露文字擋下"的虧(批25診斷: 每批只修被抽中條目, 同類病在未抽中的兄弟條目上原地不動,
# 根因之一正是這個過寬的豁免判斷), 故新規則一律採用「揭露文字須含主題關鍵字」的窄核對,
# 不能只看"有沒有任何 disclosure 欄位"。
# ---------------------------------------------------------------------------
TEXT_DISC_KEYS = ("_todo", "_note", "_note2", "_note_self", "_approx")


def _disclosure_texts(p):
    """收集戰法頂層 + 所有效果層級的「非空字串」揭露文字(裸 bool 如 _est:true 不算)。
    批41 B(R27設計時發現的既有盲點修復): 原本只掃 p 頂層 + p["effects"], 完全遺漏
    p["extraHits"]/p["choices"](及其內部 effects)的揭露文字——火燒連營的「自身為主將時
    提高至70%」條件實際已在 extraHits[0]._note 誠實揭露(取主將滿級值), 但因未被此函式
    掃到, 會被任何倚賴 _topic_disclosed(effect=None) 的規則(R20/R25/R26/新R27)誤判為
    未揭露。全庫核對(scratchpad, 17處extraHits/choices含揭露文字)後補掃描, 只會讓既有
    豁免範圍變寬(不會把已抓到的真違規變不違規, 因現況全庫0違規基準線), 淨效果是消除
    這類假陽性, 不影響任何其他規則的既有判定。"""
    out = []
    for k in TEXT_DISC_KEYS:
        v = p.get(k)
        if isinstance(v, str) and v.strip():
            out.append(v)
    for e in p.get("effects", []) or []:
        for k in TEXT_DISC_KEYS:
            v = e.get(k)
            if isinstance(v, str) and v.strip():
                out.append(v)
    for eh in p.get("extraHits", []) or []:
        for k in TEXT_DISC_KEYS:
            v = eh.get(k)
            if isinstance(v, str) and v.strip():
                out.append(v)
    for ch in p.get("choices", []) or []:
        for k in TEXT_DISC_KEYS:
            v = ch.get(k)
            if isinstance(v, str) and v.strip():
                out.append(v)
        for e in ch.get("effects", []) or []:
            for k in TEXT_DISC_KEYS:
                v = e.get(k)
                if isinstance(v, str) and v.strip():
                    out.append(v)
    return out


def _own_disclosure_texts(e):
    """單一效果 dict 自身(不含戰法頂層、不含其他兄弟效果)的「非空字串」揭露文字。"""
    out = []
    for k in TEXT_DISC_KEYS:
        v = e.get(k)
        if isinstance(v, str) and v.strip():
            out.append(v)
    return out


# 批37 A: k 名稱 → 該效果類別在原文中常見的中文自稱詞彙, 供「戰法級揭露文字是否明確指涉
# 該效果類別」判斷用(見 _topic_disclosed 下方 effect 參數說明)。不求窮舉, 只取最常見、
# 確定性高的詞彙, 找不到對應詞彙表的 k 一律 fallback 為「不做類別窄化」(維持批28 A2 舊行為,
# 避免無對照表可查的 k 出現假陰性)。
R_EFFECT_KIND_SELF_KW = {
    "amp": ("amp", "造成傷害提高", "造成傷害降低", "易傷", "增傷"),
    "mitig": ("mitig", "受到傷害降低", "受到傷害提高", "減傷"),
    "decay": ("decay", "遞減", "衰減"),
    "heal": ("heal", "治療", "恢復兵力", "回復"),
    "stat": ("stat", "屬性", "武力", "智力", "統率", "統帥", "速度", "魅力"),
    "dot": ("dot", "持續傷害", "灼燒", "中毒", "水攻"),
    "stun": ("stun", "震懾", "眩暈"),
    "silence": ("silence", "沉默"),
    "disarm": ("disarm", "繳械"),
    "chaos": ("chaos", "混亂"),
    "ambush": ("ambush", "伏兵"),
    "taunt": ("taunt", "嘲諷"),
    "counter": ("counter", "反擊"),
    "settle": ("settle", "結算"),
    "dispel": ("dispel", "清除", "淨化", "解除"),
    "immune": ("immune", "免疫"),
    "insight": ("insight", "免疫"),
}


R13_TOPIC_PROXIMITY_WINDOW = 40  # 批45 D: keywords與kind_kw命中位置的相鄰窗口(字元距離), 見下方 _topic_disclosed docstring。
# 40字取自校勝帷幄回歸樣例的實測距離(「amp」與「受智力影響」相隔30字, 同一句子內的正常語意
# 修飾距離)+安全餘裕, 同時鴆毒案例的假豁免主要靠 AMBIGUOUS_TOPIC_KW 語境門檻擋下(「目標」與
# 「統率」相隔僅7~10字, 在此window內, 但因兩者分屬不同句子語意不相關, 靠語境門檻而非
# window本身排除), 兩個修法互補, 不衝突。


def _topic_disclosed(p, keywords, effect=None):
    """揭露文字裡, 是否有任一則提到 keywords 中的任一關鍵字。用於「主題相關揭露」判定
    (而非任何揭露都算數), 避免規則被無關主題的舊揭露誤豁免。

    批37 A(_topic_disclosed 精準化): 原本不分效果層級, 對戰法內任何一則揭露文字(含其他
    兄弟效果的 _note)做全文子字串掃描——同一戰法若某效果的 _note 恰好含主題關鍵字(如
    "群體"), 會連帶把完全不相干的另一個效果的同主題缺口也豁免掉(v16盲測實證: 形一陣
    decay效果的衰減註記含"群體", 連帶豁免了amp效果缺e.n的R13違規; 撫輯軍民mitig效果的
    scale族註記同款誤豁免heal/amp的e.n缺口, 見批37任務背景兩案例)。

    修法(效果級優先, 僅當呼叫端傳入 effect 參數時啟用窄化; 不傳則維持戰法級掃描, 相容
    R3/R5/R8/R16/R20等本就是「戰法整體」層級的既有判斷):
    1. 先查該效果自身的揭露文字(_own_disclosure_texts) 是否含關鍵字——效果自己承認的
       缺口, 直接視為已揭露。
    2. 若效果自身無揭露, 才退而查戰法頂層欄位(不含兄弟效果!) 的揭露文字——且要求該
       頂層文字同時明確指涉這個效果類別(k名稱字面, 或 R_EFFECT_KIND_SELF_KW 裡該k的
       自稱詞彙鄰近出現), 而不是恰好共用同一個泛用主題詞(如"群體")就算數。
       R_EFFECT_KIND_SELF_KW 查無對應k時, fallback 為「頂層文字含主題關鍵字即算」
       (維持批28 A2 既有寬度, 避免無對照表可查的k出現假陰性)。
    3. 完全不查其他兄弟效果的揭露文字(這正是v16兩案例的錯誤來源)。
    """
    if effect is None:
        for txt in _disclosure_texts(p):
            if any(kw in txt for kw in keywords):
                return True
        return False

    # 1) 效果自身揭露優先
    for txt in _own_disclosure_texts(effect):
        if any(kw in txt for kw in keywords):
            return True

    # 2) 退而查戰法頂層(不含兄弟效果), 且需明確指涉該效果類別
    #
    # 批45 D: 歧義詞需搭配強語境(修復鴆毒漏網案例) —— 原本只要求 top_texts 內「主題關鍵字」
    # (keywords)與「該k的自稱詞彙」(kind_kw)各自在文字裡任意位置出現一次即算數(both present
    # anywhere)。多數呼叫端的 keywords/kind_kw 本身已是語意明確的詞彙(如"settle"/"counter"/
    # "scale", 幾乎不會用在其他語境), 兩者同文字內各出現一次已是足夠訊號, 不應收緊。但少數
    # 泛用中文詞(見 AMBIGUOUS_TOPIC_KW, 目前僅"目標"/"人)")語意含糊, 可能指涉"bug本身所在
    # 的目標邏輯"而非"目標範圍描述"(鴆毒實測案例: 頂層_note同時討論「(1)武力降低30%數值
    # 修正」與「(2)dot結算目標邏輯錯誤打統率最高敵將而非中毒目標本身」兩個無關子議題, 前者
    # 巧合含kind_kw「武力」, 後者巧合含keywords「目標」與kind_kw「統率」湊巧同句相鄰, 兩者
    # 分居不同句子卻被視為同一組"明確指涉"而豁免了完全不相關的stat效果e.n缺口)。修法: 僅
    # 對 AMBIGUOUS_TOPIC_KW 成員要求額外搭配 AMBIGUOUS_TARGET_CONTEXT_RE(N人/目標數/→/~/
    # e.n等明確的目標範圍複合語境)才算數, 其餘正常語意明確的關鍵字維持原有"同文字內出現即可"
    # 的既有寬度, 不影響R1/R6/R20等其他規則既有的正確豁免判定。
    top_texts = []
    for k in TEXT_DISC_KEYS:
        v = p.get(k)
        if isinstance(v, str) and v.strip():
            top_texts.append(v)
    if not top_texts:
        return False
    k = effect.get("k")
    kind_kw = R_EFFECT_KIND_SELF_KW.get(k)
    for txt in top_texts:
        kw_positions = []
        for kw in keywords:
            for m in re.finditer(re.escape(kw), txt):
                if kw in AMBIGUOUS_TOPIC_KW:
                    window = txt[max(0, m.start() - 6):m.start() + len(kw) + 6]
                    if not AMBIGUOUS_TARGET_CONTEXT_RE.search(window):
                        continue  # 歧義詞("目標"/"人)")須鄰近明確目標範圍語境才算數, 純粹提及不算
                kw_positions.append(m.start())
        if not kw_positions:
            continue
        if kind_kw is None:
            return True  # 無對照表可查, fallback 維持批28 A2 舊寬度(仍要求keywords本身有命中)
        kind_positions = [m.start() for kw in kind_kw for m in re.finditer(re.escape(kw), txt)]
        if not kind_positions:
            continue
        for kp in kw_positions:
            for kdp in kind_positions:
                if abs(kp - kdp) <= R13_TOPIC_PROXIMITY_WINDOW:
                    return True
    return False


# 批45 D: 語意含糊、可能指涉「與目標範圍無關的其他事物」的泛用中文詞——目前僅"目標"(可能指
# "bug所在的目標邏輯"而非"目標範圍描述")與"人)"(可能是任意帶"人"字的片語巧合帶括號)。"單體"/
# "群體"/"全體"本身已是強訊號(這三詞在本庫語境幾乎只用於目標範圍描述), 不需要額外語境即可
# 採信, 不納入此集合。
AMBIGUOUS_TOPIC_KW = ("目標", "人)")
AMBIGUOUS_TARGET_CONTEXT_RE = re.compile(r"\d\s*人|目標數|→|~|e\.n|e\['n'\]|e\[\"n\"\]")  # 歧義詞需鄰近此類明確目標範圍複合語境才算數


# ---------------------------------------------------------------------------
# R16(批25): 回合閘門缺失 —— 原文「第N回合(時)」描述單一時間點爆發效果(非「第N回合起」
# 的常駐窗口, 那種已由既有 dur/R4 覆蓋, 見下方說明), 但戰法頂層 coef>0 且無 t["when"]
# (=沒有任何回合閘門, 該傷害段會每回合重複觸發, 而非只在第N回合觸發一次, 典型放大倍數
# =戰鬥總回合數, 常見8回合戰鬥即~8倍), 且無「主題相關」揭露(揭露文字須提到回合/when/
# 時機/延後/提前/窗口/視窗, 泛用的其他揭露如"疊層近似"不算數, 見_topic_disclosed)。
#
# 範圍界定(低誤報優先):
# - 只抓「第N回合」+ 非「起/開始」後綴(那是持續窗口語意, 常由 dur=N 或既有 when.from 天然
#   覆蓋, 不在本規則管轄, 見 engine_limitations.md 6.3/R4 既有機制)。
# - 只在 coef>0(=有實質傷害段可能被錯誤放大)時觸發; coef==0 的戰法此問題不適用(其 effects
#   段的回合窗口問題屬於 R1/R4/e.when 既有機制管轄範圍, 不重複)。
# - 版本區塊感知(split_version_blocks): 只在含該匹配的版本區塊內核對, 避免跨版本誤配。
# ---------------------------------------------------------------------------
R16_POINT_ROUND_RE = re.compile(r"第\s*(\d+)\s*回合(?!\s*(?:起|開始))")
R16_TIMING_KW = ("回合", "when", "時機", "延後", "提前", "窗口", "視窗")


def check_r16(p, txt):
    violations = []
    coef = p.get("coef") or 0
    if coef <= 0:
        return violations
    if p.get("when"):
        return violations
    if p.get("type") not in ("active", "command", "passive", "charge"):
        return violations
    for block in split_version_blocks(txt):
        m = R16_POINT_ROUND_RE.search(block)
        if not m:
            continue
        if _topic_disclosed(p, R16_TIMING_KW):
            return violations
        violations.append({
            "name": p["nameZh"], "rule": "R16",
            "message": f"原文「{m.group(0)}」描述單一時間點觸發, 但戰法 coef={coef} 且無 t.when 閘門"
                       f"(command/passive 無 when 時每回合皆會判定觸發, active 無 when 亦不受 prep 以外的窗口限制,"
                       f"未揭露的~N倍放大, N=戰鬥總回合數)",
            "evidence": block.strip()[:120],
        })
        break
    return violations


# ---------------------------------------------------------------------------
# R17(批25): 反應式治療缺失 —— 原文「受到(兵刃/謀略)傷害(時/後)...恢復/治療/回復」但
# heal 效果無 when.on(=常駐每回合無條件治療, 而非受傷當下反應式觸發), 且無「主題相關」
# 揭露(揭露文字須提到 when.on/反應式/onHit, 純粹的舊式EV折算說明(如"prob-ev")不算數
# ——那正是本規則要抓的"還沒升級成精確when.on建模"的殘留舊近似, 見 陷陣營/草船借箭 的
# 批22/23精確重建慣例作為對照組)。
# ---------------------------------------------------------------------------
R17_REACTIVE_HEAL_RE = re.compile(r"受到(?:兵刃|謀略)?傷害(?:時|後)[^。；;]{0,20}(?:恢復|治療|回復)")
R17_WHENON_KW = ("when.on", "反應式", "onHit", "on_hit")


def check_r17(p, txt):
    violations = []
    if not R17_REACTIVE_HEAL_RE.search(txt):
        return violations
    heals = [e for e in (p.get("effects") or []) if e.get("k") == "heal"]
    if not heals:
        return violations
    for h in heals:
        if (h.get("when") or {}).get("on"):
            continue
        # 批37 A: 傳入 effect=h 做效果級優先判斷。
        if _topic_disclosed(p, R17_WHENON_KW, effect=h):
            continue
        violations.append({
            "name": p["nameZh"], "rule": "R17",
            "message": "原文「受到傷害時/後...恢復/治療」描述反應式急救(受傷當下觸發), 但 heal 效果無"
                       " when.on(=被建模成常駐每回合治療), 且無提及 when.on/反應式 的揭露(可能是尚未"
                       "升級的舊EV折算殘留, 比照陷陣營/草船借箭已用 e.when.on+e.rate 精確重建的慣例)",
            "evidence": txt[:100].strip(),
        })
    return violations


# ---------------------------------------------------------------------------
# R18(批25): 無效佔位 —— 效果值全為0(heal.coef==0 / mitig.val==0 / amp.val==0 /
# stat.add==0且mult==1)但原文描述了實質機制動詞(恢復/治療/回復/降低/提高/提升/增加/傷害),
# 且該效果本身無「文字」揭露(裸 _est:true 不算, 見上方 _disclosure_texts 設計說明——
# 臨危救主即是"_est:true但兩個效果皆為0且無一字解釋"的典型案例, 過去的 has_disclosure()
# 誤把裸 _est 當成"已誠實揭露", 實際上完全沒有解釋內容)。
#
# 與既有 R5 的差異: R5 要求「原文有明確**數值**描述」(NUM_HINT正則抓百分比/機率等數字),
# 對「原文本身就沒給數值」(如臨危救主"我軍普攻有機率恢復兵力最低者並獲謀略減傷", 一個
# 數字都沒有)束手無策; R18 改用「機制動詞」(不要求數字), 專門補這個盲區——原文可以完全
# 沒有數字, 只要描述了真實機制(不是純裝飾性文字), 效果卻是全0佔位, 就算違規。
# ---------------------------------------------------------------------------
R18_MECH_VERB_RE = re.compile(r"恢復|治療|回復|降低|提高|提升|增加|減少|傷害")


def _is_zero_effect(e):
    k = e.get("k")
    if k == "heal":
        return (e.get("coef") or 0) == 0
    if k == "mitig":
        return (e.get("val") or 0) == 0
    if k == "amp":
        return (e.get("val") or 0) == 0
    if k == "stat":
        return (e.get("add") or 0) == 0 and e.get("mult", 1) == 1
    return False


def check_r18(p, txt):
    violations = []
    effects = p.get("effects") or []
    if not effects:
        return violations
    if not R18_MECH_VERB_RE.search(txt):
        return violations
    zeros = [e for e in effects if _is_zero_effect(e)]
    if not zeros:
        return violations
    for e in zeros:
        # 效果本身或戰法頂層須有「非空字串」的揭露文字才豁免(裸 _est/_todo:true 不算數)。
        has_text_disc = any(isinstance(p.get(k), str) and p.get(k).strip() for k in TEXT_DISC_KEYS) \
            or any(isinstance(e.get(k), str) and e.get(k).strip() for k in TEXT_DISC_KEYS)
        if has_text_disc:
            continue
        violations.append({
            "name": p["nameZh"], "rule": "R18",
            "message": f"效果 k={e.get('k')} 數值全為0(無效佔位), 但原文描述實質機制動詞, 且無文字揭露"
                       f"(裸 _est/_todo bool 旗標不算揭露, 需要實際解釋文字)",
            "evidence": txt[:100].strip(),
        })
    return violations


# ---------------------------------------------------------------------------
# R19(批25): dmgType 適用而未用 —— 原文明說「兵刃傷害降低/謀略傷害降低/兵刃傷害提高/
# 謀略傷害提高」等單一傷害類型措辭(排除「兵刃傷害和/與/及/、謀略傷害」這種雙型並列=
# 不分類型的合法寫法, 那種本就該讓 amp/mitig 不掛 dmgType, 全類型生效才是正確近似),
# 但「緊鄰該措辭、且數值最接近」的 amp/mitig 效果缺 dmgType, 且無「主題相關」揭露(揭露
# 文字須提到 dmgType/傷害類型/兵刃謀略區分等關鍵字; 若揭露文字聲稱"引擎無傷害類型過濾
# 機制"這類話術, 那本身就是 R20 要抓的 stale 用語, 因為 dmgType 原語自批24已存在——這裡
# 刻意讓 R19 的揭露豁免用嚴格關鍵字比對, 讓這類 stale 說法無法豁免掉 R19, 兩條規則相輔
# 相成)。
#
# 低誤報設計(比照 R1 的緊鄰數值綁定手法, 修正初版"戰法內任一單型措辭即懷疑全部amp/mitig"
# 的過寬綁定——長驅直入「使自己造成兵刃傷害提升」實際對應 stack 效果、緊接著另一句「使我軍
# 全體受到傷害降低」(不分型)才對應 mitig, 若不做數值綁定會誤把 stack 段的型別語意套到不
# 相關的 mitig 效果上):
# - 用視窗排除法找出「單一類型」命中(前後10字內若有 X傷害[和與及、]Y傷害 的並列模式,
#   判定為雙型合寫, 排除)。
# - 每個命中的「單一類型」措辭, 找該子句(逗號/句界切分)內最近的一個百分比數值(_nearest_pct_
#   like 邏輯), 只在能找到數值、且該數值與某個 amp/mitig 的 val 相差 <=6%(比照 R1 的綁定
#   容忍度)時, 才判定「這個效果對應這句話」, 缺 dmgType 才算違規——避免對著整戰法無差別
#   核對, 只精準核對真正被這句話描述的那一個效果。
# ---------------------------------------------------------------------------
R19_TYPED_DMG_RE = re.compile(
    r"(兵刃|謀略)傷害(?:降低|提高|提升|減少|增加)\s*(\d+(?:\.\d+)?)\s*%?"
    r"(?:\s*(?:→|~|-)\s*(\d+(?:\.\d+)?)\s*%?)?"
)
R19_COMBINED_WINDOW_RE = re.compile(r"(兵刃|謀略)傷害[和與及、](兵刃|謀略)傷害")
R19_DMGTYPE_DISC_KW = ("dmgType", "傷害類型", "兵刃/謀略", "兵刃謀略", "不分兵刃", "不分類型")
R19_TYPE_ZH2K = {"兵刃": "phys", "謀略": "intel"}


def check_r19(p, txt):
    violations = []
    amp_mitig = [e for e in (p.get("effects") or []) if e.get("k") in ("amp", "mitig")]
    if not amp_mitig:
        return violations
    if all(e.get("dmgType") for e in amp_mitig):
        return violations
    # 批37 A: 移除舊的戰法級early-exit(_topic_disclosed(p, ...)無effect scope時, 任一
    # 兄弟效果的無關_note含"dmgType"字面就會豁免掉整個戰法所有amp/mitig的缺口)。改為
    # 下方就近綁定到具體效果(bound)後才做效果級豁免判斷, 見下方迴圈內的呼叫。
    seen_effect_ids = set()
    for clause in split_clauses(txt):
        for m in R19_TYPED_DMG_RE.finditer(clause):
            window = clause[max(0, m.start() - 10):m.end() + 2]
            if R19_COMBINED_WINDOW_RE.search(window):
                continue
            expect_val = float(m.group(3) if m.group(3) else m.group(2)) / 100 if m.group(2) else None
            # 就近比對: 該子句內數值與某個缺 dmgType 的 amp/mitig 效果 val 相差 <=6% 才綁定
            # (同 R1 的容忍度慣例), 找不到明確可比對的效果就不猜, 保守跳過。
            candidates = [e for e in amp_mitig if not e.get("dmgType")]
            if not candidates:
                continue
            # 會心/奇謀EV折算特例(如 猛擊/校勝帷幄/錦帆百翎): 原文固定寫「觸發時XX傷害提高
            # 100%」(暴擊倍率本身是100%, 非戰法實際val), 但落地的amp.val是「機率×倍率」EV
            # 折算後的小數值(如65%機率×130%=0.65), 與文字裡的100%數值相差極大, 一般數值
            # 綁定會誤判無關聯而放過。用_approx=="crit-ev"辨識這個已知模式, 100%特判直接
            # 綁定同一子句唯一的crit-ev候選(不比對數值, 因為此模式下文字數值恆為100%不具
            # 綁定意義)。
            crit_ev_candidates = [e for e in candidates if e.get("_approx") == "crit-ev"]
            # 機率折算過的效果(_approx含"prob-ev"或"crit-ev"標記)其 val 已經是"機率×倍率"
            # 折算後的小數, 與原句子面數字(折算前的單一倍率或觸發機率)不會相等, 數值比對
            # 天然失效——這類效果只能靠「唯一候選」或「who/身份關鍵字」消歧義, 不能靠數值。
            folded = {"prob-ev", "crit-ev"}
            is_fold = lambda e: e.get("_approx") in folded or (
                isinstance(e.get("_approx"), str) and "prob-ev" in e.get("_approx", ""))
            bound = None
            if expect_val is not None and abs(expect_val - 1.0) < 1e-9 and len(crit_ev_candidates) >= 1:
                # 100%命中crit-ev折算模式(如 猛擊/校勝帷幄/錦帆百翎「觸發時XX傷害提高100%」):
                # 子句提及「自身」或「友軍/我軍」時用 who 縮小到單一候選; 只有一個候選時
                # 直接綁定; 多候選且無法消歧義時保守跳過。
                if len(crit_ev_candidates) == 1:
                    bound = crit_ev_candidates
                elif "自身" in clause or "自己" in clause:
                    who_matched = [e for e in crit_ev_candidates if e.get("who") == "self"]
                    if len(who_matched) == 1:
                        bound = who_matched
                elif "友軍" in clause or "我軍" in clause:
                    who_matched = [e for e in crit_ev_candidates if e.get("who") in ("ally", "leader", "subs")]
                    if len(who_matched) == 1:
                        bound = who_matched
            elif expect_val is not None:
                # 一般數值就近比對(候選不論一個或多個, 只要精確對得上才綁定, 避免長驅直入
                # 這類"唯一候選但數值明顯對不上"的假綁定——若唯一候選本身是機率折算值,
                # 改用下面的"抽不到可信數值"分支處理)。
                non_folded = [e for e in candidates if not is_fold(e)]
                if non_folded:
                    scored = [(abs(abs(e.get("val", 0)) - expect_val), e) for e in non_folded]
                    scored.sort(key=lambda x: x[0])
                    best_diff, best_e = scored[0]
                    if best_diff <= 0.06:
                        bound = [best_e]
                if bound is None:
                    # 非折算候選裡沒有對得上數值的: 若唯一候選是機率折算值(如焰逐風飛的
                    # amp, prob-ev折算後與原句"6%→12%"不再一致), 仍可放心綁定(無歧義);
                    # 有多個折算候選則保守跳過。
                    folded_candidates = [e for e in candidates if is_fold(e)]
                    if len(folded_candidates) == 1 and not non_folded:
                        bound = folded_candidates
            else:
                # 抽不到百分比數值(如「提高兵刃傷害」無跟隨數字): 只在該戰法唯一一個
                # amp/mitig 缺 dmgType 時保守綁定(不需要猜是哪一個), 多個候選時跳過。
                if len(candidates) == 1:
                    bound = candidates
            if bound is None:
                continue
            for e in bound:
                if id(e) in seen_effect_ids:
                    continue
                if _topic_disclosed(p, R19_DMGTYPE_DISC_KW, effect=e):
                    continue
                seen_effect_ids.add(id(e))
                dmg_type_zh = m.group(1)
                violations.append({
                    "name": p["nameZh"], "rule": "R19",
                    "message": f"原文含單一傷害類型措辭「{m.group(0).strip()}」(非兵刃謀略並列), 緊鄰數值綁定到"
                               f" k={e.get('k')}(val={e.get('val')}) 效果, 該效果缺 dmgType"
                               f"(應為 dmgType:\"{R19_TYPE_ZH2K.get(dmg_type_zh)}\"), 且無揭露"
                               f"(dmgType 原語自批24已存在, 應可精確表達)",
                    "evidence": clause.strip()[:120],
                })
    return violations


# ---------------------------------------------------------------------------
# R20(批25): stale 能力聲明總巡檢 —— _todo/_note 等揭露文字聲稱「引擎無X/不支援X/無對應
# 原語」, 但 X 實際上是引擎已支援的能力(見 ENGINE_CAPABILITIES, 從 engine.js/sgz.py 的
# apply_effects() k 分派段 + when/targetSel/ifTargetHas/e.n/e.rate/dmgType 等輔助欄位
# 整理而成)。制度化批24 A項「stale揭露清剿」的手工做法: 把「引擎已支援的能力清單」做成
# 資料結構, 未來新原語落地時只要更新這份清單, 舊 stale 註記就會被本規則自動抓出來,
# 不必每批重新人工全庫翻找。
#
# 判定: 揭露文字裡若同時出現「否定語氣詞」(引擎無/不支援/無對應原語/無此原語/引擎目前無)
# 與某個「能力關鍵字」的緊鄰片語(如「引擎無「單次格擋」原語」), 且該能力關鍵字對應
# ENGINE_CAPABILITIES 裡「已支援」的項目, 判定為 stale。用能力關鍵字→中文別名清單的
# 對照表, 而非泛用比對, 避免誤傷"能力關鍵字剛好出現在句子裡但語意其實是別的東西"的情形
# (低誤報優先, 只收錄批25全庫核對後確認的高信度別名)。
# ---------------------------------------------------------------------------
# 批37 B(R26決策): 補「無法表達」——義膽雄心批32停損註記「engine無法表達回合奇偶交替條件」
# 用的正是此措辭, 且不在原否定詞表中, 加上 alias 表也沒有「奇偶交替」條目, 兩個洞疊加讓該
# stale停損逃過R20直到v16盲測才現形。批37裁決: 不新增基於「停損措辭」(不硬修/暫不/超出本批等)
# 的獨立規則R26——該類措辭大量出現於「實測樣本缺口」(非引擎能力缺口, 如陷陣營高順條件)與
# 「複核後已確認仍成立」的正當停損(誤報難控), 改為(a)強化R20(本處否定詞+下方parity別名),
# (b)批37一次性清剿(掃描13筆/9戰法, 重建3過期/註記6仍成立), (c)維護規約寫入engine_limitations.md
# (停損註記必須點名具體缺失原語, 讓R20 alias掃描在原語落地時自動抓到過期)。
NEGATION_KW = ("引擎無", "不支援", "無對應原語", "無此原語", "引擎不支援", "引擎目前無", "不分", "無法區分", "無法表達")

# 能力關鍵字(中文別名) -> 該能力在引擎的實際名稱(供違規訊息顯示); 只收錄「批25核對後
# 確認引擎確實已支援、且全庫仍可能有 stale 用語提及」的能力, 非全量能力清單(全量能力見
# engine_limitations.md 附錄; 這裡刻意保守, 只收錄已知會被誤稱「不支援」的高風險別名,
# 避免用寬鬆關鍵字誤傷措辭相近但語意不同的合法揭露, 如"引擎無per-instance機率原語"
# 這種語意精確、目前真的不支援的措辭不應命中任何別名)。
ENGINE_CAPABILITY_ALIASES = {
    # 批172(麾軍結陣, 台版新戰法全新收錄): 新原語族×7, 見scratchpad/_b172_ledger.md與
    # engine.js/sgz.py各消費端(避免重演批170遺漏, R20-drift selftest已抓到scaleBase/
    # valIfNativePrep兩項, 這裡連同其餘未被自動掃描到的一併補登)。
    "自帶戰法為主動戰法時生效": "nativeGate(批172新增, 頂層欄位, Unit建構時期一次性過濾:"
                "持有者自己的native/自帶戰法type須在types清單內, 否則整戰法不生效, 見"
                "engine.js/sgz.py this.tactics過濾段落nativeTypeOf()/native_type_of())",
    "若為準備戰法則提升": "valIfNativePrep(批172新增, k==\"rateup\"效果專屬欄位: 持有者自己"
                "native tactic為準備戰法(prep===1)時改用此替代值, 對稱既有valLeader但判斷軸"
                "為native tactic是否prep, 見nativeIsPrep()/native_is_prep()消費端)",
    "受武力統率之和影響": "scale:\"forcePlusCommand\"(批172新增, rateScaleOf同批分支, 對稱"
                "既有intelPlusCharm「雙屬性相加」複合縮放但改force+command, 需搭配e.scaleBase"
                "(覆蓋預設基準點100, 雙屬性和應為200)一併使用, 見k==\"rateup\"消費端)",
    "受我軍全體武力與統帥之和影響": "scale:\"teamForceCommandSum\"(批172新增, rateScaleOf同批"
                "分支, 對稱既有teamIntelSum但改雙屬性(force+command)之和, sumStatOf(allies,"
                "\"force\")+sumStatOf(allies,\"command\")team-wide加總後傳入, 見"
                "burstActionFor()消費端)",
    "受我方全體已造成兵刃傷害影響": "dmgDoneAccum(批172新增, 全戰鬥累計「造成的兵刃傷害量」,"
                "對稱既有healDoneAccum但方向為攻擊側, damage()尾端累計(kind===\"phys\"時),"
                "team-wide逐盟友加總後供burstActionFor()縮放消費, 見Unit建構式this.dmgDoneAccum"
                "宣告處)",
    "受我方已造成治療量影響": "healDoneAccum(批147既有原語, 麾軍結陣burstAction治療分支"
                "team-wide沿用同一累計欄位, 見burstActionFor()消費端)",
    "執行3-6次": "burstAction(批172新增頂層欄位, 對稱既有leaderFirstRoundChoice設計: "
                "own_round固定時點(預設第5回合行動前)+burstActionFor()/burst_action_for()"
                "無條件全體command/passive掃描, N次迴圈每次獨立50/50擲骰二擇一(隨機敵單體"
                "兵刃傷害/治療我軍最殘友軍), 詳見該函式定義處docstring)",
    # 批171補登(批170遺漏, R20-drift selftest抓出): 種族標籤(tags)原語族×7, 見批170台帳
    # scratchpad/_b170_ledger.md 與 engine.js/sgz.py 各消費端。
    "施放者標籤": "ifCasterTag(批170新增, 效果級布林gate: 施放者tags須含指定標籤(蠻/黃/仙),"
                "太平道法白名單遷移案, 見 applyEffects e.ifCasterTag 判斷)",
    "主將標籤": "ifLeaderTag(批170新增, 效果級布林gate: 隊伍主將tags須含指定標籤,"
                "象兵reducePctTagBonus.ifLeaderTag 統領蠻族條件, 見 applyEffects)",
    "目標標籤": "ifTargetTag(批170新增, dests過濾+TARGET_GATE_KEYS登記, 對黃巾/蠻族目標"
                "生效類條件, 太平道法/聚石成金案, 見 filter-then-pick 池)",
    "每名蠻族發動率": "rateTagBonus(批170新增, {tag,per}: 我軍每多1名帶tag武將發動率+per,"
                "countAllyTag細分類取代countAllyFaction(faction==群過寬近似), 南蠻渠魁案)",
    "蠻族降傷加成": "reducePctTagBonus(批170新增, preDmgHook專屬{tag,per,ifLeaderTag},"
                "象兵: 統領蠻族時每多1名蠻族額外降傷, 見 damage() preDmgHook 消費端)",
    "攻擊者標籤": "attackerTagBonus(批170新增, settle效果段專屬字串欄位: 事件源攻擊者tags"
                "含指定標籤時也計入疊層, 毒泉拒蜀蠻族非普攻疊猛毒案)",
    "目標標籤縮放": "scaleIfTargetTag(批170新增, k==stat/mitig專屬{tag,scale,scaleDiv,from},"
                "from:\"leader\"讀隊伍主將屬性, 聚石成金黃巾條件主將縮放案)",
    "單次格擋": "block(次數型格擋, 批22新增, val/times欄位, 見 push_block/consume_block)",
    "狀態免疫": "immune(單項控制免疫, 批16新增, k:\"immune\"+types欄位, 見 push_immune/is_immune_to;"
                "僅涵蓋 stun/silence/disarm/chaos/ambush 五種控制類型, 不含 healblock/其他非控制狀態,"
                "故「免疫禁療」等非控制類狀態的免疫聲明不算 stale)",
    "傷害類型過濾": "dmgType(批24新增, amp/mitig 效果欄位, 見 sgz.py amp()/addbonus() dmg_type 參數)",
    "傷害類型區分": "dmgType(同上)",
    "兵刃/謀略": "dmgType(批24新增, amp/mitig 效果欄位, 見 sgz.py amp()/addbonus() dmg_type 參數;"
                "「不分兵刃/謀略」等措辭應視為 dmgType 落地前的舊近似說明, 落地後需重寫)",
    "造成傷害時": "dealtDamage(批27新增, when.on==\"dealtDamage\", 見 sgz.py/engine.js 的"
                "on_deal_tacs/on_deal_effect_tacs + dealt_damage()/dealtDamage() 掛在 hit() 傷害"
                "結算後對 src 掃描; 支援選填 when.dmgType 區分兵刃/謀略觸發條件)",
    "主將時": "ifLeader(批26新增, 效果級「施放者須為隊伍主將(index 0)」條件閘門, 見 engine.js/sgz.py"
                " applyEffects 對 e.ifLeader 的判斷: caster!==allies[0] 時該效果段整段不觸發)",
    "無條件判斷": "ifLeader(同上; 「限X時觸發,引擎無條件判斷」這類措辭是 ifLeader 落地前的舊近似"
                "說明, 落地後應改寫並補上 e.ifLeader:true)",
    "若XX統領": "ifLeaderIs(批44新增, 效果級/extraHits段級「隊伍主將(allies[0])的武將名須匹配指定"
                "值」條件閘門, 對稱ifLeader(布林)——ifLeaderIs 額外要求 allies[0].g.name 等於指定"
                "值(字串或陣列, 陣列為OR語意), 見 engine.js/sgz.py applyEffects/fireExtraHits 對"
                "e.ifLeaderIs/eh.ifLeaderIs 的判斷。「特定武將統領時, XX加成」這類措辭若聲稱"
                "「引擎無持有者=特定武將的條件判斷」屬 ifLeaderIs 落地前的舊近似說明, 落地後應"
                "改寫並補上 ifLeaderIs; 惟需注意 ifLeaderIs 只解決「條件判斷」本身, 若該戰法的"
                "缺口是「上游效果/scale曲線/rate本身缺失」等其他維度, ifLeaderIs 無法單獨解決,"
                "應個別核實, 不可一概而論已解決)",
    "統領時提升": "ifLeaderIs(同上)",
    "持有者為": "ifLeaderIs(同上)",
    "傷害來源區分": "dmgType/normalOnly(批24/28新增, amp/mitig 效果欄位, dmgType 區分兵刃/謀略"
                "來源, normalOnly 區分普攻/戰法來源, 見 engine.js addbonus() 的 dmgType/isNormal"
                "過濾參數; 「引擎mitig無傷害來源區分」這類措辭應視為兩原語落地前的舊近似說明)",
    "普攻傷害": "normalOnly(批28新增, amp/mitig/redirect 效果欄位, 限定只對「普通攻擊」造成/受到的"
                "傷害生效, 見 engine.js addbonus()/hit() 對 f.normalOnly + isNormal 的過濾判斷)",
    "代替主將": "guardFor(批28新增, counter 效果欄位 guardFor:\"leader\", 登記進主將"
                "counterGuards 清單, 由 hit() 在主將受普攻時代為觸發還擊, 見 engine.js/sgz.py)",
    "主將受擊時": "guardFor(同上)",
    "為主將承受": "guardFor(同上; 若該筆描述的是「代為反擊攻擊者」而非「代為承受傷害轉移」, 對應"
                "counter.guardFor:\"leader\"; 若確實是傷害轉移/代承語意, 批J(禁近似令-transfer"
                "轉移族)已新增 redirect.guardFor:\"leader\"(單次全額或e.share指定比例代承, 登記進"
                "allies[0].absorbGuards/absorb_guards, 見hit()內對應判斷, 古之惡來「隨後為我軍"
                "主將承擔此次普通攻擊」首次落地)——「redirect機制只能保護全體我軍分擔傷害, 無法"
                "精確限定僅主將+僅這一次」這類措辭是redirect.guardFor落地前的舊近似說明, 落地後"
                "應改寫並補上k:\"redirect\"+guardFor:\"leader\"。",
    "單一目標傷害轉移": "redirect.guardFor:\"leader\"(批J新增, 同上「為主將承受」條目)",
    "單次代承": "redirect.guardFor:\"leader\"(批J新增, 同上「為主將承受」條目; 「單次」對應"
                "guardFor機制本身每回合限觸發1次的節流慣例, 「全額」對應e.share預設1.0)",
    "每次發動": "stackPer(批26新增, stack 效果欄位 stackPer:\"cast\", 每次成功發動遞增疊層,"
                "對比預設 stackPer:\"round\" 逐回合遞增, 見 engine.js/sgz.py applyStackCast();"
                "批37 B 新增第三種模式 stackPer:\"attack\", 每次普攻確實命中造成傷害後遞增,"
                "掛 dealtDamage 事件點, 見 dealtDamage()/dealt_damage() 頂端; 批86 新增第四種模式"
                "stackPer:\"dealtDamage\", 每次造成指定 dmgType 傷害後遞增(不限普攻, 涵蓋普攻/"
                "兵刃戰法/突擊等任何造成傷害的手段), 同樣掛 dealtDamage 事件點, 對比 \"attack\""
                "模式硬性要求 isNormal, 見長驅直入批86重建)",
    "普攻疊加": "stackPer(批37 B 新增 stackPer:\"attack\", 每次普攻命中後+1層, 見上方「每次發動」"
                "條目; 「stack以回合遞增近似逐次普攻疊加」這類措辭是 attack 模式落地前的舊近似"
                "說明, 落地後應改寫並補上 stackPer:\"attack\")",
    "每次造成傷害後疊加": "stackPer:\"dealtDamage\"(批86新增, 見上方「每次發動」條目;"
                "「stack以回合遞增近似每次造成傷害疊加」這類措辭是 dealtDamage 模式落地前的舊"
                "近似說明, 落地後應改寫並補上 stackPer:\"dealtDamage\"+e.dmgType, 長驅直入首次"
                "落地)",
    "普攻後觸發": "when.normalOnly(批37 B新增, dealtDamage 反應式的觸發過濾旗標(戰法級 t.when 與"
                "效果級 e.when 皆可), 限「普通攻擊」造成的傷害才觸發(dmgType:\"phys\" 無法區分普攻"
                "與兵刃戰法傷害), 見 engine.js dealtDamage()/sgz.py dealt_damage() 的 normalOnly 判斷)",
    "普通攻擊之後": "when.normalOnly(同上; 「普通攻擊之後...機率使目標X」句型用"
                "when:{on:\"dealtDamage\",normalOnly:true}+e.rate 精確表達, 見奮突批37重建)",
    "普攻轉為": "convertNormal(批76新增, k:\"convertNormal\"效果, 真正把持有者/who選定單位的"
                "普通攻擊本體改成指定kind(如謀略), 取代「額外追加一段攻擊」的近似做法; 見"
                "engine.js/sgz.py Unit.normalKindOverride欄位 + doNormalAttack()/do_normal_attack()"
                "消費端(深謀遠慮「我軍主將普通攻擊轉為謀略傷害」首次使用)。「引擎無法真正轉換普攻"
                "傷害類型,只能疊加額外攻擊」這類措辭是convertNormal落地前的舊近似說明, 落地後應"
                "改寫並補上k:\"convertNormal\"。",
    "轉為謀略傷害": "convertNormal(同上)",
    "三選一": "choices(批16新增, 戰法欄 choices:[{weight,effects,...}], 發動時按權重隨機選一組"
                "效果; 批27 C 已擴充支援反應式 onHit 路徑同樣消費 choices, 見 engine.js pickChoice())",
    "二選一": "choices(同上)",
    "其中一種": "choices(同上)",
    "選標": "targetSel(批18新增, 戰法/效果/extraHits級欄位, 依準則(如maxForce/minCommand等)挑選"
                "單一目標, 見 engine.js pickByCriterion())",
    "指定目標": "targetSel(同上)",
    "已有該狀態": "ifTargetHas(批16新增, 效果/extraHits級條件欄位, 只對「已具備該狀態」的目標"
                "生效/結算, 見 engine.js targetHas()/ifTargetHas 過濾)",
    "既有狀態": "ifTargetHas(同上)",
    "任一控制狀態": "ifTargetHas 支援陣列(批I新增, 禁近似令-scale/比較族)——OR語意, 目標命中陣列"
                "內任一單一狀態即算符合(震懾/計窮/繳械/混亂等), 見 sgz.py/engine.js target_has()/"
                "targetHas() 對 list/Array 輸入的遞迴OR判斷, ifTargetHasNot 沿用同一函式取反"
                "(De Morgan's律自動給出正確的「皆非」語意)。深藏若虛/百步穿楊/橫掃千軍首次落地。"
                "「ifTargetHas只能擇一/單值」這類措辭是陣列支援落地前的舊近似說明, 落地後應改寫"
                "並補上陣列值。",
    "繳械或計窮": "ifTargetHas 支援陣列(同上, 橫掃千軍原文用字)",
    "虛弱狀態": "target_has()/targetHas() 新增 weak/虛弱 ctype(批I新增, 見「u.addbonus('amp')<=-1」"
                "判斷, 對稱既有extra/群攻用addbonus查詢的慣例), 可作 ifTargetHas/ifTargetHasNot 的"
                "值使用(挫志怒襲「已處於虛弱狀態」)。「引擎無法偵測amp(-1)虛弱狀態」這類措辭是"
                "weak ctype落地前的舊近似說明, 落地後應改寫並補上 ifTargetHasNot:\"weak\"。",
    "受自身最高屬性影響": "scale:\"maxStat\"(批I新增, 禁近似令-scale/比較族)——動態取施放者當下"
                "四維(force/intel/command/speed, 不含魅力)最高一項代入SCALE_G, 見 sgz.py/engine.js"
                " scale_of()/scaleOf() 對 scale===\"maxStat\" 的特判分支, 零新增呼叫點(全庫既有"
                "svVal/svMult/svAdd/lockedScaleOf 一律透過scale_of()讀取)。扶危定傾/剛柔並濟/"
                "整軍經武首次落地。「scale只支援固定單一屬性, 無法表達取最高者」這類措辭是"
                "maxStat落地前的舊近似說明, 落地後應改寫並補上 scale:\"maxStat\"。",
    "受最高屬性影響": "scale:\"maxStat\"(同上)",
    "持續傷害受屬性影響": "dot 分支的 kind(或無 e.kind 時 fallback t.kind)決定 atk-def 要讀施放者/"
                "目標的哪一項屬性(kind===\"intel\"→atk=智力/def=智力, 否則→atk=武力/def=統率, 見"
                "engine.js/sgz.py 的 damage() 與 k===\"dot\" 分支), atk−def 的差值本身就是「受X"
                "屬性影響」的完整數學表達, kind 才是這句話唯一的載體。批60曾新增 e.scale/"
                "e.scaleDiv 接線(dotCoef *= scaleOf(caster, e.scale, e.scaleDiv), 對稱 amp/mitig/"
                "heal 既有scale消費慣例), 經批68 user權威錨點 haozhao_dot_20260714(郝昭金城湯池"
                "灼燒五點戰報, 決定性雙重計算檢驗: 同敵智下施放智提升的傷害比實測1.205, 純"
                "atk-def公式預測1.207吻合, 疊批60×scaleOf倍率預測1.333明顯過高)證實是雙重計算"
                "(kind已內建的屬性差, scale又對同一屬性乘一次)後已撤銷, 全庫dot段的scale/"
                "scaleDiv欄位亦已清空(見tactics_parsed.json各段_note、calibration_anchors.json "
                "haozhao_dot_20260714)。「dot分支消費e.scale/scaleOf(caster,e.scale)接線/持續"
                "傷害透過scale額外縮放」這類措辭是批60接線期間(2026-07, 已撤銷)的舊說明, 現況"
                "應改寫為「kind決定atk-def屬性, 不再有額外scale倍率」。「持續傷害不受屬性影響/"
                "dot分支不區分武力智力/dot無法表達受X屬性影響」這類措辭若聲稱dot完全不受任何"
                "屬性影響仍屬stale(kind本身就是這句話的實作), 應改寫並核對該dot段kind是否對應"
                "本文屬性(不確定時對照calibration_anchors.json haozhao_dot_20260714的判定式)。",
    "自身最高屬性": "e.stat===\"maxStat\"(批I新增, k===\"stat\"效果動態解析為施放者當下四維最高"
                "一項的欄位名, 見 sgz.py resolve_stat_field()/engine.js resolveStatField(); 與"
                "scale===\"maxStat\"共用「四維中最高一項」判斷但消費端不同(一個回傳倍數, 一個回傳"
                "欄位名)。形一陣首次落地。",
    "取最高一項": "scale:\"maxStat\" 或 e.stat===\"maxStat\"(同上兩則, 依語境擇一: 縮放倍數用"
                "scale, 屬性欄位選擇用e.stat)",
    "武力較高": "ifStatCompare(批I新增, 禁近似令-scale/比較族)——比較「參照方(施放者/我軍主將)"
                "vs目標」同一屬性大小, 決定效果/extraHits段是否生效, 見 sgz.py stat_compare_ok()/"
                "engine.js statCompareOk()。摧鋒斷刃「若自身武力較高」首次落地。「引擎無法比較"
                "施放者與目標屬性高低」這類措辭是ifStatCompare落地前的舊近似說明, 落地後應改寫"
                "並補上 ifStatCompare。",
    "智力高於": "ifStatCompare(同上; 竊幸乘寵「若自身智力高於目標」)",
    "魅力低於": "ifStatCompare(同上; vs:\"leader\"變體, 比較目標vs我軍隊伍主將而非施放者自身,"
                "聚石成金「敵軍魅力低於我軍主將」)",
    "雙方智力差": "scaleCompare(批I新增, 禁近似令-scale/比較族)——施放者vs目標同一屬性「差值」"
                "代入縮放曲線(對稱scale_of單方固定屬性, 但讀取雙方差值), 見 sgz.py"
                " scale_compare_of()/engine.js scaleCompareOf()。神機妙算「並基於雙方智力差額外"
                "提高」首次落地(掛在頂層t.scaleCompare, 於active_fired_for()/activeFiredFor()"
                "主coef傷害段消費)。「智力差加成機制完全未建模,現有scale機制只讀取單方屬性」"
                "這類措辭是scaleCompare落地前的舊近似說明, 落地後應改寫並補上 t.scaleCompare。",
    "雙方武力之差": "scaleCompare(同上模式; 若該筆已因文本修正/查證而確認本文無此描述, 應視為"
                "stale交叉引用移除, 非仍待落地, 見才辯機捷批I複核個案)",
    "奇偶交替": "when.parity(批16新增, 戰法級t.when與效果級e.when皆支援 parity:\"odd\"/\"even\","
                "見 roundOk()/round_ok(); passive/command 的 coef 傷害段擲骰自批32起亦讀 roundOk;"
                "配合批30 everyRound 可表達「奇數回合效果A/偶數回合效果B」互斥交替(義膽雄心批37重建"
                "先例); 「無法表達回合奇偶交替」這類措辭是該組合落地前的舊近似說明, 落地後應重建)",
    "回合奇偶": "when.parity(同上)",
    "對自己造成傷害": "selfDamage(批72新增, k:\"selfDamage\"{coef,kind}, 對「施放者自己」的即時傷害"
                "代價子句, 見 engine.js/sgz.py applyEffects/apply_effects k===\"selfDamage\"分支——"
                "施放時直接對caster自身走damage()結算(非hit(), 避開dodge/block/shield/guardian/"
                "counter等防禦鏈介入自傷代價), 直接扣troop/計入wounded池, 苦肉計「對自己造成兵刃"
                "傷害(傷害率40%)」首次落地; 「引擎無法表達對自己造成傷害/自傷代價未建模」這類措辭"
                "是selfDamage落地前的舊近似說明, 落地後應改寫並補上 k:\"selfDamage\")",
    "自傷代價": "selfDamage(同上)",
    "對自身造成傷害": "selfDamage(同上)",
    "每回合機率": "everyRound(批30新增, 效果級旗標 e.everyRound:true, 非heal效果的逐回合重擲通道,"
                "與既有heal_only常駐通道對稱, 見 engine.js/sgz.py applyEffects 的 e.everyRound 判斷式;"
                "「引擎只有heal逐回合重擲/其餘k在prep套用後不會逐回合重新判定」這類措辭是 everyRound"
                "落地前的舊近似說明, 落地後應改寫並補上 e.everyRound:true)",
    "逐回合重擲": "everyRound(同上)",
    "逐回合重新判定": "everyRound(同上)",
    # 批31: activeFired 只覆蓋「自身」成功發動主動/突擊戰法這個方向的事件廣播(見
    # active_fired_tacs/active_fired_effect_tacs + active_fired()/activeFired())。批38 A 已擴充
    # when.who("ally"/"enemy")跨單位事件廣播(activeFired/onHit/dealtDamage三事件點皆支援, 見
    # broadcast_holders/active_fired_for/on_hit_for/dealt_damage_for), 「敵軍/友軍發動戰法時」
    # (舌戰群儒/神機妙算/經天緯地方向)已可用 when:{on:"activeFired", who:"enemy"/"ally"} 精確
    # 表達並已完成遷移(見 engine_limitations.md 批38節)。但仍非萬能: (1) 單一tactic物件只有
    # 一個t.when, 無法同時掛「自身主動施放」與「監聽隊友之後發動」兩個獨立事件(十二奇策這類
    # 「先買buff, 之後由任一人觸發」的複合時序仍是缺口, 見該筆_todo); (2) who:"ally"/"enemy"
    # 目前只支援 attacked/damaged/dealtDamage/activeFired 三種既有事件的廣播擴展, 不支援全新
    # 事件種類(如「狀態施加」, 機鑑先識缺口仍在); (3) activeFired 事件本身只在 fire===true
    # (真正成功)之後才廣播, 「敵軍嘗試發動」(不論成功與否)與「敵軍成功發動」之間仍有粒度落差
    # (神機妙算/舌戰群儒遷移時已誠實記錄此點, 非新缺口, 是fire機制設計本身的既有邊界)。
    "自帶主動戰法": "activeFired(批31新增, when.on==\"activeFired\", 見 sgz.py/engine.js 的"
                "active_fired_tacs/active_fired_effect_tacs + active_fired()/activeFired() 掛在"
                "fight() 主迴圈 active/charge 型戰法 fire===true 判定通過後對施放者自身掃描;"
                "批38 A 新增 when.who(\"ally\"/\"enemy\")後, 亦可監聽隊友/敵軍的同一事件, 見下方"
                "「友軍發動戰法」/「敵軍發動主動戰法」條目)",
    "成功發動": "activeFired(同上; 「成功發動自帶主動戰法前/後」「自身成功發動突擊戰法後」這類"
                "第一人稱措辭若指的是自身主動/突擊戰法發動事件, 是 activeFired 的落地範圍;"
                "批38 A 起「敵軍/友軍發動戰法時」也已可用 when.who 精確表達, 見下方條目, 不再"
                "一概視為未解決缺口——需逐筆核對是否仍卡在「複合時序」(如十二奇策)或「全新"
                "事件種類」(如機鑑先識狀態鏡射)等批38範圍外的阻塞點)",
    "友軍發動戰法": "activeFired+who:\"ally\"(批38 A新增, when:{on:\"activeFired\",who:\"ally\"},"
                "見 sgz.py/engine.js 的 broadcast_holders/active_fired_for(\"ally\")分支; 持有者"
                "監聽「我軍全體(含自己)任一人成功發動主動/突擊戰法」事件, 見經天緯地批38遷移)",
    "友軍發動主動戰法": "activeFired+who:\"ally\"(同上, 見十二奇策/經天緯地)",
    "我軍全體發動": "activeFired+who:\"ally\"(同上; 若該筆同時有「自己先施放買buff」與「之後由"
                "隊友觸發」兩個獨立事件並存於同一戰法, 單一t.when仍無法表達複合時序, 需個案核對"
                "是否仍為缺口, 見十二奇策批38 _todo)",
    "敵軍發動主動戰法": "activeFired+who:\"enemy\"(批38 A新增, when:{on:\"activeFired\",who:\"enemy\"},"
                "見 sgz.py/engine.js 的 broadcast_holders/active_fired_for(\"enemy\")分支; 持有者"
                "監聽「敵軍任一人成功發動主動/突擊戰法」事件, 見神機妙算/舌戰群儒批38遷移; 事件"
                "只在敵方該次發動fire===true成功後才廣播, 「嘗試發動」與「成功發動」的粒度落差"
                "仍存在, 已在遷移note誠實記錄, 不算stale)",
    "敵軍嘗試發動": "activeFired+who:\"enemy\"(同上)",
    "僅主動戰法傷害": "activeOnly(批31新增, amp 效果欄位, 對稱於既有 normalOnly, 見 sgz.py/"
                "engine.js 的 is_active/isActive 參數穿透 hit()→damage()→amp()/addbonus())",
    "突擊戰法造成的傷害": "chargeOnly(批40 B新增, amp 效果欄位, 對稱於既有 activeOnly, 見 sgz.py/"
                "engine.js 的 is_charge/isCharge 參數穿透 hit()→damage()→amp()/addbonus(); "
                "批31 A 原本把「突擊」傷害誤標記 is_active=True(見 fight() 主迴圈突擊擲骰呼叫點),"
                "與「主動戰法」(士爭先赴)混為一談, 批40 B 已修正呼叫點改傳 is_charge, 兩者現為"
                "互斥分類, 見一鼓作氣「突擊戰法造成傷害提升12%」/藏刀「突擊戰法造成傷害降低5%」)",
    "突擊戰法造成傷害": "chargeOnly(同上)",
    "目標為敵軍主將": "ifSameTargetIsLeader(批31新增, extraHits 段條件過濾欄位, 見 sgz.py"
                "fire_extra_hits()/engine.js fireExtraHits() 對 dests 的事後過濾: 只保留"
                "dests 中恰好是 foes[0] 的目標, 取代舊有 1/3 機率 EV 折算近似)",
    "回復傷害量": "ofDamage(批33新增, heal 效果欄位 e.ofDamage, 傷害比例治療(非屬性公式): 治療量="
                "ofDamage×本次觸發事件的實際傷害量, dmg 由 on_hit/dealt_damage 反應式呼叫端傳入"
                "apply_effects(), 見 sgz.py/engine.js 的 hit() 補傳 dmg 參數 + heal 分支判斷式;"
                "取代舊近似(coef×SCALE(scale屬性)屬性公式)套用在「回復傷害量X%」這類明確描述"
                "傷害金額比例的措辭上, 見草船借箭)",
    "恢復傷害量": "ofDamage(同上)",
    "傷害量的": "ofDamage(同上; 「傷害量的X%兵力」句型, 如錦帆軍)",
    # 批35: 曲線族原語泛化 —— scaleDiv(效果級可選欄位, 覆蓋 SCALE 縮放除數, 預設350) +
    # capVal(效果級可選欄位, 縮放後值上限 clamp)。錨點: docs/data/calibration_anchors.json →
    # status_scale_375_20260704(user 機鑑先識警戒六點實測), 見 engine.js/sgz.py 的
    # SCALE_G/scale_of(scale_div參數)/cap_val_of。
    "曲線族": "scaleDiv/capVal(批35新增, 效果級可選欄位, scaleDiv覆蓋SCALE縮放除數(預設350,"
                "狀態效果類走375, 見calibration_anchors status_scale_375_20260704), capVal為縮放後"
                "值上限clamp, 見 engine.js/sgz.py 的 SCALE_G/scale_of/cap_val_of; 批46 A: rateup/"
                "chargeup 系另有獨立曲線(rateScaleOf/rate_scale_of, 預設除數384.6, 十二奇策"
                "scaleDiv:335, 見calibration_anchors shierqice_20260707), 與此處SCALE_G系(350/375)"
                "是兩條互不相干的曲線族, 完整清單見engine_limitations.md「曲線圖鑑」節)",
    "375": "scaleDiv(同上; 「除數375」「375曲線」等措辭指此欄位)",
    "335": "rateup的e.scaleDiv(批46 A新增, 十二奇策專屬曲線, 見calibration_anchors "
                "shierqice_20260707; 與上方SCALE_G系350/375是不同曲線函式, 不可混用)",
    "值上限": "capVal(批35新增, 效果級可選欄位, 縮放後clamp, 見 cap_val_of/capValOf; "
                "「狀態效果上限=基礎值×2」慣例不自動套用, 逐效果顯式標)",
    "準備階段鎖定": "lockedScaleOf/locked_scale_of(批35新增, 見 engine.js/sgz.py 對 block 效果"
                "scale 縮放值的準備階段鎖定快取, caster.scaleLock/scale_lock, 效果物件本身當鍵;"
                "「開戰後智力變動會重新計算」這類措辭若指 block 是 stale 的, 落地後應改寫)。"
                "批113補充: lockedScaleOf/locked_scale_of的快取語意是「首次實際觸發時鎖定」"
                "(對block等prep階段必定至少掃描過一次的效果已足夠等同「準備階段」), 但"
                "on:\"healed\"等隨機時點才首次觸發的反應式效果並不保證首次觸發==開戰準備"
                "階段——效果級旗標e.scaleAtPrep(truthy)+lockedRateScaleOf/locked_rate_scale_of"
                "(對稱本函式但鎖rateScaleOf/rate_scale_of「機率縮放」結果, 獨立快取"
                "caster.rateScaleLock/rate_scale_lock)+warmPrepScaleLocks/warm_prep_scale_locks"
                "(在fight()主迴圈開戰準備階段結束、回合迴圈開始前主動預熱鎖定, 而非被動等待"
                "首次觸發)三者組合, 使「加多少/多容易觸發在準備階段就定好」對這類隨機時點反應式"
                "效果也精確成立(權僭九鼎「疊層增量+發動機率皆不受戰鬥中buff影響」user裁決"
                "2026-07-24首次落地)。「反應式效果的準備階段鎖定只能等到首次觸發才鎖定,"
                "可能鎖到戰鬥中段已被buff過的值」這類措辭若指帶e.scaleAtPrep的效果是stale的,"
                "落地後應改寫。",
    # 批42: eventTarget(who值)/stackKey+perStack+maxStacks(per-target疊層)/onMaxStacks+
    # globalMax+globalEffects(雙閾值觸發) —— 傲睨王侯「敵軍目標受普攻時觸發1個破綻, 該目標
    # 降3%可疊…單目標破綻全觸發→…全場破綻觸發後→…」首次落地新增的一族原語, 見
    # engine.js/sgz.py k=="stat"&&e.stackKey 分支 + who=="eventTarget" 分派 +
    # engine_limitations.md 第40節。刻意不收錄過於通用的別名(如「疊加5次」「破綻」這類
    # 純自然語言措辭, 大量既有戰法的_note/_todo會用相近字眼描述「仍未解決」的其他獨立缺口
    # ——如虎侯要的是add固定點數疊層, 本批只解決了mult百分比疊層, 兩者不同機制, 若收錄
    # 「疊加5次」當別名, 虎侯正確描述剩餘缺口的措辭反而會被R20誤判成stale——只收錄不含糊
    # 指向本批新增能力本身的精確措辭。
    "事件單位本身": "who:\"eventTarget\"(批42新增, 效果級who值, 精確鎖定跨單位事件廣播"
                "(when.who:\"ally\"/\"enemy\")的事件單位本身, 而非泛用敵軍全體/隨機N人, 見"
                "engine.js/sgz.py opt.evtTarget/evt_target 參數)",
    # 批42: 用比「疊加5次」/「破綻」精確得多的完整片語當別名, 只命中「聲稱stat完全不能疊層」
    # 這種已被推翻的blanket claim, 不會誤傷「stackKey機制現階段只支援mult不支援add」這類
    # 正確描述剩餘缺口(add類疊層仍未落地)的措辭(見虎侯_note改寫)。
    "stat原語完全無疊層計數能力": "stackKey/perStack/maxStacks(批42新增, k==\"stat\"效果欄位,"
                "支援mult百分比per-target疊層, 見傲睨王侯; onMaxStacks(該目標本地池耗盡時"
                "額外套用的效果陣列)/globalMax+globalEffects(持有者跨目標累計觸發次數達門檻"
                "時套用的效果陣列)為同批新增的雙閾值觸發原語, 見engine.js/sgz.py k==\"stat\""
                "&&e.stackKey分支。若戰法描述的是add固定點數疊層(如虎侯「+15點可疊加5次」),"
                "此原語仍不支援, 非stale, 見engine_limitations.md第40節)",
    # 批43: add型stackKey(平點疊層)/on:"healed"(受到治療反應式事件)/ifStackMaxed(疊滿條件閘門)
    # —— 全庫兄弟遷移掃描(虎侯/權僭九鼎/長驅直入)首次落地新增的三個原語, 見
    # engine.js/sgz.py k=="stat"&&e.stackKey分支的e.add路由 + healedFor/healed_for +
    # applyEffects對e.ifLeader之後新增的e.ifStackMaxed判斷式 + engine_limitations.md第43節。
    "stackKey機制現階段只支援mult不支援add": "add型stackKey(批43新增, k==\"stat\"效果欄位"
                "e.add:true+e.stackKey/perStack/maxStacks, 支援平點(add)per-target疊層, 對稱"
                "批42既有的mult型, 見engine.js/sgz.py k==\"stat\"&&e.stackKey分支的e.add路由,"
                "虎侯已用此原語遷移「+15點統率可疊加5次」)。若戰法描述的疊層形態仍是本原語"
                "涵蓋範圍外的其他機制(如飛熊軍「累計治療量」連續數值計數器, 非離散觸發次數),"
                "此原語不適用, 非stale)",
    "add類疊層原語仍未落地": "add型stackKey(同上, 批43新增)",
    "受治療時觸發": "on:\"healed\"(批43新增, when.on==\"healed\", 見engine.js/sgz.py的"
                "onHealTacs/onHealEffectTacs + healedFor()/healed_for() 掛在 applyEffects() 的"
                "k==\"heal\"分支結算完成(hurt.troop已回補)之後, 對受治療者(hurt)/其隊友/其敵隊"
                "廣播; 支援who:\"self\"(含省略, 兩者視為同義)/\"ally\"/\"otherAlly\"/\"enemy\","
                "見權僭九鼎「自身受到治療時+5統率智力, 可疊加」遷移。只支援效果級"
                "(onHealEffectTacs), 不支援戰法級(比照批31 activeFired precedent); 「造成治療"
                "效果時」(caster-framed, 如義心昭烈「自身造成治療效果時」)是相反方向的事件"
                "(以施法者為主詞, 對稱dealtDamage), 本批healed事件是receiver-framed(以受治療者"
                "為主詞, 對稱onHit), 兩者不同方向, 若戰法描述的是caster-framed語意, 此原語不"
                "適用, 非stale, 見engine_limitations.md第43節)",
    "無此事件": "on:\"healed\"(同上; 「治療觸發, 引擎無對應when.on類型」這類措辭若指"
                "receiver-framed「受到治療時」, 落地後應改寫)",
    "疊加N次後才觸發": "ifStackMaxed(批43新增, 效果級旗標, 讀取caster.stack.n>=caster.stack.max"
                "既有狀態的條件閘門, 搭配既有everyRound逐回合重新判定, 精確表達「疊加N次後"
                "才生效」的延後窗口, 見engine.js/sgz.py applyEffects對e.ifLeader之後新增的判斷式,"
                "長驅直入「疊加5次後...降低16%」已用此組合遷移。「戰法級when會連帶鎖stack段」"
                "的舊困境已由效果級ifStackMaxed(非戰法級when)解套, 見engine_limitations.md第43節)",
    "群體目標各自獨立選標": "sameTargets(批45新增, 效果級旗標, 見engine.js/sgz.py applyEffects"
                "對e.sameTargets的判斷式, 沿用同一次apply_effects呼叫內先前已命中的群體目標"
                "(main_hit_tgts, 來自主coef段的pick_targets結果, 或母戰法無coef時由本戰法內"
                "首個命中群體的sibling效果就地提供), 取代「coef段與效果段各自獨立pick_targets,"
                "3人隊僅1/3機率同組」的舊近似, 見engine_limitations.md第45節)",
    "各自獨立pick_targets": "sameTargets(同上)",
    # 批A(11筆高嚴重重建): 8個新原語, 見engine_limitations.md第46節。
    "目標對其友軍單體": "extraHits.who:\"mainTargetAlly\"(批A新增, 對稱既有sameTarget/enemyLeader,"
                "方向反轉——攻擊者不是持有者u自己, 而是main段命中的目標tgt本身被強制對其own"
                "隊友出手, 見engine.js/sgz.py fireExtraHits()/fire_extra_hits()的"
                "mainTargetAllyAtk/main_target_ally_atk分支, 偽書相間首次落地)",
    "強制攻擊己方": "extraHits.who:\"mainTargetAlly\"(同上)",
    "類型取決於": "eh.kindByStat:\"maxForceIntel\"(批A新增, 動態比較atk本身force/intel"
                "兩項屬性取較高者決定傷害類型, 對比批34胡笳餘音「取較高者」措辭遇到同類需求時"
                "只能靜態近似取intel的舊慣例, 這裡是真正runtime動態比較, 見fireExtraHits()/"
                "fire_extra_hits()尾端的ehKind/eh_kind計算式, 偽書相間首次落地)",
    "武力、智力較高的一項": "eh.kindByStat:\"maxForceIntel\"(同上)",
    "否則施加": "e.ifTargetHasNot(批A新增, ifTargetHas的反向, 只對「尚未有該狀態」的目標生效,"
                "見engine.js/sgz.py applyEffects()/apply_effects()對e.ifTargetHasNot的過濾判斷,"
                "偽書相間「否則施加混亂」首次落地)",
    "主將發動主動": "when.casterIsLeader(批A新增, activeFired反應式的效果級/戰法級旗標, 限定觸發"
                "事件的發動者u本身須為其隊伍主將allies[0], 而非要求持有者holder是主將——與"
                "who:\"ally\"廣播疊加使用(who負責「誰能聽到」, casterIsLeader負責「發動者是不是"
                "主將」), 見engine.js/sgz.py activeFiredFor()/active_fired_for()的"
                "casterIsLeaderOk/caster_is_leader_ok判斷式, 十勝十敗首次落地; 密計誅逆同批"
                "復用於dealtDamage事件)",
    "我軍主將發動": "when.casterIsLeader(同上)",
    "造成大於300的傷害": "when.dmgAbove(批A新增, dealtDamage/damaged反應式的傷害量閾值閘門,"
                "戰法級/效果級皆支援, 見engine.js/sgz.py dealtDamageFor()/dealt_damage_for()與"
                "onHitFor()/on_hit_for()新增的dmgAboveOk/dmg_above_ok判斷式, 密計誅逆(dealtDamage"
                "方向)/承天靖世(damaged方向, 延伸到on:\"damaged\")首次落地)",
    "收到高於最大兵力": "when.dmgAbove(同上, damaged方向)",
    "傷害量閾值閘門": "when.dmgAbove(批A新增, 同上; 「無傷害量條件欄位」這類措辭若指此需求,"
                "落地後應改寫並補上when.dmgAbove)",
    "最終傷害降低15%": "k:\"amp\"+e.stackKey(批A新增, amp效果的per-target疊層變體, 對稱既有"
                "k:\"stat\"+stackKey, 見engine.js/sgz.py k===\"amp\"分支的ampLayers/amp_layers"
                "計數器, 密計誅逆「敵軍單體造成的最終傷害降低15%...最多疊加3次」首次落地;"
                "若戰法描述的疊層形態是k:\"stat\"(屬性)而非k:\"amp\"(傷害加成), 仍應用既有"
                "stackKey機制, 非本條新增範圍)",
    "動態遞減機率的多次觸發消耗品層數": "k:\"chargeAdd\"+k:\"chargeConsume\"(批A新增, 「可消耗"
                "資源池」機制, 對稱既有k:\"stack\"但語意為「剩餘可消耗次數」而非「傷害增益倍率」,"
                "見engine.js/sgz.py Unit.charge/self.charge欄位+applyEffects/apply_effects的"
                "chargeAdd/chargeConsume分支, 死戰不退「蓄威層+消耗連鎖」首次落地; chargeAdd負責"
                "受擊觸發疊層(掛on:\"damaged\"), chargeConsume負責普攻後鏈式消耗造成傷害"
                "(掛on:\"dealtDamage\"+normalOnly, e.decayPer每次觸發後機率遞減量+e.maxChain單次"
                "普攻事件最多觸發次數上限, 見chargeConsumedThisAtk/charge_consumed_this_atk"
                "——批162改為每次進入即歸零, 對應「每次普攻」而非「每回合」)",
    "受傷觸發概率疊層": "k:\"chargeAdd\"(同上)",
    "消耗時遞減觸發率": "k:\"chargeConsume\"(同上)",
    "效果級起始回合無法單獨表達": "e.when.hpBelow/hpAbove(批A新增, 效果級, 對稱既有戰法級"
                "t.when.hpBelow/hpAbove, 見engine.js/sgz.py everyRound分支新增的hpOk/hp_ok判斷式,"
                "奇兵間道「第5回合起若兵力低於50%...否則...」首次落地——過去戰法級t.when會連帶"
                "鎖住同戰法內其餘不需要hp條件的effects段, 現在同一戰法內部分effects段可各自"
                "獨立掛hp條件, 不強制共用同一個when)",
    "戰法級when會連帶鎖住前4回合": "e.when.hpBelow/hpAbove(同上)",
    # 批H: 會心(兵刃暴擊)/奇謀(謀略暴擊)真擲骰系統 —— k:"critUp"(機率, val加法累積,
    # dmgType路由"phys"=會心/"intel"=奇謀)+k:"critDmgUp"(觸發後傷害幅度加成, 疊在基礎
    # +100%之上), 見engine.js/sgz.py damage()對稱段落(擲骰rnd()<critRate命中則
    # base*=1+critBonus, TRACE「觸發會心,兵刃傷害提升100.00%」比照官方戰報原文)。取代
    # 全庫14筆(10戰法+4裝備)「crit-ev」機率×幅度EV折算常駐amp近似, 見
    # no_approx_inventory.json crit_system_primitive族/engine_limitations.md本節。
    "會心": "critUp/critDmgUp(批H新增, k:\"critUp\"=兵刃暴擊機率/k:\"critDmgUp\"=觸發後傷害"
                "幅度加成, 見damage()對稱段落; 「引擎無獨立會心判定事件/crit系統/crit_system_"
                "primitive原語族未落地」這類措辭是本原語落地前的舊近似說明, 落地後應改寫並"
                "補上critUp(dmgType:\"phys\"))",
    "奇謀": "critUp/critDmgUp(同上; dmgType:\"intel\"=奇謀/謀略暴擊)",
    "會心機率": "critUp(同上, dmgType:\"phys\")",
    "奇謀機率": "critUp(同上, dmgType:\"intel\")",
    "會心傷害": "critDmgUp(同上, dmgType:\"phys\", 幅度修飾語疊在critUp觸發後的基礎+100%之上)",
    "奇謀傷害": "critDmgUp(同上, dmgType:\"intel\")",
    "crit_system_primitive": "critUp/critDmgUp(批H落地, 見上方「會心」條目; no_approx_"
                "inventory.json該族14筆已逐筆遷移, 若仍見「待C類crit_system_primitive原語族"
                "落地」字樣屬批H之前的舊揭露, 應改寫)",
    "犧牲會心的二元觸發性質": "critUp(批H新增, 見上方「會心」條目——真機率擲骰已保留二元"
                "觸發性質與方差, 不再犧牲, 此措辭是crit-ev EV折算年代的舊近似說明)",
    # 批J: 禁近似令-transfer轉移族 —— stealStat(偷屬性)/transferMitig(buff轉移)/
    # transferDebuff(debuff轉移)三原語 + redirect新增guard:"random_sub"(隨機非主將副將代承)
    # /guardFor:"leader"(單次全額代承, 見上方「為主將承受」條目更新)。三者共同的核心約束:
    # 轉移量/轉移種類必須等於來源實際擁有的量/種類, 來源沒有就轉移0, 不無中生有。見
    # engine.js/sgz.py k==="stealStat"/"transferMitig"/"transferDebuff"分支 +
    # collectDebuffTokens/collect_debuff_tokens + engine_limitations.md本批新節。
    "偷取統率": "stealStat(批J新增, 禁近似令-transfer轉移族)——偷屬性原語, 從每個victim實際"
                "扣除min(e.amount×scale, victim現有可扣量), 不得扣至負值, e.recipientSel"
                "(targetSel準則字串)挑選受益者, 受益者只獲得所有victim實際被扣除量之加總(而非"
                "固定套用戰法表面數字), 見engine.js/sgz.py k===\"stealStat\"分支, 雁行陣「使我軍"
                "統率最低單體偷取敵軍全體10點統率」首次落地。「偷取統率/偷屬性完全無對應原語,"
                "用stat組合對稱近似」這類措辭是stealStat落地前的舊近似說明, 落地後應改寫並補上"
                "k:\"stealStat\"。",
    "偷屬性": "stealStat(同上)",
    "轉移傷害降低": "transferMitig(批J新增, 禁近似令-transfer轉移族)——把e.from側當下實際"
                "持有的正向mitig(傷害降低)buff實例整個搬到e.to側隨機一人身上, 若來源側當下無人"
                "持有這類buff則不觸發(轉移0, 不無中生有), 見engine.js/sgz.py"
                "k===\"transferMitig\"分支, 雁行陣首次落地。「需要buff實例內省+移除+複製到另一"
                "單位的原語, 現有dispel/redirect皆非此語意」這類措辭是transferMitig落地前的舊"
                "近似說明, 落地後應改寫。",
    "轉移負面狀態": "transferDebuff(批J新增, 禁近似令-transfer轉移族)——把e.from側群體當下"
                "實際持有的負面狀態隨機挑n~nMax種不同種類整個搬到e.to側隨機單位身上, 若來源側"
                "當下沒有負面狀態則轉移0種、只有部分種類現存也不硬湊到nMax要求, 見"
                "engine.js/sgz.py k===\"transferDebuff\"分支+collectDebuffTokens/"
                "collect_debuff_tokens, 雁行陣首次落地。「需要buff/debuff實例內省...現有dispel/"
                "redirect/雙方各自套用對稱效果近似皆非此語意」這類措辭是transferDebuff落地前的"
                "舊近似說明, 落地後應改寫。",
    "隨機副將分擔": "redirect guard:\"random_sub\"(批J新增, 禁近似令-transfer轉移族)——代承者"
                "=隨機一位當下存活的非主將副將(若無存活副將則guard退回caster本身, 天然等同"
                "「找不到可轉嫁對象就不轉嫁」, 不無中生有另尋轉嫁對象), 見engine.js/sgz.py"
                "redirect分支對e.guard===\"random_sub\"的判斷, 夢中弒臣「使隨機副將為自己分擔"
                "傷害」首次落地。「redirect原語的guardian/guarded方向與本戰法相反, 無法表達"
                "主將的傷害轉嫁給隨機1名副將」這類措辭是guard:\"random_sub\"落地前的舊近似說明,"
                "落地後應改寫並補上guard:\"random_sub\"。",
    "轉移敵方治療": "stealFromHealed(批112新增, 禁近似令-transfer轉移族, heal效果專屬欄位)——"
                "與e.ofDamage+when.on:\"healed\"組合使用, holder經healedFor()/healed_for()實際"
                "獲得的這筆治療量(已clamp的actual), 同步從tgt(這次被治療的敵軍本人)troop等量"
                "扣回、wounded等量回補(直接記帳, 非damage()結算, 不算殺敵), 真正的zero-sum轉移"
                "(敵方淨得=原量-我方拿走量), 見engine.js/sgz.py k==\"heal\"分支新增判斷式, 權僭"
                "九鼎首次落地。「敵軍受到治療時...將其中X%轉移到自身, 但敵方治療量本身無法被"
                "扣減, 只能鏡像複製一份給我方」這類措辭是stealFromHealed落地前的舊近似說明"
                "(批J僅落地「自身獲得X%」半句), 落地後應改寫並補上e.stealFromHealed:true。",
    "轉移治療量": "stealFromHealed(同上)",
    "e.ofHeal": "e.ofDamage(既有原語, 批33新增/批A擴充)——ofDamage欄位語意其實已是「本次觸發"
                "事件的量」的通用比例治療, on:\"healed\"反應式(批43新增)呼叫端傳的是opt.healAmt/"
                "heal_amt(本次觸發事件的實際治療量), 批A(11筆高嚴重重建)已補上讀取此分支的程式碼"
                "(`ofEventAmt = opt.dmg != null ? opt.dmg : opt.healAmt`), 故治療量比例轉移不需要"
                "另外新增e.ofHeal欄位, 直接用既有e.ofDamage+on:healed組合即可精確表達(權僭九鼎/"
                "移花接木批J首次以此組合遷移heal-siphon類戰法)。「引擎現無e.ofDamage的heal版本,"
                "需要e.ofHeal讀opt.healAmt」這類措辭是批A能力落地前的舊近似說明, 落地後應改寫。",
    # 批K(禁近似令-收官): pre_damage_intercept族 —— k:"preDmgHook"(hookKind分流probVoid/
    # probMitig/stepMitig/deferSettle), 消費於damage()內(src/dst兩方向皆讀), 見engine.js/
    # sgz.py damage()對稱段落。取代「hit()只有事後廣播, 無法在troop-=dmg之前修改本次dmg」的
    # 舊架構限制說明。
    "傷害結算前攔截": "k:\"preDmgHook\"(批K新增, pre_damage_intercept族)——hookKind:"
                "\"probVoid\"(攻擊方自己掛, 每次造成傷害時機率使本次傷害乘(1-val), 挫銳)/"
                "\"probMitig\"(防禦方自己掛, 每次受到傷害時機率額外折減)/\"stepMitig\"(防禦方"
                "自己掛, 每次受擊按目前hits數遞減折減比例, 捨身救主/蕙質蘭心)/\"deferSettle\""
                "(防禦方自己掛, 每次受到傷害時pct比例移出, 以reducePct打折後分delayRounds"
                "回合攤還, 象兵)/\"doubleTrigger\"(防禦方自己掛, 批156接線: afterSteps門檻"
                "〔配對同陣列裡本戰法自己的stepMitig hits〕通過後, rate×rateScaleOf(scale)"
                "機率將本次傷害事件重播一次, 消費於hit()尾端而非damage()內, 捨身救主),"
                "皆消費於damage()/hit()內(見engine.js/sgz.py對應段落), 見Unit.preDmgHooks/"
                "self.pre_dmg_hooks + deferredDmg/deferred_dmg。「無法在傷害結算前修改本次"
                "dmg數值, 只有事後廣播」這類措辭是preDmgHook落地前的舊架構限制說明, 落地後"
                "應改寫。",
    "無視防禦": "e.pierce:true(批K新增, dot效果級, engine_wiring_gaps_misc族)——強制該dot段"
                "damage()呼叫時forcePierce=true, 完全無視目標mitig(獅子奮迅), 見damage()"
                "forcePierce第9參數。",
    "看破": "k:\"ignoreMitig\"(批157新增, 批158機率制重修)——與k:\"pierce\"(破陣, 無視屬性減傷)"
            "是對偶原語: 看破無視「所有受到傷害降低%類效果, 不限來源」(戰法/兵書/裝備/緣分/"
            "兵種營, 只要落在同一個mitig bucket裡)。批158前(批157版本)曾是「減法扣點」(從dst "
            "mitig總額直接扣除看破值, 下限0)——user 2026-08-04裁決駁回, 原文33%是「每回合是否"
            "獲得看破狀態」的發動機率(rate+rateScale:\"speed\", 受速度影響縮放), 非無視幅度; "
            "現行改為二元歸零(看破狀態存在則本回合mit直接歸零, 不存在則mit原樣, 兩態間無中間"
            "值), val已改為binary旗標(恆1)。見damage() ignoreMitig消費端與R43(看破↔破陣不得"
            "互借原語)。",
    "攔截傷害": "preDmgHook(同上, hookKind:\"probVoid\")",
    # 批K: force_attack_reverse族 —— k:"taunt"+e.tauntTarget("leader"/"select")
    "反向taunt": "e.tauntTarget(批K新增, force_attack_reverse族)——\"leader\"=強制目標改為"
                "我方主將(武鋒陣)/\"select\"=依targetSel從敵軍挑一個「被攻擊」的目標(定謀貴決),"
                "見engine.js/sgz.py k===\"taunt\"分支。「taunt只有敵方被迫攻擊我方施放者一個"
                "方向, 無法指定其他目標」這類措辭是tauntTarget落地前的舊近似說明, 落地後應"
                "改寫。",
    "嘲諷反向": "e.tauntTarget(同上)",
    # 批K: splash_aoe_primitive族 —— k:"splash", 消費於doNormalAttack/do_normal_attack
    "濺射": "k:\"splash\"(批K新增, splash_aoe_primitive族)——普攻命中tgt後, 同時對tgt「同"
                "部隊其他武將」(fo中除tgt外存活成員)造成splashRatio倍率兵刃傷害, 見"
                "doNormalAttack()/do_normal_attack()消費端(瞋目橫矛/象兵/橫掃)。「引擎無濺射"
                "原語, 以extra額外傷害輸出近似」這類措辭是splash落地前的舊近似說明, 落地後"
                "應改寫。",
    "群攻濺射": "k:\"splash\"(同上)",
    # 批K: leader_dual_base_coef族 —— t.coefLeader/t.coefWhenLeader, 消費於fight()主迴圈
    "主將非主將兩個基礎係數": "t.coefLeader/t.coefWhenLeader(批K新增, leader_dual_base_coef"
                "族)——coefLeader: 主將時無條件切換頂層coef(神機妙算); coefWhenLeader: 僅"
                "當fire恰好透過whenLeader額外視窗通過時才切換(燕人咆哮第6回合), 見fight()"
                "主迴圈coefEff/coef_eff計算段。「頂層coef是戰法級單一值, 無法表達主將/非"
                "主將兩個不同基礎值分支」這類措辭是此二欄位落地前的舊近似說明, 落地後應改寫。",
    # 批K: faction_count_scale族 —— countAllyFaction()+e.rateFactionBonus
    "陣營計數": "countAllyFaction()/count_ally_faction()+e.rateFactionBonus(批K新增, "
                "faction_count_scale族)——數出隊伍中特定陣營人數, per×max(0,count-1)加成"
                "觸發率(南蠻渠魁/象兵), 見applyEffects/apply_effects的eRate計算段。「teamGate"
                "只回傳布林值, 無法數出隊伍中特定陣營人數」這類措辭是此組合落地前的舊近似"
                "說明, 落地後應改寫。",
    # 批K: rate_self_dynamic族 —— countActiveBuffTypes()+e.rateBonusPerBuffType/e.addPerBuffType
    "依自身持有增益狀態數動態調整": "countActiveBuffTypes()/count_active_buff_types()+"
                "e.rateBonusPerBuffType(觸發率)/e.addPerBuffType(stat平加)(批K新增, "
                "rate_self_dynamic族)——數出自身當下持有連擊/洞察/先攻/必中/破陣/規避狀態"
                "種類數, per×count動態加成(臥薪嘗膽/弓腰姬)。「e.rate是靜態擲骰值, 無法依"
                "當下持有幾種增益狀態動態相加」這類措辭是此組合落地前的舊近似說明, 落地後"
                "應改寫。",
    # 批K: dynamic_coef_from_counter族 —— e.stackId/ampLayersById + settle e.perStackFrom/e.singleTarget
    "settle讀取指定疊層計數器": "e.stackId(amp+stackKey效果, 寫入u.ampLayersById字串鍵索引)"
                "+k:\"settle\"的e.perStackFrom(讀取指定stackId的當下疊層數代入coef公式)+"
                "e.singleTarget(結算只打單一目標而非整隊)(批K新增, dynamic_coef_from_counter"
                "族), 見settle registration/discharge兩端(密計誅逆第6回合斬殺傷害率隨"
                "疊層數增幅)。「settle的base/per是靜態值, 無法讀取另一個效果物件的疊層數"
                "並代入coef公式」這類措辭是此組合落地前的舊近似說明, 落地後應改寫。",
    # 批K: counter_target_binding族 —— counterGuards.debuffAttacker/selfStack
    "guardFor反擊精確綁定同一人": "counterGuards條目的debuffAttacker(對攻擊者施加debuff)/"
                "selfStack(反擊執行者自身疊層增益)兩欄位(批K新增, counter_target_binding族),"
                "消費於hit()內counterGuards迴圈(古之惡來/虎衛軍), 見hit()/"
                "counter_guards消費端。「guardFor觸發的反擊與本戰法其他效果段的目標選標各自"
                "獨立, 無法讓兩者鎖定同一人」這類措辭是此組合落地前的舊近似說明, 落地後應"
                "改寫。",
    # 批K: once_consumable族 —— k:"armConsume"/k:"strike"+e.ifArmed, 通用e.once
    "消耗態狀態機": "k:\"armConsume\"(武裝一次性資格)+k:\"strike\"+e.ifArmed(消費, 消費後"
                "歸null)(批K新增, once_consumable族), 見applyEffects/apply_effects的"
                "armConsume/strike分支+Unit.armedConsume/self.armed_consume(十二奇策"
                "「下次發動主動戰法後」延遲單次消耗傷害)。「無「執行N次某動作後失效」的通用"
                "計數器」這類措辭(高櫓連營的ammo/ammoReloadLeader批52g已解決, 十二奇策的"
                "跨單位延遲消耗由本批armConsume/strike解決)是這兩組原語落地前的舊近似說明,"
                "落地後應改寫。",
    "一次性消耗資格": "k:\"armConsume\"/k:\"strike\"+e.ifArmed(同上)",
    "反應式一次性消耗": "e.once(批K新增通用版, 對稱既有everyRound內部的e.once, 現擴充成"
                "applyEffects/apply_effects開頭的通用閘門, 任何呼叫路徑皆生效)——效果級「整場"
                "戰鬥內只消耗一次」的持久化去重(誓守無降/淵然難測), 用caster.whenFired/"
                "self.when_fired(不隨回合重置)去重, 見applyEffects/apply_effects的e.once"
                "閘門與各反應式迴圈(onHitFor/on_hit_for等)的e.once檢查。「hitFlags只提供"
                "同回合節流, 無法表達整場戰鬥內只消耗一次」這類措辭是e.once通用化落地前的"
                "舊近似說明, 落地後應改寫。",
    # 批K: 其他小型原語(target_rank_branch/scale_compare延伸/hit_count_stage_trigger/兵種/血量條件)
    "目標恰好符合排名準則": "e.ifTargetIsRank/e.ifTargetIsRankNot(批K新增, target_rank_branch"
                "族)——比對已選定的效果目標是否恰為pickByCriterion(enemies,\"maxForce\"/"
                "\"maxIntel\")選出的排名冠軍, 見applyEffects/apply_effects的dests filter"
                "(閉月依目標恰為武力/智力最高分三支)。「targetSel只支援依準則主動挑目標,"
                "沒有已選定目標是否恰好符合某排名準則的事後判斷」這類措辭是此組合落地前的"
                "舊近似說明, 落地後應改寫。",
    "同一單位自己兩屬性互比": "e.ifSelfStatCompare(批K新增, scale_compare族延伸)——比較"
                "「已選定的效果目標自己」兩項屬性大小(與ifStatCompare的跨單位比較方向不同),"
                "見applyEffects/apply_effects的dests filter(淵然難測若傷害來源武將武力"
                "高於智力則...否則...)。",
    "依隊伍兵種類型分支": "e.ifEnemyTroop(批K新增, engine_wiring_gaps_misc族)——兵種由隊伍"
                "決定, enemies[0].ttype即代表整支敵隊兵種, 只在敵隊兵種恰好符合指定值時"
                "效果才生效(左右開弓如果目標為騎兵), 見applyEffects/apply_effects的效果級"
                "閘門。",
    "疊加次數作為觸發條件": "e.ifCasterStackAtLeast(批K新增, hit_count_stage_trigger族)——"
                "對稱既有e.ifStackMaxed(僅認已疊滿特例), 這裡是通用門檻caster.stack.n是否"
                "達到指定層數(水淹七軍第三/四次施放觸發settle/extraHits), 見applyEffects/"
                "apply_effects效果級閘門。",
    "具名疊層是否達標作為觸發條件": "e.ifStackIdAtLeast({id,n})(批145新增, 重啟檢查戰役"
                "chunk1)——讀k==\"stat\"/\"amp\"/\"mitig\"+e.stackKey家族寫入的具名疊層計數器"
                "(caster.ampLayersById[id]/caster.amp_layers_by_id[id], 見e.stackId消費端),"
                "與ifCasterStackAtLeast讀的caster.stack(k==\"stack\"族)是不同儲存, 一身是膽"
                "「主將觸發滿7次後每回合可執行以下之一」首次落地, 見applyEffects/"
                "apply_effects效果級閘門。",
    "代打普攻命中目標是否為敵軍主將": "e.ifProxyTargetIsLeader(批145新增)——k==\"proxyNormal\""
                "處理端接住doNormalAttack()/do_normal_attack()回傳的命中目標, 若該目標為"
                "enemies[0](敵方主將)則廣播\"proxyNormal\"事件, 供同戰法內when.on:"
                "\"proxyNormal\"效果段以reactive呼叫方式讀取此旗標判斷是否放行, 垂心萬物"
                "「若目標為敵軍主將則額外造成一次兵刃傷害」首次落地, 見k==\"proxyNormal\""
                "分支。",
    "他方單位血量條件": "e.ifTargetHpAbove/e.ifTargetHpBelow(批K新增)——已選定的效果目標"
                "(受益者)自己兵力百分比條件(肉身鐵壁當友軍兵力高於70%時), 與既有when.hpAbove/"
                "hpBelow(只認caster自身)方向不同, 見applyEffects/apply_effects的dests"
                "filter。",
    "任一屬性隨機三選一": "e.statOptions(批K新增, k:\"stealStat\"擴充)——每次觸發隨機從陣列"
                "選一個屬性欄位偷取(至柔動剛偷取來源智/統/速任一屬性), 見k===\"stealStat\""
                "分支。",
    "偷取對象限定性別": "e.victimGender(批97新增, k:\"stealStat\"擴充)——受害者側池過濾"
                "(僅限指定性別'Male'/'Female'或中文男/女, 顧盼生姿「偷取敵軍一名男性武將」),"
                "若該性別當下不存在則victimPool為空、本次偷取不觸發, 對稱既有e.ifGender"
                "(施放者自身性別的binary開關)但這是victim側池過濾而非caster側整段開關, 見"
                "k===\"stealStat\"分支。",
    "偷取對象限定人數": "e.victimN(批97新增, k:\"stealStat\"擴充)——從victimPool隨機挑指定"
                "人數(顧盼生姿「敵軍一名」男性武將單體語意), 取代既有victimPool內全員都各自"
                "貢獻的全體語意(雁行陣「敵軍全體」), 見k===\"stealStat\"分支。",
    # 批176補登(批175遺漏, R20-drift selftest抓出): victimSel未被本表任何別名描述提及,
    # 雖KNOWN_EFFECT_FIELDS["stealStat"](見上方約行1399)已登記此欄位名本身, 但R20-drift
    # 掃描的是ENGINE_CAPABILITY_ALIASES的別名"描述文字"是否提及token字面, 兩張表各自獨立
    # 維護, 此次補上避免與批170遺漏scaleBase/valIfNativePrep同款疏漏。
    "偷取對象victim側鎖定準則": "e.victimSel(批175新增, k:\"stealStat\"擴充)——targetSel準則"
                "字串(如\"maxIntel\"/\"maxForce\"), 對稱既有recipientSel走pickByCriterion但"
                "作用於victim側(從victimPool中精確鎖定準則最高/低者單體), 取代victimPool"
                "無victimSel/victimN時「全體都各自貢獻」或victimN「隨機N名」語意——SP劉曄"
                "計定謀決「偷取敵軍智力最高武將/武力最高武將」首次落地, 見engine.js/sgz.py"
                "k===\"stealStat\"消費端新增區塊。",
    "subs池targetSel": "who===\"subs\"+e.targetSel組合(批K新增)——targetSel的pool限縮到"
                "副將二人(三勢陣損失兵力較多的副將/另一名副將只在兩名副將間比較), 見"
                "applyEffects/apply_effects的targetSel pool判斷。",
    "同一次觸發同一目標的追加傷害": "k:\"strike\"+e.sameTarget/e.ifTargetHas(批K新增)——沿用"
                "本次applyEffects呼叫傳入的tgt(通常=同戰法effects陣列內排在前面的disarm等"
                "狀態效果剛命中的同一人), 靠effects陣列內順序執行解決execution ordering問題"
                "(驍健神行如果目標已經被繳械則造成兵刃攻擊), 見k===\"strike\"分支。",
    "counter依本次傷害量比例輸出": "c.ofDamage/counter物件的ofDamage欄位(批K新增, 對稱heal"
                "既有e.ofDamage慣例)——依本次受到的實際傷害量(dmg, 已經過block/shield折算)"
                "比例反彈, 取代固定coef重新計算一次全新damage()的做法, 見hit()的counter"
                "消費段(荊棘裝備受到普通攻擊時反彈5%傷害)。",
    "兵書效果無activeFired接線": "Unit.activeFiredBs/self.active_fired_bs(批K新增)——兵書"
                "效果級e.when.on===\"activeFired\"對稱既有onHitBs(受擊方向)的接線, 於"
                "activeFiredFor()/active_fired_for()補上消費端(大謀不謀每次成功發動主動"
                "戰法時...), 見Unit建構式與activeFiredFor對稱段落。「兵書效果只走self.bs"
                "獨立管線, 無法被active_fired_tacs掃描, 沒有when.on:activeFired接線」這類"
                "措辭是此接線落地前的舊近似說明, 落地後應改寫。",
    "兵書stackKey疊層消費端": "critUp+e.stackKey(既有原語, 批H)本就支援per-target疊層, 只"
                "是兵書效果過去缺乏activeFired接線讓觸發時機無法對上(見上方「兵書效果無"
                "activeFired接線」條目), 兩者組合(activeFiredBs+critUp+stackKey)即可精確"
                "表達(大謀不謀), 非「stackKey消費端本身不支援」的問題。",
    # 批K7(收官續): 剩餘_approx族群新增原語 —— 全部消費於engine.js/sgz.py對稱段落。
    "動態coef讀取": "e.coefFromStack(批K7新增, dynamic_coef_from_counter族)——k:\"dot\"效果"
                "讀取caster身上另一個k:\"stat\"+e.stackKey+e.stackId效果的當下疊層數(經"
                "amp_layers_by_id字串鍵跨效果傳遞), coef=base+per×layers, 見engine.js/sgz.py"
                "dot分支對coefFromStack的判斷(絕地反擊第5回合根據疊層數AoE傷害)。「需要settle"
                "風格動態coef讀取」這類措辭是coefFromStack落地前的舊近似說明。",
    "受傷回饋隊友": "k:\"dmgShare\"(批K7新增, engine_wiring_gaps_misc族)——目標受傷後, 額外"
                "對其隊伍中隨機一位其他成員造成val×dmg的分攤傷害, 見hit()/sgz.py hit()內"
                "dst.dmgShare/dst.dmg_share判斷式(連環計鐵鎖連環)。「傷害轉移給第三方無對應"
                "原語」這類措辭是dmgShare落地前的舊近似說明。批151新增e.healToCaster(可選)——"
                "同一觸發時點另外對施放者本人補治療dmg×healPct, 見dst.dmgShare.healCaster/"
                "healPct(engine.js)與dst.dmg_share[\"healCaster\"/\"healPct\"](sgz.py)。",
    "狀態擇一觸發": "e.eitherK(批K7新增, 陣列)——效果套用時隨機從陣列擇一k值頂替e.k本身, 見"
                "engine.js/sgz.py applyEffects/apply_effects開頭對e.eitherK的判斷(溯江搖櫓"
                "計窮或震懾擇一)。「簡化為固定單一狀態,未表達擇一語意」這類措辭是eitherK落地"
                "前的舊近似說明。",
    "stat隨stack動態同步": "e.fromStack+perStackVal(批K7新增, dynamic_coef_from_counter族)"
                "——stat效果不自己疊層, 改註記同一持有者的k:\"stack\"計數器(this.stack/"
                "self.stack)額外驅動該stat屬性, 交給eff()/Unit.eff()即時讀取this.stack.n×"
                "perStackVal, 見engine.js eff()/sgz.py Unit.eff()對stack[\"statField\"]的"
                "消費(弓腰姬武力隨功能性增益數量動態成長)。「取單層滿級值靜態近似,與傷害段"
                "動態疊層不同步」這類措辭是fromStack落地前的舊近似說明。",
    "擊敗後授予": "e.onKill(批K7新增, engine_wiring_gaps_misc族)——k:\"pierce\"效果不立即"
                "套用, 改登記到Unit.onKillGrants/self.on_kill_grants, 待hit()偵測到本單位"
                "親手擊敗某目標(was_alive且troop<=0)時才真正授予, 見hit()對onKillGrants的"
                "消費段(虎痴破陣)。「約後半場生效,需val折算」這類措辭是onKill落地前的舊EV"
                "近似說明。",
    "即將受到普通攻擊": "k:\"preAttackHook\"(批K7新增, engine_wiring_gaps_misc族)——hookKind:"
                "\"redirectPre\"(即將受擊時依guard準則轉由隊友代承, 雲聚影從)/\"healAllyPre\""
                "(即將受擊時治療隨機隊友, 益其金鼓), 於do_normal_attack()/doNormalAttack()"
                "呼叫主hit()之前消費tgt.preAttackHooks/tgt.pre_attack_hooks, 每次真實擲骰"
                "(非prep一次性)。「engine無即將受擊事件掛鉤點, 只能prep一次性擲骰決定整場"
                "有無」這類措辭是preAttackHook落地前的舊EV近似說明。",
    "每回合恢復持續N回合": "k:\"regen\"(批K7新增, engine_wiring_gaps_misc族)——對稱dot的"
                "傷害版但方向是治療, 登記到目標Unit.regens/self.regens清單, 見tick()逐回合"
                "消費端(乘敵不虞休整狀態)。「heal效果不讀dur,只結算一次,折算成單次數值"
                "(2倍低估)」這類措辭是regen落地前的舊近似說明。",
    "extraHits自身傷害回血": "eh.lifesteal(批K7新增, engine_wiring_gaps_misc族)——對稱既有"
                "lifesteal但顆粒度縮小到只讀該extraHits段自身造成的傷害量, 見fire_extra_hits/"
                "fireExtraHits內對eh.lifesteal的消費(錦帆軍恢復傷害量30%兵力)。「30%傷害量"
                "回血未建模」這類措辭是eh.lifesteal落地前的舊缺口說明。",
    # 無雙CO批1: 3新原語(maxCommand/extendDur/recast)登記 ------------------------------
    "統率最高": "targetSel:\"maxCommand\"(無雙CO批1新增, TARGETSEL_KEY/TARGETSEL_MIN枚舉值,"
                "對稱既有minCommand方向相反)——過去targetSel只有minCommand(統率最低)一種"
                "方向, 見engine.js/sgz.py pickByCriterion()/pick_by_criterion()。武聖之子"
                "(CO關平)「降低敵軍統率最高的武將統率」首次落地。「targetSel現僅有minCommand,"
                "無maxCommand這個枚舉值」這類措辭是maxCommand落地前的舊近似說明, 落地後應"
                "改寫並補上 targetSel:\"maxCommand\"。",
    "延長持續回合": "extendDur(無雙CO批1新增, 效果級可選欄位{prob,min,max,scale,scaleDiv,"
                "leaderOverride})——效果套用時以機率prob(可受scale縮放)擲骰, 命中則對e.dur"
                "額外疊加randInt(min,max)回合, 見engine.js/sgz.py resolveDur()/resolve_dur(),"
                "現接線於disarm/stat套dur處。武聖之子(CO關平)「持續1回合, 並有90%機率增加"
                "1~3持續回合」首次落地。「現無按機率骰出額外回合的條件延長原語, 現行disarm/"
                "stat效果的dur僅支援固定值」這類措辭是extendDur落地前的舊近似說明, 落地後"
                "應改寫並補上 e.extendDur。",
    "機率延長": "extendDur(同上「延長持續回合」條目)",
    "再發動一次": "k:\"recast\"(無雙CO批1新增, 被動效果原語, {prob,scale,when})——自身成功"
                "發動主動戰法後, 依機率(可受scale縮放)在同回合內對同一個t0重新完整結算一次"
                "(不重新擲骰fire/不重複cd與stack計數/不重新廣播activeFired, 防無限遞迴: "
                "recast觸發出的這次重新執行不會再次觸發recast判定), 見engine.js/sgz.py"
                "fireTacticExec()/_fire_tactic_exec()呼叫端與其後的recast專屬掃描段(不經過"
                "apply_effects的一般k派發路徑)。玉肌花貌(CO甄姬)「奇數回合自身發動主動戰法"
                "時40%機率(受魅力)再發動一次」首次落地。「現無同回合內重新發動一次已發動的"
                "主動戰法(recast)原語, rateup只能提升下一次獨立判定的發動率, 無法保證這一次"
                "重新觸發」這類措辭是recast落地前的舊近似說明, 落地後應改寫並補上 k:\"recast\"。",
    "重新發動": "k:\"recast\"(同上「再發動一次」條目)",
    # 無雙CO批2: 新原語登記 -----------------------------------------------------------
    "自身武力最高於隊友": "e.ifSelfAllyRank/e.ifSelfAllyRankNot(無雙CO批2新增, 效果級/"
                "extraHits級條件閘門, spec:{stat,rank})——比較caster自身數值是否嚴格高於"
                "(或低於)每一位其他存活隊友, 對稱既有ifTargetIsRank/ifTargetIsRankNot但比較"
                "對象是caster自己vs allies池, 見engine.js/sgz.py selfAllyRankOk()/"
                "self_ally_rank_ok()。鬼神之女(CO呂玲綺)「若自身武力高於其他友軍」首次落地。"
                "「現有ifSelfStatCompare是同一單位自己兩項屬性互比, 非跨單位; ifTargetIsRank"
                "已知實作僅對enemies池呼叫、未確認可否套用於allies池表達自身是我方武力最高」"
                "這類措辭是ifSelfAllyRank落地前的舊近似說明, 落地後應改寫並補上 e.ifSelfAllyRank。",
    "自身屬性隊上最高最低": "e.ifSelfAllyRank(同上「自身武力最高於隊友」條目, rank可選max/min)",
    "兵種適性隊上最低": "e.ifSelfAllyRank(stat:\"apt\", rank:\"min\")(無雙CO批2, 同上條目"
                "stat支援\"apt\"特例——讀aptPct(g,ttype)/g.apt_pct(ttype), APT_PCT字母S/A/B/"
                "C/D轉數值1.20/1.00/0.85/0.70/0.55單調遞減)。純潔之花(CO小喬)「若自身兵種"
                "適性為我方最低」首次落地。「自身兵種適性是否為隊上最低的比較條件現無對應"
                "原語, 既有targetSel/ifSelfStatCompare比較的是戰鬥數值屬性, 非兵種適性等級"
                "這種另一維度的資料」這類措辭是此落地前的舊近似說明, 落地後應改寫。",
    "效果機率受屬性影響": "e.rateScale/e.rateScaleDiv(無雙CO批2新增, 效果級, 對稱既有頂層"
                "t.rateScale/t.scaleDiv但作用於effects[]單一效果自己的e.rate)——過去只有"
                "e.scale可縮放「值」, 沒有對應機制縮放「這個效果本身觸發與否的機率」, 見"
                "engine.js/sgz.py apply_effects()/applyEffects()的eRate計算段落, 亦接線於"
                "activeFiredFor/active_fired_for反應式派發。鬼神之女「每回合行動時有48%機率"
                "(受武力影響)」/純潔之花「小喬有60%機率(受武力影響)」首次落地。「現無按屬性"
                "縮放effects[]單一效果自身觸發機率的原語」這類措辭是此落地前的舊近似說明。"
                "批59: 補全healedFor/healed_for、onHitEffectTacs/onHitEq/onHitBs(受擊反應式"
                "三派發點)、onDealEffectTacs/onDealEq(造成傷害反應式兩派發點)共5條過去遺漏"
                "消費e.rateScale的通道, 並補上戰法級onHitTacs(t0.rateScale無rateScaleIfGender"
                "時)/onDealTacs(t.rateLeader/t.rateScale, 全新支援)兩處。另新增e.rateScaleBase"
                "(選填, 對稱rateScaleOf/rate_scale_of新增第4參數base, 預設100)——雁行陣本文"
                "精確公式「(統率+570)/570」需要基準點0而非100才能精確表達, 見rateScaleOf/"
                "rate_scale_of定義處docstring。",
    "我軍cost值最高觸發": "when.casterIsCostMax(無雙CO批2新增, activeFired反應式的效果級/"
                "戰法級/兵書級旗標, 搭配targetSel:\"maxCost\"新增TARGETSEL_KEY枚舉)——限定"
                "觸發事件的實際發動者u(而非持有此效果的holder)必須是其隊伍cost值最高者才"
                "放行, 對稱既有casterIsLeader但比對準則從「是否為隊伍主將」換成「是否為隊伍"
                "cost值最高」, 同值時位置靠前者勝出(pickByCriterion/pick_by_criterion既有"
                ">比較邏輯天然結果)。u.cost/self.cost欄位本批新增(源自generals資料cost欄,"
                "過去從未被戰鬥引擎讀取), 見casterIsCostMaxOk/caster_is_cost_max_ok。純潔"
                "之花(CO小喬)「我軍cost值最高的武將...發動主動戰法或突擊戰法時」首次落地。"
                "「隊伍cost值排序與某隊友發動主動/突擊戰法的複合觸發事件現無對應原語, 全新"
                "cost-trigger機制」這類措辭是此落地前的舊近似說明, 落地後應改寫並補上"
                "when.casterIsCostMax + targetSel:\"maxCost\"。",
    "不會被選定為普通攻擊目標": "k:\"untargetable\"(無雙CO批2新增, 效果原語)——u.untargetableDur/"
                "untargetable_dur剩餘回合數旗標(對稱既有dodgeDur簡單duration慣例), 消費端"
                "見doNormalAttack()/do_normal_attack()「排除出普攻隨機目標池」過濾(全員皆"
                "不可選時退化回退可選, 避免死鎖)。只影響普通攻擊(含連擊/追擊延伸)的隨機"
                "選標, 不影響突擊(charge)戰法/濺射(splash)/主動戰法targetSel等其他目標選擇"
                "機制。純潔之花(CO小喬)「小喬將不會被選定為普通攻擊目標」首次落地。「嘲諷"
                "反向/免疫成為隨機普攻目標」這類措辭是k:\"untargetable\"落地前的舊近似說明,"
                "落地後應改寫並補上 k:\"untargetable\"。",
    "免疫普攻選中": "k:\"untargetable\"(同上「不會被選定為普通攻擊目標」條目)",
    "主將替代值": "e.valLeader(無雙CO批2新增, 目前僅k==\"rateup\"接線, 效果級「施放者為隊伍"
                "主將時整個改用此替代值」取代e.val)——對稱既有rateLeader(e.rate的主將替代值)"
                "/coefLeader(t.coef的主將替代值)命名家族但作用於e.val, 保證同一次e.rate擲骰"
                "命中只產生一個確定結果(不像base+topup兩條rateup並存可能各自獨立擲骰造成部分"
                "套用, 見k==\"rateup\"分支valLeader實作註解技術理由)。鬼神之女(CO呂玲綺)"
                "「自帶主動戰法發動率提升8%(自身為主將時提升至15%)」首次落地。",
    "命中後追加debuff同一目標": "e.thenAmp(無雙CO批2新增, 目前僅k==\"strike\"接線, {val,"
                "scale,scaleDiv,dur})——strike命中後對同一個目標fused套用一段amp debuff,"
                "保證傷害與debuff atomic綁定同一目標同一次觸發(反應式派發路徑每個effects"
                "物件各自獨立apply_effects呼叫, sameTargets/main_hit_tgts機制無法跨越銜接,"
                "故不用另一個k==\"amp\"效果表達, 見k==\"strike\"實作thenAmp區段)。純潔之花"
                "(CO小喬)「並使其造成的傷害降低30%(受武力影響), 持續1回合」首次落地。",
    "cost值最高選標": "targetSel:\"maxCost\"(無雙CO批2新增, TARGETSEL_KEY/u.cost欄位)——"
                "同上「我軍cost值最高觸發」條目, 對稱既有maxForce/maxCommand方向, 見"
                "pickByCriterion/pick_by_criterion既有選標路徑, 同值時位置靠前者勝出。",
    # 無雙CO批3: 新原語登記 -----------------------------------------------------------
    "事件計數達門檻觸發質變": "k:\"shanrang\"(無雙CO批3新增, 效果原語)——「事件計數器+閾值"
                "質變」複合機制, 掛在既有when:{on:\"activeFired\",who:\"ally\"}反應式(沿用"
                "activeFired廣播管線), 命中時累加受禪計數器, 達e.threshold(預設3)即觸發"
                "e.ascend({hits,coef,maxChain})委派fireLiWeiChengdi()/fire_li_wei_chengdi()"
                "結算(清自身負面+隨機N次兵刃或謀略攻擊, 擊殺可retrigger整套, maxChain防死"
                "循環), 見engine.js/sgz.py k==\"shanrang\"分支。受禪稱帝(CO曹丕)首次落地。",
    "複製友軍屬性百分比": "e.pct+e.stats(無雙CO批3新增, 僅k==\"shanrang\"支援)——複製(非"
                "偷取, 來源不扣減, 與既有k==\"stealStat\"「一方扣多少另一方就恰好收多少」不同"
                "語意)opt.evtTarget(觸發本次activeFired事件的友軍, 見activeFiredFor()/"
                "active_fired_for()新增evtTarget/evt_target補傳)當下e.stats(預設四維全部)"
                "屬性各e.pct(比例, 預設0.16)的量, 累加到caster自身持續到戰鬥結束, 見k==\"shanrang\""
                "分支。受禪稱帝「獲得友軍單體16%的屬性」首次落地。",
    "主將時每次觸發套用團隊減傷": "e.leaderMitig(無雙CO批3新增, 僅k==\"shanrang\"支援,"
                "{val,scale,scaleDiv,dur})——施放者為隊伍主將時, 每次本效果觸發(不限定閾值"
                "觸發的那一次)皆額外套用一次我方全體mitig, 見k==\"shanrang\"分支。受禪稱帝"
                "「自身為主將時, 觸發受禪時, 我方全體受到的傷害降低12%(受智力影響)」首次落地。",
    "戰鬥中無法發動普通攻擊": "k:\"noBasicAttack\"(無雙CO批3新增, 效果原語)——"
                "caster.noBasicAttack/no_basic_attack永久旗標(prep套用一次, 不進adds/mods"
                "等清單, 天然不可被淨化, 對應原文「無法被淨化」), 消費端doNormalAttack()/"
                "do_normal_attack()改為只跳過普攻本身(含連擊/濺射/everyN, 皆普攻直接延伸),"
                "突擊/主動/反擊照常不受影響。坐釣鯨鰲(CO朱然)首次落地。",
    "抵禦被消耗時觸發反擊傷害": "k:\"blockConsumeReact\"(無雙CO批3新增, 效果原語,"
                "{ifEnemyHasStatus,coefPerConsume,kind})——登記至caster.blockConsumeHooks/"
                "block_consume_hooks清單, 由hit()內consumeBlock()/consume_block()真正消耗到"
                "一層時消費(非遞迴, 直接扣troop, 對稱既有counter反擊慣例), 每次真正消耗時"
                "blockConsumedCount/block_consumed_count(全戰鬥單調遞增)+1, 若敵軍持有"
                "ifEnemyHasStatus指定狀態, 對全部符合者各造成一次傷害(傷害率=coefPerConsume"
                "×累計消耗次數)。坐釣鯨鰲「每當自身抵禦被消耗時, 若有敵軍處於灼燒狀態,"
                "則對處於灼燒狀態的敵軍造成一次兵刃傷害」首次落地。",
    "敵軍全體皆無某狀態時生效": "e.ifNoEnemyHasStatus(無雙CO批3新增, 跨k通用效果級條件"
                "閘門)——caster視角敵軍全體聚合條件(敵軍任一存活成員持有指定具名狀態即整段"
                "效果不生效), 與既有e.ifTargetHas(單一已選定目標查詢)不同層級, 見"
                "targetHas()/target_has()既有OR語意(值可為陣列)。坐釣鯨鰲「每回合若沒有"
                "敵軍處於灼燒狀態, 則獲得1次抵禦」首次落地。",
    "抵禦持續固定回合過期作廢": "e.expireRounds(無雙CO批3新增, 僅k==\"block\"支援)——賦予"
                "block/抵禦格擋層「相一全局round-start」到期機制(pushBlock()/push_block()新增"
                "roundExpireAt/round_expire_at參數), 與既有block「不限時, 持續到被消耗為止」"
                "(機鑑先識等)並存不衝突, 未帶此欄位者不受影響。新增模組層級函式"
                "expireTimedBlocks()/expire_timed_blocks()於fight()主迴圈回合頂端"
                "applyPassives({broadcastOnly:true})/apply_passives(broadcast_only=True)旁"
                "呼叫。坐釣鯨鰲「則獲得1次抵禦, 持續1回合」首次落地。",
    # 無雙CO批4(最終批)新原語登記 --------------------------------------------------------
    "機率每次觸發後遞減": "hookKind:\"contestPre\"(無雙CO批4新增preAttackHook新hookKind,"
                "engine_wiring_gaps_misc族)——動態衰減機率反應式掛鉤: e.baseRate(基礎機率,"
                "可受e.baseRateScale縮放)每次成功觸發後由持有者(caster)自身的contestCount/"
                "contest_count(本回合累計觸發次數, 隨caster.ownRound/own_round變動時自動"
                "歸零重置, 對應「新回合重置機率」)乘e.rateDecayStep遞減, 地板0。取代過去"
                "redirectPre/healAllyPre只支援固定機率(h.rate)的舊限制, 見"
                "do_normal_attack()/doNormalAttack()消費端與fireContestPre()/"
                "fire_contest_pre()詳細實作。堅強之花(CO大喬)「38%機率...每回合觸發後機率"
                "降低20%。新回合重置機率」首次落地。",
    "雙方模擬對打": "fireContestPre()/fire_contest_pre()(無雙CO批4新增, 對稱fireLiWeiChengdi/"
                "fire_li_wei_chengdi「事件計數→質變爆發」模組層函式慣例)——「角力」為user"
                "權威裁決(2026-07-13)的完整真實普通攻擊: 角力前先以e.ampVal(可受e.ampScale"
                "縮放, 持續e.ampDur回合)對武力最高的友軍套用傷害提升, 雙方再各自呼叫一次"
                "真實do_normal_attack()/doNormalAttack()全pipeline(非簡化的單次hit(), 突擊"
                "proc/連擊/濺射/普攻後everyN掛鉤皆正常觸發), 目標用既有嘲諷(taunt)機制暫時"
                "互相鎖定、結算後還原, 真實扣血非模擬比較。比較後依e.winProb(可受"
                "e.winProbScale縮放)/e.loseProb(可受e.loseProbScale縮放)機率閘門二擇一"
                "觸發勝敗分支, 敗方分支以e.healPct(可受e.healScale縮放)治療。防遞迴:"
                "contestBusy/contest_busy重入防護旗標(持有者層級)確保角力內的普攻不會"
                "再次觸發contestPre自我連鎖(角力第二拍u反打ally時, ally身上同樣掛著"
                "contestPre鉤子, 若無此防護會遞迴重呼叫fireContestPre本身)。堅強之花"
                "(CO大喬)「對象友軍與敵軍攻擊者進行一次角力,雙方相互發動一次普通攻擊」"
                "首次落地。",
    "隨機選N種效果": "pickRandomN()/pick_random_n()(無雙CO批4新增, 對稱既有pickTargets/"
                "pick_targets的partial-Fisher-Yates/random.sample不重複抽樣手法但抽樣對象"
                "改為效果描述陣列而非Unit)——e.winPool(候選效果陣列)+e.winPickMin/"
                "e.winPickMax(先均勻決定本次選幾種, 再無放回抽選), 選中的k:\"extra\"/"
                "\"pierce\"/\"counter\"/\"first\"/\"surehit\"各自沿用既有原語落地(pushAdd/"
                "push_add、upsertNamedStatus/upsert_named_status、applyControlDur/"
                "apply_control_dur、surehitDur/surehit_dur賦值)。破陣採既有pierce原語"
                "(engine既有「無視減傷」語意)表達——查證虎痴「破陣(擊敗鎖定目標後無視統率"
                "智力)」與臥薪嘗膽「連擊/洞察/先攻/必中/破陣」buff計數池皆已將「破陣」對應"
                "至k:\"pierce\", 沿用此既有引擎慣例(而非另立新原語表達「忽略統率/智力raw"
                "數值」), 已誠實揭露此詮釋依據。堅強之花(CO大喬)「隨機獲得連擊,35%破陣,"
                "172%反擊,先攻,必中的2~3種效果」首次落地。",
    "受到普通攻擊時觸發角力並可能獲得連擊破陣反擊先攻必中": "見上方「機率每次觸發後遞減」/"
                "「雙方模擬對打」/「隨機選N種效果」三則別名合併說明, 堅強之花(CO大喬)"
                "完整落地(無雙CO批4, 最終批), effects已建模、_todo已清空。",
    "護盾受統率影響": "k:\"shield\"新增scale/scaleDiv支援(無雙CO批5)——pct(兵力比例)可受"
                "屬性縮放(如scale:\"command\"), 見engine.js/sgz.py k===\"shield\"分支「基礎值×"
                "(e.scale?scale_of(caster,e.scale,e.scaleDiv):1)」消費, 對稱heal wantEach/"
                "stealStat等既有scale消費慣例。「k:shield原語的pct無scale參數, 現無法疊加"
                "縮放」這類措辭是此支援落地前的舊近似說明, 落地後應改寫並補上 e.scale。"
                "伏盾反攻(CO星彩)護盾10%受統率影響首次落地。",
    "持有特定buff期間機率抵抗控制": "shieldCtrlImmune(無雙CO批5新增, k===\"shield\"效果級"
                "可選欄位{prob,scale,scaleDiv}, 掛在u.shield.ctrlImmune隨護盾生命週期存續)——"
                "護盾存在期間, 被施加控制狀態時以機率(可受scale縮放)完全免疫該次施加, 見"
                "engine.js/sgz.py rollShieldCtrlImmune()/roll_shield_ctrl_immune(), 接線"
                "stun/silence/disarm/chaos/ambush五個既有insight/isImmuneTo控制施加前置閘門"
                "(applyControlDur()「唯一+同等或更強擋新」upsert入口)。不含taunt(嘲諷,"
                "engine既有規則insight本就不擋嘲諷, 不擴權限)/weaken(虛弱, 現無獨立k分支/"
                "離散施加事件可接, 由amp/stat累加emergent判定, 見rollShieldCtrlImmune()"
                "docstring)。「現無持有特定buff(護盾)期間機率抵抗控制的原語」這類措辭是"
                "shieldCtrlImmune落地前的舊近似說明, 落地後應改寫並補上。伏盾反攻(CO星彩)"
                "「護盾存在期間受到控制狀態時有機率免疫」首次落地。",
    "護盾期間免疫控制": "shieldCtrlImmune(同上「持有特定buff期間機率抵抗控制」條目)",
    "以buff存續與否為觸發閘門的延遲條件攻擊": "ifShieldSurvives(無雙CO批5新增k, {coef,n,"
                "nMax,kind})——施放下一個own_round(持有者自己行動前)檢查施放者自身護盾是否"
                "仍存在(shieldHp>0), 存在則對敵軍造成一次性延遲傷害, 見engine.js/sgz.py"
                "resolvePendingShieldStrike()/resolve_pending_shield_strike()(對稱settleTick/"
                "settle_tick、dotSettle/dot_settle既有own_round-before-action掛點, 於fight()"
                "主迴圈settleTick()之後呼叫, 一次性: 檢查後無論觸發與否立即清除pending)。"
                "「現無以buff存續與否為觸發閘門的延遲條件攻擊原語, 與everyRound/when.until等"
                "既有回合窗機制性質不同」這類措辭是ifShieldSurvives落地前的舊近似說明, 落地後"
                "應改寫並補上。伏盾反攻(CO星彩)「下回合行動前若自身護盾仍然存在,則對敵軍造成"
                "傷害」首次落地。",
    "護盾仍然存在則觸發延遲傷害": "ifShieldSurvives(同上「以buff存續與否為觸發閘門的延遲"
                "條件攻擊」條目)",
    # 英雄命世/柳沁「恐懼」機制別名登記(協作方並行開發中新增, 非無雙CO批5/伏盾反攻範圍——
    # R20漂移偵測(--selftest)掃描到engine.js已實作這些token但別名表尚未登記, 純粹補齊登記
    # 避免--selftest因不相關功能未登記而報紅, 未改動engine.js/sgz.py任何邏輯本身, 僅此處
    # 新增描述文字, 供未來若有戰法stale措辭誤稱「引擎不支援恐懼機制」時能被正確攔截):
    "造成傷害或施加控制有機率失敗": "k:\"fear\"(英雄命世/柳沁新增)+effect欄位failProb/"
                "failProbFlee/failScale——施加恐懼狀態, 持有者之後造成傷害或施加控制時有"
                "機率(failProb, 預設20%)失敗, 若處於潰逃/叛逃則改用更高機率(failProbFlee,"
                "預設40%), 見engine.js/sgz.py fearFailChance()/fear_fail_chance()(讀"
                "u.fearFailBase/fearFailFlee)+fearBlocksControl()/fear_blocks_control()"
                "(施加控制前置閘門, 接線stun/silence/disarm/chaos)+hasFleeOrDefect()/"
                "has_flee_or_defect()(偵測潰逃/叛逃具名DoT)。",
    "潰逃或叛逃時失敗率提高": "failProbFlee(同上「造成傷害或施加控制有機率失敗」條目)",
    "我軍統率最高處於控制時": "ifAllyMaxCommandControlled(英雄命世/劍拔弩張新增, extraHits段級"
                "/效果級條件閘門)——我軍統率最高的單位須處於控制狀態(stun/silence/disarm/"
                "chaos任一)才套用此段, 見engine.js/sgz.py applyEffects/fireExtraHits對"
                "e.ifAllyMaxCommandControlled/eh.ifAllyMaxCommandControlled的判斷式"
                "(pickByCriterion(allies,\"maxCommand\")+targetHas()複合判斷)。",
    # 批58新原語登記 ---------------------------------------------------------------
    "自身準備發動自帶準備戰法時": "when:{on:\"prepStart\"}(批58新增反應式事件, who省略=self,"
                "對稱既有activeFired廣播慣例)——單位開始準備(進入prep, 即該單位own_round==1"
                "且該主動戰法t.prep truthy的那一輪)其自帶(t.native===true, 僅原生INNATE,"
                "傳承戰法不算「自帶」)準備戰法時廣播, 見engine.js/sgz.py prepStart()/"
                "prep_start()(掛在fight()主迴圈偵測t0.prep&&u.ownRound===1的既有prep gating"
                "點, 對稱activeFired()掛在fire===true判定通過後)。效果級消費見holder."
                "prepStartEffectTacs/prep_start_effect_tacs(僅效果級, 未建戰法級"
                "prepStartTacs——比照批43 C on:\"healed\"precedent「新事件類型不強制一次補齊"
                "所有粒度」, 目前兩個消費者千里走單騎/鋒芒畢露皆為效果級)。同一戰法內多個效果"
                "共用when.on:\"prepStart\"時, 消費端僅讀取該組第一個效果的rate/rateScale做"
                "「一次判定全套用」的單一擲骰(而非逐效果各自獨立重擲——後者是批2鬼神之女式"
                "「多個效果共用同一機率值各自獨立重擲, 近似同一次觸發」的既有精度較低做法,"
                "本原語刻意做得更精確), 千里走單騎(user抓錯: 舊版千里走單騎把本應「每次準備"
                "發動自帶準備戰法時」判定的35%→70%機率誤植為開戰prep無條件常駐發動)首次落地。",
    "準備發動...戰法時": "prepStart(同上「自身準備發動自帶準備戰法時」條目)",
    "我軍準備發動戰法時": "prepStart+who:\"ally\"(同上「自身準備發動自帶準備戰法時」條目,"
                "跨單位廣播方向)——鋒芒畢露「我軍準備發動戰法時機率提升會心與奇謀幾率」欲用"
                "此事件表達觸發時機, 但本文機率提升幅度與可疊加規則無原文數值可依, 批58不臆造"
                "數值, 見tactics_parsed.json鋒芒畢露_todo。",
    "反擊每回合最多觸發N次": "counter+e.maxPerRound(選填int, 批58新增)——見上方"
                "PER_KIND_FIELDS[\"counter\"]「maxPerRound」欄位登記與engine.js/sgz.py"
                "counterFireCount/counter_fire_count實作註解。取代舊有counter機制對"
                "「每回合最多觸發N次」完全無上限的缺口(過去每次受擊各自獨立擲prob, 無視"
                "回合觸發次數), 千里走單騎首次落地。與counterGuards(guardFor:\"leader\"分支)"
                "既有hitFlags硬編碼1次/回合上限是不同的兩條counter消費路徑, 各自維護。",
    # 批61新原語登記(圖文不符稽核第一級真錯4筆: 以逸待勞/功不唐捐/義心昭烈/溯江搖櫓) -----
    "下次受控免疫": "k:\"ctrlImmuneChance\"(批61新增, effect欄位prob/scale/scaleDiv)——"
                "per-instance一次性機率控制免疫, 掛u.ctrlImmuneChance/u.ctrl_immune_chance,"
                "「下一次控制施加嘗試」時消耗(不論命中與否), 見engine.js/sgz.py"
                "rollNextCtrlImmune()/roll_next_ctrl_immune()+組合閘門rollCtrlImmuneGate()/"
                "roll_ctrl_immune_gate()(已接線stun/silence/disarm/chaos/ambush五個施加點,"
                "取代原先只呼叫rollShieldCtrlImmune()單一判定源)。與shieldCtrlImmune(護盾"
                "存續期間反覆判定, 不消耗pending)不同語意, 以逸待勞「下次受到控制狀態時"
                "25%→40%機率免疫」首次落地。",
    "下次受到控制狀態時": "ctrlImmuneChance(同上「下次受控免疫」條目)",
    "施加時機率標記不可驅散": "k:\"autoUndispel\"(批61新增, effect欄位prob/scale/scaleDiv,"
                "who:\"self\")——caster持有autoUndispelChance/auto_undispel_chance時,"
                "每次真的施加負面狀態各自獨立擲骰, 命中則該次施加加上undispellable旗標(與"
                "資料撰寫時靜態e.undispellable不同, 這是runtime動態決定), 見engine.js/sgz.py"
                "rollAutoUndispel()/roll_auto_undispel()。批61落地時僅接線k==\"dot\"施加點"
                "(控制欄位stun/silence/disarm/chaos/ambush/first/insight/taunt當時為裸"
                "duration數值, 無per-instance旗標儲存空間); 批63(控制狀態per-instance結構"
                "重構, user裁決「控制族也要重構,全建令照做」)已將這8個欄位改造成"
                "{dur,undispellable,src}結構(虛弱除外, 它走amp/adds既有機制非裸標量), 並擴大"
                "接線stun/silence/disarm/chaos/ambush/嘲諷共6個「自身施加的負面狀態」控制"
                "欄位(first/insight是buff, 刻意排除, 見apply_control_dur()呼叫端註解), "
                "dispel_unit()/collect_debuff_tokens()亦已改為逐欄位檢查undispellable(見"
                "ctrl_not_ud()/ctrlNotUD())。amp/mitig/statAdds數值型debuff仍未接線(「是否為"
                "debuff」需視效果簽章逐k類型判斷, 誤判風險高, 見roll_auto_undispel()"
                "docstring), 維持批61揭露的範圍限定。「engine無法在runtime依機率決定某次"
                "debuff是否加上undispellable」這類措辭應視為autoUndispel落地前的舊近似說明,"
                "落地後(dot族+批63擴大的控制族6欄位範圍)應改寫。",
    "自身施加的負面狀態有機率不可驅散": "autoUndispel(同上「施加時機率標記不可驅散」條目)",
    "自身造成治療效果時": "when:{on:\"dealtHeal\"}(批61新增反應式事件, who省略=self)——"
                "caster-framed「自身造成治療時」方向, 對稱既有dealtDamage「自己造成傷害時」,"
                "與on:\"healed\"(receiver-framed「自己受到治療時」, 批43新增)方向相反、互不"
                "涵蓋(見engine_limitations.md「義心昭烈需要的是caster-framed方向, healed"
                "事件是receiver-framed, 兩者不對應」的既有揭露)。掛在heal效果實際結算"
                "(hurt.troop已回補)之後對caster本人掃描, 見engine.js/sgz.py dealtHealFor()/"
                "dealt_heal_for()+效果級預篩onDealHealEffectTacs/on_deal_heal_effect_tacs"
                "(此清單刻意放寬篩選條件, 只排除t.when.on事件式t.when, 不排除hpBelow等回合"
                "視窗式t.when, 使同一戰法可同時有dealtHeal反應式效果與t.when.hpBelow回合"
                "視窗效果並存不連坐)。義心昭烈「自身造成治療效果時，使其受到的主動戰法傷害"
                "降低」首次落地(只支援效果級, 不支援戰法級, 比照批31 activeFired/批43 healed"
                "precedent)。「engine無治療觸發when.on類型」「healed事件無法表達自己是healer"
                "這個條件」這類措辭是dealtHeal落地前的舊近似說明(承接自批43既有揭露), 落地後"
                "應改寫。",
    "造成治療時": "dealtHeal(同上「自身造成治療效果時」條目)",
    "全隊分攤傷害": "k:\"teamDamageSplit\"(批61新增, effect欄位val, who:\"ally\"預設廣播全體"
                "存活我軍)——「我軍全體受到傷害時分攤X%傷害」團隊傷害分攤, 廣播設定"
                "u.teamSplitDur/teamSplitRatio(u.team_split_dur/team_split_ratio)於全體我軍,"
                "消費見engine.js/sgz.py applyTeamSplit()/apply_team_split()(掛在hit()內dst"
                "最終應承受troop的結算點, N人平均分攤: dst自己淨付amt×(1-ratio×(n-1)/n),"
                "其餘n-1人各付amt×ratio/n, 總和精確等於原始傷害)。與既有dmgShare(隨機拉1名"
                "隊友回饋X%傷害, 但不減少dst自己的份, 純加成語意)/guardian(單一固定代承者"
                "%分擔)兩族既有跨單位傷害轉移機制不同, 這是「真正的N人均分」。義心昭烈「使我軍"
                "全體受到傷害時會分攤25%→50%傷害」首次落地。「兵力低於閾值時全隊分攤傷害機制"
                "完全未建模」「onMaxStacks/globalMax不適用(離散次數計數non連續血量閾值)」這類"
                "措辭是teamDamageSplit落地前的舊近似說明, 落地後應改寫。",
    "分攤傷害": "teamDamageSplit(同上「全隊分攤傷害」條目)",
    "隨機敵軍單體": "e.randomTarget(批61新增, truthy旗標, 跨k種類通用, 目前用於CTRL_K/hasEN"
                "選標分支)——強制真隨機選標, 忽略ambient tgt(反應式dealtDamage/onHit等派發"
                "時預設沿用「觸發本次事件的另一方」)。原文明寫「隨機」且該反應式效果緊跟在"
                "「自身造成傷害時」之後時, tgt天然=本次攻擊命中的敵人, 若不加此旗標「隨機」"
                "會被tgt-follow default蓋過, 使受debuff者恆等於被攻擊者(而非真正獨立於攻擊"
                "目標的隨機挑選), 見engine.js/sgz.py applyEffects/apply_effects的dests解析"
                "(cnt<=1分支)。溯江搖櫓「自身造成傷害時...機率使隨機敵軍單體進入計窮或震懾"
                "狀態」首次落地(此句過去雖已用eitherK表達「計窮或震懾擇一」, 但反應式本身"
                "退化成prep-once且未考慮randomTarget, 本批一併補上)。",
    # 批62新原語登記(圖文不符稽核第一級真錯4筆, 第二組: 反擊/疊層族——同戰身先/血刃爭鋒/
    # 威武並昭/水淹七軍) ---------------------------------------------------------------
    "發動率自我遞減": "t.rateDecayStep(批62新增, 頂層欄位, active/command/passive共用)——"
                "「該戰法每次發動後, 自身未來發動率永久降低X」的終身(不隨own_round重置)自我"
                "遞減計數器, 讀取u.rateDecayCount/u.rate_decay_count(鍵=戰法物件本身, 值=本場"
                "戰鬥累計成功發動次數), 見engine.js/sgz.py fight()主迴圈fire判定式(baseRate"
                "消費點)。與批4 contestPre的rateDecayStep(掛在preAttackHook, 每own_round重置)"
                "刻意不同: 後者服務的是「單回合內可能多次觸發」的反應式事件(角力), 本欄位服務"
                "的是ACTIVE戰法本身「每own_round至多判定1次」的發動機率, 若比照contestPre"
                "回合重置設計, 遞減值必在下次判定前已歸零、「降低X%」將是不可觀測的no-op——"
                "同戰身先「該戰法每次發動後發動率降低10%,但自身速度提升10%→20%」首次落地。"
                "「戰法自我遞減發動率無對應原語, 只能維持固定rate」這類措辭是rateDecayStep"
                "落地前的舊近似說明, 落地後應改寫。",
    "反擊機率受屬性影響": "counter效果e.rateScale/e.rateScaleDiv(批62新增)——counter的觸發"
                "機率(prob)本身受屬性縮放, 對稱既有頂層t.rateScale/effects[]通用e.rateScale"
                "(批59「機率閘門屬性縮放系統性修」6通道), 但counter是常駐存入u.counters+"
                "hit()事後消費, 不經過那6條反應式eRate即時擲骰前置區塊, 過去是漏接的第7個"
                "通道。比照block既有「準備階段鎖定」慣例: 施放/授予當下用施放者(caster)當時"
                "屬性一次性算出縮放後的prob並存入counters條目, 見engine.js/sgz.py"
                "k==\"counter\"分支/hit()消費端。同戰身先「17.5%→35%機率（受統率影響）...對"
                "敵軍單體造成一次兵刃傷害」首次落地。",
    "疊層滿層可重複消耗": "k:\"stackCounter\"+e.resetOnMax(批62新增)——「持有者對目標累積"
                "純計數疊層(無伴隨數值效果), 滿層消耗並可歸零重新累積(可重複觸發)」, 對稱既有"
                "k:\"stat\"+e.stackKey(exploitLayers, 批42)但拿掉「每層立即套用漸增數值"
                "debuff」的部分, 且與傲睨王侯式exploitCapped「一次性封頂, 之後永遠不再觸發」"
                "相反——e.resetOnMax:true時, 消耗onMaxStacks後歸零重新累積, 見engine.js/"
                "sgz.py k==\"stackCounter\"分支。血刃爭鋒「普通攻擊之後對目標造成酣斗效果,"
                "每回合最多觸發1次(此節流由既有hitFlags反應式派發預設機制天然滿足, 見"
                "on_deal_effect_tacs), 若目標身上存在3次酣斗效果, 消耗全部酣斗效果額外提高"
                "自身...普通攻擊傷害」首次落地。「無對應目標身上疊層消耗原語」這類措辭是"
                "stackCounter落地前的舊近似說明, 落地後應改寫。",
    "立即結算不清除狀態": "k:\"dotBurstNow\"(批62新增, effect欄位statusName選填)——把目標"
                "u.dots中(每回合傷害×剩餘回合數)提前當下一次性扣血, dots陣列本身(含dur)"
                "完全不動, 之後仍照常按原排程逐回合繼續扣血——與既有k:\"settle\"(猛毒/密計"
                "誅逆疊層爆發, 結算後歸零清除)語意相反, 精確對應「不清除狀態」的明文要求。"
                "見engine.js/sgz.py k==\"dotBurstNow\"分支。搭配既有e.ifCasterStackAtLeast"
                "(批K既有原語, 讀取caster.stack.n作為觸發門檻)+e.rate/e.rateScale(施放次數"
                "門檻+機率縮放, 皆全域既有欄位)。水淹七軍「第三次及之後施放時,有40%機率(受"
                "武力影響)立即結算敵軍全體的水攻傷害(不清除狀態)」首次落地。「settle觸發判斷"
                "無法讀取stack.n作為條件」這類措辭是ifCasterStackAtLeast+dotBurstNow組合"
                "落地前的舊近似說明, 落地後應改寫。",
    "施放次數觸發群體傷害": "eh.ifCasterStackAtLeast(批62新增, extraHits段級)——對稱"
                "effects[]陣列既有e.ifCasterStackAtLeast(批K), 過去只接線在effects[]的通用"
                "前置檢查段, extraHits(fireExtraHits/fire_extra_hits, 獨立派發路徑)未讀取此"
                "欄位。搭配既有eh.ifTargetHas(group目標池過濾)+eh.n(命中人數上限)組合, 表達"
                "「施放次數達門檻時, 對所有具名狀態符合的敵軍造成一次性群體傷害」, 見"
                "engine.js/sgz.py fireExtraHits()/fire_extra_hits()。水淹七軍「第四次施放"
                "後，對有水攻狀態的敵軍造成兵刃攻擊104%→208%」首次落地。「需要新增"
                "ifCasterStack一類條件原語」這類措辭(當時僅涵蓋effects[]陣列, 未涵蓋"
                "extraHits段)是本次擴充前的舊近似說明, 落地後應改寫。",
    "敵軍主將行動前": "when.on:\"enemyLeaderAction\"(批62新增反應式事件, k:\"enemyLeaderStrike\""
                "純資料容器)——「敵軍主將每回合行動前」時點, 與既有dealtDamage(施加者視角)/"
                "attacked(受擊者視角)/activeFired(自身發動視角)/dealtHeal(施放治療視角)皆不"
                "同錨點: 觸發時機不取決於「持有者自己」的任何動作, 而是取決於「持有者的敵方"
                "隊伍主將」即將行動這一事件。掛在fight()主迴圈resolveEnemyLeaderAction()/"
                "resolve_enemy_leader_action()呼叫端(每個單位own_round-before-action既有"
                "掛點, 對稱resolvePendingShieldStrike/resolve_pending_shield_strike但檢查"
                "主體相反), 見其docstring語意判讀(judgeCount「每回合最多判定3次」詮釋為3次"
                "獨立擲骰/rateCompare「受雙方速度差影響」復用scaleCompareOf)。威武並昭首次"
                "落地。「時點/最多次數判定/目標選取皆未建模」這類措辭是本原語落地前的舊近似"
                "說明, 落地後應改寫。",
    "速度較低敵軍": "ifStatCompare:{stat:\"speed\",op:\"gt\",vs:\"caster\"}(批I既有原語重新"
                "應用, 非新欄位)——威武並昭「對敵軍速度低於自身的武將」選標, 復用既有"
                "statCompareOk()/stat_compare_ok()的「參照方(caster) op 目標」比較方向"
                "(op:\"gt\"即caster.speed>target.speed), 不需新增TARGETSEL_KEY.minSpeed"
                "(那是「全體候選中最低」的絕對排名, 與本文「低於自身(相對比較)」語意不同,"
                "TARGETSEL_KEY家族currently無此比較方向, 改用ifStatCompare精確表達)。「查"
                "TARGETSEL_KEY有無minSpeed」這類措辭若聲稱「無任何選標原語可用」屬舊近似"
                "說明, 落地後應改寫並指向ifStatCompare。",
    # 批64新原語登記(圖文不符稽核第一級收官: 奉令平虜/離月C8) --------------------------
    "友軍獲得功能性增益時": "when:{on:\"buffed\"}(批64新增receiver-framed反應式事件, 以剛"
                "獲得增益的單位為錨點廣播, 對稱on:\"healed\")+k:\"extendBuff\"消費端(效果欄位"
                "e.extendBy延長回合數/e.counterEvery觸發計數門檻/e.onEveryN追加效果陣列,"
                "持有者終身計數器buffExtendCount/buff_extend_count)——奉令平虜「友軍獲得功能性"
                "增益時...延長1回合: 此效果每觸發3次...」全戰法首次落地, 見engine.js/sgz.py"
                "buffedFor()/buffed_for()與各具名增益k分支(insight/first/surehit/dodge/"
                "rigorous/extra/pierce/regen/lifesteal共9類)的廣播呼叫點。「無buffed事件」"
                "「receiver-framed事件廣播不存在」這類措辭落地後應改寫(結盟等鏡像複製需求為"
                "不同消費端, 該複製語意仍缺, 非本事件涵蓋, 見結盟_todo)。",
    "延長增益持續回合": "extendFn延長閉包(批64, buffedFor()/buffed_for()呼叫端逐k類型提供"
                "「+N剩餘回合」具體操作: adds條目entry[2]+=N/具名狀態實例.dur+=N/insight等"
                "_ctrl scalar setter+=N——批63 per-instance重構的「只改dur保留undispellable/"
                "src」setter恰好提供乾淨介面)——「無『延長現有效果剩餘時長』的操作」這類措辭"
                "落地後應改寫(與無雙CO批1 e.extendDur『施加時自延長』語意不同, 這是第三方"
                "延長別的戰法剛套用的buff)。",
    "受已損兵力影響": "heal效果e.ofMissingTroop(批64新增, truthy)——治療量=coef×受療者已損"
                "兵力(START_TROOP-troop), 取代屬性公式基準, 見engine.js/sgz.py heal分支"
                "perWant/per_want計算。奉令平虜「治療率20%→40%, 受已損兵力影響」首次落地。"
                "(依我軍整體兵力損失比例動態縮放『傷害輸出』的措辭是不同機制, 該縮放仍缺,"
                "非本欄位涵蓋。)",
    "治療自身1-3次": "e.timesRandom([min,max])(批89新增, heal效果欄位, 每回合治療N次(N為"
                "min~max均勻隨機整數), 見engine.js/sgz.py k===\"heal\"分支timesCount/"
                "times_count計算, 對稱既有hitsRepeat(傷害段多次獨立命中)但作用在heal段。"
                "深藏若虛「每回合治療自身1-3次」首次落地。",
    "隨機治療次數": "e.timesRandom(同上「治療自身1-3次」條目)",
    "on:\"healed\"效果每回合最多觸發N次": "heal效果e.maxPerRound(批64新增, int, 對稱批58"
                "counter.maxPerRound)——healedFor()/healed_for()帶此欄位者改走reactFireCount/"
                "react_fire_count計數節流(每回合own_round週期重置), 未帶者沿用hitFlags(每回合"
                "最多1次)既有預設。離月「自身受到治療時...每回合最多觸發5次」首次落地(稽核C8"
                "反向圖文不符修正)。「healed反應式被hitFlags鎖每回合1次」這類措辭若指無法"
                "放寬, 落地後應改寫。",
    # 批70新原語登記(R20維護規約: 新原語落地必須登記別名) ---------------------------------
    "次普通攻擊時": "everyN(t.everyN, 批16既有原語, 見tickEveryN()/tick_every_n())——已支援兩種"
                "語意: (1) 無cfg.once(預設, 奮矛英姿「每第4次普通攻擊時」)為重複計數器, 每達標"
                "count次即重觸發、歸零重計; (2) cfg.once:true(批70新增, 兵無常勢「累積進行第3次"
                "普通攻擊時」無「每」字, 一次性里程碑語意)為達標count次觸發一次後永久停止計數"
                "(哨兵值-1, 不歸零重計)。兩者依cfg.once欄位切分, 皆由同一組tickEveryN()/"
                "tick_every_n()方法+doNormalAttack()/do_normal_attack()內的everyN攻擊掛鉤驅動。"
                "「everyN只能表達重複觸發/一次性里程碑無對應原語」這類措辭若指cfg.once缺席前的"
                "舊近似(如兵無常勢批17_todo曾以when:{rounds:[3]}近似), 落地後應改寫並指向"
                "everyN.once。",
    "無法進行普通攻擊": "k:\"noBasicAttack\"(無雙CO批3既有原語, 坐釣鯨鰲「戰鬥中無法發動普通"
                "攻擊」永久版)+批70新增限時變體noBasicAttackDur/no_basic_attack_dur(e.dur存在"
                "時走此欄位, 對稱既有untargetableDur/untargetable_dur簡單duration慣例: 施放端"
                "max merge/decayDurations()逐回合遞減/doNormalAttack()消費端與永久版noBasicAttack"
                "做or判定)。士別三日「戰鬥前3回合，無法進行普通攻擊」首次使用限時分支——過去誤用"
                "k:\"disarm\"(dur:3)近似「無法普通攻擊」, 但繳械是共用控制狀態槽位(可被驅散/佔用"
                "真繳械槽位造成敵方繳械白吃免疫/被ifTargetHas:\"disarm\"誤判), 改用本原語精確"
                "表達「自我限制而非控制狀態」的語意。「限時無法普通攻擊只能用disarm近似/無對應"
                "原語」這類措辭落地後應改寫並指向noBasicAttackDur。",
    # 批73(帳本總複核): 全庫_todo/_note雙向誠實性稽核發現2筆「舊理由已過期但_todo文字未同步」
    # 的假陰性/可建案例(奪魂挾魄/先登死士/一力拒守等, 詳見scratchpad/todo_ledger_audit.md),
    # 皆源於「批43 add型stackKey/批59 e.rateScale」兩族原語落地後, 早於該批次的舊_todo仍
    # 沿用「無此類原語」的過期措辭。新增2條別名收窄未來同類漂移(措辭皆取自實際觀測到的過期
    # 原文精確片語, 避免誤傷其他仍正當成立的不同缺口, 如一身是膽「機率被自身累積量topup」/
    # 西涼鐵騎「條件式scale覆寫」/剛柔並濟・陷陣營「受最高屬性影響的機率縮放」——這些是與
    # 本節「單一固定屬性scale本身完全不存在」不同層次的、更精細的正交缺口, 不應被下列別名
    # 誤判為stale)。
    "效果可疊加」原語": "add型stackKey(批43新增, k==\"stat\"效果欄位e.add:true+e.stackKey+"
                "e.perStack+e.maxStacks, 支援平點per-target疊層, 見engine.js/sgz.py"
                "k==\"stat\"&&e.stackKey分支的e.add路由, 奪魂挾魄/虎侯已用此原語精確表達"
                "「可疊加N次」)。「無對應『效果可疊加』原語」這類措辭(若描述的是k==\"stat\""
                "+e.add的平點疊層, 而非k==\"amp\"/k==\"chargeAdd\"等其他機制)是add型stackKey"
                "落地前的舊近似說明, 落地後應改寫並補上stackKey/perStack/maxStacks/add:true。",
    "反應式事件本身是否觸發」的機率套用scale縮放": "e.rateScale(無雙CO批2/批59新增, 效果級"
                "欄位, 對稱既有e.scale但縮放的是「本效果觸發機率」而非「數值」, 見engine.js/"
                "sgz.py apply_effects()/applyEffects()的eRate計算段落; 批59已擴充接線至"
                "onHitEffectTacs/onHitEq/onHitBs/onDealEffectTacs/onDealEq/healedFor共5個"
                "反應式派發通道, 見先登死士/蕙質蘭心/陷陣營precedent)。「反應式事件本身是否"
                "觸發的機率獨立於scale閘門之外, 無法套用scale縮放」這類措辭, 若該反應式效果"
                "確實掛在上述5個通道之一(可用engine_limitations.md/本檔案R20比對), 是"
                "e.rateScale落地前的舊近似說明, 落地後應改寫(批74更新: 「最高屬性(maxStat)」"
                "縮放來源亦已支援, 見下方批74「機率受最高屬性影響」條目); 但若該機率需要縮放"
                "的來源是「自身另一項機率的累積值」等rate_scale_of()/rateScaleOf()仍未支援的"
                "特殊縮放來源(一身是膽「機率被自身累積critUp值放大」/西涼鐵騎「條件式scale"
                "覆寫」), 本別名不適用, 仍屬正當缺口, 不可一概而論已解決。",
    # 批74新原語登記(R20維護規約: 新原語落地必須登記別名) ---------------------------------
    # 批73可建工單落地批: 一力拒守/先登死士/剛柔並濟三筆「可建未建」清零+神機妙算dead-path
    # 修復, 過程新增2個縮放分支+1條反應式路徑接線, 逐一登記防未來stale措辭復發。
    "受武力和智力較高一項影響": "scale:\"maxForceIntel\"(批74新增scale_of()/scaleOf()分支, "
                "武/智兩維取較高代入SCALE_G曲線, 命名對稱既有kindByStat:\"maxForceIntel\""
                "(英雄命世「傷害類型依武智較高決定」)慣例但作用於數值縮放; 一力拒守「自身為"
                "副將時, 統率提升和兵力恢復受武力和智力較高一項影響」首次落地, 搭配既有"
                "scaleIfSub閘門)。「武智較高一項的數值縮放無對應原語/只能固定取單一屬性近似」"
                "這類措辭是本分支落地前的舊近似說明, 落地後應改寫。",
    "受智力和魅力影響": "rateScale:\"intelPlusCharm\"(批115新增rate_scale_of()/rateScaleOf()"
                "分支, 智力(caster.eff(\"intel\"), 戰中可變)+魅力(caster.charm, 全庫既有慣例"
                "靜態面板值)兩者相加代入1+(v-base)/div機率曲線, 呼叫端另傳rateScaleBase:200"
                "(intel/charm各自100基準之和); 離月mitig段「機率(受智力和魅力影響)」首次落地,"
                "取代舊有「只支援單一固定屬性, 複合縮放無原語」的近似。「機率受雙屬性影響無"
                "對應原語/只能取單一屬性近似」這類措辭是本分支落地前的舊近似說明, 落地後應"
                "改寫; 若該效果需要的是「取兩者較高一項」而非「相加」, 應改用既有maxXxx族"
                "(如maxForceIntel/maxCommandIntel/maxSpeedCommand), 非本分支適用範圍。",
    "受自身造成溢出治療量影響": "k:\"overflowStrike\"(批115新增原語, 見PER_KIND_FIELDS"
                "[\"overflowStrike\"]已登記)——heal_overflow_accum/healOverflowAccum(Unit新增"
                "累計欄位, 全域, 見engine.js/sgz.py Unit建構式)累計caster身為施療者的一切heal/"
                "regen效果因傷兵池已空/目標已滿編而浪費的量, own_round行動結算尾(overflow_"
                "strike_for()/overflowStrikeFor(), fight()主迴圈do_normal_attack()之後、"
                "decay_durations()之前新掛點)讀取後對敵單體造成coef×(1+累計/overflowDiv)傷害"
                "並歸零。離月「傷害率受自身造成溢出治療量影響,觸發後重置累計進度」首次落地,"
                "取代舊有「溢出治療量縮放無原語,以固定值近似」的措辭。「溢出治療量無累計機制/"
                "只能取固定值近似」這類措辭是本原語落地前的舊近似說明, 落地後應改寫。",
    "機率受最高屬性影響": "rateScale:\"maxStat\"(批74新增rate_scale_of()/rateScaleOf()分支, "
                "動態取施放者當下四維force/intel/command/speed最高一項代入1+(v-base)/div機率"
                "曲線, 對稱scale_of()批I既有maxStat分支但作用於機率縮放曲線族; 剛柔並濟"
                "mitig/amp/immune三段「有X%機率(受最高屬性影響)」首次落地, everyRound分支"
                "evRate自「每回合自參照時序修正批」起已讀取含rateScale調整後的eRate)。"
                "「rate_scale_of()/rateScaleOf()僅支援固定屬性, maxStat變體仍缺/機率受最高"
                "屬性縮放是真缺口」這類措辭是本分支落地前的舊揭露, 落地後應改寫。",
    "反應式派發路徑的主將基礎係數": "t.coefLeader之active_fired_for()/activeFiredFor()接線"
                "(批74新增消費端, 對稱fight()主迴圈_fire_tactic_exec()/coefEff批K既有讀取)——"
                "「coefLeader僅接線於一般派發路徑, activeFired反應式戰法補此欄位也不會被讀取」"
                "這類措辭(神機妙算批73 dead-path發現的根因描述)是本接線落地前的舊揭露, 落地後"
                "應改寫; 神機妙算coef:1.0+coefLeader:1.28已用此接線正確表達「主將時基礎傷害率"
                "提升至128%」。",
    # 批75新原語登記(R20維護規約: 新原語落地必須登記別名) ---------------------------------
    # 全庫稽核確認真錯統一修23筆批: 3處小引擎擴充, 逐一登記防未來stale措辭復發。
    "兵刃或謀略傷害的選擇規則": "t.kindByStat:\"random5050\"(批75新增, fireTacticExec()/"
                "主coef分派段既有kindByStat讀取的新enum值, 對稱既有kindByStat:\"maxForceIntel\"; "
                "engine.js/sgz.py同段主coef段消費——rnd()<0.5?phys:intel, 每次activation對整組"
                "cnt個目標統一擲一次骰非逐目標各自骰; 對稱co_wushuang.json受禪稱帝「每次獨立"
                "50/50」既有詮釋先例。「kindByStat僅支援maxForceIntel, 兵刃或謀略二擇一的隨機"
                "選擇規則無對應原語」這類措辭是本分支落地前的舊近似說明, 落地後應改寫; 齊射"
                "為全庫頂層t.kindByStat首例(過去該欄位只在extraHits/counter段使用maxForceIntel)。",
    "為友軍單體分擔傷害": "redirect效果段e.n/e[\"n\"](批75新增, 從who分流後的recipients池"
                "(先排除guardian/captured)隨機篩選至多n人, 對稱全庫既有pickTargets()/"
                "pick_targets()隨機子集慣例)——過去k===\"redirect\"為特例early-continue分支,"
                "繞過通用dests/e.n/nMax管線, e.n從不被redirect讀取; 廬江上甲「並為友軍單體"
                "分擔20%→40%傷害」首次落地使用, 取代舊who:\"ally\"(=全體友軍, 3人隊時2倍"
                "過寬)近似。「redirect無法表達單體/固定人數分擔, 只能全體或依leader/subs"
                "角色分流」這類措辭是本分支落地前的舊近似說明, 落地後應改寫。",
    "治療與其他效果段綁定同一人": "heal效果段結果寫入opt.mainHitTgts/main_hit_tgts(批75新增,"
                "對稱既有enemy-coef段/who==\"enemy\"非CTRL效果段已有的「命中目標記錄供後續"
                "e.sameTargets/e[\"sameTargets\"]效果段沿用」機制, 只在尚未被更早效果段設定過"
                "時才寫入)——過去heal完全不寫入這份共用記錄, 導致heal選標與後續帶e.sameTargets"
                "的效果段(如stat)各自獨立pickTargets, 選到不同人; 勠力同心「治療我軍單體並"
                "提升『其』統率」首次使用heal→sameTargets銜接。「heal與後續效果段須綁定同一人"
                "的複合語意無法表達, 只能各自獨立隨機」這類措辭是本分支落地前的舊近似說明,"
                "落地後應改寫。",
    # 批78新原語登記(R20維護規約: 新原語落地必須登記別名) ---------------------------------
    "無法按適性分支": "ifLeaderAptIs(批78新增, 效果級「隊伍主將(allies[0])對其當前兵種的適性"
                "字母」絕對值條件閘門, 對稱既有ifLeaderIs(比對主將「武將名」)但這裡比對主將"
                "「兵種適性等級」, 讀取u.g.apt[u.ttype]/u[\"g\"][\"apt\"][u.ttype]既有欄位(對稱"
                "maxApt targetSel/APT_RANK既有比較表), 見engine.js/sgz.py applyEffects對"
                "e.ifLeaderAptIs的判斷; 接受單一字母(\"A\"/\"S\"/...)或陣列(OR語意, 對稱"
                "ifLeaderIs陣列慣例)。虛實奇謀「若我軍主將當前兵種適應性為A/S,則使其...」首次"
                "落地使用(who:\"leader\"決定套用對象、ifLeaderAptIs決定是否成立, 兩者不同軸但"
                "常搭配)。「主將適性為A/S,engine無法按適性分支」這類措辭是本分支落地前的舊近似"
                "說明, 落地後應改寫並補上e.ifLeaderAptIs。",
    "適性等級判斷": "ifLeaderAptIs(同上)",
    # 批84: 準備戰法真語意(prepPending) —— 原本擲骰成功但天生需準備(t.prep>0)的戰法, prep
    # 回合只是「判定成功但不結算」的空轉近似(dur/顯示層面近似, 見批83以前engine_limitations
    # 相關節); 批83重建為真正的prepPending佇列: 擲骰成功後進入prepPending, 下一回合才真正
    # 結算/fire, 除非持有者當下帶「跳過準備」狀態(u.skipPrepDur>0)則當回合直接結算並消耗掉
    # 這1層。
    "跳過準備": "skipPrep/skipPrepDur/skipPrepRate/skipPrepRateLeader(批83新增, 見engine.js/"
                "sgz.py「批83」註解與fight()主迴圈prepPending判定分支)——skipPrep: 效果級"
                "truthy旗標, 獨立原語直接授予跳過準備狀態(dur取e.dur, 預設1回合); skipPrepDur/"
                "skipPrepRate/skipPrepRateLeader: 掛在k==\"rateup\"效果上的附加子判定, 與"
                "rateup本身共用同一次e.rate擲骰, 命中後另以skipPrepRate機率(主將可用"
                "skipPrepRateLeader替代值)判定是否額外授予跳過準備, 命中則dur取skipPrepDur"
                "(或無此欄位時fallback e.dur), 見applyEffects/apply_effects的u.skipPrepDur/"
                "u.skip_prep_dur消費端。錦囊妙計「觸發時另有35%跳過準備(主將100%)」首次"
                "落地。「跳過準備/跳過1回合準備原語仍未建」這類措辭是skipPrep落地前(批83"
                "以前)的舊近似說明, 落地後應改寫並補上skipPrepRate/skipPrepRateLeader/"
                "skipPrepDur或獨立skipPrep。",
    "跳過1回合準備": "skipPrep/skipPrepDur/skipPrepRate/skipPrepRateLeader(同上「跳過準備」條目)",
    # 批88新原語登記(R20維護規約: 新原語落地必須登記別名) ---------------------------------
    "單體active目標綁定根治": "fight()主迴圈applyEffects()呼叫端(engine.js~L6517/sgz.py"
                "_fire_tactic_exec()同段, 批88新增)——type===\"active\"戰法過去對effects[]呼叫"
                "無條件重新呼叫pickTargetChaos()/pick_target_chaos()獨立選標, 與主coef段實際"
                "命中的目標(_mainHitTgt/main_hit_tgt)各自獨立擲骰(3人隊實測約65-70%機率不同人,"
                "見掣刀斫敵/振軍擊營/挾勢弄權全庫稽核finding-04-03)。改為: _mainHitTgt truthy時"
                "直接沿用(不重擲), 只有為null(主coef段是群體/coef=0純狀態戰法)時才維持原"
                "pickTargetChaos()行為(含混亂敵我不分, 零回歸)。lockTarget分支不變。「單體active"
                "戰法coef段與effects[]段目標脫鉤/兩者各自獨立選標」這類措辭是本修復前的舊近似"
                "說明, 落地後應改寫。",
    "另一名敵軍單體": "e.independentTarget/e[\"independentTarget\"](批88新增, truthy旗標, 跨k"
                "種類通用, 對稱既有e.randomTarget但專指「單體active目標綁定根治」新預設的"
                "opt-out)——見上方「單體active目標綁定根治」條目; 十二奇策(dispel段, 結構性"
                "反例: 「移除敵軍群體」與後段「對敵軍單體」是兩個不同目標子句, 非同指語意)"
                "首次落地。",
    "extraHits補刀候選池限縮": "eh.sameTargets/eh[\"sameTargets\"](批88新增, extraHits段欄位,"
                "對稱既有effects段e.sameTargets但作用於fireExtraHits()/fire_extra_hits()——主"
                "coef段命中N人群體(vs.length>1)時只設定mainHitTgts(複數), 未設定mainHitTgt"
                "(單體), fireExtraHits收到tgt參數為null, 過去落回foesOf(u)/foes_of(u)全體敵軍"
                "候選池, 與主coef段實際命中的那N人脫鉤(帷內擅權: 主coef命中2人, 補刀卻可能"
                "打中完全沒被主段命中的第3人)。eh.sameTargets:true時把候選池限縮為mainHitTgts"
                "(過濾存活), 其餘gatePool過濾(ifStatCompare等)照舊在限縮後的池上進行。帷內"
                "擅權「若目標武力高於自身則額外造成一次謀略傷害」首次落地(「目標」回指前句"
                "「敵軍群體(2人)」, 非全體敵軍)。「extraHits.sameTargets尚未支援」這類措辭是"
                "本原語落地前的舊近似說明, 落地後應改寫。",
    # 批94新原語登記(R20維護規約: 新原語落地必須登記別名) ---------------------------------
    "或轉化為": "replacesMain/e[\"replacesMain\"](批94新增, charge型戰法effects[]效果級truthy"
                "旗標)——標記此效果與頂層coef主攻擊(含extraHits)共用同一次骰, 二者互斥: 轉化"
                "命中則只套用本效果、主攻擊/extraHits整段跳過; 未轉化則只有主攻擊, 本效果不"
                "生效。見engine.js fireChargeOnce()/sgz.py _fire_charge_once()對rmEff/rm_eff"
                "的判讀(用該效果自身e.rate當轉化率擲一次骰, 決定transformed後複製effects陣列、"
                "把該效果rate改寫成1或0, 避免apply_effects對同一效果的rate二次擲骰)。解煩衛"
                "「機率發動兵刃攻擊或轉化為治療效果」首次落地——user遊戲戰報(2026-07-22, 5張"
                "戰報, 2次「解煩[預備]」觸發皆為純治療無兵刃傷害)裁決「或」字為互斥語意, 取代"
                "舊有「頂層coef必發+該效果依自身rate獨立擲骰疊加」的雙獨立擲骰結構(該結構下"
                "攻擊100%觸發、額外機率疊加治療, 而非文字暗示的互斥擇一)。「機率發動X或轉化為"
                "Y」這類措辭若聲稱「引擎只能雙獨立擲骰疊加, 無法表達互斥擇一」屬replacesMain"
                "落地前的舊近似說明, 落地後應改寫並補上e.replacesMain。",
    # 批105新原語登記(R20維護規約: 新原語落地必須登記別名) --------------------------------
    "剛毅": "k:\"gangyi\"(批105新增狀態, 對稱既有insight/first/rigorous「剩餘回合數buff」慣例,"
                "見Unit建構子this.gangyi/self.gangyi欄位)——虛實奇謀effects[2]過去誤用insight"
                "(全免控制)近似「剛毅」, user戰報實錘(2026-07-23, 8張真實對戰截圖)「[賈詡]由於"
                "『剛毅』的效果, 『受到兵刃傷害增加』對其無效」證實剛毅≠控制免疫, 而是「持有"
                "期間, 敵方來源的『受到傷害提高』類效果施加到持有者時被擋」(施加瞬間擋掉, 非"
                "機率規避)。實際擋下邏輯見engine.js/sgz.py k==\"amp\"(who:\"enemy\"&&v>0轉譯負"
                "mitig通道)/k==\"mitig\"(who:\"enemy\"&&v<0直接負mitig通道)兩個施加點的gangyi"
                "查核。「剛毅無對應狀態/只能用insight近似」這類措辭是本原語落地前的舊近似說明,"
                "落地後應改寫。",
    "友軍不含自己": "excludeSelf(批106新增, targetSel通用修飾旗標)——選標pool額外排除caster"
                "本人, 濟貧好施「移交給友軍」首次落地, 見engine.js/sgz.py applyEffects()/"
                "apply_effects()對e.excludeSelf的targetSel pool過濾判斷。",
    "以施放者屬性為基數的轉移": "addOfCasterStat(批106新增, k:\"stat\"效果欄位)——讀caster"
                "(施放者)當下該屬性值為基數×係數轉flat add給who選定的目標, 取代mult族「受贈者"
                "自身屬性再放大」的誤讀語意, 濟貧好施「將自身屬性的20%→40%移交給兵力最低友軍」"
                "首次落地, 見engine.js/sgz.py k==\"stat\"分支。",
    "普攻前傷害": "normalRider(批106新增k類型)——「普攻前」單體傷害rider, prep一次性註冊到"
                "caster.normalAtkRiders, 消費端見doNormalAttack()/do_normal_attack()內"
                "fireNormalAtkRiders()/fire_normal_atk_riders(), 每一次真正的普攻instance"
                "(主攻擊本體+每一次連擊extra)各自觸發一次完整傷害包(主傷coef+bonusPerBuff×N"
                "功能性增益加成傷, buffTypes指定計數範圍), 弓腰姬首次落地, 取代舊charge/passive"
                "每回合固定觸發一次的近似。",
    "每次普攻都觸發": "normalRider(同上)",
    "依增益數量提傷": "normalRider(同上, bonusPerBuff/buffTypes欄位)",
    "增益事件驅動加成": "buffCountArm/statOnBuff(批106新增, on:\"buffed\"事件監聽族)——"
                "buffCountArm為prep一次性「訂閱」旗標(caster.buffCountArmed), statOnBuff為"
                "buffedFor()/buffed_for()內第二種k消費分支(對稱既有extendBuff), 「每有一次"
                "功能性增益施加到自身」各自獨立+N點屬性(累計疊層, 非即時計數快照), 弓腰姬"
                "「依自身擁有的功能性增益數量額外提升武力」首次落地, 取代舊fromStack動態計數"
                "近似。「引擎只能即時計數快照/無法表達事件驅動累計」這類措辭是本原語落地前的"
                "舊近似說明, 落地後應改寫。",
    "敵軍每有一個指揮或被動戰法": "valPerEnemyCmdPassive(批110新增, k:\"mitig\"效果欄位)——"
                "value=每條敵方指揮/被動戰法貢獻的固定係數×countEnemyCmdPassive(enemies)/"
                "count_enemy_cmd_passive(enemies)(新增輔助函式, 數出敵軍全隊this.tactics中"
                "type∈{command,passive}的總數, 逐條計數非去重), 國之楨榦「敵軍每擁有一個指揮"
                "或被動戰法, 我軍群體受到兵刃傷害降低3%(受統率影響)」首次落地, 取代舊"
                "「conditional-count clause無DSL原語, 直接省略」的缺口, 見engine.js/sgz.py"
                "applyEffects()/apply_effects()k==\"mitig\"分支。",
    # 批122-124 / 皇馬槍定稿新原語登記(R20維護規約) ---------------------------------
    "速度最快者普攻": "teamMaxSpeed(批124新增, charge頂層truthy旗標)——解煩衛「速度最快者"
                "普通攻擊時」觸發突擊: 持有者非隊內maxSpeed則自身charge路徑跳過; 任意友軍"
                "普攻成功後若其為pickByCriterion(allies,maxSpeed)則以holder為caster"
                "fireChargeOnce。prep時套用non-when/non-replacesMain效果(提速段)。見"
                "engine.js/sgz.py doNormalAttack/do_normal_attack + applyPassives prep"
                "分支。",
    "隊內速度最快": "teamMaxSpeed(同上)",
    "我軍全體每普通攻擊": "everyN.on:allyTeamAttack(皇馬槍定稿, 臨危救主)——任意友軍本次"
                "主普攻行動成功後對holder計次, 達標(count)後套用effects(rate_checked共用"
                "同一次骰)。見doNormalAttack/do_normal_attack everyN掛點。"
                "allyTeamAttack",
    "急救狀態": "k:\"jiuJi\"+e.requireJiuJi(皇馬槍定稿, 草船借箭)——active成功發動時授予"
                "n名友軍急救窗(jiuJiUntil=ownRound+dur); 反應式heal僅當eventTarget在窗內"
                "才ofDamage治療。見applyEffects k===\"jiuJi\"/requireJiuJi閘門。",
    "獲得急救": "jiuJi/requireJiuJi(同上)",
    # 批125(R20-drift清零): 兵書批E0三新原語, 過去落地時忘記同步登記進本表(見check_r20_
    # capability_drift()選--selftest既有偵測)。
    "跨屬性平移比例": "addRate(addOfCasterStat 字串型來源屬性寫法的比例修飾, 兵書批E0新增)"
                "——e.addOfCasterStat為字串(來源屬性名)時, 額外讀e.addRate(預設1.0)當比例"
                "係數(蠻勇非勇「智力+=武力×16%」/仙姿「武智+=魅力×6%」), 見engine.js/sgz.py"
                "k===\"stat\"分支e.addOfCasterStat消費端。",
    "謀定後動": "forcePrep(k===\"forcePrep\", 兵書批E0新增)——無準備(prep:0)的主動戰法"
                "改視同需要準備(等效prep:1), 讀u.forcePrepDur/u.force_prep_dur(持有者"
                "身上的持續回合數旗標)。見fight()主迴圈_when_ok/_needs_prep判斷式。",
    "疾戰突圍": "skipPrepChance(k===\"skipPrepChance\", 兵書批E0新增)——授予持有者一個"
                "機率值(u.skipPrepChance/u.skip_prep_chance), 需要準備的主動戰法擲骰"
                "命中則該次跳過準備直接發動。見fight()主迴圈_chance_skip判斷式。",
    # 批125(R20-drift清零): 6個新原語(lockFocus/duel/armNormalFollow/either/
    # extendAllyAppliedDebuff/normalLock)此前JS完全缺席, 對稱sgz.py補齊後R20-drift自動
    # 偵測到engine.js新增的token尚未登記別名, 一併登記(含各自companion欄位, 使substring
    # 檢查一併涵蓋ampVsLock/allowCharge/allowSplash/onMaxStat/onStackMax/stackName, 不需
    # 各自獨立成一條目)。either本身因是既有eitherK(dynamic_coef_from_counter族)的子字串
    # 已被涵蓋, 不需另外登記。
    "鎖定敵軍單體增傷": "lockFocus(虎痴, 批125補JS對稱)——每回合鎖定一名敵軍為focusTarget,"
                "持有者對其攻擊額外增傷ampVsLock, 見damage()/engine.js同名段落。",
    "雙方輪流普攻決鬥": "duel(天下無雙, 批125補JS對稱)——對敵軍單體發起決鬥, 雙方各自輪流"
                "做一次真實普通攻擊rounds次(呼叫doNormalAttack), immune(陣列)暫時清除"
                "disarm/stun, first(\"self\"/\"enemy\")決定先攻方, allowCharge傳給"
                "doNormalAttack的allowCharge參數, allowSplash見同戰法_todo揭露(現無獨立"
                "閘門)。",
    "普攻後追擊具名疊層": "armNormalFollow(槍舞如風, 批125補JS對稱)——武裝「本回合普攻後"
                "追加一次攻擊+具名疊層(stackName)」的一次性標記, 疊層滿onStackMax時依"
                "onMaxStat({stat,add,dur})授予施放者屬性獎勵, 見doNormalAttack()消費端。",
    "延長友軍施加的負面狀態": "extendAllyAppliedDebuff(監統震軍, 批125補JS對稱)——對"
                "evtTarget身上既有CTRL類狀態與dots持續回合數皆+val, 見k同名分支。",
    "普攻鎖定敵方主將": "normalLock(陷陣突襲, 批125補JS對稱)——標記「普攻時以rate機率強制"
                "鎖定敵方主將(target)」, 見doNormalAttack()選標前消費段落。",
    "敵軍具名狀態人數門檻": "ifEnemyCountHas(圍師必闕, 批125補JS對稱)——{statuses,min}, 敵軍"
                "存活者中持有任一指定具名狀態的人數須達min才放行本效果段, 見applyEffects"
                "頂端新增判斷式(此前JS完全缺席, 只有sgz.py單邊實作)。",
    "依第幾次命中分段套效果": "hitIndex+perHit(震駭四境, 批125新增)——hitsRepeat+"
                "effectsPerHit逐hit套用時, 只有hitIndex恰好等於本次命中序號的效果才生效,"
                "見applyEffects頂端新增filter+fireTacticExec()呼叫端補傳onlyHitIndex。",
    # 批134新原語登記(R20維護規約) ---------------------------------------------
    "依敵軍持續傷害狀態種類數治療": "coefPerEnemyDotType(興雲布雨, 批134新增, heal效果欄位)"
                "——coef本身=係數×countEnemyDotTypes(enemies)/count_enemy_dot_types(enemies)"
                "(取代e.coef, 對稱既有e.valPerEnemyCmdPassive「係數×計數函式」慣例), 見"
                "applyEffects/apply_effects k===\"heal\"分支hcoef計算式。「敵軍每持有1種"
                "持續傷害狀態,便治療我軍單體一次」首次落地(此前本文首句在引擎裡完全未實作, "
                "非僅欄位缺失, 見b132_impl_followup.md)。",
    "持續傷害狀態種類數": "coefPerEnemyDotType/countEnemyDotTypes(同上)",
    "若韓當統領": "coefIfLeaderIs(解煩衛, 批134頂層新增)——charge型戰法主coef段讀取{names,"
                "coef}: 隊伍主將(不論是否為caster本人)武將名匹配names時, 整段主coef改用"
                "coef覆寫值, 取代t.coef本身。對稱既有dotBurnPenalty.coefIfLeaderIs(mitig k"
                "專屬companion, 見PER_KIND_FIELDS[\"mitig\"]已登記)同名欄位/判斷式, 但這裡"
                "是戰法頂層(charge主coef)而非companion懲罰係數。見_fire_charge_once()/"
                "fireChargeOnce()消費端。過去頂層coef誤設為統領時的滿級值, 無條件套用給"
                "所有情況(非該武將統領亦高估), 本批訂正為基礎值+條件覆寫兩段式。",
    # 批136新原語登記(R20維護規約) ---------------------------------------------
    "觸發後每回合遞減": "triggerDecayRounds(圍師必闕, 批136新增, 僅k===\"amp\")——int, 線性"
                "衰減到0所需的回合數(3=每回合掉1/3原值)。起算點=「這個(caster,效果物件參照)"
                "組合第一次通過本效果全部前置閘門(確定要套用)」的caster.ownRound/"
                "caster.own_round, 記錄在caster.decayTriggerRound/caster.decay_trigger_round"
                "(Map/dict, 以效果物件參照/id(e)為鍵)。之後不因閘門逐回合重新判定通過就重置"
                "回滿值(user 2026-07-29裁決「遞減計數獨立於重檢, 觸發後計數起跑」)。取代舊有"
                "「k:decay(this.decay單一欄位, 無dmgType支援, 語意是caster自身輸出衰減)語意"
                "不同不可直接沿用」的缺口, 見applyEffects/apply_effects k===\"amp\"分支。",
    "遞減1/3": "triggerDecayRounds(同上)",
    "每回合遞減1/3": "triggerDecayRounds(同上)",
    # 批159新原語登記(R20維護規約) ---------------------------------------------
    "下一個主動戰法": "consumeOnUse(勇者得前, 批159新增, 僅k===\"amp\", 需搭配activeOnly)——"
                "one-shot語意: 本條amp通過activeOnly過濾、確定真正計入某次主動戰法傷害後即"
                "從adds陣列移除。取代舊有「引擎只能用dur跨回合時間窗近似『下一個』, 會連帶"
                "增幅範圍外的傷害」的缺口, 見Unit.addbonus()/addbonus consumeOnUse消費邏輯。",
    "下一次主動戰法": "consumeOnUse(同上)",
    "分散於全體敵軍": "globalPoolShare(傲睨王侯, 批159新增, 僅k===\"stat\"+e.stackKey)——"
                "「本地池上限」不再是寫死常數, 改為e.globalMax(場上總量)在首次真正觸發時當下"
                "存活的敵軍間平均分配(向下取整, 餘數依陣列順序分給前面的敵軍多1顆)。取代舊有"
                "「引擎只能假設固定人數隊伍均攤, 非3人隊/有陣亡時分配失真」的缺口, 見"
                "engine.js/sgz.py caster.exploitShareBase/exploit_share_base消費端。",
    "破綻分布全體敵軍": "globalPoolShare(同上)",
    "若與XX同時出戰": "preferAllyName(刀出如霆, 批159新增, hasEN+who:\"ally\"選標分支通用"
                "欄位, 字串或陣列)——「友軍單體必定選擇XX」選標優先: pool內若有名字命中的"
                "存活合格友軍, 直接鎖定; 找不到才落回既有隨機/tgt-follow邏輯。取代舊有「引擎"
                "只能隨機選友軍, 無法指定具名優先目標」的缺口, 見engine.js/sgz.py hasEN分支"
                "e.preferAllyName判斷式。",
    "必定選擇": "preferAllyName(同上)",
    # 批160新原語登記(R20維護規約) ---------------------------------------------
    "若張郃統領": "rateIfLeaderIs(大戟士, 批160新增, effects[]陣列內單一效果專屬, dealtDamage"
                "反應式評率通道)——{names,rate}: 隊伍主將武將名匹配names時, 本效果自己的"
                "dealtDamage反應式評率(e.rate)整段改用rate覆寫值。對稱既有頂層t0.rateIfLeaderIs"
                "(批145, 只作用於command/passive/active「每回合固定擲骰」old dispatch), 但這裡"
                "是效果級、專供dealt_damage_for()/dealtDamageFor()反應式派發使用——大戟士"
                "「進行普通攻擊時35%機率追傷;若張郃統領,發動機率提高為40%」從頂層EV折算改真"
                "普攻掛鉤後, 原本掛在頂層的rateIfLeaderIs需要在這條反應式評率路徑重新落地,"
                "否則「張郃統領40%」會隨EV折算路徑一起被拆除而失傳, 見engine.js/sgz.py"
                "on_deal_effect_tacs新增段落。",
    "發動機率提高為": "rateIfLeaderIs(同上)",
    # 批161新原語登記(R20維護規約) ---------------------------------------------
    "使目標一個戰法失效": "disableOneSkill(承天靖世, 批161新增, 效果欄位 k:\"disableOneSkill\")"
                "——「威懾(使目標一個戰法失效,除陣法外)」: 從目標u.tactics隨機挑一個"
                "cat!=\"FORMATION\"的戰法設為disabledTactic/disabled_tactic(單一slot, 覆寫式,"
                "對應「一個」而非累加), 消費端見主派發迴圈t0===u.disabledTactic跳過判斷。取代"
                "舊有「引擎只能用k:\"silence\"(計窮=全部主動戰法失效)頂替『一個戰法失效』」的"
                "過強近似, 見engine.js/sgz.py主派發迴圈與k===\"disableOneSkill\"施加端。"
                "casterStackId(可選效果欄位, 同批新增)——每次成功威懾在caster身上累加具名計數器"
                "(ampLayersById/amp_layers_by_id), 供另一段k:\"dot\"+coefFromStack動態讀取"
                "(對應原文「威懾次數」放大每回合謀傷率)。",
    "除陣法外": "disableOneSkill(同上)",
    "威懾次數": "disableOneSkill+casterStackId(同上; 搭配k:\"dot\"+coefFromStack讀取同一id"
                "的當下累計次數動態放大coef, 對稱絕地反擊coefFromStack既有precedent但改讀"
                "caster自身由另一段效果累加寫入的計數器)",
    "造成及受到傷害降低": "decay.target/decayTarget(形一陣, 批161新增, 效果欄位, 可選陣列"
                "預設[\"amp\"])+mitigV0(可選, decayTarget含\"mitig\"時的受到傷害降低起始正值,"
                "與decay.v0對amp的負值方向相反, 各自獨立符號)——供「造成及受到傷害降低X%,"
                "此效果每回合降低Y%」雙通道同曲線遞減戰法用單一decay物件同時驅動輸出(amp)與"
                "受到傷害(mitig)兩個方向, 取代舊有「decay管輸出+另開一段flat mitig管受到傷害"
                "(不遞減)」的不對稱寫法, 見engine.js/sgz.py Unit.amp()/addbonus()新增"
                "decay.target讀取分支。",
    "此效果每回合降低": "decayTarget/mitigV0(同上)",
    # 批162新原語登記(禁近似戰役chunk4 pass2, R20維護規約) --------------------------
    "若X則否則": "armWatch(擊其惰歸, 批162新增)——ACTIVE成功發動時武裝「下回合行動前」的"
                "watch窗(caster.pendingElseWatch/pending_else_watch, 記錄elseCoef/elseKind),"
                "if分支效果補e.requireWatch(對稱requireJiuJi窗口授予閘門精神, 命中即標記"
                "consumed)供resolveArmedWatch()/resolve_armed_watch()(fight()主迴圈"
                "own_round-before-action掛點, 對稱既有resolvePendingShieldStrike同一時點但"
                "觸發方向相反)判斷else分支是否仍需觸發。「自身在下回合行動前,若X則...否則...」"
                "句型首次落地。",
    "武裝窗": "armWatch/requireWatch(同上)",
    "敵方陣營內部兩單位互攻": "mutualStrike(梳妝擲戟, 批162新增)——敵主將(enemies[0])+敵方"
                "武力最高的副將(bTargetSel預設maxForce, 排除enemies[0]後的候選池選出)互相"
                "發動一次定額兵刃攻擊, 與duel(caster vs指定敵方單體, 雙方各自真普攻)語意/"
                "結構皆不同, 見applyEffects/apply_effects k===\"mutualStrike\"分支。「二者"
                "互相發動」首次落地(禁用duel頂替)。",
    "淨化提前結算爆發": "settle.dispelTriggersBurst(毒泉拒蜀, 批162新增)——settle(猛毒)狀態"
                "被dispelUnit()/dispel_unit()驅散(debuffs方向)時, 若settle記錄帶"
                "dispelTriggersBurst:true, 提前呼叫fireSettleBurst()/fire_settle_burst()"
                "(從settleTick()抽出的共用爆發核心)結算, 對應「消失時(含淨化)」子句。取代"
                "settle原語過去僅支援到期(dur)/滿層(max)兩種觸發的缺口。",
    "爆發時清空自身戰法冷卻": "settle.clearCasterCdOnBurst(毒泉拒蜀, 批162新增)——settle爆發"
                "(疊滿/到期/淨化任一路徑)時, 若記錄帶clearCasterCdOnBurst:true, 額外清空"
                "s.caster/s[\"caster\"]自身全部戰法冷卻(tacCd/tac_cd={}), 對應「並解除自身"
                "全部戰法的冷卻狀態」。",
    "80%機率選擇統率最高": "settle.rateMaxCommand(毒泉拒蜀, 批162新增)——選標機率分流: 該"
                "機率選統率最高, 餘下機率落回引擎預設單體選標(pickTarget/pick_target), 見"
                "k===\"settle\"分支docstring。省略時維持既有100%確定性max(command)選標。",
    "禁用裝備": "k:\"destroyEquip\"(破壞, 決水潰城, 批163新增)——持續期間目標身上裝備來源的"
                "stat(add/mult)/amp/mitig加成暫停生效, 見Unit.suppressed()新增分支+"
                "applyEffects() udFlags.fromEquip單點注入(對稱既有udFlags.srcCaster歸因設計,"
                "e本身的_eqNm標記是否來自裝備, 不可用src比對——裝備批次呼叫的合成t無nameZh,"
                "src恆為null)。u.equipDisabledDur逐回合遞減, 見decayDurations()/"
                "decay_durations()。「引擎無禁用裝備機制」這類措辭是destroyEquip落地前的舊"
                "近似說明, 落地後應改寫並補上k:\"destroyEquip\"(全庫其餘同缺口戰法如萬軍奪帥"
                "亦可比照接線)。",
    "每擁有1種功能性狀態": "e.multPerBuffType(淑懿之德, 批163新增)——k:\"stat\"效果族新分支,"
                "{types,per,maxCount}, mult=1+per×countActiveBuffTypes(caster,types)(封頂"
                "maxCount, 對稱既有addPerBuffType的乘算版本), 見engine.js/sgz.py k===\"stat\""
                "分支新增段落。取代批126遺留的死代碼(sgz.py舊分支`\"count_active_buff_types\""
                "in dir()`恆假永遠命中fallback、engine.js完全無此分支)。",
    "無法發動主動戰法": "k:\"noActive\"(裸衣血戰, 批165新增, 對稱既有noBasicAttack設計)——"
                "caster.noActive=true永久旗標(prep套用一次, 不進adds/mods等dispelUnit()掃描"
                "清單, 天然不可被淨化), 只擋t0.type===\"active\"派發(指揮/被動/突擊/普攻/反擊"
                "不受影響), 見fight()主迴圈active分派前的!u.noActive/not u.no_active閘門。"
                "「引擎無自我施加silence的持久化機制」這類措辭是noActive落地前的舊近似說明,"
                "落地後應改寫並補上k:\"noActive\"。",
    "已中毒才觸發": "k:\"randomStatusDot\"(臨機制勝, 批165新增)——對dests內每個「已符合"
                "ifTargetHas條件」的目標各自獨立從choices陣列三選一施加一份dot(對稱既有"
                "k:\"either\"但支援n>1群體各自獨立擇一, either只操作單一tgt遞迴呼叫), 見"
                "engine.js/sgz.py k===\"randomStatusDot\"分支(dests已解析之後)。「引擎無法"
                "判斷目標是否已處於某狀態並據此觸發第二份dot」這類措辭是本原語落地前的舊近似"
                "說明。",
    "受速度影響": "e.scaleIfLeaderIs(西涼鐵騎, 批165新增)——{names,scale,scaleDiv}, 效果級"
                "「條件式scale覆寫」: 若隊伍主將(allies[0])武將名匹配names, 該效果的val改乘"
                "scaleOf(caster,scale)取代裸值(覆寫, 非額外疊加topup); 未命中維持裸值不縮放。"
                "見engine.js/sgz.py k===\"critUp\"消費端新增分支。與既有ifLeaderIs(僅布林條件"
                "門)/rateup的valLeader(僅離散替代值, 非scale覆寫)皆不同, 專解「同一base值本身"
                "在特定條件下改用縮放版本」這種表達力缺口(白馬義從「公孫瓚統領受速度影響」"
                "同族缺口, 可比照複用)。",
    "效果倍增": "k:\"statDoubleChance\"(臻於至善, 批165新增)——who:\"self\"早退分支(對稱"
                "either/armNormalFollow, 不進dests迴圈), 每回合機率(e.rate+e.rateScale)判定"
                "成功時, 對e.stat指定的屬性用**不同src**(附加\"_dbl_\"尾碼)的第二筆"
                "pushStatAdd/push_stat_add疊加e.baseAdd同量(flat add族「翻倍」=同量再加一次,"
                "非乘算複利), 持續e.dur(預設1)回合。見engine.js/sgz.py k===\"statDoubleChance\""
                "分支。「需要引擎新增條件式二次縮放已有buff的原語, 全庫僅此一例」這類措辭是"
                "本原語落地前的舊近似說明(臻於至善_todo原文)。",
    # 批166(禁近似戰役chunk8 pass2)新原語登記(R20-drift清零)
    "同一次骰授予": "e.alsoApply(鎮扼防拒, 批166新增)——k==\"redirect\"效果的陣列欄位: guard"
                "(代承者)確定後, 就地(inline)以guard為caster、沿用本次已通過的判定(不重新擲骰)"
                "套用子效果陣列, 使「援護」與另一項並列效果(如休整)精確綁定同一位guard、共用同"
                "一次骰。見engine.js/sgz.py k===\"redirect\"分支consumeOn端。「redirect與heal各自"
                "獨立選標, 可能選中不同人」這類措辭是alsoApply落地前的舊近似說明。",
    "就地授予子效果": "e.grantEffects(雲聚影從, 批166新增)——preAttackHook(hookKind:"
                "\"redirectPre\")效果的陣列欄位: guard(代承者)確定後, 就地以guard為caster套用"
                "子效果陣列(不重新擲骰), 精確表達「反擊+急救僅授予本次真正代承的guard, 持續1"
                "回合」, 取代常駐隊級套用。見do_normal_attack()/doNormalAttack()對"
                "h[\"grantEffects\"]/h.grantEffects的消費端。",
    "受敵軍造成傷害影響": "e.healScaleByTeamDmgTaken({div}, 青州兵, 批166新增)——heal效果欄位:"
                "我軍全體「敵軍已對我方造成的累計傷害」(逐盟友dmgAccum/dmg_accum加總)代入治療"
                "倍率mult=1+teamDmg/div, 見k==\"heal\"分支hcoef計算式。div為_est佔位曲線常數,"
                "待戰報樣本校準(骨架已真建, 非未建模)。",
    "治療額外受統率影響": "e.ifLeaderIsScale/e.ifLeaderIsRateScale({names,scale,scaleDiv},"
                "陷陣營/青州兵, 批166新增)——heal效果欄位: 僅隊伍主將(allies[0])武將名匹配"
                "names時, 疊乘(非topup)一個「額外」scale係數在治療magnitude(ifLeaderIsScale)"
                "或觸發率(ifLeaderIsRateScale)上, 對稱既有ifLeaderIs(僅布林條件門)但這裡是"
                "條件式疊乘縮放係數。見k==\"heal\"分支hcoef計算式/on_hit_effect_tacs評率計算"
                "消費端。「若高順/曹操統領則額外受統率影響, 引擎缺乏雙屬性條件式縮放原語」這類"
                "措辭是本二原語落地前的舊近似說明。",
    # 批167(禁近似戰役chunk9)新原語登記(R20-drift清零)
    "無限疊加": "e.trueStack(鴆毒, 批167新增)——k==\"stat\"效果(e.add分支)欄位: truthy時"
                "pushStatAdd/push_stat_add傳undefined/None取代src(戰法名), 使每次命中各自"
                "成一筆獨立statAdds/stat_adds entry, 永久累加不刷新、不封頂, 對稱既有"
                "「src為假值時pushStatAdd略過去重」慣例(resolveEnemyLeaderAction()"
                "selfSpeedIfLeader段precedent)。「同src刷新覆蓋, 無法表達無限疊加」這類"
                "措辭是本原語落地前的舊工程限制說明。",
    "受目標損失兵力影響": "t.targetLossScaleMax(+targetLossScaleIfLeader/"
                "targetLossScaleIfTargetHpBelow, 鬼神霆威, 批167新增)/e.scaleByTargetLoss"
                "(鴟苕鳳姿, 批167新增)——前者是charge型戰法頂層欄位(_fire_charge_once()/"
                "fireChargeOnce()主coef段讀取, 對本次coef疊乘1+lostPct×max); 後者是amp效果"
                "欄位(推入獨立ampTargetLossMax通道, 消費見doNormalAttack()/do_normal_attack()"
                "普攻主段讀取當次攻擊目標損兵比例動態縮放)。兩者皆讀【目標】(非施放者)當下"
                "損兵比例(0~1連續), 對稱既有counterGuards.lossScaleMax(讀反擊者自身損兵)但"
                "方向相反。「依目標損失兵力連續縮放無對應scale原語, 只能固定值/EV折算近似」"
                "這類措辭(engine_limitations.md第12節)是本二原語落地前的舊近似說明。",
    "鎖定敵方兵力最低": "t.normalTargetSel(值\"minTroop\", 鴟苕鳳姿, 批167新增)——戰法頂層"
                "欄位, 設定持有者normalTargetSel/normal_target_sel旗標, pickTarget()/"
                "pick_target()消費(改用pickByCriterion固定準則挑選普攻目標, 取代隨機選標)。"
                "「引擎缺乏鎖定敵方兵力最低單體的普攻選標原語」(engine_limitations.md第13節)"
                "這類措辭是本原語落地前的舊近似說明。",
    "只有50%概率發動": "e.procRate(splash效果專屬, 矢志不移, 批167新增)——splash的per-attack"
                "真骰機率通道(**刻意不用e.rate**, 因apply_effects()通用機率閘門會把e.rate"
                "當成整個效果段的一次性套用機率消耗掉, 與splash「每次普攻各自判定」的語意"
                "衝突), 見k==\"splash\"消費端「splashRate」bonus通道(doNormalAttack()讀取)。"
                "「群攻100%但只有50%機率發動, 引擎用val:0.5固定折半近似」這類措辭是procRate"
                "落地前的舊近似說明。",
    "受主將武力和統率影響": "e.rateScaleFromLeader(陣列, 魚鱗陣, 批167新增)——block/heal效果"
                "欄位: 讀【我軍主將】(非施放者/持有者自身, alliesOf(holder)[0])複數屬性"
                "(如[\"force\",\"command\"])逐項疊乘縮放觸發率(evRate), 對稱既有e.rateScale"
                "(讀caster/holder自身單一屬性)但改讀隊伍主將+支援多屬性陣列。見"
                "onHitEffectTacs/on_hit_effect_tacs評率計算消費端。「受主將武力和統率影響的"
                "觸發機率縮放未建模」這類措辭是本原語落地前的舊近似說明。",
    "屬性提升值降低為": "e.multRevoked(潛龍陣, 批171新增)——k==\"stat\"效果專屬替代mult欄位:"
                "持有者恰為leaderStatusRevoked/leader_status_revoked=true的真實主將(隊伍持有"
                "潛龍陣且該主將自身持有戰法擁有tacticHasLeaderEffect()判定集內任一「主將效果」"
                "標記時觸發, 見isLeaderCtx()/is_leader_ctx()定義處docstring)時, 改用此值取代"
                "e.mult(潛龍陣自身四維15%→5%屬性提升降級)。「主將的任意戰法擁有主將效果, "
                "使其失去該效果且屬性提升值降低」這類措辭是本原語落地前的舊近似/_todo說明。",
}

# =============================================================================
# 批29 A: R20 漂移自動偵測(制度性堵洞) —— ENGINE_CAPABILITY_ALIASES 手工維護, 每次engine.js
# 新增原語都要記得補登, 過去批26-28的新原語(ifLeader/stackPer/dealtDamage/guardFor/
# normalOnly/choices傷害段擴充)有登記延遲的情形(如江東猛虎的stale註記逃過偵測到批29
# 才現形)。制度化解法: 從 docs/engine.js 原始碼自動盤點「引擎實際支援的能力」(k 分派值,
# 全自動; e.xxx 效果欄位讀取, 全自動; when.on/guardFor/stackPer 等字面值分派, 全自動),
# 與人工維護的 ENGINE_CAPABILITY_ALIASES 做交叉比對——engine.js 有實作、但沒有任何別名
# 描述文字提及該 token 字面值的, 視為「登記缺口」, --selftest 印出警告(不是紅色failure,
# 因為這是提醒人工補別名, 不是資料本身的違規; 全自動只做得到「k/字面值」這個粒度, 欄位級
# 语意判斷仍需人工白名單, 見下方 KNOWN engine token 白名單)。
# =============================================================================
ENGINE_JS_PATH = os.path.join(ROOT, "docs", "engine.js")

# 這些 token 屬於「基礎骨架能力」(自批12前後即存在, 或性質上不會被誤稱「引擎不支援」的
# 常態欄位/種類, 如 who/dur/scale 等), 即使目前沒有別名描述提及也不算「新原語漏登記」,
# 不需要 R20 警示——避免每個 k/欄位都得為了消音而硬湊一條別名。只有「較新(批16之後)、
# 較容易被誤稱不支援」的能力才需要在 ENGINE_CAPABILITY_ALIASES 裡有對應描述。
CAPABILITY_INVENTORY_IGNORE = {
    # 效果種類(k): 批16之前已存在的基礎種類, 或性質單純不會被誤稱不支援的種類
    "amp", "mitig", "stun", "silence", "disarm", "chaos", "ambush", "first", "stat",
    "dot", "extra", "decay", "swap", "pierce", "taunt", "shield", "dodge", "surehit",
    "healblock", "lifesteal", "rateup", "chargeup", "healBoost", "healGiven",
    "fakeReport", "dispel", "heal", "redirect", "settle", "counter", "insight", "immune",
    "block",
    # 效果欄位(e.xxx): 通用/基礎欄位, 非「新能力」語意
    "k", "who", "dur", "scale", "when", "n", "nMax", "val", "coef", "kind", "dur",
    "durMax", "undispellable", "rate", "prob", "add", "mult", "stat", "types",
    "what", "once", "v0", "rounds", "per", "max", "amt", "pct", "share", "guard",
    "init", "base", "prepOnly", "nativeOnly", "inheritedOnly", "leaderBonus", "proc",
    "name", "type", "_eqNm",
    # 狀態疊加語意對齊批: _bsNm(兵書效果來源標名, 對稱既有_eqNm), 見 Unit 建構子合併
    # 兵書效果時附加, 純內部bookkeeping欄位(供effectSrcName()讀取來源顯示名), 與_eqNm
    # 同一性質, 比照既有_eqNm慣例列入忽略清單。
    "_bsNm",
    # 狀態疊加語意對齊批: statusName/srcName(具名狀態實例的狀態名/來源顯示名, 見
    # upsertNamedStatus()呼叫端 k==="counter"分支), 純內部bookkeeping欄位(供未來戰報
    # 顯示用, 非「戰法撰寫者可能誤稱不支援」的能力語意), 比照_eqNm/_bsNm同慣例列入忽略
    # 清單。_key(upsertNamedStatus去重鍵本身)同理。
    "statusName", "srcName", "_key",
    # 批107: _bondNm(緣分效果來源標名, 對稱既有_eqNm/_bsNm), 見 fight() 緣分套用端每筆effect
    # 淺拷貝附加, 純內部bookkeeping欄位(供effectSrcName()/對戰列表統計層讀取來源顯示名),
    # 與_eqNm/_bsNm同一性質, 比照既有慣例列入忽略清單。
    "_bondNm",
    # when.on 基礎字面值: attack(自身普攻次數計數, everyN機制)/attacked(受擊反應式,
    # 批8即存在的既有機制, R17已管轄「反應式治療缺失」不需要R20額外重複警示)/damaged
    # (受任意傷害反應式, 與attacked同批既有機制, 批31 A修復onHitTacs/onHitEffectTacs預篩
    # 從truthy檢查收斂為明確白名單後, "damaged"字面值首次出現在原始碼裡被R20掃描器盤點到,
    # 非新原語, 補進忽略清單避免誤報)
    "attack", "attacked", "damaged",
    # 批B: 內部實作細節/純資料撰寫慣例欄位, 非「戰法撰寫者可能誤稱不支援」的通用能力語意
    # ——這些token不適合登記進ENGINE_CAPABILITY_ALIASES(該表要求別名描述能對應「原文常見
    # 措辭」, 但下列token要嘛是內部bookkeeping、要嘛是單一戰法專屬且窄用的機制名稱, 沒有
    # 「戰法撰寫者會誤以為引擎不支援」的自然語言對應描述):
    "_id",  # ctrlReflect去重旗標鍵組成用的內部id, 非資料欄位(engine.js第1163行e._id僅作為
    # flag key的組成部分, 非戰法JSON會設定的欄位), 誤觸_scan_engine_js_tokens的\be\.正則。
    # 批52j: 捕獲(暗箭難防獨立狀態) k=="capture"專屬, 見PER_KIND_FIELDS["capture"]已登記。
    # 單一戰法專屬窄機制, 無自然語言對照措辭會被誤稱「引擎不支援」。
    "capture", "altCoef",
    # 批52i: 代理普攻/代理直傷(垂心萬物專屬), 見PER_KIND_FIELDS["proxyNormal"/"proxyHit"]
    # 已登記。單一戰法專屬窄機制。
    "proxyNormal", "proxyHit", "srcSel", "checkSrcSel", "ifNoExtra", "ifHasExtra",
    # 批52d: 虎嗔(將門虎女專屬), 見PER_KIND_FIELDS["huchen"]已登記。單一戰法專屬窄機制。
    "huchen", "maxHits", "ampOnSettle", "ampMaxStack",
    # 批164(禁近似戰役chunk6 pass2): activeWindow/requireActiveWindow(移花接木專屬「ACTIVE
    # 啟動窗per-round」機制)+allyLock/requireAllyLock(結盟專屬「選擇一名異性友軍鎖定」機制)
    # +critUpV0/rateupV0/rateupPrepV0(符命自立專屬decay擴充通道起始值三欄位, 見
    # PER_KIND_FIELDS["decay"]/["heal"]已登記)。皆單一戰法專屬窄機制(技術性內部欄位名,
    # 非戰法撰寫者會用自然語言誤稱「引擎不支援」的通用能力措辭, 如「per-event」「異性友軍」
    # 等概念本身已在各自_note內以中文完整揭露, 不需要另建ENGINE_CAPABILITY_ALIASES別名),
    # 比照proxyNormal/huchen/capture同慣例列入忽略清單。
    "activeWindow", "requireActiveWindow", "allyLock", "requireAllyLock",
    "critUpV0", "rateupV0", "rateupPrepV0",
    # 狀態疊加精修批: 嚴密(赴湯蹈火專屬) —— 純內部偵測旗標(供push_block/pushBlock判斷抵禦
    # conditional例外, 見Unit建構子/apply_effects k=="rigorous"分支), 單一戰法專屬窄機制,
    # 無自然語言對照措辭會被誤稱「引擎不支援」(不像block/dot等基礎原語會被泛稱), 比照
    # huchen/capture同慣例列入忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "rigorous",
    # 批165(禁近似戰役chunk7 pass2): grantRigorous/grantRigorousDur(赴湯蹈火專屬「block與
    # rigorous同一次骰同步授予」內部橋接欄位, 見k=="block"消費端grantRigorous分支) —— 單一
    # 戰法專屬窄機制(技術性內部欄位名, 語意已在k=="block"效果_note內以中文完整揭露), 比照
    # rigorous/activeWindow同慣例列入忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "grantRigorous", "grantRigorousDur",
    # 批140: 剛毅(虛實奇謀專屬)機率性弱體免疫的內部機率鎖定值——blockRate/blockRateScale/
    # blockRateScaleDiv(k=="gangyi"施加瞬間以施放者當下intel算好鎖定, 存入
    # u.gangyiBlockRate/u.gangyi_block_rate, 供gangyiBlocks()/gangyi_blocks()統一查核閘門
    # 消費, 見PER_KIND_FIELDS["gangyi"]已登記), 全庫僅虛實奇謀一筆資料使用此欄位, 單一戰法
    # 專屬窄機制, 無自然語言對照措辭會被誤稱「引擎不支援」(不像amp/mitig/stun等基礎原語會
    # 被泛稱「無此機制」), 比照rigorous/huchen同慣例列入忽略清單而非登記進
    # ENGINE_CAPABILITY_ALIASES。
    "blockRate", "blockRateScale", "blockRateScaleDiv",
    # 批52g: 逐目標機率/具名狀態機率加成(五雷轟頂專屬)+施放者/目標武將名單過濾(太平道法
    # 專屬), 見KNOWN_EFFECT_FIELDS已登記。皆為單一戰法專屬窄機制。
    "ratePerTarget", "rateStatusBonus", "ifCasterNames", "whoNames",
    # 批52h: fireControlled()/fire_controlled()專屬的「速度慢於持有者才觸發」條件(機鑑先識
    # 專屬), 見KNOWN_EFFECT_FIELDS已登記。單一戰法專屬窄機制。
    "onlySlower",
    # 批52h: on:"controlled"(狀態施加反應式事件) —— 刻意不加入ENGINE_CAPABILITY_ALIASES:
    # 目前只支援「機鑑先識」這種窄用場景(持有者反彈同一種控制狀態給隨機敵軍), 並非engine_
    # limitations.md第25節第1類「狀態鏡射/廣播事件」描述的通用「任一單位監聽任一控制狀態
    # 施加」廣播基礎設施(該節仍誠實記錄此為未解決缺口, 見該節「需要新增第四種事件」段落)。
    # 若在此加上泛用別名(如「狀態鏡射」→controlled), 會讓R20誤判engine_limitations.md自身
    # 誠實記錄的「仍未解決」措辭為stale, 造成規則自相矛盾, 故僅登記進忽略清單(維持window
    # 已支援/尚未泛化的現況陳述, 不誤導成「已完全解決」)。
    "controlled",
    # 批52續系列: 主將/副將條件式數值覆寫+屬性縮放閘門, 皆為窄用的效果級旗標, 目前全庫
    # 使用案例稀少(各自1~3筆), 且與已登記的"主將時"(ifLeader布林閘門)概念相近但非同一
    # 欄位, 若強行registered成別名易與ifLeader的別名描述混淆(兩者都會命中"主將"字樣但
    # 修正方式不同: ifLeader是「是否套用」的二元閘門, 這些是「套用哪個數值/是否縮放」的
    # 覆寫式旗標), 暫列入忽略清單, 待未來若有戰法明確用這些欄位家族且需要R20保護時再評估
    # 個別登記別名。
    "coefLeader", "rateLeader", "rateSub", "ifGender", "ifSub",
    "scaleIfLeader", "scaleIfSub", "requireDmg",
    # 批146(重啟檢查chunk2): scaleIfGender——與scaleIfLeader/scaleIfSub同一家族(「僅特定身份
    # 時才套用e.scale縮放」的窄用旗標), 理由同上(暫列入忽略清單, 梳妝擲戟首次使用)。
    "scaleIfGender",
    # 批146(重啟檢查chunk2): bonusStackIfTargetHas({statuses,rate}, 僅k=="amp"+stackKey) ——
    # 江天長焰「若敵軍已處於灼燒或水攻狀態,則有50%機率額外疊加1層」窄用旗標(僅本戰法使用),
    # 無常見的固定中文措辭可登記別名(不同於「單次格擋」/「狀態免疫」等常見泛用描述), 暫列入
    # 忽略清單, 待未來有更多戰法使用同款「若目標已有狀態X,額外機率多觸發一次Y」語意時再評估
    # 個別登記別名。
    "bonusStackIfTargetHas",
    # 批146(重啟檢查chunk2): nIfLeaderIs({names,n})——與coefIfLeaderIs/rateIfLeaderIs同一家族
    # 「若XX統領則採用不同值」, 但覆寫目標人數而非傷害率/係數, 全庫僅無當飛軍使用「若王平統領」
    # 措辭, 暫列入忽略清單(理由同上, 樣本數低)。
    "nIfLeaderIs",
    # 批147(重啟檢查chunk3): selfAmp(preDmgHook專屬旗標, hookKind:"stepMitig"限定) —— 蕙質
    # 蘭心「每層使自身造成和受到傷害降低」單向計數器雙向消費開關, 全庫僅本戰法使用, 無常見固定
    # 中文措辭可登記別名(內部機制切換旗標, 非戰法撰寫者會誤稱「引擎不支援」的自然語言描述),
    # 暫列入忽略清單, 待未來有更多戰法使用同款「同一疊層同時影響雙方向」語意時再評估個別登記。
    "selfAmp",
    # 批147(重啟檢查chunk3): accumScope(overflowStrike專屬旗標, "teamHeal"為目前唯一值) ——
    # 飛熊軍「受我軍全體累計造成治療量影響」切換累計來源(self-only溢出量 vs team-wide總治療
    # 量), 全庫僅本戰法使用「team-wide累計」語意, 理由同上暫列入忽略清單。
    "accumScope",
    # 批52e: 效果級「同回合可多次觸發」旗標(文武雙全專屬場景), 窄用。
    "everyHit",
    # 批52g: dot具名狀態(供ifTargetHas按名稱匹配), 窄用欄位, 非「新能力」語意(dot本身早已
    # 在忽略清單, 具名只是既有dot機制的識別標籤延伸)。
    "dotName",
    # 批52: heal選標「優先兵力最低者」/「共用同一份治療池」, 見既有heal相關_note; 窄用欄位,
    # heal本身已在忽略清單, 這兩者是既有heal選標邏輯的延伸旗標, 非獨立新能力。
    "preferLowest", "sharedPool",
    # 批G: lifestealGiven(倒戈效果量加成, 對稱既有已忽略的healGiven, 見hit()倒戈結算處),
    # 長慮「攻心效果+30%」專屬新增, 與healGiven同性質(窄用的「XGiven」加成族), 比照
    # healBoost/healGiven既有忽略慣例列入, 不另立自然語言別名(避免與healGiven的既有別名
    # 描述混淆, 兩者字面都含「Given」但服務不同結算管線)。
    "lifestealGiven",
    # 批G: extraHit(衝陣專屬k標記字串, 非任何dispatch分支消費的實際k類型, 純供資料辨識,
    # 見equips_parsed.json「衝陣」_note——實際觸發邏輯由e.coef驅動, 走on_deal_eq的coef
    # 直傷派發, 非k派發), 單一裝備專屬窄機制, 無自然語言對照措辭。
    "extraHit",
    # 禁近似令-批L: dmgFromStatus(才辯機捷專屬, k=="amp"限定「只對6種具名dot狀態造成的傷害
    # 生效」跨戰法橫切範圍)/victimIsTgt(先登死士專屬, stealStat受害者精確鎖定反應式事件另一方)/
    # maxStackIfLeaderIs(先登死士專屬, coefLeader/rateLeader家族的maxStack維度變體)——三者皆為
    # 單一或少數戰法專屬窄用欄位(見PER_KIND_FIELDS/KNOWN_EFFECT_FIELDS已登記完整語意), 無
    # 「戰法撰寫者可能誤稱引擎不支援」的通用自然語言對照措辭, 不適合登記進
    # ENGINE_CAPABILITY_ALIASES(該表要求別名描述能對應「原文常見措辭」), 比照上方lifestealGiven/
    # extraHit等同類窄用欄位慣例列入忽略清單。
    "dmgFromStatus", "victimIsTgt", "maxStackIfLeaderIs",
    # 遊戲式戰報UI批(commit 952fa94): actor/etype/stats —— TRACE戰報事件的分類/歸屬中繼資料
    # (見 classifyLogText()/lg() 對 CUR_ACTOR 的封裝、Unit 建構時附加的 stats 快照), 純粹是
    # 「這則戰報事件屬於哪個回合/哪個行動者/分類成哪種UI顯示類別」的內部bookkeeping, 不是戰法
    # JSON會設定的效果欄位、也不是任何戰法撰寫者可能誤稱「引擎不支援」的能力語意(不像
    # amp/mitig/block等是「本文常見措辭對應的機制」)。比照上方_bsNm/statusName/srcName等
    # 既有TRACE/顯示用bookkeeping欄位慣例列入忽略清單, 而非登記進ENGINE_CAPABILITY_ALIASES。
    "actor", "etype", "stats",
    # 行為稽核修復(批M): alwaysOn(剛烈不屈專屬, prep階段對帶t.when戰法的無條件常駐子句
    # 例外套用, 見KNOWN_EFFECT_FIELDS已登記)/dynamicKind(溯江搖櫓專屬, counter反擊傷害類型
    # 動態跟隨來襲攻擊類型, 見PER_KIND_FIELDS["counter"]已登記)——皆為單一戰法目前唯一
    # 使用案例的窄機制, 沒有「戰法撰寫者可能誤稱引擎不支援」的通用自然語言對照措辭(不像
    # ifLeader/主將時那樣是常見措辭), 比照rigorous/huchen/capture等同類窄用欄位慣例列入
    # 忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "alwaysOn", "dynamicKind",
    # 批62: selfSpeedIfLeader/selfSpeedVal/selfSpeedDur(威武並昭k:"enemyLeaderStrike"專屬,
    # 見PER_KIND_FIELDS["enemyLeaderStrike"]已登記)——「若自身為主將,每次判定成功後提升自身
    # X點速度,持續Y回合」單一戰法目前唯一使用案例的窄欄位組合, 沒有「戰法撰寫者可能誤稱引擎
    # 不支援」的通用自然語言對照措辭(judgeCount/rateCompare已在「敵軍主將行動前」別名條目
    # 內文提及, 不重複登記), 比照alwaysOn/dynamicKind等同類窄用欄位慣例列入忽略清單。
    "selfSpeedIfLeader", "selfSpeedVal", "selfSpeedDur",
    # 批77: viaMainFire(眾志成城heal專屬) —— 純粹是「此heal效果與頂層coef共用同一次擲骰」的
    # 內部架構耦合旗標(見apply_effects()/applyEffects() k=="heal"分支heal_only/opt.healOnly
    # 頂端skip+_fire_tactic_exec()/fireTacticExec()新增分支, KNOWN_EFFECT_FIELDS已登記完整
    # 語意), 不是「本文常見措辭對應的機制」——原文從未直接措辭「與傷害段共用同一次擲骰」這種
    # 工程實作細節, 沒有自然語言對照描述會被誤稱「引擎不支援」, 比照alwaysOn/dynamicKind/
    # rigorous等同類窄用架構性旗標慣例列入忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "viaMainFire",
    # 批91: stackTopup(血刃爭鋒onMaxStacks子效果專用, 見PER_KIND_FIELDS前KNOWN_EFFECT_FIELDS
    # 已登記)/lossScaleMax(虎衛軍counter.guardFor分支專用, 見PER_KIND_FIELDS["counter"]已
    # 登記)——皆為單一戰法目前唯一使用案例的窄機制, 是「base+topup共用dtSrc互相覆蓋」/「損兵
    # 縮放傷害」這類工程實作細節的內部旗標, 沒有「戰法撰寫者可能誤稱引擎不支援」的通用自然
    # 語言對照措辭(不像normalOnly/ifLeader那樣是常見措辭), 比照dmgFromStatus/maxStackIfLeaderIs
    # 等同類窄用欄位慣例列入忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "stackTopup", "lossScaleMax",
    # 批105: stageName(effects[]/extraHits[]皆可選填的通用戰報階段名欄位, 見PER_KIND_FIELDS
    # ["dotBurstNow"]/engine.js/sgz.py k=="dotBurstNow"分支+extraHits TRACE行) —— 純粹是
    # 「同一戰法依施放次數/階段在戰報顯示不同名稱」的TRACE/顯示用bookkeeping欄位(水淹七軍
    # 第三次+施放顯示「水淹七軍-軍神」/第四次施放顯示「水淹七軍-決戰」), 不是「本文常見措辭
    # 對應的機制」——原文從未直接措辭「戰報應顯示XX階段名」這種UI呈現細節, 沒有自然語言對照
    # 描述會被誤稱「引擎不支援」, 比照actor/etype/stats等既有TRACE顯示用bookkeeping欄位慣例
    # 列入忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "stageName",
    # 批119工單A: dotBurnPenalty(mitig k專屬companion, {statusName,coef,coefIfLeaderIs},
    # 見PER_KIND_FIELDS["mitig"]已登記) —— 「誰有藤甲兵減傷誰就有灼燒懲罰」單一戰法(藤甲兵)
    # 目前唯一使用案例的窄機制, 是「同一效果物件同步標記受益者+dotSettle()每回合條件式自損」
    # 這類工程實作細節的內部companion欄位, 沒有「戰法撰寫者可能誤稱引擎不支援」的通用自然
    # 語言對照措辭(不像normalOnly/ifLeader那樣是常見措辭), 比照stackTopup/lossScaleMax等
    # 同類窄用欄位慣例列入忽略清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "dotBurnPenalty",
    # 批119工單B: dispel+statMult/statDur/statMaxStack(dispel k專屬companion, 見
    # PER_KIND_FIELDS["dispel"]已登記; stats本身已隨批113的k=="stat"+e["stats"]登記, 不重複
    # 列入) —— 「單擲四效」重構(扶危定傾原4個獨立effects合併為單一dispel效果共用同一次
    # 擲骰)目前唯一使用案例的窄機制, 沒有自然語言對照描述會被誤稱「引擎不支援」, 比照
    # viaMainFire/stackTopup等同類窄用架構性旗標慣例列入忽略清單而非登記進
    # ENGINE_CAPABILITY_ALIASES。
    "statMult", "statDur", "statMaxStack",
    # 批125: stackTo(陷陣突襲k=="stack"專屬companion, 見PER_KIND_FIELDS["stack"]已登記)——
    # 「stack累積份額改重定向到指定加成種類(現行唯一用例chargeup)而非傷害amp」的內部路由
    # 旗標, 沒有「戰法撰寫者可能誤稱引擎不支援」的通用自然語言對照措辭(不像normalOnly/
    # ifLeader那樣是常見措辭), 比照stackTopup/dotBurnPenalty等同類窄用欄位慣例列入忽略
    # 清單而非登記進ENGINE_CAPABILITY_ALIASES。
    "stackTo",
    # 批136工單B: recheckAfterWhen(圍師必闕2段everyRound amp專屬旗標, 見KNOWN_EFFECT_FIELDS
    # 已登記)——純粹是「applyOwnTurnEffects/apply_own_turn_effects內部channel(1)/(6)兩次
    # 呼叫如何分派」的引擎自身時序修補旗標(解決「本戰法自己這回合稍後才會施加的狀態, 需要
    # 讓同一戰法更早執行的everyRound閘門檢查也吃到」這個引擎內部呼叫順序問題), 不是「本文
    # 常見措辭對應的機制」——原文從未直接措辭「同回合內自我施加的狀態需要立即被自己的其他
    # 效果段看見」這種工程實作細節, 沒有自然語言對照描述會被誤稱「引擎不支援」, 比照
    # viaMainFire/stackTo等同類窄用架構性旗標慣例列入忽略清單而非登記進
    # ENGINE_CAPABILITY_ALIASES(觸發後遞減本身的自然語言描述已由triggerDecayRounds承接,
    # 見ENGINE_CAPABILITY_ALIASES「觸發後每回合遞減」條目)。
    "recheckAfterWhen",
    # 批159(禁近似戰役chunk1 pass2): danyangFill(丹陽兵專屬k, 對稱既有danyang_pool系列)/
    # decayPct/mitigPct/mitigPctIfLeaderIs(preDmgHook hookKind:"resourceMitig"專屬內部欄位,
    # 見PER_KIND_FIELDS["preDmgHook"]已登記)——單一戰法(丹陽兵)專屬窄機制, 無自然語言對照
    # 措辭會被誤稱「引擎不支援」(不像consumeOnUse/globalPoolShare/preferAllyName有清楚可
    # 對應的原文常見措辭, 那三者已登記進ENGINE_CAPABILITY_ALIASES), 比照capture/huchen/
    # rigorous等同類窄用機制慣例列入忽略清單。
    "danyangFill", "decayPct", "mitigPct", "mitigPctIfLeaderIs",
}


def _scan_engine_js_tokens(path=ENGINE_JS_PATH):
    """從 docs/engine.js 原始碼自動盤點引擎實際支援的能力 token(半自動偵測的「全自動」那半):
    - k 分派值(k === "xxx" 模式) —— 效果種類全集
    - e.xxx 讀取的效果層級欄位名
    - when.on / guardFor / stackPer 等字面值分派(較細顆粒度的子能力, 如 dealtDamage/leader/cast)
    回傳 set of token 字串。讀不到檔案(理論上不應發生, engine.js 是本庫核心檔案)回傳空集合,
    呼叫端視為「無法盤點」而跳過警示, 不因檔案暫時缺失而誤報。"""
    if not os.path.exists(path):
        return set()
    with open(path, encoding="utf-8") as f:
        src = f.read()
    tokens = set()
    tokens.update(re.findall(r'k\s*===\s*"([a-zA-Z]+)"', src))
    tokens.update(re.findall(r'\be\.([a-zA-Z_][a-zA-Z0-9_]*)', src))
    tokens.update(re.findall(r'\.on\s*===?\s*"([a-zA-Z]+)"', src))
    tokens.update(re.findall(r'guardFor\s*===?\s*"([a-zA-Z]+)"', src))
    tokens.update(re.findall(r'stackPer.*?===?\s*"([a-zA-Z]+)"', src))
    return tokens


def check_r20_capability_drift():
    """R20漂移偵測: engine.js 實際支援(掃描出的token)裡, 有哪些不在 CAPABILITY_INVENTORY_IGNORE
    白名單、且沒有任何 ENGINE_CAPABILITY_ALIASES 別名描述文字提及該 token 字面值——這些是
    「引擎已有能力, 但R20別名表還沒登記, 未來若有戰法用stale說法聲稱不支援會漏抓」的缺口。
    回傳 sorted list of token 字串(供 --selftest 印警告; 不是 lint() 的 violation, 不計入
    全庫違規數, 純粹是給維護者的提醒)。"""
    tokens = _scan_engine_js_tokens()
    if not tokens:
        return []
    alias_text = " ".join(ENGINE_CAPABILITY_ALIASES.values())
    gaps = []
    for tok in sorted(tokens):
        if tok in CAPABILITY_INVENTORY_IGNORE:
            continue
        if tok in alias_text:
            continue
        gaps.append(tok)
    return gaps


R20_WINDOW = 20
R20_AFTER_GAP = 6  # 「能力關鍵字在前、否定語氣詞在後」句型的緊鄰窗口(見下方說明), 比前向窗口窄很多
# 批37 B: 歷史敘述排除 —— 停損決策「已重建/已過期」的解決紀錄註記會複誦舊的stale措辭當歷史
# 引文(如義膽雄心批37註記「批32停損理由『engine無法表達回合奇偶交替條件』已因後續批次補齊
# 能力而過期」), 這是對「已解決狀態」的敘述, 非對目前狀態的斷言, 不應被R20誤咬(與R14的
# HISTORICAL_KW lookback同一設計問題)。判定: alias命中位置前後的上下文窗口內出現「已過期/
# 已重建」等解決性措辭, 視為歷史敘述跳過。
R20_RESOLVED_KW = ("已過期", "過期重建", "已重建", "已解決", "已落地", "落地後應重建", "已因後續", "複核仍成立", "落地前的舊近似")
R20_RESOLVED_LOOKBACK = 40   # alias 之前(涵蓋「批32停損理由「engine無法表達...」句型的引文前導)
R20_RESOLVED_LOOKAHEAD = 40  # alias 之後(涵蓋「...奇偶交替條件, 現簡化為...(可能高估)」已過期重建」這類引文較長的收尾句型)


def check_r20(p, txt):
    violations = []
    for text in _disclosure_texts(p):
        for alias, capability_desc in ENGINE_CAPABILITY_ALIASES.items():
            idx = text.find(alias)
            if idx == -1:
                continue
            # 「否定語氣詞」可能出現在能力關鍵字前方(如「引擎無「單次格擋」原語」)或後方
            # (如「限自身為主將時觸發,引擎無條件判斷」——「主將時」在前,「無條件判斷」這個
            # 否定斷言接在後面, 描述的是「引擎不會判斷這個條件」, 語意上仍是對同一能力的
            # 否定斷言)。批29 A: 原本只查前方20字窗口, 漏掉「能力關鍵字在前、否定語氣詞
            # 在後」的句型(江東猛虎 ifLeader stale 註記即此句型, 逃過批25-28的偵測)。
            #
            # 後向窗口需比前向窄很多且加額外排除條件, 否則會誤傷「能力關鍵字之後接了另一個
            # 帶引號的無關能力名詞, 否定詞其實是在否定那個引號內名詞」的情形(批29實測案例:
            # 挫銳「造成傷害時65%機率完全無法造成傷害」引擎無「攔截傷害」原語——否定的是
            # 「攔截傷害」不是「造成傷害時」; 錦囊妙計「(主將時100%)跳過1回合準備」無對應
            # 原語——否定的是「跳過1回合準備」不是「主將時」)。這兩個假陽性案例的共同特徵:
            # 否定詞與能力關鍵字之間隔了一段較長文字(>6字)且中間出現「」引號標記(暗示否定詞
            # 實際指向引號內的另一個具體名詞, 語法上與能力關鍵字脫鉤)。改用: (a) 緊鄰窗口
            # (<=6字, 江東猛虎真陽性案例間隔僅"觸發,"3字) 且 (b) 窗口內不含「/」引號字元
            # 兩條件皆成立才算後向命中, 排除上述假陽性同時保留真陽性。
            before = text[max(0, idx - R20_WINDOW):idx]
            after_gap = text[idx + len(alias):idx + len(alias) + R20_AFTER_GAP]
            after_hit = (
                any(neg in after_gap for neg in NEGATION_KW)
                and "「" not in after_gap and "」" not in after_gap
            )
            if not any(neg in before for neg in NEGATION_KW) and not after_hit:
                continue
            # 批37 B: 歷史敘述排除(見 R20_RESOLVED_KW 說明) —— alias 前後上下文含「已過期/已重建」
            # 等解決性措辭時, 視為對已解決狀態的歷史引文敘述, 非目前狀態的stale斷言, 跳過。
            resolved_ctx = text[max(0, idx - R20_RESOLVED_LOOKBACK):idx + len(alias) + R20_RESOLVED_LOOKAHEAD]
            if any(kw in resolved_ctx for kw in R20_RESOLVED_KW):
                continue
            violations.append({
                "name": p["nameZh"], "rule": "R20",
                "message": f"揭露文字聲稱引擎不支援「{alias}」, 但引擎已支援: {capability_desc}"
                           f"(stale能力聲明, 應重建或改寫措辭)",
                "evidence": text[:150].strip(),
            })
            break  # 同一則文字只報一次(避免同段落多個別名重複命中洗違規數)
    return violations


# ---------------------------------------------------------------------------
# R21(批26): 點數(flat)誤用 stat.mult —— 原文對某個屬性的加成/降低描述是「點」(固定數值,
# 見 engine_limitations.md 6.3 批12 ModeA 基準)而非「%」(百分比乘算), 但對應 stat 效果仍用
# mult(百分比乘算欄位)而非 add(固定值平加欄位), 且無揭露。
#
# 批12 ModeA 已系統性把「點」語意的戰法從 stat.mult 改成 stat.add, 但批26盲測病因排查
# 發現仍有漏網之魚(奮矛英姿 effects[0]/魚鱗陣 effects[0]): 前者甚至頂層 _note 已聲稱
# "stat.mult→stat.add修正"完成, 但該戰法另一個 stat 效果(同一戰法內, 不同的目標/屬性)
# 仍留著未修的 mult, 形成"聲稱已修但實際只修了一半"的 stale 局面, 比完全沒修更容易被
# 誤認為已解決, 值得長期防線。
#
# 兩種原文語意需要偵測(對應批26實際踩雷的兩種措辭):
#   (a) 「動詞 N[→M] 點 屬性」(動詞在前, 點字明示, 如"降低敵方15點統率")
#   (b) 「屬性 提升/降低等 N[→M]」且緊接著的字元不是 % 也不是 點(裸數值, 無任何單位
#       符號, 如"統率提升27.5→55"——這種寫法在本庫「點」語意戰法中偶爾省略單位字,
#       但绝不会省略 % 符號, 故"緊鄰無%"是可靠的裸點數訊號)。
#
# 低誤報設計: 只在「該屬性緊鄰窗口內完全找不到 %」時才觸發(排除所有正常的百分比乘算
# 戰法, 見批26全庫掃描: 36 筆 stat.mult 候選中僅 2 筆符合此條件, 其餘 34 筆窗口內皆有
# % 符號, 正確使用 mult); mult 效果若同時有 add(理論上不會共存, 但保守判斷)不觸發;
# 已有揭露一律豁免。
# ---------------------------------------------------------------------------
R21_VERB_FIRST_POINT_RE = re.compile(
    rf"(?:提高|提升|增加|降低|減少)\s*\d+(?:\.\d+)?\s*(?:→|~|-)?\s*(?:\d+(?:\.\d+)?)?\s*點\s*({STAT_NAME_ALT})"
)
R21_STAT_FIRST_BARE_RE = re.compile(
    rf"({STAT_NAME_ALT})\s*(?:提高|提升|增加|降低|減少)\s*(\d+(?:\.\d+)?)\s*(?:→|~|-)?\s*(\d+(?:\.\d+)?)?"
)
# 批28 A2: 原用 has_disclosure(p, hit)(該效果任一揭露欄位即豁免, 不論主題), 改主題綁定
# ——本規則docstring自己就記載過"聲稱已修但實際只修了一半"的教訓(奮矛英姿/魚鱗陣), 卻仍
# 用blanket豁免, 是本批A2稽核發現的最諷刺的一個盲點: 揭露文字須提到 mult/add/點數(flat)
# 相關關鍵字才算數, 不能被同一效果上其他無關議題的_note(如R19 dmgType)矇混過關。
R21_POINT_TOPIC_KW = ("mult", "add", "點", "flat", "stat.add", "ModeA")


def check_r21(p, txt):
    violations = []
    effects = p.get("effects", []) or []
    mult_stats = [e for e in effects if e.get("k") == "stat" and e.get("mult") is not None and e.get("add") is None]
    if not mult_stats:
        return violations
    point_attrs = set()
    for block in split_version_blocks(txt):
        for m in R21_VERB_FIRST_POINT_RE.finditer(block):
            point_attrs.add(m.group(1))
        for m in R21_STAT_FIRST_BARE_RE.finditer(block):
            after = block[m.end():m.end() + 3]
            if "%" in after or "點" in after or "点" in after:
                continue  # 有單位符號跟隨(百分比或已明確點字), 非本規則要抓的"裸數值"情形
            point_attrs.add(m.group(1))
    if not point_attrs:
        return violations
    point_stats_k = {STAT_ZH2K.get(name) for name in point_attrs}
    hit = [e for e in mult_stats if e.get("stat") in point_stats_k]
    if not hit:
        return violations
    if _topic_disclosed(p, R21_POINT_TOPIC_KW):
        return violations
    violations.append({
        "name": p["nameZh"], "rule": "R21",
        "message": f"原文屬性描述({'/'.join(sorted(point_attrs))})為「點」(flat)語意(無%符號), 但對應 stat 效果仍用"
                   f" mult(百分比乘算)而非 add(固定值平加), 且無揭露(批12 ModeA 基準: 點數應用stat.add)",
        "evidence": txt[:120].strip(),
    })
    return violations



# ---------------------------------------------------------------------------
# R22(批27 A): dealtDamage 可用而未用 —— 原文含「(自身/自己)造成兵刃/謀略傷害時/後...」描述
# 「自己打人的瞬間」觸發某效果(對比 R17 反應式治療管的是「受到傷害時」=被打視角), 但戰法/
# 效果都沒有 when.on=="dealtDamage"(批27新增原語, 見 engine_limitations.md), 且無「主題
# 相關」揭露(揭露文字須提到 dealtDamage/造成傷害時/反應式等關鍵字; 純舊式「引擎無造成傷害時
# 反應式掛鉤」這類話術本身就是 stale 能力聲明, 落地後應改寫, 見 ENGINE_CAPABILITY_ALIASES
# 註冊, 不算合格豁免)。
#
# 低誤報設計:
# - 只抓「(自身/自己)?造成(兵刃/謀略)?傷害(時|後)」或「每次造成傷害/每次命中」這類明確描述
#   施放者自己造成傷害那一刻觸發的句型, 不含「受到傷害時」(那是 attacked/damaged, 已有機制,
#   見 R17/既有 on_hit_tacs)。
# - 只在該戰法完全沒有任何 dealtDamage 掛鉤(戰法級 t.when.on 或任一效果 e.when.on)時才觸發,
#   已局部落地(如白衣渡江遷移後只剩其中一段)不算違規(避免對「已用新原語但同戰法內其他
#   效果段仍維持既有近似, 且該近似有自己揭露」的正常漸進遷移狀態誤判)。
# - who=="enemy"/"ally"的lifesteal(倒戈)/攻心類效果若已通過既有「造成傷害時按比例回復」
#   常駐機制(u.lifesteals多實例清單, 狀態疊加精修批改走此結構取代前批addbonus("lifesteal")
#   單一標量, 但同樣在hit()内建結算, 非反應式回合輪詢)精確表達, 不算本規則管轄範圍
#   (lifesteal本身就是根據「本次造成的傷害量」由hit()直接結算, 不需要when.on掛鉤; 只有
#   「造成傷害後才附加另一個獨立狀態效果」如disarm/silence/dot/stat疊加等, 才是dealtDamage
#   原語要補的缺口)——用效果k白名單排除純lifesteal戰法降低誤報。
# ---------------------------------------------------------------------------
R22_DEALT_DMG_RE = re.compile(r"(?:自身|自己)?造成(?:的)?(?:兵刃|謀略)?(?:傷害|攻擊)(?:時|後)|每次(?:造成|命中)")
R22_ATTACKED_EXCLUDE_RE = re.compile(r"受到[^。；;，,]{0,6}(?:傷害|攻擊)(?:時|後)")
R22_TOPIC_KW = ("dealtDamage", "造成傷害時", "造成傷害後", "反應式", "on_deal")
R22_LIFESTEAL_ONLY_KINDS = {"lifesteal"}
# 「倒戈」是本庫對 lifesteal(hit()內建按傷害量比例回復機制, 非反應式回合輪詢)的固定措辭,
# 該子句本身即使命中「造成XX傷害時」句型也不算 R22 缺口(見上方規則說明); 逐子句排除(而非
# 整戰法排除), 避免像魯莽(倒戈+獨立的insight效果同戰法共存)這種「戰法內有lifesteal也有其他
# 效果, 但lifesteal那一句本身已被正確建模」被誤判。
# 批28 A2: 「看破」(pierce, 無視目標減傷比例/統率智力等) 與 lifesteal 同一類——sgz.py
# hit()結算時 src.addbonus("pierce") 在計算減傷公式當下直接讀取(見 mit = ... * (1-pierce
# 比例)), 是「每次造成傷害時都會自動套用」的內建機制, 非需要when.on掛鉤的反應式觸發, 故
# 「造成傷害時無視...受傷降低效果/統率和智力」這類描述pierce天生機制的子句同樣排除(威武並昭
# /虎痴皆為此案例, 後者措辭是「無視目標的統率和智力」不含「看破」字面但語意相同, 用「無視」
# 關鍵字涵蓋)。「攻心」是本庫對lifesteal的另一固定措辭(與「倒戈」同義, 見經天緯地原文自我
# 定義「攻心(造成謀略傷害時,恢復自身基於傷害量的一定兵力)」), 同樣排除(校勝帷幄案例)。
R22_LIFESTEAL_CLAUSE_KW = ("倒戈", "看破", "無視", "攻心")


def check_r22(p, txt):
    violations = []
    effects = p.get("effects", []) or []
    if not effects:
        return violations
    # 已有 dealtDamage 掛鉤(戰法級或任一效果級)即視為已用新原語, 不論是否還有其他近似效果段
    if (p.get("when") or {}).get("on") == "dealtDamage":
        return violations
    if any((e.get("when") or {}).get("on") == "dealtDamage" for e in effects):
        return violations
    # 批28 A2: 只掃「最新版本區塊」(見 split_version_blocks 說明: 多版本公告文字以 ' / ' 串接,
    # 慣例上第一個區塊是最新更新, 之後才是歷史舊版/原始版本)——舊版本的機制敘述可能與目前
    # parsed 資料(對應最新版本)完全不同(如青州兵: 舊版"部隊造成傷害時..."已被2021重做版的
    # "受到普通攻擊時反擊"完全取代), 若逐一核對所有歷史版本區塊, 會對著已經不存在的舊機制
    # 誤判「缺口」。R22是較新規則(批27), 選擇只信任最新區塊, 避免此類版本混淆假陽性。
    newest_block = split_version_blocks(txt)[0]
    for clause in split_clauses(newest_block):
        if any(kw in clause for kw in R22_LIFESTEAL_CLAUSE_KW):
            continue  # 該子句描述的是倒戈(lifesteal), 已由 hit() 內建機制精確表達, 非本規則管轄
        if R22_ATTACKED_EXCLUDE_RE.search(clause) and not R22_DEALT_DMG_RE.search(clause.replace("受到", "", 1)):
            continue  # 純「受到傷害時」(被打視角, 已有 attacked/damaged 機制), 非本規則管轄
        m = R22_DEALT_DMG_RE.search(clause)
        if not m:
            continue
        if _topic_disclosed(p, R22_TOPIC_KW):
            return violations
        violations.append({
            "name": p["nameZh"], "rule": "R22",
            "message": f"原文「{m.group(0)}」描述自身造成傷害時/後觸發(反應式), 但戰法/效果皆無"
                       " when.on==\"dealtDamage\"(批27新增原語)且無揭露",
            "evidence": clause.strip()[:120],
        })
        break
    return violations


# ---------------------------------------------------------------------------
# R23(批32): 奇偶交替塌縮 —— 原文含「奇數回合...偶數回合...」/「單數回合...雙數回合...」/
# 「奇偶交替」等明確互斥切分回合的措辭, 但戰法/效果皆無 when.parity(批16已支援, 見武鋒陣/
# 垂心萬物既有 precedent, engine_limitations.md 第24節), 且無「主題相關」揭露(揭露文字須
# 提到 parity/奇偶/交替 等關鍵字, 純「機制簡化為同時生效」這類舊措辭若沒點出parity原語
# 本身存在與否, 仍應被抓——因為這代表尚未升級成精確when.parity建模, 而非刻意的已知取捨)。
#
# 低誤報設計:
# - 只抓「奇數回合」+「偶數回合」同時出現(或「單數回合」+「雙數回合」)的明確互斥切分句型,
#   不對單獨出現「第N回合」(那是R16管轄的單點爆發)或「每回合」(常駐)誤判。
# - 版本區塊感知(split_version_blocks): 只在含兩個關鍵詞的版本區塊內核對, 避免跨版本誤配
#   (如舊版只有奇數回合機制、新版改成每回合, 不應該對著舊版文字誤判新版資料缺parity)。
# - 揭露豁免要求主題相關關鍵字(parity/奇偶/交替/單數/雙數), 避免無關舊揭露(如純疊層近似
#   說明)頂替掉真正的奇偶塌縮問題。
# ---------------------------------------------------------------------------
R23_ODD_KW = ("奇數回合", "單數回合")
R23_EVEN_KW = ("偶數回合", "雙數回合")
R23_ALT_KW = ("奇偶交替", "奇偶輪替")
R23_PARITY_TOPIC_KW = ("parity", "奇偶", "交替", "單數", "雙數", "奇數回合", "偶數回合")


def _has_parity_when(obj):
    return (obj.get("when") or {}).get("parity") in ("odd", "even")


def check_r23(p, txt):
    violations = []
    for block in split_version_blocks(txt):
        has_odd = any(kw in block for kw in R23_ODD_KW)
        has_even = any(kw in block for kw in R23_EVEN_KW)
        has_alt = any(kw in block for kw in R23_ALT_KW)
        if not ((has_odd and has_even) or has_alt):
            continue
        # 戰法頂層或任一效果帶 when.parity 即視為已精確表達, 不論是否仍有其他效果段未升級
        # (漸進遷移中的部分落地不算違規, 比照 R22/R17 對「已局部落地」的寬容慣例)。
        if _has_parity_when(p):
            return violations
        if any(_has_parity_when(e) for e in (p.get("effects") or [])):
            return violations
        if _topic_disclosed(p, R23_PARITY_TOPIC_KW):
            return violations
        kw_hit = next((kw for kw in R23_ODD_KW + R23_EVEN_KW + R23_ALT_KW if kw in block), "")
        violations.append({
            "name": p["nameZh"], "rule": "R23",
            "message": f"原文含「{kw_hit}」等奇偶回合交替互斥措辭, 但戰法/效果皆無 when.parity"
                       "(批16已支援, 見武鋒陣/垂心萬物既有用法)且無主題相關揭露, 疑似奇偶兩組"
                       "效果被無條件同時套用(塌縮成常駐雙倍生效, 而非各自單回合互斥觸發)",
            "evidence": block.strip()[:150],
        })
        break
    return violations


# ---------------------------------------------------------------------------
# R24(批32): 虛弱誤建暈眩 —— 原文明確寫「虛弱」且附帶「(無法造成傷害)」註解(本庫對「虛弱」
# 一詞的固定官方定義: 只封鎖傷害輸出, 不影響行動/其他效果觸發), 但落地效果用了 k=="stun"
# (震懾, 整回合鎖死該單位一切行動, 見 sgz.py/engine.js `if u.stun: continue` 全禁機制,
# 威力遠大於虛弱), 且無「主題相關」揭露(揭露文字須提到虛弱/amp:-1/無法造成傷害 等關鍵字,
# 且揭露內容須點出「非stun」或「非全禁」等語意, 純粹複誦原文機率數字不算數——那只是說明
# 機率為何, 沒有承認stun本身就是錯誤的機制替換)。
#
# 慣例: 「虛弱(無法造成傷害)」= amp(val:-1, 對 who="enemy" 走 mitig 分支全額封鎖傷害輸出,
# 見批23乘敵不虞既有慣例), 不得升格用 stun(全面控制)頂替。
#
# 低誤報設計:
# - 只抓「虛弱」緊鄰「(無法造成傷害)」或「無法造成傷害」註解的措辭(排除純「虛弱」二字被
#   用在其他無關語意的情形, 全庫核對後確認本詞固定伴隨此註解使用, 無需額外排除表)。
# - 只在該戰法確實用了 k=="stun" 效果時才觸發(若已正確改用 amp/mitig, 自然不會誤報)。
# - 揭露豁免要求主題相關關鍵字, 且不接受「控制無法折值,保守單建」這類只解釋機率處理方式、
#   完全未提及stun本身是否合適的舊措辭頂替(見仁德載世批28遺留案例, 即本規則設計初衷)。
# ---------------------------------------------------------------------------
R24_WEAK_RE = re.compile(r"虛弱(?:（|\()\s*無法造成傷害\s*(?:）|\))|虛弱[^。；;]{0,10}無法造成傷害")
# 刻意不用裸「虛弱」/「無法造成傷害」當豁免關鍵字——這兩詞是原文本身就會出現的固定描述,
# 任何複誦原文機率數字的舊_note(如"虛弱5-10%機率/回合")都會天然包含這些字, 卻完全沒有
# 承認「用了stun而非amp是錯誤機制替換」這件事(見仁德載世批28遺留案例, 本規則設計初衷)。
# 只接受明確點出「stun/amp/全禁/震懾」等機制層級對比詞彙的揭露, 才算真正承認了問題所在。
R24_TOPIC_KW = ("amp:-1", "amp(val:-1)", "非stun", "非全禁", "並非震懾", "不封鎖行動",
                "stun過重", "stun過度", "误用stun", "誤用stun", "不應用stun", "應為amp",
                # 批125查證(南蠻渠魁): data/tactics.json的effectText是「多版本更新日誌串接
                # 成單一字串」格式(如"2022→09→28 更新（增強）/ ... / 2021→04→28 更新（增強）
                # / ... / 原始版本 / ..."), R24_WEAK_RE對全字串做子字串搜尋, 會命中任何一段
                # (含已被較新版本取代的舊段落)裡出現的「虛弱(無法造成傷害)」措辭, 即使最新
                # (字串最前面, 日期最大)那一段實際寫的是別的機制詞——南蠻渠魁即此類個案:
                # 最新版(2022-09-28)明文「自身受到7次普攻後進入1回合震懾狀態」, 「虛弱(無法
                # 造成傷害)」措辭只存在於被取代的2021/2020/原始版本段落。此為R24原始設計未
                # 考慮到的假陽性類別(關鍵字命中的是「歷史上曾經如此, 但已被最新版本覆蓋」的
                # 文字, 而非「現行文本」), 與R14的HISTORICAL_KW時序前後文判斷是同一類問題但
                # 場景不同(R14認的是同一份文字內「原/舊/取代」等時態詞, 這裡認的是「多版本
                # 日誌本身結構性地把舊版文字保留在較新版之後」)。新增此關鍵字供逐筆核實過
                # 「現行(最新日期)版本用的就是這個機制, 不是舊版」的個案使用, 而非籠統豁免。
                "最新版本震懾")


def check_r24(p, txt):
    violations = []
    if not R24_WEAK_RE.search(txt):
        return violations
    stuns = [e for e in (p.get("effects") or []) if e.get("k") == "stun"]
    if not stuns:
        return violations
    # 批37 A: 只有單一stun候選時才能明確scope到該效果(多個stun時無法判斷"虛弱"對應哪一個,
    # 保守維持戰法級掃描, 與R19/R1的"窄化不到單一效果時退回舊行為"慣例一致)。
    scope_effect = stuns[0] if len(stuns) == 1 else None
    if _topic_disclosed(p, R24_TOPIC_KW, effect=scope_effect):
        return violations
    violations.append({
        "name": p["nameZh"], "rule": "R24",
        "message": "原文「虛弱(無法造成傷害)」只封鎖傷害輸出(慣例對應 amp(val:-1)), 但落地用了"
                   " k=\"stun\"(震懾, 全禁一切行動, 威力遠大於虛弱)且無主題相關揭露, 屬機制"
                   "替換錯誤(非近似, 是錯誤的debuff類型置換)",
        "evidence": txt[:100].strip(),
    })
    return violations


# ---------------------------------------------------------------------------
# R25(批32): 傷害宣告零輸出 —— 原文明說「造成兵刃攻擊/傷害」「謀略傷害」「兵刃/謀略攻擊」
# 但戰法頂層 t.coef==0 且無 extraHits 傷害段、無 choices 傷害分支、無其他效果(dot等)承載
# 傷害輸出, 導致該戰法完全零輸出(引擎 `if (t.coef)` 為false時整段主傷害呼叫被跳過, 見
# engine.js/sgz.py fight() 主迴圈), 且無「主題相關」揭露(揭露文字須提到coef/傷害/輸出等
# 關鍵字說明為何缺傷害段, 純粹描述其他機制的舊揭露不算數, 見短兵相接批28遺留案例)。
#
# 低誤報設計:
# - 只抓「(對|向)...造成(一次)?(兵刃|謀略)?(攻擊|傷害)」或「(再次)?發起(一次)?(兵刃|謀略)?
#   攻擊」這類明確宣告「本戰法對目標輸出一次傷害」的句型(要求「對/向」介詞+目標, 或「發起」
#   動詞), 排除兩類常見假陽性:
#   (1)「無法造成傷害」(虛弱類負面狀態描述, 已由R24/R11管轄, 不是本戰法自己要輸出傷害);
#   (2)「使(自己/自身/我軍主將/...)造成的?(兵刃)?傷害提高/提升/降低/增加」(這是amp增傷/
#      減傷描述, "造成傷害"是被修飾的受詞而非本戰法直接輸出的傷害宣告, 如乘勝長驅"使自身
#      造成傷害提高5.5%"、長驅直入"使自己造成兵刃傷害提升7.5%"、威武並昭"造成傷害時無視
#      目標降低效果"(看破/ignoreMitig機制, 批157由pierce改名, 見R43) 皆屬此類, 全庫核對後確認此排除不影響真正的零輸出案例)。
# - 若戰法已有 extraHits 且其中至少一段有 coef>0(傷害由額外段承載, 如屠几上肉的雙段結構),
#   或有 choices 且其中至少一分支的 effects 含傷害段, 皆視為已建模(承載管道不同, 非零輸出),
#   不算違規。
# - 若 effects 內含 dot(持續傷害)且 dot.coef>0, 視為傷害輸出已由DoT段精確承載(如熯天熾地
#   的火攻+灼燒, 主段coef本身有值, 不觸發本規則; 但也涵蓋"coef==0純DoT輸出"的合法設計),
#   不算違規。
# - 版本區塊感知: 只在含「造成傷害」措辭的版本區塊內核對。
# ---------------------------------------------------------------------------
R25_DEAL_DMG_RE = re.compile(r"(?:對|向)[^。；;，,]{0,12}造成(?:一次)?(?:兵刃|謀略)?(?:攻擊|傷害)|"
                             r"(?:再次)?發起(?:一次)?(?:兵刃|謀略)?(?:攻擊|傷害)")
R25_NO_DMG_EXCLUDE_RE = re.compile(r"無法造成傷害")
R25_AMP_EXCLUDE_RE = re.compile(r"造成(?:的)?(?:兵刃|謀略)?傷害(?:時|後)?\s*(?:提高|提升|降低|增加|減少)")
R25_TOPIC_KW = ("coef", "傷害", "輸出", "傷害段")


def _extra_hits_has_damage(p):
    for eh in p.get("extraHits") or []:
        if (eh.get("coef") or 0) > 0:
            return True
    return False


def _choices_has_damage(p):
    for ch in p.get("choices") or []:
        for e in ch.get("effects") or []:
            if e.get("k") == "dot" and (e.get("coef") or 0) > 0:
                return True
        if (ch.get("coef") or 0) > 0:
            return True
    return False


def _dot_has_damage(p):
    return any(e.get("k") == "dot" and (e.get("coef") or 0) > 0 for e in (p.get("effects") or []))


def _counter_has_damage(p):
    # 批H0(R25補遺): counter(反擊)效果自帶獨立 coef, 承載「受到普通攻擊時對攻擊者造成傷害」
    # 這類反應式傷害宣告(如還擊/千里走單騎/古之惡來等 8 筆全庫既有案例, top coef=0 為設計常態
    # ——傷害走 counter 段而非戰法主段), 與 dot/extraHits/choices 同屬「傷害由其他承載管道
    # 表達, 非零輸出」的合法設計, 應計入白名單, 否則任何原文用「對攻擊者造成傷害」措辭且無
    # 其他傷害段的 counter-only 戰法都會被 R25 誤判(還擊即實例)。
    return any(e.get("k") == "counter" and (e.get("coef") or 0) > 0 for e in (p.get("effects") or []))


def check_r25(p, txt):
    violations = []
    if (p.get("coef") or 0) > 0:
        return violations
    if _extra_hits_has_damage(p) or _choices_has_damage(p) or _dot_has_damage(p) or _counter_has_damage(p):
        return violations
    for block in split_version_blocks(txt):
        # 逐子句核對, 排除「無法造成傷害」(虛弱類負面狀態措辭, 非本戰法自身傷害輸出宣告)
        for clause in split_clauses(block):
            if R25_AMP_EXCLUDE_RE.search(clause):
                continue  # 「使...造成傷害提高/提升」是amp增傷描述, 非本戰法自身傷害宣告
            clause_no_neg = R25_NO_DMG_EXCLUDE_RE.sub("", clause)
            m = R25_DEAL_DMG_RE.search(clause_no_neg)
            if not m:
                continue
            if _topic_disclosed(p, R25_TOPIC_KW):
                return violations
            violations.append({
                "name": p["nameZh"], "rule": "R25",
                "message": f"原文「{m.group(0)}」明說造成兵刃/謀略攻擊或傷害, 但戰法 coef=0 且無"
                           "extraHits/choices/dot 等其他傷害承載段, 且無主題相關揭露, 核心傷害"
                           "輸出完全掛零(引擎 `if(t.coef)` 為false時整段跳過)",
                "evidence": clause.strip()[:120],
            })
            break
        if violations:
            break
    return violations


# ---------------------------------------------------------------------------
# R26(批39 B): 「若/由 XX統領」揭露一致性防線 —— 原文含「若/由 <特定武將>統領」的條件式加成
# 措辭(西涼鐵騎/虎豹騎/大戟士/無當飛軍/虎衛軍/陷陣營/錦帆軍等12筆既有precedent, 全庫核對
# 後其中4筆丹陽兵/白毦兵/白馬義從/先登死士完全漏揭露, 見批39任務背景), 但該戰法既無
# leaderBonus(唯一已知可精確建模此類條件的原語, 見虎豹騎曹純特例, k===\"chargeup\"專屬硬編碼
# 力²公式)、也沒有任何提到「統領」字面的揭露文字(_todo/_note/_note2/_note_self/_approx,
# 戰法級或效果級皆可, 見 _topic_disclosed(effect=None) 全文掃描), 視為「條件加成完全被
# 沉默丟棄」的違規。
#
# 低誤報設計:
# - 只抓「若<1~8字任意武將名>統領」或「由<1~8字任意武將名>統領」句型(排除純泛稱如「若統領
#   為蠻族」這類陣營條件, 非特定武將——見象兵批39 A, 那是另一種完全不同的缺口(陣營計數),
#   不屬本規則管轄範圍, 用排除詞「陣營」「蠻族」「異族」「同族」濾掉泛稱條件, 只保留「統領」
#   前緊鄰疑似人名的具體武將條件)。
# - leaderBonus(戰法級或任一效果級)存在即視為已妥善建模(不論是否為「該筆」特定武將, 因
#   leaderBonus本身是為此類條件而生的專屬機制, 已使用即非沉默省略), 不算違規。
# - 揭露判定用 _topic_disclosed(p, R26_TOPIC_KW, effect=None)(戰法整體層級掃描, 而非批37
#   效果級精準化——「統領」條件通常修飾整個戰法的某個數值調整, 不對應單一固定的k類別, 故
#   採 R3/R5/R8/R16/R20 同慣例的戰法級全文掃描, 非R13/R25式效果級窄化)。
# - 版本區塊感知: 只在含「統領」措辭的版本區塊內核對(比照R22慣例只信任最新區塊, 避免舊版本
#   已被取代的統領條件描述誤判為當前版本缺口)。
# ---------------------------------------------------------------------------
R26_LEADER_COND_RE = re.compile(r"[若由][^。；;，,]{0,8}統領")
R26_FACTION_EXCLUDE_RE = re.compile(r"陣營|蠻族|異族|同族|漢族|善戰|統領為")
R26_TOPIC_KW = ("統領", "leaderBonus")


def check_r26(p, txt):
    violations = []
    if _has_leader_bonus(p):
        return violations
    for block in split_version_blocks(txt):
        for clause in split_clauses(block):
            m = R26_LEADER_COND_RE.search(clause)
            if not m or R26_FACTION_EXCLUDE_RE.search(clause):
                continue
            if _topic_disclosed(p, R26_TOPIC_KW):
                return violations
            violations.append({
                "name": p["nameZh"], "rule": "R26",
                "message": f"原文「{m.group(0)}」為特定武將統領條件式加成, 但戰法/效果皆無"
                           "leaderBonus(批26原語, 目前唯一已知可建模此類條件的機制)且無提及"
                           "「統領」的揭露文字, 條件加成完全被沉默省略",
                "evidence": clause.strip()[:120],
            })
            break
        if violations:
            break
    return violations


def _has_leader_bonus(p):
    if p.get("leaderBonus"):
        return True
    # 批134: 頂層 coefIfLeaderIs({names,coef}) —— charge型戰法主coef「若XX統領」覆寫機制
    # (對稱既有 dotBurnPenalty.coefIfLeaderIs companion, 但這裡是戰法頂層, 見_fire_charge_once/
    # fireChargeOnce消費端), 解煩衛「若韓當統領, 傷害率提升至36%→72%」首次於頂層使用, 同屬
    # 已建模機制, 不算沉默省略。
    if p.get("coefIfLeaderIs"):
        return True
    if any(e.get("leaderBonus") for e in (p.get("effects") or [])):
        return True
    # 禁近似令-批L: ifLeaderIs(批44)/maxStackIfLeaderIs(批L)同屬「若XX統領」條件式加成的
    # 已建模機制(對稱既有leaderBonus, 只是換了不同的套用維度——ifLeaderIs是條件閘門本身,
    # maxStackIfLeaderIs是maxStack維度的覆寫式讀取), 具備任一者即視為已妥善建模, 不算沉默
    # 省略。R26自批39建立時leaderBonus是唯一機制, 批44新增ifLeaderIs時未同步更新此函式(對8筆
    # TROOP家族實務上未現形, 因那批戰法的_note文字恰好也都提及「統領」二字, 靠_topic_disclosed
    # 文字路徑消音, 非靠本函式), 先登死士(本批maxStackIfLeaderIs)首次真正踩中此登記缺口
    # (對稱R20漂移偵測「新原語需同步更新既有規則的已解決判定」精神), 本次一併補齊ifLeaderIs
    # 承認, 徹底解決而非只消音本筆。
    return any(e.get("ifLeaderIs") or e.get("maxStackIfLeaderIs") for e in (p.get("effects") or []))


# ---------------------------------------------------------------------------
# R27(批41): 主將身份揭露一致性防線 —— 原文含「自身為主將時/若為主將/若自身為主將/
# 若我軍主將」的施放者身份條件式加成措辭(全庫40餘筆含此類措辭, 見批41任務背景), 但戰法
# 整體既無 ifLeader(批26原語, 效果級「施放者須為隊伍主將」布林閘門)、也無 leaderBonus
# (R26管轄的另一種「特定武將統領」條件, 語意不同但同樣可能承載主將相關條件)、且無任何
# 提及「主將/leader/ifLeader」字面的揭露文字(_todo/_note/_note2/_note_self/_approx,
# 戰法級全文掃描, 效果級無法窄化——原因見下方「掃描範圍」說明), 視為「主將身份條件式
# 加成被沉默省略」的違規。
#
# 掃描範圍(戰法級而非批37效果級窄化): 「自身為主將時」條件通常修飾整句效果描述中的某個
# 數值(如「基礎值提升至X」「機率提升至Y」「傷害率提升至Z」), 不對應單一固定k類別(可能是
# amp/mitig/stat/stack/dot任一種, 甚至像奉令平虜完全落在effects=[]的未建模範圍裡), 故比照
# R3/R5/R8/R16/R20/R26同慣例採 _topic_disclosed(p, keywords, effect=None) 戰法整體層級
# 掃描, 不做R13/R25式效果級精準化。
#
# 低誤報設計:
# - 修復方式不強制要求ifLeader欄位本身——若原文是「基礎值A, 主將時提升至B」這種對既有
#   機率/數值的縮放(非新增獨立效果段), ifLeader二元閘門無法精確表達(同engine_limitations.md
#   第9節「觸發機率的按施放者身份條件縮放」缺口, 見仁德載世R24precedent), 此時補一則提及
#   「主將」字面的_todo誠實揭露即可豁免, 不強制修欄位; 若原文是「基礎值A(無條件)+主將時
#   額外加成到B」這種可拆分成「基礎段+ifLeader top-up差額段」的複合效果(見水淹七軍批37 B
#   precedent: 基礎dot 0.96無條件+差額dot 0.12僅ifLeader), 則應比照該precedent用兩段
#   同k效果(基礎+top-up)精確建模。兩種修法本規則皆不強制擇一, 只要求「不可沉默省略」。
# - 排除「分擔效果無效」等否定句型(校勝帷幄「自身為主將時分擔效果無效」是主將時*關閉*
#   某效果, 非新增加成, 語意方向相反, 但實務上這類戰法通常仍會在其他地方留下「主將」
#   相關揭露, 由_topic_disclosed戰法級掃描天然涵蓋, 不需要額外正則排除——保留此註解供
#   未來若出現真正只靠這條排除才能通過的案例時參考)。
# - 版本區塊感知(split_version_blocks): 只在含匹配的版本區塊內核對, 避免跨版本誤配
#   (比照R22/R26慣例)。
# ---------------------------------------------------------------------------
R27_LEADER_COND_RE = re.compile(r"自身為主將時|若自身為主將|自身若為主將|若為主將|若我軍主將")
R27_TOPIC_KW = ("主將", "ifLeader", "leader", "leaderBonus")


def _has_if_leader(p):
    # 批125: 頂層 rateLeader/coefLeader/coefWhenLeader/whenLeader 亦為「自身為主將時」已建模
    # (火神英風 rateLeader、燕人咆哮 whenLeader+coefWhenLeader 等), 不應被 R26/R27 誤判沉默。
    if p.get("ifLeader") or p.get("rateLeader") is not None or p.get("coefLeader") is not None \
            or p.get("coefWhenLeader") is not None or p.get("whenLeader"):
        return True
    for e in p.get("effects") or []:
        if e.get("ifLeader") or e.get("rateLeader") is not None:
            return True
    for eh in p.get("extraHits") or []:
        if eh.get("ifLeader"):
            return True
    for ch in p.get("choices") or []:
        if ch.get("ifLeader"):
            return True
        for e in ch.get("effects") or []:
            if e.get("ifLeader"):
                return True
    return False


def check_r27(p, txt):
    violations = []
    if _has_if_leader(p) or _has_leader_bonus(p):
        return violations
    for block in split_version_blocks(txt):
        for clause in split_clauses(block):
            m = R27_LEADER_COND_RE.search(clause)
            if not m:
                continue
            if _topic_disclosed(p, R27_TOPIC_KW):
                return violations
            violations.append({
                "name": p["nameZh"], "rule": "R27",
                "message": f"原文「{m.group(0)}」為施放者主將身份條件式加成, 但戰法/效果皆無"
                           "ifLeader(批26原語)/leaderBonus, 且無提及「主將/leader」的揭露"
                           "文字, 主將身份加成完全被沉默省略",
                "evidence": clause.strip()[:120],
            })
            break
        if violations:
            break
    return violations


# ---------------------------------------------------------------------------
# R28(批41): 數值一致性抽查 —— 原文明確宣告「傷害率X%→Y%」「治療率X%→Y%」的滿級值Y, 與
# 對應 parsed coef(×100)比對, 偏差>5%且無揭露解釋(EV折算/機率折入/版本分支/取滿級值等)
# 視為違規(見批41任務背景: 錦帆軍coef方向搞反是本規則的直接觸發案例)。
#
# 設計取捨(寧缺勿濫優先於覆蓋率, 見任務指示"假陽性寧缺勿濫,參考R25方法論"):
# - 本規則對「一個宣告↔一個coef欄位」的精確配對要求極高信心才觸發: 只在同一版本區塊內
#   「傷害率宣告數」與「戰法內dmg類coef欄位數」相等(=1:1可嚴格排序配對)時才比較, 或
#   「治療率宣告數」與「heal類coef欄位數」相等時才比較。多段宣告(如百步穿楊兩個傷害率
#   子句對應兩個不同coef欄位)因為「宣告在文字裡的順序」與「coef欄位在JSON裡的收錄順序」
#   未必一致(順序配對曾在此規則的前期試跑中產生大量假陽性, 见battle41 scratchpad試跑
#   記錄), 沒有可靠的通用配對演算法, 保守跳過(不判定, 比照R1/R13"窄化不到單一效果時
#   退回不判定"的既有慣例, 只是本規則退回的是「不觸發」而非「戰法級掃描」)。
# - 每個戰法只在「唯一dmg段」或「唯一heal段」的簡單情形下比較, 大幅降低誤配風險。
# - 揭露豁免用兩層判定: (1) 主題關鍵字(EV/折算/期望/近似/取滿級值/版本/分支/機率折入/
#   輪替/EV折算), 或 (2) 揭露文字內逐字出現該宣告的百分比字串(如"222%"或"128%→256%"的
#   任一段數字), 因為維護者慣例常直接把原文百分比抄進_note裡說明折算來源(如"折算0.535×
#   1.0≈0.54(原coef 1.0=每回合必觸發, 高估約1.9×)"), 逐字比對比關鍵字更精確不會誤判。
#   兩者任一命中即豁免(戰法級 _topic_disclosed 全文掃描, 比照R20/R26慣例)。
# - 版本區塊感知(split_version_blocks): 只用「含宣告」的第一個版本區塊(比照R2/R22慣例),
#   避免跨版本誤配。
# ---------------------------------------------------------------------------
R28_DMG_RE = re.compile(r"傷害率\s*(\d+(?:\.\d+)?)\s*%?\s*(?:→|~|-)?\s*(\d+(?:\.\d+)?)?\s*%")
R28_HEAL_RE = re.compile(r"治療率\s*(\d+(?:\.\d+)?)\s*%?\s*(?:→|~|-)?\s*(\d+(?:\.\d+)?)?\s*%")
R28_TOPIC_KW = ("EV", "折算", "期望", "近似", "取滿級值", "版本", "分支", "機率折入", "輪替",
                "折半", "高估", "低估")
R28_TOLERANCE = 0.05


def _r28_dmg_coefs(p):
    """收集戰法內「傷害類」coef欄位(非heal), 回傳list of (label, value)。只收頂層+
    effects(排除k==heal)+extraHits+choices(含choices.effects, 排除k==heal), 與R25/R13
    既有「傷害承載段」認定範圍一致(見_extra_hits_has_damage/_choices_has_damage)。"""
    out = []
    if p.get("coef"):
        out.append(("top.coef", p["coef"]))
    for e in p.get("effects") or []:
        if e.get("k") != "heal" and e.get("coef"):
            out.append((f'effects.{e.get("k")}.coef', e["coef"]))
    for eh in p.get("extraHits") or []:
        if eh.get("coef"):
            out.append(("extraHits.coef", eh["coef"]))
    for ch in p.get("choices") or []:
        if ch.get("coef"):
            out.append(("choices.coef", ch["coef"]))
        for e in ch.get("effects") or []:
            if e.get("k") != "heal" and e.get("coef"):
                out.append((f'choices.effects.{e.get("k")}.coef', e["coef"]))
    return out


def _r28_heal_coefs(p):
    """收集戰法內 k==heal 的 coef 欄位, 回傳 list of (label, value)。"""
    out = []
    for e in p.get("effects") or []:
        if e.get("k") == "heal" and e.get("coef") is not None:
            out.append(("effects.heal.coef", e["coef"]))
    for ch in p.get("choices") or []:
        for e in ch.get("effects") or []:
            if e.get("k") == "heal" and e.get("coef") is not None:
                out.append(("choices.effects.heal.coef", e["coef"]))
    return out


def _r28_topic_disclosed(p, pct_strs):
    """R28專屬揭露判定: 主題關鍵字 或 宣告的百分比字串逐字出現在揭露文字中, 任一命中即豁免。"""
    texts = _disclosure_texts(p)
    for txt in texts:
        if any(kw in txt for kw in R28_TOPIC_KW):
            return True
        if any(pct in txt for pct in pct_strs if pct):
            return True
    return False


def check_r28(p, txt):
    violations = []
    dmg_coefs = _r28_dmg_coefs(p)
    heal_coefs = _r28_heal_coefs(p)
    if not dmg_coefs and not heal_coefs:
        return violations
    for block in split_version_blocks(txt):
        dmg_matches = list(R28_DMG_RE.finditer(block))
        heal_matches = list(R28_HEAL_RE.finditer(block))
        if not dmg_matches and not heal_matches:
            continue
        # 傷害率: 只在「宣告恰好1筆」且「dmg類coef欄位恰好1筆」時比較(見上方設計取捨)
        if len(dmg_matches) == 1 and len(dmg_coefs) == 1:
            m = dmg_matches[0]
            hi = m.group(2) or m.group(1)
            val = round(float(hi) / 100, 4)
            label, cval = dmg_coefs[0]
            if abs(cval - val) > R28_TOLERANCE * max(val, 0.01):
                pct_strs = [m.group(1) + "%", (m.group(2) or "") + "%", m.group(0)]
                if not _r28_topic_disclosed(p, pct_strs):
                    violations.append({
                        "name": p["nameZh"], "rule": "R28",
                        "message": f"原文宣告「{m.group(0)}」滿級值{val*100:.1f}%, 但{label}="
                                   f"{cval}(偏差{abs(cval - val)*100:.1f}個百分點), 且無揭露"
                                   "解釋(EV折算/版本分支等), 疑似數值誤植或敘事方向錯誤",
                        "evidence": block.strip()[:150],
                    })
        # 治療率: 同理只在雙方各恰好1筆時比較
        if len(heal_matches) == 1 and len(heal_coefs) == 1:
            m = heal_matches[0]
            hi = m.group(2) or m.group(1)
            val = round(float(hi) / 100, 4)
            label, cval = heal_coefs[0]
            if abs(cval - val) > R28_TOLERANCE * max(val, 0.01):
                pct_strs = [m.group(1) + "%", (m.group(2) or "") + "%", m.group(0)]
                if not _r28_topic_disclosed(p, pct_strs):
                    violations.append({
                        "name": p["nameZh"], "rule": "R28",
                        "message": f"原文宣告「{m.group(0)}」滿級值{val*100:.1f}%, 但{label}="
                                   f"{cval}(偏差{abs(cval - val)*100:.1f}個百分點), 且無揭露"
                                   "解釋(EV折算/版本分支等), 疑似數值誤植或敘事方向錯誤",
                        "evidence": block.strip()[:150],
                    })
        break  # 只用第一個含宣告的版本區塊(同R2/R22慣例)
    return violations


# ---------------------------------------------------------------------------
# R29(批45 A): 群體目標沿用缺失 —— 原文「對敵軍群體(N人)造成傷害...並/并...其XX」這類句型,
# 「其」回指前段主coef段命中的同一批敵軍群體, 但 coef段(pick_targets)與效果段(who="enemy"+
# e.n, 各自獨立呼叫 pick_targets)實際上各自隨機選標, 3人隊只有1/3機率同組(見
# engine_limitations.md 對應節, 批45 A 新增 e["sameTargets"] 原語解決此缺口)。
#
# 低誤報設計(寧缺勿濫, 同R25/R28既有方法論):
# - 只抓「並/并」+「其」在同一子句內回指的明確句型(R29_BACK_REF_RE), 且該子句同時緊鄰
#   「群體」/「N人」描述(避免誤傷「並使我軍全體」这类非回指語意, 或"並對其發動"這種"其"
#   指涉更早獨立宣告的主將/單體目標而非本效果群體的情形)。
# - 只在 coef>0(有實質傷害輸出, 排除purely-buff戰法)+ t.n>1(戰法頂層宣告群體, 非單體)時才
#   檢查(coef=0 的戰法如誘敵深入走另一條「sibling-effect互相沿用」路徑, engine 側已支援
#   main_hit_tgts 就地更新機制, 但此類「無main coef段可回指」的情形需要人工核對哪個效果是
#   「首個命中群體」的效果才能決定sameTargets該掛在哪一段, 非本規則的低誤報掃描範圍, 保守
#   跳過不自動判定)。
# - 效果須已有 e["n"](>1, 通常對齊 t["n"])且無 e["sameTargets"], 且 who=="enemy"(coef恆定
#   命中foes, 只有enemy方向的效果段才有「與coef是否同組」的問題; who=="ally"的己方群體
#   buff與coef命中的敵方目標本就是不同陣營, 不適用)。
# - CTRL_K(stun/silence/disarm/taunt/chaos)效果不掛此規則(掃描器預設仍跳過, continue)——
#   它們沿用 t.n/t.nMax 的既有fallback邏輯, 過去多數案例「t.n == 整隊規模」(對敵軍全體)時
#   pick_targets(pool, n)在pool.length<=n必定return全部live pool, 與coef段數學上必然同組,
#   本就無divergence風險, 大量既有戰法不需要也不該被自動要求補sameTargets(避免規則對CTRL_K
#   大範圍改動既有行為)。
#
# 批99例外(user遊戲截圖2026-07-22裁決, 個案人工核實, 非規則邏輯變更): 查證確認 applyEffects/
# apply_effects 的 dests 解析中 `else if (e.sameTargets)`/`elif e.get("sameTargets")` 判斷式
# 順序皆先於 `who==="enemy"`(CTRL_K巢狀其內)——sameTargets:true 時完全繞過 CTRL_K 的獨立
# pick_targets, 對CTRL_K族其實已可直接生效(批45 A原語本身無需擴充)。當 t.n 是「部分子集」
# (如 t.n==2 但隊伍規模3, 非「全體」)且原文明確有回指語意時, CTRL_K的獨立選標才會真正出現
# 與coef段不同組的風險——臥薪嘗膽(stun)/江東猛虎(taunt)兩筆經人工核實原文回指語意屬實,
# 已手動補 e["n"]+e["sameTargets"]=True(見兩戰法effects[]._note詳細機制/全庫掃描比對說明,
# sgz.py demo()斷言#379/#380)。本規則(check_r29)刻意*不*擴大自動偵測範圍納入CTRL_K——「t.n是否
# 等於整隊規模」需要跑時的隊伍人數資訊(靜態lint掃不到), 誤報風險高於人工逐筆核實, 故CTRL_K
# 仍維持排除, 未來如有類似個案, 循批99模式人工核對原文回指語意+t.n是否為全隊子集後手動補值。
# - 揭露豁免: 主題關鍵字(sameTargets/同一批/同批目標/同組/精確命中)或提及「並降低其/並使其/
#   對其」等回指語意本身的說明, 任一命中即豁免(比照R13/R20主題綁定慣例)。
# ---------------------------------------------------------------------------
R29_BACK_REF_RE = re.compile(r"[並并].{0,6}其|對其(?:發動|造成)")
R29_TOPIC_KW = ("sameTargets", "同一批", "同批目標", "同組", "精確命中", "回指", "main_hit_tgts", "mainHitTgts")


def check_r29(p, txt):
    violations = []
    if not p.get("coef"):
        return violations
    tn = p.get("n")
    if not tn or tn < 2:
        return violations
    effects = p.get("effects", []) or []
    if not effects:
        return violations
    for clause in split_clauses(txt):
        if not R29_BACK_REF_RE.search(clause):
            continue
        if not (GROUP_TARGET_RE.search(clause) or GROUP_RANGE_RE.search(clause)):
            continue
        for e in effects:
            k = e.get("k")
            if k in ("stun", "silence", "disarm", "taunt", "chaos"):
                continue
            if e.get("who", "ally") != "enemy":
                continue
            if e.get("n") is None or e.get("n") < 2:
                continue
            if e.get("sameTargets"):
                continue
            if _topic_disclosed(p, R29_TOPIC_KW, effect=e):
                continue
            violations.append({
                "name": p["nameZh"], "rule": "R29",
                "message": f"原文「並/其」回指同一批敵軍群體(effects[k={k}]已有e.n={e.get('n')}對齊t.n={tn}), "
                           "但缺 e['sameTargets'], coef段與本效果段各自獨立pick_targets, 3人隊僅1/3機率同組",
                "evidence": clause.strip()[:150],
            })
        break  # 只用第一個命中回指句型的子句(避免同一戰法多個子句重複觸發同一效果)
    return violations


# ---------------------------------------------------------------------------
# R30(批45 B): 純dot誤留頂層coef(雙重傷害) —— 原文只描述單一「施加XX狀態,每回合持續造成
# 傷害」的持續傷害機制(無獨立的「造成一次...攻擊」即時傷害動詞), 但戰法頂層 coef 與
# effects 內某個 dot 效果的 coef 數值相同, 代表同一段傷害率百分比被前期 reparse 管線同時
# 誤填進「頂層coef(一次性攻擊)」與「dot.coef(持續傷害)」兩處, 造成傷害被算兩次(一次即時+
# 一次持續, 高估約2倍)。
#
# 低誤報設計(寧缺勿濫, 同R25/R28/R29既有方法論):
# - 只在「戰法內恰有一個 dot 效果」且「該 dot.coef 與頂層 t.coef 數值相同(誤差<1e-6)」時才
#   判定——多個dot效果或數值不同(即使系出同源但已分別調整, 如天降火雨coef=1.18/dot.coef=
#   0.66明顯不同)的情形一律不判定(保守, 避免誤傷真正兩段式機制的巧合同值案例)。
# - 排除「合法雙動詞結構」(放火/毒氣precedent): 原文若同時含「造成...攻擊」(一次性攻擊
#   宣告)與「每回合持續造成...傷害」(持續傷害宣告)兩個獨立動詞子句, 視為legitimate雙段,
#   不判定(R30_IMMEDIATE_ATTACK_RE)。
# - 揭露豁免: 提及「雙重計算」「雙算」「dot」「持續傷害」等主題關鍵字的揭露文字才算數
#   (比照R13/R20主題綁定慣例, 純粹複誦原文百分比不算揭露)。
#
# 批71教訓(誤放行事故, 見scratchpad/ladder_tactics_audit.md「頭號發現」): 本規則當時對
# 圍師必闕/揮兵謀勝/擊其惰歸/死戰不退/梳妝擲戟/威謀靡亢/火燒連營7筆逐一核對後, 只有
# 火燒連營落入本規則的「戰法內恰有一個dot效果+coef數值相同」搜尋範圍, 但因原文寫的是
# 「施加灼燒狀態(82%)…持續3回合」而非逐字「每回合持續造成傷害」, R30_DOT_DESC_RE(要求
# 精確措辭「每回合持續造成」)沒有命中, 直接被前面的`if not R30_DOT_DESC_RE.search(txt):
# return`短路放行；圍師必闕/威謀靡亢/揮兵謀勝更早在批45就被人工核對判定「巧合同值但合法」
# (見engine_limitations.md第43節), 但那次核對只讀了程式碼推論該欄位「應該」不會被消費,
# 從未真正跑一次 fight()/trace() 驗證頂層coef在**當下這版engine.js**是否真的被忽略；
# 死戰不退/擊其惰歸/梳妝擲戟這3筆則根本不在本規則的比對範圍內(它們的「另一個機制」分別是
# chargeConsume/reactive when.on/未建模的雙方互攻孤兒殘留, 不是dot, R30從一開始就不會
# 掃到)。本批用Node直接執行docs/engine.js跑API.trace()戰報逐行核對(而非讀碼推論), 才
# 發現全部7筆頂層coef都會在戰法觸發當下被fight()主迴圈的通用`if (t.coef) hit(...)`
# 派發規則憑空多打一次傷害。教訓: (1)純文字pattern比對(本規則)與「另一機制的具體kind」
# (硬編碼只認dot)兩者都是**必要不充分**條件, 對「頂層coef是否真的被引擎消費」這件事完全
# 不構成證據——唯一可靠的方法是實際執行一次引擎並觀察戰報; (2)已用讀碼/人工核對「判定為
# 合法」的結論不應被視為終局, 未來若有能力(如demo()自檢跑一次battle), 應優先信任執行結果
# 而非靜態推論。批71起, 本規則的「執行級」對應防線已改移至 sgz.py demo()(見同批新增的
# 結構性斷言族, 搜尋「批71」), 直接在 TACTICS(實際載入資料)上跑最小對局驗證頂層coef是否
# 被消費, 不再僅依賴本規則的文字pattern比對；本規則(R30)保留作為「文字層級」的第一道快篩,
# 但不再是唯一防線。
# ---------------------------------------------------------------------------
R30_IMMEDIATE_ATTACK_RE = re.compile(r"造成(?:一次)?(?:兵刃|謀略)?攻擊")
R30_DOT_DESC_RE = re.compile(r"每回合持續造成")
R30_TOPIC_KW = ("雙重計算", "雙算", "coef歸零", "coef:0", "coef=0", "dot", "持續傷害", "誤填", "重複計算")


def check_r30(p, txt):
    violations = []
    tcoef = p.get("coef")
    if not tcoef:
        return violations
    dots = [e for e in (p.get("effects") or []) if e.get("k") == "dot" and e.get("coef") is not None]
    if len(dots) != 1:
        return violations
    dot = dots[0]
    if abs(dot["coef"] - tcoef) > 1e-6:
        return violations
    if not R30_DOT_DESC_RE.search(txt):
        return violations  # 原文須明確有「每回合持續造成」措辭才判定為dot機制本身
    if R30_IMMEDIATE_ATTACK_RE.search(txt):
        return violations  # 合法雙動詞結構(放火/毒氣precedent): 原文另有獨立的「造成...攻擊」一次性宣告
    if _topic_disclosed(p, R30_TOPIC_KW):
        return violations
    violations.append({
        "name": p["nameZh"], "rule": "R30",
        "message": f"原文僅單一「每回合持續造成傷害」描述(無獨立一次性攻擊動詞), 但頂層coef={tcoef}"
                   f"與dot.coef={dot['coef']}數值相同, 疑似同一傷害率被誤填進兩處造成雙重計算(高估約2倍)",
        "evidence": txt.strip()[:150],
    })
    return violations


# ---------------------------------------------------------------------------
# R31(批45 C): 「撤回/移除某欄位」揭露與資料矛盾 —— _note/_todo 聲稱「已撤回」/「已移除」/
# 「恢復不含X的版本」某個具體欄位(如 targetSel), 但該欄位實際上仍寫在效果/戰法資料裡, 資料
# 從未真正被刪除, 只有揭露文字單方面聲稱撤回動作已完成(見定謀貴決根因: 批21_note聲稱撤回
# targetSel:"mostDamaged", 但effects[0]的targetSel欄位從未真正被移除, 存活4批(21→44)未被
# 抓到)。
#
# 與既有 R14(數值矛盾)/R20(stale能力聲明)的區別: R14抓「聲稱coef=X但實際≠X」(數值不一致),
# R20抓「聲稱引擎不支援X但引擎已支援X」(能力聲明過期), 兩者都不是本規則要抓的「聲稱刪除了
# 某欄位但欄位其實還在」——這需要專門解析「撤回類」動詞+具體欄位名稱, 兩者詞表皆不涵蓋
# (R14的STALE_ASSERT_RE只認coef/dur/rate精確斷言句型, R20的NEGATION_KW是「不支援能力」語氣,
# 都不是「撤回動作」語氣), 是本次任務發現的第三種stale揭露形狀, 故獨立成新規則而非塞進既有
# 兩條規則的詞表。
#
# 低誤報設計: 只在 _note/_todo 文字明確含 R31_WITHDRAWAL_KW(撤回/移除/恢復不含.../已撤回)
# 且緊鄰(<=30字內)提到某個 KNOWN_EFFECT_FIELDS 已知欄位名稱時才觸發, 且該欄位名稱必須真的
# 是該效果/戰法目前實際持有的欄位鍵(field present)才算矛盾(欄位名稱只是被提及但未真的存在
# 於資料裡, 不算違規——那正是「揭露屬實, 已撤回」的正常情形)。
# ---------------------------------------------------------------------------
R31_WITHDRAWAL_KW = ("撤回", "已撤回", "移除此欄位", "恢復不含", "撤銷", "已移除該欄位")
R31_WITHDRAWAL_LOOKAHEAD = 30
# 「不再是撤回後的.../已非撤回狀態」是雙重否定(描述"現在不處於撤回狀態", 即欄位已正確補回),
# 與「已撤回(=欄位現在不該存在)」語意相反, 若不排除會對「先撤回過、後來又正確補上該欄位」
# 的正當敘述(如定謀貴決改用maxTroop後的_note)誤判。緊鄰(<=4字)撤回關鍵字前方出現這些詞時,
# 視為雙重否定, 跳過本次match。
R31_DOUBLE_NEGATION_KW = ("不再是", "不再", "非")
R31_DOUBLE_NEGATION_LOOKBACK = 4


def _r31_scan_dict_fields(p, d, scope):
    """在單一 dict(戰法頂層或某個效果)裡, 檢查其揭露文字是否聲稱撤回了某個「該dict目前
    實際仍持有」的已知欄位鍵, 回傳violation list。"""
    violations = []
    texts = []
    for k in TEXT_DISC_KEYS:
        v = d.get(k)
        if isinstance(v, str) and v.strip():
            texts.append(v)
    reported_fields = set()  # 同一dict同一欄位只報一次(避免"撤回"/"已撤回"等多個關鍵字重複命中洗違規數)
    for text in texts:
        for kw in R31_WITHDRAWAL_KW:
            idx = text.find(kw)
            if idx == -1:
                continue
            lookback = text[max(0, idx - R31_DOUBLE_NEGATION_LOOKBACK):idx]
            if any(neg in lookback for neg in R31_DOUBLE_NEGATION_KW):
                continue  # 雙重否定("不再是撤回..."/"非撤回..."), 描述的是"現在已不處於撤回狀態", 非stale斷言
            window = text[idx:idx + len(kw) + R31_WITHDRAWAL_LOOKAHEAD]
            for field in KNOWN_EFFECT_FIELDS:
                if field in ("k", "who", "n", "nMax", "dur", "rate"):
                    continue  # 太通用的欄位名稱容易在窗口內巧合出現, 不具辨識力, 排除
                if field in reported_fields:
                    continue
                if field in window and field in d:
                    reported_fields.add(field)
                    violations.append({
                        "name": p["nameZh"], "rule": "R31",
                        "message": f"{scope} 揭露文字聲稱「{kw}」了欄位 {field!r}, 但該欄位實際上仍存在"
                                   f"於資料中(值={d.get(field)!r}), 撤回動作可能只改了揭露文字未真正"
                                   "刪除資料欄位本身(stale揭露, 見engine_limitations.md第45節C項)",
                        "evidence": window.strip(),
                    })
    return violations


def check_r31(p, txt):
    violations = []
    violations.extend(_r31_scan_dict_fields(p, p, "頂層"))
    for i, e in enumerate(p.get("effects", []) or []):
        violations.extend(_r31_scan_dict_fields(p, e, f"effects[{i}](k={e.get('k')})"))
    return violations


# ---------------------------------------------------------------------------
# R32(批D): 頂層戰法欄位孤兒偵測 —— 對稱 R9(效果級, 依 e["k"] 分類白名單), 但檢查戰法
# 「頂層」欄位(effects[]陣列以外的鍵, 如 lockTarget/targetSel/cd/rateLeader/rateScale/
# hitsRepeat/ammo等)。這類欄位過去完全無規則巡檢——R9 只逐一走訪 p.get("effects", [])
# 內的物件, 從不檢查 p 自身的頂層鍵。
#
# 病根: 引擎依「type + 頂層 when.on」把戰法分派到不同函式各自處理(fight()主迴圈的
# active/command/passive一般路徑 / do_normal_attack()的charge突擊分支 / on_hit_for()、
# dealt_damage_for()、healed_for()、active_fired_for()、fire_controlled() 等反應式事件
# 函式), 每個函式各自只讀取自己認得的頂層欄位子集。某戰法宣告的頂層欄位若剛好落在「引擎
# 實際會分派到的那個函式不讀取」的名單外, 就是100%讀不到的孤兒(批D實測案例: 虎痴
# type==passive+coef==0 連fire擲骰條件都不成立, 其 lockTarget:true 從未被讀取; 陷陣突襲
# when.on=="activeFired" 走 active_fired_for(), 該函式的coef傷害段固定 pick_targets(),
# 完全不讀 lockTarget; 修復前的摧鋒斷刃 type==charge, do_normal_attack()的charge分支過去
# 只对已選定的單一目標打一次, 完全不讀 n/nMax/hitsRepeat, 「發動三次隨機打擊」被靜默塌縮
# 成一次——本批已修復引擎本身補上讀取, 見 sgz.py/engine.js do_normal_attack()/
# doNormalAttack() 同批註解)。詳見 engine_limitations.md 對應節。
#
# 下列白名單逐一核對 sgz.py/engine.js 原始碼行為得出(非猜測/非直接沿用資料本身現狀),
# 核對方法見批D任務: 讀 apply_effects()/applyEffects() 完整分派段 + fight() 主迴圈 +
# do_normal_attack()/doNormalAttack() + on_hit_for()/dealt_damage_for()/healed_for()/
# active_fired_for()/fire_controlled() 六個涉及頂層欄位讀取的函式全文, 逐一確認每個頂層
# 欄位的讀取條件式。
# ---------------------------------------------------------------------------

def _r32_dispatch_shape(p):
    """回傳本戰法的「頂層欄位讀取路徑」形狀字串, 供比對 PER_SHAPE_TOP_FIELDS。
    reactive(頂層 when.on 存在): fight()主迴圈與do_normal_attack()明確排除這類戰法
    (見 _when_ok()/_whenOk() 對 when.on 的排除式, 以及 command/passive 分支條件式的
    同款排除, sgz.py fight() 對應段), 改由 on 值對應的事件函式讀取, 形狀 = "reactive:<on>"。
    charge/active/command/passive: 直接對應 type 值。
    其餘(如 type=="none", 內政/幽靈條目不參與戰鬥): 回傳 None, 呼叫端整戰法跳過
    (比照既有 R1-R31 對 type=="none" 的一致處理)。"""
    when = p.get("when") or {}
    if when.get("on"):
        return f"reactive:{when['on']}"
    t = p.get("type")
    if t in ("active", "command", "passive", "charge"):
        return t
    return None


# 全域安全欄位: 與 dispatch shape 完全無關, 任何 type/when.on 組合皆讀得到。
# "_"開頭的揭露欄位(_todo/_note/_est/_evidence/_bucket/_history/_diff等任意寫法)在
# check_r32() 內用 field.startswith("_") 統一放行, 不需要在此逐一列舉。
R32_UNIVERSAL_TOP_FIELDS = {
    "nameZh", "type", "kind", "coef", "rate", "n", "nMax", "prep", "effects",
    "quality", "cat", "src", "note", "name",
    # troopLimit(批E新增, reparse_effects.py 從 data/tactics.json 原樣複製): 團隊構築約束
    # (該戰法可被哪些兵種傳承/裝載), 非戰鬥結算約束——已裝載戰法的戰鬥數學不受兵種影響,
    # 由 docs/matchmaker.js 的 pickInheritTactics()/troopMismatch() 在「指派傳承戰法給隊伍」
    # 這一步驟讀取並過濾非法配置, 依設計不應也不需要被 sgz.py/engine.js 任何 dispatch shape
    # 讀取(同 quality/cat 一樣是「戰鬥外」的metadata, 供上層UI/配將器使用), 故與它們同列
    # universal 安全清單, 不算孤兒欄位。
    "troopLimit",
    "extraHits",  # fight()主迴圈(active/command/passive)/do_normal_attack()(charge)/
    # on_hit_for()/dealt_damage_for()/active_fired_for() 皆讀取 t.get("extraHits") 呼叫
    # fire_extra_hits(), 六個分派路徑一致支援, 全域安全。
    "choices",    # 同上, 六個分派路徑皆用 dict(t0, **pick_choice(t0["choices"])) 合成視圖
    # 的一致慣例(fight()主迴圈/on_hit_for()/dealt_damage_for()皆有此段), 全域安全。
    "when",       # 本身就是決定 shape 的欄位; reactive shape 下 when 顯然被讀取(否則無從
    # 判斷shape); 非reactive shape 下 when.rounds/from/until/parity 由 round_ok()/roundOk()
    # 統一支援(fight()主迴圈active/command/passive分支皆呼叫 _when_ok()/_whenOk()), 安全。
    # teamGate: Unit.__init__ 建構時期一次性過濾(team_gate_ok()/teamGateOk()), 早於任何
    # dispatch shape 判斷發生, 全域安全。
    "teamGate",
    # everyN: do_normal_attack() 對 u.tactics 做「無條件全體掃描」(tick_every_n()/
    # tickEveryN()), 與「本戰法自己的 type/when.on 是否真的 fire」完全無關(即使該戰法
    # 本身從未透過 active/command/passive/charge 任何一種方式成功 fire 過, everyN 仍會被
    # 這個獨立的、每回合對 u.tactics 全體掃描的迴圈掃到), 全域安全。
    "everyN",
    # 批144: leaderFirstRoundChoice —— leader_first_round_choice_for()/
    # leaderFirstRoundChoiceFor() 對 u.tactics 做「無條件全體passive/command掃描」(對稱
    # 上方everyN的設計慣例, 見fight()主迴圈resolveEnemyLeaderAction()之後、stun/captured
    # 判定之前的呼叫點), 與該戰法本身的 type/when.on dispatch shape 完全無關(即使戰法帶
    # t.when.on 走完全獨立的reactive通道, 本欄位仍會被這個獨立的、u own_round===1時對
    # u.tactics全體掃描的函式掃到)。坐斷東南「自身為主將時,首回合行動前...」首次使用此
    # 欄位, 全域安全。
    "leaderFirstRoundChoice",
    # 批172(麾軍結陣): nativeGate —— 對稱teamGate同一理由(Unit.__init__建構時期一次性過濾,
    # native_type_of()/nativeTypeOf()+team_gate_ok()/teamGateOk()同一個_gate_ok()過濾函式
    # 內判斷, 早於任何dispatch shape判斷發生), 全域安全。
    "nativeGate",
    # 批172: burstAction —— burst_action_for()/burstActionFor() 對 u.tactics 做「無條件
    # 全體command/passive掃描」(對稱上方leaderFirstRoundChoice/everyN的設計慣例, 見fight()
    # 主迴圈leaderFirstRoundChoiceFor(u)之後、stun/captured判定之前的呼叫點), 與該戰法本身
    # 的type/when.on dispatch shape完全無關。麾軍結陣「戰鬥第5回合行動前, 執行3-6次...」
    # 首次使用此欄位, 全域安全。
    "burstAction",
}

# 依 dispatch shape 分類的白名單(對稱 R9 的 PER_KIND_FIELDS, 但 key 換成 shape 字串而非 k)。
# active/command/passive 三者在 fight() 主迴圈共用同一段「if fire:」之後的程式碼(ammo/cd/
# rateLeader/rateScale等頂層欄位讀取邏輯完全共用, 見 sgz.py fight() 對應段), 故共用同一組
# _ACPA_SHARED。但 lockTarget/targetSel(頂層)這2個只在 t["coef"] 為真值時才會進入讀取它們的
# 「if t['coef']:」程式碼區塊——coef==0 的戰法(如虎痴)連這個區塊都進不去, 故額外用
# _ACPA_COEF_GATED 分離出來, 由 check_r32() 依 p.get("coef") 決定是否納入允許集合。
# 批71(火燒連營頭號發現修復): hitsRepeat/effectsPerHit 過去也在此 coef-gated 名單內, 但
# 頂層coef孤兒(對敵軍憑空多打一次的幽靈傷害)修復時發現——若某戰法「hitsRepeat 且
# effectsPerHit 同時成立」(=靠 hitsRepeat 迴圈選標、靠 effectsPerHit 逐 hit 套用 effects,
# 傷害本身可能與coef無關甚至coef==0), 单純沿用舊「coef==0 就整個 _ACPA_COEF_GATED 一併
# 移除」規則會誤判合法戰法為孤兒(火燒連營coef歸零後, hitsRepeat/effectsPerHit仍需生效
# 才能讓dot每次hitsRepeat重新套用)。已同步修正 sgz.py/engine.js: 主迴圈的目標選取迴圈觸發
# 條件由單純 `if t.coef:` 擴充為 `if t.coef or (t.hitsRepeat and t.effectsPerHit):`, 迴圈
# 內部的 hit() 傷害呼叫則額外包一層 `if t.coef:`(coef==0時只選標+套effects, 不打傷害)。
# 故本規則現在拆成兩組: lockTarget/targetSel 仍嚴格 coef-gated(未受此次引擎改動影響);
# hitsRepeat/effectsPerHit 只有「兩者同時出現」時才在 coef==0 時仍算讀得到, 若只有其中一個
# (無論哪個)仍視為孤兒(單獨的 hitsRepeat 或單獨的 effectsPerHit 不會觸發引擎新增的
# pair-exception 條件, 沿用舊行為)。
# 批152(重啟檢查chunk8): targetSel 本身也移出 coef-gated 名單——腹背受敵「使敵軍智力最高者
# 對其自身另一名隊友造成一次謀略攻擊」需要 coef==0(caster自己不出手, 傷害改由
# extraHits.who=="mainTargetAlly" 承載)+ targetSel:"maxIntel"(選出「敵軍智力最高者」)並存,
# 與批71同病灶——已同步擴充 sgz.py/engine.js 主迴圈目標選取觸發條件為
# `t.coef or t.targetSel or (t.hitsRepeat and t.effectsPerHit)`(見該處批152註解), targetSel
# 從此在 active/command/passive 三形狀下無論 coef 是否為0皆讀得到, 改列入 _ACPA_SHARED；
# lockTarget 未受本次改動影響, 仍留在 _ACPA_COEF_GATED。
_ACPA_SHARED = {
    "cd", "rateLeader", "rateScale", "rateScaleDiv", "scaleDiv", "whenLeader",
    # 批125: coefWhenLeader —— whenLeader 視窗專用 coef(燕人咆哮 R6 88%), fight() 主迴圈已讀
    "coefWhenLeader", "coefLeader",
    "ammo", "ammoReloadLeader", "sameSrcCoef", "rateScaleIfGender",
    # 批62: rateDecayStep(頂層) —— 「該戰法每次發動後, 自身未來發動率永久降低X」的終身自我
    # 遞減欄位(同戰身先), 消費於 fight() 主迴圈 fire 判定式(baseRate -= rateDecayStep×
    # u.rateDecayCount, 見engine.js/sgz.py同名段落), active/command/passive三形狀共用同一段
    # baseRate計算(不分type), 故比照既有rateScale同層級登記進_ACPA_SHARED。
    "rateDecayStep",
    # 批145(重啟檢查戰役chunk1): rateIfLeaderIs({names,rate}) —— 對稱既有頂層coefIfLeaderIs
    # (charge型主coef專屬, 見_fire_charge_once()), 但這裡是active/command/passive三形狀共用
    # 的baseRate計算段(隊伍主將武將名匹配時整段覆寫baseRate), 大戟士「若張郃統領,發動機率
    # 提高為40%」首次於頂層使用, 見fight()主迴圈baseRate計算段(rateLeader之後、rateScale
    # 之前)。
    "rateIfLeaderIs",
    # 批75: kindByStat(頂層) —— fireTacticExec()/主coef分派段既有讀取(engine.js「英雄命世:
    # 主coef kindByStat + forcePierce 透傳」/ sgz.py同名註解, active/command/passive三形狀
    # 共用同一段coef_eff/hit_kind計算), 過去全庫無戰法在頂層使用此欄位(僅extraHits/counter
    # 段有掛, 已各自登記於PER_KIND_FIELDS), 屬「引擎早已讀取但資料從未使用」的既有安全欄位,
    # 齊射(批75新增kindByStat:"random5050")為全庫頂層首例, 補上登記避免被R32誤判孤兒。
    "kindByStat",
    # 批76: forcePierce(頂層) —— fireTacticExec()/主coef分派段既有讀取(engine.js「const fp =
    # !!t.forcePierce」, sgz.py同名段落, active/command/passive三形狀共用同一段hit()呼叫
    # 皆transparent透傳forcePierce), 過去全庫僅效果級e.pierce/dot段e.pierce使用過此語意
    # (獅子奮迅dot段e.pierce:true), 百計多謀為全庫頂層t.forcePierce首例(取代舊版效果級
    # k:"pierce"全域穿透近似, 見tactics_parsed.json該戰法_note), 補上登記避免被R32誤判孤兒。
    "forcePierce",
    # 批77: rateScaleBase(頂層, 新增) —— fight()主迴圈/fight()對應段baseRate計算既有讀取
    # (engine.js「t0.rateScaleBase」/sgz.py「t0.get("rateScaleBase")」, active/command/
    # passive三形狀共用同一段baseRate計算, 見rateScaleOf/rate_scale_of第4參數docstring)。
    # 過去這條call site從未forward第4參數(base), 全庫既有頂層t0.rateScale資料皆用固定屬性
    # 字串+預設base:100足夠。眾志成城「發動率受我軍全體智力之和影響」(rateScale:
    # "teamIntelSum")首次需要非100基準(300=3人×100基準), 為全庫頂層t0.rateScaleBase首例,
    # 補上登記避免被R32誤判孤兒(此前rateScaleBase只登記於KNOWN_EFFECT_FIELDS供effects[]
    # 陣列內單一效果使用, 如雁行陣, 頂層與效果級是兩個獨立的欄位白名單, 需分別登記)。
    "rateScaleBase",
    # 批89: skipPrepFirstRound(頂層, 新增) —— fight()主迴圈/fight()對應段prep判定式既有讀取
    # (engine.js「t0.skipPrepFirstRound && u.ownRound === 1」/sgz.py「t0.get("skipPrepFirstRound")
    # ... and u.own_round == 1」, active/command/passive三形狀共用同一段prep gating邏輯, 雖然
    # 目前僅active型戰法帶t.prep才有意義消費, 三形狀共用同一段判定式碼故沿用_ACPA_SHARED慣例
    # 登記)。決水潰城「若該戰法首回合發動則無需準備」首次落地使用, 全庫頂層t0.skipPrepFirstRound
    # 首例, 補上登記避免被R32誤判孤兒(對稱既有skipPrepDur族, 但本欄位是「自我條件式」而非「外部
    # 授予的資源池」, 不消耗、不需要另外的授予端戰法)。
    "skipPrepFirstRound",
    # 批91: coefWhen(頂層, 新增) —— fight()主迴圈/fight()對應段_when_ok()/whenOk()既有讀取
    # (engine.js「if (tt.coefWhen) return roundOk(...)」/sgz.py「if tt.get("coefWhen"): return
    # round_ok(...)」, active/command/passive三形狀共用同一段fire判定式), 獨立於t.when的「僅
    # 限制主coef段fire判定」回合窗——刻意不叫t.when, 使母戰法能同時「main coef段受回合窗限制」
    # +「effects[]走e.when泛化逐回合重判(applyOwnTurnEffects/apply_own_turn_effects的clause(5)
    # 通道, 只認t.when是否truthy)」, 取代舊有「掛頂層t.when導致effects[]被錯誤導向一次性
    # clause(3)通道」的近似(見金城湯池「灼燒逐偶數回合重複發」bug修復, chunk10 finding-10)。
    # 金城湯池為全庫頂層t0.coefWhen首例, 補上登記避免被R32誤判孤兒。
    "coefWhen",
    # 批106: riderOnly(頂層, 新增) —— fight()主迴圈command/passive「每回合固定擲骰」fire判定式
    # 既有讀取(engine.js「!t0.riderOnly」/sgz.py「not t0.get("riderOnly")」新增排除條件, 見
    # 該分支詳細註解), 讓本戰法完全跳過這條old dispatch(改由k=="normalRider"效果驅動的
    # doNormalAttack()內per-instance rider取代, 見PER_KIND_FIELDS["normalRider"])。頂層coef
    # 刻意保留(供app.js等既有UI「傷害率」顯示, 純資訊性, 不驅動觸發), 兩者解耦避免UI顯示
    # 回歸。弓腰姬為全庫頂層t0.riderOnly首例, 補上登記避免被R32誤判孤兒。
    "riderOnly",
    # 批152: targetSel(頂層)——原屬 _ACPA_COEF_GATED, 已因引擎gate擴充(見上方大段註解)移出,
    # 現無論 coef 是否為0皆讀得到(active/command/passive三形狀共用同一段主coef分派)。
    "targetSel",
    # 批161(重啟檢查戰役chunk3, 密計誅逆A1新原語): srcWho(頂層, 新增) —— fight()主迴圈main
    # coef段(plain群體AoE分支, 無targetSel/hitsRepeat/ratePerTarget的「else if (t.coef)」形狀)
    # 既有讀取(engine.js「if (t0.srcWho === "leader") ...」/sgz.py「if t0.get("srcWho") ==
    # "leader"」, 見該分支hitSrc/hit_src解析), 把本段AoE的hit()實際攻擊來源從caster(持有者)
    # 改為隊伍主將(allies[0])——密計誅逆「使主將對敵軍全體造成一次兵刃傷害」, 持有者(馬岱)
    # 只是誘發者, 真正出手/傷害讀值的是隊伍主將, 兩者在馬岱非主將時是不同單位。密計誅逆為
    # 全庫頂層t0.srcWho首例, 補上登記避免被R32誤判孤兒。
    "srcWho",
    # 批163(禁近似戰役chunk5 pass2, 疾風驟雨A1新原語): hitCoefs(頂層, 新增, 陣列) —— fight()
    # 主迴圈hitsRepeat迴圈內既有讀取(engine.js「t0.hitCoefs」/sgz.py「t0.get("hitCoefs")」,
    # active/command/passive三形狀共用同一段hitsRepeat消費程式碼, 見該處批163註解)——「每次
    # 提升6%」逐hit精確遞增係數, 取代單一t.coef均值近似。疾風驟雨為全庫頂層t0.hitCoefs首例,
    # 補上登記避免被R32誤判孤兒。
    "hitCoefs",
    # 批163(禁近似戰役chunk5 pass2, 淑懿之德A2新原語): coefPerBuffType(頂層, 新增, {types,per})
    # —— fight()主迴圈main coef段coefEff/coef_eff計算式既有讀取(engine.js/sgz.py同批新增段落,
    # 見fireTacticExec()/_fire_tactic_exec()), active/command/passive三形狀共用同一段coefEff
    # 計算(hitsRepeat/plain群體AoE/targetSel等分支皆讀同一個coefEff變數)。「傷害率×功能性
    # 增益狀態數」, 取代單一t.coef靜態值。淑懿之德為全庫頂層t0.coefPerBuffType首例, 補上登記
    # 避免被R32誤判孤兒。
    "coefPerBuffType",
}
_ACPA_COEF_GATED = {"lockTarget"}
# 批166(禁近似戰役chunk8 pass2, 高櫓連營A1): extraRate/extraRateScale(+extraRateScaleDiv)——
# 新count-roll通道, 取代舊版nMax均勻擲骰, 讀取點與lockTarget同一個
# `if t["coef"] or t["targetSel"] or (...)` coef-gated區塊內(見fight()主迴圈cnt計算段,
# sgz.py/engine.js同批新增), 故同列coef-gated而非universal(nMax本身是universal因CTRL_K等
# 其餘路徑也讀t.n/t.nMax, extraRate/extraRateScale目前只有這一個消費點)。
_ACPA_COEF_GATED = _ACPA_COEF_GATED | {"extraRate", "extraRateScale", "extraRateScaleDiv"}
# 批168(禁近似戰役chunk10 A建, 落雷A1新原語): friendlyFireRate —— 讀取點與lockTarget/
# extraRate同一個「else if (t.coef)」plain單體AoE分支尾端(見fight()主迴圈, sgz.py/engine.js
# 同批新增), 只在該分支(無ratePerTarget/targetSelIfLeader/targetSel/lockTarget/hitsRepeat時
# 的預設群體/單體AoE落點)才被讀取, 故列coef-gated而非universal。「對隨機其他單體(有5%機率
# 對友軍釋放)」——小機率越界改從alliesOf(u)排除caster自身的存活池選標, 取代舊版恆定
# foesOf(u)。落雷為全庫頂層t0.friendlyFireRate首例, 補上登記避免被R32誤判孤兒。
_ACPA_COEF_GATED = _ACPA_COEF_GATED | {"friendlyFireRate"}
# 批169(江天長焰兩源衝突終審, user 2026-08-06裁決5層子句為真機制新原語): leaderStackRepeat
# ({stackId, per, rate, rateScale, rateScaleDiv}) —— 讀取點與friendlyFireRate/lockTarget同一
# 「else if (t.coef)」plain單體AoE分支尾端(見fight()主迴圈, sgz.py/engine.js同批新增), 只在
# 該分支且isLeader為真時讀取, 故列coef-gated而非universal。「自身為主將時，敵軍全體長焰每
# 達到5層，有35%機率（受智力影響）重複1次該謀略傷害」——加總foesOf(u)全體
# ampLayersById[stackId]疊層, floor(total/per)為本次獨立擲骰次數, 每次獨立rate×
# rateScaleOf(intel)。江天長焰為全庫頂層t0.leaderStackRepeat首例, 補上登記避免被R32誤判孤兒。
_ACPA_COEF_GATED = _ACPA_COEF_GATED | {"leaderStackRepeat"}
_ACPA_HITSREPEAT_PAIR = {"hitsRepeat", "effectsPerHit"}  # 批71: 見上方大段註解, coef==0時僅「兩者同時出現」才視為讀得到
# 批125(R32補登記+補實作, 對稱engine.js同批新增段落): 南蠻渠魁ratePity/江天長焰
# rateBonusPerEnemyStatus/火神英風ratePerTarget+rateStatusBonus+targetSelIfLeader—— 逐一讀
# 原始碼確認皆為_fire_tactic_exec()真實消費(非孤兒), 過去只是R32登記缺口(這3筆戰法在
# engine.js/網頁與聯賽端因JS未實作而完全靜默失效, 批125已補JS對稱, 見applyEffects呼叫端
# 附近fireTacticExec()新增段落)。ratePity/rateBonusPerEnemyStatus只在command/passive型
# 「每回合以資料rate擲骰」的前置閘門讀取(_fire_tactic_exec()/fireTacticExec()頂端,
# type=="active"的擲骰式不同, 不讀這兩個欄位, 故不列入_ACPA_SHARED); ratePerTarget/
# rateStatusBonus/targetSelIfLeader則在主coef段目標選取(三型共用同一段_fire_tactic_exec()
# 程式碼)讀取, active/command/passive皆可達, 列入_ACPA_SHARED。
_ACPA_RATE_PITY_GROUP = {"ratePity", "rateBonusPerEnemyStatus"}
_ACPA_SHARED = _ACPA_SHARED | {"ratePerTarget", "rateStatusBonus", "targetSelIfLeader"}
PER_SHAPE_TOP_FIELDS = {
    "active": _ACPA_SHARED | _ACPA_COEF_GATED | _ACPA_HITSREPEAT_PAIR,
    "command": _ACPA_SHARED | _ACPA_COEF_GATED | _ACPA_HITSREPEAT_PAIR | _ACPA_RATE_PITY_GROUP,
    "passive": _ACPA_SHARED | _ACPA_COEF_GATED | _ACPA_HITSREPEAT_PAIR | _ACPA_RATE_PITY_GROUP,
    # 批D(R32): do_normal_attack()/doNormalAttack() 的 charge 分支新增 n/nMax/hitsRepeat
    # 支援(cnt<=1 沿用原行為單體單次, 零回歸; hitsRepeat 時N次獨立選標可重複命中同一目標;
    # 否則 pick_targets 不重複群體/AoE), 見同批引擎註解。lockTarget/targetSel(頂層)對
    # charge 型目前仍不支援(do_normal_attack() 未實作, 全庫核對目前無戰法需要, 未來若有新
    # 戰法需求須另外擴充引擎+於此登記, 否則就是下一個孤兒)。
    # 批67: effectsPerHit —— 對稱active/command/passive三型既有支援(批52g), do_normal_attack()/
    # doNormalAttack() 的 charge+hitsRepeat 分支新增逐hit呼叫apply_effects/applyEffects(取代
    # 舊版單一post-loop呼叫沿用起始tgt、與獨立選標的真正命中目標脫鉤的隱藏缺口), 摧鋒斷刃
    # 「每次命中後,若目標武力低於自身,使其造成傷害降低」首次落地使用, 見同批引擎註解+
    # calibration_anchors.json cuifeng_curve_20260714。
    # 批124: teamMaxSpeed —— do_normal_attack()/doNormalAttack() charge 分支 + prep
    # 掃描讀取 t.teamMaxSpeed(解煩衛「速度最快者普攻」), 見同批引擎註解。
    # 批134: coefIfLeaderIs({names,coef}) —— _fire_charge_once()/fireChargeOnce() 主coef
    # 段新增讀取(隊伍主將武將名匹配時整段覆寫coef, 對稱既有dotBurnPenalty.coefIfLeaderIs
    # 但套用維度是charge主coef), 解煩衛「若韓當統領,傷害率提升至36%→72%」首次於頂層使用。
    # 批151(重啟檢查chunk7): kindByStat —— _fire_charge_once()/fireChargeOnce() 主coef段新增
    # ch_kind/chKind解析(kindByStat=="maxForceIntel"時依caster武/智較高動態擇phys/intel, 取代
    # 死板t.kind), 對稱既有active/command/passive三形狀共用的_ACPA_SHARED kindByStat登記(批75),
    # 但charge型戰法主coef段是獨立的_fire_charge_once()函式, 不共用該段程式碼, 故另建charge
    # 專屬登記。解煩衛「傷害率...受武力或智力較高一項影響」首次於charge頂層使用此欄位。
    # 批165(禁近似戰役chunk7 pass2, 解煩衛A1新原語): coefSpeedFactor —— _fire_charge_once()/
    # fireChargeOnce() 主coef段新增讀取(coef' = coef × (1 + factor×(SCALE(speed)-1)), 對稱
    # kindByStat/coefIfLeaderIs同一批charge主coef段讀取慣例), 解煩衛「額外受自身速度×40%
    # 影響提高傷害」首次於charge頂層使用此欄位。
    # 批167(禁近似戰役chunk9, 鬼神霆威A1): targetLossScaleMax/targetLossScaleIfLeader/
    # targetLossScaleIfTargetHpBelow —— _fire_charge_once()/fireChargeOnce() 主coef段(cnt<=1
    # 單體分支)新增讀取, 「額外提高傷害(受目標損失兵力影響, 最多提高X%)」在
    # 主將(targetLossScaleIfLeader)+目標兵力低於門檻(targetLossScaleIfTargetHpBelow)雙閘門
    # 皆通過時, 對這一下coef疊乘(1+lostPct×targetLossScaleMax), 取代舊版固定extraHits半幅
    # 二元近似。對稱coefIfLeaderIs/coefSpeedFactor同一批charge主coef段讀取慣例。
    "charge": {"hitsRepeat", "effectsPerHit", "teamMaxSpeed", "coefIfLeaderIs", "kindByStat", "coefSpeedFactor",
               "targetLossScaleMax", "targetLossScaleIfLeader", "targetLossScaleIfTargetHpBelow"},
    # 反應式各 on 值分派到不同事件函式, 各自實作進度不同(逐一讀原始碼核對, 非通用假設):
    # on_hit_for(): 讀 rateLeader(批C新增, 對稱active型既有頂層rateLeader分派)/
    # rateScale+rateScaleIfGender(批52既有, 魅惑)。
    "reactive:attacked": {"rateLeader", "rateScale", "rateScaleIfGender", "rateScaleDiv"},
    "reactive:damaged": {"rateLeader", "rateScale", "rateScaleIfGender", "rateScaleDiv"},
    # dealt_damage_for(): 讀 targetSel(批32 B新增, 監統震軍「對負傷最高之敵造成謀略傷害」)。
    # 批59: 補上 rateLeader/rateScale/rateScaleDiv 讀取(對稱reactive:attacked/damaged既有
    # 支援, 見dealt_damage_for()/dealtDamageFor()新增段落)——此前本規則的註解明確標記「若
    # 未來新增必須同步在此登記」, 全庫目前仍無戰法實際使用(坐斷東南/監統震軍皆未設此二
    # 欄位), 純粹補齊通道完整性, 對既有資料零回歸。
    # 批163(禁近似戰役chunk5 pass2, 監統震軍A3新原語): elseHeal({coef,targetSel,scale}) ——
    # dealt_damage_for()/dealtDamageFor() 在 t["targetSel"]=="mostDebuffs" 且選出目標弱體數為0
    # 時改走的治療替代分支(見同批tactics_parsed.json監統震軍_note詳述), 監統震軍為全庫首例。
    "reactive:dealtDamage": {"targetSel", "rateLeader", "rateScale", "rateScaleDiv", "elseHeal"},
    # active_fired_for()/healed_for()/fire_controlled(): 逐一讀原始碼確認皆不讀本規則
    # 列管的任何頂層稀有欄位(active_fired_for()的coef傷害段固定用pick_targets(), 無
    # lockTarget/targetSel/rateLeader任何分支) —— 陷陣突襲的lockTarget死欄位即屬此類。
    # healed_for() 本身甚至只支援效果級 on_heal_effect_tacs, 不支援戰法級 on_heal_tacs
    # (已建但未讀, 見Unit.__init__/healed_for()註解), 若未來有戰法宣告頂層
    # when:{"on":"healed"} 會是比單一欄位孤兒更嚴重的「整戰法死亡」, 全庫核對目前無此案例
    # (見lint_tactics.py R32 selftest對此的陰性樣例覆蓋)。
    # 批I(禁近似令-scale/比較族): active_fired_for()/activeFiredFor() 新增讀取頂層
    # t["scaleCompare"](僅本函式的主coef傷害段, 神機妙算「並基於雙方智力差額外提高」), 依
    # 施放者vs本次命中目標的屬性差值額外縮放coef, 見scale_compare_of()/scaleCompareOf()。
    # 批74(神機妙算dead-path修復): active_fired_for()/activeFiredFor() 新增讀取頂層
    # t["coefLeader"](主coef傷害段的主將時整段替換值, 對稱fight()主迴圈coef_eff/coefEff
    # 批K既有語意), 神機妙算coef:1.0+coefLeader:1.28「主將時基礎傷害率提升至128%」——
    # 上方註解「active_fired_for()皆不讀本規則列管的任何頂層稀有欄位」自批I起已不再全真
    # (scaleCompare), 批74再加coefLeader; rateScale亦為本通道既有讀取(戰法級t.rateScale,
    # 無雙CO批2, 見active_fired_for()的_t_fire_rate計算), 一併補登記(過去漏登, 全庫該
    # shape戰法目前僅神機妙算/十二奇策等少數, 皆未帶頂層rateScale, 零回歸)。
    # 批164(禁近似戰役chunk6 pass2, 神機妙算A1新原語): cancelActiveCast —— active_fired_for()/
    # activeFiredFor() 於t.rate判定成功後新增讀取(見其消費端: 命中則標記u._castCancelled/
    # u._cast_cancelled=True, 供fight()主迴圈剛成功fire的呼叫點於_fireTacticExec()/
    # _fire_tactic_exec()執行前讀取後整段跳過, 精確表達「令其發動失敗」取代舊silence事後
    # 近似)。神機妙算為全庫本欄位首例。
    # 批166(禁近似戰役chunk8 pass2, 陷陣突襲A1): chargeOnly —— active_fired_for()/
    # activeFiredFor() 戰法級迴圈(for t in holder.active_fired_tacs)新增讀取, 命中u._last_fire_kind
    # !="charge"時整段跳過, 精確表達「自身成功發動突擊戰法後」僅突擊觸發(取代舊版activeFired
    # 亦吃任意主動成功的過寬近似)。陷陣突襲為全庫本欄位首例。
    "reactive:activeFired": {"scaleCompare", "coefLeader", "rateScale", "rateScaleDiv", "cancelActiveCast", "chargeOnly"},
    "reactive:healed": set(),
    "reactive:controlled": set(),
}


def check_r32(p, txt):
    violations = []
    shape = _r32_dispatch_shape(p)
    if shape is None:                          # type=="none"等非戰鬥形狀, 不參與戰鬥, 跳過(同既有R1-R31慣例)
        return violations
    allowed = R32_UNIVERSAL_TOP_FIELDS | PER_SHAPE_TOP_FIELDS.get(shape, set())
    coef_note = ""
    if shape in ("active", "command", "passive") and not p.get("coef"):
        allowed = allowed - _ACPA_COEF_GATED    # coef==0 時 lockTarget 讀不到(批152起targetSel已移出此名單, 見上方PER_SHAPE_TOP_FIELDS說明)
        coef_note = ", coef=0(該shape的coef段專屬欄位讀不到)"
        # 批71: hitsRepeat/effectsPerHit 只有「兩者同時出現」才是 fight()/apply_effects
        # 主迴圈 pair-exception 認得的組合(見上方 _ACPA_HITSREPEAT_PAIR 註解); 只出現其中
        # 一個時, coef==0 下仍讀不到, 維持孤兒判定。
        if not (p.get("hitsRepeat") and p.get("effectsPerHit")):
            allowed = allowed - _ACPA_HITSREPEAT_PAIR
    for field, val in p.items():
        if field.startswith("_") or field in allowed:
            continue
        violations.append({
            "name": p["nameZh"], "rule": "R32",
            "message": f"頂層欄位 {field!r}={val!r} 在本戰法的 dispatch shape={shape}{coef_note} "
                       "下無任何引擎程式碼讀取(孤兒欄位), 見engine_limitations.md R32節",
            "evidence": f"type={p.get('type')} when={json.dumps(p.get('when'), ensure_ascii=False)} coef={p.get('coef')}",
        })
    return violations


# ---------------------------------------------------------------------------
# R33(批F): heal 效果選標必須與本文措辭一致 —— 「引擎不得有『預設補最殘』全域慣例」
# (user鐵律2)的機械化防線, 對稱 R13(其餘非CTRL效果種類的單體/N人/全體目標數檢查), 但 R13
# 明確排除 heal(見 R13_NONCTRL_KINDS 上方註解「heal 固定選『我方兵力最低者』」)——那條註解
# 描述的是批52之前的舊行為, 批52/批F已讓 heal 支援 who/e.n/targetSel/e.all, 不再有理由排除。
#
# 三個子檢查(各自獨立觸發, 同一效果可能同時違反多條):
#
# (a) 本文含「損失兵力最X/兵力最低/最低血量/負傷最高」等選標語意 + 緊鄰治療動詞(治療/恢復/
#     回復) → 該 heal 效果必須有 targetSel 屬於 HEAL_MOSTDAMAGED_TARGETSEL(mostDamaged/
#     minTroop, 兩者在 pick_by_criterion 都是選目前兵力最低者, 見 TARGETSEL_MIN 集合、
#     刮骨療毒用mostDamaged/垂心萬物用minTroop兩種既有寫法皆對應同一種選標行為)。
#
# (b) 本文含「隨機」緊鄰「單體/目標」(如「隨機單體」「目標隨機」, 見 HEAL_EXPLICIT_RANDOM_RE)
#     → 該 heal 效果不得落入「無 who/n/targetSel 明示」的隱含後備分支(該後備分支選最殘 1人,
#     方向與『隨機』相反)。用嚴格緊鄰的正則(而非泛見「隨機」二字)避免誤判——「隨機執行N次」
#     (勠力同心)/「隨機兵刃反擊」(揮兵謀勝, 「或」字並列另一效果非治療本身)/「隨機敵軍單體」
#     (百計多謀, 修飾敵方效果非治療)/「對隨機敵人」(眾志成城, 同左)都不該觸發, 這些「隨機」
#     修飾的是別的效果或次數, 不是heal的目標選擇, 全庫核對後只有「隨機單體」「目標隨機」兩種
#     緊鄰句型才是本規則要抓的本義(見批F分類D益其金鼓/解煩衛兩筆真實案例)。
#
# (c) 本文含「單體」(緊鄰治療動詞, 沿用 R13 的 window 定位手法) 但缺 who=self/leader/
#     eventTarget/targetSel 且 e.n 不是 1 → 目標數與本文「單體」不符(比照 R13 對其他效果種類
#     的既有邏輯, 只是 R13 本身不管 heal, 這裡另開一條 heal 專屬版本, 因為 heal 的「單體」
#     還需要额外排除 self/leader/eventTarget/targetSel 這些「已經是精確單體選標, 只是不透過
#     e.n=1 表達」的合法寫法, 不能直接套 R13 原始邏輯)。
#
# (d) 本文含「群體(N人)」/「(N~M人)」(緊鄰治療動詞) 但 e.n 不等於該數字(或 e.all 未設而本文
#     其實是「全體」且隊伍人數與該群體數相同的巧合情形, 保守不在此規則額外判定, 避免與(c)/
#     (a)重疊誤判——群體人數比對維持簡單直接: e.n 存在時比對是否相符, e.n 不存在時才報)。
#
# 低誤報設計(比照全庫既有慣例): 只在窗口內有明確錨點時才判定, 抓不到就不報; 任何主題綁定
# 揭露(_note/_todo等提及「目標」「單體」「群體」「最殘」「兵力最低」「隨機」等關鍵字, 沿用
# R13_TARGET_TOPIC_KW的既有慣例) 一律豁免——heal 效果級的既有 _note(如批F新增的逐筆說明)
# 天然滿足此豁免條件, 故本規則主要用於「捕捉批F之後任何新資料若重新踩進『預設補最殘』回歸」
# 的防線, 而非本次批F本身(本次修正已逐筆手寫_note, 自然豁免, 全庫應為0違規)。
# ---------------------------------------------------------------------------
HEAL_ACTION_KW = ("治療", "恢復", "回復")
HEAL_MOSTDAMAGED_KW_RE = re.compile(r"損失兵力最\S|兵力最低|最低血量|負傷最高|兵力損失最")
HEAL_MOSTDAMAGED_TARGETSEL = {"mostDamaged", "minTroop"}
# 嚴格緊鄰: 「隨機」直接接「單體/目標」, 或「目標」接「隨機」(見上方(b)子檢查docstring
# 三個負樣例的排除理由)。
HEAL_EXPLICIT_RANDOM_RE = re.compile(r"隨機(?:單體|目標)|目標\s*隨機")
# heal 專屬「單體」錨點: 緊鄰治療動詞(6字內, 比照R13 R13_ALL_ADJACENT_LOOKBACK同量級窗口),
# 排除「其中一種/三選一」等擇一分支句型(choices自身結構已表達, 不重複由R33判定)。
HEAL_SINGLE_ANCHOR_RE = re.compile(r"(?:治療|恢復|回復)[^。；;]{0,6}單體|單體[^。；;]{0,10}(?:治療|恢復|回復)")


def _r33_window_for_heal(txt):
    """在原文中找出含治療動詞的子句(沿用 split_clauses 版本區塊切分, 避免跨歷史版本誤配)。
    一個戰法可能有多個 heal 效果對應多個子句, 但目前全庫核對後同一戰法內若有多個heal效果,
    各自的選標語意通常已能個別對上明確的子句——保守起見, 回傳「所有含治療動詞的子句」讓
    呼叫端逐一嘗試比對(而非只取第一個), 找不到任何子句時回傳空list(不誤報)。"""
    out = []
    for clause in split_clauses(txt):
        if any(kw in clause for kw in HEAL_ACTION_KW):
            out.append(clause)
    return out


def check_r33(p, txt):
    violations = []
    if not txt:
        return violations
    effects = p.get("effects", []) or []
    heal_effects = [(i, e) for i, e in enumerate(effects) if e.get("k") == "heal"]
    if not heal_effects:
        return violations
    clauses = _r33_window_for_heal(txt)
    if not clauses:
        return violations
    for i, e in heal_effects:
        who = e.get("who", "ally")
        target_sel = e.get("targetSel")
        n = e.get("n")
        scope = f"effects[{i}](k=heal)"
        # 效果級揭露先豁免一次(主題綁定, 同R13慣例)——批F新增的_note逐筆說明會自然命中此豁免。
        if _topic_disclosed(p, R13_TARGET_TOPIC_KW, effect=e):
            continue
        for clause in clauses:
            # (a) 「損失最多/兵力最低/最低血量/負傷最高」→ 必須有 targetSel(mostDamaged/minTroop)
            if HEAL_MOSTDAMAGED_KW_RE.search(clause):
                if target_sel not in HEAL_MOSTDAMAGED_TARGETSEL and who not in ("self", "leader", "eventTarget"):
                    violations.append({
                        "name": p["nameZh"], "rule": "R33",
                        "message": f"{scope} 本文措辭「兵力最低/損失最多」但缺 targetSel(mostDamaged/minTroop), "
                                   f"現況 who={who!r} targetSel={target_sel!r}(引擎不應再有『預設補最殘』"
                                   "全域慣例, 須顯式聲明選標準則, 見engine_limitations.md R33節)",
                        "evidence": clause.strip(),
                    })
                    break  # 同一效果同一原因只報一次, 換下一個heal效果
            # (b) 「隨機單體/目標隨機」→ 不得落入隱含後備(無who/n/targetSel明示的min-troop分支)
            if HEAL_EXPLICIT_RANDOM_RE.search(clause):
                implicit_fallback = (
                    not target_sel and who == "ally" and n is None
                    and not e.get("all") and not e.get("sharedPool")
                )
                if implicit_fallback:
                    violations.append({
                        "name": p["nameZh"], "rule": "R33",
                        "message": f"{scope} 本文措辭明寫「目標隨機」但缺 e.n(隱含後備分支選最殘1人, "
                                   "與本文『隨機』方向相反, 見engine_limitations.md R33節)",
                        "evidence": clause.strip(),
                    })
                    break
            # (c) 「單體」(緊鄰治療動詞) → 需要 who=self/leader/eventTarget/targetSel 或 e.n==1,
            #     否則若 e.n 存在但不是1(如群體N人卻誤標成1), 或 e.n 缺失時(仍會落入隱含後備
            #     min-troop分支, 與批F後不應再有此慣例的原則衝突, 即使結果剛好是1人也要求
            #     顯式化), 皆屬違規——但已被(a)/(b)命中的效果不重複由(c)再報一次(避免同一句
            #     子多條規則對同一根因洗版), 故只在(a)/(b)關鍵字都不命中此子句時才檢查(c)。
            if (not HEAL_MOSTDAMAGED_KW_RE.search(clause) and not HEAL_EXPLICIT_RANDOM_RE.search(clause)
                    and HEAL_SINGLE_ANCHOR_RE.search(clause)):
                is_explicit_single = (
                    who in ("self", "leader", "eventTarget") or target_sel is not None or n == 1
                )
                if not is_explicit_single:
                    violations.append({
                        "name": p["nameZh"], "rule": "R33",
                        "message": f"{scope} 本文措辭「單體」但缺顯式選標(who=self/leader/eventTarget, "
                                   f"targetSel, 或 e.n=1), 現況 who={who!r} n={n!r} targetSel={target_sel!r}"
                                   "(不應依賴隱含min-troop後備分支表達單體語意, 見engine_limitations.md R33節)",
                        "evidence": clause.strip(),
                    })
                    break
            # (d) 「群體(N人)」/「(N~M人)」→ e.n 存在時須數字相符(e.n 缺失時不在此條額外重複
            #     報告, 因為「單體」錨點條件互斥、且「群體缺e.n」已由既有 R13 姊妹規則的heal
            #     排除範圍外情形——批F後 heal 亦適用同一數字核對, 故仍在此條檢查數字相符性,
            #     但「完全缺e.n」的情形已足夠由(c)以外的獨立分支涵蓋: 若本文是群體N人而缺
            #     e.n, 又不含「單體」關鍵字, (c)不會觸發, 需要(d)自己補上此檢查)。
            grp_range = GROUP_RANGE_RE.search(clause)
            grp = GROUP_TARGET_RE.search(clause)
            expect_n = None
            if grp_range:
                expect_n = int(grp_range.group(1))
            elif grp and grp.group(1):
                expect_n = int(grp.group(1))
            if expect_n is not None and expect_n > 1:
                if who in ("self", "leader", "eventTarget"):
                    continue  # 角色選標本身已是明確語意, 與「群體N人」的全體池語意無關(比照R13既有R13_ROLE_WHO排除)
                if n != expect_n and not e.get("all") and not e.get("sharedPool"):
                    violations.append({
                        "name": p["nameZh"], "rule": "R33",
                        "message": f"{scope} 本文措辭「群體({expect_n}人)」但 e.n={n!r} 不符"
                                   "(引擎不應依賴隱含min-troop後備分支表達群體語意, 見engine_limitations.md R33節)",
                        "evidence": clause.strip(),
                    })
                    break
    return violations


# ---------------------------------------------------------------------------
# R34(批H): 會心/奇謀措辭必須有真crit原語 —— 「禁近似令-批H」的機械化防線, 對稱既有
# R19(dmgType適用而未用)/R33(heal選標必須與本文一致)的「本文明確語意 vs parsed 欄位
# 不符」機械檢查手法, 但這裡抓的是「一整個機制家族(crit_system_primitive)是否已用真
# 原語(critUp/critDmgUp)取代EV折算」, 而非單一欄位缺失。
#
# 背景: no_approx_inventory.json crit_system_primitive族盤點時, 全庫14筆(10戰法+4裝備)
# 「會心/奇謀」相關戰法/裝備一律用crit-ev(機率×觸發幅度)EV折算成常駐amp值, 完全犧牲
# 觸發的二元性(方差)。批H新增k:"critUp"(機率, 真擲骰)/k:"critDmgUp"(觸發後傷害幅度
# 加成)取代之(見engine.js/sgz.py damage()對稱段落), 14筆逐一遷移完成, 另全庫掃描補上
# 3筆equips(長慮/逆鱗/王道)+3筆bingshu(將威/大謀不謀/出奇制勝殘留)+2筆bonds(五虎上將/
# 五子良將)共22筆。本規則是防未來新資料回歸「本文寫會心/奇謀, 卻仍用amp/mitig假裝」
# 的舊模式, 而非本次批H全庫掃描本身(本次掃描後全庫應為0違規)。
#
# 判定邏輯: 原文含「會心」或「奇謀」(游戲UI正式機制名稱, 排除純戰法/裝備自身名稱裡的
# 巧合字眼, 因為本規則吃的是 effectText/root data原文, 不是 nameZh, 「虛實奇謀」這類
# 純flavor名稱的效果本文若完全不含會心/奇謀字樣不會誤觸發, 已核對全庫此假陽性風險
# 極低——「奇謀」二字若出現在effectText內, 幾乎必定指涉暴擊機制本身, 非泛用中文詞彙,
# 與R3/R19等既有規則的關鍵字選字風格一致) + 該戰法/裝備的effects陣列裡完全沒有任何
# k in ("critUp","critDmgUp") 的效果 + 無主題相關揭露(_topic_disclosed, 見下方
# R34_TOPIC_KW, 涵蓋所有現存的合法停損案例: 百步穿楊的coef-fold結構性限制/西涼鐵騎與
# 錦帆軍等的ifLeaderIs+scale複合缺口/鋒芒畢露與大謀不謀等的無數字錨點估計值揭露) →
# 違規。
#
# 低誤報設計: 「會心」「奇謀」在effectText裡幾乎不會用於其他語意(對比R10的"目標"這種
# 泛用詞需要AMBIGUOUS_TOPIC_KW額外語境檢查, 這兩個詞在遊戲文本裡是專有機制名稱), 故
# 不需要窄化語境比對, 直接子字串搜尋即可(同R1/R3/R19對明確技術詞彙的既有慣例)。
# ---------------------------------------------------------------------------
R34_CRIT_KW_RE = re.compile(r"會心|奇謀")
R34_CRIT_KINDS = {"critUp", "critDmgUp"}
# 揭露關鍵字須指向「crit原語本身/EV折算/暴擊機制」相關的技術詞彙, 涵蓋現存全部合法
# 停損案例的實際用詞(見上方batch H各筆_note/_todo逐一核對): critUp/critDmgUp(原語
# 名稱本身)/crit_system_primitive(族名)/crit-ev(舊EV折算標記, 歷史文字提及)/折算/EV
# (泛用折算詞彙)/暴擊(中文別稱)/二元觸發/擲骰(真機率相關描述)。任一命中即視為已知
# 且已誠實揭露(同全庫_topic_disclosed既有慣例), 不要求逐字比對「critUp」三個字本身
# ——鋒芒畢露/大謀不謀等「數值缺乏原文佐證」案例的揭露文字雖已改用critUp但仍帶_est/
# _todo繼續揭露「數值本身」這個殘留問題, 同樣需要被本規則豁免(該殘留問題屬D類/待查證
# 範圍, 非R34要抓的「完全沒用crit原語」核心問題)。
R34_TOPIC_KW = ("critUp", "critDmgUp", "crit_system_primitive", "crit-ev", "折算", "EV",
                "暴擊", "二元觸發", "擲骰")


def check_r34(p, txt):
    violations = []
    if not R34_CRIT_KW_RE.search(txt):
        return violations
    effects = p.get("effects") or []
    if any(e.get("k") in R34_CRIT_KINDS for e in effects):
        return violations
    if _topic_disclosed(p, R34_TOPIC_KW):
        return violations
    m = R34_CRIT_KW_RE.search(txt)
    violations.append({
        "name": p["nameZh"], "rule": "R34",
        "message": f"原文含「{m.group(0)}」(會心=兵刃暴擊/奇謀=謀略暴擊, 批H新增k:\"critUp\""
                   "真機率原語), 但effects陣列無任何critUp/critDmgUp效果, 且無揭露"
                   "(crit_system_primitive族應已用critUp/critDmgUp取代EV折算, 見"
                   "engine_limitations.md本節)",
        "evidence": txt[:120].strip(),
    })
    return violations


# ---------------------------------------------------------------------------
# R35(批K, 禁近似令-收官永久防線): _approx 欄位永久禁止 —— 制度化「禁近似令」F~K全部戰果
# (全庫_approx從116清零至0), 任何未來新增的 _approx 欄位一律違規, 防止已清零的近似值透過
# 後續資料編輯(手動補資料/未來agy或grok外部查證誤植/reparse邏輯改動)悄悄回歸。
#
# 判定邏輯(兩層, 皆對稱既有規則的「低誤報優先」設計原則):
#   (1) 硬性(100%確定性): 對 parsed 戰法物件遞迴掃描任何層級(頂層/effects/extraHits/set/
#       choices及其巢狀effects)的 dict 是否含 "_approx" 鍵 → 違規, **無任何揭露可豁免**
#       (_approx 本身就是被禁止的標記, 不存在"已揭露的_approx"這種合法狀態, 與其餘規則的
#       「有_note/_todo等主題相關揭露即豁免」慣例不同, 這是刻意設計: R35 就是要讓 _approx
#       這個鍵完全消失, 不是要讓它"被解釋")。
#   (2) 軟性(散文包裝規避偵測): 只掃 **_todo** 欄位(不含_note)。全庫慣例: _note 是「歷史
#       敘述」欄位(記錄「批X做了什麼改動/曾經是什麼近似/為何如此決策」, 天生大量合法提及
#       「近似/EV折算」等字樣描述過去狀態, 全庫389筆戰法的_note若不分青紅皂白全文掃描,
#       誤報率高到淹沒真正的違規, 批K實測全文掃描_note會拉出200+筆歷史敘述假警報); _todo
#       則是「當下仍缺什麼」的前瞻欄位, 若_todo本身用「近似/EV折算」措辭描述現況, 才是真正
#       疑似「散文包裝規避硬性_approx檢查」的情形。_todo若含這類字樣, 且全文內找不到「未
#       建模/未實作/誠實維持/尚未/仍未/維持未/停損」等「已誠實揭露缺口」訊號詞(_todo本業
#       就該是揭露缺口, 這裡只是要求措辭清楚地說「沒做」而非「做了但是近似」)→ 違規。
# ---------------------------------------------------------------------------
R35_APPROX_KW_RE = re.compile(r"近似|EV折算|期望值折算|prob-ev|crit-ev|暫用")
R35_RESOLVED_SIGNAL_RE = re.compile(
    r"已(?:改用|解決|移除|精確|落地|建|接線|明確)|現已|取代|曾(?:是|用|近似|經)|"
    r"不再(?:是|近似|折算)|誠實(?:維持|揭露)|未建模|未實作|未建立|完全空白|尚未|仍未|維持未|停損|"
    r"無對應原語|未表達|未編碼|未知|需新增.{0,12}原語"
)


def _todo_texts(p):
    """收集戰法頂層 + 所有效果層級(effects/extraHits/choices及其巢狀effects)的「非空字串」
    _todo 文字(不含_note/_note2, 見上方 check_r35 對 _todo vs _note 語意分工的設計說明)。"""
    out = []
    v = p.get("_todo")
    if isinstance(v, str) and v.strip():
        out.append(v)
    for e in p.get("effects", []) or []:
        v = e.get("_todo")
        if isinstance(v, str) and v.strip():
            out.append(v)
    for eh in p.get("extraHits", []) or []:
        v = eh.get("_todo")
        if isinstance(v, str) and v.strip():
            out.append(v)
    for ch in p.get("choices", []) or []:
        v = ch.get("_todo")
        if isinstance(v, str) and v.strip():
            out.append(v)
        for e in ch.get("effects", []) or []:
            v = e.get("_todo")
            if isinstance(v, str) and v.strip():
                out.append(v)
    return out


def _find_approx_key(obj):
    """遞迴掃描: 任何層級的 dict 是否含 "_approx" 鍵(list 內每個元素也遞迴檢查)。"""
    if isinstance(obj, dict):
        if "_approx" in obj:
            return True
        return any(_find_approx_key(v) for v in obj.values())
    if isinstance(obj, list):
        return any(_find_approx_key(v) for v in obj)
    return False


def check_r35(p, txt):
    violations = []
    if _find_approx_key(p):
        violations.append({
            "name": p["nameZh"], "rule": "R35",
            "message": "戰法(或其效果/extraHits/set/choices任一層級)含 _approx 欄位——"
                       "禁近似令批K收官後全庫_approx應為0, 任何_approx出現一律視為違規"
                       "(即使有_note/_todo等其他揭露亦不豁免, _approx本身就是被禁止的"
                       "近似值標記, 不存在'已揭露的_approx'這種合法狀態)。",
            "evidence": "found _approx key in parsed tactic",
        })
    seen_blobs = set()
    for txt_blob in _todo_texts(p):
        if txt_blob in seen_blobs:
            continue
        seen_blobs.add(txt_blob)
        m = R35_APPROX_KW_RE.search(txt_blob)
        if m and not R35_RESOLVED_SIGNAL_RE.search(txt_blob):
            violations.append({
                "name": p["nameZh"], "rule": "R35",
                "message": f"_todo揭露文字含「{m.group(0)}」但全文找不到「未建模/未實作/"
                           "誠實維持/尚未」等清楚的缺口揭露訊號詞, 疑似現行仍生效的近似值"
                           "以_todo散文包裝規避R35硬性_approx檢查(_todo應清楚說「沒做」"
                           "而非「做了但是近似」)。",
                "evidence": txt_blob[:150].strip(),
            })
    return violations


# =============================================================================
# R36(狀態疊加語意對齊批, 2026-07-12; 狀態疊加精修批擴充, 2026-07-12): 具名狀態疊加行為
# 與NAMED_STATUS表一致 —— 對稱既有R20 capability drift慣例(_scan_engine_js_tokens/
# check_r20_capability_drift), 但R36改為「引擎原始碼結構特徵掃描」而非「能力token盤點」:
# 對每個 NAMED_STATUS_CODE_SIGNATURES 已登記簽章的具名狀態(現況涵蓋 unique/multi/
# overwrite_fallback/accumulate/conditional/unique_strongest/refresh 七類, 見
# NAMED_STATUS 各狀態 mode 欄位), 核對 sgz.py + docs/engine.js 原始碼是否仍帶有對應的
# 實作結構特徵(如反擊必須是u.counters清單+upsert_named_status, 而非單一u.counter覆蓋
# 欄位), 防止未來編輯不慎讓已修正的疊加語意悄悄退化回舊行為(如counter被改回單一覆蓋、
# 或急救去重機制被移除)。
#
# 與R1-R35(逐戰法核對「本文語意 vs parsed資料」)不同, R36核對的是「引擎程式碼本身的結構
# 不變量」, 與個別戰法的parsed資料內容本身無關——但為融入既有 lint()/run_selftest() 的
# per-tactic (p, txt) 呼叫慣例(供 --summary/--json 顯示違規清單、「R1-R36零違規」口徑
# 一致), 用 _named_status_conformance_gaps()(可覆寫來源文字, 供selftest合成樣例) 算出
# 「引擎現況是否合格」一次性結果(同一輪lint()呼叫內經_read_text_cached快取, 不重複讀檔
# 389次), 再對每個「使用了有缺陷狀態」的戰法個別歸因為違規, 讓真正回歸時能精確定位
# 「哪些戰法會受影響」而不只是一句籠統警告。
# =============================================================================
SGZ_PY_PATH = os.path.join(ROOT, "sgz.py")

# 對稱 sgz.py/docs/engine.js 的 NAMED_STATUS 表精簡副本(只留R36核對需要的mode分類;
# 完整的engine/note散文說明以雙引擎各自的定義為準, 此處不重複維護, 避免三份文字互相
# 漂移——只有mode分類本身+下方結構特徵regex需要三處一致)。
NAMED_STATUS = {
    "急救": {"mode": "overwrite_fallback"},
    "休整": {"mode": "unique"},
    "反擊": {"mode": "multi"},
    "攻心": {"mode": "multi"},
    "倒戈": {"mode": "multi"},
    "警戒": {"mode": "accumulate"}, "抵禦": {"mode": "conditional"},
    "先攻": {"mode": "unique_strongest"}, "遇襲": {"mode": "unique_strongest"},
    "虛弱": {"mode": "unique_strongest"}, "計窮": {"mode": "unique_strongest"},
    "繳械": {"mode": "unique_strongest"}, "震懾": {"mode": "unique_strongest"},
    "混亂": {"mode": "unique_strongest"}, "洞察": {"mode": "unique_strongest"},
    "嘲諷": {"mode": "unique_strongest"}, "灼燒": {"mode": "refresh"},
    "中毒": {"mode": "refresh"}, "潰逃": {"mode": "refresh"},
}

# 各已確認具名狀態在雙引擎原始碼中應存在的結構特徵(正則, 對sgz.py/docs/engine.js 原始碼
# 文字直接搜尋)。找不到視為「結構退化」(regression)。只核對「有無此段落存在」, 不執行程式碼、
# 不判斷語意是否正確(低召回但零誤報優先, 與全庫既有規則設計原則一致)。
#
# 狀態疊加精修批(2026-07-12)新增: 急救(unique→overwrite_fallback細化, 簽章改認
# _heal_candidates/suppressedNamedStatus getter)、攻心/倒戈(簽章改認this.lifesteals多實例
# 清單, 取代前批已作廢的addbonus("lifesteal")單一標量寫法)、警戒/抵禦(共用pushBlock內的
# isDeflect/existingN條件分支, 兩者結構上不可分割, 用同一組簽章)、繳械/計窮/震懾/混亂/先攻/
# 遇襲/洞察/嘲諷(共用applyControlDur()函式存在與否, 8個具名狀態底層是同一份「同等或更強
# 擋新」邏輯)、灼燒/中毒/潰逃(共用k=="dot"分支內的dotKey覆蓋比對邏輯, DoT家族3個具名狀態
# 底層是同一套refresh機制)。虛弱(unique_strongest, 但本批分析後未改動底層push_add/amp
# 機制, 見NAMED_STATUS["虛弱"].note)未登記簽章(該機制被全庫數十筆戰法共用, 若損壞會被
# 其他既有規則/測試更快攔截, 專屬R36簽章價值低, 刻意不登記, 對稱既有pending項目「無簽章
# 則不核對」的既有容錯行為, 不會誤報)。
NAMED_STATUS_CODE_SIGNATURES = {
    "反擊": {
        "sgz.py": (r"self\.counters\s*=\s*\[\]", r"upsert_named_status\(u\.counters,"),
        "docs/engine.js": (r"this\.counters\s*=\s*\[\];", r"upsertNamedStatus\(u\.counters,"),
    },
    "急救": {
        "sgz.py": (r"self\._heal_candidates\s*=\s*\[\]", r"def suppressed_named_status\(self\)"),
        "docs/engine.js": (r"this\._healCandidates\s*=\s*\[\];", r"get suppressedNamedStatus\(\)"),
    },
    "休整": {
        "sgz.py": (r'_rg_payload = \[amt_r, e\.get\("dur", 2\), "休整"',),
        "docs/engine.js": (r'rgPayload = \[amtR, e\.dur \?\? 2, "休整"',),
    },
    "攻心": {
        "sgz.py": (r"self\.lifesteals\s*=\s*\[\]", r"upsert_named_status\(u\.lifesteals,"),
        "docs/engine.js": (r"this\.lifesteals\s*=\s*\[\];", r"upsertNamedStatus\(u\.lifesteals,"),
    },
    "倒戈": {
        "sgz.py": (r"self\.lifesteals\s*=\s*\[\]", r"upsert_named_status\(u\.lifesteals,"),
        "docs/engine.js": (r"this\.lifesteals\s*=\s*\[\];", r"upsertNamedStatus\(u\.lifesteals,"),
    },
    "警戒": {
        "sgz.py": (r"is_deflect = val >= 0\.999",),
        "docs/engine.js": (r"isDeflect = val >= 0\.999",),
    },
    "抵禦": {
        "sgz.py": (r"is_deflect = val >= 0\.999", r"existing_n = sum\(b\[.n.\] for b in self\.block"),
        "docs/engine.js": (r"isDeflect = val >= 0\.999", r"existingN = this\.block\.reduce"),
    },
    "計窮": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "繳械": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "震懾": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "混亂": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "先攻": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "遇襲": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "洞察": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "嘲諷": {
        "sgz.py": (r"def apply_control_dur\(",), "docs/engine.js": (r"function applyControlDur\(",),
    },
    "灼燒": {
        "sgz.py": (r"_dot_key = _dot_status_name or src",), "docs/engine.js": (r"dotKey = dotStatusName \|\| src",),
    },
    "中毒": {
        "sgz.py": (r"_dot_key = _dot_status_name or src",), "docs/engine.js": (r"dotKey = dotStatusName \|\| src",),
    },
    "潰逃": {
        "sgz.py": (r"_dot_key = _dot_status_name or src",), "docs/engine.js": (r"dotKey = dotStatusName \|\| src",),
    },
}


def _read_text_cached(path, _cache={}):
    """R36專用: 讀檔內容, 同一輪lint()呼叫內只讀一次(_cache用可變預設引數當簡易
    memoization, 刻意的常見Python手法, 非bug)。找不到檔案回傳None(呼叫端視為「無法核對」
    而跳過, 不誤報)。"""
    if path in _cache:
        return _cache[path]
    try:
        with open(path, encoding="utf-8") as f:
            content = f.read()
    except OSError:
        content = None
    _cache[path] = content
    return content


def _named_status_conformance_gaps(sgz_src=None, js_src=None):
    """R36核心掃描: 回傳 {status_name: bool}(True=結構特徵缺失, 視為違規)。sgz_src/js_src
    可覆寫(供selftest傳入合成原始碼片段字串, 不觸碰真實檔案; 預設None時讀取真實sgz.py/
    docs/engine.js, 走_read_text_cached)。狀態疊加精修批: 篩選條件由「mode in
    (unique,multi)」簡化為「NAMED_STATUS_CODE_SIGNATURES 有登記該狀態的簽章」——兩者
    在既有3項(反擊/急救/休整)上等價, 但此寫法讓新增的簽章(警戒/抵禦/控制類/DoT類)
    自動被納入核對範圍, 不需要每次新增mode分類時額外同步這裡的白名單元組; 沒有登記簽章的
    狀態(現況: 虛弱, 見上方註解; 以及理論上未來新增但尚未補簽章的狀態)一律跳過, 不誤報。"""
    if sgz_src is None:
        sgz_src = _read_text_cached(SGZ_PY_PATH)
    if js_src is None:
        js_src = _read_text_cached(ENGINE_JS_PATH)
    gaps = {}
    for name in NAMED_STATUS:
        sigs = NAMED_STATUS_CODE_SIGNATURES.get(name)
        if not sigs:
            continue
        bad = False
        if sgz_src is not None:
            for pat in sigs.get("sgz.py", ()):
                if not re.search(pat, sgz_src):
                    bad = True
                    break
        if not bad and js_src is not None:
            for pat in sigs.get("docs/engine.js", ()):
                if not re.search(pat, js_src):
                    bad = True
                    break
        gaps[name] = bad
    return gaps


# k類型 → NAMED_STATUS狀態名(供R36逐戰法歸因; heal的急救另外特判, 見_tactic_named_statuses,
# 因heal必須同時檢查when.on才算「反應式急救」, 不是所有k=="heal"都算)。lifesteal同時對應
# 攻心/倒戈兩個名稱(資料層無法區分, 兩者現行走同一套engine機制)。狀態疊加精修批新增:
# dot(k=="dot"本身無法單獨判斷是灼燒/中毒/潰逃/水攻/沙暴/叛逃中哪一種具名狀態, 保守全部
# 歸因, 因三者底層是同一套refresh機制, 只要用到dot就適用)、control系8種(stun/silence/
# disarm/chaos/first/ambush/insight/taunt 各自1:1對應到震懾/計窮/繳械/混亂/先攻/遇襲/
# 洞察/嘲諷, 底層共用同一份applyControlDur)。block(警戒/抵禦, 依val<1.0與否二分)與
# amp(val<=-1.0時歸因虛弱, 但虛弱無登記簽章故不影響核對)兩者無法用純k映射(需檢查e.val),
# 於下方 _tactic_named_statuses() 的 walk() 內特判, 不放進此靜態字典。
R36_K_TO_STATUS = {
    "counter": "反擊", "regen": "休整", "lifesteal": ("攻心", "倒戈"),
    "dot": ("灼燒", "中毒", "潰逃"),
    "stun": "震懾", "silence": "計窮", "disarm": "繳械", "chaos": "混亂",
    "first": "先攻", "ambush": "遇襲", "insight": "洞察", "taunt": "嘲諷",
}


def _tactic_named_statuses(p):
    """掃描單一parsed戰法(含effects/extraHits/choices巢狀effects)用到的NAMED_STATUS
    (已登記簽章的具名狀態項)集合, 供R36歸因——找出「這個戰法會受到哪些具名狀態的引擎行為
    影響」。"""
    names = set()

    def walk(effs):
        for e in (effs or []):
            k = e.get("k")
            mapped = R36_K_TO_STATUS.get(k)
            if isinstance(mapped, tuple):
                names.update(mapped)
            elif mapped:
                names.add(mapped)
            if k == "heal" and (e.get("when") or {}).get("on") in ("attacked", "damaged"):
                names.add("急救")
            # 狀態疊加精修批: block(警戒/抵禦) 依資料層原始val(縮放前)二分, 對稱引擎
            # push_block()/pushBlock() 既有 val>=0.999 判準(見sgz.py/docs/engine.js
            # 對應段落), 現況全庫資料的block val不論是否帶scale, 縮放前的原始值本身已
            # 落在其所屬family的清楚範圍內(抵禦恆為1.0, 警戒恆<1.0且capVal<=0.8), 足夠
            # 供lint歸因使用(僅供「哪些戰法受影響」的低風險提示, 非精確結算引擎)。
            if k == "block":
                names.add("抵禦" if (e.get("val", 1.0) >= 0.999) else "警戒")
            # amp(val<=-1.0) 對應虛弱, 但虛弱未登記簽章(見NAMED_STATUS_CODE_SIGNATURES
            # 註解), 此處仍記入names(供未來若補簽章時歸因立即可用), 不影響現況核對結果。
            if k == "amp" and (e.get("val") or 0) <= -1.0:
                names.add("虛弱")

    walk(p.get("effects"))
    for eh in p.get("extraHits", []) or []:
        walk([eh])
    for ch in p.get("choices", []) or []:
        walk(ch.get("effects"))
    return names


def check_r36(p, txt, _gaps=None):
    """R36: 具名狀態疊加行為與NAMED_STATUS表一致。_gaps(可選)供selftest直接傳入合成的
    conformance結果, 略過真實檔案掃描(對稱其餘規則selftest不依賴真實資料的設計原則);
    預設None時呼叫_named_status_conformance_gaps()核對真實sgz.py/docs/engine.js。"""
    gaps = _gaps if _gaps is not None else _named_status_conformance_gaps()
    violations = []
    for name in sorted(_tactic_named_statuses(p)):
        if gaps.get(name):
            violations.append({
                "name": p["nameZh"], "rule": "R36",
                "message": f"具名狀態「{name}」在 sgz.py/docs/engine.js 原始碼中缺少對應的"
                           "結構特徵(見NAMED_STATUS_CODE_SIGNATURES), 疑似regression(如"
                           "counter被改回單一覆蓋欄位、或急救去重機制被移除)——本戰法使用"
                           f"「{name}」, 其執行期行為現況可能不正確。",
                "evidence": f"status={name}, mode={NAMED_STATUS[name]['mode']}",
            })
    return violations


# ---------------------------------------------------------------------------
# R37(行為稽核修復批M): 揭露過期 —— _note/_todo/_note2/_note_self明確以「原文[為/是/:/：]?
# 「...」/『...』」句型引用一段文字, 應該逐字對應現行data/tactics.json的effectText。若
# 本文自身文字已修正/改版, 但揭露引用的片段從未跟進更新, 會出現「引用的原文根本不在目前
# effectText裡」的落差——夢中弒臣即此案例的直接觸發背景: _note引用「戰鬥第3回合起,25%->50%
# 機率獲得反擊狀態,傷害率150%,直到戰鬥結束」, 但此段文字在現行data/tactics.json完全不
# 存在, 現行文字是「...則有25%→50%機率獲得100%規避（免疫傷害），持續1回合」——揭露內容
# 已與本文脫節而不自知, 是lint既有規則結構上無法檢測的維度(R14只抓「_note聲稱的數值」
# 與「資料實際值」矛盾, 不抓「_note聲稱的原文」與「現行effectText」是否相符)。
#
# 低誤報設計(全庫113筆初版誤報後校準, 見批M任務背景實測): 本庫「原文「...」」句型的
# 實際寫作慣例遠比字面「逐字引號引用」寬鬆——絕大多數(全庫實測113/373)是「摘要/意譯」
# 而非「逐字全文引用」(如一力拒守_note「原文「自身為副將時，兵力恢復受武力影響」」對照
# 現行effectText實際是「自身為副將時，統率提升和兵力恢復受武力和智力較高一項影響」,
# 摘要但語意不衝突), 若要求整段逐字比對(即使容忍空白/箭頭/百分號排版差異)會把這種
# 正常摘要寫法大量誤判為「過期」。改採更窄但高精準度的訊號——本次落差(夢中弒臣)的
# 真正特徵不是「不是逐字引用」, 而是「引用內含的具體百分比數字, 在現行effectText裡
# 完全找不到任何一個」(夢中弒臣引用「傷害率150%」, 現行文字卻是「100%規避」, 150這個
# 數字現行文字裡完全不存在; 對比一力拒守的摘要式引用根本不含任何百分比數字, 無從比較
# 也無從產生這種矛盾):
# - 只認明確的引用句型「原文[為/是/:/：]?「...」」或『...』, 且引用內容長度>=12字。
# - 引用內容逐字(容忍空白/箭頭/百分號排版差異)出現在現行effectText即視為通過。
# - 否則, 只在「引用內容含至少一個百分比數字」且「現行effectText本身也含至少一個百分比
#   數字(txt_pcts非空——若root effectText本身是無具體數字的精簡摘要版本, 如監統震軍/
#   揮兵謀勝/鎮扼防拒等INHERITANCE來源常見形態, 沒有『數字』可比對, 不應被本規則要求
#   數字相符, 這是root data本身的既有形態而非本規則管轄的「過期」)」且「引用的百分比
#   數字集合不是現行文字百分比數字集合的子集(即引用內至少一個數字在現行文字完全找不到
#   對應, 用子集判定而非交集判定, 因為stale引用常與現行文字共享部分未變的數字, 只有
#   關鍵數字被替換, 見夢中弒臣「25%→50%機率獲得...150%」與現行「25%→50%機率獲得...
#   100%」共享25/50但150已不存在, 純交集判定會因25/50有交集而漏抓; 反例克敵制勝
#   「70%」vs 現行「180%/85%/90%」完全無交集, 子集判定同樣抓到, 經核對top-level
#   _note已用「(sic,定稿本文為85%)」自行注記此為stale, 佐證此訊號設計方向正確)」
#   時才判定違規。
# - 百分比抽取需處理「N→M%」範圍簡寫(僅末位數字帶%, 如「21→42%」實際語意是
#   「21%→42%」但前半段數字本身未重複寫%符號)——若只抓「數字緊鄰%」會漏掉範圍前半的
#   min-level數字, 導致「_note引用min-level數字(如21%)但只抓得到root文字裡的
#   max-level數字(42%)」被誤判為不存在(扶危定傾/整軍經武皆是此排版慣例, 而非數字
#   真的過期)。
# - txt為空(本文缺失/損毀)不判定, 該類問題另有維護規約處理, 非本規則範圍。
# ---------------------------------------------------------------------------
R37_QUOTE_RE = re.compile(r"原文(?:為|是|[:：])?[「『]([^」』]{12,})[」』]")
R37_PCT_RANGE_RE = re.compile(r"(\d+(?:\.\d+)?)~(\d+(?:\.\d+)?)%")  # N~M%(已正規化箭頭)範圍簡寫, 兩端皆算百分比
R37_PCT_SINGLE_RE = re.compile(r"(\d+(?:\.\d+)?)%")


def _normalize_for_quote_compare(s):
    """移除空白並統一常見排版變體(箭頭/百分號), 供R37比對用——只容忍格式差異, 不容忍
    內容差異。"""
    s = re.sub(r"\s+", "", s)
    s = s.replace("→", "~").replace("->", "~").replace("-", "~")
    s = s.replace("％", "%")
    return s


def _extract_pcts(norm_s):
    """從已正規化(箭頭統一為~)的字串抽取所有百分比數字, 含「N~M%」範圍簡寫的兩端
    (見R37 docstring說明)。"""
    pcts = set()
    for a, b in R37_PCT_RANGE_RE.findall(norm_s):
        pcts.add(a)
        pcts.add(b)
    pcts.update(R37_PCT_SINGLE_RE.findall(norm_s))
    return pcts


def check_r37(p, txt):
    violations = []
    if not txt:
        return violations
    norm_txt = _normalize_for_quote_compare(txt)
    txt_pcts = _extract_pcts(norm_txt)
    for text, scope, field_src in _collect_disclosure_texts(p):
        for m in R37_QUOTE_RE.finditer(text):
            quote = m.group(1)
            norm_quote = _normalize_for_quote_compare(quote)
            if norm_quote in norm_txt:
                continue  # 逐字相符(容忍排版差異), 非違規
            quote_pcts = _extract_pcts(norm_quote)
            if not quote_pcts or not txt_pcts:
                continue  # 引用或現行文字任一方無百分比數字可比對, 保守不判定(避免高誤報, 見一力拒守型摘要)
            if quote_pcts <= txt_pcts:
                continue  # 引用的百分比數字皆仍存在於現行文字中(子集), 非違規
            violations.append({
                "name": p["nameZh"], "rule": "R37",
                "message": f"{scope}揭露文字以「原文...」句型引用的片段, 內含百分比數字"
                           f"{sorted(quote_pcts)}, 其中至少一個在現行data/tactics.json的"
                           f"effectText(百分比數字{sorted(txt_pcts)})中完全找不到對應, "
                           "疑似本文已修正但揭露從未跟進重建(見夢中弒臣precedent)",
                "evidence": quote[:120],
            })
    return violations


# ---------------------------------------------------------------------------
# R38(行為稽核修復批M): 副將身份揭露一致性防線 —— 對稱既有R27(主將身份鏡像規則), 原文含
# 「自身為副將時/若自己為副將/自身若為副將/若為副將/自身不為主將時」等施放者副將身份條件式
# 加成措辭, 但戰法整體既無ifSub(批52原語, 效果級「施放者須為隊伍副將(非index 0)」布林
# 閘門, 對稱ifLeader)/scaleIfSub(批52c, 縮放版本, 一力拒守precedent)、且無任何提及
# 「副將/ifSub」字面的揭露文字, 視為「副將身份條件式加成被沉默省略」的違規。
#
# 本規則的直接觸發背景: 全庫373筆行為稽核(scratchpad/behavior_audit.json)發現e.ifSub
# (批52新增)全庫使用次數為0, 至少5筆(殿後/折衝禦侮/氣凌三軍/陷陣突襲/竊幸乘寵)明確可用
# 此原語卻從未接線, 其中殿後/氣凌三軍的_todo/_note甚至完全空白(零揭露), 折衝禦侮/陷陣
# 突襲的_todo/_note技術理由已過期(聲稱引擎無此判斷原語, 但e.ifSub批52已存在)。
#
# 掃描範圍/低誤報設計對稱R27: 戰法級全文掃描(非效果級窄化, 「若為副將」條件通常修飾整句
# 效果描述中的某個數值, 不對應單一固定k類別)、版本區塊感知(split_version_blocks, 只在
# 含匹配措辭的版本區塊內核對)、不強制要求ifSub欄位本身(若原文是縮放式複合語意, ifSub
# 二元閘門無法精確表達時, 補一則提及「副將」字面的_todo誠實揭露即可豁免, 同R27設計哲學)。
# 刻意排除「若我軍副將(存活)」句型(酒池肉林等team-composition語意: 檢查隊伍是否仍有副將
# 存活, 與「施放者自身是否為副將」是完全不同的條件方向, 若誤含入會把team-wide存活檢查
# 誤判成ifSub缺口, 見批M任務背景全庫grep核對)。
# ---------------------------------------------------------------------------
R38_SUB_COND_RE = re.compile(r"自身為副將時|若自己為副將|自身若為副將|若為副將|自身不為主將")
R38_TOPIC_KW = ("副將", "ifSub", "非主將")


def _has_if_sub(p):
    if p.get("ifSub"):
        return True
    for e in p.get("effects") or []:
        if e.get("ifSub") or e.get("scaleIfSub"):
            return True
    for eh in p.get("extraHits") or []:
        if eh.get("ifSub"):
            return True
    for ch in p.get("choices") or []:
        if ch.get("ifSub"):
            return True
        for e in ch.get("effects") or []:
            if e.get("ifSub"):
                return True
    return False


def check_r38(p, txt):
    violations = []
    if _has_if_sub(p):
        return violations
    for block in split_version_blocks(txt):
        for clause in split_clauses(block):
            m = R38_SUB_COND_RE.search(clause)
            if not m:
                continue
            if _topic_disclosed(p, R38_TOPIC_KW):
                return violations
            violations.append({
                "name": p["nameZh"], "rule": "R38",
                "message": f"原文「{m.group(0)}」為施放者副將身份條件式加成, 但戰法/效果皆無"
                           "ifSub(批52原語, 對稱ifLeader)/scaleIfSub, 且無提及「副將/ifSub」"
                           "的揭露文字, 副將身份加成完全被沉默省略",
                "evidence": clause.strip()[:120],
            })
            break
        if violations:
            break
    return violations


# R39(批114: 指揮戰法增減益prep鎖定全庫掃蕩, user定則2026-07-24「指揮戰法增減益幾乎都是
# 準備階段」): scaleAtPrep欄位完整性防線 —— type:"command"戰法內, 「增減益類」k(數值本身或
# 觸發機率「受X屬性影響」的buff/debuff族原語)只要帶e["scale"]或e["rateScale"]任一者, 就必須
# 顯式標e["scaleAtPrep"](true=依定則prep鎖定, false=user戰報逐一點名的顯式豁免), 完全缺此
# 欄位視為違規(「幾乎都是」的預設套用被沉默漏標, 而非有意識豁免)。
#
# 範圍界定(對稱R38等既有規則的低誤報設計, 非文字比對規則, 純結構掃描, 不依賴effectText):
# - 只檢查 p["type"]=="command"(user定則原話明確限定「指揮戰法」, 不擴及active/passive/
#   charge/building——這些型態的「受X影響」縮放不在本次user定則討論範圍內, 維持既有行為)。
# - R39_APPLICABLE_KINDS(增減益類k白名單): amp/mitig/stat/critUp/critDmgUp(會心/奇謀機率與
#   幅度)/rateup/chargeup(主動/突擊發動機率提升)/dodge(規避)/lifesteal(攻心倒戈)/block(格擋
#   抵禦警戒)/stealStat(偷屬性)——直接取自批113附錄b113_command_scale_inventory.txt(「全庫
#   type==command戰法效果帶scale欄位清單」, 79筆窮舉掃描結果實證: amp/mitig/stat/stealStat/
#   lifesteal/critUp/block/rateup八種即為現行全部帶scale的k, 見批114報告逐筆分類表)+task原文
#   明確追加點名的chargeup/dodge(現行資料尚無實例掛此二者+scale/rateScale組合, 純forward-
#   looking防線, 零現行影響)。
# - R39_EXCLUDED_KINDS(排除, 即使帶scale也不算違規, 維持動態不鎖定): heal/regen(治療類)、dot
#   (傷害載體類)——user措辭「增減益」明確不含治療/傷害本身(見批114報告排除理由)。
# - 其餘k(immune/gangyi/insight/strike/preAttackHook/stackCounter/capture/recast等現行
#   個別存在rateScale或scale但屬控制狀態/機制觸發族而非「增減益數值」本身的原語)不在R39白/黑
#   名單內, 本規則刻意不對其下判斷(無法從79筆窮舉實證得知user定則是否意在涵蓋, 依全庫「無法
#   判斷時保守維持既有行為, 不擅自擴大範圍」慣例, 見NAMED_STATUS「休整」同款保守取捨), 待
#   user未來若有戰報樣本觸及這些k再個別裁決是否併入白名單。
# - e["scaleAtPrep"]==False(顯式豁免)與True皆視為「已裁決」, 不觸發違規——本規則只抓「完全
#   缺此欄位」的沉默漏標, 不對user已明確裁決的個別豁免案例有意見。
#
# 純結構掃描(不掃effectText/txt), 故不受lint()主迴圈「effectText缺失則整戰法跳過全部規則」
# 既有閘門限制(見lint()對R39的特別繞行, 對稱R36-live全庫實掃描precedent但走法不同: R36-live
# 是--selftest專屬的額外驗證段, R39則是lint()本身正式產出的一部分, 需要無論有無effectText
# 都對全庫command戰法生效, 見lint()函式內註解)。
R39_APPLICABLE_KINDS = {
    "amp", "mitig", "stat", "critUp", "critDmgUp", "rateup", "chargeup", "dodge",
    "lifesteal", "block", "stealStat",
}
R39_EXCLUDED_KINDS = {"heal", "regen", "dot"}


def check_r39(p, txt):
    violations = []
    if p.get("type") != "command":
        return violations
    for i, e in enumerate(p.get("effects") or []):
        k = e.get("k")
        if k in R39_EXCLUDED_KINDS or k not in R39_APPLICABLE_KINDS:
            continue
        if not (e.get("scale") or e.get("rateScale")):
            continue
        if "scaleAtPrep" in e:
            continue  # true(prep鎖定)或顯式false(user豁免)皆視為已裁決
        violations.append({
            "name": p["nameZh"], "rule": "R39",
            "message": f"效果[{i}](k=\"{k}\")為指揮戰法增減益類數值縮放且帶scale/rateScale, "
                       "依user定則(2026-07-24「指揮戰法增減益幾乎都是準備階段」)應標"
                       "scaleAtPrep(true或顯式false豁免), 但完全缺此欄位(沉默漏標)",
            "evidence": f"k={k}, scale={e.get('scale')!r}, rateScale={e.get('rateScale')!r}",
        })
    return violations


# =============================================================================
# R40(批125, 永久防線): 雙引擎k分支集合必須相等 ——「本次事故」的起源: 批122-124上線6個
# 新原語(lockFocus/duel/either/armNormalFollow/extendAllyAppliedDebuff/normalLock)只補了
# sgz.py(Python引擎, sgz.py test的權威實作), docs/engine.js(JS引擎, 驅動網頁app.js與聯賽
# league.js的實際模擬)整整落後6個原語且無人察覺, 直到批125統籌實證診斷才發現(trace印出
# 「▸ lockFocus → 李典」「▸ duel → 呂布、曹仁、于禁」這類generic fallback行——JS的
# applyEffects從armConsume直接落到strike, 完全沒有這6個k的分支, 帶這些機制的戰法在網頁/
# 聯賽端從未真正執行過, 只是靜默落到後面的通用dests描述行)。sgz.py斷言測試(#1-407)只驗
# Python側, 從未驗到JS這半邊, 使這個「雙引擎有一側嚴重落後」的缺口潛伏了一整個批次周期
# 才被抓到。本規則機械化防止此類事故再次發生, 對稱R36(具名狀態結構特徵掃描)「全域檢查+
# 逐戰法歸因」的既有架構(見_named_status_conformance_gaps/_tactic_named_statuses/
# check_r36三段式設計), 移植到「k分支集合」這個新維度。
#
# 掃描方法: 解析docs/engine.js與sgz.py原始碼裡「k變數(含e.k/t0.k等物件屬性存取形式)與
# 字串字面值的(不)相等比較」全部token(R40_JS_K_TOKEN_RE/R40_PY_K_TOKEN_RE, 涵蓋正向
# dispatch如`k === "duel"`與guard-clause如`e.k !== "extendBuff"`), 取兩側token集合的
# 對稱差集(只在其中一側出現), 扣除R40_EXEMPT豁免清單後即為「雙引擎k分支不對稱」清單。
# 刻意只鎖定「k」這個變數名(對稱task原文字面範圍「k === "x"」/「k == "x"」)——不含
# hookKind/hk等二級dispatch變數(如probMitig/stepMitig/deferSettle三者是preDmgHook消費端
# 內部依h.hookKind分派, 已由PER_KIND_FIELDS["preDmgHook"]管轄, 非本規則關切的一級
# k-dispatch集合), 也不含戰法type(如"charge"型態本身)。
#
# 逐一判定「不同實作形狀但同語意, 非真缺口」的既有k(工單A殘餘查核, 皆已逐一讀原始碼核對,
# 非臆測, 因兩側皆無「k===」/「k==」字面比較樣式而完全不進本規則的token集合, 不需要列入
# R40_EXEMPT, 純供報告存證):
#   - enemyLeaderStrike: 兩引擎皆改用when.on==="enemyLeaderAction"反應式掛鉤(見
#     enemyLeaderActionEffectTacs/resolveEnemyLeaderAction()與sgz.py對應
#     enemy_leader_action_effect_tacs/resolve_enemy_leader_action()), 非k派發, 威武並昭
#     已實測正常運作(統籌批125前置實證)。
#   - probMitig/stepMitig/deferSettle: 兩引擎皆是preDmgHook消費端內部依h.hookKind(非k)
#     分派(見damage()/伤害結算前攔截段落), 對稱存在, PER_KIND_FIELDS["preDmgHook"]已登記。
#   - charge: 戰法頂層type=="charge"型態的完整突擊/recast/teamMaxSpeed派發管線(非k值本身),
#     見fireChargeOnce()/_fire_charge_once()兩引擎對稱實作(批124解煩衛驗收確認)。
# =============================================================================
R40_JS_K_TOKEN_RE = re.compile(r'\bk\s*[!=]==?\s*"([A-Za-z_][A-Za-z0-9_]*)"')
R40_PY_K_TOKEN_RE = re.compile(r'\bk\s*[!=]=\s*"([A-Za-z_][A-Za-z0-9_]*)"')

# 豁免清單: 每筆皆為查證後的個案理由, 非籠統放行(對稱R24_TOPIC_KW/R20-drift等既有規則的
# 「登記即需附理由」慣例)。
R40_EXEMPT = {
    "extendBuff": (
        "監統震軍/奉令平虜等使用的k值, 兩引擎皆真實支援, 純屬regex樣式差異的假性單邊落差:"
        " sgz.py buffed_for()用「e.get(\"k\") not in (\"extendBuff\", \"statOnBuff\")」的"
        "tuple成員判斷(guard clause), 對稱engine.js buffedFor()「e.k !== \"extendBuff\" && "
        "e.k !== \"statOnBuff\"」的連續!==寫法, 兩者語意完全對稱只是Python慣用tuple、JS"
        "慣用連續不等式——R40的正則鎖定「bare k與(不)相等運算子的逐一字面比較」樣式,"
        "天生抓不到tuple-membership語法, 此為regex掃描法的已知局限, 非真缺口(sgz.py測試"
        "292號「奉令平虜全戰法重建」已端到端驗證此機制運作正常)。",
    ),
    "rateScale": (
        "regex假陽性, 非真實k-token——sgz.py測試輔助程式碼內多處用dict comprehension"
        "「{k: v for k, v in x.items() if k != \"rateScale\"}」建立排除特定欄位的效果dict"
        "副本(如319號測試grbj_imm_nosc319樁), 這裡的k是「dict.items()泛用鍵值對迭代變數」,"
        "與「效果種類dispatch的k」是完全不相關的同名變數重用(合法但語意無關的Python變數名"
        "巧合), 純屬本規則正則掃描範圍(整份sgz.py原始碼, 含測試區塊)過寬撞到的巧合。"
        "rateScale本身是KNOWN_EFFECT_FIELDS已登記的全域已知效果欄位(非k值), 兩引擎皆支援"
        "(applyEffects/apply_effects的eRate計算段落), 非缺口。",
    ),
    "when": (
        "regex假陽性, 非真實k-token, 成因同rateScale——sgz.py測試輔助dict comprehension"
        "「{k: v for k, v in _ls402.items() if k != \"when\"}」(402號測試樁)撞到同名泛用"
        "迭代變數k, 與效果dispatch的k無關。when本身是KNOWN_EFFECT_FIELDS已登記的全域已知"
        "效果欄位(反應式回合窗/事件閘門), 兩引擎皆支援, 非缺口。",
    ),
}


def _r40_extract_tokens(src, pattern):
    if src is None:
        return None
    return set(pattern.findall(src))


def r40_k_token_diff(js_src=None, py_src=None):
    """R40核心掃描: 回傳(diff, js_tokens, py_tokens)。diff=扣除R40_EXEMPT後仍不對稱的k
    token集合。js_src/py_src可覆寫(供selftest傳入合成原始碼片段字串, 不觸碰真實檔案;
    預設None時經_read_text_cached讀取真實docs/engine.js/sgz.py, 同一輪lint()呼叫內只讀
    一次)。找不到檔案(理論上不應發生)回傳(set(), set(), set()), 呼叫端視為「無法核對」
    而跳過, 不誤報。"""
    if js_src is None:
        js_src = _read_text_cached(ENGINE_JS_PATH)
    if py_src is None:
        py_src = _read_text_cached(SGZ_PY_PATH)
    js_tokens = _r40_extract_tokens(js_src, R40_JS_K_TOKEN_RE)
    py_tokens = _r40_extract_tokens(py_src, R40_PY_K_TOKEN_RE)
    if js_tokens is None or py_tokens is None:
        return set(), set(), set()
    diff = (js_tokens ^ py_tokens) - set(R40_EXEMPT)
    return diff, js_tokens, py_tokens


def _tactic_k_tokens(p):
    """掃描單一parsed戰法(含effects/extraHits/choices巢狀effects/choices分支自身choices)
    用到的k值集合, 供R40逐戰法歸因——對稱R36 _tactic_named_statuses()的既有寫法。"""
    tokens = set()

    def walk(effs):
        for e in (effs or []):
            k = e.get("k")
            if k:
                tokens.add(k)
            for ch in e.get("choices") or []:  # k=="either"的choices子效果陣列
                if ch.get("k"):
                    tokens.add(ch["k"])

    walk(p.get("effects"))
    for eh in p.get("extraHits", []) or []:
        walk([eh])
    for ch in p.get("choices", []) or []:
        walk(ch.get("effects"))
    return tokens


def check_r40(p, txt, _diff=None):
    """R40: 本戰法使用的k值若落在雙引擎不對稱集合(diff)內, 判定違規——精確指出「哪些戰法
    會受到雙引擎落差影響」, 而非只有一句籠統的全域警告。_diff(可選, set)供selftest直接
    傳入合成的不對稱token集合, 略過真實檔案掃描(對稱check_r36的_gaps參數設計); 預設None
    時呼叫r40_k_token_diff()核對真實docs/engine.js/sgz.py。"""
    diff = _diff if _diff is not None else r40_k_token_diff()[0]
    if not diff:
        return []
    violations = []
    used = _tactic_k_tokens(p) & diff
    for tok in sorted(used):
        violations.append({
            "name": p["nameZh"], "rule": "R40",
            "message": f"本戰法使用的k值 {tok!r} 在雙引擎(docs/engine.js vs sgz.py)間不對稱"
                       "(其中一側缺少對應k分支, 且未列入R40_EXEMPT豁免清單)——本戰法的這段"
                       "機制可能在缺少該分支的那個引擎上完全不執行(見批125批126 6原語JS"
                       "缺席事故, r40_k_token_diff()節)",
            "evidence": f"k={tok}",
        })
    return violations


# =============================================================================
# R41(批127, 永久防線): 雙引擎「行為級」parity煙霧測試 —— R40只驗「k分支集合是否對稱存在」
# (靜態文字掃描), 抓不到「兩側都有這個k分支, 但實際計算/gating行為不同」這一類更隱蔽的分歧
# (本批事故實錘: sgz.py的apply_passives()緣分迴圈漏傳broadcast_only=broadcast_only給
# apply_effects(), 使緣分stat/mitig效果隨每回合broadcastOnly廣播重複套用、8回合滾雪球疊到
# ~2.77倍——docs/engine.js/sgz.py兩側「緣分」k分支集合(k=="stat"/"mitig")本身完全對稱,
# R40抓不到, 只有實際跑一場對局比對雙方winA才會現形, 見同批「呂布/趙雲/關羽 vs 諸葛亮/周瑜/
# 司馬懿」JS93.7% vs Python 19%事故。第二例: docs/engine.js的onHitTacs/onDealTacs用裸
# `t.when.on === "attacked"`字面比較, 對when.on為陣列(虎侯批126改為when.on:["attacked",
# "dealtDamage"]表達OR語意)恆假, 導致虎侯在JS端完全不觸發——這也是兩側「onHitTacs」機制
# 本身都存在, R40抓不到的「同k不同行為」)。
#
# 設計: 固定5組小隊對局(R41_SMOKE_GROUPS, 涵蓋批125新補6原語duel/either/lockFocus/
# armNormalFollow/extendAllyAppliedDebuff/normalLock, 以及本批發現的緣分/虎侯陣列on值
# 場景), 各跑n=R41_SMOKE_N場, Python側直接import sgz呼叫simulate(), JS側用subprocess呼叫
# node跑r41_parity_smoke.js(對稱同一份GROUPS清單, 手動雙寫維護, 見該檔頂端註解)。逐組計算
# |winA_js - winA_py|(百分點), 超過R41_SMOKE_THRESHOLD_PP即判定失敗——閾值刻意抓得比
# R40_EXEMPT/R36等「靜態」規則寬鬆許多(20pp, 對比n=100/組的統計雜訊實測通常<10pp, 而
# 本批兩起真事故的Δ量級分別是73pp/36pp, 留有充分安全邊際, 見scratchpad/b127_*驗證腳本),
# 避免n較小(為了selftest秒殺)帶來的抽樣雜訊誤報, 同時仍能穩定抓到「同k不同行為」級的真分歧。
#
# 只在 --selftest 執行(不進入lint()的逐檔案全庫掃描, 因為這條規則不是「掃描tactics_parsed.json
# 找出某戰法的資料問題」, 而是「執行兩份引擎原始碼並比較行為」, 語意上更接近sgz.py demo()自我
# 測試而非本檔案其餘R1-R40的靜態文字regex規則, 故沒有對應的check_r41(p, txt)逐戰法函式、
# 不掛進RULES清單, 只在run_selftest()末尾以R41-live形式呼叫, 對稱R36-live/R40-live既有慣例)。
# =============================================================================
R41_SMOKE_N = 100          # 每組場數: 小到selftest能秒完, 但統計雜訊(見上方docstring)遠低於閾值
R41_SMOKE_THRESHOLD_PP = 20  # 百分點——本批兩起真事故Δ分別是73pp/36pp, 20pp留有充分安全邊際
R41_JS_HELPER = os.path.join(ROOT, "scratchpad", "r41_parity_smoke.js")
R41_SMOKE_TIMEOUT_SEC = 60  # node子行程逾時保護(避免CI/selftest卡死), 5組×n=100正常應數秒內完成

# 對稱 scratchpad/r41_parity_smoke.js 頂端 GROUPS 陣列, 逐字同一份清單(手動雙寫維護, 該檔
# 有相同提醒註解)。id/teamA/teamB/troopA/troopB 五欄需與JS端完全一致, 否則雙邊比對的是
# 不同對局, 比較就沒有意義。
R41_SMOKE_GROUPS = [
    {"id": "incident_duel_either_bond", "teamA": ["呂布", "趙雲", "關羽"], "teamB": ["諸葛亮", "周瑜", "司馬懿"], "troopA": "騎", "troopB": "弓"},
    {"id": "huhou_array_on", "teamA": ["SP 許褚", "王異", "甄姬"], "teamB": ["SP 張梁", "于禁", "高順"], "troopA": "槍", "troopB": "槍"},
    {"id": "lockfocus_armnormalfollow", "teamA": ["許褚", "張苞", "張飛"], "teamB": ["黃忠", "太史慈", "馬超"], "troopA": "盾", "troopB": "弓"},
    {"id": "extenddebuff_normallock", "teamA": ["沮授", "張遼", "曹操"], "teamB": ["甘寧", "陸遜", "周泰"], "troopA": "槍", "troopB": "騎"},
    {"id": "baseline_plain", "teamA": ["張飛", "馬超", "黃忠"], "teamB": ["周瑜", "陸遜", "甘寧"], "troopA": "盾", "troopB": "騎"},
]


def _r41_run_python_side():
    """回傳(dict{group_id: winA或None}, error字串或None)。error非None時代表sgz.py整個
    載入/執行失敗(如語法錯誤), 呼叫端應把這視為R41本身的failure(不應讓例外往上炸穿
    --selftest, 對稱check_rX呼叫端既有try/except慣例)。"""
    try:
        import sgz  # 惰性匯入(對稱R40 _read_text_cached 只在真正呼叫時才讀檔): 一般
        # lint_tactics.py靜態用法(無--selftest)不需要載入整個引擎(193武將+戰法資料),
        # 避免拖慢最常見的用法。sgz.py載入時只做資料解析, 不會執行demo()自我測試本身
        # (見其 if __name__=="__main__" 守衛), 匯入成本=一次性資料載入, 非N場模擬。
    except Exception as exc:  # noqa: BLE001 -- 對稱既有R40等規則的寬例外捕捉慣例, 此處
        # 尤其重要: sgz.py若因這次改動壞掉(語法錯誤/載入期例外), R41不應讓整個
        # --selftest崩潰式中止(其餘規則的結果會一併遺失), 應歸類成R41自己的failure。
        return {}, f"import sgz 失敗: {exc!r}"
    out = {}
    for g in R41_SMOKE_GROUPS:
        try:
            r = sgz.simulate(g["teamA"], g["teamB"], n=R41_SMOKE_N, troopA=g["troopA"], troopB=g["troopB"])
            out[g["id"]] = r["A勝率"]
        except Exception as exc:  # noqa: BLE001
            out[g["id"]] = None
            out[g["id"] + "_error"] = repr(exc)
    return out, None


def _r41_run_js_side():
    """回傳(dict{group_id: winA或None}, error字串或None)。用subprocess呼叫node跑
    scratchpad/r41_parity_smoke.js(對稱_r41_run_python_side的錯誤處理慣例:
    node不存在/腳本壞掉/逾時皆歸類為R41自己的failure, 不讓例外炸穿selftest)。"""
    if not os.path.exists(R41_JS_HELPER):
        return {}, f"找不到 {R41_JS_HELPER}(R41 JS煙霧腳本遺失)"
    try:
        proc = subprocess.run(
            ["node", R41_JS_HELPER, str(R41_SMOKE_N)],
            capture_output=True, text=True, encoding="utf-8",
            timeout=R41_SMOKE_TIMEOUT_SEC, cwd=ROOT,
        )
    except FileNotFoundError:
        return {}, "找不到 node 執行檔(R41需要node跑JS側, 見PATH設定)"
    except subprocess.TimeoutExpired:
        return {}, f"node子行程逾時(>{R41_SMOKE_TIMEOUT_SEC}秒), 疑似engine.js死迴圈或效能劣化"
    if proc.returncode != 0:
        return {}, f"node子行程非0結束碼({proc.returncode}): stderr={proc.stderr[:500]!r}"
    try:
        data = json.loads(proc.stdout)
    except json.JSONDecodeError as exc:
        return {}, f"node子行程stdout非合法JSON: {exc!r}, stdout片段={proc.stdout[:300]!r}"
    out = {}
    for gid, row in data.items():
        out[gid] = row.get("winA")
        if row.get("error"):
            out[gid + "_error"] = row["error"]
    return out, None


def check_r41_parity_smoke():
    """R41核心: 回傳(fail_messages: list[str])。空清單=全數通過。每組獨立計算Δ, 任何一組
    Δ>R41_SMOKE_THRESHOLD_PP或任一側該組執行失敗都算一筆failure訊息(供--selftest彙總印出,
    對稱check_r40等規則violations清單的呼叫慣例, 只是這裡是「執行期比對」而非「靜態文字
    比對」, 回傳形狀改用簡單字串清單, 不強行套用per-tactic violation dict形狀)。"""
    py_results, py_err = _r41_run_python_side()
    if py_err:
        return [f"[R41] Python側執行失敗, 無法比對: {py_err}"]
    js_results, js_err = _r41_run_js_side()
    if js_err:
        return [f"[R41] JS側執行失敗, 無法比對: {js_err}"]

    messages = []
    for g in R41_SMOKE_GROUPS:
        gid = g["id"]
        winA_py = py_results.get(gid)
        winA_js = js_results.get(gid)
        if winA_py is None or winA_js is None:
            messages.append(
                f"[R41] 組[{gid}]雙引擎其中一側執行失敗(py={py_results.get(gid + '_error')}, "
                f"js={js_results.get(gid + '_error')}), 無法計算Δ"
            )
            continue
        delta_pp = round(abs(winA_js - winA_py) * 100, 1)
        if delta_pp > R41_SMOKE_THRESHOLD_PP:
            messages.append(
                f"[R41] 組[{gid}](A={'/'.join(g['teamA'])} vs B={'/'.join(g['teamB'])}, "
                f"{g['troopA']}兵/{g['troopB']}兵)雙引擎行為分歧: JS winA={winA_js} vs "
                f"Python winA={winA_py}, Δ={delta_pp}pp > 閾值{R41_SMOKE_THRESHOLD_PP}pp"
                "(k分支集合可能對稱但實際行為不同, 見R41說明段落——本規則正是為了抓這類"
                "R40抓不到的分歧而設)"
            )
    return messages


# =============================================================================
# R42(批133, 永久防線): 同一自帶戰法entry不得被兩位「同一底層角色的SP/CO變體」共用——
# 起因: SP黃忠與黃忠過去共用同一個「定軍斬將」tactic entry、SP劉曄與劉曄過去共用同一個
# 「計定謀決」tactic entry(user鐵律「SP跟沒SP都是不同腳色」), 統籌逐字核對wiki後證實
# 四者其實是四個完全不同的自帶戰法(黃忠真正自帶是「百步穿楊」/SP黃忠是「定軍討將」/
# 劉曄是「料事如神」/SP劉曄的「計定謀決」名稱本就正確), 兩位天梯常客其中一方實際上長期
# 打錯自帶戰法而未被發現。本規則機械化防止此類「複製generals.json條目時漏改tactic欄位」
# 的錯誤再次發生, 對稱R36/R40「全域檢查(掃真實檔案)+逐戰法歸因」既有架構(見
# _named_status_conformance_gaps/check_r36、r40_k_token_diff/check_r40三段式設計),
# 移植到「generals.json的tactic欄位交叉比對」這個新維度。
#
# 掃描方法: 讀docs/data/generals.json, 依「tactic欄位值(戰法名)」分組, 找出被2個以上
# 武將的tactic欄位指向的戰法名; 對每組, 若組內武將名稱去除SP/CO前綴後全部相同(=同一
# 底層角色的不同版本), 判定為違規。刻意窄scope, 只咬「同一角色的SP/CO變體被誤設計成
# 共用同一自帶戰法entry」這個具體bug類別——若兩個完全不相干的角色(去除前綴後仍不同名)
# 恰好共用同一tactic字串, 屬於另一種資料錯誤(現況全庫未發現此類case), 不在本規則管轄
# 範圍內(避免規則scope過寬導致需要額外裁決「合法共用」的灰色地帶)。
# =============================================================================
_SP_CO_PREFIX_RE = re.compile(r"^(?:SP|CO)\s*")


def _strip_variant_prefix(name):
    """去除SP/CO前綴(含後綴空白, 如「SP 黃忠」→「黃忠」/「CO關平」→「關平」), 取得
    同一底層角色的基礎名稱, 供R42判斷「兩個general是否只是同一角色的SP/CO變體」。"""
    return _SP_CO_PREFIX_RE.sub("", name or "")


def _load_generals_cached(path=None, _cache={}):
    """R42專用: 讀取generals.json並parse, 同一輪lint()呼叫內只讀/解析一次(對稱
    _read_text_cached的可變預設引數memoization手法, 避免逐戰法呼叫check_r42時重複讀取
    +解析193筆武將資料)。找不到檔案回傳空list(呼叫端視為「無法核對」而跳過, 不誤報)。"""
    p = path or GENERALS_PATH
    if p in _cache:
        return _cache[p]
    data = load_json(p, []) or []
    _cache[p] = data
    return data


def _shared_innate_tactic_groups(gens=None):
    """R42核心掃描: 回傳 {tactic_name: [general_names]}, 僅含「同一自帶戰法名被2位(以上)
    武將的tactic欄位指向, 且這些武將名稱去除SP/CO前綴後屬於同一底層角色」的違規分組。
    gens(可選)供selftest傳入合成武將清單, 不觸碰真實檔案; 預設None時讀取真實
    docs/data/generals.json(經_load_generals_cached快取)。"""
    if gens is None:
        gens = _load_generals_cached()
    by_tactic = {}
    for g in gens:
        t = g.get("tactic")
        if not t:
            continue
        by_tactic.setdefault(t, []).append(g.get("name", "?"))
    groups = {}
    for tactic_name, names in by_tactic.items():
        if len(names) < 2:
            continue
        bases = {_strip_variant_prefix(n) for n in names}
        if len(bases) == 1:
            groups[tactic_name] = names
    return groups


def check_r42(p, txt, _groups=None):
    """R42: 若本戰法名稱落在「SP/CO變體共用」違規分組內, 判定違規——精確指出「哪個自帶
    戰法entry正被誤共用、被哪些武將共用」, 而非只有一句籠統的全域警告。_groups(可選)供
    selftest直接傳入合成的違規分組, 略過真實檔案掃描(對稱check_r36的_gaps/check_r40的
    _diff參數設計); 預設None時呼叫_shared_innate_tactic_groups()核對真實
    docs/data/generals.json。"""
    groups = _groups if _groups is not None else _shared_innate_tactic_groups()
    name = p["nameZh"]
    if name not in groups:
        return []
    sharers = groups[name]
    return [{
        "name": name, "rule": "R42",
        "message": f"自帶戰法「{name}」被 {sharers} 共同指向(docs/data/generals.json的tactic"
                   "欄位), 但這些武將名稱去除SP/CO前綴後皆屬同一底層角色——SP/CO版本與原版"
                   "是不同腳色, 各自須有獨立核實的自帶戰法, 不得共用同一entry(見批133 user"
                   "鐵律, 起因SP黃忠/黃忠誤共用「定軍斬將」、SP劉曄/劉曄誤共用「計定謀決」)。",
        "evidence": f"docs/data/generals.json tactic欄位重複指向「{name}」的武將: {sharers}",
    }]


# =============================================================================
# R43(批157, 看破語意錯置修正防線): 「看破」與「破陣」是兩個對偶類型, 不得互相借用彼此的
# 原語(user 2026-08-04教義定版, 已記入scratchpad/_recheck_user_rulings.md)——
#   破陣 = 無視「屬性」減傷(兵刃傷害的統率減傷/謀略傷害的智力減傷) → k="pierce"(乘法折算
#          dst身上mitig總額之後; forcePierce/e.pierce則是另一個獨立通道, 把deff直接歸零,
#          見damage()實作, 不在本規則管轄範圍)
#   看破 = 無視「戰法」減傷(戰法/陣法/兵種戰法施加的「受到傷害降低xx%」buff) → k="ignoreMitig"
#          (批157新原語; 批158機率制重修: 33%是「每回合是否獲得看破狀態」的發動機率
#          [rate+rateScale:"speed"], 命中則本回合mit二元歸零[非批157版本的減法扣點], 見
#          damage() ignoreMitig消費段/tactics_parsed.json威武並昭effects[0]._note4)
# 全庫盤點(批157)確認: 唯一含「看破」字面的戰法是威武並昭(已改k="ignoreMitig"); 其餘pierce
# 用戶(勝戰/堅強之花/虎痴/坐斷東南等)文字皆是「破陣」/「無視統率智力」, 是正當的pierce族
# 用戶(user教義定版明確裁定「全庫pierce正當用戶一律不動」), 不受本規則影響、不應被誤傷。
# 本規則機械化防止未來新戰法/回寫誤把兩者接反(只咬 effects[].k 這個list-level原語欄位,
# 不涉top-level forcePierce/dot效果級e.pierce布林旗標, 那是另一條獨立的100%全免通道)。
# =============================================================================
R43_KANPO_RE = re.compile(r"看破")
R43_PODONG_RE = re.compile(r"破陣|無視(?:目標)?(?:的)?(?:統率|統帥|智力|防禦)")


def check_r43(p, txt):
    violations = []
    effects = p.get("effects") or []
    has_pierce = any(e.get("k") == "pierce" for e in effects)
    has_ignore_mitig = any(e.get("k") == "ignoreMitig" for e in effects)
    if R43_KANPO_RE.search(txt) and has_pierce:
        violations.append({
            "name": p["nameZh"], "rule": "R43",
            "message": "原文含「看破」(無視戰法減傷), 但落地用了 k=\"pierce\"(破陣族, 乘法折算"
                       "屬性減傷語意)——兩者是user 2026-08-04教義定版的對偶類型, 看破須改用"
                       "k=\"ignoreMitig\"(批157新原語, 見damage() tacticMitig消費端), 不得借用pierce",
            "evidence": txt[:100].strip(),
        })
    if R43_PODONG_RE.search(txt) and has_ignore_mitig:
        violations.append({
            "name": p["nameZh"], "rule": "R43",
            "message": "原文含「破陣/無視統率智力/無視防禦」(無視屬性減傷), 但落地用了"
                       " k=\"ignoreMitig\"(看破族, 減法扣點戰法mitig語意)——兩者是user 2026-08-04"
                       "教義定版的對偶類型, 破陣須改用k=\"pierce\", 不得借用ignoreMitig",
            "evidence": txt[:100].strip(),
        })
    return violations


# =============================================================================
# R44(批157, 破陣百分比鐵則防線): 「沒特別寫百分比的破陣/無視防禦」=100%(user既有鐵則, 見
# 批137"user權威裁決"/批144"user 2026-07-30令"「沒特別寫的破陣都是100%」, 過去僅靠人工個案
# 覆核如批144坐斷東南val:0.5→1.0修正, 未有機械化防線, 批157(第4點"順帶檢查")補上)。
# 掃描: 子句含「破陣」或「無視(目標的)?(統率|統帥|智力|防禦)」且該子句內無百分比數字者,
# 對應k=="pierce"效果的val必須為1.0——僅單一pierce效果候選時才能明確歸因(對稱R24"多個候選
# 退回不強制"既有慣例, 避免誤傷多段pierce戰法), 多個候選時保守跳過。
# =============================================================================
R44_PODONG_RE = re.compile(r"破陣|無視(?:目標)?(?:的)?(?:統率|統帥|智力|防禦)")
R44_PCT_RE = re.compile(r"\d+(?:\.\d+)?\s*%")


def check_r44(p, txt):
    violations = []
    pierce_effects = [e for e in (p.get("effects") or []) if e.get("k") == "pierce"]
    if len(pierce_effects) != 1:
        return violations
    eff = pierce_effects[0]
    for clause in split_clauses(txt):
        if not R44_PODONG_RE.search(clause):
            continue
        if R44_PCT_RE.search(clause):
            continue  # 該子句已自帶百分比修飾語, 屬合法的部分穿透pierce(如65%破陣), 不受本規則約束
        if eff.get("val") != 1.0:
            violations.append({
                "name": p["nameZh"], "rule": "R44",
                "message": f"子句「{clause.strip()}」含「破陣/無視防禦」但無百分比修飾語, 依"
                           f"user鐵則(批137/144)應為100%全免, 但k=\"pierce\"效果val={eff.get('val')!r}"
                           "(非1.0)",
                "evidence": clause.strip(),
            })
        break  # 對稱R24: 找到第一個相關子句即判定, 避免同戰法多個「破陣」措辭子句重複計次
    return violations


RULES = [
    ("R1", check_r1), ("R2", check_r2), ("R3", check_r3), ("R4", check_r4),
    ("R5", check_r5), ("R6", check_r6), ("R7", check_r7), ("R8", check_r8),
    ("R9", check_r9), ("R10", check_r10), ("R11", check_r11), ("R12", check_r12),
    ("R13", check_r13), ("R14", check_r14), ("R15", check_r15),
    ("R16", check_r16), ("R17", check_r17), ("R18", check_r18), ("R19", check_r19),
    ("R20", check_r20), ("R21", check_r21), ("R22", check_r22),
    ("R23", check_r23), ("R24", check_r24), ("R25", check_r25), ("R26", check_r26),
    ("R27", check_r27), ("R28", check_r28), ("R29", check_r29), ("R30", check_r30),
    ("R31", check_r31), ("R32", check_r32), ("R33", check_r33), ("R34", check_r34),
    ("R35", check_r35), ("R36", check_r36), ("R37", check_r37), ("R38", check_r38),
    ("R39", check_r39), ("R40", check_r40), ("R42", check_r42), ("R43", check_r43),
    ("R44", check_r44),
]


def lint():
    parsed = load_json(PARSED_PATH, [])
    raw_by_name, invalid_names = load_raw_texts()
    all_violations = []
    for p in parsed:
        name = p["nameZh"]
        if p.get("type") == "none" or name in invalid_names:
            continue
        r = raw_by_name.get(name)
        txt = (r.get("effectText") if r else "") or ""
        if not txt:
            # 批114 R39: 唯一不依賴effectText的純結構規則(見check_r39 docstring)——若在此處
            # 跟其餘全部規則一併被effectText缺失擋下, 會漏檢查像「國之楨榦」這類raw effectText
            # 缺失(見其_note「幽靈判決」歷史, tactic_corrections無對應原文條目)但type:command
            # 且已有增減益scale效果的真實戰法, 造成R39防線出現一個「沒有原文就永遠不會被檢查」
            # 的盲區。其餘R1-R38皆依賴txt語意比對, 維持既有「無txt則跳過」行為不變。
            all_violations.extend(check_r39(p, ""))
            continue
        for rule_id, fn in RULES:
            all_violations.extend(fn(p, txt))
    return all_violations


def summarize(violations):
    by_rule = {}
    for v in violations:
        by_rule.setdefault(v["rule"], []).append(v)
    lines = []
    lines.append("=== lint_tactics.py 違規摘要 ===")
    lines.append(f"總違規數: {len(violations)}")
    for rule_id, _ in RULES:
        vs = by_rule.get(rule_id, [])
        lines.append(f"\n--- {rule_id}: {len(vs)} 筆 ---")
        for v in vs[:15]:
            lines.append(f"  [{v['name']}] {v['message']}")
            lines.append(f"      證據: {v['evidence'][:90]}")
        if len(vs) > 15:
            lines.append(f"  ... 其餘 {len(vs) - 15} 筆省略(見 --json 輸出)")
    return "\n".join(lines)


# =============================================================================
# 批28 A3: 對抗性自我測試(--selftest) —— 每條規則至少一組「必須抓到」的合成陽性樣例 +
# 一組「不得誤報」的合成陰性樣例, 防未來規則改壞(如批28 A1/A2發現的兩類盲點: 豁免判斷
# 過寬/窗口錨點過窄, 都應該能被對應的陽性樣例抓到才對——若當初有這份self-test, 這些盲點
# 會在改動當下就被抓到, 不必等到盲測才發現)。
#
# 設計: 每筆樣例是一個 (name, parsed_dict, raw_text, expect_violation: bool) 元組, 呼叫
# 對應的 check_rN(parsed_dict, raw_text) 並斷言「有無回傳非空list」符合 expect_violation。
# 樣例刻意精簡(只含該規則需要的最小欄位), 不依賴全庫真實資料, 執行快且不受資料變動影響。
# =============================================================================

def _base_tactic(**kw):
    """自我測試用的最小合法戰法骨架(type=active, 無其他預設欄位), 呼叫端疊加需要的欄位。"""
    d = {"nameZh": "測試戰法", "type": "active", "kind": "phys", "coef": 0, "rate": 0.5, "n": 1, "prep": 0, "effects": []}
    d.update(kw)
    return d


SELFTEST_CASES = {
    "R1": [
        ("scale缺失應抓到",
         _base_tactic(effects=[{"k": "mitig", "who": "ally", "val": 0.2, "dur": 2}]),
         "使我軍群體受到傷害降低20%（受智力影響），持續2回合", True),
        ("已有scale不應誤報",
         _base_tactic(effects=[{"k": "mitig", "who": "ally", "val": 0.2, "dur": 2, "scale": "intel"}]),
         "使我軍群體受到傷害降低20%（受智力影響），持續2回合", False),
    ],
    "R2": [
        ("單體描述但n不符應抓到",
         _base_tactic(coef=2.0, n=2),
         "對敵軍單體造成一次兵刃攻擊（傷害率100%）", True),
        ("單體描述且n=1不應誤報",
         _base_tactic(coef=2.0, n=1),
         "對敵軍單體造成一次兵刃攻擊（傷害率100%）", False),
    ],
    "R3": [
        ("機率修飾但rate=1應抓到",
         _base_tactic(rate=1, effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}]),
         "有30%機率對敵軍單體造成謀略攻擊（傷害率100%）", True),
        ("rate已等於機率不應誤報",
         _base_tactic(rate=0.3, effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}]),
         "有30%機率對敵軍單體造成謀略攻擊（傷害率100%）", False),
    ],
    "R4": [
        ("持續回合不符應抓到",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.5, "dur": 3}]),
         "治療我軍單體，持續1回合", True),
        ("持續回合相符不應誤報",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.5, "dur": 1}]),
         "治療我軍單體，持續1回合", False),
    ],
    "R5": [
        ("空效果但原文有數值應抓到",
         _base_tactic(coef=0, effects=[]),
         "對敵軍單體造成謀略攻擊（傷害率50%）", True),
        ("空效果但無數值描述不應誤報",
         _base_tactic(coef=0, effects=[], type="none"),
         "內政類戰法，不參與戰鬥", False),
    ],
    "R6": [
        ("coef>0且含counter應抓到",
         _base_tactic(coef=1.0, effects=[{"k": "counter", "who": "self", "coef": 0.5, "kind": "phys", "prob": 1}]),
         "對敵軍單體造成兵刃攻擊（傷害率100%）", True),
        ("coef=0且含counter不應誤報",
         _base_tactic(coef=0, effects=[{"k": "counter", "who": "self", "coef": 0.5, "kind": "phys", "prob": 1}]),
         "自身受到攻擊時反擊", False),
    ],
    "R7": [
        ("stack掛enemy應抓到",
         _base_tactic(effects=[{"k": "stack", "who": "enemy", "per": 0.1, "max": 3}]),
         "隨意文字", True),
        ("stack掛self不應誤報",
         _base_tactic(effects=[{"k": "stack", "who": "self", "per": 0.1, "max": 3}]),
         "隨意文字", False),
    ],
    "R8": [
        ("三選一但無choices應抓到",
         _base_tactic(coef=0),
         "觸發時從以下效果中隨機獲得其中一種：治療/增傷/減傷", True),
        ("有choices不應誤報",
         _base_tactic(coef=0, choices=[{"weight": 1, "effects": []}]),
         "觸發時從以下效果中隨機獲得其中一種：治療/增傷/減傷", False),
    ],
    "R9": [
        ("未知欄位應抓到",
         _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1, "bogusField": 123}]),
         "隨意文字", True),
        ("已知欄位不應誤報",
         _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1, "dmgType": "phys"}]),
         "隨意文字", False),
    ],
    "R10": [
        ("選標關鍵字但無targetSel應抓到",
         _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": -0.1, "dur": 1}]),
         "使敵軍武力最高的武將造成傷害降低10%", True),
        ("有targetSel不應誤報",
         _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": -0.1, "dur": 1, "targetSel": "maxForce"}]),
         "使敵軍武力最高的武將造成傷害降低10%", False),
    ],
    "R11": [
        ("真實傷害卻只有amp應抓到",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}]),
         "對敵軍單體造成謀略攻擊（傷害率50%）", True),
        ("負面狀態的無法造成傷害說明不應誤報",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": -1.0, "dur": 1}]),
         "對敵軍單體施加虛弱（無法造成傷害）狀態，持續1回合", False),
    ],
    "R12": [
        ("清除狀態但缺dispel應抓到",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "ally", "coef": 0.3, "dur": 1}]),
         "治療我軍單體並清除其負面狀態", True),
        ("有dispel不應誤報",
         _base_tactic(coef=0, effects=[{"k": "dispel", "who": "ally", "what": "debuffs"}]),
         "清除我軍單體的負面狀態", False),
    ],
    "R13": [
        ("單體描述但缺e.n應抓到(主題綁定豁免修復後的核心迴歸測試)",
         _base_tactic(coef=1.0, effects=[{"k": "stat", "who": "enemy", "stat": "command", "add": -20, "dur": 1}]),
         "使敵軍單體降低20點統率，持續1回合，並對其造成一次兵刃攻擊（傷害率100%）", True),
        ("已有e.n不應誤報",
         _base_tactic(coef=1.0, effects=[{"k": "stat", "who": "enemy", "stat": "command", "add": -20, "dur": 1, "n": 1}]),
         "使敵軍單體降低20點統率，持續1回合，並對其造成一次兵刃攻擊（傷害率100%）", False),
        ("無關主題的揭露不應豁免掉真違規(對應批28 A1盲點a回歸測試)",
         _base_tactic(coef=1.0, effects=[{"k": "stat", "who": "enemy", "stat": "command", "add": -20, "dur": 1,
                                          "_note": "批12 ModeA: 原文為\"點\"(flat)非\"%\", stat.mult→stat.add修正"}]),
         "使敵軍單體降低20點統率，持續1回合，並對其造成一次兵刃攻擊（傷害率100%）", True),
        ("持續造成X傷害間隔寫法應正確定位dot(對應批28 A1盲點b回歸測試)",
         _base_tactic(coef=0, effects=[{"k": "dot", "who": "enemy", "coef": 0.5, "dur": 3}]),
         "對敵軍單體施加潰逃狀態，每回合持續造成兵刃傷害（傷害率50%），持續3回合", True),
        ("兄弟效果的無關_note恰含主題關鍵字不應連帶豁免本效果缺口"
         "(批37 A回歸測試: v16盲測形一陣案例——decay效果的衰減註記含'群體', 過去會誤豁免amp效果的e.n缺口)",
         _base_tactic(coef=0, effects=[
             {"k": "decay", "who": "ally", "v0": -0.3, "rounds": 3,
              "_note": "友軍群體衰減效果的說明文字, 恰好含群體字樣但與amp效果的目標數無關"},
             {"k": "amp", "who": "ally", "val": 0.16, "dur": 99},
         ]),
         "友軍群體（2人）造成傷害降低30%，該效果結束後每回合使其造成傷害提高16%", True),
        ("同上情境但缺口效果自身有揭露時應豁免"
         "(對照組: 驗證修復只擋兄弟效果誤豁免, 不影響效果自身的正當揭露)",
         _base_tactic(coef=0, effects=[
             {"k": "decay", "who": "ally", "v0": -0.3, "rounds": 3,
              "_note": "友軍群體衰減效果的說明文字, 恰好含群體字樣但與amp效果的目標數無關"},
             {"k": "amp", "who": "ally", "val": 0.16, "dur": 99,
              "_note": "群體（2人）目標數缺e.n, 已知未補, 保留占位"},
         ]),
         "友軍群體（2人）造成傷害降低30%，該效果結束後每回合使其造成傷害提高16%", False),
        ("兄弟效果的無關_note2(scale曲線族揭露)恰含主題關鍵字不應連帶豁免另一效果"
         "(批37 A回歸測試: v16盲測撫輯軍民案例——mitig效果的scale族註記含'群體', 過去會誤豁免amp效果的e.n缺口)",
         _base_tactic(coef=0, effects=[
             {"k": "mitig", "who": "ally", "val": 0.24, "dur": 3,
              "_note2": "本效果帶scale但曲線族未經實測樣本裁決, 群體效果曲線族待未來實測樣本才裁決"},
             {"k": "amp", "who": "ally", "val": -0.24, "dur": 3},
         ]),
         "使我軍群體（2人）造成的兵刃傷害降低12%，受到的兵刃傷害降低12%", True),
        ("鴆毒式回歸(批45 D修復前應漏抓, 修復後應抓到): 頂層_note同時討論兩個無關子議題,"
         "「武力」(kind_kw)與「目標」(keywords, 巧合出現在另一段settle→dot重構bug描述裡)"
         "湊巧同文字內各出現一次但語意不相關, 不應被視為\"明確指涉\"本stat效果的目標數主題",
         _base_tactic(coef=0, type="active", effects=[
             {"k": "stat", "who": "enemy", "stat": "force", "mult": 0.7, "dur": 1},
             {"k": "dot", "who": "enemy", "coef": 2.26, "dur": 1,
              "_note": "『對施放目標單體, 下回合造成傷害』——改用dot取代舊版settle, 舊版目標選取邏輯錯誤打統率最高敵將而非中毒目標本身"},
             {"k": "stat", "who": "enemy", "stat": "command", "add": -60, "dur": 99},
         ], _note="agy查證: (1)武力降低應為30%; (2)『毒發』改用dot取代舊版settle(結算目標邏輯錯誤打統率最高敵將而非中毒目標本身)"),
         "對敵軍單體施加鴆毒，使其武力降低30%，持續1回合；1回合後毒發，對目標造成謀略傷害（傷害率226%），並使其統率降低60點，可無限疊加", True),
        ("鴆毒式回歸(修復後三效果皆補e.n=1不應誤報)",
         _base_tactic(coef=0, type="active", effects=[
             {"k": "stat", "who": "enemy", "stat": "force", "mult": 0.7, "dur": 1, "n": 1},
             {"k": "dot", "who": "enemy", "coef": 2.26, "dur": 1, "n": 1,
              "_note": "『對施放目標單體, 下回合造成傷害』——改用dot取代舊版settle, 舊版目標選取邏輯錯誤打統率最高敵將而非中毒目標本身"},
             {"k": "stat", "who": "enemy", "stat": "command", "add": -60, "dur": 99, "n": 1},
         ], _note="agy查證: (1)武力降低應為30%; (2)『毒發』改用dot取代舊版settle(結算目標邏輯錯誤打統率最高敵將而非中毒目標本身)"),
         "對敵軍單體施加鴆毒，使其武力降低30%，持續1回合；1回合後毒發，對目標造成謀略傷害（傷害率226%），並使其統率降低60點，可無限疊加", False),
        ("圍師必闕式假陽性防線: 「群體(N人)」是觸發條件子句(敵軍需N人處於某狀態才觸發),"
         "非本效果(who=ally)的目標範圍描述, 有主題相關揭露澄清後不應誤判為e.n缺口",
         _base_tactic(coef=1.2, type="command", n=3, effects=[
             {"k": "mitig", "who": "ally", "val": 0.39, "dur": 2,
              "_note": "「群體(2人)」是觸發本效果的條件子句(敵軍需有2人處於特定狀態才觸發此mitig),"
                       "並非本效果(who=ally, 目標是我方)的目標範圍描述, e.n在此不適用"},
         ]),
         "當敵軍群體（2人）處於潰逃或叛逃狀態時壓制敵軍，使敵軍造成的謀略傷害降低19.5%→39%", False),
    ],
    "R14": [
        ("_note聲稱的coef與實際不符應抓到",
         _base_tactic(coef=0.5, _note="coef=0.8, 已核對"),
         "隨意文字", True),
        ("_note聲稱的coef與實際相符不應誤報",
         _base_tactic(coef=0.5, _note="coef=0.5, 已核對"),
         "隨意文字", False),
    ],
    "R15": [
        ("屬性點數描述但缺stat效果應抓到",
         _base_tactic(coef=0, effects=[]),
         "使我軍單體提升20點武力", True),
        ("有對應stat效果不應誤報",
         _base_tactic(coef=0, effects=[{"k": "stat", "who": "ally", "stat": "force", "add": 20, "dur": 99}]),
         "使我軍單體提升20點武力", False),
    ],
    "R16": [
        ("單一時間點觸發但無when應抓到",
         _base_tactic(coef=1.5, type="passive"),
         "第5回合時，對敵軍全體造成謀略攻擊（傷害率100%）", True),
        ("有when.rounds不應誤報",
         {**_base_tactic(coef=1.5, type="passive"), "when": {"rounds": [5]}},
         "第5回合時，對敵軍全體造成謀略攻擊（傷害率100%）", False),
    ],
    "R17": [
        ("受傷時反應式治療但無when.on應抓到",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "self", "coef": 0.3, "dur": 99}]),
         "自身受到傷害時恢復兵力", True),
        ("有when.on不應誤報",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "self", "coef": 0.3, "dur": 99, "when": {"on": "attacked"}}]),
         "自身受到傷害時恢復兵力", False),
    ],
    "R18": [
        ("機制動詞但效果全0應抓到",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "self", "coef": 0, "dur": 99}]),
         "我軍普攻有機率恢復兵力最低者", True),
        ("有文字揭露不應誤報",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "self", "coef": 0, "dur": 99,
                                        "_todo": "機制未編碼, 保留占位"}]),
         "我軍普攻有機率恢復兵力最低者", False),
    ],
    "R19": [
        ("單一傷害類型措辭但缺dmgType應抓到",
         _base_tactic(coef=0, effects=[{"k": "mitig", "who": "ally", "val": 0.2, "dur": 2}]),
         "使我軍群體受到的兵刃傷害降低20%，持續2回合", True),
        ("已有dmgType不應誤報",
         _base_tactic(coef=0, effects=[{"k": "mitig", "who": "ally", "val": 0.2, "dur": 2, "dmgType": "phys"}]),
         "使我軍群體受到的兵刃傷害降低20%，持續2回合", False),
    ],
    "R20": [
        ("聲稱引擎不支援已支援能力應抓到",
         _base_tactic(coef=0, _todo="引擎無「傷害類型過濾」機制，未編碼"),
         "隨意文字", True),
        ("正常措辭不應誤報",
         _base_tactic(coef=0, _todo="引擎無per-instance機率原語，未編碼"),
         "隨意文字", False),
        ("能力關鍵字在前否定詞在後應抓到(批29回歸測試: 江東猛虎ifLeader stale句型)",
         _base_tactic(coef=0, _approx="限自身為主將時觸發,引擎無條件判斷,暫維持為恆定生效"),
         "隨意文字", True),
        ("否定詞隔了引號內無關名詞不應誤報(批29回歸測試: 挫銳假陽性案例; 批K更新: 「攔截"
         "傷害」已於批K落地為k:\"preDmgHook\"並登記別名, 原挫銳文字現屬「應被抓到」的合理"
         "stale情境, 改用結構相同但無關聯的虛構詞彙保留本測試原本驗證的「引號內夾雜無關"
         "名詞不誤判否定詞」語法穩健性意圖)",
         _base_tactic(coef=0, _approx="「造成傷害時65%機率完全無法造成傷害」引擎無「某未登記虛構原語」原語，以amp近似"),
         "隨意文字", False),
        ("否定詞隔了引號內無關名詞不應誤報(批29回歸測試: 錦囊妙計假陽性案例)",
         _base_tactic(coef=0, _note="「17.5%→35%(主將時100%)跳過1回合準備」無對應原語(chargeup=突擊發動率非準備跳過)，未建模"),
         "隨意文字", False),
        ("「無法表達」否定詞+奇偶交替別名應抓到(批37 B回歸測試: 義膽雄心批32 stale停損句型)",
         _base_tactic(coef=0, _note="與奇數回合段實際為互斥交替觸發,engine無法表達回合奇偶交替條件,現簡化為兩者同時常駐生效"),
         "隨意文字", True),
        ("歷史敘述(已過期重建)複誦舊stale措辭不應誤報(批37 B: 停損解決紀錄的引文豁免)",
         _base_tactic(coef=0, _note="批37 B: 批32停損理由「engine無法表達回合奇偶交替條件」已因後續批次補齊能力而過期, 本批全面重建為精確互斥交替"),
         "隨意文字", False),
    ],
    "R21": [
        ("點語意卻用mult應抓到",
         _base_tactic(effects=[{"k": "stat", "who": "enemy", "stat": "command", "mult": 0.8, "dur": 1}]),
         "使敵軍降低15點統率", True),
        ("百分比語意用mult不應誤報",
         _base_tactic(effects=[{"k": "stat", "who": "enemy", "stat": "command", "mult": 0.8, "dur": 1}]),
         "統率降低15%", False),
    ],
    "R22": [
        ("造成傷害時觸發但無dealtDamage應抓到",
         _base_tactic(coef=0, effects=[{"k": "stat", "who": "self", "stat": "intel", "add": 10, "dur": 99}]),
         "自己每次造成謀略傷害時，增加10點智力", True),
        ("有dealtDamage不應誤報",
         _base_tactic(coef=0, effects=[{"k": "stat", "who": "self", "stat": "intel", "add": 10, "dur": 99,
                                        "when": {"on": "dealtDamage"}}]),
         "自己每次造成謀略傷害時，增加10點智力", False),
    ],
    "R23": [
        ("奇偶回合交替但無when.parity應抓到",
         _base_tactic(coef=0.5, effects=[{"k": "stat", "who": "enemy", "stat": "intel", "add": -20, "dur": 1},
                                          {"k": "dot", "who": "enemy", "coef": 0.5, "dur": 2}]),
         "奇數回合使敵軍智力降低20點，偶數回合使敵軍陷入沙暴狀態，傷害率50%", True),
        ("戰法級when.parity不應誤報",
         {**_base_tactic(coef=0.5, effects=[{"k": "dot", "who": "enemy", "coef": 0.5, "dur": 2}]),
          "when": {"parity": "odd"}},
         "奇數回合使敵軍智力降低20點，偶數回合使敵軍陷入沙暴狀態，傷害率50%", False),
        ("效果級when.parity不應誤報",
         _base_tactic(coef=0.5, effects=[{"k": "stat", "who": "enemy", "stat": "intel", "add": -20, "dur": 1,
                                           "when": {"parity": "odd"}},
                                          {"k": "dot", "who": "enemy", "coef": 0.5, "dur": 2,
                                           "when": {"parity": "even"}}]),
         "奇數回合使敵軍智力降低20點，偶數回合使敵軍陷入沙暴狀態，傷害率50%", False),
    ],
    "R24": [
        ("虛弱誤建stun應抓到",
         _base_tactic(coef=0, effects=[{"k": "stun", "who": "enemy", "dur": 1}]),
         "有10%機率對敵軍單體施加虛弱（無法造成傷害）狀態，持續1回合", True),
        ("改用amp不應誤報",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": -1.0, "dur": 1}]),
         "有10%機率對敵軍單體施加虛弱（無法造成傷害）狀態，持續1回合", False),
        ("主題相關揭露應豁免",
         _base_tactic(coef=0, effects=[{"k": "stun", "who": "enemy", "dur": 1,
                                        "_todo": "虛弱應為amp:-1非全禁stun，待修正"}]),
         "有10%機率對敵軍單體施加虛弱（無法造成傷害）狀態，持續1回合", False),
    ],
    "R25": [
        ("宣告造成傷害但coef=0且無承載段應抓到",
         _base_tactic(coef=0, effects=[{"k": "stat", "who": "enemy", "stat": "command", "mult": 0.88, "dur": 1, "n": 1}]),
         "對敵軍單體造成兵刃攻擊並降低其統率屬性", True),
        ("coef>0不應誤報",
         _base_tactic(coef=1.0, effects=[{"k": "stat", "who": "enemy", "stat": "command", "mult": 0.88, "dur": 1, "n": 1}]),
         "對敵軍單體造成兵刃攻擊並降低其統率屬性", False),
        ("extraHits有傷害段不應誤報",
         _base_tactic(coef=0, extraHits=[{"who": "sameTarget", "coef": 1.5, "kind": "intel"}]),
         "對敵軍單體造成一次兵刃攻擊及謀略攻擊", False),
        ("無法造成傷害(虛弱描述)不應誤判為本戰法自身傷害宣告",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": -1.0, "dur": 1}]),
         "對敵軍單體施加虛弱（無法造成傷害）狀態，持續1回合", False),
    ],
    "R26": [
        ("若XX統領條件但無leaderBonus且無揭露應抓到",
         _base_tactic(effects=[{"k": "mitig", "who": "ally", "val": 0.18, "dur": 99}]),
         "我軍全體受到謀略傷害降低18%→36%；若陶謙統領，則抵擋比例提升至20%→40%", True),
        ("有leaderBonus不應誤報(比照虎豹騎)",
         _base_tactic(effects=[{"k": "chargeup", "who": "self", "val": 0.05, "dur": 99,
                                 "leaderBonus": {"general": "曹純", "k": 0.032}}]),
         "若曹純統領，突擊發動機率額外受武力影響", False),
        ("有揭露統領缺口不應誤報",
         _base_tactic(effects=[{"k": "mitig", "who": "ally", "val": 0.18, "dur": 99}],
                      _todo="若陶謙統領的加成條件未建模, 無ifLeaderIsGeneral通用機制"),
         "我軍全體受到謀略傷害降低18%→36%；若陶謙統領，則抵擋比例提升至20%→40%", False),
        ("陣營泛稱條件(非特定武將)不應誤報",
         _base_tactic(effects=[{"k": "mitig", "who": "ally", "val": 0.1, "dur": 99}]),
         "若統領為蠻族，部隊每多1名蠻族武將結算的傷害額外降低5%→10%", False),
    ],
    "R27": [
        ("鷹視狼顧回歸(修復前無ifLeader應抓到)",
         _base_tactic(type="command", coef=1.54, rate=0.8,
                      effects=[{"k": "amp", "who": "self", "val": 0.16, "dur": 99, "_approx": "crit-ev"}]),
         "第5回合起，每回合對1→2個敵軍單體造成謀略傷害；自身為主將時，獲得8%→16%奇謀機率", True),
        ("鷹視狼顧回歸(修復後補ifLeader不應誤報)",
         _base_tactic(type="command", coef=1.54, rate=0.8,
                      effects=[{"k": "amp", "who": "self", "val": 0.16, "dur": 99, "ifLeader": True}]),
         "第5回合起，每回合對1→2個敵軍單體造成謀略傷害；自身為主將時，獲得8%→16%奇謀機率", False),
        ("有揭露(仁德載世式機率縮放停損)不應誤報",
         _base_tactic(coef=0, effects=[{"k": "mitig", "who": "enemy", "val": 0.1, "dur": 1,
                                        "_todo": "自身為主將時機率縮放, ifLeader無法表達複合語意, 暫不建模"}]),
         "自身為主將時，施加虛弱狀態的機率提高至12.5%→25%", False),
        ("有leaderBonus不應誤報",
         _base_tactic(effects=[{"k": "chargeup", "who": "self", "val": 0.05, "dur": 99,
                                 "leaderBonus": {"general": "曹純", "k": 0.032}}]),
         "自身為主將時，額外提升5%突擊發動機率", False),
    ],
    "R28": [
        ("錦帆軍回歸(修復前coef方向搞反應抓到): 宣告64%但coef=1.28(2倍)",
         _base_tactic(type="command", coef=1.28, rate=0.45),
         "部隊普通攻擊時，有45%機率使目標進入潰逃狀態（傷害率32%→64%，受武力影響），持續2回合", True),
        ("錦帆軍回歸(修復後coef=0.64與宣告一致不應誤報)",
         _base_tactic(type="command", coef=0.64, rate=0.45),
         "部隊普通攻擊時，有45%機率使目標進入潰逃狀態（傷害率32%→64%，受武力影響），持續2回合", False),
        ("治療率宣告與heal coef不符應抓到",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "ally", "coef": 0.5, "dur": 1}]),
         "治療我軍單體（治療率100%，受智力影響）", True),
        ("有EV折算揭露(關鍵字)不應誤報",
         _base_tactic(coef=0, effects=[{"k": "heal", "who": "ally", "coef": 0.5, "dur": 1,
                                        "_note": "50%機率×治療率100%期望折算=0.5"}]),
         "治療我軍單體（治療率100%，受智力影響）", False),
        ("多段宣告(N!=1)保守不判定不應誤報(避免多段誤配, 見任務背景方法論)",
         _base_tactic(type="command", coef=0.64, rate=0.45,
                      extraHits=[{"coef": 1.1, "kind": "phys", "who": "sameTarget", "rate": 0.6}]),
         "部隊普通攻擊時，使目標進入潰逃狀態（傷害率32%→64%）；若目標已潰逃則造成兵刃攻擊（傷害率55%→110%）", False),
    ],
    "R29": [
        ("聲東擊西式回歸(修復前缺sameTargets應抓到): coef群體傷害+並降低其速度",
         _base_tactic(type="active", coef=1.75, rate=0.4, n=2,
                      effects=[{"k": "stat", "who": "enemy", "stat": "speed", "add": -30, "dur": 2, "n": 2}]),
         "對敵軍群體（2人）造成謀略攻擊（傷害率87.5%→175%）并降低其15→30點速度，持續2回合", True),
        ("聲東擊西式回歸(修復後補sameTargets不應誤報)",
         _base_tactic(type="active", coef=1.75, rate=0.4, n=2,
                      effects=[{"k": "stat", "who": "enemy", "stat": "speed", "add": -30, "dur": 2, "n": 2,
                                "sameTargets": True}]),
         "對敵軍群體（2人）造成謀略攻擊（傷害率87.5%→175%）并降低其15→30點速度，持續2回合", False),
        ("單體(n=1)不應誤報(regime不適用群體目標沿用)",
         _base_tactic(type="active", coef=1.0, rate=0.4, n=1,
                      effects=[{"k": "stat", "who": "enemy", "stat": "speed", "add": -30, "dur": 2}]),
         "對敵軍單體造成謀略攻擊（傷害率100%）并降低其速度，持續2回合", False),
        ("who=ally不應誤報(coef恆命中敵方, 己方群體buff與此規則無關)",
         _base_tactic(type="active", coef=1.0, rate=0.4, n=2,
                      effects=[{"k": "amp", "who": "ally", "val": 0.1, "dur": 2, "n": 2}]),
         "對敵軍群體（2人）造成謀略攻擊（傷害率100%）并使我軍全體提高傷害，持續2回合", False),
        ("stun(CTRL_K)不應誤報(既有t.n/t.nMax fallback慣例, 非本規則管轄)",
         _base_tactic(type="active", coef=1.0, rate=0.4, n=2,
                      effects=[{"k": "stun", "who": "enemy", "dur": 1, "n": 2}]),
         "對敵軍群體（2人）造成謀略攻擊（傷害率100%）并使其陷入震懾，持續1回合", False),
        ("有主題揭露(提及sameTargets)不應誤報",
         _base_tactic(type="active", coef=1.75, rate=0.4, n=2,
                      effects=[{"k": "stat", "who": "enemy", "stat": "speed", "add": -30, "dur": 2, "n": 2,
                                "_todo": "sameTargets評估中, 暫維持獨立選標近似"}]),
         "對敵軍群體（2人）造成謀略攻擊（傷害率87.5%→175%）并降低其15→30點速度，持續2回合", False),
    ],
    "R30": [
        ("決水潰城式回歸(修復前coef與dot.coef相同應抓到): 純dot誤留頂層coef雙重計算",
         _base_tactic(type="active", coef=1.12, rate=0.45, n=2,
                      effects=[{"k": "dot", "who": "enemy", "coef": 1.12, "dur": 2, "n": 2}]),
         "準備1回合，對敵軍群體（2人）施加水攻狀態，每回合持續造成傷害（傷害率56%→112%），持續2回合", True),
        ("決水潰城式回歸(修復後coef歸零不應誤報)",
         _base_tactic(type="active", coef=0, rate=0.45, n=2,
                      effects=[{"k": "dot", "who": "enemy", "coef": 1.12, "dur": 2, "n": 2}]),
         "準備1回合，對敵軍群體（2人）施加水攻狀態，每回合持續造成傷害（傷害率56%→112%），持續2回合", False),
        ("放火/毒氣式合法雙動詞結構不應誤報(有獨立「造成...攻擊」一次性宣告)",
         _base_tactic(type="active", coef=1.0, rate=0.5, n=1,
                      effects=[{"k": "dot", "who": "enemy", "coef": 1.0, "dur": 1}]),
         "對敵軍單體造成謀略攻擊（傷害率100%），並使其陷入中毒狀態，每回合持續造成傷害（傷害率100%），持續1回合", False),
        ("coef與dot.coef不同不應誤報(非雙重計算, 兩段各自獨立數值)",
         _base_tactic(type="active", coef=1.18, rate=0.5, n=2,
                      effects=[{"k": "dot", "who": "enemy", "coef": 0.66, "dur": 1, "n": 2}]),
         "準備1回合，對敵軍群體（2人）造成一次兵刃攻擊（傷害率59%→118%）并附加灼燒狀態，每回合持續造成傷害（傷害率33%→66%），持續1回合", False),
        ("有主題揭露(提及雙重計算)不應誤報",
         _base_tactic(type="active", coef=1.12, rate=0.45, n=2,
                      effects=[{"k": "dot", "who": "enemy", "coef": 1.12, "dur": 2, "n": 2,
                                "_todo": "coef與dot疑似雙重計算, 待核實"}]),
         "準備1回合，對敵軍群體（2人）施加水攻狀態，每回合持續造成傷害（傷害率56%→112%），持續2回合", False),
    ],
    "R31": [
        ("定謀貴決式回歸(修復前撤回聲明與資料矛盾應抓到): _note聲稱撤回targetSel但欄位仍在",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": 0.2, "dur": 2,
                                        "targetSel": "mostDamaged",
                                        "_note": "批21覆核後撤回: 曾嘗試補targetSel:\"mostDamaged\"...已撤回此欄位, 恢復不含targetSel的版本"}]),
         "使敵軍兵力最高的武將嘲諷我軍全體，並使其受到的傷害提高10%→20%", True),
        ("定謀貴決式回歸(修復後真正刪除欄位不應誤報)",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": 0.2, "dur": 2,
                                        "_note": "批21覆核後撤回: 曾嘗試補targetSel:\"mostDamaged\"...已撤回此欄位, 恢復不含targetSel的版本"}]),
         "使敵軍兵力最高的武將嘲諷我軍全體，並使其受到的傷害提高10%→20%", False),
        ("已改用maxTroop不應誤報(欄位仍在但不是被聲稱撤回的那個, 且_note已更新為精確落地敘述)",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": 0.2, "dur": 2,
                                        "targetSel": "maxTroop",
                                        "_note": "已補targetSel:\"maxTroop\"精確落地, 不再是撤回後的無targetSel近似"}]),
         "使敵軍兵力最高的武將嘲諷我軍全體，並使其受到的傷害提高10%→20%", False),
        ("無撤回關鍵字不應誤報(純粹提及欄位名稱的正常揭露)",
         _base_tactic(coef=0, effects=[{"k": "amp", "who": "enemy", "val": 0.2, "dur": 2,
                                        "targetSel": "maxTroop",
                                        "_note": "targetSel:\"maxTroop\"精確選中兵力最高目標"}]),
         "使敵軍兵力最高的武將嘲諷我軍全體，並使其受到的傷害提高10%→20%", False),
    ],
    "R32": [
        ("虎痴式回歸(coef=0的passive型lockTarget讀不到, 應抓到)",
         _base_tactic(type="passive", coef=0, lockTarget=True),
         "戰鬥中，每回合選擇一名敵軍單體…", True),
        ("同一lockTarget欄位, coef>0的active型讀得到, 不應誤報",
         _base_tactic(type="active", coef=1.5, n=1, lockTarget=True),
         "戰鬥中，每回合選擇一名敵軍單體…", False),
        ("陷陣突襲式回歸(when.on==activeFired反應式不支援lockTarget, 應抓到)",
         _base_tactic(type="passive", coef=0.95, when={"on": "activeFired"}, lockTarget=True),
         "自身成功發動突擊戰法後，對目標發動1次兵刃攻擊", True),
        ("批152: 腹背受敵式回歸(active型coef歸零+targetSel, 對稱engine.js/sgz.py主迴圈新增的"
         "targetSel gate擴充「t.coef or t.targetSel or (hitsRepeat and effectsPerHit)」, "
         "targetSel從_ACPA_COEF_GATED移至_ACPA_SHARED後不應再被誤判孤兒)",
         _base_tactic(type="active", coef=0, n=1, targetSel="maxIntel",
                      extraHits=[{"who": "mainTargetAlly", "coef": 1.16, "kind": "intel"}]),
         "使敵軍智力最高者對其自身另一名隊友造成一次謀略攻擊", False),
        ("批152: lockTarget未受本次targetSel gate擴充影響, coef=0時仍應維持孤兒判定(對稱"
         "上方虎痴式回歸, 確認兩個欄位的coef-gated語意已正確拆分而非誤連坐移除)",
         _base_tactic(type="passive", coef=0, lockTarget=True, targetSel="maxIntel"),
         "戰鬥中，每回合選擇一名敵軍單體…", True),
        ("摧鋒斷刃式回歸(charge型+hitsRepeat, 批D修復後應讀得到, 不應誤報)",
         _base_tactic(type="charge", coef=0.5, n=3, hitsRepeat=True),
         "普攻後發動三次隨機打擊", False),
        ("批67: charge型+hitsRepeat+effectsPerHit(do_normal_attack()/doNormalAttack()批67新增"
         "逐hit呼叫apply_effects, 摧鋒斷刃首次落地使用), 不應誤報",
         _base_tactic(type="charge", coef=0.5, n=3, hitsRepeat=True, effectsPerHit=True),
         "普攻後發動三次隨機打擊,每次命中後對目標施加效果", False),
        ("批67: charge型單獨effectsPerHit(無hitsRepeat)雖非既有戰法組合, 仍應視為合法(charge"
         "shape的允許集合本身不強制兩者同時出現), 不應誤報",
         _base_tactic(type="charge", coef=0.5, n=1, effectsPerHit=True),
         "普攻後對目標施加效果", False),
        ("批71: 火燒連營式回歸(active型coef歸零+hitsRepeat+effectsPerHit同時出現, 對稱"
         "engine.js/sgz.py主迴圈新增的pair-exception「coef或(hitsRepeat且effectsPerHit)」"
         "觸發條件, 不應誤報)",
         _base_tactic(type="active", coef=0, n=2, hitsRepeat=True, effectsPerHit=True),
         "對敵軍單體施加灼燒狀態,每回合持續造成傷害,隨機施放2次", False),
        ("批71: active型coef歸零但只有hitsRepeat、缺effectsPerHit(未成對, 不觸發pair-exception,"
         "仍應視為孤兒抓到)",
         _base_tactic(type="active", coef=0, n=2, hitsRepeat=True),
         "對敵軍單體施加灼燒狀態,每回合持續造成傷害,隨機施放2次", True),
        ("批71: active型coef歸零但只有effectsPerHit、缺hitsRepeat(未成對, 仍應視為孤兒抓到)",
         _base_tactic(type="active", coef=0, n=1, effectsPerHit=True),
         "對敵軍單體施加灼燒狀態,每回合持續造成傷害", True),
        ("批71: command型coef>0時hitsRepeat/effectsPerHit皆讀得到(非本次修正重點, 但須確認"
         "coef>0分支不受pair-exception新邏輯影響, 不應誤報)",
         _base_tactic(type="command", coef=0.8, n=2, hitsRepeat=True, effectsPerHit=True),
         "對敵軍單體施加狀態,每回合持續造成傷害,隨機施放2次", False),
        ("批59更新: rateLeader用在reactive:dealtDamage(dealt_damage_for()已補上讀取, 不應誤報,"
         "取代批52前「該shape未支援」的舊回歸樣例)",
         _base_tactic(type="passive", coef=1.0, when={"on": "dealtDamage"}, rateLeader=0.6),
         "自身造成傷害時…自身為主將時機率提升", False),
        ("批59: reactive:dealtDamage上仍不支援的欄位(ammo, 對稱其餘shape既有孤兒欄位偵測邏輯)應抓到",
         _base_tactic(type="passive", coef=1.0, when={"on": "dealtDamage"}, ammo=10),
         "自身造成傷害時…", True),
        ("批59: rateScale用在reactive:dealtDamage(dealt_damage_for()已補上讀取, 不應誤報)",
         _base_tactic(type="passive", coef=1.0, when={"on": "dealtDamage"}, rateScale="force"),
         "自身造成傷害時…機率受武力影響", False),
        ("同一rateLeader用在reactive:attacked(淵然難測式, on_hit_for()已支援, 不應誤報)",
         _base_tactic(type="passive", coef=0, when={"on": "attacked"}, rateLeader=0.6,
                      effects=[{"k": "amp", "who": "self", "val": 0.03, "dur": 1}]),
         "自身受到攻擊時…自身為主將時機率提升", False),
        ("完全未知的頂層欄位名稱(疑似手誤/新原語忘記登記, 應抓到)",
         _base_tactic(type="active", coef=1.0, n=1, totallyUnknownField=True),
         "對敵軍單體造成兵刃攻擊", True),
        ("type==none的內政戰法整戰法跳過, 不應誤報(即使帶著奇怪欄位)",
         _base_tactic(type="none", coef=0, totallyUnknownField=True),
         "內政類戰法，不參與戰鬥", False),
    ],
    "R33": [
        # (a) 「兵力最低/損失最多」→ 需要 targetSel(mostDamaged/minTroop)
        ("刮骨療毒式回歸(本文兵力最高但heal缺targetSel, 應抓到)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 2.56, "dur": 1, "scale": "intel"}]),
         "為損失兵力最高的我軍單體清除負面狀態並為其恢復兵力（治療率256%，受智力影響）", True),
        ("同一戰法補上targetSel:mostDamaged後不應誤報",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 2.56, "dur": 1, "scale": "intel",
                                 "targetSel": "mostDamaged"}]),
         "為損失兵力最高的我軍單體清除負面狀態並為其恢復兵力（治療率256%，受智力影響）", False),
        ("targetSel:minTroop亦視為合格(垂心萬物既有寫法, 不應誤報)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 1.0, "dur": 1, "targetSel": "minTroop"}]),
         "為我軍兵力最低的武將恢復兵力（治療率100%）", False),
        # (b) 「隨機單體/目標隨機」→ 不得落入隱含min-troop後備分支
        ("益其金鼓式回歸(本文明寫隨機單體但heal缺e.n落入隱含min-troop, 應抓到)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.75, "dur": 1, "scale": "force"}]),
         "自身即將受到普通攻擊時，治療我軍隨機單體（治療率75%）", True),
        ("補上e.n=1後不應誤報(顯式隨機挑1人, 取代隱含後備)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.75, "dur": 1, "scale": "force", "n": 1}]),
         "自身即將受到普通攻擊時，治療我軍隨機單體（治療率75%）", False),
        ("勠力同心式陰性樣例('隨機執行N次'修飾次數而非目標, e.n=1後只殘留(c)的合格判定, 不應誤報, 防止(b)的隨機正則誤傷)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 1.0, "dur": 1, "n": 1}]),
         "治療我軍單體並提升其統率，隨機執行1-4次、受智力影響、統率提升16點。", False),
        ("(b)獨立驗證: '隨機執行N次'即使heal完全無選標(who=ally無n)也不應被(b)誤觸發(only(c)才該管, 見上一筆同文字改用n=1後的對照); 此處刻意用who=self規避(c), 純粹隔離驗證(b)regex本身不誤傷",
         _base_tactic(effects=[{"k": "heal", "who": "self", "coef": 1.0, "dur": 1}]),
         "治療我軍單體並提升其統率，隨機執行1-4次、受智力影響、統率提升16點。", False),
        # (c) 「單體」(緊鄰治療動詞) → 需要 who=self/leader/eventTarget/targetSel 或 e.n==1
        ("百計多謀式回歸(本文單體但heal缺顯式選標落入隱含min-troop, 應抓到)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.4, "dur": 1, "scale": "intel"}]),
         "戰鬥中，每回合有機率治療我軍單體（治療率40%，受智力影響）", True),
        ("補上e.n=1後不應誤報",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.4, "dur": 1, "scale": "intel", "n": 1}]),
         "戰鬥中，每回合有機率治療我軍單體（治療率40%，受智力影響）", False),
        ("who:eventTarget亦視為合格單體選標(反應式急救類, 不應誤報)",
         _base_tactic(effects=[{"k": "heal", "who": "eventTarget", "coef": 0.75, "dur": 1,
                                 "when": {"on": "damaged"}, "rate": 0.5}]),
         "使我軍單體獲得急救狀態，每次受到傷害時有50%機率回復一定兵力（治療率75%）", False),
        ("who:self亦視為合格單體選標(不應誤報)",
         _base_tactic(effects=[{"k": "heal", "who": "self", "coef": 0.5, "dur": 2, "scale": "force"}]),
         "恢復自身兵力並提高統率", False),
        # (d) 「群體(N人)」→ e.n 須數字相符
        ("仁德載世式回歸(本文群體2-3人但heal缺e.n, 應抓到)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.68, "dur": 1, "scale": "intel"}]),
         "每回合治療我軍群體（2-3 人，治療率34%→68%，受智力影響）", True),
        ("補上e.n=2後不應誤報(nMax=3的範圍取下界比對, 主要驗證非0非None)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.68, "dur": 1, "scale": "intel",
                                 "n": 2, "nMax": 3}]),
         "每回合治療我軍群體（2-3 人，治療率34%→68%，受智力影響）", False),
        ("e.n數字不符應抓到(群體2人但誤標n=1)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 1.2, "dur": 1, "n": 1}]),
         "為我軍群體（2人）恢復兵力（治療率120%）", True),
        # 金丹秘術式陰性樣例: e.all:true 精確表達「我軍全體」, 群體N人數字檢查應放行(不誤報)
        ("e.all:true對應本文全體語意, 不應誤報",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.58, "dur": 1, "scale": "intel", "all": True}]),
         "使我軍全體獲得休整狀態，每回合恢復一次兵力（回復58%，受智力影響）", False),
        # 主題綁定揭露豁免: 效果級_note提及目標相關關鍵字時應豁免(對稱R13既有慣例)
        ("已有主題相符的_note揭露時應豁免不誤報(topic關鍵字'單體'命中R13_TARGET_TOPIC_KW)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 2.56, "dur": 1,
                                 "_note": "已知本文為我軍單體選標, 待未來校準targetSel"}]),
         "為損失兵力最高的我軍單體恢復兵力（治療率256%）", False),
        # 無heal效果/無本文時應直接跳過(不誤報)
        ("無heal效果時不應觸發(其他k種類不受R33管轄)",
         _base_tactic(effects=[{"k": "amp", "who": "ally", "val": 0.1, "dur": 1}]),
         "為損失兵力最高的我軍單體提升攻擊力", False),
    ],
    "R34": [
        ("本文含會心但effects仍是amp EV折算應抓到(百步穿楊/猛擊類舊近似回歸測試)",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.15, "dur": 2}]),
         "普通攻擊之後，提高自身7.5%→15%會心機率（觸發時兵刃傷害提高100%），持續2回合", True),
        ("補上critUp後不應誤報(猛擊批H遷移後的正確形狀)",
         _base_tactic(effects=[{"k": "critUp", "who": "self", "val": 0.15, "dur": 2, "dmgType": "phys"}]),
         "普通攻擊之後，提高自身7.5%→15%會心機率（觸發時兵刃傷害提高100%），持續2回合", False),
        ("本文含奇謀但effects仍是amp EV折算應抓到(太平道法類舊近似回歸測試)",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.28, "dur": 99}]),
         "獲得14%→28%奇謀並提高自帶主動戰法發動機率", True),
        ("補上critUp(dmgType:intel)後不應誤報",
         _base_tactic(effects=[{"k": "critUp", "who": "self", "val": 0.28, "dur": 99, "dmgType": "intel"}]),
         "獲得14%→28%奇謀並提高自帶主動戰法發動機率", False),
        ("critDmgUp(幅度修飾語, 如華服)亦視為合格crit原語, 不應誤報",
         _base_tactic(effects=[{"k": "critDmgUp", "who": "self", "val": 0.12, "dur": 99, "dmgType": "phys"}]),
         "提高12%會心傷害", False),
        ("critUp+stackKey疊層形狀(逆鱗, 對稱amp+stackKey既有precedent)亦視為合格, 不應誤報",
         _base_tactic(effects=[{"k": "critUp", "who": "self", "val": 0.10, "dur": 2, "dmgType": "phys",
                                 "rate": 0.03, "when": {"on": "damaged"}, "stackKey": True, "maxStacks": 2}]),
         "受到傷害時，有3%機率獲得10%會心，持續2回合，可疊加2次", False),
        ("有主題相符的折算/EV揭露時應豁免不誤報(西涼鐵騎ifLeaderIs+scale複合缺口既有停損案例, 已用critUp但仍有殘留_todo)",
         _base_tactic(effects=[{"k": "critUp", "who": "ally", "val": 0.25, "dur": 3, "dmgType": "phys"}],
                       _todo="若馬騰統領則提高會心機率受速度影響, 條件式scale複合缺口, EV折算已由critUp取代但此殘留仍需查證"),
         "戰鬥前3回合，提高我軍全體12.5%→25%會心機率（觸發時兵刃傷害提高100%）；若馬騰統領，則提高會心機率受速度影響", False),
        ("完全無crit原語且無揭露應抓到(即使有ifLeaderIs等其他欄位, 仍應被R34獨立抓出crit本身缺失)",
         _base_tactic(effects=[{"k": "amp", "who": "ally", "val": 0.06, "dur": 99, "ifLeaderIs": "甘寧"}]),
         "若甘寧統領，提高友軍3%→6%會心", True),
        ("無會心/奇謀字樣的本文不應觸發(其他戰法不受R34管轄)",
         _base_tactic(effects=[{"k": "amp", "who": "ally", "val": 0.1, "dur": 1}]),
         "提高我軍全體造成的傷害", False),
    ],
    "R35": [
        ("effects內含_approx欄位應抓到(硬性檢查, 戰法頂層無其他問題但_approx本身就違規)",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 1, "_approx": "prob-ev"}]),
         "提高自身造成的傷害", True),
        ("_approx帶完整_note揭露文字亦不豁免(R35刻意設計: _approx無可豁免狀態)",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 1,
                                 "_approx": "已知折算", "_note": "這是很詳細的揭露說明文字"}]),
         "提高自身造成的傷害", True),
        ("戰法頂層(非effects內)含_approx亦應抓到(遞迴掃描, 對稱一騎當千/絕地反擊等頂層案例)",
         _base_tactic(_approx="某段近似敘述", effects=[]),
         "提高自身造成的傷害", True),
        ("extraHits內含_approx亦應抓到(遞迴掃描涵蓋extraHits)",
         _base_tactic(effects=[], extraHits=[{"who": "sameTarget", "coef": 1.0, "_approx": "prob-ev"}]),
         "提高自身造成的傷害", True),
        ("set內含_approx亦應抓到(遞迴掃描涵蓋set, 對稱絕計折謀等set._approx案例)",
         _base_tactic(effects=[], set={"coef": 0, "_approx": "殘留標記"}),
         "提高自身造成的傷害", True),
        ("choices內effects含_approx亦應抓到(遞迴掃描涵蓋choices巢狀effects)",
         _base_tactic(effects=[], choices=[{"weight": 1, "effects": [{"k": "amp", "val": 0.1, "_approx": "x"}]}]),
         "提高自身造成的傷害", True),
        ("無_approx且_note為歷史紀錄(含「已改用/取代」訊號詞)不應誤報(全庫常態寫法)",
         _base_tactic(effects=[{"k": "critUp", "who": "self", "val": 0.1, "dur": 1, "dmgType": "phys",
                                 "_note": "原本用amp近似折算EV, 現已改用critUp真擲骰取代舊近似"}]),
         "提高自身造成的傷害", False),
        ("無_approx且_todo誠實揭露未建模(非現行近似, 是誠實維持未實作)不應誤報",
         _base_tactic(effects=[],
                      _todo="本文某段機制過於複合, engine無法表達, 誠實維持未建模, 完全空白不擅自近似"),
         "提高自身造成的傷害", False),
        ("無_approx且完全無揭露文字亦不應誤報(R35只管_approx欄位與散文包裝關鍵字, 不是全庫揭露稽核)",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 1}]),
         "提高自身造成的傷害", False),
        ("_note含'近似'字樣但_note不在R35軟性檢查範圍內(只查_todo, 見check_r35設計說明),"
         "不應誤報——_note是歷史敘述欄位, 全庫389筆戰法常態合法提及'近似'描述過去狀態,"
         "若連_note都掃會拉出大量無關歷史敘述假警報(批K實測200+筆), 故只查_todo",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 1,
                                 "_note": "此處數值為近似值, 依原文機率折算而來"}]),
         "提高自身造成的傷害", False),
        ("_todo含'近似'字樣且全文找不到任何缺口揭露訊號詞應抓到(疑似用_todo散文規避硬性"
         "_approx檢查, 真正的R35軟性檢查目標案例)",
         _base_tactic(effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 1}],
                      _todo="此處數值為近似值, 依原文機率折算而來"),
         "提高自身造成的傷害", True),
    ],
    "R36": [
        # 標準SELFTEST_CASES只能用fn(p, txt)兩參數呼叫(_gaps預設None, 走真實sgz.py/
        # docs/engine.js檔案掃描)——因現行雙引擎已符合本批修正後的unique/multi結構特徵,
        # 以下皆應為陰性樣例(不誤報); 若未來有人不慎讓結構退化(如counter改回單一覆蓋
        # 欄位), 這些樣例會在下次跑--selftest時開始失敗, 直接抓到regression。帶_gaps
        # 合成覆寫的陽性(應抓到違規)路徑另見 _r36_selftest_extra()(run_selftest()內
        # 特例掛載, 對稱check_r20_capability_drift的作法, 見其呼叫端註解)。
        ("使用counter(反擊)的戰法, 現行引擎已符合multi結構特徵, 不應誤報",
         _base_tactic(effects=[{"k": "counter", "who": "self", "coef": 1.0, "kind": "phys", "prob": 1.0}]),
         "受到攻擊時反擊", False),
        ("使用regen(休整)的戰法, 現行引擎已符合unique結構特徵, 不應誤報",
         _base_tactic(effects=[{"k": "regen", "who": "self", "coef": 1.0, "dur": 2}]),
         "每回合恢復一次兵力", False),
        ("使用反應式heal(急救, k==heal+when.on:damaged)的戰法, 現行引擎已符合unique結構"
         "特徵, 不應誤報",
         _base_tactic(effects=[{"k": "heal", "who": "self", "coef": 0.5, "when": {"on": "damaged"}, "rate": 0.5}]),
         "受到傷害時機率恢復兵力", False),
        ("非反應式heal(無when.on, 非急救類)不應被R36管轄(不屬於任何NAMED_STATUS已確認項目)",
         _base_tactic(effects=[{"k": "heal", "who": "ally", "coef": 0.5}]),
         "治療我軍單體", False),
        ("完全不涉及NAMED_STATUS的戰法(amp)不應觸發R36",
         _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}]),
         "提高敵軍受到的傷害", False),
    ],
    "R37": [
        ("引用原文與現行effectText完全不符應抓到(夢中弒臣型態: 本文已改版, 揭露從未跟進)",
         _base_tactic(effects=[{"k": "counter", "who": "self", "coef": 1.5, "kind": "phys", "prob": 0.5, "dur": 99,
                                 "_note": "原文為「戰鬥第3回合起,25%->50%機率獲得反擊狀態,傷害率150%,直到戰鬥結束」"}]),
         "戰鬥第3回合起，自己行動時如果有負面狀態，則有25%→50%機率獲得100%規避（免疫傷害），持續1回合。", True),
        ("引用原文與現行effectText相符(容忍箭頭/空白排版差異)不應誤報",
         _base_tactic(effects=[{"k": "stat", "who": "self", "stat": "force", "add": 30, "dur": 2,
                                 "_note": "原文「提高自己15點 → 30點武力，持續2回合」"}]),
         "提高自己15點→30點武力，持續2回合", False),
        ("_note提及「原文」但非引號引用句型(純敘述, 非逐字比對斷言)不應誤報",
         _base_tactic(effects=[{"k": "stat", "who": "self", "stat": "force", "add": 10, "dur": 2,
                                 "_note": "原文明確提到武力加成, 已用stat效果建模。"}]),
         "提高自己武力", False),
        ("引用片段過短(<12字)不應誤報(避免排版雜訊誤判)",
         _base_tactic(effects=[{"k": "stat", "who": "self", "stat": "force", "add": 10, "dur": 2,
                                 "_note": "原文「武力加成」段對應此效果。"}]),
         "提高自己武力，持續2回合", False),
    ],
    "R38": [
        ("自身為副將時條件但無ifSub且無揭露應抓到(氣凌三軍型態)",
         _base_tactic(type="passive", coef=0.52, rate=1, when={"on": "attacked"}),
         "受到普通攻擊時對攻擊者進行一次反擊（傷害率26%→52%），自身為副將時，傷害率提升至37%→74%", True),
        ("有ifSub(effects級)不應誤報(殿後型態修復後)",
         _base_tactic(effects=[{"k": "stat", "who": "self", "stat": "command", "add": 40, "dur": 2, "ifSub": True}]),
         "提高自己武力，如果自己為副將則額外提高統率，持續2回合", False),
        ("有ifSub(extraHits級)不應誤報(氣凌三軍型態修復後)",
         _base_tactic(coef=0.52, when={"on": "attacked"},
                      extraHits=[{"coef": 0.22, "kind": "phys", "who": "sameTarget", "ifSub": True}]),
         "受到普通攻擊時對攻擊者進行一次反擊，自身為副將時，傷害率提升", False),
        ("有scaleIfSub不應誤報(一力拒守precedent)",
         _base_tactic(effects=[{"k": "heal", "who": "self", "coef": 2.68, "dur": 3, "scale": "force", "scaleIfSub": True}]),
         "自身為副將時，兵力恢復受武力影響", False),
        ("有揭露副將缺口不應誤報",
         _base_tactic(effects=[{"k": "stat", "who": "self", "stat": "force", "add": 30, "dur": 2,
                                 "_todo": "若自己為副將則額外提高統率的條件未建模, 無ifSub可用"}]),
         "提高自己武力，如果自己為副將則額外提高統率，持續2回合", False),
        ("team-composition語意(若我軍副將存活)不應誤報(酒池肉林型態, 與ifSub方向不同)",
         _base_tactic(coef=0.6, rate=0.5,
                      effects=[{"k": "stat", "who": "ally", "stat": "force", "add": 10, "dur": 99}]),
         "戰鬥第5回合起，若我軍副將存活，每回合對敵我全體造成兵刃傷害", False),
    ],
    "R39": [
        ("指揮戰法amp帶scale但完全缺scaleAtPrep應抓到(沉默漏標)",
         _base_tactic(type="command",
                      effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 99, "scale": "intel"}]),
         "", True),
        ("指揮戰法mitig只帶rateScale(無scale)缺scaleAtPrep應抓到(觸發機率縮放同樣算數)",
         _base_tactic(type="command",
                      effects=[{"k": "mitig", "who": "self", "val": 0.1, "dur": 1, "everyRound": True,
                                "rate": 0.3, "rateScale": "command"}]),
         "", True),
        ("已標scaleAtPrep:true不應誤報(依定則prep鎖定)",
         _base_tactic(type="command",
                      effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 99, "scale": "intel",
                                "scaleAtPrep": True}]),
         "", False),
        ("已標scaleAtPrep:false不應誤報(user戰報顯式豁免, 同true一樣視為已裁決)",
         _base_tactic(type="command",
                      effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 99, "scale": "intel",
                                "scaleAtPrep": False}]),
         "", False),
        ("非指揮戰法(active)不應誤報(user定則明確限定「指揮戰法」, 不擴及active)",
         _base_tactic(type="active",
                      effects=[{"k": "amp", "who": "self", "val": 0.1, "dur": 99, "scale": "intel"}]),
         "", False),
        ("k=heal(治療類, 排除)即使帶scale也不應誤報(user措辭增減益不含治療)",
         _base_tactic(type="command",
                      effects=[{"k": "heal", "who": "self", "coef": 0.5, "dur": 99, "scale": "intel"}]),
         "", False),
        ("k=dot(傷害載體, 排除)即使帶scale也不應誤報",
         _base_tactic(type="command",
                      effects=[{"k": "dot", "who": "enemy", "coef": 0.1, "dur": 2, "scale": "intel"}]),
         "", False),
        ("k不在白名單內(immune, 控制狀態族而非增減益數值)即使帶rateScale也不應誤報"
         "(保守範圍界定, 待user未來裁決是否併入白名單)",
         _base_tactic(type="command",
                      effects=[{"k": "immune", "who": "self", "types": ["stun"], "dur": 1,
                                "everyRound": True, "rate": 0.2, "rateScale": "maxStat"}]),
         "", False),
        ("完全無scale/rateScale的指揮戰法stat效果不應誤報(規則只管「有縮放卻漏標」這件事)",
         _base_tactic(type="command",
                      effects=[{"k": "stat", "who": "self", "stat": "force", "add": 20, "dur": 99}]),
         "", False),
    ],
    # R40基本樣例(2參數呼叫, 走真實r40_k_token_diff()——現行雙引擎應已對稱, diff為空,
    # 故只能可靠測試「不應誤報」這一側; 「應抓到違規」的注入式陽性樣例需要_diff參數,
    # 見_r40_selftest_extra()對稱R36的_gaps參數設計)。
    "R40": [
        ("正常戰法(k=amp, 現行雙引擎對稱)不應誤報",
         _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}]),
         "", False),
        ("本批6原語之一(k=lockFocus, 已對稱補齊)不應誤報",
         _base_tactic(type="passive",
                      effects=[{"k": "lockFocus", "who": "enemy", "n": 1, "everyRound": True, "ampVsLock": 0.33}]),
         "", False),
        ("無effects的空戰法不應誤報", _base_tactic(effects=[]), "", False),
    ],
    # R42基本樣例(2參數呼叫, 走真實_shared_innate_tactic_groups()——批133修復後現行
    # docs/data/generals.json應已無SP/CO變體共用自帶戰法entry的情形, 故只能可靠測試
    # 「不應誤報」這一側; 「應抓到違規」的注入式陽性樣例需要_groups參數, 見
    # _r42_selftest_extra()對稱R36/_gaps、R40/_diff既有設計)。刻意涵蓋本批親手修復的
    # 四個戰法名, 使其成為「當下鎖定」的迴歸防線——未來若有人不慎讓generals.json的tactic
    # 欄位又寫回同一字串, 這幾筆會在下次跑--selftest時直接翻紅。
    "R42": [
        ("SP黃忠自帶「定軍討將」批133修復後不應再被誤報共用",
         _base_tactic(nameZh="定軍討將"), "", False),
        ("黃忠自帶「百步穿楊」不應被誤報共用",
         _base_tactic(nameZh="百步穿楊"), "", False),
        ("SP劉曄自帶「計定謀決」批133脫鉤後不應再被誤報共用",
         _base_tactic(nameZh="計定謀決"), "", False),
        ("劉曄自帶「料事如神」不應被誤報共用",
         _base_tactic(nameZh="料事如神"), "", False),
        ("與共用無關的任意戰法名不應誤報", _base_tactic(nameZh="測試戰法999不存在"), "", False),
    ],
    # R43(批157): 看破↔破陣對偶原語不得互借。
    "R43": [
        ("看破文字配pierce應抓到(借用破陣族原語)",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 0.33, "dur": 1}]),
         "自身每回合獲得33%看破，造成傷害時無視目標一定比例的受到傷害降低效果", True),
        ("看破文字配ignoreMitig不應誤報(批157正確建模)",
         _base_tactic(effects=[{"k": "ignoreMitig", "who": "self", "val": 0.33, "dur": 1}]),
         "自身每回合獲得33%看破，造成傷害時無視目標一定比例的受到傷害降低效果", False),
        ("破陣文字配pierce不應誤報(正當既有用戶, 如勝戰/堅強之花/虎痴)",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 0.65, "dur": 99}]),
         "造成傷害時有65%機率附帶破陣", False),
        ("無視統率智力文字配pierce不應誤報(虎痴onKill precedent)",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 1.0, "dur": 99, "onKill": True}]),
         "如果擊敗目標，會使自身獲得破陣狀態（造成傷害時無視目標的統率和智力），直到戰鬥結束", False),
        ("破陣文字配ignoreMitig應抓到(借用看破族原語)",
         _base_tactic(effects=[{"k": "ignoreMitig", "who": "self", "val": 0.65, "dur": 99}]),
         "造成傷害時有65%機率附帶破陣", True),
        ("無關文字(無看破/無破陣措辭)配pierce不應誤報", _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 1.0, "dur": 99}]), "對敵軍單體造成兵刃傷害", False),
        ("無pierce/ignoreMitig效果的看破文字不應誤報(本規則只管k欄位是否借錯, 未落地是另一議題)",
         _base_tactic(effects=[{"k": "stun", "who": "enemy", "dur": 1}]),
         "看破敵軍陣型", False),
    ],
    # R44(批157): 破陣無標百分比=100%鐵則。
    "R44": [
        ("無視防禦無百分比但val非1.0應抓到",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 0.5, "dur": 99, "onKill": True}]),
         "如果擊敗目標，會使自身獲得破陣狀態（造成傷害時無視目標的統率和智力），直到戰鬥結束", True),
        ("無視防禦無百分比且val=1.0不應誤報(虎痴既有正確值)",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 1.0, "dur": 99, "onKill": True}]),
         "如果擊敗目標，會使自身獲得破陣狀態（造成傷害時無視目標的統率和智力），直到戰鬥結束", False),
        ("破陣帶明確百分比不應誤報(勝戰/堅強之花類, val可以<1.0)",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 0.65, "dur": 99}]),
         "造成傷害時有65%機率附帶65%破陣", False),
        ("多個pierce候選時保守跳過不誤報(對稱R24多候選退回慣例)",
         _base_tactic(effects=[{"k": "pierce", "who": "self", "val": 0.5, "dur": 1},
                                {"k": "pierce", "who": "enemy", "val": 0.3, "dur": 1}]),
         "造成傷害時無視防禦", False),
        ("無pierce效果的無關文字不應誤報", _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}]), "對敵軍單體造成傷害", False),
    ],
}


def _r36_selftest_extra():
    """R36進階自我測試(對稱check_r20_capability_drift的run_selftest()特例掛載模式) ——
    標準SELFTEST_CASES只能用fn(p, txt)兩參數呼叫, 無法測試「_gaps內帶True時應正確歸因
    出violation」這條路徑(需要第3參數_gaps)。這裡直接呼叫check_r36()/_named_status_
    conformance_gaps()驗證: (a) 合成_gaps帶反擊缺陷時, 使用counter的戰法應被抓到,
    不使用counter的戰法不應被抓到(歸因精確, 不誤傷無關戰法); (b) _named_status_
    conformance_gaps()對合成的「好」/「壞」原始碼字串應正確判斷有無缺陷(regex本身正確,
    不依賴真實檔案, 樣例刻意精簡, 對稱既有selftest設計原則)。回傳 (n_pass, n_fail, details)。"""
    n_pass, n_fail, details = 0, 0, []

    def check(cond, msg):
        nonlocal n_pass, n_fail
        if cond:
            n_pass += 1
        else:
            n_fail += 1
            details.append(f"[R36-extra] {msg}")

    ct_p = _base_tactic(effects=[{"k": "counter", "who": "self", "coef": 1.0, "kind": "phys", "prob": 1.0}])
    amp_p = _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}])
    bad_gaps = {"反擊": True}
    good_gaps = {"反擊": False}
    check(bool(check_r36(ct_p, "", _gaps=bad_gaps)), "使用counter的戰法在_gaps帶反擊缺陷時應抓到違規")
    check(not check_r36(ct_p, "", _gaps=good_gaps), "使用counter的戰法在_gaps無缺陷時不應誤報")
    check(not check_r36(amp_p, "", _gaps=bad_gaps), "不使用counter的戰法即使_gaps帶反擊缺陷也不應被誤傷(歸因需精確)")

    good_py = 'self.counters = []\n...\nupsert_named_status(u.counters, x, y)\n'
    bad_py_missing_list = 'self.counter = None\n'
    good_js = 'this.counters = [];\n...\nupsertNamedStatus(u.counters, x, y);\n'
    gaps_good = _named_status_conformance_gaps(sgz_src=good_py, js_src=good_js)
    gaps_bad = _named_status_conformance_gaps(sgz_src=bad_py_missing_list, js_src=good_js)
    check(gaps_good.get("反擊") is False, "合成的合格原始碼(counters清單+upsert)應判定反擊無缺陷")
    check(gaps_bad.get("反擊") is True, "合成的退化原始碼(缺counters清單宣告)應判定反擊有缺陷")

    return n_pass, n_fail, details


def _r40_selftest_extra():
    """R40對抗性自我測試(對稱_r36_selftest_extra的既有掛載模式) —— 標準SELFTEST_CASES
    只能用fn(p, txt)兩參數呼叫, 無法測試「_diff內帶真正落差時應正確歸因出violation」這條
    路徑(需要第3參數_diff), 也無法測試「人為在一側加假k, r40_k_token_diff()本身的regex
    比對邏輯是否真能抓到」這個更底層的問題(task批125明確要求: 「加selftest對抗樣例, 人為
    在一側加假k驗證規則抓得到」)。這裡直接呼叫check_r40()/r40_k_token_diff()驗證:
    (a) 合成_diff帶假k時, 使用該k的戰法應被抓到, 不使用的戰法不應被抓到(歸因精確,
        對稱R36的三組counter/amp測試)。
    (b) r40_k_token_diff()對合成的JS/Python原始碼字串片段應正確判斷: 只在一側出現的k
        (真正的雙引擎落差, 對稱本次事故lockFocus等6原語JS單邊缺席的真實情境)應被抓到;
        兩側皆出現的k(對稱, 非落差)不應被抓到; R40_EXEMPT清單內的k即使只在一側出現也
        不應被抓到(豁免生效)。
    回傳 (n_pass, n_fail, details)。"""
    n_pass, n_fail, details = 0, 0, []

    def check(cond, msg):
        nonlocal n_pass, n_fail
        if cond:
            n_pass += 1
        else:
            n_fail += 1
            details.append(f"[R40-extra] {msg}")

    # (a) 逐戰法歸因精確性(對稱R36的counter/amp兩戰法測試)
    fake_p = _base_tactic(effects=[{"k": "totallyFakeK125", "who": "self", "val": 1}])
    amp_p = _base_tactic(effects=[{"k": "amp", "who": "enemy", "val": 0.1, "dur": 1}])
    bad_diff = {"totallyFakeK125"}
    check(bool(check_r40(fake_p, "", _diff=bad_diff)), "使用假k的戰法在_diff帶該k時應抓到違規")
    check(not check_r40(fake_p, "", _diff=set()), "使用假k的戰法在_diff為空集合時不應誤報")
    check(not check_r40(amp_p, "", _diff=bad_diff), "不使用假k的戰法即使_diff帶該k也不應被誤傷(歸因需精確)")

    # (b) r40_k_token_diff()本身的regex比對邏輯(人為在一側加假k, 驗證規則抓得到; 對稱task
    # 原文「加selftest對抗樣例(人為在一側加假k驗證規則抓得到)」的明確要求)。合成原始碼片段
    # 刻意精簡, 只含regex需要匹配的最小樣式(k === "x" / k == "x"), 不依賴真實檔案。
    js_only_src = 'if (k === "onlyOnJsSide125") { doSomething(); }\n'
    py_only_src = 'x = 1  # no matching branch\n'
    diff1, js_toks1, py_toks1 = r40_k_token_diff(js_src=js_only_src, py_src=py_only_src)
    check("onlyOnJsSide125" in diff1, "人為只在JS側加假k, r40_k_token_diff()應抓到雙引擎不對稱")
    check("onlyOnJsSide125" in js_toks1 and "onlyOnJsSide125" not in py_toks1,
          "假k應正確歸類為「僅JS側」, 不應誤判成兩側皆有")

    py_only_src2 = 'if k == "onlyOnPySide125":\n    do_something()\n'
    js_only_src2 = 'let z = 1; // no matching branch\n'
    diff2, _, _ = r40_k_token_diff(js_src=js_only_src2, py_src=py_only_src2)
    check("onlyOnPySide125" in diff2, "人為只在Python側加假k, r40_k_token_diff()應抓到雙引擎不對稱(對稱方向)")

    # 對照組: 兩側皆有同一個k(真正對稱, 如本批修復後的lockFocus等), 不應被誤判為落差。
    both_js = 'if (k === "symmetricFakeK125") { x(); }\n'
    both_py = 'if k == "symmetricFakeK125":\n    x()\n'
    diff3, _, _ = r40_k_token_diff(js_src=both_js, py_src=both_py)
    check("symmetricFakeK125" not in diff3, "兩側皆支援的k不應被誤判為雙引擎落差(對稱案例零回歸)")

    # 豁免清單生效驗證: 即使某已知豁免k(如extendBuff)在合成樣例裡真的只在一側出現,
    # 仍不應進入diff(豁免清單優先於「只在一側出現」的機械判定, 見R40_EXEMPT個案理由)。
    exempt_only_js = 'if (k === "extendBuff") { y(); }\n'
    exempt_only_py = 'z = 2\n'
    diff4, _, _ = r40_k_token_diff(js_src=exempt_only_js, py_src=exempt_only_py)
    check("extendBuff" not in diff4, "R40_EXEMPT清單內的k(extendBuff)即使合成樣例只在一側出現也不應進入diff(豁免生效)")

    return n_pass, n_fail, details


def _r42_selftest_extra():
    """R42進階自我測試(對稱_r36_selftest_extra/_r40_selftest_extra既有掛載模式) —— 標準
    SELFTEST_CASES只能用fn(p, txt)兩參數呼叫, 無法測試「_groups內帶合成違規分組時應正確
    歸因出violation」這條路徑(需要第3參數_groups), 也無法測試「_shared_innate_tactic_
    groups()本身對合成武將清單的分組/前綴判斷邏輯是否正確」這個更底層的問題(對稱task批125
    對R40提出的「加selftest對抗樣例」要求, 本批同樣比照辦理)。這裡直接呼叫check_r42()/
    _shared_innate_tactic_groups()驗證:
    (a) 合成_groups帶違規分組時, 對應nameZh的戰法應被抓到, 不相干戰法不應被誤傷(歸因精確,
        對稱R36的counter/amp、R40的fake_p/amp_p兩戰法測試)。
    (b) _shared_innate_tactic_groups()對合成武將清單的判斷: SP/CO變體共用同一tactic字串
        應被抓到(批133真事故型態); 不同底層角色(去除前綴後仍不同名)各自使用不同戰法不應
        被誤判; 不同底層角色恰好共用同一tactic字串(去除前綴後仍不同名, 屬另一種資料問題,
        非本規則管轄範圍)不應被誤抓; SP/CO變體各自有獨立戰法(無共用)不應誤報; 三個以上
        武將共用同一entry也應正確歸類(不限剛好2人)。
    回傳 (n_pass, n_fail, details)。"""
    n_pass, n_fail, details = 0, 0, []

    def check(cond, msg):
        nonlocal n_pass, n_fail
        if cond:
            n_pass += 1
        else:
            n_fail += 1
            details.append(f"[R42-extra] {msg}")

    # (a) 逐戰法歸因精確性(對稱R36/R40既有兩戰法測試設計)
    shared_p = _base_tactic(nameZh="測試戰法甲")
    other_p = _base_tactic(nameZh="測試戰法乙")
    bad_groups = {"測試戰法甲": ["SP 測試將", "測試將"]}
    check(bool(check_r42(shared_p, "", _groups=bad_groups)), "戰法名落在違規分組內時應抓到違規")
    check(not check_r42(other_p, "", _groups=bad_groups), "不在違規分組內的戰法不應被誤傷(歸因需精確)")
    check(not check_r42(shared_p, "", _groups={}), "違規分組為空時不應誤報")

    # (b) _shared_innate_tactic_groups()本身的分組/前綴判斷邏輯(人為合成武將清單, 不依賴
    # 真實檔案, 對稱R36/R40「合成原始碼片段」的既有selftest設計原則)。
    gens_sp_share = [  # 批133真事故型態: SP變體與原版誤共用同一entry
        {"name": "SP 測試將", "tactic": "共用戰法"},
        {"name": "測試將", "tactic": "共用戰法"},
    ]
    gens_co_share = [  # CO變體(無空白前綴, 對稱co_wushuang.json既有命名慣例)同型bug
        {"name": "CO測試將", "tactic": "共用戰法CO"},
        {"name": "測試將", "tactic": "共用戰法CO"},
    ]
    gens_diff_chars_same_string = [  # 不同底層角色(去除前綴後仍不同名)恰好共用同一
        # tactic字串——即使這本身可能是另一種資料問題, 也不屬於R42「SP/CO變體」管轄範圍,
        # 不應被本規則誤抓(避免scope過寬吃進需要額外裁決的灰色地帶)。
        {"name": "武將甲", "tactic": "巧合同名戰法"},
        {"name": "武將乙", "tactic": "巧合同名戰法"},
    ]
    gens_no_share = [  # SP/CO變體各自有獨立戰法(批133修復後的健康狀態)不應誤報
        {"name": "SP 測試將", "tactic": "各自戰法1"},
        {"name": "測試將", "tactic": "各自戰法2"},
    ]
    gens_three_way = [  # 三個以上武將共用同一entry也應正確歸類, 不限剛好2人
        {"name": "CO測試將", "tactic": "三方共用"},
        {"name": "SP 測試將", "tactic": "三方共用"},
        {"name": "測試將", "tactic": "三方共用"},
    ]
    groups_sp = _shared_innate_tactic_groups(gens=gens_sp_share)
    groups_co = _shared_innate_tactic_groups(gens=gens_co_share)
    groups_diff = _shared_innate_tactic_groups(gens=gens_diff_chars_same_string)
    groups_none = _shared_innate_tactic_groups(gens=gens_no_share)
    groups_three = _shared_innate_tactic_groups(gens=gens_three_way)
    check("共用戰法" in groups_sp, "SP變體與原版共用同一自帶戰法應被判定為違規分組(批133真事故型態)")
    check("共用戰法CO" in groups_co, "CO變體與原版共用同一自帶戰法應被判定為違規分組(同型bug, CO前綴無空白)")
    check(not groups_diff, "不同底層角色(去除SP/CO前綴後仍不同名)恰好共用同一tactic字串不應被R42誤判(非本規則管轄範圍)")
    check(not groups_none, "SP/CO變體各自有獨立戰法(無共用)不應誤報")
    check("三方共用" in groups_three and len(groups_three["三方共用"]) == 3,
          "三個以上武將共用同一entry也應正確歸類(不限剛好2人)")

    return n_pass, n_fail, details


def run_selftest():
    """對每條規則跑其陽性/陰性樣例, 回傳 (n_pass, n_fail, fail_details)。
    批29 A: 額外把 R20 漂移偵測(check_r20_capability_drift)納入 selftest 的失敗條件——
    engine.js 掃描出的能力 token 若有不在 CAPABILITY_INVENTORY_IGNORE 白名單、且沒有任何
    ENGINE_CAPABILITY_ALIASES 別名描述提及的, 視為「新原語落地後忘記登記別名」的制度性
    缺口, selftest 直接失敗(而非只印警告), 逼維護者當下就補登, 不必等到下次盲測才發現
    (見批29任務背景: 批26-28新原語ifLeader/stackPer/dealtDamage/guardFor/normalOnly/
    choices傷害段擴充全沒登記, 讓江東猛虎的stale註記逃過偵測)。"""
    rule_fn_by_id = dict(RULES)
    n_pass, n_fail = 0, 0
    fail_details = []
    for rule_id, cases in SELFTEST_CASES.items():
        fn = rule_fn_by_id.get(rule_id)
        if fn is None:
            fail_details.append(f"[{rule_id}] 找不到對應的 check_r 函式(RULES 未註冊)")
            n_fail += 1
            continue
        for case_desc, p, txt, expect_violation in cases:
            try:
                result = fn(p, txt)
            except Exception as exc:
                n_fail += 1
                fail_details.append(f"[{rule_id}] {case_desc}: 執行時拋出例外 {exc!r}")
                continue
            got_violation = bool(result)
            if got_violation == expect_violation:
                n_pass += 1
            else:
                n_fail += 1
                expect_str = "應抓到違規" if expect_violation else "不應誤報"
                got_str = f"實際抓到{len(result)}筆" if result else "實際無違規"
                fail_details.append(f"[{rule_id}] {case_desc}: 預期{expect_str}, {got_str}")

    drift_gaps = check_r20_capability_drift()
    if drift_gaps:
        n_fail += 1
        fail_details.append(
            "[R20-drift] engine.js 支援下列能力 token, 但 ENGINE_CAPABILITY_ALIASES 無任何別名"
            f"描述提及, 疑似新原語落地後忘記登記(或應加入 CAPABILITY_INVENTORY_IGNORE 白名單"
            f"若確認不需要別名): {drift_gaps}"
        )
    else:
        n_pass += 1

    # R36進階自我測試(對稱上方R20-drift特例掛載, 見_r36_selftest_extra()說明)
    r36_pass, r36_fail, r36_details = _r36_selftest_extra()
    n_pass += r36_pass
    n_fail += r36_fail
    fail_details.extend(r36_details)

    # R36: 對真實 sgz.py/docs/engine.js 現況做一次實際掃描(非合成樣例), 確認雙引擎現況
    # 確實通過(全部已確認具名狀態結構特徵皆存在)——這是「當下鎖定」的防線: --selftest
    # 每次執行都會用真實檔案重新核對一次, 若未來有人不慎讓結構退化, 這裡會直接失敗
    # (不必等 lint() 全庫掃描才發現)。
    real_gaps = _named_status_conformance_gaps()
    real_bad = {k: v for k, v in real_gaps.items() if v}
    if real_bad:
        n_fail += 1
        fail_details.append(
            f"[R36-live] sgz.py/docs/engine.js 現況掃描發現具名狀態結構特徵缺失: {sorted(real_bad)}"
            "(見 NAMED_STATUS_CODE_SIGNATURES), 疑似regression"
        )
    else:
        n_pass += 1

    # R40進階自我測試(對稱上方R36/R20-drift特例掛載, 見_r40_selftest_extra()說明; task
    # 批125明確要求「加selftest對抗樣例, 人為在一側加假k驗證規則抓得到」)。
    r40_pass, r40_fail, r40_details = _r40_selftest_extra()
    n_pass += r40_pass
    n_fail += r40_fail
    fail_details.extend(r40_details)

    # R40: 對真實 docs/engine.js/sgz.py 現況做一次實際掃描(非合成樣例), 確認雙引擎現況
    # k分支集合確實對稱(扣除R40_EXEMPT豁免)——這是「當下鎖定」的防線, 對稱上方R36-live
    # 區塊: --selftest每次執行都用真實檔案重新核對一次, 若未來再有新原語落地時忘記雙引擎
    # 同步補齊(本次事故的重演), 這裡會直接失敗, 不必等到下次盲測/統籌診斷才發現。
    real_diff, real_js_tokens, real_py_tokens = r40_k_token_diff()
    if real_diff:
        n_fail += 1
        fail_details.append(
            f"[R40-live] docs/engine.js/sgz.py現況掃描發現k分支集合不對稱: {sorted(real_diff)}"
            "(未列入R40_EXEMPT豁免清單), 疑似新原語只補了單邊引擎——見r40_k_token_diff()"
        )
    else:
        n_pass += 1

    # R41(批127新規則): 行為級parity煙霧 —— 對真實 docs/engine.js/sgz.py 現況跑5組固定小隊
    # 對局(各n=100), 比對雙引擎winA是否在容許誤差內。對稱上方R36-live/R40-live「當下鎖定」
    # 慣例, 但這裡驗的是「執行結果」而非「原始碼靜態特徵」——R40驗k分支集合是否對稱存在,
    # R41驗「即使k分支集合對稱, 兩側實際跑起來的行為是否一致」, 專門補R40這個已知盲區(見
    # check_r41_parity_smoke()詳細docstring: 本批127事故的兩個真根因——緣分broadcast_only
    # 漏傳/虎侯when.on陣列裸===比對——皆屬「k分支存在但行為不同」, R40對兩者皆無感, 只有
    # R41這種實跑比對winA才抓得到)。每組5組×n=100場, 正常應在數秒到十餘秒內完成(JS側用
    # subprocess跑node, Python側直接import sgz), 一筆failure訊息代表一組分歧超標(見
    # R41_SMOKE_THRESHOLD_PP=20pp, 已用本批兩起真事故的73pp/36pp量級與n=100統計雜訊<10pp
    # 兩端驗證過閾值合理性)。
    r41_fails = check_r41_parity_smoke()
    if r41_fails:
        n_fail += 1
        fail_details.extend(r41_fails)
    else:
        n_pass += 1

    # R42進階自我測試(對稱上方R36/R40的_extra特例掛載, 見_r42_selftest_extra()說明)
    r42_pass, r42_fail, r42_details = _r42_selftest_extra()
    n_pass += r42_pass
    n_fail += r42_fail
    fail_details.extend(r42_details)

    # R42-live: 對真實 docs/data/generals.json 做一次實際掃描(非合成樣例), 確認SP/CO變體
    # 現況不再共用同一自帶戰法entry——批133(黃忠/SP黃忠、劉曄/SP劉曄)修復後應為0違規,
    # 這是「當下鎖定」的防線(對稱上方R36-live/R40-live既有慣例): --selftest每次執行都會
    # 用真實檔案重新核對一次, 若未來新增武將或編輯generals.json時不慎複製貼上漏改tactic
    # 欄位、重蹈本批修復前的覆轍, 這裡會直接失敗, 不必等到下次盲測/統籌診斷才發現。
    real_share_groups = _shared_innate_tactic_groups()
    if real_share_groups:
        n_fail += 1
        fail_details.append(
            f"[R42-live] docs/data/generals.json現況掃描發現SP/CO變體共用自帶戰法entry: "
            f"{real_share_groups}(批133修復後應為空, 疑似regression或新增武將重蹈覆轍)"
        )
    else:
        n_pass += 1

    return n_pass, n_fail, fail_details


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--json", metavar="PATH", help="輸出完整違規清單(JSON)到指定路徑")
    ap.add_argument("--summary", action="store_true", help="印人看的摘要(預設行為)")
    ap.add_argument("--selftest", action="store_true", help="跑對抗性自我測試(每條規則的陽性/陰性合成樣例), 不觸碰真實資料")
    args = ap.parse_args()

    if args.selftest:
        n_pass, n_fail, fail_details = run_selftest()
        print(f"=== lint_tactics.py --selftest ===")
        print(f"通過: {n_pass}  失敗: {n_fail}")
        for d in fail_details:
            print(f"  FAIL {d}")
        covered_rules = set(SELFTEST_CASES.keys())
        all_rules = {rid for rid, _ in RULES}
        missing = sorted(all_rules - covered_rules, key=lambda x: int(x[1:]))
        if missing:
            print(f"警告: 尚無self-test樣例的規則: {missing}")
        return 0 if n_fail == 0 else 1

    violations = lint()

    if args.json:
        with open(args.json, "w", encoding="utf-8") as f:
            json.dump(violations, f, ensure_ascii=False, indent=1)
        print(f"已寫入 {len(violations)} 筆違規到 {args.json}")

    if args.summary or not args.json:
        print(summarize(violations))

    return 0 if not violations else 1


if __name__ == "__main__":
    sys.exit(main())
