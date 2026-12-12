/*
 * fr2Calc.js（FR2 疊板＋雙面散熱的幾何核心）—— 純 Node 單元測試
 * ---------------------------------------------------------------------------
 *   [A] 板子排列：Digital 置中、PWR 靠 Digital 那一端；外殼＝三片外框＋防水邊距
 *   [B] 參數不合理 → err（同一邊、重疊太多、PWR 與 Digital 重疊、天線超出 RF 板、後腔放不下 Digital／PWR 板、掃描角 ≥ 89°）
 *   [C] 塑膠窗＝陣列四周各外擴 h0·tan(掃描角＋餘裕)；超出外殼 → 裁掉＋提醒；熱往前蓋的板子在掃描範圍裡 → 提醒
 *   [H] 疊構（使用者的實際疊構 2026-12）：前蓋 → RF → Digital＋PWR（同一水平）→ 後殼；每片板子的熱往哪一面（boardSink）
 *   [D] 窗旁鰭片的斜切：capSum 與獨立的逐點積分相同；掃描角 0 → 只挖掉陣列本身
 *   [E] invert：單調函式反推
 *   [F] BF IC：認得類型／名稱、跟著天線陣列排成格子（單元間距最接近正方形、子陣列方向）、左右兩組＋分隔牆、
 *       奇數／最後一列不滿不分組、手動指定排法、本體比子陣列大的提醒、最上面那一列
 *   [G] capAt：前蓋鰭片的高度上限（3D 斜切外形用）＝ frontCaps 的取樣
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
const T = { rf: 2, dg: 2, pw: 1.6 };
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
  ok('後腔深度放不下 Digital 板（板對板 10 ＋ 板厚 2 > 11）', e({ fr2_cav_r: 11 }).some(x => x.key === 'fr2_cav_r' && /12/.test(x.why)));
  ok('後腔剛好 ＝ 板對板＋板厚 → 可以', !e({ fr2_cav_r: 12 }).some(x => x.key === 'fr2_cav_r'));
  ok('PWR 板比 Digital 厚 → 用 PWR 的板厚檢查', F.layout(P({ fr2_cav_r: 12.5 }), { rf: 2, dg: 2, pw: 3 }).err.some(x => x.key === 'fr2_cav_r' && /13/.test(x.why)));
  ok('前腔不再放 Digital 板：前腔很淺也不擋', !e({ fr2_cav_f: 3 }).some(x => x.key === 'fr2_cav_f'));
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
  ok('熱往前蓋的 Digital 板有一部分在掃描範圍 → 提醒', C.warn.some(w => /Digital 板/.test(w) && /掃描範圍/.test(w)), C.warn);
  const C2 = F.layout(P({ fr2_ov: 120, fr2_cav_f: 30, fr2_dg_sink: 'rear' }), T);
  ok('同一片 Digital 板改成熱往後殼 → 不提醒（凸台從後殼長，不經過前腔）', !C2.warn.some(w => /Digital 板/.test(w)), C2.warn);
  ok('keep＝陣列四周外擴 前腔深度 × tan（前腔裡的掃描範圍）', near(C.keep.x1 - C.keep.x0, 150 + 2 * 30 * tan(20)) && near(C.keep.z1 - C.keep.z0, 120 + 2 * 30 * tan(65)), C.keep);
  const C3 = F.layout(P({ fr2_rf_sink: 'front' }), T);
  ok('RF 板的熱往前蓋 → 提醒（陣列四周的前蓋是塑膠窗）', C3.warn.some(w => /RF 板的熱往前蓋/.test(w)), C3.warn);
}

console.log('\n[H] 疊構與熱往哪一面');
{
  const L = F.layout(P(), T);
  ok('RF 板天線面 y＝0、背面 −2', L.ys.rf[0] === -2 && L.ys.rf[1] === 0, L.ys);
  ok('Digital、PWR 板正面同一水平＝RF 背面往下 b2b 10 → −12；各自往下板厚', L.ys.dg[1] === -12 && L.ys.pw[1] === -12 && L.ys.dg[0] === -14 && near(L.ys.pw[0], -13.6), L.ys);
  ok('後殼基板內面＝−(RF 板厚＋後腔)＝−27、前蓋內面＝前腔 15', L.ys.rearIn === -27 && L.ys.frontIn === 15, L.ys);
  ok('Digital 板底下離後殼還有 13 mm', near(L.ys.dg[0] - L.ys.rearIn, 13));
  ok('預設：RF → 後殼、Digital＋PWR → 前蓋', L.sinks.rf === 'rear' && L.sinks.dg === 'front' && L.sinks.pw === 'front', L.sinks);
  const S = F.layout(P({ fr2_rf_sink: 'front', fr2_dg_sink: 'rear', fr2_pw_sink: 'rear' }), T);
  ok('參數控制台改了 → 照設定', S.sinks.rf === 'front' && S.sinks.dg === 'rear' && S.sinks.pw === 'rear', S.sinks);
  ok('不認得的值 → 預設（不靜默算成別的）', F.boardSink({ fr2_dg_sink: 'side' }, 'dg') === 'front' && F.boardSink({}, 'rf') === 'rear');
  ok('分類 → 板子：rf／digital／pwr（大小寫都可以）', F.boardOfCat('RF') === 'rf' && F.boardOfCat('Digital') === 'dg' && F.boardOfCat('pwr') === 'pw' && F.boardOfCat('PWR') === 'pw');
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

console.log('\n[F] BF IC');
{
  const t = (Type, Component) => F.isBfic({ Type, Component });
  ok('類型 BFIC／BF IC／bf-ic／Beamformer → 是', t('BFIC', 'x') && t('BF IC', 'x') && t('bf-ic', 'x') && t('Beamformer', 'x'));
  ok('類型 BFIC-Driver、UDC、Synthesizer → 不是（BFIC-Driver 是另一顆料）', !t('BFIC-Driver', 'BFIC') && !t('UDC', 'BFIC') && !t('Synthesizer', 'x'));
  ok('沒填類型：名稱含 BFIC／BF IC／Beamformer → 是；含 driver → 不是', t('', 'ADMV49281 BFIC') && t(undefined, 'BF-IC') && t('', 'Beamformer') && !t('', 'BFIC Driver') && !t('', 'ADMV4928'));
  ok('null／沒有元件 → 不是', !F.isBfic(null) && !F.isBfic({}));

  // 使用者的參考案：32 顆、每顆負責 4 × 8 個天線單元、天線陣列外框約 4.3:1（16 × 64 個單元、間距 7 × 7.5）
  const arr = F.rect(100, 212, 20, 500);   // 長 112（沿 x）× 寬 480（沿 z）
  const P = F.bfPlan(32, arr);
  ok('32 顆 → 4 列 × 8 行（每顆 4 × 8 單元：8 的那一邊順著陣列長邊）', P.ok && P.r === 4 && P.c === 8 && P.sx === 4 && P.sz === 8, { r: P.r, c: P.c, sx: P.sx, sz: P.sz });
  ok('天線單元 16 × 64、間距 7 × 7.5 mm', P.elemRows === 16 && P.elemCols === 64 && near(P.px, 7) && near(P.pz, 7.5));
  ok('左右兩組＋分隔牆 3 mm（在陣列中線）', P.split && P.wallRect && near(P.wallRect.z0, 258.5) && near(P.wallRect.z1, 261.5) && near(P.wallRect.x0, 100) && near(P.wallRect.x1, 212));
  ok('32 顆位置：每顆在子陣列正中間；中間那道間隙＝行距 ＋ 牆厚', P.chips.length === 32 &&
     near(P.chips[0].x, 212 - 14) && near(P.chips[0].z, 20 + 30 - 1.5) && near(P.chips[4].z - P.chips[3].z, 60 + 3) && near(P.chips[1].z - P.chips[0].z, 60), P.chips.slice(0, 5));
  ok('由上往下排（第 1 列離 I/O 端最遠）；最上面那一列 topX', P.chips[0].row === 0 && P.chips[8].row === 1 && P.chips[31].x < P.chips[0].x && near(P.topX, 212 - 14));
  ok('子陣列 28 × 60 → 本體長邊沿寬度（z）', P.bodyAlongZ === true && near(P.tileX, 28) && near(P.tileZ, 60));
  const P2 = F.bfPlan(32, F.rect(0, 480, 0, 112));
  ok('陣列轉 90°（長邊沿長度）→ 8 列 × 4 行、每顆 8 × 4（沿長度 × 沿寬度）', P2.r === 8 && P2.c === 4 && P2.sx === 8 && P2.sz === 4 && P2.bodyAlongZ === false, { r: P2.r, c: P2.c });
  const Pw = F.bfPlan(32, arr, { wall: 5 });
  ok('牆厚改 5 mm → 中間間隙＝行距＋5', near(Pw.chips[4].z - Pw.chips[3].z, 65) && near(Pw.wallRect.z1 - Pw.wallRect.z0, 5));
  const Pn = F.bfPlan(32, arr, { split: false });
  ok('不分組 → 沒有牆、行距一致', !Pn.split && !Pn.wallRect && near(Pn.chips[4].z - Pn.chips[3].z, 60));
  const Po = F.bfPlan(15, arr);
  ok('15 顆（奇數）→ 不分組、說明', Po.ok && !Po.split && !Po.wallRect && Po.chips.length === 15 && Po.note.some(x => /奇數/.test(x)), Po.note);
  const P7 = F.bfPlan(7, F.rect(0, 150, 0, 120));
  ok('7 顆 → 最後一列不滿、置中（顆數對）', P7.chips.length === 7 && P7.empty > 0 &&
     near(P7.chips.filter(c => c.row === P7.r - 1).reduce((s, c) => s + c.z, 0) / P7.chips.filter(c => c.row === P7.r - 1).length, 60), P7.chips);
  const Pg = F.bfPlan(32, arr, { grid: [2, 16] });
  ok('手動指定 2 × 16 → 照用（manual）', Pg.r === 2 && Pg.c === 16 && Pg.manual === true);
  const Pbad = F.bfPlan(30, arr, { grid: [3, 8] });
  ok('存的排法（3 × 8 放不下 30 顆）跟數量對不上 → 自動排法＋說明', Pbad.r * Pbad.c >= 30 && !Pbad.manual && Pbad.note.some(x => /對不上/.test(x)), Pbad.note);
  ok('30 顆自動 → 3 × 10（分得了左右兩組的優先）', Pbad.r === 3 && Pbad.c === 10 && Pbad.split, { r: Pbad.r, c: Pbad.c });
  const Pb = F.bfPlan(32, arr, { body: { l: 70, w: 10 } });
  ok('本體 70 × 10 比子陣列 28 × 60 大 → 提醒（會重疊）', Pb.warn.some(x => /會重疊/.test(x)) && near(Pb.bz, 70) && near(Pb.bx, 10), Pb.warn);
  ok('本體 12 × 8 放得下 → 沒有提醒', F.bfPlan(32, arr, { body: { l: 12, w: 8 } }).warn.length === 0);
  const Ps = F.bfPlan(32, F.rect(0, 150, 0, 120), { sub: [2, 2] });
  ok('每顆 2 × 2 單元 → 間距差很多時說明', Ps.ok && Ps.note.some(x => /間距差/.test(x)), Ps.note);
  ok('sub 不合理 → 退回預設 4 × 8', F.bfSub([0, 3]).join() === '4,8' && F.bfSub(['2', 3.4]).join() === '2,3');
  ok('0 顆／沒有陣列 → ok:false', !F.bfPlan(0, arr).ok && !F.bfPlan(32, null).ok);
}

console.log('\n[G] capAt（3D 斜切外形）');
{
  const L = F.layout(P(), T);
  ok('塑膠窗裡 → -1（沒有鰭片）', F.capAt(L, (L.win.x0 + L.win.x1) / 2, (L.win.z0 + L.win.z1) / 2) === -1);
  const x = L.win.x0 - 3, z = (L.arr.z0 + L.arr.z1) / 2, want = (L.arr.x0 - x) / L.tanEl - L.h0;
  ok('窗外（沿長度離陣列 dx）→ dx/tan(仰角) − h0', near(F.capAt(L, x, z), Math.max(want, 0)), { got: F.capAt(L, x, z), want });
  ok('掃描角 0 → 陣列外是 Infinity', F.capAt(F.layout(P({ fr2_scan_az: 0, fr2_scan_el: 0, fr2_scan_mg: 0 }), T), 1, 1) === Infinity);
}

console.log('\n' + (fail ? '❌' : '✅') + ' fr2Calc：' + pass + ' 通過，' + fail + ' 失敗');
process.exit(fail ? 1 : 0);
