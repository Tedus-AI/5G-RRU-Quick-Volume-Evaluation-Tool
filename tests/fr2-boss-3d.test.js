/**
 * FR2 3D：後殼凹槽太深 → 鰭片側局部外凸（補肉，同 FR1 的規則）—— headless 驗證（需要 WebGL＋three.js）
 *
 * 使用者回報（2026-12）：FR2 案子的電源模組比較高，3D 只提醒「凹槽太深」、後殼沒有外凸；FR1 的案子會外凸。
 * 規則：凹槽底到鰭片側不到 3 mm（或已經穿出基座）→ 照挖，鰭片側補肉：底留 3 mm、四周留 3 mm。只改 3D，計算不變。
 *   [A] 夠淺：只有凹槽、沒有補肉   [B] 太深：補肉的大小；用射線量凹槽底、補肉外面、凹槽裡沒有鰭片（直角鰭片／鰭片圓角／靠殼邊）
 *   [C] 還沒穿出基座、但剩不到 3 mm   [D] 兩顆靠近 → 補肉合併、各自的深度   [E] 提示、熱分佈與剖面、計算不變
 *   [F] 平對接的連接器往背面凸 → 一樣補肉   [G] 補肉比鰭片還高 → 提醒
 *
 * 執行：THREE_DIR=<three@0.170.0 的本機副本> TEST_URL=http://127.0.0.1:8123/index.html node tests/fr2-boss-3d.test.js
 */
