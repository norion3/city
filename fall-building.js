// fall-building.js — 建物の落下 (bldFall 軽量物理)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { holeState } from './hole.js?v=44';
import { sfxTopple } from './audio.js?v=44';
import { SINK_MARGIN, _pv, _q2, _tiltQ, edibleTransform } from './fall-shared.js?v=44';
import { finishSwallow } from './fall.js?v=44';
import { applyEdiblePose } from './fall-pose.js?v=44';
import { CUT_R, RIM_IN, _bpV, groundPtsOf, hullLiftGround, hullMinClear } from './fall-geom.js?v=44';
import { finishTopple } from './fall-lean.js?v=44';
import { holeSupports, sinkSoundTry } from './fall-gates.js?v=44';

/* ---------- v20: 建物専用落下 (bldFall) — 軽量物理モデル ----------
 * 実機FB (2026-12-24, v19): 全建物を横倒しに統一した決め打ちの
 * tip→sink スクリプトは否定された。(1) 穴が真下に開いているのに
 * 建物が横に倒れるのはおかしい (まっすぐ落ちてよい。横倒しは
 * 落ち途中に穴が移動して落ち切れなかった場合の姿である)
 * (2) 横倒しになった巨大建物が、穴が開いているのに穴へ入らず
 * 地面にめり込んでいくのが残っている (穴が開いている以上、
 * 建物はズルズルと穴の中へ入っていくべき) (3)「必ず倒す」
 * 「必ず真っ直ぐ落ちる」という固定の型はありえず、負荷の軽い
 * 簡単な物理演算で状況から動きが決まるようにしてほしい。
 * 設計: 本格的な物理エンジンは入れず、落下中の建物だけに効く
 * 専用の軽量モデルを毎フレーム積分する。
 *   状態 (建物ごと): 傾き角 physAng と角速度 physOmega (倒れる
 *   方向は穴側)、沈下量 physSink と沈下速度 physSinkVel、穴への
 *   水平スライド量 physSlideX/Z
 *   支持の計算: フットプリントを 7x7 に割り、各点が開口 (0.86R)
 *   の内か外かで「地面に支えられている範囲」と覆われ率を測る
 *   - 真っ直ぐ沈む: 重心 (中心) の投影が支えの内側にある間は
 *     倒れるトルクは発生せず、支えを失った割合 (覆われ率) に
 *     応じて垂直に沈下が加速する。穴が真下ならこのまま落ち切る
 *   - 倒れる: 重心が支点 (穴側の支持端) を越えたら、振り子式の
 *     角加速度 (重心のはみ出し量に比例) で穴側へ傾きが加速する
 *     (均一速度にはしない)
 *   - 穴が離れたら: 支えが戻れば沈下は止まる。バランス点の手前
 *     なら傾いたまま残る (直立へ戻す処理は絶対に入れない)。
 *     角速度で行き過ぎていればそのまま倒れ切って地面に横たわる
 *   - ズルズル入る: 建物の一部が開口にかかっていて、短辺が穴径
 *     に収まる間は、開口にかかった部分の沈下を続けながら全体を
 *     穴中心へゆっくり引き寄せ、長辺方向に長い建物でも少しずつ
 *     穴へ入っていく。短辺が穴より大きくて物理的に入らない
 *     建物は横たわったまま静止し、地面へは絶対に沈まない
 * 絶対条件 (不変): 穴が下にない部分の地面への沈み込みは常に 0
 * (姿勢は hullLift で表面へ解き、可視沈下を超える内部進行は
 * 持たない)。半透明化は入れない (v19 で全廃済みのまま)。傾き
 * 始めた建物を直立へ戻さない。決着の速さは概ね 2〜3.5 秒に
 * なるよう係数を置く (決め打ちの再生時間ではなく物理量の結果)
 * 音: v18/v19 の仕様のまま (沈下が実際に進むフレームで1回、
 * 素材別分離を維持。横倒しで終わる場合は着地音のみ) */
export const BLD_G_TIP = 36;    // 倒れの重力係数 (振り子の角加速度) v21: 30→36 + 高さ補正 (updateBldFall)
export const BLD_G_SINK = 48;   // 沈下の重力係数 (覆われ率で効く) v21: 30→48 (全体に遅いという実機指摘)
export const BLD_SLIDE_MAX = 6.5; // ズルズル引き寄せの最大速度 (m/s) v21: 1.5→2.6 / v32 項目5: 重心化とセットで高速化 (値の決定経緯は修正記録)
export const BLD_BRAKE_LEAD = 0.1; // v32: ブレーキが許す内部進行の可視沈下からの先行量 (m)。v30 の 0.35 ではスライド中も沈下積分が凍結し、中心が合うまで沈んで見えなかった
/* v43: 穴サイズ連動の落下速度係数 k(r)。r = 土台対角 / カット円直径
 * (0.97D)。ユーザーの実機FB (2026-12-31): 「穴を移動させながらだと
 * 落ち切る前に穴が移動してしまう。穴のサイズによって落ちる時間を
 * 調整してほしい」。従来は建物の沈下加速度・速度上限が穴径に依ら
 * ない固定物理で、穴が物より十分大きい場面でも相対的に速くならな
 * かった。k は r≤0.55 で 1.4、0.7 で 1.25、0.85 で 1.1、r≥0.95 で
 * 1.0 (間は折れ線補間): 穴が十分大きい時だけ速くなり、きつく収
 * まる時 (小さい穴で1つずつ飲む場面は収まる時点で r≈1) は従来
 * どおりで自然さを壊さない。対角の物差しは開始ゲート
 * (bldCanComplete) と同じ fpEx/fpEz (横倒しは fpW/fpL) に揃える。
 * 円盤シグネチャ (ゲート側は長辺で判定) では対角が大きく出て
 * k=1.0 側に倒れるため、速くならない保守側になる */
export function bldSizeK(e, D) {
  const diag = e.toppled
    ? Math.hypot(e.fpW ?? e.size ?? 0, e.fpL ?? e.len ?? e.size ?? 0)
    : Math.hypot(e.fpEx ?? e.fpL ?? e.size ?? 0, e.fpEz ?? e.fpW ?? e.size ?? 0);
  const r = D > 0 ? diag / (0.97 * D) : 1;
  if (r <= 0.55) return 1.4;
  if (r >= 0.95) return 1.0;
  const pts = [[0.55, 1.4], [0.7, 1.25], [0.85, 1.1], [0.95, 1.0]];
  for (let i = 1; i < pts.length; i++) {
    if (r <= pts[i][0]) {
      const [r0, k0] = pts[i - 1], [r1, k1] = pts[i];
      return k0 + (k1 - k0) * (r - r0) / (r1 - r0);
    }
  }
  return 1.0;
}
/* v43: ブレーキ先行量の覆われ率連動。従来は BLD_BRAKE_LEAD (0.1m)
 * 固定で、土台の接地点が1点でもカット円の外にある間は地面リフト
 * が可視沈下を 0 に保ち、内部進行も +0.1m で頭打ちだったため、穴が
 * 中心合わせ窓 (megaTorre で D34 でも ±3.3m) に入るまで落下が見た
 * 目にも確定にも進まなかった (実測: 中心通過でも可視沈下の遅れが
 * 2m/s で 4.40 秒・5m/s で 1.87 秒)。覆われ率が高い間だけ先行量を
 * 広げ (cov 1.0 で最大 1.2m)、接地点が円内へ入ってリフトが解けた
 * 瞬間に、溜まった内部進行の分だけ沈下が既に進んでいる状態にする。
 * 先行は「覆われ率が高い間だけ」で、穴が離れて覆われ率が下がれば
 * 先行量も 0.1m へ戻りラッチが掛かり直す。確定しなかった落下の
 * 位置・姿勢の復元は従来の経路 (静かな復帰: physBasePos/physBaseQuat
 * へ戻して idle 化) のままで、先行量を広げても復元先は変わらない。
 * 内部進行そのものは setupBldFall で落下ごとに 0 から始まるため、
 * v15.3 型の「隠れ進行が次の落下へ残る」症状は構造上起きない */
