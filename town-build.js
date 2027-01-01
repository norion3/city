// town-build.js — 町生成 (区画・公園・小物・街灯・スポーン・駐車)
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { TILE, hash2 } from './config.js?v=58';
import { patchGroundMaterial, renderer, scene } from './engine.js?v=58';
import { M, loadModel, place, setLoadProgress } from './loader.js?v=58';
import { defEdibles, flushInstanced, placeI } from './edibles.js?v=58';
import { BLOCKS, DT_CENTER, ROAD_XS, ROAD_ZS, TILE_MAX, TILE_MIN, ZONES, blockOf, isRoadT, prepareRoofVariants, roadDir } from './town-data.js?v=58';
import { initTraffic } from './traffic.js?v=58';

export async function buildCity() {
  const paths = {
    roadStraight: 'assets/roads/road-straight.glb', roadCross: 'assets/roads/road-crossroad.glb',
    roadCrossing: 'assets/roads/road-crossing.glb', tileLow: 'assets/roads/tile-low.glb',
    lightSq: 'assets/roads/light-square.glb', lightCv: 'assets/roads/light-curved.glb',
    traffic: 'assets/roads/traffic-light.glb',
    bA: 'assets/buildings/building-a.glb', bB: 'assets/buildings/building-b.glb',
    bC: 'assets/buildings/building-c.glb', bD: 'assets/buildings/building-d.glb',
    bE: 'assets/buildings/building-e.glb', bF: 'assets/buildings/building-f.glb',
    skyA: 'assets/buildings/building-skyscraper-a.glb', skyC: 'assets/buildings/building-skyscraper-c.glb',
    // v6: 素材パック取り込み (全て CC0、CREDITS.md v6 節参照)
    skyB: 'assets/buildings/building-skyscraper-b.glb', skyD: 'assets/buildings/building-skyscraper-d.glb',
    skyE: 'assets/buildings/building-skyscraper-e.glb',
    bG: 'assets/buildings/building-g.glb', bH: 'assets/buildings/building-h.glb',
    bL: 'assets/buildings/building-l.glb', bM: 'assets/buildings/building-m.glb',
    kcPredio: 'assets/buildings/kc-predio.glb', kcHotel: 'assets/buildings/kc-hotel.glb',
    kcApt: 'assets/buildings/kc-apt.glb', kcMisto: 'assets/buildings/kc-misto.glb',
    rtTower: 'assets/buildings/rt-highrise.glb', rtOffice: 'assets/buildings/rt-office.glb',
    kcShopping: 'assets/town/kc-shopping.glb', // v11: kcMercado はちらつきのため除外 (読込停止)
    kcRest: 'assets/town/kc-restaurante.glb', kcLoja: 'assets/town/kc-loja.glb',
    kcSobrado: 'assets/houses/kc-sobrado.glb', kcTerraco: 'assets/houses/kc-terraco.glb',
    kcGeminadas: 'assets/houses/kc-geminadas.glb',
    // v11: kit-cidade 未使用在庫から住宅 5 種を追加 (全て 1.9 グリッド寸法で
    // 既存 kc 住宅と同クラス。CC0、CREDITS 参照)
    kcCasaMedia: 'assets/houses/kc-casa-media.glb', kcCasaSimplesB: 'assets/houses/kc-casa-simples-b.glb',
    kcCasaSimplesC: 'assets/houses/kc-casa-simples-c.glb', kcCasaSotao: 'assets/houses/kc-casa-sotao.glb',
    // v35 項目1: kcCasaMadeira は庭の丸木 (モデル内包) が実機でちらつくため
    // ユーザー指示で撤去し、読み込みを停止した (モデルファイル自体は
    // リポジトリに残置。kcMercado の読込停止前例と同じ扱い)
    // v5: 未使用在庫から追加した建物バリエーション
    // v11: vinApt1/vinApt2 はちらつきのため除外 (読込停止)
    // v6 キュレーション: aoSky/aoApt/aoHouse/aoTower は質感が街に合わず
    // 配置から外したため読み込み自体も廃止 (ao-tower は ao-sky の複製で
    // 二重取得になっていた分も含め約2.6MB の取得削減)
    // v33 項目4: AgentOnAir シリーズは残り全て (aoGas 含む) を読み込み・
    // 配置・登録から外した (ユーザー指示「このシリーズのオブジェクトは
    // すべて不要」)。モデルファイル自体はリポジトリに残置 (判断事項)
    megaTorre: 'assets/buildings/mega-torre.glb', kcPredioAlto: 'assets/buildings/kc-predio-alto.glb',
    indO: 'assets/industrial/building-o.glb', indP: 'assets/industrial/building-p.glb',
    indS: 'assets/industrial/building-s.glb', indT: 'assets/industrial/building-t.glb',
    indK: 'assets/industrial/building-k.glb', indL: 'assets/industrial/building-l.glb',
    indM: 'assets/industrial/building-m.glb', indN: 'assets/industrial/building-n.glb',
    indQ: 'assets/industrial/building-q.glb', indR: 'assets/industrial/building-r.glb',
    hA: 'assets/houses/building-type-a.glb', hB: 'assets/houses/building-type-b.glb',
    hC: 'assets/houses/building-type-c.glb', hD: 'assets/houses/building-type-d.glb',
    hE: 'assets/houses/building-type-e.glb', hF: 'assets/houses/building-type-f.glb',
    hG: 'assets/houses/building-type-g.glb', hJ: 'assets/houses/building-type-j.glb',
    hK: 'assets/houses/building-type-k.glb', hN: 'assets/houses/building-type-n.glb',
    hR: 'assets/houses/building-type-r.glb', hU: 'assets/houses/building-type-u.glb',
    driveway: 'assets/houses/driveway-short.glb', fence: 'assets/houses/fence-low.glb',
    treeL: 'assets/houses/tree-large.glb', treeS: 'assets/houses/tree-small.glb',
    // v6 追加6: kit-cidade 施設 (CC0)。病院・学校・消防署・警察署・遊園地・映画館
    kcHospital: 'assets/buildings/kc-hospital.glb', kcSchool: 'assets/buildings/kc-school.glb',
    kcFireSt: 'assets/buildings/kc-fire-station.glb', kcPolice: 'assets/buildings/kc-police.glb',
    kcParque: 'assets/buildings/kc-parque.glb', kcCinema: 'assets/buildings/kc-cinema.glb',
    // v7 追加B: 遊園地を一体物から分解した分割モデル (tools/split-parque)。
    // pqBase は地面ベース (静的)、他はアトラクション単位の吸い込み対象
    pqBase: 'assets/buildings/parque-base.glb',
    pqWheel: 'assets/buildings/parque-pqWheel.glb', pqCarousel: 'assets/buildings/parque-pqCarousel.glb',
    pqCoaster: 'assets/buildings/parque-pqCoaster.glb', pqTicket: 'assets/buildings/parque-pqTicket.glb',
    pqStall95: 'assets/buildings/parque-pqStall95.glb', pqStall165: 'assets/buildings/parque-pqStall165.glb',
    pqStall235: 'assets/buildings/parque-pqStall235.glb',
    pqPiece0: 'assets/buildings/parque-pqPiece0.glb', pqPiece1: 'assets/buildings/parque-pqPiece1.glb',
    pqPiece2: 'assets/buildings/parque-pqPiece2.glb', pqPiece3: 'assets/buildings/parque-pqPiece3.glb',
    pqPiece4: 'assets/buildings/parque-pqPiece4.glb', pqPiece5: 'assets/buildings/parque-pqPiece5.glb',
    sedan: 'assets/cars/sedan.glb', taxi: 'assets/cars/taxi.glb', suv: 'assets/cars/suv.glb',
    van: 'assets/cars/van.glb', hatch: 'assets/cars/hatchback-sports.glb',
    police: 'assets/cars/police.glb', delivery: 'assets/cars/delivery.glb',
    treeDef: 'assets/nature/tree_default.glb', treeDet: 'assets/nature/tree_detailed.glb',
    // kayque street props (CC0, metre scale)
    mailbox: 'assets/props/mailbox.glb', parkBench: 'assets/props/park_bench.glb',
    hydrant: 'assets/props/fire_hydrant.glb', phoneBooth: 'assets/props/phone_booth.glb',
    busShelter: 'assets/props/bus_shelter.glb', trashBin: 'assets/props/street_trash_bin.glb',
    wheelBin: 'assets/props/wheeled_trash_container.glb', cone: 'assets/props/traffic_cone.glb',
    coneS: 'assets/props/traffic_cone_small.glb', parkMeter: 'assets/props/parking_meter.glb',
    shopCart: 'assets/props/shopping_cart.glb', bikeRack: 'assets/props/bike_rack.glb',
    bollard: 'assets/props/bollard.glb', stopSign: 'assets/props/octagonal_stop_sign.glb',
    planter: 'assets/props/concrete_planter.glb', potPlant: 'assets/props/potted_plant.glb',
    hedgeLong: 'assets/props/trimmed_hedge.glb', bush: 'assets/props/bush.glb',
    magStand: 'assets/props/magazine_stand.glb', popcorn: 'assets/props/popcorn_cart.glb',
    pole: 'assets/props/telegraph_pole.glb', totem: 'assets/props/information_totem.glb',
    crate: 'assets/props/market_crate_fruit.glb', picket: 'assets/props/white_picket_fence.glb',
    ceramicPot: 'assets/props/ceramic_pot.glb', sapling: 'assets/props/sapling_leafy.glb',
    palm: 'assets/props/palm_tree_small.glb', fern: 'assets/props/fern_large.glb',
    clump: 'assets/props/broadleaf_clump.glb', flowerBush: 'assets/props/flowering_bush.glb',
    warnSign: 'assets/props/warning_sign.glb',
    // park pack (CC0, metre scale)
    swing: 'assets/park/swing-set.glb', swing2: 'assets/park/swing2.glb',
    slide: 'assets/park/slide.glb', seesaw: 'assets/park/seesaw.glb',
    roundabout: 'assets/park/roundabout.glb', monkey: 'assets/park/monkey-bars.glb',
    climb: 'assets/park/climbing-frame.glb', rope: 'assets/park/rope-climber.glb',
    rocker: 'assets/park/spring-rocker.glb', springDuck: 'assets/park/spring-duck.glb',
    sandpit: 'assets/park/sandpit.glb', tower: 'assets/park/play-tower.glb',
    pBench: 'assets/park/bench.glb', picnic: 'assets/park/picnic-table.glb',
    pLamp: 'assets/park/lamp-post.glb', kiosk: 'assets/park/kiosk.glb',
    fountain: 'assets/park/fountain.glb', flowerBed: 'assets/park/flower-bed.glb',
    hedge: 'assets/park/hedge.glb', shrub: 'assets/park/shrub.glb',
    pTreeB: 'assets/park/tree-broad.glb', pTreeC: 'assets/park/tree-conifer.glb',
    pondEdge: 'assets/park/pond-edge.glb', pergola: 'assets/park/pergola.glb',
    notice: 'assets/park/notice-board.glb', pLitter: 'assets/park/litter-bin.glb',
    dogBin: 'assets/park/dog-bin.glb', pBikeRack: 'assets/park/bike-rack.glb',
    pBollard: 'assets/park/bollard.glb', safetyB: 'assets/park/safety-blue.glb',
    safetyM: 'assets/park/safety-multi.glb', pathTile: 'assets/park/path-tile.glb',
    bandstand: 'assets/park/bandstand.glb',
    // kenney industrial + retro (CC0)
    indA: 'assets/industrial/building-a.glb', indB: 'assets/industrial/building-b.glb',
    indC: 'assets/industrial/building-c.glb', indD: 'assets/industrial/building-d.glb',
    indE: 'assets/industrial/building-e.glb', indF: 'assets/industrial/building-f.glb',
    indG: 'assets/industrial/building-g.glb', indH: 'assets/industrial/building-h.glb',
    indI: 'assets/industrial/building-i.glb', indJ: 'assets/industrial/building-j.glb',
    chimM: 'assets/industrial/chimney-medium.glb', chimL: 'assets/industrial/chimney-large.glb',
    tank: 'assets/industrial/detail-tank.glb',
    // v57: 港・倉庫大区画の新規素材 (Kayque kit-predios / kit-cidade、CC0。
    // CREDITS.md v57 節参照)。kpCrane は GLB ではなく buildCraneModel で
    // 手続き生成して M へ登録する (コンテナヤードのガントリークレーン)
    kpArmazem: 'assets/buildings/kp-armazem.glb', kpGalpaoL: 'assets/buildings/kp-galpao-l.glb',
    kpGalpaoC: 'assets/buildings/kp-galpao-c.glb', kpSilo: 'assets/buildings/kp-silo.glb',
    kcGalpao: 'assets/buildings/kc-galpao.glb', kcGalpaoChapa: 'assets/buildings/kc-galpao-chapa.glb',
    kpContA: 'assets/props/kp-cont-a.glb', kpContB: 'assets/props/kp-cont-b.glb',
    kpContC: 'assets/props/kp-cont-c.glb', kpTanqueG: 'assets/props/kp-tanque-g.glb',
    dumpC: 'assets/retro/detail-dumpster-closed.glb', dumpO: 'assets/retro/detail-dumpster-open.glb',
    truckCargo: 'assets/retro/truck-grey-cargo.glb', truckGreen: 'assets/retro/truck-green.glb',
    rBench: 'assets/retro/detail-bench.glb', rTree: 'assets/retro/tree-park-large.glb',
    // vinish (CC BY 4.0, metre scale)
    vending: 'assets/vinish/vending-machine.glb', vLitter: 'assets/vinish/litter-bin.glb',
    vDumpster: 'assets/vinish/dumpster.glb', wheelie: 'assets/vinish/wheelie-bin.glb',
    vParkMeter: 'assets/vinish/parking-meter.glb', foodCart: 'assets/vinish/food-cart.glb',
    vBollard: 'assets/vinish/street-bollard.glb', scooter: 'assets/vinish/kick-scooter.glb',
    // left it running rainy town (CC0, metre scale)
    cafe: 'assets/town/cafe.glb', bookshop: 'assets/town/bookshop.glb',
    townhouse: 'assets/town/townhouse.glb', cafeTables: 'assets/town/cafe-tables.glb',
    noodleCart: 'assets/town/noodle-cart.glb', cat: 'assets/town/cat.glb',
    moped: 'assets/town/moped.glb', bicycle: 'assets/town/bicycle.glb',
    streetTree: 'assets/town/street-tree.glb', postBox: 'assets/town/post-box.glb',
    newsStand: 'assets/town/news-stand.glb',
    // v18: 素材ミックス (KayKit / Seahill / haruka、全て CC0)
    kkA: 'assets/buildings/kk-building-a-withoutbase.glb', kkB: 'assets/buildings/kk-building-b-withoutbase.glb',
    kkC: 'assets/buildings/kk-building-c-withoutbase.glb', kkD: 'assets/buildings/kk-building-d-withoutbase.glb',
    kkE: 'assets/buildings/kk-building-e-withoutbase.glb', kkF: 'assets/buildings/kk-building-f-withoutbase.glb',
    kkG: 'assets/buildings/kk-building-g-withoutbase.glb', kkH: 'assets/buildings/kk-building-h-withoutbase.glb',
    kkAw: 'assets/buildings/kk-building-a.glb', kkBw: 'assets/buildings/kk-building-b.glb',
    kkCw: 'assets/buildings/kk-building-c.glb', kkDw: 'assets/buildings/kk-building-d.glb',
    kkEw: 'assets/buildings/kk-building-e.glb', kkFw: 'assets/buildings/kk-building-f.glb',
    kkGw: 'assets/buildings/kk-building-g.glb', kkHw: 'assets/buildings/kk-building-h.glb',
    kkSedan: 'assets/cars/kk-car-sedan.glb', kkTaxi: 'assets/cars/kk-car-taxi.glb',
    kkPolice: 'assets/cars/kk-car-police.glb', kkWagon: 'assets/cars/kk-car-stationwagon.glb',
    kkHatch: 'assets/cars/kk-car-hatchback.glb',
    // v40: 緊急車両 (kit-cidade 車両モデル、CC0)。救急車・消防車を交通へ追加
    kcAmbulance: 'assets/cars/kc-ambulance.glb', kcFireTruck: 'assets/cars/kc-firetruck.glb',
    kkLight: 'assets/props/kk-streetlight.glb', kkHydrant: 'assets/props/kk-firehydrant.glb',
    kkDumpster: 'assets/props/kk-dumpster.glb', kkBench: 'assets/props/kk-bench.glb',
    kkBush: 'assets/props/kk-bush.glb', kkBoxA: 'assets/props/kk-box-a.glb',
    kkBoxB: 'assets/props/kk-box-b.glb', kkTrashA: 'assets/props/kk-trash-a.glb',
    kkTrashB: 'assets/props/kk-trash-b.glb',
    shHouse3: 'assets/buildings/sh-house_age3.glb', shHouse4: 'assets/buildings/sh-house_age4.glb',
    shHouse5: 'assets/buildings/sh-house_age5.glb', shMarket: 'assets/buildings/sh-market_age4.glb',
    shTemple: 'assets/buildings/sh-temple_age4.glb', shCenter: 'assets/buildings/sh-town_center_age5.glb',
    shWatch: 'assets/buildings/sh-watch_tower_age4.glb', shWall: 'assets/buildings/sh-wall_age4.glb',
    shWallGate: 'assets/buildings/sh-wall_gate_age4.glb', shWallPost: 'assets/buildings/sh-wall_post_age4.glb',
    hjHouseS: 'assets/houses/hj-house-small.glb', hjHouseT: 'assets/houses/hj-house-trad.glb',
  };
  const entries = Object.entries(paths);
  // v4.2: 1モデルの読み込み失敗で全体が黒画面にならないよう、失敗したモデルは
  // 空オブジェクトにフォールバックして起動を継続する（監査 M1 の部分的対策）
  let modelsDone = 0; // v13: ロード進捗 (モデル読み込み = 全体の 78%)
  const loaded = await Promise.all(entries.map(([, p]) =>
    loadModel(p).catch(err => { console.error('model load failed:', p, err); return new THREE.Group(); })
      .then(m => { modelsDone++; setLoadProgress(0.78 * modelsDone / entries.length); return m; })));
  entries.forEach(([k], i) => { M[k] = loaded[i]; });
  // v15 (項目4): 実機で自転車がピカピカとちらついた。原因は形状でなく
  // テクスチャサンプラ: パレット (64x64) が mag=NEAREST /
  // min=NEAREST_MIPMAP_NEAREST で、細い部品の縮小表示でテクセルが
  // 点滅する。同パック・同一パレット・同一サンプラの moped も同じ
  // 特徴のため、対象キーのみフィルタを線形+異方性へ切り替える
  // (形状・色・配置は不変。面の大きい家・人は NEAREST のままで
  //  実害がなく、パレット境界のにじみを避けるため一括変更しない)
  // v15.1 (項目6): 判断基準を「面の大きさ」から「画面上の部品の細さ」
  // へ改めて同系統 (NEAREST サンプラ) を再点検し、小さい/細い部品を
  // 持つモデルへ対象を広げた: 静止猫 (小さい)、街路樹・庭木 (細い幹と
  // 枝)、柵 (細い板)、カフェテーブル (細い脚と傘)、ポスト (小型)、
  // 屋台 (細いフレーム)。歩行者 (細い手足) と動物はロード経路が別の
  // ため、そちらは buildWalkers/buildAnimals 側で同じ切替を行う。
  // 家・建物など面の大きい建築は従来どおり対象外 (にじみ回避)
  {
    const SMOOTH_TEX_KEYS = new Set(['bicycle', 'moped', 'cat', 'streetTree', 'treeL', 'treeS', 'fence', 'cafeTables', 'postBox', 'noodleCart']);
    // v25: パレット樹木3種 (treeS/treeL/streetTree) は、パレット
    // テクスチャ + ミップマップ線形補間で隣の色セル同士が平均化され、
    // 樹冠の小さい面で色が明滅する (実機FB)。この3種だけ minFilter を
    // Linear (ミップ無効) にして色のにじみ自体を断つ。magFilter の
    // 線形化は残すため、拡大時のテクセル点滅は戻らない
    const NO_MIP_TEX_KEYS = new Set(['treeS', 'treeL', 'streetTree']);
    const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
    for (const k of SMOOTH_TEX_KEYS) {
      if (!M[k]) continue;
      const seen = new Set();
      M[k].traverse(n => {
        if (!n.isMesh) return;
        (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => {
          if (m && m.map && !seen.has(m.map)) {
            seen.add(m.map);
            m.map.magFilter = THREE.LinearFilter;
            m.map.minFilter = NO_MIP_TEX_KEYS.has(k) ? THREE.LinearFilter : THREE.LinearMipmapLinearFilter;
            m.map.anisotropy = maxAniso;
            m.map.needsUpdate = true;
          }
        });
      });
    }
  }
  prepareRoofVariants(); // v11: 住宅の屋根色バリエーション (配置前に準備)

  // v33 項目4: AgentOnAir 車両の接地リフト表 (amb/fireTruck/bus/
  // schoolBus/garbage/iceCream の trafficScale 設定) は、シリーズ
  // 全削除に伴いブロックごと廃止した

  // v40: 交通まわりの車種別設定 (traffic.js が userData を参照する)。
  // - delivery は従来 traffic.js 内の位置依存 (carModels[6]) で 1.3 に
  //   していたものを、ここへ移して位置依存を解消した
  // - kit-cidade の救急車・消防車はキットスケールのため trafficScale
  //   4.0 で Kenney 車と実寸を揃える (救急車 4.52m / 消防車 6.32m)
  // - 緊急車両 (パトカー・救急車・消防車) には emergency を立て、
  //   traffic.js 側で巡航速度を 1.5 倍にする (ユーザー指示)
  if (M.delivery) M.delivery.userData.trafficScale = 1.3;
  if (M.police) M.police.userData.emergency = true;
  if (M.kcAmbulance) { M.kcAmbulance.userData.trafficScale = 4.0; M.kcAmbulance.userData.emergency = true; }
  if (M.kcFireTruck) { M.kcFireTruck.userData.trafficScale = 4.0; M.kcFireTruck.userData.emergency = true; }
  // v40: kit-cidade 車両は前方 -Z (Kenney 車は +Z) で、そのままでは
  // 後ろ向きに走るため、子要素を 180° 回して前方を +Z に揃える
  // (単一メッシュ・原点接地済みのため回転以外の補正は不要。目視確認済み)
  for (const k of ['kcAmbulance', 'kcFireTruck']) {
    if (M[k]) for (const ch of M[k].children) ch.rotation.y = Math.PI;
  }

  // v18: 新規素材 (KayKit/Seahill/haruka) は原点の高さがモデルごとに
  // ずれている (withoutBase 建物は +0.1 浮き、kk 車は -0.061 沈み、
  // Seahill の家/塔は -0.23/-0.24 沈み)。子要素をずらして接地させる
  // (配置側は無改修)
  {
    const groundKeys = ['kkA', 'kkB', 'kkC', 'kkD', 'kkE', 'kkF', 'kkG', 'kkH',
      'kkAw', 'kkBw', 'kkCw', 'kkDw', 'kkEw', 'kkFw', 'kkGw', 'kkHw', 'kkTower',
      'kkSedan', 'kkTaxi', 'kkPolice', 'kkWagon', 'kkHatch',
      'kkLight', 'kkHydrant', 'kkDumpster', 'kkBench', 'kkBush', 'kkBoxA', 'kkBoxB', 'kkTrashA', 'kkTrashB',
      'shHouse3', 'shHouse4', 'shHouse5', 'shMarket', 'shTemple', 'shCenter', 'shWatch',
      'shWall', 'shWallGate', 'shWallPost', 'hjHouseS', 'hjHouseT',
      // v25: 自転車・原付はモデルの原点が車輪下端より上にある
      // (bicycle min.y=-0.024 / moped min.y=-0.033) ため常時めり込んで
      // いた。同じ接地補正の対象に加える
      'bicycle', 'moped'];
    for (const k of groundKeys) {
      const t = M[k];
      if (!t) continue;
      t.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(t);
      if (isFinite(bb.min.y) && Math.abs(bb.min.y) > 0.001)
        for (const ch of t.children) ch.position.y -= bb.min.y;
    }
  }

  // v6: 地面タイル (道路・歩道) のマテリアルに穴の開口カットを注入する
  {
    const groundMats = new Set();
    for (const key of ['roadStraight', 'roadCross', 'roadCrossing', 'tileLow',
      // v15.1 (項目8): 敷石タイル・遊具下マットは吸い込み対象になった
      // ため地面カットから外した (沈降中に切り抜きで消えないように)。
      // 穴が公園でも開口が切れるのは土台の地面 (tileLow) 側で担保する
      // v7: 遊園地プラットフォーム (盛り土状の地面) にも開口を切る
      'pqBase']) {
      M[key].traverse(n => {
        if (n.isMesh) (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => groundMats.add(m));
      });
    }
    groundMats.forEach(patchGroundMaterial);
  }

  M.kpCrane = buildCraneModel(); // v57: ガントリークレーンは GLB でなく手続き生成 (defEdibles の前に M へ登録)
  defEdibles(M);
  buildTiles();
  buildBlocks();
  buildMarketStreet(); // v44: 商店街・市場大区画 (内側十字路の歩行者専用ストリート)
  buildBigPark(); // v45: 大公園大区画 (南西の住宅 2x2 ブロック + 内側十字路を閉じた一続きの敷地)
  buildSchool(); // v46: 学校大区画 (北西の住宅 2x2 ブロック + 内側十字路を閉じた一続きの敷地)
  buildStationRotary(); // v50: 駅前ロータリー大区画 (中央南の商業 2x2 ブロック + 内側十字路を円形広場へ)
  buildPort(); // v57: 港・倉庫大区画 (南東端の工業 2x2 ブロック + 内側十字路を閉じた一続きのヤード)
  for (const [pbc, pbr] of PARK_BLOCKS) buildPark(pbc, pbr);
  buildWater();
  buildStreetProps();
  buildLights();
  buildParked();
  buildSpawnSupport();
  buildStartSupport58(); // v58: スタートA・Bの薄さ均等化
  flushInstanced();
  // v33 項目4: 交通は Kenney 車両 7 種のみ (台数は initTraffic 側で
  // 30 台を維持)。AgentOnAir の働く車 (救急車・消防車・スクールバス・
  // アイスクリーム車) はシリーズ全削除に伴い除外した
  // v40: 緊急車両として kit-cidade の救急車・消防車を追加し、パトカーと
  // 合わせて 15 スロット中 3 スロット (30 台中 各2台・計6台) に抑える。
  // 通常車は各種 4 台 (従来: sedan/taxi 5 台・他 4 台) で総数 30 台は不変
  initTraffic([M.sedan, M.taxi, M.suv, M.van, M.hatch, M.delivery,
    M.sedan, M.taxi, M.suv, M.van, M.hatch, M.delivery,
    M.police, M.kcAmbulance, M.kcFireTruck]);
}

