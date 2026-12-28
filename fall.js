// fall.js — 落下システム全経路
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { scene } from './engine.js?v=30';
import { M } from './loader.js?v=30';
import { EDIBLE_DEFS, _zeroM4, edibles } from './edibles.js?v=30';
import { cars, simTime } from './traffic.js?v=30';
import { walkers } from './walkers.js?v=30';
import { animals } from './animals.js?v=30';
import { EAT_C, EAT_P, HOLE_DMAX, applyHoleScale, groundYAt, holeGroundY, holeState, pitDepthFor } from './hole.js?v=30';
import { sfxDrop, sfxGrowthCheck, sfxTopple } from './audio.js?v=30';

export const HANG_DUR = { prop: 0.11, mid: 0.22, car: 0.28, house: 0.44, building: 0.55 };
export const TIP_DUR = { prop: 0.26, mid: 0.36, car: 0.44, house: 0.68, building: 0.95 };
// B2 自由落下の重力加速度 (m/s^2)。実重力 (9.8) では大物の落下が間延びし、
// v9 のような瞬間移動では「消えた」になる。その中間で「目で追える加速」
// になる値。初速との合成は startSwallow/updateSwallow 参照
export const DROP_G = 60;
/* ---------- v16: 落下総時間の単一定義 (監査 F-中3 / F-中7 / A-中3) ----------
 * v15.4 までは落下時間の出所が経路ごとにバラバラだった (帯1は自由落下
 * 物理、帯2は重力解、vertTip は高さ比例式、lean は別表、音は自由落下式)
 * ため、同じ物でも経路で 0.4s〜10.6s と変わり、音の長さも見た目と
 * 合わなかった。v16 では「クラスごとの総時間」をここ1箇所で定義し、
 * 全経路・全フェーズ・音の長さがこの値を参照する。配分 (hang/tip/drop)
 * もここで決め、穴の直径や物の高さで総時間が勝手に変わらないよう、
 * 直径・高さ依存は配分の中で吸収する (ビルだけ高さボーナスを総時間
 * 自体に明示的に持つ)。
 * 値の考え方 (ユーザー指示 2026-12-24): 小物は穴が下を通った瞬間に
 * 吸い込まれるくらい速く (0.3s級)。街灯級 (pole) は傾き倒れる過程が
 * 見える長さ。家・ビルは傾きと沈降の両方が見て取れる長さ */
