/* 2R（兩條熱路徑）計算核心：twoR.js ＋ ViaCalc.path2Of。node tests/two-r.unit.test.js */
const T = require('../twoR.js'), V = require('../viaCalc.js');
let pass = 0, fail = 0;
const ok = (n, c, x) => { if (c) { pass++; console.log('  ✓ ' + n); } else { fail++; console.log('  ✗ ' + n, x === undefined ? '' : JSON.stringify(x)); } };
const near = (a, b, e) => Math.abs(a - b) <= (e || 1e-6) * Math.max(1, Math.abs(b));

console.log('\n[A] K0／K1 對標準值');
ok('K0(0.1)、K0(1)、K0(2)、K0(5)', near(T.K0(0.1), 2.4270690247, 1e-6) && near(T.K0(1), 0.4210244382, 1e-6) && near(T.K0(2), 0.1138938727, 1e-6) && near(T.K0(5), 0.0036910983, 1e-7));
ok('K1(0.1)、K1(1)、K1(2)、K1(5)', near(T.K1(0.1), 9.8538447809, 1e-6) && near(T.K1(1), 0.6019072302, 1e-6) && near(T.K1(2), 0.1398658818, 1e-6) && near(T.K1(5), 0.0040446134, 1e-7));

console.log('\n[B] 薄板：對有限差分（同一片板子、同一個熱源）');
{
  const bd = { L: 160, W: 120 }, k = 35, t = 2, h = 8, kt = k * t / 1000;
  // 有限差分：2 mm 網格，熱源 8×8 mm 均勻輸入 1 W，SOR
  const d = 2, nx = bd.L / d, nz = bd.W / d, A = d * d * 1e-6, cx = 60, cz = 40, u = new Float64Array(nx * nz), gh = 2 * h * A;
  const src = (i, j) => Math.abs((i + 0.5) * d - cx) < 4 && Math.abs((j + 0.5) * d - cz) < 4;
  let ns = 0; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (src(i, j)) ns++;
  for (let it = 0; it < 4000; it++) for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) {
    let s = src(i, j) ? 1 / ns : 0, c = gh; const at = (a, b) => { if (a >= 0 && b >= 0 && a < nx && b < nz) { s += kt * u[a * nz + b]; c += kt; } };
    at(i - 1, j); at(i + 1, j); at(i, j - 1); at(i, j + 1); u[i * nz + j] += 1.85 * (s / c - u[i * nz + j]);
  }
  const fd = (x, z) => u[Math.floor(x / d) * nz + Math.floor(z / d)], pl = T.plate(k, t, h), q = { x: cx, z: cz };
  const worst = [[100, 40], [140, 100], [20, 20], [61, 101], [5, 115]].map(([x, z]) => { const p = { x: Math.floor(x / d) * d + 1, z: Math.floor(z / d) * d + 1 }; return T.green(p, q, bd, pl, false) / fd(x, z) - 1; });
  ok('離熱源的地方（含板邊、角落）差 < 2%', worst.every(e => Math.abs(e) < 0.02), worst);
  let mean = 0; for (let i = 0; i < nx; i++) for (let j = 0; j < nz; j++) if (src(i, j)) mean += u[i * nz + j] / ns;
  const a = Math.sqrt(64 / Math.PI), self = T.selfR(a, pl) + T.green(q, q, bd, pl, true);
  ok('熱源自己（等溫圓 vs 均勻熱源的平均）差 < 8%', Math.abs(self / mean - 1) < 0.08, { self, mean });
  let sum = 0; for (let x = 1; x < bd.L; x += 2) for (let z = 1; z < bd.W; z += 2) sum += T.green({ x, z }, q, bd, pl, false) * 2 * h * 4e-6;
  ok('能量守恆：板子兩面散掉的熱＝輸入 1 W（±2%）', Math.abs(sum - 1) < 0.02, sum);
}