/* ----- road + pavement tiles ----- */
/* v44: 商店街・市場大区画 (東の S/M 2x2 ブロック) の内側十字路は
 * 歩行者専用ストリート。対象タイルは縦アーム (tx=10, tz=-5..1) と
 * 横アーム (tz=-2, tx=7..13) で、交点タイル (10,-2) を含む。
 * 地面は舗装タイル (tileLow) に差し替え、設えは buildMarketStreet が
 * 一括で行う。車両経路の閉鎖は traffic.js の segClosed 側 */
/* ----- v45: 大公園大区画 (南西の住宅 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第2か所。対象は住宅ブロック (bc1-2 / br8-9)
 * と、その内側十字路 (縦 x=-112 / 横 z=112、中心交点 (-112,112))。
 * 内側の道路は閉じて一続きの敷地にする (設えは buildBigPark)。
 * 地面は既存の公園と同じく芝生 (ベース地面) を見せ、地面高さの
 * 公園登録は hole.js の parkAreas へ BIG_PARK_AREA で渡す。
 * 車両経路の閉鎖は traffic.js の segClosed 側 (中心ノード (1,8)) */
export const BIG_PARK_BLOCKS = [[1, 8], [2, 8], [1, 9], [2, 9]];
export const isBigParkBlock = (bc, br) => BIG_PARK_BLOCKS.some(([a, b]) => a === bc && b === br);
// 敷地の地面高さ登録 (hole.js の parkAreas がブロック矩形と同じ流儀で使う)
// v48: 登録も見える地面の四角の中心 (-112,112) を中心に置く (大きさは不変)
export const BIG_PARK_AREA = { x0: -145, x1: -79, z0: 79, z1: 145 };
// 内側十字路のタイル (縦アーム tx=-14 / 横アーム tz=14、交点タイル含む)
export const isBigParkRoadTile = (tx, tz) =>
  (tx === -14 && tz >= 11 && tz <= 17) || (tz === 14 && tx >= -17 && tx <= -11);
export const isPedStreetTile = (tx, tz) =>
  (tx === 10 && tz >= -5 && tz <= 1) || (tz === -2 && tx >= 7 && tx <= 13);
/* ----- v46: 学校大区画 (北西の住宅 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第3か所。対象は住宅ブロック (bc1-2 / br1-2)
 * と、その内側十字路 (縦 x=-112 / 横 z=-112、中心交点 (-112,-112))。
 * 中心交点は将来のマルチ想定スタート A (-112,-112) そのもので、
 * 通学路の人を置いてスタート A の人の薄さを補う。
 * 内側の道路は閉じて一続きの敷地にする (設えは buildSchool)。
 * 地面は校舎・体育館の足元まで舗装タイル (tileLow) のまま 0.16 に
 * 統一し、校庭だけ土色プレートを重ねる (hole.js の登録は不要)。
 * 車両経路の閉鎖は traffic.js の segClosed 側 (中心ノード (1,1)) */
export const SCHOOL_BLOCKS = [[1, 1], [2, 1], [1, 2], [2, 2]];
export const isSchoolBlock = (bc, br) => SCHOOL_BLOCKS.some(([a, b]) => a === bc && b === br);
// 内側十字路のタイル (縦アーム tx=-14 / 横アーム tz=-14、交点タイル含む)
export const isSchoolRoadTile = (tx, tz) =>
  (tx === -14 && tz >= -17 && tz <= -11) || (tz === -14 && tx >= -17 && tx <= -11);
/* ----- v50: 駅前ロータリー大区画 (中央南の商業 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第4か所。対象は商業ブロック (bc4-5 / br5-6、
 * ゾーン C,C / C,S = 商業×3・商店×1) と、その内側十字路 (縦 x=-16 /
 * 横 z=16、中心交点 (-16,16))。敷地の見える範囲はタイル端で測って
 * x [-44,12] / z [-12,44] の 56x56m で、中心は交点 (-16,16) と一致する
 * (v48 の教訓: 中心はタイル中心ではなく実スパンから取る)。
 * 内側の交差点を円形広場 (ロータリー) に置き換え、北辺に駅舎を置く
 * (設えは buildStationRotary)。地面は舗装タイル (tileLow) に差し替え、
 * 地面高さ 0.16 は不変 (hole.js の登録は不要。学校と同じ流儀)。
 * 車両経路の閉鎖は traffic.js の segClosed 側 (中心ノード (4,5)) */
export const STATION_BLOCKS = [[4, 5], [5, 5], [4, 6], [5, 6]];
export const isStationBlock = (bc, br) => STATION_BLOCKS.some(([a, b]) => a === bc && b === br);
// 内側十字路のタイル (縦アーム tx=-2 / 横アーム tz=2、交点タイル含む)
export const isStationRoadTile = (tx, tz) =>
  (tx === -2 && tz >= -1 && tz <= 5) || (tz === 2 && tx >= -5 && tx <= 1);
/* ----- v57: 港・倉庫大区画 (南東端の工業 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第5か所 (最後)。対象は工業ブロック
 * (bc9-10 / br9-10、ゾーン I x4) と、その内側十字路 (縦 x=144 /
 * 横 z=144、中心交点 (144,144))。敷地の実スパンはタイル端で測って
 * x [116,172] / z [116,172] の 56x56m で、中心は交点 (144,144) と
 * 一致する (v48 の教訓: 中心はタイル中心ではなく実スパンから取る。
 * 東辺・南辺はマップ端で、地面タイルの先は水枠と海面になる)。
 * 内側十字路は閉じて一続きの港湾ヤードにし、倉庫・コンテナヤード・
 * クレーン・タンク群を置く (設えは buildPort)。地面は舗装タイル
 * (tileLow) に差し替え、地面高さ 0.16 は不変 (学校・駅前と同じ流儀)。
 * スタート F (112,112) は敷地の北西角の交点で、敷地の北西側が
 * F の序盤の食い扶持になる。車両経路の閉鎖は traffic.js の
 * segClosed 側 (中心ノード (9,9)。角ノードのため閉鎖は2方向のみ) */
export const PORT_BLOCKS = [[9, 9], [10, 9], [9, 10], [10, 10]];
export const isPortBlock = (bc, br) => PORT_BLOCKS.some(([a, b]) => a === bc && b === br);
// 内側十字路のタイル (縦アーム tx=18 / 横アーム tz=18、交点タイル含む)
export const isPortRoadTile = (tx, tz) =>
  (tx === 18 && tz >= 15 && tz <= 21) || (tz === 18 && tx >= 15 && tx <= 21);
export function buildTiles() {
  for (let tx = TILE_MIN; tx <= TILE_MAX; tx++) for (let tz = TILE_MIN; tz <= TILE_MAX; tz++) {
    const x = tx * TILE, z = tz * TILE;
    const vRoad = isRoadT(tx), hRoad = isRoadT(tz);
    const [bc, br] = blockOf(tx, tz);
    const zone = (!vRoad && !hRoad && bc >= 0 && br >= 0) ? ZONES[br][bc] : null;
    if (isBigParkRoadTile(tx, tz)) { /* v45: 大公園の内側十字路は閉鎖し、芝生のまま残す (園路は buildBigPark が敷く) */ }
    else if (isStationRoadTile(tx, tz)) placeI(M.tileLow, x, z, 0, TILE, { cast: false }); // v50: 駅前ロータリーの内側十字路は閉鎖し、広場の舗装に差し替える (地面高さ 0.16 は不変)
    else if (isSchoolRoadTile(tx, tz)) placeI(M.tileLow, x, z, 0, TILE, { cast: false }); // v46: 学校の内側十字路は閉鎖し、敷地の舗装に差し替える (商店街と同じ流儀。地面高さ 0.16 は不変)
    else if (isPortRoadTile(tx, tz)) placeI(M.tileLow, x, z, 0, TILE, { cast: false }); // v57: 港の内側十字路は閉鎖し、ヤードの舗装に差し替える (地面高さ 0.16 は不変)
    else if (isPedStreetTile(tx, tz)) placeI(M.tileLow, x, z, 0, TILE, { cast: false }); // v44: 歩行者専用ストリートの舗装
    else if (vRoad && hRoad) placeI(M.roadCross, x, z, 0, TILE, { cast: false });
    else if (vRoad) {
      const nearCross = isRoadT(tz - 1) || isRoadT(tz + 1);
      placeI(nearCross ? M.roadCrossing : M.roadStraight, x, z, Math.PI / 2, TILE, { cast: false });
    } else if (hRoad) {
      const nearCross = isRoadT(tx - 1) || isRoadT(tx + 1);
      placeI(nearCross ? M.roadCrossing : M.roadStraight, x, z, 0, TILE, { cast: false });
    } else if (zone !== 'P' && zone !== 'H' && zone !== 'J' && zone !== 'K' && !isBigParkBlock(bc, br)) {
      // v18: H (歴史地区) / J (和風区画) / K (駐車場) は専用の地面プレートを
      // buildDistrict 側で敷くため tileLow を置かない
      // v45: 大公園の敷地ブロックも芝生 (ベース地面) を見せるため置かない
      placeI(M.tileLow, x, z, 0, TILE, { cast: false });
    }
  }
}

