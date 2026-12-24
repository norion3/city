// loader.js — モデル読込 (GLTF) と読込進捗・読込済みモデル保持
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { TILE } from './config.js?v=18';
import { scene } from './engine.js?v=18';

export const loader = new GLTFLoader();
export async function loadGltf(path) {
  const res = await fetch(path + '.b64');
  // v5: push 1回あたりの上限 (~1.4MB) を超える .b64 は分割ファイル
  // (<path>.b64.0, .1, ...) で配置し、ここで連結して復元する
  let b64;
  if (res.ok) {
    b64 = (await res.text()).trim();
  } else {
    const parts = [];
    for (let i = 0; ; i++) {
      const pr = await fetch(`${path}.b64.${i}`);
      if (!pr.ok) break;
      parts.push((await pr.text()).trim());
    }
    if (!parts.length) throw new Error(`asset fetch failed: ${path}.b64 (${res.status})`);
    b64 = parts.join('');
  }
  // v4.2: 1文字ずつの変換ループをやめ、チャンク単位で atob + ネイティブ変換する
  const bytes = new Uint8Array(Math.floor(b64.length * 3 / 4));
  let off = 0;
  const CH = 1 << 20;
  for (let i = 0; i < b64.length; i += CH) {
    const bin = atob(b64.slice(i, i + CH));
    bytes.set(Uint8Array.from(bin, c => c.charCodeAt(0)), off);
    off += bin.length;
  }
  return loader.parseAsync(bytes.buffer.slice(0, off), '');
}
export const cache = new Map();
window.__loadFailures = []; // v16 (監査 L-中2): 読込失敗を記録し、検証から見えるようにする
export async function loadModel(path) {
  if (!cache.has(path)) {
    try { cache.set(path, (await loadGltf(path)).scene); }
    catch (err) {
      // v16: 従来は失敗が握り潰され、欠けたモデルが空グループとして
      // 静かに配置されていた。記録した上で空グループで継続する
      window.__loadFailures.push(path);
      console.warn('loadModel failed:', path, err);
      cache.set(path, new THREE.Group());
    }
  }
  return cache.get(path);
}
export function place(model, x, z, rotY = 0, scale = TILE, shadow = true) {
  const o = model.clone(true);
  o.position.set(x, 0, z);
  o.rotation.y = rotY;
  o.scale.setScalar(scale);
  o.traverse(n => { if (n.isMesh) { n.castShadow = shadow; n.receiveShadow = true; } });
  scene.add(o);
  return o;
}

/* ---------- swallowables (吸い込み対象) ---------- */
// モデルごとの「おおよその幅 (scale=1 時, m)」と種別。実効サイズ = base × 配置 scale。
// kind: prop=小物(速い) / mid=中物 / car=車両 / house=家 / building=ビル(重くゆっくり)
// ここに無いモデルは装飾（吸い込めない）。建物系は indiv:true で個別オブジェクト化する。
export let M = {}; // loaded models
/* ---------- v13: ロード進捗 (ユーザー依頼: バー + % + 残り時間の目安) ----------
 * 実進捗の配分: モデルの読み込み 0〜78% / 歩行者 78〜88% / 動物 88〜97% /
 * 仕上げで 100%。単調増加を保証し、完了までは 99.5% で止める (100% は
 * 実際に終わったときだけ)。残り時間は経過実績からの推定を平滑化し、
 * 5秒単位の「目安」として表示する (精度を偽らない)。
 * 表示先は main.js 自前の #loading と、GRAVITY 側スプラッシュ
 * (gravity_loader.html の #loader-status 等) の両方 */
export const LOAD_T0 = performance.now();
export let loadFrac = 0, loadEtaSmooth = -1;
export function setLoadProgress(f) {
  f = Math.min(0.995, Math.max(loadFrac, f));
  loadFrac = f;
  const pct = Math.floor(f * 100);
  const fill = document.getElementById('load-fill');
  if (fill) fill.style.width = (f * 100).toFixed(1) + '%';
  const pe = document.getElementById('load-pct');
  if (pe) pe.textContent = '読み込み中 ' + pct + '%';
  const sp = document.getElementById('loader-status');
  if (sp) sp.textContent = 'データ読み込み中... ' + pct + '%';
  const sf = document.getElementById('loader-progress-fill');
  if (sf) sf.style.width = (f * 100).toFixed(1) + '%';
  let etaTxt = '';
  if (f > 0.04 && f < 0.995) {
    const elapsed = (performance.now() - LOAD_T0) / 1000;
    const raw = elapsed * (1 - f) / Math.max(0.01, f);
    loadEtaSmooth = loadEtaSmooth < 0 ? raw : loadEtaSmooth * 0.7 + raw * 0.3;
    etaTxt = 'あと約' + Math.max(5, Math.round(loadEtaSmooth / 5) * 5) + '秒 (目安)';
  }
  const ee = document.getElementById('load-eta');
  if (ee) ee.textContent = etaTxt;
  const se = document.getElementById('loader-progress-eta');
  if (se) se.textContent = etaTxt;
}
export function finishLoadProgress() {
  loadFrac = 1;
  const fill = document.getElementById('load-fill');
  if (fill) fill.style.width = '100%';
  const pe = document.getElementById('load-pct');
  if (pe) pe.textContent = '読み込み中 100%';
  const sp = document.getElementById('loader-status');
  if (sp) sp.textContent = 'データ読み込み中... 100%';
  const sf = document.getElementById('loader-progress-fill');
  if (sf) sf.style.width = '100%';
  const se = document.getElementById('loader-progress-eta');
  if (se) se.textContent = '';
  const ee = document.getElementById('load-eta');
  if (ee) ee.textContent = '';
}

