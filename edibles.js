// edibles.js — 吸い込み対象の定義・登録・インスタンシング
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { scene } from './engine.js?v=58';
import { M } from './loader.js?v=58';
import { groundYAt } from './hole.js?v=58'; // v33 項目3: 配置時の地面上面 (循環 import だが呼び出しは配置時=評価完了後)
import { pickRoofSlot, roofMatsByMaterial } from './town-data.js?v=58';

export const EDIBLE_DEFS = new Map(); // modelKey -> { size, kind, indiv? }
export function defEdibles(M) {
  // size = 幅（穴に収まるかの判定用）, len = 長辺（フットプリント重なり判定用）。
  // どちらも scale=1 時の値で、実効値は配置 scale との積（監査 H2 で実寸に是正）
  const P = (k, size, kind = 'prop', len) => EDIBLE_DEFS.set(M[k], { size, kind, len: len || size });
  const B = (k, size, kind = 'building', len) => EDIBLE_DEFS.set(M[k], { size, kind, indiv: true, len: len || size });
  // street props / small items (metre scale)
  P('mailbox', 0.7); P('postBox', 0.6);
  P('parkBench', 1.8); P('pBench', 1.8); P('rBench', 1.8);
  P('hydrant', 0.5); P('trashBin', 0.6); P('pLitter', 0.5); P('dogBin', 0.5);
  P('vLitter', 0.55); P('wheelie', 0.7); P('wheelBin', 0.9); P('vDumpster', 1.6, 'mid');
  P('phoneBooth', 1.1); P('busShelter', 3.6, 'mid');
  P('cone', 0.4); P('coneS', 0.3); P('parkMeter', 0.35); P('vParkMeter', 0.35);
  P('shopCart', 0.9); P('bikeRack', 1.6); P('pBikeRack', 1.6);
  P('bollard', 0.35); P('pBollard', 0.35); P('vBollard', 0.35);
  P('stopSign', 0.5); P('planter', 1.4); P('potPlant', 0.5); P('ceramicPot', 0.45);
  P('hedgeLong', 2.4, 'mid'); P('bush', 1.1); P('flowerBush', 1.0); P('clump', 1.2);
  P('shrub', 1.0); P('hedge', 2.0, 'mid'); P('flowerBed', 2.2, 'mid');
  P('magStand', 2.2, 'mid'); P('popcorn', 1.6); P('foodCart', 2.2, 'mid');
  P('noodleCart', 2.0, 'mid'); P('pole', 0.4); P('totem', 0.8); P('crate', 1.0);
  P('warnSign', 0.7); P('vending', 1.0); P('scooter', 0.9);
  P('moped', 1.6); P('bicycle', 1.4); P('cat', 0.5); P('cafeTables', 2.2, 'mid');
  P('newsStand', 2.4, 'mid'); P('dumpC', 0.9, 'mid'); P('dumpO', 0.9, 'mid');
  // park equipment
  P('swing', 3.0, 'mid'); P('swing2', 3.0, 'mid'); P('slide', 3.2, 'mid');
  P('seesaw', 2.4, 'mid'); P('roundabout', 2.0, 'mid'); P('monkey', 3.0, 'mid');
  P('climb', 2.6, 'mid'); P('rope', 2.6, 'mid'); P('rocker', 1.0); P('springDuck', 0.9);
  P('sandpit', 2.6, 'mid'); P('picnic', 2.0, 'mid'); P('pLamp', 0.4); P('notice', 1.2);
  P('pergola', 4.0, 'mid'); P('fountain', 3.0, 'mid'); P('pondEdge', 1.2);
  // v15.1 (項目8): 公園の敷石タイルと遊具下マットは「地面そのもの」
  // ではなく上に置かれた独立部品なので、吸い込み対象に登録する
  // (実測で配置 115+16+16 件が未登録のまま残り続けていた)。道路・
  // 歩道タイルと遊園地プラットフォームは地面そのものとして対象外の
  // まま。登録に合わせ、地面カット (開口の切り抜き) の対象からは
  // 外す (沈むタイルが切り抜きで消えて見えないようにするため)
  P('pathTile', 2.0); P('safetyM', 2.0); P('safetyB', 2.0);
  P('picket', 1.5); P('sapling', 0.3); P('palm', 1.6); P('fern', 1.2);
  // 住宅まわり (v4.3: 未登録で吸い込めなかった2件を追加)。
  // fence-low 実測: 長さ1.275×高さ0.17×奥行0.837 (scale=1時)。長物なので
  // 車と同じく size=判定幅 / len=長辺 に分ける（配置 scale 8 で実効 5.6m / 10.2m）
  P('fence', 0.7, 'mid', 1.275);
  // driveway-short 実測: 0.36×0.2 の薄い板（配置 scale 8 で実効 2.4m / 2.9m）
  P('driveway', 0.3, 'prop', 0.36);
  // trees (base はモデル単位。配置 scale との積が実効サイズ)
  P('treeL', 0.28); P('treeS', 0.28); P('treeDef', 0.7); P('treeDet', 0.7);
  P('streetTree', 1.1); P('pTreeB', 2.2); P('pTreeC', 2.2); P('rTree', 2.4);
  // street / traffic lights (scale 8 の細ポール)
  P('lightSq', 0.06); P('lightCv', 0.06); P('traffic', 0.08);
  // industrial yard items
  P('tank', 0.8, 'mid'); P('chimM', 0.7, 'mid'); P('chimL', 0.7, 'mid');
  // v57: 港・倉庫大区画の新規素材 (全て Kayque キット CC0、CREDITS.md
  // v57 節参照。寸法は GLB 実測・scale=1 時)。コンテナは実寸
  // 0.37x0.82 を scale 7.4 で 2.7x6.1m に、タンクヤード (kpTanqueG:
  // 白タンク2基+土台) は scale 4 で 5.9x6.5m にする
  B('kpArmazem', 0.90, 'building', 2.04); B('kpGalpaoL', 0.95, 'building', 1.65);
  B('kpGalpaoC', 0.86, 'building', 1.24); B('kpSilo', 0.95, 'building', 1.40);
  B('kcGalpao', 2.0, 'building', 2.0); B('kcGalpaoChapa', 2.0, 'building', 2.0);
  P('kpContA', 0.37, 'mid', 0.82); P('kpContB', 0.37, 'mid', 0.82); P('kpContC', 0.37, 'mid', 0.82);
  P('kpTanqueG', 1.48, 'mid', 1.62);
  B('kpCrane', 5.8, 'mid', 16); // ガントリークレーン (実寸生成: 脚間 16x5.8m、高さ 11.3m)
  // parked vehicles (走行車も同じ表を使う。幅・長さは GLB 実測値、scale=1 時)
  P('truckCargo', 1.1, 'car', 1.17); P('truckGreen', 1.1, 'car', 1.64);
  P('sedan', 1.5, 'car', 2.55); P('taxi', 1.5, 'car', 2.75); P('van', 1.5, 'car', 2.75);
  P('police', 1.5, 'car', 2.9); P('delivery', 1.5, 'car', 3.25);
  P('suv', 1.5, 'car', 2.6); P('hatch', 1.45, 'car', 2.5);
  // v40: 緊急車両の追加分 (kit-cidade 車両、GLB 実測値。配置 scale は
  // town-build 側の trafficScale=4.0 との積が実効寸法: 救急車 2.08×4.52m /
  // 消防車 2.24×6.32m)
  P('kcAmbulance', 0.52, 'car', 1.13); P('kcFireTruck', 0.56, 'car', 1.58);
  // v33 項目4: AgentOnAir 働く車 (amb/fireTruck/bus/schoolBus/garbage/
  // iceCream) の定義はシリーズ全削除に伴い廃止した
  // (旧 aoTower ランドマーク定義は v6 キュレーションで廃止。skyD に差し替え)
  // v6 追加6: 施設 (実測寸法、原点は接地済み)
  B('kcHospital', 4, 'building', 4); B('kcSchool', 4, 'building', 4);
  B('kcFireSt', 2, 'building', 2); B('kcPolice', 2, 'building', 2);
  B('kcCinema', 0.98, 'building', 1.19);
  // v7 追加B: 遊園地の分割アトラクション (寸法は分割時の実測・モデル単位。
  // 実効寸法は配置 scale 3.9 との積: 観覧車 9.6m / カルーセル 7.3m /
  // コースター 13.7×7.4m / 屋台 2.5m)。観覧車は円盤形なので size/len
  // とも直径相当、コースターは長辺を len に取る
  B('pqWheel', 2.46, 'building', 2.46); B('pqCarousel', 1.88, 'house', 1.88);
  B('pqCoaster', 1.90, 'building', 3.51); B('pqTicket', 0.70, 'mid', 0.80);
  B('pqStall95', 0.54, 'mid', 0.65); B('pqStall165', 0.54, 'mid', 0.65); B('pqStall235', 0.54, 'mid', 0.65);
  P('pqPiece0', 0.10, 'prop', 0.10); P('pqPiece1', 0.10, 'prop', 0.10); P('pqPiece2', 0.10, 'prop', 0.10);
  P('pqPiece3', 0.46, 'prop', 0.46); P('pqPiece4', 0.46, 'prop', 0.46); P('pqPiece5', 0.46, 'prop', 0.46);
  // buildings: 1軒ずつ個別管理して吸い込めるようにする
  for (const k of ['bA', 'bB', 'bC', 'bD', 'bE', 'bF']) B(k, 1.6);
  B('skyA', 2.0); B('skyC', 2.0);
  // v5 追加分: vinApt は実メートル寸法 (01: 幅14.7×奥行13.6 / 02: 11.2×12.6)。
  // ao 系は高さ1.0正規化モデルなので scale=1 時の寸法で定義し、配置 scale で実寸化する
  B('vinApt1', 13.6, 'building', 14.7); B('vinApt2', 11.2, 'building', 12.6);
  // v6 追加分: Kenney skyscraper-b/d/e は skyA/skyC と同族 (実測幅 1.29〜1.39) なので
  // 同じ size=2.0。bG/bH は bA〜bF と同格の 1.6、bL は幅1.4で 2.0、bM は細高 (幅1.24/高3.15) で 1.9。
  B('skyB', 2.0); B('skyD', 2.0); B('skyE', 2.0);
  B('bG', 1.6); B('bH', 1.6); B('bL', 2.0); B('bM', 1.9);
  // kit-cidade 系は全て実測フットプリント 1.9 (shopping のみ 3.9) の均一グリッド寸法
  B('kcPredio', 1.9, 'building', 1.9); B('kcHotel', 1.9, 'building', 1.9);
  B('kcApt', 1.9, 'building', 1.9); B('kcMisto', 1.9, 'building', 1.9);
  B('kcMercado', 1.9, 'building', 1.9); B('kcShopping', 3.9, 'building', 3.9);
  B('kcRest', 1.9, 'house', 1.9); B('kcLoja', 1.9, 'house', 1.9);
  B('kcSobrado', 1.9, 'house', 1.9); B('kcTerraco', 1.9, 'house', 1.9); B('kcGeminadas', 1.9, 'house', 1.9);
  B('kcCasaMedia', 1.9, 'house', 1.9); B('kcCasaSimplesB', 1.9, 'house', 1.9);
  B('kcCasaSimplesC', 1.9, 'house', 1.9); B('kcCasaSotao', 1.9, 'house', 1.9);
  B('kcCasaMadeira', 1.9, 'house', 1.9);
  // retro-town 系は実メートル寸法 (highrise 20x26.9 / office 18x23.1)
  B('rtTower', 20, 'building', 26.87); B('rtOffice', 18, 'building', 23.11);
  // Suburban 追加の家 (実測 min/max 寸法)
  B('hG', 1.18, 'house', 1.45); B('hJ', 0.92, 'house', 1.37); B('hK', 0.92, 'house', 1.02);
  B('hN', 1.38, 'house', 1.78); B('hR', 1.02, 'house', 1.03); B('hU', 1.09, 'house', 1.43);
  // v33 項目4: aoGas (ガソリンスタンド) の定義はシリーズ全削除に伴い廃止した
  for (const k of ['indK', 'indL', 'indM', 'indN', 'indQ', 'indR']) B(k, 2.0);
  // v16: 工業バリエーション追加 (Kenney industrial o/p/s/t、CC0) と
  // 新規タワー (kit-cidade predio_alto / kit-predios torre_alta、CC0)
  B('indO', 1.1, 'building', 1.24); B('indP', 1.7, 'building', 1.7);
  B('indS', 2.1, 'building', 2.1); B('indT', 1.7, 'building', 1.72);
  B('kcPredioAlto', 1.9, 'building', 1.9);
  B('megaTorre', 1.27, 'building', 1.22); // v17: def はモデル単位 (原寸 1.27x1.22m)。旧値 19/20 は実効メートルで書かれており、e.size が実寸の約15倍 (285〜304m) になって成長値 (1棟で上限超過) と到達判定が壊れていた。実測フットプリントは scale 15〜17 で 18.3〜20.3m
  B('cafe', 4.6, 'house'); B('bookshop', 4.2, 'house'); B('townhouse', 3.6, 'house');
  // v18: 素材ミックス統合 (全て CC0、CREDITS.md v18 節参照)。
  // KayKit City Builder Bits (1単位 ≒ 4.9m、寸法は単位寸法)
  for (const [k, s, l] of [['kkA', 1.21, 1.45], ['kkB', 1.30, 1.61], ['kkC', 1.21, 1.30], ['kkD', 1.30, 1.61],
    ['kkE', 1.45, 2.01], ['kkF', 1.30, 2.01], ['kkG', 1.45, 2.01], ['kkH', 1.30, 2.01]]) B(k, s, 'building', l);
  for (const k of ['kkAw', 'kkBw', 'kkCw', 'kkDw', 'kkEw', 'kkFw', 'kkGw', 'kkHw']) B(k, 2.0, 'building', 2.0);
  B('kkTower', 0.5, 'mid', 0.5); // 給水塔 (v18 では読み込み・配置を見送り。定義のみ残す)
  P('kkSedan', 0.42, 'car', 0.94); P('kkTaxi', 0.42, 'car', 0.94); P('kkPolice', 0.42, 'car', 0.94);
  P('kkWagon', 0.42, 'car', 0.94); P('kkHatch', 0.42, 'car', 0.81);
  P('kkLight', 0.27); P('kkHydrant', 0.14); P('kkDumpster', 0.35, 'mid', 0.57);
  P('kkBench', 0.4); P('kkBush', 0.19); P('kkBoxA', 0.2); P('kkBoxB', 0.2);
  P('kkTrashA', 0.15); P('kkTrashB', 0.15);
  // Seahill Buildings european (実メートル寸法、歴史地区用)
  B('shHouse3', 3.02, 'house', 3.8); B('shHouse4', 3.02, 'house', 3.8); B('shHouse5', 3.02, 'house', 3.8);
  B('shMarket', 3.8, 'house', 3.8); B('shTemple', 2.13, 'building', 3.61);
  B('shCenter', 5.34, 'building', 5.34); B('shWatch', 1.9, 'mid', 2.15);
  P('shWall', 1.4, 'mid', 2.1); P('shWallGate', 1.6, 'mid', 2.0); P('shWallPost', 1.7, 'mid', 1.7);
  // haruka Japanese Town Vol.2 (実メートル寸法、間引き済み、和風区画用)
  B('hjHouseS', 9.06, 'house', 11.0); B('hjHouseT', 10.81, 'house', 13.5);
  for (const k of ['hA', 'hB', 'hC', 'hD', 'hE', 'hF']) B(k, 1.1, 'house');
  for (const k of ['indA', 'indB', 'indC', 'indD', 'indE', 'indF', 'indG', 'indH', 'indI', 'indJ']) B(k, 2.0);
  B('kiosk', 3.2, 'house'); B('bandstand', 5.5, 'house'); B('tower', 2.8, 'mid');
}
// 吸い込み対象レジストリ。state: idle | swallowing | gone
export const edibles = [];
export function regEdible(modelKey, size, kind, extra) {
  const e = Object.assign({ key: modelKey, size, kind, len: size, height: 1, state: 'idle', t: 0, dur: 0.6 }, extra);
  // v39 (性能監査 項目7): 配置位置・姿勢の恒久記録。落下開始時の
  // fromPos や倒壊時の standPos は「直近の落下開始位置」でしかなく、
  // 落下中断→静止 (freezeAsRest) を経るとずれた位置で上書きされる
  // ため、リセットの復帰先には使えない。復帰先の正はこの home とし、
  // resetTown の obj/inst 全分岐がここへ戻す (監査で実測: 建物
  // 780 棟中 5 棟が 6.7〜11.7m ずれたまま戻らなかった)
  if (e.pos) {
    e.homePos = e.pos.clone();
    e.homeQuat = e.baseQuat ? e.baseQuat.clone() : null;
  }
  edibles.push(e);
  return e;
}
// v16 (監査 F-中8): 落下まわりのフラグを一括で初期状態へ戻す。
// resetTown / respawn の各経路で掃除漏れがあった
// v27: 定義を ui.js からここへ移した。ui.js 経由の import では
// traffic.js との循環が評価順を変え、起動時に TDZ エラーに
// なったため (clearFallFlags 自体は e のフィールドしか触らない
// ため、依存のない edibles.js が置き場所として安全)
export function clearFallFlags(e) {
  e.sinkCommit = false; e.sinkSounded = false;
  e.vertPhase = undefined; e.vertSink = 0; e.vertVel = 0; e.dropT = 0; e.dropSinkT = 0; e.tipSinkT = 0;
  e.phaseT = 0; e.unsupT = 0; e.rebasedAway = false; e.supPrev = true; e.restLift = 0;
  e.committed = false; e.held = false; e.holdT = 0;
  e.bldFall = false; e.bldPhase = null; e.bldSink = 0; e.bldSinkT = 0; e.bldT = 0; e.bldAngle = 0; // v19
  e.bldK = 1; // v43: 穴サイズ連動の速度係数も初期値へ戻す (fallTotalOf の音長補正が前回の落下の係数を引かないため)
  e.carTip = false; e.carTipPhase = null; e.vertStallT = 0; // v24: 車の縦倒し経路と drop 停滞決着
  e.poleVert = false; // v26: ポール類のまっすぐ沈下
  e.physAng = 0; e.physOmega = 0; e.physSink = 0; e.physSinkVel = 0; e.physVisSink = 0; e.physBrake = false; // v20: 物理状態 / v30: ブレーキラッチも戻す
  e.physLiftHold = null; // v32: 確定時リフト凍結量も戻す
  e.physPoseYMin = null; e.physNoRise = false; e.physGuardHits = 0; // v33 項目1: 姿勢Y単調ガードの状態も戻す
  e.physSlideX = 0; e.physSlideZ = 0; e.physGoneT = 0; e.physCov = 0;
  e.physBaseCx = 0; e.physBaseCz = 0; // v32 項目5: 土台中心オフセットも戻す
}