export const FALL_TOTAL = { prop: 0.32, vehicle: 0.85, walker: 0.45, animal: 0.38, pole: 0.55, flat: 0.38, house: 2.00, building: 2.60 };
// v18: walker 0.55→0.34 (本家は 0.33 秒級で横倒しに落ちる)、pole 0.95→0.55
// (本家は 0.5 秒級)。v19: house/building は fallTotalOf 側で高さ別の
// 総時間 (2.0〜3.2 秒) に作り替えたため、表の値は代表値として置く。
// v28 (P5): walker 0.34→0.45 (0.23 秒で 72° 回転しコマ送りに見えた
// ため「傾き始め→沈下加速」の配分で見える長さに戻す)、animal
// 0.45→0.38 (同方向の配分調整を drop 側の傾きブーストで付ける)
export const FALL_SPLIT = { // hang (縁での引っかかり) / tip (傾き・倒れ込み) / drop (沈降) の配分
  prop:     { hang: 0.15, tip: 0.30, drop: 0.55 },
  vehicle:  { hang: 0.18, tip: 0.32, drop: 0.50 },
  walker:   { hang: 0.15, tip: 0.30, drop: 0.55 },
  animal:   { hang: 0.15, tip: 0.30, drop: 0.55 },
  pole:     { hang: 0.20, tip: 0.45, drop: 0.35 },
  flat:     { hang: 0.20, tip: 0.30, drop: 0.50 },
  house:    { hang: 0.22, tip: 0.38, drop: 0.40 },
  building: { hang: 0.24, tip: 0.40, drop: 0.36 },
};
export function fallTotalOf(e) {
  const c = fallClassOf(e);
  let t = FALL_TOTAL[c] || FALL_TOTAL.prop;
  // v19 (建物の時間再設計): v18 の「中層 約5秒・大型 約4秒」は実機で
  // 「遅すぎて爽快感がない」と不評だった (2026-12-24 実機FB)。
  // v20 では建物の落下は軽量物理モデル (bldFall) で決まり、再生
  // 時間の決め打ちはしない。この表は音の長さ (sfxDrop) の目安と
  // して残す: 2.0 秒 (h≤8m) から 3.2 秒 (h≥118m)。物理側の決着も
  // 概ねこの範囲に収まるよう係数を置いてある
  if (c === 'building' || c === 'house') {
    const h = e.height || 8;
    t = 2.0 + THREE.MathUtils.clamp((h - 8) / 110, 0, 1) * 1.2;
  }
  // prop でも背の高い物 (街路樹など) は小物と同じ 0.32 秒では速すぎて、
  // 高速通過でも落ち切ってしまう。高さに応じて総時間を引き上げる
  if (c === 'prop') t = Math.min(1.2, t + Math.max(0, (e.height || 0) - 2) * 0.22);
  return t;
}
export function fallSplitOf(e) { return FALL_SPLIT[fallClassOf(e)] || FALL_SPLIT.prop; }
// v7 修正1: 傾倒が強すぎて「横に倒れ込む」見た目になり、吸い込まれる感じが
// 薄いと実機で指摘。沈下支配に戻す: 傾きは穴側への軽い傾斜に大幅に弱め、
// 主体は「中心へ滑りながら真下へ沈む」動きにした
// v9: それでも「吸い込まれる感じで、落ちている感じがしない」と再指摘。
// 独立した横滑り (slide) とイージング沈下が掃除機/磁石のように見えたため、
// 力学寄りに作り替える:
//   フェーズB1 倒れ込み — 穴側の足元端を支点に、重心が支点を越えるまで
//     加速しながら傾く。水平移動は支点回転の弧から生まれる分だけ
//     (独立した引き寄せは全廃)。沈下は回転で生じる浮き上がりを相殺する
//     分のみで、底面が地面から浮かないようにする
//   フェーズB2 落下 — 支点を越えた瞬間から自由落下 (沈下量 ∝ 時間^2) で
//     加速しながら沈む。回転は倒れ込みの継続として控えめに増えるだけ
// 大きな物ほど B1 の割合を長くし「縁で傾いてからストンと落ちる」重さを
// 出す。傾き自体は v7 の抑制基調を維持 (ビルでも 0.30rad ≒ 17°)
export const TILT_MAX = { prop: 0.55, mid: 0.5, car: 0.52, house: 0.38, building: 0.78 };
// v18: building の上限を 0.30 rad (約17°) から 0.78 rad (約45°) へ。
// v7 以来の抑制は「何でも強く傾く」作りへの実機指摘への対処だったが、
// 縦沈み主体の「エレベーター式」落下の主因になっていた。v18 では
// 建物を2種に分ける: 真下型 (中心が開口内) はほぼ倒さず垂直に沈め、
// 縁えぐり型だけがこの上限まで穴方向へ倒れ込む (本家方式)
// 沈下量 = 物の高さ + この余裕 (消去時点で上端が確実に地面下へ隠れる量)
export const SINK_MARGIN = { prop: 0.55, mid: 0.55, car: 0.5, house: 0.8, building: 0.8 };
// フェーズA終了時点の傾き（最大傾斜に対する割合）。フェーズBはここから連続する
export const LEAN_FRAC = 0.16;
// v6: 大物 (house/building) の同時落下開始をずらすための最終開始時刻
export let lastLargeSwallowT = -10;
export const _swM4 = new THREE.Matrix4();
export const _tiltQ = new THREE.Quaternion();
export const _leanQ = new THREE.Quaternion();
export const _q2 = new THREE.Quaternion();
export const _pv = new THREE.Vector3();
export function edibleTransform(e) {
  // 現在の見た目変換を統一的に扱うためのアダプタ
  if (e.type === 'inst') return e.dummy;
  if (e.type === 'car') return e.car.obj;
  if (e.type === 'walker') return e.walker.obj;
  if (e.type === 'animal') return e.animal.obj;
  return e.obj; // 'obj' (建物など)
}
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
/* ---------- v13: 落下プロファイル (クラス × パラメータの表) ----------
 * ユーザー許可 (2026-12-23): 「オブジェクト毎と穴の大きさ毎に、適切な
 * 落ち方を設定しても良い」。一律式に寄せず、形状クラスごとに縦落ちの
 * 性格を変える。穴サイズ帯の補正は startSwallow 内で別途掛ける
 * (小さい穴ほど縁が近く接触が濃い: S帯 D<3.5 ×1.15 / L帯 D>9 ×0.85)。
 *   lean        : 沈みながらの最大傾き (rad)。縦落ちの基本姿勢
 *   contact     : 縁接触の濃さの倍率 (比率グラデーションに掛ける)
 *   contactTilt : 縁接触時の最大傾き (rad)。支点は縁の接点
 *   contactDur  : 接触フェーズの長さの係数 (contactC に比例)
 *   v0          : 縦落下の初速 (m/s)
 *   gScale      : 落下加速度の倍率 (ユーザー指摘 2026-12-23: 「大きい
 *                 ビルも小さいベンチも落下速度が同じだとおもしろくない」。
 *                 軽い物はキビキビ速く、重い物は重く沈む。倒し込み側の
 *                 B2 重力にも同じ倍率を使う)
 *   followTau   : (v14 で廃止。アンカー追従はしない。互換のため残置)
 *   dropTilt    : 落下中に lean へ寄せる傾きの残し方 (0..1 の係数)
 *   hangTilt / tipFinal : (v15 項目2) 家・ビルが帯1に入ったときの
 *                 vertTip 方式 (縁支点で傾けながら沈む) の開始/最終傾き
 */
