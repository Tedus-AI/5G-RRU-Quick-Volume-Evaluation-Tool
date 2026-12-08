/*
 * fr2Calc.js（FR2 疊板＋雙面散熱的幾何核心）—— 純 Node 單元測試
 * ---------------------------------------------------------------------------
 *   [A] 板子排列：Digital 置中、PWR 靠 Digital 那一端；外殼＝三片外框＋防水邊距
 *   [B] 參數不合理 → err（同一邊、重疊太多、PWR 與 Digital 重疊、天線超出 RF 板、前腔放不下 Digital 板、掃描角 ≥ 89°）
 *   [C] 塑膠窗＝陣列四周各外擴 h0·tan(掃描角＋餘裕)；超出外殼 → 裁掉＋提醒；板子伸進掃描範圍 → 提醒
 *   [D] 窗旁鰭片的斜切：capSum 與獨立的逐點積分相同；掃描角 0 → 只挖掉陣列本身
 *   [E] invert：單調函式反推
 * 執行：node tests/fr2-calc.unit.test.js
 */
const F = require('../fr2Calc.js');
let pass = 0, fail = 0;
function ok(name, cond, extra) {
  if (cond) { pass++; console.log('  ✅ ' + name); }
  else { fail++; console.log('  ❌ ' + name + (extra !== undefined ? '  → ' + JSON.stringify(extra) : '')); }
}
const near = (a, b, tol) => Math.abs(a - b) <= (tol || 1e-9) * Math.max(1, Math.abs(b));
const BASE = {
  fr2_rf_L: 300, fr2_rf_W: 250, fr2_dg_L: 300, fr2_dg_W: 200, fr2_pw_L: 80, fr2_pw_W: 200,
  fr2_dg_side: 'left', fr2_ov: 25, fr2_pw_side: 'bottom',
  fr2_b2b: 10, fr2_cav_f: 15, fr2_fc_t: 4, fr2_cav_r: 25,
  fr2_ant_L: 150, fr2_ant_W: 120, fr2_ant_dx: 0, fr2_ant_dz: 0,
  fr2_scan_az: 60, fr2_scan_el: 15, fr2_scan_mg: 5, fr2_rad_gap: 6, fr2_rad_t: 2.5,
  Top: 8, Btm: 11, Left: 8, Right: 8
};
const T = { rf: 2, dg: 2 };
const P = o => Object.assign({}, BASE, o || {});
const tan = d => Math.tan(d * Math.PI / 180);

console.log('\n[A] 板子排列與外殼');
{
  const L = F.layout(P(), T);
  ok('沒有錯誤', L.err.length === 0, L.err);
  // 板子座標（RF 板左下角＝原點）：Digital 在左、重疊 25 → z ∈ [-175, 25]、x 置中 [0,300]；PWR 在下、靠 Digital（左端）→ x ∈ [-80,0]、z ∈ [0,200]
  // 外框 x ∈ [-80,300]（380）、z ∈ [-175,250]（425）→ 外殼 380+8+11 × 425+8+8
  ok('外殼 L＝板子 380＋Top 8＋Bottom 11＝399、W＝板子 425＋Left 8＋Right 8＝441', L.L === 399 && L.W === 441 && L.Lb === 380 && L.Wb === 425, { L: L.L, W: L.W });
  ok('RF 板在外殼座標 x ∈ [91, 391]（Bottom 11 ＋ PWR 80）、z ∈ [183, 433]', L.rf.x0 === 91 && L.rf.x1 === 391 && L.rf.z0 === 183 && L.rf.z1 === 433, L.rf);
  ok('Digital 板 z ∈ [8, 208]（跟 RF 重疊 25）、x 置中', L.dg.z0 === 8 && L.dg.z1 === 208 && L.dg.x0 === 91 && L.dg.x1 === 391, L.dg);
  ok('PWR 板在 RF 下方、靠 Digital 那一端（左）：x ∈ [11, 91]、z ∈ [183, 383]', L.pw.x0 === 11 && L.pw.x1 === 91 && L.pw.z0 === 183 && L.pw.z1 === 383 && L.pwAlign === 'start', L.pw);
  ok('天線陣列置中在 RF 板', near((L.arr.x0 + L.arr.x1) / 2, 241) && near((L.arr.z0 + L.arr.z1) / 2, 308), L.arr);
  const R2 = F.layout(P({ fr2_dg_side: 'top', fr2_pw_side: 'left', fr2_ov: 30 }), T);
  ok('Digital 在上方：x 往上延伸、跟 RF 重疊 30；PWR 在左邊、靠 Digital（上端）', R2.err.length === 0 && near(R2.dg.x0, R2.rf.x1 - 30) && R2.pwAlign === 'end' && near(R2.pw.x1, R2.rf.x1), { dg: R2.dg, rf: R2.rf, pw: R2.pw });
  const R3 = F.layout(P({ fr2_dg_side: 'left', fr2_pw_side: 'right' }), T);
  ok('Digital 在對面 → PWR 置中', R3.pwAlign === 'center' && near((R3.pw.x0 + R3.pw.x1) / 2, (R3.rf.x0 + R3.rf.x1) / 2));
  const R4 = F.layout(P({ fr2_ant_dx: 40, fr2_ant_dz: -20 }), T);
  ok('天線偏移：＋長＝往上、−寬＝往左', near((R4.arr.x0 + R4.arr.x1) / 2, 281) && near((R4.arr.z0 + R4.arr.z1) / 2, 288));
}

