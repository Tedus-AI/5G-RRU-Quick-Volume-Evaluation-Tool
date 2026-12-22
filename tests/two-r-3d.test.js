/*
 * 2R（兩條熱路徑）的 3D 熱分佈與游標提示：FR1（viewer3d.js）、FR2（viewer3dFr2.js）—— 需要 WebGL
 *   元件底下的板子溫度（Tpcb）、另一面的外殼溫度（Tc2）、TIM 兩面溫度（走主路徑的瓦數）都要用工具 2R 的結果，不是單一路徑的估計。
 *   THREE_DIR=<three@0.170.0 的本機副本> node tests/two-r-3d.test.js   （npx http-server . -p 8123 -c-1）
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const fs = require('fs'), path = require('path');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '', THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 1500) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 0.02);

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } }), root = BASE.replace(/index\.html$/, '');
  await page.route('**', r => {
    const u = r.request().url(), m = u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/(build|examples\/jsm)\/(.+)$/);
    if (m && THREE_DIR) return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(THREE_DIR, m[1] === 'build' ? 'build' : 'jsm', m[2])) });
    return m || u.startsWith(root) ? r.continue() : r.abort();
  });
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0 && window.TwoR && window.RRU3D, null, { timeout: 90000 });

  for (const band of ['FR2', 'FR1']) {
    console.log('\n[' + band + ']');
    await page.evaluate(band => {
      const rth = [{ type: 'JC_top', value: 6 }, { type: 'JC_bot', value: 0.5 }];
      setProjBand(band);
      setProjThermalSpecs({ BF_IC: { heatSourceSize: '8*8', heatSourceHeight: '1', epadSize: '6*6', via: { fill: 'epoxy' }, path2: 'air' }, CPU: { heatSourceSize: '30*30', heatSourceHeight: '3', epadSize: '20*20', via: { fill: 'epoxy' }, path2: band === 'FR2' ? 'tim' : 'air', path2Tim: 'Pad' } });
      setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 }, { RF: 35, Digital: 35 });
      components.rf = [{ _cid: 'bf', Component: 'BF IC', Type: 'BFIC', Qty: 24, 'Power(W)': 3, 'Height(mm)': 150, 'Limit(C)': 105, Limit_Ref: 'Tj', R_jc: 6, Board_Type: 'IC top', Pad_L: 8, Pad_W: 8, TIM_Type: 'Putty', TV_Qty: 40, TV_ID_mil: 10, Rth: rth }];
      components.digital = [{ _cid: 'cpu', Component: 'CPU', Type: 'CPU', Qty: 1, 'Power(W)': 30, 'Height(mm)': 80, 'Limit(C)': 105, Limit_Ref: 'Tj', R_jc: 0.6, Board_Type: 'IC top', Pad_L: 30, Pad_W: 30, TIM_Type: 'Putty', TV_Qty: 200, TV_ID_mil: 10, Rth: [{ type: 'JC_top', value: 0.6 }, { type: 'JC_bot', value: 0.4 }] }];
      components.pwr = [];
      recalc(); switchTab(0); switchTab(3);
    }, band);
    await page.waitForFunction(b => { const V = b === 'FR2' ? window.RRU3DFR2 : window.RRU3D; return V && V.dbg.P() && V.dbg.LAY() && V.dbg.LAY().inst && V.dbg.LAY().inst.some(o => o.row.name === 'BF IC'); }, band, { timeout: 90000 });
    const D = await page.evaluate(b => {
      const g = (b === 'FR2' ? RRU3DFR2 : RRU3D).dbg; g.modeSet('therm');
      const one = n => { const o = g.LAY().inst.find(o => o.row.name === n), r = calcResults.rows.find(r => r.Component === n), f = g.compFaces(o), t = g.timFaces(o), x = r.r2;
        return { on: x && x.on, warn: x && x.warn, to: x && x.to, q: x && x.q, Pm: r.P_main, P: r['Power(W)'], Tj: r.Tj, Tc: r.Tc, dF: f.Tb - f.Ta, dTc2: o.row.r2.Tc2 - r.Tc, Tc2: o.row.r2.Tc2, want2: r.Tj - x.q * x.theta, tim: t.Tb - t.Ta, timWant: r.P_main * r.R_TIM, txt: o.row.r2.txt, Tpcb: o.row.r2.Tpcb }; };
      const mx = g.tf(); return { bf: one('BF IC'), cpu: one('CPU'), tf: !!mx, wins: calcResults.blocked };
    }, band);
    ok('BF IC、CPU 都照 2R 算', D.bf.on && D.cpu.on && D.cpu.to === (band === 'FR2' ? 'tim' : 'air'), D);
    ok('另一面的溫度＝Tj − 另一面瓦數 × θJC（不是 ≈Tj）', near(D.bf.Tc2, D.bf.want2) && near(D.bf.dF, D.bf.dTc2) && near(D.cpu.Tc2, D.cpu.want2), D.bf);
    ok('TIM 兩面的溫差＝走主路徑的瓦數 × R_TIM', near(D.bf.tim, D.bf.timWant) && near(D.cpu.tim, D.cpu.timWant), [D.bf, D.cpu]);
    ok('元件底下的板子比 Tj 低、熱場算得出來；提示寫出兩條路徑', D.tf && D.bf.Tpcb < D.bf.Tj && D.bf.txt.length > 5, [D.bf.Tpcb, D.bf.Tj, D.bf.txt]);
    await page.waitForTimeout(1500);
    await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/two-r-3d-' + band + '.png' });
  }
  ok('沒有未捕捉的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
