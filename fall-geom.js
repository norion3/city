// fall-geom.js — 形状計測と地面拘束 (接地輪郭・ハル・地面を透けない拘束・フットプリント実測)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { groundYAt, holeGroundY, holeState } from './hole.js?v=54';
import { edibleTransform } from './fall-shared.js?v=54';

export const _bpV = new THREE.Vector3();
// 接地輪郭点 (変換オブジェクトのローカル座標) と静止時の食い込み量を作る。
// 落下開始時 (静止姿勢) に1回だけ呼ばれる
export function computeBasePts(e) {
  if (e.basePts) return e.basePts;
  const o = edibleTransform(e);
  const pts = [], restPen = [];
  const finish = () => { e.basePts = pts; e.baseRestPen = restPen; return pts; };
  if (e.type === 'walker' || e.type === 'animal') {
    // 小型の移動体は円形フットプリントで近似する (接地輪郭 = size/2 の円周)
    const r = e.size / 2;
    o.updateMatrixWorld(true);
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      const p = new THREE.Vector3(Math.cos(a) * r, 0, Math.sin(a) * r);
      _bpV.copy(p).applyMatrix4(o.matrixWorld);
      pts.push(p);
      restPen.push(groundYAt(_bpV.x, _bpV.z) - _bpV.y);
    }
    return finish();
  }
  // 実ジオメトリの全頂点をワールド座標で集める
  const raw = [];
  const pos = new THREE.Vector3();
  const collect = (geom, mtx) => {
    const attr = geom && geom.attributes && geom.attributes.position;
    if (!attr) return;
    for (let i = 0; i < attr.count; i++) {
      pos.fromBufferAttribute(attr, i).applyMatrix4(mtx);
      raw.push(pos.x, pos.y, pos.z);
    }
  };
  let toLocal; // ワールド点 → 変換オブジェクトのローカル点
  if (e.type === 'inst') {
    o.updateMatrix();
    const inv = new THREE.Matrix4().copy(o.matrix).invert();
    const tmp = new THREE.Matrix4();
    for (const p of e.parts) {
      tmp.multiplyMatrices(o.matrix, p.world);
      collect(p.im.geometry, tmp);
    }
    toLocal = (v) => v.applyMatrix4(inv);
  } else {
    o.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    o.traverse(n => { if (n.isMesh) collect(n.geometry, n.matrixWorld); });
    toLocal = (v) => v.applyMatrix4(inv);
  }
  // フットプリント輪郭 = 全頂点の XZ 投影の外形。角度ビンごとに最遠の
  // 頂点を残す。選ばれた頂点の Y 自体は判定に使わない: めり込みと支持は
  // 「静止時の高さからどれだけ沈んだか」(相対量) で測るため、中心原点
  // モデル (形状の下半分が地中) や横倒し円柱 (接地線が細い) でも正しく
  // 働く。接地平面で切る方式は円柱で輪郭が線に潰れたため不採用 (実測)
  let cx = 0, cz = 0, cnt = 0;
  for (let i = 0; i < raw.length; i += 3) { cx += raw[i]; cz += raw[i + 2]; cnt++; }
  if (!cnt) {
    // フォールバック: size/len の矩形輪郭 (8点、ローカル原点平面)
    const a = (e.len || e.size) / 2, b = e.size / 2;
    for (const [x, z] of [[a, b], [a, -b], [-a, b], [-a, -b], [a, 0], [-a, 0], [0, b], [0, -b]]) {
      pts.push(new THREE.Vector3(x, 0, z));
      restPen.push(0);
    }
    return finish();
  }
  cx /= cnt; cz /= cnt;
  const NB = 20, bins = new Array(NB).fill(null);
  for (let i = 0; i < raw.length; i += 3) {
    const dx = raw[i] - cx, dz = raw[i + 2] - cz;
    const d2 = dx * dx + dz * dz;
    const bi = Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * NB) % NB;
    if (!bins[bi] || d2 > bins[bi][3]) bins[bi] = [raw[i], raw[i + 1], raw[i + 2], d2];
  }
  for (const bn of bins) {
    if (!bn) continue;
    restPen.push(groundYAt(bn[0], bn[2]) - bn[1]);
    pts.push(toLocal(new THREE.Vector3(bn[0], bn[1], bn[2])));
  }
  return finish();
}
/* ---------- v13: ハル点と「縁は固い」表面モデル ---------- */
// 実機指摘: 落ちる時に青いリング (淵) へ物がめり込んで見える。淵は穴の
// 一部ではなく物理的には「はじかれる固い縁」であるべきで、開口はリング
// 内側の黒い部分だけ。そこで表面を3領域で定義する:
//   - 開口 (リング内周 0.86R 未満): 自由に沈める
//   - リング帯 (0.86R〜1.0R): 固い縁。表面はリング上面 (穴の地面高さ
//     +0.045)。物はここに「乗る」ことはあっても沈むことはない
//   - 外側: 通常の地面 (groundYAt)
// R は表示半径 (displayD/2)。リングの内外半径は holeGroup の
// RingGeometry(0.86, 1.0) と group スケールから来る実寸
export const RIM_IN = 0.86, RIM_OUT = 1.0, RIM_LIFT = 0.045;
export function surfYAt(x, z) {
  const dx = x - holeState.pos.x, dz = z - holeState.pos.z;
  const d2 = dx * dx + dz * dz;
  const hr = holeState.displayD / 2;
  const ri = hr * RIM_IN, ro = hr * RIM_OUT;
  if (d2 < ri * ri) return -Infinity; // 開口内は自由
  if (d2 < ro * ro) return holeGroundY + RIM_LIFT; // リング帯は固い縁
  return groundYAt(x, z);
}
// 変換オブジェクトのローカル空間で全頂点 (間引き) を集める。接地・
// めり込みの判定は輪郭点 (computeBasePts) でなくこちらを使う:
// 輪郭点は角度ビンの最遠点で高い点 (庇など) が混ざり、相対めり込みが
// 実地面への貫通とずれる (v12 留保の最大 4.3m はこの計測ノイズを含む)。
// あわせて各点の「静止時に地面より下にあった量」(restBelow) を記録し、
// 元々埋まっている分は貫通に数えない (相対基準)
export function collectHullPts(e) {
  if (e.hullPts) return e.hullPts;
  const o = edibleTransform(e);
  const raw = [];
  const pos = new THREE.Vector3();
  const push = (geom, mtx) => {
    const attr = geom && geom.attributes && geom.attributes.position;
    if (!attr) return;
    for (let i = 0; i < attr.count; i++) {
      pos.fromBufferAttribute(attr, i).applyMatrix4(mtx);
      raw.push(pos.x, pos.y, pos.z);
    }
  };
  if (e.type === 'inst') {
    for (const p of e.parts) push(p.im.geometry, p.world);
  } else {
    o.updateMatrixWorld(true);
    const inv = new THREE.Matrix4().copy(o.matrixWorld).invert();
    const tmp = new THREE.Matrix4();
    o.traverse(n => { if (n.isMesh) { tmp.multiplyMatrices(inv, n.matrixWorld); push(n.geometry, tmp); } });
  }
  const pts = [], rest = [];
  const n = raw.length / 3;
  if (n > 0) {
    const stride = Math.max(1, Math.floor(n / 240));
    const take = (i) => {
      const v = new THREE.Vector3(raw[i * 3], raw[i * 3 + 1], raw[i * 3 + 2]);
      // 静止姿勢 (収集は立った/通常姿勢でのみ呼ばれる) のワールド座標で測る
      const w = v.clone().multiplyScalar(o.scale.x).applyQuaternion(o.quaternion).add(o.position);
      pts.push(v);
      rest.push(Math.max(0, groundYAt(w.x, w.z) - w.y));
    };
    let minI = 0, maxI = 0;
    for (let i = 0; i < n; i++) {
      if (raw[i * 3 + 1] < raw[minI * 3 + 1]) minI = i;
      if (raw[i * 3 + 1] > raw[maxI * 3 + 1]) maxI = i;
    }
    for (let i = 0; i < n; i += stride) take(i);
    take(minI); take(maxI);
  }
  e.hullPts = pts;
  e.hullRest = rest;
  return pts;
}
export const _hp = new THREE.Vector3();
// 候補姿勢 (pos, quat) での最小クリアランス (負 = 表面への貫通)。
// 点ごとに「静止時の埋まり量」を差し引いた相対基準で測る
export function hullMinClear(e, pos, quat) {
  const pts = collectHullPts(e);
  if (!pts.length) return 0;
  const s = edibleTransform(e).scale.x;
  let min = Infinity;
  for (let i = 0; i < pts.length; i++) {
    _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(quat).add(pos);
    const sy = surfYAt(_hp.x, _hp.z);
    if (sy === -Infinity) continue; // 開口内は自由
    const c = _hp.y - sy + (e.hullRest ? e.hullRest[i] : 0);
    if (c < min) min = c;
  }
  return min === Infinity ? 0 : min;
}
// 候補姿勢が表面へめり込む量だけ持ち上げる量を返す。表面から大きく
// 沈んだ点 (既に地中/ピット内で、地面とリングに遮られて見えない) は
// 対象外にするため、めり込みが PEN_WINDOW を超える点は数えない
// (毎フレームのクランプで浅い貫通だけを解く)。
// bandOnly=true (落下系): リング帯へのめり込みだけを解く。帯の外の
// 地面への貫通は地面メッシュ自体に遮られて見えず、そちらまで持ち上げ
// ると「穴より少し大きい物が永遠に沈めない」詰みになるため対象外。
// bandOnly=false (倒れ): 地面全体への貫通を解く (倒れた姿勢は地面に
// 接して見えるのが前提のため)
export const PEN_WINDOW = 0.5;
// 検証用: リングシート面の近傍 (深さ 0.35m 以内) に残るめり込みだけを
// 数える。それより深い帯円筒内の点は、地面カット (0.97D) の内側で
// ピット空洞に遮られる位置にあり、シートを貫いて見える対象ではない
export const RIM_SLAB = 0.35;
export function hullLift(e, pos, quat, bandOnly = false, win = PEN_WINDOW) {
  const pts = collectHullPts(e);
  if (!pts.length) return 0;
  const s = edibleTransform(e).scale.x;
  let lift = 0, bandPen = 0;
  const hr = holeState.displayD / 2;
  const ri = hr * RIM_IN, ro = hr * RIM_OUT;
  for (let i = 0; i < pts.length; i++) {
    _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(quat).add(pos);
    const dx = _hp.x - holeState.pos.x, dz = _hp.z - holeState.pos.z;
    const d2 = dx * dx + dz * dz;
    if (d2 < ri * ri) continue; // 開口内は自由
    const inBand = d2 < ro * ro;
    if (bandOnly && !inBand) continue;
    const sy = inBand ? holeGroundY + RIM_LIFT : groundYAt(_hp.x, _hp.z);
    const pen = (sy - _hp.y) - (e.hullRest ? e.hullRest[i] : 0);
    if (pen <= 0 || pen > win) continue;
    if (pen > lift) lift = pen;
    if (inBand && pen > bandPen) bandPen = pen;
  }
  // 検証用に記録するのは「持ち上げ適用後にリング帯の表面スラブ
  // (表面から PEN_WINDOW 以内) に残る」めり込みだけ。帯の真下まで
  // 沈んだ点はピット内/地中で遮られて見えないため数えない
  // (生の最大値を数えると、倒し込みで帯の円筒を深く横切る屋根などで
  // 数十mの見かけ値になり、実態と合わない)
  {
    const applied = bandOnly ? bandPen : lift;
    let resid = 0;
    for (let i = 0; i < pts.length; i++) {
      _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(quat).add(pos);
      const dx = _hp.x - holeState.pos.x, dz = _hp.z - holeState.pos.z;
      const d2 = dx * dx + dz * dz;
      if (d2 < ri * ri || d2 >= ro * ro) continue;
      const penA = (holeGroundY + RIM_LIFT - _hp.y) - (e.hullRest ? e.hullRest[i] : 0) - applied;
      if (penA > 0 && penA <= RIM_SLAB && penA > resid) resid = penA;
    }
    e.rimPenRaw = resid;
  }
  return bandOnly ? bandPen : lift;
}