/* ---------- instanced placement for static models ---------- */
export const instLists = new Map(); // model -> { list: [{x,y,z,rotY,scale}], cast }
export const indivQueue = [];       // buildings etc: placed as individual objects after load
export function placeI(model, x, z, rotY = 0, scale = 1, opts = {}) {
  const def = EDIBLE_DEFS.get(model);
  if (def && def.indiv) { indivQueue.push({ model, x, y: opts.y || 0, z, rotY, scale, sy: opts.sy || 1, def }); return; }
  // v16 (監査 D-中2): cast は配置ごとに効かせる。InstancedMesh はモデル
  // 単位で castShadow を1つしか持てないため、cast の値 (true/false/
  // 未指定=高さで自動) ごとにバケツを分ける。従来はモデル単位で
  // 「初回の呼び出し勝ち」になっており、同じモデルの後続配置の指定が
  // 無視されていた
  const castKey = opts.cast === undefined ? 'a' : (opts.cast ? 'c' : 'n');
  let e = instLists.get(model);
  if (!e) { e = { buckets: new Map() }; instLists.set(model, e); }
  let b = e.buckets.get(castKey);
  if (!b) { b = { list: [], cast: opts.cast }; b.list.isBucket = true; e.buckets.set(castKey, b); }
  b.list.push({ x, y: opts.y || 0, z, rotY, scale });
}
export const _zeroM4 = new THREE.Matrix4().makeScale(0, 0, 0);
export function modelKeyOf(model) {
  for (const [k, v] of Object.entries(M)) if (v === model) return k;
  return '?';
}
/* v16 (監査 P-高1): インスタンスを 6x6 セクター (約58m四方) ごとに
 * 分割し、frustumCulled を有効にする。従来は全 InstancedMesh が
 * frustumCulled=false で、どのズームでも町全体 (約104万 tris) を
 * 描いていた。セクター分割で視野外のセクターは丸ごと落ちる。
 * 吸い込み対象の登録はセクター単位の parts/index で行うため、
 * 落下中の行列更新・深度フェードは従来どおり個体単位で効く */
