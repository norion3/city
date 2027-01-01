// ui.js — リセット処理と操作ボタン (音量/リセット/メニュー)
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。
// v18: ユーザーズーム廃止 (ボタン・状態・フックを削除)

import * as THREE from 'three';
import { setCamSnapPending } from './config.js?v=58';
import { camDistFor, setCamDistSmooth } from './engine.js?v=58';
import { clearFallFlags, edibles } from './edibles.js?v=58';
export { clearFallFlags }; // v27: 定義は edibles.js へ移設 (循環 import の評価順対策)。walkers/animals の既存 import 互換のため再 export する
import { respawnCar } from './traffic.js?v=58';
import { respawnWalker } from './walkers.js?v=58';
import { respawnAnimal } from './animals.js?v=58'; // v27: setAnimalMode は B-4 の respawnAnimal 一本化で未使用になったため外した
import { HOLE_D0, applyHoleScale, holeState, pickStartPoint } from './hole.js?v=58';
import { hardInitAudio, setSfxGrowthStage, setSfxMuted, sfxMaster, sfxMuted, sfxUnlock } from './audio.js?v=58';
import { _probeQ, _pv, _qInv, applyDepthFade, applyEdiblePose, clearEdgeLean, edibleTransform, resetWobble } from './fall.js?v=58';

