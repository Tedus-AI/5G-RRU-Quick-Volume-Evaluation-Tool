/* ═══════════════════════════════════════════════════════════════════════════════════════
   FR2（毫米波）3D 模擬視圖 —— ES module，工具在 FR2 專案打開 3D 頁時才載入（import()）
   ───────────────────────────────────────────────────────────────────────────────────────
   - FR1 的 viewer3d.js 一行都不動；這支只畫 FR2 的結構（使用者的參考案）：
       後殼（基板＋外框牆＋凸台＋BF IC 分隔牆＋鰭片）＋熱管（埋在後殼基板）
       RF 板（背面＝元件、BF IC 陣列；正面＝天線單元）＋板對板連接器＋Digital 板（前腔）＋PWR 板（跟 RF 板邊貼邊）
       前蓋（塑膠窗開口＋凸台＋鰭片：窗旁照掃描角自動斜切）＋塑膠天線罩
   - 資料只由工具餵（RRU3DFR2.update(data, hooks)，見檔尾）：參數控制台＋computeAllFr2 的結果（lay、兩面散熱器、熱管）
     ＋元件（每列的溫度）＋BF IC 的排法（工具算好的 fr2BfPlan：Fr2Calc.bfPlan，3D 不自己排、不自己算熱）。
   - 使用者在這一頁的調整（BF IC：每顆負責幾個天線單元、分隔牆厚、左右兩組、手動排法）交給工具（hooks.onEdit），
     工具存成專案的 layout3d_fr2、重算（BF IC 的元件相對高度＝最上面那一列，會跟著變）；按「💾 儲存專案」才寫進資料庫。
   - 樣式全部限定在 .f3d、id 一律 f3d- 前綴；查 DOM 一律 ROOT.querySelector（同 viewer3d.js 的規則）。
   - 看 CLAUDE.md「FR2 3D 模擬視圖」一節再改。
   座標（mm，同 fr2Calc.js）：x＝長度（0 在 I/O 端）、z＝寬度（從天線面看 0 在左）、y＝厚度（0 在 RF 板的天線面，往前為正）。
   three.js 的座標＝(x − L/2, y, z − W/2)：模型躺著放、天線面朝上。
   ═══════════════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const F3D_CSS = `
.f3d{color-scheme:dark;--chrome:#0f141a;--chrome2:#151c24;--chrome3:#1b2430;--line:#26323f;--line2:#334255;
  --ink:#e6ecf2;--ink2:#a3b3c4;--ink3:#71849a;--accent:#1fc6d2;--warn:#f0b43c;--bad:#ff8f8f;
  --ui:"Barlow","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif;--mono:"IBM Plex Mono","JetBrains Mono","Noto Sans TC",ui-monospace,monospace;
  margin:0;background:var(--chrome);color:var(--ink);font:14px/1.5 var(--ui);padding:10px 12px;box-sizing:border-box;border-radius:12px;
  container:f3d / inline-size;text-align:left;}
.f3d [hidden]{display:none!important;}
.f3d *,.f3d *::before,.f3d *::after{box-sizing:border-box;}
.f3d h3,.f3d p,.f3d ul{margin:0;}
.f3d button,.f3d input,.f3d select{margin:0;box-shadow:none;text-transform:none;letter-spacing:normal;font-family:var(--ui);}
.f3d label{display:inline;margin:0;font-weight:inherit;}
.f3d .app{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:10px;height:max(580px,calc(100vh - 300px));}
.f3d .stage{position:relative;min-height:440px;border-radius:10px;overflow:hidden;border:1px solid var(--line);
  background:radial-gradient(120% 90% at 50% 35%,#f4f6f8 0%,#e3e8ed 62%,#cfd6dd 100%);}
.f3d #f3d-cv{display:block;width:100%;height:100%;touch-action:none;}
.f3d .tools{position:absolute;left:10px;top:10px;right:10px;display:flex;flex-wrap:wrap;gap:8px;pointer-events:none;}
.f3d .tgrp{pointer-events:auto;display:inline-flex;align-items:center;gap:2px;background:rgba(15,20,26,0.86);border:1px solid rgba(255,255,255,0.08);border-radius:9px;padding:3px;}
.f3d .tgrp .cap{font:600 0.66rem var(--ui);letter-spacing:0.1em;color:var(--ink3);padding:0 6px 0 7px;}
.f3d .tbtn{appearance:none;border:0;background:transparent;color:var(--ink2);font:600 0.78rem var(--ui);padding:5px 9px;border-radius:6px;cursor:pointer;white-space:nowrap;}
.f3d .tbtn:hover{color:var(--ink);background:rgba(255,255,255,0.06);}
.f3d .tbtn[aria-pressed="true"]{color:#04262a;background:var(--accent);}
.f3d .tbtn:focus-visible,.f3d .side button:focus-visible,.f3d .side input:focus-visible,.f3d .side select:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .hint{position:absolute;left:10px;bottom:8px;font-size:0.72rem;color:#3d4b5a;background:rgba(255,255,255,0.78);border-radius:6px;padding:2px 8px;pointer-events:none;}
.f3d .pname{position:absolute;right:14px;bottom:6px;font:800 21px "Arial Rounded MT Bold","Nunito","Noto Sans TC",sans-serif;font-synthesis:none;color:#1f6fd6;
  text-shadow:0 1px 0 #0f4a9a,0 2px 0 #0d3f84,0 3px 0 #0b356e,0 -1px 0 rgba(255,255,255,0.7);pointer-events:none;max-width:60%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.f3d .tip{position:absolute;pointer-events:none;z-index:5;background:rgba(15,20,26,0.94);color:var(--ink);border:1px solid var(--line2);border-radius:8px;
  padding:7px 10px;font-size:0.78rem;line-height:1.45;max-width:320px;box-shadow:0 6px 18px rgba(0,0,0,0.3);}
.f3d .tip b{color:#fff;}
.f3d .tip .mut{color:var(--ink3);}
.f3d .tip .num{font-family:var(--mono);}
.f3d .loading{position:absolute;inset:0;display:grid;place-items:center;color:#3d4b5a;font-size:0.9rem;}
.f3d .side{min-height:0;overflow:auto;background:var(--chrome2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;}
.f3d .side section{border-bottom:1px solid var(--line);padding:8px 0 10px;}
.f3d .side section:last-child{border-bottom:0;}
.f3d .side h3{font:700 0.82rem var(--ui);letter-spacing:0.03em;color:var(--ink);margin-bottom:6px;display:flex;align-items:center;gap:6px;}
.f3d .side h3 small{font-weight:500;color:var(--ink3);font-size:0.72rem;}
.f3d .kv{display:grid;grid-template-columns:auto 1fr;gap:2px 10px;font-size:0.8rem;}
.f3d .kv dt{color:var(--ink2);}
.f3d .kv dd{margin:0;text-align:right;font-family:var(--mono);color:var(--ink);}
.f3d .parts{display:grid;grid-template-columns:1fr 1fr;gap:3px 10px;font-size:0.8rem;}
.f3d .parts label{display:flex;align-items:center;gap:6px;cursor:pointer;color:var(--ink2);}
.f3d .parts label:hover{color:var(--ink);}
.f3d .parts input{accent-color:var(--accent);}
.f3d .row{display:flex;align-items:center;gap:8px;font-size:0.8rem;margin:5px 0;color:var(--ink2);}
.f3d .row > span:first-child{flex:1;}
.f3d .row input[type=number]{width:54px;background:var(--chrome);color:var(--ink);border:1px solid var(--line2);border-radius:5px;padding:2px 5px;font:500 0.8rem var(--mono);text-align:right;}
.f3d .row select{background:var(--chrome);color:var(--ink);border:1px solid var(--line2);border-radius:5px;padding:2px 4px;font-size:0.78rem;max-width:200px;}
.f3d .row .x{color:var(--ink3);}
.f3d .note{font-size:0.75rem;color:var(--ink3);line-height:1.45;margin-top:5px;}
.f3d .note b{color:var(--ink2);}
.f3d .warn{font-size:0.75rem;color:var(--warn);line-height:1.45;margin-top:5px;}
.f3d .bad{font-size:0.75rem;color:var(--bad);line-height:1.45;margin-top:5px;}
.f3d .mini{appearance:none;border:1px solid var(--line2);background:var(--chrome3);color:var(--ink2);font:600 0.74rem var(--ui);border-radius:6px;padding:3px 9px;cursor:pointer;}
.f3d .mini:hover{color:var(--ink);}
.f3d .tag{display:inline-block;font:600 0.66rem var(--ui);border-radius:4px;padding:0 5px;background:rgba(31,198,210,0.16);color:var(--accent);}
.f3d .tag.man{background:rgba(240,180,60,0.16);color:var(--warn);}
.f3d ul.lst{padding-left:16px;font-size:0.76rem;color:var(--ink2);}
.f3d ul.lst li{margin:2px 0;}
@container f3d (max-width:1180px){
  .f3d .app{grid-template-columns:1fr;height:auto;}
  .f3d .stage{height:max(480px,calc(100vh - 360px));}
}
`;

const F3D_HTML = `
<div class="app">
  <section class="stage" id="f3d-stage" aria-label="FR2 3D 視窗">
    <canvas id="f3d-cv"></canvas>
    <div class="loading" id="f3d-loading">載入 FR2 3D…</div>
    <div class="tools">
      <div class="tgrp" aria-label="狀態"><span class="cap">狀態</span>
        <button class="tbtn" data-st="asm" aria-pressed="true">組裝</button>
        <button class="tbtn" data-st="exp" aria-pressed="false" title="各部件沿厚度方向拉開（後殼往後、前蓋與天線罩往前）">爆炸</button>
      </div>
      <div class="tgrp" aria-label="視角"><span class="cap">視角</span>
        <button class="tbtn" data-view="iso" title="等角（天線面朝上）">等角</button>
        <button class="tbtn" data-view="front" title="從天線面看（I/O 端朝下）">天線面</button>
        <button class="tbtn" data-view="rear" title="從後殼（鰭片）那一面看">後殼面</button>
        <button class="tbtn" data-view="side" title="從右側看疊構">側面</button>
        <button class="tbtn" data-view="io" title="從 I/O 端看">I/O 端</button>
      </div>
      <div class="tgrp" aria-label="工具"><span class="cap">工具</span>
        <button class="tbtn" id="f3d-t-xray" aria-pressed="false" title="外殼、前蓋半透明，看得到裡面的板子、BF IC 與熱管">透視</button>
        <button class="tbtn" id="f3d-t-shot" title="把 3D 視窗目前的畫面存成 PNG">📷 下載目前畫面</button>
      </div>
    </div>
    <div class="tip" id="f3d-tip" hidden></div>
    <div class="hint">左鍵旋轉 · 右鍵平移 · 滾輪縮放 · 滑到元件看溫度</div>
    <div class="pname" id="f3d-pname"></div>
  </section>
  <aside class="side" aria-label="FR2 3D 設定">
    <section><h3>部件</h3><div class="parts" id="f3d-parts"></div></section>
    <section><h3>整機 <small>（工具的計算）</small></h3><dl class="kv" id="f3d-sum"></dl></section>
    <section id="f3d-bf-sec"><h3>BF IC 排列 <small>跟著天線陣列</small></h3><div id="f3d-bf"></div></section>
    <section><h3>熱管 <small>埋在後殼基板</small></h3><div id="f3d-hp"></div></section>
    <section id="f3d-warn-sec"><h3>提醒</h3><div id="f3d-warn"></div></section>
    <section><h3>這一版的 3D</h3><ul class="lst" id="f3d-about"></ul></section>
  </aside>
</div>`;

const MOUNT = document.getElementById('tab3-fr2');
const ROOT = document.createElement('div');
ROOT.className = 'f3d'; ROOT.innerHTML = F3D_HTML; MOUNT.appendChild(ROOT);
{ const st = document.createElement('style'); st.id = 'f3d-css'; st.textContent = F3D_CSS; document.head.appendChild(st); }
const $ = id => ROOT.querySelector('#f3d-' + id);
const onScreen = () => ROOT.isConnected && ROOT.getClientRects().length > 0;
const stage = $('stage'), canvas = $('cv');
const esc = s => String(s == null ? '' : s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));
const f0 = v => isFinite(v) ? String(Math.round(v)) : '—';
const f1 = v => isFinite(v) ? (Math.round(v * 10) / 10).toString() : '—';
const f2 = v => isFinite(v) ? (Math.round(v * 100) / 100).toString() : '—';

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, preserveDrawingBuffer: true });
} catch (e) {
  $('loading').textContent = '這台電腦的瀏覽器無法啟用 WebGL，3D 視窗無法顯示。';
  window.__rru3dFr2Fail = 'webgl'; window.dispatchEvent(new Event('rru3dfr2-fail'));
  console.warn('[3D FR2] WebGL 無法啟用：', e);
  await new Promise(() => {});   // 停在這裡（同 viewer3d.js：不丟出未攔截的錯誤；工具 Tab3 已顯示原因）
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;
renderer.setClearColor(0x000000, 0);

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.75;   // 環境光稍微壓低：淺色外殼才看得出面與面的明暗
const camera = new THREE.PerspectiveCamera(28, 1, 5, 40000);
const controls = new TrackballControls(camera, canvas);
controls.rotateSpeed = 2.2; controls.zoomSpeed = 1.0; controls.panSpeed = 0.6;
controls.staticMoving = true; controls.minDistance = 60; controls.maxDistance = 20000;
controls.keys = [null, null, null];
const key = new THREE.DirectionalLight(0xfffaf2, 2.2); key.position.set(-0.6, 1.4, 0.8).multiplyScalar(1000); scene.add(key);
const rim = new THREE.DirectionalLight(0xe8f1ff, 1.2); rim.position.set(0.8, -0.6, -1).multiplyScalar(1000); scene.add(rim);
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c0ca, 0.35));

/* ── 材質（模組層級共用；重建只換幾何） ── */
const MAT = {
  hsk:    new THREE.MeshStandardMaterial({ color: 0xc9ced3, metalness: 0.2, roughness: 0.55 }),   // 外殼粉體烤漆（淺灰白）
  fin:    new THREE.MeshStandardMaterial({ color: 0xbcc3c9, metalness: 0.25, roughness: 0.5 }),
  inner:  new THREE.MeshStandardMaterial({ color: 0x9da5ad, metalness: 0.45, roughness: 0.6 }),   // 腔體內側（壓鑄面）
  wallBf: new THREE.MeshStandardMaterial({ color: 0x8e979f, metalness: 0.45, roughness: 0.55 }),
  radome: new THREE.MeshPhysicalMaterial({ color: 0xf4f1ea, roughness: 0.6, transparent: true, opacity: 0.55, depthWrite: false }),
  mask:   new THREE.MeshStandardMaterial({ color: 0x1b5a3a, roughness: 0.45 }),
  maskDg: new THREE.MeshStandardMaterial({ color: 0x1d4f6e, roughness: 0.45 }),
  maskPw: new THREE.MeshStandardMaterial({ color: 0x5a3b1b, roughness: 0.5 }),
  gold:   new THREE.MeshStandardMaterial({ color: 0xd9b35f, metalness: 1, roughness: 0.3 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc57b46, metalness: 1, roughness: 0.32 }),
  mold:   new THREE.MeshStandardMaterial({ color: 0x23262b, roughness: 0.5 }),
  bfic:   new THREE.MeshStandardMaterial({ color: 0x2b3340, roughness: 0.4, metalness: 0.1 }),
  conn:   new THREE.MeshStandardMaterial({ color: 0x31353b, roughness: 0.6 }),
  tim:    new THREE.MeshStandardMaterial({ color: 0x9db4c9, roughness: 0.8 }),
  hl:     new THREE.MeshStandardMaterial({ color: 0x9fe8ee, roughness: 0.5, emissive: 0x0b6b74, emissiveIntensity: 0.6 }),
  outline:new THREE.LineBasicMaterial({ color: 0xd68a00 }),
};
const XRAY_MATS = [MAT.hsk, MAT.fin, MAT.inner, MAT.wallBf];

