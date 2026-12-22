// City Prototype v3 — CC0アセットで作る街並み試作（Hole.io 風ゲームの土台）
// Assets: Kenney (CC0), KayKit (CC0), Kayque (CC0), 3dassets.dev (CC0),
//         agentonair (CC0), Left It Running (CC0), Vinish.Dev (CC BY 4.0) — see CREDITS.md
//
// v3.1: カメラを成長度 growthT で補間する方式に変更 (B: 高さ20m/後方10m ⇔
//   C: 高さ28m/後方8m)。旧カメラ (11.5m/13.5m) は建物に自キャラが隠れたため。
// v3: マップを 4x4 交差点グリッド (タイル -8..8, 約136m四方) に拡張し、ゾーン分け
//   （商業 / 住宅 / 公園 / 工業) と街の小物・公園遊具・歩行者を追加。
//   静的モデルは InstancedMesh でまとめて描画し、ドローコールを抑える。
// v2: 道路グリッド接続 + 左側通行の車両自動走行（信号停止つき）。
//   Kenney road-straight はネイティブで東西方向。南北道路には rotY=90° が必要。
//   道路タイル断面: 歩道0.8m | 暗色帯0.8m | 車道4.8m（車線中心 ±1.2m）| 暗色帯 | 歩道
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TILE = 8;
const WORLD = { x: 66, z: 66 }; // playable bounds (half extents)
const params = new URLSearchParams(location.search);
const AUTOTEST = params.has('autotest');
const TOPVIEW = params.has('topview');
const GROWTH_PARAM = parseFloat(params.get('growth')); // camera test hook: ?growth=0..1

const hash2 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

/* ---------- renderer / scene / camera ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
document.getElementById('app').appendChild(renderer.domElement);
window.__renderer = renderer;

const scene = new THREE.Scene();
{
  const c = document.createElement('canvas'); c.width = 4; c.height = 256;
  const g = c.getContext('2d');
  const grad = g.createLinearGradient(0, 0, 0, 256);
  grad.addColorStop(0.0, '#3d6fb4'); grad.addColorStop(0.55, '#8fb8dd'); grad.addColorStop(1.0, '#d9e8f2');
  g.fillStyle = grad; g.fillRect(0, 0, 4, 256);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  scene.background = tex;
}
scene.fog = new THREE.Fog(0xc4d6e4, 150, 430);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 900);
window.__camera = camera;

/* ---------- camera growth presets ---------- */
// 成長度 growthT (0 = B 小さいとき, 1 = C 大きいとき) でカメラを補間する。
// 将来の Hole.io 化では穴のサイズから growthT を書き換える前提で、値はここに集約。
// 現状は人物プレイヤーのため既定 0 (B)。テスト用フック:
//   URL ?growth=0..1 で初期値 / window.__setGrowthT(t) で実行時変更
//   window.__growthDebug() で { target, smooth } を取得
const CAM_PRESET_B = { height: 20, back: 10 };
const CAM_PRESET_C = { height: 28, back: 8 };
let growthT = Number.isFinite(GROWTH_PARAM) ? THREE.MathUtils.clamp(GROWTH_PARAM, 0, 1) : 0;
let growthSmooth = growthT; // 補間後の値 (t の変化にイージングで追従)
window.__setGrowthT = (t) => { growthT = THREE.MathUtils.clamp(+t || 0, 0, 1); };
window.__growthDebug = () => ({ target: growthT, smooth: +growthSmooth.toFixed(3) });
function camOffset() {
  return {
    height: CAM_PRESET_B.height + (CAM_PRESET_C.height - CAM_PRESET_B.height) * growthSmooth,
    back: CAM_PRESET_B.back + (CAM_PRESET_C.back - CAM_PRESET_B.back) * growthSmooth,
  };
}

const hemi = new THREE.HemisphereLight(0xbfd6e8, 0x53614a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
sun.position.set(-50, 80, -35);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -92; sun.shadow.camera.right = 92;
sun.shadow.camera.top = 92; sun.shadow.camera.bottom = -92;
sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0006;
scene.add(sun);

/* ---------- ground (grass) ---------- */
{
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    new THREE.MeshLambertMaterial({ color: 0x69a353 })
  );
  grass.rotation.x = -Math.PI / 2;
  grass.position.y = -0.05;
  grass.receiveShadow = true;
  scene.add(grass);
}

/* ---------- model loading ---------- */
// GitHub への snapshot push は UTF-8 テキストしか送れないため、GLB は
// Base64 テキスト (<path>.b64) として配置し、実行時にデコードして読む。
const loader = new GLTFLoader();
async function loadGltf(path) {
  const res = await fetch(path + '.b64');
  if (!res.ok) throw new Error(`asset fetch failed: ${path}.b64 (${res.status})`);
  const b64 = (await res.text()).trim();
  const bin = atob(b64);
  const bytes = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) bytes[i] = bin.charCodeAt(i);
  return loader.parseAsync(bytes.buffer, '');
}
const cache = new Map();
async function loadModel(path) {
  if (!cache.has(path)) cache.set(path, (await loadGltf(path)).scene);
  return cache.get(path);
}
function place(model, x, z, rotY = 0, scale = TILE, shadow = true) {
  const o = model.clone(true);
  o.position.set(x, 0, z);
  o.rotation.y = rotY;
  o.scale.setScalar(scale);
  o.traverse(n => { if (n.isMesh) { n.castShadow = shadow; n.receiveShadow = true; } });
  scene.add(o);
  return o;
}