export function resetTown() {
  for (const e of edibles) {
    clearFallFlags(e);
    // v12: 倒れた物は立った姿勢へ戻す (倒れは対局内の出来事として扱い、
    // リセットでは町の初期状態に揃える)
    if (e.toppled || e.state === 'toppling') {
      // v39 (性能監査 項目7): 復帰先は standPos でなく配置時の恒久
      // 記録 (homePos/homeQuat) を正とする。standPos は直近の倒壊
      // 開始位置で、中断→静止を経た建物ではずれた位置になっている
      // ことがある。home が無い物 (移動体等) は従来どおり standPos
      const rp = e.homePos || e.standPos, rq = e.homeQuat || e.standQuat;
      if (rp && rq) {
        if (e.type === 'obj') e.obj.visible = true;
        if (e.type === 'obj' || e.type === 'inst') { applyDepthFade(e, 1); }
        applyEdiblePose(e, _pv.copy(rp), rq);
        e.baseQuat.copy(rq);
        // v27 (B-1): applyEdiblePose は e.pos を inst のときだけ同期
        // するため、obj は見た目が立位へ戻っても判定中心 (e.pos) が
        // 倒れた先のまま残っていた (judgePos・覆われ率・回避押し出し
        // がずれた位置で働き続ける)。立位位置へ明示的に戻す
        e.pos.copy(rp);
      }
      e.toppled = false; e.toppleVert = 0; e.wobbleT = 0;
      e.t = 0; e.held = false; e.catchMode = false; e.dropStarted = false; e.extraTip = 0;
      if (e.fpStandW) { e.fpW = e.fpStandW; e.fpL = e.fpStandL; }
      e.basePts = null;
      e.hullPts = null; e.hullRest = null; // v27 (B-6): 倒れた姿勢で測った接地基準 (hullRest) も破棄する (freezeAsRest の3点 null 化と揃える)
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
      // v39 (性能監査 項目7): 落下中断→静止 (freezeAsRest) を経た物は
      // e.pos と baseQuat 自体が静止位置へ書き換わっているため、上の
      // baseQuat 基準のチェックでは配置へ戻らない。恒久記録 (home)
      // とのずれが残っていれば、配置位置・配置姿勢へ復帰させ、
      // baseQuat も配置姿勢へ戻す (対局中の freezeAsRest の仕様は不変。
      // 直すのはリセットの復帰先だけ)
      if ((e.type === 'obj' || e.type === 'inst') && e.homePos) {
        const o = edibleTransform(e);
        const dp = Math.hypot(o.position.x - e.homePos.x, o.position.z - e.homePos.z);
        let dq = 0;
        if (e.homeQuat) {
          _probeQ.copy(o.quaternion).multiply(_qInv.copy(e.homeQuat).invert());
          dq = 2 * Math.acos(Math.min(1, Math.abs(_probeQ.w)));
        }
        if (dp > 0.01 || dq > 0.001) {
          if (e.type === 'obj') e.obj.visible = true;
          applyDepthFade(e, 1);
          applyEdiblePose(e, _pv.copy(e.homePos), e.homeQuat || e.baseQuat);
          e.pos.copy(e.homePos);
          if (e.homeQuat && e.baseQuat) e.baseQuat.copy(e.homeQuat);
          e.edgeLean = 0; e.edgeSnap = null;
        }
      }
      continue;
    }
    if (e.state === 'leaning') {
      // v14: 傾いたまま残った物も、リセットでは静止姿勢へ戻す
      if (e.type === 'obj') e.obj.visible = true;
      if (e.type === 'obj' || e.type === 'inst') { applyDepthFade(e, 1); }
      // v39 (性能監査 項目7): 復帰先は現在位置でなく配置時の恒久記録
      // (home) を正とする (leaning に入る前の落下で fromPos が上書き
      // されていても、配置位置は home に残っている)。対象は静止物
      // (obj/inst) のみ。移動体は従来経路のまま
      if ((e.type === 'obj' || e.type === 'inst') && e.homePos) {
        applyEdiblePose(e, _pv.copy(e.homePos), e.homeQuat || e.baseQuat);
        e.pos.copy(e.homePos);
        if (e.homeQuat && e.baseQuat) e.baseQuat.copy(e.homeQuat);
      } else {
        applyEdiblePose(e, _pv.set(e.pos.x, e.pos.y, e.pos.z), e.baseQuat);
      }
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
        e.car.obj.quaternion.identity(); // v27 (B-2): 落下中の傾き (carTip は最大約90°) を戻す (respawnCar と揃える。走行更新は rotation.y しか書かないため、戻さないと傾いたまま走り続けた)
        applyDepthFade(e, 1); e.state = 'idle';
      }
      continue;
    }
    if (e.type === 'walker') {
      if (wasGone) respawnWalker(e.walker);
      else { // 落下中: 歩道ループの更新が次フレームで位置・向きを戻す
        e.walker.swallowing = false;
        if (e.walker.action) e.walker.action.paused = false;
        e.walker.obj.quaternion.identity(); // v27 (B-3): 落下中の傾きを戻す (歩行更新は rotation.y しか書かないため、戻さないと傾いたまま歩き続けた。向きは次フレームに w.angle から復帰する)
        applyDepthFade(e, 1); // v27 (B-3): 深度フェードも戻す (car/obj 分岐と揃える)
        e.state = 'idle';
      }
      continue;
    }
    if (e.type === 'animal') {
      if (wasGone) respawnAnimal(e.animal);
      else {
        // v27 (B-4): 落下中の個体も respawnAnimal で戻す。従来の個別
        // 復帰は深度フェードを戻さず (暗いまま残る)、位置も落下地点
        // のまま y=0 固定で、エリア外から徘徊を再開していた。
        // respawnAnimal はエリア内への置き直し (groundYAt 準拠)・
        // 姿勢/スケール復帰・フラグ掃除まで揃っている
        respawnAnimal(e.animal);
        applyDepthFade(e, 1); // v27 (B-4): 深度フェードも戻す
      }
      continue;
    }
    // obj / inst: 配置時の恒久記録 (homePos/homeQuat) へ戻す
    // v39 (性能監査 項目7): 従来の復帰先 fromPos は「直近の落下開始
    // 位置」で、中断→静止 (freezeAsRest) を一度でも経た建物は次の
    // 落下開始で fromPos がずれた位置に上書きされ、リセットしても
    // 配置へ戻れなかった (監査で実測 5/780 棟、最大 11.7m)。home が
    // 無い物は従来の fromPos 経路へフォールバックする
    const rp = e.homePos || e.fromPos;
    // v16: 縁接触の傾きを蓄積したまま落下が始まった物は fromQuat に
    // その傾きが含まれている。リセットは町の初期状態へ揃えるため、
    // 蓄積傾きがある物は baseQuat (配置時の姿勢) で戻し、蓄積も消す。
    // homeQuat は配置姿勢そのものなので、あれば常にそちらが正
    const bankedLean = (e.edgeLean || 0) > 0.0005 && e.baseQuat;
    const rq = e.homeQuat || (bankedLean ? e.baseQuat : e.fromQuat);
    if (rp && rq) {
      if (e.type === 'obj') e.obj.visible = true;
      applyDepthFade(e, 1); // v13: inst の instanceColor フェードも戻す
      applyEdiblePose(e, _pv.copy(rp), rq);
      if (bankedLean) { e.edgeLean = 0; e.edgeSnap = null; }
      if (e.homeQuat && e.baseQuat) e.baseQuat.copy(e.homeQuat);
      // v32 項目5: applyEdiblePose は e.pos を inst のときだけ同期
      // するため、obj の建物は落下中のスライド書き戻し (v29) で
      // ずれた判定中心がリセット後も残っていた (実測: indO を縁
      // 寄せで飲んだ後に +2.50m。見た目は立位へ戻るのに判定中心
      // だけ滑った先にあり、次の落下のゲート・覆われ率がずれた
      // 位置で働く)。v27 (B-1) の倒壊分岐と同じ明示復帰を入れる
      e.pos.copy(rp);
    }
    e.state = 'idle';
  }
  holeState.area = Math.PI * (HOLE_D0 / 2) * (HOLE_D0 / 2);
  holeState.eaten = 0;
  const sp = pickStartPoint(); // v56: リスタートごとに6か所からランダムに選び直す
  holeState.pos.set(sp.x, 0, sp.z);
  holeState.vel.set(0, 0, 0); holeState.speed = 0;
  holeState.displayD = HOLE_D0;
  applyHoleScale();
  setSfxGrowthStage(0);
  resetRoundTimer(); // v53: リスタートでタイマーも制限時間へ戻す (v56: 4:00)
  setCamDistSmooth(camDistFor(HOLE_D0));
  setCamSnapPending(true); // カメラはなめらかに追わず即座にスポーンへ
}
window.__resetTown = resetTown; // 検証用

