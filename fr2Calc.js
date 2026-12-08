/* fr2Calc.js — FR2（毫米波）疊板＋雙面散熱的幾何核心（純函式，畫面、計算與測試共用）
 *
 * FR2 的整機跟 FR1 完全不同：沒有腔體濾波器；RF 板與 Digital 板拆開、用板對板連接器接起來（上下疊板，
 * 兩片只在連接器附近重疊）；PWR 是另一片小板。散熱分兩面（使用者的參考案）：
 *   後殼（RF 板背面）：RF 的熱，內部帶熱管把熱攤到整個後殼的鰭片 → 模型把後殼視為均溫（同 FR1 的單一散熱器）。
 *   前蓋（天線面）：Digital＋PWR 的熱；天線陣列前方、掃描角範圍內不可以有金屬 → 那一塊是塑膠天線罩（塑膠窗），
 *                  窗旁邊的鰭片照掃描角自動斜切（高度上限＝離陣列的距離 ÷ tan(掃描角)），斜切後的面積照樣算進去。
 *   兩面之間不互相傳熱（各自一顆散熱器）。
 *
 * 座標（mm）：x＝沿整機長度、0 在 I/O 端（吊掛時的下方）；z＝沿寬度、0 在左邊（從天線面看、I/O 端朝下）；
 *   y＝厚度方向、0 在 RF 板的天線面（天線陣列所在的平面），往前（天線面）為正。
 * 疊構（由後往前）：後鰭片 → 後殼基板 t_base → 後腔 cav_r → RF 板 t_rf → [y=0 天線面] → 前腔 cav_f
 *   （Digital 板在 y = b2b 處、元件頂到前蓋）→ 前蓋 fc_t（外表面 h0 = cav_f + fc_t）→ 前鰭片；
 *   塑膠窗：天線罩內面在 y = rad_gap、厚 rad_t。
 * 掃描角：水平（方位）沿寬度 z、垂直（仰角）沿長度 x。陣列外一點離陣列 (dx, dz)，金屬可以到的高度
 *   y < max(dz / tan(θaz), dx / tan(θel))（θ ＝ 掃描角 ＋ 角度餘裕）；塑膠窗 ＝ 陣列四周各外擴 h0·tanθ。
 */