/* ----- block interiors by zone ----- */
export const commercialPool = [
  ['skyC', 8], ['bF', 8], ['bA', 8], ['bB', 8], ['bD', 8], ['skyA', 8], ['bC', 8], ['bE', 8],
  ['bA', 8], ['bF', 8], ['bB', 8], ['bD', 8],
  ['cafe', 1.3], ['bookshop', 1.35], ['townhouse', 1.25],
  // v6: Kenney commercial 追加棟 + kit-cidade 中層 + retro オフィス
  ['bG', 8], ['bH', 8], ['bL', 8], ['kcMisto', 4.6], ['rtOffice', 0.5], // v16: kc 系は実測 1.9 グリッド寸法に対し scale 8 では幅 15.2m になり 8m ピッチで重なっていた (監査 T-中1)。kc は 4.6、rtOffice は 0.5 へ
  // v18: KayKit 建物 (withoutBase)。A〜D は scale 5 で幅 6.0〜8.0m・高さ
  // 7.8〜11.3m、E〜H は scale 4.5 で幅 9.0m・高さ 10.1〜13.3m の中層帯
  ['kkA', 5], ['kkB', 5], ['kkC', 5], ['kkD', 5],
  ['kkE', 4.5], ['kkF', 4.5], ['kkG', 4.5], ['kkH', 4.5],
];
// v6: [key, scale] 形式に統一。kit-cidade の家は実測 1.9 グリッド寸法なので
// scale 3.4 で従来の家 (scale 6.2、実効 ~6.5m) と同等の大きさにする
export const housePool = [
  ['hA', 6.2], ['hB', 6.2], ['hC', 6.2], ['hD', 6.2], ['hE', 6.2], ['hF', 6.2],
  ['hG', 6.2], ['hJ', 6.2], ['hK', 6.2], ['hN', 6.2], ['hR', 6.2], ['hU', 6.2],
  ['hC', 6.2], ['hK', 6.2],
  ['kcSobrado', 3.4], ['kcTerraco', 3.4], ['kcGeminadas', 3.4],
  // v11: 住宅バリエーション追加 (kit-cidade casa 系 5 種)
  ['kcCasaMedia', 3.4], ['kcCasaSimplesB', 3.4], ['kcCasaSimplesC', 3.4],
  ['kcCasaSotao', 3.4], ['kcCasaMadeira', 3.4], // v35 項目1: kcCasaMadeira は撤去済み (配置側で skip する。プール長を変えると pickFrom のハッシュ列がずれて町全体の家が入れ替わるため、エントリ自体は残置)
];
// v5: ダウンタウン用タワープール (中心ほど高い)。新規取得タワーはここへ追加する
export const towerPool = [
  // v11: vinApt1/2 は実機で壁面がちらつくため除外。同じ高さ帯の kit-cidade 棟に
  // 置換 (第3要素 = sy 固定値。kcHotel 27.8×0.85≒23.6m / kcApt 22.7×0.9≒20.4m)
  ['skyA', 8], ['skyC', 8], ['skyE', 8], ['kcHotel', 4.4, 1.55], ['skyA', 8], ['skyC', 8],
  ['skyB', 8], ['kcApt', 4.4, 1.63], ['kcApt', 4.4], ['bF', 8], ['bB', 8], ['bM', 8],
  ['kcPredioAlto', 4.4], ['kcPredioAlto', 4.4], // v16: 新規タワー (predio_alto)
  // v6: 高層バリエーション追加 (Kenney skyscraper-b/d/e、kit-cidade 高層3種、
  // Kenney building-m (細高)、retro-town ハイライズ (実寸 33m を 0.55 倍で配置))
  ['skyB', 8], ['skyD', 8], ['skyE', 8], ['kcPredio', 4.4], ['kcHotel', 4.4],
  ['kcApt', 4.4], ['bM', 8], ['rtTower', 0.55], // v16: kc 系 scale 8→4.4 (重なり対策。syFix は高さ維持のため再計算済み)
];
// v5: ショッピング用プール (店舗棟。新規の商店/スーパーはここへ追加する)
export const shopPool = [
  ['cafe', 1.3], ['bookshop', 1.35], ['townhouse', 1.25],
  ['bookshop', 1.35], ['bC', 8], ['bE', 8], ['townhouse', 1.25],
  // v6: kit-cidade のスーパー (mercado) をアンカーとして重み付け追加。
  // shopping は実測 3.9 グリッド寸法なので scale 4 で ~15.6m 幅のモール棟にする
  // v11: kcMercado は実機で壁面がちらつくため除外し、同クラス (幅15.6m・
  // building 種) の kcShopping に置換
  ['kcShopping', 3.4], ['kcShopping', 3.4], ['kcShopping', 3.4], ['kcRest', 4.4], ['kcLoja', 4.4], // v16: 重なり対策
  // v18: KayKit 建物 (土台付き) を scale 3.5 で 7x7m の店舗棟として追加
  ['kkAw', 3.5], ['kkCw', 3.5], ['kkEw', 3.5], ['kkGw', 3.5],
];
export const indPool = ['indA', 'indB', 'indC', 'indD', 'indE', 'indF', 'indG', 'indH', 'indI', 'indJ',
  'indK', 'indL', 'indM', 'indN', 'indQ', 'indR', 'indO', 'indP', 'indS', 'indT'];
export let poolIdx = 0;
export const pickFrom = (pool, a, b) => pool[Math.floor(hash2(a * 1.7 + poolIdx++ * 0.13, b * 2.3) * pool.length) % pool.length];

/* ----- v18: 特別区画 (歴史地区 H / 和風区画 J / 駐車場 K) と水辺 ----- */
// 区画ごとの地面プレート (色で区画の性格を分ける。開口カット対象に
// して穴が区画内でも開くようにする)
export function districtGround(cx, cz, mat) {
  const g = new THREE.Mesh(new THREE.PlaneGeometry(24.6, 24.6), patchGroundMaterial(mat));
  g.rotation.x = -Math.PI / 2;
  g.position.set(cx, 0.03, cz);
  g.receiveShadow = true;
  scene.add(g);
}
export function buildDistrict(zone, cx, cz) {
  const P = (model, u, v, rotY = 0, scale = 1, opts = {}) => placeI(model, cx + u, cz + v, rotY, scale, opts);
  if (zone === 'H') {
    // 歴史地区 (Seahill european、倍率2): 町の中心棟 + 家4棟 + 寺院と
    // 見張り塔、南辺は城壁と門で縁取る
    districtGround(cx, cz, new THREE.MeshLambertMaterial({ color: 0x9a8a72 }));
    P(M.shCenter, 0, 0, 0, 1.7);
    P(M.shHouse3, -8.2, -8.2, 0.6, 2); P(M.shHouse4, 8.2, -8.2, -0.6, 2);
    P(M.shHouse5, -8.2, 8.2, 2.5, 2); P(M.shMarket, 8.2, 8.2, -2.5, 2);
    P(M.shTemple, -8.2, 0, Math.PI / 2, 2);
    P(M.shWatch, 8.2, 0, 0, 2);
    P(M.shWallGate, 0, 11.2, 0, 0.8);
    P(M.shWall, -4.6, 11.2, 0, 0.8); P(M.shWall, 4.6, 11.2, 0, 0.8);
    P(M.shWallPost, -8.6, 11.2, 0, 0.8); P(M.shWallPost, 8.6, 11.2, 0, 0.8);
    P(M.kkBush, -3.4, -5.6, 0.4, 3.5, { cast: false }); P(M.kkBush, 3.6, 5.4, 2.2, 3.5, { cast: false });
  } else if (zone === 'J') {
    // 和風区画 (haruka の家2棟、間引き済み): 間隔を広く取り、庭の
    // 小物で余白を作る
    districtGround(cx, cz, new THREE.MeshLambertMaterial({ color: 0x87917a }));
    P(M.hjHouseS, -6, 5.5, 0.25, 1);
    P(M.hjHouseT, 5.4, -5.2, Math.PI / 2 + 0.1, 1);
    P(M.kkBush, 0, 9.2, 0.4, 3.5, { cast: false }); P(M.kkBush, -10.2, -7.6, 2.2, 3.5, { cast: false });
    P(M.kkBoxA, 10.6, 9.6, 0.3, 5, { cast: false });
    P(M.streetTree, -10.6, -10.2, 0.8, 1, { cast: false });
    P(M.kkLight, 0, -11, 0, 5, { cast: false });
  } else if (zone === 'K') {
    // 駐車場ブロック: 白線入りのアスファルト + 整列した駐車車両
    const cv = document.createElement('canvas'); cv.width = cv.height = 512;
    const g2 = cv.getContext('2d');
    g2.fillStyle = '#43464c'; g2.fillRect(0, 0, 512, 512);
    g2.strokeStyle = 'rgba(240,240,235,0.85)'; g2.lineWidth = 5;
    for (const rowY of [70, 442]) { // 南北2列の区画線
      g2.beginPath(); g2.moveTo(26, rowY); g2.lineTo(486, rowY); g2.stroke();
      for (let sx = 26; sx <= 486; sx += 46) { g2.beginPath(); g2.moveTo(sx, rowY); g2.lineTo(sx, rowY + (rowY < 256 ? 62 : -62)); g2.stroke(); }
    }
    const tex = new THREE.CanvasTexture(cv);
    tex.colorSpace = THREE.SRGBColorSpace;
    districtGround(cx, cz, new THREE.MeshLambertMaterial({ map: tex }));
    const cars = [[M.kkSedan, 4.9], [M.sedan, 1.45], [M.kkTaxi, 4.9], [M.suv, 1.45], [M.kkHatch, 4.9],
      [M.van, 1.45], [M.kkWagon, 4.9], [M.delivery, 1.45], [M.kkPolice, 4.9], [M.hatch, 1.45]];
    cars.forEach(([m, s], i) => {
      const row = i < 5 ? -5 : 5, k = i % 5;
      P(m, -9 + k * 4.5, row, row < 0 ? Math.PI / 2 : -Math.PI / 2, s, { cast: true });
    });
    for (const [u, v] of [[-10.5, -10.5], [10.5, -10.5], [-10.5, 10.5], [10.5, 10.5]])
      P(M.kkLight, u, v, 0, 5, { cast: false });
    for (const u of [-9, -3, 3, 9]) P(M.bollard, u, 11.4, 0, 1, { cast: false });
    P(M.kkDumpster, -10.6, -10.4, 0.4, 3.5, { cast: false });
  }
}
// マップ端の水辺 (装飾のみ。吸い込み対象にはしない。穴は中心クランプ
// ±170 のため水の上には出ない)
export function buildWater() {
  const mat = new THREE.MeshLambertMaterial({ color: 0x3f74a8 });
  const mk = (w, d, x, z) => {
    const m = new THREE.Mesh(new THREE.PlaneGeometry(w, d), mat);
    m.rotation.x = -Math.PI / 2;
    m.position.set(x, 0.10, z);
    scene.add(m);
  };
  mk(408, 28, 0, -186); mk(408, 28, 0, 186);
  mk(28, 352, -186, 0); mk(28, 352, 186, 0);
  /* v34 項目6: 遠景の海面。実機FB (2026-12-29): 町の端では画面の
   * 半分近くがマップ外の単色 (void) になった。水枠は ±200 まで
   * しかなく、その先は背景テクスチャの単色だったため、町全体の
   * 下に霧の彼方 (720m) を覆う大きな水面を 1 枚敷く。y=0 は区画
   * 地面 (0.03) や地面タイル (上面 0.16) より下にある。ただし
   * v36 実機FB: 地面に開口が切れる以上、その下の海面は開口から
   * 見えて穴の中心が青くなった。池 (v6) と同じく開口カットの
   * 対象にする (穴は中心クランプ ±170 のため、切り抜きが町外の
   * 海面に及ぶことはない) */
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(1250, 1250),
    patchGroundMaterial(new THREE.MeshLambertMaterial({ color: 0x3f74a8 })));
  sea.rotation.x = -Math.PI / 2;
  sea.position.set(0, 0, 0);
  scene.add(sea);
}

