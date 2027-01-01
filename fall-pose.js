// fall-pose.js — 姿勢の適用 (ピット壁クランプ・実姿勢の書き込み・明るさリセット)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { holeState, pitDepthFor } from './hole.js?v=57';
import { _swM4, edibleTransform } from './fall-shared.js?v=57';
import { collectHullPts, hullLiftGround } from './fall-geom.js?v=57';

// 姿勢の一括適用（落下・揺れ共通）。inst はダミー行列を全 part へ伝播する。
/* ---------- v15.1 (項目5): ピット内壁の貫通防止 ----------
 * 落下軌道は内壁との接触を考慮しておらず、沈降中のハル点が壁面
 * (深さで 0.96R → 0.78R にテーパー) を突き抜けて見えていた。
 * 沈降/傾き中の姿勢適用の直前に、壁を突き抜ける点がある場合だけ、
 * その深さの壁半径まで水平に寄せる (壁に沿って滑り落ちる動きに
 * なる)。壁に触れていない落下の軌道は一切変えない (v15 の「中心に
 * 置かれたような落下」の再発防止)。拘束の対象は、実際に見える
 * 浅い層 (深さ 3m まで) かつ rim の内側 (rho <= R) の点だけ:
 * 深い点はピットの壁自体に遮蔽され、rim の外の点は地面の下で不可視
 * (v35: 深度フェード全廃後もこの切り分けは壁の遮蔽でそのまま成り立つ) */