/* ---------- instanced placement for static models ---------- */
const instLists = new Map(); // model -> { list: [{x,y,z,rotY,scale}], cast }
function placeI(model, x, z, rotY = 0, scale = 1, opts = {}) {
  let e = instLists.get(model);
  if (!e) { e = { list: [], cast: opts.cast !== false }; instLists.set(model, e); }
  e.list.push({ x, y: opts.y || 0, z, rotY, scale });
}
function flushInstanced() {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const pv = new THREE.Vector3(), sv = new THREE.Vector3();
  for (const [model, { list, cast }] of instLists) {
    if (!list.length) continue;
    model.updateMatrixWorld(true);
    const meshes = [];
    model.traverse(n => { if (n.isMesh && !n.isSkinnedMesh) meshes.push(n); });
    for (const mesh of meshes) {
      const im = new THREE.InstancedMesh(mesh.geometry, mesh.material, list.length);
      list.forEach((t, i) => {
        q.setFromEuler(e.set(0, t.rotY, 0));
        m4.compose(pv.set(t.x, t.y, t.z), q, sv.set(t.scale, t.scale, t.scale));
        m4.multiply(mesh.matrixWorld);
        im.setMatrixAt(i, m4);
      });
      im.castShadow = cast;
      im.receiveShadow = true;
      im.frustumCulled = false;
      scene.add(im);
    }
  }
  instLists.clear();
}

/* ---------- road network & blocks ---------- */
const ROAD_T = [-6, -2, 2, 6];                       // road tile coords (both axes)
const ROAD_XS = ROAD_T.map(t => t * TILE);           // [-48,-16,16,48]
const ROAD_ZS = ROAD_T.map(t => t * TILE);
const isRoadT = t => ROAD_T.includes(t);
// block tile ranges between roads (index 0..4, west->east / north->south)
const BLOCKS = [[-8, -7], [-5, -3], [-1, 1], [3, 5], [7, 8]];
// zones per block [row][col]: C=commercial R=residential P=park I=industrial
const ZONES = [
  ['C', 'C', 'C', 'C', 'C'],
  ['C', 'C', 'P', 'C', 'C'],
  ['R', 'C', 'C', 'R', 'I'],
  ['R', 'R', 'R', 'R', 'I'],
  ['R', 'R', 'R', 'R', 'I'],
];
const blockOf = (tx, tz) => {
  const bc = BLOCKS.findIndex(([a, b]) => tx >= a && tx <= b);
  const br = BLOCKS.findIndex(([a, b]) => tz >= a && tz <= b);
  return [bc, br];
};
// direction from a tile toward the nearest road tile (for building fronts)
function roadDir(tx, tz) {
  let best = null, bd = 1e9;
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
    for (let k = 1; k <= 3; k++) {
      const nx = tx + dx * k, nz = tz + dz * k;
      if (isRoadT(nx) || isRoadT(nz)) { if (k < bd) { bd = k; best = [dx, dz]; } break; }
    }
  }
  return best || [0, 1];
}

/* ---------- city layout ---------- */
let M = {}; // loaded models
async function buildCity() {
  const paths = {
    roadStraight: 'assets/roads/road-straight.glb', roadCross: 'assets/roads/road-crossroad.glb',
    roadCrossing: 'assets/roads/road-crossing.glb', tileLow: 'assets/roads/tile-low.glb',
    lightSq: 'assets/roads/light-square.glb', lightCv: 'assets/roads/light-curved.glb',
    traffic: 'assets/roads/traffic-light.glb',
    bA: 'assets/buildings/building-a.glb', bB: 'assets/buildings/building-b.glb',
    bC: 'assets/buildings/building-c.glb', bD: 'assets/buildings/building-d.glb',
    bE: 'assets/buildings/building-e.glb', bF: 'assets/buildings/building-f.glb',
    skyA: 'assets/buildings/building-skyscraper-a.glb', skyC: 'assets/buildings/building-skyscraper-c.glb',
    hA: 'assets/houses/building-type-a.glb', hB: 'assets/houses/building-type-b.glb',
    hC: 'assets/houses/building-type-c.glb', hD: 'assets/houses/building-type-d.glb',
    hE: 'assets/houses/building-type-e.glb', hF: 'assets/houses/building-type-f.glb',
    driveway: 'assets/houses/driveway-short.glb', fence: 'assets/houses/fence-low.glb',
    treeL: 'assets/houses/tree-large.glb', treeS: 'assets/houses/tree-small.glb',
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
    aoPhone: 'assets/props/ao-phone.glb', aoNews: 'assets/props/ao-news.glb',
    aoBusSign: 'assets/props/ao-bussign.glb', aoJersey: 'assets/props/ao-jersey.glb',
    aoSandbags: 'assets/props/ao-sandbags.glb', aoPsign: 'assets/props/ao-psign.glb',
    aoMailbox: 'assets/props/ao-mailbox.glb', aoBench: 'assets/props/ao-bench.glb',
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
  };
  const entries = Object.entries(paths);
  const loaded = await Promise.all(entries.map(([, p]) => loadModel(p)));
  entries.forEach(([k], i) => { M[k] = loaded[i]; });

  buildTiles();
  buildBlocks();
  buildPark();
  buildStreetProps();
  buildLights();
  buildParked();
  flushInstanced();
  initTraffic([M.sedan, M.taxi, M.suv, M.van, M.hatch, M.police, M.delivery]);
}

