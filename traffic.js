// traffic.js — 信号と車両の走行・補充
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { hash2 } from './config.js?v=58';
import { scene } from './engine.js?v=58';
import { EDIBLE_DEFS, clearFallFlags, regEdible } from './edibles.js?v=58'; // v27 (B-5): clearFallFlags は edibles.js 定義 (ui.js 経由だと循環 import の評価順が壊れる)
import { ROAD_XS, ROAD_ZS } from './town-data.js?v=58';
import { groundYAt } from './hole.js?v=58'; // v33 項目3: 走行車の接地 (hole.js とは元々 simTime で循環)

export const LANE = 1.2;
export const STOP_D = 5.4;
export const DIRS = { E: { x: 1, z: 0 }, W: { x: -1, z: 0 }, S: { x: 0, z: 1 }, N: { x: 0, z: -1 } };
export const REV = { E: 'W', W: 'E', S: 'N', N: 'S' };
export const NX = ROAD_XS.length, NZ = ROAD_ZS.length;
export const NODES = [];
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) NODES.push({ i, j, x: ROAD_XS[i], z: ROAD_ZS[j] });
export function neighborNode(node, dir) {
  const d = DIRS[dir], i = node.i + d.x, j = node.j + d.z;
  return (i < 0 || i >= NX || j < 0 || j >= NZ) ? null : NODES[j * NX + i];
}
/* v44: 商店街・市場大区画 (東) の内側十字路は歩行者専用ストリートとし、
 * 車両の経路から外す。閉鎖区間は交点 (80,-16) を挟む4区間:
 *   (80,-48)-(80,-16) / (80,-16)-(80,16) / (48,-16)-(80,-16) / (80,-16)-(112,-16)
 * ノード添字では (7,3)-(7,4) / (7,4)-(7,5) / (6,4)-(7,4) / (7,4)-(8,4)。
 * decideTurn の出口選択と initTraffic の初期配置エッジから除外する。
 * v45: respawnCar の補充方向からも除外する (大公園は中心交点に接する
 * 端ノードがあり、補充が直接閉鎖区間へ入る経路になるため)
 * 閉鎖しても関係する各交点には残り出口が2方向以上あり、町の
 * 到達可能性は保たれる (交点 (80,-16) 自体へは到達しなくなる)
 * v45: 大公園大区画 (南西) も内側十字路を閉じて一続きの敷地にする。
 * 閉鎖区間は中心交点 (-112,112) を挟む4区間:
 *   (-112,80)-(-112,112) / (-112,112)-(-112,144) / (-144,112)-(-112,112) / (-112,112)-(-80,112)
 * ノード添字では (1,7)-(1,8) / (1,8)-(1,9) / (0,8)-(1,8) / (1,8)-(2,8)。
 * こちらも関係する各交点には残り出口が2方向以上あり、到達可能性は
 * 保たれる (交点 (-112,112) 自体へは到達しなくなる)
 * v46: 学校大区画 (北西) も内側十字路を閉じて一続きの敷地にする。
 * 閉鎖区間は中心交点 (-112,-112) を挟む4区間:
 *   (-112,-144)-(-112,-112) / (-112,-112)-(-112,-80) / (-144,-112)-(-112,-112) / (-112,-112)-(-80,-112)
 * ノード添字では (1,0)-(1,1) / (1,1)-(1,2) / (0,1)-(1,1) / (1,1)-(2,1)。
 * 中心交点は将来のマルチ想定スタート A だが、関係する各交点には
 * 残り出口が2方向以上あり、到達可能性は保たれる。中心交点に接する
 * 端ノード (0,1) / (1,0) からの補充も、v45 の segClosed 除外で
 * 閉鎖区間へは入らない
 * v50: 駅前ロータリー大区画 (中央南) は内側の交差点を円形広場に
 * 置き換えるため、中心交点 (-16,16) を挟む4区間を閉鎖する:
 *   (-16,-16)-(-16,16) / (-16,16)-(-16,48) / (-48,16)-(-16,16) / (-16,16)-(16,16)
 * ノード添字では (4,4)-(4,5) / (4,5)-(4,6) / (3,5)-(4,5) / (4,5)-(5,5)。
 * 車に円形広場を周回させるには交通ロジックの新設が要るため、
 * v44〜v46 と同じく区間閉鎖で外周道路へ迂回させる形にする。
 * 関係する各交点には残り出口が2方向以上あり、到達可能性は保たれる
 * (交点 (-16,16) 自体へは到達しなくなる)。中心交点は端ノードでは
 * ないため、補充が直接閉鎖区間へ入る経路もない
 * v57: 港・倉庫大区画 (南東端) も内側十字路を閉じて一続きのヤードに
 * するため、中心交点 (144,144) を挟む区間を閉鎖する。ただしこの
 * 交点はマップ端の角ノード (9,9) で、元々ある方向は2つだけ:
 *   (112,144)-(144,144) / (144,112)-(144,144)
 * ノード添字では (8,9)-(9,9) / (9,8)-(9,9)。両方を閉じると交点
 * (144,144) 自体へは到達しなくなるが、隣接交点 (112,144) / (144,112)
 * には残り出口が2方向ずつあり到達可能性は保たれる。角ノードが
 * 補充候補に残る点は respawnCar 側の候補フィルタで対処する */
