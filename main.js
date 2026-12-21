// City Prototype — CC0アセットで作る「リアル寄りの街並みを人物が歩く」技術試作
// Assets: Kenney City Kit / Nature Kit / Car Kit (CC0), KayKit Adventurers (CC0)
// See CREDITS.md for sources and licenses.
//
// v2: 道路をグリッド状に正しく接続し直し、車が左側通行で自動走行する交通システムを追加。
//   - Kenney road-straight はネイティブで「東西方向（ローカルX軸）」の道路。
//     南北の道路には rotY=90° が必要（v1 は回転が逆で道路が途切れて見えた）。
//   - 道路タイルの断面: 歩道0.8m | 暗色帯0.8m | 車道4.8m（対面2車線・車線中心 ±1.2m）| 暗色帯 | 歩道
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TILE = 8;                 // Kenney city kits are built on a 1-unit grid -> 8m per tile
const WORLD = { x: 48, z: 40 }; // playable bounds (half extents)
const params = new URLSearchParams(location.search);
const AUTOTEST = params.has('autotest');
const TOPVIEW = params.has('topview'); // diagnostic: fixed top-down camera for layout checks

// deterministic hash noise for layout variety (same layout every load)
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
window.__renderer = renderer; // for prototype diagnostics

const scene = new THREE.Scene();
// gradient sky (canvas texture)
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
scene.fog = new THREE.Fog(0xc4d6e4, 90, 220);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.1, 500);
window.__camera = camera; // for prototype diagnostics (top-down checks)

const hemi = new THREE.HemisphereLight(0xbfd6e8, 0x53614a, 0.9);
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
sun.position.set(-35, 55, -25);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
sun.shadow.camera.left = -70; sun.shadow.camera.right = 70;
sun.shadow.camera.top = 70; sun.shadow.camera.bottom = -70;
sun.shadow.camera.far = 180;
sun.shadow.bias = -0.0006;
scene.add(sun);

