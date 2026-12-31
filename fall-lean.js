// fall-lean.js — 傾き (lean) ・倒れ (topple) ・揺れ (wobble) と静置の精算
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { simTime } from './traffic.js?v=46';
import { holeState } from './hole.js?v=46';
import { sfxTopple } from './audio.js?v=46';
import { COV_ENTER, COV_FULL, REST_LIFT_RATE, TILT_MAX, _pv, _q2, _tiltQ, edibleTransform, logSwallow } from './fall-shared.js?v=46';
import { startSwallow } from './fall.js?v=46';
import { commitCovered, coverageOf, fitsCutLoose, judgePos } from './fall-gates.js?v=46';
import { applyEdiblePose } from './fall-pose.js?v=46';
import { RIM_IN, hullLift, hullLiftGround, hullMinClear } from './fall-geom.js?v=46';

// 倒れるアニメーションの開始。可否は updateSwallow の揺れ接触側で判定し、
// ここでは開始時の姿勢・支点・軸を固定する。支点は穴側の接地端、
// 回転は穴方向へ倒れる向き (落下の tiltAxis と同符号)
export const TOPPLE_TIME = 1.5; // 揺れ接触がこの秒数続いたら倒れる
export function startTopple(e, standPos, standQuat) {
  const o = edibleTransform(e);
  e.state = 'toppling';
  e.edgeLean = 0; e.edgeSnap = null; // v15 (項目3): 倒れ側が姿勢を引き継ぐ
  e.t = 0;
  e.toppleDur = THREE.MathUtils.clamp(0.45 + e.height * 0.05, 0.5, 0.85);
  e.toppleSounded = false;
  // 静止姿勢を保存 (リセットでここへ戻す)。引数は呼び出し側が渡す
  // 「倒れる前の静止姿勢」 (落下中から倒れる場合は落下開始時の姿勢)
  e.standPos = standPos;
  e.standQuat = standQuat;
  e.fromPos = o.position.clone(); // 現在の描画位置から開始 (obj は e.pos が据え置きのため)
  e.fromQuat = o.quaternion.clone();
  e.fromY = o.position.y;
  const dx = holeState.pos.x - e.fromPos.x, dz = holeState.pos.z - e.fromPos.z;
  const l = Math.hypot(dx, dz) || 1;
  e.toppleDir = new THREE.Vector3(dx / l, 0, dz / l); // 物→穴 の向き
  if (!e.tiltAxis) { e.tiltAxis = new THREE.Vector3(); e.pivot = new THREE.Vector3(); e.slideDir = new THREE.Vector3(); }
  e.tiltAxis.set(dz / l, 0, -dx / l);
  // 支点: 穴方向の接地輪郭の最遠点 (その場で測る)。倒れの可否判定で
  // 使った tipExtent (穴方向の広がり) の半分を支点距離とする
  const sup = e.toppleTipExtent || Math.max(e.fpW, e.fpL) * 0.5;
  e.pivot.set(e.fromPos.x + (dx / l) * sup * 0.5, e.fromY, e.fromPos.z + (dz / l) * sup * 0.5);
  e.topplePivotDist = sup * 0.5;
  // v13: 静止角は「横倒し」(π/2) まで。従来は 1.32〜1.45 rad で止めて
  // いたため、細いポール類は倒れ切らず宙に浮いた姿勢で固まっていた。
  // 接地の最終調整は finishTopple でハル基準に行う
  e.toppleAngle = Math.PI / 2;
  // 立っていたときの最小クリアランス (接地の基準値。倒れた後の静止
  // 姿勢もこの値に揃えることで、浮きも沈みもしない)
  e.toppleRest0 = hullMinClear(e, standPos, standQuat);
  if (e.wobbling) e.wobbling = false;
}
export function finishTopple(e) {
  // v13: 確定前に接地へ最終調整する。ハル最小クリアランスを立っていた
  // ときの基準値 (toppleRest0) に一致させ、「倒れたのに浮いている/
  // 沈んでいる」を消す。その後、論理位置 e.pos を見た目の静止位置へ
  // 同期する (従来は立った位置のままで、揺れ・キャンセル時に見た目が
  // 横滑りして見えた)
  {
    const o = edibleTransform(e);
    const cl = hullMinClear(e, o.position, o.quaternion);
    const shift = (e.toppleRest0 ?? 0) - cl;
    if (isFinite(shift) && Math.abs(shift) > 0.001 && Math.abs(shift) < 1.5) {
      _pv.copy(o.position); _pv.y += shift;
      applyEdiblePose(e, _pv, o.quaternion);
    }
    e.toppleRestClear = hullMinClear(e, o.position, o.quaternion);
    e.pos.copy(o.position);
  }
  e.state = 'idle';
  e.toppled = true;
  e.t = 0;
  // 横倒し姿勢を新しい静止姿勢にする (揺れ・キャンセルの復帰先もこれ)
  e.baseQuat.copy(edibleTransform(e).quaternion);
  // 倒れた後のフットプリント: 穴方向の広がりだった高さが長軸側へ回り、
  // 垂直寸法は元の穴方向の広がり (tipExtent) になる
  e.fpW = Math.min(e.height, e.fpStandL || e.fpL);
  e.fpL = Math.max(e.height, e.fpStandL || e.fpL);
  e.toppleVert = e.toppleTipExtent || e.fpW;
  e.basePts = null; // 次の落下開始時に倒れた姿勢で測り直す
  e.wobbleT = 0;
}
export function updateTopple(e, dt) {
  e.t += dt;
  const u = Math.min(1, e.t / e.toppleDur);
  // 支点を越えるまでは遅く、越えたら加速する倒れ込み (落下の B1 と同じ型)
  let ang = e.toppleAngle * Math.pow(u, 1.6);
  if (u >= 1) {
    // 着地の小さな収まり (減衰振動)。終わったら静止姿勢として確定する
    const s = e.t - e.toppleDur;
    if (!e.toppleSounded) { e.toppleSounded = true; sfxTopple(e); }
    if (s > 0.45) { finishTopple(e); return; }
    ang = e.toppleAngle + Math.sin(s * 20) * 0.03 * Math.exp(-s * 7);
  }
  _tiltQ.setFromAxisAngle(e.tiltAxis, ang);
  _q2.copy(_tiltQ).multiply(e.fromQuat);
  _pv.copy(e.fromPos); _pv.y = e.fromY;
  _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
  // v13: 倒れ込み中も表面へめり込まないよう、ハル基準で持ち上げて
  // 接触を解く。縁にまたがって倒れる場合は、開口側は自由・地面側は
  // 乗る、という形で破綻しない
  // v22: 厳密な地面拘束に切替 (従来の win 0.5 では深いめり込みが
  // 抜けていた)
  const lift = hullLiftGround(e, _pv, _q2);
  if (lift > 0.002) _pv.y += lift;
  // v27: 拘束を解いた姿勢をそのまま渡すため、applyEdiblePose 内の
  // 地面拘束の再計算は二重実行になる (toppling では壁クランプも
  // 効かない。poseVertical と同じ扱い)
  e.__groundLiftDone = true;
  applyEdiblePose(e, _pv, _q2);
  e.__groundLiftDone = false;
}
// 落ちない物（幅が穴より大きい）が縁に重なっている間の揺れ（本家 wobble）
export function wobbleEdible(e) {
  e.wobbling = true;
  const dx = holeState.pos.x - e.pos.x, dz = holeState.pos.z - e.pos.z;
  const l = Math.hypot(dx, dz) || 1;
  const seed = e.pos.x * 12.9898 + e.pos.z * 78.233;
  // v6: 振幅を種別で抑制 (建物 0.03 rad ≒ 1.7°)。従来は一律 0.09 rad で
  // 高層の上端が数 m 振れ「遠くのビルが不自然に傾く」原因だった
  const amp = e.kind === 'building' ? 0.03 : e.kind === 'house' ? 0.05 : 0.08;
  _tiltQ.setFromAxisAngle(_pv.set(dz / l, 0, -dx / l), Math.sin(simTime * 9 + seed) * amp);
  _q2.copy(_tiltQ).multiply(e.baseQuat);
  _pv.set(e.pos.x, edibleTransform(e).position.y, e.pos.z);
  applyEdiblePose(e, _pv, _q2);
}
export function resetWobble(e) {
  e.wobbling = false;
  const o = edibleTransform(e);
  _pv.set(e.pos.x, o.position.y, e.pos.z);
  applyEdiblePose(e, _pv, e.baseQuat);
}
/* ---------- v14 (項目2/4・方式c): 傾き (lean) 状態 ----------
 * 帯2 の静止物は、穴に覆われている間だけ「傾き進行度」が積算される。
 * 進行度がバランスポイント (1.0) に達したら、その場倒れの落下へ
 * 確定 (commit) する。達しないうちに穴が離れれば、物は傾いたまま
 * その場に残る (直立へは戻さない)。再び覆われれば続きから進行する。
 * 捕捉は覆われ率 (面積ベース) で判定し、穴追従・中心引き寄せはしない */