export function buildBlocks() {
  for (let br = 0; br < ZONES.length; br++) for (let bc = 0; bc < ZONES.length; bc++) {
    const zone = ZONES[br][bc];
    if (zone === 'P') continue;
    const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
    if (isStationBlock(bc, br)) {
      // v50: 駅前ロータリーの敷地。建物は建てないが、後続区画の抽選列
      // (poolIdx) がずれないよう、C は h>=0.14 のタイルでのみ
      // commercialPool を、S は h>=0.10 のタイルでのみ shopPool の
      // pickFrom を、通常枝と全く同じ順序・回数で消費する (結果は捨てる。
      // この4ブロックの中心タイルに施設アンカーは無いので、アンカー枝の
      // continue で消費が消えるタイルも無い)
      for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
        const h = hash2(tx * 3.1, tz * 4.7);
        if (zone === 'C') { if (h >= 0.14) pickFrom(commercialPool, tx, tz); }
        else if (zone === 'S') { if (h >= 0.10) pickFrom(shopPool, tx, tz); }
      }
      continue;
    }
    if (isSchoolBlock(bc, br)) {
      // v46: 学校の敷地。住宅は建てないが、大公園と同じく後続区画の
      // 抽選列 (poolIdx) がずれないよう、住宅ブロックだった場合と
      // 全く同じ順序・回数で pickFrom の呼び出しだけ消費する
      for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
        const frontage = isRoadT(tx - 1) || isRoadT(tx + 1) || isRoadT(tz - 1) || isRoadT(tz + 1) ||
          tx === TILE_MIN || tx === TILE_MAX || tz === TILE_MIN || tz === TILE_MAX;
        if (frontage) pickFrom(housePool, tx, tz);
      }
      continue;
    }
    if (isBigParkBlock(bc, br)) {
      // v45: 大公園の敷地。住宅は建てないが、後続区画の抽選列
      // (poolIdx) がずれて町全体の建物が入れ替わらないよう、住宅
      // ブロックだった場合と全く同じ順序・回数で pickFrom の
      // 呼び出しだけ消費する (結果は捨てる。R 枝は frontage タイル
      // でのみ pickFrom を呼ぶため、その条件もそのまま再現する)
      for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
        const frontage = isRoadT(tx - 1) || isRoadT(tx + 1) || isRoadT(tz - 1) || isRoadT(tz + 1) ||
          tx === TILE_MIN || tx === TILE_MAX || tz === TILE_MIN || tz === TILE_MAX;
        if (frontage) pickFrom(housePool, tx, tz);
      }
      continue;
    }
    if (isPortBlock(bc, br)) {
      // v57: 港の敷地。建物は建てないが、後続ブロック (同じ行の
      // bc10 と次の行) の抽選列 (poolIdx) がずれて敷地外の建物が
      // 入れ替わらないよう、工業ブロックだった場合と全く同じ
      // 順序・回数で pickFrom の呼び出しだけ消費する (結果は捨てる。
      // I 枝は建物タイル ((tx+tz)%2==0 かつ h<0.8) でのみ pickFrom
      // を呼び、ヤード枝は hash2 しか使わないため、この再現で
      // 消費列は完全一致する)
      for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
        const h = hash2(tx * 3.1, tz * 4.7);
        if ((tx + tz) % 2 === 0 && h < 0.8) pickFrom(indPool, tx, tz);
      }
      continue;
    }
    for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
      const x = tx * TILE, z = tz * TILE;
      const h = hash2(tx * 3.1, tz * 4.7);
      const [dx, dz] = roadDir(tx, tz);
      const faceRoad = Math.atan2(dx, dz); // for models whose front is +Z
      // v6 追加6: 施設アンカー (区画の中心タイルに固定配置し、街の目印にする)。
      // 病院=商業寄り、学校=住宅地の公園近く、消防署・警察署・映画館=商業、
      // 遊園地=ショッピング区画1ブロック全体を専有するレジャーアンカー
      const isCenterTile = tx === (tx0 + tx1) / 2 && tz === (tz0 + tz1) / 2;
      if (zone === 'H' || zone === 'J' || zone === 'K') {
        // v18: 特別区画はブロック単位で組み立てる (中心タイルで一括配置)
        if (isCenterTile) buildDistrict(zone, x, z);
        continue;
      }
      if (bc === 7 && br === 5) { // 遊園地ブロック (S 区画をレジャー化)
        if (isCenterTile) {
          // v7 追加B: 一体物モデルを廃し、地面ベース (静的・開口カット対象) +
          // アトラクション単位の個別対象に分解。相対位置は分割時の実測中心
          // (モデル単位) × scale 3.9。ベースはモデル座標のまま中心に置く
          place(M.pqBase, x, z, 0, 3.9, false);
          const PQ_RIDES = [
            ['pqWheel', 1.45, 1.60], ['pqCarousel', -1.55, 1.35], ['pqCoaster', 1.081, -1.924],
            ['pqTicket', -0.92, -2.478], ['pqStall95', -0.95, -1.158], ['pqStall165', -1.65, -1.158],
            ['pqStall235', -2.35, -1.158], ['pqPiece0', -2.6, 2.605], ['pqPiece1', 2.6, 0.355],
            ['pqPiece2', -0.2, 2.555], ['pqPiece3', -2.6, 2.6], ['pqPiece4', -0.2, 2.55],
            ['pqPiece5', 2.6, 0.35],
          ];
          for (const [key, cx, cz] of PQ_RIDES) placeI(M[key], x + cx * 3.9, z + cz * 3.9, 0, 3.9);
        }
        else if ((tx + tz) % 2 === 0) placeI(M.planter, x, z, 0, 1, { cast: false });
        continue;
      }
      if (isCenterTile) {
        if (bc === 3 && br === 6) { placeI(M.kcHospital, x, z, faceRoad, 3.6); continue; } // v16: 重なり対策で scale を 4.2→3.6 に
        if (bc === 2 && br === 7) { placeI(M.kcSchool, x, z, faceRoad, 3.6); continue; } // v16: 同上
        if (bc === 6 && br === 2) { placeI(M.kcFireSt, x, z, faceRoad, 5); continue; } // v16: 6→5
        if (bc === 8 && br === 3) { placeI(M.kcPolice, x, z, faceRoad, 5); continue; } // v16: 6→5
        if (bc === 6 && br === 6) { placeI(M.kcCinema, x, z, faceRoad, 10); continue; } // v16: 13→10
        // スーパーとショッピング棟もアンカーとして固定 (プールの抽選任せだと
        // 配置カウンタのずれで不在になることがあるため)
        if (bc === 6 && br === 5) { placeI(M.kcShopping, x, z, faceRoad, 3.4); continue; } // v16: 4→3.4 (重なり対策)
        if (bc === 5 && br === 1) { placeI(M.kcShopping, x, z, faceRoad, 3.4); continue; } // v16: 4→3.4
      }
      if (zone === 'X') {
        // v16: 大きなビルが1棟だけ立つ単独区画。ブロック中央に超高層を
        // 1棟だけ置き、周囲は広場として開ける (小物は縁に少しだけ)。
        // 高さは現在のランドマーク塔 (約105m) を超える 108〜126m 級。
        // megaTorre = kit-predios torre_alta (CC0、原寸 1.27x4.13x1.22)
        if (isCenterTile) {
          const variants = [
            [M.megaTorre, 15, 1.75],   // 約108m
            [M.megaTorre, 16, 1.80],   // 約119m
            [M.skyD, 13, 1.75],        // 約124m (既存ランドマークと同モデル・大型版)
            [M.megaTorre, 17, 1.55],   // 約109m
          ];
          const [mm, msc, msy] = variants[(bc + br * 3) % variants.length];
          placeI(mm, x, z, hash2(bc * 3.3, br * 7.1) * Math.PI * 2, msc, { sy: msy });
          for (const [ox, oz] of [[-9.5, -9.5], [9.5, -9.5], [-9.5, 9.5], [9.5, 9.5]])
            placeI(M.planter, x + ox, z + oz, 0, 1.2, { cast: false });
          for (const [ox, oz] of [[-9.5, 0], [9.5, 0], [0, -9.5], [0, 9.5]])
            placeI(M.pLamp, x + ox, z + oz, 0, 1, { cast: false });
        } else if ((tx + tz) % 3 === 0) {
          placeI(M.pBench, x, z, faceRoad, 1, { cast: false });
        }
        continue;
      }
      if (zone === 'T') {
        // ダウンタウン: 高層タワーのみ。中心ブロックほど高い (sy = 縦バリエーション)
        const distC = Math.abs(bc - DT_CENTER.bc) + Math.abs(br - DT_CENTER.br);
        // v6 追加6: 町のランドマーク — 中心ブロックの中央タイルに一番高い塔を
        // 1棟だけ固定配置 (当初 AgentOnAir Skyscraper 72m)。周囲にプランターを
        // 対称配置して「設計された広場」として見せる
        // v6 キュレーション: aoTower (青緑ガラス+尖塔) は街のフラットな
        // ローポリと質感が合わず差し替え。Kenney skyD (原寸高 5.47) を
        // scale 12 + sy 1.6 で約105m とし、プール棟 (scale 8 × sy 最大
        // 約2.36 ≒ 98m) を上回る町一番の高さにする。吸い込み size は
        // sy に依存せず 2.0×12=24m で、最大直径26m に収まる
        if (bc === DT_CENTER.bc && br === DT_CENTER.br &&
            tx === (tx0 + tx1) / 2 && tz === (tz0 + tz1) / 2) {
          placeI(M.skyD, x, z, 0, 12, { sy: 1.6 });
          for (const [ox, oz] of [[-3.4, -3.4], [3.4, -3.4], [-3.4, 3.4], [3.4, 3.4]])
            placeI(M.planter, x + ox, z + oz, 0, 1, { cast: false });
          continue;
        }
        if (h < 0.10) { // たまに広場タイル (抜け感)
          placeI(M.planter, x - 2, z - 2, 0, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z - 3.4, 0, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z + 3.4, 0, 1, { cast: false });
          if (h < 0.05) placeI(M.palm, x + 1.5, z + 1.5, h * 6.28, 1.2, { cast: false });
          continue;
        }
        const [mk, ms, syFix] = pickFrom(towerPool, tx, tz);
        // v13: 北ほど高い勾配 (カメラは南から見るため、高い塔は奥の背景に
        // なるほど落下を遮らない。南端の行ほど低く抑える)
        const rowBias = br <= 1 ? 1.10 : br === 2 ? 1.04 : 0.96;
        const syBase = [2.05, 1.7, 1.4, 1.15][Math.min(distC, 3)] * rowBias;
        // syFix 指定の棟 (v11 の vinApt 置換棟) は高さ帯を保つため縦伸ばししない
        const sy = syFix || (ms === 1 ? 1 : syBase * (0.9 + hash2(tx * 9.3, tz * 5.1) * 0.25));
        placeI(M[mk], x, z, faceRoad + Math.PI, ms, { sy });
        const fx = x + dx * 4.4, fz = z + dz * 4.4;
        const fh = hash2(tx * 7.7, tz * 3.9);
        if (fh < 0.14) placeI(M.planter, fx, fz, 0, 1, { cast: false });
        else if (fh < 0.24) placeI(M.trashBin, fx, fz, faceRoad, 1, { cast: false });
      } else if (zone === 'S') {
        // ショッピング: 商店・スーパー。低めの店舗棟 + 店先の小物とカート
        if (h < 0.10) { // 駐車場タイル (v6: カートはカート置き場として整列させる)
          placeI(M.shopCart, x - 1.6, z + 1.4, faceRoad, 1, { cast: false });
          placeI(M.shopCart, x - 0.5, z + 1.4, faceRoad, 1, { cast: false });
          placeI(M.crate, x + 2.2, z - 1.8, 0, 1.5, { cast: false });
          placeI(M.crate, x + 2.2, z - 0.3, 0, 1.5, { cast: false });
          continue;
        }
        const [mk, ms] = pickFrom(shopPool, tx, tz);
        const rot = (ms === 8 || mk === 'kcRest' || mk === 'kcLoja') ? faceRoad + Math.PI : faceRoad; // v16: kc 店舗は scale 変更後も従来の向きを保つ
        placeI(M[mk], x, z, rot, ms, { sy: 0.85 + hash2(tx * 4.9, tz * 8.3) * 0.3 });
        const fx = x + dx * 4.4, fz = z + dz * 4.4;
        const fh = hash2(tx * 7.7, tz * 3.9);
        if (fh < 0.18) placeI(M.cafeTables, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.32) placeI(M.potPlant, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.44) placeI(M.shopCart, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.54) placeI(M.vending, fx, fz, faceRoad, 1, { cast: false });
      } else if (zone === 'M') {
        // マーケット: 建物なし。小物だけが密集する広場 (序盤の食料密集地)
        // v6: ランダム散布をやめ、タイルごとに設計した売り場レイアウトへ変更。
        // ローカル座標 (a = 道路方向への距離, b = 横方向) で組み立て、全タイルで
        // 「屋台は道路を向き、箱は奥の辺に整列、ベンチ/プランターは両角」が揃う
        const L = (a, b) => [x + dx * a - dz * b, z + dz * a + dx * b];
        const gridRot = dx !== 0 ? Math.PI / 2 : 0; // 箱など直方体の整列角度 (道路軸に合わせる)
        const stall = hash2(tx * 13.7, tz * 6.1);
        // 主屋台: タイル中央やや奥、道路向きに統一
        let [sx, sz] = L(-0.6, 0);
        if (stall < 0.30) placeI(M.magStand, sx, sz, faceRoad, 1.15);
        else if (stall < 0.52) placeI(M.foodCart, sx, sz, faceRoad, 1.1);
        else if (stall < 0.74) placeI(M.noodleCart, sx, sz, faceRoad, 1.05);
        else placeI(M.popcorn, sx, sz, faceRoad, 1.1, { cast: false });
        // 屋台の横にテーブル席 (売り場セットとして対で置く)
        if (stall >= 0.30 && stall < 0.86) {
          const [tx2, tz2] = L(-0.4, -2.8);
          placeI(M.cafeTables, tx2, tz2, faceRoad, 1.1, { cast: false });
        }
        // 箱は奥の辺に等間隔で整列 (3個、角度統一)
        for (const b of [2.7, 1.2, -0.3]) {
          const [cx2, cz2] = L(-3.1, b);
          placeI(M.crate, cx2, cz2, gridRot, 1.5, { cast: false });
        }
        // 道路側の両角: プランターとベンチを対に
        let [px2, pz2] = L(3.2, -3.0); placeI(M.planter, px2, pz2, 0, 1, { cast: false });
        let [bx2, bz2] = L(3.2, 3.0); placeI(M.parkBench, bx2, bz2, faceRoad, 1, { cast: false });
        // 道路沿いの小物2点: 等間隔スロットに角度を揃えて
        const sub = hash2(tx * 3.3, tz * 11.1);
        const smallA = sub < 0.5 ? M.trashBin : M.vending;
        const smallB = sub < 0.25 ? M.hydrant : (sub < 0.75 ? M.parkMeter : M.cone);
        let [ax, az] = L(3.35, -1.5); placeI(smallA, ax, az, faceRoad, 1, { cast: false });
        let [ex, ez] = L(3.35, 1.5); placeI(smallB, ex, ez, faceRoad, 1, { cast: false });
        // 自転車は奥角に角度を揃えて
        if (h > 0.62) { const [kx, kz] = L(-3.2, -2.9); placeI(M.bicycle, kx, kz, gridRot, 1, { cast: false }); }
      } else if (zone === 'C') {
        if (h < 0.14) { // parking / plaza tile
          if (h < 0.07) placeI(M.planter, x - 2, z - 2, faceRoad, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z - 3.4, 0, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z + 3.4, 0, 1, { cast: false });
          continue;
        }
        const [mk, ms] = pickFrom(commercialPool, tx, tz);
        // Kenney buildings: native front is -Z; town buildings: front is +Z
        const rot = (ms === 8 || mk === 'kcMisto') ? faceRoad + Math.PI : faceRoad; // v16: kcMisto も従来の向きを保つ
        placeI(M[mk], x, z, rot, ms);
        // small props in front of the shopfront
        const fx = x + dx * 4.4, fz = z + dz * 4.4;
        const fh = hash2(tx * 7.7, tz * 3.9);
        if (fh < 0.16) placeI(M.potPlant, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.28) placeI(M.ceramicPot, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.38) placeI(M.trashBin, fx, fz, faceRoad, 1, { cast: false });
      } else if (zone === 'R') {
        const frontage = isRoadT(tx - 1) || isRoadT(tx + 1) || isRoadT(tz - 1) || isRoadT(tz + 1) ||
          tx === TILE_MIN || tx === TILE_MAX || tz === TILE_MIN || tz === TILE_MAX;
        if (frontage) {
          const hx = x - dx * 0.8, hz = z - dz * 0.8; // house sits back from the road
          const [hk, hs] = pickFrom(housePool, tx, tz);
          // v35 項目1: kcCasaMadeira の区画は家・ドライブウェイ・フェンス・
          // 前面樹木ごと何も置かない (撤去。代替も置かない。空き区画の扱いは
          // 市場のバリケード枠を空きのままにした前例に倣う)
          if (hk !== 'kcCasaMadeira') {
            placeI(M[hk], hx, hz, faceRoad, hs);
            // driveway between house and road
            placeI(M.driveway, x + dx * 3.6, z + dz * 3.6, dx ? 0 : Math.PI / 2, TILE, { cast: false });
            // side fences perpendicular to the facing direction
            // (skip any that would land on a road tile or outside the map)
            const fenceOK = (fx, fz) => {
              const ftx = Math.round(fx / TILE), ftz = Math.round(fz / TILE);
              return ftx >= TILE_MIN && ftx <= TILE_MAX && ftz >= TILE_MIN && ftz <= TILE_MAX && !isRoadT(ftx) && !isRoadT(ftz);
            };
            // v54: 柵の実効長は 10.2m あり、角の区画では中心が範囲内でも
            // 端が街の四角 (±172) をはみ出して海上に浮いて見えた。
            // 走行軸方向の中心を内側へクランプし、端を ±171.8 以内に収める
            const FENCE_LIM = 172 - 5.1 - 0.1;
            const clampF = v => Math.max(-FENCE_LIM, Math.min(FENCE_LIM, v));
            if (dz !== 0) {
              if (fenceOK(hx - 4.4, hz)) placeI(M.fence, hx - 4.4, clampF(hz), Math.PI / 2, TILE, { cast: false });
              if (fenceOK(hx + 4.4, hz)) placeI(M.fence, hx + 4.4, clampF(hz), Math.PI / 2, TILE, { cast: false });
            } else {
              if (fenceOK(hx, hz - 4.4)) placeI(M.fence, clampF(hx), hz - 4.4, 0, TILE, { cast: false });
              if (fenceOK(hx, hz + 4.4)) placeI(M.fence, clampF(hx), hz + 4.4, 0, TILE, { cast: false });
            }
            if (h < 0.3) placeI(h < 0.15 ? M.treeS : M.sapling, hx - dx * 2.5 + (dz ? 2.6 : 0), hz - dz * 2.5 + (dx ? 2.6 : 0), h * 6.28, TILE * (h < 0.15 ? 1 : 0.55), { cast: false });
          }
        } else {
          // garden tile
          placeI(h < 0.5 ? M.treeDef : M.treeDet, x - 1.5, z - 1, h * 6.28, 3.2);
          placeI(M.clump, x + 2, z + 1.8, h * 3, 1.1, { cast: false });
          placeI(M.flowerBush, x + 0.5, z - 2.4, h * 5, 1, { cast: false });
          if (h > 0.72) placeI(M.cat, x + 1.2, z + 2.6, h * 6.28, 1, { cast: false });
          if (h > 0.45 && h < 0.6) placeI(M.picket, x, z - 3.6, 0, 1.6, { cast: false });
        }
      } else if (zone === 'I') {
        if ((tx + tz) % 2 === 0 && h < 0.8) {
          placeI(M[pickFrom(indPool, tx, tz)], x, z, -Math.PI / 2, 4.6);
        } else {
          // ヤードタイル (v6: ランダム散布を廃止し、面を揃えたヤード配置へ)。
          // 3種の整列レイアウト (タンク列 / 箱ヤード / 煙突ヤード) を hash で選ぶ。
          // 角度は全て 0 か π/2 に統一し、辺に沿って等間隔に並べる
          const yv = hash2(tx * 6.7, tz * 9.1);
          const dump = h > 0.6 ? M.dumpC : M.dumpO;
          if (yv < 0.4) {
            // タンク列: 北辺に3基を等間隔で
            for (const ox of [-2.6, -0.9, 0.8]) placeI(M.tank, x + ox, z - 2.8, 0, 5);
            placeI(dump, x + 2.7, z + 2.6, Math.PI / 2, 3.2, { cast: false });
            placeI(M.crate, x - 2.6, z + 2.6, 0, 1.6, { cast: false });
            placeI(M.crate, x - 1.0, z + 2.6, 0, 1.6, { cast: false });
          } else if (yv < 0.7) {
            // 箱ヤード: 2x2 の整列スタック (1個は2段目: 箱高 0.34×1.6 ≒ 0.54)
            placeI(M.crate, x - 2.8, z - 2.8, 0, 1.6, { cast: false });
            placeI(M.crate, x - 1.2, z - 2.8, 0, 1.6, { cast: false });
            placeI(M.crate, x - 2.8, z - 1.2, 0, 1.6, { cast: false });
            placeI(M.crate, x - 1.2, z - 1.2, 0, 1.6, { cast: false });
            placeI(M.crate, x - 2.8, z - 2.8, 0, 1.6, { cast: false, y: 0.54 });
            placeI(h < 0.4 ? M.chimM : M.chimL, x + 2.7, z - 2.7, 0, 4.2);
          } else {
            // 煙突ヤード: 煙突2基を北辺に整列、タンクとダンプスターを対角に
            placeI(M.chimM, x - 1.8, z - 2.6, 0, 4.2);
            placeI(M.chimL, x + 0.6, z - 2.6, 0, 4.2);
            placeI(M.tank, x + 2.7, z - 2.7, 0, 5);
            placeI(dump, x - 2.7, z + 2.7, Math.PI / 2, 3.2, { cast: false });
            placeI(M.crate, x + 0.2, z + 2.7, 0, 1.6, { cast: false });
            placeI(M.crate, x + 1.8, z + 2.7, 0, 1.6, { cast: false });
          }
        }
      }
    }
  }
}

/* ----- v44: 商店街・市場大区画 (東の S/M 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第1か所。既存の市場クラスタ (bc7-8 / br4-5)
 * を、内側の十字路を歩行者専用ストリート化して一続きの区画にする。
 * 地面の舗装化は buildTiles、沿道小物の除外は buildStreetProps、
 * 駐車の除外は buildParked、車両経路の閉鎖は traffic.js が担う。
 * ここではストリートの設えだけを行う: 屋台を両側に等間隔で並べ、
 * 箱・テーブル・カートをセットで添える (M 区画の売り場レイアウトと
 * 同じ流儀)。屋台の位置は信号ポール (交点四隅 ±4.7) と街路灯
 * (76.4,-32 / 76.4,0 / 64,-19.6 / 96,-19.6) を避けて決めてある。
 * 配置は全て決定的で、既存ブロックの抽選列 (poolIdx) には触らない。
 * 小物は全て長辺 3.2m 以下 = 序盤の穴で飲める密度の餌場にする */
export function buildMarketStreet() {
  const P = (model, x, z, rotY = 0, scale = 1, opts = {}) => placeI(model, x, z, rotY, scale, opts);
  const stallKinds = [[M.magStand, 1.15], [M.foodCart, 1.1], [M.noodleCart, 1.05], [M.popcorn, 1.1], [M.newsStand, 1.05]];
  let si = 0;
  // 屋台1件分: 本体 + 軸方向の横に箱 (半数は2段目、時々もう1個) +
  // 中心側の前にテーブル席 / カート / 鉢植え (M 区画と同じセット構成)。
  // (ax,az) = ストリート軸方向、(fx,fz) = ストリート中心方向の単位ベクトル
  const stall = (cx, cz, face, ax, az, fx, fz) => {
    const i = si++;
    const [sm, ss] = stallKinds[i % stallKinds.length];
    P(sm, cx, cz, face, ss);
    const h = hash2(i * 7.3, 4.1);
    P(M.crate, cx + ax * 2.05, cz + az * 2.05, face, 1.5, { cast: false });
    if (h < 0.55) P(M.crate, cx + ax * 2.05, cz + az * 2.05, face, 1.5, { cast: false, y: 0.51 });
    else if (h < 0.8) P(M.crate, cx + ax * 3.35, cz + az * 3.35, face, 1.5, { cast: false });
    const gx = cx + fx * 1.95, gz = cz + fz * 1.95;
    if (h < 0.38) P(M.cafeTables, gx, gz, face, 1.05, { cast: false });
    else if (h < 0.62) P(M.shopCart, gx, gz, face, 1, { cast: false });
    else if (h < 0.8) P(M.potPlant, gx, gz, h * 6.28, 1, { cast: false });
  };
  // 縦アーム (x=80): 西側は中心方向 +x、東側は -x。中央の交差点プラザ
  // (|z+16| < 5.5) は屋台を置かず広場として開ける
  for (const z of [-40, -34.5, -29, -23.5, -5.5, 5.5]) stall(77.25, z, Math.PI / 2, 0, 1, 1, 0);
  for (const z of [-37, -31.5, -26, -8, -2.5, 3, 7.5]) stall(82.75, z, -Math.PI / 2, 0, 1, -1, 0); // v54: 最南の屋台は軸方向の箱 (最大 +3.35+0.75) が敷地南辺 (z=12) をはみ出していたため 1m 北へ
  // 横アーム (z=-16): 北側は中心方向 +z、南側は -z。プラザ (|x-80| < 5.5) は開ける
  for (const x of [56.5, 61.5, 67.5, 73, 87, 92.5, 98.5, 104]) stall(x, -18.75, 0, 1, 0, 0, 1);
  for (const x of [59, 64.5, 70, 88.5, 94, 99.5, 105]) stall(x, -13.25, Math.PI, 1, 0, 0, -1);
  // 交差点プラザ (80,-16): トーテムを中心に、対角プランターとベンチ、
  // テーブル席で「市場の真ん中」にする
  P(M.totem, 80, -16, Math.PI / 4, 1.1, { cast: false });
  for (const [ox, oz] of [[-6.4, -6.4], [6.4, -6.4], [-6.4, 6.4], [6.4, 6.4]])
    P(M.planter, 80 + ox, -16 + oz, 0, 1.1, { cast: false });
  P(M.parkBench, 75.9, -16, Math.PI / 2, 1, { cast: false });
  P(M.parkBench, 84.1, -16, -Math.PI / 2, 1, { cast: false });
  P(M.cafeTables, 77.2, -12.9, 0.5, 1.05, { cast: false });
  P(M.cafeTables, 82.8, -19.1, -0.4, 1.05, { cast: false });
  // 出入口の街路樹と、隙間の家具 (ベンチ・自販機・ゴミ箱・自転車)
  P(M.streetTree, 76.7, -42.5, 0.4, 1, { cast: false }); // v54: 北辺 (z=-44) からはみ出していたため内側へ
  P(M.streetTree, 83.3, 10.5, 2.1, 1, { cast: false }); // v54: 南辺 (z=12) からはみ出していたため内側へ
  P(M.streetTree, 53.5, -12.7, 1.2, 1, { cast: false });
  P(M.streetTree, 106.5, -19.3, 2.8, 1, { cast: false });
  P(M.parkBench, 77.25, -14, Math.PI / 2, 1, { cast: false });
  P(M.parkBench, 82.75, -18.2, -Math.PI / 2, 1, { cast: false });
  P(M.vending, 77.25, 10.8, Math.PI / 2, 1, { cast: false });
  P(M.vending, 53.2, -13.4, Math.PI / 2, 1, { cast: false });
  P(M.trashBin, 82.75, -22.3, 0, 1, { cast: false });
  P(M.trashBin, 61.8, -13.2, 0, 1, { cast: false });
  P(M.bicycle, 77.3, -44.3, Math.PI / 2, 1, { cast: false });
}

