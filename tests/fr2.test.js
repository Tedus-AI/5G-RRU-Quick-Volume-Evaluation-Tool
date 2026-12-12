/*
 * FR1／FR2 分路（AI-Thermal 的專案頻段 projects[id].band）—— headless 驗證
 * ---------------------------------------------------------------------------
 * FR2（毫米波）：RF 板與 Digital 板上下疊板、PWR 獨立一片；前蓋散 Digital＋PWR（天線前方是塑膠窗、窗旁鰭片照掃描角斜切），
 * 後殼散 RF（熱管把熱攤到整個後殼）。AI-Thermal 選 FR2 時本工具自動切成 FR2 專用的參數控制台與計算；FR1 一行不動。
 *
 *   [A] FR1 不受影響：內建範例（沒有 band）→ FR1 介面、計算結果與切到 FR2 再切回來完全相同
 *   [B] 載入 band＝FR2 的專案 → 頻段標籤、FR2 參數區、FR1 專用欄位藏起來、計算走 FR2
 *   [C] 計算：兩面各自依自己的瓶頸設計（面積公式、瓶頸裕度＝0、兩面互不影響、整機高度、體積、重量）
 *   [D] 掃描角變大 → 塑膠窗變大、前蓋可用面積變少 → 前蓋鰭片變高；窗旁鰭片有斜切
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
      F2: { project_name: '毫米波案', band: 'FR2', global_params: Object.assign({}, gp), pcb_thickness: { RF: 2.4, Digital: 1.6 },
            rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr, thermal_specs: {}, param_temp: '55' },
      F1: { project_name: 'Sub-6 案', global_params: Object.assign({}, gp), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
      U: { project_name: '怪頻段', band: 'FR3', global_params: Object.assign({}, gp), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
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
  });

  console.log('\n[B] 載入 FR2 專案');
  await page.evaluate(async () => { await cloudLoadOne('F2'); });
  const B = await page.evaluate(() => {
    const vis = id => { const el = document.getElementById(id); return !!el && getComputedStyle(el).display !== 'none' && el.getClientRects().length > 0; };
    return { cls: document.body.classList.contains('band-fr2'), band: projBandRaw, chip: document.getElementById('bandChip'),
      chipTxt: document.getElementById('bandChip').textContent, chipHidden: document.getElementById('bandChip').hidden,
      sec: vis('fr2-section'), lpcb: vis('L_pcb'), wpcb: vis('W_pcb'), hsh: vis('H_shield'), hfi: vis('H_filter'), fd: vis('filter_density'), sd: vis('shielding_density'),
      hd: vis('h-display'), ar: vis('ar-display'), dd: vis('dim-derive'), tb: vis('t_base'), al: vis('al_density'), gap: vis('Gap'), tpcb: vis('t_PCB'),
      fr2: !!calcResults.fr2, blocked: calcResults.blocked, banner: document.getElementById('band-banner').textContent,
      res: document.getElementById('fr2-res').textContent, der: document.getElementById('fr2-derive').textContent };
  });
  ok('band-fr2、頻段標籤「FR2 疊板・雙面散熱」', B.cls && B.band === 'FR2' && !B.chipHidden && /FR2/.test(B.chipTxt), B);
  ok('FR2 參數區出現；PCB 長寬、屏蔽罩、濾波器、Filter／Shielding 密度、h／流阻比／整機長寬卡藏起來',
     B.sec && !B.lpcb && !B.wpcb && !B.hsh && !B.hfi && !B.fd && !B.sd && !B.hd && !B.ar && !B.dd, B);
  ok('兩個頻段共用的參數照樣在（基板厚、鋁密度、Air Gap、PCB 板厚）', B.tb && B.al && B.gap && B.tpcb, B);
  ok('計算走 FR2、沒有被擋', B.fr2 && !B.blocked, B);
  ok('元件設定頂部說明 FR2、BF IC 與還不支援的頁面', /FR2 專案/.test(B.banner) && /BF IC/.test(B.banner) && /敏感度分析、機構圖定位與 PDF 報告還不支援 FR2/.test(B.banner), B.banner);
  ok('側欄：整機長寬與塑膠窗、兩面散熱的結果', /整機長 L/.test(B.der) && /塑膠窗/.test(B.der) && /後殼（RF）/.test(B.res) && /前蓋（Digital＋PWR）/.test(B.res), { der: B.der, res: B.res });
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
      L: R.L_hsk, W: R.W_hsk, H: R.RRU_Height, V: R.Volume_L, Wt: R.total_weight_kg, wt: f.weights, hs: f.heights, lay: { A_win: f.lay.A_win, h0: f.lay.h0 },
      Margin: p.Margin, Tamb: p.T_amb, sinks: [...new Set(R.rows.map(r => r._src + '>' + r.Sink))],
      rowsSink: R.rows.every(r => r.T_sink === f[r.Sink].THB), tb: p.t_base, cr: p.fr2_cav_r, rg: p.fr2_rad_gap, rt: p.fr2_rad_t };
  });
  ok('RF → 後殼、Digital／PWR → 前蓋', C.sinks.sort().join(',') === 'DIGITAL>front,PWR>front,RF>rear', C.sinks);
  ok('熱負載＝各自那一面的發熱元件合計', near(C.rear.Q, C.qr) && near(C.front.Q, C.qf), C);
  ok('允許溫升＝各自那一面最小的那顆', near(C.rear.MDA, Math.max(C.ar, 0)) && near(C.front.MDA, Math.max(C.af, 0)));
  ok('兩面都長鰭片', C.rear.FH > 0 && C.front.FH > 0, { r: C.rear.FH, f: C.front.FH });
  ok('後殼：A ＝ L×W ＋ 2 × 片數 × L × FH ＝ 熱負載 × 安全係數 ÷ (h × η × 允許溫升)',
     near(C.rear.area, C.L * C.W + 2 * C.rear.nf * C.L * C.rear.FH, 1e-9) && near(C.rear.area / 1e6, C.rear.Q * C.Margin / (C.rear.h * C.rear.eff * C.rear.MDA), 2e-3), C.rear);
  ok('前蓋：A ＝ (L×W − 塑膠窗) ＋ 2 × 鰭片側面 ＝ 熱負載 × 安全係數 ÷ (h × η × 允許溫升)',
     near(C.front.base, C.L * C.W - C.lay.A_win) && near(C.front.area, C.front.base + 2 * C.front.side, 1e-9) && near(C.front.area / 1e6, C.front.Q * C.Margin / (C.front.h * C.front.eff * C.front.MDA), 2e-3), C.front);
  ok('散熱器溫度＝環溫 ＋ 允許溫升 ÷ 安全係數；每列的 T_sink＝自己那一面', near(C.rear.THB, C.Tamb + C.rear.MDA / C.Margin) && near(C.front.THB, C.Tamb + C.front.MDA / C.Margin) && C.rowsSink);
  ok('安全係數 1：兩面的瓶頸裕度都是 0', Math.abs(C.rear.bnM) < 0.05 && Math.abs(C.front.bnM) < 0.05, { r: C.rear.bnM, f: C.front.bnM });
  const Hexp = C.rear.FH + C.tb + C.cr + 2.4 + Math.max(C.lay.h0 + C.front.FH, C.rg + C.rt);
  ok('整機高 ＝ 後鰭片 ＋ 後殼基板 ＋ 後腔 ＋ RF 板 ＋ max(前腔＋前蓋＋前鰭片, 天線罩)', near(C.H, Hexp), { H: C.H, Hexp });
  ok('體積 ＝ L × W × H', near(C.V, C.L * C.W * C.H / 1e6));
  ok('重量 ＝ 後殼＋前蓋＋外框＋天線罩＋PCB，各項 > 0', near(C.Wt, C.wt.rear + C.wt.front + C.wt.wall + C.wt.radome + C.wt.pcb) && Object.values(C.wt).every(v => v > 0), C.wt);
  // 兩面互不影響：只加 Digital 的功耗 → 後殼不變
  const C2 = await page.evaluate(() => { const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 150; recalc();
    return { rFH: calcResults.fr2.rear.FH, fFH: calcResults.fr2.front.FH }; });
  ok('只加 Digital 的功耗 → 後殼鰭片不變、前蓋鰭片變高', near(C2.rFH, C.rear.FH, 1e-9) && C2.fFH > C.front.FH, { C2, r: C.rear.FH, f: C.front.FH });
  await page.evaluate(() => { const c = components.digital.find(x => x.Component === 'CPU (FPGA)'); c['Power(W)'] = 120; recalc(); });

  console.log('\n[D] 掃描角 → 塑膠窗與斜切');
  const D0 = await page.evaluate(() => ({ A: calcResults.fr2.lay.A_win, FH: calcResults.fr2.front.FH, cap: calcResults.fr2.front.capShare }));
  await page.evaluate(() => { document.getElementById('fr2_scan_el').value = 40; recalc(); });
  const D1 = await page.evaluate(() => ({ A: calcResults.fr2.lay.A_win, FH: calcResults.fr2.front.FH, rFH: calcResults.fr2.rear.FH }));
  ok('垂直掃描角 15 → 40°：塑膠窗變大、前蓋鰭片變高；後殼不變', D1.A > D0.A && D1.FH > D0.FH && near(D1.rFH, C.rear.FH, 1e-9), { D0, D1 });
  ok('窗旁有鰭片照掃描角斜切（比例 > 0）', D0.cap > 0, D0);
  await page.evaluate(() => { document.getElementById('fr2_scan_el').value = 15; recalc(); });

  console.log('\n[E] 參數不合理 → 擋計算');
  const E1 = await page.evaluate(() => { const el = document.getElementById('fr2_rf_L'); el.value = ''; recalc();
    return { b: calcResults.blocked, bad: calcResults.badGlobals, cls: el.className, gate: document.getElementById('comp-missing-banner').textContent }; });
  ok('清空 RF 板長 → 擋計算、標「未填」、側欄紅框', E1.b && E1.bad.some(x => x.key === 'fr2_rf_L' && x.why === '未填') && /sb-bad/.test(E1.cls), E1);
  ok('元件設定的提示寫出參數名稱', /RF 板長/.test(E1.gate), E1.gate);
  await page.evaluate(() => { document.getElementById('fr2_rf_L').value = 300; recalc(); });
  const E2 = await page.evaluate(() => { const el = document.getElementById('fr2_pw_side'); el.value = 'left'; recalc();
    return { b: calcResults.blocked, bad: calcResults.badGlobals, cls: el.className }; });
  ok('PWR 跟 Digital 同一邊 → 擋計算、下拉紅框', E2.b && E2.bad.some(x => x.key === 'fr2_pw_side' && /同一邊/.test(x.why)) && /sb-bad/.test(E2.cls), E2);
  await page.evaluate(() => { document.getElementById('fr2_pw_side').value = 'bottom'; recalc(); });
  const E3 = await page.evaluate(() => { document.getElementById('fr2_cav_r').value = 11; recalc(); return { b: calcResults.blocked, bad: calcResults.badGlobals }; });
  ok('後腔 11 < 板對板 10 ＋ Digital 板厚 1.6 → 擋計算（Digital、PWR 板在後腔裡）', E3.b && E3.bad.some(x => x.key === 'fr2_cav_r' && /放不下 Digital／PWR 板/.test(x.why)), E3);
  const E4 = await page.evaluate(() => { document.getElementById('L_pcb').value = ''; document.getElementById('H_filter').value = ''; document.getElementById('fr2_cav_r').value = 25; recalc();
    return { b: calcResults.blocked, bad: calcResults.badGlobals }; });
  ok('FR2 不檢查 FR1 專用的參數（PCB 長度、濾波器清空也照算）', !E4.b, E4);
  await page.evaluate(() => { document.getElementById('L_pcb').value = G.L_pcb || 320; document.getElementById('H_filter').value = 42; recalc(); });
  // 點提示裡的參數名稱 → 跳到側欄那一格
  await page.evaluate(() => { document.getElementById('fr2_hp_qmax').value = ''; recalc(); switchTab(0); });
  await page.evaluate(() => { const a = [...document.querySelectorAll('#comp-missing-banner a')].find(x => /Qmax/.test(x.textContent)); if (a) a.click(); });
  const E5 = await page.evaluate(() => document.activeElement && document.activeElement.id);
  ok('點「每支 Qmax」→ 聚焦側欄那一格', E5 === 'fr2_hp_qmax', E5);
  await page.evaluate(() => { document.getElementById('fr2_hp_qmax').value = 35; recalc(); });

  console.log('\n[F] 存檔');
  await page.evaluate(async () => { window.__writes = []; await cloudSaveProject(); });
  const F = await page.evaluate(() => { const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F2').pop(); return w && w.f; });
  ok('FR2 專案存檔：寫 fr2_* 參數（含兩個下拉）', F && F.global_params && F.global_params.fr2_rf_L === 300 && F.global_params.fr2_dg_side === 'left' && F.global_params.fr2_hp_n === 4, F && F.global_params);
  ok('不寫 band（AI-Thermal 的欄位）', F && !('band' in F), F && Object.keys(F));
  ok('rru_result：band FR2、ok false（熱網路工具還不支援雙面）、design_ok true、rear／front 各自的鰭片高',
     F && F.rru_result && F.rru_result.band === 'FR2' && F.rru_result.ok === false && F.rru_result.design_ok === true &&
     F.rru_result.rear.fin_height > 0 && F.rru_result.front.fin_height > 0 && F.rru_result.window_mm && F.rru_result.volume_L > 0, F && F.rru_result);
  const F2b = await page.evaluate(() => window.__db.projects.F2.band);
  ok('資料庫裡的 band 原樣保留', F2b === 'FR2');
  await page.evaluate(async () => { await cloudLoadOne('F1'); window.__writes = []; await cloudSaveProject(); });
  const F1w = await page.evaluate(() => { const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F1').pop(); return w && w.f; });
  ok('FR1 專案存檔：不寫 fr2_*、不寫 band、rru_result 照舊（沒有 band）',
     F1w && !Object.keys(F1w.global_params).some(k => /^fr2_/.test(k)) && !('band' in F1w) && F1w.rru_result && !F1w.rru_result.band && 'fin_height' in F1w.rru_result, F1w && F1w.rru_result);
  const Fcls = await page.evaluate(() => document.body.classList.contains('band-fr2'));
  ok('載入 FR1 專案 → 切回 FR1 介面', !Fcls);

  console.log('\n[G] 複製、匯出、匯入');
  await page.evaluate(async () => { await cloudLoadOne('F2'); document.getElementById('copyProjectName').value = '毫米波案 v2'; await confirmCopyProject(); });
  const G1 = await page.evaluate(() => { const e = Object.entries(window.__db.projects).find(([id, d]) => d.project_name === '毫米波案 v2'); return e && { id: e[0], band: e[1].band, fr2: e[1].global_params.fr2_rf_L }; });
  ok('複製專案：複本帶 band FR2 與 fr2_* 參數', G1 && G1.band === 'FR2' && G1.fr2 === 300, G1);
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
  const G3 = await page.evaluate(() => ({ band: projBandRaw, cls: document.body.classList.contains('band-fr2'), fr2: !!calcResults.fr2, az: G.fr2_scan_az }));
  ok('匯入那份 JSON → 回到 FR2 介面與計算', G3.band === 'FR2' && G3.cls && G3.fr2 && G3.az === 60, G3);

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
  for (const [i, nm] of [[4, '敏感度分析'], [5, '機構圖定位']]) {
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
    order: document.getElementById('fr2-order').textContent, banner: document.getElementById('band-banner').textContent }));
  ok('預設：RF → 後殼、Digital＋PWR → 前蓋（參數控制台三個下拉、G）', M1.v.join() === 'rear,front,front' && M1.g.join() === 'rear,front,front', M1);
  ok('疊的順序＝實際疊構：前蓋（上蓋）→ RF → Digital＋PWR（同一水平）→ 後殼（下方 heatsink）', /前蓋（上蓋）→ RF → Digital＋PWR（同一水平）→ 後殼（下方 heatsink）/.test(M1.order), M1.order);
  ok('FR2 說明橫幅寫出目前熱的去向', /RF → 後殼、Digital＋PWR → 前蓋/.test(M1.banner), M1.banner);
  const tot = () => page.evaluate(() => { const R = calcResults, q = k => R.fr2[k].Q, all = R.rows.filter(r => r.Total_W > 0).reduce((s, r) => s + r.Total_W, 0),
    w = src => R.rows.filter(r => r._src === src && r.Total_W > 0).reduce((s, r) => s + r.Total_W, 0);
    return { qr: q('rear'), qf: q('front'), all, rf: w('RF'), dg: w('DIGITAL'), pw: w('PWR'), FHf: R.fr2.front.FH, FHr: R.fr2.rear.FH, H: R.RRU_Height, hs: R.fr2.heights,
      res: document.getElementById('fr2-res').textContent, dgS: [...new Set(R.rows.filter(r => r._src === 'DIGITAL').map(r => r.Sink))], blocked: R.blocked }; });
  const M0 = await tot();
  await page.evaluate(() => { document.getElementById('fr2_dg_sink').value = 'rear'; recalc(); });
  const M2 = await tot();
  ok('Digital 板改熱往後殼 → Digital 每列走後殼；後殼熱負載＝RF＋Digital、前蓋只剩 PWR', M2.dgS.join() === 'rear' && near(M2.qr, M2.rf + M2.dg) && near(M2.qf, M2.pw), M2);
  ok('總熱量不變（只換去向）', near(M2.qr + M2.qf, M0.qr + M0.qf) && near(M2.qr + M2.qf, M2.all), { M0, M2 });
  ok('結果卡的標題寫出哪幾片板子：後殼（RF＋Digital）、前蓋（PWR）', /後殼（RF＋Digital）/.test(M2.res) && /前蓋（PWR）/.test(M2.res), M2.res);
  ok('後殼鰭片變高、前蓋鰭片變矮', M2.FHr > M0.FHr && M2.FHf < M0.FHf, { M0: [M0.FHr, M0.FHf], M2: [M2.FHr, M2.FHf] });
  await page.evaluate(() => { document.getElementById('fr2_pw_sink').value = 'rear'; recalc(); });
  const M3 = await tot();
  ok('三片都熱往後殼 → 前蓋沒有熱、不長鰭片（結果卡寫「沒有熱往這一面 → 不長鰭片」）', M3.qf === 0 && M3.FHf === 0 && /沒有熱往這一面/.test(M3.res) && !M3.blocked, M3);
  ok('整機高 ＝ 後鰭片 ＋ 基板 ＋ 後腔 ＋ RF 板 ＋ max(前腔＋前蓋, 天線罩)（前蓋沒有鰭片）',
     near(M3.H, M3.hs.finR + M3.hs.base + M3.hs.cavR + M3.hs.rf + Math.max(M3.hs.cavF + M3.hs.fc, M3.hs.rad)), M3.hs);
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
  const M6 = await page.evaluate(() => { const w = window.__writes.filter(x => x.c === 'projects' && x.id === 'F2').pop(); return w && w.f; });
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

  ok('沒有 JS 錯誤', !errors.length, errors);
  console.log('\n' + (fail ? '❌' : '✅') + ' FR1／FR2 分路：' + pass + ' 通過，' + fail + ' 失敗');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
