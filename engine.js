// engine.js — 描画基盤 (renderer/scene/camera/ライト/地面シェーダ) と成長・カメラ平滑状態
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { DOM } from './dom.js?v=22';

export const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
DOM.app.appendChild(renderer.domElement);
window.__renderer = renderer;

export const scene = new THREE.Scene();
window.__scene = scene;
{
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#3d6fb4'); grad.addColorStop(0.55, '#8fb8dd'); grad.addColorStop(1.0, '#d9e8f2');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;
}
scene.fog = new THREE.Fog(0xc4d6e4, 200, 720);

export const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 900);
window.__camera = camera;

/* ---------- camera: 距離は穴の直径の関数 ---------- */
// v4.2: 旧 B→C プリセット補間は距離が最大でも +30% しか増えず、直径 16.25 倍に
// 全く追いつかなかった（監査 H4）。本家分析の画面占有率（画面幅に対する穴直径:
// 小 ~18% → 大 ~40% 台）を目安に、距離 = 21 × (直径/1.6)^0.62 で引く。
// 縦持ち (横FOV 約24°) では占有率は直径 1.6m で約18%、26m で約45〜50% になる。
// 仰角は従来の B と同じ比率 (height:back = 2:1) を保つ。
// growthT / growthSmooth は穴の最大速度や FOV 微調整に使う成長度として維持する。
// テスト用フック:
//   URL ?growth=0..1 で初期の穴サイズを指定 / window.__setGrowthT(t) で穴サイズ経由で変更
//   window.__growthDebug() で { target, smooth } を取得
export let growthT = 0;        // 穴の直径から毎フレーム算出される目標値
export let growthSmooth = 0;   // 補間後の値 (t の変化にイージングで追従)
window.__growthDebug = () => ({ target: growthT, smooth: +growthSmooth.toFixed(3) });
export const CAM_DIST_MIN = 21, CAM_DIST_MAX = 120;
export function camDistFor(d) {
  return THREE.MathUtils.clamp(21 * Math.pow(Math.max(d, 1.6) / 1.6, 0.62), CAM_DIST_MIN, CAM_DIST_MAX);
}
export let camDistSmooth = CAM_DIST_MIN; // イージング後のカメラ距離
// v18: 成長の節目 (直径 2m 刻みのステージ上昇) で一瞬だけカメラを
// 引く演出 (文字なし)。stepFrame 側がステージ上昇を検出して 1 を
// セットし、約0.9秒で減衰させる。距離へは camOffset で乗算する
export let camPulse = 0;
export function setCamPulse(v) { camPulse = v; }
export function camOffset() {
  // v7 追加A: 真上寄りの画では高層ビルの「高さ」が伝わらないため、成長に
  // 合わせて俯角を少しずつ緩める。height 比率 0.87 (仰角 約60°) → 0.80
  // (約53°)。序盤は従来どおり真上寄りで穴と周囲の見やすさを保ち、大きく
  // なってカメラが引くほど建物の立面が見える割合を増やす
  const hFrac = 0.87 - 0.07 * growthSmooth;
  const bFrac = Math.sqrt(Math.max(0.05, 1 - hFrac * hFrac));
  // v18: ユーザーズーム廃止に伴い、距離は穴サイズ連動の自動距離のみ。
  // 成長節目のプルバック (camPulse) だけを一時的な倍率として重ねる
  const dist = THREE.MathUtils.clamp(camDistSmooth * (1 + 0.16 * camPulse), 13, 300);
  return { height: dist * hFrac, back: dist * bFrac };
}