/* ---------- v53: ラウンドタイマー (フェーズ3 土台) ----------
 * v51 の試作 (4分タイマー) を部品として取り込み、最終形の決定
 * (2027-01-01: 1回の試合は3分。単独プレイも AI 5人との取り合いに
 * なる前提で、成長の弧が3分に収まる形が最適) に合わせて 3分にした。
 * v56: その後ユーザー指示 (2027-01-01) で制限時間は 4分に変更。
 * 最小実装: 4:00 からカウントダウンし、上部中央に表示 (dom.js の
 * #round-timer)。0:00 でラウンド終了とし、穴の操作だけを受け付け
 * なくする (main.js の入力ゲート)。スコア・終了画面・送信は作らない
 * (後段フェーズ)。時計はシミュレーション時間で進める (stepFrame
 * から updateRoundTimer を呼ぶ) ため、タブが止まれば時計も止まる
 * (実時間の壁時計ではない) */
export const ROUND_TIME = 240; // 4分 (v56: ユーザー指示 2027-01-01 で 3分→4分)
let roundTimeLeft = ROUND_TIME;
let roundOver = false;
let lastShownSec = -1;
export function isRoundOver() { return roundOver; }
function renderRoundTimer() {
  const el = document.getElementById('round-timer-text');
  if (!el) return;
  const s = Math.max(0, Math.ceil(roundTimeLeft));
  if (s === lastShownSec) return; // 秒が変わったときだけ書き換える
  lastShownSec = s;
  el.textContent = Math.floor(s / 60) + ':' + String(s % 60).padStart(2, '0');
}
export function updateRoundTimer(dt) {
  if (roundOver) return;
  roundTimeLeft -= dt;
  if (roundTimeLeft <= 0) { roundTimeLeft = 0; roundOver = true; }
  renderRoundTimer();
}
export function resetRoundTimer() {
  roundTimeLeft = ROUND_TIME;
  roundOver = false;
  lastShownSec = -1;
  renderRoundTimer();
}
window.__roundTimerDebug = () => ({ left: +roundTimeLeft.toFixed(2), over: roundOver });
window.__setRoundTimeLeft = (s) => { // 検証用: 残り時間の直接設定
  roundTimeLeft = THREE.MathUtils.clamp(+s || 0, 0, ROUND_TIME);
  roundOver = roundTimeLeft <= 0;
  lastShownSec = -1;
  renderRoundTimer();
};
// v18: ユーザーズーム廃止に伴い、ズーム用フック (__zoomDebug/__setZoom)
// とボタン同期 (syncZoomButtons) は削除した
export const VOL_SVG_ON = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M15 9.5a4 4 0 0 1 0 5"/><path d="M17.5 7a7.5 7.5 0 0 1 0 10"/></svg>';
export const VOL_SVG_OFF = '<svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><path d="M11 5 6.5 9H3v6h3.5L11 19z"/><path d="M16 9.5l6 5M22 9.5l-6 5"/></svg>';
export function syncVolumeButton() {
  const b = document.getElementById('btn-volume');
  if (!b) return;
  b.innerHTML = sfxMuted ? VOL_SVG_OFF : VOL_SVG_ON;
  b.style.opacity = sfxMuted ? '0.55' : '1';
}
window.__muteDebug = () => ({ muted: sfxMuted, gain: sfxMaster ? +sfxMaster.gain.value.toFixed(2) : null });
export function bindControlButtons() {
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
    setSfxMuted(!sfxMuted);
    if (sfxMaster) sfxMaster.gain.value = sfxMuted ? 0 : 0.5;
    syncVolumeButton();
    if (!sfxMuted) hardInitAudio({ confirm: true });
  });
  // v12: メニューは今回ボタンだけ (中身は後段フェーズ)。押しても何も
  // 起きないが、ジョイスティックへは伝播しない (bind の共通処理)
  bind('btn-menu', () => { });
  syncVolumeButton();
}
bindControlButtons();

/* ---------- input: floating joystick + keyboard ---------- */
// 確定仕様: 画面のどこを触ってもそこが起点になるフローティングジョイスティック、
// 全方向アナログ（斜め含む・方向補正なし）、倒し量で速度が変わる。
