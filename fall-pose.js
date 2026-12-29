// fall-pose.js — 姿勢の適用 (ピット壁クランプ・実姿勢の書き込み・深さフェード)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { holeState, pitDepthFor } from './hole.js?v=34';
import { _swM4, edibleTransform } from './fall-shared.js?v=34';
import { collectHullPts, hullLiftGround } from './fall-geom.js?v=34';

// 姿勢の一括適用（落下・揺れ共通）。inst はダミー行列を全 part へ伝播する。
/* ---------- v15.1 (項目5): ピット内壁の貫通防止 ----------
 * 落下軌道は内壁との接触を考慮しておらず、沈降中のハル点が壁面
 * (深さで 0.96R → 0.78R にテーパー) を突き抜けて見えていた。
 * 沈降/傾き中の姿勢適用の直前に、壁を突き抜ける点がある場合だけ、
 * その深さの壁半径まで水平に寄せる (壁に沿って滑り落ちる動きに
 * なる)。壁に触れていない落下の軌道は一切変えない (v15 の「中心に
 * 置かれたような落下」の再発防止)。拘束の対象は、実際に見える
 * 浅い層 (深さ 3m まで) かつ rim の内側 (rho <= R) の点だけ:
 * 深い点は深度フェードで不可視、rim の外の点は地面の下で不可視 */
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
      // 拘束は浅い層 (深さ 3m まで) だけに効かせる。深い点は深度
      // フェードで不可視であり、かつ穴径より幅広い物の断面は深部では
      // 両側同時に壁へ収められない (物理的には詰まる領域。ゲームでは
      // フェードで隠して沈める従来表現を維持する)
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
// v10: 深度フェード。沈んだ量に応じて物自体を徐々に暗くし、「地面面で
// クリップされてパッと消える」のではなく「暗いピットの奥へ沈んで
// 見えなくなる」知覚にする。マテリアルはモデル間で共有されるため、
// 初回にその物のメッシュ分だけ複製してから色を掛ける (ベース色は保持)。
// inst 型は全インスタンスでマテリアル共有のため対象外 (小物が大半で
// 落下も速く、本家でも小物は素早く消える)
export const _fadeCol = new THREE.Color();
// v18: 深度フェードとゴースト半透明化で共有する複製マテリアル集合を
// 返す (初回だけ元マテリアルを複製し、ベース色・発光色を保持する)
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
// 沈下量 sink (m) からフェード率を求める。
// v12: 高さ比ベースをやめ、「上端が地面から何 m 下か」という絶対深さで
// 暗くする。本家の録画でも、物は穴の中に入っても しばらく元の明るさを
// 保ち、深くなるにつれて暗くなる。上端が 0.3m 沈むまでは明るさ 1、
// fadeDepth (ピット深さ連動) でほぼ真っ暗 (0.04) になる
export function fadeBySink(e, sink) {
  const topDepth = sink - (e.vertH ?? e.height);
  // v17 (FB項目12・器化): 暗転の開始を深くへ後ろ倒しする。旧式は
  // 上端が 0.3m 沈んだ時点から暗くなり始め、黒いピットの中で姿が
  // 見える時間が短く「地面で溶けて消える」絵になっていた。上端が
  // fadeDepth の約3割まで沈む間は明るさを保ち (黒の中で見え続け)、
  // 底近くで暗転が完了する
  // v18: 暗転をさらに弱める。本家は物が明るいまま黒い開口に遮蔽
  // されて消えるため、暗転の開始を fadeDepth の 55% まで遅らせ、
  // 最下点でも明るさ 0.35 を残す。消去の主役は開口の遮蔽とピットの
  // 黒に移し、暗転は補助に留める
  const fd = e.fadeDepth ?? 2;
  const start = fd * 0.55;
  const f = THREE.MathUtils.clamp(
    (topDepth - start) / Math.max(0.6, fd - start), 0, 1);
  applyDepthFade(e, 1 - 0.65 * f);
}
/* ---------- v34 項目5: 建物専用の深度フェード ----------
 * 実機FB (2026-12-29 夜): 沈んだ建物がピットの中で明るいまま
 * 数秒見え続け、黒い円盤の上に立っているように見える。
 * fadeBySink は「上端が沈んだ深さ」基準だが、建物の完落必要量は
 * 高さ + 約2.5m (v32) しかなく、上端の深さは最大でも約2.5m。
 * 大径の穴では fadeDepth が上限 12m で開始点が 6.6m になるため、
 * 建物にはフェードが事実上まったく効いていなかった。
 * 建物については「沈んだ割合 (sink / 垂直寸法)」×「ピット深さに
 * 対する沈みの深さ」で進める。沈み始めは明るさを保ち (v17/v18
 * の「すぐ暗くなって消える」への対策は維持)、沈むにつれて全体が
 * 段階的に暗くなり、完落時には従来と同じ下限 (0.35) へ届く。
 * 不透明のまま暗くする方式は fadeBySink と同一で、半透明化
 * (ゴースト) は一切入れない (v19 の全廃を維持) */
export function fadeBldBySink(e, sink) {
  const fd = e.fadeDepth ?? 2;
  const vh = Math.max(1, e.vertH ?? e.height ?? 1);
  const sub = THREE.MathUtils.clamp(sink / vh, 0, 1);
  const depthF = THREE.MathUtils.clamp(
    (Math.min(sink, fd) - fd * 0.35) / Math.max(0.6, fd * 0.65), 0, 1);
  applyDepthFade(e, 1 - 0.65 * sub * depthF);
}