export const FALL_PROFILE = {
  pole:     { lean: 0.07, contact: 0.85, contactTilt: 0.34, contactDur: 0.40, v0: 0.95, gScale: 0.85, followTau: 0.20, dropTilt: 0.6 }, // 信号機・街灯・標識など細長い物
  flat:     { lean: 0.12, contact: 1.15, contactTilt: 0.42, contactDur: 0.62, v0: 0.80, gScale: 0.90, followTau: 0.26, dropTilt: 0.7 }, // 屋台・テーブル・平たい物
  vehicle:  { lean: 0.09, contact: 1.00, contactTilt: 0.38, contactDur: 0.60, v0: 0.85, gScale: 0.78, followTau: 0.22, dropTilt: 0.6 }, // 車両
  walker:   { lean: 0.06, contact: 0.70, contactTilt: 0.22, contactDur: 0.36, v0: 1.05, gScale: 0.95, followTau: 0.18, dropTilt: 0.5 }, // 歩行者
  animal:   { lean: 0.06, contact: 0.70, contactTilt: 0.22, contactDur: 0.36, v0: 1.05, gScale: 0.95, followTau: 0.18, dropTilt: 0.5 }, // 動物
  house:    { lean: 0.08, contact: 1.10, contactTilt: 0.36, contactDur: 0.80, v0: 0.68, gScale: 0.55, followTau: 0.28, dropTilt: 0.7, hangTilt: 0.22, tipFinal: 0.62 }, // 住宅・店舗
  building: { lean: 0.06, contact: 1.20, contactTilt: 0.30, contactDur: 0.90, v0: 0.62, gScale: 0.45, followTau: 0.30, dropTilt: 0.7, hangTilt: 0.18, tipFinal: 0.55 }, // ビル (帯1に入るのは小規模棟のみ)
  prop:     { lean: 0.10, contact: 1.00, contactTilt: 0.44, contactDur: 0.58, v0: 0.88, gScale: 0.92, followTau: 0.22, dropTilt: 0.65 }, // 標準の小物・中物 (ベンチ等はキビキビ速く)
};
export function fallClassOf(e) {
  if (e.type === 'car') return 'vehicle';
  if (e.type === 'walker') return 'walker';
  if (e.type === 'animal') return 'animal';
  // v16 (監査 F-中4): 駐車車両は type が 'inst' のため従来 prop に落ちて
  // いた。kind が car の物は移動体と同じ vehicle クラスにする
  if (e.kind === 'car') return 'vehicle';
  // v16 (監査 F-中5): 形状比は短辺 (min 側) で測る。信号機は腕の張り出し
  // を含む長辺で測ると pole にならず prop 扱いだった。また幅広低層の
  // 建物が flat に落ちるのを防ぐため、建物・住宅は形状比だけで flat に
  // しない (h 4m 以上の建物は building クラスを保つ)
  // 建物・住宅は形状比では分類しない (高層ビルは細長くても pole では
  // ない。v16 初版は aspect を先に見たため 43m 級タワーが pole 扱いに
  // なり、ビルの落下が約1秒に潰れていた)
  if (e.kind === 'building') return 'building';
  if (e.kind === 'house') return 'house';
  const shortSide = Math.max(0.3, Math.min(e.fpEx ?? e.fpW ?? e.size, e.fpEz ?? e.fpW ?? e.size));
  const a = (e.height || 1) / shortSide;
  if (a >= 2.6 && (e.height || 0) >= 2.6) return 'pole';
  if (a <= 0.55) return 'flat';
  return 'prop';
}

