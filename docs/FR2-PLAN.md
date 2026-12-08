# FR2（毫米波）支援規劃

> 2026-12 使用者提出：5G RRU 目前只針對 FR1 設計，FR2 的結構完全不同（RF／Digital 拆板、沒有腔體濾波器、
> 天線面要塑膠罩），需要一套 FR2 專用的設定、計算與 3D。本文件記錄使用者的決定與分兩個 PR 的做法。

## 使用者的參考案（照片）與 FR2 的結構

- RF 板與 Digital 板**拆板**，用板對板連接器接起來。兩種接法：
  1. **上下疊板**：連接器在兩片的板邊，從上面看兩片只在連接器附近重疊（參考案就是這種）。
  2. 同一平面、板邊對接（其他案子，多半單面散熱）。
- **沒有腔體濾波器**。
- PWR 是**另一片小板**（照片 5 左下）。
- 參考案是**雙面散熱**：正面（天線面）散 Digital 的熱；背面散 RF 的熱，內部有熱管（RF 熱源集中，要借用其他區域的鰭片）。
- 天線面外殼：**天線掃描角範圍內要用塑膠**（局部）。

## 使用者的決定

| # | 問題 | 決定 |
|---|---|---|
| 分路 | 要不要在 5G RRU 裡同時判斷 FR1／FR2 的規則 | **照 AI-Thermal 的專案頻段（`projects[id].band`）分路**：選 FR2 時 5G RRU 自動切成 FR2 專用的設定介面、計算與 3D。FR1 的程式不動；FR2 以「模組」為單位另寫一套（不是整份 index.html 複製一份） |
| PWR | 電源板 | 獨立的一片板子 |
| 1 | 熱模型 | 簡化的雙面模型 OK：**前蓋散 Digital＋PWR**、**後殼散 RF**；熱管把後殼視為均溫；**兩面之間不傳熱** |
| 2 | 塑膠窗旁的前蓋鰭片 | **照掃描角自動斜切**，斜切後的面積照樣算進散熱面積 |
| 3 | 天線陣列尺寸 | 天線 team 之後會給整個 pattern 的 2D 圖；在那之前先手填陣列外框 |
| 4 | 先做哪一種 | 先做參考案：**上下疊板＋雙面散熱** |
| 5 | 複製專案 | 複製專案時把頻段（band）寫進新專案；匯出的 JSON 也帶 band |

## 分兩個 PR

### PR 1（本 PR）：頻段分路＋FR2 參數＋FR2 計算＋結果卡

- **分路**：`projBandRaw`（document 的 `band` 原值）；`'FR2'` → `body.band-fr2`、`computeAll` 轉給 `computeAllFr2`、
  `listBadGlobals` 轉給 `listBadGlobalsFr2`、`rru_result` 轉給 `rruDesignResultFr2`。其他值（含不認得的 `'FR3'`）照 FR1，標籤與橫幅寫出來。
  - 讀：`cloudLoadOne`、`handleFileLoad`（匯出的 JSON 帶 band）；切回分頁（`checkProjectFreshness`）發現 AI-Thermal 改了頻段 →
    沒有未存修改就重新載入，有就當場切換、修改保留。
  - 寫：**一般存檔不寫 band**（AI-Thermal 擁有它）；只有「複製專案」與「匯出專案」原樣帶過去。
- **參數控制台**：新區段「FR2 疊板・天線・熱管」（`fr2-only`）；FR1 專用的 PCB 長寬、屏蔽罩、濾波器、Filter／Shielding 密度、
  h／流阻比／整機長寬卡在 FR2 藏起來（`fr1-only`）。共用：環境溫度、安全係數、鰭片製程與係數、PCB 板厚（AI-Thermal 沒設定分類板厚時）、
  散熱器基板厚（＝後殼基板）、鋁／PCB 密度、防水邊距、銅塊、Air Gap、鰭片厚度、Via／TIM／錫片。
- **計算**（`fr2Calc.js` 幾何核心＋`computeAllFr2`）：見下一節。
- **結果**：參數控制台的整機長寬／塑膠窗／兩面結果卡；詳細分析（前三名先列兩面各自的瓶頸、分析表標前蓋／後殼、溫升組成用自己那一面）；
  視覺化報告（設計結果、兩面散熱怎麼決定的、整機高度算式、整機組成）。
- **還不支援 FR2 的頁面**：3D 模擬視圖、敏感度分析、機構圖定位顯示說明；PDF 報告跳提示。

### PR 2（下一版）：FR2 3D

- `viewer3dFr2.js`（從 `viewer3d.js` 複製出 FR2 需要的部分：外殼、PCB、元件、鰭片；不改 FR1 的 `viewer3d.js`）。
- 疊板（RF／Digital／PWR 三片＋板對板連接器）、後殼鰭片＋熱管、前蓋鰭片（窗旁斜切的外形）、塑膠天線罩、天線陣列。
- 3D 頁的調整存 `layout3d_fr2`（不跟 FR1 的 `layout3d` 混用）。
- 之後：天線 team 的 2D pattern 圖取代手填的陣列外框；同平面對接＋單面散熱的接法；PDF、敏感度分析。

## FR2 計算模型（PR 1）

座標（mm）：x＝沿整機長度、0 在 I/O 端（吊掛時的下方）；z＝沿寬度、0 在左邊（**從天線面看**、I/O 端朝下）；
y＝厚度方向、0 在 RF 板的天線面，往前（天線面）為正。

### 板子排列（`Fr2Calc.layout`）

- RF 板 `fr2_rf_L × fr2_rf_W`；Digital 板接在 RF 板的 `fr2_dg_side` 那一邊、重疊 `fr2_ov`（連接器所在）、沿那一邊置中；
  PWR 板貼在 RF 板的 `fr2_pw_side` 那一邊（邊貼邊、不重疊）：Digital 在相鄰的邊時**靠 Digital 那一端**（照片 5：左下），在對面時置中。
