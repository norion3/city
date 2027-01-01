// fall-probes.js — 検証フック (window.__*) — ハーネス・監査用。本番の挙動には関与しない
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { scene } from './engine.js?v=54';
import { M } from './loader.js?v=54';
import { EDIBLE_DEFS, edibles } from './edibles.js?v=54';
import { cars } from './traffic.js?v=54';
import { walkers } from './walkers.js?v=54';
import { animals } from './animals.js?v=54';
import { groundYAt, holeGroundY, holeState, pitDepthFor } from './hole.js?v=54';
import { FALL_PROFILE, _IDENT_Q, _probeQ, _qInv, edibleTransform } from './fall-shared.js?v=54';
import { _cwV, clampPitWall } from './fall-pose.js?v=54';
import { CUT_R, GROUND_LAYER, RIM_IN, RIM_LIFT, RIM_OUT, _bpV, _hp, _obbDepth, _staticOBB, anyTransparentOf, collectHullPts, computeBasePts, groundPtsOf, measureFall, measureFootprint, minOpacityOf } from './fall-geom.js?v=54';
import { holeSupports, judgePos } from './fall-gates.js?v=54';

window.__clampDebug = () => ({ ..._clampDbg });
// 項目4 切り分け用: ハル点を高さで切り、帯ごとの水平方向の広がりを返す
// (広い広がりが低い帯だけなら土台スラブ、高い帯まで広ければ壁)
window.__hullSlice = (key) => {
  const e = edibles.find(x => x.key === key && x.state === 'idle');
  if (!e) return null;
  measureFootprint(e);
  const pts = collectHullPts(e);
  const o = edibleTransform(e);
  const s = o.scale.x;
  const bands = { low: { n: 0, ex: 0, ez: 0 }, mid: { n: 0, ex: 0, ez: 0 }, high: { n: 0, ex: 0, ez: 0 } };
  const tmp = new THREE.Vector3();
  for (const p of pts) {
    tmp.copy(p).multiplyScalar(s);
    const hFrac = e.height > 0 ? tmp.y / e.height : 0;
    const b = hFrac < 0.12 ? bands.low : hFrac < 0.5 ? bands.mid : bands.high;
    b.n++;
    if (Math.abs(tmp.x) > b.ex) b.ex = Math.abs(tmp.x);
    if (Math.abs(tmp.z) > b.ez) b.ez = Math.abs(tmp.z);
  }
  const f = (b) => ({ n: b.n, ex: +b.ex.toFixed(2), ez: +b.ez.toFixed(2) });
  return { key, height: +e.height.toFixed(2), fpEx: +(e.fpEx || 0).toFixed(2), fpEz: +(e.fpEz || 0).toFixed(2), low: f(bands.low), mid: f(bands.mid), high: f(bands.high) };
};
// 切り分け用: 指定 edible の現在姿勢で浅層スコープの貫通量を測り、
// 同じ姿勢へクランプを 1 回適用した場合の結果も返す
window.__clampTest = (key) => {
  const e = edibles.find(x => x.key === key && (x.state === 'swallowing' || x.state === 'leaning'));
  if (!e) return null;
  const o = edibleTransform(e);
  const pos = o.position.clone(), quat = o.quaternion.clone();
  const penOf = (p, q) => {
    const pts = collectHullPts(e);
    const s = o.scale.x;
    const R = holeState.displayD / 2, depth = pitDepthFor(holeState.displayD);
    let pen = 0;
    for (let i = 0; i < pts.length; i++) {
      _cwV.copy(pts[i]).multiplyScalar(s).applyQuaternion(q).add(p);
      if (_cwV.y >= -0.01 || _cwV.y < -3.0) continue;
      const rho = Math.hypot(_cwV.x - holeState.pos.x, _cwV.z - holeState.pos.z);
      if (rho > R) continue;
      pen = Math.max(pen, rho - R * (0.96 - 0.18 * Math.min(1, -_cwV.y / depth)));
    }
    return +pen.toFixed(3);
  };
  const before = penOf(pos, quat);
  clampPitWall(e, pos, quat);
  const after = penOf(pos, quat);
  return { key, state: e.state, vertPhase: e.vertPhase || null, before, after, moved: +pos.distanceTo(o.position).toFixed(3), scale: { x: +o.scale.x.toFixed(2), y: +o.scale.y.toFixed(2), z: +o.scale.z.toFixed(2) }, type: e.type };
};
window.__penProbe = () => edibles
  .filter(e => e.state === 'swallowing' || e.state === 'leaning')
  .map(e => {
    const o = edibleTransform(e);
    let tiltNow = 0;
    if (e.state === 'leaning') tiltNow = e.leanAngle || 0; // v14: 傾き状態の総角度
    else if (e.fromQuat) { // 現在姿勢の傾き (fromQuat からの回転角)
      _probeQ.copy(o.quaternion).multiply(_qInv.copy(e.fromQuat).invert());
      tiltNow = 2 * Math.acos(Math.min(1, Math.abs(_probeQ.w)));
    }
    return {
      key: e.key, kind: e.kind, cls: e.fallProf ? Object.keys(FALL_PROFILE).find(k => FALL_PROFILE[k] === e.fallProf) : null,
      x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
      wx: +o.position.x.toFixed(2), wz: +o.position.z.toFixed(2), wy: +o.position.y.toFixed(2),
      pen: +(e.penNow || 0).toFixed(3), sup: +(e.supportNow || 0).toFixed(2),
      rimPen: +(e.rimPenRaw || 0).toFixed(3),
      held: !!e.held, holdT: +(e.holdT || 0).toFixed(2), catch: !!e.catchMode,
      mode: e.state === 'leaning' ? 'L' : (e.vertical ? 'V' : 'T'),
      leanProg: +(e.leanProg || 0).toFixed(3), committed: !!e.committed,
      vPhase: e.vertPhase || null, vRatio: +(e.vertRatio || 0).toFixed(2), contactC: +(e.contactC || 0).toFixed(2),
      tiltNow: +tiltNow.toFixed(3),
      minOp: minOpacityOf(e), anyTransp: anyTransparentOf(e), // v19: 半透明化全廃の検証 (常に 1 / false が正)
      bldPhase: e.bldPhase || null, // v20: 建物専用経路のフェーズ (phys/rest)
      tiltMax: +(e.tiltMax || 0).toFixed(2), pivotDist: +(e.pivotDist || 0).toFixed(2),
      extraTilt: +(e.dropExtraTilt || 0).toFixed(2),
      phase: e.state === 'leaning' ? 'L' : (e.dropStarted ? 'B2' : (e.t > (e.hangDur || 0) ? 'B1' : 'A')),
      dropV0: +(e.dropV0 || 0).toFixed(2), dropDur: +(e.dropDur || 0).toFixed(2),
      peakSink: e.dropStarted ? +((e.dropV0 || 0) + (e.dropG || 60) * (e.dropDur || 0)).toFixed(1) : 0,
      sinkTotal: +(e.sinkTotal || 0).toFixed(2), toppled: !!e.toppled,
    };
  });