/* ----- road + pavement tiles ----- */
function buildTiles() {
  for (let tx = -8; tx <= 8; tx++) for (let tz = -8; tz <= 8; tz++) {
    const x = tx * TILE, z = tz * TILE;
    const vRoad = isRoadT(tx), hRoad = isRoadT(tz);
    const [bc, br] = blockOf(tx, tz);
    const zone = (!vRoad && !hRoad && bc >= 0 && br >= 0) ? ZONES[br][bc] : null;
    if (vRoad && hRoad) placeI(M.roadCross, x, z, 0, TILE, { cast: false });
    else if (vRoad) {
      const nearCross = isRoadT(tz - 1) || isRoadT(tz + 1);
      placeI(nearCross ? M.roadCrossing : M.roadStraight, x, z, Math.PI / 2, TILE, { cast: false });
    } else if (hRoad) {
      const nearCross = isRoadT(tx - 1) || isRoadT(tx + 1);
      placeI(nearCross ? M.roadCrossing : M.roadStraight, x, z, 0, TILE, { cast: false });
    } else if (zone !== 'P') {
      placeI(M.tileLow, x, z, 0, TILE, { cast: false });
    }
  }
}

/* ----- block interiors by zone ----- */
const commercialPool = [
  ['skyC', 8], ['bF', 8], ['bA', 8], ['bB', 8], ['bD', 8], ['skyA', 8], ['bC', 8], ['bE', 8],
  ['bA', 8], ['bF', 8], ['bB', 8], ['bD', 8],
  ['cafe', 1.3], ['bookshop', 1.35], ['townhouse', 1.25],
];
const housePool = ['hA', 'hB', 'hC', 'hD', 'hE', 'hF'];
const indPool = ['indA', 'indB', 'indC', 'indD', 'indE', 'indF', 'indG', 'indH', 'indI', 'indJ'];
let poolIdx = 0;
const pickFrom = (pool, a, b) => pool[Math.floor(hash2(a * 1.7 + poolIdx++ * 0.13, b * 2.3) * pool.length) % pool.length];

function buildBlocks() {
  for (let br = 0; br < 5; br++) for (let bc = 0; bc < 5; bc++) {
    const zone = ZONES[br][bc];
    if (zone === 'P') continue;
    const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
    for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
      const x = tx * TILE, z = tz * TILE;
      const h = hash2(tx * 3.1, tz * 4.7);
      const [dx, dz] = roadDir(tx, tz);
      const faceRoad = Math.atan2(dx, dz); // for models whose front is +Z
      if (zone === 'C') {
        if (h < 0.14) { // parking / plaza tile
          if (h < 0.07) placeI(M.planter, x - 2, z - 2, faceRoad, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z - 3.4, 0, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z + 3.4, 0, 1, { cast: false });
          continue;
        }
        const [mk, ms] = pickFrom(commercialPool, tx, tz);
        // Kenney buildings: native front is -Z; town buildings: front is +Z
        const rot = ms === 8 ? faceRoad + Math.PI : faceRoad;
        placeI(M[mk], x, z, rot, ms);
        // small props in front of the shopfront
        const fx = x + dx * 4.4, fz = z + dz * 4.4;
        const fh = hash2(tx * 7.7, tz * 3.9);
        if (fh < 0.16) placeI(M.potPlant, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.28) placeI(M.ceramicPot, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.38) placeI(M.trashBin, fx, fz, h * 6.28, 1, { cast: false });
      } else if (zone === 'R') {
        const frontage = isRoadT(tx - 1) || isRoadT(tx + 1) || isRoadT(tz - 1) || isRoadT(tz + 1) ||
          tx === -8 || tx === 8 || tz === -8 || tz === 8;
        if (frontage) {
          const hx = x - dx * 0.8, hz = z - dz * 0.8; // house sits back from the road
          placeI(M[pickFrom(housePool, tx, tz)], hx, hz, faceRoad, 6.2);
          // driveway between house and road
          placeI(M.driveway, x + dx * 3.6, z + dz * 3.6, dx ? 0 : Math.PI / 2, TILE, { cast: false });
          // side fences perpendicular to the facing direction
          // (skip any that would land on a road tile or outside the map)
          const fenceOK = (fx, fz) => {
            const ftx = Math.round(fx / TILE), ftz = Math.round(fz / TILE);
            return ftx >= -8 && ftx <= 8 && ftz >= -8 && ftz <= 8 && !isRoadT(ftx) && !isRoadT(ftz);
          };
          if (dz !== 0) {
            if (fenceOK(hx - 4.4, hz)) placeI(M.fence, hx - 4.4, hz, Math.PI / 2, TILE, { cast: false });
            if (fenceOK(hx + 4.4, hz)) placeI(M.fence, hx + 4.4, hz, Math.PI / 2, TILE, { cast: false });
          } else {
            if (fenceOK(hx, hz - 4.4)) placeI(M.fence, hx, hz - 4.4, 0, TILE, { cast: false });
            if (fenceOK(hx, hz + 4.4)) placeI(M.fence, hx, hz + 4.4, 0, TILE, { cast: false });
          }
          if (h < 0.3) placeI(h < 0.15 ? M.treeS : M.sapling, hx - dx * 2.5 + (dz ? 2.6 : 0), hz - dz * 2.5 + (dx ? 2.6 : 0), h * 6.28, TILE * (h < 0.15 ? 1 : 0.55), { cast: false });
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
          // yard tile: tanks, chimneys, dumpsters, crates
          if (h < 0.3) placeI(M.tank, x - 1, z - 0.5, h * 6.28, 5);
          else if (h < 0.5) placeI(h < 0.4 ? M.chimM : M.chimL, x + 0.5, z + 0.5, 0, 4.2);
          if (h > 0.35) placeI(h > 0.6 ? M.dumpC : M.dumpO, x - 2.6, z + 2.4, faceRoad + Math.PI / 2, 3.2, { cast: false });
          if (h > 0.55) placeI(M.crate, x + 2.4, z - 2.2, h * 6.28, 1.6, { cast: false });
          if (h > 0.7) placeI(M.aoJersey, x + 1.5, z + 3, Math.PI / 2, 1, { cast: false });
        }
      }
    }
  }
}

