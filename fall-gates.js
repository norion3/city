// fall-gates.js — 覆われ率と入口ゲート (飲み込み可否の判定群)
// v31: fall.js から責務単位で分割したモジュール。分割に伴う移動と import/export の付け替えのみで、ロジックは変更していない。
import * as THREE from 'three';
import { holeState, pitDepthFor } from './hole.js?v=35';
import { sfxDrop } from './audio.js?v=35';
import { COV_FULL, edibleTransform, fallClassOf, fallSplitOf, fallTotalOf } from './fall-shared.js?v=35';
import { CUT_R, RIM_IN, _bpV, collectHullPts, computeBasePts } from './fall-geom.js?v=35';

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
 *     構造のため、ルーティング側で振り分ける。aoPhone は v33 で
 *     シリーズ全削除となり対象は phoneBooth のみ) */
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
/* ---------- v33 項目2: carTip の入口を完了条件と揃える ----------
 * 実機FB (2026-12-29、市場エリア): delivery 車が穴の縁で 90°に
 * 倒れたまま固まった。原因は入口と完了条件の食い違い: 入口の
 * carFitsCutTipped は近似対角 hypot(横幅, 高さ) <= 0.97D だけで、
 * 完了条件 baseInsideCut は「倒し切った姿勢の土台ハル全点が
 * カット円内」という厳密判定。近似では収まる大きさでも、実際に
 * 倒すと土台の角がカット円からはみ出す車 (D≈3〜7m の縁掛け帯)
 * が倒し始めてしまい、倒し切った先で baseInsideCut が永遠に
 * 満たされず、rest に出口なく固まっていた。
 * 対策 (建物の bldCanComplete の横展開): 入口で「今の穴のまま
 * 倒し切った姿勢」を startCarTip と同じ支点計算で組み立て、
 * その姿勢の土台ハル全点がカット円 (マージン 0.15m 内側) に
 * 収まる場合だけ倒し始める。収まらない車は完全無反応になる。
 * マージンは倒し込み (最大 0.95 秒) の間に穴が動く分を入口側で
 * 吸収するためのもの。実測 (v32・D=5 縁掛け delivery の倒し切り
 * 姿勢) ではハル最大距離 2.084m / カット半径 2.425m で余裕は
 * 0.34m しかなく、0.35m のマージンでは完落できるケースまで
 * 落としてしまうため 0.15m とした。穴が戻れば従来どおり rest
 * から sink へ進む経路は残る */
const _ctAxis = new THREE.Vector3(), _ctTilt = new THREE.Quaternion(), _ctFull = new THREE.Quaternion(), _ctV = new THREE.Vector3(), _ctPos = new THREE.Vector3(), _ctPiv = new THREE.Vector3(), _ctFit = new THREE.Vector3();
/* 倒し切り姿勢 (_ctPos / _ctFull に構築済み) が、穴中心 (hx, hz) の
 * カット円 (半径 lim) に収まるか。v33 の carTipCompletes 本体から
 * 中心引数化して切り出したもので、判定内容は同一 */
function carTipFitAt(e, d, lim, hx, hz, sx, sy, sz, pts) {
  _ctFit.copy(_ctPos);
  /* 本物の倒し込みでは applyEdiblePose の clampPitWall が毎
   * フレーム効き、ピット壁を突き抜けた分だけ姿勢が穴中心側へ
   * 押し戻される (アンカー書き戻しで軌道ごと寄る)。静的な回転
   * だけの予測ではハルが実際より約0.2m 大きく出て、完落できる
   * ケース (実測: D=5 縁掛けで実姿勢の最大距離 2.084m に対し
   * 予測 2.28m 超) まで落としてしまうため、同じ押し戻し計算を
   * 予測姿勢に対して再現してから判定する */
  {
    const hull = collectHullPts(e);
    if (hull && hull.length) {
      const R = d / 2, depth = pitDepthFor(d);
      let shX = 0, shZ = 0;
      for (let pass = 0; pass < 3; pass++) {
        let shift = 0, sxn = 0, szn = 0;
        for (let i = 0; i < hull.length; i++) {
          const p = hull[i];
          _ctV.set(p.x * sx, p.y * sy, p.z * sz).applyQuaternion(_ctFull);
          const wx = _ctFit.x + shX + _ctV.x, wy = _ctFit.y + _ctV.y, wz = _ctFit.z + shZ + _ctV.z;
          if (wy >= -0.01 || wy < -3.0) continue;
          const dx = wx - hx, dz = wz - hz;
          const rho = Math.hypot(dx, dz);
          if (rho > R || rho < 1e-6) continue;
          const wallR = R * (0.96 - 0.18 * Math.min(1, -wy / depth));
          const excess = rho - wallR;
          if (excess > shift) { shift = excess; sxn = dx / rho; szn = dz / rho; }
        }
        if (shift <= 0.005) break;
        shX -= sxn * shift; shZ -= szn * shift;
      }
      _ctFit.x += shX; _ctFit.z += shZ;
    }
  }
  if (!pts || !pts.length) {
    const rad = 0.5 * Math.hypot(e.fpEx || e.fpL || e.size || 0, e.fpEz || e.fpW || e.size || 0);
    return Math.hypot(_ctFit.x - hx, _ctFit.z - hz) + rad <= lim;
  }
  for (let i = 0; i < pts.length; i++) {
    const p = pts[i];
    _ctV.set(p.x * sx, p.y * sy, p.z * sz).applyQuaternion(_ctFull).add(_ctFit);
    const dx = _ctV.x - hx, dz = _ctV.z - hz;
    if (dx * dx + dz * dz > lim * lim) return false;
  }
  return true;
}
/* v34 項目1: 倒れ込み中の穴の移動の予測上限 (m)。予測変位
 * (穴速度 × tipDur) はこの量で頭打ちにする */