export const SECT_N = 6, SECT_SIZE = 58, SECT_ORG = -174;
export const sectOf = (x, z) =>
  Math.min(SECT_N - 1, Math.max(0, Math.floor((x - SECT_ORG) / SECT_SIZE))) +
  SECT_N * Math.min(SECT_N - 1, Math.max(0, Math.floor((z - SECT_ORG) / SECT_SIZE)));
export function flushInstanced() {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const pv = new THREE.Vector3(), sv = new THREE.Vector3();
  for (const [model, entry] of instLists) {
    model.updateMatrixWorld(true);
    const meshes = [];
    model.traverse(n => { if (n.isMesh && !n.isSkinnedMesh) meshes.push(n); });
    const def = EDIBLE_DEFS.get(model);
    const modelH = mHBox(model);
    for (const { list, cast } of entry.buckets.values()) {
      if (!list.length) continue;
      // セクターごとに振り分ける
      const sectors = new Map();
      for (const t of list) {
        const sk = sectOf(t.x, t.z);
        let arr = sectors.get(sk);
        if (!arr) { arr = []; sectors.set(sk, arr); }
        arr.push(t);
      }
      for (const slist of sectors.values()) {
        const parts = []; // [{ im, world }] — サブメッシュごとの InstancedMesh と局所行列
        for (const mesh of meshes) {
          const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, slist.length);
          slist.forEach((t, i) => {
            q.setFromEuler(e.set(0, t.rotY, 0));
            // v33 項目3: 吸い込み対象は地面タイルの上面 (groundYAt) に
            // 揃える。従来は y=0 基準で一律 0.16m 埋まっていた (タイヤ
            // のめり込み)。def の無いモデル (地面タイル等) は対象外
            const ey = t.y + (def ? groundYAt(t.x, t.z) : 0);
            m4.compose(pv.set(t.x, ey, t.z), q, sv.set(t.scale, t.scale, t.scale));
            m4.multiply(mesh.matrixWorld);
            im.setMatrixAt(i, m4);
          });
          // v14 (項目1): 個体別深度フェードの setColorAt は instanceColor
          // バッファを 0 埋めで作るため、色未設定の個体が全部真っ黒になる
          // (three.js の仕様)。生成時に全個体を白で初期化しておき、フェード
          // 対象の個体だけを後から書き換える
          { const wcol = new THREE.Color(1, 1, 1); for (let i = 0; i < slist.length; i++) im.setColorAt(i, wcol); }
          // cast 未指定バケツは従来どおり高さで自動判定する
          im.castShadow = cast !== undefined ? cast : modelH >= 2.2;
          im.receiveShadow = true;
          im.frustumCulled = true; // v16: セクター単位で視錐カリングする
          im.computeBoundingSphere();
          scene.add(im);
          parts.push({ im, world: mesh.matrixWorld.clone() });
        }
        // 吸い込み対象はインスタンス単位で登録（吸い込み中はダミー姿勢で全 part を更新）
        if (def) {
          slist.forEach((t, i) => {
            q.setFromEuler(e.set(0, t.rotY, 0));
            const ey = t.y + groundYAt(t.x, t.z); // v33 項目3: 上の compose と同じ上面基準
            const dummy = new THREE.Object3D();
            dummy.position.set(t.x, ey, t.z);
            dummy.quaternion.copy(q);
            dummy.scale.setScalar(t.scale);
            dummy.updateMatrix();
            regEdible(modelKeyOf(model), def.size * t.scale, def.kind, {
              type: 'inst', parts, index: i, dummy, dummyBaseScale: t.scale,
              len: (def.len || def.size) * t.scale, height: modelH * t.scale,
              baseQuat: q.clone(),
              pos: new THREE.Vector3(t.x, ey, t.z),
            });
          });
        }
      }
    }
  }
  instLists.clear();
  buildIndiv();
}
export function mHBox(model) { const b = new THREE.Box3().setFromObject(model); return Math.max(0.1, b.max.y - b.min.y); }
/* v35 項目3: 土台輪郭の外接矩形の中心 (モデル単位、原点からのずれ)。
 * computeBasePts (fall-geom.js) と同じ抽出 (全頂点の XZ 投影を角度
 * ビン最遠点で輪郭化し、その外接矩形の中心) を配置前のモデル単体に
 * 対して行う。中心の定義は v32 項目5 のスライド目標 (土台外接矩形
 * の中心) と揃えてある。ind* 工業モデルは原点がこの中心から実効
 * 2.1〜3.5m ずれており、落下判定の基準点 (e.pos) が見た目の中心と
 * 一致していなかった (実測・対策は v35 修正記録の項目3) */
