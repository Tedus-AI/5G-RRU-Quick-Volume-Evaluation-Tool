/*
 * h 公式選項（global_params.h_model：經驗式／平行板）—— headless 驗證
 * ---------------------------------------------------------------------------
 * 使用者決定（2026-12）：考慮鰭片長度與溫升的 h 公式做成「選項」，預設維持現在的，兩個結果並排看、再用 CFD 定案。
 *   [A] 預設＝經驗式：結果跟沒有這個選項時一樣（BASELINE_URL＝改之前的版本 → 逐位元比對）；舊專案沒有 key → 經驗式、不提示、不算未存修改
 *   [B] 平行板：校正點跟經驗式一樣；機殼長、溫升低、air gap 小 → 鰭片變高；A·h·η·ΔT ＝ 熱負載；不套 h_conv < 4 的 DRC（窄間距已經算在 h 裡）
 *   [C] 並排：側欄小表、視覺化報告的表＝兩個公式各自的 computeAll；差很多才提醒；另一個做不出來也寫得出來
 *   [D] 畫面上的 h（側欄卡片、第 3 步、3D）＝計算用的那一個
 *   [E] 敏感度分析：① 虛線＝另一個公式；② ③「固定這顆散熱器」用平行板時溫升一起解
 *   [F] FR2 兩面、基座擴散（鰭片高給定時的溫升要反推）
 *   [G] 存檔、還原、rru_result、換專案不沿用、兩邊都改 → 衝突視窗
 *   [H] PDF 同一張表
 *
 *   python3 -m http.server 8123 &  ；  node tests/h-model.test.js      （BASELINE_URL 選用）
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '/opt/pw-browsers/chromium', OLD = process.env.BASELINE_URL || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 900) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= e;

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
/* 300 組隨機參數（FR1／FR2 各半）的 computeAll，排除隨機的 _cid 與新欄位 h_ctx、Fin_t／Gap（結果裡的鰭尖值） */
const SWEEP = () => {
  const res = []; let seed = 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  const G0 = JSON.parse(JSON.stringify(G)), strip = R => JSON.stringify(R, (k, v) => ['_cid', 'h_ctx', 'Fin_t', 'Gap', 'fin_t', 'gap'].includes(k) ? undefined : v);
  for (const band of [undefined, 'FR2']) {
    setProjBand(band); setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 });
    for (let i = 0; i < 150; i++) {
      const g = JSON.parse(JSON.stringify(G0)); g.T_amb = 25 + rnd() * 35; g.Margin = 1 + rnd() * .4; g.Gap = 5 + rnd() * 13; g.L_pcb = 250 + rnd() * 300; g.W_pcb = 200 + rnd() * 250;
      g.fin_tech_selector_v2 = rnd() < .5 ? 'Embedded Fin (0.95)' : 'Die-casting Fin (0.90)'; g.fr2_rear_gap = 5 + rnd() * 13; g.fr2_front_gap = 5 + rnd() * 13; g.fr2_rear_margin = 1 + rnd() * .4;
      const c = JSON.parse(JSON.stringify(components)); for (const k in c) c[k].forEach(x => { x['Power(W)'] = (x['Power(W)'] || 0) * (.5 + rnd()); });
      res.push(strip(computeAll(g, c)));
    }
  }
  setProjBand(undefined); recalc(); return res;
};

