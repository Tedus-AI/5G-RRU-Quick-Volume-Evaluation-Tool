/* fr2Calc.js — FR2（毫米波）疊板＋雙面散熱的幾何核心（純函式，畫面、計算與測試共用）
 *
 * FR2 的整機跟 FR1 完全不同：沒有腔體濾波器；RF 板與 Digital 板拆開、用板對板連接器接起來（上下疊板，
 * 兩片只在連接器附近重疊）；PWR 是另一片小板。兩面散熱：
 *   前蓋＝上蓋（天線面那一側）：天線陣列前方、掃描角範圍內不可以有金屬 → 那一塊是塑膠天線罩（塑膠窗），
 *         窗旁邊的鰭片照掃描角自動斜切（高度上限＝離陣列的距離 ÷ tan(掃描角)），斜切後的面積照樣算進去。
 *   後殼＝下方 heatsink（最大的那一件）：內部帶熱管把熱攤到整個後殼的鰭片 → 模型把後殼視為均溫（同 FR1 的單一散熱器）。
 *   兩面之間不互相傳熱（各自一顆散熱器）。
 *   每片板子的熱往哪一面（fr2_rf_sink／fr2_dg_sink／fr2_pw_sink，boardSink）由參數控制台設定，預設 RF → 後殼、
 *   Digital＋PWR → 前蓋（使用者的實際疊構，2026-12）；個別元件可以在 5G-RRU 的元件設定改走另一面（layout3d_fr2.sink）。
 *   哪一面有熱進來，那一面才長鰭片。
 *
 * 平面排列（使用者定義 2026-12：要「通吃」，不限於貼著 RF 板的某一邊）：Digital 板、PWR 板各自用座標擺 ——
 *   fr2_dg_x／fr2_dg_z、fr2_pw_x／fr2_pw_z＝那片板子的左下角離 RF 板左下角（從天線面看、I/O 端朝下）：x＝往上幾 mm、z＝往右幾 mm，
 *   負值＝往下／往左。參數控制台用「在 RF 板哪一邊＋重疊／間隔＋對齊哪一條邊＋偏移」來填（relPlace／relOf，跟座標一對一），
 *   PWR 也可以改成相對 Digital 板（貼著 Digital）；沒有座標的舊資料照舊的快速擺法（presetPos）算。
 *   板對板連接器在 RF 板跟 Digital 板重疊的那一條邊、RF 板的中線上（connector）。
 * 座標（mm）：x＝沿整機長度、0 在 I/O 端（吊掛時的下方）；z＝沿寬度、0 在左邊（從天線面看、I/O 端朝下）；
 *   y＝厚度方向、0 在 RF 板的天線面（天線陣列所在的平面），往前蓋（天線面）為正。
 * 疊構（由下往上＝由後往前；使用者的實際疊構，2026-12）：
 *   後鰭片 → 後殼基板 t_base → 後殼的腔（Digital 板與 PWR 板在這一層、同一水平：板子正面在 RF 板背面往下 b2b 處）
 *   → RF 板 t_rf（跟 Digital 板重疊的那一段有板對板連接器，高度＝fr2_b2b）→ [y=0 天線面] → 前蓋的腔
 *   → 前蓋 fc_t（外表面 h0 ＝ 天線面到前蓋內面 cavF ＋ fc_t）→ 前鰭片；塑膠窗：天線罩內面在 y = rad_gap、厚 rad_t。
 * 殼體與基準點（使用者定義 2026-12）：殼體尺寸跟板子擺多高無關 ——
 *   後腔深度 fr2_cav_r＝後殼基座內面 → 後殼開口（跟前蓋合起來的那一面）、前腔深度 fr2_cav_f＝前蓋開口 → 前蓋內面
 *   （整片塑膠罩：天線罩開口 → 罩內面）；板子：後殼基座內面＝基準 0，最底下那片板子的背面離基座 fr2_base_h（離基座高度，預設 0＝貼基座），
 *   其他板子照疊構跟著連動（lowDepth＝最底下那片板子的背面在 RF 背面往下多少）。天線面到前蓋內面（cavF，掃描角、塑膠窗都用它）是推導值；
 *   板子（含連接器）頂到前蓋內面 → 放不下（擋計算）。
 *   舊參數（沒有 fr2_base_h：後腔＝基座 → RF 背面、前腔＝天線面 → 前蓋內面）用 migrateStack 換算：開口放在天線面那一層 → 幾何一樣。
 * 掃描角：水平（方位）沿寬度 z、垂直（仰角）沿長度 x。陣列外一點離陣列 (dx, dz)，金屬可以到的高度
 *   y < max(dz / tan(θaz), dx / tan(θel))（θ ＝ 掃描角 ＋ 角度餘裕）；塑膠窗 ＝ 陣列四周各外擴 h0·tanθ。
 */