export function bldBrakeLead(cov) {
  return BLD_BRAKE_LEAD + 2.2 * Math.max(0, cov - 0.5);
}
// v37: 1.0 (v32) → 0.35 (v34) → 0.1。先行量は「支えが外れた瞬間に
// 可視沈下が一気に進む量 (ポップ)」そのものでもある。v32 で広げた
// 理由はスライド中の沈下進行だったが、v37 でスライドを開始前の
// 建物に許可しなくなったため、その前提が消えた。隠れた進行は
// 最小限 (0.1m) に抑え、支えが外れたらほぼその場から沈み始める
export const BLD_SINK_EXTRA = 2.5; // v32: 完落必要量の「高さ+α」の α 上限 (m)。旧式は fadeDepth 連動で家でも +10m 級に膨らんでいた
/* v38: 立位建物の「収まり傾き」の上限 (rad)。開口が土台中心を覆うと
 * 真の支持端まわりで傾きが始まるが、自由に倒れ切らせると (実測:
 * skyD@D20 が 90°まで倒れて横たわり、横倒し姿勢では穴に収まらず
 * 永久に完落しない。家も真下寄りで横倒しになる) 本末転倒になる。
 * 倒し込みは「穴側の土台が開口へ沈み始める」小さい傾きまでに
 * 止め、そこから先は穴が中心へ来たときの真っ直ぐな沈下で完落
 * させる。傾き自体は結果として出る分にはユーザーが許容している
 * (「傾きは必須ではないが、傾いてもよい」)。0.08 rad ≒ 4.6°:
 * megaTorre (土台半幅 ~13m) で穴側の土台端が約 1.0m 沈んで見え、
 * 家 (半幅 ~5m) では約 0.4m — 「落ち始めた」ことが目で分かる量 */
export const BLD_SETTLE_CAP = 0.08;
export function bldExtentToward(e, ux, uz) {
  if (!e.basePts || !e.basePts.length) return Math.max(e.fpW || e.size, e.fpL || e.len);
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  let mn = 1e9, mx = -1e9;
  for (const p of e.basePts) {
    if (e.type === 'inst') _bpV.copy(p).applyMatrix4(o.matrix);
    else _bpV.copy(p).applyMatrix4(o.matrixWorld);
    const s = _bpV.x * ux + _bpV.z * uz;
    if (s < mn) mn = s; if (s > mx) mx = s;
  }
  return mx > mn ? mx - mn : (e.fpL || e.len);
}
export function setupBldFall(e) {
  e.bldFall = true;
  e.vertical = false;
  e.vertPhase = null;
  e.bldPhase = 'phys'; // v20: 'phys' = 物理積分中 / 'rest' = 傾いて静止
  e.bldT = 0; e.bldSinkT = 0; e.bldSink = 0; e.bldAngle = 0;
  // v20 物理状態
  e.physAng = 0; e.physOmega = 0;
  e.physSink = 0; e.physSinkVel = 0; e.physVisSink = 0; e.physBrake = false; // v30: ブレーキラッチ
  e.bldK = 1; // v43: 穴サイズ連動の速度係数 (updateBldFall が毎フレーム更新。音の長さ fallTotalOf が参照)
  e.physRelAng = 0; e.physDrawSink = 0; // v43 追加工事: 可視沈下の解放 (引き込み傾き) の適用量と、描画姿勢ベースの沈下量 (検証用)
  e.physLiftHold = null; // v32: 確定時点の地面リフト凍結量 (確定前は null)
  e.physPoseYMin = null; e.physNoRise = true; e.physGuardHits = 0; // v33 項目1: 姿勢Y単調ガードの状態
  // v37: ガードは落下開始直後から有効にする (v33 では可視沈下
  // 0.02m 超で初めて有効化していた)。ユーザーの絶対条件「建物が
  // 元の高さより上に上がらない」を落下の全期間で保証するため。
  // 計測上も v33 以来ガードの発動は全シナリオ 0 件で、開始直後
  // から有効にしても挙動は変わらない (保険としての常時有効化)
  e.physSlideX = 0; e.physSlideZ = 0;
  e.physBaseCx = 0; e.physBaseCz = 0; // v32 項目5: 土台中心 (輪郭の外接矩形の中心) の原点からのずれ (ワールド XZ)。下で計測する
  e.physGoneT = 0; // 支持を失ってからの時間 (静止確定の判定用)
  e.physDirX = 0; e.physDirZ = 0; // 倒れる方向 (単位ベクトル)
  e.physPivotS = 0; // 支点の中心からの距離 (穴方向)
  e.physCov = 0;
  e.physToppled = !!e.toppled;
  e.physBasePos = e.fromPos.clone();
  e.physBaseQuat = e.fromQuat.clone();
  if (e.toppled) {
    // 横倒し静止からの再飲み込み: 回転はせず、沈下とスライド
    // だけを物理で進める。支持の測定には横倒し姿勢の接地輪郭
    // (startSwallow が現在の姿勢で測った basePts) を使う
    e.bldAngle = Math.PI / 2;
    const o = edibleTransform(e);
    if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
    e.physPts = [];
    if (e.basePts) for (const p of e.basePts) {
      if (e.type === 'inst') _bpV.copy(p).applyMatrix4(o.matrix);
      else _bpV.copy(p).applyMatrix4(o.matrixWorld);
      e.physPts.push(_bpV.x - e.fromPos.x, _bpV.z - e.fromPos.z);
    }
    // v32 項目5: 横倒しでもスライドの寄せ先は土台中心 (接地輪郭の
    // 外接矩形の中心。定義の選定理由は下の立位側コメント参照)
    if (e.physPts.length >= 2) {
      let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9;
      for (let i = 0; i < e.physPts.length; i += 2) {
        if (e.physPts[i] < mnx) mnx = e.physPts[i]; if (e.physPts[i] > mxx) mxx = e.physPts[i];
        if (e.physPts[i + 1] < mnz) mnz = e.physPts[i + 1]; if (e.physPts[i + 1] > mxz) mxz = e.physPts[i + 1];
      }
      e.physBaseCx = (mnx + mxx) / 2; e.physBaseCz = (mnz + mxz) / 2;
    }
    return;
  }
  // 立っていた姿勢を保存する (リセット復帰と judgePos の基準。
  // 倒れた物の standPos は元の立位を指すため上書きしない —
  // ここは未倒壊の建物だけが通る)
  e.standPos = e.fromPos.clone();
  e.standQuat = e.fromQuat.clone();
  /* v32 項目5: 土台中心の計測 (立位)。土台輪郭 (basePts) を現在
   * 姿勢でワールド化し、その外接矩形の中心の原点からのずれを
   * 記録する。スライドはこの中心を穴中心へ寄せる (updateBldFall
   * 参照)。中心の定義は当初「輪郭点の平均」で実装したが、輪郭点
   * は角度ビンの最遠点で標本密度に偏りがあり、kcApt では平均が
   * 土台の実中心から 0.97m ずれて、寄せた結果かえって土台が
   * カット円に収まらず完落しなくなった (実測)。外接矩形の中心
   * は通常モデルでは原点とほぼ一致し (kcApt 0.00m / kkH 0.00m /
   * megaTorre 0.00m / hB 0.04m)、中心からの最大距離も最小に
   * なる。原点が土台の隅にあるモデル (indO: ずれ 3.44m) では
   * 土台が穴に収まる位置が寄せ先になる */
  {
    const o = edibleTransform(e);
    if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9, n = 0;
    if (e.basePts) for (const p of e.basePts) {
      if (e.type === 'inst') _bpV.copy(p).applyMatrix4(o.matrix);
      else _bpV.copy(p).applyMatrix4(o.matrixWorld);
      if (_bpV.x < mnx) mnx = _bpV.x; if (_bpV.x > mxx) mxx = _bpV.x;
      if (_bpV.z < mnz) mnz = _bpV.z; if (_bpV.z > mxz) mxz = _bpV.z;
      n++;
    }
    if (n) { e.physBaseCx = (mnx + mxx) / 2 - e.fromPos.x; e.physBaseCz = (mnz + mxz) / 2 - e.fromPos.z; }
  }
  // 倒れた姿勢の接地基準 (finishTopple と共用する toppleRest0)
  e.toppleRest0 = hullMinClear(e, e.fromPos, e.fromQuat);
  // 初回の支持測定で倒れる方向と支点を合わせておく
  const s0 = bldSupport(e);
  e.physDirX = s0.ux; e.physDirZ = s0.uz;
  e.tiltAxis.set(s0.uz, 0, -s0.ux);
  // v38: 支点の下限クランプ (0.05) を外し、真の支持端 (edgeU、負値
  // = 重心が既に支持端を越えている) をそのまま支点にする。旧式は
  // 開口が土台中心を覆っても支点を中心の穴側 0.05m に捏造して
  // いたためトルクが永遠に立たず、土台の全点がカット円に収まる
  // まで (中心合わせ窓 W = (0.97D − 対角)/2) 沈下も傾きも始まら
  // なかった (実機FB 2026-12-30 の「浮いて見える・開始が遅い」
  // 主因。W が小さい建物ほど長時間円盤の上に立っていた)
  e.physPivotS = THREE.MathUtils.clamp(s0.edgeU, -s0.halfU, s0.halfU);
  e.physExtU = bldExtentToward(e, s0.ux, s0.uz); // 立位フットプリントの穴方向の広がり
  if (!e.physPivot) e.physPivot = new THREE.Vector3();
}
/* 支持の測定 (立位): フットプリント矩形を 7x7 に割り、現在の穴に
 * 対する覆われ率と、穴方向の支持端を返す。edgeU は「支持されて
 * いる点のうち最も穴側の点」の中心からの射影で、これが負になる
 * = 重心 (中心) が支えの範囲をはみ出している。coverageOf と同じ
 * 面積ベースの測り方 (支持率の外周偏りを避けるため) */