/* ---------- v30: 地面拘束の使用点 (物差しの統一) ----------
 * 建物 (building/house) の地面拘束は、開始ゲート (bldCanComplete)
 * と同じ土台輪郭 (basePts) のうち、地表に接地している点だけを
 * 使う。全頂点ハルは庇・看板などの張り出しを含み (indL では
 * 土台輪郭より片側約1.9m 外側まで点がある)、ゲートの物差し
 * (フットプリント対角) と食い違うため、ゲート通過帯
 * (indL で D≈13.3〜15m) でも可視沈下が 0.07m に張り付いて
 * 完落しないデッドロックがあった (実機FB 2026-12-29)。
 * 輪郭の高所の点は地面拘束に使わない: 地表の土台輪郭が穴に
 * 収まっている間、その上にある構造物は穴の内側を通過する
 * (本家 Hole.io のクリップと同水準。地表の土台が地面を透ける
 * ことはない)。接地点が 3 点未満しかないモデル (宙に浮いた
 * 土台等) では輪郭全体へフォールバックする。
 * 歩行者・動物は従来どおり basePts 全点 (接地表現として設計
 * された点列) を使う */
const BLD_BASE_MAXH = 0.35; // 静止めり込み換算でこの値以上の輪郭点を接地とみなす (負側 = 地表からの浮き)
export function groundPtsOf(e) {
  if (!e.basePts || !e.basePts.length) return null;
  if (e.type === 'walker' || e.type === 'animal') return [e.basePts, e.baseRestPen];
  if (e.kind !== 'building' && e.kind !== 'house') return null;
  if (e.__bldGPtsSrc !== e.basePts) {
    const pts = [], rest = [];
    for (let i = 0; i < e.basePts.length; i++) {
      const rp = e.baseRestPen ? e.baseRestPen[i] : 0;
      if (rp >= -BLD_BASE_MAXH) { pts.push(e.basePts[i]); rest.push(rp); }
    }
    if (pts.length >= 3) { e.__bldGPts = pts; e.__bldGRest = rest; }
    else { e.__bldGPts = e.basePts; e.__bldGRest = e.baseRestPen; }
    e.__bldGPtsSrc = e.basePts;
  }
  return [e.__bldGPts, e.__bldGRest];
}