export const LEAN_TIME = { prop: 0.35, mid: 0.30, car: 0.45, house: 1.0, building: 1.4 }; // 完全な覆われでバランス点に達する秒数 v21: 中型以下を短縮 (中速で通過する穴でも確定まで届かず傾いたまま残る実害の対策) v29: mid 0.42→0.30 (間の圧縮)
// 穴が離れている間、沈みかけの姿勢を現在の表面 (穴が無い場所では
// 地面) に静置させるための持ち上げ量を、速度制限付きで追従させる。
// 姿勢関数が毎フレーム決める基準姿勢に対して「表面へ残す」補正だけを
// 担い、穴が戻れば (supported) 目標 0 へ戻って沈降が再開する。
// 地面へのめり込み (沈んだまま地面に埋まる) を作らないための処理
/* ---------- v15.3: 支持喪失時の「隠れ進行」精算 ----------
 * 実機指摘: 高速で通り過ぎると物は落ちないのに、後で同じ場所を
 * 通ると吸い込まれる様子もなく勝手に消える。原因は v15.2 の
 * 支持ゲート+静置リフトの組み合わせ: ゲートの到達範囲 (穴半径+
 * 半対角) が広く、穴が物の脇を通過しただけで落下が深く進行し、
 * その進行 (vertSink/vertVel・phaseT・dropT) が静置リフトに
 * 隠れて保持され、再接近の瞬間に残りが一気に完走していた
 * (実測: 小物で vertSink 1.73m・vertVel 11.9m/s を保持したまま
 * 立っており、穴中心が 3.8m 手前に来た時点で残り 5.4m が
 * 0.27 秒で沈んで消えた)。
 * 対策: 沈降の進行は「見えている沈下」だけを正とする。支持を
 * 失った状態が 0.2 秒を超えたら、静置リフトで隠れていた分を
 * 沈降時計から差し引いて精算する (可視沈下 = 進行 - リフト)。
 * 傾き (tip の phaseT / B2 の dropT) は見えている姿勢そのもの
 * なので保持し、沈降時計 (tipSinkT / dropSinkT) だけを分離して
 * 巻き戻す。速度 (vertVel) も開始速度へ戻す。再接近時は見えて
 * いる姿勢・深さから通常の所要時間で落ちる (瞬間完了はしない) */
