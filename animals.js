// animals.js — 動物
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { hash2 } from './config.js?v=25';
import { scene } from './engine.js?v=25';
import { loadGltf, setLoadProgress } from './loader.js?v=25';
import { regEdible } from './edibles.js?v=25';
import { avoidPush, cloneSkinned, separationPush, smoothGltfTextures } from './walkers.js?v=25';
import { clearFallFlags } from './ui.js?v=25';

export const ANIMALS = [
  // v6: 賑わい追加で増員 (合計 19→30体)
  // v11: 増員 (合計 30→46体)。公園2か所への交互配置は従来どおり
  // v16: 増員 (46→66体) + 新種4種 (Gobkit CC0: ディンゴ/リス/ノウサギ/
  // ガチョウ)。種ごとに1回パース+clone 化したため増員してもパース
  // 回数は増えない。数は「余裕を持った」範囲に留める (2026-12-24 方針)
  { path: 'assets/animals/corgi.glb', h: 0.55, speed: 1.15, size: 0.8, count: 6 },
  { path: 'assets/animals/chihuahua.glb', h: 0.35, speed: 1.3, size: 0.55, count: 5 },
  { path: 'assets/animals/fox.glb', h: 0.6, speed: 1.5, size: 0.85, count: 5 },
  { path: 'assets/animals/duck.glb', h: 0.4, speed: 0.55, size: 0.5, count: 8 },
  { path: 'assets/animals/pigeon.glb', h: 0.3, speed: 0.7, size: 0.4, count: 12 },
  { path: 'assets/animals/chick.glb', h: 0.25, speed: 0.6, size: 0.35, count: 9 },
  // v6: Kenney Cube Pets (CC0、walk/idle アニメ付き)。猫は前回入れられなかった動物
  { path: 'assets/animals/cat.glb', h: 0.5, speed: 0.95, size: 0.55, count: 6 },
  { path: 'assets/animals/dog.glb', h: 0.62, speed: 1.1, size: 0.75, count: 5 },
  // v16 新種 (Gobkit、CC0、walk/idle アニメ付き)
  { path: 'assets/animals/dingo.glb', h: 0.62, speed: 1.6, size: 0.8, count: 2 },
  { path: 'assets/animals/squirrel.glb', h: 0.28, speed: 2.2, size: 0.3, count: 3 },
  { path: 'assets/animals/hare.glb', h: 0.45, speed: 2.0, size: 0.5, count: 2 },
  { path: 'assets/animals/goose.glb', h: 0.55, speed: 0.8, size: 0.55, count: 3 },
];
export const ANIMAL_PHI = 0; // Gobkit 動物の前方オフセット (検証で必要なら調整)
export const animals = [];
export const ANIMAL_AREAS = [ // [x0, z0, x1, z1] 公園2か所の内側
  [-106, -10, -86, 10], [-42, 54, -22, 74],
  // v25: プレイヤーのスタート地点 (穴の初期位置 80,16) 付近にも
  // 動物を置く (ユーザー希望: 公園だけだと穴が大きくなった頃には
  // 出会いづらい)。今後キャラが増えたら、そのスタート地点の区画を
  // ここへ足し、ANIMAL_AREA_ROT にも行き先として混ぜる
  [71, 7, 89, 25],
];
// 配置先の巡回表 (ANIMAL_AREAS のインデックス)。公園2か所を主とし、
// スタート付近 (2) へは 7体に1体程度 (66体で9体) を振り分ける
export const ANIMAL_AREA_ROT = [0, 1, 0, 1, 2, 0, 1];
export function pickAnimalTarget(a) {
  const [x0, z0, x1, z1] = a.area;
  a.tx = x0 + Math.random() * (x1 - x0);
  a.tz = z0 + Math.random() * (z1 - z0);
}
export function setAnimalMode(a, mode) {
  if (a.mode === mode) return;
  a.mode = mode;
  const on = mode === 'walk' ? a.walkAct : a.idleAct;
  const off = mode === 'walk' ? a.idleAct : a.walkAct;
  if (off) { off.fadeOut(0.25); }
  if (on) { on.reset().fadeIn(0.25).play(); on.paused = false; }
}
export async function buildAnimals() {
  let ai = 0;
  // v13: ロード進捗 (動物 = 88〜97%)。総個体数を先に数える
  const animalsTotal = ANIMALS.reduce((s, sp) =>
    s + (sp.count || ((sp.path.includes('pigeon') || sp.path.includes('chick')) ? 3 : 2)), 0);
  let animalsDone = 0;
  for (const spec of ANIMALS) {
    const count = spec.count || ((spec.path.includes('pigeon') || spec.path.includes('chick')) ? 3 : 2);
    // v16: 種ごとに1回だけパースし、個体は cloneSkinned で複製する
    const gltf = await loadGltf(spec.path);
    smoothGltfTextures(gltf.scene); // v15.1 (項目6): 小さい動物の縮小表示対策 (主に異方性)
    for (let n = 0; n < count; n++, ai++) {
      animalsDone++; setLoadProgress(0.88 + 0.09 * animalsDone / Math.max(1, animalsTotal));
      const o = cloneSkinned(gltf.scene);
      const mixer = new THREE.AnimationMixer(o);
      const walkClip = gltf.animations.find(a => /walk/i.test(a.name)) || gltf.animations[0];
      const idleClip = gltf.animations.find(a => /idle/i.test(a.name));
      const walkAct = mixer.clipAction(walkClip); walkAct.play();
      mixer.update(0.15);
      // スキン付きモデルは静的寸法が当てにならないため、アニメを少し進めた
      // 状態で Box3 実測し、目標の体高へ正規化する
      o.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(o);
      const mh = Math.max(0.05, box.max.y - box.min.y);
      const scale = spec.h / mh;
      o.scale.setScalar(scale);
      o.traverse(m => { if (m.isMesh) m.castShadow = true; });
      scene.add(o);
      const a = {
        obj: o, mixer, walkAct, idleAct: idleClip ? mixer.clipAction(idleClip) : null,
        area: ANIMAL_AREAS[ANIMAL_AREA_ROT[ai % ANIMAL_AREA_ROT.length]], // v25: 巡回表でスタート付近にも振り分ける
        speed: spec.speed * (0.85 + hash2(ai, 3) * 0.4), angle: hash2(ai, 7) * 6.28,
        tx: 0, tz: 0, pauseT: 0, mode: 'walk', dead: false, swallowing: false,
        respawnT: 0, baseScale: scale, spec,
      };
      pickAnimalTarget(a);
      o.position.set(a.tx, 0, a.tz);
      pickAnimalTarget(a);
      animals.push(a);
      o.updateMatrixWorld(true);
      const abox = new THREE.Box3().setFromObject(o);
      a.edible = regEdible('animal', spec.size, 'prop', {
        type: 'animal', animal: a, pos: o.position,
        height: Math.max(0.1, abox.max.y - abox.min.y),
      });
    }
  }
}
export function respawnAnimal(a) {
  pickAnimalTarget(a);
  a.obj.position.set(a.tx, 0, a.tz);
  pickAnimalTarget(a);
  a.obj.visible = true;
  a.obj.quaternion.identity();
  a.obj.scale.setScalar(a.baseScale);
  a.dead = false; a.swallowing = false; a.pauseT = 0; a.mode = 'walk';
  if (a.walkAct) a.walkAct.paused = false;
  if (a.idleAct) a.idleAct.paused = false;
  if (a.edible) { a.edible.state = 'idle'; a.edible.t = 0; clearFallFlags(a.edible); } // v16 (F-中8)
}
export function updateAnimals(dt) {
  for (const a of animals) {
    if (a.dead) {
      if (a.respawnT > 0) { a.respawnT -= dt; if (a.respawnT <= 0) respawnAnimal(a); }
      continue;
    }
    if (a.swallowing) { a.mixer.update(dt); continue; } // 姿勢は吸い込み側が制御
    if (a.pauseT > 0) {
      a.pauseT -= dt;
      setAnimalMode(a, 'idle');
      a.mixer.update(dt);
      continue;
    }
    setAnimalMode(a, 'walk');
    const dx = a.tx - a.obj.position.x, dz = a.tz - a.obj.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.4) { a.pauseT = 1 + Math.random() * 3; pickAnimalTarget(a); continue; }
    const target = Math.atan2(dx, dz) - ANIMAL_PHI;
    let diff = target - a.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    a.angle += diff * Math.min(1, dt * 6);
    a.obj.rotation.y = a.angle;
    const step = Math.min(d, a.speed * dt);
    a.obj.position.x += Math.sin(a.angle + ANIMAL_PHI) * step;
    a.obj.position.z += Math.cos(a.angle + ANIMAL_PHI) * step;
    // v15.1 (項目4): 静止物へのめり込みを位置補正で解消し、障害物の
    // 芯に近いときは目標を選び直す (公園の遊具・バンドスタンド・
    // 花壇などを突き抜けて歩いていた)。動物同士も分離する
    const ar = (a.spec.size || 0.6) / 2;
    const push = avoidPush(a.obj.position.x, a.obj.position.z, ar + 0.04);
    const sep = separationPush(a, a.obj.position.x, a.obj.position.z, ar);
    a.obj.position.x += push.x + sep.x;
    a.obj.position.z += push.z + sep.z;
    if (Math.hypot(push.x, push.z) > 0.3) pickAnimalTarget(a);
    a.mixer.update(dt);
  }
}
window.__animalDebug = () => animals.map(a => ({
  sp: a.spec.path.split('/').pop(), x: +a.obj.position.x.toFixed(1), z: +a.obj.position.z.toFixed(1),
  rotY: +a.obj.rotation.y.toFixed(2), h: +a.edible.height.toFixed(2), dead: a.dead, mode: a.mode,
}));