/* ---------- v22: 厳密な地面拘束 (落下姿勢専用) ----------
 * 実機FB (2026-12-24, v21): 吸い込まれる物が穴の開口だけでなく地面も
 * すり抜けて落ちて見える (例: 縁に掛かった車の外側が地面へ沈む)。
 * コードで確定した原因は3つ:
 *  (1) hullLift の bandOnly モードはリング帯 (0.86R〜1.0R) の点しか
 *      解かず、帯の外 (通常の地面) の点は一様沈下のまま地面下へ入る。
 *      縦落ち・lean・フェーズA/B1/B2・建物物理の全経路がこのモードを
 *      使っていた (車両は poseVertical の型ガードで無補正だった)
 *  (2) hullLift はウィンドウ (0.5/0.9m) を超えるめり込みを無視する
 *      ため、支点回転で角が深く入るフレームは補正が効かない
 *  (3) poseBldPhys は v21 で「立位のリフトを 0.35m で頭打ち」にする
 *      設計のため、地面側の角が (沈下量−0.35m) だけ沈むことが仕様化
 *      されていた (実測: 建物の地面側ハル点は沈下総量まるごと地面下)
 * hullLiftGround は、地面カット円 (0.97R = engine.js の HOLE_CUT の
 * 実寸) の外側にある全ハル点について、地面 (groundYAt) への相対
 * めり込み (静止時の埋まりを差し引いた値) の最大値を返す。一様な
 * 持ち上げで適用するため、適用後はカット円外の全点が地面以上に
 * 来ることが数学的に保証される。深さ GROUND_LAYER (3m) より深い
 * 点は地中に遮られて見えないため対象外とするが (clampPitWall の
 * 浅層スコープと同じ考え)、毎フレーム解くため浅い層を突き抜けて
 * 深く入ることは起きない。カット円の内側は穴の内側であり、そちら
 * はピット壁クランプ (clampPitWall) の領域として扱う */
