/*
 * 📐 機構圖定位（kcp/，外掛分頁）—— headless 驗證
 * ---------------------------------------------------------------------------
 * 用合成的缺角板子（tests/fixtures/notched-board.dxf：PCB 250 × 350、四角螺絲孔閃避，不是公司資料）走完整流程：
 *   [A] 分頁：打開才載入模組、自動收合參數控制台、離開還原；模組在 Shadow DOM 裡
 *   [B] 載入 DXF、點 PCB 外框對位（從散熱器側看）
 *   [C] 定位：PA 吸附＋同外形 4 顆；Driver 兩顆在不同高度 → 套用：
 *       Height(mm)＝最高、_hgt_src、layout3d.posW／posL；元件設定的高度格（📐、鎖定＋✂）；算未存修改
 *   [D] 存檔：專案寫入、圖面 gzip 上傳（解壓縮＝原檔）、kcp_layouts 紀錄；存完沒有未存修改
 *   [E] 重開專案：自動下載＋解壓縮、對位與 6 顆點位還原；不會被當成未存修改
 *   [F] 3D 的編輯來回（r3dOnEdit）保留 posL
 *   [G] 3D（WebGL）：有 posL 的那幾顆擺在 posL、只能左右拖；沒有 posL 的照整列高度
 *   [H] ✂ 清除逐顆位置
 *   [I] 離線／本機模式：不上傳、紀錄沒有路徑；重開 → 請開同一個檔 → 還原；開不同的檔 → 那張圖的點位清掉
 *   ④ 螺絲孔與缺口（機構圖 → 3D；案子中期才用，沒有就照 3D 自己的規則）：
 *   [M1] 自動找：8 個 Ø3.3 鎖附孔（預設採用）、Ø2.0 × 2（預設不用）、6 個板邊缺口（4 角 R8、2 長邊 R6）；分組勾選、圖上點＝採用／不用、點沒抓到的圓弧／圓＝加進來；
 *        標記：採用＝橘色實心環、④ 時圖面淡化（開關預設開，⑤ 恢復）
 *   [M2] 套用：layout3d.mech（孔 [h, w, 孔徑, 焊盤]、缺口 [h, w, R]）；④ 顯示「3D 目前照機構圖」；存檔＋重開還原（[D][E]）；3D 編輯來回保留（[F]）
 *   [M3] 3D（WebGL）：分模面螺絲＝圖面缺口（照圖面、不挪）、PCB 缺口照圖面半徑、PCB 鎖附孔＝圖面的孔（屏蔽罩螺絲）；清除 → 回到自動
 *   [J] 只做 ④ 沒點元件 → 照樣能套用（元件不動）；全部不用再套用 → 3D 回到自動
 * 執行：node tests/kcp.test.js（自己起靜態伺服器；3D 需要連 cdn.jsdelivr.net 載 three.js，連不到就跳過 [G]）
 *       SHOTS=<資料夾> 存截圖
 */
'use strict';
const http = require('http'), fs = require('fs'), path = require('path'), zlib = require('zlib');
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const ROOT = path.resolve(__dirname, '..'), FIX = path.join(__dirname, 'fixtures', 'notched-board.dxf'), SHOTS = process.env.SHOTS || '';
const EXEC = process.env.CHROMIUM_PATH || '';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const near = (a, b, t = 0.06) => typeof a === 'number' && Math.abs(a - b) <= t;
const TYPES = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json' };
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(req.url.split('?')[0]), f = path.join(ROOT, u === '/' ? 'index.html' : u);
  if (!f.startsWith(ROOT) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': TYPES[path.extname(f)] || 'application/octet-stream' }); fs.createReadStream(f).pipe(res);
});
const FULL = (name, extra) => Object.assign({ Component: name, Qty: 1, 'Power(W)': 10, 'Height(mm)': 300, Pad_L: 8, Pad_W: 8,
  Board_Type: 'Thermal Via', 'Limit(C)': 125, R_jc: 0.5, TIM_Type: 'None' }, extra || {});
const PROJ = name => ({ project_name: name, pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: { L_pcb: 350, W_pcb: 250 },
  rf_data: [FULL('Final PA', { _cid: 'c-pa', Qty: 4, 'Power(W)': 40, 'Height(mm)': 244, Pad_L: 20, Pad_W: 10, Board_Type: 'Copper Coin', R_jc: 0.3, 'Limit(C)': 225 }),
            FULL('Driver', { _cid: 'c-drv', Qty: 2, 'Height(mm)': 150 }),
            FULL('Cavity Filter', { _cid: 'c-fl', Board_Type: 'None', Pad_L: 0, Pad_W: 0, 'Height(mm)': 0, 'Power(W)': 0 })],
  digital_data: [FULL('FPGA', { _cid: 'c-fp', 'Height(mm)': 84 })], pwr_data: [] });

