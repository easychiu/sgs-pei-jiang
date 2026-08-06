# 批170: 種族標籤(tags)引擎接線 — 台帳

裁決依據: scratchpad/_recheck_user_rulings.md「2026-08-06 標籤裁決」——蠻=兀突骨/孟獲/祝融夫人/
木鹿大王/朵思大王/沙摩柯(6), 黃=張角/SP張寶/SP張梁(3), 仙=左慈/于吉/華佗(3), 批169已在
data/generals.json + docs/data/generals.json 落地 `tags` 欄位。本批打通引擎消費端。

## 1. tags管線

- `docs/engine.js` `buildPool()`: POOL entry 新增 `tags: raw.tags || []`（缺欄位=空陣列, 190筆
  無tags武將零回歸）。
- `sgz.py` `General.__init__`: 新增 `self.tags = raw.get("tags", [])`（同上, docs/data/generals.json
  為讀取來源, 與engine.js runtime一致）。
- 兩引擎皆透過 `u.g.tags` 讀取（Unit建構子直接持有g=POOL entry, 無需額外接線）。

## 2. 新原語族

| 原語 | 層級 | 語意 | 消費端 |
|---|---|---|---|
| `ifCasterTag` | 效果級gate | 施放者須持有指定標籤(單一字串或陣列OR) | applyEffects/apply_effects 前置閘門段(對稱既有ifCasterNames) |
| `ifLeaderTag` | 效果級gate | 隊伍主將(allies[0])須持有指定標籤 | 同上(對稱既有ifLeaderIs, 比對標籤而非武將名) |
| `ifTargetTag` | dests過濾/target gate | 候選目標須持有指定標籤 | targetGateOk/`_target_gate_ok`（filter-then-pick池, 已登記進TARGET_GATE_KEYS）+ dests最終過濾段(對稱既有whoNames) |
| `rateTagBonus` | `{tag,per}` | 「部隊每多1名XX族武將額外提高N%機率」, 對稱既有`rateFactionBonus`但用`countAllyTag`(細分類)取代`countAllyFaction`(faction=="群"過寬近似) | eRate計算段 |
| `reducePctTagBonus` | `{tag,per,ifLeaderTag}` | preDmgHook專屬, `ifLeaderTag`先閘門「隊伍主將須持有該標籤」, 通過才用`countAllyTag`線性疊加reducePct | preDmgHook註冊端 |
| `attackerTagBonus` | settle效果段專屬(字串標籤) | 「攻擊者(src)持有指定標籤時, 非普攻傷害也疊加settle層數」, 與既有`normalOnly`為OR關係 | settle記錄寫入 + `hit()`內`dst.settle.layers`消費端 |
| `scaleIfTargetTag` | `{tag,scale,scaleDiv,from}` | k=="stat"/k=="mitig"專屬, 僅目標持有指定標籤才套用`scale`縮放(否則維持flat值), `from:"leader"`時縮放基準讀隊伍主將而非caster自身 | k=="stat"的`e.add`分支 + k=="mitig"的`mv`計算(對稱`tagScaleFactor`/`tag_scale_factor`新函式) |

輔助函式: `countAllyTag`/`count_ally_tag`(對稱`countAllyFaction`)、`hasTag`/`has_tag`、
`hasAnyTag`/`has_any_tag`、`tagScaleFactor`/`tag_scale_factor`。

## 3. 接通子句清單

| 戰法 | 舊_todo/近似 | 本批接線 |
|---|---|---|
| **象兵** | 批39 A/批87複核:「若統領為蠻族,部隊每多1名蠻族武將結算的傷害額外降低5%→10%」因faction=="群"無法篩出蠻族子集, 維持基礎10%不加成 | effects[0].preDmgHook 新增 `reducePctTagBonus:{tag:"蠻",per:0.10,ifLeaderTag:"蠻"}` |
| **毒泉拒蜀** | 批162:「我軍異民族武將造成的非普通攻擊傷害同樣會疊加猛毒層數」純資料缺口_todo(日版wiki已確認機制存在) | effects[0].settle 新增 `attackerTagBonus:"蠻"` |
| **聚石成金** | 批90工程B#7/批164複核:「對黃巾武將生效時受主將魅力/統帥影響」條件式scale因faction=="群"無法篩出黃巾子集, 維持flat值(A2項_todo) | effects[0](stat) 新增 `scaleIfTargetTag:{tag:"黃",scale:"charm",from:"leader"}`; effects[1]/[2](mitig×2, activeOnly/chargeOnly) 新增 `scaleIfTargetTag:{tag:"黃",scale:"command",from:"leader"}` |
| **南蠻渠魁** | 批87核實:「部隊每多一名蠻族武將額外提高15%機率」因faction=="群"誤把同陣營非蠻族也計入, 取基礎15%近似 | effects[0](amp) 新增 `rateTagBonus:{tag:"蠻",per:0.15}` |
| **太平道法** | 批52g: 具名白名單`ifCasterNames`/`whoNames`(7個名稱變體, 含"張寶"/"張梁"兩個generals.json查無此名的死條目) | effects[3]/[4](subs rateup) 白名單遷移為 `ifCasterTag:"黃"` + `ifTargetTag:"黃"`(集合完全等價: 現行3名黃巾武將張角/SP張寶/SP張梁與舊白名單有效交集一致) |

