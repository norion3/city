// ui.js — リセット処理と操作ボタン (音量/ズーム/リセット)
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { ZOOM_MAX, ZOOM_MIN, ZOOM_STEP, setCamSnapPending, setZoomSmooth, setZoomTarget, zoomSmooth, zoomTarget } from './config.js?v=17';
import { camDistFor, setCamDistSmooth } from './engine.js?v=17';
import { edibles } from './edibles.js?v=17';
import { respawnCar } from './traffic.js?v=17';
import { respawnWalker } from './walkers.js?v=17';
import { respawnAnimal, setAnimalMode } from './animals.js?v=17';
import { HOLE_D0, applyHoleScale, holeState } from './hole.js?v=17';
import { hardInitAudio, setSfxGrowthStage, setSfxMuted, sfxMaster, sfxMuted, sfxUnlock } from './audio.js?v=17';
import { _probeQ, _pv, _qInv, applyDepthFade, applyEdiblePose, clearEdgeLean, edibleTransform, resetWobble } from './fall.js?v=17';

export function clearFallFlags(e) {
  // v16 (監査 F-中8): 落下まわりのフラグを一括で初期状態へ戻す。
  // resetTown / respawn の各経路で掃除漏れがあった
  e.sinkCommit = false; e.sinkSounded = false;
  e.vertPhase = undefined; e.vertSink = 0; e.vertVel = 0; e.dropT = 0; e.dropSinkT = 0; e.tipSinkT = 0;
  e.phaseT = 0; e.unsupT = 0; e.rebasedAway = false; e.supPrev = true; e.restLift = 0;
  e.committed = false; e.held = false; e.holdT = 0;
}
export function resetTown() {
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
  setSfxGrowthStage(0);
  setCamDistSmooth(camDistFor(HOLE_D0));
  setCamSnapPending(true); // カメラはなめらかに追わず即座にスポーンへ
}
window.__resetTown = resetTown; // 検証用
window.__zoomDebug = () => ({ target: +zoomTarget.toFixed(2), smooth: +zoomSmooth.toFixed(3) });
window.__setZoom = (v) => { // 検証用: 倍率を即時設定
  setZoomTarget(THREE.MathUtils.clamp(+v || 1, 0.05, ZOOM_MAX));
  setZoomSmooth(zoomTarget);
  syncZoomButtons();
};
export function syncZoomButtons() {
  const bi = document.getElementById('btn-zoom-in');
  const bo = document.getElementById('btn-zoom-out');
  if (bi) bi.style.opacity = zoomTarget >= ZOOM_MAX - 1e-6 ? '0.35' : '1';
  if (bo) bo.style.opacity = zoomTarget <= ZOOM_MIN + 1e-6 ? '0.35' : '1';
}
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
  bind('btn-zoom-in', () => { setZoomTarget(Math.min(ZOOM_MAX, +(zoomTarget + ZOOM_STEP).toFixed(2))); syncZoomButtons(); });
  bind('btn-zoom-out', () => { setZoomTarget(Math.max(ZOOM_MIN, +(zoomTarget - ZOOM_STEP).toFixed(2))); syncZoomButtons(); });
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
  syncZoomButtons();
  syncVolumeButton();
}
bindControlButtons();

/* ---------- input: floating joystick + keyboard ---------- */
// 確定仕様: 画面のどこを触ってもそこが起点になるフローティングジョイスティック、
// 全方向アナログ（斜め含む・方向補正なし）、倒し量で速度が変わる。
