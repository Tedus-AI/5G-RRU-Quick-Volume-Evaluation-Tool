/*
 * 畫面精簡與小修正 —— headless 驗證
 * ---------------------------------------------------------------------------
 *   [A] 載入、儲存成功而且沒有別的要讀 → 下方提示，不跳對話框；缺必填 → 照樣跳對話框。
 *   [B] 匯出 Excel 兩顆：此分類（跟著目前的分類頁籤）、全部。
 *   [C] 詳細分析「顯示欄位」收成一行，勾選後維持展開、欄位數跟著變。
 *   [D] 結果卡：主數字那一格跟旁邊的標題對齊（class 名稱 .main 曾跟版面撞在一起）。
 *   [E] 不同分類有同名元件 → 瓶頸裕度用瓶頸那一顆自己的。
 *
 * 執行：
 *   npx http-server . -p 8123 -c-1 &      # 於 repo 根目錄
 *   node tests/ui-tidy.test.js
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

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage();
  await page.setViewportSize({ width: 1536, height: 760 });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.__sheets = null;
    window.XLSX = { utils:{ book_new:()=>({ n: [] }), aoa_to_sheet:()=>({}), book_append_sheet(wb, ws, n){ wb.n.push(n); } }, writeFile(wb){ window.__sheets = wb.n; } };
    window.msal = { PublicClientApplication: class {
      async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); window.confirm = () => true;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof cloudLoadOne === 'function' && calcResults && calcResults.rows.length > 0);

  console.log('\n[A] 載入、儲存的提示');
  const a = await page.evaluate(async () => {
    const cp = v => JSON.parse(JSON.stringify(v));
    const full = { project_name: '完整案', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: cp(G), rf_data: cp(components.rf), digital_data: cp(components.digital), pwr_data: cp(components.pwr) };
    const miss = cp(full); miss.project_name = '缺值案'; delete miss.rf_data[0]['Height(mm)'];
    window.__db = { projects: { A: full, B: miss } };
    fbOk = true; cloudLocked = false;
    dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {};
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? cp(d) : null; };
    dbAdapter.getCollection = async (c) => cp(window.__db[c] || {});
    dbAdapter.updateDoc = async (c, id, f) => { const cur = window.__db[c][id]; window.__db[c][id] = Object.assign({}, cur, cp(typeof f === 'function' ? f(cp(cur)) : f)); };
    _ensureLockBeforeWrite = async () => true;
    const toast = () => { const t = document.getElementById('cm-toast'); return t && t.classList.contains('show') ? t.textContent : ''; };
    const o = {};
    await cloudLoadOne('A'); o.load = [window.__alerts.length, toast()];
    await cloudSaveProject(); o.save = [window.__alerts.length, toast()];
    await cloudLoadOne('B'); o.miss = window.__alerts.slice();
    await cloudLoadOne('A'); window.__alerts = [];
    return o;
  });
  ok('載入成功 → 下方提示、不跳對話框', a.load[0] === 0 && /「完整案」已載入/.test(a.load[1]), a.load);
  ok('儲存成功 → 下方提示、不跳對話框', a.save[0] === 0 && /「完整案」已儲存/.test(a.save[1]), a.save);
  ok('有缺必填欄位 → 照樣跳對話框寫出來', a.miss.length === 1 && /缺值案/.test(a.miss[0]), a.miss);

  console.log('\n[B] 匯出 Excel');
  const b = await page.evaluate(() => {
    const btns = [...document.querySelectorAll('.sub-tabs .btn')], o = { t: btns.map(x => x.textContent.trim()) };
    btns[0].click(); o.rf = window.__sheets; document.querySelectorAll('.sub-tab-btn')[2].click(); btns[0].click(); o.pwr = window.__sheets; btns[1].click(); o.all = window.__sheets;
    document.querySelectorAll('.sub-tab-btn')[0].click(); return o;
  });
  ok('只有兩顆；「此分類」跟著目前的分類、「全部」三張工作表', b.t.length === 2 && b.rf.join() === 'RF Component' && b.pwr.join() === 'PWR Component' && b.all.length === 3, b);

  console.log('\n[C] 詳細分析的顯示欄位');
  const c = await page.evaluate(async () => {
    switchTab(1); const d = () => document.querySelector('#tab1-col-toggle details'), th = () => document.querySelectorAll('#tab1-table thead th').length;
    const o = { open0: d().open, sum0: d().querySelector('summary').textContent, th0: th(), h: d().getBoundingClientRect().height };
    d().open = true; await new Promise(r => setTimeout(r, 50));
    const cb = d().querySelectorAll('input')[2]; cb.click(); await new Promise(r => setTimeout(r, 50));
    o.open1 = d().open; o.sum1 = d().querySelector('summary').textContent; o.th1 = th(); return o;
  });
  ok('預設收成一行', !c.open0 && c.h < 40 && /11／11/.test(c.sum0), c);
  ok('取消一欄 → 表格少一欄、維持展開、寫 10／11', c.open1 && c.th1 === c.th0 - 1 && /10／11/.test(c.sum1), c);

  console.log('\n[D] 結果卡對齊');
  const d = await page.evaluate(() => { switchTab(2); return [...document.querySelectorAll('#tab2-result .vr-cell .vr-lbl')].map(e => Math.round(e.getBoundingClientRect().top)); });
  ok('三格的標題在同一條線上', d.length === 3 && new Set(d).size === 1, d);

  console.log('\n[E] 同名元件');
  const e = await page.evaluate(() => {
    const g = Object.assign({}, G, { Margin: 1.2 }), cs = JSON.parse(JSON.stringify(components));
    const bn = computeAll(g, cs).Bottleneck_Name, other = cs.rf.find(x => x['Power(W)'] > 0 && x.Component !== bn); other.Component = bn;
    const R = computeAll(g, cs), rows = R.rows.filter(r => r.Component === bn && r.Total_W > 0);
    const min = rows.reduce((p, r) => r.Allowed_dT < p.Allowed_dT ? r : p);
    return { n: rows.length, bn: R.Bottleneck_Name === bn, got: R.Bottleneck_Tj_Margin, want: Math.round(min.Tj_Margin * 10) / 10, first: Math.round(rows[0].Tj_Margin * 10) / 10 };
  });
  ok('RF 有一顆跟瓶頸（Digital）同名 → 瓶頸裕度仍是瓶頸那一顆的', e.n === 2 && e.bn && e.got === e.want && e.first !== e.want, e);

  ok('全程沒有未捕捉的例外', errors.length === 0, errors);
  await browser.close();
  console.log('\n通過 ' + pass + ' 項，失敗 ' + fail + ' 項');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(2); });