/* ── 幾何小工具 ── */
const sArea = pts => { let a = 0; for (let i = 0; i < pts.length; i++) { const p = pts[i], q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; } return a / 2; };
/* 形狀：外形順時針、孔逆時針（ExtrudeGeometry 只在外形逆時針時才順手翻孔 → 自己整理，同 viewer3d.js 的 ptsShape） */
function mkShape(outer, holes) {
  const o = sArea(outer) > 0 ? outer.slice().reverse() : outer;
  const sh = new THREE.Shape(o.map(p => new THREE.Vector2(p[0], p[1])));
  (holes || []).forEach(h => { const hh = sArea(h) < 0 ? h.slice().reverse() : h; sh.holes.push(new THREE.Path(hh.map(p => new THREE.Vector2(p[0], p[1])))); });
  return sh;
}
const rectPts = (x0, x1, z0, z1) => [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
/* x-z 平面的外形（可帶孔）沿 y 擠出：y0 → y0 + h */
function plateXZ(outer, holes, y0, h) {
  const conv = pts => pts.map(p => [p[0], -p[1]]);
  const g = new THREE.ExtrudeGeometry(mkShape(conv(outer), (holes || []).map(conv)), { depth: h, bevelEnabled: false, curveSegments: 4 });
  g.rotateX(-Math.PI / 2); g.translate(0, y0, 0);
  return g;
}
function boxGeo(x0, x1, y0, y1, z0, z1) {
  const g = new THREE.BoxGeometry(Math.max(x1 - x0, 0.01), Math.max(y1 - y0, 0.01), Math.max(z1 - z0, 0.01));
  g.translate((x0 + x1) / 2, (y0 + y1) / 2, (z0 + z1) / 2); return g;
}
const mesh = (g, m, ud) => { const o = new THREE.Mesh(g, m); if (ud) o.userData = ud; return o; };
function parseLW(s) {
  if (!s) return null; const m = String(s).split(/[×xX*]/).map(v => parseFloat(v));
  if (m.length === 1 && m[0] > 0) return [m[0], m[0]];
  return (m.length >= 2 && m[0] > 0 && m[1] > 0) ? [m[0], m[1]] : null;
}
function disposeTree(o) { o.traverse(c => { if (c.geometry) c.geometry.dispose(); }); }

/* ── 狀態 ── */
let P = null;                      // 目前的資料（工具餵的）
const HOST = { onEdit: null };
const state = { st: 'asm', xray: false };
const SHOW = { rear: true, hp: true, front: true, radome: true, rf: true, ant: true, dg: true, pw: true, comp: true };
const PART_LABEL = { rear: '後殼＋鰭片', hp: '熱管', front: '前蓋＋鰭片', radome: '塑膠天線罩', rf: 'RF 板', ant: '天線單元', dg: 'Digital 板', pw: 'PWR 板', comp: '元件' };
const holder = new THREE.Group(); scene.add(holder);
let G = {};                        // 部件群組（每次重建換掉）
let PICK = [];                     // 可以滑過去看資訊的網格
let BUILT = null;                  // 這一次建模的數字（dbg／測試用）
let curView = 'iso', needRender = true, frameSize = [0, 0];

/* ── 建模 ── */
function build() {
  disposeTree(holder); holder.clear(); G = {}; PICK = [];
  const d = P, lay = d.lay, L = lay.L, W = lay.W, st = d.stack, th = d.th;
  holder.position.set(-L / 2, 0, -W / 2);
  const grp = k => { const g = new THREE.Group(); g.name = k; g.userData.part = k; holder.add(g); G[k] = g; return g; };
  ['rear', 'hp', 'front', 'radome', 'rf', 'ant', 'dg', 'pw', 'comp'].forEach(grp);
  const wall = Math.min(d.g.wall || 3, L / 2, W / 2);
  const yRF0 = -th.rf, yCavR = -(th.rf + st.cavR), yBase0 = yCavR - st.tBase, yFC = st.cavF, yFC1 = st.cavF + st.fcT;
  const out = { L, W, yBase0, yCavR, yFC, yFC1, rearFins: 0, frontFins: 0, frontChamfer: 0, frontInWin: 0, frontSamples: 0, frontFinFH: d.front.FH, pipes: [], bf: 0, wall: null, ant: 0, comps: 0, pedestals: 0, tall: [] };

  // 後殼：基板＋外框牆（從後殼基板內面到前蓋內面）
  G.rear.add(mesh(boxGeo(0, L, yBase0, yCavR, 0, W), MAT.hsk, { part: 'rear', tip: '後殼基板' }));
  G.rear.add(mesh(plateXZ(rectPts(0, L, 0, W), [rectPts(wall, L - wall, wall, W - wall)], yCavR, yFC - yCavR), MAT.hsk, { part: 'rear', tip: '外框牆' }));
  // 後殼鰭片（沿長度；片數、高、厚、air gap＝computeAllFr2 的後殼）
  const R = d.rear, tTip = d.g.Fin_t, gap = d.g.Gap;
  if (R.nf > 0 && R.FH > 0) {
    const tRoot = R.isDC && R.T_root > tTip ? R.T_root : tTip;
    const zs = window.Fr2Calc.finCenters(W, R.nf, R.isDC ? tRoot : tTip, R.isDC ? (tTip + gap - tRoot) : gap);
    const sh = mkShape([[-tRoot / 2, 0], [tRoot / 2, 0], [tTip / 2, -R.FH], [-tTip / 2, -R.FH]]);
    const fg = new THREE.ExtrudeGeometry(sh, { depth: L, bevelEnabled: false }); fg.rotateY(Math.PI / 2);
    const im = new THREE.InstancedMesh(fg, MAT.fin, zs.length), m4 = new THREE.Matrix4();
    zs.forEach((z, i) => { m4.makeTranslation(0, yBase0, z); im.setMatrixAt(i, m4); });
    im.userData = { part: 'rear', tip: '後殼鰭片 ' + zs.length + ' 片 · 高 ' + f1(R.FH) + ' mm' };
    G.rear.add(im); out.rearFins = zs.length;
  }

  // 前蓋：板（塑膠窗開口）＋鰭片（窗旁照掃描角斜切：高度上限＝Fr2Calc.capAt，跟計算同一支）
  const win = lay.win;
  G.front.add(mesh(plateXZ(rectPts(0, L, 0, W), win ? [rectPts(win.x0, win.x1, win.z0, win.z1)] : [], yFC, st.fcT), MAT.hsk, { part: 'front', tip: '前蓋（塑膠窗開口）' }));
  const Fq = d.front;
  if (Fq.nf > 0 && Fq.FH > 0) {
    const tF = Fq.isDC && Fq.T_root > tTip ? (tTip + Fq.T_root) / 2 : tTip;
    const zs = window.Fr2Calc.finCenters(W, Fq.nf, tF, Fq.isDC ? (tTip + gap - tF) : gap);
    const n = Math.max(40, Math.min(600, Math.round(L / 2))), dx = L / n, geos = [];
    let nCh = 0, nWin = 0, nAll = 0;
    zs.forEach(z => {
      let run = null;
      const flush = () => {
        if (run && run.length >= 2) {
          const pts = [[run[0][0], 0]].concat(run).concat([[run[run.length - 1][0], 0]]);
          const g = new THREE.ExtrudeGeometry(mkShape(pts), { depth: tF, bevelEnabled: false });
          g.translate(0, yFC1, z - tF / 2); geos.push(g);
        }
        run = null;
      };
      for (let k = 0; k <= n; k++) {
        const x = k * dx, cap = window.Fr2Calc.capAt(lay, x, z);
        const h = cap < 0 ? 0 : Math.min(Fq.FH, cap);
        nAll++; if (cap < 0) nWin++; else if (cap < Fq.FH) nCh++;
        if (h > 0.05) (run = run || []).push([x, h]);
        else flush();
      }
      flush();
    });
    if (geos.length) {
      const g = mergeGeometries(geos); geos.forEach(q => q.dispose());
      G.front.add(mesh(g, MAT.fin, { part: 'front', tip: '前蓋鰭片 ' + zs.length + ' 片 · 名目高 ' + f1(Fq.FH) + ' mm（塑膠窗旁照掃描角斜切）' }));
    }
    out.frontFins = zs.length; out.frontChamfer = nCh; out.frontInWin = nWin; out.frontSamples = nAll;
  }

  // 塑膠天線罩：天線罩內面離天線面 rad_gap、厚 rad_t，蓋住整個塑膠窗；比前蓋內面低 → 四周一圈裙邊接到前蓋
  if (win) {
    const yR0 = lay.radGap, yR1 = lay.radGap + lay.radT;
    G.radome.add(mesh(boxGeo(win.x0, win.x1, yR0, yR1, win.z0, win.z1), MAT.radome, { part: 'radome', tip: '塑膠天線罩（離天線面 ' + f1(lay.radGap) + ' mm、厚 ' + f1(lay.radT) + ' mm）' }));
    if (yR1 < yFC - 0.1) {
      const sk = 1.5;
      G.radome.add(mesh(plateXZ(rectPts(win.x0, win.x1, win.z0, win.z1), [rectPts(win.x0 + sk, win.x1 - sk, win.z0 + sk, win.z1 - sk)], yR1, yFC1 - yR1), MAT.radome, { part: 'radome', tip: '天線罩裙邊' }));
    }
  }

  // 板子：RF（y −t_rf..0）、Digital（前腔裡 y = b2b）、PWR（跟 RF 板邊貼邊、同一個平面）
  const rf = lay.rf, dg = lay.dg, pw = lay.pw;
  G.rf.add(mesh(boxGeo(rf.x0, rf.x1, yRF0, 0, rf.z0, rf.z1), MAT.mask, { part: 'rf', tip: 'RF 板 ' + f0(rf.x1 - rf.x0) + ' × ' + f0(rf.z1 - rf.z0) + ' mm · 厚 ' + f2(th.rf) }));
  const yDg0 = lay.b2b, yDg1 = lay.b2b + th.dg;
  G.dg.add(mesh(boxGeo(dg.x0, dg.x1, yDg0, yDg1, dg.z0, dg.z1), MAT.maskDg, { part: 'dg', tip: 'Digital 板 ' + f0(dg.x1 - dg.x0) + ' × ' + f0(dg.z1 - dg.z0) + ' mm · 離 RF 板 ' + f1(lay.b2b) + ' mm（板對板）' }));
  const tPw = th.pw > 0 ? th.pw : th.rf;
  G.pw.add(mesh(boxGeo(pw.x0, pw.x1, -tPw, 0, pw.z0, pw.z1), MAT.maskPw, { part: 'pw', tip: 'PWR 板 ' + f0(pw.x1 - pw.x0) + ' × ' + f0(pw.z1 - pw.z0) + ' mm' }));
  // 板對板連接器：RF 與 Digital 重疊的那一塊
  const ov = window.Fr2Calc.inter(rf, dg);
  if (ov && lay.b2b > 0) {
    const lx = ov.x1 - ov.x0, lz = ov.z1 - ov.z0, alongX = lx >= lz;
    const len = Math.min((alongX ? lx : lz) * 0.5, 60), wid = Math.min((alongX ? lz : lx) * 0.6, 8), cx = (ov.x0 + ov.x1) / 2, cz = (ov.z0 + ov.z1) / 2;
    const gx = alongX ? len : wid, gz = alongX ? wid : len;
    G.dg.add(mesh(boxGeo(cx - gx / 2, cx + gx / 2, 0, lay.b2b, cz - gz / 2, cz + gz / 2), MAT.conn, { part: 'dg', tip: '板對板連接器（RF ↔ Digital，高 ' + f1(lay.b2b) + ' mm）' }));
  }
  // 天線陣列：RF 板正面的天線單元（有 BF IC 排法 → 照它的單元間距；沒有 → 只畫陣列外框）
  const arr = lay.arr, bf = d.bf && d.bf.plan && d.bf.plan.ok ? d.bf.plan : null;
  {
    const ln = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints(rectPts(arr.x0, arr.x1, arr.z0, arr.z1).map(p => new THREE.Vector3(p[0], 0.06, p[1]))), MAT.outline);
    ln.userData = { part: 'ant' }; G.ant.add(ln);
    if (bf && bf.elemRows * bf.elemCols <= 16384) {
      const s = 0.42 * Math.min(bf.px, bf.pz), cnt = bf.elemRows * bf.elemCols;
      const im = new THREE.InstancedMesh(new THREE.BoxGeometry(s, 0.05, s), MAT.gold, cnt), m4 = new THREE.Matrix4();
      let k = 0;
      for (let i = 0; i < bf.elemRows; i++) for (let j = 0; j < bf.elemCols; j++) { m4.makeTranslation(arr.x0 + (i + 0.5) * bf.px, 0.03, arr.z0 + (j + 0.5) * bf.pz); im.setMatrixAt(k++, m4); }
      im.userData = { part: 'ant', tip: '天線單元 ' + bf.elemRows + ' × ' + bf.elemCols + '（間距 ' + f2(bf.px) + ' × ' + f2(bf.pz) + ' mm）' };
      G.ant.add(im); out.ant = cnt;
    }
  }

  // 元件：RF（BF IC 以外）在 RF 板背面、熱往後殼；Digital／PWR 在板子正面、熱往前蓋。凸台從殼體長到元件（中間是 TIM）
  const comps = [], ped = [];
  const bodyOf = r => {
    const s = r.spec && parseLW(r.spec.size), h = r.spec && parseFloat(r.spec.h);
    const lw = s || (r.padL > 0 && r.padW > 0 ? [r.padL, r.padW] : [8, 8]);
    return { l: lw[0], w: lw[1], h: h > 0 ? h : 1.5, guess: !s, hGuess: !(h > 0) };
  };
  const boardOf = cat => cat === 'RF' ? rf : cat === 'DIGITAL' ? dg : pw;
  const timOf = r => r.timT > 0 ? r.timT : 0.5;
  d.rows.forEach(r => {
    if (r.bfic && bf) return;                       // BF IC 另外排（下面）
    const b = boardOf(r.cat), body = bodyOf(r), q = Math.max(1, Math.floor(r.qty || 1));
    const bw = b.z1 - b.z0, xWant = (d.g.Btm || 0) + (r.hgt || 0);
    const x = Math.min(Math.max(xWant, b.x0 + body.l / 2), b.x1 - body.l / 2), clamped = Math.abs(x - xWant) > 0.5;
    for (let i = 0; i < q; i++) {
      const z = b.z0 + (i + 0.5) * bw / q;
      comps.push({ r, i, x, z, bx: body.l, bz: body.w, h: body.h, guess: body.guess || body.hGuess, clamped, sink: r.cat === 'RF' ? 'rear' : 'front', tim: timOf(r) });
    }
  });
  const compMesh = (c, mat) => {
    let y0, y1;
    if (c.sink === 'rear') { y1 = yRF0; y0 = yRF0 - c.h; }
    else if (c.r.cat === 'DIGITAL') { y0 = yDg1; y1 = yDg1 + c.h; }
    else { y0 = 0; y1 = c.h; }
    const m = mesh(boxGeo(c.x - c.bx / 2, c.x + c.bx / 2, y0, y1, c.z - c.bz / 2, c.z + c.bz / 2), mat, { part: 'comp', comp: c });
    G.comp.add(m); PICK.push(m); out.comps++;
    // 凸台（殼體 → 元件，留 TIM）
    if (c.sink === 'rear') {
      const top = y0 - c.tim, hh = top - yCavR;
      if (hh > 0.2) ped.push({ g: boxGeo(c.x - c.bx / 2 - 1, c.x + c.bx / 2 + 1, yCavR, top, c.z - c.bz / 2 - 1, c.z + c.bz / 2 + 1), part: 'rear' });
      else out.tall.push(c.r.name);
      G.comp.add(mesh(boxGeo(c.x - c.bx / 2, c.x + c.bx / 2, y0 - c.tim, y0, c.z - c.bz / 2, c.z + c.bz / 2), MAT.tim, { part: 'comp', tim: c }));
    } else {
      const bot = y1 + c.tim, hh = yFC - bot;
      if (hh > 0.2) ped.push({ g: boxGeo(c.x - c.bx / 2 - 1, c.x + c.bx / 2 + 1, bot, yFC, c.z - c.bz / 2 - 1, c.z + c.bz / 2 + 1), part: 'front' });
      else out.tall.push(c.r.name);
      G.comp.add(mesh(boxGeo(c.x - c.bx / 2, c.x + c.bx / 2, y1, y1 + c.tim, c.z - c.bz / 2, c.z + c.bz / 2), MAT.tim, { part: 'comp', tim: c }));
    }
  };
  comps.forEach(c => compMesh(c, MAT.mold));

  // BF IC：工具算好的排法（每顆在它負責的子陣列正後方）＋左右兩組之間的 HSK 分隔牆
  if (bf) {
    const brow = (d.bf.rows || []);
    const spec = brow.length ? d.rows.find(r => r.key === brow[0].key) : null;
    const s = spec && spec.spec && parseLW(spec.spec.size), hh = spec && spec.spec && parseFloat(spec.spec.h);
    const longS = s ? Math.max(s[0], s[1]) : Math.min(0.55 * Math.max(bf.tileX, bf.tileZ), 14), shortS = s ? Math.min(s[0], s[1]) : Math.min(0.55 * Math.min(bf.tileX, bf.tileZ), 10);
    const bx = bf.bodyAlongZ ? shortS : longS, bz = bf.bodyAlongZ ? longS : shortS, h = hh > 0 ? hh : 1.2;
    brow.forEach(br => {
      const r = d.rows.find(q => q.key === br.key); if (!r) return;
      br.chips.forEach((ch, i) => {
        compMesh({ r, i, x: ch.x, z: ch.z, bx, bz, h, guess: !s || !(hh > 0), clamped: false, sink: 'rear', tim: timOf(r), bf: ch }, MAT.bfic);
        out.bf++;
      });
    });
    if (bf.wallRect) {
      const w = bf.wallRect;
      G.rear.add(mesh(boxGeo(w.x0, w.x1, yCavR, yRF0 - 0.3, w.z0, w.z1), MAT.wallBf, { part: 'rear', tip: 'HSK 分隔牆（BF IC 左右兩組之間，厚 ' + f1(w.z1 - w.z0) + ' mm）' }));
      out.wall = { x0: w.x0, x1: w.x1, z0: w.z0, z1: w.z1, y0: yCavR, y1: yRF0 - 0.3 };
    }
  }
  ped.forEach(p => { G[p.part].add(mesh(p.g, MAT.inner, { part: p.part, tip: '凸台（殼體 → 元件，中間是 TIM）' })); out.pedestals++; });

  // 熱管：埋在後殼基板中間、沿寬度橫跨（把 BF IC 陣列的熱攤到整個後殼的鰭片）；有 BF IC → 平均放在陣列的長度範圍裡
  const hp = d.hp || {}, n = Math.max(0, Math.floor(hp.n || 0));
  if (n > 0) {
    const xa = bf ? arr.x0 : rf.x0, xb = bf ? arr.x1 : rf.x1, dia = Math.min(6, st.tBase * 0.9), flat = Math.min(dia * 0.6, st.tBase * 0.7);
    const len = W - 2 * wall - 10, yc = (yBase0 + yCavR) / 2;
    for (let i = 0; i < n; i++) {
      const x = xa + (i + 0.5) * (xb - xa) / n;
      const g = new THREE.CylinderGeometry(dia / 2, dia / 2, len, 20, 1); g.rotateX(Math.PI / 2); g.scale(1, flat / dia, 1); g.translate(x, yc, W / 2);
      G.hp.add(mesh(g, MAT.copper, { part: 'hp', tip: '熱管 ' + (i + 1) + ' / ' + n + '（Ø' + f1(dia) + '，壓扁埋在後殼基板）' }));
      out.pipes.push({ x, len, yc });
    }
  }

  BUILT = out;
  applyShow(); applyState(true); applyXray();
  needRender = true;
}

