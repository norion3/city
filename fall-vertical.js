// fall-vertical.js — 帯1の縦落ち (vertical) とポールのまっすぐ沈下 (poleVert)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { holeState } from './hole.js?v=31';
import { FALL_PROFILE, REST_LIFT_RATE, _pv, _q2, _tiltQ, edibleTransform, fallClassOf, fallSplitOf, fallTotalOf, logSwallow } from './fall-shared.js?v=31';
import { exitVertDrop, finishSwallow, settleCancel, startSwallow } from './fall.js?v=31';
import { applyEdiblePose, fadeBySink } from './fall-pose.js?v=31';
import { RIM_IN, hullLiftGround } from './fall-geom.js?v=31';
import { commitCovered, holeSupports, judgePos, sinkSoundTry, smallPropCovered } from './fall-gates.js?v=31';
import { applyRestLift } from './fall-lean.js?v=31';

export function startPoleVert(e) {
  startSwallow(e, false, true); // 縦落ちパスの初期化
  e.poleVert = true;
  // 入口で確定済み: hang (予備傾き) と contact (縁接触) を経ず
  // drop へ直接入る。傾きは持たせない (まっすぐ沈下)
  e.sinkCommit = true;
  e.vertPhase = 'drop';
  e.vertSink = 0;
  e.vertLean = 0; e.contactTilt = 0;
  startVerticalDrop(e);
  // v28 (P3): drop 時間を短縮する。従来は 0.45〜0.70 秒級 +
  // u^1.6 の後ろ倒しカーブで、見える沈下開始まで約 0.2 秒かかり、
  // 全速通過では完落時点で穴が 5.8m 先まで進んでいた。時計は
  // 高さ連動のまま圧縮し (信号機 0.33 秒級 / 街灯 0.37 秒級)、
  // 沈下カーブは前倒し (u^0.8) にして開始 0.1 秒で沈下が見える
  // ようにする
  const h = e.height || 3;
  e.dropDurV = THREE.MathUtils.clamp(
    0.28 + Math.max(0, h - 3.2) * 0.055, 0.28, 0.42);
  e.dropCurvePow = 0.8;
  sinkSoundTry(e); // 音は入口のこの瞬間に1回だけ
  logSwallow(e, 'polevert-start', { D: +holeState.displayD.toFixed(2) });
}
/* ---------- v13: 帯1の縦落ち ----------
 * ほぼ直立のまま縦に沈む表現 (ユーザーの「小さい穴に入るなら、ちゃんと
 * 縦に吸い込まれないと」)。フェーズ: hang (わずかな傾き) → contact
 * (比率が開口に近いときだけ: 縁の接点を支点に傾いて、こすれながら
 * 入り込む) → drop (重力の縦落下)。比率が小さい物は contact を経ず
 * 真っ直ぐ落ちる。v14 (方式c): vertAnchor は落下開始位置に固定し、
 * 中心へ寄せるのは drop フェーズの弱い寄せ (最大 0.35R) だけにする */