window.__groundPen = () => edibles
  .filter(e => e.state === 'swallowing' || e.state === 'leaning' || e.state === 'toppling')
  .map(e => {
    const o = edibleTransform(e);
    if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
    // 歩行者・動物は hullLiftGround と同じく basePts 基準で測る
    // (bind ポーズ頂点は見た目の表面ではないため)。v30: 建物も
    // 同じく土台輪郭の接地点基準 (groundPtsOf) で測る — 拘束が
    // 解いている点そのものを測るため、張り出し部の通過は
    // めり込みとして数えない
    const gp = groundPtsOf(e);
    const pts = gp ? gp[0] : collectHullPts(e);
    const restArr = gp ? gp[1] : e.hullRest;
    const s = o.scale.x;
    const R = holeState.displayD / 2, cutR = R * CUT_R, ri = R * RIM_IN, ro = R * RIM_OUT;
    const hx = holeState.pos.x, hz = holeState.pos.z;
    let penLayer = 0, penRaw = 0, penBand = 0;
    for (let i = 0; i < pts.length; i++) {
      _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(o.quaternion).add(o.position);
      const dx = _hp.x - hx, dz = _hp.z - hz;
      const d2 = dx * dx + dz * dz;
      const rest = restArr ? restArr[i] : 0;
      if (d2 >= ri * ri && d2 < ro * ro) {
        const pb = (holeGroundY + RIM_LIFT - _hp.y) - rest;
        if (pb > 0 && pb <= 0.5 && pb > penBand) penBand = pb;
      }
      if (d2 < cutR * cutR) continue; // カット円内 = 穴の内側 (ピット壁の領域)
      const pen = (groundYAt(_hp.x, _hp.z) - _hp.y) - rest;
      if (pen > penRaw) penRaw = pen;
      if (pen > 0 && pen <= GROUND_LAYER && pen > penLayer) penLayer = pen;
    }
    return {
      key: e.key, kind: e.kind, state: e.state,
      x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
      cls: e.fallProf ? Object.keys(FALL_PROFILE).find(k => FALL_PROFILE[k] === e.fallProf) : null,
      penGround: +penLayer.toFixed(3), penGroundRaw: +Math.max(0, penRaw).toFixed(3), penBand: +penBand.toFixed(3),
    };
  });
