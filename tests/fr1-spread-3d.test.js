/*
 * FR1 基座擴散的 3D 熱分佈（viewer3d.js）—— 需要 WebGL
 *   沒選＝基板只沿長度變（跟原本一樣）；選了＝熱源正下方有熱點：畫出來的顏色、探針、色階範圍、最高溫標記、剖面、TIM、元件逐顆的 Tc 都用工具解出來的那一份；
 *   計算用的熱源位置跟 3D 的預設排法一致；在 3D 橫向移動會重算。
 *   THREE_DIR=<three@0.170.0 的本機副本> node tests/fr1-spread-3d.test.js   （python3 -m http.server 8123）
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
  await page.evaluate(() => { window.set = v => { document.getElementById('base_spread').value = v; recalc(); }; set('off'); switchTab(3); });
  const ready = on => page.waitForFunction(on => { const P = RRU3D.dbg.P(); return P && !!P.spread === on && RRU3D.dbg.LAY() && RRU3D.dbg.LAY().inst.length > 5; }, on, { timeout: 90000 });
  // 只看 HSK、從 PCB 那一面看；同一個高度取 PA 正下方與兩路中間 → 量畫出來的顏色
  const look = () => page.evaluate(async () => {
    const g = RRU3D.dbg; g.modeSet('therm'); g.THV.range = { lo: 88, hi: 116 }; g.thermRecolor(); if (g.state.solo === null) document.querySelector('.r3d [data-solo="hsk"]').click();
    document.getElementById('r3d-cv').scrollIntoView(); document.querySelector('.r3d .vc-cross [data-std="bottom"]').click(); await new Promise(r => setTimeout(r, 1600));
    const L = g.LAY(), P = g.P(), pa = L.inst.filter(o => o.row.name === 'Final PA'), r = calcResults.rows.find(r => r.Component === 'Final PA'), row = calcResults.rows;
    const tc = pa.map(o => g.compFaces(o).Ta), H = calcResults.spread && calcResults.spread.on ? fr1HeatSrc(row, G).src.filter(s => s.i >= 0) : [];
    const pos = H.map(s => [row[s.i].Component, s.x, s.z]), lay = L.inst.map(o => [o.row.name, o.x, o.z]);
    const base = g.scene.getObjectByName('hsk'), pt = (x, z) => { base.updateWorldMatrix(true, false); const v = base.localToWorld(g.camera.position.clone().set(x, L.D, z)).project(g.acam()), c = document.getElementById('r3d-cv').getBoundingClientRect(); return { x: c.left + (v.x + 1) / 2 * c.width, y: c.top + (1 - v.y) / 2 * c.height }; };
    return { T: [g.rootT(pa[1].x, pa[1].z), g.rootT(pa[1].x), g.rootT(60, 136), g.rootT(60)], tip: [g.finT(pa[1].x, P.r.FH, 0, pa[1].z), g.finT(pa[1].x, P.r.FH)], tc, Tc0: r.Tc, sp: r.Spread, ch: r.SpreadCh, tim: pa.map(o => g.timFaces(o).Ta),
      pos, lay, parts: Object.fromEntries(g.thermParts().map(q => [q.k, [q.min, q.max]])), max: g.thermMax().find(q => q.k === 'base'), paX: pa[0].x, paZ: pa.map(o => o.z),
      probe: g.thermEval({ k: 'base', part: 'hsk', p: [pa[1].x, L.yTop, pa[1].z] }), map: g.SP_U.spMap.value.image.width, pcb: g.tfFix().filter(f => f.o.row.name === 'Final PA').map(f => f.T), tb: P.r.T_base,
      px: { hot: pt(pa[1].x, pa[1].z + 26) } };
  });
  const px = async p => { const b = await page.screenshot({ clip: { x: Math.round(p.x) - 1, y: Math.round(p.y) - 1, width: 3, height: 3 } });
    return page.evaluate(async s => { const i = new Image(); i.src = 'data:image/png;base64,' + s; await i.decode(); const c = document.createElement('canvas'); c.width = c.height = 3; const x = c.getContext('2d'); x.drawImage(i, 0, 0); return [...x.getImageData(1, 1, 1, 1).data].slice(0, 3); }, b.toString('base64')); };
  const dist = (a, b) => Math.hypot(...a.map((v, i) => v - b[i]));

  console.log('\n[A] 不計擴散：基板只沿長度變');
  await ready(false); const A = await look();
  ok('同一個高度左右溫度一樣；最高溫在頂端中央；貼圖是空的', A.T[0] === A.T[1] && A.T[2] === A.T[3] && /頂端/.test(A.max.sub) && A.map === 1, [A.T, A.max, A.map]);
  const a1 = await px(A.px.hot);

  console.log('\n[B] 鋁板 K 200：PA 正下方熱');
  await page.evaluate(() => set('al')); await ready(true); const B = await look(), b1 = await px(B.px.hot);
  console.log('     PA 下方基板 ' + B.T[0].toFixed(1) + '（原本 ' + B.T[1].toFixed(1) + '）；顏色 ' + a1 + ' → ' + b1 + '；最熱 PA Tc ' + Math.max(...B.tc).toFixed(3) + '／工具 ' + B.Tc0.toFixed(3));
  ok('PA 下方的基板變熱、離熱源遠的地方當平均（不會變冷）', B.T[0] - B.T[1] > 8 && B.T[2] === B.T[3], B.T);
  ok('畫出來的顏色真的變了', dist(a1, b1) > 25, [a1, b1]);
  ok('最熱的那一顆 PA＝工具的 Tc、四顆各自不同；TIM、PCB 底下的溫度一起跟著', near(Math.max(...B.tc), B.Tc0, 1e-6) && new Set(B.tc.map(v => v.toFixed(3))).size > 1 && near(Math.max(...B.tim) - Math.max(...A.tim), B.sp, 1e-6) && near(Math.max(...B.pcb), B.Tc0, 1e-6), [B.tc, B.Tc0, B.tim, B.pcb]);
  ok('計算用的熱源位置跟 3D 的預設排法一致（SFP 跟著光口，不比）', B.pos.length > 10 && B.pos.filter(p => p[0] !== 'SFP').every(p => B.lay.some(q => q[0] === p[0] && near(q[1], p[1], 1.01) && near(q[2], p[2], 0.51))), B.pos.filter(p => p[0] !== 'SFP' && !B.lay.some(q => q[0] === p[0] && near(q[1], p[1], 1.01) && near(q[2], p[2], 0.51))));
  ok('色階、最高溫標記、探針：最熱的在 PA 附近，三邊同一個數字', near(B.max.T, B.parts.base[1], 1e-6) && /擴散/.test(B.max.sub) && B.max.pos.x < A.max.pos.x && Math.min(...B.paZ.map(z => Math.abs(z - B.max.pos.z))) < 20 && /基座擴散/.test(B.probe.sub) && near(B.probe.T, B.T[0], 1e-9), [B.max, B.parts.base, B.probe]);
  ok('鰭片往鰭尖衰減（鰭尖的熱點比基板小）', B.tip[0] - B.tip[1] > 3 && B.tip[0] - B.tip[1] < B.T[0] - B.T[1], [B.tip, B.T]);

  console.log('\n[C] 剖面、在 3D 移動');
  const C = await page.evaluate(async () => { const g = RRU3D.dbg; document.getElementById('r3d-t-sec').click(); await new Promise(r => setTimeout(r, 900)); const u = g.capT().al && g.capT().al.userData.cap, n = u && u.spMap.value.image.width; document.getElementById('r3d-t-sec').click(); return { n, nx: g.P().spread.nx }; });
  ok('剖面的切面用同一張擴散貼圖', C.n === C.nx && C.n > 10, C);
  await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/fr1-spread-3d.png' });
  const M = await page.evaluate(async () => { const g = RRU3D.dbg, s0 = calcResults.rows[0].Spread, l0 = calcResults.spread.loose.length; g.ed().posW['Final PA'] = [60, 95, 130, 165]; g.ed().posW['CPU (FPGA)'] = [40]; g.saveEdit(); await new Promise(r => setTimeout(r, 1500));
    const pa = g.LAY().inst.filter(o => o.row.name === 'Final PA'); return { s0, s1: calcResults.rows[0].Spread, l0, l1: calcResults.spread.loose.length, posW: layout3d.posW, same: g.P().spread.T === calcResults.spread.T, tc: Math.max(...pa.map(o => g.compFaces(o).Ta)), Tc: calcResults.rows[0].Tc }; });
  ok('在 3D 橫向移動 PA（靠在一起）→ 馬上重算、更熱；擺過的元件不再列在「還沒擺」', M.s1 > M.s0 + 1 && M.l1 === M.l0 - 1 && near(M.tc, M.Tc, 1e-6), M);
  await page.evaluate(() => { layout3d = null; set('off'); }); await ready(false); const D = await look();
  ok('切回「不計擴散」→ 回到只沿長度變（貼圖有放掉）', D.T[0] === D.T[1] && D.map === 1 && near(D.T[0], A.T[0], 1e-9), [D.T, A.T, D.map]);
  ok('沒有未捕捉的錯誤、著色器編譯正常', errors.length === 0 && shader.length === 0, [errors, shader]);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
