/* twoR.js — 2R（兩條熱路徑）的計算核心（純函式；index.html 的 apply2R 與測試共用）
 *
 * 使用者定義（2026-12）：FR2 RF 板有一面是天線，元件只能放另一面、從頂面（IC top）接散熱器；但底面有打 via，
 * 熱會同時流進 PCB、由板子散到空氣。只算單一路徑 → Tj 比模擬（2R model）高。
 * 哪幾顆要算兩條路徑：使用者在 AI-Thermal TH/ME 頁逐顆選（ViaCalc.path2Of）。
 *
 * 一顆元件（單顆功耗 P）：
 *   A＝主散熱路徑：RA ＝ θJC(主) ＋ R_int ＋ R_TIM → 散熱器基座 T_A
 *   B＝另一面：    RB ＝ θJC(另一面) ＋ R_via（穿板）＋（'air'：PCB 攤開再散到空氣｜'tim'：R_TIM2）→ T_B
 *   P_A ＋ P_B ＝ P、Tj ＝ T_A ＋ P_A·RA ＝ T_B ＋ P_B·RB
 *
 * 'air'：PCB 當成均勻薄板（等效 K、板厚 t），兩面都對空氣散熱（每面 h）→ 平面上的鰭片方程式：
 *   m ＝ √(2h ÷ (k·t))；一個點熱源讓距離 r 的地方升溫 q·K0(m·r) ÷ (2π·k·t)；
 *   熱源自己（等效半徑 a 的圓）：R_self ＝ K0(m·a) ÷ (2π·k·t·m·a·K1(m·a))。
 *   板邊不導熱 → 鏡像法（每個熱源對四條板邊鏡射）；同一片板子上的元件互相加熱 → 疊加、解聯立方程式。
 *   空氣溫度＝那個位置的散熱器基座溫度（板子關在機殼裡；偏保守）→ T_A ＝ T_B，溫降跟散熱器溫度無關；
 *   進 PCB 的熱最後還是由這一面的散熱器帶走（散熱器的熱負載不變）。
 */
