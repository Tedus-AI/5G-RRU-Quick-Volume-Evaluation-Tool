/*
 * 2R（兩條熱路徑）—— headless 驗證（純數學在 two-r.unit.test.js）
 * ---------------------------------------------------------------------------
 * 使用者定義（2026-12）：FR2 RF 板的元件從頂面接後殼、底面有 via 進 PCB、PCB 另一面只有空氣 → 要不要分兩邊由使用者在 AI-Thermal 逐顆選
 * （thermal_specs[元件].path2：'air' 散到空氣／'tim' 再接 TIM＋另一面的散熱器），本工具照著算、不自己決定。
 *   [A] 沒選 path2 → 計算逐位元不變（FR1、FR2）；兩面都有 θJC 也不自動套用
 *   [B] FR2 選 'air'：Tj 下降、後殼熱負載不變、瓶頸裕度與溫升組成對得起來、限溫 Tc 的元件
 *   [C] 資料不夠 → 照單一路徑＋琥珀色原因
 *   [D] 'tim'：另一面的散熱器分到熱、兩面瓶頸都不超過限溫；另一面沒有別的元件也算得出來；單面散熱／FR1 不成立
 *   [E] FR1 選 'air'、敏感度分析的固定散熱器模型一致
 *   [F] 參數控制台「PCB 表面 h」、存檔欄位、畫面標籤、PDF
 *   npx http-server . -p 8123 -c-1 &  ；  node tests/two-r.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 1200) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6) * Math.max(1, Math.abs(b));

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } });
  await page.route('**', r => r.request().url().startsWith(BASE.replace(/index\.html$/, '')) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0 && window.TwoR);

  // 共用：設定元件與 AI-Thermal 的規格 → 重算 → 取結果
  await page.evaluate(() => {
    const rth = [{ type: 'JC_top', value: 1.4 }, { type: 'JC_bot', value: 0.5 }];
    window.C = {
      bf: { _cid: 'bf', Component: 'BF IC', Type: 'BFIC', Qty: 24, 'Power(W)': 3, 'Height(mm)': 150, 'Limit(C)': 105, Limit_Ref: 'Tj', R_jc: 1.4, _rjc_from: 'JC_top', Board_Type: 'IC top', Pad_L: 8, Pad_W: 8, TIM_Type: 'Putty', TV_Qty: 40, TV_ID_mil: 10, Rth: rth },
      udc: { _cid: 'udc', Component: 'UDC', Type: 'UDC', Qty: 2, 'Power(W)': 4, 'Height(mm)': 120, 'Limit(C)': 110, Limit_Ref: 'Tj', R_jc: 0.8, Board_Type: 'IC top', Pad_L: 12, Pad_W: 12, TIM_Type: 'Putty', TV_Qty: 60, TV_ID_mil: 10, Rth: rth },
      cpu: { _cid: 'cpu', Component: 'CPU', Type: 'CPU', Qty: 1, 'Power(W)': 30, 'Height(mm)': 80, 'Limit(C)': 105, Limit_Ref: 'Tj', R_jc: 0.2, Board_Type: 'IC top', Pad_L: 30, Pad_W: 30, TIM_Type: 'Putty', TV_Qty: 200, TV_ID_mil: 10, Rth: [{ type: 'JC_top', value: 0.2 }, { type: 'JC_bot', value: 1.5 }] } };
    window.SPEC = { BF_IC: { heatSourceSize: '8*8', epadSize: '6*6', via: { fill: 'epoxy' } }, UDC: { heatSourceSize: '12*12', epadSize: '9*9', via: { fill: 'epoxy' } }, CPU: { heatSourceSize: '30*30', epadSize: '20*20', via: { fill: 'epoxy' } } };
    window.run = (o) => {   // o.p2＝{ 規格 key: {path2…} }、o.specs、o.k、o.comps、o.g
      setProjBand(o.band === undefined ? 'FR2' : o.band);
      const S = JSON.parse(JSON.stringify(SPEC)); Object.entries(o.p2 || {}).forEach(([k, v]) => Object.assign(S[k], v)); if (o.edit) o.edit(S);
      setProjThermalSpecs(S);
      setProjPcbThickness({ RF: 2, Digital: 2.4, PWR: 2 }, o.k === undefined ? { RF: 35, Digital: 35 } : o.k);
      const c = o.comps || { rf: ['bf', 'udc'], digital: ['cpu'], pwr: [] };
      ['rf', 'digital', 'pwr'].forEach(k => { components[k] = c[k].map(x => typeof x === 'string' ? JSON.parse(JSON.stringify(C[x])) : x); });
      Object.entries(o.g || {}).forEach(([k, v]) => { const e = document.getElementById(k); if (e) e.value = v; });
      recalc();
      const R = calcResults, sk = k => R.fr2 && { Q: R.fr2[k].Q, MDA: R.fr2[k].MDA, THB: R.fr2[k].THB, FH: R.fr2[k].FH, bn: R.fr2[k].bn && R.fr2[k].bn.Component, via2: R.fr2[k].via2 };
      return { blocked: R.blocked, bad: R.badGlobals, V: R.Volume_L, FH: R.Fin_Height, rear: sk('rear'), front: sk('front'), sig: JSON.stringify([R.Volume_L, R.total_weight_kg, R.rows.map(r => [r.Drop, r.Allowed_dT, r.Tj, r.Tc])]),
        rows: Object.fromEntries(R.rows.map(r => { const b = tempBudget(r, R, G); return [r.Component, { Tj: r.Tj, Tc: r.Tc, Drop: r.Drop, adt: r.Allowed_dT, mg: r.Tj_Margin, Pm: r.P_main, r2: r.r2, ref: r.T_ref, Tsink: r.T_sink, RA: r.R_jc + r.R_int + r.R_TIM, sum: b.segs.reduce((s, x) => s + x.v, 0) - (r.T_ref - G.T_amb), lines: r2Lines(r) }]; })) };
    };
  });
  const run = o => page.evaluate(o => { if (o.editSrc) o.edit = new Function('S', o.editSrc); return run(o); }, o);

  console.log('\n[A] 沒選 path2 → 完全不變');
  const S0 = await run({});
  const S1 = await run({ k: {} , editSrc: 'Object.values(S).forEach(s=>{delete s.epadSize;delete s.via;})' });
  ok('FR2 兩面都有 θJC＋有 via，但沒選 → 照單一路徑（跟沒有這些資料時逐位元相同）', !S0.blocked && S0.sig === S1.sig && !S0.rows['BF IC'].r2, S0.bad || S0.rear);
  const bf0 = S0.rows['BF IC'];

  console.log("\n[B] FR2 'air'");
  const B = await run({ p2: { BF_IC: { path2: 'air' }, UDC: { path2: 'air' } } }), bf = B.rows['BF IC'], q = bf.r2;
  console.log('     BF IC 內部溫降 ' + bf0.Drop.toFixed(2) + ' → ' + bf.Drop.toFixed(2) + ' °C；分流 ' + bf.Pm.toFixed(2) + ' / ' + q.q.toFixed(2) + ' W；後殼鰭片 ' + S0.rear.FH.toFixed(1) + ' → ' + B.rear.FH.toFixed(1) + ' mm；體積 ' + S0.V.toFixed(2) + ' → ' + B.V.toFixed(2) + ' L');
  ok('BF IC 內部溫降變小、允許溫升變大、後殼鰭片變矮', bf.Drop < bf0.Drop && bf.adt > bf0.adt && B.rear.FH < S0.rear.FH);
  ok('P_main ＋ 另一面 ＝ 單顆功耗；兩邊算回同一個 Tj', near(bf.Pm + q.q, 3) && near(bf.Drop, bf.Pm * bf.RA) && near(q.q * (q.theta + q.Rvia) + q.board, bf.Drop), q);
  ok('後殼的熱負載不變（進 PCB 的熱最後還是由後殼帶走）', near(B.rear.Q, S0.rear.Q) && near(B.front.Q, S0.front.Q));
  ok('瓶頸剛好到限溫、溫升組成加總對得起來、裕度＝允許溫升 − 散熱器溫升', Object.values(B.rows).every(r => near(r.sum + 1, 1, 1e-6) && near(r.mg, r.adt - (r.Tsink - 45), 1e-6)) && Math.min(...['BF IC', 'UDC'].map(k => B.rows[k].mg)) > -1e-6, B.rows);
  const B1 = await run({ p2: { BF_IC: { path2: 'air' } } });
  ok('同一片板子上別的 2R 元件會互相加熱（UDC 也選了 → BF IC 往 PCB 的熱變少）', B1.rows['BF IC'].r2.q > q.q && !B1.rows.UDC.r2, [B1.rows['BF IC'].r2.q, q.q]);
  const Bk = await run({ p2: { BF_IC: { path2: 'air' } }, k: { RF: 10 } }), Bh = await run({ p2: { BF_IC: { path2: 'air' } }, g: { h_PCB: 16 } });
  ok('PCB 等效 K 變小 → 分到的熱變少；h 變大 → 變多', Bk.rows['BF IC'].r2.q < B1.rows['BF IC'].r2.q && Bh.rows['BF IC'].r2.q > B1.rows['BF IC'].r2.q, [Bk.rows['BF IC'].r2.q, B1.rows['BF IC'].r2.q, Bh.rows['BF IC'].r2.q]);
  const Ba = await run({ p2: { BF_IC: { path2: 'air' } }, k: { RF: { n: 12, out: 1, in: 0.5, cu: 60 } } });
  ok('AI-Thermal 選層數 → 照板厚 2.0 mm 自動算 K ＝ 28.6', Math.abs(Ba.rows['BF IC'].r2.k - 28.6) < 0.1 && /12 層/.test(Ba.rows['BF IC'].r2.kTxt), Ba.rows['BF IC'].r2);
  const Btc = await page.evaluate(() => { document.getElementById('h_PCB').value = 8; C.bf.Limit_Ref = 'Tc'; const r = run({ p2: { BF_IC: { path2: 'air' } } }); C.bf.Limit_Ref = 'Tj'; return r.rows['BF IC']; });
  ok('以 Tc 判定：內部溫降＝主路徑瓦數 × (R_int＋R_TIM)，不含 Rjc', near(Btc.Drop, Btc.Pm * (Btc.RA - 1.4)) && near(Btc.sum + 1, 1), Btc);

  const hi = await page.evaluate(() => { const k = C.bf; C.bf = { ...k, R_jc: 9, Rth: [{ type: 'JC_top', value: 9 }, k.Rth[1]] }; const a = run({}).rows['BF IC'], b = run({ p2: { BF_IC: { path2: 'air' } } }).rows['BF IC']; C.bf = k; return [a.Drop, b.Drop, b.r2.q]; });
  console.log('     θJC,top 9：內部溫降 ' + hi[0].toFixed(1) + ' → ' + hi[1].toFixed(1) + ' °C、往 PCB ' + hi[2].toFixed(2) + ' W／顆');
  ok('θJC,top 越大 → 往 PCB 的熱越多、差距越大', hi[2] > B1.rows['BF IC'].r2.q * 2 && hi[0] - hi[1] > 1, hi);

  console.log('\n[C] 資料不夠 → 單一路徑＋原因');
  const warn = async (o, re, name) => { const r = await run(Object.assign({ p2: { BF_IC: { path2: 'air' } } }, o)), x = r.rows['BF IC']; ok(name, x.r2 && !x.r2.on && re.test(x.r2.warn) && near(x.Drop, bf0.Drop) && x.Pm == null, x.r2); };
  await warn({ k: {} }, /等效 K/, '沒設定 PCB 等效 K');
  await warn({ editSrc: 'delete S.BF_IC.epadSize' }, /E-PAD/, '沒填 E-PAD');
  await warn({ g: { h_PCB: '' } }, /PCB 表面 h/, 'PCB 表面 h 清空');
  await page.evaluate(() => { document.getElementById('h_PCB').value = 8; C.bf0 = C.bf; C.bf = { ...C.bf, TV_Qty: 'N/A', TV_ID_mil: 'N/A' }; });
  await warn({ editSrc: 'delete S.BF_IC.via' }, /沒有打 via/, '沒打 via');
  await page.evaluate(() => { C.bf = { ...C.bf0, Rth: C.bf0.Rth.slice(0, 1) }; });
  await warn({}, /θJC,bottom/, '缺 θJC,bottom');
  await page.evaluate(() => { C.bf = C.bf0; });
  const gen = await run({ p2: { BF_IC: { path2: 'air' } }, editSrc: 'delete S.BF_IC.via' });
  ok('有填 via 數量與內徑、沒有完整設計 → 用通用值 K_Via 算，寫出來', gen.rows['BF IC'].r2.on && gen.rows['BF IC'].r2.viaNote && gen.rows['BF IC'].lines.some(t => /通用值/.test(t)), gen.rows['BF IC'].lines);

  console.log("\n[D] 'tim'：另一面接 TIM＋散熱器");
  const D = await run({ p2: { CPU: { path2: 'tim', path2Tim: 'Pad' } } }), c = D.rows.CPU;
  console.log('     CPU 分流 ' + c.Pm.toFixed(2) + ' / ' + c.r2.q.toFixed(2) + ' W；前蓋 ' + S0.front.Q.toFixed(1) + ' → ' + D.front.Q.toFixed(1) + ' W、後殼 ' + S0.rear.Q.toFixed(1) + ' → ' + D.rear.Q.toFixed(1) + ' W');
  ok('CPU 的一部分熱改走後殼；兩面加起來不變', c.r2.on && near(D.rear.Q, S0.rear.Q + c.r2.q) && near(D.rear.Q + D.front.Q, S0.rear.Q + S0.front.Q));
  ok('兩邊算回同一個 Tj（另一面用後殼的溫度）', near(D.rear.THB + 80 * 0.03 + c.r2.q * c.r2.RB, c.Tj, 1e-6), [D.rear.THB, c]);
  ok('每一顆都不超過限溫、CPU 剛好到限溫（前蓋的瓶頸）', Object.values(D.rows).every(r => r.mg > -1e-3) && Math.abs(c.mg) < 1e-3 && D.front.bn === 'CPU', Object.values(D.rows).map(r => r.mg));
  ok('溫升組成對得起來', Object.values(D.rows).every(r => near(r.sum + 1, 1, 1e-6)));
  const D2 = await run({ comps: { rf: [], digital: [{ ...(await page.evaluate(() => C.cpu)), 'Power(W)': 200 }], pwr: [] }, p2: { CPU: { path2: 'tim', path2Tim: 'Pad' } } });
  ok('另一面沒有別的元件 → 兩面同溫、後殼標「由它決定」', near(D2.rear.THB, D2.front.THB, 1e-4) && D2.rear.Q > 0 && D2.front.FH > 0 && D2.rear.bn === 'CPU' && D2.rear.via2, [D2.rear, D2.front]);
  const D3 = await run({ p2: { CPU: { path2: 'tim', path2Tim: 'Pad' } }, g: { fr2_rear_margin: 1.3, fr2_front_margin: 1.1 } });
  ok('兩面安全係數不同：每面溫升＝允許溫升 ÷ 自己的係數、裕度＝允許溫升 − 溫升', near(D3.rear.THB - 45, D3.rear.MDA / 1.3) && near(D3.front.THB - 45, D3.front.MDA / 1.1) && Object.values(D3.rows).every(r => near(r.mg, r.adt - (r.Tsink - 45), 1e-6)), [D3.rear, D3.front]);
  await page.evaluate(() => { document.getElementById('fr2_rear_margin').value = 1; document.getElementById('fr2_front_margin').value = 1; });
  const via = await page.evaluate(() => run({ comps: { rf: ['bf', 'udc'], digital: [{ ...C.cpu, Board_Type: 'Thermal Via', Pad_L: 20, Pad_W: 20, R_jc: 1.5 }], pwr: [] }, p2: { CPU: { path2: 'tim', path2Tim: 'Pad' } } }));
  ok('主路徑是 Thermal Via（底面接 TIM＋散熱器）、頂面也接 TIM＋另一面散熱器', via.rows.CPU.r2.on && via.rows.CPU.r2.face === 'top' && near(via.rows.CPU.r2.theta, 0.2) && via.rows.CPU.r2.q > 0, via.rows.CPU.r2);
  const nt = await run({ p2: { CPU: { path2: 'tim' } } });
  ok('沒選另一面的 TIM → 單一路徑＋原因', !nt.rows.CPU.r2.on && /TIM/.test(nt.rows.CPU.r2.warn));
  const sg = await run({ p2: { CPU: { path2: 'tim', path2Tim: 'Pad' } }, g: { fr2_arch: 'single-stack' } });
  ok('單面散熱：另一面沒有散熱器 → 單一路徑＋原因', !sg.blocked && !sg.rows.CPU.r2.on && /單面散熱/.test(sg.rows.CPU.r2.warn), sg.bad || sg.rows.CPU.r2);
  await run({ g: { fr2_arch: 'dual-stack' } });

  console.log('\n[E] FR1');
  const E0 = await run({ band: 'FR1' }), E1 = await run({ band: 'FR1', p2: { BF_IC: { path2: 'air' } } });
  ok("FR1 選 'air'：Tj 的內部溫降變小、體積變小", !E1.blocked && E1.rows['BF IC'].r2.on && E1.rows['BF IC'].Drop < E0.rows['BF IC'].Drop && E1.V <= E0.V, [E0.V, E1.V, E1.bad]);
  const fx = await page.evaluate(() => { const R = calcResults, e = saFixedEval(G, components, { A: R.Area_req, h: R.h_value, eff: R.eff }); return e.list.map((x, i) => [x.margin, R.rows.find(r => r.Component === x.name).Tj_Margin]); });
  ok('敏感度分析「固定這顆散熱器」×1.0 的裕度＝目前設計', fx.every(([a, b]) => Math.abs(a - b) < 0.2), fx);
  const E2 = await run({ band: 'FR1', p2: { BF_IC: { path2: 'tim', path2Tim: 'Pad' } } });
  ok("FR1 選 'tim' → 沒有另一面的散熱器、照單一路徑", !E2.rows['BF IC'].r2.on && near(E2.rows['BF IC'].Drop, E0.rows['BF IC'].Drop));

  console.log('\n[F] 畫面');
  await run({ p2: { BF_IC: { path2: 'air' } } });
  const F = await page.evaluate(() => { const f = _buildProjectFields('x', null); switchTab(1); renderTab1(); tab1Expanded.clear(); tab1ToggleAllExp();
    return { on: document.body.classList.contains('r2-on'), h: getComputedStyle(document.getElementById('h_PCB')).display, gp: f.global_params.h_PCB, wr: 'pcb_k' in f || 'thermal_specs' in f,
      tag: [...document.querySelectorAll('#tab1-table .r2-tag')].map(e => e.textContent), det: document.getElementById('tab1-table').textContent.includes('兩條熱路徑'), t0: document.querySelectorAll('#tab0 .r2-tag').length }; });
  ok('側欄出現「PCB 表面 h」、跟著專案存（h_PCB）、不寫 AI-Thermal 的 pcb_k／thermal_specs', F.on && F.h !== 'none' && F.gp === 8 && !F.wr, F);
  ok('分析表標「2R 主/另一面 %」、展開寫兩條路徑；元件設定也標', F.tag.length === 1 && /^2R \d+\/\d+%$/.test(F.tag[0]) && F.det && F.t0 === 1, F);
  await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/two-r-tab1.png' });
  await page.evaluate(() => { switchTab(0); }); await page.screenshot({ path: (process.env.SHOT_DIR || '/tmp') + '/two-r-tab0.png' });
  await run({});
  ok('沒有 2R 的元件 → 「PCB 表面 h」藏起來', await page.evaluate(() => getComputedStyle(document.getElementById('h_PCB')).display === 'none'));
  ok('沒有未捕捉的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