// v15.3 検証用: 落下中の内部進行度 (沈降量・速度・静置リフト・支持)
// 「裏で進行が残っていないか」を数値で見るための読み取り専用フック
window.__fallProbe = () => edibles
  .filter(e => e.state === 'swallowing' || e.state === 'leaning')
  .map(e => ({
    key: e.key, kind: e.kind, state: e.state,
    x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
    vertPhase: e.vertPhase || null,
    poleVert: !!e.poleVert, // v26: ポール類のまっすぐ沈下の確認用
    // v29: 建物物理 (bldFall) の内部進行と可視沈下・スライドの実測用
    physSink: +(e.physSink || 0).toFixed(2), physVisSink: +(e.physVisSink || 0).toFixed(2),
    physRelAng: +(e.physRelAng || 0).toFixed(3), physDrawSink: +(e.physDrawSink || 0).toFixed(2), // v43 追加工事: 解放傾きと描画ベース沈下
    relDbg: e.relDbg ?? null, relDbgVals: e.relDbgVals || null, // v43 追加工事: 解放ゲートの不発理由 (切り分け用)
    physGuardHits: e.physGuardHits || 0, // v33 項目1: 姿勢Y単調ガードの発動回数
    dbgSlideX: +(e.physSlideX || 0).toFixed(2), dbgSlideZ: +(e.physSlideZ || 0).toFixed(2), dbgCov: +(e.physCov || 0).toFixed(2),
    physAng: +(e.physAng || 0).toFixed(3),
    physSlide: +(Math.hypot(e.physSlideX || 0, e.physSlideZ || 0)).toFixed(2),
    objY: +((edibleTransform(e)?.position.y) ?? 0).toFixed(2),
    bldPhase: e.bldPhase || null, bldSink: +(e.bldSink || 0).toFixed(2), // v19
    bldAngle: +(e.bldAngle || 0).toFixed(3), bldSinkT: +(e.bldSinkT || 0).toFixed(2),
    vertSink: +(e.vertSink || 0).toFixed(2), vertVel: +(e.vertVel || 0).toFixed(2),
    sinkCommit: !!e.sinkCommit, sinkSounded: !!e.sinkSounded, // v15.4: 確定と発音の対応確認用
    sinkTotal: +(e.sinkTotal || 0).toFixed(2),
    phaseT: +(e.phaseT || 0).toFixed(2),
    dropT: +(e.dropT || 0).toFixed(2), dropDur: +(e.dropDur || 0).toFixed(2),
    tipSinkT: +(e.tipSinkT || 0).toFixed(2), dropSinkT: +(e.dropSinkT || 0).toFixed(2),
    unsupT: +(e.unsupT || 0).toFixed(2),
    restLift: +(e.restLift || 0).toFixed(2),
    leanProg: +(e.leanProg || 0).toFixed(3),
    t: +(e.t || 0).toFixed(2), sup: e.state === 'swallowing' ? holeSupports(e) : null,
  }));
