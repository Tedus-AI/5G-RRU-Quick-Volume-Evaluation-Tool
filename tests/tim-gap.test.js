/*
 * TIM 厚度＝AI-Thermal TH/ME 頁的「IC 距離 HSK」（thermal_specs[元件].icToHSK）—— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 有數字 → t 用它、k 照舊取型號庫；R_TIM、內部溫降、允許溫升、溫升組成跟著變；其他元件不變
 *   [B] 沒填／直觸 → 型號庫的填縫厚度；看不懂的字 → 同樣退回＋琥珀色提醒；單位、舊名稱、沒有型號、型號缺填縫厚度
 *   [C] None、Pad2（舊類型）、2R 另一面的 TIM 不受影響
 *   [D] 畫面、Excel、PDF、3D 用同一個厚度
 *   [E] 切回分頁：IC 距離 HSK 變了 → 重算＋提示；複製專案 → 退回型號庫並提示
 *
 * 執行：npx http-server . -p 8123 -c-1 &   然後 node tests/tim-gap.test.js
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
const near = (a, b, e) => Math.abs(a - b) < (e || 1e-9);

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage({ viewport: { width: 1920, height: 950 } });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.XLSX = { utils: { book_new: () => ({ sheets: [] }), aoa_to_sheet: a => ({ aoa: a }),
      book_append_sheet: (wb, ws, n) => wb.sheets.push({ n, aoa: ws.aoa }) }, writeFile: wb => { window.__xlsx = wb; } };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0 && window.ViaCalc);

  await page.evaluate(() => {
    timLibrary = { a: { model: 'CoolZorb-Ultra', timType: 'Pad', k: 11.5, thickness: 2, gapThickness: 1.5, vendor: 'V' },
                   b: { model: 'NoGap', timType: 'Pad', k: 8 } };
    timLibLoaded = true;
    components.rf.push({ _cid: 'cBF', Component: 'ADMV48281', Qty: 24, 'Power(W)': 4.48, 'Height(mm)': 200, Pad_L: 11, Pad_W: 8, Board_Type: 'IC top',
      'Limit(C)': 95, Limit_Ref: 'Tc', R_jc: 0.4, TIM_Type: 'Pad', TIM_Model: 'CoolZorb-Ultra' });
    window.__set = (sp, mut) => { const c = components.rf.find(x => x._cid === 'cBF');
      if (mut) Object.entries(mut).forEach(([k, v]) => { if (v === null) delete c[k]; else c[k] = v; });
      setProjThermalSpecs(sp ? (sp.__raw || { ADMV48281: sp }) : {}); recalc();
      const r = calcResults.rows.find(x => x._cid === 'cBF');
      return { t: r.TIM_t, k: r.TIM_k, src: r.TIM_Src, tSrc: r.TIM_tSrc, rt: r.R_TIM, drop: r.Drop, adt: r.Allowed_dT, warn: r.TIM_Warn, label: r.TIM_SrcLabel, detail: r.TIM_SrcDetail,
        bud: tempBudget(r, calcResults, G), tRef: r.T_ref, tAmb: G.T_amb,
        others: calcResults.rows.filter(x => x._cid !== 'cBF').map(x => [x.Component, x.R_TIM, x.Allowed_dT]) }; };
  });
  const set = (sp, mut) => page.evaluate(([s, m]) => window.__set(s, m), [sp, mut || null]);

  console.log('\n[A] IC 距離 HSK 有數字');
  const A0 = await set(null), A1 = await set({ timType: 'Pad', icToHSK: '1' });
  const R = t => (t / 1000) / (11.5 * 88e-6);
  ok('沒有規格 → 型號庫的填縫厚度 1.5（R_TIM ' + R(1.5).toFixed(3) + '）', A0.t === 1.5 && A0.tSrc === 'model' && near(A0.rt, R(1.5)), A0);
  ok('IC 距離 HSK 1 → t = 1、k 照舊 11.5（R_TIM ' + R(1).toFixed(3) + '）', A1.t === 1 && A1.k === 11.5 && A1.src === 'model' && A1.tSrc === 'ic' && near(A1.rt, R(1)), A1);
  ok('內部溫降少 4.48 × ΔR_TIM、允許溫升多同樣的量', near(A0.drop - A1.drop, 4.48 * (R(1.5) - R(1)), 1e-9) && near(A1.adt - A0.adt, 4.48 * (R(1.5) - R(1)), 1e-9), [A0.drop, A1.drop]);
  ok('溫升組成加總仍等於判定溫度 − 環溫', A1.bud.ok && near(A1.bud.segs.reduce((s, x) => s + x.v, 0), A1.tRef - A1.tAmb, 1e-6), A1.bud);
  ok('其他元件的 R_TIM、允許溫升不變', JSON.stringify(A0.others) === JSON.stringify(A1.others));
  ok('說明寫出沒有採用的填縫厚度', /IC 距離 HSK/.test(A1.detail) && /填縫厚度 1\.5 mm 沒有採用/.test(A1.detail) && !A1.warn, A1.detail);

  console.log('\n[B] 退回與看不懂的值');
  for (const [v, why] of [['直觸', '直觸'], [undefined, '沒填'], ['', '沒填']]) {
    const r = await set(v === undefined ? { timType: 'Pad' } : { timType: 'Pad', icToHSK: v });
    ok('「' + v + '」→ 填縫厚度 1.5、不提醒、說明寫原因', r.t === 1.5 && !r.warn && r.detail.includes(why), r);
  }
  for (const v of ['0.5~1', '0', '-1', 'abc']) {
    const r = await set({ icToHSK: v });
    ok('「' + v + '」→ 填縫厚度 1.5＋提醒（不猜、不算成 0）', r.t === 1.5 && r.warn.includes('「' + v + '」'), r);
  }
  const B1 = await set({ icToHSK: ' 1.2 mm ' }); ok('「1.2 mm」讀得懂', B1.t === 1.2 && !B1.warn, B1);
  const B2 = await set({ icToHSK: '0.8' }, { TIM_Model: null });
  ok('沒選型號 → k 用專案預設、t 用 IC 距離 HSK', B2.src === 'global' && B2.tSrc === 'ic' && B2.t === 0.8 && B2.k === await page.evaluate(() => G.K_Pad), B2);
  const B3 = await set({ icToHSK: '0.8' }, { TIM_Model: 'NoGap' }), B4 = await set({}, { TIM_Model: 'NoGap' });
  ok('型號缺填縫厚度：有 IC 距離 HSK → 照用型號的 k；沒有 → 專案預設＋提醒', B3.k === 8 && B3.t === 0.8 && !B3.warn && B4.src === 'global' && /填縫厚度/.test(B4.warn), { B3, B4 });
  const B5 = await set({ __raw: { OLD_NAME: { icToHSK: '0.9' } } }, { TIM_Model: 'CoolZorb-Ultra', _renamed_from: 'OLD NAME' });
  ok('規格還掛在舊名稱底下 → 找得到', B5.t === 0.9, B5);
  await set({}, { _renamed_from: null });

  console.log('\n[C] 不受影響的情況');
  const C1 = await set({ icToHSK: '1' }, { TIM_Type: 'None', TIM_Model: null });
  ok('None → R_TIM = 0', C1.rt === 0 && C1.src === 'none', C1);
  const C2 = await page.evaluate(() => { G.K_Pad2 = 5; G.t_Pad2 = 3; const r = window.__set({ icToHSK: '1' }, { TIM_Type: 'Pad2' }); delete G.K_Pad2; delete G.t_Pad2; return r; });
  ok('舊類型 Pad2 → 照舊用 t_Pad2', C2.t === 3 && C2.src === 'legacy', C2);
  const C3 = await page.evaluate(() => { setProjThermalSpecs({ '': { icToHSK: '9' }, undefined: { icToHSK: '9' } }); return resolveTim({ TIM_Type: 'Pad', TIM_Model: 'CoolZorb-Ultra' }, G).t; });
  ok('2R 另一面（沒有元件名稱）→ 型號庫的填縫厚度', C3 === 1.5, C3);

  console.log('\n[D] 畫面、匯出、3D');
  await set({ timType: 'Pad', icToHSK: '1' }, { TIM_Type: 'Pad', TIM_Model: 'CoolZorb-Ultra' });
  await page.evaluate(() => switchTab(0));
  const cell = () => page.evaluate(() => { const tr = [...document.querySelectorAll('#tab0 tr')].find(t => /ADMV48281/.test(t.textContent)); const n = tr && tr.querySelector('.tim-note');
    return n && { txt: n.textContent, warn: n.classList.contains('tim-note-warn'), over: n.scrollWidth - n.clientWidth }; });
  const d1 = await cell();
  ok('元件表寫 k=11.5 · t=1mm（t＝IC 距離 HSK），沒有溢出', d1 && /k=11\.5 · t=1mm/.test(d1.txt) && /型號 CoolZorb-Ultra（t＝IC 距離 HSK）/.test(d1.txt) && !d1.warn && d1.over <= 0, d1);
  if (process.env.SHOT) await page.screenshot({ path: process.env.SHOT });
  await set({ icToHSK: '0.5~1' }); const d2 = await cell();
  ok('看不懂的值 → 元件表琥珀色 ⚠', d2.warn && /⚠/.test(d2.txt), d2);
  await set({ timType: 'Pad', icToHSK: '1' });
  const d3 = await page.evaluate(() => { exportCompExcel('rf'); const a = window.__xlsx.sheets[0].aoa, i = a[0].indexOf('TIM 厚度(mm)／來源'); return { i, v: a.find(r => r.includes('ADMV48281'))[i] }; });
  ok('Excel 有 TIM 厚度與來源', d3.i > 0 && d3.v === '1（IC 距離 HSK）', d3);
  const d4 = await page.evaluate(() => build3dData().rows.find(r => r.name === 'ADMV48281').timT);
  ok('3D 的 TIM 厚度＝1', d4 === 1, d4);
  const d5 = await page.evaluate(async () => {
    window.pdfMake = { createPdf: dd => ({ download() { window.__dd = dd; } }) };
    try { await generatePDFReport(); } catch (e) { return String(e); }
    return JSON.stringify(window.__dd && window.__dd.content || window.__alerts).includes('CoolZorb-Ultra  t 1 IC');
  });
  ok('PDF 元件清單寫 t 1 IC', d5 === true, d5);

  console.log('\n[E] 切回分頁、複製專案');
  const e1 = await page.evaluate(() => { const T = []; const o = CompMerge.toast; CompMerge.toast = m => T.push(m);
    refreshThermalSpecs({ ADMV48281: { icToHSK: '2' } }); const a = calcResults.rows.find(x => x._cid === 'cBF').TIM_t;
    refreshThermalSpecs({ ADMV48281: { icToHSK: '2', note: 'x' } }); CompMerge.toast = o; return { T, a }; });
  ok('IC 距離 HSK 變了 → 重算並提示一次；只改備註不提示', e1.a === 2 && e1.T.length === 1 && /IC 距離 HSK/.test(e1.T[0]), e1);
  const e2 = await page.evaluate(async () => {
    window._ensureLockBeforeWrite = async () => true; const DB = {};
    dbAdapter.isReady = () => true; fbOk = true;
    dbAdapter.getDoc = async (c, id) => DB[id] || null; dbAdapter.getCollection = async c => c === 'projects' ? DB : {};
    dbAdapter.updateDoc = async (c, id, f) => { DB[id] = Object.assign({}, DB[id], typeof f === 'function' ? f(DB[id]) : f); };
    window.__alerts = []; document.getElementById('copyProjectName').value = 'GAP COPY'; await confirmCopyProject();
    return { al: window.__alerts, t: resolveTim(components.rf.find(x => x._cid === 'cBF'), G).t, spec: JSON.stringify(DB).includes('icToHSK') };
  });
  ok('複製專案 → 複本用型號庫 1.5、提示寫出 IC 距離 HSK 不跟著複製', e2.t === 1.5 && !e2.spec && e2.al.some(m => /「IC 距離 HSK」不會跟著複製/.test(m)), e2);

  ok('沒有未攔截的錯誤', errors.length === 0, errors.slice(0, 3));
  console.log('\n結果：' + pass + ' 通過、' + fail + ' 失敗');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
