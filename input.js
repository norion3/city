// input.js — フローティングジョイスティックとキー入力
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import { sfxUnlock } from './audio.js?v=19';

export const joy = { x: 0, y: 0, mag: 0 };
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
export const keys = {};
addEventListener('keydown', e => { keys[e.code] = true; });
addEventListener('keyup', e => { keys[e.code] = false; });

export function inputVector() {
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