let chromium;
try { ({ chromium } = require('playwright')); }
catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const fs = require('fs'), path = require('path');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '', THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra).slice(0, 900) : '')); } };
const near = (a, b, t = 0.02) => Math.abs(a - b) <= t;

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await (await browser.newContext({ viewport: { width: 1300, height: 800 } })).newPage();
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
  await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0 && window.Fr2Calc);

  // 合成的 FR2 專案：單面散熱、疊板、合板；基座 6、板子離基座 4；電源模組本體高度由規格給
  const c = o => Object.assign({ Qty: 1, 'Power(W)': 5, 'Height(mm)': 60, 'Limit(C)': 105, R_jc: 0.2, Board_Type: 'IC top', TIM_Type: 'Putty', Pad_L: 20, Pad_W: 20 }, o);
  const proj = { project_name: 'boss-test', band: 'FR2', pcb_thickness: { RF: 2, Digital: 2, PWR: 2 },
    global_params: { T_amb: 45, t_base: 6, Top: 10, Btm: 15, Left: 10, Right: 10, K_Putty: 9, t_Putty: 0.5, fr2_arch: 'single-stack', fr2_rf_L: 200, fr2_rf_W: 220, fr2_dg_L: 180, fr2_dg_W: 220, fr2_dg_x: -150, fr2_dg_z: 0,
      fr2_pw_mode: 'merged', fr2_b2b: 7, fr2_cav_r: 18, fr2_cav_f: 14, fr2_base_h: 4, fr2_ant_manual: true, fr2_ant_L: 80, fr2_ant_W: 120, fr2_rear_gap: 12, fr2_rear_fin_t: 2, fr2_rear_draft: 1, fr2_rear_margin: 1.1,
      fr2_rear_tech: 'Die-casting Fin (0.90)', fr2_rear_spread: 'al' },
    rf_data: [c({ Component: 'UDC', 'Height(mm)': 260, Pad_L: 8, Pad_W: 8, _cid: 'u1' })],
    digital_data: [c({ Component: 'CPU', 'Power(W)': 60, 'Height(mm)': 120, Pad_L: 35, Pad_W: 35, _cid: 'c1' })],
    pwr_data: [c({ Component: 'PSU', 'Power(W)': 13, 'Height(mm)': 40, Pad_L: 58, Pad_W: 22, _cid: 'p1' }), c({ Component: 'PSU2', 'Power(W)': 2, 'Height(mm)': 40, Pad_L: 20, Pad_W: 20, _cid: 'p2' })] };
  await page.setInputFiles('#fileInput', { name: 'boss.json', mimeType: 'application/json', buffer: Buffer.from(JSON.stringify(proj)) });
  await page.waitForFunction(() => projectNameGet() === 'boss-test' && calcResults.fr2);
  const set = async (o) => {   // 本體高度（mm）、3D 橫向、圓角、參數 → 重算、等 3D 重建
    await page.evaluate(o => {
      const t = {}; const put = (n, l, w, h) => { t[specKey3d(n)] = { heatSourceSize: l + 'x' + w, heatSourceHeight: String(h) }; };
      put('UDC', 8, 8, 1); put('CPU', 35, 35, 3); put('PSU', 58, 22, o.h); put('PSU2', 20, 20, o.h2 || 1); setProjThermalSpecs(t);
      layout3dFr2 = { posW: { p1: [o.z || 60], p2: [o.z2 || 180], c1: [110] }, r: o.r || {} };
      Object.entries(Object.assign({ fr2_base_h: 4, t_base: 6, fr2_arch: 'single-stack', fr2_dg_x: -150, fr2_b2b: 7 }, o.g)).forEach(([k, v]) => { document.getElementById(k).value = v; });
      window.__s0 = window.RRU3DFR2 && RRU3DFR2.dbg.LAY(); recalc(); switchTab(3);
    }, o);
    await page.waitForFunction(() => window.RRU3DFR2 && RRU3DFR2.dbg.LAY() && RRU3DFR2.dbg.LAY() !== window.__s0, null, { timeout: 60000 });
  };
  // 射線：每個凹槽裡 5 × 5 點往外打＝凹槽底；補肉範圍裡從外面往回打（避開鰭片）＝補肉外面
  const probe = () => page.evaluate(async () => {
    const T = await import('three'), D = RRU3DFR2.dbg, Y = D.LAY(), P = D.P(), g = D.PARTS().rear, ms = [], fins = [];
    g.updateMatrixWorld(true); const inv = g.matrixWorld.clone().invert();
    g.traverse(o => { if (!o.isMesh || !o.visible) return; if (['rbase', 'redge', 'pocket', 'rboss'].includes(o.userData.what)) ms.push(o); if (o.userData.what === 'rfin') fins.push(o); });
    const cast = (x, y, z, dy, list) => { const a = g.localToWorld(new T.Vector3(x, y, z)), b = g.localToWorld(new T.Vector3(x, y + dy, z)), r = new T.Raycaster(a, b.sub(a).normalize());
      const h = r.intersectObjects(list, false)[0]; return h ? h.point.clone().applyMatrix4(inv).y : null; };
    const pk = Y.pockets.map(q => { const f = [], fin = []; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) { const x = q.x0 + 0.6 + (q.x1 - q.x0 - 1.2) * i / 4 + 0.013, z = q.z0 + 0.6 + (q.z1 - q.z0 - 1.2) * j / 4 + 0.017;
      const y = cast(x, Y.yCavR + 0.5, z, -1, ms); f.push(y == null ? null : Y.yCavR - y); const yf = cast(x, Y.yCavR + 0.5, z, -1, fins); if (yf != null && yf > Y.yCavR - q.depth + 0.01) fin.push(Y.yCavR - yf); }
      return { who: q.insts.map(o => o.row.name).join('+') + (q.conn ? '#conn' : ''), depth: q.depth, deep: q.deep, r: [q.x0, q.x1, q.z0, q.z1], f, fin }; });
    const bs = Y.bosses.map(b => { const o = []; for (let i = 0; i < 5; i++) for (let j = 0; j < 5; j++) o.push(Y.yBase0 - cast(b.x0 + 0.5 + (b.x1 - b.x0 - 1) * i / 4 + 0.011, Y.yBase0 - 400, b.z0 + 0.5 + (b.z1 - b.z0 - 1) * j / 4 + 0.019, 1, ms)); return { r: [b.x0, b.x1, b.z0, b.z1], h: b.h, o }; });
    const nan = [...ms, ...fins].some(m => [...m.geometry.attributes.position.array].some(v => !isFinite(v)));
    const w = document.getElementById('f3d-comp-warn').textContent, a = document.getElementById('f3d-a-ped-s').textContent;
    return { pk, bs, nan, tb: P.stack.tBase, w, a, tall: Y.tall.length, V: calcResults.Volume_L, kg: calcResults.Weight_kg || calcResults.Total_Weight, FH: P.rear.FH };
  });
  const allNear = (a, v) => a.length > 0 && a.every(x => x != null && near(x, v));

  console.log('\n[A] 夠淺：只有凹槽');
  await set({ h: 6 });                               // 6 ＋ 0.5 − 4 ＝ 2.5 ≤ 3
  const A = await probe(), a1 = A.pk.find(q => q.who === 'PSU');
  ok('凹槽 2.5 mm、基座還剩 3.5 → 沒有補肉', a1 && near(a1.depth, 2.5) && !a1.deep && A.bs.length === 0 && allNear(a1.f, 2.5), A);

  console.log('\n[B] 太深：鰭片側外凸');
  let B0 = null;
  for (const [n, o] of [['直角鰭片', { r: { fin: 0 } }], ['鰭片圓角 20、殼邊 R', { r: { fin: 20, base: 20, edge: 15 } }], ['靠近殼邊＋殼邊 R', { r: { fin: 0, base: 20, edge: 15 }, z: 29, g: { } }]]) {
    await set(Object.assign({ h: 12 }, o));          // 12 ＋ 0.5 − 4 ＝ 8.5；外凸 8.5 − 3 ＝ 5.5
    const B = await probe(), q = B.pk.find(k => k.who === 'PSU'), b = B.bs[0]; B0 = B0 || B;
    ok(n + '：凹槽照挖 8.5 mm、每一點都有底', q && q.deep && near(q.depth, 8.5) && allNear(q.f, 8.5), B.pk);
    ok(n + '：補肉外凸 5.5（底留 3 mm）、四周 3 mm、外面是平的', B.bs.length === 1 && near(b.h, 5.5) && allNear(b.o, 5.5) && near(b.r[0], q.r[0] - 3) && near(b.r[1], q.r[1] + 3) && near(b.r[2], q.r[2] - 3) && near(b.r[3], q.r[3] + 3), B.bs);
    ok(n + '：凹槽裡看不到鰭片、幾何沒有 NaN', q && q.fin.length === 0 && !B.nan, q && q.fin);
  }
  ok('沒有「凹槽太深」的提醒；「假設」分頁寫出誰、外凸多少', !/太深/.test(B0.w) && B0.tall === 0 && /補肉 1 處.*PSU 外凸 5\.5 mm/.test(B0.a), { w: B0.w, a: B0.a });
  ok('只改 3D：體積、鰭片高跟沒有補肉時一樣', near(B0.V, A.V, 1e-9) && near(B0.FH, A.FH, 1e-9), { A: [A.V, A.FH], B: [B0.V, B0.FH] });

  console.log('\n[C] 還沒穿出基座、但剩不到 3 mm');
  await set({ h: 8, r: { fin: 0 } });                // 4.5：基座剩 1.5 → 外凸 1.5
  const C = await probe(), c1 = C.pk.find(q => q.who === 'PSU');
  ok('凹槽 4.5、外凸 1.5', near(c1.depth, 4.5) && allNear(c1.f, 4.5) && C.bs.length === 1 && allNear(C.bs[0].o, 1.5) && c1.fin.length === 0, { c1, bs: C.bs });

  console.log('\n[D] 兩顆靠近：補肉合成一塊、凹槽各自的深度');
  await set({ h: 12, h2: 9, z: 60, z2: 60 + 11 + 10 + 4, r: { fin: 0 } });
  const D = await probe(), d1 = D.pk.find(q => q.who === 'PSU'), d2 = D.pk.find(q => q.who === 'PSU2');
  ok('一塊補肉（外凸 5.5）；PSU 凹槽 8.5、PSU2 凹槽 5.5，都有底、裡面沒有鰭片', d1 && d2 && D.bs.length === 1 && allNear(D.bs[0].o, 5.5) && allNear(d1.f, 8.5) && allNear(d2.f, 5.5) && !d1.fin.length && !d2.fin.length, D);

  console.log('\n[E] 游標提示、熱分佈、剖面');
  const E = await page.evaluate(async () => { const D = RRU3DFR2.dbg; const o = D.LAY().inst.find(x => x.row.name === 'PSU'), tip = D.tipHtml(o, 'comp');
    D.modeSet('therm'); await new Promise(r => setTimeout(r, 600)); let mat = true; D.PARTS().rear.traverse(m => { if (m.userData.what === 'rboss' && !(m.geometry.attributes.tv && [...m.geometry.attributes.tv.array].every(isFinite))) mat = false; });
    document.getElementById('f3d-t-sec').click(); await new Promise(r => setTimeout(r, 500)); const su = document.getElementById('f3d-stackup').textContent; document.getElementById('f3d-t-sec').click(); D.modeSet('real'); return { tip, mat, su, tim: D.hasTim(o) }; });
  ok('元件提示寫「補肉（局部外凸）5.5 mm」、TIM 畫出來；補肉有溫度；疊層寫補肉幾處', /補肉（局部外凸）5\.5 mm/.test(E.tip) && E.tim && E.mat && /鰭片側補肉 1 處/.test(E.su), E);

  console.log('\n[F] 平對接的連接器往背面凸');
  await set({ h: 1, g: { fr2_arch: 'single-flat', fr2_dg_x: -182, fr2_b2b: 9, fr2_base_h: 2 }, r: { fin: 0 } });
  const F = await probe(), f1 = F.pk.find(q => /#conn/.test(q.who));
  ok('連接器 9 mm、離基座 2 → 凹槽 7.5、外凸 4.5', f1 && near(f1.depth, 7.5) && allNear(f1.f, 7.5) && F.bs.some(b => near(b.h, 4.5)) && !/太深/.test(F.w + F.a), F);

  console.log('\n[G] 補肉比鰭片還高');
  await set({ h: 12, r: { fin: 0 }, g: { fr2_base_h: 0, T_amb: -40 } });
  const G2 = await probe(), top = Math.max(...G2.bs.map(b => b.h)), hi = top > G2.FH;   // CPU 也貼齊基座 → 自己一塊 0.5
  ok('補肉 9.5 mm' + (hi ? ' > 鰭片 → 提醒整機高沒算進去' : '、鰭片比較高 → 不提醒') + '；幾何正常', near(top, 9.5) && hi === /補肉比鰭片還高/.test(G2.w) && !G2.nan, { FH: G2.FH, w: G2.w, bs: G2.bs.map(b => b.h) });

  ok('沒有未攔截的錯誤', errors.length === 0, errors);
  await browser.close();
  console.log(`\n結果：${pass} 通過、${fail} 失敗`);
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
