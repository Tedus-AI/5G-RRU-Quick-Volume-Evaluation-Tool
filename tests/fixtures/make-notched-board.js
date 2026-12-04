/* 產生測試用的合成 DXF（不是公司資料）：node tests/fixtures/make-notched-board.js
 * PCB 寬 250（x）× 長 350（y），左下角在 (100, 50)，I/O 端在下（y＝50）。
 * 四個角被螺絲孔閃避吃掉（凹進去的 1/4 圓，r 8），兩條長邊中間各一個半圓缺口（r 6）—— 跟使用者實際的板子一樣，角上沒有線可以點。
 * PA 絲印 20 × 10 × 4 顆：中心高度 252.1、從散熱器側看的橫向 34.25／94.75／155.25／215.75。
 * PCB 鎖附孔 8 個（Ø3.3＋焊盤 Ø6.5）、干擾的小孔 Ø2.0 × 2（④ 螺絲孔與缺口用）。 */
'use strict';
const fs = require('fs'), path = require('path');
const X0 = 100, Y0 = 50, W = 250, L = 350, RC = 8, RM = 6, YM = Y0 + L / 2;
const ents = [];
const line = (layer, x1, y1, x2, y2) => ents.push(['LINE', layer, [10, x1], [20, y1], [11, x2], [21, y2]]);
const arc = (layer, cx, cy, r, a0, a1) => ents.push(['ARC', layer, [10, cx], [20, cy], [40, r], [50, a0], [51, a1]]);
const circle = (layer, cx, cy, r) => ents.push(['CIRCLE', layer, [10, cx], [20, cy], [40, r]]);
const rect = (layer, cx, cy, w, h) => { const a = cx - w / 2, b = cy - h / 2, c = cx + w / 2, d = cy + h / 2; line(layer, a, b, c, b); line(layer, c, b, c, d); line(layer, c, d, a, d); line(layer, a, d, a, b); };
// 板框（BG_OUTLINE）：直線＋缺口圓弧，端點相接
const O = 'BG_OUTLINE', XR = X0 + W, YT = Y0 + L;
line(O, X0 + RC, Y0, XR - RC, Y0);                 // I/O 端
arc(O, XR, Y0, RC, 90, 180);                        // 右下角缺口
line(O, XR, Y0 + RC, XR, YM - RM); arc(O, XR, YM, RM, 90, 270); line(O, XR, YM + RM, XR, YT - RC);
arc(O, XR, YT, RC, 180, 270);                       // 右上角
line(O, XR - RC, YT, X0 + RC, YT);                  // 遠端
arc(O, X0, YT, RC, 270, 360);                       // 左上角
line(O, X0, YT - RC, X0, YM + RM); arc(O, X0, YM, RM, 270, 90); line(O, X0, YM - RM, X0, Y0 + RC);
arc(O, X0, Y0, RC, 0, 90);                          // 左下角
// 螺絲孔（缺口的圓心）
[[X0, Y0], [XR, Y0], [XR, YT], [X0, YT], [X0, YM], [XR, YM]].forEach(([x, y]) => circle('00-SCRW', x, y, 2));
// 屏蔽罩外框與隔牆（0 圖層；隔牆碰到外框中段＝T 字接）
rect('0', X0 + W / 2, YT - 57, W - 8, 106); [1, 2, 3].forEach(i => line('0', X0 + 4 + i * (W - 8) / 4, YT - 110, X0 + 4 + i * (W - 8) / 4, YT - 4));
// PA：絲印 20 × 10、焊盤
[34.25, 94.75, 155.25, 215.75].forEach(w => {
  rect('PG_SILKSCREEN_TOP', X0 + w, Y0 + 252.1, 20, 10);
  for (let k = 0; k < 5; k++) { rect('PIN_TOP', X0 + w - 8 + k * 4, Y0 + 252.1 - 7, 1.6, 2); rect('PIN_TOP', X0 + w - 8 + k * 4, Y0 + 252.1 + 7, 1.6, 2); }
});
// 一顆 FPGA（數位區）
rect('PG_SILKSCREEN_TOP', X0 + 120, Y0 + 90, 35, 35);
// PCB 鎖附孔（④ 螺絲孔與缺口）：鑽孔 Ø3.3（DRILL）＋焊盤 Ø6.5（PIN_TOP，同心）；[橫向 w, 高度 h]
const HOLES = [[8, 240], [64.5, 240], [125, 240], [185.5, 240], [242, 240], [12, 12], [238, 12], [125, 120]];
HOLES.forEach(([w, h]) => { circle('DRILL', X0 + w, Y0 + h, 1.65); circle('PIN_TOP', X0 + w, Y0 + h, 3.25); });
// 干擾：Ø2.0 的小孔（不是鎖附孔，預設不採用）
[[60, 60], [190, 60]].forEach(([w, h]) => circle('DRILL', X0 + w, Y0 + h, 1));
ents.push(['POINT', 'Defpoints', [10, 0], [20, 0]]);

const layers = ['0', O, '00-SCRW', 'PG_SILKSCREEN_TOP', 'PIN_TOP', 'Defpoints', 'DRILL'];
const out = [];
const put = (c, v) => out.push(String(c), String(v));
put(0, 'SECTION'); put(2, 'HEADER'); put(9, '$ACADVER'); put(1, 'AC1009'); put(9, '$INSUNITS'); put(70, 4); put(0, 'ENDSEC');
put(0, 'SECTION'); put(2, 'TABLES'); put(0, 'TABLE'); put(2, 'LAYER'); put(70, layers.length);
layers.forEach((n, i) => { put(0, 'LAYER'); put(2, n); put(70, 0); put(62, [7, 2, 5, 3, 1, 8, 4][i]); put(6, 'CONTINUOUS'); });
put(0, 'ENDTAB'); put(0, 'ENDSEC');
put(0, 'SECTION'); put(2, 'ENTITIES');
ents.forEach(([t, layer, ...gs]) => { put(0, t); put(8, layer); gs.forEach(([c, v]) => put(c, v)); });
put(0, 'ENDSEC'); put(0, 'EOF');
fs.writeFileSync(path.join(__dirname, 'notched-board.dxf'), out.join('\n') + '\n');
console.log('wrote notched-board.dxf: ' + ents.length + ' entities');
