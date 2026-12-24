// town-data.js — 町レイアウトデータ (道路/ブロック/ゾーン) と屋根色バリエーション
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { TILE, hash2 } from './config.js?v=20';
import { M } from './loader.js?v=20';

export const ROAD_T = [-18, -14, -10, -6, -2, 2, 6, 10, 14, 18]; // road tile coords — v16: 外周道路を追加し 10x10 交差点へ
export const TILE_MIN = -21, TILE_MAX = 21; // v16: タイル座標の範囲 (ブロック端 +-21)
export const ROAD_XS = ROAD_T.map(t => t * TILE);           // [-112,-80,-48,-16,16,48,80,112]
export const ROAD_ZS = ROAD_T.map(t => t * TILE);
export const isRoadT = t => ROAD_T.includes(t);
// block tile ranges between roads (index 0..8, west->east / north->south)
export const BLOCKS = [[-21, -19], [-17, -15], [-13, -11], [-9, -7], [-5, -3], [-1, 1], [3, 5], [7, 9], [11, 13], [15, 17], [19, 21]]; // v16: 11x11 ブロック (内側9x9のタイル範囲は従来と同一で、添字だけ +1 ずれる)
// zones per block [row][col] — v5: 区画ごとに特色を持たせた 9x9 設計。
//   T=ダウンタウン（高層タワー。中心ほど高いスカイラインのグラデーション）
//   C=商業（中層オフィス・店舗） S=ショッピング（商店・スーパー）
//   M=マーケット（小物密集の広場） R=住宅 P=公園 I=工業（南東ベルト）
//   v13: 落下の見やすさを配置の軸に追加 (ユーザー依頼)。カメラは常に
//   穴の南 (+Z) から北を見るため、南側に高い塔が連なると奥の落下が
//   隠れる。ダウンタウンを北寄りに寄せ (南端列 br=4 は中層 C へ)、
//   T の高さにも北ほど高い勾配を付けた。塔は町の北〜外周側の背景に
//   なり、中心〜南のプレイ域は見通しが開ける。影も南側が軽くなる
export const ZONES = [
  // v16: 11x11。内側 9x9 は従来の区画割りをそのまま (+1/+1 に移行)。
  // 外周リングは西・北=住宅、東・南東=工業を広げ、'X' は大きなビルが
  // 1棟だけ立つ単独区画 (北・東・西・南の端に点在)。南側の外周は
  // 低い住宅中心にし、視界の抜けを保つ
  ['R', 'C', 'K', 'T', 'X', 'T', 'C', 'C', 'R', 'R', 'R'],
  ['R', 'R', 'R', 'C', 'C', 'S', 'S', 'C', 'R', 'J', 'R'],
  ['R', 'R', 'R', 'C', 'T', 'T', 'C', 'S', 'R', 'R', 'R'],
  ['C', 'C', 'C', 'T', 'T', 'T', 'T', 'C', 'C', 'R', 'R'],
  ['R', 'R', 'C', 'T', 'T', 'T', 'T', 'S', 'M', 'R', 'M'],
  ['R', 'R', 'P', 'C', 'C', 'C', 'C', 'S', 'M', 'I', 'X'],
  ['X', 'R', 'R', 'C', 'C', 'S', 'C', 'M', 'I', 'I', 'I'],
  ['R', 'R', 'H', 'R', 'P', 'R', 'C', 'I', 'I', 'I', 'I'],
  ['R', 'R', 'R', 'R', 'R', 'C', 'C', 'I', 'I', 'I', 'I'],
  ['R', 'R', 'R', 'C', 'R', 'R', 'C', 'I', 'I', 'I', 'I'],
  ['R', 'R', 'C', 'R', 'X', 'R', 'C', 'I', 'I', 'I', 'I'],
];
// ダウンタウンの中心ブロック（高さグラデーションの基準）
export const DT_CENTER = { bc: 5, br: 4 }; // v16: 添字 +1/+1
export const blockOf = (tx, tz) => {
  const bc = BLOCKS.findIndex(([a, b]) => tx >= a && tx <= b);
  const br = BLOCKS.findIndex(([a, b]) => tz >= a && tz <= b);
  return [bc, br];
};
// direction from a tile toward the nearest road tile (for building fronts)
export function roadDir(tx, tz) {
  let best = null, bd = 1e9;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let k = 1; k <= 3; k++) {
      const nx = tx + dx * k, nz = tz + dz * k;
      if (isRoadT(nx) || isRoadT(nz)) { if (k < bd) { bd = k; best = [dx, dz]; } break; }
    }
  }
  return best || [0, 1];
}

