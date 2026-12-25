/* =====================================================================
   mochi.js — 世界ランキング 1月の特別モード「お餅キューブ」（mode id: 'mochi'）
   ---------------------------------------------------------------------
   見た目（回し方・揃った判定・記録には何も触らない）
     ・キューブ全体が「縦長のお餅」になる。カクカクの立方体ではなく、網の上でぷくーっと
       ふくらんだ焼き餅のような、下が少し平たく上が丸くふくらんだ縦楕円の形。
       27個のマスはそのお餅を切り分けたかけらとして並び、すき間は「お餅の切れ目」（中身が見える溝）。
       画面の上下に対して形を決めるので、キューブを持ち替えても、いつも縦長のまま。
     ・ステッカーは、お餅の表面のふくらみに沿って貼ってある（暗いふちつき。白いお餅でも見分けられる）。
     ・1手回すと、回した列とその隣のあいだに、お餅が「みょーん」と糸を引いて伸び、
       伸びきると「ぷちっ」と切れる。
     ・1手ごとにお餅全体が「もちっ」とつぶれて、少し遅れて「ぷるん」と戻る（バネ）。
     ・1手ごとに杵（きね）がドン！とつく（mochi-kine.js。杵・臼・飛び散るお餅・衝撃波・音はそちら）。
       お餅のへこみ・盛り上がり・波・杵にくっついて伸びる形は、このファイルのシェーダーで描く。
       杵の通り道が画面に入るよう、そのあいだだけカメラを少し引いて下にずらす（fitCamera）。
       mochi-kine.js を読み込まなければ、杵なしのお餅キューブに戻る。
     ・手数が増えるほど、お餅が変わる（CFG.STAGE_MOVES 手ごと。最後まで行ったら最初へ）
         白餅 → 焼き餅 → よもぎ餅 → 紅白餅 → ネオン餅（ほんのり発光）
       焼き餅のあいだは焼き目がつき、てっぺんがどんどんぷくーっとふくらんで、泡もはじける。
       手を止めると、ゆっくりしぼむ。
     ・画面の札（左上のお餅の名前・始まりの一言）は出さない。お餅の見た目だけで伝える。

   しくみ
     ・★ 元のマス（cubies）の材質・形・位置には触らない。揃った判定 isCubeSolved が材質の色を、
       指の当たり判定が元の形を見ているため。元のマスは material.visible=false で見えなくするだけ。
     ・見た目は、マスの子に「お餅のかけら」と「ステッカー」を足して描く（一緒に回る）。
       お餅の形への変形は頂点シェーダーで行う（onBeforeCompile）。
         キューブ自身の座標 → 立方体を球に写す式 → キューブの向き・揺れを戻して画面の座標 →
         画面の上下方向に縦長へ伸ばす（上 CFG.TOP、下 CFG.BOTTOM、横 CFG.SIDE）
       伸びるお餅の糸だけは、同じ式を JS でも計算して両端を決める（warpPoint）。
     ・止めるときは足したものを全部外し、元のマスを見えるように戻す（揃った演出の前に）。
     ・動きを減らす設定: 形は変える（最初から縦長）が、揺れ・糸・泡は出さない。

   入口（ranked.js が呼ぶ。index.html が init で three.js の部品を渡す）
     Mochi.init({ THREE, scene, camera, cubeGroup, cubies })  … 3D の準備ができたときに1回
     Mochi.start({ practice })   … 始める（ランク戦ではシャッフルの直後）
     Mochi.turn(cfg)             … 1手回したとき（RankedHook.onTurn から。回る前に呼ばれる）
     Mochi.stop({ restored })    … 終わり。その場で元のキューブに戻す
     Mochi.isOn() / Mochi.joke() / Mochi.text(key)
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
    // --- お餅の形（キューブ全体） ---
    BALL: 1.3,           // 丸めたときの大きさ（キューブの面の真ん中までを 1 として）
    SIDE: 1.0,           // 横の幅
    TOP: 1.3,            // 上へのふくらみ（縦長の度合い）
    BOTTOM: 0.86,        // 下側（網に当たって少し平たい）
    PUFF_TOP: 0.32,      // 焼き餅のあいだ、てっぺんがさらにふくらむ最大量
    PUFF_PER_TURN: 0.022,
    MORPH_MS: 900,       // 立方体 → お餅に変わる時間（もっちーん）
    PIECE_ROUND: 6,      // かけらの角の丸さ（小さいほど丸い）
    PIECE_SIZE: 0.95,    // かけらの大きさ（すき間＝お餅の切れ目の太さが決まる）
    CORE_SHADE: 0.8,     // 切れ目から見える中身の暗さ
    // --- ステッカー ---
    STICKER: 0.8,        // 面の幅に対するステッカーの大きさ
    STICKER_RIM: 0.09,   // ステッカーのふちの暗い線
    // --- もちっ（全体のバネ） ---
    SQUASH: 0.1,         // 1手でつぶれる量（回した軸の向き）
    BULGE: 0.05,         // そのぶん横にふくらむ量
    SPRING_HZ: 2.6,
    DAMPING: 0.3,
    MAX_WOBBLE: 0.16,
    // --- 餅つき（杵そのものの設定は mochi-kine.js の CFG） ---
    KINE: true,          // 1手ごとに杵でつく
    HEAD_ROOM: 0.22,     // 杵が見えるように、お餅の上にあけておく高さ（表示領域の高さに対して）
    FOOT_ROOM: 0.085,    // 臼が見えるように、下にあけておく高さ
    TURN_WOBBLE: 0.45,   // 杵があるときの、回した向きへの揺れの強さ（0〜1。つぶれは杵が受け持つ）
    BODY_LIGHT: 0.8,     // お餅の明るさ（1 だと光が飛んで、丸みが見えない）
    // --- みょーん（伸びるお餅の糸） ---
    STRANDS: 3,          // 1手で伸びる糸の数（境目1つあたり）
    STRAND_R: 0.09,      // 糸の太さ（伸び始め）
    STRAND_SNAP: 3.0,    // ここまで伸びたら切れる
    STRAND_STRETCH: 300, // 糸の先が回ったマスに追いつくまでの時間（回す動き自体は0.1秒なので、遅れてみょーんと伸びる）
    STRAND_LIFE: 560,    // この時間（ミリ秒）で「ぷちっ」
    // --- お餅の移り変わり ---
    STAGE_MOVES: 18,
    FADE_MS: 650,
    TOAST: true,
    // --- ぷくっと泡（焼き餅） ---
    BUBBLE_CHANCE: 0.4,
    BUBBLE_MAX: 2,
    BUBBLE_SIZE: 0.22
  };
  // body = お餅の色。紅白餅は1つおきに紅と白。tint/k = ステッカーを少しだけ寄せる色と強さ
  const STAGES = [
    { key: 'moStage1', dot: '#fff7ea', tint: 0xfff7ea, k: 0.12, body: [0xf2ede4], glow: 0 },
    { key: 'moStage2', dot: '#e0a052', tint: 0xe2a45a, k: 0.08, body: [0xf3e6cf], glow: 0, toast: true },
    { key: 'moStage3', dot: '#8fbf6e', tint: 0xa8cf8a, k: 0.08, body: [0x8fb672], glow: 0 },
    { key: 'moStage4', dot: '#ff8fa6', tint: 0xffc2cf, k: 0.08, body: [0xf4efe8, 0xe8798c], glow: 0 },
    { key: 'moStage5', dot: '#7ff6ff', tint: 0xffffff, k: 0.02, body: [0xf6f2ff], glow: 0.34, neon: true }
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
    // ぷちっ（伸びたお餅が切れた）
    snap: function () { blip('sine', 700, 1400, 0, 0.003, 0.05, 0.05); puffNoise(0, 0.05, 0.04, 3200); },
    // もっちーん（始まり）
    start: function () { blip('sine', 220, 440, 0, 0.02, 0.14, 0.25); blip('triangle', 660, 520, 0.18, 0.01, 0.06, 0.3); }
  };


  /* ======================================================= three.js の部品 == */
  let T = null, scene = null, camera = null, cubeGroup = null, cubies = null, applyView = null;
  function init(opts) {
    opts = opts || {};
    T = opts.THREE || global.THREE || null;
    scene = opts.scene || null;
    camera = opts.camera || null;
    cubeGroup = opts.cubeGroup || null;
    cubies = opts.cubies || null;
    applyView = opts.applyView || null;
  }
  function ready() { return !!(T && cubeGroup && cubies); }

  /* ============================================================== 状態 == */
  let on = false, practice = false, raf = 0, lastNow = 0, t0 = 0;
  let moves = 0, stage = 0, fromStage = 0, fadeT0 = 0;
  const sp = [0, 0, 0], sv = [0, 0, 0];     // もちっ（軸ごとのバネ）
  let puffTop = 0, puffShown = 0;           // 焼き餅のてっぺんのふくらみ
  let baseScale = null;
  let saved = [], savedFor = null;          // マスごとに足したもの
  let core = null;                          // 切れ目から見えるお餅の中身
  let strands = [];                         // みょーん
  let bubbles = [];
  let els = null;
  let prevSceneHook = null;
  let kine = null, viewK = 0;               // 杵（mochi-kine.js）と、カメラの引き具合（0〜1）
  const AX = { x: 0, y: 1, z: 2 };

  /* ===================================================== お餅への変形 == */
  // シェーダーと JS で同じ値を使う
  let U = null;
  function makeUniforms() {
    U = {
      uCube: { value: new T.Matrix4() }, uCubeInv: { value: new T.Matrix4() },
      uCenter: { value: new T.Vector3() }, uK: { value: 0 },
      uBall: { value: 1.5 * CFG.BALL }, uSt: { value: new T.Vector3(1, 1, 1) }, uBot: { value: 1 }
    };
    addPound(U);
  }
  // 餅つきの変形に使う値（杵の位置・へこみ・波・揺れ・影）
  function addPound(UU) {
    UU.uHit = { value: new T.Vector4(0, 0, 0, 0) };    // x,z=つく場所、y=てっぺんの高さ、w=杵の影の濃さ
    UU.uDent = { value: new T.Vector2(0, 0.6) };       // へこみの深さ（マイナスなら引っぱられて伸びる）、広さ
    UU.uRip = { value: new T.Vector2(9, 0) };          // 波：ついてからの秒、強さ
    UU.uShk = { value: new T.Vector3() };              // 揺れ
  }
  function setPound(UU, o, topY) {
    UU.uHit.value.set(o.hit.x, topY, o.hit.z, o.shadow);
    UU.uDent.value.set(o.dent, o.dentR);
    UU.uRip.value.set(o.ripT, o.ripA);
    UU.uShk.value.copy(o.shake);
  }
  const GLSL_HEAD = [
    'uniform mat4 uCube; uniform mat4 uCubeInv; uniform vec3 uCenter; uniform float uK; uniform float uBall;',
    'uniform vec3 uSt; uniform float uBot;',
    'uniform vec4 uHit; uniform vec2 uDent; uniform vec2 uRip; uniform vec3 uShk; varying float vMoSh;',
    // 杵のへこみ（ふちは盛り上がる）／杵にくっついて持ち上がる山。r=つく場所からの横の距離
    'float moDent(float r){ float q = r / uDent.y;',
    '  if (uDent.x >= 0.0) return -uDent.x * exp(-q*q*q*q) + uDent.x * 0.34 * exp(-pow((q - 1.55) / 0.42, 2.0));',
    '  return -uDent.x * exp(-pow(q, 1.35) * 1.5); }',
    // 立方体 [-1,1]^3 を球へ写す（面の真ん中は動かさず、角を内側へ寄せる）
    'vec3 moBall(vec3 p){ vec3 q=p*p; return vec3(',
    '  p.x*sqrt(max(0.0,1.0-q.y*0.5-q.z*0.5+q.y*q.z/3.0)),',
    '  p.y*sqrt(max(0.0,1.0-q.z*0.5-q.x*0.5+q.z*q.x/3.0)),',
    '  p.z*sqrt(max(0.0,1.0-q.x*0.5-q.y*0.5+q.x*q.y/3.0))); }'
  ].join('\n');
  const GLSL_PROJECT = [
    'vec4 moW = modelMatrix * vec4(transformed, 1.0);',
    'vec3 moL = (uCubeInv * moW).xyz;',
    '#ifdef MOCHI_CORE',
    'vec3 moB = moL; vec3 moBN = normalize(moL + 1e-5);',
    '#else',
    'vec3 moB = moBall(clamp(moL / 1.5, -1.0, 1.0)) * uBall;',
    'vec3 moBN = normalize(moB + 1e-5);',
    '#endif',
    'vec3 moM = mix(moL, moB, uK);',
    'vec4 moW2 = uCube * vec4(moM, 1.0);',
    'vec3 moD = moW2.xyz - uCenter;',
    'vec3 moS = mix(vec3(1.0), vec3(uSt.x, moD.y > 0.0 ? uSt.y : uBot, uSt.z), uK);',
    'moW2.xyz = uCenter + moD * moS;',
    'vec2 moH = moW2.xz - uHit.xz; float moR = length(moH); vec2 moHd = moH / max(moR, 1e-4);',
    'float moUp = smoothstep(0.15, 1.3, moW2.y - uCenter.y) * uK;',
    // つく所の下の表面は、丸みごと平らに押される
    'float moRise = moDent(moR);',
    'float moSl = (moDent(moR + 0.05) - moDent(max(0.0, moR - 0.05))) / 0.1;',
    // 表面を伝わる波
    'float moDs = moR + max(0.0, uHit.y - moW2.y) * 0.75; float moPh = moDs - uRip.x * 9.0;',
    'float moWv = uRip.y * exp(-uRip.x * 5.5) * exp(-moPh * moPh * 1.6) * cos(moPh * 4.5) * uK;',
    'vec3 moOut = normalize(moW2.xyz - uCenter + vec3(1e-5));',
    'vMoSh = clamp(uHit.w * exp(-moR * moR * 1.7) * moUp + max(0.0, uDent.x) * 0.55 * exp(-pow(moR / uDent.y, 4.0)) * moUp, 0.0, 0.75);',
    'moW2.y += moRise * moUp; moW2.xyz += moOut * moWv + uShk;',
    'vec4 mvPosition = viewMatrix * moW2;',
    'gl_Position = projectionMatrix * mvPosition;',
    // 光の当たり方：元の面の向きと、ふくらんだお餅の表面の向きを混ぜる（つるんと丸く見える）
    'vec3 moNL = normalize(mat3(uCubeInv) * (mat3(modelMatrix) * objectNormal));',
    '#ifdef MOCHI_CORE',
    'vec3 moNB = moBN;',
    '#else',
    'vec3 moNB = normalize(mix(moNL, moBN, 0.55 * uK));',
    '#endif',
    'vec3 moNW = normalize(mat3(uCube) * moNB);',
    'moNW = normalize(moNW / moS);',
    'moNW = normalize(moNW + vec3(-moSl * moHd.x, 0.0, -moSl * moHd.y) * moUp * 0.8 - moOut * moWv * 2.0);',
    'transformedNormal = normalize(mat3(viewMatrix) * moNW);',
    'vNormal = transformedNormal;'
  ].join('\n');
  // kind: 'core'（切れ目から見える中身）/ 'body'（お餅）/ 'patch'（ステッカー）
  // 光は1ピクセルごとに計算して、つきたてのしっとりしたツヤを出す。お餅は、ふちが光を通して明るく見えるようにする
  function warpMat(params, kind) { return warpMatWith(U, params, kind); }
  function warpMatWith(UU, params, kind) {
    const sticker = kind === 'patch';
    const m = new T.MeshPhongMaterial(Object.assign({ specular: sticker ? 0x2a2a2a : 0x34312b, shininess: sticker ? 60 : 30 }, params));
    // ステッカーのすぐ下のお餅が、点々に透けて見えないように、奥行きを少しだけ手前にする
    if (sticker) { m.polygonOffset = true; m.polygonOffsetFactor = -3; m.polygonOffsetUnits = -6; }
    m.onBeforeCompile = function (sh) {
      Object.keys(UU).forEach(function (k) { sh.uniforms[k] = UU[k]; });
      sh.vertexShader = (kind === 'core' ? '#define MOCHI_CORE\n' : '') + GLSL_HEAD + '\n' +
        sh.vertexShader.replace('#include <project_vertex>', GLSL_PROJECT);
      sh.fragmentShader = 'varying float vMoSh;\n' + sh.fragmentShader
        .replace('#include <color_fragment>', '#include <color_fragment>\n diffuseColor.rgb *= ' + (sticker ? '1.0' : CFG.BODY_LIGHT.toFixed(3)) + ' * (1.0 - vMoSh);')
        .replace('gl_FragColor = vec4( outgoingLight, diffuseColor.a );', (sticker ? '' :
          'float moRim = pow(1.0 - clamp(dot(normalize(vNormal), normalize(vViewPosition)), 0.0, 1.0), 2.6); outgoingLight += diffuseColor.rgb * vec3(1.0, 0.93, 0.82) * moRim * 0.42 + diffuseColor.rgb * vec3(0.13, 0.095, 0.05);') +
          ' gl_FragColor = vec4( outgoingLight, diffuseColor.a );');
    };
    m.customProgramCacheKey = function () { return 'mochi-' + (kind || 'body'); };
    return m;
  }
  // 糸の両端用：シェーダーと同じ計算を JS で（世界の座標 → お餅の上の世界の座標）
  function warpPoint(world, out) {
    const k = U.uK.value;
    const L = out.copy(world).applyMatrix4(U.uCubeInv.value);
    const ball = (function (p) {
      const x = Math.max(-1, Math.min(1, p.x / 1.5)), y = Math.max(-1, Math.min(1, p.y / 1.5)), z = Math.max(-1, Math.min(1, p.z / 1.5));
      const qx = x * x, qy = y * y, qz = z * z, B = U.uBall.value;
      return [x * Math.sqrt(Math.max(0, 1 - qy / 2 - qz / 2 + qy * qz / 3)) * B,
              y * Math.sqrt(Math.max(0, 1 - qz / 2 - qx / 2 + qz * qx / 3)) * B,
              z * Math.sqrt(Math.max(0, 1 - qx / 2 - qy / 2 + qx * qy / 3)) * B];
    })(L);
    L.set(L.x + (ball[0] - L.x) * k, L.y + (ball[1] - L.y) * k, L.z + (ball[2] - L.z) * k);
    L.applyMatrix4(U.uCube.value);
    const c = U.uCenter.value, st = U.uSt.value;
    const dy = L.y - c.y;
    const sy = 1 + ((dy > 0 ? st.y : U.uBot.value) - 1) * k;
    L.set(c.x + (L.x - c.x) * (1 + (st.x - 1) * k), c.y + dy * sy, c.z + (L.z - c.z) * (1 + (st.z - 1) * k));
    // 杵のへこみ（シェーダーの moDent と同じ式）と揺れ
    const D = U.uDent.value, hq = Math.hypot(L.x - U.uHit.value.x, L.z - U.uHit.value.z) / D.y;
    const rise = D.x >= 0 ? -D.x * Math.exp(-hq * hq * hq * hq) + D.x * 0.34 * Math.exp(-Math.pow((hq - 1.55) / 0.42, 2)) : -D.x * Math.exp(-Math.pow(hq, 1.35) * 1.5);
    const uq = Math.max(0, Math.min(1, (L.y - c.y - 0.15) / 1.15));
    L.y += rise * uq * uq * (3 - 2 * uq) * k;
    return L.add(U.uShk.value);
  }
  function updateUniforms() {
    if (!U || !cubeGroup) return;
    cubeGroup.updateMatrixWorld(true);
    U.uCube.value.copy(cubeGroup.matrixWorld);
    U.uCubeInv.value.copy(cubeGroup.matrixWorld).invert();
    U.uCenter.value.setFromMatrixPosition(cubeGroup.matrixWorld);
  }

  /* ========================================================== かけらの形 == */
  let pieceGeo = null, patchGeos = null, coreGeo = null, rimTex = null, toastTex = null, strandGeo = null, bubbleGeo = null;
  // 角を少し丸めた立方体（細かく分割してあるので、お餅の形に曲げてもなめらか）
  function roundBox(n, size, seg) {
    const H = size / 2;
    const g = new T.BoxGeometry(1, 1, 1, seg, seg, seg);
    const pos = g.attributes.position, nor = g.attributes.normal;
    for (let i = 0; i < pos.count; i++) {
      const a = [pos.getX(i) * 2, pos.getY(i) * 2, pos.getZ(i) * 2];
      const t = Math.pow(Math.pow(Math.abs(a[0]), n) + Math.pow(Math.abs(a[1]), n) + Math.pow(Math.abs(a[2]), n), -1 / n);
      const q = [a[0] * t, a[1] * t, a[2] * t];
      const nn = q.map(function (x) { return Math.sign(x) * Math.pow(Math.abs(x), n - 1); });
      const L = Math.hypot(nn[0], nn[1], nn[2]) || 1;
      pos.setXYZ(i, q[0] * H, q[1] * H, q[2] * H);
      nor.setXYZ(i, nn[0] / L, nn[1] / L, nn[2] / L);
    }
    g.computeBoundingSphere();
    return g;
  }
  // 面ごとのステッカー（角丸の四角を、かけらの表面に沿わせて少し浮かせる）
  function buildPatchGeos() {
    const n = CFG.PIECE_ROUND, H = CFG.PIECE_SIZE / 2 * 1.008, P = CFG.STICKER, seg = 8;
    const out = [];
    for (let face = 0; face < 6; face++) {
      const k = face >> 1, sg = face % 2 === 0 ? 1 : -1;
      const u = (k + 1) % 3, v = (k + 2) % 3;
      const posA = [], norA = [], uvA = [], idx = [];
      for (let j = 0; j <= seg; j++) {
        for (let i = 0; i <= seg; i++) {
          const s0 = i / seg * 2 - 1, t0 = j / seg * 2 - 1;
          const a = [0, 0, 0];
          a[k] = sg;
          a[u] = s0 * P * (0.55 + 0.45 * Math.sqrt(1 - t0 * t0 / 2));
          a[v] = t0 * P * (0.55 + 0.45 * Math.sqrt(1 - s0 * s0 / 2));
          const t = Math.pow(Math.pow(Math.abs(a[0]), n) + Math.pow(Math.abs(a[1]), n) + Math.pow(Math.abs(a[2]), n), -1 / n);
          const q = [a[0] * t, a[1] * t, a[2] * t];
          const nn = q.map(function (x) { return Math.sign(x) * Math.pow(Math.abs(x), n - 1); });
          const L = Math.hypot(nn[0], nn[1], nn[2]) || 1;
          posA.push(q[0] * H, q[1] * H, q[2] * H);
          norA.push(nn[0] / L, nn[1] / L, nn[2] / L);
          uvA.push(i / seg, j / seg);
        }
      }
      for (let j = 0; j < seg; j++) {
        for (let i = 0; i < seg; i++) {
          const a0 = j * (seg + 1) + i, a1 = a0 + 1, b0 = a0 + seg + 1, b1 = b0 + 1;
          if (sg > 0) idx.push(a0, a1, b1, a0, b1, b0);
          else idx.push(a0, b1, a1, a0, b0, b1);
        }
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(posA, 3));
      g.setAttribute('normal', new T.Float32BufferAttribute(norA, 3));
      g.setAttribute('uv', new T.Float32BufferAttribute(uvA, 2));
      g.setIndex(idx);
      g.computeBoundingSphere();
      out.push(g);
    }
    return out;
  }
  function buildRim() {
    const c = document.createElement('canvas');
    c.width = c.height = 128;
    const g = c.getContext('2d');
    g.fillStyle = '#2a2521'; g.fillRect(0, 0, 128, 128);
    const m = Math.round(128 * CFG.STICKER_RIM), r = 26;
    g.fillStyle = '#fff';
    g.beginPath();
    g.moveTo(m + r, m); g.lineTo(128 - m - r, m); g.quadraticCurveTo(128 - m, m, 128 - m, m + r);
    g.lineTo(128 - m, 128 - m - r); g.quadraticCurveTo(128 - m, 128 - m, 128 - m - r, 128 - m);
    g.lineTo(m + r, 128 - m); g.quadraticCurveTo(m, 128 - m, m, 128 - m - r);
    g.lineTo(m, m + r); g.quadraticCurveTo(m, m, m + r, m); g.fill();
    return new T.CanvasTexture(c);
  }

  // マスの大きさ（scale）の上限。お餅どうしが重ならない（一辺が 1 を超えない）ように
  // 焼き目：白地に、きつね色のまだら・こげの粒。お餅の色に掛け算される
  function buildToast() {
    const list = [];
    for (let v = 0; v < 6; v++) {
      const c = document.createElement('canvas');
      c.width = c.height = 128;
      const g = c.getContext('2d');
      g.fillStyle = '#fff'; g.fillRect(0, 0, 128, 128);
      const R = function (a, b) { return a + Math.random() * (b - a); };
      // ふちに寄ったまだら（網に当たっていたところ）
      for (let i = 0; i < 9; i++) {
        const edge = Math.random() < 0.7;
        const side = Math.floor(Math.random() * 4);
        let x = R(14, 114), y = R(14, 114);
        if (edge) { if (side === 0) x = R(4, 30); else if (side === 1) x = R(98, 124); else if (side === 2) y = R(4, 30); else y = R(98, 124); }
        const r = R(10, 26);
        const gr = g.createRadialGradient(x, y, 0, x, y, r);
        gr.addColorStop(0, 'rgba(176,96,30,' + R(0.5, 0.78).toFixed(2) + ')');
        gr.addColorStop(0.45, 'rgba(214,146,70,' + R(0.3, 0.5).toFixed(2) + ')');
        gr.addColorStop(1, 'rgba(240,200,140,0)');
        g.fillStyle = gr;
        g.save(); g.translate(x, y); g.rotate(R(0, Math.PI)); g.scale(R(1, 1.8), 1); g.translate(-x, -y);
        g.beginPath(); g.arc(x, y, r, 0, Math.PI * 2); g.fill(); g.restore();
      }
      // こげの粒
      for (let i = 0; i < 70; i++) {
        g.fillStyle = 'rgba(120,64,20,' + R(0.08, 0.3).toFixed(2) + ')';
        g.beginPath(); g.arc(R(0, 128), R(0, 128), R(0.6, 1.8), 0, Math.PI * 2); g.fill();
      }
      const tex = new T.CanvasTexture(c);
      list.push(tex);
    }
    return list;
  }

  function setToast(onOff) {
    onOff = !!(onOff && CFG.TOAST);
    if (onOff && !toastTex) toastTex = buildToast();
    saved.forEach(function (s) {
      if (!s.body) return;
      const want = onOff ? toastTex[s.idx % toastTex.length] : null;
      if (s.body.mat.map !== want) { s.body.mat.map = want; s.body.mat.needsUpdate = true; }
    });
  }

  /* ================================================ マスにお餅を重ねる == */
  // ★ 元のマスの材質の色・形には触らない（見えなくするだけ）
  function attach() {
    detach();
    savedFor = cubies.slice();
    cubies.forEach(function (mesh, idx) {
      const p = mesh.userData && mesh.userData.initPos;
      const list = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
      const mats = list.map(function (m, i) {
        if (!m || !m.color) return null;
        let face = false;
        if (p) { const v = [p.x, p.y, p.z][i >> 1]; face = (i % 2 === 0) ? v === 1 : v === -1; }
        return { m: m, visible: m.visible, face: face };
      });
      const bmat = warpMat({ color: STAGES[stage].body[idx % STAGES[stage].body.length] }, 'body');
      const bmesh = new T.Mesh(pieceGeo, bmat);
      bmesh.frustumCulled = false;
      mesh.add(bmesh);
      const patches = [];
      mats.forEach(function (e, i) {
        if (!e || !e.face) return;
        const color = e.m.color.getHex();
        const pm = warpMat({ color: color, map: rimTex }, 'patch');
        const pmesh = new T.Mesh(patchGeos[i], pm);
        pmesh.frustumCulled = false;
        mesh.add(pmesh);
        patches.push({ mesh: pmesh, mat: pm, color: color });
      });
      mats.forEach(function (e) { if (e) e.m.visible = false; });
      saved.push({ mesh: mesh, mats: mats, body: { mesh: bmesh, mat: bmat }, patches: patches, idx: idx });
    });
    setToast(!!STAGES[stage].toast);
  }
  function detach() {
    saved.forEach(function (s) {
      s.mats.forEach(function (e) { if (e) e.m.visible = e.visible !== false; });
      const parts = (s.patches || []).slice();
      if (s.body) parts.push(s.body);
      parts.forEach(function (pt) { if (pt.mesh.parent) pt.mesh.parent.remove(pt.mesh); pt.mat.dispose(); });
    });
    saved = []; savedFor = null;
  }
  function meshesChanged() {
    if (!savedFor || savedFor.length !== cubies.length) return true;
    for (let i = 0; i < cubies.length; i++) if (savedFor[i] !== cubies[i]) return true;
    return false;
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
    cA.setHex(S0.tint).lerp(cB.setHex(S1.tint), f);
    const glow = (S0.glow + (S1.glow - S0.glow) * f) * ((S1.neon || S0.neon) && !R ? 0.78 + 0.22 * Math.sin(now / 260) : 1);
    saved.forEach(function (s) {
      const n = s.idx;
      cC.setHex(S0.body[n % S0.body.length]).lerp(cD.setHex(S1.body[n % S1.body.length]), f);
      if (s.body) { s.body.mat.color.copy(cC); s.body.mat.emissive.setHex(0).lerp(cC, glow * 0.25); }
      s.patches.forEach(function (pt) {
        pt.mat.color.setHex(pt.color).lerp(cA, k);
        if (glow > 0.001) pt.mat.emissive.setHex(pt.color).multiplyScalar(glow); else pt.mat.emissive.setHex(0);
      });
    });
    if (core) {
      cC.setHex(S0.body[0]).lerp(cD.setHex(S1.body[0]), f).multiplyScalar(CFG.CORE_SHADE);
      core.material.color.copy(cC);
      core.material.emissive.setHex(0).lerp(cC, glow * 0.4);
    }

  }

  /* ========================================================= 形を動かす == */
  function shape(now, dt) {
    const R = reduced();
    // もっちーん（立方体 → お餅）。少し行きすぎてから戻る
    let u = Math.min(1, (now - t0) / (R ? 1 : CFG.MORPH_MS));
    const back = 1.70158;
    const k = R ? 1 : 1 + (back + 1) * Math.pow(u - 1, 3) + back * Math.pow(u - 1, 2);
    U.uK.value = Math.max(0, k);
    // 焼き餅のあいだは、てっぺんがぷくーっ。ほかのお餅になったり手を止めたりすると、ゆっくりしぼむ
    const target = STAGES[stage].toast ? puffTop : 0;
    puffShown += (target - puffShown) * Math.min(1, dt * 2.2);
    if (!STAGES[stage].toast) puffTop *= Math.exp(-dt / 2);
    else puffTop *= Math.exp(-dt / 9);
    U.uSt.value.set(CFG.SIDE, CFG.TOP + puffShown, CFG.SIDE);
    U.uBot.value = CFG.BOTTOM;
    // 中身の球は、立方体のあいだは小さくしておく（変わり始めに、立方体から飛び出して見えないように）
    if (core) core.scale.setScalar(1.5 * (0.9 + (CFG.BALL * 0.955 - 0.9) * Math.max(0, Math.min(1, k))));
    if (kine) {
      // 杵がつく（つぶれた分だけ横へふくらむ。底は臼にのっているので動かない）
      const topH = 1.5 * CFG.BALL * (CFG.TOP + puffShown);
      kine.tick(now, dt, { center: U.uCenter.value, top: topH, k: Math.max(0, Math.min(1, k)), color: STAGES[stage].body[0] });
      const q = kine.out.squash;
      U.uSt.value.set(CFG.SIDE * (1 + q * 0.6), (CFG.TOP + puffShown) * (1 - q), CFG.SIDE * (1 + q * 0.6));
      setPound(U, kine.out, U.uCenter.value.y + topH * (1 - q));
      // カメラを、杵が見える位置へなめらかに引く
      const v = Math.max(0, Math.min(1, k));
      if (v !== viewK && applyView) { viewK = v; applyView(); }
    }

    // もちっ（全体のバネ）
    const w = 2 * Math.PI * CFG.SPRING_HZ, z = CFG.DAMPING;
    let left = Math.min(dt, 0.1);
    while (left > 0) {
      const h = Math.min(left, 1 / 120);
      for (let a = 0; a < 3; a++) {
        sv[a] += (-w * w * sp[a] - 2 * z * w * sv[a]) * h;
        sp[a] += sv[a] * h;
        if (sp[a] > CFG.MAX_WOBBLE) { sp[a] = CFG.MAX_WOBBLE; sv[a] = Math.min(0, sv[a]); }
        if (sp[a] < -CFG.MAX_WOBBLE) { sp[a] = -CFG.MAX_WOBBLE; sv[a] = Math.max(0, sv[a]); }
      }
      left -= h;
    }
    if (R) { sp[0] = sp[1] = sp[2] = 0; }
    cubeGroup.scale.set(baseScale.x * (1 + sp[0]), baseScale.y * (1 + sp[1]), baseScale.z * (1 + sp[2]));
  }

  /* ============================================ 杵が見えるようにカメラを合わせる == */
  // index.html の placeCameraFor() が、いつもの位置にカメラを置いた直後に呼ぶ。
  // お餅が「上は HEAD_ROOM、下は FOOT_ROOM をあけた範囲」に入るまで引いて、縦の位置をずらす。
  // ずらし方はヘルプ表示と同じ setViewOffset なので、指の当たり判定もそのまま合う
  let fitPts = null, _fv = null;
  function fitCamera(cam, W, H, look) {
    if (!on || !kine || viewK <= 0 || !W || !H) return;
    if (!fitPts) {
      fitPts = []; _fv = new T.Vector3();
      const R = 1.5 * CFG.BALL;
      for (let i = 0; i < 7; i++) for (let j = 0; j < 12; j++) {
        const la = (i / 6 - 0.5) * Math.PI, lo = j / 12 * Math.PI * 2, y = Math.sin(la);
        fitPts.push(new T.Vector3(Math.cos(la) * Math.cos(lo) * R * CFG.SIDE, y * R * (y > 0 ? CFG.TOP + 0.12 : CFG.BOTTOM), Math.cos(la) * Math.sin(lo) * R * CFG.SIDE));
      }
    }
    const box = function () {
      cam.updateMatrixWorld(true);
      cam.matrixWorldInverse.copy(cam.matrixWorld).invert();
      let y0 = 9, y1 = -9, x1 = 0;
      fitPts.forEach(function (p) {
        _fv.copy(p).project(cam);
        y0 = Math.min(y0, _fv.y); y1 = Math.max(y1, _fv.y); x1 = Math.max(x1, Math.abs(_fv.x));
      });
      return { top: (1 - y1) / 2 * H, bot: (1 - y0) / 2 * H, half: x1 };
    };
    const lo = CFG.HEAD_ROOM * H, hi = (1 - CFG.FOOT_ROOM) * H;
    let b = box(), s = 1;
    for (let i = 0; i < 3; i++) {
      const over = Math.max((b.bot - b.top) / (hi - lo), b.half / 0.86);
      if (over <= 1.002) break;
      s *= over; cam.position.multiplyScalar(over); cam.lookAt(look.x, look.y, look.z); b = box();
    }
    if (viewK < 1 && s > 1) { cam.position.multiplyScalar((1 + (s - 1) * viewK) / s); cam.lookAt(look.x, look.y, look.z); b = box(); }
    const drop = (lo + hi) / 2 - (b.top + b.bot) / 2;
    cam.setViewOffset(W, H, 0, -drop * viewK, W, H);
  }

  /* ===================================================== みょーん（糸） == */
  // 回る列のマスと、隣の列のマスの「境目」に糸の両端をとめる。
  // 両端はそれぞれのマスに貼りつけた点なので、回るにつれて糸が伸び、細くなって、切れる
  function spawnStrands(cfg) {
    if (!CFG.STRANDS || reduced() || !cfg || !cfg.layers || !scene) return;
    const ax = cfg.axis;
    if (cfg.layers.length >= 3) return;                       // 持ち替え（全体）は伸びない
    const layers = cfg.layers;
    // 回る列と、回らない隣の列の境目
    const bounds = [];
    layers.forEach(function (L) {
      [-1, 1].forEach(function (d) {
        const nb = L + d;
        if (nb < -1 || nb > 1 || layers.indexOf(nb) >= 0) return;
        bounds.push({ L: L, nb: nb });
      });
    });
    if (!strandGeo) strandGeo = new T.CylinderGeometry(1, 1, 1, 10, 1, true);
    const camPos = camera ? camera.getWorldPosition(new T.Vector3()) : null;
    updateUniforms();
    bounds.forEach(function (bd) {
      // 境目をはさむ組（外側の列だけ＝表から見える）
      const pairs = [];
      cubies.forEach(function (a) {
        if (Math.abs(a.position[ax] - bd.L) > 0.2) return;
        const others = ['x', 'y', 'z'].filter(function (q) { return q !== ax; });
        if (Math.abs(a.position[others[0]]) < 0.5 && Math.abs(a.position[others[1]]) < 0.5) return; // 真ん中は見えない
        const b = cubies.find(function (c) {
          return Math.abs(c.position[ax] - bd.nb) < 0.2 &&
            Math.abs(c.position[others[0]] - a.position[others[0]]) < 0.2 &&
            Math.abs(c.position[others[1]] - a.position[others[1]]) < 0.2;
        });
        if (!b) return;
        // 境目の点を、外側（表面のほう）へ寄せる
        const mid = new T.Vector3().addVectors(a.position, b.position).multiplyScalar(0.5);
        // 表面（外側の面の高さ）にとめる
        const out = new T.Vector3(); others.forEach(function (q) { out[q] = Math.sign(a.position[q]) * 0.48; });
        mid.add(out);
        const worldMid = mid.clone().applyMatrix4(cubeGroup.matrixWorld);
        if (camPos) {
          const nrm = out.clone().normalize().transformDirection(cubeGroup.matrixWorld);
          if (nrm.dot(camPos.clone().sub(worldMid).normalize()) < 0.15) return;   // 裏側は伸ばさない
        }
        pairs.push({ a: a, b: b, mid: mid });
      });
      for (let i = pairs.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); const t = pairs[i]; pairs[i] = pairs[j]; pairs[j] = t; }
      pairs.slice(0, CFG.STRANDS).forEach(function (pr) {
        const wm = pr.mid.clone().applyMatrix4(cubeGroup.matrixWorld);
        const sidx = cubies.indexOf(pr.a);
        const S = STAGES[stage];
        const hex = S.body[sidx % S.body.length];
        // お餅より少しだけ濃く、ほんのり光らせて、白いお餅の上でも見えるように
        const mat = new T.MeshLambertMaterial({ color: new T.Color(hex).multiplyScalar(0.92), emissive: new T.Color(hex).multiplyScalar(0.12) });
        const segs = [];
        for (let i = 0; i < STRAND_SEGS; i++) {
          const sm = new T.Mesh(strandGeo, mat);
          sm.frustumCulled = false; sm.visible = false;
          scene.add(sm); segs.push(sm);
        }
        strands.push({
          mesh: { material: mat }, segs: segs, a: pr.a, b: pr.b, bodyHex: hex,
          offA: pr.a.worldToLocal(wm.clone()), offB: pr.b.worldToLocal(wm.clone()),
          startW: warpPoint(wm.clone(), new T.Vector3()),
          r0: CFG.STRAND_R * (0.75 + Math.random() * 0.5), t0: performance.now(), snapAt: 0,
          life: CFG.STRAND_LIFE * (0.8 + Math.random() * 0.45)   // 1本ずつ少しずらして切れる
        });
      });
    });
  }
  const _pa = { v: null }, _pb = { v: null };
  const STRAND_SEGS = 10;
  // 糸は、お餅の外へ少しふくらんだ弧（2次ベジェ）にして、真ん中ほど細くする
  function tickStrands(now) {
    if (!strands.length) return;
    if (!_pa.v) {
      _pa.v = new T.Vector3(); _pb.v = new T.Vector3(); _pa.w = new T.Vector3(); _pb.w = new T.Vector3();
      _pa.up = new T.Vector3(0, 1, 0); _pa.d = new T.Vector3(); _pa.c = new T.Vector3(); _pa.o = new T.Vector3();
      _pa.p = []; for (let i = 0; i <= STRAND_SEGS; i++) _pa.p.push(new T.Vector3());
    }
    const scale = cubeGroup.scale.x || 1;
    const center = U.uCenter.value;
    strands = strands.filter(function (st) {
      const age = now - st.t0;
      st.a.updateMatrixWorld(true); st.b.updateMatrixWorld(true);
      const A = warpPoint(st.a.localToWorld(_pa.v.copy(st.offA)), _pa.w);
      // 糸の先は、回ったマスに少し遅れて追いつく（みょーん）
      const e = Math.min(1, age / CFG.STRAND_STRETCH);
      A.lerpVectors(st.startW, A, 1 - Math.pow(1 - e, 2.2));
      const B = warpPoint(st.b.localToWorld(_pb.v.copy(st.offB)), _pb.w);
      const len = _pa.d.subVectors(B, A).length();
      if (!st.snapAt && (len > CFG.STRAND_SNAP * scale || age > st.life)) { st.snapAt = now; SND.snap(); }
      let q = 0;
      if (st.snapAt) {
        q = (now - st.snapAt) / 160;
        if (q >= 1) { st.segs.forEach(function (m) { scene.remove(m); }); st.mesh.material.dispose(); return false; }
      }
      // 弧の頂点：両端の真ん中から、お餅の中心と反対へ押し出す
      const mid = _pa.c.addVectors(A, B).multiplyScalar(0.5);
      const outward = _pa.o.subVectors(mid, center);
      const ol = outward.length() || 1;
      // 球の表面に沿う弧より高く持ち上げる（表面に埋もれないように。伸びるほど大きな弧）
      mid.addScaledVector(outward, (len * 0.62 + 0.06 * scale) / ol);
      for (let i = 0; i <= STRAND_SEGS; i++) {
        const t = i / STRAND_SEGS, u = 1 - t;
        _pa.p[i].set(0, 0, 0).addScaledVector(A, u * u).addScaledVector(mid, 2 * u * t).addScaledVector(B, t * t);
      }
      // 太さ：伸びるほど細く（体積が同じくらいになるように）、真ん中がいちばん細い
      const base = Math.max(0.032 * scale, st.r0 * scale * Math.min(1.1, Math.sqrt(0.5 / Math.max(0.02, len / scale))));
      st.segs.forEach(function (m, i) {
        const t = (i + 0.5) / STRAND_SEGS;
        // 切れたら、真ん中から消えて両端へ縮む
        if (q > 0 && Math.abs(t - 0.5) < 0.5 * q + 0.08) { m.visible = false; return; }
        const p0 = _pa.p[i], p1 = _pa.p[i + 1];
        const d = _pa.d.subVectors(p1, p0);
        const l = d.length();
        if (l < 1e-5) { m.visible = false; return; }
        const r = base * (1 - 0.55 * Math.sin(Math.PI * t)) * (1 - q * 0.6);
        m.visible = true;
        m.position.addVectors(p0, p1).multiplyScalar(0.5);
        m.quaternion.setFromUnitVectors(_pa.up, d.multiplyScalar(1 / l));
        m.scale.set(r, l * 1.04, r);
      });
      return true;
    });
  }
  function clearStrands() {
    strands.forEach(function (st) { st.segs.forEach(function (m) { if (m.parent) m.parent.remove(m); }); st.mesh.material.dispose(); });
    strands = [];
  }

  /* ============================================================ ぷくっと泡 == */
  function spawnBubble(now) {
    if (!CFG.BUBBLE_CHANCE || bubbles.length >= CFG.BUBBLE_MAX || reduced() || !camera) return;
    if (Math.random() > CFG.BUBBLE_CHANCE) return;
    if (!bubbleGeo) bubbleGeo = new T.SphereGeometry(1, 16, 12);
    const camPos = camera.getWorldPosition(new T.Vector3());
    const q = new T.Quaternion(), wp = new T.Vector3(), n = new T.Vector3(), toCam = new T.Vector3();
    const cands = [];
    saved.forEach(function (s) {
      s.mesh.getWorldQuaternion(q); s.mesh.getWorldPosition(wp);
      s.mats.forEach(function (e, i) {
        if (!e || !e.face) return;
        n.set(0, 0, 0); n.setComponent(i >> 1, i % 2 === 0 ? 1 : -1);
        const local = n.clone();
        n.applyQuaternion(q);
        toCam.copy(camPos).sub(wp).normalize();
        if (n.dot(toCam) > 0.45) cands.push({ mesh: s.mesh, local: local });
      });
    });
    if (!cands.length) return;
    const c = cands[Math.floor(Math.random() * cands.length)];
    const mat = warpMat({ color: 0xfff1dc, emissive: 0x3a2410 }, 'body');
    const m = new T.Mesh(bubbleGeo, mat);
    m.frustumCulled = false;
    m.position.copy(c.local).multiplyScalar(CFG.PIECE_SIZE / 2);
    const off = new T.Vector3(Math.random() - 0.5, Math.random() - 0.5, Math.random() - 0.5).multiplyScalar(0.36);
    off.setComponent(Math.abs(c.local.x) ? 0 : Math.abs(c.local.y) ? 1 : 2, 0);
    m.position.add(off);
    m.scale.setScalar(0.001);
    c.mesh.add(m);
    bubbles.push({ m: m, t0: now, local: c.local, popped: false });
  }
  function tickBubbles(now) {
    bubbles = bubbles.filter(function (b) {
      const t = (now - b.t0) / 1000, S = CFG.BUBBLE_SIZE;
      let s;
      if (t < 0.5) { const u = t / 0.5; s = S * (1 + 0.18 * Math.sin(Math.PI * u)) * (1 - Math.pow(1 - u, 3)); }
      else if (t < 0.78) s = S * (1 + 0.04 * Math.sin((t - 0.5) * 40));
      else if (t < 0.9) { if (!b.popped) { b.popped = true; SND.pop(); } s = S * (1.18 - (t - 0.78) / 0.12 * 1.18); }
      else { removeBubble(b); return false; }
      s = Math.max(0.001, s);
      if (b.local.x) b.m.scale.set(s * 0.62, s, s);
      else if (b.local.y) b.m.scale.set(s, s * 0.62, s);
      else b.m.scale.set(s, s, s * 0.62);
      return true;
    });
  }
  function removeBubble(b) { try { if (b.m.parent) b.m.parent.remove(b.m); b.m.material.dispose(); } catch (e) { /* 済み */ } }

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
    const dt = lastNow ? Math.min(0.1, (now - lastNow) / 1000) : 0;
    lastNow = now;
    if (meshesChanged()) attach();
    shape(now, dt);
    updateUniforms();
    paint(now);
    tickStrands(now);
    tickBubbles(now);
    raf = requestAnimationFrame(loop);
  }

  function start(opts) {
    opts = opts || {};
    if (!ready()) return false;
    if (on) stop();
    on = true;
    practice = !!opts.practice;
    moves = 0; stage = 0; fromStage = 0; fadeT0 = -1e9; puffTop = 0; puffShown = 0;
    sp[0] = sp[1] = sp[2] = 0; sv[0] = sv[1] = sv[2] = 0;
    baseScale = cubeGroup.scale.clone();
    if (!U) makeUniforms();
    if (!pieceGeo) pieceGeo = roundBox(CFG.PIECE_ROUND, CFG.PIECE_SIZE, 6);
    if (!patchGeos) patchGeos = buildPatchGeos();
    if (!coreGeo) coreGeo = new T.SphereGeometry(1, 40, 28);
    if (!rimTex) rimTex = buildRim();
    U.uK.value = 0;
    U.uBall.value = 1.5 * CFG.BALL;
    // 切れ目から見える中身（キューブの子。お餅より少しだけ小さい）
    core = new T.Mesh(coreGeo, warpMat({ color: STAGES[0].body[0] }, 'core'));
    core.scale.setScalar(1.5 * CFG.BALL * 0.955);
    core.frustumCulled = false;
    cubeGroup.add(core);
    attach();
    // 描く直前に、キューブの向き・揺れを読み直す（指で向きを変えている最中もずれないように）
    if (scene) {
      prevSceneHook = scene.onBeforeRender;
      scene.onBeforeRender = function () {
        if (prevSceneHook) prevSceneHook.apply(this, arguments);
        if (on) updateUniforms();
      };
    }
    // 画面の札（始まりの一言・左上のお餅の名前）は出さない（ユーザーの判断。12/16）。
    // 出したくなったら buildDom(); showStage(false); と、els.say に moStart1〜3 を入れる処理を戻す
    SND.start();
    viewK = 0;
    kine = CFG.KINE && global.MochiKine && scene && camera && !reduced()
      ? global.MochiKine.create(T, { scene: scene, camera: camera, onSnap: SND.snap }) : null;
    updateUniforms();
    t0 = performance.now();
    lastNow = 0;
    raf = requestAnimationFrame(loop);
    return true;
  }

  function turn(cfg) {
    if (!on) return;
    const now = performance.now();
    if (meshesChanged()) attach();
    moves++;
    const a = cfg && AX[cfg.axis] !== undefined ? AX[cfg.axis] : 1;
    const w = 2 * Math.PI * CFG.SPRING_HZ;
    const kick = (cfg && cfg.layers && cfg.layers.length > 1) ? 1.25 : 1;
    if (!reduced()) {
      for (let i = 0; i < 3; i++) {
        if (i === a) sv[i] -= CFG.SQUASH * kick * w * (kine ? CFG.TURN_WOBBLE : 1);
        else sv[i] += CFG.BULGE * kick * w * (kine ? CFG.TURN_WOBBLE : 1);
      }
    }
    spawnStrands(cfg);
    const next = Math.floor(moves / CFG.STAGE_MOVES) % STAGES.length;
    // 杵でドン！ お餅の種類が変わる手は、2本同時の「大つき」
    if (kine) kine.hit({ big: next !== stage, stage: next });
    if (next !== stage) {
      fromStage = stage; stage = next; fadeT0 = now;
      setToast(!!STAGES[stage].toast);
      showStage(true);
      SND.stage();
    }
    if (STAGES[stage].toast) {
      puffTop = Math.min(CFG.PUFF_TOP, puffTop + CFG.PUFF_PER_TURN);
      spawnBubble(now);
    }
  }

  function stop(opts) {
    if (raf) cancelAnimationFrame(raf);
    raf = 0;
    const wasOn = on;
    on = false;
    practice = false;
    clearStrands();
    bubbles.forEach(removeBubble);
    bubbles = [];
    detach();
    if (kine) { kine.dispose(); kine = null; }
    if (U && U.uDent) { U.uDent.value.set(0, 0.6); U.uRip.value.set(9, 0); U.uShk.value.set(0, 0, 0); U.uHit.value.set(0, 0, 0, 0); }
    if (wasOn && viewK > 0 && applyView) { viewK = 0; applyView(); }
    if (core) { if (core.parent) core.parent.remove(core); core.material.dispose(); core = null; }
    if (scene && prevSceneHook !== null) { scene.onBeforeRender = prevSceneHook; prevSceneHook = null; }
    if (wasOn && cubeGroup && baseScale) cubeGroup.scale.copy(baseScale);
    baseScale = null;
    removeDom();
    return !!(opts && opts.restored && wasOn);
  }

  /* ============================================== 解き方の再生（ranked-replay.js）用 == */
  // 再生画面は別の three.js の画面なので、変形の値（uniform）を別に持つ。形・模様は共有する
  function replayKit(TT) {
    T = T || TT || global.THREE;
    if (!T) return null;
    const UU = {
      uCube: { value: new T.Matrix4() }, uCubeInv: { value: new T.Matrix4() },
      uCenter: { value: new T.Vector3() }, uK: { value: 1 },
      uBall: { value: 1.5 * CFG.BALL }, uSt: { value: new T.Vector3(CFG.SIDE, CFG.TOP, CFG.SIDE) }, uBot: { value: CFG.BOTTOM }
    };
    addPound(UU);
    let rk = null;                           // 再生画面の杵
    if (!pieceGeo) pieceGeo = roundBox(CFG.PIECE_ROUND, CFG.PIECE_SIZE, 6);
    if (!coreGeo) coreGeo = new T.SphereGeometry(1, 40, 28);
    if (!rimTex) rimTex = buildRim();
    if (!toastTex) toastTex = buildToast();
    return {
      CFG: CFG, STAGES: STAGES,
      pieceGeo: pieceGeo, coreGeo: coreGeo, rimTex: rimTex, toastTex: toastTex,   // 共有。再生画面を閉じても dispose しない
      mat: function (params, kind) { return warpMatWith(UU, params, kind); },
      // 杵を用意する（再生画面の scene と camera を渡す）。動きを減らす設定なら出さない
      addKine: function (sc, cam) {
        if (CFG.KINE && global.MochiKine && !reduced()) rk = global.MochiKine.create(T, { scene: sc, camera: cam, onSnap: SND.snap });
        return !!rk;
      },
      hit: function (big, stage) { if (rk) rk.hit({ big: big, stage: stage }); },
      dispose: function () { if (rk) { rk.dispose(); rk = null; } },
      // 描く前に呼ぶ。group = キューブ全体の入れ物（再生画面の root）、k = 変形の度合い、puff = 焼き餅のふくらみ
      update: function (group, k, puff, now, dt, stage) {
        group.updateMatrixWorld(true);
        UU.uCube.value.copy(group.matrixWorld);
        UU.uCubeInv.value.copy(group.matrixWorld).invert();
        UU.uCenter.value.setFromMatrixPosition(group.matrixWorld);
        UU.uK.value = k;
        UU.uBall.value = 1.5 * CFG.BALL;
        const top = CFG.TOP + (puff || 0);
        UU.uSt.value.set(CFG.SIDE, top, CFG.SIDE);
        UU.uBot.value = CFG.BOTTOM;
        if (rk && now !== undefined) {
          const topH = 1.5 * CFG.BALL * top;
          rk.tick(now, dt, { center: UU.uCenter.value, top: topH, k: Math.max(0, Math.min(1, k)), color: STAGES[stage || 0].body[0] });
          const q = rk.out.squash;
          UU.uSt.value.set(CFG.SIDE * (1 + q * 0.6), top * (1 - q), CFG.SIDE * (1 + q * 0.6));
          setPound(UU, rk.out, UU.uCenter.value.y + topH * (1 - q));
        }
      }
    };
  }

  global.Mochi = {
    replayKit: replayKit,
    fitCamera: fitCamera,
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
    // 確認用：開発ツールから、いまの3Dの部品を見る
    _dbg: function () { return { scene: scene, camera: camera, cubeGroup: cubeGroup, cubies: cubies, kine: kine }; },
    _state: function () { return { on: on, moves: moves, stage: stage, k: U ? U.uK.value : 0, puff: puffShown, strands: strands.length, wobble: sp.slice() }; }
  };
})(window);
