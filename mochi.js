/* =====================================================================
   mochi.js — 世界ランキング 1月の特別モード「お餅キューブ」（mode id: 'mochi'）
   ---------------------------------------------------------------------
   ルール（見た目だけの仕掛け。回し方・揃った判定・記録には何も触らない）
     ・1手回すたびに、キューブ全体がお餅のように「もちっ」とつぶれて、
       少し遅れて「ぷるん」と戻る（バネの揺れ）。速く回すと揺れが重なって、
       ほんのり膨らんでいく（手を止めると落ち着く）。
     ・回した列のマスは「ぷにっ」とふくらむ（すき間が詰まって、お餅がくっつくような見た目）。
     ・手数が増えるほど、お餅が変わっていく（CFG.STAGE_MOVES 手ごとに次へ。最後まで行ったら最初へ）
         白餅 → 焼き餅（きつね色・ぷくっと泡が出る）→ よもぎ餅 → 紅白餅 → ネオン餅（ほんのり発光）
       ステッカーの色は「少しだけ」その色に寄せる（6色の見分けがつく範囲。4-3）。
       キューブの中身（回したときに見える内側）はしっかりお餅の色になる。
     ・左上に今のお餅の名前。変わるときに「ぷくっ」と弾む。始まるときに1月らしい一言。

   入口（ranked.js が呼ぶ。index.html が init で three.js の部品を渡す）
     Mochi.init({ THREE, scene, camera, cubeGroup, cubies })  … 3D の準備ができたときに1回
     Mochi.start({ practice })   … 始める（ランク戦ではシャッフルの直後）
     Mochi.turn(cfg)             … 1手回したとき（RankedHook.onTurn から。cfg.axis は 'x'|'y'|'z'）
     Mochi.stop({ restored })    … 終わり。形・色・大きさをその場で元に戻す
     Mochi.isOn() / Mochi.joke() / Mochi.text(key)

   作りの方針（ほかのファイルと同じ）
     ・機能ごとに1ファイル。CSS と9言語の文言はこのファイルが自前で持つ（I18N に無いキーだけ足す）。
     ・止めるときは必ず「始めたときに覚えた値」へ戻す（キューブの大きさ・各マスの大きさ・
       材質の色と発光）。揃ったときの金色の演出（glowAndSpinCube）は止めた後に元の値を覚えるので、
       ここで戻しておけば混ざらない。
     ・指の当たり判定は、見た目の揺れ（最大でも十数%・0.6秒ほど）に合わせて動くだけで、
       回し方には影響しない。
     ・動きを減らす設定: 揺れ・ふくらみ・泡は出さない（色の移り変わりだけ）。
     ・音は WebAudio の合成。AudioContext はアプリ共通の1つ（window.__audioCtx）。
   ===================================================================== */
