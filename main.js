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
//
// リファクタリング (v17.1): 機能ごとにモジュール分割した。main.js は
// 全モジュールの import とメインループ・起動シーケンスを担う。
import * as THREE from 'three';
import { AUTOTEST, GROWTH_PARAM, TOPVIEW, WORLD, camSnapPending, setCamSnapPending } from './config.js?v=58';
import { DOM } from './dom.js?v=58';
import { HOLE_CUT, SUN_TEXEL, _sunX, _sunY, camDistFor, camDistSmooth, camOffset, camPulse, camera, growthSmooth, growthT, renderer, scene, setCamDistSmooth, setCamPulse, setGrowthSmooth, setGrowthT, sun } from './engine.js?v=58';
import { finishLoadProgress } from './loader.js?v=58';
import { buildCity } from './town-build.js?v=58';
import { cars, setSimTime, simTime, updateTraffic } from './traffic.js?v=58';
import { buildWalkers, updateWalkers, walkers } from './walkers.js?v=58';
import { buildAnimals, updateAnimals } from './animals.js?v=58';
import { HOLE_D0, HOLE_DMAX, applyHoleScale, buildHole, groundYAt, holeCutYAt, holeDispPos, holeGroundY, holeGroup, holeState, setHoleGroundY, updateHoleDisp, updateXray } from './hole.js?v=58';
import { updateSwallow } from './fall.js?v=58';
import { inputVector } from './input.js?v=58';
import { isRoundOver, updateRoundTimer } from './ui.js?v=58';

const clock = new THREE.Clock();
const camTarget = new THREE.Vector3();
const _camDesired = new THREE.Vector3();
let frames = 0;
let lastGrowthStage = 0; // v18: 成長節目プルバックのステージ追跡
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
  setSimTime(simTime + dt);
  updateRoundTimer(dt); // v53: ラウンドタイマー (3分)。0:00 で roundOver
  let { x, y, mag } = inputVector();
  // v53: ラウンド終了後は穴の操作を受け付けない (土台段階の最小実装。
  // 入力をゼロとして扱い、穴は減速して止まる。落下の解決・交通・
  // 歩行者は従来どおり動き続ける。スコア/終了画面は後段フェーズ)
  if (isRoundOver()) { x = 0; y = 0; mag = 0; }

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
    const maxSpeed = 12.4 * (1 - 0.08 * growthSmooth);
    // v17 (FB項目6): 最大時 (D=34, g=1) で約 10.1m/s = 旧最大時
    // 8.45 の約1.2倍。序盤も 10.3 → 11.2 と控えめに底上げし、
    // 低下率を 0.18 → 0.10 に緩めて大型時のもっさり感を解く
    // v26 (ユーザーFB 2026-12-28): 大きい穴の移動をもう少し速く
    // する。12.4×(1-0.08g): 12.4 (D=1.6, 旧比 +11%) / 11.4 m/s
    // (D=34 最大, 旧比 +13%)。町 (約344m) の横断は約34秒 → 約30秒。
    // v26 で成長も遅くした (EAT_C 0.30) ため総消化量はむしろ減る
    // 方向で、v7 の「速くしすぎると取り切る」側へは倒れない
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
    if (targetGroundY > holeGroundY) setHoleGroundY(targetGroundY);
    else setHoleGroundY(holeGroundY + (targetGroundY - holeGroundY) * (1 - Math.exp(-18 * dt)));
    // v34 項目4: 描画位置は平滑化した表示位置 (holeDispPos) に統一する。
    // 判定・物理は論理位置 holeState.pos のまま (hole.js の注記参照)
    updateHoleDisp(dt);
    holeGroup.position.set(holeDispPos.x, holeGroundY, holeDispPos.z);
    updateXray(dt); // v14 (項目7): 遮蔽時のみ X 線リングを表示
    HOLE_CUT.center.value.set(holeDispPos.x, holeDispPos.z); // 地面の開口を表示位置に追従
    HOLE_CUT.y.value = holeCutYAt(holeDispPos.x, holeDispPos.z, holeState.displayD / 2); // v9: 円内に掛かる最高地面まで切る
    // 影カメラは穴に追従（範囲 ±62m に絞った分、解像度が上がる）
    sun.position.set(holeState.pos.x - 46, 92, holeState.pos.z - 32); // v18: 影を長めに (engine.js の初期値と一致)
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
    setGrowthT(THREE.MathUtils.clamp((holeState.displayD - HOLE_D0) / (HOLE_DMAX - HOLE_D0), 0, 1));
    setGrowthSmooth(growthSmooth + (growthT - growthSmooth) * (1 - Math.exp(-3 * dt)));
    setCamDistSmooth(camDistSmooth + (camDistFor(holeState.displayD) - camDistSmooth) * (1 - Math.exp(-2.2 * dt)));
    // v18: 成長の節目 (直径 2m 刻みのステージ上昇) で短いプルバック
    // 演出を入れる (文字なし)。ステージが上がった瞬間に camPulse を
    // 立て、約0.9秒で減衰させる。リセット等で下がった場合は追随のみ
    {
      const stage = Math.floor(holeState.displayD / 2);
      if (stage > lastGrowthStage) setCamPulse(1);
      lastGrowthStage = stage;
      if (camPulse > 0) setCamPulse(Math.max(0, camPulse - dt / 0.9));
    }
    const fov = 50 + 6 * growthSmooth;
    if (Math.abs(camera.fov - fov) > 0.01) { camera.fov = fov; camera.updateProjectionMatrix(); }
    const co = camOffset();
    camTarget.set(holeState.pos.x, 0, holeState.pos.z);
    const desired = _camDesired.set(camTarget.x, co.height, camTarget.z + co.back); // v16 (監査 P-低1): 毎フレームの新規 Vector3 をやめ使い回す
    if (camSnapPending) { camera.position.copy(desired); setCamSnapPending(false); }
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
    setGrowthT(THREE.MathUtils.clamp((holeState.diameter - HOLE_D0) / (HOLE_DMAX - HOLE_D0), 0, 1)); setGrowthSmooth(growthT);
    setCamDistSmooth(camDistFor(holeState.diameter));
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
