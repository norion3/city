// hole.js — 穴の状態・生成・X線リング・成長スケール
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { TILE } from './config.js?v=58';
import { HOLE_CUT, camDistSmooth, camera, scene } from './engine.js?v=58';
import { edibles } from './edibles.js?v=58';
import { BLOCKS } from './town-data.js?v=58';
import { PARK_BLOCKS, BIG_PARK_AREA } from './town-build.js?v=58';
import { simTime } from './traffic.js?v=58';
import { measureFootprint } from './fall.js?v=58';

export const HOLE_D0 = 1.6, HOLE_DMAX = 34, EAT_C = 0.30, EAT_P = 2.4;
// v26 (ユーザーFB 2026-12-28): 成長をもっとゆっくりにする
// (「穴が大きくなる楽しみがこのゲームの基本」)。EAT_C 0.46 → 0.30 で
// 全帯一律に約1.5倍の個数が必要になる (混合ダイエット近似で最大径
// 到達は約150個 → 約226個)。帯係数の階段 (fall.js の bandF) は不変
// v17 (FB項目6/8): 最大径 29 → 34。根拠は実測: 現行最大の建物
// megaTorre のフットプリント長辺 20.3m (高さ 118.8m)、区画ピッチ
// (道路中心間) 32m。34m は「最大建物の長辺以上」と「1区画ピッチ
// 超え」の両条件を満たす最小水準に余裕を持たせた値
/* ----- v56: スタート地点ランダム (ユーザー指示 2027-01-01) -----
 * 毎回のラウンド開始 (初回ロード・リスタート) ごとに、配分計画で
 * 確定した6か所のスタート候補から完全ランダムで1つ選ぶ (同じ場所が
 * 続いても構わない)。座標は v54 のスタート別実測で使った候補そのまま:
 * A 学校 (北西) / B 北東 (繁華街寄り) / C 西 / D 商店街 (東) /
 * E 大公園 (南西) / F 港予定地 (南東)。各点は開けた地面 (交差点・
 * 広場・校庭) の上で、近くに小さい飲み込める物がある場所に置いてある */
