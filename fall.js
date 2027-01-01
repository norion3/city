// fall.js — 落下のコア (開始・終了・キャンセル・全経路ディスパッチ)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { _zeroM4, edibles } from './edibles.js?v=58';
import { simTime } from './traffic.js?v=58';
import { EAT_C, EAT_P, HOLE_DMAX, applyHoleScale, holeState, pitDepthFor } from './hole.js?v=58';
import { sfxGrowthCheck } from './audio.js?v=58';
import { COV_ENTER, DROP_G, FALL_PROFILE, LEAN_FRAC, SINK_MARGIN, TILT_MAX, _leanQ, _probeQ, _pv, _q2, _qInv, _tiltQ, edibleTransform, fallClassOf, fallSplitOf, fallTotalOf, logSwallow } from './fall-shared.js?v=58';
import { setupBldFall, updateBldFall } from './fall-building.js?v=58';
import { startCarTip, updateCarTip } from './fall-car.js?v=58';
import { bldCanComplete, carFitsCutUpright, carTipReady, coverageOf, fitsCutLoose, holeSupports, judgePos, poleFitsCut, sinkSoundTry, tipExtentTowardHole } from './fall-gates.js?v=58';
import { startPoleVert, startVerticalDrop, updateSwallowVertical } from './fall-vertical.js?v=58';
import { applyDepthFade, applyEdiblePose } from './fall-pose.js?v=58';
import { RIM_IN, _bpV, computeBasePts, hullLiftGround, measureFall, measureFootprint } from './fall-geom.js?v=58';
import { TOPPLE_TIME, applyRestLift, resetWobble, restVisibleSink, startLean, startTopple, updateLean, updateTopple, wobbleEdible } from './fall-lean.js?v=58';
import './fall-probes.js?v=58';

