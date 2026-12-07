/* kcp/kcp.js — 📐 機構圖定位（5G RRU 的外掛分頁；原本的獨立工具 Key-Component-Positioning-Tool 搬進來）
 * 流程：① 載入圖面（DXF）→ ② 對位 → ③ 定位元件 → ④ 螺絲孔與缺口（可略過）→ ⑤ 套用到 5G RRU
 * ④ 是案子中期拿到機構圖才用：PCB 鎖附孔與板邊缺口（閃避外殼牆的螺絲柱）交給 3D 重畫；沒套用＝3D 照自己的規則。
 *   內部的步驟編號：④ 是 data-step="6"（後加的，⑤ 套用仍是 5，測試與既有程式不用改）
 * 做法同 3D 模擬視圖（viewer3d.js）：5G RRU 把目前專案交給本模組（KCPmod.mount → api.update），
 * 本模組改好的位置交回 5G RRU（HOST.onApply），由 5G RRU 原本的「💾 儲存專案」寫進資料庫；
 * 圖面檔（HOST.onFile）與定位工作紀錄（HOST.onRecord）也交給 5G RRU，存檔時一起存。
 * 畫面在 Shadow DOM 裡：本模組的樣式（kcp/kcp.css）跟 5G RRU 的樣式互不影響。
 * 座標定義與對位數學在 calib.js（單一事實來源），DXF 讀取在 dxf.js —— 都是純函式，有單元測試。
 */