(function (root) {
  'use strict';

  var SIDES = ['left', 'right', 'top', 'bottom'];
  var SIDE_LABEL = { left: '左', right: '右', top: '上（遠離 I/O 端）', bottom: '下（I/O 端）' };
  var FH_MAX = 400;          // 前蓋鰭片高的搜尋上限（mm）；面積到這裡還不夠 → 做不出來
  var STEP = 1;              // 前蓋鰭片沿長度的取樣間距（mm）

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

  /* 整機排列＋疊構檢查。p＝參數（global_params 的 fr2_* 與 Top/Btm/Left/Right），t＝{rf, dg}＝RF／Digital 板厚。
     回傳 { err:[{key, why}], warn:[文字], rf, dg, pw, arr, win, L, W, Lb, Wb, A_win, h0, tanAz, tanEl, … }
     err 有東西＝參數不合理（擋計算，同參數控制台的其他檢查）；warn＝只提醒。座標已換成外殼座標（含防水邊距）。 */
  function layout(p, t) {
    var err = [], warn = [];
    var g = function (k) { return num(p[k]); };
    var Lrf = g('fr2_rf_L'), Wrf = g('fr2_rf_W'), Ldg = g('fr2_dg_L'), Wdg = g('fr2_dg_W'), Lpw = g('fr2_pw_L'), Wpw = g('fr2_pw_W');
    var ov = g('fr2_ov'), dgSide = String(p.fr2_dg_side || ''), pwSide = String(p.fr2_pw_side || '');
    var b2b = g('fr2_b2b'), cavF = g('fr2_cav_f'), fcT = g('fr2_fc_t');
    var antL = g('fr2_ant_L'), antW = g('fr2_ant_W'), antDx = g('fr2_ant_dx') || 0, antDz = g('fr2_ant_dz') || 0;
    var az = g('fr2_scan_az'), el = g('fr2_scan_el'), mg = g('fr2_scan_mg') || 0;
    var radGap = g('fr2_rad_gap'), radT = g('fr2_rad_t');
    var top = g('Top') || 0, btm = g('Btm') || 0, left = g('Left') || 0, right = g('Right') || 0;
    var tRf = num(t && t.rf), tDg = num(t && t.dg);
    var out = { err: err, warn: warn };

    if (SIDES.indexOf(dgSide) < 0) err.push({ key: 'fr2_dg_side', why: '請選 Digital 板在 RF 板的哪一邊' });
    if (SIDES.indexOf(pwSide) < 0) err.push({ key: 'fr2_pw_side', why: '請選 PWR 板在 RF 板的哪一邊' });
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
    if (b2b >= 0 && cavF > 0 && tDg > 0 && cavF < b2b + tDg)
      err.push({ key: 'fr2_cav_f', why: '前腔深度 ' + cavF + ' mm 放不下 Digital 板：板對板高度 ' + b2b + ' ＋ Digital 板厚 ' + tDg + ' ＝ ' + round(b2b + tDg, 2) + ' mm' });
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
    out.dgAlign = 'center'; out.pwAlign = pwrAlign(pwSide, dgSide);
    // 塑膠窗：陣列四周各外擴 h0·tanθ（前蓋外表面那一層的掃描範圍），超出外殼的部分裁掉
    var winFull = expand(out.arr, h0 * tanEl, h0 * tanAz);
    out.winFull = winFull;
    out.win = inter(winFull, out.housing);
    out.A_win = area(out.win);
    if (!inside(winFull, out.housing, 0.01)) warn.push('塑膠窗（天線陣列四周各外擴 ' + round(h0 * tanEl, 1) + '／' + round(h0 * tanAz, 1) + ' mm）超出外殼，已裁到外殼邊：該邊的金屬外殼也在掃描範圍內');
    // 前腔裡的板子（含元件，最高到前腔頂 cav_f）不可以伸進掃描範圍
    var keep = expand(out.arr, cavF * tanEl, cavF * tanAz);
    [['Digital', out.dg], ['PWR', out.pw]].forEach(function (b) {
      if (inter(b[1], keep)) warn.push(b[0] + ' 板（含元件，最高到前腔頂 ' + cavF + ' mm）伸進天線掃描範圍：板邊離天線陣列至少要 ' + round(cavF * tanEl, 1) + ' mm（垂直方向）／' + round(cavF * tanAz, 1) + ' mm（水平方向）');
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
  function frontCaps(lay, zs) {
    var L = lay.L, n = Math.max(1, Math.ceil(L / STEP)), dx = L / n, caps = [], nInf = 0, nSamp = 0;
    var a = lay.arr, w = lay.win, h0 = lay.h0;
    for (var i = 0; i < zs.length; i++) {
      var z = zs[i], dz = Math.max(0, a.z0 - z, z - a.z1);
      var inWinZ = w && z >= w.z0 && z <= w.z1;
      for (var k = 0; k < n; k++) {
        var x = (k + 0.5) * dx;
        if (inWinZ && x >= w.x0 && x <= w.x1) continue;
        nSamp++;
        var ddx = Math.max(0, a.x0 - x, x - a.x1);
        var yz = dz > 0 ? (lay.tanAz > 0 ? dz / lay.tanAz : Infinity) : 0;
        var yx = ddx > 0 ? (lay.tanEl > 0 ? ddx / lay.tanEl : Infinity) : 0;
        var c = Math.max(yz, yx) - h0;
        if (!isFinite(c)) nInf++; else caps.push(Math.max(c, 0));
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

  var api = {
    SIDES: SIDES, SIDE_LABEL: SIDE_LABEL, FH_MAX: FH_MAX,
    rect: rect, area: area, inter: inter, expand: expand, inside: inside,
    placeBoard: placeBoard, pwrAlign: pwrAlign, layout: layout,
    finCenters: finCenters, frontCaps: frontCaps, capSum: capSum, cappedShare: cappedShare, invert: invert
  };
  if (typeof module !== 'undefined' && module.exports) module.exports = api;
  root.Fr2Calc = api;
})(typeof window !== 'undefined' ? window : globalThis);