export const _cwV = new THREE.Vector3();
export const _clampDbg = { calls: 0, shifts: 0, maxShift: 0, maxExcess: 0 };
export function clampPitWall(e, pos, quat) {
  _clampDbg.calls++;
  const pts = collectHullPts(e);
  if (!pts || !pts.length) return;
  const o = edibleTransform(e);
  const s = o.scale.x;
  const R = holeState.displayD / 2, depth = pitDepthFor(holeState.displayD);
  const hx = holeState.pos.x, hz = holeState.pos.z;
  // 最も突き抜けた点を、その深さの壁まで押し戻す (数回反復して隣の
  // 角も収める)。傾いた大物の浅層断面は対角が壁の直径を超える場合が
  // あり (物理的には詰まる姿勢)、その場合は両側同時にゼロにはでき
  // ないため、毎フレーム最悪点を抑え続けることで残量を最小化する
  let totalX = 0, totalZ = 0;
  for (let pass = 0; pass < 3; pass++) {
    let shift = 0, sx = 0, sz = 0;
    for (let i = 0; i < pts.length; i++) {
      _cwV.copy(pts[i]).multiplyScalar(s).applyQuaternion(quat).add(pos);
      if (_cwV.y >= -0.01) continue; // 地上に出ている点は壁と無関係
      // 拘束は浅い層 (深さ 3m まで) だけに効かせる。深い点はピットの
      // 壁自体に遮蔽され、かつ穴径より幅広い物の断面は深部では
      // 両側同時に壁へ収められない (物理的には詰まる領域。ゲームでは
      // 壁の遮蔽に隠して沈める表現を維持する。v35: 深度フェード全廃後
      // も遮蔽側の前提は変わらない)
      if (_cwV.y < -3.0) continue;
      const dx = _cwV.x - hx, dz = _cwV.z - hz;
      const rho = Math.hypot(dx, dz);
      if (rho > R || rho < 1e-6) continue;
      const wallR = R * (0.96 - 0.18 * Math.min(1, -_cwV.y / depth));
      const excess = rho - wallR;
      if (excess > shift) { shift = excess; sx = dx / rho; sz = dz / rho; }
    }
    if (shift <= 0.005) break;
    _clampDbg.shifts++; if (shift > _clampDbg.maxExcess) _clampDbg.maxExcess = +shift.toFixed(3);
    pos.x -= sx * shift; pos.z -= sz * shift;
    totalX -= sx * shift; totalZ -= sz * shift;
  }
  // 姿勢は毎フレーム「開始時のアンカー + 進行度」から再計算されるため、
  // 姿勢だけ直しても次のフレームで貫通が戻る。補正量をアンカー側へも
  // 反映し、軌道そのものを壁に沿わせる (壁に沿って滑り落ちる動き)。
  // どのアンカーが効くかはフェーズで異なる (接触/チップ中は
  // contactBase、drop 中は vertAnchor、倒れ込みは fromPos+pivot、
  // 傾き状態は leanFromPos+pivot)
  // v17 (FB項目4): 書き戻しの凍結条件は「穴が落下開始位置から
  // 1m 以上離れたか」で決める。書き戻し自体は壁に沿って滑らせる
  // 正規の処理 (S28) だが、穴が移動し続ける間は毎フレーム穴側への
  // 補正が積み重なり、傾いた建物が穴に付いて移動する「引きずられ」
  // の実体だった (実機で最大約14秒)。穴が開始位置の近くにいる間
  // (プレイヤーがその建物を食べている間) は滑りを活かし、離れたら
  // アンカーを凍結してその場で倒れ切らせる。開始位置は
  // startSwallow / 傾き開始時に holeBaseX/Z へ記録する
  const anchorFrozen = e.holeBaseX !== undefined
    && Math.hypot(holeState.pos.x - e.holeBaseX, holeState.pos.z - e.holeBaseZ) > 1.0;
  if (!anchorFrozen && (Math.abs(totalX) > 0.001 || Math.abs(totalZ) > 0.001)) {
    const mv = (v) => { if (v) { v.x += totalX; v.z += totalZ; } };
    if (e.state === 'leaning') { mv(e.leanFromPos); mv(e.pivot); }
    else if (e.vertical && (e.vertPhase === 'tip' || e.vertPhase === 'contact')) mv(e.contactBase);
    else if (e.vertical && e.vertPhase === 'hang') { mv(e.contactBase); mv(e.vertAnchor); }
    else if (e.vertical) { mv(e.vertAnchor); mv(e.fromPos); }
    else { mv(e.fromPos); mv(e.pivot); }
  }
}
export function applyEdiblePose(e, pos, quat) {
  // v15.1 (項目5): 壁クランプを通すのは「壁を横切る軌道」を持つ
  // 姿勢だけ — 傾き状態、帯2 の倒れ込み、vertTip の接触/チップ
  // フェーズ。純粋な縦落ち (drop を含む) は v13 の表面モデルと
  // 弱い寄せ (設計値) が軌道を決めており、穴の移動に引きずられる
  // 貫通は過渡的で見えないため対象外 (S4 の水平移動予算を守る)
  // (window.__clampOff=true で無効化でき、検証時の A/B 比較に使う)
  if (!window.__clampOff && (e.state === 'leaning' ||
    (e.state === 'swallowing' && (!e.vertical || (e.vertTip && e.vertPhase !== 'drop'))))) clampPitWall(e, pos, quat);
  // v22: 最終保証 — 落下中の姿勢は、どの経路で組み立てられても適用の
  // 直前に厳密な地面拘束を通す。壁クランプの水平シフトで姿勢が変わった
  // 後の残差や、経路側の近似で漏れた分もここで解く (開口の外にある
  // 部分は地面へ絶対に沈まない)。立っている物の揺れ・リセット復帰は
  // 対象外 (state で限定する)
  // v23: vertPhase 'rest' の静置姿勢だけは、呼び出し側が速度制限付き
  // リフトを自分で担うため、この即時全量リフトを外す (__groundLiftDone)
  if (!window.__groundOff && !e.__groundLiftDone && (e.state === 'swallowing' || e.state === 'leaning' || e.state === 'toppling')) {
    const gl = hullLiftGround(e, pos, quat);
    if (gl > 0.002) pos.y += gl;
  }
  const o = edibleTransform(e);
  o.position.copy(pos);
  o.quaternion.copy(quat);
  if (e.type === 'inst') {
    o.updateMatrix();
    for (const p of e.parts) {
      _swM4.multiplyMatrices(o.matrix, p.world);
      p.im.setMatrixAt(e.index, _swM4);
      p.im.instanceMatrix.needsUpdate = true;
    }
    e.pos.copy(o.position);
  }
}
// v10: 深度フェードの実装として生まれた明るさ適用。v35 で沈下連動の
// 暗転は全廃され、現在は落下の取りやめ・補充時に明るさを 1 へ戻す
// リセット用途でのみ使う (呼び出しは全て bright=1)。マテリアルは
// モデル間で共有されるため、初回にその物のメッシュ分だけ複製して
// から色を掛ける (ベース色は保持)。inst 型は InstancedMesh の
// instanceColor で個体ごとに掛ける
export const _fadeCol = new THREE.Color();
// v18: 複製マテリアル集合を返す (初回だけ元マテリアルを複製し、
// ベース色・発光色を保持する)
export function ensureFadeMats(n) {
  let fm = n.userData.__fadeMats;
  if (!fm) {
    const src = Array.isArray(n.material) ? n.material : [n.material];
    fm = src.map(m => {
      const c = m.clone();
      return { c, col: c.color ? c.color.clone() : null, emi: c.emissive ? c.emissive.clone() : null };
    });
    n.material = Array.isArray(n.material) ? fm.map(x => x.c) : fm[0].c;
    n.userData.__fadeMats = fm;
  }
  return fm;
}
export function applyDepthFade(e, bright) {
  if (e.type === 'inst') {
    // v13 総点検: inst はマテリアル共有で従来フェード対象外だったため、
    // ピットの奥でも明るいまま残り、消去時にパッと消えて見えた。
    // InstancedMesh の instanceColor で個体ごとに暗くする
    if (e.__fadeV !== undefined && Math.abs(e.__fadeV - bright) < 0.01) return;
    e.__fadeV = bright;
    _fadeCol.setScalar(bright);
    for (const p of e.parts) {
      p.im.setColorAt(e.index, _fadeCol);
      if (p.im.instanceColor) p.im.instanceColor.needsUpdate = true;
    }
    return;
  }
  if (e.__fadeV !== undefined && Math.abs(e.__fadeV - bright) < 0.01) return;
  e.__fadeV = bright;
  const o = edibleTransform(e);
  if (!o) return;
  o.traverse(n => {
    if (!n.isMesh) return;
    const fm = ensureFadeMats(n);
    for (const mm of fm) {
      if (mm.col) mm.c.color.copy(mm.col).multiplyScalar(bright);
      if (mm.emi) mm.c.emissive.copy(mm.emi).multiplyScalar(bright);
    }
  });
}
/* ---------- v19: 半透明化 (ゴースト) の全廃 ----------
 * v18 で本家方式として入れた落下中の半透明化は、実機FB
 * (2026-12-24) で「飲み込み際に建物は半透明にしない」と明示され
 * 不採用になった。applyGhost は定義ごと削除し、全経路で opacity
 * を一切変更しない。沈む部分は黒い開口で隠れる見せ方のみにする */
