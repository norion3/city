// fall-car.js — 車の落下 (carTip 縁支点・縦倒し)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { holeState } from './hole.js?v=34';
import { REST_LIFT_RATE, SINK_MARGIN, _pv, _q2, _tiltQ, edibleTransform, fallSplitOf, fallTotalOf, logSwallow } from './fall-shared.js?v=34';
import { finishSwallow, startSwallow } from './fall.js?v=34';
import { applyEdiblePose, fadeBySink } from './fall-pose.js?v=34';
import { CUT_R, hullLiftGround } from './fall-geom.js?v=34';
import { baseInsideCut, extentsTowardHole, holeSupports, sinkSoundTry } from './fall-gates.js?v=34';

/* ---------- v24: 車専用の縁支点・縦倒し経路 (carTip) ----------
 * ユーザーFB (2026-12-25): 「車の半分を穴にかけているなら、重心が
 * 穴の方へ傾いて、縦に飲み込まれてほしい」。直立では切り抜き円に
 * 収まらないが、倒し切れば収まる車は、この経路で落とす。
 * 支点は穴側の支持端 (カット円の手前側の縁が車の中心線と交わる
 * 点) に置き、支点回転で姿勢を解く (倒し込み経路と同じ形)。
 * 支点より穴側の部分は開口へ沈み、地面側は地面に乗ったままに
 * なる (地面拘束 hullLiftGround と両立)。倒れ切って土台ハルが
 * カット円内に収まったら、その姿勢のまま縦沈降へ移る。
 * 確定 = 入口条件 (重心が支えを越えた配置) を満たした開始時点。
 * 音はその瞬間に1回だけ鳴らす。倒し切っても収まらない場合は
 * 現在の姿勢のまま静止 (rest) へ落とし、直立復元はしない */
