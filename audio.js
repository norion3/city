// audio.js — 音響エンジン (生成/復旧/吸い込み音)
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。

import * as THREE from 'three';
import { M } from './loader.js?v=57';
import { holeState } from './hole.js?v=57';
import { fallClassOf, fallTotalOf } from './fall.js?v=57';

export let AC = null, sfxMaster = null, sfxNoiseBuf = null;
export let sfxMuted = false; // v12: 音量ボタンで切り替えるミュート状態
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
export let needsAudioRecovery = false, sfxHardInits = 0, sfxGraceUntil = 0, sfxHardInitBusy = false;
export let pendingTouchendUnlock = false; // v15 (項目5): 2 段目アンロック待ち
export function sfxBuildContext() {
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
export async function hardInitAudio(opts = {}) {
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
    loadVoiceSamples(); // v25: 実音声サンプルの読み込みを開始 (非同期)
    sfxHardInits++;
    needsAudioRecovery = false;
    // v15.1 (項目2): 間引きタイムスタンプをリセットする (時計基準は
    // performance.now() に移したが、作り直しのたびに初期化しておく)
    sfxLastDropT = -1e9; sfxLastToppleT = -1e9; sfxLastBlipT = -1e9;
    sfxActiveRumbles = 0; // v18: 旧 Context のランブルは消滅しているため数え直す
    // v39 (性能監査 項目6): リセット対象を揃える。声の同時発音
    // カウンタと吸い込み音の減衰カウンタも旧 Context と共に消えて
    // いるため数え直す (従来はどちらも戻しておらず、旧 Context 側で
    // 予約された setTimeout の減算だけが後から届いて自己回復する
    // 任せだった。声カウンタが上限に張り付いたままだと、再初期化
    // 直後の声が「間引かれた扱い」で止まる経路があった)
    sfxVoiceActive = 0; sfxVoiceLastT = -1e9; sfxActiveDrops = 0;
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
export let sfxConfirmPlayed = 0;
export function sfxUnlock() {
  try {
    if (needsAudioRecovery) { hardInitAudio(); return; }
    if (AC) { if (AC.state !== 'running') AC.resume(); return; }
    if (!sfxBuildContext()) return;
    if (AC.state !== 'running') AC.resume();
    loadVoiceSamples(); // v25: 実音声サンプルの読み込みを開始 (非同期)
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
  for (const k of ['bicycle', 'moped', 'townhouse', 'hN', 'treeS', 'treeL', 'streetTree']) { // v25: 樹木3種の minFilter 確認用に追加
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
  layers: { metal: sfxMetalPlayed, voice: sfxVoicePlayed, rumble: sfxRumblePlayed, rumblesActive: sfxActiveRumbles }, // v18: 素材別レイヤーの発音数
  bldTier: sfxBldLastTier, // v30: 直近の建物音のサイズ段階と実効パラメータ
  samples: { loaded: Object.keys(voiceBuffers).length, played: sfxSamplePlayed, lastName: sfxSampleLastName, suppressed: sfxVoiceSuppressed, activeVoices: sfxVoiceActive }, // v25: 実音声サンプル / v29: 間引きの実施数と同時発音数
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
export const SUCK_PARAM = {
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
export const sfxNow = () => performance.now() / 1000;
export let sfxLastDropT = -1e9, sfxActiveDrops = 0;
export let sfxSuckPlayed = 0, sfxSuckLastKind = null, sfxSuckLastDur = 0, sfxSuckLastAtt = 1;
export function sfxPlaySuck(P, dur, att = 1) {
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
/* ---------- v18 (項目4): 音の素材別レイヤー ----------
 * 本家 (動画3本の音響分析) では素材ごとに音が分かれている: 街の
 * 金属小物には約5.9kHz の短いバーストが重なり、人の落下には不規則に
 * 動く声 (基本周波数 700〜1,190Hz・約0.25秒) が付き、建物は衝撃の
 * 瞬間だけでなく傾いて沈む間ずっと低域のランブルが持続する。
 * city は従来、全ての物に同じ吸い込み音をピッチ違いで当てていた。
 * v18 では吸い込み音 (sfxPlaySuck) を土台に残し、素材別の3層を
 * 同じ発音トリガー (sfxDrop = 確定した落下に1回) へ重ねる */
export let sfxMetalPlayed = 0, sfxVoicePlayed = 0, sfxRumblePlayed = 0, sfxActiveRumbles = 0;
export const METAL_KEYS = new Set(['lightSq', 'lightCv', 'traffic', 'pole', 'pLamp', 'stopSign', 'warnSign', 'totem', 'notice']); // v33 項目4: aoPsign はシリーズ全削除に伴い除去
export function sfxIsMetal(e) {
  return METAL_KEYS.has(e.key) || fallClassOf(e) === 'pole';
}
// 金属層: 約5.9kHz の狭帯域ノイズバーストを 3〜5 回、短く重ねる
export function sfxMetalBurst(att = 1) {
  if (!AC || !sfxNoiseBuf) return;
  const t0 = AC.currentTime;
  const src = AC.createBufferSource(); src.buffer = sfxNoiseBuf; src.loop = true;
  const bp = AC.createBiquadFilter(); bp.type = 'bandpass';
  bp.frequency.value = 5900; bp.Q.value = 9;
  const g = AC.createGain(); g.gain.value = 0;
  const n = 3 + Math.floor(Math.random() * 3);
  let t = t0 + 0.02;
  for (let i = 0; i < n; i++) {
    const peak = 0.11 * att * (0.7 + Math.random() * 0.5);
    g.gain.setValueAtTime(0, t);
    g.gain.linearRampToValueAtTime(peak, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    t += 0.05 + Math.random() * 0.045;
  }
  src.connect(bp); bp.connect(g); g.connect(sfxMaster);
  src.start(t0, Math.random() * 0.4); src.stop(t + 0.1);
  sfxMetalPlayed++;
}
// 人の声: 基本周波数が不規則に上下する短い声 (倍音つき)。悲鳴という
// より「わっ」という短い発声に寄せ、音量は控えめにする
export function sfxVoice(att = 1) {
  if (!AC) return;
  // v29: 実音声と同じ最小間隔で間引く (サンプル未デコード時の
  // フォールバックが、連続落下で重なって鳴り続けないように)。
  // 判定は performance 基準 (sfxPlaySample と同じ)
  if (performance.now() / 1000 - sfxVoiceLastT < VOICE_MIN_INTERVAL) return;
  sfxVoiceLastT = performance.now() / 1000;
  const t0 = AC.currentTime;
  const det = 0.92 + Math.random() * 0.16;
  const f0 = 820 * det;
  const mk = (type, mult, volScale) => {
    const o = AC.createOscillator(); o.type = type;
    o.frequency.setValueAtTime(f0 * mult, t0);
    o.frequency.linearRampToValueAtTime(f0 * 1.42 * mult, t0 + 0.06);
    o.frequency.linearRampToValueAtTime(f0 * 0.86 * mult, t0 + 0.15);
    o.frequency.linearRampToValueAtTime(f0 * 1.18 * mult, t0 + 0.21);
    o.frequency.exponentialRampToValueAtTime(f0 * 0.74 * mult, t0 + 0.28);
    const g = AC.createGain();
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(0.15 * att * volScale, t0 + 0.03);
    g.gain.setValueAtTime(0.15 * att * volScale * 0.8, t0 + 0.16);
    g.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.30);
    o.connect(g); g.connect(sfxMaster);
    o.start(t0); o.stop(t0 + 0.32);
  };
  mk('sawtooth', 1, 0.55);   // 声の芯 (フォルマントなしの素朴な倍音列)
  mk('triangle', 2, 0.30);   // 1オクターブ上の薄い層
  sfxVoicePlayed++;
}
/* ---------- v25: 実音声サンプル (人の声・動物の鳴き声) ----------
 * ユーザーFB (2026-12-28): 人の落下音は合成音でなく実音声にする。
 * 男声と女声を分け、怖い悲鳴でなく「驚いている悲鳴」寄りにする。
 * 動物も種類ごとに実録の鳴き声にする。素材は全てパブリックドメイン
 * / CC0 (クレジット不要) のみ。クリップは既存アセットと同じ
 * Base64 方式 (assets/audio/<名前>.ogg.b64) で格納し、初回の音声
 * 初期化後に非同期で読み込んでデコードする。デコードが間に合わない
 * 落下では従来の合成音 (sfxVoice) へフォールバックし、無音の落下は
 * 作らない。発音の規則は従来どおり「落下確定時に1回だけ」。
 * 女声プールの選定 (ユーザーの調整指示): 恐怖・絶望・ホラー系の
 * 長い悲鳴 (voice-f-fear-pt / voice-f-no-pt / voice-f-scream-b と、
 * 持続型の悲鳴 voice-f-scream-c/e/f) は外し、驚き寄りの短い悲鳴・
 * 助け叫び・短い驚き声だけを残した
 * v28 (ユーザー指示 2026-12-28「長すぎる声は不要」): 人の声は
 * 2 秒を超えるクリップをプールから外した。外したのは男声
 * voice-m-help (2.2s) / voice-m-fall-a (2.8s) / voice-m-fall-b
 * (3.0s)、女声 voice-f-scream-d (2.2s) / voice-f-help-pt (2.5s)。
 * ファイル自体はリポジトリに残し、読み込み対象から外すだけ。
 * 動物の声は変更しない */
export const VOICE_FILES = {
  male: ['voice-m-scream-a', 'voice-m-scream-b'],
  female: ['voice-f-scream-a', 'voice-f-shout-a', 'voice-f-shout-b'],
  animal: ['dog-a', 'dog-b', 'cat', 'duck', 'goose', 'pigeon', 'chick', 'squirrel'],
};
export const voiceBuffers = {}; // 名前 -> AudioBuffer (デコード済み)
let voiceLoadStarted = false;
export async function loadVoiceSamples() {
  if (voiceLoadStarted || !AC) return;
  voiceLoadStarted = true;
  const names = [...VOICE_FILES.male, ...VOICE_FILES.female, ...VOICE_FILES.animal];
  await Promise.all(names.map(async (name) => {
    try {
      const res = await fetch(`assets/audio/${name}.ogg.b64`);
      if (!res.ok) return;
      const b64 = (await res.text()).trim();
      // loader.js の loadGltf と同じチャンク方式で Base64 を復元する
      const bytes = new Uint8Array(Math.floor(b64.length * 3 / 4));
      let off = 0;
      const CH = 1 << 20;
      for (let i = 0; i < b64.length; i += CH) {
        const bin = atob(b64.slice(i, i + CH));
        bytes.set(Uint8Array.from(bin, c => c.charCodeAt(0)), off);
        off += bin.length;
      }
      if (AC) voiceBuffers[name] = await AC.decodeAudioData(bytes.buffer.slice(0, off));
    } catch (_) { /* 取れなかった声は合成音フォールバックに任せる */ }
  }));
}
export let sfxSamplePlayed = 0, sfxSampleLastName = null;
/* ---------- v29: 声の均し・短縮・間引き (ユーザーFB 2026-12-28) ----------
 * 「人間や動物で音が大きすぎる声がある、ゲームの邪魔」「長い間
 * 声が出続けるのも煩い」への対策。実測 (デコード済みバッファの
 * RMS/ピーク/実質区間) では、男声の悲鳴2点の RMS が 0.51/0.45 で
 * 女声 (0.12〜0.14) の約3.5〜4倍あり、ピーク正規化のまま一律の
 * ゲインで鳴らしていたため男声だけが突出していた。動物では
 * ハト (RMS 0.27) が突出し、犬・カモ等は鳴きの実質が 0.2〜0.7 秒
 * しかないのに 1.2〜1.8 秒のクリップ全長を鳴らしていた。
 * 対策は3点:
 *   (1) 均し: クリップごとのゲイン係数 VOICE_NORM で RMS を
 *       人声 0.13 / 動物 0.12 へ揃える (係数は実測 RMS から算出、
 *       0.25〜1.30 にクランプ)。基礎音量も人声 0.17→0.13、
 *       動物 0.14→0.11 へ下げ、吸い込み音より前に出ない水準にする
 *   (2) 短縮: 再生は VOICE_TRIM の区間 (鳴きの実質部分。開始は
 *       エネルギー立ち上がり位置、長さは人声最大 0.9 秒 / 動物
 *       最大 0.8 秒) だけにし、末尾 0.18 秒でフェードアウトする
 *   (3) 間引き: 実音声の同時発音は最大 2 件、開始の最小間隔は
 *       0.30 秒。間引いた場合は「鳴らした扱い」(true) を返し、
 *       合成音フォールバックが重なって鳴り続ける事態を防ぐ。
 *       合成音フォールバック (sfxVoice) にも同じ最小間隔を適用 */
export const VOICE_NORM = {
  'voice-m-scream-a': 0.26, 'voice-m-scream-b': 0.29, // RMS 0.508 / 0.445
  'voice-f-scream-a': 0.90, 'voice-f-shout-a': 1.06, 'voice-f-shout-b': 1.13, // RMS 0.144 / 0.123 / 0.115
  'dog-a': 0.78, 'dog-b': 0.99, 'cat': 0.67, 'duck': 1.30, // RMS 0.154 / 0.121 / 0.180 / 0.073
  'goose': 0.97, 'pigeon': 0.45, 'chick': 0.74, 'squirrel': 1.24, // RMS 0.124 / 0.267 / 0.161 / 0.097
};
export const VOICE_TRIM = { // { off: 開始位置 (秒), dur: 再生長 (秒, バッファ基準) }
  'voice-m-scream-a': { off: 0.03, dur: 0.90 }, 'voice-m-scream-b': { off: 0.03, dur: 0.90 },
  'voice-f-scream-a': { off: 0.50, dur: 0.60 }, 'voice-f-shout-a': { off: 0.01, dur: 0.45 },
  'voice-f-shout-b': { off: 0.01, dur: 0.50 },
  'dog-a': { off: 0.05, dur: 0.35 }, 'dog-b': { off: 0.25, dur: 0.55 },
  'cat': { off: 0.00, dur: 0.80 }, 'duck': { off: 0.01, dur: 0.30 },
  'goose': { off: 0.45, dur: 0.85 }, 'pigeon': { off: 0.00, dur: 0.80 },
  'chick': { off: 0.15, dur: 0.50 }, 'squirrel': { off: 0.00, dur: 0.80 },
};
export const VOICE_MAX_ACTIVE = 2;      // 実音声の同時発音の上限
export const VOICE_MIN_INTERVAL = 0.30; // 声の開始の最小間隔 (秒)
export let sfxVoiceActive = 0, sfxVoiceSuppressed = 0, sfxVoiceLastT = -1e9;
export function sfxPlaySample(name, att = 1, rate = 1, vol = 0.17) {
  const buf = voiceBuffers[name];
  if (!AC || !buf || !sfxMaster) return false;
  // v29 (3): 間引き。同時発音の上限か最小間隔に触れたら鳴らさず、
  // 「鳴らした扱い」で返してフォールバックの重なりを防ぐ。
  // 間隔の判定は performance 基準にする (sfxTopple と同じ)。
  // AudioContext.currentTime はヘッドレスや復旧直後に進まない
  // 場合があり、間隔ゲートが永久に閉じる経路を断つため
  const now = performance.now() / 1000;
  if (sfxVoiceActive >= VOICE_MAX_ACTIVE || now - sfxVoiceLastT < VOICE_MIN_INTERVAL) {
    sfxVoiceSuppressed++;
    return true;
  }
  try {
    // v29 (2): 鳴きの実質区間だけを再生し、末尾はフェードアウト
    const trim = VOICE_TRIM[name];
    const cap = VOICE_FILES.animal.includes(name) ? 0.8 : 0.9;
    const off = trim ? trim.off : 0;
    const durB = Math.min(trim ? trim.dur : cap, Math.max(0.05, buf.duration - off));
    const wall = durB / Math.max(0.2, rate); // 再生速度を込めた実時間の長さ
    // v29 (1): クリップごとの RMS 均し係数を掛ける
    const peak = vol * att * (VOICE_NORM[name] ?? 1);
    const src = AC.createBufferSource();
    src.buffer = buf;
    src.playbackRate.value = rate;
    const g = AC.createGain();
    const t0 = AC.currentTime;
    g.gain.setValueAtTime(0, t0);
    g.gain.linearRampToValueAtTime(peak, t0 + 0.01);
    g.gain.setValueAtTime(peak, t0 + Math.max(0.01, wall - 0.18));
    g.gain.linearRampToValueAtTime(0.0001, t0 + wall);
    src.connect(g); g.connect(sfxMaster);
    src.start(t0, off, durB + 0.05);
    src.stop(t0 + wall + 0.1);
    sfxVoiceActive++; sfxVoiceLastT = now;
    setTimeout(() => { sfxVoiceActive = Math.max(0, sfxVoiceActive - 1); }, wall * 1000 + 120);
    sfxSamplePlayed++; sfxSampleLastName = name;
    return true;
  } catch (_) { return false; }
}
// 歩行者の声プール (個体ごとに固定する: 同じ人の声が落ちるたびに
// 変わらない)。性別はモデルパスのファイル名から判定する
export function walkerVoicePool(e) {
  const w = e.walker;
  if (!w) return null;
  if (w.__voicePool === undefined) {
    const base = ((w.spec && w.spec.path) || '').split('/').pop();
    w.__voicePool = /^kid/.test(base) ? 'kid'
      : /woman/.test(base) ? 'female' : 'male';
  }
  return w.__voicePool;
}
export function sfxSampleVoice(e, att = 1) {
  const pool = walkerVoicePool(e);
  if (!pool) return false;
  const names = pool === 'male' ? VOICE_FILES.male : VOICE_FILES.female;
  const name = names[Math.floor(Math.random() * names.length)];
  let rate = 0.92 + Math.random() * 0.16; // 繰り返し感を減らす微振れ
  if (pool === 'kid') rate *= 1.2 + Math.random() * 0.15; // 子供は女声プールを高めに再生
  return sfxPlaySample(name, att, rate, 0.13); // v29: 基礎音量を 0.17→0.13 へ下げ、クリップごとの均し (VOICE_NORM) と併せて吸い込み音より前に出ない水準にする
}
// 動物の鳴き声 (種類ごと)。専用素材のない種は近い声の再生速度で代用:
// ディンゴ=犬×0.9 / チワワ=犬×1.3 / キツネ=犬の単発×1.35 /
// ノウサギ=リス×0.8。音量は動物クラスの吸い込み音 (vol 0.19) より
// 前に出ない水準に抑える
export function sfxSampleAnimal(e, att = 1) {
  const a = e.animal;
  if (!a || !a.spec) return false;
  const base = (a.spec.path || '').split('/').pop().replace('.glb', '');
  const M = {
    corgi: [['dog-a', 1], ['dog-b', 1]], dog: [['dog-a', 1], ['dog-b', 1]],
    chihuahua: [['dog-a', 1.3], ['dog-b', 1.3]], dingo: [['dog-a', 0.9], ['dog-b', 0.9]],
    fox: [['dog-b', 1.35]], cat: [['cat', 1]], duck: [['duck', 1]], goose: [['goose', 1]],
    pigeon: [['pigeon', 1]], chick: [['chick', 1]], squirrel: [['squirrel', 1]], hare: [['squirrel', 0.8]],
  }[base];
  if (!M) return false;
  const [name, rate] = M[Math.floor(Math.random() * M.length)];
  return sfxPlaySample(name, att, rate * (0.95 + Math.random() * 0.1), 0.11); // v29: 基礎音量 0.14→0.11 (均しと併用)
}
// 建物ランブル: 傾いて沈む間ずっと続く低域ノイズ。開始時1回の
// 衝撃音で終わらせず、落下総時間に合わせて持続させる。同時発音は
// 2件までに抑える (連続食いで音の塊が飽和しないように)
export function sfxRumble(dur, vol) {
  if (!AC || !sfxNoiseBuf) return;
  if (sfxActiveRumbles >= 2) return;
  sfxActiveRumbles++;
  const t0 = AC.currentTime;
  const D = Math.max(0.8, dur);
  const src = AC.createBufferSource(); src.buffer = sfxNoiseBuf; src.loop = true;
  src.playbackRate.value = 0.55;
  const lp = AC.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 170; lp.Q.value = 0.6;
  const g = AC.createGain();
  g.gain.setValueAtTime(0, t0);
  g.gain.linearRampToValueAtTime(vol, t0 + 0.18);
  g.gain.setValueAtTime(vol, t0 + Math.max(0.2, D - 0.45));
  g.gain.linearRampToValueAtTime(0, t0 + D);
  // 持続中のうなり (遅い振幅変調) で「崩れながら沈む」質感を出す
  const lfo = AC.createOscillator(); lfo.type = 'sine'; lfo.frequency.value = 0.8;
  const lfoG = AC.createGain(); lfoG.gain.value = vol * 0.35;
  lfo.connect(lfoG); lfoG.connect(g.gain);
  src.connect(lp); lp.connect(g); g.connect(sfxMaster);
  src.start(t0, Math.random() * 0.4); src.stop(t0 + D + 0.05);
  lfo.start(t0); lfo.stop(t0 + D + 0.05);
  sfxRumblePlayed++;
  setTimeout(() => { sfxActiveRumbles = Math.max(0, sfxActiveRumbles - 1); }, D * 1000 + 80);
}
/* ---------- v30: 建物音のサイズ連動 (4段階・線形補間) ----------
 * 実機FB (2026-12-29): 「このぐらいの建物 (高さ約9m の工場) は
 * まだ小さいから今の音は大袈裟。もっと高いビルが落ちるなら
 * あってるけど」。旧実装は建物音が kind 一律 (地鳴り vol 0.20
 * 固定・長さは落下総時間まかせ) で、小屋から工場まで同じ重さに
 * 聞こえた。フットプリント対角と高さから段階 t (0〜3) を決め、
 * 段階間は線形補間する:
 *   段階1 (t=0): 対角<7m または高さ<5m — 地鳴り 0.08・〜1.2s、吸い込み vol 0.24・基音 220Hz
 *   段階2 (t=1): 対角7〜14m・高さ5〜12m — 地鳴り 0.13・〜1.4s、吸い込み 0.27・180Hz
 *   段階3 (t=2): 対角14〜22m または高さ12〜30m — 地鳴り 0.17・〜2.4s、吸い込みは従来 building 級
 *   段階4 (t=3): 高さ>30m — 地鳴り 0.20・最大5.2s (従来の地鳴り級はここで初めて使う)
 * 対角だけでは段階4へ届かず (t は最大2)、段階4は高さでのみ入る。
 * 地鳴りの長さは落下総時間への上限として効く (音だけ長引かない) */
const BLD_SND_TIERS = [
  { vol: 0.24, bodyMix: 0.65, whooshMix: 0.48, fBody: 220, fHi: 1400, fLo: 300, rVol: 0.08, rLen: 1.2 },
  { vol: 0.27, bodyMix: 0.80, whooshMix: 0.43, fBody: 180, fHi: 1100, fLo: 260, rVol: 0.13, rLen: 1.4 },
  { vol: 0.31, bodyMix: 0.95, whooshMix: 0.38, fBody: 145, fHi: 820, fLo: 200, rVol: 0.17, rLen: 2.4 },
  { vol: 0.31, bodyMix: 0.95, whooshMix: 0.38, fBody: 145, fHi: 820, fLo: 200, rVol: 0.20, rLen: 5.2 },
];
export let sfxBldLastTier = null; // v30: 検証用 (直近の建物音の段階と実効パラメータ)
export function bldSoundParams(e) {
  const diag = (e.fpEx > 0 && e.fpEz > 0) ? Math.hypot(e.fpEx, e.fpEz) : 0;
  const h = e.height || 0;
  const td = diag <= 7 ? 0 : diag <= 14 ? (diag - 7) / 7 : diag <= 22 ? 1 + (diag - 14) / 8 : 2;
  const th = h <= 5 ? 0 : h <= 12 ? (h - 5) / 7 : h <= 30 ? 1 + (h - 12) / 18 : h <= 60 ? 2 + (h - 30) / 30 : 3;
  const t = Math.max(td, th);
  const i = Math.min(2, Math.floor(t)), f = t - i;
  const A = BLD_SND_TIERS[i], B = BLD_SND_TIERS[i + 1];
  const L = (a, b) => a + (b - a) * f;
  return {
    t: +t.toFixed(2),
    suck: {
      vol: L(A.vol, B.vol), bodyMix: L(A.bodyMix, B.bodyMix), whooshMix: L(A.whooshMix, B.whooshMix),
      fBody: L(A.fBody, B.fBody), fHi: L(A.fHi, B.fHi), fLo: L(A.fLo, B.fLo),
    },
    rVol: L(A.rVol, B.rVol), rLen: L(A.rLen, B.rLen),
  };
}
// v15.4: 戻り値 = 実際に発音できたか。呼び出し側が成否を知ることで、
// 取りこぼした音を沈降中に再試行できる
export function sfxDrop(e) {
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
    // v30: 建物・家はサイズ連動の段階パラメータ (bldSoundParams) を使う
    const isBld = e.kind === 'building' || e.kind === 'house';
    const bldSnd = isBld ? bldSoundParams(e) : null;
    const P = bldSnd ? bldSnd.suck
      : SUCK_PARAM[e.type === 'walker' ? 'walker' : e.type === 'animal' ? 'animal' : e.kind] || SUCK_PARAM.mid;
    // v16 (監査 A-中3): 音の長さも FALL_TOTAL (クラス別総時間) から
    // 決める。旧実装は経路ごとに別式 (縦落ちは自由落下式、B2 は
    // dropDur) で、見えている沈降時間と音の長さが食い違っていた
    const dur = THREE.MathUtils.clamp(fallTotalOf(e) * 0.85, 0.22, 2.2);
    // v15 (項目1): 同時発音数に応じた減衰 (重なるほど個別を下げる)
    const att = [1, 0.82, 0.68, 0.58][Math.min(3, sfxActiveDrops)];
    const D = sfxPlaySuck(P, dur, att);
    sfxSuckPlayed++; sfxSuckLastKind = e.kind; sfxSuckLastDur = +D.toFixed(2); sfxSuckLastAtt = att;
    // v18: 素材別レイヤーを同じトリガーに重ねる (発音回数の規則は
    // 吸い込み音と同じ「確定した落下に1回」を維持する)
    if (e.type === 'walker') { if (!sfxSampleVoice(e, att)) sfxVoice(att); } // v25: 実音声を優先し、未デコード時は合成音へフォールバック
    else if (e.type === 'animal') sfxSampleAnimal(e, att); // v25: 種類ごとの実録の鳴き声
    else if (isBld) {
      // v30: 地鳴りもサイズ連動 (音量は段階値、長さは段階の上限で頭打ち)
      sfxBldLastTier = {
        key: e.key, t: bldSnd.t,
        rVol: +bldSnd.rVol.toFixed(3), rLen: +bldSnd.rLen.toFixed(2),
        suckVol: +bldSnd.suck.vol.toFixed(3), fBody: Math.round(bldSnd.suck.fBody),
      };
      sfxRumble(Math.min(THREE.MathUtils.clamp(fallTotalOf(e), 1.2, 5.2), bldSnd.rLen), bldSnd.rVol);
    }
    else if (sfxIsMetal(e)) sfxMetalBurst(att);
    setTimeout(() => { sfxActiveDrops = Math.max(0, sfxActiveDrops - 1); }, D * 1000 + 60);
    return true;
  } catch (_) { /* 音が出なくてもゲームは続行 */ return false; }
}
// v14: 倒れた物が着地する音。低いサイン下降＋ノイズのバーストで「ドサッ」
export let sfxLastToppleT = -1e9;
export function sfxTopple(e) {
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
export let sfxGrowthStage = 0, sfxLastBlipT = -1e9;
export function sfxGrowthCheck() {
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

// 他モジュールからの書き込みを受けるためのセッター (ES Modules では import 先の let を直接代入できないため)
export function setSfxMuted(v) { sfxMuted = v; }
export function setSfxGrowthStage(v) { sfxGrowthStage = v; }
