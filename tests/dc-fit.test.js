/**
 * 壓鑄鰭片：圖面對照、廠商確認範圍、安全係數上限、找做得出來的尺寸（使用者定義 2026-12-29）—— headless 驗證
 * 起因：廠商圖根部 5.6／鰭尖 2.5／高 60，角度卻標 87.5°（實際 1.48°）→ 照角度填會被 DRC 擋；安全係數調大也會讓鰭尖變薄被擋。
 *   [A] 圖面對照：反算拔模角、對不起來才提醒、套用、角度填成 88.5 的提示
 *   [B] 廠商確認範圍：分三級（範圍內／超出只提醒／DRC 擋）、清空＝不檢查、計算結果不變
 *   [C] 安全係數上限：剛好在界線上   [D] DRC 訊息寫原因與改法   [E] 找尺寸：每一組都真的過、套用、找不到時寫原因
 *   [F] 存檔欄位、舊專案、Embedded 不出現   [G] FR2 兩面各自
 * 執行：TEST_URL=http://127.0.0.1:8123/index.html node tests/dc-fit.test.js（BASELINE_URL＝改之前的版本，選用：比對計算結果）
 */
let chromium;
try { ({ chromium } = require('playwright')); } catch (e) { ({ chromium } = require('/opt/node22/lib/node_modules/playwright')); }
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html', OLD = process.env.BASELINE_URL || '', EXEC = process.env.CHROMIUM_PATH || '';
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 1200) : '')); } };
const near = (a, b, t = 0.01) => Math.abs(a - b) <= t, DC = 'Die-casting Fin (0.90)', EMB = 'Embedded Fin (0.95)';
(async () => {
  const browser = await chromium.launch(EXEC ? { executablePath: EXEC } : {}), errors = [];
  const open = async url => {
    const page = await (await browser.newContext({ viewport: { width: 1600, height: 900 } })).newPage(), root = url.replace(/index\.html$/, '');
    await page.route('**', r => r.request().url().startsWith(root) ? r.continue() : r.abort());
    await page.addInitScript(() => {
      window.Plotly = { newPlot(){}, react(){}, Plots:{resize(){}}, relayout(){}, purge(){}, toImage: async()=>'' };
      window.msal = { PublicClientApplication: class { async initialize(){} async handleRedirectPromise(){return null} getAllAccounts(){return []} } };
      window.alert = m => { window.__alert = m; }; window.confirm = () => true;
    });
    page.on('pageerror', e => errors.push(String(e)));
    await page.goto(url, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => typeof calcResults !== 'undefined' && calcResults && calcResults.rows.length > 0);
    return page;
  };
  const page = await open(BASE);
  const set = o => page.evaluate(o => { for (const k in o) document.getElementById(k).value = o[k]; recalc(); }, o);
  const st = () => page.evaluate(() => { dcMgRender(); const R = calcResults, t = i => { const e = document.getElementById(i); return e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ').trim() : null; };
    return { FH: R.Fin_Height, tip: R.Fin_t, drc: R.drc_failed ? R.drc_msg : '', warn: R.drc_warn, mg: t('dc-mg-fin'), dwg: t('fin-dwg-read'), read: t('fin-root-read'), fit: t('fin-fit'), a: G.Draft_Angle, last: dcMgLast.fin && { md: dcMgLast.fin.md, mv: dcMgLast.fin.mv }, vis: ['fin_dwg_tip', 'dc_v_fh'].map(k => document.getElementById(k).getClientRects().length > 0) }; });

  console.log('\n[F] Embedded 不出現');
  let s = await st();
  ok('Embedded：圖面對照、廠商範圍、上限、找尺寸都不出現', s.mg === null && s.dwg === null && s.fit === null && s.vis.join() === 'false,false', s);

  console.log('\n[A] 圖面對照（廠商圖：根部 5.6、鰭尖 2.5、高 60）');
  await set({ fin_tech_selector_v2: DC, fin_root_t: 5.6, fin_root_gap: 8, Draft_Angle: 2.45, Margin: 1 });
  s = await st(); ok('欄位出現、還沒填圖面 → 不出現讀值', s.vis.join() === 'true,true' && s.dwg === null, s);
  await set({ fin_dwg_tip: 2.5 }); s = await st(); ok('只填一格 → 寫還缺哪一格', /再填圖面鰭片高/.test(s.dwg), s.dwg);
  await set({ fin_dwg_fh: 60 }); s = await st();
  ok('反算 1.48°、圖上標 88.5°；跟 2.45° 對不起來 → 寫出照 2.45° 鰭尖剩 0.47', /每邊 1\.48°（圖上標 88\.5°）/.test(s.dwg) && /2\.45° 對不起來/.test(s.dwg) && /0\.47 mm/.test(s.dwg), s.dwg);
  const fh0 = s.FH; await set({ fin_dwg_fh: 61 }); s = await st(); ok('圖面兩格不影響計算', s.FH === fh0, [fh0, s.FH]); await set({ fin_dwg_fh: 60 });
  await page.click('#fin-dwg-read button'); s = await st();
  ok('按「套用」→ 拔模角 1.48、寫一致、沒有按鈕', s.a === 1.48 && /✓ 跟你填的 1\.48° 一致/.test(s.dwg) && !/套用/.test(s.dwg), s);
  await set({ Draft_Angle: 1.5 }); s = await st(); ok('1.5 跟 1.48 算一致（圖面四捨五入）', /一致/.test(s.dwg), s.dwg);
  await set({ fin_dwg_tip: 6 }); s = await st(); ok('鰭尖比根部厚 → 請確認圖面', /沒有比根部厚度 5\.6 小/.test(s.dwg), s.dwg);
  await set({ fin_dwg_tip: '', fin_dwg_fh: '', Draft_Angle: 88.5 }); s = await st();
  ok('拔模角填成 88.5 → DRC 與讀值都說要填 1.5', /每邊傾斜幾度 → 1\.5°/.test(s.drc) && /填 1\.5°/.test(s.dwg) && !/-\d/.test(s.read), s);
  await page.click('#fin-dwg-read button'); s = await st(); ok('套用 → 1.5', s.a === 1.5, s.a);

  console.log('\n[C] 安全係數上限'); // 調熱量讓鰭片高落在有意義的範圍：找一個通過的安全係數
  const lim = s.last; ok('有兩個上限，廠商的比較小', lim && lim.md > 0 && lim.mv > 0 && lim.mv < lim.md && s.mg.includes(lim.mv.toFixed(2)) && s.mg.includes(lim.md.toFixed(2)), s);
  const at = async m => { await set({ Margin: m }); return st(); };
  let a = await at(lim.mv), b = await at(+(lim.mv + 0.02).toFixed(2));
  ok('剛好在廠商上限 → 不提醒；多 0.02 → 提醒先問廠商、不擋', !/廠商確認範圍/.test(a.warn) && /✓/.test(a.mg) && /超出廠商確認範圍/.test(b.warn) && !b.drc && /⚠/.test(b.mg), [lim, a.FH, a.warn, b.FH, b.warn, b.drc]);
  a = await at(lim.md); b = await at(+(lim.md + 0.02).toFixed(2));
  ok('剛好在 DRC 上限 → 不擋；多 0.02 → 擋', !a.drc && !!b.drc && /✖/.test(b.mg), [lim, a.FH, a.drc, b.FH, b.drc]);
  ok('上限跟目前的安全係數無關（從哪裡開始找都一樣，±0.01）', near(b.last.md, lim.md, 0.0101) && near(b.last.mv, lim.mv, 0.0101), [lim, b.last]);

  console.log('\n[D] DRC 訊息');
  ok('寫出鰭尖剩多少、根部、拔模角、鰭片高、高寬比與怎麼改', /鰭尖只剩 [\d.]+ mm（根部 5\.6 mm、拔模角 1\.5°、鰭片高 [\d.]+ mm）/.test(b.drc) && /> 45/.test(b.drc) && /拔模角減到約 [\d.]+° 以下/.test(b.drc) && /根部厚度加到約 [\d.]+ mm 以上/.test(b.drc), b.drc);
  const fx = await page.evaluate(() => { const r = { t: 5.6, g: 8, raw: 5.6 - 104 * Math.tan(2.45 * Math.PI / 180) }, m = drcDieCasting(52, r.raw, 2.45, 13.6 - r.raw, r).errors[0], a = +/減到約 ([\d.]+)°/.exec(m)[1], t = +/加到約 ([\d.]+) mm/.exec(m)[1];
    const f = (t, a) => { const raw = t - 104 * Math.tan(a * Math.PI / 180); return drcDieCasting(52, raw, a, t + 8 - raw, { t, g: 8, raw }).errors.length; }; return { m, a: f(5.6, a), t: f(t, 2.45) }; });
  ok('照訊息改（同樣的鰭片高）→ 會過', fx.a === 0 && fx.t === 0, fx);

  console.log('\n[B] 廠商範圍');
  await set({ Margin: +(lim.mv + 0.05).toFixed(2), dc_v_fh: '', dc_v_tip: '', dc_v_gap: '', dc_v_draft: '' }); s = await st();
  ok('四格都清空 → 不檢查，上限只寫 DRC', !/廠商/.test(s.warn) && !/廠商/.test(s.mg) && /DRC 上限/.test(s.mg) && s.fit === null, s);
  await set({ dc_v_fh: 60, dc_v_tip: 2.5, dc_v_gap: 8, dc_v_draft: 1.5, fin_root_gap: 7.4 }); s = await st();
  ok('根部間隙 7.4 < 8 → 尺寸本身就超出、不擋', /根部間隙 7\.4 < 8 mm/.test(s.warn) && !s.drc && /尺寸已超出廠商範圍/.test(s.mg) && /根部間隙 7\.4 < 8/.test(s.read), s);
  const tol = await page.evaluate(() => [dcOver(G, { fh: 60, tip: 2.46, gap: 8, draft: 1.48 }), dcOver(G, { fh: 60.1, tip: 2.44, gap: 7.9, draft: 1.4 }).length]);
  ok('圖面四捨五入的誤差不算超出（2.46＝圖上 2.5）；真的超出四項都列', tol[0].length === 0 && tol[1] === 4, tol);
  ok('提醒寫進視覺化報告', (await page.evaluate(() => { switchTab(2); return document.getElementById('tab2').textContent; })).includes('超出廠商確認範圍'));

  console.log('\n[E] 找做得出來的尺寸');
  await set({ fin_root_t: 5.6, fin_root_gap: 8, Draft_Angle: 2.45, Margin: +(lim.mv - 0.03).toFixed(2) }); s = await st();
  ok('2.45° → 超出範圍，按鈕出現', /找做得出來的鰭片尺寸/.test(s.fit), s);
  await page.click('#fin-fit>button'); await page.waitForFunction(() => /套用這組|都做不到/.test(document.getElementById('fin-fit-res').textContent));
  const f = await page.evaluate(() => { const q = dcFitSearch('fin'), chk = q.ok.map(c => { const R = computeAll({ ...G, fin_root_t: c.t, fin_root_gap: c.g, Draft_Angle: c.a }, components); return !R.drc_failed && !dcOver(G, { fh: R.Fin_Height, tip: R.Fin_t, gap: c.g, draft: c.a }).length; }); return { n: q.ok.length, all: chk.every(Boolean), pick: q.pick.map(p => [p.lab, p.c]), minV: Math.min(...q.ok.map(c => c.V)), minK: Math.min(...q.ok.map(c => c.kg)) }; });
  ok('列出來的每一組重算都過（DRC＋廠商範圍）', f.n > 0 && f.all, f);
  ok('體積最小、重量最輕真的是', f.pick.some(([l, c]) => l.includes('體積最小') && near(c.V, f.minV)) && f.pick.some(([l, c]) => l.includes('重量最輕') && near(c.kg, f.minK)), f);
  await page.click('#fin-fit-res button'); s = await st();
  ok('套用 → 寫回三格、在廠商範圍內、按鈕收起來', !s.drc && !/廠商確認範圍/.test(s.warn) && s.fit === null && s.a === 1.5, s);
  await set({ Margin: +(lim.md + 0.3).toFixed(2) }); await page.click('#fin-fit>button'); await page.waitForFunction(() => /套用這組|都做不到/.test(document.getElementById('fin-fit-res').textContent)); s = await st();
  ok('安全係數太大 → 說做不到、最接近的、可以怎麼辦，沒有套用鈕', /都做不到/.test(s.fit) && /最接近的/.test(s.fit) && /降低安全係數/.test(s.fit) && !/套用/.test(s.fit), s.fit);
  await set({ Margin: 1.01 }); s = await st(); ok('參數一改 → 舊結果收起來', !/都做不到/.test(s.fit || ''), s.fit);

  console.log('\n[F] 存檔、舊專案');
  await set({ fin_dwg_tip: 2.5, fin_dwg_fh: 60, dc_v_fh: 70, dc_v_gap: '' });
  const sv = await page.evaluate(() => { const g = _buildProjectFields({}, 'x').global_params; return ['dc_v_fh', 'dc_v_tip', 'dc_v_gap', 'dc_v_draft', 'fin_dwg_tip', 'fin_dwg_fh'].map(k => g[k]); }).catch(e => String(e));
  ok('存檔寫 6 格（清空＝0）', JSON.stringify(sv) === '[70,2.5,0,1.5,2.5,60]', sv);
  const ld = await page.evaluate(() => { const g = CompMerge.clone(Object.fromEntries(globalKeysAll().map(k => [k, G[k]]))); const n1 = loadGlobalsForProject(g), v = k => document.getElementById(k).value, x = [v('dc_v_fh'), v('dc_v_gap'), v('fin_dwg_fh')];
    const old = { ...g }; Object.keys(old).filter(k => /^dc_v_|_dwg_/.test(k)).forEach(k => delete old[k]); const n2 = loadGlobalsForProject(old), y = [v('dc_v_fh'), v('dc_v_gap'), v('fin_dwg_fh')];
    old.fin_tech_selector_v2 = 'Embedded Fin (0.95)'; const n3 = loadGlobalsForProject(old); return { x, y, n: [n1, n2, n3].map(n => n.filter(k => /^dc_v_|_dwg_/.test(k))) }; });
  ok('重開還原（沒填＝空白）；沒存過 → 廠商圖的 60／8、壓鑄專案的橫幅列出來、Embedded 不列', ld.x.join() === '70,,60' && ld.y.join() === '60,8,' && ld.n[0].length === 0 && ld.n[1].length === 4 && ld.n[2].length === 0, ld);

  if (OLD) {
    console.log('\n[B] 計算結果跟改之前一樣');
    const old = await open(OLD), run = p => p.evaluate(([DC, EMB]) => { const o = []; for (const t of [1.2, 3, 5.6, 7]) for (const g of [6, 8, 11]) for (const a of [0.8, 1.5, 2.45]) for (const m of [0.9, 1.1, 1.4]) for (const T of [DC, EMB]) { const q = { ...G, fin_tech_selector_v2: T, Draft_Angle: a, Margin: m, Fin_t: t, Gap: g }; if (T === DC) { q.fin_root_t = t; q.fin_root_gap = g; } else { delete q.fin_root_t; delete q.fin_root_gap; } const R = computeAll(q, components); o.push([R.Fin_Height, R.Volume_L, R.total_weight_kg, R.Fin_Count, R.eta_fin, !!R.drc_failed].join()); } return o; }, [DC, EMB]);
    const p2 = await open(BASE), x = await run(old), y = await run(p2);
    ok('216 組逐位元相同（含過不過 DRC）', x.length === 216 && x.every((v, i) => v === y[i]), x.map((v, i) => [v, y[i]]).filter(([m, n]) => m !== n).slice(0, 3));
  }

  console.log('\n[G] FR2 兩面各自');
  const g = await (async () => { const p = await open(BASE); const r = await p.evaluate(DC => {
    setProjBand('FR2'); recalc(); const s = (k, v) => { document.getElementById(k).value = v; };
    s('fr2_rear_tech', DC); s('fr2_rear_root_t', 5.6); s('fr2_rear_root_gap', 8); s('fr2_rear_draft', 2.45); s('fr2_rear_dwg_tip', 2.5); s('fr2_rear_dwg_fh', 60); recalc(); if (!calcResults.blocked) dcMgRender();
    const v = i => { const e = document.getElementById(i); return e.getClientRects().length ? e.innerText.replace(/\s+/g, ' ') : null; };
    return { bl: calcResults.blocked, bad: calcResults.badGlobals, r: [v('dc-mg-rear'), v('fr2-rear-dwg-read')], f: [v('dc-mg-front'), v('fr2-front-dwg-read'), document.getElementById('fr2_front_dwg_tip').getClientRects().length], fr1: [v('dc-mg-fin'), v('fin-dwg-read')], md: dcMgLast.rear };
  }, DC); await p.close(); return r; })();
  ok('後殼壓鑄 → 後殼有上限與對照；前蓋 Embedded、FR1 的都不出現', !g.bl && /安全係數最高/.test(g.r[0]) && /1\.48°/.test(g.r[1]) && g.f.join() === ',,0' && g.fr1.join() === ',', g);
  ok('沒有 JS 錯誤', errors.length === 0, errors);
  console.log('\n結果：' + pass + ' 通過、' + fail + ' 失敗'); await browser.close(); process.exit(fail ? 1 : 0);
})();