export const _cpv = new THREE.Vector3(), _cv1 = new THREE.Vector3(), _cv2 = new THREE.Vector3();
export function poseVerticalCalc(e, sink, tilt) {
  // v23: poseVertical の計算部 (姿勢を _pv/_q2 へ組み立て、地面拘束の
  // リフト量を返す。適用はしない)。drop の後退判定が「適用前に
  // 可視沈下を先測りする」ために分離した
  _tiltQ.setFromAxisAngle(e.tiltAxis, tilt);
  _q2.copy(_tiltQ).multiply(e.fromQuat);
  _pv.set(e.vertAnchor.x, e.fromY - sink, e.vertAnchor.z);
  // v22: 厳密な地面拘束 (hullLiftGround) を全型に適用する。従来は
  // 静止物 (obj/inst) だけ帯だけの解決で、車両 (type 'car') や歩行者・
  // 動物は無補正だったため、縁に掛かった車の開口外の部分が一様沈下
  // のまま地面へ沈んで見えた (v21 実機FB)。開口より広い部分は
  // 「地面メッシュに遮られる」ではなく、地面に乗ったままになる:
  // 呼び出し側 (updateSwallowVertical) はリフト分を差し引いた
  // 可視沈下で時計を進めるため、乗ったまま消えることもない。
  // 適用したリフト量を返す
  // v28: dropForceSink (drop の停滞決着の最終手段) が立っている間は
  // リフトを適用しない。入口ゲートを通った物が、傾いたハルの角の
  // はみ出しだけで永久に止まるのを防ぐためのもので、角のはみ出し
  // は本家同等のすり抜けとして許容する範囲に限る
  const lift = hullLiftGround(e, _pv, _q2);
  if (lift > 0.002 && !e.dropForceSink) _pv.y += lift;
  return lift;
}
export function poseVertical(e, sink, tilt) {
  const lift = poseVerticalCalc(e, sink, tilt);
  // v27: poseVerticalCalc は地面拘束 (hullLiftGround) を解いた姿勢
  // を _pv へ返すため、applyEdiblePose 内の地面拘束の再計算は同じ
  // 姿勢に対する二重実行になる (縦落ち経路では壁クランプも効か
  // ない: vertTip は全経路で false)。rest 経路と同じ
  // __groundLiftDone で内部の再計算を止める (姿勢の解は不変)
  e.__groundLiftDone = true;
  applyEdiblePose(e, _pv, _q2);
  e.__groundLiftDone = false;
  return lift;
}
export function poseVerticalContact(e, tilt, sink) {
  // v14 (方式c): 支点は落下開始時点の穴から見たリム点で固定する
  // (接触フェーズでは中心へ寄せない。その場で縁にこすれて入る)
  const hr = holeState.displayD / 2;
  _cpv.set(e.holeStartX + e.contactRim.x * hr, e.fromY,
           e.holeStartZ + e.contactRim.z * hr);
  _tiltQ.setFromAxisAngle(e.tiltAxis, tilt);
  _q2.copy(_tiltQ).multiply(e.fromQuat);
  _cv1.copy(e.fromPos).sub(e.contactPivot0);   // 立ち位置→開始時支点
  _cv2.copy(_cv1).applyQuaternion(_tiltQ);     // 回転後の同ベクトル
  _pv.copy(e.contactBase).add(_cv2).sub(_cv1)  // 回転分の変位
     .add(_cpv).sub(e.contactPivot0);          // 支点の移動分 (穴追従)
  _pv.y -= sink;
  // v22: 厳密な地面拘束 (全型。接触フェーズは沈みゼロだが、支点回転で
  // 地面側の角が沈む分をここで解く)
  const lift = hullLiftGround(e, _pv, _q2);
  if (lift > 0.002) _pv.y += lift;
  // v27: 拘束を解いた姿勢をそのまま渡すため、applyEdiblePose 内の
  // 地面拘束の再計算は二重実行になる (poseVertical と同じ扱い)
  e.__groundLiftDone = true;
  applyEdiblePose(e, _pv, _q2);
  e.__groundLiftDone = false;
}
export function startVerticalDrop(e) {
  e.vertVel = e.fallProf ? e.fallProf.v0 : 1.0;
  e.vertVisPrev = null; // v23: 可視沈下の後退判定 (初回フレームは種まきのみ)
  e.vertStallT = 0; // v24: drop 停滞決着のカウンタ
  e.dropStarted = true;
  // v16: 沈降の所要時間は FALL_TOTAL の drop 配分で決める (従来は自由
  // 落下物理で、物の高さ=沈下距離から時間が決まっていた)
  e.dropDurV = Math.max(0.1, fallTotalOf(e) * fallSplitOf(e).drop);
  e.dropT = 0;
  // v15.4: ここでは鳴らさない。発音は沈降の確定 (sinkCommit) に
  // ちょうど1回だけ紐付ける。確定せず終わる落下で音だけ鳴る
  // 経路を断つため
}
export function updateSwallowVertical(e, dt) {
  e.t += dt;
  const prof = e.fallProf || FALL_PROFILE.prop;
  // v14 (方式c): アンカーの中心追従は廃止。物は立っていた場所で沈む。
  // 中心へ寄せる力は drop フェーズ (重心が開口内に入った後) にだけ
  // 弱く残す (下の drop 節)。hang/contact では一切寄せない
  const hr = holeState.displayD / 2;
  if (e.vertPhase === 'rest') {
    // v23: 傾き残りの静止。沈降時計は凍結したまま、捕捉した姿勢を
    // 地面拘束へ静置リフトの速度 (REST_LIFT_RATE) で寄せて表面に
    // 静置させる。直立へは戻さない。穴が戻って確定条件を満たせば、
    // 静置で持ち上がった分を沈降から差し引いて落下を再開する
    // v28 (P1-a): 再開条件を「中心が開口内＋支持あり」へ緩める。
    // 従来の厳格条件 (commitCovered = 土台ハル全体がカット円内) は、
    // 傾いて半分沈んだ姿勢では二度と満たせず、穴が真下にあっても
    // 永久に再開しなかった (実測: magStand が沈下途中で凍結し、
    // 穴を真下に保持しても rest のまま固まった)。真下に穴がある
    // 間は必ず再開して落とし切る。入口ゲートを通った物だけが
    // ここへ来るため、緩めても「入らない物が落ちる」ことには
    // ならない
    const jpRest = judgePos(e);
    const dCenterRest = Math.hypot(jpRest.x - holeState.pos.x, jpRest.z - holeState.pos.z);
    if (!e.smallProp && dCenterRest <= hr * RIM_IN && holeSupports(e)) {
      const lifted = e.vertSettle || 0;
      e.vertSink = Math.max(0, e.vertSink - lifted);
      e.dropT = (e.dropDurV || 0.3) * Math.pow(THREE.MathUtils.clamp(e.vertSink / Math.max(0.1, e.sinkTotal), 0, 1), 1 / (e.dropCurvePow || 1.6));
      e.vertPhase = 'drop';
      e.vertSettle = null; e.vertVisPrev = null; e.restLift = 0; e.unsupT = 0;
      return;
    }
    if (e.vertRestPos) {
      _pv.copy(e.vertRestPos);
      _q2.copy(e.vertRestQuat);
      const need = hullLiftGround(e, _pv, _q2);
      if (e.vertSettle == null) e.vertSettle = 0;
      const step = REST_LIFT_RATE * dt;
      e.vertSettle += THREE.MathUtils.clamp(need - e.vertSettle, -step, step);
      _pv.y += e.vertSettle;
      // 静置リフトは速度制限付きで自分で担うため、applyEdiblePose の
      // 地面拘束クランプ (即時全量リフト) はこの姿勢だけ外す
      e.__groundLiftDone = true;
      applyEdiblePose(e, _pv, _q2);
      e.__groundLiftDone = false;
      fadeBySink(e, Math.max(0, e.vertSink - e.vertSettle));
    }
    return;
  }
  if (e.vertPhase === 'hang') {
    // 穴が大きく離れたら落ちずに立つ (フェーズAの従来ルールを継承)。
    // v23: 取りやめは settleCancel (傾きが見えていれば傾いたまま残す)
    const dn = Math.hypot(e.fromPos.x - holeState.pos.x, e.fromPos.z - holeState.pos.z);
    if (e.t > 0.06 && dn > hr * 1.35 + e.size * 0.5) { settleCancel(e); return; }
    const u = Math.min(1, e.t / Math.max(0.05, e.hangDur));
    const sm = u * u * (3 - 2 * u); // smoothstep
    poseVertical(e, 0, e.smallProp ? 0 : e.vertLean * sm); // smoothstep で傾き切る (v16.1: 小物は予備傾きを見せない)
    fadeBySink(e, 0);
    if (u >= 1) {
      e.phaseT = 0;
      if (e.contactDur > 0 && !e.smallProp) {
        e.vertPhase = 'contact';
        if (!e.contactBase) e.contactBase = new THREE.Vector3();
        e.contactBase.copy(edibleTransform(e).position);
      } else if (e.smallProp ? smallPropCovered(e) : commitCovered(e)) {
        // v15.4: 覆い切っている場合だけ沈降を確定する
        // (v16.1: 小物は中心が開口内なら確定。接触フェーズは挟まない)
        // v23: 静止物は土台ハルがカット円内に収まることまで要求する
        e.sinkCommit = true;
        e.vertPhase = 'drop';
        e.vertSink = 0;
        startVerticalDrop(e);
        sinkSoundTry(e);
      } else {
        // v15.4: 傾きは見せたが覆い切っていない → 沈まずに確定待ち
        e.vertPhase = 'wait';
        e.waitT = 0; // v23
      }
    }
    return;
  }
  if (e.vertPhase === 'wait') {
    // v15.4: 傾きフェーズは終わったが穴が覆い切っておらず、沈降を
    // 確定できない状態。見えるのは傾き (vertLean) だけで沈みはゼロ。
    // 覆い直せば確定して通常の沈降が始まり、穴が遠く離れたら
    // 取りやめる
    // v23: 確定できないまま穴が下に居続けても、傾き姿勢のまま
    // swallowing で残り続けない。3 秒を超えたら傾いたまま静止
    // させて決着させる (穴が育てば通常の捕捉で落ち直す)
    e.waitT = (e.waitT || 0) + dt;
    if (e.waitT > 3) { settleCancel(e); return; }
    poseVertical(e, 0, e.smallProp ? 0 : e.vertLean); // v16.1: 小物の wait は無姿勢 (傾いて戻る姿を作らない)
    fadeBySink(e, 0);
    if (e.smallProp ? smallPropCovered(e) : commitCovered(e)) {
      e.sinkCommit = true;
      e.vertPhase = 'drop';
      e.vertSink = 0;
      startVerticalDrop(e);
      sinkSoundTry(e);
    } else {
      const dn = Math.hypot(e.fromPos.x - holeState.pos.x, e.fromPos.z - holeState.pos.z);
      if (dn > hr * 1.35 + e.size * 0.5) settleCancel(e); // v23: 傾きは戻さず残す
    }
    return;
  }
  if (e.vertPhase === 'contact') {
    // v15.2: 穴が物の下にいない間は進行を止める (接触時計の支持ゲート)
    const supCon = holeSupports(e);
    if (supCon) { e.phaseT += dt; e.unsupT = 0; e.rebasedAway = false; e.supPrev = true; }
    else {
      e.unsupT = (e.unsupT || 0) + dt; e.supPrev = false;
      // v16 (監査 F-高1): 支持を失ったまま contact に留まると、物が
      // 傾いたまま swallowing 状態で無期限に固まっていた。0.35 秒を
      // 超えたら確定待ち (wait) へ移し、wait 側の「覆えば確定 /
      // 遠く離れたら取りやめ」で必ず決着させる
      if (e.unsupT > 0.35) { e.vertPhase = 'wait'; e.waitT = 0; return; } // v23: waitT 初期化を追加
    }
    const u = Math.min(1, e.phaseT / e.contactDur);
    // 傾きは盛り上がって戻る (縁に当たる→こすれて入る→直立へ戻る)。
    // 細かな震えを重ねて「引っかかっている」手触りを出す
    const tilt = e.vertLean + (e.contactTilt - e.vertLean) * Math.sin(Math.PI * u)
      + Math.sin(e.phaseT * 34) * 0.018 * e.contactC * (1 - u);
    // v15.4: 接触フェーズで見えるのは傾きだけ (沈みはゼロ)。旧実装は
    // 接触の濃さに応じて最大 0.16×vertH まで沈ませており、確定しな
    // かった落下でも「沈んで戻る」動きが見えていた
    poseVerticalContact(e, tilt, 0);
    fadeBySink(e, 0);
    // v29: 車の縁ケースは、確定条件 (commitCovered) を満たした時点で
    // contact の残り時間を待たず即 drop へ移る (間の圧縮。従来は
    // contact が終わるまで沈下ゼロのまま傾きだけが続く時間があった)
    if (supCon && u < 1 && (e.type === 'car' || e.kind === 'car') && commitCovered(e)) {
      e.sinkCommit = true;
      e.vertPhase = 'drop';
      const o = edibleTransform(e);
      e.vertAnchor.x = o.position.x; e.vertAnchor.z = o.position.z;
      e.vertSink = 0;
      startVerticalDrop(e);
      sinkSoundTry(e);
      return;
    }
    if (supCon && u >= 1) {
      if (commitCovered(e)) {
        // v15.4: 覆い切っている場合だけ沈降を確定する
        // v23: 静止物は土台ハルがカット円内に収まることまで要求する
        e.sinkCommit = true;
        e.vertPhase = 'drop';
        // 落下の開始位置を現在姿勢に合わせる (フェーズ切替のポップ防止)
        const o = edibleTransform(e);
        e.vertAnchor.x = o.position.x; e.vertAnchor.z = o.position.z;
        e.vertSink = 0;
        startVerticalDrop(e);
        sinkSoundTry(e);
      } else {
        e.vertPhase = 'wait'; // v15.4: 傾きのまま確定待ち (沈みゼロ)
        e.waitT = 0; // v23
      }
    }
    return;
  }
  // drop: クラス別の重力倍率で縦に落ちる。傾きは lean の一部だけ残す
  // v14 (方式c): 沈降フェーズにだけ、中心方向への弱い寄せを残す
  // (開始位置から最大 0.35R まで。縁での引っかかり取りこぼし防止用)
  // v15.2: 穴が物の下にいない間は寄せ・速度・沈下の全てを止める
  // (沈降の穴支持ゲート)
  // v15.3: ただし v15.2 の「速度は積算しないので再開時に勢いが
  // 付かない」という前提は誤りだった — 速度と沈下は支持されて
  // いる間に積算され、静置リフトに隠れて保持されるため、再接近で
  // 残りが一気に完走した。支持喪失が 0.2 秒を超えたら、隠れて
  // いた沈降を差し引き、速度も開始速度へ戻して精算する
  // v16.1: 小物は確定した時点で「もう吸い込まれている」扱い。通過中に
  // 穴が離れても沈降を止めず・巻き戻さず、その場で吸い込み切る
  // v17 切り分け (ハーネス S30a/S39): 縦落ち drop の支持ゲートは
  // v16 仕様のままにする。実機で問題になった「引きずられ」の主因は
  // 建物経路 (vertTip の確定停滞・帯2 B2 のゲート・壁クランプの
  // アンカー書き戻し) であり、短い縦落ち (小物・ポール・木など) は
  // 「穴が離れたら沈まず残り、戻れば通常時間で落ちる。発音済み
  // フラグも精算で戻る」がユーザーの実機手順 (S39) で確認された
  // 正しい挙動。無条件化すると高速通過した木が通過だけで消え、
  // 発音後に引き離したポールが残らず回帰が壊れるため、対象を
  // 建物経路に限る
  // v26: ポール類 (poleVert) は入口で幾何確定済みのため、小物と
  // 同じく無条件進行にする (支持ゲート・後退判定・停滞決着の出口を
  // 持たず、穴が一瞬通り過ぎても必ず完落する)。対象は入口で土台が
  // カット円に収まることが保証されたポール類と電話ボックスだけで、
  // v17 で問題になった木等の一般の縦落ちには広げない
  const supDrop = (e.smallProp || e.poleVert) ? true : holeSupports(e);
  if (!supDrop) {
    e.unsupT = (e.unsupT || 0) + dt; e.supPrev = false;
    e.vertVisPrev = null; // v23: 支持が戻った最初のフレームでは後退判定をしない
    if (e.unsupT > 0.2) {
      // v23: 支持喪失が続いた確定落下は、沈降時計の巻き戻し精算
      // (v15.3〜v17) で済ませず、中止出口 (傾き残りの静止) へ
      // 決着させる。旧精算は vertSink を可視沈下へ一括で戻すため、
      // 深く沈んでいた物ほど「沈んだ分が1フレームで復元」して
      // 見えた (実機指摘: 信号機が沈んで音まで鳴ったのに直立へ
      // 戻る)。drop に出口がなく swallowing 固着する問題も同時に
      // 解消する (実測: 街灯・街路樹・走行車が unsupT 無限増で固着)
      exitVertDrop(e);
      return;
    }
  }
  if (supDrop) {
    e.unsupT = 0; e.rebasedAway = false; e.supPrev = true;
    // v28 (P3): ポール類は中心寄せを強める (上限は従来の 0.35R で
    // なく穴中心まで、追従率も上げる)。入口を土台半径ぶん前倒し
    // した分、落下中に中心へ寄せ切って消滅点を開口内に収める
    const maxDrift = e.poleVert ? hr : hr * 0.35;
    let dxw = holeState.pos.x - e.fromPos.x, dzw = holeState.pos.z - e.fromPos.z;
    const dw = Math.hypot(dxw, dzw);
    if (dw > maxDrift && dw > 1e-6) { dxw *= maxDrift / dw; dzw *= maxDrift / dw; }
    const kk = Math.min(1, dt * (e.poleVert ? 3.2 : 1.1));
    e.vertAnchor.x += (e.fromPos.x + dxw - e.vertAnchor.x) * kk;
    e.vertAnchor.z += (e.fromPos.z + dzw - e.vertAnchor.z) * kk;
    // v16: 沈降は時計ベースの加速カーブ (u^1.6) で進める。所要時間は
    // dropDurV (= FALL_TOTAL の drop 配分) ちょうど。自由落下物理だと
    // 沈下距離 (物の高さ) で時間が決まり、クラス別総時間と合わない
    // v28: カーブ指数は物ごとの dropCurvePow (ポールは前倒しの
    // 0.8、その他は従来の 1.6)。ポールは支持を失った落下中
    // (穴が通り過ぎた後) は時計を 1.8 倍速で進め、消滅点が開口
    // から大きく外れる前に落ち切る
    let dtSink = dt;
    if (e.poleVert && !holeSupports(e)) dtSink = dt * 1.8;
    e.dropT = (e.dropT || 0) + dtSink;
    const cPow = e.dropCurvePow || 1.6;
    const du16 = Math.min(1, e.dropT / Math.max(0.05, e.dropDurV || 0.3));
    e.vertSink = e.sinkTotal * Math.pow(du16, cPow);
    e.vertVel = e.sinkTotal * cPow * Math.pow(Math.max(du16, 0.05), cPow - 1) / Math.max(0.05, e.dropDurV || 0.3); // 瞬間速度 (参考値)
  }
  // v15 (項目2): 接触フェーズで得た傾きを落下中も大半残し、沈むにつれて
  // 僅かに増やす。従来は lean×dropTilt (家で 0.056rad) まで戻ってしまい、
  // 傾きかけた物が直立に戻って真っ直ぐ沈む見た目になっていた
  const dropTiltAbs = Math.max(e.vertLean * prof.dropTilt, (e.contactTilt || 0) * 0.55);
  const tiltGrow = 1 + 0.3 * Math.min(1, e.vertSink / Math.max(0.5, e.sinkTotal));
  let dropTiltNow = dropTiltAbs * tiltGrow;
  // v18 (項目5): 人は横倒しの姿勢で落ちる (本家: 横向きに倒れて落ちる。
  // 総時間も 0.34 秒級へ短縮済み)。車は鼻先から沈む順序にする
  // (本家: 半分掛かったら前部から傾いて沈む)。どちらも穴方向への
  // 傾き (tiltAxis) を大きく取ることで近似する
  {
    const duD = Math.min(1, (e.dropT || 0) / Math.max(0.05, e.dropDurV || 0.3));
    // v28 (P5): 歩行者は傾きを早めに立ち上げ (指数 0.7→0.55)、
    // 沈下 (u^1.6 の後ろ倒し) が後から追いつく配分にして
    // 「傾き始め→沈下加速」の順に見せる。動物も同方向で傾き
    // ブーストを付ける (従来は実質まっすぐ吸われていた)
    if (e.type === 'walker') dropTiltNow = Math.max(dropTiltNow, 1.25 * Math.pow(duD, 0.55));
    else if (e.type === 'animal') dropTiltNow = Math.max(dropTiltNow, 0.75 * Math.pow(duD, 0.55));
    else if (fallClassOf(e) === 'vehicle') dropTiltNow = Math.max(dropTiltNow, 0.50 * Math.pow(duD, 0.8));
  }
  if (!e.smallProp && !e.poleVert && supDrop) {
    // v23: 姿勢を適用する前に、地面拘束のリフト量を先測りする。
    // 可視沈下が前フレームから後退していたら、土台がカット円外へ
    // 出て地面に跳ね返された瞬間であり、その姿勢を適用すると
    // 沈んだ分が1フレームで復元して見える (実測: 信号機 D=3.2 で
    // 沈み 3.69m が +3.73m 復元)
    // v28 (P1-a): 地面拘束は「開口外の角が地面にめり込まない」
    // ためだけに使い、沈下の進行自体は止めない。拘束で可視沈下が
    // 時計に追いつかない場合は、まず (1) 傾きを段階的に解いて
    // (回転で逃がす)、(2) アンカーを穴中心へ滑らせて (縁に沿って
    // 滑らせる)、リフトが最小になる姿勢を探す。解いた傾き係数
    // (dropTiltFit) は保持し、増やす方向へは戻さない。それでも
    // 後退する姿勢は適用せず、前フレームの可視沈下で保持して
    // 時計を同期する (v23 の「後退したら rest へ出す」出口は、
    // 穴が真下にあっても二度と再開しない永久凍結の原因だった
    // ため廃止した。決着は下の停滞判定が担う)
    const tiltFit = e.dropTiltFit ?? 1;
    let liftTent = poseVerticalCalc(e, e.vertSink, dropTiltNow * tiltFit); // v27: 拘束はここで解かれる (下の applyEdiblePose では __groundLiftDone で再計算を止める)
    if (!e.dropForceSink && liftTent > 0.02) {
      let bestFit = tiltFit, bestLift = liftTent;
      for (const f of [0.6, 0.35, 0.15, 0]) {
        if (f >= bestFit) continue;
        const l2 = poseVerticalCalc(e, e.vertSink, dropTiltNow * f);
        if (l2 < bestLift - 0.001) { bestLift = l2; bestFit = f; }
        if (bestLift <= 0.02) break;
      }
      if (bestLift > 0.02) {
        const ax0 = e.vertAnchor.x, az0 = e.vertAnchor.z;
        const dxh = holeState.pos.x - ax0, dzh = holeState.pos.z - az0;
        let bestAx = ax0, bestAz = az0;
        if (Math.hypot(dxh, dzh) > 0.01) {
          for (const s of [0.5, 1]) {
            e.vertAnchor.x = ax0 + dxh * s; e.vertAnchor.z = az0 + dzh * s;
            const l3 = poseVerticalCalc(e, e.vertSink, dropTiltNow * bestFit);
            if (l3 < bestLift - 0.001) { bestLift = l3; bestAx = e.vertAnchor.x; bestAz = e.vertAnchor.z; }
            if (bestLift <= 0.02) break;
          }
        }
        e.vertAnchor.x = bestAx; e.vertAnchor.z = bestAz;
      }
      e.dropTiltFit = bestFit;
      liftTent = bestLift;
      poseVerticalCalc(e, e.vertSink, dropTiltNow * bestFit); // 確定した条件で最終姿勢を _pv/_q2 に残す
    }
    let liftEff = e.dropForceSink ? 0 : liftTent;
    let visTent = Math.max(0, e.vertSink - liftEff - (e.restLift || 0));
    if (e.vertVisPrev != null && visTent < e.vertVisPrev - 0.02) {
      if (e.vertSink >= e.sinkTotal * 0.75) { finishSwallow(e); return; }
      // 後退する姿勢は適用しない。前フレームの可視沈下と同量に
      // なる沈下で解き直し、時計もそこへ同期する (見た目は保持
      // され、沈下が1フレームで復元して見えることはない)
      const sinkHold = Math.min(e.vertSink, e.vertVisPrev + liftEff + (e.restLift || 0));
      liftTent = poseVerticalCalc(e, sinkHold, dropTiltNow * (e.dropTiltFit ?? 1));
      liftEff = e.dropForceSink ? 0 : liftTent;
      e.vertSink = sinkHold;
      e.dropT = (e.dropDurV || 0.3) * Math.pow(THREE.MathUtils.clamp(Math.max(0, sinkHold - liftEff - (e.restLift || 0)) / Math.max(0.1, e.sinkTotal), 0, 1), 1 / (e.dropCurvePow || 1.6));
      visTent = Math.max(0, e.vertSink - liftEff - (e.restLift || 0));
    }
    e.__groundLiftDone = true; // v27: poseVerticalCalc が拘束を解いた姿勢のため内部の再計算は二重実行
    applyEdiblePose(e, _pv, _q2);
    e.__groundLiftDone = false;
    applyRestLift(e, dt, true);
    // v22: 可視沈下 (= 進行量 − 地面拘束リフト − 静置リフト) で
    // フェードを進める。縁に乗ってリフトで阻止されている間に
    // 時計だけが終わり、地面に乗った姿勢のまま消える事態を防ぐ
    const liftAll = liftEff + (e.restLift || 0);
    const visSink = Math.max(0, e.vertSink - liftAll);
    fadeBySink(e, visSink);
    // v24 (保険) → v28: 停滞決着は「支持がない」場合だけに限定
    // する。支持があるのに逃がしでも沈めない場合は rest へ出さず
    // (真下に穴があるのに再開しない凍結の再発防止)、拘束リフトを
    // 無効化して時計どおりに沈め切る (dropForceSink)。入口ゲート
    // を通った物だけがここへ来るため、角のはみ出しは本家同等の
    // すり抜けとして許容する範囲に限る
    if (liftAll > 0.02 && visSink <= (e.vertVisPrev ?? visSink) + 0.0005) {
      e.vertStallT = (e.vertStallT || 0) + dt;
      if (e.vertStallT > 0.8) {
        e.vertStallT = 0;
        if (!holeSupports(e)) { exitVertDrop(e); return; }
        e.dropForceSink = true;
      }
    } else e.vertStallT = 0;
    if (liftAll > 0.02 && visSink < e.vertSink - 0.02) {
      // 支持はあるが拘束で沈めない (縁に乗っている): 時計だけを
      // 可視沈下へ同期する。このフレームの見た目 (リフト込みの
      // 姿勢) は既に正しく、同期が画面に出ることはない
      e.vertSink = visSink;
      e.dropT = (e.dropDurV || 0.3) * Math.pow(THREE.MathUtils.clamp(visSink / Math.max(0.1, e.sinkTotal), 0, 1), 1 / (e.dropCurvePow || 1.6));
      e.vertVisPrev = visSink;
    } else {
      e.vertVisPrev = visSink;
    }
    sinkSoundTry(e);
    if (e.vertSink >= e.sinkTotal) finishSwallow(e);
    return;
  }
  const liftV = poseVertical(e, e.vertSink, dropTiltNow);
  applyRestLift(e, dt, supDrop); // v15.2: 離れている間は地面に静置
  // 小物は v16.1 の確定仕様 (中心が開口内なら吸い込み切る) を優先し、
  // 巻き戻さない。それ以外でここへ来るのは支持喪失 0.2 秒以内の
  // 非小物だけで、従来どおり姿勢を保持する (出口は上の分岐)
  const liftAll = liftV + (e.restLift || 0);
  const visSink = Math.max(0, e.vertSink - liftAll);
  fadeBySink(e, visSink);
  // v16: 再試行は沈降が実際に進むフレーム (支持あり) だけ。支持が無い
  // フレームで鳴らすと、精算で戻した発音フラグがその場で再消費され、
  // 「沈んでいないのに音だけ鳴る」症状が再発する
  if (supDrop) sinkSoundTry(e);
  if (supDrop && e.vertSink >= e.sinkTotal) finishSwallow(e);
}