// v14 検証用: 落下のライフサイクル記録 (開始→終了/取消の所要時間と経路)
window.__swallowLog = [];
export function logSwallow(e, ev, extra = {}) {
  if (!window.__swallowLog) return;
  window.__swallowLog.push({
    key: e.key, kind: e.kind, ev, t: +simTime.toFixed(2),
    mode: e.vertical ? 'V' : 'T', catch: !!e.catchMode, ...extra,
  });
  if (window.__swallowLog.length > 400) window.__swallowLog.splice(0, 100);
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
export const BLD_SLIDE_MAX = 2.6; // ズルズル引き寄せの最大速度 (m/s) v21: 1.5→2.6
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
  e.physSlideX = 0; e.physSlideZ = 0;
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
    return;
  }
  // 立っていた姿勢を保存する (リセット復帰と judgePos の基準。
  // 倒れた物の standPos は元の立位を指すため上書きしない —
  // ここは未倒壊の建物だけが通る)
  e.standPos = e.fromPos.clone();
  e.standQuat = e.fromQuat.clone();
  // 倒れた姿勢の接地基準 (finishTopple と共用する toppleRest0)
  e.toppleRest0 = hullMinClear(e, e.fromPos, e.fromQuat);
  // 初回の支持測定で倒れる方向と支点を合わせておく
  const s0 = bldSupport(e);
  e.physDirX = s0.ux; e.physDirZ = s0.uz;
  e.tiltAxis.set(s0.uz, 0, -s0.ux);
  e.physPivotS = THREE.MathUtils.clamp(s0.edgeU, 0.05, s0.halfU);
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
export function poseBldPhys(e) {
  const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
  if (!e.physToppled && e.physAng > 0.0001) {
    _tiltQ.setFromAxisAngle(e.tiltAxis, e.physAng);
    _q2.copy(_tiltQ).multiply(e.physBaseQuat);
    _pv.set(ax, e.fromY, az);
    _pv.sub(e.physPivot).applyQuaternion(_tiltQ).add(e.physPivot);
  } else {
    _q2.copy(e.physBaseQuat);
    _pv.set(ax, e.fromY, az);
  }
  _pv.y -= e.physSink;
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
  if (lift > 0.002) _pv.y += lift;
  e.physVisSink = Math.max(0, e.physSink - (lift > 0.002 ? lift : 0));
  applyEdiblePose(e, _pv, _q2);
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
  if (fits && cov > 0.03) {
    const ax = e.physBasePos.x + e.physSlideX, az = e.physBasePos.z + e.physSlideZ;
    const dx = holeState.pos.x - ax, dz = holeState.pos.z - az;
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
      const target = THREE.MathUtils.clamp(s.edgeU, 0.05, s.halfU);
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
    const pS = Math.max(0.05, e.physPivotS);
    // 重心の支点からのはみ出し (回転で変化する)。負なら支えの内側
    const comRel = -pS * Math.cos(e.physAng) + hHalf * Math.sin(e.physAng);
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
      e.physAng = Math.min(Math.PI / 2, e.physAng + e.physOmega * dt);
      if (e.physAng >= Math.PI / 2) e.physOmega = 0;
    }
    e.bldAngle = e.physAng;
  }
  /* --- 沈下 --- 支えを失った割合 (覆われ率) に応じて加速する。
   * 入れない大きさの間は進めない (橋渡し状態で静止する) */
  const canSink = fits || cov >= 0.8;
  // v30: ブレーキラッチの解除判定 (前フレームの可視沈下で見る)。
  // ラッチ中は下の加速を通さず、可視沈下が内部進行の 0.35m
  // 以内へ追いついたフレームから再加速できるようにする
  if (e.physBrake && e.physSink <= e.physVisSink + 0.35) e.physBrake = false;
  if (canSink && cov > 0.02 && !e.physBrake) {
    // v21: 沈下速度の上限を姿勢の垂直寸法に連動させる (高い建物
    // ほど沈む距離が長く、一律 14 m/s では所要時間が延びすぎた。
    // 最高層でも総所要が 3 秒に収まるよう係数を決めた)
    const vCap = Math.min(85, 14 + (e.vertH || e.height || 8) * 0.55);
    e.physSinkVel = Math.min(vCap, e.physSinkVel + BLD_G_SINK * cov * dt);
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
  e.sinkTotal = vertExt + margin + fadeExtra;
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
   * 0.35m 以上先行している間は積分だけを止める (ブレーキ)。
   * 進行は保持され、穴が戻れば可視沈下が追いついて続きから
   * 沈む。穴が離れている間の見た目 (地表への静置) は
   * poseBldPhys の地面拘束が担い、穴のない地面へ沈むことはない
   * v30: ブレーキはラッチ化した。v29 の実装は「速度を 0 にする」
   * だけで、翌フレームには再加速して積分が進み、ブレーキが
   * 再び掛かるまでの 1 フレーム分 (実測 約0.05m/フレーム) が
   * 毎フレーム漏れていた。ラッチ中は加速自体を通さない */
  if (e.physSink > e.physVisSink + 0.35) { e.physSinkVel = 0; e.physBrake = true; }
  e.bldSink = e.physVisSink;
  // v29: スライドの書き戻し。スライド量を論理位置 e.pos へ同期
  // する。旧実装は physBasePos が再開始のたびに e.pos から作り
  // 直され、滑った分 (実測で最大約9.6m) が消えて建物が元の
  // 立位位置へスナップバックする経路が残っていた
  e.pos.x = e.physBasePos.x + e.physSlideX;
  e.pos.z = e.physBasePos.z + e.physSlideZ;
  fadeBySink(e, e.physVisSink);
  // v16 の全経路共通規則: 発音は沈下が実際に進むフレームで1回だけ
  // v30: 建物の発火条件は可視沈下 > 0.15m に上げる。旧 0.03m では
  // 縁に掛かって数cmだけ沈んだ状態 (デッドロック時の 0.07m 等)
  // でも地鳴りがフルで鳴り、「このぐらいの建物に今の音は大袈裟」
  // の一因になっていた (実機FB 2026-12-29)
  if (e.physVisSink > 0.15) { e.sinkCommit = true; sinkSoundTry(e); }
  /* --- 決着判定 --- */
  if (e.physVisSink >= e.sinkTotal) { finishSwallow(e); return; }
  const gone = !supported && cov <= 0.001;
  if (!gone) { e.physGoneT = 0; return; }
  e.physGoneT += dt;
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
      // 実質的に何も始まっていない (縁にかすっただけ)。姿勢は
      // 立位のままで何も変わっていないため、静かに idle へ戻す
      e.bldFall = false; e.bldPhase = null;
      e.state = 'idle';
      return;
    }
    // バランス点の手前で支持を失った → 傾いたまま残る
    e.bldPhase = 'rest';
  }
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
  if (lift > 0.02 && visSink < sink - 0.02) {
    // v22 (縦落ち drop と同じ): 拘束で沈めなかった分は沈降時計から
    // 差し引く。縁に乗ったまま時計だけ終わって消える事態を防ぐ
    e.tipSinkCur = visSink;
    e.tipSinkT = (e.tipSinkDur || 0.3) * Math.pow(THREE.MathUtils.clamp(visSink / Math.max(0.1, e.tipSinkNeed || 0), 0, 1), 1 / 1.6);
  }
  if (su >= 1 && visSink >= sink - 0.02) finishSwallow(e);
}
/* ---------- v26: ポール類のまっすぐ沈下 (poleVert) ----------
 * v25 の倒れ込み経路 (poleTip: 支点回転で最大約81°まで倒してから
 * 沈める) は実機で再び否定された (ユーザーFB 2026-12-28: 「信号が
 * 必ず横に倒れて、地面に消えるのはやめて。まっすぐでもいいから、
 * 変に傾いたり、穴に落ちないのはやめたい。一番大きい部分が穴に
 * 入らない場合は、落ちないように」)。設計自体が症状だったため
 * 倒れ込みは廃止し、v19 の決定 (穴が真下ならまっすぐ落ちてよい。
 * 横倒しは落ち切れなかった時の姿) と同日朝の方針 (信号は他の
 * 小さい物と同じ即時吸い込みでよい) に戻して、ポール類は縦落ち
 * パスのまっすぐ沈下へ一本化する。
 * 設計:
 *   - 入口: 中心が開口内に入り、土台対角 (= 一番大きい部分) が
 *     カット円直径 (0.97D) 以下なら即確定。音はこの瞬間に1回だけ。
 *     収まらない大きさは入口で判定して完全無反応 (音・揺れ・傾き
 *     なし)。実測の土台対角: 信号機 1.18m / 公園灯 0.65m / 標識
 *     0.86m / 電話ボックス 1.25m / 街灯 (lightSq) 2.69m。つまり
 *     信号機は D≈1.3 以上で落ち、街灯は D≈2.8 未満では無反応
 *   - 確定後: 縦落ち drop を小物と同じ無条件進行にし、支持ゲート・
 *     後退判定・停滞決着の出口を持たない。穴が一瞬通り過ぎても
 *     必ず完落し、rest へは落とさない
 *   - 動き: 傾きを持たない真っ直ぐ沈下 (縦落ちパスの系)。沈下中の
 *     弱い中心寄せ (最大 0.35R) と地面拘束 (hullLiftGround) は
 *     縦落ち側の既存の仕組みをそのまま使う。ポール類は土台が最大
 *     寸法で、ピットはポールの高さより深いため、真っ直ぐ沈めば
 *     腕・頭部まで無理なく入る
 *   - 速さ: drop 時間は高さ連動 (v28 で 0.28〜0.42 秒級へ圧縮し、
 *     沈下カーブも前倒しにした)。対象は pole クラス全般と電話
 *     ボックス (phoneBooth / aoPhone: prop クラスだが同じ縦落ち
 *     構造のため、ルーティング側で振り分ける) */
