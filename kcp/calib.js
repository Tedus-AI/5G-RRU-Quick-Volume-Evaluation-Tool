/* calib.js — 圖面座標 ↔ 5G RRU 座標（純函式；畫面與單元測試共用，單一事實來源）
 *
 * 5G RRU 的定義（見 docs/PLAN.md 第 1 節）：
 *   元件相對高度 h ＝ 元件中心距 PCB「I/O 端板邊」（mm）
 *   橫向位置     w ＝ 元件中心距 PCB「左緣」（mm）；左緣＝從散熱器（鰭片）側看、I/O 端朝下時的左手邊
 *
 * 圖面座標一律 y 朝上（DXF 原生座標）。
 *
 * solve(cfg) → { ok, err, warns[], O, n, z, s, corners, measured, … }
 *   cfg.side   'hsk'（從散熱器側看）| 'filter'（從濾波器側看）—— 必填，不給預設
 *   cfg.L, cfg.W   PCB 長（I/O 端到遠端）、寬（mm）—— 必填
 *   cfg.unit   每一個圖面單位是幾 mm（DXF：1）；null ＝ 比例未知 → 由 PCB 寬推比例
 *   cfg.mode   'A'：pts = [A, B, C]  A、B＝I/O 端板邊的兩個角，C＝遠端任一個角
 *              （畫面的「點 PCB 外框」也是走這裡：外接矩形推出三個角；「只看得到一條板邊」使用者決定移除，2026-12-02）
 */
