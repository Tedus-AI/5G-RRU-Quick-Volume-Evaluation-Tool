/* 對位數學單元測試：node tests/kcp-calib.unit.test.js
   合成一塊 PCB（L × W），元件的 5G RRU 座標已知 → 用各種旋轉、鏡像、點擊順序、遠端角畫成「圖面」→ 反算回來要一樣。
   ④ 螺絲孔與缺口：找孔（同心併成一個、跨板邊／太大太小不算）、找板邊缺口（切成兩段的接回來、外凸圓角與接地帶不算、同圓心板框優先）、
   在哪一邊／哪個角；DXF 折線的凸度圓弧在旋轉、鏡像、放大的圖塊裡座標要對。 */
'use strict';
const C = require('../kcp/calib.js');
let pass = 0, fail = 0;
const ok = (cond, msg) => { if (cond) pass++; else { fail++; console.error('✗ ' + msg); } };
const near = (a, b, tol = 0.01) => Math.abs(a - b) <= tol;

const L = 350, W = 250;
const parts = [[252.1, 34.25], [252.1, 215.75], [10, 5], [340, 245], [175, 125]];   // [h, w]

/* 「圖面」：PCB 座標 (h, w) → 圖面點。view＝從哪一面看；rot＝圖面旋轉；k＝圖面單位/mm；t＝平移 */
function drawFn(view, rot, k, t) {
  const c = Math.cos(rot), s = Math.sin(rot);
  return (h, w) => {
    // 從散熱器側看、I/O 端在下：x＝w、y＝h；從濾波器側看：左右相反
    let x = view === 'hsk' ? w : W - w, y = h;
    x /= k; y /= k;
    return [c * x - s * y + t[0], s * x + c * y + t[1]];
  };
}

let cases = 0;
for (const view of ['hsk', 'filter'])
  for (const rot of [0, Math.PI / 2, Math.PI, -Math.PI / 2, 0.3])
    for (const k of [1, 0.5])
      for (const swap of [false, true])
        for (const far of ['left', 'right']) {
          const D = drawFn(view, rot, k, [1656.17, -127.77]);
          // 模式 A：I/O 端兩角＋遠端一角
          let A = D(0, 0), B = D(0, W); if (swap) [A, B] = [B, A];
          const Cc = far === 'left' ? D(L, 0) : D(L, W);
          const unitMm = k === 1 ? 1 : null;          // k=1 當 DXF（比例已知）；k=0.5 當 PDF（比例未知）
          const ra = C.solve({ mode: 'A', side: view, L, W, unit: unitMm, pts: [A, B, Cc] });
          ok(ra.ok, `A ${view} rot=${rot} k=${k} swap=${swap} far=${far}: ${ra.err}`);
          if (ra.ok) parts.forEach(([h, w]) => { const q = C.toPcb(ra, D(h, w)); ok(near(q.h, h) && near(q.w, w), `A map ${view} rot=${rot} k=${k} swap=${swap}: (${h},${w}) → (${q.h.toFixed(3)},${q.w.toFixed(3)})`); });
          cases++;
        }

