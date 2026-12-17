/*
 * 鰭片禁長區域（使用者定義 2026-12）—— headless 驗證
 * ---------------------------------------------------------------------------
 * 使用者實測：工具的熱計算是準的，但實機散熱器的鰭片長不滿整個 L × W —— I/O 處、上方手把、對鎖／掛耳結構會吃掉一段鰭片
 * （實機下蓋鰭片 90 mm、工具算 34 mm，面積卻差不多）。參數控制台每一面可以列「禁長區域」＋「其他損失 %」，
 * 計算照「有效鰭片總長」反推鰭片高；3D 的鰭片照著挖掉。
 *
 *   [A] FR1：沒有區域＝原本的結果；參數控制台有「鰭片禁長區域」卡片（長滿 100%、俯視小圖）
 *   [B] FR1：新增區域（底部 I/O）→ 每片少那一段、鰭片變高、面積公式對得上（底面＋2 × 有效鰭片總長 × 鰭片高）、重量用有效長度
 *   [C] 編輯：改數字（不重畫清單）、不合理放回原值、空白＝整個寬度、換位置、刪除；其他損失 %；超出 0～90 擋計算
 *   [D] 視覺化報告的第 ④ 步寫出有效鰭片長；rru_result 的 fin_cover
 *   [E] 存檔寫進 global_params、重新載入還原、不是未存修改；換專案不沿用
 *   [F] FR2：後殼、前蓋各自一組；後殼的區域讓後殼變高、前蓋不動；前蓋的區域逐點跳過；單面散熱時前蓋那一組藏起來
 *   [G] 3D（需要 WebGL＋THREE_DIR）：FR1、FR2 後殼／前蓋的鰭片照區域挖掉
 *   [H] 面積拆解（使用者要求）：禁長區域吃掉的鰭片面積（主要，在沒有禁區的鰭片高度下）vs 鰭片變高 h、η 下降多要的面積（次要）；
 *       視覺化報告、參數控制台卡片、PDF、FR2 兩面（[F] 裡）
 *   [I] 區域清單整排收合：每塊一行摘要、點一行展開到那一塊、新增時自動展開、資料不變、狀態記在瀏覽器
 *
 * 執行：
 *   npx http-server . -p 8123 -c-1 &      # 於 repo 根目錄
 *   THREE_DIR=<three@0.170.0 的本機副本> node tests/fin-keepout.test.js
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
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-6) * Math.max(1, Math.abs(b));

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, {
    args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
  const root = BASE.replace(/index\.html$/, '');
  await page.route('**', r => {
    const u = r.request().url(), m = u.match(/cdn\.jsdelivr\.net\/npm\/three@0\.170\.0\/(build|examples\/jsm)\/(.+)$/);
    if (m && THREE_DIR) return r.fulfill({ status: 200, contentType: 'application/javascript', body: fs.readFileSync(path.join(THREE_DIR, m[1] === 'build' ? 'build' : 'jsm', m[2])) });
    if (m || u.startsWith(root)) return r.continue();
    return r.abort();
  });
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, react(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.__alerts = []; window.alert = m => window.__alerts.push(String(m)); window.confirm = () => true;
  });
  const errors = [];
  page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0 && window.Fr2Calc);

  // 假資料庫（同 tests/fr2.test.js）
  await page.evaluate(() => {
    const comps = JSON.parse(JSON.stringify({ rf: components.rf, digital: components.digital, pwr: components.pwr }));
    const gp = {}; PROJECT_GLOBAL_KEYS.forEach(k => gp[k] = G[k]); gp.fin_tech_selector_v2 = G.fin_tech_selector_v2;
    window.__db = { projects: {
      F1: { project_name: 'Sub-6 案', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: JSON.parse(JSON.stringify(gp)), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
      F1b: { project_name: '另一案', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: JSON.parse(JSON.stringify(gp)), rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr },
      F2: { project_name: '毫米波案', band: 'FR2', global_params: JSON.parse(JSON.stringify(gp)), pcb_thickness: { RF: 2.4, Digital: 1.6, PWR: 1.6 },
            rf_data: comps.rf, digital_data: comps.digital, pwr_data: comps.pwr, thermal_specs: {} },
    }, kcp_layouts: {} };
    window.__writes = []; fbOk = true;
    dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {};
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? JSON.parse(JSON.stringify(d)) : null; };
    dbAdapter.getCollection = async (c) => JSON.parse(JSON.stringify(window.__db[c] || {}));
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, d]) => Object.assign({ id }, d));
    dbAdapter.updateDoc = async (c, id, f) => {
      window.__db[c] = window.__db[c] || {};
      const cur = window.__db[c][id], ff = typeof f === 'function' ? f(cur ? JSON.parse(JSON.stringify(cur)) : null) : f;
      window.__writes.push({ c, id, f: JSON.parse(JSON.stringify(ff)) });
      window.__db[c][id] = Object.assign({}, cur || {}, JSON.parse(JSON.stringify(ff)));
    };
    dbAdapter.setDoc = async (c, id, d) => { window.__db[c] = window.__db[c] || {}; window.__db[c][id] = JSON.parse(JSON.stringify(d)); };
    _ensureLockBeforeWrite = async () => true;
  });
  const setVal = (sel, v) => page.evaluate(([s, v]) => { const el = document.querySelector(s); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, v]);
  const R1 = () => page.evaluate(() => { const R = calcResults; return { FH: R.Fin_Height, A: R.Area_req, L: R.L_hsk, W: R.W_hsk, n: R.Fin_Count, kg: R.hs_weight_kg, ko: R.fin_ko && { sum: R.fin_ko.sum, full: R.fin_ko.full, cover: R.fin_ko.cover, pct: R.fin_ko.pct, zones: R.fin_ko.zones },
    V: R.Volume_L, drc: R.drc_msg, blocked: !!R.blocked, g: JSON.stringify(G.fin_ko), pctG: G.fin_ko_pct }; });

  console.log('\n[A] FR1：沒有區域＝原本的結果；參數控制台的卡片');
  await page.evaluate(async () => { await cloudLoadOne('F1'); });
  const A0 = await R1();
  const A = await page.evaluate(() => { const b = document.getElementById('ko-fin'); return { vis: !!b && getComputedStyle(b).display !== 'none', sum: document.getElementById('ko-fin-sum').textContent,
    svg: !!b.querySelector('svg.ko-map'), lines: b.querySelectorAll('svg.ko-map line').length, add: !!b.querySelector('.ko-add'), rearVis: getComputedStyle(document.getElementById('ko-rear')).display,
    pct: document.getElementById('fin_ko_pct').value, dirty: projectIsDirty() }; });
  ok('沒有區域：有效鰭片總長＝片數 × L、涵蓋率 1；面積＝底面＋2 × 片數 × L × 鰭片高（原本的算式）', A0.ko.sum === A0.n * A0.L && A0.ko.cover === 1 &&
     near(A0.A * 1e6, A0.L * A0.W + 2 * A0.n * A0.L * A0.FH, 1e-6), A0);
  ok('參數控制台（FR1）有「鰭片禁長區域」卡片：長滿 100%、俯視小圖每片一條線、新增鈕；FR2 的兩張藏起來；其他損失空白；不是未存修改',
     A.vis && A.sum === '長滿 100%' && A.svg && A.lines === A0.n && A.add && A.rearVis === 'none' && A.pct === '0' && !A.dirty, A);

  console.log('\n[B] FR1：新增底部（I/O）區域');
  await page.evaluate(() => document.querySelector('#ko-fin .ko-add').click()); await page.waitForTimeout(200);
  const B = await R1();
  const Bu = await page.evaluate(() => { const b = document.getElementById('ko-fin'); return { items: b.querySelectorAll('.ko-item').length, at: b.querySelector('.ko-item select').value,
    d: b.querySelector('.ko-item input[data-f="d"]').value, sum: document.getElementById('ko-fin-sum').textContent, focus: document.activeElement && document.activeElement.dataset.f, dirty: projectIsDirty(),
    lines: b.querySelectorAll('svg.ko-map line').length, zr: b.querySelectorAll('svg.ko-map rect').length }; });
  ok('按「＋ 新增禁長區域」→ 底部（I/O 端）深 40 mm、游標放在第一格；存進 G.fin_ko；算未存修改', Bu.items === 1 && Bu.at === 'bottom' && Bu.d === '40' && Bu.focus === 'd' &&
     B.g === '[{"at":"bottom","d":40}]' && Bu.dirty, { Bu, g: B.g });
  ok('每片少 40 mm：有效鰭片總長＝片數 × (L − 40)、涵蓋率＝(L − 40) ÷ L、摘要寫出來', near(B.ko.sum, B.n * (B.L - 40)) && near(B.ko.cover, (B.L - 40) / B.L) &&
     Bu.sum === '鰭片長 ' + ((B.L - 40) / B.L * 100).toFixed(0) + '%', { ko: B.ko, sum: Bu.sum });
  ok('鰭片變高；面積＝底面＋2 × 有效鰭片總長 × 鰭片高', B.FH > A0.FH && near(B.A * 1e6, B.L * B.W + 2 * B.ko.sum * B.FH, 1e-6), { FH0: A0.FH, FH: B.FH });
  ok('小圖：外框＋區域一塊、每片鰭片一段（從 40 mm 以上）', Bu.zr === 2 && Bu.lines === B.n);
  const Bw = await page.evaluate(() => { const R = calcResults, g = G, avg = g.Fin_t; return { kg: R.hs_weight_kg, exp: (R.L_hsk * R.W_hsk * g.t_base / 1000 + avg * R.Fin_Height * R.fin_ko.sum / 1000) * g.al_density / 1000 }; });
  ok('重量：鰭片體積＝厚度 × 高 × 有效鰭片總長', near(Bw.kg, Bw.exp, 1e-9), Bw);

  console.log('\n[C] 編輯');
  await setVal('#ko-fin .ko-item input[data-f="d"]', '60'); await page.waitForTimeout(150);
  const C1 = await R1();
  ok('深改成 60 → 存進 G、每片少 60', C1.g === '[{"at":"bottom","d":60}]' && near(C1.ko.sum, C1.n * (C1.L - 60)), C1.g);
  await setVal('#ko-fin .ko-item input[data-f="d"]', '-5'); await page.waitForTimeout(150);
  const C2 = await page.evaluate(() => ({ g: JSON.stringify(G.fin_ko), v: document.querySelector('#ko-fin .ko-item input[data-f="d"]').value }));
  ok('深填負的 → 放回原值、不寫入', C2.g === '[{"at":"bottom","d":60}]' && C2.v === '60', C2);
  await setVal('#ko-fin .ko-item input[data-f="s"]', '100'); await page.waitForTimeout(150);
  const C3 = await R1();
  const C3n = await page.evaluate(() => { const zs = Fr2Calc.finCenters(calcResults.W_hsk, calcResults.Fin_Count, G.Fin_t, G.Gap), W = calcResults.W_hsk; return zs.filter(z => z >= W / 2 - 50 && z <= W / 2 + 50).length; });
  ok('寬 100（置中）→ 只有中間那幾片少 60', C3.g === '[{"at":"bottom","d":60,"s":100}]' && near(C3.ko.sum, C3.n * C3.L - C3n * 60), { g: C3.g, C3n });
  await setVal('#ko-fin .ko-item input[data-f="s"]', ''); await page.waitForTimeout(150);
  ok('寬清空＝整個寬度（拿掉 s）', (await R1()).g === '[{"at":"bottom","d":60}]');
  await setVal('#ko-fin .ko-item select', 'corners'); await page.waitForTimeout(150);
  const C4 = await page.evaluate(() => ({ g: JSON.stringify(G.fin_ko), f: [...document.querySelectorAll('#ko-fin .ko-item input')].map(x => x.dataset.f + '=' + x.value).join(',') }));
  ok('換成四角 → 欄位換成長、寬（長留著 60、寬用預設 30）', C4.g === '[{"at":"corners","d":60,"s":30}]' && C4.f === 'd=60,s=30', C4);
  await page.evaluate(() => document.querySelector('#ko-fin .ko-add').click()); await page.waitForTimeout(150);
  await page.evaluate(() => document.querySelector('#ko-fin .ko-add').click()); await page.waitForTimeout(150);
  const C5 = await page.evaluate(() => JSON.stringify(G.fin_ko));
  ok('再新增兩塊 → 依序補上還沒有的位置（底部、頂部手把）', C5 === '[{"at":"corners","d":60,"s":30},{"at":"bottom","d":40},{"at":"top","d":30,"s":120}]', C5);
  await page.evaluate(() => document.querySelectorAll('#ko-fin .ko-del')[0].click()); await page.waitForTimeout(150);
  const C6 = await R1();
  ok('✕ 刪掉第一塊', C6.g === '[{"at":"bottom","d":40},{"at":"top","d":30,"s":120}]', C6.g);
  await setVal('#fin_ko_pct', '20'); await page.waitForTimeout(150);
  const C7 = await R1();
  ok('其他損失 20% → 有效鰭片總長再打 8 折', C7.pctG === 20 && C7.ko.pct === 20 && near(C7.ko.sum, C6.ko.sum * 0.8), { a: C6.ko.sum, b: C7.ko.sum });
  await setVal('#fin_ko_pct', '95'); await page.waitForTimeout(150);
  const C8 = await page.evaluate(() => ({ blocked: !!calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key + ':' + b.why).join('|'), red: document.getElementById('fin_ko_pct').classList.contains('sb-bad') }));
  ok('其他損失 95% → 擋計算（須在 0～90 %）、那一格紅框', C8.blocked && /fin_ko_pct:須在 0～90 %/.test(C8.bad) && C8.red, C8);
  await setVal('#fin_ko_pct', '10'); await page.waitForTimeout(150);

  console.log('\n[D] 視覺化報告、rru_result');
  const D = await page.evaluate(() => { const st = vrSteps(calcResults, G)[3]; return { note: st.note, f: st.f, tip: st.tip, rr: rruDesignResult(G, components).fin_cover, cover: calcResults.fin_ko.cover }; });
  ok('第 ④ 步：備註寫出有效鰭片長（禁長區域 2 處、其他損失 10%）、算式換成有效鰭片總長', /有效鰭片長 \d+%（禁長區域 2 處、其他損失 10%）/.test(D.note) && D.f === '面積 ＝ 底面 L×W ＋ 2 × 有效鰭片總長 × 鰭片高' && /有效鰭片總長＝/.test(D.tip), D);
  ok('rru_result.fin_cover＝涵蓋率（熱網路工具知道鰭片長不滿）', near(D.rr, Math.round(D.cover * 1000) / 1000, 1e-9), D);

  console.log('\n[H] 面積拆解：禁長區域吃掉的鰭片面積（主要）vs 鰭片變高 h、η 下降多要的面積（次要）');
  const H1 = await page.evaluate(() => {
    const R = calcResults, ks = koSplit(R, G, components), R0 = computeAll(Object.assign({}, G, { fin_ko: [], fin_ko_pct: 0 }), components);
    const L = R0.L_hsk, W = R0.W_hsk, n = R0.Fin_Count, zs = Fr2Calc.finCenters(W, n, G.Fin_t, G.Gap), s1 = Fr2Calc.koFinLen(G.fin_ko, L, W, zs, G.fin_ko_pct).sum;
    const html = vrResultHtml(R, G), tb = (html.match(/<table class="vr-ko-tb">[\s\S]*?<\/table>/) || [''])[0];
    const sp = document.getElementById('ko-fin-split');
    return { ks, A0: R0.Area_req, FH0: R0.Fin_Height, A2: R.Area_req, FH2: R.Fin_Height, L, W, n, s1,
      expLost: 2 * (n * L - s1) * R0.Fin_Height / 1e6, expFH1: R0.Fin_Height * n * L / s1, rows: (tb.match(/<tr class="ko-/g) || []).length,
      hasT: /禁長區域的面積拆解/.test(html), lostTxt: tb.includes(ks.lost.toFixed(3) + ' m²'), secTxt: tb.includes('+' + ks.sec.toFixed(3) + ' m²'),
      sp: { hidden: sp.hidden, txt: sp.textContent, title: sp.title }, again: koSplit(R, G, components) === ks };
  });
  const k1 = H1.ks;
  ok('參考設計＝拿掉禁長區域與其他損失再算一次：A0、FH0 對得上', k1 && near(k1.A0, H1.A0, 1e-12) && near(k1.FH0, H1.FH0, 1e-12), { k1, A0: H1.A0, FH0: H1.FH0 });
  ok('① 吃掉的鰭片面積＝2 ×（片數 × L − 有效鰭片總長）× FH0；佔沒有禁區時鰭片面積的比例', near(k1.lost, H1.expLost, 1e-9) && near(k1.lostPct, (H1.n * H1.L - H1.s1) / (H1.n * H1.L) * 100, 1e-9), { lost: k1.lost, exp: H1.expLost });
  ok('只補回吃掉的面積：鰭片 FH1＝FH0 × 片數 × L ÷ 有效鰭片總長（所需面積不變）', near(k1.FH1, H1.expFH1, 1e-3), { FH1: k1.FH1, exp: H1.expFH1 });
  ok('② 次要＝實際所需面積 − 沒有禁區的所需面積（> 0：鰭片變高 h、η 下降）；實際鰭片 FH2 > FH1 > FH0', near(k1.sec, H1.A2 - H1.A0, 1e-12) && k1.sec > 0 && k1.FH2 === H1.FH2 && H1.FH2 > k1.FH1 && k1.FH1 > k1.FH0, k1);
  ok('視覺化報告：「禁長區域的面積拆解」四列（沒有禁區／① 吃掉／② h、η／實際），數字跟計算同一份；同一次重算只算一次', H1.hasT && H1.rows === 4 && H1.lostTxt && H1.secTxt && H1.again, H1);
  ok('參數控制台卡片：吃掉 x m²（鰭片面積 y%）＋鰭片 FH0 → FH1（補回）→ FH2', !H1.sp.hidden && H1.sp.txt.includes('吃掉 ' + k1.lost.toFixed(3) + ' m²') &&
     H1.sp.txt.includes(k1.FH0.toFixed(1) + ' → ' + k1.FH1.toFixed(1) + '（補回）→ ' + k1.FH2.toFixed(1) + ' mm') && /① 禁長區域吃掉/.test(H1.sp.title) && /② 鰭片變高/.test(H1.sp.title), H1.sp);
  const H2 = await page.evaluate(async () => {
    window.__dd = null; ensurePdfmake = async () => {}; loadCJKFont = async () => true;
    window.pdfMake = { createPdf: dd => ({ download() { window.__dd = dd; } }) };
    await generatePDFReport();
    const flat = n => typeof n === 'string' ? n : Array.isArray(n) ? n.map(flat).join('') : (n && typeof n === 'object') ? (flat(n.text || '') + flat(n.stack || '') + flat(n.columns || '') + (n.table ? flat(n.table.body) : '')) : '';
    const all = window.__dd ? flat(window.__dd.content) : '';
    return { has: /禁長區域的面積拆解/.test(all), lost: all.includes(koSplit(calcResults, G, components).lost.toFixed(3) + ' m'), p1: /\(1\) 禁長區域吃掉的鰭片面積/.test(all),
      bad: (JSON.stringify(window.__dd && window.__dd.content, (k, v) => k === 'image' ? undefined : v).match(/[！-～←-⇿≤≥■-➿Ͱ-Ͽ∝]/g) || []).slice(0, 10) };
  });
  ok('PDF：設計結果後面有同一張面積拆解（圈數字換成 (1)、沒有字型缺字）', H2.has && H2.lost && H2.p1 && !H2.bad.length, H2);
  const H3 = await page.evaluate(() => { const g = Object.assign({}, G, { fin_ko: [], fin_ko_pct: 0 }), R = computeAll(g, components); return { ks: koSplit(R, g, components), html: /禁長區域的面積拆解/.test(vrResultHtml(R, g)) }; });
  ok('沒有禁長區域 → 不拆解、不顯示', H3.ks === null && !H3.html, H3);

  console.log('\n[I] 區域清單整排收合（區域一多卡片太長）');
  const I0 = await page.evaluate(() => { const g0 = JSON.stringify(G.fin_ko);
    document.querySelector('#ko-fin .ko-add').click(); document.querySelector('#ko-fin .ko-add').click();   // 2 → 4 塊
    const b = document.getElementById('ko-fin'), fb = b.querySelector('.ko-fold');
    return { g0, n: koZones('fin').length, fold: !!fb, txt: fb && fb.textContent, exp: fb && fb.getAttribute('aria-expanded'), listVis: !b.querySelector('.ko-list').hidden, items: b.querySelectorAll('.ko-item').length }; });
  ok('有區域時卡片多一顆「▾ 收合清單 · N 個區域」、預設展開', I0.n === 4 && I0.fold && /收合清單/.test(I0.txt) && /4 個區域/.test(I0.txt) && I0.exp === 'true' && I0.listVis && I0.items === 4, I0);
  const I1 = await page.evaluate(() => { const before = JSON.stringify(G.fin_ko), A = calcResults.Area_req, d = projectIsDirty();
    document.querySelector('#ko-fin .ko-fold').click();
    const b = document.getElementById('ko-fin'), fb = b.querySelector('.ko-fold'), rows = [...b.querySelectorAll('.ko-fsum button')].map(x => x.textContent);
    const h = b.getBoundingClientRect().height;
    return { before, after: JSON.stringify(G.fin_ko), sameA: calcResults.Area_req === A, dirtySame: projectIsDirty() === d, exp: fb.getAttribute('aria-expanded'), txt: fb.textContent,
      listHidden: b.querySelector('.ko-list').hidden, rows, map: !!b.querySelector('svg.ko-map'), sum: document.getElementById('ko-fin-sum').textContent, split: !document.getElementById('ko-fin-split').hidden,
      focus: document.activeElement === fb, ls: localStorage.getItem('rru.koFold.v1'), h }; });
  ok('按收合 → 清單收起來、每塊一行摘要（位置＋尺寸）；小圖、摘要、面積拆解照留；資料與計算不變', I1.exp === 'false' && /展開編輯/.test(I1.txt) && I1.listHidden && I1.rows.length === 4 &&
     /^1\. .+：/.test(I1.rows[0]) && I1.rows.some(r => /四角（對鎖）：每角 30 × 30/.test(r)) && I1.rows.some(r => /頂部（手把）：深 30 · 寬 120/.test(r)) &&
     I1.map && /鰭片長/.test(I1.sum) && I1.split && I1.before === I1.after && I1.sameA && I1.dirtySame && I1.focus, I1);
  ok('收合狀態記在瀏覽器（每一面各自）', /"fin":true/.test(I1.ls || ''), I1.ls);
  await page.evaluate(() => recalc());
  const I2 = await page.evaluate(() => ({ hidden: document.querySelector('#ko-fin .ko-list').hidden, rows: document.querySelectorAll('#ko-fin .ko-fsum button').length }));
  ok('重算後照樣收著', I2.hidden && I2.rows === 4, I2);
  const I3 = await page.evaluate(() => { document.querySelectorAll('#ko-fin .ko-fsum button')[2].click();
    const b = document.getElementById('ko-fin'), it = document.activeElement && document.activeElement.closest('.ko-item');
    return { hidden: b.querySelector('.ko-list').hidden, exp: b.querySelector('.ko-fold').getAttribute('aria-expanded'), i: it && it.dataset.i }; });
  ok('點摘要的第 3 行 → 展開、游標跳到第 3 塊', !I3.hidden && I3.exp === 'true' && I3.i === '2', I3);
  const I4 = await page.evaluate(() => { document.querySelector('#ko-fin .ko-fold').click(); document.querySelector('#ko-fin .ko-add').click();
    const b = document.getElementById('ko-fin'); return { hidden: b.querySelector('.ko-list').hidden, n: koZones('fin').length, focus: document.activeElement && document.activeElement.closest('.ko-item') && document.activeElement.closest('.ko-item').dataset.i }; });
  ok('收著時按「＋ 新增禁長區域」→ 自動展開、游標在新的那一塊', !I4.hidden && I4.n === 5 && I4.focus === '4', I4);
  await page.evaluate(() => { const list = koZones('fin').slice(0, 2); koSet('fin', list); koRender('fin'); recalc(); });
  ok('回到 2 塊（後面的測試用）', await page.evaluate(() => koZones('fin').length === 2 && JSON.stringify(G.fin_ko) === '[{"at":"bottom","d":40},{"at":"top","d":30,"s":120}]'));

  console.log('\n[E] 存檔、重新載入、換專案');
  const E = await page.evaluate(async () => {
    window.__writes = []; await cloudSaveProject();
    const w = window.__writes.find(x => x.c === 'projects' && x.id === 'F1');
    const saved = { ko: JSON.stringify(w.f.global_params.fin_ko), pct: w.f.global_params.fin_ko_pct, cover: w.f.rru_result.fin_cover };
    await cloudLoadOne('F1b'); const other = { ko: JSON.stringify(G.fin_ko), pct: G.fin_ko_pct, items: document.querySelectorAll('#ko-fin .ko-item').length };
    await cloudLoadOne('F1');
    return { saved, other, back: JSON.stringify(G.fin_ko), pct: G.fin_ko_pct, pctIn: document.getElementById('fin_ko_pct').value, items: document.querySelectorAll('#ko-fin .ko-item').length, dirty: projectIsDirty(),
      shared: G.fin_ko === window.__db.projects.F1.global_params.fin_ko };
  });
  ok('存檔：global_params 寫 fin_ko（區域清單）與 fin_ko_pct、rru_result 寫 fin_cover', E.saved.ko === '[{"at":"bottom","d":40},{"at":"top","d":30,"s":120}]' && E.saved.pct === 10 && E.saved.cover < 1, E.saved);
  ok('換到別的專案 → 不沿用（沒有區域、其他損失 0）', E.other.ko === '[]' && E.other.pct === 0 && E.other.items === 0, E.other);
  ok('重新載入 → 區域與其他損失還原、卡片照列、不是未存修改', E.back === E.saved.ko && E.pct === 10 && E.pctIn === '10' && E.items === 2 && !E.dirty, E);
  const E2 = await page.evaluate(() => { const d0 = JSON.stringify(DEFAULT_CONFIG.global_params.fin_ko); document.querySelector('#ko-fin .ko-add').click(); return { def: JSON.stringify(DEFAULT_CONFIG.global_params.fin_ko), d0, db: JSON.stringify(window.__db.projects.F1.global_params.fin_ko) }; });
  ok('編輯不會改到出廠預設與資料庫快取（一律換新陣列）', E2.def === '[]' && E2.d0 === '[]' && E2.db === E.saved.ko, E2);

  console.log('\n[F] FR2：後殼、前蓋各自一組');
  // 前蓋要長鰭片才看得出禁長區域的影響：塑膠窗照掃描軸心算之後（天線禁置區＋掃描範圍）前蓋可用面積變多 → 前蓋安全係數拉高到 2.5
  await page.evaluate(async () => { await cloudLoadOne('F2'); document.getElementById('fr2_front_margin').value = 2.5; recalc(); });
  const F0 = await page.evaluate(() => { const f = calcResults.fr2; return { rear: f.rear.FH, front: f.front.FH, rc: f.rear.ko.cover, fc: f.front.ko.cover,
    vis: ['ko-fin', 'ko-rear', 'ko-front'].map(id => getComputedStyle(document.getElementById(id)).display !== 'none') }; });
  ok('FR2：後殼、前蓋各一張卡片（FR1 那張藏起來）；沒有區域＝涵蓋率 1；兩面都要長鰭片', F0.vis.join() === 'false,true,true' && F0.rc === 1 && F0.fc === 1 && F0.front > 0 && F0.rear > 0, F0);
  await page.evaluate(() => document.querySelector('#ko-rear .ko-add').click()); await page.waitForTimeout(200);
  const F1 = await page.evaluate(() => { const f = calcResults.fr2, L = f.lay.L; return { rear: f.rear.FH, front: f.front.FH, rc: f.rear.ko.cover, L, g: JSON.stringify(G.fr2_rear_ko),
    A: f.rear.Area_req, base: f.lay.L * f.lay.W, sum: f.rear.ko.sum, side: f.rear.finSide_mm2, note: document.querySelector('#tab2') ? '' : '' }; });
  ok('後殼加底部 40 mm → 後殼鰭片變高、涵蓋率＝(L − 40) ÷ L；前蓋不動', F1.rear > F0.rear && near(F1.rc, (F1.L - 40) / F1.L) && F1.front === F0.front && F1.g === '[{"at":"bottom","d":40}]', F1);
  ok('後殼面積＝底面＋2 × 有效鰭片總長 × 鰭片高（finSide＝有效總長 × 鰭片高）', near(F1.A * 1e6, F1.base + 2 * F1.sum * F1.rear, 1e-6) && near(F1.side, F1.sum * F1.rear), F1);
  await page.evaluate(() => document.querySelector('#ko-front .ko-add').click()); await page.waitForTimeout(200);
  const F2 = await page.evaluate(() => { const f = calcResults.fr2; return { rear: f.rear.FH, front: f.front.FH, fc: f.front.ko.cover, g: JSON.stringify(G.fr2_front_ko),
    card: (fr2ResultHtml(calcResults, G, vrState(calcResults)).match(/有效鰭片長 \d+%（禁長區域 1 處）/g) || []).length,
    rr: (r => [r.rear.fin_cover, r.front.fin_cover])(rruDesignResultFr2(G, components)) }; });
  ok('前蓋加底部 40 mm → 前蓋鰭片變高（逐點跳過、斜切照舊）、後殼不動', F2.front > F1.front && F2.rear === F1.rear && F2.g === '[{"at":"bottom","d":40}]' && F2.fc < 1, F2);
  ok('結果卡兩面都寫出有效鰭片長；rru_result 的 rear／front 各有 fin_cover', F2.card === 2 && F2.rr[0] < 1 && F2.rr[1] < 1, F2);
  const F2k = await page.evaluate(() => {
    const R = calcResults, ks = koSplit(R, G, components), g0 = Object.assign({}, G, { fr2_rear_ko: [], fr2_rear_ko_pct: 0, fr2_front_ko: [], fr2_front_ko_pct: 0 }), R0 = computeAll(g0, components);
    const lay = R.fr2.lay, s0 = R0.fr2.rear, q = fr2SinkP(G, 'rear'), zs = Fr2Calc.finCenters(lay.W, s0.nf, q.Fin_t, q.Gap), s1 = Fr2Calc.koFinLen(q.fin_ko, lay.L, lay.W, zs, q.fin_ko_pct).sum;
    const f0 = R0.fr2.front, qf = fr2SinkP(G, 'front'), zf = Fr2Calc.finCenters(lay.W, f0.nf, qf.Fin_t, qf.Gap);
    const ref = Fr2Calc.capSum(Fr2Calc.frontCaps(lay, zf, null), f0.FH), rects = Fr2Calc.koRects(qf.fin_ko, lay.L, lay.W);
    const kof = Fr2Calc.capSum(Fr2Calc.frontCaps(lay, zf, (x, z) => Fr2Calc.koIn(rects, x, z)), f0.FH);
    const html = fr2ResultHtml(R, G, vrState(R));
    return { rear: ks && ks.rear, front: ks && ks.front, expRear: 2 * (s0.nf * lay.L - s1) * s0.FH / 1e6, A0r: s0.Area_req, A0f: f0.Area_req, expFront: 2 * (ref - kof) / 1e6,
      A2f: R.fr2.front.Area_req, n: (html.match(/禁長區域的面積拆解/g) || []).length,
      sp: ['ko-rear-split', 'ko-front-split'].map(id => { const e = document.getElementById(id); return !e.hidden && /吃掉 /.test(e.textContent); }) };
  });
  ok('FR2：兩面各自拆解（後殼＝2 ×（片數 × L − 有效總長）× FH0；前蓋＝斜切側面積扣掉禁長區域的差）', F2k.rear && F2k.front && near(F2k.rear.lost, F2k.expRear, 1e-9) &&
     near(F2k.rear.A0, F2k.A0r, 1e-12) && near(F2k.front.lost, F2k.expFront, 1e-9) && near(F2k.front.A0, F2k.A0f, 1e-12) && F2k.front.FH1 > F2k.front.FH0 && near(F2k.front.sec, F2k.A2f - F2k.A0f, 1e-12), F2k);
  ok('FR2 結果卡兩面各一張面積拆解；參數控制台兩張卡片都寫吃掉多少', F2k.n === 2 && F2k.sp.join() === 'true,true', F2k);
  await page.evaluate(() => { document.getElementById('fr2_arch').value = 'single-stack'; document.getElementById('fr2_arch').dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(200);
  const F3 = await page.evaluate(() => ({ front: getComputedStyle(document.getElementById('ko-front')).display, pct: getComputedStyle(document.getElementById('fr2_front_ko_pct')).display, rear: getComputedStyle(document.getElementById('ko-rear')).display }));
  ok('單面散熱 → 前蓋那一組（卡片、其他損失）藏起來，後殼照舊', F3.front === 'none' && F3.pct === 'none' && F3.rear !== 'none', F3);
  await page.evaluate(() => { document.getElementById('fr2_arch').value = 'dual-stack'; document.getElementById('fr2_arch').dispatchEvent(new Event('change', { bubbles: true })); });
  await page.waitForTimeout(200);

  console.log('\n[G] 3D（需要 WebGL）');
  if (!THREE_DIR) console.log('  （沒有 THREE_DIR：略過）');
  else {
    await page.evaluate(() => switchTab(3));
    await page.waitForFunction(() => window.RRU3DFR2 && RRU3DFR2.dbg.built(), null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(600);
    const G2 = await page.evaluate(() => {
      const out = { rear: [], front: [] }, sc = RRU3DFR2.dbg.scene;
      sc.traverse(o => { const w = o.userData && o.userData.what; if ((w === 'rfin' || w === 'ffin') && o.geometry) { o.geometry.computeBoundingBox(); out[w === 'rfin' ? 'rear' : 'front'].push({ x0: o.geometry.boundingBox.min.x, inst: !!o.isInstancedMesh }); } });
      return { rearMin: Math.min(...out.rear.map(q => q.x0)), frontMin: Math.min(...out.front.map(q => q.x0)), rearInst: out.rear.filter(q => q.inst).length, n: out.rear.length };
    });
    ok('FR2 3D：後殼、前蓋的鰭片都從 40 mm 以上才開始（底部 40 mm 挖掉）、沒有整片的鰭片', G2.rearMin >= 40 - 0.01 && G2.frontMin >= 40 - 2.1 && G2.rearInst === 0, G2);
    await page.evaluate(async () => { await cloudLoadOne('F1'); switchTab(3); });
    await page.waitForFunction(() => window.RRU3D && RRU3D.dbg.LAY(), null, { timeout: 60000 }).catch(() => {});
    await page.waitForTimeout(800);
    const G1 = await page.evaluate(() => {
      const xs = [], sc = RRU3D.dbg.scene, L = calcResults.L_hsk, W = calcResults.W_hsk;
      sc.traverse(o => { if (o.userData && o.userData.kind === 'fin' && o.geometry && !o.isInstancedMesh) { o.geometry.computeBoundingBox(); const bb = o.geometry.boundingBox; xs.push([bb.min.x + o.position.x, bb.max.x + o.position.x, o.position.z]); } });
      const mid = xs.filter(q => Math.abs(q[2] - W / 2) < 60 - 1.5), side = xs.filter(q => Math.abs(q[2] - W / 2) > 60 + 1.5);
      return { n: xs.length, low: xs.filter(q => q[0] < 40 - 0.01).length, midTop: Math.max(...mid.map(q => q[1])), sideTop: Math.max(...side.map(q => q[1])), L, nm: mid.length };
    });
    ok('FR1 3D：底部 40 mm 沒有鰭片；頂部手把（寬 120 置中）那幾片長到 L − 30 為止，旁邊的長到頂', G1.n > 0 && G1.low === 0 && G1.nm > 0 &&
       G1.midTop <= G1.L - 30 + 0.01 && G1.sideTop >= G1.L - 0.01, G1);
    await page.evaluate(() => switchTab(0));
  }

  ok('沒有頁面錯誤', errors.length === 0, errors);
  await browser.close();
  console.log('\n' + (fail ? '❌' : '✅') + ' 鰭片禁長區域：' + pass + ' 通過，' + fail + ' 失敗');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