export const CARTIP_PREDICT_CAP = 3.0;
export function carTipCompletes(e, D) {
  const d = D ?? holeState.displayD;
  const lim = (d / 2) * CUT_R - 0.15;
  if (lim <= 0) return false;
  computeBasePts(e);
  const pts = e.basePts;
  const o = edibleTransform(e);
  if (e.type === 'inst') o.updateMatrix(); else o.updateMatrixWorld(true);
  const [along, , ux, uz] = extentsTowardHole(e);
  const dl = Math.hypot(holeState.pos.x - e.pos.x, holeState.pos.z - e.pos.z);
  const pd = THREE.MathUtils.clamp(dl - (d / 2) * CUT_R, -along * 0.45, along * 0.45);
  _ctPiv.set(e.pos.x + ux * pd, e.pos.y, e.pos.z + uz * pd);
  _ctAxis.set(uz, 0, -ux); // startCarTip の tiltAxis と同じ
  _ctTilt.setFromAxisAngle(_ctAxis, Math.PI / 2);
  _ctFull.copy(_ctTilt).multiply(o.quaternion); // poseCarTip の合成と同じ
  _ctPos.copy(e.pos).sub(_ctPiv).applyQuaternion(_ctTilt).add(_ctPiv);
  const sx = o.scale.x, sy = o.scale.y, sz = o.scale.z;
  if (!carTipFitAt(e, d, lim, holeState.pos.x, holeState.pos.z, sx, sy, sz, pts)) return false;
  /* v34 項目1: 倒れ込み開始から飲み込み完了までの間に穴が動く
   * 分を見込む。v33 の判定は開始時点の穴位置でしか収まりを見て
   * おらず、実機FB (2026-12-29 夜) では穴が約3m/s で離れる間に
   * 倒れ込んだタクシーが、倒れ終わった時点で土台が開口に収ま
   * らず、穴の外の路面に 90°のまま約7秒残留した (縁接触5回でも
   * 再開せず)。入口で「現在の穴速度が続いた場合の、完落時点の
   * 穴位置」でも倒し切り姿勢が収まることを追加で要求し、収ま
   * らない車は最初から完全無反応にする (建物の bldCanComplete
   * と同じ「入口と完了条件の一致」の時間方向への延長)。
   * 予測の時間軸は倒れ込み (tipDur) だけでなく沈降
   * (tipSinkDur) まで含める: 実測では tipDur 分だけの予測だと
   * 1〜2m/s の離脱で「倒れ終わって沈降中に穴が去り rest 化」
   * が残った (修正記録 v34)。予測変位には上限を設け、高速移動
   * 中の倒し込みが皆無にならないようにする (値の決定は実測に
   * よる)。穴が減速すれば次のフレームの判定で予測が縮み、
   * 開始できるようになる */
  const sp = fallSplitOf(e), ft = fallTotalOf(e);
  const horizon = THREE.MathUtils.clamp(ft * (sp.hang + sp.tip), 0.4, 0.95)
    + Math.max(0.3, ft * (sp.drop + sp.tip * 0.5));
  let mx = (holeState.vel.x || 0) * horizon, mz = (holeState.vel.z || 0) * horizon;
  const ml = Math.hypot(mx, mz);
  if (ml > 0.05) {
    if (ml > CARTIP_PREDICT_CAP) { mx *= CARTIP_PREDICT_CAP / ml; mz *= CARTIP_PREDICT_CAP / ml; }
    if (!carTipFitAt(e, d, lim, holeState.pos.x + mx, holeState.pos.z + mz, sx, sy, sz, pts)) return false;
  }
  return true;
}
// 縦倒し経路の入口: 倒し切れば収まる幾何であること (近似対角と
// v33 の厳密ハル判定の両方)、重心 (中心) の投影が開口 (0.86R)
// 内にあること、覆われ率が半分程度以上
export function carTipReady(e, D) {
  const d = D ?? holeState.displayD;
  if (!carFitsCutTipped(e, d)) return false;
  if (!carTipCompletes(e, d)) return false;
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