/* ----- park block (bc=2, br=1): centre (0, -32), local u,v in [-12,12] ----- */
function buildPark() {
  const CX = 0, CZ = -32;
  const P = (model, u, v, rotY = 0, scale = 1, opts = {}) => placeI(model, CX + u, CZ + v, rotY, scale, opts);
  // perimeter + cross paths (2m tiles)
  for (let t = -10; t <= 10; t += 2) {
    P(M.pathTile, t, -10.9, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, t, 10.9, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, -10.9, t, 0, 1, { cast: false, y: 0.02 });
    P(M.pathTile, 10.9, t, 0, 1, { cast: false, y: 0.02 });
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
      new THREE.MeshLambertMaterial({ color: 0x3f74a8 })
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
function buildStreetProps() {
  const SW = 3.82; // sidewalk prop offset from road centre
  for (let tx = -8; tx <= 8; tx++) for (let tz = -8; tz <= 8; tz++) {
    const vRoad = isRoadT(tx) && !isRoadT(tz), hRoad = isRoadT(tz) && !isRoadT(tx);
    if (!vRoad && !hRoad) continue;
    const nearCross = isRoadT(tz - 1) || isRoadT(tz + 1) || isRoadT(tx - 1) || isRoadT(tx + 1);
    const x = tx * TILE, z = tz * TILE;
    for (const side of [-1, 1]) {
      const h = hash2(tx * 5.3 + side * 17, tz * 3.7 - side * 11);
      const px = vRoad ? x + side * SW : x + (hash2(tz, tx * 3) - 0.5) * 4;
      const pz = vRoad ? z + (hash2(tx * 3, tz) - 0.5) * 4 : z + side * SW;
      // direction from prop toward road centre (for facing)
      const fx = vRoad ? -side : 0, fz = vRoad ? 0 : -side;
      const face = Math.atan2(fx, fz);
      if (!nearCross) {
        if (h < 0.20) placeI(h < 0.10 ? M.treeL : M.treeS, px, pz, h * 6.28, TILE, { cast: false });
        else if (h < 0.27) placeI(M.streetTree, px, pz, h * 6.28, 1, { cast: false });
        else if (h < 0.33) placeI(M.sapling, px, pz, h * 6.28, 0.62, { cast: false });
      }
      if (h >= 0.36 && h < 0.44) placeI(M.parkBench, px, pz, face, 1, { cast: false });
      else if (h >= 0.44 && h < 0.50) placeI(M.trashBin, px, pz, h * 6.28, 1, { cast: false });
      else if (h >= 0.50 && h < 0.55) placeI(M.hydrant, px, pz, h * 6.28, 1, { cast: false });
      else if (h >= 0.55 && h < 0.60) placeI(M.parkMeter, px, pz, face, 1, { cast: false });
      else if (h >= 0.60 && h < 0.65) placeI(M.planter, px, pz, face, 1, { cast: false });
      else if (h >= 0.65 && h < 0.69) placeI(M.pole, px, pz, vRoad ? Math.PI / 2 : 0, 1, { cast: false });
      else if (h >= 0.69 && h < 0.73) placeI(M.bush, px, pz, h * 6.28, 1, { cast: false });
    }
  }
  // bus shelters + signs on sidewalks (world coords; shelter front is +Z)
  const shelters = [
    [-16 + SW, -4, -Math.PI / 2], [16 - SW, 8, Math.PI / 2],
    [8, -16 + SW, Math.PI], [-8, 16 - SW, 0],
  ];
  for (const [sx, sz, r] of shelters) {
    placeI(M.busShelter, sx, sz, r, 1);
    placeI(M.aoBusSign, sx + (r === -Math.PI / 2 || r === Math.PI / 2 ? 0 : -3.4), sz + (r === 0 || r === Math.PI ? 0 : -3.4), r, 1, { cast: false });
  }
  // phone booths / mailboxes / vending machines at selected corners
  const corners = [
    [-16 + 5.2, -16 + 5.2], [16 - 5.2, -16 + 5.2], [-16 + 5.2, 16 - 5.2], [48 - 5.2, 16 + 5.2], [-48 + 5.2, 48 - 5.2],
  ];
  corners.forEach(([cx, cz], i) => {
    placeI(i % 2 ? M.aoPhone : M.phoneBooth, cx, cz, (i % 4) * Math.PI / 2, 1);
    placeI(i % 2 ? M.postBox : M.aoMailbox, cx + (i % 2 ? -1.6 : 1.6), cz + 0.4, (i % 4) * Math.PI / 2, 1, { cast: false });
  });
  placeI(M.mailbox, -48 + 5.4, -48 + 5.4, Math.PI * 0.75, 1);
  for (const [vx, vz, r] of [[-11.8, -20.2, 0], [20.2, 11.8, Math.PI / 2], [-20.2, 43.8, -Math.PI / 2], [43.8, -43.8, Math.PI]])
    placeI(M.vending, vx, vz, r, 1);
  // magazine stand, noodle cart, food cart, popcorn in commercial areas
  placeI(M.magStand, 12.4, -28.5, Math.PI, 1);
  placeI(M.noodleCart, -28.5, 12.2, Math.PI / 2, 1);
  placeI(M.foodCart, 28.6, -12.4, -Math.PI / 2, 1);
  placeI(M.popcorn, -12.2, -43.6, 0, 1);
  placeI(M.totem, 20.4, -20.4, Math.PI * 0.75, 1, { cast: false });
  placeI(M.newsStand, -20.4, 20.4, Math.PI * 0.25, 1, { cast: false });
  placeI(M.aoNews, 20.6, 20.6, Math.PI, 1, { cast: false });
  // cafe tables in front of the commercial rows (a couple of fixed spots)
  placeI(M.cafeTables, -20.5, -27.6, 0.4, 1, { cast: false });
  placeI(M.cafeTables, 27.8, 11.5, -0.7, 1, { cast: false });
  // shopping carts + crates near one market corner
  placeI(M.shopCart, -43.5, 11.5, 0.7, 1, { cast: false });
  placeI(M.shopCart, -42.6, 12.3, 2.4, 1, { cast: false });
  placeI(M.crate, -43.8, 13.2, 0.3, 1.4, { cast: false });
  // construction corner (NE of intersection 16,-16): cones, barriers, sandbags
  placeI(M.cone, 21.5, -21.8, 0, 1, { cast: false });
  placeI(M.cone, 23.2, -21.8, 0, 1, { cast: false });
  placeI(M.coneS, 22.3, -20.6, 0, 1, { cast: false });
  placeI(M.aoJersey, 22.4, -23.4, 0, 1, { cast: false });
  placeI(M.aoJersey, 24.5, -23.4, 0, 1, { cast: false });
  placeI(M.aoSandbags, 20.6, -23.2, 0.2, 1, { cast: false });
  placeI(M.warnSign, 20.8, -21.2, Math.PI * 0.75, 1, { cast: false });
  // stop / parking signs at some intersections
  for (const [sx, sz, r] of [[-20.6, -11.4, Math.PI / 4], [20.6, 43.4, -Math.PI * 0.75], [43.4, -43.4, Math.PI], [-43.4, 20.6, Math.PI / 2]]) {
    placeI(M.stopSign, sx, sz, r, 1, { cast: false });
  }
  placeI(M.aoPsign, -11.6, 20.5, Math.PI / 2, 1, { cast: false });
  placeI(M.aoPsign, 11.6, -44.5, 0, 1, { cast: false });
  // mopeds + bicycles parked at kerbs / racks
  placeI(M.moped, -20.3, -11.9, Math.PI / 2, 1, { cast: false });
  placeI(M.moped, 44.2, 20.4, -Math.PI / 2, 1, { cast: false });
  placeI(M.scooter, -11.8, -20.5, 0.4, 1, { cast: false });
  placeI(M.bikeRack, 12.3, 20.4, 0, 1, { cast: false });
  placeI(M.bicycle, 12.3, 20.9, 0, 1, { cast: false });
  placeI(M.bikeRack, -4.6, -19.6, Math.PI / 2, 1, { cast: false });
  placeI(M.bicycle, -4.1, -19.6, Math.PI / 2, 1, { cast: false });
  // litter bins (vinish) near shelters
  placeI(M.vLitter, -12.2, -0.6, -Math.PI / 2, 1, { cast: false });
  placeI(M.wheelie, 24.5, 44.5, 0.5, 1, { cast: false });
  placeI(M.vDumpster, -44.5, -27.5, Math.PI / 2, 1, { cast: false });
  placeI(M.wheelBin, 44.6, 27.8, -0.4, 1, { cast: false });
}

/* ----- street lights + traffic lights ----- */
function buildLights() {
  for (const X of ROAD_XS) for (let z = -60; z <= 60; z += 16) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 9)) continue;
    const side = (Math.round(z / 16) % 2 === 0) ? -1 : 1;
    placeI(M.lightSq, X + side * 3.6, z, side < 0 ? -Math.PI / 2 : Math.PI / 2, TILE, { cast: false });
  }
  for (const Z of ROAD_ZS) for (let x = -60; x <= 60; x += 16) {
    if (ROAD_XS.some(nx => Math.abs(x - nx) < 9)) continue;
    const side = (Math.round(x / 16) % 2 === 0) ? -1 : 1;
    placeI(M.lightCv, x, Z + side * 3.6, side < 0 ? Math.PI : 0, TILE, { cast: false });
  }
  for (const X of ROAD_XS) for (const Z of ROAD_ZS) {
    placeI(M.traffic, X - 4.7, Z - 4.7, Math.PI * 0.75, TILE, { cast: false });
    placeI(M.traffic, X + 4.7, Z - 4.7, Math.PI * 0.25, TILE, { cast: false });
    placeI(M.traffic, X - 4.7, Z + 4.7, -Math.PI * 0.25, TILE, { cast: false });
    placeI(M.traffic, X + 4.7, Z + 4.7, -Math.PI * 0.75, TILE, { cast: false });
  }
}