export const PED_SEG_KEYS = new Set(['7,3|7,4', '7,4|7,5', '6,4|7,4', '7,4|8,4',
  '1,7|1,8', '1,8|1,9', '0,8|1,8', '1,8|2,8',
  '1,0|1,1', '1,1|1,2', '0,1|1,1', '1,1|2,1',
  '4,4|4,5', '4,5|4,6', '3,5|4,5', '4,5|5,5',
  '8,9|9,9', '9,8|9,9']);
export function segClosed(a, b) {
  return PED_SEG_KEYS.has(`${a.i},${a.j}|${b.i},${b.j}`) || PED_SEG_KEYS.has(`${b.i},${b.j}|${a.i},${a.j}`);
}
export function lanePoint(node, dir, dist) {
  const d = DIRS[dir];
  const ox = dir === 'S' ? LANE : dir === 'N' ? -LANE : 0;
  const oz = dir === 'E' ? -LANE : dir === 'W' ? LANE : 0;
  return { x: node.x + d.x * dist + ox, z: node.z + d.z * dist + oz };
}

export const SIG_CYCLE = 20;
export let simTime = 0;
export function signalFor(dir) {
  const p = simTime % SIG_CYCLE, ns = dir === 'N' || dir === 'S';
  if (ns) return p < 9 ? 'G' : p < 10.5 ? 'Y' : 'R';
  return p < 10.5 ? 'R' : p < 19 ? 'G' : 'Y';
}

export function lineSeg(a, b) {
  return { type: 'line', ax: a.x, az: a.z, bx: b.x, bz: b.z, len: Math.hypot(b.x - a.x, b.z - a.z) };
}
export function bezSeg(p0, c, p2) {
  const pts = [];
  let len = 0, prev = p0;
  for (let k = 1; k <= 20; k++) {
    const t = k / 20, u = 1 - t;
    const p = {
      x: u * u * p0.x + 2 * u * t * c.x + t * t * p2.x,
      z: u * u * p0.z + 2 * u * t * c.z + t * t * p2.z,
    };
    len += Math.hypot(p.x - prev.x, p.z - prev.z); pts.push(p); prev = p;
  }
  return { type: 'bez', p0, c, p2, pts, len };
}
export function segPoint(seg, s) {
  if (seg.type === 'line') {
    const t = seg.len ? s / seg.len : 0;
    return {
      x: seg.ax + (seg.bx - seg.ax) * t, z: seg.az + (seg.bz - seg.az) * t,
      dx: (seg.bx - seg.ax) / (seg.len || 1), dz: (seg.bz - seg.az) / (seg.len || 1),
    };
  }
  let acc = 0, prev = seg.p0;
  for (const p of seg.pts) {
    const d = Math.hypot(p.x - prev.x, p.z - prev.z);
    if (acc + d >= s || p === seg.pts[seg.pts.length - 1]) {
      const t = d ? (s - acc) / d : 0;
      return { x: prev.x + (p.x - prev.x) * t, z: prev.z + (p.z - prev.z) * t, dx: (p.x - prev.x) / (d || 1), dz: (p.z - prev.z) / (d || 1) };
    }
    acc += d; prev = p;
  }
  const last = seg.pts[seg.pts.length - 1];
  return { x: last.x, z: last.z, dx: seg.p2.x - seg.c.x, dz: seg.p2.z - seg.c.z };
}

