// ============================================================
//  遊びの層 — ページの上に透明な層を重ね、その上で遊ぶ
//
//  本物（MemeSticker）がデスクトップの上に透明な層を重ねるのと同じ考え方で、
//  ページの文章の上にステッカー・メモ・弾痕を置く。
//  ・ランチャー（Ctrl+Alt+A／右下の猫）から遊びを起動・停止し、最初の状態に戻す
//  ・ステッカー（Ctrl+Alt+D）：貼る・動かす・大きさ（0.01〜10）・重なり順（一覧の上が手前）
//  ・スナイパー（Ctrl+Alt+K）：弾数・リロード・反動・弾痕の寿命は本物の値
//  ・シールド（Ctrl+Alt+J）：shield.js の小さな窓で遊ぶミニゲーム
//  ・メモ：ページのどこにでも付箋を貼る
//  ・Ctrl+Alt+Q で全部隠す／出す
//  貼った物とメモは、見た人のブラウザ（localStorage）にページごとに残る。外へは何も送らない
// ============================================================
(() => {
  "use strict";

  const ROOT = document.currentScript.src.replace(/js\/play\.js.*$/, "");
  const IMG = ROOT + "img/";
  const PAGE = document.body.dataset.page || "top";
  const PFX = "memesticker.site.v1:";
  const KEY_PAGE = PFX + PAGE;
  const KEY_RUN = PFX + "run";
  const KEY_HINT = PFX + "hint";
  const NARROW = 760;
  const isTouch = matchMedia("(pointer: coarse)").matches;
  if (isTouch) document.body.classList.add("touch");

  const SCALE_MIN = 0.01, SCALE_MAX = 10;   // 倍率の範囲（本物と同じ）

  // 貼れる画像。w,h は元の大きさ、scale は最初に貼る時の倍率
  const GROUPS = [
    ["キャラ", {
      cat_full: ["st_cat_full.png", 330, 900, 0.3, "しゃもじ猫"],
      cat: ["st_cat.png", 192, 512, 0.4, "しゃもじ猫（小）"],
      negiuo: ["st_negiuo.png", 640, 266, 0.4, "ネギウオ"],
      broccoli: ["st_broccoli.png", 380, 512, 0.3, "ブロッコリー"],
      wordshot: ["st_wordshot.png", 256, 256, 0.5, "ワドショ"],
    }],
    ["記号", {
      mk_exq: ["mk_exq.png", 160, 160, 0.6, "!?"],
      mk_ex: ["mk_ex.png", 55, 160, 0.6, "!"],
      mk_q: ["mk_q.png", 96, 160, 0.6, "?"],
      mk_heart: ["mk_heart.png", 150, 137, 0.5, "ハート"],
      mk_diamond: ["mk_diamond.png", 123, 150, 0.5, "◇"],
      mk_star: ["mk_star.png", 150, 143, 0.5, "星"],
      mk_sparkle: ["mk_sparkle.png", 140, 140, 0.5, "キラッ"],
      mk_sweat: ["mk_sweat.png", 76, 130, 0.5, "汗"],
      mk_anger: ["mk_anger.png", 140, 140, 0.5, "怒り"],
      mk_note: ["mk_note.png", 143, 150, 0.5, "音符"],
      mk_bubble: ["mk_bubble.png", 170, 144, 0.6, "吹き出し"],
      mk_dots: ["mk_dots.png", 160, 47, 0.6, "…"],
    }],
    ["アイコン", {
      logo: ["logo_word.png", 1000, 167, 0.25, "ロゴ"],
      ic_sticker: ["ic_sticker.png", 128, 128, 0.5, "ステッカー"],
      ic_sniper: ["ic_sniper.png", 128, 128, 0.5, "スナイパー"],
      ic_shield: ["ic_shield.png", 128, 128, 0.5, "シールド"],
      ic_datadiver: ["ic_datadiver.png", 128, 128, 0.5, "DataDiver"],
    }],
  ];
  // 一覧には出さず、ページの最初の配置でだけ使う物（「はがして読む」の箱のふた）
  const HIDDEN = {
    cover_wide: ["cover_wide.png", 598, 214, 1, "ふた"],
    cover_tall: ["cover_tall.png", 598, 418, 1, "ふた"],
  };
  const CATALOG = {};
  for (const [k, v] of Object.entries(HIDDEN)) CATALOG[k] = { src: v[0], w: v[1], h: v[2], scale: v[3], name: v[4] };
  for (const [, g] of GROUPS) for (const [k, v] of Object.entries(g)) CATALOG[k] = { src: v[0], w: v[1], h: v[2], scale: v[3], name: v[4] };

  // --- 保存（使えない環境では、その場限りで動く） ---
  function load(key, def) {
    try { const s = localStorage.getItem(key); return s ? JSON.parse(s) : def; } catch (e) { return def; }
  }
  function save(key, v) { try { localStorage.setItem(key, JSON.stringify(v)); } catch (e) { /* 残せないだけ */ } }

  const RUN_DEFAULT = { sticker: true, memo: true };
  const run = Object.assign({}, RUN_DEFAULT, load(KEY_RUN, {}));
  // 最初の配置（作者が決めた物）と、見た人が足した物を分けて扱う。
  // 最初の配置の物は def（決まった名前）を付け、保存しない。開くたびに、その画面の大きさの最初の配置から始める
  // （動かしても次は元の所。サイトを直した時に前の配置が残らず、PCとスマホで行き来しても増えない）。
  // 残すのは、見た人が足したステッカーとメモだけ
  const DATA_VER = 3;
  let data = mergeDefaults(load(KEY_PAGE, null));
  function makeDefault() {
    const d = window.MS_DEFAULTS || {};
    const narrow = innerWidth < NARROW;
    const tag = narrow ? "n:" : "w:";
    const pick = (v) => (v && !Array.isArray(v) ? (narrow ? v.narrow : v.wide) : v) || [];
    const count = {};
    const defId = (name) => { count[name] = (count[name] || 0) + 1; return tag + name + ":" + count[name]; };
    let n = 1;
    return {
      ver: DATA_VER,
      stickers: pick(d.stickers).map((s) => {
        const o = Object.assign({ id: "s" + n++, interact: "fixed" }, s);
        o.def = s.def || defId(s.img);
        // fit：基準の箱の幅に対する割合で大きさを決める（機種ごとの幅の違いに合わせる）
        const box = o.fit && o.el && document.getElementById(o.el), c = CATALOG[o.img];
        if (box && c) { o.scale = Math.min(10, Math.max(0.01, box.getBoundingClientRect().width * o.fit / c.w)); }
        delete o.fit;
        return o;
      }),
      memos: pick(d.memos).map((m) => Object.assign({ id: "m" + n++, def: m.def || defId("memo") }, m)),
      next: 1000,
      changed: false,
    };
  }
  function mergeDefaults(saved) {
    const fresh = makeDefault();
    if (!saved || saved.ver !== DATA_VER) return fresh;   // 以前の形は、最初の配置からやり直す
    const mine = (list) => (list || []).filter((o) => !o.def);
    const stickers = fresh.stickers.concat(mine(saved.stickers));
    const memos = fresh.memos.concat(mine(saved.memos));
    return { ver: DATA_VER, stickers, memos, next: Math.max(saved.next || 1000, 1000), changed: stickers.length + memos.length > fresh.stickers.length + fresh.memos.length };
  }
  // 保存するのは見た人が足した物だけ
  function saveData() {
    data.changed = data.stickers.some((o) => !o.def) || data.memos.some((o) => !o.def);
    save(KEY_PAGE, { ver: DATA_VER, stickers: data.stickers.filter((o) => !o.def), memos: data.memos.filter((o) => !o.def), next: data.next });
    renderLauncherState();
  }
  const newId = (p) => p + (data.next++);

  // --- 位置：基準（左・中央・右）からのずれで持つ。本物の Placement と同じ約束 ---
  //   左 … 左端からの距離 / 中央 … 中心からのずれ / 右 … 右端からの距離。縦は上端から
  //   el があれば、ページではなくその要素の箱を基準にする（文章の折り返しで位置がずれないように）
  const docW = () => document.documentElement.clientWidth;
  function boxOf(o) {
    const e = o.el && document.getElementById(o.el);
    if (!e) return { left: 0, top: 0, width: docW() };
    const r = e.getBoundingClientRect();
    return { left: r.left + scrollX, top: r.top + scrollY, width: r.width };
  }
  function absPos(o, w) {
    const b = boxOf(o);
    let x = o.x;
    if (o.ax === "C") x = (b.width - w) / 2 + o.x;
    else if (o.ax === "R") x = b.width - w - o.x;
    return { left: b.left + x, top: b.top + o.y };
  }
  // 離した所の位置を、一番近い基準からのずれにして持つ（ページ基準になる）
  function setFromAbs(o, left, top, w) {
    const W = docW(), c = left + w / 2;
    o.ax = c < W / 3 ? "L" : c > (W * 2) / 3 ? "R" : "C";
    o.x = Math.round(o.ax === "C" ? left - (W - w) / 2 : o.ax === "R" ? W - w - left : left);
    o.y = Math.round(Math.max(top, headerH())); // 上の帯の裏には置かない
    delete o.el;
  }
  const headerH = () => { const h = document.querySelector(".site-header"); return h ? h.offsetHeight : 0; };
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
  addEventListener("load", () => { fitLayer(); renderAll(); });
  new ResizeObserver(() => { fitLayer(); renderAll(); }).observe(document.body);

  let editing = false;    // ステッカーの画面が開いている間は、固定の物も掴める（本物と同じ）
  let selected = null;
  let hiddenAll = false;

  // ------------------------------------------------------------
  //  ステッカー
  // ------------------------------------------------------------
  const stEls = new Map();
  const cat = (s) => CATALOG[s.img] || CATALOG.cat;
  function stSize(s) { const c = cat(s); return { w: c.w * s.scale, h: c.h * s.scale }; }
  function renderSticker(s, i) {
    let e = stEls.get(s.id);
    if (!e) {
      e = el("div", "ms-st");
      const img = el("img"); img.src = IMG + cat(s).src; img.alt = ""; img.draggable = false;
      const x = el("button", "ms-del", "×"); x.title = "外す"; x.setAttribute("aria-label", "このステッカーを外す");
      x.addEventListener("pointerdown", (ev) => ev.stopPropagation());
      x.addEventListener("click", (ev) => { ev.stopPropagation(); removeSticker(s.id); });
      e.append(img, el("span", "ms-grip", "✥"), x);
      e.addEventListener("pointerdown", (ev) => stPointerDown(ev, s.id));
      e.addEventListener("wheel", (ev) => stWheel(ev, s.id), { passive: false });
      layer.appendChild(e); stEls.set(s.id, e);
    }
    const { w, h } = stSize(s);
    let { left, top } = absPos(s, w);
    left = Math.min(Math.max(left, -w + 24), docW() - 24); // 画面の幅が変わっても、端は見えるように
    e.style.left = left + "px"; e.style.top = top + "px";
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
    const s = { id: newId("s"), img, scale: c.scale, interact: "drag", ax: "L", x: 0, y: 0 };
    const { w, h } = stSize(s);
    setFromAbs(s, clientX + scrollX - w / 2, clientY + scrollY - h / 2, w);
    data.stickers.push(s); selected = s.id;
    saveData(); renderStickers(); renderPanel();
    return s;
  }
  function removeSticker(id) {
    data.stickers = data.stickers.filter((q) => q.id !== id);
    if (selected === id) selected = null;
    saveData(); renderStickers(); renderPanel();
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
      setFromAbs(s, parseFloat(e.style.left), parseFloat(e.style.top), stSize(s).w);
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
    setFromAbs(s, cx - nw.w / 2, cy - nw.h / 2, nw.w);
    saveData(); renderStickers(); renderPanelValues();
  }

  // ------------------------------------------------------------
  //  メモ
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
        const bar = el("div", "bar", "<span>✥ メモ</span>");
        const x = el("button", "", "×"); x.title = "消す"; x.setAttribute("aria-label", "メモを消す");
        bar.appendChild(x);
        const body = el("div", "body"); body.contentEditable = "true"; body.spellcheck = false; body.textContent = m.text || "";
        let t = 0;
        body.addEventListener("input", () => { m.text = body.innerText; clearTimeout(t); t = setTimeout(saveData, 300); });
        x.addEventListener("click", () => {
          data.memos = data.memos.filter((q) => q.id !== m.id); saveData(); renderMemos();
        });
        bar.addEventListener("pointerdown", (ev) => memoDown(ev, m, e));
        e.append(bar, body); layer.appendChild(e); memoEls.set(m.id, e);
      }
      let { left, top } = absPos(m, MEMO_W);
      left = Math.min(Math.max(left, 0), Math.max(0, docW() - MEMO_W));
      e.style.left = left + "px"; e.style.top = top + "px"; e.style.zIndex = 500 + i;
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
      setFromAbs(m, parseFloat(e.style.left), parseFloat(e.style.top), MEMO_W);       data.memos = data.memos.filter((q) => q !== m).concat(m); // 最後に触った物を手前に
      saveData(); renderMemos();
    };
    addEventListener("pointermove", move); addEventListener("pointerup", up);
  }
  function addMemo() {
    if (!run.memo) { run.memo = true; save(KEY_RUN, run); }
    const m = { id: newId("m"), text: "" };
    setFromAbs(m, scrollX + innerWidth / 2 - MEMO_W / 2 + (Math.random() * 60 - 30), scrollY + innerHeight / 2 - 60 + (Math.random() * 60 - 30), MEMO_W);
    data.memos.push(m); saveData(); renderMemos(); renderLauncher();
    if (isTouch) toggleLauncher(false);
    memoEls.get(m.id).querySelector(".body").focus();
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
    // 押した指の後から来るクリックが、下のリンクなどに届かないよう、少しの間は受け止めておく
    setTimeout(() => { if (!sn.on) overlay.classList.remove("touchcap"); }, 400);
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
  // この層で受けたクリックは、下のページへ渡さない
  overlay.addEventListener("click", (ev) => { ev.preventDefault(); ev.stopPropagation(); });

  // スマホ：押したまま狙い、離すと撃つ
  let touchAim = null;
  overlay.addEventListener("pointerdown", (ev) => {
    if (ev.pointerType === "mouse") return;
    ev.preventDefault();
    if (!sn.on) return;
    if (inRect(hudClose, ev.clientX, ev.clientY)) { sniperStop(); return; }
    if (inRect(hudReload, ev.clientX, ev.clientY)) { beginReload(); return; }
    touchAim = ev.pointerId;
    sn.cx = ev.clientX; sn.cy = ev.clientY - SN.TOUCH_LIFT; setAim(true);
  });
  overlay.addEventListener("pointermove", (ev) => {
    if (ev.pointerId !== touchAim) return;
    sn.cx = ev.clientX; sn.cy = ev.clientY - SN.TOUCH_LIFT;
  });
  overlay.addEventListener("pointerup", (ev) => {
    if (ev.pointerId !== touchAim) return;
    touchAim = null; shoot(); setAim(false);
  });
  overlay.addEventListener("pointercancel", (ev) => { if (ev.pointerId === touchAim) { touchAim = null; setAim(false); } });

  // ------------------------------------------------------------
  //  基盤のUI：ランチャー・ステッカーの画面・右下の猫
  // ------------------------------------------------------------
  function makeWin(id, title) {
    const w = el("div", "ms-ui ms-win"); w.id = id; w.hidden = true;
    const t = el("div", "title", `<b>${title}</b>`);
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
  const lState = el("div", "ms-state"); L.w.appendChild(lState);
  if (!isTouch) L.w.appendChild(el("div", "ms-foot", "Ctrl+Alt+A で閉じる　Ctrl+Alt+Q で全部隠す"));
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
    if (window.MSShield) {
      const on = MSShield.isOpen();
      lBody.appendChild(row("ic_shield.png", "シールド", "Ctrl+Alt+J", on, on
        ? [["停止", () => MSShield.close()]] : [["起動", () => { MSShield.open(); if (isTouch) toggleLauncher(false); }]]));
    }
    lBody.appendChild(row(el("span", "memoic", "✎"), "メモ", "", run.memo, run.memo
      ? [["＋", addMemo], ["停止", () => setRun("memo", false)]] : [["起動", () => setRun("memo", true)]]));
    renderLauncherState();
  }

  // 今の状態と「最初に戻す」。戻すのはこのページのステッカー・メモと、全部の遊びの起動状態
  let resetArmed = 0;
  function isChanged() {
    return data.changed || sn.on || Object.keys(RUN_DEFAULT).some((k) => run[k] !== RUN_DEFAULT[k]);
  }
  function renderLauncherState() {
    lState.innerHTML = "";
    const changed = isChanged();
    lState.appendChild(el("span", "s", `このページ：ステッカー ${data.stickers.length}・メモ ${data.memos.length}<br>` +
      `<b class="${changed ? "chg" : ""}">${changed ? "● 変えてあります" : "最初の状態です"}</b>`));
    const b = el("button", "ms-btn" + (resetArmed ? " warn" : ""), resetArmed ? "もう一度押すと戻す" : "最初に戻す");
    b.disabled = !changed;
    b.addEventListener("click", () => {
      if (!resetArmed) { resetArmed = setTimeout(() => { resetArmed = 0; renderLauncherState(); }, 3000); renderLauncherState(); return; }
      clearTimeout(resetArmed); resetArmed = 0; resetAll();
    });
    lState.appendChild(b);
  }
  function resetAll() {
    sniperStop();
    Object.assign(run, RUN_DEFAULT); save(KEY_RUN, run);
    data = makeDefault();
    try { localStorage.removeItem(KEY_PAGE); localStorage.removeItem(PFX + "boot"); } catch (e) { /* 残っていないだけ */ }
    selected = null;
    renderAll(); renderPanel(); renderLauncher();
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
    if (show) { renderLauncher(); hideToast(); if (isTouch) P.w.hidden = true; }
  }

  // ステッカーの画面
  const P = makeWin("ms-panel", "ステッカー");
  const pBody = el("div", "scroll"); P.w.appendChild(pBody);
  for (const [gname, g] of GROUPS) {
    pBody.appendChild(el("div", "gh", gname));
    const grid = el("div", "grid"); pBody.appendChild(grid);
    for (const k of Object.keys(g)) {
      const c = CATALOG[k];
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
        const up = () => {
          removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
          if (!made) addSticker(k, innerWidth / 2, innerHeight / 2 - 40);
        };
        addEventListener("pointermove", mv); addEventListener("pointerup", up);
      });
      grid.appendChild(b);
    }
  }
  pBody.appendChild(el("div", "gh", "貼った物（上が手前）"));
  const list = el("div", "list"); pBody.appendChild(list);
  const selBox = el("div", "sec2"); P.w.appendChild(selBox);
  P.w.appendChild(el("div", "ms-foot", isTouch
    ? "✥ の付いた物は指で動かせます。2本指で大きさを変えます"
    : "✥ の付いた物はドラッグで動かせます。選んでホイールで大きさ、Deleteで外す"));
  P.x.addEventListener("click", () => togglePanel(false));

  // 貼った物の一覧。上ほど手前（data.stickers は後ろほど手前なので逆に並べる）。≡ を掴んで並べ替える
  function renderList() {
    list.innerHTML = "";
    if (!data.stickers.length) { list.appendChild(el("div", "none", "まだ何も貼っていません。上から選んで貼れます")); return; }
    const order = data.stickers.slice().reverse();
    for (const s of order) {
      const r = el("div", "li" + (selected === s.id ? " on" : "")); r.dataset.id = s.id;
      const grip = el("span", "g", "≡"); grip.title = "掴んで重なり順を変える";
      const name = el("span", "nm", `<img src="${IMG + cat(s).src}" alt="">${cat(s).name}`);
      const mode = el("button", "ms-btn sm" + (s.interact === "drag" ? " on" : ""), s.interact === "drag" ? "✥ 動く" : "固定");
      mode.title = "押すと、動かせる／固定 を切り替える";
      mode.addEventListener("click", (ev) => { ev.stopPropagation(); s.interact = s.interact === "drag" ? "fixed" : "drag"; saveData(); renderStickers(); renderPanel(); });
      const x = el("button", "ms-btn sm", "×"); x.title = "外す";
      x.addEventListener("click", (ev) => { ev.stopPropagation(); removeSticker(s.id); });
      r.append(grip, name, mode, x);
      r.addEventListener("click", () => { selected = s.id; renderStickers(); renderPanel(); });
      grip.addEventListener("pointerdown", (ev) => listDrag(ev, s.id, r));
      list.appendChild(r);
    }
  }
  function listDrag(ev, id, row) {
    ev.preventDefault(); ev.stopPropagation();
    row.classList.add("drag");
    const mv = (q) => {
      const rows = [...list.children].filter((c) => c !== row);
      const after = rows.find((c) => { const b = c.getBoundingClientRect(); return q.clientY < b.top + b.height / 2; });
      list.insertBefore(row, after || null);
    };
    const up = () => {
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up);
      const ids = [...list.children].map((c) => c.dataset.id).reverse();
      data.stickers.sort((a, b) => ids.indexOf(a.id) - ids.indexOf(b.id));
      selected = id; saveData(); renderStickers(); renderPanel();
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up);
  }

  let scaleInput = null;
  function renderPanel() {
    renderList();
    selBox.innerHTML = "";
    const s = selected && findSt(selected);
    if (!s) { selBox.appendChild(el("div", "none", "貼った物を選ぶと、大きさを数字で変えられます")); return; }
    const r1 = el("div", "r", `<span>倍率</span>`);
    scaleInput = el("input"); scaleInput.type = "text"; scaleInput.inputMode = "decimal";
    scaleInput.value = fmt(s.scale);
    scaleInput.addEventListener("change", () => {
      const v = parseFloat(scaleInput.value);
      if (v > 0) { s.scale = clampScale(v); saveData(); renderStickers(); }
      scaleInput.value = fmt(s.scale);
    });
    r1.append(scaleInput, el("span", "none", `${SCALE_MIN}〜${SCALE_MAX}`));
    selBox.append(r1);
  }
  function renderPanelValues() { const s = selected && findSt(selected); if (s && scaleInput) scaleInput.value = fmt(s.scale); }
  const fmt = (v) => String(+v.toPrecision(4));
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
  corner.innerHTML = `<img src="${IMG}app_icon.png" alt="">`;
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
    const typing = ev.target.closest && ev.target.closest("input, textarea, [contenteditable]");
    if (editing && selected && !typing && (ev.key === "Delete" || ev.key === "Backspace")) { ev.preventDefault(); removeSticker(selected); return; }
    if (!(ev.ctrlKey && ev.altKey) || ev.shiftKey || ev.metaKey) return;
    const act = { KeyA: () => toggleLauncher(), KeyD: () => togglePanel(), KeyK: () => (sn.on ? sniperStop() : sniperStart()),
      KeyJ: () => window.MSShield && MSShield.toggle(),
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
  function showToast() {
    try {
      if (sessionStorage.getItem(KEY_HINT)) return;
      sessionStorage.setItem(KEY_HINT, "1");
      toast = el("div", "ms-ui", isTouch ? "右下の猫から、MemeStickerを試せます"
        : "<kbd>Ctrl</kbd>+<kbd>Alt</kbd>+<kbd>A</kbd> で、MemeStickerを試せます");
      toast.id = "ms-toast"; document.body.appendChild(toast);
      setTimeout(hideToast, 7000);
    } catch (e) { /* 出さないだけ */ }
  }
  // 起動演出が流れている間は待つ
  if (document.body.classList.contains("booting")) addEventListener("ms-boot-end", showToast, { once: true });
  else showToast();

  addEventListener("ms-shield-change", () => renderLauncher());
  fitLayer(); renderAll(); renderLauncher();
})();