/* ----- parked cars on the kerb band + industrial trucks ----- */
function buildParked() {
  const carModels = [M.sedan, M.taxi, M.suv, M.van, M.hatch, M.police, M.delivery];
  let ci = 0;
  const park = (x, z, rotY) => placeI(carModels[ci++ % carModels.length], x, z, rotY, 1.45, { cast: true });
  for (const X of ROAD_XS) for (let z = -58; z <= 58; z += 15) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 8)) continue;
    const h = hash2(X * 1.3, z * 2.9);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(X + side * 2.8, z + (h - 0.5) * 4, side < 0 ? Math.PI : 0);
  }
  for (const Z of ROAD_ZS) for (let x = -58; x <= 58; x += 15) {
    if (ROAD_XS.some(nx => Math.abs(x - nx) < 8)) continue;
    const h = hash2(x * 2.9, Z * 1.3);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(x + (h - 0.5) * 4, Z + side * 2.8, side < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // industrial trucks in the east strip yards
  placeI(M.truckCargo, 60, -6, Math.PI, 3.2);
  placeI(M.truckGreen, 61, 26, Math.PI, 3.2);
  placeI(M.truckCargo, 59, 58, Math.PI * 0.95, 3.2);
}

/* ---------- traffic: cars driving the network (left-hand traffic) ---------- */
const LANE = 1.2;
const STOP_D = 5.4;
const DIRS = { E: { x: 1, z: 0 }, W: { x: -1, z: 0 }, S: { x: 0, z: 1 }, N: { x: 0, z: -1 } };
const REV = { E: 'W', W: 'E', S: 'N', N: 'S' };
const NX = ROAD_XS.length, NZ = ROAD_ZS.length;
const NODES = [];
for (let j = 0; j < NZ; j++) for (let i = 0; i < NX; i++) NODES.push({ i, j, x: ROAD_XS[i], z: ROAD_ZS[j] });
function neighborNode(node, dir) {
  const d = DIRS[dir], i = node.i + d.x, j = node.j + d.z;
  return (i < 0 || i >= NX || j < 0 || j >= NZ) ? null : NODES[j * NX + i];
}
function lanePoint(node, dir, dist) {
  const d = DIRS[dir];
  const ox = dir === 'S' ? LANE : dir === 'N' ? -LANE : 0;
  const oz = dir === 'E' ? -LANE : dir === 'W' ? LANE : 0;
  return { x: node.x + d.x * dist + ox, z: node.z + d.z * dist + oz };
}

const SIG_CYCLE = 20;
let simTime = 0;
function signalFor(dir) {
  const p = simTime % SIG_CYCLE, ns = dir === 'N' || dir === 'S';
  if (ns) return p < 9 ? 'G' : p < 10.5 ? 'Y' : 'R';
  return p < 10.5 ? 'R' : p < 19 ? 'G' : 'Y';
}

function lineSeg(a, b) {
  return { type: 'line', ax: a.x, az: a.z, bx: b.x, bz: b.z, len: Math.hypot(b.x - a.x, b.z - a.z) };
}
function bezSeg(p0, c, p2) {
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
function segPoint(seg, s) {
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

const cars = [];
function makeCarSegToStop(car, fromNode, dir) {
  const next = neighborNode(fromNode, dir);
  car.seg = lineSeg(lanePoint(fromNode, dir, STOP_D), lanePoint(next, dir, -STOP_D));
  car.s = 0; car.state = 'toStop'; car.endNode = next; car.dir = dir;
}
function decideTurn(car) {
  const B = car.endNode, dir = car.dir;
  const exits = Object.keys(DIRS).filter(d => neighborNode(B, d) && d !== REV[dir]);
  const nd = exits[Math.floor(Math.random() * exits.length)];
  if (nd === dir) { makeCarSegToStop(car, B, dir); return; }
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
function initTraffic(carModels) {
  const edges = [];
  for (const n of NODES) for (const d of Object.keys(DIRS)) if (neighborNode(n, d)) edges.push([n, d]);
  const picks = [0, 4, 8, 12, 16, 20, 24, 28, 32, 36, 40, 44];
  picks.forEach((ei, k) => {
    const [from, dir] = edges[ei % edges.length];
    const model = carModels[k % carModels.length];
    const o = model.clone(true);
    o.scale.setScalar(model === carModels[6] ? 1.3 : 1.45);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    scene.add(o);
    const car = { obj: o, speed: 0, cruise: 6.4 + (k % 4) * 0.5, seg: null, s: 0, state: 'toStop', dir, endNode: null };
    makeCarSegToStop(car, from, dir);
    car.s = car.seg.len * (0.15 + 0.6 * hash2(k, 7));
    cars.push(car);
  });
}
function updateTraffic(dt) {
  for (const car of cars) {
    let target = car.state === 'turn' ? 3.4 : car.cruise;
    let mustStop = false, remain = Infinity;
    if (car.state === 'toStop') {
      remain = car.seg.len - car.s;
      const sig = signalFor(car.dir);
      if (sig === 'R' || (sig === 'Y' && remain > 5)) mustStop = true;
      if (mustStop) target = Math.min(target, Math.max(0, remain * 1.3));
    }
    const accel = target > car.speed ? 3.5 : 7;
    car.speed += THREE.MathUtils.clamp(target - car.speed, -accel * dt, accel * dt);
    car.s += car.speed * dt;
    if (car.s >= car.seg.len) {
      if (mustStop) { car.s = car.seg.len; car.speed = 0; }
      else if (car.state === 'turn') {
        const B = car.turnNode, nd = car.turnDir;
        car.dir = nd; makeCarSegToStop(car, B, nd);
      } else decideTurn(car);
    }
    const p = segPoint(car.seg, Math.min(car.s, car.seg.len));
    car.obj.position.set(p.x, 0, p.z);
    car.obj.rotation.y = Math.atan2(p.dx, p.dz);
  }
}
window.__carDebug = () => cars.map(c => ({
  x: +c.obj.position.x.toFixed(1), z: +c.obj.position.z.toFixed(1),
  dir: c.dir, state: c.state, speed: +c.speed.toFixed(1),
}));
window.__signalDebug = () => ({ t: +simTime.toFixed(1), NS: signalFor('N'), EW: signalFor('E') });

/* ---------- pedestrians walking the sidewalks ---------- */
// phi = native forward offset: rotation.y = atan2(dx,dz) - phi faces the movement direction
const PEOPLE = [
  { path: 'assets/people/man-blue.glb', clip: 'andar', phi: 0, scale: 0.96 },
  { path: 'assets/people/man-red.glb', clip: 'andar', phi: 0, scale: 0.98 },
  { path: 'assets/people/woman-pink.glb', clip: 'andar', phi: 0, scale: 1.04 },
  { path: 'assets/people/woman-purple.glb', clip: 'andar', phi: 0, scale: 1.0 },
  { path: 'assets/people/oldman-hat.glb', clip: 'andar', phi: Math.PI, scale: 1.0 },
  { path: 'assets/people/worker.glb', clip: 'andar', phi: Math.PI, scale: 1.0 },
  { path: 'assets/people/kid.glb', clip: 'Walk', phi: Math.PI / 2, scale: 0.82 },
];
const walkers = [];
function blockRing(bc, br) {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  const x0 = Math.max(tx0 * TILE - 4.7, -65), x1 = Math.min(tx1 * TILE + 4.7, 65);
  const z0 = Math.max(tz0 * TILE - 4.7, -65), z1 = Math.min(tz1 * TILE + 4.7, 65);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}
async function buildWalkers() {
  // [personIdx, corners, dir(1=cw order / -1=reverse), speed, phase]
  const jobs = [
    [0, blockRing(1, 0), 1, 1.35, 0.0],
    [1, blockRing(0, 3), -1, 1.5, 0.3],
    [2, blockRing(2, 1), 1, 1.3, 0.5],   // around the park block
    [3, blockRing(3, 2), -1, 1.45, 0.1],
    [4, blockRing(2, 3), 1, 0.95, 0.6],
    [5, blockRing(3, 3), -1, 1.6, 0.2],
    [6, [[-10.2, -42.2], [10.2, -42.2], [10.2, -21.8], [-10.2, -21.8]], 1, 1.7, 0.0], // park inner loop
    [1, blockRing(1, 4), -1, 1.4, 0.45],
    [5, blockRing(0, 1), 1, 1.5, 0.7],
    [3, blockRing(4, 1), -1, 1.35, 0.15],
  ];
  for (const [pi, corners, dir, speed, phase] of jobs) {
    const spec = PEOPLE[pi];
    const gltf = await loadGltf(spec.path);
    const o = gltf.scene;
    o.scale.setScalar(spec.scale);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; } });
    scene.add(o);
    const mixer = new THREE.AnimationMixer(o);
    const clip = gltf.animations.find(a => a.name === spec.clip) || gltf.animations[0];
    const action = mixer.clipAction(clip);
    action.play();
    const pts = dir > 0 ? corners : [...corners].reverse();
    // perimeter + phase -> start segment/offset
    const segs = [];
    let total = 0;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i], b = pts[(i + 1) % pts.length];
      const len = Math.hypot(b[0] - a[0], b[1] - a[1]);
      segs.push({ a, b, len }); total += len;
    }
    let dist = phase * total, si = 0;
    while (dist > segs[si].len) { dist -= segs[si].len; si++; }
    walkers.push({ obj: o, mixer, action, spec, segs, si, s: dist, speed, angle: 0 });
  }
}
function updateWalkers(dt) {
  for (const w of walkers) {
    w.s += w.speed * dt;
    let seg = w.segs[w.si];
    while (w.s > seg.len) { w.s -= seg.len; w.si = (w.si + 1) % w.segs.length; seg = w.segs[w.si]; }
    const t = seg.len ? w.s / seg.len : 0;
    const x = seg.a[0] + (seg.b[0] - seg.a[0]) * t;
    const z = seg.a[1] + (seg.b[1] - seg.a[1]) * t;
    const dx = (seg.b[0] - seg.a[0]) / (seg.len || 1), dz = (seg.b[1] - seg.a[1]) / (seg.len || 1);
    w.obj.position.set(x, 0, z);
    const target = Math.atan2(dx, dz) - w.spec.phi;
    let diff = target - w.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    w.angle += diff * Math.min(1, dt * 8);
    w.obj.rotation.y = w.angle;
    w.action.timeScale = w.speed / 1.35;
    w.mixer.update(dt);
  }
}
window.__walkerDebug = () => walkers.map(w => ({
  x: +w.obj.position.x.toFixed(1), z: +w.obj.position.z.toFixed(1), rotY: +w.obj.rotation.y.toFixed(2),
}));

