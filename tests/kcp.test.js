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
const PROJ = name => ({ project_name: name, global_params: { L_pcb: 350, W_pcb: 250 },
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
  }, { projects: { P1: PROJ('定位測試'), P2: PROJ('離線測試') } });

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
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, 'kcp-restored.png') });

  console.log('\n[F] 3D 的編輯來回保留逐顆位置');
  const f = await page.evaluate(() => { r3dOnEdit(l3dToEdit(layout3d)); return JSON.parse(JSON.stringify(layout3d)); });
  ok('r3dOnEdit(l3dToEdit(layout3d)) 之後 posL 還在', f.posL && f.posL['c-drv'].join(',') === '100,200', f);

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

  ok('沒有頁面錯誤', errors.length === 0, errors);
  await browser.close(); server.close();
  console.log(`\nkcp: ${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); server.close(); process.exit(1); });