export function invSmoothstep(s) {
  s = THREE.MathUtils.clamp(s, 0, 1);
  let u = s;
  for (let i = 0; i < 5; i++) {
    const d = 6 * u * (1 - u);
    if (d < 1e-4) break;
    u = THREE.MathUtils.clamp(u - (u * u * (3 - 2 * u) - s) / d, 0, 1);
  }
  return u;
}
export function rebaseContact(e) {
  if (!(e.contactSink > 0) || !(e.contactDur > 0)) { e.restLift = 0; return; }
  const u = Math.min(1, (e.phaseT || 0) / e.contactDur);
  const cur = e.contactSink * (u * u * (3 - 2 * u));
  const vis = restVisibleSink(e, cur);
  e.phaseT = e.contactDur * invSmoothstep(vis / e.contactSink);
  e.restLift = 0;
}
/* v15.3: 現在の姿勢が「静置すれば見える沈下」はいくつか。
 * 静置リフトは 6m/s で追いつくため、離脱直後はまだ追いついて
 * いない分だけ物が深く見えている。精算は追いついた後の静置状態
 * を基準にする: 静置リフトの目標値 L* (= 現在のリフト量 + 現在
 * 姿勢から静置までに要る追加リフト) を hullLift で直接求め、
 * 可視沈下 = 進行量 - L* とする */
