// City Prototype v4.3 — CC0アセットで作る街並み試作（Hole.io 風ゲームの土台）
// v4.3 (実機フィードバック第2弾):
//   - 住宅の柵 (fence-low) と driveway が EDIBLE_DEFS 未登録で吸い込めなかった
//     問題を修正（配置物全点検で未登録はこの2件のみ。道路/小道/安全マット等の
//     地面系は従来どおり装飾）。柵は長物として size/len を分けて登録
//   - 落下モーション再調整: 支点を「穴の縁」から「対象自身の穴側の足元端」に
//     変更（従来は支点が対象の外にあり、持ち上がってから沈む＝吸い込まれる
//     見え方だった）。家/ビルの最大傾斜を拡大し、沈下開始を遅らせて加速沈下に。
//     フェーズA（引っかかり）の間は穴の現在位置へ倒れ方向を合わせ直し、
//     穴が離れたら落下を取りやめる（対象だけが残って沈む違和感の対策）
//   - 成長を緩やかに: 増分係数 EAT_C を 1.65 → 0.82 に半減（到達個数は約2倍）。
//     あわせて表示直径を目標値へ指数イージングで追従させ、1個ごとの段階的な
//     直径の跳ねをなくした
// v4.2 (品質改善: 本家 Hole.io 分析＋全コード監査に基づく修正):
//   - 車が落ちないバグ修正: 補充された車・歩行者の edible state を idle へ復帰
//     （従来は gone のままで生涯1回しか吸えなかった）。判定を中心点のみから
//     フットプリント重なりへ変更し、車のサイズ表を実寸（幅・長さ）へ是正
//   - 落下モーションを本家式に作り替え: 縮小・吸い寄せを廃止し、「縁で引っか
//     かって揺れる → 縁を支点に傾倒 → 滑り込み → 地面下へ加速しながら沈む」
//   - 穴の見た目を本家式に: 真っ黒ベタ＋青リングのみ。道路上面 (y=0.16) と
//     rim が同一平面で起きていた z-fighting と層の埋没を解消し、穴の高さを
//     地面種別（道路/公園）に追従させた
//   - カメラを穴直径の関数（距離 ∝ 直径^0.62）にし、最大サイズでも穴が
//     画面幅の約半分以下に収まるようにした。影カメラも穴に追従
// v4.1 (実機フィードバック修正):
//   - ジョイスティック受付が旧 index.html の固定サイズ指定で 190x190 に潰れて
//     いた問題を修正（zone を明示的に全画面化）。Pointer Events が発火しない
//     WebView 向けに Touch Events フォールバックを追加
//   - 穴の視認性を強化（明色アウトライン＋グラデーション内側＋影）。スポーンを
//     建物に隠れない交差点中心 (16,16) へ移動
//   - 画面の文字表示を全廃（HUD/座標/ヒント/ローディング文言を削除、
//     ローディングはスピナーのみ）
//   - 吸い込み演出を増分積算から開始姿勢ベースの絶対補間に作り替え
//
// Assets: Kenney (CC0), KayKit (CC0), Kayque (CC0), 3dassets.dev (CC0),
//         agentonair (CC0), Left It Running (CC0), Vinish.Dev (CC BY 4.0) — see CREDITS.md
//
// v4 (フェーズ2): プレイヤーを人物から「成長する穴」に作り替え。
//   - 操作はフローティングジョイスティック（画面のどこを触ってもそこが起点）＋
//     全方向アナログ（方向補正なし、倒し量で速度可変）
//   - 配置物にサイズを持たせ、中心が穴の範囲内＆サイズ≦穴直径で吸い込み。
//     吸うほど穴の面積が増えて成長し、最終的にビルも吸える（直径 1.6m → 26m）
//   - 建物は InstancedMesh から個別オブジェクト化（ジオメトリ/マテリアル共有）
//   - 走行車・歩行者は吸われるとマップ端から補充される（テスト版仕様）
//   - 本体が必要な DOM は main.js 自身が生成する（gravity_loader.html 経由の
//     dynamic import でも index.html 単体でも起動可能に）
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
const WORLD = { x: 130, z: 130 }; // playable bounds (half extents) — v5: マップ4倍 (約272m四方)
const params = new URLSearchParams(location.search);
const AUTOTEST = params.has('autotest');
const TOPVIEW = params.has('topview');
const GROWTH_PARAM = parseFloat(params.get('growth')); // camera test hook: ?growth=0..1

const hash2 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

/* ---------- DOM self-generation (ローダー対応) ---------- */
// gravity_loader.html 経由の dynamic import では index.html 側の DOM が存在しない
// ため、必要な要素は main.js 自身が生成する（既にあれば再利用する）。
function ensureDom() {
  if (!document.getElementById('city-proto-style')) {
    const st = document.createElement('style');
    st.id = 'city-proto-style';
    st.textContent = `
      html, body { margin:0; padding:0; height:100%; overflow:hidden; background:#0b1020;
        font-family:-apple-system,"Hiragino Sans","Noto Sans JP",sans-serif;
        -webkit-user-select:none; user-select:none; -webkit-tap-highlight-color:transparent; }
      #app { position:fixed; inset:0; }
      #app canvas { display:block; }
      #joy-zone { position:fixed; left:0; top:0; right:0; bottom:0; width:auto; height:auto;
        z-index:15; touch-action:none; }
      #loading { position:fixed; inset:0; display:flex; align-items:center; justify-content:center;
        background:#0b1020; z-index:20; transition:opacity .5s; }
      #loading .spin { width:34px; height:34px; border-radius:50%;
        border:3px solid rgba(255,255,255,.18); border-top-color:rgba(255,255,255,.75);
        animation:citySpin .8s linear infinite; }
      @keyframes citySpin { to { transform:rotate(360deg); } }`;
    document.head.appendChild(st);
  }
  const mk = (id, parent, html) => {
    let el = document.getElementById(id);
    if (!el) {
      el = document.createElement('div');
      el.id = id;
      if (html) el.innerHTML = html;
      (parent || document.body).appendChild(el);
    }
    return el;
  };
  // 旧バージョンの文字表示要素が残っていたら取り除く（画面に文字は出さない）
  for (const id of ['hud', 'hint', 'pos']) {
    const el = document.getElementById(id);
    if (el) el.remove();
  }
  const app = mk('app');
  // フローティングジョイスティック: 受付は全画面、ベース/ノブはタッチ位置に出現する。
  // width/height を auto に戻すこと（旧 index.html の固定サイズ指定が残ると
  // inset:0 でも 190x190 に潰れて全画面で受け付けなくなるため）。
  const zone = mk('joy-zone');
  Object.assign(zone.style, {
    position: 'fixed', left: '0', top: '0', right: '0', bottom: '0',
    width: 'auto', height: 'auto', zIndex: '15', touchAction: 'none',
  });
  const base = mk('joy-base', zone);
  Object.assign(base.style, {
    position: 'fixed', width: '120px', height: '120px', borderRadius: '50%',
    background: 'rgba(255,255,255,.10)', border: '2px solid rgba(255,255,255,.35)',
    boxShadow: '0 2px 10px rgba(0,0,0,.35) inset', pointerEvents: 'none',
    transform: 'translate(-50%,-50%)', display: 'none', zIndex: '16',
  });
  const knob = mk('joy-knob', zone);
  Object.assign(knob.style, {
    position: 'fixed', width: '52px', height: '52px', borderRadius: '50%',
    background: 'rgba(255,255,255,.55)', border: '2px solid rgba(255,255,255,.8)',
    boxShadow: '0 2px 8px rgba(0,0,0,.4)', pointerEvents: 'none',
    transform: 'translate(-50%,-50%)', display: 'none', zIndex: '17',
  });
  // ローディングは文字なし（スピナーのみ）
  const loading = mk('loading', null, '<div class="spin"></div>');
  loading.textContent = '';
  const spin = document.createElement('div');
  spin.className = 'spin';
  loading.appendChild(spin);
  return { app, loading };
}
const DOM = ensureDom();

/* ---------- renderer / scene / camera ---------- */
const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
renderer.setSize(innerWidth, innerHeight);
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.05;
DOM.app.appendChild(renderer.domElement);
window.__renderer = renderer;

const scene = new THREE.Scene();
window.__scene = scene;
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
scene.fog = new THREE.Fog(0xc4d6e4, 200, 720);

const camera = new THREE.PerspectiveCamera(50, innerWidth / innerHeight, 0.5, 900);
window.__camera = camera;

/* ---------- camera: 距離は穴の直径の関数 ---------- */
// v4.2: 旧 B→C プリセット補間は距離が最大でも +30% しか増えず、直径 16.25 倍に
// 全く追いつかなかった（監査 H4）。本家分析の画面占有率（画面幅に対する穴直径:
// 小 ~18% → 大 ~40% 台）を目安に、距離 = 21 × (直径/1.6)^0.62 で引く。
// 縦持ち (横FOV 約24°) では占有率は直径 1.6m で約18%、26m で約45〜50% になる。
// 仰角は従来の B と同じ比率 (height:back = 2:1) を保つ。
// growthT / growthSmooth は穴の最大速度や FOV 微調整に使う成長度として維持する。
// テスト用フック:
//   URL ?growth=0..1 で初期の穴サイズを指定 / window.__setGrowthT(t) で穴サイズ経由で変更
//   window.__growthDebug() で { target, smooth } を取得
let growthT = 0;        // 穴の直径から毎フレーム算出される目標値
let growthSmooth = 0;   // 補間後の値 (t の変化にイージングで追従)
window.__growthDebug = () => ({ target: growthT, smooth: +growthSmooth.toFixed(3) });
const CAM_DIST_MIN = 21, CAM_DIST_MAX = 120;
function camDistFor(d) {
  return THREE.MathUtils.clamp(21 * Math.pow(Math.max(d, 1.6) / 1.6, 0.62), CAM_DIST_MIN, CAM_DIST_MAX);
}
let camDistSmooth = CAM_DIST_MIN; // イージング後のカメラ距離
function camOffset() {
  // 距離から height/back を 2:1 比率で配分（距離 = sqrt(h^2+b^2)）
  return { height: camDistSmooth * 0.894, back: camDistSmooth * 0.447 };
}

