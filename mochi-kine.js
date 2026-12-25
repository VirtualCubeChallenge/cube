/* =====================================================================
   mochi-kine.js — お餅キューブ（mochi.js）の「餅つき」。1手ごとに杵（きね）がドン！とつく
   ---------------------------------------------------------------------
   出るもの（全部3Dモデル。画像ファイルは使わず、形も木目もここで作る）
     ・杵が2本（右と左）。1手ごとに交互に振り下ろす（2人でつく餅つき）。
       頭は手彫りの丸太（木目・年輪・ひび・角のすり減り・こびりついたお餅）、長い柄、紅白の縄。
     ・臼（うす）。お餅の下に置く。木目・しめ縄・紙垂（しで）つき。
     ・つくとお餅が杵の形にへこみ、縁が盛り上がり、波が全体へ伝わる。
       杵を上げると、お餅がくっついて「みょーん」と伸び、ちぎれて戻る（形そのものは mochi.js のシェーダー）。
     ・飛び散るお餅、舞い上がる粉、衝撃波の輪、火花、光、画面の揺れ、ドンという音。
     ・お餅の種類が変わる手（18手ごと）は「大つき」。2本同時に、全部を大きく。

   約束
     ・見た目だけ。キューブの状態・当たり判定・記録には触らない。
     ・画面に文字は出さない（ユーザーの判断）。
     ・強い光は1秒に3回まで（速く回しても点滅にならないように）。
     ・動きを減らす設定では、呼び出し側（mochi.js）が杵を出さない。

   入口
     const kn = MochiKine.create(THREE, { scene, camera, sound })
     kn.hit({ big, stage })          … 1手回したとき
     kn.tick(now, dt, { center, top, k }) … 毎フレーム。center=お餅の中心（世界の座標）、
                                        top=中心からてっぺんまでの高さ、k=お餅になった度合い（0〜1）
     kn.out                          … お餅の変形に使う値（へこみ・波・つぶれ・揺れ）
     kn.dispose()
   ===================================================================== */