console.log('\n[C] solveAir：分流');
{
  const bd = { L: 353, W: 161 }, one = [{ P: 2, RA: 3, RB0: 1, a: 4, x: 170, z: 80 }];
  const r = T.solveAir(one, bd, 35, 2, 8)[0], RB = 1 + r.self;
  ok('單獨一顆＝兩個熱阻並聯', near(r.rise, 2 * 3 * RB / (3 + RB), 1e-9) && r.pre === 0, r);
  ok('Tj 比單一路徑低、進 PCB 的熱在 0～P 之間', r.rise < 6 && r.q > 0 && r.q < 2, r);
  ok('PCB 那一側算回同一個 Tj', near(r.board + r.q * 1, r.rise, 1e-9));
  const grid = []; for (let i = 0; i < 8; i++) for (let j = 0; j < 4; j++) grid.push({ P: 2, RA: 3, RB0: 1, a: 4, x: 60 + i * 30, z: 53 + j * 18 });
  const g = T.solveAir(grid, bd, 35, 2, 8), w = Math.max(...g.map(q => q.rise)), qs = g.reduce((s, q) => s + q.q, 0);
  ok('32 顆擠在一起：互相加熱 → 每顆往 PCB 的熱比單獨一顆少、Tj 介於單獨一顆與單一路徑之間', w > r.rise && w < 6 && g.every(q => q.q < r.q) && qs > 0, { w, one: r.rise, qs });
  ok('最熱的是中間那幾顆（不是角落）', g[13].rise > g[0].rise);
  const s2 = T.solveAir(grid.map(q => ({ ...q, P: 4 })), bd, 35, 2, 8);
  ok('功耗加倍 → 溫降加倍（線性）', near(s2[5].rise, 2 * g[5].rise, 1e-9));
  const k0 = T.solveAir(one, bd, 0.001, 2, 8)[0];
  ok('PCB 幾乎不導熱 → 回到單一路徑', k0.rise > 5.9 && k0.rise < 6, k0.rise);
  ok('位置重疊也不發散', T.solveAir([one[0], { ...one[0] }], bd, 35, 2, 8).every(q => isFinite(q.rise) && q.rise < 6));
}

console.log('\n[D] balance：兩面散熱器互相牽制');
{
  const P = 5, RA = 2, RB = 4, c = 40, inf = Infinity;
  const slack = th => c - RA * T.splitTim(P, RA, RB, th.front - th.rear) - th.rear;
  const a = T.balance({ rear: inf, front: inf }, slack);
  ok('兩面都沒有自己的瓶頸 → 兩面同溫、剛好到限溫', near(a.rear, a.front) && near(slack(a), 0, 1e-6) && a.bind, a);
  const b = T.balance({ rear: inf, front: 20 }, slack);
  ok('前蓋自己的瓶頸比較嚴 → 前蓋照自己的、後殼可以再高一點', b.front === 20 && b.rear > a.rear && near(slack(b), 0, 1e-6), b);
  const d = T.balance({ rear: 10, front: 12 }, slack);
  ok('兩面自己的瓶頸都比較嚴 → 不必往下壓', d.rear === 10 && d.front === 12 && !d.bind);
  ok('壓到環溫也不夠 → 0', T.balance({ rear: inf, front: inf }, () => -1).rear === 0);
}

