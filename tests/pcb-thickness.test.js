/*
 * PCB 板厚一律用 AI-Thermal 的（projects[id].pcb_thickness）—— headless 驗證
 * ---------------------------------------------------------------------------
 * 規則（使用者 2026-12：「以後會強制一定要在 AI-Thermal 填好板厚度再來計算」，FR1 也強制）：
 *       AI-Thermal EE/RF/PWR 頁三個分類標題列的 PCB 板厚（pcb_thickness = { RF, Digital, PWR }，本工具唯讀）
 *       → 該分類「導熱方式 = Thermal Via」元件的 Thick(mm)。**沒有退路**：參數控制台的 t_PCB 已拿掉；
 *       有發熱的 Thermal Via 元件、它的分類沒設定 → 擋計算（pcb_thickness）、元件表板厚格寫「未設定」。
 *       Copper Coin（銅塊厚度）、IC top／None（不穿板 → 0）不受影響。
 *
 * 驗證情境：
 *   [A] 內建範例自帶板厚（2.0）→ 照算；參數控制台沒有 PCB 板厚那一格
 *   [B] 有 pcb_thickness → 每個分類的 Thermal Via 元件吃自己分類的值（R_int、R_TIM 與獨立算的公式相同）；銅塊、不穿板的元件不變
 *   [C] 畫面：元件表板厚是白底黑字＋tooltip 指路回 AI-Thermal；缺分類 → 擋計算、板厚格紅框「未設定」、提示是粗體（沒有欄位可跳）；
 *       那個分類的 Thermal Via 元件都排除 → 不擋
 *   [D] 專案生命週期：換到沒有 pcb_thickness 的專案 → 擋計算（不沿用上一個專案的）；切回分頁 pcb_thickness 有變 → 重算、提示、不變成未存修改；
 *       有未存修改時一樣換、修改保留；存檔不寫 pcb_thickness（資料庫的值一個字都沒變）、元件 Thick(mm) 寫 AI-Thermal 的值；
 *       複製專案 → 複本沒有 pcb_thickness → 擋計算並提示
 *   [E] 本機檔：匯入完整的專案 document（含 pcb_thickness）→ 照用；「匯出專案」的 JSON 帶 pcb_thickness → 匯入後算得出來
 *
 * 執行：
 *   npx http-server . -p 8123 -c-1 &      # 於 repo 根目錄
 *   node tests/pcb-thickness.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}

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
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0 && window.ViaCalc);

  const snap = () => page.evaluate(() => calcResults.rows.map(r => ({ n: r.Component, bt: r.Board_Type, ri: r.R_int, rt: r.R_TIM, t: r['Thick(mm)'] })));
  const row = (S, n) => S.find(r => r.n === n);
  // 通用值（沒有 via 設計）的 R_int 與 R_TIM（獨立算，不呼叫 index.html 的函式）
  const generic = (g, c, t, timK, timT) => {
    const pa = c.Pad_L * c.Pad_W / 1e6, ba = (c.Pad_L + t) * (c.Pad_W + t) / 1e6;
    return { ri: (t / 1000) / (g.K_Via * Math.sqrt(pa * ba)) / g.Via_Eff, rt: (timT / 1000) / (timK * ba) };
  };
  const near = (a, b) => Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

  console.log('\n[A] 內建範例自帶板厚');
  const A = await snap();
  const g0 = await page.evaluate(() => ({ pcb: JSON.stringify(projPcbThickness), coin: G.Coin_T_Setting, el: !!document.getElementById('t_PCB'), blocked: calcResults.blocked }));
  ok('內建範例：AI-Thermal 板厚 2.0（範例自帶）→ Thermal Via 元件的板厚 2、銅塊＝Coin_T_Setting、不穿板＝0；照算', !g0.blocked && g0.pcb === '{"RF":2,"Digital":2,"PWR":2}' &&
     ['Driver PA', 'Pre Driver', 'Circulator', 'Si5518'].every(n => row(A, n).t === 2) && row(A, 'Final PA').t === g0.coin && row(A, 'Cavity Filter').t === 0, { g0, A });
  ok('參數控制台沒有「PCB 板厚」那一格（t_PCB 已拿掉）', !g0.el, g0);

  console.log('\n[B] 每個分類吃自己的板厚');
  await page.evaluate(() => {
    const comps = JSON.parse(JSON.stringify({ rf: components.rf, digital: components.digital, pwr: components.pwr }));
    window.__db = { projects: {
      X: { project_name: '板厚案', global_params: Object.assign({}, G), pcb_thickness: { RF: 2.4, Digital: 2.0, PWR: 1.6 },
           rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr, validation_data: { rf: [] } },
      XN: { project_name: '缺 Digital 板厚', global_params: Object.assign({}, G), pcb_thickness: { RF: 2.4, PWR: 1.6 }, rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
      Y: { project_name: '沒有板厚的案子', global_params: Object.assign({}, G), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
    } };
    window.__writes = [];
    fbOk = true;
    dbAdapter.isReady = () => true;
    dbAdapter.isSharePointMode = () => false;
    dbAdapter.refresh = async () => {};
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? JSON.parse(JSON.stringify(d)) : null; };
    dbAdapter.getCollection = async (c) => JSON.parse(JSON.stringify(window.__db[c] || {}));
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, d]) => Object.assign({ id }, d));
    dbAdapter.updateDoc = async (c, id, f) => {
      const cur = window.__db[c][id];
      const ff = typeof f === 'function' ? f(cur ? JSON.parse(JSON.stringify(cur)) : null) : f;
      window.__writes.push({ id, keys: Object.keys(ff), gp: ff.global_params ? Object.keys(ff.global_params) : [], rf: ff.rf_data ? ff.rf_data.map(x => [x.Component, x['Thick(mm)']]) : null });
      window.__db[c][id] = Object.assign({}, cur || {}, JSON.parse(JSON.stringify(ff)));
    };
    _ensureLockBeforeWrite = async () => true;
  });
  await page.evaluate(async () => { await cloudLoadOne('X'); });
  const B = await snap();
  const gp = await page.evaluate(() => ({ K_Via: G.K_Via, Via_Eff: G.Via_Eff, coin: G.Coin_T_Setting, blocked: calcResults.blocked,
    dp: components.rf.find(c => c.Component === 'Driver PA'), si: components.digital.find(c => c.Component === 'Si5518'),
    tim: (() => { const r = calcResults.rows.find(x => x.Component === 'Driver PA'); return resolveTim(r, G); })(),
    timSi: (() => { const r = calcResults.rows.find(x => x.Component === 'Si5518'); return resolveTim(r, G); })() }));
  ok('RF 的 Thermal Via 元件（Driver PA、Pre Driver、Circulator）板厚＝AI-Thermal RF 2.4；Digital 的 Si5518＝Digital 2.0', !gp.blocked && ['Driver PA', 'Pre Driver', 'Circulator'].every(n => row(B, n).t === 2.4) && row(B, 'Si5518').t === 2, B);
  ok('銅塊（Final PA）、不穿板的元件不變', row(B, 'Final PA').t === gp.coin && row(B, 'Cavity Filter').t === 0 && row(B, 'CPU (FPGA)').t === 0, B);
  const eDp = generic(gp, gp.dp, 2.4, gp.tim.k, gp.tim.t), eSi = generic(gp, gp.si, 2, gp.timSi.k, gp.timSi.t);
  ok('Driver PA 的 R_int、R_TIM 用 2.4 mm 算（與獨立算的公式相同）', near(row(B, 'Driver PA').ri, eDp.ri) && near(row(B, 'Driver PA').rt, eDp.rt), { got: row(B, 'Driver PA'), want: eDp });
  ok('Si5518 用 2.0 mm（跟內建範例同一個值 → R_int 相同）', near(row(B, 'Si5518').ri, eSi.ri) && near(row(B, 'Si5518').ri, row(A, 'Si5518').ri));
  ok('銅塊元件（Final PA）R_int 不變', near(row(B, 'Final PA').ri, row(A, 'Final PA').ri));

  console.log('\n[C] 畫面');
  const cellOf = () => page.evaluate(() => {
    switchTab(0);
    const cell = n => { const tr = [...document.querySelectorAll('table tr')].find(t => { const c = t.querySelector('td[data-col="Component"] .ro-name'); return c && c.textContent.trim() === n; });
      const td = tr && tr.querySelector('td[data-col="Thick(mm)"]'), sp = td && td.querySelector('.ro-val'); return td ? { txt: td.textContent.trim(), tip: sp ? sp.title : '', cls: sp ? sp.className : '' } : null; };
    return { dp: cell('Driver PA'), si: cell('Si5518'), fp: cell('Final PA') };
  });
  const C = await cellOf();
  ok('元件表：RF Thermal Via 的板厚寫「2.4」（純文字、不加標記）、tooltip 指路回 AI-Thermal',
     C.dp && C.dp.txt === '2.4' && !/derived-src/.test(C.dp.cls) && /AI-Thermal RF PCB 板厚/.test(C.dp.tip) && /要改請到 AI-Thermal 改/.test(C.dp.tip), C.dp);
  ok('元件表：Digital 的 Thermal Via 寫 AI-Thermal 的 Digital 板厚 2', C.si && C.si.txt === '2' && /AI-Thermal Digital PCB 板厚/.test(C.si.tip), C.si);
  ok('元件表：銅塊元件不提 AI-Thermal 板厚', C.fp && C.fp.txt === '2.5' && !/PCB 板厚/.test(C.fp.tip), C.fp);
  await page.evaluate(async () => { await cloudLoadOne('XN'); });
  const C2 = await page.evaluate(() => ({ blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key + '｜' + b.why), gate: document.getElementById('comp-missing-banner').innerHTML }));
  const C2c = await cellOf();
  ok('缺 Digital 的板厚（Digital 有 Thermal Via 的發熱元件）→ 擋計算、寫出要到 AI-Thermal 的 EE/RF/PWR 頁設定 Digital',
     C2.blocked && C2.bad.length === 1 && /^pcb_thickness｜AI-Thermal 的 EE\/RF\/PWR 頁還沒設定 Digital 的 PCB 板厚/.test(C2.bad[0]), C2.bad);
  ok('提示是粗體字（沒有欄位可跳）、不是連結', /<b>PCB 板厚（AI-Thermal）<\/b>/.test(C2.gate) && !/jumpToGlobal\('pcb_thickness'\)/.test(C2.gate), C2.gate.slice(0, 300));
  ok('Si5518 的板厚格紅框「未設定」、tooltip 寫到 AI-Thermal 設定；RF 照樣 2.4', C2c.si && C2c.si.txt === '未設定' && /ro-missing/.test(C2c.si.cls) && /AI-Thermal 還沒設定 Digital 分類的 PCB 板厚/.test(C2c.si.tip) && C2c.dp.txt === '2.4', C2c);
  const C3 = await page.evaluate(() => { components.digital.forEach(c => { if (c.Board_Type === 'Thermal Via') c._excluded = true; }); recalc();
    const r = { blocked: calcResults.blocked }; components.digital.forEach(c => { delete c._excluded; }); recalc(); r.back = calcResults.blocked; return r; });
  ok('Digital 的 Thermal Via 元件都按 👁 排除 → 不需要 Digital 板厚、照算；取消排除 → 又擋', !C3.blocked && C3.back, C3);

  console.log('\n[D] 專案生命週期');
  await page.evaluate(async () => { await cloudLoadOne('X'); });
  await page.evaluate(async () => { await cloudLoadOne('Y'); });
  const D1 = await page.evaluate(() => ({ blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key) }));
  ok('換到沒有 pcb_thickness 的專案 → 擋計算（不沿用上一個專案的板厚）', D1.blocked && D1.bad.includes('pcb_thickness'), D1);
  await page.evaluate(async () => { await cloudLoadOne('X'); window.__alerts = []; });
  await page.evaluate(() => { window.__db.projects.X.pcb_thickness = { RF: 2.0, Digital: 1.6, PWR: 1.6 }; });
  await page.evaluate(async () => { await checkProjectFreshness(true); });
  const D2 = await page.evaluate(() => ({ dp: components.rf.find(c => c.Component === 'Driver PA')['Thick(mm)'], si: components.digital.find(c => c.Component === 'Si5518')['Thick(mm)'],
    toast: (document.getElementById('cm-toast') || {}).textContent || '', dirty: projectIsDirty() }));
  ok('切回分頁：AI-Thermal 改了板厚（RF 2.0、Digital 1.6）→ 重算、提示、不算未存修改',
     D2.dp === 2.0 && D2.si === 1.6 && /PCB 板厚或等效 K 有更新/.test(D2.toast) && !D2.dirty, D2);
  await page.evaluate(() => { components.rf.find(c => c.Component === 'Driver PA')['Height(mm)'] = 211; recalc(); });
  await page.evaluate(() => { window.__db.projects.X.pcb_thickness = { RF: 2.4 }; });
  await page.evaluate(async () => { await checkProjectFreshness(true); });
  const D3 = await page.evaluate(() => ({ dp: components.rf.find(c => c.Component === 'Driver PA')['Thick(mm)'], blocked: calcResults.blocked,
    h: components.rf.find(c => c.Component === 'Driver PA')['Height(mm)'], dirty: projectIsDirty() }));
  ok('有未存修改時板厚一樣換成最新的（Digital 拿掉 → 擋計算）、修改保留、仍是未存修改', D3.dp === 2.4 && D3.blocked && D3.h === 211 && D3.dirty, D3);
  const pcbBefore = await page.evaluate(() => { window.__db.projects.X.pcb_thickness = { RF: 2.2, Digital: 1.6, PWR: 1.6 }; return JSON.stringify(window.__db.projects.X.pcb_thickness); });
  await page.evaluate(async () => { window.__alerts = []; window.__writes = []; await cloudSaveProject(); });
  const D4 = await page.evaluate(() => ({ pcb: JSON.stringify(window.__db.projects.X.pcb_thickness), w: window.__writes.filter(x => x.rf), extra: window.__writes.filter(x => !x.rf).map(x => x.keys.join()), vd: !!window.__db.projects.X.validation_data,
    dp: components.rf.find(c => c.Component === 'Driver PA')['Thick(mm)'], dirty: projectIsDirty(), blocked: calcResults.blocked }));
  ok('存檔：寫入的欄位不含 pcb_thickness、global_params 不寫 t_PCB、資料庫的 pcb_thickness 一個字都沒變、其他工具的欄位保留',
     D4.w.length === 1 && !D4.w[0].keys.includes('pcb_thickness') && !D4.w[0].gp.includes('t_PCB') && D4.pcb === pcbBefore && D4.vd, D4.w.map(w => w.keys));
  ok('板厚跟載入時不同 → 設計結果用合併後的內容補寫一次（只寫 rru_result）', D4.extra.length === 1 && D4.extra[0] === 'rru_result', D4.extra);
  ok('存檔：元件的 Thick(mm) 寫的是寫入當下資料庫的 AI-Thermal 板厚（2.2）、存完畫面也是、照算', D4.w.length === 1 && D4.w[0].rf.find(x => x[0] === 'Driver PA')[1] === 2.2 && D4.dp === 2.2 && !D4.dirty && !D4.blocked, D4);
  await page.evaluate(async () => { window.__alerts = []; document.getElementById('copyProjectName').value = '板厚案 複本'; await confirmCopyProject(); });
  const D5 = await page.evaluate(() => ({ blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key), alerts: window.__alerts.slice(), id: currentProjectId,
    copyPcb: (window.__db.projects[currentProjectId] || {}).pcb_thickness, dirty: projectIsDirty() }));
  ok('複製專案：複本沒有 pcb_thickness → 擋計算、提示要先到 AI-Thermal 替複本設定板厚、不算未存修改',
     D5.id !== 'X' && D5.copyPcb === undefined && D5.blocked && D5.bad.includes('pcb_thickness') && /分類 PCB 板厚）不會跟著複製/.test(D5.alerts[0] || '') && /替這個複本設定板厚/.test(D5.alerts[0] || '') && !D5.dirty, D5);

  console.log('\n[E] 本機檔');
  const E = await page.evaluate(async () => {
    const d = JSON.parse(JSON.stringify(window.__db.projects.X));
    const f = new File([JSON.stringify(d)], 'x.json', { type: 'application/json' });
    await new Promise(res => { handleFileLoad({ target: { files: [f], value: '' } }); setTimeout(res, 400); });
    return { dp: components.rf.find(c => c.Component === 'Driver PA')['Thick(mm)'], blocked: calcResults.blocked };
  });
  ok('匯入完整的專案 document（含 pcb_thickness）→ 照用 AI-Thermal 的板厚', E.dp === 2.2 && !E.blocked, E);
  const E2 = await page.evaluate(async () => {
    await cloudLoadOne('X');
    const oc = URL.createObjectURL; URL.createObjectURL = b => { window.__blob = b; return 'blob:x'; };
    const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {};
    saveProject(); URL.createObjectURL = oc; HTMLAnchorElement.prototype.click = click;
    const d = JSON.parse(await window.__blob.text());
    await cloudLoadOne('Y');
    const f = new File([JSON.stringify(d)], 'e.json', { type: 'application/json' });
    await new Promise(res => { handleFileLoad({ target: { files: [f], value: '' } }); setTimeout(res, 400); });
    return { pcb: d.pcb_thickness, t: !!d.global_params && 't_PCB' in d.global_params ? d.global_params.t_PCB : null, blocked: calcResults.blocked, dp: components.rf.find(c => c.Component === 'Driver PA')['Thick(mm)'] };
  });
  ok('「匯出專案」的 JSON 帶 AI-Thermal 的板厚（唯讀快照）→ 匯入後算得出來', E2.pcb && E2.pcb.RF === 2.2 && E2.pcb.Digital === 1.6 && !E2.blocked && E2.dp === 2.2, E2);

  ok('沒有 JS 錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})();
