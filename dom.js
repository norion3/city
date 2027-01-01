// dom.js — ゲーム用 DOM の自前生成
// main.js (v17) から機能分割したモジュール。リファクタリングに伴う移動のみで、ロジックは変更していない。


export function ensureDom() {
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
  // v18: ズームボタン (btn-zoom-in/out) はユーザーズーム廃止に伴い生成しない
  // v12: 左下にボタン群を集約 (くねくねの配置の考え方: 左下に機能ボタン)。
  // 下から メニュー / 音量 / リセット の縦並び。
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
  // v53: ラウンドタイマー表示 (フェーズ3 土台。v51 の試作 (4分) を部品
  // として取り込み、最終形の決定 (2027-01-01) に合わせて 3分にする)。
  // プレイ画面の文字表示は原則出さないが、残り時間はユーザーが求めた
  // ゲーム情報そのものなので例外として出す (他の文字表示は追加
  // しない)。位置は本家の時計表示に倣い画面上部の中央 (視覚的な中心
  // 軸上)。既存ボタン群は左下のため重ならない。表示専用なので
  // pointerEvents は切る (ジョイスティックの受付を妨げない)。見た目
  // はボタンのトーンに合わせる
  const roundTimer = mk('round-timer', null,
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"><circle cx="12" cy="12" r="8.5"/><path d="M12 7.5V12l3.2 2"/></svg><span id="round-timer-text">3:00</span>');
  Object.assign(roundTimer.style, {
    position: 'fixed', top: 'calc(10px + env(safe-area-inset-top))', left: '50%',
    transform: 'translateX(-50%)', zIndex: '18', pointerEvents: 'none',
    display: 'flex', alignItems: 'center', gap: '7px', padding: '7px 16px',
    borderRadius: '999px', background: 'rgba(11,16,32,.45)',
    border: '2px solid rgba(255,255,255,.5)', boxShadow: '0 2px 8px rgba(0,0,0,.35)',
    color: '#fff', fontSize: '20px', fontWeight: '800', letterSpacing: '.04em',
    fontVariantNumeric: 'tabular-nums', lineHeight: '1',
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
export const DOM = ensureDom();

/* ---------- renderer / scene / camera ---------- */
