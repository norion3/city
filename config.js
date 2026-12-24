// config.js — 基本定数・URLパラメータ・ズーム状態
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。


export const TILE = 8;
export const WORLD = { x: 170, z: 170 }; // playable bounds (half extents) — v16: マップ拡張 (約344m四方)
export const params = new URLSearchParams(location.search);
export const AUTOTEST = params.has('autotest');
export const TOPVIEW = params.has('topview');
export const GROWTH_PARAM = parseFloat(params.get('growth')); // camera test hook: ?growth=0..1

export const hash2 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

/* ---------- DOM self-generation (ローダー対応) ---------- */
// v11: 手動ズーム (くねくね式の二層構造: 成長連動の自動距離 × 手動倍率)。
// 状態は ensureDom (ボタン生成) より前に宣言する (TDZ 回避)
// v12: ズームアウト側を拡張 (実機要望「全体が見えるように、綺麗な
// 街並みを見せたい」)。ただし全町が見える距離までは行かない (ユーザー
// 指示: 処理負荷的にやりすぎない、程よいところで止める)。下限 0.30 は
// 実測で選定 (D=8・市場側視点。ドローコール/三角形数): 0.40→763calls/
// 1.24M tris、0.34→968/1.32M、0.30→1064/1.37M、0.26→1132/1.39M。
// 0.30 で視界は約190mに広がり街並みとして成立し、負荷増も +39%/+10%
// に収まる。0.26 以先は構図の伸びが鈍る割にコール増が続くため止めた。
// 距離の絶対上限は 300m にクランプ。刻みは 0.12→0.14 (タップ数抑制)
export const ZOOM_MIN = 0.30, ZOOM_MAX = 1.6, ZOOM_STEP = 0.14;
export let zoomTarget = 1, zoomSmooth = 1, camSnapPending = false;

// gravity_loader.html 経由の dynamic import では index.html 側の DOM が存在しない
// ため、必要な要素は main.js 自身が生成する（既にあれば再利用する）。

// 他モジュールからの書き込みを受けるためのセッター (ES Modules では import 先の let を直接代入できないため)
export function setZoomTarget(v) { zoomTarget = v; }
export function setZoomSmooth(v) { zoomSmooth = v; }
export function setCamSnapPending(v) { camSnapPending = v; }