/* 選錯面 → 橫向左右相反（高度不受影響）：說明「選錯面只影響 3D 左右」 */
{
  const D = drawFn('filter', 0, 1, [0, 0]);
  const r = C.solve({ mode: 'A', side: 'hsk', L, W, unit: 1, pts: [D(0, 0), D(0, W), D(L, 0)] });
  const q = C.toPcb(r, D(100, 30));
  ok(near(q.h, 100) && near(q.w, W - 30), 'wrong side mirrors lateral only');
}
ok(!C.solve({ mode: 'B', side: 'hsk', L, W, unit: 1, pts: [[0, 0], [250, 0], [0, 350]] }).ok, 'edge-only mode removed (2026-12-02)');
/* 檢查與擋下 */
{
  const D = drawFn('hsk', 0, 1, [0, 0]);
  ok(!C.solve({ mode: 'A', side: '', L, W, unit: 1, pts: [D(0, 0), D(0, W), D(L, 0)] }).ok, 'side required (no default)');
  ok(!C.solve({ mode: 'A', side: 'hsk', L: 0, W, unit: 1, pts: [D(0, 0), D(0, W), D(L, 0)] }).ok, 'L required');
  const wrongW = C.solve({ mode: 'A', side: 'hsk', L, W: 240, unit: 1, pts: [D(0, 0), D(0, W), D(L, 0)] });
  ok(!wrongW.ok && /差/.test(wrongW.err), 'width off by 4% blocks: ' + wrongW.err);
  const warnW = C.solve({ mode: 'A', side: 'hsk', L, W: 248, unit: 1, pts: [D(0, 0), D(0, W), D(L, 0)] });
  ok(warnW.ok && warnW.warns.length === 0, 'width off by 0.8% passes without warning');
  const w2 = C.solve({ mode: 'A', side: 'hsk', L, W: 245, unit: 1, pts: [D(0, 0), D(0, W), D(L, 0)] });
  ok(w2.ok && w2.warns.some(s => /板寬/.test(s)), 'width off by 2% warns');
  const inch = drawFn('hsk', 0, 25.4, [0, 0]);
  const ri = C.solve({ mode: 'A', side: 'hsk', L, W, unit: 1, pts: [inch(0, 0), inch(0, W), inch(L, 0)] });
  ok(!ri.ok && /英寸/.test(ri.err), 'inch drawing detected: ' + ri.err);
  const skew = C.solve({ mode: 'A', side: 'hsk', L, W, unit: 1, pts: [D(0, 0), D(0, W), D(L, 20)] });
  ok(skew.ok && skew.warns.some(s => /正對面/.test(s)), 'third corner not opposite warns');
  ok(!C.solve({ mode: 'A', side: 'hsk', L, W, unit: 1, pts: [D(0, 0), D(0, W), D(0, 100)] }).ok, 'third point on edge line fails');
}
/* 一列多顆 */
{
  const s1 = C.rowSummary([{ h: 252.1 }, { h: 252.1 }, { h: 252.3 }, { h: 252.0 }]);
  ok(!s1.perInstance && near(s1.height, 252.15) && s1.groups.length === 1, 'TDD row: one height (mid of range)');
  const s2 = C.rowSummary([410, 410, 410.5, 409.8, 310, 310.2, 310, 309.9].map(h => ({ h })));
  ok(s2.perInstance && near(s2.height, 410.5) && s2.groups.length === 2 && s2.groups[0].n === 4 && s2.groups[1].n === 4, 'FDD shared row: max + two groups of 4');
  ok(near(s2.overEst, 100.6), 'over-estimate span');
  const nums = C.numberPicks([{ q: { w: 200, h: 1 } }, { q: { w: 20, h: 1 } }, { q: { w: 100.2, h: 5 } }, { q: { w: 100, h: 1 } }]);
  ok(nums.map(p => p.q.w).join(',') === '20,100,100.2,200', 'numbering left to right, then by height');
}
/* 點 PCB 外框：板子四角有螺絲孔閃避（缺口）→ 外框的外接矩形＝PCB；選一條邊當 I/O 端 */
for (const view of ['hsk', 'filter']) for (const rot of [0, 0.4, Math.PI / 2, Math.PI]) for (const io of [0, 1, 2, 3]) {
  const D = drawFn(view, rot, 1, [300, -40]);
  // 外框取樣：四條邊（角內縮 8 mm 的缺口：角本身沒有點）＋缺口圓弧上的點
  const outline = [], segs = [];
  const edge = (h1, w1, h2, w2) => { const a = D(h1, w1), b = D(h2, w2); outline.push(a, b); segs.push([a[0], a[1], b[0], b[1]]); };
  edge(0, 8, 0, W - 8); edge(8, W, L - 8, W); edge(L, W - 8, L, 8); edge(L - 8, 0, 8, 0);
  [[0, 0], [0, W], [L, W], [L, 0]].forEach(([h, w]) => { for (let k = 0; k <= 8; k++) { const a = k / 8 * Math.PI / 2; outline.push(D(h + (h ? -1 : 1) * 8 * Math.sin(a), w + (w ? -1 : 1) * 8 * Math.cos(a))); } });
  const box = C.orientedBox(outline, C.edgeAngle(segs));
  ok((near(box.w, L) && near(box.h, W)) || (near(box.w, W) && near(box.h, L)), `outline box ${view} rot=${rot}: ${box.w.toFixed(2)} x ${box.h.toFixed(2)}`);
  // 使用者點「I/O 端那條邊」：拿真的 I/O 板邊上的一點
  const ioMid = D(0.5, W / 2), i = C.nearestEdge(box.corners, ioMid);
  const r = C.solve({ mode: 'A', side: view, L, W, unit: 1, pts: C.rectPts(box.corners, i) });
  ok(r.ok, `outline solve ${view} rot=${rot}: ${r.err}`);
  if (r.ok) parts.forEach(([h, w]) => { const q = C.toPcb(r, D(h, w)); ok(near(q.h, h) && near(q.w, w), `outline map ${view} rot=${rot}: (${h},${w}) → (${q.h.toFixed(3)},${q.w.toFixed(3)})`); });
  void io;
}
/* ── ④ 螺絲孔與板邊缺口（機構圖 → 3D）── */
const TAU = Math.PI * 2;
const circP = (cx, cy, r, n, layer = 'L') => ({ k: 'P', layer, closed: true, pts: Array.from({ length: n }, (_, i) => [cx + r * Math.cos(i / n * TAU), cy + r * Math.sin(i / n * TAU)]) });
{ // circleOf
  ok(C.circleOf({ k: 'C', cx: 1, cy: 2, r: 3 }).r === 3, 'circleOf CIRCLE');
  const c2 = C.circleOf({ k: 'P', closed: true, pts: [], arcs: [{ cx: 5, cy: 6, r: 2, a0: 0, a1: Math.PI }, { cx: 5, cy: 6, r: 2, a0: Math.PI, a1: TAU }] });
  ok(c2 && near(c2.cx, 5) && near(c2.cy, 6) && near(c2.r, 2), 'circleOf closed polyline of two bulge arcs');
  ok(!C.circleOf({ k: 'P', closed: true, pts: [], arcs: [{ cx: 5, cy: 6, r: 2, a0: 0, a1: Math.PI }, { cx: 5, cy: 6.5, r: 2, a0: Math.PI, a1: TAU }] }), 'circleOf rejects arcs of two circles');
  ok(!C.circleOf({ k: 'P', closed: true, pts: [], arcs: [{ cx: 5, cy: 6, r: 2, a0: 0, a1: Math.PI }] }), 'circleOf rejects half circle + chord (slot end)');
  const c3 = C.circleOf(circP(10, 20, 1.5, 24));
  ok(c3 && near(c3.cx, 10) && near(c3.cy, 20) && near(c3.r, 1.5), 'circleOf flattened circle (24 segments)');
  ok(!C.circleOf(Object.assign(circP(10, 20, 1.5, 24), { closed: false })), 'circleOf open polyline → null');
  ok(!C.circleOf({ k: 'P', closed: true, pts: [[0, 0], [4, 0], [4, 4], [0, 4], [0, 1], [0, 2], [0, 3], [1, 4], [2, 4], [3, 4], [4, 3], [4, 2]] }), 'circleOf square → null');
}
{ // notchEdge：k 0 左、1 遠端、2 右、3 I/O 端；角 0 I/O 左、1 遠端左、2 遠端右、3 I/O 右
  const E = (h, w, r) => { const o = C.notchEdge({ h, w }, r, L, W); return o.k + (o.corner ? 'c' : ''); };
  ok(E(175, 0, 6) === '0' && E(350, 125, 6) === '1' && E(175, 250, 6) === '2' && E(0, 125, 6) === '3', 'notchEdge sides');
  ok(E(0, 0, 8) === '0c' && E(350, 0, 8) === '1c' && E(350, 250, 8) === '2c' && E(0, 250, 8) === '3c', 'notchEdge corners');
  ok(E(3, 4, 8) === '0c' && E(10, 2, 8) === '0', 'notchEdge corner only when the circle reaches both edges');
  ok(E(175, -2, 6) === '0' && E(-1, 125, 6) === '3', 'notchEdge centre outside the board');
}
/* 圓弧：在圖面上從 p0 經 pm 到 p1（逆時針的那一段） */
function arcThrough(c, p0, pm, p1, r, layer) {
  const a = p => Math.atan2(p[1] - c[1], p[0] - c[0]), md = x => ((x % TAU) + TAU) % TAU;
  const t0 = a(p0), tm = a(pm), t1 = a(p1), ccw = md(tm - t0) < md(t1 - t0);
  return ccw ? { k: 'A', layer, cx: c[0], cy: c[1], r, a0: t0, a1: t1 } : { k: 'A', layer, cx: c[0], cy: c[1], r, a0: t1, a1: t0 };
}
for (const view of ['hsk', 'filter']) for (const rot of [0, 0.4, Math.PI]) for (const k of [1, 0.5]) {
  const D = drawFn(view, rot, k, [500, -70]), tag = `${view} rot=${rot} k=${k}`;
  const cal = C.solve({ mode: 'A', side: view, L, W, unit: k === 1 ? 1 : null, pts: [D(0, 0), D(0, W), D(L, 0)] });
  ok(cal.ok, 'notch/hole cal ' + tag + ': ' + cal.err);
  if (!cal.ok) continue;
  const pr = [], du = mm => mm / k;
  const notch = (h, w, r, from, mid, to, layer = 'BG_OUTLINE') => pr.push(arcThrough(D(h, w), D(...from), D(...mid), D(...to), du(r), layer));
  const s45 = Math.SQRT1_2;
  notch(0, 0, 8, [0, 8], [8 * s45, 8 * s45], [8, 0]);                       // I/O 端左角
  notch(L, W, 8, [L, W - 8], [L - 8 * s45, W - 8 * s45], [L - 8, W]);       // 遠端右角
  // 左邊中間 R6：切成兩段（Allegro 常這樣）→ 要接回一個
  const c0 = D(175, 0);
  pr.push(arcThrough(c0, D(169, 0), D(175 - 6 * s45, 6 * s45), D(175, 6), du(6), 'BG_OUTLINE'));
  pr.push(arcThrough(c0, D(175, 6), D(175 + 6 * s45, 6 * s45), D(181, 0), du(6), 'BG_OUTLINE'));
  notch(175, W, 6, [181, W], [175, W - 6], [169, W]);                       // 右邊中間 R6
  notch(175, W, 6.4, [181.4, W], [175, W - 6.4], [168.6, W], 'PIN_TOP');    // 同一個圓心、別的圖層（板框優先）
  notch(L, 125, 5, [L, 130], [L - 5, 125], [L, 120], 'SILK');              // 遠端 R5：只有別的圖層也找得到
  // 不是缺口：外凸的板角圓角（圓心在板內）、同心但兩端不在板邊（屏蔽罩接地帶）、太小、太大、整圈
  pr.push(arcThrough(D(4, W - 4), D(0, W - 4), D(4 - 4 * s45, W - 4 + 4 * s45), D(4, W), du(4), 'BG_OUTLINE'));
  notch(175, 0, 12, [175 - 12 * s45, 12 * s45], [175, 12], [175 + 12 * s45, 12 * s45], 'GND');
  notch(0, 125, 1, [0, 124], [1, 125], [0, 126]);
  notch(0, 60, 25, [0, 35], [25, 60], [0, 85]);
  pr.push({ k: 'C', layer: '00-SCRW', cx: D(175, 0)[0], cy: D(175, 0)[1], r: du(2) });
  const ns = C.findNotches(pr, cal, { prefer: ly => ly === 'BG_OUTLINE' });
  const got = ns.map(n => `${Math.round(n.q.h)},${Math.round(n.q.w)},R${+n.r.toFixed(2)},${n.k}${n.corner ? 'c' : ''},${n.layer}`).join(' ');
  ok(got === '0,0,R8,0c,BG_OUTLINE 175,0,R6,0,BG_OUTLINE 350,125,R5,1,SILK 175,250,R6,2,BG_OUTLINE 350,250,R8,2c,BG_OUTLINE', 'findNotches ' + tag + ': ' + got);
  ok(ns.every(n => Array.isArray(n.p) && near(C.toPcb(cal, n.p).h, n.q.h)), 'findNotches keeps drawing coords ' + tag);

  // 孔：同心的鑽孔＋焊盤併成一個；攤平成線段的圓；跨板邊、太大、太小的不算
  const hp = [], circ = (h, w, r, layer) => { const c = D(h, w); hp.push({ k: 'C', layer, cx: c[0], cy: c[1], r: du(r) }); };
  circ(240, 8, 1.65, 'DRILL'); circ(240, 8, 3.25, 'PIN_TOP');
  circ(12, 238, 1.65, 'DRILL'); circ(12, 238, 3.25, 'PIN_TOP');
  { const c = D(120, 125); hp.push(circP(c[0], c[1], du(1.5), 24, 'DRILL')); }
  circ(60, 60, 1, 'DRILL');                     // Ø2.0（不是鎖附孔，預設不採用）
  circ(1, 100, 1.65, 'DRILL');                  // 跨 I/O 端板邊
  circ(200, 200, 10, 'SILK');                   // Ø20（元件外框）
  circ(200, 100, 0.4, 'DRILL');                 // Ø0.8（導通孔）
  const hs = C.findHoles(hp, cal);
  const hg = hs.map(o => `${Math.round(o.q.h)},${Math.round(o.q.w)},${o.d.toFixed(2)},${o.ring.toFixed(2)}`).join(' ');
  ok(hg === '12,238,3.30,6.50 60,60,2.00,2.00 120,125,3.00,3.00 240,8,3.30,6.50', 'findHoles ' + tag + ': ' + hg);
  ok(hs[0].layers.join(',') === 'DRILL,PIN_TOP' && near(C.toPcb(cal, hs[0].p).w, 238), 'findHoles merges concentric layers, p = drill centre ' + tag);
  const gs = C.holeGroups(hs).map(g => g.key + '×' + g.n + (g.def ? '*' : '')).join(' ');
  ok(gs === '3.3×2* 2.0×1 3.0×1*', 'holeGroups ' + tag + ': ' + gs);
}
ok(C.holeKey(3.2999) === '3.3' && C.holeKey(2) === '2.0' && C.holeKey(4.649) === '4.6', 'holeKey to 0.1 mm');
{ // arcList：同圓心同半徑、首尾相接才接；不同圖層不接；keep 先篩
  const A = (a0, a1, layer = 'L', r = 5) => ({ k: 'A', layer, cx: 0, cy: 0, r, a0, a1 });
  const l1 = C.arcList([A(0, 1), A(1, 2), A(2.5, 3)]);
  ok(l1.length === 2 && near(l1.find(a => near(a.a0, 0)).sw, 2), 'arcList joins contiguous arcs only');
  ok(C.arcList([A(0, 1), A(1, 2, 'M')]).length === 2, 'arcList keeps layers apart');
  ok(C.arcList([A(5, 1)]).length === 1 && near(C.arcList([A(5, 1)])[0].sw, 1 + TAU - 5), 'arcList wraps through 0');
  ok(C.arcList([A(0, 1, 'L', 50), A(0, 1)], a => a.r < 20).length === 1, 'arcList keep filter');
  const big = []; for (let i = 0; i < 4000; i++) big.push({ k: 'A', layer: 'PIN', cx: i, cy: i % 7, r: 0.3, a0: 0, a1: 1.5 });
  const t0 = Date.now(); C.arcList(big.concat([A(0, 3), A(3, 6)]), a => a.r >= 3); ok(Date.now() - t0 < 200, 'arcList skips small pad arcs fast');
}
{ // DXF：折線凸度段在圖塊裡（旋轉、鏡像、放大）→ 世界座標的圓弧跟攤平的點對得上；不等比 → 不給圓弧
  const DX = require('../kcp/dxf.js');
  const dxfOf = (sx, sy, rotDeg) => {
    const o = [], put = (c, v) => o.push(String(c), String(v));
    put(0, 'SECTION'); put(2, 'BLOCKS');
    put(0, 'BLOCK'); put(2, 'B'); put(10, 1); put(20, 2);
    // 封閉圓：兩個頂點、凸度 1（半圓 × 2），圓心 (11, 2)、半徑 3
    put(0, 'LWPOLYLINE'); put(8, 'DRILL'); put(70, 1); put(10, 8); put(20, 2); put(42, 1); put(10, 14); put(20, 2); put(42, 1);
    // 開放折線：直線 → 凸度 −0.4 的圓弧 → 直線
    put(0, 'LWPOLYLINE'); put(8, 'BG_OUTLINE'); put(70, 0); put(10, 0); put(20, 0); put(10, 10); put(20, 0); put(42, -0.4); put(10, 20); put(20, 0); put(10, 30); put(20, 0);
    put(0, 'ENDBLK'); put(0, 'ENDSEC');
    put(0, 'SECTION'); put(2, 'ENTITIES'); put(0, 'INSERT'); put(8, '0'); put(2, 'B'); put(10, 100); put(20, 50); put(41, sx); put(42, sy); put(50, rotDeg); put(0, 'ENDSEC'); put(0, 'EOF');
    return o.join('\n') + '\n';
  };
  for (const [sx, sy, rd] of [[1, 1, 0], [2, 2, 30], [-1, 1, 0], [-2, 2, 75], [1, -1, 200]]) {
    const pr = DX.flatten(DX.parse(dxfOf(sx, sy, rd))), tag = `scale ${sx},${sy} rot ${rd}`;
    const cp = pr.find(p => p.layer === 'DRILL'), op = pr.find(p => p.layer === 'BG_OUTLINE');
    const cr = Math.cos(rd * Math.PI / 180), sr = Math.sin(rd * Math.PI / 180), T = (x, y) => { const X = (x - 1) * sx, Y = (y - 2) * sy; return [100 + cr * X - sr * Y, 50 + sr * X + cr * Y]; };
    const cc = C.circleOf(cp), want = T(11, 2);
    ok(cc && near(cc.cx, want[0], 1e-6) && near(cc.cy, want[1], 1e-6) && near(cc.r, 3 * Math.abs(sx), 1e-6), 'dxf bulge circle in block ' + tag);
    ok(op.arcs && op.arcs.length === 1, 'dxf open polyline keeps one arc ' + tag);
    if (op.arcs && op.arcs.length === 1) {
      const a = op.arcs[0], at = t => [a.cx + a.r * Math.cos(t), a.cy + a.r * Math.sin(t)];
      const onPts = q => Math.min(...op.pts.map(p => Math.hypot(p[0] - q[0], p[1] - q[1])));
      let sw = a.a1 - a.a0; while (sw <= 0) sw += TAU;
      const e0 = T(10, 0), e1 = T(20, 0), ends = [at(a.a0), at(a.a0 + sw)];
      ok(ends.some(q => near(q[0], e0[0], 1e-6) && near(q[1], e0[1], 1e-6)) && ends.some(q => near(q[0], e1[0], 1e-6) && near(q[1], e1[1], 1e-6)), 'dxf arc ends on the chord ends ' + tag);
      ok(onPts(at(a.a0 + sw / 2)) < 0.05 * Math.abs(sx) && near(sw, 4 * Math.atan(0.4), 1e-9), 'dxf arc runs along the flattened points (ccw a0 → a1) ' + tag);
    }
  }
  const np = DX.flatten(DX.parse(dxfOf(2, 1, 0)));
  ok(!np.find(p => p.layer === 'BG_OUTLINE').arcs && !C.circleOf(np.find(p => p.layer === 'DRILL')), 'non-uniform scale → no arcs (ellipse is not a hole)');
}
console.log(`calib: ${pass} passed, ${fail} failed (${cases} orientation cases)`);
process.exit(fail ? 1 : 0);
