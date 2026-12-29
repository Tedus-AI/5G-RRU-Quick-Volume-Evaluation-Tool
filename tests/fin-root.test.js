/**
 * 壓鑄鰭片改填「根部」厚度＋根部 air gap＋拔模角（使用者定義 2026-12）—— headless 驗證
 * 機構一開始的圖沒有拔模角，講的厚度就是根部；fin pitch ＝ 根部厚度＋根部 air gap（從根部到鰭尖都一樣）。
 *   [A] 計算：廠商截面 5.6／8.0；pitch、片數、鰭尖由鰭片高推算；改拔模角片數不變
 *   [B] 舊專案（存鰭尖值）→ 換算成根部，結果不變、不算未存修改；存檔寫根部值、重開還原
 *   [C] Embedded 不受影響；切來切去鰭片厚度不被改掉   [D] 清空欄位擋計算、鰭尖太薄的 DRC
 *   [E] 找最低流阻比／加寬／敏感度分析掃根部 air gap，套用寫回根部那一格   [F] FR2 兩面、基座擴散、重量、設計結果
 * 執行：TEST_URL=http://127.0.0.1:8123/index.html node tests/fin-root.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', EXEC = process.env.CHROMIUM_PATH || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 900) : '')); } };
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t, DC = 'Die-casting Fin (0.90)', EMB = 'Embedded Fin (0.95)', tan = d => Math.tan(d * Math.PI / 180);
(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {});
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage();
  const root = BASE.replace(/index\.html$/, '');
  await page.route('**', r => r.request().url().startsWith(root) ? r.continue() : r.abort());
  await page.addInitScript(() => {
    window.Plotly = { newPlot(){}, react(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
    window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
    window.alert = m => { window.__alert = m; }; window.confirm = m => { window.__confirm = m; return true; };
  });
  const errors = []; page.on('pageerror', e => errors.push(String(e)));
  await page.goto(BASE, { waitUntil: 'domcontentloaded' });
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0);
  const set = o => page.evaluate(o => { for (const k in o) document.getElementById(k).value = o[k]; recalc(); }, o);
  const st = () => page.evaluate(() => { const R = calcResults, v = i => document.getElementById(i).getClientRects().length > 0;
    return { blocked: !!R.blocked, bad: (R.badGlobals || []).map(b => b.key), FH: R.Fin_Height, n: R.Fin_Count, W: R.W_hsk, V: R.Volume_L, kg: R.total_weight_kg, tr: R.T_root, gr: R.G_root, t: G.Fin_t, g: G.Gap, rt: G.fin_root_t, rg: G.fin_root_gap,
      in: ['fin_root_t', 'fin_root_gap', 'Fin_t', 'Gap'].map(k => document.getElementById(k).value), vis: ['fin_root_t', 'fin_root_gap', 'Draft_Angle', 'Fin_t', 'Gap'].map(v), drc: R.drc_failed ? R.drc_msg : '', read: document.getElementById('fin-root-read').textContent, ar: R.aspect_ratio }; });

  console.log('\n[C] Embedded 不受影響');
  const e0 = await st();
  ok('Embedded：填厚度＋air gap，根部欄位與拔模角藏起來、沒有根部值', e0.vis.join() === 'false,false,false,true,true' && e0.rt === undefined && e0.t === 1.2 && e0.g === 11.6, e0);

  console.log('\n[A] 填根部');
  await set({ fin_tech_selector_v2: DC, fin_root_t: 5.6, fin_root_gap: 8, Draft_Angle: 1.48 });
  const a = await st();
  ok('壓鑄：欄位換成根部厚度、根部 air gap、拔模角', a.vis.join() === 'true,true,true,false,false', a.vis);
  ok('根部照填的值；鰭尖 ＝ 根部 − 2 × 鰭片高 × tan(拔模角)、pitch 處處 13.6', a.tr === 5.6 && a.gr === 8 && near(a.t, 5.6 - 2 * a.FH * tan(1.48)) && near(a.t + a.g, 13.6, 1e-6), a);
  ok('片數 ＝ 外殼寬排得下幾個 pitch（⌊(W ＋ 根部間隙) ÷ pitch⌋）', a.n === Math.floor((a.W + 8) / 13.6), a);
  ok('側欄寫出 pitch、鰭片高、鰭尖厚與間隙', /Fin pitch 13\.6/.test(a.read) && a.read.includes('鰭片高 ' + a.FH.toFixed(1)) && a.read.includes((5.6 - 2 * a.FH * tan(1.48)).toFixed(2)), a.read);
  await set({ Draft_Angle: 0.8 }); const a2 = await st();
  ok('改拔模角：片數不變、鰭尖變厚', a2.n === a.n && a2.t > a.t && a2.tr === 5.6, [a.n, a2.n, a.t, a2.t]);
  const same = await page.evaluate(() => { const R = calcResults, g = { ...G }; delete g.fin_root_t; delete g.fin_root_gap; g.Fin_t = R.Fin_t; g.Gap = R.Gap; const q = computeAll(g, components); return [R.Fin_Height, q.Fin_Height, R.Volume_L, q.Volume_L, R.total_weight_kg, q.total_weight_kg, R.Fin_Count, q.Fin_Count, R.eta_fin, q.eta_fin]; });
  ok('跟「填同一個形狀的鰭尖值」算出來一樣（鰭片高、體積、重量、片數、η）', near(same[0], same[1], 0.06) && near(same[2], same[3]) && near(same[4], same[5], 0.03) && same[6] === same[7] && near(same[8], same[9], 1e-3), same);

  console.log('\n[D] 清空、鰭尖太薄');
  await set({ fin_root_t: '' }); let d = await st();
  ok('清空根部厚度 → 擋計算、只指到那一格（不拿舊的鰭尖值默默算）', d.blocked && d.bad.join() === 'fin_root_t', d);
  await set({ fin_root_t: 2.5, Draft_Angle: 1.25 }); d = await st();
  ok('根部 2.5、拔模 1.25 → 鰭尖不到 1 mm：DRC 寫出根部、拔模角、鰭片高與怎麼改', /鰭尖太薄：根部 2\.5 mm、拔模角 1\.25°/.test(d.drc) && /把根部厚度加到約 [\d.]+ mm 以上/.test(d.drc), d);

  const c3 = await page.evaluate(() => { const f = (H, t, a, g) => { const r = drcDieCasting(H, t, a, g); return { e: r.errors.join(), w: r.warnings.join() }; };
    return { thick: f(60, 5, 1, 11), ok: f(60, 2.5, 1, 11.1), eq: f(20, 3, 1, 6 + 40 * Math.tan(Math.PI / 180)), c1: f(75, 2, 1, 7.9), c2: f(30, 1.5, 1, 4.8) }; });
  ok('C3（根部間隙 < 2 × 鰭尖厚）只提醒、不擋計算，寫出兩個數字', !c3.thick.e && /根部間隙 8\.9 mm < 2 × 鰭尖厚 5\.00 ＝ 10\.0 mm（C3 模具充填）/.test(c3.thick.w), c3.thick);
  ok('符合 C3（含剛好 2 倍）→ 不提醒；C1、C2 照樣擋計算、不重複提醒 C3', !/C3/.test(c3.ok.w + c3.eq.w) && /C1 模具鋼強度/.test(c3.c1.e) && /C2 自然對流/.test(c3.c2.e) && !/C3/.test(c3.c1.w + c3.c2.w), c3);
  await set({ fin_root_t: 7, fin_root_gap: 7, Draft_Angle: 1 }); d = await st();
  const c3u = await page.evaluate(() => { switchTab(2); const t = document.getElementById('tab2').textContent; switchTab(0); return { w: calcResults.drc_warn, V: calcResults.Volume_L, t: /DRC 提醒/.test(t) && /C3 模具充填/.test(t), rr: rruDesignResult(G, components).ok }; });
  ok('實際設計（根部 7／7）：體積算得出來、報告寫「DRC 提醒」與 C3', !d.drc && c3u.V > 0 && /C3/.test(c3u.w) && c3u.t && c3u.rr === true, [d, c3u]);

  console.log('\n[C] 切換製程');
  await set({ fin_root_t: 5.6, fin_root_gap: 8, fin_tech_selector_v2: EMB }); let c = await st();
  ok('切回 Embedded：厚度、air gap 還是 1.2／11.6，結果跟原本一樣', c.t === 1.2 && c.g === 11.6 && c.V === e0.V && c.FH === e0.FH, c);
  await set({ fin_tech_selector_v2: DC }); c = await st();
  ok('再切到壓鑄：根部值還在', c.rt === 5.6 && c.rg === 8, c);

  console.log('\n[E] 掃根部 air gap');
  const E = await page.evaluate(() => { document.getElementById('Draft_Angle').value = 1; recalc(); const d = saGapData(G, components), r = computeAll({ ...G, fin_root_gap: d.lowAR.x }, components);
    arFindLowest(); const txt = document.getElementById('ar-find-res').textContent; arFindApply(d.lowAR.x); const g = G.fin_root_gap, rt = G.fin_root_t, ar = calcResults.aspect_ratio;
    switchTab(4); renderTab4(true); const t4 = document.getElementById('tab4').textContent, fig = JSON.stringify(saGapFig(saData(calcResults, G, components)).layout);
    saWidenApply(10, 9); const w = [G.fin_root_gap, G.fin_root_t, window.__confirm]; switchTab(0);
    return { x: d.lowAR.x, V: d.lowAR.V, rV: r.Volume_L, word: d.word, txt, g, rt, ar, want: d.lowAR.AR, t4: /根部 air gap：選多少/.test(t4), fig: /根部 air gap（mm）/.test(fig), w }; });
  ok('每一點＝那個根部 air gap 重新設計；建議寫「根部 air gap」、套用寫回根部那一格、根部厚度不動', E.V === E.rV && E.word === '根部 air gap' && /根部 air gap/.test(E.txt) && E.g === E.x && E.rt === 5.6 && near(E.ar, E.want, 1e-6), E);
  ok('敏感度分析的標題、橫軸、加寬的套用都是根部', E.t4 && E.fig && E.w[0] === 9 && E.w[1] === 5.6 && /根部 Air Gap/.test(E.w[2]), E);

  console.log('\n[B] 舊專案（鰭尖值）');
  await page.evaluate(() => {
    const gp = {}; PROJECT_GLOBAL_KEYS.forEach(k => { gp[k] = DEFAULT_CONFIG.global_params[k]; }); ['fin_root_t', 'fin_root_gap'].forEach(k => delete gp[k]);
    Object.assign(gp, { fin_tech_selector_v2: 'Die-casting Fin (0.90)', Fin_t: 2.5, Gap: 11.1, Draft_Angle: 1.25, T_amb: 40, Slope: 0.03 });
    const c = JSON.parse(JSON.stringify(components)), P = { RF: 2, Digital: 2, PWR: 2 };
    window.__db = { projects: { OLD: { project_name: '舊壓鑄案', pcb_thickness: P, global_params: gp, rf_data: c.rf, digital_data: c.digital, pwr_data: c.pwr } }, kcp_layouts: {} };
    const cl = o => JSON.parse(JSON.stringify(o)); fbOk = true; dbAdapter.isReady = () => true; dbAdapter.isSharePointMode = () => false; dbAdapter.refresh = async () => {};
    dbAdapter.getDoc = async (c, id) => { const d = (window.__db[c] || {})[id]; return d ? cl(d) : null; }; dbAdapter.getCollection = async c => cl(window.__db[c] || {});
    dbAdapter.getProjectsSorted = async () => Object.entries(window.__db.projects).map(([id, d]) => ({ id, ...d }));
    dbAdapter.updateDoc = async (c, id, f) => { const cur = window.__db[c][id], ff = typeof f === 'function' ? f(cl(cur)) : f; window.__db[c][id] = { ...cur, ...cl(ff) }; };
    dbAdapter.setDoc = async (c, id, d) => { (window.__db[c] = window.__db[c] || {})[id] = cl(d); }; _ensureLockBeforeWrite = async () => true;
    window.__old = computeAll(cl(gp), c);
  });
  const B = await page.evaluate(async () => { await cloudLoadOne('OLD'); const R = calcResults, o = window.__old; return { FH: [o.Fin_Height, R.Fin_Height], V: [o.Volume_L, R.Volume_L], kg: [o.total_weight_kg, R.total_weight_kg], n: [o.Fin_Count, R.Fin_Count], T: [o.T_root, o.G_root], rt: G.fin_root_t, rg: G.fin_root_gap, dirty: projectIsDirty(), read: document.getElementById('fin-root-read').textContent }; });
  ok('換算成根部（四捨五入到 0.01）、pitch 不變', near(B.rt, B.T[0], 0.006) && near(B.rt + B.rg, 13.6, 1e-9), B);
  ok('鰭片高、體積、重量、片數跟原本一樣；不算未存修改；側欄寫「由原本的鰭尖值換算」', near(...B.FH, 0.06) && near(...B.V, 0.02) && near(...B.kg, 0.03) && B.n[0] === B.n[1] && !B.dirty && /由原本的鰭尖值 2\.5／11\.1 換算/.test(B.read), B);
  const B2 = await page.evaluate(async () => { document.getElementById('fin_root_t').value = 6; recalc(); const dirty = projectIsDirty(); await cloudSaveProject(); const gp = window.__db.projects.OLD.global_params, rr = window.__db.projects.OLD.rru_result, d2 = projectIsDirty(), V = calcResults.Volume_L;
    await cloudLoadOne('OLD'); return { dirty, d2, gp: [gp.fin_root_t, gp.fin_root_gap, gp.Fin_t, gp.Gap], rr: [rr.T_root, rr.G_root, rr.fin_t, rr.gap], re: [G.fin_root_t, G.fin_root_gap], V: [V, calcResults.Volume_L], d3: projectIsDirty(), read: document.getElementById('fin-root-read').textContent }; });
  ok('改根部 → 未存修改；存檔寫根部值＋推導的鰭尖值；設計結果 T_root／G_root／鰭尖一致；重開還原、不算未存修改',
     B2.dirty && !B2.d2 && !B2.d3 && B2.gp[0] === 6 && near(B2.gp[2] + B2.gp[3], 6 + B2.gp[1], 1e-6) && B2.rr[0] === 6 && near(B2.rr[2], B2.gp[2]) && B2.re.join() === [6, B2.gp[1]].join() && B2.V[0] === B2.V[1] && !/換算/.test(B2.read), B2);
  const B3 = await page.evaluate(async () => { components.rf[0]['Power(W)'] = +components.rf[0]['Power(W)'] * 1.02; const before = G.Fin_t; recalc(); const k = finTipKeys(); components.rf[0]['Power(W)'] = +components.rf[0]['Power(W)'] / 1.02; recalc();
    window.__db.projects.E = { ...window.__db.projects.OLD, project_name: 'Emb', global_params: { ...window.__db.projects.OLD.global_params, fin_tech_selector_v2: 'Embedded Fin (0.95)', Fin_t: 1.2, Gap: 11.6 } };
    ['fin_root_t', 'fin_root_gap'].forEach(q => delete window.__db.projects.E.global_params[q]); await cloudLoadOne('E'); await cloudSaveProject(); const gp = window.__db.projects.E.global_params;
    return { k, before, left: document.getElementById('fin_root_t').value, keys: ['fin_root_t', 'fin_root_gap'].filter(q => q in gp), t: gp.Fin_t }; });
  ok('鰭尖是推導值（不比未存修改、不跳衝突）；換到 Embedded 專案不沿用上一個專案的根部值、存檔也不寫', B3.k.join() === 'Fin_t,Gap' && B3.left === '' && !B3.keys.length && B3.t === 1.2, B3);

  console.log('\n[F] FR2');
  const F = await page.evaluate(async () => {
    const c = o => Object.assign({ Qty: 1, 'Power(W)': 5, 'Height(mm)': 60, 'Limit(C)': 105, R_jc: 0.2, Board_Type: 'IC top', TIM_Type: 'Putty', Pad_L: 20, Pad_W: 20 }, o), gp = { ...DEFAULT_CONFIG.global_params };
    Object.assign(gp, { fr2_arch: 'single-stack', fr2_rf_L: 260, fr2_rf_W: 220, fr2_dg_L: 180, fr2_dg_W: 220, fr2_dg_x: -100, fr2_dg_z: 0, fr2_pw_mode: 'merged', fr2_cav_r: 25, fr2_cav_f: 14, fr2_base_h: 6, fr2_ant_manual: true, fr2_ant_L: 80, fr2_ant_W: 120,
      fr2_rear_tech: 'Die-casting Fin (0.90)', fr2_rear_fin_t: 5, fr2_rear_gap: 15, fr2_rear_draft: 1.25, fr2_rear_spread: 'al' });
    const doc = { project_name: 'F2', band: 'FR2', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 }, global_params: gp, rf_data: [c({ Component: 'UDC', 'Power(W)': 45 })], digital_data: [c({ Component: 'CPU', 'Power(W)': 90, Pad_L: 35, Pad_W: 35 })], pwr_data: [] };
    window.__db.projects.F2 = doc; const V = i => document.getElementById(i).getClientRects().length > 0;
    await cloudLoadOne('F2'); const g0 = { ...G, fr2_rear_fin_t: 5, fr2_rear_gap: 15 }; delete g0.fr2_rear_root_t; delete g0.fr2_rear_root_gap; const o = computeAll(g0, components), R = calcResults;
    const r = { blocked: R.blocked && R.badGlobals, o: [o.Fin_Height, o.Volume_L, o.total_weight_kg, o.Fin_Count, o.fr2.rear.T_root], n: [R.Fin_Height, R.Volume_L, R.total_weight_kg, R.Fin_Count, G.fr2_rear_root_t], rg: G.fr2_rear_root_gap, dirty: projectIsDirty(), vis: ['fr2_rear_root_t', 'fr2_rear_root_gap', 'fr2_rear_gap', 'fr2_front_root_t'].map(V), fin: R.fr2.fin.rear, sp: !!(R.fr2.rear.spread && R.fr2.rear.spread.on) };
    document.getElementById('fr2_rear_root_t').value = 5.6; document.getElementById('fr2_rear_root_gap').value = 8; document.getElementById('fr2_rear_draft').value = 1.48; recalc();
    const k = calcResults.fr2.rear, rr = rruDesignResult(G, components).rear; r.v = { tr: k.T_root, gr: k.G_root, t: k.fin_t, FH: k.FH, n: k.nf, W: calcResults.W_hsk, drc: k.drc, rr, G: [G.fr2_rear_fin_t, G.fr2_rear_gap] };
    const s = saGapData(G, components, 'rear'); r.s = [s.word, s.cur && s.cur.x]; fr2ArApply('rear', 9); r.ap = [G.fr2_rear_root_gap, G.fr2_rear_root_t];
    document.getElementById('fr2_rear_root_gap').value = ''; recalc(); r.bad = calcResults.badGlobals.map(b => b.key); return r; });
  ok('舊 FR2 專案（鰭尖 5／15、有基座擴散）→ 換算成根部，結果不變、不算未存修改；欄位只在有用到的那一面', !F.blocked && F.sp && near(F.o[0], F.n[0], 0.12) && near(F.o[1], F.n[1], 0.02) && near(F.o[2], F.n[2], 0.03) && F.o[3] === F.n[3] && near(F.o[4], F.n[4], 0.02) && !F.dirty && F.vis.join() === 'true,true,false,false', F);
  ok('廠商截面 5.6／8.0／1.48°：根部、鰭尖、片數、設計結果', F.v.tr === 5.6 && F.v.gr === 8 && near(F.v.t, 5.6 - 2 * F.v.FH * tan(1.48), 1e-6) && F.v.n === Math.floor((F.v.W + 8) / 13.6) && F.v.rr.T_root === 5.6 && near(F.v.rr.fin_t + F.v.rr.gap, 13.6, 0.002) && near(F.v.G[0], F.v.t), F.v);
  ok('流阻比最佳化掃根部、套用寫回根部；清空 → 擋計算指到那一格', F.s.join() === '根部 air gap,8' && F.ap.join() === '9,5.6' && F.bad.join() === 'fr2_rear_root_gap', F);
  ok('沒有未攔截的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