const hemi = new THREE.HemisphereLight(0xbfd6e8, 0x53614a, 1.0); // v5: 高層の影で区画が沈まないよう微増
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
sun.position.set(-50, 80, -35);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// v4.2: 影範囲は穴の周囲 ±62m に絞り、位置は穴に追従させる（stepFrame 内）。
// 街全体 ±92m だと 1テクセル約9cm で粗く、チラつきの一因だった（監査 M2/H3）。
sun.shadow.camera.left = -62; sun.shadow.camera.right = 62;
sun.shadow.camera.top = 62; sun.shadow.camera.bottom = -62;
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
  // v5: push 1回あたりの上限 (~1.4MB) を超える .b64 は分割ファイル
  // (<path>.b64.0, .1, ...) で配置し、ここで連結して復元する
  let b64;
  if (res.ok) {
    b64 = (await res.text()).trim();
  } else {
    const parts = [];
    for (let i = 0; ; i++) {
      const pr = await fetch(`${path}.b64.${i}`);
      if (!pr.ok) break;
      parts.push((await pr.text()).trim());
    }
    if (!parts.length) throw new Error(`asset fetch failed: ${path}.b64 (${res.status})`);
    b64 = parts.join('');
  }
  // v4.2: 1文字ずつの変換ループをやめ、チャンク単位で atob + ネイティブ変換する
  const bytes = new Uint8Array(Math.floor(b64.length * 3 / 4));
  let off = 0;
  const CH = 1 << 20;
  for (let i = 0; i < b64.length; i += CH) {
    const bin = atob(b64.slice(i, i + CH));
    bytes.set(Uint8Array.from(bin, c => c.charCodeAt(0)), off);
    off += bin.length;
  }
  return loader.parseAsync(bytes.buffer.slice(0, off), '');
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

/* ---------- swallowables (吸い込み対象) ---------- */
// モデルごとの「おおよその幅 (scale=1 時, m)」と種別。実効サイズ = base × 配置 scale。
// kind: prop=小物(速い) / mid=中物 / car=車両 / house=家 / building=ビル(重くゆっくり)
// ここに無いモデルは装飾（吸い込めない）。建物系は indiv:true で個別オブジェクト化する。
const EDIBLE_DEFS = new Map(); // modelKey -> { size, kind, indiv? }
function defEdibles(M) {
  // size = 幅（穴に収まるかの判定用）, len = 長辺（フットプリント重なり判定用）。
  // どちらも scale=1 時の値で、実効値は配置 scale との積（監査 H2 で実寸に是正）
  const P = (k, size, kind = 'prop', len) => EDIBLE_DEFS.set(M[k], { size, kind, len: len || size });
  const B = (k, size, kind = 'building', len) => EDIBLE_DEFS.set(M[k], { size, kind, indiv: true, len: len || size });
  // street props / small items (metre scale)
  P('mailbox', 0.7); P('aoMailbox', 0.7); P('postBox', 0.6);
  P('parkBench', 1.8); P('pBench', 1.8); P('rBench', 1.8); P('aoBench', 1.8);
  P('hydrant', 0.5); P('trashBin', 0.6); P('pLitter', 0.5); P('dogBin', 0.5);
  P('vLitter', 0.55); P('wheelie', 0.7); P('wheelBin', 0.9); P('vDumpster', 1.6, 'mid');
  P('phoneBooth', 1.1); P('aoPhone', 1.1); P('busShelter', 3.6, 'mid');
  P('cone', 0.4); P('coneS', 0.3); P('parkMeter', 0.35); P('vParkMeter', 0.35);
  P('shopCart', 0.9); P('bikeRack', 1.6); P('pBikeRack', 1.6);
  P('bollard', 0.35); P('pBollard', 0.35); P('vBollard', 0.35);
  P('stopSign', 0.5); P('planter', 1.4); P('potPlant', 0.5); P('ceramicPot', 0.45);
  P('hedgeLong', 2.4, 'mid'); P('bush', 1.1); P('flowerBush', 1.0); P('clump', 1.2);
  P('shrub', 1.0); P('hedge', 2.0, 'mid'); P('flowerBed', 2.2, 'mid');
  P('magStand', 2.2, 'mid'); P('popcorn', 1.6); P('foodCart', 2.2, 'mid');
  P('noodleCart', 2.0, 'mid'); P('pole', 0.4); P('totem', 0.8); P('crate', 1.0);
  P('warnSign', 0.7); P('aoNews', 1.6); P('aoBusSign', 0.5); P('aoJersey', 2.0, 'mid');
  P('aoSandbags', 1.4); P('aoPsign', 0.5); P('vending', 1.0); P('scooter', 0.9);
  P('moped', 1.6); P('bicycle', 1.4); P('cat', 0.5); P('cafeTables', 2.2, 'mid');
  P('newsStand', 2.4, 'mid'); P('dumpC', 0.9, 'mid'); P('dumpO', 0.9, 'mid');
  // park equipment
  P('swing', 3.0, 'mid'); P('swing2', 3.0, 'mid'); P('slide', 3.2, 'mid');
  P('seesaw', 2.4, 'mid'); P('roundabout', 2.0, 'mid'); P('monkey', 3.0, 'mid');
  P('climb', 2.6, 'mid'); P('rope', 2.6, 'mid'); P('rocker', 1.0); P('springDuck', 0.9);
  P('sandpit', 2.6, 'mid'); P('picnic', 2.0, 'mid'); P('pLamp', 0.4); P('notice', 1.2);
  P('pergola', 4.0, 'mid'); P('fountain', 3.0, 'mid'); P('pondEdge', 1.2);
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
  // parked vehicles (走行車も同じ表を使う。幅・長さは GLB 実測値、scale=1 時)
  P('truckCargo', 1.1, 'car', 1.17); P('truckGreen', 1.1, 'car', 1.64);
  P('sedan', 1.5, 'car', 2.55); P('taxi', 1.5, 'car', 2.75); P('van', 1.5, 'car', 2.75);
  P('police', 1.5, 'car', 2.9); P('delivery', 1.5, 'car', 3.25);
  P('suv', 1.5, 'car', 2.6); P('hatch', 1.45, 'car', 2.5);
  // buildings: 1軒ずつ個別管理して吸い込めるようにする
  for (const k of ['bA', 'bB', 'bC', 'bD', 'bE', 'bF']) B(k, 1.6);
  B('skyA', 2.0); B('skyC', 2.0);
  // v5 追加分: vinApt は実メートル寸法 (01: 幅14.7×奥行13.6 / 02: 11.2×12.6)。
  // ao 系は高さ1.0正規化モデルなので scale=1 時の寸法で定義し、配置 scale で実寸化する
  B('vinApt1', 13.6, 'building', 14.7); B('vinApt2', 11.2, 'building', 12.6);
  B('aoSky', 0.28, 'building', 0.31); B('aoApt', 0.63, 'building', 0.63);
  B('aoHouse', 0.95, 'house', 0.99); B('aoGas', 1.0, 'house', 1.0);
  for (const k of ['indK', 'indL', 'indM', 'indN', 'indQ', 'indR']) B(k, 2.0);
  B('cafe', 4.6, 'house'); B('bookshop', 4.2, 'house'); B('townhouse', 3.6, 'house');
  for (const k of ['hA', 'hB', 'hC', 'hD', 'hE', 'hF']) B(k, 1.1, 'house');
  for (const k of ['indA', 'indB', 'indC', 'indD', 'indE', 'indF', 'indG', 'indH', 'indI', 'indJ']) B(k, 2.0);
  B('kiosk', 3.2, 'house'); B('bandstand', 5.5, 'house'); B('tower', 2.8, 'mid');
}
// 吸い込み対象レジストリ。state: idle | swallowing | gone
const edibles = [];
function regEdible(modelKey, size, kind, extra) {
  const e = Object.assign({ key: modelKey, size, kind, len: size, height: 1, state: 'idle', t: 0, dur: 0.6 }, extra);
  edibles.push(e);
  return e;
}