(function (global) {
  'use strict';

  if (global.Mochi) return;

  /* ================================================================ 文言 == */
  const TEXTS = {
    ja: {
      rkModeMochi: 'お餅キューブ',
      rkModeMochiDesc: '回すたびにキューブがもちっと弾みます。手数が増えるほど、焼き餅・よもぎ餅…とお餅が変わっていきます',
      moStage1: '白餅', moStage2: '焼き餅', moStage3: 'よもぎ餅', moStage4: '紅白餅', moStage5: 'ネオン餅',
      moStart1: '🍡 1月はお餅キューブ。回すたびに、もちっ。手数が増えるほど、こんがり焼けていきます。',
      moStart2: '🍡 つきたてのお餅です。熱いうちに揃えてください。のどに詰まらせないように。',
      moStart3: '🍡 お正月なので、キューブもお餅になりました。焦がす前に揃えられるか…！',
      moJoke1: 'つきたてのうちに揃えた。お餅もキューブも、熱いうちが勝負。',
      moJoke2: 'よく伸びる指さばき。のどに詰まらせないよう、よく噛んで味わってね。',
      moJoke3: 'ちょっと焦げた？ …いえいえ、それが一番おいしいところ。',
      moJoke4: '鏡餅のように、どっしり揃った。今年もよろしくお願いします。',
      moTry: '🍡 1月のお餅キューブを試す（テスト用・記録なし）',
      moPracticeDone: 'テスト用の練習でした（記録はされません）'
    },
    en: {
      rkModeMochi: 'Mochi Cube',
      rkModeMochiDesc: 'Every turn makes the cube squish like mochi. The more you turn, the more it changes: toasted, mugwort…',
      moStage1: 'Plain mochi', moStage2: 'Toasted mochi', moStage3: 'Mugwort mochi', moStage4: 'Red & white mochi', moStage5: 'Neon mochi',
      moStart1: '🍡 January is Mochi Cube month. Squish with every turn — the more you turn, the more it toasts.',
      moStart2: '🍡 Freshly pounded mochi. Solve it while it is warm — and chew carefully.',
      moStart3: '🍡 It is New Year, so the cube turned into mochi. Can you solve it before it burns…?',
      moJoke1: 'Solved while it was fresh. Mochi and cubes are best while warm.',
      moJoke2: 'Stretchy fingerwork! Chew well and enjoy.',
      moJoke3: 'A little burnt? No — that is the tastiest part.',
      moJoke4: 'Solid as a kagami mochi. Here is to a great new year!',
      moTry: '🍡 Try January’s Mochi Cube (test, no record)',
      moPracticeDone: 'That was a test (not recorded)'
    },
    'zh-CN': {
      rkModeMochi: '年糕魔方',
      rkModeMochiDesc: '每转一下，魔方就像年糕一样软软弹一下。步数越多，会变成烤年糕、艾草年糕……',
      moStage1: '白年糕', moStage2: '烤年糕', moStage3: '艾草年糕', moStage4: '红白年糕', moStage5: '霓虹年糕',
      moStart1: '🍡 1月是年糕魔方。每转一下都软软的，步数越多烤得越香。',
      moStart2: '🍡 刚捣好的年糕，趁热复原吧。小心别噎着。',
      moStart3: '🍡 过年了，魔方也变成了年糕。能在烤焦之前复原吗……！',
      moJoke1: '趁热复原了。年糕和魔方都要趁热。',
      moJoke2: '手法真有弹性！慢慢嚼，好好品尝吧。',
      moJoke3: '有点焦了？不不，这才是最好吃的部分。',
      moJoke4: '像镜饼一样稳稳复原。今年也请多关照！',
      moTry: '🍡 试玩1月的年糕魔方（测试用・不计成绩）',
      moPracticeDone: '这是测试练习（不会记录）'
    },
    'zh-TW': {
      rkModeMochi: '年糕魔方',
      rkModeMochiDesc: '每轉一下，魔方就像年糕一樣軟軟彈一下。步數越多，會變成烤年糕、艾草年糕……',
      moStage1: '白年糕', moStage2: '烤年糕', moStage3: '艾草年糕', moStage4: '紅白年糕', moStage5: '霓虹年糕',
      moStart1: '🍡 1月是年糕魔方。每轉一下都軟軟的，步數越多烤得越香。',
      moStart2: '🍡 剛搗好的年糕，趁熱復原吧。小心別噎著。',
      moStart3: '🍡 過年了，魔方也變成了年糕。能在烤焦之前復原嗎……！',
      moJoke1: '趁熱復原了。年糕和魔方都要趁熱。',
      moJoke2: '手法真有彈性！慢慢嚼，好好品嚐吧。',
      moJoke3: '有點焦了？不不，這才是最好吃的部分。',
      moJoke4: '像鏡餅一樣穩穩復原。今年也請多關照！',
      moTry: '🍡 試玩1月的年糕魔方（測試用・不計成績）',
      moPracticeDone: '這是測試練習（不會記錄）'
    },
    ko: {
      rkModeMochi: '찹쌀떡 큐브',
      rkModeMochiDesc: '돌릴 때마다 큐브가 떡처럼 말랑하게 튕겨요. 수가 늘수록 구운 떡, 쑥떡… 으로 변해 가요',
      moStage1: '흰 떡', moStage2: '구운 떡', moStage3: '쑥떡', moStage4: '홍백 떡', moStage5: '네온 떡',
      moStart1: '🍡 1월은 찹쌀떡 큐브. 돌릴 때마다 말랑! 수가 늘수록 노릇노릇 구워져요.',
      moStart2: '🍡 갓 쪄낸 떡이에요. 따끈할 때 맞추세요. 목에 걸리지 않게 조심!',
      moStart3: '🍡 설날이라 큐브도 떡이 됐어요. 타기 전에 맞출 수 있을까…!',
      moJoke1: '따끈할 때 맞췄다. 떡도 큐브도 뜨거울 때가 승부.',
      moJoke2: '쫀득한 손놀림! 꼭꼭 씹어서 맛보세요.',
      moJoke3: '조금 탔다고요? 아니에요, 거기가 제일 맛있는 부분.',
      moJoke4: '가가미모치처럼 든든하게 맞췄다. 올해도 잘 부탁해요!',
      moTry: '🍡 1월 찹쌀떡 큐브 체험(테스트용・기록 없음)',
      moPracticeDone: '테스트 연습이었어요(기록되지 않아요)'
    },
    es: {
      rkModeMochi: 'Cubo mochi',
      rkModeMochiDesc: 'Cada giro hace que el cubo rebote blandito como un mochi. Cuantos más giros, más cambia: tostado, de artemisa…',
      moStage1: 'Mochi blanco', moStage2: 'Mochi tostado', moStage3: 'Mochi de artemisa', moStage4: 'Mochi rojo y blanco', moStage5: 'Mochi neón',
      moStart1: '🍡 Enero es el mes del cubo mochi. Blandito en cada giro; cuantos más giros, más se tuesta.',
      moStart2: '🍡 Mochi recién hecho. Resuélvelo mientras está calentito, y mastica bien.',
      moStart3: '🍡 Es Año Nuevo y el cubo se volvió mochi. ¿Lo resolverás antes de que se queme…?',
      moJoke1: 'Resuelto recién hecho. El mochi y el cubo, mejor calentitos.',
      moJoke2: '¡Qué dedos tan elásticos! Mastica bien y disfruta.',
      moJoke3: '¿Un poco quemado? No, esa es la parte más rica.',
      moJoke4: 'Firme como un kagami mochi. ¡Feliz año nuevo!',
      moTry: '🍡 Probar el cubo mochi de enero (prueba, sin récord)',
      moPracticeDone: 'Fue una prueba (no se registra)'
    },
    id: {
      rkModeMochi: 'Kubus Mochi',
      rkModeMochiDesc: 'Setiap putaran membuat kubus memantul empuk seperti mochi. Makin banyak langkah, makin berubah: mochi panggang, mochi yomogi…',
      moStage1: 'Mochi putih', moStage2: 'Mochi panggang', moStage3: 'Mochi yomogi', moStage4: 'Mochi merah-putih', moStage5: 'Mochi neon',
      moStart1: '🍡 Januari adalah bulan Kubus Mochi. Empuk tiap putaran, makin banyak langkah makin matang.',
      moStart2: '🍡 Mochi baru ditumbuk. Selesaikan selagi hangat, dan kunyah pelan-pelan.',
      moStart3: '🍡 Tahun Baru, kubusnya jadi mochi. Bisakah kamu menyelesaikannya sebelum gosong…?',
      moJoke1: 'Selesai selagi hangat. Mochi dan kubus paling enak saat hangat.',
      moJoke2: 'Jari yang lentur! Kunyah pelan-pelan dan nikmati.',
      moJoke3: 'Agak gosong? Justru itu bagian paling enak.',
      moJoke4: 'Kokoh seperti kagami mochi. Selamat tahun baru!',
      moTry: '🍡 Coba Kubus Mochi Januari (uji coba, tanpa rekor)',
      moPracticeDone: 'Itu uji coba (tidak dicatat)'
    },
    ru: {
      rkModeMochi: 'Куб-моти',
      rkModeMochiDesc: 'С каждым поворотом куб мягко пружинит, как моти. Чем больше ходов, тем сильнее он меняется: поджаристый, с полынью…',
      moStage1: 'Белый моти', moStage2: 'Поджаристый моти', moStage3: 'Моти с полынью', moStage4: 'Красно-белый моти', moStage5: 'Неоновый моти',
      moStart1: '🍡 Январь — месяц куба-моти. Пружинит на каждом ходу, а чем больше ходов, тем сильнее поджаривается.',
      moStart2: '🍡 Свежий моти. Соберите, пока тёплый, и жуйте как следует.',
      moStart3: '🍡 Новый год — и куб стал моти. Успеете собрать, пока не подгорел…?',
      moJoke1: 'Собрано, пока свежее. Моти и кубы лучше тёплыми.',
      moJoke2: 'Какие тягучие пальцы! Жуйте не спеша и наслаждайтесь.',
      moJoke3: 'Немного подгорело? Нет, это самая вкусная часть.',
      moJoke4: 'Надёжно, как кагами-моти. С Новым годом!',
      moTry: '🍡 Попробовать январский куб-моти (тест, без рекорда)',
      moPracticeDone: 'Это была тренировка (не записывается)'
    },
    'pt-BR': {
      rkModeMochi: 'Cubo mochi',
      rkModeMochiDesc: 'A cada giro o cubo balança macio como mochi. Quanto mais giros, mais ele muda: tostado, de artemísia…',
      moStage1: 'Mochi branco', moStage2: 'Mochi tostado', moStage3: 'Mochi de artemísia', moStage4: 'Mochi vermelho e branco', moStage5: 'Mochi neon',
      moStart1: '🍡 Janeiro é o mês do cubo mochi. Macio a cada giro; quanto mais giros, mais tostado.',
      moStart2: '🍡 Mochi feitinho na hora. Resolva enquanto está quentinho, e mastigue bem.',
      moStart3: '🍡 É Ano-Novo e o cubo virou mochi. Será que você resolve antes de queimar…?',
      moJoke1: 'Resolvido fresquinho. Mochi e cubo são melhores quentinhos.',
      moJoke2: 'Que dedos elásticos! Mastigue bem e aproveite.',
      moJoke3: 'Queimou um pouco? Não, essa é a parte mais gostosa.',
      moJoke4: 'Firme como um kagami mochi. Feliz Ano-Novo!',
      moTry: '🍡 Testar o cubo mochi de janeiro (teste, sem recorde)',
      moPracticeDone: 'Foi um teste (não é registrado)'
    }
  };
  if (typeof I18N !== 'undefined' && I18N) {
    Object.keys(TEXTS).forEach(function (lang) {
      if (!I18N[lang]) I18N[lang] = {};
      Object.keys(TEXTS[lang]).forEach(function (k) {
        if (I18N[lang][k] === undefined) I18N[lang][k] = TEXTS[lang][k];
      });
    });
  }
  function tx(key) {
    try { if (typeof global.t === 'function') { const s = global.t(key); if (s && s !== key) return s; } } catch (e) { /* 下へ */ }
    return TEXTS.ja[key] || key;
  }

  /* ============================================================ 決めごと == */
  // あとから調整するときは、ここだけ触る
  const CFG = {
    // --- もちっ（キューブ全体のバネ） ---
    SQUASH: 0.11,        // 1手でつぶれる量（回した軸の向き。0.11 = 11%）
    BULGE: 0.055,        // そのぶん横にふくらむ量
    SPRING_HZ: 2.6,      // ぷるんと揺れる速さ（1秒あたりの往復）
    DAMPING: 0.3,        // 揺れの収まり方（小さいほど長くぷるぷるする。0〜1）
    MAX_WOBBLE: 0.16,    // 速く回して揺れが重なっても、ここまでで止める
    // --- ぷくーっ（速く回すと全体が少しずつ膨らむ） ---
    SWELL_PER_TURN: 0.008,
    SWELL_MAX: 0.06,
    SWELL_DECAY_S: 1.4,  // 手を止めてから元の大きさに戻るまでの目安（秒）
    // --- ぷにっ（回した列のマス） ---
    PUFF: 0.055,         // 回した列のマスがふくらむ量（すき間が詰まる。マス同士が重ならない上限つき）
    PUFF_MS: 520,
    // --- お餅の移り変わり ---
    STAGE_MOVES: 18,     // 何手ごとに次のお餅へ（最後まで行ったら最初へ戻る）
    BODY_SHADE: 0.55,    // キューブの中身（＝マスのすき間の線）の明るさ。1 にすると線がお餅の色そのものになる
    FADE_MS: 650,        // 色が移り変わる時間
    // --- ぷくっと泡（焼き餅のとき） ---
    BUBBLE_CHANCE: 0.4,  // 焼き餅のあいだ、1手ごとに泡が出る確率（0 で出さない）
    BUBBLE_MAX: 2,       // 同時に出る泡の数
    BUBBLE_SIZE: 0.24    // 泡の大きさ（マス1つ＝1）
  };
  // お餅の種類。tint = ステッカーを寄せる色、k = 寄せる強さ（6色が見分けられる範囲で）、
  // body = キューブの中身（回したときに見える内側）の色、glow = ステッカーの発光の強さ
  const STAGES = [
    { key: 'moStage1', dot: '#fff7ea', tint: 0xfff7ea, k: 0.20, body: [0xf3eee4], glow: 0 },
    { key: 'moStage2', dot: '#e0a052', tint: 0xe2a45a, k: 0.16, body: [0xc98a3e, 0xe9c48c], glow: 0, bubbles: true },
    { key: 'moStage3', dot: '#8fbf6e', tint: 0xa8cf8a, k: 0.15, body: [0x7da35f], glow: 0 },
    { key: 'moStage4', dot: '#ff8fa6', tint: 0xffc2cf, k: 0.15, body: [0xf6f1ea, 0xe0566f], glow: 0 },
    { key: 'moStage5', dot: '#7ff6ff', tint: 0xffffff, k: 0.04, body: [0xfff6ee], glow: 0.34, neon: true }
  ];

  function reduced() {
    return !!(global.matchMedia && global.matchMedia('(prefers-reduced-motion: reduce)').matches);
  }

  /* ================================================================ CSS == */
  const CSS = [
    '.mo-top{position:fixed;z-index:31;pointer-events:none}',
    // 今のお餅の名前（左上）
    '.mo-pill{left:12px;top:calc(env(safe-area-inset-top,0px) + 128px);display:flex;align-items:center;gap:7px;padding:6px 12px 6px 8px;',
    '  border-radius:999px;background:rgba(24,18,22,.74);border:1px solid rgba(255,230,205,.28);color:#fff3e6;',
    '  box-shadow:0 4px 14px rgba(0,0,0,.45);font-size:13px;font-weight:800;letter-spacing:.04em;line-height:1;opacity:0;transition:opacity .4s}',
    '.mo-pill.on{opacity:1}',
    '.mo-pill i{width:14px;height:14px;border-radius:50%;background:var(--mc,#fff7ea);',
    '  box-shadow:inset -2px -3px 4px rgba(0,0,0,.18),inset 2px 2px 3px rgba(255,255,255,.6),0 0 8px var(--mg,transparent)}',
    '.mo-pill.pop{animation:moPop .55s cubic-bezier(.3,1.6,.5,1)}',
    '@keyframes moPop{0%{transform:scale(1)}30%{transform:scale(1.28,.82)}60%{transform:scale(.92,1.1)}100%{transform:scale(1)}}',
    // 始まるときの一言
    '.mo-say{left:50%;top:calc(env(safe-area-inset-top,0px) + 150px);width:min(88vw,380px);transform:translateX(-50%);',
    '  padding:12px 14px;border-radius:18px;text-align:left;color:#3a2a1c;font-size:13.5px;font-weight:800;line-height:1.6;',
    '  background:linear-gradient(160deg,rgba(255,250,242,.97),rgba(247,234,216,.97));border:1px solid rgba(255,255,255,.7);',
    '  box-shadow:0 10px 30px rgba(0,0,0,.45),0 0 24px rgba(255,220,180,.25);opacity:0}',
    '.mo-say b{display:block;font-size:11px;letter-spacing:.14em;color:#c0632d;margin-bottom:4px}',
    '.mo-say.on{animation:moSay 4.6s ease both}',
    '@keyframes moSay{0%{opacity:0;transform:translate(-50%,-10px) scale(.96,1.04)}8%{opacity:1;transform:translate(-50%,0) scale(1.03,.97)}',
    '  13%{transform:translate(-50%,0) scale(1)}86%{opacity:1;transform:translate(-50%,0)}100%{opacity:0;transform:translate(-50%,-6px)}}',
    '@media (prefers-reduced-motion: reduce){.mo-pill.pop{animation:none}.mo-say.on{animation:moSayR 4.6s linear both}',
    '  @keyframes moSayR{0%,100%{opacity:0}6%,90%{opacity:1}}}'
  ].join('\n');
  let styleEl = null;
  function injectCSS() {
    if (styleEl) return;
    styleEl = document.createElement('style');
    styleEl.id = 'mochi-css';
    styleEl.textContent = CSS;
    document.head.appendChild(styleEl);
  }

  /* ================================================================= 音 == */
  let actx = null, noiseBuf = null;
  function audio() {
    try {
      const c = global.__audioCtx ? global.__audioCtx() : null;
      if (!c) return null;
      if (c !== actx) { actx = c; noiseBuf = null; }
      if (c.state !== 'running' && c.resume) c.resume();
      return c;
    } catch (e) { return null; }
  }
  function getNoise(c) {
    if (noiseBuf) return noiseBuf;
    const len = Math.floor(c.sampleRate);
    noiseBuf = c.createBuffer(1, len, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return noiseBuf;
  }
  function blip(type, f0, f1, at, a, peak, d) {
    const c = audio(); if (!c) return;
    try {
      const t = c.currentTime + 0.01 + (at || 0);
      const o = c.createOscillator(), g = c.createGain();
      o.type = type;
      o.frequency.setValueAtTime(f0, t);
      if (f1 && f1 !== f0) o.frequency.exponentialRampToValueAtTime(f1, t + a + d);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + a);
      g.gain.exponentialRampToValueAtTime(0.0001, t + a + d);
      o.connect(g); g.connect(c.destination);
      o.start(t); o.stop(t + a + d + 0.05);
    } catch (e) { /* 無視 */ }
  }
  function puffNoise(at, peak, d, f0) {
    const c = audio(); if (!c) return;
    try {
      const t = c.currentTime + 0.01 + (at || 0);
      const s = c.createBufferSource(); s.buffer = getNoise(c);
      const f = c.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = f0 || 1800; f.Q.value = 1.2;
      const g = c.createGain();
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(peak, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + d);
      s.connect(f); f.connect(g); g.connect(c.destination);
      s.start(t, Math.random() * 0.5); s.stop(t + d + 0.05);
    } catch (e) { /* 無視 */ }
  }
  const SND = {
    // ぽよん（お餅が変わった）
    stage: function () { blip('sine', 300, 520, 0, 0.012, 0.16, 0.16); blip('sine', 620, 380, 0.12, 0.01, 0.1, 0.22); },
    // ぷしゅっ（泡がはじけた）
    pop: function () { puffNoise(0, 0.12, 0.09, 2200); blip('sine', 900, 380, 0, 0.004, 0.05, 0.07); },
    // もっちーん（始まり）
    start: function () { blip('sine', 220, 440, 0, 0.02, 0.14, 0.25); blip('triangle', 660, 520, 0.18, 0.01, 0.06, 0.3); }
  };

  /* ======================================================= three.js の部品 == */
  let T = null, scene = null, camera = null, cubeGroup = null, cubies = null;
  function init(opts) {
    opts = opts || {};
    T = opts.THREE || global.THREE || null;
    scene = opts.scene || null;
    camera = opts.camera || null;
    cubeGroup = opts.cubeGroup || null;
    cubies = opts.cubies || null;
  }
  function ready() { return !!(T && cubeGroup && cubies); }

  /* ============================================================== 状態 == */
  let on = false, practice = false, raf = 0, lastNow = 0;
  let moves = 0, stage = 0;
  let fromStage = 0, fadeT0 = 0;            // 色の移り変わり（fromStage → stage）
  const sp = [0, 0, 0], sv = [0, 0, 0];     // もちっ（軸ごとのバネ：ずれと速さ）
  let swell = 0;                            // ぷくーっ
  let baseScale = null;                     // 始めたときの cubeGroup.scale
  let saved = [];                           // [{ mesh, scale, mats:[{ m, color, emissive, face }] }]
  let savedFor = null;                      // saved を作ったときの cubies の中身（作り直されたか見分ける）
  const puffs = new Map();                  // mesh → 回した時刻
  let bubbles = [];                         // ぷくっと泡
  let bubbleGeo = null;
  let els = null;
  const AX = { x: 0, y: 1, z: 2 };

  // いま並んでいるマスの「元の値」を覚える（シャッフルでマスが作り直されたら覚え直す）
  function snapshot() {
    restoreMeshes();
    saved = [];
    puffs.clear();
    savedFor = cubies.slice();
    cubies.forEach(function (mesh, idx) {
      const p = mesh.userData && mesh.userData.initPos;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const mats = list.map(function (m, i) {
        if (!m || !m.color) return null;
        // 外に見える面（ステッカー）か、中身（内側）か。並びは +x -x +y -y +z -z
        let face = false;
        if (p) {
          const v = [p.x, p.y, p.z][i >> 1];
          face = (i % 2 === 0) ? v === 1 : v === -1;
        }
        return { m: m, color: m.color.getHex(), emissive: m.emissive ? m.emissive.getHex() : 0, face: face };
      });
      saved.push({ mesh: mesh, scale: mesh.scale.x, mats: mats, idx: idx });
    });
  }
  function meshesChanged() {
    if (!savedFor || savedFor.length !== cubies.length) return true;
    for (let i = 0; i < cubies.length; i++) if (savedFor[i] !== cubies[i]) return true;
    return false;
  }
  function restoreMeshes() {
    saved.forEach(function (s) {
      if (s.mesh) s.mesh.scale.setScalar(s.scale);
      s.mats.forEach(function (e) {
        if (!e) return;
        e.m.color.setHex(e.color);
        if (e.m.emissive) e.m.emissive.setHex(e.emissive);
      });
    });
  }

  /* ========================================================== 色を塗る == */
  let cA = null, cB = null, cC = null, cD = null;
  function paint(now) {
    if (!cA) { cA = new T.Color(); cB = new T.Color(); cC = new T.Color(); cD = new T.Color(); }
    const R = reduced();
    let f = Math.min(1, (now - fadeT0) / (R ? 250 : CFG.FADE_MS));
    f = f * f * (3 - 2 * f);
    const S0 = STAGES[fromStage], S1 = STAGES[stage];
    const k = S0.k + (S1.k - S0.k) * f;
    cA.setHex(S0.tint).lerp(cB.setHex(S1.tint), f);                  // ステッカーを寄せる色
    const glow = (S0.glow + (S1.glow - S0.glow) * f) *
      ((S1.neon || S0.neon) && !R ? 0.78 + 0.22 * Math.sin(now / 260) : 1);
    saved.forEach(function (s, n) {
      // 中身の色（紅白餅などは交互に）
      const b0 = S0.body[n % S0.body.length], b1 = S1.body[n % S1.body.length];
      s.mats.forEach(function (e) {
        if (!e) return;
        if (e.face) {
          e.m.color.setHex(e.color).lerp(cA, k);
          if (e.m.emissive) {
            if (glow > 0.001) e.m.emissive.setHex(e.color).multiplyScalar(glow);
            else e.m.emissive.setHex(e.emissive);
          }
        } else {
          // マスのすき間から見える線にもなるので、明るくしすぎない（白いステッカーと線が混ざらないように）
          cC.setHex(b0).lerp(cD.setHex(b1), f).multiplyScalar(CFG.BODY_SHADE);
          e.m.color.setHex(e.color).lerp(cC, 0.9);
          if (e.m.emissive) e.m.emissive.setHex(0).lerp(cC, glow * 0.3);
        }
      });
    });
  }

  /* ======================================================== 形を動かす == */
  function wobble(now, dt) {
    const R = reduced();
    const w = 2 * Math.PI * CFG.SPRING_HZ, z = CFG.DAMPING;
    // 1フレームが長すぎるとき（裏に回っていた等）は細かく刻んで、揺れが暴れないようにする
    let left = Math.min(dt, 0.1);
    while (left > 0) {
      const h = Math.min(left, 1 / 120);
      for (let a = 0; a < 3; a++) {
        const acc = -w * w * sp[a] - 2 * z * w * sv[a];
        sv[a] += acc * h;
        sp[a] += sv[a] * h;
        if (sp[a] > CFG.MAX_WOBBLE) { sp[a] = CFG.MAX_WOBBLE; sv[a] = Math.min(0, sv[a]); }
        if (sp[a] < -CFG.MAX_WOBBLE) { sp[a] = -CFG.MAX_WOBBLE; sv[a] = Math.max(0, sv[a]); }
      }
      left -= h;
    }
    swell *= Math.exp(-dt / Math.max(0.1, CFG.SWELL_DECAY_S / 3));
    if (R) { sp[0] = sp[1] = sp[2] = 0; swell = 0; }
    const g = 1 + swell;
    cubeGroup.scale.set(baseScale.x * (g + sp[0]), baseScale.y * (g + sp[1]), baseScale.z * (g + sp[2]));

    // ぷにっ（回した列のマス）
    puffs.forEach(function (t0, mesh) {
      const s = savedScale(mesh);
      const t = (now - t0) / CFG.PUFF_MS;
      if (t >= 1 || R) { mesh.scale.setScalar(s); puffs.delete(mesh); return; }
      // ふくらんで → 少しへこんで → 元へ（お餅の弾み）
      const e = Math.sin(Math.PI * Math.min(1, t * 1.6)) * (1 - t) + (t > 0.62 ? -0.25 * Math.sin(Math.PI * (t - 0.62) / 0.38) * (1 - t) : 0);
      // マスの一辺は 0.94×s。ふくらんでも隣と重ならない（1.0 を超えない）ようにする
      const cap = Math.max(s, 0.995 / 0.94);
      mesh.scale.setScalar(Math.min(cap, s * (1 + CFG.PUFF * e)));
    });
  }
  function savedScale(mesh) {
    for (let i = 0; i < saved.length; i++) if (saved[i].mesh === mesh) return saved[i].scale;
    return mesh.scale.x;
  }

  /* ============================================================ ぷくっと泡 == */
  function spawnBubble(now) {
    if (!CFG.BUBBLE_CHANCE || bubbles.length >= CFG.BUBBLE_MAX || reduced() || !camera) return;
    if (Math.random() > CFG.BUBBLE_CHANCE) return;
    if (!bubbleGeo) bubbleGeo = new T.SphereGeometry(1, 18, 12);
    // カメラから見えている面だけを候補にする
    const camPos = camera.getWorldPosition(new T.Vector3());
    const q = new T.Quaternion(), wp = new T.Vector3(), n = new T.Vector3(), toCam = new T.Vector3();
    const cands = [];
    saved.forEach(function (s) {
      const mesh = s.mesh;
      if (!mesh.parent || puffs.has(mesh)) return;
      mesh.getWorldQuaternion(q); mesh.getWorldPosition(wp);
      s.mats.forEach(function (e, i) {
        if (!e || !e.face) return;
        n.set(0, 0, 0); n.setComponent(i >> 1, i % 2 === 0 ? 1 : -1);
        const local = n.clone();
        n.applyQuaternion(q);
        toCam.copy(camPos).sub(wp).normalize();
        if (n.dot(toCam) > 0.45) cands.push({ mesh: mesh, local: local });
      });
    });
    if (!cands.length) return;
    const c = cands[Math.floor(Math.random() * cands.length)];
    const mat = new T.MeshLambertMaterial({ color: 0xfff1dc, emissive: 0x3a2410 });
    const m = new T.Mesh(bubbleGeo, mat);
    m.position.copy(c.local).multiplyScalar(0.47);
    // 横から少しずらす（真ん中ばかりにならないように）
    const off = new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.36);
    off.setComponent(Math.abs(c.local.x) ? 0 : Math.abs(c.local.y) ? 1 : 2, 0);
    m.position.add(off);
    m.scale.setScalar(0.001);
    c.mesh.add(m);
    bubbles.push({ m: m, parent: c.mesh, t0: now, local: c.local, popped: false });
  }
  function tickBubbles(now) {
    bubbles = bubbles.filter(function (b) {
      const t = (now - b.t0) / 1000;
      const S = CFG.BUBBLE_SIZE;
      let s;
      if (t < 0.5) { const u = t / 0.5; s = S * (1 + 0.18 * Math.sin(Math.PI * u)) * (1 - Math.pow(1 - u, 3)); }  // ぷくーっ
      else if (t < 0.78) s = S * (1 + 0.04 * Math.sin((t - 0.5) * 40));                                         // ふるふる
      else if (t < 0.9) { if (!b.popped) { b.popped = true; SND.pop(); } s = S * (1.18 - (t - 0.78) / 0.12 * 1.18); } // ぷしゅっ
      else { removeBubble(b); return false; }
      b.m.scale.set(Math.max(0.001, s), Math.max(0.001, s), Math.max(0.001, s * 0.62));
      // 平たい向きを面に合わせる（z を面の向きに）
      if (b.local.x) b.m.scale.set(Math.max(0.001, s * 0.62), Math.max(0.001, s), Math.max(0.001, s));
      else if (b.local.y) b.m.scale.set(Math.max(0.001, s), Math.max(0.001, s * 0.62), Math.max(0.001, s));
      return true;
    });
  }
  function removeBubble(b) {
    try { if (b.m.parent) b.m.parent.remove(b.m); b.m.material.dispose(); } catch (e) { /* 済み */ }
  }

  /* ============================================================ 画面の札 == */
  function buildDom() {
    injectCSS();
    const pill = document.createElement('div');
    pill.className = 'mo-top mo-pill';
    pill.setAttribute('aria-hidden', 'true');
    pill.innerHTML = '<i></i><span></span>';
    document.body.appendChild(pill);
    const say = document.createElement('div');
    say.className = 'mo-top mo-say';
    say.setAttribute('role', 'status');
    document.body.appendChild(say);
    els = { pill: pill, say: say };
    requestAnimationFrame(function () { if (els) pill.classList.add('on'); });
  }
  function showStage(pop) {
    if (!els) return;
    const S = STAGES[stage];
    els.pill.style.setProperty('--mc', S.dot);
    els.pill.style.setProperty('--mg', S.neon ? S.dot : 'transparent');
    els.pill.querySelector('span').textContent = tx(S.key);
    if (pop) { els.pill.classList.remove('pop'); void els.pill.offsetWidth; els.pill.classList.add('pop'); }
  }
  function removeDom() {
    if (!els) return;
    const e = els; els = null;
    [e.pill, e.say].forEach(function (n) { if (n && n.parentNode) n.parentNode.removeChild(n); });
  }

  /* ============================================================== 進行 == */
  function loop(now) {
    raf = 0;
    if (!on) return;
    const dt = lastNow ? (now - lastNow) / 1000 : 0;
    lastNow = now;
    if (meshesChanged()) { snapshot(); }
    wobble(now, dt);
    paint(now);
    tickBubbles(now);
    raf = requestAnimationFrame(loop);
  }

  function start(opts) {
    opts = opts || {};
    if (!ready()) return false;
    if (on) stop();
    on = true;
    practice = !!opts.practice;
    moves = 0; stage = 0; fromStage = 0; fadeT0 = -1e9;
    sp[0] = sp[1] = sp[2] = 0; sv[0] = sv[1] = sv[2] = 0; swell = 0;
    baseScale = cubeGroup.scale.clone();
    snapshot();
    buildDom();
    showStage(false);
    // 1月らしい一言（3つから1つ）
    els.say.innerHTML = '<b>' + (practice ? 'TEST · ' : '') + 'JANUARY · MOCHI</b>' +
      String(tx('moStart' + (1 + Math.floor(Math.random() * 3)))).replace(/[&<>]/g, function (c) { return { '&': '&amp;', '<': '&lt;', '>': '&gt;' }[c]; });
    void els.say.offsetWidth;
    els.say.classList.add('on');
    SND.start();
    // つきたての「もっちーん」（最初に1回弾ませる）
    if (!reduced()) { sv[1] -= CFG.SQUASH * 0.7 * 2 * Math.PI * CFG.SPRING_HZ; sv[0] += CFG.BULGE * 0.7 * 2 * Math.PI * CFG.SPRING_HZ; sv[2] += CFG.BULGE * 0.7 * 2 * Math.PI * CFG.SPRING_HZ; }
    lastNow = 0;
    raf = requestAnimationFrame(loop);
    return true;
  }

  function turn(cfg) {
    if (!on) return;
    const now = performance.now();
    if (meshesChanged()) snapshot();
    moves++;
    // もちっ：回した軸の向きにつぶれて、ほかの2方向にふくらむ
    const a = cfg && AX[cfg.axis] !== undefined ? AX[cfg.axis] : 1;
    const w = 2 * Math.PI * CFG.SPRING_HZ;
    const kick = (cfg && cfg.layers && cfg.layers.length > 1) ? 1.25 : 1;   // 持ち替え・2列はしっかり
    for (let i = 0; i < 3; i++) {
      if (i === a) sv[i] -= CFG.SQUASH * kick * w;
      else sv[i] += CFG.BULGE * kick * w;
    }
    swell = Math.min(CFG.SWELL_MAX, swell + CFG.SWELL_PER_TURN);
    // ぷにっ：回した列のマス
    if (cfg && cfg.layers) {
      saved.forEach(function (s) {
        const p = s.mesh.position;
        if (cfg.layers.some(function (L) { return Math.abs(p[cfg.axis] - L) < 0.2; })) puffs.set(s.mesh, now);
      });
    }
    // お餅が変わる
    const next = Math.floor(moves / CFG.STAGE_MOVES) % STAGES.length;
    if (next !== stage) {
      fromStage = stage; stage = next; fadeT0 = now;
      showStage(true);
      SND.stage();
    }
    if (STAGES[stage].bubbles) spawnBubble(now);
  }

  function stop(opts) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    const wasOn = on;
    on = false;
    practice = false;
    bubbles.forEach(removeBubble);
    bubbles = [];
    puffs.clear();
    if (wasOn) {
      restoreMeshes();
      if (cubeGroup && baseScale) cubeGroup.scale.copy(baseScale);
    }
    saved = []; savedFor = null; baseScale = null;
    removeDom();
    return !!(opts && opts.restored && wasOn);
  }

  global.Mochi = {
    init: init,
    start: start,
    turn: turn,
    stop: stop,
    isOn: function () { return on; },
    isPractice: function () { return on && practice; },
    joke: function () { return tx('moJoke' + (1 + Math.floor(Math.random() * 4))); },
    text: tx,
    CFG: CFG,
    STAGES: STAGES,
    // 確認用：開発ツールから Mochi._state() で今の様子
    _state: function () { return { on: on, moves: moves, stage: stage, swell: swell, wobble: sp.slice() }; }
  };
})(window);