/* ----- v45: 大公園 (南西の住宅 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第2か所。住宅ブロック (bc1-2 / br8-9) と
 * 内側十字路を閉じ、56m 四方の一続きの公園にする。敷地中心は
 * (-108,116) (ブロック bc1-2 は x -136..-80、br8-9 は z 88..144、
 * 内側道路 x -112..-104 / z 112..120 の交点)。将来のマルチ想定
 * スタート E (-112,112) は敷地の西寄りに含まれ、序盤の餌場になる。
 * 構成は既存の公園 (buildPark) の語彙を敷地サイズへ広げたもの:
 * 中央広場 (バンドスタンド + 円形リング)、北西=遊具広場、北東=池、
 * 南西=ピクニック、南東=芝生広場。園路は外周リング + 旧道路ラインの
 * 十字路。地面は芝生 (buildTiles が舗装を置かない)、車両経路の閉鎖は
 * traffic.js、地面高さの公園登録は hole.js (BIG_PARK_AREA)。
 * 配置は全て決定的で、既存ブロックの抽選列には触らない (住宅分の
 * pickFrom 消費は buildBlocks 側で再現済み)
 * v47: 実機指摘 (右寄り・非対称に見える) を受けた配置の組み直し。
 * 実測では園路・中央広場・池・遊具マットは中心 (±0) にあり道路への
 * はみ出しも無かったが、(1) 生け垣の列が浮動小数の終端落ちで
 * +26 側の端が欠け span がずれていた、(2) 群植の木が東7:西3、
 * 園灯・ゴミ箱・軸沿い低木が回転対称 (風車型) で、左右の鏡像に
 * なっていなかった。本関数内の列物は全て鏡像ペアに組み替え、
 * 南の核 (噴水/パーゴラ) は鏡像アンカー (±15,15) に揃えた。
 * 区画の中身 (池/遊具/ピクニック/芝生) と件数の大枠は v45 のまま
 * (生け垣のみ端ピースの復旧で +4 件)
 * v48: 実機指摘 (レイアウトが地面の四角に対して右・下にずれて
 * 見える) への対応。上記 v45 の「敷地中心 (-108,116)」はタイル
 * 中心座標の範囲 (x -136..-80 / z 88..144) から出したもので、
 * タイルの実スパンで見た敷地 (x -140..-84 / z 84..140) の中心は
 * (-112,112)。レイアウト全体が地面の四角に対し東 4m・南 4m に
 * ずれていた (実測: レイアウト外形の中心 (-108.00,115.69) 対
 * 地面の四角の中心 (-112,112))。v47 の鏡像対称はレイアウト内部の
 * 対称であり、この中心ずれは対象外だった。本関数の一式と
 * BIG_PARK_AREA、walkers/animals の公園分を (-4,-4) へ一括移動し、
 * 四辺の余白を均等化した (詳細は v48 修正記録) */
export function buildBigPark() {
  // v48: レイアウト中心は「見える地面の四角」(内側道路を含む 2x2 敷地
  // x[-140,-84] / z[84,140]) の中心 (-112,112) に合わせる。v45〜v47 は
  // 区画グラウンド中心 (-108,116) に置いており、実測で東へ 4m・南へ
  // 4m ずれて載っていた (西・北の余白 4.18m に対し東・南は地面の
  // 四角から 3.82m はみ出し)。中心を移すと生垣外縁 (中心 ±27.82) が
  // 四辺とも敷地端から約 0.18m 内側に均等に収まる
  const CX = -112, CZ = 112;
  const P = (model, u, v, rotY = 0, scale = 1, opts = {}) => placeI(model, CX + u, CZ + v, rotY, scale, opts);
  // 園路: 外周リング (±25.4) と十字路 (旧内側道路のライン、中央広場の
  // リング内側は除く)
  for (let t = -24; t <= 24; t += 2) {
    P(M.pathTile, t, -25.4, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, t, 25.4, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, -25.4, t, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, 25.4, t, 0, 1, { cast: false, y: 0.02 });
    if (Math.abs(t) > 7) {
      P(M.pathTile, t, 0, 0, 1, { cast: false, y: 0.02 });
      P(M.pathTile, 0, t, 0, 1, { cast: false, y: 0.02 });
    }
  }
  // 中央広場: バンドスタンド + 円形リング園路 (公園2 のロータリーと同じ流儀)
  for (let k = 0; k < 14; k++) {
    const a = k / 14 * Math.PI * 2;
    P(M.pathTile, Math.cos(a) * 6.4, Math.sin(a) * 6.4, -a, 1.15, { cast: false, y: 0.02 });
  }
  P(M.bandstand, 0, 0, Math.PI / 8, 1);
  for (const [u, v, r] of [[-8.8, 8.8, 0.4], [8.8, 8.8, 1.2], [-8.8, -8.8, 2.1], [8.8, -8.8, 0.9]])
    P(M.flowerBed, u, v, r, 0.9, { cast: false });
  // 池 (北東): 既存の公園より一回り大きい円形の池 + 縁石 + ベンチ
  {
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(6.2, 28),
      patchGroundMaterial(new THREE.MeshLambertMaterial({ color: 0x3f74a8 })) // 池の水面も地面として開口を切る (buildPark と同じ)
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(CX + 15, 0.06, CZ - 15);
    pond.receiveShadow = true;
    scene.add(pond);
    // pondEdge は本来 8 枚で 1 つの池を作る扇形ピース (GLB 実測: 円弧の
    // 中心はピース原点から -z へ 1.526、扇の半角 22.5°、水色盤 r=2.591 /
    // 炭色リング外周 2.650 / 石リング外周 3.001)。原点を池中心から
    // 1.526*scale の距離に置くと 8 枚の円弧が池中心と同心になり、水色盤が
    // 中心で合わさって均等な輪になる。従来の 10 枚・半径 6.5・scale 1 では
    // 円弧の中心が池中心から 4.97m ずれて輪が波打ち、水面 (r=6.2) と石の
    // 縁の間に 1.2m の隙間が開いていた (実機指摘)。scale 2.1 で石リング
    // 外周 6.30 となり、水面の縁が石リングの下に隠れる
    for (let k = 0; k < 8; k++) {
      const a = k / 8 * Math.PI * 2;
      P(M.pondEdge, 15 + Math.cos(a) * 3.205, -15 + Math.sin(a) * 3.205, -a + Math.PI / 2, 2.1, { cast: false });
    }
    P(M.pBench, 15, -7.2, Math.PI, 1, { cast: false });
    P(M.pBench, 7.2, -15, Math.PI / 2, 1, { cast: false });
    P(M.pBench, 15, -22.8, 0, 1, { cast: false });
  }
  // 遊具広場 (北西): 安全マットの上に既存の公園と同じ遊具セット
  for (let i = 0; i < 7; i++) for (let j = 0; j < 7; j++)
    P((i + j) % 2 ? M.safetyM : M.safetyB, -21 + i * 2, -21 + j * 2, 0, 1, { cast: false, y: 0.015 });
  P(M.swing, -17, -19, 0, 1); P(M.swing2, -17, -15, 0, 1);
  P(M.slide, -13, -18, Math.PI, 1); P(M.tower, -13, -14, Math.PI * 0.75, 1);
  P(M.seesaw, -15, -13, Math.PI / 2, 1, { cast: false });
  P(M.roundabout, -18, -12, 0, 0.9, { cast: false });
  P(M.monkey, -11, -16, Math.PI / 2, 1); P(M.climb, -11, -13, 0, 1);
  P(M.rope, -15, -17, 0.5, 0.95); P(M.rocker, -12, -12, 0.8, 1, { cast: false });
  P(M.springDuck, -19, -14, -0.6, 1, { cast: false });
  P(M.sandpit, -18, -11, 0.2, 0.9, { cast: false });
  // ピクニック (南西): テーブル + キオスク + 噴水
  P(M.picnic, -19, 13, 0.3, 1, { cast: false });
  P(M.picnic, -18, 18, -0.4, 1, { cast: false });
  P(M.kiosk, -23.5, 6, Math.PI / 2, 1);
  // v47: 噴水とパーゴラ (南西/南東の核) を鏡像のアンカー位置
  // (±15,15) に揃える (旧: 噴水 (-11,17) / パーゴラ (16,15))
  P(M.fountain, -15, 15, 0, 1, { cast: false });
  // 芝生広場 (南東): パーゴラと花壇、動物が集まる開けた芝生を残す
  P(M.pergola, 15, 15, 0.35, 1);
  P(M.pBench, 15, 19.5, Math.PI, 1, { cast: false });
  P(M.flowerBed, 21, 7, 0.2, 0.9, { cast: false });
  P(M.flowerBed, 8, 22, 1.1, 0.9, { cast: false });
  P(M.shrub, 12, 23, 1.1, 1.1, { cast: false });
  P(M.shrub, 23, 17, 2.2, 1.1, { cast: false });
  // 外周の生け垣 (出入口 = 十字路の軸上は開ける)
  // v47: 旧ループ (t=-26 から 2.6 刻み) は浮動小数の累積で終端の
  // t=+26 が条件から落ち、四辺とも +26 側の端ピースが欠けて列の
  //  span が -26..+23.4 にずれていた。整数 k で刻んで四辺とも
  // -26..+26 の完全な列にする (68 → 72 件)
  for (let k = -10; k <= 10; k++) {
    const t = Math.round(k * 2.6 * 10) / 10;
    if (Math.abs(t) <= 3) continue;
    P(M.hedge, t, -27.4, 0, 1.2, { cast: false });
    P(M.hedge, t, 27.4, 0, 1.2, { cast: false });
    P(M.hedge, -27.4, t, Math.PI / 2, 1.2, { cast: false });
    P(M.hedge, 27.4, t, Math.PI / 2, 1.2, { cast: false });
  }
  // 木: 外周の内側に等間隔 + 各区画の木陰 (既存の公園と同程度の密度)
  const perim = [-21, -16, -11, -5.5, 5.5, 11, 16, 21];
  let ti = 0;
  const tree = (u, v) => P(ti++ % 3 === 2 ? M.pTreeC : M.pTreeB, u, v, hash2(u * 1.3, v * 1.7) * 6.28, 1.05, { cast: true });
  for (const t of perim) { tree(t, -23.8); tree(t, 23.8); tree(-23.8, t); tree(23.8, t); }
  // v47: 旧の群植10件は東側に7件・西側に3件と偏り、公園全体が
  // 右寄りに見える一因だった。左右の鏡像ペア5組に組み替える
  // (遊具マットと池のフットプリントを避けた位置で選定)。
  // なお旧 (24,21) は外周の木 (23.8,21) と 0.2m しか離れておらず
  // 実質重なっていたため、ペア位置は内側の (±17,21) に置く
  for (const [u, v] of [[7, -19], [22, -7], [20, 10], [11, 19], [17, 21]]) { tree(u, v); tree(-u, v); }
  // 園灯: 十字路沿いと広場の角
  // v47: 旧配置は十字路沿いが回転対称 (風車型) で左右の鏡像に
  // なっていなかった。南北・東西の園路を挟む鏡像ペア + 四隅に
  // 組み替える (件数は 12 のまま)
  for (const [u, v] of [[3, 10], [-3, 10], [3, -10], [-3, -10], [10, 3], [-10, 3], [10, -3], [-10, -3],
    [24.6, 24.6], [-24.6, 24.6], [24.6, -24.6], [-24.6, -24.6]])
    P(M.pLamp, u, v, 0, 1, { cast: false });
  // ベンチ: 中央広場の周りと園路沿い
  // v47: 園路沿いの2点 (-19,-3.4)/(19,3.4) は回転対称だったため、
  // 東西園路の北側に鏡像ペアで揃える (回転も鏡像に合わせる)
  for (const [u, v, r] of [[6, 3.2, 0], [-6, 3.2, 0], [6, -3.2, Math.PI], [-6, -3.2, Math.PI],
    [3.2, 6, Math.PI / 2], [-3.2, 6, -Math.PI / 2], [3.2, -6, Math.PI / 2], [-3.2, -6, -Math.PI / 2],
    [-19, -3.4, Math.PI / 2], [19, -3.4, -Math.PI / 2]])
    P(M.pBench, u, v, r, 1, { cast: false });
  // 出入口の設え (南 = スタート E 側を正門らしく)
  // v47: 南口の3点は軸対称に並べ直し (notice と bikeRack を軸の
  // 両側に、dogBin は軸上)。ゴミ箱は旧の斜め配置 (回転対称) を
  // やめ、東西の出入口に鏡像ペアで置く
  P(M.notice, 2.6, 26.2, 0, 1, { cast: false });
  P(M.pBikeRack, -2.6, 26.2, 0, 1, { cast: false });
  P(M.dogBin, 0, 26.9, 0, 1, { cast: false });
  for (const [u, v] of [[26.2, 3.4], [26.2, -3.4], [-26.2, 3.4], [-26.2, -3.4]])
    P(M.pLitter, u, v, 0, 1, { cast: false });
  for (const [u, v] of [[2.2, 25.2], [-2.2, 25.2], [2.2, -25.2], [-2.2, -25.2], [25.2, 2.2], [25.2, -2.2], [-25.2, 2.2], [-25.2, -2.2]])
    P(M.pBollard, u, v, 0, 1, { cast: false });
  // 低木と花の塊 (芝生の縁)
  // v47: 旧の軸沿い低木は風車型配置だったため、南北園路を挟む
  // 鏡像ペアに組み替える。花の塊は北辺の木列の隙間にペアで置く
  for (const [u, v] of [[-3.4, 20], [3.4, 20], [-3.4, -20], [3.4, -20]])
    P(M.shrub, u, v, hash2(v, u) * 6.28, 1.1, { cast: false });
  P(M.clump, -8.25, -23.4, 1.2, 1.1, { cast: false });
  P(M.clump, 8.25, -23.4, 2.4, 1.1, { cast: false });
  P(M.flowerBush, -23, 12, 0.7, 1, { cast: false });
  P(M.flowerBush, 23, 12, 1.9, 1, { cast: false });
}

/* ----- v46: 学校 (北西の住宅 2x2 ブロック + 内側十字路) -----
 * 大区画配分案 (改訂版) の第3か所。住宅ブロック (bc1-2 / br1-2) と
 * 内側十字路を閉じ、56m 四方の一続きの学校敷地にする。敷地中心は
 * (-112,-112) で、将来のマルチ想定スタート A そのもの。構成は
 * 北に校舎と体育館、南に開けた校庭 (土のグラウンド)、南辺中央に
 * 正門。住宅街の中の学校として、建物は既存の施設アンカーと同じ
 * kit-cidade 系で揃え、高さも周辺の住宅・施設と同程度に抑える。
 * 地面は舗装タイル (0.16) のまま、校庭だけ土色プレート (開口
 * カット対象) を 0.17 に重ねる。車両経路の閉鎖は traffic.js、
 * 沿道小物・街路灯・駐車の除外は各 build 関数側。
 * 配置は全て決定的で、既存ブロックの抽選列には触らない (住宅分の
 * pickFrom 消費は buildBlocks 側で再現済み) */
