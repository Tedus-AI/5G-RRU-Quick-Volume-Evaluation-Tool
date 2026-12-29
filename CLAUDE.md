# Claude Code 啟動說明

## 開始前請閱讀以下 Skill 檔案
- .claude/skills/impeccable-frontend-design.md：Create distinctive, production-grade frontend interfaces with exceptional design quality — actively avoiding generic AI aesthetics. Use this skill whenever the user asks to build web components, pages, artifacts, dashboards, forms, tools, posters, or any UI. Also use when the user asks to audit, polish, simplify, critique, animate, or improve an existing interface. Generates creative, polished code that avoids AI slop: no Inter font, no purple gradients, no card-in-card nesting, no glassmorphism by default. Based on the Impeccable design system (github.com/pbakaus/impeccable).
- .claude/skills/pptx.md：Use this skill any time a .pptx file is involved in any way — as input, output, or both. This includes: creating slide decks, pitch decks, or presentations; reading, parsing, or extracting text from any .pptx file (even if the extracted content will be used elsewhere, like in an email or summary); editing, modifying, or updating existing presentations; combining or splitting slide files; working with templates, layouts, speaker notes, or comments. Trigger whenever the user mentions \"deck,\" \"slides,\" \"presentation,\" or references a .pptx filename, regardless of what they plan to do with the content afterward. If a .pptx file needs to be opened, created, or touched, use this skill.
- .claude/skills/pdf.md：Use this skill whenever the user wants to do anything with PDF files. This includes reading or extracting text/tables from PDFs, combining or merging multiple PDFs into one, splitting PDFs apart, rotating pages, adding watermarks, creating new PDFs, filling PDF forms, encrypting/decrypting PDFs, extracting images, and OCR on scanned PDFs to make them searchable. If the user mentions a .pdf file or asks to produce one, use this skill.
- .claude/skills/thermal-engineering-expert.md：>
- .claude/skills/uiux-designer-expert.md：>
- .claude/skills/xlsx.md：Use this skill any time a spreadsheet file is the primary input or output. This means any task where the user wants to: open, read, edit, or fix an existing .xlsx, .xlsm, .csv, or .tsv file (e.g., adding columns, computing formulas, formatting, charting, cleaning messy data); create a new spreadsheet from scratch or from other data sources; or convert between tabular file formats. Trigger especially when the user references a spreadsheet file by name or path — even casually (like \"the xlsx in my downloads\") — and wants something done to it or produced from it. Also trigger for cleaning or restructuring messy tabular data files (malformed rows, misplaced headers, junk data) into proper spreadsheets. The deliverable must be a spreadsheet file. Do NOT trigger when the primary deliverable is a Word document, HTML report, standalone Python script, database pipeline, or Google Sheets API integration, even if tabular data is involved.

## 共用資料庫（thermal_db.json）寫入規則 ⚠️

本工具與 `AI-Thermal-pad-and-stud-size-Evaluation-Tool` **共用同一份 `thermal_db.json`**。多工具寫同一份 DB 時，**永遠不要假設自己擁有整顆 document**。

### Schema 概觀

頂層 collections（各工具會用到的 keys 用括號標註）：

```
{
  "rf_library":      { ... },   // 共用
  "digital_library": { ... },   // 共用
  "pwr_library":     { ... },   // 共用
  "projects": {
    "<project_id>": {
      // 5G-RRU 寫: meta, project_name, global_params（FR2 專案另寫 fr2_* 疊板／天線參數＋每片板子的熱往哪一面 fr2_rf_sink／fr2_dg_sink／fr2_pw_sink＋
      //            殼體 fr2_cav_r（後殼基座內面→後殼開口）／fr2_cav_f（前蓋開口→前蓋內面）＋板子的離基座高度 fr2_base_h（見「殼體與基準點」）＋整機架構 fr2_arch（雙面／單面散熱 × 疊板 RF 在上／疊板 Digital 在上（'…-stack-dg'）／平對接）＋塑膠天線罩延伸 fr2_rad_ext_x／y＋前蓋材質 fr2_front_mat＋板子位置 fr2_dg_x…／fr2_pw_mode…＋兩面各自的鰭片與安全係數 fr2_rear_*／fr2_front_*（含基座擴散 _spread／_kb，見「基座擴散熱阻」），
      //            見「FR1／FR2 分路」的「排列通吃＋兩面鰭片」；FR1 的基座擴散 base_spread（'off'／'dc'／'al'／'hp'／'custom'）＋base_kb（自訂 K），見「FR1 的基座擴散」；鰭片禁長區域 fin_ko／fin_ko_pct（FR1）、fr2_rear_ko／fr2_front_ko＋_pct（FR2），
      //            見「鰭片禁長區域」）, rf_data, digital_data, pwr_data,
      //            layout3d（3D 頁的調整，以 _cid 為 key；見「3D 模擬視圖」；posL＝機構圖定位的逐顆長度位置、
      //                      mech＝機構圖的螺絲孔與板邊缺口，見「📐 機構圖定位」）,
      //            FR2 的天線陣列（天線禁置區）跟著 BF IC 推算：fr2_ant_pitch（單元間距）／fr2_ant_dummy（外圈 dummy 圈數）／fr2_ant_edge（板邊）＋fr2_ant_manual（✂ 改手填才 true；
      //            推算時 fr2_ant_L／W 是推導值、照樣寫），見「天線陣列跟著 BF IC」；
      //            layout3d_fr2（FR2 專案的 3D 頁調整：{ bf:{sub, wall, split, axis, rot90, rowPitch, colPitch, grid, gapK}（BF IC 排法設定；axis 'tb'＝上下各半、rot90＝本體原地轉 90°、gapK＝H／V 兩組中間多空幾排天線單元（預設 2 不寫）、
      //                          rowPitch／colPitch＝列距／行距；edgeB／edgeL＝3D 填過的 BF IC 座標（最下面那一列／最左邊那一行的中心離 RF 板下緣／左緣，陣列跟著 BF IC 推算時當錨點，見「BF IC 的座標以 3D 調的為準」；
      //                          沒填＝置中＋天線陣列偏移 global_params.fr2_ant_dx／dz）, hgtFree:{<_cid>:true}（BF IC 高度改成自己填）,
      //                          posL:{<_cid>:[每顆在 3D 的長度位置 mm 或 null]}（一列多顆時逐顆擺；只改 3D、不改溫度計算）,
      //                          posW:{<_cid>:[每顆橫向 mm 或 null]}（元件中心距那一片板子的左緣）, turn:{<_cid>:[每顆 0／90]}（3D 頁拖曳、⟳）,
      //                          sink:{<_cid>:'front'|'rear'}（元件設定「走哪一面」：這顆改走另一面散熱器；不寫進 AI-Thermal 的元件規格）,
      //                          io:[{id, type, pos, y?}]（3D 的數位 I/O 接頭；沒動過不寫、刪光＝[]；見「FR2 的數位 I/O」）,
      //                          r:{fin, rad, base, edge}（3D 的圓角 mm：鰭片兩端／天線罩四角／外殼四角／殼邊（前蓋頂面、後殼底面的外緣稜邊）；只改 3D，見「FR2 側欄整理」）}；
      //                          跟 FR1 的 layout3d 分開，見「FR1／FR2 分路」的 BF IC 與 FR2 3D）,
      //            rru_result（存檔時的設計結果：鰭片高、片數、外型、h、η、K_FIN、有效鰭片長涵蓋率 fin_cover；熱網路工具 06 唯讀，見「鰭片係數與設計結果」；
      //                        FR2 專案是兩顆散熱器的形狀 { band:'FR2', ok:false, …, rear, front, radome_mm, stack_top, base_h_mm, rear_cav_mm, front_cav_mm, ant_front_mm }；fin_count＝全寬排得下的片數、fin_count_real＝實際長得出來的，見「FR1／FR2 分路」）
      // AI-Thermal Tab2 寫: thermal_specs（含 Thermal Via 計算頁的 thermal_specs[元件].via）, hidden_components,
      //                     ⚠ 本工具**唯讀** thermal_specs（3D 元件大小、Thermal Via 逐顆 K_eff：via、epadSize、TIM 厚度：icToHSK），永遠不寫
      //                     param_temp, param_temp_custom,
      //                     param_backoff, param_backoff_rt,
      //                     param_duplex, param_duplex_rt,
      //                     tcPlacement,
      //                     band（專案頻段 'FR1'／'FR2'，AI-Thermal 新增專案時選、EE/RF/PWR 頁條件表可改；沒有 key＝FR1；
      //                           FR2 不寫 param_backoff*／param_duplex*）—— ⚠ 本工具**讀**它來分路（'FR2' → FR2 專用的參數控制台與計算，
      //                           見「FR1／FR2 分路」）；一般存檔不寫、updateDoc 原樣保留；**「複製專案」與「匯出專案」原樣帶過去**
      //                           （使用者決定 2026-12：複本要保持同一個頻段）
      //                     pcb_thickness（PCB 板厚 mm：{ RF, Digital, PWR }，AI-Thermal EE/RF/PWR 頁三個分類標題列的下拉；
      //                           沒有 key＝沒設定）—— ⚠ 本工具**唯讀**（Thermal Via 元件的板厚一律取它；那個分類沒設定 → 擋計算，
      //                           沒有 t_PCB 退路，見「Thick(mm)」一節），永遠不寫、updateDoc 原樣保留；熱網路工具匯入專案時也讀
      //                     thermal_specs[元件].path2（2R：另一面也散熱）＝'air'（經 via 到 PCB、散到空氣）｜'tim'（再接 TIM＋散熱器，
      //                           另有 path2Tim＝Grease／Pad／Putty、path2Model＝tim_library 型號名）；沒有 key＝單邊，
      //                     pcb_k（PCB 沿板面方向的等效 K：{ RF, Digital, PWR }，每個分類＝疊構 { n 層數, out／in 外層／內層銅厚 oz, cu 殘銅率 % }（K 照板厚當場算，ViaCalc.pcbKOf）或一個數字（直接填的 W/m·K）；沒有 key＝沒設定）
      //                     ⚠ 這兩個本工具都**唯讀**，見「2R：兩條熱路徑」
      // AI-Thermal Tab3 寫: validation_data, vd_hidden_components
      // global_params 兩邊都會碰（key set 幾乎重疊但不完全相同，例如 Draft_Angle 只有 RRU 有）
    }
  },
  "feedback_items":  { ... },   // AI-Thermal Tab5
  "kcp_layouts":     { "<project_id>": { v, drawings: { TOP|BOTTOM: { name, size, hash, path, side, mode, pts, off } },
                                         picks: [{ cid, name, slot, p, src }], applied: { at, rows: { <cid>: { h, w, l } }, mech?: { holes, notches } },
                                         mech?: { slot, holes: [{ p, ru, rgu, on, src, layers }], notches: [{ p, ru, on, src, layer }] }, at, by } },
                                // 📐 機構圖定位的工作紀錄（只有本工具寫；AI-Thermal 整檔寫回時原樣保留，2026-12-02 讀它的 graphDb 確認過）。
                                // 圖面檔本身不在這裡：gzip 後存 SharePoint 的 ToolDatabase/KCP/<project_id>/，path 只記路徑。
                                // mech＝④ 找到的螺絲孔與缺口（圖面座標 p、圖面單位的半徑 ru；on＝有沒有採用），重開時還原勾選
  "tim_library":     { "<id>": { model, timType, k, thickness, gapThickness, gapUnlock,
                                 vendor, note, at, by, updatedAt, updatedBy,
                                 src?, srcId? } },   // src='tim-manager'＋srcId＝TIM 管理工具的材料 id（連結時才有）
                                // TIM 型號庫：全工具共用、不屬於任何專案。
                                // 維護介面只在 AI-Thermal Tab2；**本工具只讀不寫**。
                                // 型號／k／廠商可參照 TIM 管理工具（AI-Thermal CLAUDE.md「TIM 型號目錄」）
  "login_history":   { "<id>": { name, email, at, tool } },  // 登入稽核：兩個工具都寫（tool: 'AI-Thermal'／'5G-RRU'），管理面板查詢用
  "lock":            { lockedBy, lockedByEmail, lockedAt, expiresAt,
                       holds?: { 'AI-Thermal'?: iso, '5G-RRU'?: iso },   // 同一個人兩個工具各自持有到什麼時候；expiresAt＝最晚的那個（規則 8）
                       evictRequested?, evictBy?, evictAt? },   // 共用 SharePoint 編輯鎖（兩個工具同一把）；請離旗標見規則 7
  "version":         <number>   // 每次寫入遞增（兩個工具都要）：讀到比手上舊的不採用＝防版本回退；本機檔模式靠它偵測別人寫過檔
}
```

### TIM 型號庫（`tim_library`）與 `TIM_Model`

一顆 Pad 的 k 值只登錄一次，所有專案共用；放頂層 collection 是刻意的（規則 3），天然與
`projects` 的寫入隔離。每筆的兩個厚度**不是同一件事**：

| 欄位 | AI-Thermal UI 標題 | 意義 | 對應本工具 |
|---|---|---|---|
| `k` | k (W/m·K) | 導熱係數 | `K_Pad` / `K_Putty` / `K_Grease` |
| `gapThickness` | 填縫厚度(mm) | **壓縮後實際填在縫隙裡**的厚度 | `t_Pad` / `t_Putty` / `t_Grease`（元件的「IC 距離 HSK」沒填數字時才用） |
| `thickness` | 預設厚度(mm) | 材料**原始片厚**（Pad 買來 2.5mm） | 無（僅供規格書參考，計算不可用）|

佐證：本工具預設 `t_Pad = 1.7` 等於 AI-Thermal Tab2 的「IC 距離 HSK = 1.7」，而不是
「TIM 厚度 2.5」→ `calcRow` 要的就是壓縮後的縫隙厚度。

#### TIM 厚度＝每顆元件的「IC 距離 HSK」（使用者決定，2026-12）⚠️ 改 `resolveTim` 前先看這裡

同一款 Pad 用在不同元件，間隙常常不一樣（使用者的例子：ADMV48281 的 IC 距離 HSK 是 1 mm，原本用型號庫的 1.5 mm 算）→
**k 屬於材料（型號庫），厚度屬於元件**：`timGapOf(row)` 讀 `thermal_specs[元件].icToHSK`（AI-Thermal TH/ME 頁，**唯讀**；`ViaCalc.specFor`，認得 `_renamed_from`）。

- 大於 0 的數字（`1`、`1.2 mm`）→ 用它；沒填、`直觸` → 退回型號的 `gapThickness`／`t_<Type>`（不提醒，tooltip 寫原因）；
  看不懂的（`0.5~1`、`0`、`abc`）→ 同樣退回＋琥珀色 ⚠（不猜、不當 0）。TH/ME 頁的「TIM 厚度」（原始片厚）仍然不用。
- 每一種導熱方式都用它（穿板的元件＝PCB／銅塊底面到散熱器的間隙）。舊類型 Pad2／Solder 照舊用殘留的 `t_*`；
  2R 另一面的 TIM 沒有這個欄位 → 型號庫的填縫厚度。
- 結果多一個 `tSrc`／列上的 `TIM_tSrc`（`'ic'`＝IC 距離 HSK；`src`／`TIM_Src` 仍是 k 的來源）。畫面：元件表「← 型號 X（t＝IC 距離 HSK）」、
  tooltip 寫出沒有採用的填縫厚度；Excel「TIM 厚度(mm)／來源」；PDF 介面材料底下 `t 1 IC`；3D 的 TIM 厚、基板凹槽深（`timT`）跟著它。
- ⚠ AI-Thermal 選 TIM 類型時會自動帶入預設（Pad 1.7、Putty 0.5、Grease 直觸）→ 沒有改過的元件就是用預設值算。
- 切回分頁、存檔後 `thermal_specs` 變了 → 重算並提示（`timGapSig`）；複製專案、本工具匯出的 JSON 不含 `thermal_specs` → 退回型號庫的填縫厚度，提示寫出來。
- 契約測試：`tests/tim-gap.test.js`。

`calcThermalResistance` 取 TIM 的 k / t 一律走 `resolveTim(row, g)`（單一事實來源，計算與畫面共用）：

0. 厚度：元件的「IC 距離 HSK」有數字 → 一律用它（上一節）；以下各項的厚度只在它沒有數字時才用。
1. `row.TIM_Model` 有值且在 `tim_library` 查得到（比對 `timType` ＋型號名，不分大小寫）
   → 用該型號的 `k` 與 `gapThickness`；
2. 否則沿用 `global_params` 的 `K_<Type>` / `t_<Type>`（**fallback 不可省**，否則型號庫還沒
   建完的專案會整批算不出來）；型號查不到／型號缺 `k` 或 `gapThickness` 時也走這條，並在
   畫面上以琥珀色標明原因；
3. 舊類型（`Pad2` / `Solder`）→ `TIM_LEGACY_PARAM` 指到原本吃的 global key，維持既有計算值。

`resolveTim` 會把來源回傳到列上（`TIM_Src` / `TIM_SrcLabel` / `TIM_SrcDetail` / `TIM_Warn`），
元件表每列標「k=… · t=… ← 型號 X／專案預設值」，Tab1 的 `R_TIM` 標 ◆（來自型號）或 ⚠（來源有問題）。

⚠ **本工具絕不寫入 `tim_library`**（維護介面只在 AI-Thermal Tab2 的「🧪 TIM 型號庫」）。

**TIM 材料的建立來源是 TIM 管理工具**：AI-Thermal 的型號庫可以連結 TIM 管理工具的材料（`src: 'tim-manager'`、`srcId`），
型號、k、廠商跟著 TIM 管理工具（AI-Thermal 開型號庫時套用、儲存時寫進 `tim_library`）；填縫厚度仍在 AI-Thermal 填。
本工具**不直接讀** TIM 管理工具（`resolveTim` 只看 `tim_library`，k 以 AI-Thermal 存的為準，離線也算得出來），
只在唯讀檢視的型號旁標「TIM 管理工具」並在說明文字交代更新的時機。`src`/`srcId` 是 AI-Thermal 寫的 key，原樣保留即可。
載入時機：`loadLibraryFromLocal()`（DB 連線／取得鎖／換 DB 檔）、`cloudLoadOne()`（載入專案）
與 `timLibViewOpen()`（按下型號庫按鈕）各 `timLibLoad(true)` 重讀一次，讀完 `recalc()`。

#### 參數控制台的 TIM 區塊 ＝ 一顆唯讀的「🧪 TIM 型號庫」按鈕

`K_Putty`/`t_Putty`/`K_Pad`/`t_Pad`/`K_Grease`/`t_Grease` **六個輸入欄已從參數控制台移除**，
改成一顆按鈕開出唯讀檢視（`timLibViewOpen` → `renderTimLibView` → `#timLibModal`），列出型號／
類型／`k`／填縫厚度／預設厚度／廠商／備註，並給一個前往 AI-Thermal 的連結。k 值屬於「材料」
不屬於「專案」，在兩個工具各有一份可編輯的 k 會立刻對不起來 → **編輯入口只留 AI-Thermal 一個**。

規則：

- **視窗裡不可出現任何 input／select／新增／儲存／刪除鍵**，也不可呼叫 `setDoc`/`writeBatch`/
  `deleteDoc`。要改型號一律指路到 AI-Thermal。
- **六個 key 仍留在 `PROJECT_GLOBAL_KEYS`、仍由 `_buildProjectFields` 寫回 `global_params`**：
  它們是沒選型號時的 fallback（`resolveTim` 第 2 條）。少了它們 → `R_TIM` 以 0 計入 ＝ 低估熱阻。
- 相對地 `readGlobals` **不再**讀這六個 id（畫面上沒有欄位可讀）；值的來源是
  `DEFAULT_CONFIG.global_params` 的出廠預設 ＋ 載入專案時的 `global_params`。
- 換專案時 `clearGlobalsWithoutInputs()`（原 `clearLegacyTimGlobals`）處理所有「沒有輸入框」的
  global key：**有出廠預設的退回預設值，沒有出廠預設的（`K_Pad2` 之類）才 `delete`**。
  對這六個 key 不可以 `delete` —— 專案若沒存過該 key，fallback 會落空而靜默把 `R_TIM` 算成 0。
- 開視窗會 `timLibLoad(true)` ＋ `recalc()`：AI-Thermal 剛改過的 k 要立刻反映到元件表。
- **視窗高度跟著畫面走**（使用者回報：17 吋筆電 125% 縮放時表格跑到白框外、按鈕看不到；24 吋正常）：原本整個視窗卡在
  `.cloud-modal` 的 70vh、表格另外固定 46vh。現在 `.tim-lib-modal` 是彈性欄（`max-height: calc(100vh - 32px)`，寬 `min(960px, 100vw - 32px)`）：
  標題、說明、按鈕（`.tlv-actions`）固定，表格區（`.tlv-wrap`，下限 120px）吃剩下的高度、在裡面捲動（表頭 sticky）。
  不要再把表格高度寫死成 vh。契約測試：`tests/tim-lib-viewer.test.js` [F]（1920×960／1536×730／1280×560）。

### `Pad2` 已停用（改用「`Pad` ＋型號」）

`TIM_TYPES` 只剩 `Grease / Pad / Putty / None`；不同 k 值的 Pad 用型號表達。

- **讀取相容**：`TIM_Type: 'Pad2'` 的舊元件仍以該專案 `global_params` 殘留的 `K_Pad2`/`t_Pad2`
  計算（`TIM_LEGACY_PARAM`），**不可讓它靜默變成 `R_TIM = 0`**（低估熱阻＝樂觀，比 NaN 危險）。
  該列的下拉會臨時補回「Pad2（已停用）」選項——不靜默改掉使用者填的內容。
- **遷移**：Tab0 會跳橫幅列出受影響元件與殘留的 k/t，選一個 Pad 型號按「套用遷移」即
  改成 `TIM_Type:'Pad'` ＋ `TIM_Model`（只改記憶體，要按「儲存專案」才寫回 DB）。
  型號本身要先在 AI-Thermal 的型號庫建好（本工具唯讀）。
- `K_Pad2` / `t_Pad2` 已從參數控制台與 `PROJECT_GLOBAL_KEYS` 移除：不再由本工具寫入，
  但既有專案裡的值因 `_buildProjectFields` 的 merge 而**保留**。換專案時
  `clearGlobalsWithoutInputs()` 會清掉 `G` 裡沒有輸入框、也沒有出廠預設的舊參數，
  免得拿 A 案的殘留值算 B 案（有出廠預設的則退回預設，見上一節）。

### `Board_Type`（導熱方式）與 AI-Thermal 的「主散熱路徑」同一組詞彙

`BOARD_TYPES = ['Thermal Via','Copper Coin','IC top','Metal Face','None']`，與 AI-Thermal Tab2「主散熱路徑」
的選項同名；它存檔時把 `spec.heatDirection` 直接寫成本欄的值，並同時決定 `Pad_L`/`Pad_W`
取 E-PAD 大小（Thermal Via）還是元件大小（Copper Coin／IC top／Metal Face）。
不穿板的三種（`IC top`／`Metal Face`／`None`）走同一個判斷 `noBoardPath(bt)`（`NO_BOARD_TYPES`）：計算、板厚、分析表的「—」都讀它。

| `Board_Type` | `R_int` | `R_TIM` 的接觸面積 |
|---|---|---|
| `Copper Coin` | 銅塊 + die-attach solder | 銅塊面積 `Coin_L×Coin_W` |
| `Thermal Via` | 導熱孔：有 AI-Thermal 的 via 設計 → **`Thick ÷ (K_eff × A_pad)`**；沒有 → 通用值（`K_Via`、擴散面積、`÷ Via_Eff`），見「Thermal Via 逐顆 K_eff」| `(Pad_L+Thick)×(Pad_W+Thick)` 擴散面積 |
| `IC top` | **0**（不穿板）| **`Pad_L×Pad_W`**（元件上表面積，不加板厚）|
| `Metal Face` | **0**（不穿板）| **`Pad_L×Pad_W`**（金屬散熱面：腔體濾波器本體、模組底板、法蘭；算法同 `IC top`）|
| `None` | 0 | `Pad_L×Pad_W`（板厚連動之後與 `IC top` 一致，見下方「Thick(mm)」）|

> `Metal Face` 是 AI-Thermal「主散熱路徑」2026-10 新增的選項（使用者要求：熱網路工具有「金屬散熱面（底板・法蘭・模組面）」，
> 原本 AI-Thermal 沒有對應選項，腔體濾波器只能選 `None` → 熱網路工具鎖不上散熱路徑）。**三個 repo 一起改**；
> θJC 不分上下（AI-Thermal 取標「主要」的那一筆），所以 `Board_Type` 與 `_rjc_from` 對不上的 ⚠ 不檢查 `Metal Face`。
> 3D 視圖的接觸面標「金屬散熱面 L×W」（`contactOf`），放在 HSK 側（同 `IC top`）。

⚠ `IC top` 是後來補的：在它之前 AI-Thermal 的 `IC top` 被壓成 `None`，於是熱從封裝上表面出去
的元件也吃到「加了板厚的擴散面積」，**高估接觸面積＝低估 `R_TIM`**（樂觀）。兩邊同名之後，
`calcThermalResistance` 對 `IC top` 令 `bl=bw=0`，`ta` 退回 `pa`。

值不在 `BOARD_TYPES` 裡時（對方工具寫進未知值），下拉會臨時補上該選項並標「（未知值）」，
不可讓瀏覽器把它靜默顯示成清單第一項、使用者一碰就改掉資料。

### `Thick(mm)`（板厚）統一帶入，不再逐顆填

導熱方式決定該元件的板厚吃哪一個值（`THICK_SOURCE` / `thickWant` / `applyThickFromGlobals`，
每次 `recalc()` 都會套用）：

| `Board_Type` | 板厚來源 | 元件清單顯示 |
|---|---|---|
| `Copper Coin` | `Coin_T_Setting`（銅塊厚度）| 白底黑字純參照文字 |
| `Thermal Via` | **AI-Thermal 該分類的 PCB 板厚**（`pcb_thickness[RF/Digital/PWR]`）；**沒設定 → 擋計算**（沒有退路）| 白底黑字純參照文字；沒設定 → 紅框「未設定」|
| `IC top` / `Metal Face` / `None` | 不穿板 → 不適用，`Thick(mm)` 歸 **0** | 反灰「—」|

- **PCB 板厚一律用 AI-Thermal 的，FR1、FR2 都沒有退路**（使用者 2026-12：「以後會強制一定要在 AI-Thermal 填好板厚度再來計算」，先 FR2、後來 FR1 也強制）：
  參數控制台的 `t_PCB`（PCB 板厚度）**整格拿掉**（`readGlobals`／`saveProject`／`PROJECT_GLOBAL_KEYS`／`DEFAULT_CONFIG` 都沒有；舊專案存過的值留在資料庫、不讀不寫）。
  `thickWant`：Thermal Via 的 `THICK_SOURCE` key＝`'pcb'`，那個分類沒設定 → `{ v: NaN, from: 'none' }`（元件的 `Thick(mm)` 不動，計算被擋下不會用到舊值）。
  `listBadGlobals`（FR1，`pcbNeedFr1`）：有發熱、沒排除的 Thermal Via 元件、它的分類沒設定 → 擋計算，key `pcb_thickness`（「PCB 板厚（AI-Thermal）」，寫出缺哪個分類；
  沒有欄位可跳 → 提示裡是粗體字）；元件表那一格紅框「未設定」（`thickCellHtml`）、tooltip 指路到 AI-Thermal EE/RF/PWR 頁。FR2 見「FR1／FR2 分路」的 PCB 板厚。
  - **內建範例自帶板厚**（`DEFAULT_CONFIG.pcb_thickness`＝{ RF 2, Digital 2, PWR 2 }，`init` 套用；模擬一個已設定的專案，結果跟原本 t_PCB 2.0 一樣）。
  - **「💾 匯出專案」的 JSON 帶 `pcb_thickness`**（唯讀快照）→ 匯入後算得出來；資料庫照舊不寫它。複製專案 → 複本沒有 → 擋計算，alert 寫要先到 AI-Thermal 替複本設定板厚。
  - FR1 3D 的 PCB 板厚（只畫圖）＝AI-Thermal 的 RF → Digital → PWR 板厚，都沒設定 → 2 mm（`pcbT3d`，`build3dData` 的 `g.t_PCB`）。
  - AI-Thermal 的 Thermal Via 頁（`ViaCalc.resolve`，兩個 repo 共用）照舊會退回 `global_params.t_PCB`（舊專案殘留的值；本工具不再寫）—— 那是 AI-Thermal 自己頁面的試算，不影響本工具的計算。
- **PCB 板厚以 AI-Thermal 為主（使用者決定，2026-10）**：AI-Thermal EE/RF/PWR 頁三個分類標題列的板厚下拉寫
  `projects[id].pcb_thickness`（mm），本工具**唯讀**（`projPcbThickness`，換值一律走 `setProjPcbThickness`）。
  取值走 `ViaCalc.pcbOf(pcb_thickness, 分類)`（與 AI-Thermal 的 Thermal Via 頁同一個函式、同一個順序）。
  - 元件表板厚格的 tooltip 寫出來源並指路回 AI-Thermal。要改板厚到 AI-Thermal 改（本工具不給第二個編輯入口）。
  - 生命週期與 `thermal_specs` 同一套：載入／匯入 → 該 document 的（換專案不沿用）；**切回分頁**（`checkProjectFreshness`）
    變了 → `refreshPcbThickness` 換成最新的並重算（推導值，原本沒有未存修改就維持乾淨；有未存修改也照換、修改保留）；
    **存檔**時 `thickApplyToFields(fields, 寫入當下資料庫的 pcb_thickness)` 重新帶入、存完畫面也換成那一份（`curPcb`）；
    **複製專案** → 複本沒有 AI-Thermal 的資料 → 擋計算，alert 提醒。
  - 契約測試：`tests/pcb-thickness.test.js`。

- 元件上仍保留 `Thick(mm)` 這個 key（Excel／PDF／共用 DB 都讀得到真實數字），只是它由全域值
  推導而來、不再是逐顆輸入的欄位。**AI-Thermal 仍然一律不寫這個 key。**
- ⚠ `None` 現在與 `IC top` 一致：板厚不參與計算（`bl=bw=0`）。在此之前 `None` 會把 `R_TIM`
  的接觸面積算成 `(Pad_L+Thick)×(Pad_W+Thick)`，欄位既然反灰就不能再偷偷影響數字。
  實際資料檢查：備份裡 `None` 元件的板厚全部是 0，所以此改動對既有專案是 no-op。
- **舊專案遷移**（`migrateThickGlobals(loadedGlobals)`）：專案的 `global_params` 沒存過
  `Coin_T_Setting`（銅塊厚度）時，由 Copper Coin 元件「**最常見的非零板厚**」回推（平手取小；Thermal Via 不回推 —— 一律用 AI-Thermal 的板厚），
  再統一套到所有同類元件（推不出來 → 出廠預設，不是 0）；Tab0 跳藍色橫幅寫出回推依據並**逐顆列出被改動的元件**，
  提醒要按「儲存專案」才寫回 DB。⚠ 判斷「專案有沒有存過」一定要看傳進來的 `global_params`，
  不能看 `G` —— `G` 還留著上一個專案的值（`readGlobals` 只從畫面欄位刷新）。

### 環境溫度與 AI-Thermal 的高溫條件（`param_temp`，唯讀）

單顆功耗是 AI-Thermal 的 Pd@`param_temp`°C（自訂＝`param_temp_custom`）。本工具的環境溫度（`T_amb`，出廠預設 45）是另一個欄位、存在 `global_params`，
兩邊不同時功耗跟環溫就不是同一個工況 → 環境溫度底下琥珀色一行「⚠ AI-Thermal 是 55 °C [套用]」（`projAitTamb`／`renderAitTamb`／`aitTambApply`）。
只提醒、不擋計算、不自動改（刻意加日照溫升之類可以不理會）；一樣、或專案沒有這個 key → 不出現。載入／匯入／切回分頁／存檔／複製時更新；**本工具不寫 `param_temp`**。

### `K (銅塊)`：原本寫死的 380 已拉成參數

`calcThermalResistance` 的 Copper Coin 分支原本是 `kb=380`（寫死）。現在取
`global_params.K_Coin`，**沒有有效值時 fallback 380**（純銅）。Thermal Via 有 AI-Thermal 的 via 設計時用逐顆
`K_eff`（下一節），沒有才用通用值 `K_Via`（Via 等效 K，預設 30）＋ `Via_Eff`（0.9）—— 通用值那條路徑**沒有 FR4 基材 K**，
穿板路徑就由「Via 等效 K」一個值代表。

### Thermal Via 逐顆 K_eff（`viaCalc.js` ⚠️ 兩個 repo 共用同一份）

導熱方式＝Thermal Via 的元件，AI-Thermal「Thermal Via 計算」頁有完整的 via 設計時，基板熱阻改用那顆的等效 K；
抓不到才用參數控制台的通用值。**單一事實來源 `ViaCalc.keffForComp(comp, thermal_specs, global_params)`**
（`viaCalc.js`，與 AI-Thermal 逐字相同）：兩邊各自從資料庫的原始輸入當場算、**不存結果**
（不另存元件欄位：快選複製會把過期的值帶到別的專案，AI-Thermal 的存檔推導也只在兩頁同專案時才跑）。

- **`viaCalc.js` 與 `tests/via-calc.unit.test.js` 在兩個 repo 內容逐字相同**（同 `compMerge.js`），改一邊就同步另一邊（`diff` 無輸出）。
  熱網路工具（RRU-Thermal-Network-Visualizer）匯入 AI-Thermal 專案時也放了一份逐字相同的 `viaCalc.js`（把 via 設計換成自訂導熱孔 K）。
- 讀什麼（全部**唯讀**，本工具永遠不寫 `thermal_specs`）：`thermal_specs[specKey(元件名)].via`（找不到、且元件有 `_renamed_from`
  → 用舊名稱找）、`epadSize`（空白 → 元件的 `Pad_L`/`Pad_W`，限 `Board_Type` Thermal Via 或 `_pad_from = epadSize`）、
  元件的 `TV_Qty`／`TV_ID_mil`（`'N/A'`／空白／0＝沒填）。AI-Thermal 頁面 ✂ 改的**試算值**（`via.qty`／`via.diaMil`）**照用**
  （使用者決定：與 AI-Thermal 畫面上的 K_eff 一致），tooltip 寫出 EE 清單的值。
- **R_int（使用者決定，2026-10）**：ok → `R_int ＝ 板厚 ÷ (K_eff × A_pad)`（`ViaCalc.rint`）＝ AI-Thermal 頁面上的 R_th：
  via 只在焊盤底下（焊盤外是 FR4）→ **不加擴散面積**；K_eff 已經算進銅壁、塞孔與 FR4 的比例 → **不除 `Via_Eff`**。
  板厚用本工具的 `Thick(mm)`（＝AI-Thermal 該分類的 PCB 板厚，沒設定就擋計算，見「Thick(mm)」一節），
  不用 AI-Thermal 頁面的 `via.pcbT`（該頁指定的試算板厚）。`A_pad` 用 via 計算的焊盤（圓形也行）。
  `ViaCalc.keffForComp` 的第 4 個參數 `pcbT`（AI-Thermal 頁面用）本工具不傳：K_eff 與板厚無關，R_int 另由 `Thick(mm)` 算。
- **退回通用值**（`reason`，`ViaCalc.reasonText` 兩邊同一套文字）：`nodata`（還沒有 via 設計）、`skip`（暫不納入熱流評估）、
  `missing`（缺 K_eff 需要的：焊盤、數量、內徑、鍍銅、塞孔材料 —— **與板厚、中心間距無關**）、`over`（via 佔用面積超過焊盤，K_eff 不成立）。
- **配置有問題照用**（使用者決定）：孔壁超出焊盤／互相重疊／沒填中心間距（沒辦法檢查）→ K_eff 照用、標琥珀色 ⚠（`Via_Warn`）。
- 計算：`viaKInfo(row, g)` → `calcThermalResistance` 回傳 `Via_Src`（`keff`／`generic`）、`Via_K`、`Via_APad`、`Via_Detail`（tooltip）、
  `Via_Warn`、`Via_Why`。`viaKOf` 以元件相關欄位當 key 快取（`viaKCache`；敏感度分析一次算幾十次 computeAll），
  **換 `projThermalSpecs` 一律走 `setProjThermalSpecs`**（會清快取）。
- 畫面（三方同步）：元件表導熱方式底下 `viaKNoteHtml`（K_eff → 藍邊「AI-Thermal 推導值」樣式；通用值 → 灰字＋原因；⚠ → 琥珀色），
  不給改（編輯入口只在 AI-Thermal）；分析表 R_int ◆／⚠＋tooltip、展開列寫算式（`viaRintFormula`）；PDF 元件清單導熱方式底下附 K＋說明、
  分析表 R_int 標 `(K_eff)`／`(!)`；元件 Excel 多一欄「Via K（Thermal Via）」；參數控制台 K_Via 標「通用值」。
- `thermal_specs` 要跟資料庫一致（`projThermalSpecs`）：載入／匯入 → 該 document 的；**切回分頁**（`checkProjectFreshness`）thermal_specs
  變了 → 直接換成最新的並重算（`refreshThermalSpecs`；只改 via 設計時元件清單沒變，原本的比對看不出來；本工具唯讀，有未存修改也照換）；
  **存檔**後換成寫入當下資料庫裡的那一份（`curSpecs`）；**複製專案** → 複本沒有 AI-Thermal 的資料 → 通用值，alert 提醒。
  「💾 匯出專案」的 JSON 不含 thermal_specs（只有本工具的欄位）→ 匯入後 Thermal Via 用通用值。
- 契約測試：`tests/via-k.test.js`（含改動前公式逐列回歸、非 Thermal Via 元件完全不變、存檔不寫 thermal_specs）、
  `tests/via-calc.unit.test.js`（共用）。備份真實資料（兩份備份、8 個專案）**沒有任何 via 設計 → 結果完全不變**。

> 5G-RRU 專屬的新 global_params keys：`Coin_T_Setting`、`K_Coin`、`h_PCB`（PCB 表面 h，2R 用）（`t_PCB` 已拿掉，見「Thick(mm)」一節）
> （三份清單都要同步：`readGlobals` / `saveProject` / `PROJECT_GLOBAL_KEYS`）。

### 2R：兩條熱路徑（`twoR.js`、`apply2R`）⚠️ 改溫度鏈前先看這裡

使用者定義（2026-12）：FR2 RF 板一面是天線，元件的熱主要從頂面走散熱器，但底下打了 via → 一部分熱到 PCB、散到空氣（模擬的 2R model）；
另一面也可能再接 TIM＋散熱器。**逐顆在 AI-Thermal TH/ME 頁選**（`thermal_specs[].path2`），本工具只讀；沒選 → 計算逐位元不變。

- **判斷 `r2Info(r, p)`**（`ViaCalc.path2Of`＋本工具要的資料）。資料不夠（θJC、via、E-PAD、板厚、等效 K、TIM）→ **照單一路徑算**＋琥珀色原因，不擋計算（Tj 偏高、偏保守）。
- **公式**：路徑 A＝Rjc＋R_int＋R_TIM；路徑 B＝另一面的 θJC＋穿板（那顆的 K_eff，沒有就用通用值）＋（PCB 攤開 或 另一面的 R_TIM）。
  - `'air'`：PCB＝兩面散熱的薄板，m = √(2h ÷ (k·t))，K0／K1 格林函數＋板邊鏡像，**同一片板子上所有 2R 元件一起解**（互相加熱；`TwoR.solveAir`）。
    板子旁的空氣溫度＝那一面局部的散熱器基板溫度（腔體裡的空氣；保守）。每列取最熱的那一顆。**散熱器的熱負載不減**（往 PCB 的熱最後還是在機殼裡）。
    k＝`ViaCalc.pcbKOf(pcb_k, pcb_thickness, 分類)`（依層數、銅厚、殘銅率、板厚當場算）、t＝`pcb_thickness`、h＝參數控制台 `h_PCB`（每面，預設 8 W/m²K，⚠ 是假設值、還沒跟模擬或實測校正；有 `'air'` 元件才出現 `.r2-only`／`body.r2-on`）。
  - `'tim'`：只有 FR2 雙面散熱才成立（FR1、單面 → 單一路徑＋原因）。分流取決於兩顆散熱器的溫度 → `TwoR.balance` 解兩面的平衡溫度，熱在兩面之間搬（`via2`、`Q2`）。
- 列上：`P_main`＝走主路徑的瓦數（`rowTemps` 用它，不是單顆功耗）、`r.r2`＝{ on, to, q, warn, … }。`apply2R` 在 `computeAll`／`computeAllFr2`／`saFixedEval` 都要呼叫。
- 畫面：名稱旁「2R 97/3%」標籤（琥珀＝資料不夠）、溫升組成展開列寫兩條路徑各多少瓦與算式、FR2 結果 ①②、元件表導熱方式底下、PDF 註記。
- 3D 熱分佈：元件底下的 PCB 溫度、另一面的溫度用 2R 的結果；⚠ `'tim'` 的第二個凸台／TIM 3D **還沒畫**。3D 移動元件時，有 2R 元件就重算（位置影響互相加熱）。
- ⚠ 匯出的專案 JSON 不含 `thermal_specs` → 匯入後沒有 2R（同 Thermal Via 的 K_eff）。
- 契約測試：`tests/two-r.unit.test.js`（K0／K1 對標準值、跟有限差分比、能量守恆、平衡、`path2Of`）、`tests/two-r.test.js`（沒選不變、`'air'`、資料不夠、`'tim'`、FR1、畫面）、`tests/two-r-3d.test.js`（WebGL：另一面溫度、TIM 溫差、板子溫度，FR1／FR2）。

### 鰭片係數與設計結果（`FIN_PROCESS_DEFAULTS`、`rru_result`）

- **出廠預設**（`FIN_PROCESS_DEFAULTS`，單一事實來源）：Embedded η_process 1.06／K_FIN 200 W/m·K；
  **Die-casting η_process 0.99／K_FIN 150**（原本 160，使用者決定 2026-10：壓鑄鋁合金鰭片）。勾「自訂」並填值才改用自訂值，
  留白的那一項照樣用預設（`finEffective`）。Die-casting 專案的鰭片效率因此略降、鰭片高與體積略增。
- **參數控制台要看得到預設值**（使用者要求）：每個製程框的第一行 `#fin-eff-emb`／`#fin-eff-dc`（`renderFinEffective`，每次 recalc）
  寫「目前採用 η_process … · K_FIN … W/m·K」，各自標「預設／自訂」。自訂的 placeholder 也讀 `FIN_PROCESS_DEFAULTS`。
- **製程下拉的顯示文字**改成 `Embedded Fin`／`Die-casting Fin`：原本的「(0.95)」「(0.90)」不是實際採用的係數。
  ⚠ **value 不改**（`'Embedded Fin (0.95)'`／`'Die-casting Fin (0.90)'` 存在 `global_params.fin_tech_selector_v2`，
  熱網路工具與本工具都用 `includes('Die-casting')` 判斷）。畫面、3D（`build3dData` 的 `tech`）、PDF 參數表一律用
  `finTechName(g)`＋`finCoefTxt(g)`，不直接印 value。
- **`projects[id].rru_result`**（只有本工具寫，`_buildProjectFields` 每次存檔都重算一次 `rruDesignResult(G, components)`）：
  `{ at, version, ok, why?, fin_tech, L_hsk, W_hsk, H_rru, t_base, fin_height, fin_count, fin_t, gap, h, h_conv, h_rad, eta_fin,
  eta_process, k_fin, coef_custom, heat_W, margin, T_amb, volume_L, draft_deg?, T_root?, G_root? }`（mm、W/m²K、W）。
  - 算不出來也寫：`ok:false`＋`why`（`RRU_RESULT_WHY`：必填未填／沒有發熱元件／允許溫升 ≤ 0／DRC 不通過）；
    必填未填、沒有發熱元件時不帶任何鰭片欄位 → 熱網路工具不會拿到上一次的舊結果。
  - 用途：熱網路工具 06 的鰭片陣列連動（鰭片高、片數、air gap、厚度、拔模角、K_FIN），h／η_fin 當對照（不參與它的計算）。
    `heat_W` 是實際熱負載（不含安全係數），熱網路工具拿它比對自己的元件總功耗，看得出存檔之後 AI-Thermal 改過功耗。
  - AI-Thermal 不讀不寫（`updateDoc` 原樣保留）；本工具也不讀它（每次存檔重算）。
- 契約測試：`tests/fin-coef.test.js`。

### 鰭片禁長區域（`fin_ko`、`Fr2Calc.koFinLen`）⚠️ 改鰭片面積、重量或 3D 鰭片前先看這裡

使用者實測（2026-12，Cygnus-V2）：工具的熱計算是準的（調好安全係數後 BF IC、前蓋 LX／LA 都跟實測一致），但**實機的鰭片長不滿整個 L × W**——
I/O 處、上方手把、對鎖／掛耳結構會吃掉一段鰭片 → 面積差不多，實機鰭片卻高很多（下蓋實機 90 mm、工具 34 mm）。使用者選的做法：**禁長區域清單＋其他損失 %**，FR1、FR2 都要。

- **幾何（純函式，`fr2Calc.js`，FR1／FR2 共用；`tests/fr2-calc.unit.test.js` [Q]）**：座標＝**從鰭片那一面看、I/O 端朝下**（x 距底、z 距左，mm）。
  一個區域 `{ at, d, s, o, x, z, l, w }`（`koNorm`）：`bottom`（底部，I/O）／`top`（頂部，手把）＝深 d、寬 s（沒填＝全寬）、往右偏移 o；`left`／`right`＝深 d、長 s（沒填＝全長）、往上偏移 o；
  `corners`＝四個角各一塊 長 d × 寬 s；`xy`＝中心 (x, z)、長 l × 寬 w。`koRects`（夾在外殼裡）→ `koKeep`（一片鰭片剩下的分段）→ **`koFinLen`**（每片剩多長、加總 × (1 − 其他損失 %)；
  `{ sum, full, cover, raw, per, rects, pct }`）。鰭片中心落在區域的寬度範圍裡 → 那一段沒有鰭片；重疊的區域不重複扣；**底面 L×W 照樣算散熱面積**。其他損失夾在 0～90%。
- **計算**：FR1 `computeAll` 的鰭片高分母 `2 × 片數 × L` → **`2 × 有效鰭片總長`**（`finKoOf`，鰭片中心照 `finCenters`；Die-casting 用根部厚／根部 air gap），重量的鰭片體積＝厚 × 高 × 有效總長；
  FR2 `fr2SolveSink`：後殼同上（`koFor`）、前蓋的斜切取樣**逐點跳過**區域（`Fr2Calc.frontCaps` 的 `skip`）、兩面各自的其他損失再打折。**沒有區域、沒有其他損失 → 走原本的算式**（結果逐位元相同）。
  有效鰭片全被擋掉而需要鰭片 → DRC「鰭片全部落在禁長區域裡」。h、η 照舊（只看 air gap 與鰭片高）。
- **參數**（`global_params`，存檔／載入／未存修改同其他參數）：FR1 `fin_ko`（陣列）＋`fin_ko_pct`；FR2 每一面 `fr2_rear_ko`／`fr2_rear_ko_pct`、`fr2_front_ko`／`fr2_front_ko_pct`
  （`FR2_SINK_FIN` 的 `ko`／`koPct`，`fr2SinkP` 換成 `fin_ko`／`fin_ko_pct` 給 `fr2SolveSink`；單面散熱時前蓋那一組 `fr2KeyIdle`）。陣列沒有輸入框（`KO_ARRAY_KEYS`，不在 `FR2_NUM_KEYS`）：
  ⚠ **一律換新陣列，不可就地改**（`koSet`；陣列可能跟出廠預設或資料庫快取共用參照），載入時 `loadGlobalsForProject` 用 `Fr2Calc.koList` 整理成新陣列。
  其他損失 % 是一般數字欄（空白＝0），超出 0～90 擋計算（`koPctBad`）；不列入「出廠預設」提示（0＝沒有損失，不是猜的值）。
- **參數控制台**（`.ko-box`，FR1 在鰭片幾何底下、FR2 在後殼／前蓋鰭片底下；`koRender`／`koRefreshAll`）：標題＋摘要（「長滿 100%」／琥珀「鰭片長 80%」）、說明一行、
  **俯視小圖**（從鰭片那一面看、I/O 端在下：外殼、每片鰭片剩下的段落、區域；前蓋另畫塑膠窗；SVG 不放文字）、每一塊一組欄位（位置下拉＋✕、依位置換欄位）、「＋ 新增禁長區域」（依序補底部、頂部、四角）。
  改數字不重畫清單（游標不跳）、不合理放回原值；換位置／新增／刪除才重畫；每次重算只更新摘要與小圖。選項文字要短（側欄 227px：「四角（對鎖）」）。
- **畫面**：視覺化報告第 ④ 步備註寫「有效鰭片長 80%（禁長區域 3 處、其他損失 10%）」、算式換成「2 × 有效鰭片總長 × 鰭片高」（`koOn`／`koTxt`；FR2 結果卡同一句）。
  `rru_result.fin_cover`（FR1 頂層、FR2 在 `rear`／`front`）＝有效鰭片長 ÷ (片數 × L)，熱網路工具才知道鰭片長不滿。
- **3D**：FR1 `buildFins` 的 `segsOf` 先扣區域（`koKeep`）再扣截斷；FR2 後殼逐片分段（**後殼從背面看 → 區域的 z 左右相反**，`W − z`）、前蓋逐點跳過（座標同模型）。
- **面積拆解**（使用者要求 2026-12：「禁區設好後跟沒設禁區前的原面積差異，不包含次要增加的面積」；`koSplit(R, g, comps)`，以 R 為 key 記住）：
  參考設計＝同一組參數拿掉禁長區域與其他損失再算一次（`computeAll`）→ A0、FH0；**① 吃掉的鰭片面積（主要）**＝在參考設計的鰭片（片數、FH0）上，沒有禁區的側面積 − 套上禁區的側面積（×2）；
  只補回這一塊（h、η 照參考設計）→ 鰭片 FH1（所需面積還是 A0）；**② 次要**＝實際所需面積 − A0（鰭片變高 → h 約 FH 的 −0.2 次方、η 下降），實際鰭片 FH2。
  側面積函式 `koSideFns`（FR1／FR2 後殼＝有效鰭片總長 × FH；FR2 前蓋＝斜切取樣 `frontCaps` 扣掉禁區 → 不是 FH 的一次式，FH1 用 `Fr2Calc.invert`）。
  畫面：視覺化報告第 ⑤ 步下面一張表（`koSplitHtml`／`koSplitRows`：沒有禁長區域 → ① → ② → 實際）、FR2 結果卡每一面各一張、參數控制台卡片一行「吃掉 x m²（鰭片面積 y%）· 鰭片 FH0 → FH1（補回）→ FH2」；PDF 第 1 節同一張表。
- **區域清單整排收合**（使用者要求 2026-12：區域一多卡片太長）：「▾ 收合清單／▸ 展開編輯 · N 個區域」鈕（`.ko-fold`）；收合時每塊一行摘要（`koZoneShort`，點一行展開並跳到那一塊）、
  小圖與摘要照留；新增時自動展開。只換畫面、不改資料不重算；每一面各自記在 localStorage（`rru.koFold.v1`，畫面偏好、不存進專案）。
- 契約測試：`tests/fin-keepout.test.js`（[A]–[G]：沒有區域＝原本、新增／編輯／刪除、其他損失、擋計算、第 ④ 步、存檔還原、FR2 兩面、單面散熱、3D 挖掉；[H] 面積拆解（含 PDF、FR2 兩面）；[I] 收合）。

### 壓鑄鰭片填「根部」（`FIN_ROOT`、`fin_root_t`／`fin_root_gap`）⚠️ 改鰭片厚度、air gap 或片數前先看這裡

使用者定義（2026-12）：機構一開始的圖沒有拔模角，講的厚度就是**根部**厚度 → Die-casting 改填**根部厚度＋根部 air gap＋拔模角**（Embedded 照舊填厚度＋air gap）。FR1、FR2 兩面都是。

- **Fin pitch ＝ 根部厚度＋根部 air gap**（中心距，根部到鰭尖都一樣）；片數 ＝ ⌊(外殼寬＋根部間隙) ÷ pitch⌋ → 不受拔模角、鰭片高影響。
  厚度與間隙要取同一個高度的才能相加（根部厚＋鰭尖間隙、或反過來，pitch 就會錯）。
- 鰭尖厚度 ＝ 根部厚度 − 2 × 鰭片高 × tan(拔模角)、鰭尖 air gap ＝ pitch − 鰭尖厚度（`finTipAt`）：在 `computeAllFr1`／`fr2SolveSink`／`fr1SinkAt` 裡跟鰭片高一起疊代。
  h、流阻比照舊用**鰭尖** air gap（同一個形狀的結果跟改之前一樣）。鰭尖 < 1.0 mm → DRC「鰭尖太薄」寫出根部、拔模角、鰭片高。
- **新 key**：`fin_root_t`／`fin_root_gap`（FR1）、`fr2_rear_root_t`／`fr2_rear_root_gap`、`fr2_front_root_t`／`fr2_front_root_gap`；沒有出廠預設，只用過 Embedded 的專案不寫。
  原本的 `Fin_t`／`Gap`（`fr2_*_fin_t`／`gap`）在壓鑄時是**推導的鰭尖值**（`finTipSync` 每次重算後寫回 G、跟著存檔；3D、`rru_result.fin_t／gap`、熱網路工具照舊讀鰭尖）：
  不算未存修改、合併時不比（`finTipKeys`）。計算結果帶 `R.Fin_t／Gap`（FR2 每面 `sk.fin_t／gap`）：掃描、試算時要讀結果的，不要讀 `g.Fin_t`。
- **舊專案**（只有鰭尖值）與第一次切到壓鑄：先照鰭尖值算一次，用算出來的鰭片高換成根部值（`finRootFill`，四捨五入到 0.01、pitch 不變 → 結果差 < 0.1%），不算未存修改；
  側欄寫「由原本的鰭尖值 5／15 換算」。還算不出鰭片高時照鰭尖值算、等算得出來再換（`finRootNeed`）。使用者清空的欄位 → 擋計算，不會拿鰭尖值默默算。
- DRC 的根部間隙下限＝max(C1 模具鋼強度 max(3, 0.08 × 鰭片高), C2 4 mm) → 擋計算；**C3（≥ 2 × 鰭尖厚，模具充填）只提醒**（`drc_warn`，使用者決定 2026-12：厚鰭片會誤擋）。
- 鰭尖那兩格在壓鑄時藏起來、保留 Embedded 的值（切回 Embedded 還在）。air gap 掃描、找最低流阻比、機殼加寬、「套用」在壓鑄時都是**根部** air gap（`finGapKey`／`finGapWord`）。
- 契約測試：`tests/fin-root.test.js`。

#### 圖面對照、廠商確認範圍、安全係數上限、找尺寸（使用者定義 2026-12-29；`dc*` 函式）⚠️ 改壓鑄 DRC 前先看這裡

起因：廠商圖根部 5.6／鰭尖 2.5／高 60，角度卻標 87.5°（廠商確認實際是每邊 1.5°）→ 照角度填會被 DRC 擋；安全係數調大，鰭片變高、鰭尖變薄，也會被擋。
**DRC 過了不代表廠商壓得出來** → 分三級，不可只看 DRC 就把尺寸列為建議：廠商範圍內／超出廠商範圍而 DRC 會過（琥珀色、先問廠商、不擋）／DRC 不過（擋計算）。

- **廠商確認範圍** `dc_v_fh`（≤）／`dc_v_tip`（≥）／`dc_v_gap`（根部間隙 ≥）／`dc_v_draft`（每邊拔模角 ≥），預設 60／2.5／8／1.5（那張廠商圖），一個專案一組、兩面共用，在「1. 環境與係數」的壓鑄框裡；
  清空＝0＝不檢查（欄位顯示空白，`DC_BLANK0`）。判斷只走 `dcOver(p, q)`（容差 `DC_TOL` 0.05：圖面標到小數一位，2.46 就是圖上的 2.5）；`drcDieCasting(…, p)` 把它加進 `drc_warn`。
- **圖面對照** `fin_dwg_tip／fh`、`fr2_{rear,front}_dwg_tip／fh`（選填、不影響計算）：由根部厚反算每邊拔模角，差超過 0.1° 才提醒、按「套用」才改。拔模角 ≥ 45 → 說明填成側面夾角了（88.5° → 1.5°）。
- **`dcFHMax`**＝這組尺寸鰭片最高幾 mm（DRC、廠商各一個）；門檻 `DC_LIM` 跟 `drcDieCasting` 擋計算的同一組，**改一邊要改另一邊**（`tests/dc-fit.test.js` [C] 會抓）。
- **`dcMarginMax`**＝鰭片高剛好到那裡時的安全係數（夾逼法重跑 `computeAll`，停手 200 ms 才算 `dcMgRender`）；寫在安全係數底下 `#dc-mg-*`。
- **`dcFitFind`**（超出範圍才出現按鈕）：安全係數、機殼、元件不動，試根部厚 × 根部間隙（× 拔模角），只列「DRC 過＋廠商範圍內」的；間隙不會比廠商確認的窄。做不到就寫最接近的與可以怎麼辦。**不自動改根部厚度**（跟機構、廠商講好的尺寸）。
- 契約測試：`tests/dc-fit.test.js`（`BASELINE_URL`＝改之前的版本：計算結果逐位元比對）。

### FR1／FR2 分路（AI-Thermal 的專案頻段 `band`）⚠️ 改計算、參數控制台或存檔前先看這裡

2026-12 使用者要求：FR2（毫米波）結構跟 FR1 完全不同（RF／Digital 拆板上下疊板、沒有腔體濾波器、PWR 獨立一片、天線面要塑膠罩、
前蓋＋後殼雙面散熱），**照 AI-Thermal 的專案頻段分路**：選 FR2 時本工具自動切成 FR2 專用的介面與計算，FR1 一行不動。
規劃、使用者的決定與計算模型見 **`docs/FR2-PLAN.md`**（PR 1＝分路＋參數＋計算＋結果卡；PR 2＝FR2 3D `viewer3dFr2.js`／`layout3d_fr2`；PR 3＝FR2 3D 整套照 FR1＋排列看得懂；
PR 4＝實際疊構＋每片板子的熱往哪一面＋元件「走哪一面」，見下方「熱往哪一面」；PR 5＝排列通吃（座標、疊板／平對接、PWR 分板／合板、連接器）＋兩面各自的鰭片＋流阻比最佳化，見下方「排列通吃＋兩面鰭片」）。

- **分路的單一判斷 `isFr2()`**（`projBandRaw === 'FR2'`；`setProjBand(raw)` 是唯一的入口：切 `body.band-fr2`、頭頂標籤 `#bandChip`（只寫「FR2」，使用者要求 2026-12；整機架構寫在 tooltip，`renderBandBanner` 換架構時跟著換）、元件設定頁 `#band-banner`）。
  - 讀：`cloudLoadOne`、`handleFileLoad`（**要在 `loadGlobalsForProject` 之前**：出廠預設提示依頻段過濾）；內建範例＝FR1。
  - 切回分頁（`checkProjectFreshness`）：AI-Thermal 改了頻段 → 沒有未存修改就重新載入；有就當場切換（`setProjBand`＋`recalc`）、修改保留、跳提示。
  - 不認得的值（`'FR3'`）→ 照 FR1，琥珀色標籤與橫幅寫出來（不靜默改掉）。
  - **一般存檔不寫 `band`**（AI-Thermal 擁有它）；**複製專案**（`confirmCopyProject`）與**匯出專案**（`saveProject`）原樣帶過去（來源沒有 key 就不寫）。
- **分路點**（FR1 的函式本體不動，開頭一行轉走）：`computeAll` → `computeAllFr2`、`listBadGlobals` → `listBadGlobalsFr2`、`rruDesignResult` → `rruDesignResultFr2`、
  `vrResultHtml` → `fr2ResultHtml`、`vrCompData` → `fr2CompData`、`renderTab3` → `renderTab3Fr2`（FR2 3D，見下）、`renderTab4` → `saDataFr2`／`saHtmlFr2`（只有 ① air gap，兩面各一組）；
  `renderTab5` 與 `generatePDFReport` 在 FR2 顯示「還不支援」（`fr2NotYetHtml`）。
  詳細分析：`riskNotes`／`riskCardHtml` 有 FR2 分支（兩面各自的瓶頸），前三名先列兩面各自的瓶頸，分析表名稱後標「前蓋／後殼」（`.an-sink`），
  `tempBudget` 的散熱器段用每列的 `T_sink`（FR1 沒有這個欄位 → 照舊 `T_hsk_base`）。
- **幾何核心 `fr2Calc.js`**（純函式、`tests/fr2-calc.unit.test.js`）：`layout`（三片板子的排列（座標、疊板／平對接、PWR 分板／合板，見「排列通吃」）＋外殼長寬＋塑膠窗＋厚度方向的位置 `ys`＋
  前腔裡的掃描範圍 `keep`＋板對板連接器 `conn`＋每片板子的熱往哪一面 `sinks`（`boardSink`）＋擋計算的 `err`／提醒的 `warn`＋有錯誤也照樣給的 `raw`（小圖用））、
  `frontCaps`／`capSum`（窗旁鰭片照掃描角斜切的側面積，每 1 mm 取樣、排序＋前綴和）、`invert`（二分法反推鰭片高）。
- **計算 `computeAllFr2`**：元件熱阻／允許溫升照用 `calcThermalResistance`；每顆的熱算進它走的那一面（元件設定的覆寫 → 板子的設定，見「熱往哪一面」），
  兩面各自 `fr2SolveSink(k, …, fr2SinkP(p, k), lay)`（**每一面自己的製程、air gap、鰭片厚度、拔模角**；h、η、製程係數、Die-casting 根部厚度、DRC 都跟 FR1 同一套；**沒有熱進來的那一面不長鰭片**）。回傳的欄位與 FR1 相容（`rows`、`Volume_L`、`L_hsk`…；
  `Fin_Height`／`h_value` 等單一散熱器欄位放後殼的值），FR2 的細節在 `R.fr2`（`lay`、`rear`、`front`、`warn`、`heights`、`weights`、`sinks`、`ovr`）。
  每列多 `Board`（`Fr2Calc.boardOfCat(分類, p)`：合板時 PWR 的元件在 `'dg'`）、`Sink`（`'rear'`／`'front'`）、`SinkOvr`（元件設定改走）與 `T_sink`；`R.fr2.fin`＝兩面的鰭片規格（`fr2FinOf`）。
  **熱管不參與計算 → 已拿掉**（使用者 2026-12：計算、參數（`fr2_hp_n`／`fr2_hp_qmax`）、提醒、3D 都沒有；舊專案存過的值留在資料庫、不讀）。
- **參數控制台**：`fr2-only` 區段「FR2 疊板・天線」（整機架構、板子尺寸、平面排列小圖、位置／熱方向／邊距分頁、疊構（含搬過來的**後殼基板厚** `t_base`，`fr2MoveTBase`）、天線／天線罩分頁，見「FR2 側欄整理」）；
  「2. PCB 與機構尺寸」裡的 `fr2-only` 後殼／前蓋兩組鰭片（製程、Air Gap、厚度、拔模角、**h 卡**（`#fr2-h-rear／front`，同 FR1 的 `#h-display` 放在流阻比上方）、流阻比卡＋找最低流阻比）；
  FR1 專用的欄位與卡片標 `fr1-only`（PCB 長寬、屏蔽罩、濾波器、Filter／Shielding 密度、單一組的鰭片製程／Air Gap／鰭片厚度／拔模角、`#dim-derive`、`#h-display`、`#ar-display`、`#diecast-info`）。
  **銅塊、錫片（`.fr2-coin`）在 FR2 只有用到時才出現**（有導熱方式＝Copper Coin 或舊資料 TIM Solder 的元件，`fr2HasCoin` → `body.fr2-coin-on`；使用者要求）。
  CSS：`body:not(.band-fr2) .fr2-only`／`body.band-fr2 .fr1-only` 一律 `display:none!important`。
- **`global_params` 的 FR2 key**（`FR2_GLOBAL_KEYS`，出廠預設在 `DEFAULT_CONFIG`）：`fr2_rf_L／W`、`fr2_dg_L／W`、`fr2_pw_L／W`、
  架構與排列（見「排列通吃」）`fr2_arch`、`fr2_front_mat`、`fr2_flat_face`、`fr2_dg_x／z`、`fr2_pw_mode`、`fr2_pw_by／gap／edge／off`、`fr2_pw_x／z`、
  `fr2_rf_sink`／`fr2_dg_sink`／`fr2_pw_sink`（`'front'`／`'rear'`，預設 rear／front／front）、`fr2_b2b`（連接器高度）、`fr2_cav_f`、`fr2_fc_t`、`fr2_cav_r`、`fr2_base_h`（殼體與基準點，見該節）、`fr2_ant_L／W`、`fr2_ant_pitch`／`fr2_ant_dummy`／`fr2_ant_edge`／`fr2_ant_manual`（天線陣列跟著 BF IC，見該節）、`fr2_ant_dx／dz`、
  `fr2_scan_az／el／mg`、`fr2_rad_gap`、`fr2_rad_t`、`fr2_rad_ext_x／y`（天線罩延伸）、`fr2_rad_density`、兩面鰭片 `fr2_rear_tech／gap／fin_t／draft／margin／ko／ko_pct`、`fr2_front_tech／gap／fin_t／draft／margin／ko／ko_pct`、基座擴散 `fr2_rear_spread／kb`、`fr2_front_spread／kb`（見「基座擴散熱阻」）（`FR2_FIN_KEYS`；`margin`＝那一面的安全係數，見下方「兩面各自的安全係數」；`ko`＝禁長區域，見「鰭片禁長區域」）。
  ⚠ 舊的 `fr2_pw_side`（PWR 貼在 RF 板哪邊）與舊快速擺法的 `fr2_dg_side`／`fr2_ov`／`fr2_dg_gap`／`fr2_dg_align` 已不在清單（不寫；只有舊資料轉換時讀，沒存的用 `FR2_LEGACY_DEF`，見「排列通吃」）；FR1 的 `Gap`／`Fin_t`／`fin_tech_selector_v2`／`Draft_Angle`、單一的 `Margin` FR2 不用（`FR1_FIN_KEYS`／`FR1_ONLY_KEYS`；側欄藏起來、FR2 不檢查）。
  - `readGlobals` 讀數字欄（`FR2_NUM_KEYS`）與下拉（`FR2_SELECT_KEYS`）；`_buildProjectFields`／`projScreenDigest` 用 `bandGlobalKeys()`（FR2 專案多寫／多比 FR2 的 key，FR1 專案不寫、不比）；
    `loadGlobalsForProject` 換專案時 FR2 的 key 也一律退回出廠預設、再 `fr2MigrateGlobals`（舊資料轉換），出廠預設提示依頻段過濾（FR2 不提 PCB 長寬與 FR1 的鰭片、目前擺法用不到的參數 `fr2KeyIdle`、板子位置的 z（跟 x 合成一項）；FR1 不提 `fr2_*`）。
  - **新增 FR2 參數**：加進 `FR2_GLOBAL_KEYS`＋`DEFAULT_CONFIG`＋側欄 HTML；會進分母或決定幾何的加進 `FR2_REQ_POS`／`FR2_REQ_NONNEG`／`FR2_REQ_FIN`（可以是負的）；只在某種擺法用到的加進 `fr2KeyIdle`。
- **FR2 不檢查 FR1 專用的參數**（`listBadGlobalsFr2`：PCB 長寬、屏蔽罩、濾波器清空也照算）。
- **FR2 的 PCB 板厚一律用 AI-Thermal 的分類板厚**（使用者 2026-12：以後強制先在 AI-Thermal 填好板厚再計算；FR1 也一樣，見「Thick(mm)」一節）：`fr2Thick` 沒有退路。
  `fr2PcbNeed`：RF、Digital 一律要；PWR 是另一片板子（沒合板）或有發熱的 Thermal Via 元件時要。缺 → 擋計算，key `pcb_thickness`（「PCB 板厚（AI-Thermal）」：寫出缺哪一片、到 AI-Thermal 的 EE/RF/PWR 頁設定）；
  這一項沒有欄位可跳 → 擋計算提示裡是粗體字、不是連結（`badGlobalsHtml`）。複製專案／匯入本機檔（沒有 AI-Thermal 的資料）→ 一樣擋，複製時 alert 寫出要先到 AI-Thermal 替複本設定板厚。
- **`rru_result`（FR2）**：`ok` 一律 `false`（`why`：熱網路工具的鰭片連動還不支援雙面）、`design_ok`＝設計本身成不成立、`rear`／`front` 各自的安全係數 `margin` 與鰭片規格（`fin_tech`、`fin_t`、`gap`、
  `eta_process`、`k_fin`、`draft_deg`、`aspect_ratio`）、鰭片高、片數、h、η、熱負載、允許溫升、瓶頸、`T_sink`；`window_mm`＝塑膠窗；`board_sink`＝每片板子的熱往哪一面、`sink_overrides`＝改走另一面的元件數；
  `layout_mm`＝Digital／PWR 板左下角離 RF 板左下角、`connector`＝連接器的位置（外殼座標）與高度、`stack_top`＝疊板誰在上（`'rf'`／`'dg'`）、`radome_mm`＝天線罩 `{ L, W, area, ext_x, ext_y }`。⚠ 頂層不再有單一的 `fin_tech`／`fin_t`／`gap`／`margin`（兩面可以不同）。熱網路工具要支援 FR2 時讀 `band === 'FR2'` 與 `rear`／`front`。
- 契約測試：`tests/fr2.test.js`（[A] FR1 不受影響 … [L] 詳細分析 [M] 熱往哪一面 [N] 排列通吃＋兩面鰭片 [Q] 天線陣列跟著 BF IC [T] 疊板誰在上、天線罩延伸、側欄分頁）、`tests/fr2-calc.unit.test.js`（[I] 排列通吃 [S] 誰在上＋天線罩）。

#### 殼體與基準點：後腔／前腔是殼體尺寸、板子照離基座高度擺（使用者定義 2026-12）⚠️ 改厚度方向的尺寸前先看這裡

使用者：「PCB 板現在組裝在機殼內部沒有一個基準點……通通以下蓋的基座為基準，PCB 貼在基座為 0，其他板子跟著連動」；又更正：
「後腔深度跟板子要墊高多少或貼平後腔底部是另外一個條件，跟後腔深度沒關係」→ 選了「前蓋也有自己的腔」。⚠ **不可再把後腔做成板子位置的推導值**（第一版這樣做，被使用者打回）。

- **殼體（兩件殼各自的深度）**：`fr2_cav_r`＝後腔＝後殼基座內面 → 後殼開口（跟前蓋合起來的那一面）；`fr2_cav_f`＝前腔＝前蓋開口 → 前蓋內面
  （整片塑膠罩＝天線罩開口 → 罩內面；可以填 0）。整機高只由殼體決定：後鰭片＋後殼基板＋後腔＋前腔＋max(前蓋＋前鰭片, 天線罩高出前蓋內面)（整片塑膠罩＝＋罩厚）；板子不佔高度。
- **板子（基準 0＝後殼基座內面）**：`fr2_base_h`＝離基座高度＝最底下那片板子的背面離基座多高（預設 0＝貼基座；側欄「疊構」第二格）。其他板子照疊構跟著連動：
  `Fr2Calc.lowDepth(p, t)`＝最底下那片板子的背面在 RF 背面往下多少（RF 在上＝連接器高度＋Digital／PWR 板厚（取厚的；合板不看 PWR）、Digital 在上＝0、平對接背面對齊＝0、天線面對齊＝最厚那片比 RF 厚多少）。
  `ys.rearIn＝−(t_rf＋lowDepth＋fr2_base_h)`、`ys.rim＝rearIn＋fr2_cav_r`、`ys.frontIn＝rim＋fr2_cav_f`；`lay.cavF`（天線面到前蓋內面＝前蓋外表面離天線多高 `h0` 的來源 → 塑膠窗、窗旁鰭片斜切、前腔裡的掃描範圍）是**推導值**。
  `lay.cavR`＝後腔（殼體）、`lay.cavFin`＝前腔（殼體）、`lay.baseH`、`lay.rfUp`（RF 背面離基座）。整片塑膠罩：`lay.radGap`（離天線）＝推導值。
- **檢查**：板子（RF 天線面、Digital 在上時的 Digital／PWR 板正面、天線面那一側的連接器）頂到前蓋內面 → err key `fr2_cav_r`「殼體放不下板子」（寫出最上面的是誰、離基座多高、後腔＋前腔多少）；
  離基座 < 0 → err。背面低過基座不擋計算：3D 在基座挖凹槽（見下）。板子位置改變 → 天線面到前蓋內面跟著變 → 塑膠窗、前蓋鰭片跟著重算。
- **側欄**（使用者定的名稱與順序 2026-12）：疊構＝連接器高度、**PCB離下蓋內壁高**（`fr2_base_h`；原「離基座高度」，側欄 227px 放不下「(mm)」→ 單位寫在 title）、後腔深度、前腔深度、
  **前蓋基座厚**（`fr2_fc_t`，原「前蓋厚度」）、**後殼基座厚**（`t_base`，FR2 時的標籤；FR1 照舊「散熱器基板厚」；`fr2MoveTBase` 搬進 `#fr2-tbase-slot`＝前蓋基座厚下面）
  ＋最後一段讀值 `#fr2-base-read`（`renderFr2Base`：每片板子的背面離基座、天線面／後殼開口／前蓋內面離基座、天線面到前蓋內面（推導））。
  訊息、3D、視覺化報告提到這一格一律寫「PCB離下蓋內壁高」；高度組成／疊層寫「後殼基座」「前蓋基座」。
  整片塑膠罩：前腔深度照樣要填（罩的腔），「離天線」輸入框藏起來（`fr2KeyIdle`）。
- **舊專案**（存過 `fr2_cav_r`、沒有 `fr2_base_h`：舊的後腔＝基座 → RF 背面、舊的前腔＝天線面 → 前蓋內面）→ `Fr2Calc.migrateStack`（`fr2MigrateGlobals` ④）：
  離基座＝舊後腔 − lowDepth（負的 → 0）、後殼開口放在天線面那一層 → 後腔＝舊後腔＋RF 板厚、前腔＝舊前腔（整片塑膠罩＝舊的離天線）→ **板子、前蓋內面、整機高跟原本一樣**。
  板厚用 AI-Thermal 的，沒設定的那一片先當 2 mm。轉換過的 key 不列入出廠預設提示、不算未存修改。`Fr2Calc.layout` 收到舊參數也會自己換算（`legacyStack`）。
- **3D**：後殼＝基座＋外框牆到後殼開口（`LAY.yRim`）；前蓋＝裙邊（開口 → 前蓋內面，`fframe`）＋板（整片塑膠罩＝罩的裙邊＋罩頂）→ 爆炸時看得到兩件殼從開口分開。
  **基座凹槽**（同 FR1）：熱往後殼的 TIM 底、或掛在板子朝後殼那一面的本體低過基座內面 → 挖凹槽（四周 ＋`PK_C` 0.5 mm；本體讓開再多 0.5、TIM 貼凹槽底）；平對接背面對齊的連接器同樣。
  重疊的凹槽合成一個（取最深）；基座畫成兩層（下層實心＋上層挖穿＋淺的凹槽塞回一塊當底）。
  **補肉＝鰭片側局部外凸**（使用者回報 2026-12：FR1 的 StarKcore 會外凸、FR2 的 Bridger-V3 只跳「凹槽太深」不外凸 → 改成同一條規則）：凹槽底到鰭片側不到 `T_MIN` 3 mm（或已經穿出基座）→
  照挖（`q.deep`：兩層都挖穿），由 `LAY.bosses`／`buildBosses` 在鰭片側補肉接住（四周 `BOSS_WALL` 3、底留 3 mm、重疊的合併；`what:'rboss'`）；鰭片照樣從基座長到鰭尖，
  只有穿過凹槽的那一段從凹槽底往外長（`notchOf`，比凹槽多 0.3 mm 才不會跟凹槽壁共面閃白）。只改 3D，重量、鰭片面積、溫度照沒有補肉的後殼算。
  不再提醒「凹槽太深」；要完全不外凸的「PCB離下蓋內壁高」寫在補肉的游標提示與「假設」分頁；補肉比鰭片還高才提醒（整機高沒算進去）。契約測試：`tests/fr2-boss-3d.test.js`。
  **基準 0 的標示**：基座內面一圈琥珀色虛線＋「基準 0」標籤（跟板子名稱標籤一起：標籤鈕＋爆炸／透視），板子標籤寫「背面離基座 …」；疊層剖面面板逐段寫離基座多高。報告與 PDF 的 3D 圖不畫。
- `rru_result`（FR2）多 `base_h_mm`、`rear_cav_mm`、`front_cav_mm`、`ant_front_mm`（天線面到前蓋內面）。
- FR1 不變（使用者：FR1 基本上都是貼基座）。
- 契約測試：`tests/fr2-calc.unit.test.js` [U]、`tests/fr2.test.js`（[C] 殼體、[E] 離基座、[N] 舊專案）、`tests/fr2-3d.test.js` [U]。

#### 熱往哪一面：實際疊構＋板子的熱源朝向＋元件覆寫（使用者定義 2026-12，PR 4）⚠️

使用者回答「Digital 板會不會放在 RF 板後面」時給了實際疊構，並定下規則「鰭片長哪一側由板子熱源往哪散決定，不寫死」：

- （PR 5 起 RF ↔ Digital 也可以「平對接」：同一層、不重疊，見「排列通吃＋兩面鰭片」；下面講的是預設的疊板。）
- **實際疊構（由下往上，疊板）**：下方 heatsink＝**後殼** → PWR 板＋Digital 板（同一水平，熱源預設朝上）→ RF 板（跟 Digital 板邊重疊 `fr2_ov`、熱源預設朝下）
  → 上蓋＝**前蓋**（天線面那一側、有塑膠窗）。對照現有座標：RF 熱源朝下＝天線面朝上 → 上蓋＝前蓋、下方 heatsink＝後殼（`docs/FR2-PLAN.md` 有寫）。
  厚度方向的位置是 `Fr2Calc.layout` 的 `ys`：RF `[−t_rf, 0]`、Digital／PWR 正面＝RF 背面往下 `fr2_b2b`；後殼內面（基準 0）、後殼開口、前蓋內面照「殼體與基準點」那一節。
  ⚠ 原本的寫死疊構（前蓋 → Digital → RF（＋PWR 同一平面）→ 後殼）已拿掉，前腔不再放 Digital。
- **板子層**：參數控制台「熱往哪一面」三個下拉（`fr2_rf_sink`／`fr2_dg_sink`／`fr2_pw_sink`，`Fr2Calc.boardSink`；不認得的值 → 預設）。
- **元件層**：主散熱路徑（`Board_Type`）維持 FR1 的意思，但相對於這顆元件走的那一面：IC top／Metal Face／None 在朝那一面的板面；Thermal Via／Copper Coin 在另一面、熱穿板到同一面。AI-Thermal 的元件設定不改。
- **元件覆寫**：FR2 元件表在導熱方式後面多一欄「走哪一面」（`fr2SinkCellHtml`／`fr2SinkSet`）：跟著板子（後殼／前蓋）（預設）／前蓋（上蓋）／後殼（下方）
  （選項文字最長 8 個字、欄寬 172px，下拉不截斷；完整說明在 tooltip）；
  改過的列整列淡青綠底（`tr.fr2-sink-ovr`）。存 **`layout3d_fr2.sink[_cid]`**（5G-RRU 的 FR2 專案資料，**不寫進元件物件**）；FR1 元件表不出現這一欄。
  判斷一律走 `fr2SinkOvr(c)`／`fr2SinkOfComp(c, cat, p)`；名稱 `fr2SinkLabel(k)`（「後殼（RF）」）／`fr2RouteTxt`（「RF → 後殼、Digital＋PWR → 前蓋」）。
  分析表的「前蓋／後殼」標籤：改走的標「前蓋*」（`.an-sink.is-ovr`）；元件 Excel 多一欄「走哪一面散熱器（FR2）」。
- **熱計算**：每顆的功耗算進它走的那一面；兩面各自的總熱量、基板溫度、鰭片、Tc 的溫度鏈都跟著變；**哪一面有熱進來，那一面才長鰭片**（沒有 → 鰭片高 0、結果卡寫「沒有熱往這一面 → 不長鰭片」）。
- **3D 與檢查**（`viewer3dFr2.js` `layout()`）：凸台從那一面長到 TIM、元件放在朝那一面的板面；**凸台（含 TIM）或本體要穿過另一片板子 → 提醒**（`o.cross`，例：RF 板背面的元件落在跟 Digital 重疊的那一段、
  Digital 的元件往前蓋走卻在 RF 板底下）；**熱往前蓋的凸台落在前腔裡的天線掃描範圍（`lay.keep`，含塑膠窗）→ 提醒**（`o.scan`）。提醒在元件分頁、游標提示、假設 ④。
  BF IC 分隔牆只在 BF IC 走後殼時畫（前蓋在陣列那裡是塑膠窗）。熱場（估）每片板子對自己那一面耦合。
- 契約測試：`tests/fr2.test.js` [M]、`tests/fr2-calc.unit.test.js` [H]、`tests/fr2-3d.test.js` [L]。

#### BF IC（Beamformer IC）跟著天線陣列排＋元件相對高度自動帶入（使用者定義 2026-12，PR 2）

- 規則全部在 **`Fr2Calc.isBfic`／`Fr2Calc.bfPlan`**（純函式、`tests/fr2-calc.unit.test.js` [F]），細節與使用者的決定見 `docs/FR2-PLAN.md`「BF IC 的排法」：
  AI-Thermal 類型 `BFIC`（不分大小寫、忽略空白／連字號；沒類型看名稱；`BFIC-Driver` 不算）→ 天線陣列外框切成「列 × 行」格、每顆在它負責的子陣列正後方
  （預設每顆 4 × 8 個天線單元；挑天線單元間距最接近正方形的因數組合；能分兩組的優先）；兩組之間 HSK 分隔牆（預設 3 mm，中間間隙＝行／列間隙＋牆厚）。
- **分組＝H／V 極化各一半，左右或上下**（使用者定義 2026-12：「大方向是 H/V 極化各半，就看是左右對稱還是上下對稱」；`tests/fr2-calc.unit.test.js` [L]）：
  3D「BF IC」分頁的「分組（H／V 各半）」下拉 → `layout3d_fr2.bf.axis`（`'tb'`＝上下各半才寫；預設左右各半）／不分組＝`split:false`。
  **哪一半是 H 不指定**（上一版的「H 極化在」使用者決定拿掉：不影響熱；舊資料留著的 `bf.pol` 不讀，下一次在 3D 改 BF IC 設定就清掉）。
  左右＝**從天線面看**、I/O 端朝下（從 BF IC 那一面看左右相反；小圖與 tooltip 有寫）。
  - `bfPlan` 每顆帶 `grp`（0＝左／上、1＝右／下）；`groups`＝兩組在哪一半、顆數。上下各半＝依「列」分兩半（列數要偶數），牆沿寬度、在兩組中間，
    上面那一組往上推半個牆厚（→ 最上面那一列、元件相對高度多 1.5 mm）。分不了（奇數顆、那個方向是奇數、最後一列不滿）→ 不分組＋說明。
  - **多列 BF IC 怎麼分**（`fr2BfPlan`）：照元件清單的順序，先拿左／上那一組再拿右／下（H、V 各一列 → 各自一組）。**每一列的高度＝自己那些晶片的最上面那一列**
    （上下各半時下半那一列比較低）。不看名稱裡的 H／V（上一版的 `bfPolOf` 已拿掉）。
- **調整：本體原地轉 90°、列距／行距、整組離 RF 板邊（＝天線陣列一起移）**（使用者定義 2026-12；`tests/fr2-calc.unit.test.js` [M]、`tests/fr2-3d.test.js` [O]）：
  - `bf.rot90: true`＝每顆本體在原地轉 90°（中心不動；`bodyAlongZ` 反過來，3D 照它擺）。本體比中心距大 → 提醒會重疊（建議裡寫到轉 90°）。
  - `bf.rowPitch`／`colPitch`＝上下相鄰兩列／左右相鄰兩行的**中心距**（整排、整列一起調，只有兩格；空白＝子陣列大小，每顆在它負責的子陣列正後方）。
    分兩組時兩組之間＝中心距＋牆厚；分隔牆跟著整組（長度＝整組的範圍、位置在兩組中間）。
  - **整組位置＝天線陣列的位置**（使用者 2026-12：「改了 BF IC 位置，天線陣列要跟著跑；掃描角會影響塑膠蓋也要連動」）：BF IC 永遠置中在天線陣列（`bfPlan` 不再收位置），
    3D 的「離 RF 板下緣／左緣」（**最下面那一列／最左邊那一行的中心**，量到中心）改的是參數控制台「天線陣列與掃描角」的**陣列偏移 `fr2_ant_dx`／`dz`**（單一事實來源，
    `bfPosInfo`／`bfPosApply`，`r3fOnEdit` 的 `{ bfPos: { edgeB|edgeL: mm|null } }`）→ 陣列、塑膠窗（禁置區＋掃描範圍）、窗旁的前鰭片斜切、掃描範圍檢查都由 `Fr2Calc.layout` 跟著算、溫度重算。
    空白／「置中」＝偏移 0（陣列在 RF 板中間）。可填範圍＝陣列不超出 RF 板（`pos.rangeB／rangeL`；超出 → 放回原值＋提醒寫出範圍）。「回到預設」連陣列一起回到中間。
    `bfPlan` 的 `ref`＝RF 板（`lay.rf`）：量 `edgeB／edgeL`、BF IC 超出 RF 板 → 提醒（有本體大小用本體、沒有用中心）。
  - **BF IC 的座標以 3D 調的為準**（使用者 2026-12：「天線陣列抓錯 BF IC 位置，不該抓系統預設自己排的方式，要以 3D 那邊的 IC 為座標來做天線陣列」）——
    只在**陣列跟著 BF IC 推算**（`fr2AntFollow`）時；陣列手填時照上一條（偏移是來源、BF IC 置中在陣列）：
    - 3D 填過「離 RF 板下緣／左緣」→ 記成 **`layout3d_fr2.bf.edgeB／edgeL`**（`bfPosApply` → `fr2BfAtSet`，夾在可填範圍裡）＝BF IC 的座標（錨點）。
      `fr2AntDerive` 照它反推陣列偏移：`dx ＝ edgeB ＋ (actL − tileX)/2 − RF 長/2`（`dz` 同理）＝陣列中心＝BF IC 整組的中心 → 參數控制台的偏移是推導值（輸入框跟著換）。
      之後改列距、行距、每顆的單元 → **最下面那一列／最左邊那一行不動**、陣列照 BF IC 的範圍長大（原本以陣列中心為準，BF IC 會被拉回置中）。
    - 沒填（空白／「置中」）→ 照參數控制台的偏移（陣列置中＋偏移、BF IC 置中在陣列）。在參數控制台改偏移（`fr2AntOffEdit`）→ 那個方向不再固定（偏移變成來源）。
      「回到預設」清掉兩個方向。`r3fOnEdit` 換 `bf` 時錨點照留；`bfPosMigrate`（#146 舊資料轉偏移）只在陣列手填時做。
    - **調了列距／行距而排法還是「自動」→ 把目前的排法（列 × 行）固定成 `bf.grid`**：自動排法照陣列大小重新挑，不固定的話調完中心距整組會換成別的排法。要回自動＝排法選「自動」。
    - 天線卡片多一行「BF IC 32 顆 · 4 列 × 8 行 · 中心距 30.0 × 18.0」「BF IC 位置：下緣 …（固定）、左緣 … mm」（`fr2BfAtLine`）；3D「BF IC」分頁的整組位置標題／說明照錨點寫（`build3dDataFr2` 的 `bf.at`）。
    - BF IC 的元件相對高度按 ✂ 自己填、跟 3D 的位置（最上面那一列）不同 → 琥珀色「跟 3D 的 BF IC 位置不同」（溫度照自己填的算；位置要到 3D 改）。
    - **天線陣列超出 RF 板寫對方向**（使用者回報：寬度超出卻寫「陣列長」）：`Fr2Calc.layout` 分開長度（key `fr2_ant_L`）／寬度（`fr2_ant_W`），寫哪一緣、超出多少；
      陣列本身比 RF 板大（`big`）→ 寫「陣列寬 … 比 RF 板寬 … 還大」。跟著 BF IC 推算時長寬輸入框藏著 → `fr2AntErrView` 指到看得到的「偏移・長／寬」，並寫怎麼改。
      ⚠ 這個錯誤會擋計算 → **3D 打不開**：改法一律寫成參數控制台做得到的 ——「把這一格（偏移・寬）改成 X 以下（BF IC 整組往左移 … mm 以上）」（改偏移＝那個方向不再固定、BF IC 跟著移）；
      陣列本身太大（`big`）→ 寫「先按天線卡片的 ✂ 改手填，到 3D 調好再按 ↺ 跟著 BF IC」。
    - **陣列手填 → ↺ 改回跟著 BF IC：BF IC 留在原地**（使用者 2026-12：「我不知道該怎麼填才能讓天線跟著 BF IC 跑」—— 專案停在手填（按過 ✂），3D 填位置只會移陣列偏移，陣列大小不跟著 BF IC）：
      手填時 BF IC 的排法照手填陣列的形狀自動挑、位置＝置中在陣列；改回推算時自動排法會照 BF IC 的範圍重挑（例：8 × 4 → 4 × 8）、位置也不再看手填的陣列 → BF IC 會跳走。
      所以 `fr2AntRelockPrep` 先把**目前看到的排法**（`bf.grid`）與**最下面那一列／最左邊那一行的座標**（`bf.edgeB／edgeL`）固定下來（已經固定的不動），陣列再照它推算。
      入口兩個、同一件事：參數控制台天線卡片的「↺ 跟著 BF IC」（`fr2AntRelock`）、3D「BF IC」分頁最上面的琥珀框（`#f3d-bf-antman`：「天線陣列目前是手填的 … 不會跟著 BF IC 變」＋有 BF IC 落在陣列外面時寫出來＋「↺ 改成跟著 BF IC」→ `onEdit({ antFollow: true })`；
      `build3dDataFr2` 的 `bf.antManual`）。要回到自動／置中：排法選「自動」、位置按「置中」。
      ⚠ 只固定排法與最下面那一列／最左邊那一行：**間距改照天線單元**（沒填的列距／行距＝每顆子陣列的大小、H／V 兩組中間＝多空 `gapK` 排，手填時是牆厚）→ 其他列、行可能挪一點，琥珀框有寫。
      刻意不把手填時的間距凍結下來：那是從手填陣列的大小反推的，不是天線的幾何。
      位置兩格的「置中」鈕：固定了座標，或陣列有偏移（沒固定、偏移是參數控制台填的）→ 暗的、按了清掉（偏移剛好是 0 的固定也清得掉）。
    - 契約測試：`tests/fr2.test.js` [R]／[S]（使用者的專案形狀：RF 353 × 161、32 顆 4 × 4、上下各半、列距 30、行距 18、手填 131.5 × 120 → ↺ 後 8 × 4 照舊、陣列 251.5 × 88.1）、
      `tests/fr2-3d.test.js` [S]、`tests/fr2-calc.unit.test.js` [B]。
    ⚠ #146 存在 `layout3d_fr2.bf.edgeB／edgeL` 的舊資料（只移 BF IC、陣列不動）→ `bfPosMigrate`（recalc 裡）換成陣列偏移、從 bf 拿掉（超出範圍夾回去；只改畫面、存檔才寫回）。
  - 自己填了列距／行距 → 說明「BF IC 不一定在它負責的天線單元正後方」（整組照樣置中在陣列）。高度（最上面那一列）跟著位置與列距走。
  - 側欄：「本體原地轉 90°」勾選、「間距（整排、整列一起調；中心距）」兩格、「整組位置（中心到 RF 板邊）」兩格（空白＝自動／置中，placeholder＝目前的值）；
    **每一格右邊一顆「自動」／「置中」鈕（`.bf-auto`，一直都在**，使用者回報：原本「回到置中」要填了、送出後才出現，打到一半找不到）：亮著（`aria-pressed`）＝目前就是自動／置中，
    暗的＝自己填了，按一下清掉那一格。打到一半（還沒送出）按同一格的鈕 → 放棄打的數字（`mousedown` 不讓輸入框先失焦、`BF_DROP` 擋掉那一次 change）；
    別格打到一半 → 照常送出、再清這一格。列距／行距填 0 或負的 → 放回原值；「回到預設」全部清掉。
  - 3D：排法小圖（`bfMapSvg`：RF 板＋天線陣列（虛線）＋每顆的中心距格子（淡色）＋本體（實心）、兩組 `BF_GRP_COL` 藍 `#5aa2ff`／琥珀 `#f5a524`（紅色留給錯誤）、
    分隔牆、離 RF 板下緣／左緣的尺寸線與數字）＋圖例（`bfMapLegend`）；分隔牆的厚、名稱、游標提示依方向（`bfWallTh`／`bfWallWhere`）；
    BF IC 的游標提示多一列「分組：下半那一組」；元件表高度格的 tooltip 寫這一列是哪一半那一組；沒有本體大小時 3D 暫定＝中心距的 55%。
- **天線陣列（天線禁置區）跟著 BF IC＋塑膠窗照掃描軸心**（使用者定義 2026-12，照實際的天線設計圖＋「步驟 1–3」；`tests/fr2-calc.unit.test.js` [C]／[G]／[R]、`tests/fr2.test.js` [Q]）：
  使用者：「一顆 BF IC 會帶有天線陣列」「BF IC 排列改變，天線陣列要跟著改」。設計圖（24 顆、6 列 × 4 行、每顆寬 4 × 長 8 個單元、單元間距 146 mil）：
  BF IC 行距 4 × 146、列距 8 × 146、H／V 兩組之間 10 × 146 mil（多空 2 排）、BF IC 負責的單元外 2 圈 dummy＋0.6 個間距的板邊 → 天線禁置區 3094 × 8058 mil＝**78.59 × 204.67 mm**
  （BF IC 本體上緣離禁置區上緣 746.5 mil、右緣 533.5 mil，兩組中心相距 26 × 146 mil —— 單元測試逐項對）。
  - **推算 `Fr2Calc.antFromBf(N, o)`**（純函式）：列距＝每顆沿長度的單元數 × 單元間距 d、行距＝沿寬度的單元數 × d（`bf.rowPitch／colPitch` 自己填的照用 → 子陣列之間多出空隙／重疊、陣列跟著變）；
    分兩組時中間多空 `bf.gapK` 排（預設 `BF_GAPK` 2；**跟分隔牆厚分開**，牆只是畫在中間）；外圈 dummy `fr2_ant_dummy` 圈（預設 2）＋板邊 `fr2_ant_edge`（預設 2.21 mm）；
    排法：存的 `bf.grid` → 照它；自動＝放得下 RF 板的優先 → 分得了兩組 → 陣列最接近正方形 → 最後一列不滿扣分 → 子陣列長的那一邊順著長度。回傳 `rows／cols`（含 dummy 的單元格，3D 照它畫）。
    `Fr2Calc.antFollowOpts(a, opts)` 把推算結果交給 `bfPlan`（排法固定、中心距、兩組中間的間隙 `gap`、`follow`：單元格、間距、候選（帶陣列大小）、自動與否）。
  - **什麼時候推算**（`fr2AntFollow`）：FR2、有 BF IC（`fr2BfRowsOf`）、`fr2_ant_manual` 不是 true。`recalc` → `applyBfHeightsFr2` 開頭 `fr2AntDerive`：`G.fr2_ant_L／W`＝推算值（推導值，跟著存檔、輸入框也換）。
    參數控制台：`#fr2-ant-auto` 卡片（「天線禁置區 · 跟著 BF IC」、長 × 寬、排法、單元數＋✂）＋單元間距／dummy／板邊三格（`.fr2-ant-fol`；手填的長寬 `.fr2-ant-man` 藏起來，`body.fr2-ant-follow`）。
    ✂（`fr2AntCut`）→ `fr2_ant_manual:true`、長寬欄位出現（值＝目前的推算值；舊專案＝存檔時手填的那一組）；`#fr2-ant-relock` 的「↺ 跟著 BF IC」（`fr2AntRelock`）改回推算（BF IC 留在 3D 現在的排法與位置，見「BF IC 的座標以 3D 調的為準」；3D「BF IC」分頁也有同一顆鈕）。
    沒有 BF IC → 手填（跟原本一樣）、單元間距那三格藏起來、不檢查（`fr2KeyIdle`；出廠預設提示在畫橫幅時才依元件濾，`renderGlobalsBanner`）。單元間距 > 0、dummy／板邊 ≥ 0 才算（`FR2_REQ_POS／NONNEG`）。
  - **舊專案**（手填過陣列）：打開就換成推算值（當作載入時的狀態，不算未存修改）；卡片琥珀色一行「存檔時 150 × 120（按 ✂ 改回手填這一組）→ 按儲存專案寫回」
    （`fr2AntGp`＝載入時的 global_params，存檔成功後換成寫進去的那一份）。推算出來比 RF 板大 → 卡片提醒（`fit:false`），layout 照樣擋（陣列超出 RF 板）。
  - **塑膠窗＝使用者的步驟 1–3**（`Fr2Calc.layout`、`scanRects`、`capAt`；原本「陣列四周各外擴 h0·tanθ」從陣列**邊**算，偏大很多）：
    ① 天線禁置區＝陣列方框，直直往上；② 水平掃描（沿長度、範圍＝陣列長）往左右 ±(水平掃描角＋餘裕)；③ 垂直掃描（沿寬度、範圍＝陣列寬）往上下 ±(垂直掃描角＋餘裕)。
    **兩個方向的掃描軸心都是每一組（H／V 極化）的中心**（使用者確認 2026-12：「左右或上下分組都是以 BF IC 該極化的中心作為掃描角中心」；`bfPlan.gc`＝每組中心）
    → 左右分組＝水平 2 條、垂直 1 條；上下分組＝水平 1 條、垂直 2 條；不分組＝陣列中心各一條。
    掃描軸心由 `fr2ScanSet` 算成離陣列中心多少放在 `G._scan＝{ xs, zs }`（底線開頭＝不存檔；沒有 BF IC → 陣列中心一條），layout 回 `scanX／scanZ`（外殼座標）。
    - 塑膠窗＝前蓋外表面那一層（y＝h0）三者的聯集：`lay.wins`（幾塊矩形，`tidyRects` 拿掉被包住的）、`lay.win`＝外框（給只會畫矩形的地方）、`A_win`＝合起來的面積（`unionArea`）；
      十字形時文字寫「十字形」，3D 的開口用 `unionLoop`（合起來的輪廓）。前腔裡的掃描範圍同一套、取前腔頂（y＝cavF）：`lay.keeps`／`lay.keep`（外框）。
    - 窗旁鰭片的高度上限（`capAt`，計算與 3D 共用）：陣列長度範圍裡、寬度外 → 離水平掃描軸心 ÷ tan(水平) − h0；寬度範圍裡、長度外 → 離最近那一條垂直掃描軸心 ÷ tan(垂直) − h0；
      **四個角外兩個範圍都不在 → 不限**（原本取兩者的較大值）。
    - 結果：設計圖那種長條陣列、前蓋外表面離天線 ~10–20 mm 時，塑膠窗多半就是禁置區本身（掃描範圍還在方框裡）→ 前蓋可用面積比原本多、前蓋鰭片變矮。
  - 3D（`viewer3dFr2.js`）：天線單元照單元間距、置中在禁置區（外圈是板邊）；BF IC 分頁：「兩組中間多空 N 排」（`#f3d-bf-gk` → `bf.gapK`，只在推算＋分兩組時出現）、排法下拉寫每一種的陣列大小、
    kv 寫「天線禁置區（跟著 BF IC）」或「天線陣列（手填）」；前蓋開口／天線罩照 `unionLoop`（十字形不畫裙邊）；凸台落在掃描範圍的檢查讀 `lay.keeps`；小圖、PDF 每一塊窗都畫。
- **元件相對高度＝最上面那一列**（`applyBfHeightsFr2`，`recalc()` 裡 `computeAll` 之前；`bfPlanNow`＝這一次的排法，元件表與 3D 共用）。
  元件表那一格鎖定（`bfHLockHtml`）＋✂（`bfHgtUnlock` → `layout3d_fr2.hgtFree[_cid]`，改成自己填）；自己填時有「↺ 自動」（`bfHgtRelock`）。
  FR2 的元件相對高度＝距三片板子最下緣的距離（外殼座標 x − Bottom）。載入時自動帶入的高度當作載入時的狀態（不算未存修改）。
- **`layout3d_fr2`**（專案欄位，只有本工具寫、以 `_cid` 為 key；跟 FR1 的 `layout3d` 分開）：`{ bf:{ sub, wall, split:false, axis:'tb', rot90:true, rowPitch, colPitch, grid, gapK }, hgtFree:{<_cid>:true}, posW:{<_cid>:[mm|null…]}, turn:{<_cid>:[0|90…]}, posL:{<_cid>:[mm|null…]}, sink }`，
  只寫跟預設不同的；`l3fHas`／`l3fTidy`。生命週期跟 `layout3d` 同一套：`_buildProjectFields`（有才寫；全部回到預設而資料庫原本有 → `{}`）、
  `cloudLoadOne`／`handleFileLoad`／`saveProject`（匯出）、`projScreenDigest`（未存修改）；複製專案經 `_buildProjectFields` 帶著。

#### FR2 3D 模擬視圖（`viewer3dFr2.js`）⚠️ 改 FR2 3D 前先看這裡

使用者回報（2026-12，PR 2 之後）：「看不出來要如何設定誰在上誰在下」「為何 3D 渲染跟 FR1 差異那麼大，你應該要把整個 FR1 有的功能都搬過來」
→ **以 FR1 的 `viewer3d.js` 為底重寫**：引擎與介面照 FR1 整套（下面列的），建模層換成 FR2 的結構。

- **FR1 的 `viewer3d.js` 一行都不動**；FR2 是另一支 ES module，**FR2 專案打開 3D 頁時才 `import()`**（`fr2v3dLoad`，同一個 importmap），掛在 `#tab3-fr2`
  （`#tab3-3d` 藏起來）。`window.RRU3DFR2 = { update, gate, snapshot, left, resize, dbg }`；樣式限定 `.f3d`（CSS 是 FR1 的 `.r3d` 整份換名＋FR2 的幾條）、id 一律 `f3d-`。
  - 程式碼**大段照抄 FR1**（GTAO、陰影、視角方塊、正交、左旋右旋、平移、組裝／爆炸／拆機攤開的動畫、部件複選＋整組翻轉、尺寸標註、標籤（L）、剖面（模板緩衝＋依溫度上色）、
    透視、熱分佈的著色器（`rthRGB`、色階、色帶、等溫線、固定範圍）、最高溫標記、探針、全螢幕、儲存（`HOST.onSave`＝工具的 `r3dSave`）、📷、兩頁 PDF、模型樹、個別隱藏（H）、
    說明泡泡）。**FR1 那邊修了 bug 要看 FR2 這支有沒有同一段**（兩支各自獨立，不共用模組）。
  - FR1 專用、FR2 沒有的：腔體濾波器、屏蔽罩分頁、天線座、鰭片截斷、機構圖的孔與缺口、FDD 通道配對。
- 資料：`build3dDataFr2()`＝參數控制台＋`computeAllFr2`（`R.fr2`：lay、兩面散熱器（`THB`、h、η、K_FIN、鰭片）、提醒、每片板子的熱往哪一面 `sinks`）＋每列（跟 FR1 的 `build3dData` 同一組欄位：Tc、Tj、R_TIM、
  導熱方式、TIM、`face`…，＋這顆走的那一面 `sink`、`sinkOvr`）＋`bfPlanNow`（3D 不自己排 BF IC、不自己算熱）＋`edit`（`layout3d_fr2.posW／turn`）。
- **五個部件**（工具列「部件」、模型樹、PDF；由上往下）：前蓋（板＋塑膠窗開口＋鰭片：窗旁照掃描角斜切，高度上限＝`Fr2Calc.capAt`＋凸台＋TIM＋塑膠天線罩）、
  RF 板（正面＝天線單元）、Digital 板（＋元件＋板對板連接器）、PWR 板（跟 Digital 同一水平）、後殼（基板＋外框牆＋鰭片＋凸台＋TIM＋BF IC 分隔牆）。
  - 座標＝fr2Calc（x 長度、z 寬度、y 厚度：0 在 RF 板天線面、往前蓋為正；板子的 y＝`lay.ys`）；部件群組的座標＝模型座標（組裝時都在原點）。爆炸＝沿 y 拉開
    （後殼最下、Digital＋PWR 往下、RF 不動、前蓋往上）；拆機攤開＝五件沿寬度並排（前蓋翻過來內側朝上；三片板子預設「元件面（熱往的那一面）」朝上，照「板子翻面」反過來）。
  - **三片板子不同顏色**（RF 綠、Digital 藍、PWR 紅棕；`BOARD_COL`）、板面貼圖寫出「哪一片・哪一面・朝哪裡」，爆炸／透視時每片一個名稱標籤（`btags`）——
    回應使用者「看不出誰在上誰在下」。側欄「疊板」分頁：疊的順序（固定）＋平面排列（從天線面看、I/O 端朝下）＋疊層剖面（照比例，厚度方向最多放大 3 倍）。
  - 擺法（疊板／平對接、PWR 分板／合板）照 `lay`（見「排列通吃」）：合板時沒有 PWR 板、平對接時三片同一層。
  - 元件朝哪一面（`side`）：一般＝朝它走的那一面散熱器（`o.sink`／`o.dir`／`o.ySink`，見「熱往哪一面」）；導熱方式 Thermal Via／Copper Coin＝本體在板子另一面、
    熱穿過板子（同 FR1）。每顆一個凸台（殼體內面 → TIM），TIM 厚＝計算用的填縫厚度；元件（含 TIM）比腔體深 → 提醒（`tall`）；穿過另一片板子 → `cross`；熱往前蓋落在掃描範圍 → `scan`。
  - 非 BF IC 元件的位置：長度＝Bottom＋元件相對高度（超出那一片板子 → 擺在板邊、提醒）；橫向＝`posW`，沒有就在那一片板子的寬度上平均排、撞到別的元件往旁邊找空位。
  - **一列多顆（例：DDR × 4）可以逐顆擺長度位置**（使用者定義 2026-12：「高度只用最高那個，但 3D 要能切開來擺；單純只改 3D」）：`layout3d_fr2.posL[_cid]`＝每顆在 3D 的長度位置
    （距三片板子最下緣，mm；null＝跟著元件相對高度）。**只改 3D：溫度計算照元件設定的元件相對高度**（3D 的熱分佈照實際位置平移，跟 FR1 的 posL 一樣）。
    側欄展開那一列後每一顆多一格（`c-h1`，空白＝跟著、placeholder＝元件相對高度、改過標黃框）；**拖曳／方向鍵**：一列一顆＝照舊寫回元件相對高度，一列多顆＝只動這一顆的 posL
    （`commitMove`／`multiOf`；游標提示與選取列寫「3D 位置（這一顆）」）。有一顆比元件相對高度高 → 琥珀提醒（溫度偏樂觀）＋「元件相對高度改成 …」（click-to-apply，寫回元件設定）。
    ↺ 一起清掉 posL。契約測試 `tests/fr2-3d.test.js` [P]。
- **天線掃描範圍（示意）**（使用者要求 2026-12：「3D 裡也呈現天線掃描角，不能實體遮掉機台，但又能表達出掃描角」；`buildScan`／`scanVis`）：
  天線禁置區＝橘色虛線方框直直往上；水平／垂直掃描＝從每一組 H／V 極化的中心（`lay.scanX／scanZ`，跟計算同一組）往兩側 ±(掃描角＋餘裕) 的藍色半透明面（透明度 0.1、不寫深度）＋邊線，
  高到前蓋鰭片上方；標籤寫掃描角與軸心條數、禁置區大小（「標籤」鈕一起收）。掛在 `rru`（模型座標）、不屬於任何部件 → 不算進外框／對焦／陰影；`raycast` 空函式（點不到）。
  ⚠ 半透明面要排除在 GTAO 的法線／深度之外（`userData.aoSkip`，`gtao.overrideVisibility` 包一層；換顯示方式時 `applyModeTo` 也跳過它，否則熱分佈會把它換成不透明灰）：進了 AO 的話，後面是空背景的那一片會被算成很深的遮蔽、畫成黑色。
  工具列「掃描角」開關（`#f3d-t-scan`，預設開、不存檔）；拆機攤開、整組翻轉時不畫；報告用的 3D 圖與 3D PDF 不畫（拍完還原）。
- **熱分佈**：後殼／前蓋各自均溫（`THB`）＋元件相對高度 × Slope（`rootT(k, x)`，跟 `rowTemps` 同一條）、鰭片＝1D 鰭片方程式、元件＝Tc（散熱面）→ ≈Tj、TIM＝工具的熱阻鏈。
  **三片板子＝估計**（`thermField`：同一個網格三層，各自平面 k·t、整片對自己那一面散熱器一個等效熱導、RF↔Digital 在板對板那一段連在一起；固定溫度＝發熱元件底下的 Tc 或 (Tc＋Tj)/2），
  只用來上色、不改任何計算結果；參數 `TFP` 在檔案開頭，說明（圖例 i、假設 ⑥）直接讀它。剖面：九組切面（殼體兩組、天線罩、三片板子、三組元件）。
- **拖曳不必開「移動」**（使用者要求 2026-12，FR1、FR2 兩支 viewer 同一套）：點一下選取 → 按住那一顆拖＝移動（游標停在上面是 grab）；按在別的地方照舊旋轉、右鍵／Shift＋左鍵平移；
  開「移動」＝按住任何元件都能拖（照舊）。拖曳平面跟視線幾乎平行（側視、前視圖看板子的邊，`|n·視線| < DRAG_EDGE_COS` 0.25）→ 射線交點會亂跳，
  改用螢幕位移 ÷ 平面上兩個軸在螢幕上的長度換算（`dragAim`／`dragLocal`；螢幕上太短的那個軸不動）。契約測試：`tests/fr2-3d.test.js` [V]、`tests/viewer3d.test.js` [V]。
- **調整**（`hooks.onEdit` → `r3fOnEdit`）：`{bf}`＝BF IC 排法 → `layout3d_fr2.bf`；`{posW, turn, posL}`＝側欄 ◀▶／數字、拖曳、R → `layout3d_fr2.posW／turn／posL`；
  `{hgt:{<_cid>:mm}}`＝側欄的高度格、拖曳的長度 → 寫回元件設定的 `Height(mm)`（BF IC 沒按 ✂ 的不收）。然後 `recalc()`；按「💾 儲存專案」才寫進資料庫。
  BF IC 跟著天線陣列排、不能拖（「BF IC」分頁改排法）。
- **FR2 的數位 I/O**（使用者回報 2026-12：「FR2 3D 功能中 I/O 功能不見了」—— 重寫時一直沒搬；同 FR1 的「數位 I/O」分頁、同一組類型 `IO_CLASS`／`IO_TYPES` 與接頭模型）：
  - 接頭裝在**後殼**的 I/O 端端面（x＝0），屬於 REAR 部件（`REAR.userData.io`）。清單 `layout3d_fr2.io`＝`[{ id, type, pos, y? }]`：`pos`＝中心距外殼左側（從天線面看；null＝自動）、
    `y`＝中心距**下蓋內壁（基準 0）**（沒有＝自動：後腔中間、框留在後殼端牆裡）。**沒動過 → 不寫**（預設清單 `defaultIO`：SFP × 元件數量、RJ45、電源、Debug port、Signal）；
    刪光＝`[]` 要留住（`l3fOn('io')` 看是不是陣列，不看長度）；「重設」→ `onEdit({ io: null })` 拿掉 key。
  - 位置 `ioLayoutOf`：固定的（SFP 籠、手動）先放，自動的照順序等分、撞到就往旁邊找空位（先留 14 mm，擠不下縮到 6、2 mm）。
  - **SFP 光口第 k 個 ↔ 第 k 顆 SFP 籠綁在一起，以籠子為準**（⚠ 跟 FR1 相反）：橫向＝籠子的 `posW`（拖光口＝移籠子）、高度固定對齊籠子 → 多了 I/O 不改變籠子的位置，
    基座擴散（`fr2HeatSrc` 讀 posW）算出來的溫度也不變。不要改成光口決定籠子的位置。
  - 接頭的框（＋3 mm 肉厚）低過後殼基座鰭片側 → 端牆那裡補肉（併進 `LAY.bosses`，`ports`；`pks` 可能是空陣列）；框高過後殼開口 → 分頁說明「跨到前蓋」。只改 3D。
  - 操作：分頁清單（類型、橫向、高度、↑↓、✕、👁、＋新增）、3D 點選後拖曳（`portTgt`／`commitPort`，只寫有動到的方向）、方向鍵、H；標籤 `.ptag` 在 I/O 分頁或「移動」時顯示。PDF 左視圖、平面排列標接頭名稱。
- 契約測試：`tests/fr2-3d.test.js`（需要 WebGL＋`THREE_DIR`：[A] 排法與高度 [B] ✂／↺ [C] 3D 對計算 [D] BF IC 設定 [E] 存檔還原 [F] 匯出入 [G] FR1 不受影響
  [H] 工具列整套（部件複選、爆炸、攤開、翻轉、正視圖、透視、游標提示）[I] 熱分佈、剖面、PDF、全螢幕、標籤、報告用的 3D 圖 [J] 移動（posW／turn／高度寫回、存檔還原）
  [K] 參數控制台的排列（標籤、疊的順序、平面排列小圖）[L] 實際疊構與熱往哪一面（板子位置、爆炸順序、穿板／掃描範圍提醒、改走另一面、沒有熱的一面不長鰭片）
  [M] 合板／平對接／單面散熱 [N] BF IC 分組（上下各半、小圖、存檔還原、舊資料的 pol、兩列照順序各自一組與高度）
  [O] BF IC 轉 90°、列距／行距、整組離 RF 板邊＝天線陣列偏移（陣列、塑膠窗一起移；每一格的「自動／置中」鈕；舊資料轉換） [P] 一列多顆逐顆擺 3D 長度位置（posL，只改 3D）
  [Q] 天線陣列跟著 BF IC（單元間距、兩組中間多空 N 排、十字形塑膠窗的前蓋開口） [R] 天線掃描範圍示意（軸心＝每組極化中心、頂邊照掃描角、不進 AO／點不到、開關、攤開與報告不畫） [S] 陣列手填 → 3D 的「↺ 改成跟著 BF IC」（BF IC 留在原地）、固定的座標按「置中」清得掉 [W] 數位 I/O）。

#### 排列通吃＋兩面鰭片（使用者定義 2026-12，PR 5）⚠️ 改排列、連接器或 FR2 鰭片前先看這裡

使用者：「不管是哪種情況都能應付」（實際案子 Digital 比 RF 長、往 I/O 端多出 40 mm，PWR 不貼 RF 板）、「connector 通常在 RF 板的中線、選和 Digital 重疊的那個邊」、
「Digital 和 PWR 分板時通常有一邊對齊（都有 I/O），也有例外」、「PWR 和 Digital 合板怎麼弄」、「RF 和 Digital 平對接：不同厚度但有一個面是同一個面、中間用連接器、板子不重疊」、
「上蓋、下蓋各自的 air gap，製程可能不同」、「熱都往同一邊就是單面散熱，要先選走哪一條路（雙面＋疊板／雙面＋並排／單面＋疊板／單面＋並排），欄位跟著變」、「FR1 的鰭片最佳化、流阻比全部設計進 FR2」、「Cu Coin、Solder 在 FR2 拿掉」、「散熱器基板厚跟前腔／前蓋／後腔同一類」。

- **座標是單一事實來源**：`fr2_dg_x／z`＝Digital 板左下角離 RF 板左下角（從天線面看、I/O 端朝下；往上／往右為正，負＝往下／往左），計算照它、存的也是它（側欄是 hidden input）。
- **位置欄位＝一組、改了就生效**（使用者回報 2026-12：有快速擺法就不需要座標兩格、快速擺法可能讓 PWR 壓到別的板子、「沿邊對齊」看不出誰對誰 → 原本的快速擺法框＋「套用」＋座標兩格合成一組）：
  `Digital 在 RF 板哪一邊`（`#fr2rel-dg-side`）＋`跟 RF 重疊`（疊板；平對接改叫`跟 RF 間隔`，`#fr2rel-dg-amt`，可以是負的）＋`對齊哪一條邊`（`#fr2rel-dg-align`）＋`往上再移`／`往右再移`（`#fr2rel-dg-off`）＋一行座標讀值。
  - 換算一律走 `Fr2Calc.relPlace(ref, L, W, side, 伸進量, align, off)`／`relOf`（一對一，單元測試 [K]）；改任一格 → `fr2RelEdit` 算出座標 → `recalc()`；每次重算 `fr2RelRender` 照座標重新說一次。
  - **哪一邊、對齊哪一條邊只是畫面上的說法（`fr2RelUI`，不存）**：換專案（`loadGlobalsForProject` → `fr2RelReset`）重新認＝伸出最多的那一邊（`relSide`）、剛好對齊的那一條邊（`relAlign`，沒有＝下緣／左緣）；
    使用者選的那一邊只要板子還有伸出去就照舊。所以存檔**不寫** `fr2_dg_side`／`fr2_ov`／`fr2_dg_gap`／`fr2_dg_align`（舊專案的值留在 DB、只給轉換用）。
  - 選「對齊哪一條邊」＝就對齊（再移歸 0）；換到另一個方向的邊（左右 ⇄ 上下）再移也歸 0；清空重疊／再移 → 位置不動、放回原值。
  - **對齊的選項寫出誰對誰**（`fr2AlignOpts`）：在左右邊＝`Digital 下緣＝RF 下緣`／`上緣＝上緣`／`中線＝中線`；在上下方＝`左緣`／`右緣`；PWR 貼著 Digital 那一組＝`PWR 下緣＝Digital 下緣`…；再移那一格跟著寫「往上」或「往右」（`fr2OffLab`）。
  - 錯誤 key 是座標（hidden）→ 紅框標在「跟 RF 重疊／間隔」那一格、名稱寫「Digital 板位置」／「PWR 板位置」（`FR2_KEY_VIEW`／`FR2_KEY_NAME`：`markBadGlobals`、`jumpToGlobal`、`globalLabel`、出廠預設提示）。
- **整機架構下拉**（`fr2_arch`，側欄最上面；使用者要求：先選走哪一條路，欄位跟著變）＝雙面／單面散熱 × 疊板（RF 在上）／疊板（Digital 在上）／平對接，六種
  `'dual-stack'`（預設，舊資料沒有 key 也是它）／`'dual-stack-dg'`／`'dual-flat'`／`'single-stack'`／`'single-stack-dg'`／`'single-flat'`（`Fr2Calc.archOf`／`stackOf`／`coolOf`／`stackTop`）；
  底下一行 `#fr2-arch-note`（`fr2ArchNote`）只寫誰疊誰（使用者：說明精簡到「誰疊誰」）：「上 → 下：前蓋 → RF → Digital＋PWR → 後殼」。
  - **疊板／平對接**：疊板・RF 在上＝Digital 在 RF 板底下、正面在 RF 背面往下「連接器高度」；**疊板・Digital 在上**（`stackTop`＝`'dg'`，見「FR2 側欄整理」）＝Digital／PWR 在 RF 天線面前面；平對接＝同一層、**不可以重疊** → err；`fr2_flat_face`＝哪一面是同一個面：`'rear'` 背面（預設）／`'front'` 天線面；
    板厚不同時另一面不齊；板子照離基座高度擺，頂到前蓋內面 → err（殼體放不下），背面低過基座 → 3D 在基座挖凹槽。
  - **單面散熱**：三片板子的熱全部往後殼（`Fr2Calc.boardSink` 一律 `'rear'`；「熱往哪一面」三個下拉、元件表「走哪一面」欄、Excel 那一欄、前蓋鰭片與流阻比卡藏起來；
    `layout3d_fr2.sink` 的覆寫留著不刪、`fr2SinkOvr` 回 null → 切回雙面又生效）。前蓋材質 `fr2_front_mat`（`Fr2Calc.frontMat`）：`'plastic'`（預設）整片塑膠天線罩＝沒有金屬前蓋
    （前面那一件是天線罩：罩內面＝後殼開口＋前腔（罩的腔）→ 離天線 `fr2_rad_gap` 是推導值（輸入框藏起來）、前蓋厚＝`fr2_rad_t`、塑膠窗＝整個前面 `A_win＝L×W`；前腔、前蓋厚、掃描角藏起來；重量沒有金屬前蓋、天線罩＝L×W×罩厚；整機高＝後鰭片＋基板＋後腔＋RF＋離天線＋罩厚）／
    `'metal'` 金屬蓋＋塑膠窗（跟雙面一樣的窗與前腔，只是不散熱、不長鰭片）。**單面只有後殼**：天線面（前）要給天線用，熱不能從前面出去。
  - 側欄顯示／隱藏：`body.fr2-single`（`.fr2-dual-only`／`.fr2-single-only`）、`body.fr2-front-plastic`（`.fr2-fmetal-only`），目前架構用不到的參數不檢查、不列入預設提示（`fr2KeyIdle`）。
  - `rru_result` 多 `arch`、`front_mat`；3D（`isSingle`／`plasticFront`）：整片塑膠罩時不畫金屬前蓋、天線罩蓋住整個前面。
- **PWR**（`fr2_pw_mode`）：`'beside'`（預設）分板・貼著 Digital：`fr2_pw_by` 哪一邊、`fr2_pw_gap` 間隔、`fr2_pw_edge` 對齊的邊（`'start'`＝下緣（I/O 端）或左緣、`'end'`、`'center'`）、
  `fr2_pw_off` 偏移（例外時用）→ `Fr2Calc.besideRect`（＝`relPlace(Digital, …, 伸進 −間隔)`）；`'free'` 分板・**相對 RF 板定位**（存 `fr2_pw_x／z`；畫面同 Digital 那一組：
  在 RF 板哪一邊＋**跟 RF 間隔**（負＝伸進 RF 板底下）＋對齊＋再移，`#fr2rel-pw-*`；Digital 怎麼動 PWR 都留在原地 → 撞到 Digital 會擋計算、讀值寫出怎麼分開）；
  換擺法板子不跳（`fr2PwModeChange`：貼著 Digital ⇄ 相對 RF 板照現在的位置換算；現在壓在 Digital 上就用原本的設定）；`'merged'` 跟 Digital 合板＝**沒有 PWR 板**（`lay.pw`／`ys.pw`＝null；
  PWR 的元件在 Digital 板上、熱跟著 Digital 板：`Fr2Calc.boardOfCat('pwr', p)`＝`'dg'`、`sinks.pw`＝`sinks.dg`；PWR 板大小／熱往哪一面藏起來）。Digital、PWR 同一水平 → 不可以重疊（err，寫出重疊多少）。
- **板對板連接器**（`Fr2Calc.connector`／`connectorFlat` → `lay.conn`）：疊板＝RF 板跟 Digital 重疊的那一條 RF 板邊（好幾條 → 沿邊比較長的那一條），**沿邊在 RF 板的中線上**（不在重疊範圍 → 夾進來，`onMid`），
  橫跨方向在重疊那一條正中間；厚度 `y0／y1`＝RF 背面 → Digital 正面。平對接＝跨在兩片之間的縫（兩邊各吃進 `CONN_BITE` 6 mm），從對齊的那一面往外凸「連接器高度」（比那一側的腔體高 → err）。
  長、寬是示意（重疊長的一半、最多 60；寬最多 8）。沒有重疊（疊板）／沒有相對的邊（平對接）／間隔 > 20 mm → 提醒。`fr2_b2b` 側欄叫「**連接器高度**」（原「板對板高度」）。
- **平面排列小圖**（`#fr2-plan`，`fr2PlanHtml(lay, G)`）：畫 `lay.raw`（**有錯誤也畫**，重疊的地方紅色）＋連接器（黑框白邊）；底下 HTML 讀值（`#fr2-plan-rd`）：RF ↔ Digital 重疊／間隔＋連接器在哪、
  PWR ↔ Digital 間隔＋哪幾條邊對齊（`fr2AlignTxt`）、**PWR 跟 RF 板的關係一律寫**（離 RF 板幾 mm、在哪一邊／有多少在 RF 板底下）；重疊時寫出**最少往哪移多少就分開**（`fr2SepTxt`）。
  **小圖不能拖**（使用者 2026-12：不需要拖曳 → 拿掉；位置一律在欄位填）。SVG 裡沒有文字（側欄對比契約只認 HTML）。
- **舊資料轉換**（`fr2MigrateGlobals`，`loadGlobalsForProject` 裡，只改畫面、存檔才寫回）：存過 `fr2_dg_side`、沒有 `fr2_dg_x` → `Fr2Calc.presetPos`（舊的擺法，含 `fr2_pw_side`）算出座標，
  PWR＝相對 RF 板定位、疊板 → **外殼、三片板子、連接器跟原本一樣**（單元測試 [I] 逐項比對）；沒有 `fr2_rear_gap` → 兩面都用原本那一組 `Gap`／`Fin_t`／`fin_tech_selector_v2`／`Draft_Angle`。
  轉換過的 key 不列入出廠預設提示、不算未存修改。`Fr2Calc.layout` 本身對沒有座標的參數照樣照舊的快速擺法算（`legacy`、`presetPos`）。
- **兩面鰭片**：`fr2SinkP(p, k)` 把 `fr2_<k>_tech／gap／fin_t／draft` 換成 FR1 的參數名稱給 `fr2SolveSink`／`finEffective`／DRC（同一套公式）；`fr2FinOf`＝畫面、3D（`P.rear／front.gap／fin_t／tech／draft`）、
  `rru_result` 共用的規格。自訂係數（`fin_custom_emb／dc`）照舊一個製程一組、兩面共用；FR2 時兩面用到哪個製程就顯示哪個框（`fr2FinUI`）；拔模角只在那一面是 Die-casting 時出現。
- **流阻比＋最佳化**：每一面一張流阻比卡（`#fr2-ar-rear／front`）＋「找最低流阻比的 air gap」（`fr2ArFind`／`fr2ArApply`：`saGapData(G, comps, k)` 只掃那一面的 air gap、另一面不動，
  套用只改那一面）；那一面不需要鰭片／沒有熱 → 直接說不用選。敏感度分析（`renderTab4` → `saDataFr2`）：兩面各一組 ① air gap（`saGapHtml`／`saWidenHtml` 的 id 加 `-rear`／`-front`，
  ① 延伸的機殼加寬 `saWidenApply(dw, gap, k)`、整機寬 `saHousingW`）；② 熱耗、③ 環溫是單一散熱器的模型 → FR2 寫「還不支援」。
  順手修：最低流阻比低於建議下限時原本寫「仍高於建議 6.5」→ `arFindTag` 寫「低於建議 4.5（鰭片很矮）」（FR1 也用）。
- **兩面各自的安全係數**（`fr2_rear_margin`／`fr2_front_margin`，使用者定義 2026-12）：兩面各自依自己的瓶頸元件設計，瓶頸的重要性不同 ——
  例：後殼是 BF IC（接近規格會影響發射功率 → 留多一點）、前蓋是 CPU（耐溫高、不影響發射 → 同一個係數會留太多）→ 參數控制台「1. 環境與係數」在 FR2 換成
  「後殼安全係數」「前蓋安全係數」兩格（FR1 的「設計安全係數」藏起來；單面散熱時前蓋那一格藏起來、不檢查）。
  - 計算：`fr2SinkP(p, k)` 把 `fr2_<k>_margin` 換成 `Margin` 給 `fr2SolveSink`（設計負載 `TP`＝這一面的熱量 × 這一面的係數、散熱器溫度 `THB`＝環溫＋允許溫升 ÷ 這一面的係數）；
    只影響那一面的鰭片。`Total_Power`＝兩面的 `TP` 相加。說明文字一律寫哪一面的係數（`fr2SF(p, k)`：體積推導、卡片、熱源分佈）。
  - 舊 FR2 專案（只有一個 `Margin`）→ `fr2MigrateGlobals` ③ 兩面都用原本那一個（結果不變、不列入出廠預設提示、不算未存修改）。
  - ⚠ 模型假設兩面之間不互相傳熱（實機前蓋、後殼在外框接在一起，有一點熱會流到另一面）：一面的係數留得很少、跑得很熱時，另一面實際上會分到一點熱 —— 兩面的係數差很多時留意。
- 3D（`viewer3dFr2.js`）：每列 `board`（工具算的）決定放在哪一片板子；合板 → `LAY.boards.pw`＝null、PWR 部件是空的、工具列 PWR 鈕藏起來、熱場 PWR 那一層不啟用；
  平對接 → 板子的 y 照 `lay.ys`、RF↔Digital 熱不互通、連接器照 `lay.conn.y0／y1`；疊板分頁、模型樹、游標提示、PDF 的文字隨擺法變（`isFlat`／`hasPw`）。
- 契約測試：`tests/fr2.test.js` [N]（含位置欄位、PWR 相對 RF 板）／[O]（架構下拉）／[P]（兩面各自的安全係數）、`tests/fr2-calc.unit.test.js` [I]／[J]（架構）／[K]（相對定位）、`tests/fr2-3d.test.js` [M]。

#### FR1 的基座擴散（`base_spread`、`fr1Spread`）⚠️ 改 FR1 溫度鏈、元件位置或 3D 熱分佈前先看這裡

使用者決定（2026-12）：**跟 FR2 同一套算法（`Spread.solve`）、同一組選項、預設不計**。原因：PA 又小又熱，正下方比整片平均熱（內建範例 K 200 +10.8 °C、K 96 +15.1 °C），
瓶頸是 PA 時工具原本偏樂觀；瓶頸是 CPU／DDR 時幾乎沒差（FR1 跟模擬接近的原因）。

- `computeAll`（FR1）＝`computeAllFr1(p, comps, null)`；選了才走 `fr1Spread`（`Spread.fixedPoint` 疊代鰭片高 ↔ 擴散溫差，每一步都是同一支 `computeAllFr1(…, sp)`）。
  **不計＝原本的結果逐位元相同**（`tests/fr1-spread.test.js` [A]，`BASELINE_URL`）。結果在 `R.spread { on, k, bn, max, min, eff, loose, uni, nx, nz, T }`、每列 `Spread`／`SpreadCh`（逐顆）。
- **跟 FR2 不同的兩點**：
  1. **比平均冷的元件當平均算**（`Spread ≥ 0`）：η_process 是拿瓶頸元件（CPU）的 CFD 校正的，已經含有它位置的影響，再扣一次會偏樂觀 → 只會讓鰭片變高。`R.spread.T`（3D 用）同一個規則；`min` 是沒夾過的。
  2. **熱源位置**（`fr1HeatSrc`，外殼座標）照 3D 的預設排法（viewer3d.js `layout()` ③④ 的同一套：每一路正中間、同高放不下沿長度錯開、其他由板子中線往兩側排），3D 擺過的 `posW`／`posL`／`turn` 照它、SFP 照光口。
     **改 3D 的預設排法要一起改這裡**（`tests/fr1-spread-3d.test.js` 會比對兩邊的位置）。FDD 沒拆的列（3D 自動錯開）用元件相對高度，不跟 3D 錯開的位置。
     大小＝TIM 接觸面（銅塊跟板子方向）。腔體濾波器、沒有接觸面尺寸的元件、2R 散到空氣的熱＝整片均勻。元件角色用 `compRole`（3D 的 `roleOf` 就是它）。
- 側欄「鰭片幾何」底下：選了 → 「Final PA 下方 +9.9 °C」＋還沒擺位置的提醒；**不計時用鋁板 K 200 試算一次**，鰭片高差 10% 且 3 mm 以上才琥珀色提醒（`fr1SpreadUI`）。
- 敏感度分析「固定這顆散熱器」：擴散溫差跟熱耗成正比、跟環溫無關（`fx.sp`／`fx.TW0`）。3D 橫向移動元件會重算（`r3dOnEdit`）。
- 3D（viewer3d.js，同 FR2 那一套）：`spPrep` 把 `T` 做成貼圖（`SP_U`），基板、牆、鰭片（`spw` 衰減）、剖面的著色器加上它；`rootT(x, z)`／`finT(x, s, tf, z)`、`rootO`／`rootShift`（元件逐顆用工具的 `SpreadCh`）。
- 出廠預設提示不列這兩個 key；`rru_result` 多 `base_k`、`spread_dT`（不計＝null）；PDF 參數表多一列。
- 契約測試：`tests/fr1-spread.test.js`、`tests/fr1-spread-3d.test.js`（WebGL）。

#### 基座擴散熱阻（`spread.js`、`fr2Spread`；FR2）⚠️ 改 FR2 溫度鏈、基座或 3D 熱分佈前先看這裡

使用者實測（2026-12，Cygnus-V2）：BF IC 偏一邊擺，工具把基座當成整片同溫 → 需要的鰭片面積比模擬少約四分之一。FR1 是另一格選項（上一節）。
使用者選的做法：**每一面一個選項、不留空白**。

- **選項**（側欄每一面鰭片底下「基座擴散（K 越高越攤得開）」）：`fr2_{rear,front}_spread`＝`off` 不計擴散（整片同溫，**預設**；舊專案沒有 key＝這個，結果不變）／
  `dc` 壓鑄鋁 K 96／`al` 鋁板 K 200／`hp` 埋熱管 K 1500／`custom` → `fr2_{rear,front}_kb`（W/m·K；只有自訂時出現、檢查 > 0）。對照表 `FR2_SPREAD_K`。
  - **依基座怎麼做選，不是依熱擺得平不平均選**：位置照元件實際的位置算，擺得平均時擴散溫差自己就很小。K 1500 是照 Cygnus 模擬的基座溫度圖配出來的（後殼埋熱管），別的熱管配置要另外校正。
  - 選「不計」而熱源重心偏一側（`Spread.offCentre`）→ 琥珀色提醒；有元件還沒在 3D 擺橫向位置 → 也提醒（先平均排）。選了 → 一行「瓶頸元件 下方 +x °C」（`fr2SpreadUI`）。
- **模型 `Spread.solve`**（純函式）：基座＝兩面散熱的薄板，沿寬度 k·t＝K × 基座厚，沿長度再加鰭片自己的導熱；每一格的散熱依那裡的鰭片面積分（禁長區域沒有鰭片、塑膠窗沒有金屬），
  **總熱導固定＝工具的 h × η × A** → 平均溫升跟原本一樣，只多出「每顆元件底下比平均熱多少」（可以是負的）。有限差分（8 mm 格）；係數整片一樣（沒有禁長區域、塑膠窗）→ 餘弦轉換直接解（`direct`，約 0.3 ms），不一樣 → 共軛梯度（`conduct`，約 4 ms），兩條解同一組方程式。沒算：殼體側牆、輻射與板子帶走的熱 → 偏保守（前蓋選壓鑄鋁時特別明顯）。
- **溫度鏈**：列的 `Spread`＝這一列最熱的那一顆（逐顆在 `SpreadCh`）；`Allowed_dT ＝ 限溫 − 局部環溫 − 內部溫降 − Spread`（跟內部溫降同一層、不乘安全係數）→ 裕度＝允許溫升 − 散熱器溫升、溫升組成加總照舊成立
  （多一段「基座擴散」`sp`）。鰭片高與 Spread 互相影響 → `Spread.fixedPoint` 一起解；2R `'tim'` 另一面的熱也是熱源（`SpreadB`），兩面一起疊代。結果在 `R.fr2.{rear,front}.spread`。
  元件位置：BF IC 照 `bfPlanNow`，其他照元件相對高度＋3D 的 `posW`；**有 `posL` 時擴散用逐顆的位置**（高度 × 0.03 那一項照舊用元件相對高度）。改 3D 位置會重算。
- `rru_result` 的 `rear`／`front` 多 `base_k`（沒算＝沒有）、`spread_dT`（瓶頸下方比平均熱多少）。
- **3D 熱分佈**（FR1 同一套，見上一節）：`P[k].spread.T` 做成貼圖（`spPrep`，`SP_U`），基座、牆、凸台、鰭片、切面的著色器都在原本的溫度上加它（鰭片乘 `spw` 衰減）；`rootT(k,x,z)`／`finT(k,x,s,z)` 給探針、熱場、圖例用。
  元件逐顆用工具的 `SpreadCh`（`rootO`／`rootShift`）→ 最熱那一顆跟工具的 Tc 一致。沒選＝貼圖是 0 → 跟原本一樣。
- 驗證（Cygnus-V2 後殼，安全係數 1.4 不變）：不計 62.5 mm／1.27 m²；埋熱管 1500 → 82.4 mm／1.62 m²、BF IC 89.6 °C；模擬 85 mm／1.72 m²／約 89 °C。
- 契約測試：`tests/spread.unit.test.js`（解析解、守恆、格子加密）、`tests/fr2-spread.test.js`、`tests/fr2-spread-3d.test.js`（WebGL）。

#### FR2 側欄整理：分頁、X／Y、疊板誰在上、塑膠天線罩延伸、3D 圓角（使用者要求 2026-12）⚠️ 改 FR2 側欄前先看這裡

使用者一次提了 10 點（截圖）：側欄說明太長、看不出 X／Y、拖曳用不到、熱管不參與計算、兩張資訊卡多餘、t_PCB 該移除、欄位太多要分頁、天線罩要有機構結構、3D 鰭片／天線罩／外殼要有圓角。

- **整機架構**多兩種「疊板・Digital 在上」（`'dual-stack-dg'`／`'single-stack-dg'`，`Fr2Calc.stackTop`）：Digital／PWR 在 RF 天線面前面（前腔裡），背面在天線面往上「連接器高度」
  （`ys.dg＝[b2b, b2b＋t]`、連接器 `y0 0 → y1 b2b`）。Digital／PWR 板頂到前蓋內面 → err（殼體放不下）；**Digital／PWR 板蓋到天線禁置區 → err**（會擋住天線）；
  有一部分在前腔的掃描範圍 → 提醒。PWR 跟 RF 重疊時的穿板提醒照誰在上換方向。3D：爆炸順序前蓋 → Digital＋PWR → RF → 後殼、疊板分頁／模型樹／PDF 的文字照 `dgTop()`。
  說明一律一行「上 → 下：前蓋 → Digital＋PWR → RF → 後殼」（`fr2ArchNote`）；視覺化報告副標 `fr2ArchShort`（「FR2 疊板（Digital 在上）・雙面散熱」）。
- **X／Y**（從天線面看、I/O 端朝下）：**X＝左右（寬）、Y＝上下（長）** —— 板子長寬標「RF 板長 Y／寬 X」、天線陣列「陣列長 Y／寬 X」「偏移 Y／X」、再移「往上再移 Y／往右再移 X」、天線罩延伸、
  位置讀值「左下角離 RF 左下角：X …、Y … mm」、小圖的 cap「↑ Y、→ X」。程式內部的座標照舊（x＝長度、z＝寬度）。
- **側欄分頁**（`.sb-tabs`＋`.sb-tabpane`，`SB_TAB`／`sbTabsApply`／`sbTabsShow`；這次檢視、不存）：位置組＝**Digital／PWR／熱方向／邊距**（防水邊距 `#margin-rows` 在 FR2 搬進「邊距」分頁 `#fr2-margin-slot`，
  `fr2MoveMargins`，FR1 搬回「2. PCB 與機構尺寸」；同一組輸入框、同一個 key）；天線組＝**天線／天線罩**。分頁標題短（24 吋不截斷）、`title` 寫完整名稱（17 吋被截也看得到）；
  分頁裡有 `.sb-bad` → 標題亮紅點（`has-bad`）；`jumpToGlobal` 先切到欄位所在的那一頁。⚠ 測試量「看不看得到」要先切到那一頁（`tests/fr2.test.js` 的 `__visT`）。
- **拿掉**：小圖拖曳（`fr2PlanDown…`）、熱管（計算、參數、提醒、3D）、整機長寬卡 `#fr2-derive`、結果卡 `#fr2-res`（結果在視覺化報告；h 改成兩張 h 卡放流阻比上方，同 FR1）、疊的順序 `#fr2-order`（併進架構說明）、FR2 的 `t_PCB`（見「FR1／FR2 分路」的 PCB 板厚）。
- **天線欄位示意圖**（`#fr2-ant-fig`，`fr2AntFigHtml`：禁置區一角的單元、dummy、單元間距、板邊；SVG 不放文字、圖例是 HTML）。使用者問天線還需要那麼多欄位嗎：
  單元間距／dummy／板邊決定陣列大小（推算要用）、偏移在陣列跟著 BF IC 時是推導值（照 3D 的 BF IC 位置），保留當逃生口。
- **塑膠天線罩延伸**（`fr2_rad_ext_x`＝左右各、`fr2_rad_ext_y`＝上下各，mm，預設 0；「天線罩」分頁）：罩要蓋到前蓋上固定 → 比塑膠窗大。`Fr2Calc.layout`：`radome`＝塑膠窗外框往上下 ext_y、左右 ext_x（夾在外殼裡；沒有延伸＝null）、
  `A_rad`＝罩的面積（沒有延伸＝`A_win`）；**罩蓋住的前蓋不長鰭片、不算散熱面積**（`capAt` → −1；前蓋底面＝L×W − `A_rad`）。罩頂在「離天線＋罩厚」，**四面裙邊往下落到前蓋外表面**
  （`radSkirtH`＝離天線＋罩厚 − 前蓋外表面；`radSkirtA` 算進天線罩重量）；有延伸而離天線比前蓋外表面低 → 提醒（`radLow`：罩延伸出去會碰到前蓋）。整片塑膠罩（單面）沒有延伸可言。
  讀值 `#fr2-rad-read`（`renderFr2Rad`）：罩 X × Y、＝塑膠窗＋延伸、佔前蓋多少。`rru_result.radome_mm`。只有金屬前蓋時才出現（`.fr2-fmetal-only`）。
- **3D 圓角**（`layout3d_fr2.r＝{ fin, rad, base, edge }`，3D「鰭片」分頁「圓角」四格，空白＝預設 `R3D_DEF`：鰭片 0、天線罩 3、外殼 6、殼邊 0 mm；殼邊見下方「第三輪」）：鰭片兩端鰭尖的角（後殼 `finSideRound`、前蓋 `roundRun`）、
  天線罩四角、外殼（後殼基板、外框牆、前蓋板）四角。**只改 3D，不納入面積計算**（使用者定義）。`r3fOnEdit({ r3d })` → `layout3d_fr2.r`，按「儲存專案」跟著存（`L3F_KEYS` 含 `r`）。
  ⚠ 前蓋鰭片圓角後要拿掉共線的點（`roundRun` 結尾）：earcut 遇到圓角旁一長串共線點會切出面積幾乎 0 的細長三角形，鰭尖上看起來是一顆顆黑點（使用者截圖前驗證到的；拿掉之後三角形也少了 3/4）。
- **第二輪（使用者 2026-12，4 點）**：
  - **天線陣列跟著 BF IC 時，偏移 Y／X 藏起來**（`.fr2-ant-off`）：偏移＝3D「BF IC」分頁的 BF IC 位置推算出來的，卡片寫「BF IC 位置：下緣…、左緣… mm（在 3D「BF IC」分頁調）」。
    ⚠ 陣列超出 RF 板會擋計算 → 3D 打不開 → 這時偏移那一格要出現（`markBadGlobals` 看到 `fr2_ant_dx／dz` 的錯誤就加 `body.fr2-ant-off-on`），錯誤訊息指路的「偏移・寬」才找得到。
    單元間距／dummy／板邊保留（推算陣列大小要用）。陣列手填時偏移照舊出現。
  - **FR2 的第 2 節標題＝「2. 鰭片設計」**（那一節在 FR2 只剩兩面鰭片；FR1 照舊「2. PCB 與機構尺寸」，標題裡兩個 span `fr1-only`／`fr2-only`）。
  - **片數寫實際長得出來的**（使用者回報：前蓋做了禁長區域，3D 的鰭片比結果卡寫的少）：片數 `nf` 是「整個寬度排得下幾片」，面積本來就照每片實際的長度算（沒錯）；
    整片落在禁長區域（前蓋另外有塑膠窗／天線罩）裡的那幾片實際上沒有。`Fr2Calc.koFinLen` 回 `real`、`frontCaps` 回 `nFin` → FR1 `R.Fin_Count_Real`、FR2 `sk.nfReal`、
    `rru_result.fin_count_real`（`fin_count` 照舊是全寬片數）；畫面一律 `finNTxt(n, nReal)`：「22 片（全寬可排 38 片，16 片整片落在禁長區域／塑膠窗裡）」、卡片短版「22 片（全寬 38）」。
    3D 的片數同一個數（`viewer3dFr2.js` 的 `finN`；`dbg.built().frontFinsReal`＝實際畫出來的片數）。
  - **流阻比低於建議（< 4.5）＝提示、不告警**（使用者問「這種流阻比需要告警嗎」：前蓋熱少、鰭片本來就矮）：鰭片矮、間距寬，空氣好進出，散熱沒有問題，
    只是鰭片面積用得不經濟（想再縮體積可以縮小 air gap）。共用分級 `arState(ar)`（FR1、FR2 都用）：> 12 ⛔ 過高、建議範圍內 ✅ 良好、> 6.5 ⚠️ 偏高（鰭片太密太深，自然對流進不去）、
    < 4.5 ℹ 偏低（`is-low`，側欄標題色、不是告警色；tooltip 寫建議）。
- **第三輪（3D 外殼）**：
  - **外殼四角 R 大（> 約 10）時角上一塊深灰**：外框牆原本照「位置」分內外側材質（離外緣 w 以內＝外側烤漆），大 R 時外側圓角的中段落進「內側」範圍 → 塗成裸鋁。
    改成照**法線**分（朝外殼中心＝內側裸鋁；`regroup` 的分類函式多收 `nx, nz`）。
  - **殼邊 R**（`layout3d_fr2.r.edge`，3D「鰭片」分頁「殼邊 R」，預設 0）：前蓋頂面、後殼底面（鰭片那一面）外緣的稜邊倒圓角，只改 3D。
    `filletSlab`＝主體（全外形）＋內縮 re 的薄層＋圓角帶（四分之一圓剖面沿外形掃一圈、封閉實體，`filletRim`；三塊不重疊 → 剖面的模板緩衝照樣對）；
    `edgeR`：不比外殼四角 R 大（圓角要沿著角走）、不超過板厚 − 0.5。`what`＝`fedge`／`redge`。
- 契約測試：`tests/fr2.test.js` [B]／[E]／[T]、`tests/fr2-calc.unit.test.js` [S]、`tests/fr2-3d.test.js`（沒有熱管、疊的順序）；第二輪見 `tests/fr2.test.js` [T] 後半、`tests/fr2-calc.unit.test.js` [T]。

### 整機長寬：防水邊距的方向（`rruFootprint`）

```
長 L = L_pcb + Top  + Bottom
寬 W = W_pcb + Left + Right
```

- **單一事實來源是 `rruFootprint(p)`**：`computeAll` 與參數控制台「PCB 板離外殼邊距」底下的即時算式
  （`renderDimDerive`，每次 `recalc()` 更新）都走它，不要在別處再寫一次加法。
- 方向依據：鰭片沿「長」延伸（每片鰭片長＝L，片數由 W 決定：`calcFinCount(WH,…)`，3D 視圖也是
  鰭片沿 x＝Length），自然對流時鰭片必須垂直 → **L 是吊掛後的上下方向** → Top/Bottom 是長度方向兩端，
  Left/Right 是寬度方向兩側。Bottom 通常較大（底部留接頭／防水）。
- ⚠ 原本寫成 `L+Left+Right`、`W+Top+Bottom`（平面圖「圖面上下」的習慣），與鰭片方向對不起來：
  使用者 PCB 500×385、邊距 8/11/8/8 算出 516×404（應為 519×401）。配反時 Bottom 多出來的 mm 被加到寬度
  → 可能多排一片鰭片 → 鰭片高與體積**偏樂觀**。修正後備份裡 5 個專案：長 +3、寬 −3；
  少一片鰭片的 3 個專案體積 +1.5～1.7%，鰭片數不變的 2 個 −0.7～−0.8%。
- PDF「Geometry」表列出邊距（T/B 加在長、L/R 加在寬），報告上的 L/W 才對得回來源。
- 契約測試：`tests/dimensions.test.js`（四個邊距都不同的值才分辨得出配對）。

### 視覺風格：方案 C「Thermal Spectrum」（與 AI-Thermal 同一套）⚠️ 改色／改頂列前先看這裡

2026-11 使用者看過三個方案的預覽後選定（A 台達藍圖斜切風／B 深色機房風／C）。樣式集中在 `index.html` `<style>` 最後的
`/* ▣V4-BEGIN */ … /* ▣V4-END */`，色票在該區塊開頭的 `:root`。**以下取代**本文件其他地方對「青藍漸層 header」「深色參數控制台」
「半透明深色托盤」的描述（那些段落保留作為歷史脈絡，衝突時以本節為準）。

- **識別**：頁面最上方一條 4px 的熱影像色帶（`--heat`，`body::before`，固定）；品牌方塊用同一條漸層。主色台達藍 `#0079c8`
  （近似值，不是官方色號）。不放台達商標圖形。
- **頂列**（`.header`）：白底、兩排共約 100px（原本約 200px 高的漸層大標題）。第一排 `.hdr-topbar`（版本徽章｜專案名稱｜資料庫與帳號鈕，
  **不再是 absolute**，是 header 裡的一列 flex）；第二排＝品牌＋專案工具列。`position:sticky; top:-40px` → 捲動時第一排捲走、
  **第二排（儲存／載入／資料庫保護）固定在頂端**。DOM 與 `hdrFit()` 的逐級收合不變。
  - ⚠ sticky＋z-index 讓頂列自成一個堆疊層，而專案列表、3D 頁的解鎖密碼等對話框的 DOM 在 `.header` 裡 →
    `.header:has(.cloud-modal-overlay.active){z-index:3200}`，否則會被全螢幕的 3D 檢視器（3000）蓋住（`tests/viewer3d.test.js` [N]）。
  - 專案工具列：外框膠囊鈕，**「儲存專案」是唯一的深色實心鈕**；三組用細線分隔。專案名稱在白底上是深色字（對比遠高於原本）。
- **參數控制台是深台達藍底**（`--sb-bg:#0d2a45`；使用者回報白底過亮、淺色小字看不清楚）；標題列照舊 sticky（`top:-24px`＝側欄上內距）。
  - 側欄的色票集中在 `--sb-*`（文字 `--sb-text`／標籤 `--sb-label`／說明 `--sb-hint`／區段標題 `--sb-title`／副標 `--sb-sub`／狀態 `--sb-ok`·`--sb-warn`·`--sb-bad`）。
    **側欄裡不可再寫行內的 `color`／`background`**（原本很多小字的顏色是為舊底色寫的行內樣式 → 換底色就看不見）；
    流阻比卡的狀態色由 class 決定（`#ar-display.is-ok／is-poor／is-bad`，recalc 切換），h 值偏低是 `.h-val.is-low`。
  - **預設寬度 227px（原本 340 的 2/3，使用者要求）、可拖到 200–560**（`SIDEBAR_DEFAULT`／`SIDEBAR_MIN`；localStorage key 換成
    `rru.sidebarWidth.v2`，舊的寬度偏好不沿用 → 每個人都先看到新的預設）。排列是**每個參數一列：標籤在左、輸入框在右（固定 72px）**：
    `.section-body` 是兩欄 grid，`.row2`（原本兩個參數並排）用 `display:contents` 攤平；副標題（`label.sb-sub`）、整列的標籤（`label.sb-full`）、
    卡片、說明、下拉、按鈕佔滿一列。`.fin-custom-fields`、`#diecast-params` 用同一組欄寬。**新增參數照 `<label>…</label><input type="number">` 相鄰寫**
    （或包在 `.row2 > div` 裡）就會自動對齊；標籤要短到一行放得下（變數名、完整說明放 `title`），不要放 emoji。
  - 說明小字縮到一行（使用者要求）：`.via-k-hint`「抓不到逐顆 K_eff 時才用這兩個值」、`.tim-lib-hint`「唯讀檢視；修改請到 AI-Thermal」、
    完整說明在各自的 `title`。讀值卡片：h（`#h-display`：標題／數值／h_conv＋h_rad／η_fin）、
    流阻比。
  - 契約測試：`tests/sidebar-contrast.test.js`（每一個看得到的文字／輸入框／placeholder 對實際底色 ≥ 4.5:1、字 ≥ 11px，Embedded／Die-casting／
    流阻比三種狀態；[F] 窄版排列：輸入框左右緣對齊、標籤一行、沒有截斷、200px 也成立）。
- **卡片不畫左側色條**（使用者：太像 AI 的樣板）：提示／警告／說明框一律四邊同粗細的 1px 框線＋淡底色（`.alert-*`、`.power-summary`、`.calc-gate`、
  `.ls-note`、`.stale-note`、`.tim-migrate`、`.thick-migrate`、`.lock-modal-info`、登入頁 `.info-card`、3D 的 `.asm .q`、工具說明視窗的 `.info-card`）。
  例外只有**欄位**上的藍色左邊（`.derived-src`／`.rjc-ref`／`.via-k-eff`＝「AI-Thermal 推導值」的標記，不是卡片）。
- **分頁**：白色膠囊容器，作用中＝實心台達藍。元件分類頁籤作用中整顆塗滿分類色：RF 藍 `#0f6fc6`／Digital 紫 `#5b3fc4`／PWR 橘 `#c05a12`
  （與 AI-Thermal 同一組；紅色保留給錯誤）。
- **表頭仍是深底白字**（`--th-bg` 換成深墨色 `#0f1b2d`、底線青色；`tests/header-toolbar.test.js` 的對比契約不變）。
- 數字用等寬字 JetBrains Mono（Google Fonts，載不到退回 Cascadia Mono／Consolas）。匯出 Excel 鈕統一成外框膠囊鈕。
- 3D 檢視器（`.r3d`）、詳細分析的裕度分級色（`MARGIN_LEVELS`）、視覺化報告的分類色（`VR_CATS`）沒有改。

### 表頭色票與專案工具列（改色／改高度前先看這裡）

兩處刻意抽成 `:root` 的共用值，改一次三個地方一起動：

| 變數 | 用途 |
|---|---|
| `--th-bg` / `--th-bg2` / `--th-fg` / `--th-accent` | 表頭深藍底＋白字＋青色底線，`.comp-table th`、`.detail-table th`、`.tim-lib-modal th` 共用 |
| `--io-h` | 專案工具列所有控制項（按鈕／保護標籤）的統一高度 |

- **表頭不可回到淺灰底**（原本 `#f1f5f9` ＋ `#475569` 與白色表身糊成一片）。深底白字的文字對比
  ≥ 7、與表身對比 ≥ 4.5，這是 `tests/header-toolbar.test.js` 的契約。
- **工具列是「半透明深色托盤 ＋ 白底深字實心按鈕」**：原本白字透明底在青藍漸層 header 上
  對比不足、按鈕整個融進背景。⚠ 不要再把按鈕改回 `background:transparent` ＋ `color:#fff`。
  「儲存專案」是唯一的深色實心鈕（主要動作＝寫回共用資料庫），其餘維持白底。
- 順序固定為 **匯入／匯出 ｜ 儲存／載入／複製 ｜ 資料庫保護**，三組用留白分隔
  （不用豎線：換行時會單獨留一根在行尾）。窄螢幕靠 `flex-wrap` 整組換行。
- **工具列靠右**（`.project-io{margin-left:auto}`）：`.header` 是 `space-between`，同一行時
  本來就靠右，但換行後整組會掉到「自己那一行的最左邊」。專案名稱欄位移除後要讓按鈕
  往右補上空出來的位置，兩種情況都要靠右才一致（`tests/header-toolbar.test.js` 的契約：
  右緣貼齊 header 內距、左邊必須空出位置）。
- 隱藏的 `#fileInput` 放在 `.project-io` **外面**，不然它會卡在兩組中間破壞間距。

### 元件清單欄寬（改欄位或欄寬前先看這裡）

使用者回報（24 吋螢幕）：元件名稱、E-Pad「20.57」、導熱方式底下「AI-Thermal「Thermal Via …」被儲存格吃掉。原因是數字欄的
表頭一行寫完（「元件相對高度 (mm)」）把欄撐到 130～150px，輸入框卻只有 50%（扣掉上下箭頭只剩約 20px）；說明文字固定 150px＋省略號。

- **表頭分兩行**（`COL_HEAD`／`compThHtml`）：第二行是單位（`.th-u`）；合起來的文字（空白相接）＝ `COL_LABELS`（Rjc 例外，表頭多一個「(°C/W)」）。
  `COL_LABELS` 不放 HTML（缺值清單、Excel 欄名也用它）。
- **數字欄的輸入框固定 68px**（數量 52px；原本 76px），不用百分比：上下箭頭收掉（`appearance:textfield`，鍵盤 ↑↓ 照樣可以加減）
  → 放得下 6 位數字（72.688）＋左側藍邊。
- **欄寬（2026-11 使用者要求重新分配，24 吋實測）**：每一欄都給建議寬度（數量 64、功耗 84、高度 106、E-Pad 80、板厚 86、導熱方式 262、限溫 112、Rjc 84、介面材料 250、操作 64；名稱＝最長名稱以粗體實際量，150～320）→ 表格比內容寬時多出來的寬度**依比例分給每一欄**（原本數字欄 `width:1%`、名稱固定寬，多的全給導熱方式與介面材料，看起來太寬、名稱反而擠）。導熱方式 262 是讓「通用值 K_Via 30 W/m·K · 還沒有這顆的 via 設計」在 24 吋一行放得下。實測（參數控制台展開）：1920 列高 64px、名稱不換行；1536／1366 沒有橫向捲動。以下一條是改之前的描述。
- **欄寬分配**：數字欄與操作欄 `width:1%`（收到內容寬）；元件名稱是**固定寬度**＝這一頁最長的名稱實際量出來（`compNameColW`，canvas
  `measureText`，下限 140、上限 300；超過上限看輸入框的 `title`）—— 寫成固定寬度是因為底下「↩ 參照自 … 解除參照」很長，只給下限的話
  自動版面會把多出來的寬度分給名稱欄、反而擠到說明文字。多出來的寬度只分給**導熱方式、介面材料**兩欄（依說明文字長度）。
  導熱方式下限 200px（窄螢幕時原因說明剛好兩行）；兩欄的下拉 `max-width:170px`（欄位變寬是為了說明文字）。
- **說明文字不截斷、以「段」換行**：`viaKSegHtml`（原因說明在 」：） 後切段）、`timSrcSegHtml`（「← 型號」／型號名稱）每段 `inline-block`
  → 放不下就整段換到下一行，不會從「計算」或型號中間斷開。不要再加 `max-width`＋`text-overflow:ellipsis`。
- 實測（FDD 專案資料）：24 吋（1920，參數控制台展開）表格 1513px 完全放得下、沒有任何截斷；17 吋筆電 125%（1536×730）參數控制台展開時
  表格 1367px（原本 1385px）仍需橫向捲動、但沒有截斷，收合參數控制台就放得下。
- **列高**（使用者要求壓低）：導熱方式／介面材料底下的說明改成跟著標籤走的行內文字（`.via-k-src`／`.tim-note-src` `display:inline`），
  通用值的原因只顯示後半（`viaWhyShort`：拿掉開頭的「AI-Thermal「Thermal Via 計算」」，完整文字在 tooltip）；表格容器 ≥ 1400px（`@container comptbl`）
  時限溫＋限溫對象並排、介面材料的類型＋型號並排。實測：24 吋 64～81px（原本 79～100）；17 吋（1536）參數控制台展開時表格 1262px **不再需要橫向捲動**
  （側欄縮窄之後），列高 80～117px。
- 契約測試：`tests/comp-table-layout.test.js` [E]（canvas 量每一格的字寬對輸入框可用寬度）。

### header 頂排：版本徽章 ─ 專案名稱 ─ 右側按鈕

原本三塊各自 `position:absolute`（徽章 `left:30px`、右側按鈕群 `right:16px`），中間那段沒人管。
現在包成一條 flex `.hdr-topbar`（`left:30px; right:16px; top:12px`）：

| 區塊 | flex 行為 |
|---|---|
| `#version-badge` | `flex-shrink:0`（CI 戳完版本後約 230px 寬，本機只有 60px —— 量位置時要自己塞長字串）|
| `.hdr-name-slot` | `flex:1 1 auto; min-width:0` → 吃掉中間剩餘空間並置中；**只有它會縮** |
| `.hdr-right` | `flex-shrink:0` |

⚠ **不可加 `flex-wrap:wrap`**：flex 是「先分行、後壓縮」，加了會變成名稱還沒縮、右側按鈕
就先掉到第二行蓋到標題。目前的設計是空間不夠時名稱縮到 ellipsis，兩端永遠不重疊。

**登入後右側按鈕群放不下 → `hdrFit()` 逐級收合**（`hdr-c1`／`hdr-c2` 掛在 `.header` 上）：登入後右側是
「工具說明、SharePoint｜姓名、離線、登出、email、備份、還原、管理」約 930px，17 吋筆電＋參數控制台展開時遠超過頂排寬度，
而 `.header` 是 overflow 裁切 → 原本**最右邊的備份／還原整個看不到**（`tests/header-toolbar.test.js` 只量沒登入的狀態，量不到）。
- **email 一律不顯示**（使用者要求 2026-12：`#sp-user-info` 永遠藏著；email 寫在 `#db-banner-text` 的 `title`）。
- 先試完整標籤；名稱區 < `HDR_NAME_MIN`（180px）或右側超出 header → `hdr-c1`：
  按鈕換短標籤（每顆按鈕裡 `.hb-f` 完整／`.hb-s` 短標籤兩個 span）；還放不下 → `hdr-c2`：按鈕只留圖示、姓名截斷（160px）。
  每顆按鈕都有 `aria-label`／`title` 寫全名（只剩圖示時讀得到）。名稱區 `overflow:hidden`（再窄也不會把「專案名稱」字樣蓋到按鈕底下）。
- 觸發：`ResizeObserver` 看頂排、右側按鈕群、版本徽章（換寬度、收合參數控制台、登入／登出、切離線、CI 戳版本號），
  下一格畫面才重算（`requestAnimationFrame`，重算後尺寸不變就不會再觸發）。⚠ 新增 header 按鈕要照同一個格式包 `.hb-f`／`.hb-s` 並給 `aria-label`。
- 實測（參數控制台展開、CI 版本號、長姓名／email）：1920 完整標籤、1600 `c1`、1280～1440 `c2`，五種寬度都沒有按鈕被裁掉；
  契約測試 `tests/admin-panel.test.js` [J]。

### 專案名稱：狀態不是欄位（`#cloudProjectName` 已移除）

工具列上的專案名稱輸入框已拿掉，改成頂排的**純文字顯示**（`#projNameBox` / `#projNameText`）：

- **單一事實來源是 `currentProjectName`**，讀寫一律走 `projectNameGet()` / `projectNameSet()`
  （`projectNameSet` 同時更新畫面與 tooltip）。不要再從 DOM 讀專案名稱。
- 會動到它的地方：`cloudLoadOne`（`d.project_name || docId` —— 常駐顯示，**不可留上一個專案的
  殘值**）、`confirmCopyProject`、`cloudDeleteOne`（刪到目前這個就清空）、`cloudSaveProject`、
  `saveProject`（匯出檔名，JSON 也帶 `project_name`）、`handleFileLoad`、PDF 報告標題。
- **沒命名時按「💾 儲存專案」會當場 `promptProjectName()` 問一次**，取消就靜靜退出（不寫入、
  不噴警告）。欄位拿掉後 `promptProjectName()` 是唯一的手動輸入口 → ✏️ 必須常駐可見
  （不可只在 hover 才出現），點文字即可改名。
- **文字不可有外框／底色**（使用者明確要求），顏色必須是**深色**：header 是青藍漸層，
  名稱所在位置實測背景為 `rgb(0,161,231)`，白字只有 **2.90:1**，深藍 `#062a46` 有 **5.08:1**。
  測試是截 1×1 的圖讀真實像素再算對比（拿漸層端點算會失真：兩端分別是 3.4:1 與 9.3:1）。

### 專案身分：存檔寫回「載入時的 id」（`currentProjectId`）

⚠ **不可再由名稱推 docId 來存檔**。AI-Thermal 建專案時 id 與名稱分開輸入，改名也刻意只改
`project_name`、不動 id（id 是規格書／標註圖／三個頁籤選單的錨點）。原本本工具每次存檔都由名稱推
docId → id≠名稱的專案每存一次就多一份分身、原專案永遠收不到修改（備份裡 8 個專案有 3 個是這樣：
`CB-GN-HB-2X2M-2B`、`tedus`、`RRU_5G`）。

- 身分一律走 `projectIdentitySet(id, name)`：`cloudLoadOne` → 載入的 id；`cloudSaveProject` 成功 →
  寫入的 id；`confirmCopyProject` → 複本的 id；`handleFileLoad`（匯入本機檔）→ **`null`**
  （未儲存的新專案，存檔才不會蓋掉前一個開著的雲端專案）；`cloudDeleteOne` 刪到目前的 → `null`。
- `cloudSaveProject`：有 id → 寫回同一個 id（**不再跳「已存在，確定要覆蓋？」**，那是同一個專案）；
  沒有 id（新專案）→ 才 `projectDocIdFromName(name)`，撞到既有專案時確認訊息寫出**對方的名稱**。
- **改名＝只改 `project_name`**（✏️ 改名後存檔，id 不變）；要另存一份用「📋 複製專案」。
- **名稱不可與其他專案重複**（`projectNameTakenBy`，不分大小寫；與 AI-Thermal 改名規則同一條：
  規格書路徑 `SPEC/<專案名>/`，同名會共用資料夾）。只在「新專案」或「改了名」時檢查，
  既有的重名資料不會因此存不了檔。
- `cloudLoadOne` 對 `getDoc` 的結果**深拷貝**（原本 `getDoc` 回傳 DB 快取的活參照；直接編輯的話，
  載入時的轉型與畫面上的試改會在釋放編輯鎖——整份快取寫回——時被寫進共用 DB）。
  `_buildProjectFields` 寫出去的元件也深拷貝（反方向同理）。現在兩個後端的 `getDoc` 本身就回複本、
  寫入也存複本（見下方「存檔三方合併」），這兩處深拷貝保留當作第二道保險。
- 載入時**缺哪一類元件就是空陣列**，不可沿用上一個專案的元件。
- 規格書是「檔案參照」：**複製專案**與 **📋 複製元件**都用 `specMarkFromIfUnset` 逐份標 `_from`
  （單一物件與陣列兩種形狀都要；已經有 `_from` 的保留原本的來源），AI-Thermal 刪除或取代複本的規格書
  時才不會把來源的實體檔一起刪掉。複製專案成功後畫面上的元件也要標（它們從此代表複本）。
- 契約測試：`tests/project-load.test.js`。

### 參數控制台：換專案先退回出廠預設（`loadGlobalsForProject`）

⚠ 原本只覆寫「專案有存的 key」，有輸入框的參數會沿用上一個專案留在畫面上的值、存檔時還寫進本專案
（AI-Thermal 建的專案沒有 `global_params` → 34 個參數全部沿用前一個看過的專案；其餘專案都沒存過
`K_Coin`，也一樣沿用）。

- 載入／匯入：`clearGlobalsWithoutInputs()` → **所有 `PROJECT_GLOBAL_KEYS`＋`fin_tech_selector_v2`
  先退回 `DEFAULT_CONFIG.global_params`** → 再套專案存過的值 → `syncGlobalsToInputs` 同步所有輸入框
  （勾選框用 `checked`、自訂鰭片係數走 `applyFinCustomUI`）。
- 參數控制台**允許**出廠預設（這是使用者同意的地方），但要看得出哪些是預設：Tab0 藍色橫幅
  （`#globals-default-banner`）列出「專案沒存過、採用出廠預設」的參數；完全沒有 `global_params` 時
  直接寫「參數控制台全部是出廠預設值」。
- `migrateThickGlobals` 從元件推不出銅塊厚度時改用**出廠預設**（`Coin_T_Setting` 2.5），
  不再給 0（0 會讓所有 Coin 元件 `R_int = 0`，偏樂觀）。Thermal Via 的板厚沒有出廠預設（一律用 AI-Thermal 的）。

### 存檔三方合併（`compMerge.js`）⚠️ 兩個 repo 共用同一份

兩個工具存檔時都會把整份元件清單（`rf_data`／`digital_data`／`pwr_data`）用自己畫面上的副本寫回。
直接寫回 → 對方在我們**載入之後**存的修改被整批蓋掉。標準流程就會踩到：5G-RRU 開著專案 →
到 AI-Thermal 補 θJC 存檔 → 回 5G-RRU 補高度再存 → θJC、導熱方式、E-Pad、規格書全被蓋回舊值。

- **`compMerge.js`（＋`tests/comp-merge.unit.test.js`）在兩個 repo 內容逐字相同**，改一邊就同步另一邊。
- 三方比對：`projBase`（載入時的快照）／畫面（我的）／寫入當下資料庫的最新內容（對方的）。
  逐顆元件、逐欄：我沒改 → 用資料庫的；只有我改 → 用我的；兩邊改得一樣 → 照用；
  **兩邊改得不一樣 → 存檔前跳衝突視窗**（`CompMerge.showConflictDialog`，列出元件、欄位、兩邊的值與
  載入時的值，每一列選「用我的／用資料庫的」，全部選完才能存；取消 → 不寫入、畫面不動）。
- 相依欄位整組比對（`GROUPS`）：E-Pad 長／寬／`_pad_from`、`R_jc`／`_rjc_from`、`Board_Type`／`_bt_from`、
  `TIM_Type`／`TIM_Model`、`Limit(C)`／`Limit_Ref` —— 不會拼出兩邊都沒有過的組合（例：我的長＋對方的寬、
  對方的限溫數字＋我的限溫對象）。`_limit_ok`（確認標記）刻意**不**綁進限溫那組：它記的是「確認的值」，
  數字被對方改掉時標記自然對不上、照樣提醒，不需要為它跳衝突。
- `compMerge.js` 也放了幾個**共用元件語意**函式（`limitRef`／`limitSuspect`，見「限溫對象」一節；快選參照的 `refOrigin`／`refTidy`，見「快選參照」）：
  兩個工具的畫面與計算必須判斷一致，放在這份逐字相同的檔案裡才不會各寫一份。
- **推導欄位不比對**（`MERGE_DERIVED = ['Thick(mm)', '_renamed_from']`，`derivedKeys`）：板厚每次 recalc 都由參數控制台帶入，
  若列入比對，載入時自動帶入的板厚會被當成「我改過這顆」→ 對方刪掉那顆元件時變成假衝突。
  合併後由 `thickApplyToFields` 重新帶入。改名標記 `_renamed_from` 在寫入時由 `renameMarksApply` 重新決定（見下節）。
- 型別差異不算修改（`normalizeComp`：`"5.2"` 與 `5.2` 相同、`''` 等於沒有 key）。
- 專案名稱也三方比對（`MERGE_SCALARS = ['project_name']`）：AI-Thermal 改了名、本工具沒改 → 保留新名稱。
- 元件配對用 **`_cid`（元件 id）**：載入時 `CompMerge.ensureProjectCids` 補發（快照與畫面同一份 id）、
  `addComp`／快選／📋 複製都給**新的** id、存檔一律寫出；舊資料沒有 id 時退回用名稱配對，
  資料庫已有的 id 優先沿用。`_cid` 是底線開頭的內部欄位，**不列入 carry 白名單**。
- 寫入時機：`dbAdapter.updateDoc('projects', id, (cur) => fields)` —— **fields 可以是函式**，後端在
  「寫入當下的最新內容」上呼叫（412 重讀後會重算）；函式裡有未決定的衝突就丟 `CompMerge.MergePending`，
  `CompMerge.saveWithMerge` 接到後開視窗、帶著選擇重試。後端規則：**先算完才動快取**（算的途中丟例外 →
  快取不變、不寫入）。本機檔模式沒有 If-Match → 寫入前比對 `version`、衝突就在最新內容上重算（見「本機檔／離線資料庫的樂觀並發」），
  存檔前也先 `dbAdapter.refresh()`（`fileDb.refresh`）把最新內容讀進來給合併用。
- 不合併的情況：新專案、覆蓋別的專案、原專案已被刪除要重建 → 以畫面為準（沒有「載入時」可以比）。
- **參數控制台（`global_params`）與 3D 調整（`layout3d`／`layout3d_fr2`）也三方比對**（`mergeParams`，在同一個 fields 函式裡）：原本整包用畫面上的值寫回，
  別人在我們載入之後改的環溫、尺寸、3D 位置被默默蓋掉。每一格：資料庫沒變 → 用我的；資料庫變了、我沒動 → 用資料庫的；兩邊都動又不一樣 → 併進同一個衝突視窗
  （`kind:'scalar'`，key `gp|<參數>`／`l3d|<key>`；3D 調整整組比）。「資料庫有沒有變」跟 `projBase`（載入時的資料庫）比、
  「我有沒有動」跟 `projCleanP`（載入完的**畫面**，`markProjectClean` 記）比 —— 舊專案載入時會補出廠預設、換算舊參數，那不算我改的，也不可拿資料庫的舊值蓋回來。
  用了資料庫的值 → `adoptWrittenProject(…, true)` 連輸入框一起換。陣列推算的 `fr2_ant_L／W` 不比。
- **`rru_result` 對得上合併後的元件**：它在合併之前就算好了 → 存完、畫面換好之後重算一次，不一樣才補寫（例：AI-Thermal 剛改過功耗）。
- **換專案、匯入前有未存修改 → 先問**（`guardUnsaved`，只守在專案列表與匯入鈕；`cloudLoadOne` 本身不問，程式內部的重新載入照舊）。
- 載入、儲存成功而且沒有別的要讀 → 下方提示（`CompMerge.toast`），不跳對話框；有合併、缺值、失效參照之類才用 `alert`（3D 頁儲存照舊收進 `r3dToast`）。
- 契約測試：`tests/save-params-merge.test.js`。
- 存檔成功 → `adoptWrittenProject`：畫面換成實際寫入的內容（含併入的對方修改）、當作新快照；
  alert 附一行「已合併：併入資料庫最新的 N 項修改…」（`CompMerge.summaryText`）。
- **切回分頁自動檢查**（`visibilitychange`／`focus` → `checkProjectFreshness`，15 秒節流、存檔中或衝突視窗
  開著時不做）：資料庫裡這個專案（元件清單＋名稱＋`global_params`）跟快照不同時 ——
  畫面沒有未存修改（`projectIsDirty`，比 `markProjectClean` 當時的畫面指紋）→ 靜默重新載入並跳一行提示；
  有未存修改 → 不動畫面，Tab0 跳**琥珀色**提示（`#stale-banner`，提醒不是錯誤）與「放棄我的修改，重新載入」鈕。
- **兩個後端的 `getDoc` 回複本、`setDoc`／`updateDoc` 存複本**：不可再讓畫面持有 DB 快取的活參照。
  （`getCollection` 仍回快取本身，呼叫端只能讀。）
- 契約測試：`tests/merge-save.test.js`（整合）、`tests/comp-merge.unit.test.js`（純邏輯）。

### 元件改名：`_renamed_from`（讓 AI-Thermal 把以名稱當 key 的資料搬過去）

> ⚠ **2026-11 起元件名稱唯讀**（見「元件表唯讀」）：5G-RRU 畫面上已經改不了名稱，存檔時名稱一律用資料庫的值 → `renameMarksApply` 實際上不會再標出 `_renamed_from`。
> 以下保留作為機制說明（函式還在；AI-Thermal 讀標記的那一半照舊）。契約測試 `tests/merge-save.test.js` [I] 改成驗「不改名、不標」。

AI-Thermal 有好幾份資料用「元件名稱」當 key：TH/ME 頁的 `thermal_specs`／`hidden_components`、Tab3 的
`validation_data`／`vd_hidden_components`、Tab1 標註的 `componentRef`。本工具**不碰這些資料**，所以在這裡改元件名稱，
那些資料會變孤兒（AI-Thermal 的 TH/ME 頁那一列變空白、推導不出導熱方式／E-Pad → 回到本工具變必填紅框）。

- 存檔時 `renameMarksApply(fields, cur, base)`：比對**資料庫最新內容**裡同一顆元件（`_cid`；舊資料還沒有 id 時用
  載入時快照裡的名稱對）的那些資料「掛在哪個名稱底下」（它的 `_renamed_from`，沒有就是它的名稱）：
  跟這次要寫的名稱不同 → 標 `_renamed_from = 那個名稱`；相同 → 不標（刪 key）。
  結果：沒改名不標、改回原名不標、連改兩次仍指向最早的名稱、AI-Thermal 已經搬過（清掉標記）之後再改名 → 指向搬過去的名稱。
- ⚠ **一定要在寫入當下拿資料庫最新內容算，不可在改名當下標**：AI-Thermal 可能在我們載入之後已經搬過一次，
  畫面上的舊標記會指向一個已經不存在的名稱。
- 沒有可以對照的資料庫內容 → **一律不標**：新專案、覆蓋別的專案、重建已刪除的專案、「複製專案」（新文件沒有
  AI-Thermal 的資料，畫面上的標記也一起清掉）；「📋 複製元件」的複本是新的一顆，也不帶標記。
- AI-Thermal 讀到標記：載入時先搬它畫面上那一份，存檔時在最新內容上搬好所有資料，**同一次寫入裡清掉標記**。
  本工具只寫、不讀這個標記（除了下一次存檔時重新計算）。
- `_renamed_from` 是底線開頭的內部欄位：不列入 carry 白名單、合併時不比對（`MERGE_DERIVED`）。
- 契約測試：`tests/merge-save.test.js` [I]；AI-Thermal 端 `tests/merge-save.test.js` [K]。

### SharePoint 讀寫防護（`graphDb.js`）

- `_graphGet`：`cache:'no-store'`＋`Cache-Control: no-cache`（不可讀到瀏覽器快取的舊檔）；逾時 30 秒；
  逾時／斷線／429／5xx 自動重試 2 次，其他 4xx 直接丟出。`_graphPut` 逾時 90 秒。
- `_withOptimisticWrite`：除了 412，逾時／斷線／429／5xx 也重讀後重試（帶 If-Match，若其實已寫成功會
  得到 412 再重讀，不會蓋掉任何人的寫入）。
- `_readFile`：metadata 多取 `size`。**本 session 第一次讀檔就讀到空內容、但檔案大小不是 0（或拿不到大小）→
  唯讀保護**，不可 bootstrap 空骨架（否則下一次寫入就把整份共用 DB 抹掉）；真的是 0 bytes 才建立空骨架。
- **每次寫入都遞增 `version`**（`Math.max(Date.now(), currentVersion + 1)`，PUT 成功才提交 `currentVersion`）——
  與 AI-Thermal 同一套。原本本工具不遞增 → AI-Thermal 的「防版本回退」與本機檔模式的版本比對都看不出本工具寫過檔。
- **防版本回退**（`_readFile(opts)`）：SharePoint 剛寫完就重讀偶爾會回寫入前的舊內容（read-after-write 延遲）。
  讀到的 `version` 比手上的舊 → **不採用，eTag 也保留舊的**（換成新 eTag 的話，下一次寫入的 If-Match 會對上，
  把舊快取整檔寫回）→ 下一次寫入得到 412 → 以磁碟為準重讀。412／寫入失敗後的重讀一律 `{ force: true }`
  （版本歷史還原、不遞增 version 的舊前端會讓磁碟版本變小，拒收的話重試就會回滾別人的寫入）。
  ⚠ 測試要灌一份「版本比較小」的假檔案當新情境時，用 `graphDb._readFile({ force: true })`（見 `tests/db-restore.test.js` 的 seed）。
- **`acquireLock` 寫入成功才認定持鎖**（`currentLock`）：原本在 mutateFn 裡就設 → 搶鎖輸了（412 → 重讀 → LockError）
  或 412 用盡時，本地仍以為自己持鎖。
- 契約測試：`tests/optimistic-concurrency.test.js`（移植自 AI-Thermal 同名測試 ＋ 版本遞增／防回退／假鎖／請離）。

### 本機檔／離線資料庫的樂觀並發（`fileDb.js`）—— 與 AI-Thermal 同一套

本機檔沒有 eTag／If-Match → **寫入前重讀磁碟比對 `version`**（`_writeFile`）：不同＝讀檔之後有人寫過這個檔
（AI-Thermal、另一個分頁）→ 換成磁碟上的最新內容並丟 `ConflictError`（`window.ConflictError`，與 AI-Thermal 同名）。
寫入一律走 `_withOptimisticWrite(mutateFn)`（與 graphDb 同介面）：接到 `ConflictError` 就在最新內容上重跑 mutateFn
再寫（最多 4 次，等同 SharePoint 的 412）→ 呼叫端不必改；重試用盡才往外丟（存檔流程的 `saveWithMerge` 也把它當可重試）。

- 每次寫入遞增 `version`（AI-Thermal 的本機檔模式靠它看出本工具寫過檔）；**讀檔不寫回**（沒有 `version` 的舊檔當 0，
  第一次存檔才戳上 —— 開一份備份檔來看不該改到它；AI-Thermal 讀檔時會補寫，這點刻意不同）。
- 寫入前發現磁碟檔壞掉／被截斷 → 唯讀保護（`_adoptText` 與 `_readFile` 共用），不寫入、保留快取。
- `mutateWholeDb`（還原資料庫）寫入失敗 → 快取退回還原前（不可留著一份沒寫進檔案的還原結果）。
- `createFile` 是使用者選了「另存新檔」→ `_writeFileRaw` 照寫，不比對。
- ⚠ 不遞增 `version` 的寫入者（手動編輯檔案、還沒更新的舊版前端）偵測不到。
- `cloudSaveProject` 在本機檔模式仍會先 `dbAdapter.refresh()`：合併要的「資料庫最新內容」要先讀進來。
- 契約測試：`tests/filedb-version.test.js`。

### 系統管理員請離（共用編輯鎖的 `evictRequested`）—— 被請離的那一半

請離的操作介面在 AI-Thermal 的「🛡 管理」（密碼 0420）：對「目前持鎖者」的鎖寫 `evictRequested`／`evictBy`（管理員帳號名稱，
拿不到時是「系統管理員」）／`evictAt`。兩個工具共用 `thermal_db.json` 上同一把鎖 → 本工具的使用者持鎖時也會被請離。

- graphDb／dbAdapter 有同一組 API：`requestEvict(byName)`（不搶鎖、沒人持鎖回 null 不寫檔）、`forceReleaseLock()`（最後手段）。
  兩個工具都有操作介面（header「🛡 管理」，見下一節）。
- 偵測：60 秒輪詢 `_maintainLock` 的 (2.5)：旗標在自己的鎖上 → `_handleEviction`：**有未存修改就 `cloudSaveProject({auto:true})`**
  → `releaseLock` → 資料庫保護重新啟用 → alert 寫出被誰請離、有沒有自動儲存。正在存檔（`_saveBusy`）→ 這一輪先不處理。
- **自動儲存不跳任何對話框**（`opts.auto`：不問名稱、不確認、不開衝突視窗、不跳「已儲存」）；遇到要使用者決定的情況
  —— 還沒存進資料庫的新專案、原專案已被刪除、名稱撞到別的專案、**兩邊改到同一格** —— **不寫入、回傳原因**，鎖照樣放掉。
  與 AI-Thermal 不同（它會開衝突視窗等使用者）：本工具上鎖後畫面上的修改照樣留著，之後重新解鎖再存即可，
  不必為了放掉鎖替使用者做決定，也不會因為使用者不在座位上而一直佔著鎖。
- **續約保留旗標**（`acquireLock`）：本 session 已持鎖（`renewing`）、鎖是自己的且有旗標 → 新的鎖物件照帶 `evictRequested`／`evictBy`／`evictAt`
  （輪詢讀過之後、續約寫入之前才下的請離，412 重讀後也留得住）；**重新解鎖不是續約 → 不沿用**上次留下的旗標。AI-Thermal 同一段。
- 別人持鎖且已被請離 → 置頂佔用橫幅多一行「⏳ 系統管理員（名稱）已要求對方釋放…」（`#lock-status-evict`）。
- 管理員直接清掉鎖 → 原本的「鎖遺失」流程（`_onLockLost`）。
- 契約測試：`tests/lock-evict.test.js`（headless、真的 graphDb＋假 Graph API）、`tests/optimistic-concurrency.test.js` [T20]–[T22]。

### 系統管理員面板（header「🛡 管理」，`admin*`）＋登入紀錄（`login_history`）—— 與 AI-Thermal 同一套

使用者要求「5G-RRU 也要有一個像 AI-Thermal 的介面」。版面、文字、密碼（`ADMIN_PASSWORD = '0420'`）與 AI-Thermal 的管理面板相同；
兩個工具共用同一把鎖與同一份 `login_history`，在哪一邊操作都是同一份資料。

- 流程：`adminOpen` → 密碼（**錯了就地提示、不關視窗**，不用 `alert`；Esc／取消關閉；每次打開都要重新輸入）→ `adminRefresh`：
  - SharePoint 且已登入 → `peekLock` 讀最新的鎖（順便 `updateLockStatusBar`）：沒人持鎖 → 「無人佔用」、不給按鈕；有人 → 佔用者／信箱／
    鎖定於／預計自動解鎖（逾時標出來、是目前登入的帳號也標出來、已請離加一行琥珀色「已送出請離要求」）＋兩顆鈕：
    「🚪 強制請離（對方自動存檔並上鎖）」（紫色，`requestEvict(帳號名稱)`）、「⚠ 強制清除鎖（未存變更會遺失）」（中性，先 `confirm`，`forceReleaseLock`）。
    兩個動作做完都 `adminRefresh` 再把結果訊息放回狀態列（`adminRefresh` 會清空狀態列）。
  - 本機／離線資料庫 → 「沒有共用編輯鎖」；沒登入 → 指路「🔐 登入 SharePoint」。
- 「🕘 使用者登入紀錄」（`adminShowLoginHistory`）：先 `dbAdapter.refresh()` 再讀 `login_history`，新→舊最近 100 筆、標頭寫筆數與人數；
  每列標出**哪個工具**（`.admin-lh-tool`：5G-RRU 青綠／AI-Thermal 藍，兩邊同一組色；**沒有 `tool` 的舊紀錄＝AI-Thermal**，原本只有它會寫）。
- **本工具也寫 `login_history`**（`recordLoginHistory`，`_updateSpHeaderSignedIn` 呼叫 → 啟動時已登入、按登入成功都會記）：
  `{ name, email, at, tool: '5G-RRU' }`、一筆一個唯一 id（`setDoc`，不同 key → 樂觀寫入並發安全；不需要編輯鎖）。
  節流 60 分鐘、**只看本工具的紀錄**（同一個人剛在 AI-Thermal 登入過，本工具照樣記；AI-Thermal 端同樣只看自己的）；
  超過 500 筆刪最舊的（兩個工具共用上限）。背景執行，失敗只記 console。
- 樣式限定在 `#admin-modal`（膠囊按鈕、請離鈕紫色、清除鎖鈕中性＋⚠，跟 AI-Thermal 畫面一致）；`.lock-modal-*` 其他對話框不受影響。
- 契約測試：`tests/admin-panel.test.js`（[A]–[I] 面板與登入紀錄；[J] 見下方 header 頂排）。

### 還原資料庫（header「♻️ 還原資料庫」，`dbRestore*`）

「💾 備份資料庫」下載的是整份 `thermal_db.json`；還原是它的反向入口。共用 DB 是兩個工具一起寫的，
整份蓋回去會抹掉備份之後別人存的東西 → **預設「選擇性還原」**，「整份取代」要輸入「還原」才能按。

- 流程：`dbRestoreStart`（沒連任何資料庫 → 轉「離線資料庫」挑檔，見下節；唯讀保護／保護沒解除 → 不開檔案選擇）→
  `dbRestoreValidate`（單一專案檔指路「匯入專案」；0 個專案拒絕，不把 DB 清空）→ `dbAdapter.refresh()` 後
  `dbRestoreAnalyze` 逐專案標「新增／會覆蓋／相同」、集合同樣比對 → 視窗勾選（預設只勾「新增」＝資料庫已經沒有的）。
- 寫入：`dbAdapter.restoreBackup(backup, plan)` → 後端 `mutateWholeDb`（graphDb 走 `_withOptimisticWrite`，412 在最新內容上重算；
  fileDb 先重讀磁碟、寫入前比對 version）。套用規則單一事實來源 `dbAdapter.restorePlanApply`；**`RESTORE_KEEP`（`lock`、`version`）永遠不被備份蓋掉**
  （備份裡可能帶著當時別人的編輯鎖；`version` 由目前的值遞增，不會倒退回備份當時的值）。壞檔唯讀、projects 歸零保險絲照樣生效。
- **寫入前一定先 `exportBackup('before_restore')`** 下載一份目前的 DB（還原錯了用它再還原回來）。
- 還原後：`loadLibraryFromLocal`；目前開著的專案被刪 → 身分清空；被覆蓋 → `checkProjectFreshness(true)`（沒未存修改就重新載入）。
- 契約測試：`tests/db-restore.test.js`（真的 graphDb ＋假 Graph API，含 412）。

### 離線資料庫（header「💻 離線資料庫」，`dbAdapter.setOffline`）

不在公司／連不到 SharePoint 時，改讀寫一份本機的資料庫 JSON（例如「💾 備份資料庫」下載的檔案）。
**不可再強制要求登入 SharePoint**（使用者明確要求：不在公司也要能用離線資料庫）。

- 執行期切換：`DB_MODE` 仍是 `'sharepoint'`，`dbAdapter._offline = true` 時 `_backend()` 走 `fileDb`、
  `isSharePointMode()` 回 `false` → 沒有共用編輯鎖、存檔前先重讀磁碟（與本機模式同一套路徑）。
  判斷「現在是不是 SharePoint」一律用 `dbAdapter.isSharePointMode()`，**不要直接比 `DB_MODE`**（auth 相關的
  `signIn`／`isSignedIn`／`getAccountInfo` 例外：它們問的是 SharePoint 帳號本身）。
- 入口：header「💻 離線資料庫」（`handlePickDb`），以及**沒連任何資料庫時按「♻️ 還原資料庫」**（`dbRestoreStart` 直接轉
  `handlePickDb`，不再跳「請先登入 SharePoint」）。先挑檔（`showOpenFilePicker` 要在同一次點擊裡叫出，前面不可先
  `confirm` 或等網路），挑好才切換；取消 → 不變；檔案讀不懂 → `fileDb.pickFile` 整個退回上一份、不切換。
  沒有 `showOpenFilePicker`（Firefox／Safari）→ 提示改用 Chrome／Edge。
- 切換時：SharePoint 的編輯鎖先還回去、寫入保護重新啟用；開著的專案在新資料庫裡沒有 → `dbSwitchProjectCheck`
  把它當未存的新專案（身分清空）。按「🔐 登入 SharePoint」成功 → `setOffline(false)` 切回。
- 回公司同步：離線改的專案用「♻️ 還原資料庫」選那個本機檔、勾選專案寫回 SharePoint。
- 契約測試：`tests/offline-db.test.js`。

### 沒有密碼首頁：網址打開就是工具；原本首頁的說明在「📖 工具說明」

2026-11 使用者要求：拿掉密碼首頁（`#login-page`／`doLogin`／`doLogout` 已移除），`DOMContentLoaded` 直接 `init()`。
原本首頁的四張說明卡（主要功能／h 的計算原理／DRC／使用注意事項）搬進 header 頂排第一顆「📖 工具說明」（`#btn-help`，
原本的「🏠 返回首頁」）打開的視窗 `#help-modal`（`helpOpen`／`helpClose`：Esc、點背景、✕ 關閉，關閉後焦點回到按鈕；
高度跟著畫面走、內容在裡面捲動）。測試不需要再輸入密碼，`goto` 之後直接等 `calcResults`。
（「資料庫保護」密碼、管理員密碼與 SharePoint 登入都照舊。）

### 參數控制台可調寬／收合

`#sidebar-resizer` 同時是拖曳把手與收合鈕：`mousedown` 後位移超過 4px 才算拖曳，
沒超過就當點一下 → 收合／展開（收合後分隔線變 ▶，這是收合狀態唯一回得去的路，不可拿掉）；
標題列也有一顆同功能的按鈕。寬度（200–560px，預設 227）與收合狀態存 localStorage，
讀寫一律 try/catch。⚠ **寬度變動後要呼叫 `resizePlots()`**，否則 Plotly 圖停在舊寬度；
啟動時由 `_setShellVisible(true)` 顯示側欄、分隔線、主區（已沒有密碼首頁）。

- **標題列（含收合鈕）捲動時固定在頂端**（使用者要求）：側欄本身是捲動容器，`.sidebar h2` 用 `position:sticky; top:-20px`
  （sticky 的 top 從捲動容器的內距以內算，側欄上內距 20px → 寫 0 會停在距頂端 20px、上面露出一條捲上去的欄位），
  負邊距＋同色底蓋住側欄的內距（捲上來的欄位不會從標題列上方或兩側露出來）。不要拿掉：參數很多，捲下去以後
  收合鈕就是唯一不用捲回頂端的出口。
- **切到 3D 模擬視圖自動收合**（使用者要求：3D 畫面要大）：`switchTab` → `sbAutoFor3d(true)`；離開 3D 頁
  `sbAutoFor3d(false)` 還原。規則：自動收合**不寫進 localStorage**（`setSidebarCollapsed(on, false)`，不改使用者平常的偏好）；
  進 3D 頁時本來就收合 → 不動、離開也不展開；在 3D 頁自己按了展開／收合（`persist` 預設的呼叫都會清掉 `sbAuto3d`）
  → 以使用者的選擇為準，離開時不還原。

### 詳細分析頁（`renderTab1`）：前三名卡片＋分析表（改前先看這裡）

**裕度分級是單一事實來源 `MARGIN_LEVELS`**（`marginLevel(m)`）：`<0` 超溫 ✖、`0–10` 偏緊 ▲、`10–20` 留意 ●、
`≥20` 充裕 ✓（°C，比 `Tj_Margin`）。卡片底色、表格裕度格、PDF 卡片／表格、視覺化報告「溫度 vs 限溫」的門檻
全部讀它 —— 不要在別處再寫一次 `<10`、`<20`。每級帶 `fg/bg/bd/mk` 四個色值（文字／底色／框線／記號，
fg 對 bg ≥ 5.9:1），畫面用 `marginVars(lv)` 塞進 CSS 變數 `--st-*`，PDF 直接讀同一組 hex。
**紅色只給超溫**；顏色一律搭配圖示＋文字（使用者要求卡片不要白底 → 改成依分級上色，不是依名次上色）。

- **卡片保留三張**（使用者明確要求不要改成摘要列），#1 較寬（`1.3fr 1fr 1fr`，PDF 同比例）。
  容器寬 < 760px（`@container`）改單欄。卡片只取 `Total_W > 0`，#1 ＝ `computeAll` 的瓶頸（同一個排序）。
- **溫升組成條**（`tempBudget(r, R, G)`）：`高度 H×Slope` → `散熱器 T_hsk_base − T_amb` → `介面 P×R_TIM` →
  `基板 P×R_int` → `Rjc P×R_jc`（**以 Tc 判定的元件不含 Rjc 段**），各段加總 ＝ `T_ref − T_amb`，與
  `computeAll` 同一組公式（`P` 是**單顆**功耗）。改 `computeAll` 的溫度鏈就要一起改這裡（契約測試會抓）。
  條的右端直線＝限溫；超溫時超出的那段畫紅色斜線。段色：高度灰、熱路徑四段同一色相淺→深
  （`validate_palette --ordinal` 驗過；淺段需要白底 track，所以條是白底不是卡片底色）。
- **卡片說明文字 `riskNotes()` 畫面與 PDF 共用**（回傳 `{warn, runs:[{t, b}]}`）。#1：散熱器依這顆設計
  （散熱器溫升 ＝ 允許溫升 ÷ 安全係數；係數 1.0 寫「未預留餘裕」）＋「只改善這顆最多多出幾度（之後換 #2）」
  ＝ `max(A₂,0) − max(A₁,0)`；允許溫升 < 0 → 「散熱器壓到環溫也救不了」＋改善方向。
- **分析表格式 `tab2Cell(r, c)`（畫面與 PDF 共用）**：溫度／功耗 1 位、熱阻 3 位小數（原本 Rjc 1 位 → 0.16 顯示成 0.2）；
  `IC top`／`Metal Face`／`None` 的 `R_int`、`TIM_Type = None` 的 `R_TIM` → 「—」（不適用，不是 0）；算不出 → 「—」。
  數字靠右＋`tabular-nums`；表頭第二行是單位（`TAB2_UNITS`）；判定用的溫度（Tj 或 Tc）粗體、另一個淡色；
  裕度格標 `Tj`／`Tc`；數量 > 1 的總功耗第二行寫「數量 × 單顆」（`fmtW`：最多 3 位小數，0.55 不可顯示成 0.6）。
  前三名用名次徽章 `#1～#3`，**不再整列塗色**。
- **排序**（`tab1Sort`／`tab1SortRows`）：預設依風險（允許溫升小→大）；點表頭（`<button>`＋`aria-sort`）
  第一次一律「最差的在上」（裕度／允許溫升／限溫／名稱小→大，其餘大→小），再點反向；**不發熱的元件永遠在後**、
  「—」排最後；recalc 後保留；排序中的欄位被隱藏 → 退回風險排序。PDF 一律風險排序。欄位順序固定照
  `ALL_TAB1_COLS`（原本取消再勾選會跑到最後）。
- 按 👁 排除的元件**列在表下**（「未計入計算 N 顆」），PDF 同樣列出。
- 超溫警告以 `Temp_Label` 寫 `Tj=`／`Tc=`（原本一律寫 Tj）。`Temp_Label` 就是限溫對象（見下一節）。
- **Tc 是哪一面**（使用者回報 2026-12：PA 的熱幾乎都往本體底部走，只寫 Tc 會被誤以為是頂面）：單一事實來源 `TC_FACE`／`tcFace(Board_Type)`／`tcFaceTip(r)`
  —— Thermal Via／Copper Coin＝**底**面、IC top＝**頂**面、Metal Face＝**金屬面**、None／不認得＝**散熱面**（另一面沒有熱流出去、接近 Tj）。
  分析表 Tc 格的數字左邊標 `.an-face`（底／頂…，tooltip 寫原因）、裕度格的 `Tc` 後面也標（`Tc底`）；展開的溫升組成寫「Tc（底面）」；
  PDF 的 Tc 格與裕度格同樣標、欄位說明「外殼溫度 (散熱面：底/頂)」、表後一行說明；3D 熱分佈用同一份（`build3dData` 的 `face`）。
- **溫升組成每列可展開**（使用者要求：**不加欄位、原本欄位不動**，用隱藏式收合）：名稱前一顆 `.an-exp`（`aria-expanded`／
  `aria-controls`），展開時該列正下方插一列 `tr.an-detail`（`colspan` 全部欄位），內容 `budgetDetailHtml`：與卡片同一支
  `budgetBarHtml`＋判定溫度／限溫／裕度＋內部溫降算式（Tc 列不含 Rjc）＋限溫對象怎麼來的。說明列最左邊「全部展開／收合」。
  展開狀態 `tab1Expanded`（Set，key＝`tab1RowKey`：`_cid`，沒有 id 的內建範例用「分類|名稱」），recalc、排序後保留。
  斑馬紋改用 `tr.an-alt`（不可再用 `nth-child`：展開列插在中間會錯位）。溫升條的 CSS（`.rc-bar` 等）不再限定在卡片裡。
- PDF 不能展開 → 分析表後面另加「Temperature Budget / 溫升組成」一覽（`budgetListPdf`：發熱元件依風險排序，每列一條
  `budgetCanvasPdf` 畫的溫升條＋判定溫度／限溫／裕度＋各段數字）。卡片與一覽共用 `budgetCanvasPdf`／`segLegendPdf`。
- 瓶頸成本（改善哪一顆散熱器才會縮小、換算成體積）**使用者說不做**，不要自行加回。
- 契約測試：`tests/tab2-analysis.test.js`（含 PDF docDefinition 攔截比對）、`tests/limit-ref.test.js` [G]／[H]。

### 視覺化報告頁（`renderTab2`）：答案在上 → 體積推導 → 一張溫度圖（改前先看這裡）

使用者回報「溫度裕度的圖有點重複」：原本「溫度裕度總覽」與「各元件溫度裕度」兩張 Plotly 圖畫的是同一組裕度
（後者用紅→綠漸層，0–10 °C 就畫成紅色），詳細分析頁也已經有卡片、分析表與溫升組成。改版後這頁只放詳細分析沒有的東西：

| 區塊 | 內容 |
|---|---|
| `#tab2-result` 設計結果 | 體積（主數字）／外觀尺寸 L × W × H／整機重量；右上 DRC 狀態；下方「體積怎麼決定的」5 步 |
| `#tab2-charts` | **一張**「溫度 vs 限溫」＋「熱源分佈」（容器寬 ≥ 1060px 並排，否則上下）|
| `#tab2-comp` 整機組成 | 高度組成（決定體積）與重量組成；深色＝隨散熱設計變動（鰭片／散熱器），淺色＝參數控制台固定 |

- **不要再加第二張裕度圖**（使用者明確說重複）。溫度圖的顏色＝`MARGIN_LEVELS` 的 `mk`，紅色只給超溫。
- **熱負載一律寫實際值**（發熱元件 Σ `Total_W`）。⚠ `computeAll` 回傳的 `Total_Power` 是 **× 安全係數** 後的設計負載
  （`TP = TWS × Margin`），原本 KPI「整機總熱耗」與功耗圖的 Total 都直接寫它：8T8R-40W（係數 1.1）顯示 807.05 W，
  功耗圖的條加起來卻是 733.7 W。現在設計值另寫「散熱器依 ×1.1 ＝ … W 設計」。
- **5 步推導與 `computeAll` 同一組公式**（`vrSteps`）：① 熱負載 → ② 散熱器允許溫升＝最小的 `Allowed_dT`（瓶頸，
  寫出「限溫 − 局部環溫 − 內部溫降」）→ ③ 所需散熱面積＝熱負載 × 安全係數 ÷ (h × η × 允許溫升) → ④ 鰭片高＝
  (面積 − 底面 L×W) ÷ (2 × 片數 × L) → ⑤ 整機高＝屏蔽罩＋濾波器＋基板＋鰭片。**改 `computeAll` 的面積／高度算法就要一起改這裡**
  （`tests/visual-report.test.js` [B] 會抓）。顯示的 h 用 `calcHValue(Gap, Fin_Height)`，與參數控制台、PDF 同一個值。
- 畫面與 PDF 共用資料函式（單一事實來源）：`vrState`／`vrStateNote`／`vrSteps`／`vrTempItems`／`vrTempAxis`／
  `vrPowerData`／`vrCompData`。分類色 `VR_CATS`（RF 藍／Digital 紫／PWR 粉）用 `validate_palette --pairs all` 驗過，
  粉紅對白底 < 3:1 → 名稱旁一律寫出分類文字；刻意避開狀態色的色相（橘／黃／綠已被裕度分級用掉）。
- **狀態**（`vrState`）：`blocked`（缺必填）只顯示 `calcGateHtml`；`nohot`（沒有發熱元件）不列體積；
  `nosol`（瓶頸的允許溫升 ≤ 0，散熱器壓到環溫也不夠）→「無法設計」並寫出算式，**不再顯示一個沒有鰭片的體積**
  （原本 `MDA = 0` 時鰭片高 0、體積照樣算出來）；`drc`（DRC 不通過）→ 體積「—」但推導照列（看得出哪一步出問題）；
  `ok` 有 `drc_warn` 時加琥珀色提醒。
- **版面是 HTML 不是 Plotly**：`#tab2{container-type:inline-size}` 用 `@container` 切欄。每張清單的 4 欄寬度
  用變數固定（`--vr-name`／`--vr-c3`／`--vr-c4`），**不可改回 `auto`**：各列的條寬會不同，共用溫度軸就對不齊。
  原本的 Plotly 並排圖是 `flex:1` 沒有 `min-width:0`，在 1366／1600 寬時右邊那張被裁掉一大半。
- **PDF**：第 1 節＝設計結果＋5 步（取代原本「整機總熱耗（含係數）／瓶頸 Margin 0 °C／散熱面積／鰭片數」4 格 KPI）；
  第 4 節＝溫度 vs 限溫＋熱源分佈，**用 canvas 直接畫**（`vrTempPdf`／`vrPowerPdf`；原本截 900px 的 Plotly 圖縮到
  245pt，字小到看不清）；第 5 節＝整機組成（`vrCompPdf`，接在第 4 節後面不另起一頁、`unbreakable`）。
  PDF 不截畫面上的任何圖：視覺化報告用 canvas 畫、敏感度分析用 `Plotly.toImage` 吃同一組圖（見下一節）、
  3D 圖由 `viewer3d.js` 在畫面外渲染（見「3D 模擬視圖」）。
- 契約測試：`tests/visual-report.test.js`。

### 敏感度分析頁（Tab4：`renderTab4`）：餘裕摘要 → air gap → 熱耗 → 環溫（改前先看這裡）

使用者定義（2026-10-01）：**air gap 最有意義**；**環溫用處不大**（只留一張小表）；熱耗（使用者說的「功放係數」）＝
**全部元件同比例**放大／縮小，而且圖要看得懂、要有讀圖說明；**Tornado 移除**（使用者確認）。原本的「單變數掃描」也一起換掉。

| 區塊 | 內容 |
|---|---|
| `#sa-sum` 目前這顆散熱器還有多少餘裕 | 環溫上限／熱耗上限（全部元件同比例）／誰先超溫；下方提醒依安全係數（×1.0 沒有餘裕、> 1 說明來源與 +10% 的拆解、< 1 目前就超溫）|
| `#sa-gap-sec` ① 鰭片 air gap：選多少？ | **4～20 mm 絕對範圍**（每 0.5 mm＋目前的值）每一點重新設計；上圖體積、下圖流阻比（`AR_GOOD` 建議帶）|
| `#sa-widen-sec` ① 延伸：機殼加寬（PCB 不動）| **只在 ① 找不到建議範圍內的 air gap、最低流阻比還高於上限時出現**（`saWidenNeed`）；加寬量 → 體積＋最低流阻比、方案表＋「套用」|
| `#sa-pw-sec` ② 熱耗比預估高的時候 | ×0.7～×1.3；左圖固定這顆散熱器的裕度線、右圖重新設計的體積 |
| `#sa-amb-sec` ③ 環溫規格 | +0／+5／+10 °C 的表（固定散熱器裕度、重新設計體積）＋重新設計最高做得到幾度 |

- **「固定這顆散熱器」＝鰭片高、片數、air gap、總面積照目前設計 → h、η 也用目前設計的值**（`saFixedEval`：
  `THB = T_amb + 熱負載 / (h × A × η)`，溫度鏈與 `computeAll` 共用 `rowTemps`）。本工具的 h 只跟 air gap 與鰭片高有關、
  跟溫差無關 → **環溫與裕度 1:1**；熱耗倍數 s 下每顆的裕度是 s 的一次式 → 兩點定直線找各自歸零的 s（`saHeadroom`）。
  ⚠ 原本的寫法 `computeAll(…, 固定面積)` 會照新工況**重算鰭片高**、拿新的 h／η 配舊面積＝評估一顆不存在的散熱器，
  損失被放大約一倍（StarKcore-12L 環溫 +5 °C：原本顯示 −5.5、正確 −2.8；內建範例 −7.4、正確 −5.0）。`computeAll` 的第三個參數已移除，不要加回來。
- **流阻比建議值 `AR_GOOD = [4.5, 6.5]`**（`arGood()`；參數控制台的流阻比顯示、PDF 也讀它）：使用者的設計原則是
  「建議值內，無風 AR 往低趨勢設計，反之亦然」。① 的答案列出建議範圍內的 air gap、其中體積最小的、流阻比最低的。
  ⚠ **h 經驗式（`calcHValue`）是使用者用實測校正過的**：曲線一路往小 gap 下降是模型行為，不要拿平行板理論
  （Bar-Cohen & Rohsenow）在圖上加「理論最佳 gap」或改 h —— air gap 的取捨用流阻比建議值表達。
  （2026-12 曾經加過「平行板」選項（看鰭片長 L 與溫升，PR #161），使用者要求拿掉：鰭片太長時會從中間截斷，拿整條長度去降 h 不合用。
  不要加回來。存過 `global_params.h_model: 'plate'` 的專案打開時改用經驗式、藍色橫幅提醒結果會變，存檔時清掉這個 key；`tests/h-model.test.js`。）
- **② 畫哪幾條線＝最先碰到 0 的三顆**（依歸零的熱耗 `s0`／`P0` 排，目前的瓶頸一定畫），**不是**「目前裕度最小的三顆」：
  裕度大、但自己 P×R 也大的元件（PA）熱耗一增加就掉得快，可能比裕度小的先超溫（測試 [D] 就是這個情境）。
  線型依歸零順序粗實線 → 虛線 → 點線，顏色＝分類色 `VR_CATS`；圖例（HTML）寫每顆「歸零在 X W」。
- **做不出來的點不畫在曲線上**（原本 DRC 不通過的點照樣畫成體積，FDD 480W 熱耗 ×1.5 畫出 169,417 L）：曲線斷開、
  改畫灰色 ×（hover 寫原因 `saWhy`）、① 另畫灰底；答案列寫「做不出來：17 mm 以上 Embedded 鰭片高 > 100 mm」（`saWhyShort`）。
- 狀態（`vrState`）：擋下計算 → `calcGateHtml`；沒有發熱元件／無法設計 → 一行說明；**DRC 不通過 → 只列 ①**（找一個做得出來的
  air gap），② ③ 要有做得出來的散熱器才有意義。
- **這頁不在畫面上時不算不畫**：`recalc()` 呼叫 `scheduleTab4()`（只標 `tab4Stale`；在畫面上時合併 150 ms 內的重算），
  `switchTab(4)` 才 `renderTab4(true)`（約 80 ms）。
- **畫面與 PDF 共用**：數字 `saData()`、答案句 `saGapAns`／`saPwAns`／`saAmbAns`（`[{t, b}]`，b＝粗體數字）、
  讀圖說明 `SA_READ`（`{gap}`／`{pw}` 佔位由 `saReadTxt` 換掉：畫面寫「滑過去看原因」、PDF 不能滑 → 寫原因在哪）、
  圖 `saGapFig`／`saPwFixFig`／`saPwNewFig`（`opt.pdf`＝字放大、圖例畫進圖裡）。
  PDF 用 `Plotly.toImage({data, layout})` 直接出圖（**不截畫面**：這頁沒打開過也有），節號接在 3D 後面（沒有 3D 就是第 6 節），
  結論再接著。標題的 ①②③ 在 PDF 變成 (1)(2)(3)（字型沒有圈數字，見「PDF 字型缺字」）。
- ⚠ **驗證／截圖用備份裡的 StarKcore-12L**（使用者說明：已開案、資料完整；其他很多案子是評估沒開案，資料可能不齊全或錯誤）。
  契約測試用內建範例資料（不依賴備份檔）。
- ① 的灰底（`saShades`）：每個做不出來的點涵蓋到前後點的中點、相鄰的接成一塊（不分原因；目前的值不在 0.5 mm 格點上時也不留白縫）。
- **① 延伸：機殼加寬（PCB 不動）**（使用者定義 2026-11：PCB 由 RF/EE 定好 → 長寬固定 → 流阻比可能怎麼調 air gap 都降不進建議範圍）：
  - 觸發 `saWidenNeed(gap)`：① 沒有建議範圍內的 air gap，且最低流阻比 > `AR_GOOD[1]`（或 4～20 mm 全部做不出來）。DRC 不通過、只顯示 ① 時也會出現。
    流阻比太低（< 下限）的「縮窄」使用者說**不做**。
  - 加寬量 ΔW **平均加到左右防水邊距**（`saWidenG`：Left／Right 各 +ΔW/2；整機寬照 `rruFootprint`），每個寬度重跑一次 `saGapData`（computeAll 原封不動）。
    粗掃每 10 mm 到 +100（`SA_WIDEN`），第一個進範圍之後再掃 40 mm 就停；最少加寬在前一格之間每 2 mm 細找 → 加寬量一律偶數、邊距維持整數。
  - 每個寬度的代表設計（`pick`）＝建議範圍內體積最小的 air gap；還進不了範圍時＝流阻比最低的 air gap。`min`＝最少加寬、`small`＝試算範圍內、建議範圍內體積最小。
    `small` 落在試算範圍邊上時答案句要寫出來（體積可能還在降、但重量一直增加）—— FDD B8B20B28 480W 就是這樣（+16 mm 30.4 L／+60 mm 28.1 L、27.2 kg）。
  - 「套用」（`saWidenApply`，先 `confirm` 列出 Left／Right／Air Gap 的變化）寫回參數控制台、PCB 不動；要按「儲存專案」才寫進資料庫。PDF 有同一節（沒有套用鈕）。
  - 只試加寬、不試加長（使用者確認）：流阻比由 L×W 決定，同樣加 10 mm 加在較短的一邊效果較大；鰭片沿長度，加長還會讓實際自然對流變差（工具的 h 沒算鰭片長度）。
  - 重量：computeAll 把 PCB 到外殼之間當成實心鋁（`sv`）→ 邊距加大時重量偏高估，讀圖說明有寫。
- **參數控制台流阻比卡片的「找最低流阻比的 air gap」**（`arFindLowest`，使用者要求 2026-11）：同一組 `saGapData`；結果寫在卡片裡，
  「套用」才寫回 Air Gap（`arFindApply`，click-to-apply）；參數或元件一改就收起來（`arFindStale`，比 `[G, components]` 的指紋）。擋下計算／沒有發熱／無法設計時寫原因。
- 契約測試：`tests/widen.test.js`（[Z] 選用：`FDD_FILE=<專案 JSON>` 印出那個專案的加寬試算，不依賴備份檔）。
- 契約測試：`tests/sensitivity.test.js`（[B] 固定散熱器模型、[C] air gap、[D] 熱耗與「最先碰到 0」、[I] PDF）。

### 3D 模擬視圖（Tab3：`viewer3d.js`）⚠️ 改 3D 頁前先看這裡

原本是 Plotly 方塊（電子艙＋基板＋鰭片）加「AI 寫實渲染」提示詞流程，改成寫實 3D 模型（外殼、腔體濾波器、
屏蔽罩、PCB、元件、基板凹槽與補肉、分模面螺絲柱、防水膠條）。由 claude.ai 上的原型 v8 接進來，**原型不再維護，
`viewer3d.js` 就是單一事實來源**。

- **模組**：`viewer3d.js` 是 ES module（`<script type="module" src="viewer3d.js?v=__APP_VERSION__">`），three.js r170 由
  head 的 importmap 指到 `cdn.jsdelivr.net`。模組載入失敗（`onerror`）或 WebGL 開不起來 → `window.__rru3dFail`，
  Tab3 顯示原因，其他分頁不受影響。WebGL 失敗時模組以 `await new Promise(() => {})` 停在那一步，**不要改回 `throw`**
  （每個沒有 WebGL 的使用者都會多一筆未攔截的錯誤）。
- **版面**：3D 畫面＋右側編輯面板（330 px）並排的門檻是 `@container r3d (max-width:1280px)`，**依 3D 頁本身的寬度**判斷，
  並排時 3D 畫面至少約 920 px；比這窄就單欄（編輯面板排到下方）。外框 `.r3d` 不設固定高度（單欄時要跟著內容撐高），
  並排時的高度掛在 `.app` 上。⚠ 不要改回原型照視窗寬抓的 980 px：工具左邊有參數控制台，1440／1600 寬時 3D 畫面
  只剩 670～830 px、工具列擠成 4 行、尺寸標註被右側平移鍵蓋住。對焦（透視 `fitPersp`、正交 `fitOrtho`）與 ◎ 回到中心
  都用 `safeInsets()` 避開工具列（上）、視角方塊與平移鍵（右）、提示列（下）。
  畫面大小變了（收合／展開參數控制台、視窗縮放）而使用者還沒自己調過視角（`curView` 還在；旋轉、平移、滾輪縮放、
  平移鍵都會清掉它）→ ResizeObserver 用新的大小重新對焦同一個視角（`frameSize` 記上次對焦時的大小）。
- **Die-casting 鰭片＝根厚尖薄的梯形**（`buildFins`，`r.isDC && r.T_root > Fin_t`）：鰭尖厚 `Fin_t`、根部厚 `T_root`
  ＝ `Fin_t + 2·FH·tan(Draft_Angle)`，都是 `computeAll` 算好的值（3D 不自己算）。⚠ **節距＝`Fin_t + Gap`**（跟 computeAll 同一個
  定義，`G_root`＝節距 − `T_root`），根部總寬＝(n−1)×節距＋`T_root` 置中 —— 原本寫成 `T_root + Gap`，Die-casting 時整排鰭片
  會比散熱器寬。熱分佈上色的鰭片方程式也跟 `calcEtaFin` 一樣用平均厚度。規格文字（元件清單、3D PDF）一律走 `finSpecTxt()`。
- **鰭片「間距」一律分開寫 air gap 與 fin pitch**（使用者要求：只寫「間距」分不出是哪一個）：**Air gap**＝相鄰兩片之間的空氣間隙
  ＝參數控制台的「鰭片 Air Gap」（`Gap`）；**Fin pitch**＝兩片的中心距＝（鰭尖）厚度＋air gap（computeAll 的節距）。鰭片分頁 `refreshFin`
  兩列＋一行定義（`#r3d-fin-def`；Die-casting 另寫根部 air gap `G_root`，pitch 不變）、`finSpecTxt()`（模型樹、3D PDF）寫
  「air gap 11.6 · pitch 12.8」、Embedded 壓鑄邊片的說明寫 3D 實際的 air gap／pitch；工具這邊的視覺化報告（`vrSteps`：片數以 fin pitch 排）、
  DRC 訊息、PDF 參數表（多一列 Fin Pitch）也用同一套說法。不要再只寫「間距」。
- **鰭片排法單一事實來源 `finLayout()`／`finLayoutOf(W, n, t, gap, T_root)`**（buildFins、熱分佈、鰭片分頁、測試共用；片數一律＝computeAll）：
  - **Embedded：最左、最右兩片是殼體壓鑄出來的鰭片**（使用者定義：Embedded fin 很薄，最外兩片改壓鑄、較厚）→ `EMB_EDGE_T = 2.5 mm`，
    外側貼齊殼體側面；中間 n−2 片（厚 `Fin_t`）等距排在兩片之間（3D 的 air gap 跟 `Gap` 差一點點，因為多出來的邊料平均分掉）。熱分佈上色用各片自己的厚度。
    Die-casting 本來就全部是壓鑄鰭片 → 照舊置中、不另外加厚。
  - ⚠ 只改 3D：**computeAll 的片數、鰭片面積、重量照舊用單一厚度**。片數不必變：兩片加厚後中間間距只差一點點
    （備份的 5 個專案差 −0.03～＋0.24 mm）；重量約多 0.2～0.3 kg —— 要不要算進重量等使用者決定。
- **鰭片截斷（空氣層）**（使用者定義「熱分佈的關係讓很長的鰭片從中間截斷，像一層空氣補在鰭片之間」）：3D 側欄「鰭片」分頁（`renderFin`／`refreshFin`），
  存 `layout3d.cut = { x: 中心距底端（I/O 端 x＝0）, len: 沿鰭片的長度, wid?: 跨鰭片的寬度 }`（mm；沒有 `wid`＝全寬、關掉＝沒有 `cut`）。
  - **長度、寬度以中心對稱增減**（− ＋ 一步＝兩邊各 1 mm，Shift＝10）；寬度以散熱器中線為中心；位置 ▼ ▲ 上下調；也可以直接打數字（亂打＝放回原值）；
    按住連續走同一套 `holdStart`：按住時只重畫鰭片（`finsLive`），放開才 `saveEdit()`＋整體重建。第一次打開＝正中間、長 20、全寬；關掉再開回到剛才的設定（這次檢視內）。
  - `cutCfg()` 把存的值夾回合理範圍（長度 ≤ L − 20、整段在散熱器裡、寬度 ≤ W）但不改存的值；鰭片中心在寬度內＝這一片被截斷（`cutHits`）。
  - 顯示：鰭片分頁寫出截斷幾片、從哪到哪、拿掉的鰭片面積與比例；尺寸標註（組裝）在鰭片尖那一面、L 的另一側畫一條「截斷 … · 中心距底端 …」
    （翻轉時跟著「鰭片」標註移，`finDimPlace`）；模型樹、3D PDF 第 1 頁鰭片那一行附 `cutTxt()`。
  - ⚠ **只影響 3D**：溫度計算、鰭片高、體積照完整鰭片面積（工具的 h 公式沒有截斷這一項；拿掉的面積與截斷帶來的對流改善都沒算）。分頁上有寫。
- **重建要釋放上一個模型的貼圖**（code review 2026-11）：`rebuild()` 的 `disposeTree` 原本只釋放幾何；PCB 兩面的板面貼圖（`boardTexture`，
  最長邊 2400px，兩張合計約 50 MB 顯示記憶體）每重建一次就多佔一份 —— 重算、拖曳放開、改一個欄位都會重建，在 3D 頁調久了越來越慢、甚至掉 WebGL context。
  現在「這一次建模專屬」的材質標 `material.userData.own = true`，`disposeTree` 釋放它的 `map`；模組層級共用的材質不標、不釋放。
  **在 `build*` 裡新建帶貼圖的材質就要標 `own`。** ⚠ **只釋放貼圖、不可 `material.dispose()`**：材質釋放會讓它的著色器程式引用數歸零、
  three.js 把程式刪掉，下一次建模就得重新編譯 MeshPhysicalMaterial 的著色器（第一版就這樣做：軟體繪圖下一次重建 0.17 s → 9.5 s，
  `tests/viewer3d.test.js` 的匯出／匯入那一步因此逾時）。材質是小的 JS 物件，沒有引用後由 GC 回收。
  契約測試：`tests/viewer3d-leak.test.js`（重建 8 次貼圖數不增加；重建後沿用同一批著色器程式 —— 比對程式 id，`RRU3D.dbg.mem().programs`）。
- **不影響工具其他頁面**：版面由模組自己掛進 `#tab3-3d`；樣式全部限定在 `.r3d`（`#r3d-css`），id 一律 `r3d-` 前綴，
  模組內查 DOM 一律 `ROOT.querySelector` —— **不可用 `document.querySelector`**（工具本身也有 `#loading`、`[data-tab]` 之類）。
  視窗寬度的 `@media` 改成 `@container r3d`（旁邊有參數控制台，視窗寬 ≠ 3D 頁可用的寬）。
- **資料只由工具餵，3D 不自己算熱**：`renderTab3()` → `build3dData()` → `RRU3D.update(data, {onEdit: r3dOnEdit})`。
  data＝參數控制台＋`computeAll` 的結果（`r.L／W／H／FH／n／V…` 跟 KPI 同一組）＋每列計算結果（帶 `_cid`）＋
  AI-Thermal 的規格（`projThermalSpecs`＝目前專案的 `thermal_specs`，唯讀；`dbSpecs3d()`＝全資料庫同名元件的本體大小／高度，背景讀一次）。
  - 3D 頁不在畫面上時 `renderTab3` 只標 `tab3Stale`，切過去才重建（3D 重建要花時間）；同一個專案重算後保留視角與選取。
  - 擋下計算／DRC 不通過：`#tab3-msg` 顯示跟其他頁同一份 `calcGateHtml`，3D 收起來。
- **缺高度／尺寸的元件不送進 3D**（`miss3d`／`list3dSkip`／`render3dSkip`，index.html；FR1、FR2 共用；使用者回報 2026-12「這專案 3D 出不來、其他專案可以」）：
  0 W 的元件免填 `Height(mm)`／`Pad_L`／`Pad_W`（`compMissing`）→ 計算照算、但 3D 位置算成 NaN，連外框與鏡頭都壞掉 → 整片空白、沒有訊息。
  現在 `build3dData`／`build3dDataFr2` 不送這幾顆，3D 上面琥珀色提醒 `#tab3-skip` 列出名稱與缺的欄位（點了跳到元件設定；不是錯誤，體積與溫度照算），PDF 3D 節同一份名單。
  不檢查：FR1 腔體濾波器、FR2 BF IC（位置照天線陣列）、👁 排除、數量 0。沒畫的元件在 `layout3d` 裡的調整照留。**3D 新用到的必要欄位要加進 `REQ_3D`。**
  契約測試：`tests/viewer3d-missing.test.js`（⚠ 要換專案 id 才看得出鏡頭壞掉：同一個專案重算會沿用原本的視角）。
- **熱分佈＝整機（估）**（使用者要求 2026-12：原本只有散熱器（下座）有顏色，PCB、屏蔽罩、濾波器是灰色）：
  - 散熱器基板／牆（`rootT`）、鰭片（`finT`）、元件（Tc，見下方「色階」）＝**工具的計算**。PCB、屏蔽罩、濾波器不在工具的 1D 熱阻鏈上 →
    `thermField()` 以工具算好的溫度當邊界做**三層平面熱傳導**（PCB／屏蔽罩頂板／濾波器，層間與對散熱器用接觸熱導），**只用來上色與游標提示，不改任何計算結果**。
  - 邊界（`tfFix`）：發熱元件本體底下的 PCB＝`Tc`（Thermal Via／Copper Coin，元件在濾波器側）；從上表面散熱的（`IC top`／`Metal Face`／`None`，元件在 HSK 側）＝`(Tc＋Tj)/2`；
    3D 位置跟元件相對高度不同時（FDD 自動錯開、`posL`）照實際位置的基板溫度平移。PCB 背面、牆頂＝`rootT(x)`。腔體濾波器那一列的功耗平均放在濾波器那一層。
    **濾波器外側不散熱**（跟工具同一個假設）→ 濾波器、屏蔽罩偏保守；說明裡有寫。屏蔽罩隱藏 → 只剩 PCB 與濾波器兩層（PCB↔濾波器隔空氣）。
  - 參數 `TFP`（k、接觸熱導、網格、收斂容許值）都在 `viewer3d.js` 開頭那一段，說明（圖例的 i、「假設」⑧，`tfHelpHtml`）直接讀它 → 改值不必改文字。
  - 解法：有限差分（長邊約 100 格）＋共軛梯度（Jacobi 前處理），先在一半解析度解一次當初值；約 0.1 s。**只在熱分佈模式算**（`tfEnsure`），
    每次重建 `TF_SEQ++`＋`tfDrop()`（舊貼圖放掉），寫實模式不算。
  - **溫度 → 顏色在著色器裡做**（2026-12 第三版）：每個部件存的是「溫度」，顏色由同一段 GLSL `rthRGB(T)`（`THERM_GLSL`）＋同一組 uniform `TU`
    （`rthLo`／`rthHi`＝色階範圍、`rthRamp`＝色階貼圖、`rthBands`＝色帶段數、`rthIso`＝等溫線間隔）算 → **換色階、固定範圍、色帶、等溫線都只改 uniform**
    （`thermSync`），不重新建模、不重解熱場。溫度的來源：
    - 散熱器基板／牆／鰭片：頂點屬性 `tv`（`geo.userData.tv`，建模時算好；`paintX`／`thermAttr`）＋共用材質 `MAT.therm`（`TV_COMPILE`，key `rru3d-tv-1`）。
    - PCB／屏蔽罩／濾波器：熱場貼圖存**溫度**（半精度單通道、`T − off[l]`，`off`＝那一層的下限取整 → 0～40 之間精度 ≤ 0.03 °C；`tfTex`），
      每個網格一個 `MeshStandardMaterial`（`TF_COMPILE`，key `rru3d-tfield-2`）在部件座標平面投影（`tfToPart`，含 InstancedMesh）。
    - 元件：每個網格一個材質（`CT_COMPILE`，key `rru3d-ct-1`），沿本體高度在散熱面與另一面之間內插（見下一條）。
    - **TIM（熱介面材料）**：同一個 `CT_COMPILE` 材質（`timMatOf`／`ctMatOf`），沿厚度內插：貼散熱器那一面（凹槽底）＝3D 位置的基板溫度 `rootT(o.x)`、
      貼元件那一面＝＋單顆功耗 × `R_TIM`（`timFaces`；`build3dData` 每列多傳 `Rtim`／`Rint`）＝溫升組成的「介面」那一段，**工具的計算**（不是估計）。
      IC top／Metal Face／None 的元件那一面＝工具的 Tc（R_int＝0）；銅塊／導熱孔再經過 R_int 才到 Tc。使用者回報（2026-12）：原本 TIM 照材質顏色（灰、紫、淺藍），
      看不出溫度。圖例多一列「TIM 介面」（HSK 那一件，模型樹的「基板凹槽＋TIM」）；探針點得到 TIM（`thermLoc` 的 `tim`）；游標提示寫出兩面溫度與 P×R_TIM。
      TIM 很薄、溫升小（範例的 PA Grease 只有 0.5 °C）→ 顏色跟旁邊的基板很接近是正常的，溫升大的（Thermal Via 的 Pad、IC top 的 Putty）才看得出來。
    - 每一種都**共用同一支著色器程式**（重建不重新編譯；不可 `material.dispose()`，同上一條）。TIM、孔照舊用原本的材質。
    - 色階貼圖 256 × 1（`rampTex`，sRGB，模組層級、只建一次）＝`rampColor` 逐格取樣 → 3D 跟圖例色條（CSS 漸層，`rampCss`）同一條。
  - **元件的 Tc 是哪一面**（使用者回報 2026-12：PA 的熱幾乎都往本體底部走，整顆塗 Tc 看起來像頂面的溫度）：工具的 Tc＝貼著導熱路徑那一面（**散熱面**）的外殼溫度，
    另一面沒有熱流出去 → **接近 Tj**（估，上限：熱幾乎都從散熱面走；氣腔封裝的 PA 上蓋實際上冷很多）。`compFaces(o)`：
    Thermal Via／Copper Coin（濾波器側）散熱面＝底面（貼 PCB，`ya = 0`）、另一面＝頂面（`yb = −h`）；IC top／Metal Face／None（HSK 側）散熱面＝頂面（貼 TIM，`ya = 板厚＋h`）、
    另一面＝貼 PCB 那一面（`yb = 板厚`）；中間線性內插（`compTempAt`）；照 3D 位置的基板溫度平移（跟 `tfFix` 同一條）；Rjc＝0 的元件兩面一樣；不發熱的元件整顆取底下 PCB 的估計。
    面的名稱（底／頂／金屬面／散熱面）由工具傳來（`build3dData` 每列 `face: tcFace(Board_Type)`，跟詳細分析表同一份，見「詳細分析頁」），`faceOf` 沒有時照 3D 擺放猜。
    游標提示寫「Tc 底面 … °C（工具的計算）」「頂面 ≈ … °C（估，接近 Tj）」「游標處 ≈ …」。
  - 色階（自動）：**顯示中的部件裡最冷～最熱**（`tfRange`，`T_AUTO`）。全部顯示時＝整機最冷的鰭尖（原本從環溫起算 → 整機全擠在色階上段、看不出差異）～
    基板、元件散熱面 Tc、PCB／屏蔽罩／濾波器（估）最熱的地方。
    - **只看顯示中的部件**（使用者回報 2026-12：全部顯示時 PA 很熱，其他部件全擠在藍色那一段）：`thermVis()`＝工具列「部件」選到的（`state.solo`）、
      模型樹沒有取消勾選（`HIDE`：hsk／fins／comp／pcb／shield／filter）、元件沒有個別隱藏（`HIDEI`）。HSK＝基板＋鰭尖、PCB＝PCB 熱場＋元件散熱面 Tc（只算顯示中的元件）、
      屏蔽罩／濾波器＝各自的熱場。全部都藏起來 → 當作全部顯示。換部件、隱藏、顯示 → `thermVisSync()`（`applySolo`／`applyHide` 呼叫；顯示中的部件沒變就不算）
      **只改 uniform**（不重新建模、不重解熱場）。範例：全部 86～118、只看濾波器 97～102、只看 PCB 92～118、只看 HSK 86～101 °C。
    - PCB／屏蔽罩／濾波器的範圍要先解熱場：熱分佈模式 `tfEnsure` 算完會再 `tfRange()` 一次；還沒解之前 PCB 用元件底下的固定溫度（`tfFix`）、屏蔽罩／濾波器先不算。
    - 圖例：標題「· 整機」／「· 濾波器＋屏蔽罩」（`state.solo`）／「· 顯示中的部件」（模型樹或個別隱藏）（`#r3d-lg-scope`）；沒有顯示的部件那一列淡色（`thermParts` 的 `off`，
      不標 ▲）；說明加一行「色階只看顯示中的部件」。最高溫標記只畫顯示中的部件（`thermMax` 的 `off`），▲＝顯示中最熱的那一個。固定範圍不受影響（自動範圍照樣寫出來對照）。
    ⚠ **上限不含元件另一面的 ≈Tj**：範例的 PA Tj 181 °C、整機其他地方最高 118 °C，算進去整台都擠在色階下段 → 超出的地方塗最熱那一格，圖例那一列標 ▲。
  - **色階＝FloTHERM 的 Spectrum**（使用者要求 2026-12：藍→青→綠→黃→紅，跟模擬報告對得起來）：`CMAPS.spec`；原本的熱影像（暗→亮、亮度單調遞增，
    灰階列印／色盲也讀得出高低）留著當選項 `CMAPS.heat`。圖例上切換（`THV.cmap`，只在這次檢視、不存檔；重建照樣保留）。在 sRGB 裡內插（`rampColor`）。
  - **元件本體依溫度上色**（預設，`THV.comp = 'temp'`）。⚠ 原本是裕度分級色（紅／橙／黃／綠），跟 Spectrum 的綠／黃／紅撞在一起
    （綠色元件看起來像中溫）→ 改成跟 CFD 的表面溫度圖一樣；裕度分級留著當選項（圖例「元件 Tc｜裕度分級」）。
  - **「熱分佈」分頁＝後處理**（使用者選了 1／2／3／4／7，2026-12；側欄第 8 個分頁 `#r3d-pn-therm`，`refreshTherm`；**只改顯示、不改計算、不存檔**，換專案只清探針、其他設定保留 → 固定範圍才比得了兩個專案）：
    - 切到熱分佈自動打開這個分頁（`modeSet`），離開時回到原本的分頁（還停在這一頁才回）；不在熱分佈時分頁只顯示「切到熱分佈」鈕（`#r3d-th-off`）。
    - ① **色帶分級**（`THV.bands`／`bandN`：6～20 段，預設 10）：著色器把 t 量化到每段中心的顏色，圖例色條同一條規則（硬邊）。
    - ① **等溫線**（`THV.iso`：自動＝約 10 條、取好讀的數字 `isoStep`，或 0.5～10 °C）：著色器依 `fwidth` 畫約 1 px 的線（亮底黑線、暗底白線；斜看太密時不畫），圖例色條上標每一條。
    - ② **固定色階範圍**（`THV.range`）：從目前的自動範圍開始（取到 0.5 °C）、可以輸入；上限 ≤ 下限／空白 → 放回原值；超出範圍的地方塗兩端的顏色；說明寫出自動範圍對照。
    - ③ **最高溫標記**（`THV.maxMk`，`thermMax`／`thermMarks`）：元件（另一面 ≈Tj 最熱的那一顆）、散熱器基板（頂端）、PCB／屏蔽罩／濾波器（估）各一個 CSS2D 標籤（`.tmk`，最熱的 `.top`），
      分頁裡列出溫度與位置。標籤互相重疊時由下往上推開、拉一條線指回那一點（`tagSpread`，每格畫面）；剖面開著時被剖掉那一側的不顯示（`tagClip`）。
    - ④ **探針**（`THV.probes`，最多 20 個）：「＋ 放探針」後在模型上點一下（可以連續放；再按一次或 Esc 結束；放探針時不選取、不拖曳）。存位置（`thermLoc`：部件＋部件座標），
      溫度在畫的時候算（`thermEval`：元件＝散熱面→另一面內插、鰭片＝`finT`、基板＝`rootT`、PCB／屏蔽罩／濾波器＝熱場）→ 重建、改高度之後照樣是那一點的溫度。✕ 刪一個、清除全部。
    - ⑦ **剖面依溫度上色**（`THV.secT`，預設開；`capSync`）：切面的模板設定跟材質斜線一樣，顏色由 `CAP_COMPILE`（key `rru3d-cap-1`）照切面上每一點的溫度算：
      基板／鰭片＝解析式（`rootT`＋1D 鰭片方程式，`capH0`／`capH1`）、PCB／屏蔽罩／濾波器＝熱場貼圖（厚度方向同一個溫度）、元件＝沿剖面方向的一維貼圖（`capCompTex`：每一點的散熱面／另一面溫度與高度）。
      每一格切面畫之前把「世界 → 所屬部件」矩陣交給著色器（`capBeforeRender`；爆炸、翻轉照樣對）。疊層面板多一行「切面顏色＝溫度」。關掉 → 材質斜線。
    - 「📷 下載目前畫面」照樣畫出標記與探針（`shotCanvas`）；報告與 3D PDF 的 3D 圖一律寫實。
    - 5（沿線溫度曲線）、6（熱流向量）看過範例圖後**使用者決定不做**（2026-12），不要自行加回。
  - 圖例（`fillLegend`）：標題「溫度 °C · 整機」＋色階／元件顏色兩組切換＋色條（5 個刻度、3 個數字）＋**每個部件一列：名稱｜範圍線｜數字**（`thermParts`：基板、鰭尖、元件 Tc 散熱面、
    元件另一面（估，≈Tj）、PCB／屏蔽罩／濾波器（估）；超出色階上限的那一列標 ▲），範圍線跟色條在同一欄、同一個尺度，估計值用斜體＋虛線。⚠ 原本色條上畫三根沒有標字的白線（鰭尖、基板底、PCB 最高），使用者看不懂 → 已拿掉，不要加回。
    右上角收合鈕（`THV.fold`，只留色條）；畫面矮（17 吋筆電）疊到右上角的視角方塊＋平移鍵時，圖例移到那一欄的左邊（`legendFit`，ResizeObserver 也會叫）。
    游標停在 PCB／屏蔽罩／濾波器寫「熱分佈 · 估計」與溫度，散熱器／鰭片寫「工具的計算」。
  - 報告與 3D PDF 的 3D 圖一律寫實（不受影響）。契約測試：`tests/viewer3d-therm.test.js`。
- **3D 頁的調整＝專案欄位 `layout3d`**（專案層級，只有本工具寫；AI-Thermal 原樣保留、不讀）：
  `{ posW: {_cid: [每顆橫向 mm（元件中心距 PCB 左緣）或 null＝自動]}, posL: {_cid: [每顆長度位置 mm 或 null]}（📐 機構圖定位寫，3D 只讀，見該節）, mech: {holes: [[h, w, 孔徑, 焊盤外徑]], notches: [[h, w, R]], file, at}（📐 ④ 寫，3D 只讀，見該節）, turn: {_cid: [每顆 0／90]}, io: [{id, type, pos, y?}], ant: [{id, type, pos}], shd: {on, roof, wall, rim, fmax}, pair: false, cut: {x, len, wid?} }`
  （`pair` 只有「通道配對」關掉時才寫 `false`，開著＝沒有這個 key；`l3dHas` 把 `pair:false` 算成有調整；`cut`＝鰭片截斷，關掉＝沒有這個 key，見上方「鰭片截斷」）
  - `turn`＝**跟預設方向差 90°**（見下方「元件預設轉向」）。舊版存的是 `rot`（絕對角度，0＝原方向、一列裡沒動過的也補 0）：
    `l3dToEdit` 照樣讀進來，檢視器 `update()` 時 `migrateRot` 轉成 `turn` —— Final PA／Driver 的舊 `rot` 一律回到新預設（舊的 90＝現在的預設、
    舊的 0＝沒動過），其他元件的 90 照舊；`l3dFromEdit` 只寫 `turn`，舊的 `rot` 在下一次 3D 調整＋存檔時消失。
  - **以 `_cid` 為 key**（元件改名不會掉）；檢視器內部用元件名稱，`l3dToEdit`／`l3dFromEdit` 轉換，刪掉的元件的調整不留。
  - 跟著「💾 儲存專案」寫（`_buildProjectFields`：有調整才寫；全部回到自動而資料庫原本有 → 寫 `{}` 清掉）。
    載入、匯入／匯出本機檔、複製專案都帶著；換專案不沿用上一個專案的調整。
  - 未存修改：`projScreenDigest` 含 layout3d → `projectIsDirty`；有未存修改（任何修改）離開頁面會提醒（`beforeunload`）。
- **元件預設轉向**（使用者定義「全部轉」，`defRot`）：**Final PA、Driver 預設轉 90°** —— 長邊橫跨訊號方向（沿寬度；法蘭封裝的 RF 進出腳在長邊），
  全部專案都一樣（TDD、FDD）；其他元件照 AI-Thermal 規格的方向（長邊沿長度）。元件分頁的 ⟳、選取後的 R 鍵＝**跟預設方向**轉 90°（`o.turn`；
  `o.rot`＝實際有沒有轉），⟳ 按下＝跟預設不一樣；游標提示寫「預設轉 90°」／「轉 90°」／「轉回原方向」，3D PDF 元件表寫「預設 90°」。
  - ⚠ **銅塊底板固定跟著板子方向**（`Coin_L` 沿長度、`Coin_W` 沿寬度），不跟 PA 轉；只有凸台（＝PA 本體）跟著轉。底板是 PCB 背面的
    參數化外形（計算只用面積），跟著轉的話 55 mm 會橫在 8T8R 每一路約 48 mm 的寬度上、擠到隔壁通道。所以 PA 轉了以後元件佔的板面（`fpL×fpW`）
    跟轉之前一樣，TDD 專案的排法不會亂掉。`buildBody` 在元件群組轉 90° 時把底板的長寬對調（群組座標）。
  - FDD 上下排因此變寬鬆（PA 沿長度只剩 9.78 mm）：備份的「FDD B8B20B28 4T4R 480W」腔體留邊比例由 0.15 變 0.9。
- **拖曳不必開「移動」**（使用者要求 2026-12）：點一下選取元件／I/O／天線座 → 按住那一個拖＝移動；按在別的地方照舊旋轉／平移；側視時改用螢幕位移換算
  （`dragAim`／`dragLocal`，FR2 那支同一套，見「FR2 3D 模擬視圖」）。契約測試：`tests/viewer3d.test.js` [V]。
- **元件相對高度在 3D 改＝寫回元件設定的 `Height(mm)` 並 `recalc()`**（`r3dOnEdit` 處理檢視器暫存的 `E.hgt` 後清空；
  layout3d 不存高度）。按住／拖曳的過程只估這一顆的溫度，放開才重算；工具在 `saveEdit()` 裡已經重算並更新畫面時，
  檢視器接下來那次重建會跳過（`SKIP_REBUILD`）。高度量到**元件中心**（跟元件設定同一個意思）。
- **殼體牆厚 3 mm**（`HSK_WALL`，使用者定義；壓鑄肉厚，跟補肉一致）：原本牆厚＝防水邊距（牆內面貼著 PCB 邊）。現在 PCB 照防水邊距
  （上 Top／下 Bottom／左 Left／右 Right）擺在內腔裡、跟牆之間留空；**基板底面鋪滿內腔**（`cavRect()`＝[3, 3, L−3, W−3]，牆跟 PCB 之間露出基板，不是洞）。
  - `wallSides()`：`M`＝PCB 邊距外緣（防水邊距）、`w`＝牆厚（邊距比 3 小就等於邊距）、`e`＝螺絲孔心距外緣（照舊在 PCB 邊外 `SC_IN`，所以 PCB／屏蔽罩缺口不變；
    離牆太遠就往牆靠，螺絲柱才接得到牆）、`m`＝膠條中線＝牆頂中間（w/2）。
  - 螺絲柱、濾波器外框／上蓋、3D PDF 的俯視圖都跟著 `loops.boss`（牆內面＋螺絲柱，離外緣 `w`）；PCB 外形 `loops.pcb` 照舊在 `M`。
  - ⚠ 只改 3D：**computeAll 的重量照舊**把 PCB 四周到外殼當成實心（`(L×W − L_pcb×W_pcb) × H_shield`，重量組成裡標「屏蔽罩」那一項）；
    牆改 3 mm 的話 8T8R 約少 0.5 kg —— 要不要改重量模型等使用者決定。
- **機構規則**（都在 `viewer3d.js`）：PCB 的 HSK 側板面貼在基板內側（距分模面 `H_shield`）；HSK 側凸出的元件在基板挖凹槽
  （元件本體＋TIM，每邊 +0.5 mm），凹槽底到鰭片側不到 `T_MIN = 3 mm` 就在鰭片側補肉（四周 `BOSS_WALL = 3 mm`）；
  **補肉是疊在鰭片上的實心塊，鰭片一律從基板完整長到鰭尖**（干涉就呈現干涉，使用者要求）—— ⚠ 不要改回「碰到補肉的鰭片
  從補肉頂面才長」：鰭片跨在補肉邊緣時，露在外面的半片根部會被截掉，看起來整片被挖空。只有穿過**凹槽**（凹槽頂伸進補肉裡）
  的那一段從凹槽頂往上長（`buildFins` 的 `holes`；藏在補肉裡，從 PCB 側看進凹槽才不會看到鰭片）；
  屏蔽罩頂板 2.5／隔牆 2／外框 3 mm（格子怎麼切見下一段）；分模面螺絲（M3）在牆內往內凸成螺絲柱、
  防水膠條繞孔走（Ω 形）、PCB／屏蔽罩外框與頂板／濾波器上蓋在螺絲柱處缺口、螺絲從濾波器背面鎖進 HSK 牙孔，
  自動避開接頭、靠板邊的元件、PCB 鎖附孔（＝屏蔽罩螺絲）、接到外框的屏蔽罩牆（碰到元件 → 元件分頁提醒）；
  **有 `layout3d.mech`（📐 ④ 套用過）時改照機構圖**：分模面螺絲＝圖面的板邊缺口（`dwgSpots`，不挪、不避讓，碰到元件／I/O 照樣提醒）、
  PCB 鎖附孔＝圖面的孔（`holes0`，有屏蔽罩時每一個孔就是一支屏蔽罩螺絲，不再自動放在牆的交點），見「📐 機構圖定位」的 ④；
  **缺口間隙**：PCB 缺口離螺絲柱 `NOTCH_C = 0.5 mm`（`LAY.loops.pcb`）、**屏蔽罩缺口離螺絲柱 `SHD_NOTCH_C = 2 mm`**（使用者定義：至少 2 mm，
  `LAY.loops.shd`／`shdIn`／`fip`；屏蔽罩頂板與外框的外形都用 `shd`，不再跟 PCB 共用外形）。有屏蔽罩時分模面螺絲的避讓範圍＝屏蔽罩缺口＋繞缺口的外框
  （`screwSpots` 的 `Rn`＝螺絲柱＋2＋外框厚）：範例的 SFP（佔板面 50 × 50、貼在角落）因此會被提醒碰到角落螺絲的屏蔽罩缺口 —— 那是真的碰到外框；
  備份專案的提醒跟原本一樣（8T8R-40W／兩個 FDD 的 Power Module 原本就有）。
- **螺絲柱缺口的圓弧方向**（`omegaLoop` 的 `detour`，使用者回報 2026-11：敏感度分析「機殼加寬」套用 +16 mm 後 PCB 角落貼到外殼、
  防水邊距不見、長邊旁一塊斜的金色區塊）：兩段圓弧取「**中點在兩條直線內側較深**」的那一段。⚠ 不可只看往內的方向（`dir`）落在哪一段：
  邊距大、螺絲柱只擦到 PCB 角落時，內側那段弧很短、不含對角線方向 → 選到外側整圈，PCB／屏蔽罩／接地帶外形繞著螺絲柱跑到牆邊。
  缺口比圓角還淺（只擦到零點幾 mm）時圓角的切點會落在板外 → 改成不加圓角；圓根本碰不到角落（只碰到直線的延長線）→ 不開缺口。
  畫完一律檢查每一點都在兩條直線內側（`inner`）。原本的邊距下結果不變（備份 8 個專案＋內建範例的點列逐點相同）。
  契約測試：`tests/viewer3d-notch.test.js`（邊距 3～30 mm 的組合：外形不超出 PCB、缺口都往板內凹）。
- **擠出件的點列方向一律交給 `ptsShape` 整理**（外形順時針、孔逆時針，形狀座標 x、−z）：`ExtrudeGeometry` 只在外形是逆時針時才順手把孔翻正，
  外形與孔兩個點列同向時（屏蔽罩外框＝外形挖掉外框內緣、`bandGeo` 的膠條）孔的側面法線朝內 → 從腔體裡看不到外框的內側面、它也不投影，
  只剩框頂 FIP 膠條的影子在頂板上畫出一條細灰線（使用者回報「屏蔽罩內側上方和右邊有一條灰線」就是這個）。
  點列當孔一律走 `ptsShape(pts, true)`，不要自己 `new THREE.Path(pts)`；契約測試用有號體積（＝截面積 × 厚度）驗。
  元件本體大小／高度依序取 AI-Thermal 規格 → 同名元件 → 同類元件（標「暫定」）；SFP 籠與 I/O 的 SFP 光口綁在一起。
- **屏蔽罩標準化（使用者定義，照實機的屏蔽罩與 PCB 照片）**（`shieldLayout`）：原本是「每一顆元件一個小盒子」，實機不是這樣。
  - **RF 主要元件區從 PCB 頂端開始**（環形器 → Final PA → Driver → Pre-driver）：**每一路一欄、寬度等分**（`laneW`；外側兩欄貼外框），
    每一欄由上往下三列 `SHD_ROWS`＝**環形器一格（包住往濾波器的盲插接頭）／Final PA 一格／Driver＋Pre-driver 共用一格** → 4T4R＝12 格、8T8R＝24 格。
  - 列牆放在**兩組元件（本體＋盲插接頭）正中間**；最上面那一列從外框（PCB 頂端）開始；RF 區最下面那道牆離最下面那組元件＝上面那道牆離這組的距離
    （元件在格子中間，至少留 `SHD_MARGIN`）；離 PCB 底端不到 `SHD_SNAP` 就直接用外框。⚠ 列**不是**等高：實機照片的三列高度也不同（PA 那一列最高），
    備份的 8T8R-40W 環形器在 289、PCB 長 420，照等高切會把環形器切進 PA 那一列。「等分」指的是欄（每一路一樣寬）。
  - 兩組中間放不下一道牆（＋兩邊各 0.5 mm）→ 合成一格並提醒（`keep.merged`）。TDD 所有路的高度都一樣 → 列牆自然對齊成一整道。
  - **RF 以外（數位、電源…）＝一個大空間**（`LAY.shd.big`），不另外分格（使用者：排列沒有固定規則）。沒有多通道 RF（N＝0）→ 整個屏蔽罩一個大空間。
  - **牆的每個垂直交點一支螺絲**（`LAY.shd.screws`，kind＝`cross` 十字／`T` 直牆接到 RF 區最下面那道牆／`frame` 牆接到外框：孔心在外框內面往內 `SJ_IN`，
    凸台接進外框）；大空間裡的預設 PCB 鎖附孔（`LAY.holes0`：四角＋長邊中點）變成螺絲柱（`post`）。每一支：屏蔽罩凸台（`SJ_R`，頂板到 PCB）＋頂板沉頭孔、
    螺絲頭埋在裡面（`InstancedMesh`，`what:'shdScrew'`，游標提示 `shdScrewTip`）→ 穿過 PCB → 基板牙孔。**有屏蔽罩時 `LAY.holes`＝屏蔽罩螺絲**
    （PCB 開孔、基板牙孔、分模面螺絲的避讓都讀它）；屏蔽罩隱藏 → 回到 `holes0`。拖曳中（`liveGeom`）屏蔽罩即時重排，PCB／基板的孔放開重建時才更新。
  - PCB 濾波器側板面畫**露銅接地帶**（外框＋每一道隔牆，實機 PCB 上的金色線；`boardTexture('filter')`）。外框那一圈沿 `LAY.loops.fip` 畫，
    到螺絲柱跟著屏蔽罩缺口繞（屏蔽罩缺口比 PCB 缺口大，直直畫過去的話接地帶會露在缺口裡、沒有被外框壓住）。
  - 螺絲碰到元件（濾波器側本體碰到凸台；兩面的佔板面、含 HSK 側的銅塊底板，碰到過孔）→ 接外框的那幾支先沿牆往外框靠
    （孔心離外框內面 2 → 最近 0.8 mm），讓得開就不提醒。⚠ 備份的 FDD 專案銅塊底板 40 寬、左右並排時每一欄只有 48 → 外側離 PCB 邊只剩 4 mm，
    讓不開 → 照實提醒（真的會碰到，不是誤報）。
  - 提醒（屏蔽罩分頁 ⚠）：兩組合成一格（寫出原因：元件相對高度太接近，例如範例的環形器跟 PA 都在 250、PCB 一寬就並排）、
    隔牆穿過濾波器側元件（`wallHits`）、螺絲碰到元件或盲插接頭（`conf`）、元件比腔深高。
    **格子共振只是參考**（`#r3d-shd-note`，不上 ⚠）：標準等分的格子最低共振多半低於 1.2 × f_max，實機是在格子裡加隔筋或貼吸波材。
  - 屏蔽罩分頁的事件只掛一次（`SHD_WIRED`；原本每換一個專案就多掛一次，改一個欄位會重建好幾次）。
- **多通道排法＋通道配對**（`layout()` ③、`pairPlan`／`fddPlan`／`fddPlace`）：通道數 N＝功耗最大、數量 ≥ 2 的 RF 列的數量（通常是 Final PA）；
  數量＝N 的 RF 列每一路一顆、在那一路正中間（TDD 的 4/4/4/4 就是這樣）。
  - **TDD（只有一種 Final PA）**：數量是 N 的整數倍（k × N，k ≥ 2）的 RF 列（濾波器、SFP 除外）＝同一條鏈上並聯的元件 → 平均分到每一路、
    那一路在寬度上再等分成 k 格並排（第 i 顆 → 第 ⌊i/k⌋ 路、第 i mod k 格），高度照元件清單。
  - **FDD（兩種以上的 Final PA 各 N 顆）＝每一顆 PA 自帶一組 Pre-driver／Driver／環形器**（使用者畫的圖：2 排 × 4 路，每一條鏈由下往上
    Pre-driver → Driver → PA → 環形器）。每一種 PA 是一組（`grp`）；屏蔽罩格子、盲插接頭、走線缺口都照
    「每一路每一組一條發射鏈」（`chainsOf`／`chainPick`）：上下排 → 一欄裡由上往下每一組各三列（4 路 × 2 組＝每一欄 6 格）；
    左右並排 → 每一路再分成每一組一欄、各自三列（各欄的列牆高度可以不同）。
    - **拆開的列照元件清單**（使用者定義：「有拆兩列時就按照拆後的方式」）：每一路一顆的 Pre-driver／Driver／環形器（例：`Driver-B8`、
      `Driver-B20B28` 各 4 顆）在自己的「元件相對高度」（＝溫度計算的位置）；名稱帶頻段 → 那一組（`bandOf`），沒帶頻段 → 同一級依高度順序
      對到各組（最低的對到 PA 最低的那一組）。Final PA 本來就是一種一列，永遠照清單。
    - **沒拆的列自動錯開**（「沒拆兩列時自動錯開」）：數量＝組數 × N 的列（例：Driver／Pre-driver／環形器各 8 顆）→ 第 i 顆 → 第 ⌊i/G⌋ 路、
      第 i mod G 組，由 3D **緊跟在自己那一顆 PA 旁邊**（腔體相鄰、共用一道牆），順序照元件清單的高度（Pre-driver／Driver 在 PA 下面、環形器在上面）。
      ⚠ 這些元件的 3D 位置（`o.h3`）**不等於**溫度計算用的元件相對高度（`o.hgt`，一列只有一個）：tooltip、元件分頁都寫出兩個高度；
      **只能左右拖**（`selTarget` 的 `lockH`，↑↓ 也不動），要各組分開指定高度就在元件清單拆成兩列。拖 PA／拆開的列上下時，自動錯開的元件即時跟著重排。
    - **上下排／左右並排**（`fddPlace`）：各組照清單的元件（PA＋拆開的列）高度範圍不交錯 → 上下排（每一路一欄、PA 低的那一組在下）；
      交錯（例：備份的「FDD 4T4R 60W」Driver-B1 250／B3 270、Pre 210／230）或兩種 PA 太近、連元件本體都疊不下 → 每一路左右並排（第 j 格＝第 j 組）。
      上下排擠不下完整的屏蔽罩留邊（例：備份的「FDD B8B20B28 4T4R 480W」兩種 PA 只差 80 mm）→ 發射鏈排緊（`s`、`fddMargin`：元件之間最少還留得下
      一道牆＋0.5 mm，列牆照樣放在兩組中間、格子跟著變小），說明框用琥珀色提醒「把 PA 的高度拉開一點」。
    - 上下排的間距只看**濾波器側的元件本體**：銅塊底板（Coin_L × Coin_W，預設 55 × 35）與導熱孔接觸面在 PCB 背面，不佔濾波器側的板面
      （`hit()` 的 `bodyOnly`：兩顆都是 FDD 發射鏈、都在濾波器側時只比本體）—— 否則 55 mm 長的銅塊會把緊跟在 PA 旁邊的元件擠到那一路的側邊。
  - 自動偵測、**預設開**；元件分頁上方有開關（`#r3d-pair`，說明寫出偵測到什麼、怎麼排、哪些列自動錯開、要怎麼拆）。關掉＝舊排法
    （這些元件由板子中線往兩側排、每一路一組格子與盲插），存成 `layout3d.pair = false`。只影響 3D，不影響溫度計算。
- **側欄清單跟著資料重畫**：同一個專案在工具裡新增／刪除／改名／改數量後回到 3D 頁，元件分頁的列（`compSig`：名稱×數量）
  不一樣就重畫；I/O、天線座清單（`portSig`：id＋類型＋順序）也一樣（例：重新載入被別人改過的專案）。只改數值不重畫（輸入中不跳）。
- **側欄文字精簡：長說明收進「i」說明鈕**（使用者要求 2026-11：右側功能列文字太多）：畫面上只留一行重點＋⚠ 提醒，完整說明放在旁邊的
  `.hlpc`（不顯示），`.hlp` 鈕（`data-hfor`＝那個 `.hlpc` 的 id）游標移過去／鍵盤聚焦顯示泡泡 `#r3d-hbub`、點一下固定（觸控）、Esc／點別處／捲動側欄關掉
  （`wireHelp`；泡泡每次打開才複製內容 → 動態說明永遠是最新的）。各分頁：元件（操作說明、通道配對細節 `#r3d-pair-t`；畫面只留 `#r3d-pair-s` 一行摘要，
  排緊照樣琥珀色寫出來）、I/O、天線座、屏蔽罩（說明＋標準化規則 `#r3d-shd-rules`）、鰭片（Air gap／pitch 定義 `#r3d-fin-def`、壓鑄邊片 `#r3d-fin-edge`；
  kv 的 Air gap／Fin pitch 另有 title）、截斷、假設（每一項 `#r3d-a-*-s` 一行重點、`#r3d-a-*-t` 完整說明；有要注意的整項琥珀色）、構圖依據。
  ⚠ 類提醒（重疊、螺絲碰元件、合成一格、補肉）、截斷「只影響 3D」、估計溫度一律**留在畫面上**（文字縮短，細節在 title）。
  模型樹每列畫面顯示短規格（`short`），完整規格在列的 title（測試讀樹的文字時要連 title 一起讀）。新增側欄說明時照這個格式，不要再加整段 `.note`。
- **輸出**：工具列「📷 下載目前畫面」（WebGL 畫布＋畫面上的標註 → PNG）、「輸出 PDF」（兩頁 A4：外觀與三視圖、
  內部結構與佈局；每頁 200 dpi 圖片、自己組成 PDF，不需要字型檔）—— 在工具裡都是一般下載。
  PDF 報告第 6 節的 3D 圖＝`RRU3D.snapshot()` 在畫面外渲染（白底、組裝、寫實），**不改使用者目前的視角與顯示方式**。
- 切到別的分頁 → `RRU3D.left()` 取消選取；3D 頁不在畫面上時不處理按鍵、不重畫。
- **工具列「視窗」組（「工具」組右邊，兩顆圖示鈕）**：
  - **全螢幕** `#r3d-t-fs`：`documentElement.requestFullscreen()`（整頁進瀏覽器全螢幕）＋ `.r3d.r3d-fs`（`position:fixed; inset:0; z-index:3000`）
    蓋滿畫面 → 只看得到 3D 檢視器；工具的對話框（z-index 3100／9999）照樣疊在上面。再按一次、Esc、瀏覽器自己退出
    （`fullscreenchange`）都還原；瀏覽器不給全螢幕時仍蓋滿視窗（Esc 退出）。⚠ `onScreen()` 用 `getClientRects()`，
    **不可用 `offsetParent`**：fixed 元素的 `offsetParent` 永遠是 null → 全螢幕時整個停止重畫。
  - **儲存** `#r3d-t-save` → `HOST.onSave` ＝ 工具的 `r3dSave()`：資料庫保護沒解除 → **頁內密碼小視窗**（`#r3dUnlockModal`，
    與「🔒 資料庫保護」同一組密碼，錯了不關視窗、就地提示）→ `toggleCloudLock(pwd)`（同一個解鎖流程，含取 SharePoint 編輯鎖）→
    `cloudSaveProject()`。⚠ 全螢幕時原生 `alert`／`prompt` 會讓瀏覽器先退出全螢幕 → 存檔過程的 `alert` 暫時收集起來、
    改在畫面下方提示（`#r3dToast`，❌／⚠️ 開頭用深紅底）。存檔中再按不重複送出（`aria-busy`）。
- **右下角專案名稱**（`#r3d-pname`，立體字、`pointer-events:none`）：`update()` 帶進來的 `data.name`；選取元件時讓位給操作列。
  對焦時 `safeInsets()` 也避開它。字形圓潤（使用者要求，參考 Arial Rounded MT Bold）：`"Arial Rounded MT Bold"` → `Nunito`（工具已從
  Google Fonts 載入）→ 中文字型；`font-synthesis:none`（Arial Rounded MT Bold 本身就是粗體，不可再假粗體）。字面亮藍 `#1f6fd6`
  ＋三層深藍厚度＋上緣白色高光（原本深藍字面＋深藍厚度糊成一團，使用者說不清楚）；大字（23px 粗體），對淺色攝影棚背景約 3.1:1。
- **正交視圖左旋／右旋 90°**（十字鈕「上」的兩側 `[data-roll]`，`rollView`）：正視圖＝`viewRoll`（順時針轉了幾個 90°）記下來、
  `frame()` 把上方向繞視線轉 `viewRoll × 90°` 後重新對焦（右旋＝上方向繞「朝向相機」的軸轉 +90° → 畫面順時針）；畫面大小變了照樣保持；
  **點正視圖按鈕＝回到原本方向**（轉過的也轉回來）；換成非正視圖、自己轉／平移／縮放都歸零。其他視角（等角等）＝原地繞視線轉、不重新對焦，
  轉過就不再是預設視角（跟平移一樣）。
- **標籤一鍵顯示／隱藏**（工具列「工具」組、「尺寸標註」右邊的「標籤」鈕 `#r3d-t-lbl`；快捷鍵 **L**，使用者要求 2026-12）：`state.lbl`，**預設顯示**。
  管畫面上的 CSS2D 名稱標籤 —— 拆機攤開的部件名稱 ①～④（`titles`，`updateVis`）、I/O／天線座接頭上的 SFP1、DBG、ANT1…（`ptag`，`updateTags`：
  原本編輯模式或打開 I/O／天線座分頁才顯示，關掉「標籤」時一律不顯示）。**尺寸標註不歸它管**（`.dim`，另有「尺寸標註」鈕，兩顆互不影響）。
  只在這次檢視、不存檔（同「尺寸標註」）；重建、換狀態、離開再回來照舊。L 只在 3D 頁在畫面上、游標不在輸入框、沒有 Ctrl／Alt／⌘ 時才切換。
  「📷 下載目前畫面」照畫面（隱藏的標籤不畫）；3D PDF 與報告用的 3D 圖本來就不畫這些標籤，不受影響。契約測試：`tests/viewer3d-labels.test.js`。
- **個別隱藏**（元件一顆一顆、每一個 I/O、每一個天線座）：`HIDEI`＝選取鍵的集合（`c:元件#i`、`io:id`、`ant:id`），`applyHide()` 跟模型樹的
  整類隱藏（`HIDE`）一起套；元件的 TIM 跟著元件藏。入口：元件分頁每一列（整列，多顆顯示「部分」）與展開後每一顆的 👁、I/O／天線座清單的 👁、
  3D 上選取後選取列的「隱藏」鈕或 **H** 鍵；左下「已隱藏 N 個 · 全部顯示」（`#r3d-hidebar`，疊在提示列／選取列／剖面工具列上面）。
  藏起來的點不到、選取中的被藏就取消選取；重建照樣藏。**只在這次檢視、不存檔**，換專案清掉；報告用的 3D 圖與 3D PDF 一律全部顯示（拍完還原）。
- **I/O 分類**（使用者定義）：`IO_CLASS`＝SFP／電源（白色凸台＋黑色開口；電源口跟 SFP 光口同一種外觀）、**Signal（`sig`：小圓孔＋金屬圈，
  像信號燈，寬 7）**、Debug port（`dbg`：金屬框＋黑色開口，原本電源口的外觀）、其他（`rj45`＝「RJ45 網路」圓形防水座、AISG、接地）。
  類型下拉依大類分組（`typeOpts`）。預設清單＝SFP × n、RJ45、電源、Debug port、Signal。
  ⚠ **Signal 是那個小圓孔，不是 RJ45**（第一次做錯：把 `rj45` 改名成「Signal 訊號口」、小圓孔不見了；使用者指正後 RJ45 恢復原名、小圓孔變成 `sig`）。
  已有的 key 意思不變（`sfp／pwr／rj45／aisg／dbg／gnd`，舊專案的 `layout3d.io` 照樣讀）；不認得的類型在下拉補「（未知）」、標籤照原字，不靜默改掉。
- **部件可複選**：`state.solo` ＝ `null`（全部）或部件陣列；再按一次取消那一件，全部取消或四件都選 → 回到 `null`。
  `soloBox()` ＝ 選到的部件合起來的外框。
- **部件翻轉 180°**（部件組的「⇅ 翻轉」）：沿長邊（x）方向的軸轉半圈看另一面。**只有一個開關** `state.pflip`（布林），翻的是「畫面上顯示的部件」：
  - **組裝／爆炸：顯示中的部件整組一起翻**（剛體），軸穿過它們在「沒翻之前」的位置合起來的幾何外框中心（`flipPivot`）：
    `q' = Rx(180°)·q`、`p' = c + Rx(180°)·(p − c)`。部件之間的相對位置不變 → 不會互相穿插；沒顯示的部件也套同一個剛體變換。
    ⚠ **不要改回「每一件各自繞自己的中心翻」**：組裝時外殼互相套著，各自翻會互相穿插（使用者回報過：全部＋翻轉時上下沒組到位、互相干涉）。
  - **拆機攤開：各自繞自己的長邊中心軸原地翻面**（`q' = q·Rx(180°)`，中心＝`partCenter`）—— 攤在地上時整組翻會把薄的部件翻到半空中。
    翻面時四件標題改寫翻面後朝上的那一面（`titles[i].userData.txt`；PCB 另外與「PCB 翻面」互斥或）、貼在原本那一面上的參數標註（`dimsF`）收起來。
  - 中心一律用部件的**幾何外框**（`partBox`：不含尺寸標註 `noCenter`、剖面輔助 `secHelper`，換模型時清掉），而且用沒翻之前的位置算 →
    翻完外框不變：`placement()`（地面、陰影、鏡頭範圍）一律用沒翻的位置 `targets0` 算，翻轉不會讓整台浮起來或沉下去。
  - 換部件組合時照樣翻著（`[data-solo]` 點擊後 `applyState` 以新的組合重新算中心）；關掉就全部回原位 —— 不會留下哪一件還翻著
    （原本逐件記 `pflip[k]`，交叉開關部件後會殘留）。
  - 動畫：只切換翻轉（組裝／爆炸）時，每一件的 `tween.cen` ＝整組中心在該部件座標裡的位置 → 全部繞同一個軸轉，轉的途中也是剛體（`tweenApply`）；
    `applyState(st, true)`（直接到位）會停掉還在跑的動畫。
  - 跟著翻的畫面元素：組裝尺寸的「鰭片」那一條（`finDimPlace`，移到翻過去的高度；長／寬／高外框不變）、剖面的疊層清單（翻轉中反過來排、標「翻轉中」）。
  - 只是檢視用、不存檔；PDF 報告的 3D 圖與 3D PDF 一律不翻（渲染時暫時關掉、渲染完**先還原部件組合再**套回狀態 —— 整組中心跟著顯示中的部件）。
- 契約測試：`tests/viewer3d.test.js`（需要 WebGL＋three.js：`THREE_DIR=<three@0.170.0 的本機副本>`，沒給就連 CDN；
  [J] 兩種螢幕寬的版面與標註遮擋、[K] 沒有 WebGL 的瀏覽器、[N] 全螢幕／儲存解鎖／專案名稱／部件複選與翻轉、[O] 翻轉交叉測試：3 狀態（含直立）× 15 種部件組合、動畫途中剛體、隨機切換 200 步、標註／剖面／報告／拖曳、
  [P] 左旋／右旋、個別隱藏、專案名稱字型、I/O 分類、FDD 通道配對（仿備份裡三種真實 FDD 資料形狀：只拆 PA／拆開但高度交錯／全部拆開）與側欄清單重畫、
  [Q] 元件預設轉向（PA／Driver 預設轉 90°、銅塊底板固定、⟳／R、舊資料 rot → turn）、
  [R] 殼體牆厚 3 mm、Embedded 最外兩片壓鑄鰭片、鰭片截斷（開關、對稱增減、位置、全寬、夾範圍、按住連續、存檔與載入、計算不變）、
  [S] 屏蔽罩標準化（每一路一欄 × 三列、列牆位置、大空間、牆交點螺絲＝PCB 鎖附孔＝基板牙孔、拖曳即時跟著、沒有多通道 RF、隱藏屏蔽罩）、
  [T] 擠出件實心（有號體積）、屏蔽罩缺口離螺絲柱 ≥ 2 mm、接地帶跟著缺口繞、鰭片 air gap／fin pitch 分開寫）；
  `tests/dimensions.test.js` [C] 驗 3D 吃同一組 L／W／鰭片數。

### 📐 機構圖定位（`kcp/`：外掛分頁，2026-12-02）⚠️ 改這一頁或 posL 前先看這裡

讀機構的 PCB 2D 圖（DXF），點出元件位置，換算成「元件相對高度」與 3D 的位置。原本是獨立工具 `Tedus-AI/Key-Component-Positioning-Tool`
（規劃書與使用者的決定在那邊的 `docs/PLAN.md`），使用者決定**外掛進 5G RRU**：**程式碼的單一事實來源是這裡的 `kcp/`**，獨立工具只是雛形，不再更新。

- **做法同 3D 模擬視圖**：分頁「📐 機構圖定位」（`#tab5`），**打開才載入** `kcp/dxf.js`、`kcp/calib.js`、`kcp/kcp.js`（`kcpLoadModule`）；
  畫面在 **Shadow DOM** 裡（`KCPmod.mount(#tab5-kcp, kcpHost)`），樣式 `kcp/kcp.css` 只作用在裡面，5G RRU 的 `.btn`、`.card` 影響不到它（反之亦然）。
  樣式表載入前先藏起來（不閃沒樣式的畫面）。進這一頁跟 3D 一樣自動收合參數控制台（`switchTab` 的 `isW`）。
- **資料進出**（`kcpData()` → `kcpApi.update`；每次 `recalc()` 都會叫 `renderTab5()`）：元件來自目前專案（`kcpRows`：cid、名稱、數量、分類、
  目前高度、`posW`／`posL`、E-Pad、導熱方式、排除）、PCB 長寬取參數控制台（`L_pcb`／`W_pcb`，沒填就擋）。`session`（`kcpSession`）＝換專案
  （載入／匯入本機檔／複製專案，`kcpReset()`）就 +1 → 模組全部重來、從紀錄還原；同一個專案只更新元件。
- **套用**（模組按「套用到 5G RRU」→ `kcpHost.onApply` → `kcpApply`）：
  - `Height(mm)`＝這一列點到的各顆裡**最高**那顆（溫度偏保守；使用者決定不在 AI-Thermal 拆列），四捨五入到 0.1 mm；
  - `layout3d.posW[_cid]`＝每顆橫向（陣列長度＝數量，編號由左到右，沒點的 `null`）；
  - 同一列高度差 > 2 mm（`Calib.rowSummary`）→ `layout3d.posL[_cid]`＝每顆的長度位置（給 3D）；否則刪掉 posL；
  - 元件標 `_hgt_src = { v, file, at }`（底線內部欄位）→ 元件設定的高度格標「📐 機構圖」，之後手動改掉 → 琥珀色「與機構圖不同」（`kcpSrcHtml`）；
  - 然後 `recalc()`；**要按「💾 儲存專案」才寫進資料庫**（跟在元件設定改高度一樣）。
- **`posL`（逐顆長度位置）**：
  - 3D（`viewer3d.js`）：有 `posL[i]` 的那一顆長度位置用它（**優先於**整列高度與 FDD 自動錯開；`o.dwg = true`），只能左右拖（`lockH`），
    3D 側欄那一列的高度格唯讀；tooltip 寫「取自機構圖」。**沒有 posL 的專案 3D 跟原本完全一樣**（使用者要求：前期照 5G RRU 的規則自動排，
    中期拿到機構圖才用點位更新）。
  - 元件設定：有 posL 的列高度格**鎖定**（＝最高那顆，`kcpHLockHtml`）＋ ✂「清除逐顆位置」（`kcpClearPosL`，回到整列一個高度、可以再改）。
  - `l3dToEdit`／`l3dFromEdit` **一定要帶著 posL**：沒帶的話在 3D 改任何東西（`r3dOnEdit`）都會把它丟掉（`tests/kcp.test.js` [F]）。
- **存檔**（`cloudSaveProject` 專案寫成功之後 → `kcpPersist`）：
  - 新開的圖面（`kcpFiles`，模組 `onFile` 交來的原始位元組）**gzip 壓縮**（瀏覽器內建 `CompressionStream`，不需要第三方套件）後上傳
    `ToolDatabase/KCP/<專案 id>/<時間>__<檔名>.gz`（`graphDb.uploadFile`，同 AI-Thermal 規格書的 `uploadSpec`）；範例 DXF 3,286 KB → 314 KB；
  - 工作紀錄寫 `kcp_layouts[專案 id]`（`setDoc`；紀錄沒變、也沒有新圖面 → 不寫）；寫不成功 → 仍算未存修改（`projClean+'#kcp-unsaved'`）。
  - 離線資料庫／本機模式：傳不上 SharePoint → 紀錄只記檔名與雜湊（`path: null`），存檔訊息寫「沒有上傳」；重開時請使用者開**同一個檔**（雜湊相同）才還原。
- **重開專案**：`cloudLoadOne` 讀 `kcp_layouts[id]`；模組自動下載（`graphDb.downloadFile`）＋解壓縮＋還原對位與點位；還原不算未存修改
  （`kcpDigest` 不含路徑、存檔時間）。複製專案、匯入本機檔：沒有紀錄（圖面屬於原專案；位置已經在元件與 layout3d 裡）。
- 座標定義、對位方式（點 PCB 外框／點三個角＋虛擬角）、圖層白話分組都在 `kcp/` 的程式註解與獨立工具的 `docs/PLAN.md`、`CLAUDE.md`；
  **橫向「左緣」＝從散熱器（鰭片）側看、I/O 端朝下時的左手邊**（＝3D 的 posW），機構圖多半從濾波器側畫 → 對位時一定要選從哪一面看（不給預設）。
- `Height(mm)` 與 `_hgt_src` **不必**在 `compMerge.js` 綁成一組：AI-Thermal 一律不寫 `Height(mm)`，`_hgt_src` 它也原樣保留（載入的元件物件照存）。
  兩個 5G RRU 同時改同一顆的高度時，衝突視窗選了手動的高度 → 標記照舊是機構圖的值 → 顯示「與機構圖不同」，這正是實際狀況。
- **④ 螺絲孔與缺口（2026-12-04，使用者要求）**：抓 PCB 的**鎖附孔**與板邊的**半圓缺口**（閃避外殼牆往內凸的螺絲柱），交給 3D 重畫。
  **案子中期拿到機構圖才用（可略過）；沒套用＝3D 照自己的規則**（使用者定義，跟 posL 同一個原則）。步驟順序 ①載入 ②對位 ③定位元件 ④螺絲孔與缺口 ⑤套用
  （DOM 上 ④ 是 `data-step="6"`、⑤ 是 5 —— 為了不動原本的編號與紀錄）。
  - **找的規則在 `kcp/calib.js`**（純函式、有單元測試）：
    - `findHoles`：板內的圓（CIRCLE、凸度折線圍成的整圓、攤平成 12 段以上的圓），直徑 `HOLE_D` 1.8～8.5 mm，整個圓在板內（離板邊 0.2 mm）；
      同心（0.15 mm 內）的併成一個：孔徑＝最小那圈（鑽孔）、`ring`＝最大那圈（焊盤）。`holeGroups` 依孔徑（0.1 mm）分組，
      **預設只採用 `HOLE_DEF` 2.6～4.6 mm（M2.5～M4 的過孔）**，其他組預設不用、勾一下整組採用。
    - `findNotches`：板框上的圓弧（ARC 與折線的凸度段；`arcList` 把同圖層、同圓心同半徑、首尾相接的接成一段 —— Allegro 常把一個缺口切成幾段），
      半徑 `NOTCH_R` 3～20 mm、掃角 ≥ 40°、中點凹進板內 ≥ 0.3 mm 且比圓心更裡面（排除外凸的板角圓角）、兩端離板邊 ≤ 2 mm（排除接地帶之類的同心圓弧）、
      圓心往內 ≤ R。同一個圓心 0.5 mm 內只留一個：板框圖層優先 → 兩端最貼板邊 → 半徑小的。`notchEdge` 判斷在哪一邊／哪個角（與 3D 的 `dwgSide` 同一套編號）。
    - `kcp/dxf.js` 的 LWPOLYLINE／POLYLINE 凸度段另外留下 `arcs`（世界座標的圓心、半徑、逆時針 a0→a1；圖塊等比變換才有，鏡像會把角度反過來）。
  - 畫面：打開 ④ 自動從對位好的圖找（換圖面 → 那張圖的 ④ 清掉）；孔依孔徑分組勾選、缺口逐個勾選；**圖上點記號＝採用／不用、點沒抓到的圓或圓弧＝加進來**
    （只認畫面上看得到的線：鑽孔、焊盤圖層預設關著）；缺口琥珀色虛線圓＋圓心十字。底下寫「3D 目前：自動／照機構圖」＋「清除（3D 回到自動）」（`kcpClearMech`）。
  - **採用的孔要一眼看得出來**（使用者回報 2026-12：原本是青綠細線圈，跟圖面的焊盤、過孔同色，整張看時找不到；看過 5 種試作後選方案 D）：
    採用＝**橘色實心環**（`OV().hole`，深色 `#ff8a3d`／淺色 `#c2410c`；避開圖層常用的青／綠／紫，紅色留給錯誤）＋白邊＋外圈底色描邊，外徑＝焊盤、最小 6 px，
    中間挖空＝孔本身（放大時看得到底下的圖面）；不用＝灰色細虛線圈。**進 ④ 時圖面淡化**（`mechFade`：線條、文字、點 × 0.28；只在 ④、只在找過孔且已對位的那張圖），
    開關「淡化底圖」（`#mech-dim`，預設開，只在這次檢視、不存）；開關上面一行圖例（採用的孔／不用／缺口）。DXF 全是細線 → 實心的東西＋淡化的底圖，不管圖面什麼顏色都跳得出來。
  - **套用**（⑤，跟元件一起；沒點元件只做 ④ 也可以）：`kcpApply(rows, mech)` → **`layout3d.mech = { holes: [[h, w, 孔徑, 焊盤外徑]], notches: [[h, w, R]], file, at }`**
    （mm、0.01；h＝距 I/O 端板邊、w＝距左緣，跟 posW 同一套座標）。孔、缺口都不用再套用 → 刪掉 mech（3D 回到自動）。要按「💾 儲存專案」才寫進資料庫。
    `l3dToEdit`／`l3dFromEdit` 帶著 mech（同 posL）；`kcpDigest` 含 `mech`（勾選改了算未存修改）。
  - **3D**（`viewer3d.js`，`mechOf` 檢查格式，不對就當沒有）：
    - 分模面螺絲＝圖面的缺口（`dwgSpots`，`LAY.screws` 每一支帶 `dwg`）：PCB 缺口半徑＝圖面 R（`rN`）、螺絲柱 `rb = max(SC_TAP + 1.5, R − NOTCH_C)`、
      膠條繞孔半徑跟著縮、屏蔽罩缺口＝`rb + SHD_NOTCH_C`。圓心離牆比螺絲柱半徑遠 → 加大圓角讓螺絲柱接到牆、提醒「螺絲柱離牆」（`far`）；
      圓心在殼外 → 提醒（`out`）—— 多半是參數控制台的防水邊距跟圖面對不上。`omegaLoop` 的半徑與圓角可以是每一支螺絲各自的（函式）。
    - PCB 鎖附孔＝圖面的孔（`LAY.holes0`，孔徑＝圖面、焊盤＝圖面）；有屏蔽罩 → 每一個孔就是一支屏蔽罩螺絲（`dwg`，照圖面、不往外框挪；
      離牆交點 4 mm 內算那個交點的種類，壓在隔牆上的 `wall`，其餘螺絲柱 `post`），**不再自動放在牆的交點**。
    - 「假設」分頁 ⑦「螺絲孔與板邊缺口」寫出來源與提醒；屏蔽罩分頁、3D PDF 的說明寫「取自機構圖」。
- 還沒做：AI-Thermal 的 CLAUDE.md schema 表補 `kcp_layouts`、`layout3d.posL`／`mech`；PDF、DWG。
- 契約測試：`tests/kcp.test.js`（合成的缺角板子 `tests/fixtures/notched-board.dxf`：四角 R8、長邊中間 R6 的缺口、8 個 Ø3.3 鎖附孔＋2 個 Ø2.0 干擾孔；78 項：
  載入、對位、定位、套用、存檔＋gzip 上傳、重開還原、3D 逐顆位置（WebGL）、✂、離線模式、④ 找孔與缺口／勾選／點圖加入／標記與淡化底圖（讀畫布像素）／套用／存檔還原／3D 照圖面／清除／只做 ④）；
  `tests/kcp-calib.unit.test.js`（對位數學＋找孔、找缺口、DXF 凸度圓弧在旋轉／鏡像圖塊裡的座標）。

### 限溫對象（`Limit_Ref`：Tj／Tc）與允許溫升基準 ⚠️ 兩個工具共用

「限溫」指的是 Tj（晶片接面）還是 Tc（外殼／本體）。原本是本工具寫死的名稱規則（PWR 類或名稱含 ddr → Tc），
而且允許溫升不管 Tj 或 Tc **一律扣 P×Rjc**：Tc 類元件 Rjc > 0 時允許溫升被低估，可能錯當成瓶頸、散熱器算太大。

- **每元件欄位 `Limit_Ref`**：`'Tj'`／`'Tc'`；**沒有 key＝自動判定**（選「自動」一律 `delete`，不寫 `''`）。
  兩個工具都能改（限溫欄底下的小下拉：`自動·Tc`／`Tj 接面`／`Tc 外殼`，「自動」直接寫出判定結果）。
  值不認得時下拉補「（未知值）」選項，不靜默改掉；計算照自動判定。
- **單一事實來源 `CompMerge.limitRef(comp, cat)`**（在兩邊逐字相同的 `compMerge.js`）：有填照填的；沒填 →
  1. AI-Thermal 的元件類型：`DDR`、`eMMC`、`SFP`、`GPS module`、`Power Modules`、`filter`、`CR` → Tc；
     `Final PA`、`Driver`、`Pre-driver`、`BFIC`、`UDC`、`BFIC-Driver`、`Synthesizer`（毫米波，2026-12 AI-Thermal 新增的類型）、`DC-DC`、`LDO`、`HOTSWAP`、`Power MOSFET`、`CLK IC`、`CPU`、
     `Baseband Processor`、`CLK buffer`、`Ethernet Transceiver`、`retimer` → Tj；
  2. 沒有類型／類型不在清單 → 舊規則：PWR 類、名稱含 DDR 或 SFP → Tc，其餘 Tj。
  回傳 `{ ref, auto, why }`；`cat` 吃得下兩個工具的寫法（`pwr`／`PWR`／`pwr_data`）。
- **計算（`calcThermalResistance`）**：`Temp_Label = limitRef(...).ref`；內部溫降 `Drop` ＝ 從判定溫度的位置到散熱器：
  Tj → `P×(Rjc＋R_int＋R_TIM)`、**Tc → `P×(R_int＋R_TIM)`**；允許溫升 ＝ 限溫 − 局部環溫 − `Drop`。
  `computeAll` 的 `T_ref` 依 `Temp_Label` 取 Tj 或 Tc。結果：**每一顆的裕度 ＝ 允許溫升 − 散熱器溫升**、
  溫升組成各段加總 ＝ `T_ref − T_amb`（`tests/limit-ref.test.js` [C] 的契約）。
- 真實資料影響（備份 7 個可計算專案＋內建範例）：體積、瓶頸、每列允許溫升與裕度**完全不變**；只有循環器、腔體濾波器、
  SFP 的標示由 Tj 改成 Tc（它們 Rjc 都是 0）。Tc 類 Rjc > 0 的只有被擋下計算的 CB-GN-HB-2X2M-2B（DDR／SFP 的 0.5 是舊罐頭值）。
- 快選白名單 `VARIANT_CARRY` 含 `Limit_Ref`（22 項）；Excel 匯出在限溫後面多一欄「限溫對象」（沒指定寫「自動 Tc（依據）」）；
  PDF 元件清單的限溫寫成「95 Tc*」（`*`＝自動判定）。

### 限溫疑似範例值（`CompMerge.limitSuspect`／`_limit_ok`）：只提醒、不擋計算

限溫明顯不像實際規格，多半是從內建範例或舊資料帶過來還沒改（內建範例的 SFP、Cavity Filter 都是 200 °C，
備份裡 8T8R-40W／50W 的 SFP、5 個專案的 Cavity Filter 原封不動沿用）。限溫偏高會讓散熱器算得偏小。

- 規則（`LIMIT_SUSPECTS`，兩個工具共用）：光模組（類型 SFP 或名稱含 sfp／光模組）> 85 °C；DDR > 105 °C；
  功放以外（類型不是 Final PA／Driver／Pre-driver、名稱也不像 PA／driver／amp／GaN／LDMOS）≥ 200 °C。
- **琥珀色**（不是紅色：紅色留給擋計算的錯誤）：元件設定頂部 `#limit-suspect-banner` 逐顆列出（點限溫跳過去）、
  限溫格虛線框＋「⚠ 疑似範例值 [確認]」；詳細分析的限溫格標 ⚠；PDF 標 (?) 並在元件清單下列出。按 👁 排除的不列。
- 「確認是實際值」（先 `confirm`）→ 寫 **`_limit_ok` ＝ 當時的限溫數字**。之後限溫改成別的值會再提醒、改回來不提醒。
  `_limit_ok` 是底線開頭的內部欄位：兩個工具都會寫、都原樣保留，**不列入 carry 白名單**（快選出來的要重新確認）。
- 契約測試：`tests/limit-ref.test.js`；規則本身在兩邊共用的 `tests/comp-merge.unit.test.js` [M]／[N]。

### PDF 字型缺字：`pdfSafeText`／`pdfSanitize`

PDF 的中文字型是 fontsource 的 Noto Sans TC **「chinese-traditional」子集**：**沒有**全形標點（（）：，／＝）、
箭頭（→）、幾何符號與 dingbats（▲ ● ■ ✓ ✖ ◆ ⚠）、希臘字母（η）與 emoji；pdfmake 又不會換字型 → 印成方框
（原本「防水邊距（T/B…）」「界面材料類型（下方為型號）」就是方框）。有的：半形 ASCII、`° × ÷ — − – · • …`、`、「」`。

- `generatePDFReport` 在 `createPdf` 前對整份 `content`（與頁首頁尾函式的回傳）跑 `pdfSanitize`：全形 → 半形、
  `→`→`->`、`≥`→`>=`、`η`→`eta`、圈數字 `①`→`(1)`，其餘符號拿掉。只在用 `NotoSansTC` 時套用；`image`／`canvas` 不碰。
- 所以 PDF 文字**可以**跟畫面共用同一份字串（例如 `riskNotes`），不必另寫一份半形版；但**不要依賴符號傳達意思**
  （圖示會被拿掉）—— PDF 的狀態用「文字＋底色」，圖例色塊用表格格子的 `fillColor` 畫。
- 要加新符號前先查字型：`fontTools` 讀 `chinese-traditional-400-normal.ttf` 的 cmap。

### `R_jc`（熱阻 Rjc）：AI-Thermal 推導過就鎖定

熱阻是**規格書的值**，單一事實來源在 AI-Thermal Tab1 的熱阻表（θJC）。在本工具改它只會被
AI-Thermal 下次存檔覆寫，還讓兩邊數字對不起來 → `rjcCellHtml` 改成：

| 情況 | 畫面 |
|---|---|
| 有 `comp._rjc_from`（AI-Thermal 推導過）| **鎖定的純參照值**：白底黑字文字 ＋ 小 🔒，左側保留藍邊；tooltip 寫出取自哪一筆 θJC、量測條件（讀 AI-Thermal 寫的 `comp.Rth`，本工具只讀不寫），並指路回 AI-Thermal |
| 沒有標記（本工具新增／AI-Thermal 沒推導過）| 照舊是可輸入的數字欄 |
| 有標記但**值是空的**（標記殘留、值被清掉）| 可輸入 ＋ 紅框「必填」——不可把一個空值鎖起來讓人改不了（Rjc 是必填欄位）|

- **不可用反灰 `disabled` input**（UX 慣例 2：純參照值要白底黑字看得清楚），也**不給 ✂ 逃生口**
  —— 這欄的逃生口是「回 AI-Thermal 改 θJC」，不是就地改。
- `.rjc-ref` 必須 `white-space:nowrap`：數值與 🔒 換行會把整列撐高（行內圖示踩過這個坑）。
- 鎖定只影響「能不能改」，計算照舊：`Tj = Tc + P×R_jc`。
- 📋 複製元件會沿用標記（同一顆元件的規格書值）→ 仍鎖定；「從資料庫快選」不帶底線開頭的
  內部標記 → 快選出來的新元件可自行輸入（`VARIANT_CARRY` 刻意不含標記）。
- 圖例文案要跟著分開講：可編輯的推導欄位是「會被覆寫」，Rjc 是「鎖定不開放修改」。
- AI-Thermal 依**主散熱路徑**取 θJC（`IC top` → θJC,top；`Copper Coin`／`Thermal Via` → θJC,bottom；`Metal Face` 不分上下），
  熱阻表沒有對應的那一筆才暫用另一筆。本工具看 `Board_Type` 與 `_rjc_from` 對不上時，在鎖定值旁標琥珀色 ⚠
  （tooltip 說明「應該用哪一筆、Tj 可能被低估，請到 AI-Thermal 補上」）。只讀現有欄位，不新增 key。

### AI-Thermal 推導欄位的來源標記

`Board_Type`／`Pad_L`／`Pad_W`（Tab2 主散熱路徑）與 `R_jc`（Tab1 熱阻表的 θJC）由 AI-Thermal
推導。這些欄位在本工具仍可編輯，但下次從 AI-Thermal 存檔時會被覆寫 → 元件清單以
**欄位左側藍邊＋tooltip**（`derivedAttrs`／`.derived-src`）標出來源，表格上方給一行圖例。
判斷依據是 AI-Thermal 寫在元件物件上的內部標記，本工具**只讀不寫**：

| 標記 | 意義 |
|---|---|
| `_bt_from = 'heatDirection'` | `Board_Type` 來自 Tab2 主散熱路徑 |
| `_pad_from = 'epadSize' / 'heatSourceSize' / 'none'` | `Pad_L`/`Pad_W` 的來源尺寸 |
| `_rjc_from = 'JC_bot' / 'JC_top'` | `R_jc` 取自熱阻表的哪一筆 θJC |
| `_tim_from = 'timType'` | `TIM_Type`／`TIM_Model` 來自 TH/ME 頁的「TIM Type」（＋型號）；Tab2 改回「—」時 AI-Thermal 拿掉標記 |

標記是底線開頭的內部欄位，**不列入 carry 白名單**（快選複製出來的元件不帶標記，
等 AI-Thermal 下次推導時再標）。`_tim_from` 在三方合併裡跟 `TIM_Type`／`TIM_Model` 綁成一組（`compMerge.js` 的 `GROUPS`）。

> ⚠ **已改（使用者要求，2026-11 元件表唯讀之後）**：元件表的數值全部取自 AI-Thermal → 儲存格**不再加任何標記**（藍邊、🔒 都拿掉），
> 表格上方一句話（`.ro-legend`，每個分類都顯示）：「表中數值皆取自 AI-Thermal，這裡只需填寫「元件相對高度」；其他欄位要修改，請回 AI-Thermal 修改。」
> 表格下方原本的重複說明也拿掉。來源細節照樣在各儲存格的 tooltip；⚠ 類的提醒（Rjc 與導熱方式對不上、限溫疑似範例值、缺值）照留。以下是改之前的描述。

**畫面（使用者要求，2026-11）**：所有 AI-Thermal 自動帶入的儲存格只用**同一個標記**（左側藍邊，`.derived-src`／`.via-k-eff`），
儲存格旁**不另寫「AI-Thermal」字樣**（板厚、K_eff 底下原本都有，畫面太亂）；元件表上方一行**有底色的圖例**
（`.derived-legend`：「有這個標記的儲存格是由 AI-Thermal 自動帶入的值」，細節在各儲存格的 tooltip）。圖例在這個分類有任何標記時才出現
（推導欄位、介面材料、K_eff、取自 AI-Thermal 的板厚）。K_eff 一律在導熱方式下拉的**下一行**（使用者：並排太長），寬度只包住文字（`display:table`），藍邊貼著 K（原本整格寬、藍邊離文字很遠）。
- **數量、單顆功耗、限溫不標**：它們是兩個工具共寫的同一個欄位（兩邊都能改、存檔三方合併，不會被對方覆寫），不是推導值。

### 元件表唯讀：5G-RRU 不改 AI-Thermal 的值（使用者決定，2026-11）⚠️ 改元件表前先看這裡

使用者：「5G RRU 的元件列表基本上就是讀取 AI-thermal 的資料，所以我希望 5G RRU 這邊不要去改動到 AI-thermal 的值」，並選了「全部唯讀」。

- **元件表只有「元件相對高度」（`Height(mm)`）可以改**；板厚由參數控制台／AI-Thermal 分類板厚帶入（本來就是推導值）。
  名稱、數量、單顆功耗、限溫、限溫對象、導熱方式、E-Pad、Rjc、介面材料（類型＋型號）一律是**唯讀文字**（`roCellHtml`：白底深字，不是反灰 input）。
- 唯讀格的狀態：缺值 → 紅框「未填」＋tooltip 指路到 AI-Thermal 的哪一頁（`AI_FIELD_HOME`／`aiHomeOf`）；疑似舊預設值 → 紅虛線；
  限溫疑似範例值 → 琥珀虛線；AI-Thermal 推導值 → 左側藍邊（同一個來源標記）。`tabindex="0"` → 缺值橫幅點欄位名稱跳得過去（`jumpToMissing`）。
- **新增／刪除／複製／從資料庫快選元件的入口拿掉**（表格下方改成一行說明 `.ro-note`）；操作欄只剩 👁（排除＝本工具的 `_excluded`，不動 AI-Thermal 的值）。
  「解除參照」鈕拿掉；Pad2 遷移橫幅不再提供「套用遷移」，改成指路到 AI-Thermal TH/ME 頁。
  仍可在本工具按的只有寫**標記**的鈕：「確認是實際值」（`_defaults_ok`）、限溫「確認」（`_limit_ok`）—— 不改任何值。
- **存檔第二道保險 `aiOwnedFromDb(fields, cur)`**：存回同一個專案時，`AI_OWNED_FIELDS`（上面那些欄位＋`_bt_from`／`_pad_from`／`_rjc_from`／`_tim_from`）
  一律換成資料庫裡的值（沒有 key 就刪 key），用 `_cid` 對、舊資料用名稱對。新專案／匯入本機檔／複製專案沒有可以對照的資料 → 不做。
  合併**之前**也先對「我的」那一份做一次 `aiOwnedFromDb(fields, projBase)`（＝載入時的值，等於「我沒改」）→ 這些欄位合併時一律採用資料庫的值、照常算進「併入資料庫最新的 N 項修改」，**不會為它們跳衝突視窗**（衝突只會出現在元件相對高度這類本工具自己的欄位）。
- `addComp`／`removeComp`／`copyComp`／`addFromVariant`／`updateComp`／`updateCompNum`（非高度）／`timMigratePad2` 等函式還在（測試與舊流程用），只是畫面沒有入口。
  下面「快選參照」「carry 白名單」「`Pad2` 遷移」等段落描述的是這些函式的規則，入口已不在本工具。
- **介面材料**：類型與型號都是唯讀文字；表格容器 ≥ 1400px（24 吋）時兩個**並排**、k／t 來源在下一行（使用者要求，同原本可編輯時的排法），較窄時上下疊。
- 契約測試：`tests/readonly-comp.test.js`。

### 每元件欄位的歸屬（同一顆元件物件由兩個工具共寫）

| 欄位 | 誰有畫面可編輯 |
|---|---|
| `Component`、`Qty`、`Power(W)`、`Limit(C)`、`Limit_Ref` | **只有 AI-Thermal**（2026-11 起 5G-RRU 唯讀，見「元件表唯讀」）|
| `Height(mm)` | 只有 5G-RRU（AI-Thermal 一律不寫）；📐 機構圖定位「套用」時也寫（同一列取最高）並標 `_hgt_src` |
| `Thick(mm)` | 只有 5G-RRU，且**由 AI-Thermal 的分類 PCB 板厚（Thermal Via）／參數控制台的 PCB 板厚度／銅塊厚度推導**（見「Thick(mm)」一節）；AI-Thermal 一律不寫 |
| `Board_Type`、`Pad_L`、`Pad_W`、`TIM_Model`、`TIM_Type` | **只有 AI-Thermal**（Tab1/Tab2 推導；5G-RRU 唯讀，見「元件表唯讀」）|
| `R_jc` | **有 `_rjc_from` 且有值時本工具鎖定不可改**（見下節）；沒有標記（或值是空的）才可自行輸入 |
| `Type`、`Power_RT(W)`、`TV_ID_mil`、`TV_Qty`、`Temp_Sensor`、`Local_Qty`、`Remote_Qty`、`note`、`Rth`、`SpecFile` | 只有 AI-Thermal（本工具不顯示但原樣保留）|

> 內部欄位（底線開頭，兩個工具都原樣保留、不列入 carry 白名單）：`_cid`（元件 id，存檔三方合併配對用，
> 兩邊都會補發）、`_defaults_ok`（本工具寫：確認過不是舊預設值）、`_rjc_from`／`_bt_from`／`_pad_from`
> （AI-Thermal 寫：推導來源）、`_excluded`、`_ref_*`（兩個工具的快選參照；來源不存在時存檔會清掉，見「快選參照」）、`_renamed_from`（本工具寫：改過名的元件，
> AI-Thermal 以名稱當 key 的資料還掛在哪個名稱底下；AI-Thermal 搬完就清掉，見「元件改名」）、`_limit_ok`（兩邊都會寫：
> 使用者確認「限溫疑似範例值」其實是實際規格時，記下**確認的那個限溫數字**，見「限溫對象」一節）。

⚠ **「從資料庫快選」的 carry 白名單兩邊都必須列全上表所有欄位**（本工具的 `VARIANT_CARRY`
／AI-Thermal 的 `SG_VARIANT_CARRY`，目前各 22 項）。漏列的 key 快選時就不會被帶過來（本工具已不套分類預設 → 變成缺值被必填檢查擋下；
AI-Thermal 專屬欄位則是整個掉失），複製完再存回共用 DB 就等於把對方工具填的真實值丟掉。新增任何每元件欄位時，
**同一個 commit 內要把它加進本工具的白名單，並在另一個 repo 同步補上**。
物件／陣列欄位（`Rth`、`SpecFile`）carry 時必須深拷貝（`carrySrc`）。
`SpecFile` 是檔案參照不是複本（實體檔在來源專案的 `SPEC/<專案名>/` 底下）→ 快選帶入時標
`SpecFile._from = <來源專案名>`，AI-Thermal 才知道換檔／刪除時只能解除參照、不可刪來源檔。

#### ⚠ `SpecFile` 可能是陣列（一顆元件多份規格書）

AI-Thermal 已支援「一顆元件多份規格書」（datasheet／application note／errata）。
欄位仍叫 `SpecFile`，但**形狀隨份數變**：

| 份數 | `comp.SpecFile` |
|---|---|
| 0 | key 不存在 |
| 1 | `{ path, name, at, by, _from? }` ← 與舊格式相同 |
| ≥2 | `[{ … }, { … }, …]` |

本工具**不顯示規格書、只原樣保留**，但快選複製元件時一定要把**每一份**都標上來源：
`addFromVariant` 走 `specMarkFrom(src, v.originProjectName)`（單一物件與陣列都逐份標）。
⚠ 原本寫成 `if(src.SpecFile && src.SpecFile.path) src.SpecFile._from = …` —— 那隻認單一物件，
遇到陣列會整批漏標，AI-Thermal 之後會把那些檔案當成本專案自己的而**刪掉來源專案的原始檔**。
新增任何會碰 `SpecFile` 的程式碼時，兩種形狀都要處理（AI-Thermal 端對應 `sgSpecList()` /
`sgSpecStore()` / `sgSpecMarkFrom()`）。

#### 快選參照（`_ref_*`）：來源名稱用 id 查、來源不存在就清掉 ⚠️ 兩個工具共用規則

快選時元件上記下 `_ref_origin_id`（來源專案 id）、`_ref_origin_project`（**當時的名稱**）、`_ref_locked`（瓦數鎖定）；
規格書每一份的 `_from`、AI-Thermal 的 `_pd_meas_from` 也是當時的名稱。使用者回報兩件事：
① 來源專案改名後（兩個工具都只改 `project_name`、id 不變）還是顯示舊名稱；
② 來源已經不存在（專案被刪、或來源裡已經沒有同名元件 —— 多半是這顆快選後改了名、已經是另一顆料）還寫著「曾參照自 X」。

- **判斷在兩邊逐字相同的 `compMerge.js`**：`CompMerge.refOrigin(comp, projects)` → `{ id, name（目前名稱）, stored, gone }`，
  `gone` ＝ `'project'`（來源專案已刪除）／`'comp'`（來源專案三類都找過、沒有同名元件）／`false`；
  `CompMerge.refTidy(comp, projects)` 存檔時整理。`projects` 沒讀到就傳 `null` → **不判斷失效**（不在不確定時刪參照）。
- 畫面（`refInfoOf`／`refLockedOf`，名單＝`refProjects`，`loadVariantsCache` 讀專案時順手存、只讀）：
  「↩ 參照自／曾參照自」顯示**來源目前的名稱**，tooltip 寫出快選當時的名稱；**參照失效 → 整個不顯示、瓦數不鎖**。
- 存檔（`cloudSaveProject`）：先讀一次 `getCollection('projects')`（讀不到 → 沿用 `refProjects`），在 updateDoc 的
  fields 函式裡、合併**之後**對要寫的那份 `refTidyFields`：還在 → 換成目前名稱（`_pd_meas_from`、規格書 `_from` 等於舊名稱的一起換）；
  失效 → 拿掉 `_ref_origin_project`／`_ref_origin_id`／`_ref_locked`（瓦數照留）。合併後才做 → 不跳衝突。
  有清掉時存檔提示多一行「清掉 N 顆元件的失效參照」。**規格書的 `_from` 不拿掉**（AI-Thermal 刪除時的保護標記：檔案在別的專案資料夾）、
  路徑也不動（實體檔沒有搬）。
- AI-Thermal 同一套（`sgRefInfo`／`sgRefTidyAll`，見它的 CLAUDE.md「快選參照的來源專案名稱用 id 查」）。
- 契約測試：`tests/ref-origin.test.js`；規則本身在共用的 `tests/comp-merge.unit.test.js` [O]。

#### ⚠ 元件欄位**不補預設值**：缺必填 → 告警並擋下計算（`compMissing`／`listMissing`）

標準流程是 **AI-Thermal 先建資料 → 本工具讀同一個專案算體積**。AI-Thermal 刻意不寫本工具專屬欄位
（`Height(mm)`／`R_jc`…），專案也可能還沒維護完整。原本載入時會補分類預設值（Height 250、Rjc 1.5、
限溫 200…）讓計算跑得動 —— 使用者明確要求拿掉：**預設值若是錯的，算出來的體積就是錯的，還不容易被發現。**

> 使用者原話：「參數控制台填預設值可以，元件設定那邊不需要；沒填就是使用者必須要注意到，否則不能計算。」

**必填規則**（`REQ_ALWAYS`／`REQ_IF_POWERED`）：

| 條件 | 必填欄位 |
|---|---|
| 一律 | `Qty`、`Power(W)`（沒有就不知道熱負載）|
| `Qty × Power ≠ 0`（或還不知道）| 另加 `Height(mm)`、`Limit(C)`、`R_jc`、`Board_Type`、`TIM_Type`、`Pad_L`、`Pad_W` |
| 明確填 0 瓦／0 顆 | 不產生熱 → 其餘免填（Tab1／PDF 表格裡算不出的值顯示「—」，不印 NaN）|
| 按 👁 排除（`_excluded`）| 不檢查 |

- **0 是「有填」**（例：Cavity Filter 的 E-Pad 0×0、Rjc 0 是既有建模慣例）；只有「沒有 key／空字串／非數字」算沒填。
- `TIM_Model` 不必填（沒選型號就用參數控制台的 `K_<Type>`／`t_<Type>`，那是允許預設值的地方）；
  `Thick(mm)` 也不在清單裡（每次 `recalc()` 由 `applyThickFromGlobals()` 從參數控制台帶入）。
- **擋下計算**：`computeAll` 開頭 `listMissing(comps)` 有東西就回 `{…emptyCalcResult(), blocked:true, missing}`，
  不產生任何計算列。Tab1／Tab2（體積框顯示「無法計算：必填欄位未填」）／Tab3／敏感度掃描與 Tornado
  一律顯示同一份 `calcGateHtml(missing)`；PDF 報告拒絕產生並列出缺什麼；載入／匯入時的 alert 也附上缺值摘要。
- **畫面**：元件設定頂部紅色橫幅（`#comp-missing-banner`）逐顆列出元件與欄位，**點欄位名稱 →
  `jumpToMissing` 切到該分類、捲到該列、聚焦那一格並閃一下**。缺值格：數字欄**空白**（不可再顯示 0，
  看起來像有填）＋紅框＋placeholder「必填」；下拉放「— 請選擇 —」佔位（不讓瀏覽器顯示成清單第一項）。
  紅色 = 擋下計算的錯誤狀態（紅色保留給錯誤）。
- **清空數字欄＝刪 key**（`updateCompNum`），不可寫 0：0 是一個值，缺值會被當成有填而靜默算下去。
- **新增元件只給名稱**（`addComp`）；**從資料庫快選**不再套分類預設（`makeComp` 已移除），
  來源沒填的欄位就讓它空著；來源瓦數是 `''` 不帶、也不鎖瓦數（`_ref_locked` 只在有值時成立）。
- `normalizeComps()` 仍要在 `cloudLoadOne`／`handleFileLoad`／`init` 指派完 `components.*` 後呼叫，
  但**只做型別整理**：字串數字轉 number、`''`／`null`／非數字 → 刪 key、清掉舊版 `_filled`。**不補任何值。**
- 舊版的 `_filled`／琥珀色「自動補值」機制已整個拿掉；`_buildProjectFields` 仍會剝掉殘留的 `_filled`。
- 契約測試：`tests/comp-normalize.test.js`。

#### ⚠ 參數控制台的值不合理：一樣擋計算（`listBadGlobals`）

Code review（2026-11）發現：`readGlobals` 是 `parseFloat(el.value)||0` —— **清空的欄位被當成 0，而且照算**：環境溫度清空 → 以 0 °C 計算；
Via K 清空 → `kb>0` 不成立、`R_int` 直接變 0；PCB 板厚／銅塊厚度 0 → `R_int = 0`；安全係數 0 → 鰭片高 0 卻照樣列出體積。
都是偏樂觀、畫面上又看不出來的結果（參數控制台「可以用出廠預設」不等於「清空了也照算」）。

- 規則（`GLOBAL_REQ_ALWAYS`／`GLOBAL_REQ_VIA`／`GLOBAL_REQ_COIN`，`listBadGlobals(p, comps)`）：
  - 一律：環境溫度要**有填**（0、負值都可以；`readGlobals` 另外記 `G._emptyIds`＝清空的欄位，因為空白與 0 在 `G` 裡分不出來）；
    安全係數、PCB 長寬、基板厚、air gap、鰭片厚度 > 0。
  - 有發熱且沒排除的 **Thermal Via** 元件：Via K、Via 製程係數 > 0；它的分類要有 AI-Thermal 的 PCB 板厚（`pcb_thickness`，沒有 → 擋計算）。
  - 有發熱且沒排除的 **Copper Coin** 元件：銅塊長／寬／厚、錫片 K > 0，有效面積率在 0～1。
  - 沒有對應元件就不檢查（用不到的參數不擋）。出廠預設與備份裡 8 個專案的 `global_params` 全部符合 → 既有專案不受影響。
- 處理：`computeAll` 回 `{blocked:true, missing, badGlobals}`；所有擋計算的畫面共用 `calcGateHtml(missing, badGlobals)`
  （元件設定橫幅、詳細分析、視覺化報告、3D、敏感度分析），PDF 拒絕產生並寫出是哪個參數。側欄那一格紅框（`.sb-bad`＋`aria-invalid`，`markBadGlobals`），
  提示裡的參數名稱可以點（`jumpToGlobal`：打開收合的側欄與區段、聚焦那一格）。
- `_emptyIds` 是底線開頭的內部記號：不在 `PROJECT_GLOBAL_KEYS` → 不會寫進 `global_params`。
- **新增「會進分母或決定熱阻」的參數時，要一起加進對應的 `GLOBAL_REQ_*`。**
- 契約測試：`tests/globals-guard.test.js`。

#### ⚠ 疑似舊版罐頭預設值：一樣擋計算（`compStamped`／`_defaults_ok`）

2026-09-18 以前，AI-Thermal 建立元件時會自動塞一組分類預設值（它的 `SG_DEFAULTS`，已移除）。那些元件
「有值」，上面的必填檢查擋不下來，但值幾乎可以確定不是實際值 —— 正是使用者擔心的「填了預設值但是錯的」。
備份實測：Cygnus-V2-62.5dB 的 40 顆元件全中（39 顆 Digital＋1 顆 PWR），其他 7 個專案最多只有 4 欄碰巧相同。

- 判斷：**7 個欄位全部**等於該分類的舊預設（`STAMPED_FIELDS`／`STAMPED_DEFAULTS`：
  RF 250／10×10／Copper Coin／200／1.5／Grease、Digital 50／10×10／Thermal Via／100／0.5／Putty、
  PWR 30／20×20／None／95／0／Grease）。**這組是歷史值，刻意寫死**，不可改成引用 `RF_DEFAULT` 之類的常數。
- 不列入：0 瓦／0 顆、按 👁 排除、`_defaults_ok === true`、只有部分欄位相同、缺必填欄位的（先歸「必填」那段）。
- 處理（使用者選的方案 A）：**視同未填、一樣擋計算**。`listMissing` 回 `kind:'stamped'`；告警分兩段
  （「必填欄位還沒填」／「疑似舊版自動帶入的預設值」），後者每顆有「✓ 確認是實際值」鈕；元件表 7 格
  **虛線紅框**（值照常顯示，與「沒填」的實線紅框區隔）、名稱下方也有確認鈕；PDF 拒絕產生時列出。
- 解除：改掉任一格（組合不再相同）→ 自動解除；或按確認（先 `confirm` 列出 7 個值）→ 寫
  **`_defaults_ok: true`**（跟著元件存進共用 DB，AI-Thermal 原樣保留）。`_defaults_ok` 是底線開頭的內部欄位，
  **不列入 carry 白名單**（快選出來的新元件要重新確認）；📋 複製同一顆元件會沿用（同樣的值）。
- 契約測試：`tests/stamped-defaults.test.js`（含備份真實資料的判斷結果）。

#### ⚠ 數字欄位一律先轉成 Number（`Pad_L + Thick(mm)` 是加法）

`calcThermalResistance` 開頭用 `_num()` 把 `Qty`/`Power(W)`/`Height(mm)`/`Pad_L`/`Pad_W`/
`Thick(mm)`/`Limit(C)`/`R_jc` 全部轉成數字。少了這一步，值若是字串就會**字串相接**：
`"7" + "2" = "72"` → 擴散面積算成 72×72mm（正解 9×9），熱阻被低估近 8 倍，
而且**不噴 NaN**、圖表照樣畫得出來 —— 靜默樂觀，比 NaN 更危險。
`_num()` 對真的沒有值回 `NaN`（讓它在畫面上現形），不偷偷當 0。

⚠ **空值一律「不寫 key」，不可寫 `''`**：`calcRow` 對空字串多半不噴 NaN 而是**靜默算成 0**
（`Thick` 空 → `R_int`=0、`Pad_L/W` 空 → 面積用字串算出假值、`Limit(C)` 空 → 裕度變超大負數），
方向是**低估熱阻＝樂觀**，比 NaN 更危險。取消 TIM 選型／換 TIM 類型、清空數字欄時一律 `delete` key；
載入時 `normalizeComps` 也會把別的工具寫進來的 `''` 刪掉，交給必填檢查擋下。

### 規則

1. **存 project 一律用 `updateDoc('projects', id, fields)`，不要用 `setDoc`。**
   `setDoc(col, id, data)` 是「整顆 document 替換」，會把其他工具寫進去但你不認識的欄位全部抹掉。
   `updateDoc` 在 `fileDb` / `graphDb` 都是 shallow merge，是安全做法。
2. **`global_params` 是 nested object，shallow merge 救不了它。** 寫之前要先 `getDoc` 把舊的 `global_params` 撈出來，把自己的 keys 蓋上去再寫回，否則對方工具獨有的 key（例如 `Draft_Angle`、`fin_tech_selector_v2`）會被吃掉。
3. **新加欄位前先想：這個欄位該掛在 `projects[id]` 底下，還是另開一個頂層 collection？**
   頂層 collection（像 `feedback_items`）天然就跟其他工具的寫入隔離；放進 `projects[id]` 就要遵守上面兩條。
4. **跨工具共用 schema 變更時，兩個 repo 的 CLAUDE.md 都要同步更新本段表格。**
5. **壞檔唯讀保護（兩個 repo 的 DB backend 都必須具備）**：`_readFile` 解析失敗時
   **絕不可** fallback 成空骨架（否則下一次寫入會把整份共用 DB 抹掉），必須保留舊快取、
   設 `dbCorrupted = true` 進入唯讀；`_writeFile` 開頭一律過 `_assertWritable`：
   (a) `dbCorrupted` → 拒寫；(b) `projects` 由「上次讀檔筆數」(`lastReadProjects`，反映磁碟現況、
   非 session 高水位) 非零突然歸零、且非刻意刪除（`deleteDoc('projects', …)` 例外放行並下修基準）→ 拒寫。
   **空檔判斷**：只有「從未持有過實際資料（`sawRealData=false`）的全新空檔」才允許 bootstrap 空骨架；
   若先前已有資料卻讀到 0-byte（截斷）→ 比照壞檔進唯讀。
6. **檔案級樂觀並發（SharePoint backend）**：整檔 PUT 必帶 `If-Match: <eTag>`；`_readFile` 取
   DriveItem metadata 的 `eTag` 為基準（content GET 經 302 轉址後的 ETag 不可靠），`_writeFile`
   成功後由 PUT 回應更新 `eTag`。寫入走 `_withOptimisticWrite(mutateFn)`：412 時重讀最新內容＋新
   eTag，於最新狀態上重跑 mutateFn 後重試（上限 4 次）。如此 (a) 取鎖 read-check-write 成為原子
   CAS（兩人不會同時取得鎖）、(b) 他人對其他 doc/collection 的寫入不會被我們的整檔 PUT 回滾、
   (c) releaseLock 衝突時只刪自己的鎖。**兩個 repo 要同步實作**（共用同一份檔案，並發保護取決於最弱的寫入者）。
   參考實作：5G-RRU 的 `graphDb.js`（`_withOptimisticWrite`、`currentEtag`）/ `fileDb.js`
   （`_assertWritable`、`lastReadProjects`、`sawRealData`；本機模式無 eTag → 寫入前比對 `version`）。
   **每次寫入都遞增 `version`、讀到比手上舊的 `version` 不採用（eTag 也不換）**：兩個 repo 都要做，
   一邊不遞增，另一邊的防回退與本機檔模式的版本比對就看不出它寫過檔（見「SharePoint 讀寫防護」）。
7. **系統管理員強制請離（共用 `lock` 物件的欄位）**：`lock` 除 `lockedBy/lockedByEmail/lockedAt/expiresAt` 外，
   還有 `evictRequested`(bool)、`evictBy`(name)、`evictAt`(iso)，由 AI-Thermal 的「🛡 管理」寫在**目前持鎖者**的鎖上（不搶鎖）。
   持鎖者的 60 秒輪詢偵測到「旗標在自己鎖上」→ 自動儲存、釋放鎖、退回上鎖；**續約自己的鎖時要保留旗標**
   （否則續約一次就把請離要求洗掉）。**兩個 repo 要同步實作**（`requestEvict`／`forceReleaseLock`／`_handleEviction`），
   見「系統管理員請離」一節。

8. **同一個人同時開兩個工具：鎖不可互踢（`lock.holds`）**：鎖以帳號（email）為準，兩個工具可以由同一個人同時解鎖。
   `acquireLock` 記自己那一份 `holds[LOCK_TOOL]`、保留另一個工具還沒過期的那一份，`expiresAt` 取晚的（不互相縮短：5G-RRU 10 分鐘、AI-Thermal 60 分鐘）；
   `releaseLock` 只拿掉自己那一份，另一份還有效就留著鎖（連同請離旗標），都沒有了才刪掉整把。`_maintainLock` 續約看**自己那一份**的到期時間。
   原本放鎖就整把刪掉 → AI-Thermal 每次存檔（存完會放鎖）都把同一個人在 5G-RRU 的編輯狀態踢掉、存檔被擋，反過來 5G-RRU 閒置放鎖也一樣。
   沒有 `holds` 的鎖＝舊版前端寫的，照原本的行為。`graphDb.js` 兩個 repo 同一段，只有 `LOCK_TOOL` 不同；`tests/lock-holds.test.js` 兩邊逐字相同。

### 反例（造成 Bug 的寫法）

```js
// ❌ 會抹掉 thermal_specs / validation_data / tcPlacement / param_* / hidden_components 等
const d = { meta, project_name, global_params, rf_data, digital_data, pwr_data };
await dbAdapter.setDoc('projects', docId, d);
```

### 正確寫法

```js
// ✅ 保留 sibling tool 寫入的欄位
const existing = await dbAdapter.getDoc('projects', docId) || {};
const mergedGlobals = { ...(existing.global_params || {}), ...myGlobals };
await dbAdapter.updateDoc('projects', docId, {
  meta, project_name,
  global_params: mergedGlobals,
  rf_data, digital_data, pwr_data,
});
```

參考歷史 fix：5G-RRU PR #53（`claude/fix-database-overwrite-bug-W1bT1`）。

## 公司資料不進 repo ⚠️

repo 是公開的，而且 GitHub Pages 部署整個 repo（`path: .`）→ 放進 repo 的檔案任何人都下載得到。
**資料庫備份（`thermal_db_backup*.json`）、機構圖（`*.dxf`／`*.dwg`）、規格書不可以 commit**（`.gitignore` 已擋；
2026-12-02 使用者決定：repo 維持公開，把公司資料移出 repo）。

- 本文件裡「備份裡的 …」「備份實測」指的是使用者本機的資料庫備份（「💾 備份資料庫」下載的檔），要驗證時請使用者提供、放在 repo 外面。
- 測試一律用合成資料或內建範例（例：`tests/fixtures/notched-board.dxf` 是程式產生的假板子）；要讀真實資料的段落一律做成「有檔才跑」
  （例：`tests/stamped-defaults.test.js` [G]、`tests/widen.test.js` 的 `FDD_FILE`）。
- 移出 repo 不等於從 git 歷史消失：舊的 commit 裡還看得到。

## 軟體版本戳記是「自動」的，不要手改 ⚠️

本工具有一套「使用者載入到舊版會被醒目橫幅提醒更新」的機制，版本號**完全由 CI 自動產生**，
任何 session（包含未來的你）改 code 時**都不需要、也不應該手動更新版本號**。

### 運作方式

- 原始碼裡只放佔位符 `__APP_VERSION__`（出現在 `index.html` 的 `window.APP_VERSION`、
  10 支本地 JS（`twoR.js` / `spread.js` / `config.js` / `fileDb.js` / `graphDb.js` / `dbAdapter.js` / `compMerge.js` / `viaCalc.js` / `fr2Calc.js` / `viewer3d.js`）的
  `?v=__APP_VERSION__` 快取戳記、FR2 3D 的 `import('./viewer3dFr2.js?v=__APP_VERSION__')`（在 index.html 裡、一樣被戳）、以及 `version.json`）。
- `.github/workflows/deploy-pages.yml` 在每次 push 到 `main` 時，用
  `TZ='Asia/Taipei' date +%Y.%m.%d.%H%M`＋短 SHA 算出版本號，`sed` 戳進上述佔位符，
  再部署到 GitHub Pages。**因此每次 push 都會自動戳新版本，不靠人記憶。**
- 前端（`index.html` 的 `setupUpdateChecker`）載入後延遲首檢、每 5 分鐘、切回分頁時，
  以 `cache:'no-store'` 抓 `version.json` 與烙印的 `APP_VERSION` 比對；不同才跳橫幅，
  相同則 `#version-badge` 打勾「最新」，完全靜默。

### 規則

1. **不要把 `__APP_VERSION__` 換成真實版本字串**，那是 CI 的工作。新增需要快取戳記的
   本地 JS 時，在 script 標籤後面加 `?v=__APP_VERSION__` 即可。
2. **停用偵測的守衛刻意寫成 `'__APP_' + 'VERSION__'`**（拆字串），這樣 CI 的
   `sed s/__APP_VERSION__/.../g` 不會把它換掉、導致 production 誤判為「未戳版本」而停用偵測。
   改這段時務必保持拆字串寫法。
3. **GitHub Pages 的 Source 必須設為「GitHub Actions」**（Settings → Pages），
   否則 workflow 戳的版本不會上線。
4. 此機制移植自 AI-Thermal（參考其 PR #140）。


## 使用者體驗（UX）慣例 ⚠️ — 動任何 UI 前必讀

開發或修改任何 UI 前，先讀 `docs/UX-KNOWLEDGE-BASE.md`。那是從五個 repo 約 300 個
commit 的修 bug 歷史提煉出的慣例；**使用者不會每次重新描述這些需求，預設你已遵守。**

最核心的十二條（完整版與踩坑出處見文件）：

1. **輸入中絕不整區重繪**（游標會跳開）；重繪後還原捲動位置；表格支援 Excel 貼上。
2. **自動帶入欄位一律「鎖定＋✂ 解鎖逃生口」**；純參照值顯示白底黑字純文字，
   不用反灰 disabled input。
3. **能自動判定就不讓使用者手選**（如 Verdict 由 Margin 推導）；自動帶入要有
   fallback，不能只認 happy path。
4. **單一事實來源**：改名連動更新所有參照；鏡像欄位做成唯讀；重複輸入用
   「一鍵帶入」消滅；建議值 click-to-apply 不直接改使用者輸入。
5. **螢幕／預覽／PDF 三方永遠同步**：改編輯器就同一 commit 同步 PDF builder；
   色值字級抽共用常數；PDF 分頁門檻用實測座標校準（CJK 字型量測會低估）。
6. **小螢幕（17 吋筆電）策略是加寬整頁**回收留白，不是硬塞 A4；header 元素
   流動排列防重疊；浮動框 clamp 在 viewport 內。
7. **紅色保留給 Fail/錯誤**；分類色彼此區隔；圖表疊加元素要與「所有可能的
   底色」都有對比；深淺主題都要檢查。
8. **標註/畫布座標一律存相對座標（0~1）**防重開飄移；跨螢幕等比縮放；
   編輯模式與標註模式互斥；存檔時對帳清理孤兒附件。
9. **鎖定/唯讀狀態要全面**：所有寫入入口反灰＋給唯讀檢視；切換前攔截未儲存
   變更（儲存/放棄/取消）；顯示誰持有鎖。
10. **按任一儲存鍵＝存全部分頁**；破壞性操作要確認關卡＋連帶清理關聯資料，
    且刪除入口要可見。
11. **外部 fetch 一律 timeout＋retry**；UI 每個數字標註來源與取樣範圍；
    文案（含中英雙語、methodology、PDF）必須與程式實際行為一致；溫差用 °C。
12. **每個 UI 改動 headless 驗證後才交付**；改共用元件檢查所有呼叫端。