// 土台 (フットプリント対角) がカット円の直径 (0.97D) に収まる
// 大きさか。車の carFitsCutUpright と同じ幾何基準
export function poleFitsCut(e, D) {
  const cutD = CUT_R * (D ?? holeState.displayD);
  return Math.hypot(e.fpEx ?? e.fpL ?? e.size ?? 0, e.fpEz ?? e.fpW ?? e.size ?? 0) <= cutD;
}
// v28: 「収まる」判定の共通版 (角の許容込み)。対角厳格
// (poleFitsCut) に加え、短辺がカット円 (0.97D) に収まり長辺が
// 表示径 D 以下なら、正方形に近い物の角のわずかなはみ出しを
// 本家同等のすり抜けとして許容して落とす (対角だけでは、表示径
// の黒い円にすっぽり入って見える 3.1m 四方の露店が落ちない
// 「見た目との食い違い」が出たため、ユーザーが採用を決定)。
// lean ゲート・小物ゲート・縦落ち入口ゲートで共通に使う。
// ポール類は既存ゲート (対角厳格) を変えないため対象外とし、
// 車は上流の carFitsCut 系ゲートで担保済みのため影響しない
export function fitsCutLoose(e, D) {
  if (poleFitsCut(e, D)) return true;
  if (fallClassOf(e) === 'pole') return false;
  const d = D ?? holeState.displayD;
  const a = e.fpEx ?? e.fpL ?? e.size ?? 0;
  const b = e.fpEz ?? e.fpW ?? e.size ?? 0;
  return Math.min(a, b) <= CUT_R * d && Math.max(a, b) <= d;
}
/* ---------- v29: 建物の開始ゲート (今の穴で完落できるか) ----------
 * ユーザーFB (2026-12-28): 「変に倒すんじゃなく、落とせないものは
 * 動くこともないようにすればいい。落ちないのに、動くから変」。
 * 建物も他のクラスと同じ原則 (飲み込めない物は完全無反応) に揃え、
 * bldFall の開始前に「今の穴で完落まで見通せるか」を判定する。
 * 収まらない建物は開始自体しない (傾き・スライド・沈みかけ・
 * 地鳴り等の音、すべてなし)。
 * 判定: フットプリント対角がカット円直径 (0.97D) 以下であること。
 * 対角が収まれば、穴が建物の下に来たときに土台の全点が開口内へ
 * 入り、地面拘束に跳ね返されず真っ直ぐ沈み切れる (完落が見通せる)。
 * 円盤状の構造物 (観覧車など、高さ≒長辺で短辺が薄い物) は倒れて
 * 入るため、直径 (長辺) がカット円に収まればよい (measureFootprint
 * の円盤シグネチャと同じ条件で判定する)。
 * 横倒しの建物は、倒れた姿勢のフットプリント (finishTopple が
 * fpW/fpL へ入れ替えた値) の対角で判定する */