export function hullLiftGround(e, pos, quat, uncapped = false) {
  // v22: 歩行者・動物はスキニングされた bind ポーズ頂点では表面を
  // 表せない (腕等の突起が地面下に来て拘束が永久に効いてしまう)。
  // この2型は接地表現として設計された basePts (size/2 の円周点、
  // measureFall と同じ基準) を使う
  // v29: uncapped は建物経路 (poseBldPhys) 専用。深さ GROUND_LAYER
  // (3m) より深い点は「地中で見えない」前提で対象外だが、建物が
  // 3m 以上沈んだ後に穴が横へ移動すると、深い点がカット円の外へ
  // 横移動で出てくる (浅い層を経由しない) ため、通常の上限では
  // リフトが一切効かず、穴のない地面へ沈み続ける実測があった。
  // 建物は数が少なく大きいため、上限なしで全点を解く
  // v30: 使用点は groundPtsOf に一本化 (歩行者・動物 = basePts、
  // 建物 = 土台輪郭の接地点のみ、その他 = 全頂点ハル)
  const gp = groundPtsOf(e);
  const pts = gp ? gp[0] : collectHullPts(e);
  if (!pts.length) return 0;
  const restArr = gp ? gp[1] : e.hullRest;
  const s = edibleTransform(e).scale.x;
  const R = holeState.displayD / 2, cutR = R * CUT_R;
  const ri = R * RIM_IN, ro = R * RIM_OUT;
  const hx = holeState.pos.x, hz = holeState.pos.z;
  let lift = 0;
  // 2パス: 1パス目の持ち上げで層内に入ってくる点も拾い切る
  for (let pass = 0; pass < 2; pass++) {
    let add = 0;
    for (let i = 0; i < pts.length; i++) {
      _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(quat).add(pos);
      const dx = _hp.x - hx, dz = _hp.z - hz;
      if (dx * dx + dz * dz < cutR * cutR) continue; // カット円内 = 穴の内側
      // v38: 静止時に地面より上にある点 (restPen<0) は、実際に地面より
      // 下へ出た分だけをめり込みとして数える。従来は「静止位置からの
      // 沈下量」そのものをめり込みとして数えていたため、土台輪郭に
      // 接地点が少なく全輪郭点へフォールバックするモデル (skyD 等) で、
      // 地上 3.65m の輪郭点がカット円外にあるだけで沈下が全量相殺され、
      // 穴を真下に停めても建物が永久に沈まなかった (v38 実測で特定)。
      // 埋まっている点 (restPen>=0) は従来通り沈下量で数える
      const pen = (groundYAt(_hp.x, _hp.z) - (_hp.y + lift)) - Math.max(0, restArr ? restArr[i] : 0);
      if (pen > 0 && (uncapped || pen <= GROUND_LAYER) && pen > add) add = pen;
    }
    if (add <= 0.0005) break;
    lift += add;
  }
  // 検証互換: 帯の表面スラブに残るめり込みを rimPenRaw へ記録する
  // (hullLift と同じ定義。持ち上げ適用後の姿勢で測る)
  {
    let resid = 0;
    for (let i = 0; i < pts.length; i++) {
      _hp.copy(pts[i]).multiplyScalar(s).applyQuaternion(quat).add(pos);
      const dx = _hp.x - hx, dz = _hp.z - hz;
      const d2 = dx * dx + dz * dz;
      if (d2 < ri * ri || d2 >= ro * ro) continue;
      const penA = (holeGroundY + RIM_LIFT - (_hp.y + lift)) - (restArr ? restArr[i] : 0);
      if (penA > 0 && penA <= RIM_SLAB && penA > resid) resid = penA;
    }
    e.rimPenRaw = resid;
  }
  return lift;
}