console.log('\n[B] 參數不合理 → err');
{
  const e = o => F.layout(P(o), T).err;
  ok('PWR 與 Digital 同一邊', e({ fr2_pw_side: 'left' }).some(x => x.key === 'fr2_pw_side' && /同一邊/.test(x.why)));
  ok('重疊 ≥ Digital 板寬', e({ fr2_ov: 200 }).some(x => x.key === 'fr2_ov'));
  ok('PWR 與 Digital 重疊（Digital 比 RF 長、PWR 在下方靠 Digital）',
     e({ fr2_dg_L: 400 }).some(x => x.key === 'fr2_pw_side' && /重疊/.test(x.why)));
  ok('天線陣列超出 RF 板', e({ fr2_ant_W: 300 }).some(x => x.key === 'fr2_ant_L'));
  ok('前腔深度放不下 Digital 板（板對板 10 ＋ 板厚 2 > 11）', e({ fr2_cav_f: 11 }).some(x => x.key === 'fr2_cav_f' && /12/.test(x.why)));
  ok('前腔剛好 ＝ 板對板＋板厚 → 可以', !e({ fr2_cav_f: 12 }).some(x => x.key === 'fr2_cav_f'));
  ok('掃描角＋餘裕 ≥ 89°', e({ fr2_scan_az: 85 }).some(x => x.key === 'fr2_scan_az'));
  ok('沒選邊', e({ fr2_dg_side: '' }).some(x => x.key === 'fr2_dg_side'));
}

console.log('\n[C] 塑膠窗與掃描範圍');
{
  const L = F.layout(P(), T), h0 = 15 + 4;
  ok('h0＝前腔＋前蓋＝19', L.h0 === h0);
  ok('窗＝陣列四周外擴 h0·tan(15+5)（長度）／h0·tan(60+5)（寬度）',
     near(L.win.x1 - L.win.x0, 150 + 2 * h0 * tan(20)) && near(L.win.z1 - L.win.z0, 120 + 2 * h0 * tan(65)), L.win);
  ok('A_win＝窗面積', near(L.A_win, (L.win.x1 - L.win.x0) * (L.win.z1 - L.win.z0)));
  ok('窗在外殼裡 → 沒有提醒', L.warn.length === 0, L.warn);
  const B = F.layout(P({ fr2_scan_az: 80, fr2_scan_mg: 5, fr2_cav_f: 40 }), T);
  ok('窗超出外殼 → 裁到外殼邊＋提醒', B.win.z0 >= 0 && B.win.z1 <= B.W && B.warn.some(w => /超出外殼/.test(w)), { win: B.win, W: B.W, warn: B.warn });
  const C = F.layout(P({ fr2_ov: 120, fr2_cav_f: 30 }), T);
  ok('Digital 板伸進掃描範圍 → 提醒', C.warn.some(w => /Digital 板/.test(w) && /掃描範圍/.test(w)), C.warn);
}

