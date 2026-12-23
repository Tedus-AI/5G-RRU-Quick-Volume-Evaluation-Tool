/*
 * 存檔：參數控制台／3D 調整的三方比對、設計結果補寫、未存提醒、環溫提醒 —— headless 驗證
 * ---------------------------------------------------------------------------
 * 元件清單本來就會三方合併（merge-save.test.js），但參數控制台（global_params）與 3D 調整（layout3d）
 * 原本整包用畫面上的值寫回 → 別人剛改的環溫、屏蔽罩高度、3D 位置被默默蓋掉。
 *   [A] 對方改了參數、我沒動那一格 → 用資料庫的，畫面也換過來；我改的那一格照寫。
 *   [B] 同一格兩邊都改 → 衝突視窗（寫得出參數名稱與兩邊的值），照選擇寫入。
 *   [C] 載入後什麼都沒改就存 → 出廠預設補上去的值不算「我改的」，不會蓋掉對方剛存的值。
 *   [D] layout3d：對方改、我沒動 → 用資料庫的；兩邊都改 → 問；對方沒改 → 用我的。
 *   [E] rru_result 與「合併後」寫進去的元件對得起來（AI-Thermal 剛改過功耗）。
 *   [F] 換專案／匯入前，有未存修改 → 先問；按取消就留在原專案。
 *   [G] AI-Thermal 的高溫條件環溫跟這裡不同 → 提醒＋套用；一樣或沒有這個 key → 不出現。
 *
 * 執行：
 *   npx http-server . -p 8123 -c-1 &      # 於 repo 根目錄
 *   node tests/save-params-merge.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }

const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium-1194/chrome-linux/chrome';
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const FULL = (name, extra) => Object.assign({ Component: name, Qty: 1, 'Power(W)': 10, 'Height(mm)': 300, Pad_L: 8, Pad_W: 8,
  Board_Type: 'None', 'Limit(C)': 125, R_jc: 0.5, TIM_Type: 'Grease' }, extra || {});
const PROJ = (extra) => Object.assign({
  project_name: 'X 案', global_params: { T_amb: 45, H_shield: 20, Gap: 11 }, pcb_thickness: { RF: 2, Digital: 2, PWR: 2 },
  rf_data: [FULL('PA', { 'Power(W)': 30, R_jc: 0.4, _cid: 'c1' })], digital_data: [FULL('FPGA', { 'Power(W)': 20, _cid: 'c2' })], pwr_data: [],
}, extra || {});

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1500, height: 950 });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.XLSX = { utils:{book_new:()=>({}),aoa_to_sheet:()=>({}),book_append_sheet(){}}, writeFile(){} };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m));
    window.__confirms = []; window.__confirmRet = true; window.confirm = m => { window.__confirms.push(String(m)); return window.__confirmRet; };
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof cloudLoadOne === 'function' && calcResults && calcResults.rows.length > 0);

  const open = async (proj) => {
    await page.evaluate(async (proj) => {
      const cp = v => JSON.parse(JSON.stringify(v));
      window.__db = { projects: { X: cp(proj), Y: Object.assign(cp(proj), { project_name: 'Y 案' }) } }; window.__writes = [];
      fbOk = true; cloudLocked = false;
      dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {};
      dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? cp(d) : null; };
      dbAdapter.getCollection = async (c) => cp(window.__db[c] || {});
      dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, d]) => Object.assign({ id }, d));
      dbAdapter.updateDoc = async (c, id, f) => {
        const cur = window.__db[c][id], ff = typeof f === 'function' ? f(cur ? cp(cur) : null) : f;
        window.__writes.push(cp(ff)); window.__db[c][id] = Object.assign({}, cur || {}, cp(ff));
      };
      _ensureLockBeforeWrite = async () => true;
      projClean = projScreenDigest();   // 上一段留下的畫面不算未存修改
      await cloudLoadOne('X'); window.__alerts = []; window.__confirms = []; window.__confirmRet = true;
    }, proj);
  };
  const setG = (id, v) => page.evaluate(([id, v]) => { const el = document.getElementById(id); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [id, v]);
  const save = () => page.evaluate(async () => { await cloudSaveProject(); return { mask: !!document.querySelector('.cm-mask'), alerts: window.__alerts.slice() }; });
  const dbx = () => page.evaluate(() => JSON.parse(JSON.stringify(window.__db.projects.X)));

  console.log('\n[A] 對方改了參數、我沒動那一格');
  await open(PROJ());
  await page.evaluate(() => { window.__db.projects.X.global_params.T_amb = 60; window.__db.projects.X.global_params.H_shield = 25; });
  await setG('Gap', 9);
  const a = await save(), adb = await dbx();
  ok('環溫、屏蔽罩高度用資料庫最新的（原本被蓋回 45／20）', adb.global_params.T_amb === 60 && adb.global_params.H_shield === 25, adb.global_params);
  ok('我改的 Air Gap 照寫', adb.global_params.Gap === 9);
  ok('沒有衝突 → 不跳視窗；提示寫出併入 2 項', !a.mask && /併入資料庫最新的 2 項修改/.test(a.alerts.join('')), a.alerts);
  const as = await page.evaluate(() => ({ g: G.T_amb, el: document.getElementById('T_amb').value, sh: document.getElementById('H_shield').value, dirty: projectIsDirty(), t: calcResults.rows.length }));
  ok('畫面的輸入框與計算也換成寫進去的那一份、不算未存修改', as.g === 60 && as.el === '60' && as.sh === '25' && !as.dirty && as.t > 0, as);

  console.log('\n[B] 同一格兩邊都改 → 讓使用者選');
  for (const side of ['theirs', 'mine']) {
    await open(PROJ());
    await page.evaluate(() => { window.__db.projects.X.global_params.T_amb = 60; });
    await setG('T_amb', 50);
    await page.evaluate(() => { window.__p = cloudSaveProject(); });
    await page.waitForSelector('.cm-mask', { timeout: 5000 });
    if (side === 'theirs') {
      const t = await page.evaluate(() => ({ n: document.querySelectorAll('.cm-mask tbody tr').length, t: document.querySelector('.cm-mask tbody tr').textContent.replace(/\s+/g, ' '), w: window.__writes.length }));
      ok('列出一列：參數名稱、我的 50、資料庫的 60、載入時 45；還沒寫入', t.n === 1 && /環境溫度/.test(t.t) && /50/.test(t.t) && /60/.test(t.t) && /載入時：45/.test(t.t) && t.w === 0, t);
    }
    await page.click('.cm-opt[data-side="' + side + '"]'); await page.click('[data-act="ok"]');
    await page.evaluate(() => window.__p);
    const v = (await dbx()).global_params.T_amb, g = await page.evaluate(() => G.T_amb), want = side === 'theirs' ? 60 : 50;
    ok('選「' + (side === 'theirs' ? '用資料庫的' : '用我的') + '」→ 寫入 ' + want + '、畫面一致', v === want && g === want, { v, g });
  }

  console.log('\n[C] 載入時補上的出廠預設不算「我改的」');
  await open(PROJ({ global_params: { T_amb: 45 } }));
  await page.evaluate(() => { window.__db.projects.X.global_params.H_shield = 33; components.rf[0]['Height(mm)'] = 280; });
  const c = await save(), cdb = await dbx();
  ok('專案原本沒存過的參數，對方剛存了 33 → 保留 33（不被出廠預設蓋掉）', !c.mask && cdb.global_params.H_shield === 33 && cdb.rf_data[0]['Height(mm)'] === 280, cdb.global_params.H_shield);

  console.log('\n[D] 3D 頁的調整（layout3d）');
  await open(PROJ({ layout3d: { posW: { c1: [100] } } }));
  await page.evaluate(() => { window.__db.projects.X.layout3d = { posW: { c1: [150] } }; });
  const d1 = await save(); let ddb = await dbx();
  ok('對方改了、我沒動 → 用資料庫的，畫面也換', !d1.mask && ddb.layout3d.posW.c1[0] === 150 && await page.evaluate(() => layout3d.posW.c1[0]) === 150, ddb.layout3d);
  await open(PROJ({ layout3d: { posW: { c1: [100] } } }));
  await page.evaluate(() => { layout3d = { posW: { c1: [120] } }; });
  const d2 = await save(); ddb = await dbx();
  ok('資料庫沒變、我改了 → 用我的', !d2.mask && ddb.layout3d.posW.c1[0] === 120, ddb.layout3d);
  await open(PROJ({ layout3d: { posW: { c1: [100] } } }));
  await page.evaluate(() => { window.__db.projects.X.layout3d = { posW: { c1: [150] } }; layout3d = { posW: { c1: [120] } }; window.__p = cloudSaveProject(); });
  await page.waitForSelector('.cm-mask', { timeout: 5000 });
  const d3 = await page.evaluate(() => document.querySelector('.cm-mask tbody tr').textContent.replace(/\s+/g, ' '));
  ok('兩邊都改 → 問；兩個選項寫得出是誰的 3D 調整', /你在 3D 頁的調整/.test(d3) && /對方剛存的 3D 調整/.test(d3), d3);
  await page.click('.cm-opt[data-side="theirs"]'); await page.click('[data-act="ok"]'); await page.evaluate(() => window.__p);
  ok('選資料庫的 → 寫入 150', (await dbx()).layout3d.posW.c1[0] === 150);

  console.log('\n[E] 設計結果（rru_result）對得上合併後的元件');
  await open(PROJ());
  await page.evaluate(() => { window.__db.projects.X.rf_data[0]['Power(W)'] = 60; components.digital[0]['Height(mm)'] = 250; });
  await save();
  const e = await page.evaluate(() => { const x = window.__db.projects.X, r = rruDesignResult(G, components);
    return { p: x.rf_data[0]['Power(W)'], heat: x.rru_result.heat_W, want: r.heat_W, fh: x.rru_result.fin_height, wantFh: r.fin_height }; });
  ok('AI-Thermal 剛把 PA 改成 60 W → rru_result 的熱負載＝80 W（原本寫的是合併前的 50 W）', e.p === 60 && e.heat === 80 && e.heat === e.want && e.fh === e.wantFh, e);

  console.log('\n[F] 換專案／匯入前的未存提醒');
  await open(PROJ());
  const clickY = async () => { await page.evaluate(async () => { await cloudLoadProject(); }); await page.evaluate(() => { const it = [...document.querySelectorAll('#cloudModal .cloud-item')].find(x => /Y 案/.test(x.textContent)); it.click(); }); await page.waitForTimeout(400); };
  await clickY();
  let f = await page.evaluate(() => ({ n: window.__confirms.length, name: projectNameGet() }));
  ok('沒有未存修改 → 不問、直接換', f.n === 0 && f.name === 'Y 案', f);
  await open(PROJ()); await setG('Gap', 8);
  await page.evaluate(() => { window.__confirmRet = false; });
  await clickY();
  f = await page.evaluate(() => ({ c: window.__confirms, name: projectNameGet(), gap: G.Gap }));
  ok('有未存修改 → 先問（寫出專案名稱）；按取消 → 留在原專案、修改還在', f.c.length === 1 && /X 案/.test(f.c[0]) && /還沒儲存/.test(f.c[0]) && f.name === 'X 案' && f.gap === 8, f);
  await page.evaluate(() => { window.__confirms = []; window.__clicked = 0; const i = document.getElementById('fileInput'); i.click = () => { window.__clicked++; }; loadProject(); });
  f = await page.evaluate(() => ({ c: window.__confirms.length, k: window.__clicked }));
  ok('匯入也一樣：按取消 → 不開檔案選擇', f.c === 1 && f.k === 0, f);
  await page.evaluate(() => { window.__confirmRet = true; });
  await clickY();
  ok('按確定 → 換過去', await page.evaluate(() => projectNameGet()) === 'Y 案');

  console.log('\n[G] AI-Thermal 高溫條件的環溫');
  const note = () => page.evaluate(() => { const el = document.getElementById('tamb-ait'); return { hidden: el.hidden, t: el.textContent, g: G.T_amb }; });
  await open(PROJ({ param_temp: '55' }));
  let g = await note();
  ok('這裡 45、AI-Thermal 的 Pd 是 55 °C 的值 → 提醒（不擋計算、不自動改）', !g.hidden && /55/.test(g.t) && g.g === 45, g);
  await page.click('#tamb-ait button');
  g = await note();
  ok('按「套用」→ 環境溫度變 55、提醒消失', g.hidden && g.g === 55, g);
  await open(PROJ({ param_temp: 'custom', param_temp_custom: 50 }));
  g = await note(); ok('AI-Thermal 選「自訂」→ 取自訂的溫度', !g.hidden && /50/.test(g.t), g);
  await open(PROJ({ param_temp: '45' })); g = await note(); ok('一樣 → 不出現', g.hidden, g);
  await open(PROJ()); g = await note(); ok('專案沒有這個 key → 不出現', g.hidden, g);
  ok('存檔不寫 param_temp（本工具唯讀）', await page.evaluate(async () => { window.__writes = []; await cloudSaveProject(); return window.__writes.every(w => !('param_temp' in w)); }));

  ok('全程沒有未捕捉的例外', errors.length === 0, errors);
  await browser.close();
  console.log('\n通過 ' + pass + ' 項，失敗 ' + fail + ' 項');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