(function (global) {
  'use strict';
  if (global.MochiKine) return;

  /* ============================================================ 決めごと == */
  const CFG = {
    // --- 杵の動き ---
    ARM: 4.7,            // 柄の長さ（手元から頭まで）
    REST: 0.42,          // 構えているときの角度（ラジアン）
    LIFT: 0.72,          // 振り上げる角度
    DOWN_MS: 78,         // 振り下ろす時間
    HOLD_MS: 48,         // めり込んで止まる時間
    UP_MS: 250,          // 引き上げる時間
    // --- お餅への効き ---
    DEPTH: 0.62,         // 杵がめり込む深さ
    DENT_R: 0.68,        // へこみの広さ
    PULL: 0.62,          // 杵にくっついて伸びる高さ（ここでちぎれる）
    POUND: 0.25,         // 全体がつぶれる強さ
    POUND_HZ: 2.7, POUND_DAMP: 0.24,
    RIPPLE: 0.085,       // 表面を伝わる波の大きさ
    // --- 派手さ ---
    SPLAT: 18,           // 1回に飛び散るお餅の数
    POWDER: 26,          // 1回に舞う粉の数
    SPARK: 30,           // 1回に飛ぶ火花の数
    SHAKE: 0.16,         // 揺れの大きさ
    BIG: 2.1,            // 「大つき」の倍率
    FLASH_GAP_MS: 340,   // 強い光の間隔の下限（1秒に3回まで）
    USU: true,           // 臼を出す
    VOLUME: 1
  };
  // お餅の種類ごとの色：splat=飛び散るお餅、spark=火花、ring=衝撃波
  const PAL = [
    { splat: [0xf4efe6], spark: [0xffe2a0, 0xfff6dc, 0xffc861], ring: 0xffc868 },
    { splat: [0xf3e2c4, 0xd99a4e], spark: [0xff9a3c, 0xffd27a, 0xff5a1f], ring: 0xff8a2a },
    { splat: [0x9cc47c, 0xb9d99c], spark: [0xc6ff8a, 0xfff2a0, 0x7ee07a], ring: 0x9dee4a },
    { splat: [0xf6f0ea, 0xf08a9c], spark: [0xff5f7a, 0xffffff, 0xffc861], ring: 0xff5c7c },
    { splat: [0xf4f0ff, 0x9df4ff], spark: [0x4df3ff, 0xff5cf0, 0xfff36b], ring: 0x3fe6ff }
  ];

  /* ============================================================ 模様づくり == */
  // 横方向につながる（1周で継ぎ目が出ない）なめらかな乱数
  function makeNoise(seed) {
    const N = 4096, tb = new Float32Array(N);
    let s = seed || 7;
    for (let i = 0; i < N; i++) { s = (s * 16807) % 2147483647; tb[i] = s / 2147483647; }
    return function (x, y, px) {
      let xi = Math.floor(x), yi = Math.floor(y);
      const xf = x - xi, yf = y - yi;
      const u = xf * xf * (3 - 2 * xf), v = yf * yf * (3 - 2 * yf);
      const w = function (a, b) { a = ((a % px) + px) % px; return tb[(a * 157 + (b & 255) * 311 + 13) & (N - 1)]; };
      const a = w(xi, yi), b = w(xi + 1, yi), c = w(xi, yi + 1), d = w(xi + 1, yi + 1);
      return a + (b - a) * u + (c - a) * v + (a - b - c + d) * u * v;
    };
  }
  function canvasOf(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

  // 木目（横=1周、縦=長さ）。色と、でこぼこ（bump）の2枚
  function woodMaps(T, o) {
    const W = o.w, H = o.h, n = makeNoise(o.seed);
    const cc = canvasOf(W, H), bc = canvasOf(W, H);
    const cx = cc.getContext('2d'), bx = bc.getContext('2d');
    const ci = cx.createImageData(W, H), bi = bx.createImageData(W, H);
    const L = o.light, D = o.dark;
    for (let y = 0; y < H; y++) {
      const v = y / H, len = v * o.len;
      for (let x = 0; x < W; x++) {
        const u = x / W;
        // 年輪が縦に流れる線（ゆらぎつき）
        const warp = n(u * 4, len * 0.55, 4) * 1.7 + n(u * 8, len * 1.1 + 40, 8) * 0.5;
        const ring = 0.5 + 0.5 * Math.sin((u * o.rings + warp) * Math.PI * 2);
        const grain = Math.pow(ring, 2.2);
        const fiber = n(u * 128, len * 3.2 + 90, 128);
        const fine = n(u * 256, len * 9 + 20, 256);
        const blot = n(u * 5, len * 0.9 + 200, 5);
        let t = 0.18 + grain * 0.42 + (fiber - 0.5) * 0.34 + (blot - 0.5) * 0.3;
        const pore = fine > 0.86 && fiber < 0.45 ? 0.3 : 0;                      // 導管（細い筋）
        // ひび割れ
        const ck = Math.abs(((u * o.cracks + n(2, len * 1.6 + 300, 5) * 0.16 + 0.31) % 1) - 0.5);
        const crack = ck < 0.011 && n(3, len * 1.4 + 400, 7) > 0.52 ? 0.75 : 0;
        t = Math.max(0, Math.min(1.25, t + pore + crack));
        let r = L[0] + (D[0] - L[0]) * t, g = L[1] + (D[1] - L[1]) * t, b = L[2] + (D[2] - L[2]) * t;
        let bump = 170 - grain * 46 - pore * 190 - crack * 190 + (fiber - 0.5) * 70;
        // 手で削ったあとの、ゆるい面
        bump += (n(u * 9, len * 2.2 + 500, 9) - 0.5) * 60;
        if (o.wet) {
          // つく側の端：お餅がこびりついて白く、その上は湿って少し濃い
          const e = 1 - v;                                                         // canvas は上が v=1
          const edge = 0.075 + (n(u * 7, 3, 7) - 0.5) * 0.09 + (n(u * 23, len * 3 + 600, 23) - 0.5) * 0.05;
          const st = Math.max(0, Math.min(1, (edge - e) / 0.03));
          const damp = Math.max(0, Math.min(1, (0.34 - e) / 0.2)) * 0.26;
          r *= 1 - damp; g *= 1 - damp; b *= 1 - damp;
          r += (242 - r) * st; g += (236 - g) * st; b += (224 - b) * st;
          bump += st * 60;
        }
        const i = (y * W + x) * 4;
        ci.data[i] = r; ci.data[i + 1] = g; ci.data[i + 2] = b; ci.data[i + 3] = 255;
        bi.data[i] = bi.data[i + 1] = bi.data[i + 2] = Math.max(0, Math.min(255, bump)); bi.data[i + 3] = 255;
      }
    }
    cx.putImageData(ci, 0, 0); bx.putImageData(bi, 0, 0);
    const mk = function (c) { const t = new T.CanvasTexture(c); t.wrapS = T.RepeatWrapping; t.wrapT = T.RepeatWrapping; t.anisotropy = 4; return t; };
    return { map: mk(cc), bump: mk(bc) };
  }
  // 木口（年輪と、中心から走るひび）
  function endGrainMap(T, light, dark, starchy) {
    const S = 192, n = makeNoise(91), c = canvasOf(S, S), g = c.getContext('2d'), im = g.createImageData(S, S);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const dx = (x / S - 0.46) * 2, dy = (y / S - 0.53) * 2;
      const r = Math.hypot(dx, dy), a = (Math.atan2(dy, dx) / (Math.PI * 2) + 1) % 1;
      const rr = r + (n(a * 6, r * 2, 6) - 0.5) * 0.1;
      let t = 0.2 + 0.55 * Math.pow(0.5 + 0.5 * Math.sin(rr * 62), 2) + (n(a * 90, r * 9, 90) - 0.5) * 0.3;
      const ck = Math.abs(((a * 5 + n(a * 5, r * 4 + 9, 5) * 0.1) % 1) - 0.5);
      if (ck < 0.018 * (0.3 + r) && r > 0.12 && n(Math.floor(a * 5), 4, 5) > 0.35) t += 0.7;
      t = Math.max(0, Math.min(1.25, t));
      let R = light[0] + (dark[0] - light[0]) * t, G = light[1] + (dark[1] - light[1]) * t, B = light[2] + (dark[2] - light[2]) * t;
      if (starchy) { const st = Math.min(1, Math.max(0, (n(a * 8, r * 5 + 30, 8) - 0.25) * 2.4)); R += (242 - R) * st; G += (236 - G) * st; B += (224 - B) * st; }
      const i = (y * S + x) * 4;
      im.data[i] = R; im.data[i + 1] = G; im.data[i + 2] = B; im.data[i + 3] = 255;
    }
    g.putImageData(im, 0, 0);
    return new T.CanvasTexture(c);
  }
  // ふわっとした粉のかたまり
  function puffMap(T) {
    const c = canvasOf(64, 64), g = c.getContext('2d');
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, d = i ? 9 : 0, x = 32 + Math.cos(a) * d, y = 32 + Math.sin(a) * d, r = 14 + (i * 7 % 6);
      const gr = g.createRadialGradient(x, y, 0, x, y, r);
      gr.addColorStop(0, 'rgba(255,255,255,.34)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gr; g.fillRect(0, 0, 64, 64);
    }
    return new T.CanvasTexture(c);
  }

  /* ============================================================== 形づくり == */
  // 回転体（輪郭 [半径, 高さ] の並び）。UV は 横=1周・縦=高さ
  function lathe(T, prof, seg, y0, y1, wob) {
    const g = new T.LatheGeometry(prof.map(function (p) { return new T.Vector2(p[0], p[1]); }), seg);
    const pos = g.attributes.position, uv = g.attributes.uv, n = makeNoise(33);
    for (let i = 0; i < pos.count; i++) {
      const y = pos.getY(i), u = uv.getX(i);
      uv.setXY(i, u, (y - y0) / (y1 - y0));
      if (wob) {                                       // 手で削った、わずかないびつさ
        const k = 1 + (n(u * 7, y * 1.3 + 5, 7) - 0.5) * wob;
        pos.setX(i, pos.getX(i) * k); pos.setZ(i, pos.getZ(i) * k);
      }
    }
    g.computeVertexNormals();
    // 1周の継ぎ目の法線をそろえる
    const nor = g.attributes.normal, m = prof.length, last = seg * m;
    for (let j = 0; j < m; j++) {
      const x = nor.getX(j) + nor.getX(last + j), y = nor.getY(j) + nor.getY(last + j), z = nor.getZ(j) + nor.getZ(last + j);
      const l = Math.hypot(x, y, z) || 1;
      nor.setXYZ(j, x / l, y / l, z / l); nor.setXYZ(last + j, x / l, y / l, z / l);
    }
    return g;
  }
  // 縄（ring の輪に、より合わせた1本）
  function ropeStrand(T, R, off, turns, phase, thick, wave) {
    const pts = [], N = Math.max(60, turns * 8);
    for (let i = 0; i < N; i++) {
      const a = i / N * Math.PI * 2, b = a * turns + phase;
      const r = R + Math.cos(b) * off;
      pts.push(new T.Vector3(Math.cos(a) * r, Math.sin(b) * off + (wave ? Math.sin(a * 3) * wave : 0), Math.sin(a) * r));
    }
    return new T.TubeGeometry(new T.CatmullRomCurve3(pts, true), N, thick, 6, true);
  }

  let shared = null;     // 形と模様は1回だけ作って使い回す
  function parts(T) {
    if (shared) return shared;
    const HEAD_H = 2.5;
    const LIGHT = [222, 178, 122], DARK = [138, 86, 44];
    const headTex = woodMaps(T, { w: 256, h: 384, seed: 11, light: LIGHT, dark: DARK, rings: 9, len: 5, cracks: 3, wet: true });
    const handTex = woodMaps(T, { w: 96, h: 512, seed: 29, light: [214, 168, 112], dark: [146, 94, 50], rings: 4, len: 12, cracks: 1 });
    const usuTex = woodMaps(T, { w: 512, h: 256, seed: 47, light: [176, 122, 76], dark: [84, 48, 26], rings: 17, len: 4, cracks: 5 });
    const head = lathe(T, [[0.34, 0], [0.42, 0.012], [0.475, 0.05], [0.5, 0.13], [0.505, 0.3], [0.488, 0.62], [0.462, 0.95], [0.45, 1.25],
      [0.462, 1.55], [0.488, 1.88], [0.505, 2.2], [0.5, 2.37], [0.47, 2.455], [0.42, 2.49], [0.34, HEAD_H]], 44, 0, HEAD_H, 0.045);
    const cap = new T.CircleGeometry(0.425, 36);
    // 柄：わずかに反っていて、手元が少し太い。断面は楕円
    const HL = CFG.ARM + 1.9;
    const handle = new T.CylinderGeometry(0.165, 0.128, HL, 18, 14);
    const hp = handle.attributes.position, hn = makeNoise(61);
    for (let i = 0; i < hp.count; i++) {
      const y = hp.getY(i), t = y / HL + 0.5, a = Math.atan2(hp.getZ(i), hp.getX(i)) / (Math.PI * 2) + 0.5;
      const k = 1 + (hn(a * 5, t * 11, 5) - 0.5) * 0.1;
      hp.setX(i, hp.getX(i) * 0.86 * k + Math.sin(t * Math.PI) * 0.05);
      hp.setZ(i, hp.getZ(i) * 1.1 * k);
    }
    handle.computeVertexNormals();
    // 臼：口が開いて、胴がくびれた丸太。中は彫ってある
    const usu = lathe(T, [[0.02, -0.62], [0.7, -0.52], [1.12, -0.28], [1.36, -0.02], [1.44, 0.06], [1.56, 0.09], [1.74, 0.07], [1.83, 0], [1.86, -0.12],
      [1.8, -0.55], [1.66, -1.05], [1.6, -1.45], [1.66, -1.9], [1.82, -2.35], [1.92, -2.7], [1.92, -2.95], [1.84, -3.02]], 64, -3.02, 0.09, 0.035);
    // 臼の中は暗く
    const up = usu.attributes.position, col = new Float32Array(up.count * 3), m = 17;
    for (let i = 0; i < up.count; i++) {
      const j = i % m, s = j < 4 ? 0.2 + j * 0.13 : j === 4 ? 0.8 : j < 8 ? 1.06 : 1 - Math.min(0.55, (j - 8) * 0.075);
      col[i * 3] = col[i * 3 + 1] = col[i * 3 + 2] = s;
    }
    usu.setAttribute('color', new T.BufferAttribute(col, 3));
    // 紙垂（しで）：ギザギザの紙
    const shide = (function () {
      const v = [], ix = [], w = 0.15, h = 0.17;
      for (let k = 0; k < 4; k++) {
        const x = k * 0.085, y = -k * h, z = (k % 2) * 0.05, b = v.length / 3;
        v.push(x - w / 2, y, z, x + w / 2, y, z, x + w / 2 + 0.03, y - h * 1.12, 0.05 - z, x - w / 2 + 0.03, y - h * 1.12, 0.05 - z);
        ix.push(b, b + 2, b + 1, b, b + 3, b + 2);
      }
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(v, 3));
      g.setIndex(ix); g.computeVertexNormals();
      return g;
    })();
    // こびりついたお餅（つぶれた、でこぼこの塊）
    const lump = new T.SphereGeometry(1, 22, 14), lp = lump.attributes.position, ln = makeNoise(77);
    for (let i = 0; i < lp.count; i++) {
      const x = lp.getX(i), y = lp.getY(i), z = lp.getZ(i), a = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
      const k = 1 + (ln(a * 6, y * 2 + 4, 6) - 0.5) * 0.34;
      lp.setXYZ(i, x * k, y, z * k);
    }
    lump.computeVertexNormals();
    // 飛び散るお餅のかけら（ちぎれて、しっぽを引いた形）
    const bit = new T.SphereGeometry(1, 14, 11), bp = bit.attributes.position, bn = makeNoise(123);
    for (let i = 0; i < bp.count; i++) {
      const x = bp.getX(i), y = bp.getY(i), z = bp.getZ(i), a = Math.atan2(z, x) / (Math.PI * 2) + 0.5;
      const k = (1 + (bn(a * 4, y * 1.7 + 6, 4) - 0.5) * 0.95) * (y < 0 ? 1 + y * 0.62 : 1);
      bp.setXYZ(i, x * k * 0.95, y < 0 ? y * 1.75 : y * (0.8 + bn(a * 3, 9, 3) * 0.5), z * k * 1.1);
    }
    bit.computeVertexNormals();
    shared = { bit: bit,
      HEAD_H: HEAD_H, HL: HL, head: head, cap: cap, handle: handle, usu: usu, shide: shide, lump: lump,
      blob: new T.SphereGeometry(1, 10, 8), cyl: new T.CylinderGeometry(1, 1, 1, 7, 1, true), box: new T.BoxGeometry(1, 1, 1),
      headTex: headTex, handTex: handTex, usuTex: usuTex,
      capLow: endGrainMap(T, LIGHT, DARK, true), capTop: endGrainMap(T, LIGHT, DARK, false), puff: puffMap(T),
      ropeA: ropeStrand(T, 0.49, 0.04, 15, 0, 0.04), ropeB: ropeStrand(T, 0.49, 0.04, 15, Math.PI, 0.04),
      usuRopeA: ropeStrand(T, 1.83, 0.085, 26, 0, 0.082), usuRopeB: ropeStrand(T, 1.83, 0.085, 26, Math.PI * 2 / 3, 0.082),
      usuRopeC: ropeStrand(T, 1.83, 0.085, 26, Math.PI * 4 / 3, 0.082)
    };
    return shared;
  }

  /* ================================================================= 音 == */
  let actx = null, nbuf = null, lastSnd = 0;
  function audio() {
    try {
      const c = global.__audioCtx ? global.__audioCtx() : null;
      if (!c) return null;
      if (c !== actx) { actx = c; nbuf = null; }
      if (c.state !== 'running' && c.resume) c.resume();
      return c;
    } catch (e) { return null; }
  }
  function osc(c, out, type, f0, f1, at, peak, d) {
    const t = c.currentTime + 0.005 + at, o = c.createOscillator(), g = c.createGain();
    o.type = type; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f1, t + d);
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.004); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    o.connect(g); g.connect(out); o.start(t); o.stop(t + d + 0.03);
  }
  function hiss(c, out, type, f, q, at, peak, d) {
    if (!nbuf) {
      nbuf = c.createBuffer(1, Math.floor(c.sampleRate * 0.5), c.sampleRate);
      const a = nbuf.getChannelData(0); for (let i = 0; i < a.length; i++) a[i] = Math.random() * 2 - 1;
    }
    const t = c.currentTime + 0.005 + at, s = c.createBufferSource(), b = c.createBiquadFilter(), g = c.createGain();
    s.buffer = nbuf; b.type = type; b.frequency.value = f; b.Q.value = q;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + d);
    s.connect(b); b.connect(g); g.connect(out); s.start(t, Math.random() * 0.3, d + 0.05);
  }
  // ドン！（腹に響く低い音＋木の「コッ」＋お餅の「ぺたん」）。スマホの小さなスピーカーでも聞こえるよう、中くらいの低さも重ねる
  function boom(big) {
    const c = audio(); if (!c || CFG.VOLUME <= 0) return;
    try {
      const now = performance.now(), quick = now - lastSnd < 130;
      lastSnd = now;
      const out = c.createGain(), cp = c.createDynamicsCompressor();
      out.gain.value = CFG.VOLUME * (quick ? 0.6 : 1) * (big ? 1.15 : 0.9);
      out.connect(cp); cp.connect(c.destination);
      const p = 0.94 + Math.random() * 0.12, d = quick ? 0.12 : 0.22;
      osc(c, out, 'sine', 165 * p, 46, 0, 0.75, d);
      osc(c, out, 'triangle', 250 * p, 92, 0, 0.34, d * 0.6);
      osc(c, out, 'square', 520 * p, 300, 0, 0.05, 0.035);
      hiss(c, out, 'lowpass', 900, 0.7, 0, 0.42, 0.07);
      hiss(c, out, 'bandpass', 2100, 0.8, 0.012, 0.16, 0.05);
      if (big) {
        osc(c, out, 'sine', 98, 34, 0.02, 0.8, 0.55);
        hiss(c, out, 'highpass', 5200, 0.5, 0.03, 0.12, 0.5);
        [1046, 1318, 1568, 2093].forEach(function (f, i) { osc(c, out, 'sine', f, f * 0.997, 0.05 + i * 0.045, 0.07, 0.5); });
      }
      setTimeout(function () { try { out.disconnect(); cp.disconnect(); } catch (e) { /* 済み */ } }, 1200);
    } catch (e) { /* 無視 */ }
  }

  /* ============================================================== 本体 == */
  const RING_V = 'varying vec2 vU; void main(){ vU = uv * 2.0 - 1.0; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const RING_F = [
    'varying vec2 vU; uniform vec3 uC; uniform float uA; uniform float uT;',
    'void main(){ float r = length(vU); if (r > 1.0) discard; float a = atan(vU.y, vU.x);',
    '  float edge = smoothstep(0.45, 0.93, r) * (1.0 - smoothstep(0.95, 1.0, r)); edge *= edge;',
    '  float rays = 0.72 + 0.28 * sin(a * 23.0 + sin(a * 7.0) * 3.0);',
    '  float core = smoothstep(0.9, 0.95, r) * (1.0 - smoothstep(0.96, 0.995, r));',
    '  gl_FragColor = vec4(mix(uC, vec3(1.0), core * 0.55), (edge * 0.95 * rays + core * 0.9) * uA); }'
  ].join('\n');
  const BURST_F = [
    'varying vec2 vU; uniform vec3 uC; uniform float uA; uniform float uT;',
    'void main(){ float r = length(vU); if (r > 1.0) discard; float a = atan(vU.y, vU.x);',
    '  float s = pow(abs(sin(a * 6.0 + uT)), 9.0) * 0.8 + pow(abs(sin(a * 11.0 - uT * 1.7)), 16.0) * 0.7;',
    '  float ray = s * smoothstep(1.0, 0.12, r);',
    '  float glow = exp(-r * r * 9.0);',
    '  gl_FragColor = vec4(mix(uC, vec3(1.0), glow * 0.8), (glow * 0.95 + ray * 0.6) * uA); }'
  ].join('\n');
  const TRAIL_V = 'varying vec2 vU; void main(){ vU = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }';
  const TRAIL_F = [
    'varying vec2 vU; uniform vec3 uC; uniform float uA; uniform float uHead;',   // vU.x = 角度（0〜1）、vU.y = 柄の向き
    'void main(){ float d = vU.x - uHead + 0.2; if (d < 0.0) discard;',        // 頭の両わきに、上へ流れる残像
    '  float side = smoothstep(0.0, 0.3, vU.y) * smoothstep(1.0, 0.7, vU.y);',
    '  float line = pow(0.5 + 0.5 * sin(vU.y * 46.0 + sin(vU.y * 19.0) * 2.0), 2.0);',
    '  gl_FragColor = vec4(mix(uC, vec3(1.0), 0.35), uA * side * (0.2 + 0.8 * line) * smoothstep(0.0, 0.1, d) * (1.0 - smoothstep(0.05, 0.7, d))); }'
  ].join('\n');
  const DOT_V = [
    'attribute float aS; attribute vec4 aC; varying vec4 vC; uniform float uPx;',
    'void main(){ vC = aC; vec4 m = modelViewMatrix * vec4(position, 1.0); gl_Position = projectionMatrix * m;',
    '  gl_PointSize = aS * uPx * projectionMatrix[1][1] / max(0.1, gl_Position.w); }'
  ].join('\n');
  const DOT_F = 'varying vec4 vC; uniform sampler2D uM; void main(){ float a = texture2D(uM, gl_PointCoord).a * vC.a; if (a < 0.004) discard; gl_FragColor = vec4(vC.rgb, a); }';

  function create(T, opts) {
    const scene = opts.scene, camera = opts.camera;
    const P = parts(T), root = new T.Group();
    root.name = 'mochi-kine';
    scene.add(root);
    const trash = [];                                    // 自分だけの材質・形（dispose する）
    const keep = function (x) { trash.push(x); return x; };
    const V = function (x, y, z) { return new T.Vector3(x || 0, y || 0, z || 0); };
    const rnd = function (a, b) { return a + Math.random() * (b - a); };

    /* ---- 材質 ---- */
    const std = function (o) { return keep(new T.MeshStandardMaterial(o)); };
    const mHead = std({ map: P.headTex.map, bumpMap: P.headTex.bump, bumpScale: 0.022, roughness: 0.58, metalness: 0, color: 0xc4c4c4 });
    const mHand = std({ map: P.handTex.map, bumpMap: P.handTex.bump, bumpScale: 0.012, roughness: 0.5, metalness: 0, color: 0xc4c4c4 });
    const mCapL = std({ map: P.capLow, roughness: 0.7, color: 0xbdbdbd });
    const mCapT = std({ map: P.capTop, roughness: 0.75, color: 0xc8c8c8 });
    const mRed = std({ color: 0xb3202c, roughness: 0.72 }), mWhite = std({ color: 0xb9b2a4, roughness: 0.8 });
    const mStraw = std({ color: 0xa8843f, roughness: 0.92 });
    const mPaper = std({ color: 0xc2c2c2, roughness: 0.9, side: T.DoubleSide });
    const mUsu = std({ map: P.usuTex.map, bumpMap: P.usuTex.bump, bumpScale: 0.03, roughness: 0.66, color: 0xbcbcbc, vertexColors: true, side: T.DoubleSide });
    const mLump = keep(new T.MeshPhongMaterial({ color: 0xaaa69c, specular: 0x55524c, shininess: 46 }));

    /* ---- 杵 2本 ---- */
    const kines = [0, 1].map(function (i) {
      const arm = new T.Group();                         // 原点＝手元（柄の高さ）。-x の先に頭
      const body = new T.Group(); arm.add(body);
      const H1 = P.HEAD_H / 2;
      const head = new T.Mesh(P.head, mHead); head.position.set(-CFG.ARM, -H1, 0); head.rotation.y = i * 2.1; body.add(head);
      const c0 = new T.Mesh(P.cap, mCapL); c0.rotation.x = Math.PI / 2; c0.position.set(-CFG.ARM, -H1 + 0.006, 0); body.add(c0);
      const c1 = new T.Mesh(P.cap, mCapT); c1.rotation.x = -Math.PI / 2; c1.position.set(-CFG.ARM, H1 - 0.006, 0); body.add(c1);
      const hd = new T.Mesh(P.handle, mHand); hd.rotation.z = -Math.PI / 2; hd.position.set(-CFG.ARM - 0.78 + P.HL / 2, 0, 0); body.add(hd);
      // 柄を止めるくさび
      const wd = new T.Mesh(P.box, mHand); wd.scale.set(0.12, 0.3, 0.05); wd.position.set(-CFG.ARM - 0.6, 0, 0); body.add(wd);
      // 紅白の縄（上と下）
      [0.62, -0.5].forEach(function (y, k) {
        const a = new T.Mesh(P.ropeA, mRed), b = new T.Mesh(P.ropeB, mWhite);
        [a, b].forEach(function (m) { m.position.set(-CFG.ARM, y, 0); m.rotation.y = k * 0.7; body.add(m); });
      });
      // 先にこびりついたお餅
      const lump = new T.Mesh(P.lump, mLump); lump.position.set(-CFG.ARM, -H1 + 0.01, 0); lump.scale.set(0.44, 0.07, 0.44); body.add(lump);
      // 残像
      const tr = keep(new T.RingGeometry(CFG.ARM - 1, CFG.ARM + 1, 24, 6, 0, 1.3));
      const tp = tr.attributes.position, tu = tr.attributes.uv;
      for (let j = 0; j < tp.count; j++) {
        const x = tp.getX(j), y = tp.getY(j), r = Math.hypot(x, y), th = Math.atan2(y, x);
        tu.setXY(j, th, (r - (CFG.ARM - 1)) / 2);
        tp.setXYZ(j, -Math.cos(th) * r, Math.sin(th) * r, 0);
      }
      const tm = keep(new T.ShaderMaterial({ vertexShader: TRAIL_V, fragmentShader: TRAIL_F, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
        uniforms: { uC: { value: new T.Color(0xffe3b0) }, uA: { value: 0 }, uHead: { value: 0 } } }));
      const trail = new T.Mesh(tr, tm); arm.add(trail);
      arm.traverse(function (o) { o.frustumCulled = false; });
      root.add(arm);
      return { arm: arm, body: body, lump: lump, trail: trail, side: i ? -1 : 1, mode: 'rest', a: 1.25, a0: 1.25, t0: 0, big: false, stage: 0, bottom: 99, hx: 0, hz: 0, ex: 0, ez: 0, trailA: 0, off: 0.13, offT: 0.13 };
    });

    /* ---- 臼 ---- */
    let usu = null;
    if (CFG.USU) {
      usu = new T.Group();
      usu.add(new T.Mesh(P.usu, mUsu));
      [P.usuRopeA, P.usuRopeB, P.usuRopeC].forEach(function (g) { const m = new T.Mesh(g, mStraw); m.position.y = -0.42; usu.add(m); });
      for (let i = 0; i < 7; i++) {
        const a = i / 7 * Math.PI * 2 + 0.25, m = new T.Mesh(P.shide, mPaper);
        m.position.set(Math.sin(a) * 1.94, -0.48, Math.cos(a) * 1.94); m.rotation.y = a; m.scale.setScalar(1.15); m.userData.a = a;
        usu.add(m);
      }
      usu.traverse(function (o) { o.frustumCulled = false; });
      root.add(usu);
    }

    /* ---- 飛び散るお餅・火花（まとめて描く） ---- */
    const dm = new T.Object3D(), col = new T.Color(), UP = V(0, 1, 0), tmp = V(), tmp2 = V(), tmp3 = V();
    function pool(n, geo, mat) {
      const m = new T.InstancedMesh(geo, mat, n);
      m.frustumCulled = false;
      dm.scale.setScalar(0.0001); dm.position.set(0, 0, 0); dm.updateMatrix();
      const it = [];
      for (let i = 0; i < n; i++) { m.setMatrixAt(i, dm.matrix); m.setColorAt(i, col.setHex(0xffffff)); it.push({ life: 0, p: V(), v: V(), s: 1, max: 1 }); }
      root.add(m);
      return { m: m, it: it, i: 0 };
    }
    const mSplat = keep(new T.MeshPhongMaterial({ color: 0xdedede, specular: 0x4a4a4a, shininess: 50 }));
    const mSpark = keep(new T.MeshBasicMaterial({ color: 0xffffff, transparent: true, blending: T.AdditiveBlending, depthWrite: false }));
    const mString = keep(new T.MeshPhongMaterial({ color: 0xb0aca2, specular: 0x4a4a4a, shininess: 40 }));
    const splats = pool(120, P.bit, mSplat), sparks = pool(200, P.blob, mSpark), strings = pool(5 * 7, P.cyl, mString);
    const strs = [0, 1, 2, 3, 4].map(function (i) { return { i: i, a: i / 5 * Math.PI * 2 + 0.4, on: false, snap: 0, k: 0, life: 0, max: 1, r: 0.03 }; });

    /* ---- 粉 ---- */
    const PN = 190, pg = keep(new T.BufferGeometry());
    const pPos = new Float32Array(PN * 3), pS = new Float32Array(PN), pC = new Float32Array(PN * 4);
    pg.setAttribute('position', new T.BufferAttribute(pPos, 3)); pg.setAttribute('aS', new T.BufferAttribute(pS, 1)); pg.setAttribute('aC', new T.BufferAttribute(pC, 4));
    const pm = keep(new T.ShaderMaterial({ vertexShader: DOT_V, fragmentShader: DOT_F, transparent: true, depthWrite: false, uniforms: { uM: { value: P.puff }, uPx: { value: 400 } } }));
    const dust = new T.Points(pg, pm); dust.frustumCulled = false; root.add(dust);
    const bufSize = new T.Vector2();
    dust.onBeforeRender = function (r) { r.getDrawingBufferSize(bufSize); pm.uniforms.uPx.value = bufSize.y / 2; };
    const dusts = []; for (let i = 0; i < PN; i++) dusts.push({ life: 0, max: 1, p: V(), v: V(), s: 1, a: 1 });
    let di = 0;

    /* ---- 衝撃波・光 ---- */
    const quad = keep(new T.PlaneGeometry(2, 2));
    const fxMat = function (f) { return keep(new T.ShaderMaterial({ vertexShader: RING_V, fragmentShader: f, transparent: true, depthWrite: false, side: T.DoubleSide, blending: T.AdditiveBlending,
      uniforms: { uC: { value: new T.Color(1, 1, 1) }, uA: { value: 0 }, uT: { value: 0 } } })); };
    const rings = []; for (let i = 0; i < 7; i++) { const m = new T.Mesh(quad, fxMat(RING_F)); m.rotation.x = -Math.PI / 2; m.frustumCulled = false; root.add(m);
      // 輪は、お餅より先に描いて後ろへ回す（ステッカーに色がかぶって見まちがえないように）。手前側はごく薄く重ねるだけ
      const bm = fxMat(RING_F), b = new T.Mesh(quad, bm); bm.transparent = false; bm.uniforms.uC = m.material.uniforms.uC;
      b.rotation.x = -Math.PI / 2; b.frustumCulled = false; b.renderOrder = -10; root.add(b);
      rings.push({ m: m, b: b, life: 0, max: 1, r: 1, a: 1 }); }
    let ri = 0;
    const burst = new T.Mesh(quad, fxMat(BURST_F)); burst.frustumCulled = false; root.add(burst);
    const bs = { life: 0, max: 1, s: 1, a: 1 };

    /* ---- お餅へ渡す値 ---- */
    const out = { hit: V(), dent: 0, dentR: CFG.DENT_R, ripT: 9, ripA: 0, squash: 0, shake: V(), shadow: 0 };
    let dV = 0, sqV = 0, att = -1, next = 0, shA = 0, shT = 0, lastFlash = -1e9, lastImpact = -1e9, curCenter = V(), topRest = 2.5, mochiCol = 0xf4efe6;
    const f = V(0, 0, 1), rt = V(1, 0, 0), basis = new T.Matrix4(), q1 = new T.Quaternion(), q2 = new T.Quaternion(), ZA = V(0, 0, 1);

    function hit(o) {
      o = o || {};
      const now = performance.now();
      const go = function (k) {
        // 振り下ろしている途中なら、もう1本を使う
        if (k.mode === 'down') return false;
        k.mode = 'down'; k.offT = o.big ? 0.5 : 0.13; k.a0 = Math.max(0.12, k.a); k.t0 = now; k.big = !!o.big; k.stage = o.stage || 0;
        k.dur = CFG.DOWN_MS * Math.min(1, 0.45 + 0.55 * k.a0 / CFG.REST);
        return true;
      };
      if (o.big) { go(kines[0]); go(kines[1]); return; }
      if (!go(kines[next])) go(kines[1 - next]);
      next = 1 - next;
    }

    function impact(k, now) {
      const pal = PAL[k.stage % PAL.length], B = k.big ? CFG.BIG : 1;
      const quick = now - lastImpact < 150 ? 0.62 : 1;
      const twin = k.big && now - lastImpact < 40;       // 大つきの2本目は、飾りを重ねない
      lastImpact = now;
      aim(k);
      const X = out.hit.x, Z = out.hit.z, Y = curCenter.y + topRest * 0.93;
      sqV += CFG.POUND * (k.big ? 1.35 : 1) * quick * 2 * Math.PI * CFG.POUND_HZ * (twin ? 0.2 : 1);
      out.ripT = 0; out.ripA = CFG.RIPPLE * (k.big ? 1.6 : 1) * quick;
      shA = Math.min(CFG.SHAKE * 2.2, CFG.SHAKE * B * (0.55 + 0.45 * quick)); shT = 0;
      if (twin) return;
      if (opts.sound !== false) boom(k.big);
      if (k.big || quick === 1) { try { if (navigator.vibrate) navigator.vibrate(k.big ? [30, 30, 40] : 20); } catch (e) { /* 無い */ } }
      const n = function (c) { return Math.round(c * (k.big ? 2 : 1) * quick); };
      // 飛び散るお餅（ふちから王冠のように）
      for (let i = 0, N = n(CFG.SPLAT); i < N; i++) {
        const s = splats.it[splats.i], sp = rnd(2.2, 4.6) * (k.big ? 1.3 : 1);
        let a = rnd(0, Math.PI * 2);
        // カメラのほうへ飛ぶものは、ほとんど横か奥へ回す（ステッカーの前を横切って見えにくくならないように）
        if (Math.cos(a) * f.x + Math.sin(a) * f.z > 0.25 && Math.random() < 0.75) a += Math.PI;
        s.p.set(X + Math.cos(a) * 0.62, Y + 0.05, Z + Math.sin(a) * 0.62);
        s.v.set(Math.cos(a) * sp, rnd(2.6, 6.4) * (k.big ? 1.2 : 1), Math.sin(a) * sp);
        s.s = rnd(0.05, 0.15) * (k.big ? 1.25 : 1); s.max = s.life = rnd(0.5, 0.85); s.w = rnd(0.7, 1.5); s.sp = rnd(-9, 9);
        splats.m.setColorAt(splats.i, col.setHex(i % 3 === 0 ? pal.splat[pal.splat.length - 1] : mochiCol));
        splats.i = (splats.i + 1) % splats.it.length;
      }
      splats.m.instanceColor.needsUpdate = true;
      // 火花
      for (let i = 0, N = n(CFG.SPARK); i < N; i++) {
        const s = sparks.it[sparks.i], a = rnd(0, Math.PI * 2), sp = rnd(5, 11) * (k.big ? 1.25 : 1);
        s.p.set(X + Math.cos(a) * 0.55, Y, Z + Math.sin(a) * 0.55);
        s.v.set(Math.cos(a) * sp, rnd(0.6, 6.5), Math.sin(a) * sp);
        s.s = rnd(0.022, 0.05) * (k.big ? 1.3 : 1); s.max = s.life = rnd(0.22, 0.5) * (k.big ? 1.5 : 1);
        sparks.m.setColorAt(sparks.i, col.setHex(pal.spark[i % pal.spark.length]));
        sparks.i = (sparks.i + 1) % sparks.it.length;
      }
      sparks.m.instanceColor.needsUpdate = true;
      // 粉（てっぺんから輪になって広がる／臼のふちからも舞う）
      for (let i = 0, N = n(CFG.POWDER); i < N; i++) {
        const d = dusts[di]; di = (di + 1) % PN;
        const a = rnd(0, Math.PI * 2), low = CFG.USU && i % 3 === 0, r = low ? 1.75 : 0.6, sp = low ? rnd(0.8, 2) : rnd(1.6, 4.4);
        d.p.set((low ? curCenter.x : X) + Math.cos(a) * r, low ? curCenter.y - 1.5 : Y, (low ? curCenter.z : Z) + Math.sin(a) * r);
        d.v.set(Math.cos(a) * sp, low ? rnd(0.4, 1.4) : rnd(0.5, 2.6), Math.sin(a) * sp);
        d.s = rnd(0.5, 1.15) * (k.big ? 1.35 : 1); d.a = rnd(0.5, 0.95); d.max = d.life = rnd(0.45, 0.95);
      }
      // 衝撃波
      const ring = function (y, r, a, ms) {
        const q = rings[ri]; ri = (ri + 1) % rings.length;
        q.m.position.set(X, y, Z); q.r = r; q.a = a; q.max = q.life = ms; q.m.material.uniforms.uC.value.setHex(pal.ring);
      };
      ring(Y - 0.1, k.big ? 5.6 : 3.7, quick, k.big ? 0.55 : 0.38);
      if (!k.big && quick === 1) ring(Y - 0.55, 2.7, 0.7, 0.5);
      if (k.big) { ring(Y - 0.5, 7, 0.6, 0.7); ring(curCenter.y - 1.4, 5, 0.6, 0.55); }
      // 光（1秒に3回まで。それより速いときは、ごく弱く）
      const strong = now - lastFlash >= CFG.FLASH_GAP_MS;
      if (strong) lastFlash = now;
      bs.max = bs.life = k.big ? 0.36 : 0.2; bs.s = k.big ? 5.6 : 3.4; bs.a = strong ? 0.95 : 0.18;
      burst.position.set(X, Y + 0.05, Z); burst.material.uniforms.uC.value.setHex(pal.ring); burst.material.uniforms.uT.value = rnd(0, 6);
    }

    function tick(now, dt, env) {
      curCenter.copy(env.center); topRest = env.top;
      if (env.color !== undefined) mochiCol = env.color;
      mLump.color.setHex(mochiCol).multiplyScalar(0.86); mString.color.copy(mLump.color);
      // 杵は、いつもカメラから見て右と左の少し奥から
      camera.getWorldPosition(tmp); f.set(tmp.x - curCenter.x, 0, tmp.z - curCenter.z);
      if (f.lengthSq() < 1e-6) f.set(0, 0, 1); f.normalize(); rt.set(f.z, 0, -f.x);
      const hitY = curCenter.y + topRest * 0.95 - CFG.DEPTH;
      const topNow = curCenter.y + topRest * 0.985 * (1 - out.squash);
      const H1 = P.HEAD_H / 2, L = CFG.ARM;
      kines.forEach(function (k, i) {
        const el = now - k.t0;
        if (k.mode === 'down') {
          const u = Math.min(1, el / k.dur);
          k.a = k.a0 * (1 - Math.pow(u, 2.1));
          k.trailA = Math.min(1, k.a0 / 0.4) * 0.8;
          if (u >= 1) { k.a = 0; impact(k, now); k.mode = 'hold'; k.t0 = now; att = i; aim(k); }
        } else if (k.mode === 'hold') {
          k.a = -0.012 * Math.sin(Math.min(1, el / CFG.HOLD_MS) * Math.PI);
          if (el >= CFG.HOLD_MS * (k.big ? 1.7 : 1)) { k.mode = 'up'; k.t0 = now; }
        } else if (k.mode === 'up') {
          const u = Math.min(1, el / CFG.UP_MS);
          k.a = CFG.LIFT * (u * u * (3 - 2 * u) * 0.55 + (1 - Math.pow(1 - u, 3)) * 0.45);
          if (u >= 1) { k.mode = 'rest'; k.t0 = now; }
        } else {
          const goal = CFG.REST + Math.sin(now / 620 + i * 2.4) * 0.018;
          k.a += (goal - k.a) * Math.min(1, dt * 5);
        }
        k.off += (k.offT - k.off) * Math.min(1, dt * (k.mode === 'down' ? 40 : 8));
        k.trailA *= k.mode === 'down' ? 1 : Math.exp(-dt * 16);
        // 位置と向き
        const s = k.side, cb = 0.93, sb = 0.37;
        const dx = rt.x * s * cb - f.x * sb, dz = rt.z * s * cb - f.z * sb;
        k.hx = curCenter.x - f.x * 0.34 + rt.x * s * k.off; k.hz = curCenter.z - f.z * 0.34 + rt.z * s * k.off;
        k.arm.position.set(k.hx + dx * L, hitY + H1, k.hz + dz * L);
        tmp.set(dx, 0, dz); tmp3.crossVectors(tmp, UP);
        basis.makeBasis(tmp, UP, tmp3); q1.setFromRotationMatrix(basis);
        k.arm.quaternion.copy(q1);
        k.body.rotation.z = -k.a;
        k.bottom = hitY + H1 + L * Math.sin(k.a) - H1 * Math.cos(k.a);
        const back = L * Math.cos(k.a) + H1 * Math.sin(k.a);
        k.ex = k.arm.position.x - dx * back; k.ez = k.arm.position.z - dz * back;
        const tu = k.trail.material.uniforms; tu.uHead.value = Math.max(0, k.a); tu.uA.value = k.trailA; k.trail.visible = true;
        tu.uC.value.setHex(PAL[k.stage % PAL.length].ring);
        // くっついているあいだは、先のお餅も伸びる
        const pull = att === i && out.dent < 0 ? -out.dent : 0;
        k.lump.scale.y += ((0.07 + pull * 0.35) - k.lump.scale.y) * Math.min(1, dt * 22);
      });

      // へこみ：杵が触れているあいだは杵の先に合わせ、離れたらバネで戻る
      let touch = false;
      kines.forEach(function (k, i) {
        if (k.mode === 'down' && k.bottom < topNow && k.a < k.a0) {
          if (att !== i) { att = i; if (out.dent < 0) out.dent = 0; }
          aim(k);
        }
      });
      if (att >= 0) {
        const k = kines[att], d = topNow - k.bottom;
        if (d < -CFG.PULL * (k.big ? 1.25 : 1) || k.mode === 'rest') { release(k); }
        else if (d > 0 || k.mode === 'up' || k.mode === 'hold') {
          touch = true;
          out.dent = Math.max(-CFG.PULL * 1.3, Math.min(CFG.DEPTH * 1.5, d)); dV = 0;
          if (!k.big && d < 0) { out.hit.x += (k.ex - out.hit.x) * 0.5; out.hit.z += (k.ez - out.hit.z) * 0.5; }
          if (d < -0.02 && !strs[0].on) strs.forEach(function (st) { st.on = true; st.snap = 0; st.k = att; st.r = rnd(0.028, 0.055); st.max = rnd(0.75, 1.5); st.sag = rnd(-0.1, 0.16); });
        }
      }
      let left = Math.min(dt, 0.1);
      while (left > 0) {
        const h = Math.min(left, 1 / 240);
        if (!touch) { const w = 2 * Math.PI * 3.4; dV += (-w * w * out.dent - 2 * 0.3 * w * dV) * h; out.dent += dV * h; }
        const wp = 2 * Math.PI * CFG.POUND_HZ;
        sqV += (-wp * wp * out.squash - 2 * CFG.POUND_DAMP * wp * sqV) * h; out.squash += sqV * h;
        out.squash = Math.max(-0.16, Math.min(0.3, out.squash));
        left -= h;
      }
      const wide = att >= 0 && kines[att].big ? 1.45 : 1;
      out.dentR = out.dent >= 0 ? CFG.DENT_R * wide : CFG.DENT_R * (1 - Math.min(0.35, -out.dent * 0.55));
      out.ripT += dt;
      // 杵が近づくと、お餅に影が落ちる
      const near = Math.min(kines[0].bottom, kines[1].bottom) - topNow;
      out.shadow = 0.42 * Math.max(0, Math.min(1, 1 - near / 2.2));
      // 揺れ
      shT += dt;
      const sa = shA * Math.exp(-shT * 13);
      out.shake.set(Math.sin(shT * 71) * sa * 0.45, -Math.cos(shT * 58) * sa, Math.sin(shT * 63 + 1) * sa * 0.3);

      if (usu) {
        usu.position.set(curCenter.x + out.shake.x * 0.5, curCenter.y - 1.5 + out.shake.y * 0.6, curCenter.z);
        const kk = Math.max(0.001, Math.min(1, env.k)); usu.scale.set(1, 1, 1); usu.position.y -= (1 - kk) * 3;
        usu.children.forEach(function (m) { if (m.userData.a !== undefined) m.rotation.x = Math.sin(now / 90 + m.userData.a * 5) * sa * 1.6; });
      }
      tickBits(dt); tickStrings(dt, topNow); tickFx(dt);
    }
    // へこみの中心：ふだんは杵の真下、大つきは2本のあいだ
    function aim(k) { if (k.big) out.hit.set(curCenter.x - f.x * 0.34, 0, curCenter.z - f.z * 0.34); else out.hit.set(k.hx, 0, k.hz); }
    function release(k) {
      att = -1; dV = 5.5;
      if (opts.onSnap) opts.onSnap();
    }

    function tickBits(dt) {
      [splats, sparks].forEach(function (pl, w) {
        let any = false;
        pl.it.forEach(function (s, i) {
          if (s.life <= 0) return;
          any = true;
          s.life -= dt;
          s.v.y -= (w ? 9 : 15) * dt;
          if (w) s.v.multiplyScalar(Math.exp(-dt * 2.6));
          s.p.addScaledVector(s.v, dt);
          const k = Math.max(0, s.life / s.max), sp = s.v.length();
          dm.position.copy(s.p); dm.quaternion.setFromUnitVectors(UP, tmp2.copy(s.v).multiplyScalar(1 / (sp || 1)));
          if (w) dm.scale.set(s.s * k, s.s * (1 + sp * 1.1) * k + 0.0001, s.s * k);
          else { const z = s.s * Math.min(1, k * 3.2), st = 1 + Math.min(1.1, sp * 0.12); dm.scale.set(z / Math.sqrt(st) * s.w, z * st, z / Math.sqrt(st) / s.w); dm.rotateY(s.life * s.sp); }
          if (s.life <= 0) dm.scale.setScalar(0.0001);
          dm.updateMatrix(); pl.m.setMatrixAt(i, dm.matrix);
        });
        if (any) pl.m.instanceMatrix.needsUpdate = true;
      });
      dusts.forEach(function (d, i) {
        if (d.life > 0) {
          d.life -= dt; d.v.multiplyScalar(Math.exp(-dt * 3.4)); d.v.y += 0.5 * dt; d.p.addScaledVector(d.v, dt);
        }
        const k = Math.max(0, d.life / d.max);
        pPos[i * 3] = d.p.x; pPos[i * 3 + 1] = d.p.y; pPos[i * 3 + 2] = d.p.z;
        pS[i] = d.s * (1.5 - k * 0.8); pC[i * 4] = 1; pC[i * 4 + 1] = 0.98; pC[i * 4 + 2] = 0.94; pC[i * 4 + 3] = d.a * k * Math.min(1, (1 - k) * 9 + 0.25);
      });
      pg.attributes.position.needsUpdate = pg.attributes.aS.needsUpdate = pg.attributes.aC.needsUpdate = true;
    }

    // 杵とお餅のあいだに引く、細い糸
    function tickStrings(dt, topNow) {
      const N = 7;
      let any = false;
      strs.forEach(function (st) {
        const base = st.i * N;
        if (!st.on) return;
        any = true;
        const k = kines[st.k];
        const ax = k.ex + Math.cos(st.a) * 0.36, az = k.ez + Math.sin(st.a) * 0.36, ay = k.bottom + 0.02;
        const bx = out.hit.x + Math.cos(st.a) * 0.62, bz = out.hit.z + Math.sin(st.a) * 0.62;
        const by = topNow - 0.12 - out.dent * 0.3 + out.shake.y;
        const len = Math.hypot(ax - bx, ay - by, az - bz);
        if (!st.snap && (len > st.max || k.mode === 'down')) st.snap = 0.0001;
        if (st.snap) st.snap += dt / 0.13;
        const done = st.snap >= 1;
        const pt = function (t, o) { return o.set(ax + (bx - ax) * t + Math.cos(st.a) * st.sag * Math.sin(Math.PI * t), ay + (by - ay) * t, az + (bz - az) * t + Math.sin(st.a) * st.sag * Math.sin(Math.PI * t)); };
        for (let j = 0; j < N; j++) {
          const t0 = j / N, t1 = (j + 1) / N, tm = (t0 + t1) / 2;
          pt(t0, tmp); pt(t1, tmp2);
          tmp3.subVectors(tmp2, tmp); const l = tmp3.length();
          const gone = done || l < 1e-4 || (st.snap > 0 && Math.abs(tm - 0.5) < 0.5 * st.snap + 0.05);
          const r = st.r * (1 - 0.68 * Math.sin(Math.PI * tm)) * Math.min(1.5, 0.75 / Math.max(0.3, len));
          dm.position.addVectors(tmp, tmp2).multiplyScalar(0.5);
          if (l > 1e-4) dm.quaternion.setFromUnitVectors(UP, tmp3.multiplyScalar(1 / l));
          if (gone) dm.scale.setScalar(0.0001); else dm.scale.set(r, l * 1.05, r);
          dm.updateMatrix(); strings.m.setMatrixAt(base + j, dm.matrix);
        }
        if (done) st.on = false;
      });
      if (any) strings.m.instanceMatrix.needsUpdate = true;
    }

    function tickFx(dt) {
      rings.forEach(function (q) {
        if (q.life > 0) q.life -= dt;
        const u = 1 - Math.max(0, q.life / q.max), e = 1 - Math.pow(1 - u, 2.6);
        q.m.scale.setScalar(0.5 + (q.r - 0.5) * e); q.b.scale.copy(q.m.scale); q.b.position.copy(q.m.position);
        const al = q.life > 0 ? q.a * (1 - u) : 0;
        q.m.material.uniforms.uA.value = al * 0.16; q.b.material.uniforms.uA.value = al;
      });
      if (bs.life > 0) bs.life -= dt;
      const k = Math.max(0, bs.life / bs.max);
      burst.quaternion.copy(camera.getWorldQuaternion(q2));
      burst.scale.setScalar(bs.s * (1.15 - k * 0.4)); burst.material.uniforms.uA.value = bs.a * k * k;
    }

    function dispose() {
      if (root.parent) root.parent.remove(root);
      [splats, sparks, strings].forEach(function (p) { if (p.m.dispose) p.m.dispose(); });
      trash.forEach(function (x) { x.dispose(); });
    }
    return { hit: hit, tick: tick, out: out, dispose: dispose, root: root, _kines: kines };
  }

  global.MochiKine = { create: create, CFG: CFG, PAL: PAL };
})(window);
