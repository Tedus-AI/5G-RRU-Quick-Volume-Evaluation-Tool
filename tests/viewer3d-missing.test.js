/**
 * 3D 檢視器：缺高度／尺寸的 0 W 元件不可以弄壞整個 3D —— headless 驗證（需要 WebGL＋three.js，同 viewer3d.test.js）
 *
 * 使用者回報（2026-12）：某個專案的 3D 整片空白、沒有任何訊息，其他專案正常。原因是一顆 0 W 的電感沒填元件相對高度與 E-Pad、
 * 也沒按 👁 排除：0 W 免填 → 計算照算，走到 3D 位置算成 NaN，連外框與鏡頭都壞掉。
 * 現在：這種元件不送進 3D、在 3D 上面列出來（缺哪一格、點了跳過去），其他照畫；計算不變。FR1、FR2 共用。
 *
 * 執行：CHROMIUM_PATH=... THREE_DIR=<three@0.170.0> TEST_URL=http://127.0.0.1:8123/index.html node tests/viewer3d-missing.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const fs = require('fs'), path = require('path');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '', THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } };

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await (await browser.newContext({ viewport: { width: 1400, height: 900 } })).newPage();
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
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0);
  await page.waitForFunction(() => !!window.RRU3D, null, { timeout: 90000 });

  const V = fr2 => fr2 ? 'RRU3DFR2' : 'RRU3D';
  const ready = async fr2 => {
    await page.waitForFunction(v => window[v] && window[v].dbg.P() && window[v].dbg.LAY() && !window[v].dbg.busy(), V(fr2), { timeout: 60000 });
    const f0 = await page.evaluate(v => window[v].dbg.frames(), V(fr2));
    await page.waitForFunction(([v, f]) => window[v].dbg.frames() >= f + 2, [V(fr2), f0], { timeout: 60000 });
  };
  // 畫面上看得到機器：3D 畫布中央（不含工具列）明暗差很大；空白時只有背景漸層
  const span = async fr2 => {
    const b = await page.evaluate(id => { const c = [...document.querySelectorAll('#' + id + ' canvas')].sort((a, b) => b.clientWidth * b.clientHeight - a.clientWidth * a.clientHeight)[0].getBoundingClientRect(); return { x: c.x, y: c.y, w: c.width, h: c.height }; }, fr2 ? 'tab3-fr2' : 'tab3-3d');
    const buf = await page.screenshot({ clip: { x: b.x + b.w * 0.25, y: b.y + b.h * 0.3, width: b.w * 0.45, height: b.h * 0.45 } });
    return page.evaluate(async s => { const im = new Image(); im.src = 'data:image/png;base64,' + s; await im.decode(); const c = document.createElement('canvas'); c.width = im.width; c.height = im.height; const x = c.getContext('2d'); x.drawImage(im, 0, 0);
      const d = x.getImageData(0, 0, c.width, c.height).data; let lo = 255, hi = 0; for (let i = 0; i < d.length; i += 4) { lo = Math.min(lo, d[i]); hi = Math.max(hi, d[i]); } return hi - lo; }, buf.toString('base64'));
  };
  const look = fr2 => page.evaluate(([v, fr2]) => {
    const L = window[v].dbg.LAY(), t = document.getElementById('tab3-skip');
    return { names: [...new Set(L.inst.map(o => o.row.name))], bad: L.inst.filter(o => ![o.x, o.z, o.bL, o.bW].every(Number.isFinite)).map(o => o.row.name),
             note: t ? t.innerText : null, links: t ? [...t.querySelectorAll('a')].map(a => a.textContent) : [], shown: !document.getElementById(fr2 ? 'tab3-fr2' : 'tab3-3d').hidden, V: calcResults.Volume_L };
  }, [V(fr2), fr2]);
  // 加一顆 0 W 電感（只給 patch 裡的欄位）。每次換一個專案 id＝當成新開的專案：3D 重新對焦（同一個專案重算會沿用原本的視角，看不出鏡頭壞掉）
  const add = patch => page.evaluate(p => { currentProjectId = 't' + Math.random(); components.digital = components.digital.filter(c => c.Component !== 'L-TEST'); if (p) components.digital.push(Object.assign({ Component: 'L-TEST', Type: 'Inductor', Qty: 1, 'Power(W)': 0, 'Limit(C)': 150 }, p)); recalc(); }, patch);

  console.log('\n[A] FR1：對照（內建範例）');
  await page.evaluate(() => switchTab(3)); await ready();
  const A = await look(), sA = await span();
  ok('範例畫得出來、沒有提醒', sA > 60 && A.note === '', { sA, note: A.note });

  for (const [t, patch, miss] of [['高度與 E-Pad 都沒填', {}, 3], ['只有高度', { 'Height(mm)': 50 }, 2], ['只有 E-Pad', { Pad_L: 13.5, Pad_W: 7.4 }, 1]]) {
    console.log('\n[B] FR1：0 W 元件' + t);
    await add(patch); await ready();
    const r = await look(), s = await span();
    ok('3D 照樣畫得出來（不是空白）', r.shown && s > 60, s);
    ok('沒有 NaN 的元件；這一顆不在 3D 裡、其他都在', r.bad.length === 0 && !r.names.includes('L-TEST') && r.names.length === A.names.length, r);
    ok('提醒寫出名稱與缺的 ' + miss + ' 格', /1 顆元件沒有畫進 3D/.test(r.note) && /L-TEST/.test(r.note) && r.links.length === miss, r.links);
    ok('體積不變', Math.abs(r.V - A.V) < 1e-9, [r.V, A.V]);
  }

  console.log('\n[C] 點欄位跳到元件設定；在 3D 調別的元件不丟這一顆的位置；填好、排除、擋計算');
  await page.evaluate(() => { const a = document.querySelector('#tab3-skip a'); if (a) a.click(); }); await page.waitForTimeout(200);
  ok('點「元件相對高度」→ 元件設定那一格', await page.evaluate(() => { const a = document.activeElement; return !!a && a.closest('td') && a.closest('td').dataset.col === 'Height(mm)' && /L-TEST/.test(a.closest('tr').textContent); }));
  ok('在 3D 調整存檔時，沒畫出來的元件原本的橫向位置留著', await page.evaluate(() => {
    CompMerge.ensureCids(components.digital); const id = components.digital.find(c => c.Component === 'L-TEST')._cid, keep = layout3d;
    layout3d = { posW: { [id]: [77] } }; r3dOnEdit(l3dToEdit(layout3d)); const k = layout3d && layout3d.posW && layout3d.posW[id]; layout3d = keep; return !!k && k[0] === 77; }));
  await add({ 'Height(mm)': 50, Pad_L: 13.5, Pad_W: 7.4 }); await page.evaluate(() => switchTab(3)); await ready();
  let r = await look();
  ok('填好 → 出現在 3D、提醒消失', r.names.includes('L-TEST') && r.note === '' && r.bad.length === 0, r);
  await add({ _excluded: true }); await ready(); r = await look();
  ok('按 👁 排除 → 不提醒', r.note === '' && !r.names.includes('L-TEST'), r);
  await add({ 'Power(W)': 5 }); await page.waitForTimeout(200);
  r = await page.evaluate(() => ({ note: document.getElementById('tab3-skip').innerText, msg: document.getElementById('tab3-msg').innerText }));
  ok('會發熱又沒填 → 照舊擋計算（只顯示那一份說明）', r.note === '' && /無法計算體積/.test(r.msg), r);
  await add(null);

  console.log('\n[D] FR2：同一套規則');
  await page.evaluate(() => { switchTab(0); setProjBand('FR2'); G.fr2_ant_manual = true; setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 }, {}); recalc(); switchTab(3); });
  await ready(true);
  const D = await look(true);
  await add({}); await ready(true); r = await look(true);
  const s2 = await span(true);
  ok('FR2 3D 照樣畫得出來', r.shown && s2 > 60, s2);
  ok('這一顆不畫、沒有 NaN、其他都在', r.bad.length === 0 && !r.names.includes('L-TEST') && r.names.length === D.names.length, r);
  ok('FR2 也列出來', /L-TEST/.test(r.note || '') && r.links.length === 3, r.note);

  ok('沒有 JS 錯誤', errors.length === 0, errors);
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