/* ---------- v35 項目2: 沈下連動の暗転 (深度フェード) を全廃 ----------
 * ユーザー決定 (2026-12-30): 「沈みながら暗くしないこと」。落ちて
 * いく様子が見えることがこのゲームの核であり、沈下に連動して物を
 * 暗くする処理は全経路で外す。対象だったのは:
 *   - fadeBySink (v10〜v34): 小物・車・人・ポール等の縦落ち/倒れ込み/
 *     車の縦倒し経路の per-instance 深度フェード (下限 0.35)
 *   - fadeBldBySink (v34 項目5): 建物専用の段階暗化 (下限 0.35)
 * どちらも関数ごと削除し、全ての呼び出しも取り除いた。物は落下の
 * 開始から完落まで明るさ 1.0 のまま落ち、消去は黒い開口の遮蔽だけ
 * で行う (半透明化も入れない。v19 の全廃を維持)。
 * applyDepthFade 自体は、落下の取りやめ・補充時に明るさを 1 へ戻す
 * リセット用途としてのみ残す (bright=1 の呼び出しだけが残る)。
 * ピット自体の黒さ (ディスク・壁の色) は本項目の対象外で変更しない。
 * fadeDepth は沈下距離 (sinkTotal) の算定に今も使うため、値の保持は
 * 従来どおり (暗転には使わない) */