/* ---------- instanced placement for static models ---------- */
const instLists = new Map(); // model -> { list: [{x,y,z,rotY,scale}], cast }
const indivQueue = [];       // buildings etc: placed as individual objects after load
function placeI(model, x, z, rotY = 0, scale = 1, opts = {}) {
  const def = EDIBLE_DEFS.get(model);
  if (def && def.indiv) { indivQueue.push({ model, x, y: opts.y || 0, z, rotY, scale, sy: opts.sy || 1, def }); return; }
  let e = instLists.get(model);
  if (!e) { e = { list: [], cast: opts.cast !== false }; instLists.set(model, e); }
  e.list.push({ x, y: opts.y || 0, z, rotY, scale });
}
const _zeroM4 = new THREE.Matrix4().makeScale(0, 0, 0);
function modelKeyOf(model) {
  for (const [k, v] of Object.entries(M)) if (v === model) return k;
  return '?';
}
function flushInstanced() {
  const m4 = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler();
  const pv = new THREE.Vector3(), sv = new THREE.Vector3();
  for (const [model, { list, cast }] of instLists) {
    if (!list.length) continue;
    model.updateMatrixWorld(true);
    const meshes = [];
    model.traverse(n => { if (n.isMesh && !n.isSkinnedMesh) meshes.push(n); });
    const def = EDIBLE_DEFS.get(model);
    const parts = []; // [{ im, world }] — サブメッシュごとの InstancedMesh と局所行列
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
      parts.push({ im, world: mesh.matrixWorld.clone() });
    }
    // 吸い込み対象はインスタンス単位で登録（吸い込み中はダミー姿勢で全 part を更新）
    if (def) {
      const mbox = new THREE.Box3().setFromObject(model);
      const mH = Math.max(0.1, (mbox.max.y - mbox.min.y));
      list.forEach((t, i) => {
        q.setFromEuler(e.set(0, t.rotY, 0));
        const dummy = new THREE.Object3D();
        dummy.position.set(t.x, t.y, t.z);
        dummy.quaternion.copy(q);
        dummy.scale.setScalar(t.scale);
        dummy.updateMatrix();
        regEdible(modelKeyOf(model), def.size * t.scale, def.kind, {
          type: 'inst', parts, index: i, dummy, dummyBaseScale: t.scale,
          len: (def.len || def.size) * t.scale, height: mH * t.scale,
          baseQuat: q.clone(),
          pos: new THREE.Vector3(t.x, t.y, t.z),
        });
      });
    }
  }
  instLists.clear();
  buildIndiv();
}
// 建物など: ジオメトリ/マテリアルを共有する個別オブジェクトとして配置する。
// (clone はジオメトリ・マテリアル参照を共有するため描画コール増は棟数のみ)
function buildIndiv() {
  for (const it of indivQueue) {
    const o = it.model.clone(true);
    o.position.set(it.x, it.y, it.z);
    o.rotation.y = it.rotY;
    // sy: 縦方向のバリエーション（高層の階層積み増し相当。スカイライン用）
    o.scale.set(it.scale, it.scale * (it.sy || 1), it.scale);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    scene.add(o);
    o.updateMatrixWorld(true);
    const obox = new THREE.Box3().setFromObject(o);
    regEdible(modelKeyOf(it.model), it.def.size * it.scale, it.def.kind, {
      type: 'obj', obj: o, pos: new THREE.Vector3(it.x, it.y, it.z),
      baseScale: it.scale,
      len: (it.def.len || it.def.size) * it.scale,
      height: Math.max(0.1, obox.max.y - obox.min.y),
      baseQuat: o.quaternion.clone(),
    });
  }
  indivQueue.length = 0;
}

/* ---------- road network & blocks ---------- */
const ROAD_T = [-14, -10, -6, -2, 2, 6, 10, 14];     // road tile coords (both axes) — v5: 8x8 交差点
const ROAD_XS = ROAD_T.map(t => t * TILE);           // [-112,-80,-48,-16,16,48,80,112]
const ROAD_ZS = ROAD_T.map(t => t * TILE);
const isRoadT = t => ROAD_T.includes(t);
// block tile ranges between roads (index 0..8, west->east / north->south)
const BLOCKS = [[-16, -15], [-13, -11], [-9, -7], [-5, -3], [-1, 1], [3, 5], [7, 9], [11, 13], [15, 16]];
// zones per block [row][col] — v5: 区画ごとに特色を持たせた 9x9 設計。
//   T=ダウンタウン（高層タワー。中心ほど高いスカイラインのグラデーション）
//   C=商業（中層オフィス・店舗） S=ショッピング（商店・スーパー）
//   M=マーケット（小物密集の広場） R=住宅 P=公園 I=工業（南東ベルト）
const ZONES = [
  ['R', 'R', 'C', 'C', 'S', 'S', 'C', 'R', 'R'],
  ['R', 'R', 'C', 'T', 'T', 'C', 'S', 'R', 'R'],
  ['C', 'C', 'T', 'T', 'T', 'T', 'C', 'C', 'R'],
  ['R', 'C', 'T', 'T', 'T', 'T', 'S', 'M', 'R'],
  ['R', 'P', 'C', 'T', 'T', 'C', 'S', 'M', 'I'],
  ['R', 'R', 'C', 'C', 'S', 'C', 'M', 'I', 'I'],
  ['R', 'R', 'R', 'P', 'R', 'C', 'I', 'I', 'I'],
  ['R', 'R', 'R', 'R', 'C', 'C', 'I', 'I', 'I'],
  ['R', 'R', 'C', 'R', 'R', 'C', 'I', 'I', 'I'],
];
// ダウンタウンの中心ブロック（高さグラデーションの基準）
const DT_CENTER = { bc: 4, br: 3 };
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
    // v5: 未使用在庫から追加した建物バリエーション
    vinApt1: 'assets/buildings/vin-apt-01.glb', vinApt2: 'assets/buildings/vin-apt-02.glb',
    aoSky: 'assets/buildings/ao-sky.glb', aoApt: 'assets/buildings/ao-apt.glb',
    aoHouse: 'assets/houses/ao-house.glb', aoGas: 'assets/town/ao-gas.glb',
    indK: 'assets/industrial/building-k.glb', indL: 'assets/industrial/building-l.glb',
    indM: 'assets/industrial/building-m.glb', indN: 'assets/industrial/building-n.glb',
    indQ: 'assets/industrial/building-q.glb', indR: 'assets/industrial/building-r.glb',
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
  // v4.2: 1モデルの読み込み失敗で全体が黒画面にならないよう、失敗したモデルは
  // 空オブジェクトにフォールバックして起動を継続する（監査 M1 の部分的対策）
  const loaded = await Promise.all(entries.map(([, p]) =>
    loadModel(p).catch(err => { console.error('model load failed:', p, err); return new THREE.Group(); })));
  entries.forEach(([k], i) => { M[k] = loaded[i]; });

  defEdibles(M);
  buildTiles();
  buildBlocks();
  for (const [pbc, pbr] of PARK_BLOCKS) buildPark(pbc, pbr);
  buildStreetProps();
  buildLights();
  buildParked();
  flushInstanced();
  initTraffic([M.sedan, M.taxi, M.suv, M.van, M.hatch, M.police, M.delivery]);
}

