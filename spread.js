/* spread.js — 散熱器基座的擴散熱阻（純函式；index.html 的 computeAllFr2、FR2 3D 與測試共用）
 *
 * 使用者定義（2026-12，Cygnus-V2 對 FloTHERM）：工具原本假設整片基座同溫；熱集中在一側時（BF IC 偏一邊）
 * 熱源正下方的基座比平均熱 → 工具算出來的鰭片面積比模擬少。基座的導熱用「等效 K」（含埋在裡面的熱管）表示。
 *
 * 模型：基座＝一片薄板（厚度方向同溫），每一格對空氣散熱、格與格之間導熱：
 *   −∂/∂x(Kx·∂T/∂x) − ∂/∂z(Kz·∂T/∂z) ＋ he·T ＝ q
 *   x＝沿長度（鰭片方向）、z＝沿寬度（橫跨鰭片）
 *   Kz ＝ 基座 K × 基座厚；Kx ＝ 同上 ＋ 鰭片自己沿長度方向的導熱（k_fin × 鰭片厚 × 鰭片高 × η ÷ pitch）
 *   he ＝ 那一格的散熱面積比例（基座 1 ＋ 鰭片 2 × 鰭片高 ÷ pitch；禁長區域沒有鰭片、塑膠窗沒有金屬）
 *        再等比放大到總熱導＝工具算的 h × η × 面積 → 平均溫升 Q ÷ G 跟原本完全一樣，只多出「哪裡比平均熱」。
 * 解法：整片均勻（沒有禁長區域、塑膠窗）→ 餘弦轉換直接解（direct，約 0.3 ms）；不均勻 → 共軛梯度（conduct，約 4 ms）。兩條解的是同一組差分方程式。
 * 結果 s ＝ 熱源底下的平均溫度 − 平均溫升（可以是負的：離熱源遠的地方比平均冷）。
 * 每顆元件的局部環溫（高度 × 0.03）照舊另外算，這裡不含。
 */
