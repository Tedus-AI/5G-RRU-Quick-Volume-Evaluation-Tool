/**
 * 3D 檢視器：工具列「標籤」一鍵隱藏／顯示 —— headless 驗證（需要 WebGL＋three.js，同 viewer3d.test.js）
 *
 * 使用者要求（2026-12）：3D 畫面上的標籤（拆機攤開時的部件名稱 ①～④、I/O／天線座接頭上的 SFP1、DBG、ANT1…）
 * 要有一顆可以快速隱藏或顯示的按鈕，預設顯示。尺寸標註另有自己的「尺寸標註」鈕，兩顆互不影響。
 *
 * 執行：CHROMIUM_PATH=... THREE_DIR=<three@0.170.0> TEST_URL=http://127.0.0.1:8123/index.html node tests/viewer3d-labels.test.js
 */
const { chromium } = require('playwright');
const fs = require('fs'), path = require('path');
const BASE = process.env.TEST_URL || 'http://127.0.0.1:8123/index.html';
const EXEC = process.env.CHROMIUM_PATH || '';
const THREE_DIR = process.env.THREE_DIR || '';
let pass = 0, fail = 0;
const ok = (name, cond, extra) => { if (cond) { pass++; console.log('  ✅ ' + name); } else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); } };

(async () => {
  const browser = await chromium.launch(Object.assign(EXEC ? { executablePath: EXEC } : {}, { args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] }));
  const page = await (await browser.newContext({ viewport: { width: 1600, height: 1000 } })).newPage();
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
  await page.evaluate(() => switchTab(3));
  await page.waitForFunction(() => window.RRU3D.dbg.P() && window.RRU3D.dbg.LAY() && !document.getElementById('tab3-3d').hidden, null, { timeout: 60000 });
  // CSS2D 標籤的 display 在下一次畫面更新才換 → 等畫面真的畫了幾幀
  const frames = async n => { const f0 = await page.evaluate(() => RRU3D.dbg.frames()); await page.waitForFunction(([f, n]) => RRU3D.dbg.frames() >= f + n, [f0, n], { timeout: 60000 }); };
  const settle = async () => { await page.waitForFunction(() => !RRU3D.dbg.busy(), null, { timeout: 60000 }); await frames(2); };
  const read = () => page.evaluate(() => {
    const shown = sel => [...document.querySelectorAll('#r3d-labels ' + sel)].filter(e => e.style.display !== 'none' && !e.closest('[style*="display: none"]'));
    const b = document.getElementById('r3d-t-lbl');
    return { pressed: b && b.getAttribute('aria-pressed'), text: b && b.textContent.trim(), state: RRU3D.dbg.state.lbl, dimsState: RRU3D.dbg.state.dims,
             titles: shown('.ptitle').map(e => e.textContent.slice(0, 8)), tags: shown('.ptag').map(e => e.textContent), dims: shown('.dim:not(.ptitle)').length };
  });
  await frames(3);

  console.log('\n[A] 工具列有「標籤」鈕，預設顯示');
  let r = await read();
  ok('「標籤」鈕在「工具」組、緊接在「尺寸標註」後面', await page.evaluate(() => { const b = document.getElementById('r3d-t-lbl'); return !!b && b.closest('.tgrp').getAttribute('aria-label') === '工具' && b.previousElementSibling && b.previousElementSibling.id === 'r3d-t-dim'; }));
  ok('預設＝顯示（aria-pressed true）', r.pressed === 'true' && r.state === true && r.text === '標籤', r);
  ok('說明寫出管哪些標籤與快捷鍵 L', await page.evaluate(() => /部件名稱/.test(document.getElementById('r3d-t-lbl').title) && /接頭/.test(document.getElementById('r3d-t-lbl').title) && /L/.test(document.getElementById('r3d-t-lbl').title)));

  console.log('\n[B] 拆機攤開＋I/O 分頁：部件名稱與接頭標籤都看得到 → 按一下全部藏起來 → 再按一下回來');
  await page.click('#tab3 [data-state="flat"]'); await settle();
  await page.click('#r3d-tab-io'); await settle();
  r = await read();
  ok('預設：4 個部件名稱都顯示', r.titles.length === 4, r.titles);
  ok('預設：I/O 接頭標籤顯示（SFP、DBG…）', r.tags.length >= 3, r.tags);
  const dims0 = r.dims;
  await page.click('#r3d-t-lbl'); await settle();
  r = await read();
  ok('按一下 → aria-pressed false', r.pressed === 'false' && r.state === false, r);
  ok('按一下 → 部件名稱全部隱藏', r.titles.length === 0, r.titles);
  ok('按一下 → 接頭標籤全部隱藏', r.tags.length === 0, r.tags);
  ok('尺寸標註不受影響（另有自己的鈕）', r.dims === dims0 && r.dimsState === true, { before: dims0, after: r.dims });
  await page.click('#r3d-t-lbl'); await settle();
  r = await read();
  ok('再按一下 → 全部回來', r.pressed === 'true' && r.titles.length === 4 && r.tags.length >= 3, r);

  console.log('\n[C] 快捷鍵 L（在輸入框裡打字時不算）');
  await page.evaluate(() => { if (document.activeElement) document.activeElement.blur(); });
  await page.keyboard.press('l'); await settle();
  r = await read();
  ok('按 L → 隱藏', r.state === false && r.pressed === 'false' && r.titles.length === 0 && r.tags.length === 0, r);
  await page.keyboard.press('L'); await settle();
  r = await read();
  ok('再按 L（大寫也可以）→ 顯示', r.state === true && r.titles.length === 4, r);
  const typed = await page.evaluate(() => { const i = [...document.querySelectorAll('#tab3 .r3d .side input[type=text], #tab3 .r3d .side input[type=number]')].find(e => e.getClientRects().length && !e.disabled); if (!i) return null; i.focus(); return document.activeElement === i ? (i.id || i.className || 'input') : null; });
  if (typed) { await page.keyboard.press('l'); await settle(); r = await read(); ok('游標在側欄的輸入框裡 → L 不切換', r.state === true, { typed, r }); await page.keyboard.press('Escape'); }
  else ok('游標在側欄的輸入框裡 → L 不切換（找不到側欄輸入框）', false);
  await page.evaluate(() => { document.activeElement.blur(); });
  await page.keyboard.press('Control+l').catch(() => {}); await settle();
  ok('Ctrl＋L 不切換（留給瀏覽器）', (await read()).state === true);

  console.log('\n[D] 隱藏後重建（改參數重算）、換狀態、離開再回來：照樣隱藏');
  await page.click('#r3d-t-lbl'); await settle();
  await page.evaluate(() => RRU3D.dbg.rebuild()); await settle();
  r = await read();
  ok('重建後仍隱藏', r.state === false && r.titles.length === 0 && r.tags.length === 0, r);
  await page.click('#tab3 [data-state="asm"]'); await settle();
  await page.click('#tab3 [data-state="flat"]'); await settle();
  r = await read();
  ok('組裝 → 再攤開：部件名稱仍隱藏', r.titles.length === 0, r.titles);
  await page.evaluate(() => switchTab(1)); await page.waitForTimeout(300);
  await page.keyboard.press('l'); await page.waitForTimeout(200);
  ok('3D 頁不在畫面上時按 L 不切換', await page.evaluate(() => RRU3D.dbg.state.lbl === false));
  await page.evaluate(() => switchTab(3)); await settle();
  r = await read();
  ok('回到 3D 頁：仍隱藏、按鈕狀態一致', r.pressed === 'false' && r.titles.length === 0, r);

  console.log('\n[E] 編輯模式（接頭標籤原本會顯示）也照「標籤」鈕');
  await page.click('#r3d-tab-comp'); await settle();
  await page.click('#r3d-t-edit'); await settle();
  r = await read();
  ok('隱藏時進編輯模式：接頭標籤不出現', r.tags.length === 0, r.tags);
  await page.click('#r3d-t-lbl'); await settle();
  r = await read();
  ok('打開標籤：編輯模式的接頭標籤出現', r.tags.length >= 3, r.tags);
  await page.click('#r3d-t-edit'); await settle();

  console.log('\n[F] 下載目前畫面：隱藏時 PNG 不畫標籤（截圖照畫面）');
  await page.click('#r3d-t-lbl'); await settle();
  const drawn = await page.evaluate(() => [...document.querySelectorAll('#r3d-labels .ptitle, #r3d-labels .ptag')].filter(e => e.style.display !== 'none').length);
  ok('隱藏時沒有任何標籤元素在畫面上（截圖只畫看得到的）', drawn === 0, drawn);
  await page.click('#r3d-t-lbl'); await settle();

  ok('沒有 JS 錯誤', errors.length === 0, errors);
  await browser.close();
  console.log('\n' + pass + ' passed, ' + fail + ' failed');
  process.exit(fail ? 1 : 0);
})().catch(e => { console.error(e); process.exit(1); });