export function bldCanComplete(e, D) {
  const cutD = CUT_R * (D ?? holeState.displayD);
  if (e.toppled) {
    return Math.hypot(e.fpW ?? e.size ?? 0, e.fpL ?? e.len ?? e.size ?? 0) <= cutD;
  }
  const ex = e.fpEx ?? e.fpL ?? e.size ?? 0;
  const ez = e.fpEz ?? e.fpW ?? e.size ?? 0;
  const longSide = Math.max(ex, ez), shortSide = Math.min(ex, ez);
  // 円盤シグネチャ: 高さが長辺と同等で短辺が薄い物は直径で判定
  if ((e.height || 0) >= longSide * 0.85 && shortSide <= longSide * 0.45) {
    return longSide <= cutD;
  }
  return Math.hypot(ex, ez) <= cutD;
}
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
  const bandF = Dnow < 5 ? 1 : Dnow < 9 ? 0.85 : Dnow < 14 ? 0.68 : Dnow < 20 ? 0.54 : Dnow < 26 ? 0.44 : Dnow < 31 ? 0.36 : 0.30;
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
      const pen = (groundYAt(_hp.x, _hp.z) - (_hp.y + lift)) - (restArr ? restArr[i] : 0);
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
// 検証用: 落下中オブジェクトの支持率・めり込み量
export const _probeQ = new THREE.Quaternion(), _qInv = new THREE.Quaternion(), _IDENT_Q = new THREE.Quaternion();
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
/* ---------- v22 検証用: 地面めり込みの実測フック ----------
 * 現在の描画姿勢から、ハル点ごとに「開口の外での地面めり込み」を測る。
 * 領域の定義は描画の実寸に合わせる: 地面カット円 (0.97R、engine.js の
 * HOLE_CUT) の内側は穴の内側として数えず、外側は groundYAt を地面と
 * する。帯 (0.86R〜1.0R) はリング上面 (holeGroundY+RIM_LIFT) 基準で
 * 別枠に記録する。深さは「可視層 3m 以内」と「無制限」の両方を返す
 * (3m より深い点は地中に遮られて見えない。clampPitWall の浅層と同値) */
export const GROUND_LAYER = 3.0;
export const CUT_R = 0.97; // 地面カット半径の表示半径比 (hole.js の HOLE_CUT.radius = displayD/2*0.97 と一致)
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
// 穴方向へのフットプリントの広がり (接地輪郭の射影幅)。倒れ可否
// (重心が支点を越えられるか) と、倒れた後の垂直寸法の算定に使う
export function tipExtentTowardHole(e) {
  if (!e.basePts || !e.basePts.length) return Math.max(e.fpW || e.size, e.fpL || e.len);
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  const dx = holeState.pos.x - e.pos.x, dz = holeState.pos.z - e.pos.z;
  const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
  let mn = 1e9, mx = -1e9;
  for (const p of e.basePts) {
    if (e.type === 'inst') _bpV.copy(p).applyMatrix4(o.matrix);
    else _bpV.copy(p).applyMatrix4(o.matrixWorld);
    const s = _bpV.x * ux + _bpV.z * uz;
    if (s < mn) mn = s; if (s > mx) mx = s;
  }
  return mx > mn ? mx - mn : (e.fpL || e.len);
}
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
// 検証用: 倒れている/倒れ中の物
window.__toppleDebug = () => edibles
  .filter(e => e.toppled || e.state === 'toppling')
  .map(e => ({
    key: e.key, state: e.state, toppled: !!e.toppled,
    fpW: +(e.fpW || 0).toFixed(2), fpL: +(e.fpL || 0).toFixed(2),
    x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1),
  }));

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
export const COV_ENTER = 0.18; // 覆われ率がこれ以上で傾きが進行し始める
export const COV_FULL = 0.55;  // 覆われ率がこれ以上で最速進行 v21: 0.65→0.55 (幾何上 0.65 に届かない中型物の確定経路を確保)
// 覆われ率: フットプリント矩形 (ローカル軸実寸) を 7x7 に割り、開口円
// (0.86R) 内に入る割合。支持率 (接地輪郭点ベース) は外周に偏り、
// 中心を覆っても大きな物ほど高く出てしまうため、面積ベースで測る
// v15.1 (項目1): 落下可否の判定中心。倒れた物は e.pos が横倒しの
// 見た目中心へ同期される (v13) が、吸い込みの支持判定は「立って
// いた場所」を基準にする。縁接触で倒れただけで、倒れた先の中心が
// 開口に入ったことを理由に吸い込まれないようにするため
export function judgePos(e) { return (e.toppled && e.standPos) ? e.standPos : e.pos; }
export function coverageOf(e) {
  const ex = (e.fpEx || e.fpL || e.size) / 2, ez = (e.fpEz || e.fpW || e.size) / 2;
  // v16: 移動体 (車・歩行者・動物) の対象は baseQuat を持たない。従来は
  // ここで例外になり、中心が開口内円から外れた移動体の確定判定が
  // 落ちていた。移動体は現在姿勢の yaw で測る
  const q = e.baseQuat || edibleTransform(e).quaternion;
  const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
  const c = Math.cos(yaw), s = Math.sin(yaw);
  const hr = holeState.displayD / 2 * RIM_IN;
  const jp = judgePos(e);
  let inside = 0;
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++) {
    const lx = -ex + 2 * ex * (i / 6), lz = -ez + 2 * ez * (j / 6);
    const wx = jp.x + lx * c + lz * s, wz = jp.z - lx * s + lz * c;
    const dx = wx - holeState.pos.x, dz = wz - holeState.pos.z;
    if (dx * dx + dz * dz <= hr * hr) inside++;
  }
  return inside / 49;
}
/* ---------- v15.2: 沈降の穴支持ゲート ----------
 * 実機指摘: 物が落ち始めた後に穴がその場を離れても、物が元の場所で
 * 沈んで消えてしまう (穴がもう無い場所へ吸い込まれる)。沈降・消滅の
 * 進行は「現在の穴がその物の下にある」ことを条件にする。倒れ込み
 * 自体 (バランス点超え) は従来どおりその場で完走してよいが、沈む
 * ためには穴が実際に下に要る。穴が離れたら沈降は止まり、物は
 * 倒れた/傾いた姿勢のまま地面に残る。穴が戻ってくれば、残った
 * 状態から沈降が再開する */