(function (root) {
  'use strict';
  var CELL = 8;          // 格子大小（mm）：跟 5 mm 比，差在 0.2 °C 左右（tests/spread.unit.test.js）
  function num(v) { return typeof v === 'number' && isFinite(v); }

  /* o ＝ { L, W, kb（W/m·K）, t（mm）, G（總熱導 W/K）,
   *        kf, tf, pitch, eta（鰭片：W/m·K、mm、mm、—；沿長度的導熱用）,
   *        fin(x, z) → 那一點的鰭片高（mm，0＝沒有鰭片）, metal(x, z) → 有沒有基座金屬, cool(x, z) → 那一點的基座面有沒有散熱,
   *        src: [{ x, z, l, w, q }]（中心、沿長度／寬度的大小 mm、W）, cell, x0（上一次的解，當初值）, cg（true＝一律疊代，測試對照用） }
   * → { ok, mean（Q ÷ G）, s: [每個熱源], max, min（離平均多少）, T（Float32Array，離平均多少；沒有金屬的格子＝NaN）, nx, nz, it } */
  function solve(o) {
    var L = o.L, W = o.W, cell = o.cell || CELL;
    if (!(L > 0 && W > 0 && o.kb > 0 && o.t > 0 && o.G > 0)) return { ok: false, why: '缺基座尺寸、K 或散熱面積' };
    var nx = Math.max(4, Math.round(L / cell)), nz = Math.max(4, Math.round(W / cell)), dx = L / nx, dz = W / nz, N = nx * nz, i, j, c;
    var act = new Uint8Array(N), wt = new Float64Array(N), Kx = new Float64Array(N), sumW = 0, Kb = o.kb * o.t / 1000;
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      c = j * nx + i; var x = (i + 0.5) * dx, z = (j + 0.5) * dz;
      if (o.metal && !o.metal(x, z)) continue;
      act[c] = 1;
      var fh = o.fin ? Math.max(0, o.fin(x, z) || 0) : 0;
      var w = (!o.cool || o.cool(x, z) ? 1 : 0) + (fh > 0 && o.pitch > 0 ? 2 * fh / o.pitch : 0);
      wt[c] = w; sumW += w;
      Kx[c] = Kb + (fh > 0 && o.pitch > 0 ? (o.kf || 0) * (o.tf || 0) * fh * (o.eta || 0) / o.pitch / 1000 : 0);
    }
    if (!(sumW > 0)) return { ok: false, why: '沒有散熱面積' };
    var g = new Float64Array(N), b = new Float64Array(N), Q = 0, spots = [];
    for (c = 0; c < N; c++) g[c] = o.G * wt[c] / sumW;
    (o.src || []).forEach(function (s) {          // 熱源蓋到哪些格子、各佔多少
      var hl = Math.max(s.l, 0.1) / 2, hw = Math.max(s.w, 0.1) / 2, cs = [], tot = 0;
      var cx = Math.min(L - 1e-6, Math.max(1e-6, s.x)), cz = Math.min(W - 1e-6, Math.max(1e-6, s.z));
      var i0 = Math.max(0, Math.floor((cx - hl) / dx)), i1 = Math.min(nx - 1, Math.floor((cx + hl) / dx)), j0 = Math.max(0, Math.floor((cz - hw) / dz)), j1 = Math.min(nz - 1, Math.floor((cz + hw) / dz));
      for (var jj = j0; jj <= j1; jj++) for (var ii = i0; ii <= i1; ii++) {
        var a = (Math.min((ii + 1) * dx, cx + hl) - Math.max(ii * dx, cx - hl)) * (Math.min((jj + 1) * dz, cz + hw) - Math.max(jj * dz, cz - hw)), cc = jj * nx + ii;
        if (a > 0 && act[cc]) { cs.push([cc, a]); tot += a; }
      }
      if (!cs.length) {                            // 落在沒有金屬的地方（塑膠窗）→ 最近的一格金屬
        var best = -1, bd = Infinity;
        for (var k = 0; k < N; k++) if (act[k]) { var ex = (k % nx + 0.5) * dx - cx, ez = (((k / nx) | 0) + 0.5) * dz - cz, dd = ex * ex + ez * ez; if (dd < bd) { bd = dd; best = k; } }
        cs = [[best, 1]]; tot = 1;
      }
      var q = num(s.q) ? s.q : 0; Q += q;
      cs.forEach(function (v) { v[1] /= tot; b[v[0]] += q * v[1]; });
      spots.push(cs);
    });
    var uni = !o.cg; for (c = 0; uni && c < N; c++) if (!act[c] || wt[c] !== wt[0] || Kx[c] !== Kx[0]) uni = false;
    var mean = Q / o.G, R = uni ? direct(Kx[0], Kb, g[0], b, nx, nz, dx, dz) : conduct(act, Kx, Kb, g, b, nx, nz, dx, dz, mean, o.x0), T = new Float32Array(N), mx = -Infinity, mn = Infinity;
    for (c = 0; c < N; c++) { if (!act[c]) { T[c] = NaN; continue; } var d = R.x[c] - mean; T[c] = d; if (d > mx) mx = d; if (d < mn) mn = d; }
    return { ok: true, mean: mean, Q: Q, s: spots.map(function (cs) { return cs.reduce(function (a, v) { return a + v[1] * (R.x[v[0]] - mean); }, 0); }), max: mx, min: mn, T: T, nx: nx, nz: nz, it: R.it, x: R.x };
  }

  /* 係數整片一樣、四邊絕熱：差分方程式的特徵向量就是 cos(π·m·(i＋½)/n)、特徵值 2 − 2cos(π·m/n) → 兩個方向各轉換一次就解完 */
  var COS = {};
  function cosTab(n) {
    if (COS[n]) return COS[n]; var t = new Float64Array(n * n);
    for (var m = 0; m < n; m++) for (var i = 0; i < n; i++) t[m * n + i] = Math.cos(Math.PI * m * (i + 0.5) / n);
    return (COS[n] = t);
  }
  function direct(Kx, Kz, g, b, nx, nz, dx, dz) {
    var A = cosTab(nx), B = cosTab(nz), H = new Float64Array(nx * nz), T = new Float64Array(nx * nz), x = new Float64Array(nx * nz), gx = Kx * dz / dx, gz = Kz * dx / dz, i, j, m, n, v, k;
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) { v = b[j * nx + i]; if (v) for (m = 0; m < nx; m++) T[j * nx + m] += v * A[m * nx + i]; }
    for (n = 0; n < nz; n++) for (j = 0; j < nz; j++) { v = B[n * nz + j]; for (m = 0; m < nx; m++) H[n * nx + m] += v * T[j * nx + m]; }
    T.fill(0);
    for (n = 0; n < nz; n++) for (m = 0; m < nx; m++)
      H[n * nx + m] *= (m ? 2 : 1) * (n ? 2 : 1) / (nx * nz) / (g + gx * (2 - 2 * Math.cos(Math.PI * m / nx)) + gz * (2 - 2 * Math.cos(Math.PI * n / nz)));
    for (j = 0; j < nz; j++) for (n = 0; n < nz; n++) { v = B[n * nz + j]; for (m = 0; m < nx; m++) T[j * nx + m] += v * H[n * nx + m]; }
    for (j = 0; j < nz; j++) for (m = 0; m < nx; m++) { v = T[j * nx + m]; k = m * nx; for (i = 0; i < nx; i++) x[j * nx + i] += v * A[k + i]; }
    return { x: x, it: 0 };
  }

  /* 共軛梯度（Jacobi 前處理）；熱導＝相鄰兩格的調和平均 */
  function conduct(act, Kx, Kz, g, b, nx, nz, dx, dz, mean, x0) {
    var N = nx * nz, gx = new Float64Array(N), gz = new Float64Array(N), D = new Float64Array(N), c, i, j;
    for (j = 0; j < nz; j++) for (i = 0; i < nx; i++) {
      c = j * nx + i; if (!act[c]) { D[c] = 1; continue; }
      D[c] += g[c];
      if (i < nx - 1 && act[c + 1]) { gx[c] = 2 * Kx[c] * Kx[c + 1] / (Kx[c] + Kx[c + 1]) * dz / dx; D[c] += gx[c]; D[c + 1] += gx[c]; }
      if (j < nz - 1 && act[c + nx]) { gz[c] = Kz * dx / dz; D[c] += gz[c]; D[c + nx] += gz[c]; }
    }
    var x = new Float64Array(N), r = new Float64Array(N), p = new Float64Array(N), Ap = new Float64Array(N), it = 0, rz = 0, bb = 0, rr = 0;
    var mul = function (v, y) {
      for (var k = 0; k < N; k++) y[k] = act[k] ? D[k] * v[k] : 0;
      for (k = 0; k < N; k++) {
        if (gx[k] > 0) { y[k] -= gx[k] * v[k + 1]; y[k + 1] -= gx[k] * v[k]; }
        if (gz[k] > 0) { y[k] -= gz[k] * v[k + nx]; y[k + nx] -= gz[k] * v[k]; }
      }
    };
    for (c = 0; c < N; c++) x[c] = act[c] ? (x0 && x0.length === N && isFinite(x0[c]) ? x0[c] : mean) : 0;
    mul(x, Ap);
    for (c = 0; c < N; c++) if (act[c]) { r[c] = b[c] - Ap[c]; p[c] = r[c] / D[c]; rz += r[c] * p[c]; bb += b[c] * b[c]; rr += r[c] * r[c]; }
    var tol = 1e-10 * bb;
    for (; it < 4000 && rr > tol; it++) {
      mul(p, Ap); var pap = 0; for (c = 0; c < N; c++) pap += p[c] * Ap[c];
      if (!(pap > 0)) break;
      var al = rz / pap, rz2 = 0; rr = 0;
      for (c = 0; c < N; c++) if (act[c]) { x[c] += al * p[c]; r[c] -= al * Ap[c]; rr += r[c] * r[c]; rz2 += r[c] * r[c] / D[c]; }
      var be = rz2 / rz; rz = rz2;
      for (c = 0; c < N; c++) if (act[c]) p[c] = r[c] / D[c] + be * p[c];
    }
    return { x: x, it: it };
  }

  /* 找 f(x) ＝ x 的解，f 單調遞減（鰭片越高 → 擴散溫差越小 → 需要的鰭片越矮）：割線法，跑出括弧就二分 */
  function fixedPoint(f, x, hi, tol) {
    var a = 0, b = hi, seen = false, px, pf, n = 0, y;   // seen＝b（上限）算過了沒：做不出來時直接試上限就知道
    for (; n < 14; n++) {
      y = Math.min(f(x), hi); var e = y - x;
      if (Math.abs(e) <= tol) break;
      if (e > 0) a = x; else { b = x; seen = true; }
      var nx = px == null || pf === e ? y : x - e * (x - px) / (e - pf);
      px = x; pf = e;
      var ok = function (v) { return v > a && (v < b || (v === b && !seen)); };
      if (!ok(nx)) nx = ok(y) ? y : (a + b) / 2;
      if (b - a < tol / 2) break;
      x = nx;
    }
    return { x: x, y: y, n: n + 1 };
  }

  /* 熱集中的程度（不計擴散時的提醒用）：熱源的重心離寬度中線多遠（佔寬度的比例） */
  function offCentre(src, W) {
    var Q = 0, m = 0; (src || []).forEach(function (s) { if (s.q > 0) { Q += s.q; m += s.q * s.z; } });
    return Q > 0 && W > 0 ? (m / Q - W / 2) / W : 0;
  }

  var api = { solve: solve, fixedPoint: fixedPoint, offCentre: offCentre, CELL: CELL };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Spread = api;
})(typeof window !== 'undefined' ? window : globalThis);
