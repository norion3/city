// walkers.js — 歩行者と回避/分離グリッド
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { TILE } from './config.js?v=58';
import { renderer, scene } from './engine.js?v=58';
import { loadGltf, setLoadProgress } from './loader.js?v=58';
import { edibles, regEdible } from './edibles.js?v=58';
import { holeState } from './hole.js?v=58'; // v39 項目2: 間引きの距離判定 (循環 import だが使用は実行時のみ)
import { BLOCKS } from './town-data.js?v=58';
import { animals } from './animals.js?v=58';
import { _obbDepth, _staticOBB } from './fall.js?v=58';
import { clearFallFlags } from './ui.js?v=58';

export const PEOPLE = [
  { path: 'assets/people/man-blue.glb', clip: 'andar', phi: 0, scale: 0.96 },
  { path: 'assets/people/man-red.glb', clip: 'andar', phi: 0, scale: 0.98 },
  { path: 'assets/people/woman-pink.glb', clip: 'andar', phi: 0, scale: 1.04 },
  { path: 'assets/people/woman-purple.glb', clip: 'andar', phi: 0, scale: 1.0 },
  { path: 'assets/people/oldman-hat.glb', clip: 'andar', phi: Math.PI, scale: 1.0 },
  { path: 'assets/people/worker.glb', clip: 'andar', phi: Math.PI, scale: 1.0 },
  { path: 'assets/people/kid.glb', clip: 'Walk', phi: Math.PI / 2, scale: 0.82 },
  // v5: 未使用在庫の Kayque キャラクター (CC0) を追加し歩行者の種類を増やす。
  // 同一リグのため歩行クリップは 'andar'、前方オフセットは既存 Kayque と同じ phi=0
  { path: 'assets/people/kq-suit.glb', clip: 'andar', phi: 0, scale: 0.99 },
  { path: 'assets/people/kq-woman-pink.glb', clip: 'andar', phi: 0, scale: 1.05 },
  { path: 'assets/people/kq-woman-purple.glb', clip: 'andar', phi: 0, scale: 1.02 },
  { path: 'assets/people/kq-oldwoman.glb', clip: 'andar', phi: 0, scale: 1.08 },
  { path: 'assets/people/kq-beard.glb', clip: 'andar', phi: 0, scale: 0.93 },
  { path: 'assets/people/kq-worker.glb', clip: 'andar', phi: 0, scale: 1.0 },
  // v16: 種ごとに1回パース+clone 化したため、種類の追加が安くなった。
  // 未使用在庫の Kayque crowd (CC0) から marshal を追加。なお pink2 /
  // suit2 / scarf と名付けた在庫は既存の woman-pink / suit / oldwoman と
  // バイト単位で同一だったため採用しない (重複アセットを持たない)
  { path: 'assets/people/kq-marshal.glb', clip: 'andar', phi: 0, scale: 1.0 },
];
export const walkers = [];
/* ---------- v41: 人・動物の見た目スケール +10% ----------
 * ユーザーFB (2026-12-31): 「少しぐらい人間や動物のサイズ大きく
 * してみやすく」。見た目スケールのみを 1.1 倍にし、e.size (穴の
 * 成長量) は据え置く。落下判定のフットプリントはモデルから実測
 * されるため連動して 1.1 倍になるが、v40 検討の実測で最小穴
 * (D1.6) でも即時吸い込みが従来と同一 (人 0.4s / 動物 0.3〜0.4s)
 * だった。帯判定に触れ始めるのは理論上 +90% 級からで、+10% は
 * 十分内側。動物側 (animals.js) もこの定数を共用する */
export const MOVER_SCALE = 1.1;
/* ---------- v39 (性能監査 項目1): 回避・ミキサーの距離帯間引き ----------
 * 監査で歩行者・動物の回避計算 (avoidPush) が JS self-time の約4割で
 * 単一最大だった。全個体が画面内・穴の近くか無関係に毎ステップ計算
 * していたため、穴 (≒カメラ) から遠い個体は計算間隔を空ける。移動
 * そのもの (経路の進行・描画位置・向き) は毎ステップ続けるので、
 * 遠方の個体が止まって見えることはない。再計算のときは溜めた経過
 * 時間ぶんの dt で減衰・再生するため、追従速度も再生速度も変わら
 * ない。穴の縁＋15m 以内は落下開始直前の可能性があるため常に対象外
 * (毎ステップ) とし、落下中の個体も呼び出し側で対象外にする */
export function moverInterval(x, z) {
  const hd = Math.hypot(x - holeState.pos.x, z - holeState.pos.z);
  if (hd <= holeState.displayD / 2 + 15) return 1;
  if (hd <= 75) return 2;
  return 4;
}
let moverStep = 0;
export function blockRing(bc, br) {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  const x0 = Math.max(tx0 * TILE - 4.7, -173), x1 = Math.min(tx1 * TILE + 4.7, 173);
  const z0 = Math.max(tz0 * TILE - 4.7, -173), z1 = Math.min(tz1 * TILE + 4.7, 173);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}
// v15.1 (項目6): 移動体 (人・動物) のテクスチャも自転車と同じ条件
// (NEAREST 系サンプラ + 細い部品/小さい体) のため、線形フィルタ +
// 異方性へ切り替える。テクスチャはキャッシュ共有なので冪等
export function smoothGltfTextures(root) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const seen = new Set();
  root.traverse(n => {
    if (!n.isMesh) return;
    (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => {
      if (m && m.map && !seen.has(m.map)) {
        seen.add(m.map);
        m.map.magFilter = THREE.LinearFilter;
        m.map.minFilter = THREE.LinearMipmapLinearFilter;
        m.map.anisotropy = maxAniso;
        m.map.needsUpdate = true;
      }
    });
  });
}
/* ---------- v16: スキン付きモデルの clone (種ごとに1回パース) ----------
 * 従来は歩行者・動物の個体ごとに GLB をパースし直しており (歩行者64回
 * +動物46回)、パース回数がロード時間の主因の1つだった (監査 L-高1)。
 * 種ごとに1回だけパースし、個体はこの clone で複製する。ジオメトリと
 * マテリアルは共有し、骨 (Skeleton) だけ個体ごとに作り直すことで、
 * 個体ごとに独立したアニメーション再生ができる */
