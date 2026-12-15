// ============================================================
//  遊びの層 — ページの上に透明な層を重ね、その上で遊ぶ
//
//  本物（MemeSticker）がデスクトップの上に透明な層を重ねるのと同じ考え方で、
//  ページの文章の上にステッカー・メモ・弾痕を置く。
//  ・ランチャー（Ctrl+Alt+A／右下の猫）から遊びを起動・停止する
//  ・ステッカー（Ctrl+Alt+D）：倍率 0.01〜10、触り方 3種類（通常・無視・動かせる）は本物と同じ
//  ・スナイパー（Ctrl+Alt+K）：弾数・リロード・反動・弾痕の寿命は本物の値
//  ・メモ：このサイトだけの遊び
//  ・Ctrl+Alt+Q で全部隠す／出す（本物の「描画 ON/OFF」）
//  貼った物とメモは、見た人のブラウザ（localStorage）にページごとに残る
// ============================================================
(() => {
  "use strict";

  const ROOT = document.currentScript.src.replace(/js\/play\.js.*$/, "");
  const IMG = ROOT + "img/";
  const PAGE = document.body.dataset.page || "top";
  const KEY_PAGE = "memesticker.site.v1:" + PAGE;
  const KEY_RUN = "memesticker.site.v1:run";
  const KEY_HINT = "memesticker.site.v1:hint";
  const NARROW = 760;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  if (isTouch) document.body.classList.add("touch");

  // --- ステッカーの決まり（StickerDefs.h と同じ） ---
  const SCALE_MIN = 0.01, SCALE_MAX = 10;
  const INTERACT = [ // 並べて出す順番：通常・無視・動かせる
    { key: "click", label: "通常" },
    { key: "none", label: "無視" },
    { key: "drag", label: "動かせる" },
  ];

  // 貼れる画像。w,h は元の大きさ、scale は最初に貼る時の倍率
  const CATALOG = {
    cat_full: { src: "st_cat_full.png", w: 330, h: 900, scale: 0.3, name: "しゃもじ猫" },
    cat: { src: "st_cat.png", w: 192, h: 512, scale: 0.4, name: "しゃもじ猫（小）" },
    negiuo: { src: "st_negiuo.png", w: 640, h: 266, scale: 0.4, name: "ネギウオ" },
    broccoli: { src: "st_broccoli.png", w: 380, h: 512, scale: 0.3, name: "ブロッコリー" },
    wordshot: { src: "st_wordshot.png", w: 256, h: 256, scale: 0.5, name: "ワドショ" },
    logo: { src: "logo_word.png", w: 1000, h: 167, scale: 0.25, name: "ロゴ" },
    ic_sticker: { src: "ic_sticker.png", w: 128, h: 128, scale: 0.5, name: "ステッカー" },
    ic_sniper: { src: "ic_sniper.png", w: 128, h: 128, scale: 0.5, name: "スナイパー" },
    ic_shield: { src: "ic_shield.png", w: 128, h: 128, scale: 0.5, name: "シールド" },
    ic_datadiver: { src: "ic_datadiver.png", w: 128, h: 128, scale: 0.5, name: "DataDiver" },
  };

  // --- 保存（使えない環境では、その場限りで動く） ---
  function load(key, def) {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : def; } catch (e) { return def; }
  }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 残せないだけ */ } }

  const run = Object.assign({ sticker: true, memo: true }, load(KEY_RUN, {}));
  let data = load(KEY_PAGE, null);
  if (!data) data = makeDefault();
  function makeDefault() {
    const d = window.MS_DEFAULTS || {};
    const narrow = innerWidth < NARROW;
    const pick = (v) => (v && !Array.isArray(v) ? (narrow ? v.narrow : v.wide) : v) || [];
    let n = 1;
    return {
      stickers: pick(d.stickers).map((s) => Object.assign({ id: "s" + n++, interact: "click" }, s)),
      memos: pick(d.memos).map((m) => Object.assign({ id: "m" + n++ }, m)),
      next: 1000,
    };
  }
  const saveData = () => save(KEY_PAGE, data);
  const newId = (p) => p + (data.next++);

  // --- 位置：基準（左・中央・右）からのずれで持つ。本物の Placement と同じ約束 ---
  //   左 … 左端からの距離 / 中央 … 中心からのずれ / 右 … 右端からの距離。縦は上端から
  const docW = () => document.documentElement.clientWidth;
  function absX(ax, x, size) {
    const W = docW();
    if (ax === "C") return (W - size) / 2 + x;
    if (ax === "R") return W - size - x;
    return x;
  }
  function offX(ax, left, size) {
    const W = docW();
    if (ax === "C") return left - (W - size) / 2;
    if (ax === "R") return W - size - left;
    return left;
  }
  // 自動：離した所に一番近い基準へ付け替える
  function autoAnchor(left, size) {
    const c = left + size / 2, W = docW();
    return c < W / 3 ? "L" : c > (W * 2) / 3 ? "R" : "C";
  }
  const clampScale = (v) => Math.min(SCALE_MAX, Math.max(SCALE_MIN, v));

  // --- 層を作る ---
  const el = (tag, cls, html) => { const e = document.createElement(tag); if (cls) e.className = cls; if (html != null) e.innerHTML = html; return e; };
  const layer = el("div"); layer.id = "ms-layer";
  const overlay = el("div"); overlay.id = "ms-overlay";
  const canvas = el("canvas"); overlay.appendChild(canvas);
  document.body.append(layer, overlay);
  function fitLayer() {
    layer.style.height = "0px";
    layer.style.height = document.documentElement.scrollHeight + "px";
  }
  addEventListener("load", fitLayer);
  new ResizeObserver(() => { fitLayer(); renderAll(); }).observe(document.body);

  let editing = false;    // ステッカーの画面が開いている間は、どの触り方の物も掴める（本物と同じ）
  let selected = null;
  let hiddenAll = false;

  // ------------------------------------------------------------
  //  ステッカー
  // ------------------------------------------------------------
  const stEls = new Map();
  function stSize(s) {
    const c = CATALOG[s.img] || CATALOG.cat;
    return { w: c.w * s.scale, h: c.h * s.scale };
  }
  function renderSticker(s, i) {
    let e = stEls.get(s.id);
    if (!e) {
      const c = CATALOG[s.img] || CATALOG.cat;
      e = el("img", "ms-st"); e.src = IMG + c.src; e.alt = ""; e.draggable = false; e.dataset.id = s.id;
      e.addEventListener("pointerdown", (ev) => stPointerDown(ev, s.id));
      e.addEventListener("wheel", (ev) => stWheel(ev, s.id), { passive: false });
      layer.appendChild(e); stEls.set(s.id, e);
    }
    const { w, h } = stSize(s);
    let left = absX(s.ax, s.x, w);
    left = Math.min(Math.max(left, -w + 24), docW() - 24); // 画面の幅が変わっても、端は見えるように
    e.style.left = left + "px"; e.style.top = s.y + "px";
    e.style.width = w + "px"; e.style.height = h + "px";
    e.style.zIndex = 10 + i;
    e.className = "ms-st t-" + s.interact + (selected === s.id && editing ? " sel" : "");
    e.style.display = run.sticker ? "" : "none";
  }
  function renderStickers() {
    const ids = new Set(data.stickers.map((s) => s.id));
    for (const [id, e] of stEls) if (!ids.has(id)) { e.remove(); stEls.delete(id); }
    data.stickers.forEach(renderSticker);
  }
  const findSt = (id) => data.stickers.find((s) => s.id === id);

  function addSticker(img, clientX, clientY) {
    const c = CATALOG[img]; if (!c) return null;
    const s = { id: newId("s"), img, scale: c.scale, interact: "click", ax: "L", x: 0, y: 0 };
    const { w, h } = stSize(s);
    const left = clientX + scrollX - w / 2, top = clientY + scrollY - h / 2;
    s.ax = autoAnchor(left, w); s.x = offX(s.ax, left, w); s.y = Math.round(top);
    data.stickers.push(s); selected = s.id;
    saveData(); renderStickers(); renderPanel();
    return s;
  }

  // 掴んで動かす。2本指なら倍率を変える
  let gesture = null;
  function stPointerDown(ev, id) {
    const s = findSt(id); if (!s) return;
    if (!editing && s.interact !== "drag") return;
    ev.preventDefault();
    if (gesture && gesture.id === id && ev.pointerType === "touch") { // 2本目の指
      gesture.p2 = { id: ev.pointerId, x: ev.clientX, y: ev.clientY };
      gesture.dist0 = Math.hypot(gesture.p2.x - gesture.p1.x, gesture.p2.y - gesture.p1.y) || 1;
      gesture.scale0 = s.scale;
      return;
    }
    const e = stEls.get(id);
    if (editing) { selected = id; renderStickers(); renderPanel(); }
    // 掴んだ物は手前に出すが、離したら並び順（＝重なり順）に戻す。本物と同じ
    e.style.zIndex = 1000; e.classList.add("grab");
    const r = e.getBoundingClientRect();
    gesture = { id, p1: { id: ev.pointerId, x: ev.clientX, y: ev.clientY }, dx: ev.clientX - r.left, dy: ev.clientY - r.top, moved: false };
  }
  addEventListener("pointermove", (ev) => {
    if (!gesture) return;
    const s = findSt(gesture.id), e = stEls.get(gesture.id); if (!s || !e) return;
    if (gesture.p2 && ev.pointerId === gesture.p2.id) { gesture.p2.x = ev.clientX; gesture.p2.y = ev.clientY; }
    else if (ev.pointerId === gesture.p1.id) { gesture.p1.x = ev.clientX; gesture.p1.y = ev.clientY; }
    else return;
    if (gesture.p2) {
      const d = Math.hypot(gesture.p2.x - gesture.p1.x, gesture.p2.y - gesture.p1.y);
      const old = stSize(s), cx = parseFloat(e.style.left) + old.w / 2, cy = parseFloat(e.style.top) + old.h / 2;
      s.scale = clampScale(gesture.scale0 * d / gesture.dist0);
      const nw = stSize(s);
      e.style.width = nw.w + "px"; e.style.height = nw.h + "px";
      e.style.left = cx - nw.w / 2 + "px"; e.style.top = cy - nw.h / 2 + "px";
      gesture.moved = true; renderPanelValues();
      return;
    }
    e.style.left = ev.clientX - gesture.dx + scrollX + "px";
    e.style.top = ev.clientY - gesture.dy + scrollY + "px";
    gesture.moved = true;
  });
  function endGesture(ev) {
    if (!gesture) return;
    if (gesture.p2 && ev.pointerId === gesture.p2.id) { gesture.p2 = null; return; }
    if (ev.pointerId !== gesture.p1.id) return;
    const s = findSt(gesture.id), e = stEls.get(gesture.id);
    if (s && e && gesture.moved) {
      const { w } = stSize(s), left = parseFloat(e.style.left);
      s.ax = autoAnchor(left, w); s.x = Math.round(offX(s.ax, left, w)); s.y = Math.round(parseFloat(e.style.top));
      saveData();
    }
    gesture = null;
    renderStickers();
  }
  addEventListener("pointerup", endGesture);
  addEventListener("pointercancel", endGesture);
  // 2本指の操作の間は、ページが動かないように
  addEventListener("touchmove", (ev) => { if (gesture) ev.preventDefault(); }, { passive: false });

  function stWheel(ev, id) {
    if (!editing || selected !== id) return;
    ev.preventDefault();
    const s = findSt(id), e = stEls.get(id);
    const old = stSize(s), cx = parseFloat(e.style.left) + old.w / 2, cy = parseFloat(e.style.top) + old.h / 2;
    s.scale = clampScale(s.scale * (ev.deltaY < 0 ? 1.1 : 1 / 1.1));
    const nw = stSize(s);
    s.ax = autoAnchor(cx - nw.w / 2, nw.w); s.x = Math.round(offX(s.ax, cx - nw.w / 2, nw.w)); s.y = Math.round(cy - nw.h / 2);
    saveData(); renderStickers(); renderPanelValues();
  }

  // ------------------------------------------------------------
  //  メモ（このサイトだけの遊び）
  // ------------------------------------------------------------
  const memoEls = new Map();
  const MEMO_W = 210;
  function renderMemos() {
    const ids = new Set(data.memos.map((m) => m.id));
    for (const [id, e] of memoEls) if (!ids.has(id)) { e.remove(); memoEls.delete(id); }
    data.memos.forEach((m, i) => {
      let e = memoEls.get(m.id);
      if (!e) {
        e = el("div", "ms-memo");
        const bar = el("div", "bar", "<span>≡ メモ</span>");
        const x = el("button", "", "×"); x.title = "消す"; x.setAttribute("aria-label", "メモを消す");
        bar.appendChild(x);
        const body = el("div", "body"); body.contentEditable = "true"; body.spellcheck = false; body.textContent = m.text || "";
        let t = 0;
        body.addEventListener("input", () => { m.text = body.innerText; clearTimeout(t); t = setTimeout(saveData, 300); });
        x.addEventListener("click", () => { data.memos = data.memos.filter((q) => q.id !== m.id); saveData(); renderMemos(); });
        bar.addEventListener("pointerdown", (ev) => memoDown(ev, m, e));
        e.append(bar, body); layer.appendChild(e); memoEls.set(m.id, e);
      }
      let left = absX(m.ax, m.x, MEMO_W);
      left = Math.min(Math.max(left, 0), Math.max(0, docW() - MEMO_W));
      e.style.left = left + "px"; e.style.top = m.y + "px"; e.style.zIndex = 500 + i;
      e.style.display = run.memo ? "" : "none";
    });
  }
  function memoDown(ev, m, e) {
    if (ev.target.tagName === "BUTTON") return;
    ev.preventDefault();
    const r = e.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
    const move = (q) => { e.style.left = q.clientX - dx + scrollX + "px"; e.style.top = q.clientY - dy + scrollY + "px"; };
    const up = () => {
      removeEventListener("pointermove", move); removeEventListener("pointerup", up);
      const left = parseFloat(e.style.left);
      m.ax = autoAnchor(left, MEMO_W); m.x = Math.round(offX(m.ax, left, MEMO_W)); m.y = Math.round(parseFloat(e.style.top));
      // 最後に触った物を手前に
      data.memos = data.memos.filter((q) => q !== m).concat(m);
      saveData(); renderMemos();
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  }
  function addMemo() {
    if (!run.memo) { run.memo = true; save(KEY_RUN, run); }
    const left = scrollX + innerWidth / 2 - MEMO_W / 2 + (Math.random() * 60 - 30);
    const top = scrollY + innerHeight / 2 - 60 + (Math.random() * 60 - 30);
    const ax = autoAnchor(left, MEMO_W);
    const m = { id: newId("m"), ax, x: Math.round(offX(ax, left, MEMO_W)), y: Math.round(top), text: "" };
    data.memos.push(m); saveData(); renderMemos(); renderLauncher();
    const body = memoEls.get(m.id).querySelector(".body"); body.focus();
  }

  function renderAll() { renderStickers(); renderMemos(); }

  // ------------------------------------------------------------
  //  スナイパー（SniperPlugin.cpp の値をそのまま使う）
  // ------------------------------------------------------------
  const SN = {
    HOLE: 125, DIM: 0.72,                 // 覗き穴の一辺・暗幕の濃さ
    MAG: 10, RELOAD_MS: 900,              // 弾数・リロードの時間
    HOLE_SIZE: 96, FRAMES: 8,             // 弾痕（4x2のスプライト）
    MAX_HOLES: 40, SOFT_HOLES: 20, LONG_MS: 10000, SHORT_MS: 2000, // 弾痕の寿命の三段構え
    KICK_UP: 65, KICK_SIDE: 25, RECOIL_TAU: 140, // 反動
    SHELL_DELAY: 300,                     // 発砲から薬莢が落ちるまで
    TOUCH_LIFT: 90,                       // スマホ：指で隠れないよう、照準を指の上に出す
  };
  const se = {};
  for (const n of ["shot", "reload", "shell"]) { const a = new Audio(ROOT + "se/" + n + ".mp3"); a.preload = "auto"; se[n] = a; }
  function play(n) { try { const a = se[n].cloneNode(); a.volume = 0.6; a.play().catch(() => {}); } catch (e) { /* 鳴らせないだけ */ } }

  const sn = { on: false, aiming: false, ammo: SN.MAG, reload: 0, rx: 0, ry: 0, cx: innerWidth / 2, cy: innerHeight / 2,
    holes: [], shells: [], last: 0, raf: 0 };
  const aimX = () => sn.cx + sn.rx, aimY = () => sn.cy + sn.ry;

  function sniperStart() {
    if (sn.on) return;
    Object.assign(sn, { on: true, aiming: false, ammo: SN.MAG, reload: 0, rx: 0, ry: 0, shells: [] });
    if (isTouch) overlay.classList.add("touchcap");
    play("reload"); // 構えた合図
    sn.last = performance.now(); sn.raf = requestAnimationFrame(sniperTick);
    renderLauncher();
  }
  function sniperStop() {
    if (!sn.on) return;
    sn.on = false; setAim(false);
    overlay.classList.remove("touchcap");
    for (const h of sn.holes) h.el.remove();
    sn.holes = []; sn.shells = [];
    cancelAnimationFrame(sn.raf);
    const g = canvas.getContext("2d"); g.clearRect(0, 0, canvas.width, canvas.height);
    renderLauncher();
  }
  function setAim(on) {
    if (sn.aiming === on) return;
    sn.aiming = on; overlay.classList.toggle("aim", on);
    if (!on) { sn.rx = sn.ry = 0; }
  }
  function shoot() {
    if (sn.ammo <= 0 || sn.reload > 0) return;
    sn.ammo--;
    const e = el("div", "ms-hole");
    const f = Math.floor(Math.random() * SN.FRAMES);
    e.style.backgroundPosition = `${-(f % 4) * SN.HOLE_SIZE}px ${-Math.floor(f / 4) * SN.HOLE_SIZE}px`;
    e.style.left = aimX() + scrollX - SN.HOLE_SIZE / 2 + "px";
    e.style.top = aimY() + scrollY - SN.HOLE_SIZE / 2 + "px";
    e.style.zIndex = 900;
    layer.appendChild(e);
    // 枚数が増えるほど短命にする。撃ちまくった時に古い跡が流れていく
    sn.holes.push({ el: e, life: sn.holes.length < SN.SOFT_HOLES ? SN.LONG_MS : SN.SHORT_MS });
    while (sn.holes.length > SN.MAX_HOLES) sn.holes.shift().el.remove();
    sn.ry -= SN.KICK_UP; sn.rx += SN.KICK_SIDE * (Math.random() * 2 - 1);
    play("shot"); sn.shells.push(SN.SHELL_DELAY);
    if (sn.ammo === 0) beginReload();
  }
  function beginReload() {
    if (sn.ammo >= SN.MAG || sn.reload > 0) return;
    sn.reload = SN.RELOAD_MS; play("reload");
  }
  function sniperTick(now) {
    if (!sn.on) return;
    const dt = Math.min(100, now - sn.last); sn.last = now;
    if (sn.reload > 0) { sn.reload -= dt; if (sn.reload <= 0) { sn.reload = 0; sn.ammo = SN.MAG; } }
    const k = Math.min(1, dt / SN.RECOIL_TAU); sn.rx -= sn.rx * k; sn.ry -= sn.ry * k;
    sn.shells = sn.shells.map((t) => t - dt).filter((t) => { if (t <= 0) { play("shell"); return false; } return true; });
    sn.holes = sn.holes.filter((h) => { h.life -= dt; if (h.life <= 0) { h.el.remove(); return false; } return true; });
    drawSniper();
    sn.raf = requestAnimationFrame(sniperTick);
  }

  function drawSniper() {
    const dpr = devicePixelRatio || 1, W = innerWidth, H = innerHeight;
    if (canvas.width !== Math.round(W * dpr) || canvas.height !== Math.round(H * dpr)) { canvas.width = W * dpr; canvas.height = H * dpr; }
    const g = canvas.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0); g.clearRect(0, 0, W, H);
    const bar = (x, y, w, h, a) => { g.fillStyle = `rgba(242,250,230,${a})`; g.fillRect(x, y, w, h); };
    if (sn.aiming) {
      const cx = Math.round(aimX()), cy = Math.round(aimY()), half = SN.HOLE / 2;
      const l = cx - half, r = cx + half, t = cy - half, b = cy + half;
      // 暗幕。覗き穴のぶんだけ4枚に分けて塗り、真ん中は塗らない
      g.fillStyle = `rgba(0,0,0,${SN.DIM})`;
      g.fillRect(0, 0, W, t); g.fillRect(0, b, W, H - b); g.fillRect(0, t, l, b - t); g.fillRect(r, t, W - r, b - t);
      drawReticle(bar, cx, cy);
    }
    drawHud(bar, W, H);
  }
  function drawReticle(bar, cx, cy) {
    const a = 0.9, h = SN.HOLE / 2 | 0, inner = (h * 2 / 3) | 0;
    bar(cx - h, cy - 1, h - inner, 2, a); bar(cx + inner, cy - 1, h - inner, 2, a);
    bar(cx - 1, cy - h, 2, h - inner, a); bar(cx - 1, cy + inner, 2, h - inner, a);
    bar(cx - inner, cy, inner * 2, 1, a * 0.9); bar(cx, cy - inner, 1, inner * 2, a * 0.9);
    const step = Math.max(4, (inner / 7) | 0);
    for (let i = 1; i * step <= inner - step / 2; ++i) {
      const d = i * step, len = i % 5 === 0 ? 11 : 6;
      bar(cx - d, cy - len / 2, 1, len, a); bar(cx + d, cy - len / 2, 1, len, a);
      bar(cx - len / 2, cy - d, len, 1, a); bar(cx - len / 2, cy + d, len, 1, a);
    }
    const c = (h / 3) | 0, th = 2, l = cx - h, rr = cx + h, t = cy - h, bm = cy + h, ca = 0.7;
    bar(l, t, c, th, ca); bar(l, t, th, c, ca); bar(rr - c, t, c, th, ca); bar(rr - th, t, th, c, ca);
    bar(l, bm - th, c, th, ca); bar(l, bm - c, th, c, ca); bar(rr - c, bm - th, c, th, ca); bar(rr - th, bm - c, th, c, ca);
  }
  let hudClose = null, hudReload = null;
  function drawHud(bar, W, H) {
    const g = canvas.getContext("2d");
    { const mx = 20, my = 20, c = 75, th = 3, a = 0.55; // 四隅の角
      bar(mx, my, c, th, a); bar(mx, my, th, c, a); bar(W - mx - c, my, c, th, a); bar(W - mx - th, my, th, c, a);
      bar(mx, H - my - th, c, th, a); bar(mx, H - my - c, th, c, a); bar(W - mx - c, H - my - th, c, th, a); bar(W - mx - th, H - my - c, th, c, a); }
    const baseY = H - 100, cx = W / 2 | 0;
    { const halfGap = 130, len = Math.max(0, Math.min(240, cx - halfGap - 24)), th = 2, cap = 10, a = 0.45;
      if (len > 0) {
        bar(cx - halfGap - len, baseY, len, th, a); bar(cx + halfGap, baseY, len, th, a);
        bar(cx - halfGap - len, baseY - cap, th, cap, a); bar(cx + halfGap + len - th, baseY - cap, th, cap, a);
      } }
    const bw = 6, bh = 22, sp = 5, total = SN.MAG * (bw + sp) - sp, x0 = cx - total / 2, y0 = baseY - 12 - bh;
    for (let i = 0; i < SN.MAG; ++i) bar(x0 + i * (bw + sp), y0, bw, bh, i < sn.ammo ? 0.8 : 0.15);
    const prog = sn.reload > 0 ? 1 - sn.reload / SN.RELOAD_MS : -1;
    if (prog >= 0) bar(x0, y0 + bh + 4, total * prog, 2, 0.8);
    g.font = "15px 'Noto Sans JP', 'Noto Sans CJK JP', sans-serif"; g.textAlign = "center"; g.textBaseline = "alphabetic";
    g.fillStyle = "rgba(242,250,230,0.95)";
    g.fillText(prog >= 0 ? "RELOAD" : `${sn.ammo} / ${SN.MAG}`, cx, y0 - 10);
    hudReload = { l: x0 - 20, t: y0 - 30, r: x0 + total + 20, b: baseY + 4 };
    // しまうキーを薄く出す（やめ方がすぐ分かるように）。スマホでは押せる所にする
    const txt = isTouch ? "×  Close" : "Ctrl+Alt+K  Close";
    g.fillStyle = "rgba(242,250,230,0.5)"; g.font = "13px 'Noto Sans JP', 'Noto Sans CJK JP', sans-serif";
    g.fillText(txt, cx, baseY + 24);
    hudClose = { l: cx - 70, t: baseY + 6, r: cx + 70, b: baseY + 36 };
    if (isTouch && !sn.aiming) {
      g.fillStyle = "rgba(242,250,230,0.5)";
      g.fillText("押したまま狙って、離すと撃つ　弾を押すとリロード", cx, baseY + 48);
    }
  }
  const inRect = (r, x, y) => r && x >= r.l && x <= r.r && y >= r.t && y <= r.b;

  // マウス：右クリック押しっぱなしで覗く、左で撃つ、中でリロード。
  // 右・中クリックは、動いている間はページに渡さない（本物では基盤に専有を頼んでいる）
  addEventListener("mousedown", (ev) => {
    if (!sn.on || isTouch) return;
    sn.cx = ev.clientX; sn.cy = ev.clientY;
    if (ev.button === 2) { setAim(true); ev.preventDefault(); }
    else if (ev.button === 1) { beginReload(); ev.preventDefault(); }
    else if (ev.button === 0 && sn.aiming) { shoot(); ev.preventDefault(); ev.stopPropagation(); }
  }, true);
  addEventListener("mouseup", (ev) => { if (sn.on && ev.button === 2) setAim(false); }, true);
  addEventListener("mousemove", (ev) => { sn.cx = ev.clientX; sn.cy = ev.clientY; }, { passive: true });
  addEventListener("contextmenu", (ev) => { if (sn.on && !isTouch) ev.preventDefault(); }, true);
  addEventListener("blur", () => setAim(false));
  // 覗いている間のクリックは全部この層で受ける（下のリンクが反応しないように）
  overlay.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); });

  // スマホ：押したまま狙い、離すと撃つ
  let touchAim = null;
  overlay.addEventListener("pointerdown", (ev) => {
    if (!sn.on || ev.pointerType === "mouse") return;
    ev.preventDefault();
    if (inRect(hudClose, ev.clientX, ev.clientY)) { sniperStop(); return; }
    if (inRect(hudReload, ev.clientX, ev.clientY)) { beginReload(); return; }
    touchAim = ev.pointerId;
    sn.cx = ev.clientX; sn.cy = ev.clientY - SN.TOUCH_LIFT; setAim(true);
  });
  overlay.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== touchAim) return;
    sn.cx = ev.clientX; sn.cy = ev.clientY - SN.TOUCH_LIFT;
  });
  const touchEnd = (ev) => {
    if (ev.pointerId !== touchAim) return;
    touchAim = null; shoot(); setAim(false);
  };
  overlay.addEventListener("pointerup", touchEnd);
  overlay.addEventListener("pointercancel", (ev) => { if (ev.pointerId === touchAim) { touchAim = null; setAim(false); } });

  // ------------------------------------------------------------
  //  基盤のUI：ランチャー・ステッカーの画面・右下の猫
  // ------------------------------------------------------------
  function makeWin(id, title, extra) {
    const w = el("div", "ms-ui ms-win"); w.id = id; w.hidden = true;
    const t = el("div", "title", `<b>${title}</b>`);
    if (extra) t.append(...extra);
    const x = el("button", "ms-x", "×"); x.setAttribute("aria-label", "閉じる"); t.appendChild(x);
    w.appendChild(t); document.body.appendChild(w);
    // 題の行を掴んだ時だけ動く（中の操作と取り合わない）
    t.addEventListener("pointerdown", (ev) => {
      if (ev.target.closest("button")) return;
      ev.preventDefault();
      const r = w.getBoundingClientRect(), dx = ev.clientX - r.left, dy = ev.clientY - r.top;
      const mv = (q) => {
        w.style.left = Math.min(Math.max(0, q.clientX - dx), innerWidth - 60) + "px";
        w.style.top = Math.min(Math.max(0, q.clientY - dy), innerHeight - 40) + "px";
        w.style.right = "auto"; w.style.bottom = "auto";
      };
      const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
    });
    return { w, x };
  }

  // ランチャー
  const L = makeWin("ms-launcher", "ランチャー");
  const lBody = el("div"); L.w.appendChild(lBody);
  L.w.appendChild(el("div", "ms-foot", isTouch ? "右下の猫でも開け閉めできます" :
    "Ctrl+Alt+A で閉じる　Ctrl+Alt+Q で全部隠す"));
  L.x.addEventListener("click", () => toggleLauncher(false));
  function row(icon, name, key, running, buttons) {
    const r = el("div", "row");
    r.appendChild(el("span", "dot" + (running ? " run" : "")));
    r.appendChild(typeof icon === "string" ? Object.assign(el("img"), { src: IMG + icon, alt: "" }) : icon);
    r.appendChild(el("span", "n", `${name}<span class="k">${running ? "▶ 動作中" : "■ 停止"}${key && !isTouch ? "　" + key : ""}</span>`));
    const b = el("span", "btns");
    for (const [label, fn] of buttons) { const bt = el("button", "ms-btn", label); bt.addEventListener("click", fn); b.appendChild(bt); }
    r.appendChild(b);
    return r;
  }
  function renderLauncher() {
    lBody.innerHTML = "";
    lBody.appendChild(row("ic_sticker.png", "ステッカー", "Ctrl+Alt+D", run.sticker, run.sticker
      ? [["開く", () => togglePanel(true)], ["停止", () => setRun("sticker", false)]]
      : [["起動", () => { setRun("sticker", true); togglePanel(true); }]]));
    lBody.appendChild(row("ic_sniper.png", "スナイパー", "Ctrl+Alt+K", sn.on, sn.on
      ? [["停止", sniperStop]] : [["起動", () => { sniperStart(); if (isTouch) toggleLauncher(false); }]]));
    lBody.appendChild(row(el("span", "memoic", "✎"), "メモ", "", run.memo, run.memo
      ? [["＋", addMemo], ["停止", () => setRun("memo", false)]] : [["起動", () => setRun("memo", true)]]));
  }
  function setRun(k, v) {
    run[k] = v; save(KEY_RUN, run);
    if (k === "sticker" && !v) togglePanel(false);
    renderAll(); renderLauncher();
  }
  function toggleLauncher(v) {
    const show = v == null ? L.w.hidden : v;
    if (show && hiddenAll) setHidden(false);
    L.w.hidden = !show;
    if (show) { renderLauncher(); hideToast(); }
  }

  // ステッカーの画面
  const bDef = el("button", "ms-btn", "Default"); bDef.title = "このページの最初の配置に戻す";
  const bClr = el("button", "ms-btn", "Clear"); bClr.title = "このページのステッカーを全部外す";
  const P = makeWin("ms-panel", "ステッカー", [bDef, bClr]);
  const grid = el("div", "grid"); P.w.appendChild(grid);
  for (const [k, c] of Object.entries(CATALOG)) {
    const b = el("button", "", `<img src="${IMG + c.src}" alt="">`); b.title = c.name + "（押すと真ん中に貼る・ページへドラッグして貼る）";
    b.addEventListener("pointerdown", (ev) => {
      ev.preventDefault();
      const sx = ev.clientX, sy = ev.clientY; let made = null;
      const mv = (q) => {
        if (!made && Math.hypot(q.clientX - sx, q.clientY - sy) > 8) {
          made = addSticker(k, q.clientX, q.clientY);
          const e = stEls.get(made.id), r = e.getBoundingClientRect();
          e.style.zIndex = 1000;
          gesture = { id: made.id, p1: { id: q.pointerId, x: q.clientX, y: q.clientY }, dx: r.width / 2, dy: r.height / 2, moved: true };
        }
      };
      const up = (q) => {
        removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
        if (!made) addSticker(k, innerWidth / 2, innerHeight / 2 - 40);
      };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
    });
    grid.appendChild(b);
  }
  const selBox = el("div", "sec2"); P.w.appendChild(selBox);
  P.w.appendChild(el("div", "ms-foot", isTouch
    ? "指で動かす・2本指で大きさ　貼った物はこのブラウザにだけ残ります"
    : "ドラッグで動かす・ホイールで倍率　貼った物はこのブラウザにだけ残ります"));
  P.x.addEventListener("click", () => togglePanel(false));
  bDef.addEventListener("click", () => {
    const d = makeDefault(); data.stickers = d.stickers; selected = null; saveData(); renderStickers(); renderPanel();
  });
  bClr.addEventListener("click", () => { data.stickers = []; selected = null; saveData(); renderStickers(); renderPanel(); });

  let scaleInput = null;
  function renderPanel() {
    selBox.innerHTML = "";
    const s = selected && findSt(selected);
    if (!s) { selBox.appendChild(el("div", "none", "貼った物を選ぶと、倍率と触り方を変えられます")); return; }
    const r1 = el("div", "r", `<span>倍率</span>`);
    scaleInput = el("input"); scaleInput.type = "text"; scaleInput.inputMode = "decimal";
    scaleInput.value = fmt(s.scale);
    scaleInput.addEventListener("change", () => {
      const v = parseFloat(scaleInput.value);
      if (v > 0) { s.scale = clampScale(v); saveData(); renderStickers(); }
      scaleInput.value = fmt(s.scale);
    });
    r1.append(scaleInput, el("span", "none", `${SCALE_MIN}〜${SCALE_MAX}`));
    const r2 = el("div", "r", `<span>触り方</span>`);
    const seg = el("span", "seg");
    for (const it of INTERACT) {
      const b = el("button", "ms-btn" + (s.interact === it.key ? " on" : ""), it.label);
      b.title = { click: "クリックできる。動かせない", none: "クリックは下のページへ抜ける", drag: "マウスや指で動かせる" }[it.key];
      b.addEventListener("click", () => { s.interact = it.key; saveData(); renderStickers(); renderPanel(); });
      seg.appendChild(b);
    }
    r2.appendChild(seg);
    const r3 = el("div", "r", `<span>重なり</span>`);
    const i = data.stickers.indexOf(s);
    const up = el("button", "ms-btn", "▲ 手前"), dn = el("button", "ms-btn", "▼ 奥"), rm = el("button", "ms-btn", "外す");
    up.disabled = i === data.stickers.length - 1; dn.disabled = i === 0;
    up.addEventListener("click", () => { swap(i, i + 1); });
    dn.addEventListener("click", () => { swap(i, i - 1); });
    rm.addEventListener("click", () => { data.stickers.splice(i, 1); selected = null; saveData(); renderStickers(); renderPanel(); });
    r3.append(up, dn, rm);
    selBox.append(r1, r2, r3);
  }
  function renderPanelValues() { const s = selected && findSt(selected); if (s && scaleInput) scaleInput.value = fmt(s.scale); }
  const fmt = (v) => String(+v.toPrecision(4));
  function swap(a, b) {
    const st = data.stickers; if (b < 0 || b >= st.length) return;
    [st[a], st[b]] = [st[b], st[a]]; saveData(); renderStickers(); renderPanel();
  }
  function togglePanel(v) {
    const show = v == null ? P.w.hidden : v;
    if (show && !run.sticker) { run.sticker = true; save(KEY_RUN, run); }
    if (show && hiddenAll) setHidden(false);
    P.w.hidden = !show; editing = show;
    layer.classList.toggle("edit", show);
    if (!show) selected = null;
    renderStickers(); renderPanel(); renderLauncher();
    if (show && isTouch) L.w.hidden = true; // スマホでは画面が狭いので、どちらか1つ
  }
  // 編集中に何も無い所を押したら、選ぶのをやめる
  addEventListener("pointerdown", (ev) => {
    if (editing && !ev.target.closest(".ms-st, .ms-ui")) { selected = null; renderStickers(); renderPanel(); }
  });

  // 右下の猫（本物の通知領域の猫と同じ役目）
  const corner = el("button", "ms-ui"); corner.id = "ms-corner";
  corner.innerHTML = `<img src="${IMG}st_cat.png" alt="">`;
  corner.setAttribute("aria-label", "ランチャーを開く");
  corner.title = isTouch ? "ランチャー" : "ランチャー（Ctrl+Alt+A）";
  corner.addEventListener("click", () => toggleLauncher());
  document.body.appendChild(corner);

  // 全部隠す／出す（本物の「描画 ON/OFF」）
  function setHidden(v) {
    hiddenAll = v;
    layer.classList.toggle("hidden", v); overlay.classList.toggle("hidden", v);
    if (v) { L.w.hidden = true; togglePanel(false); }
  }

  // ホットキー。キーは本物の既定と同じ
  addEventListener("keydown", (ev) => {
    if (!(ev.ctrlKey && ev.altKey) || ev.shiftKey || ev.metaKey) return;
    const act = { KeyA: () => toggleLauncher(), KeyD: () => togglePanel(), KeyK: () => (sn.on ? sniperStop() : sniperStart()),
      KeyQ: () => setHidden(!hiddenAll) }[ev.code];
    if (act) { ev.preventDefault(); act(); }
  });

  // ページの中の「ランチャーを開く」などのボタン
  document.addEventListener("click", (ev) => {
    const b = ev.target.closest("[data-ms]"); if (!b) return;
    ev.preventDefault();
    ({ launcher: () => toggleLauncher(true), sticker: () => togglePanel(true), sniper: sniperStart, memo: addMemo })[b.dataset.ms]?.();
  });

  // 初めて来た人へのひと言（1回の訪問に1度）
  let toast = null;
  function hideToast() { if (toast) { toast.classList.add("out"); setTimeout(() => toast && toast.remove(), 500); } }
  try {
    if (!sessionStorage.getItem(KEY_HINT)) {
      sessionStorage.setItem(KEY_HINT, "1");
      toast = el("div", "ms-ui", isTouch ? "右下の猫から、このページで遊べます"
        : "<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>A</kbd> で、このページで遊べます");
      toast.id = "ms-toast"; document.body.appendChild(toast);
      setTimeout(hideToast, 7000);
    }
  } catch (e) { /* 出さないだけ */ }

  fitLayer(); renderAll(); renderLauncher();
})();
