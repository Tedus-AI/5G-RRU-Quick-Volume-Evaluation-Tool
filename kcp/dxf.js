/* dxf.js — 瀏覽器端的 ASCII DXF 讀取器（自己寫，不用第三方套件）
 *
 * parse(text)      → { header, layers, blocks, ents, dims }      原始資料（模型空間）
 * flatten(dxf)     → [prim, …]                                    圖塊展開後的世界座標圖元
 * buildLoops(prims, layers?) → [loop, …]                          同一圖層的 LINE／ARC 接成封閉外框（吸附用）
 * decodeBuffer(ab) → 文字（依 $DWGCODEPAGE／$ACADVER 選編碼）
 *
 * 圖元（prim）一律在 DXF 世界座標（y 朝上），單位＝檔案單位：
 *   {k:'L', layer, c, x1,y1,x2,y2}                線段
 *   {k:'A', layer, c, cx,cy,r,a0,a1}              圓弧（弧度，由 a0 逆時針到 a1）
 *   {k:'C', layer, c, cx,cy,r}                    圓
 *   {k:'P', layer, c, pts:[[x,y]…], closed, arcs?} 折線（凸度、橢圓、雲形線都先攤平成折線）；
                                                 arcs＝凸度段原本的圓弧 [{cx,cy,r,a0,a1}]（世界座標，找板邊缺口、圓孔用；非等比變換時沒有）
 *   {k:'T', layer, c, x,y,h,rot,s}                文字（只畫、不吸附）
 *   {k:'X', layer, c, x,y}                        點
 * c ＝ ACI 色號（已解出 BYLAYER／BYBLOCK）。
 */