export function cloneSkinned(source) {
  const clone = source.clone(true);
  const srcNodes = [], clnNodes = [];
  source.traverse(o => srcNodes.push(o));
  clone.traverse(o => clnNodes.push(o));
  const nodeMap = new Map();
  srcNodes.forEach((n, i) => nodeMap.set(n, clnNodes[i]));
  const srcSM = srcNodes.filter(o => o.isSkinnedMesh);
  const clnSM = clnNodes.filter(o => o.isSkinnedMesh);
  for (let i = 0; i < srcSM.length && i < clnSM.length; i++) {
    const src = srcSM[i], sm = clnSM[i];
    if (!src.skeleton) continue;
    const bones = src.skeleton.bones.map(b => nodeMap.get(b) || b);
    sm.skeleton = new THREE.Skeleton(bones, src.skeleton.boneInverses);
    sm.bindMatrix.copy(src.bindMatrix);
    sm.bindMatrixInverse.copy(src.bindMatrixInverse);
  }
  return clone;
}
export async function buildWalkers() {
  // [personIdx, corners, dir(1=cw order / -1=reverse), speed, phase, run?]
  // v41: 6 番目の要素が 1 のジョブは走行 (ランナー、12 体)
  const jobs = [
    [0, blockRing(5, 5), 1, 1.35, 0.0],    // downtown
    [1, blockRing(4, 4), -1, 1.5, 0.3],    // downtown
    [2, blockRing(2, 5), 1, 1.3, 0.5],     // around park 1
    [7, blockRing(7, 4), -1, 1.45, 0.1],   // shopping
    [4, blockRing(6, 1), 1, 0.95, 0.6],    // shopping north
    [8, blockRing(8, 5), -1, 1.6, 0.2, 1],    // market
    [6, [[-106.2, -10.2], [-85.8, -10.2], [-85.8, 10.2], [-106.2, 10.2]], 1, 1.7, 0.0], // park 1 inner loop
    [1, blockRing(3, 7), -1, 1.4, 0.45],   // residential SW
    [5, blockRing(1, 2), 1, 1.5, 0.7],     // residential NW
    [9, blockRing(9, 3), -1, 1.35, 0.15],  // east edge
    [0, blockRing(4, 7), 1, 1.25, 0.35],   // around park 2
    [6, [[-42.2, 53.8], [-21.8, 53.8], [-21.8, 74.2], [-42.2, 74.2]], -1, 1.55, 0.2], // park 2 inner loop (kid)
    [10, blockRing(7, 6), 1, 1.45, 0.55],  // market south
    [4, blockRing(3, 3), -1, 1.3, 0.8],    // commercial NW
    [11, blockRing(8, 8), 1, 1.5, 0.25],   // industrial edge
    [1, blockRing(5, 8), -1, 1.4, 0.65],   // south central
    [12, blockRing(1, 6), 1, 1.35, 0.9],   // residential W
    [0, blockRing(6, 3), -1, 1.5, 0.05],   // downtown fringe
    // v6: 賑わい追加 (18→38体)。既存ルートと重ならない区画・位相で増員
    [3, blockRing(6, 6), 1, 1.4, 0.15],    // market east
    [5, blockRing(2, 2), -1, 1.45, 0.5],   // NW residential
    [9, blockRing(8, 2), 1, 1.3, 0.75, 1],    // NE commercial
    [2, blockRing(3, 5), -1, 1.5, 0.05],   // park 1 south
    [11, blockRing(7, 7), 1, 1.35, 0.4],   // SE shopping
    [7, blockRing(1, 4), -1, 1.55, 0.6],   // W commercial
    [4, blockRing(9, 6), 1, 1.25, 0.3],    // E market
    [10, blockRing(4, 2), -1, 1.4, 0.85],  // N downtown fringe
    [6, blockRing(6, 8), 1, 1.5, 0.2],     // S industrial edge
    [1, blockRing(2, 7), -1, 1.35, 0.55],  // park 2 west
    [8, blockRing(8, 4), 1, 1.45, 0.1, 1],    // E downtown
    [12, blockRing(5, 2), -1, 1.3, 0.45],  // N central
    [3, blockRing(7, 2), 1, 1.5, 0.7],     // NE
    [5, blockRing(3, 8), -1, 1.4, 0.25],   // S residential
    [9, blockRing(9, 8), 1, 1.35, 0.9],    // SE corner
    [0, [[-136, 88], [-88, 88], [-88, 136], [-136, 136]], -1, 1.45, 0.35],  // v45: 大公園の外周園路ループ (旧: SW corner リング)。v48: 公園レイアウトの中心移動 (-108,116)->(-112,112) に合わせ (-4,-4) 移動
    [7, blockRing(4, 5), 1, 1.3, 0.65, 1],    // park 1 east
    [11, blockRing(6, 5), -1, 1.5, 0.5],   // market west
    [2, blockRing(8, 6), 1, 1.4, 0.8],     // E market south
    [6, blockRing(5, 6), -1, 1.35, 0.28],  // center south
    // v11: 増員 (38→64体)。未使用の区画リングへ広く分布させ、賑わいの
    // 偏りをなくす。増量根拠と負荷計測は v11 レポート参照
    [3, blockRing(3, 1), 1, 1.4, 0.2],     // NW commercial
    [5, blockRing(4, 1), -1, 1.5, 0.55],   // N commercial
    [9, blockRing(7, 1), 1, 1.3, 0.8],     // NE commercial
    [11, blockRing(3, 2), -1, 1.45, 0.35], // NW commercial 2
    [7, blockRing(1, 3), 1, 1.35, 0.6],    // W commercial
    [12, blockRing(2, 3), -1, 1.5, 0.1],   // W commercial 2
    [4, blockRing(8, 3), 1, 1.25, 0.45],   // police block
    [10, blockRing(7, 3), -1, 1.4, 0.7],   // E commercial
    [2, blockRing(2, 4), 1, 1.55, 0.25],   // W residential/commercial
    [8, blockRing(3, 4), -1, 1.35, 0.5, 1],   // downtown W
    [0, blockRing(6, 4), 1, 1.45, 0.85],   // downtown E
    [6, blockRing(5, 3), -1, 1.3, 0.15],   // downtown N
    [1, blockRing(5, 4), 1, 1.5, 0.4],     // center
    [9, blockRing(4, 3), -1, 1.4, 0.65],   // downtown NW
    [7, blockRing(4, 6), 1, 1.35, 0.3],    // shopping S
    [3, blockRing(3, 6), -1, 1.45, 0.75],  // center W commercial
    [5, blockRing(2, 6), 1, 1.25, 0.05],   // W residential
    [11, blockRing(1, 5), -1, 1.4, 0.5],   // park 1 west residential
    [12, blockRing(1, 7), 1, 1.3, 0.2],    // SW residential
    [4, blockRing(6, 7), -1, 1.5, 0.6],    // S commercial
    [10, blockRing(5, 7), 1, 1.35, 0.85, 1],  // S residential
    [2, blockRing(9, 4), -1, 1.45, 0.35],  // E residential
    [8, blockRing(9, 2), 1, 1.25, 0.7],    // NE residential
    [0, blockRing(8, 1), -1, 1.4, 0.15],   // NE edge residential
    [6, blockRing(3, 9), 1, 1.5, 0.45],    // S commercial edge
    [1, blockRing(6, 9), -1, 1.35, 0.9],   // S commercial edge 2
    // v16: 増員 (64→100体)。拡張した外周リングの区画へ歩行を広げ、
    // 新種 (index 13〜16) も混ぜる。静止ポーズは入れず全員が歩行
    [8, blockRing(1, 0), 1, 1.4, 0.1, 1],    // N edge commercial
    [7, blockRing(3, 0), -1, 1.3, 0.5],   // N edge
    [10, blockRing(7, 0), 1, 1.45, 0.3],   // N edge east
    [13, blockRing(9, 1), -1, 1.35, 0.7],  // NE outer residential
    [8, blockRing(10, 2), 1, 1.5, 0.2, 1],   // E edge
    [2, blockRing(10, 3), -1, 1.3, 0.6],   // E edge 2
    [7, blockRing(10, 7), 1, 1.4, 0.4],   // E industrial edge
    // v57: 旧 SE outer (blockRing(10,9)) は港大区画の敷地を横切る
    // (東辺は水際の外周・北東ヤード内を通る) ため、港のヤード内
    // レーンを巡回する作業員のループへ付け替える (下の v57 追加分)
    [5, [[142, 121], [146, 121], [146, 167], [142, 167]], 1, 1.35, 0.85], // v57: 港の縦レーン巡回 (作業員)
    [10, blockRing(8, 10), 1, 1.45, 0.15], // S edge industrial
    [13, blockRing(6, 10), -1, 1.3, 0.55, 1], // S edge
    [0, blockRing(2, 10), 1, 1.5, 0.35],   // S edge west
    [8, blockRing(0, 9), -1, 1.35, 0.75], // SW outer
    [3, blockRing(0, 7), 1, 1.4, 0.25],    // W outer
    [7, blockRing(0, 4), -1, 1.3, 0.6, 1],   // W outer 2
    [10, blockRing(0, 2), 1, 1.45, 0.45],  // NW outer
    [13, [[-126, 102], [-106, 102], [-106, 126], [-126, 126]], -1, 1.35, 0.9],  // v45: 大公園の内側ループ (旧: SW residential outer リング。池と遊具を避けた矩形)
    [7, blockRing(9, 5), 1, 1.5, 0.05],    // E market outer
    [8, blockRing(5, 0), -1, 1.4, 0.65],  // N solo tower south
    [9, blockRing(4, 1), 1, 1.3, 0.2],     // N downtown fringe 2
    [7, blockRing(6, 9), -1, 1.45, 0.5],  // S commercial 3
    [10, blockRing(3, 9), 1, 1.35, 0.3],   // S residential outer
    [13, blockRing(9, 8), -1, 1.5, 0.7],   // SE industrial outer
    [1, blockRing(8, 6), 1, 1.4, 0.12],    // market SE outer
    [8, blockRing(2, 2), -1, 1.3, 0.48],  // NW commercial 3
    [4, blockRing(8, 8), 1, 1.35, 0.22],   // SE
    [10, blockRing(1, 5), -1, 1.45, 0.58, 1], // park 1 west outer
    [13, blockRing(5, 6), 1, 1.3, 0.33],   // cinema block
    [6, blockRing(3, 7), -1, 1.55, 0.18],  // school block
    [8, blockRing(7, 3), 1, 1.4, 0.77],   // police block 2
    [2, blockRing(4, 5), -1, 1.5, 0.42],   // center 2
    [7, blockRing(6, 4), 1, 1.35, 0.62],  // downtown S 2
    [10, blockRing(5, 3), -1, 1.3, 0.27],  // downtown N 2
    [13, blockRing(4, 4), 1, 1.45, 0.52, 1],  // downtown center 2
    [8, blockRing(7, 6), -1, 1.4, 0.88],   // market S 2
    [8, blockRing(2, 6), 1, 1.35, 0.06],  // hospital block
    [10, blockRing(9, 4), -1, 1.5, 0.38],  // E residential outer
    // v41: 増員 (100→160体)。ユーザーの「マップの広さに比べて人が
    // 少ない」を受け、均一散布でなく人がいて自然な場所 (マーケット・
    // 公園・繁華街・スポーン周辺) に寄せて配置する。負荷は v40 検討で
    // 実測済み (歩行160+動物90 で最繁時ステップ +13% 程度、v39 の
    // 間引きで空いた余裕の範囲内)。既存リングの位相違いが中心
    // --- マーケット+スポーン周辺 (+16) ---
    [9, blockRing(8, 5), 1, 1.35, 0.35],   // market 2
    [12, blockRing(8, 5), -1, 1.5, 0.62],  // market 3
    [7, blockRing(8, 5), 1, 1.3, 0.85],    // market 4
    [11, blockRing(8, 4), -1, 1.4, 0.3],   // market N
    [13, blockRing(8, 4), 1, 1.35, 0.7],   // market N 2
    [8, blockRing(7, 6), -1, 1.45, 0.45],  // market S
    [10, blockRing(7, 6), 1, 1.3, 0.8],    // market S 2
    [9, blockRing(7, 4), 1, 1.4, 0.55],    // shopping
    [12, blockRing(7, 4), -1, 1.35, 0.15], // shopping 2
    [8, blockRing(7, 5), 1, 1.5, 0.25],    // spawn block (S)
    [13, blockRing(7, 5), -1, 1.3, 0.6],   // spawn block 2
    [11, blockRing(5, 5), -1, 1.4, 0.55],  // center
    [3, blockRing(5, 5), 1, 1.3, 0.8],     // center 2
    [9, blockRing(9, 4), -1, 1.35, 0.6],   // E of market
    [2, blockRing(9, 4), 1, 1.5, 0.15],    // E of market 2
    [1, blockRing(6, 6), -1, 1.4, 0.4],    // market east
    // --- 公園1 (+12) ---
    [3, [[-106.2, -10.2], [-85.8, -10.2], [-85.8, 10.2], [-106.2, 10.2]], -1, 1.3, 0.35], // park 1 inner loop 2
    [10, [[-106.2, -10.2], [-85.8, -10.2], [-85.8, 10.2], [-106.2, 10.2]], 1, 1.45, 0.7], // park 1 inner loop 3
    [6, [[-106.2, -10.2], [-85.8, -10.2], [-85.8, 10.2], [-106.2, 10.2]], -1, 1.6, 0.55], // park 1 inner loop (kid) 2
    [5, blockRing(2, 5), -1, 1.4, 0.3],    // park 1 ring 2
    [12, blockRing(2, 5), 1, 1.35, 0.75],  // park 1 ring 3
    [8, blockRing(2, 5), -1, 1.5, 0.1],    // park 1 ring 4
    [9, blockRing(3, 5), 1, 1.3, 0.55],    // park 1 south 2
    [4, blockRing(3, 5), -1, 1.45, 0.8],   // park 1 south 3
    [13, blockRing(1, 5), 1, 1.4, 0.2],    // park 1 west 2
    [7, blockRing(1, 5), -1, 1.3, 0.85],   // park 1 west 3
    [11, blockRing(4, 5), -1, 1.5, 0.35],  // park 1 east 2
    [0, blockRing(4, 5), 1, 1.35, 0.9],    // park 1 east 3
    // --- 公園2 (+8) ---
    [8, [[-42.2, 53.8], [-21.8, 53.8], [-21.8, 74.2], [-42.2, 74.2]], 1, 1.4, 0.5], // park 2 inner loop 2
    [6, [[-42.2, 53.8], [-21.8, 53.8], [-21.8, 74.2], [-42.2, 74.2]], -1, 1.5, 0.8], // park 2 inner loop (kid) 2
    [3, blockRing(4, 7), 1, 1.3, 0.6],     // park 2 ring 2
    [12, blockRing(4, 7), -1, 1.45, 0.15], // park 2 ring 3
    [5, blockRing(2, 7), 1, 1.35, 0.45],   // park 2 west 2
    [9, blockRing(2, 7), -1, 1.5, 0.7],    // park 2 west 3
    [10, blockRing(5, 7), -1, 1.4, 0.3],   // S residential 2
    [2, blockRing(5, 7), 1, 1.3, 0.65],    // S residential 3
    // --- ダウンタウン繁華街 (+16) ---
    [9, blockRing(5, 4), -1, 1.4, 0.15],   // center T
    [12, blockRing(5, 4), 1, 1.35, 0.7],   // center T 2
    [8, blockRing(4, 4), -1, 1.35, 0.8],   // downtown center 3
    [11, blockRing(4, 4), 1, 1.4, 0.05],   // downtown center 4
    [13, blockRing(6, 4), -1, 1.3, 0.45],  // downtown E 2
    [7, blockRing(6, 4), 1, 1.5, 0.2],     // downtown E 3
    [10, blockRing(3, 4), 1, 1.45, 0.75],  // downtown W 2
    [9, blockRing(3, 4), -1, 1.3, 0.1],    // downtown W 3
    [12, blockRing(5, 3), 1, 1.4, 0.55],   // downtown N 3
    [8, blockRing(5, 3), -1, 1.5, 0.85],   // downtown N 4
    [3, blockRing(4, 3), 1, 1.35, 0.3],    // downtown NW 2
    [13, blockRing(5, 2), -1, 1.45, 0.6],  // N central T
    [11, blockRing(6, 5), 1, 1.3, 0.15],   // downtown S fringe
    [2, blockRing(6, 5), -1, 1.45, 0.75],  // downtown S fringe 2
    [4, blockRing(4, 6), -1, 1.35, 0.5],   // shopping S 2
    [6, blockRing(5, 6), 1, 1.55, 0.45],   // center south (kid)
    // --- その他商業 (+8) ---
    [13, blockRing(1, 4), 1, 1.4, 0.3],    // W commercial 2
    [5, blockRing(1, 4), -1, 1.3, 0.75],   // W commercial 3
    [9, blockRing(3, 6), 1, 1.45, 0.2],    // center W commercial 2
    [12, blockRing(3, 6), -1, 1.35, 0.6],  // center W commercial 3
    [8, blockRing(4, 6), 1, 1.5, 0.85],    // shopping S 3
    [10, blockRing(2, 6), -1, 1.4, 0.35],  // W residential 2
    [7, blockRing(6, 6), 1, 1.3, 0.55],    // market east 2
    [1, blockRing(6, 6), -1, 1.5, 0.9],    // market east 3
    // v44: 商店街・市場大区画の賑わい追加。対象4ブロックの既存リングに
    // 位相違いで増員する (ストリート内は STAND_SPOTS の立ち止まる人が担う)
    [9, blockRing(7, 4), 1, 1.4, 0.42],    // shopping street NW
    [12, blockRing(8, 4), -1, 1.35, 0.18], // market N 3
    [3, blockRing(7, 5), 1, 1.45, 0.66],   // amusement S
    [13, blockRing(8, 5), -1, 1.3, 0.88],  // market plaza 2
    // v45: 大公園大区画の賑わい追加 (+6)。外周園路・十字園路・遊具
    // 広場の周りのループで、池と遊具のフットプリントを避けた矩形に
    // してある (既存の公園内ループと同じ流儀)
    [3, [[-136, 88], [-88, 88], [-88, 136], [-136, 136]], 1, 1.3, 0.55],   // big park perimeter 2
    [10, [[-136, 88], [-88, 88], [-88, 136], [-136, 136]], -1, 1.45, 0.12], // big park perimeter 3
    [9, [[-136, 110], [-88, 110], [-88, 114], [-136, 114]], 1, 1.35, 0.7],  // big park cross path E-W
    [12, [[-114, 88], [-110, 88], [-110, 136], [-114, 136]], -1, 1.4, 0.3], // big park cross path N-S
    [6, [[-134, 89], [-105, 89], [-105, 105], [-134, 105]], 1, 1.55, 0.45], // big park playground loop (kid)
    [5, [[-126, 102], [-106, 102], [-106, 126], [-126, 126]], -1, 1.5, 0.8], // big park inner loop 2
    // v46: 学校大区画の賑わい追加 (+7)。改訂配分案の設計条件として、
    // 通学路の人を置いて北西スタート A (-112,-112) の人の薄さ
    // (v45 時点で r40m=3人) を補う。敷地の外周ループと校庭ループ、
    // 周囲ブロックの通学路リングで構成する
    [3, [[-137.5, -137.5], [-86.5, -137.5], [-86.5, -86.5], [-137.5, -86.5]], 1, 1.35, 0.2],  // school perimeter
    [9, [[-137.5, -137.5], [-86.5, -137.5], [-86.5, -86.5], [-137.5, -86.5]], -1, 1.45, 0.65], // school perimeter 2
    [7, [[-129, -121], [-92, -121], [-92, -89], [-129, -89]], 1, 1.4, 0.45],   // schoolyard loop
    [6, [[-129, -121], [-92, -121], [-92, -89], [-129, -89]], -1, 1.55, 0.05], // schoolyard loop (kid)
    [5, blockRing(1, 1), 1, 1.5, 0.35],    // school route NW (校舎ブロックの通学路)
    [11, blockRing(2, 1), -1, 1.4, 0.6],   // school route N (体育館ブロックの通学路)
    [12, blockRing(1, 2), -1, 1.35, 0.15], // school route W 2
    // v50: 駅前ロータリー大区画の賑わい追加 (+5)。円形広場を囲む
    // ループ (北辺は駅舎・両翼の前面テラス沿い) と、駅舎〜バス停を
    // 結ぶ南北シャトル、東西の放射路シャトル。シャトルのレーンは
    // 噴水の回避半径 (約1.9m) を避けて ±2.2m に取る
    [2, [[-29.5, 2.5], [-2.5, 2.5], [-2.5, 29.5], [-29.5, 29.5]], 1, 1.35, 0.15],   // station plaza ring
    [8, [[-29.5, 2.5], [-2.5, 2.5], [-2.5, 29.5], [-29.5, 29.5]], -1, 1.45, 0.55],  // station plaza ring 2
    [11, [[-29.5, 2.5], [-2.5, 2.5], [-2.5, 29.5], [-29.5, 29.5]], 1, 1.3, 0.8],    // station plaza ring 3
    [4, [[-18.2, 5.5], [-13.8, 5.5], [-13.8, 41], [-18.2, 41]], 1, 1.4, 0.3],       // station N-S shuttle (駅舎〜バス停)
    [6, [[-41, 13.8], [9, 13.8], [9, 18.2], [-41, 18.2]], -1, 1.5, 0.6],           // station E-W shuttle
    // v54: 学校 (スタートA) と北東 (スタートB) 周辺の薄さ対策で
    // 隣接ブロックのリングに歩行者を追加 (+4)
    [7, blockRing(1, 3), 1, 1.4, 0.3],     // school route S (学校の南の通り)
    [10, blockRing(2, 3), -1, 1.35, 0.6],  // school route S 2
    [4, blockRing(9, 2), 1, 1.4, 0.55],    // NE east
    [12, blockRing(8, 3), -1, 1.3, 0.2],   // NE south
    // v57: 港・倉庫大区画の賑わい追加 (+2)。閉鎖した内側十字路の
    // レーン (縦 x=144 / 横 z=144) を作業員が巡回する。縦レーンの
    // 1人は旧 SE outer からの付け替え (上の JOBS 内) で、ここでは
    // 縦レーンの逆回り1人と横レーン1人を足す。レーン幅に合わせた
    // 細い矩形ループで、倉庫・コンテナ・タンクのフットプリントは
    // avoidPush 側の回避に任せる (公園・学校の敷地内ループと同じ)
    [5, [[142, 121], [146, 121], [146, 167], [142, 167]], -1, 1.4, 0.45],  // port vertical lane 2 (作業員・逆回り)
    [12, [[125, 141.5], [167, 141.5], [167, 146], [125, 146]], -1, 1.3, 0.3], // port horizontal lane (作業員)
    // v58: スタート均等化の人追加。A は学校ループの位相違い増員、
    // B は交差点を囲む4ブロックのリング増員 (経路は既存と同一で
    // 建物・小物との重なりは生じない)
    [9, [[-129, -121], [-92, -121], [-92, -89], [-129, -89]], 1, 1.35, 0.7],   // schoolyard loop 3
    [4, [[-137.5, -137.5], [-86.5, -137.5], [-86.5, -86.5], [-137.5, -86.5]], 1, 1.5, 0.4], // school perimeter 3
    [6, [[-129, -121], [-92, -121], [-92, -89], [-129, -89]], 1, 1.6, 0.3],    // schoolyard loop (kid) 2
    [2, blockRing(8, 2), 1, 1.4, 0.35],    // NE north-east block
    [5, blockRing(7, 2), -1, 1.35, 0.7],   // NE north-west block
    [11, blockRing(7, 3), 1, 1.45, 0.15],  // NE south-west block
    [13, blockRing(8, 3), 1, 1.3, 0.55],   // NE south-east block 2
  ];
  // v16: 種ごとに1回だけパースし、個体は cloneSkinned で複製する
  const parsedPeople = new Map();
  for (const spec of PEOPLE) {
    const g = await loadGltf(spec.path);
    smoothGltfTextures(g.scene); // v15.1 (項目6): 人も NEAREST 系 (細い手足)
    parsedPeople.set(spec.path, g);
  }
  let walkersDone = 0; // v13: ロード進捗 (歩行者 = 78〜88%)
  for (const [pi, corners, dir, speed, phase, run] of jobs) {
    const spec = PEOPLE[pi];
    const gltf = parsedPeople.get(spec.path);
    walkersDone++; setLoadProgress(0.78 + 0.10 * walkersDone / jobs.length);
    const o = cloneSkinned(gltf.scene);
    o.scale.setScalar(spec.scale * MOVER_SCALE); // v41: 見た目 +10%
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; } });
    scene.add(o);
    const mixer = new THREE.AnimationMixer(o);
    // v41: ランナーは走行クリップ (correr) を使う。correr を持たない
    // 種 (非 Kayque・kid) は従来の歩行のまま (フェイルセーフ)
    const useRun = !!run && gltf.animations.some(a => a.name === 'correr');
    const clip = useRun ? gltf.animations.find(a => a.name === 'correr')
      : (gltf.animations.find(a => a.name === spec.clip) || gltf.animations[0]);
    const action = mixer.clipAction(clip);
    action.play();
    const spd = useRun ? 2.9 + (walkersDone % 5) * 0.12 : speed; // v41: 走行速度 2.90〜3.38 m/s (歩行の約2倍)
    const pts = dir > 0 ? corners : [...corners].reverse();
    // perimeter + phase -> start segment/offset
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push({ a, b, len }); total += len;
    }
    let dist = phase * total, si = 0;
    while (dist > segs[si].len) { dist -= segs[si].len; si++; }
    const w = { obj: o, mixer, action, spec, segs, si, s: dist, speed: spd, angle: 0, dead: false, swallowing: false, respawnT: 0, baseScale: spec.scale * MOVER_SCALE, total, run: useRun };
    walkers.push(w);
    // 歩行者も吸い込み対象（吸われると歩道ループ上のランダム位置に補充される）
    o.updateMatrixWorld(true);
    const wbox = new THREE.Box3().setFromObject(o);
    w.edible = regEdible('walker', 0.7, 'prop', {
      type: 'walker', walker: w, pos: o.position,
      height: Math.max(0.1, wbox.max.y - wbox.min.y),
    });
  }
  // v39 項目3: 立ち止まる人。歩行者と同じ種・同じパース結果を使い、
  // 歩行でなく parado (立ち止まり。kid は Idle) を再生する個体を
  // 広場・公園の自然な場所へ置く
  for (const [pi, x, z, angle] of STAND_SPOTS) {
    const spec = PEOPLE[pi];
    const gltf = parsedPeople.get(spec.path);
    const o = cloneSkinned(gltf.scene);
    o.scale.setScalar(spec.scale * MOVER_SCALE); // v41: 見た目 +10%
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; } });
    o.position.set(x, 0, z);
    o.rotation.y = angle;
    scene.add(o);
    const mixer = new THREE.AnimationMixer(o);
    const idleClip = gltf.animations.find(a => a.name === 'parado' || a.name === 'Idle') || gltf.animations[0];
    const action = mixer.clipAction(idleClip);
    action.play();
    mixer.update(Math.random() * 2); // 位相をずらし、全員が同じ動きに見えないようにする
    const w = { obj: o, mixer, action, spec, angle, dead: false, swallowing: false, respawnT: 0, baseScale: spec.scale * MOVER_SCALE, stander: true, sx: x, sz: z, animDebt: 0 };
    standers.push(w);
    o.updateMatrixWorld(true);
    const sbox = new THREE.Box3().setFromObject(o);
    w.edible = regEdible('walker', 0.7, 'prop', {
      type: 'walker', walker: w, pos: o.position,
      height: Math.max(0.1, sbox.max.y - sbox.min.y),
    });
  }
}
// 吸われた歩行者の補充: 同じ歩道ループのランダム位置に再登場させる
export function respawnWalker(w) {
  if (w.stander) { respawnStander(w); return; } // v39 項目3: 立ち止まる人は定位置へ戻す
  let dist = Math.random() * w.total, si = 0;
  while (dist > w.segs[si].len) { dist -= w.segs[si].len; si++; }
  w.si = si; w.s = dist;
  w.obj.visible = true;
  w.obj.quaternion.identity();
  w.obj.scale.setScalar(w.baseScale);
  w.dead = false; w.swallowing = false;
  // v39 (性能監査 項目6): 回避オフセットと間引きの溜め分も戻す
  // (従来は戻しておらず、補充直後に最大で従前のオフセット分だけ
  // ずれて表示され、約0.3秒で減衰して消えていた)
  w.avoidX = 0; w.avoidZ = 0; w.avoidDebt = 0;
  if (w.action) w.action.paused = false; // 落下中に止めた歩行アニメを再開
  // v4.2: 補充時に edible の state を idle へ戻す（監査 H1、車と同じバグ）
  if (w.edible) { w.edible.state = 'idle'; w.edible.t = 0; clearFallFlags(w.edible); } // v16 (F-中8)
}
/* ---------- v39 項目3: 立ち止まる人 ----------
 * 現行の歩行者モデル (Kayque 系) は歩行 (andar) 以外のクリップを
 * 全種が持ち、特に parado (立ち止まり) は全モデル共通。在庫の範囲
 * で、歩行者の一部を「その場に立って parado を再生する人」として
 * 広場・公園に置く。歩行が主体のまま一部だけ (100 体中 6 体相当を
 * 追加)。落下・補充・リセットの扱いは歩行者と同一 (type 'walker'
 * のため fall 側の分岐はそのまま効く)。補充先だけ定位置になる */