console.log('\n[E] ViaCalc.path2Of：使用者逐顆選（spec.path2），工具只提示');
{
  const via = { epadSize: '6*6', via: { fill: 'epoxy' } }, rth = [{ type: 'JC_top', value: 1.2 }, { type: 'JC_bot', value: '0.4', primary: true }];
  const c = { Component: 'BF IC', Board_Type: 'IC top', Rth: rth, TV_Qty: 40, TV_ID_mil: 10 }, S = x => ({ BF_IC: Object.assign({}, via, x) });
  const p = V.path2Of(c, S());
  ok('沒選 → 單一路徑；兩面都有 θJC＋有 via → 只提示', !p.on && !p.want && p.suggest && !p.text, p);
  ok('沒選、缺一面 θJC → 不提示', !V.path2Of({ ...c, Rth: rth.slice(0, 1) }, S()).suggest);
  ok('沒打 via（N/A）→ 不提示', !V.path2Of({ ...c, TV_Qty: 'N/A', TV_ID_mil: 'N/A' }, S()).suggest);
  const q = V.path2Of(c, S({ path2: 'air' }));
  ok("選 'air' → 兩條路徑、另一面 θJC,bottom", q.on && q.to === 'air' && q.theta === 0.4 && q.face === 'bot' && q.via.ok && !q.suggest, q);
  ok("選 'tim'", (r => r.on && r.to === 'tim')(V.path2Of(c, S({ path2: 'tim' }))));
  ok('選了但沒打 via → 算不出來、寫原因', (r => r.want && !r.on && r.reason === 'novia')(V.path2Of({ ...c, TV_Qty: 'N/A', TV_ID_mil: 'N/A' }, S({ path2: 'air' }))));
  ok('選了但缺一面 θJC', (r => !r.on && r.reason === 'theta' && /θJC,bottom/.test(r.text))(V.path2Of({ ...c, Rth: rth.slice(0, 1) }, S({ path2: 'air' }))));
  ok('via 標「暫不納入熱流評估」', V.path2Of(c, { BF_IC: { ...via, path2: 'air', via: { ...via.via, skip: true } } }).reason === 'novia');
  ok('有填數量與內徑、設計不完整 → 仍算，標用通用值', (r => r.on && r.viaGeneric)(V.path2Of(c, { BF_IC: { path2: 'air' } })));
  const u = { ...c, Board_Type: 'Thermal Via' };
  ok('主路徑 Thermal Via：不提示、air 不成立、tim → 頂面 θJC,top', !V.path2Of(u, S()).suggest && V.path2Of(u, S({ path2: 'air' })).reason === 'air-top'
    && (r => r.on && r.face === 'top' && r.theta === 1.2)(V.path2Of(u, S({ path2: 'tim' }))));
  ok('Metal Face／None、不認得的值、空的輸入 → 單一路徑', V.path2Of({ ...c, Board_Type: 'Metal Face' }, S({ path2: 'air' })).reason === 'path'
    && !V.path2Of(c, S({ path2: 'xx' })).want && !V.path2Of({}, null).on);
  ok('第三個參數（AI-Thermal 畫面上的主散熱路徑）優先', V.path2Of({ ...c, Board_Type: 'None' }, S({ path2: 'air' }), 'IC top').on);
}
console.log('\n[K] PCB 沿板面方向的等效 K（pcbKOf）');
{
  const S = (n, o) => ({ RF: { n, out: 1, in: 0.5, cu: 60, ...o } }), K = (n, t, o) => V.pcbKOf(S(n, o), { RF: t }, 'rf').k, near = (a, b) => Math.abs(a - b) < 0.05;
  ok('手算對照：1.6 mm 的 2／4／6／8／10／12 層', [[2, 10.4], [4, 15.4], [6, 20.5], [8, 25.5], [10, 30.6], [12, 35.6]].every(([n, k]) => Math.abs(K(n, 1.6) - k) < 0.1), [2, 4, 6, 8, 10, 12].map(n => K(n, 1.6)));
  ok('同樣 12 層、2.4 mm → 23.9（板子越厚 K 越低）；K × t 幾乎不變', Math.abs(K(12, 2.4) - 23.9) < 0.1 && Math.abs(K(12, 2.4) * 2.4 / (K(12, 1.6) * 1.6) - 1) < 0.01, K(12, 2.4));
  ok('殘銅率 100% 且全是銅時趨近 385', near(V.pcbKOf({ RF: { n: 2, out: 1, in: 1, cu: 100 } }, { RF: 0.0700001 }, 'RF').k, 385));
  ok('直接填的數字照用、沒設定 → null、不認得 → bad', V.pcbKOf({ RF: 42 }, {}, 'RF').k === 42 && V.pcbKOf({}, {}, 'RF') === null && V.pcbKOf(null, null, 'RF') === null && V.pcbKOf({ RF: 'x' }, {}, 'RF').bad && V.pcbKOf({ RF: { n: 4 } }, {}, 'RF').bad);
  ok('沒板厚／銅比板子厚 → k 是 null、寫原因', /板厚/.test(V.pcbKOf(S(12), {}, 'RF').why) && V.pcbKOf(S(20, { in: 3, out: 3 }), { RF: 1.6 }, 'RF').k === null);
}
console.log(`\n結果：${pass} 通過、${fail} 失敗`);
process.exit(fail ? 1 : 0);