export const hemi = new THREE.HemisphereLight(0xbfd6e8, 0x53614a, 1.05); // v6: 補助として微増のみ (主対策は太陽角度と配置)
scene.add(hemi);
export const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
// v6 追加8: 日当たり設計。従来の太陽高度は約53°で影の長さは建物高の 0.76 倍
// (60m の塔で 46m) あり、ダウンタウン南東側の区域全体が影に沈んでいた。
// 高度を約68°に上げ影を 0.40 倍まで短縮する: 60m→24m (約1ブロック)、
// 30m→12m (道路+歩道分)、15m→6m (道路内)。方位は北西のまま維持し、
// 影は南東の道路側へ逃がす。追従側 (stepFrame) も同じオフセットを使う
sun.position.set(-46, 92, -32);
// v18: 影を長めにして高さ感を出す。太陽高度を約68°→約59°へ下げ、
// 影の長さを高さの 0.40 倍→約0.61 倍にする (60m の塔で約37m)。
// v6 で高度を上げたのは町全体が影に沈む対策だったため、下げ幅は
// 「南東の道路側へ逃げる」範囲に留める。方位 (北西) は維持
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// v4.2: 影範囲は穴の周囲 ±62m に絞り、位置は穴に追従させる（stepFrame 内）。
// 街全体 ±92m だと 1テクセル約9cm で粗く、チラつきの一因だった（監査 M2/H3）。
sun.shadow.camera.left = -62; sun.shadow.camera.right = 62;
sun.shadow.camera.top = 62; sun.shadow.camera.bottom = -62;
sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0006;
// v10: normalBias を追加。法線方向へサンプル点をずらし、テクスチャ付き壁面の
// シャドウアクネ (縞模様に沿った暗い斑点) を抑える。ちらつき対策の本命は
// stepFrame 側のテクセルスナップ (下記 SUN_TEXEL)
sun.shadow.normalBias = 0.06;
scene.add(sun);
// v10: テクセルスナップ用の光源空間基底。太陽オフセット (-46,92,-32) は
// 固定なので光源空間の向きは不変であり、基底は一度だけ求めればよい。
// _sunZ は視線の逆向き (target→光源)、_sunX/_sunY が影カメラの右/上
export const SUN_TEXEL = 124 / 2048; // 影カメラ幅 124m ÷ マップ 2048 = 1テクセル (m)
export const _sunZ = new THREE.Vector3(-46, 92, -32).normalize(); // v18: 太陽オフセット変更に合わせる
export const _sunX = new THREE.Vector3(0, 1, 0).cross(_sunZ).normalize();
export const _sunY = new THREE.Vector3().crossVectors(_sunZ, _sunX);

/* ---------- hole ground cut (v6: 本家ステンシル方式の等価実装) ---------- */
// 地面マテリアルに円形 discard を注入し、穴の位置に実際の開口を切る。
// 沈む物は開口 (ピット) の中でのみ地面の下が見え、外側では地面に隠れる。
// ユニフォームは全マテリアルで同じオブジェクトを共有し、穴側から一括更新する
export const HOLE_CUT = {
  center: { value: new THREE.Vector2(0, 0) },
  radius: { value: 0 },
  // v7: カットする高さの上限 (穴が今いる地面の高さ)。XZ だけだと、一段高い
  // 地面 (遊園地プラットフォーム等) の上に低い地面のカットが及んだり、逆に
  // 高い地面の上にいる穴の開口が切れなかったりした。高さでゲートし、
  // 「今いる面にだけ開口が切れる」ようにする
  y: { value: 0.16 },
};
export function patchGroundMaterial(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHoleCenter = HOLE_CUT.center;
    shader.uniforms.uHoleCutR = HOLE_CUT.radius;
    shader.uniforms.uHoleY = HOLE_CUT.y;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 hwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          hwp = instanceMatrix * hwp;
        #endif
        vHoleWP = (modelMatrix * hwp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWP;\nuniform vec2 uHoleCenter;\nuniform float uHoleCutR;\nuniform float uHoleY;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (distance(vHoleWP.xz, uHoleCenter) < uHoleCutR && vHoleWP.y < uHoleY + 0.2) discard;`);
  };
  mat.customProgramCacheKey = () => 'holecut2';
  return mat;
}

/* ---------- ground (grass) ---------- */
{
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    patchGroundMaterial(new THREE.MeshLambertMaterial({ color: 0x69a353 }))
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.05;
  grass.receiveShadow = true;
  scene.add(grass);
}

/* ---------- model loading ---------- */
// GitHub への snapshot push は UTF-8 テキストしか送れないため、GLB は
// Base64 テキスト (<path>.b64) として配置し、実行時にデコードして読む。

// 他モジュールからの書き込みを受けるためのセッター (ES Modules では import 先の let を直接代入できないため)
export function setGrowthT(v) { growthT = v; }
export function setGrowthSmooth(v) { growthSmooth = v; }
export function setCamDistSmooth(v) { camDistSmooth = v; }