(function () {
  'use strict';
  const TEMPLATE = `<div class="kroot">
<nav class="steps" aria-label="操作步驟">
  <button type="button" data-step="2"><i>1</i>載入圖面</button>
  <button type="button" data-step="3"><i>2</i>對位</button>
  <button type="button" data-step="4"><i>3</i>定位元件</button>
  <button type="button" data-step="6"><i>4</i>螺絲孔與缺口</button>
  <button type="button" data-step="5"><i>5</i>套用到 5G RRU</button>
  <span class="bar-note" id="proj-line"></span>
</nav>
<div class="shell">
  <aside class="side" id="side">
    <section class="panel" data-panel="2">
      <h2>① 載入圖面 <span class="slot-name" data-slotname></span></h2>
      <div id="proj-info" class="card"></div>
      <p class="hint">TOP、BOTTOM 兩張圖各自載入、各自對位（畫面上方的頁籤切換）。目前支援 <b>DXF</b>。按「💾 儲存專案」時，圖面會壓縮後存到 SharePoint，下次打開這個專案會自動載入。</p>
      <div id="pending" class="card warn" hidden></div>
      <div class="btn-row">
        <label class="btn primary file-btn">開啟 DXF<input type="file" id="dxf-file" accept=".dxf,.dwg,.pdf" hidden></label>
      </div>
      <div id="dxf-info" class="card" hidden></div>
      <h3>圖層 <span class="cnt" id="layer-cnt"></span></h3>
      <div class="btn-row tight">
        <button type="button" class="btn sm" id="lay-all">全部顯示</button>
        <button type="button" class="btn sm" id="lay-def">回到預設</button>
      </div>
      <ul class="layers" id="layers"></ul>
      <p class="hint">游標移到圖層上，畫面上只亮那一層，看得出它是什麼。定位元件主要看<b>板框</b>和<b>元件外框</b>（絲印）；焊盤、防焊線很多，預設關掉。一個檔案裡有好幾個視圖時，按 <kbd>Z</kbd> 框選要用的那一個。</p>
      <div class="next"><button type="button" class="btn primary" data-go="3">下一步：對位 →</button></div>
    </section>

    <section class="panel" data-panel="3" hidden>
      <h2>② 對位 <span class="slot-name" data-slotname></span></h2>
      <h3>這張圖從哪一面看？ <span class="req">必選</span></h3>
      <div class="choice" role="radiogroup" aria-label="從哪一面看">
        <label class="opt"><input type="radio" name="side" value="filter"><span><b>濾波器側</b><small>元件面（PA、Driver 這一面）</small></span></label>
        <label class="opt"><input type="radio" name="side" value="hsk"><span><b>散熱器側</b><small>鰭片那一面</small></span></label>
      </div>
      <p class="hint" id="side-hint"></p>
      <h3>對位方式</h3>
      <div class="seg" role="radiogroup" aria-label="對位方式">
        <label><input type="radio" name="mode" value="O" checked><span><b>點 PCB 外框</b>（推薦）：點一下板框、再點 I/O 端那條邊。角有螺絲孔閃避、圓角都可以</span></label>
        <label><input type="radio" name="mode" value="A"><span><b>點三個角</b>：角被缺口吃掉時，在角原本的位置點，會吸附到兩條板邊延伸的交點</span></label>
      </div>
      <ol class="cal-steps" id="cal-steps"></ol>
      <div class="btn-row tight"><button type="button" class="btn sm" id="cal-reset">重新點</button></div>
      <div id="cal-res" class="card" hidden></div>
      <div class="next"><button type="button" class="btn primary" data-go="4">下一步：定位元件 →</button></div>
    </section>

    <section class="panel" data-panel="4" hidden>
      <h2>③ 定位元件 <span class="cnt" id="pick-cnt"></span></h2>
      <p class="hint">選一列，在圖上<b>點元件中心</b>（游標移到外框上會吸附）或<b>拖一個框</b>圍住本體。點完自動跳下一顆；同一列多顆的編號一律由左到右。</p>
      <div id="cand" class="card cand" hidden></div>
      <div id="side-warn" class="card warn" hidden></div>
      <div class="rows" id="rows"></div>
      <div class="next"><button type="button" class="btn primary" data-go="6">下一步：螺絲孔與缺口 →</button></div>
    </section>

    <section class="panel" data-panel="6" hidden>
      <h2>④ 螺絲孔與缺口 <span class="cnt" id="mech-cnt"></span></h2>
      <p class="hint">案子中期拿到機構圖才用（可略過）：抓 PCB 的<b>鎖附孔</b>與板邊的<b>半圓缺口</b>（閃避外殼牆往內凸的螺絲柱），交給 3D 重畫。沒套用＝3D 照自己的規則。</p>
      <div id="mech-src" class="card"></div>
      <h3>PCB 鎖附孔 <span class="cnt" id="mh-cnt"></span></h3>
      <ul class="mlist" id="mh-groups"></ul>
      <h3>板邊缺口（外殼螺絲柱） <span class="cnt" id="mn-cnt"></span></h3>
      <ul class="mlist" id="mn-list"></ul>
      <p class="hint">在圖上點記號＝採用／不用；點沒抓到的圓或圓弧＝加進來（只認畫面上看得到的線：鑽孔、焊盤圖層預設關著，要點的話先在 ① 打開）。</p>
      <p class="mleg" aria-label="圖上標記"><span><i class="sw hole"></i>採用的孔</span><span><i class="sw off"></i>不用</span><span><i class="sw notch"></i>缺口</span></p>
      <label class="mtog" title="進 ④ 時把圖面調淡，已採用的孔（橘色實心圈）更容易看出來；要找沒抓到的圓、對照圖面細節時可以關掉"><input type="checkbox" id="mech-dim" checked>淡化底圖（標記更明顯）</label>
      <div class="btn-row tight"><button type="button" class="btn sm" id="mech-redo">重新找</button><button type="button" class="btn sm" id="mech-none">全部不用</button></div>
      <div id="mech-3d" class="card"></div>
      <div class="next"><button type="button" class="btn primary" data-go="5">下一步：套用到 5G RRU →</button></div>
    </section>

    <section class="panel" data-panel="5" hidden>
      <h2>⑤ 套用到 5G RRU</h2>
      <p class="hint">「元件相對高度」＝這一列裡<b>最高</b>那顆（溫度計算用、偏保守）；同一列高度差超過 2 mm 時，每顆的位置另外交給 3D。</p>
      <div class="btn-row col">
        <button type="button" class="btn primary" id="apply">套用到 5G RRU</button>
      </div>
      <p class="hint" id="apply-mech"></p>
      <p class="hint">套用後到「📝 元件設定」與「🧊 3D 模擬視圖」看結果。要按「💾 儲存專案」才會寫進資料庫（圖面與對位紀錄一起存）。</p>
      <div class="btn-row col">
        <button type="button" class="btn" id="exp-copy">複製表格（可貼到 Excel）</button>
        <button type="button" class="btn" id="exp-csv">下載 CSV</button>
      </div>
    </section>
  </aside>

  <main class="stage" id="stage">
    <div class="slot-tabs" role="tablist" aria-label="TOP／BOTTOM 圖">
      <button type="button" role="tab" data-slot="TOP" aria-selected="true">TOP 圖<small data-fname="TOP">未載入</small></button>
      <button type="button" role="tab" data-slot="BOTTOM" aria-selected="false">BOTTOM 圖<small data-fname="BOTTOM">未載入</small></button>
    </div>
    <div class="tools" role="toolbar" aria-label="檢視">
      <button type="button" class="tb" id="t-fit" title="看全部（F）">看全部</button>
      <button type="button" class="tb" id="t-pcb" title="看整塊 PCB（對位後）">看 PCB</button>
      <button type="button" class="tb" id="t-zoom" title="框選放大（Z）">框選放大</button>
      <button type="button" class="tb" id="t-rot" title="旋轉 90°（R）">旋轉 90°</button>
      <button type="button" class="tb" id="t-up" title="轉成 I/O 端朝下（對位後）">I/O 朝下</button>
      <button type="button" class="tb" id="t-bg" title="底色：深／淺">底色</button>
    </div>
    <canvas id="cv" tabindex="0" aria-label="圖面"></canvas>
    <div class="drop" id="drop" hidden><div><b>把 DXF 拖到這裡</b><span>或在左邊按「開啟 DXF」</span></div></div>
    <div class="tag" id="tag" hidden></div>
    <section class="results" id="results" hidden aria-label="結果"></section>
    <footer class="status"><span id="st-hint"></span><span id="st-xy" class="num"></span></footer>
  </main>
</div>
<div class="toast" id="toast" role="status" hidden></div>
</div>`;
  let API = null;
  window.KCPmod = { mount(el, host) { if (!API) API = boot(el, host || {}); return API; } };
  function boot(hostEl, HOST) {
  const root = hostEl.attachShadow({ mode: 'open' });
  root.innerHTML = TEMPLATE;
  const $ = s => root.querySelector(s), $$ = s => [...root.querySelectorAll(s)];
  // 樣式表載入前先藏起來（不閃一下沒有樣式的畫面）；載不到也照樣顯示
  const kroot = $('.kroot'), css = document.createElement('link');
  kroot.style.visibility = 'hidden';
  css.rel = 'stylesheet'; css.href = 'kcp/kcp.css?v=' + encodeURIComponent(String(window.APP_VERSION || ''));
  css.onload = css.onerror = () => { kroot.style.visibility = ''; api.resize(); };
  root.insertBefore(css, root.firstChild);
  const esc = s => String(s == null ? '' : s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  const f1 = v => (v == null || !Number.isFinite(v) ? '—' : (Math.round(v * 10) / 10).toFixed(1));
  const f2 = v => (v == null || !Number.isFinite(v) ? '—' : (Math.round(v * 100) / 100).toFixed(2));
  const sgn = v => (v > 0 ? '+' : v < 0 ? '−' : '±') + f1(Math.abs(v));
  const sgnT = v => (v > 0.005 ? '+' : v < -0.005 ? '−' : '±') + Math.abs(v).toFixed(2);   // 溫度差（0.24 °C 不可顯示成 0.2）
  const CAT = { RF: { c: '#4da3ff', cl: '#0f6fc6', n: 'RF' }, Digital: { c: '#b39dff', cl: '#5b3fc4', n: 'Digital' }, PWR: { c: '#ffa35c', cl: '#c05a12', n: 'PWR' } };
  const SLOTS = ['TOP', 'BOTTOM'];

  /* ─────────── 狀態 ─────────── */
  const S = {
    step: 1, slot: 'TOP', bg: 'dark',
    slots: { TOP: newSlot('TOP'), BOTTOM: newSlot('BOTTOM') },
    data: null, session: undefined, record: null, restoring: false, rows: [], picks: [], seq: 1,
    sel: { row: null, pick: null }, undo: [], redo: [],
    hover: null, hoverIdx: 0, hoverList: [], cand: null, snapV: null,
    drag: null, zoomBox: false, space: false, alt: false, mouse: null,
    mech: null, mechHover: null, mechHi: null, mechDim: true,   // mechDim：④ 時淡化底圖（只在這次檢視，不存）
      // ④ 螺絲孔與缺口：{ slot, holes:[{id,p,ru,rgu,on,src,layers}], notches:[{id,p,ru,on,src,layer}] }（p、ru＝圖面座標與半徑）
  };
  function newSlot(id) {
    return { id, file: '', dxf: null, prims: null, ext: null, layers: [], vis: {}, groups: [], points: [], texts: [], loops: [], lgrid: null,
      verts: null, vgrid: null, _vl: null, pgrid: null, sgrid: null, segs: null, comp: null, outlines: null, view: { k: 1, rot: 0, tx: 0, ty: 0 }, fitted: false, unit: 1, unitNote: '', dims: [],
      cfg: { side: '', mode: 'O', pts: [], oc: null }, cal: null, meta: null, pending: null };   // meta＝這張圖 {name,size,hash,path}；pending＝紀錄裡上次用的圖（還沒載入）
  }
  const cur = () => S.slots[S.slot];
  const L = () => (S.data ? +S.data.L : NaN), W = () => (S.data ? +S.data.W : NaN);   // PCB 長寬＝5G RRU 參數控制台的 L_pcb × W_pcb

  /* ─────────── ACI 色號 → 畫面顏色（依底色調亮度，避免看不見）─────────── */
  function aciRgb(i) {
    const base = { 1: [255, 0, 0], 2: [255, 255, 0], 3: [0, 255, 0], 4: [0, 255, 255], 5: [0, 0, 255], 6: [255, 0, 255], 7: [255, 255, 255], 8: [128, 128, 128], 9: [192, 192, 192] };
    if (base[i]) return base[i];
    if (i >= 250) { const g = [51, 91, 132, 173, 214, 255][i - 250]; return [g, g, g]; }
    if (i >= 10 && i <= 249) {
      const o = (i - 10) % 10, h = Math.floor((i - 10) / 10) * 15, v = [255, 255, 204, 204, 153, 153, 127, 127, 76, 76][o] / 255, s = o % 2 ? 0.5 : 1;
      const c = v * s, x = c * (1 - Math.abs((h / 60) % 2 - 1)), m = v - c;
      const [r, g, b] = h < 60 ? [c, x, 0] : h < 120 ? [x, c, 0] : h < 180 ? [0, c, x] : h < 240 ? [0, x, c] : h < 300 ? [x, 0, c] : [c, 0, x];
      return [(r + m) * 255, (g + m) * 255, (b + m) * 255].map(Math.round);
    }
    return [200, 200, 200];
  }
  const lum = ([r, g, b]) => { const f = v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }; return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b); };
  const mix = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
  const colCache = new Map();
  function colorOf(aci) {
    const k = S.bg + aci; if (colCache.has(k)) return colCache.get(k);
    let c = aciRgb(aci);
    if (aci === 7) c = S.bg === 'dark' ? [232, 238, 246] : [17, 24, 39];
    else if (S.bg === 'dark') { let t = 0; while (lum(c) < 0.16 && t < 0.9) { t += 0.15; c = mix(aciRgb(aci), [255, 255, 255], t); } }
    else { let t = 0; while (lum(c) > 0.35 && t < 0.9) { t += 0.15; c = mix(aciRgb(aci), [0, 0, 0], t); } }
    const s = 'rgb(' + c.join(',') + ')'; colCache.set(k, s); return s;
  }

  /* ─────────── 畫面變換：圖面 (x, y↑) → 螢幕 ─────────── */
  const M = v => { const c = Math.cos(v.rot), s = Math.sin(v.rot); return { a: v.k * c, b: -v.k * s, c: -v.k * s, d: -v.k * c, e: v.tx, f: v.ty }; };
  const toS = (v, x, y) => { const c = Math.cos(v.rot), s = Math.sin(v.rot); return [v.tx + v.k * (c * x - s * y), v.ty - v.k * (s * x + c * y)]; };
  const toD = (v, X, Y) => { const c = Math.cos(v.rot), s = Math.sin(v.rot), x = (X - v.tx) / v.k, y = (v.ty - Y) / v.k; return [c * x + s * y, -s * x + c * y]; };
  function anchor(v, P, X, Y) { const c = Math.cos(v.rot), s = Math.sin(v.rot); v.tx = X - v.k * (c * P[0] - s * P[1]); v.ty = Y + v.k * (s * P[0] + c * P[1]); }
  const cv = $('#cv'), ctx = cv.getContext('2d');
  let cw = 0, chh = 0, dpr = 1;
  const SAFE = { t: 54, b: 40, l: 16, r: 16 };
  function fitBox(sl, box, pad = 0.06) {
    const v = sl.view, c = Math.cos(v.rot), s = Math.sin(v.rot);
    const pts = [[box.x0, box.y0], [box.x1, box.y0], [box.x1, box.y1], [box.x0, box.y1]].map(([x, y]) => [c * x - s * y, s * x + c * y]);
    const xs = pts.map(p => p[0]), ys = pts.map(p => p[1]);
    const bw = Math.max(1e-6, Math.max(...xs) - Math.min(...xs)), bh = Math.max(1e-6, Math.max(...ys) - Math.min(...ys));
    const aw = cw - SAFE.l - SAFE.r, ah = chh - SAFE.t - SAFE.b;
    v.k = Math.min(aw / bw, ah / bh) * (1 - pad * 2);
    anchor(v, [(box.x0 + box.x1) / 2, (box.y0 + box.y1) / 2], SAFE.l + aw / 2, SAFE.t + ah / 2);
  }

  /* ─────────── 載入 DXF ─────────── */
  const GORDER = ['board', 'part', 'mech', 'other', 'aux', 'detail'];   // 圖層分組的排列順序（定位最常用的在上面）
  async function sha256(buf) {
    try { const h = await crypto.subtle.digest('SHA-256', buf); return [...new Uint8Array(h)].map(b => b.toString(16).padStart(2, '0')).join(''); }
    catch (e) { return 'size' + buf.byteLength; }          // 不是 https（測試）→ 退回用大小比對
  }
  async function loadDrawing(file) {
    const sl = cur(), ext = (file.name.split('.').pop() || '').toLowerCase();
    if (ext === 'dwg') return toast('DWG 還不支援。目前請先在 AutoCAD「另存新檔 → AutoCAD 2000 DXF」再開。', true);
    if (ext === 'pdf') return toast('PDF 還不支援，目前只支援 DXF。', true);
    if (!sl.pending && S.picks.some(p => p.slot === sl.id) && !confirm(sl.id + ' 圖已經點了元件。換一張圖會清掉這張圖的對位與點位，確定嗎？')) return;
    toast('讀取中…');
    await new Promise(r => setTimeout(r, 30));
    try {
      const buf = await file.arrayBuffer(), hash = await sha256(buf), pend = sl.pending;
      await openBytes(sl, file.name, buf);
      sl.meta = { name: file.name, size: buf.byteLength, hash, path: null };
      const same = !!(pend && pend.hash === hash);
      if (same) { sl.pending = pend; applyPending(sl); toast('跟上次是同一個檔 → 已還原對位與點位'); }
      else {
        if (pend) toast('跟上次的圖不是同一個檔：這張圖上次的點位已清掉，請重新對位、定位', true);
        S.picks = S.picks.filter(p => p.slot !== sl.id); S.undo = []; S.redo = [];
        if (S.mech && S.mech.slot === sl.id) S.mech = null;   // 螺絲孔與缺口也是這張圖上的
      }
      if (!(same && pend.path) && HOST.onFile) HOST.onFile(sl.id, { name: file.name, size: buf.byteLength, hash, bytes: buf });   // 要上傳的新圖
      emitRecord(); renderAll();
      if (S.step < 2) goStep(2);
    } catch (e) { console.error(e); toast('讀不了這個檔案：' + e.message, true); }
  }
  /* 讀 DXF 位元組 → 這張圖（使用者開檔與從 SharePoint 還原共用） */
  async function openBytes(sl, name, buf) {
    const t0 = performance.now();
    const text = DXF.decodeBuffer(buf), dxf = DXF.parse(text), prims = DXF.flatten(dxf);
    if (!prims.length) throw new Error('檔案裡沒有可以畫的圖元（模型空間是空的）');
    Object.assign(sl, newSlot(sl.id), { file: name, dxf, prims, ext: DXF.extents(prims) });
    const cnt = {}; prims.forEach(p => { cnt[p.layer] = (cnt[p.layer] || 0) + 1; });
    sl.layers = Object.keys(cnt).map(n => { const k = DXF.layerKind(n), ly = dxf.layers[n] || {}; return { name: n, n: cnt[n], color: ly.color || 7, kind: k, defOn: k.on && !ly.off && !ly.frozen }; })
      .sort((a, b) => GORDER.indexOf(a.kind.grp) - GORDER.indexOf(b.kind.grp) || a.name.localeCompare(b.name));
    sl.layers.forEach(l => { sl.vis[l.name] = l.defOn; });
    buildGroups(sl);
    sl.loops = DXF.buildLoops(prims); buildLoopGrid(sl);
    sl.verts = DXF.vertices(prims); buildVertGrid(sl);
    const u = dxf.header.insunits;
    sl.unit = DXF.UNIT_MM[u] || 1;
    sl.unitNote = u === 4 ? 'mm' : u ? (DXF.UNIT_NAME[u] || '代碼 ' + u) + '（換算成 mm）' : '未標單位 → 當作 mm，對位時用 PCB 寬驗證';
    sl.dims = DXF.dimCheck(dxf);
    sl.loadMs = Math.round(performance.now() - t0);
    sizeCanvas();
    if (cw > 50) { fitBox(sl, sl.ext); sl.fitted = true; } else sl.fitted = false;   // 分頁沒在畫面上 → 等看得到再對焦
    hideToast();
  }
  function buildGroups(sl) {
    const map = new Map();
    for (const p of sl.prims) {
      if (p.k === 'X') { sl.points.push(p); continue; }
      if (p.k === 'T') { sl.texts.push(p); continue; }
      const key = p.layer + '\u0001' + p.c;
      if (!map.has(key)) map.set(key, { layer: p.layer, c: p.c, path: new Path2D() });
      const P = map.get(key).path;
      if (p.k === 'L') { P.moveTo(p.x1, p.y1); P.lineTo(p.x2, p.y2); }
      else if (p.k === 'A') { P.moveTo(p.cx + p.r * Math.cos(p.a0), p.cy + p.r * Math.sin(p.a0)); P.arc(p.cx, p.cy, p.r, p.a0, p.a1, false); }
      else if (p.k === 'C') { P.moveTo(p.cx + p.r, p.cy); P.arc(p.cx, p.cy, p.r, 0, Math.PI * 2, false); }
      else if (p.k === 'P') { p.pts.forEach((q, i) => (i ? P.lineTo(q[0], q[1]) : P.moveTo(q[0], q[1]))); if (p.closed) P.closePath(); }
    }
    sl.groups = [...map.values()];
  }
  function buildLoopGrid(sl) {
    const e = sl.ext, cs = Math.max(e.x1 - e.x0, e.y1 - e.y0) / 256 || 1, g = new Map(), big = [];
    sl.loops.forEach((lp, i) => {
      const gx0 = Math.floor(lp.x0 / cs), gx1 = Math.floor(lp.x1 / cs), gy0 = Math.floor(lp.y0 / cs), gy1 = Math.floor(lp.y1 / cs);
      if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) > 900) { big.push(i); return; }
      for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) { const k = gx + ',' + gy; if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
    });
    sl.lgrid = { cs, g, big };
  }
  function buildVertGrid(sl) {
    const e = sl.ext, cs = Math.max(e.x1 - e.x0, e.y1 - e.y0) / 512 || 1, g = new Map();
    sl.verts.forEach((p, i) => { const k = Math.floor(p[0] / cs) + ',' + Math.floor(p[1] / cs); if (!g.has(k)) g.set(k, []); g.get(k).push(i); });
    sl.vgrid = { cs, g };
  }
  /* 游標下的外框（只看顯示中的圖層），由小到大 */
  function loopsAt(sl, x, y) {
    if (!sl.lgrid) return [];
    const { cs, g, big } = sl.lgrid, ids = (g.get(Math.floor(x / cs) + ',' + Math.floor(y / cs)) || []).concat(big);
    const maxA = sl.cal ? 0.2 * sl.cal.L * sl.cal.W / (sl.cal.s * sl.cal.s) : 0.2 * (sl.ext.x1 - sl.ext.x0) * (sl.ext.y1 - sl.ext.y0);
    const minA = 0.2 / Math.pow(sl.cal ? sl.cal.s : sl.unit, 2);
    const hit = ids.map(i => sl.loops[i]).filter(lp => sl.vis[lp.layer] && lp.area >= minA && lp.area <= maxA && DXF.pointInLoop(lp, x, y)).sort((a, b) => a.area - b.area);
    // 不同圖層畫了同一個外框（例：PA 圖層與絲印）→ 只留一個，[ ] 換外框時才看得出差別
    const tol = 0.01 / (sl.cal ? sl.cal.s : sl.unit), out = [];
    for (const lp of hit) if (!out.some(o => Math.abs(o.cx - lp.cx) < tol && Math.abs(o.cy - lp.cy) < tol && Math.abs(o.w - lp.w) < tol && Math.abs(o.h - lp.h) < tol)) out.push(lp);
    return out;
  }
  function nearestVertex(sl, x, y, rUnits) {
    if (!sl.vgrid) return null;
    const { cs, g } = sl.vgrid, n = Math.ceil(rUnits / cs), gx = Math.floor(x / cs), gy = Math.floor(y / cs);
    let best = null, bd = rUnits;
    for (let i = -n; i <= n; i++) for (let j = -n; j <= n; j++) for (const id of g.get((gx + i) + ',' + (gy + j)) || []) {
      const p = sl.verts[id]; if (!sl.vis[layerOfVert(sl, id)]) continue;
      const d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = p; }
    }
    return best;
  }
  // 端點的圖層：vertices() 依 prims 順序產生 → 建一張對照表
  function layerOfVert(sl, id) {
    if (!sl._vl) { sl._vl = []; for (const p of sl.prims) { const n = p.k === 'L' || p.k === 'A' ? 2 : p.k === 'C' || p.k === 'X' ? 1 : p.k === 'P' ? p.pts.length : 0; for (let i = 0; i < n; i++) sl._vl.push(p.layer); } }
    return sl._vl[id];
  }

  /* ─────────── 繪圖 ─────────── */
  function sizeCanvas() {
    const r = cv.getBoundingClientRect(); dpr = window.devicePixelRatio || 1;
    cw = r.width; chh = r.height; cv.width = Math.round(cw * dpr); cv.height = Math.round(chh * dpr);
  }
  let rafOn = false;
  const redraw = () => { if (!rafOn) { rafOn = true; requestAnimationFrame(() => { rafOn = false; draw(); }); } };
  function draw() {
    const sl = cur(), dark = S.bg === 'dark';
    ctx.setTransform(1, 0, 0, 1, 0, 0); ctx.fillStyle = dark ? '#0a1320' : '#ffffff'; ctx.fillRect(0, 0, cv.width, cv.height);
    if (!sl.prims) return;
    const m = M(sl.view);
    ctx.setTransform(m.a * dpr, m.b * dpr, m.c * dpr, m.d * dpr, m.e * dpr, m.f * dpr);
    ctx.lineWidth = 1 / sl.view.k; ctx.lineJoin = 'round'; ctx.lineCap = 'round';
    const solo = S.solo, fade = mechFade(sl);   // ④：圖面調淡，已採用的孔（實心圈）才看得出來
    for (const gr of sl.groups) {
      const me = gr.layer === solo, show = me || sl.vis[gr.layer]; if (!show) continue;
      ctx.globalAlpha = (solo && !me ? 0.1 : 1) * fade; ctx.lineWidth = (me ? 1.8 : 1) / sl.view.k;
      ctx.strokeStyle = colorOf(gr.c); ctx.stroke(gr.path);
    }
    ctx.globalAlpha = fade; ctx.lineWidth = 1 / sl.view.k;
    for (const t of sl.texts) if (sl.vis[t.layer] && t.h * sl.view.k > 4) {
      ctx.save(); ctx.translate(t.x, t.y); ctx.rotate(t.rot); ctx.scale(1, -1); ctx.fillStyle = colorOf(t.c); ctx.font = t.h + 'px sans-serif'; ctx.fillText(t.s, 0, 0); ctx.restore();
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    for (const p of sl.points) if (sl.vis[p.layer]) { const [X, Y] = toS(sl.view, p.x, p.y); ctx.strokeStyle = colorOf(p.c); ctx.lineWidth = 1; ctx.beginPath(); ctx.moveTo(X - 3, Y - 3); ctx.lineTo(X + 3, Y + 3); ctx.moveTo(X + 3, Y - 3); ctx.lineTo(X - 3, Y + 3); ctx.stroke(); }
    ctx.globalAlpha = 1;
    drawOverlay(sl);
  }
  const OV = () => S.bg === 'dark'
    ? { pcb: '#7fd3ff', io: '#00e0c6', lab: '#ffffff', labBg: 'rgba(10,19,32,.85)', amber: '#ffd166', sel: '#ffd166', box: '#7fd3ff', cand: '#ffd166', pt: '#ffffff', hole: '#ff8a3d', holeEdge: '#ffffff', halo: '#0a1320' }
    : { pcb: '#0079c8', io: '#00897b', lab: '#0f1b2d', labBg: 'rgba(255,255,255,.9)', amber: '#b26a00', sel: '#b26a00', box: '#0079c8', cand: '#b26a00', pt: '#0f1b2d', hole: '#c2410c', holeEdge: '#7c2d12', halo: '#ffffff' };
  // ④ 已採用的孔：橘色（避開圖層常用的青／綠／紫；紅色留給錯誤）。底色要跟 draw() 的底色一致（halo＝描在外圈、跟任何線條隔開）
  function label(X, Y, txt, color, bg, align = 'center', size = 12) {
    ctx.font = '600 ' + size + 'px ' + getComputedStyle(document.body).fontFamily;
    const w = ctx.measureText(txt).width + 10, h = size + 8, x = align === 'center' ? X - w / 2 : align === 'right' ? X - w : X;
    ctx.fillStyle = bg; ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, Y - h / 2, w, h, 5) : ctx.rect(x, Y - h / 2, w, h); ctx.fill();
    ctx.fillStyle = color; ctx.textBaseline = 'middle'; ctx.fillText(txt, x + 5, Y + 0.5);
  }
  function polyS(sl, pts, close = true) { ctx.beginPath(); pts.forEach((p, i) => { const [X, Y] = toS(sl.view, p[0], p[1]); i ? ctx.lineTo(X, Y) : ctx.moveTo(X, Y); }); if (close) ctx.closePath(); }
  function drawOverlay(sl) {
    const o = OV(), cal = sl.cal;
    // 對位結果：PCB 外框、I/O 端、左緣、高度方向
    if (cal) {
      const [c0, c1, c2, c3] = cal.corners;
      ctx.setLineDash([7, 5]); ctx.strokeStyle = o.pcb; ctx.lineWidth = 1.5; polyS(sl, cal.corners); ctx.stroke(); ctx.setLineDash([]);
      ctx.strokeStyle = o.io; ctx.lineWidth = 4; polyS(sl, [c0, c1], false); ctx.stroke();
      ctx.lineWidth = 3; ctx.strokeStyle = o.pcb; polyS(sl, [c0, c3], false); ctx.stroke();
      const sc = p => toS(sl.view, p[0], p[1]), mid = (a, b) => [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2];
      const out = (p, dirD, px) => { const a = sc(p), b = sc([p[0] + dirD[0], p[1] + dirD[1]]), l = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1; return [a[0] + (b[0] - a[0]) / l * px, a[1] + (b[1] - a[1]) / l * px]; };
      const nI = [-cal.n[0], -cal.n[1]], zI = [-cal.z[0], -cal.z[1]];
      let p = out(mid(c0, c1), nI, 18); label(p[0], p[1], 'I/O 端（高度 0）', o.io, o.labBg);
      p = out(mid(c3, c2), cal.n, 18); label(p[0], p[1], '遠端（高度 ' + f1(cal.L) + '）', o.lab, o.labBg);
      p = out(mid(c0, c3), zI, 18); label(p[0], p[1], '橫向 0（左緣）', o.pcb, o.labBg);
      p = out(mid(c1, c2), cal.z, 18); label(p[0], p[1], '橫向 ' + f1(cal.W), o.lab, o.labBg);
      // 高度箭頭
      const a = sc(mid(c0, c1)), b = sc(Calib.toDrawing(cal, Math.min(cal.L * 0.25, 60), cal.W / 2));
      ctx.strokeStyle = o.io; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(a[0], a[1]); ctx.lineTo(b[0], b[1]); ctx.stroke();
      const ang = Math.atan2(b[1] - a[1], b[0] - a[0]); ctx.beginPath(); ctx.moveTo(b[0], b[1]); ctx.lineTo(b[0] - 10 * Math.cos(ang - 0.4), b[1] - 10 * Math.sin(ang - 0.4)); ctx.lineTo(b[0] - 10 * Math.cos(ang + 0.4), b[1] - 10 * Math.sin(ang + 0.4)); ctx.closePath(); ctx.fillStyle = o.io; ctx.fill();
      label(b[0], b[1] - 14, '高度 ↑', o.io, o.labBg, 'center', 11);
    }
    // 對位點
    // 外框模式：游標下的那組線、選到的外框與外接矩形、要當 I/O 端的那條邊
    const oc = sl.cfg.mode === 'O' && S.step === 3 ? (S.compHover || (sl.cfg.oc && sl.cfg.oc.io == null ? sl.cfg.oc : null)) : null;
    if (oc) {
      const m = M(sl.view); ctx.setTransform(m.a * dpr, m.b * dpr, m.c * dpr, m.d * dpr, m.e * dpr, m.f * dpr);
      ctx.strokeStyle = o.amber; ctx.lineWidth = 2.5 / sl.view.k; ctx.stroke(oc.path); ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.setLineDash([6, 4]); ctx.strokeStyle = o.amber; ctx.lineWidth = 1.2; polyS(sl, oc.box.corners); ctx.stroke(); ctx.setLineDash([]);
    }
    if (sl.cfg.mode === 'O' && S.step === 3 && S.edgeHover != null && sl.cfg.oc) {
      const cs = sl.cfg.oc.box.corners, a = cs[S.edgeHover], b = cs[(S.edgeHover + 1) % 4];
      ctx.strokeStyle = o.io; ctx.lineWidth = 5; polyS(sl, [a, b], false); ctx.stroke();
      const pa = toS(sl.view, (a[0] + b[0]) / 2, (a[1] + b[1]) / 2); label(pa[0], pa[1] - 16, 'I/O 端？', o.io, o.labBg);
    }
    if ((S.step === 3 || !cal) && sl.cfg.mode !== 'O') sl.cfg.pts.forEach((pt, i) => {
      if (!pt) return; const [X, Y] = toS(sl.view, pt[0], pt[1]);
      ctx.fillStyle = o.amber; ctx.beginPath(); ctx.arc(X, Y, 9, 0, Math.PI * 2); ctx.fill();
      ctx.fillStyle = '#2a1600'; ctx.font = '700 11px ' + getComputedStyle(document.body).fontFamily; ctx.textAlign = 'center'; ctx.textBaseline = 'middle'; ctx.fillText(String(i + 1), X, Y + 0.5); ctx.textAlign = 'left';
    });
    if (S.step === 3 && S.snapV) {
      const [X, Y] = toS(sl.view, S.snapV.p[0], S.snapV.p[1]); ctx.strokeStyle = o.amber; ctx.lineWidth = 2;
      if (S.snapV.virt) {                                   // 虛擬角：兩條板邊延伸（虛線）到交點、菱形記號
        ctx.setLineDash([5, 4]);
        [S.snapV.virt.a, S.snapV.virt.b].forEach(sg => { const e = Math.hypot(sg.x1 - S.snapV.p[0], sg.y1 - S.snapV.p[1]) < Math.hypot(sg.x2 - S.snapV.p[0], sg.y2 - S.snapV.p[1]) ? [sg.x1, sg.y1] : [sg.x2, sg.y2]; polyS(sl, [e, S.snapV.p], false); ctx.stroke(); });
        ctx.setLineDash([]); ctx.beginPath(); ctx.moveTo(X, Y - 8); ctx.lineTo(X + 8, Y); ctx.lineTo(X, Y + 8); ctx.lineTo(X - 8, Y); ctx.closePath(); ctx.stroke();
      } else ctx.strokeRect(X - 6, Y - 6, 12, 12);
    }
    // 目前選的那一列：5G RRU 目前的高度（虛線）
    const row = selRow();
    if (cal && row && Number.isFinite(row.curH)) {
      const a = Calib.toDrawing(cal, row.curH, 0), b = Calib.toDrawing(cal, row.curH, cal.W);
      ctx.setLineDash([4, 4]); ctx.strokeStyle = o.amber; ctx.lineWidth = 1.5; polyS(sl, [a, b], false); ctx.stroke(); ctx.setLineDash([]);
      const p = toS(sl.view, b[0], b[1]); label(p[0] + 6, p[1], '元件設定目前 ' + f1(row.curH), o.amber, o.labBg, 'left', 11);
    }
    // 游標下的外框
    if (S.step === 4 && S.hover && !S.drag) {
      ctx.strokeStyle = o.amber; ctx.lineWidth = 2; ctx.fillStyle = S.bg === 'dark' ? 'rgba(255,209,102,.14)' : 'rgba(178,106,0,.10)';
      polyS(sl, S.hover.pts); ctx.fill(); ctx.stroke();
      const [X, Y] = toS(sl.view, S.hover.cx, S.hover.cy); ctx.beginPath(); ctx.arc(X, Y, 3, 0, Math.PI * 2); ctx.fillStyle = o.amber; ctx.fill();
    }
    // 同外形候選
    if (S.cand && S.cand.slot === sl.id) {
      ctx.setLineDash([5, 4]); ctx.strokeStyle = o.cand; ctx.lineWidth = 2;
      S.cand.loops.forEach(lp => { polyS(sl, lp.pts); ctx.stroke(); }); ctx.setLineDash([]);
    }
    // 點位
    const byRow = new Map(); S.picks.forEach(p => { if (!byRow.has(p.row)) byRow.set(p.row, []); byRow.get(p.row).push(p); });
    for (const [rid, ps] of byRow) {
      const r = rowById(rid); if (!r) continue;
      const num = numbered(rid), col = S.bg === 'dark' ? CAT[r.cat].c : CAT[r.cat].cl, isSel = S.sel.row === rid;
      ps.forEach(p => {
        if (p.slot !== sl.id) return;
        const [X, Y] = toS(sl.view, p.p[0], p.p[1]), n = num.indexOf(p) + 1;
        ctx.strokeStyle = col; ctx.lineWidth = isSel ? 2.2 : 1.6;
        ctx.beginPath(); ctx.moveTo(X - 9, Y); ctx.lineTo(X + 9, Y); ctx.moveTo(X, Y - 9); ctx.lineTo(X, Y + 9); ctx.stroke();
        ctx.beginPath(); ctx.arc(X, Y, 5, 0, Math.PI * 2); ctx.stroke();
        if (S.sel.pick === p.id) { ctx.strokeStyle = o.sel; ctx.lineWidth = 2.5; ctx.beginPath(); ctx.arc(X, Y, 12, 0, Math.PI * 2); ctx.stroke(); }
        label(X + 12, Y - 12, (isSel ? r.name.slice(0, 18) + ' ' : '') + '#' + n, isSel ? o.lab : col, o.labBg, 'left', 11);
      });
    }
    mechOverlay(sl);
    // 拖框
    if (S.drag && S.drag.box) { const d = S.drag; ctx.setLineDash([4, 3]); ctx.strokeStyle = o.box; ctx.lineWidth = 1.5; ctx.strokeRect(Math.min(d.x0, d.x), Math.min(d.y0, d.y), Math.abs(d.x - d.x0), Math.abs(d.y - d.y0)); ctx.setLineDash([]); }
  }

  /* ─────────── 元件來源 ─────────── */
  const rowById = id => S.rows.find(r => r.id === id);
  const selRow = () => rowById(S.sel.row);
  const picksOf = rid => S.picks.filter(p => p.row === rid);
  const numbered = rid => Calib.numberPicks(picksOf(rid).map(p => Object.assign(p, { q: pickQ(p) || { h: 0, w: 0 } })));
  function pickQ(p) { const cal = S.slots[p.slot].cal; return cal ? Calib.toPcb(cal, p.p) : null; }
  const BT_SIDE = { 'Copper Coin': 'filter', 'Thermal Via': 'filter', 'IC top': 'hsk', 'Metal Face': 'hsk', None: 'hsk' };
  /* 5G RRU 交來的元件（cid、名稱、數量、分類、目前的高度與 3D 位置、E-Pad、導熱方式、排除）→ 清單；腔體濾波器、0 顆、排除的略過 */
  function rowsFrom(list) {
    return (list || []).map(c => {
      const name = String(c.name || '').trim() || '(未命名)', qty = Math.round(+c.qty) || 0, s = (c.type || '') + ' ' + name;
      let skip = '';
      if (qty <= 0) skip = '數量 0';
      else if (/filter/i.test(s) && !(c.padL > 0)) skip = '不在 PCB 上（腔體濾波器）';
      else if (c.excluded) skip = '在元件設定被排除（👁）';
      return { id: c.cid || ('n:' + name), cid: c.cid || null, name, qty, cat: c.cat, curH: Number.isFinite(c.curH) ? c.curH : null,
        curW: Array.isArray(c.curW) ? c.curW : null, curL: Array.isArray(c.curL) ? c.curL : null,
        padL: c.padL > 0 ? c.padL : null, padW: c.padW > 0 ? c.padW : null, side: BT_SIDE[c.bt] || null, bt: c.bt || '', skip };
    });
  }
  /* 5G RRU 每次重算都會叫：換了專案（session 不同）→ 全部重來、從工作紀錄還原；同一個專案 → 只更新元件與 PCB 尺寸 */
  function update(data) {
    const fresh = data.session !== S.session;
    S.data = data; S.rows = rowsFrom(data.rows);
    if (fresh) {
      S.session = data.session;
      S.slots = { TOP: newSlot('TOP'), BOTTOM: newSlot('BOTTOM') }; S.slot = 'TOP';
      S.picks = []; S.undo = []; S.redo = []; S.sel = { row: null, pick: null }; S.cand = null; S.hover = null; S.mech = null; S.mechHover = null;
      S.record = data.record ? JSON.parse(JSON.stringify(data.record)) : null;
      goStep(2);
      restoreFromRecord(data.session);
    } else {
      if (data.record) {                                 // 存檔後 5G RRU 補上了圖面路徑
        S.record = JSON.parse(JSON.stringify(data.record));
        SLOTS.forEach(k => { const d = (data.record.drawings || {})[k], sl = S.slots[k]; if (d && sl.meta && d.hash === sl.meta.hash && d.path) sl.meta.path = d.path; });
      }
      S.picks = S.picks.filter(p => rowById(p.row));      // 元件被刪掉了 → 點位也拿掉
      recalAll();
    }
    renderAll();
  }
  /* 從工作紀錄還原：點位（以元件 _cid 對）、每張圖的對位；圖面在 SharePoint → 自動下載；沒有（離線資料庫）→ 請使用者再開同一個檔 */
  async function restoreFromRecord(sess) {
    const rec = S.record; if (!rec) return;
    S.picks = (rec.picks || []).map(pk => {
      const r = S.rows.find(x => pk.cid && x.cid === pk.cid) || S.rows.find(x => x.name === pk.name);
      return r && Array.isArray(pk.p) ? { id: 'p' + (S.seq++), row: r.id, slot: pk.slot, p: pk.p.slice(), src: pk.src || 'point' } : null;
    }).filter(Boolean);
    S.mech = mechFromRecord(rec.mech);
    for (const k of SLOTS) {
      const d = (rec.drawings || {})[k]; if (!d) continue;
      const sl = S.slots[k];
      sl.pending = { name: d.name, size: d.size, hash: d.hash, path: d.path || null, off: d.off || null, cfg: { side: d.side || '', mode: d.mode || 'O', pts: d.pts || [], io: d.io } };
      if (d.path && HOST.fetchDrawing) {
        try {
          S.restoring = true; renderAll();
          const buf = await HOST.fetchDrawing(d.path);
          if (S.session !== sess) return;               // 等下載的時候換了專案
          const pend = sl.pending;                       // openBytes 會把這張圖整個清掉（含 pending）→ 先留著
          await openBytes(sl, d.name, buf);
          sl.meta = { name: d.name, size: d.size, hash: d.hash, path: d.path };
          sl.pending = pend; applyPending(sl);
        } catch (e) { console.warn('[KCP] drawing restore failed:', e); toast(k + ' 圖下載失敗（' + e.message + '）：可以重新開啟同一個檔', true); }
        finally { S.restoring = false; }
      }
    }
    renderAll();
  }
  /* 紀錄裡上次的對位套到剛載入的這張圖（看的面、對位方式、三個角、關掉的圖層） */
  function applyPending(sl) {
    const p = sl.pending; if (!p) return;
    const c = p.cfg || {};
    sl.cfg.side = c.side || ''; sl.cfg.mode = c.mode === 'A' ? 'A' : 'O';
    sl.cfg.pts = (c.pts || []).map(q => [q[0], q[1]]);
    if (sl.cfg.mode === 'O' && sl.cfg.pts.length >= 3) {       // 外框模式：三個角＝外接矩形的 I/O 端兩角＋對角 → 重建矩形（只為了顯示）
      const [A, B, C] = sl.cfg.pts, D = [A[0] + C[0] - B[0], A[1] + C[1] - B[1]];
      sl.cfg.oc = { io: 0, layer: '上次的對位', box: { corners: [A, B, C, D], w: Math.hypot(B[0] - A[0], B[1] - A[1]), h: Math.hypot(C[0] - B[0], C[1] - B[1]) } };
    }
    if (Array.isArray(p.off)) sl.layers.forEach(l => { sl.vis[l.name] = !p.off.includes(l.name); });
    sl.pending = null;
    if (sl.cfg.pts.length >= 3) { solveSlot(sl); if (sl.cal) ioDown(sl); }
  }
  /* 定位工作紀錄（存在共用資料庫 kcp_layouts[專案 id]）：用哪張圖、對位、每顆點在圖上的座標、上次套用的值 */
  const r4 = v => Math.round(v * 1e4) / 1e4, rd1 = v => Math.round(v * 10) / 10;
  function buildRecord(applied) {
    const prev = S.record || {}, drawings = {};
    SLOTS.forEach(k => {
      const sl = S.slots[k], m = sl.meta || sl.pending; if (!m) return;
      const c = sl.meta ? sl.cfg : (sl.pending.cfg || {});
      drawings[k] = { name: m.name, size: m.size, hash: m.hash, path: m.path || null, side: c.side || '', mode: c.mode || 'O',
        pts: (c.pts || []).map(q => [r4(q[0]), r4(q[1])]), off: sl.meta ? sl.layers.filter(l => !sl.vis[l.name]).map(l => l.name) : (m.off || null) };
    });
    const picks = S.picks.map(p => { const r = rowById(p.row); return r ? { cid: r.cid, name: r.name, slot: p.slot, p: [r4(p.p[0]), r4(p.p[1])], src: p.src } : null; }).filter(Boolean);
    const rec = { v: 1, drawings, picks, applied: applied || prev.applied || null };
    if (S.mech) rec.mech = { slot: S.mech.slot,
      holes: S.mech.holes.map(h => ({ p: [r4(h.p[0]), r4(h.p[1])], ru: r4(h.ru), rgu: r4(h.rgu || h.ru), on: !!h.on, src: h.src, layers: h.layers || [] })),
      notches: S.mech.notches.map(n => ({ p: [r4(n.p[0]), r4(n.p[1])], ru: r4(n.ru), on: !!n.on, src: n.src, layer: n.layer || '' })) };
    return rec;
  }
  function mechFromRecord(m) {
    if (!m || !SLOTS.includes(m.slot)) return null;
    const ok = x => x && Array.isArray(x.p) && x.p.length === 2 && x.ru > 0;
    return { slot: m.slot,
      holes: (m.holes || []).filter(ok).map(h => ({ id: 'm' + (S.seq++), p: h.p.slice(), ru: +h.ru, rgu: +(h.rgu || h.ru), on: !!h.on, src: h.src || 'auto', layers: h.layers || [] })),
      notches: (m.notches || []).filter(ok).map(n => ({ id: 'm' + (S.seq++), p: n.p.slice(), ru: +n.ru, on: !!n.on, src: n.src || 'auto', layer: n.layer || '' })) };
  }
  function emitRecord(applied) {
    if (S.restoring) return;
    S.record = buildRecord(applied);
    if (HOST.onRecord) HOST.onRecord(JSON.parse(JSON.stringify(S.record)));
  }
  /* 套用到 5G RRU：每一列的元件相對高度（最高那顆）、每顆橫向、高度差 > 2 mm 時每顆的長度位置 */
  function applyTo5G() {
    const rs = resultRows().filter(x => x.ps.length), mp = mechPayload();
    if (!rs.length && !mp) return toast('還沒點任何元件', true);
    const payload = rs.map(({ r, ps, s }) => {
      const posW = Array(r.qty).fill(null), posL = s.perInstance ? Array(r.qty).fill(null) : null;
      ps.slice(0, r.qty).forEach((x, i) => { posW[i] = rd1(x.q.w); if (posL) posL[i] = rd1(x.q.h); });
      return { cid: r.cid, name: r.name, height: rd1(s.height), posW, posL, placed: ps.length, qty: r.qty,
        files: [...new Set(ps.map(x => (S.slots[x.p.slot].meta || {}).name).filter(Boolean))] };
    });
    const msg = HOST.onApply ? HOST.onApply(payload, mp || undefined) : '';
    const applied = { at: new Date().toISOString(), rows: Object.fromEntries(payload.filter(p => p.cid).map(p => [p.cid, { h: p.height, w: p.posW, l: p.posL }])) };
    if (mp) applied.mech = { holes: mp.holes.length, notches: mp.notches.length };
    else if (S.record && S.record.applied && S.record.applied.mech) applied.mech = S.record.applied.mech;
    emitRecord(applied);
    toast(msg || '已套用到 5G RRU');
    renderAll();
  }


  /* ─────────── ④ 螺絲孔與缺口（機構圖 → 3D）───────────
     PCB 鎖附孔：板內的圓，依孔徑分組（預設採用 M2.5～M4 的過孔）；板邊缺口：板框上凹進板內的圓弧＝外殼牆往內凸的螺絲柱。
     找的規則在 calib.js（findHoles／findNotches，有單元測試）；這裡只管哪些採用、畫在圖上、交給 5G RRU。
     座標跟元件一樣走 Calib.toPcb（高度＝距 I/O 端板邊、橫向＝距左緣），3D 用同一套。 */
  const EDGE_N = ['左邊', '遠端', '右邊', 'I/O 端'], CORNER_N = ['I/O 端左角', '遠端左角', '遠端右角', 'I/O 端右角'];
  const mechSl = () => (S.mech ? S.slots[S.mech.slot] : null);
  const mechCal = () => { const sl = mechSl(); return sl && sl.cal ? sl.cal : null; };
  const holeD = (h, cal) => 2 * h.ru * cal.s, holeRing = (h, cal) => 2 * (h.rgu || h.ru) * cal.s;
  function mechDetect(sid) {
    const sl = S.slots[sid]; if (!sl || !sl.cal) return false;
    const cal = sl.cal, s = cal.s;
    const holes = Calib.findHoles(sl.prims, cal), defK = new Set(Calib.holeGroups(holes).filter(g => g.def).map(g => g.key));
    const notches = Calib.findNotches(sl.prims, cal, { prefer: ly => DXF.layerKind(ly).grp === 'board' });
    S.mech = { slot: sid,
      holes: holes.map(h => ({ id: 'm' + (S.seq++), p: h.p.slice(), ru: h.d / 2 / s, rgu: h.ring / 2 / s, on: defK.has(Calib.holeKey(h.d)), src: 'auto', layers: h.layers })),
      notches: notches.map(n => ({ id: 'm' + (S.seq++), p: n.p.slice(), ru: n.r / s, on: true, src: 'auto', layer: n.layer })) };
    S.mechHover = null; emitRecord();
    return true;
  }
  /* 圖上每一個記號的 5G RRU 座標與尺寸（mm）；notch 另帶在哪一邊 */
  function mechItems() {
    const cal = mechCal(); if (!cal) return { holes: [], notches: [] };
    return {
      holes: S.mech.holes.map(h => ({ it: h, q: Calib.toPcb(cal, h.p), d: holeD(h, cal), ring: holeRing(h, cal) })),
      notches: S.mech.notches.map(n => { const q = Calib.toPcb(cal, n.p), r = n.ru * cal.s; return Object.assign({ it: n, q, r }, Calib.notchEdge(q, r, cal.L, cal.W)); }),
    };
  }
  const notchWhere = n => n.corner ? CORNER_N[n.k] : EDGE_N[n.k];
  /* 交給 5G RRU 的（只有採用的）：holes＝[h, w, 孔徑, 焊盤外徑]、notches＝[h, w, 半徑]（mm，0.01） */
  const rd2 = v => Math.round(v * 100) / 100;
  function mechPayload() {
    if (!S.mech) return null;
    const cal = mechCal(); if (!cal) return null;
    const m = mechItems();
    return { slot: S.mech.slot, file: (mechSl().meta || {}).name || '',
      holes: m.holes.filter(x => x.it.on).map(x => [rd2(x.q.h), rd2(x.q.w), rd2(x.d), rd2(x.ring)]),
      notches: m.notches.filter(x => x.it.on).map(x => [rd2(x.q.h), rd2(x.q.w), rd2(x.r)]) };
  }
  /* 圖上點一下：點到記號＝採用／不用；沒點到記號 → 點到的是圓（板內）＝加一個孔、圓弧（或跨板邊的圓）＝加一個缺口 */
  function mechHit(sl, X, Y) {
    if (!S.mech || S.mech.slot !== sl.id) return null;
    let best = null, bd = Infinity;
    S.mech.holes.concat(S.mech.notches).forEach(it => {
      const c = toS(sl.view, it.p[0], it.p[1]), d = Math.hypot(c[0] - X, c[1] - Y), r = Math.max(9, it.ru * sl.view.k + 4);
      if (d <= r && d < bd) { bd = d; best = it; }
    });
    return best;
  }
  function mechCircleAt(sl, P) {
    const i = nearestPrim(sl, P[0], P[1], 10 / sl.view.k); if (i == null) return null;
    const p = sl.prims[i], c = Calib.circleOf(p);
    if (c) return c;
    if (p.k === 'A') return { cx: p.cx, cy: p.cy, r: p.r, arc: true };
    if (p.k === 'P' && p.arcs && p.arcs.length) {
      let best = null, bd = Infinity;
      p.arcs.forEach(a => { const d = Math.abs(Math.hypot(P[0] - a.cx, P[1] - a.cy) - a.r); if (d < bd) { bd = d; best = a; } });
      return best ? { cx: best.cx, cy: best.cy, r: best.r, arc: true } : null;
    }
    return null;
  }
  function mechClick(sl, X, Y) {
    if (!sl.cal) return toast('這張圖還沒對位 → 先到 ② 對位', true);
    if (!S.mech || S.mech.slot !== sl.id) { if (!mechDetect(sl.id)) return; renderAll(); toast('改用 ' + sl.id + ' 圖找螺絲孔與缺口'); return; }
    const hit = mechHit(sl, X, Y);
    if (hit) { hit.on = !hit.on; emitRecord(); renderMech(); redraw(); return; }
    const P = toD(sl.view, X, Y), c = mechCircleAt(sl, P);
    if (!c) return toast('這裡沒有圓或圓弧：點孔的圓、或板邊缺口的圓弧', true);
    const cal = sl.cal, q = Calib.toPcb(cal, [c.cx, c.cy]), r = c.r * cal.s, inD = Math.min(q.h, cal.L - q.h, q.w, cal.W - q.w);
    if (!c.arc && inD > r + 0.2) {
      if (2 * r > Calib.HOLE_D[1] * 2) return toast('這個圓 Ø' + f1(2 * r) + ' mm 太大，不像鎖附孔', true);
      S.mech.holes.push({ id: 'm' + (S.seq++), p: [c.cx, c.cy], ru: c.r, rgu: c.r, on: true, src: 'click', layers: [] });
      toast('加了一個孔 Ø' + f1(2 * r) + '（高度 ' + f1(q.h) + '、橫向 ' + f1(q.w) + '）');
    } else {
      if (inD < -r || inD > r) return toast('這個圓弧不在板邊（圓心離板邊 ' + f1(Math.abs(inD)) + ' mm、半徑 ' + f1(r) + '）', true);
      if (r < 1.5 || r > 30) return toast('這個圓弧半徑 ' + f1(r) + ' mm，不像外殼螺絲柱的缺口', true);
      S.mech.notches.push({ id: 'm' + (S.seq++), p: [c.cx, c.cy], ru: c.r, on: true, src: 'click', layer: '' });
      toast('加了一個缺口 R' + f1(r) + '（' + notchWhere(Calib.notchEdge(q, r, cal.L, cal.W)) + '）');
    }
    emitRecord(); renderMech(); redraw();
  }
  function renderMech() {
    const src = $('#mech-src'), sl = mechSl(), cal = mechCal();
    const cals = SLOTS.filter(k => S.slots[k].cal);
    $('#mh-groups').innerHTML = $('#mn-list').innerHTML = '';
    $('#mh-cnt').textContent = $('#mn-cnt').textContent = $('#mech-cnt').textContent = '';
    if (!cals.length && !S.mech) { src.className = 'card warn'; src.innerHTML = '還沒有對位好的圖 → 先到 ② 對位'; render3dState(); return; }
    if (S.mech && !cal) {
      src.className = 'card warn';
      src.innerHTML = '上次從 <b>' + S.mech.slot + ' 圖</b>抓了 ' + S.mech.holes.filter(h => h.on).length + ' 個孔、' + S.mech.notches.filter(n => n.on).length + ' 個缺口；' +
        (sl && sl.prims ? '這張圖還沒對位 → 先到 ② 對位' : '這張圖還沒載入（① 開同一個檔就會還原）');
      render3dState(); return;
    }
    if (!S.mech) { src.className = 'card'; src.innerHTML = '<button type="button" class="btn sm primary" id="mech-find">從 ' + esc(cur().cal ? S.slot : cals[0]) + ' 圖找</button>'; render3dState(); return; }
    const other = SLOTS.find(k => k !== S.mech.slot && S.slots[k].cal);
    src.className = 'card';
    src.innerHTML = '取自 <b>' + esc(S.mech.slot) + ' 圖</b>' + (sl.meta ? '（' + esc(sl.meta.name) + '）' : '') +
      (S.slot !== S.mech.slot ? '<div class="warn-t">畫面上是 ' + esc(S.slot) + ' 圖：切到 ' + esc(S.mech.slot) + ' 圖才看得到記號</div>' : '') +
      (other ? '<div class="btn-row tight"><button type="button" class="btn sm" id="mech-other" data-slot="' + other + '">改用 ' + other + ' 圖重新找</button></div>' : '');
    const m = mechItems(), on = x => x.it.on;
    // 孔：依孔徑分組（0.1 mm）
    const gs = new Map();
    m.holes.forEach(x => { const k = Calib.holeKey(x.d); if (!gs.has(k)) gs.set(k, { key: k, d: +k, ls: [], ring: 0, layers: new Set(), click: 0 }); const g = gs.get(k); g.ls.push(x); g.ring = Math.max(g.ring, x.ring); (x.it.layers || []).forEach(l => g.layers.add(l)); if (x.it.src === 'click') g.click++; });
    const glist = [...gs.values()].sort((a, b) => b.ls.length - a.ls.length || a.d - b.d);
    $('#mh-cnt').textContent = m.holes.length ? '採用 ' + m.holes.filter(on).length + '／' + m.holes.length : '';
    $('#mh-groups').innerHTML = glist.length ? glist.map(g => {
      const n = g.ls.filter(on).length;
      return '<li data-mgk="' + g.key + '"><label><input type="checkbox" data-mg="' + g.key + '"' + (n === g.ls.length ? ' checked' : '') + (n && n < g.ls.length ? ' data-mixed="1"' : '') + '>' +
        '<span class="mt"><b>Ø' + esc(g.key) + ' mm × ' + g.ls.length + '</b><small>' + esc([g.ring > g.d + 0.3 ? '焊盤 Ø' + f1(g.ring) : '', [...g.layers].join('、'), g.click ? '手動加 ' + g.click : ''].filter(Boolean).join(' · ')) + '</small></span>' +
        '<span class="mc">' + n + '</span></label></li>';
    }).join('') : '<li class="empty">沒找到板內的圓孔（Ø' + Calib.HOLE_D[0] + '～' + Calib.HOLE_D[1] + '）</li>';
    $$('#mh-groups input[data-mixed]').forEach(i => { i.indeterminate = true; });
    $('#mn-cnt').textContent = m.notches.length ? '採用 ' + m.notches.filter(on).length + '／' + m.notches.length : '';
    $('#mn-list').innerHTML = m.notches.length ? m.notches.map(x => '<li data-mid="' + x.it.id + '"' + (S.mechHi === x.it.id ? ' class="hi"' : '') + '><label><input type="checkbox" data-mn="' + x.it.id + '"' + (x.it.on ? ' checked' : '') + '>' +
      '<span class="mt"><b>R' + f1(x.r) + ' · ' + esc(notchWhere(x)) + '</b><small>高 ' + f1(x.q.h) + ' · 橫 ' + f1(x.q.w) + (x.it.src === 'click' ? ' · 手動加' : x.it.layer ? ' · ' + esc(x.it.layer) : '') + '</small></span></label></li>').join('')
      : '<li class="empty">沒找到板邊的圓弧缺口（R' + Calib.NOTCH_R[0] + '～' + Calib.NOTCH_R[1] + '）</li>';
    const nh = m.holes.filter(on).length, nn = m.notches.filter(on).length;
    $('#mech-cnt').textContent = '孔 ' + nh + ' · 缺口 ' + nn;
    render3dState();
  }
  /* 3D 目前用的是什麼（5G RRU 交來的 layout3d.mech 摘要）＋清除 */
  function render3dState() {
    const box = $('#mech-3d'), m = S.data && S.data.mech3d;
    box.className = 'card';
    box.innerHTML = m ? '3D 目前：<b>照機構圖</b>（板邊缺口 ' + m.notches + '、PCB 鎖附孔 ' + m.holes + (m.file ? '；' + esc(m.file) : '') + '）' +
        '<div class="btn-row tight"><button type="button" class="btn sm" id="mech-clear" title="3D 的螺絲柱、缺口、PCB 鎖附孔回到自動規則（要按「💾 儲存專案」才寫進資料庫）">清除（3D 回到自動）</button></div>'
      : '3D 目前：<b>自動</b>（照 3D 自己的規則；到 ⑤ 套用才會換成機構圖的）';
  }
  /* ④ 時把圖面調淡（mechDim，預設開）：只在這張圖有找過孔、已對位時 */
  function mechFade(sl) { return S.step === 6 && S.mechDim && S.mech && S.mech.slot === sl.id && sl.cal ? 0.28 : 1; }
  function mechOverlay(sl) {
    if (!S.mech || S.mech.slot !== sl.id || !sl.cal || (S.step !== 6 && S.step !== 5)) return;
    const o = OV(), dim = S.bg === 'dark' ? 'rgba(180,200,220,.55)' : 'rgba(80,90,110,.55)', k = sl.view.k;
    S.mech.holes.forEach(h => {
      const [X, Y] = toS(sl.view, h.p[0], h.p[1]), r = Math.max(3, h.ru * k), hi = S.mechHover === h.id;
      if (!h.on) {          // 不用：灰色細虛線圈
        ctx.setLineDash([3, 3]); ctx.strokeStyle = dim; ctx.lineWidth = hi ? 2.5 : 1.2;
        ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
        return;
      }
      // 採用：實心環（DXF 全是細線，實心的東西一眼就跳出來）＝焊盤外徑、最小 6 px（整張板子縮小時也看得到）；中間挖空＝孔本身（放大時看得到底下的圖面）
      const R = Math.max(6, (h.rgu || h.ru) * k + 1.5) + (hi ? 2 : 0), ri = Math.min(R - 3, Math.max(1.5, r));
      ctx.beginPath(); ctx.arc(X, Y, R, 0, Math.PI * 2); ctx.lineWidth = 4; ctx.strokeStyle = o.halo; ctx.stroke();
      ctx.beginPath(); ctx.arc(X, Y, R, 0, Math.PI * 2); ctx.arc(X, Y, ri, 0, Math.PI * 2, true);
      ctx.fillStyle = o.hole; ctx.globalAlpha = 0.92; ctx.fill('evenodd'); ctx.globalAlpha = 1;
      ctx.beginPath(); ctx.arc(X, Y, R, 0, Math.PI * 2); ctx.lineWidth = hi ? 2.5 : 1.5; ctx.strokeStyle = o.holeEdge; ctx.stroke();
    });
    S.mech.notches.forEach(n => {
      const [X, Y] = toS(sl.view, n.p[0], n.p[1]), r = Math.max(4, n.ru * k), hi = S.mechHover === n.id || S.mechHi === n.id;
      ctx.setLineDash(n.on ? [6, 4] : [3, 4]); ctx.strokeStyle = n.on ? o.amber : dim; ctx.lineWidth = hi ? 3 : n.on ? 2 : 1.2;
      ctx.beginPath(); ctx.arc(X, Y, r, 0, Math.PI * 2); ctx.stroke(); ctx.setLineDash([]);
      ctx.beginPath(); ctx.moveTo(X - 5, Y); ctx.lineTo(X + 5, Y); ctx.moveTo(X, Y - 5); ctx.lineTo(X, Y + 5); ctx.stroke();
      if (n.on && r > 14) label(X, Y - r - 10, 'R' + f1(n.ru * sl.cal.s), o.amber, o.labBg, 'center', 10);
    });
  }
  function mechTip(sl, X, Y) {
    const it = mechHit(sl, X, Y); S.mechHover = it ? it.id : null;
    const cal = sl.cal;
    if (it) {
      const q = Calib.toPcb(cal, it.p), isH = S.mech.holes.includes(it);
      return (isH ? '孔 Ø' + f2(holeD(it, cal)) + (holeRing(it, cal) > holeD(it, cal) + 0.3 ? ' · 焊盤 Ø' + f1(holeRing(it, cal)) : '') : '缺口 R' + f2(it.ru * cal.s) + ' · ' + notchWhere(Calib.notchEdge(q, it.ru * cal.s, cal.L, cal.W))) +
        '<br>高度 ' + f1(q.h) + ' · 橫向 ' + f1(q.w) + ' · ' + (it.on ? '<span class="ok">採用</span>（點一下：不用）' : '不用（點一下：採用）');
    }
    const c = mechCircleAt(sl, toD(sl.view, X, Y));
    if (c) { const q = Calib.toPcb(cal, [c.cx, c.cy]), r = c.r * cal.s, inD = Math.min(q.h, cal.L - q.h, q.w, cal.W - q.w);
      return '點一下加進來：' + (!c.arc && inD > r + 0.2 ? '孔 Ø' + f2(2 * r) : '缺口 R' + f2(r)) + '<br>高度 ' + f1(q.h) + ' · 橫向 ' + f1(q.w); }
    return '';
  }

  /* ─────────── 對位 ─────────── */
  function calSteps(sl) {
    const c = sl.cfg;
    if (c.mode === 'O') return ['點一下 PCB 外框（板框線上任一處）', '點一下 I/O 端那一條邊（靠近那條邊點）'];
    return ['I/O 端板邊的一個角', 'I/O 端板邊的另一個角', '遠端（對面）任一個角'];
  }
  function solveSlot(sl) {
    const c = sl.cfg;
    if (!sl.prims) { sl.cal = null; sl.calRes = null; return; }
    const r = Calib.solve({ mode: 'A', side: c.side, L: L(), W: W(), unit: sl.unit, pts: c.pts });   // 外框模式＝由外接矩形推出三個角
    sl.calRes = r; sl.cal = r.ok ? r : null;
  }
  /* 對位已完成（而且成功）→ 不再接受點選（避免不小心點到就重來）；要重來按「重新點」 */
  const calDone = sl => !!sl.cal && (sl.cfg.mode === 'O' ? !!(sl.cfg.oc && sl.cfg.oc.io != null) : sl.cfg.pts.length >= 3);
  function recalAll() { SLOTS.forEach(k => { const sl = S.slots[k]; if (sl.cfg.pts.length >= 3) solveSlot(sl); }); }
  function calClick(sl, pt) {
    const c = sl.cfg;
    if (c.pts.length >= 3) c.pts = [];
    c.pts.push(pt);
    if (c.pts.length === 3) {
      solveSlot(sl);
      if (sl.cal) { ioDown(sl); S.snapV = null; $('#tag').hidden = true; toast(sl.calRes.warns.length ? '對位完成（有 ' + sl.calRes.warns.length + ' 項提醒，見左邊）' : '對位完成 ✓  下一步：定位元件'); }
    }
    renderCal(); renderSteps(); redraw(); emitRecord();
    if (c.pts.length === 3) { const box = $('#cal-res'); if (!box.hidden) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }   // 結果卡片常在側欄下方看不到
  }
  /* 點 PCB 外框：第一下選外框（端點相接的整組線，缺口、圓角都在裡面）→ 外接矩形；第二下選 I/O 端那條邊 */
  function calClickOutline(sl, P) {
    const c = sl.cfg;
    if (!c.oc || c.oc.io != null) {
      const hit = nearestPrim(sl, P[0], P[1], 10 / sl.view.k);
      if (hit == null) { toast('沒點到線：請點在板框的線上', true); return; }
      c.oc = Object.assign({}, outlineOf(sl, hit), { io: null }); c.pts = []; sl.cal = null; sl.calRes = null;
      const mm = v => f1(v * sl.unit);
      if (c.oc.box.w * sl.unit < 20 || c.oc.box.h * sl.unit < 20) toast('這組線只有 ' + mm(c.oc.box.w) + ' × ' + mm(c.oc.box.h) + ' mm，不像 PCB 外框：請點板框的線', true);
    } else {
      c.oc.io = Calib.nearestEdge(c.oc.box.corners, P);
      c.pts = Calib.rectPts(c.oc.box.corners, c.oc.io);
      solveSlot(sl);
      if (sl.cal) { ioDown(sl); toast(sl.calRes.warns.length ? '對位完成（有 ' + sl.calRes.warns.length + ' 項提醒，見左邊）' : '對位完成 ✓  下一步：定位元件'); }
    }
    S.compHover = null; S.edgeHover = null; if (sl.cal) $('#tag').hidden = true;
    renderCal(); renderSteps(); redraw(); emitRecord();
    if (c.pts.length === 3) { const box = $('#cal-res'); if (!box.hidden) box.scrollIntoView({ block: 'nearest', behavior: 'smooth' }); }
  }
  /* 圖元格網（點選板框線）、端點相接的分組、長直線（虛擬角）：第一次用到才建 */
  function primBox(p) {
    if (p.k === 'L') return [Math.min(p.x1, p.x2), Math.min(p.y1, p.y2), Math.max(p.x1, p.x2), Math.max(p.y1, p.y2)];
    if (p.k === 'A' || p.k === 'C') return [p.cx - p.r, p.cy - p.r, p.cx + p.r, p.cy + p.r];
    if (p.k === 'P') { let a = Infinity, b = Infinity, c = -Infinity, d = -Infinity; p.pts.forEach(([x, y]) => { a = Math.min(a, x); b = Math.min(b, y); c = Math.max(c, x); d = Math.max(d, y); }); return [a, b, c, d]; }
    return null;
  }
  function gridOf(items, boxOf, cs) {
    const g = new Map(), big = [];
    items.forEach((it, i) => {
      const b = boxOf(it); if (!b) return;
      const gx0 = Math.floor(b[0] / cs), gx1 = Math.floor(b[2] / cs), gy0 = Math.floor(b[1] / cs), gy1 = Math.floor(b[3] / cs);
      if ((gx1 - gx0 + 1) * (gy1 - gy0 + 1) > 400) { big.push(i); return; }
      for (let gx = gx0; gx <= gx1; gx++) for (let gy = gy0; gy <= gy1; gy++) { const k = gx + ',' + gy; if (!g.has(k)) g.set(k, []); g.get(k).push(i); }
    });
    return { cs, g, big, near(x, y, r) { const out = new Set(big); for (let gx = Math.floor((x - r) / cs); gx <= Math.floor((x + r) / cs); gx++) for (let gy = Math.floor((y - r) / cs); gy <= Math.floor((y + r) / cs); gy++) (g.get(gx + ',' + gy) || []).forEach(i => out.add(i)); return out; } };
  }
  const extMax = sl => Math.max(sl.ext.x1 - sl.ext.x0, sl.ext.y1 - sl.ext.y0) || 1;
  function nearestPrim(sl, x, y, R) {
    if (!sl.pgrid) sl.pgrid = gridOf(sl.prims, primBox, extMax(sl) / 256);
    let best = null, bd = R;
    for (const i of sl.pgrid.near(x, y, R)) { const p = sl.prims[i]; if (!sl.vis[p.layer] || p.k === 'T' || p.k === 'X') continue; const d = DXF.distToPrim(p, x, y); if (d <= bd) { bd = d; best = i; } }
    return best;
  }
  function outlineOf(sl, primIdx) {
    if (!sl.comp) sl.comp = DXF.components(sl.prims, 0.01 / sl.unit);     // 端點差 0.01 mm 內算相接（CAD 匯出常有極小的縫）
    if (!sl.outlines) sl.outlines = new Map();
    const id = sl.comp[primIdx];
    if (sl.outlines.has(id)) return sl.outlines.get(id);
    const pts = [], segs = [], path = new Path2D();
    sl.prims.forEach((p, i) => {
      if (sl.comp[i] !== id) return;
      DXF.primPts(p).forEach(q => pts.push(q));
      if (p.k === 'L') { segs.push([p.x1, p.y1, p.x2, p.y2]); path.moveTo(p.x1, p.y1); path.lineTo(p.x2, p.y2); }
      else if (p.k === 'A') { path.moveTo(p.cx + p.r * Math.cos(p.a0), p.cy + p.r * Math.sin(p.a0)); path.arc(p.cx, p.cy, p.r, p.a0, p.a1, false); }
      else if (p.k === 'C') { path.moveTo(p.cx + p.r, p.cy); path.arc(p.cx, p.cy, p.r, 0, Math.PI * 2); }
      else if (p.k === 'P') { p.pts.forEach((q, j) => { if (j) segs.push([p.pts[j - 1][0], p.pts[j - 1][1], q[0], q[1]]); j ? path.lineTo(q[0], q[1]) : path.moveTo(q[0], q[1]); }); if (p.closed) path.closePath(); }
    });
    const o = { id, layer: sl.prims[primIdx].layer, box: Calib.orientedBox(pts, Calib.edgeAngle(segs)), path };
    sl.outlines.set(id, o); return o;
  }
  /* 虛擬角：角被螺絲孔閃避吃掉時，兩條板邊延伸的交點 */
  function virtualAt(sl, x, y, R) {
    const D = 40 / sl.unit;                                          // 板邊在角附近 40 mm 內結束
    if (!sl.sgrid) { sl.segs = DXF.straightSegs(sl.prims, 8 / sl.unit); sl.sgrid = gridOf(sl.segs, s => [Math.min(s.x1, s.x2) - D, Math.min(s.y1, s.y2) - D, Math.max(s.x1, s.x2) + D, Math.max(s.y1, s.y2) + D], extMax(sl) / 64); }
    const cand = [...sl.sgrid.near(x, y, 0)].map(i => sl.segs[i]).filter(s => sl.vis[s.layer]);
    return DXF.virtualCorner(cand, x, y, R, D);
  }
  function snapAt(sl, P) {
    const R = 12 / sl.view.k, v = virtualAt(sl, P[0], P[1], R);
    if (v) return { p: v.p, virt: v };
    const q = nearestVertex(sl, P[0], P[1], R);
    return q ? { p: [q[0], q[1]] } : null;
  }
  function ioDown(sl) {
    if (!sl.cal) return;
    if (cw < 50) { sl.view.rot = Math.PI / 2 - Math.atan2(sl.cal.n[1], sl.cal.n[0]); sl.fitted = false; return; }   // 分頁沒在畫面上：先記方向，看得到時再對焦
    const v = sl.view, cx = SAFE.l + (cw - SAFE.l - SAFE.r) / 2, cy = SAFE.t + (chh - SAFE.t - SAFE.b) / 2, P = toD(v, cx, cy);
    v.rot = Math.PI / 2 - Math.atan2(sl.cal.n[1], sl.cal.n[0]);
    anchor(v, P, cx, cy); redraw();
  }

  /* ─────────── 定位 ─────────── */
  function rowOrder() { return ['RF', 'Digital', 'PWR'].flatMap(c => S.rows.filter(r => r.cat === c)); }
  function nextUnplaced(fromId) {
    const rs = rowOrder().filter(r => !r.skip), i0 = Math.max(0, rs.findIndex(r => r.id === fromId));
    for (let k = 0; k < rs.length; k++) { const r = rs[(i0 + k) % rs.length]; if (picksOf(r.id).length < r.qty) return r; }
    return null;
  }
  function addPicks(list, label) {
    list.forEach(p => { p.id = 'p' + (S.seq++); S.picks.push(p); });
    S.undo.push({ add: list.slice(), del: [] }); S.redo = [];
    afterPick(list[list.length - 1], label); emitRecord();
  }
  function afterPick(last) {
    const r = rowById(last.row);
    S.sel.pick = last.id;
    if (r && picksOf(r.id).length >= r.qty) { const n = nextUnplaced(r.id); if (n && n.id !== r.id) { S.sel.row = n.id; S.sel.pick = null; } }
    renderRows(); renderSteps(); redraw();
  }
  function placeAt(sl, pt, src, extra = {}) {
    const r = selRow();
    if (!sl.cal) return toast('這張圖還沒對位 → 先到 ② 對位', true);
    if (!r) return toast('先在左邊選一個元件', true);
    if (r.skip) return toast('這一列不需要定位（' + r.skip + '）', true);
    if (picksOf(r.id).length >= r.qty) { const n = nextUnplaced(r.id); if (n) { S.sel.row = n.id; renderRows(); return toast('「' + r.name + '」已經點滿 ' + r.qty + ' 顆，改點「' + n.name + '」'); } return toast('全部元件都點完了 ✓ 下一步：④ 螺絲孔與缺口（可略過）→ ⑤ 套用'); }
    const q = Calib.toPcb(sl.cal, pt);
    if (!Calib.inside(sl.cal, q)) toast('這一點在 PCB 外面（高度 ' + f1(q.h) + '、橫向 ' + f1(q.w) + '）。確定點對了嗎？可以按 Ctrl+Z 復原', true);
    S.cand = null;
    addPicks([Object.assign({ row: r.id, slot: sl.id, p: pt, src }, extra)]);
    if (extra.loop) findCands(sl, r, extra.loop);
  }
  function usedNear(sl, x, y) { const tol = 1 / (sl.cal ? sl.cal.s : 1); return S.picks.some(p => p.slot === sl.id && Math.hypot(p.p[0] - x, p.p[1] - y) < tol); }
  function findCands(sl, r, lp) {
    const left = r.qty - picksOf(r.id).length; if (left <= 0) { renderCand(); return; }
    const same = sl.loops.filter(o => o !== lp && o.layer === lp.layer && DXF.sameShape(o, lp) && !usedNear(sl, o.cx, o.cy) && Calib.inside(sl.cal, Calib.toPcb(sl.cal, [o.cx, o.cy]), 1));
    // 同一個中心只留一個（例：絲印裡外兩圈）
    const uniq = []; same.forEach(o => { if (!uniq.some(u => Math.hypot(u.cx - o.cx, u.cy - o.cy) < 0.01)) uniq.push(o); });
    S.cand = uniq.length ? { slot: sl.id, row: r.id, loops: uniq, left } : null;
    renderCand(); redraw();
  }
  function acceptCand() {
    const c = S.cand; if (!c || c.loops.length !== c.left) return false;
    const sl = S.slots[c.slot];
    addPicks(c.loops.map(lp => ({ row: c.row, slot: c.slot, p: [lp.cx, lp.cy], src: 'loop', size: [lp.w, lp.h], layer: lp.layer })));
    S.cand = null; renderCand(); toast('已採用 ' + c.loops.length + ' 個同外形'); return true;
  }
  function delPick(id) {
    const p = S.picks.find(x => x.id === id); if (!p) return;
    S.picks = S.picks.filter(x => x !== p); S.undo.push({ add: [], del: [p] }); S.redo = [];
    if (S.sel.pick === id) S.sel.pick = null; S.cand = null; renderAll(); emitRecord();
  }
  function undo() {
    const a = S.undo.pop(); if (!a) return toast('沒有可以復原的動作');
    S.picks = S.picks.filter(p => !a.add.includes(p)).concat(a.del); S.redo.push(a); S.cand = null; renderAll(); emitRecord();
  }
  function redo() {
    const a = S.redo.pop(); if (!a) return;
    S.picks = S.picks.filter(p => !a.del.includes(p)).concat(a.add); S.undo.push(a); renderAll(); emitRecord();
  }

  /* ─────────── 畫面：步驟、面板 ─────────── */
  function stepDone(n) {
    const rowsOk = S.rows.some(r => !r.skip);
    if (n === 1) return L() > 0 && W() > 0 && rowsOk;
    if (n === 2) return SLOTS.some(k => S.slots[k].prims);
    if (n === 3) return SLOTS.some(k => S.slots[k].cal);
    if (n === 4) return rowsOk && S.rows.filter(r => !r.skip).every(r => picksOf(r.id).length >= r.qty);
    if (n === 6) return !!(S.mech && mechCal() && (S.mech.holes.some(h => h.on) || S.mech.notches.some(x => x.on)));
    return false;
  }
  function renderSteps() {
    $$('.steps button').forEach(b => { const n = +b.dataset.step; b.classList.toggle('done', stepDone(n) && n !== S.step); if (n === S.step) b.setAttribute('aria-current', 'step'); else b.removeAttribute('aria-current'); });
    $$('[data-slotname]').forEach(e => { e.textContent = S.slot + ' 圖'; });
    $$('.slot-tabs button').forEach(b => b.setAttribute('aria-selected', String(b.dataset.slot === S.slot)));
    SLOTS.forEach(k => { const sl = S.slots[k], e = $('[data-fname="' + k + '"]'); e.textContent = sl.file ? (sl.cal ? '✓ ' : '') + sl.file : '未載入'; });
    const sl = cur();
    $('#drop').hidden = !!sl.prims; $('#t-pcb').disabled = $('#t-up').disabled = !sl.cal;
    renderHint();
  }
  function goStep(n) {
    S.step = n; S.zoomBox = false; $('#t-zoom').setAttribute('aria-pressed', 'false');
    $$('.panel').forEach(p => { p.hidden = +p.dataset.panel !== n; });
    $('#results').hidden = n !== 5; if (n === 5) renderResults();
    if (n === 4 && !S.sel.row) { const r = nextUnplaced(null); if (r) S.sel.row = r.id; }
    if (n === 6 && !S.mech) {                             // 第一次進來 → 自動找：目前這張圖有對位就用它（上次存的紀錄照用，不重找）
      const sid = cur().cal ? S.slot : SLOTS.find(k => S.slots[k].cal);
      if (sid) mechDetect(sid);
    }
    if (n === 6 && S.mech && S.mech.slot !== S.slot && S.slots[S.mech.slot].prims) S.slot = S.mech.slot;   // 切到記號所在的那張圖
    S.mechHover = null;
    renderAll(); $('#side').scrollTop = 0;
  }
  function renderHint() {
    const sl = cur(), h = $('#st-hint');
    let t = '';
    if (S.restoring) t = '下載上次的圖面中…';
    else if (!sl.prims) t = sl.pending ? '上次用的是「' + sl.pending.name + '」：請在左邊按「開啟 DXF」開同一個檔，就會還原對位與點位' : '把 DXF 拖到畫面上，或在左邊按「開啟 DXF」';
    else if (S.zoomBox) t = '拖一個框放大（Esc 取消）';
    else if (S.step === 3) {
      if (!sl.cfg.side) t = '先選「這張圖從哪一面看」';
      else if (sl.cfg.mode === 'O' && !(sl.cfg.oc && sl.cfg.oc.io != null)) t = !sl.cfg.oc ? '點一下 PCB 外框（板框線上任一處）：亮起來的那組線＝要用的外框' : '點一下 I/O 端那一條邊（靠近那條邊點）';
      else if (sl.cfg.mode !== 'O' && sl.cfg.pts.length < 3) t = '點第 ' + (sl.cfg.pts.length + 1) + ' 點：' + calSteps(sl)[sl.cfg.pts.length] + '（會吸附到端點；角有缺口時吸附到兩條板邊的交點；按住 Alt 不吸附）';
      else t = sl.cal ? '對位完成 ✓ 要重來就按「重新點」' : '對位沒有成功，見左邊說明';
    } else if (S.step === 4) {
      const r = selRow();
      t = !sl.cal ? '這張圖還沒對位 → 先到 ② 對位' : r ? '「' + r.name + '」第 ' + (picksOf(r.id).length + 1) + '／' + r.qty + ' 顆：點中心或拖框 · Enter 下一列 · Ctrl+Z 復原 · [ ] 換外框' : '在左邊選一個元件';
    } else if (S.step === 6) {
      t = !sl.cal ? '這張圖還沒對位 → 先到 ② 對位' : S.mech && S.mech.slot !== sl.id ? '螺絲孔與缺口取自 ' + S.mech.slot + ' 圖（在這張圖點一下＝改用這張圖重新找）'
        : '點記號＝採用／不用 · 點沒抓到的圓、圓弧＝加進來 · 拖曳平移';
    } else t = '滾輪縮放 · 右鍵／中鍵拖曳平移（或按住空白鍵）· Z 框選放大 · F 看全部 · R 旋轉';
    h.innerHTML = esc(t);
  }
  function renderProj() {
    const d = S.data || {}, info = $('#proj-info'), act = S.rows.filter(r => !r.skip), inst = act.reduce((a, r) => a + r.qty, 0);
    const okLW = L() > 0 && W() > 0;
    info.className = 'card' + (okLW ? '' : ' bad');
    info.innerHTML = '<div class="kv"><span>專案</span><b>' + esc(d.projectName || '（未命名）') + '</b>' +
      '<span>PCB</span><span>' + (okLW ? '<span class="num">' + f1(L()) + ' × ' + f1(W()) + '</span> mm（參數控制台）' : '<span class="bad-t">還沒填 PCB 長寬 → 先到參數控制台填 L_pcb、W_pcb</span>') + '</span>' +
      '<span>要定位</span><span><span class="num">' + act.length + '</span> 列、<span class="num">' + inst + '</span> 顆</span></div>' +
      (S.rows.some(r => r.skip) ? '<div class="hint" style="margin-top:4px">略過：' + S.rows.filter(r => r.skip).map(r => esc(r.name) + '（' + esc(r.skip) + '）').join('、') + '</div>' : '');
    $('#proj-line').textContent = (d.projectName || '（未命名）') + (okLW ? ' · PCB ' + f1(L()) + ' × ' + f1(W()) + ' mm' : '');
    const sl = cur(), pend = $('#pending');
    pend.hidden = !(sl.pending && !sl.prims && !S.restoring);
    if (!pend.hidden) pend.innerHTML = '上次這張圖用的是 <b>' + esc(sl.pending.name) + '</b>' + (sl.pending.path ? '（下載失敗）' : '（存檔時沒有上傳：離線資料庫或本機模式）') + '。請按「開啟 DXF」開<b>同一個檔</b>，就會還原對位與點位。';
  }
  function renderDxfInfo() {
    const sl = cur(), box = $('#dxf-info');
    if (!sl.prims) { box.hidden = true; $('#layers').innerHTML = ''; $('#layer-cnt').textContent = ''; return; }
    box.hidden = false;
    const e = sl.ext, dims = sl.dims, dOk = dims.length && dims.every(d => Math.abs(d.ratio - 1) < 0.002);
    box.innerHTML = '<div class="kv"><span>檔案</span><b>' + esc(sl.file) + '</b>' +
      '<span>格式</span><span>' + esc(sl.dxf.header.version || '—') + '（' + sl.loadMs + ' ms）</span>' +
      '<span>單位</span><span' + (sl.dxf.header.insunits === 4 ? ' class="ok"' : ' class="warn-t"') + '>' + esc(sl.unitNote) + '</span>' +
      '<span>標註</span><span>' + (dims.length ? (dOk ? '<span class="ok">' + dims.length + ' 個標註的數值＝圖上長度 → 1:1 ✓</span>' : '<span class="warn-t">' + dims.filter(d => Math.abs(d.ratio - 1) >= 0.002).length + ' 個標註數值跟圖上長度不同</span>') : '沒有標註') + '</span>' +
      '<span>範圍</span><span class="num">' + f1(e.x1 - e.x0) + ' × ' + f1(e.y1 - e.y0) + '</span>' +
      '<span>圖元</span><span><span class="num">' + sl.prims.length.toLocaleString() + '</span>，封閉外框 <span class="num">' + sl.loops.length.toLocaleString() + '</span></span></div>';
    $('#layer-cnt').textContent = sl.layers.filter(l => sl.vis[l.name]).length + '／' + sl.layers.length + ' 顯示';
    const groups = [];
    sl.layers.forEach(l => { let g = groups.find(x => x.grp === l.kind.grp); if (!g) groups.push(g = { grp: l.kind.grp, ls: [] }); g.ls.push(l); });
    $('#layers').innerHTML = groups.map(g => {
      const on = g.ls.filter(l => sl.vis[l.name]).length;
      return '<li class="lg"><label><input type="checkbox" data-grp="' + g.grp + '"' + (on === g.ls.length ? ' checked' : '') + (on && on < g.ls.length ? ' data-mixed="1"' : '') + '>' + esc(DXF.LAYER_GROUPS[g.grp]) + '</label></li>' +
        g.ls.map(l => '<li class="ly" data-ly="' + esc(l.name) + '"><label title="' + esc(l.kind.desc) + '"><input type="checkbox" data-layer="' + esc(l.name) + '"' + (sl.vis[l.name] ? ' checked' : '') + '><span class="sw" style="background:' + colorOf(l.color) + '"></span><span class="lt"><b>' + esc(l.kind.label) + '</b><small>' + esc(l.name) + '</small></span><span class="lc">' + l.n.toLocaleString() + '</span></label></li>').join('');
    }).join('');
    $$('#layers input[data-mixed]').forEach(i => { i.indeterminate = true; });
  }
  function renderCal() {
    const sl = cur(), c = sl.cfg;
    $$('input[name=side]').forEach(i => { i.checked = i.value === c.side; });
    $$('input[name=mode]').forEach(i => { i.checked = i.value === c.mode; });
    const other = S.slots[S.slot === 'TOP' ? 'BOTTOM' : 'TOP'];
    $('#side-hint').innerHTML = !c.side && other.cfg.side
      ? '另一張圖選的是「' + (other.cfg.side === 'filter' ? '濾波器側' : '散熱器側') + '」。TOP／BOTTOM 一般是從相反的兩面看 → <button type="button" class="btn sm" id="side-suggest">用「' + (other.cfg.side === 'filter' ? '散熱器側' : '濾波器側') + '」</button>'
      : '選錯面只會讓左右（橫向）相反，高度不受影響；但 3D 會對不起來，請確認。';
    const steps = calSteps(sl), mm = v => f1(v * sl.unit);
    const done = c.mode === 'O' ? [!!c.oc, !!(c.oc && c.oc.io != null)] : steps.map((_, i) => !!c.pts[i]);
    const small = c.mode === 'O'
      ? [c.oc ? '外框 ' + mm(Math.max(c.oc.box.w, c.oc.box.h)) + ' × ' + mm(Math.min(c.oc.box.w, c.oc.box.h)) + ' mm · ' + c.oc.layer : '',
         c.oc && c.oc.io != null ? '邊長 ' + mm(Math.hypot(c.pts[1][0] - c.pts[0][0], c.pts[1][1] - c.pts[0][1])) + ' mm' : '']
      : c.pts.map(p => p ? f2(p[0]) + ', ' + f2(p[1]) : '');
    const nowI = done.indexOf(false);
    $('#cal-steps').innerHTML = steps.map((t, i) => {
      const st = done[i] ? 'done' : i === nowI && c.side && sl.prims ? 'now' : '';
      return '<li class="' + st + '"><i>' + (i + 1) + '</i><span>' + esc(t) + (small[i] ? '<small>' + esc(small[i]) + '</small>' : '') + '</span></li>';
    }).join('');
    const r = sl.calRes, box = $('#cal-res');
    if (!sl.prims) { box.hidden = false; box.className = 'card warn'; box.textContent = '這張圖還沒載入 DXF → 先到 ① 載入圖面'; return; }
    if (!r || c.pts.length < 3) { box.hidden = true; return; }
    box.hidden = false;
    if (!r.ok) { box.className = 'card bad'; box.innerHTML = '<b>對位沒有成功</b><br>' + esc(r.err); return; }
    box.className = 'card';
    const ms = r.measured;
    box.innerHTML = '<b class="ok">對位完成 ✓</b><div class="kv" style="margin-top:6px">' +
      '<span>比例</span><span class="num">1 圖面單位 ＝ ' + (Math.round(r.s * 10000) / 10000) + ' mm</span>' +
      '<span>量到的板寬</span><span><span class="num">' + f2(ms.W) + '</span> mm（PCB ' + f1(r.W) + '）</span>' +
      (ms.L != null ? '<span>量到的板長</span><span><span class="num">' + f2(ms.L) + '</span> mm（PCB ' + f1(r.L) + '）</span>' : '<span>板長</span><span>用 PCB 長 ' + f1(r.L) + ' mm 推出 I/O 端</span>') +
      (r.cornerInfo ? '<span>角度</span><span class="num">' + (r.cornerInfo.ang < 0.05 ? '直角 ✓' : '偏 ' + r.cornerInfo.ang.toFixed(2) + '°') + '</span>' : '') +
      '<span>看的面</span><span>' + (r.side === 'filter' ? '濾波器側' : '散熱器側') + '</span></div>' +
      (r.warns.length ? '<div class="warn-t" style="margin-top:6px">' + r.warns.map(esc).join('<br>') + '</div>' : '');
  }
  function renderCand() {
    const c = S.cand, box = $('#cand');
    if (!c) { box.hidden = true; return; }
    const r = rowById(c.row); box.hidden = false;
    box.innerHTML = c.loops.length === c.left
      ? '找到另外 <b>' + c.loops.length + '</b> 個同外形（「' + esc(r.name) + '」剩 ' + c.left + ' 顆）。<div class="btn-row tight"><button type="button" class="btn sm primary" id="cand-ok">Enter 全部採用</button><button type="button" class="btn sm" id="cand-no">Esc 略過</button></div>'
      : '同一張圖上有 <b>' + c.loops.length + '</b> 個同外形，比「' + esc(r.name) + '」剩下的 ' + c.left + ' 顆多 → 請自己點（虛線框是候選位置）。<div class="btn-row tight"><button type="button" class="btn sm" id="cand-no">隱藏</button></div>';
  }
  function rowSumHtml(r) {
    const ps = picksOf(r.id).map(p => ({ h: (pickQ(p) || {}).h })).filter(q => Number.isFinite(q.h));
    const s = Calib.rowSummary(ps);
    if (!s) return Number.isFinite(r.curH) ? '目前高度 <span class="num">' + f1(r.curH) + '</span>' : '元件設定還沒有高度';
    let t = s.perInstance
      ? '高度取最高 <span class="num">' + f1(s.height) + '</span> · <span class="warn-t">' + s.groups.map(g => f1(g.h) + ' ×' + g.n).join('｜') + '</span>'
      : '高度 <span class="num">' + f1(s.height) + '</span>' + (ps.length > 1 ? '（' + ps.length + ' 顆同一排）' : '');
    if (Number.isFinite(r.curH)) { const d = s.height - r.curH; t += ' · 目前 ' + f1(r.curH) + ' → <span class="num">' + sgn(d) + '</span>（' + sgnT(d * Calib.SLOPE) + ' °C）'; }
    return t;
  }
  function renderRows() {
    const host = $('#rows'), keep = $('#side').scrollTop;
    const act = S.rows.filter(r => !r.skip), tot = act.reduce((a, r) => a + r.qty, 0), done = act.reduce((a, r) => a + Math.min(r.qty, picksOf(r.id).length), 0);
    $('#pick-cnt').textContent = tot ? done + '／' + tot + ' 顆' : '';
    if (!S.rows.length) { host.innerHTML = '<p class="hint">這個專案還沒有元件（元件來自 AI-Thermal）。</p>'; return; }
    let h = '';
    ['RF', 'Digital', 'PWR'].forEach(cat => {
      const rs = S.rows.filter(r => r.cat === cat); if (!rs.length) return;
      h += '<div class="cat-h" style="--cc:' + CAT[cat].c + '">' + cat + '</div>';
      rs.forEach(r => {
        const n = picksOf(r.id).length, sel = S.sel.row === r.id, nums = numbered(r.id);
        h += '<div class="row' + (sel ? ' sel' : '') + (r.skip ? ' skip' : '') + '" style="--cc:' + CAT[cat].c + '">' +
          '<button type="button" class="row-h" data-row="' + r.id + '"' + (r.skip ? ' disabled' : '') + '><span class="row-n" title="' + esc(r.name) + '">' + esc(r.name) + '</span>' +
          '<span class="row-c' + (n >= r.qty ? ' full' : '') + '">' + (r.skip ? '略過' : n + '／' + r.qty) + '</span>' +
          '<span class="row-s">' + (r.skip ? esc(r.skip) : rowSumHtml(r)) + '</span></button>';
        if (sel && nums.length) h += '<ul class="inst">' + nums.map((p, i) => { const q = pickQ(p) || {}; return '<li data-pick="' + p.id + '" class="' + (S.sel.pick === p.id ? 'sel' : '') + '"><span>#' + (i + 1) + '</span><span>高 <span class="num">' + f1(q.h) + '</span> · 橫 <span class="num">' + f1(q.w) + '</span></span><span class="sl">' + p.slot + '</span><button type="button" class="x" data-del="' + p.id + '" aria-label="刪掉 #' + (i + 1) + '" title="刪掉這一顆（Delete）">×</button></li>'; }).join('') + '</ul>';
        h += '</div>';
      });
    });
    host.innerHTML = h; $('#side').scrollTop = keep;
    // 元件在哪一面 vs 這張圖從哪一面看
    const r = selRow(), sl = cur(), w = $('#side-warn');
    if (r && r.side && sl.cal && sl.cal.side !== r.side) {
      const other = SLOTS.map(k => S.slots[k]).find(o => o.cal && o.cal.side === r.side);
      w.hidden = false; w.innerHTML = '「' + esc(r.name) + '」導熱方式是 ' + esc(r.bt) + ' → 本體在<b>' + (r.side === 'filter' ? '濾波器側' : '散熱器側') + '</b>；這張圖是從' + (sl.cal.side === 'filter' ? '濾波器側' : '散熱器側') + '看的。' + (other ? '它應該在 ' + other.id + ' 圖上。' : '確定在這張圖上嗎？');
    } else w.hidden = true;
  }
  function renderAll() { renderSteps(); renderProj(); renderDxfInfo(); renderCal(); renderRows(); renderCand(); renderMech(); renderApplyMech(); if (S.step === 5) renderResults(); redraw(); }
  function renderApplyMech() {
    const mp = mechPayload(), el = $('#apply-mech');
    el.innerHTML = mp ? '④ 螺絲孔與缺口也一起交給 3D：PCB 鎖附孔 <b>' + mp.holes.length + '</b>、板邊缺口 <b>' + mp.notches.length + '</b>' + (mp.holes.length + mp.notches.length ? '' : '（都不用＝3D 回到自動）') + '。'
      : S.mech ? '④ 螺絲孔與缺口：那張圖還沒對位／載入，這次不交給 3D。' : '沒有做 ④ 螺絲孔與缺口 → 3D 的螺絲照原本的。';
  }

  /* ─────────── 結果 ─────────── */
  function resultRows() {
    return rowOrder().filter(r => !r.skip).map(r => {
      const ps = numbered(r.id).map(p => ({ p, q: pickQ(p) })).filter(x => x.q);
      const s = Calib.rowSummary(ps.map(x => x.q));
      return { r, ps, s };
    });
  }
  function renderResults() {
    const host = $('#results'), rs = resultRows(), any = rs.some(x => x.ps.length);
    const head = '<h2>結果' + (S.data ? ' · ' + esc(S.data.projectName || '') : '') + '</h2><p class="sub">PCB ' + f1(L()) + ' × ' + f1(W()) + ' mm · 元件相對高度＝元件中心距 I/O 端板邊；橫向＝距左緣（從散熱器側看、I/O 端朝下時的左手邊）· 溫度約＝ΔH × 0.03 °C/mm</p>';
    if (!any) { host.innerHTML = head + '<div class="empty-res">還沒有點任何元件 → 到 ③ 定位元件</div>' + mechResHtml(); return; }
    let h = '<table class="rt"><thead><tr><th>元件</th><th>數量</th><th>已定位</th><th>元件相對高度<span class="u">寫入值（最高）mm</span></th><th>同一列的高度<span class="u">分群</span></th><th>橫向<span class="u">由左到右 mm</span></th><th>元件設定目前<span class="u">高度 mm</span></th><th>ΔH<span class="u">mm</span></th><th>溫度約<span class="u">°C</span></th></tr></thead><tbody>';
    rs.forEach(({ r, ps, s }) => {
      const d = s && Number.isFinite(r.curH) ? s.height - r.curH : null;
      h += '<tr><td><span class="cat" style="background:' + CAT[r.cat].cl + '"></span>' + esc(r.name) + '</td><td class="n">' + r.qty + '</td><td class="n' + (ps.length < r.qty ? ' w' : '') + '">' + ps.length + '</td>' +
        '<td class="n">' + (s ? f1(s.height) : '<span class="dim">—</span>') + '</td>' +
        '<td class="grp">' + (s ? (s.perInstance ? '<span class="w">' + s.groups.map(g => f1(g.h) + ' ×' + g.n).join('｜') + '</span><br>3D 逐顆擺放；溫度以最高計（低的那群多算 ' + f1(s.overEst) + ' mm × 0.03 ＝ ' + (s.overEst * Calib.SLOPE).toFixed(2) + ' °C）' : '同一排') : '') + '</td>' +
        '<td class="pos">' + ps.map(x => f1(x.q.w)).join('、') + '</td>' +
        '<td class="n">' + (Number.isFinite(r.curH) ? f1(r.curH) : '<span class="dim">—</span>') + '</td>' +
        '<td class="n">' + (d == null ? '' : sgn(d)) + '</td><td class="n">' + (d == null ? '' : sgnT(d * Calib.SLOPE)) + '</td></tr>';
    });
    h += '</tbody></table>';
    host.innerHTML = head + h + mechResHtml();
  }
  /* 結果頁的 ④：採用的板邊缺口逐個列、鎖附孔依孔徑分組 */
  function mechResHtml() {
    let h = '<h3>④ 螺絲孔與缺口（交給 3D）</h3>';
    if (!S.mech) return h + '<p class="sub">沒有做 → 3D 的分模面螺絲、PCB 缺口與鎖附孔照 3D 自己的規則。</p>';
    if (!mechCal()) return h + '<p class="sub">' + esc(S.mech.slot) + ' 圖還沒對位／載入，這次不交給 3D。</p>';
    const m = mechItems(), ns = m.notches.filter(x => x.it.on), hs = m.holes.filter(x => x.it.on), gs = {};
    hs.forEach(x => { const k = Calib.holeKey(x.d); gs[k] = (gs[k] || 0) + 1; });
    h += '<p class="sub">取自 ' + esc(S.mech.slot) + ' 圖 · PCB 鎖附孔 ' + hs.length + (hs.length ? '（' + Object.keys(gs).map(k => 'Ø' + k + ' ×' + gs[k]).join('、') + '）' : '') + ' · 板邊缺口 ' + ns.length +
      (hs.length + ns.length ? '' : ' → 套用＝3D 回到自動') + '</p>';
    if (ns.length) h += '<table class="rt"><thead><tr><th>板邊缺口</th><th>位置</th><th>高度<span class="u">mm</span></th><th>橫向<span class="u">mm</span></th><th>半徑<span class="u">mm</span></th></tr></thead><tbody>' +
      ns.map((x, i) => '<tr><td>#' + (i + 1) + '</td><td>' + esc(notchWhere(x)) + '</td><td class="n">' + f1(x.q.h) + '</td><td class="n">' + f1(x.q.w) + '</td><td class="n">' + f2(x.r) + '</td></tr>').join('') + '</tbody></table>';
    return h;
  }
  function tsv(sep) {
    const rows = [['元件', '分類', '數量', '編號', '元件相對高度(mm)', '橫向(mm)', '這一列寫入的高度(mm)', '圖', '圖面X', '圖面Y', '方式']];
    resultRows().forEach(({ r, ps, s }) => ps.forEach((x, i) => rows.push([r.name, r.cat, r.qty, i + 1, f2(x.q.h), f2(x.q.w), f2(s.height), x.p.slot, f2(x.p.p[0]), f2(x.p.p[1]), x.p.src === 'loop' ? '吸附外框' : x.p.src === 'box' ? '拖框' : '點選'])));
    if (S.mech && mechCal()) {
      const m = mechItems(), hs = m.holes.filter(x => x.it.on), ns = m.notches.filter(x => x.it.on);
      hs.forEach((x, i) => rows.push(['PCB 鎖附孔', '機構', hs.length, i + 1, f2(x.q.h), f2(x.q.w), '', S.mech.slot, f2(x.it.p[0]), f2(x.it.p[1]), 'Ø' + f2(x.d)]));
      ns.forEach((x, i) => rows.push(['板邊缺口（' + notchWhere(x) + '）', '機構', ns.length, i + 1, f2(x.q.h), f2(x.q.w), '', S.mech.slot, f2(x.it.p[0]), f2(x.it.p[1]), 'R' + f2(x.r)]));
    }
    return rows.map(r => r.map(v => { v = String(v); return sep === ',' && /[",\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v; }).join(sep)).join('\n');
  }
  function resultJson() {
    return {
      tool: 'Key-Component-Positioning-Tool', version: window.APP_VERSION, at: new Date().toISOString(),
      project: S.data ? { name: S.data.projectName, id: S.data.projectId } : null, pcb: { L: L(), W: W() },
      drawings: SLOTS.map(k => S.slots[k]).filter(sl => sl.prims).map(sl => ({ slot: sl.id, file: sl.file, side: sl.cfg.side, mode: sl.cfg.mode === 'O' ? 'outline' : 'corners', scale: sl.cal ? sl.cal.s : null, pts: sl.cfg.pts })),
      rows: resultRows().filter(x => x.ps.length).map(({ r, ps, s }) => ({
        _cid: r.cid, name: r.name, cat: r.cat, qty: r.qty, placed: ps.length,
        'Height(mm)': +s.height.toFixed(2), perInstance: s.perInstance,
        posW: ps.map(x => +x.q.w.toFixed(2)), posL: s.perInstance ? ps.map(x => +x.q.h.toFixed(2)) : null,
        groups: s.groups.map(g => ({ h: +g.h.toFixed(2), n: g.n })), current: { 'Height(mm)': r.curH, posW: r.curW },
      })),
      mech: mechPayload(),
    };
  }
  function download(name, text, type) { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([text], { type })); a.download = name; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 2000); }
  const baseName = () => 'KCP_' + (S.data && S.data.projectName ? S.data.projectName : '未命名').replace(/[\\/:*?"<>|]/g, '_') + '_' + new Date().toISOString().slice(0, 10);

  /* ─────────── 滑鼠／鍵盤 ─────────── */
  function evPt(e) { const r = cv.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top]; }
  cv.addEventListener('contextmenu', e => e.preventDefault());
  cv.addEventListener('wheel', e => {
    const sl = cur(); if (!sl.prims) return; e.preventDefault();
    const [X, Y] = evPt(e), P = toD(sl.view, X, Y), f = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
    sl.view.k = Math.min(1e6, Math.max(1e-6, sl.view.k * f)); anchor(sl.view, P, X, Y); updateHover(X, Y); redraw();
  }, { passive: false });
  cv.addEventListener('pointerdown', e => {
    const sl = cur(); if (!sl.prims) return; cv.focus(); cv.setPointerCapture(e.pointerId);
    const [X, Y] = evPt(e), pan = e.button === 1 || e.button === 2 || S.space;
    const mode = pan ? 'pan' : S.zoomBox ? 'zoom' : S.step === 4 ? 'place' : S.step === 3 ? 'cal' : S.step === 6 ? 'mech' : 'pan';
    S.drag = { mode, x0: X, y0: Y, x: X, y: Y, moved: false, tx: sl.view.tx, ty: sl.view.ty };
  });
  cv.addEventListener('pointermove', e => {
    const sl = cur(), [X, Y] = evPt(e); S.mouse = [X, Y];
    if (sl.prims) {
      const P = toD(sl.view, X, Y), q = sl.cal ? Calib.toPcb(sl.cal, P) : null;
      $('#st-xy').textContent = (q ? '高度 ' + f1(q.h) + ' · 橫向 ' + f1(q.w) + '　' : '') + '圖面 ' + f2(P[0]) + ', ' + f2(P[1]);
    }
    const d = S.drag;
    if (d) {
      d.x = X; d.y = Y; if (Math.hypot(X - d.x0, Y - d.y0) > 5) d.moved = true;
      if (d.mode === 'pan' || ((d.mode === 'cal' || d.mode === 'mech') && d.moved)) { d.mode = 'pan'; sl.view.tx = d.tx + X - d.x0; sl.view.ty = d.ty + Y - d.y0; }
      else if ((d.mode === 'zoom' || d.mode === 'place') && d.moved) d.box = true;
      redraw(); return;
    }
    updateHover(X, Y);
  });
  cv.addEventListener('pointerup', e => {
    const sl = cur(), d = S.drag; S.drag = null; if (!d || !sl.prims) return;
    const [X, Y] = evPt(e);
    if (d.mode === 'zoom' && d.box) {
      const a = toD(sl.view, d.x0, d.y0), b = toD(sl.view, X, Y);
      const v = sl.view, w = Math.abs(X - d.x0), h = Math.abs(Y - d.y0), mid = toD(v, (X + d.x0) / 2, (Y + d.y0) / 2);
      if (w > 8 && h > 8) { v.k *= Math.min((cw - 40) / w, (chh - SAFE.t - SAFE.b) / h); anchor(v, mid, cw / 2, SAFE.t + (chh - SAFE.t - SAFE.b) / 2); }
      void a; void b; S.zoomBox = false; $('#t-zoom').setAttribute('aria-pressed', 'false'); renderHint(); redraw(); return;
    }
    if (d.mode === 'cal' && !d.moved) {
      if (!sl.cfg.side) { toast('先選「這張圖從哪一面看」', true); renderCal(); return; }
      const P = toD(sl.view, X, Y);
      if (calDone(sl)) { toast('已經對位完成；要重新對位請按左邊的「重新點」'); return; }
      if (sl.cfg.mode === 'O') { calClickOutline(sl, P); return; }
      const sp = !S.alt && snapAt(sl, P);
      calClick(sl, sp ? sp.p : P); return;
    }
    if (d.mode === 'mech' && !d.moved) { mechClick(sl, X, Y); return; }
    if (d.mode === 'place') {
      if (d.box) {
        const a = toD(sl.view, d.x0, d.y0), b = toD(sl.view, X, Y), c = toD(sl.view, d.x0, Y), e2 = toD(sl.view, X, d.y0);
        const xs = [a[0], b[0], c[0], e2[0]], ys = [a[1], b[1], c[1], e2[1]];
        placeAt(sl, [(Math.min(...xs) + Math.max(...xs)) / 2, (Math.min(...ys) + Math.max(...ys)) / 2], 'box', { size: [Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys)] });
        return;
      }
      // 點到已經點過的記號 → 選它
      const hit = S.picks.filter(p => p.slot === sl.id).find(p => { const s = toS(sl.view, p.p[0], p.p[1]); return Math.hypot(s[0] - X, s[1] - Y) < 9; });
      if (hit) { S.sel.row = hit.row; S.sel.pick = hit.id; renderRows(); redraw(); return; }
      const lp = !S.alt && S.hover;
      if (lp) placeAt(sl, [lp.cx, lp.cy], 'loop', { size: [lp.w, lp.h], layer: lp.layer, loop: lp });
      else placeAt(sl, toD(sl.view, X, Y), 'point');
    }
    redraw();
  });
  cv.addEventListener('pointerleave', () => { S.hover = null; $('#tag').hidden = true; redraw(); });
  function updateHover(X, Y, keep) {
    const sl = cur(), tag = $('#tag'), prevFirst = S.hoverList[0];
    S.hover = null; S.snapV = null;
    if (!sl.prims) { tag.hidden = true; return; }
    const P = toD(sl.view, X, Y);
    S.compHover = null; S.edgeHover = null;
    let tip = '';
    if (S.step === 3 && sl.cfg.side && !calDone(sl)) {
      const c = sl.cfg;
      if (c.mode === 'O') {
        if (!c.oc || c.oc.io != null) {
          const h = nearestPrim(sl, P[0], P[1], 10 / sl.view.k);
          if (h != null) { S.compHover = outlineOf(sl, h); const b = S.compHover.box; tip = '外框 ' + f1(Math.max(b.w, b.h) * sl.unit) + ' × ' + f1(Math.min(b.w, b.h) * sl.unit) + ' mm · ' + esc(S.compHover.layer) + '<br>點一下選這組線當 PCB 外框'; }
        } else {
          S.edgeHover = Calib.nearestEdge(c.oc.box.corners, P);
          const a = c.oc.box.corners[S.edgeHover], b = c.oc.box.corners[(S.edgeHover + 1) % 4];
          tip = '點一下：這條邊是 <b>I/O 端</b>（邊長 ' + f1(Math.hypot(b[0] - a[0], b[1] - a[1]) * sl.unit) + ' mm）';
        }
      } else if (!S.alt) {
        S.snapV = snapAt(sl, P);
        if (S.snapV && S.snapV.virt) tip = '虛擬角：兩條板邊延伸的交點<br><span class="ok">角被缺口吃掉也能對位</span>';
      }
    }
    if (S.step === 6) {
      const prevH = S.mechHover; S.mechHover = null;
      if (sl.cal && S.mech && S.mech.slot === sl.id) tip = mechTip(sl, X, Y);
      if (S.mechHover !== prevH) redraw();
    }
    if (S.step === 4 && sl.cal && !S.alt) {
      S.hoverList = loopsAt(sl, P[0], P[1]);
      if (!keep && S.hoverList[0] !== prevFirst) S.hoverIdx = 0;          // 換了位置 → 從最小的外框開始
      S.hoverIdx = Math.min(S.hoverIdx, Math.max(0, S.hoverList.length - 1));
      S.hover = S.hoverList[S.hoverIdx] || null;
    }
    if (tip) { showTag(tip, X, Y); redraw(); return; }
    if (S.hover) {
      const lp = S.hover, s = sl.cal.s, q = Calib.toPcb(sl.cal, [lp.cx, lp.cy]), r = selRow();
      let cmp = '';
      if (r && r.padL && r.padW) {
        const a = [lp.w * s, lp.h * s].sort((x, y) => x - y), b = [r.padL, r.padW].sort((x, y) => x - y);
        cmp = Math.abs(a[0] / b[0] - 1) < 0.15 && Math.abs(a[1] / b[1] - 1) < 0.15 ? ' · <span class="ok">跟 E-Pad 相符 ✓</span>' : ' · <span class="warn-t">E-Pad ' + f1(r.padL) + ' × ' + f1(r.padW) + '</span>';
      }
      tag.innerHTML = f1(lp.w * s) + ' × ' + f1(lp.h * s) + ' mm' + cmp + '<br>中心：高度 ' + f1(q.h) + ' · 橫向 ' + f1(q.w) + (S.hoverList.length > 1 ? ' · [ ] 換外框（' + (S.hoverIdx + 1) + '/' + S.hoverList.length + '）' : '');
      showTag(tag.innerHTML, X, Y);
    } else tag.hidden = true;
    redraw();
  }
  function showTag(html, X, Y) {
    const tag = $('#tag'); tag.innerHTML = html; tag.hidden = false;
    const tw = tag.offsetWidth, th = tag.offsetHeight, sr = $('#stage').getBoundingClientRect();
    tag.style.left = Math.min(X + 16, sr.width - tw - 8) + 'px'; tag.style.top = Math.max(50, Math.min(Y + 16, sr.height - th - 40)) + 'px';
  }
  const isField = el => !!el && (/^(INPUT|SELECT|TEXTAREA)$/.test(el.tagName) || el.isContentEditable);
  const active = () => !HOST.isActive || HOST.isActive();
  document.addEventListener('keydown', e => {
    if (!active()) return;
    const typing = isField(root.activeElement) || (document.activeElement !== hostEl && isField(document.activeElement));
    if (e.key === 'Alt') { S.alt = true; if (S.mouse) updateHover(...S.mouse); e.preventDefault(); return; }
    if (typing) return;
    const sl = cur();
    if (e.key === ' ') { S.space = true; cv.style.cursor = 'grab'; e.preventDefault(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'z') { e.preventDefault(); e.shiftKey ? redo() : undo(); return; }
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
    if (e.ctrlKey || e.metaKey) return;
    const k = e.key;
    if (k === 'Escape') { if (S.zoomBox) { S.zoomBox = false; $('#t-zoom').setAttribute('aria-pressed', 'false'); } else if (S.cand) { S.cand = null; renderCand(); } else S.sel.pick = null; renderHint(); redraw(); }
    else if (k === 'f' || k === 'F') { if (sl.prims) { fitBox(sl, sl.ext); redraw(); } }
    else if (k === 'z' || k === 'Z') toggleZoom();
    else if (k === 'r' || k === 'R') rotate();
    else if (k === '[' || k === ']') { if (S.hoverList.length > 1 && S.mouse) { S.hoverIdx = (S.hoverIdx + (k === ']' ? 1 : -1) + S.hoverList.length) % S.hoverList.length; updateHoverKeepIdx(); } }
    else if (k === 'Enter' && S.step === 4) { if (!acceptCand()) nextRow(); e.preventDefault(); }
    else if ((k === 'ArrowDown' || k === 'ArrowUp') && S.step === 4) { const rs = rowOrder().filter(r => !r.skip), i = rs.findIndex(r => r.id === S.sel.row), j = Math.max(0, Math.min(rs.length - 1, i + (k === 'ArrowDown' ? 1 : -1))); if (rs[j]) { S.sel = { row: rs[j].id, pick: null }; renderRows(); renderHint(); redraw(); } e.preventDefault(); }
    else if ((k === 'Delete' || k === 'Backspace') && S.sel.pick) { delPick(S.sel.pick); e.preventDefault(); }
  });
  function updateHoverKeepIdx() { updateHover(S.mouse[0], S.mouse[1], true); }
  /* Enter：跳到下一列還沒點滿的（目前這一列之後，繞一圈） */
  function nextRow() {
    const rs = rowOrder().filter(r => !r.skip), i0 = rs.findIndex(r => r.id === S.sel.row);
    for (let k = 1; k <= rs.length; k++) { const r = rs[(i0 + k + rs.length) % rs.length]; if (picksOf(r.id).length < r.qty) { S.sel = { row: r.id, pick: null }; S.cand = null; renderRows(); renderCand(); renderHint(); redraw(); return; } }
    toast('全部元件都點完了 ✓ 下一步：④ 螺絲孔與缺口（可略過）→ ⑤ 套用');
  }
  document.addEventListener('keyup', e => {
    if (!active()) return;
    if (e.key === ' ') { S.space = false; cv.style.cursor = ''; }
    if (e.key === 'Alt') { S.alt = false; if (S.mouse) updateHover(...S.mouse); }
  });
  window.addEventListener('blur', () => { S.space = false; S.alt = false; });
  function toggleZoom() { if (!cur().prims) return; S.zoomBox = !S.zoomBox; $('#t-zoom').setAttribute('aria-pressed', String(S.zoomBox)); renderHint(); }
  function rotate() { const sl = cur(); if (!sl.prims) return; const v = sl.view, cx = cw / 2, cy = SAFE.t + (chh - SAFE.t - SAFE.b) / 2, P = toD(v, cx, cy); v.rot += Math.PI / 2; anchor(v, P, cx, cy); redraw(); }

  /* ─────────── 綁定 ─────────── */
  $$('.steps button').forEach(b => b.addEventListener('click', () => goStep(+b.dataset.step)));
  $$('[data-go]').forEach(b => b.addEventListener('click', () => goStep(+b.dataset.go)));
  $$('.slot-tabs button').forEach(b => b.addEventListener('click', () => { S.slot = b.dataset.slot; S.cand = null; S.hover = null; const sl = cur(); if (sl.prims && !sl.fitted && cw > 50) { fitBox(sl, sl.ext); sl.fitted = true; } renderAll(); }));
  $('#dxf-file').addEventListener('change', e => { const f = e.target.files[0]; if (f) loadDrawing(f); e.target.value = ''; });
  $('#layers').addEventListener('change', e => {
    const sl = cur(), n = e.target.dataset.layer, g = e.target.dataset.grp;
    if (g) sl.layers.filter(l => l.kind.grp === g).forEach(l => { sl.vis[l.name] = e.target.checked; });
    else if (n != null) sl.vis[n] = e.target.checked; else return;
    S.hover = null; sl.outlines = null; renderDxfInfo(); redraw(); emitRecord();
  });
  $('#lay-all').addEventListener('click', () => { const sl = cur(); sl.layers.forEach(l => { sl.vis[l.name] = true; }); renderDxfInfo(); redraw(); emitRecord(); });
  $('#lay-def').addEventListener('click', () => { const sl = cur(); sl.layers.forEach(l => { sl.vis[l.name] = l.defOn; }); renderDxfInfo(); redraw(); emitRecord(); });
  // 游標移到圖層上 → 畫面上只亮那一層（不是 Layout 的人也看得出那一層是什麼）
  const soloSet = n => { if (S.solo !== n) { S.solo = n; redraw(); } };
  $('#layers').addEventListener('mouseover', e => { const li = e.target.closest('li.ly'); soloSet(li ? li.dataset.ly : null); });
  $('#layers').addEventListener('mouseleave', () => soloSet(null));
  $('#layers').addEventListener('focusin', e => { const li = e.target.closest('li.ly'); soloSet(li ? li.dataset.ly : null); });
  $('#layers').addEventListener('focusout', () => soloSet(null));
  $$('input[name=side]').forEach(i => i.addEventListener('change', () => { const sl = cur(); sl.cfg.side = i.value; if (sl.cfg.pts.length >= 3) { solveSlot(sl); if (sl.cal) ioDown(sl); } renderAll(); emitRecord(); }));
  $$('input[name=mode]').forEach(i => i.addEventListener('change', () => { const sl = cur(); sl.cfg.mode = i.value; sl.cfg.pts = []; sl.cfg.oc = null; sl.cal = null; sl.calRes = null; renderAll(); emitRecord(); }));
  $('#cal-reset').addEventListener('click', () => { const sl = cur(); sl.cfg.pts = []; sl.cfg.oc = null; sl.cal = null; sl.calRes = null; renderAll(); emitRecord(); });
  $('#side').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'side-suggest') { const sl = cur(), o = S.slots[S.slot === 'TOP' ? 'BOTTOM' : 'TOP']; sl.cfg.side = o.cfg.side === 'filter' ? 'hsk' : 'filter'; if (sl.cfg.pts.length >= 3) solveSlot(sl); renderAll(); emitRecord(); }
    else if (t.id === 'cand-ok') acceptCand();
    else if (t.id === 'cand-no') { S.cand = null; renderCand(); redraw(); }
    else if (t.dataset.del) delPick(t.dataset.del);
    else if (t.dataset.row) { S.sel = { row: t.dataset.row, pick: null }; S.cand = null; renderRows(); renderCand(); renderHint(); redraw(); }
  });
  $('#rows').addEventListener('click', e => { const li = e.target.closest('li[data-pick]'); if (li && !e.target.closest('button')) { S.sel.pick = li.dataset.pick; renderRows(); redraw(); } });
  $('#t-fit').addEventListener('click', () => { const sl = cur(); if (sl.prims) { fitBox(sl, sl.ext); redraw(); } });
  $('#t-pcb').addEventListener('click', () => { const sl = cur(); if (!sl.cal) return; const xs = sl.cal.corners.map(p => p[0]), ys = sl.cal.corners.map(p => p[1]); fitBox(sl, { x0: Math.min(...xs), y0: Math.min(...ys), x1: Math.max(...xs), y1: Math.max(...ys) }, 0.08); redraw(); });
  $('#t-zoom').addEventListener('click', toggleZoom);
  $('#t-rot').addEventListener('click', rotate);
  $('#t-up').addEventListener('click', () => ioDown(cur()));
  $('#t-bg').addEventListener('click', () => { S.bg = S.bg === 'dark' ? 'light' : 'dark'; $('#stage').classList.toggle('light', S.bg === 'light'); try { localStorage.setItem('kcp.bg', S.bg); } catch (e) { /* 私密模式 */ } renderDxfInfo(); redraw(); });
  $('#exp-copy').addEventListener('click', () => { const t = tsv('\t'); (navigator.clipboard ? navigator.clipboard.writeText(t) : Promise.reject()).then(() => toast('已複製，可以直接貼到 Excel'), () => { download(baseName() + '.tsv', t, 'text/tab-separated-values'); toast('瀏覽器不讓複製 → 改成下載 .tsv'); }); });
  $('#exp-csv').addEventListener('click', () => download(baseName() + '.csv', '﻿' + tsv(','), 'text/csv'));
  $('#apply').addEventListener('click', applyTo5G);
  // ④ 螺絲孔與缺口
  $('#mh-groups').addEventListener('change', e => {
    const k = e.target.dataset.mg, cal = mechCal(); if (k == null || !S.mech || !cal) return;
    S.mech.holes.forEach(h => { if (Calib.holeKey(holeD(h, cal)) === k) h.on = e.target.checked; });
    emitRecord(); renderMech(); renderSteps(); redraw();
  });
  $('#mn-list').addEventListener('change', e => {
    const id = e.target.dataset.mn, n = id && S.mech && S.mech.notches.find(x => x.id === id); if (!n) return;
    n.on = e.target.checked; emitRecord(); renderMech(); renderSteps(); redraw();
  });
  const mechHiSet = id => { if (S.mechHi !== id) { S.mechHi = id; $$('#mn-list li').forEach(li => li.classList.toggle('hi', li.dataset.mid === id)); redraw(); } };
  $('#mn-list').addEventListener('mouseover', e => { const li = e.target.closest('li[data-mid]'); mechHiSet(li ? li.dataset.mid : null); });
  $('#mn-list').addEventListener('mouseleave', () => mechHiSet(null));
  $('#mn-list').addEventListener('focusin', e => { const li = e.target.closest('li[data-mid]'); mechHiSet(li ? li.dataset.mid : null); });
  $('#mn-list').addEventListener('focusout', () => mechHiSet(null));
  $('#mech-redo').addEventListener('click', () => {
    const sid = S.mech ? S.mech.slot : cur().cal ? S.slot : SLOTS.find(k => S.slots[k].cal);
    if (!sid || !S.slots[sid].cal) return toast('這張圖還沒對位 → 先到 ② 對位', true);
    if (S.mech && (S.mech.holes.concat(S.mech.notches).some(x => x.src === 'click')) && !confirm('重新找會清掉手動加的孔與缺口，確定嗎？')) return;
    mechDetect(sid); renderAll(); toast('已重新找');
  });
  $('#mech-dim').addEventListener('change', e => { S.mechDim = e.target.checked; redraw(); });
  $('#mech-none').addEventListener('click', () => { if (!S.mech) return; S.mech.holes.concat(S.mech.notches).forEach(x => { x.on = false; }); emitRecord(); renderAll(); });
  $('#side').addEventListener('click', e => {
    const t = e.target.closest('button'); if (!t) return;
    if (t.id === 'mech-find') { const sid = cur().cal ? S.slot : SLOTS.find(k => S.slots[k].cal); if (sid) { mechDetect(sid); if (S.slot !== sid) S.slot = sid; renderAll(); } }
    else if (t.id === 'mech-other') { mechDetect(t.dataset.slot); S.slot = t.dataset.slot; renderAll(); toast('改用 ' + t.dataset.slot + ' 圖重新找'); }
    else if (t.id === 'mech-clear') { const msg = HOST.onClearMech ? HOST.onClearMech() : ''; if (msg) toast(msg); }
  });
  // 拖放
  const stage = $('#stage');
  stage.addEventListener('dragover', e => { e.preventDefault(); $('#drop').hidden = false; $('#drop').classList.add('on'); });
  stage.addEventListener('dragleave', e => { if (e.target === stage || !stage.contains(e.relatedTarget)) { $('#drop').classList.remove('on'); $('#drop').hidden = !!cur().prims; } });
  stage.addEventListener('drop', e => {
    e.preventDefault(); $('#drop').classList.remove('on'); $('#drop').hidden = !!cur().prims;
    const f = e.dataTransfer.files[0]; if (!f) return;
    loadDrawing(f);
  });
  new ResizeObserver(() => { sizeCanvas(); const sl = cur(); if (sl.prims && !sl.fitted) { fitBox(sl, sl.ext); sl.fitted = true; } redraw(); }).observe(stage);

  /* ─────────── 提示、版本 ─────────── */
  let toastT = 0;
  function toast(msg, bad) { const t = $('#toast'); t.textContent = msg; t.className = 'toast' + (bad ? ' bad' : ''); t.hidden = false; clearTimeout(toastT); toastT = setTimeout(() => { t.hidden = true; }, bad ? 6000 : 3200); }
  function hideToast() { $('#toast').hidden = true; }
  try { if (localStorage.getItem('kcp.bg') === 'light') { S.bg = 'light'; $('#stage').classList.add('light'); } } catch (e) { /* 私密模式 */ }

  // 給 5G RRU 的介面＋測試與除錯用
  const api = {
    update, left() { S.hover = null; S.drag = null; $('#tag').hidden = true; },
    resize() { sizeCanvas(); const sl = cur(); if (sl.prims && !sl.fitted && cw > 50) { fitBox(sl, sl.ext); sl.fitted = true; if (sl.cal) ioDown(sl); } redraw(); },
    dbg: { S, root, redraw: () => redraw(), zoom: b => { fitBox(cur(), b, 0.02); redraw(); }, toS: (x, y) => toS(cur().view, x, y), toD: (X, Y) => toD(cur().view, X, Y), goStep, resultJson, numbered, pickQ, applyTo5G, mechPayload, mechItems, mechDetect },
  };
  sizeCanvas(); goStep(2);
  return api;
  }
})();
