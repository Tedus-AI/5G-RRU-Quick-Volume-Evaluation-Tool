/*
 * FR1 的基座擴散（spread.js＋fr1Spread）—— headless 驗證（純數學在 spread.unit.test.js；3D 在 fr1-spread-3d.test.js）
 * ---------------------------------------------------------------------------
 * 使用者定義（2026-12）：跟 FR2 同一套算法、同一組選項、預設不計；FR1 兩點不同 —— 比平均冷的元件當平均算（只會讓鰭片變高）、
 * 沒在 3D 擺過的位置照 3D 的預設排法。
 *   [A] 不計＝原本的結果（BASELINE_URL＝改之前的版本 → 隨機參數逐位元比對）
 *   [B] 選了：K 越高越小、只會變高、熱平衡與溫度鏈對得起來、跟解出來的基座一致
 *   [C] 熱源位置：每一路正中間、同高的沿長度錯開、3D 擺過的照擺、濾波器均勻、禁長區域左右不反
 *   [D] 側欄：提醒、自訂 K 擋計算、FR2 看不到
 *   [E] 敏感度分析「固定這顆散熱器」、流阻比掃描
 *   [F] 存檔、還原、舊專案、rru_result；報告與 PDF 文字
 *   python3 -m http.server 8123 &  ；  node tests/fr1-spread.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '', OLD = process.env.BASELINE_URL || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 1200) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6) * Math.max(1, Math.abs(b));

async function open(browser, url) {
  const page = await browser.newPage({ viewport: { width: 1536, height: 900 } }), root = url.replace(/index\.html$/, '');
  await page.route('**', r => r.request().url().startsWith(root) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = () => {}; window.confirm = () => true;
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(url, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows && calcResults.rows.length > 0);
  await page.evaluate(() => {
    ['rf', 'digital', 'pwr'].forEach(c => components[c].forEach((x, i) => { x._cid = c + i; }));
    window.C0 = JSON.stringify(components);
    window.withC = f => { const c = JSON.parse(C0); if (f) f(c, n => [...c.rf, ...c.digital, ...c.pwr].find(x => x.Component === n)); return c; };
    window.PA = t => withC((c, q) => { q('Final PA')['Limit(C)'] = t; });          // PA 限溫壓低 → PA 變成瓶頸
    window.brief = R => ({ st: vrState(R), FH: R.Fin_Height, V: R.Volume_L, bn: R.Bottleneck_Name, adt: R.Min_dT_Allowed, sp: Object.fromEntries(R.rows.map(r => [r.Component, r.Spread])) });
  });
  return { page, errors };
}

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const { page, errors } = await open(browser, BASE), ev = (f, a) => page.evaluate(f, a);

  console.log('\n[A] 不計擴散＝原本的結果');
  const A = await ev(() => { const R = computeAll(G, components), Q = computeAll({ ...G, base_spread: undefined }, components), s = r => JSON.stringify([r.Volume_L, r.Fin_Height, r.rows.map(x => [x.Tj, x.Tc, x.Allowed_dT])]);
    return { v: document.getElementById('base_spread').value, same: s(R) === s(Q), sp: R.rows.some(r => r.Spread != null), seg: R.rows.some(r => tempBudget(r, R, G).segs.some(q => q.key === 'sp' && q.v)) }; });
  ok('預設「不計擴散」；沒有這個 key 的專案結果相同；沒有任何擴散溫差', A.v === 'off' && A.same && !A.sp && !A.seg, A);
  if (OLD) {
    const B = await open(browser, OLD);
    const rnd = () => { let s = 20261223; const r = () => (s = (s * 16807) % 2147483647) / 2147483647, pick = a => a[Math.floor(r() * a.length)], out = [];
      for (let i = 0; i < 200; i++) {
        const g = { ...G, h_model: 'emp', T_amb: 35 + r() * 20, Margin: 1 + r() * .4, L_pcb: 250 + r() * 300, W_pcb: 180 + r() * 250, t_base: 4 + r() * 8, Gap: 5 + r() * 12, Fin_t: .8 + r() * 1.5, fin_tech_selector_v2: pick(['Embedded Fin (0.95)', 'Die-casting Fin (0.90)']),
          fin_ko: r() < .4 ? [{ at: pick(['bottom', 'left', 'corners']), d: 20 + r() * 40, s: 30 + r() * 60 }] : [], fin_ko_pct: r() < .3 ? r() * 15 : 0 };
        const c = withC((c, q) => { ['Final PA', 'CPU (FPGA)', 'Power Mod'].forEach(n => { q(n)['Power(W)'] *= .5 + r(); q(n)['Limit(C)'] += (r() - .5) * 30; }); });
        const R = computeAll(g, c); out.push(JSON.stringify([R.Volume_L, R.total_weight_kg, R.Fin_Height, R.Fin_Count, R.h_value, R.eff, R.drc_msg, R.rows.map(x => [x.Tj, x.Tc, x.Allowed_dT, x.Tj_Margin])]));
      } return out; };
    const a = await ev(rnd), b = await B.page.evaluate(rnd), diff = a.map((x, i) => x === b[i] ? -1 : i).filter(i => i >= 0);
    ok('200 組隨機參數跟改之前的版本逐位元相同', a.length === 200 && diff.length === 0 && new Set(a).size > 190, [diff.length, diff.length && [a[diff[0]], b[diff[0]]]]);
    await B.page.close();
  } else console.log('  （沒給 BASELINE_URL → 跳過跟舊版的逐位元比對）');

  console.log('\n[B] 選了基座擴散');
  const B = await ev(() => { const o = {}; const go = (k, c, x) => brief(computeAll({ ...G, base_spread: k, ...x }, c || components));
    ['off', 'dc', 'al', 'hp'].forEach(k => { o[k] = go(k); o['pa_' + k] = go(k, PA(178)); }); o.cu = go('custom', PA(178), { base_kb: 200 }); o.thick = go('al', PA(178), { t_base: 14 }); return o; });
  console.log('     Final PA 下方：K 96 +' + B.dc.sp['Final PA'].toFixed(1) + '／K 200 +' + B.al.sp['Final PA'].toFixed(1) + '／K 1500 +' + B.hp.sp['Final PA'].toFixed(1) + ' °C；PA 限溫 178：鰭片 ' + [B.pa_off, B.pa_hp, B.pa_al, B.pa_dc].map(q => q.FH.toFixed(1)).join('／') + ' mm（不計／1500／200／96）');
  ok('PA 下方比平均熱；K 越高越小', B.dc.sp['Final PA'] > B.al.sp['Final PA'] && B.al.sp['Final PA'] > 5 && B.hp.sp['Final PA'] < 5, [B.dc.sp, B.al.sp, B.hp.sp]);
  ok('瓶頸是 CPU、它的位置不熱 → 鋁板 K 200 時鰭片高不變', B.al.bn === 'CPU (FPGA)' && B.al.sp['CPU (FPGA)'] === 0 && B.al.FH === B.off.FH, [B.al, B.off.FH]);
  ok('瓶頸換成 PA 時鰭片變高，K 越低越高', B.pa_off.FH < B.pa_hp.FH && B.pa_hp.FH < B.pa_al.FH && B.pa_al.FH < B.pa_dc.FH && B.pa_al.bn === 'Final PA', [B.pa_off.FH, B.pa_hp.FH, B.pa_al.FH, B.pa_dc.FH]);
  ok('比平均冷的元件當平均算（≥ 0）：任何選項都不會比「不計」矮', ['dc', 'al', 'hp'].every(k => Object.values(B[k].sp).every(v => v == null || v >= 0) && B[k].FH >= B.off.FH - 1e-9 && B['pa_' + k].FH >= B.pa_off.FH));
  ok('自訂 K 200＝鋁板那一項；基座變厚 → 擴散變小', near(B.cu.FH, B.pa_al.FH, 1e-9) && B.thick.sp['Final PA'] < B.pa_al.sp['Final PA'] * 0.8, [B.cu.FH, B.pa_al.FH, B.thick.sp['Final PA']]);
  const K = await ev(() => { const out = [];
    for (const [n, g, c] of [['Embedded', {}, PA(185)], ['Die-casting', { fin_tech_selector_v2: 'Die-casting Fin (0.90)', Fin_t: 1.5, Gap: 13 }, PA(200)], ['平行板', { h_model: 'plate' }, PA(185)], ['安全係數 1.2', { Margin: 1.2 }, PA(200)], ['禁長區域', { fin_ko: [{ at: 'bottom', d: 40 }], fin_ko_pct: 5 }, PA(190)]]) {
      const p = { ...G, base_spread: 'al', ...g }, R = computeAll(p, c), H = fr1HeatSrc(R.rows, p), TW = R.rows.reduce((s, r) => s + (r.Total_W > 0 ? r.Total_W : 0), 0), k = fr1SinkAt(p, R.Fin_Height, TW), f = fr1SpreadAt(p, 200, R.Fin_Height, TW, H.src);
      const i = R.rows.findIndex(r => r.Component === 'Final PA'), s = Math.max(...H.src.map((q, j) => q.i === i ? f.s[j] : -99)), heat = H.src.reduce((a, q) => a + q.q, 0);
      out.push({ n, st: vrState(R), why: R.drc_msg, bal: k.G * R.Min_dT_Allowed / R.Total_Power, s, S: R.rows[i].Spread, heat, TW,
        chain: Math.max(...R.rows.map(r => Math.abs(r.Tj_Margin - (r.Allowed_dT - (R.T_hsk_base - p.T_amb))))), sum: Math.max(...R.rows.map(r => { const b = tempBudget(r, R, p); return Math.abs(b.segs.reduce((a, q) => a + q.v, 0) - (r.T_ref - p.T_amb)); })), ch: R.rows[i].SpreadCh });
    } return out; });
  ok('熱平衡：h·η·A × 允許溫升 ＝ 熱負載 × 安全係數（五種設定誤差 < 0.3%）', K.every(q => q.st === 'ok' && Math.abs(q.bal - 1) < 3e-3), K.map(q => [q.n, q.st, q.why, q.bal]));
  ok('擴散溫差＝這顆散熱器的基座解出來的那一個（誤差 < 0.1 °C）；熱源加總＝總熱耗', K.every(q => Math.abs(q.s - q.S) < 0.1 && near(q.heat, q.TW, 1e-9)), K.map(q => [q.n, q.s, q.S, q.heat, q.TW]));
  ok('裕度＝允許溫升 − 散熱器溫升；溫升組成加總＝判定溫度 − 環溫；一列取最熱的那一顆', K.every(q => q.chain < 1e-9 && q.sum < 1e-9 && q.ch.length === 4 && near(Math.max(...q.ch), q.S, 1e-12)), K.map(q => [q.n, q.chain, q.sum]));
  const N = await ev(() => { const a = computeAll({ ...G, base_spread: 'dc' }, PA(150)), b = computeAll({ ...G, base_spread: 'dc' }, PA(120)); return { a: [vrState(a), a.drc_msg], b: [vrState(b), vrStateNote ? (vrStateNote(b, G) || {}).text : ''] }; });
  ok('擴散吃光允許溫升 → 說得出原因，不列出離譜的鰭片高', N.a[0] !== 'ok' && /基座擴散/.test(N.a[1]) && N.b[0] === 'nosol', N);

  console.log('\n[C] 熱源位置');
  const P = await ev(() => { const g = { ...G, base_spread: 'al' }, of = (n, c, x) => { const R = computeAllFr1({ ...g, ...x }, c || components, null), i = R.rows.findIndex(r => r.Component === n); return fr1HeatSrc(R.rows, { ...g, ...x }).src.filter(s => s.i === i); };
    const L0 = layout3d, o = { pa: of('Final PA'), cr: of('Circulator'), fil: of('Cavity Filter'), all: fr1HeatSrc(computeAllFr1(g, components, null).rows, g) };
    const run = (c, x) => brief(computeAll({ ...g, ...x }, c || PA(185)));
    layout3d = { posW: { rf0: [100, 120, 140, 160] } }; o.near = run(); o.nearPos = of('Final PA').map(s => s.z); layout3d = { posL: { rf0: [250, 250, 250, 40] } }; o.posL = of('Final PA').map(s => s.x); layout3d = L0; o.base = run();
    const pa = components.rf[0]; o.id = pa.Component;
    // 只有一顆熱源在左邊：左邊沒有鰭片比右邊沒有鰭片熱（FR1 的 z 跟禁長區域同一面看，不反）
    const one = withC((c, q) => { c.rf = [q('Final PA')]; c.rf[0].Qty = 1; c.digital = []; c.pwr = []; c.rf[0]['Limit(C)'] = 200; }); layout3d = { posW: { rf0: [30] } };
    o.koL = run(one, { fin_ko: [{ at: 'left', d: 90 }] }); o.koR = run(one, { fin_ko: [{ at: 'right', d: 90 }] }); layout3d = L0;
    const noPad = withC((c, q) => { q('Power Mod').Pad_L = 0; q('Power Mod').Pad_W = 0; }); o.uni = fr1HeatSrc(computeAllFr1(g, noPad, null).rows, g).uni;
    o.G = [G.Left, G.W_pcb, G.Btm, G.Coin_L_Setting, G.Coin_W_Setting]; return o; });
  const lane = P.G[1] / 4;
  ok('每一路一顆的 PA 在那一路正中間、大小＝銅塊底板', P.pa.length === 4 && P.pa.every((s, i) => near(s.z, P.G[0] + lane * (i + .5), 1e-9) && s.l === P.G[3] && s.w === P.G[4]), P.pa);
  ok('環形器跟 PA 同高 → 沿長度錯開、不重疊', P.cr.every((s, i) => Math.abs(s.x - P.pa[i].x) >= (s.l + P.pa[i].l) / 2), P.cr.concat(P.pa));
  ok('腔體濾波器＝整片均勻、不當熱點；還沒擺過的（CPU、Power Mod…）列出來，PA 不列', P.fil.length === 0 && P.all.src.some(s => s.i === -1) && P.all.loose.includes('CPU (FPGA)') && !P.all.loose.includes('Final PA') && !P.all.loose.includes('SFP'), P.all.loose);
  ok('3D 把四顆 PA 擺在一起 → 更熱、鰭片更高；機構圖的長度位置也用', P.near.sp['Final PA'] > P.base.sp['Final PA'] + 3 && P.near.FH > P.base.FH && P.nearPos[0] === P.G[0] + 100 && P.posL[3] === P.G[2] + 40, [P.near.sp['Final PA'], P.base.sp['Final PA'], P.nearPos, P.posL]);
  ok('熱源在左邊：左邊沒有鰭片比右邊沒有鰭片熱（左右沒有反）', P.koL.sp['Final PA'] > P.koR.sp['Final PA'] + 0.5, [P.koL.sp, P.koR.sp]);
  ok('沒有接觸面尺寸的元件：熱當作整片均勻、記下來', P.uni.length === 1 && P.uni[0] === 'Power Mod', P.uni);

  console.log('\n[D] 側欄');
  const vis = id => ev(id => { const e = document.getElementById(id); return !!e && e.getClientRects().length > 0; }, id), rd = () => ev(() => { const e = document.getElementById('base-spread-read'); return { t: e.innerText.trim(), tip: e.title, warn: !!e.querySelector('.is-warn') }; });
  const set = (o, c) => ev(([o, c]) => { if (c) Object.assign(components, c === 'pa' ? PA(185) : withC()); Object.entries(o).forEach(([k, v]) => { document.getElementById(k).value = v; }); recalc(); return { blocked: calcResults.blocked, bad: (calcResults.badGlobals || []).map(b => b.key), FH: calcResults.Fin_Height }; }, [o, c]);
  await set({ base_spread: 'off' }, 'std'); const d0 = await rd(); await set({}, 'pa'); const d1 = await rd();
  ok('不計擴散：差不多時不囉嗦；鰭片會差很多時才琥珀色提醒，tooltip 寫誰決定', d0.t === '' && d1.warn && /鰭片 \+1\d mm/.test(d1.t) && /Final PA/.test(d1.tip), [d0, d1]);
  await set({ base_spread: 'al' }); const d2 = await rd();
  ok('選了：寫出瓶頸下方熱幾度、幾種元件還沒擺位置', /Final PA 下方 \+\d+\.\d °C/.test(d2.t) && /4 種元件/.test(d2.t) && /CPU/.test(d2.tip), d2);
  const hid = !(await vis('base_kb')); const bad = await set({ base_spread: 'custom', base_kb: '' }), sh = await vis('base_kb');
  const mark = await ev(() => document.getElementById('base_kb').classList.contains('sb-bad') && /等效 K/.test(document.getElementById('tab0').innerText + document.body.innerText));
  ok('自訂 K 只在選「自訂」時出現；空白 → 擋計算並標紅', hid && sh && bad.blocked && bad.bad.includes('base_kb') && mark, [hid, sh, bad, mark]);
  await set({ base_kb: 200, base_spread: 'al' });
  const F2 = await ev(() => { setProjBand('FR2'); recalc(); const e = ['base_spread', 'base-spread-read', 'base_kb'].map(i => document.getElementById(i).getClientRects().length); setProjBand('FR1'); recalc(); return e; });
  ok('FR2 專案看不到 FR1 的這一格', F2.every(n => n === 0), F2);
  const over = await ev(() => { const s = document.querySelector('.sidebar'), o = s.style.cssText; const r = ['200', '227'].map(w => { s.style.width = w + 'px'; s.style.minWidth = w + 'px'; return ['base_spread', 'base-spread-read'].map(i => { const e = document.getElementById(i); return e.getBoundingClientRect().right <= s.getBoundingClientRect().right + .5 && e.scrollWidth <= e.clientWidth + 1; }); }); s.style.cssText = o; return r; });
  ok('側欄 200／227 px 都不超出', over.flat().every(Boolean), over);

  console.log('\n[E] 敏感度分析');
  const E = await ev(() => { const g = { ...G, base_spread: 'al', Margin: 1.1 }, c = PA(185), R = computeAll(g, c), t = performance.now(), d = saData(R, g, c), ms = performance.now() - t, b = saFixedEval(g, c, d.fx);
    const hot = R.rows.filter(r => r.Total_W > 0), TW = hot.reduce((s, r) => s + r.Total_W, 0), i = R.rows.findIndex(r => r.Component === 'Final PA');
    const s = 1.2, e = saFixedEval(g, saScale(c, s), d.fx), H = fr1HeatSrc(computeAllFr1(g, saScale(c, s), null).rows, g), f = fr1SpreadAt(g, 200, R.Fin_Height, TW * s, H.src), sp = Math.max(...H.src.map((q, j) => q.i === i ? f.s[j] : -99));
    const pa = hot.findIndex(r => r.Component === 'Final PA'), r = R.rows[i], want = 185 - (g.T_amb + (R.T_hsk_base - g.T_amb) * s + r['Height(mm)'] * g.Slope + sp + r['Power(W)'] * s * (r.R_int + r.R_TIM + r.R_jc));
    const z = saFixedEval(g, saScale(c, d.hr.sMax), d.fx).min.margin;
    return { ms, same: Math.max(...b.list.map((q, k) => Math.abs(q.margin - hot[k].Tj_Margin))), got: e.list[pa].margin, want, z, dT: d.hr.dT, min: b.min.margin, alt: d.alt.step, n: d.gap.pts.length, st: d.st }; });
  console.log('     整頁計算 ' + E.ms.toFixed(0) + ' ms');
  ok('固定這顆散熱器：目前工況＝元件表的裕度；熱耗 ×1.2 ＝ 直接解同一片基座（誤差 < 0.05 °C）', E.same < 1e-9 && Math.abs(E.got - E.want) < 0.05, E);
  ok('整頁（含機殼加寬試算）3 秒內算完', E.ms < 3000, E.ms);
  ok('熱耗上限那一點裕度剛好 0；環溫照舊 1:1', Math.abs(E.z) < 1e-6 && near(E.dT, E.min, 1e-9), E);

  console.log('\n[F] 存檔與報告');
  const S = await ev(() => { Object.assign(components, PA(185)); document.getElementById('base_spread').value = 'custom'; document.getElementById('base_kb').value = 150; recalc();
    const f = _buildProjectFields('x', null), gp = f.global_params, rr = f.rru_result, FH = calcResults.Fin_Height; const old = JSON.parse(JSON.stringify(gp)); delete old.base_spread; delete old.base_kb;
    loadGlobalsForProject(old); recalc(); const bn = document.getElementById('globals-default-banner'), o = { v: G.base_spread, el: document.getElementById('base_spread').value, S: calcResults.rows[0].Spread, ban: bn ? bn.innerText : '', rr: _buildProjectFields('x', null).rru_result.base_k };
    loadGlobalsForProject(gp); recalc(); return { gp: [gp.base_spread, gp.base_kb], rr: [rr.base_k, rr.spread_dT], back: [G.base_spread, G.base_kb, document.getElementById('base_kb').value, calcResults.Fin_Height === FH], o }; });
  ok('選項跟著專案存、載入還原；rru_result 帶等效 K 與擴散溫差', S.gp[0] === 'custom' && S.gp[1] === 150 && S.rr[0] === 150 && S.rr[1] > 5 && S.back[0] === 'custom' && S.back[1] === 150 && +S.back[2] === 150 && S.back[3], S);
  ok('舊專案 → 不計擴散、不沿用上一個專案、不列入出廠預設提示', S.o.v === 'off' && S.o.el === 'off' && S.o.S == null && S.o.rr === null && !/基座擴散|等效 K/.test(S.o.ban), S.o);
  const T = await ev(async () => { switchTab(1); renderTab1(); tab1Expanded.clear(); tab1ToggleAllExp(); const a = document.getElementById('tab1').innerText; switchTab(2); renderTab2(); const b = document.getElementById('tab2').innerText;
    const step = vrSteps(calcResults, G)[1]; return { a: (a.match(/基座擴散 \+[^；]*；允許溫升已扣掉/g) || []).length, cold: /當平均算/.test(a), b: /− 基座擴散 \d/.test(b), tip: step.tip, f: step.f }; });
  ok('詳細分析每列說明、視覺化報告第 ② 步都寫出基座擴散', T.a >= 1 && T.cold && T.b && /等效 K 150/.test(T.tip), T);
  const D = await ev(async () => { ensurePdfmake = async () => {}; loadCJKFont = async () => true; window.pdfMake = { createPdf: dd => ({ download() { window.__dd = dd; } }) }; await generatePDFReport(); const t = JSON.stringify(window.__dd.content); return { row: /Base Spread/.test(t) && /K 150 W/.test(t), step: /基座擴散 \d/.test(t), seg: /基座擴散/.test(t) }; });
  ok('PDF：參數表與允許溫升那一步都有基座擴散', D.row && D.step && D.seg, D);
  ok('沒有未捕捉的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