console.log('\n[D] 窗旁鰭片的斜切（capSum）');
{
  const L = F.layout(P(), T);
  const n = 35, ft = 1.2, gap = 11.6, zs = F.finCenters(L.W, n, ft, gap);
  ok('鰭片中心置中：第一片與最後一片離兩側一樣遠', near(zs[0] - ft / 2, L.W - (zs[n - 1] + ft / 2)) && near(zs[1] - zs[0], ft + gap));
  const C = F.frontCaps(L, zs);
  // 獨立的逐點積分（同樣 1 mm 取樣，但直接照定義算，不走排序／前綴和）
  const brute = FH => {
    const N = Math.ceil(L.L), dx = L.L / N; let s = 0;
    zs.forEach(z => { for (let k = 0; k < N; k++) { const x = (k + 0.5) * dx;
      if (z >= L.win.z0 && z <= L.win.z1 && x >= L.win.x0 && x <= L.win.x1) continue;
      const dz = Math.max(0, L.arr.z0 - z, z - L.arr.z1), ddx = Math.max(0, L.arr.x0 - x, x - L.arr.x1);
      const lim = Math.max(dz > 0 ? dz / L.tanAz : 0, ddx > 0 ? ddx / L.tanEl : 0) - L.h0;
      s += Math.min(FH, Math.max(lim, 0)) * dx; } });
    return s;
  };
  [0, 5, 20, 37.5, 80, 300].forEach(FH => ok('capSum(' + FH + ') ＝ 逐點積分', near(F.capSum(C, FH), brute(FH), 1e-9), { got: F.capSum(C, FH), want: brute(FH) }));
  ok('高度越高面積越大（單調）', F.capSum(C, 10) < F.capSum(C, 20) && F.capSum(C, 20) < F.capSum(C, 40));
  const full = FH => zs.length * L.L * FH;
  ok('斜切後比完整鰭片少（窗裡沒有鰭片＋窗旁變矮）', F.capSum(C, 40) < full(40));
  ok('有斜切的比例 > 0、< 1', F.cappedShare(C, 40) > 0 && F.cappedShare(C, 40) < 1);
  // 掃描角 0、餘裕 0 → 窗＝陣列本身；陣列外任何高度都可以 → 只少了陣列範圍內的鰭片
  const Z = F.layout(P({ fr2_scan_az: 0, fr2_scan_el: 0, fr2_scan_mg: 0 }), T), Cz = F.frontCaps(Z, zs);
  ok('掃描角 0 → 窗＝陣列', near(Z.A_win, 150 * 120));
  const inArr = zs.filter(z => z >= Z.arr.z0 && z <= Z.arr.z1).length;
  const N = Math.ceil(Z.L), dx = Z.L / N; let skip = 0;
  for (let k = 0; k < N; k++) { const x = (k + 0.5) * dx; if (x >= Z.arr.x0 && x <= Z.arr.x1) skip++; }
  ok('掃描角 0 → capSum ＝ (全部取樣點 − 陣列內的點) × FH × dx', near(F.capSum(Cz, 33), (zs.length * N - inArr * skip) * 33 * dx), { got: F.capSum(Cz, 33) });
  ok('沒有鰭片 → 0', F.capSum(F.frontCaps(L, []), 50) === 0);
}

console.log('\n[E] invert');
{
  const A = x => 2 + 3 * x;
  ok('A(x)＝2＋3x，target 11 → 3', near(F.invert(A, 11, 400), 3, 1e-9));
  ok('target ≤ A(0) → 0', F.invert(A, 1, 400) === 0);
  ok('A(上限) 還不夠 → Infinity', F.invert(A, 5000, 400) === Infinity);
}

console.log('\n' + (fail ? '❌' : '✅') + ' fr2Calc：' + pass + ' 通過，' + fail + ' 失敗');
process.exit(fail ? 1 : 0);
