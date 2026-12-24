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
// v18 (ユーザー決定 2026-12-24): ユーザーズームは廃止した。カメラは
// 穴の大きさ連動のみ (本家にもユーザーズームは無い)。旧二層構造の
// 状態 (zoomTarget/zoomSmooth) とボタンは全て取り除いた
export let camSnapPending = false;

// gravity_loader.html 経由の dynamic import では index.html 側の DOM が存在しない
// ため、必要な要素は main.js 自身が生成する（既にあれば再利用する）。

// 他モジュールからの書き込みを受けるためのセッター (ES Modules では import 先の let を直接代入できないため)
export function setCamSnapPending(v) { camSnapPending = v; }