export function buildSchool() {
  const CX = -112, CZ = -112;
  const P = (model, u, v, rotY = 0, scale = 1, opts = {}) => placeI(model, CX + u, CZ + v, rotY, scale, opts);
  // 校舎 (北西) と体育館 (北東)。校舎は既存の施設アンカーと同じ
  // kcSchool を同じ scale 3.6 で置く (実効 14.4m、高さは病院と同程度)。
  // 体育館は低くて幅の広い kcShopping (scale 3.4、実効 13.3m・高さ
  // 約4m) を大きな屋根の体育館として使う
  P(M.kcSchool, -12, -19, 0, 3.6);
  P(M.kcShopping, 15, -19, 0, 3.4);
  // 校庭: 土色プレート (開口カット対象)。校舎・体育館の南に開けた
  // 空間を残し、中盤の餌場にする。物は縁に寄せ、中央は開ける
  {
    const yard = new THREE.Mesh(
      new THREE.PlaneGeometry(38, 27),
      patchGroundMaterial(new THREE.MeshLambertMaterial({ color: 0xb09a72 })) // 校庭の土も地面として開口を切る (池・区画プレートと同じ)
    );
    yard.rotation.x = -Math.PI / 2;
    yard.position.set(CX - 1, 0.17, CZ + 7);
    yard.receiveShadow = true;
    scene.add(yard);
  }
  // 通路: 正門 (南) から校舎前を通り体育館へ抜ける T 字路
  for (let v = -10; v <= 26; v += 2) P(M.pathTile, 0, v, 0, 1, { cast: false, y: 0.02 });
  for (let u = -22; u <= 22; u += 2) { if (Math.abs(u) > 1) P(M.pathTile, u, -11, 0, 1, { cast: false, y: 0.02 }); }
  // 遊具 (校庭の西端、小学校の遊具セットを公園より小さく)
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++)
    P((i + j) % 2 ? M.safetyM : M.safetyB, -24 + i * 2, 12 + j * 2, 0, 1, { cast: false, y: 0.015 });
  P(M.swing, -24, 10.6, 0, 1);
  P(M.slide, -20.4, 12.5, Math.PI, 1);
  P(M.monkey, -22.2, 16.8, Math.PI / 2, 1);
  // 旗ポールと校庭の縁のベンチ (中央は開けたままにする)
  P(M.pole, 6, -8, 0, 1, { cast: false });
  P(M.pBench, -8, 19.6, Math.PI, 1, { cast: false });
  P(M.pBench, 8, 19.6, Math.PI, 1, { cast: false });
  P(M.parkBench, -20, -8.6, 0, 1, { cast: false });
  P(M.parkBench, 21, -8.6, 0, 1, { cast: false });
  // 校舎前の花壇とプランター (玄関まわり)
  P(M.flowerBed, -16.5, -11.5, 0.2, 0.9, { cast: false });
  P(M.flowerBed, -7.5, -11.5, 1.1, 0.9, { cast: false });
  P(M.planter, 9.5, -11.5, 0, 1, { cast: false });
  P(M.planter, 20.5, -11.5, 0, 1, { cast: false });
  P(M.shrub, -2.5, -13.5, 0.7, 1.1, { cast: false });
  P(M.shrub, 3.2, -13.5, 2.0, 1.1, { cast: false });
  // 正門 (南辺中央): 掲示板・駐輪場・ボラード・プランターで門らしく
  P(M.notice, 2.6, 26.2, 0, 1, { cast: false });
  P(M.pBikeRack, -2.8, 26.4, 0, 1, { cast: false });
  P(M.bicycle, -2.8, 26.9, 0, 1, { cast: false });
  P(M.bicycle, -1.6, 26.9, 0.3, 1, { cast: false });
  for (const u of [-1.8, 1.8]) P(M.pBollard, u, 27.3, 0, 1, { cast: false });
  P(M.planter, -4.2, 26.6, 0, 1.1, { cast: false });
  P(M.planter, 4.2, 26.6, 0, 1.1, { cast: false });
  P(M.pLitter, 3.6, 24.8, 0, 1, { cast: false });
  // 駐輪場 (東のフェンス沿い、生徒の自転車)
  P(M.bikeRack, 25.6, -4, Math.PI / 2, 1, { cast: false });
  P(M.bicycle, 25.6, -3.4, Math.PI / 2, 1, { cast: false });
  P(M.bicycle, 25.6, -5.2, Math.PI / 2, 1, { cast: false });
  // 外周の生け垣 (正門の軸上だけ開ける。大公園と同じ流儀)
  for (let t = -26; t <= 26; t += 2.6) {
    if (Math.abs(t) > 3) P(M.hedge, t, 27.4, 0, 1.2, { cast: false });
    P(M.hedge, t, -27.4, 0, 1.2, { cast: false });
    P(M.hedge, -27.4, t, Math.PI / 2, 1.2, { cast: false });
    P(M.hedge, 27.4, t, Math.PI / 2, 1.2, { cast: false });
  }
  // 木: 外周の内側と校舎の裏 (校庭と建物のフットプリントは避ける)
  const perim = [-21, -16, -11, -5.5, 5.5, 11, 16, 21];
  let ti = 0;
  const tree = (u, v) => P(ti++ % 3 === 2 ? M.pTreeC : M.pTreeB, u, v, hash2(u * 1.3, v * 1.7) * 6.28, 1.05, { cast: true });
  for (const t of perim) { tree(-23.8, t); tree(23.8, t); }
  for (const t of [-21, -1, 24]) tree(t, -23.8);
  for (const t of [-21, -11, 11, 21]) tree(t, 23.8);
  tree(-24, -14); tree(24, 14); tree(-6, 22.5);
  // 園灯: 通路沿いと正門・校庭の角
  for (const [u, v] of [[2.8, -6], [2.8, 6], [2.8, 18], [-2.8, 0], [-2.8, 12],
    [24.6, 24.6], [-24.6, 24.6], [24.6, -24.6], [-24.6, -24.6]])
    P(M.pLamp, u, v, 0, 1, { cast: false });
}

/* ----- v50: 駅前ロータリー (中心 (-16,16)、敷地 56x56m) -----
 * ローカル座標 (u=東, v=南) は敷地中心 = 旧交点 (-16,16) 基準。
 * 見える地面の四角 (舗装タイルの実スパン x [-44,12] / z [-12,44]) の
 * 中心と円形広場の中心を一致させ、円の余白は四辺とも等しくする
 * (v48 の大公園の教訓)。駅舎は北辺に置き、前面を v=-12.4 に揃える */
export function buildStationRotary() {
  const CX = -16, CZ = 16;
  const P = (model, u, v, rotY = 0, scale = 1, opts = {}) => placeI(model, CX + u, CZ + v, rotY, scale, opts);
  // 駅舎: 幅の広い低層の kcShopping を本屋 (scale 4.0、実効 15.6m・
  // 高さ約4.7m) とし、背面を敷地北辺 (v=-28) に合わせる。両翼は
  // kcLoja (scale 3.6、実効 6.9m) を前面ライン (v=-12.4) に揃える。
  // kcShopping の前面は +Z (南向き)、kcLoja は原生 -Z のため π 回す
  // (shopPool の kc 店舗の流儀)
  P(M.kcShopping, 0, -20.2, 0, 4.0);
  P(M.kcLoja, -13, -15.8, Math.PI, 3.6);
  P(M.kcLoja, 13, -15.8, Math.PI, 3.6);
  // 駅前テラス (v=-12.4..-11): 駅名標のトーテム・プランター・ベンチ。
  // 歩行者は駅舎の前を u=±3.3 の歩道ラインで回り込むため、その帯の
  // すぐ南 (v≈-12) は空け、物はライン間と外側に置く
  P(M.totem, -2.2, -11.6, 0, 1, { cast: false });
  P(M.totem, 2.2, -11.6, 0, 1, { cast: false });
  P(M.planter, -6.6, -11.7, 0, 1, { cast: false });
  P(M.planter, 6.6, -11.7, 0, 1, { cast: false });
  P(M.parkBench, -10.6, -11.4, Math.PI, 1, { cast: false });
  P(M.parkBench, 10.6, -11.4, Math.PI, 1, { cast: false });
  // 中央の噴水 (ロータリーの島) と島まわりの園路リング。噴水は
  // 原寸 (3m) では広場の中心として弱いため 1.5 倍 (実効 4.5m) に
  // して島のリング (内縁 r=2.45m) の中に収める
  P(M.fountain, 0, 0, 0, 1.5);
  for (let i = 0; i < 10; i++) {
    const a = (i / 10) * Math.PI * 2;
    P(M.pathTile, Math.sin(a) * 3.6, Math.cos(a) * 3.6, -a, 1.15, { cast: false });
  }
  // ロータリーの円形園路 (r=11、敷地中心と同心)
  for (let i = 0; i < 30; i++) {
    const a = (i / 30) * Math.PI * 2;
    P(M.pathTile, Math.sin(a) * 11, Math.cos(a) * 11, -a, 1.3, { cast: false });
  }
  // 放射路: 南 (バス停・タクシー乗り場方面) と東西へ 2 列の園路。
  // 北は駅前テラスに直結するため敷かない
  for (let v = 13.8; v <= 26; v += 2.3) { P(M.pathTile, -1.15, v, 0, 1.15, { cast: false }); P(M.pathTile, 1.15, v, 0, 1.15, { cast: false }); }
  for (let u = 13.8; u <= 26; u += 2.3) { P(M.pathTile, u, -1.15, 0, 1.15, { cast: false }); P(M.pathTile, u, 1.15, 0, 1.15, { cast: false }); }
  for (let u = -13.8; u >= -26; u -= 2.3) { P(M.pathTile, u, -1.15, 0, 1.15, { cast: false }); P(M.pathTile, u, 1.15, 0, 1.15, { cast: false }); }
  // 対角のプランターと広場の園灯 (4 方向対称)
  for (const [u, v] of [[-9.9, -9.9], [9.9, -9.9], [-9.9, 9.9], [9.9, 9.9]]) P(M.planter, u, v, Math.PI / 4, 1.2, { cast: false });
  for (const [u, v] of [[-5.2, -5.2], [5.2, -5.2], [-5.2, 5.2], [5.2, 5.2]]) P(M.pLamp, u, v, 0, 1, { cast: false });
  // 両翼の脇の売店 (西=キオスク、東=ニューススタンド)。歩行者ライン
  // (v=-3.3) と放射路の帯 (v=±2.3) に掛からない位置に置く
  P(M.kiosk, -20, -7, Math.PI / 2, 1);
  P(M.newsStand, 20, -7, -Math.PI / 2, 1, { cast: false });
  // 中段と南のベンチ (円に面する向き)
  P(M.parkBench, -17.5, 3.5, Math.PI / 2, 1, { cast: false });
  P(M.parkBench, 17.5, 3.5, -Math.PI / 2, 1, { cast: false });
  P(M.parkBench, -5.5, 15, Math.PI, 1, { cast: false });
  P(M.parkBench, 5.5, 15, Math.PI, 1, { cast: false });
  // 南側フォアコート: バス停シェルター (南の道路向き) とタクシー
  // 乗り場。西はタクシー列 (東向き)、東は降車側 (西向き) で対向させる
  P(M.busShelter, -8, 24, 0, 1);
  P(M.busShelter, 8, 24, 0, 1);
  P(M.planter, -13.5, 24, 0, 1, { cast: false });
  P(M.planter, 13.5, 24, 0, 1, { cast: false });
  P(M.kkTaxi, -17.5, 25.5, Math.PI / 2, 4.9);
  P(M.kkTaxi, -12, 25.5, Math.PI / 2, 4.9);
  P(M.taxi, 12, 25.5, -Math.PI / 2, 1.45);
  P(M.kkTaxi, 17.5, 25.5, -Math.PI / 2, 4.9);
  // 南辺のボラード (車両の進入止め。中央の放射路とシェルター前は開ける)
  for (const u of [-24, -20, -16, -12, 12, 16, 20, 24]) P(M.bollard, u, 27.3, 0, 1, { cast: false });
  // 東西の入口わきのボラード
  for (const [u, v] of [[-27.3, -3.5], [-27.3, 3.5], [27.3, -3.5], [27.3, 3.5]]) P(M.bollard, u, v, 0, 1, { cast: false });
  // 街路樹: 四隅と東西の中段 (放射路の帯は避ける)、駅舎両翼の背後に公園樹
  for (const [u, v] of [[-24, -24], [24, -24], [-24, 24], [24, 24], [-25, -9], [25, -9], [-25, 9], [25, 9]]) P(M.streetTree, u, v, 0, 1, { cast: false });
  P(M.pTreeB, -19, -22.5, 0.6, 1, { cast: false });
  P(M.pTreeB, 19, -22.5, 2.2, 1, { cast: false });
  // v54: 南フォアコートの賑わい追加 (ロータリー周辺の薄さ対策)。
  // バス停わきの売店2件と、放射路の両わきのプランター (左右対称)。
  // 配置は静止物とのクリアランス実測で確認した位置
  P(M.foodCart, -4.5, 22, 0, 1, { cast: false });
  P(M.magStand, 4.5, 22, 0, 1, { cast: false });
  P(M.planter, -8, 14, 0, 1, { cast: false });
  P(M.planter, 8, 14, 0, 1, { cast: false });
}

/* ----- v57: 港・倉庫 (大区画の第5か所・最後) -----
 * 敷地は x [116,172] / z [116,172] の 56m 四方、中心 (144,144)。
 * 旧工業ブロックの建物・ヤードは buildBlocks の港枝で全て置き換え、
 * 内側十字路 (x=144 / z=144) は閉じて一続きのヤードにする。
 * 配置の考え方: 倉庫は4棟を四隅寄りに分散し (同じ建物を並べない)、
 * コンテナヤードは北東〜南東、タンク群は北西〜南西に置く。スタート F
 * (112,112) の序盤の食い扶持として、敷地の北西側 (F から 40m 圏内) に
 * コンテナ・タンク・木箱を厚く置く。東辺・南辺は水辺で、岸壁に
 * ボラードを並べ、東の水面には貨物船 (静的) を浮かべる */
export function buildCraneModel() {
  // ガントリークレーン (手続き生成、実寸メートル)。原点は接地中心、
  // 脚は (±7.5, ±2.6)、全高 11.7m。キットのパレットに合わせた
  // オレンジ + 濃灰の2色で、街の低ポリ素材と質感を揃える
  const g = new THREE.Group();
  const orange = new THREE.MeshLambertMaterial({ color: 0xe8641c });
  const steel = new THREE.MeshLambertMaterial({ color: 0x46525e });
  const white = new THREE.MeshLambertMaterial({ color: 0xe9e5db });
  const dark = new THREE.MeshLambertMaterial({ color: 0x22262b });
  const box = (w, h, d, x, y, z, mat) => {
    const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat);
    m.position.set(x, y, z);
    g.add(m);
    return m;
  };
  for (const sx of [-7.5, 7.5]) for (const sz of [-2.6, 2.6]) box(0.55, 10.2, 0.55, sx, 5.1, sz, orange); // 脚
  for (const sz of [-2.6, 2.6]) box(16.4, 0.75, 0.65, 0, 10.55, sz, orange); // 上部サイドビーム
  for (const sx of [-7.5, 7.5]) box(0.65, 0.75, 5.85, sx, 10.55, 0, orange); // 端部の横ビーム
  box(1.1, 0.85, 6.6, 0.8, 11.3, 0, steel);   // 橋桁 (トロリー走行桁)
  box(1.5, 1.5, 1.5, 0.8, 10.2, 3.6, white);  // 運転室
  box(0.09, 2.6, 0.09, 0.8, 9.6, 0, dark);    // ワイヤー
  box(2.4, 0.45, 1.2, 0.8, 8.2, 0, steel);    // スプレッダ (吊り具)
  return g;
}
export function buildPort() {
  const P = (model, x, z, rotY = 0, scale = 1, opts = {}) => placeI(model, x, z, rotY, scale, opts);
  /* --- 倉庫 (個別建物) --- */
  P(M.kpArmazem, 128, 124.5, 0, 7);              // 北西: 港湾倉庫 (荷役口と前面コンテナ付き)
  P(M.kcGalpao, 159, 124, 0, 4.6);               // 北東: 青屋根の倉庫
  P(M.kcGalpaoChapa, 129, 157, 0, 4.6);          // 南西: 板金倉庫
  P(M.kpGalpaoL, 160, 155, Math.PI / 2, 7.5);    // 南東: 長尺倉庫
  P(M.kpGalpaoC, 151.5, 155, Math.PI / 2, 6);    // 南東: 荷役デポ (事務所付き)
  P(M.kpSilo, 167.5, 121.5, 0, 4.5);             // 北東端: サイロ
  P(M.kpCrane, 160, 167.3, 0, 1);                // 南東: ガントリークレーン
  /* --- コンテナヤード (kpContA=橙 / B=青 / C=緑、scale 7.4 で実寸 2.7x6.1m) --- */
  const CONT = [M.kpContA, M.kpContB, M.kpContC];
  const cont = (i, x, z, rotY = 0) => P(CONT[i % 3], x, z, rotY, 7.4);
  cont(0, 123, 118.3); cont(1, 129.5, 118.3); cont(2, 136, 118.3);   // 北辺の列 (F の至近)
  cont(1, 118.2, 121, Math.PI / 2); cont(0, 118.2, 128.5, Math.PI / 2); // 西辺の縦列
  cont(0, 141.3, 121, Math.PI / 2); cont(1, 141.3, 136, Math.PI / 2); // 縦レーン西わき
  cont(2, 146, 128.5); cont(1, 146, 135.5);                          // 中央北の列
  cont(0, 152, 133); cont(1, 158.5, 133); cont(2, 165, 133);         // 北東ヤード 1
  cont(2, 155, 138.5); cont(0, 161.5, 138.5);                        // 北東ヤード 2
  cont(0, 169, 128.5, Math.PI / 2); cont(2, 169, 143, Math.PI / 2);  // 東辺 (岸壁わき)
  cont(1, 156, 167.3); cont(0, 164, 167.3);                          // クレーン下
  cont(2, 148.5, 168.5);                                             // 南辺わき
  /* --- タンク群 (北西のタンクファーム + 白タンク土台 + 南西の貯蔵タンク) --- */
  P(M.tank, 122, 132.5, 0, 6); P(M.tank, 127.5, 133, 0, 6);
  P(M.tank, 122, 138.5, 0, 6); P(M.tank, 127.5, 139, 0, 6);
  P(M.tank, 134, 139.5, 0, 5);
  P(M.tank, 139, 128, 0, 5);        // 港湾倉庫の東わき
  P(M.tank, 133.5, 144.5, 0, 5);    // 横レーン南わき
  P(M.tank, 119.5, 143.5, 0, 5);    // 西レーンの角
  P(M.chimL, 138, 124.5, 0, 4.2);   // 港湾倉庫のボイラー煙突
  P(M.kpTanqueG, 136, 134, 0, 4);   // 白タンク2基+土台 (北西)
  P(M.kpTanqueG, 150.5, 122, 0, 4); // 白タンク2基+土台 (北東・青屋根倉庫わき)
  P(M.kpTanqueG, 121, 149, 0, 4);   // 白タンク2基+土台 (西レーン南)
  P(M.kpTanqueG, 136, 166, 0, 4);   // 白タンク2基+土台 (南西)
  P(M.tank, 120.5, 167, 0, 5); P(M.tank, 126.5, 168.5, 0, 5);
  /* --- ヤードの車両 --- */
  P(M.truckCargo, 144, 152, 0, 3.2);                 // 縦レーンに停めた貨物トラック
  P(M.truckGreen, 166.5, 150.5, Math.PI / 2, 3.2);   // 南東倉庫わきのトラック
  /* --- 小物 (ドック・ヤードの荷物) --- */
  P(M.crate, 131, 129.5, 0.3, 2.2); P(M.crate, 133.6, 129.5, -0.2, 2.2);  // 港湾倉庫の荷役口前
  P(M.kkBoxA, 130.8, 131.8, 0, 5); P(M.kkBoxA, 130.8, 132.9, 0.8, 5);
  P(M.crate, 117.2, 117.2, 0.4, 1.5);                                     // 敷地北西角 (F の至近)
  P(M.cone, 118.5, 117.2, 0, 2.2, { cast: false }); P(M.cone, 140.5, 117.2, 0, 2.2, { cast: false });
  P(M.cone, 121, 116.5, 0, 1.2, { cast: false }); P(M.cone, 128, 116.5, 0, 1.2, { cast: false });
  P(M.cone, 134.5, 116.5, 0, 1.2, { cast: false }); // 北辺コンテナ列の前の小コーン (F の至近の小物)
  P(M.cone, 147.5, 118.5, 0, 2.2, { cast: false }); P(M.cone, 147.5, 141, 0, 2.2, { cast: false });
  P(M.kkBoxA, 146.8, 124, 0, 5); P(M.kkBoxA, 146.8, 125.1, 0.5, 5);       // 縦レーンの箱
  P(M.crate, 147.5, 131, 0.2, 1.5); P(M.crate, 147.5, 132.6, -0.3, 1.5);  // 北東ヤード入口
  P(M.dumpC, 150.5, 136.5, 0.4, 3.4);                                     // 北東ヤードのダンプスター
  P(M.crate, 135.5, 158, 0.2, 2.2); P(M.crate, 135.5, 160.4, -0.4, 2.2);  // 板金倉庫わき
  P(M.kkBoxB, 134.8, 155.5, 0, 5);
  P(M.crate, 150, 149.5, 0.1, 1.5); P(M.crate, 151.8, 149.5, 0.6, 1.5);   // 荷役デポ前
  P(M.pLamp, 139.3, 139.3, 0, 1.6, { cast: false });                      // 旧交点の北西角 (ヤード灯)
  P(M.pLamp, 148.7, 148.7, 0, 1.6, { cast: false });                      // 旧交点の南東角 (ヤード灯)
  /* --- 岸壁 (東辺・南辺のボラード) --- */
  for (let z = 120; z <= 168; z += 8) P(M.bollard, 170.8, z, 0, 1, { cast: false });
  for (let x = 120; x <= 168; x += 8) P(M.bollard, x, 170.8, 0, 1, { cast: false });
  buildPortShip();
}
/* v57: 東の水面の貨物船 (静的な景観。穴は届かない位置で、吸い込み
 * 対象にもしない)。箱の組み合わせで船体・デッキ・コンテナ・船橋を
 * 作り、キットの色味に寄せる */
