/*
 * 基座擴散的 3D 熱分佈（FR2；viewer3dFr2.js）—— 需要 WebGL
 *   沒選＝基座只沿長度變（跟原本一樣）；選了＝熱源正下方有熱點：畫出來的顏色、游標提示／探針、色階範圍、剖面、元件逐顆的 Tc 都用工具解出來的那一份。
 *   THREE_DIR=<three@0.170.0 的本機副本> node tests/fr2-spread-3d.test.js   （python3 -m http.server 8123）
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const fs = require('fs'), path = require('path');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '', THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 1200) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= e;

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await browser.newPage({ viewport: { width: 1500, height: 900 } }), root = BASE.replace(/index\.html$/, '');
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
  const errors = [], shader = []; page.on('pageerror', e => errors.push(String(e))); page.on('console', m => { if (m.type() === 'error' && /shader|WebGL/i.test(m.text())) shader.push(m.text().slice(0, 300)); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0 && window.RRU3D, null, { timeout: 90000 });
  await page.evaluate(() => {
    setProjBand('FR2'); G.fr2_ant_manual = true; setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 }, {});
    components.rf = [{ _cid: 'bf', Component: 'BF IC', Type: 'BFIC', Qty: 32, 'Power(W)': 5, 'Height(mm)': 150, 'Limit(C)': 95, Limit_Ref: 'Tc', R_jc: 1.4, Board_Type: 'IC top', Pad_L: 11, Pad_W: 7, TIM_Type: 'Pad' }];
    components.digital = [{ _cid: 'cpu', Component: 'CPU', Type: 'CPU', Qty: 1, 'Power(W)': 30, 'Height(mm)': 80, 'Limit(C)': 105, Limit_Ref: 'Tj', R_jc: 0.2, Board_Type: 'IC top', Pad_L: 30, Pad_W: 30, TIM_Type: 'Putty' }]; components.pwr = [];
    window.set = o => { Object.entries(o).forEach(([k, v]) => { document.getElementById(k).value = v; }); recalc(); };
    set({ T_amb: 45, fr2_rf_L: 440, fr2_rf_W: 390, fr2_dg_L: 160, fr2_dg_W: 200, fr2_dg_x: 250, fr2_dg_z: 0, fr2_ant_L: 250, fr2_ant_W: 90, fr2_ant_dx: 0, fr2_ant_dz: 85, fr2_rear_spread: 'off' }); switchTab(3);
  });
  const ready = on => page.waitForFunction(on => { const V = window.RRU3DFR2, P = V && V.dbg.P(); return P && V.dbg.built() && P.pid !== 0 && !!P.rear.spread === on && V.dbg.LAY().inst.some(o => o.row.name === 'BF IC'); }, on, { timeout: 90000 });
  // 後殼單獨顯示、固定色階、從上方看；取基座內面兩點（同一個高度、離熱源近／遠）的畫面顏色
  const look = () => page.evaluate(async () => {
    const g = RRU3DFR2.dbg; g.modeSet('therm'); g.THV.range = { lo: 55, hi: 95 }; g.thermRecolor();
    const b = document.querySelector('.f3d [data-solo="rear"]'); if (b.getAttribute('aria-pressed') !== 'true') b.click();
    g.HIDE.comp = true; g.applyHide(); document.querySelector('.f3d .vc-f[data-std="top"]').click(); g.settle();
    await new Promise(r => setTimeout(r, 900));
    const L = g.LAY(), P = g.P(), x = 40, pt = z => g.screenOf(x, L.yCavR, z), W = P.lay.W, bf = L.inst.filter(o => o.row.name === 'BF IC'), zc = bf.reduce((s, o) => s + o.z, 0) / bf.length, r = calcResults.rows.find(r => r.Component === 'BF IC');
    const T = z => g.rootT('rear', x, z), rows = document.getElementById('f3d-lg-kv').innerText, tc = bf.map(o => g.compFaces(o).Ta), xc = bf.reduce((s, o) => s + o.x, 0) / bf.length;
    return { hot: pt(zc), cold: pt(W * 0.12), Th: T(zc), Tc: T(W * 0.12), tcMax: Math.max(...tc), tcMin: Math.min(...tc), Tc0: r.Tc, sp: r.Spread, ch: r.SpreadCh, parts: g.thermParts().filter(q => /^r/.test(q.k)), max: g.thermMax().find(q => q.k === 'rbase'),
      shift: Math.max(...bf.map(o => o.x)) - P.g.Btm - r['Height(mm)'], zc, xc, off: P.rear.THB, probe: g.thermEval({ k: 'base', part: 'rear', p: [xc, L.yCavR, zc], x: xc, y: L.yCavR, z: zc }) };
  });
  const px = async p => { const b = await page.screenshot({ clip: { x: Math.round(p.x) - 1, y: Math.round(p.y) - 1, width: 3, height: 3 } });
    return page.evaluate(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 3; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(1, 1, 1, 1).data].slice(0, 3); }, b.toString('base64')); };
  const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

  console.log('\n[A] 不計擴散：基座只沿長度變');
  await ready(false); const A = await look(), a1 = await px(A.hot), a2 = await px(A.cold);
  ok('同一個高度、左右兩點溫度與顏色一樣', near(A.Th, A.Tc, 1e-9) && dist(a1, a2) < 8, [A.Th, A.Tc, a1, a2]);

  console.log('\n[B] 鋁板 K 200：熱源那一側熱');
  await page.evaluate(() => set({ fr2_rear_spread: 'al' })); await ready(true); const B = await look(), b1 = await px(B.hot), b2 = await px(B.cold);
  console.log('     靠近熱源 ' + B.Th.toFixed(1) + '／遠 ' + B.Tc.toFixed(1) + ' °C；顏色 ' + b1 + '／' + b2 + '；最熱的 BF IC Tc ' + B.tcMax.toFixed(2) + '（工具 ' + B.Tc0.toFixed(2) + '）');
  ok('溫度與畫出來的顏色都分得出左右', B.Th - B.Tc > 2 && dist(b1, b2) > 25, [B.Th, B.Tc, b1, b2]);
  ok('最熱的那一顆不超過工具的 Tc（高度差照 Slope）、其他顆比較低', B.tcMax <= B.Tc0 + Math.max(0, B.shift) * 0.03 + 1e-6 && B.tcMax > B.Tc0 - 3 && B.tcMin < B.tcMax - 1, [B.tcMax, B.tcMin, B.Tc0, B.shift]);
  ok('色階範圍、最高溫標記：後殼基板的最高溫在熱源附近（不是頂端中央）', near(B.max.T, B.parts[0].max, 1e-6) && /擴散/.test(B.max.sub) && Math.abs(B.max.pos.z - B.zc) < 45 && A.max.pos.x > B.max.pos.x && /頂端/.test(A.max.sub), [B.max, B.zc, A.max]);
  ok('一列的擴散溫差＝逐顆裡最大的那一顆', near(Math.max(...B.ch), B.sp, 1e-9) && B.ch.length === 32, [B.sp, B.ch]);

  console.log('\n[C] 剖面、切回不計');
  const C = await page.evaluate(async () => { const g = RRU3DFR2.dbg; g.HIDE.comp = false; g.applyHide(); document.querySelector('.f3d #f3d-t-sec').click(); await new Promise(r => setTimeout(r, 900)); const u = g.capT().alR && g.capT().alR.userData.cap, n = u && u.spMap.value.image.width; document.querySelector('.f3d #f3d-t-sec').click(); return { n, nx: g.P().rear.spread.nx }; });
  ok('剖面的切面用同一張擴散貼圖', C.n === C.nx && C.n > 10, C);
  await page.waitForTimeout(200); await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/fr2-spread-3d.png' });
  await page.evaluate(() => set({ fr2_rear_spread: 'off' })); await ready(false); const D = await look(), d1 = await px(D.hot), d2 = await px(D.cold);
  ok('切回「不計擴散」→ 回到只沿長度變（貼圖有放掉）', near(D.Th, D.Tc, 1e-9) && dist(d1, d2) < 8 && near(D.Th, A.Th, 1e-9), [D.Th, A.Th, d1, d2]);
  ok('沒有未捕捉的錯誤、著色器編譯正常', errors.length === 0 && shader.length === 0, [errors, shader]);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