export function startCarTip(e) {
  startSwallow(e, false, false);
  e.carTip = true;
  e.carTipPhase = 'tip';
  const D = holeState.displayD, hr = D / 2;
  const [along, across, ux, uz] = extentsTowardHole(e);
  e.tipAlong = along; e.tipAcross = across;
  e.tiltAxis.set(uz, 0, -ux); // 穴方向へ倒れる向き (倒し込みと同符号)
  // 支点: 中心から穴方向へ測ったカット円の手前側の縁。中心より
  // 後ろ (負) にもなり得る (穴が中心を覆っている場合) が、極端な
  // 位置では回転が破綻するためフットプリントの内側へ丸める
  const dl = Math.hypot(holeState.pos.x - e.fromPos.x, holeState.pos.z - e.fromPos.z);
  const pd = THREE.MathUtils.clamp(dl - hr * CUT_R, -along * 0.45, along * 0.45);
  e.tipPivotDist = pd;
  e.pivot.set(e.fromPos.x + ux * pd, e.fromY, e.fromPos.z + uz * pd);
  e.pivotDist = Math.abs(pd);
  e.tipT = 0; e.tipAng = 0;
  e.tipDur = THREE.MathUtils.clamp(fallTotalOf(e) * (fallSplitOf(e).hang + fallSplitOf(e).tip), 0.4, 0.95);
  e.tipSinkT = 0; e.tipSinkDur = 0.3; e.tipSinkNeed = 0; e.tipSinkCur = 0; e.tipSinkInit = false;
  e.sinkCommit = true; // 確定は入口時点 (重心が支えを越えた配置)
  sinkSoundTry(e); // 音はこの瞬間に1回だけ
  logSwallow(e, 'cartip-start', { D: +D.toFixed(2), along: +along.toFixed(2), across: +across.toFixed(2), pd: +pd.toFixed(2) });
}
export function initCarTipSink(e) {
  // 倒し切った姿勢の垂直寸法 + フェード分を沈降距離にする
  const ang = e.tipAng || 0;
  const vertExtent = (e.tipAlong || e.len || e.size) * Math.sin(ang) + (e.height || e.size) * Math.cos(ang);
  const margin = SINK_MARGIN[e.kind] ?? 0.4;
  e.tipSinkNeed = vertExtent + margin + Math.max(0, (e.fadeDepth || 2) + 0.35 - margin);
  e.tipSinkDur = Math.max(0.3, fallTotalOf(e) * (fallSplitOf(e).drop + fallSplitOf(e).tip * 0.5));
  e.tipSinkT = 0;
  e.tipSinkInit = true;
}
export function poseCarTip(e, ang, sink) {
  _tiltQ.setFromAxisAngle(e.tiltAxis, ang);
  _q2.copy(_tiltQ).multiply(e.fromQuat);
  _pv.copy(e.fromPos); _pv.y = e.fromY;
  _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
  _pv.y -= sink; // 沈降は回転の後に引く (回すと横滑りになるため)
  // v22: 厳密な地面拘束。開口の外の部分は地面に乗ったままになる
  const lift = hullLiftGround(e, _pv, _q2);
  if (lift > 0.002) _pv.y += lift;
  applyEdiblePose(e, _pv, _q2);
  return lift;
}
export function carTipToRest(e) {
  // 現在の描画姿勢を捕捉して静止 (rest) へ落とす。直立復元はしない
  const o = edibleTransform(e);
  if (!e.vertRestPos) { e.vertRestPos = new THREE.Vector3(); e.vertRestQuat = new THREE.Quaternion(); }
  e.vertRestPos.copy(o.position);
  e.vertRestQuat.copy(o.quaternion);
  e.vertSettle = null;
  e.carTipPhase = 'rest';
}
export function updateCarTip(e, dt) {
  e.t += dt;
  if (e.carTipPhase === 'rest') {
    // 倒し切ったが穴が下に無く沈めない: 姿勢を保持して表面へ静置
    // する。穴が戻って厳格条件 (土台ハルがカット円内) を満たせば
    // 沈降へ進む。直立へは戻さない (縦落ち rest と同じ扱い)
    if (baseInsideCut(e)) {
      if (!e.tipSinkInit) initCarTipSink(e);
      e.carTipPhase = 'sink';
      /* v34 項目1: rest から沈降へ進む時点でも発音を試みる。
       * 開始時の発音が失敗していた (sinkSounded が立っていない)
       * 場合の取りこぼし防止で、発音済みなら sinkSoundTry 側で
       * 何もしないため二重発音にはならない (v15.4 の設計どおり)。
       * 実機FB (2026-12-29 夜) で rest 経由の完落が無音だった
       * ことへの対策 */
      sinkSoundTry(e);
    } else {
      if (e.vertRestPos) {
        _pv.copy(e.vertRestPos);
        _q2.copy(e.vertRestQuat);
        const need = hullLiftGround(e, _pv, _q2);
        if (e.vertSettle == null) e.vertSettle = 0;
        const step = REST_LIFT_RATE * dt;
        e.vertSettle += THREE.MathUtils.clamp(need - e.vertSettle, -step, step);
        _pv.y += e.vertSettle;
        e.__groundLiftDone = true; // 静置リフトは自分で担う (縦落ち rest と同じ)
        applyEdiblePose(e, _pv, _q2);
        e.__groundLiftDone = false;
        fadeBySink(e, Math.max(0, (e.tipSinkCur || 0) - e.vertSettle));
      }
      return;
    }
  }
  if (e.carTipPhase === 'tip') {
    e.tipT = (e.tipT || 0) + dt;
    const u = Math.min(1, e.tipT / Math.max(0.05, e.tipDur || 0.5));
    const ang = (Math.PI / 2) * Math.pow(u, 1.6); // 支点を越えたら加速する倒れ込み (その場倒れと同じ型)
    e.tipAng = ang;
    const lift = poseCarTip(e, ang, 0);
    // フェードは支点より穴側の沈み込み量で進める
    const noseSink = Math.max(0, ((e.tipAlong || 0) * 0.5 - (e.tipPivotDist || 0)) * Math.sin(ang) - lift);
    fadeBySink(e, noseSink);
    if (u >= 1) {
      if (baseInsideCut(e)) {
        if (!e.tipSinkInit) initCarTipSink(e);
        e.carTipPhase = 'sink';
        sinkSoundTry(e); // v34: rest 経由と揃え、沈降開始でも発音を試みる (発音済みなら無動作)
      } else {
        // 倒し切ったが土台が開口に収まらない (穴が動いた等):
        // 倒れた姿勢のまま静止へ落とす
        carTipToRest(e);
        logSwallow(e, 'cartip-rest', {});
      }
    }
    return;
  }
  // sink: 倒し切った姿勢のまま縦に沈む。沈むためには穴が下に要る
  // (沈降の穴支持ゲート。失えば姿勢を保持して rest へ落とす)
  if (!holeSupports(e)) {
    e.unsupT = (e.unsupT || 0) + dt;
    if (e.unsupT > 0.2) { carTipToRest(e); logSwallow(e, 'cartip-rest', { sink: +(e.tipSinkCur || 0).toFixed(2) }); }
    return;
  }
  e.unsupT = 0;
  e.tipSinkT = (e.tipSinkT || 0) + dt;
  const su = Math.min(1, e.tipSinkT / Math.max(0.05, e.tipSinkDur || 0.3));
  const sink = (e.tipSinkNeed || 0) * Math.pow(su, 1.6);
  e.tipSinkCur = sink;
  const lift = poseCarTip(e, e.tipAng || Math.PI / 2, sink);
  const visSink = Math.max(0, sink - lift);
  fadeBySink(e, visSink);
  /* v33 項目2/3 の相互作用: 配置の接地を正した (項目3) ことで、
   * 静止時のめり込み許容量 (hullRest) が v32 の一律 0.16m から
   * 0 になり、地面拘束がその分強くなった。縁掛けの倒し切り姿勢
   * では土台ハルがカット円内に収まっていても、ハル頂点の一部が
   * 円外の地面に乗り、リフトが沈降を相殺し続けて巻き戻しループ
   * のまま固まるケースが出た (実測: D=5 縁掛け delivery が 90°の
   * まま 11 秒超停滞。v32 では約2秒で完落)。入口ゲート (項目2) が
   * 「倒し切った姿勢のハルがカット円内」を保証した車については、
   * 建物の確定後完落保証と同じ原則で、巻き戻しをせず時計どおり
   * 完落させる (リフト自体は姿勢に効かせ続けるため、見た目の
   * 地面めり込みは v32 以下に収まる) */
  const inside = baseInsideCut(e);
  if (lift > 0.02 && visSink < sink - 0.02 && !inside) {
    // v22 (縦落ち drop と同じ): 拘束で沈めなかった分は沈降時計から
    // 差し引く。縁に乗ったまま時計だけ終わって消える事態を防ぐ
    e.tipSinkCur = visSink;
    e.tipSinkT = (e.tipSinkDur || 0.3) * Math.pow(THREE.MathUtils.clamp(visSink / Math.max(0.1, e.tipSinkNeed || 0), 0, 1), 1 / 1.6);
  }
  if (su >= 1 && (visSink >= sink - 0.02 || inside)) finishSwallow(e);
}