export const cars = [];
export function makeCarSegToStop(car, fromNode, dir) {
  const next = neighborNode(fromNode, dir);
  car.seg = lineSeg(lanePoint(fromNode, dir, STOP_D), lanePoint(next, dir, -STOP_D));
  car.s = 0; car.state = 'toStop'; car.endNode = next; car.dir = dir;
}
export function decideTurn(car) {
  const B = car.endNode, dir = car.dir;
  // v44: 歩行者専用ストリートの閉鎖区間へ出る出口は選ばない
  const exits = Object.keys(DIRS).filter(d => {
    const n = neighborNode(B, d);
    return n && d !== REV[dir] && !segClosed(B, n);
  });
  const nd = exits[Math.floor(Math.random() * exits.length)];
  if (nd === dir) {
    // v15.1 (項目3): 直進時は交差点ボックス内 (-STOP_D → +STOP_D) も
    // 直線セグメントでつなぐ。従来は makeCarSegToStop が +STOP_D から
    // 始まるセグメントへ即切り替えたため、車がボックス幅 (10.8m) を
    // 丸ごと瞬間移動していた (実測: 240 秒で 322 回、全て 10.8m の
    // ジャンプ)。旋回 (ベジェ) は元々ボックス内を連続に結んでいた
    car.seg = lineSeg(lanePoint(B, dir, -STOP_D), lanePoint(B, dir, STOP_D));
    car.s = 0; car.state = 'cross'; car.turnNode = B; car.turnDir = nd;
    return;
  }
  const p0 = lanePoint(B, dir, -STOP_D);
  const p2 = lanePoint(B, nd, STOP_D);
  const dIn = DIRS[dir], dOut = DIRS[nd];
  const rx = p2.x - p0.x, rz = p2.z - p0.z;
  const det = dIn.x * dOut.z - dIn.z * dOut.x;
  const t = (rx * dOut.z - rz * dOut.x) / det;
  const c = { x: p0.x + dIn.x * t, z: p0.z + dIn.z * t };
  car.seg = bezSeg(p0, c, p2);
  car.s = 0; car.state = 'turn'; car.turnNode = B; car.turnDir = nd;
}
export function initTraffic(carModels) {
  const edges = [];
  for (const n of NODES) for (const d of Object.keys(DIRS)) {
    const nn = neighborNode(n, d);
    if (nn && !segClosed(n, nn)) edges.push([n, d]); // v44: 閉鎖区間は初期配置からも外す
  }
  const picks = [0, 11, 23, 34, 46, 57, 69, 80, 92, 103, 115, 126, 138, 149, 161, 172, 184, 195, 207, 218,
    // v6: 走行車 20→30台 (賑わい追加)。既存と重ならないエッジから補充
    6, 17, 29, 40, 52, 63, 75, 86, 98, 109];
  picks.forEach((ei, k) => {
    const [from, dir] = edges[ei % edges.length];
    const model = carModels[k % carModels.length];
    const o = model.clone(true);
    // v40: 車種別スケールは town-build 側の userData.trafficScale に集約
    // (旧: carModels[6] = delivery の位置依存で 1.3 にしていた)
    o.scale.setScalar(model.userData.trafficScale || 1.45);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    scene.add(o);
    // v40: 緊急車両 (userData.emergency) の巡航速度は通常車の 1.5 倍
    // (ユーザー指示)。旋回時の制限速度 (3.4) と加減速は全車共通のまま
    const emergency = !!model.userData.emergency;
    const car = { obj: o, speed: 0, cruise: (6.4 + (k % 4) * 0.5) * (emergency ? 1.5 : 1), emergency, seg: null, s: 0, state: 'toStop', dir, endNode: null, dead: false, respawnT: 0, baseScale: o.scale.x };
    makeCarSegToStop(car, from, dir);
    car.s = car.seg.len * (0.15 + 0.6 * hash2(k, 7));
    cars.push(car);
    // 走行車も吸い込み対象（吸われるとマップ端から補充される）。
    // サイズは駐車車両と同じ実寸表（EDIBLE_DEFS）を車の配置 scale で換算する。
    const cdef = EDIBLE_DEFS.get(model) || { size: 1.5, len: 2.6 };
    o.updateMatrixWorld(true);
    const cbox = new THREE.Box3().setFromObject(o);
    car.edible = regEdible('car' + k, cdef.size * car.baseScale, 'car', {
      type: 'car', car, pos: o.position,
      len: (cdef.len || cdef.size) * car.baseScale,
      height: Math.max(0.1, cbox.max.y - cbox.min.y),
    });
  });
}
// 吸われた車の補充: ランダムな端の交差点から再登場させる
export function respawnCar(car) {
  // v57: 港の中心交点 (144,144) = ノード (9,9) は角の端ノードで、
  // v57 の区間閉鎖で開いた方向が0になる。候補に残ると ds が空に
  // なって方向が引けず壊れるため、開いた方向が1つ以上ある端
  // ノードだけを補充候補にする (他の端ノードは全て該当する)
  const edgeNodes = NODES.filter(n => (n.i === 0 || n.j === 0 || n.i === NX - 1 || n.j === NZ - 1) &&
    Object.keys(DIRS).some(d => { const nn = neighborNode(n, d); return nn && !segClosed(n, nn); }));
  // v15.1: 補充位置が他車と重なると、重なったまま離れられない組が
  // できるため、開始点の近くに他車がいない候補を優先する (最大5回)
  let from = null, dir = null;
  for (let tries = 0; tries < 5; tries++) {
    const f = edgeNodes[Math.floor(Math.random() * edgeNodes.length)];
    // v45: 閉鎖区間 (歩行者専用ストリート/大公園) へ直接出る方向は除外する。
    // 大公園の中心交点 (-112,112) に接する端ノード (0,8)/(2,8)/(1,9) は
    // 1区間目が閉鎖区間そのもののため、除外しないと補充車が閉鎖区間へ
    // 進入し、中心交点で出口が無くなる (v44 の市場は中心に接する端
    // ノードが無く、この経路では進入しなかった)
    const ds = Object.keys(DIRS).filter(d => { const n = neighborNode(f, d); return n && !segClosed(f, n); });
    const d = ds[Math.floor(Math.random() * ds.length)];
    const sp = lanePoint(f, d, STOP_D);
    const crowded = cars.some(o => o !== car && !o.dead &&
      Math.hypot(o.obj.position.x - sp.x, o.obj.position.z - sp.z) < 7);
    from = f; dir = d;
    if (!crowded) break;
  }
  car.obj.visible = true;
  car.obj.quaternion.identity();
  car.obj.scale.setScalar(car.baseScale);
  car.speed = 0;
  car.dead = false;
  // v4.2: 補充時に edible の state を idle へ戻す（監査 H1: 戻し忘れで
  // 補充された車が二度と吸えなくなっていた）
  if (car.edible) { car.edible.state = 'idle'; car.edible.t = 0; clearFallFlags(car.edible); } // v27 (B-5): respawnCar だけ clearFallFlags を呼んでおらず、落下フラグ (sinkSounded 等) が idle の車に残留していた (歩行者・動物と揃える)
  makeCarSegToStop(car, from, dir);
  car.s = 0;
}
export function updateTraffic(dt) {
  for (let ci = 0; ci < cars.length; ci++) {
    const car = cars[ci];
    if (car.dead) { // 吸い込み中/補充待ちの車は走行更新しない
      if (car.respawnT > 0) { car.respawnT -= dt; if (car.respawnT <= 0) respawnCar(car); }
      continue;
    }
    let target = car.state === 'turn' ? 3.4 : car.cruise;
    let mustStop = false, remain = Infinity;
    if (car.state === 'toStop') {
      remain = car.seg.len - car.s;
      const sig = signalFor(car.dir);
      if (sig === 'R' || (sig === 'Y' && remain > 5)) mustStop = true;
      if (mustStop) target = Math.min(target, Math.max(0, remain * 1.3));
    }
    // v15.1 (項目4): 簡易な車間保持。従来は追従制御がなく、停止線の
    // 行列や減速中の前車へめり込んでいた (監査: 車同士の重なりが
    // 120 秒で 5,042 件、最大 1.66m)。同じ向きの先行車が近ければ、
    // その速度と車間に合わせて目標速度を下げる
    {
      const fx = Math.sin(car.obj.rotation.y), fz = Math.cos(car.obj.rotation.y);
      let lead = null, leadGap = Infinity;
      for (let oi = 0; oi < cars.length; oi++) {
        const o = cars[oi];
        if (o === car || o.dead) continue;
        // 先行車は同じ向きに進む車だけ。交差点で鼻先を突き合わせた
        // 対向車同士が互いを先行車とみなして両方止まり続ける
        // デッドロック (実測: turn 状態のまま速度 0 で固定) を防ぐ
        const ofx = Math.sin(o.obj.rotation.y), ofz = Math.cos(o.obj.rotation.y);
        if (fx * ofx + fz * ofz < 0.5) continue;
        const dx = o.obj.position.x - car.obj.position.x, dz = o.obj.position.z - car.obj.position.z;
        const fwd = dx * fx + dz * fz;
        if (fwd > 10) continue;
        if (fwd < 0.5) {
          // ほぼ重なっている相手 (補充位置が他車と重なった場合など):
          // 自分より後ろの車は相手側の追従に任せ、同位置の場合は
          // 配列の後方を先行とする決め方で片方だけが譲る (両方の車が
          // 止まったまま離れられなくなるデッドロックの回避)
          if (fwd < -0.05) continue;
          if (fwd <= 0.05 && oi < ci) continue;
        }
        if (Math.abs(-dx * fz + dz * fx) > 1.7) continue; // 横ずれが大きい = 別レーン/対向
        const gap = fwd - 4.6; // 車長ぶんを差し引いた実質車間
        if (gap < leadGap) { leadGap = gap; lead = o; }
      }
      if (lead && leadGap < 4.5) {
        target = Math.min(target, Math.max(0, lead.speed * THREE.MathUtils.clamp(leadGap / 3, 0, 1) + (leadGap - 1.2) * 0.8));
      }
    }
    const accel = target > car.speed ? 3.5 : 7;
    car.speed += THREE.MathUtils.clamp(target - car.speed, -accel * dt, accel * dt);
    car.s += car.speed * dt;
    if (car.s >= car.seg.len) {
      if (mustStop) { car.s = car.seg.len; car.speed = 0; }
      else if (car.state === 'turn' || car.state === 'cross') {
        const B = car.turnNode, nd = car.turnDir;
        car.dir = nd; makeCarSegToStop(car, B, nd);
      } else decideTurn(car);
    }
    const p = segPoint(car.seg, Math.min(car.s, car.seg.len));
    // v33 項目3: 走行車も地面タイルの上面に揃える (従来は y=0 で
    // タイヤが 0.16m 埋まっていた)。車の edible の pos は obj.position
    // そのもの (共有参照) のため、落下開始の fromY も自動で揃う
    car.obj.position.set(p.x, groundYAt(p.x, p.z), p.z);
    car.obj.rotation.y = Math.atan2(p.dx, p.dz);
  }
}
window.__carDebug = () => cars.map(c => ({
  x: +c.obj.position.x.toFixed(1), z: +c.obj.position.z.toFixed(1),
  rotX: +c.obj.rotation.x.toFixed(3), rotZ: +c.obj.rotation.z.toFixed(3), // v27: リセット復帰 (B-2) の機械確認用
  dir: c.dir, state: c.state, speed: +c.speed.toFixed(1),
  cruise: +c.cruise.toFixed(2), emg: !!c.emergency, // v40: 緊急車両の速度確認用
  dead: c.dead, edible: c.edible ? c.edible.state : null,
}));
window.__signalDebug = () => ({ t: +simTime.toFixed(1), NS: signalFor('N'), EW: signalFor('E') });

/* ---------- pedestrians walking the sidewalks ---------- */
// phi = native forward offset: rotation.y = atan2(dx,dz) - phi faces the movement direction

// 他モジュールからの書き込みを受けるためのセッター (ES Modules では import 先の let を直接代入できないため)
export function setSimTime(v) { simTime = v; }