export const START_POINTS = [
  { name: 'A', x: -120, z: -104 }, // 学校 (北西)。校庭の土の上 (中心の
  // T字園路の上は園路タイルの下に穴が隠れるため外す。実測: クリア
  // ランス 6.36m、半径20m以内の小物 70 件)
  { name: 'B', x: 80, z: -80 },    // 北東 (繁華街寄り)。計画候補 (96,-80) は
  // 建物 bG の屋根の上になるため、西の交差点へずらす (実測: クリアランス
  // 4.66m、半径20m以内の小物 39 件、穴の表示も目視確認済み)
  { name: 'C', x: -128, z: 0 },    // 西
  { name: 'D', x: 96, z: 0 },      // 商店街 (東)
  { name: 'E', x: -104, z: 100 },  // 大公園 (南西)。敷地中心 (-112,112) は
  // バンドスタンド (あずまや) が占有し、園路の上は園路タイルの下に穴が
  // 隠れるため、池の脇の開けた地面に置く (実測: クリアランス 2.2m、
  // 半径20m以内の小物 144 件、穴の表示も目視確認済み)
  { name: 'F', x: 112, z: 112 },   // 港予定地 (南東)
];
export let currentStart = null;
export function pickStartPoint() {
  currentStart = START_POINTS[Math.floor(Math.random() * START_POINTS.length)];
  return currentStart;
}
const initialStart = pickStartPoint(); // 初回ロードのスポーン
export const holeState = {
  pos: new THREE.Vector3(initialStart.x, 0, initialStart.z),
  vel: new THREE.Vector3(),
  speed: 0,
  area: Math.PI * (HOLE_D0 / 2) * (HOLE_D0 / 2),
  eaten: 0,
  // 表示用の直径。論理直径 (area 由来) へ指数イージングで追従し、吸い込み
  // 完了のたびに直径が段階的に跳ねる見え方をなくす（判定は論理直径のまま）
  displayD: HOLE_D0,
};
Object.defineProperty(holeState, 'diameter', {
  get() { return 2 * Math.sqrt(this.area / Math.PI); },
});
window.__playerState = holeState; // 互換フック (pos / speed を参照する検証用)
window.__startDebug = () => currentStart && { name: currentStart.name, x: currentStart.x, z: currentStart.z }; // v56 検証用: 現在のスタート地点
export let holeGroup = null;
export let xrayGroup = null, xrayOpacity = 0, xrayOccluded = false; // v14 (項目7)
// v4.2: 穴の高さは地面種別に追従させる（監査 H3/M6）。道路・ブロックタイルの
// 上面は実測で y=0.16、公園ブロック内は小道・芝生で約 0.0。従来は層が道路上面と
// 同一平面 (rim y=0.16) で z-fighting し、影/アウトライン層は上面より下に埋没
// していた。層は地面 +0.03 / +0.045 に置き、場所による見た目の差をなくす。
// v33 項目3: 配置側 (edibles.js / traffic.js) が groundYAt を使うように
// なったことで、モジュール評価順によっては town-build.js の
// PARK_BLOCKS (const) が未初期化のうちに hole.js が評価される循環が
// 生じた (TDZ で起動不能になった実測)。PARK_AREAS は初回利用時に
// 遅延計算する形へ変え、評価順に依存しないようにする
export let PARK_AREAS = null;
function parkAreas() {
  if (!PARK_AREAS) PARK_AREAS = PARK_BLOCKS.map(([bc, br]) => {
    const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
    return { x0: tx0 * TILE - 5, x1: tx1 * TILE + 5, z0: tz0 * TILE - 5, z1: tz1 * TILE + 5 };
  }).concat([BIG_PARK_AREA]); // v45: 大公園 (2x2 ブロック + 内側道路を一括りで登録。地面高さの扱いを既存の公園と揃える)
  return PARK_AREAS;
}
// v7: 盛り土状に高い地面。遊園地プラットフォームは区画全体が一段高く、
// 従来の 0.16 扱いでは穴が台の下に潜って消えた (実機指摘)
// v9: parque-base の実測では上面は2段だった: 芝生ベース面 0.312 (全面) の
// 上に砂の園路・広場パターン 0.390 (内側) が乗る。単一の 0.39 登録では
// 芝生面で穴が浮き、縁またぎでは砂面が開口カットから漏れた (実測監査)。
// パターン面 (実測 bbox) を先に判定する2段登録にする
export const RAISED_AREAS = [
  { x0: 53.1, x1: 74.9, z0: -11.7, z1: 9.4, y: 0.39 },
  { x0: 52.3, x1: 75.7, z0: -11.7, z1: 11.7, y: 0.312 },
];
export function groundYAt(x, z) {
  for (const a of RAISED_AREAS) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return a.y;
  // v9: 公園は 0.0 登録だったが園路・安全マットの実上面は 0.06〜0.14 あり、
  // 穴が園路の上に沈んで見えた (実測監査)。公園の代表面を 0.08 に上げる
  return parkAreas().some(a => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) ? 0.08 : 0.16;
}
// 開口カットの高さゲート: 穴の円内に掛かる最も高い地面に合わせる。
// v7 までは「穴の現在高さ + 0.2」だけで、縁をまたいだ先の高い地面
// (遊園地の砂面 0.39 等) がカットされず穴に覆い被さった (実測で再現:
// 中心が道路 0.16 のときゲート 0.36 < 砂面 0.39)
export function holeCutYAt(x, z, r) {
  let m = groundYAt(x, z);
  const R = Math.max(r, 0.8) * 0.97;
  // v16 (監査 V-中2): リムのサンプルを 8 点から 16 点へ増やす。8 点では
  // 盛り土の角を踏み外し、カット面の高さが低く出る場合があった
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const v = groundYAt(x + Math.cos(a) * R, z + Math.sin(a) * R);
    if (v > m) m = v;
  }
  return m + 0.2;
}
export let holeGroundY = 0.16; // イージング後の穴グループの高さ
export let pitWall = null, pitBottom = null;
export function buildHole() {
  holeGroup = new THREE.Group();
  // v6: 黒ベタ円盤を廃止し、本家式の実開口+ピットに作り替えた (研究メモ参照)。
  // 地面側は patchGroundMaterial の円形 discard で開口を切り、穴の内側には
  // ピット (筒+底) を置く。物は開口を通ってピット内へ沈み、円の外では
  // 地面に隠れるため「円盤の上に乗っている」見え方にならない。
  // 縁リング (青) は開口の継ぎ目を隠すために残す
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 48),
    new THREE.MeshBasicMaterial({ color: 0x2e7cf6 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.045;
  // ピットの筒: 上端 r=0.96 (開口 0.97 の内側) → 下端 r=0.70 のテーパー。
  // v10: 上端色を明るいスレート (#46506a) に上げ、減衰を pow(t,1.15) に
  // 緩めた。v9 は上端 #1b212c + pow(t,0.55) で縁のすぐ下からほぼ真っ黒に
  // なり、沈み始めた物が「暗闇へ吸われて消える」見え方の一因だった。
  // 内壁の上部がグラデーションとして見えることで、物が「穴の中へ沈んで
  // いく」奥行きを知覚できるようにする (底は真っ黒のまま)
  // v12: 深さ表現の作り直し。実機で「すぐ黒くなって深さが感じられない」
  // と再指摘。本家の実プレイ録画では、物は穴の中でも元の明るさを保った
  // まま実距離を沈んでいき、深くなるにつれて小さく・暗くなって消える。
  // 浅いピット+底面での遮蔽+高さ比フェードではその過程が潰れていた。
  // 対策: ピットを深くし (applyHoleScale)、内壁は複数段の頂点色で
  // 「縁の明るい帯→緩やかな減衰→深部の黒」の長いグラデーションにする。
  // 下端半径も 0.70→0.78 に広げ、カメラから見える内壁の面積を増やす
  const wallGeo = new THREE.CylinderGeometry(0.96, 0.78, 1, 48, 6, true);
  wallGeo.translate(0, -0.5, 0);
  {
    const posA = wallGeo.attributes.position;
    const colors = [];
    const topC = new THREE.Color(0x05070a), botC = new THREE.Color(0x000000), tmpC = new THREE.Color();
    for (let i = 0; i < posA.count; i++) {
      const t = THREE.MathUtils.clamp(-posA.getY(i), 0, 1); // 0=上端, 1=下端
      tmpC.copy(topC).lerp(botC, Math.pow(t, 1.1));
      // v17 (FB項目12): ピットの「器」化。旧上端色 #5b6a8c は水色の
      // 浅いボウルに見え、沈む物が「地面に溶ける」絵になっていた。
      // 上端から黒基調にし、縁直下にだけ細いグラデーション帯を残して
      // 深さを読ませる (本家は真っ黒な開口、All in Hole は内壁+黒底)
      // v18: 内壁は完全な黒へ寄せる。上端色を #05070a まで落とし、
      // 減衰も速めて、内壁は実質「見えない黒」にする (本家準拠)
      colors.push(tmpC.r, tmpC.g, tmpC.b);
    }
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  pitWall = new THREE.Mesh(wallGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  pitBottom = new THREE.Mesh(new THREE.CircleGeometry(0.78, 48),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  pitBottom.rotation.x = -Math.PI / 2; pitBottom.position.y = -1;
  // コンタクトシャドウ: 穴の周囲の地面へ柔らかい落ち影を敷き、明るい芝生や
  // 歩道でも「貼った円盤」でなく「地面に開いた穴」に見せる。
  // v10: 影を開口の外側の環 (リング) だけに限定した。v9 は中心から
  // 0.46 の黒が開口の内側まで一様に掛かり、地面面を境に沈む物へ最大46%の
  // 黒が突然被さって「沈みながら見える」でなく「暗くなって消える」見え方
  // になっていた (実機指摘「落ちたものがすぐ暗く見えなくなる」の一因)。
  // 暗さの役割はピット内壁のグラデーションと物の深度フェードへ移した
  {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g2 = cv.getContext('2d');
    // 平面半幅 1.5 単位 = 128px。開口半径 1.0 単位 = 85px (stop 0.667)
    const grad = g2.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.60, 'rgba(0,0,0,0)');       // 開口内 (〜0.90R) は無色
    grad.addColorStop(0.707, 'rgba(0,0,0,0.38)');   // 縁の少し外 (1.06R) がピーク
    grad.addColorStop(1, 'rgba(0,0,0,0)');          // 1.5R で消える
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 256, 256);
    const shTex = new THREE.CanvasTexture(cv);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.02;
    contact.renderOrder = 2;
    holeGroup.add(contact);
  }
  holeGroup.add(rim, pitWall, pitBottom);
  // v14 (項目7): 遮蔽時のみ表示する X 線リング。建物の下をすり抜ける
  // 仕様は維持し (移動に衝突は入れない)、穴が建物に隠れたときだけ
  // 深度テストなしのリングを薄く重ねて位置を示す。通常時は透明
  xrayGroup = new THREE.Group();
  {
    const xrim = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x2e7cf6, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    xrim.rotation.x = -Math.PI / 2; xrim.position.y = 0.05; xrim.renderOrder = 998;
    const xdisc = new THREE.Mesh(new THREE.CircleGeometry(0.86, 48),
      new THREE.MeshBasicMaterial({ color: 0x2e7cf6, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    xdisc.rotation.x = -Math.PI / 2; xdisc.position.y = 0.04; xdisc.renderOrder = 997;
    xrayGroup.add(xrim, xdisc);
    xrayGroup.visible = false;
    scene.add(xrayGroup);
  }
  holeGroundY = groundYAt(holeState.pos.x, holeState.pos.z);
  holeGroup.position.set(holeState.pos.x, holeGroundY, holeState.pos.z);
  HOLE_CUT.center.value.set(holeState.pos.x, holeState.pos.z);
  HOLE_CUT.y.value = holeCutYAt(holeState.pos.x, holeState.pos.z, HOLE_D0 / 2);
  scene.add(holeGroup);
  window.__holeGroup = holeGroup;
  applyHoleScale();
}
// v14 (項目7): 穴の遮蔽判定。建物の下をすり抜ける仕様は維持し、
// 「見えなくなる」だけを X 線リングで解く。判定は (a) 穴中心が立って
// いる建物/住宅のフットプリント内、または (b) カメラ→穴中心の視線が
// 建物の OBB (実測フットプリント×高さ) を通る、のどちらか
export function segHitsBox(ox, oy, oz, dx, dy, dz, ex, ey, ez) {
  let t0 = 0, t1 = 1;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    let ta = (lo - o) / d, tb = (hi - o) / d;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    return t0 <= t1;
  };
  if (!slab(ox, dx, -ex, ex)) return false;
  if (!slab(oy, dy, 0, ey)) return false;
  if (!slab(oz, dz, -ez, ez)) return false;
  return t1 > 0.02 && t0 < 0.97;
}
export let xrayOccluder = null; // v14 検証用: 遮蔽と判定した建物
export let _occluders = null; // v16 (監査 P-中3): 遮蔽候補 (建物・住宅の obj) を事前に絞る
export function holeOccluded() {
  xrayOccluder = null;
  if (!_occluders) _occluders = edibles.filter(e => e.type === 'obj' && (e.kind === 'building' || e.kind === 'house') && e.height >= 1.5);
  const hx = holeState.pos.x, hz = holeState.pos.z;
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  const tx = hx - cx, ty = (holeGroundY + 0.3) - cy, tz = hz - cz;
  for (const e of _occluders) {
    if (e.type !== 'obj' || e.toppled) continue;
    if (e.state === 'gone' || e.state === 'swallowing' || e.state === 'toppling') continue;
    if ((e.kind !== 'building' && e.kind !== 'house') || e.height < 1.5) continue;
    const dx = hx - e.pos.x, dz = hz - e.pos.z;
    if (dx * dx + dz * dz > 4900 && Math.hypot(cx - e.pos.x, cz - e.pos.z) > 70) continue;
    if (e.fpEx === undefined) measureFootprint(e);
    const q = e.baseQuat;
    const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c; // ワールド→ローカル (R(-yaw))
    const ex = e.fpEx / 2, ez = e.fpEz / 2;
    if (Math.abs(lx) <= ex && Math.abs(lz) <= ez) { xrayOccluder = e.key + ':under'; return true; } // (a) 建物の真下
    const ox0 = cx - e.pos.x, oz0 = cz - e.pos.z;
    const ox = ox0 * c - oz0 * s, oz = ox0 * s + oz0 * c;
    const ddx = tx * c - tz * s, ddz = tx * s + tz * c;
    if (segHitsBox(ox, cy - (e.pos.y || 0), oz, ddx, ty, ddz, ex, e.height, ez)) { xrayOccluder = e.key + ':ray'; return true; } // (b) 視線遮蔽
  }
  return false;
}
export function updateXray(dt) {
  if (!xrayGroup) return;
  xrayOccluded = holeOccluded();
  xrayOpacity += ((xrayOccluded ? 1 : 0) - xrayOpacity) * Math.min(1, dt * 7);
  if (xrayOpacity < 0.02 && !xrayOccluded) { xrayGroup.visible = false; xrayOpacity = 0; return; }
  xrayGroup.visible = true;
  xrayGroup.position.set(holeDispPos.x, holeGroundY + 0.02, holeDispPos.z); // v34: 表示位置に統一
  const sc = holeState.displayD / 2;
  xrayGroup.scale.set(sc, 1, sc);
  xrayGroup.children[0].material.opacity = 0.6 * xrayOpacity;
  xrayGroup.children[1].material.opacity = 0.16 * xrayOpacity;
}
window.__xrayDebug = () => ({ occluded: xrayOccluded, opacity: +xrayOpacity.toFixed(2), occluder: xrayOccluder });
// v12: ピットの深さ。v11 までは D×0.55 (最大 8.5m) で、物が底面に
// 遮られて消えるのが早く「深さ」が読めなかった。係数を上げて深い縦穴に
// し、物の沈下距離もこの深さに連動させる (startSwallow。v35: 暗転は
// 沈下連動の全廃に伴い、この深さは明るさには使わない)
export function pitDepthFor(d) { return THREE.MathUtils.clamp(d * 0.85, 2.2, 15); } // v17: 器化に合わせ深さ上限を 13 → 15 (最大径 34 でも深さが頭打ちにならないように)
export function applyHoleScale() {
  // Y は拡縮しない（層の高さが直径で変わると、小さい穴が道路上面の下に
  // 埋もれて見えなくなるため）。拡縮には表示直径 (displayD) を使う
  if (holeGroup) holeGroup.scale.set(holeState.displayD / 2, 1, holeState.displayD / 2);
  // ピットの深さは穴の大きさに比例 (本家式)。開口カット半径も連動させる
  const depth = pitDepthFor(holeState.displayD);
  if (pitWall) { pitWall.scale.y = depth; pitBottom.position.y = -depth; }
  HOLE_CUT.radius.value = holeState.displayD / 2 * 0.97;
}
/* ---------- v34 項目4: 穴の表示位置の平滑化 (木のちらつき対策) ----------
 * 実機FB (2026-12-29): 家の庭の木が、穴の縁にかかっている間
 * ちらつく。原因は落下判定の振動ではなく、穴の微振動 (入力ノイズ
 * 由来の細かい往復) に合わせて X 線リングと開口の縁が樹冠の上を
 * 往復し、樹冠の見かけがフレームごとに変わること。
 * 対策: 描画に使う位置 (穴グループ・開口カット中心・X 線リング)
 * だけを指数平滑化した表示位置 holeDispPos に統一する。判定・物理・
 * カメラが使う論理位置 holeState.pos は一切変えない。
 * 時定数は速度連動: 止まっている時 (ちらつきが見える場面) は
 * 強く平滑化し (tau 0.085s)、速い時は追従を優先して遅れを
 * 最大約 0.2m に抑える (tau = 0.085 / (1 + speed/2.5))。
 * 1m 以上のジャンプ (テレポート・リセット) では即座に追随する */
export const holeDispPos = new THREE.Vector3(80, 0, 16);
let _dispInit = false;
export function updateHoleDisp(dt) {
  if (!_dispInit) { holeDispPos.copy(holeState.pos); _dispInit = true; return; }
  const dx = holeState.pos.x - holeDispPos.x, dz = holeState.pos.z - holeDispPos.z;
  if (dx * dx + dz * dz > 1.0) { holeDispPos.copy(holeState.pos); return; }
  const tau = 0.085 / (1 + (holeState.speed || 0) / 2.5);
  const k = 1 - Math.exp(-dt / tau);
  holeDispPos.x += dx * k;
  holeDispPos.z += dz * k;
}
// テスト用フック: 直径を直接設定 / growth 経由 (?growth= / __setGrowthT) の初期反映
window.__setHoleDiameter = (d) => {
  const dd = THREE.MathUtils.clamp(+d || HOLE_D0, HOLE_D0, HOLE_DMAX);
  holeState.area = Math.PI * (dd / 2) * (dd / 2);
  holeState.displayD = dd; // フック経由は即時反映（検証用）
  applyHoleScale();
};
window.__setGrowthT = (t) => {
  const tt = THREE.MathUtils.clamp(+t || 0, 0, 1);
  window.__setHoleDiameter(HOLE_D0 + tt * (HOLE_DMAX - HOLE_D0));
};
window.__setHolePos = (x, z) => { holeState.pos.set(x, 0, z); holeState.vel.set(0, 0, 0); };
window.__holeDebug = () => ({
  x: +holeState.pos.x.toFixed(1), z: +holeState.pos.z.toFixed(1),
  diameter: +holeState.diameter.toFixed(2), displayDiameter: +holeState.displayD.toFixed(2),
  eaten: holeState.eaten,
  camDist: +camDistSmooth.toFixed(1),
  simTime: +simTime.toFixed(1),
  edibles: edibles.length,
  byState: edibles.reduce((a, e) => (a[e.state] = (a[e.state] || 0) + 1, a), {}),
});
window.__ediblesDebug = () => edibles
  .filter(e => e.state === 'idle')
  .map(e => ({ key: e.key, size: +e.size.toFixed(1), len: +e.len.toFixed(1), height: +e.height.toFixed(1), x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1), kind: e.kind, type: e.type }));

/* ---------- sound: WebAudio (手続き合成) ---------- */
// v9: 実機フィードバックで効果音を追加。
// v14 (項目3): ユーザーの明示 (「吸い込まれるような音がいい」) により
// 方針転換し、短い吸い込みスイープを主体にした手続き合成へ移行した
// (掃除機的な長い吸気ノイズではなく、落下時間に合わせた下降スイープ)。
// CC0 サンプル (Kenney) は不使用になった (assets/audio/ は残置)。
// v11: 実機で「甲高すぎる」との指摘を受け全面作り直し。v10 の合成ゴクッは
// 主体 185〜560Hz に明るい倍音 (重心 1000〜1700Hz) を重ね、連続落下で
// 半音ずつ上がるラダーまであったため甲高くなった。Hole.io 系の複数
// タイトルで共通する落下音は「短く・低く・控えめ」なので、重心 ~100Hz の
// 実サンプル (Kenney Impact Sounds, CC0 — CREDITS 参照) へ切り替え、
// 種別ごとの playbackRate で大きさ感だけを付ける。ラダーは廃止し、
// ばらつきは ±2% のランダムデチューンのみ。サンプル未読込時は低域
// サインのフォールバックで代替する
// AudioContext はユーザー操作 (タッチ/ポインタ) を起点に開始する通常作法。
// 音量 UI は作らない (画面に文字を出さない方針)。例外は全て握り潰し、
// 音が出ない環境でもゲームは止めない

// 他モジュールからの書き込みを受けるためのセッター (ES Modules では import 先の let を直接代入できないため)
export function setHoleGroundY(v) { holeGroundY = v; }