/* ---------- ground (grass) ---------- */
{
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(400, 400),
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
// GLB はテクスチャ埋め込み済みで自己完結している (tools/embed_and_b64.mjs)。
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

/* ---------- road network definition (shared by layout & traffic) ---------- */
// tile coords of the road lines; world coords = tile * TILE
const ROAD_TX = [-3, 0, 3];            // vertical roads   -> world x = -24, 0, 24
const ROAD_TZ = [-2, 0, 2];            // horizontal roads -> world z = -16, 0, 16
const ROAD_XS = ROAD_TX.map(t => t * TILE);
const ROAD_ZS = ROAD_TZ.map(t => t * TILE);
const isRoadTX = tx => ROAD_TX.includes(tx);
const isRoadTZ = tz => ROAD_TZ.includes(tz);

/* ---------- city layout ---------- */
async function buildCity() {
  const [roadStraight, roadCross, roadCrossing, tileLow, lightSq, lightCv, traffic,
    bA, bB, bC, bD, bE, bF, skyA, skyC,
    hA, hB, hC, hD, hE, hF, driveway, fence, treeL, treeS,
    sedan, taxi, suv, van, hatch, police, delivery,
    treeDef, treeDet] = await Promise.all([
    'assets/roads/road-straight.glb', 'assets/roads/road-crossroad.glb', 'assets/roads/road-crossing.glb',
    'assets/roads/tile-low.glb', 'assets/roads/light-square.glb', 'assets/roads/light-curved.glb',
    'assets/roads/traffic-light.glb',
    'assets/buildings/building-a.glb', 'assets/buildings/building-b.glb', 'assets/buildings/building-c.glb',
    'assets/buildings/building-d.glb', 'assets/buildings/building-e.glb', 'assets/buildings/building-f.glb',
    'assets/buildings/building-skyscraper-a.glb', 'assets/buildings/building-skyscraper-c.glb',
    'assets/houses/building-type-a.glb', 'assets/houses/building-type-b.glb', 'assets/houses/building-type-c.glb',
    'assets/houses/building-type-d.glb', 'assets/houses/building-type-e.glb', 'assets/houses/building-type-f.glb',
    'assets/houses/driveway-short.glb', 'assets/houses/fence-low.glb',
    'assets/houses/tree-large.glb', 'assets/houses/tree-small.glb',
    'assets/cars/sedan.glb', 'assets/cars/taxi.glb', 'assets/cars/suv.glb', 'assets/cars/van.glb',
    'assets/cars/hatchback-sports.glb', 'assets/cars/police.glb', 'assets/cars/delivery.glb',
    'assets/nature/tree_default.glb', 'assets/nature/tree_detailed.glb',
  ].map(loadModel));

  const PARK = (tx, tz) => tx >= 4 && tz >= 3; // SE block stays a grass park

  /* ----- road + pavement tiles ----- */
  for (let tx = -5; tx <= 5; tx++) for (let tz = -4; tz <= 4; tz++) {
    const x = tx * TILE, z = tz * TILE;
    const vRoad = isRoadTX(tx), hRoad = isRoadTZ(tz);
    if (vRoad && hRoad) {
      place(roadCross, x, z, 0, TILE, false);
    } else if (vRoad) {
      // north-south road: the straight piece runs along local X, so rotate 90°
      const nearCross = isRoadTZ(tz - 1) || isRoadTZ(tz + 1);
      place(nearCross ? roadCrossing : roadStraight, x, z, Math.PI / 2, TILE, false);
    } else if (hRoad) {
      const nearCross = isRoadTX(tx - 1) || isRoadTX(tx + 1);
      place(nearCross ? roadCrossing : roadStraight, x, z, 0, TILE, false);
    } else if (!PARK(tx, tz)) {
      place(tileLow, x, z, 0, TILE, false);
    }
  }

  /* ----- buildings (north blocks) & houses (south blocks) ----- */
  const commercial = [skyC, bF, bA, bB, bD, skyA, bC, bE, bA, bF, bB, bD, bC, skyA, bE, bA, bD, bB, skyC, bF, bC, bE, bA, bD];
  const houses = [hA, hB, hC, hD, hE, hF, hB, hE, hA, hD, hC, hF, hE, hA, hF, hC, hB, hD, hA, hE];
  let ci = 0, hi = 0;
  for (let tx = -5; tx <= 5; tx++) for (let tz = -4; tz <= 4; tz++) {
    if (isRoadTX(tx) || isRoadTZ(tz) || PARK(tx, tz)) continue;
    const x = tx * TILE, z = tz * TILE;
    if (tz < 0) {
      // commercial buildings: fronts face +Z (south), toward the road rows below them
      place(commercial[ci++ % commercial.length], x, z, Math.PI);
    } else if (tz === 1) {
      // houses between the z=0 and z=16 roads: front (+Z native) faces the z=16 road
      place(houses[hi++ % houses.length], x, z + 0.8, 0, 6.2);
      place(driveway, x, z + 3.6, 0, TILE);
      place(fence, x - 4.9, z + 0.8, Math.PI / 2, TILE);
      place(fence, x + 4.9, z + 0.8, Math.PI / 2, TILE);
    } else {
      // houses south of the z=16 road: front faces -Z (north) toward that road
      place(houses[hi++ % houses.length], x, z + 0.8, Math.PI, 6.2);
      place(driveway, x, z - 3.4, 0, TILE);
      place(fence, x - 4.9, z + 0.8, Math.PI / 2, TILE);
      place(fence, x + 4.9, z + 0.8, Math.PI / 2, TILE);
    }
  }

  /* ----- park (SE block): nature trees on grass ----- */
  for (const [px, pz] of [[30, 26], [38, 25], [42, 31], [27, 34], [35, 33], [31, 38], [41, 38], [45, 27]])
    place(hash2(px, pz) > 0.5 ? treeDef : treeDet, px, pz, hash2(pz, px) * 6.28, 3.4);

  /* ----- street trees on sidewalks of straight road tiles ----- */
  for (let tx = -5; tx <= 5; tx++) for (let tz = -4; tz <= 4; tz++) {
    const vRoad = isRoadTX(tx) && !isRoadTZ(tz), hRoad = isRoadTZ(tz) && !isRoadTX(tx);
    if (!vRoad && !hRoad) continue;
    if (isRoadTZ(tz - 1) || isRoadTZ(tz + 1) || isRoadTX(tx - 1) || isRoadTX(tx + 1)) continue; // keep crossings clear
    const r = hash2(tx * 3 + 40, tz * 7 + 9);
    if (r > 0.55) continue;
    const m = r > 0.27 ? treeL : treeS, side = hash2(tz, tx) > 0.5 ? 3.55 : -3.55;
    if (vRoad) place(m, tx * TILE + side, tz * TILE + (hash2(tx, tz * 5) - 0.5) * 3);
    else place(m, tx * TILE + (hash2(tx * 5, tz) - 0.5) * 3, tz * TILE + side);
  }

  /* ----- street lights (arm reaches over the road) ----- */
  for (const X of ROAD_XS) for (const z of [-32, -8, 8, 32]) {
    place(lightSq, X - 3.6, z, -Math.PI / 2);
    place(lightSq, X + 3.6, z, Math.PI / 2);
  }
  for (const Z of ROAD_ZS) for (const x of [-36, -12, 12, 36]) {
    place(lightCv, x, Z - 3.6, Math.PI);
    place(lightCv, x, Z + 3.6, 0);
  }

  /* ----- traffic lights at every intersection corner ----- */
  for (const X of ROAD_XS) for (const Z of ROAD_ZS) {
    place(traffic, X - 4.7, Z - 4.7, Math.PI * 0.75);
    place(traffic, X + 4.7, Z - 4.7, Math.PI * 0.25);
    place(traffic, X - 4.7, Z + 4.7, -Math.PI * 0.25);
    place(traffic, X + 4.7, Z + 4.7, -Math.PI * 0.75);
  }

  /* ----- parked cars (on the dark kerb band, offset ±2.8 from road centre) ----- */
  const carModels = [sedan, taxi, suv, van, hatch, police, delivery];
  const parked = [
    // vertical roads: [x, z, rotY]
    [-24 - 2.8, -36, Math.PI], [-24 + 2.8, 36, 0], [0 - 2.8, 32, Math.PI], [24 + 2.8, -36, 0], [24 - 2.8, 28, Math.PI],
    // horizontal roads: [x, z, rotY]
    [-40, -16 + 2.8, Math.PI / 2], [40, 0 - 2.8, -Math.PI / 2], [-38, 16 - 2.8, Math.PI / 2], [36, 16 + 2.8, -Math.PI / 2],
  ];
  parked.forEach(([px, pz, ry], i) => place(carModels[i % carModels.length], px, pz, ry, 1.45));

  /* ----- moving traffic ----- */
  initTraffic(carModels);
}

/* ---------- traffic: cars driving the network (left-hand traffic) ---------- */
const LANE = 1.2;      // lane centre offset from road centre
const STOP_D = 5.4;    // stop line distance from intersection centre (intersection half-size is 4)
const DIRS = { E: { x: 1, z: 0 }, W: { x: -1, z: 0 }, S: { x: 0, z: 1 }, N: { x: 0, z: -1 } };
const REV = { E: 'W', W: 'E', S: 'N', N: 'S' };
const NODES = [];
for (let j = 0; j < 3; j++) for (let i = 0; i < 3; i++) NODES.push({ i, j, x: ROAD_XS[i], z: ROAD_ZS[j] });
function neighborNode(node, dir) {
  const d = DIRS[dir], i = node.i + d.x, j = node.j + d.z;
  return (i < 0 || i > 2 || j < 0 || j > 2) ? null : NODES[j * 3 + i];
}
// lane position at signed distance `dist` from node centre, travelling `dir` (left-hand traffic)
function lanePoint(node, dir, dist) {
  const d = DIRS[dir];
  const ox = dir === 'S' ? LANE : dir === 'N' ? -LANE : 0;
  const oz = dir === 'E' ? -LANE : dir === 'W' ? LANE : 0;
  return { x: node.x + d.x * dist + ox, z: node.z + d.z * dist + oz };
}

/* signals: all intersections share one cycle. NS green 0-9s, NS yellow 9-10.5, EW green 10.5-19, EW yellow 19-20 */
const SIG_CYCLE = 20;
let simTime = 0;
function signalFor(dir) {
  const p = simTime % SIG_CYCLE, ns = dir === 'N' || dir === 'S';
  if (ns) return p < 9 ? 'G' : p < 10.5 ? 'Y' : 'R';
  return p < 10.5 ? 'R' : p < 19 ? 'G' : 'Y';
}

/* path segments: straight lines and quadratic-bezier turns, arc-length parametrised */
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
  // bezier: walk the sampled polyline to distance s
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
  // line from the exit point of fromNode to the stop line of the next intersection
  const next = neighborNode(fromNode, dir);
  car.seg = lineSeg(lanePoint(fromNode, dir, STOP_D), lanePoint(next, dir, -STOP_D));
  car.s = 0; car.state = 'toStop'; car.endNode = next; car.dir = dir;
}
function decideTurn(car) {
  // car is stopped/at the stop line of car.endNode, heading car.dir -> build the next segment
  const B = car.endNode, dir = car.dir;
  const exits = Object.keys(DIRS).filter(d => neighborNode(B, d) && d !== REV[dir]);
  const nd = exits[Math.floor(Math.random() * exits.length)];
  if (nd === dir) { makeCarSegToStop(car, B, dir); return; }
  // turn: bezier from stop line of B (arrival lane) to exit point of B (departure lane)
  const p0 = lanePoint(B, dir, -STOP_D);
  const p2 = lanePoint(B, nd, STOP_D);
  const dIn = DIRS[dir], dOut = DIRS[nd];
  // control point = intersection of the two lane lines
  const rx = p2.x - p0.x, rz = p2.z - p0.z;
  const det = dIn.x * dOut.z - dIn.z * dOut.x;
  const t = (rx * dOut.z - rz * dOut.x) / det;
  const c = { x: p0.x + dIn.x * t, z: p0.z + dIn.z * t };
  car.seg = bezSeg(p0, c, p2);
  car.s = 0; car.state = 'turn'; car.turnNode = B; car.turnDir = nd;
}
function initTraffic(carModels) {
  // spread 8 cars over the directed edges of the 3x3 intersection graph
  const edges = [];
  for (const n of NODES) for (const d of Object.keys(DIRS)) if (neighborNode(n, d)) edges.push([n, d]);
  const picks = [0, 3, 6, 9, 12, 14, 17, 21];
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

/* ---------- character ---------- */
let player = null, mixer = null, actions = {}, currentAction = null;
const playerState = { pos: new THREE.Vector3(10, 0, 12.6), angle: Math.PI, speed: 0 };

async function buildPlayer() {
  const gltf = await loadGltf('assets/character/person.glb');
  player = gltf.scene;
  // hide held weapons (fantasy pack props)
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
const joy = { x: 0, y: 0, mag: 0 }; // x: right+, y: down+ (screen space)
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
  if (AUTOTEST) { // scripted walk: north, then east, then south-west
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

function tick() {
  requestAnimationFrame(tick);
  // Advance game time by real elapsed time, split into substeps of at most
  // 1/30s. Previously dt was clamped to 0.05s per rendered frame, so below
  // 20fps the whole simulation (cars, signals) ran in slow motion — at a few
  // fps the cars looked completely stopped. One frame now advances at most
  // 1s of game time, so returning from a background tab causes no big jump.
  const frameDt = AUTOTEST ? 1 / 30 : Math.min(clock.getDelta(), 1.0);
  const steps = Math.max(1, Math.ceil(frameDt / (1 / 30)));
  const dt = frameDt / steps;
  for (let i = 0; i < steps; i++) stepFrame(dt);
  if (player && (frames & 15) === 0)
    posEl.textContent = `pos: x=${playerState.pos.x.toFixed(1)} z=${playerState.pos.z.toFixed(1)} speed=${playerState.speed.toFixed(1)}`;
  renderer.render(scene, camera);
  frames++;
  if (frames === 30) window.__protoReady = true;
}

function stepFrame(dt) {
  simTime += dt;
  const { x, y, mag } = inputVector();

  updateTraffic(dt);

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
    // animation state
    if (speed < 0.15) playAction('Idle');
    else if (speed < 3.1) { playAction('Walking_A'); currentAction.timeScale = 0.7 + speed * 0.25; }
    else { playAction('Running_A'); currentAction.timeScale = 0.6 + speed * 0.14; }
    mixer.update(dt);
    // camera follow (fixed angle, slightly above and behind)
    camTarget.set(playerState.pos.x, 0, playerState.pos.z);
    const desired = new THREE.Vector3(camTarget.x, 11.5, camTarget.z + 13.5);
    camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
    camera.lookAt(camTarget.x, 1.2, camTarget.z);
    if (TOPVIEW) { camera.position.set(0, 135, 0.01); camera.lookAt(0, 0, 0); }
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
    camera.position.set(playerState.pos.x, 11.5, playerState.pos.z + 13.5);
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