export const _bldS = { cov: 0, edgeU: 0, halfU: 1, ux: 1, uz: 0 };
export function bldSupport(e) {
  const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
  const ex = (e.fpEx || e.fpL || e.size) / 2, ez = (e.fpEz || e.fpW || e.size) / 2;
  const q = e.standQuat || e.physBaseQuat;
  const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  const c = Math.cos(yaw), s = Math.sin(yaw);
  let ux = holeState.pos.x - ax, uz = holeState.pos.z - az;
  const ul = Math.hypot(ux, uz);
  if (ul > 0.05) { ux /= ul; uz /= ul; }
  else if (e.physDirX || e.physDirZ) { ux = e.physDirX; uz = e.physDirZ; }
  else { ux = 1; uz = 0; }
  const hr = holeState.displayD / 2 * RIM_IN;
  let inside = 0, edgeU = -Infinity, halfU = 0;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const lx = -ex + 2 * ex * (i / 6), lz = -ez + 2 * ez * (j / 6);
    const wx = ax + lx * c + lz * s, wz = az - lx * s + lz * c;
    const dx = wx - holeState.pos.x, dz = wz - holeState.pos.z;
    const sp = (wx - ax) * ux + (wz - az) * uz;
    if (Math.abs(sp) > halfU) halfU = Math.abs(sp);
    if (dx * dx + dz * dz <= hr * hr) inside++;
    else if (sp > edgeU) edgeU = sp;
  }
  _bldS.cov = inside / 49;
  _bldS.halfU = Math.max(0.3, halfU);
  _bldS.edgeU = edgeU === -Infinity ? -_bldS.halfU : edgeU;
  _bldS.ux = ux; _bldS.uz = uz;
  return _bldS;
}
/* 支持の測定 (横倒し): 横倒し姿勢の接地輪郭点 (physPts、中心
 * からの相対座標) と中心点が開口に入っている割合を覆われ率の
 * 代理とする。回転はしないため支点・トルクは返さない */
export function bldSupportToppled(e) {
  const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
  const hr = holeState.displayD / 2 * RIM_IN;
  const pts = e.physPts || [];
  let inside = 0;
  const total = pts.length / 2 + 1;
  {
    const dx = ax - holeState.pos.x, dz = az - holeState.pos.z;
    if (dx * dx + dz * dz <= hr * hr) inside++;
  }
  for (let i = 0; i < pts.length; i += 2) {
    const dx = ax + pts[i] - holeState.pos.x, dz = az + pts[i + 1] - holeState.pos.z;
    if (dx * dx + dz * dz <= hr * hr) inside++;
  }
  let ux = holeState.pos.x - ax, uz = holeState.pos.z - az;
  const ul = Math.hypot(ux, uz);
  if (ul > 0.05) { ux /= ul; uz /= ul; } else { ux = 1; uz = 0; }
  _bldS.cov = inside / total;
  _bldS.edgeU = 0; _bldS.halfU = 1;
  _bldS.ux = ux; _bldS.uz = uz;
  return _bldS;
}
/* 物理状態から姿勢を組み立てる: 支点まわりの回転 (立位開始のみ)
 * → 垂直沈下 → 厳密な地面拘束 (hullLiftGround) で接地を解く。
 * 開口の外では地面への沈み込みを一切作らないため、穴が離れた
 * 建物は持ち上がって地表に静止する絵になる (v22 で帯だけ解決を
 * 廃止し、地面側も含めて厳密に解く) */