export function buildPortShip() {
  const g = new THREE.Group();
  const mat = c => new THREE.MeshLambertMaterial({ color: c });
  const box = (w, h, d, x, y, z, m) => {
    const mesh = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), m);
    mesh.position.set(x, y, z);
    g.add(mesh);
  };
  box(9, 2.6, 36, 0, 0.9, 0, mat(0x74302a));       // 船体 (錆赤)
  box(9.3, 0.55, 36.3, 0, 2.05, 0, mat(0x22262b)); // 甲板の縁 (黒)
  box(8.6, 0.25, 35, 0, 2.3, 0, mat(0x596068));    // 甲板
  const contCols = [0xd2691e, 0x2456a6, 0x2e7d32];
  [-9.5, -3, 3.5].forEach((z, i) => {              // 甲板のコンテナ (箱で表現)
    box(6.1, 2.6, 2.7, -0.6, 3.75, z, mat(contCols[i % 3]));
    box(6.1, 2.6, 2.7, -0.6, 3.75, z + 3.4, mat(contCols[(i + 1) % 3]));
  });
  box(6.1, 2.6, 2.7, -0.6, 6.35, -6.2, mat(contCols[1])); // 2段積み1つ
  box(7, 4.6, 5, 0, 4.5, 14.5, mat(0xe9e5db));     // 船橋
  box(2.2, 2.4, 2.2, 0, 7.9, 14.5, mat(0x29323d)); // 煙突
  g.position.set(191, 0, 146);
  g.rotation.y = 0.05;
  g.traverse(n => { if (n.isMesh) { n.castShadow = false; n.receiveShadow = false; } });
  scene.add(g);
}

/* ----- park blocks: local u,v in [-12,12] (3-tile block = 24m) ----- */
export const PARK_BLOCKS = [[2, 5], [4, 7]]; // [bc, br] — ZONES の 'P' と一致させる (v16: 添字 +1/+1。タイル範囲は従来と同一)
export const parkCenter = (bc, br) => {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  return [(tx0 + tx1) / 2 * TILE, (tz0 + tz1) / 2 * TILE];
};
export function buildPark(bc, br) {
  const [CX, CZ] = parkCenter(bc, br);
  const P = (model, u, v, rotY = 0, scale = 1, opts = {}) => placeI(model, CX + u, CZ + v, rotY, scale, opts);
  // perimeter + cross paths (2m tiles)
  for (let t = -10; t <= 10; t += 2) {
    P(M.pathTile, t, -10.9, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, t, 10.9, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, -10.9, t, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, 10.9, t, 0, 1, { cast: false, y: 0.02 });
  }
  // v6 追加7: 非グリッド要素 (交通グリッドと干渉しない公園内に設計)
  if (bc === 4 && br === 7) {
    // 公園2: バンドスタンドを中心とする円形ロータリー広場。
    // リング園路 (14枚) + 斜め4方向の放射路で円形プラザを構成する
    for (let k = 0; k < 14; k++) {
      const a = k / 14 * Math.PI * 2;
      P(M.pathTile, Math.cos(a) * 5.6, Math.sin(a) * 5.6, -a, 1.15, { cast: false, y: 0.02 });
    }
    for (const a of [Math.PI / 4, 3 * Math.PI / 4, 5 * Math.PI / 4, 7 * Math.PI / 4]) {
      for (const r of [7.7, 9.5]) {
        P(M.pathTile, Math.cos(a) * r, Math.sin(a) * r, -a + Math.PI / 4, 1, { cast: false, y: 0.02 });
      }
    }
  }
  if (bc === 2 && br === 5) {
    // 公園1: バンドスタンドから南東入口へ抜ける斜めプロムナード (45°)。
    // 園路タイルを45°に回して帯状に敷き、碁盤の目を崩す
    for (const [u, v] of [[1.5, 3], [3.5, 5], [5.5, 7], [7.5, 9], [9.3, 10.7]]) {
      P(M.pathTile, u, v, Math.PI / 4, 1, { cast: false, y: 0.02 });
    }
  }
  // bandstand at centre
  P(M.bandstand, 0, 0, Math.PI / 8, 1);
  P(M.flowerBed, -3.4, 3.2, 0.4, 0.9, { cast: false });
  P(M.flowerBed, 3.4, 3.2, 1.2, 0.9, { cast: false });
  P(M.flowerBed, -3.4, -3.4, 2.1, 0.9, { cast: false });
  P(M.flowerBed, 3.4, -3.4, 0.9, 0.9, { cast: false });
  // playground (NW quadrant) on safety surface
  for (let i = 0; i < 4; i++) for (let j = 0; j < 4; j++)
    P((i + j) % 2 ? M.safetyM : M.safetyB, -10 + i * 2, -10 + j * 2, 0, 1, { cast: false, y: 0.015 });
  P(M.swing, -8.6, -8.8, 0, 1); P(M.swing2, -8.6, -5.4, 0, 1);
  P(M.slide, -4.2, -8.6, Math.PI, 1); P(M.tower, -4.4, -4.6, Math.PI * 0.75, 1);
  P(M.seesaw, -6.6, -3.4, Math.PI / 2, 1, { cast: false });
  P(M.roundabout, -9.6, -2.6, 0, 0.9, { cast: false });
  P(M.monkey, -2.6, -6.4, Math.PI / 2, 1); P(M.climb, -2.4, -3.2, 0, 1);
  P(M.rope, -6.2, -6.8, 0.5, 0.95); P(M.rocker, -3.2, -2.2, 0.8, 1, { cast: false });
  P(M.springDuck, -9.8, -4.4, -0.6, 1, { cast: false });
  P(M.sandpit, -8.8, -1.2, 0.2, 0.9, { cast: false });
  // pond (NE quadrant): flat water disc + edge pieces around the rim
  {
    const pond = new THREE.Mesh(
      new THREE.CircleGeometry(3.1, 24),
      patchGroundMaterial(new THREE.MeshLambertMaterial({ color: 0x3f74a8 })) // v6: 池の水面も地面として開口を切る
    );
    pond.rotation.x = -Math.PI / 2;
    pond.position.set(CX + 6.8, 0.06, CZ - 6.8);
    pond.receiveShadow = true;
    scene.add(pond);
    for (let k = 0; k < 6; k++) {
      const a = k / 6 * Math.PI * 2;
      P(M.pondEdge, 6.8 + Math.cos(a) * 3.3, -6.8 + Math.sin(a) * 3.3, -a + Math.PI / 2, 1, { cast: false });
    }
    P(M.pBench, 6.8, -2.2, Math.PI, 1, { cast: false });
    P(M.pBench, 3.4, -6.4, Math.PI / 2, 1, { cast: false });
  }
  // picnic + kiosk (SW quadrant)
  P(M.picnic, -7.6, 5.4, 0.3, 1, { cast: false });
  P(M.picnic, -7.2, 8.6, -0.4, 1, { cast: false });
  P(M.kiosk, -10.2, 1.8, Math.PI / 2, 1);
  P(M.fountain, -4.6, 7.8, 0, 1, { cast: false });
  // pergola (SE quadrant)
  P(M.pergola, 7.4, 6.2, 0.35, 1);
  P(M.pBench, 7.4, 9.8, Math.PI, 1, { cast: false });
  // v7: 芝生クアドラント (SE/NE) は配置物がまばらで「飲み込む物がない
  // 空き地」に見えた (実機指摘)。園路・池・遊具に干渉しない芝生上に
  // 既存の小物を足し、公園のどこでも吸い込んで遊べる密度にする
  P(M.picnic, 4.2, 4.6, 0.7, 1, { cast: false });
  P(M.pBench, 2.8, 7.8, -0.5, 1, { cast: false });
  P(M.flowerBed, 9.6, 3.4, 0.2, 0.9, { cast: false });
  P(M.pBench, 2.6, -4.6, 2.6, 1, { cast: false });
  P(M.shrub, 9.4, -4.2, 1.1, 1.1, { cast: false });
  P(M.pTreeB, 4.4, 0.6, 2.2, 1.05, { cast: true });
  // entrances, lamps, bins, hedges, trees
  P(M.notice, 1.9, 10.6, 0, 1, { cast: false });
  P(M.pBikeRack, -2.2, 10.8, 0, 1, { cast: false });
  P(M.dogBin, -1.2, 10.9, 0, 1, { cast: false });
  P(M.pLitter, 9.8, 10.6, 0, 1, { cast: false });
  P(M.pLitter, -10.4, -10.2, 0, 1, { cast: false });
  for (const [u, v] of [[-10.6, -10.6], [10.6, -10.6], [-10.6, 10.6], [10.6, 10.6], [0, -10.8], [0, 10.8]])
    P(M.pLamp, u, v, 0, 1, { cast: false });
  for (let t = -10; t <= 10; t += 2.15) {
    if (Math.abs(t) > 2) P(M.hedge, t, 11.9, 0, 1, { cast: false });
    if (Math.abs(t) > 2) P(M.hedge, t, -11.9, 0, 1, { cast: false });
  }
  const trees = [[-11, -0.5], [11.2, 0.8], [-5.6, -11], [5.2, -11.2], [-11.2, 4.4], [11.4, -3.4], [-1.8, -5.8], [1.6, 6.4], [-5.2, 1.4], [4.8, -1.6]];
  trees.forEach(([u, v], i) => P(i % 3 === 2 ? M.pTreeC : M.pTreeB, u, v, hash2(u, v) * 6.28, 1.05, { cast: true }));
  for (const [u, v] of [[-3.2, 9.6], [3.6, -9.8], [-9.4, 3.2], [9.8, 2.2]])
    P(M.shrub, u, v, hash2(v, u) * 6.28, 1.1, { cast: false });
  for (const [u, v] of [[-10.8, -1.8], [10.8, 5.2], [-1.4, -10.8], [2.2, 10.8]])
    P(M.pBollard, u, v, 0, 1, { cast: false });
}

/* ----- street props along sidewalks, shelters, corners ----- */
export function buildStreetProps() {
  const SW = 3.82; // sidewalk prop offset from road centre
  for (let tx = TILE_MIN; tx <= TILE_MAX; tx++) for (let tz = TILE_MIN; tz <= TILE_MAX; tz++) {
    const vRoad = isRoadT(tx) && !isRoadT(tz), hRoad = isRoadT(tz) && !isRoadT(tx);
    if (!vRoad && !hRoad) continue;
    if (isPedStreetTile(tx, tz)) continue; // v44: 歩行者専用ストリート内は buildMarketStreet が一括で設える
    if (isBigParkRoadTile(tx, tz)) continue; // v45: 大公園の内側十字路は閉鎖済み (沿道小物は置かない)
    if (isSchoolRoadTile(tx, tz)) continue; // v46: 学校の内側十字路は閉鎖済み (沿道小物は置かない)
    if (isStationRoadTile(tx, tz)) continue; // v50: 駅前ロータリーの内側十字路は閉鎖済み (沿道小物は置かない)
    if (isPortRoadTile(tx, tz)) continue; // v57: 港の内側十字路は閉鎖済み (沿道小物は置かない。設えは buildPort)
    const nearCross = isRoadT(tz - 1) || isRoadT(tz + 1) || isRoadT(tx - 1) || isRoadT(tx + 1);
    const x = tx * TILE, z = tz * TILE;
    for (const side of [-1, 1]) {
      const h = hash2(tx * 5.3 + side * 17, tz * 3.7 - side * 11);
      // v6: 沿道方向の位置をタイル中心の固定スロットに統一 (従来は ±2m の
      // ランダムなずれがあり、歩道の小物がバラバラに散って見えた)
      const px = vRoad ? x + side * SW : x;
      const pz = vRoad ? z : z + side * SW;
      // direction from prop toward road centre (for facing)
      const fx = vRoad ? -side : 0, fz = vRoad ? 0 : -side;
      const face = Math.atan2(fx, fz);
      if (!nearCross) {
        if (h < 0.20) placeI(h < 0.10 ? M.treeL : M.treeS, px, pz, h * 6.28, TILE, { cast: false });
        else if (h < 0.27) placeI(M.streetTree, px, pz, h * 6.28, 1, { cast: false });
        else if (h < 0.33) placeI(M.sapling, px, pz, h * 6.28, 0.62, { cast: false });
      }
      if (h >= 0.36 && h < 0.44) placeI(M.parkBench, px, pz, face, 1, { cast: false });
      else if (h >= 0.44 && h < 0.50) placeI(M.trashBin, px, pz, face, 1, { cast: false });
      else if (h >= 0.50 && h < 0.55) placeI(M.hydrant, px, pz, face, 1, { cast: false });
      else if (h >= 0.55 && h < 0.60) placeI(M.parkMeter, px, pz, face, 1, { cast: false });
      else if (h >= 0.60 && h < 0.65) placeI(M.planter, px, pz, face, 1, { cast: false });
      else if (h >= 0.65 && h < 0.69) placeI(M.pole, px, pz, vRoad ? Math.PI / 2 : 0, 1, { cast: false });
      else if (h >= 0.69 && h < 0.73) placeI(M.bush, px, pz, h * 6.28, 1, { cast: false });
    }
  }
  // bus shelters + signs on sidewalks (world coords; shelter front is +Z)
  // v50: 駅前ロータリー敷地内にかかる2件 (縦道路 x=-16 の西歩道と
  // 横道路 z=16 の北歩道) は外した。シェルターは buildStationRotary が
  // 南側フォアコートに改めて置く
  const shelters = [
    [16 - SW, 8, Math.PI / 2],
    [8, -16 + SW, Math.PI],
  ];
  for (const [sx, sz, r] of shelters) {
    placeI(M.busShelter, sx, sz, r, 1);
    // v33 項目4: バス停標識 (aoBusSign) はシリーズ全削除に伴い配置を外した
  }
  // phone booths / mailboxes / vending machines at selected corners
  const corners = [
    [-16 + 5.2, -16 + 5.2], [16 - 5.2, -16 + 5.2], [-16 + 5.2, 16 - 5.2], [48 - 5.2, 16 + 5.2], [-48 + 5.2, 48 - 5.2],
  ];
  corners.forEach(([cx, cz], i) => {
    // v50: i=0 (交点 (-16,-16) の角) は駅舎の footprint 内、i=2 (交点
    // (-16,16) の角) はロータリー広場内にかかるため置かない。添字は
    // 変えず、残りの角の回転・オフセットは従来どおりに保つ
    if (i === 0 || i === 2) return;
    // v33 項目4: aoPhone/aoMailbox との交互配置を廃し、phoneBooth /
    // postBox に一本化した (配置位置・個数は従来分を維持)
    placeI(M.phoneBooth, cx, cz, (i % 4) * Math.PI / 2, 1);
    placeI(M.postBox, cx + (i % 2 ? -1.6 : 1.6), cz + 0.4, (i % 4) * Math.PI / 2, 1, { cast: false });
  });
  placeI(M.mailbox, -48 + 5.4, -48 + 5.4, Math.PI * 0.75, 1);
  for (const [vx, vz, r] of [[-11.8, -20.2, 0], [20.2, 11.8, Math.PI / 2], [-20.2, 43.0, -Math.PI / 2], [43.8, -43.8, Math.PI]]) // v54: ロータリー南辺 (z=44) からはみ出していた自販機を内側へ
    placeI(M.vending, vx, vz, r, 1);
  // magazine stand, noodle cart, food cart, popcorn in commercial areas
  placeI(M.magStand, 12.4, -28.5, Math.PI, 1);
  placeI(M.noodleCart, -28.5, 12.2, Math.PI / 2, 1);
  placeI(M.foodCart, 28.6, -12.4, -Math.PI / 2, 1);
  placeI(M.popcorn, -12.2, -43.6, 0, 1);
  placeI(M.totem, 20.4, -20.4, Math.PI * 0.75, 1, { cast: false });
  // v50: 旧 newsStand (-20.4, 20.4) はロータリー広場内 (中心から約6m)
  // にかかるため外した。駅前の売店として buildStationRotary が東側に置く
  // cafe tables in front of the commercial rows (a couple of fixed spots)
  placeI(M.cafeTables, -20.5, -27.6, 0.4, 1, { cast: false });
  placeI(M.cafeTables, 27.8, 11.5, -0.7, 1, { cast: false });
  // shopping carts + crates near one market corner (v6: カート置き場として整列)
  // v50: 旧配置の3件 (shopCart x2 + crate) は駅前ロータリー敷地の西辺に
  // かかるため外した
  // construction corner (NE of intersection 16,-16): cones, barriers, sandbags
  placeI(M.cone, 21.5, -21.8, 0, 1, { cast: false });
  placeI(M.cone, 23.2, -21.8, 0, 1, { cast: false });
  placeI(M.coneS, 22.3, -20.6, 0, 1, { cast: false });
  placeI(M.warnSign, 20.8, -21.2, Math.PI * 0.75, 1, { cast: false });
  // stop / parking signs at some intersections
  // v50: (-20.6, -11.4) は駅舎の背面にかかるため外した
  for (const [sx, sz, r] of [[20.6, 43.4, -Math.PI * 0.75], [43.4, -43.4, Math.PI], [-43.4, 20.6, Math.PI / 2]]) {
    placeI(M.stopSign, sx, sz, r, 1, { cast: false });
  }
  // mopeds + bicycles parked at kerbs / racks
  // v50: 旧 moped (-20.3, -11.9) は駅舎の footprint 内にかかるため外した
  placeI(M.moped, 44.2, 20.4, -Math.PI / 2, 1, { cast: false });
  placeI(M.scooter, -11.8, -20.5, 0.4, 1, { cast: false });
  placeI(M.bikeRack, 12.3, 20.4, 0, 1, { cast: false });
  placeI(M.bicycle, 12.3, 20.9, 0, 1, { cast: false });
  placeI(M.bikeRack, -4.6, -19.6, Math.PI / 2, 1, { cast: false });
  placeI(M.bicycle, -4.1, -19.6, Math.PI / 2, 1, { cast: false });
  // litter bins (vinish) near shelters
  // v50: 旧 vLitter (-12.2, -0.6) は駅舎の footprint 内のため外した
  placeI(M.wheelie, 24.5, 44.5, 0.5, 1, { cast: false });
  placeI(M.vDumpster, -44.5, -27.5, Math.PI / 2, 1, { cast: false });
  placeI(M.wheelBin, 44.6, 27.8, -0.4, 1, { cast: false });
  // v18: KayKit 小物の固定配置 (既存のハッシュ配置には触らない)
  placeI(M.kkDumpster, -44.2, 28.4, Math.PI / 2, 3.5, { cast: false });
  placeI(M.kkBench, 20.5, -27.8, 0.4, 5, { cast: false });
  // v50: 旧 kkBench (-27.8, 20.5) はロータリー広場の西側にかかるため
  // 外した (ベンチは buildStationRotary が広場に面して置く)
  placeI(M.kkBoxA, 44.3, -12.6, 0.3, 5, { cast: false });
  placeI(M.kkBoxB, 43.4, -13.8, 1.1, 5, { cast: false });
  placeI(M.kkTrashA, -20.6, 44.4, 0, 5, { cast: false });
  placeI(M.kkHydrant, 12.1, 44.3, 0, 4, { cast: false });
}

