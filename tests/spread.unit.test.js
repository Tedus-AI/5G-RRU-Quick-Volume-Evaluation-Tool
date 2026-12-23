/* 基座擴散熱阻的計算核心（spread.js，純函式）：node tests/spread.unit.test.js */
const S = require('../spread.js');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✅ ' + n); } else { fail++; console.log('  ❌ ' + n + (x !== undefined ? '  → ' + JSON.stringify(x).slice(0, 600) : '')); } };
const near = (a, b, e) => Math.abs(a - b) <= e;
const base = o => Object.assign({ L: 450, W: 400, kb: 200, t: 6, G: 12, kf: 200, tf: 1.2, pitch: 14.7, eta: 0.86, fin: () => 85, src: [{ x: 220, z: 300, l: 230, w: 60, q: 160 }] }, o);

console.log('[A] 平均熱源＝原本的算法');
{ const r = S.solve(base({ src: [{ x: 225, z: 200, l: 450, w: 400, q: 160 }] }));
  ok('整片均勻發熱 → 平均溫升 Q ÷ G、擴散溫差 0', near(r.mean, 160 / 12, 1e-9) && near(r.s[0], 0, 1e-4) && r.max - r.min < 1e-3, [r.mean, r.s, r.max, r.min]); }

console.log('[B] 能量守恆、解析解');
{ const r = S.solve(base()), x = Array.from(r.x), a = 1 / (r.nx * r.nz);
  ok('散掉的熱＝熱源（he 均勻時整片平均離平均＝0）', near(x.reduce((s, v) => s + v * a, 0), r.mean, 1e-4), [x.reduce((s, v) => s + v * a, 0), r.mean]);
  // 一維：只有寬度方向有變化（熱源沿長度鋪滿）→ 餘弦級數解析解
  const W = 0.4, L = 0.45, kt = 200 * 0.006, he = 12 / (L * W), z0 = 0.27, z1 = 0.33, Q = 160, q0 = Q / (L * (z1 - z0));
  let s = 0; for (let n = 1; n < 4000; n++) { const b = n * Math.PI / W, an = 2 / W * q0 * (Math.sin(b * z1) - Math.sin(b * z0)) / b; s += an / (kt * b * b + he) * (Math.sin(b * z1) - Math.sin(b * z0)) / b / (z1 - z0); }
  const r1 = S.solve(base({ cell: 4, src: [{ x: 225, z: 300, l: 450, w: 60, q: 160 }] }));
  ok('窄帶熱源的擴散溫差＝餘弦級數解析解（1% 內）', near(r1.s[0], s, s * 0.01), [r1.s[0], s]); }

console.log('[C] 方向對不對');
{ const sp = o => S.solve(base(o)).s[0];
  ok('K 越高擴散溫差越小', sp({ kb: 96 }) > sp({ kb: 200 }) && sp({ kb: 200 }) > sp({ kb: 1500 }) && sp({ kb: 1500 }) > 0, [96, 200, 1500].map(kb => sp({ kb })));
  ok('基座越厚越小', sp({ t: 10 }) < sp({ t: 6 }));
  ok('偏一側比放中間大', sp({}) > sp({ src: [{ x: 220, z: 200, l: 230, w: 60, q: 160 }] }) * 1.2);
  ok('熱源放大一倍 → 溫差剛好兩倍（線性）', near(sp({ src: [{ x: 220, z: 300, l: 230, w: 60, q: 320 }] }), 2 * sp({}), 1e-3));
  const two = S.solve(base({ src: [{ x: 220, z: 300, l: 230, w: 60, q: 160 }, { x: 60, z: 40, l: 20, w: 20, q: 0.5 }] }));
  ok('離熱源遠的小元件：正下方比平均冷（負的）', two.s[1] < 0, two.s);
  ok('左右對稱：鏡射熱源結果一樣', near(sp({}), sp({ src: [{ x: 220, z: 100, l: 230, w: 60, q: 160 }] }), 1e-3)); }