/* ---------- player character ---------- */
let player = null, mixer = null, actions = {}, currentAction = null;
const playerState = { pos: new THREE.Vector3(4, 0, 19.6), angle: Math.PI, speed: 0 };
window.__playerState = playerState; // verification hook (teleport / inspect)

async function buildPlayer() {
  const gltf = await loadGltf('assets/character/person.glb');
  player = gltf.scene;
  player.traverse(n => { if (/knife|crossbow|throwable/i.test(n.name)) n.visible = false; });
  const targetHeight = 1.75;
  const box = new THREE.Box3().setFromObject(player);
  player.scale.setScalar(targetHeight / (box.max.y - box.min.y));
  player.position.copy(playerState.pos);
  player.traverse(n => { if (n.isMesh) { n.castShadow = true; } });
  scene.add(player);
  mixer = new THREE.AnimationMixer(player);
  for (const clip of gltf.animations) {
    actions[clip.name] = mixer.clipAction(clip);
  }
  playAction('Idle');
}
function playAction(name) {
  const a = actions[name];
  if (!a || a === currentAction) return;
  a.reset().fadeIn(0.15).play();
  if (currentAction) currentAction.fadeOut(0.15);
  currentAction = a;
}

/* ---------- input: virtual joystick + keyboard ---------- */
const joy = { x: 0, y: 0, mag: 0 };
{
  const zone = document.getElementById('joy-zone');
  const knob = document.getElementById('joy-knob');
  const base = document.getElementById('joy-base');
  let pid = null, cx = 0, cy = 0;
  const R = 48;
  function center() {
    const r = base.getBoundingClientRect();
    return [r.left + r.width / 2, r.top + r.height / 2];
  }
  zone.addEventListener('pointerdown', e => {
    if (pid !== null) return;
    pid = e.pointerId; zone.setPointerCapture(pid);
    [cx, cy] = center(); move(e);
  });
  function move(e) {
    if (e.pointerId !== pid) return;
    let dx = e.clientX - cx, dy = e.clientY - cy;
    const d = Math.hypot(dx, dy);
    if (d > R) { dx *= R / d; dy *= R / d; }
    knob.style.transform = `translate(${dx}px, ${dy}px)`;
    const m = Math.min(d, R) / R;
    if (m < 0.12) { joy.x = joy.y = 0; joy.mag = 0; }
    else { joy.x = dx / R; joy.y = dy / R; joy.mag = m; }
  }
  zone.addEventListener('pointermove', move);
  const end = e => {
    if (e.pointerId !== pid) return;
    pid = null; joy.x = joy.y = 0; joy.mag = 0;
    knob.style.transform = 'translate(0px, 0px)';
  };
  zone.addEventListener('pointerup', end);
  zone.addEventListener('pointercancel', end);
}
const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; });
addEventListener('keyup', e => { keys[e.code] = false; });

