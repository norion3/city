// City Prototype — CC0アセットで作る「リアル寄りの街並みを人物が歩く」技術試作
// Assets: Kenney City Kit / Nature Kit / Car Kit (CC0), KayKit Adventurers (CC0)
// See CREDITS.md for sources and licenses.
import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';

const TILE = 8;                 // Kenney city kits are built on a 1-unit grid -> 8m per tile
const WORLD = { x: 48, z: 40 }; // playable bounds (half extents)
const params = new URLSearchParams(location.search);
const AUTOTEST = params.has('autotest');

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
function place(model, x, z, rotY = 0, scale = TILE) {
  const o = model.clone(true);
  o.position.set(x, 0, z);
  o.rotation.y = rotY;
  o.scale.setScalar(scale);
  o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
  scene.add(o);
  return o;
}

/* ---------- city layout ---------- */
// tiles: roads run along tx=0 (vertical, world Z) and tz=0 (horizontal, world X)
const isRoad = (tx, tz) => tx === 0 || tz === 0;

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

  // pavement + roads
  for (let tx = -5; tx <= 5; tx++) for (let tz = -4; tz <= 4; tz++) {
    const x = tx * TILE, z = tz * TILE;
    if (tx === 0 && tz === 0) place(roadCross, x, z);
    else if ((tx === 0 && Math.abs(tz) === 1) || (tz === 0 && Math.abs(tx) === 1)) place(roadCrossing, x, z, tx === 0 ? 0 : Math.PI / 2);
    else if (tx === 0) place(roadStraight, x, z);
    else if (tz === 0) place(roadStraight, x, z, Math.PI / 2);
    else place(tileLow, x, z);
  }

  // commercial buildings (north blocks)
  const commercial = [skyC, bF, bA, bB, bD, skyA, bC, bE, bA, bF, bB, bD, bC, skyA, bE, bA];
  let ci = 0;
  for (const tz of [-2, -4]) for (const tx of [-4, -2, 2, 4]) {
    if (ci >= commercial.length) break;
    place(commercial[ci++], tx * TILE, tz * TILE, Math.PI); // face the road (south)
  }
  // a second inner row facing the vertical road
  place(bE, -2 * TILE, -3 * TILE, Math.PI / 2);
  place(bC, 2 * TILE, -3 * TILE, -Math.PI / 2);

  // suburban houses (south blocks), facing north toward the road
  const houses = [hA, hB, hC, hD, hE, hF, hB, hE, hA, hD, hC, hF];
  let hi = 0;
  for (const tz of [2, 4]) for (const tx of [-4, -2, 2, 4]) {
    if (tz === 4 && tx === 4) continue; // park corner
    if (hi >= houses.length) break;
    place(houses[hi++], tx * TILE, tz * TILE + 1.5, Math.PI);
    place(driveway, tx * TILE, (tz - 1) * TILE + 2.2, 0, TILE);
    place(fence, tx * TILE - 6.4, tz * TILE + 1.5, Math.PI / 2, TILE);
    place(fence, tx * TILE + 6.4, tz * TILE + 1.5, Math.PI / 2, TILE);
  }

  // street trees along sidewalks
  for (const tz of [-1, 1]) for (const tx of [-4, -3, -2, 2, 3, 4])
    place(Math.random() > 0.5 ? treeL : treeS, tx * TILE + 3, tz * TILE + (tz > 0 ? 3.4 : -3.4));
  for (const tx of [-1, 1]) for (const tz of [-3, -2, 2, 3])
    place(Math.random() > 0.5 ? treeS : treeL, tx * TILE + (tx > 0 ? 3.4 : -3.4), tz * TILE - 3);

  // park corner (SE): nature trees on grass
  for (const [px, pz] of [[30, 28], [38, 34], [26, 36], [40, 26], [34, 31]])
    place(Math.random() > 0.5 ? treeDef : treeDet, px, pz, Math.random() * 6.28, 3.4);

  // street lights
  for (const tz of [-3, -1, 1, 3]) {
    place(lightSq, -3.6, tz * TILE, Math.PI / 2);
    place(lightSq, 3.6, tz * TILE, -Math.PI / 2);
  }
  for (const tx of [-3, 3]) {
    place(lightCv, tx * TILE, -3.6, Math.PI);
    place(lightCv, tx * TILE, 3.6, 0);
  }
  // traffic lights at the intersection corners
  place(traffic, -4.6, -4.6, Math.PI * 0.75);
  place(traffic, 4.6, -4.6, Math.PI * 0.25);
  place(traffic, -4.6, 4.6, -Math.PI * 0.25);
  place(traffic, 4.6, 4.6, -Math.PI * 0.75);

  // cars: parked along roads + a couple on the road
  const CAR = 1.7;
  place(sedan, 2.7, -20, 0, CAR);
  place(taxi, 2.7, -30, 0, CAR);
  place(suv, -2.7, 18, Math.PI, CAR);
  place(van, -2.7, 28, Math.PI, CAR);
  place(hatch, -20, 2.7, Math.PI / 2, CAR);
  place(delivery, 22, -2.7, -Math.PI / 2, CAR);
  place(police, -1.8, -14, 0, CAR);   // driving lane (vertical road)
  place(sedan, 1.8, 22, Math.PI, CAR); // driving lane (vertical road, opposite)
}

/* ---------- character ---------- */
let player = null, mixer = null, actions = {}, currentAction = null;
const playerState = { pos: new THREE.Vector3(10, 0, 12), angle: Math.PI, speed: 0 };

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
  const dt = AUTOTEST ? 1 / 30 : Math.min(clock.getDelta(), 0.05);
  const { x, y, mag } = inputVector();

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
    if ((frames & 15) === 0)
      posEl.textContent = `pos: x=${playerState.pos.x.toFixed(1)} z=${playerState.pos.z.toFixed(1)} speed=${speed.toFixed(1)}`;
  }
  renderer.render(scene, camera);
  frames++;
  if (frames === 30) window.__protoReady = true;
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