(async () => {
  await new Promise(r => server.listen(0, r));
  const BASE = 'http://127.0.0.1:' + server.address().port + '/';
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await page.route('**', r => { const u = r.request().url(); return u.startsWith(BASE) || u.startsWith('https://cdn.jsdelivr.net/') ? r.continue() : r.abort(); });
  await page.addInitScript(() => {
    window.Plotly = { newPlot() {}, Plots: { resize() {} }, relayout() {}, purge() {}, toImage: async () => '' };
    window.XLSX = { utils: { book_new: () => ({}), aoa_to_sheet: () => ({}), book_append_sheet() {} }, writeFile() {} };
    window.msal = { PublicClientApplication: class { async initialize() {} async handleRedirectPromise() { return null } getAllAccounts() { return [] } } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m));
    window.__confirmAnswer = true; window.confirm = () => window.__confirmAnswer;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof cloudLoadOne === 'function' && calcResults && calcResults.rows.length > 0);

  // 模擬共用 DB（同 tests/project-load.test.js）＋ SharePoint 檔案上傳／下載
  await page.evaluate(db => {
    window.__db = JSON.parse(JSON.stringify(db)); window.__files = {}; window.__sp = true;
    fbOk = true;
    dbAdapter.isReady = () => true;
    dbAdapter.getDoc = async (c, id) => { const v = (window.__db[c] || {})[id]; return v ? JSON.parse(JSON.stringify(v)) : null; };
    dbAdapter.getCollection = async c => window.__db[c] || {};
    dbAdapter.updateDoc = async (c, id, f) => {
      window.__db[c] = window.__db[c] || {}; const cur = window.__db[c][id];
      const ff = typeof f === 'function' ? f(cur ? JSON.parse(JSON.stringify(cur)) : null) : f;
      window.__db[c][id] = Object.assign({}, cur || {}, JSON.parse(JSON.stringify(ff)));
    };
    dbAdapter.setDoc = async (c, id, d) => { window.__db[c] = window.__db[c] || {}; window.__db[c][id] = JSON.parse(JSON.stringify(d)); };
    dbAdapter.refresh = async () => {};
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, d]) => Object.assign({ id }, d));
    dbAdapter.getAccountInfo = () => ({ name: '測試者', email: 'tester@example.com' });
    dbAdapter.isSharePointMode = () => window.__sp;
    dbAdapter.uploadFile = async (rel, blob) => { const p = '/ToolDatabase/' + rel; window.__files[p] = new Uint8Array(await blob.arrayBuffer()); return p; };
    dbAdapter.downloadFile = async p => { if (!window.__files[p]) throw new Error('404'); return new Blob([window.__files[p]]); };
    _ensureLockBeforeWrite = async () => true;
  }, { projects: { P1: PROJ('定位測試'), P2: PROJ('離線測試'), P3: PROJ('只有螺絲孔') } });

  const K = sel => page.locator('#tab5-kcp').locator(sel);
  const S2 = async (x, y) => { const p = await page.evaluate(([x, y]) => kcpApi.dbg.toS(x, y), [x, y]); const b = await K('#cv').boundingBox(); return [b.x + p[0], b.y + p[1]]; };
  const clickAt = async (x, y) => { const p = await S2(x, y); await page.mouse.move(p[0], p[1]); await page.waitForTimeout(60); await page.mouse.click(p[0], p[1]); await page.waitForTimeout(60); };
  const comp = (cat, cid) => page.evaluate(([cat, cid]) => JSON.parse(JSON.stringify(components[cat].find(c => c._cid === cid))), [cat, cid]);
  const calibrate = async () => {
    await K('[data-step="3"]').click();
    await K('label.opt:has(input[value=hsk])').click();
    await clickAt(100, 260);                    // 左邊板框（缺口以外）
    await clickAt(180, 51);                     // I/O 端那條邊
    return page.evaluate(() => { const c = kcpApi.dbg.S.slots.TOP.cal; return c && { W: c.measured.W, L: c.measured.L }; });
  };
  const placePAs = async () => {
    await K('[data-step="4"]').click();
    await K('.row-h[data-row="c-pa"]').click();
    await clickAt(100 + 34.25 + 6, 50 + 252.1 + 2);
    await page.waitForFunction(() => kcpApi.dbg.S.cand);
    await page.keyboard.press('Enter'); await page.waitForTimeout(80);
  };

  console.log('\n[A] 分頁與模組載入');
  ok('載入專案', await page.evaluate(() => cloudLoadOne('P1', { silent: true })));
  ok('還沒打開分頁 → 模組還沒載入', await page.evaluate(() => !window.KCPmod));
  await page.evaluate(() => switchTab(5));
  await page.waitForFunction(() => window.kcpApi && kcpApi.dbg.S.data, null, { timeout: 15000 });
  const a = await page.evaluate(() => ({ collapsed: document.body.classList.contains('sidebar-collapsed'), shadow: !!document.getElementById('tab5-kcp').shadowRoot,
    rows: kcpApi.dbg.S.rows.map(r => r.name + (r.skip ? '(略過)' : '')), L: kcpApi.dbg.S.data.L, W: kcpApi.dbg.S.data.W }));
  ok('打開分頁 → 自動收合參數控制台、模組在 Shadow DOM', a.collapsed && a.shadow, a);
  ok('元件來自目前專案、腔體濾波器略過、PCB 取參數控制台', a.rows.join(',') === 'Final PA,Driver,Cavity Filter(略過),FPGA' && a.L === 350 && a.W === 250, a);
  await page.waitForFunction(() => document.getElementById('tab5-kcp').shadowRoot.querySelector('.kroot').style.visibility === '');
  ok('樣式表載入後才顯示；按鈕用模組自己的樣式（Shadow DOM，5G RRU 的 .btn 影響不到）', await page.evaluate(() => getComputedStyle(document.getElementById('tab5-kcp').shadowRoot.querySelector('#apply')).borderRadius) === '999px');

  console.log('\n[B] 載入 DXF、點 PCB 外框對位');
  await K('#dxf-file').setInputFiles(FIX);
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.prims);
  ok('新開的圖面交給 5G RRU（存檔時上傳）', await page.evaluate(() => !!(kcpFiles.TOP && kcpFiles.TOP.hash && kcpFiles.TOP.bytes.byteLength > 10000)));
  const cal = await calibrate();
  ok('對位完成 250 × 350', cal && near(cal.W, 250, 0.01) && near(cal.L, 350, 0.01), cal);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-calib.png') });

  console.log('\n[C] 定位、套用');
  await placePAs();
  await K('.row-h[data-row="c-drv"]').click();
  await clickAt(130, 150); await clickAt(230, 250);           // Driver：高度 100、200（兩顆不在同一個高度）
  ok('點了 6 顆', await page.evaluate(() => kcpApi.dbg.S.picks.length) === 6);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-place.png') });
  await K('[data-step="5"]').click();
  await K('#apply').click(); await page.waitForTimeout(100);
  const pa = await comp('rf', 'c-pa'), drv = await comp('rf', 'c-drv'), fp = await comp('digital', 'c-fp');
  const L3 = await page.evaluate(() => JSON.parse(JSON.stringify(layout3d)));
  ok('PA：元件相對高度 252.1、來源標記', pa['Height(mm)'] === 252.1 && pa._hgt_src && pa._hgt_src.v === 252.1 && /notched-board/.test(pa._hgt_src.file), pa);
  ok('PA：4 顆橫向由左到右', L3.posW['c-pa'].length === 4 && [34.25, 94.75, 155.25, 215.75].every((v, i) => near(L3.posW['c-pa'][i], v)), L3.posW['c-pa']);
  ok('PA 同一個高度 → 沒有逐顆位置', !(L3.posL && L3.posL['c-pa']));
  ok('Driver：高度取最高 200、逐顆位置 [100, 200]、橫向 [30, 130]', drv['Height(mm)'] === 200 && L3.posL['c-drv'].join(',') === '100,200' && L3.posW['c-drv'].join(',') === '30,130', { h: drv['Height(mm)'], L3 });
  ok('沒點的元件不動（FPGA 84）', fp['Height(mm)'] === 84 && !fp._hgt_src);
  const tbl = await page.evaluate(() => { renderTab0(); return document.getElementById('subtab0').innerHTML; });
  ok('元件設定：Driver 高度格鎖定＋✂、PA 標 📐 機構圖', /kcp-hlock/.test(tbl) && /kcpClearPosL\('rf',1\)/.test(tbl) && /📐 機構圖/.test(tbl));
  ok('算未存修改', await page.evaluate(() => projectIsDirty()));
  ok('套用後模組拿到新的目前高度', await page.evaluate(() => kcpApi.dbg.S.rows.find(r => r.cid === 'c-pa').curH) === 252.1);

  console.log('\n[M1] ④ 螺絲孔與缺口：自動找、勾選、點圖');
  await K('[data-step="6"]').click(); await page.waitForTimeout(100);
  const mItems = () => page.evaluate(() => { const m = kcpApi.dbg.mechItems(); const r = v => Math.round(v * 100) / 100;
    return { holes: m.holes.map(x => ({ h: r(x.q.h), w: r(x.q.w), d: r(x.d), ring: r(x.ring), on: x.it.on, src: x.it.src })),
      notches: m.notches.map(x => ({ h: r(x.q.h), w: r(x.q.w), r: r(x.r), k: x.k, corner: !!x.corner, on: x.it.on, src: x.it.src })) }; });
  const m1 = await mItems();
  const HOLES = [[8, 240], [64.5, 240], [125, 240], [185.5, 240], [242, 240], [12, 12], [238, 12], [125, 120]];
  const on33 = m1.holes.filter(x => x.on);
  ok('打開 ④ 自動找：10 個孔、8 個 Ø3.3（焊盤 Ø6.5）預設採用、Ø2.0 × 2 不用', m1.holes.length === 10 && on33.length === 8 && on33.every(x => x.d === 3.3 && x.ring === 6.5) &&
    m1.holes.filter(x => !x.on).every(x => x.d === 2), m1.holes);
  ok('孔位＝圖面（高度、橫向）', HOLES.every(([w, h]) => on33.some(x => near(x.h, h, 0.02) && near(x.w, w, 0.02))), on33);
  const nTxt = ns => ns.map(n => n.h + ',' + n.w + ',R' + n.r + ',' + n.k + (n.corner ? 'c' : '')).sort().join(' ');
  ok('6 個板邊缺口：4 角 R8、2 長邊中間 R6，全部採用', nTxt(m1.notches) === '0,0,R8,0c 0,250,R8,3c 175,0,R6,0 175,250,R6,2 350,0,R8,1c 350,250,R8,2c' && m1.notches.every(n => n.on), nTxt(m1.notches));
  const ui1 = await page.evaluate(() => { const r = document.getElementById('tab5-kcp').shadowRoot;
    return { h: r.querySelector('#mh-cnt').textContent, n: r.querySelector('#mn-cnt').textContent, c: r.querySelector('#mech-cnt').textContent,
      g33: r.querySelector('#mh-groups input[data-mg="3.3"]').checked, g20: r.querySelector('#mh-groups input[data-mg="2.0"]').checked,
      groups: r.querySelectorAll('#mh-groups li').length, nli: r.querySelectorAll('#mn-list li').length, st: r.querySelector('#mech-3d').textContent }; });
  ok('清單：孔依孔徑分兩組（Ø3.3 勾、Ø2.0 沒勾）、缺口 6 列、計數', ui1.h === '採用 8／10' && ui1.n === '採用 6／6' && ui1.c === '孔 8 · 缺口 6' && ui1.g33 && !ui1.g20 && ui1.groups === 2 && ui1.nli === 6, ui1);
  ok('3D 目前：自動（還沒套用）', /3D 目前：自動/.test(ui1.st), ui1.st);
  await K('#mh-groups input[data-mg="2.0"]').click();
  const g2 = (await mItems()).holes.filter(x => x.on).length;
  await K('#mh-groups input[data-mg="2.0"]').click();
  ok('勾 Ø2.0 那一組 → 10 個；再取消 → 8 個', g2 === 10 && (await mItems()).holes.filter(x => x.on).length === 8, g2);
  // 標記（使用者選的方案 D）：採用＝橘色實心環、不用＝灰色虛線圈；進 ④ 時圖面淡化（開關預設開）
  const px = (x, y, d = 0) => page.evaluate(([x, y, d]) => {      // 圖面座標 (x, y) 往右 d px 那一點的顏色（畫布像素）
    const cv = kcpApi.dbg.root.querySelector('#cv'), r = cv.width / cv.clientWidth, [X, Y] = kcpApi.dbg.toS(x, y);
    return Array.from(cv.getContext('2d').getImageData(Math.round((X + d) * r), Math.round(Y * r), 1, 1).data.slice(0, 3)); }, [x, y, d]);
  const orange = c => c[0] > 200 && c[1] > 100 && c[1] < 170 && c[2] < 110;
  // 屏蔽罩隔牆那一段（圖面 x 150～180、y 320～380：只有 DXF 的一條直線、沒有任何標記）的線條亮度＝每點比底色亮多少的總和
  const meanLum = () => page.evaluate(() => { const cv = kcpApi.dbg.root.querySelector('#cv'), r = cv.width / cv.clientWidth;
    const a = kcpApi.dbg.toS(150, 380), b = kcpApi.dbg.toS(180, 320), x0 = Math.round(Math.min(a[0], b[0]) * r), y0 = Math.round(Math.min(a[1], b[1]) * r);
    const d = cv.getContext('2d').getImageData(x0, y0, Math.round(Math.abs(b[0] - a[0]) * r), Math.round(Math.abs(b[1] - a[1]) * r)).data;
    let t = 0; for (let i = 0; i < d.length; i += 4) t += Math.max(0, d[i] - 10) + Math.max(0, d[i + 1] - 19) + Math.max(0, d[i + 2] - 32); return t; });
  const frame = () => page.waitForTimeout(120);
  await page.mouse.move(5, 5); await frame();
  const mk = await page.evaluate(() => { const r = document.getElementById('tab5-kcp').shadowRoot;
    return { dim: r.querySelector('#mech-dim').checked, S: kcpApi.dbg.S.mechDim, leg: r.querySelector('.mleg') && r.querySelector('.mleg').textContent }; });
  ok('④：「淡化底圖」預設開、圖例（採用的孔／不用／缺口）', mk.dim && mk.S === true && /採用的孔/.test(mk.leg) && /不用/.test(mk.leg) && /缺口/.test(mk.leg), mk);
  const kPx = await page.evaluate(() => kcpApi.dbg.S.slots.TOP.view.k);
  const ringD = Math.max(6, 3.25 * kPx + 1.5) - 1.5;              // 實心環上的一點（焊盤外徑附近，深色描邊以內）
  const on1 = await px(100 + 8, 50 + 240, ringD), off1 = await px(100 + 60, 50 + 60, Math.max(3, 1 * kPx) + 2);
  ok('採用的孔＝橘色實心環；不用的孔不是橘色', orange(on1) && !orange(off1), { on1, off1, kPx });
  const lumDim = await meanLum();
  await K('#mech-dim').click(); await frame();
  const lumFull = await meanLum(), on2 = await px(100 + 8, 50 + 240, ringD);
  ok('關掉「淡化底圖」→ 圖面變亮（標記照舊）', lumDim > 0 && lumFull > lumDim * 2.5 && orange(on2) && (await page.evaluate(() => kcpApi.dbg.S.mechDim)) === false, { lumDim, lumFull });
  await K('#mech-dim').click(); await frame();
  ok('再打開 → 又淡化', (await meanLum()) === lumDim);
  await K('[data-step="5"]').click(); await frame();
  const lum5 = await meanLum();
  await K('[data-step="6"]').click(); await frame();
  ok('只有 ④ 淡化：到 ⑤ 圖面恢復', lum5 === lumFull, { lum5, lumDim, lumFull });
  await clickAt(100 + 125, 50 + 120);           // 點中間那個孔（橫向 125、高度 120）→ 不用
  const t1 = await mItems();
  await clickAt(100 + 125, 50 + 120);           // 再點 → 採用
  const t2 = await mItems();
  ok('圖上點孔＝不用、再點＝採用', t1.holes.filter(x => x.on).length === 7 && !t1.holes.find(x => x.h === 120 && x.w === 125).on && t2.holes.filter(x => x.on).length === 8);
  await K('#mn-list input').first().click();
  const t3 = await mItems(); await K('#mn-list input').first().click();
  ok('缺口清單的勾＝採用／不用', t3.notches.filter(n => n.on).length === 5 && (await mItems()).notches.every(n => n.on));
  // 點沒抓到的：把左邊中間的缺口拿掉 → 點那段圓弧 → 加回來（手動）
  await page.evaluate(() => { const M = kcpApi.dbg.S.mech; M.notches = M.notches.filter(n => { const q = kcpApi.dbg.mechItems().notches.find(x => x.it === n).q; return !(Math.abs(q.h - 175) < 1 && q.w < 1); }); });
  await clickAt(100 + 6, 50 + 175);
  const t4 = await mItems(), add = t4.notches.find(n => n.src === 'click');
  ok('點板邊的圓弧 → 加一個缺口（R6、左邊）', t4.notches.length === 6 && add && add.r === 6 && add.k === 0 && !add.corner && add.h === 175 && add.w === 0, add);
  ok('提示寫出加了什麼', /加了一個缺口 R6\.0（左邊）/.test(await K('#toast').textContent()), await K('#toast').textContent());
  // 孔：鑽孔圖層預設關著 → 點不到；打開以後點 Ø2.0 那個孔的圓 → 加一個（手動）
  await page.evaluate(() => { const M = kcpApi.dbg.S.mech; M.holes = M.holes.filter(h => { const q = kcpApi.dbg.mechItems().holes.find(x => x.it === h).q; return !(Math.abs(q.h - 60) < 1 && Math.abs(q.w - 60) < 1); }); });
  await clickAt(100 + 61, 50 + 60);
  const t5 = (await mItems()).holes.length;
  await page.evaluate(() => { kcpApi.dbg.S.slots.TOP.vis.DRILL = true; });
  await clickAt(100 + 61, 50 + 60);
  const t6 = await mItems(), addH = t6.holes.find(x => x.src === 'click');
  ok('鑽孔圖層關著點不到；打開後點圓 → 加一個孔 Ø2.0', t5 === 9 && t6.holes.length === 10 && addH && addH.d === 2 && addH.h === 60 && addH.w === 60 && addH.on, { t5, addH });
  await clickAt(100 + 60, 50 + 60);            // 點記號 → 不用（回到 8 個採用）
  await page.evaluate(() => { kcpApi.dbg.S.slots.TOP.vis.DRILL = false; });
  ok('再點一下＝不用', (await mItems()).holes.filter(x => x.on).length === 8);
  const ri = await page.evaluate(() => kcpApi.dbg.resultJson());
  ok('結果的 JSON 有 ④（只有採用的）', ri.mech && ri.mech.holes.length === 8 && ri.mech.notches.length === 6, ri.mech);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-mech.png') });

  console.log('\n[M2] ⑤ 套用：交給 3D');
  await K('[data-step="5"]').click();
  ok('⑤ 寫出 ④ 也會一起交給 3D', /PCB 鎖附孔 8、板邊缺口 6/.test(await K('#apply-mech').textContent()), await K('#apply-mech').textContent());
  await K('#apply').click(); await page.waitForTimeout(100);
  const LM = await page.evaluate(() => JSON.parse(JSON.stringify(layout3d.mech || null)));
  ok('layout3d.mech：8 個孔 [h, w, 3.3, 6.5]、6 個缺口 [h, w, R]、檔名', LM && LM.holes.length === 8 && LM.holes.every(a => a.length === 4 && a[2] === 3.3 && a[3] === 6.5) &&
    HOLES.every(([w, h]) => LM.holes.some(a => near(a[0], h, 0.02) && near(a[1], w, 0.02))) && LM.notches.length === 6 &&
    LM.notches.map(a => a.join(',')).sort().join(' ') === '0,0,8 0,250,8 175,0,6 175,250,6 350,0,8 350,250,8' && LM.file === 'notched-board.dxf' && LM.at, LM);
  ok('套用訊息寫出螺絲孔與缺口', /3D 的螺絲孔與缺口（PCB 鎖附孔 8、板邊缺口 6）/.test(await K('#toast').textContent()), await K('#toast').textContent());
  ok('元件照樣套用（PA 252.1、Driver 逐顆位置）', (await comp('rf', 'c-pa'))['Height(mm)'] === 252.1 && (await page.evaluate(() => layout3d.posL['c-drv'].join(','))) === '100,200');
  await K('[data-step="6"]').click();
  ok('④ 寫出「3D 目前照機構圖」＋清除鈕', /3D 目前：照機構圖（板邊缺口 6、PCB 鎖附孔 8；notched-board\.dxf）/.test(await K('#mech-3d').textContent()) && await K('#mech-clear').count() === 1, await K('#mech-3d').textContent());
  await K('[data-step="5"]').click();

  console.log('\n[D] 存檔：專案＋圖面上傳＋定位紀錄');
  const sv = await page.evaluate(async () => { window.__alerts = []; const r = await cloudSaveProject(); return { r, alerts: window.__alerts.slice() }; });
  ok('存檔成功', sv.r && sv.r.ok, sv);
  const dbp = await page.evaluate(() => window.__db.projects.P1);
  ok('資料庫：PA 高度、Driver 逐顆位置', dbp.rf_data.find(c => c._cid === 'c-pa')['Height(mm)'] === 252.1 && dbp.layout3d.posL['c-drv'].join(',') === '100,200');
  const rec = await page.evaluate(() => window.__db.kcp_layouts && window.__db.kcp_layouts.P1);
  ok('定位紀錄：圖面路徑、對位、6 顆點位、套用紀錄、存檔者', rec && /^\/ToolDatabase\/KCP\/P1\/.+__notched-board\.dxf\.gz$/.test(rec.drawings.TOP.path) && rec.drawings.TOP.side === 'hsk' &&
    rec.drawings.TOP.pts.length === 3 && rec.picks.length === 6 && rec.applied && rec.applied.rows['c-drv'].l.join(',') === '100,200' && rec.by === '測試者', rec);
  const gz = await page.evaluate(p => Array.from(window.__files[p]), rec.drawings.TOP.path);
  const orig = fs.readFileSync(FIX), unz = zlib.gunzipSync(Buffer.from(gz));
  ok('上傳的是 gzip，解壓縮＝原檔（' + orig.length + ' → ' + gz.length + ' bytes）', unz.equals(orig) && gz.length < orig.length / 3);
  ok('存檔訊息寫出圖面上傳', sv.alerts.some(m => /機構圖定位：紀錄已存、圖面上傳 1 張/.test(m)), sv.alerts);
  ok('資料庫：layout3d.mech（8 孔、6 缺口）', dbp.layout3d.mech && dbp.layout3d.mech.holes.length === 8 && dbp.layout3d.mech.notches.length === 6, dbp.layout3d.mech);
  ok('定位紀錄：④ 的找到的與勾選（10 孔 8 採用、6 缺口含手動 1）＋套用紀錄', rec.mech && rec.mech.slot === 'TOP' && rec.mech.holes.length === 10 && rec.mech.holes.filter(h => h.on).length === 8 &&
    rec.mech.notches.length === 6 && rec.mech.notches.filter(n => n.src === 'click').length === 1 && rec.applied.mech && rec.applied.mech.holes === 8 && rec.applied.mech.notches === 6, rec.mech);
  ok('存完沒有未存修改', await page.evaluate(() => !projectIsDirty()));
  const nW = await page.evaluate(() => Object.keys(window.__db.kcp_layouts).length);
  await page.evaluate(async () => { window.__setDocs = 0; const o = dbAdapter.setDoc; dbAdapter.setDoc = async (...a) => { window.__setDocs++; return o(...a); }; await cloudSaveProject(); dbAdapter.setDoc = o; });
  ok('紀錄沒變 → 再存檔不重寫定位紀錄', await page.evaluate(() => window.__setDocs) === 0 && nW === 1);

  console.log('\n[E] 重開專案：自動還原');
  await page.evaluate(() => cloudLoadOne('P1', { silent: true }));
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.cal && kcpApi.dbg.S.picks.length === 6, null, { timeout: 15000 });
  const e = await page.evaluate(() => { const d = kcpApi.dbg; const r = d.resultJson().rows; return { rows: r.map(x => x.name + ':' + x['Height(mm)']), path: d.S.slots.TOP.meta.path, dirty: projectIsDirty() }; });
  ok('圖面自動下載、對位與點位還原（高度一樣）', e.rows.join(',') === 'Final PA:252.1,Driver:200' && /KCP\/P1/.test(e.path), e);
  ok('還原不算未存修改', !e.dirty);
  const em = await page.evaluate(() => { const m = kcpApi.dbg.mechItems(); return { h: m.holes.filter(x => x.it.on).length, hn: m.holes.length, n: m.notches.filter(x => x.it.on).length, mp: kcpApi.dbg.mechPayload(), l3: layout3d.mech }; });
  ok('④ 還原：10 孔（8 採用）、6 缺口，跟 layout3d.mech 一樣', em.h === 8 && em.hn === 10 && em.n === 6 &&
    JSON.stringify(em.mp.holes.slice().sort()) === JSON.stringify(em.l3.holes.slice().sort()) && JSON.stringify(em.mp.notches.slice().sort()) === JSON.stringify(em.l3.notches.slice().sort()), em);
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-restored.png') });

  console.log('\n[F] 3D 的編輯來回保留逐顆位置');
  const f = await page.evaluate(() => { r3dOnEdit(l3dToEdit(layout3d)); return JSON.parse(JSON.stringify(layout3d)); });
  ok('r3dOnEdit(l3dToEdit(layout3d)) 之後 posL 還在', f.posL && f.posL['c-drv'].join(',') === '100,200', f);
  ok('r3dOnEdit(l3dToEdit(layout3d)) 之後 mech 還在', f.mech && f.mech.holes.length === 8 && f.mech.notches.length === 6, f.mech);

  console.log('\n[G] 3D：逐顆位置');
  await page.evaluate(() => switchTab(3));
  const ready = await page.waitForFunction(() => window.RRU3D && RRU3D.dbg.LAY() && RRU3D.dbg.LAY().inst.length > 0, null, { timeout: 60000 }).then(() => true, () => false);
  if (!ready) console.log('  ⚠ 3D 沒有載入（' + (await page.evaluate(() => window.__rru3dFail || document.getElementById('tab3-msg').textContent)) + '）→ 跳過');
  else {
    const g = await page.evaluate(() => { const L = RRU3D.dbg.LAY(), B = RRU3D.dbg.P().g.Btm;
      return L.inst.filter(o => o.row.name === 'Driver' || o.row.name === 'Final PA').map(o => ({ n: o.row.name, i: o.i, h: Math.round((o.x - B) * 10) / 10, dwg: !!o.dwg })); });
    const d = g.filter(o => o.n === 'Driver').sort((a, b) => a.i - b.i), p = g.filter(o => o.n === 'Final PA');
    ok('Driver 兩顆擺在 100、200（機構圖）', d.length === 2 && d[0].h === 100 && d[1].h === 200 && d.every(o => o.dwg), d);
    ok('PA 沒有逐顆位置 → 照整列高度 252.1', p.length === 4 && p.every(o => o.h === 252.1 && !o.dwg), p);
    const lockH = await page.evaluate(() => { const o = RRU3D.dbg.LAY().inst.find(q => q.row.name === 'Driver'); return o && o.dwg; });
    ok('有逐顆位置的只能左右拖（lockH）', lockH);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-3d.png') });

    console.log('\n[M3] 3D：螺絲孔與缺口照機構圖');
    const g3 = await page.evaluate(() => { const L = RRU3D.dbg.LAY(), g = RRU3D.dbg.P().g, r = v => Math.round(v * 100) / 100;
      const near = (P, x, z) => Math.min(...P.map(p => Math.hypot(p[0] - x, p[1] - z)));
      return { mechN: !!L.mechN, mechH: !!L.mechH, Btm: g.Btm, Left: g.Left,
        screws: L.screws.map(e => ({ h: r(e.x - g.Btm), w: r(e.z - g.Left), rN: e.rN, rb: r(e.rb), dwg: !!e.dwg, k: e.k, corner: !!e.corner, far: e.far, out: e.out })),
        holes0: L.holes0.map(a => [r(a[0] - g.Btm), r(a[1] - g.Left), a[2], a[3]]),
        shd: L.shd && L.shd.S.on ? L.shd.screws.map(p => ({ h: r(p.x - g.Btm), w: r(p.z - g.Left), dwg: !!p.dwg, kind: p.kind })) : null,
        // PCB 外形在左邊中間的缺口：最深到 w＝6（圖面 R6）；四角 R8 → 從角往內 8
        pcbL: r(near(L.loops.pcb.pts.map(p => [p[0], p[1]]), g.Btm + 175, g.Left + 6)), pcbC: r(near(L.loops.pcb.pts.map(p => [p[0], p[1]]), g.Btm + 8 * Math.SQRT1_2, g.Left + 8 * Math.SQRT1_2)),
        asm: RRU3D.dbg.LAY() && document.querySelector('#tab3-3d').textContent.includes('螺絲孔與板邊缺口') };
    });
    const sTxt = g3.screws.map(e => e.h + ',' + e.w + ',R' + e.rN + ',' + e.k + (e.corner ? 'c' : '')).sort().join(' ');
    ok('分模面螺絲＝圖面的 6 個缺口（照圖面、不挪）', g3.mechN && sTxt === '0,0,R8,0c 0,250,R8,3c 175,0,R6,0 175,250,R6,2 350,0,R8,1c 350,250,R8,2c' && g3.screws.every(e => e.dwg), sTxt);
    ok('螺絲柱半徑＝缺口 − 0.5（R8 → 7.5、R6 → 5.5）', g3.screws.every(e => e.rb === e.rN - 0.5), g3.screws.map(e => e.rb));
    ok('PCB 外形的缺口照圖面半徑（左邊中間深 6、角 R8）', g3.pcbL < 0.6 && g3.pcbC < 0.6, { pcbL: g3.pcbL, pcbC: g3.pcbC });
    ok('PCB 鎖附孔＝圖面的 8 個孔（Ø3.3、焊盤 Ø6.5）', g3.mechH && g3.holes0.length === 8 && g3.holes0.every(a => a[2] === 3.3 && a[3] === 6.5) &&
      HOLES.every(([w, h]) => g3.holes0.some(a => near(a[0], h, 0.02) && near(a[1], w, 0.02))), g3.holes0);
    ok('屏蔽罩螺絲＝那 8 個孔（照圖面）', !g3.shd || (g3.shd.length === 8 && g3.shd.every(p => p.dwg) && HOLES.every(([w, h]) => g3.shd.some(p => near(p.h, h, 0.02) && near(p.w, w, 0.02)))), g3.shd);
    ok('防水邊距跟圖面對得上 → 沒有「螺絲柱離牆」「圓心在殼外」提醒', g3.screws.every(e => !e.far && !e.out), g3.screws);
    ok('3D 側欄有「螺絲孔與板邊缺口」說明', g3.asm);
    if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-3d-mech.png') });
  }
  // ④ 的「清除（3D 回到自動）」
  await page.evaluate(() => switchTab(5));
  await K('[data-step="6"]').click();
  await K('#mech-clear').click(); await page.waitForTimeout(100);
  const clr = await page.evaluate(() => ({ mech: layout3d && layout3d.mech, posL: layout3d && layout3d.posL && layout3d.posL['c-drv'], dirty: projectIsDirty() }));
  ok('清除 → layout3d.mech 拿掉（posL 不動）、算未存修改、④ 顯示「自動」', !clr.mech && clr.posL && clr.dirty && /3D 目前：自動/.test(await K('#mech-3d').textContent()), clr);
  if (ready) {
    await page.evaluate(() => switchTab(3));
    await page.waitForFunction(() => !RRU3D.dbg.LAY().mechN, null, { timeout: 30000 }).catch(() => {});
    const au = await page.evaluate(() => { const L = RRU3D.dbg.LAY(); return { mechN: !!L.mechN, mechH: !!L.mechH, dwg: L.screws.some(e => e.dwg), n: L.screws.length, holes0: L.holes0.length, shdDwg: !!(L.shd && L.shd.screws.some(p => p.dwg)) }; });
    ok('3D 回到自動：分模面螺絲、PCB 鎖附孔照 3D 自己的規則', !au.mechN && !au.mechH && !au.dwg && au.n > 0 && au.holes0 === 6 && !au.shdDwg, au);
  }
  await page.evaluate(() => switchTab(0));
  ok('離開大畫面分頁 → 參數控制台展開回來', await page.evaluate(() => !document.body.classList.contains('sidebar-collapsed')));

  console.log('\n[H] ✂ 清除逐顆位置');
  await page.evaluate(() => kcpClearPosL('rf', 1));
  const h = await page.evaluate(() => ({ posL: layout3d && layout3d.posL, tbl: document.getElementById('subtab0').innerHTML }));
  ok('posL 拿掉、高度格恢復可以輸入', !h.posL && !/kcp-hlock/.test(h.tbl) && /📐 機構圖/.test(h.tbl), h.posL);

  console.log('\n[I] 離線／本機模式');
  await page.evaluate(() => { window.__sp = false; switchTab(5); });
  await page.evaluate(() => cloudLoadOne('P2', { silent: true }));
  await page.waitForFunction(() => kcpApi.dbg.S.data && kcpApi.dbg.S.data.projectId === 'P2');
  await K('[data-step="2"]').click();
  await K('#dxf-file').setInputFiles(FIX);
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.prims);
  await calibrate(); await placePAs();
  await K('[data-step="5"]').click(); await K('#apply').click();
  const sv2 = await page.evaluate(async () => { window.__alerts = []; const r = await cloudSaveProject(); return { r, alerts: window.__alerts.slice(), rec: window.__db.kcp_layouts.P2 }; });
  ok('離線：存檔成功、圖面沒上傳、紀錄沒有路徑但有檔名與雜湊', sv2.r.ok && sv2.rec.drawings.TOP.path === null && sv2.rec.drawings.TOP.hash && sv2.alerts.some(m => /沒有上傳/.test(m)), sv2);
  await page.evaluate(() => cloudLoadOne('P2', { silent: true }));
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.pending);
  const pend = await K('#pending').textContent();
  ok('重開 → 提醒開同一個檔', /notched-board\.dxf/.test(pend) && /同一個檔/.test(pend), pend);
  await K('#dxf-file').setInputFiles(FIX);
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.cal);
  ok('開同一個檔 → 對位與 4 顆點位還原', await page.evaluate(() => kcpApi.dbg.S.picks.length) === 4);
  const other = path.join(require('os').tmpdir(), 'kcp-other.dxf');
  fs.writeFileSync(other, fs.readFileSync(FIX, 'utf8').replace('0\nEOF', '0\nPOINT\n8\nDefpoints\n10\n1\n20\n1\n0\nENDSEC\n0\nEOF').replace('0\nENDSEC\n0\nPOINT', '0\nPOINT'));
  await K('#dxf-file').setInputFiles(other);
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.meta && kcpApi.dbg.S.slots.TOP.meta.name === 'kcp-other.dxf');
  ok('換成別的檔 → 那張圖的點位清掉、要重新對位', await page.evaluate(() => kcpApi.dbg.S.picks.length === 0 && !kcpApi.dbg.S.slots.TOP.cal));

  console.log('\n[J] 只做 ④（沒點元件）也能套用；全部不用 → 3D 回到自動');
  await page.evaluate(() => { window.__sp = true; });
  await page.evaluate(() => cloudLoadOne('P3', { silent: true }));
  await page.waitForFunction(() => kcpApi.dbg.S.data && kcpApi.dbg.S.data.projectId === 'P3');
  ok('換專案 → ④ 清空', await page.evaluate(() => !kcpApi.dbg.S.mech && !kcpApi.dbg.mechPayload()));
  await K('[data-step="2"]').click();
  await K('#dxf-file').setInputFiles(FIX);
  await page.waitForFunction(() => kcpApi.dbg.S.slots.TOP.prims);
  await calibrate();
  await K('[data-step="6"]').click(); await page.waitForTimeout(80);
  await K('[data-step="5"]').click(); await K('#apply').click(); await page.waitForTimeout(80);
  const j = await page.evaluate(() => ({ mech: layout3d && layout3d.mech, posW: layout3d && layout3d.posW, pa: components.rf.find(c => c._cid === 'c-pa') }));
  ok('沒點元件 → 只交 ④：layout3d.mech 有、元件高度不動、沒有 posW', j.mech && j.mech.holes.length === 8 && j.mech.notches.length === 6 && !j.posW && j.pa['Height(mm)'] === 244 && !j.pa._hgt_src, j);
  ok('訊息：元件位置沒有變', /元件位置沒有變、3D 的螺絲孔與缺口/.test(await K('#toast').textContent()), await K('#toast').textContent());
  await K('[data-step="6"]').click(); await K('#mech-none').click();
  await K('[data-step="5"]').click();
  ok('全部不用 → ⑤ 寫「都不用＝3D 回到自動」', /都不用＝3D 回到自動/.test(await K('#apply-mech').textContent()));
  await K('#apply').click(); await page.waitForTimeout(80);
  ok('套用 → layout3d.mech 拿掉、3D 回到自動', await page.evaluate(() => !layout3d || !layout3d.mech) && /回到自動/.test(await K('#toast').textContent()), await K('#toast').textContent());
  await page.evaluate(() => { kcpApi.dbg.S.picks.length = 0; kcpApi.dbg.S.mech = null; });
  await K('#apply').click(); await page.waitForTimeout(80);
  ok('什麼都沒做 → 「還沒點任何元件」', /還沒點任何元件/.test(await K('#toast').textContent()));

  ok('沒有頁面錯誤', errors.length === 0, errors);
  await browser.close(); server.close();
  console.log(`\nkcp: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(1); });
