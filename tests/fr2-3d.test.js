/*
 * FR2 3D 模擬視圖（viewer3dFr2.js）＋ BF IC 排法／元件相對高度自動帶入 —— headless 驗證（需要 WebGL＋three.js）
 * ---------------------------------------------------------------------------
 * 使用者定義（2026-12）：BF IC（AI-Thermal 類型 BFIC，一列、數量＝顆數）跟著天線陣列排成格子（每顆在它負責的天線單元正後方，
 * 預設每顆 4 × 8 個單元）、左右兩組之間有 HSK 分隔牆；元件相對高度自動帶「最上面那一列」（元件表鎖定＋✂）。
 *
 *   [A] 載入 FR2 專案：BF IC 排法（4 列 × 8 行、左右兩組）、元件相對高度＝最上面那一列（計算也用它）、元件表鎖定＋✂、載入後不是未存修改
 *   [B] ✂ 改成自己填 → layout3d_fr2.hgtFree、可以輸入、重算不會被蓋回；↺ 改回自動
 *   [C] 3D：FR1 的 3D 藏起來、FR2 檢視器建好；BF IC 32 顆在排法的位置、分隔牆、天線單元、鰭片片數＝計算、前蓋鰭片窗裡沒有＋窗旁斜切、熱管
 *   [D] 3D 側欄改 BF IC 設定（每顆負責的單元、排法、左右兩組、牆厚、回到預設）→ layout3d_fr2.bf → 重算（高度跟著變）、算未存修改
 *   [E] 存檔寫 layout3d_fr2、重新載入還原；全部回到預設再存 → 寫 {} 清掉
 *   [F] 匯出／匯入專案檔帶著 layout3d_fr2
 *   [G] FR1 專案：照 FR1 的 3D、不寫 layout3d_fr2
 *   [H] 檢視器操作：部件顯示、爆炸、視角鈕、透視、滑到 BF IC 看資訊
 *
 * 執行：
 *   npx http-server . -p 8123 -c-1 &      # 於 repo 根目錄
 *   THREE_DIR=<three@0.170.0 的本機副本（build/、jsm/）> node tests/fr2-3d.test.js   # 沒給 THREE_DIR 就連 CDN
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const fs = require('fs'), path = require('path');

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '';
const THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 900) : '')); }
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-6);

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'],
    env: Object.assign({}, process.env, { LANG: 'C.UTF-8', LC_ALL: 'C.UTF-8' }) }));
  const ctx = await browser.newContext({ viewport: { width: 1600, height: 1000 }, acceptDownloads: true });
  const page = await ctx.newPage();
  const root = BASE.replace(/index\.html$/, '');
  await page.route('**', r => {
    const u = r.request().url(), m = u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/(build|examples\/jsm)\/(.+)$/);
    if (m && THREE_DIR) return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(THREE_DIR, m[1] === 'build' ? 'build' : 'jsm', m[2])) });
    if (m || u.startsWith(root)) return r.continue();
    return r.abort();
  });
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.XLSX = { utils:{book_new:()=>({}),aoa_to_sheet:()=>({}),book_append_sheet(){}}, writeFile(){} };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m));
    window.confirm = () => true;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0 && window.Fr2Calc);

  // 假資料庫：FR2 專案（32 顆 BF IC、天線陣列 112 × 480）＋FR1 專案
  await page.evaluate(() => {
    const c = o => Object.assign({ Qty: 1, 'Power(W)': 1, 'Height(mm)': 100, 'Limit(C)': 105, R_jc: 1, Board_Type: 'Thermal Via', TIM_Type: 'Pad', Pad_L: 6, Pad_W: 6 }, o);
    const fr2 = {
      rf: [c({ Component: 'ADMV49281', Type: 'BFIC', Qty: 32, 'Power(W)': 3.8, R_jc: 3, 'Limit(C)': 110 }), c({ Component: 'UDC', Type: 'UDC', Qty: 2, 'Power(W)': 3, 'Height(mm)': 40 })],
      digital: [c({ Component: 'FPGA', 'Power(W)': 120, 'Height(mm)': 260, Pad_L: 35, Pad_W: 35, Board_Type: 'IC top', R_jc: 0.15 }), c({ Component: 'DDR', Qty: 4, 'Power(W)': 0.8, 'Height(mm)': 230, Board_Type: 'IC top', R_jc: 3, 'Limit(C)': 95 })],
      pwr: [c({ Component: 'DC-DC', Qty: 3, 'Power(W)': 8, 'Height(mm)': 30, Board_Type: 'IC top', R_jc: 2 })],
    };
    const gp = {}; PROJECT_GLOBAL_KEYS.forEach(k => gp[k] = G[k]); gp.fin_tech_selector_v2 = G.fin_tech_selector_v2;
    const gp2 = Object.assign({}, gp, { fr2_rf_L: 200, fr2_rf_W: 520, fr2_ant_L: 112, fr2_ant_W: 480, fr2_dg_L: 220, fr2_dg_W: 520, fr2_dg_side: 'top', fr2_ov: 30,
      fr2_pw_L: 60, fr2_pw_W: 200, fr2_pw_side: 'bottom', fr2_hp_n: 4 });
    FR2_GLOBAL_KEYS.forEach(k => { if (!(k in gp2)) gp2[k] = DEFAULT_CONFIG.global_params[k]; });
    const comps = JSON.parse(JSON.stringify({ rf: components.rf, digital: components.digital, pwr: components.pwr }));
    window.__db = { projects: {
      F2: { project_name: '毫米波 BF IC 案', band: 'FR2', global_params: gp2, rf_data: fr2.rf, digital_data: fr2.digital, pwr_data: fr2.pwr,
            thermal_specs: { ADMV49281: { heatSourceSize: '9x7', heatSourceHeight: '1.2' } } },
      F1: { project_name: 'Sub-6 案', global_params: Object.assign({}, gp), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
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

  console.log('\n[A] 載入 FR2 專案：BF IC 排法與元件相對高度');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(0); });
  const A = await page.evaluate(() => {
    const bp = bfPlanNow, pl = bp && bp.plan, bf = components.rf.find(c => c.Component === 'ADMV49281');
    const row = calcResults.rows.find(r => r.Component === 'ADMV49281');
    const cell = Array.from(document.querySelectorAll('#tab0 td[data-col="Height(mm)"]')).find(td => td.querySelector('.kcp-hlock'));
    return { fr2: !!calcResults.fr2, blocked: calcResults.blocked, r: pl && pl.r, c: pl && pl.c, split: pl && pl.split, sx: pl && pl.sx, sz: pl && pl.sz,
      topX: pl && pl.topX, btm: G.Btm, hgt: bf['Height(mm)'], rowH: row && row['Height(mm)'], chips: bp && bp.rows[0].chips.length,
      cell: cell ? cell.textContent : null, cut: !!(cell && cell.querySelector('button')), dirty: projectIsDirty(),
      udc: components.rf.find(c => c.Component === 'UDC')['Height(mm)'] };
  });
  ok('FR2 計算、沒有擋下', A.fr2 && !A.blocked, A);
  ok('BF IC 32 顆 → 4 列 × 8 行、每顆 4 × 8 單元、左右兩組', A.r === 4 && A.c === 8 && A.sx === 4 && A.sz === 8 && A.split && A.chips === 32, A);
  ok('元件相對高度＝最上面那一列（外殼座標 − Bottom 邊距），計算也用它', near(A.hgt, Math.round((A.topX - A.btm) * 10) / 10, 1e-9) && A.rowH === A.hgt && A.hgt !== 100, A);
  ok('BF IC 以外的元件高度不動（UDC 40）', A.udc === 40, A);
  ok('元件表：高度格鎖定（自動 · BF IC 最上面那一列）＋✂', A.cell && /BF IC 最上面那一列/.test(A.cell) && A.cut, A.cell);
  ok('載入後不是未存修改（自動帶入的高度當作載入時的狀態）', A.dirty === false, A);

  console.log('\n[B] ✂ 改成自己填、↺ 改回自動');
  const B = await page.evaluate(() => {
    const i = components.rf.findIndex(c => c.Component === 'ADMV49281'), cid = components.rf[i]._cid, auto = components.rf[i]['Height(mm)'];
    bfHgtUnlock('rf', i);
    const free = !!(layout3dFr2 && layout3dFr2.hgtFree && layout3dFr2.hgtFree[cid]);
    updateCompNum('rf', i, 'Height(mm)', '150');
    recalc();
    const h1 = components.rf[i]['Height(mm)'], row1 = calcResults.rows.find(r => r.Component === 'ADMV49281')['Height(mm)'];
    const td = Array.from(document.querySelectorAll('#tab0 td[data-col="Height(mm)"]')).find(t => t.querySelector('.bf-relock'));
    const inp = td && td.querySelector('input'), relock = td ? td.textContent : '';
    const dirty = projectIsDirty();
    bfHgtRelock('rf', i);
    return { free, h1, row1, inp: inp ? inp.value : null, relock, dirty, back: components.rf[i]['Height(mm)'], auto, l3f: JSON.stringify(layout3dFr2) };
  });
  ok('✂ → layout3d_fr2.hgtFree[cid]＝true', B.free, B);
  ok('自己填 150 → 重算不會被蓋回、計算用 150', B.h1 === 150 && B.row1 === 150, B);
  ok('自己填時是輸入框＋「↺ 自動（…mm）」', B.inp === '150' && /↺ 自動/.test(B.relock), B);
  ok('算未存修改', B.dirty === true, B);
  ok('↺ → 回到自動的高度、hgtFree 清掉', B.back === B.auto && B.l3f === 'null', B);

  console.log('\n[C] 3D 檢視器');
  await page.evaluate(() => switchTab(3));
  await page.waitForFunction(() => window.RRU3DFR2 && RRU3DFR2.dbg.built(), null, { timeout: 90000 });
  await page.waitForTimeout(400);
  const C = await page.evaluate(() => {
    const b = RRU3DFR2.dbg.built(), P = RRU3DFR2.dbg.P(), pl = bfPlanNow.plan, f = calcResults.fr2;
    const vis = id => { const el = document.getElementById(id); return !!el && !el.hidden && el.getClientRects().length > 0; };
    const chipsSame = P.bf.rows[0].chips.every((ch, i) => ch.x === pl.chips[i].x && ch.z === pl.chips[i].z);
    return { fr1: vis('tab3-3d'), fr2: vis('tab3-fr2'), bf: b.bf, chipsSame, wall: b.wall, plWall: pl.wallRect, ant: b.ant, elem: pl.elemRows * pl.elemCols,
      rearFins: b.rearFins, rearNf: f.rear.nf, rearFH: f.rear.FH, frontFins: b.frontFins, frontNf: f.front.nf, frontFH: f.front.FH,
      inWin: b.frontInWin, cham: b.frontChamfer, win: !!f.lay.win, pipes: b.pipes, arr: f.lay.arr, hpN: f.hp.n, L: b.L, W: b.W, layL: f.lay.L, layW: f.lay.W,
      side: document.querySelector('#f3d-bf').textContent, sum: document.querySelector('#f3d-sum').textContent };
  });
  ok('FR1 的 3D 藏起來、FR2 檢視器顯示', !C.fr1 && C.fr2, C);
  ok('外殼長寬＝計算（L × W）', C.L === C.layL && C.W === C.layW, C);
  ok('BF IC 32 顆、位置＝工具算的排法', C.bf === 32 && C.chipsSame, C);
  ok('HSK 分隔牆在排法的位置（從後殼內面長到 RF 板）', C.wall && near(C.wall.z0, C.plWall.z0) && near(C.wall.z1, C.plWall.z1) && near(C.wall.x0, C.plWall.x0) && C.wall.y1 > C.wall.y0, C);
  ok('天線單元 16 × 64 ＝ 1024', C.ant === 1024 && C.elem === 1024, C);
  ok('後殼／前蓋鰭片片數＝計算（有鰭片時）', C.rearFH > 0 && C.rearFins === C.rearNf && C.frontFH > 0 && C.frontFins === C.frontNf, C);
  ok('前蓋鰭片：塑膠窗裡沒有、窗旁照掃描角斜切（有斜切的取樣點）', C.win && C.inWin > 0 && C.cham > 0, C);
  ok('熱管 4 支、平均放在 BF IC 陣列的長度範圍裡', C.pipes.length === 4 && C.hpN === 4 && C.pipes.every(p => p.x > C.arr.x0 && p.x < C.arr.x1), C.pipes);
  ok('側欄：BF IC 排列（4 列 × 8 行、天線單元、分組）與整機數字', /4 列 × 8 行/.test(C.side) && /16 × 64/.test(C.side) && /左右兩組/.test(C.side) && /外形 L × W × H/.test(C.sum), C.side.slice(0, 200));

  console.log('\n[D] 3D 側欄改 BF IC 設定');
  const setInp = async (sel, v) => page.evaluate(([s, v]) => { const el = document.querySelector(s); if (el.type === 'checkbox') el.checked = v; else el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
  const h0 = await page.evaluate(() => components.rf.find(c => c.Component === 'ADMV49281')['Height(mm)']);
  await setInp('#f3d-bf-sa', '2'); await setInp('#f3d-bf-sb', '2');
  await page.waitForTimeout(300);
  const D1 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), sub: bfPlanNow.plan.sub, r: bfPlanNow.plan.r, c: bfPlanNow.plan.c,
    h: components.rf.find(c => c.Component === 'ADMV49281')['Height(mm)'], dirty: projectIsDirty(), built: RRU3DFR2.dbg.built().ant, side: document.querySelector('#f3d-bf').textContent }));
  ok('每顆負責 2 × 2 → layout3d_fr2.bf.sub、排法重算、3D 跟著換', D1.bf === '{"sub":[2,2]}' && D1.sub.join() === '2,2' && D1.built === D1.r * D1.c * 4, D1);
  ok('BF IC 的高度跟著新的排法、算未存修改', D1.dirty && (D1.r !== 4 ? D1.h !== h0 : true), { D1, h0 });
  const D2 = await page.evaluate(() => { const s = document.querySelector('#f3d-bf-grid'), o = Array.from(s.options).find(o => o.value !== 'auto' && o.value.split(',')[0] !== String(bfPlanNow.plan.r));
    s.value = o.value; s.dispatchEvent(new Event('change', { bubbles: true })); return o.value; });
  await page.waitForTimeout(300);
  const D2r = await page.evaluate(() => ({ grid: layout3dFr2.bf.grid, manual: bfPlanNow.plan.manual, r: bfPlanNow.plan.r, c: bfPlanNow.plan.c, tag: document.querySelector('#f3d-bf .tag.man') ? 1 : 0 }));
  ok('排法選手動 → layout3d_fr2.bf.grid、標「手動」', D2r.grid.join() === D2 && D2r.manual && D2r.r + ',' + D2r.c + ',' === D2.slice(0, String(D2r.r).length + String(D2r.c).length + 2) && D2r.tag === 1, { D2, D2r });
  await page.evaluate(() => { const b = document.querySelector('#f3d-bf-reset'); b.click(); });
  await page.waitForTimeout(300);
  await setInp('#f3d-bf-split', false);
  await page.waitForTimeout(300);
  const D3 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), split: bfPlanNow.plan.split, wall: RRU3DFR2.dbg.built().wall }));
  ok('不分組 → split:false、沒有分隔牆', D3.bf === '{"split":false}' && !D3.split && !D3.wall, D3);
  await setInp('#f3d-bf-split', true); await page.waitForTimeout(200);
  await setInp('#f3d-bf-wall', '5'); await page.waitForTimeout(300);
  const D4 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), w: RRU3DFR2.dbg.built().wall }));
  ok('牆厚 5 mm → bf.wall＝5、3D 的牆 5 mm', D4.bf === '{"wall":5}' && D4.w && near(D4.w.z1 - D4.w.z0, 5), D4);
  await setInp('#f3d-bf-wall', 'abc'); await page.waitForTimeout(200);
  const D5 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), v: document.querySelector('#f3d-bf-wall').value }));
  ok('亂打 → 放回原值、不寫入', D5.bf === '{"wall":5}' && D5.v === '5', D5);
  await page.evaluate(() => document.querySelector('#f3d-bf-reset').click()); await page.waitForTimeout(300);
  const D6 = await page.evaluate(() => ({ l3f: JSON.stringify(layout3dFr2), r: bfPlanNow.plan.r, c: bfPlanNow.plan.c }));
  ok('回到預設 → layout3d_fr2 清掉、回到 4 × 8', D6.l3f === 'null' && D6.r === 4 && D6.c === 8, D6);

  console.log('\n[E] 存檔與重新載入');
  await setInp('#f3d-bf-sa', '2'); await setInp('#f3d-bf-sb', '2'); await page.waitForTimeout(300);
  const E = await page.evaluate(async () => {
    const i = components.rf.findIndex(c => c.Component === 'ADMV49281'), cid = components.rf[i]._cid;
    bfHgtUnlock('rf', i);
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F2'), saved = w && w.f.layout3d_fr2;
    layout3dFr2 = null; await cloudLoadOne('F2');
    const back = JSON.stringify(layout3dFr2), dirty = projectIsDirty();
    // 全部回到預設 → 寫 {} 清掉
    layout3dFr2 = null; recalc();
    window.__writes = []; await cloudSaveProject();
    const w2 = window.__writes.find(x => x.c === 'projects' && x.id === 'F2');
    return { saved: JSON.stringify(saved), cid, back, dirty, cleared: w2 && JSON.stringify(w2.f.layout3d_fr2), band: w && ('band' in w.f) };
  });
  ok('存檔寫 layout3d_fr2（bf.sub＋hgtFree），不寫 band', E.saved === JSON.stringify({ bf: { sub: [2, 2] }, hgtFree: { [E.cid]: true } }) && E.band === false, E);
  ok('重新載入 → 還原、不是未存修改', E.back === E.saved && E.dirty === false, E);
  ok('全部回到預設再存 → layout3d_fr2 寫 {} 清掉', E.cleared === '{}', E);

  console.log('\n[F] 匯出／匯入專案檔');
  const F = await page.evaluate(async () => {
    layout3dFr2 = { bf: { wall: 4 } }; recalc();
    let blob = null; const orig = URL.createObjectURL; URL.createObjectURL = x => { blob = x; return 'blob:test'; };
    const click = HTMLAnchorElement.prototype.click; HTMLAnchorElement.prototype.click = function () {};
    try { saveProject(); } finally { URL.createObjectURL = orig; HTMLAnchorElement.prototype.click = click; }
    const exported = JSON.parse(await blob.text());
    layout3dFr2 = null; recalc();
    handleFileLoad({ target: { files: [new File([JSON.stringify(exported)], 'x.json', { type: 'application/json' })], value: '' } });
    for (let k = 0; k < 60 && !layout3dFr2; k++) await new Promise(r => setTimeout(r, 100));
    return { ex: JSON.stringify(exported.layout3d_fr2), band: exported.band, back: JSON.stringify(layout3dFr2), fr2: isFr2() };
  });
  ok('匯出檔帶 layout3d_fr2 與 band、匯入後還原', F.ex === '{"bf":{"wall":4}}' && F.band === 'FR2' && F.back === F.ex && F.fr2, F);

  console.log('\n[G] FR1 專案');
  const G1 = await page.evaluate(async () => {
    await cloudLoadOne('F1'); switchTab(3);
    await new Promise(r => setTimeout(r, 300));
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F1');
    const vis = id => { const el = document.getElementById(id); return !!el && !el.hidden && el.getClientRects().length > 0; };
    return { l3f: w && ('layout3d_fr2' in w.f), fr1: vis('tab3-3d'), fr2: vis('tab3-fr2'), plan: bfPlanNow };
  });
  ok('FR1：照 FR1 的 3D（FR2 檢視器藏起來）、沒有 BF IC 排法、不寫 layout3d_fr2', G1.fr1 && !G1.fr2 && G1.plan === null && G1.l3f === false, G1);

  console.log('\n[H] 檢視器操作');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.P() && RRU3DFR2.dbg.P().key === 'F2');
  await page.waitForTimeout(300);
  const H1 = await page.evaluate(() => {
    const box = document.querySelector('#f3d-parts input[data-part="front"]'); box.checked = false; box.dispatchEvent(new Event('change', { bubbles: true }));
    const g = RRU3DFR2.dbg.groups(); box.checked = true; box.dispatchEvent(new Event('change', { bubbles: true }));
    document.querySelector('.f3d [data-st="exp"]').click();
    const e = RRU3DFR2.dbg.groups();
    document.querySelector('.f3d [data-st="asm"]').click();
    const a = RRU3DFR2.dbg.groups();
    document.querySelector('.f3d [data-view="front"]').click();
    const pressed = document.querySelector('.f3d [data-view="front"]').getAttribute('aria-pressed');
    document.getElementById('f3d-t-xray').click();
    const xr = document.getElementById('f3d-t-xray').getAttribute('aria-pressed');
    return { front: g.front.vis, rearY: e.rear.y, frontY: e.front.y, rfY: e.rf.y, asmY: a.rear.y + a.front.y, pressed, xr, cur: RRU3DFR2.dbg.curView() };
  });
  ok('部件：取消勾選「前蓋＋鰭片」→ 藏起來', H1.front === false, H1);
  ok('爆炸：後殼往後、前蓋往前、RF 板不動；組裝回原位', H1.rearY < 0 && H1.frontY > 0 && H1.rfY === 0 && H1.asmY === 0, H1);
  ok('視角「天線面」按下、透視開', H1.pressed === 'true' && H1.cur === 'front' && H1.xr === 'true', H1);
  // 滑到一顆 BF IC（透視中、從天線面看）
  const pt = await page.evaluate(() => { const ch = RRU3DFR2.dbg.P().bf.rows[0].chips[0], b = RRU3DFR2.dbg.built();
    ['front', 'radome', 'rf', 'ant', 'dg', 'pw'].forEach(k => { RRU3DFR2.dbg.SHOW[k] = false; }); RRU3DFR2.dbg.applyShow();
    return RRU3DFR2.dbg.screenOf(ch.x, -3, ch.z); });
  await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(250); await page.mouse.move(pt.x + 1, pt.y); await page.waitForTimeout(250);
  const H2 = await page.evaluate(() => { const t = document.getElementById('f3d-tip'); return { hidden: t.hidden, txt: t.textContent }; });
  ok('滑到 BF IC → 名稱、第幾列第幾行、Tc／Tj／裕度', !H2.hidden && /ADMV49281/.test(H2.txt) && /第 1 列、第 1 行/.test(H2.txt) && /Tj/.test(H2.txt) && /裕度/.test(H2.txt), H2);

  ok('沒有頁面錯誤', errors.length === 0, errors);
  console.log('\n' + (fail ? '❌' : '✅') + ' FR2 3D：' + pass + ' 通過，' + fail + ' 失敗');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