// 現在の穴がその物をまだ支えているか: 落下開始位置 (fromPos) から
// 現在の穴中心までの距離が「穴半径 + フットプリントの半対角」を
// 超えたら、穴円はフットプリント矩形に一切触れていない = 確実に
// 物の下にいない。通常プレイの追従 (穴が少し動く程度) では
// ゲートは開いたままになり、従来の落下は止まらない
export function holeSupports(e) {
  // v16 (監査 F-中6): 判定中心を coverageOf / sinkCovered と同じ judgePos
  // に統一する。従来は fromPos (落下開始位置。倒れた物では横倒しの
  // 見た目中心) を使っており、覆われ率側と基準がずれていた
  const jp = judgePos(e);
  const dx = jp.x - holeState.pos.x, dz = jp.z - holeState.pos.z;
  const hr = holeState.displayD / 2;
  const reach = 0.5 * Math.hypot(e.fpEx || e.fpL || e.len || e.size, e.fpEz || e.fpW || e.size);
  return Math.hypot(dx, dz) <= hr + reach;
}
// v15.4: 沈降の「確定」判定。傾きフェーズ (hang/contact/tip) が
// 終わる瞬間に、穴が対象を覆い切っているかを見る。条件は lean の
// 確定条件と揃える (重心が開口内 or 覆い率が COV_FULL 以上)。
// 確定した落下だけが沈み始め、音もその時点で1回だけ鳴る。高速
// 通過では傾きフェーズが終わる頃には穴が進んでいて確定せず、
// 物は傾くだけで沈まない (実機指摘の中途半端な沈みの解消)
export function sinkCovered(e) {
  const jp = judgePos(e);
  const dx = jp.x - holeState.pos.x, dz = jp.z - holeState.pos.z;
  if (Math.hypot(dx, dz) <= (holeState.displayD / 2) * RIM_IN) return true;
  return coverageOf(e) >= COV_FULL;
}
// v16.1: 小物専用の確定条件。sinkCovered の縁側を表示半径 (rim) まで
// 広げたもの — 中心が開口内に入っていれば確定する。通過中の小物は
// hang 終了時点でこの条件を満たし、そのまま吸い込み切る
export function smallPropCovered(e) {
  // v27: 対角ゲートの二重化 (startSwallow 側で smallProp を外す
  // 判定と同じ)。対角がカット円に収まらない物は smallProp 扱いを
  // 外し、通常の厳格確定 (commitCovered) で判定する
  // v28: 判定を fitsCutLoose (角の許容込み) に差し替える
  if (!fitsCutLoose(e)) { e.smallProp = false; return commitCovered(e); }
  if (sinkCovered(e)) return true;
  const jp = judgePos(e);
  const hr = holeState.displayD / 2;
  return Math.hypot(jp.x - holeState.pos.x, jp.z - holeState.pos.z) <= hr;
}
// v23: 土台ハル (接地輪郭 basePts の全点) がカット円 (0.97R) 内に
// 収まっているか。「覆われてはいるが土台の一部が開口外にあり、
// 沈み始めても地面拘束に跳ね返されるだけ」の配置を確定から外す
// ための判定 (確定=発音した物が沈みかけた後に跳ね返されて戻る
// 実機指摘の入口対策)
export function baseInsideCut(e) {
  const hr = holeState.displayD / 2;
  const cutR = hr * CUT_R;
  const hx = holeState.pos.x, hz = holeState.pos.z;
  const pts = e.basePts;
  if (!pts || !pts.length) {
    const jp = judgePos(e);
    const rad = 0.5 * Math.hypot(e.fpEx || e.fpL || e.size || 0, e.fpEz || e.fpW || e.size || 0);
    return Math.hypot(jp.x - hx, jp.z - hz) + rad <= cutR;
  }
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  const m = e.type === 'inst' ? o.matrix : o.matrixWorld;
  for (let i = 0; i < pts.length; i++) {
    _bpV.copy(pts[i]).applyMatrix4(m);
    const dx = _bpV.x - hx, dz = _bpV.z - hz;
    if (dx * dx + dz * dz > cutR * cutR) return false;
  }
  return true;
}
// v23: 縦落ちの確定条件 (厳格版)。従来の sinkCovered (中心が開口内
// or 覆い率 COV_FULL) に、土台ハルがカット円内へ収まることを加える
export function sinkCoveredStrict(e) {
  return sinkCovered(e) && baseInsideCut(e);
}
// v23: 確定条件の振り分け。静止物 (obj/inst) は厳格版を使い、
// 沈めない配置では確定・発音しない。移動体 (走行車・歩行者・動物)
// は鼻先/体から傾けて入る落下が前提のため従来条件のままにする
// v24: 走行車 (type 'car') の例外を廃止する。車も静止物と同じ
// 厳格条件 (土台ハルがカット円内に収まること) を確定=発音の必須
// 条件にする。従来の例外では、穴より長い走行車が「中心が開口内に
// 入った」だけで確定して音が鳴り、地面拘束に跳ね返されて沈めない
// まま停滞した (実機FB)。歩行者・動物は従来条件のまま変えない
export function commitCovered(e) {
  if (e.type === 'obj' || e.type === 'inst' || e.type === 'car') {
    if (sinkCoveredStrict(e)) return true;
    // v28: 角の許容 (fitsCutLoose) で入口を通った静止物は、土台の
    // 角がカット円からはみ出すため厳格条件を永遠に満たせず、
    // hang/contact/wait を繰り返す無限ループになっていた。中心が
    // 開口内にあれば確定させ、角のはみ出しは drop 側の逃がし/
    // 強制進行で処理する。車は対象外 (既存ゲートを変更しない)
    if (e.type !== 'car' && e.kind !== 'car' && fitsCutLoose(e)) return sinkCovered(e);
    return false;
  }
  return sinkCovered(e);
}
/* ---------- v24: 車の幾何条件 (入口の統一) ----------
 * 実機FB (2026-12-25): 穴より長い車が、落ちる音と揺れを伴って
 * 穴の上で停滞し続けた。原因は入口の条件の食い違い: 帯判定の
 * 絶対条件は「fpL > 2D で帯3」だけだったため、実際に沈める条件
 * (土台が切り抜き円 0.97D に収まること) を満たさない範囲
 * (0.97D < fpL <= 2D) の車が帯1/帯2 に入って反応していた。
 * v24 では車 (駐車・走行とも) の入口を幾何条件へ揃える:
 *   - 直立のまま切り抜き円に収まる車 → 従来の帯判定どおり
 *   - 収まらないが、穴側の縁を支点に長軸方向へ倒し切れば収まる
 *     車 → 車専用の縦倒し経路 (carTip) へ
 *   - どちらでも収まらない車 → 帯3 (音・揺れ・傾きの全て無反応) */