// v19 検証用: 立位姿勢 (standQuat、無ければ baseQuat) から測った現在の
// 傾きと、判定位置 (倒れた物は立っていた場所) を返す。横倒し静止の
// 「約80°以上で倒れ切っている」ことの機械確認に使う
window.__poseDebug = (key) => edibles
  .filter(e => !key || e.key === key)
  .map(e => {
    const o = edibleTransform(e);
    const ref = e.standQuat || e.baseQuat || _IDENT_Q;
    _probeQ.copy(o.quaternion).multiply(_qInv.copy(ref).invert());
    const tiltFromStand = 2 * Math.acos(Math.min(1, Math.abs(_probeQ.w)));
    const jp = judgePos(e);
    return {
      key: e.key, kind: e.kind, state: e.state, toppled: !!e.toppled,
      tiltFromStand: +tiltFromStand.toFixed(3),
      sx: +jp.x.toFixed(1), sz: +jp.z.toFixed(1),
      x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
    };
  });
// 検証用: 倒れた物の静止クリアランス (toppleRestClear と基準 toppleRest0)
window.__toppleProbe = () => edibles
  .filter(e => e.toppled)
  .map(e => ({
    key: e.key, kind: e.kind,
    rest0: +(e.toppleRest0 || 0).toFixed(3), restClear: +(e.toppleRestClear || 0).toFixed(3),
    err: +(((e.toppleRestClear || 0) - (e.toppleRest0 || 0))).toFixed(3),
    x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
  }));
// 検証用: 接地輪郭点 (現在姿勢でのワールド座標) と静止時食い込み量
window.__basePtsDebug = (key) => {
  const e = edibles.find(x => x.key === key && x.basePts);
  if (!e) return null;
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  return {
    fromY: e.fromY, height: e.height, size: e.size,
    restPen: (e.baseRestPen || []).map(v => +v.toFixed(2)),
    pts: e.basePts.map(p => {
      const w = p.clone();
      if (e.type === 'inst') w.applyMatrix4(o.matrix); else w.applyMatrix4(o.matrixWorld);
      return [+w.x.toFixed(2), +w.y.toFixed(2), +w.z.toFixed(2)];
    }),
  };
};

window.__edibleProbe = (key) => edibles
  .filter(e => !key || e.key === key)
  .map(e => {
    // 静止姿勢 (baseQuat) からの現在の傾き角 (項目8の「揺れゼロ」確認用)
    const o = edibleTransform(e);
    _probeQ.copy(o.quaternion).multiply(_qInv.copy(e.baseQuat || _IDENT_Q).invert());
    const tiltVsBase = 2 * Math.acos(Math.min(1, Math.abs(_probeQ.w)));
    return {
      key: e.key, state: e.state, wobbleT: +(e.wobbleT || 0).toFixed(2),
      wobbling: !!e.wobbling, toppled: !!e.toppled, held: !!e.held,
      tilt: +tiltVsBase.toFixed(4),
      leanProg: +(e.leanProg || 0).toFixed(3), leanAngle: +(e.leanAngle || 0).toFixed(3),
      leanCov: e.leanCov != null ? +e.leanCov.toFixed(2) : null,
      edgeLean: +(e.edgeLean || 0).toFixed(3), // v15 (項目3): 縁接触の蓄積傾き
      edgeCov: e.edgeCov != null ? +e.edgeCov.toFixed(3) : null,
      fpW: e.fpW ? +e.fpW.toFixed(2) : null, x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
    };
  });
// v14 検証用 (項目1): inst 個体の instanceColor を走査し、立っている
// (idle/leaning) 個体で白でないものの数を数える
window.__instColorDebug = () => {
  let buffers = 0, checked = 0, nonWhiteStanding = 0, zeroTotal = 0;
  const seen = new Set();
  for (const e of edibles) {
    if (e.type !== 'inst' || !e.parts) continue;
    for (const p of e.parts) {
      const ic = p.im.instanceColor;
      if (!ic) continue;
      const a = ic.array;
      if (!seen.has(p.im)) { // parts はモデル共有なのでバッファ走査は一度だけ
        seen.add(p.im);
        buffers++;
        for (let i = 0; i + 2 < a.length; i += 3) {
          if (a[i] === 0 && a[i + 1] === 0 && a[i + 2] === 0) zeroTotal++;
        }
      }
      if (e.state === 'idle' || e.state === 'leaning') {
        checked++;
        const i3 = e.index * 3;
        if (Math.abs(a[i3] - 1) > 0.01 || Math.abs(a[i3 + 1] - 1) > 0.01 || Math.abs(a[i3 + 2] - 1) > 0.01) nonWhiteStanding++;
      }
    }
  }
  return { buffers, checked, nonWhiteStanding, zeroTotal };
};
// v14 検証用: 静止物の現在の支持率 (覆われ具合) を測る
window.__supportProbe = (key) => edibles
  .filter(e => e.key === key && e.state === 'idle')
  .map(e => {
    measureFootprint(e);
    measureFall(e);
    return { key: e.key, sup: +(e.supportNow || 0).toFixed(3), x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1), fpW: +e.fpW.toFixed(2), fpL: +e.fpL.toFixed(2) };
  });