- 外殼長寬＝三片板子的外框 ＋ 防水邊距（Top／Bottom 加在長、Left／Right 加在寬，同 FR1 的 `rruFootprint`）。
- 擋計算的錯誤：兩片放同一邊、重疊 ≥ 板子尺寸、PWR 與 Digital 重疊、天線陣列超出 RF 板、前腔放不下 Digital 板、掃描角＋餘裕 ≥ 89°。

### 疊構與整機高度

```
後鰭片 FH_r → 後殼基板 t_base → 後腔 cav_r → RF 板 t_rf → [y=0 天線面] → 前腔 cav_f（Digital 板在 y = b2b）→ 前蓋 fc_t → 前鰭片 FH_f
H ＝ FH_r ＋ t_base ＋ cav_r ＋ t_rf ＋ max(cav_f ＋ fc_t ＋ FH_f, rad_gap ＋ rad_t)
```

- 前腔要放得下 Digital 板：`cav_f ≥ b2b ＋ t_dg`。
- RF／Digital 板厚＝AI-Thermal 該分類的 PCB 板厚（`pcb_thickness`），沒設定才用參數控制台的 PCB 板厚。

### 塑膠窗與鰭片斜切（決定 2）

- 掃描角：水平（方位）沿寬度 z、垂直（仰角）沿長度 x；θ ＝ 掃描角 ＋ 角度餘裕。
- 陣列外一點離陣列 (dx, dz)，金屬可以到的高度 `y < max(dz / tan θaz, dx / tan θel)`。
- 塑膠窗＝陣列四周各外擴 `h0 · tan θ`（`h0 ＝ cav_f ＋ fc_t`，前蓋外表面）；超出外殼的部分裁掉並提醒。
- 窗旁鰭片的高度上限（從前蓋外表面算）＝ `max(dz / tan θaz, dx / tan θel) − h0`；每片鰭片沿長度每 1 mm 取樣，
  `S(FH) ＝ Σ min(FH, 上限) · dx`（排序＋前綴和，`Fr2Calc.capSum`）。
- 前蓋與 Digital／PWR 板（含元件，最高到前腔頂）伸進掃描範圍 → 提醒（不擋計算）。

### 兩顆散熱器（決定 1）

| | 後殼（RF） | 前蓋（Digital＋PWR） |
|---|---|---|
| 熱負載 | RF 元件合計 | Digital＋PWR 元件合計 |
| 允許溫升 | 這一面最小的那顆（瓶頸） | 同左 |
| 面積 A(FH) | `L×W ＋ 2 × 片數 × L × FH`（同 FR1） | `(L×W − 塑膠窗) ＋ 2 × S(FH)` |
| 反推 | `熱負載 × 安全係數 ＝ h × η × A(FH) × 允許溫升`；h、η 與 FR1 同一組（`calcHValue`、`calcEtaFin`、製程係數、Die-casting 根部厚度） | 同左（二分法反推 FH，上限 400 mm） |
| DRC | 同 FR1（流阻比、h_conv、Air gap、Embedded 100 mm、Die-casting） | 同左 |

- 散熱器溫度 ＝ 環溫 ＋ 允許溫升 ÷ 安全係數（同 FR1）；每顆元件用自己那一面的溫度算 Tc／Tj。
- 熱管：後殼在 RF 板範圍外的面積比例 × RF 熱負載（× 安全係數）÷ 熱管數 > 每支 Qmax → 提醒；沒有熱管 → 提醒（均溫假設不成立、結果偏樂觀）；
  Digital 在 RF 下方（I/O 端）→ 熱管反重力提醒。
- 重量：後殼（基板＋鰭片）、前蓋（扣掉塑膠窗＋鰭片）、外框牆（3 mm × 內部高度）、塑膠天線罩、PCB 三片。

### 已知的簡化（文件與畫面都有寫）

- 兩面各自均溫、互不傳熱；前蓋鰭片的 h、η 用名目鰭片高（斜切的鰭片較矮、效率其實較高 → 偏保守）。
- 塑膠窗附近的氣流受擾動、塑膠罩本身的散熱都沒算。
- 窗的外形是矩形（陣列外框外擴）；天線 team 的 2D pattern 圖來了以後再換成實際外形。

## 資料（共用資料庫）

- 讀 `projects[id].band`（AI-Thermal 寫；沒有 key＝FR1）。一般存檔不寫，複製專案與匯出專案原樣帶過去。
- FR2 專用的 `global_params`：`fr2_rf_L／W`、`fr2_dg_L／W`、`fr2_pw_L／W`、`fr2_dg_side`、`fr2_ov`、`fr2_pw_side`、`fr2_b2b`、`fr2_cav_f`、`fr2_fc_t`、`fr2_cav_r`、
  `fr2_ant_L／W`、`fr2_ant_dx／dz`、`fr2_scan_az／el／mg`、`fr2_rad_gap`、`fr2_rad_t`、`fr2_rad_density`、`fr2_hp_n`、`fr2_hp_qmax`
  （只有 FR2 專案寫；FR1 專案不寫、資料庫原本有的照 merge 保留）。
- `rru_result`（FR2）：`{ band:'FR2', ok:false, why, design_ok, design_why?, fin_tech, L_hsk, W_hsk, H_rru, t_base, fc_t, fin_t, gap, …, window_mm, rear:{…}, front:{…} }`。
  熱網路工具 06 的鰭片連動只認得單一散熱器 → `ok` 一律 false（避免它把後殼當整機）；兩面的結果在 `rear`／`front`。