// v6: 大物 (house/building) の同時落下開始をずらすための最終開始時刻
export let lastLargeSwallowT = -10;
// 倒れ方向・支点・滑り込みを「現在の穴位置」から計算する。開始時に加えて、
// フェーズA（角度が小さい間）は毎フレーム呼び直して穴の移動に追従させる。
// 支点は対象自身の穴側の足元端（中心から len/2 まで）。v4.2 では支点を穴の
// 縁まで取ることがあり、対象の外側を支点に「持ち上がってから沈む」動きに
// なっていた（実機で「吸い込まれる」違和感の主因）。
export function aimSwallow(e) {
  const dx = holeState.pos.x - e.fromPos.x, dz = holeState.pos.z - e.fromPos.z;
  const l = Math.hypot(dx, dz) || 1;
  e.tiltAxis.set(dz / l, 0, -dx / l);
  const hr = holeState.displayD / 2; // v13 総点検: 判定は見た目の穴 (displayD) に揃える
  if (e.catchMode) {
    // v11 引っかかり帯: 「端から入る」倒し込みにする。支点は対象の長軸
    // 方向の遠側リム接点、傾き軸は長軸に直交する水平軸。穴への接近方向で
    // 倒すと、長い物は横向きのまま沈んで両端が開口の外の地面を貫く
    // (実測: タンクで最大 2.47m)。長軸方向へ倒せば、開口の外へ出た尾側は
    // 持ち上がり、頭側は弧を描いて開口内へ落ち込む
    const u = _bpV.set(1, 0, 0).applyQuaternion(e.fromQuat); u.y = 0;
    if (u.lengthSq() < 1e-6) u.set(dx / l, 0, dz / l); else u.normalize();
    // v12: 倒れた物は、横たわった長軸 (倒れた向き) がそのまま長軸になる。
    // ローカル X 軸ではなく「穴→物」の向きを尾側として使う
    if (e.toppled) u.set(e.fromPos.x - holeState.pos.x, 0, e.fromPos.z - holeState.pos.z).normalize();
    // u を「穴中心→対象中心」(尾側) の向きに揃える
    if (u.x * -dx + u.z * -dz < 0) u.negate();
    e.pivot.set(holeState.pos.x + u.x * hr, e.fromY, holeState.pos.z + u.z * hr);
    e.pivotDist = Math.hypot(e.fromPos.x - e.pivot.x, e.fromPos.z - e.pivot.z);
    e.tiltAxis.set(-u.z, 0, u.x);
    e.slide = 0;
    e.slideDir.set(dx / l, 0, dz / l);
    return;
  }
  const pd = Math.min(l, hr * 0.95, e.len * 0.5);
  e.pivot.set(e.fromPos.x + dx / l * pd, e.fromY, e.fromPos.z + dz / l * pd);
  // v9: 独立した滑り込み (中心への引き寄せ) は全廃。水平移動は支点回転の
  // 弧から生まれる分だけにする (「吸われる」感の主因だったため)。
  // pivotDist (支点→中心の水平距離) は、倒れ込み時の浮き上がり量
  // (= pivotDist × sin(傾き)) の相殺計算に使う
  e.pivotDist = pd;
  e.slide = 0;
  e.slideDir.set(dx / l, 0, dz / l);
}
export function startSwallow(e, catchMode = false, vertical = false) {
  e.__t0 = simTime; // v14 検証用
  e.state = 'swallowing';
  e.bldFall = false; e.bldPhase = null; // v20: 建物専用経路 (setupBldFall で立てる)
  e.edgeLean = 0; e.edgeSnap = null; // v18: edge lean 全廃後もフィールドは初期化しておく (残置参照用)
  e.catchMode = catchMode; // v11: 引っかかり帯 (比率 1.0〜1.3) の落下か
  e.vertical = !!vertical; // v13: 帯1は縦落ちパス (updateSwallowVertical)
  e.smallProp = false; // v16.1: 縦落ちブロック内で再判定する
  e.held = false; e.holdT = 0; e.extraTip = 0; e.penNow = 0;
  e.restLift = 0; // v15.2: 静置リフト (穴が離れた間に地面へ残す補正量)
  e.supPrev = true; e.unsupT = 0; e.rebasedAway = false; // v15.3: 支持喪失の精算用
  e.tipSinkT = 0; e.dropSinkT = 0; // v15.3: 沈降時計 (傾き時計とは分離)
  e.sinkCommit = false; e.sinkSounded = false; // v15.4: 沈降の確定と発音 (1落下につき1回)
  e.vertVisPrev = null; e.vertSettle = null; e.b2StallT = 0; e.dropSinkPrev = 0; e.waitT = 0; // v23: 後退判定・静置・停滞決着・wait 決着の初期化
  e.carTip = false; e.carTipPhase = null; e.tipT = 0; e.tipAng = 0; e.vertStallT = 0; // v24: 車の縦倒し経路と drop 停滞決着の初期化
  e.poleVert = false; // v26: ポール類のまっすぐ沈下 (確定後は出口なし) の初期化
  e.dropTiltFit = 1; e.dropForceSink = false; e.dropCurvePow = 1.6; // v28: drop の拘束逃がし状態 (傾き係数・強制進行) と沈下カーブ指数 (ポールは startPoleVert で前倒しに上書きする)
  e.phaseT = 0; // v16 (監査 F-中8): フェーズ時計の初期化漏れ (前回の落下の残値で contact/tip が途中から始まる経路があった)
  e.fallProf = FALL_PROFILE[fallClassOf(e)] || FALL_PROFILE.prop; // v16 (F-中8): クラスを落下開始時に確定し全経路で共有する (従来は縦落ち分岐でしか設定されず、帯2 の tipSinkAt が前回値/既定値を引いていた)
  e.tipSinkDur = 0; // v15.4: vertTip の沈降時計の長さ (確定時に決める)
  e.committed = false; e.startTilt = undefined; // v14 (方式c): commitLean が立てる
  e.t = 0;
  e.holeStartX = holeState.pos.x; // v6: フェーズBの穴追従ドラッグの基準
  e.holeStartZ = holeState.pos.z;
  if (e.kind === 'house' || e.kind === 'building') lastLargeSwallowT = simTime;
  // v16: フェーズ時間は FALL_TOTAL (クラス別総時間) の配分から割り当てる。
  // 旧実装の「比率 (size/D)・中心ボーナス・catchMode による増減」は、
  // 同じ物でも穴の直径で総時間が勝手に変わる原因だったため廃止した
  // (直径依存は配分の中で吸収する。監査 F-中3/F-中7)
  const FT16 = fallTotalOf(e), FS16 = fallSplitOf(e);
  let hangDur = FT16 * FS16.hang;
  let tipDur = FT16 * FS16.tip;
  e.hangDur = hangDur;
  e.tipDur = tipDur;
  // v13: 落下加速度はクラス別の倍率 (軽い物は速く、重い物は重く)
  e.dropG = DROP_G * ((FALL_PROFILE[fallClassOf(e)] || FALL_PROFILE.prop).gScale || 1);
  e.dur = hangDur + tipDur; // 参考値 (実際の総時間は B2 の重力計算で決まる)
  // B1 の Hermite 補間の開始勾配: フェーズA末尾の角速度 (tiltMax×LEAN/hangDur)
  // と B1 入口の角速度が一致するようにする (接続点のポップ防止)
  e.tipM0 = THREE.MathUtils.clamp(LEAN_FRAC * tipDur / ((1 - LEAN_FRAC) * hangDur), 0, 1.2);
  e.dropStarted = false; // B2 (落下) に入ったか。落下音のトリガーにも使う
  // 最大傾斜: 長い物ほど抑える（遠端が大きく振れて隣接物にめり込むのを防ぐ）。
  // v5: 下限 0.35→0.55。本家建物は 30〜55° 傾くが、従来は実効 14〜28° に潰れていた
  // v18: 建物・住宅は下限を 0.75 へ上げる。縁えぐり型の倒れ込みが
  // 「長さ比」で 25° 程度に潰れると本家の約45°に届かないため
  const tiltFloor = (e.kind === 'building' || e.kind === 'house') ? 0.75 : 0.55;
  e.tiltMax = (TILT_MAX[e.kind] || 1.0) *
    THREE.MathUtils.clamp(holeState.displayD / Math.max(e.len, holeState.displayD), tiltFloor, 1);
  if (catchMode) {
    // v11: 端から入るには、B2 開始時点で長軸の水平投影が開口に収まる
    // 角度まで倒れている必要がある (不足すると両端が開口の外で沈む。
    // 実測: タンク tiltMax 0.5 では投影 3.76m > 開口 3.65m で 1.25m 貫通)
    const fit = Math.acos(Math.min(1, holeState.displayD / (Math.max(e.len, e.size) * 1.08)));
    e.tiltMax = Math.min(1.0, Math.max(e.tiltMax, fit + 0.1));
  }
  if (e.type === 'car') { e.car.dead = true; e.car.speed = 0; }
  if (e.type === 'walker') { e.walker.swallowing = true; e.walker.action.paused = true; }
  if (e.type === 'animal') {
    e.animal.swallowing = true;
    if (e.animal.walkAct) e.animal.walkAct.paused = true;
    if (e.animal.idleAct) e.animal.idleAct.paused = true;
  }
  // 演出は「開始時の姿勢からの絶対補間」で行う（増分積算だと姿勢が漂うため）
  const o = edibleTransform(e);
  e.fromPos = e.pos.clone();
  e.holeBaseX = holeState.pos.x; e.holeBaseZ = holeState.pos.z; // v17: 壁クランプ書き戻しの凍結判定用
  e.fromQuat = o.quaternion.clone();
  e.fromY = o.position.y;
  computeBasePts(e); // v11: 静止姿勢のうちに接地輪郭を実測する
  if (!e.tiltAxis) { e.tiltAxis = new THREE.Vector3(); e.pivot = new THREE.Vector3(); e.slideDir = new THREE.Vector3(); }
  aimSwallow(e);
  // v12: 沈下量は「物の高さ分＋余裕」だけでは足りない。本家の録画では物は
  // 地面の下へ実距離を落ち続け、深さに応じて暗く・小さく見えて消える。
  // ピットの深さに連動した追加の落下距離を付け、上端が fadeDepth まで
  // 沈んだ時点で暗転がほぼ完了し、その直後に消去する。倒れた物は横倒しの
  // 垂直寸法 (toppleVert) を高さとして使う
  e.vertH = e.toppled ? (e.toppleVert || e.size) : e.height;
  const margin = SINK_MARGIN[e.kind] ?? 0.4;
  e.fadeDepth = THREE.MathUtils.clamp(pitDepthFor(holeState.displayD) * 0.8, 1.2, 12); // v17: 器化 (ピット深さ上限の拡大に連動)
  e.sinkTotal = e.vertH + margin + Math.max(0, e.fadeDepth + 0.35 - margin);
  // v10: B2 落下時間の見込み (穴追従ドラッグの正規化に使う。実際の落下
  // パラメータは B2 開始時に確定した支点で再計算する)
  {
    const settle0 = (e.pivotDist || 0) * Math.sin(e.tiltMax) * 0.12;
    const w1 = e.tiltMax * (1 - LEAN_FRAC) * 2.2 / e.tipDur;
    const v0 = THREE.MathUtils.clamp(
      0.5 * (e.pivotDist || 0) * w1 * Math.cos(e.tiltMax), 0.5, 6.5);
    const dist0 = Math.max(0.3, e.sinkTotal - settle0);
    const g0 = e.dropG || DROP_G;
    e.dropDurEst = (Math.sqrt(v0 * v0 + 2 * g0 * dist0) - v0) / g0;
  }
  if (e.kind === 'house' || e.kind === 'building') {
    // v20: 家・ビルは専用経路 (bldFall: 軽量物理モデル) へ一本化
    // する。帯1 の縦落ち (vertTip) も帯2 の lean→B2 も建物には
    // 使わない (setupBldFall が e.vertical を false に戻す)
    setupBldFall(e);
  } else if (vertical) {
    // v13 縦落ちの初期化。比率は「黒い開口 (リング内側 = 0.86D)」基準で
    // 数える (ユーザーの比率の話は開口に対してのもの)。比率 0.5 以下は
    // 接触なしの真っ直ぐな縦落ち、1 に近づくほど縁接触が濃くなる
    const D0 = holeState.displayD;
    const prof = FALL_PROFILE[fallClassOf(e)] || FALL_PROFILE.prop;
    e.fallProf = prof;
    const openD = Math.max(0.5, D0 * RIM_IN);
    const vratio = (e.fpW ?? e.size) / openD;
    e.vertRatio = vratio;
    const cRaw = THREE.MathUtils.clamp((vratio - 0.5) / 0.45, 0, 1);
    const bandScale = D0 < 3.5 ? 1.15 : D0 > 9 ? 0.85 : 1; // 穴サイズ帯補正
    e.contactC = Math.min(1, cRaw * prof.contact * bandScale);
    // v16: 接触フェーズの長さも FALL_TOTAL の tip 配分から決める (旧式は
    // プロファイル係数の独立式で、総時間と無関係に長くなり、移動する
    // 穴では確定判定の時点で穴が進みすぎて小物が落ち切らなかった)
    e.contactDur = e.contactC > 0.02 ? Math.max(0.03, fallTotalOf(e) * fallSplitOf(e).tip * (0.35 + 0.65 * e.contactC)) : 0;
    e.contactTilt = prof.contactTilt * (0.35 + 0.65 * e.contactC);
    e.contactSink = e.contactC * 0.16 * e.vertH;
    e.vertLean = prof.lean;
    e.hangDur *= 0.7; // 縦落ちは引っかかりを短めに (爽快感優先)
    e.vertAnchor = e.fromPos.clone();
    // 縁接触の支点 (開始時点の穴に対するリム点)。接触中は現在の穴位置で
    // 支点を組み直すため、方向 (穴→物) だけを保持する
    if (!e.contactRim) e.contactRim = new THREE.Vector3();
    e.contactRim.set(-e.slideDir.x, 0, -e.slideDir.z);
    if (!e.contactPivot0) e.contactPivot0 = new THREE.Vector3();
    e.contactPivot0.set(
      e.holeStartX + e.contactRim.x * (D0 / 2), e.fromY,
      e.holeStartZ + e.contactRim.z * (D0 / 2));
    e.vertPhase = 'hang';
    e.vertSink = 0; e.vertVel = 0;
    // v15 (項目2): 家・ビルは帯1でも「穴の中心で直立のまま沈む」縦落ちに
    // しない。実機で緑屋根の家・赤屋根の小屋が中心上に直立沈降して見えた
    // 原因は (1) 縦落ちの傾きが lean 0.06〜0.08rad しかなく、接触の傾きも
    // sin 波で直立へ戻る (2) 沈降フェーズの弱い中心寄せ (0.35R) が穴の
    // 移動と合成され「中心に置かれた」見た目になる、の2点 (再現実測:
    // 沈下2m時点で傾き 0.056rad / 穴を横へ動かすと家が 1.26m 追従)。
    // v19: 家・ビルは上の分岐で bldFall へ回るため、ここ (縦落ち) には
    // 到達しない。v15〜v18 の vertTip (縁支点で傾けながら沈む方式) は
    // 「確定後は穴が離れても沈み切る」設計が実機FB (穴のない地面への
    // 沈み込み) と衝突したため廃止した
    e.vertTip = false;
    // v16.1 (ユーザー実機FB 2026-12-24): 小物は「穴が真下に来た瞬間に
    // 吸い込まれている」のが正しい姿で、半分落ちかけて元に戻る動きは
    // 違和感しか残らない。対象は prop クラス・高さ 2m 以下 (FALL_TOTAL
    // の高さ延長が付かない基礎値 0.32s 級) ・幅 1.6m 以下の物に限り、
    // 接触/傾き待ちを挟まず、確定したら通過中でも吸い込み切る
    // (updateSwallowVertical の hang/wait/drop で分岐)
    e.smallProp = fallClassOf(e) === 'prop'
      && (e.height || 0) <= 2.0 && (e.fpW ?? e.size ?? 99) <= 1.6;
    // v17 (FB項目1/3): ポール類の二値化の開始側。開口に収まる細い
    // ポール (高さ 3.2m 以下) は小物と同じ即吸い込み扱いにし、接触
    // フェーズと予備傾きを挟まない。街灯のような背の高いポールは
    // hang を長めに取り、確定判定 (hang 終了時の覆い) の時点で穴が
    // 抜けていれば落ちない — 「一瞬通っただけでは落ちない」線引きを
    // 持続時間で作る
    if (fallClassOf(e) === 'pole') {
      const openD17 = Math.max(0.5, holeState.displayD * RIM_IN);
      if ((e.fpW ?? e.size ?? 99) <= openD17 && (e.height || 0) <= 3.2) {
        e.smallProp = true;
        e.contactDur = 0;
        e.vertLean = 0;
      } else if ((e.height || 0) > 3.2) {
        e.hangDur *= 1.6;
      }
    }
    // v27: 小物の対角ゲート。即時吸い込み (smallProp) の確定条件は
    // 中心条件のみで、対角がカット円 (0.97D) を超える細長い小物
    // (ベンチ等、実測で 0.1〜0.2m 級の超過) でも落ちていた。対角が
    // 収まらない物は smallProp 扱い自体を外し、通常の厳格確定
    // (commitCovered) へ落とす
    // v28: 判定を fitsCutLoose (角の許容込み) に差し替える
    if (e.smallProp && !fitsCutLoose(e)) e.smallProp = false;
    // v28 (P4): 車は中心が既に開口内にある場合、hang/contact/wait を
    // 経ずに drop へ直行する (中心が入ってから沈下ゼロで傾くだけの
    // 「考え込む」時間をなくす。実測は駐車 SUV)。縁で掛かった場合
    // (中心が開口外) だけ従来の前段階を残す。帯1 の車は上流の
    // carFitsCutUpright ゲートで直立のまま収まることが担保されて
    // いる。対象は走行車 (type 'car') と駐車車 (kind 'car') の両方
    if (e.type === 'car' || e.kind === 'car') {
      const jpC = judgePos(e);
      const hrC = holeState.displayD / 2;
      if (Math.hypot(jpC.x - holeState.pos.x, jpC.z - holeState.pos.z) <= hrC * RIM_IN) {
        e.sinkCommit = true;
        e.vertPhase = 'drop';
        e.vertSink = 0;
        startVerticalDrop(e);
        sinkSoundTry(e);
        logSwallow(e, 'car-direct-drop', { D: +holeState.displayD.toFixed(2) });
      }
    }
  }
  logSwallow(e, 'start', { D: +holeState.displayD.toFixed(2) });
}
// フェーズAの間に穴が離れた場合: 落ちずに元の姿勢へ戻す（穴が無い場所で
// 対象だけが沈む違和感の対策）
export function cancelSwallow(e) {
  logSwallow(e, 'cancel', { tIn: +(simTime - (e.__t0 || simTime)).toFixed(2) });
  e.sinkSounded = false; e.sinkCommit = false; // v16: 取りやめた落下の発音状態は残さない
  e.bldFall = false; e.bldPhase = null; // v19
  e.state = 'idle';
  e.t = 0;
  e.restLift = 0; // v15.2
  e.supPrev = true; e.unsupT = 0; e.rebasedAway = false; // v15.3
  e.vertical = false;
  applyDepthFade(e, 1); // v13 総点検: 沈下途中で取りやめた場合、深度フェードが
  // かかったまま姿勢だけ戻り「暗いまま立つ」不具合があったため明示的に解除
  _pv.copy(e.fromPos); _pv.y = e.fromY;
  applyEdiblePose(e, _pv, e.fromQuat);
  if (e.type === 'car') e.car.dead = false;
  if (e.type === 'walker') { e.walker.swallowing = false; e.walker.action.paused = false; }
  if (e.type === 'animal') {
    e.animal.swallowing = false;
    if (e.animal.walkAct) e.animal.walkAct.paused = false;
    if (e.animal.idleAct) e.animal.idleAct.paused = false;
  }
}
export function freezeAsRest(e) {
  // v23: 現在の描画姿勢をそのまま新しい静止姿勢として確定する
  // (傾き残りの静止)。直立復元は絶対にしない。確定前に地面拘束で
  // 表面へ寄せ、傾いた姿勢のまま地面に乗った形で固定する。
  // 姿勢を新しい立ち姿勢とするため baseQuat / pos を更新し、
  // 接地輪郭・ハルは次回開始時に測り直す (null 化)
  const o = edibleTransform(e);
  _pv.copy(o.position);
  const lift = hullLiftGround(e, _pv, o.quaternion);
  if (lift > 0.002) _pv.y += lift;
  applyEdiblePose(e, _pv, o.quaternion);
  e.state = 'idle'; e.mode = null; e.phase = null;
  e.vertical = false; e.smallProp = false;
  e.vertPhase = undefined; e.vertSink = 0; e.vertVel = 0; e.dropT = 0; e.dropSinkT = 0; e.tipSinkT = 0;
  e.phaseT = 0; e.unsupT = 0; e.rebasedAway = false; e.supPrev = true; e.restLift = 0;
  e.committed = false; e.held = false; e.holdT = 0; e.t = 0; e.b2StallT = 0;
  e.sinkCommit = false; e.sinkSounded = false; e.holeDist0 = 0;
  e.bldFall = false; e.bldPhase = null;
  e.carTip = false; e.carTipPhase = null; // v24
  e.poleVert = false; // v26
  applyDepthFade(e, 1);
  e.baseQuat.copy(o.quaternion);
  e.pos.copy(o.position);
  e.basePts = null; e.hullPts = null; e.hullRest = null;
}
export function settleCancel(e) {
  // v23: 確定前の取りやめでも、傾きが見えている物は直立へ戻さない。
  // 現在の傾きのまま静止させる (freezeAsRest)。実質無姿勢の物と、
  // 姿勢をドライバ側 (traffic / walkers / animals) が管理する移動体は
  // 従来どおり cancelSwallow で静かに戻す
  if (e.type === 'car' || e.type === 'walker' || e.type === 'animal') { cancelSwallow(e); return; }
  const o = edibleTransform(e);
  _probeQ.copy(o.quaternion).multiply(_qInv.copy(e.baseQuat).invert());
  const tilt = 2 * Math.acos(Math.min(1, Math.abs(_probeQ.w)));
  if (!(tilt >= 0.02)) { cancelSwallow(e); return; }
  logSwallow(e, 'cancel-rest', { tilt: +tilt.toFixed(3) });
  freezeAsRest(e);
}
export function exitVertDrop(e) {
  // v23: 確定した縦落ちの中止出口。直立復元は絶対にしない。
  // 現在の描画姿勢 (直前フレームに適用済みのもの) を捕捉し、
  // vertPhase 'rest' (傾き残りの静止) へ移る。発音済みフラグは
  // v15.3/v16 の精算仕様に合わせ戻す (静置した物が穴に戻って
  // 落ち直すときは新しい落下として鳴る。S39 で確認済みの挙動)
  const o = edibleTransform(e);
  if (!e.vertRestPos) { e.vertRestPos = new THREE.Vector3(); e.vertRestQuat = new THREE.Quaternion(); }
  e.vertRestPos.copy(o.position);
  e.vertRestQuat.copy(o.quaternion);
  e.vertSettle = null;
  e.dropForceSink = false; // v28: 強制進行は drop 中だけの状態。静止へ移るときに戻す (再開時は逃がしからやり直す)
  e.vertPhase = 'rest';
  e.unsupT = 0;
  e.sinkSounded = false;
  logSwallow(e, 'vert-rest', { sink: +e.vertSink.toFixed(2), total: +e.sinkTotal.toFixed(2) });
}
export function finishSwallow(e) {
  // v15.4: 確定した落下の音は完了時にも最終試行する (沈降中の
  // 再試行でも鳴らせなかった場合の保険。それ以外では鳴らない)
  if (e.sinkCommit && !e.sinkSounded) sinkSoundTry(e);
  logSwallow(e, 'gone', { tIn: +(simTime - (e.__t0 || simTime)).toFixed(2) });
  e.state = 'gone';
  // 成長: 面積に (size/2)^EAT_P × EAT_C を加算（最大径でクランプ）
  // v17 (FB項目5): 成長カーブにサイズ帯ごとの「壁」を作る。増分へ
  // 現在の直径帯の係数を掛け、帯が上がるほど同じ物を飲んでも
  // 育ちにくくする (総量ではなく帯の区切りで緩やかにする方針。
  // 成長前倒しは過去に不採用)。到達可能性は町の全対象での貪欲
  // シミュレーションで確認する (ハーネス外の計測メモ参照)
  const Dnow = holeState.diameter;
  // v53 (最終形の土台, ユーザー決定 2027-01-01): 1回の試合を3分とし、
  // 成長の弧が3分に収まるよう帯係数を引き上げた (換算曲線のみの変更。
  // 物ごとの成長値 (size/2)^EAT_P・最大径 34m・開始径は不変)。狙いは
  // 「序盤 (最初の節目 D2 付近) の体感は現行に近く、中盤以降を圧縮」。
  // 効率プレイの貪欲モデル実測 (同一プローブ, v50 従来法則 → v53):
  //   D15.5 (skyD が飲める) 157〜172s → 86.2s (目標 1:20 前後)
  //   D27.3 (megaTorre が飲める最小) 228〜247s → 110.1s (目標 2:00 前後)
  //   D34 (最大) 294〜296s → 138.1s (目標 2:20 前後)
  //   D2 (最初の節目) 9.9〜11.6s → 8.9s (現行とほぼ同じ)
  // 貪欲モデルは経路の当たり外れで後半の到達が大きく揺れる (候補3の
  // 測定では 72/92/107 の速い実行と D12 で失速する実行が同居した)。
  // 採用した候補2は、完走した実行で3目標全てに最も近かった構成。
  // AI 5人との取り合いが入る段階で、6つの前提で測り直して微調整する
  const bandF = Dnow < 3 ? 1.25 : Dnow < 5 ? 1.90 : Dnow < 9 ? 1.95 : Dnow < 14 ? 1.85 : Dnow < 20 ? 1.35 : Dnow < 26 ? 1.10 : Dnow < 31 ? 0.95 : 0.85;
  const add = Math.pow(e.size / 2, EAT_P) * EAT_C * bandF;
  const maxArea = Math.PI * (HOLE_DMAX / 2) * (HOLE_DMAX / 2);
  holeState.area = Math.min(maxArea, holeState.area + add);
  holeState.eaten++;
  applyHoleScale();
  sfxGrowthCheck(); // v9: 成長の節目で小さな確認音
  if (e.type === 'inst') {
    for (const p of e.parts) { p.im.setMatrixAt(e.index, _zeroM4); p.im.instanceMatrix.needsUpdate = true; }
  } else if (e.type === 'car') {
    applyDepthFade(e, 1); // v10: 補充時に暗いまま戻らないよう深度フェード解除
    e.car.obj.visible = false;
    e.car.respawnT = 6; // テスト版仕様: 6秒後にマップ端から補充
  } else if (e.type === 'walker') {
    applyDepthFade(e, 1);
    e.walker.obj.visible = false;
    e.walker.dead = true; e.walker.swallowing = false;
    e.walker.respawnT = 5; // テスト版仕様: 5秒後に歩道ループへ補充
  } else if (e.type === 'animal') {
    applyDepthFade(e, 1);
    e.animal.obj.visible = false;
    e.animal.dead = true; e.animal.swallowing = false;
    // v15.1 (項目7): 動物は補充しない。吸い込まれたら他の吸い込み対象と
    // 同じく消えたままにする (実機: 公園の動物が無限に湧き直していた)。
    // 復帰はリセット時のみ (resetTown が respawnAnimal で戻す)。
    // 車 (6秒) と歩行者 (5秒) の補充は従来仕様のまま変えていない
    e.animal.respawnT = 0;
  } else {
    e.obj.visible = false;
  }
}
/* ---------- v11: 縁すり抜け対策 (支持率ゲート + 引っかかり帯) ---------- */
// 実機指摘: 穴より少し大きい物や縁にまたがった物が、穴の縁をすり抜けて
// 消えて見える。原因は落下中の「一律の沈下」: 開口の外側で地面に乗っている
// 部分まで真下へ沈むため、地面に切り取られる形で消えていく (実測:
// タンクを縁にまたがらせると底面が最大 0.45m 地面下へめり込んだ)。
// 対策:
//   1. 支持率ゲート: 実ジオメトリの接地輪郭点 (computeBasePts) のうち
//      「開口の外で地面に乗っている」点の割合 (支持率) を毎フレーム測り、
//      B2 (沈下) では支持率が高い間は落下時計を止めて支点まわりの倒れ込み
//      だけを進める。倒れるにつれて外側の点が地面から浮き、支持率が下がって
//      初めて沈み始める =「縁に引っかかって傾き、重心が開口側へ移った
//      ときにだけ落ちる」。入り切らない物は縁に乗ったままになる
//   2. 引っかかり帯 (catch): 比率 1.0〜1.3 の物は、中心が開口内へ十分
//      入ったときだけ、遠側のリム接点を支点に倒れ込む落下を開始する
// 輪郭は全頂点の XZ 投影の外形から取る (computeBasePts 参照)。めり込み
// (pen) と支持は「静止時の高さからどれだけ沈んだか」の相対量で測るため、
// ao 系など原点が垂直中心にあり形状の下半分が地中にあるモデルでも、
// 静止時に埋まっている分は数に入らない
export const S_MAX = { building: 0.5, house: 0.42 }; // これを超える支持率では沈まない
export function updateSwallow(dt) {
  // v13 総点検: 判定は論理直径でなく見た目の直径 (displayD) で行う。
  // 成長直後は論理値だけが先に大きくなり、見た目より大きい穴として
  // 判定して「まだ小さい穴に物が落ちる」ずれがあった
  const hr = holeState.displayD / 2;
  const D = holeState.displayD;
  for (const e of edibles) {
    if (e.state === 'toppling') { updateTopple(e, dt); continue; }
    if (e.state === 'leaning') { updateLean(e, dt); continue; } // v14 (方式c)
    if (e.state === 'idle') {
      const jp = judgePos(e); // v15.1: 倒れた物は立っていた場所で判定
      const dx = jp.x - holeState.pos.x, dz = jp.z - holeState.pos.z;
      const dist = Math.hypot(dx, dz);
      // v12: 可否判定は def の代表寸法でなく実測フットプリント (fpW) で
      // 行う。近づいた物だけ実測する (コストは対象が近いときだけ)
      if (dist < hr + e.len + 3) measureFootprint(e);
      const fitW = e.fpW ?? e.size;
      const fitL = e.fpL ?? e.len;
      const isStatic = (e.type === 'obj' || e.type === 'inst');
      // v12: 帯分け (静止物)。1=そのまま落ちる / 2=縁キャッチ (長軸を
      // 向けて滑り込ませる。本家の「端から寄せて倒し込む」挙動) /
      // 3=入らない (揺れ・倒れのみ)。移動体 (車・歩行者・動物) は従来の
      // size 判定のまま (帯 1 相当) にして v11 の挙動を壊さない
      let band = 0;
      if (isStatic) {
        // v13: 帯1 (縦落ち) は「黒い開口 (リング内側 = 0.86D) に収まる物」
        // だけにする。開口より広い物が真っ直ぐ沈むと青リングを貫いて
        // 見えるため、帯2 (縁キャッチ→倒し込み) へ回すのが正しい
        // v14 (項目4): 大型構造物 (建物・住宅) は長軸が穴の2倍を超える
        // 間は帯1にも帯2にも入れない (帯3で穴の成長を待つ)。従来は
        // fitL > 2D の棟が「細くて長い物」として帯1に入り、傾きかけた
        // 後に直立へ戻って真っ直ぐ沈む「エレベーター落下」になっていた。
        // 帯1に入る大型構造物は fitL ≤ D×1.05 のものだけにする
        const bigStruct = (e.kind === 'building' || e.kind === 'house');
        // v15 (項目6): 帯の絶対条件 — 長軸 (fpL) が穴径の 2 倍を超える物は
        // 帯3 とし、どの経路でも絶対に飲み込まない。従来この条件は
        // 建物・住宅だけにあり、(i) 静止物の帯1 判定は !(D < fpL <= 2D) の
        // 抜け道で fpL > 2D でも素通りし、(ii) 帯2 の fitW 単独条件も
        // fpL を見ず、(iii) 移動体 (車両) は fitW (車幅) だけで帯1 に
        // 入っていた。実機では D≈3.5 の穴に長さ 8.5m のスクールバスが
        // 車幅 2.5m 弱で帯1 に入り、縦落ちで飲み込まれた (経路 iii)
        if (fitL > D * 2.0) band = 3;
        else if (fitW <= D * RIM_IN && !(fitL > D && fitL <= D * 2.0) && (!bigStruct || fitL <= D * 1.05)) band = 1;
        else if (fitW <= D * 1.3 || (fitW <= D && fitL <= D * 2.0)) band = 2;
        else band = 3;
        // v27: 帯2 lean の対角ゲート。lean 経路は入口 (覆われ率) と
        // 確定 (commitLean) のどちらも対角を見ておらず、対角が
        // カット円 (0.97D) を超える物 (実測例: magStand 対角 3.75m が
        // D≈2.7m) でも倒し込んで完落させていた (実機FB 2026-12-28)。
        // 車 (carFitsCutUpright)・ポール (poleFitsCut) と同じ幾何
        // 基準を lean の入口にも適用し、収まらない物は帯3 (傾き・
        // 揺れ・音の全て無反応) にする。建物・住宅は bldFall の
        // 設計判断 (支持・重心で決める) のため対象外
        // v28: 判定を fitsCutLoose (角の許容込み) に差し替える
        if (band === 2 && !bigStruct && !fitsCutLoose(e, D)) band = 3;
      } else if (fitL > D * 2.0) band = 3; // v15 (項目6): 移動体も同じ絶対条件を適用する
      else if (fitW <= D) band = 1; // 移動体は従来どおり size 判定 (帯1相当)
      // v24: 車 (駐車・走行とも) の入口を幾何条件へ揃える。直立の
      // まま切り抜き円 (0.97D) に収まらない車は、上の帯判定では
      // 帯1/帯2 に入ってしまい、「確定して音は鳴るが物理的に沈め
      // ない」範囲 (0.97D < fpL <= 2D) で揺れ・傾き・停滞が起きて
      // いた (実機FB)。収まらない車は、縦倒し経路 (carTip) の
      // 入口条件を満たす場合だけそちらへ入れ、それ以外は帯3
      // (音・揺れ・傾きの全て無反応) にする
      let carTipStarted = false;
      if ((e.type === 'car' || e.kind === 'car') && !carFitsCutUpright(e, D)) {
        if (!e.toppled && carTipReady(e, D)) { startCarTip(e); carTipStarted = true; }
        else band = 3;
      }
      // v17 (FB項目1/3): ポール類 (信号機・街灯・標識など fallClassOf
      // が pole になる静止物) は帯2の傾き (lean) 経路へ入れない。
      // 従来はアーム等の張り出しで fpW が開口を超えると帯2へ回り、
      // かすり接触で傾いて音まで鳴り、確定後は支持ゲートと壁クランプ
      // の書き戻しで引きずられた (実機 v1 の 1-a〜1-d)。ポール類は
      // 中心が開口内に入ったときだけ捕捉し、それ以外 (縁かすり) は
      // 傾き・縁傾き・揺れ・音の全てを出さない二値の扱いにする。
      // v26: 捕捉経路は縦落ちパスのまっすぐ沈下 (poleVert) へ
      // 一本化した (下の poleDone 節。開始後の細部は startPoleVert 側)
      // 注意: 判定は「ポールとして実際に捕捉する」場合だけにし、
      // 成立しない場合は通常の帯判定へ落とす (if/else-if の連鎖で
      // 帯2の倒れ処理まで巻き込むと、細い木などが倒れなくなる)
      const poleClass = isStatic && !e.toppled && fallClassOf(e) === 'pole'
        && fitL <= D * 2.0;
      // v26: 中心が開口内に入ったポールはこの節で完結させる。
      // 土台がカット円に収まる大きさならまっすぐ沈下 (poleVert) で
      // 即確定し、収まらない大きさは完全無反応 (揺れも戻す)。
      // 中心が開口の外にある場合は従来どおり下の帯判定へ落とす
      // v28 (P3): 入口を土台半径ぶん前倒しする。従来は中心が開口
      // (0.43D) に入る一点判定で、土台が表示円盤に触れてから
      // 0.2〜0.3 秒の無反応区間があった。土台がカット円に触れた
      // 時点で開始する (大きさの可否は poleFitsCut が担保し、
      // 収まらない物は従来どおり完全無反応)
      const poleBaseR = 0.5 * Math.min(e.fpEx ?? e.fpL ?? e.size ?? 0, e.fpEz ?? e.fpW ?? e.size ?? 0);
      const poleDone = poleClass && dist <= hr * RIM_IN + poleBaseR;
      if (carTipStarted) { /* v24: この frame は車の縦倒し開始で処理済み */ }
      else if (poleDone) {
        if (e.wobbling) resetWobble(e);
        e.wobbleT = 0;
        if (poleFitsCut(e, D)) startPoleVert(e);
      } else if (band === 1) {
        if (e.wobbling) resetWobble(e);
        e.wobbleT = Math.max(0, (e.wobbleT || 0) - dt * 2);
        // フットプリント重なり判定（監査 H2）: 細長い物は中心が円外でも車体が
        // 穴に十分掛かっていれば落ち、大物は重心が縁を越えた分で落ちる。
        // 小物は従来どおり中心が円内に入った時点で落ちる（加算は僅か）。
        // v5: 係数 0.35→0.55 に拡大し、車は車体の過半が掛かれば落ちる条件を追加
        // (本家実写比較: 従来は中心距離ベースで走行車が発動前に離脱し落下ゼロだった)
        let trig = hr + Math.max(0, e.len - e.size) * 0.55 + e.size * 0.15;
        if (e.kind === 'car') trig = Math.max(trig, hr + e.len * 0.5);
        let fell = false;
        // v15.1 (項目1): 帯1の捕捉開始には「フットプリント中心が開口の
        // 内側 (hr × RIM_IN) に入ったこと」を必須とする。従来は中心距離
        // トリガーだけで、重心が縁の外にある物まで捕捉が始まっていた
        // (実測: 屋台 magStand は中心を開口の外 0.55m に置いたまま
        // 0.40 秒で捕捉開始)。縁接触だけの物は一切反応せず (v18 で
        // edge lean を全廃)、穴が覆いに行けば通常どおり落ちる
        if (dist <= trig && dist <= hr * RIM_IN) {
          // v28 (P1-b): 縦落ちの開始側にも入口ゲートを置く。従来は
          // 開始側にゲートがなく、確定 (commit) で弾かれるまでの
          // hang/contact/wait が全部見え、cancel→再開の無限ループに
          // なっていた (実測: 対角 3.75m の露店が D=3.6 で 3.2 秒
          // 周期に傾いて戻り続けた)。収まらない静止物は開始自体
          // しない (完全無反応)。建物・住宅は bldFall の設計判断
          // のため対象外、移動体は従来どおり
          // v29: 建物・住宅も開始ゲートの対象にする。今の穴で完落
          // できる建物だけが bldFall へ入り、収まらない建物は開始
          // 自体しない (完全無反応)。従来の「bldFall の設計判断の
          // ため対象外」という免除は、収まらない建物が沈みかけ・
          // スライド・地鳴りだけを続ける症状 (実機FB) の入口だった
          const vertGateOk = !isStatic
            || ((e.kind === 'building' || e.kind === 'house') ? bldCanComplete(e, D) : fitsCutLoose(e, D));
          // v6: 大物の同時開始を 0.15s ずらし、隣同士の同時傾倒による
          // めり込みを抑える (開始待ちの間はそのまま留まる)
          if (vertGateOk && !((e.kind === 'house' || e.kind === 'building') && simTime - lastLargeSwallowT < 0.15)) {
            // v26: 電話ボックスは pole と同じ縦落ち構造で同じ
            // 症状 (沈んで戻る) を持つため、土台がカット円に収まる
            // 大きさならポール類のまっすぐ沈下 (poleVert) へ入れる
            if (e.key === 'phoneBooth' && poleFitsCut(e, D)) startPoleVert(e); // v33 項目4: aoPhone はシリーズ全削除に伴い除去
            else startSwallow(e, false, true); // v13: 帯1は縦落ちパス
            fell = true;
          }
        }
        // v18 (判断B): 縁接触だけでは一切反応しない。帯1で中心トリガー
        // に届かない物は、捕捉が始まるまで完全に静止する (edge lean 全廃)
      } else if (band === 2 || band === 3) {
        // v11: 引っかかり帯 — 中心 (重心) が開口内へ十分入ったときだけ、
        // 遠側のリム接点を支点とする落下を開始する (catch)。帯 3 は
        // 落下を開始しない
        // v12: 揺れ接触が続く物は、その場に倒れて残る (topple) ことが
        // ある — 本家でも大きい物は倒れて横たわり、後から飲める
        // v14 (項目8): 帯3 の接触揺れは廃止 (飲めない物は揺らさない)。
        // 揺れは帯2 の倒れ候補だけに残る (下の分岐)
        // v14 (方式c): 帯2 の静止物は、覆われ率が閾値以上になると
        // 傾き状態へ入る。即時のキャッチ落下は廃止した
        let leanStarted = false;
        if (band === 2 && !window.__guardOff && dist < hr + fitW * 0.5) {
          // 帯2 の傾き開始は覆われ率 (支持面積) が条件 (方式c)。中心が
          // 開口の外でも、覆われが続けば傾きは蓄積する。ただし最終の
          // 倒し込み確定は updateLean 側で支持条件 (中心が開口内 or
          // 覆われ率が COV_FULL 以上) を見る (v15.1 項目1)
          const cov2 = coverageOf(e);
          // 注: 帯分けの bigStruct は isStatic ブロック内のスコープで
          // ここでは見えないため、種別を直接見る
          if (e.kind === 'building' || e.kind === 'house') {
            // v19: 建物は傾き蓄積 (lean) を持たない。覆われ率が捕捉
            // 閾値 (0.25) に達した時点で bldFall を直接開始し、それ
            // 未満は帯3 と同じ完全無反応にする。傾いたまま立って
            // 残る状態を建物に作らないための一本化
            // v29: 帯2 の建物開始にも完落ゲートを適用する (帯1 と同じ)
            if (cov2 >= 0.25 && simTime - lastLargeSwallowT >= 0.15 && bldCanComplete(e, D)) {
              if (e.wobbling) resetWobble(e);
              startSwallow(e, false, false);
              leanStarted = true;
            }
          } else if (cov2 >= COV_ENTER) {
            if (e.wobbling) resetWobble(e);
            // v18 (判断B): 傾きは捕捉経路 (この lean) に一本化した。
            // 縁接触の蓄積傾き (edge lean) は全廃し、引き継ぎもしない
            startLean(e);
            leanStarted = true;
          }
        }
        if (leanStarted) { /* この frame は傾き開始で処理済み */ }
        else if (dist < hr + fitW * 0.5) {
          // v14 (項目8): 揺れは「このまま接触が続けば実際に倒れ込みへ
          // 進む物」だけに残す。帯3 (現時点では飲めない) の物と、帯2
          // でも倒れ対象でない物 (建物・背が低い/平たい物) は、穴が
          // 触れている・下に入っている間も一切揺らさない
          const tipExtW = tipExtentTowardHole(e);
          const toppleCandidate = band === 2 && !e.toppled && fitW <= D * 1.22 &&
            e.height >= 0.9 && e.kind !== 'building' && e.kind !== 'house' && e.height > tipExtW * 0.7;
          // v19: 家も倒れ候補から外す (建物の倒壊は bldFall 一本化。
          // 覆われ率が閾値未満の家・ビルは揺れも含め完全無反応)
          if (toppleCandidate) {
            wobbleEdible(e);
            // 倒れ判定: 接触が TOPPLE_TIME 続いたらその場に倒れる
            // (その場倒れは吸い込みではなく、倒れて残る v12 以来の
            // 仕様。吸い込み側の支持条件は帯1開始と傾き確定で担保)
            e.wobbleT = (e.wobbleT || 0) + dt;
            if (e.wobbleT >= TOPPLE_TIME) {
              e.toppleTipExtent = tipExtW;
              const sp = e.pos.clone(); sp.y = edibleTransform(e).position.y;
              startTopple(e, sp, e.baseQuat.clone());
            }
          } else {
            if (e.wobbling) resetWobble(e);
            e.wobbleT = Math.max(0, (e.wobbleT || 0) - dt * 2);
          }
        }
        else {
          if (e.wobbling) resetWobble(e);
          e.wobbleT = Math.max(0, (e.wobbleT || 0) - dt * 2);
        }
        // v18 (判断B): 帯3・帯2とも、捕捉 (lean/倒れ候補) に入らなかった
        // 縁接触は完全無反応。旧 edge lean の呼び出しは廃止した
      } else if (e.wobbling) resetWobble(e);
    }
    if (e.state !== 'swallowing') continue;
    if (e.bldFall) { updateBldFall(e, dt); continue; } // v20: 建物専用経路 (軽量物理)
    if (e.carTip) { updateCarTip(e, dt); continue; } // v24: 車専用の縁支点・縦倒し
    if (e.vertical) { updateSwallowVertical(e, dt); continue; } // v13: 帯1の縦落ち
    e.t += dt;
    let dropFinished = false;
    if (e.t < e.hangDur) {
      // フェーズA 不安定化: 縁で引っかかって微振動しつつ、少しずつ傾き始める。
      // 穴は動き続けるので、角度が小さいこの間だけ倒れ方向・支点を現在の
      // 穴位置へ合わせ直す。穴が離れたら落下を取りやめる
      const u = e.t / e.hangDur;
      const away = Math.hypot(e.pos.x - holeState.pos.x, e.pos.z - holeState.pos.z);
      if (away > hr + e.len * 0.9 + 2.0) { settleCancel(e); continue; } // v5: 緩和 (同時落下を妨げない)。v23: 傾きは戻さず残す
      aimSwallow(e);
      _leanQ.setFromAxisAngle(e.tiltAxis, e.tiltMax * LEAN_FRAC * u);
      // 小物は微振動を掛けない (本家は小物が静止→急変せず即座に沈む。比較分析 提案2)
      const vib = e.kind === 'prop' ? 0 : Math.sin(e.t * 30) * 0.03 * (1 - u); // v7: 傾き縮小に合わせ微振動も弱める
      _tiltQ.setFromAxisAngle(e.tiltAxis, e.tiltMax * LEAN_FRAC * u + vib);
      _q2.copy(_tiltQ).multiply(e.fromQuat);
      // 位置はリーン分のみ支点まわりで回す（微振動で位置が暴れないように）
      _pv.copy(e.fromPos); _pv.y = e.fromY;
      _pv.sub(e.pivot).applyQuaternion(_leanQ).add(e.pivot);
      // v9: 支点回転で中心が浮き上がる分は、支持を失って沈む分で相殺する
      // (底面が地面から離れて見えないように)
      _pv.y = e.fromY - (e.pivotDist || 0) * Math.sin(e.tiltMax * LEAN_FRAC * u) * 0.12;
      if (e.type === 'obj' || e.type === 'inst') { // v22: 厳密な地面拘束
        const lift = hullLiftGround(e, _pv, _q2);
        if (lift > 0.002) _pv.y += lift;
      }
      applyEdiblePose(e, _pv, _q2);
      measureFall(e); // v11: 支持率・めり込み計測
    } else if (e.t < e.hangDur + e.tipDur) {
      // B1 倒れ込み (v10): Hermite 補間で入口の角速度をフェーズA末尾と
      // 一致させ、終端の角速度 (無次元勾配 2.2) へ加速していく転倒にする。
      // 水平移動は支点回転の弧のみ (中心への引き寄せはしない、v9 方針維持)
      const tu = (e.t - e.hangDur) / e.tipDur;
      const m0 = e.tipM0 ?? 0.3;
      const herm = (tu * tu * tu - 2 * tu * tu + tu) * m0
        + (-2 * tu * tu * tu + 3 * tu * tu)
        + (tu * tu * tu - tu * tu) * 2.2;
      // v14 (項目2/4・方式c): 倒れ込みは「接触した縁を支点とするその場
      // 倒れ」が基本。穴追従ドラッグ (中心へ寄せる) は廃止した。
      // バランスポイントを越えて確定した落下 (committed) は、傾き状態
      // (lean) で積んだ角度 startTilt から連続して倒れ込み、穴が離れて
      // もその場で倒れ切る (取りやめ・直立復帰はしない)
      const t0 = e.startTilt ?? (e.tiltMax * LEAN_FRAC);
      const tiltA = t0 + (e.tiltMax - t0) * herm;
      _tiltQ.setFromAxisAngle(e.tiltAxis, tiltA);
      _q2.copy(_tiltQ).multiply(e.fromQuat);
      _pv.copy(e.fromPos); _pv.y = e.fromY;
      _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
      // 浮き上がりを相殺し、わずかな沈みに変える (フェーズAと同式)
      _pv.y = e.fromY - (e.pivotDist || 0) * Math.sin(tiltA) * 0.12;
      if (e.type === 'obj' || e.type === 'inst') { // v22: 厳密な地面拘束
        // 倒し込み中は支点近くの底角が地面へ潜る量が大きいが、厳密版は
        // 窓なしで全点を見るため、縁に乗り上げる形で解ける
        const lift = hullLiftGround(e, _pv, _q2);
        if (lift > 0.002) _pv.y += lift;
      }
      applyEdiblePose(e, _pv, _q2);
      measureFall(e); // v11: 支持率・めり込み計測
    } else {
      // B2 自由落下 (v10): 支点を離れた時点の角速度から初速を求め、DROP_G の
      // 等加速度で沈める。高い物ほど落下距離が長く、時間も自然に延びる
      if (!e.dropStarted) {
        e.dropStarted = true;
        e.settle = (e.pivotDist || 0) * Math.sin(e.tiltMax) * 0.12;
        // B1 終端の角速度 (rad/s)。Hermite 終端勾配 2.2 から求める
        // v14: 傾きの可動域 (startTilt→tiltMax) 基準に一般化
        const w1 = (e.tiltMax - (e.startTilt ?? (e.tiltMax * LEAN_FRAC))) * 2.2 / e.tipDur;
        // 初速: 支点まわり回転の接線速度 (係数 0.5 は支点→重心の距離比)
        e.dropV0 = THREE.MathUtils.clamp(
          0.5 * (e.pivotDist || 0) * w1 * Math.cos(e.tiltMax), 0.5, 6.5);
        e.dropDist = Math.max(0.3, e.sinkTotal - e.settle);
        // v16: B2 の所要時間も FALL_TOTAL の drop 配分で決め、到達に
        // 必要な重力を逆算する。旧実装は v0 と g から時間を解いており、
        // 沈下距離 (= 物の高さ) で時間が変わっていた (帯1 の約0.4s に
        // 対し帯2 は約1.1s など経路ごとの不一致。監査 F-中7)
        e.dropDur = Math.max(0.08, fallTotalOf(e) * fallSplitOf(e).drop);
        if (e.dropV0 * e.dropDur > e.dropDist * 0.9) e.dropV0 = e.dropDist * 0.45 / e.dropDur;
        e.dropG = THREE.MathUtils.clamp(2 * (e.dropDist - e.dropV0 * e.dropDur) / (e.dropDur * e.dropDur), 6, 120);
        // 落下中の追加の傾き: 角速度の持続分を ease-out で (暴れない量に制限)
        e.dropExtraTilt = THREE.MathUtils.clamp(0.425 * w1 * e.dropDur, 0.04, e.tiltMax * 1.15);
        // v11: 引っかかり帯は支点が縁で回転が暴れやすいため追加傾きを抑える
        // (不足分は下の「収まりゲート」の extraTip が補う)
        if (e.catchMode) e.dropExtraTilt = Math.min(e.dropExtraTilt, 0.3);
        e.dropT = 0;
        e.dropSinkT = 0; // v15.3: 沈降時計 (傾き時計 dropT と分離)
        e.b2StallT = 0; e.dropSinkPrev = 0; // v23: 停滞決着用
        e.held = false; e.holdT = 0; e.extraTip = 0;
        // v15.4: 発音は沈降の確定に紐付ける。lean で確定済みの物は
        // 倒れ込み全体が確定しているためここで鳴らす。未確定の物は
        // 沈降時計が実際に進み始めたフレームで鳴らす (下の進行分岐)
        if (e.committed) { e.sinkCommit = true; sinkSoundTry(e); }
      }
      // v15.2: 穴が物の下にいない間は沈降を進めない (沈降の穴支持
      // ゲート)。倒れ込み (B1) は従来どおりその場で完走するが、
      // 沈むためには穴が実際に下に要る。姿勢は現在の進行度のまま
      // 固定し、静置リフトで倒れた/傾いた姿勢のまま地面に残す。
      // 穴が戻れば次のフレームから続きが沈む。沈み切る直前
      // (dropT >= dropDur) は従来どおり完了させる
      if ((e.dropSinkT ?? e.dropT) < e.dropDur && !e.committed && !holeSupports(e)) {
        // v17 (FB項目4): committed (バランス点超過で確定) の落下は
        // このゲートの対象外。その場で倒れ切るのが方式(c) の決定で、
        // 旧実装は確定後もゲートで沈降が止まり、壁クランプの書き戻し
        // と合わさって建物が穴に引きずられた (実機 v2 の約14秒)
        const duF = Math.min(1, e.dropT / e.dropDur);
        // v15.3: 沈降距離は沈降時計 (dropSinkT) から出す。傾きは
        // dropT のまま (見えている姿勢なので保持する)
        const ttS = Math.min(e.dropSinkT ?? e.dropT, e.dropDur);
        const distF = e.dropV0 * ttS + 0.5 * (e.dropG || DROP_G) * ttS * ttS;
        const tiltF = e.tiltMax + e.dropExtraTilt * (1 - (1 - duF) * (1 - duF)) + (e.extraTip || 0);
        _tiltQ.setFromAxisAngle(e.tiltAxis, tiltF);
        _q2.copy(_tiltQ).multiply(e.fromQuat);
        _pv.copy(e.fromPos); _pv.y = e.fromY;
        _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
        _pv.y = e.fromY - e.settle - distF;
        if (e.type === 'obj' || e.type === 'inst') { // v22: 厳密な地面拘束 (静置リフトの追従待ちを作らない)
          const lift = hullLiftGround(e, _pv, _q2);
          if (lift > 0.002) _pv.y += lift;
        }
        applyEdiblePose(e, _pv, _q2);
        applyRestLift(e, dt, false);
        // v15.3: 支持喪失が続いたら、静置リフトで隠れていた沈降分を
        // 沈降時計から差し引いて精算する
        e.unsupT = (e.unsupT || 0) + dt; e.supPrev = false;
        if (e.unsupT > 0.2 && !e.rebasedAway) {
          const vis = restVisibleSink(e, distF);
          const gB = e.dropG || DROP_G, v0B = e.dropV0 || 0;
          e.dropSinkT = gB > 0 ? Math.max(0, (-v0B + Math.sqrt(v0B * v0B + 2 * gB * vis)) / gB) : 0;
          e.restLift = 0; e.rebasedAway = true;
          e.sinkSounded = false; // v16: 精算と同時に発音済みフラグも戻す (主因対策)
        }
        // v23: 支持喪失が続く B2 落下を凍結したまま残さない。1.2 秒を
        // 超えたら確定扱いへ切り替え、次フレームから通常の B2 進行
        // (沈降の再開 or 下の停滞決着) で終端状態へ進める
        if (e.unsupT > 1.2) { e.committed = true; e.unsupT = 0; e.rebasedAway = false; }
        measureFall(e);
        continue;
      }
      // v15.3: この経路は穴が下にある (支持あり)。喪失カウンタを解除
      e.supPrev = true; e.unsupT = 0; e.rebasedAway = false;
      // v11: ガードに支えられている間 (held) は落下時計を止め、支点まわりの
      // 倒れ込みだけを少しずつ進める。縁に乗った物は「傾きながら少しずつ
      // 入っていく」か、入らなければ縁に乗ったままになる。時間切れで
      // 姿勢の途中のまま消える (すり抜け) ことはない
      if (e.held && !e.committed) {
        // v11: 引っかかり帯は「収まる角度」まで倒し込む必要があるため、
        // 追加傾きの上限と速度を上げる
        const tipCap = e.catchMode ? 1.0 : 0.45;
        const tipRate = e.catchMode ? 0.9 : 0.55;
        e.extraTip = Math.min(tipCap, (e.extraTip || 0) + dt * tipRate);
        e.holdT += dt;
        const awayB2 = Math.hypot(e.pos.x - holeState.pos.x, e.pos.z - holeState.pos.z);
        if (awayB2 > hr + e.len * 0.9 + 2.0 && !e.sinkCommit) { settleCancel(e); continue; } // v15.4: 沈降が確定した物は取りやめない。v23: 傾きは戻さず残す
      } else {
        // v14 (方式c): committed な落下はゲートで止めない。バランス
        // ポイントを越えた物は、穴が離れてもその場で倒れ切る
        e.dropT += dt;
        e.dropSinkT = (e.dropSinkT ?? e.dropT) + dt; // v15.3: 沈降時計も同時に進める
        // v15.4: 沈降時計が進み始めた = 沈降の確定。以後の取りやめは
        // せず、音もここでちょうど1回鳴らす
        e.sinkCommit = true;
        sinkSoundTry(e);
        e.holdT = Math.max(0, (e.holdT || 0) - dt * 1.5); // v14: ちらつきリセット廃止 (累積式)
      }
      const du = Math.min(1, e.dropT / e.dropDur);
      // v15.3: 沈降距離は沈降時計から (支持喪失中に精算された分を除く)
      const tt = Math.min(e.dropSinkT ?? e.dropT, e.dropDur);
      const distNow = e.dropV0 * tt + 0.5 * (e.dropG || DROP_G) * tt * tt;
      const tiltA = e.tiltMax + e.dropExtraTilt * (1 - (1 - du) * (1 - du)) + (e.extraTip || 0);
      _tiltQ.setFromAxisAngle(e.tiltAxis, tiltA);
      _q2.copy(_tiltQ).multiply(e.fromQuat);
      _pv.copy(e.fromPos); _pv.y = e.fromY;
      _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
      _pv.y = e.fromY - e.settle - distNow;
      // v14 (方式c): B2 でも穴追従はしない。その場倒れのまま沈む
      applyEdiblePose(e, _pv, _q2);
      let liftB2 = 0;
      if (e.type === 'obj' || e.type === 'inst') { // v22: 厳密な地面拘束
        const o = edibleTransform(e);
        liftB2 = hullLiftGround(e, o.position, o.quaternion);
        if (liftB2 > 0.002) { _pv.copy(o.position); _pv.y += liftB2; applyEdiblePose(e, _pv, o.quaternion); }
      }
      applyRestLift(e, dt, true); // v15.2: 穴が戻っていれば静置リフトを解きながら沈める
      // v22: 地面拘束で沈下が阻止された分は沈降時計から差し引く
      // (v15.3 の精算を「支持はあるが拘束で沈めない」場合にも拡張)。
      // 縁に乗ったまま時計だけ終わって消える事態を防ぎ、傾き (dropT)
      // だけが先に進んで収まりが変われば沈下が再開する
      if (liftB2 + (e.restLift || 0) > 0.02) {
        const visDist = Math.max(0, distNow - liftB2 - (e.restLift || 0));
        if (visDist < distNow - 0.02) {
          const gB2 = e.dropG || DROP_G, v0B2 = e.dropV0 || 0;
          e.dropSinkT = gB2 > 0 ? Math.max(0, (-v0B2 + Math.sqrt(v0B2 * v0B2 + 2 * gB2 * visDist)) / gB2) : 0;
        }
      }
      // v23: 確定した B2 落下が地面拘束で沈降時計が進まなくなり、
      // 途中姿勢のまま固着するケースの決着 (実測: ブランコが傾き
      // 1.075rad・沈降時計 0.21/0.23・穴の支持率 0.25 のまま永久
      // 停滞。拘束リフトが毎フレーム時計を同じ値へ巻き戻す固定点)。
      // 拘束で止まった状態が続いたら、倒し切れる物はその場倒れへ、
      // ほぼ倒れている物は完落として終わらせ、それ以外は傾いた
      // まま静止させる。いずれも直立復元はしない
      const dstNow = Math.min(e.dropSinkT ?? e.dropT, e.dropDur);
      if (!e.held && liftB2 + (e.restLift || 0) > 0.02 && dstNow <= (e.dropSinkPrev ?? 0) + 0.0005) {
        e.b2StallT = (e.b2StallT || 0) + dt;
      } else e.b2StallT = 0;
      e.dropSinkPrev = dstNow;
      if ((e.b2StallT || 0) > 0.8) {
        const tiltNowR = e.tiltMax + (e.dropExtraTilt || 0) + (e.extraTip || 0);
        if (!e.toppled && e.height >= 0.9 && tiltNowR < 1.35) {
          e.toppleTipExtent = tipExtentTowardHole(e);
          startTopple(e, e.fromPos.clone(), e.fromQuat.clone());
          continue;
        }
        if (tiltNowR >= 1.35) { dropFinished = true; }
        else { logSwallow(e, 'b2-rest', { tilt: +tiltNowR.toFixed(3) }); freezeAsRest(e); continue; }
      }
      measureFall(e); // v11: 支持率・めり込み計測
      // 支持率が高い間は縁に乗っている (held)。沈下は支持が外れてから。
      // window.__guardOff=true で v10 挙動 (ゲート無効・計測のみ) になる
      e.held = !window.__guardOff && !e.committed && (e.supportNow || 0) > (S_MAX[e.kind] ?? 0.35);
      if (e.catchMode && !window.__guardOff && !e.committed) {
        // v11 収まりゲート: 現在の傾きで長軸の水平投影が開口に収まらない
        // 間は沈めず、倒し込み (extraTip) だけを進める。支持率ゲートは
        // 倒れ始めた時点で支持が 0 になり早期に外れてしまうため、catch 帯
        // では幾何学的な収まりを直接見る (実測: タンクで貫通 1.25m の主因)
        // v12: 判定の寸法は def でなく実測フットプリント (fpL) を使う。
        // また extraTip が上限に達しても収まらない物は沈めない (v11 は
        // 上限到達でゲートが外れ、収まらないまま沈む経路が残っていた)
        // v14: 収まり判定の角度は 90° で打ち止めにする。90° を越えた
        // 姿勢では水平投影が再び広がる計算になり、倒れ切った物が
        // 「永遠に収まらない」と判定されて穴に乗ったまま固まる
        // (v13 実機の建物 5.5 秒停滞の一因)
        const thNow = Math.min(Math.PI / 2,
          e.tiltMax + (e.dropExtraTilt || 0) * (1 - (1 - du) * (1 - du)) + (e.extraTip || 0));
        // v13 総点検: 従来は sin 項に全高 (vertH) を使っていたため、背の
        // 高い建物は「完全に倒れても投影が開口を超える」計算になり、
        // 町で一番高いランドマーク塔 (高さ約105m) が最大の穴でも永久に
        // 飲み込めなかった。開口面を通過する断面は footprint の奥行き
        // (fpW) で決まるため、sin 項は fpW にする。また完全倒伏時の
        // 投影 (= fpW) がゲートを超える物も通れるよう下限を設ける
        const ext = Math.abs(Math.cos(thNow)) * (e.fpL || Math.max(e.len, e.size))
          + Math.abs(Math.sin(thNow)) * (e.fpW || e.size);
        if (ext > Math.max(D * 1.05, (e.fpW || e.size) * 1.02)) e.held = true;
      }
      // v12→v14: 支えが続く場合の決着。v13 までは「姿勢を戻して解放」
      // (直立復帰) があり、傾きかけた建物が直立に戻って真っ直ぐ沈む
      // 実機症状の一因だった。v14 では直立復帰を廃止し、背のある物は
      // 現在の姿勢からその場に倒して残し、平たい物は倒し込みを強制
      // 続行する (committed 化)。なお静止物の倒し込み落下は全て
      // 傾き状態 (lean) 経由の committed で入るため、通常この分岐には
      // 到達しない (到達するのは検証用の guardOff 解除時など)
      if (e.held && e.holdT > 2.2 && !window.__guardOff) {
        const tiltNowR = e.tiltMax + (e.dropExtraTilt || 0) + (e.extraTip || 0);
        if (!e.toppled && e.height >= 0.9 && tiltNowR < 1.35) {
          e.toppleTipExtent = tipExtentTowardHole(e);
          startTopple(e, e.fromPos.clone(), e.fromQuat.clone());
          continue;
        }
        e.committed = true; // ゲートを外して倒し込みを完了させる
        e.held = false;
      }
      // v22: 完了判定は巻き戻し後の沈降時計で見る (拘束で沈めなかった
      // フレームの tt は古い値のため)
      if (Math.min(e.dropSinkT ?? e.dropT, e.dropDur) >= e.dropDur && !e.held) dropFinished = true; // v15.3: 完了は沈降時計で判定
    }
    if (dropFinished) finishSwallow(e);
  }
}

