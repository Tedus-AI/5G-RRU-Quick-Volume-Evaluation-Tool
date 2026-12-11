/**
 * 3D 檢視器：整機熱分佈（估）—— headless 驗證（需要 WebGL＋three.js，同 viewer3d.test.js）
 *
 * 使用者要求（2026-12）：熱分佈原本只有散熱器（下座：基板、牆、鰭片）有顏色，PCB、屏蔽罩、濾波器是灰色
 * （不在工具的 1D 熱阻鏈上）。改成整機都有：以工具算好的元件 Tc／Tj 與基板溫度當邊界，做三層平面熱傳導
 * （PCB／屏蔽罩頂板／濾波器）的估計，只用來上色與游標提示，不改任何計算結果。
 *
 * 2026-12（第二版）：色階改成 FloTHERM 的 Spectrum（藍→青→綠→黃→紅；原本的熱影像色階留著可以切換）、元件本體依溫度（Tc）上色
 *   （原本是裕度分級色：跟 Spectrum 的綠／黃／紅撞在一起）、色條上沒有標字的三根白線改成每個部件一列範圍線 → [L]。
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
  ok('元件有上色（預設依溫度，見 [L]）', M.comp > 0, M.comp);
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
      helpBtn: !!q('#r3d-legend .hlp[data-hfor="r3d-lg-help"]'), est: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-k.est')].map(e => e.textContent),
      mk: document.querySelectorAll('#tab3 #r3d-lg-bar i').length, sp: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-sp')].map(e => e.dataset.k + (e.classList.contains('est') ? '~' : '')).join('|'), ticks: q('#r3d-lg-ticks').textContent, legend: document.body.innerHTML.includes('灰色＝不在計算模型內') };
  });
  ok('標題寫「整機」', /整機/.test(lg.h3), lg.h3);
  ok('列出 PCB、屏蔽罩、濾波器的估計範圍（斜體＝估計）', lg.est.join('|') === 'PCB（估）|屏蔽罩（估）|濾波器（估）', lg.est);
  ok('不再寫「灰色＝不在計算模型內」', !lg.legend);
  ok('色條上不再畫沒有標字的白線', lg.mk === 0, lg.mk);
  ok('每個部件一條範圍線（估計值用虛線）', lg.sp === 'base|tip|comp|pcb~|shd~|fil~', lg.sp);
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

  console.log('\n[L] 色階 Spectrum（FloTHERM）＋元件依溫度上色＋切換');
  const C0 = await page.evaluate(() => {
    const D = RRU3D.dbg, cs = s => { const c = D.rampColor(s); const o = {}; c.getRGB(o, 'srgb'); return [o.r, o.g, o.b].map(v => Math.round(v * 255)); };
    return { thv: { ...D.THV }, e: [cs(0), cs(0.25), cs(0.5), cs(0.75), cs(1)], bar: document.querySelector('#tab3 #r3d-lg-bar').style.background,
      pressed: [...document.querySelectorAll('#tab3 [data-cmap],#tab3 [data-ccol]')].map(b => (b.dataset.cmap || b.dataset.ccol) + ':' + b.getAttribute('aria-pressed')).join(' '),
      lvHidden: document.querySelector('#tab3 #r3d-lg-lv').hidden };
  });
  ok('預設：Spectrum、元件依溫度', C0.thv.cmap === 'spec' && C0.thv.comp === 'temp' && C0.pressed === 'spec:true heat:false temp:true lv:false', C0);
  ok('Spectrum：藍 → 青 → 綠 → 黃 → 紅', JSON.stringify(C0.e) === JSON.stringify([[0, 0, 255], [0, 255, 255], [0, 255, 0], [255, 255, 0], [255, 0, 0]]), C0.e);
  ok('圖例色條是同一組顏色', /rgb\(0, 0, 255\)/.test(C0.bar) && /rgb\(255, 0, 0\)/.test(C0.bar) && /rgb\(0, 255, 0\)/.test(C0.bar), C0.bar);
  ok('裕度分級的色塊收起來（元件不是用它上色）', C0.lvHidden);
  // 3D 上的顏色＝色階（鰭片頂點色、熱場貼圖、元件材質）
  const chk = () => page.evaluate(() => {
    const D = RRU3D.dbg, [lo, hi] = D.tfRange(), tN = T => (T - lo) / (hi - lo), sc = D.scene, F = D.tf(), out = { fin: 0, finBad: 0, tex: 0, texBad: 0, comp: 0, compBad: [], compT: [] };
    let rru = null; sc.traverse(o => { if (!rru && o.isGroup && o.children.some(c => c.name === 'pcb') && o.children.some(c => c.name === 'hsk')) rru = o; });
    const c = new (D.rampColor(0).constructor)();
    rru.traverse(o => {
      const g = o.geometry, u = o.userData;
      if (u.kind === 'fin' && g && g.userData.tv) { const a = g.attributes.color; for (let i = 0; i < a.count; i += 7) { out.fin++; D.rampColor(tN(g.userData.tv[i]), c); if (Math.abs(c.r - a.getX(i)) + Math.abs(c.g - a.getY(i)) + Math.abs(c.b - a.getZ(i)) > 1e-4) out.finBad++; } }
      if ((u.kind === 'comp' || u.kind === 'ghost') && u.inst && o.isMesh && !u.secHelper) {
        const T = D.compTemp(u.inst); if (!isFinite(T)) return;
        out.comp++; D.rampColor(Math.round(Math.max(0, Math.min(1, tN(T))) * 255) / 255, c);
        if (!o.material.color || o.material.color.getHex() !== c.getHex()) out.compBad.push(u.inst.row.name);
        if (u.inst.row.W > 0) out.compT.push(T);
      }
    });
    for (let l = 0; l < 3; l++) { const t = F.tex[l]; if (!t) continue; const d = t.image.data, V = F.V[l], o = {};
      for (let k = 0; k < V.length; k += 37) { out.tex++; D.rampColor(tN(V[k]), c).getRGB(o, 'srgb'); if (Math.abs(d[k * 4] - o.r * 255) > 1.01 || Math.abs(d[k * 4 + 1] - o.g * 255) > 1.01 || Math.abs(d[k * 4 + 2] - o.b * 255) > 1.01) out.texBad++; } }
    out.lo = lo; out.hi = hi; out.mem = D.mem(); out.seq = F.seq;
    return out;
  });
  const K0 = await chk();
  ok('鰭片頂點色＝色階（工具的鰭片溫度）', K0.fin > 50 && K0.finBad === 0, { n: K0.fin, bad: K0.finBad });
  ok('PCB／屏蔽罩／濾波器的熱場貼圖＝色階', K0.tex > 50 && K0.texBad === 0, { n: K0.tex, bad: K0.texBad });
  ok('元件本體＝溫度（Tc）的色階顏色', K0.comp > 0 && K0.compBad.length === 0, { n: K0.comp, bad: K0.compBad.slice(0, 5) });
  ok('發熱元件的 Tc 都在色階範圍內', K0.compT.length > 0 && K0.compT.every(T => T >= K0.lo - 0.01 && T <= K0.hi + 0.01), { lo: K0.lo, hi: K0.hi, T: K0.compT.slice(0, 6) });
  const kv = await page.evaluate(() => RRU3D.dbg.thermParts().find(p => p.k === 'comp'));
  ok('圖例「元件 Tc」＝發熱元件的範圍', !!kv && Math.abs(kv.min - Math.min(...K0.compT)) < 1e-6 && Math.abs(kv.max - Math.max(...K0.compT)) < 1e-6, kv);
  // 游標停在元件上：寫出顏色是哪一個溫度
  const ttip = await page.evaluate(() => {
    const D = RRU3D.dbg, sc = D.scene, cam = D.camera, cv = document.querySelector('#tab3 #r3d-cv').getBoundingClientRect(), pts = [];
    sc.traverse(o => { const u = o.userData; if (o.isMesh && u.kind === 'comp' && u.inst && u.inst.row.W > 0 && o.visible) { o.geometry.computeBoundingBox(); const v = o.geometry.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld).project(cam); pts.push([(v.x + 1) / 2 * cv.width + cv.left, (1 - v.y) / 2 * cv.height + cv.top]); } });
    return pts.slice(0, 30);
  });
  let ct = null;
  for (const [x, y] of ttip) { await page.mouse.move(x, y); await frames(2); const t = await page.evaluate(() => { const e = document.querySelector('#tab3 #r3d-tip'); return e.hidden ? '' : e.textContent; }); if (/顏色Tc/.test(t.replace(/\s/g, ''))) { ct = t; break; } }
  ok('游標停在元件上：寫「顏色 Tc … °C（外殼）」', !!ct && /外殼/.test(ct), ct && ct.slice(0, 120));
  await page.mouse.move(5, 5);
  // 切成熱影像：只重畫顏色（不重新建模、不重解熱場），不多編著色器、不多佔貼圖
  await page.click('#tab3 [data-cmap="heat"]'); await settle();
  const K1 = await chk();
  const C1 = await page.evaluate(() => ({ thv: { ...RRU3D.dbg.THV }, bar: document.querySelector('#tab3 #r3d-lg-bar').style.background, pressed: document.querySelector('#tab3 [data-cmap="heat"]').getAttribute('aria-pressed') }));
  ok('切成熱影像：圖例與按鈕跟著換', C1.thv.cmap === 'heat' && C1.pressed === 'true' && /rgb\(27, 16, 54\)/.test(C1.bar), C1);
  ok('切成熱影像：鰭片、熱場貼圖、元件都換成新的色階', K1.finBad === 0 && K1.texBad === 0 && K1.compBad.length === 0 && K1.fin > 50, { fin: K1.finBad, tex: K1.texBad, comp: K1.compBad.length });
  ok('切換色階不重解熱場（同一版）', K1.seq === K0.seq, { before: K0.seq, after: K1.seq });
  ok('切換色階不多編著色器、不多佔貼圖', JSON.stringify(K1.mem.programs) === JSON.stringify(K0.mem.programs) && K1.mem.textures <= K0.mem.textures, { before: K0.mem, after: K1.mem });
  // 元件顏色切成裕度分級
  await page.click('#tab3 [data-ccol="lv"]'); await settle();
  const LV = await page.evaluate(() => {
    const D = RRU3D.dbg, sc = D.scene, cols = new Set(), want = new Set(['d03b3b', 'ec835a', 'fab219', '0ca30c', 'c7ccd1', '9aa3ad']); let n = 0;
    sc.traverse(o => { const u = o.userData; if (o.isMesh && u.kind === 'comp' && u.inst && !u.secHelper && u.inst.row.W > 0) { n++; cols.add(o.material.color.getHexString()); } });
    return { n, cols: [...cols], lv: !document.querySelector('#tab3 #r3d-lg-lv').hidden, note: document.querySelector('#tab3 #r3d-lg-note').textContent };
  });
  ok('元件顏色＝裕度分級：發熱元件改用分級色、顯示分級色塊', LV.n > 0 && LV.cols.every(c => ['d03b3b', 'ec835a', 'fab219', '0ca30c'].includes(c)) && LV.lv && /裕度分級/.test(LV.note), LV);
  await page.click('#tab3 [data-ccol="temp"]'); await page.click('#tab3 [data-cmap="spec"]'); await settle();
  const K2 = await chk();
  ok('切回 Spectrum＋溫度：顏色回到 Spectrum', K2.finBad === 0 && K2.texBad === 0 && K2.compBad.length === 0 && (await page.evaluate(() => RRU3D.dbg.THV.cmap)) === 'spec');
  // 重建（重算）後照樣是使用者選的色階
  await page.click('#tab3 [data-cmap="heat"]'); await settle();
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  const K3 = await chk();
  ok('重建後保留色階（熱影像）、顏色照樣對得上', (await page.evaluate(() => RRU3D.dbg.THV.cmap)) === 'heat' && K3.finBad === 0 && K3.texBad === 0 && K3.compBad.length === 0);
  await page.click('#tab3 [data-cmap="spec"]'); await settle();
  // 圖例：不疊在右上角的視角方塊＋平移鍵上；可以收合（只留色條）
  const rects = () => page.evaluate(() => { const r = s => { const b = document.querySelector('#tab3 ' + s).getBoundingClientRect(); return { l: b.left, t: b.top, r: b.right, b: b.bottom, h: b.height }; };
    return { lg: r('#r3d-legend'), vc: r('#r3d-vcube'), rows: getComputedStyle(document.querySelector('#tab3 #r3d-lg-kv')).display, ex: document.querySelector('#tab3 #r3d-lg-fold').getAttribute('aria-expanded') }; });
  const sep = R => R.lg.t >= R.vc.b || R.lg.r <= R.vc.l || R.lg.b <= R.vc.t || R.lg.l >= R.vc.r;
  let R0 = await rects();
  ok('圖例不疊在視角方塊／平移鍵上（1600×1000）', sep(R0), R0);
  await page.setViewportSize({ width: 1536, height: 730 }); await settle(); await page.waitForTimeout(300);
  const R1 = await rects();
  ok('圖例不疊在視角方塊／平移鍵上（1536×730：移到那一欄左邊）', sep(R1), R1);
  await page.click('#tab3 #r3d-lg-fold'); await frames(2);
  const R2 = await rects();
  ok('收合：只留色條（各部件那幾列收起來、高度變小）', R2.rows === 'none' && R2.ex === 'false' && R2.lg.h < R1.lg.h - 80 && sep(R2), { before: R1.lg.h, after: R2.lg.h, rows: R2.rows });
  await page.click('#tab3 #r3d-lg-fold'); await frames(2);
  const R3 = await rects();
  ok('展開：回到原本', R3.rows === 'contents' && R3.ex === 'true' && Math.abs(R3.lg.h - R1.lg.h) < 1, R3);
  await page.setViewportSize({ width: 1600, height: 1000 }); await settle(); await page.waitForTimeout(300);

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
