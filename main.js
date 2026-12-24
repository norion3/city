// City Prototype v16 — CC0アセットで作る街並み試作（Hole.io 風ゲームの土台）
// v6 (素材パック取り込み): /tmp/citydl の4パック (全て CC0) から28モデルを追加。
//   猫・犬 (Kenney Cube Pets、アニメ付き) を動物に、スーパー/ショッピング
//   (kayquer kit-cidade) をショッピング区画のアンカーに、高層ビル
//   (Kenney skyscraper-b/d/e, kit-cidade predio_alto/hotel/apartamentos,
//    retro-town highrise, Kenney building-m) をダウンタウンへ、
//   家バリエーション (Suburban type-g/j/k/n/r/u, kit-cidade 3種) を住宅地へ。
//   詳細は CREDITS.md の v6 節を参照。
//   あわせて実機フィードバック: (1) 吸い込みの可視化 (下記 swallowing 節),
//   (2) 小物配置の整列化 — マーケットは売り場レイアウト、工業ヤードは面を
//   揃えた3種レイアウト、歩道小物は固定スロット、駐車車両は等間隔に変更し、
//   ランダムな位置ずれ・回転を排除した。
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
const WORLD = { x: 170, z: 170 }; // playable bounds (half extents) — v16: マップ拡張 (約344m四方)
const params = new URLSearchParams(location.search);
const AUTOTEST = params.has('autotest');
const TOPVIEW = params.has('topview');
const GROWTH_PARAM = parseFloat(params.get('growth')); // camera test hook: ?growth=0..1

const hash2 = (a, b) => { const v = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return v - Math.floor(v); };

/* ---------- DOM self-generation (ローダー対応) ---------- */
// v11: 手動ズーム (くねくね式の二層構造: 成長連動の自動距離 × 手動倍率)。
// 状態は ensureDom (ボタン生成) より前に宣言する (TDZ 回避)
// v12: ズームアウト側を拡張 (実機要望「全体が見えるように、綺麗な
// 街並みを見せたい」)。ただし全町が見える距離までは行かない (ユーザー
// 指示: 処理負荷的にやりすぎない、程よいところで止める)。下限 0.30 は
// 実測で選定 (D=8・市場側視点。ドローコール/三角形数): 0.40→763calls/
// 1.24M tris、0.34→968/1.32M、0.30→1064/1.37M、0.26→1132/1.39M。
// 0.30 で視界は約190mに広がり街並みとして成立し、負荷増も +39%/+10%
// に収まる。0.26 以先は構図の伸びが鈍る割にコール増が続くため止めた。
// 距離の絶対上限は 300m にクランプ。刻みは 0.12→0.14 (タップ数抑制)
const ZOOM_MIN = 0.30, ZOOM_MAX = 1.6, ZOOM_STEP = 0.14;
let zoomTarget = 1, zoomSmooth = 1, camSnapPending = false;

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
      #loading { position:fixed; inset:0; display:flex; flex-direction:column; align-items:center; justify-content:center;
        gap:14px; background:#0b1020; z-index:20; transition:opacity .5s; }
      #loading .spin { width:34px; height:34px; border-radius:50%;
        border:3px solid rgba(255,255,255,.18); border-top-color:rgba(255,255,255,.75);
        animation:citySpin .8s linear infinite; }
      #loading .bar { width:min(240px, 62vw); height:6px; border-radius:3px;
        background:rgba(255,255,255,.14); overflow:hidden; }
      #loading .bar > i { display:block; height:100%; width:0%; border-radius:3px;
        background:#38bdf8; transition:width .18s ease-out; }
      #loading .pct { font-size:14px; font-weight:700; color:#cbd5e1;
        letter-spacing:.04em; min-height:18px; }
      #loading .eta { font-size:11.5px; color:#94a3b8; min-height:15px; }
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
  // v11: 操作ボタン (文字ではなく記号のみ。くねくね配置: ズーム±は右下、
  // リセットは左下)。ジョイスティック (全画面 #joy-zone) の子にせず、
  // 上のレイヤーに独立配置するので、ボタンのタッチが穴の移動として
  // 誤認されることはない。見た目はジョイスティックの円形トーンに合わせる
  const btnCss = {
    position: 'fixed', width: '48px', height: '48px', borderRadius: '50%',
    background: 'rgba(11,16,32,.45)', border: '2px solid rgba(255,255,255,.5)',
    boxShadow: '0 2px 8px rgba(0,0,0,.35)', zIndex: '18', touchAction: 'none',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    cursor: 'pointer', padding: '0',
  };
  const svgAttrs = 'width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"';
  const mkBtn = (id, svg, css) => {
    const b = mk(id, null, `<svg ${svgAttrs}>${svg}</svg>`);
    Object.assign(b.style, btnCss, css);
    return b;
  };
  mkBtn('btn-zoom-in', '<path d="M12 5v14M5 12h14"/>', {
    right: 'calc(16px + env(safe-area-inset-right))', bottom: 'calc(78px + env(safe-area-inset-bottom))',
  });
  mkBtn('btn-zoom-out', '<path d="M5 12h14"/>', {
    right: 'calc(16px + env(safe-area-inset-right))', bottom: 'calc(18px + env(safe-area-inset-bottom))',
  });
  // v12: 左下にボタン群を集約 (くねくねの配置の考え方: 左下に機能ボタン、
  // 右側はズーム)。下から メニュー / 音量 / リセット の縦並び。
  // メニューは今回ボタンだけ (シートの中身は後段フェーズ)
  mkBtn('btn-reset', '<polyline points="2.5 4.5 2.5 10 8 10"/><path d="M4.6 15.5a8.5 8.5 0 1 0 2-8.9L2.5 10"/>', {
    left: 'calc(16px + env(safe-area-inset-left))', bottom: 'calc(138px + env(safe-area-inset-bottom))',
  });
  mkBtn('btn-volume', '<path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15 9.5a4 4 0 0 1 0 5"/><path d="M17.5 7a7.5 7.5 0 0 1 0 10"/>', {
    left: 'calc(16px + env(safe-area-inset-left))', bottom: 'calc(78px + env(safe-area-inset-bottom))',
  });
  mkBtn('btn-menu', '<path d="M4 7h16M4 12h16M4 17h16"/>', {
    left: 'calc(16px + env(safe-area-inset-left))', bottom: 'calc(18px + env(safe-area-inset-bottom))',
  });
  // ローディング表示。v12 まではスピナーのみ (画面に文字を出さない方針)
  // だったが、v13 でユーザー明示依頼により進捗バー＋%＋残り時間の目安を
  // 出す (ロード画面への表示は可。プレイ画面には文字を出さない)
  const loading = mk('loading');
  loading.innerHTML = '<div class="spin"></div>'
    + '<div class="bar"><i id="load-fill"></i></div>'
    + '<div class="pct" id="load-pct"></div>'
    + '<div class="eta" id="load-eta"></div>';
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
  // v7 追加A: 真上寄りの画では高層ビルの「高さ」が伝わらないため、成長に
  // 合わせて俯角を少しずつ緩める。height 比率 0.87 (仰角 約60°) → 0.80
  // (約53°)。序盤は従来どおり真上寄りで穴と周囲の見やすさを保ち、大きく
  // なってカメラが引くほど建物の立面が見える割合を増やす
  const hFrac = 0.87 - 0.07 * growthSmooth;
  const bFrac = Math.sqrt(Math.max(0.05, 1 - hFrac * hFrac));
  // v11: 手動ズームは自動距離 (camDistSmooth) へ割算で重ねる二層構造。
  // 倍率 1.6 でかなり寄り、0.4 で広く見渡せる。距離は 13〜150m に制限
  const dist = THREE.MathUtils.clamp(camDistSmooth / zoomSmooth, 13, 300); // v12: ズームアウト拡張に合わせ上限を拡大
  return { height: dist * hFrac, back: dist * bFrac };
}

const hemi = new THREE.HemisphereLight(0xbfd6e8, 0x53614a, 1.05); // v6: 補助として微増のみ (主対策は太陽角度と配置)
scene.add(hemi);
const sun = new THREE.DirectionalLight(0xfff2dd, 2.2);
// v6 追加8: 日当たり設計。従来の太陽高度は約53°で影の長さは建物高の 0.76 倍
// (60m の塔で 46m) あり、ダウンタウン南東側の区域全体が影に沈んでいた。
// 高度を約68°に上げ影を 0.40 倍まで短縮する: 60m→24m (約1ブロック)、
// 30m→12m (道路+歩道分)、15m→6m (道路内)。方位は北西のまま維持し、
// 影は南東の道路側へ逃がす。追従側 (stepFrame) も同じオフセットを使う
sun.position.set(-34, 105, -24);
sun.castShadow = true;
sun.shadow.mapSize.set(2048, 2048);
// v4.2: 影範囲は穴の周囲 ±62m に絞り、位置は穴に追従させる（stepFrame 内）。
// 街全体 ±92m だと 1テクセル約9cm で粗く、チラつきの一因だった（監査 M2/H3）。
sun.shadow.camera.left = -62; sun.shadow.camera.right = 62;
sun.shadow.camera.top = 62; sun.shadow.camera.bottom = -62;
sun.shadow.camera.far = 260;
sun.shadow.bias = -0.0006;
// v10: normalBias を追加。法線方向へサンプル点をずらし、テクスチャ付き壁面の
// シャドウアクネ (縞模様に沿った暗い斑点) を抑える。ちらつき対策の本命は
// stepFrame 側のテクセルスナップ (下記 SUN_TEXEL)
sun.shadow.normalBias = 0.06;
scene.add(sun);
// v10: テクセルスナップ用の光源空間基底。太陽オフセット (-34,105,-24) は
// 固定なので光源空間の向きは不変であり、基底は一度だけ求めればよい。
// _sunZ は視線の逆向き (target→光源)、_sunX/_sunY が影カメラの右/上
const SUN_TEXEL = 124 / 2048; // 影カメラ幅 124m ÷ マップ 2048 = 1テクセル (m)
const _sunZ = new THREE.Vector3(-34, 105, -24).normalize();
const _sunX = new THREE.Vector3(0, 1, 0).cross(_sunZ).normalize();
const _sunY = new THREE.Vector3().crossVectors(_sunZ, _sunX);

/* ---------- hole ground cut (v6: 本家ステンシル方式の等価実装) ---------- */
// 地面マテリアルに円形 discard を注入し、穴の位置に実際の開口を切る。
// 沈む物は開口 (ピット) の中でのみ地面の下が見え、外側では地面に隠れる。
// ユニフォームは全マテリアルで同じオブジェクトを共有し、穴側から一括更新する
const HOLE_CUT = {
  center: { value: new THREE.Vector2(0, 0) },
  radius: { value: 0 },
  // v7: カットする高さの上限 (穴が今いる地面の高さ)。XZ だけだと、一段高い
  // 地面 (遊園地プラットフォーム等) の上に低い地面のカットが及んだり、逆に
  // 高い地面の上にいる穴の開口が切れなかったりした。高さでゲートし、
  // 「今いる面にだけ開口が切れる」ようにする
  y: { value: 0.16 },
};
function patchGroundMaterial(mat) {
  mat.onBeforeCompile = (shader) => {
    shader.uniforms.uHoleCenter = HOLE_CUT.center;
    shader.uniforms.uHoleCutR = HOLE_CUT.radius;
    shader.uniforms.uHoleY = HOLE_CUT.y;
    shader.vertexShader = shader.vertexShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWP;')
      .replace('#include <project_vertex>', `#include <project_vertex>
        vec4 hwp = vec4(transformed, 1.0);
        #ifdef USE_INSTANCING
          hwp = instanceMatrix * hwp;
        #endif
        vHoleWP = (modelMatrix * hwp).xyz;`);
    shader.fragmentShader = shader.fragmentShader
      .replace('#include <common>', '#include <common>\nvarying vec3 vHoleWP;\nuniform vec2 uHoleCenter;\nuniform float uHoleCutR;\nuniform float uHoleY;')
      .replace('#include <clipping_planes_fragment>', `#include <clipping_planes_fragment>
        if (distance(vHoleWP.xz, uHoleCenter) < uHoleCutR && vHoleWP.y < uHoleY + 0.2) discard;`);
  };
  mat.customProgramCacheKey = () => 'holecut2';
  return mat;
}

/* ---------- ground (grass) ---------- */
{
  const grass = new THREE.Mesh(
    new THREE.PlaneGeometry(520, 520),
    patchGroundMaterial(new THREE.MeshLambertMaterial({ color: 0x69a353 }))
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
window.__loadFailures = []; // v16 (監査 L-中2): 読込失敗を記録し、検証から見えるようにする
async function loadModel(path) {
  if (!cache.has(path)) {
    try { cache.set(path, (await loadGltf(path)).scene); }
    catch (err) {
      // v16: 従来は失敗が握り潰され、欠けたモデルが空グループとして
      // 静かに配置されていた。記録した上で空グループで継続する
      window.__loadFailures.push(path);
      console.warn('loadModel failed:', path, err);
      cache.set(path, new THREE.Group());
    }
  }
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
  // parked vehicles (走行車も同じ表を使う。幅・長さは GLB 実測値、scale=1 時)
  P('truckCargo', 1.1, 'car', 1.17); P('truckGreen', 1.1, 'car', 1.64);
  P('sedan', 1.5, 'car', 2.55); P('taxi', 1.5, 'car', 2.75); P('van', 1.5, 'car', 2.75);
  P('police', 1.5, 'car', 2.9); P('delivery', 1.5, 'car', 3.25);
  P('suv', 1.5, 'car', 2.6); P('hatch', 1.45, 'car', 2.5);
  // v6 追加6: AgentOnAir 働く車 (単位寸法。配置 scale は trafficScale / 個別指定)
  P('amb', 0.47, 'car', 0.99); P('fireTruck', 0.36, 'car', 1.01);
  P('bus', 0.35, 'car', 1.0); P('schoolBus', 0.41, 'car', 1.0);
  P('garbage', 0.42, 'car', 0.99); P('iceCream', 0.51, 'car', 1.0);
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
  B('aoGas', 1.0, 'house', 1.0);
  for (const k of ['indK', 'indL', 'indM', 'indN', 'indQ', 'indR']) B(k, 2.0);
  // v16: 工業バリエーション追加 (Kenney industrial o/p/s/t、CC0) と
  // 新規タワー (kit-cidade predio_alto / kit-predios torre_alta、CC0)
  B('indO', 1.1, 'building', 1.24); B('indP', 1.7, 'building', 1.7);
  B('indS', 2.1, 'building', 2.1); B('indT', 1.7, 'building', 1.72);
  B('kcPredioAlto', 1.9, 'building', 1.9);
  B('megaTorre', 1.27, 'building', 1.22); // v17: def はモデル単位 (原寸 1.27x1.22m)。旧値 19/20 は実効メートルで書かれており、e.size が実寸の約15倍 (285〜304m) になって成長値 (1棟で上限超過) と到達判定が壊れていた。実測フットプリントは scale 15〜17 で 18.3〜20.3m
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
const _zeroM4 = new THREE.Matrix4().makeScale(0, 0, 0);
function modelKeyOf(model) {
  for (const [k, v] of Object.entries(M)) if (v === model) return k;
  return '?';
}
/* v16 (監査 P-高1): インスタンスを 6x6 セクター (約58m四方) ごとに
 * 分割し、frustumCulled を有効にする。従来は全 InstancedMesh が
 * frustumCulled=false で、どのズームでも町全体 (約104万 tris) を
 * 描いていた。セクター分割で視野外のセクターは丸ごと落ちる。
 * 吸い込み対象の登録はセクター単位の parts/index で行うため、
 * 落下中の行列更新・深度フェードは従来どおり個体単位で効く */
const SECT_N = 6, SECT_SIZE = 58, SECT_ORG = -174;
const sectOf = (x, z) =>
  Math.min(SECT_N - 1, Math.max(0, Math.floor((x - SECT_ORG) / SECT_SIZE))) +
  SECT_N * Math.min(SECT_N - 1, Math.max(0, Math.floor((z - SECT_ORG) / SECT_SIZE)));
function flushInstanced() {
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
            m4.compose(pv.set(t.x, t.y, t.z), q, sv.set(t.scale, t.scale, t.scale));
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
            const dummy = new THREE.Object3D();
            dummy.position.set(t.x, t.y, t.z);
            dummy.quaternion.copy(q);
            dummy.scale.setScalar(t.scale);
            dummy.updateMatrix();
            regEdible(modelKeyOf(model), def.size * t.scale, def.kind, {
              type: 'inst', parts, index: i, dummy, dummyBaseScale: t.scale,
              len: (def.len || def.size) * t.scale, height: modelH * t.scale,
              baseQuat: q.clone(),
              pos: new THREE.Vector3(t.x, t.y, t.z),
            });
          });
        }
      }
    }
  }
  instLists.clear();
  buildIndiv();
}
function mHBox(model) { const b = new THREE.Box3().setFromObject(model); return Math.max(0.1, b.max.y - b.min.y); }
// 建物など: ジオメトリ/マテリアルを共有する個別オブジェクトとして配置する。
// (clone はジオメトリ・マテリアル参照を共有するため描画コール増は棟数のみ)
function buildIndiv() {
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
const ROAD_T = [-18, -14, -10, -6, -2, 2, 6, 10, 14, 18]; // road tile coords — v16: 外周道路を追加し 10x10 交差点へ
const TILE_MIN = -21, TILE_MAX = 21; // v16: タイル座標の範囲 (ブロック端 +-21)
const ROAD_XS = ROAD_T.map(t => t * TILE);           // [-112,-80,-48,-16,16,48,80,112]
const ROAD_ZS = ROAD_T.map(t => t * TILE);
const isRoadT = t => ROAD_T.includes(t);
// block tile ranges between roads (index 0..8, west->east / north->south)
const BLOCKS = [[-21, -19], [-17, -15], [-13, -11], [-9, -7], [-5, -3], [-1, 1], [3, 5], [7, 9], [11, 13], [15, 17], [19, 21]]; // v16: 11x11 ブロック (内側9x9のタイル範囲は従来と同一で、添字だけ +1 ずれる)
// zones per block [row][col] — v5: 区画ごとに特色を持たせた 9x9 設計。
//   T=ダウンタウン（高層タワー。中心ほど高いスカイラインのグラデーション）
//   C=商業（中層オフィス・店舗） S=ショッピング（商店・スーパー）
//   M=マーケット（小物密集の広場） R=住宅 P=公園 I=工業（南東ベルト）
//   v13: 落下の見やすさを配置の軸に追加 (ユーザー依頼)。カメラは常に
//   穴の南 (+Z) から北を見るため、南側に高い塔が連なると奥の落下が
//   隠れる。ダウンタウンを北寄りに寄せ (南端列 br=4 は中層 C へ)、
//   T の高さにも北ほど高い勾配を付けた。塔は町の北〜外周側の背景に
//   なり、中心〜南のプレイ域は見通しが開ける。影も南側が軽くなる
const ZONES = [
  // v16: 11x11。内側 9x9 は従来の区画割りをそのまま (+1/+1 に移行)。
  // 外周リングは西・北=住宅、東・南東=工業を広げ、'X' は大きなビルが
  // 1棟だけ立つ単独区画 (北・東・西・南の端に点在)。南側の外周は
  // 低い住宅中心にし、視界の抜けを保つ
  ['R', 'C', 'C', 'T', 'X', 'T', 'C', 'C', 'R', 'R', 'R'],
  ['R', 'R', 'R', 'C', 'C', 'S', 'S', 'C', 'R', 'R', 'R'],
  ['R', 'R', 'R', 'C', 'T', 'T', 'C', 'S', 'R', 'R', 'R'],
  ['C', 'C', 'C', 'T', 'T', 'T', 'T', 'C', 'C', 'R', 'R'],
  ['R', 'R', 'C', 'T', 'T', 'T', 'T', 'S', 'M', 'R', 'M'],
  ['R', 'R', 'P', 'C', 'C', 'C', 'C', 'S', 'M', 'I', 'X'],
  ['X', 'R', 'R', 'C', 'C', 'S', 'C', 'M', 'I', 'I', 'I'],
  ['R', 'R', 'R', 'R', 'P', 'R', 'C', 'I', 'I', 'I', 'I'],
  ['R', 'R', 'R', 'R', 'R', 'C', 'C', 'I', 'I', 'I', 'I'],
  ['R', 'R', 'R', 'C', 'R', 'R', 'C', 'I', 'I', 'I', 'I'],
  ['R', 'R', 'C', 'R', 'X', 'R', 'C', 'I', 'I', 'I', 'I'],
];
// ダウンタウンの中心ブロック（高さグラデーションの基準）
const DT_CENTER = { bc: 5, br: 4 }; // v16: 添字 +1/+1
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

/* ---------- v11: 住宅の屋根色バリエーション ---------- */
// Kenney 住宅 (building-type-*) は共有 colormap の緑/オレンジ屋根ばかりで
// 単調だった。対策: 上向き面 (屋根) が参照する colormap 画素を特定し、
// その画素領域だけ色相を落ち着いたパレットへ置換したテクスチャ変種を
// 共有生成する (壁・ドア等の画素は触らないため質感はそのまま)。
// 割り当てはタイル座標ハッシュで決定的に行い、隣接タイルと同色になる
// 場合はずらす (同じ色の固まりと色の喧嘩を防ぐ)。元の色も厚めに残す
const ROOF_PALETTE = [ // [色相 0..1, 彩度] — 明度は元の画素を保持する
  [0.045, 0.40], // テラコッタ
  [0.58, 0.15],  // スレート青灰
  [0.07, 0.28],  // 茶
  [0.0, 0.0],    // 濃灰
  [0.025, 0.36], // 赤茶
  [0.11, 0.26],  // ベージュ
];
// スロット (0 = モデル元の色)。元の色を 2/10 残し、新色を均等に混ぜる
const ROOF_SLOTS = [0, 0, 1, 2, 3, 4, 5, 6, 1, 4];
const roofMatsByMaterial = new Map(); // 元マテリアル -> [元, 変種1..6]
const roofAssign = new Map();          // "tx,tz" -> スロット番号
function pickRoofSlot(x, z) {
  const tx = Math.round(x / TILE), tz = Math.round(z / TILE);
  let s = Math.floor(hash2(tx * 3.7 + 11.3, tz * 9.1 + 4.2) * ROOF_SLOTS.length) % ROOF_SLOTS.length;
  const taken = new Set();
  for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1], [1, 1], [1, -1], [-1, 1], [-1, -1]]) {
    const v = roofAssign.get((tx + dx) + ',' + (tz + dz));
    if (v !== undefined) taken.add(ROOF_SLOTS[v]);
  }
  let guard = 0;
  while (taken.has(ROOF_SLOTS[s]) && guard++ < ROOF_SLOTS.length) s = (s + 1) % ROOF_SLOTS.length;
  roofAssign.set(tx + ',' + tz, s);
  return s;
}
function rgbToHsl(r, g, b) {
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2;
  if (mx === mn) return [0, 0, l];
  const d = mx - mn, s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
  let h = mx === r ? (g - b) / d + (g < b ? 6 : 0) : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, s, l];
}
function hslToRgb(h, s, l) {
  if (s === 0) return [l, l, l];
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = t => {
    if (t < 0) t += 1; if (t > 1) t -= 1;
    if (t < 1 / 6) return p + (q - p) * 6 * t;
    if (t < 1 / 2) return q;
    if (t < 2 / 3) return p + (q - p) * (2 / 3 - t) * 6;
    return p;
  };
  return [f(h + 1 / 3), f(h), f(h - 1 / 3)];
}
// モデルの上向き面が参照する画素 (シード) を集め、同色領域へ広げる
function roofSeedPixels(model, W, H) {
  const seeds = [];
  const vA = new THREE.Vector3(), vB = new THREE.Vector3(), vC = new THREE.Vector3();
  const e1 = new THREE.Vector3(), e2 = new THREE.Vector3(), nrm = new THREE.Vector3();
  model.traverse(n => {
    if (!n.isMesh || !n.geometry) return;
    const g = n.geometry, p = g.attributes.position, uv = g.attributes.uv;
    if (!p || !uv) return;
    const idx = g.index;
    const tri = (a, b, c) => {
      vA.fromBufferAttribute(p, a); vB.fromBufferAttribute(p, b); vC.fromBufferAttribute(p, c);
      e1.subVectors(vB, vA); e2.subVectors(vC, vA); nrm.crossVectors(e1, e2);
      const nl = nrm.length() || 1;
      if (nrm.y / nl < 0.35) return; // 屋根面のみ (急勾配の切妻屋根も拾う。壁は垂直なので混ざらない)
      const cu = (uv.getX(a) + uv.getX(b) + uv.getX(c)) / 3;
      const cv = (uv.getY(a) + uv.getY(b) + uv.getY(c)) / 3;
      const px = Math.min(W - 1, Math.max(0, Math.round(cu * (W - 1))));
      const py = Math.min(H - 1, Math.max(0, Math.round(cv * (H - 1))));
      seeds.push(py * W + px);
    };
    if (idx) for (let i = 0; i < idx.count; i += 3) tri(idx.getX(i), idx.getX(i + 1), idx.getX(i + 2));
    else for (let i = 0; i + p.count; i += 3) tri(i, i + 1, i + 2);
  });
  return seeds;
}
function prepareRoofVariants() {
  try {
    const houseKeys = Object.keys(M).filter(k => /^h[A-Z]$/.test(k));
    if (!houseKeys.length) return;
    let srcTex = null;
    for (const k of houseKeys) {
      M[k].traverse(n => { if (!srcTex && n.isMesh && n.material && n.material.map && n.material.map.image) srcTex = n.material.map; });
      if (srcTex) break;
    }
    if (!srcTex) return;
    const img = srcTex.image, W = img.width, H = img.height;
    if (!W || !H) return;
    const cv = document.createElement('canvas'); cv.width = W; cv.height = H;
    const ctx = cv.getContext('2d', { willReadFrequently: true });
    ctx.drawImage(img, 0, 0);
    const base = ctx.getImageData(0, 0, W, H);
    // 全住宅モデルの屋根シードを集め、同色 (許容差内) の連結領域へ広げる
    const mask = new Uint8Array(W * H);
    const bd = base.data;
    const similar = (i, r, g, b) => {
      const o = i * 4;
      return Math.abs(bd[o] - r) <= 10 && Math.abs(bd[o + 1] - g) <= 10 && Math.abs(bd[o + 2] - b) <= 10;
    };
    const stack = [];
    for (const k of houseKeys) {
      for (const s of roofSeedPixels(M[k], W, H)) {
        if (mask[s]) continue;
        const o = s * 4, r = bd[o], g = bd[o + 1], b = bd[o + 2];
        stack.push(s); mask[s] = 1;
        while (stack.length) {
          const i = stack.pop(), x = i % W, y = (i / W) | 0;
          for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
            const xx = x + dx, yy = y + dy;
            if (xx < 0 || yy < 0 || xx >= W || yy >= H) continue;
            const j = yy * W + xx;
            if (!mask[j] && similar(j, r, g, b)) { mask[j] = 1; stack.push(j); }
          }
        }
      }
    }
    // パレットごとの変種テクスチャ (屋根画素だけ色相/彩度を置換、明度保持)
    const variantTex = ROOF_PALETTE.map(([h, s]) => {
      const id = new ImageData(new Uint8ClampedArray(bd), W, H);
      const d = id.data;
      for (let i = 0; i < W * H; i++) {
        if (!mask[i]) continue;
        const o = i * 4;
        const [, , l] = rgbToHsl(d[o] / 255, d[o + 1] / 255, d[o + 2] / 255);
        const [r, g, b] = hslToRgb(h, s, l);
        d[o] = r * 255; d[o + 1] = g * 255; d[o + 2] = b * 255;
      }
      const c2 = document.createElement('canvas'); c2.width = W; c2.height = H;
      c2.getContext('2d').putImageData(id, 0, 0);
      const t = new THREE.CanvasTexture(c2);
      t.flipY = srcTex.flipY; t.colorSpace = srcTex.colorSpace;
      t.wrapS = srcTex.wrapS; t.wrapT = srcTex.wrapT;
      return t;
    });
    for (const k of houseKeys) {
      M[k].traverse(n => {
        if (!n.isMesh || !n.material || !n.material.map || roofMatsByMaterial.has(n.material)) return;
        const orig = n.material;
        roofMatsByMaterial.set(orig, [orig, ...variantTex.map(t => {
          const c = orig.clone(); c.map = t; c.needsUpdate = true; return c;
        })]);
      });
    }
  } catch (err) { console.error('roof variants skipped:', err); }
}