// 直立のまま切り抜き円 (直径 0.97D) に収まるか。矩形フットプリント
// が円に収まる条件は対角 <= 円の直径 (向きによらない)
export function carFitsCutUpright(e, D) {
  const cutD = CUT_R * (D ?? holeState.displayD);
  return Math.hypot(e.fpW ?? e.size, e.fpL ?? e.len ?? e.size) <= cutD;
}
// 接地輪郭 (basePts) の穴方向・直交方向への射影幅 [along, across] と
// 穴方向の単位ベクトル [ux, uz] を返す。basePts が無い場合は
// fp の長辺/短辺と中心→穴の向きで近似する
export function extentsTowardHole(e) {
  const dx = holeState.pos.x - e.pos.x, dz = holeState.pos.z - e.pos.z;
  const l = Math.hypot(dx, dz) || 1, ux = dx / l, uz = dz / l;
  if (!e.basePts || !e.basePts.length) {
    return [e.fpL ?? e.len ?? e.size, e.fpW ?? e.size, ux, uz];
  }
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  let mnA = 1e9, mxA = -1e9, mnC = 1e9, mxC = -1e9;
  for (const p of e.basePts) {
    if (e.type === 'inst') _bpV.copy(p).applyMatrix4(o.matrix);
    else _bpV.copy(p).applyMatrix4(o.matrixWorld);
    const a = _bpV.x * ux + _bpV.z * uz;
    const c = -_bpV.x * uz + _bpV.z * ux;
    if (a < mnA) mnA = a; if (a > mxA) mxA = a;
    if (c < mnC) mnC = c; if (c > mxC) mxC = c;
  }
  return [mxA - mnA, mxC - mnC, ux, uz];
}
// 穴側の縁を支点に倒し切った姿勢 (水平投影 = 直交幅 x 高さ) で
// 切り抜き円に収まるか
export function carFitsCutTipped(e, D) {
  const [, across] = extentsTowardHole(e);
  return Math.hypot(across, e.height || e.size) <= CUT_R * (D ?? holeState.displayD);
}
// 縦倒し経路の入口: 倒し切れば収まる幾何であること、重心 (中心)
// の投影が開口 (0.86R) 内にあること、覆われ率が半分程度以上
export function carTipReady(e, D) {
  const d = D ?? holeState.displayD;
  if (!carFitsCutTipped(e, d)) return false;
  const jp = judgePos(e);
  const dx = jp.x - holeState.pos.x, dz = jp.z - holeState.pos.z;
  if (Math.hypot(dx, dz) > (d / 2) * RIM_IN) return false;
  return coverageOf(e) >= 0.5;
}
// v15.4: 落下音は「沈降が確定した落下」にちょうど1回だけ紐付ける。
// 発音できなかった場合 (復旧グレース・Context 未起動) は
// sinkSounded を立てず、沈降中の再試行で取りこぼしを防ぐ
export function sinkSoundTry(e) {
  if (e.sinkSounded) return;
  if (sfxDrop(e)) e.sinkSounded = true;
}
export const REST_LIFT_RATE = 6; // m/s: 静置リフトの追従速度 (一瞬で跳ね上げない)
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
            if ((e.key === 'phoneBooth' || e.key === 'aoPhone') && poleFitsCut(e, D)) startPoleVert(e);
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
      fadeBySink(e, (e.pivotDist || 0) * Math.sin(tiltA) * 0.12);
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
        fadeBySink(e, e.settle + distF);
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
      fadeBySink(e, e.settle + distNow);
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
