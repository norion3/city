// fall-shared.js — 落下の基盤 (定数表・クラス分類・一時オブジェクト・基本変換・落下ログ)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { simTime } from './traffic.js?v=55';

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
export const FALL_TOTAL = { prop: 0.32, vehicle: 0.60, walker: 0.45, animal: 0.38, pole: 0.55, flat: 0.38, house: 2.00, building: 2.60 };
// v40 (ユーザー指示 2026-12-30): 車は穴に落ちる速さを上げる。vehicle
// 0.85→0.60 (全経路: 縦落ち dropDurV / lean→B2 / carTip の倒れ込みと
// 沈降がすべてこの総時間の配分で決まるため一括で速くなる)。入口の
// ゲート (収まるか・重心が穴側か) は一切変えていない。実測 (変更前):
// 中心吸い込み 0.35 秒、消防車の縦倒し (D=5.5) 0.80 秒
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
    // v43: 物理側の沈下が穴サイズ連動係数 k (fall-building の
    // bldSizeK) で速くなる場面では、音の長さも実落下に合わせて
    // 1/k に縮める。係数は updateBldFall が毎フレーム e.bldK へ
    // 置いた現在値を使う (落下開始前・未設定は 1 = 従来どおり)
    if (e.bldK && e.bldK > 1) t /= e.bldK;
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
// 検証用: 落下中オブジェクトの支持率・めり込み量
export const _probeQ = new THREE.Quaternion(), _qInv = new THREE.Quaternion(), _IDENT_Q = new THREE.Quaternion();
export const COV_ENTER = 0.18; // 覆われ率がこれ以上で傾きが進行し始める
export const COV_FULL = 0.55;  // 覆われ率がこれ以上で最速進行 v21: 0.65→0.55 (幾何上 0.65 に届かない中型物の確定経路を確保)
export const REST_LIFT_RATE = 6; // m/s: 静置リフトの追従速度 (一瞬で跳ね上げない)
