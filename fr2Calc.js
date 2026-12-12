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
 * 座標（mm）：x＝沿整機長度、0 在 I/O 端（吊掛時的下方）；z＝沿寬度、0 在左邊（從天線面看、I/O 端朝下）；
 *   y＝厚度方向、0 在 RF 板的天線面（天線陣列所在的平面），往前蓋（天線面）為正。
 * 疊構（由下往上＝由後往前；使用者的實際疊構，2026-12）：
 *   後鰭片 → 後殼基板 t_base → 後腔 cav_r（Digital 板與 PWR 板在這一層、同一水平：板子正面在 RF 板背面往下 b2b 處）
 *   → RF 板 t_rf（跟 Digital 板邊重疊 fr2_ov，板對板連接器在重疊那一段）→ [y=0 天線面] → 前腔 cav_f
 *   → 前蓋 fc_t（外表面 h0 = cav_f + fc_t）→ 前鰭片；塑膠窗：天線罩內面在 y = rad_gap、厚 rad_t。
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
  function boardSink(p, b) { var v = p && p[BOARD_KEY[b]]; return SINKS.indexOf(v) >= 0 ? v : BOARD_SINK_DEF[b]; }
  var CAT_BOARD = { rf: 'rf', digital: 'dg', pwr: 'pw' };
  function boardOfCat(cat) { return CAT_BOARD[String(cat || '').toLowerCase()] || 'rf'; }

  function num(v) { var n = parseFloat(v); return isFinite(n) ? n : NaN; }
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

  /* 一片板子放在 RF 板的哪一邊（RF 板 = [0,Lrf]×[0,Wrf]）。
     ov＝跟 RF 板重疊多少（垂直於那一邊的方向；PWR 板＝0，邊貼邊）；
     align＝沿那一邊怎麼對齊：'center'、'start'（x=0 的 I/O 端或 z=0 的左邊）、'end' */
  function placeBoard(Lrf, Wrf, side, L2, W2, ov, align) {
    var along = function (len, full) { return align === 'start' ? 0 : align === 'end' ? full - len : (full - len) / 2; };
    if (side === 'left') { var x0 = along(L2, Lrf); return rect(x0, x0 + L2, ov - W2, ov); }
    if (side === 'right') { var x1 = along(L2, Lrf); return rect(x1, x1 + L2, Wrf - ov, Wrf - ov + W2); }
    if (side === 'bottom') { var z0 = along(W2, Wrf); return rect(ov - L2, ov, z0, z0 + W2); }
    var z1 = along(W2, Wrf); return rect(Lrf - ov, Lrf - ov + L2, z1, z1 + W2);   // top
  }
  function opposite(s) { return { left: 'right', right: 'left', top: 'bottom', bottom: 'top' }[s]; }
  /* PWR 板沿邊怎麼對齊：Digital 在相鄰（垂直）的那一邊 → 靠 Digital 那一端（PWR 多半就近供電給 Digital）；
     Digital 在對面 → 置中 */
  function pwrAlign(pwSide, dgSide) {
    if (dgSide === opposite(pwSide) || dgSide === pwSide) return 'center';
    if (pwSide === 'left' || pwSide === 'right') return dgSide === 'bottom' ? 'start' : 'end';
    return dgSide === 'left' ? 'start' : 'end';
  }

  /* 整機排列＋疊構檢查。p＝參數（global_params 的 fr2_* 與 Top/Btm/Left/Right），t＝{rf, dg, pw}＝三片板厚。
     回傳 { err:[{key, why}], warn:[文字], rf, dg, pw, arr, win, keep, L, W, Lb, Wb, A_win, h0, tanAz, tanEl, sinks, ys, … }
     ys＝厚度方向的位置（y，見檔頭）：{ rf:[y0,y1], dg:[y0,y1], pw:[y0,y1], rearIn（後殼基板內面）, frontIn（前蓋內面） }
     err 有東西＝參數不合理（擋計算，同參數控制台的其他檢查）；warn＝只提醒。座標已換成外殼座標（含防水邊距）。 */
  function layout(p, t) {
    var err = [], warn = [];
    var g = function (k) { return num(p[k]); };
    var Lrf = g('fr2_rf_L'), Wrf = g('fr2_rf_W'), Ldg = g('fr2_dg_L'), Wdg = g('fr2_dg_W'), Lpw = g('fr2_pw_L'), Wpw = g('fr2_pw_W');
    var ov = g('fr2_ov'), dgSide = String(p.fr2_dg_side || ''), pwSide = String(p.fr2_pw_side || '');
    var b2b = g('fr2_b2b'), cavF = g('fr2_cav_f'), fcT = g('fr2_fc_t'), cavR = g('fr2_cav_r');
    var antL = g('fr2_ant_L'), antW = g('fr2_ant_W'), antDx = g('fr2_ant_dx') || 0, antDz = g('fr2_ant_dz') || 0;
    var az = g('fr2_scan_az'), el = g('fr2_scan_el'), mg = g('fr2_scan_mg') || 0;
    var radGap = g('fr2_rad_gap'), radT = g('fr2_rad_t');
    var top = g('Top') || 0, btm = g('Btm') || 0, left = g('Left') || 0, right = g('Right') || 0;
    var tRf = num(t && t.rf), tDg = num(t && t.dg), tPw = num(t && t.pw);
    if (!(tDg > 0)) tDg = tRf; if (!(tPw > 0)) tPw = tRf;
    var sinks = { rf: boardSink(p, 'rf'), dg: boardSink(p, 'dg'), pw: boardSink(p, 'pw') };
    var out = { err: err, warn: warn, sinks: sinks };

    if (SIDES.indexOf(dgSide) < 0) err.push({ key: 'fr2_dg_side', why: '請選 Digital 板往 RF 板的哪一邊伸出' });
    if (SIDES.indexOf(pwSide) < 0) err.push({ key: 'fr2_pw_side', why: '請選 PWR 板貼在 RF 板的哪一邊' });
    if (!err.length && dgSide === pwSide) err.push({ key: 'fr2_pw_side', why: 'PWR 板跟 Digital 板放在同一邊（會疊在一起），請換一邊' });
    var dims = [Lrf, Wrf, Ldg, Wdg, Lpw, Wpw, antL, antW];
    if (dims.some(function (v) { return !(v > 0); }) || !(ov >= 0)) return out;   // 尺寸本身的檢查（> 0）由呼叫端做
    if (err.length) return out;

    var nDg = (dgSide === 'left' || dgSide === 'right') ? Wdg : Ldg;    // Digital 板垂直於連接邊的尺寸
    var nRf = (dgSide === 'left' || dgSide === 'right') ? Wrf : Lrf;
    if (ov >= nDg || ov >= nRf) err.push({ key: 'fr2_ov', why: '重疊 ' + ov + ' mm 不可大於等於板子在那個方向的尺寸（Digital ' + nDg + '／RF ' + nRf + ' mm）' });

    var rf = rect(0, Lrf, 0, Wrf);
    var dg = placeBoard(Lrf, Wrf, dgSide, Ldg, Wdg, ov, 'center');
    var pw = placeBoard(Lrf, Wrf, pwSide, Lpw, Wpw, 0, pwrAlign(pwSide, dgSide));
    if (inter(pw, dg)) err.push({ key: 'fr2_pw_side', why: 'PWR 板跟 Digital 板重疊（' + SIDE_LABEL[pwSide] + '邊放不下），請換一邊或改板子尺寸' });
    var cx = Lrf / 2 + antDx, cz = Wrf / 2 + antDz;
    var arr = rect(cx - antL / 2, cx + antL / 2, cz - antW / 2, cz + antW / 2);
    if (!inside(arr, rf)) err.push({ key: 'fr2_ant_L', why: '天線陣列（含偏移）超出 RF 板' });

    // 疊構
    if (!(b2b >= 0)) err.push({ key: 'fr2_b2b', why: '須 ≥ 0' });
    if (!(radGap >= 0)) err.push({ key: 'fr2_rad_gap', why: '須 ≥ 0' });
    // Digital、PWR 板在後腔裡（RF 板背面往下 b2b）：後腔要放得下「板對板高度＋板厚」
    var tLow = Math.max(tDg > 0 ? tDg : 0, tPw > 0 ? tPw : 0);
    if (b2b >= 0 && cavR > 0 && tLow > 0 && cavR < b2b + tLow)
      err.push({ key: 'fr2_cav_r', why: '後腔深度 ' + cavR + ' mm 放不下 Digital／PWR 板：板對板高度 ' + b2b + ' ＋ 板厚 ' + round(tLow, 2) + ' ＝ ' + round(b2b + tLow, 2) + ' mm' });
    // 掃描角（＋餘裕）不可到 90°
    [['fr2_scan_az', az], ['fr2_scan_el', el]].forEach(function (a) {
      if (!(a[1] >= 0)) err.push({ key: a[0], why: '須 ≥ 0' });
      else if (a[1] + mg >= 89) err.push({ key: a[0], why: '掃描角 ＋ 角度餘裕 ＝ ' + round(a[1] + mg, 1) + '°，須小於 89°' });
    });
    if (!(mg >= 0)) err.push({ key: 'fr2_scan_mg', why: '須 ≥ 0' });
    if (err.length) return out;

    // 換成外殼座標（含防水邊距）
    var bb = rect(Math.min(rf.x0, dg.x0, pw.x0), Math.max(rf.x1, dg.x1, pw.x1), Math.min(rf.z0, dg.z0, pw.z0), Math.max(rf.z1, dg.z1, pw.z1));
    var ox = btm - bb.x0, oz = left - bb.z0;
    var Lb = bb.x1 - bb.x0, Wb = bb.z1 - bb.z0, L = Lb + top + btm, W = Wb + left + right;
    var tanAz = Math.tan((az + mg) * Math.PI / 180), tanEl = Math.tan((el + mg) * Math.PI / 180);
    var h0 = cavF + fcT;
    out.rf = shift(rf, ox, oz); out.dg = shift(dg, ox, oz); out.pw = shift(pw, ox, oz); out.arr = shift(arr, ox, oz);
    out.housing = rect(0, L, 0, W);
    out.L = L; out.W = W; out.Lb = Lb; out.Wb = Wb; out.h0 = h0;
    out.tanAz = tanAz; out.tanEl = tanEl; out.cavF = cavF; out.fcT = fcT; out.radGap = radGap; out.radT = radT; out.b2b = b2b;
    out.dgAlign = 'center'; out.pwAlign = pwrAlign(pwSide, dgSide); out.cavR = cavR;
    // 厚度方向（y）：RF 板天線面 y=0；Digital、PWR 板正面（朝前蓋那一面）同一水平，在 RF 板背面往下 b2b
    var yLow = -(tRf + b2b);
    out.ys = { rf: [-tRf, 0], dg: [yLow - tDg, yLow], pw: [yLow - tPw, yLow], rearIn: -(tRf + cavR), frontIn: cavF };
    // 塑膠窗：陣列四周各外擴 h0·tanθ（前蓋外表面那一層的掃描範圍），超出外殼的部分裁掉
    var winFull = expand(out.arr, h0 * tanEl, h0 * tanAz);
    out.winFull = winFull;
    out.win = inter(winFull, out.housing);
    out.A_win = area(out.win);
    if (!inside(winFull, out.housing, 0.01)) warn.push('塑膠窗（天線陣列四周各外擴 ' + round(h0 * tanEl, 1) + '／' + round(h0 * tanAz, 1) + ' mm）超出外殼，已裁到外殼邊：該邊的金屬外殼也在掃描範圍內');
    // 天線掃描範圍在前腔裡的那一段（前腔頂最寬）：熱往前蓋的元件，凸台從前蓋往下長，不可以落在這裡
    //（塑膠窗比它大：窗裡前蓋根本沒有金屬）。逐顆的檢查在 3D（要知道元件的橫向位置）；這裡只看整片板子
    var keep = expand(out.arr, cavF * tanEl, cavF * tanAz);
    out.keep = keep;
    if (sinks.rf === 'front')
      warn.push('RF 板的熱往前蓋：天線陣列四周（掃描範圍內）前蓋是塑膠窗、不能有凸台 → 陣列底下的元件（BF IC）接不到前蓋；請確認 RF 板的熱源朝向');
    [['dg', 'Digital'], ['pw', 'PWR']].forEach(function (b) {
      if (sinks[b[0]] === 'front' && inter(out[b[0]], keep))
        warn.push(b[1] + ' 板的熱往前蓋，但有一部分在天線掃描範圍裡（離天線陣列不到 ' + round(cavF * tanEl, 1) + ' mm（垂直方向）／' + round(cavF * tanAz, 1) + ' mm（水平方向））：落在那一段的元件凸台會擋到天線');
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

  /* 前蓋每一片鰭片沿長度取樣，算每一點可以長多高（cap，從前蓋外表面算起）：
     在塑膠窗裡 → 沒有鰭片（不取樣）；離窗遠到掃描角管不到 → Infinity。
     回傳 { caps: 由小到大的有限值, pre: 前綴和, nInf, dx, nSamp }，給 capSum 用 */
  /* 前蓋鰭片在 (x, z) 這一點可以長多高（從前蓋外表面算起）：在塑膠窗裡 → -1（沒有鰭片）；掃描角管不到 → Infinity。
     frontCaps（計算）與 3D 的斜切鰭片外形共用這一支 */
  function capAt(lay, x, z) {
    var a = lay.arr, w = lay.win;
    if (w && z >= w.z0 && z <= w.z1 && x >= w.x0 && x <= w.x1) return -1;
    var dz = Math.max(0, a.z0 - z, z - a.z1), ddx = Math.max(0, a.x0 - x, x - a.x1);
    var yz = dz > 0 ? (lay.tanAz > 0 ? dz / lay.tanAz : Infinity) : 0;
    var yx = ddx > 0 ? (lay.tanEl > 0 ? ddx / lay.tanEl : Infinity) : 0;
    var c = Math.max(yz, yx) - lay.h0;
    return isFinite(c) ? Math.max(c, 0) : Infinity;
  }
  function frontCaps(lay, zs) {
    var L = lay.L, n = Math.max(1, Math.ceil(L / STEP)), dx = L / n, caps = [], nInf = 0, nSamp = 0;
    for (var i = 0; i < zs.length; i++) {
      for (var k = 0; k < n; k++) {
        var c = capAt(lay, (k + 0.5) * dx, zs[i]);
        if (c < 0) continue;
        nSamp++;
        if (!isFinite(c)) nInf++; else caps.push(c);
      }
    }
    caps.sort(function (p, q) { return p - q; });
    var pre = new Array(caps.length + 1); pre[0] = 0;
    for (var j = 0; j < caps.length; j++) pre[j + 1] = pre[j] + caps[j];
    return { caps: caps, pre: pre, nInf: nInf, dx: dx, nSamp: nSamp };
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
       - 左右兩組（使用者：中間那道間隙是 HSK 的分隔牆）：依「行」平均分兩半，兩組往兩側各推開牆厚的一半
         （中間間隙＝一般的行間隙＋牆厚）。數量是奇數、行數是奇數或最後一列不滿 → 不分組、不畫牆（提醒）。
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
  /* N 顆 BF IC 排在天線陣列 arr 底下。o＝{ sub:[a,b], wall, split(預設 true), grid:[列, 行, 方向?]（手動指定，可省）, body:{l,w}（本體，可省） }
     回傳 { ok, r, c, sx, sz（每顆負責的單元：沿長度 × 沿寬度）, px, pz（天線單元間距）, tileX, tileZ, empty, split, wall, wallRect,
           bodyAlongZ（本體長邊沿寬度）, bx, bz, chips:[{x, z, row, col}]（由上往下、由左往右）, topX, elemRows, elemCols, cands, warn, note } */
  function bfPlan(N, arr, o) {
    o = o || {};
    N = Math.floor(num(N));
    var sub = bfSub(o.sub), wall = num(o.wall) >= 0 ? num(o.wall) : BF_WALL, wantSplit = o.split !== false;
    var body = o.body && num(o.body.l) > 0 && num(o.body.w) > 0 ? { l: Math.max(num(o.body.l), num(o.body.w)), w: Math.min(num(o.body.l), num(o.body.w)) } : null;
    var out = { ok: false, N: N, sub: sub, wall: wall, warn: [], note: [], chips: [], cands: [] };
    if (!(N > 0) || !arr) return out;
    var aL = arr.x1 - arr.x0, aW = arr.z1 - arr.z0;
    if (!(aL > 0 && aW > 0)) return out;
    var cands = [], c, k;
    for (c = 1; c <= N; c++) {
      var r = Math.ceil(N / c), empty = r * c - N;
      for (k = 0; k < (sub[0] === sub[1] ? 1 : 2); k++) {
        var sx = k ? sub[1] : sub[0], sz = k ? sub[0] : sub[1], px = aL / (r * sx), pz = aW / (c * sz);
        cands.push({ r: r, c: c, o: k, sx: sx, sz: sz, px: px, pz: pz, empty: empty,
                     split: N % 2 === 0 && c % 2 === 0 && empty === 0, sq: Math.abs(Math.log(px / pz)) });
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
    out.bodyAlongZ = tileZ >= tileX;
    if (body) { out.bx = out.bodyAlongZ ? body.w : body.l; out.bz = out.bodyAlongZ ? body.l : body.w; }
    out.cands = cands.slice(0, 8).map(function (x) { return { r: x.r, c: x.c, o: x.o, sx: x.sx, sz: x.sz, px: x.px, pz: x.pz, empty: x.empty, split: x.split }; });
    var zc = (arr.z0 + arr.z1) / 2;
    for (var i = 0; i < q.r; i++) {
      var last = i === q.r - 1, cnt = last ? q.c - q.empty : q.c, off = last ? q.empty / 2 : 0;
      for (var j = 0; j < cnt; j++) {
        var z = arr.z0 + (j + 0.5 + off) * tileZ;
        if (split) z += (j < q.c / 2 ? -1 : 1) * wall / 2;
        out.chips.push({ x: arr.x1 - (i + 0.5) * tileX, z: z, row: i, col: j });
      }
    }
    out.topX = arr.x1 - 0.5 * tileX;
    out.wallRect = split ? rect(arr.x0, arr.x1, zc - wall / 2, zc + wall / 2) : null;
    // 提醒與說明
    if (body && (out.bx + 1 > tileX || out.bz + 1 > tileZ))
      out.warn.push('BF IC 本體 ' + round(body.l, 1) + ' × ' + round(body.w, 1) + ' mm 比每顆負責的子陣列 ' + round(tileX, 1) + ' × ' + round(tileZ, 1) + ' mm 大（每邊至少留 0.5 mm）→ 會重疊：請確認每顆負責幾個天線單元、或天線陣列尺寸');
    if (wantSplit && !split) {
      if (N % 2) out.note.push('BF IC ' + N + ' 顆是奇數，不能平均分左右兩組 → 不分組、不畫分隔牆');
      else if (q.empty) out.note.push('最後一列不滿（' + (q.c - q.empty) + ' / ' + q.c + ' 顆）→ 不分組、不畫分隔牆');
      else out.note.push('這個排法是 ' + q.c + ' 行（奇數），不能平均分左右兩組 → 不分組、不畫分隔牆');
    }
    if (q.sq > Math.log(1.25))
      out.note.push('天線單元的上下／左右間距差 ' + round(Math.exp(q.sq), 2) + ' 倍（' + round(q.px, 2) + ' × ' + round(q.pz, 2) + ' mm）：請確認天線陣列尺寸或每顆負責的單元數');
    return out;
  }

  var api = {
    SIDES: SIDES, SIDE_LABEL: SIDE_LABEL, FH_MAX: FH_MAX,
    SINKS: SINKS, BOARD_SINK_DEF: BOARD_SINK_DEF, BOARD_KEY: BOARD_KEY, boardSink: boardSink, boardOfCat: boardOfCat,
    rect: rect, area: area, inter: inter, expand: expand, inside: inside,
    placeBoard: placeBoard, pwrAlign: pwrAlign, layout: layout,
    finCenters: finCenters, capAt: capAt, frontCaps: frontCaps, capSum: capSum, cappedShare: cappedShare, invert: invert,
    BF_SUB: BF_SUB, BF_WALL: BF_WALL, isBfic: isBfic, bfSub: bfSub, bfPlan: bfPlan
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Fr2Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