/* ── 顯示：部件、爆炸、透視 ── */
const EXP = () => {
  const s = P ? Math.max(40, (P.stack.cavR + P.stack.cavF) * 1.6) : 60;
  return { rear: -s * 1.4, hp: -s * 1.4, front: s * 1.6, radome: s * 1.1, rf: 0, ant: 0, dg: s * 0.55, pw: 0, comp: 0 };
};
function applyShow() { Object.keys(G).forEach(k => { G[k].visible = SHOW[k] !== false; }); needRender = true; }
function applyState(now) {
  const e = state.st === 'exp' ? EXP() : null;
  Object.keys(G).forEach(k => { G[k].position.y = e ? e[k] || 0 : 0; });
  // 元件跟著自己那一片板子
  if (G.comp) G.comp.children.forEach(m => { const c = m.userData.comp || m.userData.tim; m.position.y = e && c && c.r.cat === 'DIGITAL' ? e.dg : 0; });
  needRender = true;
}
function applyXray() {
  XRAY_MATS.forEach(m => { m.transparent = state.xray; m.opacity = state.xray ? 0.22 : 1; m.depthWrite = !state.xray; m.needsUpdate = true; });
  needRender = true;
}

/* ── 視角 ── */
/* 正視圖用很小的視角（遠遠看）＝幾乎沒有透視變形，看疊構、對齊用；等角照一般的 28° */
const VIEWS = {
  iso:   { d: new THREE.Vector3(-0.85, 1.05, 0.8), up: new THREE.Vector3(0, 1, 0), fov: 28 },
  front: { d: new THREE.Vector3(0, 1, 0), up: new THREE.Vector3(1, 0, 0), fov: 6 },
  rear:  { d: new THREE.Vector3(0, -1, 0), up: new THREE.Vector3(1, 0, 0), fov: 6 },
  side:  { d: new THREE.Vector3(0, 0, 1), up: new THREE.Vector3(0, 1, 0), fov: 6 },
  io:    { d: new THREE.Vector3(-1, 0, 0), up: new THREE.Vector3(0, 1, 0), fov: 6 },
};
function bbox() { holder.updateMatrixWorld(true); return new THREE.Box3().setFromObject(holder); }
function frame(view) {
  const v = VIEWS[view] || VIEWS.iso, b = bbox(); if (b.isEmpty()) return;
  camera.fov = v.fov; camera.updateProjectionMatrix();
  const c = b.getCenter(new THREE.Vector3()), r = b.getBoundingSphere(new THREE.Sphere()).radius;
  const fov = THREE.MathUtils.degToRad(camera.fov), asp = Math.max(camera.aspect, 0.3);
  const dist = r / Math.sin(Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * asp)) / 2) * 1.08;
  camera.up.copy(v.up); camera.position.copy(c).add(v.d.clone().normalize().multiplyScalar(dist));
  controls.target.copy(c); camera.lookAt(c); controls.update();
  camera.near = Math.max(1, dist / 100); camera.far = dist * 20; camera.updateProjectionMatrix();
  curView = view; frameSize = [stage.clientWidth, stage.clientHeight]; needRender = true;
  ROOT.querySelectorAll('[data-view]').forEach(b2 => b2.setAttribute('aria-pressed', String(b2.dataset.view === view)));
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix(); controls.handleResize();
  if (curView && P && (Math.abs(w - frameSize[0]) > 2 || Math.abs(h - frameSize[1]) > 2)) frame(curView);
  needRender = true;
}
new ResizeObserver(resize).observe(stage);
controls.addEventListener('start', () => { curView = null; ROOT.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', 'false')); });
controls.addEventListener('change', () => { needRender = true; });

/* ── 滑過去看資訊 ── */
const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
let hoverObj = null, hoverEvt = null;
canvas.addEventListener('pointermove', e => { hoverEvt = e; });
canvas.addEventListener('pointerleave', () => { hoverEvt = null; setHover(null); $('tip').hidden = true; });
function setHover(o) {
  if (hoverObj === o) return;
  if (hoverObj && hoverObj.userData.comp) hoverObj.material = hoverObj.userData.mat0;
  hoverObj = o;
  if (o && o.userData.comp) { o.userData.mat0 = o.userData.mat0 || o.material; o.material = MAT.hl; }
  needRender = true;
}
function tipHtml(o, inst) {
  const ud = o.userData;
  if (ud.comp) {
    const c = ud.comp, r = c.r, lv = r.margin;
    const where = c.sink === 'rear' ? '後殼（RF 板背面）' : (r.cat === 'DIGITAL' ? '前蓋（Digital 板）' : '前蓋（PWR 板）');
    let h = '<b>' + esc(r.name) + '</b>' + (r.qty > 1 ? ' <span class="mut">第 ' + (c.i + 1) + ' / ' + r.qty + ' 顆</span>' : '') + '<br>';
    h += '<span class="mut">散熱面：</span>' + where + '<br>';
    if (c.bf) h += '<span class="mut">BF IC 陣列：</span>第 ' + (c.bf.row + 1) + ' 列、第 ' + (c.bf.col + 1) + ' 行（3D 位置 ' + f1(c.x - (P.g.Btm || 0)) + ' mm；溫度用最上面那一列 ' + f1(r.hgt) + ' mm 算）<br>';
    else h += '<span class="mut">元件相對高度：</span>' + f1(r.hgt) + ' mm' + (c.clamped ? '（超出板子範圍，3D 擺在板邊）' : '') + '<br>';
    if (r.W > 0) {
      h += '<span class="mut">Tc</span> <span class="num">' + f1(r.Tc) + '</span> · <span class="mut">Tj</span> <span class="num">' + f1(r.Tj) + '</span> · <span class="mut">限溫 ' + esc(r.ref || '') + '</span> <span class="num">' + f1(r.lim) + '</span> °C<br>';
      h += '<span class="mut">裕度</span> <b class="num">' + f1(lv) + ' °C</b> · <span class="mut">單顆</span> <span class="num">' + f2(r.P) + ' W</span>';
    } else h += '<span class="mut">不發熱</span>';
    if (c.guess) h += '<br><span class="mut">本體大小／高度是暫定（AI-Thermal TH/ME 頁還沒有元件大小）</span>';
    return h;
  }
  if (ud.tip) return esc(ud.tip);
  return null;
}
function hoverTick() {
  if (!hoverEvt || !P) return;
  const e = hoverEvt; hoverEvt = null;
  const rc = canvas.getBoundingClientRect();
  mouse.set(((e.clientX - rc.left) / rc.width) * 2 - 1, -((e.clientY - rc.top) / rc.height) * 2 + 1);
  ray.setFromCamera(mouse, camera);
  const objs = []; holder.traverse(o => { if ((o.isMesh || o.isInstancedMesh) && o.visible && isShown(o) && (o.userData.comp || o.userData.tip)) objs.push(o); });
  const hit = ray.intersectObjects(objs, false)[0];
  const tip = $('tip');
  if (!hit) { setHover(null); tip.hidden = true; return; }
  setHover(hit.object.userData.comp ? hit.object : null);
  const html = tipHtml(hit.object, hit.instanceId);
  if (!html) { tip.hidden = true; return; }
  tip.innerHTML = html; tip.hidden = false;
  const sw = stage.clientWidth, sh = stage.clientHeight, x = e.clientX - stage.getBoundingClientRect().left, y = e.clientY - stage.getBoundingClientRect().top;
  const tw = tip.offsetWidth, th2 = tip.offsetHeight;
  tip.style.left = Math.min(Math.max(8, x + 14), sw - tw - 8) + 'px'; tip.style.top = Math.min(Math.max(8, y + 14), sh - th2 - 8) + 'px';
}
function isShown(o) { for (let p = o; p; p = p.parent) { if (p.visible === false) return false; } return true; }

/* ── 側欄 ── */
function renderParts() {
  const box = $('parts');
  box.innerHTML = Object.keys(PART_LABEL).map(k => '<label><input type="checkbox" data-part="' + k + '"' + (SHOW[k] !== false ? ' checked' : '') + '> ' + PART_LABEL[k] + '</label>').join('');
}
$('parts').addEventListener('change', e => { const k = e.target.dataset.part; if (!k) return; SHOW[k] = e.target.checked; applyShow(); });
const finTxt = q => !(q.Q > 0) ? '不需要（沒有發熱元件）' : q.drc ? '做不出來' : q.FH > 0 ? q.nf + ' 片 × ' + f1(q.FH) + ' mm' : '不需要（基板就夠）';
function renderSide() {
  const d = P, R = d.rear, Fq = d.front, lay = d.lay;
  $('sum').innerHTML =
    '<dt>外形 L × W × H</dt><dd>' + f0(lay.L) + ' × ' + f0(lay.W) + ' × ' + f1(d.H) + '</dd>' +
    '<dt>體積</dt><dd>' + f2(d.V) + ' L</dd>' +
    '<dt>後殼鰭片（RF）</dt><dd>' + finTxt(R) + '</dd>' +
    '<dt>前蓋鰭片（Digital＋PWR）</dt><dd>' + finTxt(Fq) + '</dd>' +
    '<dt>塑膠窗</dt><dd>' + (lay.win ? f0(lay.win.x1 - lay.win.x0) + ' × ' + f0(lay.win.z1 - lay.win.z0) : '—') + '</dd>' +
    '<dt>air gap · 鰭片厚</dt><dd>' + f1(d.g.Gap) + ' · ' + f1(d.g.Fin_t) + ' mm</dd>';
  renderBf();
  // 熱管
  const hp = d.hp || {}, n = Math.floor(hp.n || 0);
  $('hp').innerHTML = n > 0
    ? '<div class="note"><b>' + n + ' 支</b>，沿寬度橫跨後殼、平均放在' + (d.bf && d.bf.plan && d.bf.plan.ok ? ' BF IC 陣列的長度範圍裡' : ' RF 板的長度範圍裡') + '（位置是示意）。' +
      (isFinite(hp.perPipe) ? '每支要送 <b>' + f1(hp.perPipe) + ' W</b>（Qmax ' + f1(hp.qmax) + ' W）。' : '') + '計算把後殼當均溫（熱管的作用），熱管本身的熱阻沒算。</div>'
    : '<div class="warn">沒有熱管：後殼不一定均溫，RF 板範圍外的鰭片幫不太上忙 → 後殼的結果偏樂觀。熱管數量在參數控制台「FR2 疊板・天線・熱管」。</div>';
  // 提醒
  const W2 = (d.warn || []).slice(), B = BUILT || {};
  if (B.tall && B.tall.length) W2.push('元件比腔體高（凸台長不出來）：' + Array.from(new Set(B.tall)).join('、') + ' → 前腔／後腔深度不夠');
  $('warn-sec').hidden = !W2.length && !d.drc;
  $('warn').innerHTML = (d.drc ? '<div class="bad">' + esc(String(d.drc).replace(/^⛔\s*/, '')) + '</div>' : '') + W2.map(w => '<div class="warn">⚠ ' + esc(w) + '</div>').join('');
  $('about').innerHTML = [
    '外殼、板子、鰭片、塑膠窗與天線罩的尺寸都是工具的計算（參數控制台＋兩面散熱器的結果）。',
    '前蓋鰭片在塑膠窗旁照掃描角斜切（跟計算同一個高度上限）；Die-casting 的前蓋鰭片畫成平均厚度。',
    'BF IC 跟著天線陣列排；其他元件的長度位置照元件相對高度、寬度平均排（暫定，之後再做拖曳）。',
    '熱管位置是示意；FR2 的熱分佈、剖面、PDF 之後再做。',
  ].map(t => '<li>' + esc(t) + '</li>').join('');
}
function renderBf() {
  const d = P, box = $('bf'), b = d.bf;
  if (!b) { box.innerHTML = '<div class="note">沒有 BF IC（RF 元件的類型是「BFIC」，或名稱含 BFIC／BF IC／Beamformer）。</div>'; return; }
  const pl = b.plan;
  if (!pl || !pl.ok) { box.innerHTML = '<div class="warn">天線陣列的參數還沒填完，排不出 BF IC。</div>'; return; }
  const o = b.opts || {}, sub = pl.sub, gridVal = pl.manual ? pl.r + ',' + pl.c + ',' + pl.o : 'auto';
  const candTxt = q => q.r + ' 列 × ' + q.c + ' 行（每顆 ' + q.sx + ' × ' + q.sz + ' 單元，間距 ' + f2(q.px) + ' × ' + f2(q.pz) + '）' + (q.split ? '' : ' · 不分組');
  let h = '<div class="note"><b>' + esc(b.rows.map(r => r.name + ' × ' + r.chips.length).join('、')) + '</b> → <b>' + pl.r + ' 列 × ' + pl.c + ' 行</b>' +
    (pl.manual ? ' <span class="tag man">手動</span>' : ' <span class="tag">自動</span>') + '</div>';
  h += '<div class="row"><span>排法</span><select id="f3d-bf-grid" aria-label="BF IC 排法"><option value="auto"' + (gridVal === 'auto' ? ' selected' : '') + '>自動</option>' +
    pl.cands.map(q => { const v = q.r + ',' + q.c + ',' + q.o; return '<option value="' + v + '"' + (gridVal === v ? ' selected' : '') + '>' + esc(candTxt(q)) + '</option>'; }).join('') + '</select></div>';
  h += '<div class="row"><span title="一顆 BF IC 負責的天線單元（列 × 行）：會照陣列方向自動擺">每顆負責的天線單元</span><input type="number" id="f3d-bf-sa" min="1" step="1" value="' + sub[0] + '" aria-label="每顆負責的天線單元（第一個數）"><span class="x">×</span><input type="number" id="f3d-bf-sb" min="1" step="1" value="' + sub[1] + '" aria-label="每顆負責的天線單元（第二個數）"></div>';
  h += '<div class="row"><span>左右兩組（中間 HSK 分隔牆）</span><input type="checkbox" id="f3d-bf-split"' + (o.split === false ? '' : ' checked') + ' aria-label="左右兩組"></div>';
  h += '<div class="row"><span>分隔牆厚</span><input type="number" id="f3d-bf-wall" min="0" step="0.5" value="' + f1(pl.wall) + '" aria-label="分隔牆厚 mm"><span class="x">mm</span></div>';
  h += '<dl class="kv">' +
    '<dt>天線單元</dt><dd>' + pl.elemRows + ' × ' + pl.elemCols + '</dd>' +
    '<dt>單元間距（長 × 寬）</dt><dd>' + f2(pl.px) + ' × ' + f2(pl.pz) + ' mm</dd>' +
    '<dt>每顆子陣列</dt><dd>' + f1(pl.tileX) + ' × ' + f1(pl.tileZ) + ' mm</dd>' +
    '<dt>分組</dt><dd>' + (pl.split ? '左右兩組 · 牆 ' + f1(pl.wall) + ' mm' : '不分組') + '</dd>' +
    '<dt>元件相對高度（最上面那一列）</dt><dd>' + esc(b.rows.map(r => f1(r.hgt) + (r.free ? '（自己填）' : '')).join('、')) + ' mm</dd></dl>';
  (pl.warn || []).forEach(w => { h += '<div class="warn">⚠ ' + esc(w) + '</div>'; });
  (pl.note || []).forEach(w => { h += '<div class="note">' + esc(w) + '</div>'; });
  h += '<div class="note">每顆 BF IC 在它負責的天線單元正後方（毫米波走線短）；元件相對高度自動帶最上面那一列（偏保守），元件設定那一格按 ✂ 可以改成自己填。</div>';
  h += '<div class="row"><span></span><button type="button" class="mini" id="f3d-bf-reset">回到預設</button></div>';
  box.innerHTML = h;
}
function bfEdit(patch) {
  if (!HOST.onEdit || !P || !P.bf) return;
  const cur = Object.assign({}, (P.bf && P.bf.opts) || {});
  Object.keys(patch).forEach(k => { if (patch[k] === undefined) delete cur[k]; else cur[k] = patch[k]; });
  HOST.onEdit({ bf: cur });
}
$('bf').addEventListener('change', e => {
  const t = e.target;
  if (t.id === 'f3d-bf-grid') bfEdit({ grid: t.value === 'auto' ? undefined : t.value.split(',').map(Number) });
  else if (t.id === 'f3d-bf-sa' || t.id === 'f3d-bf-sb') {
    const va = $('bf-sa').value, vb = $('bf-sb').value, a = Math.round(+va), b = Math.round(+vb);
    if (String(va).trim() === '' || String(vb).trim() === '' || !(a >= 1 && b >= 1)) { renderBf(); return; }   // 空白／亂打 → 放回原值
    bfEdit({ sub: (a === 4 && b === 8) || (a === 8 && b === 4) ? undefined : [a, b], grid: undefined });
  } else if (t.id === 'f3d-bf-split') bfEdit({ split: t.checked ? undefined : false });
  else if (t.id === 'f3d-bf-wall') {
    const w = +t.value;
    if (String(t.value).trim() === '' || !(w >= 0)) { renderBf(); return; }   // 空白／亂打 → 放回原值
    bfEdit({ wall: Math.abs(w - 3) < 1e-9 ? undefined : w });
  }
});
$('bf').addEventListener('click', e => { if (e.target.id === 'f3d-bf-reset') bfEdit({ sub: undefined, wall: undefined, split: undefined, grid: undefined }); });

/* ── 工具列 ── */
ROOT.querySelectorAll('[data-st]').forEach(b => b.addEventListener('click', () => {
  state.st = b.dataset.st; ROOT.querySelectorAll('[data-st]').forEach(x => x.setAttribute('aria-pressed', String(x === b))); applyState();
}));
ROOT.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => frame(b.dataset.view)));
$('t-xray').addEventListener('click', () => { state.xray = !state.xray; $('t-xray').setAttribute('aria-pressed', String(state.xray)); applyXray(); });
$('t-shot').addEventListener('click', () => {
  renderer.render(scene, camera);
  const stamp = new Date().toISOString().slice(0, 16).replace(/[-:T]/g, '');
  canvas.toBlob(bl => {
    if (!bl) return;
    const a = document.createElement('a'); a.href = URL.createObjectURL(bl);
    a.download = String(P && P.name || 'RRU').replace(/[\\/:*?"<>|]+/g, '_') + '_FR2_3D_' + stamp + '.png';
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  }, 'image/png');
});

/* ── 畫面迴圈：只有變動時才畫（軟體繪圖也不會整頁卡住） ── */
function tick() {
  requestAnimationFrame(tick);
  if (!onScreen()) return;
  controls.update();
  hoverTick();
  if (needRender) { needRender = false; renderer.render(scene, camera); }
}

/* ══ 工具介面：window.RRU3DFR2 ══════════════════════════════════════════════════════
   update(data, hooks)：data＝工具的 build3dDataFr2()；hooks＝{ onEdit({ bf }) }
     key 換了（換專案）→ 回到等角視角；同一個專案重算 → 保留視角
   left()：切到別的分頁 → 收起游標提示 */
function update(data, hooks) {
  HOST.onEdit = (hooks && hooks.onEdit) || null;
  const newProj = !P || P.key !== data.key;
  P = data;
  $('pname').textContent = data.name && data.name !== '（未命名）' ? data.name : '';
  $('loading').hidden = true;
  build(); renderParts(); renderSide();
  resize();
  if (newProj || curView) frame(curView || 'iso');
}
function left() { hoverEvt = null; setHover(null); $('tip').hidden = true; }

resize();
requestAnimationFrame(tick);
window.RRU3DFR2 = {
  update, left, resize,
  dbg: { P: () => P, built: () => BUILT, G: () => G, state, SHOW, applyShow, frame, curView: () => curView, scene, holder, camera,
         render: () => { renderer.render(scene, camera); },
         screenOf: (x, y, z) => { holder.updateMatrixWorld(true); const v = holder.localToWorld(new THREE.Vector3(x, y, z)).project(camera), r = canvas.getBoundingClientRect();
           return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
         groups: () => Object.keys(G).reduce((o, k) => { o[k] = { vis: G[k].visible, y: G[k].position.y, n: G[k].children.length }; return o; }, {}) },
};
window.dispatchEvent(new Event('rru3dfr2-ready'));
