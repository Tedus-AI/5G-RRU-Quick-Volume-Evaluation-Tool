/*
 * FR2 3D 模擬視圖（viewer3dFr2.js）＋ BF IC 排法／元件相對高度自動帶入 —— headless 驗證（需要 WebGL＋three.js）
 * ---------------------------------------------------------------------------
 * 使用者定義（2026-12）：BF IC（AI-Thermal 類型 BFIC，一列、數量＝顆數）跟著天線陣列排成格子（每顆在它負責的天線單元正後方，
 * 預設每顆 4 × 8 個單元）、H／V 極化各一半（左右或上下兩組）之間有 HSK 分隔牆；元件相對高度自動帶「最上面那一列」（元件表鎖定＋✂）。
 *
 *   [A] 載入 FR2 專案：BF IC 排法（4 列 × 8 行、左右兩組）、元件相對高度＝最上面那一列（計算也用它）、元件表鎖定＋✂、載入後不是未存修改
 *   [B] ✂ 改成自己填 → layout3d_fr2.hgtFree、可以輸入、重算不會被蓋回；↺ 改回自動
 *   [C] 3D：FR1 的 3D 藏起來、FR2 檢視器建好；BF IC 32 顆在排法的位置、分隔牆、天線單元、鰭片片數＝計算、前蓋鰭片窗裡沒有＋窗旁斜切、沒有熱管
 *   [D] 3D 側欄改 BF IC 設定（每顆負責的單元、排法、分組、牆厚、回到預設）→ layout3d_fr2.bf → 重算（高度跟著變）、算未存修改
 *   [E] 存檔寫 layout3d_fr2、重新載入還原；全部回到預設再存 → 寫 {} 清掉
 *   [F] 匯出／匯入專案檔帶著 layout3d_fr2
 *   [G] FR1 專案：照 FR1 的 3D、不寫 layout3d_fr2
 *   [H] 檢視器操作（FR1 的工具列整套）：部件（複選）、爆炸、拆機攤開、翻轉、正視圖、透視、滑到 BF IC 看資訊
 *   [I] 熱分佈（三片板子的熱場、圖例）、剖面、PDF、全螢幕、標籤、報告用的 3D 圖
 *   [J] 移動：側欄橫向／元件相對高度、R 轉向、H 隱藏、拖曳 → layout3d_fr2.posW／turn、存檔還原
 *   [K] 參數控制台的排列：標籤、疊的順序、平面排列小圖
 *   [L] 實際疊構（前蓋 → RF → Digital＋PWR → 後殼）與熱往哪一面：板子位置、爆炸順序、元件依自己走的那一面放、
 *       凸台／本體穿過另一片板子的提醒、熱往前蓋的凸台在天線掃描範圍的提醒、元件設定改走另一面、全部熱往後殼 → 前蓋不長鰭片
 *   [M] 合板（沒有 PWR 板，PWR 的元件在 Digital 板上）與平對接（同一層、對齊一面、連接器跨在兩片之間）、單面散熱・整片塑膠罩（沒有金屬前蓋）
 *   [N] BF IC 分組（H／V 極化各一半，哪一半是 H 不指定）：上下各半（牆沿寬度、高度跟著變）、排法小圖與圖例、存檔還原、
 *       舊資料的 pol 清掉、兩列照順序各自一組（高度各自算）
 *   [O] BF IC 調整：原地轉 90°、列距／行距（兩格）、整組離 RF 板邊（預設置中）、亂打放回、清空回自動、存檔還原、每一格的「自動／置中」鈕、回到預設
 *   [P] 一列多顆（DDR × 4）：每一顆在 3D 自己的長度位置（layout3d_fr2.posL，只改 3D、溫度不變）、比元件相對高度高的提醒＋一鍵改、
 *       方向鍵只動這一顆、清空回到跟著、存檔還原、整列 ↺
 *   [Q] 天線陣列跟著 BF IC（使用者的設計圖）：天線單元照單元間距（含 dummy）、BF IC 分頁「兩組中間多空 N 排」、十字形塑膠窗的前蓋開口（照合起來的輪廓）
 *   [R] 天線掃描範圍（半透明示意）：軸心＝每組 H／V 極化的中心、頂邊照掃描角、不進 AO／點不到／不算外框、工具列開關、標籤鈕、攤開不畫、報告不畫、改掃描角重建
 *   [S] 陣列手填 → 3D「BF IC」分頁的「↺ 改成跟著 BF IC」（BF IC 留在原地）；固定的座標按「置中」一定清得掉
 *       （[A]–[P] 的專案是手填陣列 fr2_ant_manual:true）
 *   [W] 數位 I/O：預設清單、側欄改位置／類型／增刪、SFP 光口跟籠子綁在一起、補肉、拖曳／方向鍵、隱藏、標籤、存檔還原（刪光也留得住）、重設、PDF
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
    // 平面排列（座標：板子左下角離 RF 板左下角）：Digital 在 RF 上方、重疊 30（x 170、置中 z 0）；PWR 自由位置、在 RF 下方置中（x −60、z 160）
    const gp2 = Object.assign({}, gp, { fr2_rf_L: 200, fr2_rf_W: 520, fr2_ant_L: 112, fr2_ant_W: 480, fr2_dg_L: 220, fr2_dg_W: 520, fr2_dg_x: 170, fr2_dg_z: 0,
      fr2_pw_L: 60, fr2_pw_W: 200, fr2_pw_mode: 'free', fr2_pw_x: -60, fr2_pw_z: 160, fr2_dg_side: 'top', fr2_ov: 30,
      fr2_ant_manual: true });   // 這一組測試的天線陣列是手填的 112 × 480（BF IC 排進去）；陣列跟著 BF IC 推算見 [Q]
    FR2_GLOBAL_KEYS.forEach(k => { if (!(k in gp2)) gp2[k] = DEFAULT_CONFIG.global_params[k]; });
    const comps = JSON.parse(JSON.stringify({ rf: components.rf, digital: components.digital, pwr: components.pwr }));
    window.__db = { projects: {
      F2: { project_name: '毫米波 BF IC 案', band: 'FR2', global_params: gp2, pcb_thickness: { RF: 2.4, Digital: 1.6, PWR: 1.6 }, rf_data: fr2.rf, digital_data: fr2.digital, pwr_data: fr2.pwr,
            thermal_specs: { ADMV49281: { heatSourceSize: '9x7', heatSourceHeight: '1.2' } } },
      F1: { project_name: 'Sub-6 案', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: Object.assign({}, gp), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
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
    const chipsSame = P.bf.rows[0].chips.length === pl.chips.length && pl.chips.every(ch => P.bf.rows[0].chips.some(q => q.x === ch.x && q.z === ch.z));   // 分組時依組別分給每一列（順序不同）
    return { fr1: vis('tab3-3d'), fr2: vis('tab3-fr2'), bf: b.bf, chipsSame, wall: b.wall, plWall: pl.wallRect, ant: b.ant, elem: pl.elemRows * pl.elemCols,
      rearFins: b.rearFins, rearNf: f.rear.nf, rearFH: f.rear.FH, frontFins: b.frontFins, frontNf: f.front.nf, frontFH: f.front.FH,
      inWin: b.frontInWin, cham: b.frontChamfer, win: !!f.lay.win, pipes: b.pipes, arr: f.lay.arr, hp: 'hp' in f, L: b.L, W: b.W, layL: f.lay.L, layW: f.lay.W,
      side: document.querySelector('#f3d-bf').textContent, sum: document.querySelector('#f3d-sum').textContent };
  });
  ok('FR1 的 3D 藏起來、FR2 檢視器顯示', !C.fr1 && C.fr2, C);
  ok('外殼長寬＝計算（L × W）', C.L === C.layL && C.W === C.layW, C);
  ok('BF IC 32 顆、位置＝工具算的排法', C.bf === 32 && C.chipsSame, C);
  ok('HSK 分隔牆在排法的位置（從後殼內面長到 RF 板）', C.wall && near(C.wall.z0, C.plWall.z0) && near(C.wall.z1, C.plWall.z1) && near(C.wall.x0, C.plWall.x0) && C.wall.y1 > C.wall.y0, C);
  ok('天線單元 16 × 64 ＝ 1024', C.ant === 1024 && C.elem === 1024, C);
  ok('後殼／前蓋鰭片片數＝計算（有鰭片時）', C.rearFH > 0 && C.rearFins === C.rearNf && C.frontFH > 0 && C.frontFins === C.frontNf, C);
  ok('前蓋鰭片：塑膠窗裡沒有、窗旁照掃描角斜切（有斜切的取樣點）', C.win && C.inWin > 0 && C.cham > 0, C);
  ok('熱管不參與計算 → 不畫、計算結果也沒有熱管（使用者 2026-12）', C.pipes.length === 0 && !C.hp, C.pipes);
  ok('側欄：BF IC 排列（4 列 × 8 行、天線單元、分組）與整機數字', /4 列 × 8 行/.test(C.side) && /16 × 64/.test(C.side) && /左右各半：左半 16 顆、右半 16 顆 · 牆 3/.test(C.side) && !/極化在/.test(C.side) && /外形 L × W × H/.test(C.sum), C.side.slice(0, 200));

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
  await setInp('#f3d-bf-axis', 'none');
  await page.waitForTimeout(300);
  const D3 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), split: bfPlanNow.plan.split, wall: RRU3DFR2.dbg.built().wall }));
  ok('不分組 → split:false、沒有分隔牆', D3.bf === '{"split":false}' && !D3.split && !D3.wall, D3);
  await setInp('#f3d-bf-axis', 'lr'); await page.waitForTimeout(200);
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

  console.log('\n[H] 檢視器操作（FR1 的工具列整套搬過來）');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.P() && RRU3DFR2.dbg.P().key === 'F2');
  await page.waitForTimeout(300);
  const H0 = await page.evaluate(() => {
    const q = s => !!document.querySelector('.f3d ' + s);
    return { st: ['asm', 'exp', 'flat'].every(k => q('[data-state="' + k + '"]')), solo: ['front', 'dg', 'rf', 'pw', 'rear'].every(k => q('[data-solo="' + k + '"]')),
      mode: ['real', 'therm', 'xray'].every(k => q('[data-mode="' + k + '"]')), tools: ['t-pflip', 't-dim', 't-lbl', 't-sec', 't-flip', 't-up', 't-shot', 't-pdf', 't-fs', 't-save', 't-edit', 't-ortho'].every(id => !!document.getElementById('f3d-' + id)),
      cube: q('.vc-f[data-std="top"]') && q('[data-roll="1"]') && q('[data-pan="c"]'), tabs: Array.from(document.querySelectorAll('.f3d [data-tab]')).map(b => b.dataset.tab).join(),
      save: !document.getElementById('f3d-t-save').disabled };
  });
  ok('工具列：狀態／部件（前蓋、Digital、RF、PWR、後殼）／顯示／工具／視窗／編輯、視角方塊', H0.st && H0.solo && H0.mode && H0.tools && H0.cube && H0.save, H0);
  ok('側欄分頁：元件、BF IC、I/O、疊板、鰭片、熱分佈、假設、模型', H0.tabs === 'comp,bf,io,stk,fin,therm,asm,model', H0.tabs);
  const H1 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, P = () => D.PARTS(), y = k => P()[k].position.y;
    document.querySelector('.f3d [data-solo="front"]').click();
    const solo = { front: P().front.visible, rear: P().rear.visible, dg: P().dg.visible, st: JSON.stringify(D.state.solo) };
    document.querySelector('.f3d [data-solo="rear"]').click();
    const multi = JSON.stringify(D.state.solo);
    document.querySelector('.f3d [data-solo=""]').click();
    document.querySelector('.f3d [data-state="exp"]').click(); D.settle();
    const e = { rear: y('rear'), front: y('front'), dg: y('dg'), rf: y('rf'), pw: y('pw'), tags: D.btags().filter(t => t.visible && !t.userData.datum).length, datum: D.btags().some(t => t.visible && t.userData.datum) };
    document.querySelector('.f3d [data-state="flat"]').click(); D.settle();
    const f = { z: ['front', 'rf', 'dg', 'pw', 'rear'].map(k => D.wbox(k)), titles: D.titles().filter(t => t.visible).length, frontFlip: Math.abs(P().front.quaternion.x) > 0.99 };
    document.querySelector('.f3d [data-state="asm"]').click(); D.settle();
    const a = ['front', 'dg', 'rf', 'pw', 'rear'].every(k => P()[k].position.length() < 1e-6);
    document.getElementById('f3d-t-pflip').click(); D.settle();
    const fl = { q: Math.abs(P().rear.quaternion.x), same: Math.abs(P().rear.quaternion.x - P().front.quaternion.x) < 1e-6 };
    document.getElementById('f3d-t-pflip').click(); D.settle();
    document.querySelector('.f3d .vc-f[data-std="top"]').click(); D.settle();
    const v = { cur: D.curView(), ortho: D.ortho() };
    document.querySelector('.f3d [data-mode="xray"]').click();
    const xr = document.querySelector('.f3d [data-mode="xray"]').getAttribute('aria-pressed');
    document.querySelector('.f3d [data-mode="real"]').click();
    return { solo, multi, e, f, a, fl, v, xr };
  });
  ok('部件：只看前蓋 → 其他藏起來；再按後殼＝複選', H1.solo.front && !H1.solo.rear && !H1.solo.dg && H1.multi === '["front","rear"]', H1);
  ok('爆炸：由下往上 後殼 → Digital＋PWR（同一層）→ RF（不動）→ 前蓋；五片標籤＋「基準 0」標籤顯示', H1.e.rear < H1.e.dg && H1.e.dg === H1.e.pw && H1.e.dg < 0 && H1.e.rf === 0 && H1.e.front > 0 && H1.e.tags === 5 && H1.e.datum, H1.e);
  ok('拆機攤開：五件沿寬度並排（不重疊、都落在地上）、前蓋翻面、①～⑤ 標題', H1.f.z.every((b, i) => i === 0 || b[0][2] > H1.f.z[i - 1][1][2]) && H1.f.z.every(b => Math.abs(b[0][1] - H1.f.z[0][0][1]) < 0.5) && H1.f.frontFlip && H1.f.titles === 5, H1.f);
  ok('組裝回原位；翻轉＝整組一起翻', H1.a && H1.fl.q > 0.99 && H1.fl.same, H1);
  ok('正視圖（上）＝正交；透視鈕按下', H1.v.cur === 'top' && H1.v.ortho && H1.xr === 'true', H1);
  // 滑到一顆 BF IC：只看 RF 板、從下面（後殼那一面）看
  await page.evaluate(() => { document.querySelector('.f3d [data-solo="rf"]').click(); document.querySelector('.f3d .vc-f[data-std="bottom"]').click(); RRU3DFR2.dbg.settle(); });
  await page.waitForTimeout(300);
  const pt = await page.evaluate(() => RRU3DFR2.dbg.screenOfKey('c:' + RRU3DFR2.dbg.LAY().inst.find(o => o.bf && o.bf.row === 0 && o.bf.col === 0).key));
  await page.mouse.move(pt.x, pt.y); await page.waitForTimeout(250); await page.mouse.move(pt.x + 1, pt.y); await page.waitForTimeout(300);
  const H2 = await page.evaluate(() => { const t = document.getElementById('f3d-tip'); return { hidden: t.hidden, txt: t.textContent }; });
  ok('滑到 BF IC → 名稱、第幾列第幾行、Tc／Tj／裕度', !H2.hidden && /ADMV49281/.test(H2.txt) && /第 1 列、第 1 行/.test(H2.txt) && /Tj/.test(H2.txt) && /裕度/.test(H2.txt), H2);
  await page.mouse.move(5, 5);
  await page.evaluate(() => { document.querySelector('.f3d [data-solo=""]').click(); RRU3DFR2.dbg.frame('iso', true); });

  console.log('\n[I] 熱分佈、剖面、PDF、全螢幕、標籤');
  const I1 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg; D.modeSet('therm');
    const F = D.tf(), parts = D.thermParts(), r = D.tfRange(), lg = !document.getElementById('f3d-legend').hidden, tab = D.tab();
    let tv = 0; D.holder.traverse(o => { if (o.material && o.material.customProgramCacheKey && /tv/.test(o.material.customProgramCacheKey())) tv++; });
    const rf = D.LAY().inst.find(o => o.bf), f = D.compFaces(rf), row = D.P().rows.find(q => q.key === rf.row.key);
    return { layers: F ? F.st.map(q => !!q) : null, keys: parts.map(p => p.k).join(), r, lg, tab, tv, ta: f.Ta, tc: row.Tc, rear: D.rootT('rear', D.P().g.Btm), thb: D.P().rear.THB };
  });
  ok('熱分佈：三片板子都有熱場、圖例列出兩面散熱器＋三片板子、自動打開「熱分佈」分頁', I1.layers && I1.layers.every(Boolean) && /rbase/.test(I1.keys) && /fbase/.test(I1.keys) && /rf,dg,pw$/.test(I1.keys) && I1.lg && I1.tab === 'therm', I1);
  ok('殼體與鰭片用頂點溫度上色；BF IC 散熱面＝工具的 Tc；後殼基板底端＝THB', I1.tv > 0 && near(I1.ta, I1.tc, 1e-6) && near(I1.rear, I1.thb, 1e-9) && isFinite(I1.r[0]) && I1.r[1] > I1.r[0], I1);
  const I2 = await page.evaluate(() => { const D = RRU3DFR2.dbg; D.secToggle(true); const n = D.SEC.caps.length, st = document.getElementById('f3d-stackup').textContent; D.secToggle(false); D.modeSet('real'); return { n, st }; });
  ok('剖面：九組切面（殼體、天線罩、三片板子、三組元件）＋疊層清單（前蓋鰭片 → 後殼鰭片）', I2.n === 9 && /前蓋鰭片/.test(I2.st) && /後殼鰭片/.test(I2.st) && I2.st.indexOf('前蓋鰭片') < I2.st.indexOf('後殼鰭片'), I2);
  const I3 = await page.evaluate(async () => { document.getElementById('f3d-t-pdf').click(); for (let i = 0; i < 240 && (RRU3DFR2.dbg.pdfBusy() || !RRU3DFR2.dbg.pdf()); i++) await new Promise(r => setTimeout(r, 250));
    const p = RRU3DFR2.dbg.pdf(), imgs = document.querySelectorAll('#f3d-pdf-pages img').length; document.getElementById('f3d-pdf-x').click();
    return p ? { n: p.bytes.length, name: p.name, imgs, head: String.fromCharCode(...p.bytes.slice(0, 5)) } : null; });
  ok('輸出 PDF：兩頁 A4', I3 && I3.head === '%PDF-' && I3.imgs === 2 && I3.n > 20000 && /FR2_3D模型/.test(I3.name), I3);
  const I4 = await page.evaluate(() => { const D = RRU3DFR2.dbg, b = document.getElementById('f3d-t-fs'); b.click(); const on = D.fsOn() && document.querySelector('.f3d').classList.contains('f3d-fs'); b.click();
    const lbl0 = D.state.lbl; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l' })); const lbl1 = D.state.lbl; window.dispatchEvent(new KeyboardEvent('keydown', { key: 'l' }));
    const snap = RRU3DFR2.snapshot(400, 300); return { on, off: !D.fsOn(), lbl0, lbl1, snap: !!snap && snap.startsWith('data:image/jpeg') }; });
  ok('全螢幕開關、L 切換標籤、報告用的 3D 圖', I4.on && I4.off && I4.lbl0 === true && I4.lbl1 === false && I4.snap, I4);

  console.log('\n[J] 移動（側欄、拖曳、R、H）→ layout3d_fr2.posW／turn、元件相對高度寫回');
  const J1 = await page.evaluate(async () => {
    const D = RRU3DFR2.dbg, udc = components.rf.find(c => c.Component === 'UDC'), ddr = components.digital.find(c => c.Component === 'DDR');
    D.setTab('comp');
    const cx = document.querySelector('.f3d .cr[data-row="' + udc._cid + '"] .cx'); cx.click();
    const sub = document.querySelector('.f3d .cr.sub[data-row="' + udc._cid + '"][data-i="1"]'), inp = sub.querySelector('.c-w');
    inp.value = '50'; inp.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    const pw = JSON.stringify(layout3dFr2 && layout3dFr2.posW), o1 = D.LAY().inst.find(o => o.row.key === udc._cid && o.i === 1), rel = o1.z - o1.bd.r.z0;
    const h = document.querySelector('.f3d .cr[data-row="' + ddr._cid + '"] .c-h'); h.value = '200'; h.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 200));
    const dh = ddr['Height(mm)'], dirty = projectIsDirty();
    D.select('c:' + ddr._cid + '#0'); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'r' }));
    await new Promise(r => setTimeout(r, 200));
    const turn = JSON.stringify(layout3dFr2 && layout3dFr2.turn);
    D.select('c:' + ddr._cid + '#1'); window.dispatchEvent(new KeyboardEvent('keydown', { key: 'h' }));
    const hid = D.HIDEI.has('c:' + ddr._cid + '#1'), bar = !document.getElementById('f3d-hidebar').hidden;
    D.hideSet([...D.HIDEI], false); D.select(null);
    return { pw, rel, cid: udc._cid, dh, dirty, turn, ddr: ddr._cid, hid, bar };
  });
  ok('側欄橫向 50 → layout3d_fr2.posW[cid]＝[null, 50]、3D 跟著移', J1.pw === JSON.stringify({ [J1.cid]: [null, 50] }) && near(J1.rel, 50, 0.01), J1);
  ok('側欄改元件相對高度 → 寫回元件設定、算未存修改', J1.dh === 200 && J1.dirty, J1);
  ok('R → turn[cid]＝[90, 0, 0, 0]；H → 個別隱藏＋左下「已隱藏」', J1.turn === JSON.stringify({ [J1.ddr]: [90, 0, 0, 0] }) && J1.hid && J1.bar, J1);
  // 拖曳：只看 Digital 板、從上面看；開「移動」拖 FPGA
  await page.evaluate(() => { const D = RRU3DFR2.dbg; document.querySelector('.f3d [data-solo="dg"]').click(); document.querySelector('.f3d .vc-f[data-std="top"]').click(); D.settle(); D.setEdit(true); });
  await page.waitForTimeout(300);                       // 正交相機在下一格畫面才跟主相機同步 → 等一格再算螢幕座標
  const J2a = await page.evaluate(() => { const D = RRU3DFR2.dbg, o = D.LAY().inst.find(q => q.row.name === 'FPGA');
    return { key: o.key, x: o.x, z: o.z, pt: D.screenOfKey('c:' + o.key), h: components.digital.find(c => c.Component === 'FPGA')['Height(mm)'] }; });
  await page.mouse.move(J2a.pt.x, J2a.pt.y); await page.mouse.down(); await page.mouse.move(J2a.pt.x + 40, J2a.pt.y + 30, { steps: 8 }); await page.mouse.up();
  await page.waitForTimeout(500);
  const J2 = await page.evaluate(() => { const D = RRU3DFR2.dbg, c = components.digital.find(c => c.Component === 'FPGA'), o = D.LAY().inst.find(q => q.row.name === 'FPGA');
    const r = { h: c['Height(mm)'], pw: (layout3dFr2 && layout3dFr2.posW || {})[c._cid], x: o.x, z: o.z };
    D.setEdit(false); document.querySelector('.f3d [data-solo=""]').click(); return r; });
  ok('拖曳 FPGA：長度＝元件相對高度寫回、橫向寫進 posW', (J2.h !== J2a.h || Array.isArray(J2.pw)) && (Math.abs(J2.x - J2a.x) > 0.25 || Math.abs(J2.z - J2a.z) > 0.25), { J2a, J2 });
  const J3 = await page.evaluate(async () => {
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F2'), saved = w && w.f.layout3d_fr2;
    layout3dFr2 = null; await cloudLoadOne('F2');
    return { saved: JSON.stringify(saved && { posW: saved.posW, turn: saved.turn }), back: JSON.stringify({ posW: layout3dFr2.posW, turn: layout3dFr2.turn }), dirty: projectIsDirty(),
      p3: JSON.stringify(RRU3DFR2.dbg.P().key === 'F2' && Object.keys(RRU3DFR2.dbg.ed().posW).length) };
  });
  ok('存檔寫 posW／turn、重新載入還原（3D 也讀到）', J3.saved && J3.saved === J3.back && J3.dirty === false && J3.p3 !== '0', J3);

  console.log('\n[K] 參數控制台：排列看得懂（疊的順序＋平面排列小圖）');
  const K = await page.evaluate(() => {
    switchTab(0);
    const pl = document.getElementById('fr2-plan'), svg0 = pl.innerHTML;
    const lab = Array.from(document.querySelectorAll('#fr2-section label')).map(l => l.textContent).concat(Array.from(document.querySelectorAll('#fr2-section .sb-tabs [role=tab]')).map(b => b.title)).join('|');
    const order = document.getElementById('fr2-arch-note').textContent;
    const inp = document.getElementById('fr2_dg_z'), z0 = inp.value; inp.value = -5; inp.dispatchEvent(new Event('change')); recalc();
    const svg1 = pl.innerHTML; inp.value = z0; inp.dispatchEvent(new Event('change')); recalc();
    return { rects: (svg0.match(/<rect /g) || []).length, changed: svg0 !== svg1, lab, order, cap: pl.querySelector('.cap').textContent, txt: (svg0.match(/<text/g) || []).length };
  });
  ok('排列：整機架構（雙面／單面 × 疊板／平對接）、Digital 板位置（哪一邊＋跟 RF 重疊＋對齊哪一條邊＋再移）、PWR 板位置（分板／合板）、疊的順序寫出來',
     /整機架構/.test(K.lab) && /Digital 板位置（相對 RF 板）/.test(K.lab) && /Digital 在 RF 板哪一邊/.test(K.lab) && /跟 RF 重疊/.test(K.lab) && /對齊哪一條邊/.test(K.lab) &&
     /往(上|右)再移/.test(K.lab) && /PWR 板位置/.test(K.lab) && /上 → 下：前蓋 → RF → Digital＋PWR → 後殼/.test(K.order), K);
  ok('平面排列小圖：外殼、三片板子、陣列、塑膠窗、連接器；改位置即時重畫；沒有 SVG 文字（字在 HTML）', K.rects >= 6 && K.changed && K.txt === 0 && /I\/O 端/.test(K.cap), K);

  console.log('\n[L] 實際疊構與熱往哪一面');
  await page.evaluate(() => switchTab(3));
  await page.waitForFunction(() => RRU3DFR2.dbg.built());
  await page.waitForTimeout(300);
  const L1 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, Lq = D.LAY(), P = D.P(), b = Lq.boards, fp = Lq.inst.find(o => o.row.name === 'FPGA'), bfo = Lq.inst.find(o => o.bf);
    return { rf: [b.rf.y0, b.rf.y1], dg: [b.dg.y0, b.dg.y1], pw: [b.pw.y0, b.pw.y1], tRf: P.th.rf, b2b: P.lay.b2b, cavR: P.stack.cavR, cavF: P.stack.cavF, cavFin: P.stack.cavFin, rfUp: P.stack.rfUp, yCavR: Lq.yCavR, yFC: Lq.yFC, yRim: Lq.yRim,
      sinks: [b.rf.sink, b.dg.sink, b.pw.sink], fp: { sink: fp.sink, away: fp.away, y0: fp.y0, pedH: fp.pedH, top: fp.timY[0] }, bf: { sink: bfo.sink, side: bfo.side, away: bfo.away },
      stk: document.querySelector('#f3d-stk').textContent, tags: D.btags().map(t => t.element.textContent) };
  });
  ok('板子位置：RF 天線面 y＝0；Digital、PWR 正面同一水平＝RF 背面往下「板對板高度」；基座內面（基準 0）＝最底下那片板子背面往下離基座高度；後殼開口＝基座＋後腔、前蓋內面＝開口＋前腔',
     near(L1.rf[1], 0) && near(L1.rf[0], -L1.tRf) && near(L1.dg[1], -(L1.tRf + L1.b2b)) && near(L1.pw[1], L1.dg[1]) && near(L1.yCavR, -(L1.tRf + L1.rfUp)) && near(L1.yCavR, L1.dg[0]) &&
     near(L1.yRim - L1.yCavR, L1.cavR) && near(L1.yFC - L1.yRim, L1.cavFin) && near(L1.yFC, L1.cavF), L1);
  ok('預設 RF → 後殼、Digital＋PWR → 前蓋', L1.sinks.join() === 'rear,front,front', L1.sinks);
  ok('FPGA（IC top、熱往前蓋）：在 Digital 板正面、凸台從前蓋內面往下長到 TIM', L1.fp.sink === 'front' && L1.fp.away === 1 && near(L1.fp.y0, L1.dg[1]) && near(L1.fp.pedH, L1.cavF - L1.fp.top), L1.fp);
  ok('BF IC（Thermal Via、熱往後殼）：本體在 RF 板天線面那一側、熱穿過板子到後殼', L1.bf.sink === 'rear' && L1.bf.side === 'far' && L1.bf.away === 1, L1.bf);
  ok('疊板分頁寫實際疊構與熱的去向；板子標籤寫疊在哪一層＋熱往哪一面',
     /前蓋（上蓋）→ RF 板 → Digital 板＋PWR 板/.test(L1.stk) && /後殼 ← RF 板/.test(L1.stk) && /前蓋 ← Digital＋PWR 板/.test(L1.stk) &&
     L1.tags.some(t => /RF 板最上層/.test(t) && /熱往後殼/.test(t)) && L1.tags.some(t => /Digital 板RF 板底下/.test(t) && /熱往前蓋/.test(t)), L1);
  // Digital 的 DDR（IC top、熱往前蓋）放到跟 RF 重疊的那一段 → 凸台要穿過 RF 板
  const L2 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, lay = D.P().lay, ov = Fr2Calc.inter(lay.rf, lay.dg), c = components.digital.find(x => x.Component === 'DDR'), zc = (ov.z0 + ov.z1) / 2 - lay.dg.z0;
    c['Height(mm)'] = Math.round(((ov.x0 + ov.x1) / 2 - G.Btm) * 10) / 10;
    layout3dFr2 = layout3dFr2 || {}; layout3dFr2.posW = Object.assign({}, layout3dFr2.posW, { [c._cid]: [zc - 60, zc - 20, zc + 20, zc + 60] });
    recalc();
    const L = D.LAY(), o = L.inst.filter(q => q.row.name === 'DDR'), w = document.getElementById('f3d-comp-warn').textContent, tip = D.tipHtml(o[0], 'comp');
    return { cross: o.map(q => q.cross.join()), sink: o[0].sink, w, tip, asm: document.getElementById('f3d-a-ped-s').textContent };
  });
  ok('Digital 的元件往前蓋走、卻在 RF 板底下（重疊那一段）→ 凸台要穿過 RF 板：元件分頁、游標提示、假設 ④ 都提醒',
     L2.sink === 'front' && L2.cross.every(x => x === 'rf') && /穿過另一片板子/.test(L2.w) && /DDR（穿過 RF）/.test(L2.w) && /要穿過 RF 板/.test(L2.tip) && /凸台穿過別的板子/.test(L2.asm), L2);
  // 元件設定改走後殼 → 本體翻到 Digital 板背面、凸台從後殼長上來 → 不穿板
  const L3 = await page.evaluate(() => {
    const i = components.digital.findIndex(x => x.Component === 'DDR'); fr2SinkSet('digital', i, 'rear');
    const D = RRU3DFR2.dbg, L = D.LAY(), o = L.inst.filter(q => q.row.name === 'DDR'), row = document.querySelector('#f3d-ctab .cr:not(.sub)[data-row="' + CSS.escape(o[0].row.key) + '"]');
    return { sink: o[0].sink, away: o[0].away, y0: o[0].y0, dg0: L.boards.dg.y0, cross: o.map(q => q.cross.length), ovr: o[0].ovr, cls: row && row.className, sub: row && row.querySelector('.c-sub').textContent,
      ped: o[0].pedH, pk: o[0].pk && { tim: o[0].pk.tim, depth: o[0].pk.depth }, rear: calcResults.rows.find(r => r.Component === 'DDR').Sink };
  });
  ok('改走後殼 → 計算算進後殼、3D 本體在 Digital 板背面、不再穿板；Digital 貼基座（離基座 0）→ 基座挖凹槽、TIM 貼凹槽底；元件分頁那一列標「改走」',
     L3.rear === 'rear' && L3.sink === 'rear' && L3.away === -1 && near(L3.y0, L3.dg0) && L3.cross.every(n => n === 0) && L3.pk && L3.pk.tim && L3.pk.depth > 0 && L3.ped === 0 && L3.ovr && /ovr/.test(L3.cls) && /改走/.test(L3.sub), L3);
  // RF 板背面的元件（IC top、熱往後殼）放到重疊那一段 → 凸台要穿過 Digital 板
  const L4 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, lay = D.P().lay, ov = Fr2Calc.inter(lay.rf, lay.dg), c = components.rf.find(x => x.Component === 'UDC'), zc = (ov.z0 + ov.z1) / 2 - lay.rf.z0;
    c.Board_Type = 'IC top'; c['Height(mm)'] = Math.round(((ov.x0 + ov.x1) / 2 - G.Btm) * 10) / 10;
    layout3dFr2.posW = Object.assign({}, layout3dFr2.posW, { [c._cid]: [zc - 40, zc + 40] });
    recalc();
    const o = D.LAY().inst.filter(q => q.row.name === 'UDC');
    return { sink: o[0].sink, away: o[0].away, cross: o.map(q => q.cross.join()), w: document.getElementById('f3d-comp-warn').textContent };
  });
  ok('RF 板背面的元件（熱往後殼）落在跟 Digital 重疊的那一段 → 凸台要穿過 Digital 板', L4.sink === 'rear' && L4.away === -1 && L4.cross.every(x => x === 'dg') && /UDC（穿過 Digital）/.test(L4.w), L4);
  // 同一顆改走前蓋、放在天線陣列底下 → 凸台在掃描範圍（含塑膠窗）
  const L5 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, lay = D.P().lay, i = components.rf.findIndex(x => x.Component === 'UDC'), c = components.rf[i], zc = (lay.arr.z0 + lay.arr.z1) / 2 - lay.rf.z0;
    c['Height(mm)'] = Math.round(((lay.arr.x0 + lay.arr.x1) / 2 - G.Btm) * 10) / 10;
    layout3dFr2.posW = Object.assign({}, layout3dFr2.posW, { [c._cid]: [zc - 40, zc + 40] });
    fr2SinkSet('rf', i, 'front');
    const o = D.LAY().inst.filter(q => q.row.name === 'UDC');
    return { sink: o[0].sink, away: o[0].away, scan: o.map(q => q.scan), w: document.getElementById('f3d-comp-warn').textContent, tip: D.tipHtml(o[0], 'comp') };
  });
  ok('RF 元件改走前蓋、在天線陣列底下 → 本體在天線面、凸台在天線掃描範圍：提醒', L5.sink === 'front' && L5.away === 1 && L5.scan.every(Boolean) && /掃描範圍（含塑膠窗）：UDC/.test(L5.w) && /天線掃描範圍/.test(L5.tip), L5);
  await page.evaluate(() => { const i = components.rf.findIndex(x => x.Component === 'UDC'); fr2SinkSet('rf', i, ''); });
  // 參數控制台：三片板子都熱往後殼 → 前蓋沒有熱、3D 不長前蓋鰭片；Digital 的元件翻到背面、凸台從後殼長
  const L6 = await page.evaluate(() => {
    ['dg', 'pw'].forEach(k => { document.getElementById('fr2_' + k + '_sink').value = 'rear'; });
    const i = components.digital.findIndex(x => x.Component === 'DDR'); fr2SinkSet('digital', i, '');
    const D = RRU3DFR2.dbg, b = D.built(), L = D.LAY(), fp = L.inst.find(o => o.row.name === 'FPGA'), t = D.titles().find(x => x.userData.part === 'dg');
    return { fQ: calcResults.fr2.front.Q, fFH: calcResults.fr2.front.FH, fins: b.frontFins, dg: L.boards.dg.sink, fp: { sink: fp.sink, away: fp.away, ped: fp.pedH }, title: t.userData.txt[0], fpk: !!(fp.pk && fp.pk.tim),
      fin: document.getElementById('f3d-fin').textContent, grp: [...document.querySelectorAll('#f3d-ctab .cgrp')].map(x => x.textContent) };
  });
  ok('三片都熱往後殼 → 前蓋沒有熱、不長鰭片（3D 前蓋沒有鰭片、鰭片分頁寫「沒有熱往這一面」）', L6.fQ === 0 && L6.fFH === 0 && L6.fins === 0 && /沒有熱往這一面/.test(L6.fin), L6);
  ok('Digital 板熱往後殼 → FPGA 翻到 Digital 板背面、從後殼接上來（凸台，或 Digital 貼基座時的基座凹槽）；拆機攤開的標題「背面 · 朝後殼 · 元件（熱往後殼）朝上」；元件分頁分組標題跟著改',
     L6.dg === 'rear' && L6.fp.sink === 'rear' && L6.fp.away === -1 && (L6.fp.ped > 0 || L6.fpk) && /背面 · 朝後殼 · 元件（熱往後殼） 朝上/.test(L6.title) && L6.grp.some(g => /Digital 板 · 熱往後殼/.test(g)), L6);
  await page.evaluate(() => { ['dg', 'pw'].forEach(k => { document.getElementById('fr2_' + k + '_sink').value = 'front'; }); recalc(); });

  console.log('\n[M] 合板（沒有 PWR 板）與平對接（同一層、連接器跨在中間）');
  await page.evaluate(async () => { await cloudLoadOne('F2'); switchTab(0); document.getElementById('fr2_pw_mode').value = 'merged'; recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.LAY() && RRU3DFR2.dbg.LAY().boards.pw === null, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const M1 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, Lq = D.LAY(), PM = D.PARTS(), dc = Lq.inst.filter(o => o.row.name === 'DC-DC');
    const tree = [...document.querySelectorAll('#f3d-tree [data-k]')].map(x => x.dataset.k);
    D.modeSet('therm'); const tf = D.tf();
    const pb = document.querySelector('.f3d [data-solo="pw"]');
    let pwMesh = 0; PM.pw.traverse(o => { if (o.isMesh || o.isInstancedMesh) pwMesh++; });
    return { pw: Lq.boards.pw, dcPart: [...new Set(dc.map(o => o.part))], pwKids: pwMesh, pwBtn: pb ? pb.hidden : null, tree, stk: document.querySelector('#f3d-stk').textContent,
      tf: !!tf, tfL: tf ? tf.st.map(x => !!x) : null };
  });
  ok('合板：沒有 PWR 板、PWR 的元件（DC-DC）放在 Digital 板上、PWR 部件沒有任何網格、工具列的 PWR 鈕藏起來', M1.pw === null && M1.dcPart.join() === 'dg' && M1.pwKids === 0 && M1.pwBtn === true, M1);
  ok('合板：疊板分頁寫「Digital 板（含 PWR）」、「跟 Digital 合板」；熱分佈照算（PWR 那一層沒有）', /Digital 板（含 PWR）/.test(M1.stk) && /跟 Digital 合板/.test(M1.stk) && /前蓋 ← Digital 板（含 PWR）/.test(M1.stk) && M1.tf && M1.tfL[2] === false, M1);
  await page.evaluate(() => { RRU3DFR2.dbg.modeSet('real'); });
  // 平對接：Digital 在 RF 上方、間隔 2（x 202、z 0）；PWR 分板・自由位置（RF 下方）；背面對齊
  await page.evaluate(() => { switchTab(0); const S = (k, v) => { document.getElementById(k).value = v; };
    S('fr2_pw_mode', 'free'); S('fr2_arch', 'dual-flat'); S('fr2_flat_face', 'rear'); S('fr2_dg_x', 202); S('fr2_dg_z', 0); recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P() && RRU3DFR2.dbg.P().lay.stack === 'flat', null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const M2 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, Lq = D.LAY(), P = D.P(), b = Lq.boards, m = (D.parts().b2b || [])[0];
    if (m) m.geometry.computeBoundingBox();
    const gb = m && m.geometry.boundingBox, bb = m ? { min: { x: m.position.x + gb.min.x, y: m.position.y + gb.min.y }, max: { x: m.position.x + gb.max.x, y: m.position.y + gb.max.y } } : null;   // 部件座標（組裝時＝模型座標）
    return { blocked: calcResults.blocked, err: calcResults.badGlobals, rf: [b.rf.y0, b.rf.y1], dg: [b.dg.y0, b.dg.y1], pw: [b.pw.y0, b.pw.y1], tRf: P.th.rf, b2b: P.lay.b2b,
      conn: P.lay.conn && { edge: P.lay.conn.edge, gap: P.lay.conn.gap, x0: P.lay.conn.x0, x1: P.lay.conn.x1, y0: P.lay.conn.y0, y1: P.lay.conn.y1 }, rfX1: P.lay.rf.x1, dgX0: P.lay.dg.x0,
      mesh: bb ? { y0: bb.min.y, y1: bb.max.y, x0: bb.min.x, x1: bb.max.x } : null, stk: document.querySelector('#f3d-stk').textContent };
  });
  ok('平對接：沒有錯誤；RF、Digital、PWR 背面在同一個面（RF 背面）', !M2.blocked && Math.abs(M2.dg[0] - M2.rf[0]) < 1e-6 && Math.abs(M2.pw[0] - M2.rf[0]) < 1e-6, M2);
  ok('平對接的連接器：在 RF 上邊、跨過兩片之間的縫（兩邊各吃進板子）、從背面往外凸「連接器高度」', M2.conn && M2.conn.edge === 'top' && M2.conn.gap === 2 && M2.conn.x0 < M2.rfX1 && M2.conn.x1 > M2.dgX0 &&
     Math.abs(M2.conn.y1 - M2.rf[0]) < 1e-6 && Math.abs(M2.conn.y1 - M2.conn.y0 - M2.b2b) < 1e-6, M2);
  ok('3D 的連接器網格就在那個位置（厚度方向、長度方向）', M2.mesh && Math.abs(M2.mesh.y0 - M2.conn.y0) < 0.6 && Math.abs(M2.mesh.y1 - M2.conn.y1) < 0.6 && M2.mesh.x0 < M2.rfX1 && M2.mesh.x1 > M2.dgX0, M2);
  ok('疊板分頁寫「平對接」', /平對接/.test(M2.stk), M2.stk.slice(0, 200));
  // 單面散熱・整片塑膠罩：沒有金屬前蓋、天線罩蓋住整個前面、前蓋沒有鰭片／凸台
  await page.evaluate(() => { switchTab(0); const S = (k, v) => { document.getElementById(k).value = v; }; S('fr2_arch', 'single-flat'); S('fr2_front_mat', 'plastic'); recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P() && RRU3DFR2.dbg.P().lay.cool === 'single', null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const M3 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, P = D.P(), Lq = D.LAY(), pt = D.parts(), rad = (pt.radome || [])[0];
    if (rad) rad.geometry.computeBoundingBox();
    const b = rad && rad.geometry.boundingBox;
    return { plate: (pt.front || []).length, ffin: (pt.ffin || []).length, frontInst: Lq.inst.filter(o => o.sink === 'front').length, rad: b ? [b.max.x - b.min.x, b.max.z - b.min.z] : null, L: P.lay.L, W: P.lay.W,
      tag: D.btags().map(t => t.element.textContent).find(t => /天線罩/.test(t)) || '', stk: document.querySelector('#f3d-stk').textContent };
  });
  ok('單面・整片塑膠罩：沒有金屬前蓋、沒有前蓋鰭片與凸台、天線罩蓋住整個前面', M3.plate === 0 && M3.ffin === 0 && M3.frontInst === 0 && M3.rad && Math.abs(M3.rad[0] - M3.L) < 1 && Math.abs(M3.rad[1] - M3.W) < 1, M3);
  ok('單面：標籤與疊板分頁寫「單面散熱」', /單面散熱/.test(M3.tag) && /單面散熱/.test(M3.stk), { tag: M3.tag });
  await page.evaluate(() => { switchTab(0); const S = (k, v) => { document.getElementById(k).value = v; }; S('fr2_arch', 'dual-stack'); S('fr2_dg_x', 170); S('fr2_dg_z', 0); recalc(); });

  console.log('\n[N] BF IC 分組：H／V 極化各一半，左右或上下（哪一半是 H 不指定）');
  await page.evaluate(async () => { layout3dFr2 = null; await cloudLoadOne('F2'); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && document.querySelector('#f3d-bf-axis'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const N0 = await page.evaluate(() => ({ axis: document.querySelector('#f3d-bf-axis').value, pol: !!document.querySelector('#f3d-bf-pol'),
    h0: components.rf.find(c => c.Component === 'ADMV49281')['Height(mm)'] }));
  ok('預設：分組＝左右各半；沒有「H 極化在」的選項（已拿掉）', N0.axis === 'lr' && N0.pol === false, N0);
  await setInp('#f3d-bf-axis', 'tb'); await page.waitForTimeout(300);
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.built().wall && RRU3DFR2.dbg.built().wall.z1 - RRU3DFR2.dbg.built().wall.z0 > 100, null, { timeout: 30000 });
  const N1 = await page.evaluate(() => {
    const pl = bfPlanNow.plan, w = RRU3DFR2.dbg.built().wall, A = calcResults.fr2.lay.arr, L = RRU3DFR2.dbg.LAY();
    const svg = document.querySelector('#f3d-bf svg.bf-map'), rects = svg ? [...svg.querySelectorAll('rect')] : [];
    const chip = L.inst.find(o => o.bf && o.bf.row === 3);
    const tree = [...document.querySelectorAll('#f3d-tree li[data-part="wallbf"]')].map(x => x.textContent + ' ' + (x.title || '')).join(' ');
    return { bf: JSON.stringify(layout3dFr2 && layout3dFr2.bf), axis: pl.axis, split: pl.split, topX: pl.topX, btm: G.Btm, h: components.rf.find(c => c.Component === 'ADMV49281')['Height(mm)'],
      w: w && { x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1 }, A: { x0: A.x0, x1: A.x1, z0: A.z0, z1: A.z1 }, dirty: projectIsDirty(),
      side: document.querySelector('#f3d-bf').textContent,
      rects: rects.length, c0: rects.filter(r => r.getAttribute('fill') === '#5aa2ff').length, c1: rects.filter(r => r.getAttribute('fill') === '#f5a524').length,
      tip: chip ? RRU3DFR2.dbg.tipHtml(chip, 'comp') : '', tree };
  });
  ok('選「上下各半」→ layout3d_fr2.bf＝{axis:"tb"}、重算、算未存修改', N1.bf === '{"axis":"tb"}' && N1.axis === 'tb' && N1.split && N1.dirty, N1);
  ok('3D 的分隔牆沿寬度（跨整個陣列）、在陣列長度的中線、厚 3 mm', N1.w && near(N1.w.x1 - N1.w.x0, 3) && near((N1.w.x0 + N1.w.x1) / 2, (N1.A.x0 + N1.A.x1) / 2) && near(N1.w.z0, N1.A.z0) && near(N1.w.z1, N1.A.z1), N1);
  ok('元件相對高度＝最上面那一列（上面那一組往上推半個牆厚）', near(N1.h, Math.round((N1.topX - N1.btm) * 10) / 10, 1e-9) && near(N1.h - N0.h0, 1.5, 0.11), { h: N1.h, h0: N0.h0 });
  ok('側欄：上下各半：上半 16 顆、下半 16 顆（不寫哪一半是 H）', /上下各半：上半 16 顆、下半 16 顆 · 牆 3/.test(N1.side) && !/上＝H|H 極化 ·/.test(N1.side), N1.side.slice(0, 300));
  ok('排法小圖：RF 板＋天線陣列＋分隔牆＋32 顆（中心距格子＋本體，兩組不同顏色）；圖例', N1.rects === 67 && N1.c0 === 32 && N1.c1 === 32 && /上半 16 顆/.test(N1.side) && /HSK 分隔牆 3(\.0)? mm/.test(N1.side) && /RF 板/.test(N1.side), N1);
  ok('滑到最下面那一列的 BF IC：分組＝下半那一組；模型樹的分隔牆寫「上下兩組之間」', /分組.*下半那一組/.test(N1.tip) && !/極化<\/span><span>[HV]/.test(N1.tip) && /上下兩組之間/.test(N1.tree), { tip: N1.tip.slice(0, 400), tree: N1.tree });
  const N2 = await page.evaluate(async () => {
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F2');
    layout3dFr2 = null; await cloudLoadOne('F2'); switchTab(3);
    await new Promise(res => setTimeout(res, 400));
    return { saved: w && JSON.stringify(w.f.layout3d_fr2), back: JSON.stringify(layout3dFr2), dirty: projectIsDirty(), ax: document.querySelector('#f3d-bf-axis') && document.querySelector('#f3d-bf-axis').value };
  });
  ok('存檔寫 layout3d_fr2.bf.axis、重新載入還原（側欄的下拉也是）、不是未存修改', JSON.stringify(JSON.parse(N2.saved).bf) === '{"axis":"tb"}' && N2.back === N2.saved && !N2.dirty && N2.ax === 'tb', N2);
  // 舊資料留著 pol（上一版的「H 極化在」）：排法不受影響；下一次調整就清掉
  const Np = await page.evaluate(async () => {
    layout3dFr2.bf.pol = 'VH'; recalc(); const a = JSON.stringify(bfPlanNow.plan.chips);
    layout3dFr2.bf = { axis: 'tb' }; recalc(); const b = JSON.stringify(bfPlanNow.plan.chips);
    layout3dFr2.bf.pol = 'VH'; recalc(); switchTab(3); await new Promise(r => setTimeout(r, 300));
    const cb = document.querySelector('#f3d-bf-rot'); cb.checked = true; cb.dispatchEvent(new Event('change', { bubbles: true }));
    await new Promise(r => setTimeout(r, 300));
    const c = JSON.stringify(layout3dFr2.bf);
    layout3dFr2.bf = { axis: 'tb' }; recalc();
    return { same: a === b, c };
  });
  ok('舊資料的 pol：排法不變；下一次調整就從 layout3d_fr2.bf 清掉', Np.same && Np.c === '{"axis":"tb","rot90":true}', Np);
  // 兩列（H、V 各一列）：照元件清單的順序 → 第一列拿上（左）半那一組、第二列拿下（右）半；高度各自算
  const N3 = await page.evaluate(() => {
    const i = components.rf.findIndex(c => c.Component === 'ADMV49281'), base = components.rf[i];
    const mk = n => Object.assign(JSON.parse(JSON.stringify(base)), { Component: n, Qty: 16, _cid: 'cid-' + n });
    components.rf.splice(i, 1, mk('BFIC-V'), mk('BFIC-H'));
    recalc();
    const rows = () => bfPlanNow.rows.map(r => ({ n: r.comp.Component, grp: r.grp, h: r.hgt, cnt: r.chips.length, g: [...new Set(r.chips.map(q => q.grp))].join() }));
    const a = rows(), h1 = components.rf.find(c => c.Component === 'BFIC-V')['Height(mm)'], h2 = components.rf.find(c => c.Component === 'BFIC-H')['Height(mm)'];
    const td = [...document.querySelectorAll('#tab0 td[data-col="Height(mm)"] .kcp-hlock')].map(x => x.title).find(t => /這一列是下半那一組/.test(t)) || '';
    layout3dFr2 = null; recalc();   // 左右各半
    const b = rows();
    return { a, h1, h2, td, b };
  });
  ok('上下各半：第一列（BFIC-V）拿上半那一組、第二列（BFIC-H）拿下半；兩列各 16 顆（不看名稱裡的 H／V）', N3.a[0].n === 'BFIC-V' && N3.a[0].g === '0' && N3.a[0].grp === 0 && N3.a[1].g === '1' && N3.a.every(r => r.cnt === 16), N3.a);
  ok('高度各自算：上半那一列 ＞ 下半那一列，寫進元件設定；元件表的 tooltip 寫哪一半', N3.h1 > N3.h2 && N3.h1 === N3.a[0].h && N3.h2 === N3.a[1].h && /這一列是下半那一組/.test(N3.td), N3);
  ok('改回左右各半：第一列拿左半、第二列拿右半；兩列一樣高（同一個最上面那一列）', N3.b[0].g === '0' && N3.b[1].g === '1' && N3.b[0].h === N3.b[1].h, N3.b);
  await page.evaluate(async () => { layout3dFr2 = null; await cloudLoadOne('F2'); });

  console.log('\n[O] BF IC 調整：原地轉 90°、列距／行距（兩格）、整組離 RF 板邊（預設置中）');
  await page.evaluate(async () => {   // 從乾淨的 BF IC 設定開始（[N] 存過 axis；其他頁的 posW／turn 留著）
    layout3dFr2 = null; await cloudLoadOne('F2'); if (layout3dFr2) { delete layout3dFr2.bf; l3fTidy(); } recalc();
    window.__writes = []; await cloudSaveProject(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && document.querySelector('#f3d-bf-rot'), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const bfInst = () => page.evaluate(() => RRU3DFR2.dbg.LAY().inst.filter(o => o.bf).map(o => ({ x: o.x, z: o.z, rot: o.rot, bL: o.bL, bW: o.bW, row: o.bf.row, col: o.bf.col })));
  const O0 = await page.evaluate(() => ({ px: document.querySelector('#f3d-bf-px').placeholder, pz: document.querySelector('#f3d-bf-pz').placeholder,
    eb: document.querySelector('#f3d-bf-eb').placeholder, el: document.querySelector('#f3d-bf-el').placeholder, vals: ['px', 'pz', 'eb', 'el'].map(k => document.querySelector('#f3d-bf-' + k).value).join('|'),
    btn: ['px', 'pz', 'eb', 'el'].map(k => { const b = document.querySelector('#f3d-bf-' + k + '-auto'); return b ? b.textContent + ':' + b.getAttribute('aria-pressed') : '-'; }).join('|'),
    pl: bfPlanNow.plan, rf: calcResults.fr2.lay.rf }));
  const B0 = await bfInst();
  ok('預設：四格空白，placeholder＝目前的值（列距 28、行距 60、置中時的位置）；每一格右邊一顆「自動／置中」鈕、一開始就在、亮著（aria-pressed）', O0.vals === '|||' && +O0.px === 28 && +O0.pz === 60 &&
     near(+O0.eb, O0.pl.edgeB, 0.051) && near(+O0.el, O0.pl.edgeL, 0.051) && O0.btn === '自動:true|自動:true|置中:true|置中:true', { O0: Object.assign({}, O0, { pl: 0 }) });
  await setInp('#f3d-bf-rot', true); await page.waitForTimeout(400);
  const O1 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), along: bfPlanNow.plan.bodyAlongZ, dirty: projectIsDirty() }));
  const B1 = await bfInst();
  ok('本體原地轉 90° → bf.rot90＝true、每顆的方向轉了（長寬對調）、中心不動', O1.bf === '{"rot90":true}' && O1.along === false && O1.dirty &&
     B1.every((o, i) => o.rot !== B0[i].rot && o.bL === B0[i].bW && o.bW === B0[i].bL && o.x === B0[i].x && o.z === B0[i].z), { O1, a: B0[0], b: B1[0] });
  await setInp('#f3d-bf-px', '30'); await page.waitForTimeout(300); await setInp('#f3d-bf-pz', '50'); await page.waitForTimeout(400);
  const O2 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), w: RRU3DFR2.dbg.built().wall, h: components.rf.find(c => c.Component === 'ADMV49281')['Height(mm)'], pl: bfPlanNow.plan, btm: G.Btm }));
  const B2 = await bfInst(), at = (I, r, c) => I.find(o => o.row === r && o.col === c);
  ok('列距 30、行距 50 → 存進 bf；3D 上下相鄰兩列差 30、同一組左右相鄰兩行差 50、兩組之間 50＋3', O2.bf === '{"rot90":true,"rowPitch":30,"colPitch":50}' &&
     near(at(B2, 0, 0).x - at(B2, 1, 0).x, 30) && near(at(B2, 0, 1).z - at(B2, 0, 0).z, 50) && near(at(B2, 0, 4).z - at(B2, 0, 3).z, 53), O2.bf);
  ok('高度跟著（最上面那一列）、分隔牆跟著整組', near(O2.h, Math.round((O2.pl.topX - O2.btm) * 10) / 10, 1e-9) && near((O2.w.z0 + O2.w.z1) / 2, (at(B2, 0, 3).z + at(B2, 0, 4).z) / 2) &&
     near(O2.w.x1, at(B2, 0, 0).x + 15), { h: O2.h, w: O2.w });
  // 整組位置＝天線陣列偏移（使用者 2026-12：改了 BF IC 位置，天線陣列要跟著跑；掃描角決定的塑膠窗也要連動）
  const lay0 = await page.evaluate(() => { const l = calcResults.fr2.lay; return { arr: l.arr, win: l.winFull, A: l.A_win, dx: G.fr2_ant_dx, dz: G.fr2_ant_dz, front: calcResults.fr2.front && calcResults.fr2.front.FH }; });
  const RG = await page.evaluate(() => RRU3DFR2.dbg.P().bf.pos);   // 可填的範圍（陣列不可以超出 RF 板）：測試資料的陣列幾乎跟 RF 板一樣寬 → 左緣只能動一點
  const EL = Math.round((RG.rangeL[0] + RG.edgeL) / 2);
  await setInp('#f3d-bf-eb', '30'); await page.waitForTimeout(300); await setInp('#f3d-bf-el', String(EL)); await page.waitForTimeout(400);
  const O3 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), rf: calcResults.fr2.lay.rf, h: components.rf.find(c => c.Component === 'ADMV49281')['Height(mm)'], pl: bfPlanNow.plan, btm: G.Btm,
    arr: calcResults.fr2.lay.arr, win: calcResults.fr2.lay.winFull, dx: G.fr2_ant_dx, dz: G.fr2_ant_dz, ix: document.getElementById('fr2_ant_dx').value, iz: document.getElementById('fr2_ant_dz').value,
    arr3: RRU3DFR2.dbg.P().lay.arr, svg: (document.querySelector('#f3d-bf svg.bf-map') || {}).textContent || '', dirty: projectIsDirty(),
    vals: ['eb', 'el'].map(k => document.querySelector('#f3d-bf-' + k).value).join('|'),
    btn: ['px', 'pz', 'eb', 'el'].map(k => document.querySelector('#f3d-bf-' + k + '-auto').getAttribute('aria-pressed')).join('|') }));
  const B3 = await bfInst(), sx = O3.arr.x0 - lay0.arr.x0, sz = O3.arr.z0 - lay0.arr.z0;
  ok('離 RF 板下緣 30、左緣 ' + EL + ' → 寫進參數控制台的天線陣列偏移（欄位也是），不存在 bf；最下面那一列中心＝RF 板下緣＋30、最左邊那一行＝左緣＋' + EL + '；間距不變',
     O3.bf === '{"rot90":true,"rowPitch":30,"colPitch":50}' && near(Math.min(...B3.map(o => o.x)), O3.rf.x0 + 30, 0.011) && near(Math.min(...B3.map(o => o.z)), O3.rf.z0 + EL, 0.011) &&
     near(at(B3, 0, 0).x - at(B3, 1, 0).x, 30) && near(at(B3, 0, 4).z - at(B3, 0, 3).z, 53) && near(O3.dx, lay0.dx + sx, 0.011) && near(O3.dz, lay0.dz + sz, 0.011) &&
     +O3.ix === O3.dx && +O3.iz === O3.dz && O3.vals === '30|' + EL && O3.dirty, { bf: O3.bf, dx: O3.dx, dz: O3.dz, vals: O3.vals, RG });
  ok('天線陣列跟著移（BF IC 照舊置中在陣列）、塑膠窗（陣列＋掃描角）一起移同樣多、3D 的陣列也是', Math.abs(sx) > 1 && Math.abs(sz) > 1 &&
     near(O3.win.x0 - lay0.win.x0, sx) && near(O3.win.z0 - lay0.win.z0, sz) && near(O3.win.x1 - lay0.win.x1, sx) && near(O3.arr3.x0, O3.arr.x0) &&
     near((Math.min(...B3.map(o => o.x)) + Math.max(...B3.map(o => o.x))) / 2, (O3.arr.x0 + O3.arr.x1) / 2) && near((Math.min(...B3.map(o => o.z)) + Math.max(...B3.map(o => o.z))) / 2, (O3.arr.z0 + O3.arr.z1) / 2),
     { sx, sz, win0: lay0.win, win: O3.win });
  ok('高度跟著位置走；小圖的尺寸線寫 30 與 ' + EL + '；四顆「自動／置中」鈕都暗掉（可以按）', near(O3.h, Math.round((O3.pl.topX - O3.btm) * 10) / 10, 1e-9) && new RegExp('^30(\\.0)?' + EL + '(\\.0)?').test(O3.svg) && O3.btn === 'false|false|false|false', { h: O3.h, svg: O3.svg, btn: O3.btn });
  await setInp('#f3d-bf-px', '-5'); await page.waitForTimeout(300);
  const O4 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), v: document.querySelector('#f3d-bf-px').value }));
  ok('列距填 0 或負的 → 放回原值、不寫入', O4.bf === O3.bf && O4.v === '30', O4);
  await setInp('#f3d-bf-eb', '999'); await page.waitForTimeout(300);
  const O4b = await page.evaluate(() => ({ dx: G.fr2_ant_dx, v: document.querySelector('#f3d-bf-eb').value, warn: [...document.querySelectorAll('#f3d-bf .warn')].map(x => x.textContent).join(' '), rg: RRU3DFR2.dbg.P().bf.pos.rangeB }));
  ok('超出範圍（陣列會超出 RF 板）→ 放回原值、不寫入、提醒可填的範圍', O4b.dx === O3.dx && +O4b.v === 30 && /離 RF 板下緣只能填 .*～.* mm（再多天線陣列就超出 RF 板）/.test(O4b.warn) && O4b.rg[1] < 999, O4b);
  await setInp('#f3d-bf-eb', ''); await page.waitForTimeout(400);
  const O5 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), dx: G.fr2_ant_dx, dz: G.fr2_ant_dz, warn: document.querySelectorAll('#f3d-bf .warn').length, on: document.querySelector('#f3d-bf-eb-auto').getAttribute('aria-pressed') }));
  ok('清空「離 RF 板下緣」→ 陣列沿長度回到 RF 板中間（偏移・長 0）、寬度不變；提醒收掉', O5.dx === 0 && O5.dz === O3.dz && O5.bf === O3.bf && O5.on === 'true', O5);
  const O6 = await page.evaluate(async () => {
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F2');
    layout3dFr2 = null; await cloudLoadOne('F2'); switchTab(3); await new Promise(r => setTimeout(r, 400));
    return { saved: w && JSON.stringify(w.f.layout3d_fr2.bf), gdx: w && w.f.global_params.fr2_ant_dx, gdz: w && w.f.global_params.fr2_ant_dz, back: JSON.stringify(layout3dFr2.bf), dirty: projectIsDirty(),
      rot: document.querySelector('#f3d-bf-rot').checked, vals: ['px', 'pz', 'eb', 'el'].map(k => document.querySelector('#f3d-bf-' + k).value).join('|'), dz: G.fr2_ant_dz };
  });
  ok('存檔：陣列偏移寫進 global_params、bf 沒有位置；重新載入：轉向、列距／行距、位置都還原（欄位也是）、不是未存修改',
     O6.saved === O5.bf && O6.gdx === 0 && O6.gdz === O5.dz && O6.back === O6.saved && !O6.dirty && O6.rot && O6.vals === '30|50||' + EL && O6.dz === O5.dz && O6.dz !== 0, O6);
  await page.evaluate(() => RRU3DFR2.dbg.setTab('bf')); await page.waitForTimeout(200);
  await page.click('#f3d-bf-el-auto'); await page.waitForTimeout(400);
  const O7 = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), dz: G.fr2_ant_dz, el: document.querySelector('#f3d-bf-el').value, on: document.querySelector('#f3d-bf-el-auto').getAttribute('aria-pressed'), dirty: projectIsDirty(),
    arr: calcResults.fr2.lay.arr }));
  ok('按「離 RF 板左緣」旁的「置中」→ 陣列沿寬度回到 RF 板中間（偏移・寬 0）、鈕亮起來、算未存修改（其他設定留著）',
     O7.bf === O5.bf && O7.dz === 0 && O7.el === '' && O7.on === 'true' && O7.dirty && near(O7.arr.z0, lay0.arr.z0), O7);
  // 打到一半（還沒送出）就按同一格的「置中」→ 放棄打的數字（使用者回報：打了 60、「置中」要一直能按）
  await page.click('#f3d-bf-eb'); await page.keyboard.type('60');
  await page.click('#f3d-bf-eb-auto'); await page.waitForTimeout(400);
  const O7b = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), dx: G.fr2_ant_dx, v: document.querySelector('#f3d-bf-eb').value, on: document.querySelector('#f3d-bf-eb-auto').getAttribute('aria-pressed') }));
  ok('「離 RF 板下緣」打了 60 還沒送出、按旁邊的「置中」→ 不寫入 60、格子清空、維持置中', O7b.bf === O7.bf && O7b.dx === 0 && O7b.v === '' && O7b.on === 'true', O7b);
  // 別格打到一半再按「自動」→ 別格照常送出、這一格回到自動
  await page.click('#f3d-bf-pz', { clickCount: 3 }); await page.keyboard.type('55');
  await page.click('#f3d-bf-px-auto'); await page.waitForTimeout(400);
  const O7c = await page.evaluate(() => ({ bf: JSON.stringify(layout3dFr2.bf), pz: document.querySelector('#f3d-bf-pz').value, px: document.querySelector('#f3d-bf-px').value, pl: bfPlanNow.plan.pitchAuto }));
  ok('行距打了 55 還沒送出、按「列距」旁的「自動」→ 行距 55 照常寫入、列距回到自動', O7c.bf === '{"rot90":true,"colPitch":55}' && O7c.pz === '55' && O7c.px === '' && O7c.pl.X && !O7c.pl.Z, O7c);
  // 舊資料（#146 存在 bf 的 edgeB／edgeL：只移 BF IC、陣列不動）→ 轉成陣列偏移
  const LT = Math.round((RG.rangeL[0] + RG.edgeL) / 2) + 1;   // 舊資料的左緣（在可填的範圍裡）
  const O7d = await page.evaluate(async (LT) => {
    layout3dFr2.bf.edgeB = 20; layout3dFr2.bf.edgeL = LT; recalc(); await new Promise(r => setTimeout(r, 300));
    const pl = bfPlanNow.plan, rf = calcResults.fr2.lay.rf;
    return { bf: JSON.stringify(layout3dFr2.bf), eB: pl.edgeB, eL: pl.edgeL, dx: G.fr2_ant_dx, dz: G.fr2_ant_dz, ix: document.getElementById('fr2_ant_dx').value };
  }, LT);
  ok('舊資料的 edgeB 20／edgeL ' + LT + ' → 換成陣列偏移（量出來的位置＝20、' + LT + '），bf 裡拿掉', O7d.bf === '{"rot90":true,"colPitch":55}' && near(O7d.eB, 20, 0.011) && near(O7d.eL, LT, 0.011) && +O7d.ix === O7d.dx && O7d.dx !== 0 && O7d.dz !== 0, O7d);
  const O7e = await page.evaluate(async () => { layout3dFr2.bf.edgeB = 5000; recalc(); await new Promise(r => setTimeout(r, 300));
    return { eB: bfPlanNow.plan.edgeB, rg: RRU3DFR2.dbg.P().bf.pos.rangeB, blocked: !!calcResults.blocked, bf: JSON.stringify(layout3dFr2.bf) }; });
  ok('舊資料的位置超出範圍 → 夾到範圍邊上（陣列不超出 RF 板、照樣算得出來）', near(O7e.eB, O7e.rg[1], 0.011) && !O7e.blocked && O7e.bf === O7d.bf, O7e);
  await page.evaluate(() => document.querySelector('#f3d-bf-reset').click()); await page.waitForTimeout(400);
  const O8 = await page.evaluate(() => ({ bf: layout3dFr2 && layout3dFr2.bf, pl: bfPlanNow.plan, dx: G.fr2_ant_dx, dz: G.fr2_ant_dz }));
  ok('回到預設 → BF IC 設定全部清掉（轉向、間距），陣列回到 RF 板中間', !O8.bf && !O8.pl.rot90 && O8.pl.pitchAuto.X && O8.pl.pitchAuto.Z && O8.dx === 0 && O8.dz === 0, O8);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  console.log('\n[P] 一列多顆：每一顆在 3D 自己的長度位置（只改 3D，溫度照元件相對高度）');
  await page.evaluate(async () => { layout3dFr2 = null; await cloudLoadOne('F2'); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built(), null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const P0 = await page.evaluate(async () => {
    const D = RRU3DFR2.dbg, ddr = components.digital.find(c => c.Component === 'DDR'), cid = ddr._cid;
    ddr['Height(mm)'] = 300; recalc(); await new Promise(r => setTimeout(r, 300));   // 放在 Digital 板的範圍裡（板子在 RF 上方：約 230～450）
    const h0 = ddr['Height(mm)'];
    D.setTab('comp');
    const cx = document.querySelector('.f3d .cr[data-row="' + cid + '"] .cx'); if (cx.getAttribute('aria-expanded') !== 'true') cx.click();
    const subs = [...document.querySelectorAll('.f3d .cr.sub[data-row="' + cid + '"]')];
    const inp = subs.map(x => x.querySelector('.c-h1')), fpga = components.digital.find(c => c.Component === 'FPGA');
    const fpgaSub = document.querySelectorAll('.f3d .cr.sub[data-row="' + fpga._cid + '"] .c-h1').length;
    const row0 = calcResults.rows.find(r => r.Component === 'DDR');
    return { cid, h0, n: inp.filter(Boolean).length, ph: inp[1] && inp[1].placeholder, val: inp[1] && inp[1].value, fpgaSub, Tc: row0.Tc, Tj: row0.Tj };
  });
  ok('一列 4 顆的 DDR：展開後每一顆都有 3D 長度位置的格子（空白、placeholder＝元件相對高度）；一列一顆的 FPGA 沒有', P0.n === 4 && +P0.ph === P0.h0 && P0.val === '' && P0.fpgaSub === 0, P0);
  const setH1 = (i, v) => page.evaluate(([cid, i, v]) => { const el = document.querySelector('.f3d .cr.sub[data-row="' + cid + '"][data-i="' + i + '"] .c-h1'); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [P0.cid, i, v]);
  await setH1(1, String(P0.h0 - 30)); await page.waitForTimeout(400);
  const P1 = await page.evaluate(cid => {
    const D = RRU3DFR2.dbg, L = D.LAY(), o = L.inst.filter(q => q.row.key === cid), ddr = components.digital.find(c => c._cid === cid), row = calcResults.rows.find(r => r.Component === 'DDR');
    const sub = document.querySelector('.f3d .cr.sub[data-row="' + cid + '"][data-i="1"]');
    return { posL: JSON.stringify(layout3dFr2 && layout3dFr2.posL), h: ddr['Height(mm)'], x: o.map(q => Math.round((q.x - D.P().g.Btm) * 10) / 10), own: o.map(q => !!q.ownL), clamped: o.map(q => q.clamped),
      Tc: row.Tc, Tj: row.Tj, dirty: projectIsDirty(), open: !sub.hidden, chg: sub.querySelector('.c-h1').classList.contains('chg'), tip: D.tipHtml(o[1], 'comp') };
  }, P0.cid);
  ok('#2 填 3D 長度位置 → layout3d_fr2.posL[cid]＝[null, h−30, null, null]；3D 只有那一顆移、其他照元件相對高度', P1.posL === JSON.stringify({ [P0.cid]: [null, P0.h0 - 30, null, null] }) &&
     P1.own.join() === 'false,true,false,false' && !P1.clamped.some(Boolean) && near(P1.x[1], P0.h0 - 30, 0.06) && [0, 2, 3].every(i => near(P1.x[i], P0.h0, 0.06)), P1);
  ok('只改 3D：元件相對高度不變、溫度（Tc／Tj）不變；算未存修改；展開狀態保留、那一格標「改過」', P1.h === P0.h0 && P1.Tc === P0.Tc && P1.Tj === P0.Tj && P1.dirty && P1.open && P1.chg, P1);
  ok('游標提示寫出這一顆的 3D 位置與「溫度照元件相對高度算」', /3D 位置（這一顆）/.test(P1.tip) && /溫度照元件相對高度算/.test(P1.tip), P1.tip.slice(0, 400));
  await setH1(2, String(P0.h0 + 20)); await page.waitForTimeout(400);
  const P2 = await page.evaluate(() => { const w = document.getElementById('f3d-comp-warn'), b = w.querySelector('.c-up'); return { hidden: w.hidden, txt: w.textContent, btn: b ? b.textContent : '' }; });
  ok('有一顆比元件相對高度高 → 琥珀提醒（溫度偏樂觀）＋「元件相對高度改成 …」', !P2.hidden && /DDR：3D 裡最高那顆在/.test(P2.txt) && /偏樂觀/.test(P2.txt) && P2.btn === '元件相對高度改成 ' + (P0.h0 + 20), P2);
  await page.evaluate(() => document.querySelector('#f3d-comp-warn .c-up').click()); await page.waitForTimeout(400);
  const P3 = await page.evaluate(cid => { const ddr = components.digital.find(c => c._cid === cid), w = document.getElementById('f3d-comp-warn');
    return { h: ddr['Height(mm)'], row: calcResults.rows.find(r => r.Component === 'DDR')['Height(mm)'], posL: JSON.stringify(layout3dFr2.posL), up: !!w.querySelector('.c-up') }; }, P0.cid);
  ok('按下去 → 元件相對高度寫回最高那顆（計算也用它）；逐顆位置留著；提醒消失', P3.h === P0.h0 + 20 && P3.row === P0.h0 + 20 && P3.posL === JSON.stringify({ [P0.cid]: [null, P0.h0 - 30, P0.h0 + 20, null] }) && !P3.up, P3);
  // 方向鍵：一列多顆 → 只動這一顆的 3D 位置（posL）；元件相對高度不變
  const P4 = await page.evaluate(async cid => {
    const D = RRU3DFR2.dbg; D.select('c:' + cid + '#3');
    window.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp' })); window.dispatchEvent(new KeyboardEvent('keyup', { key: 'ArrowUp' }));
    await new Promise(r => setTimeout(r, 400));
    const ddr = components.digital.find(c => c._cid === cid), bar = document.getElementById('f3d-selbar-t').textContent; D.select(null);
    return { posL: layout3dFr2.posL[cid], h: ddr['Height(mm)'], bar };
  }, P0.cid);
  ok('選第 4 顆按 ↑ → posL[3]＝元件相對高度＋1；元件相對高度不變；選取列寫「↑↓ 3D 位置（這一顆）」', P4.posL[3] === P0.h0 + 21 && P4.h === P0.h0 + 20 && /↑↓ 3D 位置（這一顆）/.test(P4.bar), P4);
  await setH1(1, ''); await page.waitForTimeout(400);
  const P5 = await page.evaluate(cid => layout3dFr2.posL[cid], P0.cid);
  ok('清空 → 那一顆回到跟著元件相對高度', P5[1] === null && P5[2] === P0.h0 + 20, P5);
  const P6 = await page.evaluate(async cid => {
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F2'), saved = w && w.f.layout3d_fr2 && w.f.layout3d_fr2.posL;
    layout3dFr2 = null; await cloudLoadOne('F2'); switchTab(3); await new Promise(r => setTimeout(r, 500));
    const o = RRU3DFR2.dbg.LAY().inst.filter(q => q.row.key === cid);
    return { saved: JSON.stringify(saved), back: JSON.stringify(layout3dFr2 && layout3dFr2.posL), own: o.map(q => !!q.ownL).join(), dirty: projectIsDirty() };
  }, P0.cid);
  ok('存檔寫 layout3d_fr2.posL、重新載入還原（3D 也讀到）、不是未存修改', P6.saved === P6.back && JSON.parse(P6.saved)[P0.cid][2] === P0.h0 + 20 && P6.own === 'false,false,true,true' && !P6.dirty, P6);
  const P7 = await page.evaluate(async cid => {
    RRU3DFR2.dbg.setTab('comp'); document.querySelector('.f3d .cr[data-row="' + cid + '"] .c-r').click(); await new Promise(r => setTimeout(r, 400));
    return { posL: layout3dFr2 && layout3dFr2.posL ? JSON.stringify(layout3dFr2.posL) : null, own: RRU3DFR2.dbg.LAY().inst.filter(q => q.row.key === cid).some(q => q.ownL) };
  }, P0.cid);
  ok('整列 ↺ → 逐顆位置一起清掉', !P7.own && (!P7.posL || !(P0.cid in JSON.parse(P7.posL))), P7);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  console.log('\n[Q] 天線陣列跟著 BF IC（使用者的設計圖）：天線單元照單元間距、BF IC 分頁「兩組中間多空」、十字形塑膠窗的前蓋開口');
  await page.evaluate(async () => {
    const p = JSON.parse(JSON.stringify(window.__db.projects.F2)), mil = 0.0254;
    Object.assign(p.global_params, { fr2_rf_L: 230, fr2_rf_W: 90, fr2_dg_L: 220, fr2_dg_W: 90, fr2_dg_x: 200, fr2_dg_z: 0, fr2_pw_x: -60, fr2_pw_z: 0, fr2_pw_W: 90,
      fr2_ant_manual: false, fr2_ant_pitch: +(146 * mil).toFixed(4), fr2_ant_dummy: 2, fr2_ant_edge: +((379 - 292) * mil).toFixed(4), fr2_ant_dx: 0, fr2_ant_dz: 0 });
    p.rf_data[0].Qty = 24; p.layout3d_fr2 = { bf: { axis: 'tb', sub: [8, 4] } }; p.project_name = '設計圖'; window.__db.projects.ANTF = p;
    await cloudLoadOne('ANTF'); switchTab(3);
  });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().bf && RRU3DFR2.dbg.P().bf.ant, null, { timeout: 90000 });
  await page.waitForTimeout(400);
  const Q1 = await page.evaluate(() => { const D = RRU3DFR2.dbg, P = D.P(), L = D.LAY(), b = D.built(), a = P.lay.arr;
    D.setTab('bf'); const side = document.querySelector('#f3d-bf').textContent;
    return { ant: P.bf.ant && [P.bf.ant.L, P.bf.ant.W], er: L.pl.elemRows, ec: L.pl.elemCols, px: L.pl.px, n: b.ant, arr: [a.x1 - a.x0, a.z1 - a.z0],
      gk: !!document.getElementById('f3d-bf-gk'), gkv: (document.getElementById('f3d-bf-gk') || {}).value, side }; });
  ok('天線單元 54 × 20（含 dummy 2 圈）、間距＝單元間距、3D 畫 1080 個；禁置區 78.59 × 204.67', Q1.er === 54 && Q1.ec === 20 && near(Q1.px, 3.7084, 1e-6) && Q1.n === 1080 &&
     near(Q1.arr[0], 204.67, 0.01) && near(Q1.arr[1], 78.59, 0.01), Q1);
  ok('BF IC 分頁：「兩組中間多空 2 排」、kv 寫「天線禁置區（跟著 BF IC）」、說明寫陣列跟著變', Q1.gk && Q1.gkv === '2' && /天線禁置區（跟著 BF IC）/.test(Q1.side) && /陣列與塑膠窗跟著變/.test(Q1.side), Q1.side.slice(0, 300));
  await page.evaluate(() => { const el = document.getElementById('f3d-bf-gk'); el.value = '4'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(600);
  const Q2 = await page.evaluate(() => ({ gk: layout3dFr2.bf.gapK, L: G.fr2_ant_L, er: RRU3DFR2.dbg.LAY().pl.elemRows }));
  ok('改成多空 4 排 → layout3d_fr2.bf.gapK＝4、禁置區長 ＋2 × 單元間距、單元 56 列', Q2.gk === 4 && near(Q2.L, 204.67 + 2 * 3.7084, 0.02) && Q2.er === 56, Q2);
  await page.evaluate(() => { const el = document.getElementById('f3d-bf-gk'); el.value = '2'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(600);
  ok('改回 2 排（預設）→ 不寫 gapK', await page.evaluate(() => !layout3dFr2.bf || !('gapK' in layout3dFr2.bf)));
  // 十字形的塑膠窗：前腔 20、垂直掃描 70° → 垂直掃描從兩組的中心線算、超出禁置區的上下兩端 → 前蓋的開口是合起來的輪廓
  await page.evaluate(() => { document.getElementById('fr2_cav_f').value = 20; document.getElementById('fr2_scan_el').value = 70; recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().lay.wins.length > 1, null, { timeout: 90000 });
  await page.waitForTimeout(400);
  const Q3 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, P = D.P(), lay = P.lay, a = lay.arr, L = D.LAY();
    let plate = null; D.scene.traverse(o => { if (o.isMesh && o.userData.what === 'fplate') plate = o; });
    const top = L.yFC1, pos = plate.geometry.attributes.position, idx = plate.geometry.index;
    const tri = []; const n = idx ? idx.count : pos.count;
    for (let i = 0; i < n; i += 3) { const v = [0, 1, 2].map(k => { const j = idx ? idx.getX(i + k) : i + k; return [pos.getX(j), pos.getY(j), pos.getZ(j)]; });
      if (v.every(p => Math.abs(p[1] - top) < 0.05)) tri.push(v); }
    const cover = (x, z) => tri.some(([A, B, C]) => { const s = (p, q, r) => (q[0] - p[0]) * (r[2] - p[2]) - (q[2] - p[2]) * (r[0] - p[0]);
      const d1 = s(A, B, [x, 0, z]), d2 = s(B, C, [x, 0, z]), d3 = s(C, A, [x, 0, z]); return !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0)); });
    const cz = (a.z0 + a.z1) / 2, xTop = a.x1 + 1.5;
    return { wins: lay.wins.length, A: lay.A_win, bb: (lay.win.x1 - lay.win.x0) * (lay.win.z1 - lay.win.z0), tris: tri.length,
      inBox: cover((a.x0 + a.x1) / 2, cz), arm: cover(xTop, cz), beside: cover(xTop, a.z0 - 8), far: cover(4, 4), inside: Fr2Calc.inRects(lay.wins, xTop, cz) };
  });
  ok('十字形：塑膠窗好幾塊、合起來的面積比外框小', Q3.wins > 1 && Q3.A < Q3.bb - 1, Q3);
  ok('前蓋開口照合起來的輪廓：禁置區裡、垂直掃描伸出去的那一段沒有前蓋；旁邊（掃描範圍外）、外殼角落有前蓋', !Q3.inBox && Q3.inside && !Q3.arm && Q3.beside && Q3.far, Q3);
  console.log('\n[R] 天線掃描範圍（使用者的步驟 1–3）：半透明、不擋機台、點不到、工具列開關、報告不畫；軸心＝每組 H／V 極化的中心');
  const R1 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg, lay = D.P().lay, a = lay.arr; let sc = null; D.scene.traverse(o => { if (o.name === 'scan') sc = o; });
    if (!sc) return { has: false };
    const meshes = [], lines = []; sc.children.forEach(o => { if (o.isMesh) meshes.push(o); else if (o.isLine || o.isLineSegments) lines.push(o); });
    const m = meshes[0], pos = m.geometry.attributes.position, yS = sc.userData.yS, top = [];
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - yS) < 1e-3) top.push([pos.getX(i), pos.getZ(i)]);
    // 水平掃描的頂邊 z ＝ 軸心 ± yS·tan(水平)；垂直掃描的頂邊 x ＝ 軸心 ± yS·tan(垂直)
    const hz = lay.scanZ.flatMap(z => [z - yS * lay.tanAz, z + yS * lay.tanAz]), vx = lay.scanX.flatMap(x => [x - yS * lay.tanEl, x + yS * lay.tanEl]);
    const okH = hz.every(z => top.some(p => Math.abs(p[1] - z) < 1e-3)), okV = vx.every(x => top.some(p => Math.abs(p[0] - x) < 1e-3));
    // 點不到：每一個物件的 raycast 都換成空函式（不加入任何交點）
    const hitArr = []; sc.children.forEach(o => { if (!(o.isMesh || o.isLine)) return; if (Object.prototype.hasOwnProperty.call(o, 'raycast')) o.raycast({}, hitArr); else hitArr.push('proto'); });
    const mats = meshes.map(o => o.material), tags = []; sc.children.forEach(o => { if (o.userData.scanTag) tags.push(o.element.textContent); });
    const gc = (window.bfPlanNow && bfPlanNow.plan && bfPlanNow.plan.gc) || [];
    return { has: true, vis: sc.visible, quads: sc.userData.quads, nx: lay.scanX.length, nz: lay.scanZ.length, okH, okV, hits: hitArr.length,
      trans: mats.every(t => t.transparent && t.opacity <= 0.2 && t.depthWrite === false), ao: sc.children.filter(o => o.isMesh || o.isLine).every(o => o.userData.aoSkip && o.userData.noCenter && !o.castShadow),
      inPart: Object.values(D.PARTS()).some(p => { let f = false; p && p.traverse(o => { if (o === sc) f = true; }); return f; }),
      yS, yTop: D.LAY().yTop, tags, gcX: [...new Set(gc.map(g => Math.round(g.x * 1000) / 1000))].length, gcZ: [...new Set(gc.map(g => Math.round(g.z * 1000) / 1000))].length,
      btn: document.getElementById('f3d-t-scan').getAttribute('aria-pressed') };
  });
  const RT = await page.evaluate(() => { const D = RRU3DFR2.dbg, m0 = D.state.mode; D.modeSet('therm'); let sc = null; D.scene.traverse(o => { if (o.name === 'scan') sc = o; });
    const t = sc.children.filter(o => o.isMesh).map(o => [o.material.transparent, o.material.opacity]); D.modeSet(m0); return t; });
  ok('熱分佈時照樣半透明（原本被換成不透明灰、整塊變黑）', RT.length > 0 && RT.every(([t, o]) => t && o <= 0.2), RT);
  ok('有掃描範圍、預設顯示（工具列「掃描角」按下）', R1.has && R1.vis && R1.btn === 'true', R1);
  ok('面數＝2 × (水平軸心數＋垂直軸心數)；軸心數＝BF IC 兩組中心的不同位置數（每組 H／V 極化的中心）', R1.quads === 2 * (R1.nx + R1.nz) && R1.nx === R1.gcX && R1.nz === R1.gcZ, R1);
  ok('頂邊照掃描角：水平＝軸心 ± 高 × tan(水平)、垂直＝軸心 ± 高 × tan(垂直)；高度高過前蓋', R1.okH && R1.okV && R1.yS > R1.yTop, R1);
  ok('半透明、不寫深度、不進 AO（不會畫成黑色）、不投影、不算進外框；不屬於任何部件', R1.trans && R1.ao && !R1.inPart, R1);
  ok('點不到（raycast 換成空函式）', R1.hits === 0, R1);
  ok('標籤：水平／垂直掃描角與軸心（每組 H／V 極化的中心）、天線禁置區', R1.tags.length === 3 && R1.tags.some(t => /水平掃描 ±/.test(t) && /極化的中心/.test(t)) && R1.tags.some(t => /垂直掃描 ±/.test(t)) && R1.tags.some(t => /天線禁置區/.test(t)), R1.tags);
  const R2 = await page.evaluate(() => {
    const D = RRU3DFR2.dbg; let sc = null; D.scene.traverse(o => { if (o.name === 'scan') sc = o; });
    const tagVis = () => sc.children.filter(o => o.userData.scanTag).every(o => o.visible), out = {};
    document.getElementById('f3d-t-scan').click(); out.off = { vis: sc.visible, btn: document.getElementById('f3d-t-scan').getAttribute('aria-pressed'), tag: sc.children.filter(o => o.userData.scanTag).some(o => o.visible) };
    document.getElementById('f3d-t-scan').click(); out.on = { vis: sc.visible, tag: tagVis() };
    document.getElementById('f3d-t-lbl').click(); out.lblOff = { vis: sc.visible, tag: sc.children.filter(o => o.userData.scanTag).some(o => o.visible) };
    document.getElementById('f3d-t-lbl').click(); out.lblOn = tagVis();
    document.querySelector('.f3d [data-state="flat"]').click(); D.settle(); out.flat = sc.visible;
    document.querySelector('.f3d [data-state="exp"]').click(); D.settle(); out.exp = sc.visible;
    document.querySelector('.f3d [data-state="asm"]').click(); D.settle(); out.asm = sc.visible;
    out.snap = !!RRU3DFR2.snapshot(400, 250); out.after = sc.visible;
    return out;
  });
  ok('按「掃描角」→ 收起來（含標籤）；再按 → 顯示', !R2.off.vis && R2.off.btn === 'false' && !R2.off.tag && R2.on.vis && R2.on.tag, R2);
  ok('「標籤」鈕只收標籤、掃描範圍照畫', R2.lblOff.vis && !R2.lblOff.tag && R2.lblOn, R2);
  ok('拆機攤開不畫；爆炸、組裝照畫', !R2.flat && R2.exp && R2.asm, R2);
  ok('報告用的 3D 圖拍完照樣顯示', R2.snap && R2.after, R2);
  // 換掃描角 → 重建、頂邊跟著變
  await page.evaluate(() => { document.getElementById('fr2_scan_az').value = 45; recalc(); switchTab(3); });
  await page.waitForFunction(() => { let sc = null; RRU3DFR2.dbg.scene.traverse(o => { if (o.name === 'scan') sc = o; }); return sc && Math.abs(RRU3DFR2.dbg.P().lay.tanAz - Math.tan((45 + (+document.getElementById('fr2_scan_mg').value || 0)) * Math.PI / 180)) < 1e-9; }, null, { timeout: 90000 });
  await page.waitForTimeout(300);
  const R3 = await page.evaluate(() => { const D = RRU3DFR2.dbg, lay = D.P().lay; let sc = null; D.scene.traverse(o => { if (o.name === 'scan') sc = o; });
    const m = sc.children.find(o => o.isMesh), pos = m.geometry.attributes.position, yS = sc.userData.yS, top = [];
    for (let i = 0; i < pos.count; i++) if (Math.abs(pos.getY(i) - yS) < 1e-3) top.push(pos.getZ(i));
    const hz = lay.scanZ.flatMap(z => [z - yS * lay.tanAz, z + yS * lay.tanAz]);
    return { ok: hz.every(z => top.some(v => Math.abs(v - z) < 1e-3)), tag: sc.children.filter(o => o.userData.scanTag).map(o => o.element.textContent).find(t => /水平/.test(t)) }; });
  ok('改水平掃描角 → 掃描範圍重建、頂邊與標籤跟著變', R3.ok && /水平掃描 ±/.test(R3.tag), R3);

  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  console.log('\n[S] 陣列手填 → 3D「BF IC」分頁直接給「↺ 改成跟著 BF IC」，BF IC 留在原地；固定的座標按「置中」一定清得掉');
  await page.evaluate(async () => {
    await cloudLoadOne('F2'); if (layout3dFr2) { delete layout3dFr2.bf; l3fTidy(); }
    G.fr2_ant_manual = true; ['fr2_ant_L', 'fr2_ant_W'].forEach(k => { const el = document.getElementById(k); if (el) el.value = String(G[k]); });
    recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().bf && RRU3DFR2.dbg.P().bf.antManual && document.querySelector('#f3d-bf-antman'), null, { timeout: 30000 });
  await page.evaluate(() => { const b = document.querySelector('.f3d [data-pn="bf"], .f3d [data-tab="bf"]'); if (b) b.click(); });
  await page.waitForTimeout(300);
  const S0 = await page.evaluate(() => ({ txt: document.querySelector('#f3d-bf-antman').innerText, btn: !!document.querySelector('#f3d-bf-follow'), kv: document.querySelector('#f3d-bf').innerText,
    pl: (({ r, c, edgeB, edgeL }) => ({ r, c, edgeB, edgeL }))(bfPlanNow.plan) }));
  ok('手填：BF IC 分頁最上面寫「天線陣列目前是手填的 … 不會跟著 BF IC 變」、現在的排法與位置、有「↺ 改成跟著 BF IC」鈕',
     /天線陣列目前是手填的 [\d.]+ × [\d.]+ mm，不會跟著 BF IC 變/.test(S0.txt) && S0.txt.includes(S0.pl.r + ' 列 × ' + S0.pl.c + ' 行') && S0.btn && /天線陣列（手填）/.test(S0.kv), S0);
  await page.evaluate(() => document.querySelector('#f3d-bf-follow').click());
  await page.waitForFunction(() => !G.fr2_ant_manual && RRU3DFR2.dbg.P().bf && !RRU3DFR2.dbg.P().bf.antManual, null, { timeout: 30000 });
  await page.waitForTimeout(300);
  const S1 = await page.evaluate(() => ({ box: !!document.querySelector('#f3d-bf-antman'), kv: document.querySelector('#f3d-bf').innerText, bf: JSON.stringify(layout3dFr2.bf),
    pl: (({ r, c, edgeB, edgeL }) => ({ r, c, edgeB, edgeL }))(bfPlanNow.plan), eb: document.querySelector('#f3d-bf-eb-auto').getAttribute('aria-pressed'), dirty: projectIsDirty() }));
  ok('按下去 → 陣列跟著 BF IC（BF IC 分頁寫「天線禁置區（跟著 BF IC）」、手填的提示消失）；排法與最下面那一列／最左邊那一行不動',
     !S1.box && /天線禁置區（跟著 BF IC）/.test(S1.kv) && S1.pl.r === S0.pl.r && S1.pl.c === S0.pl.c && near(S1.pl.edgeB, S0.pl.edgeB, 0.01) && near(S1.pl.edgeL, S0.pl.edgeL, 0.01) && S1.dirty, { S0: S0.pl, S1 });
  ok('BF IC 的座標固定了 → 位置兩格的「置中」鈕是暗的（按了會清掉）', S1.eb === 'false' && /"edgeB"/.test(S1.bf), S1);
  // 固定的座標剛好落在置中的位置（偏移 0）：按「置中」照樣清掉（原本只看偏移是不是 0 → 清不掉）
  await page.evaluate(() => { const a = fr2AntNow; r3fOnEdit({ bfPos: { edgeB: Math.round((_num(G.fr2_rf_L) / 2 - (a.actL - a.tileX) / 2) * 100) / 100 } }); switchTab(3); });
  await page.waitForTimeout(500);
  const S2a = await page.evaluate(() => ({ dx: G.fr2_ant_dx, at: fr2BfAt() }));
  await page.evaluate(() => document.querySelector('#f3d-bf-eb-auto').click());
  await page.waitForTimeout(500);
  const S2 = await page.evaluate(() => ({ at: fr2BfAt(), eb: document.querySelector('#f3d-bf-eb-auto').getAttribute('aria-pressed') }));
  ok('下緣固定在置中的位置（偏移 0）→ 按「置中」清掉固定、鈕變亮', Math.abs(S2a.dx) < 0.01 && S2a.at.b != null && S2.at.b === null && S2.eb === 'true', { S2a, S2 });
  // 沒固定、偏移是參數控制台填的（fr2AntOffEdit 清掉固定）→ 格子顯示數字、「置中」鈕是暗的，按了偏移歸 0
  await page.evaluate(() => { const el = document.getElementById('fr2_ant_dx'); el.value = '-5'; el.dispatchEvent(new Event('change')); switchTab(3); });
  await page.waitForTimeout(500);
  const S3a = await page.evaluate(() => ({ dx: G.fr2_ant_dx, at: fr2BfAt(), eb: document.querySelector('#f3d-bf-eb-auto').getAttribute('aria-pressed'), v: document.querySelector('#f3d-bf-eb').value }));
  await page.evaluate(() => document.querySelector('#f3d-bf-eb-auto').click());
  await page.waitForTimeout(500);
  const S3 = await page.evaluate(() => ({ dx: G.fr2_ant_dx, eb: document.querySelector('#f3d-bf-eb-auto').getAttribute('aria-pressed') }));
  ok('沒固定、參數控制台填了偏移・長 −5 → 「置中」鈕是暗的、格子有數字；按了 → 偏移歸 0、鈕變亮', S3a.dx === -5 && S3a.at.b === null && S3a.eb === 'false' && S3a.v !== '' && S3.dx === 0 && S3.eb === 'true', { S3a, S3 });
  const S4 = await page.evaluate(async () => { await cloudLoadOne('F2'); G.fr2_ant_manual = true; recalc(); switchTab(3); await new Promise(r => setTimeout(r, 600));
    const t = document.querySelector('#f3d-bf-antman'); return t ? t.innerText : ''; });
  ok('手填的提示寫清楚：排法與位置不動、間距改照天線單元（其他列、行可能挪一點）', /排法與位置不動/.test(S4) && /間距改照天線單元/.test(S4) && /可能挪一點/.test(S4), S4);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  console.log('\n[T] 外殼四角 R 大也不會出現深灰面、殼邊 R（使用者 2026-12）');
  await page.evaluate(() => { r3fOnEdit({ r3d: { base: 14, edge: 3 } }); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().r && RRU3DFR2.dbg.P().r.edge === 3, null, { timeout: 90000 });
  await page.waitForTimeout(500);
  const T1 = await page.evaluate(() => { const D = RRU3DFR2.dbg, P = D.P(), L = P.lay.L, W = P.lay.W, Y = D.LAY(); let fr = null; const w = {};
    D.scene.traverse(o => { const k = o.userData && o.userData.what; if (k) w[k] = (w[k] || 0) + 1; if (k === 'frame') fr = o; });
    // 外框牆：塗成裸鋁（第 1 組）的三角形全部朝內（朝外殼中心）；原本看位置分，大 R 時外側圓角中段被當成內側 → 深灰
    const g = fr.geometry, pos = g.attributes.position, nor = g.attributes.normal, grp = g.groups.find(q => q.materialIndex === 1); let out = 0, n = 0;
    if (grp) for (let i = grp.start; i < grp.start + grp.count; i += 3) { n++; const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
      if ((cx - L / 2) * nor.getX(i) + (cz - W / 2) * nor.getZ(i) > 0) out++; }
    let fe = null; D.scene.traverse(o => { if (o.userData && o.userData.what === 'fedge') fe = o; });
    const bb = fe && fe.geometry.boundingBox || (fe && (fe.geometry.computeBoundingBox(), fe.geometry.boundingBox));
    return { w, n, out, top: bb && bb.max.y, yFC1: Y.yFC1, inp: !!document.querySelector('#f3d-r-edge'), l3: JSON.stringify(layout3dFr2 && layout3dFr2.r) }; });
  ok('外殼四角 R 14：外框牆塗裸鋁的面全部朝內（外側圓角不會變成一塊深灰）', T1.n > 0 && T1.out === 0, { n: T1.n, out: T1.out });
  ok('殼邊 R 3：前蓋頂邊、後殼底邊各多一圈圓角帶（fedge／redge），前蓋板分成兩塊（主體＋內縮的頂層）；圓角帶頂＝前蓋外表面',
     T1.w.fedge === 1 && T1.w.redge === 1 && T1.w.fplate === 2 && T1.w.rbase === 2 && Math.abs(T1.top - T1.yFC1) < 1e-6, T1);
  ok('鰭片分頁有「殼邊 R」那一格；存進 layout3d_fr2.r.edge', T1.inp && /"edge":3/.test(T1.l3), T1.l3);
  await page.evaluate(() => { r3fOnEdit({ r3d: { base: 14 } }); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().r && RRU3DFR2.dbg.P().r.edge === undefined, null, { timeout: 90000 });
  const T2 = await page.evaluate(() => { const w = {}; RRU3DFR2.dbg.scene.traverse(o => { const k = o.userData && o.userData.what; if (k) w[k] = (w[k] || 0) + 1; }); return w; });
  ok('殼邊 R 清空 → 回到原本（一塊板、沒有圓角帶）', !T2.fedge && !T2.redge && T2.fplate === 1 && T2.rbase === 1, T2);
  await page.evaluate(async () => { r3fOnEdit({ r3d: {} }); await cloudLoadOne('F2'); });

  console.log('\n[U] 殼體與基準點：基準 0＝後殼基座內面、板子照離基座高度擺、貼基座時基座挖凹槽、前蓋裙邊（使用者定義 2026-12）');
  await page.evaluate(async () => { await cloudLoadOne('F2'); const i = components.digital.findIndex(x => x.Component === 'DDR'); fr2SinkSet('digital', i, 'rear'); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.LAY().inst.some(o => o.row.name === 'DDR' && o.sink === 'rear'), null, { timeout: 90000 });
  await page.waitForTimeout(400);
  const scanU = () => page.evaluate(() => { const D = RRU3DFR2.dbg, Y = D.LAY(), P = D.P(), w = {}, b = Y.boards; let datum = null, sk = null;
    D.scene.traverse(o => { const k = o.userData && o.userData.what; if (k) w[k] = (w[k] || 0) + 1; if (o.userData && o.userData.datum && o.isLine) datum = o; if (k === 'fframe') sk = o; });
    const dd = Y.inst.filter(o => o.row.name === 'DDR');
    if (sk && !sk.geometry.boundingBox) sk.geometry.computeBoundingBox();
    return { w, pockets: (Y.pockets || []).length, pkD: (Y.pockets || []).map(q => q.depth), dd: dd.map(o => ({ pk: !!o.pk, tim: !!(o.pk && o.pk.tim), ped: o.pedH, tall: o.tall, deep: !!o.deep })),
      up: { dg: b.dg.y0 - Y.yCavR, rf: b.rf.y0 - Y.yCavR, rim: Y.yRim - Y.yCavR, fin: Y.yFC - Y.yCavR }, st: P.stack, datum: !!datum, datumY: datum && datum.position.y, yCavR: Y.yCavR,
      skirt: sk && [sk.geometry.boundingBox.min.y, sk.geometry.boundingBox.max.y], yRim: Y.yRim, yFC: Y.yFC,
      tags: D.btags().map(t => t.element.textContent), warn: document.getElementById('f3d-comp-warn').textContent }; });
  const U1 = await scanU();
  ok('離基座 0：Digital 背面貼基座（離基座 0）、RF 背面 11.6；殼體照後腔 15／前腔 14（後殼開口離基座 15、前蓋內面 29）', near(U1.up.dg, 0) && near(U1.up.rf, 11.6) && near(U1.up.rim, 15) && near(U1.up.fin, 29), U1.up);
  ok('DDR 熱往後殼、本體在 Digital 背面 → 基座挖凹槽（TIM 貼凹槽底、沒有凸台）；基座多一層挖穿的上層＋淺的凹槽塞回的底', U1.pockets > 0 && U1.dd.every(o => o.pk && o.tim && o.ped === 0 && !o.tall) && U1.w.rbase >= 2, U1);
  ok('基準 0：基座內面一圈虛線（點不到）＋「基準 0」標籤；板子標籤寫「背面離基座」', U1.datum && near(U1.datumY, U1.yCavR + 0.08) && U1.tags.some(t => /^基準 0/.test(t)) && U1.tags.some(t => /Digital 板.*背面離基座 0$/.test(t)) && U1.tags.some(t => /RF 板.*背面離基座 11\.6/.test(t)), U1.tags);
  ok('前蓋的裙邊：後殼開口 → 前蓋內面（前腔 14）；後殼外框牆只到開口', U1.skirt && near(U1.skirt[0], U1.yRim) && near(U1.skirt[1], U1.yFC), U1);
  // 離基座 8：板子全部往上 8、殼體不動 → DDR 改成凸台（不用挖凹槽）
  await page.evaluate(() => { document.getElementById('fr2_base_h').value = 8; recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && Math.abs(RRU3DFR2.dbg.P().stack.baseH - 8) < 1e-9, null, { timeout: 90000 });
  await page.waitForTimeout(300);
  const U2 = await scanU();
  ok('離基座 8：板子全部往上 8（Digital 8、RF 19.6）、殼體不動（開口 15、前蓋內面 29）；DDR 改成從基座長凸台、沒有凹槽', near(U2.up.dg, 8) && near(U2.up.rf, 19.6) && near(U2.up.rim, 15) && near(U2.up.fin, 29) &&
     U2.pockets === 0 && U2.dd.every(o => !o.pk && o.ped > 0), { up: U2.up, dd: U2.dd, pk: U2.pockets });
  // 基座太薄：凹槽底到鰭片側不到 3 mm → 照挖、鰭片側補肉外凸（同 FR1；使用者 2026-12，細節見 fr2-boss-3d.test.js）
  await page.evaluate(() => { document.getElementById('fr2_base_h').value = 0; document.getElementById('t_base').value = 3.5; recalc(); switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().stack.tBase === 3.5 && RRU3DFR2.dbg.P().stack.baseH === 0, null, { timeout: 90000 });
  await page.waitForTimeout(300);
  const U3 = await scanU();
  const U3b = await page.evaluate(() => { const Y = RRU3DFR2.dbg.LAY(), t = RRU3DFR2.dbg.P().stack.tBase; return { b: Y.bosses.map(b => b.h), want: Math.max(...Y.pockets.map(q => q.depth)) - (t - 3), asm: document.getElementById('f3d-a-ped-s').textContent }; });
  ok('基座 3.5 → DDR 的凹槽照挖、鰭片側補肉外凸（凹槽底留 3 mm）；沒有「凹槽太深」的提醒，「假設」分頁寫出補肉', U3.dd.every(o => o.pk && o.tim && !o.tall) && U3.w.rboss > 0 && near(Math.max(...U3b.b), U3b.want) && !/凹槽太深/.test(U3.warn) && /補肉.*DDR.*外凸/.test(U3b.asm), { dd: U3.dd, w: U3.warn, U3b });
  // 疊層剖面：逐段寫離基座多高
  const U4 = await page.evaluate(() => { document.getElementById('t_base').value = 7; recalc(); return new Promise(r => setTimeout(() => { const D = RRU3DFR2.dbg; document.querySelector('.f3d #f3d-t-sec').click();
    setTimeout(() => { const t = document.getElementById('f3d-stackup').textContent; document.querySelector('.f3d #f3d-t-sec').click(); r(t); }, 400); }, 1200)); });
  ok('疊層剖面面板：殼體內部（後腔＋前腔）、每段離基座多高、離基座高度那一段、基座內面＝基準 0', /殼體內部：後腔 15/.test(U4) && /離基座 0～1\.6/.test(U4) && /PCB離下蓋內壁高/.test(U4) && /基準 0/.test(U4), U4);
  await page.evaluate(async () => { const i = components.digital.findIndex(x => x.Component === 'DDR'); fr2SinkSet('digital', i, ''); await cloudLoadOne('F2'); });

  console.log('\n[V] 選取後按住直接拖曳（不必開「移動」）；按在沒選取的元件上照樣旋轉；側視也跟著游標（使用者要求 2026-12）');
  await page.evaluate(() => { switchTab(3); });
  await page.waitForFunction(() => RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().key === 'F2', null, { timeout: 90000 });
  const vTop = async std => { await page.evaluate(s => { const D = RRU3DFR2.dbg; D.setEdit(false); const b = document.querySelector('.f3d [data-solo="dg"]'); if (b.getAttribute('aria-pressed') !== 'true') b.click();
    document.querySelector('.f3d .vc-f[data-std="' + s + '"]').click(); D.settle(); }, std); await page.waitForTimeout(350); };
  const fp = () => page.evaluate(() => { const D = RRU3DFR2.dbg, L = D.LAY(), o = L.inst.find(q => q.row.name === 'FPGA'), dd = L.inst.find(q => q.row.name === 'DDR' && q.i === 0);
    return { k: 'c:' + o.key, x: o.x, z: o.z, pt: D.screenOfKey('c:' + o.key), dk: 'c:' + dd.key, dx: dd.x, dz: dd.z, dpt: D.screenOfKey('c:' + dd.key),
      cam: D.camera.position.toArray(), sel: D.sel(), edit: D.state.edit, h: components.digital.find(c => c.Component === 'FPGA')['Height(mm)'],
      pw: JSON.stringify((layout3dFr2 && layout3dFr2.posW || {})[components.digital.find(c => c.Component === 'FPGA')._cid] || null) }; });
  const dragBy = async (pt, dx, dy) => { await page.mouse.move(pt.x, pt.y); await page.mouse.down(); await page.mouse.move(pt.x + dx, pt.y + dy, { steps: 10 }); await page.mouse.up(); await page.waitForTimeout(600); };
  await page.evaluate(() => RRU3DFR2.dbg.select(null));
  await vTop('top');
  const V0 = await fp();
  await dragBy(V0.pt, 60, 20);
  const V1 = await fp();
  ok('沒選取、沒開「移動」：按在元件上拖＝旋轉視角（元件不動、不會被選取）', !V1.edit && near(V1.x, V0.x) && near(V1.z, V0.z) && !V1.sel && V1.cam.some((c, i) => Math.abs(c - V0.cam[i]) > 1), { V0, V1 });
  await vTop('top');
  const V2a = await fp();
  await page.mouse.click(V2a.pt.x, V2a.pt.y); await page.waitForTimeout(300);
  const V2s = await fp();
  ok('點一下＝選取（照舊）', V2s.sel === V2a.k, V2s.sel);
  await page.mouse.move(V2a.pt.x + 1, V2a.pt.y); await page.waitForTimeout(250); await page.mouse.move(V2a.pt.x, V2a.pt.y); await page.waitForTimeout(300);
  const cur = await page.evaluate(() => document.getElementById('f3d-cv').style.cursor);
  ok('游標停在已選取的那一顆上＝抓取游標（grab）', cur === 'grab', cur);
  await dragBy(V2a.pt, 40, 30);
  await page.waitForFunction(() => RRU3DFR2.dbg.built(), null, { timeout: 90000 });
  const V2 = await fp();
  ok('已選取：按住拖曳＝移動（不必開「移動」），長度寫回元件相對高度／橫向寫進 posW、視角不動', !V2.edit && (Math.abs(V2.x - V2a.x) > 0.25 || Math.abs(V2.z - V2a.z) > 0.25) &&
     (V2.h !== V2a.h || V2.pw !== V2a.pw) && V2.cam.every((c, i) => Math.abs(c - V2a.cam[i]) < 1e-6), { V2a, V2 });
  await dragBy(V2.dpt, 50, -30);
  const V3 = await fp();
  ok('選取 FPGA 時按在別的元件（DDR）上拖＝旋轉：DDR 不動、FPGA 照樣選著', near(V3.dx, V2.dx) && near(V3.dz, V2.dz) && V3.sel === V2.k && V3.cam.some((c, i) => Math.abs(c - V2.cam[i]) > 1), { V2, V3 });
  // 側視（看板子的邊）：射線跟板面幾乎平行 → 改用螢幕位移換算，元件跟著游標走
  await vTop('front');
  await page.evaluate(k => RRU3DFR2.dbg.select(k), V2.k); await page.waitForTimeout(200);
  const V4a = await fp();
  await dragBy(V4a.pt, -40, 0);
  await page.waitForFunction(() => RRU3DFR2.dbg.built(), null, { timeout: 90000 });
  await page.waitForTimeout(300);
  const V4 = await fp();
  const mv = V4.pt.x - V4a.pt.x;
  ok('側視（前視圖）拖 −40 px：元件跟著游標往左（−30～−50 px）、沒有亂跳', isFinite(V4.x) && isFinite(V4.z) && mv < -30 && mv > -50 && Math.abs(V4.pt.y - V4a.pt.y) < 3, { V4a: V4a.pt, V4: V4.pt, mv, x: [V4a.x, V4.x], z: [V4a.z, V4.z] });
  await page.evaluate(async () => { const D = RRU3DFR2.dbg; D.select(null); document.querySelector('.f3d [data-solo=""]').click(); await cloudLoadOne('F2'); });

  console.log('\n[W] 數位 I/O（使用者回報 2026-12：FR2 3D 沒有 I/O → 同 FR1 補上）：預設清單、位置、跟 SFP 籠綁在一起、補肉、拖曳、隱藏、存檔');
  await page.evaluate(async () => {
    const d = JSON.parse(JSON.stringify(window.__db.projects.F2)); d.project_name = '毫米波 I/O 案'; delete d.layout3d_fr2; delete d.rru_result;
    d.digital_data.push({ Component: 'SFP module', Type: 'SFP', Qty: 2, 'Power(W)': 1.5, 'Height(mm)': 25, 'Limit(C)': 85, R_jc: 0, Board_Type: 'IC top', TIM_Type: 'Pad', Pad_L: 40, Pad_W: 14, _cid: 'c_sfp_w' });
    Object.assign(d.global_params, { fr2_dg_x: 0, fr2_dg_z: 0, fr2_pw_mode: 'merged', fr2_rf_sink: 'rear', fr2_dg_sink: 'front', fr2_cav_r: 30, fr2_base_h: 6, t_base: 7 });
    window.__db.projects.F3 = d; await cloudLoadOne('F3'); switchTab(3);
  });
  const wReady = async () => { await page.waitForFunction(() => window.RRU3DFR2 && RRU3DFR2.dbg.built() && RRU3DFR2.dbg.P().key === 'F3', null, { timeout: 90000 }); await page.waitForTimeout(350); };
  await wReady();
  const io = () => page.evaluate(() => { const D = RRU3DFR2.dbg, Y = D.LAY(), g = D.REAR().userData.io;
    return { tab: document.querySelector('.f3d [role="tab"][aria-selected="true"]').dataset.tab, n: g.children.length, base: Y.yBase0, cav: Y.yCavR, rim: Y.yRim,
      p: D.ioLayout().map(q => ({ id: q.it.id, type: q.it.type, lab: D.ioLabel(q.i), z: q.z, h: q.y - Y.yCavR, y: q.y, fh: q.fh, w: q.w, lock: q.lock, auto: q.auto, cz: q.o && q.o.z, cy: q.o && q.o.y0 + q.o.away * q.fh / 2 - q.o.away * 2 })),
      rows: [...document.querySelectorAll('#f3d-io-list li')].map(li => [li.querySelector('.pn').textContent, li.querySelector('.p-t').value, li.querySelector('.p-z').value, li.querySelector('.p-y').value, li.querySelector('.p-y').readOnly]),
      tags: g.children.map(pg => pg.children.find(o => o.userData.portTag)).filter(t => t && t.visible).map(t => t.element.textContent),
      warn: document.getElementById('f3d-io-warn').hidden ? '' : document.getElementById('f3d-io-warn').textContent, note: document.getElementById('f3d-io-note').hidden ? '' : document.getElementById('f3d-io-note').textContent,
      boss: Y.bosses.filter(b => b.ports.length).map(b => ({ h: b.h, z0: b.z0, z1: b.z1 })), saved: layout3dFr2 && layout3dFr2.io, pw: layout3dFr2 && layout3dFr2.posW && layout3dFr2.posW.c_sfp_w, dirty: projectIsDirty(), T: calcResults.rows.map(r => [r.Component, r.Tc, r['Height(mm)']]) }; });
  await page.click('#f3d-tab-io'); await page.waitForTimeout(200);
  const W0 = await io();
  if (process.env.SHOT) { await page.waitForTimeout(800); await page.locator('.f3d').screenshot({ path: process.env.SHOT + '-1.png' }); }
  ok('「I/O」分頁：預設清單＝SFP × 2（跟元件數量一樣）、RJ45、電源、Debug port、Signal；3D 各一個接頭、標籤', W0.tab === 'io' && W0.n === 6 && W0.p.map(q => q.type).join() === 'sfp,sfp,rj45,pwr,dbg,sig' && W0.tags.length === 6 && W0.rows[0][0] === 'SFP1', W0);
  ok('沒動過 → 不寫 layout3d_fr2.io、不是未存修改、沒有警告', W0.saved == null && !W0.dirty && !W0.warn, W0);
  ok('SFP 光口對齊 PCB 上的 SFP 籠（橫向＝籠子、高度固定）；其他接頭自動落在後殼端牆裡、互不重疊、不出外殼',
     W0.p.filter(q => q.type === 'sfp').every(q => q.lock && near(q.z, q.cz) && near(q.y, q.cy, 0.01)) && W0.rows[0][4] && W0.p.filter(q => q.type !== 'sfp').every(q => !q.lock && q.auto && q.y - q.fh / 2 >= W0.base - 1e-6 && q.y + q.fh / 2 <= W0.rim + 1e-6), W0.p);
  // 側欄改橫向、高度、類型；亂打放回；清空回到自動
  const setIn = async (i, sel, v) => { await page.evaluate(([i, sel, v]) => { const e = document.querySelectorAll('#f3d-io-list li')[i].querySelector(sel); e.focus(); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); e.blur(); }, [i, sel, v]); await wReady(); };
  await setIn(3, '.p-z', '300'); await setIn(3, '.p-y', '12');
  const W1 = await io();
  ok('電源打橫向 300、高度 12（距下蓋內壁）→ 3D 移過去、寫進 layout3d_fr2.io、算未存修改；溫度不變', near(W1.p[3].z, 300) && near(W1.p[3].h, 12) && W1.saved.length === 6 && W1.saved[3].pos === 300 && W1.saved[3].y === 12 && W1.saved[2].pos === null && W1.dirty && JSON.stringify(W1.T) === JSON.stringify(W0.T), W1);
  await setIn(3, '.p-z', 'abc'); const W1b = await io();
  await setIn(3, '.p-z', ''); await setIn(3, '.p-y', ''); const W1c = await io();
  ok('亂打 → 放回原值；清空 → 回到自動', W1b.p[3].z === 300 && W1b.rows[3][2] === '300' && W1c.p[3].auto && near(W1c.p[3].z, W0.p[3].z) && near(W1c.p[3].h, W0.p[3].h), { W1b: W1b.rows[3], W1c: W1c.p[3] });
  // 補肉：框低過後殼基座的鰭片側
  await setIn(3, '.p-y', '-6'); const W2 = await io();
  ok('電源往下到框低過後殼基座 → 鰭片側補肉（框外留 3 mm）、分頁寫出來', W2.boss.length === 1 && near(W2.boss[0].h, W2.base - (W2.p[3].y - 7 - 3), 0.01) && W2.boss[0].z0 < W2.p[3].z - 10 && /補肉.*電源/.test(W2.note), { b: W2.boss, n: W2.note });
  if (process.env.SHOT) { await page.evaluate(() => { const D = RRU3DFR2.dbg; document.querySelector('.f3d [data-solo="rear"]').click(); D.settle(); }); await page.waitForTimeout(800); await page.locator('.f3d').screenshot({ path: process.env.SHOT + '-2.png' }); await page.evaluate(() => { document.querySelector('.f3d [data-solo=""]').click(); }); }
  await setIn(3, '.p-y', '28'); const W2b = await io();
  ok('往上超過後殼開口 → 說明寫跨到前蓋幾 mm', !W2b.boss.length && /跨到前蓋：電源 5 mm/.test(W2b.note), W2b.note);
  await setIn(3, '.p-y', '');
  // 重疊、超出外殼
  await setIn(3, '.p-z', '200'); await setIn(4, '.p-z', '205'); const W3 = await io();
  ok('兩個接頭太近 → 琥珀色提醒重疊', /重疊/.test(W3.warn) && /電源/.test(W3.warn), W3.warn);
  // SFP：左右一起動（寫籠子的 posW）
  await page.evaluate(() => document.querySelectorAll('#f3d-io-list li')[0].querySelector('[data-a="r"]').dispatchEvent(new MouseEvent('click', { bubbles: true, shiftKey: true }))); await wReady();
  const W4 = await io();
  ok('SFP1 按 ▶（Shift＝10 mm）→ PCB 上的 SFP 籠一起往右 10 mm（存在元件的 posW）、另一顆不動', near(W4.p[0].z, W0.p[0].z + 10, 0.3) && near(W4.p[0].cz, W4.p[0].z) && Array.isArray(W4.pw) && W4.pw[0] != null && near(W4.p[1].z, W0.p[1].z), { a: W0.p[0], b: W4.p[0], pw: W4.pw });
  // 新增、刪除、改類型、順序
  await page.selectOption('#f3d-io-add-t', 'gnd'); await page.click('#f3d-io-add'); await wReady(); const W5 = await io();
  await page.evaluate(() => { document.querySelectorAll('#f3d-io-list li')[2].querySelector('[data-a="x"]').click(); }); await wReady(); const W5b = await io();
  await page.evaluate(() => { const s = document.querySelectorAll('#f3d-io-list li')[2].querySelector('.p-t'); s.value = 'aisg'; s.dispatchEvent(new Event('change', { bubbles: true })); }); await wReady(); const W5c = await io();
  ok('新增「接地」、刪掉 RJ45、把電源改成 AISG', W5.n === 7 && W5.p[6].type === 'gnd' && W5b.n === 6 && !W5b.p.some(q => q.type === 'rj45') && W5c.p[2].type === 'aisg', [W5.p.length, W5b.p.map(q => q.type), W5c.p.map(q => q.type)]);
  // 3D 拖曳（點選 → 按住拖），前視圖看端面
  await page.evaluate(() => { const D = RRU3DFR2.dbg; D.setEdit(false); document.querySelector('.f3d .vc-f[data-std="left"]').click(); D.settle(); }); await page.waitForTimeout(400);
  const key = 'io:' + W5c.p[5].id, spt = k => page.evaluate(k => RRU3DFR2.dbg.screenOfKey(k), k);
  const p0 = await spt(key); await page.mouse.click(p0.x, p0.y); await page.waitForTimeout(300);
  const selK = await page.evaluate(() => [RRU3DFR2.dbg.sel(), document.querySelector('#f3d-io-list li.sel .pn') && document.querySelector('#f3d-io-list li.sel .pn').textContent, document.querySelector('.f3d .tip, #f3d-tip').textContent]);
  if (process.env.SHOT) await page.locator('.f3d').screenshot({ path: process.env.SHOT + '-3.png' });
  await page.mouse.move(p0.x, p0.y); await page.mouse.down(); await page.mouse.move(p0.x + 30, p0.y, { steps: 8 });
  const midT = await page.evaluate(() => { const t = document.getElementById('f3d-tip'); return t.hidden ? '' : t.textContent; });
  await page.mouse.up(); await wReady(); const W6 = await io(), p1 = await spt(key);
  ok('3D 點選接地 → 分頁那一列亮起；按住往右拖 30 px → 跟著游標、寫回橫向，高度照舊自動', selK[0] === key && /接地/.test(selK[1]) && /距外殼左側/.test(midT) && near(p1.x - p0.x, 30, 6) && Math.abs(W6.p[5].z - W5c.p[5].z) > 2 && !W6.p[5].auto && W6.saved[5].y === undefined, { selK, midT, dx: p1.x - p0.x, a: W5c.p[5], b: W6.p[5] });
  await page.keyboard.press('Shift+ArrowUp'); await page.waitForTimeout(700); await wReady(); const W6b = await io();
  ok('選取後 Shift＋↑ → 高度 ＋10 mm', near(W6b.p[5].h, W6.p[5].h + 10, 0.3) && near(W6b.p[5].z, W6.p[5].z), [W6.p[5].h, W6b.p[5].h]);
  // 拖 SFP 籠 → 光口即時跟著
  const live = await page.evaluate(() => { const D = RRU3DFR2.dbg, o = D.LAY().inst.find(q => q.role === 'sfp' && q.i === 1), z = o.z; D.liveMove(o, o.x, z - 12); const q = D.ioLayout().find(p => p.o === o); const r = [z, q.z]; delete o.zl; D.liveMove(o, o.x, z); delete o.zl; return r; });
  ok('拖 SFP 籠的途中光口即時跟著', near(live[1], live[0] - 12), live);
  // 隱藏
  await page.keyboard.press('h'); await page.waitForTimeout(300);
  const W7 = await page.evaluate(() => { const D = RRU3DFR2.dbg, g = D.REAR().userData.io; return { v: g.children.map(x => x.visible), bar: document.getElementById('f3d-hidebar').textContent, tree: document.getElementById('f3d-tree').textContent }; });
  ok('H → 只藏這一個接頭、左下寫「已隱藏 I/O 1」；模型樹有「數位 I/O」', W7.v.filter(x => !x).length === 1 && !W7.v[5] && /已隱藏 I\/O 1/.test(W7.bar) && /數位 I\/O × 6/.test(W7.tree), W7);
  await page.evaluate(() => { const b = document.querySelector('#f3d-hidebar button'); b.click(); });
  // 存檔 → 還原；全部刪光也留得住；重設 → 拿掉 key
  const before = await io();
  const W8 = await page.evaluate(async () => { await cloudSaveProject(); const s = JSON.parse(JSON.stringify(window.__db.projects.F3.layout3d_fr2)); await cloudLoadOne('F1'); await cloudLoadOne('F3'); switchTab(3); return s; });
  await wReady(); const W8b = await io();
  ok('存檔寫進 layout3d_fr2.io、換專案再回來還原（位置、類型、順序）、不是未存修改', W8.io.length === 6 && JSON.stringify(W8b.p) === JSON.stringify(before.p) && !W8b.dirty, { s: W8.io, a: before.p, b: W8b.p });
  for (let k = 0; k < 6; k++) { await page.evaluate(() => document.querySelector('#f3d-io-list li [data-a="x"]').click()); await wReady(); }
  const W9 = await io();
  const W9s = await page.evaluate(async () => { await cloudSaveProject(); const s = window.__db.projects.F3.layout3d_fr2.io; await cloudLoadOne('F1'); await cloudLoadOne('F3'); switchTab(3); return JSON.stringify(s); }); await wReady(); const W9b = await io();
  ok('全部刪光 → 存成空清單、重開照樣沒有接頭（不會自己長回來）', W9.n === 0 && W9s === '[]' && W9b.n === 0, [W9.n, W9s, W9b.n]);
  await page.click('#f3d-tab-io'); await page.click('#f3d-io-reset'); await wReady(); const W10 = await io();
  ok('「重設」→ 回到預設清單、layout3d_fr2 沒有 io', W10.n === 6 && W10.saved == null, [W10.n, W10.saved]);
  // 標籤：L 關、離開分頁不顯示；PDF、報告照樣產生
  await page.keyboard.press('l'); await page.waitForTimeout(150); const t1 = (await io()).tags.length; await page.keyboard.press('l'); await page.waitForTimeout(150); const t2 = (await io()).tags.length;
  await page.evaluate(() => document.getElementById('f3d-tab-comp').click()); await page.waitForTimeout(150); const t3 = (await io()).tags.length;
  ok('接頭標籤：「I/O」分頁或「移動」時顯示、按 L 關掉、換分頁收起來', t1 === 0 && t2 === 6 && t3 === 0, [t1, t2, t3]);
  const wp = await page.evaluate(async () => { document.getElementById('f3d-t-pdf').click(); await new Promise(r => setTimeout(r, 300)); for (let i = 0; i < 240 && (RRU3DFR2.dbg.pdfBusy() || !RRU3DFR2.dbg.pdf()); i++) await new Promise(r => setTimeout(r, 250));
    const p = RRU3DFR2.dbg.pdf(), im = [...document.querySelectorAll('#f3d-pdf-pages img')].map(i => i.src); window.__pdfImgs = im; document.getElementById('f3d-pdf-x').click(); return { n: p ? p.bytes.length : 0, k: im.length }; });
  ok('輸出 PDF 照樣兩頁（左視圖、平面排列標接頭）', wp.k === 2 && wp.n > 20000, wp);
  if (process.env.SHOT) { const im = await page.evaluate(() => Promise.all(window.__pdfImgs.map(async u => { const b = await (await fetch(u)).arrayBuffer(); let s = ''; new Uint8Array(b).forEach(c => s += String.fromCharCode(c)); return btoa(s); }))); im.forEach((b, i) => fs.writeFileSync(process.env.SHOT + '-pdf' + (i + 1) + '.jpg', Buffer.from(b, 'base64'))); }
  // 分頁列一行放得下
  const tb = await page.evaluate(() => { const b = [...document.querySelectorAll('.f3d .stabs [role="tab"]')], s = document.querySelector('.f3d .stabs'); return { rows: new Set(b.map(x => Math.round(x.getBoundingClientRect().top))).size, over: s.scrollWidth - s.clientWidth }; });
  ok('八個分頁一行放得下', tb.rows === 1 && tb.over <= 0, tb);
  // FR1 不受影響
  const f1 = await page.evaluate(async () => { await cloudLoadOne('F1'); const f = _buildProjectFields('x'); return { k: 'layout3d_fr2' in f, dirty: projectIsDirty() }; });
  ok('FR1 專案不寫 layout3d_fr2', !f1.k && !f1.dirty, f1);
  await page.evaluate(async () => { await cloudLoadOne('F2'); });

  ok('沒有頁面錯誤', errors.length === 0, errors);
  console.log('\n' + (fail ? '❌' : '✅') + ' FR2 3D：' + pass + ' 通過，' + fail + ' 失敗');
  await browser.close();
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