/* ---------- v43 追加工事: 可視沈下の解放 (引き込み傾き) ----------
 * 実機FB (2026-12-31、v43 検証後の正直な所見への追加指示):
 * 地表接地点を持つ建物 (代表: megaTorre は四隅4点・最大半径
 * 13.2m) は、全接地点がカット円へ入るまで地面リフトが可視沈下を
 * 0 に張り付けるため、穴を動かしながらだと沈み始めが数秒遅れた
 * (D34 中心通過で 2m/s 時 4.40 秒)。先行量 (項目2) でも速度係数
 * (項目1) でも、この解放タイミング自体は動かせなかった。
 * 対策: 未確定の間、リフトに相殺されている内部進行 (hidden =
 * physSink − physVisSink) を、支点 (v38 の真の支持端) まわりの
 * 追加の傾きとして姿勢へ表に出す。支点より穴側の土台は開口へ
 * 沈み、支点の後方にある接地点は回転で持ち上がるため、地面
 * リフトの必要量そのものが減り、建物全体が実際に沈んで見え
 * 始める (覆われた側から沈む、支点軸の傾きと同一の動き)。
 * 性質:
 *   - 姿勢だけの量 (physAng へは混ぜない)。穴が離れて覆われ率が
 *     下がれば重み w が 0 へ戻り、傾きも消える。確定しなかった
 *     落下の復元 (位置・姿勢・状態) は従来経路のまま壊れない
 *   - 確定 (可視沈下 > 0.15m) の判定は従来の physVisSink のまま
 *     変えない (覆われ率で確定させる第2確定は入れない)
 *   - 解放を掛けた姿勢でも地面リフトを解き直すため、開口の外の
 *     地面めり込みは構造上 0 のまま。解放で建物が標準姿勢より
 *     上へ出る場合は、そのフレームの解放自体を捨てる (持ち上げ
 *     は一切しない)
 *   - 対象は「地表接地点 (restPen >= -0.35、groundPtsOf の接地
 *     フィルタと同じ基準) を持つ建物」だけ。接地点が無く宙の点
 *     だけで拘束される建物 (skyD・kkH 等) は遅れ自体が無く、
 *     挙動を変えない */