/* ---------- city layout ---------- */
let M = {}; // loaded models
/* ---------- v13: ロード進捗 (ユーザー依頼: バー + % + 残り時間の目安) ----------
 * 実進捗の配分: モデルの読み込み 0〜78% / 歩行者 78〜88% / 動物 88〜97% /
 * 仕上げで 100%。単調増加を保証し、完了までは 99.5% で止める (100% は
 * 実際に終わったときだけ)。残り時間は経過実績からの推定を平滑化し、
 * 5秒単位の「目安」として表示する (精度を偽らない)。
 * 表示先は main.js 自前の #loading と、GRAVITY 側スプラッシュ
 * (gravity_loader.html の #loader-status 等) の両方 */
const LOAD_T0 = performance.now();
let loadFrac = 0, loadEtaSmooth = -1;
function setLoadProgress(f) {
  f = Math.min(0.995, Math.max(loadFrac, f));
  loadFrac = f;
  const pct = Math.floor(f * 100);
  const fill = document.getElementById('load-fill');
  if (fill) fill.style.width = (f * 100).toFixed(1) + '%';
  const pe = document.getElementById('load-pct');
  if (pe) pe.textContent = '読み込み中 ' + pct + '%';
  const sp = document.getElementById('loader-status');
  if (sp) sp.textContent = 'データ読み込み中... ' + pct + '%';
  const sf = document.getElementById('loader-progress-fill');
  if (sf) sf.style.width = (f * 100).toFixed(1) + '%';
  let etaTxt = '';
  if (f > 0.04 && f < 0.995) {
    const elapsed = (performance.now() - LOAD_T0) / 1000;
    const raw = elapsed * (1 - f) / Math.max(0.01, f);
    loadEtaSmooth = loadEtaSmooth < 0 ? raw : loadEtaSmooth * 0.7 + raw * 0.3;
    etaTxt = 'あと約' + Math.max(5, Math.round(loadEtaSmooth / 5) * 5) + '秒 (目安)';
  }
  const ee = document.getElementById('load-eta');
  if (ee) ee.textContent = etaTxt;
  const se = document.getElementById('loader-progress-eta');
  if (se) se.textContent = etaTxt;
}
function finishLoadProgress() {
  loadFrac = 1;
  const fill = document.getElementById('load-fill');
  if (fill) fill.style.width = '100%';
  const pe = document.getElementById('load-pct');
  if (pe) pe.textContent = '読み込み中 100%';
  const sp = document.getElementById('loader-status');
  if (sp) sp.textContent = 'データ読み込み中... 100%';
  const sf = document.getElementById('loader-progress-fill');
  if (sf) sf.style.width = '100%';
  const se = document.getElementById('loader-progress-eta');
  if (se) se.textContent = '';
  const ee = document.getElementById('load-eta');
  if (ee) ee.textContent = '';
}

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
    kcCasaMadeira: 'assets/houses/kc-casa-madeira.glb',
    // v5: 未使用在庫から追加した建物バリエーション
    // v11: vinApt1/vinApt2 はちらつきのため除外 (読込停止)
    // v6 キュレーション: aoSky/aoApt/aoHouse/aoTower は質感が街に合わず
    // 配置から外したため読み込み自体も廃止 (ao-tower は ao-sky の複製で
    // 二重取得になっていた分も含め約2.6MB の取得削減)
    aoGas: 'assets/town/ao-gas.glb',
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
    // v6 追加6: AgentOnAir City (CC0) の働く車 + ランドマークタワー
    amb: 'assets/cars/ambulance.glb', fireTruck: 'assets/cars/fire-truck.glb',
    bus: 'assets/cars/bus.glb', schoolBus: 'assets/cars/school-bus.glb',
    garbage: 'assets/cars/garbage-truck.glb', iceCream: 'assets/cars/icecream-truck.glb',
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
            m.map.minFilter = THREE.LinearMipmapLinearFilter;
            m.map.anisotropy = maxAniso;
            m.map.needsUpdate = true;
          }
        });
      });
    }
  }
  prepareRoofVariants(); // v11: 住宅の屋根色バリエーション (配置前に準備)

  // v6 追加6: AgentOnAir 車両/タワーは原点が中心にあるため、接地するよう
  // 子要素を上にずらす (clone は子要素の位置を保持するので配置側は無改修)。
  // あわせて交通用の個別スケールを userData に持たせる
  {
    const lift = { amb: 6.2, fireTruck: 6.8, bus: 9, schoolBus: 8.5, garbage: 7, iceCream: 6 };
    for (const [k, sc] of Object.entries(lift)) {
      const t = M[k];
      t.updateMatrixWorld(true);
      const bb = new THREE.Box3().setFromObject(t);
      if (isFinite(bb.min.y) && bb.min.y !== 0) for (const ch of t.children) ch.position.y -= bb.min.y;
      if (sc) t.userData.trafficScale = sc;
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

  defEdibles(M);
  buildTiles();
  buildBlocks();
  for (const [pbc, pbr] of PARK_BLOCKS) buildPark(pbc, pbr);
  buildStreetProps();
  buildLights();
  buildParked();
  buildSpawnSupport();
  flushInstanced();
  initTraffic([M.sedan, M.taxi, M.suv, M.van, M.hatch, M.police, M.delivery,
    // v6 追加6: 働く車を通常交通に混ぜる (救急車・消防車・スクールバス・アイスクリーム車)
    // v7: 緑一色で大きく街の雰囲気に合わないバス (AgentOnAir bus) は交通から除外
    M.amb, M.fireTruck, M.schoolBus, M.iceCream]);
}

/* ----- road + pavement tiles ----- */
function buildTiles() {
  for (let tx = TILE_MIN; tx <= TILE_MAX; tx++) for (let tz = TILE_MIN; tz <= TILE_MAX; tz++) {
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
  // v6: Kenney commercial 追加棟 + kit-cidade 中層 + retro オフィス
  ['bG', 8], ['bH', 8], ['bL', 8], ['kcMisto', 4.6], ['rtOffice', 0.5], // v16: kc 系は実測 1.9 グリッド寸法に対し scale 8 では幅 15.2m になり 8m ピッチで重なっていた (監査 T-中1)。kc は 4.6、rtOffice は 0.5 へ
];
// v6: [key, scale] 形式に統一。kit-cidade の家は実測 1.9 グリッド寸法なので
// scale 3.4 で従来の家 (scale 6.2、実効 ~6.5m) と同等の大きさにする
const housePool = [
  ['hA', 6.2], ['hB', 6.2], ['hC', 6.2], ['hD', 6.2], ['hE', 6.2], ['hF', 6.2],
  ['hG', 6.2], ['hJ', 6.2], ['hK', 6.2], ['hN', 6.2], ['hR', 6.2], ['hU', 6.2],
  ['hC', 6.2], ['hK', 6.2],
  ['kcSobrado', 3.4], ['kcTerraco', 3.4], ['kcGeminadas', 3.4],
  // v11: 住宅バリエーション追加 (kit-cidade casa 系 5 種)
  ['kcCasaMedia', 3.4], ['kcCasaSimplesB', 3.4], ['kcCasaSimplesC', 3.4],
  ['kcCasaSotao', 3.4], ['kcCasaMadeira', 3.4],
];
// v5: ダウンタウン用タワープール (中心ほど高い)。新規取得タワーはここへ追加する
const towerPool = [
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
const shopPool = [
  ['cafe', 1.3], ['bookshop', 1.35], ['townhouse', 1.25], ['aoGas', 12],
  ['bookshop', 1.35], ['bC', 8], ['bE', 8], ['townhouse', 1.25], ['aoGas', 11],
  // v6: kit-cidade のスーパー (mercado) をアンカーとして重み付け追加。
  // shopping は実測 3.9 グリッド寸法なので scale 4 で ~15.6m 幅のモール棟にする
  // v11: kcMercado は実機で壁面がちらつくため除外し、同クラス (幅15.6m・
  // building 種) の kcShopping に置換
  ['kcShopping', 3.4], ['kcShopping', 3.4], ['kcShopping', 3.4], ['kcRest', 4.4], ['kcLoja', 4.4], // v16: 重なり対策
];
const indPool = ['indA', 'indB', 'indC', 'indD', 'indE', 'indF', 'indG', 'indH', 'indI', 'indJ',
  'indK', 'indL', 'indM', 'indN', 'indQ', 'indR', 'indO', 'indP', 'indS', 'indT'];
let poolIdx = 0;
const pickFrom = (pool, a, b) => pool[Math.floor(hash2(a * 1.7 + poolIdx++ * 0.13, b * 2.3) * pool.length) % pool.length];

function buildBlocks() {
  for (let br = 0; br < ZONES.length; br++) for (let bc = 0; bc < ZONES.length; bc++) {
    const zone = ZONES[br][bc];
    if (zone === 'P') continue;
    const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
    for (let tx = tx0; tx <= tx1; tx++) for (let tz = tz0; tz <= tz1; tz++) {
      const x = tx * TILE, z = tz * TILE;
      const h = hash2(tx * 3.1, tz * 4.7);
      const [dx, dz] = roadDir(tx, tz);
      const faceRoad = Math.atan2(dx, dz); // for models whose front is +Z
      // v6 追加6: 施設アンカー (区画の中心タイルに固定配置し、街の目印にする)。
      // 病院=商業寄り、学校=住宅地の公園近く、消防署・警察署・映画館=商業、
      // 遊園地=ショッピング区画1ブロック全体を専有するレジャーアンカー
      const isCenterTile = tx === (tx0 + tx1) / 2 && tz === (tz0 + tz1) / 2;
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
          placeI(M[hk], hx, hz, faceRoad, hs);
          // driveway between house and road
          placeI(M.driveway, x + dx * 3.6, z + dz * 3.6, dx ? 0 : Math.PI / 2, TILE, { cast: false });
          // side fences perpendicular to the facing direction
          // (skip any that would land on a road tile or outside the map)
          const fenceOK = (fx, fz) => {
            const ftx = Math.round(fx / TILE), ftz = Math.round(fz / TILE);
            return ftx >= TILE_MIN && ftx <= TILE_MAX && ftz >= TILE_MIN && ftz <= TILE_MAX && !isRoadT(ftx) && !isRoadT(ftz);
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
            placeI(M.aoJersey, x + 0.4, z + 3.3, 0, 1, { cast: false });
            placeI(M.aoJersey, x + 2.5, z + 3.3, 0, 1, { cast: false });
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

/* ----- park blocks: local u,v in [-12,12] (3-tile block = 24m) ----- */
const PARK_BLOCKS = [[2, 5], [4, 7]]; // [bc, br] — ZONES の 'P' と一致させる (v16: 添字 +1/+1。タイル範囲は従来と同一)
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
function buildStreetProps() {
  const SW = 3.82; // sidewalk prop offset from road centre
  for (let tx = TILE_MIN; tx <= TILE_MAX; tx++) for (let tz = TILE_MIN; tz <= TILE_MAX; tz++) {
    const vRoad = isRoadT(tx) && !isRoadT(tz), hRoad = isRoadT(tz) && !isRoadT(tx);
    if (!vRoad && !hRoad) continue;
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
  // shopping carts + crates near one market corner (v6: カート置き場として整列)
  placeI(M.shopCart, -43.5, 11.5, 0, 1, { cast: false });
  placeI(M.shopCart, -42.4, 11.5, 0, 1, { cast: false });
  placeI(M.crate, -43.8, 13.2, 0, 1.4, { cast: false });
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
  for (const X of ROAD_XS) for (let z = -164; z <= 164; z += 16) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 9)) continue;
    const side = (Math.round(z / 16) % 2 === 0) ? -1 : 1;
    placeI(M.lightSq, X + side * 3.6, z, side < 0 ? -Math.PI / 2 : Math.PI / 2, TILE, { cast: false });
  }
  for (const Z of ROAD_ZS) for (let x = -164; x <= 164; x += 16) {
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

/* ----- spawn food support (v8) ----- */
// マルチ想定スポーン6点のうち、半径30mの局所成長チェーンが弱かった
// 北側2点 (N: -16,-80 / NE: 80,-80) の周辺だけ、既存モデルの小物 (実効
// size<4) を歩道ラインの空き間に構造的に追加し、全スポーンのチェーン
// 上限を D7 以上に揃える (バランス検討メモ第2部 B4/B7 の「スポーン
// 周辺の食料保証」)。成長式・速度・他スポーン周辺には触らない。
// 配置は実測スナップショット上の歩道ラインの空き区間を埋めたもので、
// 列・間隔は既存の街路小物 (8m周期) の中点に揃えてある。
function buildSpawnSupport() {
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
  ];
  for (const [key, x, z, rotY, scale] of rows)
    placeI(M[key], x, z, rotY, scale, { cast: key === 'pTreeB' });
}

/* ----- parked cars on the kerb band + industrial trucks ----- */
function buildParked() {
  const carModels = [M.sedan, M.taxi, M.suv, M.van, M.hatch, M.police, M.delivery];
  let ci = 0;
  const park = (x, z, rotY) => placeI(carModels[ci++ % carModels.length], x, z, rotY, 1.45, { cast: true });
  for (const X of ROAD_XS) for (let z = -162; z <= 162; z += 15) {
    if (ROAD_ZS.some(nz => Math.abs(z - nz) < 8)) continue;
    const h = hash2(X * 1.3, z * 2.9);
    if (h < 0.42) continue;
    const side = h > 0.71 ? 1 : -1;
    park(X + side * 2.8, z, side < 0 ? Math.PI : 0); // v6: 沿道 jitter を廃し等間隔に整列
  }
  for (const Z of ROAD_ZS) for (let x = -162; x <= 162; x += 15) {
    if (ROAD_XS.some(nx => Math.abs(x - nx) < 8)) continue;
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
  // v6 追加6: ゴミ収集車 (働く車) を工業地帯のヤードに駐車。長軸が X 方向の
  // モデルなので rotY 0 で他のトラックと並ぶ向きになる
  placeI(M.garbage, 116, 92, 0, 7, { cast: true });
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
  if (nd === dir) {
    // v15.1 (項目3): 直進時は交差点ボックス内 (-STOP_D → +STOP_D) も
    // 直線セグメントでつなぐ。従来は makeCarSegToStop が +STOP_D から
    // 始まるセグメントへ即切り替えたため、車がボックス幅 (10.8m) を
    // 丸ごと瞬間移動していた (実測: 240 秒で 322 回、全て 10.8m の
    // ジャンプ)。旋回 (ベジェ) は元々ボックス内を連続に結んでいた
    car.seg = lineSeg(lanePoint(B, dir, -STOP_D), lanePoint(B, dir, STOP_D));
    car.s = 0; car.state = 'cross'; car.turnNode = B; car.turnDir = nd;
    return;
  }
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
  const picks = [0, 11, 23, 34, 46, 57, 69, 80, 92, 103, 115, 126, 138, 149, 161, 172, 184, 195, 207, 218,
    // v6: 走行車 20→30台 (賑わい追加)。既存と重ならないエッジから補充
    6, 17, 29, 40, 52, 63, 75, 86, 98, 109];
  picks.forEach((ei, k) => {
    const [from, dir] = edges[ei % edges.length];
    const model = carModels[k % carModels.length];
    const o = model.clone(true);
    o.scale.setScalar(model.userData.trafficScale || (model === carModels[6] ? 1.3 : 1.45));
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
  // v15.1: 補充位置が他車と重なると、重なったまま離れられない組が
  // できるため、開始点の近くに他車がいない候補を優先する (最大5回)
  let from = null, dir = null;
  for (let tries = 0; tries < 5; tries++) {
    const f = edgeNodes[Math.floor(Math.random() * edgeNodes.length)];
    const ds = Object.keys(DIRS).filter(d => neighborNode(f, d));
    const d = ds[Math.floor(Math.random() * ds.length)];
    const sp = lanePoint(f, d, STOP_D);
    const crowded = cars.some(o => o !== car && !o.dead &&
      Math.hypot(o.obj.position.x - sp.x, o.obj.position.z - sp.z) < 7);
    from = f; dir = d;
    if (!crowded) break;
  }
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
  for (let ci = 0; ci < cars.length; ci++) {
    const car = cars[ci];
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
    // v15.1 (項目4): 簡易な車間保持。従来は追従制御がなく、停止線の
    // 行列や減速中の前車へめり込んでいた (監査: 車同士の重なりが
    // 120 秒で 5,042 件、最大 1.66m)。同じ向きの先行車が近ければ、
    // その速度と車間に合わせて目標速度を下げる
    {
      const fx = Math.sin(car.obj.rotation.y), fz = Math.cos(car.obj.rotation.y);
      let lead = null, leadGap = Infinity;
      for (let oi = 0; oi < cars.length; oi++) {
        const o = cars[oi];
        if (o === car || o.dead) continue;
        // 先行車は同じ向きに進む車だけ。交差点で鼻先を突き合わせた
        // 対向車同士が互いを先行車とみなして両方止まり続ける
        // デッドロック (実測: turn 状態のまま速度 0 で固定) を防ぐ
        const ofx = Math.sin(o.obj.rotation.y), ofz = Math.cos(o.obj.rotation.y);
        if (fx * ofx + fz * ofz < 0.5) continue;
        const dx = o.obj.position.x - car.obj.position.x, dz = o.obj.position.z - car.obj.position.z;
        const fwd = dx * fx + dz * fz;
        if (fwd > 10) continue;
        if (fwd < 0.5) {
          // ほぼ重なっている相手 (補充位置が他車と重なった場合など):
          // 自分より後ろの車は相手側の追従に任せ、同位置の場合は
          // 配列の後方を先行とする決め方で片方だけが譲る (両方の車が
          // 止まったまま離れられなくなるデッドロックの回避)
          if (fwd < -0.05) continue;
          if (fwd <= 0.05 && oi < ci) continue;
        }
        if (Math.abs(-dx * fz + dz * fx) > 1.7) continue; // 横ずれが大きい = 別レーン/対向
        const gap = fwd - 4.6; // 車長ぶんを差し引いた実質車間
        if (gap < leadGap) { leadGap = gap; lead = o; }
      }
      if (lead && leadGap < 4.5) {
        target = Math.min(target, Math.max(0, lead.speed * THREE.MathUtils.clamp(leadGap / 3, 0, 1) + (leadGap - 1.2) * 0.8));
      }
    }
    const accel = target > car.speed ? 3.5 : 7;
    car.speed += THREE.MathUtils.clamp(target - car.speed, -accel * dt, accel * dt);
    car.s += car.speed * dt;
    if (car.s >= car.seg.len) {
      if (mustStop) { car.s = car.seg.len; car.speed = 0; }
      else if (car.state === 'turn' || car.state === 'cross') {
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
  // v16: 種ごとに1回パース+clone 化したため、種類の追加が安くなった。
  // 未使用在庫の Kayque crowd (CC0) から marshal を追加。なお pink2 /
  // suit2 / scarf と名付けた在庫は既存の woman-pink / suit / oldwoman と
  // バイト単位で同一だったため採用しない (重複アセットを持たない)
  { path: 'assets/people/kq-marshal.glb', clip: 'andar', phi: 0, scale: 1.0 },
];
const walkers = [];
function blockRing(bc, br) {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  const x0 = Math.max(tx0 * TILE - 4.7, -173), x1 = Math.min(tx1 * TILE + 4.7, 173);
  const z0 = Math.max(tz0 * TILE - 4.7, -173), z1 = Math.min(tz1 * TILE + 4.7, 173);
  return [[x0, z0], [x1, z0], [x1, z1], [x0, z1]];
}
// v15.1 (項目6): 移動体 (人・動物) のテクスチャも自転車と同じ条件
// (NEAREST 系サンプラ + 細い部品/小さい体) のため、線形フィルタ +
// 異方性へ切り替える。テクスチャはキャッシュ共有なので冪等
function smoothGltfTextures(root) {
  const maxAniso = Math.min(8, renderer.capabilities.getMaxAnisotropy());
  const seen = new Set();
  root.traverse(n => {
    if (!n.isMesh) return;
    (Array.isArray(n.material) ? n.material : [n.material]).forEach(m => {
      if (m && m.map && !seen.has(m.map)) {
        seen.add(m.map);
        m.map.magFilter = THREE.LinearFilter;
        m.map.minFilter = THREE.LinearMipmapLinearFilter;
        m.map.anisotropy = maxAniso;
        m.map.needsUpdate = true;
      }
    });
  });
}
/* ---------- v16: スキン付きモデルの clone (種ごとに1回パース) ----------
 * 従来は歩行者・動物の個体ごとに GLB をパースし直しており (歩行者64回
 * +動物46回)、パース回数がロード時間の主因の1つだった (監査 L-高1)。
 * 種ごとに1回だけパースし、個体はこの clone で複製する。ジオメトリと
 * マテリアルは共有し、骨 (Skeleton) だけ個体ごとに作り直すことで、
 * 個体ごとに独立したアニメーション再生ができる */
function cloneSkinned(source) {
  const clone = source.clone(true);
  const srcNodes = [], clnNodes = [];
  source.traverse(o => srcNodes.push(o));
  clone.traverse(o => clnNodes.push(o));
  const nodeMap = new Map();
  srcNodes.forEach((n, i) => nodeMap.set(n, clnNodes[i]));
  const srcSM = srcNodes.filter(o => o.isSkinnedMesh);
  const clnSM = clnNodes.filter(o => o.isSkinnedMesh);
  for (let i = 0; i < srcSM.length && i < clnSM.length; i++) {
    const src = srcSM[i], sm = clnSM[i];
    if (!src.skeleton) continue;
    const bones = src.skeleton.bones.map(b => nodeMap.get(b) || b);
    sm.skeleton = new THREE.Skeleton(bones, src.skeleton.boneInverses);
    sm.bindMatrix.copy(src.bindMatrix);
    sm.bindMatrixInverse.copy(src.bindMatrixInverse);
  }
  return clone;
}
async function buildWalkers() {
  // [personIdx, corners, dir(1=cw order / -1=reverse), speed, phase]
  const jobs = [
    [0, blockRing(5, 5), 1, 1.35, 0.0],    // downtown
    [1, blockRing(4, 4), -1, 1.5, 0.3],    // downtown
    [2, blockRing(2, 5), 1, 1.3, 0.5],     // around park 1
    [7, blockRing(7, 4), -1, 1.45, 0.1],   // shopping
    [4, blockRing(6, 1), 1, 0.95, 0.6],    // shopping north
    [8, blockRing(8, 5), -1, 1.6, 0.2],    // market
    [6, [[-106.2, -10.2], [-85.8, -10.2], [-85.8, 10.2], [-106.2, 10.2]], 1, 1.7, 0.0], // park 1 inner loop
    [1, blockRing(3, 7), -1, 1.4, 0.45],   // residential SW
    [5, blockRing(1, 2), 1, 1.5, 0.7],     // residential NW
    [9, blockRing(9, 3), -1, 1.35, 0.15],  // east edge
    [0, blockRing(4, 7), 1, 1.25, 0.35],   // around park 2
    [6, [[-42.2, 53.8], [-21.8, 53.8], [-21.8, 74.2], [-42.2, 74.2]], -1, 1.55, 0.2], // park 2 inner loop (kid)
    [10, blockRing(7, 6), 1, 1.45, 0.55],  // market south
    [4, blockRing(3, 3), -1, 1.3, 0.8],    // commercial NW
    [11, blockRing(8, 8), 1, 1.5, 0.25],   // industrial edge
    [1, blockRing(5, 8), -1, 1.4, 0.65],   // south central
    [12, blockRing(1, 6), 1, 1.35, 0.9],   // residential W
    [0, blockRing(6, 3), -1, 1.5, 0.05],   // downtown fringe
    // v6: 賑わい追加 (18→38体)。既存ルートと重ならない区画・位相で増員
    [3, blockRing(6, 6), 1, 1.4, 0.15],    // market east
    [5, blockRing(2, 2), -1, 1.45, 0.5],   // NW residential
    [9, blockRing(8, 2), 1, 1.3, 0.75],    // NE commercial
    [2, blockRing(3, 5), -1, 1.5, 0.05],   // park 1 south
    [11, blockRing(7, 7), 1, 1.35, 0.4],   // SE shopping
    [7, blockRing(1, 4), -1, 1.55, 0.6],   // W commercial
    [4, blockRing(9, 6), 1, 1.25, 0.3],    // E market
    [10, blockRing(4, 2), -1, 1.4, 0.85],  // N downtown fringe
    [6, blockRing(6, 8), 1, 1.5, 0.2],     // S industrial edge
    [1, blockRing(2, 7), -1, 1.35, 0.55],  // park 2 west
    [8, blockRing(8, 4), 1, 1.45, 0.1],    // E downtown
    [12, blockRing(5, 2), -1, 1.3, 0.45],  // N central
    [3, blockRing(7, 2), 1, 1.5, 0.7],     // NE
    [5, blockRing(3, 8), -1, 1.4, 0.25],   // S residential
    [9, blockRing(9, 8), 1, 1.35, 0.9],    // SE corner
    [0, blockRing(1, 8), -1, 1.45, 0.35],  // SW corner
    [7, blockRing(4, 5), 1, 1.3, 0.65],    // park 1 east
    [11, blockRing(6, 5), -1, 1.5, 0.5],   // market west
    [2, blockRing(8, 6), 1, 1.4, 0.8],     // E market south
    [6, blockRing(5, 6), -1, 1.35, 0.28],  // center south
    // v11: 増員 (38→64体)。未使用の区画リングへ広く分布させ、賑わいの
    // 偏りをなくす。増量根拠と負荷計測は v11 レポート参照
    [3, blockRing(3, 1), 1, 1.4, 0.2],     // NW commercial
    [5, blockRing(4, 1), -1, 1.5, 0.55],   // N commercial
    [9, blockRing(7, 1), 1, 1.3, 0.8],     // NE commercial
    [11, blockRing(3, 2), -1, 1.45, 0.35], // NW commercial 2
    [7, blockRing(1, 3), 1, 1.35, 0.6],    // W commercial
    [12, blockRing(2, 3), -1, 1.5, 0.1],   // W commercial 2
    [4, blockRing(8, 3), 1, 1.25, 0.45],   // police block
    [10, blockRing(7, 3), -1, 1.4, 0.7],   // E commercial
    [2, blockRing(2, 4), 1, 1.55, 0.25],   // W residential/commercial
    [8, blockRing(3, 4), -1, 1.35, 0.5],   // downtown W
    [0, blockRing(6, 4), 1, 1.45, 0.85],   // downtown E
    [6, blockRing(5, 3), -1, 1.3, 0.15],   // downtown N
    [1, blockRing(5, 4), 1, 1.5, 0.4],     // center
    [9, blockRing(4, 3), -1, 1.4, 0.65],   // downtown NW
    [7, blockRing(4, 6), 1, 1.35, 0.3],    // shopping S
    [3, blockRing(3, 6), -1, 1.45, 0.75],  // center W commercial
    [5, blockRing(2, 6), 1, 1.25, 0.05],   // W residential
    [11, blockRing(1, 5), -1, 1.4, 0.5],   // park 1 west residential
    [12, blockRing(1, 7), 1, 1.3, 0.2],    // SW residential
    [4, blockRing(6, 7), -1, 1.5, 0.6],    // S commercial
    [10, blockRing(5, 7), 1, 1.35, 0.85],  // S residential
    [2, blockRing(9, 4), -1, 1.45, 0.35],  // E residential
    [8, blockRing(9, 2), 1, 1.25, 0.7],    // NE residential
    [0, blockRing(8, 1), -1, 1.4, 0.15],   // NE edge residential
    [6, blockRing(3, 9), 1, 1.5, 0.45],    // S commercial edge
    [1, blockRing(6, 9), -1, 1.35, 0.9],   // S commercial edge 2
    // v16: 増員 (64→100体)。拡張した外周リングの区画へ歩行を広げ、
    // 新種 (index 13〜16) も混ぜる。静止ポーズは入れず全員が歩行
    [8, blockRing(1, 0), 1, 1.4, 0.1],    // N edge commercial
    [7, blockRing(3, 0), -1, 1.3, 0.5],   // N edge
    [10, blockRing(7, 0), 1, 1.45, 0.3],   // N edge east
    [13, blockRing(9, 1), -1, 1.35, 0.7],  // NE outer residential
    [8, blockRing(10, 2), 1, 1.5, 0.2],   // E edge
    [2, blockRing(10, 3), -1, 1.3, 0.6],   // E edge 2
    [7, blockRing(10, 7), 1, 1.4, 0.4],   // E industrial edge
    [5, blockRing(10, 9), -1, 1.35, 0.85], // SE outer
    [10, blockRing(8, 10), 1, 1.45, 0.15], // S edge industrial
    [13, blockRing(6, 10), -1, 1.3, 0.55], // S edge
    [0, blockRing(2, 10), 1, 1.5, 0.35],   // S edge west
    [8, blockRing(0, 9), -1, 1.35, 0.75], // SW outer
    [3, blockRing(0, 7), 1, 1.4, 0.25],    // W outer
    [7, blockRing(0, 4), -1, 1.3, 0.6],   // W outer 2
    [10, blockRing(0, 2), 1, 1.45, 0.45],  // NW outer
    [13, blockRing(1, 8), -1, 1.35, 0.9],  // SW residential outer
    [7, blockRing(9, 5), 1, 1.5, 0.05],    // E market outer
    [8, blockRing(5, 0), -1, 1.4, 0.65],  // N solo tower south
    [9, blockRing(4, 1), 1, 1.3, 0.2],     // N downtown fringe 2
    [7, blockRing(6, 9), -1, 1.45, 0.5],  // S commercial 3
    [10, blockRing(3, 9), 1, 1.35, 0.3],   // S residential outer
    [13, blockRing(9, 8), -1, 1.5, 0.7],   // SE industrial outer
    [1, blockRing(8, 6), 1, 1.4, 0.12],    // market SE outer
    [8, blockRing(2, 2), -1, 1.3, 0.48],  // NW commercial 3
    [4, blockRing(8, 8), 1, 1.35, 0.22],   // SE
    [10, blockRing(1, 5), -1, 1.45, 0.58], // park 1 west outer
    [13, blockRing(5, 6), 1, 1.3, 0.33],   // cinema block
    [6, blockRing(3, 7), -1, 1.55, 0.18],  // school block
    [8, blockRing(7, 3), 1, 1.4, 0.77],   // police block 2
    [2, blockRing(4, 5), -1, 1.5, 0.42],   // center 2
    [7, blockRing(6, 4), 1, 1.35, 0.62],  // downtown S 2
    [10, blockRing(5, 3), -1, 1.3, 0.27],  // downtown N 2
    [13, blockRing(4, 4), 1, 1.45, 0.52],  // downtown center 2
    [8, blockRing(7, 6), -1, 1.4, 0.88],   // market S 2
    [8, blockRing(2, 6), 1, 1.35, 0.06],  // hospital block
    [10, blockRing(9, 4), -1, 1.5, 0.38],  // E residential outer
  ];
  // v16: 種ごとに1回だけパースし、個体は cloneSkinned で複製する
  const parsedPeople = new Map();
  for (const spec of PEOPLE) {
    const g = await loadGltf(spec.path);
    smoothGltfTextures(g.scene); // v15.1 (項目6): 人も NEAREST 系 (細い手足)
    parsedPeople.set(spec.path, g);
  }
  let walkersDone = 0; // v13: ロード進捗 (歩行者 = 78〜88%)
  for (const [pi, corners, dir, speed, phase] of jobs) {
    const spec = PEOPLE[pi];
    const gltf = parsedPeople.get(spec.path);
    walkersDone++; setLoadProgress(0.78 + 0.10 * walkersDone / jobs.length);
    const o = cloneSkinned(gltf.scene);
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
  if (w.edible) { w.edible.state = 'idle'; w.edible.t = 0; clearFallFlags(w.edible); } // v16 (F-中8)
}
/* ---------- v15.1 (項目4): 移動体の軽量回避 ----------
 * 監査 (修正前 120 秒サンプリング) で、歩行者・動物・車が静止物の
 * フットプリントや互い同士と恒常的に重なっていた。重い物理は入れず、
 * (1) 静止物 OBB の空間グリッド + 円の押し戻し (歩行者は描画位置の
 * オフセット、動物はステアリング位置の補正)、(2) 移動体同士の分離、
 * (3) 車の簡易車間保持、で見た目のすり抜けを解消する。グリッドは
 * 初回に 1 回だけ構築し、問い合わせ時は「まだ立っている物」だけを
 * 対象にする (吸い込まれた/倒れた物は自動で対象外になる)。
 * v16 の増員 (歩行者 200・動物 90) でも 1 体あたり近傍セル参照だけ
 * で済む計算量にしてある */
const AVOID_CELL = 4;
const avoidGrid = new Map();
let avoidGridBuilt = false;
// 平らで歩いてよい面 (私道・敷石・マット) は障害物にしない
const AVOID_FLAT = new Set(['driveway', 'pathTile', 'safetyM', 'safetyB']);
function buildAvoidGrid() {
  avoidGridBuilt = true;
  for (const e of edibles) {
    if (e.type !== 'obj' && e.type !== 'inst') continue;
    if (AVOID_FLAT.has(e.key)) continue;
    const obb = _staticOBB(e);
    obb.e = e; obb.r = Math.hypot(obb.hx, obb.hz);
    const x0 = Math.floor((obb.x - obb.r) / AVOID_CELL), x1 = Math.floor((obb.x + obb.r) / AVOID_CELL);
    const z0 = Math.floor((obb.z - obb.r) / AVOID_CELL), z1 = Math.floor((obb.z + obb.r) / AVOID_CELL);
    for (let cx = x0; cx <= x1; cx++) for (let cz = z0; cz <= z1; cz++) {
      const k = cx + ',' + cz;
      if (!avoidGrid.has(k)) avoidGrid.set(k, []);
      avoidGrid.get(k).push(obb);
    }
  }
}
const _avPush = { x: 0, z: 0 };
// 円 (x,z,r) が静止物 OBB 群へめり込む量を、押し戻しベクトルで返す
function avoidPush(x, z, r) {
  _avPush.x = 0; _avPush.z = 0;
  if (!avoidGridBuilt) buildAvoidGrid();
  const cx = Math.floor(x / AVOID_CELL), cz = Math.floor(z / AVOID_CELL);
  // 押し出しは合計しない (kc 系の建物は幅 15.2m を 8m ピッチで
  // 配置するため隣同士の OBB が重なり合い、合計すると数十 m の
  // 過剰なベクトルになって歩行者が吹き飛ぶ。実測 63m)。
  // 基本は最も深く食い込んだ 1 件の最小軸押し出し。ただし複数の
  // OBB が重なる場所 (建物同士の重なりを経路が横切る) では、一方
  // を抜けても他方の中に入るため、各 OBB の両軸の抜け方向を候補
  // とし、「抜けた先の残り食い込み総量」が最小の候補を選ぶ
  const hits = [];
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
    const cell = avoidGrid.get(ix + ',' + iz);
    if (!cell) continue;
    for (const obb of cell) {
      if (obb.e.state !== 'idle' || obb.e.toppled) continue;
      const dx = x - obb.x, dz = z - obb.z;
      const rr = r + obb.r;
      if (dx * dx + dz * dz > rr * rr) continue;
      const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
      const lx = dx * c - dz * s, lz = dx * s + dz * c;
      const qx = Math.abs(lx) - obb.hx, qz = Math.abs(lz) - obb.hz;
      const toWorld = (px, pz) => ({ x: px * c + pz * s, z: -px * s + pz * c });
      if (qx <= 0 && qz <= 0) {
        // 中心が内側: 両軸の抜け方向を候補にする
        const ex = toWorld((lx >= 0 ? 1 : -1) * (-qx + r), 0);
        const ez = toWorld(0, (lz >= 0 ? 1 : -1) * (-qz + r));
        hits.push({ obb, inside: true, main: (-qx < -qz) ? ex : ez, alt: (-qx < -qz) ? ez : ex, depth: Math.min(-qx, -qz) });
      } else {
        const ox = Math.max(qx, 0), oz = Math.max(qz, 0);
        const d = Math.hypot(ox, oz);
        if (d >= r || d === 0) continue;
        const pen = r - d;
        const g = toWorld((lx >= 0 ? ox : -ox) / d * pen, (lz >= 0 ? oz : -oz) / d * pen);
        hits.push({ obb, inside: false, main: g, alt: null, depth: -pen });
      }
    }
  }
  if (!hits.length) return _avPush;
  if (hits.length === 1) { _avPush.x = hits[0].main.x; _avPush.z = hits[0].main.z; return _avPush; }
  let best = null, bestScore = Infinity, bestMag = Infinity;
  const consider = (p) => {
    if (!p) return;
    let score = 0;
    for (const h of hits) score += Math.max(0, _obbDepth(h.obb, x + p.x, z + p.z, r));
    const mag = Math.abs(p.x) + Math.abs(p.z);
    if (score < bestScore - 1e-6 || (score <= bestScore + 1e-6 && mag < bestMag)) { bestScore = score; bestMag = mag; best = p; }
  };
  for (const h of hits) { consider(h.main); if (h.inside) consider(h.alt); }
  if (best) {
    _avPush.x = best.x; _avPush.z = best.z;
    // 1 回の押し出しで抜け切らない場合 (建物同士の重なりの内部) は、
    // 抜けた先でもう 1 回だけ評価して合計する (2 段先読み)
    if (bestScore > 0.05 && !avoidPush._nested) {
      avoidPush._nested = true;
      const p2 = avoidPush(x + best.x, z + best.z, r);
      const sx = p2.x, sz = p2.z;
      avoidPush._nested = false;
      _avPush.x = best.x + sx; _avPush.z = best.z + sz;
    }
  }
  return _avPush;
}
// 移動体同士の分離: フレームごとに小さなグリッドを作り直す
const moverGrid = new Map();
function rebuildMoverGrid() {
  moverGrid.clear();
  const put = (ref, x, z, r) => {
    const k = Math.floor(x / 2) + ',' + Math.floor(z / 2);
    if (!moverGrid.has(k)) moverGrid.set(k, []);
    moverGrid.get(k).push({ ref, x, z, r });
  };
  for (const w of walkers) if (!w.dead && !w.swallowing) put(w, w.obj.position.x, w.obj.position.z, 0.34);
  for (const a of animals) if (!a.dead && !a.swallowing) put(a, a.obj.position.x, a.obj.position.z, (a.spec.size || 0.6) / 2);
}
const _sepPush = { x: 0, z: 0 };
function separationPush(self, x, z, r) {
  _sepPush.x = 0; _sepPush.z = 0;
  const cx = Math.floor(x / 2), cz = Math.floor(z / 2);
  for (let ix = cx - 1; ix <= cx + 1; ix++) for (let iz = cz - 1; iz <= cz + 1; iz++) {
    const cell = moverGrid.get(ix + ',' + iz);
    if (!cell) continue;
    for (const m of cell) {
      if (m.ref === self) continue;
      const dx = x - m.x, dz = z - m.z;
      const rr = r + m.r, d2 = dx * dx + dz * dz;
      if (d2 >= rr * rr || d2 === 0) continue;
      const d = Math.sqrt(d2), f = (rr - d) / d * 0.5;
      _sepPush.x += dx * f; _sepPush.z += dz * f;
    }
  }
  return _sepPush;
}
function updateWalkers(dt) {
  rebuildMoverGrid(); // 移動体分離用 (動物の更新より先に 1 回だけ)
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
    // v15.1 (項目4): 経路そのものは変えず、描画位置へ回避オフセットを
    // 重ねる (静止物の押し戻し + 人同士の分離)。経路の状態は w.s/w.si
    // 側にあるため、オフセットが経路追従へ混入することはない
    const push = avoidPush(x, z, 0.34);
    const sep = separationPush(w, x, z, 0.34);
    // 大きな押し出し (建物を横切る経路) では減衰を速くし、オフセット
    // が対角に切り替わる際の「建物の中を斜めに突っ切る」時間を
    // 短くする。小さな分離の微調整は従来の滑らかさのまま
    const pushMag = Math.hypot(push.x, push.z);
    const rate = 8 + Math.min(24, pushMag * 6);
    w.avoidX = THREE.MathUtils.damp(w.avoidX || 0, push.x + sep.x, rate, dt);
    w.avoidZ = THREE.MathUtils.damp(w.avoidZ || 0, push.z + sep.z, rate, dt);
    w.obj.position.set(x + w.avoidX, 0, z + w.avoidZ);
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
  avx: +(w.avoidX || 0).toFixed(2), avz: +(w.avoidZ || 0).toFixed(2),
}));
// 項目4 デバッグ: 指定座標での回避押し戻し量
window.__avoidAt = (x, z) => { const p = avoidPush(x, z, 0.34); return { x: +p.x.toFixed(2), z: +p.z.toFixed(2) }; };
// 項目4 デバッグ: 指定座標を含む静止物 OBB の一覧
window.__obbsAt = (x, z) => {
  const out = [];
  for (const e of edibles) {
    if (e.type !== 'obj' && e.type !== 'inst') continue;
    if (e.state !== 'idle' || e.toppled) continue;
    const obb = _staticOBB(e);
    const dx = x - obb.x, dz = z - obb.z;
    const c = Math.cos(obb.yaw), s = Math.sin(obb.yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c;
    if (Math.abs(lx) < obb.hx + 0.4 && Math.abs(lz) < obb.hz + 0.4) out.push({ key: e.key, x: obb.x, z: obb.z, hx: obb.hx, hz: obb.hz, yaw: +obb.yaw.toFixed(2), lx: +lx.toFixed(1), lz: +lz.toFixed(1) });
  }
  return out;
};

/* ---------- animals wandering the parks (v5) ---------- */
// Gobkit 動物 (CC0): walk / idle クリップ付き。公園内をランダムに徘徊し、
// 歩行者と同じ仕組みで穴に吸い込める（吸われると徘徊エリア内へ補充される）。
const ANIMALS = [
  // v6: 賑わい追加で増員 (合計 19→30体)
  // v11: 増員 (合計 30→46体)。公園2か所への交互配置は従来どおり
  // v16: 増員 (46→66体) + 新種4種 (Gobkit CC0: ディンゴ/リス/ノウサギ/
  // ガチョウ)。種ごとに1回パース+clone 化したため増員してもパース
  // 回数は増えない。数は「余裕を持った」範囲に留める (2026-12-24 方針)
  { path: 'assets/animals/corgi.glb', h: 0.55, speed: 1.15, size: 0.8, count: 6 },
  { path: 'assets/animals/chihuahua.glb', h: 0.35, speed: 1.3, size: 0.55, count: 5 },
  { path: 'assets/animals/fox.glb', h: 0.6, speed: 1.5, size: 0.85, count: 5 },
  { path: 'assets/animals/duck.glb', h: 0.4, speed: 0.55, size: 0.5, count: 8 },
  { path: 'assets/animals/pigeon.glb', h: 0.3, speed: 0.7, size: 0.4, count: 12 },
  { path: 'assets/animals/chick.glb', h: 0.25, speed: 0.6, size: 0.35, count: 9 },
  // v6: Kenney Cube Pets (CC0、walk/idle アニメ付き)。猫は前回入れられなかった動物
  { path: 'assets/animals/cat.glb', h: 0.5, speed: 0.95, size: 0.55, count: 6 },
  { path: 'assets/animals/dog.glb', h: 0.62, speed: 1.1, size: 0.75, count: 5 },
  // v16 新種 (Gobkit、CC0、walk/idle アニメ付き)
  { path: 'assets/animals/dingo.glb', h: 0.62, speed: 1.6, size: 0.8, count: 2 },
  { path: 'assets/animals/squirrel.glb', h: 0.28, speed: 2.2, size: 0.3, count: 3 },
  { path: 'assets/animals/hare.glb', h: 0.45, speed: 2.0, size: 0.5, count: 2 },
  { path: 'assets/animals/goose.glb', h: 0.55, speed: 0.8, size: 0.55, count: 3 },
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
  // v13: ロード進捗 (動物 = 88〜97%)。総個体数を先に数える
  const animalsTotal = ANIMALS.reduce((s, sp) =>
    s + (sp.count || ((sp.path.includes('pigeon') || sp.path.includes('chick')) ? 3 : 2)), 0);
  let animalsDone = 0;
  for (const spec of ANIMALS) {
    const count = spec.count || ((spec.path.includes('pigeon') || spec.path.includes('chick')) ? 3 : 2);
    // v16: 種ごとに1回だけパースし、個体は cloneSkinned で複製する
    const gltf = await loadGltf(spec.path);
    smoothGltfTextures(gltf.scene); // v15.1 (項目6): 小さい動物の縮小表示対策 (主に異方性)
    for (let n = 0; n < count; n++, ai++) {
      animalsDone++; setLoadProgress(0.88 + 0.09 * animalsDone / Math.max(1, animalsTotal));
      const o = cloneSkinned(gltf.scene);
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
  if (a.edible) { a.edible.state = 'idle'; a.edible.t = 0; clearFallFlags(a.edible); } // v16 (F-中8)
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
    // v15.1 (項目4): 静止物へのめり込みを位置補正で解消し、障害物の
    // 芯に近いときは目標を選び直す (公園の遊具・バンドスタンド・
    // 花壇などを突き抜けて歩いていた)。動物同士も分離する
    const ar = (a.spec.size || 0.6) / 2;
    const push = avoidPush(a.obj.position.x, a.obj.position.z, ar + 0.04);
    const sep = separationPush(a, a.obj.position.x, a.obj.position.z, ar);
    a.obj.position.x += push.x + sep.x;
    a.obj.position.z += push.z + sep.z;
    if (Math.hypot(push.x, push.z) > 0.3) pickAnimalTarget(a);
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
// v16 (監査 D-低1): その後の調整で現在の EAT_C は 0.46 (下の実値が正)。
// v16.1 (ユーザーFB 2026-12-24): 最終サイズを控えめに拡大 26 → 29
// (+11.5%)。最大到達に必要な面積は 529 → 659 (+24.5%) だが、町の
// 吸い込み価値の総和は約 169,000 で到達可能性に余裕がある (実測)
const HOLE_D0 = 1.6, HOLE_DMAX = 34, EAT_C = 0.46, EAT_P = 2.4;
// v17 (FB項目6/8): 最大径 29 → 34。根拠は実測: 現行最大の建物
// megaTorre のフットプリント長辺 20.3m (高さ 118.8m)、区画ピッチ
// (道路中心間) 32m。34m は「最大建物の長辺以上」と「1区画ピッチ
// 超え」の両条件を満たす最小水準に余裕を持たせた値
const holeState = {
  // スポーンは交差点の中心（四方向とも開けていて、起動直後から穴が主役として見える場所）
  // v7: 旧スポーン (16,16) はダウンタウンの高層群の影に入り開始画面が暗かった。
  // 東のマーケット区画脇の交差点 (80,16) へ移設: 北西は低い遊園地と商業棟で
  // 影が届かず、開けた交差点から明るく始まる (影の向きは北西→南東)
  pos: new THREE.Vector3(80, 0, 16),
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
let xrayGroup = null, xrayOpacity = 0, xrayOccluded = false; // v14 (項目7)
// v4.2: 穴の高さは地面種別に追従させる（監査 H3/M6）。道路・ブロックタイルの
// 上面は実測で y=0.16、公園ブロック内は小道・芝生で約 0.0。従来は層が道路上面と
// 同一平面 (rim y=0.16) で z-fighting し、影/アウトライン層は上面より下に埋没
// していた。層は地面 +0.03 / +0.045 に置き、場所による見た目の差をなくす。
const PARK_AREAS = PARK_BLOCKS.map(([bc, br]) => {
  const [tx0, tx1] = BLOCKS[bc], [tz0, tz1] = BLOCKS[br];
  return { x0: tx0 * TILE - 5, x1: tx1 * TILE + 5, z0: tz0 * TILE - 5, z1: tz1 * TILE + 5 };
});
// v7: 盛り土状に高い地面。遊園地プラットフォームは区画全体が一段高く、
// 従来の 0.16 扱いでは穴が台の下に潜って消えた (実機指摘)
// v9: parque-base の実測では上面は2段だった: 芝生ベース面 0.312 (全面) の
// 上に砂の園路・広場パターン 0.390 (内側) が乗る。単一の 0.39 登録では
// 芝生面で穴が浮き、縁またぎでは砂面が開口カットから漏れた (実測監査)。
// パターン面 (実測 bbox) を先に判定する2段登録にする
const RAISED_AREAS = [
  { x0: 53.1, x1: 74.9, z0: -11.7, z1: 9.4, y: 0.39 },
  { x0: 52.3, x1: 75.7, z0: -11.7, z1: 11.7, y: 0.312 },
];
function groundYAt(x, z) {
  for (const a of RAISED_AREAS) if (x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) return a.y;
  // v9: 公園は 0.0 登録だったが園路・安全マットの実上面は 0.06〜0.14 あり、
  // 穴が園路の上に沈んで見えた (実測監査)。公園の代表面を 0.08 に上げる
  return PARK_AREAS.some(a => x >= a.x0 && x <= a.x1 && z >= a.z0 && z <= a.z1) ? 0.08 : 0.16;
}
// 開口カットの高さゲート: 穴の円内に掛かる最も高い地面に合わせる。
// v7 までは「穴の現在高さ + 0.2」だけで、縁をまたいだ先の高い地面
// (遊園地の砂面 0.39 等) がカットされず穴に覆い被さった (実測で再現:
// 中心が道路 0.16 のときゲート 0.36 < 砂面 0.39)
function holeCutYAt(x, z, r) {
  let m = groundYAt(x, z);
  const R = Math.max(r, 0.8) * 0.97;
  // v16 (監査 V-中2): リムのサンプルを 8 点から 16 点へ増やす。8 点では
  // 盛り土の角を踏み外し、カット面の高さが低く出る場合があった
  for (let i = 0; i < 16; i++) {
    const a = i / 16 * Math.PI * 2;
    const v = groundYAt(x + Math.cos(a) * R, z + Math.sin(a) * R);
    if (v > m) m = v;
  }
  return m + 0.2;
}
let holeGroundY = 0.16; // イージング後の穴グループの高さ
let pitWall = null, pitBottom = null;
function buildHole() {
  holeGroup = new THREE.Group();
  // v6: 黒ベタ円盤を廃止し、本家式の実開口+ピットに作り替えた (研究メモ参照)。
  // 地面側は patchGroundMaterial の円形 discard で開口を切り、穴の内側には
  // ピット (筒+底) を置く。物は開口を通ってピット内へ沈み、円の外では
  // 地面に隠れるため「円盤の上に乗っている」見え方にならない。
  // 縁リング (青) は開口の継ぎ目を隠すために残す
  const rim = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 48),
    new THREE.MeshBasicMaterial({ color: 0x2e7cf6 }));
  rim.rotation.x = -Math.PI / 2; rim.position.y = 0.045;
  // ピットの筒: 上端 r=0.96 (開口 0.97 の内側) → 下端 r=0.70 のテーパー。
  // v10: 上端色を明るいスレート (#46506a) に上げ、減衰を pow(t,1.15) に
  // 緩めた。v9 は上端 #1b212c + pow(t,0.55) で縁のすぐ下からほぼ真っ黒に
  // なり、沈み始めた物が「暗闇へ吸われて消える」見え方の一因だった。
  // 内壁の上部がグラデーションとして見えることで、物が「穴の中へ沈んで
  // いく」奥行きを知覚できるようにする (底は真っ黒のまま)
  // v12: 深さ表現の作り直し。実機で「すぐ黒くなって深さが感じられない」
  // と再指摘。本家の実プレイ録画では、物は穴の中でも元の明るさを保った
  // まま実距離を沈んでいき、深くなるにつれて小さく・暗くなって消える。
  // 浅いピット+底面での遮蔽+高さ比フェードではその過程が潰れていた。
  // 対策: ピットを深くし (applyHoleScale)、内壁は複数段の頂点色で
  // 「縁の明るい帯→緩やかな減衰→深部の黒」の長いグラデーションにする。
  // 下端半径も 0.70→0.78 に広げ、カメラから見える内壁の面積を増やす
  const wallGeo = new THREE.CylinderGeometry(0.96, 0.78, 1, 48, 6, true);
  wallGeo.translate(0, -0.5, 0);
  {
    const posA = wallGeo.attributes.position;
    const colors = [];
    const topC = new THREE.Color(0x20262f), botC = new THREE.Color(0x000000), tmpC = new THREE.Color();
    for (let i = 0; i < posA.count; i++) {
      const t = THREE.MathUtils.clamp(-posA.getY(i), 0, 1); // 0=上端, 1=下端
      tmpC.copy(topC).lerp(botC, Math.pow(t, 1.45));
      // v17 (FB項目12): ピットの「器」化。旧上端色 #5b6a8c は水色の
      // 浅いボウルに見え、沈む物が「地面に溶ける」絵になっていた。
      // 上端から黒基調にし、縁直下にだけ細いグラデーション帯を残して
      // 深さを読ませる (本家は真っ黒な開口、All in Hole は内壁+黒底)
      colors.push(tmpC.r, tmpC.g, tmpC.b);
    }
    wallGeo.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  }
  pitWall = new THREE.Mesh(wallGeo,
    new THREE.MeshBasicMaterial({ vertexColors: true, side: THREE.BackSide }));
  pitBottom = new THREE.Mesh(new THREE.CircleGeometry(0.78, 48),
    new THREE.MeshBasicMaterial({ color: 0x000000 }));
  pitBottom.rotation.x = -Math.PI / 2; pitBottom.position.y = -1;
  // コンタクトシャドウ: 穴の周囲の地面へ柔らかい落ち影を敷き、明るい芝生や
  // 歩道でも「貼った円盤」でなく「地面に開いた穴」に見せる。
  // v10: 影を開口の外側の環 (リング) だけに限定した。v9 は中心から
  // 0.46 の黒が開口の内側まで一様に掛かり、地面面を境に沈む物へ最大46%の
  // 黒が突然被さって「沈みながら見える」でなく「暗くなって消える」見え方
  // になっていた (実機指摘「落ちたものがすぐ暗く見えなくなる」の一因)。
  // 暗さの役割はピット内壁のグラデーションと物の深度フェードへ移した
  {
    const cv = document.createElement('canvas');
    cv.width = cv.height = 256;
    const g2 = cv.getContext('2d');
    // 平面半幅 1.5 単位 = 128px。開口半径 1.0 単位 = 85px (stop 0.667)
    const grad = g2.createRadialGradient(128, 128, 0, 128, 128, 128);
    grad.addColorStop(0, 'rgba(0,0,0,0)');
    grad.addColorStop(0.60, 'rgba(0,0,0,0)');       // 開口内 (〜0.90R) は無色
    grad.addColorStop(0.707, 'rgba(0,0,0,0.38)');   // 縁の少し外 (1.06R) がピーク
    grad.addColorStop(1, 'rgba(0,0,0,0)');          // 1.5R で消える
    g2.fillStyle = grad;
    g2.fillRect(0, 0, 256, 256);
    const shTex = new THREE.CanvasTexture(cv);
    const contact = new THREE.Mesh(new THREE.PlaneGeometry(3.0, 3.0),
      new THREE.MeshBasicMaterial({ map: shTex, transparent: true, depthWrite: false }));
    contact.rotation.x = -Math.PI / 2;
    contact.position.y = 0.02;
    contact.renderOrder = 2;
    holeGroup.add(contact);
  }
  holeGroup.add(rim, pitWall, pitBottom);
  // v14 (項目7): 遮蔽時のみ表示する X 線リング。建物の下をすり抜ける
  // 仕様は維持し (移動に衝突は入れない)、穴が建物に隠れたときだけ
  // 深度テストなしのリングを薄く重ねて位置を示す。通常時は透明
  xrayGroup = new THREE.Group();
  {
    const xrim = new THREE.Mesh(new THREE.RingGeometry(0.86, 1.0, 48),
      new THREE.MeshBasicMaterial({ color: 0x2e7cf6, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    xrim.rotation.x = -Math.PI / 2; xrim.position.y = 0.05; xrim.renderOrder = 998;
    const xdisc = new THREE.Mesh(new THREE.CircleGeometry(0.86, 48),
      new THREE.MeshBasicMaterial({ color: 0x2e7cf6, transparent: true, opacity: 0, depthTest: false, depthWrite: false }));
    xdisc.rotation.x = -Math.PI / 2; xdisc.position.y = 0.04; xdisc.renderOrder = 997;
    xrayGroup.add(xrim, xdisc);
    xrayGroup.visible = false;
    scene.add(xrayGroup);
  }
  holeGroundY = groundYAt(holeState.pos.x, holeState.pos.z);
  holeGroup.position.set(holeState.pos.x, holeGroundY, holeState.pos.z);
  HOLE_CUT.center.value.set(holeState.pos.x, holeState.pos.z);
  HOLE_CUT.y.value = holeCutYAt(holeState.pos.x, holeState.pos.z, HOLE_D0 / 2);
  scene.add(holeGroup);
  window.__holeGroup = holeGroup;
  applyHoleScale();
}
// v14 (項目7): 穴の遮蔽判定。建物の下をすり抜ける仕様は維持し、
// 「見えなくなる」だけを X 線リングで解く。判定は (a) 穴中心が立って
// いる建物/住宅のフットプリント内、または (b) カメラ→穴中心の視線が
// 建物の OBB (実測フットプリント×高さ) を通る、のどちらか
function segHitsBox(ox, oy, oz, dx, dy, dz, ex, ey, ez) {
  let t0 = 0, t1 = 1;
  const slab = (o, d, lo, hi) => {
    if (Math.abs(d) < 1e-9) return o >= lo && o <= hi;
    let ta = (lo - o) / d, tb = (hi - o) / d;
    if (ta > tb) { const tmp = ta; ta = tb; tb = tmp; }
    t0 = Math.max(t0, ta); t1 = Math.min(t1, tb);
    return t0 <= t1;
  };
  if (!slab(ox, dx, -ex, ex)) return false;
  if (!slab(oy, dy, 0, ey)) return false;
  if (!slab(oz, dz, -ez, ez)) return false;
  return t1 > 0.02 && t0 < 0.97;
}
let xrayOccluder = null; // v14 検証用: 遮蔽と判定した建物
let _occluders = null; // v16 (監査 P-中3): 遮蔽候補 (建物・住宅の obj) を事前に絞る
function holeOccluded() {
  xrayOccluder = null;
  if (!_occluders) _occluders = edibles.filter(e => e.type === 'obj' && (e.kind === 'building' || e.kind === 'house') && e.height >= 1.5);
  const hx = holeState.pos.x, hz = holeState.pos.z;
  const cx = camera.position.x, cy = camera.position.y, cz = camera.position.z;
  const tx = hx - cx, ty = (holeGroundY + 0.3) - cy, tz = hz - cz;
  for (const e of _occluders) {
    if (e.type !== 'obj' || e.toppled) continue;
    if (e.state === 'gone' || e.state === 'swallowing' || e.state === 'toppling') continue;
    if ((e.kind !== 'building' && e.kind !== 'house') || e.height < 1.5) continue;
    const dx = hx - e.pos.x, dz = hz - e.pos.z;
    if (dx * dx + dz * dz > 4900 && Math.hypot(cx - e.pos.x, cz - e.pos.z) > 70) continue;
    if (e.fpEx === undefined) measureFootprint(e);
    const q = e.baseQuat;
    const yaw = Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
    const c = Math.cos(yaw), s = Math.sin(yaw);
    const lx = dx * c - dz * s, lz = dx * s + dz * c; // ワールド→ローカル (R(-yaw))
    const ex = e.fpEx / 2, ez = e.fpEz / 2;
    if (Math.abs(lx) <= ex && Math.abs(lz) <= ez) { xrayOccluder = e.key + ':under'; return true; } // (a) 建物の真下
    const ox0 = cx - e.pos.x, oz0 = cz - e.pos.z;
    const ox = ox0 * c - oz0 * s, oz = ox0 * s + oz0 * c;
    const ddx = tx * c - tz * s, ddz = tx * s + tz * c;
    if (segHitsBox(ox, cy - (e.pos.y || 0), oz, ddx, ty, ddz, ex, e.height, ez)) { xrayOccluder = e.key + ':ray'; return true; } // (b) 視線遮蔽
  }
  return false;
}
function updateXray(dt) {
  if (!xrayGroup) return;
  xrayOccluded = holeOccluded();
  xrayOpacity += ((xrayOccluded ? 1 : 0) - xrayOpacity) * Math.min(1, dt * 7);
  if (xrayOpacity < 0.02 && !xrayOccluded) { xrayGroup.visible = false; xrayOpacity = 0; return; }
  xrayGroup.visible = true;
  xrayGroup.position.set(holeState.pos.x, holeGroundY + 0.02, holeState.pos.z);
  const sc = holeState.displayD / 2;
  xrayGroup.scale.set(sc, 1, sc);
  xrayGroup.children[0].material.opacity = 0.6 * xrayOpacity;
  xrayGroup.children[1].material.opacity = 0.16 * xrayOpacity;
}
window.__xrayDebug = () => ({ occluded: xrayOccluded, opacity: +xrayOpacity.toFixed(2), occluder: xrayOccluder });
// v12: ピットの深さ。v11 までは D×0.55 (最大 8.5m) で、物が底面に
// 遮られて消えるのが早く「深さ」が読めなかった。係数を上げて深い縦穴に
// し、物の沈下距離と暗転もこの深さに連動させる (startSwallow/fadeBySink)
function pitDepthFor(d) { return THREE.MathUtils.clamp(d * 0.85, 2.2, 15); } // v17: 器化に合わせ深さ上限を 13 → 15 (最大径 34 でも深さが頭打ちにならないように)
function applyHoleScale() {
  // Y は拡縮しない（層の高さが直径で変わると、小さい穴が道路上面の下に
  // 埋もれて見えなくなるため）。拡縮には表示直径 (displayD) を使う
  if (holeGroup) holeGroup.scale.set(holeState.displayD / 2, 1, holeState.displayD / 2);
  // ピットの深さは穴の大きさに比例 (本家式)。開口カット半径も連動させる
  const depth = pitDepthFor(holeState.displayD);
  if (pitWall) { pitWall.scale.y = depth; pitBottom.position.y = -depth; }
  HOLE_CUT.radius.value = holeState.displayD / 2 * 0.97;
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

/* ---------- sound: WebAudio (手続き合成) ---------- */
// v9: 実機フィードバックで効果音を追加。
// v14 (項目3): ユーザーの明示 (「吸い込まれるような音がいい」) により
// 方針転換し、短い吸い込みスイープを主体にした手続き合成へ移行した
// (掃除機的な長い吸気ノイズではなく、落下時間に合わせた下降スイープ)。
// CC0 サンプル (Kenney) は不使用になった (assets/audio/ は残置)。
// v11: 実機で「甲高すぎる」との指摘を受け全面作り直し。v10 の合成ゴクッは
// 主体 185〜560Hz に明るい倍音 (重心 1000〜1700Hz) を重ね、連続落下で
// 半音ずつ上がるラダーまであったため甲高くなった。Hole.io 系の複数
// タイトルで共通する落下音は「短く・低く・控えめ」なので、重心 ~100Hz の
// 実サンプル (Kenney Impact Sounds, CC0 — CREDITS 参照) へ切り替え、
// 種別ごとの playbackRate で大きさ感だけを付ける。ラダーは廃止し、
// ばらつきは ±2% のランダムデチューンのみ。サンプル未読込時は低域
// サインのフォールバックで代替する
// AudioContext はユーザー操作 (タッチ/ポインタ) を起点に開始する通常作法。
// 音量 UI は作らない (画面に文字を出さない方針)。例外は全て握り潰し、
// 音が出ない環境でもゲームは止めない
let AC = null, sfxMaster = null, sfxNoiseBuf = null;
let sfxMuted = false; // v12: 音量ボタンで切り替えるミュート状態
/* ---------- v14 (項目5) + v15 (項目5): バックグラウンド復帰後の音声復旧 ----------
 * 設計書 v5.5.0 第6.2章の手順に沿う。iOS WebView では別画面へ出て
 * 戻ると AudioContext が suspended / interrupted になり、resume()
 * だけでは復旧しないことがある。手順:
 *  - 離脱 (hidden / pagehide / blur) で復旧フラグを立てる (音オン時のみ)
 *  - 復帰 (visible / pageshow / focus) では resume() を試みるだけにし、
 *    フラグは消さない
 *  - 復帰後の最初のユーザー操作で 2 段構え復旧 (下記リスナー部)
 *  - onstatechange と currentTime のゾンビ監視でもフラグを立てる
 * v15 (項目5) 仕様不適合の修正: v14 実装は (a) 音量ボタンが sfxUnlock
 * 経由でフラグがあるときしか再初期化せず、(b) 1 段目のタッチで
 * フラグを消費したのに新 Context が running にならないと、以後
 * どの操作でも直らない (実機: 「音量ボタンのオンオフでも直らない」)。
 * 設計書 6.2 の規定どおりに直す:
 *  - 音量ボタンの ON 切替はフラグ無関係に無条件で hardInitAudio()
 *    (確認音はハード初期化関数の中から専用に鳴らす = 設計書 6.1)
 *  - 復旧は 2 段構え: 1 段目 touchstart/mousedown capture で
 *    hardInitAudio + pendingTouchendUnlock を立て、2 段目
 *    touchend/click capture で resume + 無音バッファのダメ押し
 *  - 音量ボタン自身のタップは capture 側の対象から除外する
 *    (ボタンのハンドラがハード初期化を担い、二重発火させない) */
let needsAudioRecovery = false, sfxHardInits = 0, sfxGraceUntil = 0, sfxHardInitBusy = false;
let pendingTouchendUnlock = false; // v15 (項目5): 2 段目アンロック待ち
function sfxBuildContext() {
  const Ctor = window.AudioContext || window.webkitAudioContext;
  if (!Ctor) return false;
  AC = new Ctor();
  const comp = AC.createDynamicsCompressor();
  // v15 (項目1): リミッタ寄りに締める。同時多発時でも合算ピークが
  // 天井を越えないための最終段 (クラス別ゲインと発音数減衰が主対策)
  comp.threshold.value = -12; comp.knee.value = 6; comp.ratio.value = 20;
  comp.attack.value = 0.003; comp.release.value = 0.24;
  sfxMaster = AC.createGain(); sfxMaster.gain.value = sfxMuted ? 0 : 0.5; // 全体は控えめ
  sfxMaster.connect(comp); comp.connect(AC.destination);
  // v14 (項目3): 吸い込み音のノイズ素材 (ブラウンノイズ寄せ、暗い音色)
  const len = Math.ceil(AC.sampleRate * 1.2);
  sfxNoiseBuf = AC.createBuffer(1, len, AC.sampleRate);
  const d = sfxNoiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { const w = Math.random() * 2 - 1; last = (last + 0.035 * w) * 0.995; d[i] = last * 6.0; }
  AC.onstatechange = () => {
    if (performance.now() < sfxGraceUntil) return; // 再初期化直後の生成遷移は無視する
    if (AC && (AC.state === 'interrupted' || AC.state === 'suspended') && !sfxMuted) needsAudioRecovery = true;
  };
  return true;
}
async function hardInitAudio(opts = {}) {
  if (sfxHardInitBusy) return false; // capture 復旧とボタン側の二重起動を防ぐ
  sfxHardInitBusy = true;
  let builtOk = false;
  sfxGraceUntil = performance.now() + 300; // 生成直後の状態遷移も抑止対象に含める
  try {
    const old = AC;
    AC = null; sfxMaster = null;
    if (old) { try { await old.close(); } catch (_) { /* 閉じられなくても作り直す */ } }
    if (!sfxBuildContext()) return false;
    builtOk = true;
    sfxHardInits++;
    needsAudioRecovery = false;
    // v15.1 (項目2): 間引きタイムスタンプをリセットする (時計基準は
    // performance.now() に移したが、作り直しのたびに初期化しておく)
    sfxLastDropT = -1e9; sfxLastToppleT = -1e9; sfxLastBlipT = -1e9;
    sfxGraceUntil = performance.now() + 300; // 再初期化直後の不安定な窓では鳴らさない
    try {
      await AC.resume();
      // v15.1 (項目2): 作り直しても running にならなかった場合は復旧
      // フラグを立て直し、次の操作で再初期化をやり直せるようにする
      if (AC.state !== 'running') needsAudioRecovery = true;
      // 無音バッファを同期的に鳴らし、iOS のアンロックを確実にする
      const b = AC.createBuffer(1, 1, AC.sampleRate);
      const src = AC.createBufferSource(); src.buffer = b; src.connect(AC.destination); src.start(0);
      // v15 (項目5): 確認音はハード初期化関数の中から専用に鳴らす
      // (設計書 6.1: ON ボタン直後の確認音のみ、停止中発音の遮断の
      //  例外としてこの関数内から再生する)。短く控えめな 1 音
      if (opts.confirm && !sfxMuted && sfxMaster) {
        const t0 = AC.currentTime;
        const o = AC.createOscillator(); o.type = 'triangle';
        o.frequency.setValueAtTime(740, t0);
        o.frequency.exponentialRampToValueAtTime(520, t0 + 0.09);
        const g = AC.createGain();
        g.gain.setValueAtTime(0, t0);
        g.gain.linearRampToValueAtTime(0.13, t0 + 0.012);
        g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.11);
        o.connect(g); g.connect(sfxMaster);
        o.start(t0); o.stop(t0 + 0.12);
        sfxConfirmPlayed++;
      }
    } catch (_) { /* 失敗しても次の操作で再試行される */ }
  } catch (_) { /* 音が出なくてもゲームは続行 */ }
  finally { sfxHardInitBusy = false; }
  return builtOk;
}
let sfxConfirmPlayed = 0;
function sfxUnlock() {
  try {
    if (needsAudioRecovery) { hardInitAudio(); return; }
    if (AC) { if (AC.state !== 'running') AC.resume(); return; }
    if (!sfxBuildContext()) return;
    if (AC.state !== 'running') AC.resume();
  } catch (_) { AC = null; }
}
{
  const markLeave = () => { if (!sfxMuted && AC) needsAudioRecovery = true; };
  const tryResumeOnly = () => { if (AC && AC.state !== 'running') { try { AC.resume(); } catch (_) { } } };
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState === 'hidden') markLeave();
    else tryResumeOnly(); // 復帰時は resume のみ。フラグは消さない
  });
  addEventListener('pagehide', markLeave);
  // v16 (監査 A-中2): blur では復旧フラグを立てない。GRAVITY アプリ内
  // UI の操作でも blur が発火し得て、通常プレイ中にフラグが立ったまま
  // 次のタッチがハード初期化 (一瞬の無音) に化ける経路があった。
  // 離脱の検出は visibilitychange / pagehide に任せる
  addEventListener('pageshow', tryResumeOnly);
  addEventListener('focus', tryResumeOnly);
  // v15 (項目5): 復旧は設計書 6.2 の 2 段構え (capture: ゲーム入力より先)
  // 音量ボタン自身のタップは capture 側から除外する (ボタンのハンドラが
  // 無条件ハード初期化を担うため、二重発火させない)
  const isVolumeBtn = e => !!(e && e.target && e.target.closest && e.target.closest('#btn-volume'));
  // 1 段目: ハード初期化を実行し、2 段目のダメ押しを予約する
  const recoverStage1 = e => {
    if (isVolumeBtn(e) || !needsAudioRecovery) return;
    // v16 (監査 A-中1): ハード初期化が実行中 (busy) の間はフラグを
    // 消費しない。旧実装は busy で no-op の初期化でもフラグを落とし、
    // 状態遷移が生成直後の猶予に隠れて復旧が最大で数秒遅れた
    if (sfxHardInitBusy) return;
    needsAudioRecovery = false; // 消費を同期的に確定 (多重起動防止)
    pendingTouchendUnlock = true;
    // 初期化に失敗したらフラグを立て直し、次の操作でやり直せるようにする
    hardInitAudio().then(ok => { if (!ok) needsAudioRecovery = true; });
  };
  addEventListener('touchstart', recoverStage1, { capture: true, passive: true });
  addEventListener('mousedown', recoverStage1, true);
  // v15.1 (項目2): ゲーム入力は pointer イベント主体なので 1 段目に
  // pointerdown も加える (touchstart が来ない経路でも復旧が始まる)
  addEventListener('pointerdown', recoverStage1, true);
  // 2 段目: 指を離す瞬間 (iOS で User Activation が最も確実に通る) に、
  // Context は壊さず resume + 無音バッファでダメ押しする
  const recoverStage2 = e => {
    if (isVolumeBtn(e) || !pendingTouchendUnlock) return;
    pendingTouchendUnlock = false;
    try {
      if (AC) {
        if (AC.state !== 'running') AC.resume();
        const b = AC.createBuffer(1, 1, AC.sampleRate);
        const src = AC.createBufferSource(); src.buffer = b; src.connect(AC.destination); src.start(0);
      }
    } catch (_) { /* 音が出なくてもゲームは続行 */ }
  };
  addEventListener('touchend', recoverStage2, true);
  addEventListener('click', recoverStage2, true);
  addEventListener('pointerup', recoverStage2, true);
  // v16 (監査 A-高1): ジョイスティックのドラッグ中 (指を離さない間) は
  // touchend/click が来ず、2 段目が永遠に発火しなかった。ドラッグ中の
  // pointermove でも (間引いて) ダメ押しを試みる。ここでは予約を
  // 消費せず、離した瞬間の本処理に委ねる
  let lastStage2MoveTry = 0;
  addEventListener('pointermove', e => {
    if (isVolumeBtn(e) || !pendingTouchendUnlock) return;
    const now = performance.now();
    if (now - lastStage2MoveTry < 300) return;
    lastStage2MoveTry = now;
    try {
      if (AC) {
        if (AC.state !== 'running') AC.resume();
        const b = AC.createBuffer(1, 1, AC.sampleRate);
        const src = AC.createBufferSource(); src.buffer = b; src.connect(AC.destination); src.start(0);
      }
    } catch (_) { /* 音が出なくてもゲームは続行 */ }
  }, true);
  // ゾンビ監視: running 表示なのに currentTime が進まない状態を検出する
  setInterval(() => {
    if (!AC || AC.state !== 'running' || document.visibilityState === 'hidden') return;
    const t0 = AC.currentTime;
    setTimeout(() => {
      if (performance.now() < sfxGraceUntil) return; // 再初期化直後は監視しない
      if (AC && AC.state === 'running' && AC.currentTime - t0 < 0.001 && !sfxMuted) needsAudioRecovery = true;
    }, 200);
  }, 4000);
}
window.__texDebug = () => { // v15 (項目4): テクスチャフィルタの適用確認用
  const F = { 9728: 'NEAREST', 9729: 'LINEAR', 9984: 'NEAREST_MIPMAP_NEAREST', 9985: 'LINEAR_MIPMAP_NEAREST', 9986: 'NEAREST_MIPMAP_LINEAR', 9987: 'LINEAR_MIPMAP_LINEAR' };
  const out = {};
  for (const k of ['bicycle', 'moped', 'townhouse', 'hN']) {
    const g = M[k]; if (!g) { out[k] = null; continue; }
    let info = null;
    g.traverse(n => { if (!info && n.isMesh && n.material && n.material.map) info = { mag: F[n.material.map.magFilter] || n.material.map.magFilter, min: F[n.material.map.minFilter] || n.material.map.minFilter, aniso: n.material.map.anisotropy }; });
    out[k] = info;
  }
  return out;
};
window.__sfxDebug = () => ({
  ac: AC ? AC.state : null,
  ct: AC ? +AC.currentTime.toFixed(2) : null, // ゾンビ監視の検証用
  recovery: { flag: needsAudioRecovery, hardInits: sfxHardInits, pending: pendingTouchendUnlock, confirms: sfxConfirmPlayed },
  suck: { played: sfxSuckPlayed, lastKind: sfxSuckLastKind, lastDur: sfxSuckLastDur, lastAtt: sfxSuckLastAtt },
});
// v14 (項目3): 音の作り直し。v12 の Kenney drop ポップ (重心
// 715〜780Hz、0.19s の単音) は実機で「ペコンペコンという高い音」と
// 再指摘された。v11 の重低音単体 (~100Hz) は「低すぎ」だったため、
// 単に低くするのでなく「吸い込まれる」形へ変える: 手続き合成の
// 3層 — (1) 帯域が閉じていくノイズ whoosh (バンドパス中心が下降)、
// (2) ピッチが落ちるボディ (三角波)、(3) 終端の小さな嚥下。
// 長さは実際の落下時間に合わせ、スペクトル重心が開始 ~600〜1100Hz
// から終了 ~270〜490Hz へ下降する軌跡を OfflineAudioContext の
// 実測で確認済み (旧ポップは 748→659Hz でほぼ平坦・0.19s)。
// クラス別の性格 (小物は軽く速く、大物は重く) は維持する
// v15 (項目1): 実機で「大きさに対して音量が合っていない/うるさい」と
// 再指摘。v14 は vol の幅が 0.30〜0.50 (約4dB) しかなく、小物も大物も
// ほぼ同じ大きさに聞こえた。クラス別の間隔を広げて全体を下げ、
// ボディ層 (音色の芯) の比率 bodyMix も小物ほど絞る。同時発音時は
// sfxDrop 側で発音数減衰を掛け、最終段はコンプレッサが天井になる。
// 目標 (マスタ 0.5 込み・単発の到達ピーク): 小物 ≈0.09 / 建物 ≈0.27
const SUCK_PARAM = {
  walker:   { vol: 0.21, bodyMix: 0.55, whooshMix: 0.50, fBody: 320, fHi: 1500, fLo: 310 },
  animal:   { vol: 0.19, bodyMix: 0.50, whooshMix: 0.50, fBody: 350, fHi: 1650, fLo: 330 },
  prop:     { vol: 0.20, bodyMix: 0.55, whooshMix: 0.50, fBody: 340, fHi: 1600, fLo: 320 },
  mid:      { vol: 0.24, bodyMix: 0.65, whooshMix: 0.48, fBody: 290, fHi: 1400, fLo: 300 },
  car:      { vol: 0.28, bodyMix: 0.75, whooshMix: 0.46, fBody: 235, fHi: 1150, fLo: 260 },
  house:    { vol: 0.30, bodyMix: 0.85, whooshMix: 0.42, fBody: 190, fHi: 980, fLo: 230 },
  building: { vol: 0.31, bodyMix: 0.95, whooshMix: 0.38, fBody: 145, fHi: 820, fLo: 200 },
};
// v15.1 (項目2): 間引き時計は AudioContext.currentTime でなく
// performance.now() 基準にする。Context を作り直すと currentTime が
// 0 付近へ戻るため、旧 Context の時刻で記録した最終発音時刻が未来に
// 残り、「now - lastT < 間引き間隔」が長時間真になって全ての音が
// 止まっていた (実測: 音量 ON のハード初期化直後の落下が無音になり、
// 新しい時計が古いタイムスタンプを追い越すまで回復しなかった =
// 実機の「時間が経つと音が出る場合もある」と一致)
const sfxNow = () => performance.now() / 1000;
let sfxLastDropT = -1e9, sfxActiveDrops = 0;
let sfxSuckPlayed = 0, sfxSuckLastKind = null, sfxSuckLastDur = 0, sfxSuckLastAtt = 1;
function sfxPlaySuck(P, dur, att = 1) {
  const t0 = AC.currentTime;
  const D = Math.max(0.22, dur);
  // v15 (項目1): 発音ごとの減衰ノード (同時発音数で sfxDrop が決める)
  const vg = AC.createGain(); vg.gain.value = att; vg.connect(sfxMaster);
  // (1) whoosh: バンドパス中心が fHi→fLo へ下降する
  const src = AC.createBufferSource(); src.buffer = sfxNoiseBuf; src.loop = true;
  src.playbackRate.value = 0.9 + Math.random() * 0.2;
  const bp = AC.createBiquadFilter(); bp.type = 'bandpass'; bp.Q.value = 2.4;
  bp.frequency.setValueAtTime(P.fHi, t0);
  bp.frequency.exponentialRampToValueAtTime(P.fLo, t0 + D * 0.92);
  const g1 = AC.createGain();
  g1.gain.setValueAtTime(0, t0);
  g1.gain.linearRampToValueAtTime(P.vol * (P.whooshMix ?? 0.5), t0 + D * 0.18);
  g1.gain.setValueAtTime(P.vol * 0.5, t0 + D * 0.62);
  g1.gain.linearRampToValueAtTime(0, t0 + D);
  src.connect(bp); bp.connect(g1); g1.connect(vg);
  src.start(t0, Math.random() * 0.4); src.stop(t0 + D + 0.05);
  // (2) body: 三角波のピッチ下降 (重さの芯)。比率はクラス別 bodyMix
  const osc = AC.createOscillator(); osc.type = 'triangle';
  osc.frequency.setValueAtTime(P.fBody, t0);
  osc.frequency.exponentialRampToValueAtTime(P.fBody * 0.36, t0 + D * 0.88);
  const g2 = AC.createGain();
  g2.gain.setValueAtTime(0, t0);
  g2.gain.linearRampToValueAtTime(P.vol * (P.bodyMix ?? 0.85), t0 + D * 0.12);
  g2.gain.exponentialRampToValueAtTime(0.0001, t0 + D * 0.95);
  osc.connect(g2); g2.connect(vg);
  osc.start(t0); osc.stop(t0 + D);
  // (3) gulp: 終端の小さな収まり
  const gt = t0 + D * 0.80;
  const o3 = AC.createOscillator(); o3.type = 'sine';
  o3.frequency.setValueAtTime(P.fBody * 0.62, gt);
  o3.frequency.exponentialRampToValueAtTime(Math.max(48, P.fBody * 0.30), gt + 0.10);
  const g3 = AC.createGain();
  g3.gain.setValueAtTime(0, gt);
  g3.gain.linearRampToValueAtTime(P.vol * 0.42, gt + 0.018);
  g3.gain.exponentialRampToValueAtTime(0.0001, gt + 0.13);
  o3.connect(g3); g3.connect(vg);
  o3.start(gt); o3.stop(gt + 0.16);
  return D;
}
// v15.4: 戻り値 = 実際に発音できたか。呼び出し側が成否を知ることで、
// 取りこぼした音を沈降中に再試行できる
function sfxDrop(e) {
  try {
    if (!AC) return false;
    // v15.1 (項目2): 停止中ならまず resume を試みる (設計書 6.1 の
    // getPlayableAudio と同じ型)
    if (AC.state !== 'running') { try { AC.resume(); } catch (_) { } return false; }
    // v16 (原因報告の方針A): 落下音は復旧直後の 300ms 猶予の対象外に
    // する。猶予は「復旧直後の不安定な窓で鳴らさない」ためのものだが、
    // 落下音は sinkSoundTry の再試行でも次フレーム以降にずれ込み、
    // 「落ちたのに無音」の一因になっていた。落下音だけは猶予を
    // 見ず、鳴らせなければ sinkSounded を立てない再試行に任せる
    // v15.4: 旧スロットル (70ms 間引き) と同時発音上限 (3件) は廃止
    // した。どちらも「落ち切ったのに音が鳴らない」経路だった (市場の
    // 小物を短い間隔で連続して飲むと後発の音が潰れる)。同時発音時の
    // 音量は下の減衰テーブルとコンプレッサで抑える
    sfxLastDropT = sfxNow(); sfxActiveDrops++;
    // v16 (監査 D-中3): 歩行者・動物の edible kind は 'prop' のため、
    // 従来は walker/animal 専用パラメータに届かなかった。type で引く
    const P = SUCK_PARAM[e.type === 'walker' ? 'walker' : e.type === 'animal' ? 'animal' : e.kind] || SUCK_PARAM.mid;
    // v16 (監査 A-中3): 音の長さも FALL_TOTAL (クラス別総時間) から
    // 決める。旧実装は経路ごとに別式 (縦落ちは自由落下式、B2 は
    // dropDur) で、見えている沈降時間と音の長さが食い違っていた
    const dur = THREE.MathUtils.clamp(fallTotalOf(e) * 0.85, 0.22, 2.2);
    // v15 (項目1): 同時発音数に応じた減衰 (重なるほど個別を下げる)
    const att = [1, 0.82, 0.68, 0.58][Math.min(3, sfxActiveDrops)];
    const D = sfxPlaySuck(P, dur, att);
    sfxSuckPlayed++; sfxSuckLastKind = e.kind; sfxSuckLastDur = +D.toFixed(2); sfxSuckLastAtt = att;
    setTimeout(() => { sfxActiveDrops = Math.max(0, sfxActiveDrops - 1); }, D * 1000 + 60);
    return true;
  } catch (_) { /* 音が出なくてもゲームは続行 */ return false; }
}
// v14: 倒れた物が着地する音。低いサイン下降＋ノイズのバーストで「ドサッ」
let sfxLastToppleT = -1e9;
function sfxTopple(e) {
  try {
    if (!AC) return;
    if (AC.state !== 'running') { try { AC.resume(); } catch (_) { } return; }
    if (performance.now() < sfxGraceUntil) return;
    const now = sfxNow(); // 間引き判定は performance 基準 (項目2)
    if (now - sfxLastToppleT < 0.1) return;
    sfxLastToppleT = now;
    const vol = e.kind === 'building' ? 0.22 : e.kind === 'house' ? 0.18 : 0.14;
    const t0 = AC.currentTime; // スケジューリングは Context の時計で
    const o = AC.createOscillator(); o.type = 'sine';
    o.frequency.setValueAtTime(120, t0);
    o.frequency.exponentialRampToValueAtTime(50, t0 + 0.16);
    const g = AC.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(vol, t0 + 0.012);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.20);
    o.connect(g); g.connect(sfxMaster);
    o.start(t0); o.stop(t0 + 0.22);
    if (sfxNoiseBuf) {
      const src = AC.createBufferSource(); src.buffer = sfxNoiseBuf;
      const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 320;
      const g2 = AC.createGain();
      g2.gain.setValueAtTime(vol * 0.7, t0);
      g2.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.10);
      src.connect(lp); lp.connect(g2); g2.connect(sfxMaster);
      src.start(t0, Math.random() * 0.4); src.stop(t0 + 0.12);
    }
  } catch (_) { /* 同上 */ }
}
// 成長の小さな確認音: 直径が 2m 刻みの節目を越えたときだけ、控えめに
let sfxGrowthStage = 0, sfxLastBlipT = -1e9;
function sfxGrowthCheck() {
  try {
    const stage = Math.floor(holeState.diameter / 2);
    if (stage <= sfxGrowthStage) return;
    sfxGrowthStage = stage;
    if (!AC) return;
    if (AC.state !== 'running') { try { AC.resume(); } catch (_) { } return; }
    const now = sfxNow(); // 間引き判定は performance 基準 (項目2)
    if (now - sfxLastBlipT < 0.15) return;
    sfxLastBlipT = now;
    const t0 = AC.currentTime; // スケジューリングは Context の時計で
    const osc = AC.createOscillator(); osc.type = 'sine';
    osc.frequency.setValueAtTime(260, t0); // v12: 本体の pop と帯域を揃え少し持ち上げる
    osc.frequency.exponentialRampToValueAtTime(340, t0 + 0.09);
    const g = AC.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.04, t0 + 0.015);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.14);
    osc.connect(g); g.connect(sfxMaster);
    osc.start(t0); osc.stop(t0 + 0.16);
  } catch (_) { /* 同上 */ }
}

/* ---------- swallowing & growth ---------- */
// v4.2: 落下モーションを本家式に作り替え（本家分析 §2 / 監査 M3）。
// 従来の「自中心で倒れて縮小しながら中心へ吸い寄せ」は廃止。物は縮小せず:
//   フェーズA 不安定化 — 縁に引っかかって小さく揺れる（比率が高いほど長い）
//   フェーズB 傾倒+滑り込み+沈下 — 縁の接触点を支点に穴中心方向へ倒れ、
//     重心が内側へ滑り込みながら、地面の下へ加速的に沈む（深さは物の高さ分）
// v9: フェーズB を B1 倒れ込み + B2 自由落下に分割し、滑り込みを全廃
// (v10 で秒ベース + 重力モデルへ再々改修。詳細は HANG_DUR のコメント参照)
// 比率（物の幅 ÷ 穴直径）が 1 を超える物は落ちず、縁に重なると揺れるだけ。
// v4.3: 支点を対象自身の足元端へ変更し、家/ビルの傾斜拡大・沈下の後倒しと
// 加速化、フェーズAでの穴追従と離脱キャンセルを追加（詳細は aimSwallow 参照）。
// v5: 本家実写比較 (city-fall-compare-2026-12-22.md) で調整:
//   小物は「通過しながら」0.1〜0.3s で消える本家型に寄せ prop を高速化し、
//   建物は傾きと沈下を同時進行させるため SINK_START を前倒しした
// v6: 実機フィードバックで再調整。小物は中心ボーナス込みで最短 0.17s しかなく、
//   実機では「触れた瞬間にパッと消える」ように見えた (沈下も pow 2.2 で終盤に
//   集中し、過程が追えなかった)。可視化を優先し:
//   - prop/mid の所要時間を引き上げ、全種に最低時間 (MIN_DUR) を保証
//   - 小物・中物は沈みながら穴の内側へ寄せ (aimSwallow)、円盤の黒の上で沈む
//   - 沈下カーブを種別ごとに緩め (SINK_POW)、沈下量の余裕 (SINK_MARGIN) を拡大し、
//     上端が地面下に隠れてから消えるようにした
// v10: 実機で「まだ落ちるのが不自然。落ちたものがすぐ暗く見えなくなる
// から?」と再指摘。ブラウザ実測 (32.6m のビル) では v9 の落下は:
//   傾き主体の 0.8s の後、33.4m の沈下が 0.3s (平均 155m/s) で終わる
// 「ゆっくり傾れてから一瞬で消える」動きだった。加えて地面面で
// コンタクトシャドウの黒が被さり、ピット内は縁直下から真っ黒で、
// 沈む過程が知覚できなかった。ユーザーの仮説は概ね正しい。
// v10 の設計 (物理 + 知覚):
//   - フェーズ時間は全体比でなく秒で直接持つ (HANG_DUR / TIP_DUR)。
//     比率・中心ボーナスは A (引っかかり) と B1 (倒れ込み) にだけ効かせ、
//     B2 (落下) の時間は重力モデルから決める: 初速は B1 終端の角速度が
//     支点まわりの回転から生む接線速度、加速度は DROP_G の等加速度。
//     高い建物ほど落下距離が長く、自然に時間が延びる (105m で約 3s)
//   - B1 の傾きは Hermite 補間: 入口勾配をフェーズA末尾の角速度に一致
//     させ (ポップ防止)、終端勾配 2.2 で「重心が支点を越えて加速する
//     転倒」にする
//   - 知覚面: 沈んだ量に応じて物自体を徐々に暗くする深度フェード
//     (fadeBySink)、ピット内壁のグラデーション緩和、コンタクトシャドウの
//     環状化 (buildHole 側) を組み合わせ、「沈みながら見え続け、深くで
//     消える」ようにする
// v14 (項目4): 落下全体をゆっくりに見直し。縁接触 (hang) と倒れ込み
// (tip) の時間を延ばし、沈みは FALL_PROFILE の v0/gScale を下げて
// 「沈んでいく過程が見える」時間を確保する (一律の引き伸ばしではなく
// フェーズ別。実測はハーネス S1/S7/S8 の所要時間で確認)
const HANG_DUR = { prop: 0.11, mid: 0.22, car: 0.28, house: 0.44, building: 0.55 };
const TIP_DUR = { prop: 0.26, mid: 0.36, car: 0.44, house: 0.68, building: 0.95 };
// B2 自由落下の重力加速度 (m/s^2)。実重力 (9.8) では大物の落下が間延びし、
// v9 のような瞬間移動では「消えた」になる。その中間で「目で追える加速」
// になる値。初速との合成は startSwallow/updateSwallow 参照
const DROP_G = 60;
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
const FALL_TOTAL = { prop: 0.32, vehicle: 0.85, walker: 0.55, animal: 0.45, pole: 0.95, flat: 0.38, house: 1.40, building: 1.90 };
const FALL_SPLIT = { // hang (縁での引っかかり) / tip (傾き・倒れ込み) / drop (沈降) の配分
  prop:     { hang: 0.15, tip: 0.30, drop: 0.55 },
  vehicle:  { hang: 0.18, tip: 0.32, drop: 0.50 },
  walker:   { hang: 0.15, tip: 0.30, drop: 0.55 },
  animal:   { hang: 0.15, tip: 0.30, drop: 0.55 },
  pole:     { hang: 0.20, tip: 0.45, drop: 0.35 },
  flat:     { hang: 0.20, tip: 0.30, drop: 0.50 },
  house:    { hang: 0.22, tip: 0.38, drop: 0.40 },
  building: { hang: 0.24, tip: 0.40, drop: 0.36 },
};
function fallTotalOf(e) {
  const c = fallClassOf(e);
  let t = FALL_TOTAL[c] || FALL_TOTAL.prop;
  // ビルだけは高さによる延長を総時間そのものへ明示的に持つ (旧実装の
  // 「vertTip だけ高さ比例で他経路と食い違う」形をやめ、全経路共通にする)
  if (c === 'building') t += THREE.MathUtils.clamp(((e.height || 0) - 25) * 0.006, 0, 0.5);
  // prop でも背の高い物 (街路樹など) は小物と同じ 0.32 秒では速すぎて、
  // 高速通過でも落ち切ってしまう。高さに応じて総時間を引き上げる
  if (c === 'prop') t = Math.min(1.2, t + Math.max(0, (e.height || 0) - 2) * 0.22);
  return t;
}
function fallSplitOf(e) { return FALL_SPLIT[fallClassOf(e)] || FALL_SPLIT.prop; }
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
const TILT_MAX = { prop: 0.55, mid: 0.5, car: 0.52, house: 0.38, building: 0.30 };
// 沈下量 = 物の高さ + この余裕 (消去時点で上端が確実に地面下へ隠れる量)
const SINK_MARGIN = { prop: 0.55, mid: 0.55, car: 0.5, house: 0.8, building: 0.8 };
// フェーズA終了時点の傾き（最大傾斜に対する割合）。フェーズBはここから連続する
const LEAN_FRAC = 0.16;
// v6: 大物 (house/building) の同時落下開始をずらすための最終開始時刻
let lastLargeSwallowT = -10;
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
const FALL_PROFILE = {
  pole:     { lean: 0.07, contact: 0.85, contactTilt: 0.34, contactDur: 0.40, v0: 0.95, gScale: 0.85, followTau: 0.20, dropTilt: 0.6 }, // 信号機・街灯・標識など細長い物
  flat:     { lean: 0.12, contact: 1.15, contactTilt: 0.42, contactDur: 0.62, v0: 0.80, gScale: 0.90, followTau: 0.26, dropTilt: 0.7 }, // 屋台・テーブル・平たい物
  vehicle:  { lean: 0.09, contact: 1.00, contactTilt: 0.38, contactDur: 0.60, v0: 0.85, gScale: 0.78, followTau: 0.22, dropTilt: 0.6 }, // 車両
  walker:   { lean: 0.06, contact: 0.70, contactTilt: 0.22, contactDur: 0.36, v0: 1.05, gScale: 0.95, followTau: 0.18, dropTilt: 0.5 }, // 歩行者
  animal:   { lean: 0.06, contact: 0.70, contactTilt: 0.22, contactDur: 0.36, v0: 1.05, gScale: 0.95, followTau: 0.18, dropTilt: 0.5 }, // 動物
  house:    { lean: 0.08, contact: 1.10, contactTilt: 0.36, contactDur: 0.80, v0: 0.68, gScale: 0.55, followTau: 0.28, dropTilt: 0.7, hangTilt: 0.22, tipFinal: 0.62 }, // 住宅・店舗
  building: { lean: 0.06, contact: 1.20, contactTilt: 0.30, contactDur: 0.90, v0: 0.62, gScale: 0.45, followTau: 0.30, dropTilt: 0.7, hangTilt: 0.18, tipFinal: 0.55 }, // ビル (帯1に入るのは小規模棟のみ)
  prop:     { lean: 0.10, contact: 1.00, contactTilt: 0.44, contactDur: 0.58, v0: 0.88, gScale: 0.92, followTau: 0.22, dropTilt: 0.65 }, // 標準の小物・中物 (ベンチ等はキビキビ速く)
};
function fallClassOf(e) {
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
function logSwallow(e, ev, extra = {}) {
  if (!window.__swallowLog) return;
  window.__swallowLog.push({
    key: e.key, kind: e.kind, ev, t: +simTime.toFixed(2),
    mode: e.vertical ? 'V' : 'T', catch: !!e.catchMode, ...extra,
  });
  if (window.__swallowLog.length > 400) window.__swallowLog.splice(0, 100);
}
function startSwallow(e, catchMode = false, vertical = false) {
  e.__t0 = simTime; // v14 検証用
  e.state = 'swallowing';
  e.edgeLean = 0; // v15 (項目3): 縁接触の蓄積傾きは落下側が引き継ぐ (fromQuat に含まれる)
  e.catchMode = catchMode; // v11: 引っかかり帯 (比率 1.0〜1.3) の落下か
  e.vertical = !!vertical; // v13: 帯1は縦落ちパス (updateSwallowVertical)
  e.smallProp = false; // v16.1: 縦落ちブロック内で再判定する
  e.held = false; e.holdT = 0; e.extraTip = 0; e.penNow = 0;
  e.restLift = 0; // v15.2: 静置リフト (穴が離れた間に地面へ残す補正量)
  e.supPrev = true; e.unsupT = 0; e.rebasedAway = false; // v15.3: 支持喪失の精算用
  e.tipSinkT = 0; e.dropSinkT = 0; // v15.3: 沈降時計 (傾き時計とは分離)
  e.sinkCommit = false; e.sinkSounded = false; // v15.4: 沈降の確定と発音 (1落下につき1回)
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
  e.tiltMax = (TILT_MAX[e.kind] || 1.0) *
    THREE.MathUtils.clamp(holeState.displayD / Math.max(e.len, holeState.displayD), 0.55, 1);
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
  if (vertical) {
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
    // 家・ビルは縁の支点を軸に傾きながら沈む vertTip 方式へ分岐する
    e.vertTip = (e.kind === 'house' || e.kind === 'building');
    if (e.vertTip) {
      if (!e.contactBase) e.contactBase = new THREE.Vector3();
      e.contactBase.copy(e.fromPos);
      // v16: vertTip の所要時間も FALL_TOTAL から割り当てる。vertTip は
      // 「傾きながら沈む」一体の動きで、確定 (phaseT が半分) から沈降
      // 時計が tipDurV だけ回るため、全体は hang + 1.5 x tipDurV に
      // なる。総時間が fallTotalOf に一致するよう逆算する (旧式は
      // 高さ比例の独立式で、コメントの「tipDurV ちょうどで沈み切る」
      // という説明とも実挙動 (約1.5倍) が食い違っていた。監査 F-低1)
      e.tipDurV = THREE.MathUtils.clamp((fallTotalOf(e) - e.hangDur) / 1.5, 0.35, 2.4);
    }
    // v16.1 (ユーザー実機FB 2026-12-24): 小物は「穴が真下に来た瞬間に
    // 吸い込まれている」のが正しい姿で、半分落ちかけて元に戻る動きは
    // 違和感しか残らない。対象は prop クラス・高さ 2m 以下 (FALL_TOTAL
    // の高さ延長が付かない基礎値 0.32s 級) ・幅 1.6m 以下の物に限り、
    // 接触/傾き待ちを挟まず、確定したら通過中でも吸い込み切る
    // (updateSwallowVertical の hang/wait/drop で分岐)
    e.smallProp = !e.vertTip && fallClassOf(e) === 'prop'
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
  }
  logSwallow(e, 'start', { D: +holeState.displayD.toFixed(2) });
}
// フェーズAの間に穴が離れた場合: 落ちずに元の姿勢へ戻す（穴が無い場所で
// 対象だけが沈む違和感の対策）
function cancelSwallow(e) {
  logSwallow(e, 'cancel', { tIn: +(simTime - (e.__t0 || simTime)).toFixed(2) });
  e.sinkSounded = false; e.sinkCommit = false; // v16: 取りやめた落下の発音状態は残さない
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
function finishSwallow(e) {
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
const _cwV = new THREE.Vector3();
const _clampDbg = { calls: 0, shifts: 0, maxShift: 0, maxExcess: 0 };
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
function clampPitWall(e, pos, quat) {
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
function applyEdiblePose(e, pos, quat) {
  // v15.1 (項目5): 壁クランプを通すのは「壁を横切る軌道」を持つ
  // 姿勢だけ — 傾き状態、帯2 の倒れ込み、vertTip の接触/チップ
  // フェーズ。純粋な縦落ち (drop を含む) は v13 の表面モデルと
  // 弱い寄せ (設計値) が軌道を決めており、穴の移動に引きずられる
  // 貫通は過渡的で見えないため対象外 (S4 の水平移動予算を守る)
  // (window.__clampOff=true で無効化でき、検証時の A/B 比較に使う)
  if (!window.__clampOff && (e.state === 'leaning' ||
    (e.state === 'swallowing' && (!e.vertical || (e.vertTip && e.vertPhase !== 'drop'))))) clampPitWall(e, pos, quat);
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
const _fadeCol = new THREE.Color();
function applyDepthFade(e, bright) {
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
    for (const mm of fm) {
      if (mm.col) mm.c.color.copy(mm.col).multiplyScalar(bright);
      if (mm.emi) mm.c.emissive.copy(mm.emi).multiplyScalar(bright);
    }
  });
}
// 沈下量 sink (m) からフェード率を求める。
// v12: 高さ比ベースをやめ、「上端が地面から何 m 下か」という絶対深さで
// 暗くする。本家の録画でも、物は穴の中に入っても しばらく元の明るさを
// 保ち、深くなるにつれて暗くなる。上端が 0.3m 沈むまでは明るさ 1、
// fadeDepth (ピット深さ連動) でほぼ真っ暗 (0.04) になる
function fadeBySink(e, sink) {
  const topDepth = sink - (e.vertH ?? e.height);
  // v17 (FB項目12・器化): 暗転の開始を深くへ後ろ倒しする。旧式は
  // 上端が 0.3m 沈んだ時点から暗くなり始め、黒いピットの中で姿が
  // 見える時間が短く「地面で溶けて消える」絵になっていた。上端が
  // fadeDepth の約3割まで沈む間は明るさを保ち (黒の中で見え続け)、
  // 底近くで暗転が完了する
  const fd = e.fadeDepth ?? 2;
  const start = fd * 0.30;
  const f = THREE.MathUtils.clamp(
    (topDepth - start) / Math.max(0.6, fd - start), 0, 1);
  applyDepthFade(e, 1 - 0.97 * f);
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
const S_MAX = { building: 0.5, house: 0.42 }; // これを超える支持率では沈まない
const _bpV = new THREE.Vector3();
// 接地輪郭点 (変換オブジェクトのローカル座標) と静止時の食い込み量を作る。
// 落下開始時 (静止姿勢) に1回だけ呼ばれる
function computeBasePts(e) {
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
const RIM_IN = 0.86, RIM_OUT = 1.0, RIM_LIFT = 0.045;
function surfYAt(x, z) {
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
function collectHullPts(e) {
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
const _hp = new THREE.Vector3();
// 候補姿勢 (pos, quat) での最小クリアランス (負 = 表面への貫通)。
// 点ごとに「静止時の埋まり量」を差し引いた相対基準で測る
function hullMinClear(e, pos, quat) {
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
const PEN_WINDOW = 0.5;
// 検証用: リングシート面の近傍 (深さ 0.35m 以内) に残るめり込みだけを
// 数える。それより深い帯円筒内の点は、地面カット (0.97D) の内側で
// ピット空洞に遮られる位置にあり、シートを貫いて見える対象ではない
const RIM_SLAB = 0.35;
function hullLift(e, pos, quat, bandOnly = false, win = PEN_WINDOW) {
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

// 現在の姿勢で支持率と最大めり込み (相対値) を測り、e.supportNow /
// e.penNow に記録する。姿勢適用後に呼ぶこと (内部で行列を更新する)
function measureFall(e) {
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
const _probeQ = new THREE.Quaternion(), _qInv = new THREE.Quaternion(), _IDENT_Q = new THREE.Quaternion();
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
      tiltMax: +(e.tiltMax || 0).toFixed(2), pivotDist: +(e.pivotDist || 0).toFixed(2),
      extraTilt: +(e.dropExtraTilt || 0).toFixed(2),
      phase: e.state === 'leaning' ? 'L' : (e.dropStarted ? 'B2' : (e.t > (e.hangDur || 0) ? 'B1' : 'A')),
      dropV0: +(e.dropV0 || 0).toFixed(2), dropDur: +(e.dropDur || 0).toFixed(2),
      peakSink: e.dropStarted ? +((e.dropV0 || 0) + (e.dropG || 60) * (e.dropDur || 0)).toFixed(1) : 0,
      sinkTotal: +(e.sinkTotal || 0).toFixed(2), toppled: !!e.toppled,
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
function measureFootprint(e) {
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
function _yawOfQuat(q) {
  return Math.atan2(2 * (q.w * q.y + q.x * q.z), 1 - 2 * (q.y * q.y + q.x * q.x));
}
// 静止物の OBB (中心・半寸法・yaw) を返す。監査と回避の共通基盤
function _staticOBB(e) {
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
function _obbDepth(obb, px, pz, r = 0) {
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
function tipExtentTowardHole(e) {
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
const TOPPLE_TIME = 1.5; // 揺れ接触がこの秒数続いたら倒れる
function startTopple(e, standPos, standQuat) {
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
function finishTopple(e) {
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
function updateTopple(e, dt) {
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
  // v13: 倒れ込み中も表面 (地面+固いリング帯) へめり込まないよう、
  // ハル基準で持ち上げて接触を解く。縁にまたがって倒れる場合は、
  // 開口側は自由・リング/地面側は乗る、という形で破綻しない
  const lift = hullLift(e, _pv, _q2);
  if (lift > 0.002) _pv.y += lift;
  applyEdiblePose(e, _pv, _q2);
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
function wobbleEdible(e) {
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
function resetWobble(e) {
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
const LEAN_TIME = { prop: 0.45, mid: 0.6, car: 0.6, house: 1.0, building: 1.4 }; // 完全な覆われでバランス点に達する秒数
const COV_ENTER = 0.18; // 覆われ率がこれ以上で傾きが進行し始める
const COV_FULL = 0.65;  // 覆われ率がこれ以上で最速進行
// 覆われ率: フットプリント矩形 (ローカル軸実寸) を 7x7 に割り、開口円
// (0.86R) 内に入る割合。支持率 (接地輪郭点ベース) は外周に偏り、
// 中心を覆っても大きな物ほど高く出てしまうため、面積ベースで測る
// v15.1 (項目1): 落下可否の判定中心。倒れた物は e.pos が横倒しの
// 見た目中心へ同期される (v13) が、吸い込みの支持判定は「立って
// いた場所」を基準にする。縁接触で倒れただけで、倒れた先の中心が
// 開口に入ったことを理由に吸い込まれないようにするため
function judgePos(e) { return (e.toppled && e.standPos) ? e.standPos : e.pos; }
function coverageOf(e) {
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
function holeSupports(e) {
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
function sinkCovered(e) {
  const jp = judgePos(e);
  const dx = jp.x - holeState.pos.x, dz = jp.z - holeState.pos.z;
  if (Math.hypot(dx, dz) <= (holeState.displayD / 2) * RIM_IN) return true;
  return coverageOf(e) >= COV_FULL;
}
// v16.1: 小物専用の確定条件。sinkCovered の縁側を表示半径 (rim) まで
// 広げたもの — 中心が開口内に入っていれば確定する。通過中の小物は
// hang 終了時点でこの条件を満たし、そのまま吸い込み切る
function smallPropCovered(e) {
  if (sinkCovered(e)) return true;
  const jp = judgePos(e);
  const hr = holeState.displayD / 2;
  return Math.hypot(jp.x - holeState.pos.x, jp.z - holeState.pos.z) <= hr;
}
// v15.4: 落下音は「沈降が確定した落下」にちょうど1回だけ紐付ける。
// 発音できなかった場合 (復旧グレース・Context 未起動) は
// sinkSounded を立てず、沈降中の再試行で取りこぼしを防ぐ
function sinkSoundTry(e) {
  if (e.sinkSounded) return;
  if (sfxDrop(e)) e.sinkSounded = true;
}
const REST_LIFT_RATE = 6; // m/s: 静置リフトの追従速度 (一瞬で跳ね上げない)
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
function tipSinkAt(e, u) {
  const prof = e.fallProf || FALL_PROFILE.prop;
  const T = e.tipSinkDur || e.tipDurV, tt = u * T, g = DROP_G * (prof.gScale || 1), v0 = prof.v0 || 0.7;
  const denom = v0 * T + 0.5 * g * T * T;
  return Math.min(e.sinkTotal, (v0 * tt + 0.5 * g * tt * tt) / Math.max(1e-6, denom) * e.sinkTotal);
}
function tipTimeForSink(e, s) {
  if (!(s > 0)) return 0;
  const prof = e.fallProf || FALL_PROFILE.prop;
  const T = e.tipSinkDur || e.tipDurV, g = DROP_G * (prof.gScale || 1), v0 = prof.v0 || 0.7;
  const denom = v0 * T + 0.5 * g * T * T;
  const y = Math.min(1, s / Math.max(1e-6, e.sinkTotal)) * denom; // = v0*tt + (g/2)*tt^2
  const tt = (-v0 + Math.sqrt(v0 * v0 + 2 * g * y)) / g;
  return THREE.MathUtils.clamp(tt, 0, T);
}
function invSmoothstep(s) {
  s = THREE.MathUtils.clamp(s, 0, 1);
  let u = s;
  for (let i = 0; i < 5; i++) {
    const d = 6 * u * (1 - u);
    if (d < 1e-4) break;
    u = THREE.MathUtils.clamp(u - (u * u * (3 - 2 * u) - s) / d, 0, 1);
  }
  return u;
}
function rebaseContact(e) {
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
function restVisibleSink(e, gross) {
  const o = edibleTransform(e);
  if (!o) return Math.max(0, gross);
  const settled = (e.restLift || 0) + hullLift(e, o.position, o.quaternion, false, 30);
  return Math.max(0, gross - settled);
}
function applyRestLift(e, dt, supported) {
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
function aimLean(e, first) {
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
  e.leanBalance = (TILT_MAX[e.kind] || 1.0) *
    THREE.MathUtils.clamp(holeState.displayD / Math.max(e.len, holeState.displayD), 0.55, 1) * 0.62;
  e.leanAngleBase = first ? 0 : (e.leanAngle || 0);
  e.leanProgBase = first ? 0 : (e.leanProg || 0);
}
function startLean(e) {
  e.state = 'leaning';
  e.leanProg = 0;
  e.leanAngle = 0;
  aimLean(e, true);
  logSwallow(e, 'lean-start', { D: +holeState.displayD.toFixed(2) });
}
function commitLean(e) {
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
}
function updateLean(e, dt) {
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
  let rate = 0;
  if (facing > 0.25) {
    // v16: 進行速度に下限 (0.5) を設ける。旧実装は覆われ率が閾値付近
    // だと rate が 0 近くまで落ち、ビルの傾きが 10 秒級になる経路が
    // あった (監査の実測)。下限により最悪でも LEAN_TIME の 2 倍で
    // バランス点に達する (ビルで 2.8 秒が上限)
    const rawRate = (cov - COV_ENTER) / (COV_FULL - COV_ENTER);
    rate = rawRate <= 0 ? 0 : 0.5 + 0.5 * Math.min(1, rawRate);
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
    else { commitLean(e); return; }
  }
  // 姿勢適用: 静止姿勢を支点まわりに ang だけ回す (落下の B1 と同じ式。
  // 進行が止まれば姿勢もそのまま残る = 傾いたまま静止)
  _tiltQ.setFromAxisAngle(e.tiltAxis, ang);
  _q2.copy(_tiltQ).multiply(e.leanFromQuat);
  _pv.copy(e.leanFromPos); _pv.y = e.leanFromY;
  _pv.sub(e.pivot).applyQuaternion(_tiltQ).add(e.pivot);
  _pv.y = e.leanFromY - (e.pivotDist || 0) * Math.sin(ang) * 0.12;
  if (e.type === 'obj' || e.type === 'inst') {
    const lift = hullLift(e, _pv, _q2, true);
    if (lift > 0.002) _pv.y += lift;
  }
  applyEdiblePose(e, _pv, _q2);
}
/* ---------- v15 (項目3): 縁接触の傾き蓄積 (edge lean) ----------
 * 帯1の中心トリガーにも、帯2の傾き開始 (覆われ率 COV_ENTER) にも
 * 届かない「フットプリントの端だけが開口に掛かっている」静止物は、
 * 従来は完全に無反応だった (実機: 黄色タンクの端が開口に掛かった
 * まま約5秒微動だにせず、覆われ率を測ると実質 0.06 程度で、帯1の
 * 中心距離トリガー外・帯2でも開始閾値未満だった)。
 * 対策: 中心が開口の外にある物に限り、覆われ率に応じた傾きを
 * 蓄積して「触れている」ことを見える形にする。穴が離れても傾きは
 * 残る (直立へは戻さない = ユーザー決定)。落下の開始自体は従来の
 * 帯判定に委ね、浅い接触で無理に落とすことはしない。傾きが進んだ
 * 物が帯2の傾き状態へ入るときは、蓄積角を leanProg へ引き継ぐ */
const EDGE_COV_MIN = 0.02;   // これ以上の覆われで「掛かっている」とみなす
const EDGE_LEAN_RATE = 0.16; // rad/s (覆われ率で変調)
const EDGE_LEAN_MAX = { building: 0.04, house: 0.08, prop: 0.14, mid: 0.14, car: 0.10 };
function applyEdgeLeanPose(e) {
  const s = e.edgeSnap;
  if (!s) return;
  _tiltQ.setFromAxisAngle(e.edgeAxis, e.edgeLean || 0);
  _q2.copy(_tiltQ).multiply(s.quat);
  _pv.copy(s.pos);
  _pv.sub(e.edgePivot).applyQuaternion(_tiltQ).add(e.edgePivot);
  _pv.y = s.y - (e.edgePivotDist || 0) * Math.sin(e.edgeLean || 0) * 0.12;
  if (e.type === 'obj' || e.type === 'inst') {
    const lift = hullLift(e, _pv, _q2, true);
    if (lift > 0.002) _pv.y += lift;
  }
  applyEdiblePose(e, _pv, _q2);
}
function updateEdgeLean(e, dt) {
  if (e.toppled || e.state !== 'idle') return;
  if (e.type !== 'obj' && e.type !== 'inst') return; // 静止物だけ (車・歩行者・動物は対象外)
  const D = holeState.displayD, hr = D / 2;
  const dx = holeState.pos.x - e.pos.x, dz = holeState.pos.z - e.pos.z;
  const dist = Math.hypot(dx, dz);
  const inRange = dist < hr + (e.fpL || e.len || e.size) * 0.6 + 0.5;
  if (inRange && !e.wobbling) {
    const cov = coverageOf(e);
    e.edgeCov = cov;
    // 中心が開口内にある物は縁接触ではない (真下の飲めない建物を
    // 揺らさない v14 項目8 の判定と競合させない)
    const centerCovered = dist <= hr * RIM_IN;
    if (!centerCovered && cov >= EDGE_COV_MIN) {
      if (!e.edgeSnap) { // 立ち姿勢のスナップショットは一度だけ取る
        const o = edibleTransform(e);
        e.edgeSnap = { pos: o.position.clone(), quat: o.quaternion.clone(), y: o.position.y };
        e.edgeAxis = new THREE.Vector3(1, 0, 0);
        e.edgePivot = new THREE.Vector3();
      }
      const l = dist || 1;
      e.edgeAxis.set(dz / l, 0, -dx / l); // aimLean と同じ向き (穴側へ倒れる)
      const pd = THREE.MathUtils.clamp(dist - hr * RIM_IN, 0.2, Math.max(0.25, (e.fpW || e.size) * 0.5));
      e.edgePivot.set(e.edgeSnap.pos.x + dx / l * pd, e.edgeSnap.y, e.edgeSnap.pos.z + dz / l * pd);
      e.edgePivotDist = pd;
      const cap = EDGE_LEAN_MAX[e.kind] ?? 0.12;
      const rate = EDGE_LEAN_RATE * THREE.MathUtils.clamp((cov - 0.02) / 0.25, 0, 1);
      e.edgeLean = Math.min(cap, (e.edgeLean || 0) + dt * rate);
    }
  }
  // 蓄積した傾きは、穴が離れても姿勢として残し続ける
  if (!e.wobbling && (e.edgeLean || 0) > 0.0005 && e.edgeSnap) applyEdgeLeanPose(e);
}
function clearEdgeLean(e, restorePose) {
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
const _cpv = new THREE.Vector3(), _cv1 = new THREE.Vector3(), _cv2 = new THREE.Vector3();
function poseVertical(e, sink, tilt) {
  _tiltQ.setFromAxisAngle(e.tiltAxis, tilt);
  _q2.copy(_tiltQ).multiply(e.fromQuat);
  _pv.set(e.vertAnchor.x, e.fromY - sink, e.vertAnchor.z);
  // 静止物はリング帯へのめり込みだけを解く (帯に乗る形)。開口より
  // 広い部分は地面メッシュに遮られて見えないため持ち上げ対象にせず、
  // 「沈めない詰み」を作らない。動く物は動きの中で交差するので対象外
  if (e.type === 'obj' || e.type === 'inst') {
    const lift = hullLift(e, _pv, _q2, true);
    if (lift > 0.002) _pv.y += lift;
  }
  applyEdiblePose(e, _pv, _q2);
}
function poseVerticalContact(e, tilt, sink) {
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
  if (e.type === 'obj' || e.type === 'inst') {
    const lift = hullLift(e, _pv, _q2, true);
    if (lift > 0.002) _pv.y += lift;
  }
  applyEdiblePose(e, _pv, _q2);
}
function startVerticalDrop(e) {
  e.vertVel = e.fallProf ? e.fallProf.v0 : 1.0;
  e.dropStarted = true;
  // v16: 沈降の所要時間は FALL_TOTAL の drop 配分で決める (従来は自由
  // 落下物理で、物の高さ=沈下距離から時間が決まっていた)
  e.dropDurV = Math.max(0.1, fallTotalOf(e) * fallSplitOf(e).drop);
  e.dropT = 0;
  // v15.4: ここでは鳴らさない。発音は沈降の確定 (sinkCommit) に
  // ちょうど1回だけ紐付ける。確定せず終わる落下で音だけ鳴る
  // 経路を断つため
}
function updateSwallowVertical(e, dt) {
  e.t += dt;
  const prof = e.fallProf || FALL_PROFILE.prop;
  // v14 (方式c): アンカーの中心追従は廃止。物は立っていた場所で沈む。
  // 中心へ寄せる力は drop フェーズ (重心が開口内に入った後) にだけ
  // 弱く残す (下の drop 節)。hang/contact では一切寄せない
  const hr = holeState.displayD / 2;
  if (e.vertPhase === 'hang') {
    // 穴が大きく離れたら落ちずに立つ (フェーズAの従来ルールを継承)
    const dn = Math.hypot(e.fromPos.x - holeState.pos.x, e.fromPos.z - holeState.pos.z);
    if (e.t > 0.06 && dn > hr * 1.35 + e.size * 0.5) { cancelSwallow(e); return; }
    const u = Math.min(1, e.t / Math.max(0.05, e.hangDur));
    const sm = u * u * (3 - 2 * u); // smoothstep
    if (e.vertTip) {
      // v15 (項目2): 家・ビルは自中心でなく縁の支点を軸に傾け始める
      poseVerticalContact(e, (prof.hangTilt || 0.2) * sm, 0);
    } else {
      poseVertical(e, 0, e.smallProp ? 0 : e.vertLean * sm); // smoothstep で傾き切る (v16.1: 小物は予備傾きを見せない)
    }
    fadeBySink(e, 0);
    if (u >= 1) {
      e.phaseT = 0;
      if (e.vertTip) {
        e.vertPhase = 'tip';
        e.vertSink = 0;
        e.tipSinkT = 0; // v15.3: 沈降時計 (v15.4: 確定するまで進めない)
        // v15.4: 発音は tip の確定時まで遅らせる (旧実装は tip 開始で
        // 鳴らしていたため、沈まなかった落下でも音だけが聞こえた)
      } else if (e.contactDur > 0 && !e.smallProp) {
        e.vertPhase = 'contact';
        if (!e.contactBase) e.contactBase = new THREE.Vector3();
        e.contactBase.copy(edibleTransform(e).position);
      } else if (e.smallProp ? smallPropCovered(e) : sinkCovered(e)) {
        // v15.4: 覆い切っている場合だけ沈降を確定する
        // (v16.1: 小物は中心が開口内なら確定。接触フェーズは挟まない)
        e.sinkCommit = true;
        e.vertPhase = 'drop';
        e.vertSink = 0;
        startVerticalDrop(e);
        sinkSoundTry(e);
      } else {
        // v15.4: 傾きは見せたが覆い切っていない → 沈まずに確定待ち
        e.vertPhase = 'wait';
      }
    }
    return;
  }
  if (e.vertPhase === 'wait') {
    // v15.4: 傾きフェーズは終わったが穴が覆い切っておらず、沈降を
    // 確定できない状態。見えるのは傾き (vertLean) だけで沈みはゼロ。
    // 覆い直せば確定して通常の沈降が始まり、穴が遠く離れたら
    // 取りやめる
    poseVertical(e, 0, e.smallProp ? 0 : e.vertLean); // v16.1: 小物の wait は無姿勢 (傾いて戻る姿を作らない)
    fadeBySink(e, 0);
    if (e.smallProp ? smallPropCovered(e) : sinkCovered(e)) {
      e.sinkCommit = true;
      e.vertPhase = 'drop';
      e.vertSink = 0;
      startVerticalDrop(e);
      sinkSoundTry(e);
    } else {
      const dn = Math.hypot(e.fromPos.x - holeState.pos.x, e.fromPos.z - holeState.pos.z);
      if (dn > hr * 1.35 + e.size * 0.5) cancelSwallow(e);
    }
    return;
  }
  if (e.vertPhase === 'tip') {
    // v15 (項目2): 家・ビルの帯1落下の本番。縁の支点を軸に、傾きが
    // 単調に増えながら沈む。直立へは戻らず、中心へも寄せない
    // (vertAnchor の弱い寄せは使わない)。支点は開始時のリム点で固定。
    // 沈下は tipDurV ちょうどで sinkTotal に達する重力カーブにし、
    // 傾きと沈みが同時に完了する (自由加速度だと傾く前に沈み切る)
    // v15.2: 穴が物の下にいない間は進行を止める (沈降の穴支持ゲート)
    // v15.3: 傾き (phaseT) と沈降 (tipSinkT) の時計を分離した。
    // 支持喪失が 0.2 秒を超えたら、静置リフトで隠れていた沈降分を
    // tipSinkT から差し引いて精算する (傾きは見えている姿勢なので
    // 保持する)。完了判定も沈降時計で行う
    const supTip = holeSupports(e);
    const hT = prof.hangTilt || 0.2, fT = prof.tipFinal || 0.6;
    if (!e.sinkCommit) {
      // v15.4: 沈降は未確定。傾き時計 (phaseT) だけを支持がある間
      // 進め、沈降時計は 0 のままにする → 見える沈みはゼロ。
      // 傾きが半分を過ぎた時点で穴が覆い切っていれば確定し、
      // そこから沈降時計が残りの傾きと並行して進み始める
      if (supTip) {
        e.phaseT += dt; e.unsupT = 0; e.rebasedAway = false; e.supPrev = true;
        // v17 (FB項目4): 傾きが最後まで進行し切った場合も確定とする。
        // 旧条件 (覆い切り必須) だけでは、中心が開口の外にある大物が
        // 覆われ率不足で永遠に確定せず、傾いたまま穴に運ばれ続けた
        // (実機 v3 の約12秒)。覆われ率が傾き開始水準 (COV_ENTER) に
        // 届いていることを最低条件にする
        if ((e.phaseT / e.tipDurV >= 0.5 && sinkCovered(e))
          || (e.phaseT >= e.tipDurV && coverageOf(e) >= COV_ENTER)) {
          e.sinkCommit = true;
          e.tipSinkDur = e.tipDurV; // 沈降時計の長さ (FALL_TOTAL から逆算済み)
          e.dropStarted = true;
          // v16: ここでは鳴らさない。発音は確定後ブランチで沈降時計が
          // 実際に進み始めたフレームに統一する (全経路共通の規則)
        }
      } else { e.unsupT = (e.unsupT || 0) + dt; e.supPrev = false; }
      const u0 = Math.min(1, e.phaseT / e.tipDurV);
      e.vertSink = 0;
      poseVerticalContact(e, hT + (fT - hT) * Math.pow(u0, 1.7), 0);
      fadeBySink(e, 0);
      return;
    }
    // v17 (FB項目4): 確定後は穴の支持を見ない。傾き・沈降の両時計を
    // 無条件に進め、その場で倒れ切る (方式(c): バランス点を越えたら
    // 穴が離れても完了する)。旧実装の支持ゲート+v15.3 精算は「未確定
    // の沈降が裏で進む」問題への対策だったが、確定後の落下にまで
    // 効いており、穴が離れるたび沈降が止まって建物が穴に残り続けた
    const sinkDur = e.tipSinkDur || e.tipDurV;
    void supTip;
    e.phaseT += dt; e.tipSinkT = (e.tipSinkT ?? 0) + dt;
    e.unsupT = 0; e.rebasedAway = false; e.supPrev = true;
    const u = Math.min(1, e.phaseT / e.tipDurV);
    const tilt = hT + (fT - hT) * Math.pow(u, 1.7);
    e.vertSink = tipSinkAt(e, Math.min(1, (e.tipSinkT ?? 0) / sinkDur));
    poseVerticalContact(e, tilt, e.vertSink);
    fadeBySink(e, e.vertSink);
    applyRestLift(e, dt, true); // 確定後は静置リフトを解きながら沈める
    sinkSoundTry(e);
    if ((e.tipSinkT ?? 0) >= sinkDur) finishSwallow(e);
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
      if (e.unsupT > 0.35) { e.vertPhase = 'wait'; return; }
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
    if (supCon && u >= 1) {
      if (sinkCovered(e)) {
        // v15.4: 覆い切っている場合だけ沈降を確定する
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
  const supDrop = e.smallProp ? true : holeSupports(e);
  if (!supDrop) {
    e.unsupT = (e.unsupT || 0) + dt; e.supPrev = false;
    if (e.unsupT > 0.2 && !e.rebasedAway) {
      e.vertSink = restVisibleSink(e, e.vertSink);
      e.vertVel = e.fallProf ? e.fallProf.v0 : 1.0;
      e.restLift = 0; e.rebasedAway = true;
      e.sinkSounded = false; // v16: 精算と同時に発音済みフラグも戻す (主因対策)
      e.dropT = (e.dropDurV || 0.3) * Math.pow(THREE.MathUtils.clamp(e.vertSink / Math.max(0.1, e.sinkTotal), 0, 1), 1 / 1.6); // v16: 時計も可視沈下へ巻き戻す
    }
  }
  if (supDrop) {
    e.unsupT = 0; e.rebasedAway = false; e.supPrev = true;
    const maxDrift = hr * 0.35;
    let dxw = holeState.pos.x - e.fromPos.x, dzw = holeState.pos.z - e.fromPos.z;
    const dw = Math.hypot(dxw, dzw);
    if (dw > maxDrift && dw > 1e-6) { dxw *= maxDrift / dw; dzw *= maxDrift / dw; }
    const kk = Math.min(1, dt * 1.1);
    e.vertAnchor.x += (e.fromPos.x + dxw - e.vertAnchor.x) * kk;
    e.vertAnchor.z += (e.fromPos.z + dzw - e.vertAnchor.z) * kk;
    // v16: 沈降は時計ベースの加速カーブ (u^1.6) で進める。所要時間は
    // dropDurV (= FALL_TOTAL の drop 配分) ちょうど。自由落下物理だと
    // 沈下距離 (物の高さ) で時間が決まり、クラス別総時間と合わない
    e.dropT = (e.dropT || 0) + dt;
    const du16 = Math.min(1, e.dropT / Math.max(0.05, e.dropDurV || 0.3));
    e.vertSink = e.sinkTotal * Math.pow(du16, 1.6);
    e.vertVel = e.sinkTotal * 1.6 * Math.pow(Math.max(du16, 0.001), 0.6) / Math.max(0.05, e.dropDurV || 0.3); // 瞬間速度 (参考値)
  }
  // v15 (項目2): 接触フェーズで得た傾きを落下中も大半残し、沈むにつれて
  // 僅かに増やす。従来は lean×dropTilt (家で 0.056rad) まで戻ってしまい、
  // 傾きかけた物が直立に戻って真っ直ぐ沈む見た目になっていた
  const dropTiltAbs = Math.max(e.vertLean * prof.dropTilt, (e.contactTilt || 0) * 0.55);
  const tiltGrow = 1 + 0.3 * Math.min(1, e.vertSink / Math.max(0.5, e.sinkTotal));
  poseVertical(e, e.vertSink, dropTiltAbs * tiltGrow);
  fadeBySink(e, e.vertSink);
  applyRestLift(e, dt, supDrop); // v15.2: 離れている間は地面に静置
  // v16: 再試行は沈降が実際に進むフレーム (支持あり) だけ。支持が無い
  // フレームで鳴らすと、精算で戻した発音フラグがその場で再消費され、
  // 「沈んでいないのに音だけ鳴る」症状が再発する
  if (supDrop) sinkSoundTry(e);
  if (supDrop && e.vertSink >= e.sinkTotal) finishSwallow(e);
}
function updateSwallow(dt) {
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
      } else if (fitL > D * 2.0) band = 3; // v15 (項目6): 移動体も同じ絶対条件を適用する
      else if (fitW <= D) band = 1; // 移動体は従来どおり size 判定 (帯1相当)
      // v17 (FB項目1/3): ポール類 (信号機・街灯・標識など fallClassOf
      // が pole になる静止物) は帯2の傾き (lean) 経路へ入れない。
      // 従来はアーム等の張り出しで fpW が開口を超えると帯2へ回り、
      // かすり接触で傾いて音まで鳴り、確定後は支持ゲートと壁クランプ
      // の書き戻しで引きずられた (実機 v1 の 1-a〜1-d)。ポール類は
      // 中心が開口内に入ったときだけ縦落ちで捕捉し、それ以外 (縁
      // かすり) は傾き・縁傾き・揺れ・音の全てを出さない二値の扱いに
      // する。開始後の細部 (即吸い込み/持続条件) は startSwallow 側の
      // pole 処理で分ける
      // 注意: 判定は「ポールとして実際に捕捉する」場合だけにし、
      // 成立しない場合は通常の帯判定へ落とす (if/else-if の連鎖で
      // 帯2の倒れ処理まで巻き込むと、細い木などが倒れなくなる)
      const poleHandled = isStatic && !e.toppled && fallClassOf(e) === 'pole'
        && fitL <= D * 2.0 && dist <= hr * RIM_IN;
      if (poleHandled) {
        if (e.wobbling) resetWobble(e);
        e.wobbleT = 0;
        startSwallow(e, false, true);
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
        // 0.40 秒で捕捉開始)。縁接触だけの物は下の updateEdgeLean の
        // 傾き蓄積までで止まり、穴が覆いに行けば通常どおり落ちる
        if (dist <= trig && dist <= hr * RIM_IN) {
          // v6: 大物の同時開始を 0.15s ずらし、隣同士の同時傾倒による
          // めり込みを抑える (開始待ちの間はそのまま留まる)
          if (!((e.kind === 'house' || e.kind === 'building') && simTime - lastLargeSwallowT < 0.15)) {
            startSwallow(e, false, true); // v13: 帯1は縦落ちパス
            fell = true;
          }
        }
        // v15 (項目3): 帯1でも中心トリガー外の縁接触は無反応にしない
        if (!fell) updateEdgeLean(e, dt);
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
          if (coverageOf(e) >= COV_ENTER) {
            if (e.wobbling) resetWobble(e);
            // v15 (項目3): 縁接触で蓄積した傾きは、傾き状態へ引き継ぐ
            // (立ち姿勢を基準に、蓄積角ぶんの進行度から再開する)
            const banked = e.edgeLean || 0, snap = e.edgeSnap;
            startLean(e);
            if (banked > 0.001 && snap) {
              e.leanFromPos.copy(snap.pos); e.leanFromQuat.copy(snap.quat); e.leanFromY = snap.y;
              e.leanProg = Math.min(0.92, banked / (e.leanBalance || 0.5));
              e.leanProgBase = 0; e.leanAngleBase = 0;
              e.edgeLean = 0; e.edgeSnap = null;
            }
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
            e.height >= 0.9 && e.kind !== 'building' && e.height > tipExtW * 0.7;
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
        // v15 (項目3): 傾き状態にも揺れにもならなかった縁接触は、
        // 覆われ率に応じた傾き蓄積で「触れている」反応を見せる
        if (!leanStarted && !e.wobbling && e.state === 'idle') updateEdgeLean(e, dt);
      } else if (e.wobbling) resetWobble(e);
    }
    if (e.state !== 'swallowing') continue;
    if (e.vertical) { updateSwallowVertical(e, dt); continue; } // v13: 帯1の縦落ち
    e.t += dt;
    let dropFinished = false;
    if (e.t < e.hangDur) {
      // フェーズA 不安定化: 縁で引っかかって微振動しつつ、少しずつ傾き始める。
      // 穴は動き続けるので、角度が小さいこの間だけ倒れ方向・支点を現在の
      // 穴位置へ合わせ直す。穴が離れたら落下を取りやめる
      const u = e.t / e.hangDur;
      const away = Math.hypot(e.pos.x - holeState.pos.x, e.pos.z - holeState.pos.z);
      if (away > hr + e.len * 0.9 + 2.0) { cancelSwallow(e); continue; } // v5: 緩和 (同時落下を妨げない)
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
      if (e.type === 'obj' || e.type === 'inst') { // v13: リング帯へのめり込み解消
        const lift = hullLift(e, _pv, _q2, true);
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
      if (e.type === 'obj' || e.type === 'inst') { // v13: リング帯へのめり込み解消
        // 倒し込み中は支点近くの底角が帯へ潜る量が大きいため窓を広げる
        // (縁に乗り上げる形で解け、落下の進行は止めない)
        const lift = hullLift(e, _pv, _q2, true, 0.9);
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
        if (awayB2 > hr + e.len * 0.9 + 2.0 && !e.sinkCommit) { cancelSwallow(e); continue; } // v15.4: 沈降が確定した物は取りやめない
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
      if (e.type === 'obj' || e.type === 'inst') { // v13: リング帯へのめり込み解消
        const o = edibleTransform(e);
        const lift = hullLift(e, o.position, o.quaternion, true, 0.9);
        if (lift > 0.002) { _pv.copy(o.position); _pv.y += lift; applyEdiblePose(e, _pv, o.quaternion); }
      }
      applyRestLift(e, dt, true); // v15.2: 穴が戻っていれば静置リフトを解きながら沈める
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
      if (tt >= e.dropDur && !e.held) dropFinished = true; // v15.3: 完了は沈降時計で判定
    }
    if (dropFinished) finishSwallow(e);
  }
}

/* ---------- v11: リセット (単一初期化) と操作ボタン ---------- */
// くねくねの initGame と同じ考え方: 「最初からやり直し」を1つの初期化に
// 集約する。飲み込んだ物を全て復旧し、穴を初期スポーン・初期サイズへ戻す
// (Phase 3 のタイマー/スコアはまだ無いので対象は町の状態と穴のみ)
function clearFallFlags(e) {
  // v16 (監査 F-中8): 落下まわりのフラグを一括で初期状態へ戻す。
  // resetTown / respawn の各経路で掃除漏れがあった
  e.sinkCommit = false; e.sinkSounded = false;
  e.vertPhase = undefined; e.vertSink = 0; e.vertVel = 0; e.dropT = 0; e.dropSinkT = 0; e.tipSinkT = 0;
  e.phaseT = 0; e.unsupT = 0; e.rebasedAway = false; e.supPrev = true; e.restLift = 0;
  e.committed = false; e.held = false; e.holdT = 0;
}
function resetTown() {
  for (const e of edibles) {
    clearFallFlags(e);
    // v12: 倒れた物は立った姿勢へ戻す (倒れは対局内の出来事として扱い、
    // リセットでは町の初期状態に揃える)
    if (e.toppled || e.state === 'toppling') {
      if (e.standPos && e.standQuat) {
        if (e.type === 'obj') e.obj.visible = true;
        if (e.type === 'obj' || e.type === 'inst') applyDepthFade(e, 1);
        applyEdiblePose(e, e.standPos, e.standQuat);
        e.baseQuat.copy(e.standQuat);
      }
      e.toppled = false; e.toppleVert = 0; e.wobbleT = 0;
      e.t = 0; e.held = false; e.catchMode = false; e.dropStarted = false; e.extraTip = 0;
      if (e.fpStandW) { e.fpW = e.fpStandW; e.fpL = e.fpStandL; }
      e.basePts = null;
      e.state = 'idle';
      continue;
    }
    if (e.state === 'idle') {
      if (e.wobbling) resetWobble(e);
      if ((e.edgeLean || 0) > 0) clearEdgeLean(e, true); // v15 (項目3): 蓄積傾きも初期姿勢へ
      else if ((e.type === 'obj' || e.type === 'inst') && e.baseQuat) {
        // v16: 縁傾きが傾き状態へ引き継がれた (edgeLean は 0 に戻る) 後で
        // 落下が取りやめになると、姿勢だけに傾きが残る経路があった
        // (S16 で 0.04rad の残留を実測)。静止中の静止物は配置姿勢が正
        const o = edibleTransform(e);
        _probeQ.copy(o.quaternion).multiply(_qInv.copy(e.baseQuat).invert());
        if (2 * Math.acos(Math.min(1, Math.abs(_probeQ.w))) > 0.001) {
          applyEdiblePose(e, _pv.set(e.pos.x, o.position.y, e.pos.z), e.baseQuat);
        }
      }
      continue;
    }
    if (e.state === 'leaning') {
      // v14: 傾いたまま残った物も、リセットでは静止姿勢へ戻す
      if (e.type === 'obj') e.obj.visible = true;
      if (e.type === 'obj' || e.type === 'inst') applyDepthFade(e, 1);
      applyEdiblePose(e, _pv.set(e.pos.x, e.pos.y, e.pos.z), e.baseQuat);
      e.leanProg = 0; e.leanAngle = 0;
      e.state = 'idle';
      continue;
    }
    const wasGone = e.state === 'gone';
    e.t = 0; e.held = false; e.catchMode = false; e.dropStarted = false; e.extraTip = 0;
    if (e.type === 'car') {
      if (wasGone) respawnCar(e.car); // 補充経路が state も idle へ戻す
      else { // 落下中: 走行状態へ戻せば次フレームで進路上の位置へ復帰する
        e.car.dead = false; e.car.speed = 0; e.car.obj.visible = true;
        applyDepthFade(e, 1); e.state = 'idle';
      }
      continue;
    }
    if (e.type === 'walker') {
      if (wasGone) respawnWalker(e.walker);
      else { // 落下中: 歩道ループの更新が次フレームで位置・向きを戻す
        e.walker.swallowing = false;
        if (e.walker.action) e.walker.action.paused = false;
        e.state = 'idle';
      }
      continue;
    }
    if (e.type === 'animal') {
      if (wasGone) respawnAnimal(e.animal);
      else {
        e.animal.swallowing = false;
        e.animal.obj.quaternion.identity();
        e.animal.obj.scale.setScalar(e.animal.baseScale);
        e.animal.obj.position.y = 0;
        if (e.animal.walkAct) e.animal.walkAct.paused = false;
        setAnimalMode(e.animal, 'walk');
        e.state = 'idle';
      }
      continue;
    }
    // obj / inst: 開始時に保存した静止姿勢 (fromPos/fromQuat) へ戻す
    if (e.fromPos && e.fromQuat) {
      if (e.type === 'obj') e.obj.visible = true;
      applyDepthFade(e, 1); // v13: inst の instanceColor フェードも戻す
      // v16: 縁接触の傾きを蓄積したまま落下が始まった物は fromQuat に
      // その傾きが含まれている。リセットは町の初期状態へ揃えるため、
      // 蓄積傾きがある物は baseQuat (配置時の姿勢) で戻し、蓄積も消す
      const bankedLean = (e.edgeLean || 0) > 0.0005 && e.baseQuat;
      applyEdiblePose(e, e.fromPos, bankedLean ? e.baseQuat : e.fromQuat);
      if (bankedLean) { e.edgeLean = 0; e.edgeSnap = null; }
    }
    e.state = 'idle';
  }
  holeState.area = Math.PI * (HOLE_D0 / 2) * (HOLE_D0 / 2);
  holeState.eaten = 0;
  holeState.pos.set(80, 0, 16); // 初期スポーン (v7 の交差点)
  holeState.vel.set(0, 0, 0); holeState.speed = 0;
  holeState.displayD = HOLE_D0;
  applyHoleScale();
  sfxGrowthStage = 0;
  camDistSmooth = camDistFor(HOLE_D0);
  camSnapPending = true; // カメラはなめらかに追わず即座にスポーンへ
}
window.__resetTown = resetTown; // 検証用
window.__zoomDebug = () => ({ target: +zoomTarget.toFixed(2), smooth: +zoomSmooth.toFixed(3) });
window.__setZoom = (v) => { // 検証用: 倍率を即時設定
  zoomTarget = THREE.MathUtils.clamp(+v || 1, 0.05, ZOOM_MAX);
  zoomSmooth = zoomTarget;
  syncZoomButtons();
};
function syncZoomButtons() {
  const bi = document.getElementById('btn-zoom-in');
  const bo = document.getElementById('btn-zoom-out');
  if (bi) bi.style.opacity = zoomTarget >= ZOOM_MAX - 1e-6 ? '0.35' : '1';
  if (bo) bo.style.opacity = zoomTarget <= ZOOM_MIN + 1e-6 ? '0.35' : '1';
}
const VOL_SVG_ON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15 9.5a4 4 0 0 1 0 5"/><path d="M17.5 7a7.5 7.5 0 0 1 0 10"/></svg>';
const VOL_SVG_OFF = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M16 9.5l6 5M22 9.5l-6 5"/></svg>';
function syncVolumeButton() {
  const b = document.getElementById('btn-volume');
  if (!b) return;
  b.innerHTML = sfxMuted ? VOL_SVG_OFF : VOL_SVG_ON;
  b.style.opacity = sfxMuted ? '0.55' : '1';
}
window.__muteDebug = () => ({ muted: sfxMuted, gain: sfxMaster ? +sfxMaster.gain.value.toFixed(2) : null });
function bindControlButtons() {
  const bind = (id, fn) => {
    const el = document.getElementById(id);
    if (!el || el.__bound) return;
    el.__bound = true;
    el.addEventListener('pointerdown', e => {
      e.preventDefault(); e.stopPropagation();
      // v15 (項目5): 音量ボタンは capture 復旧からも共通の sfxUnlock からも
      // 外し、ボタン側ハンドラがハード初期化を一手に担う (二重発火防止)
      if (id !== 'btn-volume') sfxUnlock();
      fn();
    });
    el.addEventListener('touchstart', e => { e.preventDefault(); e.stopPropagation(); }, { passive: false });
    el.addEventListener('click', e => { e.preventDefault(); e.stopPropagation(); });
  };
  bind('btn-zoom-in', () => { zoomTarget = Math.min(ZOOM_MAX, +(zoomTarget + ZOOM_STEP).toFixed(2)); syncZoomButtons(); });
  bind('btn-zoom-out', () => { zoomTarget = Math.max(ZOOM_MIN, +(zoomTarget - ZOOM_STEP).toFixed(2)); syncZoomButtons(); });
  bind('btn-reset', () => resetTown());
  // v12: 音量オン/オフ (マスターゲインの切替。アイコンも状態に追随)
  // v15 (項目5): ON への切替は、復旧フラグの状態によらず無条件に
  // hardInitAudio() を実行する (設計書 6.2: 音量ボタンのタップこそ
  // User Activation が確実に通る瞬間。フラグ依存だった v14 実装では、
  // 1 段目のタッチでフラグを消費した後に Context が running へ
  // 戻らないと、ボタンを押しても resume() しか走らず直らなかった)。
  // 確認音は hardInitAudio の中から専用に鳴らす (設計書 6.1)。
  // OFF への切替は従来どおりゲイン 0 でよい
  bind('btn-volume', () => {
    sfxMuted = !sfxMuted;
    if (sfxMaster) sfxMaster.gain.value = sfxMuted ? 0 : 0.5;
    syncVolumeButton();
    if (!sfxMuted) hardInitAudio({ confirm: true });
  });
  // v12: メニューは今回ボタンだけ (中身は後段フェーズ)。押しても何も
  // 起きないが、ジョイスティックへは伝播しない (bind の共通処理)
  bind('btn-menu', () => { });
  syncZoomButtons();
  syncVolumeButton();
}
bindControlButtons();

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
  let lastPointerT = -1e9; // v16 (監査 C-中1): Pointer Events の最終発火時刻
  const R = 52; // この距離で最大倒し (mag=1)
  function start(id, x, y) {
    sfxUnlock(); // v9: AudioContext はユーザー操作を起点に開始/再開する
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
    pointerAlive = true; lastPointerT = performance.now();
    try { zone.setPointerCapture(e.pointerId); } catch (_) { /* 合成イベント等では失敗しうる */ }
    start(e.pointerId, e.clientX, e.clientY);
  });
  zone.addEventListener('pointermove', e => { lastPointerT = performance.now(); move(e.pointerId, e.clientX, e.clientY); });
  zone.addEventListener('pointerup', e => { lastPointerT = performance.now(); end(e.pointerId); });
  zone.addEventListener('pointercancel', e => { lastPointerT = performance.now(); end(e.pointerId); });
  // v16 (監査 C-中1): pointerAlive は一度立つと二度と下りず、Pointer
  // Events が途中から発火しなくなった環境で Touch フォールバックへ
  // 永遠に戻れなかった。Pointer の最終発火から 2.5 秒を超えたら
  // Touch 経路を再び有効にする (通常環境では Pointer が来続ける
  // ため二重処理にはならない)
  const pointerFresh = () => pointerAlive && performance.now() - lastPointerT < 2500;
  // フォールバック: Touch Events（Pointer Events が発火しない WebView 環境用）。
  // Pointer Events 対応ブラウザでは pointerdown が touchstart より先に発火する
  // ため、pointerAlive が立っていれば Touch 経路は無効化され二重処理にならない。
  zone.addEventListener('touchstart', e => {
    if (pointerFresh()) return;
    if (e.cancelable) e.preventDefault();
    const t = e.changedTouches[0];
    if (t) start('t' + t.identifier, t.clientX, t.clientY);
  }, { passive: false });
  zone.addEventListener('touchmove', e => {
    if (pointerFresh()) return;
    if (e.cancelable) e.preventDefault(); // スクロール/ズーム抑止
    for (const t of e.changedTouches) move('t' + t.identifier, t.clientX, t.clientY);
  }, { passive: false });
  const touchEnd = e => {
    if (pointerFresh()) return;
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
const _camDesired = new THREE.Vector3();
let frames = 0;
window.__perf = { calls: 0, tris: 0 };
window.__perfDebug = () => ({ ...window.__perf, cars: cars.length, walkers: walkers.length });

function tick() {
  requestAnimationFrame(tick);
  // v16 (監査 C-中2): 復帰直後の大きな frameDt は 0.1s で頭打ちにする。
  // 旧 1.0s では最大30サブステップが一括で進み、ヒッチと入力喪失が起きた
  const frameDt = AUTOTEST ? 1 / 30 : Math.min(clock.getDelta(), 0.1);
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
    // v6: 実機で「大きくなっても速度が足りない／もっさり」と再指摘。
    // カーブを 8.8×(1-0.22g) に再底上げ: 8.80 (D=1.6) / 8.29 (D=8) /
    // 7.90 (D=13) / 7.34 (D=20) / 6.86 m/s (D=26、初期の78%・従来比 +43%)。
    // あわせて加減速 blend を 5.5→7.5 / 停止 8→10 に上げ、スティックへの
    // 追従遅れ (もっさり感) を解消する。小さい穴の速度はマグニチュード比例で
    // 従来とほぼ同じ操作感を維持する。
    // v7 追加C: 最大サイズでもまだ遅いと再指摘 (マップが大きい) が、
    // バランス検討 (6人・180秒シミュレーション) では現行速度で建物消化率
    // 約89%、×1.2 以上では 98〜100% で「取り切れてしまう」側に倒れる。
    // 推奨の ×1.1 に着地: v6 カーブを一律 1.1 倍し、最大径時は
    // 6.86 → 7.55 m/s。9.68×(1-0.22g): 9.68 (D=1.6) / 9.12 (D=8) /
    // 8.68 (D=13) / 8.08 (D=20) / 7.55 m/s (D=26)。blend は v6 のまま
    // v16.1 (ユーザーFB 2026-12-24): 全体を控えめに底上げし、大型時の
    // 低下も緩める。10.3×(1-0.18g): 10.30 (D=1.6, +6%) / 9.87 (D=8) /
    // 9.39 (D=15) / 9.05 (D=20) / 8.45 m/s (D=29 最大, 旧最大比 +12%)。
    // v7 の検討 (現行速度で消化率約89%、×1.2 で取り切る側) に対し、
    // v16 で町が約344m四方・対象 5,216 件へ増えた分の余裕の範囲内
    const maxSpeed = 11.2 * (1 - 0.10 * growthSmooth);
    // v17 (FB項目6): 最大時 (D=34, g=1) で約 10.1m/s = 旧最大時
    // 8.45 の約1.2倍。序盤も 10.3 → 11.2 と控えめに底上げし、
    // 低下率を 0.18 → 0.10 に緩めて大型時のもっさり感を解く
    const tvx = x * mag * maxSpeed, tvz = y * mag * maxSpeed;
    const blend = 1 - Math.exp(-dt * (mag > 0.01 ? 7.5 : 10)); // 離したときは速めに止まる
    holeState.vel.x += (tvx - holeState.vel.x) * blend;
    holeState.vel.z += (tvz - holeState.vel.z) * blend;
    holeState.speed = Math.hypot(holeState.vel.x, holeState.vel.z);
    holeState.pos.x = THREE.MathUtils.clamp(holeState.pos.x + holeState.vel.x * dt, -WORLD.x, WORLD.x);
    holeState.pos.z = THREE.MathUtils.clamp(holeState.pos.z + holeState.vel.z * dt, -WORLD.z, WORLD.z);
    // 穴の高さは地面種別へ追従。v9: 上り (高い地面へ入る) は即座に合わせ、
    // 下りだけ速いイージングにする。従来の両方向イージング (8/s) では
    // 進入時に穴が台地の下へ潜るラグが残った (実測監査で再現)
    const targetGroundY = groundYAt(holeState.pos.x, holeState.pos.z);
    if (targetGroundY > holeGroundY) holeGroundY = targetGroundY;
    else holeGroundY += (targetGroundY - holeGroundY) * (1 - Math.exp(-18 * dt));
    holeGroup.position.set(holeState.pos.x, holeGroundY, holeState.pos.z);
    updateXray(dt); // v14 (項目7): 遮蔽時のみ X 線リングを表示
    HOLE_CUT.center.value.set(holeState.pos.x, holeState.pos.z); // 地面の開口を穴に追従
    HOLE_CUT.y.value = holeCutYAt(holeState.pos.x, holeState.pos.z, holeState.displayD / 2); // v9: 円内に掛かる最高地面まで切る
    // 影カメラは穴に追従（範囲 ±62m に絞った分、解像度が上がる）
    sun.position.set(holeState.pos.x - 34, 105, holeState.pos.z - 24);
    sun.target.position.set(holeState.pos.x, 0, holeState.pos.z);
    // v10: テクセルスナップ。追従する影カメラがサブテクセル単位で動くと
    // 影マップ全体が毎フレーム再標本化され、静止した建物の影まで明滅する
    // (実機動画の「建物がちらつく」の主因。ブラウザ実測: 半テクセル移動で
    // 全画素の 8〜20% が大きく変化し、スナップ後は輪郭の 2% 程度に低下)。
    // アンカー (穴位置) を光源空間のテクセル格子へ量子化し、影マップを
    // ワールドに対して静止させる
    {
      const ax = holeState.pos.x, az = holeState.pos.z;
      const lx = ax * _sunX.x + az * _sunX.z;
      const ly = ax * _sunY.x + az * _sunY.z;
      const qx = Math.round(lx / SUN_TEXEL) * SUN_TEXEL - lx;
      const qy = Math.round(ly / SUN_TEXEL) * SUN_TEXEL - ly;
      const cx = qx * _sunX.x + qy * _sunY.x;
      const cy = qx * _sunX.y + qy * _sunY.y;
      const cz = qx * _sunX.z + qy * _sunY.z;
      sun.position.x += cx; sun.position.y += cy; sun.position.z += cz;
      sun.target.position.x += cx; sun.target.position.y += cy; sun.target.position.z += cz;
    }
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
    // v11: 手動ズーム倍率も指数イージングで滑らかに追従 (くねくねと同じ時定数)
    zoomSmooth += (zoomTarget - zoomSmooth) * (1 - Math.exp(-3.2 * dt));
    const fov = 50 + 6 * growthSmooth;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const co = camOffset();
    camTarget.set(holeState.pos.x, 0, holeState.pos.z);
    const desired = _camDesired.set(camTarget.x, co.height, camTarget.z + co.back); // v16 (監査 P-低1): 毎フレームの新規 Vector3 をやめ使い回す
    if (camSnapPending) { camera.position.copy(desired); camSnapPending = false; }
    else camera.position.lerp(desired, 1 - Math.exp(-4 * dt));
    camera.lookAt(camTarget.x, 0.6, camTarget.z);
    if (TOPVIEW) { camera.position.set(0, 345, 0.01); camera.lookAt(0, 0, 0); }
  }
}

addEventListener('resize', () => {
  camera.aspect = innerWidth / innerHeight;
  camera.updateProjectionMatrix();
  renderer.setSize(innerWidth, innerHeight);
});

/* ---------- v16 (監査 D-中1): デバッグフックの本番整理 ----------
 * 検証用フック (window.__*) は ?autotest 時のみ残し、通常プレイでは
 * 末尾で取り除く。__swallowLog のような常時記録も本番では作らない */
if (!AUTOTEST) {
  // 残すもの: ローダーが見る __protoReady/__protoError、毎フレーム
  // 書き込む __perf、読込失敗の記録 __loadFailures (監査 L-中2)
  const KEEP = new Set(['__protoReady', '__protoError', '__perf', '__loadFailures']);
  for (const k of Object.keys(window)) {
    if (k.startsWith('__') && !KEEP.has(k)) {
      try { delete window[k]; } catch (_) { /* 消せないものは残す */ }
    }
  }
  window.__swallowLog = null;
}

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
    finishLoadProgress(); // v13: 実際に完了した時点でだけ 100% にする
    DOM.loading.style.opacity = '0';
    setTimeout(() => DOM.loading.remove(), 600);
    // ローダー経由の場合はスプラッシュを外す
    const splash = document.getElementById('gravity-loader-splash');
    if (splash) splash.remove();
    tick();
  } catch (err) {
    // v16 (監査 L-中3): 起動失敗時はローダーのスプラッシュが回り続けて
    // 「固まったまま」に見えた。スプラッシュを外し、エラー表示を出す
    // (ゲーム画面の「余計な文字を入れない」方針の対象はプレイ画面で、
    // 起動できない状態のエラー表示は別扱いとする)
    DOM.loading.remove();
    const splash2 = document.getElementById('gravity-loader-splash');
    if (splash2) splash2.remove();
    console.error(err);
    window.__protoError = String(err && err.stack || err);
    const errDiv = document.createElement('div');
    errDiv.style.cssText = 'position:fixed;inset:auto 12px 12px 12px;z-index:99;background:rgba(20,20,24,.92);color:#fff;font:13px/1.5 sans-serif;padding:10px 12px;border-radius:10px;white-space:pre-wrap;word-break:break-all;';
    errDiv.textContent = '読み込みに失敗しました。再読み込みしてください。' + String(err && err.message || err);
    document.body.appendChild(errDiv);
  }
})();