/* ----- street lights + traffic lights ----- */
export function buildLights() {
  for (const X of ROAD_XS) for (let z = -164; z <= 164; z += 16) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 9)) continue;
    if (X === -112 && z > 80 && z < 144) continue; // v45: 大公園の内側 (閉鎖した縦道路) には街路灯を置かない
    if (X === -112 && z > -144 && z < -80) continue; // v46: 学校の内側 (閉鎖した縦道路) には街路灯を置かない
    if (X === -16 && z > -12 && z < 44) continue; // v50: 駅前ロータリーの内側 (閉鎖した縦道路) には街路灯を置かない
    if (X === 144 && z > 112 && z < 172) continue; // v57: 港の内側 (閉鎖した縦道路) には街路灯を置かない
    const side = (Math.round(z / 16) % 2 === 0) ? -1 : 1;
    placeI(M.lightSq, X + side * 3.6, z, side < 0 ? -Math.PI / 2 : Math.PI / 2, TILE, { cast: false });
  }
  for (const Z of ROAD_ZS) for (let x = -164; x <= 164; x += 16) {
    if (ROAD_XS.some(nx => Math.abs(x - nx) < 9)) continue;
    if (Z === 112 && x > -144 && x < -80) continue; // v45: 大公園の内側 (閉鎖した横道路) には街路灯を置かない
    if (Z === -112 && x > -144 && x < -80) continue; // v46: 学校の内側 (閉鎖した横道路) には街路灯を置かない
    if (Z === 16 && x > -44 && x < 12) continue; // v50: 駅前ロータリーの内側 (閉鎖した横道路) には街路灯を置かない
    if (Z === 144 && x > 112 && x < 172) continue; // v57: 港の内側 (閉鎖した横道路) には街路灯を置かない
    const side = (Math.round(x / 16) % 2 === 0) ? -1 : 1;
    placeI(M.lightCv, x, Z + side * 3.6, side < 0 ? Math.PI : 0, TILE, { cast: false });
  }
  for (const X of ROAD_XS) for (const Z of ROAD_ZS) {
    if (X === -112 && Z === 112) continue; // v45: 大公園の中心 (旧交点) の信号ポールは置かない
    if (X === -112 && Z === -112) continue; // v46: 学校の中心 (旧交点) の信号ポールは置かない
    if (X === -16 && Z === 16) continue; // v50: 駅前ロータリーの中心 (旧交点) の信号ポールは置かない
    if (X === 144 && Z === 144) continue; // v57: 港の中心 (旧交点) の信号ポールは置かない
    placeI(M.traffic, X - 4.7, Z - 4.7, Math.PI * 0.75, TILE, { cast: false });
    placeI(M.traffic, X + 4.7, Z - 4.7, Math.PI * 0.25, TILE, { cast: false });
    placeI(M.traffic, X - 4.7, Z + 4.7, -Math.PI * 0.25, TILE, { cast: false });
    placeI(M.traffic, X + 4.7, Z + 4.7, -Math.PI * 0.75, TILE, { cast: false });
  }
}

/* ----- spawn food support (v8) ----- */
// マルチ想定スポーン6点のうち、半径30mの局所成長チェーンが弱かった
// 北側2点 (N: -16,-80 / NE: 80,-80) の周辺だけ、既存モデルの小物 (実効
// size<4) を歩道ラインの空き間に構造的に追加し、全スポーンのチェーン
// 上限を D7 以上に揃える (バランス検討メモ第2部 B4/B7 の「スポーン
// 周辺の食料保証」)。成長式・速度・他スポーン周辺には触らない。
// 配置は実測スナップショット上の歩道ラインの空き区間を埋めたもので、
// 列・間隔は既存の街路小物 (8m周期) の中点に揃えてある。
export function buildSpawnSupport() {
  // [key, x, z, rotY, scale] — cast は公園・街路の既存用法に合わせる
  const rows = [
    // --- spawn N ---
    ['flowerBed', -19.82, -69.79, Math.PI / 2, 1.6],
    ['hedge', -19.82, -66.6, Math.PI / 2, 1.6],
    ['newsStand', -19.82, -63.51, Math.PI / 2, 1.4],
    ['pTreeB', -19.82, -58.4, Math.PI / 2, 1.5],
    ['planter', -19.82, -54.29, Math.PI / 2, 1.3],
    ['parkBench', -19.82, -89.8, Math.PI / 2, 1],
    ['pTreeB', -19.82, -93.6, Math.PI / 2, 1.5],
    ['hedgeLong', -19.82, -98.38, Math.PI / 2, 1.4],
    ['magStand', -19.82, -101.45, Math.PI / 2, 1.4],
    ['planter', -19.82, -103.91, Math.PI / 2, 1.3],
    ['parkBench', -6.35, -83.82, 0, 1],
    ['flowerBed', -3.64, -83.82, 0, 1.6],
    ['pTreeB', 1.75, -83.82, 0, 1.5],
    ['planter', 5.57, -83.82, 0, 1.3],
    ['parkBench', 9.65, -83.82, 0, 1],
    ['flowerBed', -23.16, -83.82, 0, 1.6],
    ['pTreeB', -25.82, -83.82, 0, 1.5],
    ['planter', -29.57, -83.82, 0, 1.3],
    ['parkBench', -33.85, -83.82, 0, 1],
    ['flowerBed', -36.56, -83.82, 0, 1.6],
    ['hedge', -12.18, -69.82, -Math.PI / 2, 1.6],
    ['newsStand', -12.18, -66.73, -Math.PI / 2, 1.4],
    ['pTreeB', -12.18, -59, -Math.PI / 2, 1.5],
    ['planter', -12.18, -54.29, -Math.PI / 2, 1.3],
    ['parkBench', -12.18, -86.6, -Math.PI / 2, 1],
    ['pTreeB', -12.18, -88.7, -Math.PI / 2, 1.5],
    ['hedgeLong', -12.18, -95.45, -Math.PI / 2, 1.4],
    ['magStand', -12.18, -98.52, -Math.PI / 2, 1.4],
    ['planter', -12.18, -100.98, -Math.PI / 2, 1.3],
    ['pTreeB', -12.18, -105.65, -Math.PI / 2, 1.5],
    ['hedgeLong', -5.67, -76.18, Math.PI, 1.4],
    ['magStand', 2.24, -76.18, Math.PI, 1.4],
    ['planter', 4.7, -76.18, Math.PI, 1.3],
    ['parkBench', 6.76, -76.18, Math.PI, 1],
    ['pTreeB', 8.86, -76.18, Math.PI, 1.5],
    ['hedgeLong', -26.46, -76.18, Math.PI, 1.4],
    ['magStand', -38.64, -76.18, Math.PI, 1.4],
    ['planter', -41.09, -76.18, Math.PI, 1.3],
    // --- spawn NE ---
    ['flowerBed', 76.18, -72.19, Math.PI / 2, 1.3],
    ['picnic', 76.18, -68.41, Math.PI / 2, 1.15],
    ['pTreeB', 76.18, -87.33, Math.PI / 2, 1.25],
    ['cafeTables', 76.18, -99.09, Math.PI / 2, 1.15],
    ['hedge', 92.44, -83.82, 0, 1.3],
    ['planter', 72.67, -83.82, 0, 1.15],
    ['parkBench', 61.15, -83.82, 0, 1],
    ['flowerBed', 83.82, -68.89, -Math.PI / 2, 1.3],
    ['picnic', 83.82, -60.82, -Math.PI / 2, 1.15],
    ['hedgeLong', 83.82, -91.61, -Math.PI / 2, 1.2],
    ['pTreeB', 83.82, -99.09, -Math.PI / 2, 1.25],
    ['cafeTables', 87.73, -76.18, Math.PI, 1.15],
    ['hedge', 91.51, -76.18, Math.PI, 1.3],
    ['planter', 98.68, -76.18, Math.PI, 1.15],
    ['parkBench', 72.5, -76.18, Math.PI, 1],
    ['flowerBed', 68.89, -76.18, Math.PI, 1.3],
    // --- v54: spawn A (学校) 南と東の通り (建物の隙間の空き位置のみ) ---
    ['planter', -114, -76.18, 0, 1.3],
    ['parkBench', -110, -76.18, Math.PI, 1],
    ['planter', -98, -76.7, 0, 1.15],
    ['hedge', -94, -76.18, 0, 1.6],
    ['planter', -90, -76.18, 0, 1.3],
    ['parkBench', -82, -76.18, Math.PI, 1],
    ['planter', -76.18, -114, Math.PI / 2, 1.3],
    ['parkBench', -76.18, -110, Math.PI / 2, 1],
    ['planter', -76.7, -102, Math.PI / 2, 1.15],
    // --- v54: spawn B (北東) 交差点の東角 ---
    ['planter', 112, -76.18, 0, 1.3],
    ['parkBench', 112, -83.82, 0, 1],
  ];
  for (const [key, x, z, rotY, scale] of rows)
    placeI(M[key], x, z, rotY, scale, { cast: key === 'pTreeB' });
}

export function buildStartSupport58() {
  // v58: スタート均等化 (学校A・北東B)。v56 時点で A r40 成長値 84.8 /
  // B 72.0 と薄かった2か所へ、OBB 実測で既存物と重ならない位置だけに
  // 沿道・校庭の小物を足す (建物の移動・抽選列の変更なし)
  // --- スタートA ---
  placeI(M.pergola, -98, -96, 0, 1);
  placeI(M.hedge, -131, -104, 0, 1.8);
  placeI(M.hedge, -131, -106, 0, 1.8);
  placeI(M.hedge, -124, -92.4, Math.PI, 1.8);
  placeI(M.planter, -131, -96, 0, 1.3);
  placeI(M.hedge, -128, -92.4, Math.PI, 1.8);
  placeI(M.hedgeLong, -131, -94, 0, 1.3);
  placeI(M.planter, -126, -90.7, 0, 1.3);
  placeI(M.parkBench, -131, -92, 0, 1);
  placeI(M.parkBench, -130, -90.7, 0, 1);
  placeI(M.hedge, -131, -118, 0, 1.8);
  placeI(M.hedge, -106, -90.7, 0, 1.8);
  placeI(M.hedge, -100, -92.4, Math.PI, 1.8);
  placeI(M.planter, -98, -90.7, 0, 1.3);
  placeI(M.hedge, -96, -92.4, Math.PI, 1.8);
  placeI(M.hedgeLong, -120, -76.18, Math.PI, 1.3);
  placeI(M.planter, -100, -123.5, 0, 1.3);
  placeI(M.newsStand, -124, -76.18, Math.PI, 1.4);
  placeI(M.newsStand, -126, -76.18, Math.PI, 1.4);
  placeI(M.cafeTables, -128, -76.18, Math.PI, 1.15);
  placeI(M.hedgeLong, -96, -123.5, 0, 1.3);
  placeI(M.parkBench, -106, -76.18, Math.PI, 1);
  placeI(M.parkBench, -104, -76.18, Math.PI, 1);
  placeI(M.magStand, -142, -76.18, Math.PI, 1.4);
  placeI(M.planter, -105, -136, 0, 1.3);
  placeI(M.flowerBed, -126, -100, 0, 1.45);
  placeI(M.flowerBed, -112, -100, 0, 1.45);
  placeI(M.hedge, -110, -107, 0, 1.8);
  placeI(M.picnic, -126, -112, 0, 1.15);
  // --- スタートB ---
  placeI(M.newsStand, 83.82, -86, -1.5708, 1.4);
  placeI(M.newsStand, 86, -83.82, 0, 1.4);
  placeI(M.hedgeLong, 58, -76.18, Math.PI, 1.3);
  placeI(M.parkBench, 102, -76.18, Math.PI, 1);
  placeI(M.parkBench, 83.82, -106, -1.5708, 1);
  placeI(M.parkBench, 54, -76.18, Math.PI, 1);
  placeI(M.parkBench, 106, -76.18, Math.PI, 1);
  placeI(M.cafeTables, 70, -51.82, 0, 1.15);
  placeI(M.cafeTables, 51.82, -67, 1.5708, 1.15);
  placeI(M.hedge, 65.5, -108.18, Math.PI, 1.8);
  placeI(M.planter, 108.18, -65.5, -1.5708, 1.3);
  placeI(M.busShelter, 51.82, -64, 1.5708, 1);
  placeI(M.cafeTables, 51.82, -61, 1.5708, 1.15);
  placeI(M.cafeTables, 86.5, -115.82, 0, 1.15);
  placeI(M.hedge, 72, -44.18, Math.PI, 1.8);
  placeI(M.hedge, 68, -44.18, Math.PI, 1.8);
  placeI(M.vending, 76.18, -66, 1.5708, 1);
  placeI(M.vending, 76.18, -62, 1.5708, 1);
}

/* ----- parked cars on the kerb band + industrial trucks ----- */
export function buildParked() {
  // v18: [モデル, scale] ペア形式にし、KayKit 車 (単位寸法) も混ぜる
  const carModels = [[M.sedan, 1.45], [M.taxi, 1.45], [M.suv, 1.45], [M.van, 1.45], [M.hatch, 1.45], [M.police, 1.45], [M.delivery, 1.45],
    [M.kkSedan, 4.9], [M.kkTaxi, 4.9], [M.kkWagon, 4.9], [M.kkHatch, 4.9], [M.kkPolice, 4.9]];
  let ci = 0;
  const park = (x, z, rotY) => { const [m, s] = carModels[ci++ % carModels.length]; placeI(m, x, z, rotY, s, { cast: true }); };
  for (const X of ROAD_XS) for (let z = -162; z <= 162; z += 15) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 8)) continue;
    if (X === 80 && z > -48 && z < 16) continue; // v44: 歩行者専用ストリート (縦アーム) には駐車しない
    if (X === -112 && z > 80 && z < 144) continue; // v45: 大公園の内側 (閉鎖した縦道路) には駐車しない
    if (X === -112 && z > -144 && z < -80) continue; // v46: 学校の内側 (閉鎖した縦道路) には駐車しない
    if (X === -16 && z > -12 && z < 44) { // v50: 駅前ロータリーの内側 (閉鎖した縦道路) には駐車しない
      // モデル割当の連番 (ci) がずれて敷地外の駐車車両まで入れ替わら
      // ないよう、置かれたはずの位置ではカウンタだけ消費する
      if (hash2(X * 1.3, z * 2.9) >= 0.42) ci++;
      continue;
    }
    if (X === 144 && z > 112 && z < 172) { // v57: 港の内側 (閉鎖した縦道路) には駐車しない (ci は v50 と同じく消費だけ合わせる)
      if (hash2(X * 1.3, z * 2.9) >= 0.42) ci++;
      continue;
    }
    const h = hash2(X * 1.3, z * 2.9);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(X + side * 2.8, z, side < 0 ? Math.PI : 0); // v6: 沿道 jitter を廃し等間隔に整列
  }
  for (const Z of ROAD_ZS) for (let x = -162; x <= 162; x += 15) {
    if (ROAD_XS.some(nx => Math.abs(x - nx) < 8)) continue;
    if (Z === -16 && x > 48 && x < 112) continue; // v44: 歩行者専用ストリート (横アーム) には駐車しない
    if (Z === 112 && x > -144 && x < -80) continue; // v45: 大公園の内側 (閉鎖した横道路) には駐車しない
    if (Z === -112 && x > -144 && x < -80) continue; // v46: 学校の内側 (閉鎖した横道路) には駐車しない
    if (Z === 16 && x > -44 && x < 12) { // v50: 駅前ロータリーの内側 (閉鎖した横道路) には駐車しない (ci は縦ループと同じく消費だけ合わせる)
      if (hash2(x * 2.9, Z * 1.3) >= 0.42) ci++;
      continue;
    }
    if (Z === 144 && x > 112 && x < 172) { // v57: 港の内側 (閉鎖した横道路) には駐車しない (ci は縦ループと同じく消費だけ合わせる)
      if (hash2(x * 2.9, Z * 1.3) >= 0.42) ci++;
      continue;
    }
    const h = hash2(x * 2.9, Z * 1.3);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(x, Z + side * 2.8, side < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // industrial trucks in the south-east industrial belt yards (v5: 区画に合わせて移設)
  placeI(M.truckCargo, 100, 36, Math.PI, 3.2);
  placeI(M.truckGreen, 124, 68, Math.PI, 3.2);
  placeI(M.truckCargo, 96, 116, Math.PI * 0.95, 3.2);
  placeI(M.truckGreen, 68, 100, Math.PI * 0.9, 3.2);
  // v33 項目4: 工業地帯ヤードのゴミ収集車 (AgentOnAir garbage) は
  // シリーズ全削除に伴い配置を外した
}

/* ---------- traffic: cars driving the network (left-hand traffic) ---------- */
