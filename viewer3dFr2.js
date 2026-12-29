/* ═══════════════════════════════════════════════════════════════════════════════════════
   FR2（毫米波）3D 模擬視圖 —— ES module，工具在 FR2 專案打開 3D 頁時才載入（import()）
   ───────────────────────────────────────────────────────────────────────────────────────
   - 引擎與介面照 FR1 的 viewer3d.js（使用者要求 2026-12：「把整個 FR1 有的功能都搬過來」）：寫實材質＋GTAO＋陰影、
     組裝／爆炸／拆機攤開、部件複選＋翻轉、視角方塊（正交、左旋右旋、平移）、尺寸標註、標籤、剖面（依溫度上色）、
     透視、熱分佈（色階、色帶、等溫線、固定範圍、最高溫標記、探針）、直立安裝、全螢幕、儲存、📷、兩頁 PDF、模型樹、
     個別隱藏、游標提示、移動（拖曳元件）、數位 I/O（接頭清單、位置）。FR1 的 viewer3d.js 一行都不動；兩支各自獨立（FR1 專用的濾波器、屏蔽罩、
     天線座這裡沒有）。
   - FR2 的結構（使用者的實際疊構，2026-12；由下往上）：後殼＝下方 heatsink（基板＋外框牆＋凸台＋BF IC 分隔牆＋鰭片）＋熱管（埋在後殼基板）
       → Digital 板＋PWR 板（同一水平，在 RF 板背面往下「連接器高度」處）→ RF 板（正面＝天線單元；跟 Digital 重疊的那一條邊、RF 中線上有板對板連接器）
       → 前蓋＝上蓋（塑膠窗開口＋凸台＋鰭片：窗旁照掃描角斜切）＋塑膠天線罩。
       每片板子的熱往哪一面＝參數控制台「熱往哪一面」，個別元件可在元件設定改走另一面（工具算好、每列的 sink 傳進來）：
       元件放在朝它那一面的板面（Thermal Via／Copper Coin 放另一面、熱穿過板子），凸台從那一面長過來；凸台或本體要穿過另一片板子、
       熱往前蓋的凸台落在天線掃描範圍裡 → 提醒（元件分頁、游標提示、假設 ④）。
   - 資料只由工具餵（RRU3DFR2.update(data, hooks)，見檔尾）：參數控制台＋computeAllFr2 的結果（lay、兩面散熱器、熱管）
     ＋元件（每列的溫度、熱阻）＋BF IC 的排法（工具算好的 fr2BfPlan），3D 不自己排 BF IC、不自己算熱。
   - 使用者在這一頁的調整交給工具（hooks.onEdit）：BF IC 排法 → layout3d_fr2.bf；元件橫向位置／轉向 → layout3d_fr2.posW／turn；數位 I/O 清單 → layout3d_fr2.io；
     元件相對高度 → 寫回元件設定的 Height(mm) 並重算。按「💾 儲存專案」才寫進資料庫。
   - 樣式全部限定在 .f3d、id 一律 f3d- 前綴；查 DOM 用 $()（f3d- 前綴）或 ROOT.querySelector。
   - 看 CLAUDE.md「FR2 3D 模擬視圖」一節再改。
   座標（mm，同 fr2Calc.js）：x＝長度（0 在 I/O 端）、z＝寬度（從天線面看 0 在左）、y＝厚度（0 在 RF 板的天線面，往前蓋為正）。
   模型躺著放、天線面（前蓋）朝上；部件群組的座標＝模型座標（組裝時都在原點）。
   ═══════════════════════════════════════════════════════════════════════════════════════ */
import * as THREE from 'three';
import { TrackballControls } from 'three/addons/controls/TrackballControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { GTAOPass } from 'three/addons/postprocessing/GTAOPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';
import { CSS2DRenderer, CSS2DObject } from 'three/addons/renderers/CSS2DRenderer.js';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const F3D_CSS = `
/* 單一深色工作台（刻意的單一外觀）：深色操作介面＋淺色攝影棚視窗，模擬工業 3D 軟體 */
  .f3d{color-scheme: dark;
    --chrome:#0f141a; --chrome2:#151c24; --chrome3:#1b2430; --line:#26323f; --line2:#334255;
    --ink:#e6ecf2; --ink2:#a3b3c4; --ink3:#71849a;
    --accent:#1fc6d2; --accent-soft:rgba(31,198,210,0.14); --navy:#1e3a5f; --warn:#f0b43c; --warn-soft:rgba(240,180,60,0.13);
    --t-param:#5fd4dc; --t-data:#8fb2ff; --t-ait:#c4a8ff; --t-deco:#8796a8; --t-prov:#f0b43c;
    --ui:"Barlow","Noto Sans TC","Microsoft JhengHei",system-ui,sans-serif;
    --mono:"IBM Plex Mono","Noto Sans TC",ui-monospace,Menlo,monospace;}
.f3d [hidden]{display:none!important;}
.f3d{margin:0;background:var(--chrome);color:var(--ink);font:14px/1.5 var(--ui);padding:10px 12px;box-sizing:border-box;border-radius:12px;container:f3d / inline-size;text-align:left;}
.f3d *,.f3d *::before,.f3d *::after{box-sizing:border-box;}
.f3d h2,.f3d h3,.f3d p,.f3d ul,.f3d ol,.f3d dl{margin-top:0;}
.f3d button,.f3d input,.f3d select{margin:0;box-shadow:none;text-transform:none;letter-spacing:normal;}
.f3d input[type=text],.f3d input[type=number]{width:100%;height:auto;}
.f3d label{display:inline;margin:0;font-weight:inherit;}

.f3d .app{display:grid;grid-template-rows:minmax(0,1fr) auto;gap:10px;height:max(580px,calc(100vh - 340px));}
.f3d .bar{display:flex;align-items:center;gap:14px;flex-wrap:wrap;}
.f3d .brand{display:flex;align-items:center;gap:10px;min-width:0;}
.f3d .mark{width:30px;height:30px;border-radius:7px;background:linear-gradient(135deg,#27d4de,#1e3a5f);display:grid;place-items:center;flex-shrink:0;}
.f3d .mark i{display:block;width:14px;height:14px;border:2px solid #e9fbfc;border-top-width:5px;border-radius:2px;}
.f3d .brand .t{font-weight:700;font-size:1.02rem;letter-spacing:0.02em;line-height:1.2;}
.f3d .brand .s{font-size:0.76rem;color:var(--ink3);}
.f3d .proto{font-family:var(--mono);font-size:0.68rem;letter-spacing:0.08em;color:var(--warn);border:1px solid rgba(240,180,60,0.45);border-radius:4px;padding:0 6px;margin-left:4px;}
.f3d .spacer{flex:1;}
.f3d .seg{display:inline-flex;background:var(--chrome2);border:1px solid var(--line);border-radius:8px;padding:2px;gap:2px;flex-wrap:wrap;}
.f3d .seg button{appearance:none;border:0;background:transparent;color:var(--ink2);font:600 0.8rem var(--ui);padding:5px 11px;border-radius:6px;cursor:pointer;white-space:nowrap;}
.f3d .seg button:hover{color:var(--ink);}
.f3d .seg button[aria-pressed="true"]{background:var(--chrome3);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line2);}
.f3d .seg button:focus-visible,.f3d .tbtn:focus-visible,.f3d .tree input:focus-visible,.f3d .asm input:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .work{display:grid;grid-template-columns:minmax(0,1fr) 330px;gap:10px;min-height:0;}
.f3d .stage{position:relative;min-height:440px;border-radius:10px;overflow:hidden;border:1px solid var(--line);background:#e9edf1;}
.f3d #f3d-cv{display:block;width:100%;height:100%;touch-action:none;}
.f3d #f3d-labels{position:absolute;inset:0;pointer-events:none;}
.f3d .dim{font:600 12px var(--mono);color:#172230;background:rgba(255,255,255,0.88);border:1px solid rgba(23,34,48,0.18);border-radius:4px;padding:1px 6px;white-space:nowrap;}
.f3d .dim small{font-weight:500;color:#4b5b6e;margin-left:3px;}
.f3d .dim.src{border-color:rgba(20,120,130,0.45);}
.f3d .dim.src em{font-style:normal;font-weight:500;color:#0d6b73;margin-left:5px;font-size:11px;}
.f3d .dim.src.prov{border-color:rgba(214,138,0,0.7);background:rgba(255,248,230,0.94);}
.f3d .dim.src.prov em{color:#9a5b00;}
.f3d .ptitle{font:700 13px var(--ui);color:#10202e;background:rgba(255,255,255,0.9);border:1px solid rgba(23,34,48,0.16);border-radius:6px;padding:3px 9px;white-space:nowrap;box-shadow:0 1px 3px rgba(15,25,40,0.12);}
.f3d .ptitle small{display:block;font:500 11px var(--ui);color:#4b5b6e;}
.f3d .tools{position:absolute;left:10px;top:10px;right:132px;display:flex;flex-wrap:wrap;gap:8px;pointer-events:none;}
.f3d .tgrp{pointer-events:auto;display:inline-flex;align-items:center;gap:2px;background:rgba(15,20,26,0.86);backdrop-filter:blur(6px);border:1px solid rgba(255,255,255,0.08);border-radius:9px;padding:3px;}
.f3d .tgrp .cap{font:600 0.66rem var(--ui);letter-spacing:0.1em;color:var(--ink3);padding:0 6px 0 7px;text-transform:uppercase;}
.f3d .tbtn{appearance:none;border:0;background:transparent;color:var(--ink2);font:600 0.78rem var(--ui);padding:5px 9px;border-radius:6px;cursor:pointer;white-space:nowrap;}
.f3d .tbtn:hover{color:var(--ink);background:rgba(255,255,255,0.06);}
.f3d .tbtn[aria-pressed="true"]{color:#04262a;background:var(--accent);}
.f3d .tbtn:disabled{opacity:0.35;cursor:not-allowed;}
.f3d .legend{position:absolute;right:12px;bottom:40px;width:300px;max-width:calc(100% - 24px);background:rgba(15,20,26,0.9);border:1px solid rgba(255,255,255,0.08);border-radius:9px;padding:9px 12px 8px;color:var(--ink);}
.f3d .legend h3{margin:0 0 6px;font:700 0.78rem var(--ui);letter-spacing:0.04em;display:flex;align-items:center;gap:4px;}
.f3d .lg-fold{margin-left:auto;appearance:none;border:0;background:transparent;color:var(--ink2);cursor:pointer;font-size:0.8rem;line-height:1;padding:2px 4px;border-radius:4px;}
.f3d .lg-fold:hover{color:var(--ink);background:rgba(255,255,255,0.08);}
.f3d .lg-fold:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .legend.fold .lg-ctl,.f3d .legend.fold .lg-rows,.f3d .legend.fold .lg-lv,.f3d .legend.fold p{display:none;}
.f3d .legend.fold{width:220px;}
.f3d .legend h3 .hlp{vertical-align:1px;}
.f3d .lg-ctl{display:flex;gap:6px;margin:0 0 7px;}
.f3d .lg-seg{display:flex;flex:1;min-width:0;}
.f3d .lg-seg button{flex:1;font-size:0.68rem;padding:2px 4px;}
.f3d .lg-grid{display:grid;grid-template-columns:auto minmax(90px,1fr) auto;column-gap:8px;row-gap:3px;align-items:center;}
.f3d .lg-rows{display:contents;}
.f3d .lg-bar{position:relative;height:12px;border-radius:3px;}
.f3d .lg-ticks{position:relative;height:15px;margin-bottom:2px;font:500 0.64rem var(--mono);color:var(--ink2);}
.f3d .lg-ticks span{position:absolute;top:3px;transform:translateX(-50%);white-space:nowrap;}
.f3d .lg-ticks span.l{transform:none;}
.f3d .lg-ticks span.r{transform:translateX(-100%);}
.f3d .lg-ticks i{position:absolute;top:0;width:1px;height:3px;background:var(--ink3);transform:translateX(-50%);}
.f3d .lg-k{font-size:0.7rem;color:var(--ink3);white-space:nowrap;}
.f3d .lg-k.est{font-style:italic;}
.f3d .lg-v{font:0.7rem var(--mono);color:var(--ink);text-align:right;white-space:nowrap;}
.f3d .lg-sp{position:relative;display:block;height:4px;background:rgba(255,255,255,0.08);border-radius:2px;}
.f3d .lg-sp b{position:absolute;top:0;height:4px;min-width:3px;background:var(--ink2);border-radius:2px;}
.f3d .lg-sp.est b{background:repeating-linear-gradient(90deg,var(--ink2) 0 4px,transparent 4px 6px);}
.f3d .lg-k.off,.f3d .lg-sp.off,.f3d .lg-v.off{opacity:0.4;}
.f3d .legend p{margin:6px 0 0;font-size:0.66rem;color:var(--ink3);line-height:1.4;}
.f3d .lg-lv{display:grid;grid-template-columns:repeat(4,1fr);gap:3px;margin-top:6px;}
.f3d .lg-lv span{font-size:0.66rem;text-align:center;border-radius:3px;padding:1px 0;color:#0f141a;font-weight:700;}
.f3d .hint{position:absolute;left:12px;bottom:10px;font-size:0.72rem;color:#3b4a5c;background:rgba(255,255,255,0.72);border-radius:5px;padding:2px 8px;}
.f3d .loading{position:absolute;inset:0;display:grid;place-items:center;font:600 0.9rem var(--ui);color:#3b4a5c;background:#e9edf1;}
.f3d .secbar{position:absolute;left:50%;bottom:12px;transform:translateX(-50%);z-index:4;display:flex;align-items:center;gap:10px;background:rgba(15,20,26,0.9);border:1px solid rgba(255,255,255,0.08);border-radius:10px;padding:6px 10px;color:var(--ink);max-width:calc(100% - 24px);flex-wrap:wrap;}
.f3d .secbar .cap{font:600 0.66rem var(--ui);letter-spacing:0.1em;color:var(--ink3);text-transform:uppercase;}
.f3d .secbar .seg button{font-size:0.74rem;padding:3px 9px;}
.f3d .secbar input{width:220px;accent-color:var(--accent);}
.f3d .secbar .val{font:0.74rem var(--mono);color:var(--ink2);min-width:120px;}
.f3d #f3d-labels{z-index:1;}
.f3d .tools,.f3d .legend,.f3d .hint{z-index:3;}
.f3d .stackup{position:absolute;right:136px;top:62px;z-index:3;width:210px;background:rgba(15,20,26,0.92);border:1px solid rgba(255,255,255,0.08);border-radius:9px;padding:9px 11px;color:var(--ink);font-size:0.76rem;}
.f3d .stackup h3{margin:0 0 6px;font:700 0.76rem var(--ui);letter-spacing:0.04em;}
.f3d .su-row{display:grid;grid-template-columns:16px 1fr auto;gap:0 8px;align-items:center;padding:3px 0;border-top:1px solid var(--line);}
.f3d .su-row i{width:14px;height:14px;border-radius:3px;display:block;box-sizing:border-box;}
.f3d .su-row b{font:500 0.8rem var(--mono);text-align:right;}
.f3d .su-row em{grid-column:2 / 4;font-style:normal;font-size:0.66rem;line-height:1.2;margin-top:-1px;}
.f3d .su-row em.param{color:var(--t-param);}
.f3d .su-row em.prov{color:var(--t-prov);}
.f3d .su-sum{margin-top:5px;font-size:0.7rem;color:var(--ink2);}
.f3d .tip{position:absolute;z-index:6;pointer-events:none;width:268px;background:rgba(15,20,26,0.95);border:1px solid rgba(255,255,255,0.1);border-radius:9px;padding:9px 11px;color:var(--ink);font-size:0.76rem;line-height:1.5;box-shadow:0 8px 24px rgba(0,0,0,0.28);}
.f3d .tip b{font-size:0.84rem;}
.f3d .tip .row{display:flex;justify-content:space-between;gap:10px;}
.f3d .tip .row span:first-child{color:var(--ink3);white-space:nowrap;flex-shrink:0;}
.f3d .tip .row span:last-child{font-family:var(--mono);text-align:right;}
.f3d .tip .lv{display:inline-block;border-radius:4px;padding:0 6px;font-weight:700;color:#0f141a;margin-left:6px;}
.f3d .tip .warn{color:var(--warn);margin-top:4px;}
.f3d .tip hr{border:0;border-top:1px solid var(--line);margin:6px 0;}
.f3d .side{display:flex;flex-direction:column;gap:10px;min-height:0;overflow:auto;padding-right:2px;}
.f3d .card{background:var(--chrome2);border:1px solid var(--line);border-radius:10px;padding:10px 12px;}
.f3d .card h2{margin:0 0 8px;font:700 0.72rem var(--ui);letter-spacing:0.12em;color:var(--ink3);text-transform:uppercase;display:flex;align-items:center;gap:8px;}
.f3d .card h2 .cnt{font-family:var(--mono);letter-spacing:0;color:var(--warn);text-transform:none;}
.f3d .tree{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:1px;}
.f3d .tree li{display:grid;grid-template-columns:auto 1fr auto;gap:0 8px;align-items:start;padding:5px 6px;border-radius:7px;cursor:pointer;}
.f3d .tree li:hover,.f3d .tree li.sel{background:var(--accent-soft);}
.f3d .tree input{margin:3px 0 0;accent-color:var(--accent);}
.f3d .tree .nm{font-weight:600;font-size:0.82rem;line-height:1.35;}
.f3d .tree .sp{grid-column:2 / 4;font:0.7rem var(--mono);color:var(--ink2);line-height:1.4;}
.f3d .tag{font:700 0.62rem var(--ui);letter-spacing:0.04em;border-radius:4px;padding:0 5px;border:1px solid currentColor;white-space:nowrap;align-self:center;}
.f3d .tag.param{color:var(--t-param);}
.f3d .tag.data{color:var(--t-data);}
.f3d .tag.ait{color:var(--t-ait);}
.f3d .tag.deco{color:var(--t-deco);}
.f3d .tag.prov{color:var(--t-prov);}
.f3d .srcl{margin:0;display:grid;grid-template-columns:auto 1fr;gap:5px 10px;font-size:0.76rem;}
.f3d .srcl dt{color:var(--ink2);}
.f3d .srcl dd{margin:0;text-align:right;}
.f3d .srcl dd b{font-family:var(--mono);font-weight:500;color:var(--ink);font-variant-numeric:tabular-nums;}
.f3d .srcl dd span{display:block;font-size:0.68rem;color:var(--ink3);}
.f3d .asm{display:flex;flex-direction:column;gap:10px;font-size:0.78rem;}
.f3d .asm .q{border:1px solid var(--line2);border-radius:6px;padding:7px 9px;background:var(--warn-soft);}
.f3d .asm .q > div:first-child{font-weight:600;color:var(--ink);}
.f3d .asm .q p{margin:2px 0 0;color:var(--ink2);font-size:0.72rem;line-height:1.5;}
.f3d .asm .q p b{color:var(--ink);font-weight:600;}
.f3d .asm .q p.bad{color:var(--warn);}
.f3d .asm input[type=range]{width:100%;accent-color:var(--warn);margin:6px 0 0;}
.f3d .asm .rng{display:flex;justify-content:space-between;font:0.66rem var(--mono);color:var(--ink3);}
.f3d .asm .seg{margin-top:5px;}
.f3d .asm .seg button{font-size:0.74rem;padding:3px 9px;}
.f3d .kv{margin:0;display:grid;grid-template-columns:auto 1fr;gap:4px 10px;font-size:0.8rem;}
.f3d .kv dt{color:var(--ink3);}
.f3d .kv dd{margin:0;text-align:right;font-family:var(--mono);font-variant-numeric:tabular-nums;}
.f3d .kv.kvw{grid-template-columns:minmax(0,1fr) max-content;}   /* 疊板分頁：標籤長、值是文字 → 標籤換行，值不擠成一字一行 */
.f3d .kv.kvw dd{white-space:nowrap;font-family:inherit;}
.f3d .status{display:flex;flex-wrap:wrap;gap:4px 18px;font:0.76rem var(--mono);color:var(--ink2);padding:2px 2px;}
.f3d .status b{color:var(--ink);font-weight:500;}
.f3d .stabs{display:grid;grid-template-columns:repeat(8,auto);gap:2px;background:var(--chrome2);border:1px solid var(--line);border-radius:9px;padding:3px;position:sticky;top:0;z-index:2;}
.f3d .stabs button{appearance:none;border:0;background:transparent;color:var(--ink2);font:600 0.76rem var(--ui);padding:6px 4px;border-radius:6px;cursor:pointer;white-space:nowrap;}
.f3d .stabs button:hover{color:var(--ink);}
.f3d .stabs button[aria-selected="true"]{background:var(--chrome3);color:var(--ink);box-shadow:inset 0 0 0 1px var(--line2);}
.f3d .stabs button:focus-visible,.f3d .fld:focus-visible,.f3d .ibtn:focus-visible,.f3d .pbtn:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .stabs .cnt{color:var(--warn);font-family:var(--mono);font-size:0.7rem;margin-left:2px;}
.f3d .pstack{display:flex;flex-direction:column;gap:10px;}
.f3d .card h2 .cnt2{font-family:var(--mono);letter-spacing:0;color:var(--ink2);text-transform:none;font-weight:500;}
.f3d .note{margin:0 0 8px;font-size:0.72rem;color:var(--ink2);line-height:1.5;}
.f3d .note b{color:var(--ink);font-weight:600;}
.f3d .note.warn{color:var(--warn);margin:8px 0 0;}
.f3d .ch,.f3d .cr{display:grid;grid-template-columns:minmax(0,1fr) 54px minmax(0,1fr) 22px 22px;gap:5px;align-items:center;}
.f3d .ibtn[aria-pressed="true"]{background:var(--accent);color:#04262a;border-color:var(--accent);}
.f3d .ibtn[aria-pressed="mixed"]{color:var(--accent);border-color:var(--accent);box-shadow:inset 0 -3px 0 var(--accent);}
.f3d .ch{font-size:0.66rem;color:var(--ink3);letter-spacing:0.04em;padding:0 0 4px;border-bottom:1px solid var(--line);}
.f3d .cr{padding:5px 2px;border-bottom:1px solid var(--line);border-radius:6px;cursor:pointer;}
.f3d .cr.sel{background:var(--accent-soft);}
.f3d .cr.ovr{box-shadow:inset 3px 0 0 #2dd4bf;}   /* 元件設定改走另一面的列（同工具元件表的青綠色）*/
.f3d .cn{min-width:0;display:grid;grid-template-columns:18px minmax(0,1fr);column-gap:5px;align-items:center;}
.f3d .cn .eye{grid-row:1 / span 2;width:18px;height:18px;}
.f3d .cn b,.f3d .cn small{grid-column:2;}
.f3d .cn b{display:block;font-size:0.78rem;font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.f3d .cn small{display:block;font-size:0.66rem;color:var(--ink3);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.f3d .fld{width:100%;min-width:0;box-sizing:border-box;background:var(--chrome);border:1px solid var(--line2);border-radius:5px;color:var(--ink);font:0.76rem var(--mono);padding:4px 5px;}
.f3d select.fld{font-family:var(--ui);padding:4px 3px;}
.f3d .fld::placeholder{color:var(--ink3);}
.f3d .fld.chg{border-color:var(--warn);}
.f3d .fld.bad{border-color:#e05252;}
.f3d .ibtn{appearance:none;border:1px solid var(--line2);background:var(--chrome3);color:var(--ink2);border-radius:5px;width:22px;height:22px;display:grid;place-items:center;font:600 0.7rem var(--ui);cursor:pointer;padding:0;}
.f3d .ibtn:hover:not(:disabled){color:var(--ink);border-color:var(--ink3);}
.f3d .ibtn:disabled{opacity:0.3;cursor:default;}
.f3d .plist{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:3px;}
.f3d .plist li{display:grid;grid-template-columns:34px minmax(0,1fr) auto;gap:4px 5px;align-items:center;padding:4px;border-radius:7px;border:1px solid transparent;cursor:pointer;}
.f3d .plist .pl2{grid-column:1 / 4;display:grid;grid-template-columns:auto 50px 22px 22px 6px auto 50px 22px 22px;gap:3px;align-items:center;font-size:0.66rem;color:var(--ink3);}
.f3d .plist .pl2 .fld{padding:3px 4px;}
.f3d .plist li.sel{border-color:var(--accent);background:var(--accent-soft);}
.f3d .plist .pn{font:600 0.7rem var(--mono);color:var(--ink2);white-space:nowrap;}
/* 步進器：◀ 數字 ▶（數字直接顯示目前位置；按住連續、越按越快） */
  .f3d .stp{display:grid;grid-template-columns:20px minmax(0,1fr) 20px;gap:2px;align-items:center;min-width:0;}
.f3d .stp .ibtn{width:20px;height:24px;}
.f3d .stp .fld{text-align:center;padding:4px 2px;}
.f3d .ibtn[data-hold],.f3d .plist .ibtn[data-a="l"],.f3d .plist .ibtn[data-a="r"],.f3d .plist .ibtn[data-a="up"],.f3d .plist .ibtn[data-a="dn"]{touch-action:manipulation;user-select:none;-webkit-user-select:none;-webkit-touch-callout:none;}
.f3d .ibtn.holding{background:var(--accent);color:#04262a;border-color:var(--accent);}
.f3d .stp .cx{appearance:none;border:1px dashed var(--line2);background:transparent;color:var(--ink2);border-radius:5px;height:24px;min-width:0;padding:0 3px;font:600 0.7rem var(--mono);cursor:pointer;white-space:nowrap;overflow:hidden;}
.f3d .stp .cx:hover{color:var(--ink);border-color:var(--ink3);}
.f3d .stp .cx[aria-expanded="true"]{border-style:solid;color:var(--ink);background:var(--chrome3);}
.f3d .stp .cx.chg{border-color:var(--warn);}
.f3d .stp .cx:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .cr.sub{padding:3px 2px 3px 12px;border-bottom:1px dashed var(--line);}
.f3d .cr.sub .cn b{font:600 0.7rem var(--mono);color:var(--ink2);}
.f3d .fld.ref{border-color:transparent;background:transparent;color:var(--ink);padding-left:0;cursor:default;}
.f3d .selbar{position:absolute;left:12px;bottom:10px;z-index:4;display:flex;align-items:center;gap:10px;max-width:calc(100% - 24px);box-sizing:border-box;background:rgba(15,20,26,0.93);border:1px solid var(--accent);border-radius:8px;padding:4px 5px 4px 10px;color:var(--ink);font-size:0.74rem;line-height:1.4;box-shadow:0 6px 18px rgba(0,0,0,0.22);}
.f3d .selbar span{min-width:0;}
.f3d .selbar b{color:var(--accent);font-weight:700;}
.f3d .selbar .pbtn{background:var(--accent);color:#04262a;border-color:var(--accent);padding:3px 12px;flex:none;}
.f3d .selbar .pbtn.ghost{background:transparent;color:var(--ink);border-color:var(--line2);margin-right:-4px;}
/* 在 3D 隱藏（👁）：清單上的小眼睛（按下＝藏起來，名稱變淡）；左下提示「已隱藏 N 個 · 全部顯示」 */
.f3d .eye svg{width:12px;height:12px;display:block;}
.f3d .eye .e-off{display:none;}
.f3d .eye[aria-pressed="true"] .e-on{display:none;}
.f3d .eye[aria-pressed="true"] .e-off{display:block;}
.f3d .cr.hid .cn b,.f3d .cr.hid .cn small,.f3d .plist li.hid .pn,.f3d .plist li.hid .p-t{opacity:0.5;}
.f3d .hidebar{position:absolute;left:12px;bottom:44px;z-index:4;display:flex;align-items:center;gap:8px;background:rgba(15,20,26,0.9);border:1px solid rgba(255,255,255,0.1);border-radius:8px;padding:3px 4px 3px 9px;color:var(--ink2);font-size:0.72rem;line-height:1.4;max-width:calc(100% - 24px);box-sizing:border-box;}
.f3d .hidebar b{color:var(--ink);font-weight:700;}
.f3d .hidebar .pbtn{padding:2px 10px;font-size:0.72rem;flex:none;}
/* 鰭片分頁：截斷（空氣層）的長度／寬度／位置步進器 */
.f3d .cut-form{display:grid;grid-template-columns:minmax(0,1fr) 118px 44px;gap:6px 6px;align-items:center;margin-top:8px;font-size:0.74rem;}
.f3d .cut-form label{color:var(--ink2);line-height:1.3;}
.f3d .cut-form .stp{grid-template-columns:22px minmax(0,1fr) 22px;}
.f3d .cut-form .stp .ibtn{width:22px;}
.f3d .cut-form .pbtn{padding:3px 6px;font-size:0.7rem;}
.f3d .cut-form .pbtn:disabled{opacity:0.4;cursor:default;}
.f3d .cut-sum{margin:8px 0 0!important;padding-top:6px;border-top:1px solid var(--line);font-family:var(--mono);font-size:0.7rem!important;}
.f3d .note.fin-edge{margin:8px 0;}
/* 通道配對（FDD）：元件分頁上方的開關＋說明 */
.f3d .pairbox{background:var(--chrome);border:1px solid var(--line2);border-radius:8px;padding:6px 8px 7px;margin:0 0 8px;}
.f3d .pairbox .pb-h{display:flex;align-items:center;justify-content:space-between;gap:8px;font:700 0.76rem var(--ui);color:var(--ink);}
.f3d .pairbox .seg button{padding:2px 12px;font-size:0.72rem;}
.f3d .pairbox p{margin:5px 0 0;font-size:0.7rem;color:var(--ink2);line-height:1.55;}
.f3d .pairbox p b{color:var(--ink);font-weight:600;}
.f3d .pairbox p .pw{color:var(--warn);}
.f3d .status .saved{color:var(--ink3);}
.f3d .status .saved.err{color:var(--warn);}
.f3d .pbx{display:flex;gap:2px;}
.f3d .padd{display:flex;gap:6px;margin-top:8px;align-items:center;flex-wrap:wrap;}
.f3d .padd select{width:auto;flex:1 1 90px;}
.f3d .pbtn{appearance:none;border:1px solid var(--line2);background:var(--chrome3);color:var(--ink);border-radius:6px;font:600 0.76rem var(--ui);padding:4px 10px;cursor:pointer;white-space:nowrap;}
.f3d .pbtn.ghost{background:transparent;color:var(--ink2);}
.f3d .pbtn:hover{border-color:var(--ink3);}
/* 輸出 PDF：兩頁預覽＋存檔 */
  .f3d .pdfdlg{position:fixed;inset:0;z-index:50;background:rgba(8,12,16,0.62);display:grid;place-items:center;padding:16px;}
.f3d .pdf-card{width:min(1000px,100%);max-height:100%;display:flex;flex-direction:column;background:var(--chrome2);border:1px solid var(--line2);border-radius:12px;box-shadow:0 18px 50px rgba(0,0,0,0.4);overflow:hidden;}
.f3d .pdf-top,.f3d .pdf-bot{display:flex;align-items:center;gap:12px;padding:10px 12px;}
.f3d .pdf-top{border-bottom:1px solid var(--line);}
.f3d .pdf-bot{border-top:1px solid var(--line);}
.f3d .pdf-top h3{margin:0;font:700 0.9rem var(--ui);color:var(--ink);white-space:nowrap;}
.f3d .pdf-st{flex:1;min-width:0;font:0.74rem var(--mono);color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.f3d .pdf-pages{flex:1;min-height:180px;overflow:auto;display:flex;flex-wrap:wrap;gap:14px;justify-content:center;align-content:flex-start;padding:14px;background:#56616d;}
.f3d .pdf-pages img{width:min(450px,100%);height:auto;background:#fff;box-shadow:0 4px 16px rgba(0,0,0,0.35);}
.f3d .pdf-note{flex:1;min-width:0;margin:0;font-size:0.74rem;color:var(--ink2);}
.f3d .pdf-bot .pbtn{background:var(--accent);color:#04262a;border-color:var(--accent);padding:5px 16px;}
.f3d .pdf-bot .pbtn:disabled{opacity:0.45;cursor:default;}
.f3d .ptag{font:600 11px var(--mono);color:#10202e;background:rgba(255,255,255,0.92);border:1px solid rgba(23,34,48,0.22);border-radius:4px;padding:0 5px;white-space:nowrap;}
.f3d .ptag.sel{background:#1fc6d2;color:#04262a;border-color:#0d6b73;}
.f3d .tag.edit{color:var(--accent);}
.f3d .su-row em.auto{color:var(--t-data);}
.f3d .hint.dark{color:#e6ecf2;background:rgba(15,20,26,0.7);}
.f3d .hint.edit{color:#04262a;background:rgba(31,198,210,0.9);}
/* 視角方塊（ViewCube）：跟著相機轉；點一面＝那個方向的正視圖（正交投影） */
  .f3d .vcube{position:absolute;right:12px;top:12px;z-index:4;display:flex;flex-direction:column;align-items:center;gap:8px;pointer-events:none;}
.f3d .vc-box{--vh:25px;width:calc(var(--vh) * 2);height:calc(var(--vh) * 2);position:relative;margin:8px 8px 12px;}
.f3d .vc-cube{position:absolute;inset:0;transform-style:preserve-3d;}
.f3d .vc-f{position:absolute;inset:0;appearance:none;margin:0;padding:0;display:flex;flex-direction:column;align-items:center;justify-content:center;border:1px solid rgba(23,34,48,0.4);border-radius:4px;background:rgba(247,249,251,0.96);color:#142130;font:700 12px var(--ui);line-height:1.05;cursor:pointer;backface-visibility:hidden;-webkit-backface-visibility:hidden;pointer-events:auto;}
.f3d .vc-f small{font:600 9px var(--ui);color:#4b5b6e;letter-spacing:0.02em;min-height:9px;}
.f3d .vc-f:hover,.f3d .vc-f:focus-visible,.f3d .vc-f.on{background:#1fc6d2;color:#04262a;outline:none;}
.f3d .vc-f:hover small,.f3d .vc-f:focus-visible small,.f3d .vc-f.on small{color:#04262a;}
.f3d .vc-front{transform:translateZ(var(--vh));}
.f3d .vc-back{transform:rotateY(180deg) translateZ(var(--vh));}
.f3d .vc-right{transform:rotateY(90deg) translateZ(var(--vh));}
.f3d .vc-left{transform:rotateY(-90deg) translateZ(var(--vh));}
.f3d .vc-top{transform:rotateX(90deg) translateZ(var(--vh));}
.f3d .vc-bottom{transform:rotateX(-90deg) translateZ(var(--vh));}
.f3d .vc-ctl{display:flex;gap:2px;pointer-events:auto;background:rgba(15,20,26,0.86);border:1px solid rgba(255,255,255,0.08);border-radius:8px;padding:2px;}
.f3d .vc-ctl .tbtn{font-size:0.72rem;padding:3px 7px;}
.f3d .vc-cross,.f3d .vc-pan{display:grid;gap:2px;pointer-events:auto;background:rgba(15,20,26,0.86);border:1px solid rgba(255,255,255,0.08);border-radius:8px;padding:3px;}
.f3d .vc-cross{grid-template-areas:"rl t rr ." "l f r b" ". d . .";grid-template-columns:repeat(4,26px);grid-auto-rows:21px;}
.f3d .vc-pan{grid-template-areas:". u ." "l c r" ". d .";grid-template-columns:repeat(3,26px);grid-auto-rows:22px;}
.f3d .vbtn{appearance:none;border:0;border-radius:4px;background:rgba(255,255,255,0.07);color:var(--ink2);font:600 0.72rem var(--ui);cursor:pointer;padding:0;display:grid;place-items:center;}
.f3d .vbtn:hover{color:var(--ink);background:rgba(255,255,255,0.16);}
.f3d .vbtn[aria-pressed="true"]{background:var(--accent);color:#04262a;}
.f3d .vbtn:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .vbtn svg{width:13px;height:13px;display:block;}
/* 屏蔽罩面板 */
  .f3d .shd-form{display:grid;grid-template-columns:minmax(0,1fr) 78px;gap:6px 10px;align-items:center;font-size:0.76rem;margin-bottom:10px;}
.f3d .shd-form label{color:var(--ink2);}
.f3d .shd-form .sub{grid-column:1 / 3;margin:-2px 0 0;font-size:0.68rem;color:var(--ink3);line-height:1.45;}
.f3d .shd-form .seg{justify-self:end;}
.f3d .shd-form .seg button{font-size:0.72rem;padding:3px 8px;}
.f3d .rules{margin:0 0 10px;padding-left:18px;font-size:0.72rem;color:var(--ink2);line-height:1.5;display:flex;flex-direction:column;gap:3px;}
.f3d .rules b{color:var(--ink);font-weight:600;}
.f3d .cav-h{font-size:0.66rem;color:var(--ink3);letter-spacing:0.04em;padding:0 2px 4px;border-bottom:1px solid var(--line);display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:8px;}
.f3d .cav{display:grid;grid-template-columns:minmax(0,1fr) auto auto;gap:2px 8px;font-size:0.74rem;padding:4px 2px;border-bottom:1px solid var(--line);align-items:center;cursor:pointer;border-radius:5px;}
.f3d .cav:hover,.f3d .cav.sel{background:var(--accent-soft);}
.f3d .cav b{font-weight:600;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.f3d .cav span{font-family:var(--mono);font-size:0.7rem;color:var(--ink2);white-space:nowrap;}
.f3d .cav .ok{color:#7fd79a;}
.f3d .cav .ng{color:var(--warn);}
.f3d .cav.big{cursor:default;}
.f3d .cav.big b{color:var(--ink2);font-weight:500;}
.f3d .note.res{color:var(--ink2);margin:6px 0 0;}
.f3d .note.est{color:var(--t-data);margin:6px 0 0;}
@container f3d (max-width:1280px){.f3d .work{grid-template-columns:minmax(0,1fr);}
.f3d .stage{min-height:64vh;}
.f3d .app{height:auto;}

  }
@container f3d (max-width:600px){.f3d .tgrp .cap{display:none;}
.f3d .tbtn{padding:4px 7px;font-size:0.74rem;}
.f3d .tools{gap:5px;left:6px;right:74px;top:6px;}
.f3d .vc-cross,.f3d .vc-pan{display:none;}
.f3d .stackup{right:12px;top:auto;bottom:60px;}
.f3d .vc-box{--vh:20px;margin:9px 8px 10px;}
.f3d .vcube{right:6px;top:6px;}
.f3d .vc-f{font-size:11px;}
.f3d .vc-f small{display:none;}
.f3d .stabs button{font-size:0.72rem;padding:6px 2px;}

  }
@media (prefers-reduced-motion:reduce){.f3d .tbtn,.f3d .seg button{transition:none;}
 }


.f3d .gate{position:absolute;inset:0;z-index:7;display:grid;place-items:center;padding:24px;background:rgba(15,20,26,0.9);color:var(--ink);font-size:0.9rem;text-align:center;}
.f3d .gate b{color:var(--warn);}

.f3d .ticon{display:inline-flex;align-items:center;justify-content:center;padding:5px 8px;}
.f3d .ticon svg{width:16px;height:16px;display:block;}
.f3d .ticon .fs-out{display:none;}
.f3d .ticon[aria-pressed="true"] .fs-in{display:none;}
.f3d .ticon[aria-pressed="true"] .fs-out{display:block;}
.f3d .ticon[aria-busy="true"]{opacity:0.55;cursor:progress;}
/* 專案名稱：右下角立體字（使用者要求：顏色清楚、字形圓潤，參考 Arial Rounded MT Bold）。字面亮藍、下面疊三層深藍當厚度、上緣一條白色高光；
   Arial Rounded MT Bold（Windows 有 Office／macOS 內建）→ 沒有就用 Nunito（Google Fonts，工具已載入）；font-synthesis:none 避免在已經是粗體的字上再加粗。
   選取元件時左下的操作列會拉長 → 讓開 */
.f3d .pname{position:absolute;right:16px;bottom:8px;z-index:2;max-width:42%;overflow:hidden;white-space:nowrap;text-overflow:ellipsis;pointer-events:none;
  padding:0 2px 7px;font:800 23px/1.25 "Arial Rounded MT Bold","Arial Rounded MT","Nunito","Noto Sans TC","Microsoft JhengHei",sans-serif;font-synthesis:none;letter-spacing:0.02em;color:#1f6fd6;
  text-shadow:0 -1px 0 rgba(255,255,255,0.65),0 1px 0 #0f4a96,0 2px 0 #0d3f82,0 3px 0 #0b356e,0 5px 6px rgba(10,20,35,0.32);}
.f3d .selbar:not([hidden]) ~ .pname{display:none;}
/* 全螢幕：整頁進瀏覽器全螢幕，3D 檢視器蓋滿畫面（工具的對話框 z-index 更高，照樣看得到） */
.f3d.f3d-fs{position:fixed;inset:0;z-index:3000;border-radius:0;overflow:auto;}
.f3d.f3d-fs .app{height:calc(100vh - 20px);}

/* 說明鈕（i）：長說明收在這裡，游標移過去／鍵盤聚焦／點一下才顯示（內容放在旁邊的 .hlpc，畫面不顯示） */
.f3d .hlp{appearance:none;display:inline-grid;place-items:center;width:15px;height:15px;margin-left:6px;padding:0;border-radius:50%;border:1px solid var(--line2);background:var(--chrome3);
  color:var(--ink2);font:italic 700 10px/1 Georgia,"Times New Roman",serif;cursor:help;vertical-align:1px;text-transform:none;letter-spacing:0;flex:none;}
.f3d .hlp:hover,.f3d .hlp[aria-expanded="true"]{color:#04262a;background:var(--accent);border-color:var(--accent);}
.f3d .hlp:focus-visible{outline:2px solid var(--accent);outline-offset:1px;}
.f3d .hlpc{display:none;}
.f3d .hbub{position:fixed;z-index:3200;max-width:340px;max-height:min(70vh,520px);overflow:auto;background:#0b1015;border:1px solid var(--line2);border-radius:9px;padding:9px 12px;
  color:var(--ink2);font:0.74rem/1.55 var(--ui);box-shadow:0 10px 28px rgba(0,0,0,0.45);pointer-events:auto;}
.f3d .hbub[hidden]{display:none;}
.f3d .hbub p{margin:0 0 6px;} .f3d .hbub p:last-child{margin-bottom:0;}
.f3d .hbub b{color:var(--ink);font-weight:600;}
.f3d .hbub .pw{color:var(--warn);}
.f3d .hbub .rules{margin:4px 0 0;}
.f3d .hbub > b:first-child,.f3d .hbub p + b{display:block;margin-top:6px;}
.f3d .pairbox #f3d-pair-s{margin:5px 0 0;}
.f3d .asm .q{background:var(--chrome);}
.f3d .asm .q.bad{background:var(--warn-soft);}
.f3d .asm .q > div:first-child{display:flex;align-items:center;}
.f3d .note.short{margin:6px 0 0;color:var(--ink3);}
.f3d .kv dt[title],.f3d .srcl dt[title]{text-decoration:underline dotted var(--ink3);text-underline-offset:3px;cursor:help;}

/* 熱分佈分頁（後處理） */
.f3d .thoff{display:flex;align-items:center;justify-content:space-between;gap:8px;background:var(--warn-soft);border:1px solid rgba(240,180,60,0.35);border-radius:8px;padding:6px 8px;margin:0 0 8px;}
.f3d .thoff p{margin:0;font-size:0.72rem;color:var(--ink);}
.f3d .thf{display:grid;grid-template-columns:minmax(0,1fr) 150px;gap:6px 8px;align-items:center;margin:0 0 10px;font-size:0.74rem;}
.f3d .thf label{color:var(--ink2);}
.f3d .thf .seg{justify-self:stretch;}
.f3d .thf .seg button{flex:1;padding:3px 6px;font-size:0.72rem;}
.f3d .thf .fld:disabled{opacity:0.45;}
.f3d .thf .sub{grid-column:1/-1;margin:0;font-size:0.7rem;color:var(--ink3);line-height:1.5;}
.f3d .thf .sub b{color:var(--ink2);font-weight:600;}
.f3d .pbh{display:flex;gap:4px;}
.f3d .pbh .pbtn{padding:2px 8px;font-size:0.7rem;}
.f3d .pbtn[aria-pressed="true"]{background:var(--accent);color:#04262a;border-color:var(--accent);}
.f3d .pbtn:disabled{opacity:0.4;cursor:default;}
.f3d .thmax{margin-top:6px;font-size:0.72rem;}
.f3d .thmax dt{white-space:nowrap;}
.f3d .thmax .off{opacity:0.45;}
.f3d .thmax dd small{display:block;color:var(--ink3);font-family:var(--ui);font-size:0.66rem;}
.f3d .plst{list-style:none;margin:6px 0 0;padding:0;display:grid;gap:3px;}
.f3d .plst li{display:grid;grid-template-columns:28px minmax(0,1fr) auto 22px;gap:6px;align-items:center;font-size:0.72rem;background:var(--chrome2);border:1px solid var(--line);border-radius:6px;padding:3px 4px 3px 6px;}
.f3d .plst b{font-family:var(--mono);color:var(--accent);}
.f3d .plst .pw{color:var(--ink2);overflow:hidden;text-overflow:ellipsis;white-space:nowrap;}
.f3d .plst .pt{font-family:var(--mono);color:var(--ink);text-align:right;white-space:nowrap;}
.f3d .plst .ibtn{width:22px;height:22px;}
.f3d .stage.placing canvas{cursor:crosshair!important;}
/* 最高溫標記、探針（3D 上的標籤，底邊中間對準那一點） */
.f3d .tmk{top:-6px;font:600 11px var(--mono);color:#10202e;background:rgba(255,255,255,0.94);border:1px solid rgba(15,25,40,0.35);border-radius:5px;padding:1px 6px 2px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,0.35);pointer-events:none;}
.f3d .tmk::before{content:"";position:absolute;left:50%;top:100%;width:1px;height:var(--lift,0px);background:rgba(255,255,255,0.85);}
.f3d .tmk::after{content:"";position:absolute;left:50%;bottom:calc(-6px - var(--lift,0px));width:0;height:0;margin-left:-5px;border:5px solid transparent;border-bottom:0;border-top:6px solid rgba(255,255,255,0.94);}
.f3d .tmk small{display:block;font:500 10px var(--ui);color:#4b5b6e;}
.f3d .tmk.top{border:2px solid #10202e;font-weight:800;}
.f3d .tmk.est b{font-style:italic;}
.f3d .tprb{top:-10px;font:700 11px var(--mono);color:#04262a;background:#9ff3f8;border:1px solid #0d6b73;border-radius:5px;padding:0 5px;white-space:nowrap;pointer-events:none;box-shadow:0 1px 3px rgba(0,0,0,0.4);}
.f3d .tprb::before{content:"";position:absolute;left:50%;bottom:calc(-6px - var(--lift,0px));width:1px;height:calc(6px + var(--lift,0px));background:#0d6b73;}
.f3d .tprb::after{content:"";position:absolute;left:50%;bottom:calc(-14.5px - var(--lift,0px));width:7px;height:7px;margin-left:-4.5px;border-radius:50%;background:#1fc6d2;border:1px solid #04262a;}
.f3d .lg-ov{font-style:normal;color:var(--warn);font-size:0.6rem;margin-left:3px;cursor:help;}
.f3d .lg-bar i.iso{position:absolute;top:0;bottom:0;width:1px;background:rgba(0,0,0,0.75);}

/* ── FR2 專用（viewer3dFr2.js）── */
.f3d .stabs{grid-template-columns:repeat(8,auto);gap:0;}
.f3d .stabs button{font-size:0.72rem;padding:6px 2px;}
.f3d .stag{font:600 11px var(--ui);color:#0b4f8a;background:rgba(255,255,255,0.88);border:1px solid #6fb6f0;border-radius:5px;padding:2px 7px;white-space:nowrap;pointer-events:none;line-height:1.35;}
.f3d .stag small{display:block;font-weight:500;font-size:10px;color:#36597a;}
.f3d .btag{font:600 11px var(--ui);color:#fff;background:rgba(15,20,26,0.86);border:1px solid var(--bc,#5fd4dc);border-radius:5px;padding:2px 7px;white-space:nowrap;pointer-events:none;line-height:1.35;}
.f3d .btag small{display:block;font-weight:500;font-size:10px;color:#c9d6e2;}
.f3d .crow{display:grid;grid-template-columns:minmax(0,1fr) 62px 104px 22px 22px;gap:4px 5px;align-items:center;}
.f3d .ctab .ch{display:grid;grid-template-columns:minmax(0,1fr) 62px 104px 22px 22px;gap:4px 5px;}
.f3d .cgrp{font:700 0.7rem var(--ui);letter-spacing:0.06em;color:var(--ink3);padding:8px 2px 3px;border-bottom:1px solid var(--line);}
.f3d .cgrp b{color:var(--ink2);}
.f3d .fld.lock{border-color:transparent;background:transparent;color:var(--ink2);cursor:default;padding-left:2px;}
.f3d #f3d-bf .row{display:flex;align-items:center;gap:8px;font-size:0.8rem;margin:5px 0;color:var(--ink2);}
.f3d #f3d-bf .row > span:first-child{flex:1;}
.f3d #f3d-bf .row input[type=number]{width:64px;background:var(--chrome);color:var(--ink);border:1px solid var(--line2);border-radius:5px;padding:2px 5px;font:500 0.8rem var(--mono);text-align:right;}
.f3d #f3d-bf .row select{background:var(--chrome);color:var(--ink);border:1px solid var(--line2);border-radius:5px;padding:2px 4px;font-size:0.78rem;max-width:200px;}
.f3d #f3d-bf .row .x{color:var(--ink3);}
.f3d #f3d-bf .bf-auto{appearance:none;flex:none;min-width:44px;border:1px solid var(--line2);background:var(--chrome3);color:var(--ink2);font:600 0.72rem var(--ui);border-radius:999px;padding:2px 9px;cursor:pointer;}
.f3d #f3d-bf .bf-auto:hover{color:var(--ink);border-color:var(--ink3);}
.f3d #f3d-bf .bf-auto.on{color:var(--t-param);border-color:rgba(95,212,220,.55);background:rgba(95,212,220,.13);}
.f3d #f3d-bf .bf-auto:focus-visible{outline:2px solid var(--t-param);outline-offset:1px;}
.f3d #f3d-bf .warn,.f3d #f3d-stk .warn,.f3d #f3d-fin .warn{font-size:0.75rem;color:var(--warn);line-height:1.45;margin-top:5px;}
.f3d #f3d-bf .note,.f3d #f3d-stk .note,.f3d #f3d-fin .note{margin:5px 0 0;}
.f3d .bf-leg{display:flex;flex-wrap:wrap;gap:4px 12px;font-size:0.74rem;color:var(--ink2);margin:0 0 4px;}
.f3d .bf-leg span{display:inline-flex;align-items:center;gap:5px;}
.f3d .bf-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;flex-shrink:0;}
.f3d .tag.man{color:var(--warn);}
.f3d #f3d-bf .antman{border:1px solid var(--warn);border-radius:8px;padding:7px 8px;margin:0 0 8px;font-size:0.75rem;line-height:1.5;color:var(--ink);}
.f3d #f3d-bf .antman b{color:var(--warn);}
.f3d #f3d-bf .antman .mini{margin-top:6px;border-color:var(--warn);color:var(--ink);}
.f3d .tag.auto{color:var(--t-param);}
.f3d .mini{appearance:none;border:1px solid var(--line2);background:var(--chrome3);color:var(--ink2);font:600 0.74rem var(--ui);border-radius:6px;padding:3px 9px;cursor:pointer;}
.f3d .mini:hover{color:var(--ink);}
.f3d .stk-svg{width:100%;height:auto;display:block;background:#0b1015;border:1px solid var(--line);border-radius:8px;margin:2px 0 6px;}
.f3d .stk-leg{display:flex;flex-wrap:wrap;gap:3px 12px;font-size:0.72rem;color:var(--ink2);margin:0 0 6px;}
.f3d .stk-leg i{display:inline-block;width:10px;height:10px;border-radius:2px;margin-right:4px;vertical-align:-1px;}
.f3d .stk-h{font:700 0.72rem var(--ui);color:var(--ink2);margin:8px 0 3px;}
.f3d .sinkh{font:700 0.76rem var(--ui);color:var(--ink);margin:8px 0 4px;display:flex;gap:8px;align-items:baseline;}
.f3d .sinkh small{font-weight:500;color:var(--ink3);}
`;
const F3D_HTML = `
<div class="app">

  <div class="work">
    <section class="stage" id="f3d-stage" aria-label="FR2 3D 視窗">
      <canvas id="f3d-cv"></canvas>
      <div id="f3d-labels"></div>
      <div class="tools">
        <div class="tgrp" aria-label="狀態"><span class="cap">狀態</span>
          <button class="tbtn" data-state="asm" aria-pressed="true">組裝</button>
          <button class="tbtn" data-state="exp" aria-pressed="false">爆炸</button>
          <button class="tbtn" data-state="flat" aria-pressed="false">拆機攤開</button>
        </div>
        <div class="tgrp" aria-label="部件"><span class="cap">部件</span>
          <button class="tbtn" data-solo="" aria-pressed="true" title="五大部件都顯示（清掉複選）">全部</button>
          <button class="tbtn" data-solo="front" aria-pressed="false" title="顯示前蓋（含鰭片、塑膠天線罩、凸台）；可複選，再按一次取消">前蓋</button>
          <button class="tbtn" data-solo="dg" aria-pressed="false" title="顯示 Digital 板（含元件、板對板連接器）；可複選，再按一次取消">Digital</button>
          <button class="tbtn" data-solo="rf" aria-pressed="false" title="顯示 RF 板（含 BF IC、天線單元）；可複選，再按一次取消">RF</button>
          <button class="tbtn" data-solo="pw" aria-pressed="false" title="顯示 PWR 板（含元件）；可複選，再按一次取消">PWR</button>
          <button class="tbtn" data-solo="rear" aria-pressed="false" title="顯示後殼（含鰭片、凸台、BF IC 分隔牆）；可複選，再按一次取消">後殼</button>
          <button class="tbtn" id="f3d-t-pflip" aria-pressed="false" title="把畫面上顯示的部件沿長邊方向的中心軸翻轉 180°（組裝／爆炸：整組一起翻、相對位置不變；拆機攤開：各自原地翻面）；再按一次翻回">⇅ 翻轉</button>
        </div>
        <div class="tgrp" aria-label="顯示"><span class="cap">顯示</span>
          <button class="tbtn" data-mode="real" aria-pressed="true">寫實</button>
          <button class="tbtn" data-mode="therm" aria-pressed="false">熱分佈</button>
          <button class="tbtn" data-mode="xray" aria-pressed="false">透視</button>
        </div>
        <div class="tgrp" aria-label="工具"><span class="cap">工具</span>
          <button class="tbtn" id="f3d-t-dim" aria-pressed="true">尺寸標註</button>
          <button class="tbtn" id="f3d-t-lbl" aria-pressed="true" title="部件名稱（拆機攤開時的 ①～⑤）與每一片板子的名稱標籤（爆炸、攤開、透視時）：按一下隱藏、再按一下顯示（快捷鍵 L）">標籤</button>
          <button class="tbtn" id="f3d-t-scan" aria-pressed="true" title="天線掃描範圍（使用者的步驟 1–3）：天線禁置區（橘色虛線方框）＋從每一組 H／V 中心往外的水平／垂直掃描角（藍色半透明）。只是示意、不擋機台、點不到；報告與 PDF 不畫">掃描角</button>
          <button class="tbtn" id="f3d-t-sec" aria-pressed="false" title="剖開看疊層：前蓋鰭片／前蓋／殼體內部的板子（每段離基座多高）／後殼基板（基座內面＝基準 0）／後殼鰭片">剖面</button>
          <button class="tbtn" id="f3d-t-flip" aria-pressed="false" title="拆機攤開時把三片板子翻到另一面（RF 板：BF IC 那一面 ↔ 天線面；Digital／PWR：元件面 ↔ 背面）">板子翻面</button>
          <button class="tbtn" id="f3d-t-up" aria-pressed="false">直立安裝</button>
          <button class="tbtn" id="f3d-t-shot" title="把 3D 視窗目前的畫面（含尺寸標註）存成 PNG">📷 下載目前畫面</button>
          <button class="tbtn" id="f3d-t-pdf" title="把 FR2 3D 模型整理成兩頁 A4 的 PDF：外觀與三視圖、內部結構與佈局">輸出 PDF</button>
        </div>
        <div class="tgrp" aria-label="視窗">
          <button class="tbtn ticon" id="f3d-t-fs" aria-pressed="false" aria-label="全螢幕" title="全螢幕（只顯示 3D 檢視器；再按一次或 Esc 退出）"><svg class="fs-in" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M2 6V2h4M10 2h4v4M14 10v4h-4M6 14H2v-4"/></svg><svg class="fs-out" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.7" stroke-linecap="round"><path d="M6 2v4H2M14 6h-4V2M10 14v-4h4M2 10h4v4"/></svg></button>
          <button class="tbtn ticon" id="f3d-t-save" aria-label="儲存專案" title="儲存專案（還沒解除資料庫保護會先請你輸入密碼）"><svg viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"><path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5v3.5h5V2.5M4.5 13.5V9.5h7v4"/></svg></button>
        </div>
        <div class="tgrp" aria-label="編輯"><span class="cap">編輯</span>
          <button class="tbtn" id="f3d-t-edit" aria-pressed="false" title="拖曳元件（長度＝元件相對高度、橫向）；方向鍵微調、R 轉 90°。BF IC 跟著天線陣列排，不能拖">移動</button>
        </div>
      </div>
      <div class="vcube" id="f3d-vcube">
        <div class="vc-box"><div class="vc-cube" id="f3d-vc-cube">
          <button type="button" class="vc-f vc-front" data-std="front">前<small></small></button>
          <button type="button" class="vc-f vc-back" data-std="back">後<small></small></button>
          <button type="button" class="vc-f vc-right" data-std="right">右<small></small></button>
          <button type="button" class="vc-f vc-left" data-std="left">左<small></small></button>
          <button type="button" class="vc-f vc-top" data-std="top">上<small></small></button>
          <button type="button" class="vc-f vc-bottom" data-std="bottom">下<small></small></button>
        </div></div>
        <div class="vc-ctl"><button type="button" class="tbtn" id="f3d-vc-home" data-view="iso" title="3D 等角視圖（透視，回到預設角度）">等角</button><button type="button" class="tbtn" data-view="io" title="從 I/O 端斜看（透視）">I/O</button><button type="button" class="tbtn" id="f3d-t-ortho" aria-pressed="false" title="正交投影：沒有透視變形，看尺寸與對齊用。點方塊的面會自動切成正交">正交</button></div>
        <div class="vc-cross" role="group" aria-label="六個正視圖、左旋／右旋 90°">
          <button type="button" class="vbtn" data-roll="-1" style="grid-area:rl" title="左旋 90°：畫面逆時針轉（正視圖再按一次＝回到原本方向）" aria-label="左旋 90°"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="1 4 1 10 7 10"/><path d="M3.51 15a9 9 0 1 0 2.13-9.36L1 10"/></svg></button>
          <button type="button" class="vbtn" data-roll="1" style="grid-area:rr" title="右旋 90°：畫面順時針轉（正視圖再按一次＝回到原本方向）" aria-label="右旋 90°"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg></button>
          <button type="button" class="vbtn" data-std="top" style="grid-area:t">上</button>
          <button type="button" class="vbtn" data-std="left" style="grid-area:l">左</button>
          <button type="button" class="vbtn" data-std="front" style="grid-area:f">前</button>
          <button type="button" class="vbtn" data-std="right" style="grid-area:r">右</button>
          <button type="button" class="vbtn" data-std="back" style="grid-area:b">後</button>
          <button type="button" class="vbtn" data-std="bottom" style="grid-area:d">下</button>
        </div>
        <div class="vc-pan" role="group" aria-label="平移畫面">
          <button type="button" class="vbtn" data-pan="0,1" style="grid-area:u" title="畫面往上（也可以 Shift＋左鍵拖曳、右鍵拖曳）" aria-label="畫面往上">▲</button>
          <button type="button" class="vbtn" data-pan="-1,0" style="grid-area:l" title="畫面往左" aria-label="畫面往左">◀</button>
          <button type="button" class="vbtn" data-pan="c" style="grid-area:c" title="回到中心（不改角度與遠近）" aria-label="畫面置中">◎</button>
          <button type="button" class="vbtn" data-pan="1,0" style="grid-area:r" title="畫面往右" aria-label="畫面往右">▶</button>
          <button type="button" class="vbtn" data-pan="0,-1" style="grid-area:d" title="畫面往下" aria-label="畫面往下">▼</button>
        </div>
      </div>
      <div class="legend" id="f3d-legend" hidden>
        <h3 title="後殼、前蓋、鰭片、元件（Tc）＝工具的計算：兩面散熱器各自均溫，基板溫度沿長度方向依 Slope 上升（與「元件相對高度」同一條公式），鰭片沿高度依 1D 鰭片方程式（cosh）遞減。RF／Digital／PWR 板＝估計（見「假設」）。">溫度 °C <span id="f3d-lg-scope" style="font-weight:500;color:var(--ink3)">· 整機</span><button type="button" class="hlp" data-hfor="f3d-lg-help" aria-label="說明：整機熱分佈怎麼來的" aria-expanded="false">i</button><button type="button" class="lg-fold" id="f3d-lg-fold" aria-expanded="true" aria-label="收合圖例（只留色條）" title="收合圖例（只留色條）">▾</button></h3>
        <div class="lg-ctl"><div class="seg lg-seg" role="group" aria-label="色階"><button type="button" data-cmap="spec" aria-pressed="true" title="色階：藍→青→綠→黃→紅，跟 FloTHERM 預設的色階一樣">Spectrum</button><button type="button" data-cmap="heat" aria-pressed="false" title="色階：暗→亮（亮度單調遞增），灰階列印、色盲也讀得出高低">熱影像</button></div><div class="seg lg-seg" role="group" aria-label="元件顏色"><button type="button" data-ccol="temp" aria-pressed="true" title="元件本體＝工具算的 Tc（外殼溫度），跟後殼、前蓋、板子同一個色階">元件 Tc</button><button type="button" data-ccol="lv" aria-pressed="false" title="元件本體＝裕度分級（超溫／偏緊／留意／充裕）">裕度分級</button></div></div>
        <div class="lg-grid"><span></span><div class="lg-bar" id="f3d-lg-bar"></div><span></span><span></span><div class="lg-ticks" id="f3d-lg-ticks"></div><span></span><div class="lg-rows" id="f3d-lg-kv"></div></div>
        <div class="lg-lv" id="f3d-lg-lv" hidden></div>
        <p id="f3d-lg-note"></p><div class="hlpc" id="f3d-lg-help"></div>
      </div>
      <div class="tip" id="f3d-tip" hidden></div>
      <div class="stackup" id="f3d-stackup" hidden></div>
      <div class="secbar" id="f3d-secbar" hidden>
        <span class="cap">剖面</span>
        <div class="seg" role="group" aria-label="剖切方向"><button type="button" data-sax="x" aria-pressed="true">橫剖（看鰭片、疊層）</button><button type="button" data-sax="z" aria-pressed="false">縱剖（沿長度）</button></div>
        <input type="range" id="f3d-sec-pos" min="0" max="100" step="0.5" aria-label="剖切位置">
        <span class="val" id="f3d-sec-val"></span>
        <button type="button" class="tbtn" id="f3d-sec-bn" title="剖面移到瓶頸元件的位置">到瓶頸元件</button>
      </div>
      <div class="hidebar" id="f3d-hidebar" hidden><span id="f3d-hidebar-t"></span><button type="button" class="pbtn" id="f3d-hidebar-all" title="個別隱藏的元件、接頭全部顯示回來">全部顯示</button></div>
      <div class="selbar" id="f3d-selbar" hidden><span id="f3d-selbar-t"></span><button type="button" class="pbtn ghost" id="f3d-selbar-hide" title="在 3D 隱藏選取的這一個（H）；清單上的 👁 或左下「全部顯示」可以再顯示">隱藏</button><button type="button" class="pbtn" id="f3d-selbar-done" title="取消選取（Esc 或點 3D 空白處也可以）">完成</button></div>
      <div class="hint" id="f3d-hint">左鍵旋轉 · 右鍵或 Shift＋左鍵平移 · 滾輪縮放 · 右上方塊／十字鈕切正視（⟲⟳ 轉 90°）· 游標停在元件上看數據</div>
      <div class="pname" id="f3d-pname" aria-hidden="true"></div>
      <div class="loading" id="f3d-loading">載入 FR2 3D…</div>
      <div class="gate" id="f3d-gate" hidden></div>
    </section>

    <aside class="side">
      <div class="stabs" role="tablist" aria-label="側欄分頁">
        <button type="button" role="tab" id="f3d-tab-comp" data-tab="comp" aria-selected="true" aria-controls="f3d-pn-comp">元件</button>
        <button type="button" role="tab" id="f3d-tab-bf" data-tab="bf" aria-selected="false" aria-controls="f3d-pn-bf">BF IC</button>
        <button type="button" role="tab" id="f3d-tab-io" data-tab="io" aria-selected="false" aria-controls="f3d-pn-io">I/O</button>
        <button type="button" role="tab" id="f3d-tab-stk" data-tab="stk" aria-selected="false" aria-controls="f3d-pn-stk">疊板</button>
        <button type="button" role="tab" id="f3d-tab-fin" data-tab="fin" aria-selected="false" aria-controls="f3d-pn-fin">鰭片</button>
        <button type="button" role="tab" id="f3d-tab-therm" data-tab="therm" aria-selected="false" aria-controls="f3d-pn-therm">熱分佈</button>
        <button type="button" role="tab" id="f3d-tab-asm" data-tab="asm" aria-selected="false" aria-controls="f3d-pn-asm">假設<span class="cnt" id="f3d-asm-cnt"></span></button>
        <button type="button" role="tab" id="f3d-tab-model" data-tab="model" aria-selected="false" aria-controls="f3d-pn-model">模型</button>
      </div>
      <section class="card" id="f3d-pn-comp" role="tabpanel" aria-labelledby="f3d-tab-comp">
        <h2>元件位置 <span class="cnt2" id="f3d-comp-cnt"></span><button type="button" class="hlp" data-hfor="f3d-comp-help" aria-label="說明：元件位置" aria-expanded="false">i</button></h2>
        <div class="hlpc" id="f3d-comp-help"><b>元件相對高度</b>＝元件設定的同一格（FR2：距三片板子最下緣、I/O 端）：在這裡改會寫回去、重算溫度（整列共用）。<b>橫向</b>＝元件中心距那一片板子的左緣（從天線面看、I/O 端朝下），只影響 3D：◀ ▶ 移動（Shift＝10 mm），也可以直接打數字，清空＝回到自動。<b>⟳</b>＝水平轉 90°。在 3D 上點一下選取、再按住它拖曳移動（開「移動」則不必先選取，按住任何元件就能拖）。<b>👁</b>＝只在 3D 隱藏（不影響計算、不存檔）。<b>BF IC</b> 跟著天線陣列排（「BF IC」分頁），不能拖。<br>元件朝哪一面：RF 元件在 RF 板<b>背面</b>（朝後殼）、Digital／PWR 元件在板子<b>正面</b>（朝前蓋）；導熱方式是 Thermal Via／Copper Coin 的放在另一面、熱穿過板子再經凸台到殼體。</div>
        <div class="ctab" id="f3d-ctab"></div>
        <p class="note warn" id="f3d-comp-warn" hidden></p>
        <p class="note est" id="f3d-comp-est" hidden></p>
      </section>
      <section class="card" id="f3d-pn-bf" role="tabpanel" aria-labelledby="f3d-tab-bf" hidden>
        <h2>BF IC 排列 <small class="cnt2">跟著天線陣列</small></h2>
        <div id="f3d-bf"></div>
      </section>
      <section class="card" id="f3d-pn-io" role="tabpanel" aria-labelledby="f3d-tab-io" hidden>
        <h2>數位 I/O <span class="cnt2" id="f3d-io-cnt"></span><button type="button" class="hlp" data-hfor="f3d-io-help" aria-label="說明：數位 I/O" aria-expanded="false">i</button></h2>
        <div class="hlpc" id="f3d-io-help">接頭在後殼的 I/O 端（下方那一面）。<b>橫向</b>＝接頭中心距外殼左側（從天線面看、I/O 端朝下）；<b>高度</b>＝接頭中心距下蓋內壁（後殼基座內面＝基準 0）。◀ ▶ ▼ ▲ 微調（Shift＝10 mm），也可以直接打數字，清空＝回到自動；在 3D 上點選後按住它可以拖。<b>SFP 光口跟 PCB 上的 SFP 籠綁在一起</b>：左右一起動，高度固定對齊籠子。接頭框超出後殼基座就在鰭片側補肉。只影響 3D，不影響體積與溫度（SFP 籠的橫向位置除外：有選「基座擴散」時照新位置算）。</div>
        <ol class="plist" id="f3d-io-list"></ol>
        <div class="padd"><select class="fld" id="f3d-io-add-t" aria-label="要新增的 I/O 類型"></select><button type="button" class="pbtn" id="f3d-io-add">＋ 新增</button><button type="button" class="pbtn ghost" id="f3d-io-reset" title="回到預設清單（SFP、RJ45、電源、Debug port、Signal），位置回到自動">重設</button></div>
        <p class="note warn" id="f3d-io-warn" hidden></p>
        <p class="note est" id="f3d-io-note" hidden></p>
      </section>
      <section class="card" id="f3d-pn-stk" role="tabpanel" aria-labelledby="f3d-tab-stk" hidden>
        <h2>疊板與排列<button type="button" class="hlp" data-hfor="f3d-stk-help" aria-label="說明：疊板與排列" aria-expanded="false">i</button></h2>
        <div class="hlpc" id="f3d-stk-help"><p><b>疊的上下順序</b>照參數控制台的整機架構：疊板・RF 在上＝塑膠天線罩 → 前蓋＝上蓋 → 前腔 → RF 板（天線面朝上）→ 板對板 → Digital 板＋PWR 板（同一水平）→ 後腔 → 後殼；疊板・Digital 在上＝Digital＋PWR 在 RF 天線面前面的前腔裡（離天線面「連接器高度」，不可以蓋到天線）；平對接＝同一層並排。</p><p>兩片靠<b>板對板連接器</b>接起來：連接器在兩片<b>重疊的那一條 RF 板邊</b>、RF 板的中線上。<b>PWR 板</b>跟 Digital 同一水平。</p><p><b>每片板子的熱往哪一面</b>在參數控制台「熱往哪一面」設定（預設 RF → 後殼、Digital＋PWR → 前蓋）；個別元件在元件設定的「走哪一面」改。哪一面有熱進來，那一面才長鰭片。</p><p>平面上每片板子的<b>位置</b>＝它的左下角離 RF 板左下角往上、往右幾 mm（從天線面看、I/O 端朝下；負＝往下／往左），什麼擺法都填得出來（參數控制台「Digital」「PWR」分頁）；參數控制台有即時的平面排列小圖。</p></div>
        <div id="f3d-stk"></div>
      </section>
      <section class="card" id="f3d-pn-fin" role="tabpanel" aria-labelledby="f3d-tab-fin" hidden>
        <h2>鰭片 · 圓角<button type="button" class="hlp" data-hfor="f3d-fin-help" aria-label="說明：Air gap、Fin pitch 與窗旁斜切" aria-expanded="false">i</button></h2>
        <div class="hlpc" id="f3d-fin-help"><p><b>Air gap</b>＝相鄰兩片之間的空氣間隙（參數控制台的「鰭片 Air Gap」）；<b>Fin pitch</b>＝兩片的中心距＝鰭尖厚度＋air gap。兩面散熱器的片數、高度、厚度都是工具的計算（computeAllFr2）。</p><p><b>前蓋鰭片</b>在塑膠窗旁照天線的掃描角（＋餘裕）斜切：每一片沿長度每 1 mm 取樣，高度上限跟計算同一支（Fr2Calc.capAt）；塑膠窗裡沒有鰭片。Die-casting 的前蓋鰭片畫成平均厚度。</p><p><b>圓角</b>（鰭片兩端、天線罩四角、外殼四角）只改 3D 的外形，<b>不算進散熱面積</b>（計算照沒有圓角的鰭片）；跟著專案存（按「儲存專案」）。</p></div>
        <div id="f3d-fin"></div>
      </section>
      <section class="card" id="f3d-pn-therm" role="tabpanel" aria-labelledby="f3d-tab-therm" hidden>
        <h2>熱分佈 · 後處理<button type="button" class="hlp" data-hfor="f3d-th-help" aria-label="說明：熱分佈的後處理" aria-expanded="false">i</button></h2>
        <div class="hlpc" id="f3d-th-help"><p>只改顯示方式，<b>不改任何計算結果</b>；只在這次檢視、不存檔。換專案時探針清掉，其他設定保留（固定的色階範圍才比得了兩個專案）。</p><p><b>色帶分級</b>：色階切成幾段、每段一個顏色（像 FloTHERM 的 Banded），讀「哪一區落在哪個溫度帶」比連續色階清楚。<b>等溫線</b>：每隔固定溫度畫一條線。</p><p><b>色階範圍固定</b>：兩個方案對比時用同一個範圍，顏色才比得起來；超出範圍的地方塗兩端的顏色。</p><p><b>元件本體</b>：散熱面（貼著導熱路徑那一面）＝工具算的 Tc，另一面沒有熱流出去 → 接近 Tj（估），中間線性內插。Thermal Via／Copper Coin 的散熱面是<b>底面</b>，IC top 是<b>頂面</b>。</p><p><b>探針</b>：點模型上的一點讀溫度（後殼、前蓋、鰭片＝工具的計算；RF／Digital／PWR 板＝估計；元件＝Tc 到 ≈Tj 內插）。<b>剖面上色</b>：剖面的切面依溫度上色（殼體基板、三片板子在厚度方向沒有溫差，鰭片沿高度、元件沿本體高度有）。</p></div>
        <div class="thoff" id="f3d-th-off"><p>這些設定在「熱分佈」顯示時才看得到。</p><button type="button" class="pbtn" id="f3d-th-go">切到熱分佈</button></div>
        <div class="thf" id="f3d-th-form">
          <label>色彩</label><div class="seg" role="group" aria-label="色彩"><button type="button" data-tband="0" aria-pressed="true">連續</button><button type="button" data-tband="1" aria-pressed="false">色帶分級</button></div>
          <label for="f3d-th-bn">段數</label><select class="fld" id="f3d-th-bn"><option value="6">6 段</option><option value="8">8 段</option><option value="10" selected>10 段</option><option value="12">12 段</option><option value="16">16 段</option><option value="20">20 段</option></select>
          <label>等溫線</label><div class="seg" role="group" aria-label="等溫線"><button type="button" data-tiso="1" aria-pressed="false">開</button><button type="button" data-tiso="0" aria-pressed="true">關</button></div>
          <label for="f3d-th-is">間隔</label><select class="fld" id="f3d-th-is"><option value="0">自動</option><option value="0.5">0.5 °C</option><option value="1">1 °C</option><option value="2">2 °C</option><option value="5">5 °C</option><option value="10">10 °C</option></select>
          <label>色階範圍</label><div class="seg" role="group" aria-label="色階範圍"><button type="button" data-trng="0" aria-pressed="true">自動</button><button type="button" data-trng="1" aria-pressed="false">固定</button></div>
          <label for="f3d-th-lo">下限（°C）</label><input class="fld" id="f3d-th-lo" type="number" step="0.5" inputmode="decimal">
          <label for="f3d-th-hi">上限（°C）</label><input class="fld" id="f3d-th-hi" type="number" step="0.5" inputmode="decimal">
          <p class="sub" id="f3d-th-rng"></p>
        </div>
        <div class="pairbox" id="f3d-th-max">
          <div class="pb-h"><span>最高溫標記</span><div class="seg" role="group" aria-label="最高溫標記"><button type="button" data-tmax="1" aria-pressed="false">開</button><button type="button" data-tmax="0" aria-pressed="true">關</button></div></div>
          <dl class="kv thmax" id="f3d-th-maxl"></dl>
        </div>
        <div class="pairbox" id="f3d-th-prb">
          <div class="pb-h"><span>探針 <span class="cnt2" id="f3d-th-pn"></span></span><span class="pbh"><button type="button" class="pbtn" id="f3d-th-place" aria-pressed="false">＋ 放探針</button><button type="button" class="pbtn ghost" id="f3d-th-pclr">清除</button></span></div>
          <p id="f3d-th-phint">按「＋ 放探針」後在模型上點一下（可以連續放，最多 20 個）；再按一次或 Esc 結束。</p>
          <ol class="plst" id="f3d-th-plist"></ol>
        </div>
        <div class="pairbox" id="f3d-th-sec">
          <div class="pb-h"><span>剖面上色</span><div class="seg" role="group" aria-label="剖面上色"><button type="button" data-tsec="1" aria-pressed="true">溫度</button><button type="button" data-tsec="0" aria-pressed="false">材質</button></div></div>
          <p id="f3d-th-secn"></p>
        </div>
      </section>
      <section class="card" id="f3d-pn-asm" role="tabpanel" aria-labelledby="f3d-tab-asm" hidden><h2>構圖規則與假設</h2><div class="asm" id="f3d-asm"></div></section>
      <div class="pstack" id="f3d-pn-model" role="tabpanel" aria-labelledby="f3d-tab-model" hidden>
        <section class="card"><h2>模型樹</h2><ul class="tree" id="f3d-tree"></ul></section>
        <section class="card"><h2>構圖依據<button type="button" class="hlp" data-hfor="f3d-src-help" aria-label="說明：構圖依據" aria-expanded="false">i</button></h2><div class="hlpc" id="f3d-src-help">整機長寬＝三片板子的外框（RF＋Digital＋PWR）＋防水邊距（上下加在長、左右加在寬）；整機高＝後殼鰭片＋後殼基板＋後腔＋RF 板＋max(前腔＋前蓋＋前蓋鰭片, 天線罩)。全部取自參數控制台與 computeAllFr2，3D 不自己算。</div><dl class="kv src" id="f3d-src"></dl></section>
        <section class="card"><h2>設計數據</h2><dl class="kv" id="f3d-sum"></dl></section>
      </div>
    </aside>
  </div>

  <footer class="status" id="f3d-status"></footer>
  <div class="hbub" id="f3d-hbub" role="tooltip" hidden></div>
  <div class="pdfdlg" id="f3d-pdfdlg" hidden role="dialog" aria-modal="true" aria-labelledby="f3d-pdf-h">
    <div class="pdf-card">
      <div class="pdf-top"><h3 id="f3d-pdf-h">輸出 PDF</h3><span class="pdf-st" id="f3d-pdf-st" role="status"></span><button type="button" class="ibtn" id="f3d-pdf-x" aria-label="關閉">✕</button></div>
      <div class="pdf-pages" id="f3d-pdf-pages"></div>
      <div class="pdf-bot"><p class="pdf-note" id="f3d-pdf-note"></p><button type="button" class="pbtn" id="f3d-pdf-save" disabled>存成 PDF</button></div>
    </div>
  </div>
</div>


`;

/* 版面與樣式：掛進 index.html 的 #tab3-fr2；樣式全部限定在 .f3d、id 一律加 f3d- 前綴 */
const MOUNT = document.getElementById('tab3-fr2');
const ROOT = document.createElement('div');
ROOT.className = 'f3d'; ROOT.innerHTML = F3D_HTML; MOUNT.appendChild(ROOT);
{ const st = document.createElement('style'); st.id = 'f3d-css'; st.textContent = F3D_CSS; document.head.appendChild(st); }
// 3D 頁不在畫面上 → 不處理按鍵、不重畫。⚠ 不可用 offsetParent：全螢幕時 .f3d 是 position:fixed，offsetParent 永遠是 null
const onScreen = () => ROOT.isConnected && ROOT.getClientRects().length > 0;

/* 資料由工具餵（RRU3D.update）：P＝{ key, name, g, r, rows }（computeAll 的結果＋參數控制台），
   rows[].spec ＝ AI-Thermal TH/ME 頁的規格（唯讀參考）；DB_SPECS ＝ 資料庫裡所有有規格的元件（同名查詢用）。 */
let DB_SPECS = {};

const $ = id => document.getElementById('f3d-' + id);
const stage = $('stage'), canvas = $('cv');
const reduceMotion = matchMedia('(prefers-reduced-motion: reduce)').matches;
const f1 = v => (Math.round(v * 10) / 10).toString(), f2 = v => (Math.round(v * 100) / 100).toString();
const esc = s => String(s).replace(/[&<>"]/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

let renderer;
try {
  renderer = new THREE.WebGLRenderer({ canvas, antialias: false, preserveDrawingBuffer: true, powerPreference: 'high-performance' });
} catch (e) {
  $('loading').textContent = '這台電腦的瀏覽器無法啟用 WebGL，3D 視窗無法顯示。';
  window.__rru3dFr2Fail = 'webgl'; window.dispatchEvent(new Event('rru3dfr2-fail'));
  console.warn('[3D FR2] WebGL 無法啟用：', e);
  await new Promise(() => {});   // 停在這裡：模組其餘部分不執行（不丟出未攔截的錯誤；工具 Tab3 已顯示原因）
}
renderer.setPixelRatio(Math.min(devicePixelRatio || 1, 1.75));
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.NeutralToneMapping;   // Khronos PBR Neutral：產品渲染用，白色不會被壓灰
renderer.toneMappingExposure = 1.0;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

function studioBackground(dark) {
  const c = document.createElement('canvas'); c.width = 16; c.height = 512;
  const g = c.getContext('2d'), grd = g.createLinearGradient(0, 0, 0, 512);
  if (dark) { grd.addColorStop(0, '#3a4452'); grd.addColorStop(1, '#1b222b'); }
  else { grd.addColorStop(0, '#f3f5f7'); grd.addColorStop(0.55, '#e3e7ec'); grd.addColorStop(1, '#c9d0d8'); }
  g.fillStyle = grd; g.fillRect(0, 0, 16, 512);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const bgLight = studioBackground(false), bgDark = studioBackground(true);
scene.background = bgLight;

const camera = new THREE.PerspectiveCamera(28, 1, 10, 40000);
/* 自由旋轉（跟一般 3D／CAD 軟體一樣可以往任何方向轉 360°，不會卡在正上方或地面）：左鍵旋轉、右鍵平移、滾輪縮放 */
const controls = new TrackballControls(camera, canvas);
controls.rotateSpeed = 2.2; controls.zoomSpeed = 1.0; controls.panSpeed = 0.6;
controls.staticMoving = true;                        // 放開滑鼠就停（CAD 習慣，不會自己一直轉）
controls.minDistance = 80; controls.maxDistance = 20000;
controls.keys = [null, null, null];                  // 不用 A/S/D 切換模式（避免在輸入框打字時被攔截）
/* 正交投影（正視圖用）：正交相機每一格跟著主相機走（同方向、同焦點），畫面比例＝焦點平面上的透視比例 → 切換時大小不跳 */
const ocam = new THREE.OrthographicCamera(-1, 1, 1, -1, 1, 40000);
let ORTHO = false;
const acam = () => ORTHO ? ocam : camera;
function syncOrtho() {
  const t = controls.target, d = camera.position.distanceTo(t), hh = d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), hw = hh * camera.aspect;
  ocam.left = -hw; ocam.right = hw; ocam.top = hh; ocam.bottom = -hh;
  const back = Math.max(radius * 5, d);
  ocam.position.copy(camera.position).sub(t).normalize().multiplyScalar(back).add(t);
  ocam.quaternion.copy(camera.quaternion); ocam.up.copy(camera.up);
  ocam.near = 1; ocam.far = back + radius * 6; ocam.updateProjectionMatrix(); ocam.updateMatrixWorld(true);
}

/* 燈光：環境光（HDR 攝影棚）＋主光（柔和陰影）＋兩盞背光勾出邊緣 */
const key = new THREE.DirectionalLight(0xfffaf2, 3.4);
key.castShadow = true;
key.shadow.mapSize.set(4096, 4096);
key.shadow.bias = -0.0004; key.shadow.normalBias = 0.6;
scene.add(key, key.target);
const rimA = new THREE.DirectionalLight(0xe8f1ff, 2.2), rimB = new THREE.DirectionalLight(0xf2f6ff, 1.4);
scene.add(rimA, rimB);
scene.add(new THREE.HemisphereLight(0xffffff, 0xb8c0ca, 0.25));

const floor = new THREE.Mesh(new THREE.PlaneGeometry(20000, 20000), new THREE.ShadowMaterial({ opacity: 0.28 }));
floor.rotation.x = -Math.PI / 2; floor.receiveShadow = true; scene.add(floor);
function contactShadowTexture() {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  const grd = g.createRadialGradient(128, 128, 10, 128, 128, 128);
  grd.addColorStop(0, 'rgba(20,26,34,0.7)'); grd.addColorStop(0.5, 'rgba(20,26,34,0.32)'); grd.addColorStop(1, 'rgba(20,26,34,0)');
  g.fillStyle = grd; g.fillRect(0, 0, 256, 256);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; return t;
}
const contactTex = contactShadowTexture();
const contacts = [0, 1, 2, 3, 4].map(() => { const m = new THREE.Mesh(new THREE.PlaneGeometry(1, 1), new THREE.MeshBasicMaterial({ map: contactTex, transparent: true, depthWrite: false }));
  m.rotation.x = -Math.PI / 2; m.position.y = 0.2; scene.add(m); return m; });
/* ── 材質 ── */
function noiseNormal(amp, rep) {           // 程式產生的細紋法線貼圖（粉體烤漆橘皮、壓鑄面），不需要外部貼圖檔
  const s = 256, c = document.createElement('canvas'); c.width = c.height = s;
  const x = c.getContext('2d'), img = x.createImageData(s, s);
  for (let i = 0; i < s * s; i++) {
    img.data[i * 4] = 128 + (Math.random() - 0.5) * amp; img.data[i * 4 + 1] = 128 + (Math.random() - 0.5) * amp;
    img.data[i * 4 + 2] = 255; img.data[i * 4 + 3] = 255;
  }
  x.putImageData(img, 0, 0);
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.repeat.set(rep, rep); return t;
}
const powderN = noiseNormal(22, 10), castN = noiseNormal(40, 5);
const MAT = {
  powder: new THREE.MeshPhysicalMaterial({ color: 0xe6e8e7, roughness: 0.5, metalness: 0, clearcoat: 0.22, clearcoatRoughness: 0.5, normalMap: powderN, normalScale: new THREE.Vector2(0.18, 0.18) }),
  alRaw:  new THREE.MeshStandardMaterial({ color: 0x7f868e, metalness: 0.35, roughness: 0.7, normalMap: castN, normalScale: new THREE.Vector2(0.4, 0.4) }),
  alMach: new THREE.MeshStandardMaterial({ color: 0xaab1b9, metalness: 0.8, roughness: 0.3 }),
  chromate: new THREE.MeshStandardMaterial({ color: 0xd8cd9c, metalness: 0.45, roughness: 0.42 }),
  gasket: new THREE.MeshStandardMaterial({ color: 0xf0ede4, roughness: 0.7 }),
  lid:    new THREE.MeshStandardMaterial({ color: 0xc6cacf, metalness: 0.9, roughness: 0.34 }),
  metal:  new THREE.MeshStandardMaterial({ color: 0xd4d7dc, metalness: 1, roughness: 0.26 }),
  steel:  new THREE.MeshStandardMaterial({ color: 0xb9bdc3, metalness: 1, roughness: 0.38 }),
  plastic:new THREE.MeshStandardMaterial({ color: 0x2c3036, roughness: 0.55 }),
  hole:   new THREE.MeshStandardMaterial({ color: 0x0b0c0e, roughness: 0.95 }),
  ptfe:   new THREE.MeshStandardMaterial({ color: 0xf1eee4, roughness: 0.45 }),
  mask:   new THREE.MeshPhysicalMaterial({ color: 0x1b5a3a, roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
  fr4:    new THREE.MeshStandardMaterial({ color: 0xb8ae86, roughness: 0.8 }),
  copper: new THREE.MeshStandardMaterial({ color: 0xc57b46, metalness: 1, roughness: 0.3 }),
  gold:   new THREE.MeshStandardMaterial({ color: 0xd9b35f, metalness: 1, roughness: 0.26 }),
  tin:    new THREE.MeshStandardMaterial({ color: 0xd9dde0, metalness: 0.9, roughness: 0.32 }),
  mold:   new THREE.MeshStandardMaterial({ color: 0x1c1e22, roughness: 0.5 }),
  moldLite: new THREE.MeshStandardMaterial({ color: 0x31353b, roughness: 0.55 }),
  substrate: new THREE.MeshStandardMaterial({ color: 0x3a4a33, roughness: 0.55 }),
  putty:  new THREE.MeshStandardMaterial({ color: 0xb591da, roughness: 0.88 }),
  padTim: new THREE.MeshStandardMaterial({ color: 0x9db4c9, roughness: 0.82 }),
  grease: new THREE.MeshStandardMaterial({ color: 0x8e959d, roughness: 0.3, metalness: 0.2 }),
  glue:   new THREE.MeshStandardMaterial({ color: 0x1d5fd8, roughness: 0.22 }),
  pocket: new THREE.MeshStandardMaterial({ color: 0x6b727a, roughness: 0.9, metalness: 0.4 }),
  ghost:  new THREE.MeshStandardMaterial({ color: 0xfff6df, roughness: 0.6, transparent: true, opacity: 0.4, depthWrite: false }),
  grey:   new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.75 }),
  greyDk: new THREE.MeshStandardMaterial({ color: 0x5c646e, roughness: 0.75 }),
  hl:     new THREE.MeshStandardMaterial({ color: 0x9fe8ee, roughness: 0.5, emissive: 0x0b6b74, emissiveIntensity: 0.55 }),
};
MAT.powderFin = MAT.powder.clone(); MAT.powderFin.normalScale = new THREE.Vector2(0.06, 0.06);
MAT.shd = new THREE.MeshStandardMaterial({ color: 0xdfe3e8, metalness: 0.62, roughness: 0.3 });        // 屏蔽罩：CNC 鋁件（化學鎳，亮銀）
MAT.shdFloor = new THREE.MeshStandardMaterial({ color: 0xd2d7dd, metalness: 0.55, roughness: 0.4 });
MAT.fip = new THREE.MeshStandardMaterial({ color: 0x50555b, roughness: 0.78 });                     // FIP 點膠導電膠條
const EDGE_MAT = new THREE.LineBasicMaterial({ color: 0xd68a00, transparent: true, opacity: 0.9 });
/* FR2 專用材質：塑膠天線罩（白色 ASA／PC）、BF IC（覆晶 BGA，金屬蓋） */
MAT.radome = new THREE.MeshPhysicalMaterial({ color: 0xf2efe7, roughness: 0.6, clearcoat: 0.12, clearcoatRoughness: 0.6 });
MAT.bfLid = new THREE.MeshStandardMaterial({ color: 0xb7bcc3, metalness: 0.85, roughness: 0.32 });
/* 三片板子的防焊顏色（使用者回報看不出哪片是哪片 → 三片不同色，跟疊板示意圖同一組顏色）：RF 綠、Digital 藍、PWR 紅棕 */
const BOARD_COL = { rf: '#1d5c3c', dg: '#1d4a72', pw: '#6a2c22' };
const BOARD_CSS = { rf: '#3fae74', dg: '#4b8fd6', pw: '#c46a52' };   // 側欄示意圖、標籤的框線（比板子本身亮，暗底上看得清楚）

/* 裕度分級（與工具的 MARGIN_LEVELS 同一組色值：紅色只給超溫） */
const MARGIN_LEVELS = [
  { lt: 0, label: '超溫', mk: '#d03b3b' }, { lt: 10, label: '偏緊', mk: '#ec835a' },
  { lt: 20, label: '留意', mk: '#fab219' }, { lt: Infinity, label: '充裕', mk: '#0ca30c' }];
const marginLevel = m => (typeof m === 'number' && isFinite(m)) ? MARGIN_LEVELS.find(l => m < l.lt) : null;
const LV_MAT = MARGIN_LEVELS.map(l => new THREE.MeshStandardMaterial({ color: l.mk, roughness: 0.55 }));

/* 熱分佈色階（圖例上切換，只在這次檢視、不存檔）：
   spec＝Spectrum（藍→青→綠→黃→紅），跟 FloTHERM 預設的色階一樣（使用者要求 2026-12：熱流工程師最熟、跟模擬報告對得起來）；
   heat＝原本的熱影像（暗→亮，亮度單調遞增：灰階列印、色盲也讀得出高低）。
   在 sRGB 裡內插 → 3D 上的顏色跟圖例色條（CSS 漸層也在 sRGB 內插）一模一樣 */
const CMAPS = {
  spec: { name: 'Spectrum', hex: ['#0000ff', '#00ffff', '#00ff00', '#ffff00', '#ff0000'] },
  heat: { name: '熱影像', hex: ['#1b1036', '#4b1a6f', '#8f2a6b', '#d2473f', '#f08b1f', '#f6d54b'] } };
Object.values(CMAPS).forEach(m => { m.rgb = m.hex.map(h => [1, 3, 5].map(i => parseInt(h.slice(i, i + 2), 16) / 255)); });
/* 熱分佈的顯示設定（只在這次檢視、不存檔）：色階、元件顏色（temp＝溫度／lv＝裕度分級）、圖例收合，
   以及「熱分佈」分頁的後處理：色帶分級（bands＝段數，0＝連續）、等溫線（iso.on、iso.step＝間隔 °C，0＝自動）、
   色階範圍（range＝null 自動／{ lo, hi } 固定）、最高溫標記（maxMk）、剖面依溫度上色（secT）、探針（probes、placing＝正在放） */
const THV = { cmap: 'spec', comp: 'temp', fold: false, bands: 0, bandN: 10, iso: { on: false, step: 0 }, range: null, maxMk: false, secT: true, probes: [], placing: false };
function rampColor(t, out, k) {
  const S = CMAPS[k || THV.cmap].rgb; t = Math.max(0, Math.min(1, t || 0));
  const f = t * (S.length - 1), i = Math.min(Math.floor(f), S.length - 2), u = f - i, a = S[i], b = S[i + 1];
  return (out || new THREE.Color()).setRGB(a[0] + (b[0] - a[0]) * u, a[1] + (b[1] - a[1]) * u, a[2] + (b[2] - a[2]) * u, THREE.SRGBColorSpace);
}
/* 圖例色條（CSS）：連續＝色階本身的節點；色帶分級＝每一段塗該段中心的顏色（跟著色器的 rthRGB 同一條規則） */
function rampCss() {
  const n = THV.bands, H = CMAPS[THV.cmap].hex;
  if (!(n > 0)) return 'linear-gradient(90deg,' + H.map((c, i) => c + ' ' + (i / (H.length - 1) * 100).toFixed(0) + '%').join(',') + ')';
  const c = new THREE.Color(), st = [];
  for (let i = 0; i < n; i++) { const hx = '#' + rampColor((i + 0.5) / n, c).getHexString(THREE.SRGBColorSpace); st.push(hx + ' ' + (i / n * 100).toFixed(2) + '%', hx + ' ' + ((i + 1) / n * 100).toFixed(2) + '%'); }
  return 'linear-gradient(90deg,' + st.join(',') + ')';
}
/* ── 溫度 → 顏色在著色器裡做（2026-12）──
   每個部件的「溫度」來源不同：散熱器／鰭片＝頂點屬性 tv（工具的計算）、PCB／屏蔽罩／濾波器＝熱場貼圖（估，存溫度）、
   元件＝散熱面 Tc 到另一面 ≈Tj 的線性內插、剖面＝依群組（rthCap）—— 但「溫度 → 顏色」全部走同一段 GLSL（rthRGB）、同一組 uniform（TU）：
   換色階、固定範圍、色帶分級、等溫線都只改 uniform，不重新建模、不重解熱場。
   色階貼圖 256 × 1（sRGB，取樣時硬體解碼成線性）＝ rampColor 逐格取樣 → 3D 跟圖例同一條色階 */
const RAMP_TEX = {};
function rampTex(k) {
  if (RAMP_TEX[k]) return RAMP_TEX[k];
  const n = 256, d = new Uint8Array(n * 4), c = new THREE.Color(), o = { r: 0, g: 0, b: 0 };
  for (let i = 0; i < n; i++) { rampColor(i / (n - 1), c, k).getRGB(o, THREE.SRGBColorSpace); d[i * 4] = Math.round(o.r * 255); d[i * 4 + 1] = Math.round(o.g * 255); d[i * 4 + 2] = Math.round(o.b * 255); d[i * 4 + 3] = 255; }
  const t = new THREE.DataTexture(d, n, 1, THREE.RGBAFormat);
  t.colorSpace = THREE.SRGBColorSpace; t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return (RAMP_TEX[k] = t);                                 // 模組層級、不釋放（兩張）
}
const TU = { rthLo: { value: 45 }, rthHi: { value: 100 }, rthRamp: { value: null }, rthBands: { value: 0 }, rthIso: { value: 0 } };
/* 等溫線：每 rthIso °C 一條，約 1 px 寬（fwidth）；斜看到一格跨好幾條時不畫（會糊成一片）。線色：亮的底用黑、暗的底用白 */
const THERM_GLSL = '\nuniform float rthLo;\nuniform float rthHi;\nuniform sampler2D rthRamp;\nuniform float rthBands;\nuniform float rthIso;\n' +
  'vec3 rthRGB( float T ) {\n' +
  '  float t = clamp( ( T - rthLo ) / max( rthHi - rthLo, 1e-3 ), 0.0, 1.0 );\n' +
  '  if ( rthBands > 0.5 ) t = ( min( floor( t * rthBands ), rthBands - 1.0 ) + 0.5 ) / rthBands;\n' +
  '  vec3 c = texture2D( rthRamp, vec2( ( t * 255.0 + 0.5 ) / 256.0, 0.5 ) ).rgb;\n' +
  '  float q = T / max( rthIso, 1e-3 ), w = fwidth( q );\n' +
  '  if ( rthIso > 0.0 && w < 0.4 ) {\n' +
  '    float a = 1.0 - smoothstep( 0.5 * w, 1.5 * w, abs( fract( q + 0.5 ) - 0.5 ) );\n' +
  '    c = mix( c, dot( c, vec3( 0.2126, 0.7152, 0.0722 ) ) > 0.12 ? vec3( 0.0 ) : vec3( 1.0 ), 0.85 * a );\n' +
  '  }\n  return c;\n}\n';
const thermUni = sh => Object.assign(sh.uniforms, TU);
/* 等溫線自動間隔：整個色階範圍約 10 條，取好讀的數字 */
function isoStep() {
  if (THV.iso.step > 0) return THV.iso.step;
  const d = (T_HI - T_LO) / 10; return [0.5, 1, 2, 2.5, 5, 10, 20, 50].find(v => v >= d) || 50;
}
function thermSync() {
  TU.rthLo.value = T_LO; TU.rthHi.value = T_HI; TU.rthRamp.value = rampTex(THV.cmap);
  TU.rthBands.value = THV.bands > 0 ? THV.bands : 0; TU.rthIso.value = THV.iso.on ? isoStep() : 0;
}
/* 散熱器／鰭片：頂點屬性 tv＝溫度（建模時算好）；全部共用這一個材質、一支著色器程式 */
const TV_COMPILE = function (sh) {
  thermUni(sh);
  Object.assign(sh.uniforms, this.userData.sp);   // 基座擴散：每一點比整片平均熱多少（spMap，座標＝部件座標 x、z ÷ 外殼長寬）× spw（基座 1；鰭片＝往鰭尖衰減）
  sh.vertexShader = 'attribute float tv;\nattribute float spw;\nuniform vec2 spLW;\nvarying float vRth;\nvarying float vSpw;\nvarying vec2 vSpUv;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vRth = tv; vSpw = spw; vSpUv = position.xz / spLW;');
  sh.fragmentShader = THERM_GLSL + 'uniform sampler2D spMap;\nvarying float vRth;\nvarying float vSpw;\nvarying vec2 vSpUv;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = rthRGB( vRth + vSpw * texture2D( spMap, vSpUv ).r );');
};
const SP_ZERO = new THREE.DataTexture(new Uint16Array([0]), 1, 1, THREE.RedFormat, THREE.HalfFloatType); SP_ZERO.needsUpdate = true;
const SP_U = { rear: { spMap: { value: SP_ZERO }, spLW: { value: new THREE.Vector2(1, 1) } }, front: { spMap: { value: SP_ZERO }, spLW: { value: new THREE.Vector2(1, 1) } } };
MAT.therm = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
MAT.therm.onBeforeCompile = TV_COMPILE; MAT.therm.customProgramCacheKey = () => 'rru3dfr2-tv-2'; MAT.therm.userData.sp = SP_U.rear;
MAT.thermF = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });   // 前蓋：同一支著色器程式，只差擴散貼圖
MAT.thermF.onBeforeCompile = TV_COMPILE; MAT.thermF.customProgramCacheKey = MAT.therm.customProgramCacheKey; MAT.thermF.userData.sp = SP_U.front;


let P = null;                                  // 目前的專案（工具餵的資料）
/* ── 兩面散熱器（sink：'rear' 後殼、'front' 前蓋）的溫度 ──
   基板溫度＝工具的 THB（兩面各自均溫：後殼靠熱管、前蓋本身）＋元件相對高度 × Slope（跟 rowTemps 的 T_hsk_eff 同一條），
   沿長度方向線性上升（只在三片板子的長度範圍內有定義：x − Btm 夾在 0～Lb）。 */
function rootT(k, x, z) { const s = P[k]; return s.THB + Math.min(Math.max(x - P.g.Btm, 0), P.lay.Lb) * P.g.Slope + (z == null ? 0 : spAt(k, x, z)); }
/* 基座擴散（使用者定義 2026-12；參數控制台「基座擴散」）：工具解出來的基座每一點比整片平均熱多少（°C）。沒選＝0（整片同溫，原本的樣子） */
function spAt(k, x, z) {
  const q = P[k].spread; if (!q) return 0;
  const u = x / P.lay.L * q.nx - 0.5, v = z / P.lay.W * q.nz - 0.5, i = Math.floor(u), j = Math.floor(v), fu = u - i, fv = v - j;
  const at = (a, b) => q.T[Math.min(q.nz - 1, Math.max(0, b)) * q.nx + Math.min(q.nx - 1, Math.max(0, a))];
  return (at(i, j) * (1 - fu) + at(i + 1, j) * fu) * (1 - fv) + (at(i, j + 1) * (1 - fu) + at(i + 1, j + 1) * fu) * fv;
}
/* 換資料時：塑膠窗那幾格（沒有金屬）補成旁邊的值（取樣、貼圖邊緣才不會破洞），做成貼圖給著色器 */
function spPrep() {
  ['rear', 'front'].forEach(k => {
    const q = P[k].spread, U = SP_U[k]; if (U.spMap.value !== SP_ZERO) { U.spMap.value.dispose(); U.spMap.value = SP_ZERO; }
    U.spLW.value.set(P.lay.L, P.lay.W); if (!q) return;
    const T = q.T = Float32Array.from(q.T), n = T.length;
    for (let pass = 0; pass < q.nx + q.nz; pass++) {
      const add = []; for (let c = 0; c < n; c++) if (!(T[c] === T[c])) { let s = 0, m = 0; const i = c % q.nx; [i > 0 ? c - 1 : -1, i < q.nx - 1 ? c + 1 : -1, c - q.nx, c + q.nx].forEach(d => { if (d >= 0 && d < n && T[d] === T[d]) { s += T[d]; m++; } }); if (m) add.push([c, s / m]); }
      if (!add.length) break; add.forEach(a => { T[a[0]] = a[1]; });
    }
    const h = new Uint16Array(n); for (let c = 0; c < n; c++) h[c] = THREE.DataUtils.toHalfFloat(T[c] === T[c] ? T[c] : 0);
    const t = new THREE.DataTexture(h, q.nx, q.nz, THREE.RedFormat, THREE.HalfFloatType); t.minFilter = t.magFilter = THREE.LinearFilter; t.needsUpdate = true; U.spMap.value = t;
  });
}
/* 一顆元件底下的基座溫度：擴散用工具算的那一顆（r.spreadCh）→ 最熱的那一顆跟工具的 Tc 完全一致；拖曳中先用貼圖的值 */
const spOf = o => { const c = o.row.spreadCh; return c && typeof c[o.i] === 'number' ? c[o.i] : spAt(o.sink, o.x, o.z); };
const rootO = o => rootT(o.sink, o.x) + spOf(o);
const rootShift = o => rootO(o) - rootT(o.sink, P.g.Btm + o.row.hgt) - (o.row.spread || 0);   // 這一顆比「工具算的那一列」熱多少
/* 基座（或離基座 s 的鰭片）最冷～最熱：{ lo, hi, x, z（最熱的位置） } */
function sinkRange(k, s) {
  const q = P[k].spread, x1 = P.g.Btm + P.lay.Lb, f = (x, z) => s == null ? rootT(k, x, z) : finT(k, x, s, z);
  if (!q) return { lo: f(0), hi: f(x1), x: x1, z: null };
  const r = { lo: Infinity, hi: -Infinity };
  for (let j = 0; j < q.nz; j++) for (let i = 0; i < q.nx; i++) { const x = (i + 0.5) / q.nx * P.lay.L, z = (j + 0.5) / q.nz * P.lay.W, t = f(x, z); if (t < r.lo) r.lo = t; if (t > r.hi) { r.hi = t; r.x = x; r.z = z; } }
  return r;
}
/* 鰭片計算用的厚度：Die-casting 跟 computeAll 一樣用平均厚度 */
function finTf(k) { const s = P[k]; return s.isDC && s.T_root > s.fin_t ? (s.fin_t + s.T_root) / 2 : s.fin_t; }   // 每一面各自的鰭片厚度（上蓋、下殼可能不同製程）
/* 1D 鰭片方程式：θ(s)/θb = cosh(m(Lc−s)) / cosh(m·Lc)，m = √(2h / (k·t)) */
function finDec(k, s) {                          // 離基座 s 的鰭片：θ ÷ θb
  const q = P[k], tf = finTf(k); if (!(q.h > 0 && q.k_fin > 0 && q.FH > 0)) return 1;
  const m = Math.sqrt(2 * q.h / (q.k_fin * tf / 1000)), Lc = (q.FH + tf / 2) / 1000;
  return Math.cosh(m * (Lc - Math.min(Math.max(s, 0), q.FH) / 1000)) / Math.cosh(m * Lc);
}
function finT(k, x, s, z) {
  const q = P[k], tf = finTf(k);
  if (!(q.h > 0 && q.k_fin > 0 && q.FH > 0)) return rootT(k, x, z);
  const m = Math.sqrt(2 * q.h / (q.k_fin * tf / 1000)), Lc = (q.FH + tf / 2) / 1000;
  return P.g.T_amb + (rootT(k, x, z) - P.g.T_amb) * Math.cosh(m * (Lc - Math.min(Math.max(s, 0), q.FH) / 1000)) / Math.cosh(m * Lc);
}
const SINK_NAME = { rear: '後殼', front: '前蓋' };
const LAYER_SHORT = { rf: 'RF', dg: 'Digital', pw: 'PWR' };
/* 哪幾片板子的熱往這一面（＋改走這一面的元件種數） */
function sinkBoards(k) { return LAY ? ['rf', 'dg', 'pw'].filter(x => LAY.boards[x] && LAY.boards[x].sink === k).map(x => LAYER_SHORT[x]) : []; }   // 合板：sinkWho 在後面加「（含 PWR）」
/* 擺法（使用者定義 2026-12）：疊板／平對接、PWR 分板／跟 Digital 合板（合板＝沒有 PWR 板：LAY.boards.pw＝null、PWR 部件是空的） */
const hasPw = () => !!(LAY && LAY.boards.pw);
const isFlat = () => !!(P && P.lay && P.lay.stack === 'flat');
const dgTop = () => !!(P && P.lay && P.lay.top === 'dg');           // 疊板・Digital 在上（Digital／PWR 在 RF 天線面前面的前腔裡）
const orderTxt = () => isFlat() ? 'RF ↔ Digital 同一層' : dgTop() ? '前蓋 → Digital' + (hasPw() ? '＋PWR' : '') + ' → RF → 後殼' : '前蓋 → RF → Digital' + (hasPw() ? '＋PWR' : '') + ' → 後殼';
const isSingle = () => !!(P && P.lay && P.lay.cool === 'single');            // 單面散熱：熱全部往後殼、前蓋不散熱
const plasticFront = () => !!(P && P.lay && P.lay.frontMat === 'plastic');  // 單面散熱＋整片塑膠天線罩：沒有金屬前蓋
const dgWhere = () => isFlat() ? '跟 RF 同一層（平對接）' : dgTop() ? 'RF 天線面前面（板對板）' : 'RF 板底下（板對板）';
function sinkWho(k) {
  const b = sinkBoards(k), n = LAY ? new Set(LAY.inst.filter(o => o.ovr && o.sink === k).map(o => o.row.key)).size : 0;
  return (b.length ? b.join('＋') + ' 板' + (hasPw() || !b.includes('Digital') ? '' : '（含 PWR）') : '沒有板子') + (n ? '＋改走這一面的 ' + n + ' 種元件' : '');
}
const sinkShort = k => sinkBoards(k).join('＋') || '—';
/* 元件在板子哪一面、熱往哪裡（元件分頁、游標提示、PDF） */
function sideTxt(o) {
  return (o.away > 0 ? (o.part === 'rf' ? '天線面' : '正面') : '背面') + ' · ' + (o.side === 'near' ? '熱往' : '熱穿過板子到') + SINK_NAME[o.sink] + (o.ovr ? '（改走）' : '');
}
const BOARD_WHERE = { rf: '天線面朝前蓋', dg: 'RF 板底下（板對板）', pw: '跟 Digital 同一水平' };   // dg 隨擺法：dgWhere()
/* 鰭片規格文字（鰭片分頁、模型樹、PDF 共用）：air gap＝相鄰兩片之間的空氣間隙、pitch＝中心距＝鰭尖厚度＋air gap */
function finSpecTxt(k) {
  const s = P[k], pitch = ' · pitch ' + f2(s.fin_t + s.gap);
  if (s.isDC && s.T_root > s.fin_t) return s.tech + ' · 厚 ' + s.fin_t + '→' + f2(s.T_root) + '（尖→根，拔模 ' + s.draft + '°）· air gap ' + s.gap + pitch;
  return s.tech + ' · 厚 ' + s.fin_t + ' · air gap ' + s.gap + pitch;
}
let T_LO = 45, T_HI = 100;
function paintX(geo, k) {                      // 依 x（長度方向）的溫度：基板、外框牆、凸台、分隔牆、熱管
  const pos = geo.attributes.position, tv = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) tv[i] = rootT(k, pos.getX(i));
  geo.userData.tv = tv; geo.userData.spw = null; geo.userData.sinkK = k; return thermAttr(geo);
}
/* 頂點屬性 tv＝每個頂點的溫度（建模時算好）；顏色在著色器裡算（TV_COMPILE） */
function thermAttr(geo) { geo.setAttribute('tv', new THREE.BufferAttribute(geo.userData.tv, 1));
  geo.setAttribute('spw', new THREE.BufferAttribute(geo.userData.spw || new Float32Array(geo.userData.tv.length).fill(1), 1)); return geo; }

/* ── 三片板子的熱分佈（估）：RF、Digital、PWR ──
   工具的計算是 1D 熱阻鏈（元件 → R_jc → R_int → R_TIM → 散熱器基板 → 鰭片 → 環境），板子不在鏈上。
   這裡拿「工具算好的溫度」當邊界，做平面熱傳導的估計，只用來上色與游標提示 —— 不回頭改工具的任何數字：
   - 固定溫度：發熱元件本體底下的板子＝工具算的 Tc（Thermal Via／Copper Coin：熱穿過板子）；元件朝散熱器那一面散熱的（IC top 等）
     取 (Tc＋Tj)/2（熱有一部分從錫球進板子）。3D 位置跟元件相對高度不同時照實際位置的基板溫度平移。
   - 每一片板子：平面 k·t；整片對自己那一面散熱器（參數控制台「熱往哪一面」，預設 RF → 後殼、Digital／PWR → 前蓋）用一個等效熱導（腔內空氣＋支撐柱）；
     RF 與 Digital 在板對板連接器那一段用接觸熱導連在一起。PWR 跟 Digital 同一水平、不連（各自鎖在殼體上）。
   解法：有限差分（長邊約 100 格）＋共軛梯度（Jacobi 前處理），先在一半解析度解一次當初值。只在熱分佈模式算（tfEnsure）。 */
const TFP = { kPcb: 30, hRF: 25, hDG: 15, hPW: 15, hB2B: 300, cells: 100, tol: 1e-4 };
const LAYERS = ['rf', 'dg', 'pw'], LAYER_NAME = { rf: 'RF 板', dg: 'Digital 板', pw: 'PWR 板' };
let TFLD = null, TF_SEQ = 0;
/* 固定溫度的元件：[{ o, T, l, x0, x1, z0, z1 }]，範圍＝元件本體（已含轉向） */
function tfFix() {
  const out = [];
  (LAY ? LAY.inst : []).forEach(o => {
    const r = o.row; if (!(r.W > 0) || !isFinite(r.Tc)) return;
    const T0 = o.side === 'near' && isFinite(r.Tj) ? (r.r2 && r.r2.on && r.r2.Tpcb != null ? r.r2.Tpcb : (r.Tc + r.Tj) / 2) : r.Tc;   // 2R：焊盤處的板子溫度由工具算
    out.push({ o, l: LAYERS.indexOf(o.part), T: T0 + rootShift(o), x0: o.x - o.bL / 2, x1: o.x + o.bL / 2, z0: o.z - o.bW / 2, z1: o.z + o.bW / 2 });
  });
  return out;
}
/* 色階（自動）：顯示中的部件裡最冷～最熱（同 FR1）。⚠ 不含元件另一面的 ≈Tj（估計的上限）：超出的塗最熱那一格、圖例那一列標 ▲ */
let T_AUTO = [45, 100];
let T_VSIG = '';
const hotComps = () => (LAY ? LAY.inst : []).filter(o => o.row.W > 0 && isFinite(o.row.Tc));
/* 顯示中的熱分佈部件：工具列「部件」選到的（state.solo）、模型樹沒有取消勾選（HIDE）、元件沒有個別隱藏（HIDEI） */
function thermVis() {
  const on = k => !state.solo || state.solo.includes(k);
  const compOn = o => on(o.part) && !HIDE[o.bf ? 'bf' : 'comp'] && !HIDEI.has('c:' + o.key);
  const hc = hotComps(), cs = hc.filter(compOn), tl = LAY ? LAY.inst.filter(hasTim) : [], ts = tl.filter(o => on(o.sink) && !HIDE.ped && !HIDEI.has('c:' + o.key));
  const v = { rbase: on('rear') && !HIDE.rear, rtip: on('rear') && !HIDE.rfin && P.rear.FH > 0, fbase: on('front') && !HIDE.front, ftip: on('front') && !HIDE.ffin && P.front.FH > 0,
    tim: ts.length > 0, comp: cs.length > 0, rf: on('rf') && !HIDE.rfb, dg: on('dg') && !HIDE.dgb, pw: on('pw') && !HIDE.pwb && hasPw() };
  v.full = !state.solo && !Object.keys(HIDE).some(k => HIDE[k]) && cs.length === hc.length && ts.length === tl.length;
  v.any = ['rbase', 'rtip', 'fbase', 'ftip', 'tim', 'comp', 'rf', 'dg', 'pw'].some(k => v[k]);
  v.cs = v.comp ? cs : hc; v.ts = v.tim ? ts : tl;
  v.names = state.solo ? PART_KEYS.filter(k => state.solo.includes(k)).map(k => PART_NAME[k]).join('＋') : '';
  v.sig = ['rbase', 'rtip', 'fbase', 'ftip', 'tim', 'comp', 'rf', 'dg', 'pw'].map(k => v[k] ? 1 : 0).join('') + '|' + v.cs.map(o => o.key).join(',') + '|' + v.ts.map(o => o.key).join(',');
  return v;
}
function tfRange() {
  const g = P.g, F = TFLD && TFLD.seq === TF_SEQ ? TFLD : null, v0 = thermVis();
  const V = v0.any ? v0 : Object.assign({}, v0, { rbase: true, rtip: P.rear.FH > 0, fbase: true, ftip: P.front.FH > 0, tim: true, comp: true, rf: true, dg: true, pw: hasPw(), cs: hotComps(), ts: LAY.inst.filter(hasTim) });
  const lo0 = [], hi0 = [], put = (a, b) => { if (isFinite(a) && isFinite(b)) { lo0.push(Math.min(a, b)); hi0.push(Math.max(a, b)); } };
  const x1 = g.Btm + P.lay.Lb;
  if (V.rbase) { const q = sinkRange('rear'); put(q.lo, q.hi); }
  if (V.rtip) { const q = sinkRange('rear', P.rear.FH); put(q.lo, q.hi); }
  if (V.fbase) { const q = sinkRange('front'); put(q.lo, q.hi); }
  if (V.ftip) { const q = sinkRange('front', P.front.FH); put(q.lo, q.hi); }
  if (V.tim && V.ts.length) { const tf = V.ts.map(o => timFaces(o)); put(Math.min(...tf.map(f => f.Ta)), Math.max(...tf.map(f => f.Tb))); }
  if (V.comp) { const ta = V.cs.map(o => compFaces(o).Ta).filter(isFinite); if (ta.length) put(Math.min(...ta), Math.max(...ta)); }
  LAYERS.forEach((k, l) => {
    if (!V[k]) return;
    if (F && F.st[l]) put(F.st[l].min, F.st[l].max);
    else { const fx = tfFix().filter(f => f.l === l).map(f => f.T).filter(isFinite); if (fx.length) put(Math.min(...fx), Math.max(...fx)); }
  });
  let lo = lo0.length ? Math.floor(Math.min(...lo0)) : g.T_amb, hi = hi0.length ? Math.max(...hi0) : g.T_amb + 5;
  if (!(hi - lo >= 5)) lo = hi - 5;
  T_AUTO = [lo, hi]; T_VSIG = v0.sig + '|' + (F ? F.seq : '-');
  const R = THV.range; [T_LO, T_HI] = R && R.hi > R.lo ? [R.lo, R.hi] : T_AUTO;
  thermSync();
}
/* 顯示中的部件變了（工具列「部件」、模型樹、個別隱藏）→ 重算自動色階（只改 uniform） */
function thermVisSync() {
  if (!P || !LAY || !rru) return;
  const F = TFLD && TFLD.seq === TF_SEQ ? TFLD : null;
  if (thermVis().sig + '|' + (F ? F.seq : '-') === T_VSIG) return;
  tfRange(); thermRecolor(); refreshTherm();
}
function thermField() {
  const t0 = performance.now(), L = P.lay.L, W = P.lay.W, fixes = tfFix();
  const d0 = Math.max(2, Math.max(L, W) / TFP.cells), nx = Math.max(4, Math.ceil(L / d0)), nz = Math.max(4, Math.ceil(W / d0));
  const C = nx >= 24 && nz >= 24 ? tfSolve(Math.ceil(nx / 2), Math.ceil(nz / 2), fixes, null) : null;
  const F = tfSolve(nx, nz, fixes, C);
  const off = F.st.map(q => q ? Math.floor(q.min) : 0);
  return Object.assign(F, { seq: TF_SEQ, L, W, off, tex: F.V.map((f, l) => f ? tfTex(f, F.nx, F.nz, off[l]) : null), it0: C ? C.it : 0, ms: performance.now() - t0, nFix: fixes.length });
}
function tfSolve(nx, nz, fixes, C) {
  const L = P.lay.L, W = P.lay.W, dx = L / nx, dz = W / nz, NC = nx * nz, N = 3 * NC, A = dx * dz * 1e-6;
  const B3 = LAYERS.map(k => LAY.boards[k]), H3 = [TFP.hRF, TFP.hDG, TFP.hPW], ov = LAY.b2bRect;
  const kt = B3.map(b => b ? TFP.kPcb * b.t / 1000 : 0);   // 合板：沒有 PWR 板（那一層整層不啟用）
  const act = new Uint8Array(N), fix = new Float64Array(N).fill(NaN), dg = new Float64Array(N), b = new Float64Array(N), v01 = new Float64Array(NC);
  const ins = (q, x, z) => q && x > q.x0 && x < q.x1 && z > q.z0 && z < q.z1;
  for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) {
    const c = j * nx + i, x = (i + 0.5) * dx, z = (j + 0.5) * dz;
    B3.forEach((bd, l) => { if (!bd || !ins(bd.r, x, z)) return; const p = l * NC + c; act[p] = 1; const gs = H3[l] * A; dg[p] += gs; b[p] += gs * rootT(bd.sink, x, z); });
    if (ins(ov, x, z) && act[c] && act[NC + c]) v01[c] = TFP.hB2B * A;
  }
  fixes.forEach(f => {
    const ia = Math.max(0, Math.ceil(f.x0 / dx - 0.5)), ib = Math.min(nx - 1, Math.floor(f.x1 / dx - 0.5));
    const ja = Math.max(0, Math.ceil(f.z0 / dz - 0.5)), jb = Math.min(nz - 1, Math.floor(f.z1 / dz - 0.5));
    let any = false;
    const put = (i, j) => { const p = f.l * NC + j * nx + i; if (!act[p]) return; if (!(fix[p] >= f.T)) fix[p] = f.T; any = true; };
    for (let j = ja; j <= jb; j++) for (let i = ia; i <= ib; i++) put(i, j);
    if (!any) put(Math.min(nx - 1, Math.max(0, Math.floor(f.o.x / dx))), Math.min(nz - 1, Math.max(0, Math.floor(f.o.z / dz))));
  });
  const id = new Int32Array(N).fill(-1); let nF = 0;
  for (let p = 0; p < N; p++) if (act[p] && fix[p] !== fix[p]) id[p] = nF++;
  const GX = kt.map(k => k * dz / dx), GZ = kt.map(k => k * dx / dz);
  const NB = new Int32Array(nF * 5).fill(-1), WG = new Float64Array(nF * 5), D = new Float64Array(nF), B = new Float64Array(nF), X = new Float64Array(nF);
  for (let p = 0; p < N; p++) {
    const k = id[p]; if (k < 0) continue;
    const l = (p / NC) | 0, c = p - l * NC, i = c % nx, j = (c / nx) | 0;
    let d = dg[p], s = b[p], n = 0;
    const link = (q, G) => { if (!(G > 0) || !act[q]) return; d += G; const kq = id[q]; if (kq >= 0) { NB[k * 5 + n] = kq; WG[k * 5 + n] = G; n++; } else s += G * fix[q]; };
    if (i > 0) link(p - 1, GX[l]); if (i < nx - 1) link(p + 1, GX[l]);
    if (j > 0) link(p - nx, GZ[l]); if (j < nz - 1) link(p + nx, GZ[l]);
    if (l === 0) link(NC + c, v01[c]); else if (l === 1) link(c, v01[c]);
    const gs = C && C.V[l] ? tfSample(C, l, (i + 0.5) * dx, (j + 0.5) * dz) : NaN;
    D[k] = d; B[k] = s; X[k] = isFinite(gs) ? gs : rootT(B3[l].sink, (i + 0.5) * dx, (j + 0.5) * dz);
  }
  const R = new Float64Array(nF), Z = new Float64Array(nF), Pd = new Float64Array(nF), AP = new Float64Array(nF);
  const mv = (x, y) => { for (let k = 0; k < nF; k++) { let s = D[k] * x[k]; const o = k * 5; for (let m = 0; m < 5; m++) { const q = NB[o + m]; if (q < 0) break; s -= WG[o + m] * x[q]; } y[k] = s; } };
  mv(X, AP);
  let rz = 0, bb = 0, it = 0, rr = 0;
  for (let k = 0; k < nF; k++) { R[k] = B[k] - AP[k]; Z[k] = R[k] / D[k]; Pd[k] = Z[k]; rz += R[k] * Z[k]; bb += B[k] * B[k]; rr += R[k] * R[k]; }
  const tol = TFP.tol * TFP.tol * bb;
  for (; it < 6000 && rr > tol; it++) {
    mv(Pd, AP); let pap = 0; for (let k = 0; k < nF; k++) pap += Pd[k] * AP[k];
    if (!(pap > 0)) break;
    const a = rz / pap; rr = 0;
    for (let k = 0; k < nF; k++) { X[k] += a * Pd[k]; R[k] -= a * AP[k]; rr += R[k] * R[k]; }
    if (rr <= tol) { it++; break; }
    let rz1 = 0; for (let k = 0; k < nF; k++) { Z[k] = R[k] / D[k]; rz1 += R[k] * Z[k]; }
    const be = rz1 / rz; rz = rz1; for (let k = 0; k < nF; k++) Pd[k] = Z[k] + be * Pd[k];
  }
  const T = [], V = [], st = [];
  for (let l = 0; l < 3; l++) {
    const a = new Float32Array(NC).fill(NaN); let ia = nx, ib = -1, ja = nz, jb = -1, mn = Infinity, mx = -Infinity, sum = 0, cnt = 0;
    for (let c = 0; c < NC; c++) { const p = l * NC + c; if (!act[p]) continue; const v = id[p] >= 0 ? X[id[p]] : fix[p]; a[c] = v;
      const i = c % nx, j = (c / nx) | 0; ia = Math.min(ia, i); ib = Math.max(ib, i); ja = Math.min(ja, j); jb = Math.max(jb, j);
      mn = Math.min(mn, v); mx = Math.max(mx, v); sum += v; cnt++; }
    if (!cnt) { T.push(null); V.push(null); st.push(null); continue; }
    const f = new Float32Array(NC);
    for (let j = 0; j < nz; j++) for (let i = 0; i < nx; i++) { const c = j * nx + i, v = a[c];
      f[c] = v === v ? v : a[Math.min(Math.max(j, ja), jb) * nx + Math.min(Math.max(i, ia), ib)]; }
    for (let c = 0; c < NC; c++) if (f[c] !== f[c]) f[c] = mn;
    T.push(a); V.push(f); st.push({ min: mn, max: mx, mean: sum / cnt });
  }
  return { nx, nz, dx, dz, T, V, st, it, res: Math.sqrt(rr / (bb || 1)), nF };
}
/* 雙線性內插（格子中心）；x、z＝部件座標（mm） */
function tfSample(F, l, x, z) {
  const a = F.V[l]; if (!a) return NaN;
  const fx = Math.min(Math.max(x / F.dx - 0.5, 0), F.nx - 1), fz = Math.min(Math.max(z / F.dz - 0.5, 0), F.nz - 1);
  const i0 = Math.floor(fx), j0 = Math.floor(fz), i1 = Math.min(i0 + 1, F.nx - 1), j1 = Math.min(j0 + 1, F.nz - 1), u = fx - i0, v = fz - j0;
  return (a[j0 * F.nx + i0] * (1 - u) + a[j0 * F.nx + i1] * u) * (1 - v) + (a[j1 * F.nx + i0] * (1 - u) + a[j1 * F.nx + i1] * u) * v;
}
/* 熱場貼圖存「溫度」（半精度浮點、單通道，線性內插），不存顏色：顏色在著色器裡算（rthRGB） */
function tfTex(f, nx, nz, off) {
  const d = new Uint16Array(nx * nz);
  for (let c = 0; c < nx * nz; c++) d[c] = THREE.DataUtils.toHalfFloat(f[c] - off);
  const t = new THREE.DataTexture(d, nx, nz, THREE.RedFormat, THREE.HalfFloatType);
  t.magFilter = t.minFilter = THREE.LinearFilter; t.needsUpdate = true;
  return t;
}
function tfDrop() { if (TFLD) TFLD.tex.forEach(t => t && t.dispose()); TFLD = null; }
function tfEnsure() {
  if (!P || !LAY) return null;
  if (TFLD && TFLD.seq === TF_SEQ) return TFLD;
  tfDrop();
  try { TFLD = thermField(); } catch (e) { console.warn('[3D FR2] 熱分佈估計失敗：', e); TFLD = null; }
  if (TFLD) tfRange();                                     // 自動色階要 PCB／屏蔽罩／濾波器解出來的範圍
  return TFLD;
}
function tfAt(l, x, z) { return TFLD ? tfSample(TFLD, l, x, z) : NaN; }
/* 元件本體的溫度（同 FR1）：工具的 Tc＝貼著導熱路徑那一面（散熱面）的外殼溫度；另一面沒有熱流出去 → 接近 Tj（估，上限）。中間線性內插。
   FR2 的元件朝哪一面：side＝'near'（本體在朝散熱器那一面：散熱面＝本體朝散熱器的頂面，另一面＝貼板子那一面）；
   'far'（Thermal Via／Copper Coin：本體在另一面，熱穿過板子 → 散熱面＝貼板子那一面，另一面＝本體頂面）。
   y＝部件座標（＝模型座標；元件群組只繞 y 轉）。不發熱的元件整顆取它底下板子的估計溫度。 */
function compFaces(o) {
  const r = o.row, h = o.body.h == null ? GHOST_H : o.body.h, y0 = o.y0, s = o.away;
  const ya = o.side === 'near' ? y0 + s * h : y0, yb = o.side === 'near' ? y0 : y0 + s * h;
  if (r.W > 0 && isFinite(r.Tc)) {
    const d = rootShift(o), Ta = r.Tc + d;
    return { Ta, Tb: r.r2 && r.r2.on ? r.r2.Tc2 + d : isFinite(r.Tj) ? r.Tj + d : Ta, ya, yb, calc: true };   // 2R：另一面也有熱流出去 → 那一面的 Tc（Tj − q × θJC）
  }
  const T = tfAt(LAYERS.indexOf(o.part), o.x, o.z); return { Ta: T, Tb: T, ya, yb, calc: false };
}
const compTemp = o => compFaces(o).Ta;
function compTempAt(o, y) {
  const f = compFaces(o), s = Math.abs(f.yb - f.ya) > 1e-4 ? Math.min(1, Math.max(0, (y - f.ya) / (f.yb - f.ya))) : 0;
  return f.Ta + (f.Tb - f.Ta) * s;
}
/* 散熱面、另一面的文字：工具傳來的 face（詳細分析表同一份 tcFace）；沒有就照 3D 的擺放猜 */
function faceOf(o) { return o.row.face || (o.side === 'near' ? { s: '頂', l: '頂面', far: '底面（板子那一面）', why: '' } : { s: '底', l: '底面', far: '頂面', why: '' }); }
const CT_COMPILE = function (sh) {
  const u = this.userData.ct; thermUni(sh);
  sh.uniforms.ctToPart = u.toPart; sh.uniforms.ctY = u.y; sh.uniforms.ctT = u.T;
  sh.vertexShader = 'uniform mat4 ctToPart;\nvarying float vCtY;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCtY = ( ctToPart * vec4( transformed, 1.0 ) ).y;');
  sh.fragmentShader = THERM_GLSL + 'uniform vec2 ctY;\nuniform vec2 ctT;\nvarying float vCtY;\n' + sh.fragmentShader.replace('#include <color_fragment>',
    '#include <color_fragment>\n  float ctS = abs( ctY.y - ctY.x ) > 1e-4 ? clamp( ( vCtY - ctY.x ) / ( ctY.y - ctY.x ), 0.0, 1.0 ) : 0.0;\n  diffuseColor.rgb = rthRGB( mix( ctT.x, ctT.y, ctS ) );');
};
const CT_KEY = () => 'rru3dfr2-ct-1';
/* 元件、TIM 網格的熱分佈材質：每個網格一個（部件內的相對位置不同），快取鍵相同 → 共用同一支著色器程式。
   f＝{ Ta, Tb, ya, yb }：部件座標 y 在 ya～yb 之間由 Ta 線性內插到 Tb */
function compMatOf(m, o) { const f = compFaces(o); return isFinite(f.Ta) ? ctMatOf(m, f) : MAT.grey; }
/* TIM（熱介面材料）的溫度＝工具的 1D 熱阻鏈：貼散熱器（凸台）那一面＝基板溫度（3D 位置的 rootT），
   貼元件（或板子）那一面＝基板溫度＋P×R_TIM。不發熱的元件（或沒有 R_TIM）兩面都是基板溫度 */
function timFaces(o) {
  const r = o.row, Th = rootO(o), d = r.W > 0 && isFinite(r.P1 * r.Rtim) ? r.P1 * r.Rtim : 0;
  return { Ta: Th, Tb: Th + d, ya: o.timY[0], yb: o.timY[1], calc: r.W > 0 && isFinite(r.Rtim) };
}
function timTempAt(o, y) {
  const f = timFaces(o), s = Math.abs(f.yb - f.ya) > 1e-4 ? Math.min(1, Math.max(0, (y - f.ya) / (f.yb - f.ya))) : 0;
  return f.Ta + (f.Tb - f.Ta) * s;
}
function timMatOf(m, o) { const f = timFaces(o); return isFinite(f.Ta) ? ctMatOf(m, f) : (m.userData.mat || m.material); }
function ctMatOf(m, f) {
  let mt = m.userData.ctMat;
  if (!mt) {
    mt = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.55, metalness: 0 });
    mt.userData.ct = { toPart: { value: new THREE.Matrix4() }, y: { value: new THREE.Vector2() }, T: { value: new THREE.Vector2() } };
    mt.onBeforeCompile = CT_COMPILE; mt.customProgramCacheKey = CT_KEY; m.userData.ctMat = mt;
  }
  const u = mt.userData.ct; u.y.value.set(f.ya, f.yb); u.T.value.set(f.Ta, f.Tb);
  let part = m; while (part.parent && part.parent !== rru) part = part.parent;
  u.toPart.value.copy(part.matrixWorld).invert().multiply(m.matrixWorld);
  return mt;
}
/* 換色階、範圍、色帶、等溫線：只改著色器的 uniform —— 不重新建模、不重解熱場 */
function thermRecolor() { thermSync(); if (state.mode === 'therm') { fillLegend(); thermMarks(); } }
/* 熱場材質：在部件座標（x、z）上平面投影熱場貼圖 → 任何形狀（板、牆、螺絲、接頭）都照它所在位置上色。
   每個網格一個材質（部件內的相對位置 tfToPart 不同），但 onBeforeCompile／快取鍵相同 → 共用同一支著色器程式，重建不重新編譯 */
const TF_COMPILE = function (sh) {
  const u = this.userData.tf; thermUni(sh);
  sh.uniforms.tfMap = u.map; sh.uniforms.tfToPart = u.toPart; sh.uniforms.tfRect = u.rect; sh.uniforms.tfOff = u.off;
  sh.vertexShader = 'uniform mat4 tfToPart;\nuniform vec4 tfRect;\nvarying vec2 vTf;\n' + sh.vertexShader.replace('#include <begin_vertex>',
    '#include <begin_vertex>\n  vec4 tfP = vec4( transformed, 1.0 );\n#ifdef USE_INSTANCING\n  tfP = instanceMatrix * tfP;\n#endif\n  tfP = tfToPart * tfP;\n  vTf = ( tfP.xz - tfRect.xy ) / tfRect.zw;');
  sh.fragmentShader = THERM_GLSL + 'uniform sampler2D tfMap;\nuniform float tfOff;\nvarying vec2 vTf;\n' + sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n  diffuseColor.rgb = rthRGB( texture2D( tfMap, vTf ).r + tfOff );');
};
const TF_KEY = () => 'rru3dfr2-tfield-2';
function tfMatOf(o, l) {
  let m = o.userData.tfMat;
  if (!m) {
    m = new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.8, metalness: 0 });
    m.userData.tf = { map: { value: null }, toPart: { value: new THREE.Matrix4() }, rect: { value: new THREE.Vector4(0, 0, 1, 1) }, off: { value: 0 } };
    m.onBeforeCompile = TF_COMPILE; m.customProgramCacheKey = TF_KEY; m.userData.tfm = true;
    o.userData.tfMat = m;
  }
  const u = m.userData.tf; u.map.value = TFLD.tex[l]; u.rect.value.set(0, 0, TFLD.L, TFLD.W); u.off.value = TFLD.off[l];
  let part = o; while (part.parent && part.parent !== rru) part = part.parent;
  u.toPart.value.copy(part.matrixWorld).invert().multiply(o.matrixWorld);
  m.userData.layer = l;
  return m;
}
/* 說明（圖例 i、假設 ⑥ 共用）：怎麼估、用了哪些值、哪裡偏保守 */
function tfHelpHtml() {
  const F = TFLD, B = LAY ? LAY.boards : null;
  return '<p><b>後殼、前蓋、鰭片、元件</b>＝工具的計算（1D 熱阻鏈；兩面散熱器各自均溫，參數控制台有選「基座擴散」時再加上每一點比平均熱多少；基板溫度沿長度依 Slope 上升，鰭片依 1D 鰭片方程式遞減；元件本體：工具算的 <b>Tc</b> 是貼著導熱路徑那一面（散熱面），另一面沒有熱流出去 → 接近 Tj（估，上限），中間線性內插；<b>TIM</b>：貼凸台那一面＝基板溫度、貼元件那一面＝＋單顆功耗 × R_TIM）。</p>' +
    '<p><b>RF／Digital／PWR 板</b>不在那條熱阻鏈上 → 以工具算好的溫度當邊界，做平面熱傳導的估計（只用來上色，不改任何計算結果）：</p>' +
    '<p>• 發熱元件本體底下的板子＝工具算的 <b>Tc</b>（Thermal Via／Copper Coin）；朝散熱器散熱的元件（IC top 等）取 <b>(Tc＋Tj)/2</b>。</p>' +
    '<p>• 板子平面 k ' + TFP.kPcb + ' W/m·K × 板厚（RF ' + (B ? f2(B.rf.t) : '—') + '、Digital ' + (B ? f2(B.dg.t) : '—') + '、PWR ' + (B && B.pw ? f2(B.pw.t) : '（合板）') + ' mm）；' +
    '整片對自己那一面散熱器（參數控制台「熱往哪一面」）：RF↔' + (B ? SINK_NAME[B.rf.sink] : '—') + ' ' + TFP.hRF + '、Digital↔' + (B ? SINK_NAME[B.dg.sink] : '—') + ' ' + TFP.hDG + (B && B.pw ? '、PWR↔' + SINK_NAME[B.pw.sink] + ' ' + TFP.hPW : '') + ' W/m²K（腔內空氣＋支撐柱）；' + (isFlat() ? 'RF、Digital 平對接（只靠連接器接起來，熱不互通）。' : 'RF↔Digital 在板對板連接器那一段 ' + TFP.hB2B + ' W/m²K。') + '</p>' +
    '<p class="pw">• 塑膠天線罩、天線面那一側不散熱（跟工具同一個假設：熱全部從兩面鰭片出去）→ 板子偏保守。' + (P && (P.rear.spread || P.front.spread) ? '基座擴散：' + ['rear', 'front'].map(k => SINK_NAME[k] + (P[k].spread ? ' 等效 K ' + f0(P[k].spread.k) : ' 不計（整片同溫）')).join('、') + '。' : '「基座擴散」沒選 → 基座整片同溫，看不到熱源正下方的熱點。') + '</p>' +
    (F ? '<p style="color:var(--ink3)">網格 ' + F.nx + ' × ' + F.nz + '（' + f1(F.dx) + ' mm）· 固定溫度元件 ' + F.nFix + ' 顆 · ' + F.it + ' 次疊代 · ' + Math.round(F.ms) + ' ms</p>' : '');
}
/* 游標提示：熱分佈模式下指到板子、殼體、鰭片時寫出那一點的溫度 */
function tfTip(h) {
  if (state.mode !== 'therm') return null;
  const part = partOf(h.object); if (!part || part === rru) return null;
  const lp = part.worldToLocal(h.point.clone()), g = P.g, pos = trow('位置', '距底端 ' + f1(lp.x - g.Btm) + ' · 距左緣 ' + f1(lp.z - g.Left) + ' mm');
  const est = '<div style="color:var(--ink3);font-size:0.7rem">估計值：以工具算的元件與散熱器溫度當邊界做平面熱傳導（「假設」⑥）</div>';
  const one = (name, sub, T) => '<b>' + name + '</b> <span style="color:var(--ink3)">' + sub + '</span>' + trow('溫度', f1(T) + ' °C') + pos;
  const l = LAYERS.indexOf(part.name), u = h.object.userData;
  if (l >= 0 && TFLD && TFLD.V[l]) return one(LAYER_NAME[part.name], '熱分佈 · 估計', tfAt(l, lp.x, lp.z)) + est;
  if (part.name === 'rear' || part.name === 'front') {
    const k = part.name;
    if (u.kind === 'fin') { const s = k === 'rear' ? LAY.yBase0 - lp.y : lp.y - LAY.yFC1; return one(SINK_NAME[k] + '鰭片', '工具的計算', finT(k, lp.x, s, lp.z)) + trow('離基板', f1(Math.max(0, s)) + ' mm'); }
    if (u.therm === 'x') return one(SINK_NAME[k], '工具的計算', rootT(k, lp.x, lp.z)) + (P[k].spread ? trow('基座擴散', (spAt(k, lp.x, lp.z) >= 0 ? '+' : '−') + f1(Math.abs(spAt(k, lp.x, lp.z))) + ' °C（比整片平均）') : '') + '<div style="color:var(--ink3);font-size:0.7rem">基板溫度＝T_base（' + SINK_NAME[k] + '）＋ 元件相對高度 × Slope（沿長度方向）' + (P[k].spread ? '＋ 基座擴散' : '') + '</div>';
  }
  return null;
}


/* ── 元件資料 → 3D 排列 ── */
const specKey = n => String(n || '').replace(/ /g, '_').replace(/\//g, '-');
function parseLW(s) {
  if (!s) return null; const m = String(s).split(/[×xX*]/).map(v => parseFloat(v));
  if (m.length === 1 && m[0] > 0) return [m[0], m[0]];
  return (m.length >= 2 && m[0] > 0 && m[1] > 0) ? [m[0], m[1]] : null;
}
function roleOf(r) {
  const s = (r.type || '') + ' ' + r.name;
  if (/sfp|光模組/i.test(s)) return 'sfp';
  if (/filter/i.test(s) && !(r.padL > 0)) return 'filter';
  if (/pre.?driver/i.test(s)) return 'pre';
  if (/driver/i.test(s)) return 'drv';
  if (/circulator|(^|\s)cr(\s|$)/i.test(s)) return 'circ';
  if (/final|(^|[^a-z])pa([^a-z]|$)/i.test(s)) return 'pa';
  if (/fpga|cpu|xczu|soc|baseband/i.test(s)) return 'fpga';
  if (/ddr/i.test(s)) return 'ddr';
  if (/si55|clk|clock/i.test(s)) return 'clk';
  if (/power ?mod/i.test(s)) return 'pmod';
  return 'ic';
}
/* 元件預設的水平轉向（使用者定義「全部轉」）：Final PA、Driver 預設轉 90° —— 長邊橫跨訊號方向（沿寬度），
   其他元件照 AI-Thermal 規格的方向（長邊沿長度方向）。使用者在 3D 轉的＝跟預設方向差 90°（layout3d.turn） */
const defRot = role => role === 'pa' || role === 'drv';
/* 舊版 layout3d.rot 是絕對角度（0＝原方向，一列裡沒動過的也補 0）→ 轉成 turn：
   PA／Driver 一律回到預設（舊的 90＝現在的預設、舊的 0＝沒動過）；其他元件的 90 照舊（它們的預設沒變） */
function migrateRot(E) {
  const legacy = E.rot || {}; E.rot = {};
  Object.keys(legacy).forEach(n => {
    const a = legacy[n], r = P.rows.find(q => q.name === n);
    if (!r || !Array.isArray(a) || (n in E.turn) || defRot(roleOf(r)) || !a.some(v => v === 90)) return;
    E.turn[n] = a.map(v => v === 90 ? 90 : 0);
  });
}
/* 沒有本體高度時，參考資料庫裡同類元件的 AI-Thermal 規格（暫定，畫面上標出來） */
const ROLE_REF_CACHE = new Map();
function roleRef(role) {                       // 資料庫裡同角色、有本體高度的元件（依名稱排序取第一個，結果固定）
  if (ROLE_REF_CACHE.has(role)) return ROLE_REF_CACHE.get(role);
  const k = Object.keys(DB_SPECS).sort().find(n => parseFloat(DB_SPECS[n].h) > 0 && roleOf({ name: n.replace(/_/g, ' '), type: '', padL: 1 }) === role) || null;
  ROLE_REF_CACHE.set(role, k); return k;
}
const GHOST_H = 1.5;
function bodyOf(r, role) {
  const own = r.spec || null, same = DB_SPECS[specKey(r.name)];
  let size, sizeSrc, sizeK, h = null, hSrc, hK;
  const ownSz = own && parseLW(own.size), sameSz = same && parseLW(same.size);
  if (ownSz) { size = ownSz; sizeSrc = 'AI-Thermal 規格'; sizeK = 'ait'; }
  else if (sameSz) { size = sameSz; sizeSrc = 'AI-Thermal 同名元件（' + same.proj + '）'; sizeK = 'ait'; }
  else { size = [r.padL, r.padW]; sizeSrc = '元件表 E-Pad'; sizeK = 'data'; }
  if (r.padL > 0 && r.padW > 0 && (r.padL >= r.padW) !== (size[0] >= size[1])) size = [size[1], size[0]];   // 長邊方向跟 E-Pad 一致
  const refK = roleRef(role), ownH = own && parseFloat(own.h), sameH = same && parseFloat(same.h), ref = refK ? DB_SPECS[refK] : null;
  if (ownH > 0) { h = ownH; hSrc = 'AI-Thermal 規格'; hK = 'ait'; }
  else if (sameH > 0) { h = sameH; hSrc = 'AI-Thermal 同名元件（' + same.proj + '）'; hK = 'ait'; }
  else if (role === 'sfp') { h = 9.8; hSrc = 'SFP 籠標準高度（MSA）'; hK = 'data'; }
  else if (ref && parseFloat(ref.h) > 0) { h = parseFloat(ref.h); hSrc = '暫定：同類元件 ' + refK + '（' + ref.proj + '）'; hK = 'prov'; }
  else { hSrc = '未知（以 ' + GHOST_H + ' mm 薄片示意）'; hK = 'prov'; }
  if (role === 'sfp' && size[0] < size[1]) size = [size[1], size[0]];    // SFP 插口一定朝 I/O 端 → 長邊沿長度方向
  return { L: size[0], W: size[1], h, sizeSrc, sizeK, hSrc, hK };
}
/* 凸台／TIM 接觸面＝工具算 R_TIM 用的同一個面積 */
function contactOf(r) {
  const g = P.g;
  if (r.bt === 'Copper Coin') return { L: g.Coin_L, W: g.Coin_W, kind: 'coin', label: '銅塊 ' + g.Coin_L + '×' + g.Coin_W };
  if (r.bt === 'Thermal Via') { const L = r.baseL > 0 ? r.baseL : r.padL, W = r.baseW > 0 ? r.baseW : r.padW; return { L, W, kind: 'via', label: '(E-Pad＋板厚) ' + f2(L) + '×' + f2(W) }; }
  if (r.bt === 'Metal Face') return { L: r.padL, W: r.padW, kind: 'top', label: '金屬散熱面 ' + f2(r.padL) + '×' + f2(r.padW) };
  return { L: r.padL, W: r.padW, kind: 'top', label: '元件上表面 ' + f2(r.padL) + '×' + f2(r.padW) };
}
/* 使用者在 3D 頁的調整（工具存成專案的 layout3d_fr2，以元件 _cid 為 key；這裡的 key＝工具給的 row.key）：
   posW＝每顆橫向（元件中心距那一片板子的左緣，mm；null＝自動）、turn＝每顆跟預設方向差 0／90°、
   posL＝每顆自己的長度位置（距三片板子最下緣，mm；null＝跟著元件相對高度）—— 使用者定義 2026-12：一列多顆時「計算用的高度只有一個」，
   但 3D 要能逐顆擺 → 只改 3D，不改溫度計算（溫度照元件設定的高度）。BF IC 的排法另外在 bf（工具處理） */
const HOST = { E: null, onEdit: null, onSave: null };
let SKIP_REBUILD = false, REFRAME = false;
const normEdit = v => Object.assign({ posW: {}, turn: {}, posL: {}, io: null }, v || {});   // io＝數位 I/O 清單（null＝預設）
function ed() { if (!HOST.E) HOST.E = normEdit(null); return HOST.E; }
let LAY = null;
const PART_KEYS = ['front', 'rf', 'dg', 'pw', 'rear'];      // 由上（前蓋＝上蓋、天線面那一側）到下（後殼＝下方 heatsink）；Digital、PWR 同一水平
const PART_NAME = { front: '前蓋', dg: 'Digital 板', rf: 'RF 板', pw: 'PWR 板', rear: '後殼' };
const BOARD_OF_CAT = { RF: 'rf', DIGITAL: 'dg', PWR: 'pw' };
const THRU = bt => bt === 'Thermal Via' || bt === 'Copper Coin';   // 熱穿過板子 → 本體在另一面
const timOfRow = r => !r.tim || r.tim === 'None' ? 0 : (r.timT > 0 ? r.timT : 0.5);
/* 基準點（使用者定義 2026-12）：後殼基座內面＝0、最底下那片板子離基座「離基座高度」（fr2_base_h）。貼基座時板子背面的元件／TIM／連接器
   在基座挖凹槽讓開（同 FR1：凹槽四周比接觸面大 0.5 mm；熱往後殼的 TIM 貼凹槽底）。凹槽底到鰭片側不到 T_MIN → 在鰭片側局部外凸（補肉，
   四周肉厚 BOSS_WALL；同 FR1 的規則，使用者 2026-12：原本 FR2 只提醒、不挖也不外凸） */
const T_MIN = 3.0, PK_C = 0.5, BOSS_WALL = 3.0;
const ovl = (a, b, c = 0.8) => a.x0 < b.x1 + c && b.x0 < a.x1 + c && a.z0 < b.z1 + c && b.z0 < a.z1 + c;
/* ── 數位 I/O（同 FR1；使用者回報 2026-12：FR2 3D 沒有 I/O）──
   接頭裝在後殼的 I/O 端（x＝0 的端面）。清單存 layout3d_fr2.io：[{ id, type, pos（距外殼左側 mm，null＝自動）, y?（中心距下蓋內壁＝基準 0，沒有＝自動）}]；
   沒動過＝不寫（用預設清單）。三大類：SFP／電源（白色凸台＋黑色開口）、Signal（小圓孔＋金屬圈）、Debug port（金屬框＋黑色開口）；其他＝RJ45、AISG、接地。
   ⚠ SFP 光口跟第 k 顆 SFP 籠綁在一起，但跟 FR1 相反：橫向以籠子為準（存在元件的 posW）→ 籠子的位置、溫度計算（基座擴散）都不因為多了 I/O 而改變 */
const IO_CLASS = [['sfp', 'SFP／電源'], ['sig', 'Signal'], ['dbg', 'Debug port'], ['etc', '其他']];
const IO_TYPES = { sfp: { n: 'SFP 光口', s: 'SFP', w: 19, c: 'sfp' }, pwr: { n: '電源', s: '電源', w: 19, c: 'sfp' },
                   sig: { n: 'Signal', s: 'SIG', w: 7, c: 'sig' }, dbg: { n: 'Debug port', s: 'DBG', w: 28, c: 'dbg' },
                   rj45: { n: 'RJ45 網路', s: 'RJ45', w: 21, c: 'etc' }, aisg: { n: 'AISG', s: 'AISG', w: 22, c: 'etc' },
                   gnd: { n: '接地', s: '接地', w: 14, c: 'etc' } };
const ioClassOf = t => (IO_CLASS.find(c => c[0] === ((IO_TYPES[t] || {}).c || 'etc')) || IO_CLASS[3])[1];
const PORT_MARGIN = 16, IO_FH = { sfp: 13.8, rj45: 21, pwr: 14, aisg: 21, dbg: 14, sig: 7, gnd: 12 };
let UID = 1;
const uid = p => p + (UID++) + Math.random().toString(36).slice(2, 6);
function defaultIO() {
  const n = Math.max(1, P.rows.filter(r => roleOf(r) === 'sfp').reduce((s, r) => s + Math.max(0, Math.floor(r.qty || 0)), 0));
  return [...Array.from({ length: n }, () => ({ id: uid('io'), type: 'sfp', pos: null })),
    { id: uid('io'), type: 'rj45', pos: null }, { id: uid('io'), type: 'pwr', pos: null }, { id: uid('io'), type: 'dbg', pos: null }, { id: uid('io'), type: 'sig', pos: null }];
}
const DEF_IO = new Map();
function ioList() {
  const E = ed(); if (Array.isArray(E.io)) return E.io;
  const k = P.key + '|' + P.rows.filter(r => roleOf(r) === 'sfp').map(r => r.qty).join(); if (!DEF_IO.has(k)) DEF_IO.set(k, defaultIO()); return DEF_IO.get(k);
}
const ioLabel = i => { const L = ioList(), it = L[i]; if (!it) return ''; const t = IO_TYPES[it.type] || { s: String(it.type) }, same = L.filter(x => x.type === it.type);   // 不認得的類型照原字顯示
  return t.s + (same.length > 1 ? same.indexOf(it) + 1 : ''); };
let LIVE_IO = null;                                // 拖曳／方向鍵途中的位置 { id, z, y }（還沒寫回）
/* 每個接頭的位置：z 距外殼左側、y 模型座標、fh／fw 端面上的框、o＝綁在一起的 SFP 籠。
   固定的（籠子、手動）先放，自動的在整個寬度上依順序等分，撞到別的就往旁邊找空位 */
function ioLayoutOf(C) {
  const list = ioList(), W = P.lay.W, n = list.length, cages = C.inst.filter(o => o.role === 'sfp'); let ns = 0;
  const out = list.map((it, i) => {
    const o = it.type === 'sfp' ? cages[ns++] || null : null, w = (IO_TYPES[it.type] || { w: 20 }).w, ch = o ? (o.body.h > 0 ? o.body.h : 9.8) : null, fh = o ? ch + 4 : IO_FH[it.type] || 14;
    const lv = LIVE_IO && LIVE_IO.id === it.id ? LIVE_IO : null, pos = lv && lv.z != null ? lv.z : it.pos, yy = lv && lv.y != null ? lv.y - C.yCavR : it.y;
    const q = { it, i, o, w, fw: w, fh, ch, lock: !!o, auto: o ? o.auto : typeof pos !== 'number', z: o ? (o.zl != null ? o.zl : o.z) : typeof pos === 'number' ? pos : null };
    // 高度：SFP 對齊籠子；自動＝後腔中間，框留在後殼端牆裡（下緣離鰭片側至少留補肉厚）；後腔太淺放不下 → 往前蓋那邊超出接合面
    const lo = C.yBase0 - 15, hi = Math.max(lo, C.yFC1 - fh / 2 - 0.5), b = C.yBase0 + BOSS_WALL + fh / 2;
    q.yLo = lo; q.yHi = hi; q.yAuto = !o && typeof yy !== 'number';
    q.y = o ? o.y0 + o.away * ch / 2 : typeof yy === 'number' ? Math.min(Math.max(C.yCavR + yy, lo), hi) : Math.min(Math.max(b, Math.min((C.yCavR + C.yRim) / 2, C.yRim - fh / 2)), hi);
    return q;
  });
  const put = out.filter(q => q.z != null);
  out.forEach(q => {
    if (q.z != null) return;
    const zc = PORT_MARGIN + (W - 2 * PORT_MARGIN) * (q.i + 0.5) / n, free = (z, gap) => z >= q.w / 2 + 3 && z <= W - q.w / 2 - 3 && !put.some(p => Math.abs(p.z - z) < (p.w + q.w) / 2 + gap);
    for (const gap of [14, 6, 2]) for (let k = 0; k <= W && q.z == null; k++) { if (free(zc + k, gap)) q.z = zc + k; else if (free(zc - k, gap)) q.z = zc - k; }   // 先留得下插頭的間隔，擠不下再縮
    if (q.z == null) q.z = zc;
    put.push(q);
  });
  return out;
}
const ioLayout = () => ioLayoutOf(LAY);
function ioWarnings(lay) {
  const W = P.lay.W, out = [], s = lay.slice().sort((a, b) => a.z - b.z);
  s.forEach(p => { if (p.z - p.w / 2 < 3 || p.z + p.w / 2 > W - 3) out.push(ioLabel(p.i) + ' 超出外殼寬度'); });
  for (let k = 1; k < s.length; k++) if (s[k].z - s[k - 1].z < (s[k].w + s[k - 1].w) / 2 + 2) out.push(ioLabel(s[k - 1].i) + ' 與 ' + ioLabel(s[k].i) + ' 重疊');
  return out;
}
function layout() {
  const d = P, lay = d.lay, st = d.stack, th = d.th, g = d.g, E = ed(), L = lay.L, W = lay.W;
  // 厚度方向的位置＝工具的計算（Fr2Calc.layout 的 ys；使用者的實際疊構）：由上往下 前蓋 → RF 板 → Digital＋PWR 板（同一水平）→ 後殼
  // 殼體（使用者定義 2026-12）：後殼＝基座（yCavR＝基準 0）＋外框牆到後殼開口（yRim＝基座＋後腔）；前蓋＝開口 → 前蓋內面（前腔）的裙邊＋板；板子照離基座高度擺
  const ys = lay.ys, yRF0 = ys.rf[0], yCavR = ys.rearIn, yBase0 = yCavR - st.tBase, yFC = ys.frontIn, yFC1 = yFC + st.fcT, yRim = isFinite(ys.rim) ? Math.min(ys.rim, yFC) : yFC;
  const tPw = ys.pw ? ys.pw[1] - ys.pw[0] : 0, tDg = ys.dg[1] - ys.dg[0];
  // 三片板子：每片的熱往哪一面＝參數控制台「熱往哪一面」（sinks）；ySink＝朝那一面的板面、dir＝那一面在哪個方向（+1 前蓋、−1 後殼）
  const S = d.sinks || lay.sinks || { rf: 'rear', dg: 'front', pw: 'front' };
  const mkB = (k, r, t, y) => { const sink = S[k] === 'front' ? 'front' : 'rear', dir = sink === 'front' ? 1 : -1; return { k, r, t, y0: y[0], y1: y[1], ySink: dir > 0 ? y[1] : y[0], dir, sink }; };
  const boards = { rf: mkB('rf', lay.rf, th.rf, ys.rf), dg: mkB('dg', lay.dg, tDg, ys.dg), pw: lay.pw ? mkB('pw', lay.pw, tPw, ys.pw) : null };   // 合板：沒有 PWR 板
  const sinkIn = { rear: yCavR, front: yFC };
  const pl = d.bf && d.bf.plan && d.bf.plan.ok ? d.bf.plan : null;
  const inst = [], occ = { rf: [], dg: [], pw: [] }, src = { ait: 0, data: 0, prov: 0 }, clamped = [], overlaps = [], tall = [], cross = [], scan = [], pks = [];
  const FR2 = window.Fr2Calc, yIn = (a0, a1, b) => a0 < b.y1 - 0.01 && a1 > b.y0 + 0.01;
  const rows = d.rows.slice().sort((a, b) => ((b.bfic && pl ? 1 : 0) - (a.bfic && pl ? 1 : 0)) || ((b.W || 0) - (a.W || 0)));
  rows.forEach(r => {
    const part0 = r.board || BOARD_OF_CAT[r.cat] || 'rf', part = boards[part0] ? part0 : 'dg', bd = boards[part], role = r.bfic ? 'bfic' : roleOf(r);   // r.board＝工具算的（合板 → PWR 的元件在 Digital 板上）
    // 這顆走哪一面＝工具算的（元件設定的覆寫 → 板子的設定）；導熱方式相對於這一面（使用者定義 2026-12）：
    // IC top／Metal Face／None 在朝這一面的板面（near）；Thermal Via／Copper Coin 在另一面、熱穿過板子（far）
    const sink = r.sink === 'front' || r.sink === 'rear' ? r.sink : bd.sink, dir = sink === 'front' ? 1 : -1, ySink = dir > 0 ? bd.y1 : bd.y0;
    const side = THRU(r.bt) ? 'far' : 'near', y0 = side === 'near' ? ySink : ySink - dir * bd.t, away = side === 'near' ? dir : -dir;
    const body = bodyOf(r, role), q = Math.max(1, Math.floor(r.qty || 1)), ct = contactOf(r);
    const brow = r.bfic && pl ? (d.bf.rows || []).find(x => x.key === r.key) : null;
    if (brow && body.sizeK === 'data' && !(r.padL > 0 && r.padW > 0)) {   // BF IC 沒有規格、也沒有 E-Pad：照它負責的子陣列大小暫定
      const tX = pl.pitchX || pl.tileX, tZ = pl.pitchZ || pl.tileZ;   // 中心距（沒調＝子陣列大小）
      body.L = Math.min(0.55 * Math.max(tX, tZ), 14); body.W = Math.min(0.55 * Math.min(tX, tZ), 10); body.sizeSrc = '暫定：中心距的 55%'; body.sizeK = 'prov';
    }
    [body.sizeK, body.hK].forEach(k => { src[k] = (src[k] || 0) + 1; });
    for (let i = 0; i < q; i++) {
      const tn = (E.turn[r.key] || [])[i] === 90;
      let rot = defRot(role) !== tn;
      if (brow) { const longZ = !!pl.bodyAlongZ; rot = (body.L >= body.W) === longZ; }   // BF IC：長邊照排法的方向
      const bL = rot ? body.W : body.L, bW = rot ? body.L : body.W;
      const o = { key: r.key + '#' + i, row: r, i, part, bd, sink, dir, ySink, ovr: !!r.sinkOvr, side, y0, away, role, body, ct, rot, turn: tn, bL, bW, bf: null, auto: true, overlap: false, clamped: false, cross: [], scan: false };
      if (brow && brow.chips[i]) { const ch = brow.chips[i]; o.x = ch.x; o.z = ch.z; o.bf = ch; o.auto = false; }
      else {
        const pl3 = (E.posL[r.key] || [])[i], own = q > 1 && typeof pl3 === 'number' && isFinite(pl3);   // 這一顆在 3D 自己的長度位置（只改 3D）
        o.ownL = own; o.h3 = own ? pl3 : r.hgt;
        const xWant = g.Btm + (own ? pl3 : isFinite(r.hgt) ? r.hgt : 0), xa = bd.r.x0 + bL / 2, xb = bd.r.x1 - bL / 2;
        o.x = xa <= xb ? Math.min(Math.max(xWant, xa), xb) : (bd.r.x0 + bd.r.x1) / 2; o.clamped = Math.abs(o.x - xWant) > 0.5;
        const za = bd.r.z0 + bW / 2, zb = bd.r.z1 - bW / 2, pw = (E.posW[r.key] || [])[i];
        if (typeof pw === 'number' && isFinite(pw)) { o.z = za <= zb ? Math.min(Math.max(bd.r.z0 + pw, za), zb) : (bd.r.z0 + bd.r.z1) / 2; o.auto = false; }
        else {                                            // 自動：在那一片板子的寬度上平均排；撞到別的元件就往旁邊找空位（1 mm 一步）
          const zc = bd.r.z0 + (i + 0.5) * (bd.r.z1 - bd.r.z0) / q, rect = z => ({ x0: o.x - bL / 2, x1: o.x + bL / 2, z0: z - bW / 2, z1: z + bW / 2 });
          const free = z => z >= za - 1e-6 && z <= zb + 1e-6 && !occ[part].some(p => p.face === away && ovl(p, rect(z)));
          let z = null;
          for (let k = 0; k <= Math.ceil(bd.r.z1 - bd.r.z0) && z == null; k++) { if (free(zc + k)) z = zc + k; else if (free(zc - k)) z = zc - k; }
          o.z = z == null ? Math.min(Math.max(zc, za), zb) : z;
        }
      }
      const me = { x0: o.x - bL / 2, x1: o.x + bL / 2, z0: o.z - bW / 2, z1: o.z + bW / 2, face: away };   // face＝本體在板子哪一面（+1 正面、−1 背面）
      if (!o.bf && occ[part].some(p => p.face === away && ovl(p, me, 0))) { o.overlap = true; overlaps.push(o); }
      occ[part].push(me);
      if (o.clamped) clamped.push(o);
      // TIM 與凸台：near＝本體朝散熱器的頂面 → TIM → 凸台；far＝板子朝散熱器那一面（銅塊先疊底板）→ TIM → 凸台
      const h = body.h == null ? GHOST_H : body.h, tT = timOfRow(r), coin = side === 'far' && ct.kind === 'coin' ? Math.max(0.1, g.Coin_T || 2.5) : 0;
      const face = side === 'near' ? y0 + away * h : ySink + dir * coin;
      o.tim = tT; o.timY = [face + dir * tT, face];
      const pedTop = o.timY[0];
      o.pedH = sink === 'rear' ? pedTop - sinkIn.rear : sinkIn.front - pedTop;
      o.tall = o.pedH < -0.05;
      // 接觸面（凸台、TIM）在世界座標的長寬：near＝本體；far 銅塊＝底板（固定跟著板子方向，同 FR1）；far Via＝(E-Pad＋板厚)，跟著元件轉
      if (side === 'near') { o.fx = bL; o.fz = bW; } else if (coin) { o.fx = g.Coin_L; o.fz = g.Coin_W; } else { o.fx = rot ? ct.W : ct.L; o.fz = rot ? ct.L : ct.W; }
      if (!(o.fx > 0 && o.fz > 0)) { o.fx = bL; o.fz = bW; }
      // 基座挖凹槽：熱往後殼的 TIM 底低過基座內面 → TIM 貼凹槽底（接觸面 ＋0.5）；本體掛在板子朝後殼那一面、低過基座內面 → 讓開（本體 ＋0.5、深度再多 0.5）
      const bLow = Math.min(y0, y0 + away * h);
      o.pk = null;
      if (sink === 'rear' && o.pedH < -0.05) o.pk = { depth: -o.pedH, tim: true, cx: o.x, cz: o.z, lx: o.fx + 2 * PK_C, lz: o.fz + 2 * PK_C };
      else if (bLow < sinkIn.rear - 0.05) o.pk = { depth: sinkIn.rear - bLow + PK_C, tim: false, cx: o.x, cz: o.z, lx: bL + 2 * PK_C, lz: bW + 2 * PK_C };
      if (o.pk && sink === 'rear' && o.pk.tim) o.pedH = 0;
      o.tall = o.pedH < -0.05; if (o.tall) tall.push(o);
      if (o.pk) pks.push({ x0: o.pk.cx - o.pk.lx / 2, x1: o.pk.cx + o.pk.lx / 2, z0: o.pk.cz - o.pk.lz / 2, z1: o.pk.cz + o.pk.lz / 2, depth: o.pk.depth, insts: [o] });
      // 檢查（使用者定義 2026-12）：凸台（含 TIM）或元件本體要穿過另一片板子 → 提醒（例：RF 板背面的元件落在跟 Digital 重疊的那一段、
      // Digital 的元件往前蓋走卻在 RF 板底下）；熱往前蓋的凸台落在天線掃描範圍（含塑膠窗）裡 → 提醒
      const pedR = { x0: o.x - o.fx / 2 - 1, x1: o.x + o.fx / 2 + 1, z0: o.z - o.fz / 2 - 1, z1: o.z + o.fz / 2 + 1 }, bodyR = { x0: me.x0, x1: me.x1, z0: me.z0, z1: me.z1 };
      const pa = Math.min(face, sinkIn[sink]), pb = Math.max(face, sinkIn[sink]), ba = Math.min(y0, y0 + away * h), bb = Math.max(y0, y0 + away * h);
      LAYERS.forEach(k => { if (k === part) return; const b = boards[k]; if (!b) return;
        if ((yIn(pa, pb, b) && FR2.inter(pedR, b.r)) || (yIn(ba, bb, b) && FR2.inter(bodyR, b.r))) o.cross.push(k); });
      if (o.cross.length) cross.push(o);
      o.scan = sink === 'front' && (lay.keeps || (lay.keep ? [lay.keep] : [])).some(q => !!FR2.inter(pedR, q)); if (o.scan) scan.push(o);
      inst.push(o);
    }
  });
  // 板對板連接器（RF ↔ Digital）：Fr2Calc 算好的位置 —— 疊板＝重疊的那一條 RF 板邊、平對接＝跨在兩片之間；都在 RF 板的中線上（使用者定義 2026-12）
  const ov = lay.stack === 'flat' ? null : window.Fr2Calc.inter(lay.rf, lay.dg);   // 平對接：兩片不重疊、熱不互通
  const conn = lay.conn && lay.b2b > 0 && isFinite(lay.conn.y0) ? Object.assign({}, lay.conn) : null;   // y0／y1＝Fr2Calc 算好的（疊板：RF 背面 → Digital 正面；平對接：對齊的那一面往外凸）
  const wall = Math.min(g.wall || 3, L / 2, W / 2), pipes = [];   // 熱管不參與計算 → 不畫（使用者 2026-12）
  // 連接器在背面往外凸（平對接・背面對齊）低過基座內面 → 基座挖凹槽讓開
  if (conn && conn.y0 < yCavR - 0.05) pks.push({ x0: conn.x0 - PK_C, x1: conn.x1 + PK_C, z0: conn.z0 - PK_C, z1: conn.z1 + PK_C, depth: yCavR - conn.y0 + PK_C, insts: [], conn: true });
  // 凹槽：夾在外框牆裡面（離牆 0.3）、重疊的合成一個（外框、取最深的；凹槽的孔不可以互相重疊）
  const ix0 = wall + 0.3, ix1 = L - wall - 0.3, iz0 = wall + 0.3, iz1 = W - wall - 0.3;
  let pockets = pks.map(q => Object.assign({}, q, { x0: Math.max(ix0, q.x0), x1: Math.min(ix1, q.x1), z0: Math.max(iz0, q.z0), z1: Math.min(iz1, q.z1) })).filter(q => q.x1 - q.x0 > 0.2 && q.z1 - q.z0 > 0.2);
  for (let again = true; again;) {
    again = false;
    outer: for (let i = 0; i < pockets.length; i++) for (let j = i + 1; j < pockets.length; j++) {
      const a = pockets[i], b = pockets[j];
      if (a.x0 < b.x1 + 0.4 && b.x0 < a.x1 + 0.4 && a.z0 < b.z1 + 0.4 && b.z0 < a.z1 + 0.4) {
        pockets[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1), depth: Math.max(a.depth, b.depth), insts: a.insts.concat(b.insts), conn: a.conn || b.conn };
        pockets.splice(j, 1); again = true; break outer;
      }
    }
  }
  // 凹槽合併後變深：TIM 在凹槽底 → 那幾顆的 TIM 往下（凹槽深度以合併後的為準，熱照工具的計算，只是 3D 的位置）
  pockets.forEach(q => q.insts.forEach(o => { if (o.pk && o.pk.tim && q.depth > o.pk.depth + 1e-6) { const d = q.depth - o.pk.depth; o.timY = [o.timY[0] - d, o.timY[1]]; o.pk.depth = q.depth; } }));
  // 補肉：凹槽底到鰭片側不到 T_MIN（或已經穿出基座）→ 鰭片側局部外凸，讓凹槽底留 T_MIN、四周留 BOSS_WALL；重疊的合成一塊（同 FR1 的 bossesNow）
  const bosses = [];
  pockets.forEach(q => { const h = q.depth - (st.tBase - T_MIN); q.deep = h > 1e-6; if (!q.deep) return;
    bosses.push({ x0: Math.max(0, q.x0 - BOSS_WALL), x1: Math.min(L, q.x1 + BOSS_WALL), z0: Math.max(0, q.z0 - BOSS_WALL), z1: Math.min(W, q.z1 + BOSS_WALL), h, pks: [q], ports: [] }); });
  // I/O 接頭的框（＋肉厚）低過後殼基座的鰭片側 → 端牆那裡一樣補肉（同 FR1）
  ioLayoutOf({ inst, yBase0, yCavR, yRim, yFC1 }).forEach(p => { const h = yBase0 - (p.y - p.fh / 2 - BOSS_WALL); if (h > 0.01)
    bosses.push({ x0: 0, x1: Math.min(L, Math.min(g.Btm, 15) + BOSS_WALL), z0: Math.max(0, p.z - p.fw / 2 - BOSS_WALL), z1: Math.min(W, p.z + p.fw / 2 + BOSS_WALL), h, pks: [], ports: [p] }); });
  for (let again = true; again;) {
    again = false;
    outer: for (let i = 0; i < bosses.length; i++) for (let j = i + 1; j < bosses.length; j++) {
      const a = bosses[i], b = bosses[j];
      if (a.x0 < b.x1 + 0.5 && b.x0 < a.x1 + 0.5 && a.z0 < b.z1 + 0.5 && b.z0 < a.z1 + 0.5) {
        bosses[i] = { x0: Math.min(a.x0, b.x0), x1: Math.max(a.x1, b.x1), z0: Math.min(a.z0, b.z0), z1: Math.max(a.z1, b.z1), h: Math.max(a.h, b.h), pks: a.pks.concat(b.pks), ports: a.ports.concat(b.ports) };
        bosses.splice(j, 1); again = true; break outer;
      }
    }
  }
  // BF IC 分隔牆：長在 BF IC 走的那一面（後殼才有：前蓋在陣列那裡是塑膠窗）
  const bfo = inst.find(o => o.bf), wallOn = !!(pl && pl.wallRect && (!bfo || bfo.sink === 'rear'));
  LAY = { yRF0, yCavR, yBase0, yFC, yFC1, yRim, sinkIn, boards, inst, pl, wall, b2bRect: ov, conn, pipes, clamped, overlaps, tall, cross, scan, src, pockets, bosses,
    wallRect: wallOn && pl.wallRect && yRF0 - 0.3 - yCavR > 0.5 ? pl.wallRect : null, wallOff: !!(pl && pl.wallRect && !wallOn), yTop: Math.max(yFC1 + (d.front.FH || 0), lay.win ? lay.radGap + lay.radT : -Infinity), yBot: yBase0 - (d.rear.FH || 0) };
}


/* ── 建模工具（同 FR1） ── */
/* ── 建模工具 ── */
function mesh(geo, mat, kind) { const m = new THREE.Mesh(geo, mat); m.castShadow = true; m.receiveShadow = true; m.userData.kind = kind || ''; m.userData.mat = mat; return m; }
function box(w, h, d, mat, kind, x, y, z) { const m = mesh(new THREE.BoxGeometry(w, h, d), mat, kind); m.position.set(x, y, z); return m; }
/* 平面圓角矩形（x 為長度、z 為寬度；Shape 的 Y＝−z，再用 rotateX(−π/2) 立起來） */
function rr(path, x0, z0, x1, z1, r) {
  const X0 = x0, X1 = x1, Y0 = -z1, Y1 = -z0;
  path.moveTo(X0 + r, Y0);
  path.lineTo(X1 - r, Y0); path.absarc(X1 - r, Y0 + r, r, -Math.PI / 2, 0, false);
  path.lineTo(X1, Y1 - r); path.absarc(X1 - r, Y1 - r, r, 0, Math.PI / 2, false);
  path.lineTo(X0 + r, Y1); path.absarc(X0 + r, Y1 - r, r, Math.PI / 2, Math.PI, false);
  path.lineTo(X0, Y0 + r); path.absarc(X0 + r, Y0 + r, r, Math.PI, Math.PI * 1.5, false);
  return path;
}
function slab(outer, holes, y0, thick, bevel = 0.8) {   // 擠出：outer=[x0,z0,x1,z1,r] 或點列 [[x,z],…]；holes 同格式；厚度沿 +y
  const sh = Array.isArray(outer[0]) ? ptsShape(outer) : rr(new THREE.Shape(), ...outer);
  (holes || []).forEach(h => sh.holes.push(Array.isArray(h[0]) ? ptsShape(h, true) : rr(new THREE.Path(), ...h)));
  const b = Math.min(bevel, thick / 3);
  const geo = new THREE.ExtrudeGeometry(sh, { depth: Math.max(0.01, thick - 2 * b), bevelEnabled: b > 0, bevelThickness: b, bevelSize: b, bevelOffset: -b, bevelSegments: 2, curveSegments: 8 });
  geo.rotateX(-Math.PI / 2); geo.translate(0, y0 + b, 0);
  return geo;
}
/* 殼邊 R（前蓋頂面、後殼底面的外緣稜邊倒圓角；使用者 2026-12）：不比外殼四角 R 大（圓角要沿著角走）、不超過板厚 − 0.5 */
function edgeR(cornerR, thick) { const e = r3d('edge'); return e > 0.05 ? Math.max(0, Math.min(e, cornerR, thick - 0.5)) : 0; }
/* 一塊板（圓角矩形外形＋孔），外緣在 dir 那一面（+1＝頂面、−1＝底面）倒圓角 re：
   回傳 [主體（全外形，厚 t − re）, 薄層（外形內縮 re，厚 re）, 圓角帶（四分之一圓的剖面沿外形掃一圈，封閉的實體）]；re＝0 → [原本的 slab]。
   三塊互不重疊（剖面的模板緩衝算得對），接起來的外觀＝一塊倒了圓角的板 */
function filletSlab(rect, holes, y0, t, re, dir, bevel) {
  if (!(re > 0.05)) return [slab(rect, holes, y0, t, bevel)];
  const [x0, z0, x1, z1, rc] = rect, shr = [x0 + re, z0 + re, x1 - re, z1 - re, Math.max(0.01, rc - re)];
  const body = dir > 0 ? slab(rect, holes, y0, t - re, 0) : slab(rect, holes, y0 + re, t - re, 0);
  const thin = dir > 0 ? slab(shr, holes, y0 + t - re, re, 0) : slab(shr, holes, y0, re, 0);
  return [body, thin, filletRim(rect, dir > 0 ? y0 + t : y0, re, dir)];
}
function filletRim(rect, yE, re, dir) {
  const [x0, z0, x1, z1, rc] = rect, NC = 10, NA = 8;
  const cs = [[x1 - rc, z0 + rc, -Math.PI / 2], [x1 - rc, z1 - rc, 0], [x0 + rc, z1 - rc, Math.PI / 2], [x0 + rc, z0 + rc, Math.PI]];
  const path = []; cs.forEach(([cx, cz, a0]) => { for (let i = 0; i <= NC; i++) { const a = a0 + i / NC * Math.PI / 2; path.push([cx, cz, Math.cos(a), Math.sin(a)]); } });
  // 剖面（o＝外形往外的距離、h＝離板面的高度，往板內為負）：圓弧 θ 0 → 90°，再經過 (−re, −re) 封起來
  const prof = []; for (let i = 0; i <= NA; i++) { const th = i / NA * Math.PI / 2; prof.push({ o: -re + re * Math.cos(th), h: -re + re * Math.sin(th), arc: true, th }); }
  prof.push({ o: -re, h: -re, arc: false });
  const P = [], N = [], at = (pp, q) => [pp[0] + pp[2] * (rc + q.o), yE + dir * q.h, pp[1] + pp[3] * (rc + q.o)];
  const nor = (pp, q, q2) => {   // 圓弧＝平滑法線；兩條直邊＝平面法線
    if (q.arc && q2.arc) return null;
    if (!q.arc && !q2.arc) return [0, 0, 0];
    return q.arc ? [-pp[2], 0, -pp[3]] : [0, -dir, 0];
  };
  for (let j = 0; j < path.length; j++) {
    const a = path[j], b = path[(j + 1) % path.length];
    for (let i = 0; i < prof.length; i++) {
      const q = prof[i], q2 = prof[(i + 1) % prof.length];
      const v = [at(a, q), at(b, q), at(b, q2), at(a, q2)], fn = nor(a, q, q2);
      const vn = fn ? [fn, fn, fn, fn] : [[a, q], [b, q], [b, q2], [a, q2]].map(([pp, qq]) => [pp[2] * Math.cos(qq.th), dir * Math.sin(qq.th), pp[3] * Math.cos(qq.th)]);
      [[0, 1, 2], [0, 2, 3]].forEach(tr => tr.forEach(k => { P.push(...v[k]); N.push(...vn[k]); }));
    }
  }
  const g = new THREE.BufferGeometry(); g.setAttribute('position', new THREE.Float32BufferAttribute(P, 3));
  // 方向：第一個圓弧三角形的幾何法線要跟圓弧法線同向，不同就整個翻過來；平面那兩條邊的法線照幾何算
  const pa = new THREE.Vector3(P[0], P[1], P[2]), pb = new THREE.Vector3(P[3], P[4], P[5]), pc = new THREE.Vector3(P[6], P[7], P[8]);
  const gn = pb.clone().sub(pa).cross(pc.clone().sub(pa)), want = new THREE.Vector3(N[0], N[1], N[2]);
  if (gn.dot(want) < 0) { for (let i = 0; i < P.length; i += 9) for (let k = 0; k < 3; k++) { const t1 = P[i + 3 + k]; P[i + 3 + k] = P[i + 6 + k]; P[i + 6 + k] = t1; const t2 = N[i + 3 + k]; N[i + 3 + k] = N[i + 6 + k]; N[i + 6 + k] = t2; } g.attributes.position.array.set(P); }
  for (let i = 0; i < P.length; i += 9) {   // 平面那兩條邊：法線＝三角形的幾何法線
    if (N[i] || N[i + 1] || N[i + 2]) continue;
    const A = new THREE.Vector3(P[i], P[i + 1], P[i + 2]), B = new THREE.Vector3(P[i + 3], P[i + 4], P[i + 5]), C = new THREE.Vector3(P[i + 6], P[i + 7], P[i + 8]);
    const n = B.sub(A).cross(C.sub(A)).normalize(); for (let k = 0; k < 3; k++) N.splice(i + k * 3, 3, n.x, n.y, n.z);
  }
  g.setAttribute('normal', new THREE.Float32BufferAttribute(N, 3)); g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array(P.length / 3 * 2), 2));
  return g;
}
/* 把擠出件的三角形依位置分到不同材質群組（例：牆的外側烤漆、內側裸鋁） */
function regroup(geo, classify) {
  const pos = geo.attributes.position, nor = geo.attributes.normal, uv = geo.attributes.uv, buckets = [[], [], []];
  for (let i = 0; i < pos.count; i += 3) {
    const cx = (pos.getX(i) + pos.getX(i + 1) + pos.getX(i + 2)) / 3, cy = (pos.getY(i) + pos.getY(i + 1) + pos.getY(i + 2)) / 3, cz = (pos.getZ(i) + pos.getZ(i + 1) + pos.getZ(i + 2)) / 3;
    buckets[classify(cx, cy, cz, nor.getY(i), nor.getX(i), nor.getZ(i))].push(i);
  }
  const n = pos.count, Pp = new Float32Array(n * 3), Nn = new Float32Array(n * 3), Uu = new Float32Array(n * 2), out = new THREE.BufferGeometry();
  let k = 0;
  buckets.forEach((b, mi) => {
    const st = k;
    b.forEach(i => { for (let j = 0; j < 3; j++) { const s = i + j; Pp.set([pos.getX(s), pos.getY(s), pos.getZ(s)], k * 3); Nn.set([nor.getX(s), nor.getY(s), nor.getZ(s)], k * 3); Uu.set([uv.getX(s), uv.getY(s)], k * 2); k++; } });
    if (k > st) out.addGroup(st, k - st, mi);
  });
  out.setAttribute('position', new THREE.BufferAttribute(Pp, 3)); out.setAttribute('normal', new THREE.BufferAttribute(Nn, 3)); out.setAttribute('uv', new THREE.BufferAttribute(Uu, 2));
  return out;
}
function ptsShape(pts, asPath) {
  let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; });   // (x, z) 的有號面積 × 2：> 0 ＝形狀座標裡順時針
  if ((a > 0) === !!asPath) pts = pts.slice().reverse();
  const s = asPath ? new THREE.Path() : new THREE.Shape(); pts.forEach(([x, z], i) => i ? s.lineTo(x, -z) : s.moveTo(x, -z)); return s;
}
/* 沿封閉曲線的一條帶子（膠條、FIP）：寬 2hw、厚 h，從 y0 往上 */
let parts = {};                                   // 模型樹的顯示／隱藏：key → [物件]
function reg(k, ...objs) { (parts[k] = parts[k] || []).push(...objs); }
const EDGE_R = 6;                                 // 殼體外形的圓角（預設；3D「鰭片」分頁可以改）
/* 3D 的圓角（mm，layout3d_fr2.r＝{ fin, rad, base, edge }；沒填＝預設）：fin＝鰭片兩端（鰭尖那兩個角）、rad＝天線罩四角、base＝外殼四角、edge＝殼邊（前蓋頂面、後殼底面外緣的稜邊）。
   只改 3D 的外形，計算照沒有圓角的鰭片（使用者定義 2026-12：不納入面積減少的計算） */
const R3D_DEF = { fin: 0, rad: 3, base: EDGE_R, edge: 0 };
function r3d(k) { const r = P && P.r, v = r && r[k]; return typeof v === 'number' && isFinite(v) && v >= 0 ? v : R3D_DEF[k]; }
/* 鰭片片數：全寬排得下 nf 片、實際長得出來 nfReal 片（整片落在禁長區域／塑膠窗裡的不畫，跟工具的計算同一個數） */
function finN(q) { return q && q.nfReal != null && q.nfReal !== q.nf ? q.nfReal + ' 片（全寬 ' + q.nf + '）' : (q ? q.nf : 0) + ' 片'; }
function baseR() { const L = P.lay.L, W = P.lay.W; return Math.max(0.5, Math.min(r3d('base'), L / 2 - 0.5, W / 2 - 0.5)); }
/* 剖面輪廓（x、y 平面）→ Shape：外形一律整理成順時針（ExtrudeGeometry 的側面法線才朝外） */
/* 鰭片側面輪廓（x＝長度、y＝高度，y 從 0 到 yTip）：兩端鰭尖那兩個角圓角 r（四分之一圓） */
/* notch＝根部的缺口 [[x0, x1, 從基板算起幾 mm]…]（凹槽伸進補肉的那一段，鰭片從凹槽底往外長） */
function finSideRound(a, b, yTip, r, notch) {
  const sg = yTip < 0 ? -1 : 1, pts = [], N = 8, ns = notch || [], n0 = ns[0], n1 = ns[ns.length - 1];
  if (!(n0 && n0[0] <= a)) pts.push([a, 0]);
  ns.forEach(([x0, x1, s]) => { if (x0 > a) pts.push([x0, 0]); pts.push([Math.max(a, x0), sg * s], [Math.min(b, x1), sg * s]); if (x1 < b) pts.push([x1, 0]); });
  if (!(n1 && n1[1] >= b)) pts.push([b, 0]);
  for (let i = 0; i <= N; i++) { const t = (i / N) * Math.PI / 2; pts.push([b - r + r * Math.cos(t), yTip - sg * r + sg * r * Math.sin(t)]); }
  for (let i = 0; i <= N; i++) { const t = Math.PI / 2 + (i / N) * Math.PI / 2; pts.push([a + r + r * Math.cos(t), yTip - sg * r + sg * r * Math.sin(t)]); }
  return pts;
}
/* 前蓋鰭片的一段取樣點 [[x, h]…]：兩端的鰭尖角圓角 r（照端點的高度削掉，不超過原本的高度） */
function roundRun(run, r) {
  if (!(r > 0.05) || run.length < 2) return run;
  const x0 = run[0][0], x1 = run[run.length - 1][0], rr0 = Math.min(r, run[0][1], (x1 - x0) / 2), rr1 = Math.min(r, run[run.length - 1][1], (x1 - x0) / 2);
  const cap = (x, h) => {
    let y = h;
    if (rr0 > 0.05 && x - x0 < rr0) { const h0 = run[0][1], u = rr0 - (x - x0); y = Math.min(y, h0 - rr0 + Math.sqrt(Math.max(0, rr0 * rr0 - u * u))); }
    if (rr1 > 0.05 && x1 - x < rr1) { const h1 = run[run.length - 1][1], u = rr1 - (x1 - x); y = Math.min(y, h1 - rr1 + Math.sqrt(Math.max(0, rr1 * rr1 - u * u))); }
    return y;
  };
  const xs = new Set(run.map(q => q[0])), N = 8;
  for (let i = 1; i < N; i++) { if (rr0 > 0.05) xs.add(x0 + rr0 * (1 - Math.cos(i / N * Math.PI / 2))); if (rr1 > 0.05) xs.add(x1 - rr1 * (1 - Math.cos(i / N * Math.PI / 2))); }
  const hAt = x => { for (let i = 1; i < run.length; i++) if (x <= run[i][0]) { const p = run[i - 1], q = run[i], t = q[0] > p[0] ? (x - p[0]) / (q[0] - p[0]) : 0; return p[1] + (q[1] - p[1]) * t; } return run[run.length - 1][1]; };
  const out = [];   // 去掉太近的點（幾乎重疊的點會讓擠出件出現面積 0 的三角形 → 法線 NaN、畫出黑點）
  [...xs].sort((a, b) => a - b).forEach(x => { if (out.length && x - out[out.length - 1][0] < 0.05) return; out.push([x, Math.max(0.01, cap(x, hAt(x)))]); });
  if (out[out.length - 1][0] < x1) out[out.length - 1][0] = x1;
  // 拿掉共線的點：三角化（earcut）遇到圓角旁一長串共線的點會切出面積幾乎 0 的細長三角形，鰭尖上看起來是一顆顆黑點
  const keep = [out[0]];
  for (let i = 1; i < out.length - 1; i++) {
    const a = keep[keep.length - 1], b = out[i], c = out[i + 1], t = c[0] > a[0] ? (b[0] - a[0]) / (c[0] - a[0]) : 0;
    if (Math.abs(a[1] + (c[1] - a[1]) * t - b[1]) > 0.005) keep.push(b);
  }
  if (out.length > 1) keep.push(out[out.length - 1]);
  return keep;
}
function shapeXY(pts) { let a = 0; pts.forEach((p, i) => { const q = pts[(i + 1) % pts.length]; a += p[0] * q[1] - q[0] * p[1]; });
  if (a > 0) pts = pts.slice().reverse(); const s = new THREE.Shape(); pts.forEach(([x, y], i) => i ? s.lineTo(x, y) : s.moveTo(x, y)); return s; }
/* 板面貼圖：每一片不同的防焊顏色＋元件外框＋名稱，並寫出「這一面是哪一面、朝哪裡」（使用者回報看不出誰在上誰在下）。
   top＝+y 那一面（朝前蓋）。貼圖座標的畫法同 FR1（上面 v＝1 在 z 最小、下面 v＝1 在 z 最大），從那一面看過去字是正的 */
/* 板面文字：top＝朝前蓋那一面。熱往這一面的板面標「熱往前蓋／後殼」 */
function faceTxt(k, top) {
  const b = LAY && LAY.boards[k], hot = b && (b.dir > 0) === top;
  return (k === 'rf' && top ? '天線面' : top ? '正面' : '背面') + ' · 朝' + (top ? '前蓋' : '後殼') + (hot ? ' · 元件（熱往' + (top ? '前蓋' : '後殼') + '）' : '');
}
function boardTexture(k, top) {
  const bd = LAY.boards[k], r = bd.r, Lb = r.x1 - r.x0, Wb = r.z1 - r.z0, s = Math.min(5, 2400 / Math.max(Lb, Wb));
  const c = document.createElement('canvas'); c.width = Math.max(8, Math.round(Lb * s)); c.height = Math.max(8, Math.round(Wb * s));
  const x = c.getContext('2d'), px = (mx, mz) => [(mx - r.x0) * s, top ? (mz - r.z0) * s : (r.z1 - mz) * s];
  x.fillStyle = BOARD_COL[k]; x.fillRect(0, 0, c.width, c.height);
  let seed = (top ? 11 : 29) + k.length * 7; const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
  x.fillStyle = 'rgba(190,215,190,0.12)';
  for (let i = 0; i < Lb * Wb / 40; i++) { x.beginPath(); x.arc(rnd() * c.width, rnd() * c.height, 0.45 * s, 0, 6.3); x.fill(); }
  const ink = 'rgba(238,244,238,0.94)';
  x.strokeStyle = ink; x.fillStyle = ink; x.lineWidth = Math.max(1, 0.3 * s);
  const label = (text, mx, mz, size, bold) => { const [a, b] = px(mx, mz); x.font = (bold ? '700 ' : '600 ') + Math.round(size * s) + 'px "IBM Plex Mono","Noto Sans TC",monospace'; x.textBaseline = 'middle'; x.fillText(text, a, b); };
  if (k === 'rf' && top) {                           // 天線陣列外框（金色）
    const a = P.lay.arr, [ax, az] = px(a.x0, top ? a.z0 : a.z1);
    x.save(); x.strokeStyle = '#d2ad52'; x.lineWidth = Math.max(1.5, 0.5 * s); x.strokeRect(ax, az, (a.x1 - a.x0) * s, (a.z1 - a.z0) * s); x.restore();
    const pl = LAY.pl; label('天線陣列' + (pl ? ' ' + pl.elemRows + ' × ' + pl.elemCols : ''), a.x0 + 2, a.z0 - 4 < r.z0 ? a.z1 + 4 : a.z0 - 4, 3, true);
  }
  const onFace = LAY.inst.filter(o => o.part === k && (o.away > 0) === top);
  onFace.forEach(o => { const [cx, cz] = px(o.x, o.z), w = (o.bL + 1.6) * s, h = (o.bW + 1.6) * s;
    x.strokeRect(cx - w / 2, cz - h / 2, w, h); x.beginPath(); x.arc(cx + w / 2 - 1.2 * s, cz - h / 2 + 1.2 * s, 0.5 * s, 0, 6.3); x.fill(); });
  x.save(); x.strokeStyle = '#d2ad52'; x.lineWidth = Math.max(1.5, 0.5 * s);   // 另一面元件的導熱路徑（Via 鍍金區、銅塊）在朝散熱器那一面
  LAY.inst.filter(o => o.part === k && o.side === 'far' && (o.dir > 0) === top).forEach(o => { const [cx, cz] = px(o.x, o.z), w = (o.fx + 0.6) * s, h = (o.fz + 0.6) * s; x.beginPath(); x.roundRect(cx - w / 2, cz - h / 2, w, h, 1.2 * s); x.stroke(); });
  x.restore();
  const short = n => n.length > 18 ? n.slice(0, 17) + '…' : n;
  [...new Set(onFace.map(o => o.row))].forEach(rw => {
    const list = onFace.filter(o => o.row === rw), o = list.reduce((a, b) => (a.x > b.x ? a : b));
    label(short(rw.name) + (rw.qty > 1 ? ' ×' + rw.qty : ''), o.x - o.bL / 2, o.z + (top ? -1 : 1) * (o.bW / 2 + 2.2), 2.4);
  });
  const tt = PART_NAME[k] + ' · ' + faceTxt(k, top), fs = Math.max(3, Math.min(7, Wb / 12));
  label(tt, r.x0 + 3, top ? r.z0 + fs * 0.9 : r.z1 - fs * 0.9, fs, true);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  return t;
}
function boardUV(geo, r) {
  const pos = geo.attributes.position, uv = geo.attributes.uv, L = r.x1 - r.x0, W = r.z1 - r.z0;
  geo.groups.forEach(gr => { if (gr.materialIndex > 1) return;
    for (let i = gr.start; i < gr.start + gr.count; i++) { const x = pos.getX(i), z = pos.getZ(i); uv.setXY(i, (x - r.x0) / L, gr.materialIndex === 0 ? 1 - (z - r.z0) / W : (z - r.z0) / W); } });
  uv.needsUpdate = true;
}
/* 元件本體：從板面（o.y0）往 o.away 的方向長出去（同 FR1 buildBody，換成 FR2 的板面與方向） */
function buildBody(c, o) {
  const s = o.away, y0 = o.y0, ghost = o.body.h == null, h = ghost ? GHOST_H : o.body.h, bl = o.body.L, bw = o.body.W;
  const Y = d => y0 + s * d;
  const add = (m, kind = 'comp') => { m.userData.kind = kind; m.userData.inst = o; if (kind === 'comp') m.userData.sec = 'comp' + o.part; c.add(m); return m; };
  const bx = (w, hh, d, mat, x, dy, z, kind) => add(box(w, hh, d, mat, 'comp', x, Y(dy + hh / 2), z), kind);
  if (o.side === 'far') {                          // 導熱路徑在板子朝散熱器那一面：Via＝鍍金方塊、銅塊＝底板＋凸台（穿過板子）
    const bd = o.bd, sy = o.ySink, sd = o.dir;
    if (o.ct.kind === 'coin') {
      const ct = Math.max(0.1, P.g.Coin_T || 2.5);
      const pl = add(mesh(new RoundedBoxGeometry(o.rot ? o.fz : o.fx, ct, o.rot ? o.fx : o.fz, 2, Math.min(0.8, ct / 3)), MAT.copper, 'comp'), 'path'); pl.position.set(0, sy + sd * ct / 2, 0); pl.userData.sec = 'pcb' + o.part;
      const ped = add(box(bl, bd.t + 0.02, bw, MAT.copper, 'comp', 0, (bd.y0 + bd.y1) / 2, 0), 'path'); ped.userData.sec = 'pcb' + o.part;
    } else if (o.ct.kind === 'via') { const m = add(box(o.rot ? o.fz : o.fx, 0.15, o.rot ? o.fx : o.fz, MAT.gold, 'comp', 0, sy + sd * 0.075, 0), 'path'); m.castShadow = false; }
  }
  if (ghost) {
    const m = bx(bl, h, bw, MAT.ghost, 0, 0, 0, 'ghost'); m.castShadow = false;
    const e = new THREE.LineSegments(new THREE.EdgesGeometry(m.geometry), EDGE_MAT); e.position.copy(m.position); c.add(e);
    return;
  }
  switch (o.role) {
    case 'bfic': {                                  // 覆晶 BGA：基板＋金屬蓋（朝散熱器）
      const sub = Math.min(0.8, h * 0.35);
      bx(bl, sub, bw, MAT.substrate, 0, 0, 0);
      bx(bl * 0.86, h - sub, bw * 0.86, MAT.bfLid, 0, sub, 0);
      break;
    }
    case 'fpga': { const sub = Math.min(1.2, h * 0.35); bx(bl, sub, bw, MAT.substrate, 0, 0, 0); bx(bl * 0.84, h - sub, bw * 0.84, MAT.alMach, 0, sub, 0); break; }
    case 'pmod': { const pl = Math.min(1.6, h * 0.2); bx(bl, h - pl, bw, MAT.moldLite, 0, 0, 0); bx(bl - 0.8, pl, bw - 0.8, MAT.alMach, 0, h - pl, 0); break; }
    case 'sfp': { bx(bl, h, bw, MAT.steel, 0, 0, 0); bx(0.4, h * 0.72, bw * 0.82, MAT.hole, -bl / 2 - 0.2, h * 0.14, 0); break; }
    case 'pa': { bx(bl, h, bw, MAT.moldLite, 0, 0, 0); bx(bl * 0.7, 0.2, bw * 0.7, MAT.ptfe, 0, h, 0); [-1, 1].forEach(k => bx(5, 0.25, bw * 0.7, MAT.gold, k * (bl / 2 + 2.5), 0.1, 0)); break; }
    case 'circ': {
      const rad = Math.min(bl, bw) / 2, cy = add(mesh(new THREE.CylinderGeometry(rad, rad, h, 40), MAT.metal, 'comp')); cy.position.set(0, Y(h / 2), 0);
      const tp = add(mesh(new THREE.CylinderGeometry(rad * 0.62, rad * 0.62, 0.3, 32), MAT.steel, 'comp')); tp.position.set(0, Y(h + 0.15), 0);
      break;
    }
    default: { const m = add(mesh(new RoundedBoxGeometry(bl, h, bw, 2, Math.min(0.35, h / 3)), MAT.mold, 'comp')); m.position.set(0, Y(h / 2), 0); }
  }
}
/* 一片板子（板＋兩面貼圖＋元件；RF 板加天線單元、Digital 板加板對板連接器） */
function buildBoard(k) {
  const bd = LAY.boards[k], grp = new THREE.Group(); grp.name = k;
  if (!bd) return grp;                               // 合板：沒有 PWR 板 → 空的部件
  const r = bd.r;
  const mT = new THREE.MeshPhysicalMaterial({ map: boardTexture(k, true), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  const mB = new THREE.MeshPhysicalMaterial({ map: boardTexture(k, false), roughness: 0.42, clearcoat: 0.35, clearcoatRoughness: 0.35 });
  mT.userData.own = mB.userData.own = true;        // 這次建模專屬 → 重建時由 disposeTree 連貼圖一起釋放
  const geo = regroup(slab([r.x0, r.z0, r.x1, r.z1, 1.5], [], bd.y0, bd.t, 0.12), (x, y, z, ny) => ny > 0.9 ? 0 : ny < -0.9 ? 1 : 2);
  boardUV(geo, r);
  const bm = [mT, mB, MAT.fr4], board = mesh(geo, bm, 'pcb'); board.userData.mat = bm; board.userData.sec = 'pcb' + k; grp.add(board); reg(k + 'b', board);
  // 鎖附孔（四角，示意）
  [[r.x0 + 4, r.z0 + 4], [r.x1 - 4, r.z0 + 4], [r.x0 + 4, r.z1 - 4], [r.x1 - 4, r.z1 - 4]].forEach(([x, z]) => {
    [bd.y1 + 0.075, bd.y0 - 0.075].forEach(y => { const pad = mesh(new THREE.CylinderGeometry(2.6, 2.6, 0.15, 24), MAT.gold, 'deco'); pad.position.set(x, y, z); grp.add(pad); });
    const h = mesh(new THREE.CylinderGeometry(1.3, 1.3, bd.t + 0.4, 16), MAT.hole, 'hole'); h.position.set(x, (bd.y0 + bd.y1) / 2, z); grp.add(h);
  });
  LAY.inst.filter(o => o.part === k).forEach(o => {
    const c = new THREE.Group(); c.position.set(o.x, 0, o.z); c.rotation.y = o.rot ? Math.PI / 2 : 0;
    c.userData.inst = o; c.userData.kind = 'compGrp'; c.userData.selKey = 'c:' + o.key;
    buildBody(c, o); grp.add(c); reg(o.bf ? 'bf' : 'comp', c);
  });
  if (k === 'rf' && LAY.pl && LAY.pl.elemRows * LAY.pl.elemCols <= 16384) {   // 天線單元（RF 板正面）：照 BF IC 排法的單元間距
    const pl = LAY.pl, a = P.lay.arr, sz = 0.42 * Math.min(pl.px, pl.pz), cnt = pl.elemRows * pl.elemCols;
    const ox = ((a.x1 - a.x0) - pl.elemRows * pl.px) / 2, oz = ((a.z1 - a.z0) - pl.elemCols * pl.pz) / 2;   // 天線陣列跟著 BF IC 時，單元格外面還有一圈板邊
    const im = new THREE.InstancedMesh(new THREE.BoxGeometry(sz, 0.05, sz), MAT.gold, cnt), m4 = new THREE.Matrix4();
    let n = 0; for (let i = 0; i < pl.elemRows; i++) for (let j = 0; j < pl.elemCols; j++) { m4.makeTranslation(a.x0 + ox + (i + 0.5) * pl.px, 0.03, a.z0 + oz + (j + 0.5) * pl.pz); im.setMatrixAt(n++, m4); }
    im.userData.kind = 'ant'; im.userData.mat = MAT.gold; im.userData.what = 'ant'; im.castShadow = false; im.receiveShadow = true; grp.add(im); reg('ant', im);
  }
  if (k === 'dg' && LAY.conn) {                      // 板對板連接器（RF ↔ Digital）
    const q = LAY.conn, yb = q.y1 - q.y0, m = mesh(new RoundedBoxGeometry(q.x1 - q.x0, yb, q.z1 - q.z0, 2, Math.min(0.5, yb / 4)), MAT.moldLite, 'b2b');
    m.position.set((q.x0 + q.x1) / 2, (q.y0 + q.y1) / 2, (q.z0 + q.z1) / 2);   // RF 背面 → Digital 正面
    m.userData.what = 'b2b'; m.userData.sec = 'pcbdg'; grp.add(m); reg('b2b', m);
  }
  return grp;
}
/* TIM（凸台頂面與元件／板子之間）：掛在散熱器那一個部件（拆開時留在凸台上，同 FR1 留在凹槽底） */
function hasTim(o) { return o.tim > 0 && !o.tall && (o.row.tim === 'Putty' || o.row.tim === 'Pad' || o.row.tim === 'Grease'); }
function timMesh(o) {
  if (!hasTim(o)) return null;
  const th = Math.max(0.12, o.tim), k = o.row.tim === 'Putty' ? 0.9 : 0.98, lx = o.fx * k, lz = o.fz * k;
  const geo = o.row.tim === 'Putty' ? new RoundedBoxGeometry(lx, th, lz, 2, Math.min(th / 2.1, 0.8, lx / 4, lz / 4)) : new THREE.BoxGeometry(lx, th, lz);
  const m = mesh(geo, o.row.tim === 'Putty' ? MAT.putty : o.row.tim === 'Pad' ? MAT.padTim : MAT.grease, 'tim');
  m.position.set(o.x, (o.timY[0] + o.timY[1]) / 2, o.z); m.userData.inst = o; m.userData.what = 'tim';
  return m;
}
/* 凸台（殼體內面 → TIM）：四周比接觸面大 1 mm；高度不到 0.2 mm 就不畫（TIM 直接貼殼體） */
function pedMesh(o) {
  if (o.tall || !(o.pedH > 0.2)) return null;
  const lx = o.fx + 2, lz = o.fz + 2;
  const geo = new RoundedBoxGeometry(lx, o.pedH, lz, 2, Math.min(1, o.pedH / 3, lx / 4, lz / 4)), sg = o.sink === 'rear' ? 1 : -1;
  geo.translate(o.x, LAY.sinkIn[o.sink] + sg * o.pedH / 2, o.z);
  const m = mesh(paintX(geo, o.sink), MAT.alRaw, 'ped'); m.userData.therm = 'x'; m.userData.sec = o.sink === 'rear' ? 'alR' : 'alF'; m.userData.ped = o; m.userData.what = 'ped';
  return m;
}
/* 鰭片的溫度：每個頂點照 x（基板溫度）與離基板的距離 s（1D 鰭片方程式） */
function paintFin(geo, k, sOf) { const pos = geo.attributes.position, tv = new Float32Array(pos.count), sw = new Float32Array(pos.count);
  for (let i = 0; i < pos.count; i++) { const q = sOf(pos.getY(i)); tv[i] = finT(k, pos.getX(i), q); sw[i] = finDec(k, q); } geo.userData.tv = tv; geo.userData.spw = sw; geo.userData.sinkK = k; return thermAttr(geo); }
/* I/O 端子（示意，依參考照片）。全部是 (group, yc, zc)：在 x=0 的端面往 −x 長出來 */
function cylX(r1, r2, h, seg, mat, x, yc, zc) { const m = mesh(new THREE.CylinderGeometry(r1, r2, h, seg), mat, 'deco'); m.rotation.z = Math.PI / 2; m.position.set(x, yc, zc); return m; }
function buildSFPPort(group, yc, zc, ch = 9.8) {  // SFP 光口：白色凸台＋金屬籠＋黑色開口（開口高＝SFP 籠高）
  const a = mesh(new RoundedBoxGeometry(5, ch + 4, 19, 3, 1.6), MAT.powder, 'deco'); a.position.set(-2.4, yc, zc);
  group.add(a, box(0.6, ch + 1.6, 15, MAT.steel, 'deco', -5.05, yc, zc), box(0.4, ch - 0.2, 13, MAT.hole, 'deco', -5.3, yc, zc));
}
function buildRJ45(group, yc, zc) {            // 防水 RJ45：圓形螺紋座＋方形插孔
  group.add(cylX(9.5, 10.5, 5, 48, MAT.powder, -2.5, yc, zc), cylX(7.8, 7.8, 4, 48, MAT.plastic, -6.5, yc, zc), box(0.5, 7, 8.5, MAT.hole, 'deco', -8.6, yc, zc));
}
function buildPower(group, yc, zc) {           // 電源口：跟 SFP 光口同一類外觀（白色凸台＋金屬框＋黑色開口）
  buildSFPPort(group, yc, zc, IO_FH.pwr - 4);
}
function buildAISG(group, yc, zc) {            // AISG（圓形 8 pin）：座＋六角螺帽＋本體＋黑色插面
  group.add(cylX(10, 10.5, 3, 48, MAT.powder, -1.5, yc, zc), cylX(9, 9, 4.5, 6, MAT.metal, -5.2, yc, zc), cylX(6.6, 6.6, 8, 40, MAT.metal, -10.5, yc, zc),
            cylX(5, 5, 0.4, 32, MAT.plastic, -14.6, yc, zc));
}
function buildDebug(group, yc, zc) {           // Debug port：金屬框＋黑色開口
  const fr = mesh(new RoundedBoxGeometry(2, 14, 28, 2, 1.2), MAT.steel, 'deco'); fr.position.set(-1, yc, zc);
  group.add(fr, box(0.4, 9.5, 23, MAT.hole, 'deco', -2.1, yc, zc));
}
function buildSignal(group, yc, zc) {          // Signal：小圓孔＋金屬圈（像信號燈）
  group.add(cylX(2.4, 2.4, 0.5, 24, MAT.hole, -0.25, yc, zc), cylX(3.4, 3.4, 0.8, 24, MAT.steel, -0.1, yc, zc));
}
function buildGnd(group, yc, zc) {             // 接地：墊片＋螺柱＋螺帽
  const pad = mesh(new RoundedBoxGeometry(2, 12, 12, 2, 1), MAT.metal, 'deco'); pad.position.set(-1, yc, zc);
  group.add(pad, cylX(2.5, 2.5, 10, 20, MAT.steel, -6.5, yc, zc), cylX(4.2, 4.2, 3, 6, MAT.metal, -4.5, yc, zc));
}
const PORT_BUILD = { sfp: buildSFPPort, rj45: buildRJ45, pwr: buildPower, aisg: buildAISG, dbg: buildDebug, sig: buildSignal, gnd: buildGnd };
function buildIO() {
  const io = new THREE.Group(); io.name = 'io';
  ioLayout().forEach(p => {
    const pg = new THREE.Group(); pg.userData = { selKey: 'io:' + p.it.id, port: p };
    (PORT_BUILD[p.it.type] || buildDebug)(pg, p.y, p.z, p.ch || undefined);
    const el = document.createElement('div'); el.className = 'ptag'; el.textContent = ioLabel(p.i);
    const t = new CSS2DObject(el); t.position.set(-18, p.y + p.fh / 2 + 6, p.z); t.userData.portTag = true; pg.add(t);
    io.add(pg);
  });
  return io;
}
/* 補肉（後殼鰭片側的局部外凸，同 FR1）：凹槽底以下＝實心、以上挖凹槽、比較淺的凹槽塞回一塊當底。
   往上跟基座重疊 0.2 mm（接縫不會透出細白點）；靠近殼邊圓角（eR）時多接 eR，才不會跟圓角之間懸空 */
function buildBosses(grp, eR) {
  const L = P.lay.L, W = P.lay.W, { yBase0, yCavR } = LAY;
  (LAY.bosses || []).forEach(b => {
    const near = eR > 0.05 && Math.min(b.x0, b.z0, L - b.x1, W - b.z1) < eR, yT = yBase0 + (near ? Math.max(eR, 0.2) : 0.2), yB = yBase0 - b.h;
    const pk = b.pks.map(q => ({ q, y: yCavR - q.depth })).filter(k => k.y < yT - 0.02), yF = Math.min(yT, ...pk.map(k => k.y)), rect = [b.x0, b.z0, b.x1, b.z1, 1], hole = q => [q.x0, q.z0, q.x1, q.z1, 0.4];
    const outer = (x, z) => x < b.x0 + 1.05 || x > b.x1 - 1.05 || z < b.z0 + 1.05 || z > b.z1 - 1.05;
    const add = (g, mats, cls) => { const m = mesh(paintX(regroup(g, cls), 'rear'), mats, 'shell'); m.userData.therm = 'x'; m.userData.sec = 'alR'; m.userData.what = 'rboss'; m.userData.boss = b; grp.add(m); reg('rear', m); };
    const M = [MAT.powder, MAT.alRaw, MAT.alMach];
    add(slab(rect, [], yB, yF - yB, 0), M, (x, y, z, ny) => ny > 0.9 && pk.length ? 2 : 0);
    if (yT - yF > 0.01) add(slab(rect, pk.map(k => hole(k.q)), yF, yT - yF, 0), M, (x, y, z, ny) => Math.abs(ny) > 0.1 || outer(x, z) ? 0 : 2);
    pk.forEach(k => { if (k.y - yF > 0.01) add(slab(hole(k.q), [], yF, k.y - yF, 0), M, () => 2); });
  });
}
function bossNames(b) { return [...new Set(b.pks.flatMap(q => q.insts.map(o => o.row.name).concat(q.conn ? ['板對板連接器'] : [])).concat(b.ports.map(p => ioLabel(p.i) + ' 接頭')))]; }
/* 補肉一句話：誰、外凸多少；免外凸要把「PCB離下蓋內壁高」加到多少（每加高 1 mm 凹槽淺 1 mm） */
function bossTxt() { return LAY.bosses.map(b => bossNames(b).join('＋') + ' 外凸 ' + f1(b.h) + ' mm').join('；'); }
function bossFree(h) { return '要完全不外凸：「PCB離下蓋內壁高」至少 ' + f1(P.stack.baseH + h) + ' mm'; }
/* ── 後殼：基板（鰭片側烤漆、腔體側壓鑄面）＋外框牆（到前蓋）＋鰭片＋凸台＋BF IC 分隔牆＋熱管 ── */
function buildRear() {
  const grp = new THREE.Group(); grp.name = 'rear';
  const L = P.lay.L, W = P.lay.W, w = LAY.wall, { yBase0, yCavR, yRim } = LAY;
  const bR = baseR();
  // 基座凹槽（板子貼基座時，背面的元件／TIM／連接器讓開）：下層實心基板到「最深的凹槽底」，上層（外框牆裡面那一圈、厚＝最深的凹槽）挖穿凹槽、比較淺的凹槽塞回一塊當底
  // 太深的凹槽（q.deep：基座剩不到 T_MIN）：兩層都挖穿，底由鰭片側的補肉接住（buildBosses）；還沒穿出基座的，在基座裡塞回一塊當底
  const PK = LAY.pockets || [], DP = PK.filter(q => q.deep), SH = PK.filter(q => !q.deep), D = SH.length ? Math.max(...SH.map(q => q.depth)) : 0, yLow = yCavR - D;
  const hole = q => [q.x0, q.z0, q.x1, q.z1, 0.4], inPk = (x, z) => DP.some(q => x > q.x0 - 0.05 && x < q.x1 + 0.05 && z > q.z0 - 0.05 && z < q.z1 + 0.05);
  const eR = Math.min(edgeR(bR, yLow - yBase0), ...DP.map(q => Math.min(q.x0, q.z0, L - q.x1, W - q.z1) - 0.3));   // 殼邊圓角不切到挖穿的凹槽
  filletSlab([0, 0, L, W, bR], DP.map(hole), yBase0, yLow - yBase0, eR, -1, DP.length ? 0 : 0.8).forEach((g, i) => {
    const m = i === 2 ? mesh(paintX(g, 'rear'), MAT.powder, 'shell')
      : mesh(paintX(regroup(g, (x, y, z, ny) => ny > 0.9 ? 1 : Math.abs(ny) < 0.1 && inPk(x, z) ? 2 : 0), 'rear'), [MAT.powder, MAT.alRaw, MAT.alMach], 'shell');
    m.userData.therm = 'x'; m.userData.sec = 'alR'; m.userData.what = i === 2 ? 'redge' : 'rbase'; grp.add(m); reg('rear', m);
  });
  // 外框牆的內外側照法線分（朝外殼中心＝內側裸鋁、朝外＝烤漆）。⚠ 原本看位置（離外緣 w 以內＝外側）：外殼四角 R 大（> 約 10）時，
  // 外側圓角的中段會落進「內側」的範圍 → 那一段塗成裸鋁，看起來一塊深灰（使用者回報 2026-12）
  if (D > 0) {
    const inner = [w, w, L - w, W - w, Math.max(0.5, bR - w)];
    const up = mesh(paintX(regroup(slab(inner, PK.map(hole), yLow, D, 0), (x, y, z, ny) => ny > 0.9 ? 1 : ny < -0.9 ? 0 : 2), 'rear'), [MAT.powder, MAT.alRaw, MAT.alMach], 'shell');
    up.userData.therm = 'x'; up.userData.sec = 'alR'; up.userData.what = 'rbase'; grp.add(up); reg('rear', up);
  }
  PK.forEach(q => { const y0 = q.deep ? yBase0 : yLow, t = yCavR - q.depth - y0; if (!(t > 0.01)) return;   // 塞回的底
    const m = mesh(paintX(slab(hole(q), [], y0, t, 0), 'rear'), MAT.alMach, 'shell');
    m.userData.therm = 'x'; m.userData.sec = 'alR'; m.userData.what = 'pocket'; m.userData.pocket = q; grp.add(m); reg('rear', m); });
  buildBosses(grp, eR);
  // 外框牆：基座 → 後殼開口（後腔深度；前蓋的裙邊從開口接到前蓋內面，在前蓋那一件）
  const fr = mesh(paintX(regroup(slab([0, 0, L, W, bR], [[w, w, L - w, W - w, Math.max(0.5, bR - w)]], yLow, yRim - yLow, 0.6),
    (x, y, z, ny, nx, nz) => Math.abs(ny) > 0.9 ? 2 : ((x - L / 2) * nx + (z - W / 2) * nz) < 0 ? 1 : 0), 'rear'), [MAT.powder, MAT.alRaw, MAT.alMach], 'shell');
  fr.userData.therm = 'x'; fr.userData.sec = 'alR'; fr.userData.what = 'frame'; grp.add(fr); reg('rear', fr);
  // 基準 0（後殼基座內面）：沿外框牆內緣一圈琥珀色虛線，跟「標籤」一起顯示（爆炸／透視時）；只是標示：點不到、不投影、不進 AO
  const dw = w + 1.5, dl = new THREE.LineLoop(new THREE.BufferGeometry().setFromPoints([V(dw, 0, dw), V(L - dw, 0, dw), V(L - dw, 0, W - dw), V(dw, 0, W - dw)]),
    new THREE.LineDashedMaterial({ color: 0xd99a1e, dashSize: 6, gapSize: 4 }));
  dl.computeLineDistances(); dl.position.y = yCavR + 0.08; dl.raycast = () => {}; dl.userData.noCenter = true; dl.userData.aoSkip = true; dl.userData.datum = true; grp.add(dl); DATUM = dl;
  const R = P.rear, tTip = R.fin_t, gap = R.gap, st = P.stack;
  if (R.nf > 0 && R.FH > 0) {
    const tRoot = R.isDC && R.T_root > tTip ? R.T_root : tTip;
    const zs = window.Fr2Calc.finCenters(W, R.nf, tRoot, R.isDC ? (tTip + gap - tRoot) : gap);
    // 禁長區域（I/O 處、手把、對鎖結構；計算也扣掉）：座標是從後殼鰭片那一面（背面）看 → 左右跟模型的 z 相反
    const koR = (R.ko && R.ko.length ? window.Fr2Calc.koRects(R.ko, L, W) : []).map(q => ({ x0: q.x0, x1: q.x1, z0: W - q.z1, z1: W - q.z0 }));
    const segs = zs.map(z => koR.length ? window.Fr2Calc.koKeep(koR, 0, L, z) : [[0, L]]);
    const fR = r3d('fin');
    // 鰭片一律從基座完整長到鰭尖，補肉疊在上面（同 FR1，跟鰭片干涉就呈現干涉）；只有凹槽穿出基座、伸進補肉的那一段從凹槽底往外長（從腔體看進凹槽才不會看到鰭片）
    const dug = (LAY.pockets || []).filter(q => q.depth > st.tBase + 0.02).map(q => ({ q, s: Math.min(q.depth - st.tBase + 0.3, R.FH - 1) })).filter(k => k.s > 0);
    const NC = 0.3;   // 缺口比凹槽多 0.3 mm（藏在補肉的肉厚裡）：鰭片的切口不跟凹槽壁共面（會閃出白色破面）
    const notchOf = (z, a, b) => dug.filter(({ q }) => z + tRoot / 2 > q.z0 - NC && z - tRoot / 2 < q.z1 + NC && q.x0 - NC < b && q.x1 + NC > a).map(({ q, s }) => [Math.max(a, q.x0 - NC), Math.min(b, q.x1 + NC), s]).sort((u, v) => u[0] - v[0]);
    const finGeo = (a, b, ns = []) => {
      const sEnd = Math.max(0, ...ns.filter(n => n[0] <= a || n[1] >= b).map(n => n[2])), r = Math.min(fR, R.FH - sEnd - 0.01, (b - a) / 2 - 0.01);
      if (!(r > 0.05)) {
        const cut = []; let x = a; ns.forEach(([x0, x1, s]) => { if (x0 > x) cut.push([x, x0, 0]); cut.push([x0, x1, s]); x = x1; }); if (x < b) cut.push([x, b, 0]);
        const gs = cut.filter(([u, v]) => v - u > 0.01).map(([u, v, s]) => { const w0 = tRoot - (tRoot - tTip) * s / R.FH;
          const g = new THREE.ExtrudeGeometry(shapeXY([[-w0 / 2, -s], [w0 / 2, -s], [tTip / 2, -R.FH], [-tTip / 2, -R.FH]]), { depth: v - u, bevelEnabled: false }); g.rotateY(Math.PI / 2); if (u) g.translate(u, 0, 0); return g; });
        const g = gs.length > 1 ? mergeGeometries(gs) : gs[0]; if (gs.length > 1) gs.forEach(q => q.dispose());
        return paintFin(g, 'rear', y => -y); }
      const tAvg = (tRoot + tTip) / 2, g = new THREE.ExtrudeGeometry(shapeXY(finSideRound(a, b, -R.FH, r, ns)), { depth: tAvg, bevelEnabled: false, curveSegments: 8 });
      g.translate(0, 0, -tAvg / 2); return paintFin(g, 'rear', y => -y);
    };
    const whole = sg => sg.length === 1 && sg[0][0] <= 0 && sg[0][1] >= L;
    const asIs = (z, i) => whole(segs[i]) && !notchOf(z, 0, L).length, plain = zs.filter(asIs);
    if (plain.length) {
      const im = new THREE.InstancedMesh(finGeo(0, L), MAT.powderFin, plain.length), m4 = new THREE.Matrix4();
      plain.forEach((z, i) => { m4.makeTranslation(0, yBase0, z); im.setMatrixAt(i, m4); });
      im.castShadow = true; im.receiveShadow = true; im.userData.kind = 'fin'; im.userData.mat = MAT.powderFin; im.userData.sec = 'alR'; im.userData.what = 'rfin';
      grp.add(im); reg('rfin', im);
    }
    const cutG = [];
    zs.forEach((z, i) => { if (asIs(z, i)) return; segs[i].filter(([a, b]) => b - a >= 0.5).forEach(([a, b]) => { const g = finGeo(a, b, notchOf(z, a, b)); g.translate(0, yBase0, z); cutG.push(g); }); });
    if (cutG.length) {
      const g = mergeGeometries(cutG); cutG.forEach(q => q.dispose());
      const m = mesh(g, MAT.powderFin, 'fin'); m.castShadow = m.receiveShadow = true; m.userData.sec = 'alR'; m.userData.what = 'rfin'; grp.add(m); reg('rfin', m);
    }
    LAY.rearZs = zs; LAY.rearKo = koR;
  }
  if (LAY.wallRect) {                                 // BF IC 兩組（左右或上下各半）之間的 HSK 分隔牆（從後殼內面長到 RF 板背面前 0.3 mm）
    const q = LAY.wallRect, geo = new RoundedBoxGeometry(q.x1 - q.x0, LAY.yRF0 - 0.3 - yCavR, q.z1 - q.z0, 2, Math.min(0.6, Math.min(q.x1 - q.x0, q.z1 - q.z0) / 4));
    geo.translate((q.x0 + q.x1) / 2, (yCavR + LAY.yRF0 - 0.3) / 2, (q.z0 + q.z1) / 2);
    const m = mesh(paintX(geo, 'rear'), MAT.alRaw, 'ped'); m.userData.therm = 'x'; m.userData.sec = 'alR'; m.userData.what = 'wallbf'; grp.add(m); reg('wallbf', m);
  }
  LAY.inst.filter(o => o.sink === 'rear').forEach(o => { const p = pedMesh(o), t = timMesh(o); if (p) { grp.add(p); reg('ped', p); } if (t) { grp.add(t); reg('ped', t); } });
  const io = buildIO(); grp.add(io); grp.userData.io = io; if (io.children.length) reg('io', ...io.children);   // 數位 I/O：在 I/O 端的端面上
  return grp;
}
/* ── 天線掃描範圍（使用者的步驟 1–3，2026-12）：① 天線禁置區＝天線陣列的方框直直往上（橘色虛線）；
   ② 水平掃描、③ 垂直掃描都以每一組 H／V 極化的中心為軸心，往兩側 ±(掃描角＋餘裕)（藍色半透明；使用者確認 2026-12）。
   跟計算同一組掃描軸心（P.lay.scanX／scanZ、tanAz／tanEl：Fr2Calc.layout）。只是示意：半透明、不寫深度（看得到後面的機台）、點不到、
   不算進外框／對焦／陰影（掛在 rru、不是部件）；工具列「掃描角」開關（不存檔）；拆機攤開、整組翻轉時不畫；報告與 PDF 的 3D 圖不畫 ── */
let SCAN = null;
const SCAN_COL = 0x2f8fe0, SCAN_BOX = 0xd99a1e;
function scanVis() {   // CSS2D 的標籤不看上層的 visible → 標籤自己也要設（標籤鈕關掉時也收）
  if (!SCAN) return; const on = !!state.scan && state.st !== 'flat' && !state.pflip; SCAN.visible = on;
  SCAN.children.forEach(o => { if (o.userData.scanTag) o.visible = on && state.lbl; });
}
function buildScan() {
  const g = new THREE.Group(); g.name = 'scan'; g.userData.noCenter = true; g.userData.scan = true;
  const lay = P.lay, a = lay && lay.arr; if (!a || !Array.isArray(lay.scanX) || !Array.isArray(lay.scanZ)) return g;
  const yS = Math.max(LAY.yTop, LAY.yFC1 + (P.front.FH || 0)) + Math.max(25, 0.12 * Math.max(lay.L, lay.W));
  const tz = lay.tanAz > 0 ? lay.tanAz : 0, tx = lay.tanEl > 0 ? lay.tanEl : 0, deg = t => Math.round(Math.atan(t) * 1800 / Math.PI) / 10;
  const quads = [];
  if (tz > 0) lay.scanZ.forEach(zc => [-1, 1].forEach(s => quads.push([[a.x0, 0, zc], [a.x1, 0, zc], [a.x1, yS, zc + s * yS * tz], [a.x0, yS, zc + s * yS * tz]])));
  if (tx > 0) lay.scanX.forEach(xc => [-1, 1].forEach(s => quads.push([[xc, 0, a.z0], [xc, 0, a.z1], [xc + s * yS * tx, yS, a.z1], [xc + s * yS * tx, yS, a.z0]])));
  const noPick = o => { o.raycast = () => {}; o.castShadow = false; o.receiveShadow = false; o.renderOrder = 20; o.userData.noCenter = true; o.userData.scan = true; o.userData.aoSkip = true; return o; };
  if (quads.length) {
    const pos = [], ln = [];
    quads.forEach(q => { [0, 1, 2, 0, 2, 3].forEach(i => pos.push(...q[i])); [[1, 2], [2, 3], [3, 0]].forEach(([i, j]) => ln.push(...q[i], ...q[j])); });
    const fg = new THREE.BufferGeometry(); fg.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    g.add(noPick(new THREE.Mesh(fg, new THREE.MeshBasicMaterial({ color: SCAN_COL, transparent: true, opacity: 0.1, side: THREE.DoubleSide, depthWrite: false }))));
    const lg = new THREE.BufferGeometry(); lg.setAttribute('position', new THREE.Float32BufferAttribute(ln, 3));
    g.add(noPick(new THREE.LineSegments(lg, new THREE.LineBasicMaterial({ color: SCAN_COL, transparent: true, opacity: 0.7, depthWrite: false }))));
  }
  // 禁置區方框：四條直邊＋上下兩圈（虛線）
  const c = [[a.x0, a.z0], [a.x1, a.z0], [a.x1, a.z1], [a.x0, a.z1]], bx = [];
  c.forEach(([x, z], i) => { const [x2, z2] = c[(i + 1) % 4]; bx.push(x, 0, z, x, yS, z, x, 0, z, x2, 0, z2, x, yS, z, x2, yS, z2); });
  const bg = new THREE.BufferGeometry(); bg.setAttribute('position', new THREE.Float32BufferAttribute(bx, 3));
  const bl = new THREE.LineSegments(bg, new THREE.LineDashedMaterial({ color: SCAN_BOX, dashSize: 4, gapSize: 3, transparent: true, opacity: 0.9, depthWrite: false }));
  bl.computeLineDistances(); g.add(noPick(bl));
  // 標籤（標籤鈕關掉時也收）
  const tagAx = (t, p) => { const o = tagAt(g, p, t, 'stag'); o.userData.noCenter = true; o.userData.scanTag = true; return o; };
  if (tz > 0) tagAx('水平掃描 ±' + deg(tz) + '°<small>軸心＝每組 H／V 極化的中心（' + lay.scanZ.length + ' 條）</small>', V(a.x1, yS, lay.scanZ[lay.scanZ.length - 1] + yS * tz));
  if (tx > 0) tagAx('垂直掃描 ±' + deg(tx) + '°<small>軸心＝每組 H／V 極化的中心（' + lay.scanX.length + ' 條）</small>', V(Math.max(...lay.scanX) + yS * tx, yS, a.z1));
  tagAx('天線禁置區 ' + f0(a.x1 - a.x0) + ' × ' + f0(a.z1 - a.z0) + '<small>直直往上</small>', V(a.x0, yS * 0.55, a.z0));
  g.userData.yS = yS; g.userData.quads = quads.length;
  return g;
}
/* ── 前蓋：板（塑膠窗開口）＋鰭片（窗旁照掃描角斜切：高度上限＝Fr2Calc.capAt，跟計算同一支）＋凸台＋塑膠天線罩 ── */
function buildFront() {
  const grp = new THREE.Group(); grp.name = 'front';
  const L = P.lay.L, W = P.lay.W, win = P.lay.win, { yFC, yFC1 } = LAY, fcT = yFC1 - yFC;
  // 塑膠窗＝天線禁置區＋掃描範圍（使用者的步驟 1–3），可能是十字形 → 開口用合起來的輪廓（一塊＝圓角矩形）
  const wl = win && P.lay.wins && P.lay.wins.length > 1 ? window.Fr2Calc.unionLoop(P.lay.wins) : null, hole = win ? (wl || [win.x0, win.z0, win.x1, win.z1, 3]) : null;
  const bR = baseR(), w = LAY.wall, yRim = LAY.yRim, skH = yFC - yRim, innerR = [w, w, L - w, W - w, Math.max(0.5, bR - w)];
  if (!plasticFront()) {                            // 整片塑膠罩（單面散熱）：沒有金屬前蓋，只有下面的天線罩
    filletSlab([0, 0, L, W, bR], hole ? [hole] : [], yFC, fcT, edgeR(bR, fcT), 1, 0.8).forEach((g, i) => {
      const m = i === 2 ? mesh(paintX(g, 'front'), MAT.powder, 'shell') : mesh(paintX(regroup(g, (x, y, z, ny) => ny < -0.9 ? 1 : 0), 'front'), [MAT.powder, MAT.alRaw], 'shell');
      m.userData.therm = 'x'; m.userData.sec = 'alF'; m.userData.what = i === 2 ? 'fedge' : 'fplate'; grp.add(m); reg('front', m);
    });
    if (skH > 0.1) {                                // 前蓋的裙邊：後殼開口 → 前蓋內面（前腔深度）；內外側照法線分材質（同後殼的外框牆）
      const L2 = L, W2 = W, fr = mesh(paintX(regroup(slab([0, 0, L, W, bR], [innerR], yRim, skH, 0.6),
        (x, y, z, ny, nx, nz) => Math.abs(ny) > 0.9 ? 2 : ((x - L2 / 2) * nx + (z - W2 / 2) * nz) < 0 ? 1 : 0), 'front'), [MAT.powder, MAT.alRaw, MAT.alMach], 'shell');
      fr.userData.therm = 'x'; fr.userData.sec = 'alF'; fr.userData.what = 'fframe'; grp.add(fr); reg('front', fr);
    }
  }
  const Fq = P.front, tTip = Fq.fin_t, gap = Fq.gap, st = { fins: 0, cham: 0, inWin: 0, ko: 0, samples: 0 };
  // 禁長區域（I/O 處、手把、對鎖結構）：前蓋的鰭片在天線面那一側 → 從鰭片看＝模型的 x、z（計算也逐點跳過，Fr2Calc.frontCaps 的 skip）
  const koF = Fq.ko && Fq.ko.length ? window.Fr2Calc.koRects(Fq.ko, L, W) : [];
  if (Fq.nf > 0 && Fq.FH > 0) {
    const tF = Fq.isDC && Fq.T_root > tTip ? (tTip + Fq.T_root) / 2 : tTip;
    const zs = window.Fr2Calc.finCenters(W, Fq.nf, tF, Fq.isDC ? (tTip + gap - tF) : gap);
    const n = Math.max(40, Math.min(600, Math.round(L / 2))), dx = L / n, geos = [];
    st.real = 0;
    zs.forEach(z => {
      let run = null, any = false;
      const flush = () => {
        if (run && run.length >= 2) {
          if (!any) { any = true; st.real++; }   // 實際畫出來的片數（整片落在塑膠窗／禁長區域裡的沒有）
          run = roundRun(run, r3d('fin'));
          const g = new THREE.ExtrudeGeometry(shapeXY([[run[0][0], 0]].concat(run).concat([[run[run.length - 1][0], 0]])), { depth: tF, bevelEnabled: false });
          g.translate(0, yFC1, z - tF / 2); geos.push(g);
        }
        run = null;
      };
      for (let k = 0; k <= n; k++) {
        const x = k * dx, cap = window.Fr2Calc.capAt(P.lay, x, z), ko = koF.length && window.Fr2Calc.koIn(koF, x, z), h = cap < 0 || ko ? 0 : Math.min(Fq.FH, cap);
        st.samples++; if (cap < 0) st.inWin++; else if (ko) st.ko++; else if (cap < Fq.FH) st.cham++;
        if (h > 0.05) (run = run || []).push([x, h]); else flush();
      }
      flush();
    });
    if (geos.length) {
      const g = mergeGeometries(geos); geos.forEach(q => q.dispose());
      paintFin(g, 'front', y => y - yFC1);
      const m = mesh(g, MAT.powderFin, 'fin'); m.userData.sec = 'alF'; m.userData.what = 'ffin'; grp.add(m); reg('ffin', m);
    }
    st.fins = zs.length; LAY.frontZs = zs;
  }
  LAY.front = st;
  LAY.inst.filter(o => o.sink === 'front').forEach(o => { const p = pedMesh(o), t = timMesh(o); if (p) { grp.add(p); reg('ped', p); } if (t) { grp.add(t); reg('ped', t); } });
  if (win) {
    // 塑膠天線罩（使用者定義 2026-12）：罩頂內面離天線面 rad_gap、厚 rad_t；範圍＝塑膠窗外框＋延伸（上下／左右各，工具的 lay.radome；
    // 沒有延伸＝塑膠窗）。罩頂比前蓋外表面高 → 四面裙邊往下落到前蓋外表面（跟天線有固定距離，靠裙邊撐在前蓋上）；四角圓角＝3D「鰭片」分頁的天線罩 R
    const yR0 = P.lay.radGap, yR1 = yR0 + P.lay.radT, t = P.lay.radT;
    const q = P.lay.radome || (wl ? null : win), cR = q ? Math.max(0.3, Math.min(r3d('rad'), (q.x1 - q.x0) / 2 - 0.3, (q.z1 - q.z0) / 2 - 0.3)) : 0;
    const top = plasticFront() ? [win.x0, win.z0, win.x1, win.z1, baseR()] : q ? [q.x0, q.z0, q.x1, q.z1, cR] : wl;
    const rp = mesh(slab(top, [], yR0, t, 0.4), MAT.radome, 'radome'); rp.userData.sec = 'rad'; rp.userData.what = 'radome'; grp.add(rp); reg('radome', rp);
    if (plasticFront() && yR0 - yRim > 0.1) {        // 整片塑膠罩：罩的裙邊＝後殼開口 → 罩內面（前腔深度＝罩的腔）
      const m = mesh(slab([0, 0, L, W, bR], [innerR], yRim, yR0 - yRim, 0.2), MAT.radome, 'radome'); m.userData.sec = 'rad'; m.userData.what = 'radome'; grp.add(m); reg('radome', m);
    }
    if (!plasticFront() && q && yR0 > yFC1 + 0.1 && (q.x1 - q.x0) > 2 * t + 1 && (q.z1 - q.z0) > 2 * t + 1) {   // 四面裙邊：前蓋外表面 → 罩頂（十字形的窗、沒有延伸時不畫）
      const m = mesh(slab([q.x0, q.z0, q.x1, q.z1, cR], [[q.x0 + t, q.z0 + t, q.x1 - t, q.z1 - t, Math.max(0.2, cR - t)]], yFC1, yR0 - yFC1, 0.2), MAT.radome, 'radome');
      m.userData.sec = 'rad'; m.userData.what = 'radome'; grp.add(m); reg('radome', m);
    } else if (!plasticFront() && !P.lay.radome && yR1 < yFC1 - 0.1 && !wl) {   // 罩比前蓋外表面低（嵌在窗裡）：一圈裙邊往上接到前蓋
      const sk = 1.5, m = mesh(slab([win.x0, win.z0, win.x1, win.z1, 3], [[win.x0 + sk, win.z0 + sk, win.x1 - sk, win.z1 - sk, 1.5]], yR1, yFC1 - yR1, 0.2), MAT.radome, 'radome');
      m.userData.sec = 'rad'; m.userData.what = 'radome'; grp.add(m); reg('radome', m);
    }
  }
  return grp;
}


/* ── 尺寸標註（同 FR1 的畫法） ── */
const DIMC = 0x223044;
function dimLine(g0, a, b, html, ext, cls) {
  const mat = new THREE.LineBasicMaterial({ color: DIMC }), g = new THREE.Group();
  g.userData.dimDir = b.clone().sub(a).normalize(); g0.add(g);
  g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([a, b]), mat));
  (ext || []).forEach(([u, v]) => g.add(new THREE.Line(new THREE.BufferGeometry().setFromPoints([u, v]), mat)));
  const d = b.clone().sub(a), n = d.clone().normalize();
  [[b.clone().addScaledVector(n, -3), n], [a.clone().addScaledVector(n, 3), n.clone().negate()]].forEach(([p, dir]) => {
    const c = new THREE.Mesh(new THREE.ConeGeometry(1.8, 6, 12), new THREE.MeshBasicMaterial({ color: DIMC }));
    c.position.copy(p); c.quaternion.setFromUnitVectors(new THREE.Vector3(0, 1, 0), dir); g.add(c);
  });
  const el = document.createElement('div'); el.className = 'dim' + (cls ? ' ' + cls : ''); el.innerHTML = html;
  const lbl = new CSS2DObject(el); lbl.position.copy(a.clone().add(b).multiplyScalar(0.5)); g.add(lbl);
  return g;
}
function tagAt(g, pos, html, cls) {
  const el = document.createElement('div'); el.className = cls || 'dim src'; el.innerHTML = html;
  const o = new CSS2DObject(el); o.position.copy(pos); g.add(o); return o;
}
const V = (x, y, z) => new THREE.Vector3(x, y, z);
function dimsAssembled() {
  const g = new THREE.Group(), L = P.lay.L, W = P.lay.W, yb = LAY.yBot, yt = LAY.yTop, H = yt - yb, off = 26;
  dimLine(g, V(0, yb, W + off), V(L, yb, W + off), 'L ' + f1(L) + '<small>mm</small>', [[V(0, yb, W + 4), V(0, yb, W + off + 6)], [V(L, yb, W + 4), V(L, yb, W + off + 6)]]);
  dimLine(g, V(-48, yb, 0), V(-48, yb, W), 'W ' + f1(W) + '<small>mm</small>', [[V(-4, yb, 0), V(-54, yb, 0)], [V(-4, yb, W), V(-54, yb, W)]]);
  dimLine(g, V(-off, yb, W + off), V(-off, yt, W + off), 'H ' + f1(H) + '<small>mm</small>', [[V(0, yt, W), V(-off - 6, yt, W + off + 6)], [V(0, yb, W), V(-off - 6, yb, W + off + 6)]]);   // 高放在 I/O 端那個角（另一角放兩面的鰭片，標籤才不會疊在一起）
  const o2 = off * 2.3;
  g.userData.fins = [];
  [['rear', LAY.yBase0 - P.rear.FH, P.rear.FH, '後殼鰭片 '], ['front', LAY.yFC1, P.front.FH, '前蓋鰭片 ']].forEach(([k, y0, fh, t]) => {
    if (!(fh > 0)) return;
    const d = dimLine(g, V(L + o2, y0, W + o2), V(L + o2, y0 + fh, W + o2), t + f1(fh) + '<small>mm</small>', [[V(L, y0, W), V(L + o2 + 6, y0, W + o2 + 6)], [V(L, y0 + fh, W), V(L + o2 + 6, y0 + fh, W + o2 + 6)]]);
    d.userData.yb = y0; d.userData.fh = fh; g.userData.fins.push(d);
  });
  return g;
}
/* 整台翻過來（組裝＋翻轉）時「鰭片」那兩條標註移到翻過去的高度（長／寬／高的外框不變） */
function finDimPlace(st, T0) {
  const c = state.pflip && st === 'asm' ? flipPivot(T0) : null;
  ((dimsA && dimsA.userData.fins) || []).forEach(f => { f.position.y = c ? 2 * c.y - 2 * f.userData.yb - f.userData.fh : 0; });
}
/* 攤開時：直接在部件上標出「這個尺寸是哪個參数」 */
function dimsPart(k) {
  const g = new THREE.Group(), st = P.stack, lay = P.lay, L = lay.L, W = lay.W;
  if (k === 'rear') { tagAt(g, V(L * 0.5, LAY.yCavR + 1, LAY.wall + 14), '基準 0＝下蓋內壁<em>後殼基座 t_base ' + st.tBase + ' · PCB 離下蓋內壁從這裡量</em>'); tagAt(g, V(L * 0.25, LAY.yRim, W - LAY.wall - 8), '後腔 ' + f1(st.cavR) + '<em>fr2_cav_r：基座 → 後殼開口 · 外框牆 ' + f1(LAY.wall) + '</em>'); }
  else if (k === 'front') tagAt(g, V(L * 0.5, LAY.yFC, LAY.wall + 14), plasticFront() ? '塑膠天線罩 ' + f1(lay.radT) + '<em>單面散熱 · 罩的腔 ' + f1(st.cavFin) + ' · 離天線 ' + f1(lay.radGap) + '（推導）</em>' : '前蓋基座 ' + st.fcT + '<em>fr2_fc_t · 前腔 ' + f1(st.cavFin) + '（開口 → 前蓋內面）' + (isSingle() ? ' · 單面散熱：不散熱' : '') + '</em>');
  else { const b = LAY.boards[k]; if (!b) return g; const r = b.r; tagAt(g, V((r.x0 + r.x1) / 2, b.y1 + 1, (r.z0 + r.z1) / 2), PART_NAME[k] + ' ' + f0(r.x1 - r.x0) + '×' + f0(r.z1 - r.z0) + '×' + f2(b.t) + (k === 'dg' ? (isFlat() ? '<em>跟 RF 同一層（平對接）</em>' : '<em>離 RF 板 ' + f1(lay.b2b) + '（板對板）</em>') : k === 'rf' ? '<em>天線面 y＝0</em>' : '<em>跟 Digital 同一水平</em>')); }
  return g;
}
const f0 = v => isFinite(v) ? String(Math.round(v)) : '—';

/* ── 場景組裝 ── */
const holder = new THREE.Group(); scene.add(holder);
let rru = null, FRONT = null, DG = null, RF = null, PW = null, REAR = null, dimsA = null, dimsF = [], titles = [], btags = [], DATUM = null;
let bbox = new THREE.Box3(), center = new THREE.Vector3(), radius = 300;
const state = { mode: 'real', dims: true, lbl: true, scan: true, st: 'asm', flip: false, upright: false, edit: false, solo: null, pflip: false };
const HIDE = {};
const HIDEI = new Set();
function disposeTree(o) { o.traverse(x => { if (x.geometry) x.geometry.dispose(); if (x.element) x.element.remove();
  (Array.isArray(x.material) ? x.material : x.material ? [x.material] : []).forEach(m => { if (m && m.userData && m.userData.own && m.map && !m.map.userData.gone) { m.map.userData.gone = true; m.map.dispose(); } }); }); }
const PARTS = () => ({ front: FRONT, dg: DG, rf: RF, pw: PW, rear: REAR });
const PLIST = () => [REAR, PW, DG, RF, FRONT];          // 由下往上（contacts[0]＝最下面的後殼：組裝時整台的地面陰影）
/* 部件標題（拆機攤開）與板子標籤（爆炸、透視）：使用者回報看不出誰在上誰在下 → 每一片都標名稱與「朝哪裡」 */
const TITLE_NO = { front: '①', rf: '②', dg: '③', pw: '④', rear: '⑤' };
/* 拆機攤開的部件標題：[預設，翻面]。三片板子預設是「熱往的那一面（元件面）朝上」（targets0 的 rot 同一條規則） */
function titleTxt(k) {
  const n = TITLE_NO[k] + ' ' + PART_NAME[k];
  if (k === 'front') return [n + '<small>內側朝上 · 凸台、塑膠窗</small>', n + '<small>翻面 · 鰭片朝上</small>'];
  if (k === 'rear') return [n + '<small>內側朝上 · 凸台、分隔牆</small>', n + '<small>翻面 · 鰭片朝上</small>'];
  if (!LAY.boards[k]) return null;                   // 合板：沒有 PWR 板
  const top = LAY.boards[k].dir > 0, a = faceTxt(k, top), b = faceTxt(k, !top);
  return [n + '<small>' + a + ' 朝上</small>', n + '<small>翻面 · ' + b + ' 朝上</small>'];
}
/* 爆炸、透視的板子標籤：疊在哪一層＋熱往哪一面 */
function btagTxt(k) {
  if (k === 'front') return plasticFront() ? '塑膠天線罩（上蓋）<small>單面散熱：前面不散熱</small>' : isSingle() ? '前蓋（上蓋）<small>單面散熱：不散熱 · 塑膠窗</small>' : '前蓋（上蓋）<small>＋鰭片、天線罩</small>';
  if (k === 'rear') return '後殼（下方 heatsink）<small>＋鰭片</small>';
  if (!LAY.boards[k]) return '';
  const where = { rf: (isFlat() || dgTop() ? '' : '最上層 · ') + '天線面朝前蓋', dg: dgWhere() + (hasPw() ? '' : ' · 含 PWR'), pw: '跟 Digital 同一水平' }[k];
  return PART_NAME[k] + '<small>' + where + ' · 熱往' + SINK_NAME[LAY.boards[k].sink] + ' · 背面離基座 ' + f1(LAY.boards[k].y0 - LAY.yCavR) + '</small>';
}
function rebuild(projKey, keepView) {
  const newProj = !!projKey;
  if (!P) return;
  if (!projKey && SKIP_REBUILD) { SKIP_REBUILD = false; return; }
  if (rru) { holder.remove(rru); disposeTree(rru); }
  if (dimsA) { holder.remove(dimsA); disposeTree(dimsA); }
  parts = {}; PBOX = {}; if (newProj) { state.pflip = false; HIDEI.clear(); }
  layout();
  TF_SEQ++; tfDrop(); tfRange();
  rru = new THREE.Group();
  REAR = buildRear(); RF = buildBoard('rf'); PW = buildBoard('pw'); DG = buildBoard('dg'); FRONT = buildFront();
  rru.add(REAR, PW, RF, DG, FRONT);
  SCAN = buildScan(); rru.add(SCAN);           // 天線掃描範圍：在模型座標（不是部件）→ 不算進外框、對焦、陰影
  rru.updateMatrixWorld(true);
  const PM = PARTS();
  dimsF = PART_KEYS.map(k => { const d = dimsPart(k); d.userData.noCenter = true; PM[k].add(d); return d; });
  titles = PART_KEYS.map(k => { const b = partBox(k), t = tagAt(PM[k], V(P.lay.L + 40, b.isEmpty() ? 0 : b.max.y, b.isEmpty() ? 0 : (b.min.z + b.max.z) / 2), '', 'ptitle'); t.userData.txt = titleTxt(k); t.userData.part = k; return t; });
  btags = PART_KEYS.map(k => {
    const b = partBox(k), r = LAY.boards[k] ? LAY.boards[k].r : null, L = P.lay.L, W = P.lay.W;
    // 標籤放在各自外框的角上：爆炸時上下錯開；RF 在右手邊的遠端角、Digital 在左手邊的遠端角（兩片在平面上常常同寬，放同一側會疊在一起）、PWR 在 I/O 端
    const pos = k === 'pw' && !r ? V(0, 0, 0) : k === 'rf' ? V(r.x1 - 4, LAY.boards.rf.y1 + 0.5, r.z1 - 4) : k === 'pw' ? V(r.x0 + 4, LAY.boards.pw.y1 + 0.5, r.z1 - 4) : k === 'dg' ? V(r.x1 - 4, LAY.boards.dg.y1 + 0.5, r.z0 + 4)
      : k === 'rear' ? V(L, LAY.yFC, W) : V(L, LAY.yFC1, W);
    const t = tagAt(PM[k], pos, btagTxt(k), 'btag');
    t.element.style.setProperty('--bc', BOARD_CSS[k] || '#9fb4c8'); t.userData.part = k; t.userData.noCenter = true; t.userData.none = k === 'pw' && !r; return t;
  });
  {   // 基準 0 的標籤（跟板子名稱標籤同一套：標籤鈕＋爆炸／透視時顯示）
    const t = tagAt(PM.rear, V(P.lay.L * 0.5, LAY.yCavR + 0.3, LAY.wall + 6), '基準 0<small>下蓋內壁（後殼基座內面）· PCB 離下蓋內壁 ' + f1(P.stack.baseH) + ' mm</small>', 'btag');
    t.element.style.setProperty('--bc', '#d99a1e'); t.userData.part = 'rear'; t.userData.noCenter = true; t.userData.datum = true; btags.push(t);
  }
  dimsA = dimsAssembled();
  holder.add(rru, dimsA);
  applyState(state.st, true);
  applyMode(); applyHide(); applySolo();
  if (newProj) renderPanels(); else refreshPanels();
  if (SEC.on) secBuild();
  selectRefresh();
  if (!keepView) frame(state.st === 'flat' ? 'flat' : 'iso', true);
}
/* 部件翻轉 180°（部件組的「⇅ 翻轉」）：沿長邊（x）方向的軸轉半圈，看另一面。只有一個開關 state.pflip，翻的是「畫面上顯示的部件」：
   - 組裝／爆炸：部件疊在一起 → 顯示中的部件整組一起翻，軸穿過它們合起來的外框中心 —— 部件之間的相對位置不變、不會互相穿插；
     沒顯示的部件也套同一個剛體變換（再顯示出來時已經在對的位置）
   - 拆機攤開：部件各自攤在地上 → 各自繞自己的長邊中心軸原地翻面（整組翻的話，薄的部件會被翻到半空中）
   ⚠ 不要改回「每一件各自繞自己的中心翻」：組裝時外殼互相套著，各自翻會互相穿插（使用者回報過）。
   中心一律用部件的幾何外框（不含尺寸標註、剖面輔助），而且用「沒翻之前」的位置算 → 翻完外框不變，地面、陰影、鏡頭範圍都不必動。
   換部件組合時照樣翻著（新的組合重新算中心）；關掉就全部回原位 —— 不會留下哪一件還翻著。 */
const QX = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), ONE = new THREE.Vector3(1, 1, 1);
let PBOX = {};                     // 部件自己座標系裡的幾何外框（重建模型時清掉）
function partBox(k) {
  if (PBOX[k]) return PBOX[k];
  const o = PARTS()[k], b = new THREE.Box3(); if (!o) return b;
  o.updateWorldMatrix(true, true);
  const inv = o.matrixWorld.clone().invert(), bb = new THREE.Box3();
  const walk = x => {
    if (x.userData && (x.userData.noCenter || x.userData.secHelper)) return;
    if (x.isMesh) {
      if (x.isInstancedMesh) { x.computeBoundingBox(); bb.copy(x.boundingBox); } else { if (!x.geometry.boundingBox) x.geometry.computeBoundingBox(); bb.copy(x.geometry.boundingBox); }
      if (!bb.isEmpty()) b.union(bb.applyMatrix4(x.matrixWorld).applyMatrix4(inv));
    }
    x.children.forEach(walk);
  };
  walk(o);
  return (PBOX[k] = b);
}
function partCenter(k) { return partBox(k).getCenter(new THREE.Vector3()); }
const shownParts = () => Object.keys(PARTS()).filter(k => PARTS()[k] && (!state.solo || state.solo.includes(k)));
/* 整組翻的轉軸中心（rru 座標）：顯示中的部件在沒翻之前的位置、合起來的幾何外框中心 */
function flipPivot(T0) {
  const u = new THREE.Box3(), m = new THREE.Matrix4();
  shownParts().forEach(k => { const b = partBox(k); if (T0[k] && !b.isEmpty()) u.union(b.clone().applyMatrix4(m.compose(T0[k][0], T0[k][1], ONE))); });
  return u.isEmpty() ? null : u.getCenter(new THREE.Vector3());
}
function withFlips(T0, st) {
  if (!state.pflip) return T0;
  const T = {};
  if (st === 'flat') {               // 各自原地翻：部件座標的 x 軸、穿過自己的中心 → p' = p + q·(0, 2c.y, 2c.z)、q' = q·Rx(180°)
    Object.keys(T0).forEach(k => { const [p, q] = T0[k], c = partCenter(k); T[k] = [p.clone().add(V(0, 2 * c.y, 2 * c.z).applyQuaternion(q)), q.clone().multiply(QX)]; });
    return T;
  }
  const c = flipPivot(T0); if (!c) return T0;
  Object.keys(T0).forEach(k => { const [p, q] = T0[k]; T[k] = [c.clone().add(p.clone().sub(c).applyQuaternion(QX)), QX.clone().multiply(q)]; });   // 整組：繞穿過 c 的 x 軸轉 180°
  return T;
}
function targets(st) { return withFlips(targets0(st), st); }
/* 三種狀態的部件位置（部件群組的座標＝模型座標）：
   組裝＝全部在原點；爆炸＝沿厚度方向拉開（後殼最下、Digital＋PWR 往下、前蓋往上；RF 板不動）；
   拆機攤開＝五件並排在地上（前蓋翻過來內側朝上；三片板子預設「元件面（熱往的那一面）」朝上，照「板子翻面」反過來） */
function targets0(st) {
  const q0 = new THREE.Quaternion(), qx = new THREE.Quaternion().setFromAxisAngle(new THREE.Vector3(1, 0, 0), Math.PI), L = P.lay.L, W = P.lay.W;
  if (st === 'exp') {
    const E = Math.max(60, 0.3 * Math.max(L, W));
    if (dgTop()) return { rear: [V(0, -E * 1.1, 0), q0], pw: [V(0, E * 0.6, 0), q0], rf: [V(0, 0, 0), q0], dg: [V(0, E * 0.6, 0), q0], front: [V(0, E * 1.6, 0), q0] };   // Digital 在上：Digital＋PWR 往上
    return { rear: [V(0, -E * 1.5, 0), q0], pw: [V(0, -E * 0.6, 0), q0], rf: [V(0, 0, 0), q0], dg: [V(0, -E * 0.6, 0), q0], front: [V(0, E * 1.1, 0), q0] };
  }
  if (st === 'flat') {
    const bf = k => !!LAY.boards[k] && (LAY.boards[k].dir < 0) !== !!state.flip;   // 熱往後殼的板子：元件在背面 → 翻過來元件面朝上
    const rot = { front: true, rear: false, dg: bf('dg'), pw: bf('pw'), rf: bf('rf') }, T = {};
    const pt = portrait(), gap = Math.round(0.1 * Math.max(L, W) + 26);
    let cur = 0;
    PART_KEYS.forEach(k => {
      const b = partBox(k); if (b.isEmpty()) { T[k] = [V(0, 0, 0), q0]; return; }
      const f = rot[k], y = f ? b.max.y : -b.min.y;                // 落地：轉完之後最低點在 y＝0
      if (pt) { const x0 = b.min.x; T[k] = [V(cur - x0, y, f ? 2 * ((b.min.z + b.max.z) / 2) : 0), f ? qx : q0]; cur += b.max.x - b.min.x + gap; }
      else { const zmin = f ? -b.max.z : b.min.z; T[k] = [V(0, y, cur - zmin), f ? qx : q0]; cur += b.max.z - b.min.z + gap; }
    });
    return T;
  }
  return { rear: [V(0, 0, 0), q0], pw: [V(0, 0, 0), q0], rf: [V(0, 0, 0), q0], dg: [V(0, 0, 0), q0], front: [V(0, 0, 0), q0] };
}
let tween = null, camTween = null;
const portrait = () => stage.clientHeight > stage.clientWidth * 1.1;
const VIEWS_UP = {                     // 直立安裝（長度朝上、鰭片朝 −x、I/O 端朝下）時的觀看方向
  iso: V(-1.25, 0.42, 0.95), exp: V(-0.6, 0.35, 1.3), front: V(-1, 0.12, 0.02), io: V(-0.7, -0.05, 0.9), top: V(-0.5, 0.3, 1),
};
let applied = { st: null, flip: false };   // 上一次套用的狀態：用來判斷這次是不是「只切換翻轉」
function applyState(st, instant) {
  state.st = st;
  if (st === 'flat' && state.upright) { state.upright = false; $('t-up').setAttribute('aria-pressed', 'false'); }
  const T0 = targets0(st), T = withFlips(T0, st), objs = PARTS();
  const from = {}; Object.keys(objs).forEach(k => from[k] = [objs[k].position.clone(), objs[k].quaternion.clone()]);
  Object.keys(objs).forEach(k => { objs[k].position.copy(T0[k][0]); objs[k].quaternion.copy(T0[k][1]); });
  finDimPlace(st, T0);
  const hp = placement();
  Object.keys(objs).forEach(k => { objs[k].position.copy(T[k][0]); objs[k].quaternion.copy(T[k][1]); });
  if (instant || reduceMotion) { holder.position.copy(hp); tween = null; }
  else {
    Object.keys(objs).forEach(k => { objs[k].position.copy(from[k][0]); objs[k].quaternion.copy(from[k][1]); });
    const turn = st !== 'flat' && st === applied.st && !!state.pflip !== applied.flip, pv = turn ? flipPivot(T0) : null;
    const cen = {}; Object.keys(objs).forEach(k => { cen[k] = pv ? pv.clone().sub(from[k][0]).applyQuaternion(from[k][1].clone().invert()) : partCenter(k); });
    tween = { t0: performance.now(), dur: 900, objs, from, to: T, cen, h0: holder.position.clone(), h1: hp };
  }
  applied = { st, flip: !!state.pflip };
  ROOT.querySelectorAll('[data-state]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.state === st)));
  $('t-flip').disabled = st !== 'flat'; $('t-up').disabled = st === 'flat'; $('t-sec').disabled = st === 'flat';
  if (st === 'flat' && SEC.on) secToggle(false);
  updateVis();
}
const lastHP = new THREE.Vector3();
function applySolo() {
  const m = PARTS(), objs = PLIST();
  Object.keys(m).forEach(k => { if (m[k]) m[k].visible = !state.solo || state.solo.includes(k); });
  contacts.forEach((c, i) => { if (c.userData.base != null) c.visible = c.userData.base && !!objs[i] && objs[i].visible; });
  ROOT.querySelectorAll('[data-solo]').forEach(b => { const k = b.dataset.solo; b.setAttribute('aria-pressed', String(k ? !!state.solo && state.solo.includes(k) : !state.solo)); });
  pflipPaint(); updateVis(); thermVisSync();
}
function soloBox() {
  if (!state.solo || !rru) return null;
  const m = PARTS(), T = targets(state.st), hp0 = holder.position.clone(), saved = [];
  holder.position.copy(lastHP);
  state.solo.forEach(k => { const o = m[k]; if (!o || !T[k]) return; saved.push([o, o.position.clone(), o.quaternion.clone()]); o.position.copy(T[k][0]); o.quaternion.copy(T[k][1]); });
  holder.updateMatrixWorld(true);
  const b = new THREE.Box3(); saved.forEach(([o]) => b.expandByObject(o));      // 複選 → 選到的部件合起來的外框
  holder.position.copy(hp0); saved.forEach(([o, p, q]) => { o.position.copy(p); o.quaternion.copy(q); }); holder.updateMatrixWorld(true);
  return b.isEmpty() ? null : b;
}
function placement() {
  holder.rotation.set(0, 0, state.upright ? Math.PI / 2 : 0);
  const hp0 = holder.position.clone(); holder.position.set(0, 0, 0); holder.updateMatrixWorld(true);
  const dv = dimsA.visible; dimsA.visible = false;
  const tv = btags.map(t => t.visible); btags.forEach(t => { t.visible = false; });
  const b = new THREE.Box3(); PLIST().forEach(o => b.expandByObject(o));
  dimsA.visible = dv; btags.forEach((t, i) => { t.visible = tv[i]; });
  const hp = V(-(b.min.x + b.max.x) / 2, -b.min.y + (state.upright ? 24 : 0), -(b.min.z + b.max.z) / 2);
  if (dimsA) dimsA.children.forEach(g => { g.userData.box = new THREE.Box3().setFromObject(g).translate(hp); });
  b.translate(hp); bbox.copy(b); bbox.getCenter(center); radius = bbox.getSize(new THREE.Vector3()).length() / 2;
  holder.position.copy(hp0);
  const objs = PLIST();
  contacts.forEach((c, i) => {
    const bb = new THREE.Box3().expandByObject(objs[i]).translate(hp);
    if (bb.isEmpty()) { c.visible = false; return; }
    const s = bb.getSize(new THREE.Vector3()), low = bb.min.y < 6 + (state.upright ? 24 : 0);
    c.visible = state.st === 'flat' ? true : i === 0;
    c.userData.base = null;
    if (state.st !== 'flat' && i === 0) { const s2 = bbox.getSize(new THREE.Vector3()); c.scale.set(s2.x * 1.5, s2.z * 1.5, 1); c.position.set(center.x, 0.2, center.z); }
    else { c.scale.set(s.x * 1.35, s.z * 1.35, 1); c.position.set((bb.min.x + bb.max.x) / 2, 0.2, (bb.min.z + bb.max.z) / 2); c.visible = c.visible && low; }
    c.userData.base = c.visible; c.visible = c.visible && objs[i].visible;
  });
  const d = radius * 3;
  key.position.set(center.x + d * 0.7, center.y + d * 1.25, center.z + d * 0.55); key.target.position.copy(center);
  const sc = key.shadow.camera; sc.left = sc.bottom = -radius * 1.25; sc.right = sc.top = radius * 1.25; sc.near = 1; sc.far = d * 4; sc.updateProjectionMatrix();
  rimA.position.set(center.x - d * 0.3, center.y + d * 0.55, center.z - d);
  rimB.position.set(center.x - d, center.y + d * 0.35, center.z - d * 0.2);
  lastHP.copy(hp);
  return hp;
}
function updateVis() {
  if (!dimsA) return;
  dimsA.visible = state.dims && state.st === 'asm' && !state.upright && !SEC.on && !state.solo;
  $('stackup').hidden = !SEC.on; if (SEC.on) fillStackup();
  dimsF.forEach(d => d.visible = state.dims && state.st === 'flat' && stage.clientWidth >= 640 && !state.pflip);
  const flipT = { front: !!state.pflip, rear: !!state.pflip, dg: state.flip !== !!state.pflip, pw: state.flip !== !!state.pflip, rf: state.flip !== !!state.pflip };   // [1]＝翻面
  titles.forEach(t => { t.visible = !!t.userData.txt && state.st === 'flat' && state.lbl; const x = t.userData.txt; if (x) t.element.innerHTML = x[flipT[t.userData.part] ? 1 : 0]; });
  const showTag = state.lbl && !SEC.on && (state.st === 'exp' || (state.st === 'asm' && state.mode === 'xray'));
  btags.forEach(t => { t.visible = !t.userData.none && showTag && (!state.solo || state.solo.includes(t.userData.part)); });
  if (DATUM) DATUM.visible = showTag && (!state.solo || state.solo.includes('rear')) && !HIDE.rear;
  scanVis(); updateTags();
  vcLabels();
  hidebarPlace();
  legendFit();
}
const VIEWS = {
  iso:   { d: V(-0.95, 0.95, 1.25) },
  io:    { d: V(-1, 0.32, 0.12) },
  flat:  { d: V(-0.5, 1, 0.02) },
  exp:   { d: V(-1.05, 0.62, 1.3) },
  secz:  { d: V(0.18, 0.2, 1) },
  secx:  { d: V(1, 0.2, -0.18) },
  // 正視（跟一般 CAD 一樣：世界座標的六個方向，正交投影）。前＝長邊側面，左＝I/O 端，上＝鰭片側
  front: { d: V(0, 0, 1), std: 1 }, back: { d: V(0, 0, -1), std: 1 },
  left:  { d: V(-1, 0, 0), std: 1 }, right: { d: V(1, 0, 0), std: 1 },
  top:   { d: V(0, 1, 0), up: V(0, 0, -1), std: 1 }, bottom: { d: V(0, -1, 0), up: V(0, 0, 1), std: 1 },
};
let curView = 'iso', frameSize = null;               // frameSize＝上次對焦時的畫面大小（畫面變大／變小時據此重新對焦）
let viewRoll = 0;                                    // 正視圖轉了幾個 90°（順時針，畫面上看）：只在正視圖有意義；換視角、自己轉過／平移／縮放就歸零
function fitDist(dir, tgt, box, fill = 0.8) {       // 依視窗長寬比，把外框的 8 個角都放進畫面（fill＝佔畫面比例）
  const cam = camera.clone(); cam.aspect = camera.aspect; cam.up.set(0, 1, 0); cam.updateProjectionMatrix();
  const pts = []; for (let i = 0; i < 8; i++) pts.push(V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  let d = radius * 3;
  for (let it = 0; it < 6; it++) {
    cam.position.copy(tgt).addScaledVector(dir, d); cam.lookAt(tgt); cam.updateMatrixWorld(true);
    let m = 0.05; pts.forEach(p => { const q = p.clone().project(cam); m = Math.max(m, Math.abs(q.x), Math.abs(q.y)); });
    d *= Math.pow(m / fill, 0.9);
  }
  return d;
}
/* 畫面上被工具列（上）、視角方塊（右）、提示列（下）蓋住的寬度（px）：正交對焦時把模型放在剩下那塊的正中間。視窗太小就不避 */
function safeInsets() {
  const sr = stage.getBoundingClientRect(), o = { t: 0, r: 0, b: 0, W: sr.width, H: sr.height };
  ROOT.querySelectorAll('.tools .tgrp').forEach(e => { const q = e.getBoundingClientRect(); if (q.height) o.t = Math.max(o.t, q.bottom - sr.top + 6); });
  const v = $('vcube').getBoundingClientRect(); if (v.width) o.r = Math.max(0, sr.right - v.left + 6);
  ['hint', 'selbar', 'pname', 'hidebar'].forEach(id => { const h = $(id); if (!h.hidden) { const q = h.getBoundingClientRect(); if (q.height) o.b = Math.max(o.b, sr.bottom - q.top + 4); } });
  if (o.W - o.r < o.W * 0.6) o.r = 0;
  if (o.H - o.t - o.b < o.H * 0.6) o.t = o.b = 0;
  return o;
}
/* 透視：一樣把外框放進「沒被面板蓋住」的那塊正中間（工具放進工具的分頁後畫面變窄，右側視角方塊會蓋到尺寸標註） */
function fitPersp(dir, up, box, ctr, fill = 0.8) {
  const s = safeInsets();
  if (!s.W || !s.H || !(s.r || s.t || s.b)) return { d: fitDist(dir, ctr, box, fill), tgt: ctr.clone() };
  const fx = (s.W - s.r) / s.W, fy = (s.H - s.t - s.b) / s.H;
  const cam = camera.clone(); cam.aspect = camera.aspect; cam.up.copy(up); cam.updateProjectionMatrix();
  const pts = []; for (let i = 0; i < 8; i++) pts.push(V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z));
  let d = radius * 3;
  for (let it = 0; it < 6; it++) {
    cam.position.copy(ctr).addScaledVector(dir, d); cam.lookAt(ctr); cam.updateMatrixWorld(true);
    let m = 0.05; pts.forEach(p => { const q = p.clone().project(cam); m = Math.max(m, Math.abs(q.x) / fx, Math.abs(q.y) / fy); });
    d *= Math.pow(m / fill, 0.9);
  }
  const f = dir.clone().negate(), r = new THREE.Vector3().crossVectors(f, up).normalize(), u = new THREE.Vector3().crossVectors(r, f).normalize();
  const wpp = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / s.H;
  return { d, tgt: ctr.clone().addScaledVector(r, s.r / 2 * wpp).addScaledVector(u, (s.t - s.b) / 2 * wpp) };
}
/* 正交：外框投影到畫面左右／上下的半寬 → 每像素幾 mm → 主相機距離（正交畫面＝焦點平面大小）；看的點往避開面板的方向挪 */
function fitOrtho(dir, up, box, ctr, fill = 0.9) {
  const f = dir.clone().negate(), r = new THREE.Vector3().crossVectors(f, up).normalize(), u = new THREE.Vector3().crossVectors(r, f).normalize();
  let ex = 1, ey = 1;
  for (let i = 0; i < 8; i++) { const p = V(i & 1 ? box.max.x : box.min.x, i & 2 ? box.max.y : box.min.y, i & 4 ? box.max.z : box.min.z).sub(ctr); ex = Math.max(ex, Math.abs(p.dot(r))); ey = Math.max(ey, Math.abs(p.dot(u))); }
  const tn = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)), s = safeInsets();
  if (!s.W || !s.H) return { d: Math.max(ey, ex / camera.aspect) / fill / tn, tgt: ctr.clone() };
  const wpp = Math.max(2 * ey / (fill * (s.H - s.t - s.b)), 2 * ex / (fill * (s.W - s.r)));
  return { d: wpp * s.H / (2 * tn), tgt: ctr.clone().addScaledVector(r, s.r / 2 * wpp).addScaledVector(u, (s.t - s.b) / 2 * wpp) };
}
function frame(view, instant, dur) {
  const v = VIEWS[view] || VIEWS.iso, std = !!v.std;
  const dir = (!std && state.upright ? (VIEWS_UP[view] || VIEWS_UP.iso) : v.d).clone().normalize(), up = (v.up || V(0, 1, 0)).clone();
  if (!std) viewRoll = 0; else if (viewRoll) up.applyAxisAngle(dir, viewRoll * Math.PI / 2);   // 右旋一次＝上方向繞視線（朝向相機）轉 +90° → 畫面順時針轉
  if (std && !ORTHO) setProjection(true);                                  // 正視＝正交
  else if ((view === 'iso' || view === 'io') && ORTHO) setProjection(false);  // 回到透視的預設視角
  const box = soloBox() || ((std || portrait()) && dimsBox(dir)) || bbox, ctr = box.getCenter(new THREE.Vector3());   // 只看一個部件 → 對焦那一件；正視或直式畫面 → 連尺寸標註一起放進畫面
  const fo = ORTHO ? fitOrtho(dir, up, box, ctr, std ? 0.9 : 0.8) : fitPersp(dir, up, box, ctr, /^sec/.test(view) ? 0.9 : 0.8);
  const toPos = fo.tgt.clone().addScaledVector(dir, fo.d), toTgt = fo.tgt.clone();
  curView = view; markViews(); frameSize = [stage.clientWidth, stage.clientHeight];
  if (instant || reduceMotion) { camera.position.copy(toPos); camera.up.copy(up); controls.target.copy(toTgt); controls.update(); return; }
  camTween = { t0: performance.now(), dur: dur || 900, p0: camera.position.clone(), t0v: controls.target.clone(), p1: toPos, t1: toTgt, u0: camera.up.clone(), u1: up };
}
/* 左旋／右旋 90°（q＝−1 逆時針、＋1 順時針，畫面上看）：
   正視圖＝記住轉向（viewRoll）、依轉過去的方向重新對焦（畫面大小變了照樣保持）；再按一次同一個正視圖按鈕＝回到原本方向。
   其他視角（等角、自己轉過／平移過）＝原地繞視線轉，不重新對焦；轉過就不是那個預設視角了（跟平移一樣，按鈕不再亮） */
function rollView(q) {
  if (!rru) return;
  if (curView && VIEWS[curView] && VIEWS[curView].std) { viewRoll = (viewRoll + q + 4) % 4; frame(curView, false, 450); return; }
  const tw = camTween, p = tw ? tw.p1 : camera.position, t = tw ? tw.t1 : controls.target, u = tw ? tw.u1 : camera.up;
  const u1 = u.clone().applyAxisAngle(p.clone().sub(t).normalize(), q * Math.PI / 2);
  if (curView) { curView = null; viewRoll = 0; markViews(); }
  if (reduceMotion) { camTween = null; camera.position.copy(p); controls.target.copy(t); camera.up.copy(u1); controls.update(); return; }
  camTween = { t0: performance.now(), dur: 450, p0: camera.position.clone(), t0v: controls.target.clone(), p1: p.clone(), t1: t.clone(), u0: camera.up.clone(), u1 };
}
/* 組裝狀態顯示尺寸時：機體外框＋這個方向看得到的尺寸線（跟視線平行的會縮成一個點，不算、也不顯示） */
const DIM_EDGE = 0.85;
function dimsBox(dir) {
  if (!dimsA || !(state.dims && state.st === 'asm' && !state.upright && !SEC.on && !state.solo)) return null;
  const b = bbox.clone();
  dimsA.children.forEach(g => { if (g.userData.box && Math.abs(g.userData.dimDir.dot(dir)) < DIM_EDGE) b.union(g.userData.box); });
  return b;
}
function dimsFacing() {
  if (!dimsA || !dimsA.visible) return;
  const d = camera.position.clone().sub(controls.target).normalize().applyQuaternion(holder.quaternion.clone().invert());
  dimsA.children.forEach(g => { if (g.userData.dimDir) g.visible = Math.abs(g.userData.dimDir.dot(d)) < DIM_EDGE; });
}
function markViews() {
  ROOT.querySelectorAll('[data-view]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === curView)));
  ROOT.querySelectorAll('.vc-f').forEach(b => b.classList.toggle('on', b.dataset.std === curView));
  ROOT.querySelectorAll('.vc-cross [data-std]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.std === curView)));
}
/* 平移：畫面往箭頭方向移（相機反方向移動），一次移可視高度的 12%；◎＝回到中心（角度與遠近不變） */
function panView(dx, dy) {
  const t = controls.target, d = camera.position.distanceTo(t), h = 2 * d * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
  const mv = V(1, 0, 0).applyQuaternion(camera.quaternion).multiplyScalar(-dx * 0.12 * h).add(V(0, 1, 0).applyQuaternion(camera.quaternion).multiplyScalar(-dy * 0.12 * h));
  camTween = null; camera.position.add(mv); t.add(mv); controls.update();
  if (curView) { curView = null; viewRoll = 0; markViews(); }        // 平移過就不是預設視角了
}
function recenter() {
  const dir = camera.position.clone().sub(controls.target).normalize(), box = soloBox() || (ORTHO && dimsBox(dir)) || bbox;   // 跟對焦同一套：正交才把尺寸標註算進去
  let aim = box.getCenter(new THREE.Vector3());
  {                                                       // 跟對焦同一套：避開工具列與視角方塊
    const s = safeInsets(), wpp = 2 * camera.position.distanceTo(controls.target) * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)) / (s.H || 1);
    aim.addScaledVector(V(1, 0, 0).applyQuaternion(camera.quaternion), s.r / 2 * wpp).addScaledVector(V(0, 1, 0).applyQuaternion(camera.quaternion), (s.t - s.b) / 2 * wpp);
  }
  const mv = aim.sub(controls.target);
  camTween = null; camera.position.add(mv); controls.target.add(mv); controls.update();
}



/* ── 顯示模式（同 FR1；材質依部件換成 FR2 的） ── */
let XR = null;
function xrMats() {
  if (XR) return XR;
  const xr = MAT.powder.clone(); xr.transparent = true; xr.opacity = 0.12; xr.depthWrite = false; xr.side = THREE.DoubleSide;
  const xrRaw = MAT.alRaw.clone(); xrRaw.transparent = true; xrRaw.opacity = 0.12; xrRaw.depthWrite = false; xrRaw.side = THREE.DoubleSide;
  const xf = MAT.powderFin.clone(); xf.transparent = true; xf.opacity = 0.22; xf.depthWrite = false;
  const xrad = MAT.radome.clone(); xrad.transparent = true; xrad.opacity = 0.16; xrad.depthWrite = false; xrad.side = THREE.DoubleSide;
  const trad = new THREE.MeshStandardMaterial({ color: 0x9aa3ad, roughness: 0.7, transparent: true, opacity: 0.18, depthWrite: false, side: THREE.DoubleSide });
  return (XR = { xr, xrRaw, xf, xrad, trad });
}
function partOf(o) { while (o.parent && o.parent !== rru) o = o.parent; return o; }
function applyModeTo(root) {
  const m = state.mode, { xr, xrRaw, xf, xrad, trad } = xrMats(), TF = m === 'therm' ? tfEnsure() : null;
  if (m === 'therm') { rru.updateMatrixWorld(true); thermSync(); }
  root.traverse(o => {
    if ((!o.isMesh && !o.isInstancedMesh) || o.userData.secHelper) return;
    if (o.userData.aoSkip) return;   // 天線掃描範圍、基準 0 的線：示意用，不跟著換材質（原本熱分佈時半透明面被換成不透明灰、整塊變黑）
    if (o.userData.mat === undefined) o.userData.mat = o.material;
    const u = o.userData, k = u.kind, real = u.mat || o.material;
    let mat = real;
    if (m === 'therm') {
      if (k === 'fin' || u.therm === 'x') mat = o.geometry && o.geometry.attributes.tv ? (o.geometry.userData.sinkK === 'front' ? MAT.thermF : MAT.therm) : MAT.grey;
      else if (k === 'comp' || k === 'ghost') {
        if (THV.comp === 'temp') mat = u.inst ? compMatOf(o, u.inst) : MAT.grey;
        else { const lv = marginLevel(u.inst && u.inst.row.margin); mat = lv ? LV_MAT[MARGIN_LEVELS.indexOf(lv)] : MAT.grey; }
      }
      else if (k === 'tim') mat = u.inst ? timMatOf(o, u.inst) : real;
      else if (k === 'hole') mat = real;
      else if (k === 'radome') mat = trad;                     // 塑膠天線罩不在熱阻鏈上：淡灰半透明（看得到底下的天線面）
      else {                                                   // 板子（含天線單元、板對板連接器、銅塊）：熱分佈（估）
        const l = TF ? LAYERS.indexOf(partOf(o).name) : -1;
        mat = l >= 0 && TF.tex[l] ? tfMatOf(o, l) : k === 'pcb' ? MAT.greyDk : MAT.grey;
      }
    } else if (m === 'xray') {
      if (k === 'shell') mat = Array.isArray(real) ? real.map(x => x === MAT.powder ? xr : xrRaw) : xr;
      else if (k === 'ped') mat = xrRaw;
      else if (k === 'fin') mat = xf;
      else if (k === 'radome') mat = xrad;
    }
    o.material = mat;
    if (k === 'hole') o.visible = m !== 'xray';
  });
}
function applyMode() {
  const m = state.mode;
  scene.background = m === 'therm' ? bgDark : bgLight;
  floor.material.opacity = m === 'therm' ? 0.4 : 0.28;
  applyModeTo(rru);
  ROOT.querySelectorAll('[data-mode]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.mode === m)));
  $('legend').hidden = m !== 'therm';
  if (m === 'therm') { fillLegend(); asmTherm(); }
  capSync(); thermMarks(); refreshTherm();
  if (SEC.on) fillStackup();
  $('hint').classList.toggle('dark', m === 'therm');
  gtao.blendIntensity = m === 'xray' ? 0.35 : 1;
  updateVis();
}
/* 各部件的溫度範圍（圖例每一列，也給測試讀）：{ k, label, min, max, est, off } */
function thermParts() {
  const g = P.g, F = TFLD, st = F ? F.st : [null, null, null], out = [], v = thermVis(), x1 = g.Btm + P.lay.Lb;
  const sr = (k, s) => { const q = sinkRange(k, s); return [q.lo, q.hi]; };
  const add = (k, label, a, b, est, vis) => out.push({ k, label, min: Math.min(a, b), max: Math.max(a, b), est: !!est, off: !vis });
  add('rbase', '後殼基板 底→頂', ...sr('rear'), false, v.rbase);
  if (P.rear.FH > 0) add('rtip', '後殼鰭尖 底→頂', ...sr('rear', P.rear.FH), false, v.rtip);
  add('fbase', '前蓋 底→頂', ...sr('front'), false, v.fbase);
  if (P.front.FH > 0) add('ftip', '前蓋鰭尖 底→頂', ...sr('front', P.front.FH), false, v.ftip);
  if (v.ts.length) { const tf = v.ts.map(o => timFaces(o)); add('tim', 'TIM 介面', Math.min(...tf.map(f => f.Ta)), Math.max(...tf.map(f => f.Tb)), false, v.tim); }
  const cf = v.cs.map(compFaces).filter(f => isFinite(f.Ta));
  if (cf.length) {
    add('comp', '元件 Tc 散熱面', Math.min(...cf.map(f => f.Ta)), Math.max(...cf.map(f => f.Ta)), false, v.comp);
    add('compj', '元件 另一面（估）', Math.min(...cf.map(f => f.Tb)), Math.max(...cf.map(f => f.Tb)), true, v.comp);
  }
  LAYERS.forEach((k, l) => add(k, LAYER_NAME[k] + '（估）', st[l] ? st[l].min : NaN, st[l] ? st[l].max : NaN, true, v[k]));
  return out;
}
function fillLegend() {
  const lo = T_LO, hi = T_HI, F = TFLD, pc = v => Math.min(1, Math.max(0, (v - lo) / (hi - lo))) * 100;
  $('legend').classList.toggle('fold', THV.fold);
  $('lg-fold').setAttribute('aria-expanded', String(!THV.fold)); $('lg-fold').textContent = THV.fold ? '▸' : '▾';
  { const t = THV.fold ? '展開圖例（各部件的溫度範圍、色階與元件顏色）' : '收合圖例（只留色條）'; $('lg-fold').title = t; $('lg-fold').setAttribute('aria-label', t); }
  ROOT.querySelectorAll('[data-cmap]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.cmap === THV.cmap)));
  ROOT.querySelectorAll('[data-ccol]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.ccol === THV.comp)));
  $('lg-bar').style.background = rampCss();
  const isoS = THV.iso.on ? isoStep() : 0, isoV = [];
  if (isoS > 0) for (let v = Math.ceil(lo / isoS) * isoS; v < hi - 1e-6; v += isoS) if (v > lo + 1e-6) isoV.push(v);
  $('lg-bar').innerHTML = isoV.map(v => '<i class="iso" style="left:' + pc(v).toFixed(2) + '%"></i>').join('');
  $('lg-bar').title = '色階：' + CMAPS[THV.cmap].name + (THV.bands > 0 ? ' · 色帶 ' + THV.bands + ' 段（每段 ' + f1((hi - lo) / THV.bands) + ' °C）' : '') +
    (isoS ? ' · 等溫線每 ' + isoS + ' °C' : '') + '（' + f1(lo) + '～' + f1(hi) + ' °C' + (THV.range ? '，固定範圍' : '') + '）';
  $('lg-ticks').innerHTML = [0, 0.25, 0.5, 0.75, 1].map(u => '<i style="left:' + (u * 100) + '%"></i>').join('') +
    [[0, 'l', f1(lo).replace(/\.0$/, '')], [0.5, '', f1((lo + hi) / 2)], [1, 'r', f1(hi)]].map(([u, c, t]) => '<span class="' + c + '" style="left:' + (u * 100) + '%">' + t + '</span>').join('');
  const vis = thermVis();
  $('lg-scope').textContent = '· ' + (vis.full ? '整機' : vis.names || '顯示中的部件');
  $('lg-scope').title = vis.full ? '整機都顯示：色階＝整機最冷～最熱' : '自動色階只看顯示中的部件（淡色的列沒有顯示、不列入）';
  $('lg-kv').innerHTML = thermParts().map(p => {
    const okv = isFinite(p.min) && isFinite(p.max), one = okv && p.max - p.min < 0.05, off = p.off ? ' off' : '';
    const val = !okv ? '—' : (one ? f1(p.min) : f1(p.min) + '→' + f1(p.max)) + (p.max > hi + 0.05 && !p.off ? '<em class="lg-ov" title="超出色階上限 ' + f1(hi) + ' °C：超出的地方塗最熱那一格（「熱分佈」分頁可以把範圍固定、拉高上限）">▲</em>' : '');
    const sp = okv ? '<b style="left:' + pc(p.min).toFixed(1) + '%;width:' + Math.max(0, pc(p.max) - pc(p.min)).toFixed(1) + '%"></b>' : '';
    const tt = p.off ? ' title="沒有顯示：不列入自動色階範圍"' : p.k === 'compj' ? ' title="估計的上限（≈Tj）：不列入自動色階範圍，超出的地方塗最熱那一格"' : '';
    return '<span class="lg-k' + (p.est ? ' est' : '') + off + '"' + tt + '>' + p.label + '</span><i class="lg-sp' + (p.est ? ' est' : '') + off + '" data-k="' + p.k + '" aria-hidden="true">' + sp + '</i><span class="lg-v' + off + '"' + tt + '>' + val + '</span>';
  }).join('');
  $('lg-lv').hidden = THV.comp !== 'lv';
  $('lg-lv').innerHTML = MARGIN_LEVELS.map(l => '<span style="background:' + l.mk + '">' + l.label + '</span>').join('');
  const fx = THV.range ? '固定範圍 ' + f1(lo) + '～' + f1(hi) + '（自動 ' + f1(T_AUTO[0]) + '～' + f1(T_AUTO[1]) + '），超出塗兩端的顏色 · '
    : vis.full ? '' : '色階只看顯示中的部件（淡色的列不列入）· ';
  $('lg-note').textContent = !F ? '⚠ 三片板子（RF／Digital／PWR）的估計沒有算出來（灰色）'
    : fx + (THV.comp === 'lv' ? '元件＝裕度分級（不是溫度）· ' : '元件：散熱面＝Tc、另一面≈Tj（▲＝超出色階上限）· ') + '實線＝工具的計算 · 虛線＝估計（游標停在上面看溫度）';
  $('lg-help').innerHTML = tfHelpHtml();
  legendFit();
}
/* 圖例跟右上角的視角方塊＋平移鍵疊在一起（畫面矮：17 吋筆電、125% 縮放）→ 移到那一欄的左邊 */
function legendFit() {
  const lg = $('legend'), vc = $('vcube'); if (!lg || lg.hidden || !vc) return;
  lg.style.right = '';
  const sr = stage.getBoundingClientRect(), cr = vc.getBoundingClientRect();
  let lr = lg.getBoundingClientRect();
  if (cr.height > 0 && lr.height > 0 && lr.top < cr.bottom + 8 && lr.right > cr.left - 8) { lg.style.right = Math.round(sr.right - cr.left + 10) + 'px'; lr = lg.getBoundingClientRect(); }
  const su = $('stackup');                                  // 剖面的疊層面板（在視角方塊左邊）也會疊到 → 再往左移
  if (su && !su.hidden) { const r = su.getBoundingClientRect();
    if (r.height > 0 && lr.top < r.bottom + 8 && lr.bottom > r.top - 8 && lr.right > r.left - 8 && lr.left < r.right + 8) lg.style.right = Math.round(sr.right - r.left + 10) + 'px'; }
}

/* ── 熱分佈的後處理（「熱分佈」分頁）：最高溫標記、探針（同 FR1） ── */
const PART_OF = { front: () => FRONT, dg: () => DG, rf: () => RF, pw: () => PW, rear: () => REAR };
/* 模型上一點的位置（探針存這個，重建後重新算溫度）：{ k, part, p:[x,y,z] 部件座標, ck } —— 沒有溫度的地方（孔、灰色的天線罩）回 null */
function thermLoc(h) {
  const part = partOf(h.object); if (!part || part === rru || !PART_OF[part.name]) return null;
  const lp = part.worldToLocal(h.point.clone()), p = [lp.x, lp.y, lp.z], u = h.object.userData;
  let x = h.object; while (x && x !== rru && !(x.userData && x.userData.inst)) x = x.parent;
  if (x && x !== rru && x.userData.inst && x.userData.inst.row && (u.kind === 'comp' || u.kind === 'ghost')) return { k: 'comp', part: part.name, p, ck: x.userData.inst.key };
  if (u.kind === 'tim' && u.inst) return { k: 'tim', part: part.name, p, ck: u.inst.key };
  if (u.kind === 'hole' || u.kind === 'radome' || u.kind === 'tim') return null;
  if (part.name === 'rear' || part.name === 'front') return u.kind === 'fin' ? { k: 'fin', part: part.name, p } : u.therm === 'x' ? { k: 'base', part: part.name, p } : null;
  return { k: part.name, part: part.name, p };
}
function thermEval(q) {
  const [x, y, z] = q.p, g = P.g;
  if (q.k === 'comp') {
    const o = LAY.inst.find(i => i.key === q.ck);
    if (o) {
      const f = compFaces(o), fc = faceOf(o), nm = o.row.name + (o.row.qty > 1 ? ' #' + (o.i + 1) : '');
      if (!f.calc) return { T: f.Ta, name: nm, sub: '不發熱：底下板子的估計', est: true };
      const s = Math.abs(f.yb - f.ya) > 1e-4 ? Math.min(1, Math.max(0, (y - f.ya) / (f.yb - f.ya))) : 0;
      return { T: compTempAt(o, y), name: nm, sub: s < 0.05 ? 'Tc ' + fc.l + '（工具的計算）' : s > 0.95 ? fc.far + (o.row.r2 && o.row.r2.on ? '（2R，工具的計算）' : ' ≈Tj（估）') : '本體 ' + fc.l + '→' + fc.far + ' ' + Math.round(s * 100) + '%（估）', est: s >= 0.05 };
    }
    return { T: tfAt(LAYERS.indexOf(q.part), x, z), name: LAYER_NAME[q.part] || '板子', sub: '元件已不在這裡 · 估計', est: true };
  }
  if (q.k === 'tim') {
    const o = LAY.inst.find(i => i.key === q.ck);
    if (o && hasTim(o)) { const f = timFaces(o), s = Math.abs(f.yb - f.ya) > 1e-4 ? Math.min(1, Math.max(0, (y - f.ya) / (f.yb - f.ya))) : 0;
      return { T: timTempAt(o, y), name: o.row.name + (o.row.qty > 1 ? ' #' + (o.i + 1) : '') + ' TIM', sub: (s < 0.05 ? '貼凸台那一面' : s > 0.95 ? '貼元件那一面' : '凸台→元件 ' + Math.round(s * 100) + '%') + ' · 工具的計算', est: false }; }
    return { T: rootT(q.part === 'front' ? 'front' : 'rear', x, z), name: 'TIM', sub: '元件已不在這裡 · 基板溫度', est: false };
  }
  if (q.k === 'fin') { const s = q.part === 'rear' ? LAY.yBase0 - y : y - LAY.yFC1; return { T: finT(q.part, x, s, z), name: SINK_NAME[q.part] + '鰭片', sub: '離基板 ' + f1(Math.max(0, s)) + ' mm · 工具的計算', est: false }; }
  if (q.k === 'base') return { T: rootT(q.part, x, z), name: SINK_NAME[q.part], sub: '距底端 ' + f1(x - g.Btm) + ' mm · 工具的計算', est: false };
  const l = LAYERS.indexOf(q.k);
  return { T: TFLD && l >= 0 && TFLD.V[l] ? tfAt(l, x, z) : NaN, name: LAYER_NAME[q.k] || q.k, sub: '估計', est: true };
}
/* 最高溫：元件（另一面 ≈Tj）、後殼／前蓋基板（頂端）、三片板子（估）各一個 */
function thermMax() {
  if (!P || !LAY) return [];
  const g = P.g, out = [], vis = thermVis(), x1 = g.Btm + P.lay.Lb;
  let best = null;
  vis.cs.forEach(o => { const f = compFaces(o); if (isFinite(f.Tb) && (!best || f.Tb > best.f.Tb)) best = { o, f }; });
  if (best) { const o = best.o, fc = faceOf(o);
    out.push({ k: 'comp', name: o.row.name + (o.row.qty > 1 ? ' #' + (o.i + 1) : ''), T: best.f.Tb, sub: (best.f.Tb - best.f.Ta > 0.05 ? fc.far + (best.o.row.r2 && best.o.row.r2.on ? '（2R）' : ' ≈Tj（估）') + '· Tc ' + fc.l + ' ' + f1(best.f.Ta) : 'Tc ' + fc.l + '（Rjc＝0：兩面一樣）'), est: best.f.Tb - best.f.Ta > 0.05, part: o.part, pos: V(o.x, best.f.yb, o.z), off: !vis.comp }); }
  const br = sinkRange('rear'), bf = sinkRange('front'), at = q => q.z == null ? '頂端（離 I/O 最遠）' : '最熱的熱源下方（含基座擴散）';
  out.push({ k: 'rbase', name: '後殼基板', T: br.hi, sub: at(br) + '· 工具的計算', est: false, part: 'rear', pos: V(br.x, LAY.yCavR, br.z == null ? P.lay.W / 2 : br.z), off: !vis.rbase });
  out.push({ k: 'fbase', name: '前蓋', T: bf.hi, sub: at(bf) + '· 工具的計算', est: false, part: 'front', pos: V(bf.x, LAY.yFC1, bf.z == null ? LAY.wall + 4 : bf.z), off: !vis.fbase });
  const F = TFLD && TFLD.seq === TF_SEQ ? TFLD : null;
  if (F) LAYERS.forEach((k, l) => {
    const v = F.T[l]; if (!v) return;
    let im = -1; for (let c = 0; c < v.length; c++) if (v[c] === v[c] && (im < 0 || v[c] > v[im])) im = c;
    if (im < 0) return;
    const i = im % F.nx, j = Math.floor(im / F.nx), x = (i + 0.5) * F.dx, z = (j + 0.5) * F.dz, b = LAY.boards[k];
    out.push({ k, name: LAYER_NAME[k], T: v[im], sub: '距底端 ' + f1(x - g.Btm) + ' · 距左緣 ' + f1(z - g.Left) + ' mm · 估計', est: true, part: k, pos: V(x, b.y1, z), off: !vis[k] });
  });
  return out;
}
let MK = [], PRB = [], PRB_N = 0;
function css2d(grp, pos, html, cls) {
  const el = document.createElement('div'); el.className = cls; el.innerHTML = html;
  const o = new CSS2DObject(el); o.center.set(0.5, 1); o.position.copy(pos); grp.add(o); return o;
}
const dropTags = a => { a.forEach(o => { if (o.parent) o.parent.remove(o); o.element.remove(); }); return []; };
function thermMarks() {
  MK = dropTags(MK);
  const on = state.mode === 'therm' && P && rru, list = on ? thermMax() : [];
  const top = list.reduce((a, q) => !q.off && isFinite(q.T) && (!a || q.T > a.T) ? q : a, null);   // ▲＝顯示中的部件裡最熱的
  if (on && THV.maxMk) list.forEach(q => { const grp = PART_OF[q.part](); if (!grp || !isFinite(q.T) || q.off) return;
    MK.push(css2d(grp, q.pos, '<b>' + (q.est ? '≈' : '') + f1(q.T) + '</b> <small>' + esc(q.name) + '</small>', 'tmk' + (q === top ? ' top' : '') + (q.est ? ' est' : ''))); });
  const dl = $('th-maxl');
  if (dl) dl.innerHTML = !on ? '' : list.map(q => '<dt' + (q.off ? ' class="off" title="沒有顯示（工具列「部件」或模型樹）"' : '') + '>' + (q === top ? '▲ ' : '') + esc(q.name) + '</dt><dd' + (q.off ? ' class="off"' : '') + '>' + (isFinite(q.T) ? (q.est ? '≈ ' : '') + f1(q.T) + ' °C' : '—') + '<small>' + esc(q.sub) + (q.off ? ' · 沒有顯示' : '') + '</small></dd>').join('');
  probesDraw();
}
/* 探針：THV.probes＝[{ n, k, part, p, ck }]；溫度在畫的時候算（重建、換高度之後照樣是那一點的溫度） */
function probesDraw() {
  PRB = dropTags(PRB);
  const on = state.mode === 'therm' && P && rru && LAY;
  if (on) THV.probes.forEach(q => { const grp = PART_OF[q.part] && PART_OF[q.part](); if (!grp) return; const v = thermEval(q);
    PRB.push(css2d(grp, V(q.p[0], q.p[1], q.p[2]), 'P' + q.n + ' ' + (isFinite(v.T) ? (v.est ? '≈' : '') + f1(v.T) : '—'), 'tprb')); });
  const ol = $('th-plist'); if (!ol) return;
  $('th-pn').textContent = THV.probes.length ? THV.probes.length + ' 個' : '';
  $('th-pclr').disabled = !THV.probes.length;
  ol.innerHTML = !on ? '' : THV.probes.map((q, i) => { const v = thermEval(q);
    return '<li><b>P' + q.n + '</b><span title="' + esc(v.name + ' · ' + v.sub) + '">' + esc(v.name) + '<small>' + esc(v.sub) + '</small></span><em>' + (isFinite(v.T) ? (v.est ? '≈ ' : '') + f1(v.T) + ' °C' : '—') + '</em>' +
      '<button type="button" class="ibtn" data-prb="' + i + '" aria-label="刪除探針 P' + q.n + '" title="刪除這個探針">✕</button></li>'; }).join('');
}
/* 標記、探針疊在一起（組裝時 PCB、屏蔽罩、濾波器的最高溫點常在同一個位置附近）→ 由下往上，蓋到的往上推，拉一條線指回那一點 */
function tagSpread() {
  const els = MK.concat(PRB).map(o => o.element).filter(el => el.isConnected && el.style.display !== 'none');
  els.forEach(el => { el.style.marginTop = ''; el.style.removeProperty('--lift'); });
  const rs = els.map(el => ({ el, r: el.getBoundingClientRect() })).sort((a, b) => b.r.bottom - a.r.bottom), done = [];
  rs.forEach(q => {
    let dy = 0;
    for (let k = 0, hit = true; hit && k < 30; k++) { hit = false;
      for (const p of done) if (q.r.left < p.right && q.r.right > p.left && q.r.top - dy < p.bottom + 2 && q.r.bottom - dy > p.top - 2) { dy = q.r.bottom - p.top + 3; hit = true; } }
    if (dy > 0) { q.el.style.marginTop = -dy + 'px'; q.el.style.setProperty('--lift', dy + 'px'); }
    q.el.style.zIndex = String(100000 - done.length);       // 下面的蓋在上面：往上推的標籤拉回來的線從下面那個標籤後面經過（CSS2D 每一格依遠近設的 z-index 在這之前）
    done.push({ left: q.r.left, right: q.r.right, top: q.r.top - dy, bottom: q.r.bottom - dy });
  });
}
/* 剖面開著：被剖掉那一側的標記、探針不顯示（不然會浮在空中） */
const TAG_WP = new THREE.Vector3();
function tagClip() { MK.concat(PRB).forEach(o => { o.visible = !SEC.on || secWorld.distanceToPoint(o.getWorldPosition(TAG_WP)) >= -0.5; }); }
const PRB_MAX = 20;
function probePlacing(on) {
  THV.placing = !!on && state.mode === 'therm';
  stage.classList.toggle('placing', THV.placing);
  const b = $('th-place'); if (b) { b.setAttribute('aria-pressed', String(THV.placing)); b.textContent = THV.placing ? '結束放探針' : '＋ 放探針'; }
  $('hint').textContent = THV.placing ? '放探針：在模型上點一下讀溫度（最多 ' + PRB_MAX + ' 個）· 再按「結束放探針」或 Esc 結束' : state.edit ? HINTS.edit : HINTS.view;
}
function probeAdd(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, acam()); rru.updateMatrixWorld(true);
  const hits = ray.intersectObject(rru, true).filter(h => shown(h.object) && !h.object.userData.secHelper && !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.3) && !(SEC.on && secWorld.distanceToPoint(h.point) < 0));
  const h = hits[0];                                        // TIM 也有溫度（工具的計算）→ 點得到
  const hint = $('th-phint');
  if (!h) return;
  const q = thermLoc(h);
  if (!q) { if (hint) hint.textContent = '這一點沒有溫度（灰色的部件：接頭、孔）。換一個位置點。'; return; }
  if (THV.probes.length >= PRB_MAX) { if (hint) hint.textContent = '最多 ' + PRB_MAX + ' 個探針；先刪掉一些。'; return; }
  q.n = ++PRB_N; THV.probes.push(q);
  if (hint) hint.textContent = PRB_HINT;
  probesDraw();
}
const PRB_HINT = '按「＋ 放探針」後在模型上點一下（可以連續放，最多 20 個）；再按一次或 Esc 結束。';
/* 「熱分佈」分頁：狀態跟著 THV（這些設定只在這次檢視、不存檔） */
function refreshTherm() {
  if (!$('pn-therm')) return;
  const on = state.mode === 'therm';
  $('th-off').hidden = on;
  ROOT.querySelectorAll('[data-tband]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.tband === '1') === (THV.bands > 0))));
  $('th-bn').value = String(THV.bandN); $('th-bn').disabled = !(THV.bands > 0);
  ROOT.querySelectorAll('[data-tiso]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.tiso === '1') === THV.iso.on)));
  $('th-is').value = String(THV.iso.step); $('th-is').disabled = !THV.iso.on;
  if (THV.iso.on && !THV.iso.step) $('th-is').options[0].textContent = '自動（' + isoStep() + ' °C）'; else $('th-is').options[0].textContent = '自動';
  ROOT.querySelectorAll('[data-trng]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.trng === '1') === !!THV.range)));
  [['th-lo', T_LO], ['th-hi', T_HI]].forEach(([id, v]) => { const el = $(id); el.disabled = !THV.range; if (document.activeElement !== el) el.value = f1(v); });
  $('th-rng').textContent = THV.range ? '固定 ' + f1(T_LO) + '～' + f1(T_HI) + ' °C（自動是 ' + f1(T_AUTO[0]) + '～' + f1(T_AUTO[1]) + '）；超出範圍的地方塗兩端的顏色。'
    : '自動：' + f1(T_AUTO[0]) + '～' + f1(T_AUTO[1]) + ' °C（' + (thermVis().full ? '整機' : '顯示中的部件' + (state.solo ? '（' + thermVis().names + '）' : '')) + '最冷～最熱；元件另一面 ≈Tj 不列入，超出的塗最熱那一格）。' +
      '只看某幾個部件：工具列「部件」選那幾件，色階跟著拉開。比較兩個方案時改成「固定」。';
  ROOT.querySelectorAll('[data-tmax]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.tmax === '1') === THV.maxMk)));
  ROOT.querySelectorAll('[data-tsec]').forEach(b => b.setAttribute('aria-pressed', String((b.dataset.tsec === '1') === THV.secT)));
  $('th-secn').textContent = !SEC.on ? '工具列「剖面」打開時，切面' + (THV.secT ? '依溫度上色（跟模型同一個色階）。' : '照材質畫斜線。')
    : THV.secT ? '切面依溫度上色中：殼體基板、三片板子沿厚度方向同一個溫度；鰭片沿高度、元件沿本體高度有溫差。' : '切面照材質畫斜線（疊層顏色）。';
  $('th-place').disabled = !on;
  if (!on && THV.placing) probePlacing(false);
}
function thermSet(fn) { fn(); if (P && LAY) { tfRange(); thermRecolor(); } refreshTherm(); }
ROOT.querySelectorAll('[data-tband]').forEach(b => b.addEventListener('click', () => thermSet(() => { THV.bands = b.dataset.tband === '1' ? THV.bandN : 0; })));
$('th-bn').addEventListener('change', e => thermSet(() => { THV.bandN = parseInt(e.target.value, 10) || 10; if (THV.bands > 0) THV.bands = THV.bandN; }));
ROOT.querySelectorAll('[data-tiso]').forEach(b => b.addEventListener('click', () => thermSet(() => { THV.iso.on = b.dataset.tiso === '1'; })));
$('th-is').addEventListener('change', e => thermSet(() => { THV.iso.step = parseFloat(e.target.value) || 0; }));
ROOT.querySelectorAll('[data-trng]').forEach(b => b.addEventListener('click', () => thermSet(() => {
  if (b.dataset.trng === '1') { if (!THV.range) THV.range = { lo: Math.floor(T_LO * 2) / 2, hi: Math.ceil(T_HI * 2) / 2 }; } else THV.range = null; })));
['th-lo', 'th-hi'].forEach(id => $(id).addEventListener('change', () => {
  const lo = parseFloat($('th-lo').value), hi = parseFloat($('th-hi').value);
  thermSet(() => { if (THV.range && isFinite(lo) && isFinite(hi) && hi > lo) THV.range = { lo, hi }; });   // 不合理（空白、上限 ≤ 下限）→ 放回原值
  $('th-lo').value = f1(T_LO); $('th-hi').value = f1(T_HI);   // 游標還在欄位裡時 refreshTherm 不會覆寫 → 這裡直接寫回（不合理的值不留在畫面上）
}));
ROOT.querySelectorAll('[data-tmax]').forEach(b => b.addEventListener('click', () => { THV.maxMk = b.dataset.tmax === '1'; thermMarks(); refreshTherm(); }));
ROOT.querySelectorAll('[data-tsec]').forEach(b => b.addEventListener('click', () => { THV.secT = b.dataset.tsec === '1'; capSync(); refreshTherm(); if (SEC.on) fillStackup(); }));
$('th-go').addEventListener('click', () => { modeSet('therm'); });
$('th-place').addEventListener('click', () => probePlacing(!THV.placing));
$('th-pclr').addEventListener('click', () => { THV.probes = []; PRB_N = 0; $('th-phint').textContent = PRB_HINT; probesDraw(); });
$('th-plist').addEventListener('click', e => { const b = e.target.closest('[data-prb]'); if (!b) return; THV.probes.splice(+b.dataset.prb, 1); if (!THV.probes.length) PRB_N = 0; probesDraw(); });


/* ── 剖面（CAD 式剖切：模板緩衝補出實心切面＋疊層） ── */
const SEC = { on: false, axis: 'x', pos: null, helpers: [], caps: [] };
const secLocal = new THREE.Plane(), secWorld = new THREE.Plane();
function stencilMat(side, op) {
  return new THREE.MeshBasicMaterial({ depthWrite: false, depthTest: false, colorWrite: false, stencilWrite: true, stencilFunc: THREE.AlwaysStencilFunc, side, stencilFail: op, stencilZFail: op, stencilZPass: op });
}
const ST_BACK = stencilMat(THREE.BackSide, THREE.IncrementWrapStencilOp), ST_FRONT = stencilMat(THREE.FrontSide, THREE.DecrementWrapStencilOp);
function hatchTex(bg, fg) {
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  x.fillStyle = bg; x.fillRect(0, 0, 64, 64); x.strokeStyle = fg; x.lineWidth = 4;
  for (let i = -64; i < 128; i += 16) { x.beginPath(); x.moveTo(i, 64); x.lineTo(i + 64, 0); x.stroke(); }
  const t = new THREE.CanvasTexture(c); t.wrapS = t.wrapT = THREE.RepeatWrapping; t.colorSpace = THREE.SRGBColorSpace; return t;
}
const SEC_GROUPS = [   // 依序畫，後畫的蓋住先畫的（元件蓋在最上）
  { k: 'rad', bg: '#ece8dc', fg: '#d6d0bf' }, { k: 'alR', bg: '#bcc3cb', fg: '#a2abb5' }, { k: 'alF', bg: '#c9cfd6', fg: '#aeb6c0' },
  { k: 'pcbrf', bg: '#2f7a52', fg: '#27694a' }, { k: 'pcbdg', bg: '#2f5f8a', fg: '#284f74' }, { k: 'pcbpw', bg: '#8a4636', fg: '#743a2d' },
  { k: 'comprf', bg: '#40444b', fg: '#33363c' }, { k: 'compdg', bg: '#40444b', fg: '#33363c' }, { k: 'comppw', bg: '#40444b', fg: '#33363c' }];
const CAP = 4000, capMats = {};
SEC_GROUPS.forEach(gp => { const t = hatchTex(gp.bg, gp.fg); t.repeat.set(CAP / 20, CAP / 20);
  capMats[gp.k] = new THREE.MeshBasicMaterial({ map: t, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp }); });
function secClear() {
  SEC.helpers.forEach(h => h.parent && h.parent.remove(h)); SEC.helpers = [];
  SEC.caps.forEach(c => { holder.remove(c); c.geometry.dispose(); }); SEC.caps = [];
}
function secBuild() {
  secClear();
  let order = -100;
  SEC_GROUPS.forEach(gp => {
    const ms = []; rru.traverse(o => { if ((o.isMesh || o.isInstancedMesh) && o.userData.sec === gp.k && !o.userData.secHelper) ms.push(o); });
    ms.forEach(m => [ST_BACK, ST_FRONT].forEach(mat => {
      let h;
      if (m.isInstancedMesh) { h = new THREE.InstancedMesh(m.geometry, mat, m.count); h.instanceMatrix = m.instanceMatrix; }
      else h = new THREE.Mesh(m.geometry, mat);
      h.renderOrder = order; h.userData = { secHelper: true }; h.raycast = () => {};
      m.add(h); SEC.helpers.push(h);
    }));
    const cap = new THREE.Mesh(new THREE.PlaneGeometry(CAP, CAP), capMats[gp.k]);
    cap.renderOrder = order + 1; cap.userData = { secHelper: true, gk: gp.k }; cap.raycast = () => {};
    cap.onBeforeRender = capBeforeRender; cap.onAfterRender = r => r.clearStencil();
    holder.add(cap); SEC.caps.push(cap);
    order += 2;
  });
  fillStackup();
  secPlace();
}
function secDefault() {
  const o = LAY.inst.find(q => q.row.name === P.bn) || null;
  return o ? (SEC.axis === 'z' ? o.z : o.x) : (SEC.axis === 'z' ? P.lay.W / 2 : P.lay.L / 2);
}
function secPlace() {
  const max = SEC.axis === 'z' ? P.lay.W : P.lay.L;
  if (SEC.pos == null || SEC.pos <= 0 || SEC.pos >= max) SEC.pos = secDefault();
  const c = SEC.pos;
  if (SEC.axis === 'z') secLocal.set(V(0, 0, -1), c); else secLocal.set(V(-1, 0, 0), c);
  SEC.caps.forEach(cap => { cap.rotation.set(0, SEC.axis === 'z' ? 0 : Math.PI / 2, 0);
    if (SEC.axis === 'z') cap.position.set(P.lay.L / 2, 0, c - 0.05); else cap.position.set(c - 0.05, 0, P.lay.W / 2); });
  if (SEC.on) { holder.updateMatrixWorld(true); secWorld.copy(secLocal).applyMatrix4(holder.matrixWorld); renderer.clippingPlanes = [secWorld]; }
  const inp = $('sec-pos'); inp.max = max; inp.value = c;
  const near = LAY.inst.filter(o => Math.abs((SEC.axis === 'z' ? o.z : o.x) - c) < (SEC.axis === 'z' ? o.bW : o.bL) / 2).map(o => o.row.name);
  $('sec-val').textContent = (SEC.axis === 'z' ? '距左側 ' : '距底端 ') + f1(c) + ' mm' + (near.length ? ' · 切過 ' + [...new Set(near)].slice(0, 2).join('、') : '');
  ROOT.querySelectorAll('[data-sax]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.sax === SEC.axis)));
  capSync();                                              // 熱分佈：元件切面的溫度跟著剖面位置
  updateVis();
}
/* 疊層（由上到下＝前蓋到後殼）：剖面旁的 2D 面板，色塊＝切面的斜線顏色；寫出每一段的來源 */
function fillStackup() {
  const st = P.stack, th = P.th, lay = P.lay, R = P.rear, F = P.front;
  const hatch = k => { const gp = SEC_GROUPS.find(q => q.k === k); return gp ? 'repeating-linear-gradient(135deg,' + gp.bg + ' 0 4px,' + gp.fg + ' 4px 6px)' : 'transparent'; };
  // 殼體（後腔＝基座 → 後殼開口、前腔＝開口 → 前蓋內面）裡面照實際位置列出板子與空隙，每一段寫出離基座多高（基準 0＝後殼基座內面）
  const up = y => y - LAY.yCavR, B = LAY.boards, rng = (a, b) => '離基座 ' + f1(up(a)) + '～' + f1(up(b));
  const items = [{ k: 'pcbrf', n: 'RF 板（天線面朝前蓋）', y0: B.rf.y0, y1: B.rf.y1, v: f2(B.rf.t) }];
  const dgPw = [B.dg].concat(hasPw() ? [B.pw] : []), dgN = hasPw() ? 'Digital＋PWR 板（同一水平）' : 'Digital 板（含 PWR）';
  const dv = f2(B.dg.t) + (hasPw() && Math.abs(B.pw.t - B.dg.t) > 0.01 ? '／' + f2(B.pw.t) : '');
  if (isFlat()) { items[0] = { k: 'pcbrf', n: 'RF＋' + dgN.replace(/（同一水平）/, '') + '（同一層）', y0: Math.min(B.rf.y0, ...dgPw.map(b => b.y0)), y1: Math.max(B.rf.y1, ...dgPw.map(b => b.y1)), v: f2(th.rf) + '／' + dv }; }
  else items.push({ k: 'pcbdg', n: dgN, y0: Math.min(...dgPw.map(b => b.y0)), y1: Math.max(...dgPw.map(b => b.y1)), v: dv });
  items.sort((a, b) => b.y1 - a.y1);
  const inner = []; let yy = LAY.yFC;
  items.forEach((it, i) => {
    const gap = yy - it.y1;
    if (gap > 0.01) inner.push(['', i === 0 ? '空隙' : '連接器高度', f1(gap), i === 0 ? (plasticFront() ? '罩內面' : '前蓋內面') + ' → ' + it.n.replace(/（.*$/, '') + ' · ' + rng(it.y1, yy) : 'fr2_b2b · ' + rng(it.y1, yy), 'param']);
    inner.push([it.k, it.n, it.v, '板厚 · ' + rng(it.y0, it.y1), 'param']);
    yy = it.y0;
  });
  if (yy - LAY.yCavR > 0.01 || st.baseH >= 0) inner.push(['', 'PCB離下蓋內壁高', f1(yy - LAY.yCavR), 'fr2_base_h · 最底下那片板子 → 下蓋內壁（基準 0）' + (LAY.pockets && LAY.pockets.length ? ' · 基座凹槽 ' + LAY.pockets.length + ' 個' : '') + (LAY.bosses.length ? ' · 鰭片側補肉 ' + LAY.bosses.length + ' 處' : ''), 'param']);
  const rows = [
    ['alF', plasticFront() ? '塑膠天線罩' : '前蓋鰭片', plasticFront() ? f1(lay.radT) : f1(F.FH), plasticFront() ? '單面散熱 · 罩厚' : '計算結果 · 窗旁斜切', 'param'],
    ...(plasticFront() ? [] : [['alF', '前蓋基座', st.fcT, 'fr2_fc_t · 塑膠窗開口', 'param']]),
    ['', '── 殼體內部：後腔 ' + f1(st.cavR) + '（基座 → 開口）＋ ' + (plasticFront() ? '罩的腔 ' : '前腔 ') + f1(st.cavFin) + '（開口 → 內面）', '', '後殼開口離基座 ' + f1(up(LAY.yRim)), 'param'],
    ...inner,
    ['alR', '後殼基座', st.tBase, 't_base · 內面＝下蓋內壁（基準 0）', 'param'],
    ['alR', '後殼鰭片', f1(R.FH), '計算結果', 'param']];
  if (state.pflip) rows.reverse();
  $('stackup').innerHTML = '<h3>疊層（上 → 下' + (state.pflip ? '，翻轉中' : '') + '）</h3>' + rows.map(([k, n, v, src, t]) =>
    '<div class="su-row"><i style="background:' + (k ? hatch(k) : 'transparent') + (k ? '' : ';border:1px dashed var(--t-prov)') + '"></i><span>' + n + '</span><b>' + v + '</b><em class="' + t + '">' + src + '</em></div>').join('') +
    (lay.win ? '<div class="su-sum">天線罩：離天線面 ' + f1(lay.radGap) + ' · 厚 ' + f1(lay.radT) + '（塑膠窗 ' + f0(lay.win.x1 - lay.win.x0) + ' × ' + f0(lay.win.z1 - lay.win.z0) + '）</div>' : '') +
    '<div class="su-sum">整機高 H ' + f1(LAY.yTop - LAY.yBot) + ' mm</div>' +
    (state.mode === 'therm' && THV.secT ? '<div class="su-sum">熱分佈：切面顏色＝溫度（色階同圖例；左邊色塊是材質）</div>' : '');
}
function secToggle(on) {
  if (on && state.st === 'flat') applyState('asm');
  SEC.on = on; $('t-sec').setAttribute('aria-pressed', String(on)); $('secbar').hidden = !on;
  if (on) { secBuild(); gtao.enabled = false; frame(SEC.axis === 'z' ? 'secz' : 'secx'); }
  else { secClear(); renderer.clippingPlanes = []; gtao.enabled = true; }
  floor.visible = !on; contacts.forEach(c => { c.material.opacity = on ? 0 : 1; });
  updateVis(); refreshTherm();
}
const CAP_PART = { alR: 'rear', alF: 'front', rad: 'front', pcbrf: 'rf', pcbdg: 'dg', pcbpw: 'pw', comprf: 'rf', compdg: 'dg', comppw: 'pw' };
const CAP_COMPILE = function (sh) {
  const u = this.userData.cap; thermUni(sh); Object.assign(sh.uniforms, u);
  sh.vertexShader = 'varying vec3 vCapW;\n' + sh.vertexShader.replace('#include <begin_vertex>', '#include <begin_vertex>\n  vCapW = ( modelMatrix * vec4( transformed, 1.0 ) ).xyz;');
  sh.fragmentShader = THERM_GLSL + 'uniform float capMode;\nuniform float capSg;\nuniform mat4 capToPart;\nuniform sampler2D capMap;\nuniform vec4 capRect;\nuniform float capOff;\nuniform vec4 capH0;\nuniform vec4 capH1;\nuniform vec4 capU;\nuniform sampler2D spMap;\nuniform vec2 spLW;\nvarying vec3 vCapW;\n' +
    'float capCosh( float a ) { return 0.5 * ( exp( a ) + exp( -a ) ); }\n' +
    sh.fragmentShader.replace('#include <color_fragment>', '#include <color_fragment>\n' +
    '  vec3 cp = ( capToPart * vec4( vCapW, 1.0 ) ).xyz;\n  float T;\n' +
    '  if ( capMode < 0.5 ) {\n    float tb = capH0.x + clamp( cp.x - capH0.y, 0.0, capH0.z ) * capH0.w + texture2D( spMap, cp.xz / spLW ).r, s = clamp( ( cp.y - capH1.w ) * capSg, 0.0, capH1.z );\n' +
    '    T = capH1.x + ( tb - capH1.x ) * capCosh( capH1.y * ( capH1.z - s ) ) / capCosh( capH1.y * capH1.z );\n  }\n' +
    '  else if ( capMode < 1.5 ) T = texture2D( capMap, ( cp.xz - capRect.xy ) / capRect.zw ).r + capOff;\n' +
    '  else {\n    vec4 c = texture2D( capMap, vec2( ( ( capU.z > 0.5 ? cp.x : cp.z ) - capU.x ) / ( capU.y - capU.x ), 0.5 ) );\n' +
    '    float d = c.w - c.z, s = abs( d ) > 1e-4 ? clamp( ( cp.y - c.z ) / d, 0.0, 1.0 ) : 0.0;\n    T = mix( c.x, c.y, s );\n  }\n' +
    '  diffuseColor.rgb = rthRGB( T );');
};
const CAP_T = {};
const CAP_CT = {};                               // 元件切面的一維貼圖（剖面位置、重建後重做）
function capTMat(k) {
  if (CAP_T[k]) return CAP_T[k];
  const m = new THREE.MeshBasicMaterial({ color: 0xffffff, side: THREE.DoubleSide, stencilWrite: true, stencilRef: 0, stencilFunc: THREE.NotEqualStencilFunc,
    stencilFail: THREE.ReplaceStencilOp, stencilZFail: THREE.ReplaceStencilOp, stencilZPass: THREE.ReplaceStencilOp });
  m.userData.cap = { capMode: { value: 0 }, capSg: { value: 1 }, capToPart: { value: new THREE.Matrix4() }, capMap: { value: null }, capRect: { value: new THREE.Vector4(0, 0, 1, 1) }, capOff: { value: 0 },
    capH0: { value: new THREE.Vector4() }, capH1: { value: new THREE.Vector4() }, capU: { value: new THREE.Vector4(0, 1, 0, 0) }, ...SP_U[k === 'alF' || k === 'rad' ? 'front' : 'rear'] };
  m.onBeforeCompile = CAP_COMPILE; m.customProgramCacheKey = () => 'rru3dfr2-cap-2';
  return (CAP_T[k] = m);
}
/* 元件切面（每一片板子一張）：沿切面水平方向 512 格，每格記切到的那一顆的 (Ta, Tb, ya, yb) */
function capCompTex(part) {
  if (CAP_CT[part]) { CAP_CT[part].dispose(); CAP_CT[part] = null; }
  const N = 512, ax = SEC.axis, c = SEC.pos, U = ax === 'z' ? P.lay.L : P.lay.W, d = new Float32Array(N * 4), has = new Uint8Array(N);
  const cut = LAY.inst.filter(o => o.part === part && (ax === 'z' ? Math.abs(o.z - c) < o.bW / 2 + 0.5 : Math.abs(o.x - c) < o.bL / 2 + 0.5)).map(o => ({ o, f: compFaces(o) })).filter(q => isFinite(q.f.Ta));
  for (let i = 0; i < N; i++) {
    const u = (i + 0.5) / N * U, q = cut.find(({ o }) => ax === 'z' ? Math.abs(u - o.x) <= o.bL / 2 + 0.5 : Math.abs(u - o.z) <= o.bW / 2 + 0.5);
    if (q) { d.set([q.f.Ta, q.f.Tb, q.f.ya, q.f.yb], i * 4); has[i] = 1; }
  }
  for (let pass = 0; pass < 2; pass++) for (let n = 0; n < N; n++) {
    const i = pass ? N - 1 - n : n, j = pass ? i + 1 : i - 1;
    if (!has[i] && j >= 0 && j < N && has[j]) { d.copyWithin(i * 4, j * 4, j * 4 + 4); has[i] = 2; }
  }
  const t = new THREE.DataTexture(d, N, 1, THREE.RGBAFormat, THREE.FloatType);
  t.magFilter = t.minFilter = THREE.NearestFilter; t.needsUpdate = true;
  return (CAP_CT[part] = t);
}
/* 切面要用溫度還是材質斜線：熱分佈模式＋剖面上色＝溫度。殼體（後殼、前蓋）＝基板溫度＋1D 鰭片方程式（後殼的鰭片往 −y、前蓋往 +y）；
   板子＝熱場貼圖；元件＝散熱面 Tc → 另一面 ≈Tj */
function capSync() {
  if (!SEC.caps.length) return;
  const on = state.mode === 'therm' && THV.secT && P && LAY, F = on ? tfEnsure() : null;
  if (on) {
    [['alR', 'rear', LAY.yBase0, -1], ['alF', 'front', LAY.yFC1, 1], ['rad', 'front', LAY.yFC1, 1]].forEach(([gk, k, y0, sg]) => {
      const q = P[k], tf = finTf(k), m = q.h > 0 && q.k_fin > 0 && q.FH > 0 ? Math.sqrt(2 * q.h / (q.k_fin * tf / 1000)) / 1000 : 0, u = capTMat(gk).userData.cap;
      u.capH0.value.set(q.THB, P.g.Btm, P.lay.Lb, P.g.Slope); u.capH1.value.set(P.g.T_amb, m, (q.FH > 0 ? q.FH : 0) + tf / 2, y0); u.capSg.value = sg; u.capMode.value = 0;
    });
    LAYERS.forEach(p => { const u = capTMat('comp' + p).userData.cap; u.capMode.value = 2; u.capMap.value = capCompTex(p); u.capU.value.set(0, SEC.axis === 'z' ? P.lay.L : P.lay.W, SEC.axis === 'z' ? 1 : 0, 0); });
  }
  SEC.caps.forEach(cap => {
    const k = cap.userData.gk; let use = false;
    if (on && k !== 'rad') {
      const u = capTMat(k).userData.cap;
      if (k === 'alR' || k === 'alF' || k.startsWith('comp')) use = true;
      else if (k.startsWith('pcb')) { const l = LAYERS.indexOf(k.slice(3)); if (F && F.tex[l]) { u.capMode.value = 1; u.capMap.value = F.tex[l]; u.capRect.value.set(0, 0, F.L, F.W); u.capOff.value = F.off[l]; use = true; } }
    }
    cap.material = use ? capTMat(k) : capMats[k];
  });
}
/* 每一格切面在畫之前，把「世界 → 所屬部件」的矩陣交給著色器（部件在爆炸／翻轉中會動） */
function capBeforeRender(r, s, c, geo, mat) {
  const u = mat.userData && mat.userData.cap; if (!u) return;
  const part = PART_OF[CAP_PART[this.userData.gk]](); if (!part) return;
  u.capToPart.value.copy(part.matrixWorld).invert();
}


/* ── 側欄 ── */
const TAGS = { param: '參數', data: '元件表', ait: 'AI-Thermal', deco: '示意', prov: '暫定', edit: '可編輯' };
const tg = k => '<span class="tag ' + k + '">' + TAGS[k] + '</span>';
let TAB = 'comp';
const TABS = ['comp', 'bf', 'io', 'stk', 'fin', 'therm', 'asm', 'model'];
function setTab(t) {
  TAB = t;
  ROOT.querySelectorAll('[data-tab]').forEach(b => b.setAttribute('aria-selected', String(b.dataset.tab === t)));
  TABS.forEach(k => { $('pn-' + k).hidden = k !== t; });
  updateTags();
}
function renderPanels() { renderComp(); refreshPanels(); }
function refreshPanels() { if (compSig() !== COMP_SIG) renderComp(); refreshComp(); refreshPorts(); renderBf(); renderStk(); renderFin(); refreshAsm(); refreshTherm(); buildTree(); fillPanels(); }
let COMP_SIG = '';
const compSig = () => LAY ? LAY.inst.map(o => o.key + (o.bf ? 'b' : '')).join('|') + '|' + LAYERS.map(k => LAY.boards[k] ? LAY.boards[k].sink : '-').join(',') : '';
const CEXP = new Set();
const EYE = '<svg class="e-on" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M1.5 8s2.4-4.3 6.5-4.3S14.5 8 14.5 8s-2.4 4.3-6.5 4.3S1.5 8 1.5 8z"/><circle cx="8" cy="8" r="1.9"/></svg>' +
  '<svg class="e-off" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M2.8 5.6C2 6.6 1.5 8 1.5 8s2.4 4.3 6.5 4.3c1.1 0 2.1-.3 2.9-.8M6.2 3.9c.6-.1 1.2-.2 1.8-.2 4.1 0 6.5 4.3 6.5 4.3s-.5 1-1.4 2"/><path d="M2 2l12 12"/></svg>';
const eyeBtn = (cls, lab) => '<button type="button" class="ibtn eye ' + cls + '" aria-pressed="false" aria-label="在 3D 隱藏 ' + lab + '">' + EYE + '</button>';
function stepHtml(key, lab) {
  return '<div class="stp" data-k="' + esc(key) + '"><button type="button" class="ibtn" data-step="-1" title="往左 1 mm（Shift＝10 mm）" aria-label="' + lab + ' 往左">◀</button>' +
    '<input class="fld c-w" type="text" inputmode="decimal" autocomplete="off" aria-label="' + lab + ' 橫向位置 (mm，距板子左緣)">' +
    '<button type="button" class="ibtn" data-step="1" title="往右 1 mm（Shift＝10 mm）" aria-label="' + lab + ' 往右">▶</button></div>';
}
const rowsOf = () => [...new Set(LAY.inst.map(o => o.row))];
const instOf = key => LAY.inst.filter(o => o.row.key === key);
function renderComp() {
  COMP_SIG = compSig();
  const rows = rowsOf();
  let h = '<div class="ch crow"><span>元件</span><span title="＝元件設定的「元件相對高度」（距三片板子最下緣、I/O 端）">相對高度</span><span>橫向（距板子左緣）</span><span></span><span></span></div>';
  LAYERS.forEach(k => {
    const rs = rows.filter(r => instOf(r.key)[0].part === k); if (!rs.length) return;
    h += '<div class="cgrp">' + PART_NAME[k] + (k === 'dg' && !hasPw() ? '（含 PWR）' : '') + ' <b>· 熱往' + SINK_NAME[LAY.boards[k].sink] + '</b></div>';
    rs.forEach(r => {
      const n = esc(r.name), key = esc(r.key), list = instOf(r.key), multi = list.length > 1, bf = !!list[0].bf;
      h += '<div class="cr crow" data-row="' + key + '"><span class="cn">' + eyeBtn('c-eye', n) + '<b title="' + n + '">' + n + '</b><small class="c-sub"></small></span>' +
        (bf ? '<span class="fld lock" title="BF IC 的元件相對高度自動帶最上面那一列（元件設定那一格按 ✂ 可以改成自己填）">自動</span>'
          : '<input class="fld c-h" type="number" step="1" inputmode="decimal" aria-label="' + n + ' 元件相對高度 (mm)，寫回元件設定">') +
        (bf ? '<span class="fld lock" title="BF IC 跟著天線陣列排（「BF IC」分頁）">跟著陣列 ×' + list.length + '</span>'
          : multi ? '<button type="button" class="cx" aria-expanded="false" aria-label="' + n + ' 展開每一顆">×' + list.length + ' ▾</button>' : stepHtml(r.key + '#0', n)) +
        (bf ? '<span></span><span></span>' : '<button type="button" class="ibtn c-rot" aria-pressed="false" aria-label="' + n + ' 水平轉 90°">⟳</button>' +
          '<button type="button" class="ibtn c-r" title="橫向回到自動、轉向回到預設' + (multi ? '、每一顆的 3D 長度位置回到跟著元件相對高度' : '') + '" aria-label="重設 ' + n + '">↺</button>') + '</div>';
      if (multi && !bf) list.forEach((o, i) => { h += '<div class="cr sub crow" data-row="' + key + '" data-i="' + i + '" hidden><span class="cn">' + eyeBtn('c-eye1', n + ' 第 ' + (i + 1) + ' 顆') + '<b>#' + (i + 1) + '</b><small></small></span>' +
        '<input class="fld c-h1" type="number" step="1" inputmode="decimal" title="這一顆在 3D 的長度位置（距三片板子最下緣）。局部環溫（高度 × 0.03）照元件設定的元件相對高度算；參數控制台有選「基座擴散」時，擴散照這個位置算。空白＝跟著元件相對高度" aria-label="' + n + ' 第 ' + (i + 1) + ' 顆的 3D 長度位置 (mm)，空白＝跟著元件相對高度">' +
        stepHtml(r.key + '#' + i, n + ' 第 ' + (i + 1) + ' 顆') + '<button type="button" class="ibtn c-rot1" aria-pressed="false" aria-label="' + n + ' 第 ' + (i + 1) + ' 顆水平轉 90°">⟳</button>' +
        '<button type="button" class="ibtn c-r1" title="這一顆：橫向回到自動、轉向回到預設、3D 長度位置回到跟著元件相對高度" aria-label="重設 ' + n + ' 第 ' + (i + 1) + ' 顆">↺</button></div>'; });
    });
  });
  $('ctab').innerHTML = h;
}
function refreshComp() {
  if (!LAY) return;
  $('comp-cnt').textContent = LAY.inst.length + ' 顆';
  ROOT.querySelectorAll('#f3d-ctab .cr:not(.sub)').forEach(el => {
    const key = el.dataset.row, list = instOf(key); if (!list.length) return;
    const r = list[0].row, o0 = list[0], ch = el.querySelector('.c-h'), sub = el.querySelector('.c-sub');
    if (ch && document.activeElement !== ch) ch.value = isFinite(r.hgt) ? f1(r.hgt) : '';
    sub.textContent = (r.W > 0 ? f2(r.P) + ' W · ' + r.ref + ' ' + f1(r.Tref) + '／' + r.lim : '不發熱') + ' · ' + sideTxt(o0) + (list.some(o => o.overlap) ? ' · ⚠ 重疊' : '') + (list.some(o => o.tall) ? ' · ⚠ 比腔體高' : '') +
      (list.some(o => o.cross.length) ? ' · ⚠ 穿過別的板子' : '') + (list.some(o => o.scan) ? ' · ⚠ 掃描範圍' : '');
    el.title = r.name + '：' + sideTxt(o0) + (o0.bf ? '（BF IC 跟著天線陣列排）' : '');
    el.classList.toggle('ovr', !!o0.ovr);
    const hid = list.filter(o => HIDEI.has('c:' + o.key)).length, eye = el.querySelector('.c-eye');
    eye.setAttribute('aria-pressed', hid === list.length ? 'true' : hid ? 'mixed' : 'false');
    const rot = el.querySelector('.c-rot'); if (rot) rot.setAttribute('aria-pressed', String(list.some(o => o.turn)));
    const cx = el.querySelector('.cx'); if (cx) { const on = CEXP.has(key); cx.setAttribute('aria-expanded', String(on)); cx.classList.toggle('chg', list.some(o => !o.auto || o.ownL));
      ROOT.querySelectorAll('#f3d-ctab .cr.sub[data-row="' + CSS.escape(key) + '"]').forEach(s => { s.hidden = !on; }); }
    el.classList.toggle('sel', !!SELK && list.some(o => 'c:' + o.key === SELK));
  });
  ROOT.querySelectorAll('#f3d-ctab .stp').forEach(st => {
    const [key, i] = st.dataset.k.split('#'), o = LAY.inst.find(q => q.key === st.dataset.k); if (!o) return;
    const inp = st.querySelector('.c-w'); if (document.activeElement !== inp) inp.value = f1(o.z - o.bd.r.z0);
    inp.classList.toggle('chg', !o.auto);
    const row = st.closest('.cr.sub'); if (row) { row.querySelector('.c-eye1').setAttribute('aria-pressed', String(HIDEI.has('c:' + o.key))); row.querySelector('.c-rot1').setAttribute('aria-pressed', String(o.turn)); row.classList.toggle('sel', SELK === 'c:' + o.key);
      const h1 = row.querySelector('.c-h1'); if (h1 && document.activeElement !== h1) { h1.value = o.ownL ? f1(o.h3) : ''; h1.placeholder = isFinite(o.row.hgt) ? f1(o.row.hgt) : ''; h1.classList.toggle('chg', !!o.ownL); } }
  });
  const w = [], ov = [...new Set(LAY.overlaps.map(o => o.row.name))], tl = [...new Set(LAY.tall.map(o => o.row.name))], cl = [...new Set(LAY.clamped.map(o => o.row.name))];
  if (ov.length) w.push('⚠ 跟別的元件重疊（自動排不開）：' + ov.join('、') + ' → 在 3D 上點選後拖開，或改元件相對高度');
  if (tl.length) w.push('⚠ 元件（含 TIM）頂到前蓋、凸台長不出來：' + tl.join('、') + ' → 前腔不夠深，或把「PCB離下蓋內壁高」調低');
  const bt = LAY.bosses.filter(b => b.h > P.rear.FH + 0.05);
  if (bt.length) w.push('⚠ 後殼補肉比鰭片還高：' + bt.map(b => bossNames(b).join('＋') + ' ' + f1(b.h) + ' mm').join('、') + '（鰭片 ' + f1(P.rear.FH) + ' mm）→ 整機高沒有算進去；把「PCB離下蓋內壁高」加大');
  const cr = [...new Set(LAY.cross.map(o => o.row.name + '（穿過 ' + o.cross.map(k => LAYER_SHORT[k]).join('、') + '）'))], sc = [...new Set(LAY.scan.map(o => o.row.name))];
  if (cr.length) w.push('⚠ 凸台或本體要穿過另一片板子：' + cr.join('、') + ' → 移開重疊的位置，或在元件設定改走另一面');
  if (sc.length) w.push('⚠ 熱往前蓋的凸台落在天線掃描範圍（含塑膠窗）：' + sc.join('、') + ' → 離天線陣列遠一點，或改走後殼');
  if (cl.length) w.push('⚠ 元件相對高度超出那一片板子，3D 擺在板邊：' + cl.join('、'));
  // 3D 逐顆位置（只改 3D）比計算用的元件相對高度高 → 溫度偏樂觀（局部環溫照較低的位置算）：提醒＋一鍵改成最高那顆
  const hi = rowsOf().map(r => { const ow = instOf(r.key).filter(o => o.ownL); const m = ow.length ? Math.max(...ow.map(o => o.h3)) : -Infinity; return { r, m }; })
    .filter(q => isFinite(q.m) && isFinite(q.r.hgt) && q.m > q.r.hgt + 0.05);
  $('comp-warn').hidden = !w.length && !hi.length;
  $('comp-warn').innerHTML = w.map(esc).join('<br>') + hi.map(q => (w.length ? '<br>' : '') + esc('⚠ ' + q.r.name + '：3D 裡最高那顆在 ' + f1(q.m) + ' mm，比元件相對高度 ' + f1(q.r.hgt) +
    ' mm 高（溫度照 ' + f1(q.r.hgt) + ' mm 算，偏樂觀）') + ' <button type="button" class="mini c-up" data-key="' + esc(q.r.key) + '" data-v="' + f1(q.m) + '">元件相對高度改成 ' + f1(q.m) + '</button>').join('<br>');
  const prov = [...new Set(LAY.inst.filter(o => o.body.hK === 'prov' || o.body.sizeK === 'prov').map(o => o.row.name))];
  $('comp-est').hidden = !prov.length; $('comp-est').textContent = prov.length ? '本體大小／高度暫定（AI-Thermal TH/ME 頁還沒有元件大小）：' + prov.join('、') : '';
}
/* 編輯：橫向、轉向交給工具（layout3d_fr2.posW／turn → 重算 → 重建）；元件相對高度寫回元件設定（hgt） */
function saveEdit(extra) {
  const E = ed(), clean = obj => { Object.keys(obj).forEach(k => { const a = obj[k]; if (!Array.isArray(a) || !a.some(v => v != null && v !== 0)) delete obj[k]; }); return obj; };
  clean(E.posW); clean(E.turn); clean(E.posL);
  const seq = UPD_SEQ;
  if (HOST.onEdit) HOST.onEdit(Object.assign({ posW: E.posW, turn: E.turn, posL: E.posL }, extra || {}));
  if (UPD_SEQ === seq) rebuild(null, true);           // 工具沒有馬上重算（不在畫面上）→ 自己重建
}
function setPosW(o, rel) {
  const E = ed(), q = Math.max(1, Math.floor(o.row.qty || 1)), a = (E.posW[o.row.key] || Array(q).fill(null)).slice(0, q);
  while (a.length < q) a.push(null);
  a[o.i] = rel == null ? null : Math.round(rel * 2) / 2; E.posW[o.row.key] = a;
}
function setPosL(o, rel) {                         // 這一顆在 3D 的長度位置（只改 3D）；null＝跟著元件相對高度
  const E = ed(), q = Math.max(1, Math.floor(o.row.qty || 1)), a = (E.posL[o.row.key] || Array(q).fill(null)).slice(0, q);
  while (a.length < q) a.push(null);
  a[o.i] = rel == null ? null : Math.round(rel * 10) / 10; E.posL[o.row.key] = a;
}
function setTurn(list, on) {
  const E = ed(); list.forEach(o => { const q = Math.max(1, Math.floor(o.row.qty || 1)), a = (E.turn[o.row.key] || Array(q).fill(0)).slice(0, q); while (a.length < q) a.push(0); a[o.i] = on ? 90 : 0; E.turn[o.row.key] = a; });
}
function wireComp() {
  const tab = $('ctab');
  $('comp-warn').addEventListener('click', e => {      // 「元件相對高度改成 …」：寫回元件設定（click-to-apply）
    const b = e.target.closest('.c-up'); if (!b) return;
    saveEdit({ hgt: { [b.dataset.key]: +b.dataset.v } });
  });
  tab.addEventListener('click', e => {
    const b = e.target.closest('button'), row = e.target.closest('.cr'); if (!row) return;
    const key = row.dataset.row, list = instOf(key), sub = row.classList.contains('sub'), one = sub ? [list[+row.dataset.i]] : list;
    if (!b) { const o = one[0]; if (o) select('c:' + o.key, true); return; }
    if (b.classList.contains('c-eye') || b.classList.contains('c-eye1')) { const ks = one.map(o => 'c:' + o.key); hideSet(ks, !ks.every(k => HIDEI.has(k))); return; }
    if (b.classList.contains('cx')) { CEXP.has(key) ? CEXP.delete(key) : CEXP.add(key); refreshComp(); return; }
    if (b.classList.contains('c-rot') || b.classList.contains('c-rot1')) { setTurn(one, !one.every(o => o.turn)); saveEdit(); return; }
    if (b.classList.contains('c-r') || b.classList.contains('c-r1')) { one.forEach(o => { setPosW(o, null); setPosL(o, null); }); setTurn(one, false); saveEdit(); return; }
    if (b.dataset.step) { const st = b.closest('.stp'), o = LAY.inst.find(q => q.key === st.dataset.k); if (!o) return;
      setPosW(o, o.z - o.bd.r.z0 + (+b.dataset.step) * (e.shiftKey ? 10 : 1)); saveEdit(); }
  });
  tab.addEventListener('change', e => {
    const t = e.target, row = t.closest('.cr'); if (!row) return;
    if (t.classList.contains('c-h')) {
      const v = parseFloat(t.value), r = instOf(row.dataset.row)[0].row;
      if (String(t.value).trim() === '' || !isFinite(v)) { t.value = f1(r.hgt); return; }   // 空白／亂打 → 放回原值
      saveEdit({ hgt: { [r.key]: Math.round(v * 10) / 10 } });
    } else if (t.classList.contains('c-h1')) {      // 這一顆的 3D 長度位置：空白＝跟著元件相對高度；亂打 → 放回原值
      const o = instOf(row.dataset.row)[+row.dataset.i]; if (!o) return;
      const s = String(t.value).trim(), v = parseFloat(s);
      if (s !== '' && !isFinite(v)) { t.value = o.ownL ? f1(o.h3) : ''; return; }
      setPosL(o, s === '' ? null : v); saveEdit();
    } else if (t.classList.contains('c-w')) {
      const st = t.closest('.stp'), o = LAY.inst.find(q => q.key === st.dataset.k); if (!o) return;
      const s = String(t.value).trim(), v = parseFloat(s);
      if (s !== '' && !isFinite(v)) { t.value = f1(o.z - o.bd.r.z0); return; }
      setPosW(o, s === '' ? null : v); saveEdit();
    }
  });
}
/* ── 數位 I/O 清單（同 FR1）：類型、橫向、高度、↑↓ 順序、✕ 刪除、＋ 新增、👁 隱藏 ── */
/* 類型下拉依大類分組；存的類型不認得 → 補一個「（未知）」選項，不靜默改掉 */
function typeOpts(sel) {
  const unk = sel && !IO_TYPES[sel] ? '<option value="' + esc(sel) + '" selected>' + esc(sel) + '（未知）</option>' : '';
  return unk + IO_CLASS.map(([c, cn]) => '<optgroup label="' + cn + '">' + Object.entries(IO_TYPES).filter(([, t]) => t.c === c)
    .map(([k, t]) => '<option value="' + k + '"' + (k === sel ? ' selected' : '') + '>' + t.n + '</option>').join('') + '</optgroup>').join('');
}
let PORT_SIG = '';
const portSig = () => ioList().map(it => it.id + ':' + it.type).join('|');
function renderPorts() {
  const list = ioList(); PORT_SIG = portSig();
  $('io-list').innerHTML = list.map((it, i) => { const N = '第 ' + (i + 1) + ' 個'; const b = (a, txt, tip) => '<button type="button" class="ibtn" data-a="' + a + '" title="' + tip + '（Shift＝10 mm）" aria-label="' + N + tip + '">' + txt + '</button>';
    return '<li data-i="' + i + '"><span class="pn"></span><select class="fld p-t" aria-label="' + N + '的類型">' + typeOpts(it.type) + '</select>' +
    '<span class="pbx"><button type="button" class="ibtn eye" data-a="h" aria-pressed="false" aria-label="在 3D 隱藏' + N + '">' + EYE + '</button><button type="button" class="ibtn" data-a="u" title="順序往前" aria-label="順序往前"' + (i ? '' : ' disabled') + '>↑</button><button type="button" class="ibtn" data-a="d" title="順序往後" aria-label="順序往後"' + (i < list.length - 1 ? '' : ' disabled') + '>↓</button>' +
    '<button type="button" class="ibtn" data-a="x" title="刪除" aria-label="刪除">✕</button></span>' +
    '<div class="pl2"><span>橫向</span><input class="fld p-z" type="text" inputmode="decimal" autocomplete="off" aria-label="' + N + '的橫向位置 (mm)">' + b('l', '◀', '往左') + b('r', '▶', '往右') +
    '<span></span><span>高度</span><input class="fld p-y" type="text" inputmode="decimal" autocomplete="off" aria-label="' + N + '的高度 (mm)">' + b('dn', '▼', '往下') + b('up', '▲', '往上') + '</div></li>'; }).join('');
  $('io-add-t').innerHTML = typeOpts(null);
}
function refreshPorts() {
  if (!LAY) return;
  if (portSig() !== PORT_SIG || !$('io-add-t').options.length) renderPorts();
  const lay = ioLayout();
  $('io-cnt').textContent = lay.length + ' 個';
  $('io-list').querySelectorAll('li').forEach(li => {
    const p = lay[+li.dataset.i]; if (!p) return;
    li.querySelector('.pn').textContent = ioLabel(p.i);
    const inp = li.querySelector('.p-z'), iy = li.querySelector('.p-y'), h = f1(p.y - LAY.yCavR);
    if (document.activeElement !== inp) { inp.value = f1(p.z); inp.classList.remove('bad'); }
    inp.classList.toggle('chg', !p.auto);
    inp.title = '中心距外殼左側（mm，從天線面看）：' + (p.auto ? '自動' : '手動（清空＝回到自動）') + (p.o ? '。跟 PCB 上的 SFP 籠一起動' : '');
    if (document.activeElement !== iy) { iy.value = p.lock ? h + ' 對齊籠' : h; iy.classList.remove('bad'); }
    iy.readOnly = p.lock; iy.tabIndex = p.lock ? -1 : 0; iy.classList.toggle('ref', p.lock); iy.style.gridColumn = p.lock ? 'span 3' : '';
    iy.classList.toggle('chg', !p.lock && !p.yAuto);
    iy.title = p.lock ? 'SFP 光口的高度固定對齊 PCB 上的 SFP 籠' : '接頭中心距下蓋內壁（mm，基準 0）：' + (p.yAuto ? '自動（後腔中間）' : '手動（清空＝回到自動）');
    li.querySelectorAll('[data-a="dn"],[data-a="up"]').forEach(b => { b.hidden = p.lock; });
    const k = 'io:' + p.it.id, hid = HIDEI.has(k), eb = li.querySelector('.eye');
    li.classList.toggle('sel', SELK === k); li.classList.toggle('hid', hid);
    eb.setAttribute('aria-pressed', String(hid)); eb.title = hid ? '已在 3D 隱藏（再按一下顯示）' : '在 3D 隱藏這一個（不影響計算）';
  });
  const w = ioWarnings(lay), el = $('io-warn'), nt = $('io-note'), nb = LAY.bosses.filter(b => b.ports.length), over = lay.filter(p => p.y + p.fh / 2 > LAY.yRim + 0.05);
  el.hidden = !w.length; el.textContent = w.length ? '⚠ ' + w.join('；') : '';
  const ns = []; if (nb.length) ns.push('後殼鰭片側補肉：' + nb.map(b => bossNames(b).join('、') + ' +' + f1(b.h) + ' mm').join('；'));
  if (over.length) ns.push('框超出後殼開口、跨到前蓋：' + over.map(p => ioLabel(p.i) + ' ' + f1(p.y + p.fh / 2 - LAY.yRim) + ' mm').join('、'));
  nt.hidden = !ns.length; nt.textContent = ns.join('。');
  nt.title = over.length ? '接頭的框比後殼端牆高（後腔 ' + f1(P.stack.cavR) + ' mm）→ 機構上要加深後腔，或把接頭往下移' : '';
}
/* 改清單：在複本上改，交給工具存成 layout3d_fr2.io（null＝回到預設） */
function ioEdit(fn) {
  const l = fn ? ioList().map(it => Object.assign({}, it)) : null; if (fn) fn(l);
  ed().io = l; saveEdit({ io: l });
}
/* 選取鍵 io:<id> → 可以動的範圍；SFP 有籠子的只能左右（移的是籠子） */
function portTgt(k) {
  if (!LAY || !k || !k.startsWith('io:')) return null;
  const p = ioLayout().find(q => 'io:' + q.it.id === k); if (!p) return null;
  const r2 = v => Math.round(v * 2) / 2, W = P.lay.W, clamp = (v, a, b) => Math.min(Math.max(v, a), b);
  return { k, id: p.it.id, p, cage: p.o, z: p.z, y: p.y, cz: z => p.o ? clampZ(p.o, r2(z)) : clamp(r2(z), p.w / 2, W - p.w / 2), cy: y => p.lock ? p.y : clamp(LAY.yCavR + r2(y - LAY.yCavR), p.yLo, p.yHi) };
}
function livePort(t, z, y) {
  if (t.cage) { liveMove(t.cage, t.cage.x, z); return; }
  LIVE_IO = { id: t.id, z: Math.abs(z - t.z) > 0.01 ? z : null, y: Math.abs(y - t.y) > 0.01 ? y : null }; ioLive();
}
function commitPort(t, z, y) {                      // 只寫有動到的那個方向（只拖高度就不把橫向鎖成手動）
  LIVE_IO = null;
  const dz = Math.abs(z - t.z) > 0.01, dy = !t.p.lock && Math.abs(y - t.y) > 0.01;
  if (t.cage) { if (dz) { setPosW(t.cage, z - t.cage.bd.r.z0); saveEdit(); } else rebuild(null, true); return; }
  if (!dz && !dy) { rebuild(null, true); return; }
  ioEdit(l => { const it = l.find(q => q.id === t.id); if (dz) it.pos = Math.round(z * 2) / 2; if (dy) it.y = Math.round((y - LAY.yCavR) * 10) / 10; });
}
/* 拖曳途中：只重建 I/O 那一組 */
function ioLive() {
  const old = REAR.userData.io, nw = buildIO(); REAR.remove(old); disposeTree(old); REAR.add(nw); REAR.userData.io = nw; parts.io = nw.children.slice();
  applyModeTo(nw); applyHide(); updateTags(); selBoxSync();
}
function wirePorts() {
  const L = $('io-list'), at = e => { const li = e.target.closest('li'); return li ? { li, i: +li.dataset.i, it: ioList()[+li.dataset.i] } : null; };
  L.addEventListener('change', e => {
    const q = at(e); if (!q || !q.it) return; const c = e.target.classList, inp = e.target, i = q.i;
    if (c.contains('p-t')) { const v = inp.value; ioEdit(l => { l[i].type = v; delete l[i].y; }); return; }
    const isZ = c.contains('p-z'); if (!isZ && !c.contains('p-y')) return;
    const s = inp.value.trim(), v = parseFloat(s), t = portTgt('io:' + q.it.id); if (!t || (!isZ && t.p.lock)) return;
    const back = () => { const p = ioLayout()[i]; if (p) inp.value = f1(isZ ? p.z : p.y - LAY.yCavR); };
    if (s === '' || s === '自動') {                 // 清空＝回到自動
      if (t.cage) { setPosW(t.cage, null); saveEdit(); } else ioEdit(l => { if (isZ) l[i].pos = null; else delete l[i].y; });
    } else if (isFinite(v)) commitPort(t, isZ ? t.cz(v) : t.z, isZ ? t.y : t.cy(LAY.yCavR + v));   // 亂打 → 放回原值
    back();
  });
  L.addEventListener('click', e => {
    const q = at(e); if (!q || !q.it) return; const i = q.i, k = 'io:' + q.it.id, b = e.target.closest('[data-a]'), a = b && b.dataset.a;
    if (!a) { if (!/INPUT|SELECT|OPTION/.test(e.target.tagName)) select(k, true); return; }
    if (a === 'h') { hideSet([k], !HIDEI.has(k)); return; }
    if (a === 'u' && i > 0) ioEdit(l => { [l[i - 1], l[i]] = [l[i], l[i - 1]]; });
    else if (a === 'd' && i < ioList().length - 1) ioEdit(l => { [l[i + 1], l[i]] = [l[i], l[i + 1]]; });
    else if (a === 'x') { if (SELK === k) SELK = null; ioEdit(l => l.splice(i, 1)); }
    else if (/^(l|r|up|dn)$/.test(a)) { const t = portTgt(k), st = e.shiftKey ? 10 : 1; if (!t) return; SELK = k;
      commitPort(t, t.cz(t.z + (a === 'l' ? -st : a === 'r' ? st : 0)), t.cy(t.y + (a === 'dn' ? -st : a === 'up' ? st : 0))); }
  });
  $('io-add').addEventListener('click', () => { const it = { id: uid('io'), type: $('io-add-t').value, pos: null }; SELK = 'io:' + it.id; ioEdit(l => l.push(it)); });
  $('io-reset').addEventListener('click', () => { if (SELK && SELK.startsWith('io:')) SELK = null; ioEdit(null); });
}
function portTip(p, t, z, y) {                      // t 有值＝拖曳中
  const ty = IO_TYPES[p.it.type] || { n: String(p.it.type) }, cls = ioClassOf(p.it.type), zz = z == null ? p.z : z, yy = y == null ? p.y : y, h = yy - p.fh / 2 - BOSS_WALL < LAY.yBase0 - 0.01 ? LAY.yBase0 - (yy - p.fh / 2 - BOSS_WALL) : 0;
  return '<b>' + ioLabel(p.i) + '</b> <span style="color:var(--ink3)">' + esc(ty.n) + (ty.n.indexOf(cls) < 0 ? '（' + cls + '）' : '') + '</span>' +
    trow('位置', '距外殼左側 ' + f1(zz) + ' mm' + (!t && p.auto ? '（自動）' : '')) + trow('高度', '距下蓋內壁 ' + f1(yy - LAY.yCavR) + ' mm' + (p.lock ? '（對齊 SFP 籠）' : !t && p.yAuto ? '（自動）' : '')) +
    (h ? trow('補肉', '框低過後殼基座 → 鰭片側加高 ' + f1(h) + ' mm') : '') +
    '<div style="color:var(--ink3);font-size:0.7rem;margin-top:3px">' + (p.lock ? '左右移動時 PCB 上的 SFP 籠一起動' : t ? '左右、上下都能拖 · Shift 只動一個方向' : '點選後按住它可以拖；清單在「I/O」分頁') + '</div>';
}
/* ── BF IC 排列（同 PR 2；工具算排法，這裡只交出設定） ──
   使用者定義（2026-12）：分組＝H／V 極化各一半 → 左右各半（預設）或上下各半，兩組之間是後殼的 HSK 分隔牆（哪一半是 H 不指定）；
   本體原地轉 90°；列距／行距（整排、整列一起調，兩格）；整組離 RF 板邊（最下面那一列／最左邊那一行的中心，預設置中）
   ＝BF IC＋天線陣列一起移（改的是參數控制台的天線陣列偏移；塑膠窗跟著移）。 */
const BF_GRP_COL = ['#5aa2ff', '#f5a524'];   // 兩組在深色底上分得開（不用紅色：紅色留給錯誤）；不分組＝灰
function bfGrpTxt(pl) {
  if (!pl || !pl.split || !pl.groups) return '不分組';
  return (pl.axis === 'tb' ? '上下各半' : '左右各半') + '：' + pl.groups.map(g => g.side + '半 ' + g.n + ' 顆').join('、');
}
function bfWallTh(q) { return q ? (P && P.bf && P.bf.plan && P.bf.plan.axis === 'tb' ? q.x1 - q.x0 : q.z1 - q.z0) : 0; }
function bfWallWhere() { return P && P.bf && P.bf.plan && P.bf.plan.axis === 'tb' ? '上下兩組之間' : '左右兩組之間'; }
/* 排法小圖：RF 板＋天線陣列（從天線面看、I/O 端朝下，跟「疊板」分頁同一個看法）、每顆的中心距格子（淡色）＋本體（實心）、
   分隔牆、整組離 RF 板下緣／左緣的尺寸線（量到最下面那一列／最左邊那一行的中心） */
function bfMapSvg(pl) {
  const A = P.lay && P.lay.arr, B = P.lay && P.lay.rf; if (!A || !B || !pl || !pl.chips || !pl.chips.length) return '';
  const bL = B.x1 - B.x0, bW = B.z1 - B.z0, pad = Math.max(bL, bW) * 0.05, fs = Math.max(bL, bW) / 18, sw = Math.max(bL, bW) / 320;
  const X = z => pad + (z - B.z0), Y = x => pad + (B.x1 - x);
  const pX = pl.pitchX || pl.tileX, pZ = pl.pitchZ || pl.tileZ;
  const cw = pl.bz > 0 ? pl.bz : pZ * 0.55, chh = pl.bx > 0 ? pl.bx : pX * 0.55;   // 本體（沒有規格 → 中心距的 55%，同 3D 的暫定大小）
  const col = ch => ch.grp == null ? '#a3b3c4' : BF_GRP_COL[ch.grp], ins = Math.min(pX, pZ) * 0.06;
  let s = '<svg class="stk-svg bf-map" viewBox="0 0 ' + f2(bW + 2 * pad) + ' ' + f2(bL + 2 * pad + fs * 1.3) + '" role="img" aria-label="BF IC 排法（從天線面看、I/O 端朝下）">';
  s += svgRect(X(B.z0), Y(B.x1), bW, bL, BOARD_COL.rf, BOARD_CSS.rf, ' fill-opacity="0.35" stroke-width="' + f2(sw * 1.4) + '"');
  s += svgRect(X(A.z0), Y(A.x1), A.z1 - A.z0, A.x1 - A.x0, 'none', '#d2ad52', ' stroke-width="' + f2(sw * 1.2) + '" stroke-dasharray="' + f2(fs * 0.4) + ' ' + f2(fs * 0.25) + '"');
  pl.chips.forEach(ch => {
    s += svgRect(X(ch.z) - pZ / 2 + ins, Y(ch.x) - pX / 2 + ins, pZ - 2 * ins, pX - 2 * ins, col(ch), null, ' fill-opacity="0.2" rx="' + f2(sw * 2) + '"');
    s += svgRect(X(ch.z) - cw / 2, Y(ch.x) - chh / 2, cw, chh, col(ch), null, ' rx="' + f2(sw * 1.5) + '"');
  });
  if (pl.wallRect) { const q = pl.wallRect; s += svgRect(X(q.z0), Y(q.x1), q.z1 - q.z0, q.x1 - q.x0, '#9aa9b8', null); }
  // 尺寸線：RF 板下緣 → 最下面那一列中心（在最左邊那一顆的位置）、RF 板左緣 → 最左邊那一行中心（在最下面那一列的位置）
  const minX = Math.min(...pl.chips.map(c => c.x)), minZ = Math.min(...pl.chips.map(c => c.z));
  const dl = (x1, y1, x2, y2) => '<line x1="' + f2(x1) + '" y1="' + f2(y1) + '" x2="' + f2(x2) + '" y2="' + f2(y2) + '" stroke="#e6ecf2" stroke-width="' + f2(sw) + '" stroke-dasharray="' + f2(fs * 0.25) + ' ' + f2(fs * 0.15) + '"/>';
  s += dl(X(minZ), Y(B.x0), X(minZ), Y(minX)) + dl(X(B.z0), Y(minX), X(minZ), Y(minX));
  const tx = (x, y, t, anc) => svgText(x, y, t, fs * 0.75, '#e6ecf2', anc || 'middle', ' stroke="#0b1015" stroke-width="' + f2(fs * 0.15) + '" paint-order="stroke"');
  s += tx(X(minZ) + fs * 0.25, (Y(B.x0) + Y(minX)) / 2 + fs * 0.25, f1(minX - B.x0), 'start') + tx((X(B.z0) + X(minZ)) / 2, Y(minX) - fs * 0.3, f1(minZ - B.z0));
  s += svgText(X(B.z0 + bW / 2), Y(B.x0) + pad + fs * 0.9, '從天線面看 · ▼ I/O 端（下）', fs * 0.8, '#a3b3c4');   // 左右＝從天線面看（從 BF IC 那一面看左右相反）
  return s + '</svg>';
}
function bfMapLegend(pl, b) {
  const sw = c => '<i style="background:' + c + '"></i>', ln = c => '<i style="background:transparent;border:1.5px ' + c + '"></i>';
  let h = '<div class="bf-leg">';
  if (!pl || !pl.split || !pl.groups) h += '<span>' + sw('#a3b3c4') + 'BF IC（不分組）</span>';
  else h += pl.groups.map(g => { const rn = (b.rows || []).filter(r => r.grp === g.grp).map(r => r.name);
    return '<span>' + sw(BF_GRP_COL[g.grp]) + g.side + '半 ' + g.n + ' 顆' + (rn.length && (b.rows || []).length > 1 ? '（' + esc(rn.join('、')) + '）' : '') + '</span>'; }).join('');
  if (pl && pl.wallRect) h += '<span>' + sw('#9aa9b8') + 'HSK 分隔牆 ' + f1(pl.wall) + ' mm</span>';
  return h + '<span>' + ln('solid ' + BOARD_CSS.rf) + 'RF 板</span><span>' + ln('dashed #d2ad52') + '天線陣列</span><span>數字＝中心離板邊 mm</span></div>';
}
/* 數字格＋右邊一顆「自動／置中」：亮的＝目前就是自動（跟著子陣列大小／天線陣列）；暗的＝自己填了，按一下清掉這一格、回到自動。
   輸入到一半按它＝放棄打到一半的數字（mousedown 不讓輸入框先失焦送出，見下面的事件） */
function bfNumRow(id, key, label, tip, val, ph, auto, autoTxt, why, step) {
  const bt = auto ? '目前是' + autoTxt + '（' + why + '）；在左邊填數字可以自己指定' : '按一下改回' + autoTxt + '（' + why + '），清掉這一格';
  return '<div class="row"><span title="' + esc(tip) + '">' + label + '</span><input type="number" id="f3d-bf-' + id + '" step="' + (step || 0.5) + '" value="' + (val == null ? '' : val) +
    '" placeholder="' + ph + '" aria-label="' + esc(label) + '（空白＝' + autoTxt + '）"><span class="x">mm</span>' +
    '<button type="button" class="bf-auto' + (auto ? ' on' : '') + '" id="f3d-bf-' + id + '-auto" data-k="' + key + '" aria-pressed="' + (auto ? 'true' : 'false') +
    '" aria-label="' + esc(label) + '：' + autoTxt + '" title="' + esc(bt) + '">' + autoTxt + '</button></div>';
}
function renderBf() {
  const d = P, box = $('bf'), b = d.bf;
  if (!b) { box.innerHTML = '<div class="note">沒有 BF IC（RF 元件的類型是「BFIC」，或名稱含 BFIC／BF IC／Beamformer）。</div>'; return; }
  const pl = b.plan;
  if (!pl || !pl.ok) { box.innerHTML = '<div class="warn">天線陣列的參數還沒填完，排不出 BF IC。</div>'; return; }
  if (box.contains(document.activeElement) && document.activeElement.tagName === 'INPUT') return;   // 輸入中不重畫（游標不跳）
  const o = b.opts || {}, sub = pl.sub, gridVal = pl.manual ? pl.r + ',' + pl.c + ',' + pl.o : 'auto';
  const wantSplit = o.split !== false, axis = pl.axis || 'lr';
  const ant = b.ant;                               // 天線陣列跟著 BF IC（工具的 Fr2Calc.antFromBf）；null＝陣列手填（或沒在推算）
  const candTxt = q => q.r + ' 列 × ' + q.c + ' 行（每顆 ' + q.sx + ' × ' + q.sz + ' 單元' + (q.L ? ' → 陣列 ' + f1(q.L) + ' × ' + f1(q.W) + (q.fit === false ? '，比 RF 板大' : '') : '，間距 ' + f2(q.px) + ' × ' + f2(q.pz)) + '）' + (q.split || !wantSplit ? '' : ' · 分不了兩組');
  let h = '';
  // 陣列手填（參數控制台按過 ✂）：陣列大小不會跟著 BF IC 變，BF IC 只是置中在手填的陣列 → 這裡直接給改回去的按鈕（使用者 2026-12：「不知道該怎麼填才能讓天線跟著 BF IC 跑」）
  if (b.antManual && !ant) {
    const A = P.lay.arr, outA = A && pl.chips.some(ch => ch.x < A.x0 - 1e-6 || ch.x > A.x1 + 1e-6 || ch.z < A.z0 - 1e-6 || ch.z > A.z1 + 1e-6);
    h += '<div class="antman" id="f3d-bf-antman"><b>天線陣列目前是手填的 ' + (A ? f1(A.x1 - A.x0) + ' × ' + f1(A.z1 - A.z0) + ' mm' : '') + '，不會跟著 BF IC 變</b>' +
      '：BF IC 只是置中在這個陣列裡' + (outA ? '，有 BF IC 落在陣列外面' : '') + '。按下面的鈕 → 排法與位置不動（' + pl.r + ' 列 × ' + pl.c + ' 行、最下面那一列離 RF 板下緣 ' + f1(pl.edgeB) + '、最左邊那一行離左緣 ' + f1(pl.edgeL) + ' mm），' +
      '間距改照天線單元（沒填的列距／行距＝每顆子陣列的大小' + (pl.split ? '、H／V 兩組中間＝多空 ' + (o.gapK != null ? o.gapK : 2) + ' 排天線單元' : '') + '），所以其他列、行可能挪一點；' +
      '天線陣列照 BF IC 推算（BF IC 的範圍＋每顆的子陣列＋dummy＋板邊），之後改列距、行距、位置，陣列與塑膠窗都跟著變。' +
      '<br><button type="button" class="mini" id="f3d-bf-follow" title="跟參數控制台「天線陣列與掃描角」的 ↺ 跟著 BF IC 同一件事">↺ 改成跟著 BF IC</button></div>';
  }
  h += '<div class="note"><b>' + esc(b.rows.map(r => r.name + ' × ' + r.chips.length).join('、')) + '</b> → <b>' + pl.r + ' 列 × ' + pl.c + ' 行</b>' +
    (pl.manual ? ' <span class="tag man">手動</span>' : ' <span class="tag auto">自動</span>') + '</div>';
  h += '<div class="row"><span>排法</span><select id="f3d-bf-grid" aria-label="BF IC 排法"><option value="auto"' + (gridVal === 'auto' ? ' selected' : '') + '>自動</option>' +
    pl.cands.map(q => { const v = q.r + ',' + q.c + ',' + q.o; return '<option value="' + v + '"' + (gridVal === v ? ' selected' : '') + '>' + esc(candTxt(q)) + '</option>'; }).join('') + '</select></div>';
  h += '<div class="row"><span title="一顆 BF IC 負責的天線單元（列 × 行）：會照陣列方向自動擺">每顆負責的天線單元</span><input type="number" id="f3d-bf-sa" min="1" step="1" value="' + sub[0] + '" aria-label="每顆負責的天線單元（第一個數）"><span class="x">×</span><input type="number" id="f3d-bf-sb" min="1" step="1" value="' + sub[1] + '" aria-label="每顆負責的天線單元（第二個數）"></div>';
  const gv = !wantSplit ? 'none' : axis;
  h += '<div class="row"><span title="H／V 極化各一半：兩組之間是後殼的 HSK 分隔牆（中間間隙＝一般的間隙＋牆厚）。左右＝從天線面看、I/O 端朝下（從 BF IC 那一面看左右相反）">分組（H／V 各半）</span><select id="f3d-bf-axis" aria-label="BF IC 分組">' +
    [['lr', '左右各半'], ['tb', '上下各半'], ['none', '不分組']].map(q => '<option value="' + q[0] + '"' + (gv === q[0] ? ' selected' : '') + '>' + q[1] + '</option>').join('') + '</select></div>';
  if (ant && pl.split) h += '<div class="row"><span title="H／V 兩組中間多空幾排天線單元（設計圖：2 排 → 兩組 BF IC 的中心距＝(每顆的單元數＋2) × 單元間距）；天線陣列跟著變">兩組中間多空</span><input type="number" id="f3d-bf-gk" min="0" step="1" value="' + ant.gapK + '" aria-label="兩組中間多空幾排天線單元"><span class="x">排</span></div>';
  h += '<div class="row"><span title="後殼上 H／V 兩組中間的 HSK 分隔牆厚度' + (ant ? '（兩組中間的間隙由「多空幾排」決定，牆放在中間）' : '（兩組中間的間隙＝一般的間隙＋牆厚）') + '">分隔牆厚</span><input type="number" id="f3d-bf-wall" min="0" step="0.5" value="' + f1(pl.wall) + '" aria-label="分隔牆厚 mm"><span class="x">mm</span></div>';
  h += '<div class="row"><span title="每一顆 BF IC 在原地轉 90°（中心不動）；預設長邊順著子陣列長的那一邊">本體原地轉 90°</span><input type="checkbox" id="f3d-bf-rot"' + (pl.rot90 ? ' checked' : '') + ' aria-label="BF IC 本體原地轉 90°"></div>';
  h += '<div class="cgrp">間距（整排、整列一起調；中心距）</div>';
  h += bfNumRow('px', 'rowPitch', '列距（上下）', '上下相鄰兩列 BF IC 的中心距（整排一起調）。空白＝子陣列大小（每顆在它負責的天線單元正後方）。分兩組時，兩組之間再加分隔牆厚',
    o.rowPitch, f1(pl.tileX), pl.pitchAuto.X, '自動', '子陣列大小');
  h += bfNumRow('pz', 'colPitch', '行距（左右）', '左右相鄰兩行 BF IC 的中心距（整列一起調）。空白＝子陣列大小。分兩組時，兩組之間再加分隔牆厚',
    o.colPitch, f1(pl.tileZ), pl.pitchAuto.Z, '自動', '子陣列大小');
  // 整組位置：陣列跟著 BF IC 推算時（b.at）＝BF IC 的座標（填了就固定在那裡，陣列照 BF IC 的位置推算；之後改列距、行距不會被拉回置中）；
  // 陣列手填時＝天線陣列偏移（BF IC 置中在陣列）。兩種都改參數控制台的偏移 → 陣列、塑膠窗、窗旁鰭片跟著移，溫度重算
  const ps = b.pos, at = b.at, rg = q => q ? f1(q[0]) + '～' + f1(q[1]) : '—';
  h += '<div class="cgrp">' + (at ? '整組位置（BF IC 的座標；天線陣列照它推算）' : '整組位置（BF IC＋天線陣列一起移；中心到 RF 板邊）') + '</div>';
  if (BF_MSG) h += '<div class="warn">⚠ ' + esc(BF_MSG) + '</div>';
  const posTip = at ? '填了＝BF IC 固定在這個座標（中心到 RF 板邊），天線陣列＝BF IC 的範圍＋每顆子陣列＋dummy＋板邊，照這個位置推算（參數控制台的陣列偏移跟著換）；之後改列距、行距、每顆的天線單元，這一列／這一行不動。前蓋的塑膠窗（照掃描角）、窗旁的鰭片跟著移，溫度重算。空白＝置中（陣列在 RF 板中間）'
    : '整組＝BF IC＋天線陣列一起移（BF IC 照舊在它負責的天線單元正後方）；改的是參數控制台「天線陣列與掃描角」的偏移 → 前蓋的塑膠窗（照掃描角）、窗旁的鰭片跟著移，溫度重算。空白＝置中（陣列在 RF 板中間）';
  // 自己填了＝固定了 BF IC 的座標，或陣列有偏移（沒固定、偏移是參數控制台填的也算）→ 格子顯示數字、「置中」鈕是暗的（按了清掉）
  const offB = !!(at && at.b != null) || !!(ps && Math.abs(ps.dx) > 1e-9), offL = !!(at && at.l != null) || !!(ps && Math.abs(ps.dz) > 1e-9);
  h += bfNumRow('eb', 'edgeB', '離 RF 板下緣', '最下面那一列 BF IC 的中心離 RF 板下緣（I/O 端）的距離。' + posTip + '。可填 ' + rg(ps && ps.rangeB) + ' mm（陣列不可以超出 RF 板）',
    offB ? f1(pl.edgeB) : null, isFinite(pl.edgeB) ? f1(pl.edgeB) : '', !offB, '置中', '陣列在 RF 板中間');
  h += bfNumRow('el', 'edgeL', '離 RF 板左緣', '最左邊那一行 BF IC 的中心離 RF 板左緣的距離（從天線面看、I/O 端朝下的左邊；從 BF IC 那一面看是右邊）。' + posTip + '。可填 ' + rg(ps && ps.rangeL) + ' mm',
    offL ? f1(pl.edgeL) : null, isFinite(pl.edgeL) ? f1(pl.edgeL) : '', !offL, '置中', '陣列在 RF 板中間');
  if (ps) h += '<div class="note">' + (at ? '天線陣列照 BF IC 的座標推算' + (at.b != null || at.l != null ? '（固定：' + [at.b != null ? '下緣 ' + f1(at.b) : '', at.l != null ? '左緣 ' + f1(at.l) : ''].filter(Boolean).join('、') + ' mm）' : '') + '：中心＝BF IC 整組的中心（＝參數控制台的陣列偏移 長 ' + f1(ps.dx) + '、寬 ' + f1(ps.dz) + ' mm）'
      : '天線陣列跟著移（＝參數控制台的陣列偏移 長 ' + f1(ps.dx) + '、寬 ' + f1(ps.dz) + ' mm）') + ' → 塑膠窗照掃描角跟著移、溫度重算。可填：下緣 ' + rg(ps.rangeB) + '、左緣 ' + rg(ps.rangeL) + ' mm</div>';
  const gapX = pl.bx > 0 ? pl.pitchX - pl.bx : NaN, gapZ = pl.bz > 0 ? pl.pitchZ - pl.bz : NaN;
  h += '<dl class="kv">' +
    (ant ? '<dt>天線禁置區（跟著 BF IC）</dt><dd>' + f1(ant.L) + ' × ' + f1(ant.W) + ' mm</dd>' : '<dt>天線陣列（手填）</dt><dd>' + f1(P.lay.arr.x1 - P.lay.arr.x0) + ' × ' + f1(P.lay.arr.z1 - P.lay.arr.z0) + ' mm</dd>') +
    '<dt>天線單元</dt><dd>' + pl.elemRows + ' × ' + pl.elemCols + (ant ? '（含 dummy ' + ant.nd + ' 圈）' : '') + '</dd>' +
    '<dt>單元間距（長 × 寬）</dt><dd>' + f2(pl.px) + ' × ' + f2(pl.pz) + ' mm</dd>' +
    '<dt>每顆子陣列</dt><dd>' + f1(pl.tileX) + ' × ' + f1(pl.tileZ) + ' mm</dd>' +
    '<dt>中心距（列 × 行）</dt><dd>' + f1(pl.pitchX) + ' × ' + f1(pl.pitchZ) + ' mm</dd>' +
    (isFinite(gapX) ? '<dt>本體之間（上下 × 左右）</dt><dd>' + f1(gapX) + ' × ' + f1(gapZ) + ' mm</dd>' : '') +
    '<dt>分組</dt><dd>' + (pl.split ? bfGrpTxt(pl) + ' · 牆 ' + f1(pl.wall) + ' mm' : '不分組') + '</dd>' +
    '<dt>元件相對高度（最上面那一列）</dt><dd>' + esc(b.rows.map(r => f1(r.hgt) + (r.free ? '（自己填）' : '')).join('、')) + ' mm</dd></dl>';
  (pl.warn || []).forEach(w => { h += '<div class="warn">⚠ ' + esc(w) + '</div>'; });
  (pl.note || []).forEach(w => { h += '<div class="note">' + esc(w) + '</div>'; });
  h += bfMapSvg(pl) + bfMapLegend(pl, b);
  h += '<div class="note">每顆 BF IC 帶一塊子陣列、在它負責的天線單元正後方（毫米波走線短）' + (ant ? '；天線陣列（天線禁置區）＝子陣列拼起來＋中間多空的排數＋外圈 dummy＋板邊 → 改排法、每顆的單元數、列距／行距，陣列與塑膠窗跟著變（單元間距、dummy、板邊在參數控制台）' : '；天線陣列是手填的（按上面的「↺ 改成跟著 BF IC」，或參數控制台的 ↺）') + '。元件相對高度自動帶最上面那一列（偏保守），元件設定那一格按 ✂ 可以改成自己填。</div>';
  h += '<div class="row"><span></span><button type="button" class="mini" id="f3d-bf-reset">回到預設</button></div>';
  box.innerHTML = h;
}
function bfEdit(patch) {
  if (!HOST.onEdit || !P || !P.bf) return;
  const cur = Object.assign({}, (P.bf && P.bf.opts) || {});
  delete cur.pol;                                   // 舊資料的「H 極化在」（已拿掉）：下一次調整就清掉
  delete cur.edgeB; delete cur.edgeL;               // 整組位置不存在這裡（＝天線陣列偏移，工具在 recalc 時把舊資料轉過去）
  BF_MSG = '';
  Object.keys(patch).forEach(k => { if (patch[k] === undefined) delete cur[k]; else cur[k] = patch[k]; });
  HOST.onEdit({ bf: cur });
}
const BF_NUM = { 'f3d-bf-px': ['rowPitch', v => v > 0], 'f3d-bf-pz': ['colPitch', v => v > 0] };
const BF_POS = { 'f3d-bf-eb': ['edgeB', 'rangeB', '離 RF 板下緣'], 'f3d-bf-el': ['edgeL', 'rangeL', '離 RF 板左緣'] };
let BF_MSG = '';                                   // 整組位置超出範圍的提醒（下一次有效的調整就清掉）
function bfPosEdit(patch) { if (!HOST.onEdit || !P || !P.bf) return; BF_MSG = ''; HOST.onEdit({ bfPos: patch }); }
let BF_DROP = false;                               // 按「自動／置中」時放棄打到一半的數字（不送出那一次 change）
$('bf').addEventListener('mousedown', e => { if (e.target.closest('.bf-auto')) e.preventDefault(); });   // 不讓輸入框先失焦、送出打到一半的數字
$('bf').addEventListener('change', e => {
  if (BF_DROP) return;
  const t = e.target;
  if (t.id === 'f3d-bf-grid') bfEdit({ grid: t.value === 'auto' ? undefined : t.value.split(',').map(Number) });
  else if (t.id === 'f3d-bf-sa' || t.id === 'f3d-bf-sb') {
    const va = $('bf-sa').value, vb = $('bf-sb').value, a = Math.round(+va), b = Math.round(+vb);
    if (String(va).trim() === '' || String(vb).trim() === '' || !(a >= 1 && b >= 1)) { t.blur(); renderBf(); return; }
    bfEdit({ sub: (a === 4 && b === 8) || (a === 8 && b === 4) ? undefined : [a, b], grid: undefined });
  } else if (t.id === 'f3d-bf-axis') bfEdit(t.value === 'none' ? { split: false, axis: undefined } : { split: undefined, axis: t.value === 'tb' ? 'tb' : undefined });
  else if (t.id === 'f3d-bf-rot') bfEdit({ rot90: t.checked ? true : undefined });
  else if (t.id === 'f3d-bf-gk') {                  // 兩組中間多空幾排天線單元：整數、≥ 0；預設 2 排不寫
    const v = Math.round(+t.value);
    if (String(t.value).trim() === '' || !(v >= 0)) { t.blur(); renderBf(); return; }
    bfEdit({ gapK: v === window.Fr2Calc.BF_GAPK ? undefined : v });
  } else if (t.id === 'f3d-bf-wall') {
    const w = +t.value;
    if (String(t.value).trim() === '' || !(w >= 0)) { t.blur(); renderBf(); return; }
    bfEdit({ wall: Math.abs(w - 3) < 1e-9 ? undefined : w });
  } else if (BF_POS[t.id]) {                         // 整組位置＝天線陣列偏移：空白＝置中；超出範圍 → 放回原值＋提醒
    const [k, rk, lab] = BF_POS[t.id], raw = String(t.value).trim(), v = +raw, ps = P.bf && P.bf.pos, r = ps && ps[rk];
    if (raw === '') { bfPosEdit({ [k]: null }); return; }
    if (!isFinite(v) || !r) { t.blur(); renderBf(); return; }
    if (v < r[0] - 0.005 || v > r[1] + 0.005) { BF_MSG = lab + '只能填 ' + f1(r[0]) + '～' + f1(r[1]) + ' mm（再多天線陣列就超出 RF 板）'; t.blur(); renderBf(); return; }
    bfPosEdit({ [k]: Math.round(v * 100) / 100 });
  } else if (BF_NUM[t.id]) {                         // 空白＝自動；亂打或不合理 → 放回原值、不寫入
    const [k, ok] = BF_NUM[t.id], raw = String(t.value).trim(), v = +raw;
    if (raw === '') { bfEdit({ [k]: undefined }); return; }
    if (!isFinite(v) || !ok(v)) { t.blur(); renderBf(); return; }
    bfEdit({ [k]: Math.round(v * 100) / 100 });
  }
});
$('bf').addEventListener('click', e => {
  if (e.target.id === 'f3d-bf-reset') { if (HOST.onEdit && P && P.bf) { BF_MSG = ''; HOST.onEdit({ bf: {}, bfPos: { edgeB: null, edgeL: null } }); } }   // 排法全部回預設＋陣列回到 RF 板中間
  if (e.target.id === 'f3d-bf-follow') { if (HOST.onEdit && P && P.bf) { BF_MSG = ''; HOST.onEdit({ antFollow: true }); } return; }   // 天線陣列改回跟著 BF IC（BF IC 不動）
  const ab = e.target.closest('.bf-auto');
  if (ab) {
    const k = ab.dataset.k, inp = ab.parentElement.querySelector('input'), a = document.activeElement;
    if (a && a.tagName === 'INPUT' && $('bf').contains(a)) {
      if (a === inp) { BF_DROP = true; a.value = a.defaultValue; a.blur(); BF_DROP = false; }   // 這一格打到一半 → 放棄
      else a.blur();                                                                         // 別格打到一半 → 照常送出（同步重算），再清這一格
    }
    const ps = P && P.bf && P.bf.pos, at = P && P.bf && P.bf.at;
    // 固定了 BF IC 的座標（偏移剛好是 0 也一樣）或陣列有偏移（沒固定、偏移是參數控制台填的）→ 清掉、回到置中
    const set = !!(at && (k === 'edgeB' ? at.b : at.l) != null) || !!(ps && Math.abs(k === 'edgeB' ? ps.dx : ps.dz) > 1e-9);
    if (k === 'edgeB' || k === 'edgeL') { if (set) bfPosEdit({ [k]: null }); else { BF_MSG = ''; renderBf(); } }
    else if (P && P.bf && P.bf.opts && P.bf.opts[k] != null) bfEdit({ [k]: undefined }); else renderBf();
  }
});

/* ── 疊板與排列（使用者回報「看不出來要如何設定誰在上誰在下」）：
   上面一張平面圖（從天線面看、I/O 端朝下，跟參數控制台的「左／右／上方／下方」同一個看法）、下面一張疊層剖面（前蓋在上、後殼在下）。
   兩張圖都是工具的計算（Fr2Calc.layout）照比例畫的；顏色＝3D 上三片板子的顏色 ── */
const CONN_EDGE = { left: '左邊', right: '右邊', top: '上邊（遠離 I/O 端）', bottom: '下邊（I/O 端）', '': '（Digital 整片在 RF 板底下）' };
const SIDE_WORD = { left: '左邊', right: '右邊', top: '上方（遠離 I/O 端）', bottom: '下方（I/O 端）' };
/* 排列的文字（參數控制台的座標）：板子的左下角離 RF 板左下角，往上／往右（負＝往下／往左） */
function posTxt(k) { const q = P.lay.pos && P.lay.pos[k]; return q ? '往上 ' + f1(q.x) + '、往右 ' + f1(q.z) + ' mm' : '—'; }
function connTxt() {
  const q = P.lay.conn; if (!q) return '沒有（RF 板跟 Digital 板沒有重疊）';
  return 'RF 板' + (CONN_EDGE[q.edge] || '') + (q.onMid ? '、RF 中線上' : '（中線不在重疊範圍 → 夾進來）') + ' · 重疊 ' + f1(q.along) + ' × ' + f1(q.across) + ' mm';
}
function svgRect(x, y, w, h, fill, stroke, extra) { return '<rect x="' + f2(x) + '" y="' + f2(y) + '" width="' + f2(Math.max(0, w)) + '" height="' + f2(Math.max(0, h)) + '" fill="' + fill + '"' + (stroke ? ' stroke="' + stroke + '"' : '') + (extra || '') + '/>'; }
function svgText(x, y, t, fs, col, anchor, extra) { return '<text x="' + f2(x) + '" y="' + f2(y) + '" font-size="' + f2(fs) + '" fill="' + (col || '#e6ecf2') + '" text-anchor="' + (anchor || 'middle') + '" font-family="Noto Sans TC,Microsoft JhengHei,sans-serif"' + (extra || '') + '>' + esc(t) + '</text>'; }
function stkPlanSvg() {
  const lay = P.lay, L = lay.L, W = lay.W, pad = Math.max(L, W) * 0.09, fs = Math.max(L, W) / 24, sw = Math.max(L, W) / 260;
  const X = z => pad + z, Y = x => pad + (L - x);                       // 從天線面看、I/O 端朝下：螢幕上＝+x、右＝+z
  const R = (q, fill, st, ex) => q ? svgRect(X(q.z0), Y(q.x1), q.z1 - q.z0, q.x1 - q.x0, fill, st, ex) : '';   // q＝null：合板沒有 PWR 板
  let s = '<svg class="stk-svg" viewBox="0 0 ' + f2(W + 2 * pad) + ' ' + f2(L + 2 * pad + fs * 1.6) + '" role="img" aria-label="平面排列（從天線面看、I/O 端朝下）">';
  s += svgRect(X(0), Y(L), W, L, '#26313c', '#8796a8', ' stroke-width="' + f2(sw) + '" rx="' + f2(EDGE_R) + '"');
  s += R(lay.pw, BOARD_COL.pw, BOARD_CSS.pw, ' stroke-width="' + f2(sw * 1.4) + '"');
  s += R(lay.dg, BOARD_COL.dg, BOARD_CSS.dg, ' stroke-width="' + f2(sw * 1.4) + '"');
  s += R(lay.rf, BOARD_COL.rf, BOARD_CSS.rf, ' stroke-width="' + f2(sw * 1.4) + '" fill-opacity="0.88"');   // RF 在最上層（從天線面看蓋在 Digital 上）
  s += R(lay.arr, 'none', '#d2ad52', ' stroke-width="' + f2(sw * 1.2) + '"');
  if (LAY.conn) s += R(LAY.conn, '#0b0d10', '#c9d6e2', ' stroke-width="' + f2(sw) + '"');
  (lay.wins || (lay.win ? [lay.win] : [])).forEach(q => { s += R(q, 'none', '#d2ad52', ' stroke-dasharray="' + f2(fs * 0.5) + ' ' + f2(fs * 0.3) + '" stroke-width="' + f2(sw) + '"'); });   // 塑膠窗畫在最上面（虛線；十字形＝每一塊）
  const lab = (q, t) => s += svgText(X((q.z0 + q.z1) / 2), Y((q.x0 + q.x1) / 2) + fs * 0.35, t, fs);
  if (lay.pw) lab(lay.pw, 'PWR'); lab(lay.dg, lay.pw ? 'Digital' : 'Digital（含 PWR）'); lab({ x0: lay.arr.x0, x1: lay.arr.x1, z0: lay.arr.z0, z1: lay.arr.z1 }, '天線陣列');
  const rfLab = { x0: lay.rf.x0, x1: lay.rf.x0 + fs * 2.2, z0: lay.rf.z0, z1: lay.rf.z1 }; lab(rfLab, 'RF');
  s += svgText(X(W / 2), Y(0) + pad * 0.72, '▼ I/O 端（下）', fs * 0.85, '#a3b3c4');
  s += svgText(X(-pad * 0.5), Y(L / 2), '左', fs * 0.85, '#a3b3c4') + svgText(X(W + pad * 0.5), Y(L / 2), '右', fs * 0.85, '#a3b3c4');
  s += svgText(X(W / 2), Y(L) - pad * 0.3, '上（遠離 I/O 端）', fs * 0.85, '#a3b3c4');
  return s + '</svg>';
}
function stkSideSvg() {
  // 剖面方向：橫切連接器那一條邊（看得到 RF 跟 Digital 重疊、連接器夾在中間）；沒有連接器 → 沿寬度
  const lay = P.lay, st = P.stack, th = P.th, alongX = !!(LAY.conn && !LAY.conn.alongX);
  const span = alongX ? lay.L : lay.W, A = q => alongX ? [q.x0, q.x1] : [q.z0, q.z1];
  const yt0 = LAY.yTop, yb0 = LAY.yBot, ex = Math.min(3, Math.max(1, span * 0.5 / (yt0 - yb0)));   // 厚度方向放大（整機很扁，照比例看不清楚疊層）
  const yt = yt0 * ex, yb = yb0 * ex, Ht = yt - yb, pad = span * 0.05, fs = span / 20, lw = span * 0.3, minT = Ht / 45;
  const X = u => pad + u, Y = y => pad + (yt - y * ex);
  const band = (a0, a1, y0, y1, fill, xt) => { const t = Math.max((y1 - y0) * ex, minT), m = (y0 + y1) / 2; return svgRect(X(a0), Y(m) - t / 2, a1 - a0, t, fill, '', xt); };
  let s = '<svg class="stk-svg" viewBox="0 0 ' + f2(span + 2 * pad + lw) + ' ' + f2(Ht + 2 * pad + fs) + '" role="img" aria-label="疊層剖面（前蓋在上、後殼在下）">';
  const fin = (y0, y1, a0, a1, col) => { if (!(y1 - y0 > 0.5)) return; const n = Math.max(6, Math.round((a1 - a0) / (span / 28))); for (let i = 0; i < n; i++) { const u = a0 + (i + 0.5) * (a1 - a0) / n; s += svgRect(X(u - span / 260), Y(y1), span / 130, (y1 - y0) * ex, col); } };
  const hc = '#7f8b97';
  fin(yb, LAY.yBase0, 0, span, '#9aa5b0');
  s += band(0, span, LAY.yBase0, LAY.yCavR, hc);
  s += band(0, LAY.wall, LAY.yCavR, LAY.yFC, hc) + band(span - LAY.wall, span, LAY.yCavR, LAY.yFC, hc);
  const win = lay.win ? A(lay.win) : null;
  if (win) { s += band(0, win[0], LAY.yFC, LAY.yFC1, hc) + band(win[1], span, LAY.yFC, LAY.yFC1, hc);
    const fh = P.front.FH; if (fh > 0) { fin(LAY.yFC1, LAY.yFC1 + fh, 0, Math.max(0, win[0] - fh * 0.3), '#9aa5b0'); fin(LAY.yFC1, LAY.yFC1 + fh, Math.min(span, win[1] + fh * 0.3), span, '#9aa5b0'); }
    s += band(win[0], win[1], lay.radGap, lay.radGap + lay.radT, '#e8e3d6'); }
  else { s += band(0, span, LAY.yFC, LAY.yFC1, hc); fin(LAY.yFC1, LAY.yFC1 + P.front.FH, 0, span, '#9aa5b0'); }
  const rf = A(lay.rf), dg = A(lay.dg), pw = lay.pw ? A(lay.pw) : null;
  if (pw) s += band(pw[0], pw[1], LAY.boards.pw.y0, LAY.boards.pw.y1, BOARD_COL.pw, ' stroke="' + BOARD_CSS.pw + '" stroke-width="' + f2(span / 300) + '"');
  s += band(rf[0], rf[1], LAY.yRF0, 0, BOARD_COL.rf, ' stroke="' + BOARD_CSS.rf + '" stroke-width="' + f2(span / 300) + '"');
  s += band(dg[0], dg[1], LAY.boards.dg.y0, LAY.boards.dg.y1, BOARD_COL.dg, ' stroke="' + BOARD_CSS.dg + '" stroke-width="' + f2(span / 300) + '"');
  if (LAY.conn) { const c = A(LAY.conn); s += svgRect(X(c[0]), Y(LAY.conn.y1), c[1] - c[0], (LAY.conn.y1 - LAY.conn.y0) * ex, '#0b0d10', '#c9d6e2', ' stroke-width="' + f2(span / 400) + '"'); }   // 疊板：RF 背面 → Digital 正面；平對接：跨在兩片之間
  const tx = X(span) + pad * 0.6, tl = (y, t, col) => s += svgText(tx, Y(y) + fs * 0.35, t, fs * 0.9, col || '#e6ecf2', 'start');
  tl(LAY.yFC1 + Math.max(P.front.FH, 0) * 0.5, '前蓋＋鰭片'); tl(-th.rf / 2 + fs * 0.5, isFlat() ? 'RF＋Digital' + (lay.pw ? '＋PWR' : '') + '（同一層）' : 'RF', BOARD_CSS.rf);
  if (!isFlat()) tl((LAY.boards.dg.y0 + LAY.boards.dg.y1) / 2 - fs * 0.3, lay.pw ? 'Digital＋PWR' : 'Digital（含 PWR）', BOARD_CSS.dg); tl((LAY.yBase0 + LAY.yCavR) / 2 - fs * 0.9, '後殼＋鰭片');
  s += svgText(X(span / 2), pad * 0.8, (alongX ? '剖面沿長度（左＝I/O 端）' : '剖面沿寬度（左＝左邊）') + (ex > 1.05 ? ' · 厚度 ×' + f1(ex) : ''), fs * 0.75, '#a3b3c4');
  return s + '</svg>';
}
function renderStk() {
  const lay = P.lay, g = P.g, st = P.stack;
  const leg = ['rf', 'dg', 'pw'].filter(k => LAY.boards[k]).map(k => '<span><i style="background:' + BOARD_COL[k] + ';box-shadow:inset 0 0 0 1px ' + BOARD_CSS[k] + '"></i>' + PART_NAME[k] + '</span>').join('') + '<span><i style="background:#d2ad52"></i>天線陣列／塑膠窗</span>';
  const dgN = hasPw() ? 'Digital 板＋PWR 板' : 'Digital 板（含 PWR）';
  let h = (isFlat() ? '<p class="note"><b>平對接</b>：<b>RF 板</b>跟 <b>' + dgN + '</b> 在同一層並排、不重疊（' + (lay.face === 'front' ? '天線面' : '背面') + '對齊，板厚不同時另一面不齊），中間用連接器跨過去；上面是前蓋（上蓋）、下面是後殼（下方 heatsink）。</p>'
      : dgTop() ? '<p class="note"><b>疊板・Digital 在上</b>（由上往下）：天線罩 → 前蓋（上蓋）→ <b>' + dgN + '</b>' + (hasPw() ? '（同一水平）' : '') + ' → <b>RF 板</b> → 後殼（下方 heatsink）。Digital 板在 RF 天線面<b>前面</b>（前腔裡、不可以蓋到天線），在重疊的那一條邊用板對板連接器接起來。</p>'
      : '<p class="note"><b>疊板・RF 在上</b>（由上往下）：天線罩 → 前蓋（上蓋）→ <b>RF 板</b> → <b>' + dgN + '</b>' + (hasPw() ? '（同一水平）' : '') + ' → 後殼（下方 heatsink）。Digital 板在 RF 板<b>底下</b>，在重疊的那一條邊用板對板連接器接起來。</p>') +
    '<p class="note"><b>熱往哪一面</b>：後殼 ← ' + esc(sinkWho('rear')) + '；前蓋 ← ' + esc(sinkWho('front')) + '（參數控制台「熱往哪一面」；個別元件在元件設定的「走哪一面」改）。</p>';
  if (isSingle()) h += '<p class="note"><b>單面散熱</b>：三片板子的熱全部往後殼（下方 heatsink）；前蓋' + (plasticFront() ? '是整片塑膠天線罩（沒有金屬蓋）' : '是金屬平板＋塑膠窗、不散熱（不長鰭片、沒有凸台）') + '。</p>';
  h += '<div class="stk-h">平面排列 · 從天線面看、I/O 端朝下</div>' + stkPlanSvg() + '<div class="stk-leg">' + leg + '</div>';
  h += '<dl class="kv kvw"><dt title="板子的左下角離 RF 板左下角（從天線面看、I/O 端朝下）；負＝往下／往左">Digital 板位置</dt><dd>' + esc(posTxt('dg')) + '</dd>' +
    (hasPw() ? '<dt title="跟 Digital 同一水平">PWR 板位置</dt><dd>' + esc(posTxt('pw')) + '</dd>' : '<dt>PWR</dt><dd>跟 Digital 合板</dd>') +
    '<dt title="疊板＝RF 板跟 Digital 板重疊的那一條邊；平對接＝跨在兩片之間；都在 RF 板的中線上；高＝連接器高度">板對板連接器</dt><dd>' + esc(connTxt()) + '</dd></dl>';
  h += '<div class="stk-h">疊層剖面 · 前蓋在上、後殼在下（照比例；板子至少畫成看得見的厚度）</div>' + stkSideSvg();
  h += '<dl class="kv kvw"><dt>連接器高度' + (isFlat() ? '（對齊的那一面往外凸）' : dgTop() ? '（RF 天線面到 Digital／PWR）' : '（RF 背面到 Digital／PWR）') + '</dt><dd>' + f1(lay.b2b) + ' mm</dd><dt>後腔／' + (plasticFront() ? '罩的腔' : '前腔') + '（殼體）</dt><dd>' + f1(st.cavR) + '／' + f1(st.cavFin) + ' mm</dd><dt>PCB離下蓋內壁高（最底下那片板子）</dt><dd>' + f1(st.baseH) + ' mm</dd>' +
    '<dt>板厚 RF／Digital' + (hasPw() ? '／PWR' : '') + '</dt><dd>' + f2(P.th.rf) + '／' + f2(LAY.boards.dg.t) + (hasPw() ? '／' + f2(LAY.boards.pw.t) : '') + '</dd></dl>';
  h += '<p class="note">要改整機架構（疊板誰在上／平對接）、板子位置、PWR 分板／合板、熱方向、連接器高度：參數控制台「FR2 疊板・天線」。哪一面有熱進來，那一面才長鰭片（計算也照它）。</p>';
  (P.warn || []).filter(w => /伸進|塑膠窗|重疊|掃描範圍|熱往前蓋|連接器|平對接|間隔/.test(w)).forEach(w => { h += '<div class="warn">⚠ ' + esc(w) + '</div>'; });
  $('stk').innerHTML = h;
}
/* ── 鰭片 · 圓角（兩面散熱器；工具的計算）＋3D 的圓角 ── */
function renderFin() {
  const g = P.g, one = k => {
    const s = P[k], name = SINK_NAME[k] + (k === 'rear' ? '（下方 heatsink）' : '（上蓋）');
    let h = '<div class="sinkh">' + name + ' <small>散 ' + esc(sinkWho(k)) + ' 的熱</small></div>';
    if (!(s.Q > 0)) return h + '<p class="note">沒有熱往這一面 → 不長鰭片。</p>';
    if (s.drc) return h + '<div class="warn">' + esc(String(s.drc).replace(/^⛔\s*/, '')) + '</div>';
    h += '<dl class="kv"><dt>鰭片</dt><dd>' + (s.FH > 0 ? finN(s) + ' × ' + f1(s.FH) + ' mm' : '不需要（基板就夠）') + '</dd>' +
      '<dt title="air gap＝相鄰兩片之間的空氣間隙；pitch＝中心距">厚 · air gap · pitch</dt><dd>' + esc(finSpecTxt(k)) + '</dd>' +
      '<dt>h · η_fin</dt><dd>' + f2(s.h) + ' W/m²K · ' + (isFinite(s.eta) ? s.eta.toFixed(3) : '—') + '</dd>' +
      '<dt>熱負載（實際）</dt><dd>' + f1(s.Q) + ' W</dd>' +
      '<dt>基板溫度 T_base</dt><dd>' + f1(s.THB) + ' °C</dd>' +
      '<dt title="參數控制台「基座擴散」：瓶頸元件正下方的基座比整片平均熱多少">基座擴散</dt><dd>' + (s.spread ? 'K ' + f0(s.spread.k) + ' · 瓶頸下方 ' + (s.spread.bn >= 0 ? '+' : '−') + f1(Math.abs(s.spread.bn)) + ' °C' : '不計（整片同溫）') + '</dd>' +
      '<dt>瓶頸</dt><dd>' + esc(s.bn || '—') + '</dd></dl>';
    if (k === 'front' && s.capShare > 0) h += '<p class="note">塑膠窗旁 <b>' + Math.round(s.capShare * 100) + '%</b> 的鰭片照掃描角斜切（面積已計入計算）；3D 每片每 ' + f1(P.lay.L / Math.max(40, Math.min(600, Math.round(P.lay.L / 2)))) + ' mm 取一點。</p>';
    return h;
  };
  const rIn = (k, lab, tip) => '<div class="row"><span title="' + esc(tip) + '">' + lab + '</span><input type="number" id="f3d-r-' + k + '" min="0" step="0.5" value="' + (P.r && typeof P.r[k] === 'number' ? P.r[k] : '') + '" placeholder="' + R3D_DEF[k] + '" aria-label="' + esc(lab) + '（空白＝預設 ' + R3D_DEF[k] + ' mm）"><span class="x">mm</span></div>';
  $('fin').innerHTML = one('rear') + one('front') + '<div class="sinkh">圓角 <small>只改 3D，不算進面積</small></div>' +
    rIn('fin', '鰭片兩端 R', '每一片鰭片兩端（鰭尖那兩個角）的圓角；0＝直角。只改 3D 外形，散熱面積照沒有圓角算') +
    rIn('rad', '天線罩四角 R', '塑膠天線罩的四個角（平面）') + rIn('base', '外殼四角 R', '後殼、前蓋的四個角（平面）') +
    rIn('edge', '殼邊 R', '前蓋頂面、後殼底面（鰭片那一面）外緣的稜邊倒圓角；0＝只有小倒角。不會比外殼四角 R 大、也不超過板厚') +
    '<p class="note">空白＝預設（鰭片 0、天線罩 ' + R3D_DEF.rad + '、外殼 ' + R3D_DEF.base + '、殼邊 0 mm）；按「儲存專案」跟著專案存。</p>';
}
$('fin').addEventListener('change', e => {
  const t = e.target, m = t && t.id && /^f3d-r-(fin|rad|base|edge)$/.exec(t.id); if (!m || !HOST.onEdit) return;
  const raw = String(t.value).trim(), v = +raw;
  if (raw !== '' && !(isFinite(v) && v >= 0)) { t.value = t.defaultValue; return; }   // 亂打／負的 → 放回原值
  const r = Object.assign({}, P.r || {});
  if (raw === '') delete r[m[1]]; else r[m[1]] = Math.round(v * 10) / 10;
  HOST.onEdit({ r3d: r });
});
/* ── 構圖規則與假設（同 FR1 的格式：一行重點＋i 裡的完整說明） ── */
function renderAsm() {
  const q = (k, t) => '<div class="q" id="f3d-a-' + k + '"><div>' + t + '<button type="button" class="hlp" data-hfor="f3d-a-' + k + '-t" aria-label="說明：' + t + '" aria-expanded="false">i</button></div>' +
    '<p id="f3d-a-' + k + '-s"></p><div class="hlpc" id="f3d-a-' + k + '-t"></div></div>';
  $('asm').innerHTML = q('stk', '① 疊板順序') + q('ref', '② 元件相對高度') + q('body', '③ 元件本體高度') + q('ped', '④ 凸台與 TIM') + q('bf', '⑤ BF IC') + q('therm', '⑥ 熱分佈：三片板子');
}
function asmSet(k, short, full, bad) {
  const sEl = $('a-' + k + '-s'); if (!sEl) return; sEl.innerHTML = short; sEl.classList.toggle('bad', !!bad);
  $('a-' + k + '-t').innerHTML = full; $('a-' + k).classList.toggle('bad', !!bad);
}
function refreshAsm() {
  if (!$('a-stk-s')) renderAsm();
  const st = P.stack, lay = P.lay, L = LAY;
  asmSet('stk', orderTxt() + ' · 後殼 ← ' + esc(sinkShort('rear')) + ' · 前蓋 ← ' + esc(sinkShort('front')),
    '由上往下：塑膠天線罩（離天線面 ' + f1(lay.radGap) + '、厚 ' + f1(lay.radT) + '）→ 前蓋＝上蓋（' + st.fcT + '）→ 殼體內部（後腔 ' + f1(st.cavR) + '＝基座 → 後殼開口、前腔 ' + f1(st.cavFin) + '＝開口 → 前蓋內面）：' +
    (dgTop() ? 'Digital 板＋PWR 板（RF 天線面往上 ' + f1(lay.b2b) + '）→ RF 板' : isFlat() ? 'RF＋Digital 板同一層' : 'RF 板 → 板對板 ' + f1(lay.b2b) + ' → Digital 板＋PWR 板（同一水平）') + '，最底下那片 PCB 離下蓋內壁 ' + f1(st.baseH) + ' → 後殼基座 ' + st.tBase + '＝下方 heatsink（基座內面＝基準 0）。' +
    '<br>熱往後殼：' + esc(sinkWho('rear')) + '；熱往前蓋：' + esc(sinkWho('front')) + '（參數控制台「熱往哪一面」、元件設定「走哪一面」）。元件放在朝它那一面的板面；導熱方式是 Thermal Via／Copper Coin 的放在板子另一面，熱穿過板子再經凸台到殼體（同 FR1）。');
  const cl = [...new Set(L.clamped.map(o => o.row.name))];
  asmSet('ref', cl.length ? '⚠ 超出那一片板子、擺在板邊：<b>' + esc(cl.join('、')) + '</b>' : '距三片板子最下緣（I/O 端）· 量到元件中心',
    'FR2 的元件相對高度＝距三片板子最下緣（I/O 端）的距離，量到元件中心（跟元件設定同一個值）；3D 的長度位置＝Bottom 邊距＋元件相對高度。BF IC 照排法（高度自動帶最上面那一列）。' + (cl.length ? '<br>超出那一片板子的擺在板邊：<b>' + esc(cl.join('、')) + '</b>。' : ''), cl.length);
  const prov = [...new Set(L.inst.filter(o => o.body.hK === 'prov' || o.body.sizeK === 'prov').map(o => o.row.name))];
  asmSet('body', prov.length ? '⚠ 暫定（沒有 AI-Thermal 規格）：<b>' + esc(prov.join('、')) + '</b>' : '全部取自 AI-Thermal 規格或元件表',
    prov.length ? '沒有 AI-Thermal 規格：<b>' + esc(prov.join('、')) + '</b> → 暫用同類元件的規格（或 ' + GHOST_H + ' mm 薄片、BF IC 用中心距的 55%）。凸台高度跟著它。' : '全部取自 AI-Thermal 規格或元件表。', prov.length);
  const tl = [...new Set(L.tall.map(o => o.row.name))], crs = [...new Set(L.cross.map(o => o.row.name))], scs = [...new Set(L.scan.map(o => o.row.name))], pb = tl.length || crs.length || scs.length;
  const npk = (L.pockets || []).length, nb = L.bosses.length;
  asmSet('ped', tl.length ? '⚠ 頂到前蓋：<b>' + esc(tl.join('、')) + '</b>' : crs.length ? '⚠ 凸台穿過別的板子：<b>' + esc(crs.join('、')) + '</b>' : scs.length ? '⚠ 凸台在天線掃描範圍：<b>' + esc(scs.join('、')) + '</b>'
      : nb ? '後殼鰭片側補肉 ' + nb + ' 處：' + esc(bossTxt()) : '凸台從這顆走的那一面長到元件，中間是 TIM（計算用的填縫厚度）',
    '每顆元件一個凸台：從它走的那一面（前蓋或後殼）的內面長到 TIM，TIM 厚＝計算用的填縫厚度（TIM_t；沒有型號時是參數控制台的 t_Pad／t_Putty／t_Grease）；凸台四周比接觸面大 1 mm。接觸面＝工具算 R_TIM 用的同一個面積。' +
    '<br>板子貼基座（「PCB離下蓋內壁高」小）時，板子背面的元件／TIM／連接器低過基座內面 → 在基座挖凹槽（四周比接觸面大 ' + PK_C + ' mm；熱往後殼的 TIM 貼凹槽底）' + (npk ? '：目前 ' + npk + ' 個' : '') + '；凹槽底到鰭片側至少留 ' + T_MIN + ' mm，不夠就在鰭片側局部外凸（補肉，四周肉厚 ' + BOSS_WALL + ' mm）。補肉只改 3D：重量、鰭片面積與溫度照沒有補肉的後殼算。' +
    (nb ? '<br>補肉：<b>' + esc(bossTxt()) + '</b>。' + (L.bosses.some(b => b.pks.length) ? bossFree(Math.max(...L.bosses.filter(b => b.pks.length).map(b => b.h))) + '。' : '') : '') +
    (tl.length ? '<br><b>元件（含 TIM）頂到前蓋、凸台長不出來</b>：' + esc(tl.join('、')) + ' → 前腔不夠深，或把「PCB離下蓋內壁高」調低。' : '') +
    (crs.length ? '<br><b>凸台或本體要穿過另一片板子</b>：' + esc(crs.join('、')) + '（例：RF 板背面的元件落在跟 Digital 重疊的那一段、Digital 的元件往前蓋走卻在 RF 板底下）→ 移開，或在元件設定改走另一面。' : '') +
    (scs.length ? '<br><b>熱往前蓋的凸台落在天線掃描範圍</b>（前腔裡離天線陣列太近；塑膠窗範圍內前蓋根本沒有金屬）：' + esc(scs.join('、')) + '。' : ''), pb);
  asmSet('bf', (L.pl ? 'BF IC ' + L.pl.r + ' × ' + L.pl.c + (L.pl.split ? ' · ' + (L.pl.axis === 'tb' ? '上下' : '左右') + '各半（H／V）＋分隔牆' : '') : '沒有 BF IC 排法'),
    'BF IC 由工具照天線陣列排（每顆在它負責的子陣列正後方），3D 照畫；H／V 極化各一半（左右或上下各半，「BF IC」分頁選），兩組之間是後殼的分隔牆（從後殼內面長到 RF 板背面前 0.3 mm）' +
    (L.wallOff ? '——BF IC 改走前蓋，前蓋在陣列那裡是塑膠窗 → 不畫分隔牆' : '') + '。');
  asmTherm();
  $('asm-cnt').textContent = cl.length || pb || L.overlaps.length ? '⚠' : '';
}
function asmTherm() {
  if (!$('a-therm-s')) return;
  const F = TFLD && TFLD.seq === TF_SEQ ? TFLD : null, st = F ? F.st : null, r = s => s ? f1(s.min) + '→' + f1(s.max) : '—';
  asmSet('therm', F ? '估計 · RF ' + r(st[0]) + ' · Digital ' + r(st[1]) + ' · PWR ' + r(st[2]) + ' °C（不影響計算）'
    : '估計（按「熱分佈」才算）：以工具的元件與散熱器溫度當邊界，不影響計算', tfHelpHtml());
}
/* ── 模型樹、顯示／隱藏（同 FR1） ── */
function treeItems() {
  const g = P.g, lay = P.lay, L = LAY, R = P.rear, F = P.front, st = P.stack;
  const nbf = L.inst.filter(o => o.bf).length, nc = L.inst.length - nbf, ped = L.inst.filter(o => !o.tall && o.pedH > 0.2).length;
  return [
    { key: 'front', tag: 'param', name: plasticFront() ? '前蓋（整片塑膠罩，沒有金屬蓋）' : isSingle() ? '前蓋（單面散熱：不散熱）' : '前蓋', short: '厚 ' + st.fcT + (lay.win ? ' · 塑膠窗 ' + f0(lay.win.x1 - lay.win.x0) + '×' + f0(lay.win.z1 - lay.win.z0) : ''), spec: '厚 ' + st.fcT + ' · 前腔 ' + st.cavF + (lay.win ? ' · 塑膠窗 ' + f0(lay.win.x1 - lay.win.x0) + ' × ' + f0(lay.win.z1 - lay.win.z0) : '') },
    { key: 'ffin', tag: 'param', name: '前蓋鰭片 × ' + (F.FH > 0 ? F.nf : 0), short: f1(F.FH) + ' 高 · 窗旁斜切', spec: f1(F.FH) + ' 高 · ' + finSpecTxt('front') + ' · 塑膠窗旁照掃描角斜切' },
    { key: 'radome', tag: 'param', name: '塑膠天線罩', short: '離天線面 ' + f1(lay.radGap) + ' · 厚 ' + f1(lay.radT), spec: '離天線面 ' + f1(lay.radGap) + ' · 厚 ' + f1(lay.radT) + ' · 蓋住整個塑膠窗' },
    { key: 'dgb', tag: 'param', name: 'Digital 板' + (hasPw() ? '' : '（含 PWR）'), short: f0(lay.dg.x1 - lay.dg.x0) + '×' + f0(lay.dg.z1 - lay.dg.z0) + (isFlat() ? ' · 跟 RF 同一層' : ' · 離 RF ' + f1(lay.b2b)),
      spec: f0(lay.dg.x1 - lay.dg.x0) + ' × ' + f0(lay.dg.z1 - lay.dg.z0) + ' × ' + f2(L.boards.dg.t) + (isFlat() ? ' · 跟 RF 板同一層（平對接）' : dgTop() ? ' · RF 天線面前面、離天線面 ' + f1(lay.b2b) + ' mm' : ' · RF 板底下、離 RF 板背面 ' + f1(lay.b2b) + ' mm') + ' · 熱往' + SINK_NAME[L.boards.dg.sink] },
    { key: 'b2b', tag: 'deco', name: '板對板連接器', short: isFlat() ? '跨在 RF ↔ Digital 之間' : dgTop() ? 'RF 天線面 ↔ Digital 背面' : 'RF 背面 ↔ Digital 正面', spec: (isFlat() ? '平對接：跨在 RF 板跟 Digital 板之間（對齊的那一面往外凸）' : 'RF 板跟 Digital 板重疊的那一條邊') + '、RF 板的中線上；高＝連接器高度（大小示意）' },
    { key: 'rfb', tag: 'param', name: 'RF 板', short: f0(lay.rf.x1 - lay.rf.x0) + '×' + f0(lay.rf.z1 - lay.rf.z0) + '×' + f2(P.th.rf), spec: f0(lay.rf.x1 - lay.rf.x0) + ' × ' + f0(lay.rf.z1 - lay.rf.z0) + ' × ' + f2(P.th.rf) + ' · ' + (dgTop() ? '' : '最上層、') + '天線面朝前蓋（y＝0）· 熱往' + SINK_NAME[L.boards.rf.sink] },
    { key: 'ant', tag: 'data', name: '天線單元' + (L.pl ? ' × ' + L.pl.elemRows * L.pl.elemCols : ''), short: L.pl ? L.pl.elemRows + ' × ' + L.pl.elemCols : '陣列外框', spec: L.pl ? L.pl.elemRows + ' × ' + L.pl.elemCols + '（間距 ' + f2(L.pl.px) + ' × ' + f2(L.pl.pz) + '）' : '只畫陣列外框' },
    { key: 'bf', tag: 'data', name: 'BF IC × ' + nbf + hidTxt('bf'), short: L.pl ? L.pl.r + ' 列 × ' + L.pl.c + ' 行' : '—', spec: L.pl ? L.pl.r + ' 列 × ' + L.pl.c + ' 行 · 每顆 ' + L.pl.sx + ' × ' + L.pl.sz + ' 單元' + (L.pl.split ? ' · ' + bfGrpTxt(L.pl) : '') : '沒有排法' },
    ...(lay.pw ? [{ key: 'pwb', tag: 'param', name: 'PWR 板', short: f0(lay.pw.x1 - lay.pw.x0) + '×' + f0(lay.pw.z1 - lay.pw.z0), spec: f0(lay.pw.x1 - lay.pw.x0) + ' × ' + f0(lay.pw.z1 - lay.pw.z0) + ' × ' + f2(L.boards.pw.t) + ' · 跟 Digital 同一水平 · 熱往' + SINK_NAME[L.boards.pw.sink] }] : []),
    { key: 'comp', tag: 'data', name: '元件 × ' + nc + hidTxt('c'), short: 'AI-Thermal ' + (L.src.ait || 0) + ' · 元件表 ' + (L.src.data || 0) + ' · 暫定 ' + (L.src.prov || 0), spec: '本體大小／高度：AI-Thermal 規格 ' + (L.src.ait || 0) + ' · 元件表 ' + (L.src.data || 0) + ' · 暫定 ' + (L.src.prov || 0) },
    { key: 'ped', tag: 'data', name: '凸台＋TIM × ' + ped, short: '殼體 → TIM → 元件', spec: '每顆元件一個凸台（它走的那一面的內面 → TIM）；TIM 厚＝計算用的填縫厚度' },
    { key: 'wallbf', tag: 'data', name: 'BF IC 分隔牆', short: L.wallRect ? '厚 ' + f1(bfWallTh(L.wallRect)) : '不分組', spec: L.wallRect ? bfWallWhere() + '，厚 ' + f1(bfWallTh(L.wallRect)) + ' mm' : '不分組（沒有分隔牆）' },
    { key: 'rear', tag: 'param', name: '後殼（基板＋外框牆）', short: '基板 ' + st.tBase + ' · 牆 ' + f1(L.wall), spec: '基板 ' + st.tBase + ' · 後腔 ' + f1(st.cavR) + '（基座 → 後殼開口）· 外框牆 ' + f1(L.wall) + (L.pockets && L.pockets.length ? ' · 基座凹槽 ' + L.pockets.length + ' 個' : '') + (L.bosses.length ? ' · 鰭片側補肉：' + bossTxt() : '') },
    { key: 'io', tag: 'edit', name: '數位 I/O × ' + ioList().length + hidTxt('io'), short: ioList().map((_, i) => ioLabel(i)).join('、') || '沒有', spec: '後殼 I/O 端的接頭：' + (ioList().map((_, i) => ioLabel(i)).join('、') || '沒有') + '（示意；「I/O」分頁調整）' },
    { key: 'rfin', tag: 'param', name: '後殼鰭片 × ' + (R.FH > 0 ? R.nf : 0), short: f1(R.FH) + ' 高', spec: f1(R.FH) + ' 高 · ' + finSpecTxt('rear') },
  ];
}
function buildTree() {
  $('tree').innerHTML = treeItems().map(t => '<li data-part="' + t.key + '"' + (t.short ? ' title="' + esc(t.spec) + '"' : '') + '><input type="checkbox" id="f3d-vis-' + t.key + '"' + (HIDE[t.key] ? '' : ' checked') + ' aria-label="顯示' + esc(t.name) + '">' +
    '<span class="nm">' + esc(t.name) + '</span>' + tg(t.tag) + '<span class="sp">' + esc(t.short || t.spec) + '</span></li>').join('');
}
function applyHide() {
  Object.keys(parts).forEach(k => (parts[k] || []).forEach(o => { const u = o.userData || {};
    o.visible = !HIDE[k] && !(u.selKey && HIDEI.has(u.selKey)) && !(u.kind === 'tim' && u.inst && (HIDEI.has('c:' + u.inst.key) || HIDE[u.inst.bf ? 'bf' : 'comp'])); }));
  hidePaint(); thermVisSync();
}
function hidKeys() {
  const n = { c: 0, bf: 0, io: 0 }; if (!LAY) return n;
  const ios = new Set(ioList().map(it => 'io:' + it.id));
  HIDEI.forEach(k => { const o = LAY.inst.find(q => 'c:' + q.key === k); if (o) n[o.bf ? 'bf' : 'c']++; else if (ios.has(k)) n.io++; });
  return n;
}
const hidTxt = t => { const n = hidKeys()[t]; return n ? '（個別隱藏 ' + n + '）' : ''; };
function hideSet(keys, on) {
  keys.forEach(k => { if (on) HIDEI.add(k); else HIDEI.delete(k); });
  if (on && SELK && keys.includes(SELK)) select(null);
  applyHide(); refreshComp(); refreshPorts(); buildTree(); updateTags(); selbarPaint();
}
function hidePaint() {
  const bar = $('hidebar'); if (!bar) return;
  const n = hidKeys(), tot = n.c + n.bf + n.io;
  bar.hidden = !tot; if (!tot) return;
  $('hidebar-t').innerHTML = '已隱藏 ' + [['元件', n.c], ['BF IC', n.bf], ['I/O', n.io]].filter(q => q[1]).map(q => q[0] + ' <b>' + q[1] + '</b>').join(' · ');
  hidebarPlace();
}
function hidebarPlace() {       // 疊在左下的操作提示／選取列（剖面時是剖面工具列）上面
  const bar = $('hidebar'); if (!bar || bar.hidden) return;
  const sr = stage.getBoundingClientRect(); let b = 10;
  ['hint', 'selbar', 'secbar'].forEach(id => { const el = $(id); if (!el || el.hidden) return; const q = el.getBoundingClientRect(); if (q.height) b = Math.max(b, sr.bottom - q.top + 6); });
  bar.style.bottom = Math.round(b) + 'px';
}
let flashBack = [];
function flash(k) {
  flashBack.forEach(([o, m]) => { o.material = m; }); flashBack = [];
  ROOT.querySelectorAll('#f3d-tree li').forEach(li => li.classList.toggle('sel', li.dataset.part === k));
  if (!k || state.mode !== 'real') return;
  (parts[k] || []).forEach(o => o.traverse(x => { if ((x.isMesh || x.isInstancedMesh) && !x.userData.secHelper) { flashBack.push([x, x.material]); x.material = MAT.hl; } }));
  setTimeout(() => { flashBack.forEach(([o, m]) => { o.material = m; }); flashBack = []; ROOT.querySelectorAll('#f3d-tree li.sel').forEach(li => li.classList.remove('sel')); }, 1400);
}
function fillPanels() {
  const g = P.g, lay = P.lay, st = P.stack, H = LAY.yTop - LAY.yBot;
  $('src').innerHTML = [
    ['整機長 L', f1(lay.L), '板子 ' + f0(lay.Lb) + ' + 上 ' + g.Top + ' + 下 ' + g.Btm],
    ['整機寬 W', f1(lay.W), '板子 ' + f0(lay.Wb) + ' + 左 ' + g.Left + ' + 右 ' + g.Right],
    ['整機高 H', f1(H), '後殼鰭片 ' + f1(P.rear.FH) + ' + 後殼基座 ' + st.tBase + ' + 後腔 ' + f1(st.cavR) + ' + ' + (plasticFront() ? '罩的腔 ' + f1(st.cavFin) + ' + 罩厚 ' + f1(lay.radT) : '前腔 ' + f1(st.cavFin) + ' + max(前蓋基座 ' + st.fcT + ' + 前蓋鰭片 ' + f1(P.front.FH) + ', 天線罩)') + '（殼體決定；板子照「PCB離下蓋內壁高」擺在裡面）'],
    [isFlat() ? '平對接' : '疊板', orderTxt(), (isFlat() ? 'Digital 跟 RF 同一層（' + (P.lay.face === 'front' ? '天線面' : '背面') + '對齊；' : dgTop() ? 'Digital 在 RF 天線面前面（' : 'Digital 在 RF 板底下（') + '左下角離 RF 板左下角 ' + posTxt('dg') + '）；' + (hasPw() ? 'PWR 跟 Digital 同一水平（' + posTxt('pw') + '）' : 'PWR 跟 Digital 合板') + '；板對板連接器：' + connTxt() +
      '；熱往後殼：' + sinkWho('rear') + '，熱往前蓋：' + sinkWho('front')],
    ['塑膠窗', lay.win ? f0(lay.win.x1 - lay.win.x0) + '×' + f0(lay.win.z1 - lay.win.z0) + (lay.wins && lay.wins.length > 1 ? '（十字形）' : '') : '—', '天線禁置區＋掃描範圍（水平、垂直都以每組 H／V 極化的中心為軸心，各 ±(掃描角＋餘裕)），取前蓋外表面那一層'],
    ['元件位置', '高度＋橫向', '長度＝Bottom＋元件相對高度（寫回元件設定）；橫向＝距板子左緣；BF IC 照排法'],
  ].map(([k, v, s], i) => i < 3 ? '<dt>' + k + '</dt><dd><b>' + esc(v) + '</b><span>' + esc(s) + '</span></dd>' : '<dt title="' + esc(s) + '">' + k + '</dt><dd title="' + esc(s) + '"><b>' + esc(v) + '</b></dd>').join('');
  const fins = q => !(q.Q > 0) ? '不長（沒有熱往這一面）' : q.drc ? '做不出來' : q.FH > 0 ? finN(q) + ' × ' + f1(q.FH) + ' mm' : '不需要（基板就夠）';
  $('sum').innerHTML = [['外形 L × W × H', f0(lay.L) + ' × ' + f0(lay.W) + ' × ' + f1(P.H) + ' mm'], ['整機體積', f2(P.V) + ' L'], ['整機重量', isFinite(P.kg) ? P.kg.toFixed(1) + ' kg' : '—'],
    ['後殼鰭片（' + sinkShort('rear') + '）', fins(P.rear)], ['前蓋鰭片（' + sinkShort('front') + '）', fins(P.front)], ['熱負載（實際）', f1(P.rear.Q + P.front.Q) + ' W'], ['瓶頸元件', P.bn || '—'], ['鰭片製程', P.rear.tech === P.front.tech ? P.rear.tech : '後殼 ' + P.rear.tech + '／前蓋 ' + P.front.tech]]
    .map(([k, v]) => '<dt>' + k + '</dt><dd>' + esc(v) + '</dd>').join('');
  $('status').innerHTML = '<span>專案 <b>' + esc(P.name) + '</b></span><span>FR2</span><span>體積 <b>' + f2(P.V) + ' L</b></span>' +
    '<span>後殼 <b>' + f1(P.rear.THB) + ' °C</b></span><span>前蓋 <b>' + f1(P.front.THB) + ' °C</b></span>' +
    '<span>WebGL2 · ' + (renderer.capabilities.isWebGL2 ? '硬體加速' : '相容模式') + '</span><span class="saved" id="f3d-saved">' + (P.dirty ? '● 有未存修改（按「💾 儲存專案」寫進資料庫）' : '') + '</span>';
}


/* ── 選取與編輯：點選；拖曳元件＝在板面上 2D 移動（長度＝元件相對高度、整列共用；橫向＝這一顆）；方向鍵微調、R 轉 90°、H 隱藏 ── */
let SELK = null, selBox = null, drag = null, flashObj = null, KJOB = null;
function findSel(k) { let f = null; if (k && rru) rru.traverse(o => { if (!f && o.userData && o.userData.selKey === k) f = o; }); return f; }
function selectRefresh() {
  if (selBox) { scene.remove(selBox); selBox.geometry.dispose(); selBox = null; }
  const o = findSel(SELK);
  if (SELK && !o) SELK = null;
  if (o) { holder.updateMatrixWorld(true); selBox = new THREE.BoxHelper(o, 0x0fb5c2); selBox.material.depthTest = false; selBox.renderOrder = 10; scene.add(selBox); }
  if (SELK) { const q = LAY.inst.find(x => 'c:' + x.key === SELK); if (q && q.row.qty > 1 && !q.bf) CEXP.add(q.row.key); }
  refreshComp(); refreshPorts(); updateTags(); selbarPaint();
}
function select(k, keepTab) {
  SELK = k;
  const io = !!k && k.startsWith('io:');
  if (k && !keepTab && state.edit) setTab(io ? 'io' : 'comp');
  selectRefresh();
  if (io) { const li = $('io-list').querySelector('li.sel'); if (li) li.scrollIntoView({ block: 'nearest' }); return; }
  const q = k && LAY.inst.find(x => 'c:' + x.key === k);
  if (q) { const row = ROOT.querySelector('.cr.sub[data-row="' + CSS.escape(q.row.key) + '"][data-i="' + q.i + '"]:not([hidden])') || ROOT.querySelector('.cr[data-row="' + CSS.escape(q.row.key) + '"]'); if (row) row.scrollIntoView({ block: 'nearest' }); }
}
function selbarPaint() {
  const on = !!SELK; $('selbar').hidden = !on; $('hint').hidden = on;
  if (!on) { hidebarPlace(); return; }
  const o = LAY.inst.find(q => 'c:' + q.key === SELK), t = portTgt(SELK);
  const h = t ? '已選取 <b>' + esc(ioLabel(t.p.i)) + '</b> · 按住拖曳移動 · ←→ 橫向' + (t.p.lock ? '（PCB 上的 SFP 籠一起動）' : ' · ↑↓ 高度') : o ? '已選取 <b>' + esc(o.row.name) + (o.row.qty > 1 ? ' #' + (o.i + 1) : '') + '</b>' + (o.bf ? ' · BF IC 跟著天線陣列排（「BF IC」分頁）' : ' · 按住拖曳移動 · ←→ 橫向 · ↑↓ ' + (multiOf(o) ? '3D 位置（這一顆）' : '相對高度') + ' · R 轉 90°') : '';
  $('selbar-t').innerHTML = h + ' · H 隱藏';
  const hb = $('selbar-hide'), hid = HIDEI.has(SELK); hb.textContent = hid ? '顯示' : '隱藏';
  hb.title = hid ? '這一個已在 3D 隱藏：按一下顯示回來（H）' : '在 3D 隱藏選取的這一個（H）；元件分頁的 👁 或左下「全部顯示」可以再顯示';
  hidebarPlace();
}
function updateTags() {                           // 接頭上的小標籤（SFP1、RJ45…）：「移動」模式或打開「I/O」分頁時顯示；工具列「標籤」關掉、後殼沒顯示、接頭隱藏時不顯示
  const io = REAR && REAR.userData.io; if (!io) return;
  const on = state.lbl && (state.edit || TAB === 'io') && !HIDE.io && (!state.solo || state.solo.includes('rear'));
  io.children.forEach(pg => pg.children.forEach(o => { if (!o.userData.portTag) return; o.visible = on && !HIDEI.has(pg.userData.selKey); o.element.classList.toggle('sel', pg.userData.selKey === SELK); }));
}
function selBoxSync() { if (!selBox || !SELK) return; const o = findSel(SELK); if (o) { holder.updateMatrixWorld(true); selBox.setFromObject(o); } }
const dragPlane = new THREE.Plane(), dragPt = new THREE.Vector3();
function rayLocal(e, grp) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, acam());
  if (!ray.ray.intersectPlane(dragPlane, dragPt)) return null;
  return grp.worldToLocal(dragPt.clone());
}
/* 拖曳平面幾乎跟視線平行（側視、正視圖看板子的邊）→ 射線跟平面的交點會亂跳：改用「螢幕上的位移 ÷ 平面上兩個軸在螢幕上的長度」換算。
   axes＝平面上的兩個局部軸（單位向量），origin＝局部座標的參考點；回傳 { edge, scr }，edge＝改用螢幕換算 */
const DRAG_EDGE_COS = 0.25;
function dragAim(e, grp, nLocal, origin, axes) {
  grp.updateMatrixWorld(true);
  const q = grp.getWorldQuaternion(new THREE.Quaternion()), n = nLocal.clone().applyQuaternion(q).normalize();
  dragPlane.setFromNormalAndCoplanarPoint(n, grp.localToWorld(origin.clone()));
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, acam());
  if (Math.abs(n.dot(ray.ray.direction)) >= DRAG_EDGE_COS) return { edge: false, axes, origin };
  const px = v => { const w = grp.localToWorld(v.clone()).project(acam()); return [(w.x + 1) / 2 * r.width, (1 - w.y) / 2 * r.height]; };
  const p0 = px(origin), scr = axes.map(a => { const p1 = px(origin.clone().addScaledVector(a, 10)); return [(p1[0] - p0[0]) / 10, (p1[1] - p0[1]) / 10]; });
  return { edge: true, axes, origin, scr };
}
/* 拖曳中的局部座標：平面看得到 → 射線交點；幾乎平行 → 由起點的螢幕位移換算（螢幕上太短的那個軸不動） */
function dragLocal(e, d, grp) {
  if (!d.aim.edge) return rayLocal(e, grp);
  const mx = e.clientX - d.x0, my = e.clientY - d.y0, sc = d.aim.scr, L = sc.map(s => Math.hypot(s[0], s[1])), Lm = Math.max(L[0], L[1]);
  const out = d.aim.origin.clone();
  if (!(Lm > 1e-4)) return out;
  sc.forEach((s, i) => { if (L[i] < 0.35 * Lm) return; out.addScaledVector(d.aim.axes[i], (mx * s[0] + my * s[1]) / (L[i] * L[i])); });
  return out;
}
/* 真的看得到：自己和每一層父層都是 visible（Raycaster 不管父層，單看部件時被藏起來的部件還是會被射中） */
function shown(o) { for (let x = o; x && x !== rru; x = x.parent) if (!x.visible) return false; return true; }
function pickEditable(e) {
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, acam());
  const hits = ray.intersectObject(rru, true).filter(h => shown(h.object) && !h.object.userData.secHelper && !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.3) && !(SEC.on && secWorld.distanceToPoint(h.point) < 0));
  for (const h of hits) {
    let x = h.object; while (x && x !== rru && !(x.userData && x.userData.selKey)) x = x.parent;
    if (x && x !== rru && x.userData.selKey) return x.userData.selKey;
    if (h.object.userData.kind !== 'tim') return null;
  }
  return null;
}
const instAt = k => LAY && LAY.inst.find(q => 'c:' + q.key === k);
const clampX = (o, x) => { const a = o.bd.r.x0 + o.bL / 2, b = o.bd.r.x1 - o.bL / 2; return a <= b ? Math.min(Math.max(x, a), b) : (o.bd.r.x0 + o.bd.r.x1) / 2; };
const clampZ = (o, z) => { const a = o.bd.r.z0 + o.bW / 2, b = o.bd.r.z1 - o.bW / 2; return a <= b ? Math.min(Math.max(z, a), b) : (o.bd.r.z0 + o.bd.r.z1) / 2; };
/* 放開／方向鍵放開：橫向寫進 posW（這一顆）；長度：一列一顆＝寫回元件相對高度，一列多顆＝這一顆在 3D 的位置 posL（只改 3D，使用者定義 2026-12） */
const multiOf = o => Math.max(1, Math.floor(o.row.qty || 1)) > 1;
function commitMove(o, nx, nz) {
  const extra = {}, dl = Math.abs(nx - o.x) > 0.25;
  if (Math.abs(nz - o.z) > 0.25) setPosW(o, nz - o.bd.r.z0);
  if (dl && multiOf(o)) setPosL(o, nx - P.g.Btm);
  else if (dl) extra.hgt = { [o.row.key]: Math.round((nx - P.g.Btm) * 10) / 10 };
  if (Math.abs(nz - o.z) > 0.25 || dl) saveEdit(extra); else rebuild(null, true);
}
function moveTip(e, o, nx, nz) {
  const r = o.row, hh = nx - P.g.Btm, dh = hh - r.hgt, dT = r.W > 0 ? dh * P.g.Slope : 0, tip = $('tip'), sr = stage.getBoundingClientRect(), mu = multiOf(o);
  tip.innerHTML = '<b>' + esc(r.name) + '</b>' + (r.qty > 1 ? ' <span style="color:var(--ink3)">第 ' + (o.i + 1) + '/' + r.qty + ' 顆</span>' : '') +
    (mu ? trow('3D 位置（這一顆）', f1(hh) + ' mm') + trow('元件相對高度', f1(r.hgt) + ' mm（' + (P[o.sink].spread ? '局部環溫' : '溫度') + '照這個算）')
      : trow('元件相對高度', f1(hh) + ' mm' + (Math.abs(dh) > 0.01 ? '（原 ' + f1(r.hgt) + '）' : ''))) + trow('橫向（距板子左緣）', f1(nz - o.bd.r.z0) + ' mm') +
    (!mu && r.W > 0 && Math.abs(dh) > 0.01 ? trow('估計溫度', (dT >= 0 ? '+' : '') + f2(dT) + ' °C → ' + r.ref + ' ' + f1(r.Tref + dT)) : '') +
    '<div style="color:var(--ink3);font-size:0.7rem;margin-top:3px">' + (mu ? '一列多顆：長度只改 3D 這一顆的位置（計算用的元件相對高度不變' + (P[o.sink].spread ? '，基座擴散照新位置算' : '') + '）· ' : '放開＝寫回元件設定 · ') + 'Shift 只動一個方向</div>';
  tip.hidden = false;
  if (e) { tip.style.left = Math.min(e.clientX - sr.left + 16, sr.width - 280) + 'px'; tip.style.top = Math.max(8, e.clientY - sr.top + 14) + 'px'; }
}
function liveMove(o, nx, nz) { const g = findSel('c:' + o.key); if (g) g.position.set(nx, 0, nz); if (o.role === 'sfp') { o.zl = nz; ioLive(); } selBoxSync(); }   // SFP 籠：它的光口一起動
/* 按住拖曳：「移動」模式＝按在任何元件上；沒開「移動」＝只有按在已選取的那一顆上（使用者要求 2026-12：選了就能直接拖）。
   按在其他地方照舊：左鍵旋轉、右鍵／Shift＋左鍵平移；沒移動超過 4 px 照樣是點選；放探針中不拖；BF IC 不能拖。 */
stage.addEventListener('pointerdown', e => {
  if (THV.placing || e.button !== 0 || e.target !== canvas || (!state.edit && !SELK)) return;
  const k = pickEditable(e); if (!k) return;
  if (!state.edit && k !== SELK) return;                 // 沒開「移動」：按在別的元件上＝旋轉（放開才選取）
  const pt = portTgt(k);
  if (pt) {                                               // I/O 接頭：在端面上左右、上下拖
    if (state.edit) select(k);
    controls.enabled = false; canvas.setPointerCapture(e.pointerId);
    const aim = dragAim(e, REAR, V(1, 0, 0), V(0, pt.y, pt.z), [V(0, 1, 0), V(0, 0, 1)]);
    drag = { port: pt, part: REAR, aim, x0: e.clientX, y0: e.clientY, moved: false, pid: e.pointerId, cur: null };
    drag.grab = aim.edge ? aim.origin.clone() : rayLocal(e, REAR);
    canvas.style.cursor = 'grabbing'; return;
  }
  const o = instAt(k); if (!o) return;
  if (state.edit) select(k);
  if (o.bf) return;                                       // BF IC 跟著天線陣列排，不能拖
  controls.enabled = false;
  canvas.setPointerCapture(e.pointerId);
  const part = PART_OF[o.part]();
  const aim = dragAim(e, part, V(0, 1, 0), V(o.x, o.y0, o.z), [V(1, 0, 0), V(0, 0, 1)]);
  drag = { o, part, aim, x0: e.clientX, y0: e.clientY, moved: false, pid: e.pointerId, cur: null };
  drag.grab = aim.edge ? aim.origin.clone() : rayLocal(e, part);
  canvas.style.cursor = 'grabbing';
}, { capture: true });
canvas.addEventListener('pointermove', e => {
  if (!drag) return;
  if (!drag.moved && Math.hypot(e.clientX - drag.x0, e.clientY - drag.y0) < 4) return;
  drag.moved = true;
  const p = dragLocal(e, drag, drag.part); if (!p || !drag.grab) return;
  if (drag.port) {
    const t = drag.port; let dy = p.y - drag.grab.y, dw = p.z - drag.grab.z;
    if (e.shiftKey) { if (Math.abs(dy) > Math.abs(dw)) dw = 0; else dy = 0; }
    const z = t.cz(t.z + dw), y = t.cy(t.y + dy); drag.cur = { z, y }; livePort(t, z, y);
    const tip = $('tip'), sr = stage.getBoundingClientRect(); tip.innerHTML = portTip(t.p, t, z, y); tip.hidden = false;
    tip.style.left = Math.min(e.clientX - sr.left + 16, sr.width - 280) + 'px'; tip.style.top = Math.max(8, e.clientY - sr.top + 14) + 'px';
    return;
  }
  const o = drag.o; let dx = p.x - drag.grab.x, dz = p.z - drag.grab.z;
  if (e.shiftKey) { if (Math.abs(dx) > Math.abs(dz)) dz = 0; else dx = 0; }
  const nx = clampX(o, Math.round((o.x + dx) * 2) / 2), nz = clampZ(o, Math.round((o.z + dz) * 2) / 2);
  drag.cur = { x: nx, z: nz }; liveMove(o, nx, nz); moveTip(e, o, nx, nz);
});
function endDrag() {
  if (!drag) return;
  const d = drag; drag = null; controls.enabled = true; canvas.style.cursor = '';
  try { canvas.releasePointerCapture(d.pid); } catch (err) { /* 已釋放 */ }
  if (d.moved && d.cur) { $('tip').hidden = true; if (d.port) commitPort(d.port, d.cur.z, d.cur.y); else commitMove(d.o, d.cur.x, d.cur.z); }
}
canvas.addEventListener('pointerup', endDrag);
canvas.addEventListener('pointercancel', endDrag);
function keyStop() { if (!KJOB) return; const j = KJOB; KJOB = null; $('tip').hidden = true; if (j.port) commitPort(j.port, j.z, j.y); else commitMove(j.o, j.x, j.z); }
window.addEventListener('keydown', e => {
  if (!onScreen()) return;
  if (e.key === 'Escape' && THV.placing) { e.preventDefault(); probePlacing(false); return; }
  if (e.key === 'Escape' && SELK) { const a = document.activeElement; if (a && /INPUT|SELECT|TEXTAREA|BUTTON/.test(a.tagName) && a.closest('.side')) a.blur(); keyStop(); e.preventDefault(); select(null); return; }
  if (!SELK || /INPUT|SELECT|TEXTAREA/.test((document.activeElement || {}).tagName || '')) return;
  const o = instAt(SELK), pt = o ? null : portTgt(SELK); if (!o && !pt) return;
  if ((e.key === 'h' || e.key === 'H') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat) hideSet([SELK], !HIDEI.has(SELK)); return; }
  if (pt) {                                               // I/O 接頭：←→ 橫向、↑↓ 高度（放開才寫回）
    const a = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!a) return;
    e.preventDefault();
    if (!KJOB || !KJOB.port || KJOB.port.k !== SELK) { keyStop(); const t = portTgt(SELK); if (!t) return; KJOB = { port: t, z: t.z, y: t.y }; }
    const t = KJOB.port, st = e.shiftKey ? 10 : 1; KJOB.z = t.cz(KJOB.z + a[0] * st); KJOB.y = t.cy(KJOB.y + a[1] * st); livePort(t, KJOB.z, KJOB.y);
    return;
  }
  if (o.bf) return;
  if ((e.key === 'r' || e.key === 'R') && !e.ctrlKey && !e.metaKey && !e.altKey) { e.preventDefault(); if (!e.repeat) { setTurn([o], !o.turn); saveEdit(); } return; }
  const ax = { ArrowLeft: [0, -1], ArrowRight: [0, 1], ArrowUp: [1, 0], ArrowDown: [-1, 0] }[e.key]; if (!ax) return;
  e.preventDefault();
  if (!KJOB || KJOB.o !== o) { keyStop(); KJOB = { o, x: o.x, z: o.z }; }
  const st = e.shiftKey ? 10 : 1; KJOB.x = clampX(o, KJOB.x + ax[0] * st); KJOB.z = clampZ(o, KJOB.z + ax[1] * st);
  liveMove(o, KJOB.x, KJOB.z); moveTip(null, o, KJOB.x, KJOB.z);
  const tp = findSel(SELK); if (tp) { const sr = stage.getBoundingClientRect(), c = new THREE.Box3().setFromObject(tp).getCenter(new THREE.Vector3()).project(acam()); $('tip').style.left = Math.min((c.x + 1) / 2 * sr.width + 16, sr.width - 280) + 'px'; $('tip').style.top = Math.max(8, (1 - c.y) / 2 * sr.height + 14) + 'px'; }
});
window.addEventListener('keyup', e => { if (KJOB && /^Arrow/.test(e.key)) keyStop(); });
window.addEventListener('blur', () => keyStop());
let clickAt = null;
canvas.addEventListener('pointerdown', e => { clickAt = e.button === 0 ? { x: e.clientX, y: e.clientY } : null; });
canvas.addEventListener('pointerup', e => {
  const c = clickAt; clickAt = null;
  if (!c || e.button !== 0 || Math.hypot(e.clientX - c.x, e.clientY - c.y) > 4) return;
  if (THV.placing && state.mode === 'therm') { probeAdd(e); return; }
  const k = pickEditable(e);
  if (k) { if (k !== SELK) select(k); } else if (SELK) select(null);
});

/* ── 游標提示：元件／TIM／凸台／熱管／殼體的數據 ── */
const ray = new THREE.Raycaster(), ndc = new THREE.Vector2();
let hoverQ = null;
canvas.addEventListener('pointermove', e => { hoverQ = e; });
canvas.addEventListener('pointerleave', () => { hoverQ = null; if (!drag) $('tip').hidden = true; });
function hoverUpdate() {
  if (!hoverQ || drag || KJOB) return; const e = hoverQ; hoverQ = null;
  if (e.buttons) { $('tip').hidden = true; return; }
  const r = canvas.getBoundingClientRect(); ndc.set((e.clientX - r.left) / r.width * 2 - 1, -(e.clientY - r.top) / r.height * 2 + 1);
  ray.setFromCamera(ndc, acam());
  const hits = ray.intersectObject(rru, true).filter(h => shown(h.object) && !h.object.userData.secHelper && !(h.object.material && h.object.material.transparent && h.object.material.opacity < 0.3) && !(SEC.on && secWorld.distanceToPoint(h.point) < 0));
  let html = null, editable = false;
  for (const h of hits) {
    let x = h.object; while (x && x !== rru && !(x.userData && (x.userData.inst || x.userData.selKey))) x = x.parent;
    if (x && x !== rru && x.userData.port) { html = portTip(x.userData.port); editable = x.userData.selKey; break; }
    if (x && x !== rru && x.userData.inst) { html = tipHtml(x.userData.inst, h.object.userData.what || 'comp', h); let g = x; while (g && g !== rru && !(g.userData && g.userData.selKey)) g = g.parent;   // 本體網格自己也有 inst（沒有 selKey）→ 往上找到元件群組
      editable = g && g !== rru && !x.userData.inst.bf ? g.userData.selKey : false; break; }
    const u = h.object.userData;
    if (u.ped) { html = pedTipHtml(u.ped); break; }
    if (u.what === 'rboss') { const b = u.boss; html = '<b>補肉</b> <span style="color:var(--ink3)">後殼鰭片側局部外凸</span>' + trow('範圍', f1(b.x1 - b.x0) + ' × ' + f1(b.z1 - b.z0) + ' mm') + trow('外凸', f1(b.h) + ' mm') +
          '<div style="color:var(--ink3);font-size:0.7rem">' + esc(bossNames(b).join('、')) + '：' + (b.pks.length ? '基座凹槽底剩不到 ' + T_MIN + ' mm' : '接頭的框低過後殼基座') + ' → 四周留 ' + BOSS_WALL + ' mm、頂部留 ' + T_MIN + ' mm 肉厚。' + (b.pks.length ? bossFree(b.h) : '') + '</div>'; break; }
    if (u.what === 'wallbf') { html = '<b>HSK 分隔牆</b> <span style="color:var(--ink3)">BF IC ' + bfWallWhere() + '（H／V 極化）</span>' + trow('厚', f1(bfWallTh(LAY.wallRect)) + ' mm') + trow('高', '後殼內面 → RF 板背面前 0.3 mm'); break; }
    if (u.what === 'ant') { const pl = LAY.pl; html = '<b>天線單元</b>' + (pl ? trow('陣列', pl.elemRows + ' × ' + pl.elemCols) + trow('間距（長 × 寬）', f2(pl.px) + ' × ' + f2(pl.pz) + ' mm') : '') + (tfTip(h) ? '<hr>' + tfTip(h) : ''); break; }
    if (u.what === 'b2b') { const q = LAY.conn; html = '<b>板對板連接器</b> <span style="color:var(--ink3)">RF 背面 ↔ Digital 正面</span>' + trow('高', f1(P.lay.b2b) + ' mm（連接器高度）') +
          trow('位置', 'RF 板' + (CONN_EDGE[q.edge] || '') + (q.onMid ? '、RF 板的中線上' : '（RF 中線不在重疊範圍裡 → 夾進重疊範圍）')) +
          '<div style="color:var(--ink3);font-size:0.7rem">長、寬是示意（重疊那一條的一半長、最多 ' + window.Fr2Calc.CONN_LEN + ' mm；寬最多 ' + window.Fr2Calc.CONN_WID + ' mm）</div>'; break; }
    if (u.what === 'radome') { html = '<b>塑膠天線罩</b>' + trow('離天線面', f1(P.lay.radGap) + ' mm') + trow('厚', f1(P.lay.radT) + ' mm') + '<div style="color:var(--ink3);font-size:0.7rem">蓋住整個塑膠窗；不在熱阻鏈上（不散熱）</div>'; break; }
    if (u.kind !== 'tim') { html = tfTip(h) || partTip(h); if (html) break; }
  }
  canvas.style.cursor = editable && (state.edit || editable === SELK) ? 'grab' : '';   // 沒開「移動」：游標停在已選取的那一顆上才可以拖
  const tip = $('tip');
  if (!html) { tip.hidden = true; return; }
  tip.innerHTML = html; tip.hidden = false;
  const sr = stage.getBoundingClientRect(); let x = e.clientX - sr.left + 16, y = e.clientY - sr.top + 14;
  if (x + 280 > sr.width) x = e.clientX - sr.left - 284; if (y + tip.offsetHeight > sr.height - 8) y = sr.height - tip.offsetHeight - 8;
  tip.style.left = x + 'px'; tip.style.top = Math.max(8, y) + 'px';
}
const trow = (k, v) => '<div class="row"><span>' + k + '</span><span>' + v + '</span></div>';
/* 殼體、板子（寫實模式）：名稱＋一句這是什麼 */
function partTip(h) {
  const part = partOf(h.object); if (!part || part === rru) return null;
  const u = h.object.userData, k = part.name;
  if (k === 'rear') return '<b>' + (u.kind === 'fin' ? '後殼鰭片' : '後殼') + '</b> <span style="color:var(--ink3)">下方 heatsink · 散 ' + esc(sinkWho('rear')) + ' 的熱</span>' + (u.kind === 'fin' ? trow('鰭片', P.rear.nf + ' 片 × ' + f1(P.rear.FH) + ' mm') : trow('基板', P.stack.tBase + ' mm · 後腔 ' + P.stack.cavR + ' mm'));
  if (k === 'front') return '<b>' + (u.kind === 'fin' ? '前蓋鰭片' : '前蓋') + '</b> <span style="color:var(--ink3)">上蓋 · 散 ' + esc(sinkWho('front')) + ' 的熱 · 塑膠窗旁鰭片照掃描角斜切</span>' + (u.kind === 'fin' ? trow('鰭片', P.front.nf + ' 片 × ' + f1(P.front.FH) + ' mm（名目）') : trow('厚', P.stack.fcT + ' mm · 前腔 ' + P.stack.cavF + ' mm'));
  if (LAYERS.includes(k) && LAY.boards[k]) { const b = LAY.boards[k], r = b.r; return '<b>' + PART_NAME[k] + '</b> <span style="color:var(--ink3)">' + (k === 'dg' ? dgWhere() : BOARD_WHERE[k]) + ' · 熱往' + SINK_NAME[b.sink] + '</span>' + trow('大小', f0(r.x1 - r.x0) + ' × ' + f0(r.z1 - r.z0) + ' × ' + f2(b.t) + ' mm'); }
  return null;
}
function pedTipHtml(o) {
  return '<b>凸台</b> <span style="color:var(--ink3)">' + SINK_NAME[o.sink] + ' → ' + esc(o.row.name) + (o.row.qty > 1 ? ' #' + (o.i + 1) : '') + '</span>' + trow('高', f1(o.pedH) + ' mm') + trow('接觸面', f1(o.fx) + ' × ' + f1(o.fz) + ' mm（' + esc(o.ct.label) + '）') +
    (state.mode === 'therm' ? trow('溫度', f1(rootO(o)) + ' °C（基板溫度）') : '');
}
function tipHtml(o, what, hit) {
  const r = o.row, lv = marginLevel(r.margin), fc = faceOf(o);
  let h = '<b>' + esc(r.name) + '</b> <span style="color:var(--ink3)">' + r.cat + (r.qty > 1 ? ' · 第 ' + (o.i + 1) + '/' + r.qty + ' 顆' : '') + '</span>';
  if (what === 'tim') { const f = timFaces(o); return h + trow('TIM', esc(r.tim || '—') + (r.timModel ? ' · ' + esc(r.timModel) : '') + ' · 厚 ' + f2(o.tim) + ' mm') + trow('接觸面', f1(o.fx) + ' × ' + f1(o.fz) + ' mm') +
    (r.W > 0 && f.calc ? trow('貼凸台 → 貼元件', f1(f.Ta) + ' → ' + f1(f.Tb) + ' °C') + trow('P × R_TIM', f2(f.Tb - f.Ta) + ' °C') : '') + '<div style="color:var(--ink3);font-size:0.7rem">工具的計算（溫升組成的「介面」那一段）</div>'; }
  h += trow('位置', PART_NAME[o.part] + ' · ' + sideTxt(o));
  if (o.bf) h += trow('BF IC 陣列', '第 ' + (o.bf.row + 1) + ' 列、第 ' + (o.bf.col + 1) + ' 行') +
    (o.bf.grp != null ? trow('分組', ((P.bf.plan.groups || []).find(g => g.grp === o.bf.grp) || {}).side + '半那一組（H／V 極化各一半）') : '') + trow('3D 位置', f1(o.x - P.g.Btm) + ' mm（溫度用最上面那一列 ' + f1(r.hgt) + ' mm 算）');
  else h += trow('元件相對高度', f1(r.hgt) + ' mm' + (o.clamped ? '（超出板子，擺在板邊）' : '')) + (o.ownL ? trow('3D 位置（這一顆）', f1(o.h3) + ' mm（' + (P[o.sink].spread ? '基座擴散照這個位置算；局部環溫照元件相對高度' : '只改 3D；溫度照元件相對高度算') + '）') : '') +
    trow('橫向（距板子左緣）', f1(o.z - o.bd.r.z0) + ' mm' + (o.auto ? '（自動）' : ''));
  if (r.W > 0) {
    h += trow('單顆功耗', f2(r.P) + ' W') + (r.r2 ? '<div style="color:' + (r.r2.on ? 'var(--ink2)' : '#9a5b06') + ';font-size:0.7rem">' + esc(r.r2.txt) + '</div>' : '') + trow('Tc（' + fc.l + '）', f1(r.Tc) + ' °C') + trow('Tj', f1(r.Tj) + ' °C') + trow('限溫 ' + esc(r.ref || ''), f1(r.lim) + ' °C') +
      trow('裕度', '<b style="color:' + (lv ? lv.mk : 'inherit') + '">' + f1(r.margin) + ' °C</b>' + (lv ? ' ' + lv.label : ''));
    if (state.mode === 'therm' && hit) { const part = partOf(hit.object), lp = part.worldToLocal(hit.point.clone()), T = compTempAt(o, lp.y); if (isFinite(T)) h += trow('游標處 ≈', f1(T) + ' °C（散熱面 Tc → 另一面 ≈Tj 內插）'); }
  } else h += trow('功耗', '不發熱');
  h += trow('本體', f1(o.body.L) + ' × ' + f1(o.body.W) + ' × ' + (o.body.h == null ? '?' : f1(o.body.h)) + ' mm') + '<div style="color:var(--ink3);font-size:0.7rem">' + esc(o.body.sizeSrc + ' · 高：' + o.body.hSrc) + '</div>';
  if (o.tall) h += '<div class="warn">元件（含 TIM）頂到前蓋：凸台長不出來</div>';
  if (o.pk) h += '<div style="color:var(--ink3);font-size:0.7rem">基座凹槽 ' + f1(o.pk.depth) + ' mm（板子貼近基座' + (o.pk.tim ? '，TIM 貼凹槽底' : '，讓開本體') + '）</div>';
  const bo = LAY.bosses.find(b => b.pks.some(q => q.insts.includes(o))); if (bo) h += '<div class="warn">後殼鰭片側補肉（局部外凸）' + f1(bo.h) + ' mm</div>';
  if (o.cross.length) h += '<div class="warn">' + '凸台或本體要穿過 ' + o.cross.map(k => PART_NAME[k]).join('、') + '（往' + SINK_NAME[o.sink] + '的路上有別的板子）</div>';
  if (o.scan) h += '<div class="warn">凸台落在天線掃描範圍（前腔裡、含塑膠窗）：會擋到天線</div>';
  if (o.overlap) h += '<div class="warn">跟別的元件重疊（點選後在 3D 上拖開）</div>';
  return h;
}


/* ── 後製：多重取樣＋GTAO（縫隙的遮蔽陰影）＋色調映射 ── */
const rt = new THREE.WebGLRenderTarget(4, 4, { type: THREE.HalfFloatType, samples: 4, stencilBuffer: true });
const composer = new EffectComposer(renderer, rt);
const renderPass = new RenderPass(scene, camera);
composer.addPass(renderPass);
const gtao = new GTAOPass(scene, camera, 4, 4);
// ⚠ 半徑／厚度不要調回 20／10：屏蔽罩隔牆（2 mm 厚、十幾 mm 高）的牆腳會出現一條帶顆粒的亮帶，影子像跟牆腳脫開，
//   看起來整道牆浮在頂板上（使用者回報過；幾何上是貼齊的）。去雜點加強（24 點、3 圈）＋對深度／法線的邊界更敏感，
//   牆腳、轉角就乾淨；整機外觀（鰭片間的陰影）幾乎不變。取樣數維持 16（每一幀都會重畫，不要加重 GTAO 本身）
gtao.updateGtaoMaterial({ radius: 8, distanceExponent: 1.2, thickness: 3, scale: 1.5, samples: 16, distanceFallOff: 1, screenSpaceRadius: false });
gtao.updatePdMaterial({ lumaPhi: 10, depthPhi: 1, normalPhi: 2, radius: 10, rings: 3, samples: 24 });
composer.addPass(gtao);
// 天線掃描範圍這種「只是示意」的半透明面（userData.aoSkip）不進 GTAO 的法線／深度：進了的話，半透明面後面是空的背景，
// 整片會被算成很深的遮蔽、畫成黑色
{ const ov = gtao.overrideVisibility.bind(gtao);
  gtao.overrideVisibility = function () { ov(); this.scene.traverse(o => { if (o.userData && o.userData.aoSkip) o.visible = false; }); }; }
composer.addPass(new OutputPass());
const labelRenderer = new CSS2DRenderer({ element: $('labels') });
/* 正交／透視切換：只換算繪用的相機（主相機一直是透視、由 TrackballControls 控制）；AO 的相機型別要跟著換 */
function setProjection(o) {
  ORTHO = !!o; if (ORTHO) syncOrtho();
  const c = acam(), persp = c.isPerspectiveCamera ? 1 : 0;
  renderPass.camera = c; gtao.camera = c;
  if (gtao.gtaoMaterial.defines.PERSPECTIVE_CAMERA !== persp) { gtao.gtaoMaterial.defines.PERSPECTIVE_CAMERA = persp; gtao.gtaoMaterial.needsUpdate = true; }
  if (gtao.depthRenderMaterial && gtao.depthRenderMaterial.defines.PERSPECTIVE_CAMERA !== persp) { gtao.depthRenderMaterial.defines.PERSPECTIVE_CAMERA = persp; gtao.depthRenderMaterial.needsUpdate = true; }
  $('t-ortho').setAttribute('aria-pressed', String(ORTHO));
}
/* 視角方塊：CSS 3D 方塊跟著相機轉（世界座標的六個面）；子標題寫出這一面看到的是什麼 */
const vcCube = $('vc-cube'), _vq = new THREE.Quaternion(), _vm = new THREE.Matrix4(), _vS = new THREE.Matrix4().makeScale(1, -1, 1);
let vcLast = '';
function vcUpdate() {
  _vm.makeRotationFromQuaternion(_vq.copy(camera.quaternion).invert());
  const e = _vS.clone().multiply(_vm).multiply(_vS).elements, s = 'matrix3d(' + e.map(v => (Math.abs(v) < 1e-6 ? 0 : v).toFixed(5)).join(',') + ')';
  if (s !== vcLast) { vcCube.style.transform = s; vcLast = s; }
}
function vcLabels() {
  const up = state.upright;
  const sub = up ? { left: '後殼', right: '前蓋', top: '頂端', bottom: 'I/O' } : { left: 'I/O', right: '頂端', top: '前蓋', bottom: '後殼' };
  const tip = up ? { front: '前視：長邊側面', back: '後視：另一側長邊', left: '左視：後殼（鰭片）側', right: '右視：前蓋（天線面）側', top: '上視：頂端', bottom: '下視：I/O 端（接頭朝下）' }
                 : { front: '前視：長邊側面（長 × 高，看疊層）', back: '後視：另一側長邊', left: '左視：I/O 端（疊層）', right: '右視：頂端', top: '上視：從前蓋（天線面）往下看（長 × 寬）', bottom: '下視：從後殼鰭片那一面看' };
  ROOT.querySelectorAll('.vc-f').forEach(b => { const k = b.dataset.std; b.querySelector('small').textContent = sub[k] || ''; b.title = tip[k] + '（正交投影）'; b.setAttribute('aria-label', tip[k]); });
  ROOT.querySelectorAll('.vc-cross [data-std]').forEach(b => { const k = b.dataset.std; b.title = tip[k] + '（正交投影）'; b.setAttribute('aria-label', tip[k]); });
}
function resize() {
  const w = stage.clientWidth, h = stage.clientHeight; if (!w || !h) return;
  renderer.setSize(w, h, false); composer.setSize(w, h); labelRenderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix(); controls.handleResize();
}
let wasPortrait = null;
new ResizeObserver(() => {
  resize();
  if (REFRAME && onScreen() && rru) { REFRAME = false; frame(state.st === 'flat' ? 'flat' : state.st === 'exp' ? 'exp' : 'iso', true); }
  // 畫面大小變了（工具收合／展開參數控制台、視窗縮放），而使用者還沒自己轉過／平移／縮放（curView 還在）→ 用新的大小重新對焦同一個視角
  else if (rru && onScreen() && curView && !camTween && frameSize && (Math.abs(stage.clientWidth - frameSize[0]) > 2 || Math.abs(stage.clientHeight - frameSize[1]) > 2)) frame(curView, true);
  const pt = portrait();
  if (rru && state.st === 'flat' && wasPortrait !== null && pt !== wasPortrait) { applyState('flat', true); frame('flat', true); }
  wasPortrait = pt; if (rru) updateVis();
  legendFit();
}).observe(stage);

/* 工具列與側欄 */
const HINTS = { view: '左鍵旋轉 · 右鍵或 Shift＋左鍵平移 · 滾輪縮放 · 右上方塊／十字鈕切正視（⟲⟳ 轉 90°）· 游標停在元件上看數據 · 點選元件後按住它可以拖曳移動', edit: '移動模式：拖曳元件＝長度＋橫向（放開寫回元件設定；Shift 只動一個方向）· R 轉 90° · 方向鍵微調 · BF IC 跟著天線陣列排、不能拖 · I/O 接頭左右、上下拖 · 點空白處或 Esc 取消選取' };
ROOT.querySelectorAll('[data-view]').forEach(b => b.addEventListener('click', () => frame(b.dataset.view)));
/* 自己轉／平移過 → 畫面已經不是那個預設視角：按鈕不再亮（再按一次就回正）；轉場還在跑就中斷，不跟使用者搶鏡頭 */
controls.addEventListener('start', () => { camTween = null; });
canvas.addEventListener('pointerdown', e => { if (!drag && (e.button === 0 || e.button === 2)) { curView = null; viewRoll = 0; markViews(); } });
canvas.addEventListener('wheel', () => { if (curView) { curView = null; viewRoll = 0; markViews(); } }, { passive: true });   // 縮放過也算自己調過（畫面大小變了不再自動重新對焦）
ROOT.querySelectorAll('.vc-f').forEach(b => b.addEventListener('click', () => { viewRoll = 0; frame(b.dataset.std); }));   // 點正視圖＝原本的方向（轉過的也轉回來）
ROOT.querySelectorAll('.vc-cross [data-std]').forEach(b => b.addEventListener('click', () => { viewRoll = 0; frame(b.dataset.std); }));
ROOT.querySelectorAll('[data-roll]').forEach(b => b.addEventListener('click', () => rollView(+b.dataset.roll)));
ROOT.querySelectorAll('[data-pan]').forEach(b => b.addEventListener('click', e => { const v = b.dataset.pan; if (v === 'c') { recenter(); return; } const [x, y] = v.split(',').map(Number), k = e.shiftKey ? 3 : 1; panView(x * k, y * k); }));
ROOT.querySelectorAll('[data-solo]').forEach(b => b.addEventListener('click', () => {
  const k = b.dataset.solo, all = Object.keys(PARTS());   // 可複選：按一下加入、再按一下拿掉；全部拿掉或四件都選 → 回到「全部」
  if (!k) state.solo = null;
  else { const s = new Set(state.solo || []); s.has(k) ? s.delete(k) : s.add(k); state.solo = s.size && s.size < all.length ? all.filter(x => s.has(x)) : null; }
  applySolo();
  if (state.pflip && state.st !== 'flat') applyState(state.st);   // 翻著的整組換了組成 → 以新的組合重新算中心
  frame(curView || (state.st === 'flat' ? 'flat' : state.st === 'exp' ? 'exp' : 'iso'));
}));
stage.addEventListener('pointerdown', e => {               // Shift＋左鍵拖曳＝平移（在元件上拖則是移動元件，由上面的拖曳處理）
  if (drag || e.button !== 0 || !e.shiftKey || e.target !== canvas) return;
  controls.mouseButtons.LEFT = THREE.MOUSE.PAN;
}, { capture: true });
window.addEventListener('pointerup', () => { controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; });
window.addEventListener('pointercancel', () => { controls.mouseButtons.LEFT = THREE.MOUSE.ROTATE; });
let overStage = false;
stage.addEventListener('pointerenter', () => { overStage = true; }); stage.addEventListener('pointerleave', () => { overStage = false; });
window.addEventListener('keydown', e => {                  // 沒選東西、滑鼠在 3D 畫面上：方向鍵平移（Shift 走大步）
  if (!onScreen() || SELK || !overStage || /INPUT|SELECT|TEXTAREA|BUTTON/.test((document.activeElement || {}).tagName || '')) return;
  const d = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, 1], ArrowDown: [0, -1] }[e.key]; if (!d) return;
  e.preventDefault(); panView(d[0] * (e.shiftKey ? 3 : 1), d[1] * (e.shiftKey ? 3 : 1));
});
$('t-ortho').addEventListener('click', () => setProjection(!ORTHO));
let TAB_BEFORE_THERM = null;
function modeSet(m) {
  const was = state.mode; if (m === was) return;
  state.mode = m;
  if (m === 'therm') { TAB_BEFORE_THERM = TAB === 'therm' ? null : TAB; setTab('therm'); }
  else if (was === 'therm') { if (THV.placing) probePlacing(false); if (TAB === 'therm' && TAB_BEFORE_THERM) setTab(TAB_BEFORE_THERM); TAB_BEFORE_THERM = null; }
  applyMode();
}
ROOT.querySelectorAll('[data-mode]').forEach(b => b.addEventListener('click', () => modeSet(b.dataset.mode)));
// 熱分佈圖例：色階（Spectrum／熱影像）、元件顏色（溫度 Tc／裕度分級）—— 只在這次檢視、不存檔
ROOT.querySelectorAll('[data-cmap]').forEach(b => b.addEventListener('click', () => { if (THV.cmap === b.dataset.cmap) return; THV.cmap = b.dataset.cmap; thermRecolor(); refreshTherm(); }));
ROOT.querySelectorAll('[data-ccol]').forEach(b => b.addEventListener('click', () => { if (THV.comp === b.dataset.ccol) return; THV.comp = b.dataset.ccol; applyMode(); }));
$('lg-fold').addEventListener('click', () => { THV.fold = !THV.fold; fillLegend(); });
ROOT.querySelectorAll('[data-state]').forEach(b => b.addEventListener('click', () => { applyState(b.dataset.state); frame(b.dataset.state === 'flat' ? 'flat' : b.dataset.state === 'exp' ? 'exp' : 'iso'); }));
$('t-sec').addEventListener('click', () => secToggle(!SEC.on));
$('sec-pos').addEventListener('input', e => { SEC.pos = parseFloat(e.target.value); secPlace(); });
$('sec-bn').addEventListener('click', () => { SEC.pos = secDefault(); secPlace(); });
ROOT.querySelectorAll('[data-sax]').forEach(b => b.addEventListener('click', () => { SEC.axis = b.dataset.sax; SEC.pos = null; secPlace(); frame(SEC.axis === 'z' ? 'secz' : 'secx'); }));
$('t-dim').addEventListener('click', () => { state.dims = !state.dims; $('t-dim').setAttribute('aria-pressed', String(state.dims)); updateVis(); });
/* 標籤（部件名稱＋接頭小標籤）顯示／隱藏：預設顯示；只在這次檢視（不存檔），換專案照舊；PDF、報告用的 3D 圖本來就不畫這些標籤 */
function lblToggle() { state.lbl = !state.lbl; $('t-lbl').setAttribute('aria-pressed', String(state.lbl)); updateVis(); }
$('t-lbl').addEventListener('click', lblToggle);
$('t-scan').addEventListener('click', () => { state.scan = !state.scan; $('t-scan').setAttribute('aria-pressed', String(state.scan)); scanVis(); });
window.addEventListener('keydown', e => {                  // L：3D 頁在畫面上、不是在輸入框裡打字時切換標籤
  if ((e.key !== 'l' && e.key !== 'L') || e.ctrlKey || e.metaKey || e.altKey || e.repeat || !onScreen()) return;
  const a = document.activeElement; if (a && (/INPUT|SELECT|TEXTAREA/.test(a.tagName) || a.isContentEditable)) return;
  if (!$('pdfdlg').hidden) return;
  e.preventDefault(); lblToggle();
});
function pflipPaint() { const b = $('t-pflip'); if (b) b.setAttribute('aria-pressed', String(!!state.pflip)); }
$('t-pflip').addEventListener('click', () => {
  if (!rru) return;
  state.pflip = !state.pflip; pflipPaint(); applyState(state.st);
});
/* 全螢幕：整頁進瀏覽器全螢幕＋3D 檢視器蓋滿（工具的對話框、密碼框照樣疊在上面）；瀏覽器不給全螢幕時仍蓋滿視窗 */
const fsOn = () => ROOT.classList.contains('f3d-fs');
function fsSet(on) {
  ROOT.classList.toggle('f3d-fs', on); $('t-fs').setAttribute('aria-pressed', String(on));
  $('t-fs').title = on ? '退出全螢幕（Esc 也可以）' : '全螢幕（只顯示 3D 檢視器；再按一次或 Esc 退出）';
}
function fsExit() { if (!fsOn()) return; fsSet(false); if (document.fullscreenElement) document.exitFullscreen().catch(() => {}); }
$('t-fs').addEventListener('click', () => {
  if (fsOn()) { fsExit(); return; }
  fsSet(true);
  const el = document.documentElement;
  try { const r = el.requestFullscreen && el.requestFullscreen(); if (r && r.catch) r.catch(() => {}); } catch (e) {}
});
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement && fsOn()) fsSet(false); });   // Esc、跳出對話框 → 瀏覽器退出全螢幕，檢視器也跟著還原
document.addEventListener('keydown', e => { if (e.key === 'Escape' && fsOn() && !document.fullscreenElement && !SELK) fsExit(); });
$('t-save').addEventListener('click', async () => {   // 存檔中再按不重複送出
  const b = $('t-save'); if (!HOST.onSave || b.getAttribute('aria-busy') === 'true') return;
  b.setAttribute('aria-busy', 'true');
  try { await HOST.onSave(); } catch (e) { console.error('[3D FR2] save failed:', e); } finally { b.removeAttribute('aria-busy'); }
});
$('t-flip').addEventListener('click', () => { state.flip = !state.flip; $('t-flip').setAttribute('aria-pressed', String(state.flip)); applyState('flat'); });
$('t-up').addEventListener('click', () => { state.upright = !state.upright; $('t-up').setAttribute('aria-pressed', String(state.upright)); applyState(state.st, true); frame(state.st === 'exp' ? 'exp' : 'iso'); });
function setEdit(on) {
  state.edit = on; $('t-edit').setAttribute('aria-pressed', String(on)); $('hint').textContent = on ? HINTS.edit : HINTS.view;
  $('hint').classList.toggle('edit', on); if (!on) canvas.style.cursor = '';
  updateTags();
  if (!on && SELK) select(null);                         // 關掉「移動」＝編輯完成
}
$('t-edit').addEventListener('click', () => setEdit(!state.edit));
ROOT.querySelectorAll('[data-tab]').forEach(b => b.addEventListener('click', () => { setTab(b.dataset.tab); if (SELK) select(null); }));
$('selbar-done').addEventListener('click', () => select(null));
$('selbar-hide').addEventListener('click', () => { if (SELK) hideSet([SELK], !HIDEI.has(SELK)); });
$('hidebar-all').addEventListener('click', () => hideSet([...HIDEI], false));
$('tree').addEventListener('change', e => { const li = e.target.closest('li'); if (!li) return; HIDE[li.dataset.part] = !e.target.checked; applyHide(); });
$('tree').addEventListener('click', e => { const li = e.target.closest('li'); if (li && e.target.tagName !== 'INPUT') flash(li.dataset.part); });
wireComp(); wirePorts();
/* 說明鈕（i）：側欄的長說明收在旁邊的 .hlpc（畫面不顯示），游標移過去／鍵盤聚焦顯示泡泡、點一下固定（觸控）、Esc 或點別處關掉。
   泡泡掛在 .r3d 底下（全螢幕時也看得到）、夾在視窗內；內容每次打開時才複製 → 永遠是最新的動態說明 */
(function wireHelp() {
  const bub = $('hbub'); let cur = null, pinned = false, tHide = 0;
  const show = (b, pin) => {
    clearTimeout(tHide);
    const src = document.getElementById(b.dataset.hfor); if (!src || !src.textContent.trim()) return;
    if (cur && cur !== b) cur.setAttribute('aria-expanded', 'false');
    cur = b; pinned = !!pin; b.setAttribute('aria-expanded', 'true');
    bub.innerHTML = src.innerHTML; bub.querySelectorAll('[id]').forEach(el => el.removeAttribute('id')); bub.querySelectorAll('[hidden]').forEach(el => el.remove());
    bub.hidden = false;
    const r = b.getBoundingClientRect(), vw = window.innerWidth, vh = window.innerHeight, w = bub.offsetWidth, hh = bub.offsetHeight;
    let x = r.right - w, y = r.bottom + 6;                     // 側欄在右邊：泡泡往左展開，放不下就往上
    x = Math.max(8, Math.min(x, vw - w - 8));
    if (y + hh > vh - 8) y = Math.max(8, r.top - hh - 6);
    bub.style.left = Math.round(x) + 'px'; bub.style.top = Math.round(y) + 'px';
  };
  const hide = () => { clearTimeout(tHide); if (cur) cur.setAttribute('aria-expanded', 'false'); cur = null; pinned = false; bub.hidden = true; };
  const later = () => { if (pinned) return; clearTimeout(tHide); tHide = setTimeout(hide, 160); };
  ROOT.addEventListener('pointerover', e => { const b = e.target.closest('.hlp'); if (b && e.pointerType !== 'touch' && !pinned) show(b); });
  ROOT.addEventListener('pointerout', e => { const b = e.target.closest('.hlp'); if (b && b === cur && !b.contains(e.relatedTarget) && !bub.contains(e.relatedTarget)) later(); });
  bub.addEventListener('pointerenter', () => clearTimeout(tHide));
  bub.addEventListener('pointerleave', later);
  ROOT.addEventListener('focusin', e => { const b = e.target.closest('.hlp'); if (b && !pinned) show(b); });
  ROOT.addEventListener('focusout', e => { if (e.target.closest('.hlp') && !pinned) later(); });
  ROOT.addEventListener('click', e => {
    const b = e.target.closest('.hlp');
    if (b) { e.preventDefault(); e.stopPropagation(); if (cur === b && pinned) hide(); else show(b, true); return; }
    if (cur && !bub.contains(e.target)) hide();
  });
  window.addEventListener('keydown', e => { if (e.key === 'Escape' && !bub.hidden) { e.stopPropagation(); const b = cur; hide(); if (b) b.focus(); } }, true);
  ROOT.querySelector('.side').addEventListener('scroll', () => { if (cur) hide(); }, { passive: true });
})();

const ease = k => k < 0.5 ? 4 * k * k * k : 1 - Math.pow(-2 * k + 2, 3) / 2;
/* 零件動畫的某一刻（e＝0～1）：內插的是 cen（部件座標裡的一個點；整組翻轉時＝整組的轉軸中心）→ 繞那一點轉 */
function tweenApply(tw, e) {
  Object.keys(tw.objs).forEach(n => { const o = tw.objs[n], f = tw.from[n], t = tw.to[n], c = tw.cen && tw.cen[n];
    o.quaternion.slerpQuaternions(f[1], t[1], e);
    if (c) { const a = f[0].clone().add(c.clone().applyQuaternion(f[1])), b = t[0].clone().add(c.clone().applyQuaternion(t[1])); o.position.lerpVectors(a, b, e).sub(c.clone().applyQuaternion(o.quaternion)); }
    else o.position.lerpVectors(f[0], t[0], e); });
  holder.position.lerpVectors(tw.h0, tw.h1, e);
}
let FRAMES = 0;                   // 畫了幾幀（測試用：確認全螢幕時照樣在重畫）
function tick(now) {
  if (!P || !onScreen()) { requestAnimationFrame(tick); return; }
  if (tween) {
    const k = Math.min(1, (now - tween.t0) / tween.dur);
    tweenApply(tween, ease(k));
    if (k >= 1) tween = null;
  }
  if (camTween) {
    const k = Math.min(1, (now - camTween.t0) / camTween.dur), e = ease(k);
    camera.position.lerpVectors(camTween.p0, camTween.p1, e); controls.target.lerpVectors(camTween.t0v, camTween.t1, e);
    camera.up.lerpVectors(camTween.u0, camTween.u1, e); if (camera.up.lengthSq() < 1e-6) camera.up.set(0, 1, 0); camera.up.normalize();
    if (k >= 1) camTween = null;
  }
  if (SEC.on) { holder.updateMatrixWorld(true); secWorld.copy(secLocal).applyMatrix4(holder.matrixWorld); renderer.clippingPlanes = [secWorld]; }
  if (selBox) selBox.update();
  hoverUpdate();
  controls.update();
  if (ORTHO) syncOrtho();
  dimsFacing();
  vcUpdate();
  composer.render(); FRAMES++;
  if (MK.length + PRB.length) tagClip();
  labelRenderer.render(scene, acam());
  if (MK.length + PRB.length > 1) tagSpread();
  requestAnimationFrame(tick);
}


/* ══ 輸出 PDF（兩頁 A4）══════════════════════════════════════════════════════════
   第 1 頁「外觀與尺寸」：等角渲染＋重點數字＋第三角法三視圖（依比例、標外殼尺寸與 I/O 接頭）＋標題欄。
   第 2 頁「內部結構與佈局」：爆炸圖＋疊層（依比例）＋PCB 佈局圖（兩面元件、銅塊、補肉、I/O 接頭）＋機構重點＋元件位置表。
   3D 圖在畫面外另外渲染（白底，不含選取框、剖面、畫面上的標籤）；整頁用 canvas 排版，每頁存成一張 200 dpi 的 JPEG，
   再自己組成 PDF —— 不需要字型檔（中文照畫面上的字型畫），也不靠外部套件。
   存檔：claude.ai 檢視器裡走 claude.use("downloads")（檢視者會先看到確認視窗）；直接開本機檔時用一般下載。 */
const PDF_DPI = 200, PX = PDF_DPI / 72, A4W = 595.28, A4H = 841.89, MM = 72 / 25.4, PG = 32;
const PC = { ink: '#15212c', ink2: '#4a5968', ink3: '#7b8895', rule: '#c7d0d8', tint: '#f1f4f6', acc: '#0a7f89',
             hsk: '#2f6ca3', hskDk: '#1f4f7c', fil: '#c9701a', coin: '#b8763e', boss: '#9a6a00', pcb: '#eaf2eb', pcbLn: '#5d8a66', gasket: '#d6bd6f', wall: '#dde3e8' };
const PF = { ui: '"Barlow","Noto Sans TC","Microsoft JhengHei",sans-serif', mono: '"IBM Plex Mono","Noto Sans TC",monospace' };
const PDF_BG = new THREE.Color(0xffffff);
let PDF_OUT = null;

/* ── 畫布小工具（單位＝pt，畫布已經依 200 dpi 放大） ── */
function pT(c, s, x, y, o) {
  o = o || {};
  c.font = (o.w || 400) + ' ' + (o.s || 8) + 'px ' + (o.m ? PF.mono : PF.ui);
  c.fillStyle = o.c || PC.ink; c.textAlign = o.a || 'left'; c.textBaseline = 'alphabetic';
  let t = String(s);
  if (o.max && c.measureText(t).width > o.max) { while (t.length > 1 && c.measureText(t + '…').width > o.max) t = t.slice(0, -1); t += '…'; }
  c.fillText(t, x, y);
  return c.measureText(t).width;
}
function pW(c, s, o) { c.font = ((o && o.w) || 400) + ' ' + ((o && o.s) || 8) + 'px ' + (o && o.m ? PF.mono : PF.ui); return c.measureText(String(s)).width; }
function pL(c, x1, y1, x2, y2, col, w, dash) { c.beginPath(); c.moveTo(x1, y1); c.lineTo(x2, y2); c.strokeStyle = col || PC.ink; c.lineWidth = w || 0.5; c.setLineDash(dash || []); c.stroke(); c.setLineDash([]); }
function pArrow(c, x, y, ang, col) {
  const s = 3.4, w = 1.15; c.beginPath(); c.moveTo(x, y);
  c.lineTo(x - s * Math.cos(ang) + w * Math.sin(ang), y - s * Math.sin(ang) - w * Math.cos(ang));
  c.lineTo(x - s * Math.cos(ang) - w * Math.sin(ang), y - s * Math.sin(ang) + w * Math.cos(ang));
  c.closePath(); c.fillStyle = col; c.fill();
}
/* 尺寸線：a、b＝物體上的兩點（pt），往 n（單位向量）那一側偏 off；延伸線離物體 1.5 pt 起畫，字跟尺寸線平行、白底 */
function pDim(c, a, b, n, off, label, col) {
  col = col || PC.ink;
  const A = { x: a.x + n.x * off, y: a.y + n.y * off }, B = { x: b.x + n.x * off, y: b.y + n.y * off };
  pL(c, a.x + n.x * 1.5, a.y + n.y * 1.5, A.x + n.x * 2.5, A.y + n.y * 2.5, col, 0.35);
  pL(c, b.x + n.x * 1.5, b.y + n.y * 1.5, B.x + n.x * 2.5, B.y + n.y * 2.5, col, 0.35);
  pL(c, A.x, A.y, B.x, B.y, col, 0.45);
  const ang = Math.atan2(B.y - A.y, B.x - A.x); pArrow(c, B.x, B.y, ang, col); pArrow(c, A.x, A.y, ang + Math.PI, col);
  let rot = ang; if (rot > Math.PI / 2 + 1e-6) rot -= Math.PI; if (rot < -Math.PI / 2 - 1e-6) rot += Math.PI;
  c.save(); c.translate((A.x + B.x) / 2, (A.y + B.y) / 2); c.rotate(rot);
  const tw = pW(c, label, { s: 7, w: 500, m: true }); c.fillStyle = '#fff'; c.fillRect(-tw / 2 - 2, -4.8, tw + 4, 8.6);
  pT(c, label, 0, 2.5, { s: 7, w: 500, m: true, a: 'center', c: col }); c.restore();
}
function pBalloon(c, x, y, n) {
  c.beginPath(); c.arc(x, y, 4.4, 0, Math.PI * 2); c.fillStyle = '#fff'; c.fill(); c.strokeStyle = PC.ink; c.lineWidth = 0.5; c.stroke();
  pT(c, n, x, y + 2.1, { s: 5.6, w: 700, a: 'center', m: true });
}
function pPage() {
  const cv = document.createElement('canvas'); cv.width = Math.round(A4W * PX); cv.height = Math.round(A4H * PX);
  const c = cv.getContext('2d'); c.fillStyle = '#fff'; c.fillRect(0, 0, cv.width, cv.height); c.scale(PX, PX);
  return { cv, c };
}
function pHead(c, eyebrow, page, when) {
  pT(c, eyebrow, PG, 41, { s: 7.5, w: 600, c: PC.acc });
  pT(c, P.name, PG, 61, { s: 17, w: 700, max: 380 });
  pT(c, when, A4W - PG, 41, { s: 7.5, c: PC.ink2, a: 'right', m: true });
  pT(c, '第 ' + page + ' 頁／共 2 頁', A4W - PG, 61, { s: 7.5, c: PC.ink2, a: 'right' });
  pL(c, PG, 68, A4W - PG, 68, PC.ink, 0.8);
}
function pFoot(c, text) { pL(c, PG, A4H - 36, A4W - PG, A4H - 36, PC.rule, 0.5); pT(c, text, PG, A4H - 25, { s: 6.5, c: PC.ink3, max: A4W - 2 * PG }); }
function pSec(c, x, y, w, title, sub) {
  const tw = pT(c, title, x, y, { s: 9, w: 700 });
  if (sub) pT(c, sub, x + tw + 8, y, { s: 7, c: PC.ink2, max: w - tw - 8 });
  pL(c, x, y + 4, x + w, y + 4, PC.rule, 0.5);
}

/* ── 畫面外渲染 ── */
const pCorners = b => { const o = []; for (let i = 0; i < 8; i++) o.push(V(i & 1 ? b.max.x : b.min.x, i & 2 ? b.max.y : b.min.y, i & 4 ? b.max.z : b.min.z)); return o; };
function aoUse(cam) {
  const persp = cam.isPerspectiveCamera ? 1 : 0; renderPass.camera = cam; gtao.camera = cam;
  if (gtao.gtaoMaterial.defines.PERSPECTIVE_CAMERA !== persp) { gtao.gtaoMaterial.defines.PERSPECTIVE_CAMERA = persp; gtao.gtaoMaterial.needsUpdate = true; }
  if (gtao.depthRenderMaterial && gtao.depthRenderMaterial.defines.PERSPECTIVE_CAMERA !== persp) { gtao.depthRenderMaterial.defines.PERSPECTIVE_CAMERA = persp; gtao.depthRenderMaterial.needsUpdate = true; }
}
/* 拍一張：暫時改畫布大小與相機、白底，藏選取框／剖面輔助面；同一段同步程式內拍完就還原（動畫迴圈插不進來） */
function pShoot(w, h, cam, withFloor) {
  const pr = renderer.getPixelRatio(), bg = scene.background, fv = floor.visible, cvis = contacts.map(q => q.visible), prevCam = renderPass.camera;
  const clip = renderer.clippingPlanes, sbv = selBox ? selBox.visible : false, fo = flashObj ? flashObj.visible : false, helpers = [];
  scene.traverse(o => { if (o.userData && o.userData.secHelper && o.visible) { helpers.push(o); o.visible = false; } });
  try {
    renderer.setPixelRatio(1); composer.setPixelRatio(1); renderer.setSize(w, h, false); composer.setSize(w, h);
    scene.background = PDF_BG; floor.visible = !!withFloor; if (!withFloor) contacts.forEach(q => { q.visible = false; });
    if (selBox) selBox.visible = false; if (flashObj) flashObj.visible = false; renderer.clippingPlanes = [];
    aoUse(cam); holder.updateMatrixWorld(true); composer.render();
    const out = document.createElement('canvas'); out.width = w; out.height = h; const oc = out.getContext('2d'); oc.drawImage(renderer.domElement, 0, 0, w, h);
    if (withFloor) pWhite(oc, w, h);                 // 產品圖（有地面陰影）提到白底；三視圖留淺灰底，白色的鰭片才看得出來
    return out;
  } finally {
    scene.background = bg; floor.visible = fv; contacts.forEach((q, i) => { q.visible = cvis[i]; }); helpers.forEach(o => { o.visible = true; });
    renderer.clippingPlanes = clip; if (selBox) selBox.visible = sbv; if (flashObj) flashObj.visible = fo;
    aoUse(prevCam); renderer.setPixelRatio(pr); composer.setPixelRatio(pr); resize();
  }
}
/* 色調映射會把白底壓成淺灰：以角落的底色當白點，整張等比例提亮（陰影與模型的明暗關係不變） */
function pWhite(oc, w, h) {
  const im = oc.getImageData(0, 0, w, h), d = im.data, i0 = 4 * (2 * w + 2), b = [d[i0], d[i0 + 1], d[i0 + 2]];
  if (Math.min(b[0], b[1], b[2]) < 150) return;
  const f = b.map(v => 255 / v);
  for (let i = 0; i < d.length; i += 4) { d[i] *= f[0]; d[i + 1] *= f[1]; d[i + 2] *= f[2]; }
  oc.putImageData(im, 0, 0);
}
/* 透視相機：外框的 8 個角都放進畫面（fill＝佔畫面比例），再把投影後的外框挪到正中 */
function pPersp(w, h, dir, box, fill) {
  const cam = new THREE.PerspectiveCamera(camera.fov, w / h, 10, 40000), ctr = box.getCenter(new THREE.Vector3()), pts = pCorners(box);
  let d = box.getSize(new THREE.Vector3()).length() * 1.6;
  const place = () => { cam.position.copy(ctr).addScaledVector(dir, d); cam.up.set(0, 1, 0); cam.lookAt(ctr); cam.updateMatrixWorld(true); cam.updateProjectionMatrix(); };
  for (let it = 0; it < 10; it++) { place(); let m = 0.05; pts.forEach(p => { const q = p.clone().project(cam); m = Math.max(m, Math.abs(q.x), Math.abs(q.y)); }); d *= Math.pow(m / fill, 0.9); }
  place();
  let x0 = 1, x1 = -1, y0 = 1, y1 = -1; pts.forEach(p => { const q = p.clone().project(cam); x0 = Math.min(x0, q.x); x1 = Math.max(x1, q.x); y0 = Math.min(y0, q.y); y1 = Math.max(y1, q.y); });
  const hh = d * Math.tan(THREE.MathUtils.degToRad(cam.fov / 2)), hw = hh * cam.aspect;
  cam.position.add(V(1, 0, 0).applyQuaternion(cam.quaternion).multiplyScalar((x0 + x1) / 2 * hw)).add(V(0, 1, 0).applyQuaternion(cam.quaternion).multiplyScalar((y0 + y1) / 2 * hh));
  cam.updateMatrixWorld(true);
  return cam;
}
/* 正交相機（依比例）：k＝每 mm 幾個頁面像素；pad＝外框四周留白（mm） */
function pOrtho(dir, up, box, k, pad) {
  const f = dir.clone().negate(), r = new THREE.Vector3().crossVectors(f, up).normalize(), u = new THREE.Vector3().crossVectors(r, f).normalize();
  const ctr = box.getCenter(new THREE.Vector3()); let ex = 0, ey = 0;
  pCorners(box).forEach(p => { const d = p.clone().sub(ctr); ex = Math.max(ex, Math.abs(d.dot(r))); ey = Math.max(ey, Math.abs(d.dot(u))); });
  const hw = ex + pad, hh = ey + pad, dist = box.getSize(new THREE.Vector3()).length() * 2 + 200;
  const cam = new THREE.OrthographicCamera(-hw, hw, hh, -hh, 1, dist * 3);
  cam.up.copy(up); cam.position.copy(ctr).addScaledVector(dir, dist); cam.lookAt(ctr); cam.updateProjectionMatrix(); cam.updateMatrixWorld(true);
  const w = Math.round(2 * hw * k), h = Math.round(2 * hh * k);
  return { cam, w, h, pt: p => { const q = p.clone().project(cam); return { x: (q.x + 1) / 2 * w / PX, y: (1 - q.y) / 2 * h / PX }; } };
}
/* 三視圖比例：由小到大試標準比例，放得下就用（A4 列印時的比例） */
const PDF_SCALES = [1.5, 2, 2.5, 3, 4, 5, 6, 8, 10, 12, 15, 20, 25, 30];
function pScale(sx, sy, sz, availW, availH) {
  for (const S of PDF_SCALES) {
    const u = MM / S, pad = 2;
    const wL = (sz + 2 * pad) * u, wF = (sx + 2 * pad) * u, hT = (sz + 2 * pad) * u, hF = (sy + 2 * pad) * u;
    if (22 + wL + 8 + wF + 38 <= availW && hT + 12 + hF + 24 <= availH) return S;
  }
  return PDF_SCALES[PDF_SCALES.length - 1];
}
/* 拍全部需要的圖：組裝（等角＋三視圖）、爆炸。標準姿勢、寫實、五大部件與所有零件都顯示；拍完全部還原 */
function pdfShots() {
  const st0 = state.st, up0 = state.upright, mode0 = state.mode, solo0 = state.solo, hide0 = Object.assign({}, HIDE), hideI0 = new Set(HIDEI), pf0 = state.pflip;
  state.pflip = false;
  tween = null;
  const out = {};
  try {
    if (mode0 !== 'real') { state.mode = 'real'; applyMode(); }
    state.solo = null; Object.values(PARTS()).forEach(o => { if (o) o.visible = true; });
    Object.keys(HIDE).forEach(k => { HIDE[k] = false; }); HIDEI.clear(); applyHide();
    state.upright = false; applyState('asm', true); if (dimsA) dimsA.visible = false; btags.forEach(t => { t.visible = false; }); if (DATUM) DATUM.visible = false; if (SCAN) SCAN.visible = false; holder.updateMatrixWorld(true);
    const box = bbox.clone(), sz3 = box.getSize(new THREE.Vector3());
    const L = P.lay.L, W = P.lay.W, yb = LAY.yBot, yt = LAY.yTop, Ht = yt - yb, env = (x, y, z) => holder.localToWorld(V(x, y, z));
    out.iso = pShoot(Math.round(340 * PX), Math.round(250 * PX), pPersp(Math.round(340 * PX), Math.round(250 * PX), VIEWS.iso.d.clone().normalize(), box, 0.9), true);
    const S = pScale(sz3.x, sz3.y, sz3.z, A4W - 2 * PG, 348), k = MM / S * PX;
    const view = (dir, up) => { const o = pOrtho(dir, up, box, k, 2); o.img = pShoot(o.w, o.h, o.cam, false); return o; };
    const fr = view(V(0, 0, 1), V(0, 1, 0)), tp = view(V(0, 1, 0), V(0, 0, -1)), lf = view(V(-1, 0, 0), V(0, 1, 0));
    fr.d = { L: [fr.pt(env(0, yb, W)), fr.pt(env(L, yb, W))], H: [fr.pt(env(L, yb, W)), fr.pt(env(L, yt, W))],
      FR: P.rear.FH > 0 ? [fr.pt(env(L, LAY.yBase0 - P.rear.FH, W)), fr.pt(env(L, LAY.yBase0, W))] : null,
      FF: P.front.FH > 0 ? [fr.pt(env(L, LAY.yFC1, W)), fr.pt(env(L, LAY.yFC1 + P.front.FH, W))] : null };
    tp.d = { W: [tp.pt(env(L, yt, 0)), tp.pt(env(L, yt, W))] };
    lf.d = { W: [lf.pt(env(0, yb, 0)), lf.pt(env(0, yb, W))], H: [lf.pt(env(0, yb, 0)), lf.pt(env(0, yt, 0))] };
    lf.ports = REAR.userData.io.children.map(pg => { const b = new THREE.Box3(); pg.traverse(x => { if (x.isMesh) b.expandByObject(x); }); const q = b.getCenter(new THREE.Vector3());   // 左視圖上標接頭名稱
      return { name: ioLabel(pg.userData.port.i), top: lf.pt(V(q.x, b.max.y, q.z)) }; });
    Object.assign(out, { S, fr, tp, lf, L, W, Ht });
    applyState('exp', true); if (dimsA) dimsA.visible = false; btags.forEach(t => { t.visible = false; }); if (DATUM) DATUM.visible = false; if (SCAN) SCAN.visible = false; holder.updateMatrixWorld(true);
    const ew = Math.round((A4W - 2 * PG) * PX), eh = Math.round(236 * PX), ecam = pPersp(ew, eh, VIEWS.exp.d.clone().normalize(), bbox.clone(), 0.94);
    out.exp = pShoot(ew, eh, ecam, true);
    const eproj = p => { const q = p.clone().project(ecam); return { x: (q.x + 1) / 2 * ew / PX, y: (1 - q.y) / 2 * eh / PX }; };
    out.expParts = PART_KEYS.map(key => {
      const o = PARTS()[key], b = new THREE.Box3().setFromObject(o); if (b.isEmpty()) return null;
      let xr = -1e9; pCorners(b).forEach(p => { xr = Math.max(xr, eproj(p).x); });
      return { key, c: eproj(b.getCenter(new THREE.Vector3())), xr };
    }).filter(Boolean);
  } finally {
    state.upright = up0; state.pflip = pf0; state.solo = solo0; applyState(st0, true);
    Object.assign(HIDE, hide0); hideI0.forEach(k => HIDEI.add(k)); applyHide();
    applySolo();
    if (state.mode !== mode0) { state.mode = mode0; applyMode(); }
    updateVis();
  }
  return out;
}
/* ── 資料整理（兩頁共用） ── */
function pdfFacts() {
  const heat = P.rows.filter(q => q.W > 0).reduce((a, q) => a + q.W, 0), bn = P.rows.find(q => q.name === P.bn) || null;
  return { heat, bn, rows: rowsOf() };
}
const pWhen = () => { const d = new Date(), p = n => String(n).padStart(2, '0'); return { day: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()), full: d.getFullYear() + '-' + p(d.getMonth() + 1) + '-' + p(d.getDate()) + ' ' + p(d.getHours()) + ':' + p(d.getMinutes()), tag: '' + d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) }; };

/* ── 第 1 頁：外觀與尺寸 ── */
const PDF_LAYERS = () => {
  const st = P.stack, th = P.th;
  return [
    { n: '後殼鰭片', t: P.rear.FH, col: '#e2e7ec', txt: PC.ink, note: P.rear.FH > 0 ? finN(P.rear) + ' · ' + finSpecTxt('rear') : '不需要' },
    { n: '後殼基座', t: st.tBase, col: '#9aa8b5', txt: PC.ink, note: 't_base' + (LAY.bosses.length ? ' · 鰭片側補肉 ' + LAY.bosses.length + ' 處（最高 +' + f1(Math.max(...LAY.bosses.map(b => b.h))) + '）' : '') },
    { n: '後腔', t: st.cavR, col: '#f3f5f7', txt: PC.ink2, note: '基座 → 後殼開口 · 板子在裡面（最底下離基座 ' + f1(st.baseH) + '）' },
    { n: plasticFront() ? '罩的腔' : '前腔', t: st.cavFin, col: '#f3f5f7', txt: PC.ink2, note: plasticFront() ? '開口 → 罩內面' : '開口 → 前蓋內面' },
    { n: plasticFront() ? '塑膠天線罩' : '前蓋基座', t: plasticFront() ? P.lay.radT : st.fcT, col: '#9aa8b5', txt: PC.ink, note: plasticFront() ? '整片塑膠罩' : '塑膠窗' },
    { n: '前蓋鰭片', t: Math.max(P.front.FH, 0), col: '#e2e7ec', txt: PC.ink, note: P.front.FH > 0 ? finN(P.front) + ' · 窗旁斜切' : '不需要' },
  ].filter(q => q.t > 0);
};
/* 高度組成（依比例的橫條）：由左（後殼鰭尖）到右（前蓋鰭尖） */
function pdfHeightBar(c, x, y, w) {
  const Ls = PDF_LAYERS(), tot = Ls.reduce((a, q) => a + q.t, 0), sc = w / tot;
  pSec(c, x, y, w, '高度組成', '依比例 · 由左（後殼鰭尖）到右（前蓋鰭尖）· 合計 ' + f1(tot) + ' mm' + (LAY.yTop - LAY.yBot > tot + 0.05 ? '（天線罩較高：整機 ' + f1(LAY.yTop - LAY.yBot) + '）' : ''));
  const by = y + 34, bh = 20; let xx = x; const above = [], rowsUsed = [];
  Ls.forEach(q => {
    const sw = q.t * sc; c.fillStyle = q.col; c.fillRect(xx, by, sw, bh); c.strokeStyle = PC.ink; c.lineWidth = 0.4; c.strokeRect(xx, by, sw, bh);
    const lab = q.n + ' ' + f1(q.t), lw = pW(c, lab, { s: 7.5, w: 700 });
    if (sw >= lw + 8) pT(c, lab, xx + sw / 2, by + bh / 2 + 2.7, { s: 7.5, w: 700, a: 'center', c: q.txt });
    else above.push({ lab, cx: xx + sw / 2, lw });
    xx += sw;
  });
  above.forEach(a => {
    let row = 0; while ((rowsUsed[row] || []).some(u => Math.abs(u.cx - a.cx) < (u.lw + a.lw) / 2 + 6)) row++;
    (rowsUsed[row] = rowsUsed[row] || []).push(a);
    const ly = by - 5 - row * 10; pL(c, a.cx, by, a.cx, ly + 1.5, PC.ink3, 0.4); pT(c, a.lab, a.cx, ly, { s: 7, w: 700, a: 'center' });
  });
  let cum = 0; xx = x; pT(c, '0', x, by + bh + 9, { s: 6, m: true, a: 'center', c: PC.ink2 });
  Ls.forEach(q => { cum += q.t; xx += q.t * sc; pL(c, xx, by + bh, xx, by + bh + 3, PC.ink2, 0.4); pT(c, f1(cum), xx, by + bh + 9, { s: 6, m: true, a: Math.abs(cum - tot) < 1e-6 ? 'right' : 'center', c: PC.ink2 }); });
  pT(c, Ls.map(q => q.n + '：' + q.note).join('　·　'), x, by + bh + 22, { s: 6.5, c: PC.ink2, max: w });
  return by + bh + 26 - y;
}
function pdfPage1(sh, F, when) {
  const { cv, c } = pPage(), g = P.g, lay = P.lay;
  pHead(c, 'RRU 3D 模型（FR2）· 外觀與尺寸', 1, when.full);
  c.drawImage(sh.iso, PG, 78, 340, 250);
  const kx = 386, kw = A4W - PG - kx, bnr = F.bn;
  const fins = q => !(q.Q > 0) ? '不需要' : q.drc ? '做不出來' : q.FH > 0 ? finN(q) + ' × ' + f1(q.FH) : '不需要';
  const kp = [
    ['外觀尺寸 L × W × H', f0(lay.L) + ' × ' + f0(lay.W) + ' × ' + f1(P.H), 'mm', '長＝鰭片方向（吊掛後上下）'],
    ['體積', f2(P.V), 'L', ''],
    ['重量', isFinite(P.kg) ? P.kg.toFixed(1) : '—', 'kg', '工具的重量模型'],
    ['後殼鰭片（' + sinkShort('rear') + '）', fins(P.rear), 'mm', finSpecTxt('rear') + ' mm'],
    ['前蓋鰭片（' + sinkShort('front') + '）', fins(P.front), 'mm', finSpecTxt('front') + ' mm · 塑膠窗旁照掃描角斜切'],
    ['熱負載', f1(F.heat), 'W', '後殼 ' + f1(P.rear.Q) + ' · 前蓋 ' + f1(P.front.Q) + ' W'],
    ['瓶頸元件', bnr ? bnr.name : '—', '', bnr ? '裕度 ' + f1(bnr.margin) + ' °C · ' + bnr.ref + ' ' + f1(bnr.Tref) + ' °C／限溫 ' + bnr.lim : ''],
  ];
  let ky = 78;
  kp.forEach(([lab, val, unit, sub]) => {
    pT(c, lab, kx, ky + 8.5, { s: 7, c: PC.ink2 });
    const vw = pT(c, val, kx, ky + 22.5, { s: 13, w: 600, m: true, max: kw - 20 });
    if (unit) pT(c, unit, kx + vw + 3, ky + 22.5, { s: 7.5, c: PC.ink2 });
    if (sub) pT(c, sub, kx, ky + 31.5, { s: 6.3, c: PC.ink3, max: kw });
    ky += 36; pL(c, kx, ky - 1.5, A4W - PG, ky - 1.5, PC.rule, 0.4);
  });
  const S = sh.S, sec = 348;
  pSec(c, PG, sec, A4W - 2 * PG, '三視圖', '第三角法 · 比例 1:' + S + '（A4 列印時）· 尺寸單位 mm · 外殼尺寸');
  const fr = sh.fr, tp = sh.tp, lf = sh.lf, wL = lf.w / PX, hT = tp.h / PX, wF = fr.w / PX, hF = fr.h / PX;
  const xL = PG + 22, xF = xL + wL + 8, yT = sec + 16, yF = yT + hT + 12;
  c.drawImage(tp.img, xF, yT, wF, hT); c.drawImage(fr.img, xF, yF, wF, hF); c.drawImage(lf.img, xL, yF, wL, lf.h / PX);
  const at = (x0, y0) => p => ({ x: x0 + p.x, y: y0 + p.y });
  const F1 = at(xF, yF), T1 = at(xF, yT), L1 = at(xL, yF);
  pDim(c, F1(fr.d.L[0]), F1(fr.d.L[1]), { x: 0, y: 1 }, 12, f0(sh.L));
  pDim(c, F1(fr.d.H[0]), F1(fr.d.H[1]), { x: 1, y: 0 }, 12, f1(sh.Ht));
  if (fr.d.FR) pDim(c, F1(fr.d.FR[0]), F1(fr.d.FR[1]), { x: 1, y: 0 }, 28, f1(P.rear.FH) + ' 後殼鰭片');
  if (fr.d.FF) pDim(c, F1(fr.d.FF[0]), F1(fr.d.FF[1]), { x: 1, y: 0 }, 28, f1(P.front.FH) + ' 前蓋鰭片');
  pDim(c, T1(tp.d.W[0]), T1(tp.d.W[1]), { x: 1, y: 0 }, 12, f0(sh.W));
  pDim(c, L1(lf.d.W[0]), L1(lf.d.W[1]), { x: 0, y: 1 }, 12, f0(sh.W));
  pDim(c, L1(lf.d.H[0]), L1(lf.d.H[1]), { x: -1, y: 0 }, 12, f1(sh.Ht));
  lf.ports.forEach(q => { const p = L1(q.top), tw = pW(c, q.name, { s: 5.8, w: 600 }); c.fillStyle = 'rgba(255,255,255,0.9)'; c.fillRect(p.x - tw / 2 - 1.5, p.y - 8.6, tw + 3, 7.2); pT(c, q.name, p.x, p.y - 2.8, { s: 5.8, w: 600, a: 'center' }); });
  pT(c, '上視（前蓋、天線面）', xF, yT - 3, { s: 6.5, w: 600, c: PC.ink2 });
  pT(c, '前視（長邊側面）', xF, yF - 3, { s: 6.5, w: 600, c: PC.ink2 });
  pT(c, '左視（I/O 端）', xL, yF - 3, { s: 6.5, w: 600, c: PC.ink2 });
  const bx = PG, bw = Math.min(xF - 16 - PG, 230), by = yT, rowsTB = [
    ['專案', P.name], ['日期', when.day], ['單位', 'mm'], ['比例', '1:' + S + '（A4）'], ['投影', '第三角法'],
    ['外殼', f0(lay.L) + ' × ' + f0(lay.W) + ' × ' + f1(P.H)], ['頻段', 'FR2（' + (isSingle() ? '單面' : '雙面') + '散熱）'], ['工具', '5G RRU 快速體積評估 · 3D 頁']];
  const rh = Math.min(15, (hT - 4) / rowsTB.length);
  c.strokeStyle = PC.ink; c.lineWidth = 0.7; c.strokeRect(bx, by, bw, rh * rowsTB.length);
  rowsTB.forEach(([k2, v], i) => {
    const y = by + i * rh; if (i) pL(c, bx, y, bx + bw, y, PC.rule, 0.4);
    pT(c, k2, bx + 5, y + rh / 2 + 2.5, { s: 6.5, c: PC.ink2 }); pT(c, v, bx + 36, y + rh / 2 + 2.5, { s: 7, w: i === 0 ? 700 : 400, max: bw - 40 });
  });
  pL(c, bx + 32, by, bx + 32, by + rh * rowsTB.length, PC.rule, 0.4);
  pdfHeightBar(c, PG, Math.max(yF + hF + 30, 640), A4W - 2 * PG);
  pFoot(c, '初步評估用：尺寸由參數控制台（FR2 疊板・天線）、元件設定與 3D 頁的調整產生；正式尺寸以機構圖為準。');
  return cv;
}
/* ── 第 2 頁：內部結構與佈局 ── */
/* 平面圖（從天線面看、I/O 端朝下，跟側欄「疊板」同一個看法）：外殼、塑膠窗、三片板子、天線陣列、板對板、元件（依溫度裕度上色） */
function pdfMap(c, X, Y, maxW, maxH) {
  const lay = P.lay, L = lay.L, W = lay.W, s = Math.min(maxW / W, maxH / L), px = z => X + z * s, py = x => Y + (L - x) * s;
  const R = (q, fill, stroke, lw) => { if (!q) return; c.beginPath(); c.rect(px(q.z0), py(q.x1), (q.z1 - q.z0) * s, (q.x1 - q.x0) * s); if (fill) { c.fillStyle = fill; c.fill(); } if (stroke) { c.strokeStyle = stroke; c.lineWidth = lw || 0.5; c.stroke(); } };
  R({ x0: 0, x1: L, z0: 0, z1: W }, PC.wall, PC.ink3, 0.6);
  R(lay.pw, '#f2dcd6', '#8a4636', 0.6); R(lay.rf, '#dcefe2', '#2f7a52', 0.6); R(lay.dg, 'rgba(214,228,243,0.92)', '#2f5f8a', 0.6);
  R(lay.arr, null, '#b8860b', 0.6);
  if (lay.win) { c.setLineDash([3, 2]); (lay.wins || [lay.win]).forEach(q => R(q, null, '#b8860b', 0.5)); c.setLineDash([]); }
  if (LAY.conn) R(LAY.conn, '#40444b', null);
  LAY.inst.forEach(o => { const lv = marginLevel(o.row.margin); c.fillStyle = lv ? lv.mk : '#9aa3ad'; c.globalAlpha = o.part === 'dg' ? 0.95 : 0.8;
    c.fillRect(px(o.z - o.bW / 2), py(o.x + o.bL / 2), o.bW * s, o.bL * s); c.globalAlpha = 1; });
  const lab = (q, t, col) => pT(c, t, px((q.z0 + q.z1) / 2), py((q.x0 + q.x1) / 2) + 2.5, { s: 7, w: 700, a: 'center', c: col });
  lab(lay.dg, lay.pw ? 'Digital' : 'Digital（含 PWR）', '#2f5f8a'); if (lay.pw) lab(lay.pw, 'PWR', '#8a4636'); lab({ x0: lay.rf.x0, x1: lay.rf.x0 + 14 / s, z0: lay.rf.z0, z1: lay.rf.z1 }, 'RF', '#2f7a52');
  ioLayout().forEach(p => { c.fillStyle = PC.ink; c.fillRect(px(p.z - p.w / 2), py(0), p.w * s, 3); pT(c, ioLabel(p.i), px(p.z), py(0) + 9.5, { s: 5.6, w: 600, a: 'center' }); });   // I/O 端的接頭
  pT(c, '▼ I/O 端', px(W / 2), py(0) + 18, { s: 6.5, a: 'center', c: PC.ink2 });
  return { w: W * s, h: L * s };
}
function pdfBom(c, x, y, w, F) {
  const rows = F.rows.slice().sort((a, b) => (a.margin == null ? 1e9 : a.margin) - (b.margin == null ? 1e9 : b.margin));
  const cols = [['元件', 0.36], ['板子／面', 0.22], ['數量', 0.08], ['高度', 0.1], ['Tc', 0.08], ['裕度', 0.16]], rh = 10.5;
  let cx = x; cols.forEach(([t, k]) => { pT(c, t, cx + 2, y, { s: 6.5, w: 700, c: PC.ink2 }); cx += k * w; });
  pL(c, x, y + 3, x + w, y + 3, PC.ink, 0.5);
  let yy = y + 3, n = 0;
  rows.forEach(r => {
    if (yy + rh > A4H - 50) return;
    const o = LAY.inst.find(q => q.row === r), lv = marginLevel(r.margin), v = [r.name, PART_NAME[o.part] + ' · ' + sideTxt(o).split(' · ')[0], String(r.qty), o.bf ? '陣列' : f1(r.hgt), r.W > 0 ? f1(r.Tc) : '—', r.W > 0 ? f1(r.margin) + ' °C ' + (lv ? lv.label : '') : '不發熱'];
    yy += rh; n++; if (n % 2 === 0) { c.fillStyle = PC.tint; c.fillRect(x, yy - rh + 3, w, rh); }
    cx = x; v.forEach((t, i) => { pT(c, t, cx + 2, yy, { s: 6.5, m: i > 1, max: cols[i][1] * w - 4, c: i === 5 && lv ? lv.mk : PC.ink }); cx += cols[i][1] * w; });
  });
  if (n < rows.length) pT(c, '…另外 ' + (rows.length - n) + ' 列（依裕度排序，前 ' + n + ' 列）', x, yy + 10, { s: 6.3, c: PC.ink3 });
}
function pdfPage2(sh, F, when) {
  const { cv, c } = pPage();
  pHead(c, 'RRU 3D 模型（FR2）· 內部結構與佈局', 2, when.full);
  pSec(c, PG, 86, A4W - 2 * PG, '爆炸圖', '由上到下：' + orderTxt().replace('前蓋', '前蓋（＋天線罩）'));
  c.drawImage(sh.exp, PG, 94, A4W - 2 * PG, 236);
  const names = { front: '① 前蓋', dg: '② Digital 板', rf: '③ RF 板', pw: '④ PWR 板', rear: '⑤ 後殼' };
  sh.expParts.forEach(q => { const x = Math.min(PG + q.xr + 8, A4W - PG - 60), y = 94 + q.c.y; pL(c, PG + q.c.x, y, x, y, PC.ink3, 0.4); pT(c, names[q.key], x + 2, y + 2.5, { s: 7, w: 700 }); });
  const my = 352, mw = 220, mh = 300;
  pSec(c, PG, my, mw, '平面排列', '從天線面看、I/O 端朝下');
  const m = pdfMap(c, PG, my + 14, mw, mh);
  pT(c, '元件顏色＝溫度裕度（紅 超溫／橘 偏緊／黃 留意／綠 充裕）', PG, my + 14 + m.h + 29, { s: 6.3, c: PC.ink2, max: mw });
  const bx = PG + mw + 18, bw = A4W - PG - bx;
  pSec(c, bx, my, bw, '元件位置', '依裕度排序 · 高度＝元件相對高度（mm）');
  pdfBom(c, bx, my + 18, bw, F);
  pFoot(c, 'FR2：熱往後殼＝' + sinkWho('rear') + '；熱往前蓋＝' + sinkWho('front') + '。元件放在朝它那一面的板面（Thermal Via／Copper Coin 在另一面、熱穿過板子）。BF IC 跟著天線陣列排；其他元件的橫向位置是 3D 頁的調整（或自動）。');
  return cv;
}
/* ── 組 PDF：每頁一張 JPEG（DCTDecode），A4 直式 ── */
function pdfBuild(pages, title) {
  const enc = new TextEncoder(), chunks = [], offs = [];
  let pos = 0;
  const put = x => { const b = typeof x === 'string' ? enc.encode(x) : x; chunks.push(b); pos += b.length; };
  const hex16 = s => { let h = 'FEFF'; for (const ch of s) { const cp = ch.codePointAt(0); if (cp > 0xffff) { const v = cp - 0x10000; h += (0xd800 + (v >> 10)).toString(16).padStart(4, '0') + (0xdc00 + (v & 0x3ff)).toString(16).padStart(4, '0'); } else h += cp.toString(16).padStart(4, '0'); } return '<' + h.toUpperCase() + '>'; };
  const n = pages.length, pid = i => 3 + i * 3, infoId = 3 + n * 3, total = infoId + 1;
  const obj = (id, body) => { offs[id] = pos; put(id + ' 0 obj\n' + body + '\nendobj\n'); };
  put('%PDF-1.4\n'); put(new Uint8Array([0x25, 0xe2, 0xe3, 0xcf, 0xd3, 0x0a]));
  obj(1, '<< /Type /Catalog /Pages 2 0 R >>');
  obj(2, '<< /Type /Pages /Kids [' + pages.map((_, i) => pid(i) + ' 0 R').join(' ') + '] /Count ' + n + ' >>');
  pages.forEach((p, i) => {
    const cs = 'q ' + A4W + ' 0 0 ' + A4H + ' 0 0 cm /Im' + i + ' Do Q';
    obj(pid(i), '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ' + A4W + ' ' + A4H + '] /Resources << /XObject << /Im' + i + ' ' + (pid(i) + 2) + ' 0 R >> >> /Contents ' + (pid(i) + 1) + ' 0 R >>');
    obj(pid(i) + 1, '<< /Length ' + cs.length + ' >>\nstream\n' + cs + '\nendstream');
    offs[pid(i) + 2] = pos;
    put((pid(i) + 2) + ' 0 obj\n<< /Type /XObject /Subtype /Image /Width ' + p.w + ' /Height ' + p.h + ' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length ' + p.jpg.length + ' >>\nstream\n');
    put(p.jpg); put('\nendstream\nendobj\n');
  });
  const d = new Date(), p2 = v => String(v).padStart(2, '0');
  obj(infoId, '<< /Title ' + hex16(title) + ' /Producer (RRU 3D viewer) /CreationDate (D:' + d.getFullYear() + p2(d.getMonth() + 1) + p2(d.getDate()) + p2(d.getHours()) + p2(d.getMinutes()) + p2(d.getSeconds()) + ') >>');
  const xref = pos;
  let x = 'xref\n0 ' + total + '\n0000000000 65535 f \n';
  for (let i = 1; i < total; i++) x += String(offs[i]).padStart(10, '0') + ' 00000 n \n';
  put(x + 'trailer\n<< /Size ' + total + ' /Root 1 0 R /Info ' + infoId + ' 0 R >>\nstartxref\n' + xref + '\n%%EOF\n');
  const out = new Uint8Array(pos); let o = 0; chunks.forEach(b => { out.set(b, o); o += b.length; });
  return out;
}
const pdfJpeg = cv => new Promise((res, rej) => cv.toBlob(b => b ? res(b) : rej(new Error('JPEG 編碼失敗')), 'image/jpeg', 0.92));
async function pdfFonts() {                     // 畫布用的字型先載好（載不到就用系統字型，照樣能出）
  const want = ['400 10px "Barlow"', '600 10px "Barlow"', '700 10px "Barlow"', '400 10px "IBM Plex Mono"', '500 10px "IBM Plex Mono"', '400 10px "Noto Sans TC"', '700 10px "Noto Sans TC"'];
  await Promise.race([Promise.all(want.map(f => document.fonts.load(f, '字A1').catch(() => null))), new Promise(r => setTimeout(r, 2500))]);
}
/* 存檔：claude.ai 檢視器 → downloads（檢視者確認）；直接開本機檔（沒有 window.claude）→ 一般下載 */
async function pdfSave(bytes, name) {
  const blob = new Blob([bytes], { type: 'application/pdf' });
  const cl = window.claude && typeof window.claude.use === 'function' ? window.claude : null;
  if (cl) {
    const dl = await cl.use('downloads').catch(() => null);
    if (dl) { try { await dl.save({ filename: name, data: blob }); return 'saved'; } catch (e) { return (e && e.code) || 'error'; } }
    if (window.top !== window) return 'unavailable';   // 框在檢視器裡又拿不到 downloads → 頁面自己下載一定被擋，別假裝存了
  }
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
  return cl ? 'sent' : 'local';
}
let pdfBusy = false;
async function pdfOpen() {
  if (pdfBusy) return; pdfBusy = true;
  const dlg = $('pdfdlg'), st = $('pdf-st'), pages = $('pdf-pages'), btn = $('pdf-save'), note = $('pdf-note');
  pages.querySelectorAll('img').forEach(im => URL.revokeObjectURL(im.src)); pages.innerHTML = '';
  btn.disabled = true; note.textContent = ''; PDF_OUT = null;
  dlg.hidden = false; $('pdf-x').focus();
  st.textContent = '正在渲染 3D 視圖…';
  try {
    await new Promise(r => requestAnimationFrame(() => setTimeout(r, 30)));
    await pdfFonts();
    const sh = pdfShots();
    st.textContent = '正在排版…'; await new Promise(r => setTimeout(r, 0));
    const F = pdfFacts(), when = pWhen(), cvs = [pdfPage1(sh, F, when), pdfPage2(sh, F, when)];
    const blobs = await Promise.all(cvs.map(pdfJpeg));
    blobs.forEach((b, i) => { const im = new Image(); im.src = URL.createObjectURL(b); im.alt = '第 ' + (i + 1) + ' 頁預覽'; pages.appendChild(im); });
    const jpgs = await Promise.all(blobs.map(async (b, i) => ({ jpg: new Uint8Array(await b.arrayBuffer()), w: cvs[i].width, h: cvs[i].height })));
    const name = (P.name + '_FR2_3D模型_' + when.tag + '.pdf').replace(/[\\/:*?"<>|]+/g, '_');
    PDF_OUT = { bytes: pdfBuild(jpgs, P.name + ' FR2 3D 模型'), name };
    st.textContent = '兩頁 A4 · ' + (PDF_OUT.bytes.length / 1048576).toFixed(1) + ' MB · ' + name;
    btn.disabled = false; btn.focus();
  } catch (e) {
    st.textContent = '產生失敗：' + ((e && e.message) || e);
  } finally { pdfBusy = false; }
}
function pdfClose() { $('pdfdlg').hidden = true; $('t-pdf').focus(); }
$('t-pdf').addEventListener('click', pdfOpen);
$('pdf-x').addEventListener('click', pdfClose);
$('pdfdlg').addEventListener('click', e => { if (e.target === $('pdfdlg')) pdfClose(); });
window.addEventListener('keydown', e => {
  if ($('pdfdlg').hidden) return;
  e.stopImmediatePropagation();
  if (e.key === 'Escape') { e.preventDefault(); pdfClose(); }
}, true);
$('pdf-save').addEventListener('click', async () => {
  if (!PDF_OUT) return;
  const note = $('pdf-note'), btn = $('pdf-save'); btn.disabled = true; note.textContent = '請在確認視窗按「儲存」…';
  const res = await pdfSave(PDF_OUT.bytes, PDF_OUT.name);
  btn.disabled = false; btn.focus();
  note.textContent = res === 'saved' || res === 'local' ? '已存檔：' + PDF_OUT.name
    : res === 'sent' ? '已交給瀏覽器下載：' + PDF_OUT.name + '（沒看到檔案的話，請從 claude.ai 開啟這一頁再存）'
    : res === 'declined' ? '沒有存檔（確認視窗按了取消）。'
    : res === 'extension_not_enabled' ? '這個檢視畫面不開放存 PDF；上面是兩頁的預覽。'
    : res === 'rate_limited' ? '已經有一個存檔確認視窗開著，先處理那一個。'
    : res === 'unavailable' || res === 'not_granted' || res === 'capability_disabled' || res === 'capability_removed' ? '這個檢視畫面不能存檔；上面是兩頁的預覽。'
    : '存檔失敗（' + res + '）。';
});

/* ══ 下載目前畫面（PNG）：WebGL 畫布＋畫面上的標註（CSS2D 標籤另外畫上去） ══ */
function dlBlob(blob, name) {
  const a = document.createElement('a'); a.href = URL.createObjectURL(blob); a.download = name; document.body.appendChild(a); a.click();
  setTimeout(() => { URL.revokeObjectURL(a.href); a.remove(); }, 5000);
}
function stamp() { const d = new Date(), p = n => String(n).padStart(2, '0'); return d.getFullYear() + p(d.getMonth() + 1) + p(d.getDate()) + '-' + p(d.getHours()) + p(d.getMinutes()); }
function shotCanvas() {
  composer.render(); labelRenderer.render(scene, acam());
  const w = canvas.width, h = canvas.height, k = w / Math.max(1, canvas.clientWidth), box = canvas.getBoundingClientRect();
  const out = document.createElement('canvas'); out.width = w; out.height = h;
  const c = out.getContext('2d'); c.drawImage(canvas, 0, 0);
  $('labels').querySelectorAll('.dim, .ptitle, .btag, .ptag, .tmk, .tprb').forEach(el => {
    if (el.style.display === 'none' || el.closest('[style*="display: none"]')) return;
    const r = el.getBoundingClientRect(); if (!r.width || r.right < box.left || r.left > box.right || r.bottom < box.top || r.top > box.bottom) return;
    const cs = getComputedStyle(el), x = (r.left - box.left) * k, y = (r.top - box.top) * k, ww = r.width * k, hh = r.height * k;
    c.fillStyle = cs.backgroundColor; c.strokeStyle = cs.borderTopColor; c.lineWidth = Math.max(1, k);
    c.beginPath(); c.roundRect(x, y, ww, hh, 4 * k); c.fill(); if (parseFloat(cs.borderTopWidth) > 0) c.stroke();
    const lines = el.innerText.split('\n').map(t => t.trim()).filter(Boolean), fs = parseFloat(cs.fontSize) * k, lh = hh / Math.max(1, lines.length);
    c.fillStyle = cs.color; c.textBaseline = 'middle';
    lines.forEach((t, i) => { c.font = (i ? '500 ' + (fs * 0.85) : cs.fontWeight + ' ' + fs) + 'px ' + cs.fontFamily; c.fillText(t, x + parseFloat(cs.paddingLeft) * k, y + lh * (i + 0.5)); });
  });
  return out;
}
$('t-shot').addEventListener('click', () => {
  if (!P) return;
  shotCanvas().toBlob(b => { if (b) dlBlob(b, (P.name || 'RRU') .replace(/[\\/:*?"<>|]+/g, '_') + '_FR2_3D畫面_' + stamp() + '.png'); }, 'image/png');
});


/* ══ 工具介面：window.RRU3DFR2 ══════════════════════════════════════════════════════
   update(data, hooks)：data＝工具的 build3dDataFr2()；hooks＝{ onEdit(E), onSave() }
     - key 換了（換專案）→ 重建並回到預設視角；同一個專案（重算後）→ 保留視角、選取與展開的列
     - E＝{ bf }（BF IC 排法）或 { posW, turn, posL, hgt? }（元件橫向、轉向、一列多顆時每顆在 3D 的長度位置、元件相對高度、io?＝數位 I/O 清單（null＝回到預設））：工具存成 layout3d_fr2／寫回元件設定並重算
   gate(html)、snapshot(w, h)、left()：同 FR1 的 RRU3D */
let UPD_SEQ = 0;
function update(data, hooks) {
  UPD_SEQ++;
  HOST.onEdit = (hooks && hooks.onEdit) || null; HOST.onSave = (hooks && hooks.onSave) || null; $('t-save').disabled = !HOST.onSave;
  $('pname').textContent = data.name && data.name !== '（未命名）' ? data.name : '';
  DB_SPECS = data.specs || {}; ROLE_REF_CACHE.clear();
  const newProj = !P || P.key !== data.key;
  HOST.E = normEdit(data.edit);
  P = Object.assign({}, data); P.r = Object.assign({}, (data.edit && data.edit.r) || {}); delete P.specs; delete P.edit; spPrep();   // P.r＝3D 的圓角（layout3d_fr2.r）
  if (newProj) { SELK = null; CEXP.clear(); THV.probes = []; PRB_N = 0; if (THV.placing) probePlacing(false); if (!onScreen()) REFRAME = true; }
  $('loading').hidden = true; gate(null);
  // 合板（沒有 PWR 板）：工具列「部件」的 PWR 鈕藏起來、複選裡拿掉它
  const noPw = !(P.lay && P.lay.pw), pb = ROOT.querySelector('[data-solo="pw"]'); if (pb) pb.hidden = noPw;
  if (noPw && state.solo) { state.solo = state.solo.filter(k => k !== 'pw'); if (!state.solo.length) state.solo = null; }
  rebuild(newProj ? String(P.key) : null, !newProj);
  if (!newProj && SELK) selectRefresh();
}
function gate(html) { const el = $('gate'); el.hidden = !html; el.innerHTML = html || ''; }
function snapshot(w = 1600, h = 1000) {
  if (!P || !rru) return null;
  const st0 = state.st, up0 = state.upright, mode0 = state.mode, solo0 = state.solo, hide0 = Object.assign({}, HIDE), hideI0 = new Set(HIDEI), pf0 = state.pflip;
  state.pflip = false;
  tween = null;
  try {
    if (mode0 !== 'real') { state.mode = 'real'; applyMode(); }
    state.solo = null; Object.values(PARTS()).forEach(o => { if (o) o.visible = true; });
    Object.keys(HIDE).forEach(k => { HIDE[k] = false; }); HIDEI.clear(); applyHide();
    state.upright = false; applyState('asm', true); if (dimsA) dimsA.visible = false; btags.forEach(t => { t.visible = false; }); if (DATUM) DATUM.visible = false; if (SCAN) SCAN.visible = false; holder.updateMatrixWorld(true);
    return pShoot(w, h, pPersp(w, h, VIEWS.iso.d.clone().normalize(), bbox.clone(), 0.9), true).toDataURL('image/jpeg', 0.92);
  } catch (e) { console.warn('[3D FR2] snapshot failed:', e); return null; }
  finally {
    state.upright = up0; state.pflip = pf0; state.solo = solo0; applyState(st0, true);
    Object.assign(HIDE, hide0); hideI0.forEach(k => HIDEI.add(k)); applyHide();
    applySolo();
    if (state.mode !== mode0) { state.mode = mode0; applyMode(); }
    updateVis();
  }
}
function left() { keyStop(); if (SELK) select(null); if (THV.placing) probePlacing(false); fsExit(); $('tip').hidden = true; }
/* 測試用：每一部件的可見與位置；建模的數字（同 PR 2 的 built() 欄位） */
function built() {
  if (!LAY) return null;
  const lay = P.lay, fr = LAY.front || {};
  return { L: lay.L, W: lay.W, yBase0: LAY.yBase0, yCavR: LAY.yCavR, yFC: LAY.yFC, yFC1: LAY.yFC1,
    rearFins: (LAY.rearZs || []).length, frontFins: fr.fins || 0, frontFinsReal: fr.real == null ? null : fr.real, frontChamfer: fr.cham || 0, frontInWin: fr.inWin || 0, frontSamples: fr.samples || 0,
    pipes: LAY.pipes.map(q => ({ x: q.x, len: q.len, yc: q.yc })), bf: LAY.inst.filter(o => o.bf).length,
    wall: LAY.wallRect ? { x0: LAY.wallRect.x0, x1: LAY.wallRect.x1, z0: LAY.wallRect.z0, z1: LAY.wallRect.z1, y0: LAY.yCavR, y1: LAY.yRF0 - 0.3 } : null,
    ant: LAY.pl && LAY.pl.elemRows * LAY.pl.elemCols <= 16384 ? LAY.pl.elemRows * LAY.pl.elemCols : 0, comps: LAY.inst.length,
    pedestals: (parts.ped || []).filter(m => m.userData.kind === 'ped').length, tall: LAY.tall.map(o => o.row.name) };
}

resize();
requestAnimationFrame(tick);
window.RRU3DFR2 = {
  update, gate, snapshot, left, resize,
  dbg: { LAY: () => LAY, P: () => P, built, ed, scene, holder, camera, controls, state, HIDE, HIDEI, parts: () => parts, PARTS, partBox, partCenter, targets0, targets, flipPivot,
    tf: () => TFLD, tfSeq: () => TF_SEQ, tfAt, tfFix, TFP, thermField, tfRange: () => [T_LO, T_HI], tAuto: () => T_AUTO, thermVis, thermParts, thermMax, thermLoc, thermEval, probeAdd, probesDraw,
    compFaces, compTempAt, timFaces, hasTim, rootT, finT, THV, TU, rampColor, CMAPS, isoStep, thermRecolor, refreshTherm, capSync, capT: () => CAP_T, SEC, secToggle, legendFit, fillLegend,
    modeSet, setTab, tab: () => TAB, select, sel: () => SELK, setEdit, rebuild, saveEdit, hideSet, hidKeys, applyHide, applySolo, applyState, frame, setProjection, ortho: () => ORTHO, acam,
    panView, recenter, soloBox, rollView, viewRoll: () => viewRoll, curView: () => curView, frameSize: () => frameSize, fsOn, frames: () => FRAMES, tween: () => tween, tweenApply,
    settle: () => { if (tween) { tweenApply(tween, 1); tween = null; } if (camTween) { camera.position.copy(camTween.p1); controls.target.copy(camTween.t1); camera.up.copy(camTween.u1); controls.update(); camTween = null; } },
    busy: () => !!(camTween || tween), tipHtml, pdf: () => PDF_OUT, pdfBusy: () => pdfBusy, shotCanvas, mem: () => ({ ...renderer.info.memory, programs: (renderer.info.programs || []).map(p => p.id).sort((a, b) => a - b) }),
    titles: () => titles, btags: () => btags, REAR: () => REAR, liveMove, ioList, ioLayout, ioLabel, portTgt, portTip, renderStk, pick: (x, y) => pickEditable({ clientX: x, clientY: y }),
    wbox: k => { const b = new THREE.Box3().setFromObject(PARTS()[k]); return [b.min.toArray(), b.max.toArray()]; },
    screenOf: (x, y, z) => { holder.updateMatrixWorld(true); const v = holder.localToWorld(new THREE.Vector3(x, y, z)).project(acam()), r = canvas.getBoundingClientRect();
      return { x: r.left + (v.x + 1) / 2 * r.width, y: r.top + (1 - v.y) / 2 * r.height }; },
    screenOfKey: k => { const o = findSel(k); if (!o) return null; holder.updateMatrixWorld(true); const c = new THREE.Box3().setFromObject(o).getCenter(new THREE.Vector3()).project(acam()), r = canvas.getBoundingClientRect();
      return { x: r.left + (c.x + 1) / 2 * r.width, y: r.top + (1 - c.y) / 2 * r.height }; } },
};
window.dispatchEvent(new Event('rru3dfr2-ready'));