export const standers = [];
export const STAND_SPOTS = [
  // [PEOPLE の添字, x, z, 向き (rad)]
  // 配置は全点で静止物へのめり込み (avoidPush) が 0 であることを
  // 実測で確認した位置 (公園中央のバンドスタンドや遊具タワーの
  // フットプリント内は避けた)
  [7, 94, 2, -0.8],      // マーケット広場 (スタート東の広場)
  [8, 100, 5, 2.2],      // マーケット広場 (北東)
  [0, -104, 3, 0.9],     // 公園1 (西側)
  [10, -89, 1, -1.8],    // 公園1 (東側)
  [13, -90, -6, 2.6],    // 公園1 (池の近く)
  [6, -25, 64, 0.4],     // 公園2 (東側、子供)
  // v44: 商店街・市場の店員と買い物客 (歩行者専用ストリート内)。
  // 店員は屋台の脇、買い物客は屋台の前 (中心側・軸方向にずらして
  // 屋台前のテーブル/カートと重ならない位置)、プラザに立ち話の2人
  [7, 79.6, -27.6, -Math.PI / 2],   // 店員: 縦アーム西の屋台 (z=-29) の前 (kcShopping の壁面を避けストリート側)
  [8, 83.1, -33.6, -Math.PI / 2],   // 店員: 縦アーム東の屋台 (z=-31.5) の脇 (箱の反対側)
  [0, 78.6, -22.05, -Math.PI / 2],  // 買い物客: 西の屋台 (z=-23.5) の前
  [10, 81.4, -3.95, Math.PI / 2],   // 買い物客: 東の屋台 (z=-2.5) の前
  [13, 65.75, -17.4, Math.PI],      // 買い物客: 横アーム北の屋台 (x=67.5) の前
  [6, 95.75, -14.6, 0],             // 買い物客: 横アーム南の屋台 (x=94) の前 (子供)
  [3, 82.6, -13.2, -2.2],           // プラザで立ち話
  [5, 77.4, -18.9, 0.9],            // プラザで立ち話 2
  // v45: 大公園の立ち止まる人 (+6)。v48: レイアウト中心移動に合わせ (-4,-4) 移動。池のベンチ脇・中央広場・遊具の
  // 見守り・ピクニック・パーゴラ脇 (配置の検証は v44 と同じ
  // クリアランス実測で行う)
  [0, -94.5, 105.8, -2.85],         // 池のベンチ脇 (縁石から離して配置)
  [8, -118.5, 105.5, 0.8],          // 中央広場 (バンドスタンド向き)
  [10, -120, 89.3, -0.7],           // 遊具広場の見守り (北の芝生)
  [6, -129, 105.5, 0.5],            // 遊具広場の南 (子供)
  [3, -129, 122.8, -0.7],           // ピクニックテーブル脇
  [13, -93.5, 124, -0.7],           // パーゴラ脇
  // v46: 学校の立ち止まる人 (+6)。正門の立ち話、校舎玄関、体育館前、
  // 校庭のベンチ脇、遊具の見守り (配置の検証は v44/v45 と同じ
  // クリアランス実測で行う)
  [3, -109.5, -87.5, 2.6],          // 正門で立ち話
  [5, -114.8, -87.8, -2.9],         // 正門で立ち話 2
  [0, -118, -121.2, 0.2],           // 校舎玄関前
  [8, -100, -121.4, 0.5],           // 体育館前
  [10, -102.2, -94.8, 3.0],         // 校庭のベンチ脇
  [6, -128, -97, 0.8],              // 遊具の見守り (子供)
  // v50: 駅前ロータリーの立ち止まる人 (+7)。駅舎玄関前の立ち話、
  // バス停の待ち人、タクシー乗り場、噴水わき、キオスク前 (配置の
  // 検証は v44〜v46 と同じクリアランス実測で行う)
  [3, -17.2, 4.9, 1.35],            // 駅舎玄関前で立ち話
  [5, -14.8, 4.9, -1.75],           // 駅舎玄関前で立ち話 2
  [8, -24, 38.6, 0],                // バス停 (西) の待ち人
  [10, -4, 39.6, -1.4],             // タクシー乗り場 (東)
  [0, -13.2, 19.2, -2.42],          // 噴水わき (北東)
  [13, -19, 12.6, 0.72],            // 噴水わき (南西)
  [7, -33.8, 9, -1.57],             // キオスク前
  // v54: 学校・北東・ロータリーの立ち止まる人追加 (+7)。配置は
  // 静止物とのクリアランス実測で確認した位置 (学校分は校舎敷地内)
  [3, -95, -88, 0.3],               // 学校: 正門の東
  [5, -129, -88, -0.4],             // 学校: 正門の西
  [8, -120, -95, 1.2],              // 学校: 校庭の西
  [0, 110, -74, -2.2],              // 北東: 交差点の南東
  [10, 110, -86, 2.4],              // 北東: 交差点の北東
  [8, -24, 34, 0],                  // ロータリー: フォアコート西
  [3, -8, 34, 0],                   // ロータリー: フォアコート東
  // v57: 港・倉庫の立ち止まる人 (+5)。倉庫の荷役口、コンテナ
  // ヤード、クレーン下、レーンの角、タンクわきの作業員・係員。
  // 配置は他の大区画と同じく静止物へのめり込み (avoidPush) が
  // 0 であることを実測で確認した位置
  [5, 137.5, 129.8, -1.2],          // 港湾倉庫の荷役口わき (作業員)
  [12, 150.5, 130.5, 0.8],          // コンテナヤード (作業員)
  [5, 157, 163.8, 2.6],             // クレーン下 (作業員)
  [13, 149.5, 146.5, -2.2],         // レーン南東角 (係員)
  [12, 131, 163.5, 0.4],            // タンクわき (作業員)
  // v58: スタート均等化の立ち止まる人追加 (+4)。校庭のパーゴラ脇と
  // ベンチ脇 (A)、北東交差点の角と西の歩道 (B)。静止物との
  // クリアランスは OBB 実測で確認した位置
  [9, -99.5, -93.5, 2.8],           // 学校: パーゴラ脇
  [12, -115.5, -90.8, 0.1],         // 学校: 校庭のベンチ脇
  [4, 79.5, -74.2, -0.7],           // 北東: 交差点の北西角
  [6, 82.5, -85.7, 2.4],            // 北東: 交差点の南東角
];
export function respawnStander(w) {
  w.obj.visible = true;
  w.obj.position.set(w.sx, 0, w.sz);
  w.obj.rotation.set(0, w.angle, 0);
  w.obj.scale.setScalar(w.baseScale);
  w.dead = false; w.swallowing = false; w.animDebt = 0;
  if (w.action) w.action.paused = false;
  if (w.edible) { w.edible.state = 'idle'; w.edible.t = 0; clearFallFlags(w.edible); }
}
let standerStep = 0;
export function updateStanders(dt) {
  standerStep++;
  for (let i = 0; i < standers.length; i++) {
    const w = standers[i];
    if (w.dead) { // 補充待ち (歩行者と同じ 5 秒)
      if (w.respawnT > 0) { w.respawnT -= dt; if (w.respawnT <= 0) respawnStander(w); }
      continue;
    }
    if (w.swallowing) { w.mixer.update(dt); continue; } // 姿勢は吸い込み側が制御
    w.obj.position.set(w.sx, 0, w.sz);
    w.obj.rotation.y = w.angle;
    // v39 項目2: ミキサー更新は歩行者・動物と同じ距離帯で間引く
    w.animDebt += dt;
    const iv = moverInterval(w.sx, w.sz);
    if (iv === 1 || ((standerStep + i) % iv) === 0) { w.mixer.update(w.animDebt); w.animDebt = 0; }
  }
}
/* ---------- v15.1 (項目4): 移動体の軽量回避 ----------
 * 監査 (修正前 120 秒サンプリング) で、歩行者・動物・車が静止物の
 * フットプリントや互い同士と恒常的に重なっていた。重い物理は入れず、
 * (1) 静止物 OBB の空間グリッド + 円の押し戻し (歩行者は描画位置の
 * オフセット、動物はステアリング位置の補正)、(2) 移動体同士の分離、
 * (3) 車の簡易車間保持、で見た目のすり抜けを解消する。グリッドは
 * 初回に 1 回だけ構築し、問い合わせ時は「まだ立っている物」だけを
 * 対象にする (吸い込まれた/倒れた物は自動で対象外になる)。
 * v16 の増員 (歩行者 200・動物 90) でも 1 体あたり近傍セル参照だけ
 * で済む計算量にしてある */