(function (root) {
  'use strict';

  var SIDES = ['left', 'right', 'top', 'bottom'];
  var SIDE_LABEL = { left: '左', right: '右', top: '上（遠離 I/O 端）', bottom: '下（I/O 端）' };
  var FH_MAX = 400;          // 前蓋鰭片高的搜尋上限（mm）；面積到這裡還不夠 → 做不出來
  var STEP = 1;              // 前蓋鰭片沿長度的取樣間距（mm）
  // 每片板子的熱往哪一面（板子的熱源朝向）：'front'＝前蓋（上蓋）、'rear'＝後殼（下方 heatsink）
  var SINKS = ['front', 'rear'];
  var BOARD_SINK_DEF = { rf: 'rear', dg: 'front', pw: 'front' };
  var BOARD_KEY = { rf: 'fr2_rf_sink', dg: 'fr2_dg_sink', pw: 'fr2_pw_sink' };
  function boardSink(p, b) { if (coolOf(p) === 'single') return 'rear'; var v = p && p[BOARD_KEY[b]]; return SINKS.indexOf(v) >= 0 ? v : BOARD_SINK_DEF[b]; }   // 單面散熱：全部往後殼
  var CAT_BOARD = { rf: 'rf', digital: 'dg', pwr: 'pw' };
  /* 元件在哪一片板子：分類 → rf／dg／pw；PWR 跟 Digital 合板（fr2_pw_mode＝'merged'）→ PWR 的元件在 Digital 板上 */
  function boardOfCat(cat, p) { var b = CAT_BOARD[String(cat || '').toLowerCase()] || 'rf'; return b === 'pw' && p && pwMode(p) === 'merged' ? 'dg' : b; }
  // 整機架構（使用者定義 2026-12）：fr2_arch＝雙面／單面散熱 × 疊板／平對接，四種：
  //   'dual-stack'（預設）＝前蓋＋後殼兩面散熱、Digital 在 RF 板底下（重疊的那一段有板對板連接器）；
  //   'dual-flat'＝兩面散熱、RF 跟 Digital 同一層並排（平對接：不重疊，fr2_flat_face 那一面對齊、板厚不同時另一面不齊、中間用連接器跨過去）；
  //   'single-stack'／'single-flat'＝單面散熱：三片板子的熱全部往後殼（下方 heatsink），前蓋不散熱（不長鰭片、沒有凸台）；
  //     前蓋是整片塑膠天線罩（fr2_front_mat 'plastic'，預設）或金屬蓋＋天線前方塑膠窗（'metal'）。
  //   單面只有後殼：天線面（前）要給天線用，熱不能從前面出去。沒有這個 key（舊資料）＝'dual-stack'
  //   疊板再分誰在上（使用者定義 2026-12）：'…-stack'＝RF 在上（Digital 在 RF 板底下，原本的）；'…-stack-dg'＝Digital 在上
  //   （Digital／PWR 在 RF 天線面前面的前腔裡，離天線面「連接器高度」；不可以蓋到天線陣列）
  var ARCHS = ['dual-stack', 'dual-stack-dg', 'dual-flat', 'single-stack', 'single-stack-dg', 'single-flat'];
  var STACKS = ['stack', 'flat'], FACES = ['rear', 'front'], FACE_LABEL = { rear: '後殼那一面（RF 背面）', front: '天線面' };
  function archOf(p) { return ARCHS.indexOf(p && p.fr2_arch) >= 0 ? p.fr2_arch : 'dual-stack'; }
  function stackOf(p) { return /flat$/.test(archOf(p)) ? 'flat' : 'stack'; }
  function coolOf(p) { return /^single/.test(archOf(p)) ? 'single' : 'dual'; }
  /* 疊板時誰在上（靠前蓋）：'rf'（預設）／'dg'；平對接沒有上下 → 'rf' */
  function stackTop(p) { return /-stack-dg$/.test(archOf(p)) ? 'dg' : 'rf'; }
  /* 前蓋材質：雙面一律金屬（前蓋要散熱）；單面預設整片塑膠天線罩，fr2_front_mat＝'metal' 才是金屬蓋＋塑膠窗 */
  function frontMat(p) { return coolOf(p) === 'single' && !(p && p.fr2_front_mat === 'metal') ? 'plastic' : 'metal'; }
  function flatFace(p) { return FACES.indexOf(p && p.fr2_flat_face) >= 0 ? p.fr2_flat_face : 'rear'; }
  // PWR 板怎麼擺（使用者定義 2026-12）：'beside'＝另一片、貼著 Digital 板的一邊、有一邊對齊（兩片都有 I/O → 通常 I/O 端對齊；偏移給例外）；
  // 'free'＝另一片、相對 RF 板定位（存的是左下角離 RF 板左下角的座標）；'merged'＝跟 Digital 合板（沒有 PWR 板，PWR 的元件在 Digital 板上）。
  // 沒有這個 key（舊資料）＝自由座標（位置由舊的快速擺法算）
  var PW_MODES = ['beside', 'free', 'merged'], EDGES = ['start', 'center', 'end'];
  function pwMode(p) { return PW_MODES.indexOf(p && p.fr2_pw_mode) >= 0 ? p.fr2_pw_mode : 'free'; }
  /* PWR 板貼在 Digital 板的 by 那一邊、間隔 gap；沿那一邊 edge 對齊（start＝下緣／左緣、end＝上緣／右緣、center＝置中），
     再偏移 off（往上／往右為正）。回傳 PWR 板的矩形（座標跟 Digital 同一套）＝ relPlace(Digital, …, 伸進 −gap) */
  function besideRect(dg, L2, W2, by, gap, edge, off) { return relPlace(dg, L2, W2, by, -gap, edge, off); }
  /* 相對定位（使用者定義 2026-12：參數控制台的位置只留一組欄位、改了就生效；PWR 也可以相對 RF 板定位）：
     一片板子（長 L、寬 W）相對參考板 ref 的說法 ⇄ 矩形。
       side ＝ 在 ref 的哪一邊（left／right／top＝上方、遠離 I/O 端／bottom＝下方、I/O 端）；
       ov   ＝ 伸進 ref 範圍多少（垂直於那一邊量；負＝跟 ref 之間空出 −ov 的間隔）；
       align＝ 沿那一邊哪一條邊對齊 ref 的同一條邊：'start'＝下緣（I/O 端）／左緣、'end'＝上緣／右緣、'center'＝中線；
       off  ＝ 對齊之後再移多少（往上／往右為正）。
     任何位置都說得出來（四個值跟左下角座標一對一）；relOf 是反過來算 */
  function relPlace(ref, L, W, side, ov, align, off) {
    var al = function (a0, a1, len) { return (align === 'end' ? a1 - len : align === 'center' ? (a0 + a1 - len) / 2 : a0) + (off || 0); };
    if (side === 'left' || side === 'right') { var x0 = al(ref.x0, ref.x1, L), z0 = side === 'left' ? ref.z0 + ov - W : ref.z1 - ov; return rect(x0, x0 + L, z0, z0 + W); }
    var z1 = al(ref.z0, ref.z1, W), xb = side === 'bottom' ? ref.x0 + ov - L : ref.x1 - ov; return rect(xb, xb + L, z1, z1 + W);
  }
  function relOf(ref, r, side, align) {
    var lr = side === 'left' || side === 'right';
    var ov = side === 'left' ? r.z1 - ref.z0 : side === 'right' ? ref.z1 - r.z0 : side === 'bottom' ? r.x1 - ref.x0 : ref.x1 - r.x0;
    var a0 = lr ? ref.x0 : ref.z0, a1 = lr ? ref.x1 : ref.z1, len = lr ? r.x1 - r.x0 : r.z1 - r.z0, v = lr ? r.x0 : r.z0;
    var base = align === 'end' ? a1 - len : align === 'center' ? (a0 + a1 - len) / 2 : a0;
    return { ov: round(ov, 3), off: round(v - base, 3) };
  }
  /* 用哪一邊來說：目前選的那一邊板子本來就有伸出去 → 照舊（使用者選的說法不亂改）；沒有 → 伸出最多的那一邊；整片在 ref 範圍裡 → 照舊 */
  function relSide(ref, r, cur) {
    var out = { left: ref.z0 - r.z0, right: r.z1 - ref.z1, bottom: ref.x0 - r.x0, top: r.x1 - ref.x1 };
    var ok = SIDES.indexOf(cur) >= 0;
    if (ok && out[cur] > 1e-6) return cur;
    var best = ok ? cur : 'left', m = 1e-6;
    SIDES.forEach(function (s) { if (out[s] > m) { m = out[s]; best = s; } });
    return best;
  }
  /* 沿 side 那一邊，r 跟 ref 剛好對齊的是哪一條邊（沒有 → null；兩條都齊時先認 start） */
  function relAlign(ref, r, side) {
    var lr = side === 'left' || side === 'right', e = function (u, v) { return Math.abs(u - v) < 0.05; };
    var a0 = lr ? r.x0 : r.z0, a1 = lr ? r.x1 : r.z1, b0 = lr ? ref.x0 : ref.z0, b1 = lr ? ref.x1 : ref.z1;
    return e(a0, b0) ? 'start' : e(a1, b1) ? 'end' : e(a0 + a1, b0 + b1) ? 'center' : null;
  }

  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : NaN; }
  /* 基準點：最底下那片板子的背面在 RF 板背面往下多少（mm，≥ 0）。t＝{ rf, dg, pw }（沒有的 → 照 RF 板厚） */
  function lowDepth(p, t) {
    var tRf = num(t && t.rf), tDg = num(t && t.dg), tPw = num(t && t.pw), merged = pwMode(p) === 'merged';
    if (!(tDg > 0)) tDg = tRf; if (!(tPw > 0)) tPw = tRf;
    var tLow = merged ? tDg : Math.max(tDg, tPw);
    if (stackOf(p) === 'flat') return flatFace(p) === 'front' ? Math.max(0, tLow - tRf) : 0;
    if (stackTop(p) === 'dg') return 0;
    var b2b = num(p && p.fr2_b2b);
    return (b2b > 0 ? b2b : 0) + tLow;
  }
  /* 舊參數換算（沒有 fr2_base_h 的專案）：舊的後腔＝基座 → RF 背面、舊的前腔＝天線面 → 前蓋內面（整片塑膠罩＝離天線 rad_gap）。
     新的：離基座高度＝舊後腔 − lowDepth（負的＝原本就放不下）、後殼開口放在 RF 天線面那一層 → 後腔＝舊後腔 ＋ RF 板厚、前腔＝舊前腔（或離天線）。
     板子、前蓋內面、整機高都跟原本一樣 */
  function migrateStack(p, t) {
    var cR = num(p && p.fr2_cav_r), tRf = num(t && t.rf);
    return { fr2_base_h: cR - lowDepth(p, t), fr2_cav_r: cR + tRf, fr2_cav_f: frontMat(p) === 'plastic' ? num(p && p.fr2_rad_gap) : num(p && p.fr2_cav_f) };
  }
  function rect(x0, x1, z0, z1) { return { x0: x0, x1: x1, z0: z0, z1: z1 }; }
  function area(r) { return r ? Math.max(0, r.x1 - r.x0) * Math.max(0, r.z1 - r.z0) : 0; }
  function shift(r, dx, dz) { return rect(r.x0 + dx, r.x1 + dx, r.z0 + dz, r.z1 + dz); }
  function inter(a, b) {
    var r = rect(Math.max(a.x0, b.x0), Math.min(a.x1, b.x1), Math.max(a.z0, b.z0), Math.min(a.z1, b.z1));
    return (r.x1 > r.x0 && r.z1 > r.z0) ? r : null;
  }
  function expand(r, ex, ez) { return rect(r.x0 - ex, r.x1 + ex, r.z0 - ez, r.z1 + ez); }
  function inside(a, b, tol) {   // a 整個在 b 裡面
    tol = tol || 1e-6;
    return a.x0 >= b.x0 - tol && a.x1 <= b.x1 + tol && a.z0 >= b.z0 - tol && a.z1 <= b.z1 + tol;
  }
  /* 幾塊矩形（塑膠窗＝天線禁置區的方框＋穿過它的掃描範圍）：外框、合起來的面積、點在不在裡面、合起來的輪廓 */
  function bbox(rs) {
    rs = (rs || []).filter(Boolean); if (!rs.length) return null;
    return rect(Math.min.apply(null, rs.map(function (r) { return r.x0; })), Math.max.apply(null, rs.map(function (r) { return r.x1; })),
      Math.min.apply(null, rs.map(function (r) { return r.z0; })), Math.max.apply(null, rs.map(function (r) { return r.z1; })));
  }
  function inRects(rs, x, z) {
    for (var i = 0; i < (rs || []).length; i++) { var r = rs[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true; }
    return false;
  }
  /* 拿掉被別塊整個包住的（只剩真的有貢獻的那幾塊；方框就夠的時候只剩方框一塊） */
  function tidyRects(rs) {
    rs = (rs || []).filter(function (r) { return r && r.x1 > r.x0 && r.z1 > r.z0; });
    return rs.filter(function (r, i) { return !rs.some(function (q, j) { return j !== i && inside(r, q, 1e-9) && (!inside(q, r, 1e-9) || j < i); }); });
  }
  function cuts(rs, k0, k1) {
    var v = []; rs.forEach(function (r) { v.push(r[k0], r[k1]); });
    v.sort(function (a, b) { return a - b; });
    return v.filter(function (q, i) { return !i || q - v[i - 1] > 1e-9; });
  }
  function unionArea(rs) {
    rs = (rs || []).filter(Boolean); if (!rs.length) return 0;
    var xs = cuts(rs, 'x0', 'x1'), zs = cuts(rs, 'z0', 'z1'), a = 0;
    for (var i = 0; i + 1 < xs.length; i++) for (var j = 0; j + 1 < zs.length; j++)
      if (inRects(rs, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)) a += (xs[i + 1] - xs[i]) * (zs[j + 1] - zs[j]);
    return a;
  }
  /* 合起來的輪廓（點列 [[x, z], …]，沿 x→z 逆時針）：連成一塊、沒有洞才回傳，否則 null（呼叫端改用外框）。給 3D 挖前蓋的開口 */
  function unionLoop(rs) {
    rs = tidyRects(rs); if (!rs.length) return null;
    if (rs.length === 1) { var r = rs[0]; return [[r.x0, r.z0], [r.x1, r.z0], [r.x1, r.z1], [r.x0, r.z1]]; }
    var xs = cuts(rs, 'x0', 'x1'), zs = cuts(rs, 'z0', 'z1'), nx = xs.length - 1, nz = zs.length - 1, cell = [], i, j;
    for (i = 0; i < nx; i++) { cell.push([]); for (j = 0; j < nz; j++) cell[i].push(inRects(rs, (xs[i] + xs[i + 1]) / 2, (zs[j] + zs[j + 1]) / 2)); }
    var on = function (a, b) { return a >= 0 && b >= 0 && a < nx && b < nz && cell[a][b]; }, nxt = {}, cnt = 0, key = function (a, b) { return a + ',' + b; };
    var add = function (a0, b0, a1, b1) { var k = key(a0, b0); if (nxt[k]) nxt[k].push([a1, b1]); else nxt[k] = [[a1, b1]]; cnt++; };
    for (i = 0; i < nx; i++) for (j = 0; j < nz; j++) {
      if (!cell[i][j]) continue;
      if (!on(i, j - 1)) add(i, j, i + 1, j);
      if (!on(i + 1, j)) add(i + 1, j, i + 1, j + 1);
      if (!on(i, j + 1)) add(i + 1, j + 1, i, j + 1);
      if (!on(i - 1, j)) add(i, j + 1, i, j);
    }
    if (Object.keys(nxt).some(function (k) { return nxt[k].length > 1; })) return null;   // 只在角上碰到：不處理
    var k0 = Object.keys(nxt)[0], p = k0.split(',').map(Number), pts = [], used = 0;
    do { pts.push(p); var q = nxt[key(p[0], p[1])]; if (!q) return null; p = q[0]; used++; } while (key(p[0], p[1]) !== k0 && used <= cnt);
    if (used !== cnt) return null;                     // 不只一圈（分開的幾塊或有洞）
    var out = pts.filter(function (c, n) {             // 同一直線上的點拿掉
      var a = pts[(n + pts.length - 1) % pts.length], b = pts[(n + 1) % pts.length];
      return !((a[0] === c[0] && c[0] === b[0]) || (a[1] === c[1] && c[1] === b[1]));
    });
    return out.map(function (c) { return [xs[c[0]], zs[c[1]]]; });
  }

  /* 一片板子放在 RF 板的哪一邊（RF 板 = [0,Lrf]×[0,Wrf]）。
     ov＝跟 RF 板重疊多少（垂直於那一邊的方向；PWR 板＝0，邊貼邊）；
     align＝沿那一邊怎麼對齊：'center'、'start'（x=0 的 I/O 端或 z=0 的左邊）、'end' */
  function placeBoard(Lrf, Wrf, side, L2, W2, ov, align) { return relPlace(rect(0, Lrf, 0, Wrf), L2, W2, side, ov, align, 0); }
  function opposite(s) { return { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[s]; }
  /* PWR 板沿邊怎麼對齊（自動）：Digital 在相鄰（垂直）的那一邊 → 靠 Digital 那一端（PWR 多半就近供電給 Digital）；
     Digital 在對面 → 置中 */
  function pwrAlign(pwSide, dgSide) {
    if (dgSide === opposite(pwSide) || dgSide === pwSide) return 'center';
    if (pwSide === 'left' || pwSide === 'right') return dgSide === 'bottom' ? 'start' : 'end';
    return dgSide === 'left' ? 'start' : 'end';
  }
  var ALIGNS = ['center', 'start', 'end'];
  /* 舊資料（沒有座標）的擺法：Digital 往 RF 板的哪一邊伸出（fr2_dg_side）＋重疊（fr2_ov）＋沿邊怎麼對齊（fr2_dg_align，預設置中）；
     PWR 貼著 RF 板的哪一邊（fr2_pw_side，邊貼邊）＋沿邊怎麼對齊（fr2_pw_align；'auto'／沒填＝pwrAlign）。疊板（舊資料只有疊板）。
     載入舊專案時算一次、轉成座標（PWR＝自由座標）→ 結果跟原本一樣。
     回傳 { dg:{x, z}, pw:{x, z}（左下角，相對 RF 板左下角）, dgAlign, pwAlign, err:[{key, why}] }；尺寸沒填完 → dg／pw 是 null */
  function presetPos(p) {
    var err = [], g = function (k) { return num(p[k]); };
    var Lrf = g('fr2_rf_L'), Wrf = g('fr2_rf_W'), Ldg = g('fr2_dg_L'), Wdg = g('fr2_dg_W'), Lpw = g('fr2_pw_L'), Wpw = g('fr2_pw_W');
    var ov = g('fr2_ov'), dgSide = String(p.fr2_dg_side || ''), pwSide = String(p.fr2_pw_side || '');
    var out = { err: err, dg: null, pw: null };
    if (SIDES.indexOf(dgSide) < 0) err.push({ key: 'fr2_dg_side', why: '請選 Digital 板往 RF 板的哪一邊伸出' });
    if (SIDES.indexOf(pwSide) < 0) err.push({ key: 'fr2_pw_side', why: '請選 PWR 板貼在 RF 板的哪一邊' });
    if (!err.length && dgSide === pwSide) err.push({ key: 'fr2_pw_side', why: 'PWR 板跟 Digital 板放在同一邊（會疊在一起），請換一邊' });
    if (!(ov >= 0)) err.push({ key: 'fr2_ov', why: '須 ≥ 0' });
    if ([Lrf, Wrf, Ldg, Wdg, Lpw, Wpw].some(function (v) { return !(v > 0); }) || err.length) return out;
    var nDg = (dgSide === 'left' || dgSide === 'right') ? Wdg : Ldg;    // Digital 板垂直於連接邊的尺寸
    var nRf = (dgSide === 'left' || dgSide === 'right') ? Wrf : Lrf;
    if (ov >= nDg || ov >= nRf) { err.push({ key: 'fr2_ov', why: '重疊 ' + ov + ' mm 不可大於等於板子在那個方向的尺寸（Digital ' + nDg + '／RF ' + nRf + ' mm）' }); return out; }
    var dgAl = ALIGNS.indexOf(p.fr2_dg_align) >= 0 ? p.fr2_dg_align : 'center';
    var pwAl = ALIGNS.indexOf(p.fr2_pw_align) >= 0 ? p.fr2_pw_align : pwrAlign(pwSide, dgSide);
    var dg = placeBoard(Lrf, Wrf, dgSide, Ldg, Wdg, ov, dgAl), pw = placeBoard(Lrf, Wrf, pwSide, Lpw, Wpw, 0, pwAl);
    out.dg = { x: round(dg.x0, 3), z: round(dg.z0, 3) }; out.pw = { x: round(pw.x0, 3), z: round(pw.z0, 3) };
    out.dgAlign = dgAl; out.pwAlign = pwAl;
    return out;
  }

  /* 板對板連接器（RF ↔ Digital）：在 RF 板跟 Digital 板重疊的那一段，貼著「跟 Digital 重疊的那一條 RF 板邊」；
     沿那一條邊的位置＝RF 板的中線（使用者定義 2026-12：「connector 通常會在 RF 板的中線位置，選擇在和 Digital 重疊的那個邊」；
     中線不在重疊範圍裡 → 夾進重疊範圍）；橫跨方向在重疊那一條的正中間。好幾條邊都跟 Digital 重疊（Digital 跨過 RF 板的角）→
     取重疊「沿邊比較長」的那一條；Digital 整片在 RF 板底下（沒有碰到邊）→ 照重疊的長邊。
     大小只是示意（長＝重疊長的一半、最多 60 mm；寬＝重疊寬的 0.6、最多 8 mm），高度＝連接器高度（fr2_b2b，3D 與疊構）。
     回傳 rect＋{ edge:'left'|'right'|'top'|'bottom'|'', alongX（沿 x 長）, along, across（重疊那一條的長、寬）, onMid } 或 null（沒有重疊） */
  var CONN_LEN = 60, CONN_WID = 8;
  function connector(rf, dg) {
    var o = rf && dg ? inter(rf, dg) : null; if (!o) return null;
    var e = 1e-6, lx = o.x1 - o.x0, lz = o.z1 - o.z0, cand = [];
    if (dg.z0 < rf.z0 - e) cand.push({ edge: 'left', alongX: true });
    if (dg.z1 > rf.z1 + e) cand.push({ edge: 'right', alongX: true });
    if (dg.x0 < rf.x0 - e) cand.push({ edge: 'bottom', alongX: false });
    if (dg.x1 > rf.x1 + e) cand.push({ edge: 'top', alongX: false });
    cand.sort(function (a, b) { return (b.alongX ? lx : lz) - (a.alongX ? lx : lz); });
    var c = cand[0] || { edge: '', alongX: lx >= lz };
    var along = c.alongX ? lx : lz, across = c.alongX ? lz : lx;
    var len = Math.min(along * 0.5, CONN_LEN), wid = Math.min(across * 0.6, CONN_WID);
    var mid = c.alongX ? (rf.x0 + rf.x1) / 2 : (rf.z0 + rf.z1) / 2, a0 = c.alongX ? o.x0 : o.z0, a1 = c.alongX ? o.x1 : o.z1;
    var ca = Math.min(Math.max(mid, a0 + len / 2), a1 - len / 2), cc = c.alongX ? (o.z0 + o.z1) / 2 : (o.x0 + o.x1) / 2;
    var r = c.alongX ? rect(ca - len / 2, ca + len / 2, cc - wid / 2, cc + wid / 2) : rect(cc - wid / 2, cc + wid / 2, ca - len / 2, ca + len / 2);
    r.edge = c.edge; r.alongX = c.alongX; r.along = along; r.across = across; r.onMid = Math.abs(ca - mid) < 0.01; r.ov = o;
    return r;
  }
  /* 平對接的連接器：RF 板跟 Digital 板相對的那一條 RF 板邊（兩片之間的縫），沿邊在 RF 板的中線上（夾進兩片共有的那一段），
     橫跨那一條縫、兩邊各吃進板子 CONN_BITE mm。回傳 rect＋{ edge, alongX, along（共有的那一段長）, gap（兩片間隔）, onMid, flat:true } 或 null */
  var CONN_BITE = 6, CONN_GAP_WARN = 20;
  function connectorFlat(rf, dg) {
    if (!rf || !dg || inter(rf, dg)) return null;
    var e = 1e-6, gx = Math.max(dg.x0 - rf.x1, rf.x0 - dg.x1), gz = Math.max(dg.z0 - rf.z1, rf.z0 - dg.z1), c;
    if (gz >= -e && gx < -e) c = { edge: dg.z0 >= rf.z1 - e ? 'right' : 'left', alongX: true, gap: Math.max(gz, 0), s0: Math.max(rf.x0, dg.x0), s1: Math.min(rf.x1, dg.x1) };
    else if (gx >= -e && gz < -e) c = { edge: dg.x0 >= rf.x1 - e ? 'top' : 'bottom', alongX: false, gap: Math.max(gx, 0), s0: Math.max(rf.z0, dg.z0), s1: Math.min(rf.z1, dg.z1) };
    else return null;
    var along = c.s1 - c.s0, len = Math.min(along * 0.5, CONN_LEN), mid = c.alongX ? (rf.x0 + rf.x1) / 2 : (rf.z0 + rf.z1) / 2;
    var ca = Math.min(Math.max(mid, c.s0 + len / 2), c.s1 - len / 2), b = CONN_BITE, a0, a1;
    if (c.edge === 'right') { a0 = rf.z1 - b; a1 = dg.z0 + b; } else if (c.edge === 'left') { a0 = dg.z1 - b; a1 = rf.z0 + b; }
    else if (c.edge === 'top') { a0 = rf.x1 - b; a1 = dg.x0 + b; } else { a0 = dg.x1 - b; a1 = rf.x0 + b; }
    var r = c.alongX ? rect(ca - len / 2, ca + len / 2, a0, a1) : rect(a0, a1, ca - len / 2, ca + len / 2);
    r.edge = c.edge; r.alongX = c.alongX; r.along = along; r.gap = c.gap; r.across = c.gap; r.onMid = Math.abs(ca - mid) < 0.01; r.flat = true;
    return r;
  }

  /* 整機排列＋疊構檢查。p＝參數（global_params 的 fr2_* 與 Top/Btm/Left/Right），t＝{rf, dg, pw}＝三片板厚。
     回傳 { err:[{key, why}], warn:[文字], rf, dg, pw（合板＝null）, arr, win, keep, conn, L, W, Lb, Wb, A_win, h0, tanAz, tanEl, sinks, ys,
            stack（'stack' 疊板／'flat' 平對接）, face（平對接時同一面的是哪一面）, pwMode, merged, pos, … }
     pos＝{ dg:{x, z}, pw:{x, z}|null }（板子左下角離 RF 板左下角）
     ys＝厚度方向的位置（y，見檔頭）：{ rf:[y0,y1], dg:[y0,y1], pw:[y0,y1]|null, rearIn（後殼基板內面＝基準 0）, frontIn（前蓋內面） }
     cavR＝後腔（推導）、baseH＝離基座高度、above(y)＝y 離基座多高
     err 有東西＝參數不合理（擋計算，同參數控制台的其他檢查）；warn＝只提醒。座標已換成外殼座標（含防水邊距）。 */
  function layout(p, t) {
    var err = [], warn = [];
    var legacyStack = !isFinite(num(p && p.fr2_base_h)) && isFinite(num(p && p.fr2_cav_r));   // 舊參數 → 換算成殼體＋離基座高度（幾何一樣）
    if (legacyStack) p = Object.assign({}, p, migrateStack(p, t));
    var g = function (k) { return num(p[k]); };
    var Lrf = g('fr2_rf_L'), Wrf = g('fr2_rf_W'), Ldg = g('fr2_dg_L'), Wdg = g('fr2_dg_W'), Lpw = g('fr2_pw_L'), Wpw = g('fr2_pw_W');
    var b2b = g('fr2_b2b'), cavR = g('fr2_cav_r'), cavFin = g('fr2_cav_f'), fcT = g('fr2_fc_t'), hB = g('fr2_base_h');   // 後腔／前腔＝殼體尺寸；hB＝最底下那片板子離基座
    var antL = g('fr2_ant_L'), antW = g('fr2_ant_W'), antDx = g('fr2_ant_dx') || 0, antDz = g('fr2_ant_dz') || 0;
    var az = g('fr2_scan_az'), el = g('fr2_scan_el'), mg = g('fr2_scan_mg') || 0;
    var radGap = g('fr2_rad_gap'), radT = g('fr2_rad_t');
    var top = g('Top') || 0, btm = g('Btm') || 0, left = g('Left') || 0, right = g('Right') || 0;
    var tRf = num(t && t.rf), tDg = num(t && t.dg), tPw = num(t && t.pw);
    if (!(tDg > 0)) tDg = tRf; if (!(tPw > 0)) tPw = tRf;
    if (!isFinite(hB)) hB = 0;
    var rfUp = lowDepth(p, t) + hB;                           // RF 板背面離基座
    var rimY = -(tRf + rfUp) + cavR, cavF = rimY + (cavFin >= 0 ? cavFin : 0);   // 後殼開口、前蓋內面（y：天線面＝0）→ 天線面到前蓋內面＝推導值
    var stack = stackOf(p), face = flatFace(p), flat = stack === 'flat', pm = pwMode(p), merged = pm === 'merged', upper = flat ? 'rf' : stackTop(p);
    var cool = coolOf(p), plasticFront = frontMat(p) === 'plastic';
    // 整片塑膠罩（單面散熱）：沒有金屬前蓋 → 前面那一件是天線罩：罩內面＝後殼開口＋前腔（罩的腔）→ 離天線（rad_gap）是推導值，前蓋厚＝罩厚
    if (plasticFront) { radGap = cavF; fcT = radT; }
    var sinks = { rf: boardSink(p, 'rf'), dg: boardSink(p, 'dg'), pw: merged ? boardSink(p, 'dg') : boardSink(p, 'pw') };
    var out = { err: err, warn: warn, sinks: sinks, arch: archOf(p), cool: cool, frontMat: plasticFront ? 'plastic' : 'metal', stack: stack, top: upper, face: face, pwMode: pm, merged: merged };
    var dims = [Lrf, Wrf, Ldg, Wdg, antL, antW].concat(merged ? [] : [Lpw, Wpw]);
    if (dims.some(function (v) { return !(v > 0); })) return out;   // 尺寸本身的檢查（> 0）由呼叫端做

    // 平面排列：Digital 照座標（沒有座標的舊資料 → 舊的快速擺法）；PWR 照它的擺法
    var legacy = null, legacyOf = function () { if (!legacy) { legacy = presetPos(p); legacy.err.forEach(function (e) { err.push(e); }); } return legacy; };
    var dgP = isFinite(g('fr2_dg_x')) && isFinite(g('fr2_dg_z')) ? { x: g('fr2_dg_x'), z: g('fr2_dg_z') } : legacyOf().dg;
    if (!dgP) return out;
    var rf = rect(0, Lrf, 0, Wrf), dg = rect(dgP.x, dgP.x + Ldg, dgP.z, dgP.z + Wdg), pw = null, pwKey = 'fr2_pw_x';
    if (pm === 'beside') {
      var by = String(p.fr2_pw_by || ''), gap = g('fr2_pw_gap'), off = g('fr2_pw_off') || 0, edge = EDGES.indexOf(p.fr2_pw_edge) >= 0 ? p.fr2_pw_edge : 'start';
      if (SIDES.indexOf(by) < 0) err.push({ key: 'fr2_pw_by', why: '請選 PWR 板在 Digital 板的哪一邊' });
      else if (!(gap >= 0)) err.push({ key: 'fr2_pw_gap', why: '須 ≥ 0' });
      else pw = besideRect(dg, Lpw, Wpw, by, gap, edge, off);
      pwKey = 'fr2_pw_off';
    } else if (pm === 'free') {
      var pwP = isFinite(g('fr2_pw_x')) && isFinite(g('fr2_pw_z')) ? { x: g('fr2_pw_x'), z: g('fr2_pw_z') } : legacyOf().pw;
      if (!(isFinite(g('fr2_pw_x')) && isFinite(g('fr2_pw_z')))) pwKey = 'fr2_pw_side';
      if (pwP) pw = rect(pwP.x, pwP.x + Lpw, pwP.z, pwP.z + Wpw);
    }
    if (err.length) return out;
    if (!merged && !pw) return out;
    out.pos = { dg: { x: dg.x0, z: dg.z0 }, pw: pw ? { x: pw.x0, z: pw.z0 } : null };
    var dp = pw && inter(pw, dg);   // Digital、PWR 板在同一水平 → 不可以重疊
    if (dp) err.push({ key: pwKey, why: 'PWR 板跟 Digital 板重疊 ' + round(dp.x1 - dp.x0, 1) + ' × ' + round(dp.z1 - dp.z0, 1) + ' mm（兩片在同一水平）：' +
      (pwKey === 'fr2_pw_side' ? '請換一邊或改板子尺寸' : '請改 PWR 或 Digital 板的位置') });
    if (flat) {   // 平對接：三片在同一層、不可以重疊
      var rd = inter(rf, dg);
      if (rd) err.push({ key: 'fr2_dg_x', why: '平對接：RF 板跟 Digital 板重疊 ' + round(rd.x1 - rd.x0, 1) + ' × ' + round(rd.z1 - rd.z0, 1) + ' mm（兩片在同一層、不可以重疊；要疊板請把「RF ↔ Digital」改成疊板）' });
      var rp = pw && inter(rf, pw);
      if (rp) err.push({ key: pwKey, why: '平對接：PWR 板跟 RF 板重疊 ' + round(rp.x1 - rp.x0, 1) + ' × ' + round(rp.z1 - rp.z0, 1) + ' mm（同一層、不可以重疊）' });
    }
    var cx = Lrf / 2 + antDx, cz = Wrf / 2 + antDz;
    var arr = rect(cx - antL / 2, cx + antL / 2, cz - antW / 2, cz + antW / 2);
    // 超出 RF 板：分開寫長度、寬度哪一個方向、超出多少、哪一緣（使用者回報：寬度超出卻寫「陣列長」）
    // 陣列本身就比 RF 板大（big）→ 移位置也放不下，要縮小陣列
    var oB = rf.x0 - arr.x0, oT = arr.x1 - rf.x1, oLf = rf.z0 - arr.z0, oR = arr.z1 - rf.z1, bigL = antL - Lrf, bigW = antW - Wrf;
    if (oB > 1e-6 || oT > 1e-6) err.push({ key: 'fr2_ant_L', dir: 'x', side: oT >= oB ? 'top' : 'bottom', over: round(Math.max(oB, oT), 2), big: bigL > 1e-6 ? round(bigL, 2) : 0,
      why: bigL > 1e-6 ? '天線陣列長 ' + round(antL, 1) + ' 比 RF 板長 ' + round(Lrf, 1) + ' 還大 ' + round(bigL, 1) + ' mm'
        : '天線陣列（含偏移）沿長度超出 RF 板' + (oT >= oB ? '上緣' : '下緣（I/O 端）') + ' ' + round(Math.max(oB, oT), 1) + ' mm' });
    if (oLf > 1e-6 || oR > 1e-6) err.push({ key: 'fr2_ant_W', dir: 'z', side: oR >= oLf ? 'right' : 'left', over: round(Math.max(oLf, oR), 2), big: bigW > 1e-6 ? round(bigW, 2) : 0,
      why: bigW > 1e-6 ? '天線陣列寬 ' + round(antW, 1) + ' 比 RF 板寬 ' + round(Wrf, 1) + ' 還大 ' + round(bigW, 1) + ' mm'
        : '天線陣列（含偏移）沿寬度超出 RF 板' + (oR >= oLf ? '右緣' : '左緣') + ' ' + round(Math.max(oLf, oR), 1) + ' mm' });
    out.raw = { rf: rf, dg: dg, pw: pw, arr: arr };   // 相對 RF 板的座標（有錯誤也照樣給：參數控制台的小圖要畫得出哪裡重疊）

    // 厚度方向（y）：RF 板天線面 y=0。疊板・RF 在上：Digital、PWR 板正面同一水平，在 RF 板背面往下「連接器高度」；
    // 疊板・Digital 在上：Digital、PWR 板背面同一水平，在 RF 天線面往上「連接器高度」（前腔裡）；
    // 平對接：三片同一層，「同一面」的那一面對齊（前＝天線面 y=0、後＝RF 背面 y=−tRF），板厚不同時另一面不齊
    var ysLow = function (tb) {
      if (!flat && upper === 'dg') return [b2b, b2b + tb];
      if (!flat) { var yl = -(tRf + b2b); return [yl - tb, yl]; }
      return face === 'front' ? [-tb, 0] : [-tRf, -tRf + tb];
    };
    var ys = { rf: [-tRf, 0], dg: ysLow(tDg), pw: merged ? null : ysLow(tPw), rearIn: -(tRf + rfUp), rim: rimY, frontIn: cavF };
    out.ys = ys; out.cavR = cavR; out.cavFin = cavFin; out.cavF = cavF; out.baseH = hB; out.rfUp = rfUp; out.lowDepth = rfUp - hB; out.legacyStack = legacyStack; out.radGap = radGap;
    if (!(b2b >= 0)) err.push({ key: 'fr2_b2b', why: '須 ≥ 0' });
    if (!(hB >= 0)) err.push({ key: 'fr2_base_h', why: legacyStack ? '舊的後腔深度 ' + round(cavR - tRf, 2) + ' mm 放不下最底下那片板子（要 ' + round(rfUp - hB, 2) + ' mm 以上）' : '須 ≥ 0（0＝最底下那片 PCB 貼下蓋內壁）' });
    if (!plasticFront && !(radGap >= 0)) err.push({ key: 'fr2_rad_gap', why: '須 ≥ 0' });
    // 殼體放不放得下板子：最上面的東西（RF 天線面、Digital 在上時的 Digital／PWR 板、天線面那一側的連接器）要低過前蓋內面（整片塑膠罩＝罩內面）
    if (cavR > 0 && cavFin >= 0 && hB >= 0) {
      var tops = [[0, 'RF 天線面']].concat(ys.dg ? [[ys.dg[1], 'Digital 板正面']] : [], ys.pw ? [[ys.pw[1], 'PWR 板正面']] : [], (!flat && upper === 'dg') || (flat && face === 'front') ? [[b2b, '連接器']] : []);
      var hi = tops.reduce(function (a, b) { return b[0] > a[0] ? b : a; });
      if (!(cavF > hi[0] + 1e-6)) err.push({ key: 'fr2_cav_r', why: '殼體放不下板子：' + hi[1] + '離下蓋內壁 ' + round(hi[0] - ys.rearIn, 2) + ' mm，後腔 ' + cavR + ' ＋ ' + (plasticFront ? '天線罩的腔 ' : '前腔 ') + cavFin + ' ＝ ' + round(cavR + cavFin, 2) + ' mm（要比它大；或把「PCB離下蓋內壁高」調低）' });
    }
    var low = [['dg', 'Digital', tDg]].concat(merged ? [] : [['pw', 'PWR', tPw]]);
    if (!flat && upper === 'dg') {
      // 疊板・Digital 在上：Digital、PWR 板在 RF 天線面前面（往上 b2b）；放不放得下由上面的殼體檢查（前蓋內面）負責
      // Digital／PWR 在天線前面：不可以蓋到天線陣列（天線禁置區）
      [['dg', 'Digital', dg, 'fr2_dg_x'], ['pw', 'PWR', pw, pwKey]].forEach(function (b) {
        var o = b[2] && inter(b[2], arr);
        if (o) err.push({ key: b[3], why: 'Digital 在上：' + b[1] + ' 板蓋到天線禁置區 ' + round(o.x1 - o.x0, 1) + ' × ' + round(o.z1 - o.z0, 1) + ' mm（板子在 RF 天線面前面，會擋住天線）' });
      });
    }
    // 平對接：板子比 RF 板厚、或連接器在天線面那一側往外凸 → 放不放得下由殼體檢查負責；在背面那一側低過基座 → 3D 在基座挖凹槽讓開
    // 掃描角（＋餘裕）不可到 90°
    [['fr2_scan_az', az], ['fr2_scan_el', el]].forEach(function (a) {
      if (!(a[1] >= 0)) err.push({ key: a[0], why: '須 ≥ 0' });
      else if (a[1] + mg >= 89) err.push({ key: a[0], why: '掃描角 ＋ 角度餘裕 ＝ ' + round(a[1] + mg, 1) + '°，須小於 89°' });
    });
    if (!(mg >= 0)) err.push({ key: 'fr2_scan_mg', why: '須 ≥ 0' });
    if (err.length) return out;

    // 換成外殼座標（含防水邊距）
    var boards = [rf, dg].concat(pw ? [pw] : []);
    var bb = rect(Math.min.apply(null, boards.map(function (r) { return r.x0; })), Math.max.apply(null, boards.map(function (r) { return r.x1; })),
      Math.min.apply(null, boards.map(function (r) { return r.z0; })), Math.max.apply(null, boards.map(function (r) { return r.z1; })));
    var ox = btm - bb.x0, oz = left - bb.z0;
    var Lb = bb.x1 - bb.x0, Wb = bb.z1 - bb.z0, L = Lb + top + btm, W = Wb + left + right;
    var tanAz = Math.tan((az + mg) * Math.PI / 180), tanEl = Math.tan((el + mg) * Math.PI / 180);
    var h0 = cavF + fcT;
    out.rf = shift(rf, ox, oz); out.dg = shift(dg, ox, oz); out.pw = pw ? shift(pw, ox, oz) : null; out.arr = shift(arr, ox, oz);
    // 掃描軸心（使用者的步驟 2、3）：水平掃描＝沿長度的直線（寬度中心）、垂直掃描＝沿寬度的直線（長度中心）；
    // BF IC 分 H／V 兩組時每一組各一條（呼叫端由 BF IC 排法算出來放在 p._scan＝{ xs, zs }：離天線陣列中心多少 mm）
    var sc = scanOf(p), acx = (out.arr.x0 + out.arr.x1) / 2, acz = (out.arr.z0 + out.arr.z1) / 2;
    out.scanX = sc.xs.map(function (v) { return acx + v; }); out.scanZ = sc.zs.map(function (v) { return acz + v; });
    out.housing = rect(0, L, 0, W);
    out.L = L; out.W = W; out.Lb = Lb; out.Wb = Wb; out.h0 = h0;
    out.tanAz = tanAz; out.tanEl = tanEl; out.cavF = cavF; out.fcT = fcT; out.radGap = radGap; out.radT = radT; out.b2b = b2b;
    out.ys = ys;
    out.legacy = !!legacy; out.dgAlign = legacy ? legacy.dgAlign : ''; out.pwAlign = legacy ? legacy.pwAlign : '';   // 舊資料：快速擺法用了哪一種對齊
    // 板對板連接器（RF ↔ Digital）：疊板＝重疊的那一條 RF 板邊、平對接＝相對的那一條 RF 板邊；都在 RF 板的中線上
    out.conn = flat ? connectorFlat(out.rf, out.dg) : connector(out.rf, out.dg);
    if (out.conn) {
      if (flat) { var cy = face === 'front' ? 0 : -tRf; out.conn.y0 = face === 'front' ? cy : cy - b2b; out.conn.y1 = face === 'front' ? cy + b2b : cy; }
      else if (upper === 'dg') { out.conn.y0 = 0; out.conn.y1 = b2b; }   // Digital 在上：RF 天線面 → Digital 背面
      else { out.conn.y0 = -tRf - b2b; out.conn.y1 = -tRf; }
    }
    if (!flat) {
      if (!out.conn) warn.push('RF 板跟 Digital 板沒有重疊：疊板時兩片靠板對板連接器接起來，至少要重疊一條放得下連接器的寬度（兩片並排請把「RF ↔ Digital」改成平對接）');
      else if (out.conn.across < 5) warn.push('RF 板跟 Digital 板只重疊 ' + round(out.conn.across, 1) + ' mm：放不太下板對板連接器（一般要 6～10 mm 寬）');
    } else {
      if (!out.conn) warn.push('平對接：RF 板跟 Digital 板沒有相對的板邊（斜對角錯開）→ 連接器接不起來');
      else if (out.conn.gap > CONN_GAP_WARN) warn.push('平對接：RF 板跟 Digital 板之間隔 ' + round(out.conn.gap, 1) + ' mm：連接器（或軟排線）要跨過這一段');
    }
    // 疊板時 PWR 板有一部分跟 RF 板重疊：那一段的元件凸台要穿過另一片板子（逐顆的檢查在 3D）
    var pr = !flat && out.pw && inter(out.pw, out.rf);
    if (pr) {
      var who = [];
      if (upper === 'dg') {
        if (sinks.pw === 'rear') who.push('PWR 的元件（熱往後殼）要穿過 RF 板');
        if (sinks.rf === 'front') who.push('RF 板天線面的元件（熱往前蓋）要穿過 PWR 板');
      } else {
        if (sinks.pw === 'front') who.push('PWR 的元件（熱往前蓋）要穿過 RF 板');
        if (sinks.rf === 'rear') who.push('RF 板背面的元件（熱往後殼）要穿過 PWR 板');
      }
      if (who.length) warn.push('PWR 板有 ' + round(pr.x1 - pr.x0, 1) + ' × ' + round(pr.z1 - pr.z0, 1) + ' mm 在 RF 板' + (upper === 'dg' ? '前面' : '底下') + '：落在那一段的' + who.join('、'));
    }
    // 塑膠窗（使用者的步驟 1–3）：天線禁置區（天線陣列的方框，直直往上）＋掃描範圍（從掃描軸心往兩側 ±(掃描角＋餘裕)），
    // 取前蓋外表面那一層（y＝h0）；超出外殼的部分裁掉。可能是十字形 → wins＝幾塊矩形、win＝外框、A_win＝合起來的面積
    var winRaw = plasticFront ? [out.housing] : scanRects(out.arr, out.scanX, out.scanZ, h0, tanAz, tanEl);   // 整片塑膠罩：整個前面都是「窗」
    out.winFull = bbox(winRaw);
    out.wins = tidyRects(winRaw.map(function (r) { return inter(r, out.housing); }).filter(Boolean));
    out.win = bbox(out.wins);
    out.A_win = unionArea(out.wins);
    // 塑膠天線罩（使用者定義 2026-12）：罩要蓋到前蓋上固定 → 比塑膠窗大：塑膠窗外框再往上下（Y）、左右（X）各延伸 ext；
    // 罩蓋住的前蓋不長鰭片、不算散熱面積（capAt → -1）。沒有延伸＝罩就是塑膠窗（結果跟原本一樣）。
    // 罩頂在「離天線＋罩厚」，四面裙邊往下落到前蓋外表面（h0）。整片塑膠罩（單面）：整個前面都是罩
    var extX = g('fr2_rad_ext_x') || 0, extY = g('fr2_rad_ext_y') || 0;
    out.radExt = { x: Math.max(0, extX), y: Math.max(0, extY) };
    out.radome = !plasticFront && out.win && (extX > 0 || extY > 0) ? inter(expand(out.win, extY, extX), out.housing) : null;
    out.A_rad = out.radome ? area(out.radome) : out.A_win;
    var skH = !plasticFront ? radGap + radT - h0 : 0, rr = out.radome || out.win;
    out.radSkirtH = skH > 0 ? skH : 0;
    out.radSkirtA = skH > 0 && rr ? 2 * ((rr.x1 - rr.x0) + (rr.z1 - rr.z0)) * skH : 0;
    out.radLow = !plasticFront && !!out.radome && radGap < h0;   // 罩延伸出去會碰到前蓋（離天線比前蓋外表面低）
    if (out.radLow) warn.push('天線罩離天線 ' + round(radGap, 1) + ' mm 比前蓋外表面（' + round(h0, 1) + ' mm）低：罩往外延伸會碰到前蓋，請加大「離天線」');
    if (!plasticFront && winRaw.some(function (r) { return !inside(r, out.housing, 0.01); }))
      warn.push('塑膠窗（天線禁置區＋掃描範圍，前蓋外表面那一層）超出外殼，已裁到外殼邊：該邊的金屬外殼也在掃描範圍內');
    // 天線掃描範圍在前腔裡的那一段（前腔頂最寬）：熱往前蓋的元件，凸台從前蓋往下長，不可以落在這裡
    //（塑膠窗比它大：窗裡前蓋根本沒有金屬）。逐顆的檢查在 3D（要知道元件的橫向位置）；這裡只看整片板子
    out.keeps = tidyRects(scanRects(out.arr, out.scanX, out.scanZ, cavF, tanAz, tanEl));
    var keep = bbox(out.keeps);
    out.keep = keep;
    if (sinks.rf === 'front')
      warn.push('RF 板的熱往前蓋：天線陣列四周（掃描範圍內）前蓋是塑膠窗、不能有凸台 → 陣列底下的元件（BF IC）接不到前蓋；請確認 RF 板的熱源朝向');
    [['dg', merged ? 'Digital（含 PWR）' : 'Digital'], ['pw', 'PWR']].forEach(function (b) {
      if (!out[b[0]] || !out.keeps.some(function (k) { return inter(out[b[0]], k); })) return;
      if (upper === 'dg') warn.push('Digital 在上：' + b[1] + ' 板有一部分在前腔裡的天線掃描範圍裡（板子本身會擋到掃描）');
      else if (sinks[b[0]] === 'front') warn.push(b[1] + ' 板的熱往前蓋，但有一部分在天線禁置區或前腔裡的掃描範圍裡：落在那一段的元件凸台會擋到天線');
    });
    return out;
  }

  function round(v, d) { var k = Math.pow(10, d || 0); return Math.round(v * k) / k; }

  /* 鰭片中心位置（沿寬度 z，n 片、厚 ft、air gap gap，整排置中在寬 W 裡） */
  function finCenters(W, n, ft, gap) {
    var tot = n * ft + Math.max(n - 1, 0) * gap, off = (W - tot) / 2, z = [];
    for (var i = 0; i < n; i++) z.push(off + ft / 2 + i * (ft + gap));
    return z;
  }

  /* ── 鰭片禁長區域（使用者定義 2026-12，FR1、FR2 共用）──────────────────────────────────────────────
     實機的散熱器鰭片長不滿整個 L × W：I/O 處、上方手把、對鎖／掛耳結構會吃掉一段鰭片 → 同樣的散熱面積要長得更高。
     座標＝從鰭片那一面看、I/O 端朝下：x＝距底（I/O 端，沿長度＝鰭片方向）、z＝距左（沿寬度）；mm。
     一個區域 ＝ { at, d, s, o, x, z, l, w }：
       at 'bottom'（底部，I/O）／'top'（頂部，手把）：深 d（沿長度往裡）、寬 s（沿寬度，沒填＝整個寬度）、偏移 o（往右為正，從中間算）；
       at 'left'／'right'：深 d（沿寬度往裡）、長 s（沿長度，沒填＝整個長度）、偏移 o（往上為正，從中間算）；
       at 'corners'（四角，對鎖／掛耳）：四個角各一塊 長 d（沿長度）× 寬 s（沿寬度）；
       at 'xy'（自訂位置）：中心 (x, z)、長 l（沿長度）× 寬 w（沿寬度）。
     鰭片中心落在區域的寬度範圍裡 → 那一段長度沒有鰭片（底面照樣算散熱面積）。另外「其他損失 %」把剩下的鰭片面積再打折。
     計算只用到每片鰭片剩多長（koFinLen）；前蓋的斜切鰭片逐點跳過（frontCaps 的 skip）；3D 用 koKeep 畫出缺口。 */
  var KO_AT = ['bottom', 'top', 'left', 'right', 'corners', 'xy'];
  function koPos(v) { return typeof v === 'number' && isFinite(v) && v > 0; }
  function koFin(v) { return typeof v === 'number' && isFinite(v); }
  /* 一個區域整理成乾淨的物件（不認得／缺必要尺寸 → null） */
  function koNorm(q) {
    if (!q || typeof q !== 'object' || KO_AT.indexOf(q.at) < 0) return null;
    var o = { at: q.at };
    if (q.at === 'xy') {
      if (!(koFin(q.x) && koFin(q.z) && koPos(q.l) && koPos(q.w))) return null;
      o.x = q.x; o.z = q.z; o.l = q.l; o.w = q.w; return o;
    }
    if (!koPos(q.d)) return null;
    o.d = q.d;
    if (q.at === 'corners') { if (!koPos(q.s)) return null; o.s = q.s; return o; }
    if (koPos(q.s)) o.s = q.s;
    if (koFin(q.o) && q.o !== 0) o.o = q.o;
    return o;
  }
  function koList(zones) { return (Array.isArray(zones) ? zones : []).map(koNorm).filter(Boolean); }
  /* 區域 → 矩形（夾在 0～L、0～W 裡；面積 0 的不要） */
  function koRects(zones, L, W) {
    var out = [];
    var push = function (x0, x1, z0, z1) {
      x0 = Math.max(0, x0); x1 = Math.min(L, x1); z0 = Math.max(0, z0); z1 = Math.min(W, z1);
      if (x1 - x0 > 1e-9 && z1 - z0 > 1e-9) out.push({ x0: x0, x1: x1, z0: z0, z1: z1 });
    };
    koList(zones).forEach(function (q) {
      var o = q.o || 0;
      if (q.at === 'bottom' || q.at === 'top') {
        var sp = q.s || W, zc = W / 2 + o, x0 = q.at === 'bottom' ? 0 : L - q.d;
        push(x0, x0 + q.d, zc - sp / 2, zc + sp / 2);
      } else if (q.at === 'left' || q.at === 'right') {
        var sl = q.s || L, xc = L / 2 + o, z0 = q.at === 'left' ? 0 : W - q.d;
        push(xc - sl / 2, xc + sl / 2, z0, z0 + q.d);
      } else if (q.at === 'corners') {
        [[0, 0], [0, 1], [1, 0], [1, 1]].forEach(function (c) {
          var x0 = c[0] ? L - q.d : 0, z0 = c[1] ? W - q.s : 0;
          push(x0, x0 + q.d, z0, z0 + q.s);
        });
      } else push(q.x - q.l / 2, q.x + q.l / 2, q.z - q.w / 2, q.z + q.w / 2);
    });
    return out;
  }
  function koHitsFin(r, z) { return z >= r.z0 - 1e-9 && z <= r.z1 + 1e-9; }
  /* 一片鰭片（中心 z）在 [a, b] 這一段沿長度剩下的區間（拿掉落在區域裡的部分） */
  function koKeep(rects, a, b, z) {
    var iv = rects.filter(function (r) { return koHitsFin(r, z); }).map(function (r) { return [Math.max(a, r.x0), Math.min(b, r.x1)]; })
      .filter(function (q) { return q[1] > q[0]; }).sort(function (p, q) { return p[0] - q[0]; });
    var out = [], x = a;
    iv.forEach(function (q) { if (q[0] > x) out.push([x, q[0]]); x = Math.max(x, q[1]); });
    if (x < b) out.push([x, b]);
    return out;
  }
  function koIn(rects, x, z) {
    for (var i = 0; i < rects.length; i++) { var r = rects[i]; if (x >= r.x0 && x <= r.x1 && z >= r.z0 && z <= r.z1) return true; }
    return false;
  }
  function koPct(v) { return typeof v === 'number' && isFinite(v) && v > 0 ? Math.min(v, 90) : 0; }
  /* 每片鰭片剩多長、全部加起來（× (1 − 其他損失 %)）：
     { sum（有效鰭片總長 mm）, full（片數 × L）, cover（sum ÷ full）, raw（扣掉區域、還沒扣其他損失）, per, rects, pct, n }。
     沒有區域、沒有其他損失 → sum 剛好 ＝ 片數 × L（計算結果跟原本一樣） */
  function koFinLen(zones, L, W, zs, pct) {
    var n = zs.length, full = n * L, rects = koRects(zones, L, W), pc = koPct(pct), per, raw;
    if (!rects.length) { raw = full; per = null; }
    else {
      per = zs.map(function (z) { return koKeep(rects, 0, L, z).reduce(function (s, q) { return s + q[1] - q[0]; }, 0); });
      raw = per.reduce(function (s, v) { return s + v; }, 0);
    }
    var sum = pc ? raw * (1 - pc / 100) : raw;
    var real = per ? per.filter(function (v) { return v > 0.05; }).length : n;   // 實際長得出來的片數（整片落在禁長區域裡的不算）
    return { sum: sum, full: full, cover: full > 0 ? sum / full : 1, raw: raw, per: per, rects: rects, pct: pc, n: n, real: real };
  }

  /* 前蓋每一片鰭片沿長度取樣，算每一點可以長多高（cap，從前蓋外表面算起）：
     在塑膠窗裡 → 沒有鰭片（不取樣）；離窗遠到掃描角管不到 → Infinity。
     回傳 { caps: 由小到大的有限值, pre: 前綴和, nInf, dx, nSamp }，給 capSum 用 */
  /* 前蓋鰭片在 (x, z) 這一點可以長多高（從前蓋外表面算起）：在塑膠窗裡 → -1（沒有鰭片）；掃描角管不到 → Infinity。
     frontCaps（計算）與 3D 的斜切鰭片外形共用這一支 */
  /* 使用者的步驟 1–3：禁置區＝天線陣列的方框（直直往上）；水平掃描＝從沿長度的掃描軸心（寬度中心，z＝scanZ）往兩側 ±(水平掃描角＋餘裕)，
     範圍沿長度＝陣列的長度；垂直掃描＝從沿寬度的掃描軸心（每組 H／V 的長度中心，x＝scanX）往上下 ±(垂直掃描角＋餘裕)，範圍沿寬度＝陣列的寬度。
     → 在陣列長度範圍裡、陣列寬度外的點：高度上限＝離水平掃描軸心的距離 ÷ tan(水平) − h0；在陣列寬度範圍裡、長度外：離最近一條垂直掃描軸心 ÷ tan(垂直) − h0；
       四個角外（兩個範圍都不在）掃描範圍管不到 → Infinity */
  function capAt(lay, x, z) {
    if (inRects(lay.wins || (lay.win ? [lay.win] : []), x, z)) return -1;
    if (lay.radome && x >= lay.radome.x0 && x <= lay.radome.x1 && z >= lay.radome.z0 && z <= lay.radome.z1) return -1;   // 天線罩蓋住的前蓋（窗外的延伸）
    var a = lay.arr, inX = x >= a.x0 && x <= a.x1, inZ = z >= a.z0 && z <= a.z1;
    if (inX && inZ) return -1;
    var sX = lay.scanX || [(a.x0 + a.x1) / 2], sZ = lay.scanZ || [(a.z0 + a.z1) / 2], y = Infinity;
    if (inX && lay.tanAz > 0) sZ.forEach(function (zc) { y = Math.min(y, Math.abs(z - zc) / lay.tanAz); });
    if (inZ && lay.tanEl > 0) sX.forEach(function (xc) { y = Math.min(y, Math.abs(x - xc) / lay.tanEl); });
    var c = y - lay.h0;
    return isFinite(c) ? Math.max(c, 0) : Infinity;
  }
  /* 高度 y（離天線面）那一層的禁置區＋掃描範圍（幾塊矩形）：方框、每一條水平掃描軸心一塊（沿長度＝陣列長）、每一條垂直掃描軸心一塊（沿寬度＝陣列寬） */
  function scanRects(arr, sX, sZ, y, tanAz, tanEl) {
    var rs = [arr];
    if (tanAz > 0) sZ.forEach(function (zc) { var hw = y * tanAz; rs.push(rect(arr.x0, arr.x1, zc - hw, zc + hw)); });
    if (tanEl > 0) sX.forEach(function (xc) { var hl = y * tanEl; rs.push(rect(xc - hl, xc + hl, arr.z0, arr.z1)); });
    return rs;
  }
  /* p._scan＝{ xs:[沿長度離陣列中心 mm…], zs:[沿寬度…] }（BF IC 分組時每組一條；沒有 → 陣列中心一條） */
  function scanOf(p) {
    var s = p && p._scan, ok = function (v) { return Array.isArray(v) && v.length && v.every(fin); };
    return { xs: s && ok(s.xs) ? s.xs.slice() : [0], zs: s && ok(s.zs) ? s.zs.slice() : [0] };
  }
  function frontCaps(lay, zs, skip) {   // skip(x, z)＝這一點沒有鰭片（禁長區域，見 koRects）
    var L = lay.L, n = Math.max(1, Math.ceil(L / STEP)), dx = L / n, caps = [], nInf = 0, nSamp = 0, nFin = 0;
    for (var i = 0; i < zs.length; i++) {
      var has = false;   // 這一片有沒有長得出來的地方（整片落在塑膠窗／天線罩／禁長區域裡 → 實際上沒有這一片）
      for (var k = 0; k < n; k++) {
        var x = (k + 0.5) * dx;
        if (skip && skip(x, zs[i])) continue;
        var c = capAt(lay, x, zs[i]);
        if (c < 0) continue;
        nSamp++;
        if (c > 0.05) has = true;
        if (!isFinite(c)) nInf++; else caps.push(c);
      }
      if (has) nFin++;
    }
    caps.sort(function (p, q) { return p - q; });
    var pre = new Array(caps.length + 1); pre[0] = 0;
    for (var j = 0; j < caps.length; j++) pre[j + 1] = pre[j] + caps[j];
    return { caps: caps, pre: pre, nInf: nInf, dx: dx, nSamp: nSamp, nFin: nFin };
  }
  /* 鰭片名目高度 FH 時，所有前蓋鰭片單面的側面積（mm²）＝ dx × Σ min(FH, cap) */
  function capSum(c, FH) {
    if (!(FH > 0) || !c) return 0;
    var lo = 0, hi = c.caps.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (c.caps[mid] < FH) lo = mid + 1; else hi = mid; }
    return c.dx * (c.pre[lo] + FH * (c.caps.length - lo + c.nInf));
  }
  /* 有斜切的鰭片數：至少有一點的高度上限比 FH 低（給畫面說明用）—— 以取樣點計 */
  function cappedShare(c, FH) {
    if (!c || !c.nSamp) return 0;
    var lo = 0, hi = c.caps.length;
    while (lo < hi) { var mid = (lo + hi) >> 1; if (c.caps[mid] < FH) lo = mid + 1; else hi = mid; }
    return lo / c.nSamp;
  }
  /* A(FH) 單調遞增：找 A(FH) = target 的 FH（二分法）。A(0) 已經夠 → 0；A(FH_MAX) 還不夠 → Infinity */
  function invert(Afn, target, fhMax) {
    fhMax = fhMax || FH_MAX;
    if (!(target > Afn(0))) return 0;
    if (Afn(fhMax) < target) return Infinity;
    var lo = 0, hi = fhMax;
    for (var i = 0; i < 60; i++) { var mid = (lo + hi) / 2; if (Afn(mid) < target) lo = mid; else hi = mid; }
    return (lo + hi) / 2;
  }

  /* ── BF IC（Beamformer IC，毫米波的波束成形 IC）──────────────────────────────────────────────
     使用者定義（2026-12）：AI-Thermal 建一列（類型 BFIC）、數量＝顆數（例：32）。BF IC 一定緊貼在它負責的天線單元正後方
     （毫米波走線損耗大）→ 3D 預設排法跟著天線陣列：陣列外框切成「列 × 行」格，每顆放在格子中心（它負責的子陣列正後方）。
       - 每顆負責幾個天線單元＝sub（預設 4 × 8；使用者給的圖，會變 → 3D 側欄可以改），兩個方向都試。
       - 列 × 行：在 N 的因數組合裡挑「天線單元的上下、左右間距最接近正方形」的那組（天線單元是方格排列）；
         最後一列允許不滿（置中）但扣分；要分左右兩組時，分得了的組合優先。
       - 分兩組＝H／V 極化各一半（使用者：中間那道間隙是 HSK 的分隔牆；2026-12 加上「左右或上下」可以選）：
           axis 'lr'（預設）左右各半＝依「行」平均分兩半；'tb' 上下各半＝依「列」平均分兩半。兩組往兩側各推開牆厚的一半
           （中間間隙＝一般的行／列間隙＋牆厚）。哪一半是 H 不指定（使用者 2026-12：不需要）。
           數量是奇數、要分的那個方向是奇數或最後一列不滿 → 不分組、不畫牆（說明）。
         每顆帶 grp（0＝左／上、1＝右／下；不分組＝null）。
       - 使用者調整（2026-12）：rot90＝本體原地轉 90°（中心不動）；rowPitch／colPitch＝上下相鄰兩列／左右相鄰兩行的中心距（整排、整列一起調；
         空白＝子陣列大小）。整組永遠置中在天線陣列（每顆在它負責的天線單元後方）：整組要移 → 移天線陣列（參數控制台的天線陣列偏移，
         使用者 2026-12：「改了 BF IC 位置，天線陣列要跟著跑」）。回傳的 edgeB／edgeL＝最下面那一列／最左邊那一行的中心離 RF 板（ref）下緣／左緣（量出來的）。
       - 元件相對高度：最上面那一列（離 I/O 端最遠）→ 工具自動帶入（偏保守）。
     座標同 layout（外殼座標，mm）：x＝長度（0 在 I/O 端）、z＝寬度（從天線面看，0 在左）。 */
  var BF_SUB = [4, 8], BF_WALL = 3;
  function normType(s) { return String(s == null ? '' : s).replace(/[\s_\-]/g, '').toUpperCase(); }
  function isBfic(c) {
    if (!c) return false;
    var t = normType(c.Type);
    if (t) return t === 'BFIC' || t === 'BEAMFORMER' || t === 'BEAMFORMERIC';
    var n = String(c.Component || '');
    if (/driver/i.test(n)) return false;          // BFIC-Driver 是另一顆料
    return /(^|[^a-z0-9])bf[\s_-]?ic([^a-z0-9]|$)/i.test(n) || /beam[\s_-]?former/i.test(n);
  }
  function bfSub(v) {
    return (Array.isArray(v) && Math.round(v[0]) >= 1 && Math.round(v[1]) >= 1) ? [Math.round(v[0]), Math.round(v[1])] : BF_SUB.slice();
  }
  /* N 顆 BF IC 排在天線陣列 arr 底下。o＝{ sub:[a,b], wall, split(預設 true), axis('lr' 預設／'tb'), grid:[列, 行, 方向?]（手動指定，可省）,
                                          body:{l,w}（本體，可省）, rot90, rowPitch, colPitch, ref（RF 板：量整組位置、超出板子的檢查） }
     回傳 { ok, r, c, sx, sz（每顆負責的單元：沿長度 × 沿寬度）, px, pz（天線單元間距）, tileX, tileZ, empty, split, axis, groups, wall, wallRect,
           rot90, bodyAlongZ（本體長邊沿寬度）, bx, bz, pitchX, pitchZ, pitchAuto:{X,Z}, edgeB, edgeL（量出來的，沒有 ref＝NaN）,
           chips:[{x, z, row, col, grp}]（由上往下、由左往右）, topX, elemRows, elemCols, cands, warn, note }
     groups（分組時）＝[{ grp, side（'左'／'右'／'上'／'下'）, n }]。 */
  var BF_AXES = ['lr', 'tb'], BF_AXIS_LABEL = { lr: '左右各半', tb: '上下各半' };
  function bfAxis(v) { return v === 'tb' ? 'tb' : 'lr'; }
  function bfSides(axis) { return axis === 'tb' ? ['上', '下'] : ['左', '右']; }
  function fin(v) { return typeof v === 'number' && isFinite(v); }
  function bfPlan(N, arr, o) {
    o = o || {};
    N = Math.floor(num(N));
    var sub = bfSub(o.sub), wall = num(o.wall) >= 0 ? num(o.wall) : BF_WALL, wantSplit = o.split !== false, axis = bfAxis(o.axis), rot90 = o.rot90 === true;
    var gapMM = fin(o.gap) && o.gap >= 0 ? o.gap : wall, fl = o.follow || null;   // 兩組中間多出來的間隙：預設＝牆厚；天線陣列跟著 BF IC 時＝多空的天線單元排數 × 間距
    var body = o.body && num(o.body.l) > 0 && num(o.body.w) > 0 ? { l: Math.max(num(o.body.l), num(o.body.w)), w: Math.min(num(o.body.l), num(o.body.w)) } : null;
    var out = { ok: false, N: N, sub: sub, wall: wall, gap: gapMM, axis: axis, rot90: rot90, follow: !!fl, warn: [], note: [], chips: [], cands: [] };
    if (!(N > 0) || !arr) return out;
    var aL = arr.x1 - arr.x0, aW = arr.z1 - arr.z0;
    if (!(aL > 0 && aW > 0)) return out;
    var cands = [], c, k;
    for (c = 1; c <= N; c++) {
      var r = Math.ceil(N / c), empty = r * c - N;
      for (k = 0; k < (sub[0] === sub[1] ? 1 : 2); k++) {
        var sx = k ? sub[1] : sub[0], sz = k ? sub[0] : sub[1], px = aL / (r * sx), pz = aW / (c * sz);
        cands.push({ r: r, c: c, o: k, sx: sx, sz: sz, px: px, pz: pz, empty: empty,
                     split: N % 2 === 0 && (axis === 'tb' ? r : c) % 2 === 0 && empty === 0, sq: Math.abs(Math.log(px / pz)) });
      }
    }
    var anySplit = wantSplit && cands.some(function (q) { return q.split; });
    // 同樣的天線單元排法可以有兩種切法（例：4 × 8 顆、每顆 4 × 8 單元 ＝ 2 × 16 顆、每顆 8 × 4 單元）→
    // 每顆負責的單元「多的那一邊」順著陣列長的那一邊（使用者給的圖：BF IC 橫跨 8 個單元、沿陣列長邊排）
    var alignPen = function (q) { return (q.sx !== q.sz && aL !== aW && (q.sx > q.sz) !== (aL > aW)) ? 0.05 : 0; };
    cands.forEach(function (q) { q.score = q.sq + 0.6 * q.empty / q.c + (anySplit && !q.split ? 0.35 : 0) + alignPen(q); });
    cands.sort(function (a, b) { return a.score - b.score || a.empty - b.empty || a.r - b.r || a.o - b.o; });
    var q = cands[0];
    if (Array.isArray(o.grid) && o.grid.length >= 2) {
      var gr = Math.round(num(o.grid[0])), gc = Math.round(num(o.grid[1])), go = o.grid.length > 2 ? Math.round(num(o.grid[2])) : -1;
      var hit = cands.filter(function (x) { return x.r === gr && x.c === gc && (go < 0 || x.o === go); })[0];
      if (hit) { q = hit; out.manual = true; }
      else out.note.push('存的排法 ' + gr + ' × ' + gc + ' 跟目前的數量 ' + N + ' 顆對不上 → 改用自動排法');
    }
    var tileX = aL / q.r, tileZ = aW / q.c, split = wantSplit && q.split;
    out.ok = true; out.r = q.r; out.c = q.c; out.o = q.o; out.sx = q.sx; out.sz = q.sz; out.px = q.px; out.pz = q.pz;
    out.tileX = tileX; out.tileZ = tileZ; out.empty = q.empty; out.split = split;
    out.elemRows = q.r * q.sx; out.elemCols = q.c * q.sz;
    out.bodyAlongZ = (tileZ >= tileX) !== rot90;                // 長邊順著子陣列長的那一邊；轉 90° → 反過來（中心不動）
    if (body) { out.bx = out.bodyAlongZ ? body.w : body.l; out.bz = out.bodyAlongZ ? body.l : body.w; }
    var pX = fin(o.rowPitch) && o.rowPitch > 0 ? o.rowPitch : tileX, pZ = fin(o.colPitch) && o.colPitch > 0 ? o.colPitch : tileZ;
    out.pitchX = pX; out.pitchZ = pZ; out.pitchAuto = { X: pX === tileX, Z: pZ === tileZ };
    out.cands = cands.slice(0, 8).map(function (x) { return { r: x.r, c: x.c, o: x.o, sx: x.sx, sz: x.sz, px: x.px, pz: x.pz, empty: x.empty, split: x.split }; });
    var zc = (arr.z0 + arr.z1) / 2, xc = (arr.x0 + arr.x1) / 2, tb = axis === 'tb', sides = bfSides(axis);
    // 預設＝整組置中在天線陣列（中心距＝子陣列大小時，每顆剛好在它負責的子陣列正中間）
    for (var i = 0; i < q.r; i++) {
      var last = i === q.r - 1, cnt = last ? q.c - q.empty : q.c, off = last ? q.empty / 2 : 0;
      for (var j = 0; j < cnt; j++) {
        var z = zc + (j + off - (q.c - 1) / 2) * pZ, x = xc + ((q.r - 1) / 2 - i) * pX, grp = null;
        if (split) {
          grp = tb ? (i < q.r / 2 ? 0 : 1) : (j < q.c / 2 ? 0 : 1);
          if (tb) x += (grp ? -1 : 1) * gapMM / 2;    // 上面那一組往上（x 大）、下面那一組往下
          else z += (grp ? 1 : -1) * gapMM / 2;
        }
        out.chips.push({ x: x, z: z, row: i, col: j, grp: grp });
      }
    }
    var mn = function (k) { return out.chips.reduce(function (m, ch) { return Math.min(m, ch[k]); }, Infinity); };
    var mx = function (k) { return out.chips.reduce(function (m, ch) { return Math.max(m, ch[k]); }, -Infinity); };
    // 整組位置（量出來的）：最下面那一列／最左邊那一行的中心離 RF 板下緣／左緣。整組永遠置中在天線陣列 → 要移就移陣列
    var ref = o.ref && fin(o.ref.x0) && fin(o.ref.x1) && fin(o.ref.z0) && fin(o.ref.z1) ? o.ref : null;
    out.edgeB = ref ? mn('x') - ref.x0 : NaN; out.edgeL = ref ? mn('z') - ref.z0 : NaN;
    out.topX = mx('x');
    if (split) {
      var g0 = out.chips.filter(function (ch) { return ch.grp === 0; }), g1 = out.chips.filter(function (ch) { return ch.grp === 1; });
      var ext = function (L, k) { return L.reduce(function (m, ch) { return [Math.min(m[0], ch[k]), Math.max(m[1], ch[k])]; }, [Infinity, -Infinity]); };
      if (tb) { var wx = (ext(g0, 'x')[0] + ext(g1, 'x')[1]) / 2; out.wallRect = rect(wx - wall / 2, wx + wall / 2, mn('z') - pZ / 2, mx('z') + pZ / 2); }
      else { var wz = (ext(g0, 'z')[1] + ext(g1, 'z')[0]) / 2; out.wallRect = rect(mn('x') - pX / 2, mx('x') + pX / 2, wz - wall / 2, wz + wall / 2); }
    } else out.wallRect = null;
    out.groups = split ? [0, 1].map(function (g) { return { grp: g, side: sides[g], n: N / 2 }; }) : null;
    // 每一組的中心（垂直／水平掃描的軸心，使用者的步驟 2、3）：分兩組 → 兩個；不分組 → 一個
    var cen = function (L) { return { x: L.reduce(function (m, ch) { return m + ch.x; }, 0) / L.length, z: L.reduce(function (m, ch) { return m + ch.z; }, 0) / L.length }; };
    out.gc = split ? [0, 1].map(function (g) { return cen(out.chips.filter(function (ch) { return ch.grp === g; })); }) : [cen(out.chips)];
    if (fl) {   // 天線陣列跟著 BF IC：單元格照單元間距、候選與自動與否照 antFromBf
      out.elemRows = fl.rows; out.elemCols = fl.cols; out.px = out.pz = fl.d; out.tileX = fl.tileX; out.tileZ = fl.tileZ;
      out.pitchAuto = { X: !!fl.autoX, Z: !!fl.autoZ }; out.cands = fl.cands || []; out.manual = !!fl.manual;
    }
    // 提醒與說明
    if (body && (out.bx + 1 > pX || out.bz + 1 > pZ))
      out.warn.push('BF IC 本體 ' + round(out.bx, 1) + ' × ' + round(out.bz, 1) + ' mm（沿長度 × 沿寬度）比中心距 ' + round(pX, 1) + ' × ' + round(pZ, 1) +
        ' mm 大（每邊至少留 0.5 mm）→ 會重疊：請確認列距／行距、每顆負責幾個天線單元、天線陣列尺寸，或把本體轉 90°');
    if (ref) {
      var hx = body ? out.bx / 2 : 0, hz = body ? out.bz / 2 : 0;
      var outB = out.chips.some(function (ch) { return ch.x - hx < ref.x0 - 1e-6 || ch.x + hx > ref.x1 + 1e-6 || ch.z - hz < ref.z0 - 1e-6 || ch.z + hz > ref.z1 + 1e-6; });
      if (outB) out.warn.push('有 BF IC 超出 RF 板' + (body ? '（以本體算）' : '（以中心算）') + '：請確認整組位置（天線陣列偏移）、列距／行距');
    }
    if ((!out.pitchAuto.X || !out.pitchAuto.Z) && fl)
      out.note.push('列距／行距是自己填的（跟每顆負責的子陣列大小不同）→ 子陣列之間多出空隙或重疊，天線陣列跟著變大／變小');
    else if (!out.pitchAuto.X || !out.pitchAuto.Z)
      out.note.push('列距／行距是自己填的 → BF IC 不一定在它負責的天線單元正後方（整組照樣置中在天線陣列）');
    if (wantSplit && !split) {
      var two = (tb ? '上下' : '左右') + '兩組（H／V 極化各一半）';
      if (N % 2) out.note.push('BF IC ' + N + ' 顆是奇數，不能平均分成' + two + ' → 不分組、不畫分隔牆');
      else if (q.empty) out.note.push('最後一列不滿（' + (q.c - q.empty) + ' / ' + q.c + ' 顆）→ 不能平均分成' + two + '：不分組、不畫分隔牆');
      else if (tb) out.note.push('這個排法是 ' + q.r + ' 列（奇數），不能平均分成' + two + ' → 不分組、不畫分隔牆');
      else out.note.push('這個排法是 ' + q.c + ' 行（奇數），不能平均分成' + two + ' → 不分組、不畫分隔牆');
    }
    if (!fl && q.sq > Math.log(1.25))
      out.note.push('天線單元的上下／左右間距差 ' + round(Math.exp(q.sq), 2) + ' 倍（' + round(q.px, 2) + ' × ' + round(q.pz, 2) + ' mm）：請確認天線陣列尺寸或每顆負責的單元數');
    return out;
  }

  /* ── 天線陣列跟著 BF IC（使用者定義 2026-12，照實際的天線設計圖）─────────────────────────────────────
     一顆 BF IC 帶一塊子陣列（每顆負責 sx × sz 個天線單元，單元間距 d）→ BF IC 的列距＝sx·d、行距＝sz·d；
     H／V 兩組中間多空 k 排單元（圖上 2 排：中心距 10 × 146 mil）；BF IC 負責的單元外再一圈 dummy 單元（圖上 2 圈）＋板邊 e（圖上 0.6 個間距）
     ＝天線禁置區（圖上 3094 × 8058 mil ＝ 78.59 × 204.67 mm：24 顆、6 列 × 4 行、每顆 4 × 8、d＝146 mil）。
     o＝{ sub, grid, split, axis, rowPitch, colPitch（自己填的中心距，可省）, d（單元間距 mm）, nd（dummy 圈數）, edge（板邊 mm）, gapK（兩組中間多空幾排）,
          fitL, fitW（RF 板：自動挑排法時要放得下） }
     回傳 { ok, r, c, o, sx, sz, empty, split, manual, pX, pZ, gap（兩組中間多出來的 mm）, actL, actW（BF IC 負責的單元）, L, W（禁置區）,
           rows, cols（單元格，含 dummy）, tileX, tileZ, autoX, autoZ, fit, cands, note } */
  var ANT_PITCH = 3.708, ANT_DUMMY = 2, ANT_EDGE = 2.21, BF_GAPK = 2;
  function antFromBf(N, o) {
    o = o || {};
    N = Math.floor(num(N));
    var d = num(o.d), nd = num(o.nd), e = num(o.edge), k = num(o.gapK);
    nd = nd >= 0 ? Math.round(nd) : ANT_DUMMY; e = e >= 0 ? e : ANT_EDGE; k = k >= 0 ? Math.round(k) : BF_GAPK;
    var sub = bfSub(o.sub), wantSplit = o.split !== false, tb = bfAxis(o.axis) === 'tb';
    var out = { ok: false, N: N, d: d, nd: nd, edge: e, gapK: k, sub: sub, cands: [], note: [] };
    if (!(N > 0) || !(d > 0)) return out;
    var rp = fin(o.rowPitch) && o.rowPitch > 0 ? o.rowPitch : 0, cp = fin(o.colPitch) && o.colPitch > 0 ? o.colPitch : 0;
    var ring = nd * d + e, fitL = num(o.fitL), fitW = num(o.fitW), cands = [], c, kk;
    for (c = 1; c <= N; c++) {
      var r = Math.ceil(N / c), empty = r * c - N;
      for (kk = 0; kk < (sub[0] === sub[1] ? 1 : 2); kk++) {
        var sx = kk ? sub[1] : sub[0], sz = kk ? sub[0] : sub[1], split = wantSplit && N % 2 === 0 && (tb ? r : c) % 2 === 0 && empty === 0;
        var pX = rp || sx * d, pZ = cp || sz * d, gap = split ? k * d : 0;
        var actL = (r - 1) * pX + (split && tb ? gap : 0) + sx * d, actW = (c - 1) * pZ + (split && !tb ? gap : 0) + sz * d;
        var L = actL + 2 * ring, W = actW + 2 * ring, over = (fitL > 0 ? Math.max(0, L - fitL) : 0) + (fitW > 0 ? Math.max(0, W - fitW) : 0);
        cands.push({ r: r, c: c, o: kk, sx: sx, sz: sz, empty: empty, split: split, pX: pX, pZ: pZ, gap: gap, actL: actL, actW: actW, L: L, W: W, fit: over === 0, over: over });
      }
    }
    var anySplit = wantSplit && cands.some(function (q) { return q.split; });
    // 自動：放得下 RF 板的優先 → 分得了兩組的優先 → 陣列最接近正方形（波束左右、上下對稱）→ 最後一列不滿扣分 → 子陣列長的那一邊順著長度（圖上 BF IC 縱向帶 8 個單元）
    cands.forEach(function (q) { q.score = (q.fit ? 0 : 10 + q.over / 10) + (anySplit && !q.split ? 0.35 : 0) + Math.abs(Math.log(q.L / q.W)) + 0.6 * q.empty / q.c + (q.sx < q.sz ? 0.05 : 0); });
    cands.sort(function (a, b) { return a.score - b.score || a.empty - b.empty || a.r - b.r || a.o - b.o; });
    var q = cands[0];
    if (Array.isArray(o.grid) && o.grid.length >= 2) {
      var gr = Math.round(num(o.grid[0])), gc = Math.round(num(o.grid[1])), go = o.grid.length > 2 ? Math.round(num(o.grid[2])) : -1;
      var hit = cands.filter(function (x) { return x.r === gr && x.c === gc && (go < 0 || x.o === go); })[0];
      if (hit) { q = hit; out.manual = true; }
      else out.note.push('存的排法 ' + gr + ' × ' + gc + ' 跟目前的數量 ' + N + ' 顆對不上 → 改用自動排法');
    }
    out.ok = true;
    ['r', 'c', 'o', 'sx', 'sz', 'empty', 'split', 'pX', 'pZ', 'gap', 'actL', 'actW', 'L', 'W', 'fit'].forEach(function (key) { out[key] = q[key]; });
    out.manual = !!out.manual; out.tileX = q.sx * d; out.tileZ = q.sz * d; out.autoX = !rp; out.autoZ = !cp;
    out.rows = Math.max(1, Math.round((q.L - 2 * e) / d)); out.cols = Math.max(1, Math.round((q.W - 2 * e) / d));
    out.cands = cands.slice(0, 8).map(function (x) { return { r: x.r, c: x.c, o: x.o, sx: x.sx, sz: x.sz, px: d, pz: d, L: x.L, W: x.W, empty: x.empty, split: x.split, fit: x.fit }; });
    return out;
  }
  /* antFromBf 的結果 → bfPlan 要的選項（排法固定、中心距、兩組中間的間隙、單元格） */
  function antFollowOpts(a, base) {
    var o = {}; Object.keys(base || {}).forEach(function (key) { o[key] = base[key]; });
    if (!a || !a.ok) return o;
    o.grid = [a.r, a.c, a.o]; o.rowPitch = a.pX; o.colPitch = a.pZ; o.gap = a.gap;
    o.follow = { d: a.d, rows: a.rows, cols: a.cols, tileX: a.tileX, tileZ: a.tileZ, autoX: a.autoX, autoZ: a.autoZ, cands: a.cands, manual: a.manual };
    return o;
  }

  var api = {
    SIDES: SIDES, SIDE_LABEL: SIDE_LABEL, FH_MAX: FH_MAX,
    SINKS: SINKS, BOARD_SINK_DEF: BOARD_SINK_DEF, BOARD_KEY: BOARD_KEY, boardSink: boardSink, boardOfCat: boardOfCat,
    rect: rect, area: area, inter: inter, expand: expand, inside: inside,
    placeBoard: placeBoard, pwrAlign: pwrAlign, ALIGNS: ALIGNS, presetPos: presetPos, relPlace: relPlace, relOf: relOf, relSide: relSide, relAlign: relAlign,
    ARCHS: ARCHS, archOf: archOf, coolOf: coolOf, stackTop: stackTop, frontMat: frontMat, STACKS: STACKS, FACES: FACES, FACE_LABEL: FACE_LABEL, stackOf: stackOf, flatFace: flatFace, PW_MODES: PW_MODES, EDGES: EDGES, pwMode: pwMode, besideRect: besideRect,
    CONN_LEN: CONN_LEN, CONN_WID: CONN_WID, CONN_BITE: CONN_BITE, CONN_GAP_WARN: CONN_GAP_WARN, connector: connector, connectorFlat: connectorFlat, layout: layout,
    lowDepth: lowDepth, migrateStack: migrateStack,
    finCenters: finCenters, capAt: capAt, scanRects: scanRects, scanOf: scanOf, frontCaps: frontCaps, capSum: capSum, cappedShare: cappedShare, invert: invert,
    bbox: bbox, inRects: inRects, tidyRects: tidyRects, unionArea: unionArea, unionLoop: unionLoop,
    ANT_PITCH: ANT_PITCH, ANT_DUMMY: ANT_DUMMY, ANT_EDGE: ANT_EDGE, BF_GAPK: BF_GAPK, antFromBf: antFromBf, antFollowOpts: antFollowOpts,
    KO_AT: KO_AT, koNorm: koNorm, koList: koList, koRects: koRects, koKeep: koKeep, koIn: koIn, koPct: koPct, koFinLen: koFinLen,
    BF_SUB: BF_SUB, BF_WALL: BF_WALL, BF_AXES: BF_AXES, BF_AXIS_LABEL: BF_AXIS_LABEL, isBfic: isBfic, bfSub: bfSub, bfAxis: bfAxis, bfSides: bfSides, bfPlan: bfPlan
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Fr2Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