/* ---------- v11: リセット (単一初期化) と操作ボタン ---------- */
// くねくねの initGame と同じ考え方: 「最初からやり直し」を1つの初期化に
// 集約する。飲み込んだ物を全て復旧し、穴を初期スポーン・初期サイズへ戻す
// (Phase 3 のタイマー/スコアはまだ無いので対象は町の状態と穴のみ)

// v31: 分割先モジュールの公開名を fall.js 経由でも引けるようにする再エクスポート
// (audio.js / hole.js / ui.js / walkers.js など既存の import 元を変えないため)
export { COV_ENTER, COV_FULL, DROP_G, FALL_PROFILE, FALL_SPLIT, FALL_TOTAL, HANG_DUR, LEAN_FRAC, REST_LIFT_RATE, SINK_MARGIN, TILT_MAX, TIP_DUR, _IDENT_Q, _leanQ, _probeQ, _pv, _q2, _qInv, _swM4, _tiltQ, edibleTransform, fallClassOf, fallSplitOf, fallTotalOf, logSwallow } from './fall-shared.js?v=58';
export { BLD_G_SINK, BLD_G_TIP, BLD_SLIDE_MAX, _bldS, bldExtentToward, bldSupport, bldSupportToppled, finishBldRest, poseBldPhys, setupBldFall, updateBldFall } from './fall-building.js?v=58';
export { carTipToRest, initCarTipSink, poseCarTip, startCarTip, updateCarTip } from './fall-car.js?v=58';
export { baseInsideCut, bldCanComplete, carFitsCutTipped, carFitsCutUpright, carTipReady, commitCovered, coverageOf, extentsTowardHole, fitsCutLoose, holeSupports, judgePos, poleFitsCut, sinkCovered, sinkCoveredStrict, sinkSoundTry, smallPropCovered, tipExtentTowardHole } from './fall-gates.js?v=58';
export { _cpv, _cv1, _cv2, poseVertical, poseVerticalCalc, poseVerticalContact, startPoleVert, startVerticalDrop, updateSwallowVertical } from './fall-vertical.js?v=58';
export { _clampDbg, _cwV, _fadeCol, applyDepthFade, applyEdiblePose, clampPitWall, ensureFadeMats } from './fall-pose.js?v=58';
export { CUT_R, GROUND_LAYER, PEN_WINDOW, RIM_IN, RIM_LIFT, RIM_OUT, RIM_SLAB, _bpV, _hp, _obbDepth, _staticOBB, _yawOfQuat, anyTransparentOf, collectHullPts, computeBasePts, groundPtsOf, hullLift, hullLiftGround, hullMinClear, measureFall, measureFootprint, minOpacityOf, surfYAt } from './fall-geom.js?v=58';
export { LEAN_TIME, TOPPLE_TIME, aimLean, applyRestLift, clearEdgeLean, commitLean, finishTopple, invSmoothstep, rebaseContact, resetWobble, restVisibleSink, startLean, startTopple, updateLean, updateTopple, wobbleEdible } from './fall-lean.js?v=58';