export const AVOID_CELL = 4;
export const avoidGrid = new Map();
export let avoidGridBuilt = false;
// 平らで歩いてよい面 (私道・敷石・マット) は障害物にしない
export const AVOID_FLAT = new Set(['driveway', 'pathTile', 'safetyM', 'safetyB']);
export function buildAvoidGrid() {
  avoidGridBuilt = true;
  for (const e of edibles) {
    if (e.type !== 'obj' && e.type !== 'inst') continue;
    if (AVOID_FLAT.has(e.key)) continue;
    const obb = _staticOBB(e);
    obb.e = e; obb.r = Math.hypot(obb.hx, obb.hz);
    const x0 = Math.floor((obb.x - obb.r) / AVOID_CELL), x1 = Math.floor((obb.x + obb.r) / AVOID_CELL);
    const z0 = Math.floor((obb.z - obb.r) / AVOID_CELL), z1 = Math.floor((obb.z + obb.r) / AVOID_CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = cx + ',' + cz;
      if (!avoidGrid.has(k)) avoidGrid.set(k, []);
      avoidGrid.get(k).push(obb);
    }
  }
}
export const _avPush = { x: 0, z: 0 };
// 円 (x,z,r) が静止物 OBB 群へめり込む量を、押し戻しベクトルで返す
export function avoidPush(x, z, r) {
  _avPush.x = 0; _avPush.z = 0;
  if (!avoidGridBuilt) buildAvoidGrid();
  const cx = Math.floor(x / AVOID_CELL), cz = Math.floor(z / AVOID_CELL);
  // 押し出しは合計しない (kc 系の建物は幅 15.2m を 8m ピッチで
  // 配置するため隣同士の OBB が重なり合い、合計すると数十 m の
  // 過剰なベクトルになって歩行者が吹き飛ぶ。実測 63m)。
  // 基本は最も深く食い込んだ 1 件の最小軸押し出し。ただし複数の
  // OBB が重なる場所 (建物同士の重なりを経路が横切る) では、一方
  // を抜けても他方の中に入るため、各 OBB の両軸の抜け方向を候補
  // とし、「抜けた先の残り食い込み総量」が最小の候補を選ぶ
  const hits = [];
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
    const cell = avoidGrid.get(ix + ',' + iz);
    if (!cell) continue;
    for (const obb of cell) {
      if (obb.e.state !== 'idle' || obb.e.toppled) continue;
      const dx = x - obb.x, dz = z - obb.z;
      const rr = r + obb.r;
      if (dx * dx + dz * dz > rr * rr) continue;
      const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const qx = Math.abs(lx) - obb.hx, qz = Math.abs(lz) - obb.hz;
      const toWorld = (px, pz) => ({ x: px * c + pz * s, z: -px * s + pz * c });
      if (qx <= 0 && qz <= 0) {
        // 中心が内側: 両軸の抜け方向を候補にする
        const ex = toWorld((lx >= 0 ? 1 : -1) * (-qx + r), 0);
        const ez = toWorld(0, (lz >= 0 ? 1 : -1) * (-qz + r));
        hits.push({ obb, inside: true, main: (-qx < -qz) ? ex : ez, alt: (-qx < -qz) ? ez : ex, depth: Math.min(-qx, -qz) });
      } else {
        const ox = Math.max(qx, 0), oz = Math.max(qz, 0);
        const d = Math.hypot(ox, oz);
        if (d >= r || d === 0) continue;
        const pen = r - d;
        const g = toWorld((lx >= 0 ? ox : -ox) / d * pen, (lz >= 0 ? oz : -oz) / d * pen);
        hits.push({ obb, inside: false, main: g, alt: null, depth: -pen });
      }
    }
  }
  if (!hits.length) return _avPush;
  if (hits.length === 1) { _avPush.x = hits[0].main.x; _avPush.z = hits[0].main.z; return _avPush; }
  let best = null, bestScore = Infinity, bestMag = Infinity;
  const consider = (p) => {
    if (!p) return;
    let score = 0;
    for (const h of hits) score += Math.max(0, _obbDepth(h.obb, x + p.x, z + p.z, r));
    const mag = Math.abs(p.x) + Math.abs(p.z);
    if (score < bestScore - 1e-6 || (score <= bestScore + 1e-6 && mag < bestMag)) { bestScore = score; bestMag = mag; best = p; }
  };
  for (const h of hits) { consider(h.main); if (h.inside) consider(h.alt); }
  if (best) {
    _avPush.x = best.x; _avPush.z = best.z;
    // 1 回の押し出しで抜け切らない場合 (建物同士の重なりの内部) は、
    // 抜けた先でもう 1 回だけ評価して合計する (2 段先読み)
    if (bestScore > 0.05 && !avoidPush._nested) {
      avoidPush._nested = true;
      const p2 = avoidPush(x + best.x, z + best.z, r);
      const sx = p2.x, sz = p2.z;
      avoidPush._nested = false;
      _avPush.x = best.x + sx; _avPush.z = best.z + sz;
    }
  }
  return _avPush;
}
// 移動体同士の分離: フレームごとに小さなグリッドを作り直す
export const moverGrid = new Map();
export function rebuildMoverGrid() {
  moverGrid.clear();
  const put = (ref, x, z, r) => {
    const k = Math.floor(x / 2) + ',' + Math.floor(z / 2);
    if (!moverGrid.has(k)) moverGrid.set(k, []);
    moverGrid.get(k).push({ ref, x, z, r });
  };
  for (const w of walkers) if (!w.dead && !w.swallowing) put(w, w.obj.position.x, w.obj.position.z, 0.34);
  for (const a of animals) if (!a.dead && !a.swallowing) put(a, a.obj.position.x, a.obj.position.z, (a.spec.size || 0.6) / 2);
}
export const _sepPush = { x: 0, z: 0 };
export function separationPush(self, x, z, r) {
  _sepPush.x = 0; _sepPush.z = 0;
  const cx = Math.floor(x / 2), cz = Math.floor(z / 2);
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
    const cell = moverGrid.get(ix + ',' + iz);
    if (!cell) continue;
    for (const m of cell) {
      if (m.ref === self) continue;
      const dx = x - m.x, dz = z - m.z;
      const rr = r + m.r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), f = (rr - d) / d * 0.5;
      _sepPush.x += dx * f; _sepPush.z += dz * f;
    }
  }
  return _sepPush;
}
export function updateWalkers(dt) {
  rebuildMoverGrid(); // 移動体分離用 (動物の更新より先に 1 回だけ)
  moverStep++;
  for (let wi = 0; wi < walkers.length; wi++) {
    const w = walkers[wi];
    if (w.dead) { // 補充待ち
      if (w.respawnT > 0) { w.respawnT -= dt; if (w.respawnT <= 0) respawnWalker(w); }
      continue;
    }
    if (w.swallowing) { w.mixer.update(dt); continue; } // 姿勢は吸い込み側が制御
    w.s += w.speed * dt;
    let seg = w.segs[w.si];
    while (w.s > seg.len) { w.s -= seg.len; w.si = (w.si + 1) % w.segs.length; seg = w.segs[w.si]; }
    const t = seg.len ? w.s / seg.len : 0;
    const x = seg.a[0] + (seg.b[0] - seg.a[0]) * t;
    const z = seg.a[1] + (seg.b[1] - seg.a[1]) * t;
    const dx = (seg.b[0] - seg.a[0]) / (seg.len || 1), dz = (seg.b[1] - seg.a[1]) / (seg.len || 1);
    // v15.1 (項目4): 経路そのものは変えず、描画位置へ回避オフセットを
    // 重ねる (静止物の押し戻し + 人同士の分離)。経路の状態は w.s/w.si
    // 側にあるため、オフセットが経路追従へ混入することはない
    // v39 (性能監査 項目1): 回避+分離とミキサー更新は距離帯で間引く
    // (moverInterval)。移動 (w.s の進行) と描画位置・向きの更新は
    // 毎ステップ行うため歩行自体は止まらない。オフセットは前回値を
    // 保持し、再計算時は溜めた経過時間 (avoidDebt) ぶんの dt で減衰
    // させるので追従の速さは変わらない。ミキサーも同じ溜め分で
    // 進めるため再生速度は不変 (遠方では時間解像度だけが落ちる)
    w.avoidDebt = (w.avoidDebt || 0) + dt;
    const iv = moverInterval(x, z);
    if (iv === 1 || ((moverStep + wi) % iv) === 0) {
      const push = avoidPush(x, z, 0.34);
      const sep = separationPush(w, x, z, 0.34);
      // 大きな押し出し (建物を横切る経路) では減衰を速くし、オフセット
      // が対角に切り替わる際の「建物の中を斜めに突っ切る」時間を
      // 短くする。小さな分離の微調整は従来の滑らかさのまま
      const pushMag = Math.hypot(push.x, push.z);
      const rate = 8 + Math.min(24, pushMag * 6);
      w.avoidX = THREE.MathUtils.damp(w.avoidX || 0, push.x + sep.x, rate, w.avoidDebt);
      w.avoidZ = THREE.MathUtils.damp(w.avoidZ || 0, push.z + sep.z, rate, w.avoidDebt);
      w.mixer.update(w.avoidDebt);
      w.avoidDebt = 0;
    }
    w.obj.position.set(x + (w.avoidX || 0), 0, z + (w.avoidZ || 0));
    const target = Math.atan2(dx, dz) - w.spec.phi;
    let diff = target - w.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    w.angle += diff * Math.min(1, dt * 8);
    w.obj.rotation.y = w.angle;
    // v41: 走行クリップは歩行と歩幅が違うため基準速度を分ける
    w.action.timeScale = w.run ? w.speed / 3.0 : w.speed / 1.35;
  }
  updateStanders(dt); // v39 項目3: 立ち止まる人
}
window.__walkerDebug = () => walkers.map(w => ({
  x: +w.obj.position.x.toFixed(1), z: +w.obj.position.z.toFixed(1), rotY: +w.obj.rotation.y.toFixed(2),
  avx: +(w.avoidX || 0).toFixed(2), avz: +(w.avoidZ || 0).toFixed(2),
}));
// v41: ランナーの検証用
window.__runnerDebug = () => walkers.filter(w => w.run).map(w => ({
  x: +w.obj.position.x.toFixed(1), z: +w.obj.position.z.toFixed(1),
  speed: +w.speed.toFixed(2), clip: w.action && w.action.getClip ? w.action.getClip().name : '?',
  dead: w.dead, swallowing: w.swallowing,
}));
// v39 項目3: 立ち止まる人の検証用
window.__standerDebug = () => standers.map(w => ({
  x: +w.obj.position.x.toFixed(1), z: +w.obj.position.z.toFixed(1), rotY: +w.obj.rotation.y.toFixed(2),
  clip: w.action && w.action.getClip ? w.action.getClip().name : '?', dead: w.dead, swallowing: w.swallowing,
}));
// 項目4 デバッグ: 指定座標での回避押し戻し量
window.__avoidAt = (x, z) => { const p = avoidPush(x, z, 0.34); return { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; };
// 項目4 デバッグ: 指定座標を含む静止物 OBB の一覧
window.__obbsAt = (x, z) => {
  const out = [];
  for (const e of edibles) {
    if (e.type !== 'obj' && e.type !== 'inst') continue;
    if (e.state !== 'idle' || e.toppled) continue;
    const obb = _staticOBB(e);
    const dx = x - obb.x, dz = z - obb.z;
    const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < obb.hx + 0.4 && Math.abs(lz) < obb.hz + 0.4) out.push({ key: e.key, x: obb.x, z: obb.z, hx: obb.hx, hz: obb.hz, yaw: +obb.yaw.toFixed(2), lx: +lx.toFixed(1), lz: +lz.toFixed(1) });
  }
  return out;
};

/* ---------- animals wandering the parks (v5) ---------- */
// Gobkit 動物 (CC0): walk / idle クリップ付き。公園内をランダムに徘徊し、
// 歩行者と同じ仕組みで穴に吸い込める（吸われると徘徊エリア内へ補充される）。