(function (root) {
  'use strict';
  const TAU = Math.PI * 2, D2R = Math.PI / 180;

  /* ── 編碼：R2007（AC1021）以後是 UTF-8；之前看 $DWGCODEPAGE（台灣常見 ANSI_950＝Big5）── */
  const CP = { ANSI_950: 'big5', ANSI_936: 'gbk', ANSI_932: 'shift_jis', ANSI_949: 'euc-kr', ANSI_1252: 'windows-1252', ANSI_1250: 'windows-1250', ANSI_1251: 'windows-1251' };
  function decodeBuffer(ab) {
    const u8 = new Uint8Array(ab);
    const head = String.fromCharCode.apply(null, u8.subarray(0, Math.min(u8.length, 22)));
    if (head.startsWith('AutoCAD Binary DXF')) throw new Error('這是二進位格式的 DXF，目前只支援文字格式（ASCII）的 DXF。請在 AutoCAD 另存成 ASCII DXF。');
    if (head.startsWith('AC10')) throw new Error('這是 DWG 檔，不是 DXF。DWG 支援排在第二階段；目前請先在 AutoCAD「另存新檔 → AutoCAD 2000 DXF」。');
    const probe = new TextDecoder('latin1').decode(u8.subarray(0, Math.min(u8.length, 8000)));
    const ver = (probe.match(/\$ACADVER\s*\r?\n\s*1\s*\r?\n\s*(AC\d{4})/) || [])[1] || '';
    const cp = (probe.match(/\$DWGCODEPAGE\s*\r?\n\s*3\s*\r?\n\s*(\S+)/) || [])[1] || '';
    let enc = 'utf-8';
    if (ver && ver < 'AC1021' && CP[cp.toUpperCase()]) enc = CP[cp.toUpperCase()];
    try { return new TextDecoder(enc).decode(u8); } catch (e) { return new TextDecoder('utf-8').decode(u8); }
  }

  /* ── 讀成 (code, value) ── */
  function pairsOf(text) {
    const lines = text.split(/\r?\n/), out = [];
    for (let i = 0; i + 1 < lines.length; i += 2) {
      const c = parseInt(lines[i], 10);
      if (Number.isNaN(c)) { i -= 1; continue; }          // 容錯：多一行空白就往前對齊
      out.push([c, lines[i + 1]]);
    }
    return out;
  }
  const num = v => { const n = parseFloat(v); return Number.isFinite(n) ? n : 0; };

  /* 一個實體＝從 code 0 到下一個 code 0 的群組 */
  function entityList(pairs, i0, i1) {
    const out = []; let cur = null;
    for (let i = i0; i < i1; i++) {
      const [c, v] = pairs[i];
      if (c === 0) { if (cur) out.push(cur); cur = { type: v.trim(), g: [] }; }
      else if (cur) cur.g.push([c, v]);
    }
    if (cur) out.push(cur);
    return out;
  }
  const g1 = (e, c, d) => { for (const [k, v] of e.g) if (k === c) return v; return d; };
  const gn = (e, c, d = 0) => { const v = g1(e, c); return v === undefined ? d : num(v); };
  const gs = (e, c, d = '') => { const v = g1(e, c); return v === undefined ? d : v.trim(); };

  /* ── 主解析 ── */
  function parse(text) {
    const P = pairsOf(text);
    const sec = {};
    for (let i = 0; i < P.length; i++) {
      if (P[i][0] === 0 && P[i][1].trim() === 'SECTION' && P[i + 1] && P[i + 1][0] === 2) {
        const name = P[i + 1][1].trim(); let j = i + 2;
        while (j < P.length && !(P[j][0] === 0 && P[j][1].trim() === 'ENDSEC')) j++;
        sec[name] = [i + 2, j]; i = j;
      }
    }
    // 檔頭
    const header = {};
    if (sec.HEADER) {
      let key = null;
      for (let i = sec.HEADER[0]; i < sec.HEADER[1]; i++) {
        const [c, v] = P[i];
        if (c === 9) { key = v.trim(); header[key] = []; } else if (key) header[key].push(v.trim());
      }
    }
    const hnum = (k, i = 0) => (header[k] && header[k][i] !== undefined ? num(header[k][i]) : null);
    const info = {
      version: header.$ACADVER ? header.$ACADVER[0] : '',
      insunits: hnum('$INSUNITS'), measurement: hnum('$MEASUREMENT'), dimlfac: hnum('$DIMLFAC'),
      extmin: header.$EXTMIN ? [hnum('$EXTMIN', 0), hnum('$EXTMIN', 1)] : null,
      extmax: header.$EXTMAX ? [hnum('$EXTMAX', 0), hnum('$EXTMAX', 1)] : null,
      codepage: header.$DWGCODEPAGE ? header.$DWGCODEPAGE[0] : '',
    };
    // 圖層
    const layers = {};
    if (sec.TABLES) for (const e of entityList(P, sec.TABLES[0], sec.TABLES[1])) {
      if (e.type !== 'LAYER') continue;
      const name = gs(e, 2), col = gn(e, 62, 7), flags = gn(e, 70, 0);
      layers[name] = { name, color: Math.abs(col) || 7, off: col < 0, frozen: !!(flags & 1) };
    }
    // 圖塊
    const blocks = {};
    if (sec.BLOCKS) {
      let cur = null;
      for (const e of entityList(P, sec.BLOCKS[0], sec.BLOCKS[1])) {
        if (e.type === 'BLOCK') cur = blocks[gs(e, 2)] = { name: gs(e, 2), base: [gn(e, 10), gn(e, 20)], ents: [] };
        else if (e.type === 'ENDBLK') cur = null;
        else if (cur) cur.ents.push(e);
      }
    }
    const ents = sec.ENTITIES ? entityList(P, sec.ENTITIES[0], sec.ENTITIES[1]) : [];
    // 標註：量測值 vs 定義點距離（驗證比例用）
    const dims = ents.filter(e => e.type === 'DIMENSION' && gn(e, 67) !== 1).map(e => ({
      layer: gs(e, 8, '0'), meas: g1(e, 42) !== undefined ? gn(e, 42) : null, type: gn(e, 70) & 7,
      p13: [gn(e, 13), gn(e, 23)], p14: [gn(e, 14), gn(e, 24)], rot: gn(e, 50) * D2R, text: gs(e, 1),
    }));
    for (const L of collectLayers(ents, blocks)) if (!layers[L]) layers[L] = { name: L, color: 7, off: false, frozen: false };
    return { header: info, layers, blocks, ents, dims };
  }
  function collectLayers(ents, blocks) {
    const s = new Set(); ents.forEach(e => s.add(gs(e, 8, '0')));
    Object.values(blocks).forEach(b => b.ents.forEach(e => s.add(gs(e, 8, '0'))));
    return s;
  }

  /* ── 2D 仿射變換 [a b c d e f]：x' = a x + c y + e；y' = b x + d y + f ── */
  const I = [1, 0, 0, 1, 0, 0];
  const mul = (m, n) => [m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1], m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5]];
  const ap = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];

  /* 凸度（bulge）折線段攤平 */
  function bulgeSeg(out, x1, y1, x2, y2, b, arcs) {
    if (!b) { out.push([x2, y2]); return; }
    const th = 4 * Math.atan(b), dx = x2 - x1, dy = y2 - y1, chord = Math.hypot(dx, dy);
    if (chord < 1e-12) { out.push([x2, y2]); return; }
    const r = chord / (2 * Math.sin(th / 2)), mx = (x1 + x2) / 2, my = (y1 + y2) / 2;
    const h = r * Math.cos(th / 2), nx = -dy / chord, ny = dx / chord;
    const cx = mx + nx * h, cy = my + ny * h;      // 依凸度正負，圓心在左／右側
    const a0 = Math.atan2(y1 - cy, x1 - cx);
    const n = Math.max(2, Math.ceil(Math.abs(th) / (Math.PI / 24)));
    const rr = Math.abs(r);
    for (let k = 1; k <= n; k++) { const a = a0 + th * k / n; out.push([cx + rr * Math.cos(a), cy + rr * Math.sin(a)]); }
    out[out.length - 1] = [x2, y2];
    if (arcs) arcs.push(th > 0 ? [cx, cy, rr, a0, a0 + th] : [cx, cy, rr, a0 + th, a0]);   // 逆時針：a0 → a1
  }
  function arcPts(cx, cy, r, a0, a1, step = Math.PI / 32) {
    let sweep = a1 - a0; while (sweep <= 0) sweep += TAU;
    const n = Math.max(2, Math.ceil(sweep / step)), out = [];
    for (let k = 0; k <= n; k++) { const a = a0 + sweep * k / n; out.push([cx + r * Math.cos(a), cy + r * Math.sin(a)]); }
    return out;
  }

  /* ── 圖塊展開成世界座標圖元 ── */
  function flatten(dxf, opt = {}) {
    const out = [], layers = dxf.layers, maxDepth = opt.maxDepth || 8;
    const colOf = (e, layer, inhColor) => {
      const c = g1(e, 62) !== undefined ? Math.abs(gn(e, 62)) : 256;
      if (c === 256) return (layers[layer] && layers[layer].color) || 7;
      if (c === 0) return inhColor || 7;
      return c;
    };
    function emit(e, M, inhLayer, inhColor, depth) {
      if (gn(e, 67) === 1) return;                    // 圖紙空間
      if (gn(e, 60) === 1) return;                    // 不可見
      let layer = gs(e, 8, '0'); if (layer === '0' && inhLayer) layer = inhLayer;   // 圖塊裡 0 層繼承插入點的圖層
      const c = colOf(e, layer, inhColor), t = e.type;
      // OCS：擠出方向 z < 0 → x 鏡像（Allegro／Creo 匯出的背面圖元常見）
      const ez = gn(e, 230, 1), flipX = ez < 0;
      const ocs = (x, y) => flipX ? [-x, y] : [x, y];
      const W = (x, y) => ap(M, x, y);
      const det = M[0] * M[3] - M[1] * M[2], sxy = Math.sqrt(Math.abs(det));
      const uniform = Math.abs(Math.hypot(M[0], M[1]) - Math.hypot(M[2], M[3])) < 1e-9 * Math.max(1, sxy) && Math.abs(M[0] * M[2] + M[1] * M[3]) < 1e-9 * Math.max(1, sxy * sxy);
      // 折線凸度段的圓弧（OCS）→ 世界座標；算法同 ARC（鏡像 → 角度反過來、等比變換才保得住圓）
      const arcsW = list => {
        if (!list.length || !uniform) return null;
        const rot = Math.atan2(M[1], M[0]), mir = det < 0;
        return list.map(([cx, cy, r, a0, a1]) => {
          [cx, cy] = ocs(cx, cy);
          if (flipX) { const b0 = Math.PI - a1, b1 = Math.PI - a0; a0 = b0; a1 = b1; }
          const [wx, wy] = W(cx, cy); let w0 = a0, w1 = a1;
          if (mir) { w0 = -a1; w1 = -a0; }
          return { cx: wx, cy: wy, r: r * sxy, a0: w0 + rot, a1: w1 + rot };
        });
      };
      const polyOut = (vs, closed) => {
        const arcs = [], pts = polyPts(vs, closed, arcs).map(([x, y]) => W(...ocs(x, y))), aw = arcsW(arcs);
        const o = { k: 'P', layer, c, pts, closed }; if (aw) o.arcs = aw; out.push(o);
      };
      if (t === 'LINE') {
        const [x1, y1] = W(gn(e, 10), gn(e, 20)), [x2, y2] = W(gn(e, 11), gn(e, 21));
        out.push({ k: 'L', layer, c, x1, y1, x2, y2 });
      } else if (t === 'CIRCLE' || t === 'ARC') {
        let [cx, cy] = ocs(gn(e, 10), gn(e, 20)); const r = gn(e, 40);
        let a0 = gn(e, 50) * D2R, a1 = t === 'ARC' ? gn(e, 51) * D2R : a0 + TAU;
        if (flipX) { const b0 = Math.PI - a1, b1 = Math.PI - a0; a0 = b0; a1 = b1; }
        if (uniform) {
          const [wx, wy] = W(cx, cy), rot = Math.atan2(M[1], M[0]), mir = det < 0;
          let w0 = a0, w1 = a1;
          if (mir) { w0 = -a1; w1 = -a0; }
          w0 += rot; w1 += rot;
          if (t === 'CIRCLE') out.push({ k: 'C', layer, c, cx: wx, cy: wy, r: r * sxy });
          else out.push({ k: 'A', layer, c, cx: wx, cy: wy, r: r * sxy, a0: w0, a1: w1 });
        } else {
          const pts = arcPts(cx, cy, r, a0, t === 'CIRCLE' ? a0 + TAU - 1e-9 : a1).map(([x, y]) => W(x, y));
          out.push({ k: 'P', layer, c, pts, closed: t === 'CIRCLE' });
        }
      } else if (t === 'LWPOLYLINE') {
        const vs = []; let cur = null;
        for (const [k, v] of e.g) {
          if (k === 10) { cur = { x: num(v), y: 0, b: 0 }; vs.push(cur); }
          else if (k === 20 && cur) cur.y = num(v);
          else if (k === 42 && cur) cur.b = num(v);
        }
        const closed = !!(gn(e, 70) & 1);
        if (vs.length) polyOut(vs, closed);
      } else if (t === 'POLYLINE') {
        const vs = (e._verts || []).map(v => ({ x: gn(v, 10), y: gn(v, 20), b: gn(v, 42) }));
        const closed = !!(gn(e, 70) & 1);
        if (vs.length) polyOut(vs, closed);
      } else if (t === 'ELLIPSE') {
        const cx = gn(e, 10), cy = gn(e, 20), mx = gn(e, 11), my = gn(e, 21), ratio = gn(e, 40, 1);
        let s0 = gn(e, 41, 0), s1 = gn(e, 42, TAU); if (s1 <= s0) s1 += TAU;
        const n = Math.max(8, Math.ceil((s1 - s0) / (Math.PI / 32))), pts = [];
        for (let k = 0; k <= n; k++) { const a = s0 + (s1 - s0) * k / n, ca = Math.cos(a), sa = Math.sin(a);
          pts.push(W(...ocs(cx + mx * ca - my * ratio * sa, cy + my * ca + mx * ratio * sa))); }
        out.push({ k: 'P', layer, c, pts, closed: Math.abs(s1 - s0 - TAU) < 1e-6 });
      } else if (t === 'SPLINE') {
        const fx = [], cxs = [];
        let fp = null, cp = null;
        for (const [k, v] of e.g) {
          if (k === 11) { fp = [num(v), 0]; fx.push(fp); } else if (k === 21 && fp) fp[1] = num(v);
          else if (k === 10) { cp = [num(v), 0]; cxs.push(cp); } else if (k === 20 && cp) cp[1] = num(v);
        }
        const src = fx.length >= 2 ? fx : cxs;           // 有擬合點用擬合點，否則用控制點近似
        if (src.length >= 2) out.push({ k: 'P', layer, c, pts: src.map(([x, y]) => W(x, y)), closed: !!(gn(e, 70) & 1) });
      } else if (t === 'SOLID' || t === 'TRACE' || t === '3DFACE') {
        const p = [[gn(e, 10), gn(e, 20)], [gn(e, 11), gn(e, 21)], [gn(e, 13), gn(e, 23)], [gn(e, 12), gn(e, 22)]];
        out.push({ k: 'P', layer, c, pts: p.map(([x, y]) => W(...ocs(x, y))), closed: true });
      } else if (t === 'POINT') {
        const [x, y] = W(gn(e, 10), gn(e, 20)); out.push({ k: 'X', layer, c, x, y });
      } else if (t === 'TEXT' || t === 'MTEXT') {
        const [x, y] = W(gn(e, 10), gn(e, 20));
        let s = gs(e, 1, ''); if (t === 'MTEXT') s = (gs(e, 3, '') + s).replace(/\\P/g, ' ').replace(/\\[A-Za-z][^;]*;/g, '').replace(/[{}]/g, '');
        const rot = (t === 'MTEXT' && g1(e, 11) !== undefined) ? Math.atan2(gn(e, 21), gn(e, 11)) : gn(e, 50) * D2R;
        out.push({ k: 'T', layer, c, x, y, h: gn(e, 40, 2.5) * sxy, rot: rot + Math.atan2(M[1], M[0]), s });
      } else if ((t === 'INSERT' || t === 'DIMENSION') && depth < maxDepth) {
        const b = dxf.blocks[gs(e, 2)]; if (!b) return;
        let N;
        if (t === 'DIMENSION') N = M;                     // 標註的匿名圖塊本身就在世界座標
        else {
          const ix = gn(e, 10), iy = gn(e, 20), sx = gn(e, 41, 1) || 1, sy = gn(e, 42, 1) || 1, rot = gn(e, 50) * D2R;
          const cr = Math.cos(rot), sr = Math.sin(rot);
          const L = mul([cr, sr, -sr, cr, 0, 0], [sx, 0, 0, sy, 0, 0]);
          let T = mul([1, 0, 0, 1, ix, iy], mul(L, [1, 0, 0, 1, -b.base[0], -b.base[1]]));
          if (flipX) T = mul([-1, 0, 0, 1, 0, 0], T);
          N = mul(M, T);
        }
        for (const be of b.ents) emit(be, N, layer, c, depth + 1);
      }
    }
    Object.values(dxf.blocks).forEach(b => { b.ents = attachVertices(b.ents); });   // 圖塊裡的 POLYLINE 也要接 VERTEX
    for (const e of attachVertices(dxf.ents)) emit(e, I, null, 0, 0);
    return out;
  }
  // 舊式 POLYLINE：後面接 VERTEX…SEQEND
  function attachVertices(ents) {
    if (ents._att) return ents;
    const out = []; let pl = null;
    for (const e of ents) {
      if (e.type === 'POLYLINE') { pl = e; pl._verts = []; out.push(e); }
      else if (e.type === 'VERTEX' && pl) pl._verts.push(e);
      else if (e.type === 'SEQEND') pl = null;
      else { pl = null; out.push(e); }
    }
    out._att = true;
    return out;
  }
  function polyPts(vs, closed, arcs) {
    const out = [[vs[0].x, vs[0].y]];
    for (let i = 1; i < vs.length; i++) bulgeSeg(out, vs[i - 1].x, vs[i - 1].y, vs[i].x, vs[i].y, vs[i - 1].b, arcs);
    if (closed && vs.length > 1) bulgeSeg(out, vs[vs.length - 1].x, vs[vs.length - 1].y, vs[0].x, vs[0].y, vs[vs.length - 1].b, arcs);
    return out;
  }

  /* ── 封閉外框：同一圖層的線段端點接起來，每個端點剛好接兩段 → 一圈 ──
     （元件外框常是散的 LINE／ARC，例如 Allegro 匯出的絲印、PA 外框）*/
  function buildLoops(prims, opt = {}) {
    const tol = opt.tol || 1e-3, loops = [], byLayer = new Map();
    for (const p of prims) {
      if (opt.layers && !opt.layers.has(p.layer)) continue;
      if (p.k === 'C') { loops.push(mkLoop(p.layer, arcPts(p.cx, p.cy, p.r, 0, TAU - 1e-9, Math.PI / 24), 1, p)); continue; }
      if (p.k === 'P' && p.closed && p.pts.length >= 3) { loops.push(mkLoop(p.layer, p.pts, p.pts.length, p)); continue; }
      let segPts = null;
      if (p.k === 'L') segPts = [[p.x1, p.y1], [p.x2, p.y2]];
      else if (p.k === 'A') segPts = arcPts(p.cx, p.cy, p.r, p.a0, p.a1, Math.PI / 24);
      else if (p.k === 'P' && !p.closed && p.pts.length >= 2) segPts = p.pts;
      if (!segPts) continue;
      if (Math.hypot(segPts[0][0] - segPts[segPts.length - 1][0], segPts[0][1] - segPts[segPts.length - 1][1]) < tol) {
        if (segPts.length >= 4) loops.push(mkLoop(p.layer, segPts.slice(0, -1), 1, p));   // 一條就自己繞一圈
        continue;
      }
      if (!byLayer.has(p.layer)) byLayer.set(p.layer, []);
      byLayer.get(p.layer).push(segPts);
    }
    for (const [layer, segs] of byLayer) {
      // 端點合併：距離 < tol 的視為同一點（查周圍 3×3 格，避免四捨五入剛好落在格線兩側）
      const grid = new Map(), node = [];
      const nodeId = (x, y) => {
        const gx = Math.floor(x / tol), gy = Math.floor(y / tol);
        for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
          const ids = grid.get((gx + dx) + ',' + (gy + dy)); if (!ids) continue;
          for (const id of ids) if (Math.abs(node[id][0] - x) <= tol && Math.abs(node[id][1] - y) <= tol) return id;
        }
        const id = node.length; node.push([x, y]); const k = gx + ',' + gy;
        if (!grid.has(k)) grid.set(k, []); grid.get(k).push(id); return id;
      };
      const ends = segs.map(sg => [nodeId(sg[0][0], sg[0][1]), nodeId(sg[sg.length - 1][0], sg[sg.length - 1][1])]);
      const adj = node.map(() => []);
      ends.forEach(([a, b], i) => { adj[a].push([i, 0]); adj[b].push([i, 1]); });
      const used = new Uint8Array(segs.length);
      for (let i = 0; i < segs.length; i++) {
        if (used[i]) continue;
        // 只收「每個端點剛好接兩段」的連通分量（有分岔、開口的不是封閉外框）
        const comp = [], stack = [i], seen = new Set([i]); let ok = true;
        while (stack.length) {
          const j = stack.pop(); comp.push(j);
          for (const nd of ends[j]) {
            if (adj[nd].length !== 2) ok = false;
            for (const [m] of adj[nd]) if (!seen.has(m)) { seen.add(m); stack.push(m); }
          }
          if (comp.length > 4000) { ok = false; break; }
        }
        comp.forEach(j => { used[j] = 1; });
        if (!ok || comp.length < 2) continue;
        const pts = []; let j = comp[0], end = 0;
        const start = ends[j][0];
        for (let guard = 0; guard <= comp.length; guard++) {
          const sg = end === 0 ? segs[j] : segs[j].slice().reverse();
          for (let q = 0; q < sg.length - 1; q++) pts.push(sg[q]);
          const tail = end === 0 ? ends[j][1] : ends[j][0];
          if (tail === start) break;
          const nb = adj[tail].find(([m]) => m !== j) || adj[tail][0];
          j = nb[0]; end = nb[1];
        }
        if (pts.length >= 3) loops.push(mkLoop(layer, pts, comp.length, null));
      }
    }
    return loops;
  }
  function mkLoop(layer, pts, nseg, src) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity, a = 0, per = 0;
    for (let i = 0; i < pts.length; i++) {
      const [x, y] = pts[i], [u, v] = pts[(i + 1) % pts.length];
      if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y;
      a += x * v - u * y; per += Math.hypot(u - x, v - y);
    }
    const area = Math.abs(a) / 2;
    return { layer, pts, nseg, x0, y0, x1, y1, w: x1 - x0, h: y1 - y0, cx: (x0 + x1) / 2, cy: (y0 + y1) / 2, area, per, circle: !!(src && src.k === 'C'), r: src && src.k === 'C' ? src.r : 0 };
  }
  function pointInLoop(L, x, y) {
    if (x < L.x0 || x > L.x1 || y < L.y0 || y > L.y1) return false;
    let inside = false; const p = L.pts;
    for (let i = 0, j = p.length - 1; i < p.length; j = i++) {
      const [xi, yi] = p[i], [xj, yj] = p[j];
      if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
    }
    return inside;
  }
  /* 同外形：大小（可轉 90°）、面積、周長都相同 */
  function sameShape(a, b, tol = 0.02) {
    const rel = (p, q) => Math.abs(p - q) <= Math.max(tol, 0.005 * Math.max(Math.abs(p), Math.abs(q)));
    const dimOk = (rel(a.w, b.w) && rel(a.h, b.h)) || (rel(a.w, b.h) && rel(a.h, b.w));
    return dimOk && rel(a.area, b.area) && rel(a.per, b.per);
  }

  /* 範圍（看全部用） */
  function extents(prims) {
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    const add = (x, y) => { if (x < x0) x0 = x; if (y < y0) y0 = y; if (x > x1) x1 = x; if (y > y1) y1 = y; };
    for (const p of prims) {
      if (p.k === 'L') { add(p.x1, p.y1); add(p.x2, p.y2); }
      else if (p.k === 'A' || p.k === 'C') { add(p.cx - p.r, p.cy - p.r); add(p.cx + p.r, p.cy + p.r); }
      else if (p.k === 'P') p.pts.forEach(q => add(q[0], q[1]));
      else if (p.k === 'X' || p.k === 'T') add(p.x, p.y);
    }
    return x0 <= x1 ? { x0, y0, x1, y1 } : { x0: 0, y0: 0, x1: 100, y1: 100 };
  }

  /* 端點（對位時吸附 PCB 角）*/
  function vertices(prims, layerOk) {
    const out = [];
    for (const p of prims) {
      if (layerOk && !layerOk(p.layer)) continue;
      if (p.k === 'L') { out.push([p.x1, p.y1], [p.x2, p.y2]); }
      else if (p.k === 'A') { out.push([p.cx + p.r * Math.cos(p.a0), p.cy + p.r * Math.sin(p.a0)], [p.cx + p.r * Math.cos(p.a1), p.cy + p.r * Math.sin(p.a1)]); }
      else if (p.k === 'C') out.push([p.cx, p.cy]);
      else if (p.k === 'P') p.pts.forEach(q => out.push(q));
      else if (p.k === 'X') out.push([p.x, p.y]);
    }
    return out;
  }

  /* 檔案單位 → mm（$INSUNITS）；0＝沒標 */
  const UNIT_MM = { 1: 25.4, 2: 304.8, 4: 1, 5: 10, 6: 1000, 8: 0.0000254, 9: 0.0254, 10: 914.4, 13: 0.001, 14: 100 };
  const UNIT_NAME = { 0: '未標單位', 1: '英寸', 2: '英尺', 4: 'mm', 5: 'cm', 6: 'm', 9: 'mil', 13: 'µm' };

  /* 標註驗證：量測值 vs 定義點距離（線性標註，DIMLFAC ＝ 1 時兩者應相等 → 圖面是 1:1）*/
  function dimCheck(dxf) {
    const out = [];
    for (const d of dxf.dims) {
      if (d.meas == null || (d.type !== 0 && d.type !== 1)) continue;
      const dx = d.p14[0] - d.p13[0], dy = d.p14[1] - d.p13[1];
      // 旋轉型（type 0）量的是沿標註方向的投影；對齊型（type 1）量的是兩點距離
      const geo = d.type === 0 ? Math.abs(dx * Math.cos(d.rot) + dy * Math.sin(d.rot)) : Math.hypot(dx, dy);
      if (geo > 1e-6) out.push({ meas: d.meas, geo, ratio: d.meas / geo, layer: d.layer });
    }
    return out;
  }

  /* ── 對位用的幾何工具 ── */

  /* 圖元的取樣點（算範圍、外框用） */
  function primPts(p) {
    if (p.k === 'L') return [[p.x1, p.y1], [p.x2, p.y2]];
    if (p.k === 'A') return arcPts(p.cx, p.cy, p.r, p.a0, p.a1, Math.PI / 32);
    if (p.k === 'C') return arcPts(p.cx, p.cy, p.r, 0, TAU - 1e-9, Math.PI / 16);
    if (p.k === 'P') return p.pts;
    if (p.k === 'X' || p.k === 'T') return [[p.x, p.y]];
    return [];
  }
  /* 同一圖層、端點相接（< tol）的圖元歸成一組：板框是一組（缺口、圓角都接在一起），
     碰到板框中段的隔牆（T 字接）不算相接 → 不會被併進板框。回傳每個圖元的組號（文字、點＝-1）。 */
  function components(prims, tol = 1e-3) {
    const par = prims.map((_, i) => i);
    const find = i => { while (par[i] !== i) { par[i] = par[par[i]]; i = par[i]; } return i; };
    const join = (a, b) => { a = find(a); b = find(b); if (a !== b) par[a] = b; };
    const grid = new Map();
    const touch = (i, layer, x, y) => {
      const gx = Math.floor(x / tol), gy = Math.floor(y / tol);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        for (const [j, q] of grid.get((gx + dx) + ',' + (gy + dy)) || []) if (prims[j].layer === layer && Math.abs(q[0] - x) <= tol && Math.abs(q[1] - y) <= tol) join(i, j);
      }
      const k = gx + ',' + gy; if (!grid.has(k)) grid.set(k, []); grid.get(k).push([i, [x, y]]);
    };
    prims.forEach((p, i) => {
      if (p.k === 'L') { touch(i, p.layer, p.x1, p.y1); touch(i, p.layer, p.x2, p.y2); }
      else if (p.k === 'A') { touch(i, p.layer, p.cx + p.r * Math.cos(p.a0), p.cy + p.r * Math.sin(p.a0)); touch(i, p.layer, p.cx + p.r * Math.cos(p.a1), p.cy + p.r * Math.sin(p.a1)); }
      else if (p.k === 'P' && !p.closed && p.pts.length) { const a = p.pts[0], b = p.pts[p.pts.length - 1]; touch(i, p.layer, a[0], a[1]); touch(i, p.layer, b[0], b[1]); }
    });
    return prims.map((p, i) => (p.k === 'X' || p.k === 'T' ? -1 : find(i)));
  }
  /* 點到圖元的距離（點選板框線用） */
  function distToPrim(p, x, y) {
    const seg = (x1, y1, x2, y2) => { const dx = x2 - x1, dy = y2 - y1, l2 = dx * dx + dy * dy; let t = l2 ? ((x - x1) * dx + (y - y1) * dy) / l2 : 0; t = Math.max(0, Math.min(1, t)); return Math.hypot(x - x1 - t * dx, y - y1 - t * dy); };
    if (p.k === 'L') return seg(p.x1, p.y1, p.x2, p.y2);
    if (p.k === 'C') return Math.abs(Math.hypot(x - p.cx, y - p.cy) - p.r);
    if (p.k === 'A') {
      let a = Math.atan2(y - p.cy, x - p.cx), s = p.a1 - p.a0; while (s <= 0) s += TAU;
      let d = a - p.a0; while (d < 0) d += TAU; while (d >= TAU) d -= TAU;
      if (d <= s) return Math.abs(Math.hypot(x - p.cx, y - p.cy) - p.r);
      const e0 = [p.cx + p.r * Math.cos(p.a0), p.cy + p.r * Math.sin(p.a0)], e1 = [p.cx + p.r * Math.cos(p.a1), p.cy + p.r * Math.sin(p.a1)];
      return Math.min(Math.hypot(x - e0[0], y - e0[1]), Math.hypot(x - e1[0], y - e1[1]));
    }
    if (p.k === 'P') { let m = Infinity; const q = p.pts, n = q.length; for (let i = 0; i < n - 1 + (p.closed ? 1 : 0); i++) { const a = q[i], b = q[(i + 1) % n]; m = Math.min(m, seg(a[0], a[1], b[0], b[1])); } return m; }
    return Infinity;
  }
  /* 長的直線段（虛擬角用）：LINE 與折線的直線段 */
  function straightSegs(prims, minLen) {
    const out = [];
    prims.forEach(p => {
      if (p.k === 'L') { if (Math.hypot(p.x2 - p.x1, p.y2 - p.y1) >= minLen) out.push({ x1: p.x1, y1: p.y1, x2: p.x2, y2: p.y2, layer: p.layer }); }
      else if (p.k === 'P') { const q = p.pts, n = q.length; for (let i = 0; i < n - 1 + (p.closed ? 1 : 0); i++) { const a = q[i], b = q[(i + 1) % n]; if (Math.hypot(b[0] - a[0], b[1] - a[1]) >= minLen) out.push({ x1: a[0], y1: a[1], x2: b[0], y2: b[1], layer: p.layer }); } }
    });
    return out;
  }
  /* 虛擬角：角被螺絲孔閃避（缺口、圓角、倒角）時，兩條板邊延伸的交點。
     segs＝游標附近的長直線段；R＝交點要離游標多近；D＝兩條線的端點要離交點多近（板邊在角附近結束）。 */
  function virtualCorner(segs, x, y, R, D) {
    let best = null;
    const cand = segs.filter(s => {
      const dx = s.x2 - s.x1, dy = s.y2 - s.y1, l = Math.hypot(dx, dy);
      return l > 0 && Math.abs((x - s.x1) * dy - (y - s.y1) * dx) / l <= R &&
        Math.min(Math.hypot(x - s.x1, y - s.y1), Math.hypot(x - s.x2, y - s.y2)) <= D + R;
    });
    for (let i = 0; i < cand.length; i++) for (let j = i + 1; j < cand.length; j++) {
      const a = cand[i], b = cand[j];
      const ux = a.x2 - a.x1, uy = a.y2 - a.y1, vx = b.x2 - b.x1, vy = b.y2 - b.y1;
      const lu = Math.hypot(ux, uy), lv = Math.hypot(vx, vy), cr = (ux * vy - uy * vx) / (lu * lv);
      if (Math.abs(cr) < 0.85) continue;                          // 夾角 < 約 58° 不算角
      const t = ((b.x1 - a.x1) * vy - (b.y1 - a.y1) * vx) / (ux * vy - uy * vx);
      const X = a.x1 + t * ux, Y = a.y1 + t * uy;
      const dP = Math.hypot(X - x, Y - y); if (dP > R) continue;
      const near = s => Math.min(Math.hypot(X - s.x1, Y - s.y1), Math.hypot(X - s.x2, Y - s.y2));
      if (near(a) > D || near(b) > D) continue;
      if (!best || dP < best.d - 1e-9) best = { p: [X, Y], d: dP, a, b };
    }
    return best;
  }

  /* ── 圖層的白話說明（給不是 Layout 的人看）：依常見命名（Cadence Allegro、Altium、Creo、AutoCAD）分類 ──
     grp：board 板框｜part 元件外框｜mech 機構｜detail 細節｜aux 輔助｜other 其他；on＝預設要不要顯示 */
  const LAYER_RULES = [
    [/^DEFPOINTS$/i, 'aux', 'AutoCAD 標註的定義點', '畫尺寸標註時自動產生的輔助點，不會印出來', false],
    [/AXES|AXIS|CENTER_?LINE|CENTRE/i, 'aux', '軸線／中心線', '機構軟體（Creo）的軸線與中心記號', false],
    [/DIM/i, 'aux', '尺寸標註', '機構標的尺寸', true],
    [/PHOTOPLOT|ARTWORK|FILM/i, 'aux', '底片外框', '製造用的底片範圍，不是板框', false],
    [/BG_OUTLINE|BOARD.?OUTLINE|DESIGN.?OUTLINE|BOARD.?GEOM|OUTLINE|PROFILE|EDGE.?CUT|KEEP.?OUT.?BOARD|^BOARD$/i, 'board', '板框', 'PCB 的外形（含螺絲孔閃避的缺口）', true],
    [/SILK|OVERLAY|LEGEND/i, 'part', '絲印', '印在板子上的元件外框線（最適合找元件本體）', true],
    [/ASSEMBLY|ASSY|PLACE.?BOUND|COURTYARD|BODY|COMPONENT/i, 'part', '元件本體外框', '元件的組裝外形或擺放範圍', true],
    [/(^|[^A-Z])PA([^A-Z]|$)|POWER.?AMP/i, 'part', 'PA 外框', '機構另外畫的 PA（功放）外框', true],
    [/RADIALL|CONN|SMP|BLIND/i, 'part', '接頭', 'RF 盲插接頭等', true],
    [/SCRW|SCREW|BOSS/i, 'mech', '螺絲', '螺絲孔與螺絲柱', true],
    [/GASKET|SEAL|FIP/i, 'mech', '防水膠條', '膠條的中心線', true],
    [/BARE.?COPPER|EXPOSED|GND.?RING|SHIELD/i, 'mech', '露銅接地／屏蔽罩', '屏蔽罩壓在 PCB 上的露銅接地帶', true],
    [/RESTRICT|KEEP.?OUT|KEEPOUT|NO.?PLACE/i, 'mech', '禁止擺件區', '機構限制不能放元件的範圍', true],
    [/SOLDER.?MASK|SOLDERMASK|^SM_|MASK/i, 'detail', '防焊開窗', '綠漆打開的地方（跟焊盤幾乎重疊，線很多）', false],
    [/PASTE|STENCIL/i, 'detail', '錫膏', '鋼板開孔（跟焊盤幾乎重疊）', false],
    [/DRILL|HOLE|VIA/i, 'detail', '鑽孔／導通孔', '孔位，數量通常很多', false],
    [/^PIN_|PAD|ETCH|CONDUCTOR|SIGNAL|COPPER|TOP.?LAYER|BOTTOM.?LAYER|^L\d+$/i, 'detail', '焊盤／銅箔', '元件的腳（焊盤）與走線，線非常多', false],
    [/^0$/, 'other', '預設圖層（0）', '內容看繪圖者放什麼（範例圖：板框與屏蔽罩隔牆）', true],
  ];
  const LAYER_GROUPS = { board: '板框', part: '元件外框', mech: '機構', detail: '細節（線很多，預設關）', aux: '輔助（預設關）', other: '其他' };
  function layerKind(name) {
    const face = /(^|[^A-Z])TOP([^A-Z]|$)|_T$|^T_/i.test(name) ? 'TOP 面' : /(^|[^A-Z])BOT(TOM)?([^A-Z]|$)|_B$|^B_/i.test(name) ? 'BOTTOM 面' : '';   // 整個字才算（PHOTOPLOT 裡的 TOP 不算）
    for (const [re, grp, label, desc, on] of LAYER_RULES) if (re.test(name)) return { grp, label: label + (face ? '（' + face + '）' : ''), desc, on };
    return { grp: 'other', label: '其他', desc: '看不出用途的圖層', on: true };
  }

  const api = { parse, flatten, buildLoops, pointInLoop, sameShape, extents, vertices, decodeBuffer, dimCheck, arcPts, UNIT_MM, UNIT_NAME,
    primPts, components, distToPrim, straightSegs, virtualCorner, layerKind, LAYER_GROUPS };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.DXF = api;
})(typeof window !== 'undefined' ? window : globalThis);