export const BLD_REL_MAX = 0.28; // 解放傾きの上限 (rad、約16°)
const _relV = new THREE.Vector3();
const _pvStd = new THREE.Vector3();
const _qStd = new THREE.Quaternion();
export function bldReleaseTilt(e, hidden) {
  if (window.__relOff) return 0; // 検証用 A/B スイッチ (__clampOff 等と同じ扱い)
  const dbg = (code, vals) => { e.relDbg = code; if (vals) e.relDbgVals = vals; return 0; };
  const gp = groundPtsOf(e);
  if (!gp) return dbg(1);
  const pts = gp[0], rest = gp[1];
  let nPin = 0;
  for (let i = 0; i < pts.length; i++) if ((rest ? rest[i] : 0) >= -0.35) nPin++;
  if (!nPin) return dbg(2); // 地表接地点なし = 対象外 (挙動を変えない)
  const R = holeState.displayD / 2, cutR = R * CUT_R;
  // 土台中心 (輪郭中心オフセット込み) が開口 (0.86R) の内側にあること
  const cx = e.physBasePos.x + e.physSlideX + (e.physBaseCx || 0);
  const cz = e.physBasePos.z + e.physSlideZ + (e.physBaseCz || 0);
  const dcx = cx - holeState.pos.x, dcz = cz - holeState.pos.z;
  const dc = Math.sqrt(dcx * dcx + dcz * dcz);
  if (dc >= R * RIM_IN) return dbg(3, { dc: +dc.toFixed(2), lim: +(R * RIM_IN).toFixed(2) });
  // 支点 (physPivotS) の位置では絞らない: 実測 (megaTorre D34 接近)
  // では、支持端は覆われ率 0.8 付近まで中心より穴側 (+1.8〜+3.8m)
  // に残り続け、支点位置で絞ると解放が間に合わなかった。支点が
  // 穴側にある間も、支点より後方の接地点が回転で持ち上がる分だけ
  // リフトは減り、原点は差し引きで下がる (てこは接地点側で測る)。
  // 原点が持ち上がる幾何になったフレームは、呼び出し側の
  // 「標準姿勢より上へ出たら解放を捨てる」判定が弾く
  // 接地点 (ピン点) のうち1点でもカット円内に入っていること。
  // 「過半」にはしない: 接地点が四隅4点だけの建物 (megaTorre 等)
  // では、3点目が入るのは実質的に従来の解放イベント (最後の点が
  // 入る瞬間) と同じで、解放が間に合わなくなる。覆われ具合の
  // 実質の絞りは覆われ率の重み w が担う。あわせて、カット円外に
  // 残る接地点の「支点後方への最大距離」(回転で持ち上がる量の
  // てこ) を測る。後方点が無い = リフトを減らす余地が無い
  const o = edibleTransform(e);
  const s = o.scale.x;
  const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
  let insidePin = 0, leverBack = 0;
  for (let i = 0; i < pts.length; i++) {
    _relV.copy(pts[i]).multiplyScalar(s).applyQuaternion(e.physBaseQuat);
    const dx = ax + _relV.x - holeState.pos.x, dz = az + _relV.z - holeState.pos.z;
    if (dx * dx + dz * dz <= cutR * cutR) {
      if ((rest ? rest[i] : 0) >= -0.35) insidePin++;
    } else {
      const back = e.physPivotS - (_relV.x * e.physDirX + _relV.z * e.physDirZ);
      if (back > leverBack) leverBack = back;
    }
  }
  if (!insidePin) return dbg(5, { nPin });
  if (leverBack < 0.3) return dbg(6, { leverBack: +leverBack.toFixed(2) });
  // 重みは覆われ率で滑らかにする (穴が離れる途中で傾きが段々に
  // 消え、建物が跳ね上がって見えないように)
  const w = THREE.MathUtils.clamp(((e.physCov || 0) - 0.45) / 0.25, 0, 1);
  if (w <= 0) return dbg(7, { cov: +(e.physCov || 0).toFixed(2) });
  e.relDbg = 9; e.relDbgVals = { w: +w.toFixed(2), leverBack: +leverBack.toFixed(2), insidePin };
  return Math.min(BLD_REL_MAX, (w * hidden) / Math.max(1.5, leverBack));
}
export function poseBldPhys(e) {
  const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
  e.physRelAng = 0;
  e.relDbg = 0; // 0=未適用 (hidden 小/確定済み等) 8=解放姿勢が持ち上がるため棄却 (bldReleaseTilt のコードと対)
  // v43 追加工事: 姿勢の構築を角度引数の形にし、解放オーバーレイ
  // (標準姿勢 → 解放姿勢) の二段組み立てを可能にする
  const buildPose = (ang) => {
    if (!e.physToppled && ang > 0.0001) {
      _tiltQ.setFromAxisAngle(e.tiltAxis, ang);
      _q2.copy(_tiltQ).multiply(e.physBaseQuat);
      _pv.set(ax, e.fromY, az);
      _pv.sub(e.physPivot).applyQuaternion(_tiltQ).add(e.physPivot);
    } else {
      _q2.copy(e.physBaseQuat);
      _pv.set(ax, e.fromY, az);
    }
    _pv.y -= e.physSink;
  };
  buildPose(e.physAng);
  // v22: 地面拘束は厳密版 (hullLiftGround) に一本化する。v20 の全面
  // 解決は「四隅が開口の外に残る建物が永遠に沈まない」詰まりを生み、
  // v21 の「帯だけ解決 + リフト 0.35m 頭打ち」はその解消と引き換えに
  // 地面側の角が沈下総量まるごと地面下へ入る漏れを仕様化していた
  // (v21 実機FB の主因)。v22 では、開口の外の部分は絶対に沈まない
  // ことを優先する: 沈下の進行は physVisSink (= 厳密リフト後の可視
  // 沈下) を基準にクランプされるため、支持が残る建物は沈まずに
  // トルク (倒れ) とスライド (穴への寄せ) でだけ進み、覆われ率が
  // 進んで支持が外れた分だけ沈んでいく。真下に穴があるのに沈まない
  // 詰まりは、覆われ率が高い建物では四隅がカット円内に入るため
  // 起きない (カット円内は拘束対象外)
  // v29: 建物は上限なし版で解く (3m 以上沈んだ後に穴が横移動すると、
  // 深い点が浅い層を経由せずカット円外へ出て、通常版ではリフトが
  // 効かず穴のない地面へ沈み続けた実測への対策)
  const lift = hullLiftGround(e, _pv, _q2, true);
  /* v32: 落下が確定 (sinkCommit) した建物は、地面リフトで押し
   * 戻さない。旧式は可視沈下を「内部進行 − その瞬間の穴位置で
   * 計算したリフト」で毎フレーム組み直していたため、穴が動くと
   * リフトが内部進行に追いついて可視沈下が 0 へ戻り、沈みかけた
   * 建物が地表へせり上がる「復活」になっていた (実機FB
   * 2026-12-29)。確定後は、リフトを「確定時点で効いていた量」
   * で凍結し (physLiftHold)、それより小さいリフト (穴が戻って
   * 支持が消えた分) には追従して下げるだけにする。これで可視
   * 沈下は内部進行と一緒に増え続け、建物は必ず落ち切る。確定
   * 前のリフトは従来どおり全量を効かせ、新規の地面めり込みは
   * 作らない。確定済みの建物を半分沈んだまま残すことはしない
   * (完落判定が内部進行ベースになり、必ず消え切る) */
  let applied = lift;
  if (e.sinkCommit) {
    if (e.physLiftHold == null || lift < e.physLiftHold) e.physLiftHold = lift;
    applied = Math.min(lift, e.physLiftHold);
  }
  if (applied > 0.002) _pv.y += applied;
  e.physVisSink = Math.max(0, e.physSink - (applied > 0.002 ? applied : 0));
  /* v43 追加工事: 単調ガードは標準姿勢に対して先に適用する。
   * 解放オーバーレイの姿勢Y (標準より低い) を physPoseYMin へ
   * 入れると、解放が外れたフレームで標準姿勢との差が「せり上が
   * り」と誤認され、超過分が毎フレーム physSink へ吸収され続け
   * る暴走 (実測: 反転場面で内部進行が +0.055m/フレーム増え続け
   * た) になる。ガードの対象は従来どおり標準姿勢の単調性だけ
   * とし、解放はその上に重ねる見た目専用とする */
  /* v33 項目1: 姿勢Yの単調ガード。実機FB (2026-12-29、塔が沈み
   * 始めに約2m せり上がってから沈んだ) への構造対策。可視沈下が
   * 一度でも進んだ (physVisSink > 0.02) 建物は、以後この落下の間
   * 姿勢Yが過去最小より上へ戻らないことを保証する。確定前は姿勢Y
   * が「fromY − physSink + その瞬間のリフト」で毎フレーム組み直
   * されるため、土台輪郭点がカット円境界を出入りしてリフトが増
   * えると、ブレーキ上限 (可視沈下 + 1.0m) までしか先行できない
   * physSink では吸収し切れず、増分だけ建物がせり上がり得る。
   * ガードは超過分を physSink へ吸収する (ブレーキ上限の例外)。
   * 可視沈下の帳尻 (physSink − applied) は変えず、内部進行が前へ
   * 進むだけなので「始まった落下は落ち切る」側にしか働かない。
   * 確定後は v32 の凍結リフトで元々単調であり、ガードは実質
   * 働かない。ヘッドレス再現では全シナリオで発動 0 件 (検証記録
   * 参照)。physGuardHits は発動回数の計測用に残す */
  // v37: physNoRise は setupBldFall で開始直後から true (上の注記参照)
  // v38: 収まり傾き (BLD_SETTLE_CAP) で傾いている間はガードを止める。
  // 傾き中の姿勢Yの増減は支点まわりの回転幾何そのものであり、超過分
  // を physSink へ吸収し続けると、穴が周回する間に吸収量だけ内部
  // 進行が水増しされ (実測: 小規模建物で吸収 145 回・約 11m)、穴が
  // 中心へ来た瞬間に可視沈下が一気に跳ぶ「瞬間沈下」になった。
  // ガードの本来の対象 (v33: 直立した塔が沈み始めにせり上がる) は
  // 傾きゼロの場面であり、確定後は凍結リフトで単調性が別途保証
  // されるため、対象を「未確定かつ直立」または「確定後」に限る
  if (e.physNoRise && (e.sinkCommit || e.physAng <= 0.001)) {
    if (e.physPoseYMin == null || _pv.y < e.physPoseYMin) e.physPoseYMin = _pv.y;
    else if (_pv.y > e.physPoseYMin + 0.001) {
      // v37: 1mm の不感帯。穴の表示位置スムージング等でリフトが
      // 毎フレーム ±1mm 未満で揺れる場面があり、不感帯なしでは
      // ノイズ級の超過を毎フレーム吸収してカウンタが意味を失う
      // (実測: 寄せ場面で 105 件・姿勢Yは終始一定・吸収量は
      // ブレーキ先行量の範囲内)。1mm は視認できない
      const excess = _pv.y - e.physPoseYMin;
      _pv.y = e.physPoseYMin;
      e.physSink += excess;
      e.physGuardHits = (e.physGuardHits || 0) + 1;
    }
  }
  /* v43 追加工事: 可視沈下の解放 (引き込み傾き)。未確定かつ立位
   * の間だけ、リフトに相殺された内部進行 (hidden) を支点まわり
   * の追加傾きとして姿勢へ出す (bldReleaseTilt 参照)。確定判定
   * が使う physVisSink は上の標準姿勢の値のまま変えず、解放は
   * 見た目だけに効かせる。解放姿勢でも地面リフトを解き直すため
   * 地面めり込みは 0 のまま。解放で原点が標準姿勢より上へ出る
   * フレームは解放自体を捨てる (建物を持ち上げることはしない) */
  if (!e.sinkCommit && !e.physToppled) {
    const hidden = e.physSink - e.physVisSink;
    if (hidden > 0.005) {
      const rel = bldReleaseTilt(e, hidden);
      if (rel > 0.0005) {
        _pvStd.copy(_pv); _qStd.copy(_q2);
        buildPose(e.physAng + rel);
        const liftR = hullLiftGround(e, _pv, _q2, true);
        if (liftR > 0.002) _pv.y += liftR;
        if (_pv.y <= _pvStd.y + 0.001) {
          e.physRelAng = rel;
        } else {
          e.relDbg = 8;
          _pv.copy(_pvStd); _q2.copy(_qStd);
        }
      }
    }
  }
  // 描画姿勢ベースの沈下量 (原点の実際の下降)。検証用: 解放が効く
  // 場面では physVisSink より大きくなる (目に見える沈みの実量)
  e.physDrawSink = Math.max(0, e.fromY - _pv.y);
  // v32: 確定済みは自前の解 (凍結リフト込み) を最終姿勢とし、
  // applyEdiblePose 内の最終地面拘束で二重に押し戻さない
  // (縦落ち rest 等と同じ __groundLiftDone の使い方)
  if (e.sinkCommit) e.__groundLiftDone = true;
  applyEdiblePose(e, _pv, _q2);
  e.__groundLiftDone = false;
}
export function finishBldRest(e) {
  // 横倒し静止として確定する。後処理 (接地の最終調整・fp 入替・
  // baseQuat 更新・状態 idle 化) は既存の finishTopple に任せる
  e.bldFall = false; e.bldPhase = null; e.bldSink = 0;
  sfxTopple(e); // 着地音 (飲み込み音・ランブルとは別。沈下しなかった落下ではこちらだけ)
  finishTopple(e);
}
export function updateBldFall(e, dt) {
  e.t += dt;
  e.bldSinkT = e.t; // 検証用プローブ互換 (経過時間)
  if (e.bldPhase === 'rest') {
    // 傾いたまま静止している。穴が戻って覆いが進めば、傾いた
    // 姿勢のまま続きから物理を再開する (直立へ戻す処理はない)
    const sr = e.physToppled ? bldSupportToppled(e) : bldSupport(e);
    e.physCov = sr.cov;
    if (sr.cov >= 0.2) { e.bldPhase = 'phys'; e.physGoneT = 0; }
    return;
  }
  const s = e.physToppled ? bldSupportToppled(e) : bldSupport(e);
  const cov = s.cov;
  e.physCov = cov;
  const D = holeState.displayD;
  // v43: このフレームの穴サイズ連動係数と、覆われ率連動のブレーキ
  // 先行量。sizeK は音の長さ (fallTotalOf) からも参照されるため
  // e.bldK へ置く
  const sizeK = bldSizeK(e, D);
  e.bldK = sizeK;
  const brakeLead = bldBrakeLead(cov);
  // 短辺が穴径に収まるか (物理的に穴へ入れるか)。収まらない間は
  // 沈下もスライドも進めない (横たわって静止し、地面へは沈まない)
  const shortSide = e.physToppled ? (e.fpW ?? e.size)
    : Math.min(e.fpEx || e.fpW || e.size, e.fpEz || e.fpW || e.size);
  const fits = shortSide <= D * 1.02;
  const supported = holeSupports(e);
  /* --- スライド (ズルズル引き寄せ) ---
   * 一部が開口にかかっている間、全体を穴中心へゆっくり引き
   * 寄せる。覆われ率が高いほど速い。長い建物はこれで少しずつ
   * 穴へ入っていく */
  /* v37: スライドは「落下が見た目に始まってから」だけ許可する。
   * 実機FB (2026-12-30): 立ったままの建物が、沈みも傾きもしない
   * のに地面の高さのまま円盤の上を横滑りし、空中に浮いて見えた
   * (実測: 縁保持で 3.3〜7.6m・0.5〜1.2 秒のグライド、高速素通り
   * では 7.9m 引きずられた)。ユーザーの整理は「浮かせるな・
   * 横滑りさせるな・普通に穴へ落ちろ」で、基準は自然さ。開始前
   * (可視沈下 ≤0.05 かつ 傾き ≤0.02 かつ 未確定) の立位建物は
   * 滑らせない: その位置で落ち切れない間は完全無反応で立ち、
   * 穴が土台の下に来て沈み始めてから初めて、沈みながらの寄せ
   * (吸い込まれていく動き) としてスライドが働く。横倒しの建物
   * のズルズル (開口にかかる間ゆっくり穴へ入る、2026-12-24 に
   * ユーザー自身が定めた形) は従来どおり無条件で残す */
  /* v38: 立位建物のスライドは全廃する。実機FB (2026-12-30、v37
   * 反映後): 穴を動かし続けると、一度確定した建物が沈み切るまで
   * 最大 6.5m/s で穴を追い続け (実測: skyD で 10.8m、megaTorre
   * で 11.3m の横移動)、沈下が目に見えない間は円盤の上を滑って
   * 浮いて見えた。v37 のゲートは「沈み始めた建物の寄せ」を自然と
   * 判断したが、穴が動き続ける実機条件では追従そのものが浮きの
   * 正体だった。ユーザーの最新指示は「大きい建物は横スライド
   * しない。その場で落ちられるなら素早く沈み、落ちられないなら
   * 完全無反応」。縁で完落が止まる問題は v38 の支点修正 (真の
   * 支持端で倒れ込みが始まる) が担い、スライドに頼らない。横倒し
   * 建物のズルズルだけはユーザーが定めた形として従来どおり残す */
  const slideEngaged = e.physToppled;
  if (fits && cov > 0.03 && slideEngaged) {
    const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
    /* v32 項目5: 寄せ先はモデル原点ではなく土台中心 (輪郭の外接
     * 矩形の中心、physBaseCx/Cz) にする。原点が土台の隅にある
     * モデル (indO 等) では、原点を穴中心へ寄せると土台が穴の
     * 外へ引きずり出され、スライド変位が約0.4m を超えた所から
     * 地面リフトが可視沈下を相殺して、確定 (可視沈下 > 0.15m)
     * との競走になっていた (実測: 実効スライド 3.6m/s 以上で
     * 可視沈下 0.14m 止まりのまま 6 秒超 stall し、S75 が回帰)。
     * 土台中心を穴中心へ寄せれば土台は穴に収まる側へだけ動き、
     * この競走は起きない。中心オフセットは開始姿勢で固定した
     * 量で、傾きが進んだ建物では寄せ自体がほぼ止まるため姿勢
     * への影響はない */
    const dx = holeState.pos.x - (ax + (e.physBaseCx || 0)), dz = holeState.pos.z - (az + (e.physBaseCz || 0));
    const dist = Math.hypot(dx, dz);
    if (dist > 0.05) {
      const rate = BLD_SLIDE_MAX * THREE.MathUtils.clamp((cov - 0.08) / 0.5, 0, 1);
      const step = Math.min(dist, rate * dt);
      e.physSlideX += dx / dist * step;
      e.physSlideZ += dz / dist * step;
    }
  }
  /* --- 倒れ (トルク) --- 立位開始の建物だけが回転する。
   * 支点は穴側の支持端。重心が支点を越えた分だけ振り子式に
   * 角加速度が立つ。支えの内側では角速度を落として傾きを
   * その場に留める (直立へ戻す力は一切加えない) */
  if (!e.physToppled) {
    if (e.physAng < 0.06) {
      // 傾きが小さい間は倒れる方向と支点を現在の穴へ合わせ直す
      // (支点の追従は姿勢が跳ばないよう速度制限付き)
      e.physDirX = s.ux; e.physDirZ = s.uz;
      e.tiltAxis.set(s.uz, 0, -s.ux);
      // v38: 支点は真の支持端 (負値 = 重心が支持端を越えた位置) まで
      // 許す (setupBldFall の v38 注記参照)
      const target = THREE.MathUtils.clamp(s.edgeU, -s.halfU, s.halfU);
      const dS = target - e.physPivotS;
      // v22: 支点が倒れ方向へ近づく (トルクが立つ側への) 移動は即時に
      // 合わせる。傾きがほぼ 0 の間は支点を変えても姿勢は変わらず、
      // 速度制限 (1.5m/s) のままだと 5m/s で横切る穴では支持端に
      // 追いつけず、倒れが始まる前に穴が通り過ぎてしまう (v22 実測:
      // 横切る穴で建物が全く倒れず立ったまま戻った)。支点が遠ざかる
      // 側は従来どおり速度制限で滑らかにする
      if (dS < 0) e.physPivotS = target;
      else e.physPivotS += THREE.MathUtils.clamp(dS, -1.5 * dt, 1.5 * dt);
    }
    const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
    if (!e.physPivot) e.physPivot = new THREE.Vector3();
    e.physPivot.set(ax + e.physDirX * e.physPivotS, e.fromY, az + e.physDirZ * e.physPivotS);
    const hHalf = Math.max(0.5, (e.height || 8) / 2);
    // v38: 支点は符号付きで使う (負 = 支点が中心より奥側 = 重心が
    // 既に支持端を越えている)。旧式の Math.max(0.05, ...) は負の
    // 支点を潰し、開口が中心を覆ってもトルクが立たなかった。
    // ただし支持が完全に消えた場合 (全グリッド点が開口内、
    // edgeU は番兵値 −halfU) は倒す対象ではない: その場合は
    // まっすぐ沈むだけであり、トルクは立てない (穴が真下で建物が
    // 横に倒れる v19 の症状を防ぐ)
    const pS = e.physPivotS;
    const hasSupport = s.edgeU > -s.halfU + 1e-6;
    // 重心の支点からのはみ出し (回転で変化する)。負なら支えの内側
    const comRel = hasSupport ? (-pS * Math.cos(e.physAng) + hHalf * Math.sin(e.physAng)) : -1;
    if (comRel > 0) {
      const d2 = pS * pS + hHalf * hHalf; // 支点→重心の距離^2 (回転で不変)
      // v21: 高い建物ほど倒れが遅くなる (α ∝ 1/d2) のを高さ補正で
      // 均す。倒れ時間が高さによらず概ね揃うようにする
      const tipK = THREE.MathUtils.clamp(hHalf / 9, 1, 5);
      e.physOmega += (BLD_G_TIP * tipK * comRel / d2) * dt;
    } else {
      e.physOmega *= Math.max(0, 1 - 5 * dt);
      if (e.physOmega < 0.005) e.physOmega = 0;
    }
    if (e.physOmega > 0) {
      // v38: 傾きは BLD_SETTLE_CAP で止める (上の定数コメント参照)。
      // 上限に達したら角速度も捨てる (溜め込んで穴が中心へ来た瞬間に
      // 一気に倒れる、という不自然な解放を防ぐ)
      e.physAng = Math.min(BLD_SETTLE_CAP, e.physAng + e.physOmega * dt);
      if (e.physAng >= BLD_SETTLE_CAP) e.physOmega = 0;
    }
    e.bldAngle = e.physAng;
  }
  /* --- 沈下 --- 支えを失った割合 (覆われ率) に応じて加速する。
   * 入れない大きさの間は進めない (橋渡し状態で静止する) */
  const canSink = fits || cov >= 0.8;
  // v30: ブレーキラッチの解除判定 (前フレームの可視沈下で見る)。
  // ラッチ中は下の加速を通さず、可視沈下が内部進行の余裕量
  // 以内へ追いついたフレームから再加速できるようにする
  // v32: 余裕量は 0.35m → BLD_BRAKE_LEAD (1.0m)。0.35 では
  // スライドで中心へ寄せている間も沈下積分が凍結し、可視沈下 0
  // の「立ったまま横滑り」が続いていた。漏れ止めの上限自体は残す
  // v43: 余裕量は brakeLead (覆われ率連動、0.1〜1.2m) を使う
  if (e.physBrake && e.physSink <= e.physVisSink + brakeLead) e.physBrake = false;
  // v21: 沈下速度の上限を姿勢の垂直寸法に連動させる (高い建物
  // ほど沈む距離が長く、一律 14 m/s では所要時間が延びすぎた。
  // 最高層でも総所要が 3 秒に収まるよう係数を決めた)
  // v43: 上限にも sizeK を掛ける (加速度だけ上げると上限で頭打ち)
  const vCap = Math.min(85, 14 + (e.vertH || e.height || 8) * 0.55) * sizeK;
  if (e.sinkCommit) {
    // v32: 確定後は覆われ率に依らず全量で加速し、穴が離れても
    // 止まらない (ブレーキも効かせない)。確定した落下は速く、
    // 必ず落ち切ることが「復活」も「半分沈んだまま」も消す
    e.physSinkVel = Math.min(vCap, e.physSinkVel + BLD_G_SINK * sizeK * dt);
  } else if (canSink && cov > 0.02 && !e.physBrake) {
    e.physSinkVel = Math.min(vCap, e.physSinkVel + BLD_G_SINK * sizeK * cov * dt);
  } else {
    e.physSinkVel *= Math.max(0, 1 - 4 * dt);
  }
  if (e.physSinkVel > 0) e.physSink += e.physSinkVel * dt;
  // 現在の姿勢での垂直寸法から沈下総量を組み直す (立位は高さ、
  // 横倒しは穴方向の広がり。傾きの途中はその合成)
  const margin = SINK_MARGIN[e.kind] ?? 0.8;
  const fadeExtra = Math.max(0, (e.fadeDepth ?? 2) + 0.35 - margin);
  let vertExt;
  if (e.physToppled) vertExt = e.toppleVert || e.fpW || e.size;
  else vertExt = (e.height || 8) * Math.cos(e.physAng) + (e.physExtU || e.fpL || e.size) * Math.sin(e.physAng);
  e.vertH = vertExt;
  // v32: 完落必要量は「現在の垂直寸法 + 約2.5m」までに抑える。
  // 旧式は fadeDepth (ピット深さ連動・最大12m) をほぼ全量足して
  // おり、高さ 7.1m の家で 17.4m 沈まないと落ち切ったことに
  // ならず、真下保持でも約1.2秒かかっていた (実測 2026-12-29)。
  // fadeExtra は fadeDepth 由来の沈下距離側の量で、完落の判定量とは
  // 分ける (v35: fadeDepth は明るさには使わない。距離側だけ残る)
  e.sinkTotal = vertExt + Math.min(margin + fadeExtra, BLD_SINK_EXTRA);
  // v30: 内部進行は完落必要量 (sinkTotal) で頭打ちにする。v29 の
  // ブレーキ漏れで physSink が sinkTotal を大きく超えて残る
  // ことがあり (indL 実測で 21.4m vs 必要量 18.7m)、追いつき
  // 判定も完落判定も狂わせていた
  if (e.physSink > e.sinkTotal) e.physSink = e.sinkTotal;
  poseBldPhys(e);
  /* v29: 内部進行 (physSink) は絶対に巻き戻さない。旧実装は
   * 「可視沈下 + 0.35m」を超えた分を毎フレーム切り捨てていた
   * ため、穴が離れて可視沈下が 0 へ戻ると内部進行も 0.35m まで
   * 消え、穴が戻っても最初から沈み直す「元の位置に戻る」症状に
   * なっていた (実機FB 2026-12-28)。代わりに、可視沈下から
   * 余裕量 (v29: 0.35m / v32: BLD_BRAKE_LEAD 1.0m) 以上先行
   * している間は積分だけを止める (ブレーキ)。
   * 進行は保持され、穴が戻れば可視沈下が追いついて続きから
   * 沈む。穴が離れている間の見た目 (地表への静置) は
   * poseBldPhys の地面拘束が担い、穴のない地面へ沈むことはない
   * v30: ブレーキはラッチ化した。v29 の実装は「速度を 0 にする」
   * だけで、翌フレームには再加速して積分が進み、ブレーキが
   * 再び掛かるまでの 1 フレーム分 (実測 約0.05m/フレーム) が
   * 毎フレーム漏れていた。ラッチ中は加速自体を通さない */
  // v32: ラッチの余裕量は BLD_BRAKE_LEAD (1.0m) へ広げ、確定後は
  // ラッチ自体を掛けない (確定した落下は穴が離れても止まらない)
  // v43: 余裕量は brakeLead (覆われ率連動)。覆われ率が下がれば
  // 先行量も縮み、溜まった内部進行は保持したまま (巻き戻さない)
  // 再びラッチが掛かる。位置・姿勢の復元は従来経路のまま
  if (!e.sinkCommit && e.physSink > e.physVisSink + brakeLead) { e.physSinkVel = 0; e.physBrake = true; }
  e.bldSink = e.physVisSink;
  // v29: スライドの書き戻し。スライド量を論理位置 e.pos へ同期
  // する。旧実装は physBasePos が再開始のたびに e.pos から作り
  // 直され、滑った分 (実測で最大約9.6m) が消えて建物が元の
  // 立位位置へスナップバックする経路が残っていた
  e.pos.x = e.physBasePos.x + e.physSlideX;
  e.pos.z = e.physBasePos.z + e.physSlideZ;
  // v35 項目2: 建物専用フェード (fadeBldBySink) は撤去した (沈下連動の
  // 暗転は全廃。fall-pose.js の v35 注記参照)
  // v16 の全経路共通規則: 発音は沈下が実際に進むフレームで1回だけ
  // v30: 建物の発火条件は可視沈下 > 0.15m に上げる。旧 0.03m では
  // 縁に掛かって数cmだけ沈んだ状態 (デッドロック時の 0.07m 等)
  // でも地鳴りがフルで鳴り、「このぐらいの建物に今の音は大袈裟」
  // の一因になっていた (実機FB 2026-12-29)
  if (e.physVisSink > 0.15) { e.sinkCommit = true; sinkSoundTry(e); }
  /* --- 決着判定 --- */
  // v32: 確定済みは内部進行 (physSink) でも完落とする。可視沈下は
  // 確定後に凍結リフトで内部進行へ追従するため通常はそちらが先に
  // 届くが、穴の位置に左右されず必ず落ち切ることをここで保証する
  if (e.physVisSink >= e.sinkTotal || (e.sinkCommit && e.physSink >= e.sinkTotal)) { finishSwallow(e); return; }
  const gone = !supported && cov <= 0.001;
  if (!gone) { e.physGoneT = 0; return; }
  e.physGoneT += dt;
  /* v32: 確定済みの建物は、穴が離れても静止 (rest) や横倒し静置
   * へ移らない。半分沈んだまま残す形は 2026-12-29 に却下済みで、
   * 確定した落下は上の完落判定まで積分が進み続ける。倒れ切った
   * 姿勢 (physAng ≈ 90°) の横倒し静止だけは従来どおりの決着と
   * する (地面に横たわる姿は「中途半端な沈み」ではない) */
  if (e.sinkCommit && e.physAng < Math.PI / 2 - 0.001) return;
  if (e.physToppled) {
    // 横倒しの建物から穴が離れた: 地表に静置した姿勢 (この
    // フレームの poseBldPhys が全面リフトで解いている) で
    // そのまま横たわり続けさせる。音は鳴らさない
    e.physSink = e.physVisSink; e.physSinkVel = 0;
    e.bldFall = false; e.bldPhase = null;
    e.state = 'idle';
    return;
  }
  // 倒れ切っている → 横倒し静止として確定する
  if (e.physAng >= Math.PI / 2 - 0.001) { finishBldRest(e); return; }
  if (e.physGoneT > 0.5) {
    if (!e.sinkCommit && e.physAng < 0.02 && e.physVisSink < 0.05) {
      // 実質的に何も始まっていない (縁にかすっただけ)。静かに
      // idle へ戻す。ただし傾きと可視沈下はほぼ 0 でも、スライドは
      // 上の書き戻し (v29) で e.pos へ永続化されており、このまま
      // 戻すと「落ちなかった建物が横へずれて残る」(v35 項目4:
      // 高速の縁掛かり素通りで実測 3.4〜7.9m。ユーザーの原則
      // 「落とせない物は一切動かさない」に反する)。落下開始前の
      // 位置 (physBasePos) へ論理位置と姿勢を戻し、スライドを
      // 解放してから idle へ戻す。確定後の完落保証 (v32) は
      // sinkCommit 専用の経路であり、この未確定分岐では触れない。
      // 姿勢の復帰は state を idle にしてから行う (applyEdiblePose
      // の壁クランプ・最終地面拘束は落下中の姿勢専用で、静止姿勢
      // そのものは落下開始時点で正しかったため解き直さない)
      e.pos.x = e.physBasePos.x; e.pos.z = e.physBasePos.z;
      e.physSlideX = 0; e.physSlideZ = 0;
      e.bldFall = false; e.bldPhase = null;
      e.state = 'idle';
      _pv.set(e.physBasePos.x, e.fromY, e.physBasePos.z);
      applyEdiblePose(e, _pv, e.physBaseQuat);
      return;
    }
    // バランス点の手前で支持を失った → 傾いたまま残る
    e.bldPhase = 'rest';
  }
}