/* ----- road + pavement tiles ----- */
function buildTiles() {
  for (let tx = -16; tx <= 16; tx++) for (let tz = -16; tz <= 16; tz++) {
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
const housePool = ['hA', 'hB', 'hC', 'hD', 'hE', 'hF', 'aoHouse', 'hB', 'hD', 'aoHouse'];
// v5: ダウンタウン用タワープール (中心ほど高い)。新規取得タワーはここへ追加する
const towerPool = [
  ['skyA', 8], ['skyC', 8], ['aoSky', 34], ['vinApt1', 1], ['skyA', 8], ['skyC', 8],
  ['aoSky', 30], ['vinApt2', 1], ['aoApt', 16], ['bF', 8], ['bB', 8], ['aoApt', 15],
];
// v5: ショッピング用プール (店舗棟。新規の商店/スーパーはここへ追加する)
const shopPool = [
  ['cafe', 1.3], ['bookshop', 1.35], ['townhouse', 1.25], ['aoGas', 12],
  ['bookshop', 1.35], ['bC', 8], ['bE', 8], ['townhouse', 1.25], ['aoGas', 11],
];
const indPool = ['indA', 'indB', 'indC', 'indD', 'indE', 'indF', 'indG', 'indH', 'indI', 'indJ',
  'indK', 'indL', 'indM', 'indN', 'indQ', 'indR'];
let poolIdx = 0;
const pickFrom = (pool, a, b) => pool[Math.floor(hash2(a * 1.7 + poolIdx++ * 0.13, b * 2.3) * pool.length) % pool.length];

function buildBlocks() {
  for (let br = 0; br < 9; br++) for (let bc = 0; bc < 9; bc++) {
    const zone = ZONES[br][bc];
    if (zone === 'P') continue;
    const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
    for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
      const x = tx * TILE, z = tz * TILE;
      const h = hash2(tx * 3.1, tz * 4.7);
      const [dx, dz] = roadDir(tx, tz);
      const faceRoad = Math.atan2(dx, dz); // for models whose front is +Z
      if (zone === 'T') {
        // ダウンタウン: 高層タワーのみ。中心ブロックほど高い (sy = 縦バリエーション)
        const distC = Math.abs(bc - DT_CENTER.bc) + Math.abs(br - DT_CENTER.br);
        if (h < 0.10) { // たまに広場タイル (抜け感)
          placeI(M.planter, x - 2, z - 2, faceRoad, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z - 3.4, 0, 1, { cast: false });
          placeI(M.bollard, x + 3.4, z + 3.4, 0, 1, { cast: false });
          if (h < 0.05) placeI(M.palm, x + 1.5, z + 1.5, h * 6.28, 1.2, { cast: false });
          continue;
        }
        const [mk, ms] = pickFrom(towerPool, tx, tz);
        const syBase = [2.05, 1.7, 1.4, 1.15][Math.min(distC, 3)];
        // vinApt は実寸の集合住宅なので縦伸ばししない (不自然な引き伸ばし回避)
        const sy = ms === 1 ? 1 : syBase * (0.9 + hash2(tx * 9.3, tz * 5.1) * 0.25);
        placeI(M[mk], x, z, faceRoad + Math.PI, ms, { sy });
        const fx = x + dx * 4.4, fz = z + dz * 4.4;
        const fh = hash2(tx * 7.7, tz * 3.9);
        if (fh < 0.14) placeI(M.planter, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.24) placeI(M.trashBin, fx, fz, h * 6.28, 1, { cast: false });
      } else if (zone === 'S') {
        // ショッピング: 商店・スーパー。低めの店舗棟 + 店先の小物とカート
        if (h < 0.10) { // 駐車場タイル
          placeI(M.shopCart, x - 1.5, z + 1, h * 6.28, 1, { cast: false });
          placeI(M.shopCart, x - 0.6, z + 1.8, h * 4, 1, { cast: false });
          placeI(M.crate, x + 2, z - 1.5, h * 3, 1.5, { cast: false });
          continue;
        }
        const [mk, ms] = pickFrom(shopPool, tx, tz);
        const rot = ms === 8 ? faceRoad + Math.PI : faceRoad;
        placeI(M[mk], x, z, rot, ms, { sy: 0.85 + hash2(tx * 4.9, tz * 8.3) * 0.3 });
        const fx = x + dx * 4.4, fz = z + dz * 4.4;
        const fh = hash2(tx * 7.7, tz * 3.9);
        if (fh < 0.18) placeI(M.cafeTables, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.32) placeI(M.potPlant, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.44) placeI(M.shopCart, fx, fz, h * 6.28, 1, { cast: false });
        else if (fh < 0.54) placeI(M.vending, fx, fz, faceRoad, 1, { cast: false });
      } else if (zone === 'M') {
        // マーケット: 建物なし。小物だけが密集する広場 (序盤の食料密集地)
        const stall = hash2(tx * 13.7, tz * 6.1);
        if (stall < 0.30) placeI(M.magStand, x - 1, z - 1, h * 6.28, 1.15);
        else if (stall < 0.52) placeI(M.foodCart, x, z, h * 6.28, 1.1);
        else if (stall < 0.70) placeI(M.cafeTables, x, z + 0.5, h * 5, 1.1, { cast: false });
        else if (stall < 0.86) placeI(M.noodleCart, x + 0.5, z, h * 6.28, 1.05);
        else placeI(M.popcorn, x, z, h * 6.28, 1.1, { cast: false });
        placeI(M.crate, x + 2.6, z + 2.4, h * 4, 1.5, { cast: false });
        placeI(M.crate, x - 2.8, z - 2.2, h * 2, 1.2, { cast: false });
        placeI(M.crate, x - 2.9, z + 2.8, h * 3, 1.1, { cast: false });
        placeI(M.crate, x + 3, z - 0.5, h * 5, 0.9, { cast: false });
        if (h < 0.5) placeI(M.planter, x + 2.4, z - 2.6, 0, 1, { cast: false });
        else placeI(M.parkBench, x - 2.4, z + 2.6, faceRoad, 1, { cast: false });
        if (h > 0.62) placeI(M.bicycle, x - 3, z + 3, h * 6.28, 1, { cast: false });
        // 密度を上げる小物 (ゴミ箱・自販機・消火栓・コーンをタイルごとに散らす)
        const sub = hash2(tx * 3.3, tz * 11.1);
        if (sub < 0.3) placeI(M.trashBin, x + 3.2, z + 0.8, h * 6.28, 1, { cast: false });
        else if (sub < 0.55) placeI(M.vending, x - 3.4, z - 0.6, faceRoad, 1, { cast: false });
        else if (sub < 0.75) placeI(M.hydrant, x + 0.8, z - 3.2, h * 6.28, 1, { cast: false });
        else placeI(M.cone, x - 1.2, z + 3.3, 0, 1, { cast: false });
      } else if (zone === 'C') {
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
          tx === -16 || tx === 16 || tz === -16 || tz === 16;
        if (frontage) {
          const hx = x - dx * 0.8, hz = z - dz * 0.8; // house sits back from the road
          placeI(M[pickFrom(housePool, tx, tz)], hx, hz, faceRoad, 6.2);
          // driveway between house and road
          placeI(M.driveway, x + dx * 3.6, z + dz * 3.6, dx ? 0 : Math.PI / 2, TILE, { cast: false });
          // side fences perpendicular to the facing direction
          // (skip any that would land on a road tile or outside the map)
          const fenceOK = (fx, fz) => {
            const ftx = Math.round(fx / TILE), ftz = Math.round(fz / TILE);
            return ftx >= -16 && ftx <= 16 && ftz >= -16 && ftz <= 16 && !isRoadT(ftx) && !isRoadT(ftz);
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

/* ----- park blocks: local u,v in [-12,12] (3-tile block = 24m) ----- */
const PARK_BLOCKS = [[1, 4], [3, 6]]; // [bc, br] — ZONES の 'P' と一致させる
const parkCenter = (bc, br) => {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  return [(tx0 + tx1) / 2 * TILE, (tz0 + tz1) / 2 * TILE];
};
function buildPark(bc, br) {
  const [CX, CZ] = parkCenter(bc, br);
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
  for (let tx = -16; tx <= 16; tx++) for (let tz = -16; tz <= 16; tz++) {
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
  for (const X of ROAD_XS) for (let z = -124; z <= 124; z += 16) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 9)) continue;
    const side = (Math.round(z / 16) % 2 === 0) ? -1 : 1;
    placeI(M.lightSq, X + side * 3.6, z, side < 0 ? -Math.PI / 2 : Math.PI / 2, TILE, { cast: false });
  }
  for (const Z of ROAD_ZS) for (let x = -124; x <= 124; x += 16) {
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
  for (const X of ROAD_XS) for (let z = -122; z <= 122; z += 15) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 8)) continue;
    const h = hash2(X * 1.3, z * 2.9);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(X + side * 2.8, z + (h - 0.5) * 4, side < 0 ? Math.PI : 0);
  }
  for (const Z of ROAD_ZS) for (let x = -122; x <= 122; x += 15) {
    if (ROAD_XS.some(nx => Math.abs(x - nx) < 8)) continue;
    const h = hash2(x * 2.9, Z * 1.3);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(x + (h - 0.5) * 4, Z + side * 2.8, side < 0 ? Math.PI / 2 : -Math.PI / 2);
  }
  // industrial trucks in the south-east industrial belt yards (v5: 区画に合わせて移設)
  placeI(M.truckCargo, 100, 36, Math.PI, 3.2);
  placeI(M.truckGreen, 124, 68, Math.PI, 3.2);
  placeI(M.truckCargo, 96, 116, Math.PI * 0.95, 3.2);
  placeI(M.truckGreen, 68, 100, Math.PI * 0.9, 3.2);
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
  const picks = [0, 11, 23, 34, 46, 57, 69, 80, 92, 103, 115, 126, 138, 149, 161, 172, 184, 195, 207, 218];
  picks.forEach((ei, k) => {
    const [from, dir] = edges[ei % edges.length];
    const model = carModels[k % carModels.length];
    const o = model.clone(true);
    o.scale.setScalar(model === carModels[6] ? 1.3 : 1.45);
    o.traverse(n => { if (n.isMesh) { n.castShadow = true; n.receiveShadow = true; } });
    scene.add(o);
    const car = { obj: o, speed: 0, cruise: 6.4 + (k % 4) * 0.5, seg: null, s: 0, state: 'toStop', dir, endNode: null, dead: false, respawnT: 0, baseScale: o.scale.x };
    makeCarSegToStop(car, from, dir);
    car.s = car.seg.len * (0.15 + 0.6 * hash2(k, 7));
    cars.push(car);
    // 走行車も吸い込み対象（吸われるとマップ端から補充される）。
    // サイズは駐車車両と同じ実寸表（EDIBLE_DEFS）を車の配置 scale で換算する。
    const cdef = EDIBLE_DEFS.get(model) || { size: 1.5, len: 2.6 };
    o.updateMatrixWorld(true);
    const cbox = new THREE.Box3().setFromObject(o);
    car.edible = regEdible('car' + k, cdef.size * car.baseScale, 'car', {
      type: 'car', car, pos: o.position,
      len: (cdef.len || cdef.size) * car.baseScale,
      height: Math.max(0.1, cbox.max.y - cbox.min.y),
    });
  });
}
// 吸われた車の補充: ランダムな端の交差点から再登場させる
function respawnCar(car) {
  const edgeNodes = NODES.filter(n => n.i === 0 || n.j === 0 || n.i === NX - 1 || n.j === NZ - 1);
  const from = edgeNodes[Math.floor(Math.random() * edgeNodes.length)];
  const dirs = Object.keys(DIRS).filter(d => neighborNode(from, d));
  const dir = dirs[Math.floor(Math.random() * dirs.length)];
  car.obj.visible = true;
  car.obj.quaternion.identity();
  car.obj.scale.setScalar(car.baseScale);
  car.speed = 0;
  car.dead = false;
  // v4.2: 補充時に edible の state を idle へ戻す（監査 H1: 戻し忘れで
  // 補充された車が二度と吸えなくなっていた）
  if (car.edible) { car.edible.state = 'idle'; car.edible.t = 0; }
  makeCarSegToStop(car, from, dir);
  car.s = 0;
}
function updateTraffic(dt) {
  for (const car of cars) {
    if (car.dead) { // 吸い込み中/補充待ちの車は走行更新しない
      if (car.respawnT > 0) { car.respawnT -= dt; if (car.respawnT <= 0) respawnCar(car); }
      continue;
    }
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
  dead: c.dead, edible: c.edible ? c.edible.state : null,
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
  // v5: 未使用在庫の Kayque キャラクター (CC0) を追加し歩行者の種類を増やす。
  // 同一リグのため歩行クリップは 'andar'、前方オフセットは既存 Kayque と同じ phi=0
  { path: 'assets/people/kq-suit.glb', clip: 'andar', phi: 0, scale: 0.99 },
  { path: 'assets/people/kq-woman-pink.glb', clip: 'andar', phi: 0, scale: 1.05 },
  { path: 'assets/people/kq-woman-purple.glb', clip: 'andar', phi: 0, scale: 1.02 },
  { path: 'assets/people/kq-oldwoman.glb', clip: 'andar', phi: 0, scale: 1.08 },
  { path: 'assets/people/kq-beard.glb', clip: 'andar', phi: 0, scale: 0.93 },
  { path: 'assets/people/kq-worker.glb', clip: 'andar', phi: 0, scale: 1.0 },
];
const walkers = [];
function blockRing(bc, br) {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  const x0 = Math.max(tx0 * TILE - 4.7, -133), x1 = Math.min(tx1 * TILE + 4.7, 133);
  const z0 = Math.max(tz0 * TILE - 4.7, -133), z1 = Math.min(tz1 * TILE + 4.7, 133);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}
async function buildWalkers() {
  // [personIdx, corners, dir(1=cw order / -1=reverse), speed, phase]
  const jobs = [
    [0, blockRing(4, 4), 1, 1.35, 0.0],    // downtown
    [1, blockRing(3, 3), -1, 1.5, 0.3],    // downtown
    [2, blockRing(1, 4), 1, 1.3, 0.5],     // around park 1
    [7, blockRing(6, 3), -1, 1.45, 0.1],   // shopping
    [4, blockRing(5, 0), 1, 0.95, 0.6],    // shopping north
    [8, blockRing(7, 4), -1, 1.6, 0.2],    // market
    [6, [[-106.2, -10.2], [-85.8, -10.2], [-85.8, 10.2], [-106.2, 10.2]], 1, 1.7, 0.0], // park 1 inner loop
    [1, blockRing(2, 6), -1, 1.4, 0.45],   // residential SW
    [5, blockRing(0, 1), 1, 1.5, 0.7],     // residential NW
    [9, blockRing(8, 2), -1, 1.35, 0.15],  // east edge
    [0, blockRing(3, 6), 1, 1.25, 0.35],   // around park 2
    [6, [[-42.2, 53.8], [-21.8, 53.8], [-21.8, 74.2], [-42.2, 74.2]], -1, 1.55, 0.2], // park 2 inner loop (kid)
    [10, blockRing(6, 5), 1, 1.45, 0.55],  // market south
    [4, blockRing(2, 2), -1, 1.3, 0.8],    // commercial NW
    [11, blockRing(7, 7), 1, 1.5, 0.25],   // industrial edge
    [1, blockRing(4, 7), -1, 1.4, 0.65],   // south central
    [12, blockRing(0, 5), 1, 1.35, 0.9],   // residential W
    [0, blockRing(5, 2), -1, 1.5, 0.05],   // downtown fringe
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
    const w = { obj: o, mixer, action, spec, segs, si, s: dist, speed, angle: 0, dead: false, swallowing: false, respawnT: 0, baseScale: spec.scale, total };
    walkers.push(w);
    // 歩行者も吸い込み対象（吸われると歩道ループ上のランダム位置に補充される）
    o.updateMatrixWorld(true);
    const wbox = new THREE.Box3().setFromObject(o);
    w.edible = regEdible('walker', 0.7, 'prop', {
      type: 'walker', walker: w, pos: o.position,
      height: Math.max(0.1, wbox.max.y - wbox.min.y),
    });
  }
}
// 吸われた歩行者の補充: 同じ歩道ループのランダム位置に再登場させる
function respawnWalker(w) {
  let dist = Math.random() * w.total, si = 0;
  while (dist > w.segs[si].len) { dist -= w.segs[si].len; si++; }
  w.si = si; w.s = dist;
  w.obj.visible = true;
  w.obj.quaternion.identity();
  w.obj.scale.setScalar(w.baseScale);
  w.dead = false; w.swallowing = false;
  if (w.action) w.action.paused = false; // 落下中に止めた歩行アニメを再開
  // v4.2: 補充時に edible の state を idle へ戻す（監査 H1、車と同じバグ）
  if (w.edible) { w.edible.state = 'idle'; w.edible.t = 0; }
}
function updateWalkers(dt) {
  for (const w of walkers) {
    if (w.dead) { // 補充待ち
      if (w.respawnT > 0) { w.respawnT -= dt; if (w.respawnT <= 0) respawnWalker(w); }
      continue;
    }
    if (w.swallowing) { w.mixer.update(dt); continue; } // 姿勢は吸い込み側が制御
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

/* ---------- animals wandering the parks (v5) ---------- */
// Gobkit 動物 (CC0): walk / idle クリップ付き。公園内をランダムに徘徊し、
// 歩行者と同じ仕組みで穴に吸い込める（吸われると徘徊エリア内へ補充される）。
const ANIMALS = [
  { path: 'assets/animals/corgi.glb', h: 0.55, speed: 1.15, size: 0.8 },
  { path: 'assets/animals/chihuahua.glb', h: 0.35, speed: 1.3, size: 0.55 },
  { path: 'assets/animals/fox.glb', h: 0.6, speed: 1.5, size: 0.85 },
  { path: 'assets/animals/duck.glb', h: 0.4, speed: 0.55, size: 0.5 },
  { path: 'assets/animals/pigeon.glb', h: 0.3, speed: 0.7, size: 0.4 },
  { path: 'assets/animals/chick.glb', h: 0.25, speed: 0.6, size: 0.35 },
];
const ANIMAL_PHI = 0; // Gobkit 動物の前方オフセット (検証で必要なら調整)
const animals = [];
const ANIMAL_AREAS = [ // [x0, z0, x1, z1] 公園2か所の内側
  [-106, -10, -86, 10], [-42, 54, -22, 74],
];
function pickAnimalTarget(a) {
  const [x0, z0, x1, z1] = a.area;
  a.tx = x0 + Math.random() * (x1 - x0);
  a.tz = z0 + Math.random() * (z1 - z0);
}
function setAnimalMode(a, mode) {
  if (a.mode === mode) return;
  a.mode = mode;
  const on = mode === 'walk' ? a.walkAct : a.idleAct;
  const off = mode === 'walk' ? a.idleAct : a.walkAct;
  if (off) { off.fadeOut(0.25); }
  if (on) { on.reset().fadeIn(0.25).play(); on.paused = false; }
}
async function buildAnimals() {
  let ai = 0;
  for (const spec of ANIMALS) {
    const count = (spec.path.includes('pigeon') || spec.path.includes('chick')) ? 3 : 2;
    for (let n = 0; n < count; n++, ai++) {
      const gltf = await loadGltf(spec.path);
      const o = gltf.scene;
      const mixer = new THREE.AnimationMixer(o);
      const walkClip = gltf.animations.find(a => /walk/i.test(a.name)) || gltf.animations[0];
      const idleClip = gltf.animations.find(a => /idle/i.test(a.name));
      const walkAct = mixer.clipAction(walkClip); walkAct.play();
      mixer.update(0.15);
      // スキン付きモデルは静的寸法が当てにならないため、アニメを少し進めた
      // 状態で Box3 実測し、目標の体高へ正規化する
      o.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(o);
      const mh = Math.max(0.05, box.max.y - box.min.y);
      const scale = spec.h / mh;
      o.scale.setScalar(scale);
      o.traverse(m => { if (m.isMesh) m.castShadow = true; });
      scene.add(o);
      const a = {
        obj: o, mixer, walkAct, idleAct: idleClip ? mixer.clipAction(idleClip) : null,
        area: ANIMAL_AREAS[ai % ANIMAL_AREAS.length],
        speed: spec.speed * (0.85 + hash2(ai, 3) * 0.4), angle: hash2(ai, 7) * 6.28,
        tx: 0, tz: 0, pauseT: 0, mode: 'walk', dead: false, swallowing: false,
        respawnT: 0, baseScale: scale, spec,
      };
      pickAnimalTarget(a);
      o.position.set(a.tx, 0, a.tz);
      pickAnimalTarget(a);
      animals.push(a);
      o.updateMatrixWorld(true);
      const abox = new THREE.Box3().setFromObject(o);
      a.edible = regEdible('animal', spec.size, 'prop', {
        type: 'animal', animal: a, pos: o.position,
        height: Math.max(0.1, abox.max.y - abox.min.y),
      });
    }
  }
}
function respawnAnimal(a) {
  pickAnimalTarget(a);
  a.obj.position.set(a.tx, 0, a.tz);
  pickAnimalTarget(a);
  a.obj.visible = true;
  a.obj.quaternion.identity();
  a.obj.scale.setScalar(a.baseScale);
  a.dead = false; a.swallowing = false; a.pauseT = 0; a.mode = 'walk';
  if (a.walkAct) a.walkAct.paused = false;
  if (a.idleAct) a.idleAct.paused = false;
  if (a.edible) { a.edible.state = 'idle'; a.edible.t = 0; }
}
function updateAnimals(dt) {
  for (const a of animals) {
    if (a.dead) {
      if (a.respawnT > 0) { a.respawnT -= dt; if (a.respawnT <= 0) respawnAnimal(a); }
      continue;
    }
    if (a.swallowing) { a.mixer.update(dt); continue; } // 姿勢は吸い込み側が制御
    if (a.pauseT > 0) {
      a.pauseT -= dt;
      setAnimalMode(a, 'idle');
      a.mixer.update(dt);
      continue;
    }
    setAnimalMode(a, 'walk');
    const dx = a.tx - a.obj.position.x, dz = a.tz - a.obj.position.z;
    const d = Math.hypot(dx, dz);
    if (d < 0.4) { a.pauseT = 1 + Math.random() * 3; pickAnimalTarget(a); continue; }
    const target = Math.atan2(dx, dz) - ANIMAL_PHI;
    let diff = target - a.angle;
    while (diff > Math.PI) diff -= Math.PI * 2;
    while (diff < -Math.PI) diff += Math.PI * 2;
    a.angle += diff * Math.min(1, dt * 6);
    a.obj.rotation.y = a.angle;
    const step = Math.min(d, a.speed * dt);
    a.obj.position.x += Math.sin(a.angle + ANIMAL_PHI) * step;
    a.obj.position.z += Math.cos(a.angle + ANIMAL_PHI) * step;
    a.mixer.update(dt);
  }
}
window.__animalDebug = () => animals.map(a => ({
  sp: a.spec.path.split('/').pop(), x: +a.obj.position.x.toFixed(1), z: +a.obj.position.z.toFixed(1),
  rotY: +a.obj.rotation.y.toFixed(2), h: +a.edible.height.toFixed(2), dead: a.dead, mode: a.mode,
}));

/* ---------- player: the hole ---------- */
// 穴の直径: 初期 1.6m → 最大 26m（ビルが吸える大きさ）。
// 成長は「面積」ベース: 吸った物の (サイズ/2)^EAT_P × EAT_C を穴の面積に加算する。
// v4.3: 実機で「約50秒で1ブロックを飲む大きさまで育つのは急すぎる」との
// 指摘を受け、到達個数が従来の約2倍になるよう再調整した。係数の半減
// (1.65 → 0.82) だけでは、家・ビル級の増分が大きすぎて後半の到達個数が
// ほとんど後ろ倒しにならなかった（シード固定の貪欲計測で ビル 62→60）ため、
// 指数も 2.75 → 2.4 に下げて大きい物の増分を相対的に抑えた。
// 増分の目安（従来比）: 小物(0.7m) +0.037 (約2/5) / 車(2.2m) +0.58 (約1/4) /
// 家(6.8m) +8.7 (約2/11) / ビル(12.8m) +40 (約1/7)。
// シード固定の貪欲計測（従来 → 本調整）: 車 3→12 / 家 52→101 / ビル 62→227 / 最大 80→361。
const HOLE_D0 = 1.6, HOLE_DMAX = 26, EAT_C = 0.46, EAT_P = 2.4;
const holeState = {
  // スポーンは交差点の中心（四方向とも開けていて、起動直後から穴が主役として見える場所）
  pos: new THREE.Vector3(16, 0, 16),
  vel: new THREE.Vector3(),
  speed: 0,
  area: Math.PI * (HOLE_D0 / 2) * (HOLE_D0 / 2),
  eaten: 0,
  // 表示用の直径。論理直径 (area 由来) へ指数イージングで追従し、吸い込み
  // 完了のたびに直径が段階的に跳ねる見え方をなくす（判定は論理直径のまま）
  displayD: HOLE_D0,
};
Object.defineProperty(holeState, 'diameter', {
  get() { return 2 * Math.sqrt(this.area / Math.PI); },
});
window.__playerState = holeState; // 互換フック (pos / speed を参照する検証用)
let holeGroup = null;
// v4.2: 穴の高さは地面種別に追従させる（監査 H3/M6）。道路・ブロックタイルの
// 上面は実測で y=0.16、公園ブロック内は小道・芝生で約 0.0。従来は層が道路上面と
// 同一平面 (rim y=0.16) で z-fighting し、影/アウトライン層は上面より下に埋没
// していた。層は地面 +0.03 / +0.045 に置き、場所による見た目の差をなくす。
const PARK_AREAS = PARK_BLOCKS.map(([bc, br]) => {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  return { x0: tx0 * TILE - 5, x1: tx1 * TILE + 5, z0: tz0 * TILE - 5, z1: tz1 * TILE + 5 };
});
function groundYAt(x, z) {
  return PARK_AREAS.some(a => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) ? 0.0 : 0.16;
}
let holeGroundY = 0.16; // イージング後の穴グループの高さ
function buildHole() {
  holeGroup = new THREE.Group();
  // 本家式の2層のみ: 内側は完全な黒ベタ（グラデーション・底面なし）、色は
  // 縁リングだけ（ベタ塗りの青、太さは直径の約7%）。影 blob や明色アウト
  // ラインは「浮いたステッカー」に見えるため廃止した。深さは穴自体ではなく
  // 物が地面の下へ沈むことで表現する（本家分析 §1）。
  // v5: リングを本家相当の太さ (直径の約6%) に。従来は約3%で足元の掛かりが読みにくかった
  const inner = new THREE.Mesh(new THREE.CircleGeometry(0.885, 48),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  inner.rotation.x = -Math.PI / 2; inner.position.y = 0.03;
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.88, 1.0, 48),
    new THREE.MeshBasicMaterial({ color: 0x2e7cf6 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.045;
  holeGroup.add(inner, rim);
  holeGroundY = groundYAt(holeState.pos.x, holeState.pos.z);
  holeGroup.position.set(holeState.pos.x, holeGroundY, holeState.pos.z);
  scene.add(holeGroup);
  window.__holeGroup = holeGroup;
  applyHoleScale();
}
function applyHoleScale() {
  // Y は拡縮しない（層の高さが直径で変わると、小さい穴が道路上面の下に
  // 埋もれて見えなくなるため）。拡縮には表示直径 (displayD) を使う
  if (holeGroup) holeGroup.scale.set(holeState.displayD / 2, 1, holeState.displayD / 2);
}
// テスト用フック: 直径を直接設定 / growth 経由 (?growth= / __setGrowthT) の初期反映
window.__setHoleDiameter = (d) => {
  const dd = THREE.MathUtils.clamp(+d || HOLE_D0, HOLE_D0, HOLE_DMAX);
  holeState.area = Math.PI * (dd / 2) * (dd / 2);
  holeState.displayD = dd; // フック経由は即時反映（検証用）
  applyHoleScale();
};
window.__setGrowthT = (t) => {
  const tt = THREE.MathUtils.clamp(+t || 0, 0, 1);
  window.__setHoleDiameter(HOLE_D0 + tt * (HOLE_DMAX - HOLE_D0));
};
window.__setHolePos = (x, z) => { holeState.pos.set(x, 0, z); holeState.vel.set(0, 0, 0); };
window.__holeDebug = () => ({
  x: +holeState.pos.x.toFixed(1), z: +holeState.pos.z.toFixed(1),
  diameter: +holeState.diameter.toFixed(2), displayDiameter: +holeState.displayD.toFixed(2),
  eaten: holeState.eaten,
  camDist: +camDistSmooth.toFixed(1),
  simTime: +simTime.toFixed(1),
  edibles: edibles.length,
  byState: edibles.reduce((a, e) => (a[e.state] = (a[e.state] || 0) + 1, a), {}),
});
window.__ediblesDebug = () => edibles
  .filter(e => e.state === 'idle')
  .map(e => ({ key: e.key, size: +e.size.toFixed(1), len: +e.len.toFixed(1), height: +e.height.toFixed(1), x: +e.pos.x.toFixed(1), z: +e.pos.z.toFixed(1), kind: e.kind, type: e.type }));

/* ---------- swallowing & growth ---------- */
// v4.2: 落下モーションを本家式に作り替え（本家分析 §2 / 監査 M3）。
// 従来の「自中心で倒れて縮小しながら中心へ吸い寄せ」は廃止。物は縮小せず:
//   フェーズA 不安定化 — 縁に引っかかって小さく揺れる（比率が高いほど長い）
//   フェーズB 傾倒+滑り込み+沈下 — 縁の接触点を支点に穴中心方向へ倒れ、
//     重心が内側へ滑り込みながら、地面の下へ加速的に沈む（深さは物の高さ分）
// 比率（物の幅 ÷ 穴直径）が 1 を超える物は落ちず、縁に重なると揺れるだけ。
// v4.3: 支点を対象自身の足元端へ変更し、家/ビルの傾斜拡大・沈下の後倒しと
// 加速化、フェーズAでの穴追従と離脱キャンセルを追加（詳細は aimSwallow 参照）。
// v5: 本家実写比較 (city-fall-compare-2026-12-22.md) で調整:
//   小物は「通過しながら」0.1〜0.3s で消える本家型に寄せ prop を高速化し、
//   建物は傾きと沈下を同時進行させるため SINK_START を前倒しした
const SWALLOW_DUR = { prop: 0.26, mid: 0.65, car: 0.8, house: 1.15, building: 1.35 };
const TILT_MAX = { prop: 1.3, mid: 1.1, car: 0.95, house: 0.85, building: 0.7 };
const HANG_BASE = { prop: 0.04, mid: 0.2, car: 0.25, house: 0.3, building: 0.3 };
// 沈下を始めるフェーズB内の割合（本家は傾きながら同時に沈む）
const SINK_START = { prop: 0.1, mid: 0.15, car: 0.2, house: 0.18, building: 0.22 };
// フェーズA終了時点の傾き（最大傾斜に対する割合）。フェーズBはここから連続する
const LEAN_FRAC = 0.16;
const _swM4 = new THREE.Matrix4();
const _tiltQ = new THREE.Quaternion();
const _leanQ = new THREE.Quaternion();
const _q2 = new THREE.Quaternion();
const _pv = new THREE.Vector3();
function edibleTransform(e) {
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
function aimSwallow(e) {
  const dx = holeState.pos.x - e.fromPos.x, dz = holeState.pos.z - e.fromPos.z;
  const l = Math.hypot(dx, dz) || 1;
  e.tiltAxis.set(dz / l, 0, -dx / l);
  const hr = holeState.diameter / 2;
  const pd = Math.min(l, hr * 0.95, e.len * 0.5);
  e.pivot.set(e.fromPos.x + dx / l * pd, e.fromY, e.fromPos.z + dz / l * pd);
  // 滑り込み: 本家は重心がほぼ穴中心まで寄る (長さの40〜60%)。v5 で拡大
  e.slide = Math.min(l * 0.7, e.len * 0.5);
  e.slideDir.set(dx / l, 0, dz / l);
}
function startSwallow(e) {
  e.state = 'swallowing';
  e.t = 0;
  const ratio = e.size / holeState.diameter;
  let dur = SWALLOW_DUR[e.kind] || 0.5;
  if (ratio > 0.7) dur *= 1 + (ratio - 0.7) / 0.3 * 0.3; // 縁に近いほど時間がかかる
  const d0 = Math.hypot(e.pos.x - holeState.pos.x, e.pos.z - holeState.pos.z);
  if (d0 < holeState.diameter * 0.25) dur *= 0.65; // 中心合わせで落下が速くなる (v5: 範囲と効果を拡大)
  e.dur = dur;
  e.hangFrac = Math.min(0.55, (HANG_BASE[e.kind] || 0.2) + Math.max(0, (ratio - 0.7) / 0.3) * 0.25);
  e.sinkStart = SINK_START[e.kind] ?? 0.2;
  // 最大傾斜: 長い物ほど抑える（遠端が大きく振れて隣接物にめり込むのを防ぐ）。
  // v5: 下限 0.35→0.55。本家建物は 30〜55° 傾くが、従来は実効 14〜28° に潰れていた
  e.tiltMax = (TILT_MAX[e.kind] || 1.0) *
    THREE.MathUtils.clamp(holeState.diameter / Math.max(e.len, holeState.diameter), 0.55, 1);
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
  e.fromQuat = o.quaternion.clone();
  e.fromY = o.position.y;
  if (!e.tiltAxis) { e.tiltAxis = new THREE.Vector3(); e.pivot = new THREE.Vector3(); e.slideDir = new THREE.Vector3(); }
  aimSwallow(e);
  // 沈下量: 物の高さ分＋余裕（上端が地面の下に隠れるまで）
  e.sinkTotal = e.height + 0.4;
}
// フェーズAの間に穴が離れた場合: 落ちずに元の姿勢へ戻す（穴が無い場所で
// 対象だけが沈む違和感の対策）
function cancelSwallow(e) {
  e.state = 'idle';
  e.t = 0;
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
function finishSwallow(e) {
  e.state = 'gone';
  // 成長: 面積に (size/2)^EAT_P × EAT_C を加算（最大径でクランプ）
  const add = Math.pow(e.size / 2, EAT_P) * EAT_C;
  const maxArea = Math.PI * (HOLE_DMAX / 2) * (HOLE_DMAX / 2);
  holeState.area = Math.min(maxArea, holeState.area + add);
  holeState.eaten++;
  applyHoleScale();
  if (e.type === 'inst') {
    for (const p of e.parts) { p.im.setMatrixAt(e.index, _zeroM4); p.im.instanceMatrix.needsUpdate = true; }
  } else if (e.type === 'car') {
    e.car.obj.visible = false;
    e.car.respawnT = 6; // テスト版仕様: 6秒後にマップ端から補充
  } else if (e.type === 'walker') {
    e.walker.obj.visible = false;
    e.walker.dead = true; e.walker.swallowing = false;
    e.walker.respawnT = 5; // テスト版仕様: 5秒後に歩道ループへ補充
  } else if (e.type === 'animal') {
    e.animal.obj.visible = false;
    e.animal.dead = true; e.animal.swallowing = false;
    e.animal.respawnT = 6; // テスト版仕様: 6秒後に徘徊エリアへ補充
  } else {
    e.obj.visible = false;
  }
}
// 姿勢の一括適用（落下・揺れ共通）。inst はダミー行列を全 part へ伝播する。
function applyEdiblePose(e, pos, quat) {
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
// 落ちない物（幅が穴より大きい）が縁に重なっている間の揺れ（本家 wobble）
function wobbleEdible(e) {
  e.wobbling = true;
  const dx = holeState.pos.x - e.pos.x, dz = holeState.pos.z - e.pos.z;
  const l = Math.hypot(dx, dz) || 1;
  const seed = e.pos.x * 12.9898 + e.pos.z * 78.233;
  _tiltQ.setFromAxisAngle(_pv.set(dz / l, 0, -dx / l), Math.sin(simTime * 9 + seed) * 0.09); // v5: ゆっくり大きく (本家の「あと少し」揺れ)
  _q2.copy(_tiltQ).multiply(e.baseQuat);
  _pv.set(e.pos.x, edibleTransform(e).position.y, e.pos.z);
  applyEdiblePose(e, _pv, _q2);
}
function resetWobble(e) {
  e.wobbling = false;
  const o = edibleTransform(e);
  _pv.set(e.pos.x, o.position.y, e.pos.z);
  applyEdiblePose(e, _pv, e.baseQuat);
}
function updateSwallow(dt) {
  const hr = holeState.diameter / 2;
  const D = holeState.diameter;
  for (const e of edibles) {
    if (e.state === 'idle') {
      const dx = e.pos.x - holeState.pos.x, dz = e.pos.z - holeState.pos.z;
      const dist = Math.hypot(dx, dz);
      if (e.size <= D) {
        if (e.wobbling) resetWobble(e);
        // フットプリント重なり判定（監査 H2）: 細長い物は中心が円外でも車体が
        // 穴に十分掛かっていれば落ち、大物は重心が縁を越えた分で落ちる。
        // 小物は従来どおり中心が円内に入った時点で落ちる（加算は僅か）。
        // v5: 係数 0.35→0.55 に拡大し、車は車体の過半が掛かれば落ちる条件を追加
        // (本家実写比較: 従来は中心距離ベースで走行車が発動前に離脱し落下ゼロだった)
        let trig = hr + Math.max(0, e.len - e.size) * 0.55 + e.size * 0.15;
        if (e.kind === 'car') trig = Math.max(trig, hr + e.len * 0.5);
        if (dist <= trig) startSwallow(e);
      } else if (e.size <= D * 1.3 && (e.type === 'obj' || e.type === 'inst')) {
        // 落ちないが縁に重なる物は揺れて「あと少し」を伝える
        if (dist < hr + e.len * 0.5) wobbleEdible(e);
        else if (e.wobbling) resetWobble(e);
      } else if (e.wobbling) resetWobble(e);
    }
    if (e.state !== 'swallowing') continue;
    e.t += dt;
    const k = Math.min(1, e.t / e.dur);
    if (k < e.hangFrac) {
      // フェーズA 不安定化: 縁で引っかかって微振動しつつ、少しずつ傾き始める。
      // 穴は動き続けるので、角度が小さいこの間だけ倒れ方向・支点を現在の
      // 穴位置へ合わせ直す。穴が離れたら落下を取りやめる
      const u = k / e.hangFrac;
      const away = Math.hypot(e.pos.x - holeState.pos.x, e.pos.z - holeState.pos.z);
      if (away > hr + e.len * 0.9 + 2.0) { cancelSwallow(e); continue; } // v5: 緩和 (同時落下を妨げない)
      aimSwallow(e);
      _leanQ.setFromAxisAngle(e.tiltAxis, e.tiltMax * LEAN_FRAC * u);
      // 小物は微振動を掛けない (本家は小物が静止→急変せず即座に沈む。比較分析 提案2)
      const vib = e.kind === 'prop' ? 0 : Math.sin(e.t * 30) * 0.045 * (1 - u);
      _tiltQ.setFromAxisAngle(e.tiltAxis, e.tiltMax * LEAN_FRAC * u + vib);
      _q2.copy(_tiltQ).multiply(e.fromQuat);
      // 位置はリーン分のみ支点まわりで回す（微振動で位置が暴れないように）
      _pv.copy(e.fromPos); _pv.y = e.fromY;
      _pv.sub(e.pivot).applyQuaternion(_leanQ).add(e.pivot);
      applyEdiblePose(e, _pv, _q2);
    } else {
      // フェーズB 傾倒+滑り込み+沈下（支点・軸はフェーズA終了時点のもの）
      const u = (k - e.hangFrac) / (1 - e.hangFrac);
      // 傾倒: フェーズAの傾きから連続し、重心が支点を越えたら加速する
      _tiltQ.setFromAxisAngle(e.tiltAxis,
        e.tiltMax * (LEAN_FRAC + (1 - LEAN_FRAC) * Math.pow(u, 1.6))); // v5: 後半加速を強化 (等速感の解消)
      _q2.copy(_tiltQ).multiply(e.fromQuat);
      // 支点まわりの回転で位置を決める
      _pv.copy(e.fromPos); _pv.y = e.fromY;
      _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
      // 滑り込み: 重心が穴の内側へ寄る（全距離は寄せない）
      const sf = u * u * (3 - 2 * u);
      _pv.x += e.slideDir.x * e.slide * sf;
      _pv.z += e.slideDir.z * e.slide * sf;
      // 沈下: 大きい物ほど傾倒を先に見せ、後半に加速しながら沈む
      const su = THREE.MathUtils.clamp((u - e.sinkStart) / (1 - e.sinkStart), 0, 1);
      _pv.y = e.fromY - e.sinkTotal * Math.pow(su, 2.2);
      applyEdiblePose(e, _pv, _q2);
    }
    if (k >= 1) finishSwallow(e);
  }
}

/* ---------- input: floating joystick + keyboard ---------- */
// 確定仕様: 画面のどこを触ってもそこが起点になるフローティングジョイスティック、
// 全方向アナログ（斜め含む・方向補正なし）、倒し量で速度が変わる。
const joy = { x: 0, y: 0, mag: 0 };
{
  const zone = document.getElementById('joy-zone');
  const knob = document.getElementById('joy-knob');
  const base = document.getElementById('joy-base');
  let activeId = null, cx = 0, cy = 0;
  let pointerAlive = false; // Pointer Events が実際に発火したら true（Touch 経路と二重化防止）
  const R = 52; // この距離で最大倒し (mag=1)
  function start(id, x, y) {
    if (activeId !== null) return;
    activeId = id;
    cx = x; cy = y; // 触れた場所が起点
    base.style.left = cx + 'px'; base.style.top = cy + 'px'; base.style.display = 'block';
    knob.style.left = cx + 'px'; knob.style.top = cy + 'px'; knob.style.display = 'block';
    move(id, x, y);
  }
  function move(id, x, y) {
    if (id !== activeId) return;
    const dx0 = x - cx, dy0 = y - cy;
    const d = Math.hypot(dx0, dy0);
    const cl = d > R ? R / d : 1;
    knob.style.left = (cx + dx0 * cl) + 'px';
    knob.style.top = (cy + dy0 * cl) + 'px';
    const m = Math.min(d, R) / R;
    if (m < 0.10) { joy.x = joy.y = 0; joy.mag = 0; }
    else { joy.x = (dx0 / (d || 1)) * m; joy.y = (dy0 / (d || 1)) * m; joy.mag = m; }
  }
  function end(id) {
    if (id !== activeId) return;
    activeId = null; joy.x = joy.y = 0; joy.mag = 0;
    base.style.display = 'none'; knob.style.display = 'none';
  }
  // 第一経路: Pointer Events
  zone.addEventListener('pointerdown', e => {
    pointerAlive = true;
    try { zone.setPointerCapture(e.pointerId); } catch (_) { /* 合成イベント等では失敗しうる */ }
    start(e.pointerId, e.clientX, e.clientY);
  });
  zone.addEventListener('pointermove', e => move(e.pointerId, e.clientX, e.clientY));
  zone.addEventListener('pointerup', e => end(e.pointerId));
  zone.addEventListener('pointercancel', e => end(e.pointerId));
  // フォールバック: Touch Events（Pointer Events が発火しない WebView 環境用）。
  // Pointer Events 対応ブラウザでは pointerdown が touchstart より先に発火する
  // ため、pointerAlive が立っていれば Touch 経路は無効化され二重処理にならない。
  zone.addEventListener('touchstart', e => {
    if (pointerAlive) return;
    if (e.cancelable) e.preventDefault();
    const t = e.changedTouches[0];
    if (t) start('t' + t.identifier, t.clientX, t.clientY);
  }, { passive: false });
  zone.addEventListener('touchmove', e => {
    if (pointerAlive) return;
    if (e.cancelable) e.preventDefault(); // スクロール/ズーム抑止
    for (const t of e.changedTouches) move('t' + t.identifier, t.clientX, t.clientY);
  }, { passive: false });
  const touchEnd = e => {
    if (pointerAlive) return;
    for (const t of e.changedTouches) end('t' + t.identifier);
  };
  zone.addEventListener('touchend', touchEnd);
  zone.addEventListener('touchcancel', touchEnd);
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
  // AUTOTEST 時は自動運転しない（検証は __setHolePos 等のフックで直接操作する）
  return { x, y, mag };
}

/* ---------- main loop ---------- */
const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
let frames = 0;
window.__perf = { calls: 0, tris: 0 };
window.__perfDebug = () => ({ ...window.__perf, cars: cars.length, walkers: walkers.length });

function tick() {
  requestAnimationFrame(tick);
  const frameDt = AUTOTEST ? 1 / 30 : Math.min(clock.getDelta(), 1.0);
  const steps = Math.max(1, Math.ceil(frameDt / (1 / 30)));
  const dt = frameDt / steps;
  for (let i = 0; i < steps; i++) stepFrame(dt);
  renderer.render(scene, camera);
  window.__perf.calls = renderer.info.render.calls;
  window.__perf.tris = renderer.info.render.triangles;
  frames++;
  if (frames === 30) window.__protoReady = true;
}

// 検証用: レンダリングを介さずシミュレーションだけを高速に進める
window.__stepSim = (sec) => {
  const n = Math.max(0, Math.round(sec / (1 / 30)));
  for (let i = 0; i < n; i++) stepFrame(1 / 30);
};
function stepFrame(dt) {
  simTime += dt;
  const { x, y, mag } = inputVector();

  updateTraffic(dt);
  updateWalkers(dt);
  updateAnimals(dt);

  if (holeGroup) {
    // 穴の移動: 加減速つき。最大速度は大きい穴ほど少し遅くなる。
    // v4.3: 「大きいときに遅すぎてストレス」との指摘で底上げ＋低下を緩やかに。
    // 従来 6.2×(1-0.28g) の実測: 6.20 (D=1.6) / 5.74 (D=8) / 5.39 (D=13) / 4.46 m/s (D=26、初期の72%)。
    // m/s では72%でも、カメラが最大で約5.6倍引くため画面相対速度は約1/8まで落ちていた。
    // 新カーブ 7.4×(1-0.35g): 7.40 / 6.72 / 6.19 / 4.81 m/s (D=26 で初期の65%を確保し、
    // 全サイズで従来以上)。加減速の blend は従来のまま (手触り維持)。
    const maxSpeed = 7.4 * (1 - 0.35 * growthSmooth);
    const tvx = x * mag * maxSpeed, tvz = y * mag * maxSpeed;
    const blend = 1 - Math.exp(-dt * (mag > 0.01 ? 5.5 : 8)); // 離したときは速めに止まる
    holeState.vel.x += (tvx - holeState.vel.x) * blend;
    holeState.vel.z += (tvz - holeState.vel.z) * blend;
    holeState.speed = Math.hypot(holeState.vel.x, holeState.vel.z);
    holeState.pos.x = THREE.MathUtils.clamp(holeState.pos.x + holeState.vel.x * dt, -WORLD.x, WORLD.x);
    holeState.pos.z = THREE.MathUtils.clamp(holeState.pos.z + holeState.vel.z * dt, -WORLD.z, WORLD.z);
    // 穴の高さは地面種別へ滑らかに追従（道路 0.16 / 公園 約0.0、監査 M6）
    holeGroundY += (groundYAt(holeState.pos.x, holeState.pos.z) - holeGroundY) * (1 - Math.exp(-8 * dt));
    holeGroup.position.set(holeState.pos.x, holeGroundY, holeState.pos.z);
    // 影カメラは穴に追従（範囲 ±62m に絞った分、解像度が上がる）
    sun.position.set(holeState.pos.x - 50, 80, holeState.pos.z - 35);
    sun.target.position.set(holeState.pos.x, 0, holeState.pos.z);
    sun.target.updateMatrixWorld();

    // 表示直径は論理直径へ滑らかに追従する（v4.3: 1個吸うごとの跳ねを消す。
    // 時定数 約0.33s）。見た目の拡縮・カメラ・成長度は表示直径ベースにする
    holeState.displayD += (holeState.diameter - holeState.displayD) * (1 - Math.exp(-3.0 * dt));
    if (Math.abs(holeState.diameter - holeState.displayD) < 0.005) holeState.displayD = holeState.diameter;
    applyHoleScale();

    updateSwallow(dt);

    // カメラ: 距離は穴の直径の関数（v4.2）。成長度は速度・FOV 用に維持する
    growthT = THREE.MathUtils.clamp((holeState.displayD - HOLE_D0) / (HOLE_DMAX - HOLE_D0), 0, 1);
    growthSmooth += (growthT - growthSmooth) * (1 - Math.exp(-3 * dt));
    camDistSmooth += (camDistFor(holeState.displayD) - camDistSmooth) * (1 - Math.exp(-2.2 * dt));
    const fov = 50 + 6 * growthSmooth;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const co = camOffset();
    camTarget.set(holeState.pos.x, 0, holeState.pos.z);
    const desired = new THREE.Vector3(camTarget.x, co.height, camTarget.z + co.back);
    camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
    camera.lookAt(camTarget.x, 0.6, camTarget.z);
    if (TOPVIEW) { camera.position.set(0, 345, 0.01); camera.lookAt(0, 0, 0); }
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
    buildHole();
    await buildWalkers();
    await buildAnimals();
    // ?growth= フック: 初期の穴サイズを指定（カメラ検証用に維持）
    if (Number.isFinite(GROWTH_PARAM)) window.__setGrowthT(GROWTH_PARAM);
    growthSmooth = growthT = THREE.MathUtils.clamp((holeState.diameter - HOLE_D0) / (HOLE_DMAX - HOLE_D0), 0, 1);
    camDistSmooth = camDistFor(holeState.diameter);
    const co0 = camOffset();
    camera.position.set(holeState.pos.x, co0.height, holeState.pos.z + co0.back);
    DOM.loading.style.opacity = '0';
    setTimeout(() => DOM.loading.remove(), 600);
    // ローダー経由の場合はスプラッシュを外す
    const splash = document.getElementById('gravity-loader-splash');
    if (splash) splash.remove();
    tick();
  } catch (err) {
    // 画面に文字は出さない（診断は console / __protoError で行う）
    DOM.loading.remove();
    console.error(err);
    window.__protoError = String(err && err.stack || err);
  }
})();
