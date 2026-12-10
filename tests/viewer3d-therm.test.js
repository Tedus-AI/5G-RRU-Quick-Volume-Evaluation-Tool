/**
 * 3D 檢視器：整機熱分佈（估）—— headless 驗證（需要 WebGL＋three.js，同 viewer3d.test.js）
 *
 * 使用者要求（2026-12）：熱分佈原本只有散熱器（下座：基板、牆、鰭片）有顏色，PCB、屏蔽罩、濾波器是灰色
 * （不在工具的 1D 熱阻鏈上）。改成整機都有：以工具算好的元件 Tc／Tj 與基板溫度當邊界，做三層平面熱傳導
 * （PCB／屏蔽罩頂板／濾波器）的估計，只用來上色與游標提示，不改任何計算結果。
 *
 * 執行：CHROMIUM_PATH=... THREE_DIR=<three@0.170.0> TEST_URL=http://127.0.0.1:8123/index.html node tests/viewer3d-therm.test.js
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '';
const THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } };

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const root = BASE.replace(/index\.html$/, '');
  await page.route('**', r => {
    const u = r.request().url(), m = u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/(build|examples\/jsm)\/(.+)$/);
    if (m && THREE_DIR) return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(THREE_DIR, m[1] === 'build' ? 'build' : 'jsm', m[2])) });
    if (m || u.startsWith(root)) return r.continue();
    return r.abort();
  });
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  page.on('console', m => { if (m.type() === 'warning' && /熱分佈/.test(m.text())) errors.push(m.text()); });
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0);
  await page.waitForFunction(() => !!window.RRU3D, null, { timeout: 90000 });
  await page.evaluate(() => switchTab(3));
  await page.waitForFunction(() => window.RRU3D.dbg.P() && window.RRU3D.dbg.LAY() && !document.getElementById('tab3-3d').hidden, null, { timeout: 60000 });
  const frames = async n => { const f0 = await page.evaluate(() => RRU3D.dbg.frames()); await page.waitForFunction(([f, n]) => RRU3D.dbg.frames() >= f + n, [f0, n], { timeout: 60000 }); };
  const settle = async () => { await page.waitForFunction(() => !RRU3D.dbg.busy(), null, { timeout: 60000 }); await frames(2); };
  await frames(3);

  // 三個部件（PCB／屏蔽罩／濾波器）底下每一個網格的材質：熱場材質（tfm）、元件分級色、TIM／孔、其他（灰）
  const mats = () => page.evaluate(() => {
    const sc = RRU3D.dbg.scene, out = { tf: 0, comp: 0, keep: 0, grey: 0, layers: {}, greyKinds: [], hskFinVC: null, real: 0, all: 0 };
    let rru = null; sc.traverse(o => { if (!rru && o.isGroup && o.children.some(c => c.name === 'pcb') && o.children.some(c => c.name === 'hsk')) rru = o; });
    rru.children.forEach(part => {
      if (!['pcb', 'shield', 'filter', 'hsk'].includes(part.name)) return;
      part.traverse(o => {
        if (!o.isMesh || o.userData.secHelper) return;
        const k = o.userData.kind, m = o.material;
        if (part.name === 'hsk') { if (k === 'fin' && out.hskFinVC === null) out.hskFinVC = !!(m && m.vertexColors); return; }
        out.all++; if (m === o.userData.mat) out.real++;
        if (k === 'comp' || k === 'ghost') out.comp++;
        else if (k === 'tim' || k === 'hole') out.keep++;
        else if (m && m.userData && m.userData.tfm) { out.tf++; out.layers[part.name + ':' + m.userData.layer] = (out.layers[part.name + ':' + m.userData.layer] || 0) + 1; }
        else { out.grey++; if (out.greyKinds.length < 8) out.greyKinds.push(part.name + ':' + k); }
      });
    });
    return out;
  });

  console.log('\n[A] 寫實模式：不算熱場');
  ok('一開始沒有熱場（只在熱分佈模式才算）', await page.evaluate(() => RRU3D.dbg.tf() === null));

  console.log('\n[B] 熱分佈：PCB、屏蔽罩、濾波器都換成熱場材質（不再是灰色）');
  await page.click('#tab3 [data-mode="therm"]'); await settle();
  const F = await page.evaluate(() => { const F = RRU3D.dbg.tf(); return F && { seq: F.seq, cur: RRU3D.dbg.tfSeq(), nx: F.nx, nz: F.nz, it: F.it, res: F.res, ms: F.ms, st: F.st, Qf: F.Qf, nFix: F.nFix, shd: F.shd, tex: F.tex.map(t => !!t) }; });
  ok('熱場算出來了、跟目前的模型同一版', !!F && F.seq === F.cur, F && { seq: F.seq, cur: F.cur });
  ok('三層都有（PCB／屏蔽罩／濾波器）', !!F && F.tex.every(Boolean) && F.st.every(Boolean), F && F.tex);
  ok('有收斂（相對殘差 ≤ 容許值）', !!F && F.res <= (await page.evaluate(() => RRU3D.dbg.TFP.tol)) * 1.0001, F && F.res);
  ok('算得夠快（< 1.5 s，軟體繪圖的 headless 也算）', !!F && F.ms < 1500, F && F.ms);
  let M = await mats();
  ok('PCB／屏蔽罩／濾波器的網格都用熱場材質（沒有灰色）', M.tf > 20 && M.grey === 0, M);
  ok('每一層對到自己的部件（pcb→0、shield→1、filter→2）', Object.keys(M.layers).every(k => ({ 'pcb:0': 1, 'shield:1': 1, 'filter:2': 1 })[k]) && Object.keys(M.layers).length === 3, M.layers);
  ok('元件照舊用裕度分級色', M.comp > 0, M.comp);
  ok('鰭片照舊用頂點色（工具的計算）', M.hskFinVC === true, M.hskFinVC);

  console.log('\n[C] 熱場的數值：邊界＝工具的溫度');
  const V = await page.evaluate(() => {
    const D = RRU3D.dbg, P = D.P(), g = P.g, F = D.tf(), fx = D.tfFix(), out = {};
    out.fixMax = Math.max(...fx.map(f => f.T)); out.fixN = fx.length;
    // 元件中心所在那一格（格子中心取值；比一格小的元件用雙線性內插會跟旁邊的格子平均掉）
    const cc = (v, d) => (Math.floor(v / d) + 0.5) * d;
    out.centers = fx.map(f => ({ n: f.o.row.name, T: f.T, at: D.tfAt(0, cc(f.o.x, F.dx), cc(f.o.z, F.dz)) }));
    out.rootLo = D.rootT(g.Btm); out.rootHi = D.rootT(g.Btm + g.L_pcb);
    out.range = D.tfRange(); out.tip = D.finT(0, P.r.FH);
    out.rowsW = P.rows.filter(r => r.W > 0 && isFinite(r.Tc)).length;
    // 跟收斂到很嚴的解比：差不到 0.3 K（顏色看不出來）
    const T = D.TFP, tol0 = T.tol; T.tol = 1e-10; const R = D.thermField(); T.tol = tol0;
    let e = 0; for (let l = 0; l < 3; l++) for (let c = 0; c < R.V[l].length; c++) e = Math.max(e, Math.abs(R.V[l][c] - F.V[l][c]));
    out.err = e; R.tex.forEach(t => t && t.dispose());
    out.st = F.st;
    return out;
  });
  ok('每一顆發熱元件都是固定溫度（' + V.fixN + ' 顆）', V.fixN > 0 && V.fixN >= V.rowsW, { fixN: V.fixN, rowsW: V.rowsW });
  const offc = V.centers.filter(c => !(c.at >= c.T - 0.5));
  ok('元件中心那一格的 PCB 溫度 ≥ 工具算的邊界溫度（重疊時取高的）', offc.length === 0, offc.slice(0, 5));
  ok('PCB 最高＝固定溫度最高的那顆（最大值原理）', Math.abs(V.st[0].max - V.fixMax) < 0.01, { max: V.st[0].max, fixMax: V.fixMax });
  ok('PCB 最低不低於基板最冷端、離它不遠（板背貼基板）', V.st[0].min >= V.rootLo - 0.01 && V.st[0].min < V.rootLo + 5, { min: V.st[0].min, rootLo: V.rootLo });
  ok('屏蔽罩在基板與 PCB 最高之間', V.st[1].min >= V.rootLo - 0.01 && V.st[1].max <= V.fixMax, V.st[1]);
  ok('濾波器比基板最冷端熱（自己的損耗＋從 PCB 來的熱）', V.st[2].min >= V.rootLo - 0.01, V.st[2]);
  ok('跟收斂到很嚴的解差 < 0.3 K', V.err < 0.3, V.err);
  ok('色階下限＝最冷的鰭尖（取整）、上限＝最熱的元件邊界', V.range[0] === Math.floor(Math.min(V.tip, V.rootLo)) && Math.abs(V.range[1] - Math.max(V.fixMax, V.rootHi)) < 1e-6, { range: V.range, tip: V.tip, fixMax: V.fixMax });

  console.log('\n[D] 圖例：整機、各部件的範圍、說明');
  const lg = await page.evaluate(() => {
    const q = s => document.querySelector('#tab3 ' + s);
    return { h3: q('#r3d-legend h3').textContent, kv: q('#r3d-lg-kv').textContent, note: q('#r3d-lg-note').textContent, help: q('#r3d-lg-help').textContent,
      helpBtn: !!q('#r3d-legend .hlp[data-hfor="r3d-lg-help"]'), est: [...document.querySelectorAll('#tab3 #r3d-lg-kv dt.est')].map(e => e.textContent),
      pcbMk: !!q('#r3d-lg-bar .lg-mk.pcb'), ticks: q('#r3d-lg-ticks').textContent, legend: document.body.innerHTML.includes('灰色＝不在計算模型內') };
  });
  ok('標題寫「整機」', /整機/.test(lg.h3), lg.h3);
  ok('列出 PCB、屏蔽罩、濾波器的估計範圍（斜體＝估計）', lg.est.join('|') === 'PCB（估）|屏蔽罩（估）|濾波器（估）', lg.est);
  ok('不再寫「灰色＝不在計算模型內」', !lg.legend);
  ok('色條上標 PCB 最高', lg.pcbMk);
  ok('色階下限從最冷的鰭尖起算（不是環溫）', lg.ticks.startsWith(String(V.range[0])), lg.ticks);
  ok('說明鈕＋說明寫出邊界與偏保守的地方', lg.helpBtn && /Tc/.test(lg.help) && /濾波器外側不散熱/.test(lg.help) && /不改任何計算結果/.test(lg.help), lg.help.slice(0, 120));
  await page.hover('#tab3 #r3d-legend .hlp'); await page.waitForTimeout(200);
  const bub = await page.evaluate(() => { const b = document.querySelector('#tab3 #r3d-hbub'); return { hidden: b.hidden, txt: b.textContent.slice(0, 60) }; });
  ok('說明鈕：游標移過去顯示泡泡', !bub.hidden && /工具的計算/.test(bub.txt), bub);
  await page.mouse.move(5, 5);

  console.log('\n[E] 假設分頁 ⑧');
  await page.click('#r3d-tab-asm'); await settle();
  const asm = await page.evaluate(() => { const s = document.querySelector('#tab3 #r3d-a-therm-s'); return s && s.textContent; });
  ok('⑧ 寫出 PCB／屏蔽罩／濾波器的範圍', !!asm && /PCB/.test(asm) && /濾波器/.test(asm) && /不影響計算/.test(asm), asm);
  await page.click('#r3d-tab-comp'); await settle();

  console.log('\n[F] 游標提示（拆機攤開）：PCB、屏蔽罩、濾波器寫出估計溫度，鰭片寫工具的計算');
  await page.click('#tab3 [data-state="flat"]'); await settle();
  const hoverPart = async (part, want) => {
    const pts = await page.evaluate(name => {
      const sc = RRU3D.dbg.scene, cam = RRU3D.dbg.camera, cv = document.querySelector('#tab3 #r3d-cv').getBoundingClientRect();
      let rru = null; sc.traverse(o => { if (!rru && o.isGroup && o.children.some(c => c.name === 'pcb') && o.children.some(c => c.name === 'hsk')) rru = o; });
      const p = rru.children.find(c => c.name === name); p.updateMatrixWorld(true);
      let bb = null; p.traverse(o => { if (o.isMesh && o.geometry && !o.userData.secHelper) { o.geometry.computeBoundingBox(); const b = o.geometry.boundingBox.clone().applyMatrix4(o.matrixWorld); bb = bb ? bb.union(b) : b; } });
      const c = [], v = bb.min.clone();
      for (const x of [bb.min.x, bb.max.x]) for (const y of [bb.min.y, bb.max.y]) for (const z of [bb.min.z, bb.max.z]) { v.set(x, y, z).project(cam); c.push([(v.x + 1) / 2 * cv.width + cv.left, (1 - v.y) / 2 * cv.height + cv.top]); }
      const x0 = Math.min(...c.map(q => q[0])), x1 = Math.max(...c.map(q => q[0])), y0 = Math.min(...c.map(q => q[1])), y1 = Math.max(...c.map(q => q[1])), out = [];
      for (let i = 1; i < 8; i++) for (let j = 1; j < 8; j++) out.push([x0 + (x1 - x0) * i / 8, y0 + (y1 - y0) * j / 8]);
      return out.sort((a, b) => Math.hypot(a[0] - (x0 + x1) / 2, a[1] - (y0 + y1) / 2) - Math.hypot(b[0] - (x0 + x1) / 2, b[1] - (y0 + y1) / 2));
    }, part);
    for (const [x, y] of pts) {
      await page.mouse.move(x, y); await frames(2);
      const t = await page.evaluate(() => { const e = document.querySelector('#tab3 #r3d-tip'); return e.hidden ? '' : e.textContent; });
      if (want.test(t)) return t;
    }
    return null;
  };
  let t = await hoverPart('pcb', /PCB.*估計.*溫度/);
  ok('PCB：寫「熱分佈 · 估計」與溫度、位置', !!t && /°C/.test(t) && /距底端/.test(t), t);
  t = await hoverPart('filter', /腔體濾波器.*估計.*溫度/);
  ok('濾波器：寫估計溫度', !!t && /°C/.test(t), t);
  t = await hoverPart('shield', /溫度（估）/);
  ok('屏蔽罩：格子資料＋估計溫度', !!t && /°C/.test(t), t);
  t = await hoverPart('hsk', /(鰭片|散熱器).*工具的計算/);
  ok('散熱器／鰭片：寫「工具的計算」', !!t, t);
  await page.mouse.move(5, 5);

  console.log('\n[G] 重建（改參數重算）：熱場跟著重算、不多編著色器、不多佔貼圖');
  const mem0 = await page.evaluate(() => RRU3D.dbg.mem());
  const seq0 = await page.evaluate(() => RRU3D.dbg.tf().seq);
  for (let i = 0; i < 3; i++) { await page.evaluate(() => RRU3D.dbg.rebuild()); await settle(); }
  const mem1 = await page.evaluate(() => RRU3D.dbg.mem());
  const seq1 = await page.evaluate(() => ({ s: RRU3D.dbg.tf() && RRU3D.dbg.tf().seq, cur: RRU3D.dbg.tfSeq() }));
  ok('重建後熱場是新的一版', seq1.s === seq1.cur && seq1.s > seq0, { seq0, seq1 });
  ok('著色器程式沒有增加（熱場材質共用同一支程式）', JSON.stringify(mem1.programs) === JSON.stringify(mem0.programs), { before: mem0.programs, after: mem1.programs });
  ok('貼圖數沒有增加（舊的熱場貼圖放掉）', mem1.textures <= mem0.textures, { before: mem0.textures, after: mem1.textures });
  M = await mats();
  ok('重建後照樣全部上色', M.tf > 20 && M.grey === 0, M);

  console.log('\n[H] 改元件相對高度 → 邊界溫度跟著變');
  const h0 = await page.evaluate(() => ({ max: RRU3D.dbg.tf().st[0].max, T: RRU3D.dbg.tfFix().map(f => f.T) }));
  await page.evaluate(() => { const c = components.rf.find(r => /final/i.test(r.Component)) || components.rf[0]; c['Height(mm)'] = (+c['Height(mm)'] || 0) + 60; recalc(); });
  await page.waitForFunction(s => RRU3D.dbg.tf() && RRU3D.dbg.tf().seq !== s, seq1.s, { timeout: 60000 }).catch(() => {});
  await settle();
  const h1 = await page.evaluate(() => ({ max: RRU3D.dbg.tf().st[0].max, T: RRU3D.dbg.tfFix().map(f => f.T), seq: RRU3D.dbg.tf().seq, cur: RRU3D.dbg.tfSeq() }));
  ok('重算後熱場跟上（同一版）', h1.seq === h1.cur, h1);
  ok('元件邊界溫度變了', JSON.stringify(h0.T) !== JSON.stringify(h1.T), { before: h0.T.slice(0, 4), after: h1.T.slice(0, 4) });

  console.log('\n[I] 屏蔽罩隱藏：只剩 PCB 與濾波器兩層');
  await page.click('#r3d-tab-shd'); await settle();
  await page.click('#tab3 [data-shon="0"]'); await settle();
  const ns = await page.evaluate(() => { const F = RRU3D.dbg.tf(); return { shd: F.shd, st1: F.st[1], kv: document.querySelector('#tab3 #r3d-lg-kv').textContent, help: document.querySelector('#tab3 #r3d-lg-help').textContent }; });
  ok('沒有屏蔽罩那一層', ns.shd === false && ns.st1 === null, ns);
  ok('圖例不列屏蔽罩、說明改寫 PCB↔濾波器', !/屏蔽罩（估）/.test(ns.kv) && /沒有屏蔽罩/.test(ns.help), ns.kv);
  M = await mats();
  ok('PCB 與濾波器照樣上色', M.tf > 10 && M.grey === 0, M);
  await page.click('#tab3 [data-shon="1"]'); await settle();
  await page.click('#r3d-tab-comp'); await settle();

  console.log('\n[J] 報告用的 3D 圖（寫實）不改目前的熱分佈');
  const snap = await page.evaluate(async () => { const u = await RRU3D.snapshot(400, 260); return typeof u === 'string' && u.startsWith('data:image'); });
  ok('snapshot 出得來', snap);
  await settle();
  M = await mats();
  ok('拍完還是熱分佈、全部上色', (await page.evaluate(() => RRU3D.dbg.state.mode)) === 'therm' && M.tf > 20 && M.grey === 0, M);

  console.log('\n[K] 切回寫實：材質全部還原');
  await page.click('#tab3 [data-mode="real"]'); await settle();
  M = await mats();
  ok('沒有熱場材質，每一個網格都回到原本的材質', M.tf === 0 && M.real === M.all && M.all > 20, M);
  ok('圖例收起來', await page.evaluate(() => document.querySelector('#tab3 #r3d-legend').hidden));
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  ok('寫實模式重建：不算熱場（舊的也放掉）', await page.evaluate(() => RRU3D.dbg.tf() === null));

  ok('沒有 JS 錯誤', errors.length === 0, errors);
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
