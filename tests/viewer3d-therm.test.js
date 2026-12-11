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
 * 2026-12（第三版）：溫度 → 顏色改在著色器裡做（同一段 rthRGB、同一組 uniform：換色階、範圍、色帶、等溫線只改 uniform）；
 *   元件本體＝散熱面 Tc（工具的計算）→ 另一面 ≈Tj（估）內插 —— 使用者回報 PA 的熱往本體底部走，整顆塗 Tc 像是頂面的溫度 → [M]；
 *   「熱分佈」分頁的後處理：色帶分級、等溫線、固定色階範圍、最高溫標記、探針、剖面依溫度上色 → [N]～[P]。
 * 2026-12（第四版）：自動色階只看顯示中的部件（使用者回報：全部顯示時 PA 很熱，其他部件全擠在藍色）→ [R]；
 *   TIM（熱介面材料）依溫度上色（原本照材質顏色：灰、紫、淺藍）→ [S]。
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
    const sc = RRU3D.dbg.scene, out = { tf: 0, comp: 0, keep: 0, grey: 0, layers: {}, greyKinds: [], hskFin: null, real: 0, all: 0 };
    let rru = null; sc.traverse(o => { if (!rru && o.isGroup && o.children.some(c => c.name === 'pcb') && o.children.some(c => c.name === 'hsk')) rru = o; });
    rru.children.forEach(part => {
      if (!['pcb', 'shield', 'filter', 'hsk'].includes(part.name)) return;
      part.traverse(o => {
        if (!o.isMesh || o.userData.secHelper) return;
        const k = o.userData.kind, m = o.material;
        if (part.name === 'hsk') { if (k === 'fin' && out.hskFin === null) out.hskFin = (m && m.customProgramCacheKey ? m.customProgramCacheKey() : '') + (o.geometry.attributes.tv ? '+tv' : ''); return; }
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
  ok('鰭片：頂點屬性 tv（工具的鰭片溫度）＋共用的熱分佈材質', M.hskFin === 'rru3d-tv-1+tv', M.hskFin);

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
  ok('色階（全部顯示）：下限＝最冷的鰭尖（取整）、上限＝基板、元件邊界、屏蔽罩、濾波器最熱的地方',
    V.range[0] === Math.floor(Math.min(V.tip, V.rootLo)) && Math.abs(V.range[1] - Math.max(V.fixMax, V.rootHi, V.st[1].max, V.st[2].max)) < 1e-6, { range: V.range, tip: V.tip, fixMax: V.fixMax, fil: V.st[2].max });

  console.log('\n[D] 圖例：整機、各部件的範圍、說明');
  const lg = await page.evaluate(() => {
    const q = s => document.querySelector('#tab3 ' + s);
    return { h3: q('#r3d-legend h3').textContent, kv: q('#r3d-lg-kv').textContent, note: q('#r3d-lg-note').textContent, help: q('#r3d-lg-help').textContent,
      helpBtn: !!q('#r3d-legend .hlp[data-hfor="r3d-lg-help"]'), est: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-k.est')].map(e => e.textContent),
      mk: document.querySelectorAll('#tab3 #r3d-lg-bar i').length, sp: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-sp')].map(e => e.dataset.k + (e.classList.contains('est') ? '~' : '')).join('|'), ticks: q('#r3d-lg-ticks').textContent, legend: document.body.innerHTML.includes('灰色＝不在計算模型內') };
  });
  ok('標題寫「整機」', /整機/.test(lg.h3), lg.h3);
  ok('列出元件另一面（≈Tj）、PCB、屏蔽罩、濾波器的估計範圍（斜體＝估計）', lg.est.join('|') === '元件 另一面（估）|PCB（估）|屏蔽罩（估）|濾波器（估）', lg.est);
  ok('不再寫「灰色＝不在計算模型內」', !lg.legend);
  ok('色條上不再畫沒有標字的白線', lg.mk === 0, lg.mk);
  ok('每個部件一條範圍線（估計值用虛線；元件另一面 ≈Tj 是估計）', lg.sp === 'base|tip|tim|comp|compj~|pcb~|shd~|fil~', lg.sp);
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
  // 3D 上的顏色：溫度存在頂點屬性（鰭片）／熱場貼圖（PCB、屏蔽罩、濾波器）／元件材質的 uniform，
  // 顏色在著色器裡照同一組 uniform（TU：範圍、色帶、等溫線）與色階貼圖算 → 換色階只換貼圖、不重畫
  const chk = () => page.evaluate(() => {
    const D = RRU3D.dbg, [lo, hi] = D.tfRange(), sc = D.scene, F = D.tf(), TU = D.TU, g = D.P().g,
      out = { fin: 0, finBad: 0, finKey: new Set(), tex: 0, texBad: 0, comp: 0, compBad: [], compT: [], ramp: 0 };
    const h2f = h => { const sg = h & 0x8000 ? -1 : 1, e = (h >> 10) & 31, f = h & 1023; return e === 0 ? sg * Math.pow(2, -14) * f / 1024 : e === 31 ? NaN : sg * Math.pow(2, e - 15) * (1 + f / 1024); };
    let rru = null; sc.traverse(o => { if (!rru && o.isGroup && o.children.some(c => c.name === 'pcb') && o.children.some(c => c.name === 'hsk')) rru = o; });
    const Tmin = g.T_amb - 0.01, Tmax = D.rootT(g.Btm + g.L_pcb) + 0.01;
    rru.traverse(o => {
      const geo = o.geometry, u = o.userData;
      if (u.kind === 'fin' && geo && geo.userData.tv) {
        out.finKey.add(o.material.customProgramCacheKey ? o.material.customProgramCacheKey() : '?');
        const a = geo.attributes.tv; if (!a || a.array !== geo.userData.tv) { out.finBad++; return; }
        for (let i = 0; i < a.count; i += 7) { out.fin++; const T = a.getX(i); if (!(T >= Tmin && T <= Tmax)) out.finBad++; }
      }
      if ((u.kind === 'comp' || u.kind === 'ghost') && u.inst && o.isMesh && !u.secHelper) {
        const f = D.compFaces(u.inst); if (!isFinite(f.Ta)) return;
        out.comp++; const ct = o.material.userData && o.material.userData.ct;
        if (!ct || Math.abs(ct.T.value.x - f.Ta) > 1e-4 || Math.abs(ct.T.value.y - f.Tb) > 1e-4 || ct.y.value.x !== f.ya || ct.y.value.y !== f.yb || o.material.customProgramCacheKey() !== 'rru3d-ct-1') out.compBad.push(u.inst.row.name);
        if (u.inst.row.W > 0) out.compT.push(f.Ta);
      }
    });
    for (let l = 0; l < 3; l++) { const t = F.tex[l]; if (!t) continue; const d = t.image.data, V = F.V[l];
      for (let k = 0; k < V.length; k += 37) { out.tex++; if (!(Math.abs(h2f(d[k]) + F.off[l] - V[k]) <= 0.05)) out.texBad++; } }
    const R = TU.rthRamp.value, rd = R.image.data, c = D.rampColor(0), o = {};
    for (const i of [0, 37, 64, 128, 191, 222, 255]) { D.rampColor(i / 255, c).getRGB(o, 'srgb'); if (Math.abs(rd[i * 4] - o.r * 255) > 1.01 || Math.abs(rd[i * 4 + 1] - o.g * 255) > 1.01 || Math.abs(rd[i * 4 + 2] - o.b * 255) > 1.01) out.ramp++; }
    out.uni = { lo: TU.rthLo.value, hi: TU.rthHi.value, bands: TU.rthBands.value, iso: TU.rthIso.value, rampOk: out.ramp === 0, rampId: R.uuid };
    out.lo = lo; out.hi = hi; out.mem = D.mem(); out.seq = F.seq; out.finKey = [...out.finKey];
    return out;
  });
  const K0 = await chk();
  ok('著色器的範圍＝色階範圍；色帶、等溫線預設關', K0.uni.lo === K0.lo && K0.uni.hi === K0.hi && K0.uni.bands === 0 && K0.uni.iso === 0, K0.uni);
  ok('色階貼圖＝Spectrum（逐格對 rampColor：3D 跟圖例同一條）', K0.uni.rampOk, K0.ramp);
  ok('鰭片：頂點屬性 tv＝工具的鰭片溫度（環溫～基板最熱之間），全部共用一個材質', K0.fin > 50 && K0.finBad === 0 && JSON.stringify(K0.finKey) === '["rru3d-tv-1"]', { n: K0.fin, bad: K0.finBad, key: K0.finKey });
  ok('PCB／屏蔽罩／濾波器的熱場貼圖存溫度（半精度＋每層的位移，誤差 ≤ 0.05 °C）', K0.tex > 50 && K0.texBad === 0, { n: K0.tex, bad: K0.texBad });
  ok('元件材質：散熱面 Tc → 另一面 ≈Tj（跟 compFaces 同一組），共用同一支著色器程式', K0.comp > 0 && K0.compBad.length === 0, { n: K0.comp, bad: K0.compBad.slice(0, 5) });
  ok('發熱元件的 Tc（散熱面）都在色階範圍內', K0.compT.length > 0 && K0.compT.every(T => T >= K0.lo - 0.01 && T <= K0.hi + 0.01), { lo: K0.lo, hi: K0.hi, T: K0.compT.slice(0, 6) });
  const kv = await page.evaluate(() => RRU3D.dbg.thermParts().find(p => p.k === 'comp'));
  ok('圖例「元件 Tc」＝發熱元件散熱面的範圍', !!kv && Math.abs(kv.min - Math.min(...K0.compT)) < 1e-6 && Math.abs(kv.max - Math.max(...K0.compT)) < 1e-6, kv);
  // 游標停在元件上：寫出 Tc 是哪一面、另一面 ≈Tj
  const ttip = await page.evaluate(() => {
    const D = RRU3D.dbg, sc = D.scene, cam = D.camera, cv = document.querySelector('#tab3 #r3d-cv').getBoundingClientRect(), pts = [];
    sc.traverse(o => { const u = o.userData; if (o.isMesh && u.kind === 'comp' && u.inst && u.inst.row.W > 0 && o.visible) { o.geometry.computeBoundingBox(); const v = o.geometry.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld).project(cam); pts.push([(v.x + 1) / 2 * cv.width + cv.left, (1 - v.y) / 2 * cv.height + cv.top]); } });
    return pts.slice(0, 30);
  });
  let ct = null;
  for (const [x, y] of ttip) { await page.mouse.move(x, y); await frames(2); const t = await page.evaluate(() => { const e = document.querySelector('#tab3 #r3d-tip'); return e.hidden ? '' : e.textContent; }); if (/Tc(底面|頂面|金屬面|散熱面)/.test(t.replace(/\s/g, ''))) { ct = t; break; } }
  ok('游標停在元件上：寫「Tc 底面／頂面 … °C（工具的計算）」與另一面 ≈Tj（估）', !!ct && /工具的計算/.test(ct) && /接近 Tj/.test(ct) && /游標處/.test(ct), ct && ct.slice(0, 160));
  await page.mouse.move(5, 5);
  // 切成熱影像：只換色階貼圖（不重新建模、不重解熱場、不多編著色器）
  await page.click('#tab3 [data-cmap="heat"]'); await settle();
  const K1 = await chk();
  const C1 = await page.evaluate(() => ({ thv: { ...RRU3D.dbg.THV }, bar: document.querySelector('#tab3 #r3d-lg-bar').style.background, pressed: document.querySelector('#tab3 [data-cmap="heat"]').getAttribute('aria-pressed') }));
  ok('切成熱影像：圖例與按鈕跟著換', C1.thv.cmap === 'heat' && C1.pressed === 'true' && /rgb\(27, 16, 54\)/.test(C1.bar), C1);
  ok('切成熱影像：色階貼圖換成熱影像（逐格對 rampColor）', K1.uni.rampOk && K1.uni.rampId !== K0.uni.rampId, K1.uni);
  ok('切換色階：溫度資料不動（鰭片、熱場貼圖、元件）', K1.finBad === 0 && K1.texBad === 0 && K1.compBad.length === 0 && K1.fin > 50, { fin: K1.finBad, tex: K1.texBad, comp: K1.compBad.length });
  ok('切換色階不重解熱場（同一版）', K1.seq === K0.seq, { before: K0.seq, after: K1.seq });
  ok('切換色階不多編著色器；貼圖最多多一張（熱影像的色階，只建一次）', JSON.stringify(K1.mem.programs) === JSON.stringify(K0.mem.programs) && K1.mem.textures <= K0.mem.textures + 1, { before: K0.mem, after: K1.mem });
  // 元件顏色切成裕度分級
  await page.click('#tab3 [data-ccol="lv"]'); await settle();
  const LV = await page.evaluate(() => {
    const D = RRU3D.dbg, sc = D.scene, cols = new Set(); let n = 0;
    sc.traverse(o => { const u = o.userData; if (o.isMesh && u.kind === 'comp' && u.inst && !u.secHelper && u.inst.row.W > 0) { n++; cols.add(o.material.color.getHexString()); } });
    return { n, cols: [...cols], lv: !document.querySelector('#tab3 #r3d-lg-lv').hidden, note: document.querySelector('#tab3 #r3d-lg-note').textContent };
  });
  ok('元件顏色＝裕度分級：發熱元件改用分級色、顯示分級色塊', LV.n > 0 && LV.cols.every(c => ['d03b3b', 'ec835a', 'fab219', '0ca30c'].includes(c)) && LV.lv && /裕度分級/.test(LV.note), LV);
  await page.click('#tab3 [data-ccol="temp"]'); await page.click('#tab3 [data-cmap="spec"]'); await settle();
  const K2 = await chk();
  ok('切回 Spectrum＋溫度：色階貼圖回到 Spectrum、元件回到溫度材質', K2.uni.rampOk && K2.uni.rampId === K0.uni.rampId && K2.compBad.length === 0 && (await page.evaluate(() => RRU3D.dbg.THV.cmap)) === 'spec');
  // 重建（重算）後照樣是使用者選的色階
  await page.click('#tab3 [data-cmap="heat"]'); await settle();
  const memH = await page.evaluate(() => RRU3D.dbg.mem());
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  const K3 = await chk();
  ok('重建後保留色階（熱影像）、資料照樣對得上', (await page.evaluate(() => RRU3D.dbg.THV.cmap)) === 'heat' && K3.uni.rampOk && K3.uni.rampId === K1.uni.rampId && K3.finBad === 0 && K3.texBad === 0 && K3.compBad.length === 0);
  ok('第二次切到熱影像、重建：貼圖數不再增加', K3.mem.textures <= memH.textures, { before: memH.textures, after: K3.mem.textures });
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

  console.log('\n[M] Tc 是哪一面：依導熱方式（Thermal Via／Copper Coin＝底面、IC top／Metal Face＝頂面），另一面 ≈Tj');
  // 使用者回報（2026-12）：PA 的熱幾乎都往本體底部走，整顆塗 Tc 看起來像頂面的溫度 → 散熱面＝Tc、另一面接近 Tj、中間內插
  const faces = () => page.evaluate(() => {
    const D = RRU3D.dbg, g = D.P().g, tP = g.t_PCB || 2, out = [];
    D.LAY().inst.forEach(o => { if (!(o.row.W > 0) || !isFinite(o.row.Tc) || o.i) return;
      const f = D.compFaces(o), d = D.rootT(o.x) - D.rootT(g.Btm + o.row.hgt);
      out.push({ n: o.row.name, bt: o.row.bt, s: o.row.face && o.row.face.s, side: o.side, ya: f.ya, yb: f.yb, Ta: f.Ta, Tb: f.Tb, Tc: o.row.Tc + d, Tj: isFinite(o.row.Tj) ? o.row.Tj + d : o.row.Tc + d,
        h: o.body.h, tP, mid: D.compTempAt(o, (f.ya + f.yb) / 2) }); });
    return out;
  });
  const FA = await faces();
  const want = bt => ({ 'Thermal Via': ['底', 'filter'], 'Copper Coin': ['底', 'filter'], 'IC top': ['頂', 'hsk'], 'Metal Face': ['金屬面', 'hsk'] })[bt] || ['散熱面', 'hsk'];
  // 本體高度：有規格用規格、沒有用暫定高度（GHOST_H）→ 用位置反推：濾波器側 ya＝0（貼 PCB）、yb＝−h；散熱器側 yb＝板厚、ya＝板厚＋h
  const badFace = FA.filter(q => { const [s, side] = want(q.bt); if (q.s !== s || q.side !== side) return true;
    const okY = side === 'hsk' ? Math.abs(q.yb - q.tP) < 1e-6 && q.ya > q.tP + 0.1 : q.ya === 0 && q.yb < -0.1;
    return !okY || Math.abs(q.Ta - q.Tc) > 1e-6 || Math.abs(q.Tb - q.Tj) > 1e-6 || Math.abs(q.mid - (q.Ta + q.Tb) / 2) > 1e-6; });
  ok('每一顆發熱元件：散熱面＝工具的 Tc、另一面＝Tj、中間線性內插（位置依導熱方式）', FA.length > 3 && badFace.length === 0, badFace.slice(0, 3));
  const pa = FA.find(q => /final/i.test(q.n));
  ok('Final PA（Copper Coin）：Tc 在底面（貼 PCB），頂面 ≈Tj 比較熱', !!pa && pa.s === '底' && pa.ya === 0 && pa.Tb > pa.Ta + 1, pa);
  const tab = await page.evaluate(() => [...document.querySelectorAll('#tab1-table tbody tr')].map(tr => { const n = tr.querySelector('.an-name'); const fc = [...tr.querySelectorAll('.an-face')].map(e => e.textContent); return n ? { n: n.textContent, fc } : null; }).filter(Boolean));
  const tpa = tab.find(r => /final/i.test(r.n));
  ok('詳細分析表：Tc 前面標「底」（Final PA）', !!tpa && tpa.fc.includes('底'), tpa);
  // 改成 IC top：Tc 換成頂面（元件移到散熱器那一側），表格也換成「頂」
  const sw = await page.evaluate(() => { const c = components.digital.find(r => +r['Power(W)'] > 0 && +r.Qty > 0 && r.Board_Type === 'Thermal Via'); if (!c) return null; window.__bt0 = [c, c.Board_Type]; c.Board_Type = 'IC top'; recalc(); return c.Component; });
  await page.waitForFunction(n => RRU3D.dbg.LAY().inst.some(o => o.row.name === n && o.row.bt === 'IC top'), sw, { timeout: 60000 }).catch(() => {}); await settle();
  const FB = await faces(), ic = FB.find(q => q.n === sw);
  ok('改成 IC top：Tc 在頂面（貼 TIM、散熱器那一側），另一面＝貼 PCB 那一面', !!ic && ic.s === '頂' && ic.side === 'hsk' && ic.ya > ic.tP + 0.1 && Math.abs(ic.yb - ic.tP) < 1e-6 && ic.Ta < ic.Tb, ic);
  const tic = await page.evaluate(n => { const tr = [...document.querySelectorAll('#tab1-table tbody tr')].find(t => { const e = t.querySelector('.an-name'); return e && e.textContent.includes(n); }); return tr ? [...tr.querySelectorAll('.an-face')].map(e => e.textContent + '|' + (e.title || '')) : null; }, sw);
  ok('詳細分析表：IC top 的 Tc 標「頂」，提示寫出熱從上表面走', !!tic && tic.some(t => /^頂\|.*上表面/.test(t)), tic);
  await page.evaluate(() => { const [c, bt] = window.__bt0; c.Board_Type = bt; recalc(); });
  await page.waitForFunction(n => RRU3D.dbg.LAY().inst.some(o => o.row.name === n && o.row.bt !== 'IC top'), sw, { timeout: 60000 }).catch(() => {}); await settle();
  // 色階上限不含另一面的 ≈Tj（PA 的 Tj 比整機高很多，算進去整台都擠在色階下段）；超出的列在圖例標 ▲
  const RG = await page.evaluate(() => { const D = RRU3D.dbg; return { hi: D.tfRange()[1], tbMax: Math.max(...D.LAY().inst.filter(o => o.row.W > 0 && isFinite(o.row.Tc)).map(o => D.compFaces(o).Tb)), ov: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-ov')].length, cj: D.thermParts().find(p => p.k === 'compj') }; });
  ok('色階上限不含元件另一面（≈Tj）；超出的那一列標 ▲', RG.tbMax > RG.hi + 1 && RG.ov >= 1 && !!RG.cj && Math.abs(RG.cj.max - RG.tbMax) < 1e-6, RG);

  console.log('\n[N] 「熱分佈」分頁：色帶分級、等溫線、固定色階範圍');
  const TH = () => page.evaluate(() => { const D = RRU3D.dbg, q = s => document.querySelector('#tab3 ' + s), pr = s => [...document.querySelectorAll('#tab3 ' + s)].map(b => Object.values(b.dataset)[0] + ':' + b.getAttribute('aria-pressed')).sort().join(','), TU = D.TU;
    return { tab: D.tab(), shown: !q('#r3d-pn-therm').hidden, off: q('#r3d-th-off').hidden, band: pr('[data-tband]'), bn: q('#r3d-th-bn').disabled, iso: pr('[data-tiso]'), is: q('#r3d-th-is').disabled, isTxt: q('#r3d-th-is').options[0].textContent,
      rng: pr('[data-trng]'), lo: q('#r3d-th-lo').value, hi: q('#r3d-th-hi').value, loDis: q('#r3d-th-lo').disabled, rngTxt: q('#r3d-th-rng').textContent,
      u: { lo: TU.rthLo.value, hi: TU.rthHi.value, bands: TU.rthBands.value, iso: TU.rthIso.value }, range: D.tfRange(), auto: D.tAuto(), step: D.isoStep(),
      bar: q('#r3d-lg-bar').style.background, isoN: document.querySelectorAll('#tab3 #r3d-lg-bar i.iso').length, barT: (q('#r3d-lg-bart') || q('#r3d-legend h3')).textContent, seq: D.tf().seq }; });
  await page.click('#tab3 [data-mode="real"]'); await settle();
  const tabR = await page.evaluate(() => RRU3D.dbg.tab());
  await page.click('#tab3 [data-mode="therm"]'); await settle();
  const N0 = await TH();
  ok('進熱分佈時自動切到「熱分佈」分頁', tabR === 'comp' && N0.tab === 'therm' && N0.shown && N0.off, { before: tabR, tab: N0.tab, shown: N0.shown });
  await page.click('#tab3 [data-mode="real"]'); await settle();
  const tabB = await page.evaluate(() => ({ tab: RRU3D.dbg.tab(), off: !document.querySelector('#tab3 #r3d-th-off').hidden }));
  ok('離開熱分佈：回到原本的分頁', tabB.tab === 'comp', tabB);
  await page.click('#tab3 [data-mode="therm"]'); await settle();
  ok('預設：連續色階、沒有等溫線、自動範圍', N0.band === '0:true,1:false' && N0.iso === '0:true,1:false' && N0.rng === '0:true,1:false' && N0.bn && N0.is && N0.loDis && N0.u.bands === 0 && N0.u.iso === 0, N0);
  await page.click('#tab3 [data-tband="1"]'); await settle();
  const N1 = await TH();
  ok('色帶分級：著色器 10 段、圖例色條變成 10 段硬邊', N1.u.bands === 10 && !N1.bn && (N1.bar.match(/rgb\(/g) || []).length === 20, { bands: N1.u.bands, stops: (N1.bar.match(/rgb\(/g) || []).length });
  await page.selectOption('#tab3 #r3d-th-bn', '6'); await settle();
  const N2 = await TH();
  ok('改成 6 段：著色器與圖例跟著換', N2.u.bands === 6 && (N2.bar.match(/rgb\(/g) || []).length === 12, N2.u);
  await page.click('#tab3 [data-tband="0"]'); await settle();
  ok('回到連續', (await TH()).u.bands === 0);
  await page.click('#tab3 [data-tiso="1"]'); await settle();
  const N3 = await TH();
  ok('等溫線：自動間隔（約 10 條、好讀的數字）、圖例標出每一條', N3.u.iso === N3.step && [0.5, 1, 2, 2.5, 5, 10, 20, 50].includes(N3.step) && N3.isoN >= 4 && N3.isoN <= 21 && /自動（/.test(N3.isTxt), { step: N3.step, isoN: N3.isoN, txt: N3.isTxt });
  await page.selectOption('#tab3 #r3d-th-is', '2'); await settle();
  const N4 = await TH();
  const isoWant = (lo, hi, st) => { let n = 0; for (let v = Math.ceil(lo / st) * st; v < hi - 1e-6; v += st) if (v > lo + 1e-6) n++; return n; };
  ok('等溫線改成每 2 °C：圖例標出範圍內每一條', N4.u.iso === 2 && N4.isoN === isoWant(N4.range[0], N4.range[1], 2) && N4.isoN > 5, { iso: N4.u.iso, isoN: N4.isoN, range: N4.range });
  await page.click('#tab3 [data-tiso="0"]'); await settle();
  ok('關掉等溫線', (await TH()).u.iso === 0);
  await page.click('#tab3 [data-trng="1"]'); await settle();
  const N5 = await TH();
  ok('固定範圍：從目前的自動範圍開始（取到 0.5 °C）、可以輸入', !N5.loDis && N5.u.lo === Math.floor(N0.auto[0] * 2) / 2 && N5.u.hi === Math.ceil(N0.auto[1] * 2) / 2 && /固定/.test(N5.rngTxt), { u: N5.u, auto: N0.auto });
  await page.fill('#tab3 #r3d-th-lo', '60'); await page.fill('#tab3 #r3d-th-hi', '130'); await page.press('#tab3 #r3d-th-hi', 'Enter'); await settle();
  const N6 = await TH();
  ok('輸入 60～130：著色器、圖例刻度跟著換，不重解熱場', N6.u.lo === 60 && N6.u.hi === 130 && N6.range[0] === 60 && N6.range[1] === 130 && N6.seq === N0.seq, { u: N6.u, seq: [N0.seq, N6.seq] });
  await page.fill('#tab3 #r3d-th-hi', '50'); await page.press('#tab3 #r3d-th-hi', 'Enter'); await settle();
  const N7 = await TH();
  ok('上限 ≤ 下限：不採用、放回原值', N7.u.lo === 60 && N7.u.hi === 130 && parseFloat(N7.hi) === 130, { u: N7.u, hi: N7.hi });
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  const N8 = await TH();
  ok('重建（重算）後固定範圍照舊', N8.u.lo === 60 && N8.u.hi === 130, N8.u);
  await page.click('#tab3 [data-trng="0"]'); await settle();
  const N9 = await TH();
  ok('回到自動', N9.u.lo === N9.auto[0] && N9.u.hi === N9.auto[1] && N9.loDis, { u: N9.u, auto: N9.auto });

  console.log('\n[O] 最高溫標記、探針');
  await page.click('#tab3 [data-tmax="1"]'); await settle(); await frames(3);
  const MX = await page.evaluate(() => { const D = RRU3D.dbg, L = D.thermMax(), els = [...document.querySelectorAll('#tab3 .tmk')];
    const vis = els.filter(e => e.style.display !== 'none').map(e => e.getBoundingClientRect()), ov = [];
    for (let i = 0; i < vis.length; i++) for (let j = i + 1; j < vis.length; j++) { const a = vis[i], b = vis[j]; if (a.left < b.right - 1 && a.right > b.left + 1 && a.top < b.bottom - 1 && a.bottom > b.top + 1) ov.push([i, j]); }
    const pa = D.LAY().inst.filter(o => o.row.W > 0 && isFinite(o.row.Tc)).reduce((a, o) => { const f = D.compFaces(o); return !a || f.Tb > a.Tb ? { n: o.row.name, Tb: f.Tb } : a; }, null);
    return { L: L.map(q => ({ k: q.k, T: q.T, est: q.est, name: q.name })), n: els.length, top: document.querySelectorAll('#tab3 .tmk.top').length, ov, pa, dl: document.querySelector('#tab3 #r3d-th-maxl').textContent }; });
  ok('最高溫：元件、基板、PCB、屏蔽罩、濾波器各一個', MX.L.map(q => q.k).join('|') === 'comp|base|pcb|shd|fil', MX.L);
  ok('元件最高＝另一面 ≈Tj 最熱的那一顆（估）', MX.L[0].est && Math.abs(MX.L[0].T - MX.pa.Tb) < 1e-6, { L0: MX.L[0], pa: MX.pa });
  ok('3D 上每一個都有標記、最熱的那一個標出來', MX.n === MX.L.length && MX.top === 1, { n: MX.n, top: MX.top });
  ok('標記互相不重疊（往上推＋拉線）', MX.ov.length === 0, MX.ov);
  ok('分頁裡列出每一個的溫度與位置', /▲/.test(MX.dl) && /散熱器基板/.test(MX.dl) && /估計/.test(MX.dl), MX.dl.slice(0, 120));
  // 探針：在鰭片、PA、PCB 上點一下
  await page.click('#tab3 #r3d-th-place'); await frames(2);
  const plc = await page.evaluate(() => ({ p: RRU3D.dbg.THV.placing, b: document.querySelector('#tab3 #r3d-th-place').textContent, hint: document.querySelector('#tab3 #r3d-hint').textContent }));
  ok('放探針：按鈕變「結束放探針」、提示列說明怎麼放', plc.p && /結束放探針/.test(plc.b) && /放探針/.test(plc.hint), plc);
  // 在元件上點一下：拆機攤開時元件朝上，換幾個點直到點到發熱元件（有些點被別的部件擋住）
  const cand = await page.evaluate(() => {
    const D = RRU3D.dbg, cam = D.camera, cv = document.querySelector('#tab3 #r3d-cv').getBoundingClientRect(), out = [];
    D.scene.traverse(o => { const u = o.userData; if (!o.isMesh || !o.visible || u.secHelper || u.kind !== 'comp' || !u.inst || !(u.inst.row.W > 0)) return;
      o.geometry.computeBoundingBox(); const v = o.geometry.boundingBox.getCenter(o.position.clone()).applyMatrix4(o.matrixWorld).project(cam);
      const x = (v.x + 1) / 2 * cv.width + cv.left, y = (1 - v.y) / 2 * cv.height + cv.top;
      if (x > cv.left + 20 && x < cv.right - 120 && y > cv.top + 60 && y < cv.bottom - 40) out.push([x, y, /final/i.test(u.inst.row.name) ? 0 : 1]); });
    return out.sort((a, b) => a[2] - b[2]).slice(0, 25);
  });
  const before = await page.evaluate(() => RRU3D.dbg.THV.probes.length);
  let PB = { n: before };
  for (const [x, y] of cand) {
    await page.mouse.click(x, y); await frames(2);
    PB = await page.evaluate(() => { const D = RRU3D.dbg, q = D.THV.probes[D.THV.probes.length - 1]; if (!q) return { n: 0 };
      const o = q.ck && D.LAY().inst.find(i => i.key === q.ck), f = o && D.compFaces(o);
      return { n: D.THV.probes.length, q, v: D.thermEval(q), f: f && { Ta: f.Ta, Tb: f.Tb }, tags: document.querySelectorAll('#tab3 .tprb').length, li: document.querySelector('#tab3 #r3d-th-plist').textContent, sel: D.sel() }; });
    if (PB.n > before && PB.q.k === 'comp') break;
  }
  ok('點發熱元件：加一個探針（元件）、溫度在散熱面 Tc 與另一面 ≈Tj 之間、不選取元件', PB.n > before && PB.q.k === 'comp' && !!PB.f && PB.v.T >= Math.min(PB.f.Ta, PB.f.Tb) - 1e-6 && PB.v.T <= Math.max(PB.f.Ta, PB.f.Tb) + 1e-6 && !PB.sel, PB);
  ok('3D 上有探針標籤、清單列出', PB.tags === PB.n && /P\d/.test(PB.li || '') && /°C/.test(PB.li || ''), { tags: PB.tags, li: PB.li && PB.li.slice(0, 80) });
  // 鰭片、PCB：直接用 thermLoc 的格式加（點擊的位置在不同畫面上不穩定）＋驗算溫度
  const EV = await page.evaluate(() => { const D = RRU3D.dbg, P = D.P(), L = D.LAY(), x = P.g.Btm + P.g.L_pcb * 0.6;
    const fin = D.thermEval({ k: 'fin', part: 'hsk', p: [x, L.yTop + P.r.FH / 2, P.r.W / 2] }), base = D.thermEval({ k: 'base', part: 'hsk', p: [x, L.yTop - 1, P.r.W / 2] }), pcb = D.thermEval({ k: 'pcb', part: 'pcb', p: [x, 1, P.r.W / 2] });
    return { fin, finW: D.finT(x, P.r.FH / 2), base, baseW: D.rootT(x), pcb, pcbW: D.tfAt(0, x, P.r.W / 2) }; });
  ok('探針的溫度：鰭片＝1D 鰭片方程式、基板＝rootT（工具的計算）、PCB＝熱場（估）', Math.abs(EV.fin.T - EV.finW) < 1e-9 && !EV.fin.est && Math.abs(EV.base.T - EV.baseW) < 1e-9 && !EV.base.est && Math.abs(EV.pcb.T - EV.pcbW) < 1e-9 && EV.pcb.est, EV);
  await page.keyboard.press('Escape'); await frames(2);
  ok('Esc 結束放探針', !(await page.evaluate(() => RRU3D.dbg.THV.placing)));
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  const PB2 = await page.evaluate(() => ({ n: RRU3D.dbg.THV.probes.length, tags: document.querySelectorAll('#tab3 .tprb').length, mk: document.querySelectorAll('#tab3 .tmk').length }));
  ok('重建後探針、標記照舊（溫度重新算）', PB2.n === PB.n && PB2.tags === PB.n && PB2.mk === MX.n, PB2);
  if (PB.n) { await page.click('#tab3 #r3d-th-plist [data-prb="0"]'); await frames(2); }
  ok('✕ 刪掉一個探針', (await page.evaluate(() => RRU3D.dbg.THV.probes.length)) === PB.n - 1);
  await page.evaluate(() => RRU3D.dbg.THV.probes.push({ n: 9, k: 'pcb', part: 'pcb', p: [100, 1, 50] })); await page.evaluate(() => RRU3D.dbg.probesDraw());
  await page.click('#tab3 #r3d-th-pclr'); await frames(2);
  ok('清除全部探針', (await page.evaluate(() => ({ n: RRU3D.dbg.THV.probes.length, t: document.querySelectorAll('#tab3 .tprb').length }))).t === 0);
  await page.click('#tab3 [data-tmax="0"]'); await frames(2);
  ok('關掉最高溫標記', (await page.evaluate(() => document.querySelectorAll('#tab3 .tmk').length)) === 0);

  console.log('\n[P] 剖面：切面依溫度上色（同一個色階）');
  await page.click('#tab3 [data-state="asm"]'); await settle();
  await page.click('#tab3 #r3d-t-sec'); await settle();
  const caps = () => page.evaluate(() => { const D = RRU3D.dbg, CT = D.capT(); return D.SEC.caps.map(c => c.userData.gk + ':' + (c.material === CT[c.userData.gk] ? 'T' + c.material.userData.cap.capMode.value : 'H')).join(','); });
  const CP0 = await caps();
  ok('切面全部依溫度上色（基板／鰭片＝解析式、PCB／屏蔽罩／濾波器＝熱場、元件＝散熱面→另一面）', CP0 === 'fil:T1,shd:T1,al:T0,pcb:T1,cu:T1,comp:T2', CP0);
  const stk = await page.evaluate(() => { const e = document.querySelector('#tab3 #r3d-stackup'); return e && !e.hidden ? e.textContent : ''; });
  ok('疊層面板寫出切面顏色＝溫度', /切面顏色＝溫度/.test(stk), stk.slice(0, 80));
  await page.click('#tab3 [data-tsec="0"]'); await settle();
  ok('切面改回材質斜線', (await caps()) === 'fil:H,shd:H,al:H,pcb:H,cu:H,comp:H');
  await page.click('#tab3 [data-tsec="1"]'); await settle();
  const progs0 = await page.evaluate(() => RRU3D.dbg.mem().programs);
  await page.evaluate(() => { const D = RRU3D.dbg; D.SEC.pos = D.P().r.L * 0.4; }); await page.evaluate(() => RRU3D.dbg.capSync()); await frames(3);
  ok('移動切面不多編著色器', JSON.stringify(await page.evaluate(() => RRU3D.dbg.mem().programs)) === JSON.stringify(progs0));
  await page.click('#tab3 #r3d-t-sec'); await settle();

  console.log('\n[Q] 畫面上實際的顏色（WebGL 讀回）：色帶分級讓色相變少、等溫線畫出深色線');
  // 光照會改變亮度，但不太改色相 → 算「飽和像素的色相分佈」
  const px = () => page.evaluate(() => { const D = RRU3D.dbg, cv = D.shotCanvas(), d = cv.getContext('2d').getImageData(0, 0, cv.width, cv.height).data, bins = new Map();
    let sat = 0, dark = 0, all = 0;
    for (let i = 0; i < d.length; i += 16) { const r = d[i], g = d[i + 1], b = d[i + 2], mx = Math.max(r, g, b), mn = Math.min(r, g, b); all++;
      if (mx < 40) dark++;
      if (mx > 90 && mx - mn > 0.45 * mx) { sat++; let h = mx === r ? (g - b) / (mx - mn) : mx === g ? 2 + (b - r) / (mx - mn) : 4 + (r - g) / (mx - mn); h = ((h * 60) + 360) % 360; const k = Math.round(h / 3); bins.set(k, (bins.get(k) || 0) + 1); } }
    const hues = [...bins.values()].filter(v => v >= 30).length;
    return { all, sat: sat / all, dark: dark / all, hues }; });
  await page.evaluate(() => RRU3D.dbg.frame('iso')); await settle();
  const G0 = await px();
  ok('熱分佈：畫面上有大量 Spectrum 的顏色（著色器真的有上色）', G0.sat > 0.08 && G0.hues >= 25, G0);
  await page.click('#tab3 [data-tband="1"]'); await page.selectOption('#tab3 #r3d-th-bn', '6'); await settle();
  const G1 = await px();
  ok('色帶分級 6 段：色相明顯變少', G1.hues < G0.hues * 0.6, { cont: G0.hues, band6: G1.hues });
  await page.selectOption('#tab3 #r3d-th-bn', '10'); await page.click('#tab3 [data-tband="0"]'); await page.click('#tab3 [data-tiso="1"]'); await page.selectOption('#tab3 #r3d-th-is', '1'); await settle();
  const G2 = await px();
  // 線是黑色混進底色、再打光 → 不一定暗到 < 40，但一定把有色的像素換成灰：飽和像素變少
  ok('等溫線每 1 °C：畫面上的線把一部分有色像素換成灰黑（飽和像素變少）', G2.sat < G0.sat * 0.99, { before: G0.sat, after: G2.sat });
  await page.click('#tab3 [data-tiso="0"]'); await settle();
  const G3 = await px();
  ok('關掉等溫線：畫面回到原本', Math.abs(G3.sat - G0.sat) < 1e-9 && Math.abs(G3.dark - G0.dark) < 1e-9, { G0, G3 });

  console.log('\n[R] 自動色階只看顯示中的部件（工具列「部件」、模型樹、個別隱藏）');
  // 使用者回報（2026-12）：全部顯示時 PA 很熱，其他部件全擠在藍色；只打開某個部件時色階要拉開到那幾件自己的最冷～最熱
  await page.click('#tab3 [data-state="flat"]'); await settle();
  const RS = () => page.evaluate(() => { const D = RRU3D.dbg, F = D.tf(), q = s => document.querySelector('#tab3 ' + s);
    return { r: D.tfRange(), auto: D.tAuto(), u: [D.TU.rthLo.value, D.TU.rthHi.value], st: F.st, scope: q('#r3d-lg-scope').textContent,
      off: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-sp.off')].map(e => e.dataset.k).join(','), ov: [...document.querySelectorAll('#tab3 #r3d-lg-kv .lg-v')].filter(e => e.classList.contains('off') && e.querySelector('.lg-ov')).length,
      rng: q('#r3d-th-rng').textContent, note: q('#r3d-lg-note').textContent, seq: F.seq, progs: D.mem().programs,
      parts: D.thermParts(), base: [D.P().r.T_base, D.rootT(D.P().g.Btm + D.P().g.L_pcb)], tip: [D.finT(0, D.P().r.FH), D.finT(D.P().g.Btm + D.P().g.L_pcb, D.P().r.FH)],
      ta: D.LAY().inst.filter(o => o.row.W > 0 && isFinite(o.row.Tc)).map(o => ({ key: o.key, Ta: D.compFaces(o).Ta, Tb: D.compFaces(o).Tb })) }; });
  const near = (a, b) => Math.abs(a - b) < 1e-6, rg = (lo, hi) => { let l = Math.floor(lo); if (!(hi - l >= 5)) l = hi - 5; return [l, hi]; };
  const VR0 = await RS();
  ok('全部顯示：標題「整機」、沒有淡色的列、範圍跟 [C] 一樣', VR0.scope === '· 整機' && VR0.off === '' && near(VR0.r[0], V.range[0]) && near(VR0.r[1], V.range[1]), { scope: VR0.scope, off: VR0.off, r: VR0.r, C: V.range });
  const solo = async k => { await page.click('#tab3 [data-solo="' + k + '"]'); await frames(2); return RS(); };
  const VR1 = await solo('fil');
  const ve1 = rg(VR0.st[2].min, VR0.st[2].max);
  ok('只看濾波器：色階＝濾波器自己的最冷～最熱（不足 5 °C 照樣撐開 5 °C）', near(VR1.r[0], ve1[0]) && near(VR1.r[1], ve1[1]), { r: VR1.r, want: ve1 });
  ok('只改 uniform：熱場沒有重算、著色器沒有多編', VR1.seq === VR0.seq && JSON.stringify(VR1.progs) === JSON.stringify(VR0.progs) && near(VR1.u[0], VR1.r[0]) && near(VR1.u[1], VR1.r[1]), { seq: [VR0.seq, VR1.seq], u: VR1.u });
  ok('圖例：標題寫「濾波器」、其他部件的列淡色（不列入）、淡色的列不標 ▲', VR1.scope === '· 濾波器' && VR1.off === 'base,tip,tim,comp,compj,pcb,shd' && VR1.ov === 0, { scope: VR1.scope, off: VR1.off, ov: VR1.ov });
  ok('「熱分佈」分頁、圖例說明寫出色階只看顯示中的部件', /顯示中的部件（濾波器）/.test(VR1.rng) && /只看顯示中的部件/.test(VR1.note), { rng: VR1.rng.slice(0, 60), note: VR1.note.slice(0, 40) });
  const VR2 = await solo('shd');                             // 濾波器＋屏蔽罩（複選）
  const ve2 = rg(Math.min(VR0.st[1].min, VR0.st[2].min), Math.max(VR0.st[1].max, VR0.st[2].max));
  ok('複選濾波器＋屏蔽罩：兩件合起來的最冷～最熱、標題兩個都寫', near(VR2.r[0], ve2[0]) && near(VR2.r[1], ve2[1]) && VR2.scope === '· 濾波器＋屏蔽罩', { r: VR2.r, want: ve2, scope: VR2.scope });
  await page.click('#tab3 [data-solo=""]'); await frames(1);
  const VR3 = await solo('hsk');
  const timR = VR0.parts.find(p => p.k === 'tim');
  const ve3 = rg(Math.min(VR0.base[0], VR0.tip[0], timR.min), Math.max(VR0.base[1], VR0.tip[1], timR.max));
  ok('只看 HSK：鰭尖最冷～基板、TIM 最熱', near(VR3.r[0], ve3[0]) && near(VR3.r[1], ve3[1]), { r: VR3.r, want: ve3 });
  await page.click('#tab3 [data-solo=""]'); await frames(1);
  const VR4 = await solo('pcb');
  const taMax = Math.max(...VR0.ta.map(t => t.Ta)), tbMax = Math.max(...VR0.ta.map(t => t.Tb));
  const ve4 = rg(Math.min(VR0.st[0].min, ...VR0.ta.map(t => t.Ta)), Math.max(VR0.st[0].max, taMax));
  ok('只看 PCB：PCB（估）＋元件散熱面 Tc 的最冷～最熱', near(VR4.r[0], ve4[0]) && near(VR4.r[1], ve4[1]), { r: VR4.r, want: ve4 });
  ok('元件另一面 ≈Tj 照樣不列入（超出的塗最熱那一格、圖例那一列標 ▲）', tbMax > VR4.r[1] + 1 && VR4.off === 'base,tip,tim,shd,fil', { tbMax, hi: VR4.r[1], off: VR4.off });
  // 個別隱藏最熱的那幾顆元件 → 元件那一列與色階只算還顯示的
  const hot = VR0.ta.slice().sort((a, b) => b.Ta - a.Ta), hide = hot.filter(t => t.Ta > hot[hot.length - 1].Ta + 3).map(t => 'c:' + t.key);
  await page.evaluate(k => RRU3D.dbg.hideSet(k, true), hide); await frames(2);
  const VR5 = await RS(), restTa = VR0.ta.filter(t => !hide.includes('c:' + t.key)).map(t => t.Ta);
  const cRow = VR5.parts.find(p => p.k === 'comp');
  ok('個別隱藏元件：元件那一列只算還顯示的元件', hide.length > 0 && restTa.length > 0 && near(cRow.max, Math.max(...restTa)) && near(cRow.min, Math.min(...restTa)), { hide: hide.length, row: cRow, restMax: Math.max(...restTa) });
  ok('個別隱藏元件：色階跟著更新、標題寫「PCB」', near(VR5.r[1], Math.max(VR0.st[0].max, Math.max(...restTa))) && VR5.scope === '· PCB', { r: VR5.r, scope: VR5.scope });
  await page.evaluate(k => RRU3D.dbg.hideSet(k, false), hide); await frames(1);
  await page.click('#tab3 [data-solo=""]'); await frames(2);
  // 模型樹取消勾選濾波器、屏蔽罩
  for (const k of ['filter', 'shield']) await page.evaluate(k => { const e = document.querySelector('#tab3 #r3d-vis-' + k); e.checked = false; e.dispatchEvent(new Event('change', { bubbles: true })); }, k);
  await frames(2);
  const VR6 = await RS();
  ok('模型樹取消勾選濾波器、屏蔽罩：那兩列淡色、標題寫「顯示中的部件」', VR6.off === 'shd,fil' && VR6.scope === '· 顯示中的部件', { off: VR6.off, scope: VR6.scope });
  for (const k of ['filter', 'shield']) await page.evaluate(k => { const e = document.querySelector('#tab3 #r3d-vis-' + k); e.checked = true; e.dispatchEvent(new Event('change', { bubbles: true })); }, k);
  await frames(2);
  // 固定範圍不受影響（自動範圍照樣跟著顯示的部件，寫在說明裡對照）
  await page.click('#tab3 [data-trng="1"]'); await frames(1);
  const fx0 = await RS(); const VR7 = await solo('fil');
  ok('固定範圍：切換部件不改色階，自動範圍照樣算出來對照', near(VR7.r[0], fx0.r[0]) && near(VR7.r[1], fx0.r[1]) && near(VR7.auto[0], ve1[0]) && /自動是/.test(VR7.rng), { fixed: VR7.r, auto: VR7.auto });
  await page.click('#tab3 [data-solo="fil"]'); await page.click('#tab3 [data-trng="0"]'); await frames(2);
  const VR8 = await RS();
  ok('回到全部顯示、自動：範圍回到整機', near(VR8.r[0], VR0.r[0]) && near(VR8.r[1], VR0.r[1]) && VR8.scope === '· 整機', { r: VR8.r, VR0: VR0.r });

  console.log('\n[S] TIM（熱介面材料）依溫度上色：貼散熱器那一面＝基板溫度 → 貼元件那一面＝＋P×R_TIM（工具的計算）');
  const TM = await page.evaluate(() => { const D = RRU3D.dbg, out = [], rows = calcResults.rows;
    D.scene.traverse(o => { if (!o.isMesh || o.userData.kind !== 'tim' || !o.userData.inst) return;
      const i = o.userData.inst, f = D.timFaces(i, o), c = D.compFaces(i), u = o.material.userData && o.material.userData.ct, src = rows.find(x => (x._cid || String(x.Component)) === i.row.key);
      out.push({ n: i.row.name, side: i.side, W: i.row.W, P: i.row.P, Rtim: i.row.Rtim, R_TIM: src && src.R_TIM, x: i.x, Ta: f.Ta, Tb: f.Tb, ya: f.ya, yb: f.yb, Tc: c.Ta, root: D.rootT(i.x),
        u: u ? { y: [u.y.value.x, u.y.value.y], T: [u.T.value.x, u.T.value.y] } : null, key: i.key, own: o.material === o.userData.mat }); });
    const tp = D.thermParts().find(p => p.k === 'tim');
    return { out, tp, cmax: Math.max(...D.LAY().inst.filter(o => o.row.W > 0 && isFinite(o.row.Tc)).map(o => D.compFaces(o).Ta)) }; });
  ok('有 TIM（範例：銅塊的 Grease、IC top 的 Putty、Thermal Via 的 Pad）', TM.out.length >= 3, TM.out.length);
  ok('每一片 TIM 都換成溫度材質（不再是原本的灰／紫／淺藍）', TM.out.every(q => q.u && !q.own), TM.out.filter(q => !q.u || q.own).map(q => q.n));
  ok('R_TIM 跟工具的計算同一個值（build3dData 傳進來）', TM.out.every(q => near(q.Rtim, q.R_TIM)), TM.out.map(q => [q.n, q.Rtim, q.R_TIM]));
  ok('貼散熱器那一面＝3D 位置的基板溫度、貼元件那一面＝＋單顆功耗 × R_TIM', TM.out.every(q => near(q.Ta, q.root) && near(q.Tb, q.root + (q.W > 0 ? q.P * q.Rtim : 0))), TM.out.map(q => [q.n, q.Ta, q.Tb, q.root]));
  ok('著色器拿到的兩面位置與溫度＝timFaces（貼散熱器那一面在上：凹槽底）', TM.out.every(q => near(q.u.y[0], q.ya) && near(q.u.y[1], q.yb) && near(q.u.T[0], q.Ta) && near(q.u.T[1], q.Tb) && q.ya > q.yb), TM.out.slice(0, 2));
  const tops = TM.out.filter(q => q.side === 'hsk' && q.W > 0);
  ok('HSK 側元件（IC top／None，R_int＝0）：TIM 貼元件那一面＝工具的 Tc', tops.length > 0 && tops.every(q => near(q.Tb, q.Tc)), tops.map(q => [q.n, q.Tb, q.Tc]));
  const coins = TM.out.filter(q => q.side !== 'hsk' && q.W > 0);
  ok('濾波器側元件（銅塊／導熱孔）：TIM 貼元件那一面 < Tc（中間還有銅塊／導熱孔的 R_int）', coins.length > 0 && coins.every(q => q.Tb < q.Tc), coins.map(q => [q.n, q.Tb, q.Tc]));
  ok('圖例多一列「TIM 介面」（工具的計算：實線），範圍＝所有 TIM 兩面', !!TM.tp && !TM.tp.est && near(TM.tp.min, Math.min(...TM.out.map(q => q.Ta))) && near(TM.tp.max, Math.max(...TM.out.map(q => q.Tb))), TM.tp);
  ok('全部顯示時色階不變（TIM 最熱 ≤ 元件 Tc 最熱）', TM.tp.max <= TM.cmax + 1e-9 && near(VR8.r[1], VR0.r[1]), { tim: TM.tp.max, cmax: TM.cmax });
  const tq = TM.out.find(q => q.W > 0 && q.Tb - q.Ta > 0.5) || TM.out[0];
  const TE = await page.evaluate(q => { const D = RRU3D.dbg, y = (q.ya + q.yb) / 2; return D.thermEval({ k: 'tim', part: 'hsk', p: [q.x, y, 0], ck: q.key }); }, tq);
  ok('探針點在 TIM 上：兩面中間＝兩面溫度的平均（工具的計算）', near(TE.T, (tq.Ta + tq.Tb) / 2) && !TE.est && /TIM/.test(TE.name), { TE, Ta: tq.Ta, Tb: tq.Tb });

  console.log('\n[K] 切回寫實：材質全部還原');
  await page.click('#tab3 [data-mode="real"]'); await settle();
  M = await mats();
  ok('沒有熱場材質，每一個網格都回到原本的材質', M.tf === 0 && M.real === M.all && M.all > 20, M);
  ok('圖例收起來', await page.evaluate(() => document.querySelector('#tab3 #r3d-legend').hidden));
  ok('TIM 回到原本的材質（灰／紫／淺藍）', await page.evaluate(() => { let n = 0, bad = 0; RRU3D.dbg.scene.traverse(o => { if (o.isMesh && o.userData.kind === 'tim') { n++; if (o.material !== o.userData.mat) bad++; } }); return n > 0 && bad === 0; }));
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  ok('寫實模式重建：不算熱場（舊的也放掉）', await page.evaluate(() => RRU3D.dbg.tf() === null));

  ok('沒有 JS 錯誤', errors.length === 0, errors);
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
