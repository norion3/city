// animals.js — 動物
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { hash2 } from './config.js?v=49';
import { scene } from './engine.js?v=49';
import { loadGltf, setLoadProgress } from './loader.js?v=49';
import { regEdible } from './edibles.js?v=49';
import { groundYAt } from './hole.js?v=49';
import { avoidPush, cloneSkinned, moverInterval, MOVER_SCALE, separationPush, smoothGltfTextures } from './walkers.js?v=49';
import { clearFallFlags } from './ui.js?v=49';

export const ANIMALS = [
  // v6: 賑わい追加で増員 (合計 19→30体)
  // v11: 増員 (合計 30→46体)。公園2か所への交互配置は従来どおり
  // v16: 増員 (46→66体) + 新種4種 (Gobkit CC0: ディンゴ/リス/ノウサギ/
  // ガチョウ)。種ごとに1回パース+clone 化したため増員してもパース
  // 回数は増えない。数は「余裕を持った」範囲に留める (2026-12-24 方針)
  // v41: 増員 (66→90体)。人の増員 (+60) と対で、配置は従来の住み分け
  // (ANIMAL_HOME) のまま種ごとの数を増やすだけ (特別な場所は作らない)。
  // 負荷は v40 検討で実測済み (歩行160+動物90 で最繁時 +13% 程度)
  // v45: 増員 (90→105体)。大公園 (南西) が新しい住み分け先になる分だけ
  // 公園系の種を増やし、既存の公園・広場の個体数が痩せないようにした
  { path: 'assets/animals/corgi.glb', h: 0.55, speed: 1.15, size: 0.8, count: 8 },
  { path: 'assets/animals/chihuahua.glb', h: 0.35, speed: 1.3, size: 0.55, count: 7 },
  { path: 'assets/animals/fox.glb', h: 0.6, speed: 1.5, size: 0.85, count: 8 },
  { path: 'assets/animals/duck.glb', h: 0.4, speed: 0.55, size: 0.5, count: 13 },
  { path: 'assets/animals/pigeon.glb', h: 0.3, speed: 0.7, size: 0.4, count: 19 },
  { path: 'assets/animals/chick.glb', h: 0.25, speed: 0.6, size: 0.35, count: 15 },
  // v6: Kenney Cube Pets (CC0、walk/idle アニメ付き)。猫は前回入れられなかった動物
  { path: 'assets/animals/cat.glb', h: 0.5, speed: 0.95, size: 0.55, count: 8 },
  { path: 'assets/animals/dog.glb', h: 0.62, speed: 1.1, size: 0.75, count: 7 },
  // v16 新種 (Gobkit、CC0、walk/idle アニメ付き)
  { path: 'assets/animals/dingo.glb', h: 0.62, speed: 1.6, size: 0.8, count: 3 },
  { path: 'assets/animals/squirrel.glb', h: 0.28, speed: 2.2, size: 0.3, count: 7 },
  { path: 'assets/animals/hare.glb', h: 0.45, speed: 2.0, size: 0.5, count: 4 },
  { path: 'assets/animals/goose.glb', h: 0.55, speed: 0.8, size: 0.55, count: 6 },
];
export const ANIMAL_PHI = 0; // Gobkit 動物の前方オフセット (検証で必要なら調整)
export const animals = [];
export const ANIMAL_AREAS = [ // [x0, z0, x1, z1] 初期配置と行動範囲 (自然な場所のみ)
  [-106, -10, -86, 10],  // 0: 公園1 (bc2, br5) の内側
  [-42, 54, -22, 74],    // 1: 公園2 (bc4, br7) の内側
  [60.5, -3, 67.5, 3],   // 2: 遊園地 (bc7, br5) 中央南の芝生 (盛り土台地の上)
  [-95, -11, -85, -1],   // 3: 公園1の池 (北東) の周囲 (ブロック東端 -84 の内側)
  [-30, 53, -21, 62],    // 4: 公園2の池 (北東) の周囲 (ブロック端の内側)
  [88, -8, 104, 8],      // 5: スタート東のマーケット広場 (bc8, br5)
  [-8, 56, 8, 72],       // 6: 住宅区画 (bc5, br7) の内側
  [120, -40, 136, -24],  // 7: 住宅区画 (bc9, br4) の内側
  [-134, 90, -90, 134],  // 8: v45 大公園 (南西) の内側 (v48: レイアウト中心移動に合わせ (-4,-4) 移動)
  [-104, 90, -90, 104],  // 9: v45 大公園の池 (北東) の周囲 (v48: 同上)
];
// v26 (ユーザーFB 2026-12-28): 初期配置は種類ごとの住み分けで
// 決める。「動物は道路に出てもよい。ただ、最初は自然な場所に
// いればよい」ため、移動への道路回避は入れず、目標点もエリア内
// のままにする。v25 の交差点中心エリア [71,7,89,25] は初期配置が
// 車道の真ん中になるため廃止し、スタート付近は遊園地の芝生 (2) と
// マーケット広場 (5) に置く形へ改めた
export const ANIMAL_HOME = { // 種 (ファイル名) -> ANIMAL_AREAS の添字
  'corgi.glb': [6, 7], 'chihuahua.glb': [6, 7], 'dog.glb': [6, 7], 'cat.glb': [6, 7], // 犬・猫は住宅付近
  'duck.glb': [3, 4, 9], 'goose.glb': [3, 4, 9],           // 水鳥は公園の池の周囲 (v45: 大公園の池 9 を追加)
  'pigeon.glb': [0, 1, 5, 8], 'chick.glb': [0, 1, 5, 8],   // ハト・ヒヨコは公園と広場 (v45: 大公園 8 を追加)
  'fox.glb': [0, 1, 2, 8], 'squirrel.glb': [0, 1, 2, 8],   // キツネ・リスは草地 (公園・遊園地・大公園)
  'hare.glb': [0, 1, 8], 'dingo.glb': [0, 1, 8],           // ノウサギ・ディンゴは公園の草地 (v45: 大公園 8 を追加)
};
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
      const scale = spec.h / mh * MOVER_SCALE; // v41: 見た目 +10% (目標体高も連動)
      o.scale.setScalar(scale);
      o.traverse(m => { if (m.isMesh) m.castShadow = true; });
      scene.add(o);
      // v26: 初期配置は種類ごとの住み分け (ANIMAL_HOME) で決め、
      // 種の中でエリアを巡回させる
      const home = ANIMAL_HOME[spec.path.split('/').pop()] || [0, 1];
      const a = {
        obj: o, mixer, walkAct, idleAct: idleClip ? mixer.clipAction(idleClip) : null,
        area: ANIMAL_AREAS[home[n % home.length]],
        speed: spec.speed * (0.85 + hash2(ai, 3) * 0.4), angle: hash2(ai, 7) * 6.28,
        tx: 0, tz: 0, pauseT: 0, mode: 'walk', dead: false, swallowing: false,
        respawnT: 0, baseScale: scale, spec,
      };
      // v26: 初期位置は静止物 (家など) の中を避けて選ぶ。住宅区画は
      // 家のタイルが多く、建物の中に置くと最初の押し出しで道路側へ
      // 弾き出されてしまうため、押し出し量が小さい候補を採用する
      // (移動中の押し出し自体は従来どおり)
      {
        let bx = 0, bz = 0, best = Infinity;
        for (let t = 0; t < 12; t++) {
          pickAnimalTarget(a);
          const p = avoidPush(a.tx, a.tz, (spec.size || 0.6) / 2 + 0.04);
          const m = Math.hypot(p.x, p.z);
          if (m < best) { best = m; bx = a.tx; bz = a.tz; }
          if (m <= 0.3) break;
        }
        a.tx = bx; a.tz = bz;
      }
      o.position.set(a.tx, groundYAt(a.tx, a.tz), a.tz); // v26: 地面の高さに立たせる (遊園地の台地など)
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
  a.obj.position.set(a.tx, groundYAt(a.tx, a.tz), a.tz);
  pickAnimalTarget(a);
  a.obj.visible = true;
  a.obj.quaternion.identity();
  a.obj.scale.setScalar(a.baseScale);
  a.dead = false; a.swallowing = false; a.pauseT = 0; a.mode = 'walk'; a.animDebt = 0; // v39: 間引きの溜め分も戻す
  if (a.walkAct) a.walkAct.paused = false;
  if (a.idleAct) a.idleAct.paused = false;
  if (a.edible) { a.edible.state = 'idle'; a.edible.t = 0; clearFallFlags(a.edible); } // v16 (F-中8)
}
let animalStep = 0;
export function updateAnimals(dt) {
  animalStep++;
  for (let ai = 0; ai < animals.length; ai++) {
    const a = animals[ai];
    if (a.dead) {
      if (a.respawnT > 0) { a.respawnT -= dt; if (a.respawnT <= 0) respawnAnimal(a); }
      continue;
    }
    if (a.swallowing) { a.mixer.update(dt); continue; } // 姿勢は吸い込み側が制御
    // v39 (性能監査 項目1): ミキサー更新だけを歩行者と同じ距離帯
    // (moverInterval) で間引く (溜めた経過時間ぶんで進めるので
    // 再生速度は不変)。回避+分離は間引かない: 動物の回避は歩行者
    // のような減衰オフセット方式ではなく位置への即時補正のため、
    // 間引くと補正までの間に静止物へめり込みが残る (実測: 動物 vs
    // 静止物の最大めり込みが v38 の 0.24〜0.40m から 0.85〜0.97m
    // へ悪化した。速い個体ほど深くなる)。公園は静止物が少なく
    // 回避 1 回の単価が低いので、毎ステップでも節約効果は保てる
    a.animDebt = (a.animDebt || 0) + dt;
    const iv = moverInterval(a.obj.position.x, a.obj.position.z);
    const myTurn = iv === 1 || ((animalStep + ai) % iv) === 0;
    if (a.pauseT > 0) {
      a.pauseT -= dt;
      setAnimalMode(a, 'idle');
      if (myTurn) { a.mixer.update(a.animDebt); a.animDebt = 0; }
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
    // v39: この補正は従来どおり毎ステップ (上記のとおり間引くと
    // めり込みが残るため)。間引くのはミキサー更新のみ
    {
      const ar = (a.spec.size || 0.6) / 2;
      const push = avoidPush(a.obj.position.x, a.obj.position.z, ar + 0.04);
      const sep = separationPush(a, a.obj.position.x, a.obj.position.z, ar);
      a.obj.position.x += push.x + sep.x;
      a.obj.position.z += push.z + sep.z;
      if (Math.hypot(push.x, push.z) > 0.3) pickAnimalTarget(a);
    }
    if (myTurn) { a.mixer.update(a.animDebt); a.animDebt = 0; }
    // v26: 高さは地形に追従させる (台地や公園の段差で浮いたり
    // 埋まったりしないため)。道路への進出は妨げない
    a.obj.position.y = groundYAt(a.obj.position.x, a.obj.position.z);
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
// v16 (監査 D-低1): その後の調整で EAT_C は 0.46 になった。
// v26 (ユーザーFB): 成長をさらにゆっくりにし、EAT_C は 0.30 (hole.js の実値が正)。
// v16.1 (ユーザーFB 2026-12-24): 最終サイズを控えめに拡大 26 → 29
// (+11.5%)。最大到達に必要な面積は 529 → 659 (+24.5%) だが、町の
// 吸い込み価値の総和は約 169,000 で到達可能性に余裕がある (実測)
