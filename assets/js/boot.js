// ============================================================
//  起動演出 — 本編の BootIntro（stickers の型）をページの上で流す
//
//  本編と同じ演出のデータ（assets/boot/<名前>/package.json と画像・音）を読み、
//  本編の BootLayout.h・BootIntro.cpp と同じ式で並べて動かす。
//  本編はデスクトップの上にステッカーが貼られて埋まり、潜って抜けるとデスクトップに戻る。
//  ここでは、開いたページがデスクトップの代わりになる。
//
//  流すのは、このブラウザで初めて開いた時だけ（ステッカーと同じく localStorage に残す）。
//  クリックか Esc で先へ進む（貼っている途中 → ロゴ、ロゴ → 潜る）。
//  動きを減らす設定の環境では流さない。
//  音はブラウザの決まりで、ページを1度触るまで鳴らせない（触った後から鳴る）。
// ============================================================
(() => {
  "use strict";

  const ROOT = document.currentScript.src.replace(/js\/boot\.js.*$/, "");
  const PKG = ROOT + "boot/sticker_dive/";
  const KEY_SEEN = "memesticker.site.v1:boot";

  function seen() { try { return localStorage.getItem(KEY_SEEN) === "1"; } catch (e) { return true; } }
  function markSeen() { try { localStorage.setItem(KEY_SEEN, "1"); } catch (e) { /* 残せないだけ */ } }
  if (seen()) return;
  if (matchMedia("(prefers-reduced-motion: reduce)").matches) { markSeen(); return; }
  markSeen(); // 途中で読み直しても、もう一度は流さない
  document.body.classList.add("booting");   // 流し終わるまで、他の案内を出さない

  const PI = Math.PI;
  const clamp01 = (v) => (v < 0 ? 0 : v > 1 ? 1 : v);
  const path = (p) => PKG + p.replace(/\\/g, "/");

  // ---- BootLayout.h と同じ並べ方 ------------------------------------------
  const ENTER = { normal: 0, hover: 1, slide: 2, slam: 3 };
  function contactTime(e) { return e === 1 ? 0.66 : e === 2 ? 0.32 : e === 3 ? 0.22 : 0.11; }

  // 決まった並びを作るための乱数（同じ種なら同じ数が並ぶ）
  function Rng(seed) {
    let a = seed >>> 0;
    return () => {
      a = (a + 0x6D2B79F5) >>> 0;
      let t = a;
      t = Math.imul(t ^ (t >>> 15), t | 1) >>> 0;
      t = ((t + Math.imul(t ^ (t >>> 7), t | 61)) ^ t) >>> 0;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function makeTimeline() {
    const tl = { burst: 3.8, burstLen: 2.3, dive: 2.05 };
    tl.logo = tl.burst + tl.burstLen + 0.4;
    tl.leave = tl.logo + 1.9;
    tl.end = tl.leave + tl.dive + 0.5;
    return tl;
  }

  function buildLayout(inp, tl) {
    const out = [];
    const W = inp.W, H = inp.H, k = H / 900;
    const R = Rng((Math.imul(inp.seed, 7919) + Math.imul(W, 31) + H) >>> 0);
    const cell = 10 * k;
    const cols = Math.ceil(W / cell), rows = Math.ceil(H / cell);
    const cov = new Uint8Array(cols * rows);
    const range = (c, r, n) => [Math.max(0, Math.floor((c - r) / cell)), Math.min(n - 1, Math.floor((c + r) / cell))];
    const mark = (x, y, r) => {
      const [i0, i1] = range(x, r, cols), [j0, j1] = range(y, r, rows);
      for (let j = j0; j <= j1; ++j) for (let i = i0; i <= i1; ++i) {
        const dx = i * cell + cell / 2 - x, dy = j * cell + cell / 2 - y, q = j * cols + i;
        if (dx * dx + dy * dy < r * r && cov[q] < 255) cov[q]++;
      }
    };
    const score = (x, y, r) => {
      const [i0, i1] = range(x, r, cols), [j0, j1] = range(y, r, rows);
      let s = 0, m = 0;
      for (let j = j0; j <= j1; ++j) for (let i = i0; i <= i1; ++i) { s += cov[j * cols + i]; ++m; }
      return m ? s / m : 0;
    };
    const coverOf = (img) => (inp.cover[img] ?? 0.42);
    const add = (img, x, y, size) => {
      mark(x, y, size * coverOf(img));
      out.push({ image: img, x, y, size, rot: (R() * 2 - 1) * inp.rotRange,
        er: (R() < 0.5 ? -1 : 1) * (0.08 + R() * 0.12), rnd: R(), t: 0, z: 1, enter: 0, first: false, fromX: 1, fromY: 0 });
    };

    // 1. 最初の数枚
    for (const f of inp.first) {
      add(f.image, f.x * W, f.y * H, f.size * k);
      Object.assign(out[out.length - 1], { enter: f.enter, fromX: f.fromX, fromY: f.fromY, t: f.at, first: true });
    }
    const firstCount = out.length;

    // 近くに似た物が無い画像を選ぶ
    const lookOf = (img) => (inp.look[img] ?? img);
    const pick = (p, x, y) => {
      if (!p.length) return 0;
      let best = p[0], bestD = -1;
      for (let c = 0; c < 8; ++c) {
        const img = p[Math.floor(R() * p.length) % p.length];
        let d = 1e9;
        for (const s of out) {
          const w = s.image === img ? 1 : lookOf(s.image) === lookOf(img) ? 1.5 : 0;
          if (w > 0) d = Math.min(d, Math.hypot(s.x - x, s.y - y) * w);
        }
        if (d > bestD) { bestD = d; best = img; }
      }
      return best;
    };

    // 2. ランダム：候補を16か所試して、一番覆われていない所へ
    if (inp.pool.length) {
      for (let i = 0; i < inp.randomCount && out.length < inp.maxCount; ++i) {
        const size = (100 + R() * (135 - 55 * (i / inp.randomCount))) * k;
        let best = 1e9, bx = 0, by = 0;
        for (let c = 0; c < 16; ++c) {
          const cx = -30 * k + R() * (W + 60 * k), cy = -30 * k + R() * (H + 60 * k);
          const s = score(cx, cy, size * 0.45);
          if (s < best) { best = s; bx = cx; by = cy; }
        }
        add(pick(inp.pool, bx, by), bx, by, size);
      }
    }

    // 3. 隙間埋め
    const gp = inp.gapPool.length ? inp.gapPool : inp.pool;
    if (gp.length) {
      const holes = [];
      for (let q = 0; q < cov.length; ++q) if (!cov[q]) holes.push(q);
      for (let q = holes.length - 1; q > 0; --q) {
        const j = Math.floor(R() * (q + 1)) % (q + 1);
        [holes[q], holes[j]] = [holes[j], holes[q]];
      }
      for (const q of holes) {
        if (cov[q] || out.length >= inp.maxCount) continue;
        const x = (q % cols) * cell + cell / 2 + (R() - 0.5) * 20 * k;
        const y = Math.floor(q / cols) * cell + cell / 2 + (R() - 0.5) * 20 * k;
        add(pick(gp, x, y), x, y, (95 + R() * 50) * k);
      }
    }

    // 時刻：最初の数枚の後、だんだん間隔を詰めてびっしりへ
    const m = out.length - firstCount;
    for (let i = firstCount; i < out.length; ++i) out[i].t = tl.burst + tl.burstLen * Math.sqrt((i - firstCount + 1) / Math.max(1, m));
    // 奥行き：後から貼った物ほど手前
    for (let i = 0; i < out.length; ++i) out[i].z = 1.05 + (1 - i / out.length) * 1.3 + out[i].rnd * 0.15;
    return out;
  }

  // ---- 読み込み ------------------------------------------------------------
  const loadImg = (src) => new Promise((ok) => { const im = new Image(); im.onload = () => ok(im); im.onerror = () => ok(null); im.src = src; });
  // 影は黒い型抜きを先に作っておく（毎回色を変えて描くより軽い）
  function silhouette(im) {
    const c = document.createElement("canvas"); c.width = im.naturalWidth; c.height = im.naturalHeight;
    const g = c.getContext("2d"); g.drawImage(im, 0, 0); g.globalCompositeOperation = "source-in"; g.fillStyle = "#000"; g.fillRect(0, 0, c.width, c.height);
    return c;
  }

  let audio = null;
  const buffers = {};
  function loadSound(name) {
    return fetch(PKG + "se/" + name + ".mp3").then((r) => r.arrayBuffer()).then((b) => audio && audio.decodeAudioData(b))
      .then((buf) => { if (buf) buffers[name] = buf; }).catch(() => {});
  }
  function play(name) {
    if (!audio || audio.state !== "running" || !buffers[name]) return;
    const s = audio.createBufferSource(); s.buffer = buffers[name]; s.connect(audio.destination); s.start();
  }

  async function start() {
    const pkg = await fetch(PKG + "package.json").then((r) => r.json()).catch(() => null);
    if (!pkg || pkg.type !== "stickers") return false;
    const fillList = await fetch(PKG + "fill/list.json").then((r) => r.json()).catch(() => []);
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { audio = null; }

    const imgs = [];   // { im, sil, w, h, cover, stem }
    const addImage = async (rel, cover = 0.42) => {
      const im = await loadImg(path(rel));
      if (!im) return -1;
      const stem = rel.replace(/\\/g, "/").split("/").pop().replace(/\.[^.]+$/, "");
      imgs.push({ im, sil: silhouette(im), w: im.naturalWidth || 1, h: im.naturalHeight || 1, cover, stem });
      return imgs.length - 1;
    };

    const W = innerWidth, H = innerHeight, k = H / 900;
    const narrowNames = pkg.narrow || [];
    const isNarrow = (stem) => narrowNames.some((n) => stem.startsWith(n));
    const COVER = 0.44, COVER_NARROW = 0.30;

    const sounds = ["air", "dive", "logo", "press_big", "press_soft"];
    for (let p = 0; p < 4; ++p) for (const c of "LCR") sounds.push(`press_${p}${c}`);
    const soundLoad = Promise.all(sounds.map(loadSound));

    const streak = await addImage("parts/streak.png");
    const inp = { W, H, seed: pkg.seed ?? 1, randomCount: pkg.randomCount ?? 150, rotRange: (pkg.rotation ?? 14) * PI / 180,
      first: [], pool: [], gapPool: [], cover: [], look: [], maxCount: 560 };
    const fillIds = await Promise.all(fillList.map((f) => addImage((pkg.fill || "fill") + "/" + f, isNarrow(f.replace(/\.png$/, "")) ? COVER_NARROW : COVER)));
    fillIds.forEach((id, i) => {
      if (id < 0) return;
      inp.pool.push(id);
      if (!isNarrow(fillList[i].replace(/\.png$/, ""))) inp.gapPool.push(id);
    });
    for (const f of pkg.first || []) {
      const stem = f.image.replace(/\\/g, "/").split("/").pop().replace(/\.png$/, "");
      const id = await addImage(f.image, f.cover ?? (isNarrow(stem) ? COVER_NARROW : COVER));
      if (id < 0) continue;
      const from = f.from || "right";
      inp.first.push({ image: id, at: f.at ?? 1, x: f.x ?? 0.5, y: f.y ?? 0.5, size: f.size ?? 200, enter: ENTER[f.enter] ?? 0,
        fromX: from === "left" ? -1 : from === "right" ? 1 : 0, fromY: from === "top" ? -1 : from === "bottom" ? 1 : 0 });
    }
    imgs.forEach((im, i) => { inp.cover[i] = im.cover; inp.look[i] = 1000 + i; });
    for (const id of inp.pool) { const s = imgs[id].stem; if (/\d$/.test(s)) inp.look[id] = +s.slice(-1); }

    const tl = makeTimeline();
    const st = buildLayout(inp, tl);

    // ロゴ：左に文字、右にしゃもじ猫。2つ並べて画面の真ん中に
    const lg = pkg.logo || {};
    const wordImg = await addImage(lg.word || "logo/word.png"), catImg = await addImage(lg.mascot || "logo/cat_full.png");
    const wordH = (lg.wordHeight ?? 160) * k, catH = (lg.mascotHeight ?? 330) * k;
    const widthOf = (id, h) => (id < 0 ? 0 : h * imgs[id].w / imgs[id].h);
    const wordW = widthOf(wordImg, wordH), catW = widthOf(catImg, catH), gap = 30 * k;
    // スマホの縦長の画面では、ロゴが横にはみ出さないよう縮める
    const fit = Math.min(1, (W * 0.9) / (wordW + gap + catW));
    const left = W / 2 - (wordW + gap + catW) * fit / 2;
    const word = { image: wordImg, x: left + wordW * fit / 2, y: H / 2 + 8 * k, size: Math.max(wordW, wordH) * fit,
      rot: -0.035, er: 0.1, rnd: 0.5, t: tl.logo, z: 2.85, enter: 0 };
    const mascot = { image: catImg, x: left + (wordW + gap + catW / 2) * fit, y: H / 2 - 10 * k, size: Math.max(catW, catH) * fit,
      rot: 0.07, er: 0.18, rnd: 0.3, t: tl.logo + 0.2, z: 2.85, enter: 3 };

    await Promise.race([soundLoad, new Promise((r) => setTimeout(r, 1500))]);
    run({ W, H, k, imgs, st, tl, word, mascot, streak });
  }

  // ---- BootIntro.cpp と同じ動き -------------------------------------------
  function run(S) {
    const { W, H, k, imgs, st, tl, word, mascot, streak } = S;
    const cv = document.createElement("canvas");
    cv.id = "ms-boot";
    const dpr = Math.min(2, devicePixelRatio || 1);
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    document.body.appendChild(cv);
    const hint = document.createElement("div"); hint.id = "ms-boot-hint"; hint.textContent = "クリックで進む";
    document.body.appendChild(hint);
    let g = cv.getContext("2d");

    let t = 0, prevT = 0, lastPress = -1, last = performance.now(), shakeX = 0, shakeY = 0, done = false;
    const contactOf = (s) => s.t + contactTime(s.enter);

    function stick(s) {
      const o = { x: s.x, y: s.y, sc: 1, lift: 0, al: 1, rot: s.rot, vis: false };
      const a = t - s.t;
      if (a < 0) return o;
      o.vis = true;
      const c = contactTime(s.enter), w = 28;
      if (a < c) {
        const p = a / c;
        if (s.enter === 1) {
          if (p < 0.83) { const q = p / 0.83, e = 1 - Math.pow(1 - q, 3); o.sc = 1.9 - 0.75 * e; o.lift = 1 - 0.55 * e; o.al = clamp01(q * 3); o.rot += s.er * (1 - e) + Math.sin(a * 6) * 0.03; }
          else { const q = (p - 0.83) / 0.17, e = q * q; o.sc = 1.15 - 0.15 * e; o.lift = 0.45 * (1 - e); }
        } else if (s.enter === 2) {
          const e = 1 - Math.pow(1 - p, 3);
          o.x += s.fromX * 520 * k * (1 - e) + s.fromY * 60 * k * (1 - e);
          o.y += s.fromY * 520 * k * (1 - e) - Math.abs(s.fromX) * 60 * k * (1 - e);
          o.lift = 0.5 * (1 - e); o.sc = 1.1 - 0.1 * e; o.al = clamp01(p * 5);
        } else if (s.enter === 3) {
          const e = p * p; o.sc = 2.8 - 1.8 * e; o.lift = 1 - e; o.al = clamp01(p * 3);
        } else {
          const e = p * p; o.sc = 1.45 - 0.45 * e; o.lift = 1 - e; o.al = clamp01(p * 4); o.rot += s.er * (1 - 0.8 * e);
        }
      } else {
        const b = a - c, amp = s.enter === 3 ? 0.24 : 0.13, wob = Math.exp(-b * 9) * Math.cos(w * b);
        o.sc = 1 - amp * wob;
        if (s.enter === 0) o.rot += s.er * 0.2 * wob;
        if (s.enter === 3) o.lift = 0.18 * Math.abs(Math.sin(b * 9)) * Math.exp(-b * 7);
        if (s.enter === 1 && b > 0.18 && b < 0.5) { const q = (b - 0.18) / 0.32; o.lift = 0.12 * Math.sin(q * PI); o.sc *= 1 + 0.02 * Math.sin(q * PI); }
      }
      return o;
    }
    const camZ = (e) => 2.75 * Math.pow(clamp01(e / tl.dive), 1.75);
    function leave(o, z, fadeFrom, fadeLen) {
      const e = t - tl.leave;
      if (e <= 0) return;
      const dz = z - camZ(e);
      if (dz <= 0.06) { o.vis = false; return; }
      const m = z / dz;
      o.x = W / 2 + (o.x - W / 2) * m; o.y = H / 2 + (o.y - H / 2) * m;
      o.sc *= m; o.lift = 0;
      o.al *= 1 - clamp01((m - fadeFrom) / fadeLen);
      if (o.al <= 0) o.vis = false;
    }
    function drawImg(src, w0, h0, cx, cy, h, rot, a) {
      if (a <= 0.003) return;
      const w = h * w0 / h0;
      g.globalAlpha = clamp01(a);
      g.setTransform(dpr * Math.cos(rot), dpr * Math.sin(rot), -dpr * Math.sin(rot), dpr * Math.cos(rot), cx * dpr, cy * dpr);
      g.drawImage(src, -w / 2, -h / 2, w, h);
    }
    function drawSticker(s, o) {
      if (!o.vis || s.image < 0) return;
      const im = imgs[s.image];
      const h = s.size * Math.min(1, im.h / im.w) * o.sc;
      const x = o.x + shakeX, y = o.y + shakeY;
      const ox = (6 + o.lift * 34) * k, oy = (9 + o.lift * 46) * k, sa = (0.30 - 0.15 * o.lift) * o.al;
      drawImg(im.sil, im.w, im.h, x + ox, y + oy, h * (1 + o.lift * 0.06) * 1.05, o.rot, sa * 0.45);
      drawImg(im.sil, im.w, im.h, x + ox, y + oy, h * (1 + o.lift * 0.06), o.rot, sa);
      drawImg(im.im, im.w, im.h, x, y, h, o.rot, o.al);
    }
    function drawStreaks() {
      const e = t - tl.leave;
      if (e <= 0 || e > tl.dive + 0.1 || streak < 0) return;
      const cz = camZ(e), mLogo = word.z / Math.max(0.05, word.z - cz);
      const sp = Math.pow(clamp01(e / tl.dive), 2) * (1 - clamp01((mLogo - 1.8) / 2.2));
      if (sp <= 0) return;
      const im = imgs[streak], maxR = Math.hypot(W / 2, H / 2) + 140 * k;
      for (let i = 0; i < 70; ++i) {
        const ang = i * 2.39996, r = ((i * 97) % 700) / 700, w = 0.5 + ((i * 53) % 10) / 10;
        const r0 = ((r + cz * 0.55) % 1) * maxR * 0.9 + 40 * k, len = (20 + sp * 260 * w) * k;
        const a = 0.32 * sp * (1 - r0 / maxR), mid = r0 + len / 2;
        g.globalAlpha = clamp01(a);
        g.setTransform(dpr * Math.cos(ang), dpr * Math.sin(ang), -dpr * Math.sin(ang), dpr * Math.cos(ang),
          (W / 2 + Math.cos(ang) * mid) * dpr, (H / 2 + Math.sin(ang) * mid) * dpr);
        const th = (1.5 + w * 2) * k;
        g.drawImage(im.im, -len / 2, -th / 2, len, th);
      }
    }
    // 貼り終わって揺れも収まった物は、1枚の絵に焼き付けて毎回は描かない（数百枚を毎フレーム描くと重いため）。
    // 重なり順を崩さないよう、前から順に、そこまで全部が止まった所までだけ焼く。潜り始めたら全部を描き直す
    const cache = document.createElement("canvas"); cache.width = cv.width; cache.height = cv.height;
    const cg = cache.getContext("2d");
    let baked = 0;
    const settled = (s) => t - contactOf(s) > 0.75;
    function bake() {
      if (t >= tl.leave) return;
      const main = g, sx = shakeX, sy = shakeY; g = cg; shakeX = shakeY = 0;
      while (baked < st.length && settled(st[baked])) { const o = stick(st[baked]); drawSticker(st[baked], o); baked++; }
      g = main; shakeX = sx; shakeY = sy;
    }
    function draw() {
      g.setTransform(1, 0, 0, 1, 0, 0); g.clearRect(0, 0, cv.width, cv.height);
      const b = t - contactOf(mascot);   // しゃもじ猫がドーンと来た瞬間だけ揺らす
      if (b > 0 && b < 0.35) { const amp = (1 - b / 0.35) * 14 * k; shakeX = Math.sin(b * 90) * amp; shakeY = Math.cos(b * 73) * amp * 0.6; }
      else shakeX = shakeY = 0;
      if (t < tl.leave) {
        bake();
        g.globalAlpha = 1; g.setTransform(1, 0, 0, 1, 0, 0);
        if (baked) g.drawImage(cache, shakeX * dpr, shakeY * dpr);
        for (let i = baked; i < st.length; i++) { const o = stick(st[i]); if (o.vis) drawSticker(st[i], o); }
      } else {
        for (const s of st) { const o = stick(s); leave(o, s.z, 2.6, 2.4); drawSticker(s, o); }
      }
      shakeX = shakeY = 0;
      for (const s of [word, mascot]) { const o = stick(s); if (t - tl.leave > tl.dive) o.vis = false; leave(o, s.z, 2.2, 2.2); drawSticker(s, o); }
      drawStreaks();
      g.globalAlpha = 1;
    }

    function pressSound(s) {
      if (t - lastPress < 0.08) return;   // 1秒に12回まで
      lastPress = t;
      const size01 = clamp01((s.size / k - 95) / 140);
      const p = Math.max(0, Math.min(3, Math.round((1 - size01) * 2 + (s.rnd - 0.5) * 1.5)));
      const c = s.x < W / 3 ? "L" : s.x > W * 2 / 3 ? "R" : "C";
      play(`press_${p}${c}`);
    }
    function events() {
      const crossed = (v) => prevT < v && v <= t;
      for (const s of st) {
        if (s.first && crossed(s.t)) play("air");
        if (crossed(contactOf(s))) { if (s.first) play("press_big"); else pressSound(s); }
        if (s.enter === 1 && crossed(contactOf(s) + 0.34)) play("press_soft");
      }
      if (crossed(contactOf(word))) play("press_big");
      if (crossed(contactOf(mascot))) play("logo");
      if (crossed(tl.leave)) play("dive");
    }
    // クリックか Esc で先へ進む。貼っている途中ならロゴの直前へ、ロゴが出ていれば潜り始めへ
    function advance() {
      if (audio && audio.state !== "running") audio.resume().catch(() => {});
      if (t >= tl.leave) return;
      if (t < tl.logo - 0.1) { t = tl.logo - 0.1; prevT = t; }
      else { t = tl.leave; prevT = tl.leave - 0.001; }
    }
    cv.addEventListener("pointerdown", (ev) => { ev.preventDefault(); advance(); });
    const onKey = (ev) => { if (ev.key === "Escape") advance(); };
    addEventListener("keydown", onKey);
    // 音は、ページを触った最初の時から鳴らせる
    const unlock = () => { if (audio && audio.state !== "running") audio.resume().catch(() => {}); };
    addEventListener("pointerdown", unlock, { once: true, capture: true });
    addEventListener("keydown", unlock, { once: true, capture: true });

    function frame(now) {
      if (done) return;
      const dt = Math.min(50, now - last) / 1000; last = now;
      prevT = t; t += dt;
      events();
      // 潜り始めたら、クリックは下のページへ通す
      if (t >= tl.leave) { cv.style.pointerEvents = "none"; hint.classList.add("out"); }
      draw();
      if (t >= tl.end) { finish(); return; }
      requestAnimationFrame(frame);
    }
    function finish() {
      done = true;
      cv.remove(); hint.remove();
      removeEventListener("keydown", onKey);
      document.body.classList.remove("booting");
      dispatchEvent(new Event("ms-boot-end"));
    }
    requestAnimationFrame((n) => { last = n; requestAnimationFrame(frame); });
  }

  const giveUp = () => { document.body.classList.remove("booting"); dispatchEvent(new Event("ms-boot-end")); };
  start().then((ok) => { if (ok === false) giveUp(); }).catch(giveUp);
})();