(function (root) {
  'use strict';
  /* 修正貝索函數 K0、K1（Abramowitz & Stegun 9.8.1～9.8.8，誤差 < 1e-6） */
  function I0(x) { var t = x / 3.75; t *= t; return 1 + t * (3.5156229 + t * (3.0899424 + t * (1.2067492 + t * (0.2659732 + t * (0.0360768 + t * 0.0045813))))); }
  function I1(x) { var t = x / 3.75; t *= t; return x * (0.5 + t * (0.87890594 + t * (0.51498869 + t * (0.15084934 + t * (0.02658733 + t * (0.00301532 + t * 0.00032411)))))); }
  function K0(x) {
    if (!(x > 0)) return Infinity;
    if (x <= 2) { var y = x * x / 4; return -Math.log(x / 2) * I0(x) + (-0.57721566 + y * (0.42278420 + y * (0.23069756 + y * (0.03488590 + y * (0.00262698 + y * (0.00010750 + y * 0.00000740)))))); }
    var z = 2 / x; return Math.exp(-x) / Math.sqrt(x) * (1.25331414 + z * (-0.07832358 + z * (0.02189568 + z * (-0.01062446 + z * (0.00587872 + z * (-0.00251540 + z * 0.00053208))))));
  }
  function K1(x) {
    if (!(x > 0)) return Infinity;
    if (x <= 2) { var y = x * x / 4; return Math.log(x / 2) * I1(x) + (1 / x) * (1 + y * (0.15443144 + y * (-0.67278579 + y * (-0.18156897 + y * (-0.01919402 + y * (-0.00110404 + y * -0.00004686)))))); }
    var z = 2 / x; return Math.exp(-x) / Math.sqrt(x) * (1.25331414 + z * (0.23498619 + z * (-0.03655620 + z * (0.01504268 + z * (-0.00780353 + z * (0.00325614 + z * -0.00068245))))));
  }
  /* 薄板：k（W/m·K）、t（mm）、h（每一面 W/m²K）→ kt（W/K）、m（1/mm）、衰減長度 1/m（mm） */
  function plate(k, tMm, h) {
    var kt = k * tMm / 1000, m = Math.sqrt(2 * h / kt) / 1000;
    return { kt: kt, m: m, len: 1 / m };
  }
  /* 熱源自己的擴散熱阻（°C/W）：等效半徑 a（mm），無限大板子 */
  function selfR(a, pl) { var x = pl.m * a; return K0(x) / (2 * Math.PI * pl.kt * x * K1(x)); }
  /* 板子 L × W（mm）上 q 點的 1 W 讓 p 點升溫幾度：q 對四條板邊鏡射（板邊不導熱）；self＝只算鏡像、不算自己 */
  function green(p, q, bd, pl, self) {
    var s = 0, N = Math.min(6, Math.ceil(4 * pl.len / Math.min(bd.L, bd.W)) + 1);   // 遠處的鏡像 K0 衰減到可忽略
    for (var i = -N; i <= N; i++) for (var a = 0; a < 2; a++) {
      var x = 2 * i * bd.L + (a ? -q.x : q.x), dx = p.x - x;
      for (var j = -N; j <= N; j++) for (var b = 0; b < 2; b++) {
        if (self && !i && !j && !a && !b) continue;
        var z = 2 * j * bd.W + (b ? -q.z : q.z), dz = p.z - z, r = pl.m * Math.sqrt(dx * dx + dz * dz);
        if (r < 12) s += K0(Math.max(r, 1e-9));
      }
    }
    return s / (2 * Math.PI * pl.kt);
  }
  /* 解 A·x ＝ b（部分樞軸高斯消去；A、b 會被改掉） */
  function solve(A, b) {
    var n = b.length, i, j, k;
    for (i = 0; i < n; i++) {
      var p = i; for (j = i + 1; j < n; j++) if (Math.abs(A[j][i]) > Math.abs(A[p][i])) p = j;
      if (p !== i) { var t = A[i]; A[i] = A[p]; A[p] = t; var u = b[i]; b[i] = b[p]; b[p] = u; }
      for (j = i + 1; j < n; j++) { var f = A[j][i] / A[i][i]; if (f) { for (k = i; k < n; k++) A[j][k] -= f * A[i][k]; b[j] -= f * b[i]; } }
    }
    var x = new Array(n);
    for (i = n - 1; i >= 0; i--) { var s = b[i]; for (k = i + 1; k < n; k++) s -= A[i][k] * x[k]; x[i] = s / A[i][i]; }
    return x;
  }
  /* 同一片板子上所有「另一面散到空氣」的元件一起解。
     srcs：[{ P, RA, RB0（θJC＋R_via）, a（等效半徑 mm）, x, z（板子座標 mm）}]；bd：{ L, W }（mm）；k、t、h＝板子
     → 每顆 { q（進 PCB 的瓦數）, rise（Tj 比基座高幾度）, self（自己的擴散熱阻，含板邊影響）, pre（別顆讓它那裡的板子先升溫幾度）, board（焊盤處的板子比基座高幾度）} */
  function solveAir(srcs, bd, k, t, h) {
    var pl = plate(k, t, h), n = srcs.length, clamp = function (v, a, L) { return L > 2 * a ? Math.min(Math.max(v, a), L - a) : L / 2; };
    var S = srcs.map(function (s) { return { P: s.P, RA: s.RA, RB0: s.RB0, a: s.a, x: clamp(s.x, s.a, bd.L), z: clamp(s.z, s.a, bd.W) }; });
    var G = S.map(function (p, i) { return S.map(function (q, j) { return i === j ? selfR(p.a, pl) + green(p, p, bd, pl, true) : 0; }); });
    for (var i = 0; i < n; i++) for (var j = i + 1; j < n; j++) {
      // 兩顆的中心距至少取兩個半徑的平均（位置重疊時不會發散）
      var p = S[i], q = S[j], d = Math.sqrt((p.x - q.x) * (p.x - q.x) + (p.z - q.z) * (p.z - q.z)), mn = (p.a + q.a) / 2;
      G[i][j] = G[j][i] = green(d < mn ? { x: q.x + mn, z: q.z } : p, q, bd, pl, false);
    }
    var x = solve(G.map(function (r, i) { return r.map(function (g, j) { return i === j ? g + S[i].RA + S[i].RB0 : g; }); }), S.map(function (s) { return s.RA * s.P; }));
    return S.map(function (s, i) {
      var pre = 0; for (var j = 0; j < n; j++) if (j !== i) pre += G[i][j] * x[j];
      return { q: x[i], rise: s.RA * (s.P - x[i]), self: G[i][i], pre: pre, board: pre + G[i][i] * x[i] };
    });
  }
  /* 兩面都接散熱器：主散熱路徑帶走幾瓦（dT＝另一面基座比這一面高幾度） */
  function splitTim(P, RA, RB, dT) { return (P * RB + dT) / (RA + RB); }
  /* 兩面散熱器的允許溫升 θ（兩面互相牽制時）：每一面先看只走單一路徑的元件（D），再把比較高的那一面往下壓，
     直到每一顆兩面都接散熱器的元件都不超過限溫 → θ_k ＝ min(D_k, τ)，τ 取最大。slack(θ) ＝ 最緊那一顆的餘裕（≥ 0 才成立） */
  function balance(D, slack) {
    var at = function (t) { return { rear: Math.min(D.rear, t), front: Math.min(D.front, t) }; }, HI = 500;
    if (slack(at(HI)) >= 0) return Object.assign(at(HI), { tau: HI, bind: false });
    var lo = 0, hi = HI;
    if (slack(at(0)) < 0) return Object.assign(at(0), { tau: 0, bind: true });
    for (var i = 0; i < 60; i++) { var m = (lo + hi) / 2; if (slack(at(m)) >= 0) lo = m; else hi = m; }
    return Object.assign(at(lo), { tau: lo, bind: true });
  }
  var api = { K0: K0, K1: K1, plate: plate, selfR: selfR, green: green, solve: solve, solveAir: solveAir, splitTim: splitTim, balance: balance };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.TwoR = api;
})(typeof window !== 'undefined' ? window : globalThis);