(function (root) {
  'use strict';
  const sub = (a, b) => [a[0] - b[0], a[1] - b[1]];
  const add = (a, b) => [a[0] + b[0], a[1] + b[1]];
  const mulv = (a, k) => [a[0] * k, a[1] * k];
  const dot = (a, b) => a[0] * b[0] + a[1] * b[1];
  const len = a => Math.hypot(a[0], a[1]);
  const unit = a => { const l = len(a); return [a[0] / l, a[1] / l]; };

  const TOL_WARN = 0.01, TOL_ERR = 0.03;      // 尺寸差 > 1% 警告、> 3% 擋下

  function solve(cfg) {
    const warns = [];
    const fail = err => ({ ok: false, err, warns });
    if (cfg.side !== 'hsk' && cfg.side !== 'filter') return fail('請選「這張圖從哪一面看」');
    if (!(cfg.L > 0) || !(cfg.W > 0)) return fail('請先填 PCB 長、寬（mm）');
    const pts = cfg.pts || [];
    if (pts.length < 3 || pts.some(p => !p)) return fail('還沒點完');
    const [A, B, X] = pts;
    const ab = sub(B, A), abLen = len(ab);
    if (abLen < 1e-9) return fail('兩個角點在同一個位置');
    const u = unit(ab);
    let nIn = [-u[1], u[0]];                         // 板邊的法向，取指向第三點（板子內側）的那一邊
    const sideX = dot(sub(X, A), nIn);
    if (Math.abs(sideX) < 1e-9 * Math.max(1, abLen)) return fail('第三點落在板邊的延長線上，分不出板子在哪一側');
    if (sideX < 0) nIn = [-nIn[0], -nIn[1]];

    // 比例：每一個圖面單位幾 mm
    const sFit = cfg.W / abLen;
    const s = cfg.unit > 0 ? cfg.unit : sFit;
    const wMeas = abLen * s, dW = wMeas / cfg.W - 1;
    if (cfg.unit > 0) {
      if (Math.abs(dW) > TOL_ERR) {
        const r = abLen / cfg.W;
        if (Math.abs(r * 25.4 - 1) < 0.02) return fail('量到的板寬是 ' + fmt(wMeas) + '，PCB 寬是 ' + fmt(cfg.W) + '：差 25.4 倍，圖面單位可能是英寸');
        return fail('量到的板寬 ' + fmt(wMeas) + ' mm，跟 PCB 寬 ' + fmt(cfg.W) + ' mm 差 ' + pct(dW) + '：可能點錯角，或 PCB 尺寸不對');
      }
      if (Math.abs(dW) > TOL_WARN) warns.push('量到的板寬 ' + fmt(wMeas) + ' mm，PCB 寬填 ' + fmt(cfg.W) + ' mm（差 ' + pct(dW) + '）：位置以圖面為準換算；PCB 尺寸請到 5G RRU 確認');
    }

    let n, ioA, ioB, lMeas = null, cornerInfo = null;
    if (cfg.mode === 'A') {
      n = nIn;                                     // A、B 在 I/O 端 → 往內＝往遠端＝高度方向
      const Lp = dot(sub(X, A), n);
      lMeas = Lp * s;
      const dL = lMeas / cfg.L - 1;
      if (cfg.unit > 0) {
        if (Math.abs(dL) > TOL_ERR) return fail('量到的板長 ' + fmt(lMeas) + ' mm，跟 PCB 長 ' + fmt(cfg.L) + ' mm 差 ' + pct(dL) + '：第三個角可能點錯，或 PCB 尺寸不對');
        if (Math.abs(dL) > TOL_WARN) warns.push('量到的板長 ' + fmt(lMeas) + ' mm，PCB 長填 ' + fmt(cfg.L) + ' mm（差 ' + pct(dL) + '）');
      } else if (Math.abs(dL) > TOL_ERR) {
        return fail('長寬比對不上：圖面 ' + fmt(lMeas) + ' × ' + fmt(cfg.W) + '，PCB ' + fmt(cfg.L) + ' × ' + fmt(cfg.W) + '（差 ' + pct(dL) + '）');
      } else if (Math.abs(dL) > TOL_WARN) warns.push('長寬比差 ' + pct(dL));
      // 第三點應該是 A 或 B 正對面的角
      const t = dot(sub(X, A), u) / abLen, off = Math.min(Math.abs(t), Math.abs(t - 1)) * abLen;
      const ang = Math.atan2(off, Math.abs(Lp)) * 180 / Math.PI;
      cornerInfo = { ang };
      if (ang > 1) warns.push('第三個角不在 I/O 端兩角的正對面（偏 ' + ang.toFixed(1) + '°）：請確認點的是 PCB 的角');
      ioA = A; ioB = B;
    } else return fail('未知的對位方式');

    // 橫向的正方向：從散熱器側看、高度朝上時，往右＝橫向增加（n 順時針轉 90°）；從濾波器側看相反
    let z = [n[1], -n[0]];
    if (cfg.side === 'filter') z = [-z[0], -z[1]];
    const O = dot(sub(ioB, ioA), z) < 0 ? ioB : ioA;  // I/O 端兩角中，橫向較小的那個＝(高度 0, 橫向 0)
    const res = { ok: true, warns, O, n, z, s, u, mode: cfg.mode, side: cfg.side, L: cfg.L, W: cfg.W,
      measured: { W: wMeas, L: lMeas }, cornerInfo, unitKnown: cfg.unit > 0 };
    res.corners = [toDrawing(res, 0, 0), toDrawing(res, 0, cfg.W), toDrawing(res, cfg.L, cfg.W), toDrawing(res, cfg.L, 0)];
    return res;
  }

  /* 圖面點 → { h: 元件相對高度, w: 橫向 }（mm） */
  function toPcb(cal, P) {
    const d = sub(P, cal.O);
    return { h: dot(d, cal.n) * cal.s, w: dot(d, cal.z) * cal.s };
  }
  /* 5G RRU 座標 → 圖面點（畫疊圖用） */
  function toDrawing(cal, h, w) {
    return add(cal.O, add(mulv(cal.n, h / cal.s), mulv(cal.z, w / cal.s)));
  }
  /* 在 PCB 範圍內嗎（容許 0.5 mm） */
  function inside(cal, q, tol = 0.5) { return q.h >= -tol && q.h <= cal.L + tol && q.w >= -tol && q.w <= cal.W + tol; }

  /* 同一列多顆：高度取最高（溫度計算用、偏保守）；高度差 > 2 mm 才另存逐顆位置（3D 用）；依高度分群顯示 */
  const SPREAD_MM = 2;
  function rowSummary(qs) {
    if (!qs.length) return null;
    const hs = qs.map(q => q.h).sort((a, b) => a - b);
    const max = hs[hs.length - 1], min = hs[0], spread = max - min;
    const groups = [];
    for (const h of hs) {
      const g = groups[groups.length - 1];
      if (g && h - g.max <= SPREAD_MM) { g.max = h; g.n++; g.sum += h; } else groups.push({ min: h, max: h, n: 1, sum: h });
    }
    groups.forEach(g => { g.h = g.sum / g.n; delete g.sum; });
    groups.reverse();                               // 高的在前
    return { height: spread <= SPREAD_MM ? (min + max) / 2 : max, max, min, spread, perInstance: spread > SPREAD_MM, groups,
      overEst: spread > SPREAD_MM ? spread : 0 };
  }
  /* 編號：由左到右（橫向小 → 大），同橫向再依高度小 → 大；跟 5G RRU 3D 每一路的順序一致 */
  function numberPicks(picks) {
    return picks.slice().sort((a, b) => (Math.abs(a.q.w - b.q.w) > 0.5 ? a.q.w - b.q.w : a.q.h - b.q.h));
  }

  const fmt = v => (Math.round(v * 10) / 10).toFixed(1);
  const pct = r => (r >= 0 ? '+' : '') + (r * 100).toFixed(1) + '%';

  /* ── 點 PCB 外框對位（板子角有螺絲孔閃避、圓角時用）──
     外框上的所有點 → 依板邊方向（angle）的外接矩形；四個角依序繞一圈 */
  function orientedBox(points, angle) {
    const c = Math.cos(angle), s = Math.sin(angle);
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const [x, y] of points) { const u = c * x + s * y, v = -s * x + c * y; if (u < x0) x0 = u; if (u > x1) x1 = u; if (v < y0) y0 = v; if (v > y1) y1 = v; }
    const back = (u, v) => [c * u - s * v, s * u + c * v];
    return { corners: [back(x0, y0), back(x1, y0), back(x1, y1), back(x0, y1)], w: x1 - x0, h: y1 - y0 };
  }
  /* 板邊方向：最長的直線段（取 0～90°）；矩形的邊一定跟它平行或垂直 */
  function edgeAngle(segs) {
    let best = null, bl = -1;
    for (const q of segs) { const l = Math.hypot(q[2] - q[0], q[3] - q[1]); if (l > bl) { bl = l; best = q; } }
    if (!best) return 0;
    let a = Math.atan2(best[3] - best[1], best[2] - best[0]) % (Math.PI / 2); if (a < 0) a += Math.PI / 2;
    return a;
  }
  /* 矩形哪一條邊離 P 最近（第 i 條＝corners[i] → corners[i+1]） */
  function nearestEdge(corners, P) {
    let bi = 0, bd = Infinity;
    for (let i = 0; i < 4; i++) {
      const a = corners[i], b = corners[(i + 1) % 4], dx = b[0] - a[0], dy = b[1] - a[1], l2 = dx * dx + dy * dy;
      const t = Math.max(0, Math.min(1, ((P[0] - a[0]) * dx + (P[1] - a[1]) * dy) / l2)), d = Math.hypot(P[0] - a[0] - t * dx, P[1] - a[1] - t * dy);
      if (d < bd) { bd = d; bi = i; }
    }
    return bi;
  }
  /* 第 i 條邊是 I/O 端 → 三點對位要的 [A, B, C]（A、B＝I/O 端兩角，C＝對面的角） */
  function rectPts(corners, i) { return [corners[i], corners[(i + 1) % 4], corners[(i + 2) % 4]]; }

  const api = { solve, toPcb, toDrawing, inside, rowSummary, numberPicks, orientedBox, edgeAngle, nearestEdge, rectPts, SPREAD_MM, SLOPE: 0.03 };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Calib = api;
})(typeof window !== 'undefined' ? window : globalThis);
