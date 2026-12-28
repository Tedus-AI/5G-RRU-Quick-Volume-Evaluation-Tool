/*
 * 基座擴散熱阻（FR2；spread.js＋fr2Spread）—— headless 驗證（純數學在 spread.unit.test.js）
 * ---------------------------------------------------------------------------
 * 使用者定義（2026-12）：BF IC 偏一邊擺 → 工具的均溫基座低估鰭片面積；做成「選項」、每一面各一個（不計／壓鑄鋁 96／鋁板 200／埋熱管 1500／自訂 K）。FR1 另有自己的一格，見 fr1-spread.test.js。
 *   [A] 預設＝不計擴散：結果跟沒有這個功能時一樣（BASELINE_URL＝改之前的版本 → 逐位元比對 FR1、FR2）
 *   [B] 選了 → 偏一邊的 BF IC 溫升增加、鰭片變高；K 越高越小；擺得平均時自動很小；裕度＝允許溫升 − 散熱器溫升、溫升組成加總照舊
 *   [C] 自訂 K 空白擋計算、單面散熱藏前蓋那一格、琥珀色提醒
 *   [D] 存檔、還原、舊專案、rru_result
 *   [E] 2R、FR1 沒有這個選項、報告文字
 *   python3 -m http.server 8123 &  ；  node tests/fr2-spread.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '', OLD = process.env.BASELINE_URL || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 1200) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6) * Math.max(1, Math.abs(b));

async function open(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1600, height: 950 } }), root = url.replace(/index\.html$/, '');
  await page.route('**', r => r.request().url().startsWith(root) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0 && window.TwoR);
  await page.evaluate(() => {
    const rth = [{ type: 'JC_top', value: 1.4 }, { type: 'JC_bot', value: 0.5 }];
    window.C = {
      bf: { _cid: 'bf', Component: 'BF IC', Type: 'BFIC', Qty: 32, 'Power(W)': 5, 'Height(mm)': 150, 'Limit(C)': 95, Limit_Ref: 'Tc', R_jc: 1.4, Board_Type: 'IC top', Pad_L: 11, Pad_W: 7, TIM_Type: 'Pad', TV_Qty: 40, TV_ID_mil: 10, Rth: rth },
      udc: { _cid: 'udc', Component: 'UDC', Type: 'UDC', Qty: 2, 'Power(W)': 2, 'Height(mm)': 60, 'Limit(C)': 110, Limit_Ref: 'Tj', R_jc: 0.8, Board_Type: 'IC top', Pad_L: 12, Pad_W: 12, TIM_Type: 'Pad', TV_Qty: 60, TV_ID_mil: 10, Rth: rth },
      cpu: { _cid: 'cpu', Component: 'CPU', Type: 'CPU', Qty: 1, 'Power(W)': 30, 'Height(mm)': 80, 'Limit(C)': 105, Limit_Ref: 'Tj', R_jc: 0.2, Board_Type: 'IC top', Pad_L: 30, Pad_W: 30, TIM_Type: 'Putty', TV_Qty: 200, TV_ID_mil: 10, Rth: [{ type: 'JC_top', value: 0.2 }, { type: 'JC_bot', value: 1.5 }] } };
    window.SPEC = { BF_IC: { heatSourceSize: '11*7', epadSize: '6*6', via: { fill: 'epoxy' } }, UDC: { heatSourceSize: '12*12', epadSize: '9*9', via: { fill: 'epoxy' } }, CPU: { heatSourceSize: '30*30', epadSize: '20*20', via: { fill: 'epoxy' } } };
    // RF 440 × 390 的板子；BF IC 往右推（陣列手填、偏移 +85）；Digital 疊在 RF 上緣
    window.GEO = { T_amb: 45, fr2_rf_L: 440, fr2_rf_W: 390, fr2_dg_L: 160, fr2_dg_W: 200, fr2_ant_L: 250, fr2_ant_W: 90, fr2_ant_dx: 0, fr2_ant_dz: 85, fr2_rear_margin: 1.1, fr2_front_margin: 1.1 };
    window.run = o => {
      o = o || {}; setProjBand(o.band || 'FR2'); G.fr2_ant_manual = true;
      const S = JSON.parse(JSON.stringify(SPEC)); Object.entries(o.p2 || {}).forEach(([k, v]) => Object.assign(S[k], v)); setProjThermalSpecs(S);
      setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 }, { RF: 35, Digital: 35 });
      const c = o.comps || { rf: ['bf', 'udc'], digital: ['cpu'], pwr: [] };
      ['rf', 'digital', 'pwr'].forEach(k => { components[k] = c[k].map(x => JSON.parse(JSON.stringify(C[x]))); });
      Object.entries(Object.assign({}, GEO, o.g || {})).forEach(([k, v]) => { const e = document.getElementById(k); if (e) e.value = v; });
      recalc();
      const R = calcResults, sk = k => R.fr2 && { Q: R.fr2[k].Q, MDA: R.fr2[k].MDA, THB: R.fr2[k].THB, FH: R.fr2[k].FH, A: R.fr2[k].area, bn: R.fr2[k].bn && R.fr2[k].bn.Component, sp: R.fr2[k].spread && Object.assign({}, R.fr2[k].spread, { T: 0 }) };
      return { blocked: R.blocked, bad: R.badGlobals, V: R.Volume_L, FH: R.Fin_Height, rear: sk('rear'), front: sk('front'), sig: JSON.stringify([R.Volume_L, R.total_weight_kg, R.Fin_Height, R.L_hsk, R.W_hsk, R.rows.map(r => [r.Component, r.Drop, r.Allowed_dT, r.Tj, r.Tc, r.Tj_Margin])]),
        rows: Object.fromEntries(R.rows.map(r => { const b = tempBudget(r, R, G); return [r.Component, { Tj: r.Tj, Tc: r.Tc, Drop: r.Drop, adt: r.Allowed_dT, mg: r.Tj_Margin, S: r.Spread || 0, r2: r.r2 && { on: r.r2.on, q: r.r2.q }, Tsink: r.T_sink, segs: b.segs.map(x => [x.key, x.v]), sum: b.segs.reduce((s, x) => s + x.v, 0) - (r.T_ref - G.T_amb) }]; })) };
    };
  });
  return { page, errors, run: o => page.evaluate(o => run(o), o || {}) };
}

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const { page, errors, run } = await open(browser, BASE);
  const CASES = [['內建範例 FR1', null], ['FR2 疊板', {}], ['FR2 單面', { g: { fr2_arch: 'single-stack' } }], ['FR2 平對接', { g: { fr2_arch: 'dual-flat', fr2_dg_z: 95, fr2_dg_x: 460 } }], ['FR2 2R tim', { p2: { CPU: { path2: 'tim', path2Tim: 'Pad' } }, g: { fr2_arch: 'dual-stack', fr2_dg_x: 200, fr2_dg_z: 0 } }],
    ['FR1 同一組元件', { band: 'FR1' }], ['FR1 2R air', { band: 'FR1', p2: { BF_IC: { path2: 'air' } } }], ['FR1 Die-casting＋高功耗', { band: 'FR1', g: { fin_tech_selector_v2: 'Die-casting Fin (0.90)', T_amb: 50 } }]];

  console.log('\n[A] 預設＝不計擴散');
  const builtin = p => p.evaluate(() => { const R = calcResults; return JSON.stringify([R.Volume_L, R.total_weight_kg, R.Fin_Height, R.L_hsk, R.W_hsk, R.rows.map(r => [r.Component, r.Drop, r.Allowed_dT, r.Tj, r.Tc, r.Tj_Margin])]); });
  const now = []; for (const [n, o] of CASES) now.push([n, o ? (await run(o)) : { sig: await builtin(page) }]);
  ok('每一種情況都算得出來（比對有意義）', now.every(([, r]) => !r.blocked && !/null/.test(r.sig)), now.map(([n, r]) => [n, r.bad, /null/.test(r.sig)]));
  ok('兩面都是「不計擴散」、沒有任何擴散溫差', now[1][1].rear.sp && !now[1][1].rear.sp.on && !now[1][1].front.sp.on && Object.values(now[1][1].rows).every(r => r.S === 0 && !r.segs.some(s => s[0] === 'sp' && s[1] !== 0)), now[1][1].rear);
  if (OLD) {
    const B = await open(browser, OLD);
    for (let i = 0; i < CASES.length; i++) { const [n, o] = CASES[i], s = o ? (await B.run(o)).sig : await builtin(B.page); const dc = /Die-casting/.test(n), num = t => (t.match(/-?\d+(\.\d+)?(e-?\d+)?/g) || []).map(Number), u = num(s), v = num(now[i][1].sig);
      // 壓鑄改填根部：舊的鰭尖值換算成根部（四捨五入到 0.01）→ 結果差 < 0.1%
      ok(dc ? '壓鑄（鰭尖值換算成根部）跟改之前差 < 0.1%：' + n : '跟改之前的版本逐位元相同：' + n, dc ? u.length === v.length && u.every((q, j) => Math.abs(q - v[j]) <= 1e-3 * Math.max(1, Math.abs(q))) : s === now[i][1].sig, [s.slice(0, 200), now[i][1].sig.slice(0, 200)]); }
    await B.page.close();
  } else console.log('  （沒給 BASELINE_URL → 跳過跟舊版的逐位元比對）');
  await run({ g: { fr2_arch: 'dual-stack', fin_tech_selector_v2: 'Embedded Fin (0.95)', fr2_dg_x: 200, fr2_dg_z: 0 } });

  console.log('\n[B] 選了基座擴散');
  const off = await run({}), hp = await run({ g: { fr2_rear_spread: 'hp' } }), al = await run({ g: { fr2_rear_spread: 'al' } });
  console.log('     後殼鰭片 不計 ' + off.rear.FH.toFixed(1) + '／K 1500 ' + hp.rear.FH.toFixed(1) + '／K 200 ' + al.rear.FH.toFixed(1) + ' mm；BF IC 擴散 +' + hp.rows['BF IC'].S.toFixed(2) + '／+' + al.rows['BF IC'].S.toFixed(2) + ' °C');
  ok('鰭片變高；K 越高擴散越小', off.rear.FH < hp.rear.FH && hp.rear.FH < al.rear.FH && hp.rows['BF IC'].S > 0 && al.rows['BF IC'].S > hp.rows['BF IC'].S * 2, [off.rear.FH, hp.rear.FH, al.rear.FH]);
  ok('只選後殼 → 前蓋完全不變', near(hp.front.FH, off.front.FH) && near(hp.rows.CPU.Tj, off.rows.CPU.Tj) && hp.rows.CPU.S === 0);
  ok('裕度＝允許溫升 − 散熱器溫升；溫升組成加總＝判定溫度 − 環溫；瓶頸到限溫 ÷ 係數', [hp, al].every(X => Object.values(X.rows).every(r => near(r.mg, r.adt - (r.Tsink - 45), 1e-9) && Math.abs(r.sum) < 1e-9) && near(X.rear.THB - 45, X.rear.MDA / 1.1, 1e-9)), al.rows);
  ok('溫升組成多一段「基座擴散」', hp.rows['BF IC'].segs.some(s => s[0] === 'sp' && near(s[1], hp.rows['BF IC'].S)), hp.rows['BF IC'].segs);
  const mid = await run({ g: { fr2_rear_spread: 'al', fr2_ant_dz: 0 } });
  ok('BF IC 移到中間 → 擴散自動變小（不必改選項）', mid.rows['BF IC'].S < al.rows['BF IC'].S * 0.85 && mid.rear.FH < al.rear.FH, [mid.rows['BF IC'].S, al.rows['BF IC'].S]);
  const cu = await run({ g: { fr2_rear_spread: 'custom', fr2_rear_kb: 1500 } });
  ok('自訂 K 1500＝埋熱管那一項', near(cu.rear.FH, hp.rear.FH, 1e-4), [cu.rear.FH, hp.rear.FH]);
  const thick = await run({ g: { fr2_rear_spread: 'al', t_base: 14 } }); await run({ g: { t_base: 7 } });
  ok('後殼基座變厚 → 擴散變小', thick.rows['BF IC'].S < al.rows['BF IC'].S, [thick.rows['BF IC'].S, al.rows['BF IC'].S]);

  console.log('\n[C] 側欄');
  const vis = id => page.evaluate(id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; }, id);
  await page.evaluate(() => document.querySelectorAll('.sidebar details').forEach(d => d.open = true));
  await run({ g: { fr2_rear_spread: 'off' } });
  const t0 = await page.evaluate(() => { const e = document.getElementById('fr2-spread-rear'); return { t: e.innerText, w: /is-warn|warn/.test(e.className + e.innerHTML) }; });
  ok('熱偏一側、選「不計」→ 琥珀色提醒', /偏/.test(t0.t) && t0.w, t0);
  ok('沒選自訂 → 自訂 K 那一格藏起來', !(await vis('fr2_rear_kb')) && await vis('fr2_rear_spread'));
  const bad = await run({ g: { fr2_rear_spread: 'custom', fr2_rear_kb: '' } });
  ok('選自訂、K 空白 → 出現那一格並擋計算', bad.blocked && await vis('fr2_rear_kb') && bad.bad.some(b => b.k === 'fr2_rear_kb' || b.key === 'fr2_rear_kb' || JSON.stringify(b).includes('fr2_rear_kb')), bad.bad);
  await run({ g: { fr2_rear_kb: 200, fr2_rear_spread: 'hp' } });
  const t1 = await page.evaluate(() => document.getElementById('fr2-spread-rear').innerText);
  ok('選了 → 寫出瓶頸元件下方熱多少', /BF IC/.test(t1) && /\+\d/.test(t1), t1);
  const sg = await run({ g: { fr2_arch: 'single-stack', fr2_front_spread: 'custom', fr2_front_kb: '' } });
  ok('單面散熱：前蓋那一格藏起來、不檢查；後殼照算', !sg.blocked && !(await vis('fr2_front_spread')) && sg.rows['BF IC'].S > 0, sg.bad);
  await run({ g: { fr2_arch: 'dual-stack', fr2_front_spread: 'off', fr2_front_kb: 200 } });
  const over = await page.evaluate(() => ['200', '227'].map(w => { const s = document.querySelector('.sidebar'), o = s.style.cssText; s.style.width = w + 'px'; s.style.minWidth = w + 'px'; const r = ['fr2_rear_spread', 'fr2-spread-rear', 'fr2_front_spread'].map(i => { const e = document.getElementById(i), b = e.getBoundingClientRect(), p = s.getBoundingClientRect(); return b.right <= p.right && e.scrollWidth <= e.clientWidth + 1; }); s.style.cssText = o; return r; }));
  ok('側欄 200／227 px 都不超出', over.flat().every(Boolean), over);

  console.log('\n[D] 存檔');
  const D = await page.evaluate(() => { run({ g: { fr2_rear_spread: 'custom', fr2_rear_kb: 900 } }); const f = _buildProjectFields('x', null), gp = f.global_params, rr = f.rru_result;
    loadGlobalsForProject(gp); recalc(); const back = [document.getElementById('fr2_rear_spread').value, document.getElementById('fr2_rear_kb').value, G.fr2_rear_kb];
    const old = JSON.parse(JSON.stringify(gp)); ['fr2_rear_spread', 'fr2_rear_kb', 'fr2_front_spread', 'fr2_front_kb'].forEach(k => delete old[k]);
    loadGlobalsForProject(old); recalc(); const bn = document.getElementById('globals-default-banner');
    const o = { v: G.fr2_rear_spread, S: calcResults.rows[0].Spread || 0, ban: bn ? bn.innerText : '' };
    setProjBand('FR1'); recalc(); const f1 = _buildProjectFields('x', null); setProjBand('FR2'); recalc();
    return { gp: [gp.fr2_rear_spread, gp.fr2_rear_kb, gp.fr2_front_spread], rr: [rr.rear.base_k, rr.rear.spread_dT, rr.front.base_k], back, o, f1: Object.keys(f1.global_params).filter(k => /^fr2_.*(spread|_kb)$/.test(k)) }; });
  ok('選項跟自訂 K 跟著專案存、載入還原；rru_result 帶等效 K 與擴散溫差', D.gp[0] === 'custom' && D.gp[1] === 900 && D.gp[2] === 'off' && D.back[0] === 'custom' && +D.back[1] === 900 && D.back[2] === 900 && D.rr[0] === 900 && D.rr[1] > 0 && !D.rr[2], D);
  ok('舊專案（沒有這幾個 key）→ 不計擴散、不沿用上一個專案、不列入出廠預設提示', D.o.v === 'off' && D.o.S === 0 && !/基座擴散|spread/.test(D.o.ban), D.o);
  ok('FR1 專案存檔不寫這幾個 key', D.f1.length === 0, D.f1);

  console.log('\n[E] 2R、FR1、報告');
  const T = await run({ g: { fr2_rear_spread: 'hp', fr2_front_spread: 'al' }, p2: { CPU: { path2: 'tim', path2Tim: 'Pad' }, UDC: { path2: 'air' } } });
  ok("2R（'tim'、'air'）跟擴散一起算：加總、裕度照樣對得起來", !T.blocked && T.rows.CPU.r2.on && T.rows.UDC.r2.on && Object.values(T.rows).every(r => near(r.mg, r.adt - (r.Tsink - 45), 1e-3) && Math.abs(r.sum) < 1e-6) && T.rows.CPU.S !== 0, T.rows);
  const F1 = await run({ band: 'FR1' }); ok('FR1：看不到這個選項、沒有擴散溫差', !(await vis('fr2_rear_spread')) && !(await vis('fr2-spread-rear')) && Object.values(F1.rows).every(r => r.S === 0));
  await run({ g: { fr2_rear_spread: 'hp', fr2_front_spread: 'al' } });
  const E = await page.evaluate(() => { switchTab(1); renderTab1(); tab1Expanded.clear(); tab1ToggleAllExp(); const a = document.getElementById('tab1').innerText; switchTab(2); renderTab2(); return { a: /基座擴散/.test(a), b: /基座擴散/.test(document.getElementById('tab2').innerText), k: /基座擴散 K 1500/.test(document.getElementById('tab2').innerText) && /基座擴散 K 200/.test(document.getElementById('tab2').innerText) }; });
  ok('詳細分析、視覺化報告都寫出基座擴散與等效 K', E.a && E.b && E.k, E);
  ok('沒有未捕捉的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