/* ---------- v11: 住宅の屋根色バリエーション ---------- */
// Kenney 住宅 (building-type-*) は共有 colormap の緑/オレンジ屋根ばかりで
// 単調だった。対策: 上向き面 (屋根) が参照する colormap 画素を特定し、
// その画素領域だけ色相を落ち着いたパレットへ置換したテクスチャ変種を
// 共有生成する (壁・ドア等の画素は触らないため質感はそのまま)。
// 割り当てはタイル座標ハッシュで決定的に行い、隣接タイルと同色になる
// 場合はずらす (同じ色の固まりと色の喧嘩を防ぐ)。元の色も厚めに残す
export const ROOF_PALETTE = [ // [色相 0..1, 彩度] — 明度は元の画素を保持する
  [0.045, 0.40], // テラコッタ
  [0.58, 0.15],  // スレート青灰
  [0.07, 0.28],  // 茶
  [0.0, 0.0],    // 濃灰
  [0.025, 0.36], // 赤茶
  [0.11, 0.26],  // ベージュ
];
// スロット (0 = モデル元の色)。元の色を 2/10 残し、新色を均等に混ぜる
export const ROOF_SLOTS = [0, 0, 1, 2, 3, 4, 5, 6, 1, 4];
export const roofMatsByMaterial = new Map(); // 元マテリアル -> [元, 変種1..6]
export const roofAssign = new Map();          // "tx,tz" -> スロット番号
export function pickRoofSlot(x, z) {
  const tx = Math.round(x / TILE), tz = Math.round(z / TILE);
  let s = Math.floor(hash2(tx * 3.7 + 11.3, tz * 9.1 + 4.2) * ROOF_SLOTS.length) % ROOF_SLOTS.length;
  const taken = new Set();
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const v = roofAssign.get((tx + dx) + ',' + (tz + dz));
    if (v !== undefined) taken.add(ROOF_SLOTS[v]);
  }
  let guard = 0;
  while (taken.has(ROOF_SLOTS[s]) && guard++ < ROOF_SLOTS.length) s = (s + 1) % ROOF_SLOTS.length;
  roofAssign.set(tx + ',' + tz, s);
  return s;
}
export function rgbToHsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
export function hslToRgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
// モデルの上向き面が参照する画素 (シード) を集め、同色領域へ広げる
export function roofSeedPixels(model, W, H) {
  const seeds = [];
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  model.traverse(n => {
    if (!n.isMesh || !n.geometry) return;
    const g = n.geometry, p = g.attributes.position, uv = g.attributes.uv;
    if (!p || !uv) return;
    const idx = g.index;
    const tri = (a, b, c) => {
      vA.fromBufferAttribute(p, a); vB.fromBufferAttribute(p, b); vC.fromBufferAttribute(p, c);
      e1.subVectors(vB, vA); e2.subVectors(vC, vA); nrm.crossVectors(e1, e2);
      const nl = nrm.length() || 1;
      if (nrm.y / nl < 0.35) return; // 屋根面のみ (急勾配の切妻屋根も拾う。壁は垂直なので混ざらない)
      const cu = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3;
      const cv = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
      const px = Math.min(W - 1, Math.max(0, Math.round(cu * (W - 1))));
      const py = Math.min(H - 1, Math.max(0, Math.round(cv * (H - 1))));
      seeds.push(py * W + px);
    };
    if (idx) for (let i = 0; i < idx.count; i += 3) tri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    else for (let i = 0; i + p.count; i += 3) tri(i, i + 1, i + 2);
  });
  return seeds;
}
export function prepareRoofVariants() {
  try {
    const houseKeys = Object.keys(M).filter(k => /^h[A-Z]$/.test(k));
    if (!houseKeys.length) return;
    let srcTex = null;
    for (const k of houseKeys) {
      M[k].traverse(n => { if (!srcTex && n.isMesh && n.material && n.material.map && n.material.map.image) srcTex = n.material.map; });
      if (srcTex) break;
    }
    if (!srcTex) return;
    const img = srcTex.image, W = img.width, H = img.height;
    if (!W || !H) return;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const base = ctx.getImageData(0, 0, W, H);
    // 全住宅モデルの屋根シードを集め、同色 (許容差内) の連結領域へ広げる
    const mask = new Uint8Array(W * H);
    const bd = base.data;
    const similar = (i, r, g, b) => {
      const o = i * 4;
      return Math.abs(bd[o] - r) <= 10 && Math.abs(bd[o + 1] - g) <= 10 && Math.abs(bd[o + 2] - b) <= 10;
    };
    const stack = [];
    for (const k of houseKeys) {
      for (const s of roofSeedPixels(M[k], W, H)) {
        if (mask[s]) continue;
        const o = s * 4, r = bd[o], g = bd[o + 1], b = bd[o + 2];
        stack.push(s); mask[s] = 1;
        while (stack.length) {
          const i = stack.pop(), x = i % W, y = (i / W) | 0;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = yy * W + xx;
            if (!mask[j] && similar(j, r, g, b)) { mask[j] = 1; stack.push(j); }
          }
        }
      }
    }
    // パレットごとの変種テクスチャ (屋根画素だけ色相/彩度を置換、明度保持)
    const variantTex = ROOF_PALETTE.map(([h, s]) => {
      const id = new ImageData(new Uint8ClampedArray(bd), W, H);
      const d = id.data;
      for (let i = 0; i < W * H; i++) {
        if (!mask[i]) continue;
        const o = i * 4;
        const [, , l] = rgbToHsl(d[o] / 255, d[o + 1] / 255, d[o + 2] / 255);
        const [r, g, b] = hslToRgb(h, s, l);
        d[o] = r * 255; d[o + 1] = g * 255; d[o + 2] = b * 255;
      }
      const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
      c2.getContext('2d').putImageData(id, 0, 0);
      const t = new THREE.CanvasTexture(c2);
      t.flipY = srcTex.flipY; t.colorSpace = srcTex.colorSpace;
      t.wrapS = srcTex.wrapS; t.wrapT = srcTex.wrapT;
      return t;
    });
    for (const k of houseKeys) {
      M[k].traverse(n => {
        if (!n.isMesh || !n.material || !n.material.map || roofMatsByMaterial.has(n.material)) return;
        const orig = n.material;
        roofMatsByMaterial.set(orig, [orig, ...variantTex.map(t => {
          const c = orig.clone(); c.map = t; c.needsUpdate = true; return c;
        })]);
      });
    }
  } catch (err) { console.error('roof variants skipped:', err); }
}

/* ---------- city layout ---------- */