export function restVisibleSink(e, gross) {
  const o = edibleTransform(e);
  if (!o) return Math.max(0, gross);
  const settled = (e.restLift || 0) + hullLift(e, o.position, o.quaternion, false, 30);
  return Math.max(0, gross - settled);
}
export function applyRestLift(e, dt, supported) {
  const o = edibleTransform(e);
  if (!o) { e.restLift = 0; return; }
  const need = supported ? 0 : hullLift(e, o.position, o.quaternion, false, 30);
  const cur = e.restLift || 0;
  const step = REST_LIFT_RATE * dt;
  const next = cur + THREE.MathUtils.clamp(need - cur, -step, step);
  e.restLift = next;
  if (Math.abs(next) > 0.002) {
    _pv.copy(o.position); _pv.y += next;
    applyEdiblePose(e, _pv, o.quaternion);
  }
}
export function aimLean(e, first) {
  const o = edibleTransform(e);
  e.leanFromPos = o.position.clone();
  e.holeBaseX = holeState.pos.x; e.holeBaseZ = holeState.pos.z; // v17: 壁クランプ書き戻しの凍結判定用
  e.leanFromQuat = o.quaternion.clone();
  e.leanFromY = o.position.y;
  const dx = holeState.pos.x - e.pos.x, dz = holeState.pos.z - e.pos.z;
  const l = Math.hypot(dx, dz) || 1;
  e.leanDirX = dx / l; e.leanDirZ = dz / l;
  if (!e.tiltAxis) { e.tiltAxis = new THREE.Vector3(); e.pivot = new THREE.Vector3(); e.slideDir = new THREE.Vector3(); }
  e.tiltAxis.set(dz / l, 0, -dx / l);
  const hr = holeState.displayD / 2;
  const pd = Math.min(l, hr * 0.95, (e.len || e.size) * 0.5);
  e.pivot.set(e.leanFromPos.x + dx / l * pd, e.leanFromY, e.leanFromPos.z + dz / l * pd);
  e.pivotDist = pd;
  // バランスポイント: この角度まで傾いたら重心が支点を越えて倒れ切る
  // v18: 建物・住宅は長さ比の下限を 0.75 に揃える (startSwallow と同じ)
  const leanFloor = (e.kind === 'building' || e.kind === 'house') ? 0.75 : 0.55;
  e.leanBalance = (TILT_MAX[e.kind] || 1.0) *
    THREE.MathUtils.clamp(holeState.displayD / Math.max(e.len, holeState.displayD), leanFloor, 1) * 0.62;
  e.leanAngleBase = first ? 0 : (e.leanAngle || 0);
  e.leanProgBase = first ? 0 : (e.leanProg || 0);
}
export function startLean(e) {
  e.state = 'leaning';
  e.leanProg = 0;
  e.leanAngle = 0;
  aimLean(e, true);
  logSwallow(e, 'lean-start', { D: +holeState.displayD.toFixed(2) });
}
export function commitLean(e) {
  // v27: 確定直前の対角ゲート (入口の帯ゲートとの二重化)。入口を
  // 通った後に穴が育って帯1相当になった場合の即確定分岐や、倒れた
  // 物の再捕捉など、入口ゲートを経由しない確定がありうるため、
  // 確定の直前でも同じ幾何基準を確認する。
  // 収まらない場合は確定せず false を返し、呼び出し側 (updateLean)
  // は傾いたまま保持する (直立へは戻さない)
  // v28: 判定を fitsCutLoose (角の許容込み) に差し替える
  if (!fitsCutLoose(e)) { logSwallow(e, 'lean-gate-block'); return false; }
  const ang = e.leanAngle || 0;
  const angleBase = e.leanAngleBase || 0;
  const fromPos = e.leanFromPos.clone(), fromQuat = e.leanFromQuat.clone();
  const axis = e.tiltAxis.clone(), pivot = e.pivot.clone(), pivotDist = e.pivotDist;
  // startSwallow は現在の (傾いた) 姿勢で接地輪郭を測り直すため、
  // 静止姿勢で測った輪郭を退避して戻す
  const savedPts = e.basePts, savedRest = e.baseRestPen, savedHull = e.hullPts, savedHullRest = e.hullRest;
  startSwallow(e, false);
  if (savedPts) { e.basePts = savedPts; e.baseRestPen = savedRest; }
  if (savedHull) { e.hullPts = savedHull; e.hullRest = savedHullRest; }
  e.committed = true;
  e.fromPos.copy(fromPos); e.fromQuat.copy(fromQuat); e.fromY = fromPos.y;
  e.tiltAxis.copy(axis); e.pivot.copy(pivot); e.pivotDist = pivotDist;
  e.startTilt = Math.max(0, ang - angleBase);
  e.tiltMax = Math.max(e.startTilt + 0.12, e.tiltMax - angleBase);
  e.tipDur *= THREE.MathUtils.clamp((e.tiltMax - e.startTilt) / Math.max(0.2, e.tiltMax), 0.35, 1);
  e.tipM0 = 0.25;
  e.t = e.hangDur; // フェーズA は飛ばし、現在の傾きから倒れ込みへ
  logSwallow(e, 'commit', { ang: +ang.toFixed(2) });
  return true;
}
export function updateLean(e, dt) {
  const cov = coverageOf(e); // 覆われ率 (面積ベース)
  e.leanCov = cov;
  const jp = judgePos(e); // v15.1: 倒れた物は立っていた場所で判定
  const dx = holeState.pos.x - jp.x, dz = holeState.pos.z - jp.z;
  const dl = Math.hypot(dx, dz);
  // 穴が中心付近にあるときは方向が定まらないため facing は最大にする
  const facing = dl < 0.75 ? 1 : (dx / dl) * (e.leanDirX || 0) + (dz / dl) * (e.leanDirZ || 0);
  // 穴が育って帯1 (完全に収まる) になったら、傾いたまま倒し込みへ確定
  // v15.1 (項目1): ただし中心が開口の外にある間は確定させない
  const D = holeState.displayD;
  const fitW = e.fpW ?? e.size, fitL = e.fpL ?? e.len;
  const bigStruct = (e.kind === 'building' || e.kind === 'house');
  if (fitW <= D * RIM_IN && !(fitL > D && fitL <= D * 2.0) && (!bigStruct || fitL <= D * 1.05) && dl <= (D / 2) * RIM_IN) {
    e.leanProg = 1;
  }
  // v29: 車の縁ケースは、確定条件 (commitCovered) を満たした時点で
  // 傾きの蓄積 (leanProg) の完了を待たず即確定へ進む (間の圧縮)。
  // 確定の出口は従来どおり commitLean (対角ゲート込み) を使う
  if ((e.type === 'car' || e.kind === 'car') && commitCovered(e)) { if (commitLean(e)) return; }
  let rate = 0;
  if (facing > 0.25) {
    // v16: 進行速度に下限 (0.5) を設ける。旧実装は覆われ率が閾値付近
    // だと rate が 0 近くまで落ち、ビルの傾きが 10 秒級になる経路が
    // あった (監査の実測)。下限により最悪でも LEAN_TIME の 2 倍で
    // バランス点に達する (ビルで 2.8 秒が上限)
    const rawRate = (cov - COV_ENTER) / (COV_FULL - COV_ENTER);
    rate = rawRate <= 0 ? 0 : 0.65 + 0.35 * Math.min(1, rawRate); // v21: 下限 0.5→0.65 (通過する穴でもバランス点へ届かせる)
  }
  if (rate > 0 && e.leanProg < 1) {
    if (facing < 0.55 && (e.leanProg || 0) > 0.02) aimLean(e, false); // 穴が横へ回り込んだら照準し直す
    e.leanProg = Math.min(1, (e.leanProg || 0) + dt * rate / (LEAN_TIME[e.kind] ?? 0.7));
  }
  const ang = (e.leanAngleBase || 0) + ((e.leanProg || 0) - (e.leanProgBase || 0)) * (e.leanBalance || 0.5);
  e.leanAngle = ang;
  if (e.leanProg >= 1) {
    // v15.1 (項目1): 倒し込みの確定には支持条件が要る — 重心 (中心)
    // が開口の内側にあるか、覆われ率が COV_FULL 以上 (土台の大半が
    // 開口の上で支持を失っている) のどちらか。縁接触だけで進行が
    // 満ちた物は、傾いたまま保持する (覆われ直せば確定する)
    if (dl > (D / 2) * RIM_IN && cov < COV_FULL) e.leanProg = 0.99;
    else if (commitLean(e)) return;
    else e.leanProg = 0.99; // v27: 対角ゲートで確定できない間は傾いたまま保持する (直立へは戻さない)
  }
  // 姿勢適用: 静止姿勢を支点まわりに ang だけ回す (落下の B1 と同じ式。
  // 進行が止まれば姿勢もそのまま残る = 傾いたまま静止)
  _tiltQ.setFromAxisAngle(e.tiltAxis, ang);
  _q2.copy(_tiltQ).multiply(e.leanFromQuat);
  _pv.copy(e.leanFromPos); _pv.y = e.leanFromY;
  _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
  _pv.y = e.leanFromY - (e.pivotDist || 0) * Math.sin(ang) * 0.12;
  if (e.type === 'obj' || e.type === 'inst') {
    const lift = hullLiftGround(e, _pv, _q2); // v22: 厳密な地面拘束
    if (lift > 0.002) _pv.y += lift;
  }
  applyEdiblePose(e, _pv, _q2);
}
/* ---------- v18 (判断B): edge lean 全廃 ----------
 * v15 (項目3) で入れた「縁接触の傾き蓄積」は、帯の条件なく効いて
 * いたため、絶対に飲めない大きなビルでも縁に小さい穴が掛かると
 * 最大約2.3° (家は約4.6°) まで傾いて残る問題の原因だった
 * (holeio-video-analysis-2026-12-24.md の必須修正 #1)。
 * ユーザー判断 (2026-12-24): 「穴が小さくて全く飲み込めない物の
 * 下に穴が入っても、その物が動くのはおかしい」。v18 では edge lean
 * 経路そのものを全帯で廃止し、傾きは捕捉が始まった物 (帯1の縦落ち /
 * 帯2の lean / 倒れ候補の揺れ) だけに一本化した。帯3は完全に無反応。
 * clearEdgeLean はリセット経路 (ui.js) の後方互換のため残す
 * (フィールド初期化だけを行う) */
export function clearEdgeLean(e, restorePose) {
  e.edgeLean = 0; e.edgeSnap = null; e.edgeCov = null;
  if (restorePose && (e.type === 'obj' || e.type === 'inst')) {
    const o = edibleTransform(e);
    _pv.set(e.pos.x, o.position.y, e.pos.z);
    applyEdiblePose(e, _pv, e.baseQuat);
  }
}