/* ---------- player: the hole ---------- */
// 穴の直径: 初期 1.6m → 最大 26m（ビルが吸える大きさ）。
// 成長は「面積」ベース: 吸った物の (サイズ/2)^EAT_P × EAT_C を穴の面積に加算する。
// v4.3: 実機で「約50秒で1ブロックを飲む大きさまで育つのは急すぎる」との
// 指摘を受け、到達個数が従来の約2倍になるよう再調整した。係数の半減
// (1.65 → 0.82) だけでは、家・ビル級の増分が大きすぎて後半の到達個数が
// ほとんど後ろ倒しにならなかった（シード固定の貪欲計測で ビル 62→60）ため、
// 指数も 2.75 → 2.4 に下げて大きい物の増分を相対的に抑えた。
// 増分の目安（従来比）: 小物(0.7m) +0.037 (約2/5) / 車(2.2m) +0.58 (約1/4) /
// 家(6.8m) +8.7 (約2/11) / ビル(12.8m) +40 (約1/7)。
// シード固定の貪欲計測（従来 → 本調整）: 車 3→12 / 家 52→101 / ビル 62→227 / 最大 80→361。
// v16 (監査 D-低1): その後の調整で現在の EAT_C は 0.46 (下の実値が正)。
// v16.1 (ユーザーFB 2026-12-24): 最終サイズを控えめに拡大 26 → 29
// (+11.5%)。最大到達に必要な面積は 529 → 659 (+24.5%) だが、町の
// 吸い込み価値の総和は約 169,000 で到達可能性に余裕がある (実測)