// 現在の姿勢で支持率と最大めり込み (相対値) を測り、e.supportNow /
// e.penNow に記録する。姿勢適用後に呼ぶこと (内部で行列を更新する)
export function measureFall(e) {
  const pts = e.basePts;
  if (!pts || !pts.length) { e.supportNow = 0; e.penNow = 0; return; }
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  // v13: 自由に沈めるのはリング内側の開口 (0.86R) だけ。リング帯は
  // 固い縁として surfYAt が返す (従来は 0.99R まで自由で、青リングへ
  // めり込んで見える一因だった)
  const hr = holeState.displayD / 2 * RIM_IN;
  const hx = holeState.pos.x, hz = holeState.pos.z;
  let resting = 0, pen = 0;
  for (let i = 0; i < pts.length; i++) {
    if (e.type === 'inst') _bpV.copy(pts[i]).applyMatrix4(o.matrix);
    else _bpV.copy(pts[i]).applyMatrix4(o.matrixWorld);
    const dx = _bpV.x - hx, dz = _bpV.z - hz;
    if (dx * dx + dz * dz <= hr * hr) continue; // 開口内は自由に沈める
    const gy = surfYAt(_bpV.x, _bpV.z);
    const rp = e.baseRestPen ? e.baseRestPen[i] : 0;
    const rel = gy - rp - _bpV.y; // 静止時の高さ基準の相対めり込み
    if (rel > pen) pen = rel;
    // 静止時の高さに留まっている点 (沈みも浮きもしていない) が支持点
    if (rel <= 0.06 && rel >= -0.06) resting++;
  }
  e.supportNow = resting / pts.length;
  e.penNow = Math.max(0, pen);
}
/* ---------- v22 検証用: 地面めり込みの実測フック ----------
 * 現在の描画姿勢から、ハル点ごとに「開口の外での地面めり込み」を測る。
 * 領域の定義は描画の実寸に合わせる: 地面カット円 (0.97R、engine.js の
 * HOLE_CUT) の内側は穴の内側として数えず、外側は groundYAt を地面と
 * する。帯 (0.86R〜1.0R) はリング上面 (holeGroundY+RIM_LIFT) 基準で
 * 別枠に記録する。深さは「可視層 3m 以内」と「無制限」の両方を返す
 * (3m より深い点は地中に遮られて見えない。clampPitWall の浅層と同値) */