function inputVector() {
  let x = joy.x, y = joy.y, mag = joy.mag;
  let kx = 0, ky = 0;
  if (keys.KeyA || keys.ArrowLeft) kx -= 1;
  if (keys.KeyD || keys.ArrowRight) kx += 1;
  if (keys.KeyW || keys.ArrowUp) ky -= 1;
  if (keys.KeyS || keys.ArrowDown) ky += 1;
  if (kx || ky) { const l = Math.hypot(kx, ky); x = kx / l; y = ky / l; mag = 1; }
  if (AUTOTEST) {
    const t = performance.now() / 1000 % 12;
    if (t < 4) { x = 0; y = -1; mag = 0.8; }
    else if (t < 8) { x = 1; y = 0; mag = 1; }
    else { x = -0.7; y = 0.7; mag = 0.6; }
  }
  return { x, y, mag };
}

/* ---------- main loop ---------- */
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
const posEl = document.getElementById('pos');
let frames = 0;
window.__perf = { calls: 0, tris: 0 };
window.__perfDebug = () => ({ ...window.__perf, cars: cars.length, walkers: walkers.length });

function tick() {
  requestAnimationFrame(tick);
  const frameDt = AUTOTEST ? 1 / 30 : Math.min(clock.getDelta(), 1.0);
  const steps = Math.max(1, Math.ceil(frameDt / (1 / 30)));
  const dt = frameDt / steps;
  for (let i = 0; i < steps; i++) stepFrame(dt);
  if (player && (frames & 15) === 0)
    posEl.textContent = `pos: x=${playerState.pos.x.toFixed(1)} z=${playerState.pos.z.toFixed(1)} speed=${playerState.speed.toFixed(1)}`;
  renderer.render(scene, camera);
  window.__perf.calls = renderer.info.render.calls;
  window.__perf.tris = renderer.info.render.triangles;
  frames++;
  if (frames === 30) window.__protoReady = true;
}