console.log('[D] 禁長區域、塑膠窗');
{ const a = S.solve(base()), b = S.solve(base({ fin: (x, z) => z > 250 ? 0 : 85 }));
  ok('總熱導固定：熱源那一側沒有鰭片 → 平均不變、熱源下方更熱', near(a.mean, b.mean, 1e-9) && b.s[0] > a.s[0] + 1, [a.s[0], b.s[0]]);
  const w = S.solve(base({ metal: (x, z) => !(x > 100 && x < 350 && z > 250 && z < 350), cool: () => true }));
  ok('窗裡沒有金屬 → NaN；熱源落在窗裡 → 移到最近的金屬，熱量不會不見', w.ok && Number.isNaN(w.T[Math.floor(300 / 400 * w.nz) * w.nx + Math.floor(220 / 450 * w.nx)]) && near(w.mean, 160 / 12, 1e-9) && isFinite(w.s[0]), [w.s, w.mean]); }

console.log('[E] 格子加密、缺資料');
{ const chips = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) chips.push({ x: 108 + i * 31, z: 280 + j * 18, l: 13, w: 9, q: 5.04 });
  const m = (kb, cell) => Math.max(...S.solve(base({ kb, cell, src: chips })).s);
  [96, 200, 1500].forEach(kb => ok('K ' + kb + '：8 mm 格子跟 4 mm 比差 3% 內', near(m(kb), m(kb, 4), m(kb, 4) * 0.03), [m(kb), m(kb, 4)]));
  ok('缺 K 或散熱面積 → ok:false、不丟例外', !S.solve(base({ kb: 0 })).ok && !S.solve(base({ G: 0 })).ok && !S.solve(base({ cool: () => false, fin: () => 0 })).ok); }

console.log('[G] 直接解（餘弦轉換）＝疊代解（共軛梯度）');
{ let mx = 0, its = 0, n = 0; let sd = 7; const r = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (let i = 0; i < 40; i++) { const o = base({ L: 200 + r() * 400, W: 150 + r() * 300, kb: [96, 200, 1500][i % 3], t: 4 + r() * 8, src: Array.from({ length: 1 + i % 6 }, () => ({ x: r() * 500, z: r() * 400, l: 5 + r() * 60, w: 5 + r() * 60, q: r() * 60 })) });
    const a = S.solve(o), b = S.solve(Object.assign({ cg: true }, o)); n += a.it === 0 ? 1 : 0; its += b.it; a.s.forEach((v, k) => { mx = Math.max(mx, Math.abs(v - b.s[k])); }); mx = Math.max(mx, Math.abs(a.max - b.max)); }
  ok('40 組隨機尺寸、熱源：兩種解法差不到 0.01 °C，而且真的走了不同的路', mx < 0.01 && n === 40 && its > 400, [mx, n, its]);
  const z = S.solve(base({ fin: (x, y) => y > 250 ? 0 : 85 })); ok('有禁長區域（不均勻）→ 自動改用疊代', z.ok && z.it > 0, z.it); }

console.log('[F] fixedPoint（遞減函式的 f(x)＝x）');
{ let n = 0; const f = x => { n++; return 60 + 2000 / (x + 20); }, r = S.fixedPoint(f, 60, 400, 0.01);
  ok('收斂、次數少', near(r.x, f(r.x), 0.02) && r.n <= 7, [r, n]);
  const h = S.fixedPoint(() => 400, 60, 400, 0.05); ok('做不出來（一直要到上限）→ 停在上限、只試幾次', h.x === 400 && h.n <= 3, h);
  const osc = S.fixedPoint(x => 4000 / x, 10, 400, 0.01); ok('原地疊代會來回跳的也收斂', near(osc.x, Math.sqrt(4000), 0.05), osc); }

ok('offCentre：重心離中線的比例', near(S.offCentre([{ z: 300, q: 1 }], 400), 0.25, 1e-9) && S.offCentre([], 400) === 0);
console.log(`\n結果：${pass} 通過、${fail} 失敗`); process.exit(fail ? 1 : 0);