const _baseCenterCache = new Map(); // model -> {x, z}
export function baseCenterOf(model) {
  if (_baseCenterCache.has(model)) return _baseCenterCache.get(model);
  model.updateMatrixWorld(true);
  const raw = [];
  const pos = new THREE.Vector3();
  model.traverse(n => {
    const attr = n.isMesh && n.geometry && n.geometry.attributes && n.geometry.attributes.position;
    if (!attr) return;
    for (let i = 0; i < attr.count; i++) {
      pos.fromBufferAttribute(attr, i).applyMatrix4(n.matrixWorld);
      raw.push(pos.x, pos.z);
    }
  });
  let c = { x: 0, z: 0 };
  if (raw.length >= 6) {
    let cx = 0, cz = 0;
    for (let i = 0; i < raw.length; i += 2) { cx += raw[i]; cz += raw[i + 1]; }
    cx /= raw.length / 2; cz /= raw.length / 2;
    const NB = 20, bins = new Array(NB).fill(null);
    for (let i = 0; i < raw.length; i += 2) {
      const dx = raw[i] - cx, dz = raw[i + 1] - cz;
      const d2 = dx * dx + dz * dz;
      const bi = Math.floor(((Math.atan2(dz, dx) + Math.PI) / (Math.PI * 2)) * NB) % NB;
      if (!bins[bi] || d2 > bins[bi][2]) bins[bi] = [raw[i], raw[i + 1], d2];
    }
    let mnx = 1e9, mxx = -1e9, mnz = 1e9, mxz = -1e9, n = 0;
    for (const bn of bins) {
      if (!bn) continue;
      if (bn[0] < mnx) mnx = bn[0]; if (bn[0] > mxx) mxx = bn[0];
      if (bn[1] < mnz) mnz = bn[1]; if (bn[1] > mxz) mxz = bn[1];
      n++;
    }
    if (n) c = { x: (mnx + mxx) / 2, z: (mnz + mxz) / 2 };
  }
  _baseCenterCache.set(model, c);
  return c;
}
// 建物など: ジオメトリ/マテリアルを共有する個別オブジェクトとして配置する。
// (clone はジオメトリ・マテリアル参照を共有するため描画コール増は棟数のみ)
export function buildIndiv() {
  for (const it of indivQueue) {
    const o = it.model.clone(true);
    // v11: 住宅は屋根色スロットを割り当てる (深度フェードはマテリアルを
    // 複製して色を掛ける方式なので、変種マテリアルと競合しない)
    if (it.def.kind === 'house') {
      const slot = pickRoofSlot(it.x, it.z);
      if (slot > 0) o.traverse(n => {
        if (!n.isMesh) return;
        const vars = roofMatsByMaterial.get(n.material);
        if (vars && vars[slot]) n.material = vars[slot];
      });
    }
    /* v35 項目3: ind* 工業モデルだけ原点を土台中心へ再センタリング
     * する (案A。影響範囲は工場類に閉じる)。クローン側の形状を
     * 中心ぶんだけ逆向きにずらし、配置座標は回転・scale を通した
     * 中心ぶんを足して補償するため、町の見た目 (実形状の位置) は
     * 一切変わらない。変わるのは判定の基準点 e.pos で、土台中心に
     * 一致するようになる。これで落下開始後の土台スライド (実測
     * 2.4〜4.9m) とその間の可視沈下の張り付きが消え、indO のように
     * 原点ずれが開口内円半径を超えて見た目の中心では落下が始まら
     * なかった問題も解消する */
    const key = modelKeyOf(it.model);
    let px = it.x, pz = it.z;
    if (/^ind[A-Z]$/.test(key)) {
      const c = baseCenterOf(it.model);
      if (Math.abs(c.x) > 0.01 || Math.abs(c.z) > 0.01) {
        for (const ch of o.children) { ch.position.x -= c.x; ch.position.z -= c.z; }
        const cs = Math.cos(it.rotY), sn = Math.sin(it.rotY);
        px = it.x + (cs * c.x + sn * c.z) * it.scale;
        pz = it.z + (-sn * c.x + cs * c.z) * it.scale;
      }
    }
    // v33 項目3: 個別配置 (建物等) も地面タイルの上面に揃える
    const ey = it.y + groundYAt(px, pz);
    o.position.set(px, ey, pz);
    o.rotation.y = it.rotY;
    // sy: 縦方向のバリエーション（高層の階層積み増し相当。スカイライン用）
    o.scale.set(it.scale, it.scale * (it.sy || 1), it.scale);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    scene.add(o);
    o.updateMatrixWorld(true);
    const obox = new THREE.Box3().setFromObject(o);
    regEdible(key, it.def.size * it.scale, it.def.kind, {
      type: 'obj', obj: o, pos: new THREE.Vector3(px, ey, pz),
      baseScale: it.scale,
      len: (it.def.len || it.def.size) * it.scale,
      height: Math.max(0.1, obox.max.y - obox.min.y),
      baseQuat: o.quaternion.clone(),
    });
  }
  indivQueue.length = 0;
}

/* ---------- road network & blocks ---------- */