export const GROUND_LAYER = 3.0;
export const CUT_R = 0.97; // 地面カット半径の表示半径比 (hole.js の HOLE_CUT.radius = displayD/2*0.97 と一致)
// v19 検証用: マテリアルの最小 opacity と transparent フラグの有無
// (半透明化全廃の機械確認。inst は instanceColor に alpha が無いため 1)
export function minOpacityOf(e) {
  if (e.type === 'inst') return 1;
  const o = edibleTransform(e); if (!o) return 1;
  let m = 1;
  o.traverse(n => {
    if (!n.isMesh) return;
    const ms = Array.isArray(n.material) ? n.material : [n.material];
    for (const mm of ms) if (mm && typeof mm.opacity === 'number' && mm.opacity < m) m = mm.opacity;
  });
  return +m.toFixed(3);
}
export function anyTransparentOf(e) {
  if (e.type === 'inst') return false;
  const o = edibleTransform(e); if (!o) return false;
  let t = false;
  o.traverse(n => {
    if (!n.isMesh) return;
    const ms = Array.isArray(n.material) ? n.material : [n.material];
    for (const mm of ms) if (mm && mm.transparent) t = true;
  });
  return t;
}
/* ---------- v12: フットプリント実測と「倒れて残る」挙動 ---------- */
// 実機指摘: 屋台・テーブルセット・信号機のように「見た目は穴より大きい
// のに吸われる」ケースがある。原因は EDIBLE_DEFS の size が代表寸法で、
// 日よけや張り出し部を含む実際の見た目の広がりより小さく見積もられて
// v12: 見た目のフットプリント実測。computeBasePts のハルは「全頂点の
// XZ 投影の外形」なので、高さのある部分 (屋台の庇、信号機のアーム、
// タンクの胴体) の広がりも含む。その外形の軸ごとの広がりを測る:
// fpW = 狭い方の軸 (穴を通れるかの判定)、fpL = 広い方の軸。
// EDIBLE_DEFS の size は代表値で、見た目の広がりを過小評価していた
// (実測: 信号機 size 0.64 に対しアーム込みの広がりは約2m超)
export function measureFootprint(e) {
  if (e.fpStandW !== undefined) {
    if (!e.toppled) { e.fpW = e.fpStandW; e.fpL = e.fpStandL; }
    return;
  }
  const pts = computeBasePts(e);
  let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
  for (const p of pts) {
    if (p.x < mnx) mnx = p.x; if (p.x > mxx) mxx = p.x;
    if (p.z < mnz) mnz = p.z; if (p.z > mxz) mxz = p.z;
  }
  // ハルはモデルローカル座標。モデルごとにルートのスケールが違う
  // (実測: 家 6.8m がローカル 1.03、ホテル 15.2m がローカル 1.9) ため、
  // 変換行列の列ベクトル長でワールド寸法へ直してから使う
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  const m = (e.type === 'inst' ? o.matrix : o.matrixWorld).elements;
  const sx = Math.hypot(m[0], m[1], m[2]) || 1;
  const sz = Math.hypot(m[8], m[9], m[10]) || 1;
  const ex = (mxx - mnx) * sx, ez = (mxz - mnz) * sz;
  if (!(ex > 0.01) || !(ez > 0.01)) { e.fpStandW = e.size; e.fpStandL = e.len || e.size; }
  else { e.fpStandW = Math.min(ex, ez); e.fpStandL = Math.max(ex, ez); }
  e.fpEx = ex > 0.01 ? ex : e.fpStandL; // v14 (項目7): ローカル軸ごとの実寸 (遮蔽判定用)
  e.fpEz = ez > 0.01 ? ez : e.fpStandW;
  // v14 (項目6): 薄い円盤状の構造物 (観覧車など) は、倒れ込むときに
  // 円盤の直径がそのまま開口を横切るため、短辺 (=円盤の厚み) で帯判定
  // すると小さい穴に丸ごと呑まれてしまう。「高さ ≒ 長辺」かつ
  // 「短辺 ≤ 長辺×0.45」を円盤シグネチャとし、実効短辺を長辺に揃える
  // (円盤が丸い穴を通る条件は直径 ≤ 穴径、という幾何に一致させる)
  if (e.height >= e.fpStandL * 0.85 && e.fpStandW <= e.fpStandL * 0.45) {
    e.fpStandW = e.fpStandL;
  }
  e.fpW = e.fpStandW; e.fpL = e.fpStandL;
}
/* ---------- v15.1 検証用フック (項目4/5/6/8 の監査) ---------- */
export function _yawOfQuat(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}
// 静止物の OBB (中心・半寸法・yaw) を返す。監査と回避の共通基盤
export function _staticOBB(e) {
  measureFootprint(e);
  const q = e.baseQuat;
  return {
    e, key: e.key, kind: e.kind, x: e.pos.x, z: e.pos.z,
    hx: (e.fpEx || e.fpL || e.size) / 2, hz: (e.fpEz || e.fpW || e.size) / 2,
    yaw: q ? _yawOfQuat(q) : 0,
  };
}
// 点 (px,pz) が OBB の内側にある深さ (外側なら負値)。円 (半径 r) の
// 場合は r を加えた深さを返す
export function _obbDepth(obb, px, pz, r = 0) {
  const dx = px - obb.x, dz = pz - obb.z;
  const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
  const lx = dx * c - dz * s, lz = dx * s + dz * c;
  const qx = Math.abs(lx) - obb.hx, qz = Math.abs(lz) - obb.hz;
  if (qx <= 0 && qz <= 0) return Math.min(-qx, -qz) + r; // 内側: 最も近い面までの距離
  const ox = Math.max(qx, 0), oz = Math.max(qz, 0);
  return r - Math.hypot(ox, oz);
}