function stepFrame(dt) {
  simTime += dt;
  const { x, y, mag } = inputVector();

  updateTraffic(dt);
  updateWalkers(dt);

  if (player) {
    const maxSpeed = 5.2;
    const speed = mag * maxSpeed;
    playerState.speed = speed;
    if (mag > 0.01) {
      const vx = x * speed, vz = y * speed;
      playerState.pos.x = THREE.MathUtils.clamp(playerState.pos.x + vx * dt, -WORLD.x, WORLD.x);
      playerState.pos.z = THREE.MathUtils.clamp(playerState.pos.z + vz * dt, -WORLD.z, WORLD.z);
      const targetAngle = Math.atan2(vx, vz);
      let diff = targetAngle - playerState.angle;
      while (diff > Math.PI) diff -= Math.PI * 2;
      while (diff < -Math.PI) diff += Math.PI * 2;
      playerState.angle += diff * Math.min(1, dt * 12);
    }
    player.position.copy(playerState.pos);
    player.rotation.y = playerState.angle;
    if (speed < 0.15) playAction('Idle');
    else if (speed < 3.1) { playAction('Walking_A'); currentAction.timeScale = 0.7 + speed * 0.25; }
    else { playAction('Running_A'); currentAction.timeScale = 0.6 + speed * 0.14; }
    mixer.update(dt);
    growthSmooth += (growthT - growthSmooth) * (1 - Math.exp(-3 * dt));
    const co = camOffset();
    camTarget.set(playerState.pos.x, 0, playerState.pos.z);
    const desired = new THREE.Vector3(camTarget.x, co.height, camTarget.z + co.back);
    camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
    camera.lookAt(camTarget.x, 1.2, camTarget.z);
    if (TOPVIEW) { camera.position.set(0, 185, 0.01); camera.lookAt(0, 0, 0); }
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ---------- boot ---------- */
(async () => {
  try {
    await buildCity();
    await buildPlayer();
    await buildWalkers();
    const co0 = camOffset();
    camera.position.set(playerState.pos.x, co0.height, playerState.pos.z + co0.back);
    const el = document.getElementById('loading');
    el.style.opacity = '0';
    setTimeout(() => el.remove(), 600);
    tick();
  } catch (err) {
    document.getElementById('loading').textContent = '読み込みエラー: ' + err.message;
    console.error(err);
    window.__protoError = String(err && err.stack || err);
  }
})();