### 順掃結果
`data/tactics.json` 全庫 effectText grep 關鍵字組 {蠻/黃巾/仙} 確認**僅上述5筆戰法**涉及種族標籤
語意, 無其餘未接子句遺漏(仙人3位武將的自帶戰法金丹秘術/興雲布雨/青囊本文皆無仙人條件式子句,
tags欄位純供未來擴充, 本批不新增虛構語意)。

## 4. matchmaker.js

未改動——5筆接通戰法皆無 `teamGate` 欄位(該機制是「隊伍組成是否滿足戰法前提」的整條排除閘,
與本批「效果內條件式縮放/疊層」屬不同層級), 無需同步。

## 5. lint_tactics.py

`KNOWN_EFFECT_FIELDS` 新增登記: `ifCasterTag`/`ifLeaderTag`/`ifTargetTag`/`rateTagBonus`/
`attackerTagBonus`/`reducePctTagBonus`/`scaleIfTargetTag`（跨k通用全域欄位, 見R9幽靈欄位掃描
段落）。`python3 lint_tactics.py` 全綠(0違規)。

## 6. 斷言 #562-566(sgz.py `demo()`)

- **#562** 象兵 `reducePctTagBonus`: 主將蠻族+隊伍3名蠻族→reduce_pct=0.4(a) / 主將蠻族但隊上僅
  自己(cnt=1)→維持基礎0.2(b) / 主將非蠻族(ifLeaderTag閘門擋下)→維持基礎0.2(c)。
- **#563** 毒泉拒蜀 `attackerTagBonus`: 非普攻+非蠻族攻擊者不疊層(a, 零回歸對照) / 非普攻+我軍
  蠻族攻擊者疊層(b, 新解除子句) / 普攻(即使非蠻族)仍疊層(c, normalOnly本體零回歸)。
- **#564** 聚石成金 `scaleIfTargetTag`: stat段非黃巾flat+68(a) / 黃巾受隊伍主將魅力縮放≠68(b);
  mitig段非黃巾flat24%(c) / 黃巾受隊伍主將統帥縮放≠24%(d)。
- **#565** 南蠻渠魁 `rateTagBonus`: 統計驗證(N=800×2組), 隊上僅主將蠻族(cnt=1)觸發率≈0.15(a) /
  隊上共3名蠻族(cnt=3)觸發率≈0.45(b)。
- **#566** 太平道法 `ifCasterTag`/`ifTargetTag`: 黃巾主將施放→黃巾副將獲rateup(a) / 非黃巾副將
  不獲得(b, ifTargetTag閘門) / 非黃巾主將施放→黃巾副將亦不獲得(c, ifCasterTag閘門擋下caster
  自己)。同步改寫既有斷言(批52g太平道法whoNames檢查, 原無編號行內斷言)為查新欄位。

全部單元測試直接呼叫`apply_effects()`/`hit()`隔離驗證(不經`fight()`隨機戰報, 對稱既有批163
#510-515系列慣例), 避免額外統計變異來源(僅#565因觸發率驗證需要統計抽樣N=800）。

## 7. 閘門結果

- `PYTHONIOENCODING=utf-8 python3 lint_tactics.py`: 0違規全綠(scratchpad/_b170_lint_full.txt)。
- `PYTHONIOENCODING=utf-8 python3 sgz.py --selftest`: 見 scratchpad/_b170_test.txt / _b170_test2.txt
  （#1-561既有全數通過零回歸 + #562-566新增全數通過, 詳見輸出檔尾段）。
- `node --check docs/engine.js`: 語法通過。
- `node scratchpad/_b170_smoke_js.js`（存 scratchpad/_b170_smoke_js_out.txt）: tags透傳12/12,
  5個定向場景(南蠻渠魁/象兵/毒泉拒蜀/聚石成金+太平道法/太平道法非主將)各10場+20場隨機回歸
  smoke, 合計 ok=70 fail=0。

## 8. 南蠻隊(孟獲系)單場trace觀察

`scratchpad/_b170_smoke_js_out.txt` 場景1(孟獲/兀突骨/祝融夫人 vs 顏良/SP周瑜/朱儁, 全隊蠻族
觸發rateTagBonus滿額+0.30, 理論發動率0.15+0.15×2=0.45): 10場皆 winA=1（隊伍強度差距大, 非
rateTagBonus本身效力驗證——精確效力驗證見斷言#565統計測試N=800）。場景2(沙摩柯/木鹿大王/
朵思大王, 全隊蠻族觸發象兵reducePctTagBonus滿額0.2+0.10×2=0.4結算傷害降低)與場景3(朵思大王/
孟獲/沙摩柯, 我軍蠻族普攻/戰法傷害觸發毒泉拒蜀attackerTagBonus非普攻疊層)胜率呈现正常區間
(0.3~1.0), 未見崩潰或異常戰報。

## 硬規則遵循確認

- 僅修改: `docs/data/tactics_parsed.json`、`docs/engine.js`、`sgz.py`、`lint_tactics.py`、
  `scratchpad/`。`data/tactics.json`與generals雙檔完全未動。`matchmaker.js`未改動(無需要)。
- 未編造任何數值——象兵per=0.10/南蠻渠魁per=0.15/毒泉拒蜀tag="蠻"/聚石成金scale維度(charm/
  command)皆直接照抄本文既有措辭與既有_note揭露的滿級值, 未新增或臆測數字。
- 雙引擎(engine.js/sgz.py)對稱實作, 逐一比對函式簽名/欄位命名(camelCase↔snake_case慣例)。
- 未執行git操作。