(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const { page, errors } = await open(browser, BASE);

  console.log('\n[A] 預設＝經驗式');
  const a = await page.evaluate(() => ({ v: document.getElementById('h_model').value, g: G.h_model, ctx: calcResults.h_ctx, FH: calcResults.Fin_Height, opts: [...document.getElementById('h_model').options].map(o => o.value) }));
  ok('出廠預設是經驗式、兩個選項', a.v === 'emp' && a.g === 'emp' && !a.ctx && a.opts.join() === 'emp,plate', a);
  if (OLD) {
    const B = await open(browser, OLD), x = await page.evaluate(SWEEP), y = await B.page.evaluate(SWEEP);
    ok('300 組隨機參數（FR1＋FR2）跟改之前的版本逐位元相同', x.length === 300 && x.every((v, i) => v === y[i]), x.findIndex((v, i) => v !== y[i])); await B.page.close();
  } else console.log('  （沒給 BASELINE_URL → 跳過跟舊版的比對）');

  console.log('\n[B] 平行板的 h');
  const b = await page.evaluate(() => {
    const run = (g, m) => computeAll({ ...G, ...g, h_model: m }, components), fh = (g, m) => { const R = run(g, m); return { FH: R.Fin_Height, drc: R.drc_msg, h: R.h_conv, V: R.Volume_L }; }, two = g => [fh(g, 'emp'), fh(g, 'plate')];
    let worst = 0, n = 0;
    for (const tech of ['Embedded Fin (0.95)', 'Die-casting Fin (0.90)']) for (const Gap of [6, 8, 11.6, 15, 20]) for (const T_amb of [30, 45, 55]) for (const [L_pcb, W_pcb] of [[320, 256], [480, 385]]) for (const Margin of [1, 1.3]) {
      const p = { ...G, fin_tech_selector_v2: tech, Gap, T_amb, L_pcb, W_pcb, Margin, h_model: 'plate' }, R = computeAll(p, components); if (R.drc_failed || !(R.Fin_Height > 0)) continue;
      const fe = finEffective(p), dT = R.Min_dT_Allowed / Margin, S = fe.isDC ? (Gap + R.G_root) / 2 : Gap, t = fe.isDC ? (p.Fin_t + R.T_root) / 2 : p.Fin_t;
      const h = plateHconv(S, R.L_hsk, dT, T_amb) + 2.4 * Math.min(1, Math.sqrt(Gap / 10)), A = (R.L_hsk * R.W_hsk + 2 * R.Fin_Count * R.L_hsk * R.Fin_Height) / 1e6;
      n++; worst = Math.max(worst, Math.abs(h * A * calcEtaFin(R.Fin_Height, t, h, fe.k_fin) * fe.eta_process * dT / (R.Total_Power / Margin) - 1));
    }
    const lim = plateHconv(60, 339, 40, 45);   // 間距很寬 → 孤立平板，跟間距無關
    return { cal: two({ T_amb: 50 }), g6: two({ Gap: 6 }), g5: two({ Gap: 5 }), long: two({ L_pcb: 481, W_pcb: 369 }), hot: two({ T_amb: 60 }), wide: two({ Gap: 15 }), worst, n,
      hL: [339, 500].map(L => plateHconv(11.6, L, 40, 45)), hT: [15, 40].map(d => plateHconv(11.6, 339, d, 45)), iso: [lim, plateHconv(90, 339, 40, 45)], ctx: run({}, 'plate').h_ctx };
  });
  ok('校正點（339 mm、gap 11.6、環溫 50）兩個公式的鰭片高一樣（差 < 0.5 mm）', near(b.cal[0].FH, b.cal[1].FH, 0.5), b.cal);
  ok('air gap 6 mm：平行板要的鰭片高很多（經驗式 38、平行板 66）', near(b.g6[0].FH, 38.2, 1) && near(b.g6[1].FH, 66, 1.5) && !b.g6[1].drc, b.g6);
  ok('機殼變長、溫升變低 → 平行板的 h 變小；寬間距 → 收斂到孤立平板（跟間距無關）', b.hL[1] < b.hL[0] && b.hT[0] < b.hT[1] && near(b.iso[0], b.iso[1], 0.01), [b.hL, b.hT, b.iso]);
  ok('寬間距（15 mm）平行板反而比較矮', b.wide[1].FH < b.wide[0].FH, b.wide);
  ok('A × h × η × ΔT ＝ 熱負載（含安全係數、Die-casting 用平均間隙），誤差 < 0.1%', b.n >= 60 && b.worst < 1e-3, [b.n, b.worst]);
  ok('溫升取實際功耗下的散熱器溫升、鰭片長取整機長', near(b.ctx.L, 339, 1e-9) && b.ctx.dT > 40, b.ctx);
  ok('h_conv < 4 不擋平行板（太窄由鰭片高、流阻比擋）', b.g6[1].h < 4 && !b.g6[1].drc && /Choked/.test(b.g5[1].drc), [b.g6[1], b.g5[1]]);

  console.log('\n[C] 兩個結果並排');
  const cmp = () => page.evaluate(() => {
    const f = m => computeAll({ ...G, h_model: m }, components), s = [...document.querySelectorAll('#h-cmp tbody tr')].map(r => ({ cur: r.classList.contains('cur'), t: [...r.children].map(c => c.textContent) }));
    switchTab(2); const v = [...document.querySelectorAll('#vr-hcmp tbody tr')].map(r => ({ cur: r.classList.contains('cur'), t: [...r.children].map(c => c.textContent) }));
    const e = f('emp'), p = f('plate');
    return { s, v, e: [e.Fin_Height, e.Volume_L, e.h_value], p: [p.Fin_Height, p.Volume_L, p.h_value], warn: (document.querySelector('#h-cmp .is-warn') || {}).textContent || '', note: (document.querySelector('#vr-hcmp .vr-hcmp-n') || {}).textContent || '', noteWarn: !!document.querySelector('#vr-hcmp .vr-hcmp-n.is-warn'), dirty: projectIsDirty() };
  });
  const c0 = await cmp();
  ok('側欄：經驗式、平行板兩列，數字＝各自重算的鰭片高與體積；目前用的那一列標出來', c0.s.length === 2 && c0.s[0].cur && !c0.s[1].cur && c0.s[0].t[1] === c0.e[0].toFixed(1) && c0.s[1].t[1] === c0.p[0].toFixed(1) && c0.s[1].t[2] === c0.p[1].toFixed(1), c0);
  ok('視覺化報告：同一組（h、鰭片高、流阻比、體積），「目前」標在經驗式', c0.v.length === 2 && /目前/.test(c0.v[0].t[0]) && c0.v[1].t[1] === c0.p[2].toFixed(2) && c0.v[1].t[2] === c0.p[0].toFixed(1) && c0.v[1].t[4] === c0.p[1].toFixed(2), c0.v);
  ok('校正點附近：不提醒，寫「選哪個都差不多」', !c0.warn && !c0.noteWarn && /選哪個都差不多/.test(c0.note), c0);
  await page.evaluate(() => setV('Gap', 7)); const c1 = await cmp();
  ok('air gap 7 mm：側欄與報告都提醒差多少、要用 CFD 確認', /鰭片高差 17 mm/.test(c1.warn) && c1.noteWarn && /高 16\.\d mm（4\d%）/.test(c1.note) && /339 mm、air gap 11\.6 mm/.test(c1.note), [c1.warn, c1.note]);
  await page.evaluate(() => setV('h_model', 'plate')); const c2 = await cmp();
  ok('選平行板：整機結果換成平行板、對照表數字不變、「目前」換邊', c2.v[1].cur && !c2.v[0].cur && c2.s.map(x => x.t.join()).join() === c1.s.map(x => x.t.join()).join() && near(+c2.s[1].t[1], c2.p[0], 0.06), [c1.s, c2.s]);
  ok('只有一個公式做得出來 → 寫原因', await page.evaluate(() => { setV('Gap', 5); const td = document.querySelector('#h-cmp td.na'), r = { t: td && td.textContent, why: td && td.title, w: document.querySelector('#h-cmp .is-warn').textContent, n: document.querySelector('#vr-hcmp').textContent }; setV('Gap', 7); return r.t === '做不出來' && /流阻比/.test(r.why) && /只有一個公式做得出來/.test(r.w) && /只有經驗式做得出來/.test(r.n); }));
  ok('擋下計算、沒有發熱元件 → 對照表收起來、h 寫 --', await page.evaluate(() => { const g = document.getElementById('T_amb').value; setV('T_amb', ''); const r = [document.getElementById('h-cmp').innerHTML, document.getElementById('h-val').textContent]; setV('T_amb', g); return r[0] === '' && r[1] === '--' && document.getElementById('h-val').textContent !== '--'; }));

  console.log('\n[D] 畫面上的 h ＝計算用的 h');
  const d = await page.evaluate(() => { const R = calcResults, s = vrSteps(R, G)[2]; return { h: R.h_value, card: document.getElementById('h-val').textContent, tip: document.getElementById('h-display').title, step: s.note, stip: s.tip, d3: build3dData().r.h, low: document.getElementById('h-val').classList.contains('is-low'), conv: R.h_conv }; });
  ok('側欄卡片、第 3 步、3D 都是同一個 h', d.card === d.h.toFixed(2) && d.step.includes(d.h.toFixed(2)) && near(d.d3, d.h, 1e-9), d);
  ok('tooltip 寫出用哪個公式、鰭片長與溫升', /平行板.*339 mm.*溫升 46\.\d °C/.test(d.tip) && /平行板/.test(d.stip), [d.tip, d.stip]);
  ok('平行板的 h_conv < 4 不標成偏低', d.conv < 4 && !d.low, d);

  console.log('\n[E] 敏感度分析');
  const e = await page.evaluate(() => {
    const D = saData(calcResults, G, components), fig = saGapFig(D), al = fig.data.find(t => /換成經驗式的 h/.test(t.name || '')), x = 9, i = D.alt.pts.findIndex(p => p.x === x);
    const R = calcResults, hot = R.rows.filter(r => r.Total_W > 0), e0 = saFixedEval(G, components, D.fx), cap = saFixedEval({ ...G, T_amb: G.T_amb + D.hr.dT }, components, D.fx), pw = saFixedEval(G, saScale(components, D.hr.sMax), D.fx);
    setV('Margin', 1.2); const D2 = saData(calcResults, G, components), cap2 = saFixedEval({ ...G, T_amb: G.T_amb + D2.hr.dT }, components, D2.fx), pw2 = saFixedEval(G, saScale(components, D2.hr.sMax), D2.fx), s11 = saFixedEval(G, saScale(components, 1.1), D2.fx), b2 = D2.hr.base, sum = saSumNote(D2, G).text;
    setV('Margin', 1); renderTab4(true); const txt = document.getElementById('sa-body').textContent;
    return { k: D.alt.k, V: D.alt.pts[i].V, V0: computeAll({ ...G, Gap: x, h_model: 'emp' }, components).Volume_L, dash: al && al.line.dash, y: al && al.y[i], same: Math.max(...hot.map((r, j) => Math.abs(r.Tj_Margin - e0.list[j].margin))), dT: D.hr.dT, cap: cap.min.margin, pw: pw.min.margin,
      dT2: D2.hr.dT, m2: b2.min.margin, cap2: cap2.min.margin, pw2: Math.min(...pw2.list.map(q => q.margin)), P2: D2.hr.Pmax / b2.TW, ratio: (s11.THB - G.T_amb) / (b2.THB - G.T_amb), sum, best: [D.gap.best && D.gap.best.x, D.alt.best && D.alt.best.x], txt };
  });
  ok('① 虛線＝經驗式在每個 air gap 重新設計的體積（目前用平行板）', e.k === 'emp' && near(e.V, e.V0, 1e-9) && near(e.y, e.V0, 1e-9) && e.dash === 'dash', e);
  ok('體積最小的 air gap：經驗式 6 mm、平行板約 10 mm，答案都寫出來', e.best[1] <= 6.5 && e.best[0] >= 9 && /換成經驗式的 h：目前這個/.test(e.txt), e.best);
  ok('固定散熱器：目前工況的裕度＝詳細分析的裕度', e.same < 0.02, e.same);
  ok('環溫上限、熱耗上限代回去 → 最小裕度剛好 0（安全係數 1.0 與 1.2）', [e.cap, e.pw, e.cap2, e.pw2].every(v => near(v, 0, 0.02)) && e.dT2 > 5 && e.P2 > 1.1, e);
  ok('熱耗 ×1.1 → 散熱器溫升不到 ×1.1（溫升越高 h 越好）', e.ratio > 1.03 && e.ratio < 1.095, e.ratio);
  ok('說明文字跟著公式：不再寫「h 跟溫差無關」「1:1」、寫「約 −1 °C」「最小的在中間」', !/跟溫差無關|1:1/.test(e.txt) && /裕度約 −1 °C/.test(e.txt) && /體積最小的在中間/.test(e.txt) && /裕度約 −1 °C/.test(e.sum), e.sum);
  const e2 = await page.evaluate(() => { setV('h_model', 'emp'); renderTab4(true); return document.getElementById('sa-body').textContent; });
  ok('換回經驗式 → 說明照舊、虛線換成平行板', /經驗式的 h 跟溫差無關/.test(e2) && /換成平行板的 h/.test(e2));

  console.log('\n[F] FR2');
  const f = await page.evaluate(() => {
    const keep = JSON.stringify(components); setProjBand('FR2'); setProjPcbThickness({ RF: 2, Digital: 2, PWR: 2 });
    const C = (o) => Object.assign({ 'Limit(C)': 95, Limit_Ref: 'Tc', R_jc: 1, Board_Type: 'IC top', Pad_L: 20, Pad_W: 20, TIM_Type: 'Putty', 'Height(mm)': 150 }, o);
    components.rf = [C({ _cid: 'bf', Component: 'BF IC', Type: 'BFIC', Qty: 32, 'Power(W)': 9, Pad_L: 11, Pad_W: 7 })]; components.digital = [C({ _cid: 'cpu', Component: 'CPU', Type: 'CPU', Qty: 2, 'Power(W)': 45, Pad_L: 30, Pad_W: 30 })]; components.pwr = [];
    Object.entries({ fr2_rf_L: 440, fr2_rf_W: 390, fr2_dg_L: 160, fr2_dg_W: 200, h_model: 'plate', Gap: 11.6 }).forEach(([k, v]) => { document.getElementById(k).value = v; }); recalc();
    const pick = () => { const R = calcResults; return { st: vrState(R), why: R.badGlobals || R.drc_msg, s: R.fr2 && ['rear', 'front'].map(k => { const q = R.fr2[k], p = fr2SinkP(G, k), at = fr2SinkAt(k, q.Q, q.FH, p, R.fr2.lay); return { FH: q.FH, h: q.h_value, L: q.h_ctx && q.h_ctx.L, dT: q.h_ctx && q.h_ctx.dT, want: q.MDA / p.Margin, at: [at.h_value, at.h_ctx && at.h_ctx.dT], bal: q.h_value * q.eff * q.area_mm2 / 1e6 * q.MDA / q.TP - 1 }; }), L: R.L_hsk }; };
    const pl = pick(), cmpT = document.getElementById('h-cmp').textContent; switchTab(2); const vr = document.querySelector('#vr-hcmp tbody').textContent, emp = computeAll({ ...G, h_model: 'emp' }, components);
    document.getElementById('fr2_rear_spread').value = 'hp'; recalc(); const sp = pick(), alt = saGapAlt(G, components, 'rear');
    const rr = rruDesignResult(G, components); document.getElementById('fr2_rear_spread').value = 'off'; document.getElementById('h_model').value = 'emp'; components = JSON.parse(keep); setProjBand(undefined); recalc();
    return { pl, sp, cmpT, vr, emp: ['rear', 'front'].map(k => emp.fr2[k].FH), step: alt.step, n: alt.pts.length, rr: rr.h_model };
  });
  ok('兩面都用平行板：鰭片長＝整機長、溫升＝各自的（允許溫升 ÷ 安全係數）', f.pl.st === 'ok' && f.pl.s.every(q => near(q.L, f.pl.L, 1e-9) && near(q.dT, q.want, 1e-6)), f.pl);
  ok('長機殼（> 440 mm）：平行板的後殼鰭片比經驗式高', f.pl.s[0].FH > f.emp[0] * 1.1, [f.pl.s[0].FH, f.emp]);
  ok('每一面 A × h × η × ΔT ＝ 那一面的熱負載', f.pl.s.filter(q => q.FH > 0).every(q => Math.abs(q.bal) < 2e-3), f.pl.s);
  ok('鰭片高給定（基座擴散疊代用）→ 反推的溫升、h 跟設計一致', f.pl.s.concat(f.sp.s).filter(q => q.FH > 0).every(q => near(q.at[0], q.h, 0.02) && near(q.at[1], q.want, 0.2)), [f.pl.s, f.sp.s]);
  ok('並排表寫兩面（後殼／前蓋）', /後殼／前蓋/.test(f.cmpT) && /後殼/.test(f.vr) && /前蓋/.test(f.vr), f.cmpT);
  ok('有開基座擴散 → 虛線每 2 mm 一點（算得完）；rru_result 記下公式', f.step === 2 && f.n <= 12 && f.rr === 'plate', [f.step, f.n, f.rr]);

  console.log('\n[G] 存檔與還原');
  const FULL = (n, x) => Object.assign({ Component: n, Qty: 1, 'Power(W)': 60, 'Height(mm)': 150, Pad_L: 20, Pad_W: 20, Board_Type: 'None', 'Limit(C)': 110, R_jc: 0.3, TIM_Type: 'Grease' }, x || {});
  const PROJ = { project_name: 'X 案', global_params: { T_amb: 45, Gap: 8 }, pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, rf_data: [FULL('PA', { _cid: 'c1' })], digital_data: [FULL('FPGA', { _cid: 'c2' })], pwr_data: [] };
  const load = () => page.evaluate(async P => {
    const cp = v => JSON.parse(JSON.stringify(v)); window.__db = { projects: { X: cp(P), Y: Object.assign(cp(P), { project_name: 'Y 案' }) } }; fbOk = true; cloudLocked = false;
    dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {}; dbAdapter.getCollection = async c => cp(window.__db[c] || {});
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? cp(d) : null; };
    dbAdapter.updateDoc = async (c, id, f) => { const cur = window.__db[c][id], ff = typeof f === 'function' ? f(cur ? cp(cur) : null) : f; window.__db[c][id] = Object.assign({}, cur || {}, cp(ff)); };
    _ensureLockBeforeWrite = async () => true; projClean = projScreenDigest(); await cloudLoadOne('X'); window.__alerts = [];
    return { v: document.getElementById('h_model').value, dirty: projectIsDirty(), banner: document.getElementById('globals-default-banner').textContent };
  }, PROJ);
  const g0 = await load();
  ok('舊專案（沒有 h_model）→ 經驗式、不算未存修改、不列進出廠預設提示', g0.v === 'emp' && !g0.dirty && g0.banner.length > 0 && !/h 公式/.test(g0.banner), g0);
  const g1 = await page.evaluate(async () => { setV('h_model', 'plate'); const dirty = projectIsDirty(), FH = calcResults.Fin_Height; await cloudSaveProject(); const db = window.__db.projects.X; const r = { dirty, gp: db.global_params.h_model, rr: db.rru_result.h_model, fh: db.rru_result.fin_height, FH, h: db.rru_result.h, H: calcResults.h_value, after: projectIsDirty() }; await cloudLoadOne('Y'); r.y = document.getElementById('h_model').value; await cloudLoadOne('X'); r.x = document.getElementById('h_model').value; r.xFH = calcResults.Fin_Height; return r; });
  ok('選了平行板 → 算未存修改；存檔寫進 global_params 與 rru_result（鰭片高、h 是平行板的）', g1.dirty && !g1.after && g1.gp === 'plate' && g1.rr === 'plate' && near(g1.fh, g1.FH, 1e-3) && near(g1.h, g1.H, 1e-3), g1);
  ok('換到別的專案不沿用；再載入回來還是平行板、結果一樣', g1.y === 'emp' && g1.x === 'plate' && near(g1.xFH, g1.FH, 1e-9), g1);
  await load();
  await page.evaluate(() => { window.__db.projects.X.global_params.h_model = 'plate'; setV('Gap', 9); });
  const g2 = await page.evaluate(async () => { await cloudSaveProject(); return [window.__db.projects.X.global_params.h_model, window.__db.projects.X.global_params.Gap, document.getElementById('h_model').value, G.h_model]; });
  ok('別人先改成平行板、我改 air gap → 兩個都留著，畫面也換成平行板', g2.join() === 'plate,9,plate,plate', g2);

  console.log('\n[H] PDF');
  const h = await page.evaluate(async () => {
    ensurePdfmake = async () => {}; loadCJKFont = async () => true; window.pdfMake = { createPdf: dd => ({ download() { window.__dd = dd; } }) }; setV('Gap', 7); await generatePDFReport();
    const flat = n => typeof n === 'string' ? n : Array.isArray(n) ? n.map(flat).join('') : (n && typeof n === 'object') ? (flat(n.text || '') + flat(n.stack || '') + flat(n.columns || '') + (n.table ? flat(n.table.body) : '')) : '';
    const dd = window.__dd; if (!dd) return { none: window.__alerts };
    const c = hCmp(calcResults, G, components), all = flat(dd.content);
    return { all, want: c.rows.map(r => [r.sk[0].FH.toFixed(1), r.V.toFixed(2)]), bad: (JSON.stringify(dd.content, (k, v) => k === 'image' ? undefined : v).match(/[！-～←-⇿≤≥■-➿Ͱ-Ͽ]/g) || []).slice(0, 5) };
  });
  ok('PDF 第 1 節有同一張表、參數表寫出 h 公式、沒有缺字', !h.none && /兩個 h 公式的結果/.test(h.all) && /平行板\(目前\)/.test(h.all) && h.want.every(w => w.every(t => h.all.includes(t))) && /h Model/.test(h.all) && !h.bad.length, h.none || [h.want, h.bad]);

  ok('沒有 JS 錯誤', !errors.length, errors);
  console.log('\n' + pass + ' passed, ' + fail + ' failed'); await browser.close(); process.exit(fail ? 1 : 0);
})();
