/*
 * FR1／FR2 分路（AI-Thermal 的專案頻段 projects[id].band）—— headless 驗證
 * ---------------------------------------------------------------------------
 * FR2（毫米波）：RF 板與 Digital 板上下疊板、PWR 獨立一片；前蓋散 Digital＋PWR（天線前方是塑膠窗、窗旁鰭片照掃描角斜切），
 * 後殼散 RF。AI-Thermal 選 FR2 時本工具自動切成 FR2 專用的參數控制台與計算；FR1 一行不動。
 *
 *   [A] FR1 不受影響：內建範例（沒有 band）→ FR1 介面、計算結果與切到 FR2 再切回來完全相同
 *   [B] 載入 band＝FR2 的專案 → 頻段標籤、FR2 參數區、FR1 專用欄位藏起來、計算走 FR2
 *   [C] 計算：兩面各自依自己的瓶頸設計（面積公式、瓶頸裕度＝0、兩面互不影響、整機高度、體積、重量）
 *   [D] 掃描角（使用者的步驟 1–3：從掃描軸心算）：還在禁置區裡 → 塑膠窗不變；超出 → 塑膠窗變大、前蓋可用面積變少 → 前蓋鰭片變高；窗旁鰭片有斜切
 *   [E] 參數不合理 → 擋計算（未填、同一邊、後腔放不下 Digital／PWR 板）＋側欄紅框、點了跳過去
 *   [F] 存檔：FR2 專案寫 fr2_* 參數、不寫 band；FR1 專案不寫 fr2_*；rru_result 的 FR2 形狀
 *   [G] 複製專案帶 band、匯出 JSON 帶 band、匯入後回到 FR2
 *   [H] 切回分頁：AI-Thermal 改了頻段 → 沒有未存修改就重新載入、有就當場切換並保留修改
 *   [I] 出廠預設提示依頻段（FR2 不提 PCB 長寬，FR1 不提 FR2 參數）
 *   [J] 還不支援 FR2 的頁面（敏感度、機構圖定位、PDF）顯示說明、不報錯；3D 頁改走 FR2 檢視器（細節在 fr2-3d.test.js）
 *   [K] 側欄 FR2 區：標籤一行、沒有截斷、輸入框對齊、文字對底色 ≥ 4.5:1
 *   [L] 詳細分析：前三名先列兩面各自的瓶頸、分析表標前蓋／後殼、溫升組成用自己那一面的散熱器溫度
 *   [M] 熱往哪一面（使用者定義 2026-12）：參數控制台每片板子的熱往哪一面（預設 RF → 後殼、Digital＋PWR → 前蓋）、
 *       元件設定「走哪一面」覆寫（layout3d_fr2.sink[_cid]，不寫進元件規格）、熱跟著走、沒有熱的一面不長鰭片、存檔還原、FR1 沒有這一欄、Excel
 *   [N] 排列通吃（使用者定義 2026-12）：板子位置（存座標；畫面用「哪一邊＋重疊／間隔＋對齊哪一條邊＋再移」一組欄位、改了就生效；小圖不能拖）；連接器在 RF 中線、重疊的那一條邊；
 *       PWR 分板（貼著 Digital、一邊對齊＋偏移／相對 RF 板定位）／合板；平對接（同一層、不重疊、對齊一面、連接器跨在中間）；兩面各自的鰭片製程＋流阻比＋找最低流阻比；
 *       銅塊／錫片沒用到就藏起來；舊 FR2 專案轉換（結果不變）；敏感度分析兩面各一組 ①
 *   [P] 上下蓋各自的安全係數（fr2_rear_margin／fr2_front_margin）：只影響那一面、說明文字寫各自的係數、舊專案沿用原本的 Margin
 *   [S] 陣列手填 → ↺ 改回跟著 BF IC：BF IC 留在原地（排法與座標固定下來，陣列照它推算）；3D 的按鈕走同一件事
 *   [R] BF IC 的座標以 3D 調的為準：填過「離 RF 板下緣／左緣」→ 固定、陣列照它推算、改中心距不會被拉回置中、排法固定；超出 RF 板寫對方向與怎麼改
 *   [Q] 天線陣列跟著 BF IC（使用者的設計圖 2026-12）：禁置區＝每顆的子陣列拼起來＋中間多空的排數＋dummy＋板邊（鎖定＋✂／↺）、改排法跟著變、存檔還原、
 *       舊專案（手填過）換成推算值＋寫出存檔時的值、✂ 改回那一組；沒有 BF IC＝手填；掃描軸心＝每組中心；單元間距清空擋計算
 *   [O] 整機架構下拉（雙面／單面散熱 × 疊板／平對接）：每一種只留要填的欄位；單面＝熱全部往後殼、前蓋整片塑膠罩或金屬蓋（不散熱）
 *   [T] 側欄整理（使用者 2026-12）：疊板誰在上（Digital 在上不可以蓋到天線陣列）、塑膠天線罩延伸（罩蓋住的前蓋不長鰭片、四面裙邊、存檔還原）、
 *       天線示意圖、分頁標題 tooltip；[B]／[E] 也驗了分頁、X／Y、h 卡、拿掉的熱管與資訊卡、FR2 一律用 AI-Thermal 的板厚
 *
 * 執行：
 *   npx http-server . -p 8123 -c-1 &      # 於 repo 根目錄
 *   node tests/fr2.test.js                # 可用 TEST_URL／CHROMIUM_PATH
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 900) : '')); }
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-6) * Math.max(1, Math.abs(b));

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1600, height: 950 });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m));
    window.confirm = () => true;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0 && window.Fr2Calc);

  const fr1Sig = () => page.evaluate(() => JSON.stringify({ V: calcResults.Volume_L, FH: calcResults.Fin_Height, W: calcResults.total_weight_kg,
    rows: calcResults.rows.map(r => [r.Component, r.Allowed_dT, r.Tj, r.Tc, r.Tj_Margin]) }));

  console.log('\n[A] FR1 不受影響');
  const A0 = await fr1Sig();
  const A = await page.evaluate(() => ({ cls: document.body.classList.contains('band-fr2'), fr2: !!calcResults.fr2, band: projBandRaw,
    sec: getComputedStyle(document.getElementById('fr2-section')).display, lpcb: getComputedStyle(document.getElementById('L_pcb')).display,
    hd: getComputedStyle(document.getElementById('h-display')).display, chip: document.getElementById('bandChip').hidden }));
  ok('內建範例（沒有 band）＝FR1：沒有 band-fr2、FR2 參數區藏起來、PCB 長度與 h 卡片照舊、沒有頻段標籤',
     !A.cls && !A.fr2 && A.band === undefined && A.sec === 'none' && A.lpcb !== 'none' && A.hd !== 'none' && A.chip, A);
  await page.evaluate(() => { setProjBand('FR2'); recalc(); setProjBand(undefined); recalc(); });
  ok('切到 FR2 再切回 FR1 → 計算結果完全相同（FR1 的計算一行不動）', (await fr1Sig()) === A0);

  // 假資料庫：FR2 專案（global_params 沒有 fr2_*，用出廠預設）＋FR1 專案
  await page.evaluate(() => {
    const comps = JSON.parse(JSON.stringify({ rf: components.rf, digital: components.digital, pwr: components.pwr }));
    const gp = {}; PROJECT_GLOBAL_KEYS.forEach(k => gp[k] = G[k]); gp.fin_tech_selector_v2 = G.fin_tech_selector_v2;
    window.__db = { projects: {
      F2: { project_name: '毫米波案', band: 'FR2', global_params: Object.assign({}, gp), pcb_thickness: { RF: 2.4, Digital: 1.6, PWR: 1.6 },
            rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr, thermal_specs: {}, param_temp: '55' },
      F1: { project_name: 'Sub-6 案', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: Object.assign({}, gp), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
      U: { project_name: '怪頻段', band: 'FR3', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: Object.assign({}, gp), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
    }, kcp_layouts: {} };
    window.__writes = [];
    fbOk = true;
    dbAdapter.isReady = () => true;
    dbAdapter.isSharePointMode = () => false;
    dbAdapter.refresh = async () => {};
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? JSON.parse(JSON.stringify(d)) : null; };
    dbAdapter.getCollection = async (c) => JSON.parse(JSON.stringify(window.__db[c] || {}));
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, d]) => Object.assign({ id }, d));
    dbAdapter.updateDoc = async (c, id, f) => {
      window.__db[c] = window.__db[c] || {};
      const cur = window.__db[c][id];
      const ff = typeof f === 'function' ? f(cur ? JSON.parse(JSON.stringify(cur)) : null) : f;
      window.__writes.push({ c, id, f: JSON.parse(JSON.stringify(ff)) });
      window.__db[c][id] = Object.assign({}, cur || {}, JSON.parse(JSON.stringify(ff)));
    };
    dbAdapter.setDoc = async (c, id, d) => { window.__db[c] = window.__db[c] || {}; window.__db[c][id] = JSON.parse(JSON.stringify(d)); };
    _ensureLockBeforeWrite = async () => true;
    // FR2 結果（原本側欄的結果卡已拿掉 → 讀視覺化報告的「兩面散熱怎麼決定的」）
    window.__res = () => { if (!calcResults.fr2) return ''; const d = document.createElement('div'); d.innerHTML = fr2ResultHtml(calcResults, G, vrState(calcResults)); return d.textContent; };
    // 側欄分頁：先切到欄位所在的那一頁再量可見（分頁本身藏起來不算）
    window.__visT = id => { const el = document.getElementById(id); if (!el) return false; const pane = el.closest('.sb-tabpane'); if (pane) sbTabsShow(el);
      return getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; };
  });

  console.log('\n[B] 載入 FR2 專案');
  await page.evaluate(async () => { await cloudLoadOne('F2'); });
  const B = await page.evaluate(() => {
    const vis = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; };
    return { cls: document.body.classList.contains('band-fr2'), band: projBandRaw, chip: document.getElementById('bandChip'),
      chipTxt: document.getElementById('bandChip').textContent, chipTip: document.getElementById('bandChip').title, chipHidden: document.getElementById('bandChip').hidden,
      sec: vis('fr2-section'), lpcb: vis('L_pcb'), wpcb: vis('W_pcb'), hsh: vis('H_shield'), hfi: vis('H_filter'), fd: vis('filter_density'), sd: vis('shielding_density'),
      hd: vis('h-display'), ar: vis('ar-display'), dd: vis('dim-derive'), tb: vis('t_base'), al: vis('al_density'), gap: vis('Gap'), tpcb: vis('t_PCB'),
      rgap: vis('fr2_rear_gap'), fgap: vis('fr2_front_gap'), rtech: vis('fr2_rear_tech'), ftech: vis('fr2_front_tech'), tech1: vis('fin_tech_selector_v2'),
      tbIn: !!document.getElementById('t_base').closest('#fr2-section'), tbLab: document.getElementById('t_base_lab').textContent,
      tbOrder: (() => { const fc = document.getElementById('fr2_fc_t'), tb = document.getElementById('t_base'), rd = document.getElementById('fr2-base-read');
        return !!(fc.compareDocumentPosition(tb) & Node.DOCUMENT_POSITION_FOLLOWING) && !!(tb.compareDocumentPosition(rd) & Node.DOCUMENT_POSITION_FOLLOWING); })(),
      stackLabs: ['fr2_base_h', 'fr2_cav_r', 'fr2_cav_f', 'fr2_fc_t'].map(id => document.getElementById(id).previousElementSibling.textContent.trim()).join('|'),
      fr2: !!calcResults.fr2, blocked: calcResults.blocked, banner: document.getElementById('band-banner').textContent,
      gone: ['fr2-res', 'fr2-derive', 'fr2-order', 'fr2_hp_n', 'fr2_hp_qmax'].filter(id => document.getElementById(id)),
      hcard: vis('fr2-h-rear') && vis('fr2-h-front'), hTxt: document.getElementById('fr2-h-rear-val').textContent, hSub: document.getElementById('fr2-h-rear-sub').textContent,
      hBeforeAr: !!(document.getElementById('fr2-h-rear').compareDocumentPosition(document.getElementById('fr2-ar-rear')) & Node.DOCUMENT_POSITION_FOLLOWING),
      labs: ['fr2_rf_L', 'fr2_rf_W', 'fr2_dg_L', 'fr2_pw_W'].map(id => document.getElementById(id).previousElementSibling.textContent),
      note: document.getElementById('fr2-arch-note').textContent,
      tabs: [...document.querySelectorAll('#fr2-section .sb-tabs')].map(t => t.dataset.tabs + ':' + [...t.querySelectorAll('[role=tab]')].map(b => b.textContent.trim() + (b.getAttribute('aria-selected') === 'true' ? '*' : '')).join('/')),
      mgIn: !!document.getElementById('Top').closest('#fr2-margin-slot'), plan: !!document.getElementById('fr2-plan').querySelector('svg') };
  });
  ok('band-fr2、頻段標籤只寫「FR2」（架構寫在 tooltip）', B.cls && B.band === 'FR2' && !B.chipHidden && B.chipTxt.trim() === 'FR2' && /疊板・雙面散熱/.test(B.chipTip), B);
  ok('FR2 參數區出現；PCB 長寬、屏蔽罩、濾波器、Filter／Shielding 密度、h／流阻比／整機長寬卡藏起來',
     B.sec && !B.lpcb && !B.wpcb && !B.hsh && !B.hfi && !B.fd && !B.sd && !B.hd && !B.ar && !B.dd, B);
  ok('兩個頻段共用的參數照樣在（基板厚、鋁密度）；PCB 板厚（t_PCB）FR2 拿掉（一律用 AI-Thermal 的板厚）', B.tb && B.al && !B.tpcb, B);
  ok('鰭片：FR1 的單一組（Air Gap、製程）藏起來，後殼／前蓋各自一組製程＋Air Gap', !B.gap && !B.tech1 && B.rgap && B.fgap && B.rtech && B.ftech, B);
  ok('基座厚搬到「疊構」、改叫「後殼基座厚」，排在前蓋基座厚下面、讀值上面', B.tbIn && /後殼基座厚/.test(B.tbLab) && B.tbOrder, { tbIn: B.tbIn, lab: B.tbLab, order: B.tbOrder });
  ok('疊構標籤：PCB離下蓋內壁高、前蓋基座厚', B.stackLabs === 'PCB離下蓋內壁高|後腔深度 (mm)|前腔深度 (mm)|前蓋基座厚 (mm)', B.stackLabs);
  ok('計算走 FR2、沒有被擋', B.fr2 && !B.blocked, B);
  ok('元件設定頂部說明 FR2、BF IC 與還不支援的頁面', /FR2 專案/.test(B.banner) && /BF IC/.test(B.banner) && /敏感度分析只有 ① air gap（兩面各自）；機構圖定位與 PDF 報告還不支援 FR2/.test(B.banner), B.banner);
  ok('側欄拿掉：熱管、整機長寬卡、兩面散熱的結果卡、疊的順序（說明併進整機架構底下一行）', !B.gone.length, B.gone);
  ok('整機架構底下只寫誰疊誰：上 → 下：前蓋 → RF → Digital＋PWR → 後殼', B.note === '上 → 下：前蓋 → RF → Digital＋PWR → 後殼', B.note);
  ok('板子長寬標出方向：長 Y、寬 X', /RF 板長 Y/.test(B.labs[0]) && /RF 板寬 X/.test(B.labs[1]) && /Digital 長 Y/.test(B.labs[2]) && /PWR 板寬 X/.test(B.labs[3]), B.labs);
  ok('分頁：位置（Digital／PWR／熱方向／邊距）、天線（天線／天線罩）；防水邊距搬進「邊距」分頁', B.tabs.length === 2 && /^pos:Digital\*\/PWR\/熱方向\/邊距$/.test(B.tabs[0]) && /^ant:天線\*\/天線罩$/.test(B.tabs[1]) && B.mgIn, B.tabs);
  ok('h 卡（後殼／前蓋）在各自的流阻比卡上方（同 FR1）、寫 h_conv＋h_rad 與 η', B.hcard && B.hBeforeAr && /^\d+(\.\d+)?$/.test(B.hTxt) && /h_conv/.test(B.hSub) && /η/.test(B.hSub), { t: B.hTxt, s: B.hSub });
  const Bt = await page.evaluate(() => ({ th: calcResults.fr2.th, rfT: calcResults.fr2.heights.rf }));
  ok('RF／Digital 板厚＝AI-Thermal 的分類板厚（2.4／1.6）', Bt.th.rf === 2.4 && Bt.th.dg === 1.6 && Bt.rfT === 2.4, Bt);

  console.log('\n[C] 兩面各自設計');
  // 給前蓋足夠的熱，讓兩面都要長鰭片
  await page.evaluate(() => { const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 120; recalc(); });
  const C = await page.evaluate(() => {
    const R = calcResults, f = R.fr2, p = G;
    const sk = k => ({ Q: f[k].Q, MDA: f[k].MDA, FH: f[k].FH, nf: f[k].nf, h: f[k].h_value, eff: f[k].eff, AR: f[k].Area_req, area: f[k].area_mm2, THB: f[k].THB,
      bn: f[k].bn && f[k].bn.Component, bnM: f[k].bn && f[k].bn.Tj_Margin, base: f[k].base_mm2, side: f[k].finSide_mm2, cap: f[k].capShare });
    const sumQ = k => R.rows.filter(r => r.Sink === k && r.Total_W > 0).reduce((s, r) => s + r.Total_W, 0);
    const minA = k => Math.min(...R.rows.filter(r => r.Sink === k && r.Total_W > 0).map(r => r.Allowed_dT));
    return { rear: sk('rear'), front: sk('front'), qr: sumQ('rear'), qf: sumQ('front'), ar: minA('rear'), af: minA('front'),
      L: R.L_hsk, W: R.W_hsk, H: R.RRU_Height, V: R.Volume_L, Wt: R.total_weight_kg, wt: f.weights, hs: f.heights, lay: { A_win: f.lay.A_win, A_rad: f.lay.A_rad, h0: f.lay.h0 },
      Margin: p.Margin, Tamb: p.T_amb, sinks: [...new Set(R.rows.map(r => r._src + '>' + r.Sink))],
      rowsSink: R.rows.every(r => r.T_sink === f[r.Sink].THB), tb: p.t_base, cr: f.lay.cavR, cf: f.lay.cavFin, antF: f.lay.cavF, rfUp: f.lay.rfUp, bh: p.fr2_base_h, rg: p.fr2_rad_gap, rt: p.fr2_rad_t };
  });
  ok('RF → 後殼、Digital／PWR → 前蓋', C.sinks.sort().join(',') === 'DIGITAL>front,PWR>front,RF>rear', C.sinks);
  ok('熱負載＝各自那一面的發熱元件合計', near(C.rear.Q, C.qr) && near(C.front.Q, C.qf), C);
  ok('允許溫升＝各自那一面最小的那顆', near(C.rear.MDA, Math.max(C.ar, 0)) && near(C.front.MDA, Math.max(C.af, 0)));
  ok('兩面都長鰭片', C.rear.FH > 0 && C.front.FH > 0, { r: C.rear.FH, f: C.front.FH });
  ok('後殼：A ＝ L×W ＋ 2 × 片數 × L × FH ＝ 熱負載 × 安全係數 ÷ (h × η × 允許溫升)',
     near(C.rear.area, C.L * C.W + 2 * C.rear.nf * C.L * C.rear.FH, 1e-9) && near(C.rear.area / 1e6, C.rear.Q * C.Margin / (C.rear.h * C.rear.eff * C.rear.MDA), 2e-3), C.rear);
  ok('前蓋：A ＝ (L×W − 天線罩（沒延伸＝塑膠窗）) ＋ 2 × 鰭片側面 ＝ 熱負載 × 安全係數 ÷ (h × η × 允許溫升)',
     C.lay.A_rad === C.lay.A_win && near(C.front.base, C.L * C.W - C.lay.A_rad) && near(C.front.area, C.front.base + 2 * C.front.side, 1e-9) && near(C.front.area / 1e6, C.front.Q * C.Margin / (C.front.h * C.front.eff * C.front.MDA), 2e-3), C.front);
  ok('散熱器溫度＝環溫 ＋ 允許溫升 ÷ 安全係數；每列的 T_sink＝自己那一面', near(C.rear.THB, C.Tamb + C.rear.MDA / C.Margin) && near(C.front.THB, C.Tamb + C.front.MDA / C.Margin) && C.rowsSink);
  ok('安全係數 1：兩面的瓶頸裕度都是 0', Math.abs(C.rear.bnM) < 0.05 && Math.abs(C.front.bnM) < 0.05, { r: C.rear.bnM, f: C.front.bnM });
  const Hexp = C.rear.FH + C.tb + C.cr + C.cf + Math.max(C.lay.h0 + C.front.FH, C.rg + C.rt) - C.antF;
  ok('整機高 ＝ 後鰭片 ＋ 後殼基板 ＋ 後腔 ＋ 前腔 ＋ max(前蓋＋前鰭片, 天線罩高出前蓋內面)（殼體決定）', near(C.H, Hexp), { H: C.H, Hexp });
  ok('殼體（出廠預設）後腔 15、前腔 14；板子：離基座 0＝Digital 貼基座、RF 背面離基座 11.6（連接器 10 ＋ 板厚 1.6）、天線面到前蓋內面＝15 ＋ 14 − 14＝15（推導）',
     C.bh === 0 && C.cr === 15 && C.cf === 14 && near(C.rfUp, 11.6) && near(C.antF, 15), { cr: C.cr, cf: C.cf, rfUp: C.rfUp, antF: C.antF });
  ok('體積 ＝ L × W × H', near(C.V, C.L * C.W * C.H / 1e6));
  ok('重量 ＝ 後殼＋前蓋＋外框＋天線罩＋PCB，各項 > 0', near(C.Wt, C.wt.rear + C.wt.front + C.wt.wall + C.wt.radome + C.wt.pcb) && Object.values(C.wt).every(v => v > 0), C.wt);
  // 兩面互不影響：只加 Digital 的功耗 → 後殼不變
  const C2 = await page.evaluate(() => { const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 150; recalc();
    return { rFH: calcResults.fr2.rear.FH, fFH: calcResults.fr2.front.FH }; });
  ok('只加 Digital 的功耗 → 後殼鰭片不變、前蓋鰭片變高', near(C2.rFH, C.rear.FH, 1e-9) && C2.fFH > C.front.FH, { C2, r: C.rear.FH, f: C.front.FH });
  await page.evaluate(() => { const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 120; recalc(); });

  console.log('\n[D] 掃描角 → 塑膠窗與斜切');
  const D0 = await page.evaluate(() => ({ A: calcResults.fr2.lay.A_win, FH: calcResults.fr2.front.FH, cap: calcResults.fr2.front.capShare }));
  // 使用者的步驟 1–3：掃描範圍從掃描軸心（陣列中心線）算，不是從陣列邊 → 掃描範圍還在禁置區（陣列方框）裡時，塑膠窗＝方框
  await page.evaluate(() => { document.getElementById('fr2_scan_el').value = 40; recalc(); });
  const D1 = await page.evaluate(() => ({ A: calcResults.fr2.lay.A_win, FH: calcResults.fr2.front.FH, rFH: calcResults.fr2.rear.FH, arr: calcResults.fr2.lay.arr }));
  ok('垂直掃描角 15 → 40°：從長度中心線 ±前蓋外表面高 × tan45，還在禁置區裡 → 塑膠窗不變（＝陣列方框）', near(D1.A, D0.A, 1e-6) && near(D1.A, (D1.arr.x1 - D1.arr.x0) * (D1.arr.z1 - D1.arr.z0), 1e-6), { D0, D1 });
  await page.evaluate(() => { document.getElementById('fr2_scan_el').value = 15; document.getElementById('fr2_scan_az').value = 80; recalc(); });
  const D2 = await page.evaluate(() => ({ A: calcResults.fr2.lay.A_win, FH: calcResults.fr2.front.FH, rFH: calcResults.fr2.rear.FH }));
  ok('水平掃描角 60 → 80°：從寬度中心線 ±前蓋外表面高 × tan85 比禁置區寬 → 塑膠窗變大、前蓋鰭片變高；後殼不變', D2.A > D0.A && D2.FH > D0.FH && near(D2.rFH, C.rear.FH, 1e-9), { D0, D2 });
  ok('窗旁有鰭片照掃描角斜切（比例 > 0）', D0.cap > 0, D0);
  await page.evaluate(() => { document.getElementById('fr2_scan_az').value = 60; recalc(); });

  console.log('\n[E] 參數不合理 → 擋計算');
  const E1 = await page.evaluate(() => { const el = document.getElementById('fr2_rf_L'); el.value = ''; recalc();
    return { b: calcResults.blocked, bad: calcResults.badGlobals, cls: el.className, gate: document.getElementById('comp-missing-banner').textContent }; });
  ok('清空 RF 板長 → 擋計算、標「未填」、側欄紅框', E1.b && E1.bad.some(x => x.key === 'fr2_rf_L' && x.why === '未填') && /sb-bad/.test(E1.cls), E1);
  ok('元件設定的提示寫出參數名稱', /RF 板長/.test(E1.gate), E1.gate);
  await page.evaluate(() => { document.getElementById('fr2_rf_L').value = 300; recalc(); });
  const E2 = await page.evaluate(() => { document.getElementById('fr2_pw_mode').value = 'free'; recalc();
    const x = document.getElementById('fr2_pw_x'), z = document.getElementById('fr2_pw_z'); x.value = 0; z.value = -100; recalc();
    return { b: calcResults.blocked, bad: calcResults.badGlobals, cls: document.getElementById('fr2rel-pw-amt').className, plan: document.getElementById('fr2-plan-rd').textContent }; });
  ok('PWR 相對 RF 板定位、跟 Digital 重疊 → 擋計算（寫出重疊多少）、PWR 位置那一格紅框、小圖讀值標紅', E2.b && E2.bad.some(x => x.key === 'fr2_pw_x' && /PWR 板跟 Digital 板重疊 35 × 125 mm/.test(x.why)) && /sb-bad/.test(E2.cls) && /PWR ↔ Digital 重疊/.test(E2.plan), E2);
  await page.evaluate(() => { document.getElementById('fr2_pw_mode').value = 'beside'; recalc(); });
  const E3 = await page.evaluate(() => { document.getElementById('fr2_base_h').value = -1; recalc(); return { b: calcResults.blocked, bad: calcResults.badGlobals, cls: document.getElementById('fr2_base_h').className }; });
  ok('離基座高度 −1 → 擋計算、那一格紅框', E3.b && E3.bad.some(x => x.key === 'fr2_base_h') && /sb-bad/.test(E3.cls), E3);
  const E3b = await page.evaluate(() => { document.getElementById('fr2_base_h').value = 5; recalc(); const L = calcResults.fr2.lay;
    const el = document.getElementById('fr2-base-read'); return { b: calcResults.blocked, cavR: L.cavR, antF: L.cavF, rim: L.ys.rim - L.ys.rearIn, fin: L.ys.frontIn - L.ys.rearIn, txt: el.textContent, tip: el.title, cr: document.getElementById('fr2_cav_r').value }; });
  ok('離基座 5：板子全部往上 5（Digital／PWR 5、RF 背面 16.6、天線面 19）、殼體不動（後腔 15＝開口離基座 15、前蓋內面 29）、天線面到前蓋內面 10（推導）；後腔那一格照舊是 15',
     !E3b.b && E3b.cavR === 15 && E3b.cr === '15' && near(E3b.rim, 15) && near(E3b.fin, 29) && near(E3b.antF, 10) &&
     /Digital 5\.0/.test(E3b.txt) && /PWR 5\.0/.test(E3b.txt) && /RF 16\.6/.test(E3b.txt) && /天線面 19\.0/.test(E3b.txt) && /後殼開口 15\.0/.test(E3b.txt) && /前蓋內面 29\.0/.test(E3b.txt) &&
     /天線面到前蓋內面 10\.0（推導）/.test(E3b.txt) && /基準 0＝後殼基座內面/.test(E3b.tip), E3b);
  const E3c = await page.evaluate(() => { document.getElementById('fr2_base_h').value = 16; recalc(); const r = { b: calcResults.blocked, bad: calcResults.badGlobals, cls: document.getElementById('fr2_cav_r').className };
    document.getElementById('fr2_base_h').value = 0; recalc(); return r; });
  ok('離基座 16 → RF 天線面離基座 30 ＞ 後腔 15 ＋ 前腔 14 → 擋計算（殼體放不下板子）、後腔那一格紅框', E3c.b && E3c.bad.some(x => x.key === 'fr2_cav_r' && /殼體放不下板子/.test(x.why)) && /sb-bad/.test(E3c.cls), E3c);
  const E4 = await page.evaluate(() => { document.getElementById('L_pcb').value = ''; document.getElementById('H_filter').value = ''; recalc();
    return { b: calcResults.blocked, bad: calcResults.badGlobals }; });
  ok('FR2 不檢查 FR1 專用的參數（PCB 長度、濾波器清空也照算）', !E4.b, E4);
  await page.evaluate(() => { document.getElementById('L_pcb').value = G.L_pcb || 320; document.getElementById('H_filter').value = 42; recalc(); });
  // 點提示裡的參數名稱 → 跳到側欄那一格（在沒打開的分頁裡 → 切到那一頁）
  await page.evaluate(() => { SB_TAB.ant = 'ant'; sbTabsApply(); document.getElementById('fr2_rad_ext_y').value = -2; recalc(); switchTab(0); });
  const E5a = await page.evaluate(() => ({ dot: document.querySelector('#fr2-section .sb-tabs[data-tabs="ant"] [data-tab="rad"]').classList.contains('has-bad'), bad: calcResults.badGlobals.map(b => b.key) }));
  ok('天線罩延伸填負的 → 擋計算；「天線罩」分頁標題亮紅點', E5a.bad.includes('fr2_rad_ext_y') && E5a.dot, E5a);
  await page.evaluate(() => { const a = [...document.querySelectorAll('#comp-missing-banner a')].find(x => /上下延伸/.test(x.textContent)); if (a) a.click(); });
  const E5 = await page.evaluate(() => ({ id: document.activeElement && document.activeElement.id, tab: SB_TAB.ant, hid: document.getElementById('fr2_rad_ext_y').closest('.sb-tabpane').hidden }));
  ok('點「上下延伸」→ 切到「天線罩」分頁、聚焦那一格', E5.id === 'fr2_rad_ext_y' && E5.tab === 'rad' && !E5.hid, E5);
  await page.evaluate(() => { document.getElementById('fr2_rad_ext_y').value = 0; recalc(); SB_TAB.ant = 'ant'; sbTabsApply(); });
  // PCB 板厚：FR2 一律用 AI-Thermal 的分類板厚（使用者 2026-12：以後強制先在 AI-Thermal 填好板厚）
  const E6 = await page.evaluate(() => { const keep = projPcbThickness; setProjPcbThickness({ RF: 2.4, Digital: 1.6 }); recalc();
    const r = { b: calcResults.blocked, bad: calcResults.badGlobals.filter(x => x.key === 'pcb_thickness').map(x => x.why), gate: document.getElementById('comp-missing-banner').innerHTML };
    G.fr2_pw_mode = 'merged'; document.getElementById('fr2_pw_mode').value = 'merged'; recalc(); r.merged = calcResults.blocked;
    document.getElementById('fr2_pw_mode').value = 'beside'; recalc(); setProjPcbThickness(keep); recalc(); r.back = calcResults.blocked; return r; });
  ok('AI-Thermal 沒設 PWR 板厚（PWR 是另一片板子）→ 擋計算、寫出要到 AI-Thermal 設定（不再用參數控制台的 t_PCB）', E6.b && E6.bad.length === 1 && /AI-Thermal/.test(E6.bad[0]) && /PWR/.test(E6.bad[0]), E6);
  ok('那一項沒有欄位可跳 → 提示裡是粗體字、不是連結', /<b>PCB 板厚（AI-Thermal）<\/b>/.test(E6.gate), E6.gate);
  ok('PWR 跟 Digital 合板 → 不需要 PWR 板厚；補回來 → 照常計算', !E6.merged && !E6.back, E6);

  console.log('\n[F] 存檔');
  await page.evaluate(async () => { window.__writes = []; await cloudSaveProject(); });
  const F = await page.evaluate(() => { const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F2' && x.f.rf_data).pop(); return w && w.f; });
  ok('FR2 專案存檔：寫 fr2_* 參數（板子位置、擺法、兩面鰭片）', F && F.global_params && F.global_params.fr2_rf_L === 300 && F.global_params.fr2_dg_x === -40 && F.global_params.fr2_pw_mode === 'beside' &&
     F.global_params.fr2_arch === 'dual-stack' && F.global_params.fr2_rear_gap === 11.6 && F.global_params.fr2_front_tech === 'Embedded Fin (0.95)' && !('fr2_hp_n' in F.global_params) && F.global_params.fr2_rad_ext_x === 0 && F.global_params.fr2_rad_ext_y === 0, F && F.global_params);
  ok('rru_result：兩面各自的鰭片規格（製程、air gap、厚度）＋板子位置、連接器', F && F.rru_result && F.rru_result.rear.fin_tech === 'Embedded' && F.rru_result.rear.gap === 11.6 && F.rru_result.front.fin_t === 1.2 &&
     F.rru_result.layout_mm && F.rru_result.layout_mm.dg.x === -40 && F.rru_result.connector && F.rru_result.connector.edge === 'left', F && F.rru_result);
  ok('不寫 band（AI-Thermal 的欄位）', F && !('band' in F), F && Object.keys(F));
  ok('rru_result：band FR2、ok false（熱網路工具還不支援雙面）、design_ok true、rear／front 各自的鰭片高',
     F && F.rru_result && F.rru_result.band === 'FR2' && F.rru_result.ok === false && F.rru_result.design_ok === true &&
     F.rru_result.rear.fin_height > 0 && F.rru_result.front.fin_height > 0 && F.rru_result.window_mm && F.rru_result.volume_L > 0, F && F.rru_result);
  const F2b = await page.evaluate(() => window.__db.projects.F2.band);
  ok('資料庫裡的 band 原樣保留', F2b === 'FR2');
  await page.evaluate(async () => { await cloudLoadOne('F1'); window.__writes = []; await cloudSaveProject(); });
  const F1w = await page.evaluate(() => { const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F1' && x.f.rf_data).pop(); return w && w.f; });
  ok('FR1 專案存檔：不寫 fr2_*、不寫 band、rru_result 照舊（沒有 band）',
     F1w && !Object.keys(F1w.global_params).some(k => /^fr2_/.test(k)) && !('band' in F1w) && F1w.rru_result && !F1w.rru_result.band && 'fin_height' in F1w.rru_result, F1w && F1w.rru_result);
  const Fcls = await page.evaluate(() => document.body.classList.contains('band-fr2'));
  ok('載入 FR1 專案 → 切回 FR1 介面', !Fcls);

  console.log('\n[G] 複製、匯出、匯入');
  await page.evaluate(async () => { await cloudLoadOne('F2'); document.getElementById('copyProjectName').value = '毫米波案 v2'; await confirmCopyProject(); });
  const G1 = await page.evaluate(() => { const e = Object.entries(window.__db.projects).find(([id, d]) => d.project_name === '毫米波案 v2'); return e && { id: e[0], band: e[1].band, fr2: e[1].global_params.fr2_rf_L }; });
  ok('複製專案：複本帶 band FR2 與 fr2_* 參數', G1 && G1.band === 'FR2' && G1.fr2 === 300, G1);
  const G1a = await page.evaluate(() => ({ last: window.__alerts[window.__alerts.length - 1] || '', blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key) }));
  ok('複本沒有 AI-Thermal 的板厚 → 擋計算；提示寫「PCB 板厚一律用 AI-Thermal 的 → 請先到 AI-Thermal 替這個複本設定板厚」', G1a.blocked && G1a.bad.includes('pcb_thickness') && /PCB 板厚一律用 AI-Thermal 的/.test(G1a.last), G1a);
  const G2 = await page.evaluate(async () => {
    let blobTxt = null; const oc = URL.createObjectURL; URL.createObjectURL = b => { window.__blob = b; return 'blob:x'; };
    const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {};
    saveProject(); URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = click;
    blobTxt = await window.__blob.text(); return JSON.parse(blobTxt);
  });
  ok('匯出專案 JSON：帶 band 與 fr2_* 參數', G2.band === 'FR2' && G2.global_params.fr2_scan_az === 60, { band: G2.band });
  // 匯入：先切到 FR1 專案，再匯入那份 JSON
  await page.evaluate(async () => { await cloudLoadOne('F1'); });
  await page.evaluate(async (d) => {
    const f = new File([JSON.stringify(d)], 'x.json', { type: 'application/json' });
    const input = document.getElementById('fileInput'); const dt = new DataTransfer(); dt.items.add(f); input.files = dt.files;
    handleFileLoad({ target: input });
    await new Promise(r => setTimeout(r, 300));
  }, G2);
  const G3 = await page.evaluate(() => ({ band: projBandRaw, cls: document.body.classList.contains('band-fr2'), blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key), az: G.fr2_scan_az }));
  ok('匯入那份 JSON → 回到 FR2 介面；JSON 沒有 AI-Thermal 的板厚 → 擋計算、寫出要到 AI-Thermal 設定（FR2 不再用 t_PCB）', G3.band === 'FR2' && G3.cls && G3.blocked && G3.bad.includes('pcb_thickness') && G3.az === 60, G3);

  console.log('\n[H] 切回分頁：AI-Thermal 改了頻段');
  await page.evaluate(async () => { await cloudLoadOne('F1'); window.__db.projects.F1.band = 'FR2'; await checkProjectFreshness(true); });
  const H1 = await page.evaluate(() => ({ band: projBandRaw, cls: document.body.classList.contains('band-fr2'), toast: (document.getElementById('cm-toast') || {}).textContent || '', dirty: projectIsDirty() }));
  ok('沒有未存修改 → 重新載入、切成 FR2、提示、不算未存修改', H1.band === 'FR2' && H1.cls && /頻段改成 FR2/.test(H1.toast) && !H1.dirty, H1);
  await page.evaluate(async () => { components.rf[0]['Height(mm)'] = 222; recalc(); window.__db.projects.F1.band = 'FR1'; await checkProjectFreshness(true); });
  const H2 = await page.evaluate(() => ({ band: projBandRaw, cls: document.body.classList.contains('band-fr2'), h: components.rf[0]['Height(mm)'], toast: (document.getElementById('cm-toast') || {}).textContent || '' }));
  ok('有未存修改 → 當場切回 FR1、修改保留、提示', H2.band === 'FR1' && !H2.cls && H2.h === 222 && /修改都還在/.test(H2.toast), H2);

  console.log('\n[I] 出廠預設提示依頻段');
  // [F] 存檔時已經寫進 fr2_* → 先拿掉，模擬 AI-Thermal 剛建的 FR2 專案（只有 FR1 的參數）
  await page.evaluate(async () => { const g = window.__db.projects.F2.global_params; Object.keys(g).filter(k => /^fr2_/.test(k)).forEach(k => delete g[k]); await cloudLoadOne('F2'); });
  const I1 = await page.evaluate(() => _globalsNotes && _globalsNotes.keys);
  ok('FR2 專案（沒存過 fr2_*）：提示列出 FR2 參數、不列 PCB 長寬／濾波器', I1 && I1.includes('fr2_rf_L') && !I1.includes('L_pcb') && !I1.includes('H_filter'), I1);
  await page.evaluate(() => { const g = window.__db.projects.F1.global_params; delete g.L_pcb; window.__db.projects.F1.band = undefined; });
  await page.evaluate(async () => { await cloudLoadOne('F1'); });
  const I2 = await page.evaluate(() => _globalsNotes && _globalsNotes.keys);
  ok('FR1 專案：提示不列 FR2 參數（列沒存過的 PCB 長度）', I2 && I2.includes('L_pcb') && !I2.some(k => /^fr2_/.test(k)), I2);
  await page.evaluate(async () => { await cloudLoadOne('U'); });
  const I3 = await page.evaluate(() => ({ cls: document.body.classList.contains('band-fr2'), chip: document.getElementById('bandChip').textContent, hid: document.getElementById('bandChip').hidden,
    unk: document.getElementById('bandChip').classList.contains('is-unknown'), banner: document.getElementById('band-banner').textContent, fr2: !!calcResults.fr2 }));
  ok('不認得的頻段（FR3）→ 照 FR1 計算、琥珀色標籤與說明', !I3.cls && !I3.fr2 && !I3.hid && I3.unk && /FR3/.test(I3.chip) && /照 FR1/.test(I3.banner), I3);

  console.log('\n[J] 還不支援 FR2 的頁面');
  await page.evaluate(async () => { await cloudLoadOne('F2'); });
  await page.evaluate(() => switchTab(3));
  await page.waitForTimeout(400);
  const J3 = await page.evaluate(() => ({ t: document.getElementById('tab3').textContent, fr1: document.getElementById('tab3-3d').hidden }));
  ok('3D 模擬視圖：不再寫「還不支援」、FR1 的 3D 藏起來（FR2 檢視器或載入訊息）', !/還不支援 FR2/.test(J3.t) && J3.fr1 && /FR2 3D/.test(J3.t), J3.t.slice(0, 160));
  await page.evaluate(() => switchTab(4));
  await page.waitForTimeout(200);
  const J4 = await page.evaluate(() => ({ t: document.getElementById('tab4').textContent, r: !!document.getElementById('sa-gap-rear'), f: !!document.getElementById('sa-gap-front') }));
  ok('敏感度分析：FR2 兩面各自一組 ① air gap（② ③ 寫還不支援）', J4.r && J4.f && /後殼（下方 heatsink）的鰭片 air gap/.test(J4.t) && /② 熱耗、③ 環溫.*FR2 還不支援/.test(J4.t), J4.t.slice(0, 200));
  for (const [i, nm] of [[5, '機構圖定位']]) {
    await page.evaluate(i => switchTab(i), i);
    await page.waitForTimeout(150);
    const t = await page.evaluate(i => document.getElementById('tab' + i).textContent, i);
    ok(nm + '：顯示「還不支援 FR2 專案」', new RegExp(nm + '還不支援 FR2 專案').test(t), t.slice(0, 120));
  }
  await page.evaluate(async () => { window.__alerts = []; await generatePDFReport(); });
  const J = await page.evaluate(() => window.__alerts.slice());
  ok('PDF 報告：提示還不支援 FR2', J.some(m => /PDF 報告還不支援 FR2/.test(m)), J);
  await page.evaluate(() => switchTab(2));
  const J2 = await page.evaluate(() => ({ t: document.getElementById('tab2-result').textContent, comp: document.getElementById('tab2-comp').textContent }));
  ok('視覺化報告：FR2 設計結果＋兩面散熱怎麼決定的＋整機高度算式', /FR2 疊板・雙面散熱/.test(J2.t) && /後殼（RF）/.test(J2.t) && /前蓋（Digital＋PWR）/.test(J2.t) && /整機高 H ＝ 後殼鰭片/.test(J2.t), J2.t.slice(0, 300));
  ok('整機組成：前蓋鰭片、後殼鰭片、塑膠天線罩', /後殼鰭片/.test(J2.comp) && /塑膠天線罩/.test(J2.comp), J2.comp.slice(0, 300));

  console.log('\n[K] 側欄 FR2 區的版面與對比');
  await page.evaluate(() => switchTab(0));
  const K = await page.evaluate(() => {
    const sec = document.getElementById('fr2-section'), out = { trunc: [], wrap: [], xs: new Set(), low: [] };
    const lum = c => { const m = c.match(/[\d.]+/g).map(Number); const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(m[0]) + 0.7152 * f(m[1]) + 0.0722 * f(m[2]); };
    const bgOf = el => { for (let e = el; e; e = e.parentElement) { const b = getComputedStyle(e).backgroundColor; if (b && !/rgba\(0, 0, 0, 0\)|transparent/.test(b)) return b; } return 'rgb(255,255,255)'; };
    sec.querySelectorAll('label:not(.sb-sub):not(.sb-full)').forEach(l => {
      if (!l.getClientRects().length) return;
      if (l.scrollWidth > l.clientWidth + 1) out.trunc.push(l.textContent);
      const lh = parseFloat(getComputedStyle(l).lineHeight) || 16; if (l.getBoundingClientRect().height > lh * 1.6) out.wrap.push(l.textContent);
    });
    sec.querySelectorAll('input[type=number]').forEach(i => { if (i.getClientRects().length) out.xs.add(Math.round(i.getBoundingClientRect().left) + ':' + Math.round(i.getBoundingClientRect().right)); });
    sec.querySelectorAll('*').forEach(el => {
      if (!el.getClientRects().length) return;
      const own = [...el.childNodes].some(n => n.nodeType === 3 && n.textContent.trim()); if (!own) return;
      const cs = getComputedStyle(el), fg = cs.color, bg = bgOf(el);
      const a = lum(fg), b = lum(bg), r = (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
      if (r < 4.5 || parseFloat(cs.fontSize) < 11) out.low.push({ t: el.textContent.trim().slice(0, 20), r: +r.toFixed(2), fs: cs.fontSize });
    });
    out.xs = [...out.xs]; return out;
  });
  ok('標籤都在一行、沒有被截斷', !K.trunc.length && !K.wrap.length, K);
  ok('輸入框左右緣對齊成一直線', K.xs.length === 1, K.xs);
  ok('文字對底色 ≥ 4.5:1、字 ≥ 11px', !K.low.length, K.low);

  console.log('\n[L] 詳細分析');
  await page.evaluate(() => { const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 120; recalc(); switchTab(1); });
  const L = await page.evaluate(() => {
    const cards = [...document.querySelectorAll('#tab1-risk .risk-card')].map(c => ({ role: c.querySelector('.rc-role').textContent, name: c.querySelector('.rc-name').textContent, foot: c.querySelector('.rc-foot').textContent }));
    const R = calcResults, bn = [R.fr2.rear.bn.Component, R.fr2.front.bn.Component];
    const tags = [...document.querySelectorAll('#tab1-table .an-sink')].map(x => x.textContent);
    const r = R.rows.find(x => x.Sink === 'front' && x.Total_W > 0), b = tempBudget(r, R, G);
    return { cards, bn, tags, hsk: b.segs.find(s => s.key === 'hsk').v, want: r.T_sink - G.T_amb, sum: b.segs.reduce((s, x) => s + x.v, 0), tRef: r.T_ref, tAmb: G.T_amb };
  });
  ok('前兩張卡片＝兩面各自的瓶頸（「前蓋瓶頸」「後殼瓶頸」）', L.cards.length === 3 && L.bn.includes(L.cards[0].name) && L.bn.includes(L.cards[1].name) && /瓶頸/.test(L.cards[0].role) && /瓶頸/.test(L.cards[1].role), L.cards);
  ok('瓶頸卡片寫「…依這顆設計」', L.cards.slice(0, 2).every(c => /依這顆設計/.test(c.foot)), L.cards.map(c => c.foot));
  ok('分析表每列標前蓋／後殼', L.tags.length > 0 && L.tags.every(t => t === '前蓋' || t === '後殼'), L.tags);
  ok('溫升組成：散熱器段＝自己那一面的溫度、各段加總＝判定溫度 − 環溫', near(L.hsk, L.want) && near(L.sum, L.tRef - L.tAmb, 1e-9), L);

  console.log('\n[M] 熱往哪一面：板子的設定＋元件覆寫');
  await page.evaluate(async () => { await cloudLoadOne('F2'); const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 120; recalc(); switchTab(0); });
  const M1 = await page.evaluate(() => ({ v: ['rf', 'dg', 'pw'].map(k => document.getElementById('fr2_' + k + '_sink').value), g: [G.fr2_rf_sink, G.fr2_dg_sink, G.fr2_pw_sink],
    order: document.getElementById('fr2-arch-note').textContent, banner: document.getElementById('band-banner').textContent }));
  ok('預設：RF → 後殼、Digital＋PWR → 前蓋（參數控制台三個下拉、G）', M1.v.join() === 'rear,front,front' && M1.g.join() === 'rear,front,front', M1);
  ok('疊的順序＝實際疊構：上 → 下：前蓋 → RF → Digital＋PWR → 後殼', /前蓋 → RF → Digital＋PWR → 後殼/.test(M1.order), M1.order);
  ok('FR2 說明橫幅寫出目前熱的去向', /RF → 後殼、Digital＋PWR → 前蓋/.test(M1.banner), M1.banner);
  const tot = () => page.evaluate(() => { const R = calcResults, q = k => R.fr2[k].Q, all = R.rows.filter(r => r.Total_W > 0).reduce((s, r) => s + r.Total_W, 0),
    w = src => R.rows.filter(r => r._src === src && r.Total_W > 0).reduce((s, r) => s + r.Total_W, 0);
    return { qr: q('rear'), qf: q('front'), all, rf: w('RF'), dg: w('DIGITAL'), pw: w('PWR'), FHf: R.fr2.front.FH, FHr: R.fr2.rear.FH, H: R.RRU_Height, hs: R.fr2.heights,
      res: window.__res(), hF: document.getElementById('fr2-h-front-val').textContent + '｜' + document.getElementById('fr2-h-front-sub').textContent,
      dgS: [...new Set(R.rows.filter(r => r._src === 'DIGITAL').map(r => r.Sink))], blocked: R.blocked }; });
  const M0 = await tot();
  await page.evaluate(() => { document.getElementById('fr2_dg_sink').value = 'rear'; recalc(); });
  const M2 = await tot();
  ok('Digital 板改熱往後殼 → Digital 每列走後殼；後殼熱負載＝RF＋Digital、前蓋只剩 PWR', M2.dgS.join() === 'rear' && near(M2.qr, M2.rf + M2.dg) && near(M2.qf, M2.pw), M2);
  ok('總熱量不變（只換去向）', near(M2.qr + M2.qf, M0.qr + M0.qf) && near(M2.qr + M2.qf, M2.all), { M0, M2 });
  ok('結果卡的標題寫出哪幾片板子：後殼（RF＋Digital）、前蓋（PWR）', /後殼（RF＋Digital）/.test(M2.res) && /前蓋（PWR）/.test(M2.res), M2.res);
  ok('後殼鰭片變高、前蓋鰭片變矮', M2.FHr > M0.FHr && M2.FHf < M0.FHf, { M0: [M0.FHr, M0.FHf], M2: [M2.FHr, M2.FHf] });
  await page.evaluate(() => { document.getElementById('fr2_pw_sink').value = 'rear'; recalc(); });
  const M3 = await tot();
  ok('三片都熱往後殼 → 前蓋沒有熱、不長鰭片（體積推導寫「沒有熱往這一面 → 不長鰭片」、前蓋 h 卡寫「沒有熱往這一面」）', M3.qf === 0 && M3.FHf === 0 && /沒有熱往這一面 → 不長鰭片/.test(M3.res) && /沒有熱往這一面/.test(M3.hF) && !M3.blocked, M3);
  ok('整機高 ＝ 後鰭片 ＋ 基板 ＋ 後腔 ＋ 前腔 ＋ max(前蓋, 天線罩高出前蓋內面)（前蓋沒有鰭片）',
     M3.hs.finF === 0 && near(M3.H, M3.hs.finR + M3.hs.base + M3.hs.cavR + M3.hs.cavF + Math.max(M3.hs.fc, M3.hs.radTop)), M3.hs);
  const M3r = await page.evaluate(() => rruDesignResult(G, components));
  ok('rru_result 帶 board_sink、前蓋 heat_W 0', M3r.board_sink && M3r.board_sink.dg === 'rear' && M3r.board_sink.pw === 'rear' && M3r.front.heat_W === 0, M3r);
  await page.evaluate(() => { ['dg', 'pw'].forEach(k => { document.getElementById('fr2_' + k + '_sink').value = 'front'; }); recalc(); switchTab(0); });
  // 元件覆寫：RF 板上一顆發熱、非 BF IC 的元件改走前蓋
  const M4 = await page.evaluate(() => {
    const i = components.rf.findIndex(c => c._cid && _num(c.Qty) * _num(c['Power(W)']) > 0 && !Fr2Calc.isBfic(c)), c = components.rf[i];
    const before = JSON.stringify(c), W = _num(c.Qty) * _num(c['Power(W)']), q0 = [calcResults.fr2.rear.Q, calcResults.fr2.front.Q];
    const tr = document.querySelectorAll('#subtab0 .comp-table tbody tr')[i], sel = tr.querySelector('td[data-col="Fr2Sink"] select');
    const opts = [...sel.options].map(o => o.value + ':' + o.textContent);
    sel.value = 'front'; sel.dispatchEvent(new Event('change', { bubbles: true }));
    const tr2 = document.querySelectorAll('#subtab0 .comp-table tbody tr')[i], r = calcResults.rows.find(x => x._cid === c._cid);
    return { name: c.Component, cid: c._cid, opts, W, q0, q1: [calcResults.fr2.rear.Q, calcResults.fr2.front.Q], sink: r.Sink, ovr: r.SinkOvr, store: layout3dFr2 && layout3dFr2.sink,
      cls: tr2.className, val: tr2.querySelector('td[data-col="Fr2Sink"] select').value, note: tr2.querySelector('.fr2-sink-note') && tr2.querySelector('.fr2-sink-note').textContent,
      same: JSON.stringify(components.rf[i]) === before, others: calcResults.rows.filter(x => x._src === 'RF' && x._cid !== c._cid).every(x => x.Sink === 'rear'), dirty: projectIsDirty(),
      th: [...document.querySelectorAll('#subtab0 .comp-table thead th')].map(t => t.dataset.col || '').join(',') };
  });
  ok('FR2 元件表多一欄「走哪一面」（導熱方式後面）：跟著板子（後殼）／前蓋（上蓋）／後殼（下方）',
     /Board_Type,Fr2Sink,/.test(M4.th) && M4.opts.join('|') === ':跟著板子（後殼）|front:前蓋（上蓋）|rear:後殼（下方）', M4);
  ok('改走前蓋 → 存在 layout3d_fr2.sink[_cid]、不寫進元件規格（元件物件一個 key 都沒變）', M4.store && M4.store[M4.cid] === 'front' && M4.same, M4);
  ok('這顆的熱算進前蓋（後殼少、前蓋多同樣的瓦數）；同一片板子的其他元件照舊走後殼',
     M4.sink === 'front' && M4.ovr && near(M4.q0[0] - M4.q1[0], M4.W) && near(M4.q1[1] - M4.q0[1], M4.W) && M4.others, M4);
  ok('改過的列上色（fr2-sink-ovr）、下拉顯示前蓋、底下寫「改走前蓋」', /fr2-sink-ovr/.test(M4.cls) && M4.val === 'front' && /改走前蓋/.test(M4.note || ''), M4);
  ok('算未存修改', M4.dirty);
  const M4b = await page.evaluate(() => {
    const ctx = document.createElement('canvas').getContext('2d');
    return [...document.querySelectorAll('#subtab0 td[data-col="Fr2Sink"] select')].map(el => { const cs = getComputedStyle(el); ctx.font = cs.fontWeight + ' ' + cs.fontSize + ' ' + cs.fontFamily;
      const w = Math.max(...[...el.options].map(o => ctx.measureText(o.textContent).width)); return { w: Math.round(w), box: el.clientWidth }; });
  });
  ok('「走哪一面」下拉放得下最長的選項文字（不截斷）', M4b.length > 0 && M4b.every(x => x.w + 28 <= x.box), M4b);
  const M5 = await page.evaluate(() => { switchTab(1); const t = [...document.querySelectorAll('#tab1-table .an-sink.is-ovr')].map(x => x.textContent); switchTab(0); return t; });
  ok('詳細分析：改走的那一列標「前蓋*」', M5.length >= 1 && M5.every(t => t === '前蓋*'), M5);
  // 存檔 → 重新載入：覆寫還在
  await page.evaluate(async () => { window.__writes = []; document.getElementById('fr2_dg_sink').value = 'rear'; recalc(); await cloudSaveProject(); });
  const M6 = await page.evaluate(() => { const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F2' && x.f.rf_data).pop(); return w && w.f; });
  ok('存檔：global_params 寫 fr2_dg_sink＝rear、layout3d_fr2.sink 寫進去、元件不多任何 key',
     M6 && M6.global_params.fr2_dg_sink === 'rear' && M6.global_params.fr2_rf_sink === 'rear' && M6.layout3d_fr2 && M6.layout3d_fr2.sink && M6.layout3d_fr2.sink[M4.cid] === 'front' &&
     !M6.rf_data.some(c => Object.keys(c).some(k => /sink/i.test(k))), M6 && { gp: M6.global_params.fr2_dg_sink, l3: M6.layout3d_fr2 });
  await page.evaluate(async () => { await cloudLoadOne('F1'); await cloudLoadOne('F2'); switchTab(0); });
  const M7 = await page.evaluate(cid => { const r = calcResults.rows.find(x => x._cid === cid), i = components.rf.findIndex(c => c._cid === cid);
    const tr = document.querySelectorAll('#subtab0 .comp-table tbody tr')[i];
    return { sink: r && r.Sink, dg: document.getElementById('fr2_dg_sink').value, val: tr.querySelector('td[data-col="Fr2Sink"] select').value, dirty: projectIsDirty() }; }, M4.cid);
  ok('重新載入：覆寫與板子設定都還原、不算未存修改', M7.sink === 'front' && M7.dg === 'rear' && M7.val === 'front' && !M7.dirty, M7);
  // Excel：FR2 多一欄「走哪一面散熱器（FR2）」
  const M8 = await page.evaluate(() => {
    window.XLSX = { utils: { book_new: () => ({ s: [] }), aoa_to_sheet: d => ({ d }), book_append_sheet: (wb, ws, n) => wb.s.push({ n, d: ws.d }) }, writeFile: wb => { window.__xl = wb; } };
    exportCompExcel('rf'); const d = window.__xl.s[0].d, h = d[0], j = h.indexOf('走哪一面散熱器（FR2）');
    return { h, col: j >= 0 ? d.slice(1, -1).map(r => r[j]) : null };
  });
  ok('元件 Excel：導熱方式後面多一欄「走哪一面散熱器（FR2）」，改走的那一顆寫「元件設定改走」', M8.col && M8.h[M8.h.indexOf('導熱方式') + 1] === '走哪一面散熱器（FR2）' &&
     M8.col.some(v => /前蓋（上蓋）（元件設定改走）/.test(v)) && M8.col.some(v => /後殼（下方 heatsink）（跟著板子）/.test(v)), M8);
  // 改回「跟著板子」→ 刪 key
  const M9 = await page.evaluate(cid => { const i = components.rf.findIndex(c => c._cid === cid), tr = document.querySelectorAll('#subtab0 .comp-table tbody tr')[i], sel = tr.querySelector('td[data-col="Fr2Sink"] select');
    sel.value = ''; sel.dispatchEvent(new Event('change', { bubbles: true })); const r = calcResults.rows.find(x => x._cid === cid);
    return { sink: r.Sink, ovr: r.SinkOvr, store: layout3dFr2 ? (layout3dFr2.sink || null) : null, cls: document.querySelectorAll('#subtab0 .comp-table tbody tr')[i].className }; }, M4.cid);
  ok('改回「跟著板子」→ layout3d_fr2.sink 刪掉、跟著 RF 板走後殼、列不再上色', M9.sink === 'rear' && !M9.ovr && !(M9.store && M9.store[M4.cid]) && !/fr2-sink-ovr/.test(M9.cls), M9);
  await page.evaluate(async () => { await cloudLoadOne('F1'); switchTab(0); });
  const M10 = await page.evaluate(() => { window.__xl = null; exportCompExcel('rf');
    return { th: document.querySelectorAll('.comp-table th[data-col="Fr2Sink"]').length, xl: window.__xl.s[0].d[0].includes('走哪一面散熱器（FR2）') }; });
  ok('FR1 專案：元件表沒有「走哪一面」、Excel 也沒有那一欄', M10.th === 0 && !M10.xl, M10);

  console.log('\n[N] 排列通吃（位置欄位）、PWR 分板／合板、平對接、兩面鰭片、舊專案轉換');
  await page.evaluate(async () => { await cloudLoadOne('F2'); document.getElementById('fr2_dg_sink').value = 'front'; recalc(); switchTab(0); });
  const setv = (id, v) => page.evaluate(([id, v]) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
  const lay = () => page.evaluate(() => { const L = fr2Layout(G); return { err: L.err, warn: L.warn, raw: L.raw, conn: L.conn && { edge: L.conn.edge, onMid: L.conn.onMid, gap: L.conn.gap, across: L.conn.across, y0: L.conn.y0, y1: L.conn.y1, cx: (L.conn.x0 + L.conn.x1) / 2 - (L.rf ? L.rf.x0 : 0), alongX: L.conn.alongX },
    ys: L.ys, pw: L.pw, stack: L.stack, pm: L.pwMode, rd: (document.getElementById('fr2-plan-rd') || {}).textContent || '', blocked: calcResults.blocked, bad: calcResults.badGlobals }; });
  // 使用者的實際擺法（CAD 圖）：Digital 往下多 40、往左；PWR 在 Digital 右邊、間隔 2.5、下緣（I/O 端）對齊
  await page.evaluate(() => { const S = (k, v) => { document.getElementById(k).value = v; };
    S('fr2_rf_L', 353); S('fr2_rf_W', 161); S('fr2_dg_L', 384); S('fr2_dg_W', 204.5); S('fr2_pw_L', 34); S('fr2_pw_W', 148);
    S('fr2_dg_x', -40); S('fr2_dg_z', -179.5); S('fr2_pw_mode', 'beside'); S('fr2_pw_by', 'right'); S('fr2_pw_gap', 2.5); S('fr2_pw_edge', 'start'); S('fr2_pw_off', 0);
    S('fr2_b2b', 7.3); S('fr2_base_h', 12.7); S('fr2_cav_r', 24); S('fr2_cav_f', 1); S('fr2_fc_t', 5); S('fr2_rad_gap', 0.5); recalc(); });
  const N1 = await lay();
  ok('使用者的實際擺法算得出來（沒有錯誤）：PWR 在 Digital 右邊 2.5 mm、下緣對齊', !N1.blocked && !N1.err.length && N1.raw.pw.x0 === -40 && N1.raw.pw.z0 === 27.5, N1);
  ok('連接器在 RF 板左邊（跟 Digital 重疊的那一條）、RF 中線上', N1.conn && N1.conn.edge === 'left' && N1.conn.onMid && near(N1.conn.cx, 353 / 2, 1e-6) && N1.conn.across === 25, N1.conn);
  ok('連接器夾在 RF 背面與 Digital 正面之間（厚度方向）', near(N1.conn.y1, N1.ys.rf[0]) && near(N1.conn.y0, N1.ys.dg[1]), { conn: N1.conn, ys: N1.ys });
  ok('小圖讀值：重疊 344 × 25、連接器在 RF 左邊中線上、PWR ↔ Digital 間隔 2.5（下緣對齊）',
     /RF ↔ Digital 重疊 344 × 25 mm · 連接器在 RF 左邊、RF 中線上/.test(N1.rd) && /PWR ↔ Digital 間隔 2.5 mm（下緣對齊）/.test(N1.rd), N1.rd);
  await setv('fr2_pw_edge', 'end'); await setv('fr2_pw_off', -5);
  const N2 = await lay();
  ok('對齊上緣＋偏移 −5 → PWR 上緣＝Digital 上緣 − 5', near(N2.raw.pw.x1, N2.raw.dg.x1 - 5), N2.raw);
  await setv('fr2_pw_edge', 'start'); await setv('fr2_pw_off', 0);
  // 位置欄位（取代原本的快速擺法＋座標兩格）：改了就生效
  await setv('fr2rel-dg-align', 'end');
  const N3 = await page.evaluate(() => ({ pos: [G.fr2_dg_x, G.fr2_dg_z], off: document.getElementById('fr2rel-dg-off').value, amt: document.getElementById('fr2rel-dg-amt').value }));
  ok('位置欄位：選「Digital 上緣＝RF 上緣」→ 馬上生效（再移歸 0）：Digital 下緣 −31、重疊 25 不變', N3.pos.join() === '-31,-179.5' && N3.off === '0' && N3.amt === '25', N3);
  await setv('fr2rel-dg-align', 'start'); await setv('fr2rel-dg-off', -40);
  // 小圖不能拖（使用者 2026-12：不需要拖曳 → 移除）：在 Digital 板上按住拖，位置不變
  const box = await page.evaluate(() => { const el = document.querySelector('#fr2-plan rect[data-b="dg"]') || document.querySelector('#fr2-plan svg'); el.scrollIntoView({ block: 'center' }); const r = el.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  const z0 = await page.evaluate(() => G.fr2_dg_z);
  await page.mouse.move(box.x, box.y); await page.mouse.down(); await page.mouse.move(box.x + 30, box.y, { steps: 3 }); await page.mouse.up();
  const N4 = await page.evaluate(() => ({ z: G.fr2_dg_z, tip: !!document.getElementById('fr2-plan-tip'), fn: typeof window.fr2PlanDown, cur: getComputedStyle(document.querySelector('#fr2-plan svg')).cursor }));
  ok('平面排列小圖不能拖：拖過去位置不變、沒有拖曳提示', N4.z === z0 && !N4.tip && N4.fn === 'undefined' && N4.cur !== 'grab' && N4.cur !== 'move', { z0, N4 });
  await page.evaluate(() => { document.getElementById('fr2_dg_z').value = -179.5; recalc(); });
  // PWR 跟 Digital 合板
  await setv('fr2_pw_mode', 'merged');
  const N5 = await page.evaluate(() => { const vis = window.__visT, R = calcResults;
    return { pwL: vis('fr2_pw_L'), pwSink: vis('fr2_pw_sink'), by: vis('fr2_pw_by'), lay: fr2Layout(G).pw, boards: [...new Set(R.rows.filter(r => r._src === 'PWR').map(r => r.Board))], sinks: [...new Set(R.rows.filter(r => r._src === 'PWR').map(r => r.Sink))],
      blocked: R.blocked, rd: document.getElementById('fr2-plan-rd').textContent, res: window.__res(), order: document.getElementById('fr2-arch-note').textContent,
      pcbW: R.fr2.weights.pcb, area: Fr2Calc.area(R.fr2.lay.rf) + Fr2Calc.area(R.fr2.lay.dg) }; });
  ok('合板：沒有 PWR 板（PWR 板大小、熱往哪一面、貼著 Digital 的設定都藏起來）、PWR 的元件在 Digital 板上、跟著 Digital 的熱', !N5.blocked && N5.lay === null && !N5.pwL && !N5.pwSink && !N5.by &&
     N5.boards.join() === 'dg' && N5.sinks.join() === 'front' && /PWR 跟 Digital 合板/.test(N5.rd) && /Digital（含 PWR）/.test(N5.order) && /前蓋（Digital）/.test(N5.res), N5);
  await setv('fr2_dg_sink', 'rear');
  const N5b = await page.evaluate(() => [...new Set(calcResults.rows.filter(r => r._src === 'PWR').map(r => r.Sink))]);
  ok('合板時 Digital 熱往後殼 → PWR 的元件也走後殼', N5b.join() === 'rear', N5b);
  await setv('fr2_dg_sink', 'front'); await setv('fr2_pw_mode', 'beside');
  // 平對接：同一層、不重疊、對齊一面
  await setv('fr2_arch', 'dual-flat');
  const N6a = await lay();
  ok('平對接時 Digital 還疊在 RF 上 → 擋計算（寫出重疊多少）', N6a.blocked && N6a.bad.some(x => x.key === 'fr2_dg_x' && /平對接：RF 板跟 Digital 板重疊 344 × 25 mm/.test(x.why)), N6a.bad);
  const N6l = await page.evaluate(() => ({ lab: document.getElementById('fr2rel-dg-amt-lab').textContent, amt: document.getElementById('fr2rel-dg-amt').value }));
  ok('平對接：那一格改叫「跟 RF 間隔」、現在疊著 → 間隔是負的（−25）', N6l.lab === '跟 RF 間隔 (mm)' && N6l.amt === '-25', N6l);
  await setv('fr2_pw_by', 'bottom'); await setv('fr2rel-dg-amt', 2); await setv('fr2rel-dg-off', 0);
  const N6 = await lay();
  const t6 = await page.evaluate(() => fr2Thick(G));
  ok('平對接：Digital 在 RF 左邊、間隔 2、下緣對齊 → 不重疊、算得出來', !N6.blocked && N6.raw.dg.z1 === -2 && N6.raw.dg.x0 === 0 && N6.stack === 'flat', N6);
  ok('對齊背面：三片的背面在同一個面（RF 背面）', near(N6.ys.dg[0], N6.ys.rf[0]) && near(N6.ys.pw[0], N6.ys.rf[0]) && near(N6.ys.dg[1] - N6.ys.dg[0], t6.dg), N6.ys);
  ok('平對接的連接器：跨在兩片之間（RF 左邊）、RF 中線上、從背面往外凸連接器高度', N6.conn && N6.conn.edge === 'left' && N6.conn.gap === 2 && N6.conn.onMid && near(N6.conn.y1, N6.ys.rf[0]) && near(N6.conn.y1 - N6.conn.y0, 7.3), N6.conn);
  ok('小圖讀值：間隔 2 mm · 連接器跨在 RF 左邊', /RF ↔ Digital 間隔 2 mm · 連接器跨在 RF 左邊/.test(N6.rd), N6.rd);
  // 平對接時板子照離基座高度擺（殼體不動）：離基座 21.6 → 天線面離基座 24、前蓋內面 25（後腔 24 ＋ 前腔 1）→ 天線面往上只有 1 mm
  await setv('fr2_base_h', 21.6); await setv('fr2_flat_face', 'front');
  const N7 = await lay();
  ok('對齊天線面：連接器在天線面那一側往外凸 7.3、頂到前蓋內面（天線面往上 1）→ 擋計算（殼體放不下：連接器）', N7.blocked && N7.bad.some(x => x.key === 'fr2_cav_r' && /連接器/.test(x.why)) && near(N7.ys.dg[1], 0), N7.bad);
  await setv('fr2_flat_face', 'rear'); await setv('fr2_base_h', 12.7); await setv('fr2_arch', 'dual-stack'); await setv('fr2_pw_by', 'right');
  await page.evaluate(() => { document.getElementById('fr2_dg_x').value = -40; document.getElementById('fr2_dg_z').value = -179.5; recalc(); });
  // 位置欄位：對齊的選項寫出誰對誰、PWR 相對 RF 板定位、重疊時寫出怎麼分開（使用者定義 2026-12）
  await page.evaluate(() => { const S = (k, v) => { document.getElementById(k).value = v; }; S('fr2_dg_x', -40); S('fr2_dg_z', -175); fr2RelReset(); recalc(); });
  const P1 = await page.evaluate(() => { const vis = window.__visT, v = id => document.getElementById(id).value,
    opt = id => [...document.getElementById(id).options].map(o => o.value + ':' + o.textContent).join('|');
    return { side: v('fr2rel-dg-side'), amt: v('fr2rel-dg-amt'), al: v('fr2rel-dg-align'), off: v('fr2rel-dg-off'), offLab: document.getElementById('fr2rel-dg-off-lab').textContent,
      alOpt: opt('fr2rel-dg-align'), edgeOpt: opt('fr2_pw_edge'), rd: document.getElementById('fr2rel-dg-read').textContent, plan: document.getElementById('fr2-plan-rd').textContent,
      old: ['fr2-preset', 'fr2-preset-apply'].map(id => !!document.getElementById(id)), xVis: vis('fr2_dg_x') || vis('fr2_dg_z'), dirty: projectIsDirty() }; });
  ok('實際案子的位置用一組欄位說：Digital 在 RF 左邊、重疊 29.5、Digital 下緣＝RF 下緣、往上再移 −40；座標只是一行讀值', P1.side === 'left' && P1.amt === '29.5' && P1.al === 'start' && P1.off === '-40' &&
     P1.offLab === '往上再移 Y (mm)' && /X -175、Y -40 mm/.test(P1.rd), P1);
  ok('沒有「快速擺法」框、沒有「套用」鈕、看不到座標輸入框', !P1.old.some(Boolean) && !P1.xVis, P1);
  ok('對齊的選項寫出誰對誰：Digital 下緣＝RF 下緣／上緣／中線；PWR 貼著 Digital：PWR 下緣＝Digital 下緣…', P1.alOpt === 'start:Digital 下緣＝RF 下緣|end:Digital 上緣＝RF 上緣|center:Digital 中線＝RF 中線' &&
     P1.edgeOpt === 'start:PWR 下緣＝Digital 下緣|end:PWR 上緣＝Digital 上緣|center:PWR 中線＝Digital 中線', P1);
  ok('小圖讀值寫出 PWR 跟 RF 板的關係：PWR 離 RF 板 6 mm（在 RF 下方）', /PWR 離 RF 板 6 mm（在 RF 下方）/.test(P1.plan), P1.plan);
  await setv('fr2rel-dg-side', 'top');
  const P2 = await page.evaluate(() => ({ al: [...document.getElementById('fr2rel-dg-align').options].map(o => o.textContent).join('|'), lab: document.getElementById('fr2rel-dg-off-lab').textContent, off: document.getElementById('fr2rel-dg-off').value,
    pos: [G.fr2_dg_x, G.fr2_dg_z] }));
  ok('換到上方：板子搬過去（重疊 29.5 照舊）；對齊選項變成左緣／右緣、那一格變「往右再移」、再移歸 0', P2.al === 'Digital 左緣＝RF 左緣|Digital 右緣＝RF 右緣|Digital 中線＝RF 中線' && P2.lab === '往右再移 X (mm)' && P2.off === '0' &&
     P2.pos.join() === '323.5,0', P2);
  await setv('fr2rel-dg-side', 'left'); await setv('fr2rel-dg-amt', 29.5); await setv('fr2rel-dg-align', 'end');
  const P3 = await page.evaluate(() => ({ pos: [G.fr2_dg_x, G.fr2_dg_z], plan: document.getElementById('fr2-plan-rd').textContent }));
  ok('Digital 上緣＝RF 上緣 → Digital 往上 9 mm，PWR（貼著 Digital）跟著上去 → 讀值寫「PWR 有 3 × … mm 在 RF 板底下：PWR 往下移 3 mm 就離開 RF 板」',
     P3.pos.join() === '-31,-175' && /PWR 有 3 × 129 mm 在 RF 板底下：PWR 往下移 3 mm 就離開 RF 板/.test(P3.plan), P3);
  await setv('fr2rel-dg-amt', '');
  const P4 = await page.evaluate(() => ({ pos: [G.fr2_dg_x, G.fr2_dg_z], amt: document.getElementById('fr2rel-dg-amt').value }));
  ok('清空「跟 RF 重疊」→ 位置不動、放回原值', P4.pos.join() === '-31,-175' && P4.amt === '29.5', P4);
  await setv('fr2rel-dg-align', 'start'); await setv('fr2rel-dg-off', -40);
  // PWR 改成相對 RF 板定位：板子不跳；之後 Digital 怎麼動 PWR 都留在原地
  await setv('fr2_pw_mode', 'free');
  const P5 = await page.evaluate(() => { const v = id => document.getElementById(id).value;
    return { pw: fr2Layout(G).raw.pw, xz: [G.fr2_pw_x, G.fr2_pw_z], side: v('fr2rel-pw-side'), amt: v('fr2rel-pw-amt'), al: v('fr2rel-pw-align'), off: v('fr2rel-pw-off'),
      opt: [...document.getElementById('fr2rel-pw-align').options].map(o => o.textContent).join('|'), mode: [...document.getElementById('fr2_pw_mode').options].map(o => o.textContent).join('|') }; });
  ok('PWR 換成「相對 RF 板定位」：板子留在原地（−40, 32）；欄位＝在 RF 下方、間隔 6、PWR 左緣＝RF 左緣、往右再移 32', P5.xz.join() === '-40,32' && P5.pw.x0 === -40 && P5.pw.z0 === 32 &&
     P5.side === 'bottom' && P5.amt === '6' && P5.al === 'start' && P5.off === '32' && P5.opt === 'PWR 左緣＝RF 左緣|PWR 右緣＝RF 右緣|PWR 中線＝RF 中線' && /分板・相對 RF 板定位/.test(P5.mode), P5);
  await setv('fr2rel-pw-amt', 10);
  const P6 = await page.evaluate(() => fr2Layout(G).raw.pw);
  ok('PWR 跟 RF 間隔改 10 → PWR 上緣＝RF 下緣 − 10', P6.x1 === -10 && P6.z0 === 32, P6);
  await setv('fr2rel-dg-amt', 60);
  const P7 = await page.evaluate(() => ({ pw: fr2Layout(G).raw.pw, bad: calcResults.badGlobals.map(b => b.key + '｜' + globalLabel(b.key)), blocked: calcResults.blocked,
    plan: document.getElementById('fr2-plan-rd').textContent, red: document.getElementById('fr2rel-pw-amt').classList.contains('sb-bad'), gate: document.querySelector('#comp-missing-banner') ? document.querySelector('#comp-missing-banner').textContent : '' }));
  ok('Digital 往右撞到 PWR：PWR 不動；擋計算（名稱寫「PWR 板位置」、紅框在 PWR 的間隔那一格）；讀值寫出怎麼分開',
     P7.pw.z0 === 32 && P7.blocked && P7.bad.includes('fr2_pw_x｜PWR 板位置') && P7.red && /PWR ↔ Digital 重疊 30 × 28 mm：同一水平、不可以重疊：PWR 往右移 28 mm（或 Digital 往左移 28 mm）就分開/.test(P7.plan), P7);
  await page.evaluate(() => jumpToGlobal('fr2_pw_x'));
  ok('點擋計算提示裡的「PWR 板位置」→ 跳到 PWR 的間隔那一格', await page.evaluate(() => document.activeElement && document.activeElement.id === 'fr2rel-pw-amt'));
  await setv('fr2rel-dg-amt', 29.5);
  await setv('fr2_pw_mode', 'beside');
  const P8 = await page.evaluate(() => ({ pw: fr2Layout(G).raw.pw, by: G.fr2_pw_by, gap: G.fr2_pw_gap, edge: G.fr2_pw_edge, off: G.fr2_pw_off }));
  ok('換回「貼著 Digital 板」：板子不跳，換算成 Digital 右邊、間隔 2.5、PWR 下緣＝Digital 下緣、往上再移 −4', P8.pw.x0 === -44 && P8.pw.z0 === 32 && P8.by === 'right' && P8.gap === 2.5 && P8.edge === 'start' && P8.off === -4, P8);
  await setv('fr2_pw_off', 0);
  // 存檔：只存座標（畫面上的說法不存）；重開專案照座標重新說
  const P9 = await page.evaluate(async () => { await cloudSaveProject(); const gp = window.__db.projects.F2.global_params;
    const r = { has: ['fr2_dg_x', 'fr2_dg_z'].map(k => gp[k]), no: ['fr2_dg_side', 'fr2_ov', 'fr2_dg_gap', 'fr2_dg_align', 'fr2_pw_rside'].filter(k => k in gp) };
    document.getElementById('fr2rel-dg-side').value = 'bottom'; fr2RelUI.dg.side = 'bottom';
    await cloudLoadOne('F2'); r.side = document.getElementById('fr2rel-dg-side').value; r.dirty = projectIsDirty(); r.amt = document.getElementById('fr2rel-dg-amt').value; return r; });
  ok('存檔只存座標（不存哪一邊、重疊、對齊）；重開專案照座標重新認（左邊、重疊 29.5）、不算未存修改', P9.has.join() === '-40,-175' && !P9.no.length && P9.side === 'left' && P9.amt === '29.5' && !P9.dirty, P9);
  // 兩面鰭片：各自的製程、air gap、拔模角
  await setv('fr2_front_tech', 'Die-casting Fin (0.90)');
  const N8 = await page.evaluate(() => { const vis = id => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0; }, R = calcResults;
    return { fDC: R.fr2.front.isDC, rDC: R.fr2.rear.isDC, fDraft: vis('fr2_front_draft'), rDraft: vis('fr2_rear_draft'), emb: vis('fin-custom-emb'), dc: vis('fin-custom-dc'),
      rr: rruDesignResult(G, components) }; });
  ok('前蓋改 Die-casting：前蓋走 Die-casting、後殼照 Embedded；拔模角只在前蓋出現；兩種製程的自訂係數框都出現',
     N8.fDC && !N8.rDC && N8.fDraft && !N8.rDraft && N8.emb && N8.dc && N8.rr.front.fin_tech === 'Die-casting' && N8.rr.rear.fin_tech === 'Embedded' && N8.rr.front.draft_deg === 1.25, N8);
  // 鰭片比較高的那一面拿來試（另一面多半不需要鰭片）
  const N9 = await page.evaluate(() => { const R = calcResults, k = R.fr2.rear.FH >= R.fr2.front.FH ? 'rear' : 'front', o = k === 'rear' ? 'front' : 'rear', nm = FR2_SINK_SHORT[k];
    const ar = R.fr2[k].aspect_ratio, FH = R.fr2[k].FH; document.getElementById('fr2-ar-' + k + '-find').click();
    const res = document.getElementById('fr2-ar-' + k + '-res'), btn = res.querySelector('button'), lo = saGapData(G, components, k).lowAR;
    const out = { k, nm, FH, ar, val: document.getElementById('fr2-ar-' + k + '-val').textContent, txt: res.textContent, hidden: res.hidden, lo: lo && lo.x, oGap0: G['fr2_' + o + '_gap'] };
    if (btn) btn.click(); out.gap = G[finGapKey(G, k)]; out.oGap = G['fr2_' + o + '_gap']; out.txt2 = document.getElementById('fr2-ar-' + k + '-res').textContent;
    // 不需要鰭片的那一面：直接說不用選
    const o2 = calcResults.fr2[o]; document.getElementById('fr2-ar-' + o + '-find').click(); out.otxt = document.getElementById('fr2-ar-' + o + '-res').textContent; out.oFH = o2.FH; out.oQ = o2.Q;
    return out; });
  ok('流阻比卡片＝這一面的鰭片高 ÷ air gap', N9.FH > 0 && N9.val === N9.ar.toFixed(1), N9);
  ok('「找最低流阻比的 air gap」：寫出結果、套用只改這一面的 air gap', !N9.hidden && new RegExp(N9.nm + '最低流阻比').test(N9.txt) && N9.gap === N9.lo && N9.oGap === N9.oGap0 && /已套用/.test(N9.txt2), N9);
  ok('另一面不需要鰭片（或沒有熱）時直接說不用選', N9.oFH > 0 || /不需要鰭片|不長鰭片/.test(N9.otxt), N9);
  await page.evaluate(() => { document.getElementById('fr2_rear_gap').value = 11.6; document.getElementById('fr2_front_gap').value = 11.6; document.getElementById('fr2_front_tech').value = 'Embedded Fin (0.95)'; recalc(); });
  // 銅塊、錫片：FR2 沒有 Copper Coin 元件就藏起來
  const N10 = await page.evaluate(() => { const vis = id => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0; };
    const has0 = fr2HasCoin(), v0 = [vis('Coin_L_Setting'), vis('K_Solder'), vis('Voiding')];
    const cc = []; ['rf', 'digital', 'pwr'].forEach(k => components[k].forEach(c => { if (c.Board_Type === 'Copper Coin') { cc.push(c); c.Board_Type = 'Thermal Via'; } })); recalc();
    const v1 = [vis('Coin_L_Setting'), vis('K_Solder'), vis('Voiding')];
    cc.forEach(c => { c.Board_Type = 'Copper Coin'; }); recalc();
    return { has0, v0, v1, n: cc.length }; });
  ok('銅塊／錫片：有 Copper Coin 元件才出現；都沒有就藏起來', (N10.has0 ? N10.v0.every(Boolean) : !N10.v0.some(Boolean)) && !N10.v1.some(Boolean), N10);
  // 舊的 FR2 專案（存過快速擺法、單一組鰭片）→ 轉成座標＋兩面同一組鰭片，結果不變
  const N11 = await page.evaluate(async () => {
    const gp = Object.assign({}, window.__db.projects.F2.global_params);
    Object.keys(gp).filter(k => /^fr2_/.test(k)).forEach(k => delete gp[k]);
    Object.assign(gp, { fr2_rf_L: 300, fr2_rf_W: 250, fr2_dg_L: 300, fr2_dg_W: 200, fr2_pw_L: 80, fr2_pw_W: 200, fr2_dg_side: 'left', fr2_ov: 25, fr2_pw_side: 'bottom',
      fr2_b2b: 10, fr2_cav_f: 15, fr2_fc_t: 4, fr2_cav_r: 25, fr2_ant_L: 150, fr2_ant_W: 120, fr2_ant_dx: 0, fr2_ant_dz: 0, fr2_scan_az: 60, fr2_scan_el: 15, fr2_scan_mg: 5,
      fr2_rad_gap: 6, fr2_rad_t: 2.5, fr2_rad_density: 1.2, fr2_hp_n: 4, fr2_hp_qmax: 35, Gap: 10, Fin_t: 1.5, fin_tech_selector_v2: 'Die-casting Fin (0.90)', Draft_Angle: 1.5 });
    const legacy = Fr2Calc.layout(Object.assign({}, gp), fr2Thick(gp));
    window.__db.projects.OLD = Object.assign({}, JSON.parse(JSON.stringify(window.__db.projects.F2)), { project_name: '舊 FR2 案', global_params: gp, layout3d_fr2: null });
    await cloudLoadOne('OLD');
    const L = fr2Layout(G);
    return { mode: G.fr2_pw_mode, pos: [G.fr2_dg_x, G.fr2_dg_z, G.fr2_pw_x, G.fr2_pw_z], LW: [L.L, L.W], legacyLW: [legacy.L, legacy.W], pw: L.pw, legacyPw: legacy.pw,
      baseH: G.fr2_base_h, ys: JSON.stringify(L.ys), legacyYs: JSON.stringify(legacy.ys), cav: [G.fr2_cav_r, legacy.cavR], cavF: G.fr2_cav_f, antF: L.cavF,
      fins: ['rear', 'front'].map(k => [G['fr2_' + k + '_gap'], G['fr2_' + k + '_fin_t'], G['fr2_' + k + '_tech'], G['fr2_' + k + '_draft']].join()),
      notes: (_globalsNotes && _globalsNotes.keys) || [], dirty: projectIsDirty(), blocked: calcResults.blocked };
  });
  ok('舊 FR2 專案：照原本的快速擺法轉成座標（PWR＝自由位置），外殼大小、PWR 位置跟原本一樣', N11.mode === 'free' && N11.pos.join() === '0,-175,-80,0' && N11.LW.join() === N11.legacyLW.join() && JSON.stringify(N11.pw) === JSON.stringify(N11.legacyPw), N11);
  ok('舊 FR2 專案：兩面鰭片都用原本那一組（Gap 10、厚 1.5、Die-casting、拔模 1.5；有鰭片的那一面換算成根部，鰭尖跟原本差 ≤ 0.02）', N11.fins.every(f => { const q = f.split(','); return near(+q[0], 10, 0.021) && near(+q[1], 1.5, 0.021) && q[2] === 'Die-casting Fin (0.90)' && q[3] === '1.5'; }), N11.fins);
  ok('舊 FR2 專案（後腔＝基座 → RF 背面 25、前腔＝天線面 → 前蓋內面 15）→ 離基座＝25 − 連接器 10 − 板厚 1.6＝13.4、後腔＝基座 → 開口（天線面那一層）＝27.4、前腔 15；厚度方向的位置跟原本一樣',
     near(N11.baseH, 13.4) && near(N11.cav[0], 27.4) && near(N11.cavF, 15) && N11.ys === N11.legacyYs && near(N11.antF, 15), N11);
  ok('轉換過的參數不列入「出廠預設」提示、不算未存修改', !N11.notes.some(k => /fr2_(dg_x|dg_z|pw_x|pw_z|pw_mode|rear_|front_|arch|base_h|cav_r|cav_f)/.test(k)) && !N11.dirty && !N11.blocked, N11);
  // 敏感度分析（FR2）：兩面各自的 air gap
  await page.evaluate(() => switchTab(4)); await page.waitForTimeout(200);
  const N12 = await page.evaluate(() => ({ r: document.getElementById('sa-gap-sec-rear') && document.getElementById('sa-gap-sec-rear').textContent.slice(0, 80), f: !!document.getElementById('sa-gap-front') }));
  ok('敏感度分析 ①：後殼、前蓋各一組（每一點只改那一面的 air gap）', N12.r && /後殼（下方 heatsink）的鰭片根部 air gap/.test(N12.r) && N12.f, N12);
  await page.evaluate(() => switchTab(0));

  console.log('\n[O] 整機架構下拉（使用者定義 2026-12）：雙面／單面散熱 × 疊板／平對接，選了之後只留要填的欄位');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(0); });
  const vis = ids => page.evaluate(ids => { const o = {}; ids.forEach(id => { o[id] = window.__visT(id); }); return o; }, ids);
  const IDS = ['fr2_arch', 'fr2_flat_face', 'fr2_front_mat', 'fr2_rf_sink', 'fr2_dg_sink', 'fr2_cav_f', 'fr2_fc_t', 'fr2_scan_az', 'fr2_front_gap', 'fr2_front_tech', 'fr2-ar-front', 'fr2_rear_gap', 'fr2_rad_gap'];
  const O0 = await vis(IDS);
  const n0 = await page.evaluate(() => ({ note: document.getElementById('fr2-arch-note').textContent, opts: [...document.getElementById('fr2_arch').options].map(o => o.value + ':' + o.textContent) }));
  ok('整機架構下拉：六種（雙面／單面 × 疊板 RF 在上／疊板 Digital 在上／平對接），底下一行寫誰疊誰', n0.opts.join('|') ===
     'dual-stack:雙面散熱・疊板（RF 在上）|dual-stack-dg:雙面散熱・疊板（Digital 在上）|dual-flat:雙面散熱・平對接|single-stack:單面散熱・疊板（RF 在上）|single-stack-dg:單面散熱・疊板（Digital 在上）|single-flat:單面散熱・平對接' &&
     n0.note === '上 → 下：前蓋 → RF → Digital＋PWR → 後殼', n0);
  ok('雙面・疊板：熱往哪一面、前腔、前蓋厚、掃描角、前蓋鰭片都在；對齊的面、前蓋材質藏起來', O0.fr2_rf_sink && O0.fr2_cav_f && O0.fr2_fc_t && O0.fr2_scan_az && O0.fr2_front_gap && O0['fr2-ar-front'] && !O0.fr2_flat_face && !O0.fr2_front_mat, O0);
  await setv('fr2_arch', 'single-stack');
  const O1 = await vis(IDS);
  const R1 = await page.evaluate(() => { const R = calcResults, th = [...document.querySelectorAll('#subtab0 .comp-table thead th')].map(t => t.dataset.col || '');
    return { blocked: R.blocked, sinks: [...new Set(R.rows.map(r => r.Sink))], fQ: R.fr2.front.Q, fFH: R.fr2.front.FH, rQ: R.fr2.rear.Q, all: R.rows.filter(r => r.Total_W > 0).reduce((s, r) => s + r.Total_W, 0),
      plastic: R.fr2.plastic, wFront: R.fr2.weights.front, wRad: R.fr2.weights.radome, A: R.L_hsk * R.W_hsk, rad: _num(G.fr2_rad_t) * _num(G.fr2_rad_density) / 1e6, H: R.RRU_Height, hs: R.fr2.heights,
      col: th.includes('Fr2Sink'), res: window.__res(), note: document.getElementById('fr2-arch-note').textContent, rr: rruDesignResult(G, components) }; });
  ok('單面・疊板（整片塑膠罩）：藏起熱往哪一面、前蓋厚、掃描角、前蓋鰭片、離天線（推導值）；前腔（罩的腔）照樣要填；出現前蓋材質；後殼鰭片照樣在',
     !O1.fr2_rf_sink && O1.fr2_cav_f && !O1.fr2_fc_t && !O1.fr2_scan_az && !O1.fr2_front_gap && !O1['fr2-ar-front'] && O1.fr2_front_mat && O1.fr2_rear_gap && !O1.fr2_rad_gap, O1);
  ok('單面：熱全部往後殼（含原本改走前蓋的元件）、前蓋不長鰭片；元件表沒有「走哪一面」', !R1.blocked && R1.sinks.join() === 'rear' && R1.fQ === 0 && R1.fFH === 0 && near(R1.rQ, R1.all) && !R1.col && /單面散熱：前蓋不散熱/.test(R1.res), R1);
  ok('整片塑膠罩：沒有金屬前蓋的重量、天線罩＝整個前面；整機高＝後鰭片＋基板＋後腔＋罩的腔＋罩厚（殼體決定）', R1.plastic && R1.wFront === 0 && near(R1.wRad, R1.A * R1.rad, 1e-9) &&
     near(R1.H, R1.hs.finR + R1.hs.base + R1.hs.cavR + R1.hs.cavF + R1.hs.fc) && R1.hs.fc === R1.hs.radTop, R1);
  ok('rru_result：arch single-stack、front_mat plastic、前蓋 heat_W 0', R1.rr.arch === 'single-stack' && R1.rr.front_mat === 'plastic' && R1.rr.front.heat_W === 0 && R1.rr.board_sink.rf === 'rear', R1.rr);
  await setv('fr2_front_mat', 'metal');
  const O2 = await vis(IDS);
  const R2 = await page.evaluate(() => ({ plastic: calcResults.fr2.plastic, wFront: calcResults.fr2.weights.front, fFH: calcResults.fr2.front.FH }));
  ok('單面・金屬蓋：前腔、前蓋厚、掃描角回來（塑膠窗照掃描角）；前蓋還是不長鰭片、有金屬重量', O2.fr2_cav_f && O2.fr2_fc_t && O2.fr2_scan_az && !O2.fr2_front_gap && !R2.plastic && R2.wFront > 0 && R2.fFH === 0, { O2, R2 });
  await setv('fr2_arch', 'single-flat');
  const O3 = await vis(IDS);
  const O3b = await page.evaluate(() => calcResults.badGlobals.map(b => b.key));
  ok('單面・平對接：出現對齊的面；Digital 還疊在 RF 上 → 擋計算（平對接不可以重疊）', O3.fr2_flat_face && O3.fr2_front_mat && !O3.fr2_rf_sink && O3b.includes('fr2_dg_x'), { O3, O3b });
  await setv('fr2_arch', 'single-stack');
  await page.evaluate(() => switchTab(4)); await page.waitForTimeout(150);
  const O4 = await page.evaluate(() => ({ intro: document.querySelector('#tab4 .sa-intro').textContent, f: document.getElementById('sa-gap-sec-front') && document.getElementById('sa-gap-sec-front').textContent }));
  ok('敏感度分析（單面）：只選後殼的 air gap；前蓋寫「單面散熱：前蓋不散熱」', /單面散熱/.test(O4.intro) && /前蓋不散熱/.test(O4.f || ''), O4);
  await page.evaluate(() => switchTab(0));
  await setv('fr2_front_mat', 'plastic'); await setv('fr2_arch', 'dual-stack');
  const O5 = await page.evaluate(() => ({ sinks: [...new Set(calcResults.rows.filter(r => r.SinkOvr).map(r => r.Sink))], ovr: calcResults.fr2.ovr }));
  ok('切回雙面：元件設定的「走哪一面」又生效（資料沒有被刪）', O5.ovr >= 1 && O5.sinks.join() === 'front', O5);

  console.log('\n[P] 上下蓋各自的安全係數（使用者定義 2026-12：兩面的瓶頸元件不同 → 餘裕分開留）');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(0); });
  const sfState = () => page.evaluate(() => { const vis = id => { const el = document.getElementById(id); return !!el && el.getClientRects().length > 0; }, R = calcResults;
    return { vis: [vis('Margin'), vis('fr2_rear_margin'), vis('fr2_front_margin')], blocked: R.blocked, bad: (R.badGlobals || []).map(b => b.key + '｜' + globalLabel(b.key)),
      rQ: R.fr2 && R.fr2.rear.Q, fQ: R.fr2 && R.fr2.front.Q, rTP: R.fr2 && R.fr2.rear.TP, fTP: R.fr2 && R.fr2.front.TP, rFH: R.fr2 && R.fr2.rear.FH, fFH: R.fr2 && R.fr2.front.FH, rAR: R.fr2 && R.fr2.rear.Area_req, fAR: R.fr2 && R.fr2.front.Area_req,
      rTHB: R.fr2 && R.fr2.rear.THB, fTHB: R.fr2 && R.fr2.front.THB, rMDA: R.fr2 && R.fr2.rear.MDA, fMDA: R.fr2 && R.fr2.front.MDA, TP: R.Total_Power, T: _num(G.T_amb),
      rowsOk: R.rows && R.fr2 ? R.rows.every(r => r.T_sink === (r.Sink === 'rear' ? R.fr2.rear.THB : R.fr2.front.THB)) : false }; });
  const SF0 = await sfState();
  ok('FR2：參數控制台只有「後殼安全係數」「前蓋安全係數」（FR1 那一個藏起來）', !SF0.vis[0] && SF0.vis[1] && SF0.vis[2] && !SF0.blocked && SF0.rQ > 0 && SF0.fQ > 0, SF0);
  await setv('fr2_rear_margin', 1.2);
  const SF1 = await sfState();
  ok('後殼 ×1.2：後殼的設計負載＝後殼熱量 × 1.2、所需散熱面積變大；前蓋完全不變', near(SF1.rTP, SF0.rQ * 1.2) && SF1.rAR > SF0.rAR && SF1.rFH >= SF0.rFH && near(SF1.fTP, SF0.fQ) && near(SF1.fFH, SF0.fFH) && near(SF1.fTHB, SF0.fTHB), { SF0, SF1 });
  ok('每一面的散熱器溫度＝環溫＋允許溫升 ÷ 這一面的安全係數；元件照自己那一面；Total_Power＝兩面設計負載相加',
     near(SF1.rTHB, SF1.T + SF1.rMDA / 1.2) && near(SF1.fTHB, SF1.T + SF1.fMDA / 1.0) && SF1.rowsOk && near(SF1.TP, SF1.rTP + SF1.fTP), SF1);
  await setv('fr2_front_margin', 1.3);
  const SF2 = await sfState();
  ok('前蓋 ×1.3：只動前蓋（鰭片變高；後殼的設計負載、鰭片高照舊）', near(SF2.fTP, SF0.fQ * 1.3) && SF2.fFH > SF0.fFH && near(SF2.rTP, SF1.rTP) && near(SF2.rFH, SF1.rFH), SF2);
  await page.evaluate(() => { switchTab(2); });
  const SF3 = await page.evaluate(() => ({ t: document.getElementById('tab2-result').textContent, pw: document.getElementById('tab2-charts').textContent,
    rr: rruDesignResult(G, components), card: (() => { switchTab(1); return [...document.querySelectorAll('#tab1-risk .risk-card .rc-foot')].map(x => x.textContent).join(' | '); })() }));
  ok('體積推導寫各自的係數：「依後殼安全係數 ×1.2」「依前蓋安全係數 ×1.3」；熱源分佈寫兩面的係數', /依後殼安全係數 ×1\.2/.test(SF3.t) && /依前蓋安全係數 ×1\.3/.test(SF3.t) &&
     /散熱器依 後殼 ×1\.2、前蓋 ×1\.3/.test(SF3.pw), { t: SF3.t.slice(0, 400), pw: SF3.pw.slice(0, 200) });
  ok('詳細分析的卡片：「÷ 後殼安全係數 1.2」／「÷ 前蓋安全係數 1.3」', /÷ (後殼安全係數 1\.2|前蓋安全係數 1\.3)/.test(SF3.card), SF3.card);
  ok('rru_result：rear.margin 1.2、front.margin 1.3，頂層不再有單一的 margin', SF3.rr.rear.margin === 1.2 && SF3.rr.front.margin === 1.3 && !('margin' in SF3.rr), SF3.rr);
  await page.evaluate(() => switchTab(0));
  await setv('fr2_rear_margin', '');
  const SF4 = await sfState();
  ok('清空後殼安全係數 → 擋計算（名稱寫「後殼安全係數」）', SF4.blocked && SF4.bad.includes('fr2_rear_margin｜後殼安全係數'), SF4.bad);
  await setv('fr2_rear_margin', 1.2);
  await setv('fr2_arch', 'single-stack'); await setv('fr2_front_margin', '');
  const SF5 = await sfState();
  ok('單面散熱：前蓋安全係數藏起來、清空也不擋（前蓋不散熱）', !SF5.vis[2] && SF5.vis[1] && !SF5.blocked && near(SF5.TP, SF5.rTP) && SF5.fTP === 0, SF5);
  await setv('fr2_arch', 'dual-stack'); await setv('fr2_front_margin', 1);
  // 存檔＋舊專案（只有一個 Margin）→ 兩面都用原本那一個、結果不變
  const SF6 = await page.evaluate(async () => { await cloudSaveProject(); const gp = window.__db.projects.F2.global_params;
    const out = { saved: [gp.fr2_rear_margin, gp.fr2_front_margin] };
    const old = JSON.parse(JSON.stringify(window.__db.projects.F2)); delete old.global_params.fr2_rear_margin; delete old.global_params.fr2_front_margin; old.global_params.Margin = 1.15;
    old.project_name = '舊 FR2（一個安全係數）'; window.__db.projects.OLDSF = old;
    await cloudLoadOne('OLDSF');
    out.m = [G.fr2_rear_margin, G.fr2_front_margin]; out.notes = (_globalsNotes && _globalsNotes.keys) || []; out.dirty = projectIsDirty();
    out.tp = [calcResults.fr2.rear.TP, calcResults.fr2.rear.Q * 1.15, calcResults.fr2.front.TP, calcResults.fr2.front.Q * 1.15];
    return out; });
  ok('存檔寫兩面各自的安全係數', SF6.saved.join() === '1.2,1', SF6.saved);
  ok('舊 FR2 專案（只有一個 Margin 1.15）→ 兩面都用 1.15、結果不變；不列入出廠預設提示、不算未存修改',
     SF6.m.join() === '1.15,1.15' && near(SF6.tp[0], SF6.tp[1]) && near(SF6.tp[2], SF6.tp[3]) && !SF6.notes.some(k => /margin/i.test(k)) && !SF6.dirty, SF6);
  await page.evaluate(async () => { await cloudLoadOne('F1'); });
  const SF7 = await sfState();
  ok('FR1 專案：照舊只有一個「設計安全係數」', SF7.vis[0] && !SF7.vis[1] && !SF7.vis[2], SF7.vis);

  console.log('\n[Q] 天線陣列跟著 BF IC（使用者的設計圖 2026-12：一顆 BF IC 帶一塊子陣列）＋掃描範圍從掃描軸心算');
  // 舊 FR2 專案：手填陣列 150 × 80、沒存過單元間距；加上 24 顆 BF IC（上下兩組、每顆 8 × 4）
  await page.evaluate(async () => {
    const p = JSON.parse(JSON.stringify(window.__db.projects.F2));
    Object.assign(p.global_params, { fr2_rf_L: 260, fr2_rf_W: 90, fr2_dg_W: 90, fr2_ant_L: 150, fr2_ant_W: 80 });   // RF 板寬 90 → 自動只放得下 6 列 × 4 行（設計圖）
    ['fr2_ant_pitch', 'fr2_ant_dummy', 'fr2_ant_edge', 'fr2_ant_manual'].forEach(k => delete p.global_params[k]);
    p.rf_data = p.rf_data.concat([{ Component: 'BFIC', Type: 'BFIC', Qty: 24, 'Power(W)': 2.5, 'Height(mm)': 100, 'Limit(C)': 110, R_jc: 3, Board_Type: 'IC top', TIM_Type: 'Pad', Pad_L: 7, Pad_W: 11 }]);
    p.layout3d_fr2 = { bf: { axis: 'tb', sub: [8, 4] } }; p.project_name = '毫米波 BF IC 案'; window.__db.projects.ANT = p;
    await cloudLoadOne('ANT'); switchTab(0);
  });
  const mil = 0.0254, dd = 146 * mil;
  await setv('fr2_ant_pitch', +dd.toFixed(4)); await setv('fr2_ant_edge', +((379 - 292) * mil).toFixed(4));
  const antSt = () => page.evaluate(() => { const vis = window.__visT, R = calcResults, l = R.fr2 && R.fr2.lay;
    return { L: G.fr2_ant_L, W: G.fr2_ant_W, man: G.fr2_ant_manual, a: fr2AntNow && { r: fr2AntNow.r, c: fr2AntNow.c, sx: fr2AntNow.sx, sz: fr2AntNow.sz, rows: fr2AntNow.rows, cols: fr2AntNow.cols },
      vis: { card: vis('fr2-ant-auto'), L: vis('fr2_ant_L'), pitch: vis('fr2_ant_pitch'), dummy: vis('fr2_ant_dummy'), relock: vis('fr2-ant-relock') },
      card: document.getElementById('fr2-ant-auto').innerText, relock: document.getElementById('fr2-ant-relock').innerText,
      arr: l && l.arr, win: l && l.win, wins: l && l.wins.length, A: l && l.A_win, sx: l && l.scanX, sz: l && l.scanZ, h0: l && l.h0, tanAz: l && l.tanAz,
      fFH: R.fr2 && R.fr2.front.FH, blocked: R.blocked, bad: R.badGlobals, dirty: projectIsDirty(), pl: bfPlanNow && bfPlanNow.plan && { r: bfPlanNow.plan.r, c: bfPlanNow.plan.c, er: bfPlanNow.plan.elemRows, px: bfPlanNow.plan.px } }; });
  const Q1 = await antSt();
  ok('有 BF IC、沒按 ✂ → 天線陣列跟著 BF IC 推算：6 列 × 4 行、每顆 8 × 4 → 禁置區 78.59 × 204.67 mm（設計圖 3094 × 8058 mil）',
     !Q1.blocked && Q1.a && Q1.a.r === 6 && Q1.a.c === 4 && near(Q1.L, 204.67, 0.01) && near(Q1.W, 78.59, 0.01) && Q1.a.rows === 54 && Q1.a.cols === 20, Q1);
  ok('參數控制台：禁置區卡片（鎖定＋✂）、單元間距／dummy 出現，手填的陣列長寬藏起來', Q1.vis.card && !Q1.vis.L && Q1.vis.pitch && Q1.vis.dummy && !Q1.vis.relock && /204\.7 × 78\.6/.test(Q1.card) && /✂/.test(Q1.card), Q1);
  ok('卡片寫出存檔時手填的值（150 × 80）、要按儲存專案寫回', /存檔時 150\.0 × 80\.0/.test(Q1.card), Q1.card);
  ok('掃描軸心：垂直＝上下兩組各自的中心（相距 26 × 146 mil）、水平＝寬度中心一條', Q1.sx.length === 2 && near(Math.abs(Q1.sx[0] - Q1.sx[1]), 26 * dd, 1e-3) && Q1.sz.length === 1 && near(Q1.sz[0], (Q1.arr.z0 + Q1.arr.z1) / 2, 1e-6), Q1);
  ok('BF IC 排法（3D 用）跟推算同一組：單元格 54 列、間距＝單元間距', Q1.pl && Q1.pl.r === 6 && Q1.pl.c === 4 && Q1.pl.er === 54 && near(Q1.pl.px, dd, 1e-3), Q1.pl);
  const hw = Q1.h0 * Q1.tanAz;
  ok('塑膠窗＝禁置區＋水平掃描範圍（從寬度中心線 ± 前蓋外表面高 × tan65）', near(Q1.win.x1 - Q1.win.x0, Q1.arr.x1 - Q1.arr.x0, 1e-6) && near(Q1.win.z1 - Q1.win.z0, Math.max(Q1.arr.z1 - Q1.arr.z0, 2 * hw), 1e-6), { win: Q1.win, arr: Q1.arr, hw });
  // 改 BF IC 排法（3D 頁的「排法」）→ 陣列跟著變
  await page.evaluate(() => r3fOnEdit({ bf: { axis: 'tb', sub: [8, 4], grid: [4, 6, 0] } }));
  const Q2 = await antSt();
  ok('排法改成 4 列 × 6 行 → 禁置區 (24＋4) × (34＋4) 個單元＋板邊（≈ 108.2 × 145.3 mm）、塑膠窗與前蓋鰭片跟著變',
     Q2.a.r === 4 && Q2.a.c === 6 && near(Q2.W, 28 * dd + 2 * (379 - 292) * mil, 0.02) && near(Q2.L, 38 * dd + 2 * (379 - 292) * mil, 0.02) && Q2.A !== Q1.A && Q2.fFH !== Q1.fFH, { Q1: [Q1.L, Q1.W, Q1.A, Q1.fFH], Q2 });
  await page.evaluate(() => r3fOnEdit({ bf: { axis: 'tb', sub: [8, 4], grid: [6, 4, 0], gapK: 4 } }));
  const Q3 = await antSt();
  ok('兩組中間多空 4 排 → 陣列長 2 × d、兩組中心多 2 × d；存在 layout3d_fr2.bf.gapK', near(Q3.L - Q1.L, 2 * dd, 0.02) && near(Math.abs(Q3.sx[0] - Q3.sx[1]) - Math.abs(Q1.sx[0] - Q1.sx[1]), 2 * dd, 1e-3) &&
     (await page.evaluate(() => layout3dFr2.bf.gapK)) === 4, { Q1: Q1.L, Q3: Q3.L });
  await page.evaluate(() => r3fOnEdit({ bf: { axis: 'tb', sub: [8, 4], grid: [6, 4, 0] } }));
  // 存檔 → 寫推算出來的長寬、單元間距、沒按 ✂；重開一樣、不是未存修改、卡片不再寫「存檔時」
  const Q4 = await page.evaluate(async () => { await cloudSaveProject(); const gp = window.__db.projects.ANT.global_params; const out = { gp: [gp.fr2_ant_L, gp.fr2_ant_W, gp.fr2_ant_pitch, gp.fr2_ant_dummy, gp.fr2_ant_edge, gp.fr2_ant_manual] };
    await cloudLoadOne('ANT'); out.L = [G.fr2_ant_L, G.fr2_ant_W]; out.dirty = projectIsDirty(); out.card = document.getElementById('fr2-ant-auto').innerText; return out; });
  ok('存檔：陣列長寬（推算值）、單元間距、dummy、板邊、fr2_ant_manual:false 寫進 global_params；重開一樣、不是未存修改、不再寫「存檔時」',
     near(Q4.gp[0], 204.67, 0.01) && near(Q4.gp[2], +dd.toFixed(4)) && Q4.gp[3] === 2 && Q4.gp[5] === false && near(Q4.L[0], Q4.gp[0]) && !Q4.dirty && !/存檔時/.test(Q4.card), Q4);
  // ✂ → 手填（不跟著）；↺ → 跟著
  await page.evaluate(() => fr2AntCut());
  const Q5 = await antSt();
  ok('按 ✂ → 手填：陣列長寬欄位出現（值＝目前的推算值）、卡片收起來、有「↺ 跟著 BF IC」；fr2_ant_manual:true', Q5.man === true && Q5.vis.L && !Q5.vis.card && Q5.vis.relock && /跟著 BF IC/.test(Q5.relock) && near(Q5.L, Q1.L, 0.01) && Q5.dirty, Q5);
  await setv('fr2_ant_W', 70);
  const Q6 = await antSt();
  ok('手填之後改寬度 → 照手填算（不再跟著 BF IC）', Q6.W === 70 && Q6.arr && near(Q6.arr.z1 - Q6.arr.z0, 70) && !Q6.a, Q6);
  await page.evaluate(() => fr2AntRelock());
  const Q7 = await antSt();
  ok('按 ↺ → 改回跟著 BF IC', Q7.man === false && near(Q7.W, 78.59, 0.01) && Q7.vis.card && !Q7.vis.L, Q7);
  // 舊專案按 ✂ → 改回存檔時手填的那一組
  const Q8 = await page.evaluate(async () => { await cloudLoadOne('ANT'); window.__db.projects.ANT2 = JSON.parse(JSON.stringify(window.__db.projects.ANT));
    Object.assign(window.__db.projects.ANT2.global_params, { fr2_ant_L: 150, fr2_ant_W: 70 }); delete window.__db.projects.ANT2.global_params.fr2_ant_manual;
    await cloudLoadOne('ANT2'); const before = [G.fr2_ant_L, G.fr2_ant_W]; fr2AntCut(); return { before, after: [G.fr2_ant_L, G.fr2_ant_W], man: G.fr2_ant_manual }; });
  ok('舊專案（手填過 150 × 70）打開＝推算值；按 ✂ → 改回存檔時手填的 150 × 70', near(Q8.before[0], 204.67, 0.01) && Q8.after.join() === '150,70' && Q8.man === true, Q8);
  // 沒有 BF IC → 手填（跟原本一樣）、單元間距藏起來、不擋
  const Q9 = await page.evaluate(async () => { await cloudLoadOne('F2'); const vis = window.__visT;
    return { L: vis('fr2_ant_L'), pitch: vis('fr2_ant_pitch'), card: vis('fr2-ant-auto'), blocked: calcResults.blocked, sx: calcResults.fr2.lay.scanX.length,
      banner: document.getElementById('globals-default-banner').innerText }; });
  ok('沒有 BF IC 的 FR2 專案：陣列手填、單元間距／卡片藏起來、掃描軸心＝陣列中心一條；出廠預設提示不列單元間距', Q9.L && !Q9.pitch && !Q9.card && !Q9.blocked && Q9.sx === 1 && !/單元間距/.test(Q9.banner), Q9);
  // 有 BF IC 時單元間距清空 → 擋計算
  await page.evaluate(async () => { await cloudLoadOne('ANT'); });
  await setv('fr2_ant_pitch', '');
  const Q10 = await antSt();
  ok('單元間距清空 → 擋計算（名稱寫「單元間距」）', Q10.blocked && (Q10.bad || []).some(b => b.key === 'fr2_ant_pitch'), Q10.bad);
  await setv('fr2_ant_pitch', +dd.toFixed(4));

  console.log('\n[R] BF IC 的座標以 3D 調的為準（使用者 2026-12：「以 3D 那邊的 IC 為座標來做天線陣列」）＋超出 RF 板寫對方向');
  // 使用者的專案形狀：32 顆、每顆 4 × 4、上下各半、列距 30、行距 18、RF 板 400 × 200、偏移・寬 19.9
  await page.evaluate(async () => {
    const p = JSON.parse(JSON.stringify(window.__db.projects.ANT));
    Object.assign(p.global_params, { fr2_rf_L: 400, fr2_rf_W: 200, fr2_dg_W: 200, fr2_pw_W: 200, fr2_ant_manual: false, fr2_ant_pitch: 3.708, fr2_ant_dummy: 2, fr2_ant_edge: 2.21, fr2_ant_dx: 0, fr2_ant_dz: 19.9 });
    p.rf_data = p.rf_data.map(c => c.Type === 'BFIC' ? Object.assign({}, c, { Qty: 32 }) : c);
    p.layout3d_fr2 = { bf: { axis: 'tb', sub: [4, 4], rowPitch: 30, colPitch: 18 } }; window.__db.projects.ANT3 = p;
    await cloudLoadOne('ANT3'); switchTab(0);
  });
  const BRs = () => page.evaluate(() => { const pl = bfPlanNow && bfPlanNow.plan; return { L: G.fr2_ant_L, W: G.fr2_ant_W, dx: G.fr2_ant_dx, dz: G.fr2_ant_dz, eB: pl && pl.edgeB, eL: pl && pl.edgeL,
    grid: pl && [pl.r, pl.c], at: fr2BfAt(), bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), bad: (calcResults.badGlobals || []).map(b => b.key + '｜' + b.why), card: document.getElementById('fr2-ant-auto').innerText,
    inDx: document.getElementById('fr2_ant_dx').value, inDz: document.getElementById('fr2_ant_dz').value, dirty: projectIsDirty() }; });
  const BR0 = await BRs();
  ok('沒在 3D 填過位置：照原本（陣列 131.5 × 160.1、置中＋偏移・寬 19.9）、卡片寫中心距與 BF IC 位置、不是未存修改',
     near(BR0.L, 131.5, 0.01) && near(BR0.W, 160.08, 0.01) && BR0.dz === 19.9 && BR0.at.b === null && /中心距 30\.0 × 18\.0/.test(BR0.card) && /BF IC 位置：下緣 [\d.]+、左緣 56\.9 mm/.test(BR0.card) && !BR0.dirty, BR0);
  await page.evaluate(() => r3fOnEdit({ bfPos: { edgeB: 120, edgeL: 40 } }));
  const BR1 = await BRs();
  ok('3D 填「離 RF 板下緣 120／左緣 40」→ 記成 BF IC 的座標（layout3d_fr2.bf.edgeB／edgeL）、BF IC 就在那裡、陣列偏移跟著推算、輸入框跟著換',
     BR1.at.b === 120 && BR1.at.l === 40 && near(BR1.eB, 120, 0.01) && near(BR1.eL, 40, 0.01) && near(BR1.dz, 3, 0.01) && BR1.inDz === String(BR1.dz) && /下緣 120\.0（固定）、左緣 40\.0（固定）/.test(BR1.card) && BR1.dirty, BR1);
  await page.evaluate(() => r3fOnEdit({ bf: Object.assign({}, layout3dFr2.bf, { rowPitch: 32, colPitch: 20 }) }));
  const BR2 = await BRs();
  ok('改列距／行距 → BF IC 最下面那一列、最左邊那一行不動（不會被拉回置中），陣列照 BF IC 的範圍長大', near(BR2.eB, 120, 0.01) && near(BR2.eL, 40, 0.01) && BR2.L > BR1.L && BR2.W > BR1.W && BR2.at.b === 120, BR2);
  ok('調了中心距 → 排法固定成目前的 4 列 × 8 行（存進 bf.grid），不會被自動排法換掉', /"grid":\[4,8,/.test(BR2.bf) && BR2.grid.join() === '4,8', BR2.bf);
  await page.evaluate(() => r3fOnEdit({ bf: Object.assign({}, layout3dFr2.bf, { colPitch: 24 }) }));
  const BR3 = await BRs();
  const b3 = BR3.bad.find(x => x.startsWith('fr2_ant_dz｜'));
  ok('行距 24 → 排法照舊 4 × 8；陣列比 RF 板寬 → 錯誤指到「偏移・寬」、寫「陣列寬…比 RF 板寬…還大」與怎麼改（不再寫陣列長）', b3 && /陣列寬 [\d.]+ 比 RF 板寬 200 還大/.test(b3) && /縮小行距/.test(b3) && !BR3.bad.some(x => x.startsWith('fr2_ant_L｜') || x.startsWith('fr2_ant_dx｜')) && /"grid":\[4,8,/.test(BR3.bf), BR3.bad);
  await page.evaluate(() => r3fOnEdit({ bf: Object.assign({}, layout3dFr2.bf, { colPitch: 18 }) }));
  await page.evaluate(() => { const info = bfPosInfo(bfPlanNow); r3fOnEdit({ bfPos: { edgeL: info.rangeL[1] } }); });   // BF IC 擺到最右（陣列剛好貼 RF 板右緣）
  await page.evaluate(() => r3fOnEdit({ bf: Object.assign({}, layout3dFr2.bf, { colPitch: 19 }) }));   // 再加大行距：最左邊那一行不動 → 陣列往右長出去
  const BR4 = await BRs();
  const b4 = BR4.bad.find(x => x.startsWith('fr2_ant_dz｜'));
  ok('BF IC 擺在最右、再加大行距 → 「沿寬度超出 RF 板右緣 … mm」、指到偏移・寬、寫往左移多少', b4 && /沿寬度超出 RF 板右緣/.test(b4) && /往左移 [\d.]+ mm 以上/.test(b4), BR4.bad);
  await page.evaluate(() => { const el = document.getElementById('fr2_ant_dz'); el.value = '10'; el.dispatchEvent(new Event('change')); });
  const BR5 = await BRs();
  ok('參數控制台改偏移・寬 → 寬度方向不再固定（偏移變成來源），長度方向照舊固定', BR5.at.l === null && BR5.at.b === 120 && BR5.dz === 10 && !BR5.bad.length, BR5);
  // 存檔 → 重新載入：BF IC 座標還在
  const BR6 = await page.evaluate(async () => { window.__writes = []; await cloudSaveProject(); const w = window.__writes.find(x => x.c === 'projects' && x.id === 'ANT3');
    await cloudLoadOne('F2'); await cloudLoadOne('ANT3'); const pl = bfPlanNow.plan; return { saved: w && JSON.stringify(w.f.layout3d_fr2.bf), eB: pl.edgeB, at: fr2BfAt(), dirty: projectIsDirty() }; });
  ok('存檔寫 layout3d_fr2.bf.edgeB；重新載入 BF IC 照樣在下緣 120、不是未存修改', /"edgeB":120/.test(BR6.saved) && !/"edgeL"/.test(BR6.saved) && near(BR6.eB, 120, 0.01) && BR6.at.b === 120 && !BR6.dirty, BR6);
  await page.evaluate(() => r3fOnEdit({ bf: {}, bfPos: { edgeB: null, edgeL: null } }));
  const BR7 = await BRs();
  ok('3D「回到預設」→ 不固定、陣列回到 RF 板中間（偏移 0）', BR7.at.b === null && BR7.at.l === null && BR7.dx === 0 && BR7.dz === 0 && !/edge/.test(BR7.bf || ''), BR7);
  // 陣列手填時：錯誤照方向指到陣列長／寬（看得到的那一格）
  await page.evaluate(() => { G.fr2_ant_manual = true; document.getElementById('fr2_ant_W').value = 260; recalc(); });
  const BR8 = await BRs();
  ok('陣列手填、寬 260 > RF 板寬 → 錯誤 key＝陣列寬（fr2_ant_W）', BR8.bad.some(x => x.startsWith('fr2_ant_W｜') && /寬 260 比 RF 板寬 200/.test(x)) && !BR8.bad.some(x => x.startsWith('fr2_ant_L｜')), BR8.bad);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  console.log('\n[S] 陣列手填 → ↺ 改回跟著 BF IC：BF IC 留在原地（使用者 2026-12：「我不知道該怎麼填才能讓天線跟著 BF IC 跑」）');
  // 使用者的專案形狀（截圖）：RF 板 353 × 161、32 顆、每顆 4 × 4、上下各半、轉 90°、列距 30、行距 18、牆 10；陣列手填 131.5 × 120、偏移・寬 20.5
  const SLoad = id => page.evaluate(async (id) => {
    const p = JSON.parse(JSON.stringify(window.__db.projects.ANT));
    Object.assign(p.global_params, { fr2_rf_L: 353, fr2_rf_W: 161, fr2_dg_W: 161, fr2_pw_W: 161, fr2_ant_manual: true, fr2_ant_L: 131.5, fr2_ant_W: 120,
      fr2_ant_pitch: 3.708, fr2_ant_dummy: 2, fr2_ant_edge: 2.21, fr2_ant_dx: 0, fr2_ant_dz: 20.5 });
    p.rf_data = p.rf_data.map(c => c.Type === 'BFIC' ? Object.assign({}, c, { Qty: 32 }) : c);
    p.layout3d_fr2 = { bf: { axis: 'tb', sub: [4, 4], wall: 10, rot90: true, rowPitch: 30, colPitch: 18 } }; window.__db.projects[id] = p;
    await cloudLoadOne(id); switchTab(0);
  }, id);
  await SLoad('ANT4');
  const SS = () => page.evaluate(() => { const pl = bfPlanNow && bfPlanNow.plan, A = calcResults.fr2 && calcResults.fr2.lay && calcResults.fr2.lay.arr;
    return { manual: G.fr2_ant_manual === true, follow: fr2AntFollow(G), L: G.fr2_ant_L, W: G.fr2_ant_W, dx: G.fr2_ant_dx, dz: G.fr2_ant_dz, grid: pl && [pl.r, pl.c], eB: pl && pl.edgeB, eL: pl && pl.edgeL,
      out: !!(pl && A && pl.chips.some(ch => ch.x < A.x0 - 1e-6 || ch.x > A.x1 + 1e-6 || ch.z < A.z0 - 1e-6 || ch.z > A.z1 + 1e-6)),
      bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), bad: (calcResults.badGlobals || []).map(b => b.key), card: document.getElementById('fr2-ant-auto').innerText,
      rl: document.getElementById('fr2-ant-relock').innerText, dirty: projectIsDirty() }; });
  const S0 = await SS();
  ok('手填 131.5 × 120：BF IC 8 列 × 4 行、置中在陣列（下緣 66.5、左緣 74）、有 BF IC 落在陣列外面；參數控制台有「↺ 跟著 BF IC」',
     S0.manual && !S0.follow && S0.grid.join() === '8,4' && near(S0.eB, 66.5, 0.01) && near(S0.eL, 74, 0.01) && S0.out && /↺ 跟著 BF IC/.test(S0.rl), S0);
  await page.evaluate(() => document.querySelector('#fr2-ant-relock button').click());
  const S1 = await SS();
  ok('按「↺ 跟著 BF IC」→ BF IC 不動：排法照舊 8 列 × 4 行、最下面那一列 66.5、最左邊那一行 74（固定成 BF IC 的座標＋排法）',
     !S1.manual && S1.follow && S1.grid.join() === '8,4' && near(S1.eB, 66.5, 0.01) && near(S1.eL, 74, 0.01) && /"grid":\[8,4,0\]/.test(S1.bf) && /"edgeB":66\.5/.test(S1.bf) && /"edgeL":74/.test(S1.bf), S1);
  ok('陣列照 BF IC 推算 251.5 × 88.1（BF IC 都在陣列裡）、放得下 RF 板（沒有錯誤）、卡片寫 8 列 × 4 行與（固定）、是未存修改',
     near(S1.L, 251.5, 0.05) && near(S1.W, 88.1, 0.05) && !S1.out && !S1.bad.length && /8 列 × 4 行/.test(S1.card) && /下緣 66\.5（固定）、左緣 74\.0（固定）/.test(S1.card) && S1.dirty, S1);
  // 對照：沒有固定的話，自動排法會換成 4 列 × 8 行、陣列 131.5 × 160.1，配上偏移・寬 20.5 → 超出 RF 板（使用者原本遇到的警告）
  const S2 = await page.evaluate(() => { const a = Fr2Calc.antFromBf(32, Object.assign(fr2AntOpts(G), { grid: undefined })); return { grid: [a.r, a.c], W: a.W }; });
  ok('（對照）不固定排法時自動會挑 4 列 × 8 行、陣列寬 160.1（偏移 20.5 → 超出 161 的 RF 板）', S2.grid.join() === '4,8' && near(S2.W, 160.08, 0.01), S2);
  // 3D 的「↺ 改成跟著 BF IC」走同一件事；已經固定過的排法／座標不改
  await SLoad('ANT5');
  await page.evaluate(() => { layout3dFr2.bf = Object.assign({}, layout3dFr2.bf, { grid: [8, 4, 0], edgeB: 100 }); recalc(); });
  await page.evaluate(() => r3fOnEdit({ antFollow: true }));
  const S3 = await SS();
  ok('3D 的 { antFollow:true } → 改回跟著 BF IC；已經存著的下緣 100 照用（只補左緣 74）、BF IC 就在那裡', S3.follow && S3.grid.join() === '8,4' && /"edgeB":100/.test(S3.bf) && /"edgeL":74/.test(S3.bf) && near(S3.eB, 100, 0.01) && !S3.bad.length, S3);
  const S4 = await page.evaluate(async () => { window.__writes = []; await cloudSaveProject(); const w = window.__writes.find(x => x.c === 'projects' && x.id === 'ANT5');
    return { man: w && w.f.global_params.fr2_ant_manual, bf: w && JSON.stringify(w.f.layout3d_fr2.bf) }; });
  ok('存檔：fr2_ant_manual 寫 false、layout3d_fr2.bf 帶著排法與 BF IC 座標', S4.man === false && /"grid":\[8,4,0\]/.test(S4.bf) && /"edgeB":100/.test(S4.bf) && /"edgeL":74/.test(S4.bf), S4);
  // 排法 4 × 8（陣列寬 160.1）配上 BF IC 在右邊 → 超出 RF 板右緣：擋計算（3D 打不開）→ 改法寫成參數控制台做得到的：偏移・寬改成多少
  await page.evaluate(() => { layout3dFr2.bf = Object.assign({}, layout3dFr2.bf, { grid: [4, 8, 0] }); recalc(); });
  const S5 = await page.evaluate(() => ({ why: ((calcResults.badGlobals || []).find(b => b.key === 'fr2_ant_dz') || {}).why || '', dz: G.fr2_ant_dz }));
  const t5 = (S5.why.match(/改成 (-?[\d.]+) 以下/) || [])[1];
  ok('超出右緣 → 「把這一格（偏移・寬）改成 X 以下」、X 填進去就放得下', /沿寬度超出 RF 板右緣/.test(S5.why) && t5 != null && /往左移 [\d.]+ mm 以上/.test(S5.why), S5);
  await page.evaluate(t => { const el = document.getElementById('fr2_ant_dz'); el.value = t; el.dispatchEvent(new Event('change')); }, t5);
  const S6 = await SS();
  ok('照提示把偏移・寬改成 ' + t5 + ' → 沒有錯誤、寬度方向不再固定（偏移變成來源）', !S6.bad.length && !/"edgeL"/.test(S6.bf) && /"edgeB":100/.test(S6.bf), S6);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  console.log('\n[T] 疊板誰在上、塑膠天線罩延伸、側欄分頁（使用者要求 2026-12）');
  // 出廠預設的擺法（Digital 在 RF 左邊重疊 25、PWR 在 RF 板下方）
  await page.evaluate(async () => { const p = JSON.parse(JSON.stringify(window.__db.projects.F2)); Object.keys(p.global_params).filter(k => /^fr2_/.test(k)).forEach(k => delete p.global_params[k]);
    p.layout3d_fr2 = null; p.project_name = '毫米波 Digital 在上'; window.__db.projects.TDG = p; await cloudLoadOne('TDG'); switchTab(0); SB_TAB.pos = 'dg'; SB_TAB.ant = 'ant'; sbTabsApply(); });
  // Digital 在上：Digital／PWR 在 RF 天線面前面（前腔裡）→ 不可以蓋到天線禁置區
  await setv('fr2_arch', 'dual-stack-dg');
  await setv('fr2rel-dg-amt', 120);
  const TT0 = await page.evaluate(() => ({ blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.why) }));
  ok('Digital 在上、Digital 跟 RF 重疊 120（蓋到天線陣列）→ 擋計算「Digital 板蓋到天線禁置區」', TT0.blocked && TT0.bad.some(w => /Digital 在上：Digital 板蓋到天線禁置區/.test(w)), TT0);
  await setv('fr2rel-dg-amt', 25);
  const TT1 = await page.evaluate(() => { const R = calcResults, l = R.fr2 && R.fr2.lay; return { blocked: R.blocked, bad: (R.badGlobals || []).map(b => b.key + '｜' + b.why), top: l && l.top, ys: l && l.ys, conn: l && l.conn && [l.conn.y0, l.conn.y1], b2b: _num(G.fr2_b2b),
    note: document.getElementById('fr2-arch-note').textContent, banner: document.getElementById('band-banner').textContent, rr: rruDesignResult(G, components), res: window.__res() }; });
  ok('重疊改回 25 → 算得出來；架構說明「上 → 下：前蓋 → Digital＋PWR → RF → 後殼」、說明橫幅寫 Digital 板疊在 RF 板上面', !TT1.blocked && TT1.note === '上 → 下：前蓋 → Digital＋PWR → RF → 後殼' && /Digital 板疊在 RF 板上面/.test(TT1.banner), TT1);
  ok('Digital 在上：Digital 板背面在 RF 天線面往上連接器高度（前腔裡）、連接器從天線面到 Digital 背面', TT1.top === 'dg' && TT1.ys && TT1.ys.dg[0] === TT1.b2b && TT1.conn && TT1.conn[0] === 0 && TT1.conn[1] === TT1.b2b, TT1);
  ok('Digital 在上：rru_result.stack_top＝dg、視覺化報告副標寫「疊板（Digital 在上）」', TT1.rr.stack_top === 'dg' && /疊板（Digital 在上）/.test(TT1.res), { st: TT1.rr.stack_top });
  await setv('fr2_arch', 'dual-stack');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(0); });
  // 塑膠天線罩延伸（X 左右、Y 上下）
  const radSt = () => page.evaluate(() => { const R = calcResults, l = R.fr2.lay; return { A_win: l.A_win, A_rad: l.A_rad, radome: l.radome, win: l.win, ext: l.radExt, base: R.fr2.front.base_mm2, L: R.L_hsk, W: R.W_hsk, fFH: R.fr2.front.FH,
    wRad: R.fr2.weights.radome, skA: l.radSkirtA, skH: l.radSkirtH, read: document.getElementById('fr2-rad-read').textContent, warn: R.fr2.warn, rr: rruDesignResult(G, components), dens: _num(G.fr2_rad_density), t: _num(G.fr2_rad_t) }; });
  const RT0 = await radSt();
  await page.evaluate(() => { SB_TAB.ant = 'rad'; sbTabsApply(); });
  const tabVis = await page.evaluate(() => ({ ext: window.__visT('fr2_rad_ext_y') && window.__visT('fr2_rad_ext_x'), pitchHidden: document.getElementById('fr2_scan_az').closest('.sb-tabpane').hidden,
    labs: ['fr2_rad_ext_y', 'fr2_rad_ext_x'].map(id => document.getElementById(id).previousElementSibling.textContent) }));
  ok('「天線罩」分頁：上下延伸 Y、左右延伸 X 兩格；天線那一頁藏起來', tabVis.ext && tabVis.pitchHidden && tabVis.labs.join() === '上下延伸 Y (mm),左右延伸 X (mm)', tabVis);
  ok('沒有延伸：罩＝塑膠窗、讀值寫「（＝塑膠窗）」', RT0.radome === null && RT0.A_rad === RT0.A_win && /＝塑膠窗/.test(RT0.read), RT0.read);
  await setv('fr2_rad_ext_y', 12); await setv('fr2_rad_ext_x', 10);
  const RT1 = await radSt();
  ok('延伸 Y 12、X 10：罩＝塑膠窗外框上下各 +12、左右各 +10；前蓋散熱底面＝L×W − 罩；前蓋鰭片變高', RT1.radome && near(RT1.radome.x1 - RT1.radome.x0, Math.min(RT1.L, RT1.win.x1 - RT1.win.x0 + 24), 1e-6) &&
     near(RT1.radome.z1 - RT1.radome.z0, Math.min(RT1.W, RT1.win.z1 - RT1.win.z0 + 20), 1e-6) && near(RT1.base, RT1.L * RT1.W - RT1.A_rad) && RT1.A_rad > RT0.A_rad && RT1.fFH > RT0.fFH, RT1);
  ok('讀值寫罩的大小（X × Y）＝塑膠窗＋延伸、離天線比前蓋外表面低 → 提醒會碰到前蓋', /\(X\) × .* \(Y\) mm＝塑膠窗 .*＋延伸/.test(RT1.read) && /會碰到前蓋/.test(RT1.read) && RT1.warn.some(w => /天線罩離天線/.test(w)), RT1.read);
  await setv('fr2_rad_gap', 24);
  const RT2 = await radSt();
  ok('離天線 24：四面裙邊落到前蓋外表面（裙邊高 ＝ 24 ＋ 罩厚 − 前蓋外表面）、天線罩重量算進裙邊；不再提醒', RT2.skH > 0 && RT2.skA > 0 && near(RT2.wRad, (RT2.A_rad + RT2.skA) * RT2.t * RT2.dens / 1e6, 1e-6) && !RT2.warn.some(w => /天線罩離天線/.test(w)), RT2);
  ok('rru_result.radome_mm：罩的長寬、面積、延伸', RT2.rr.radome_mm && RT2.rr.radome_mm.ext_x === 10 && RT2.rr.radome_mm.ext_y === 12 && near(RT2.rr.radome_mm.area, RT2.A_rad, 1e-3), RT2.rr.radome_mm);
  const RT3 = await page.evaluate(async () => { window.__writes = []; await cloudSaveProject(); const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F2' && x.f.rf_data).pop();
    await cloudLoadOne('F1'); await cloudLoadOne('F2'); return { gp: w && [w.f.global_params.fr2_rad_ext_x, w.f.global_params.fr2_rad_ext_y], now: [G.fr2_rad_ext_x, G.fr2_rad_ext_y], A: calcResults.fr2.lay.A_rad, dirty: projectIsDirty() }; });
  ok('存檔寫 fr2_rad_ext_x／y；重開照樣、不是未存修改', RT3.gp.join() === '10,12' && RT3.now.join() === '10,12' && near(RT3.A, RT2.A_rad) && !RT3.dirty, RT3);
  await setv('fr2_rad_ext_y', 0); await setv('fr2_rad_ext_x', 0); await setv('fr2_rad_gap', 6);
  // 天線欄位的示意圖（陣列跟著 BF IC 時才有）、分頁標題 tooltip、窄側欄也不截斷
  await page.evaluate(async () => { await cloudLoadOne('ANT'); SB_TAB.ant = 'ant'; sbTabsApply(); });
  const TT2 = await page.evaluate(() => { const fig = document.getElementById('fr2-ant-fig');
    return { svg: !!(fig && fig.querySelector('svg')) && fig.getClientRects().length > 0, txt: fig && fig.querySelector('svg') ? fig.querySelector('svg').textContent : 'x', lg: fig ? fig.textContent : '',
      tips: [...document.querySelectorAll('#fr2-section .sb-tabs [role=tab]')].map(b => b.title), cut: [...document.querySelectorAll('#fr2-section .sb-tabs [role=tab]')].filter(b => b.scrollWidth > b.clientWidth + 1).map(b => b.textContent) }; });
  ok('天線分頁：單元間距／dummy／板邊有一張示意圖（SVG 不放文字，圖例是 HTML）', TT2.svg && !TT2.txt.trim() && /單元間距/.test(TT2.lg) && /dummy/.test(TT2.lg) && /板邊/.test(TT2.lg), TT2);
  ok('分頁標題都有 tooltip（完整名稱）、預設寬度下不截斷', TT2.tips.every(t => t && t.length > 1) && !TT2.cut.length, TT2);
  // 天線陣列跟著 BF IC 時：偏移＝3D 的 BF IC 位置推算出來的 → 藏起來；陣列超出 RF 板（擋計算、3D 打不開）時才出現
  const TT3 = await page.evaluate(() => { const vis = () => window.__visT('fr2_ant_dx') && window.__visT('fr2_ant_dz');
    const r = { follow: document.body.classList.contains('fr2-ant-follow'), hid: !vis(), card: document.getElementById('fr2-ant-auto').innerText };
    const el = document.getElementById('fr2_ant_dz'), keep = el.value; el.value = 400; recalc();
    r.bad = (calcResults.badGlobals || []).map(b => b.key); r.show = vis(); el.value = keep; recalc(); r.back = !vis(); return r; });
  ok('跟著 BF IC：參數控制台的偏移 Y／X 藏起來（BF IC 位置在 3D 的「BF IC」分頁調，卡片有寫）', TT3.follow && TT3.hid && /在 3D「BF IC」分頁調/.test(TT3.card), TT3);
  ok('陣列超出 RF 板（擋計算、3D 打不開）→ 偏移那一格出現讓這裡改得到；改回來又藏起來', TT3.bad.includes('fr2_ant_dz') && TT3.show && TT3.back, TT3);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });
  // 第 2 節標題：FR2＝鰭片設計（那一節只剩兩面鰭片）、FR1 照舊
  const titleOf = () => page.evaluate(() => [...document.querySelectorAll('#sidebar .section-title')].map(t => t.innerText.trim()).find(t => /^2\./.test(t)));
  const t2 = await titleOf();
  ok('FR2：第 2 節標題＝「2. 鰭片設計」', t2 === '2. 鰭片設計', t2);
  // 前蓋熱少 → 鰭片很矮、流阻比很低：提示、不告警（使用者 2026-12）；禁長區域整片擋掉的鰭片不算片數
  await setv('fr2_dg_sink', 'rear'); await setv('fr2_front_gap', 13);
  await page.evaluate(() => { koSet('front', [{ at: 'right', d: 220 }]); recalc(); });
  const TT4 = await page.evaluate(() => { const f = calcResults.fr2.front, box = document.getElementById('fr2-ar-front');
    return { ar: f.aspect_ratio, nf: f.nf, real: f.nfReal, cls: box.className, msg: document.getElementById('fr2-ar-front-msg').textContent, tip: box.title, res: window.__res(), rr: rruDesignResult(G, components).front }; });
  ok('流阻比低於建議 4.5 → 「ℹ 偏低（鰭片很矮，不影響散熱）」、不是告警色（is-low）、tooltip 寫想縮體積可以縮小 air gap', TT4.ar > 0 && TT4.ar < 4.5 && /is-low/.test(TT4.cls) && !/is-poor/.test(TT4.cls) &&
     /偏低（鰭片很矮，不影響散熱）/.test(TT4.msg) && /縮小 air gap/.test(TT4.tip), TT4);
  ok('右邊 220 mm 全長是禁長區域 → 實際長得出來的片數比全寬少；卡片寫「N 片（全寬 M）」、體積推導寫「整片落在禁長區域／塑膠窗裡」、rru_result.fin_count_real',
     TT4.real < TT4.nf && TT4.msg.includes(TT4.real + ' 片（全寬 ' + TT4.nf + '）') && new RegExp(TT4.real + ' 片（全寬可排 ' + TT4.nf + ' 片，' + (TT4.nf - TT4.real) + ' 片整片落在禁長區域／塑膠窗裡）').test(TT4.res) &&
     TT4.rr.fin_count === TT4.nf && TT4.rr.fin_count_real === TT4.real, { nf: TT4.nf, real: TT4.real, msg: TT4.msg });
  await page.evaluate(() => { koSet('front', []); recalc(); }); await setv('fr2_front_gap', 11.6); await setv('fr2_dg_sink', 'front');
  // FR1：同一套（片數、流阻比的分級）
  await page.evaluate(async () => { await cloudLoadOne('F1'); });
  const TT5 = await page.evaluate(() => { koSet('fin', [{ at: 'right', d: 100 }]); recalc(); const R = calcResults, st = vrSteps(R, G);
    const r = { n: R.Fin_Count, real: R.Fin_Count_Real, step: JSON.stringify(st), lv: [3, 5, 8, 13].map(a => arState(a).st) }; koSet('fin', []); recalc(); return r; });
  ok('FR1：右邊 100 mm 全長是禁長區域 → Fin_Count_Real 比 Fin_Count 少、體積推導寫實際片數', TT5.real < TT5.n && TT5.step.includes(TT5.real + ' 片（全寬可排 ' + TT5.n + ' 片'), { n: TT5.n, real: TT5.real });
  ok('流阻比分級（FR1、FR2 共用）：3 偏低（提示）／5 良好／8 偏高（告警）／13 過高', TT5.lv.join() === 'is-low,is-ok,is-poor,is-bad', TT5.lv);
  const t1 = await titleOf();
  ok('FR1：第 2 節標題照舊「2. PCB 與機構尺寸」', t1 === '2. PCB 與機構尺寸', t1);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  ok('沒有 JS 錯誤', !errors.length, errors);
  console.log('\n' + (fail ? '❌' : '✅') + ' FR1／FR2 分路：' + pass + ' 通過，' + fail + ' 失敗');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
