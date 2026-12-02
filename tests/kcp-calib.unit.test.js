/* 對位數學單元測試：node tests/calib.unit.test.js
   合成一塊 PCB（L × W），元件的 5G RRU 座標已知 → 用各種旋轉、鏡像、點擊順序、遠端角畫成「圖面」→ 反算回來要一樣。 */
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
console.log(`calib: ${pass} passed, ${fail} failed (${cases} orientation cases)`);
process.exit(fail ? 1 : 0);