window.__footprintDebug = (key) => edibles
  .filter(e => e.state === 'idle' && (!key || e.key === key))
  .slice(0, 12)
  .map(e => {
    measureFootprint(e);
    return {
      key: e.key, defSize: +e.size.toFixed(2), defLen: +e.len.toFixed(2),
      fpW: +e.fpW.toFixed(2), fpL: +e.fpL.toFixed(2),
      height: +e.height.toFixed(2), kind: e.kind, toppled: !!e.toppled,
      x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
    };
  });
// 項目8: 配置済みモデルと吸い込み登録の突き合わせ。
// instLists は flush 後に clear されるため、配置数はシーン内の
// InstancedMesh をモデル側メッシュ (geometry+material 参照一致) と
// 突き合わせて数える
window.__edibleAudit = () => {
  const byKey = new Map();
  const row = (key) => {
    if (!byKey.has(key)) byKey.set(key, { key, placed: 0, registered: 0, hasDef: false });
    return byKey.get(key);
  };
  // モデルキー -> そのモデルの (geometry, material) ペア集合
  const sigToKey = new Map();
  for (const [k, model] of Object.entries(M)) {
    if (!model || !model.traverse) continue;
    model.traverse(n => {
      if (n.isMesh) {
        const sig = n.geometry.uuid + '|' + (Array.isArray(n.material) ? n.material.map(m => m.uuid).join(',') : n.material.uuid);
        if (!sigToKey.has(sig)) sigToKey.set(sig, k);
      }
    });
    if (EDIBLE_DEFS.get(model)) row(k).hasDef = true;
  }
  const placedPerKey = new Map(); // key -> Map(count -> true) (サブメッシュごとに同数が並ぶため最大値を取る)
  scene.traverse(n => {
    if (!n.isInstancedMesh) return;
    const sig = n.geometry.uuid + '|' + (Array.isArray(n.material) ? n.material.map(m => m.uuid).join(',') : n.material.uuid);
    const key = sigToKey.get(sig);
    if (!key) return;
    if (!placedPerKey.has(key)) placedPerKey.set(key, new Set());
    placedPerKey.get(key).add(n.count);
  });
  for (const [key, counts] of placedPerKey) row(key).placed = Math.max(...counts);
  for (const e of edibles) {
    if (e.type === 'obj' || e.type === 'inst') row(e.key).registered++;
  }
  const rows = [...byKey.values()].sort((a, b) => a.key.localeCompare(b.key));
  return { totalEdibles: edibles.length, rows };
};
// 項目5: 落下中オブジェクトのハル点がピット内壁 (深さで 0.96R→0.78R に
// テーパー) を貫く最大量。壁半径は buildHole の筒ジオメトリと同一式
window.__wallPen = () => {
  const R = holeState.displayD / 2, depth = pitDepthFor(holeState.displayD);
  const wallR = d => R * (0.96 - 0.18 * THREE.MathUtils.clamp(d / depth, 0, 1));
  const out = [];
  for (const e of edibles) {
    if (e.state !== 'swallowing' && e.state !== 'leaning') continue;
    const pts = collectHullPts(e);
    if (!pts.length) continue;
    const o = edibleTransform(e);
    if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
    const s = o.scale.x;
    let maxPen = 0, worst = null, penNear = 0, penShallow = 0, worstS = null;
    for (let i = 0; i < pts.length; i++) {
      _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(o.quaternion).add(o.position);
      if (_hp.y >= -0.01) continue; // 地上に出ている点は壁と無関係
      const rho = Math.hypot(_hp.x - holeState.pos.x, _hp.z - holeState.pos.z);
      const pen = rho - wallR(-_hp.y);
      if (pen > maxPen) { maxPen = pen; worst = { x: +_hp.x.toFixed(1), z: +_hp.z.toFixed(1), y: +_hp.y.toFixed(2), rho: +rho.toFixed(2) }; }
      // rim 外周 (rho <= R) の内側にある点だけの貫通量。rim の外の点は
      // 地面の下に埋まっており、どの視点からも壁面の見た目には現れない
      if (rho <= R && pen > penNear) penNear = pen;
      // 浅い層 (深さ 3m まで) だけの貫通量。深い点は深度フェードで
      // 見えなくなるため、実際に壁を突き抜けて見えるのは浅い層
      if (rho <= R && -_hp.y <= 3.0 && pen > penShallow) { penShallow = pen; worstS = { x: +_hp.x.toFixed(1), z: +_hp.z.toFixed(1), y: +_hp.y.toFixed(2), rho: +rho.toFixed(2) }; }
    }
    out.push({ key: e.key, kind: e.kind, mode: e.state === 'leaning' ? 'L' : (e.vertical ? 'V' : 'T'), maxPen: +maxPen.toFixed(3), penNear: +penNear.toFixed(3), penShallow: +penShallow.toFixed(3), ex: +e.pos.x.toFixed(1), ez: +e.pos.z.toFixed(1), worst, worstS });
  }
  return out;
};
// 項目4: 移動体 (歩行者・動物・車) と静止物/移動体同士の重なりを測る。
// 歩行者・動物は中心円、車は接地輪郭点で判定する
window.__overlapSample = () => {
  const statics = [];
  for (const e of edibles) {
    if ((e.type === 'obj' || e.type === 'inst') && e.state === 'idle' && !e.toppled) statics.push(_staticOBB(e));
  }
  const hits = [];
  const testCircle = (who, kind, x, z, r) => {
    for (const obb of statics) {
      const dx = x - obb.x, dz = z - obb.z;
      const rr = r + Math.max(obb.hx, obb.hz);
      if (dx * dx + dz * dz > rr * rr) continue;
      const d = _obbDepth(obb, x, z, r);
      if (d > 0.02) hits.push({ a: who, aKind: kind, b: obb.key, bKind: obb.kind, depth: +d.toFixed(2), x: +x.toFixed(1), z: +z.toFixed(1) });
    }
  };
  for (const w of walkers) { if (!w.dead && !w.swallowing) testCircle('walker', 'walker', w.obj.position.x, w.obj.position.z, 0.32); }
  for (const a of animals) { if (!a.dead && !a.swallowing) testCircle('animal:' + a.spec.path.split('/').pop(), 'animal', a.obj.position.x, a.obj.position.z, (a.spec.size || 0.6) / 2); }
  // 車: 接地輪郭点が静止物 OBB の内側に入った深さ
  for (const c of cars) {
    if (c.dead || !c.edible || c.edible.state !== 'idle') continue;
    const pts = computeBasePts(c.edible);
    const o = c.obj; o.updateMatrixWorld(true);
    for (const p of pts) {
      _bpV.copy(p).applyMatrix4(o.matrixWorld);
      for (const obb of statics) {
        const dx = _bpV.x - obb.x, dz = _bpV.z - obb.z;
        const rr = Math.max(obb.hx, obb.hz) + 0.5;
        if (dx * dx + dz * dz > rr * rr) continue;
        const d = _obbDepth(obb, _bpV.x, _bpV.z, 0);
        if (d > 0.02) { hits.push({ a: 'car', aKind: 'car', b: obb.key, bKind: obb.kind, depth: +d.toFixed(2), x: +_bpV.x.toFixed(1), z: +_bpV.z.toFixed(1) }); break; }
      }
    }
  }
  // 移動体同士 (歩行者・動物は円同士)
  const movers = [];
  for (const w of walkers) if (!w.dead && !w.swallowing) movers.push({ id: 'walker', kind: 'walker', x: w.obj.position.x, z: w.obj.position.z, r: 0.32 });
  for (const a of animals) if (!a.dead && !a.swallowing) movers.push({ id: 'animal:' + a.spec.path.split('/').pop(), kind: 'animal', x: a.obj.position.x, z: a.obj.position.z, r: (a.spec.size || 0.6) / 2 });
  for (let i = 0; i < movers.length; i++) for (let j = i + 1; j < movers.length; j++) {
    const A = movers[i], B = movers[j];
    const d = Math.hypot(A.x - B.x, A.z - B.z);
    if (d < A.r + B.r - 0.02) hits.push({ a: A.id, aKind: A.kind, b: B.id, bKind: B.kind, depth: +(A.r + B.r - d).toFixed(2), x: +A.x.toFixed(1), z: +A.z.toFixed(1), pair: true });
  }
  // 車同士: 輪郭点 vs 相手 OBB
  const carObbs = [];
  for (const c of cars) {
    if (c.dead || !c.edible || c.edible.state !== 'idle') continue;
    measureFootprint(c.edible);
    carObbs.push({ c, obb: { x: c.obj.position.x, z: c.obj.position.z, hx: (c.edible.fpEx || c.edible.fpL) / 2, hz: (c.edible.fpEz || c.edible.fpW) / 2, yaw: c.obj.rotation.y } });
  }
  for (const A of carObbs) {
    const pts = computeBasePts(A.c.edible);
    A.c.obj.updateMatrixWorld(true);
    for (const B of carObbs) {
      if (A === B) continue;
      for (const p of pts) {
        _bpV.copy(p).applyMatrix4(A.c.obj.matrixWorld);
        const d = _obbDepth(B.obb, _bpV.x, _bpV.z, 0);
        if (d > 0.02) { hits.push({ a: 'car', aKind: 'car', b: 'car', bKind: 'car', depth: +d.toFixed(2), x: +_bpV.x.toFixed(1), z: +_bpV.z.toFixed(1), pair: true }); break; }
      }
    }
  }
  return hits;
};
// 項目6: 小さい移動体・静止物のランタイムテクスチャ状態
window.__texAudit = () => {
  const F = { 9728: 'NEAREST', 9729: 'LINEAR', 9984: 'NEAREST_MIPMAP_NEAREST', 9985: 'LINEAR_MIPMAP_NEAREST', 9986: 'NEAREST_MIPMAP_LINEAR', 9987: 'LINEAR_MIPMAP_LINEAR' };
  const info = (obj) => {
    let r = null;
    obj.traverse(n => {
      if (r || !n.isMesh) return;
      const ms = Array.isArray(n.material) ? n.material : [n.material];
      for (const m of ms) if (m && m.map) { r = { mag: F[m.map.magFilter] || m.map.magFilter, min: F[m.map.minFilter] || m.map.minFilter, aniso: m.map.anisotropy, hasMap: true }; return; }
    });
    return r || { hasMap: false };
  };
  const out = { animals: [], walkers: [], smallStatics: [] };
  const seenA = new Set();
  for (const a of animals) {
    const sp = a.spec.path.split('/').pop();
    if (seenA.has(sp)) continue; seenA.add(sp);
    out.animals.push({ sp, h: a.spec.h, ...info(a.obj) });
  }
  const seenW = new Set();
  for (const w of walkers) {
    const sp = w.spec.path.split('/').pop();
    if (seenW.has(sp)) continue; seenW.add(sp);
    out.walkers.push({ sp, scale: w.spec.scale, ...info(w.obj) });
  }
  for (const key of ['cat', 'dog', 'bicycle', 'moped', 'cone', 'coneS', 'springDuck', 'chick']) {
    if (M[key]) out.smallStatics.push({ key, ...info(M[key]) });
  }
  return out;
};
// 検証用: 倒れている/倒れ中の物
window.__toppleDebug = () => edibles
  .filter(e => e.toppled || e.state === 'toppling')
  .map(e => ({
    key: e.key, state: e.state, toppled: !!e.toppled,
    fpW: +(e.fpW || 0).toFixed(2), fpL: +(e.fpL || 0).toFixed(2),
    x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
  }));
