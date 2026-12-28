/*
 * h 公式只有經驗式（平行板選項已拿掉）—— headless 驗證
 * ---------------------------------------------------------------------------
 * 使用者決定（2026-12）：平行板 h 公式（看鰭片長度與溫升，PR #161）拿掉，鰭片太長時會從中間截斷，拿整條長度去降 h 不合用。
 *   [A] 畫面沒有這個選項、沒有並排的對照表；結果跟原本選「經驗式」時一樣（BASELINE_URL＝拿掉之前的版本 → 逐位元比對）
 *   [B] 存過平行板的專案：改用經驗式、提醒結果會變、不算未存修改；存檔後 key 清掉、不再提醒；存過經驗式的不提醒
 *   [C] 視覺化報告、敏感度分析、PDF 都沒有平行板
 *
 *   python3 -m http.server 8123 &  ；  node tests/h-model.test.js      （BASELINE_URL 選用）
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', OLD = process.env.BASELINE_URL || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 900) : '')); } };

async function open(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1536, height: 900 } }), root = url.replace(/index\.html$/, '');
  await page.route('**', r => r.request().url().startsWith(root) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0);
  await page.evaluate(() => { window.setV = (id, v) => { const e = document.getElementById(id); e.value = v; e.dispatchEvent(new Event('change', { bubbles: true })); }; });
  return { page, errors };
}
/* 300 組隨機參數（FR1／FR2 各半，含基座擴散）的 computeAll，排除隨機的 _cid 與拿掉的 h_ctx */
const SWEEP = () => {
  const res = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647, SP = ['off', 'off', 'dc', 'al', 'hp'];
  const G0 = JSON.parse(JSON.stringify(G)), strip = R => JSON.stringify(R, (k, v) => ['_cid', 'h_ctx'].includes(k) ? undefined : v);
  for (const band of [undefined, 'FR2']) {
    setProjBand(band); setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 });
    for (let i = 0; i < 150; i++) {
      const g = JSON.parse(JSON.stringify(G0)); g.T_amb = 25 + rnd() * 35; g.Margin = 1 + rnd() * .4; g.Gap = 5 + rnd() * 13; g.L_pcb = 250 + rnd() * 300; g.W_pcb = 200 + rnd() * 250;
      g.fin_tech_selector_v2 = rnd() < .5 ? 'Embedded Fin (0.95)' : 'Die-casting Fin (0.90)'; g.fr2_rear_gap = 5 + rnd() * 13; g.fr2_front_gap = 5 + rnd() * 13; g.fr2_rear_margin = 1 + rnd() * .4;
      g.base_spread = SP[Math.floor(rnd() * 5)]; g.fr2_rear_spread = SP[Math.floor(rnd() * 5)];
      const c = JSON.parse(JSON.stringify(components)); for (const k in c) c[k].forEach(x => { x['Power(W)'] = (x['Power(W)'] || 0) * (.5 + rnd()); });
      res.push(strip(computeAll(g, c)));
    }
  }
  const sa = JSON.stringify((() => { setProjBand(undefined); recalc(); const D = saData(calcResults, G, components); return [D.gap, D.hr.dT, D.hr.Pmax, D.pw, D.amb]; })(), (k, v) => k === '_cid' ? undefined : v);
  return { res, sa };
};

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const { page, errors } = await open(browser, BASE);

  console.log('\n[A] 只有經驗式');
  const a = await page.evaluate(() => { const R = calcResults, h = 6.4 * Math.tanh(G.Gap / 7) * Math.pow(70 / R.Fin_Height, 0.2);
    return { sel: !!document.getElementById('h_model'), cmp: !!document.getElementById('h-cmp'), side: document.querySelector('.sidebar').textContent, d: Math.abs(R.h_conv - h), card: document.getElementById('h-val').textContent, hv: R.h_value, key: 'h_model' in G }; });
  ok('側欄沒有「h 公式」選單與對照表', !a.sel && !a.cmp && !/h 公式|平行板/.test(a.side), [a.sel, a.cmp]);
  ok('h_conv ＝ 6.4 × tanh(Gap ÷ 7) × (70 ÷ 鰭片高)^0.2；h 卡片照寫', a.d < 0.01 && Math.abs(+a.card - a.hv) < 0.02 && !a.key, a);
  if (OLD) {
    const B = await open(browser, OLD), x = await page.evaluate(SWEEP), y = await B.page.evaluate(SWEEP), bad = x.res.findIndex((v, i) => v !== y.res[i]);
    ok('300 組隨機參數（FR1＋FR2，含基座擴散）跟拿掉之前選經驗式時逐位元相同', x.res.length === 300 && new Set(x.res).size > 290 && bad < 0, bad >= 0 && [bad, x.res[bad].slice(0, 300), y.res[bad].slice(0, 300)]);
    ok('敏感度分析的數字也相同', x.sa === y.sa); await B.page.close();
  } else console.log('  （沒給 BASELINE_URL → 跳過跟舊版的比對）');

  console.log('\n[B] 存過平行板的專案');
  const FULL = (n, x) => Object.assign({ Component: n, Qty: 1, 'Power(W)': 60, 'Height(mm)': 150, Pad_L: 20, Pad_W: 20, Board_Type: 'None', 'Limit(C)': 110, R_jc: 0.3, TIM_Type: 'Grease' }, x || {});
  const load = hm => page.evaluate(async ([P, hm]) => {
    const cp = v => JSON.parse(JSON.stringify(v)), gp = Object.assign({}, DEFAULT_CONFIG.global_params, { Gap: 8 }, hm ? { h_model: hm } : {}); FR2_GLOBAL_KEYS.forEach(k => delete gp[k]);
    window.__db = { projects: { X: Object.assign(cp(P), { global_params: cp(gp) }) } }; fbOk = true; cloudLocked = false;
    dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {}; dbAdapter.getCollection = async c => cp(window.__db[c] || {});
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? cp(d) : null; };
    dbAdapter.updateDoc = async (c, id, f) => { const cur = window.__db[c][id], ff = typeof f === 'function' ? f(cur ? cp(cur) : null) : f; window.__db[c][id] = Object.assign({}, cur || {}, cp(ff)); };
    _ensureLockBeforeWrite = async () => true; projClean = projScreenDigest(); await cloudLoadOne('X'); window.__alerts = [];
    return { banner: document.getElementById('globals-default-banner').textContent, dirty: projectIsDirty(), FH: calcResults.Fin_Height, key: 'h_model' in G };
  }, [{ project_name: 'X 案', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, rf_data: [FULL('PA', { _cid: 'c1' })], digital_data: [FULL('FPGA', { _cid: 'c2' })], pwr_data: [] }, hm]);
  const p = await load('plate'), e = await load('emp'), n = await load(null);
  ok('改用經驗式：結果跟沒存過這個 key 的專案一樣，不算未存修改', p.FH > 0 && p.FH === n.FH && p.FH === e.FH && !p.dirty && !p.key, [p, e, n]);
  ok('存過平行板 → 提醒結果會跟存檔時不同；存過經驗式、沒存過 → 不提醒', /平行板公式.*改用經驗式.*不同/.test(p.banner) && !/平行板/.test(e.banner + n.banner), [p.banner, e.banner, n.banner]);
  await load('plate');
  const s = await page.evaluate(async () => { await cloudSaveProject(); const d = window.__db.projects.X, r = { gp: 'h_model' in d.global_params, rr: 'h_model' in d.rru_result, gap: d.global_params.Gap, ok: d.rru_result.ok }; await cloudLoadOne('X'); r.banner = document.getElementById('globals-default-banner').textContent; return r; });
  ok('存檔後資料庫不留 h_model，其他參數照舊；再打開不再提醒', !s.gp && !s.rr && s.gap === 8 && s.ok && !/平行板/.test(s.banner), s);

  console.log('\n[C] 其他頁面與 PDF');
  const c = await page.evaluate(async () => {
    switchTab(2); const vr = document.getElementById('tab2').textContent; switchTab(4); renderTab4(true); const sa = document.getElementById('sa-body').textContent;
    ensurePdfmake = async () => {}; loadCJKFont = async () => true; window.pdfMake = { createPdf: dd => ({ download() { window.__dd = dd; } }) }; await generatePDFReport();
    return { vr, sa, pdf: window.__dd ? JSON.stringify(window.__dd.content, (k, v) => k === 'image' ? undefined : v) : '', al: window.__alerts, help: document.getElementById('help-modal').textContent };
  });
  ok('視覺化報告、敏感度分析、PDF、工具說明都沒有平行板', c.vr.length > 200 && c.sa.length > 200 && c.pdf.length > 1000 && ![c.vr, c.sa, c.pdf, c.help].some(t => /平行板|兩個 h 公式|\{h[GLT]\}/.test(t)), [c.vr.length, c.sa.length, c.pdf.length, c.al]);

  ok('沒有 JS 錯誤', !errors.length, errors);
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); await browser.close(); process.exit(fail ? 1 : 0);
})();
