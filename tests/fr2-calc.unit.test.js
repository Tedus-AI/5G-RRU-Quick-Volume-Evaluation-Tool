/*
 * fr2Calc.js（FR2 疊板＋雙面散熱的幾何核心）—— 純 Node 單元測試
 * ---------------------------------------------------------------------------
 *   [A] 板子排列：Digital 置中、PWR 靠 Digital 那一端；外殼＝三片外框＋防水邊距
 *   [B] 參數不合理 → err（同一邊、重疊太多、PWR 與 Digital 重疊、天線超出 RF 板、後腔放不下 Digital／PWR 板、掃描角 ≥ 89°）
 *   [C] 塑膠窗（使用者的步驟 1–3）＝天線禁置區（陣列方框）＋掃描範圍（水平從陣列寬度中心線、垂直從每組的中心線 ±h0·tan(掃描角＋餘裕)）；
 *       十字形（幾塊矩形，面積＝合起來）；超出外殼 → 裁掉＋提醒；熱往前蓋的板子在禁置區／前腔的掃描範圍裡 → 提醒
 *   [H] 疊構（使用者的實際疊構 2026-12）：前蓋 → RF → Digital＋PWR（同一水平）→ 後殼；每片板子的熱往哪一面（boardSink）
 *   [D] 窗旁鰭片的斜切：capSum 與獨立的逐點積分相同；掃描角 0 → 只挖掉陣列本身
 *   [E] invert：單調函式反推
 *   [F] BF IC：認得類型／名稱、跟著天線陣列排成格子（單元間距最接近正方形、子陣列方向）、分兩組＋分隔牆、
 *       奇數／最後一列不滿不分組、手動指定排法、本體比子陣列大的提醒、最上面那一列
 *   [G] capAt：前蓋鰭片的高度上限（3D 斜切外形用）＝ frontCaps 的取樣
 *   [I] 排列通吃：座標（左下角離 RF 板左下角）、連接器（RF 中線、重疊的那一條邊／平對接跨在中間）、PWR 貼著 Digital（besideRect）／自由位置／合板、
 *       平對接（同一層、對齊一面、不重疊）、舊資料（沒有座標）轉換後結果一樣
 *   [K] 相對定位（參數控制台的位置欄位）：哪一邊＋重疊／間隔＋對齊哪一條邊＋偏移 ⇄ 座標（relPlace／relOf 一對一）、
 *       用哪一邊來說（relSide）、剛好對齊哪一條邊（relAlign）、PWR 貼著 Digital＝相對 Digital 的同一套
 *   [J] 整機架構（fr2_arch）：雙面／單面散熱 × 疊板／平對接；單面＝熱全部往後殼、前蓋整片塑膠罩或金屬蓋
 *   [L] BF IC 分組（使用者定義 2026-12）：H／V 極化各一半＝左右各半（預設）或上下各半（哪一半是 H 不指定）、
 *       上下各半的分隔牆沿寬度、分不了兩組的說明
 *   [M] BF IC 調整：原地轉 90°、列距／行距（整排、整列一起調）、整組永遠置中在天線陣列（離 RF 板邊是量出來的）、重疊／超出 RF 板的提醒
 *   [R] 天線陣列跟著 BF IC（使用者的設計圖 2026-12）：每顆帶一塊子陣列 × 單元間距＋中間多空 2 排＋dummy 2 圈＋板邊 → 78.59 × 204.67 mm；
 *       BF IC 每組中心（掃描軸心）相距 26 × 146 mil、離禁置區上緣／右緣＝746.5／533.5 mil；自動挑排法（放得下 RF 板）；矩形合併的小工具
 *   [Q] 鰭片禁長區域（使用者定義 2026-12：I/O 處、手把、對鎖結構讓鰭片長不滿）：底部／頂部／左右／四角／自訂、重疊的區域不重複扣、
 *       其他損失 %、沒有區域＝片數 × L（結果跟原本一樣）、不合理的區域不算、前蓋取樣跳過區域、3D 的分段
 *   [S] 疊板誰在上（使用者 2026-12）：Digital 在上＝Digital／PWR 在 RF 天線面前面、前腔放不下／蓋到天線禁置區 → err；
 *       塑膠天線罩延伸（X 左右、Y 上下）：罩蓋住的前蓋不長鰭片（capAt −1）、A_rad、四面裙邊高與面積、離天線太低 → 提醒
 *   [T] 實際長得出來的片數：koFinLen.real（整片落在禁長區域裡的不算）、frontCaps.nFin（前蓋另外扣整片在塑膠窗裡的）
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
  ok('天線陣列比 RF 板寬 → key＝陣列寬、方向 z、寫「比 RF 板寬還大」', (q => q && q.dir === 'z' && q.big > 0 && /寬 300 比 RF 板寬/.test(q.why))(e({ fr2_ant_W: 300 }).find(x => x.key === 'fr2_ant_W')) &&
     !e({ fr2_ant_W: 300 }).some(x => x.key === 'fr2_ant_L'));
  {   // 使用者回報（2026-12）：寬度超出卻寫「陣列長」→ 依方向分開寫、寫出哪一緣與超出多少
    const Wrf = P({}).fr2_rf_W, Lrf = P({}).fr2_rf_L, A = P({}).fr2_ant_W, Al = P({}).fr2_ant_L;
    const ez = e({ fr2_ant_dz: (Wrf - A) / 2 + 3 }), ex = e({ fr2_ant_dx: -((Lrf - Al) / 2 + 4) });
    const qz = ez.find(x => x.key === 'fr2_ant_W'), qx = ex.find(x => x.key === 'fr2_ant_L');
    ok('偏移讓陣列超出右緣 3 mm → key 陣列寬、side right、over 3、沒有陣列長的錯誤', qz && qz.side === 'right' && near(qz.over, 3, 0.01) && !qz.big && /右緣 3 mm/.test(qz.why) && !ez.some(x => x.key === 'fr2_ant_L'), { ez });
    ok('偏移讓陣列超出下緣 4 mm → key 陣列長、side bottom、寫「下緣（I/O 端）」', qx && qx.side === 'bottom' && near(qx.over, 4, 0.01) && /下緣（I\/O 端） 4 mm/.test(qx.why) && !ex.some(x => x.key === 'fr2_ant_W'), { ex });
  }
  // 舊參數（只有 fr2_cav_r、沒有離基座高度）：離基座＝後腔 − 板對板 − 板厚 → 負的＝原本就放不下
  ok('舊參數：後腔深度放不下 Digital 板（板對板 10 ＋ 板厚 2 > 11）→ err 離基座高度', e({ fr2_cav_r: 11 }).some(x => x.key === 'fr2_base_h' && /12/.test(x.why)));
  ok('舊參數：後腔剛好 ＝ 板對板＋板厚 → 可以（離基座 0）', !e({ fr2_cav_r: 12 }).some(x => x.key === 'fr2_base_h') && F.layout(P({ fr2_cav_r: 12 }), T).baseH === 0);
  ok('舊參數：PWR 板比 Digital 厚 → 用 PWR 的板厚', F.layout(P({ fr2_cav_r: 12.5 }), { rf: 2, dg: 2, pw: 3 }).err.some(x => x.key === 'fr2_base_h' && /13/.test(x.why)));
  ok('前腔不再放 Digital 板：前腔很淺也不擋', !e({ fr2_cav_f: 3 }).some(x => x.key === 'fr2_cav_f'));
  ok('掃描角＋餘裕 ≥ 89°', e({ fr2_scan_az: 85 }).some(x => x.key === 'fr2_scan_az'));
  ok('沒選邊', e({ fr2_dg_side: '' }).some(x => x.key === 'fr2_dg_side'));
}

console.log('\n[C] 塑膠窗與掃描範圍');
{
  const L = F.layout(P(), T), h0 = 15 + 4;
  ok('h0＝前腔＋前蓋＝19', L.h0 === h0);
  // 水平：從寬度中心線 ±19·tan65 ＝ ±40.7（< 60）；垂直：從長度中心線 ±19·tan20 ＝ ±6.9（< 75）→ 都在方框裡 → 窗＝方框
  ok('窗＝天線禁置區的方框（掃描範圍從中心線算、都在方框裡）：150 × 120、一塊', near(L.win.x1 - L.win.x0, 150) && near(L.win.z1 - L.win.z0, 120) && L.wins.length === 1, L.win);
  ok('A_win＝窗面積', near(L.A_win, 150 * 120));
  ok('掃描軸心＝陣列中心一條（沒有 BF IC 分組）', L.scanX.length === 1 && near(L.scanX[0], (L.arr.x0 + L.arr.x1) / 2) && L.scanZ.length === 1 && near(L.scanZ[0], (L.arr.z0 + L.arr.z1) / 2));
  const N = F.layout(P({ fr2_ant_W: 60 }), T);
  ok('陣列很窄（寬 60）→ 水平掃描範圍 ±40.7 比方框寬：窗寬＝2 × 19 × tan65、長＝陣列長', near(N.win.z1 - N.win.z0, 2 * h0 * tan(65)) && near(N.win.x1 - N.win.x0, 150) && N.wins.length === 1, N.win);
  const X = F.layout(P({ fr2_ant_W: 60, fr2_ant_L: 20, fr2_scan_el: 40 }), T), hz = h0 * tan(65), hx = h0 * tan(45);
  ok('陣列又短又窄、垂直 40° → 十字形（兩塊）：面積＝兩塊相加 − 重疊', X.wins.length === 2 && near(X.A_win, 20 * 2 * hz + 2 * hx * 60 - 20 * 60) && near(X.win.x1 - X.win.x0, 2 * hx) && near(X.win.z1 - X.win.z0, 2 * hz), { wins: X.wins, A: X.A_win });
  const G2 = F.layout(Object.assign(P({ fr2_ant_L: 200, fr2_scan_el: 60 }), { _scan: { xs: [-60, 60], zs: [0] } }), T);
  ok('BF IC 分上下兩組（_scan.xs ±60）→ 垂直掃描從兩組各自的中心線算（窗沿長度＝兩組中心 ± 19·tan65、超出方框才算）',
     G2.scanX.length === 2 && near(G2.scanX[1] - G2.scanX[0], 120) && near(G2.win.x1 - G2.win.x0, Math.max(200, 120 + 2 * h0 * tan(65))), { sx: G2.scanX, win: G2.win });
  ok('窗在外殼裡 → 沒有提醒', L.warn.length === 0, L.warn);
  const B = F.layout(P({ fr2_scan_az: 80, fr2_scan_mg: 5, fr2_cav_f: 40 }), T);
  ok('窗超出外殼 → 裁到外殼邊＋提醒', B.win.z0 >= 0 && B.win.z1 <= B.W && B.warn.some(w => /超出外殼/.test(w)), { win: B.win, W: B.W, warn: B.warn });
  const C = F.layout(P({ fr2_ov: 120, fr2_cav_f: 30 }), T);
  ok('熱往前蓋的 Digital 板有一部分在掃描範圍 → 提醒', C.warn.some(w => /Digital 板/.test(w) && /掃描範圍/.test(w)), C.warn);
  const C2 = F.layout(P({ fr2_ov: 120, fr2_cav_f: 30, fr2_dg_sink: 'rear' }), T);
  ok('同一片 Digital 板改成熱往後殼 → 不提醒（凸台從後殼長，不經過前腔）', !C2.warn.some(w => /Digital 板/.test(w)), C2.warn);
  ok('keep＝前腔頂那一層的禁置區＋掃描範圍（水平 ±30·tan65 ＝ ±64.3 比方框寬）', near(C.keep.x1 - C.keep.x0, 150) && near(C.keep.z1 - C.keep.z0, 2 * 30 * tan(65)) && C.keeps.length === 1, C.keep);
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
      // 使用者的步驟 1–3：陣列長度範圍裡 → 離寬度中心線 ÷ tan(水平)；寬度範圍裡 → 離長度中心線 ÷ tan(垂直)；四個角外 → 不限
      const inX = x >= L.arr.x0 && x <= L.arr.x1, inZ = z >= L.arr.z0 && z <= L.arr.z1, cx = (L.arr.x0 + L.arr.x1) / 2, cz = (L.arr.z0 + L.arr.z1) / 2;
      const y = inX ? Math.abs(z - cz) / L.tanAz : inZ ? Math.abs(x - cx) / L.tanEl : Infinity;
      s += Math.min(FH, Math.max(y - L.h0, 0)) * dx; } });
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
  const cx = (L.arr.x0 + L.arr.x1) / 2, cz = (L.arr.z0 + L.arr.z1) / 2;
  const x = L.win.x0 - 3, z = cz, want = (cx - x) / L.tanEl - L.h0;
  ok('窗外、陣列寬度範圍裡（沿長度）→ 離垂直掃描軸心（長度中心）÷ tan(垂直) − h0', near(F.capAt(L, x, z), Math.max(want, 0)), { got: F.capAt(L, x, z), want });
  const z2 = L.arr.z1 + 5, want2 = (z2 - cz) / L.tanAz - L.h0;
  ok('窗外、陣列長度範圍裡（沿寬度）→ 離水平掃描軸心（寬度中心）÷ tan(水平) − h0（不是從陣列邊算）', near(F.capAt(L, cx, z2), Math.max(want2, 0)), { got: F.capAt(L, cx, z2), want2 });
  ok('四個角外（兩個範圍都不在）→ Infinity（掃描範圍管不到）', F.capAt(L, L.arr.x1 + 5, L.arr.z1 + 5) === Infinity);
  const G2 = F.layout(Object.assign(P({ fr2_ant_L: 200 }), { _scan: { xs: [-60, 60], zs: [0] } }), T), x3 = G2.arr.x1 + 10;
  ok('分兩組 → 離最近那一條垂直掃描軸心算', near(F.capAt(G2, x3, (G2.arr.z0 + G2.arr.z1) / 2), Math.max((x3 - G2.scanX[1]) / G2.tanEl - G2.h0, 0)));
  ok('掃描角 0 → 陣列外是 Infinity', F.capAt(F.layout(P({ fr2_scan_az: 0, fr2_scan_el: 0, fr2_scan_mg: 0 }), T), 1, 1) === Infinity);
}

console.log('\n[I] 排列通吃（使用者定義 2026-12）：座標、PWR 分板／合板、平對接、連接器');
{
  // 使用者的實際擺法（CAD 圖）：RF 353×161；Digital 384×204.5 往下多 40、往左；PWR 34×148 在 Digital 右邊 2.5 mm、下緣對齊
  const U = Object.assign({}, BASE, { fr2_rf_L: 353, fr2_rf_W: 161, fr2_dg_L: 384, fr2_dg_W: 204.5, fr2_pw_L: 34, fr2_pw_W: 148,
    fr2_dg_x: -40, fr2_dg_z: -179.5, fr2_pw_mode: 'beside', fr2_pw_by: 'right', fr2_pw_gap: 2.5, fr2_pw_edge: 'start', fr2_pw_off: 0, fr2_b2b: 7.3, fr2_cav_r: 21.6, fr2_ant_L: 100, fr2_ant_W: 100 });
  const L = F.layout(U, T);
  ok('座標擺法：沒有錯誤、PWR＝Digital 右邊 2.5、下緣對齊（相對 RF 板 x −40、z 27.5）', !L.err.length && L.pos.pw.x === -40 && L.pos.pw.z === 27.5 && L.raw.pw.x0 === -40, { err: L.err, pos: L.pos });
  ok('座標擺法：舊的快速擺法沒有參與（legacy false）', L.legacy === false);
  const c = L.conn;
  ok('連接器在 RF 板左邊（跟 Digital 重疊的那一條）、RF 中線上；橫跨方向在重疊那一條正中間', c.edge === 'left' && c.onMid && near((c.x0 + c.x1) / 2 - L.rf.x0, 176.5) && near((c.z0 + c.z1) / 2, L.rf.z0 + 12.5) && c.across === 25, c);
  ok('連接器夾在 RF 背面與 Digital 正面之間（y：−2 − 7.3 ～ −2）', near(c.y0, -9.3) && near(c.y1, -2) && near(L.ys.dg[1], -9.3), { c, ys: L.ys });
  ok('連接器大小（示意）：長＝min(重疊長 ÷ 2, 60)、寬＝min(重疊寬 × 0.6, 8)', near(c.x1 - c.x0, 60) && near(c.z1 - c.z0, 8));
  // 中線不在重疊範圍裡 → 夾進來
  const C2 = F.connector(F.rect(0, 300, 0, 200), F.rect(250, 400, 50, 150));
  ok('Digital 只跟 RF 上端重疊 → 中線（z 100）在範圍裡、沿 x 的位置照重疊邊', C2.edge === 'top' && near((C2.z0 + C2.z1) / 2, 100) && C2.onMid, C2);
  const C3 = F.connector(F.rect(0, 300, 0, 200), F.rect(200, 320, -50, 20));
  ok('跨過 RF 板的角（上、左兩邊都重疊）→ 取沿邊比較長的那一條（左邊 100 > 上邊 20）；中線（x 150）不在範圍 → 夾進 200～300', C3.edge === 'left' && !C3.onMid && near(C3.x0, 200) && C3.z1 <= 20 + 1e-9, C3);
  ok('沒有重疊 → null', F.connector(F.rect(0, 10, 0, 10), F.rect(20, 30, 0, 10)) === null);
  // PWR 貼著 Digital：四邊＋對齊＋偏移
  const dg = F.rect(0, 100, 0, 50);
  ok('besideRect：右邊、下緣對齊', JSON.stringify(F.besideRect(dg, 20, 30, 'right', 2, 'start', 0)) === JSON.stringify(F.rect(0, 20, 52, 82)));
  ok('besideRect：左邊、上緣對齊、偏移 +3', JSON.stringify(F.besideRect(dg, 20, 30, 'left', 2, 'end', 3)) === JSON.stringify(F.rect(83, 103, -32, -2)));
  ok('besideRect：下方、左緣對齊；上方、置中', JSON.stringify(F.besideRect(dg, 20, 30, 'bottom', 1, 'start', 0)) === JSON.stringify(F.rect(-21, -1, 0, 30)) &&
     JSON.stringify(F.besideRect(dg, 20, 30, 'top', 0, 'center', 0)) === JSON.stringify(F.rect(100, 120, 10, 40)));
  ok('PWR 分板・貼著 Digital：沒選邊 → err fr2_pw_by；間隔 < 0 → err fr2_pw_gap', F.layout(Object.assign({}, U, { fr2_pw_by: '' }), T).err.some(e => e.key === 'fr2_pw_by') &&
     F.layout(Object.assign({}, U, { fr2_pw_gap: -1 }), T).err.some(e => e.key === 'fr2_pw_gap'));
  const Fr = F.layout(Object.assign({}, U, { fr2_pw_mode: 'free', fr2_pw_x: 0, fr2_pw_z: -100 }), T);
  ok('PWR 自由位置跟 Digital 重疊 → err（寫出重疊多少，key fr2_pw_x）、小圖用的 raw 照樣有', Fr.err.some(e => e.key === 'fr2_pw_x' && /重疊 34 × 125 mm/.test(e.why)) && Fr.raw && Fr.raw.pw.x0 === 0, Fr.err);
  // 合板
  const M = F.layout(Object.assign({}, U, { fr2_pw_mode: 'merged', fr2_pw_L: '', fr2_pw_W: '' }), T);
  ok('合板：沒有 PWR 板（pw／ys.pw＝null）、PWR 板尺寸沒填也照算、外殼只看 RF＋Digital', !M.err.length && M.pw === null && M.ys.pw === null && M.merged && near(M.Lb, 393) && near(M.Wb, 340.5), { err: M.err, Lb: M.Lb, Wb: M.Wb });
  ok('合板：PWR 的元件在 Digital 板上、熱跟著 Digital（boardOfCat／sinks）', F.boardOfCat('pwr', { fr2_pw_mode: 'merged' }) === 'dg' && F.boardOfCat('pwr', {}) === 'pw' && M.sinks.pw === M.sinks.dg);
  ok('沒有 fr2_pw_mode（舊資料）＝自由位置', F.pwMode({}) === 'free' && F.pwMode({ fr2_pw_mode: 'x' }) === 'free' && F.stackOf({}) === 'stack' && F.flatFace({}) === 'rear');
  // 平對接
  const Fl = Object.assign({}, U, { fr2_arch: 'dual-flat', fr2_flat_face: 'rear', fr2_dg_x: 0, fr2_dg_z: -206.5, fr2_pw_by: 'bottom', fr2_pw_gap: 2 });
  const T2 = { rf: 2, dg: 2.4, pw: 1.6 }, FL = F.layout(Fl, T2);
  ok('平對接（背面對齊）：沒有錯誤；三片背面都在 RF 背面（y −2），厚的那片正面高出天線面', !FL.err.length && near(FL.ys.dg[0], -2) && near(FL.ys.pw[0], -2) && near(FL.ys.dg[1], 0.4), { err: FL.err, ys: FL.ys });
  ok('平對接的連接器：跨在兩片之間（RF 左邊）、兩邊各吃進 6 mm、RF 中線上、背面往外凸 7.3', FL.conn.flat && FL.conn.edge === 'left' && FL.conn.gap === 2 && FL.conn.onMid &&
     near(FL.conn.z1 - FL.conn.z0, 2 + 12) && near(FL.conn.y1, -2) && near(FL.conn.y0, -9.3), FL.conn);
  const FF = F.layout(Object.assign({}, Fl, { fr2_flat_face: 'front' }), T2);
  ok('平對接（天線面對齊）：正面都在 y 0；連接器在天線面那一側、比前腔（15）矮 → 可以', !FF.err.length && near(FF.ys.dg[1], 0) && near(FF.ys.dg[0], -2.4) && near(FF.conn.y0, 0) && near(FF.conn.y1, 7.3), { err: FF.err, conn: FF.conn });
  ok('平對接：連接器（天線面那一側）頂到前蓋內面 → err 殼體放不下（連接器）', F.layout(Object.assign({}, Fl, { fr2_flat_face: 'front', fr2_cav_f: 5 }), T2).err.some(e => e.key === 'fr2_cav_r' && /連接器/.test(e.why)));
  ok('平對接：Digital 比 RF 厚、正面頂到前蓋內面 → err 殼體放不下（Digital 板正面）', F.layout(Object.assign({}, Fl, { fr2_cav_f: 0.3 }), T2).err.some(e => e.key === 'fr2_cav_r' && /Digital 板正面/.test(e.why)));
  ok('平對接：RF 跟 Digital 重疊 → err fr2_dg_x', F.layout(Object.assign({}, Fl, { fr2_dg_z: -179.5 }), T2).err.some(e => e.key === 'fr2_dg_x' && /平對接/.test(e.why)));
  ok('平對接：PWR 跟 RF 重疊 → err', F.layout(Object.assign({}, Fl, { fr2_pw_by: 'right' }), T2).err.some(e => e.key === 'fr2_pw_off' && /PWR 板跟 RF 板重疊/.test(e.why)));
  ok('平對接：斜對角錯開 → 沒有連接器＋提醒', F.layout(Object.assign({}, Fl, { fr2_dg_x: -400, fr2_pw_mode: 'merged' }), T2).warn.some(w => /沒有相對的板邊/.test(w)));
  ok('平對接：間隔 > 20 mm → 提醒連接器要跨過去', F.layout(Object.assign({}, Fl, { fr2_dg_z: -230, fr2_pw_mode: 'merged' }), T2).warn.some(w => /間隔 25.5 mm/.test(w)));
  ok('疊板：RF 跟 Digital 沒有重疊 → 提醒放不下連接器（並排請改平對接）', F.layout(Object.assign({}, U, { fr2_dg_z: -210 }), T).warn.some(w => /平對接/.test(w)));
  // 舊資料：沒有座標 → 照舊的快速擺法；轉成座標之後結果一模一樣
  const Lg = F.layout(P(), T), pr = F.presetPos(P()), Lc = F.layout(P({ fr2_dg_x: pr.dg.x, fr2_dg_z: pr.dg.z, fr2_pw_mode: 'free', fr2_pw_x: pr.pw.x, fr2_pw_z: pr.pw.z }), T);
  ok('舊資料（沒有座標）照舊的快速擺法；轉成座標（PWR 自由位置）之後外殼、三片板子、連接器都一樣', Lg.legacy && !Lc.legacy && Lg.L === Lc.L && Lg.W === Lc.W &&
     ['rf', 'dg', 'pw', 'arr', 'win', 'conn'].every(k => JSON.stringify(Lg[k]) === JSON.stringify(Lc[k])), { Lg: [Lg.L, Lg.W], Lc: [Lc.L, Lc.W] });
}

console.log('\n[K] 相對定位：哪一邊＋重疊／間隔＋對齊＋偏移 ⇄ 座標（參數控制台的位置欄位）');
{
  const rf = F.rect ? F.rect(0, 353, 0, 161) : { x0: 0, x1: 353, z0: 0, z1: 161 }, L = 384, W = 204.5;
  const at = (side, ov, al, off) => { const r = F.relPlace(rf, L, W, side, ov, al, off); return [+r.x0.toFixed(3), +r.z0.toFixed(3)].join(); };
  ok('疊板、左邊、重疊 25、上緣對齊 → (−31, −179.5)（原本快速擺法的結果）', at('left', 25, 'end', 0) === '-31,-179.5');
  ok('平對接、左邊、間隔 2（＝伸進 −2）、下緣對齊 → (0, −206.5)', at('left', -2, 'start', 0) === '0,-206.5');
  ok('使用者的實際案子：左邊、重疊 29.5、下緣對齊、往 I/O 端 40 → (−40, −175)', at('left', 29.5, 'start', -40) === '-40,-175');
  ok('右邊／上方／下方：伸進量從那一條 RF 板邊量', at('right', 10, 'start', 0) === '0,151' && at('top', 30, 'center', 0) === '323,-21.75' && at('bottom', 5, 'end', 0) === '-379,-43.5');
  // relOf 是 relPlace 的反函數（每一邊、每一種對齊、任意位置）
  let bad = 0, n = 0;
  for (const side of F.SIDES) for (const al of ['start', 'center', 'end']) for (let i = 0; i < 25; i++) {
    const x = -300 + i * 23.7, z = -250 + i * 19.3, r = { x0: x, x1: x + L, z0: z, z1: z + W }, d = F.relOf(rf, r, side, al), q = F.relPlace(rf, L, W, side, d.ov, al, d.off);
    n++; if (Math.abs(q.x0 - x) > 1e-6 || Math.abs(q.z0 - z) > 1e-6) bad++;
  }
  ok('relOf ↔ relPlace 一對一（' + n + ' 個位置 × 四邊 × 三種對齊，來回一樣）', bad === 0, bad);
  const real = { x0: -40, x1: 344, z0: -175, z1: 29.5 };
  ok('relOf：實際案子用「左邊、下緣對齊」說 → 重疊 29.5、偏移 −40；用「上緣對齊」說 → 偏移 −9', JSON.stringify(F.relOf(rf, real, 'left', 'start')) === '{"ov":29.5,"off":-40}' && F.relOf(rf, real, 'left', 'end').off === -9);
  ok('relSide：目前那一邊本來就有伸出去 → 照舊；沒有 → 伸出最多的那一邊；整片在 RF 範圍裡 → 照舊',
     F.relSide(rf, real, 'bottom') === 'bottom' && F.relSide(rf, real, 'right') === 'left' && F.relSide(rf, real, 'top') === 'left' &&
     F.relSide(rf, { x0: 10, x1: 20, z0: 10, z1: 20 }, 'top') === 'top' && F.relSide(rf, real, '') === 'left');
  ok('relAlign：剛好對齊的那一條邊（下緣／上緣／中線；都沒有 → null）', F.relAlign(rf, { x0: 0, x1: 100, z0: -50, z1: 0 }, 'left') === 'start' &&
     F.relAlign(rf, { x0: 253, x1: 353, z0: -50, z1: 0 }, 'left') === 'end' && F.relAlign(rf, { x0: 126.5, x1: 226.5, z0: -50, z1: 0 }, 'left') === 'center' &&
     F.relAlign(rf, real, 'left') === null && F.relAlign(rf, { x0: 400, x1: 450, z0: 0, z1: 30 }, 'top') === 'start');
  // PWR 貼著 Digital ＝ 相對 Digital 的同一套（間隔 g ＝ 伸進 −g）
  const dg = { x0: -40, x1: 344, z0: -175, z1: 29.5 }, b = F.besideRect(dg, 34, 148, 'right', 2.5, 'start', 0);
  ok('besideRect（PWR 在 Digital 右邊、間隔 2.5、下緣對齊）＝ relPlace(Digital, 伸進 −2.5)：PWR 左下角 (−40, 32)', b.x0 === -40 && b.z0 === 32 &&
     JSON.stringify(b) === JSON.stringify(F.relPlace(dg, 34, 148, 'right', -2.5, 'start', 0)));
  const bl = F.besideRect(dg, 34, 148, 'left', 3, 'end', -5), bb = F.besideRect(dg, 34, 148, 'bottom', 2, 'center', 1), bt = F.besideRect(dg, 34, 148, 'top', 0, 'start', 0);
  ok('besideRect 四邊（原本的公式）', bl.z1 === -178 && bl.x1 === 339 && bb.x1 === -42 && bb.z0 === -145.75 && bt.x0 === 344 && bt.z0 === -175, { bl, bb, bt });
}

console.log('\n[J] 整機架構：雙面／單面散熱 × 疊板／平對接（fr2_arch）');
{
  ok('沒有 fr2_arch（舊資料）＝雙面散熱・疊板', F.archOf({}) === 'dual-stack' && F.stackOf({}) === 'stack' && F.coolOf({}) === 'dual' && F.archOf({ fr2_arch: 'x' }) === 'dual-stack');
  ok('四種架構拆得對', ['dual-stack', 'dual-flat', 'single-stack', 'single-flat'].map(a => F.stackOf({ fr2_arch: a }) + '/' + F.coolOf({ fr2_arch: a })).join() === 'stack/dual,flat/dual,stack/single,flat/single');
  ok('單面散熱：三片板子的熱都往後殼（不管熱往哪一面的設定）', ['rf', 'dg', 'pw'].every(b => F.boardSink({ fr2_arch: 'single-stack', fr2_rf_sink: 'front', fr2_dg_sink: 'front', fr2_pw_sink: 'front' }, b) === 'rear'));
  ok('前蓋材質：雙面一律金屬；單面預設整片塑膠罩、可以選金屬', F.frontMat({ fr2_front_mat: 'plastic' }) === 'metal' && F.frontMat({ fr2_arch: 'single-flat' }) === 'plastic' && F.frontMat({ fr2_arch: 'single-flat', fr2_front_mat: 'metal' }) === 'metal');
  const S = F.layout(P({ fr2_arch: 'single-stack' }), T);
  ok('單面・整片塑膠罩：沒有錯誤；塑膠窗＝整個前面（A_win＝L×W）；前面的空間＝天線罩離天線、前蓋厚＝罩厚', !S.err.length && S.cool === 'single' && S.frontMat === 'plastic' &&
     near(S.A_win, S.L * S.W) && S.cavF === 6 && S.fcT === 2.5 && S.ys.frontIn === 6 && Object.values(S.sinks).every(v => v === 'rear'), { err: S.err, A: S.A_win, cavF: S.cavF, fcT: S.fcT });
  const Sm = F.layout(P({ fr2_arch: 'single-stack', fr2_front_mat: 'metal' }), T), D = F.layout(P(), T);
  ok('單面・金屬蓋：塑膠窗、前腔、前蓋厚跟雙面一樣（只是不散熱）', !Sm.err.length && Sm.frontMat === 'metal' && near(Sm.A_win, D.A_win) && Sm.cavF === 15 && Sm.fcT === 4, { A: [Sm.A_win, D.A_win] });
  ok('單面・平對接・天線面對齊：連接器頂到天線罩 → err 殼體放不下（寫「天線罩的腔」）', F.layout(P({ fr2_arch: 'single-flat', fr2_flat_face: 'front', fr2_dg_side: 'left', fr2_ov: 0, fr2_rad_gap: 5 }), T).err.some(e => e.key === 'fr2_cav_r' && /天線罩的腔/.test(e.why) && /連接器/.test(e.why)));
}

console.log('\n[L] BF IC 分組：H／V 極化各一半，左右或上下（使用者定義 2026-12）');
{
  const arr = F.rect(100, 212, 20, 500);   // 同 [F]：32 顆 → 4 列 × 8 行、子陣列 28 × 60
  const P = F.bfPlan(32, arr);
  ok('預設＝左右各半：左半 16 顆、右半 16 顆（哪一半是 H 不指定）', P.split && P.axis === 'lr' &&
     JSON.stringify(P.groups) === JSON.stringify([{ grp: 0, side: '左', n: 16 }, { grp: 1, side: '右', n: 16 }]) && P.chips.every(c => !('pol' in c)), P.groups);
  ok('每顆帶組別：左邊 4 行＝0、右邊 4 行＝1', P.chips.every(c => c.grp === (c.col < 4 ? 0 : 1)));
  const T = F.bfPlan(32, arr, { axis: 'tb' });
  ok('上下各半：排法不變（4 × 8，列數是偶數）；上兩列＝0、下兩列＝1', T.split && T.axis === 'tb' && T.r === 4 && T.c === 8 &&
     T.chips.every(c => c.grp === (c.row < 2 ? 0 : 1)) && T.groups[0].side === '上' && T.groups[1].side === '下', T.groups);
  ok('上下各半的分隔牆沿寬度、在陣列長度的中線（x 154.5～157.5、z 跨整個陣列）',
     near(T.wallRect.x0, 154.5) && near(T.wallRect.x1, 157.5) && near(T.wallRect.z0, 20) && near(T.wallRect.z1, 500), T.wallRect);
  const r1 = T.chips.find(c => c.row === 1 && c.col === 0), r2 = T.chips.find(c => c.row === 2 && c.col === 0), r0 = T.chips.find(c => c.row === 0 && c.col === 0);
  ok('上下兩組之間的間隙＝列距 ＋ 牆厚；同一組裡＝列距；左右不推開', near(r1.x - r2.x, 28 + 3) && near(r0.x - r1.x, 28) && near(r0.z, 50) && near(T.chips[4].z - T.chips[3].z, 60), { r0, r1, r2 });
  ok('最上面那一列跟著往上推半個牆厚（topX＝198 ＋ 1.5）', near(T.topX, 199.5) && near(T.topX, Math.max(...T.chips.map(c => c.x))));
  const T24 = F.bfPlan(24, arr, { axis: 'tb' }), L24 = F.bfPlan(24, arr);
  ok('24 顆：左右各半自動 3 × 8；上下各半改挑列數是偶數的排法', L24.r === 3 && L24.c === 8 && L24.split && T24.split && T24.r % 2 === 0, { L: [L24.r, L24.c], T: [T24.r, T24.c] });
  const Tg = F.bfPlan(24, arr, { axis: 'tb', grid: [3, 8] });
  ok('手動 3 × 8 又選上下各半 → 3 列是奇數：不分組、說明', Tg.manual && !Tg.split && !Tg.wallRect && !Tg.groups && Tg.chips.every(c => c.grp === null) && Tg.note.some(x => /3 列（奇數）.*上下兩組/.test(x)), Tg.note);
  const To = F.bfPlan(15, arr, { axis: 'tb' });
  ok('奇數顆 → 說明寫「上下兩組（H／V 極化各一半）」', !To.split && To.note.some(x => /奇數.*上下兩組（H／V 極化各一半）/.test(x)), To.note);
  const Tn = F.bfPlan(32, arr, { axis: 'tb', split: false });
  ok('不分組（split:false）優先：沒有牆、沒有組別', !Tn.split && !Tn.wallRect && !Tn.groups && Tn.chips.every(c => c.grp === null));
  ok('axis 不認得的值 → 預設左右；舊資料的 pol 不影響任何東西', F.bfAxis('x') === 'lr' && F.bfAxis('tb') === 'tb' && !('bfPol' in F) && !('bfPolOf' in F) &&
     JSON.stringify(F.bfPlan(32, arr, { pol: 'VH' }).chips) === JSON.stringify(P.chips));
}

console.log('\n[M] BF IC 調整：原地轉 90°、列距／行距（整排、整列一起調）、整組跟著天線陣列（使用者定義 2026-12）');
{
  const arr = F.rect(100, 212, 20, 500), ref = F.rect(80, 280, 0, 520), body = { l: 9, w: 7 };
  const P = F.bfPlan(32, arr, { ref, body });
  ok('預設：中心距＝子陣列（28 × 60）、自動；整組置中（最下面那一列中心離 RF 板下緣 34、最左邊那一行離左緣 48.5）',
     P.pitchX === 28 && P.pitchZ === 60 && P.pitchAuto.X && P.pitchAuto.Z && near(P.edgeB, 34) && near(P.edgeL, 48.5), P);
  ok('預設的位置跟沒給 ref 一樣（置中在天線陣列）', JSON.stringify(P.chips) === JSON.stringify(F.bfPlan(32, arr, { body }).chips));
  ok('本體長邊沿寬度（子陣列寬 60 > 長 28）：bx 7、bz 9', P.bodyAlongZ === true && P.bx === 7 && P.bz === 9);
  const R = F.bfPlan(32, arr, { ref, body, rot90: true });
  ok('原地轉 90°：本體長邊改沿長度（bx 9、bz 7）、每顆中心不動', R.rot90 && R.bodyAlongZ === false && R.bx === 9 && R.bz === 7 &&
     R.chips.every((c, i) => c.x === P.chips[i].x && c.z === P.chips[i].z));
  const Q = F.bfPlan(32, arr, { ref, body, rowPitch: 30, colPitch: 50 });
  const q = (r, c) => Q.chips.find(x => x.row === r && x.col === c);
  ok('列距 30、行距 50：上下相鄰兩列中心距 30、同一組左右相鄰兩行 50、兩組之間 50＋牆 3', near(q(0, 0).x - q(1, 0).x, 30) && near(q(3, 0).x - q(2, 0).x, -30) &&
     near(q(0, 1).z - q(0, 0).z, 50) && near(q(0, 4).z - q(0, 3).z, 53) && !Q.pitchAuto.X && !Q.pitchAuto.Z);
  ok('沒填位置 → 整組照樣置中在天線陣列（中心＝陣列中心）', near((Math.min(...Q.chips.map(c => c.x)) + Math.max(...Q.chips.map(c => c.x))) / 2, 156) &&
     near((Math.min(...Q.chips.map(c => c.z)) + Math.max(...Q.chips.map(c => c.z))) / 2, 260));
  ok('分隔牆跟著：在兩組中間、長度＝整組（最上列 ＋ 半個列距 ～ 最下列 − 半個列距）', near((Q.wallRect.z0 + Q.wallRect.z1) / 2, (q(0, 3).z + q(0, 4).z) / 2) &&
     near(Q.wallRect.x1, q(0, 0).x + 15) && near(Q.wallRect.x0, q(3, 0).x - 15), Q.wallRect);
  ok('說明：列距／行距是自己填的 → 不一定在子陣列正後方', Q.note.some(x => /自己填的/.test(x)) && !P.note.some(x => /自己填的/.test(x)));
  // 整組永遠置中在天線陣列（使用者 2026-12：改了 BF IC 位置，天線陣列要跟著跑 → 位置不是 bfPlan 的輸入，移的是陣列）
  const arr2 = F.rect(76, 188, 0, 480), E = F.bfPlan(32, arr2, { ref, body });
  ok('天線陣列往下 24、往左 20 → 整組一起平移（間距、分隔牆都跟著），量出來的位置＝34 − 24、48.5 − 20', near(E.edgeB, 10) && near(E.edgeL, 28.5) &&
     E.chips.every((c, i) => near(c.x - P.chips[i].x, -24) && near(c.z - P.chips[i].z, -20)) && near(E.wallRect.z0 - P.wallRect.z0, -20) && near(E.topX, P.topX - 24));
  ok('舊的 edgeB／edgeL 選項不作用（位置一律跟著天線陣列）', JSON.stringify(F.bfPlan(32, arr, { ref, edgeB: 5, edgeL: 5 }).chips) === JSON.stringify(P.chips) && !('edgeAuto' in P));
  const Tb = F.bfPlan(32, arr, { ref, axis: 'tb', rowPitch: 20 });
  ok('上下各半＋列距：兩組之間 20＋3、牆在兩組中間、整組中心＝陣列中心',
     near(Tb.chips.find(c => c.row === 1 && c.col === 0).x - Tb.chips.find(c => c.row === 2 && c.col === 0).x, 23) &&
     near((Tb.wallRect.x0 + Tb.wallRect.x1) / 2, (Tb.chips.find(c => c.row === 1 && c.col === 0).x + Tb.chips.find(c => c.row === 2 && c.col === 0).x) / 2) &&
     near((Math.min(...Tb.chips.map(c => c.x)) + Math.max(...Tb.chips.map(c => c.x))) / 2, 156), Tb.wallRect);
  ok('本體比中心距大 → 提醒會重疊（建議寫到轉 90°）：本體沿長度 7、列距 7.5 → 重疊', F.bfPlan(32, arr, { ref, body, rowPitch: 7.5 }).warn.some(x => /會重疊.*轉 90°/.test(x)));
  ok('轉 90° 會改變重疊與否：12 × 7、列距 10 → 沒轉不重疊（沿長度 7）、轉了重疊（沿長度 12）',
     !F.bfPlan(32, arr, { ref, body: { l: 12, w: 7 }, rowPitch: 10 }).warn.some(x => /會重疊/.test(x)) && F.bfPlan(32, arr, { ref, body: { l: 12, w: 7 }, rowPitch: 10, rot90: true }).warn.some(x => /會重疊/.test(x)));
  // 最左邊那一行中心離左緣 48.5（陣列 z 20～500）→ 陣列往左 44.5 ＝ 4、44.5 ＝ 4.5（本體沿寬度 9 → 半邊 4.5）
  const arrL = d => F.rect(100, 212, 20 - d, 500 - d);
  ok('超出 RF 板 → 提醒（以本體算：沿寬度 9 → 半邊 4.5）', F.bfPlan(32, arrL(44.5), { ref, body }).warn.some(x => /超出 RF 板（以本體算）/.test(x)) &&
     !F.bfPlan(32, arrL(43.5), { ref, body }).warn.some(x => /超出/.test(x)) && F.bfPlan(32, arrL(49.5), { ref }).warn.some(x => /以中心算/.test(x)));
  ok('沒有 ref → 量不到位置（NaN）、不檢查超出', isNaN(F.bfPlan(32, arr).edgeB) && !F.bfPlan(32, arrL(49.5)).warn.some(x => /超出/.test(x)));
  ok('列距／行距不合理（0、負、非數字）→ 自動', F.bfPlan(32, arr, { rowPitch: 0, colPitch: -3 }).pitchAuto.X && F.bfPlan(32, arr, { rowPitch: 'x' }).pitchX === 28);
}

console.log('\n[Q] 鰭片禁長區域（I/O 處、手把、對鎖結構：鰭片長不滿整個 L × W）');
{
  const L = 400, W = 300, zs = F.finCenters(W, 10, 2, 28);   // 10 片、pitch 30：中心 15, 45, …, 285
  const sumOf = (zones, pct) => F.koFinLen(zones, L, W, zs, pct);
  const none = sumOf([], 0);
  ok('沒有區域、沒有其他損失 → 有效鰭片總長＝片數 × L（剛好相等，原本的結果不變）、涵蓋率 1', none.sum === 10 * L && none.cover === 1 && none.per === null, none);
  const io = sumOf([{ at: 'bottom', d: 50 }], 0);
  ok('底部（I/O）深 50、整個寬度 → 每片都少 50', io.sum === 10 * (L - 50) && io.per.every(v => v === L - 50) && near(io.cover, 350 / 400), io.per);
  const hd = sumOf([{ at: 'top', d: 40, s: 100 }], 0);
  ok('頂部（手把）深 40、寬 100 置中 → 中心落在 100～200 的鰭片（105, 135, 165, 195）少 40', hd.per.filter(v => v === L - 40).length === 4 && hd.sum === 10 * L - 4 * 40, hd.per);
  const off = sumOf([{ at: 'top', d: 40, s: 100, o: 60 }], 0);
  ok('偏移 +60（往右）→ 寬度範圍 160～260：165, 195, 225, 255 那四片', off.per.map((v, i) => v < L ? Math.round(zs[i]) : null).filter(v => v != null).join(',') === '165,195,225,255', off.per);
  const lr = sumOf([{ at: 'left', d: 50 }, { at: 'right', d: 20, s: 100 }], 0);
  ok('左側深 50（整個長度）→ 15、45 兩片整片沒有；右側深 20、長 100 → 最右那片（285）少 100', lr.per[0] === 0 && lr.per[1] === 0 && lr.per[2] === L && lr.per[9] === L - 100, lr.per);
  const cn = sumOf([{ at: 'corners', d: 30, s: 50 }], 0);
  ok('四角 30 × 50 → 左右各兩片（15, 45 ／ 255, 285）各少 2 × 30', cn.per.filter(v => v === L - 60).length === 4 && cn.sum === 10 * L - 4 * 60, cn.per);
  const xy = sumOf([{ at: 'xy', x: 200, z: 150, l: 80, w: 20 }], 0);
  ok('自訂位置（中心 200, 150、80 × 20）→ 中心落在 140～160 的那一片（135？不在、165？不在）沒有 → 0 片受影響；寬 40 → 135、165 兩片少 80',
     xy.sum === 10 * L && sumOf([{ at: 'xy', x: 200, z: 150, l: 80, w: 40 }], 0).sum === 10 * L - 2 * 80);
  const ov = sumOf([{ at: 'bottom', d: 50 }, { at: 'corners', d: 30, s: 50 }, { at: 'xy', x: 60, z: 150, l: 40, w: 300 }], 0);
  ok('重疊的區域不重複扣：底部 50 ＋ 四角 30（落在底部裡的那一半不重複）＋ 40～80 那一段（跟底部重疊 10）', ov.per[5] === L - 80 && ov.per[0] === L - 80 - 30, ov.per);
  const pc = sumOf([{ at: 'bottom', d: 50 }], 20);
  ok('其他損失 20% → 再打 8 折；raw 是扣區域前的', near(pc.sum, 10 * 350 * 0.8) && pc.raw === 3500 && pc.pct === 20 && near(sumOf([], 20).sum, 3200));
  ok('其他損失夾在 0～90%；負的、非數字 → 0', sumOf([], 150).pct === 90 && sumOf([], -5).pct === 0 && sumOf([], 'x').pct === 0);
  ok('不合理的區域不算（深 0、負、沒填、不認得的位置、四角缺寬、自訂缺尺寸）',
     sumOf([{ at: 'bottom', d: 0 }, { at: 'top', d: -3 }, { at: 'left' }, { at: 'zz', d: 10 }, { at: 'corners', d: 10 }, { at: 'xy', x: 10, z: 10, l: 5 }, null, 'x'], 0).sum === 10 * L &&
     F.koList([{ at: 'bottom', d: 10, s: 0, o: 0 }])[0].s === undefined);
  ok('區域超出外殼 → 夾在 0～L、0～W 裡（深 500 ＝ 整片沒有）', sumOf([{ at: 'bottom', d: 500 }], 0).sum === 0 && F.koRects([{ at: 'top', d: 500 }], L, W)[0].x0 === 0);
  ok('koKeep：鰭片沿長度剩下的分段（3D 畫缺口用）', JSON.stringify(F.koKeep(F.koRects([{ at: 'bottom', d: 50 }, { at: 'xy', x: 200, z: 15, l: 40, w: 10 }], L, W), 0, L, 15)) === '[[50,180],[220,400]]');
  // 前蓋：frontCaps 逐點跳過區域
  const lay = { L: 400, W: 300, arr: F.rect(150, 250, 100, 200), win: F.rect(140, 260, 90, 210), tanAz: 1, tanEl: 1, h0: 6 };
  const rects = F.koRects([{ at: 'bottom', d: 50 }], 400, 300);
  const c0 = F.frontCaps(lay, zs), c1 = F.frontCaps(lay, zs, (x, z) => F.koIn(rects, x, z));
  ok('前蓋：frontCaps 跳過底部 50 mm 的取樣點（每片少 50 個）', c0.nSamp - c1.nSamp === 50 * zs.length && F.capSum(c1, 30) < F.capSum(c0, 30), { a: c0.nSamp, b: c1.nSamp });
}

console.log('\n[R] 天線陣列跟著 BF IC（使用者的設計圖 2026-12）');
{
  const mil = 0.0254, d = 146 * mil;
  const a = F.antFromBf(24, { sub: [8, 4], grid: [6, 4, 0], axis: 'tb', d, nd: 2, edge: (379 - 292) * mil });
  ok('24 顆、6 列 × 4 行、每顆 8 × 4（縱向 8）、上下兩組中間多 2 排、dummy 2 圈 → 禁置區 3094 × 8058 mil（78.59 × 204.67 mm）',
     a.ok && a.r === 6 && a.c === 4 && a.split && near(a.W, 3094 * mil, 1e-6) && near(a.L, 8058 * mil, 1e-6), a);
  ok('BF IC 負責的單元 16 × 50、單元格（含 dummy）20 × 54；兩組中間多 2 排 ＝ 7.42 mm；列距 8 × 146、行距 4 × 146 mil',
     near(a.actW, 16 * d) && near(a.actL, 50 * d) && a.cols === 20 && a.rows === 54 && near(a.gap, 2 * d) && near(a.pX, 8 * d) && near(a.pZ, 4 * d) && a.autoX && a.autoZ);
  const arr = F.rect(0, a.L, 0, a.W), pl = F.bfPlan(24, arr, F.antFollowOpts(a, { sub: [8, 4], axis: 'tb', body: { l: 433 * mil, w: 275 * mil } }));
  const top = Math.max.apply(null, pl.chips.map(c => c.x)), right = Math.max.apply(null, pl.chips.map(c => c.z));
  ok('BF IC 本體（11 × 7 mm）上緣離禁置區上緣 746.5 mil、右緣離右緣 533.5 mil（設計圖）', near(a.L - top - pl.bx / 2, 746.5 * mil, 1e-6) && near(a.W - right - pl.bz / 2, 533.5 * mil, 1e-6) && !pl.bodyAlongZ, { top, right, bx: pl.bx });
  ok('兩組 BF IC 的中心（垂直掃描軸心）相距 26 × 146 mil（96.42 mm）、水平掃描軸心一條（寬度中心）', pl.gc.length === 2 && near(pl.gc[0].x - pl.gc[1].x, 26 * d) && near(pl.gc[0].z, a.W / 2) && near(pl.gc[1].z, a.W / 2), pl.gc);
  ok('上下兩組之間 10 × 146 mil、同一組裡 8 × 146 mil；本體之間的空隙 1027 mil（26.09 mm）',
     near(pl.chips.filter(c => c.row === 2)[0].x - pl.chips.filter(c => c.row === 3)[0].x, 10 * d) && near(pl.chips.filter(c => c.row === 0)[0].x - pl.chips.filter(c => c.row === 1)[0].x, 8 * d) &&
     near(10 * d - pl.bx, 1027 * mil, 1e-6));
  ok('bfPlan（跟著陣列）：單元格＝antFromBf（含 dummy）、間距＝d、候選照推算（含陣列大小）、不提「間距不是正方形」', pl.elemRows === 54 && pl.elemCols === 20 && pl.px === d && pl.cands.length > 0 && pl.cands[0].L > 0 && !pl.note.some(n => /間距差/.test(n)), pl.note);
  const au = F.antFromBf(24, { sub: [4, 8], axis: 'tb', d, fitL: 230, fitW: 90 });
  ok('自動挑排法：RF 板 230 × 90 → 只放得下 6 列 × 4 行、每顆縱向 8（子陣列長的那一邊順著長度）', au.r === 6 && au.c === 4 && au.sx === 8 && au.sz === 4 && au.fit && !au.manual, au);
  const sq = F.antFromBf(32, { sub: [4, 4], axis: 'tb', d: 3.7, fitL: 353, fitW: 161 });
  ok('自動：放得下的組合裡挑最接近正方形（32 顆 4 × 4 → 4 列 × 8 行）、上下分得了兩組', sq.r === 4 && sq.c === 8 && sq.split && sq.fit, { r: sq.r, c: sq.c, L: sq.L, W: sq.W });
  const big = F.antFromBf(24, { sub: [8, 4], axis: 'tb', d, fitL: 100, fitW: 50 });
  ok('都放不下 RF 板 → 挑超出最少的、fit:false', big.ok && big.fit === false);
  const rp = F.antFromBf(24, { sub: [8, 4], grid: [6, 4, 0], axis: 'tb', d, nd: 2, edge: 2.21, rowPitch: 35 });
  ok('自己填列距 35 → 陣列跟著變長（5 × 35 ＋ 2 排 ＋ 8 個單元）、autoX:false', near(rp.actL, 5 * 35 + 2 * d + 8 * d) && !rp.autoX && rp.autoZ);
  const g3 = F.antFromBf(24, { sub: [8, 4], grid: [6, 4, 0], axis: 'tb', d, gapK: 0 });
  ok('中間多空 0 排 → BF IC 負責的單元少 2 排（48 × d）', near(g3.actL, 48 * d) && near(g3.gap, 0) && g3.split);
  const lr = F.antFromBf(24, { sub: [8, 4], grid: [6, 4, 0], axis: 'lr', d, nd: 2, edge: 2.21 });
  ok('左右兩組 → 多空的 2 排改到寬度方向', near(lr.actW, 18 * d) && near(lr.actL, 48 * d));
  ok('不分組 → 不多空', near(F.antFromBf(24, { sub: [8, 4], grid: [6, 4, 0], split: false, d }).actL, 48 * d));
  ok('0 顆、間距沒填 → ok:false', !F.antFromBf(0, { d }).ok && !F.antFromBf(24, {}).ok && !F.antFromBf(24, { d: 0 }).ok);
  ok('對不上的排法 → 自動＋說明', F.antFromBf(24, { d, grid: [7, 7, 0] }).note.some(n => /對不上/.test(n)));
  // 矩形合併
  const box = F.rect(0, 100, 0, 60), sl = F.rect(40, 60, -10, 70);
  ok('unionArea：方框＋穿過它的一條 ＝ 6000 ＋ 2 × 20 × 10', F.unionArea([box, sl]) === 6400 && F.unionArea([]) === 0);
  ok('unionLoop：十字形 12 個角；一塊 → 4 個角；分開的兩塊 → null', F.unionLoop([box, sl]).length === 12 && F.unionLoop([box]).length === 4 && F.unionLoop([box, F.rect(200, 210, 0, 10)]) === null);
  ok('tidyRects：被別塊包住的拿掉', F.tidyRects([box, F.rect(10, 20, 10, 20)]).length === 1);
  ok('scanOf：沒有 _scan／不是數字 → 中心一條', F.scanOf({}).xs.join() === '0' && F.scanOf({ _scan: { xs: ['a'] } }).xs.join() === '0' && F.scanOf({ _scan: { xs: [-5, 5], zs: [0] } }).xs.join() === '-5,5');
}

console.log('\n[S] 疊板誰在上（RF 在上／Digital 在上）＋塑膠天線罩延伸（使用者定義 2026-12）');
{
  ok('架構 6 種：疊板再分 RF 在上（原本的）／Digital 在上', F.ARCHS.length === 6 && F.ARCHS.indexOf('dual-stack-dg') >= 0 && F.ARCHS.indexOf('single-stack-dg') >= 0);
  ok('stackTop：沒有 key／RF 在上／平對接＝rf，…-stack-dg＝dg', F.stackTop({}) === 'rf' && F.stackTop({ fr2_arch: 'dual-stack' }) === 'rf' && F.stackTop({ fr2_arch: 'dual-flat' }) === 'rf' &&
     F.stackTop({ fr2_arch: 'dual-stack-dg' }) === 'dg' && F.stackTop({ fr2_arch: 'single-stack-dg' }) === 'dg');
  ok('Digital 在上一樣是疊板；single-stack-dg 是單面散熱', F.stackOf({ fr2_arch: 'dual-stack-dg' }) === 'stack' && F.coolOf({ fr2_arch: 'single-stack-dg' }) === 'single' && F.coolOf({ fr2_arch: 'dual-stack-dg' }) === 'dual');
  const R = F.layout(P(), T), D = F.layout(P({ fr2_arch: 'dual-stack-dg' }), T);
  ok('RF 在上（預設）照原本：Digital 在 RF 背面往下', R.top === 'rf' && R.ys.dg[1] === -12 && R.conn.y0 === -12 && R.conn.y1 === -2, { ys: R.ys, conn: R.conn });
  ok('Digital 在上：沒有錯誤、Digital／PWR 背面在天線面往上連接器高度 10（前腔裡）', !D.err.length && D.top === 'dg' && D.ys.dg[0] === 10 && D.ys.dg[1] === 12 && D.ys.pw[0] === 10 && near(D.ys.pw[1], 11.6), { err: D.err, ys: D.ys });
  ok('Digital 在上：連接器從 RF 天線面 y 0 到 Digital 背面 y 10；平面位置照舊（RF 跟 Digital 重疊的那一條邊）', D.conn && D.conn.y0 === 0 && D.conn.y1 === 10 && near(D.conn.x0, R.conn.x0) && near(D.conn.z0, R.conn.z0), D.conn);
  ok('Digital 在上：外殼、板子平面位置跟 RF 在上一樣（只有厚度方向不同）', D.L === R.L && D.W === R.W && D.dg.z0 === R.dg.z0 && D.pw.x0 === R.pw.x0);
  const C = F.layout(P({ fr2_arch: 'dual-stack-dg', fr2_cav_f: 11 }), T);
  ok('Digital 在上：前腔 11 放不下「連接器 10＋板厚 2」→ err（殼體放不下，Digital 板正面）', C.err.some(e => e.key === 'fr2_cav_r' && /Digital 板正面/.test(e.why)), C.err);
  const Cr = F.layout(P({ fr2_arch: 'dual-stack', fr2_cav_f: 11 }), T);
  ok('RF 在上時前腔 11 沒問題（Digital 在後腔）', !Cr.err.some(e => e.key === 'fr2_cav_f'), Cr.err);
  const A = F.layout(P({ fr2_arch: 'dual-stack-dg', fr2_ov: 100 }), T);
  ok('Digital 在上：Digital 板蓋到天線禁置區 → err（會擋住天線）', A.err.some(e => e.key === 'fr2_dg_x' && /天線禁置區/.test(e.why)), A.err);
  const Ar = F.layout(P({ fr2_arch: 'dual-stack', fr2_ov: 100 }), T);
  ok('RF 在上時同樣的重疊不擋（Digital 在 RF 背面）', !Ar.err.some(e => /天線禁置區/.test(e.why)), Ar.err);
  const S = F.layout(P({ fr2_arch: 'single-stack-dg', fr2_rad_gap: 8 }), T);
  ok('單面・整片塑膠罩・Digital 在上：離天線 8 放不下 10＋2 → err（殼體放不下，天線罩的腔）', S.err.some(e => e.key === 'fr2_cav_r' && /天線罩的腔/.test(e.why)), S.err);

  // 塑膠天線罩延伸（罩頂比塑膠窗大，蓋到前蓋上固定）
  const W0 = F.layout(P(), T);
  ok('沒有延伸：沒有罩的範圍（＝塑膠窗）、A_rad＝A_win', W0.radome === null && W0.A_rad === W0.A_win && W0.radExt.x === 0 && W0.radExt.y === 0);
  const W1 = F.layout(P({ fr2_rad_ext_x: 10, fr2_rad_ext_y: 12 }), T), w = W1.win, r = W1.radome;
  ok('延伸 X 10（左右各）、Y 12（上下各）：罩＝塑膠窗外框往上下 12、左右 10（夾在外殼裡）', r && near(r.x0, Math.max(0, w.x0 - 12)) && near(r.x1, Math.min(W1.L, w.x1 + 12)) && near(r.z0, Math.max(0, w.z0 - 10)) && near(r.z1, Math.min(W1.W, w.z1 + 10)), { r, w });
  ok('A_rad＝罩的面積、比塑膠窗大', near(W1.A_rad, (r.x1 - r.x0) * (r.z1 - r.z0)) && W1.A_rad > W1.A_win, { A_rad: W1.A_rad, A_win: W1.A_win });
  const zIn = (w.z0 + w.z1) / 2, xOut = w.x1 + 6;
  ok('capAt：罩蓋住、窗外的那一段 → −1（不長鰭片）；沒有延伸時那一點有鰭片', F.capAt(W1, xOut, zIn) === -1 && F.capAt(W0, xOut, zIn) !== -1, [F.capAt(W1, xOut, zIn), F.capAt(W0, xOut, zIn)]);
  const xFar = r.x1 + 5;
  ok('capAt：罩外面跟沒有延伸一樣', xFar < W1.L ? F.capAt(W1, xFar, zIn) === F.capAt(W0, xFar, zIn) : true);
  const zs = F.finCenters(W1.W, 40, 1.2, 9), c0 = F.frontCaps(W0, zs), c1 = F.frontCaps(W1, zs);
  ok('前蓋鰭片取樣：罩蓋住的地方不算（取樣點變少）', c1.nSamp < c0.nSamp, [c0.nSamp, c1.nSamp]);
  ok('離天線 6 < 前蓋外表面 19：罩延伸出去會碰到前蓋 → 提醒；沒有裙邊', W1.radLow && W1.warn.some(t => /天線罩離天線/.test(t)) && W1.radSkirtH === 0 && W1.radSkirtA === 0, W1.warn);
  const W2 = F.layout(P({ fr2_rad_ext_x: 10, fr2_rad_ext_y: 12, fr2_rad_gap: 24 }), T), r2 = W2.radome;
  ok('離天線 24：裙邊高＝24＋罩厚 2.5 − 前蓋外表面 19＝7.5、四面裙邊面積＝周長 × 7.5、不提醒', !W2.radLow && near(W2.radSkirtH, 7.5) && near(W2.radSkirtA, 2 * ((r2.x1 - r2.x0) + (r2.z1 - r2.z0)) * 7.5) && !W2.warn.some(t => /天線罩離天線/.test(t)), { h: W2.radSkirtH, A: W2.radSkirtA });
  const W3 = F.layout(P({ fr2_rad_gap: 24 }), T);
  ok('沒有延伸、離天線 24：裙邊照塑膠窗外框（重量要算）', W3.radome === null && near(W3.radSkirtH, 7.5) && W3.radSkirtA > 0);
  const Wp = F.layout(P({ fr2_arch: 'single-stack', fr2_rad_ext_x: 10, fr2_rad_ext_y: 12 }), T);
  ok('整片塑膠罩（單面）：沒有延伸可言（整個前面就是罩）', Wp.radome === null && near(Wp.A_rad, Wp.L * Wp.W) && Wp.radSkirtA === 0);
}

console.log('\n[T] 實際長得出來的片數（整片落在禁長區域／塑膠窗裡的不算；使用者 2026-12：3D 的片數跟計算對不上）');
{
  const zs = F.finCenters(400, 20, 1.2, 18);
  const k0 = F.koFinLen([], 300, 400, zs, 0);
  ok('沒有禁長區域 → 實際片數＝片數', k0.real === 20 && k0.per === null, k0.real);
  const k1 = F.koFinLen([{ at: 'right', d: 150 }], 300, 400, zs, 0);
  const inZone = zs.filter(z => z > 400 - 150).length;
  ok('右邊 150 mm 全長擋掉 → 實際片數＝20 − 落在裡面的片數（' + inZone + '）、有效長度＝實際片數 × L', k1.real === 20 - inZone && inZone > 0 && near(k1.sum, k1.real * 300, 1e-9), { real: k1.real, inZone, sum: k1.sum });
  const k2 = F.koFinLen([{ at: 'bottom', d: 40 }], 300, 400, zs, 0);
  ok('底部 40 mm（只擋一段長度）→ 每片都還在，實際片數不變', k2.real === 20 && near(k2.sum, 20 * 260, 1e-9), k2.real);
  const L = F.layout(P({ fr2_ant_W: 60 }), T), zf = F.finCenters(L.W, 30, 1.2, 12);
  const c0 = F.frontCaps(L, zf), c1 = F.frontCaps(L, zf, (x, z) => z > L.W / 2);
  const winOnly = zf.filter(z => { for (let x = 1; x < L.L; x += 2) if (F.capAt(L, x, z) > 0.05) return false; return true; }).length;
  ok('前蓋：整片都在塑膠窗裡的那幾片不算（' + winOnly + ' 片）', c0.nFin === zf.length - winOnly, { nFin: c0.nFin, n: zf.length, winOnly });
  ok('前蓋：右半邊全部是禁長區域 → 實際片數只剩左半邊的', c1.nFin === zf.filter(z => z <= L.W / 2).filter(z => { for (let x = 1; x < L.L; x += 2) if (F.capAt(L, x, z) > 0.05) return true; return false; }).length && c1.nFin < c0.nFin, { c0: c0.nFin, c1: c1.nFin });
}

console.log('\n[U] 殼體與基準點：後腔＝基座→後殼開口、前腔＝前蓋開口→前蓋內面（殼體尺寸）；板子照離基座高度擺（使用者定義 2026-12）');
{
  const Q = o => P(Object.assign({ fr2_cav_r: 15, fr2_cav_f: 14, fr2_base_h: 0 }, o));
  const L0 = F.layout(Q(), T);
  ok('RF 在上、離基座 0：Digital 背面貼基座、RF 背面離基座 12（連接器 10 ＋ 板厚 2）、天線面 14', !L0.err.length && L0.baseH === 0 && near(L0.ys.dg[0], L0.ys.rearIn) && near(L0.rfUp, 12) && near(-L0.ys.rearIn, 14), { err: L0.err, ys: L0.ys });
  ok('後殼開口＝基座 ＋ 後腔 15、前蓋內面＝開口 ＋ 前腔 14 → 天線面到前蓋內面（推導）＝ 15 ＋ 14 − 14＝15', near(L0.ys.rim - L0.ys.rearIn, 15) && near(L0.ys.frontIn - L0.ys.rim, 14) && near(L0.cavF, 15) && near(L0.h0, 15 + 4), { ys: L0.ys, cavF: L0.cavF });
  const L5 = F.layout(Q({ fr2_base_h: 5 }), T);
  ok('離基座 5：板子全部往上 5（RF 背面離基座 17）、殼體不動（開口、前蓋內面離基座照舊）→ 天線面到前蓋內面少 5', near(L5.rfUp, 17) && near(L5.ys.rim - L5.ys.rearIn, 15) && near(L5.ys.frontIn - L5.ys.rearIn, 29) && near(L5.cavF, 10), { ys: L5.ys, cavF: L5.cavF });
  ok('離基座 5：前蓋外表面離天線面近了 → 塑膠窗跟著變（掃描範圍從前蓋外表面那一層算）', near(L5.h0, L0.h0 - 5) && L5.A_win <= L0.A_win + 1e-6, { a: L5.A_win, b: L0.A_win });
  ok('殼體放不下：離基座 16 → RF 天線面離基座 30 ＞ 後腔 15 ＋ 前腔 14 ＝ 29 → err（後腔那一格）', F.layout(Q({ fr2_base_h: 16 }), T).err.some(x => x.key === 'fr2_cav_r' && /RF 天線面離下蓋內壁 30/.test(x.why) && /29/.test(x.why)));
  ok('lowDepth：RF 在上＝連接器＋板厚（PWR 比較厚就用 PWR 的、合板不看 PWR）', near(F.lowDepth(Q(), T), 12) && near(F.lowDepth(Q(), { rf: 2, dg: 2, pw: 3 }), 13) && near(F.lowDepth(Q({ fr2_pw_mode: 'merged' }), { rf: 2, dg: 2, pw: 3 }), 12));
  ok('lowDepth：Digital 在上＝0（RF 最底下）、平對接背面對齊＝0、天線面對齊＝最厚那片比 RF 厚多少', near(F.lowDepth(Q({ fr2_arch: 'dual-stack-dg' }), T), 0) && near(F.lowDepth(Q({ fr2_arch: 'dual-flat', fr2_flat_face: 'rear' }), { rf: 2, dg: 2.4 }), 0) &&
     near(F.lowDepth(Q({ fr2_arch: 'dual-flat', fr2_flat_face: 'front' }), { rf: 2, dg: 2.4, pw: 1.6 }), 0.4));
  const LD = F.layout(Q({ fr2_arch: 'dual-stack-dg', fr2_ant_W: 60, fr2_cav_r: 5, fr2_cav_f: 20 }), T);
  ok('Digital 在上、離基座 0：RF 背面貼基座、Digital 在天線面往上 10；前蓋內面離基座 25 → 放得下', !LD.err.length && near(LD.ys.rf[0], LD.ys.rearIn) && near(LD.ys.dg[0], 10), LD.err);
  ok('離基座 < 0 → err fr2_base_h', F.layout(Q({ fr2_base_h: -1 }), T).err.some(x => x.key === 'fr2_base_h' && /≥ 0/.test(x.why)));
  // 整片塑膠罩：前面那一件是天線罩，罩內面＝開口 ＋ 前腔（罩的腔）→ 離天線是推導值
  const SP = F.layout(Q({ fr2_arch: 'single-stack', fr2_cav_r: 15, fr2_cav_f: 6, fr2_rad_gap: 99 }), T);
  ok('整片塑膠罩：離天線＝推導（開口 15 ＋ 罩的腔 6 − 天線面 14 ＝ 7），不看 fr2_rad_gap', !SP.err.length && near(SP.radGap, 7) && near(SP.cavF, 7), { err: SP.err, radGap: SP.radGap });
  // 舊參數換算：後腔（基座 → RF 背面）25、前腔（天線面 → 前蓋內面）15 → 離基座 13、後腔 27（開口在天線面那一層）、前腔 15：幾何一樣
  const old = F.layout(P(), T), mg = F.migrateStack(P(), T), conv = F.layout(P(mg), T);
  ok('migrateStack：離基座＝25 − 12＝13、後腔＝25 ＋ RF 板厚 2＝27、前腔照舊 15', near(mg.fr2_base_h, 13) && near(mg.fr2_cav_r, 27) && near(mg.fr2_cav_f, 15), mg);
  ok('舊參數（沒有離基座高度）layout 自己換算：ys、外殼、連接器、前蓋外表面跟換算後一樣、跟原本的定義一樣（RF 背面離基座 25、天線面到前蓋內面 15）',
     old.legacyStack && !conv.legacyStack && JSON.stringify(conv.ys) === JSON.stringify(old.ys) && conv.L === old.L && conv.W === old.W && JSON.stringify(conv.conn) === JSON.stringify(old.conn) &&
     near(old.rfUp, 25) && near(old.cavF, 15) && near(conv.h0, old.h0), { a: conv.ys, b: old.ys });
  ok('舊參數・整片塑膠罩：前腔換成舊的離天線（罩內面位置不變）', near(F.migrateStack(P({ fr2_arch: 'single-stack', fr2_rad_gap: 6 }), T).fr2_cav_f, 6));
  // 平對接・背面對齊：連接器在背面往外凸 → 低過基座也不擋計算（3D 在基座挖凹槽讓開）
  const Fl = Object.assign({}, BASE, { fr2_rf_L: 353, fr2_rf_W: 161, fr2_dg_L: 384, fr2_dg_W: 204.5, fr2_pw_L: 34, fr2_pw_W: 148, fr2_pw_mode: 'beside', fr2_pw_edge: 'start', fr2_pw_off: 0,
    fr2_b2b: 7.3, fr2_ant_L: 100, fr2_ant_W: 100, fr2_arch: 'dual-flat', fr2_flat_face: 'rear', fr2_dg_x: 0, fr2_dg_z: -206.5, fr2_pw_by: 'bottom', fr2_pw_gap: 2, fr2_cav_r: 15, fr2_cav_f: 14, fr2_base_h: 0 });
  const FB = F.layout(Fl, { rf: 2, dg: 2.4, pw: 1.6 });
  ok('平對接・背面對齊、離基座 0：連接器（往後凸 7.3）低過基座也不擋計算', !FB.err.length && FB.conn.y0 < FB.ys.rearIn, { err: FB.err, conn: FB.conn, rearIn: FB.ys.rearIn });
}

console.log('\n' + (fail ? '❌' : '✅') + ' fr2Calc：' + pass + ' 通過，' + fail + ' 失敗');
process.exit(fail ? 1 : 0);
