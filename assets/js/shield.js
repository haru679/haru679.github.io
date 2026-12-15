// ============================================================
//  シールド — 本編の ShieldGuard をページの上の小さな窓で遊ぶ
//
//  真ん中のコアを、上下左右から飛んでくる弾から盾で守る。
//  値・難しさの上がり方・フェイント・演出は、本編の ShieldGuard.cpp と同じ。
//    ・矢印キーか WASD で盾を回す。スマホは、場の下のスティック（押した所が中心）か、場を押した向きへ回す
//    ・外しても止まらず、連続（コンボ）が0に戻るだけ
//    ・一番長かった連続は、このブラウザに残す（本編は鍵つきのファイル）
//  窓の外を触ると止まり、窓を押すと続きから。Esc か × で閉じる。Ctrl+Alt+J で開く／閉じる
// ============================================================
(() => {
  "use strict";
  const ROOT = document.currentScript.src.replace(/js\/shield\.js.*$/, "");
  const KEY_BEST = "memesticker.site.v1:shield.best";
  const isTouch = matchMedia("(pointer: coarse)").matches;

  // 窓の大きさ。上に連続の帯、下に正方形の場
  const W = 320, HEAD = 46, FIELD = 320, H = HEAD + FIELD, CX = W / 2, CY = HEAD + FIELD / 2;
  // コア・盾・弾
  const CORE_R = 15, SHIELD_DIST = 34, SHIELD_LEN = 56, SHIELD_THICK = 8, BULLET = 9;
  const SPAWN = 152, FACE = SHIELD_DIST + SHIELD_THICK * 0.5 + BULLET * 0.5;
  // 速さと間。連続 RAMP まで上げて、そこで止める
  const RAMP = 20, SPEED0 = 130, SPEED1 = 250, GAP0 = 0.90, GAP1 = 0.42, GAP_SAME = 0.28, GAP_DOUBLE = 0.20, RESTART = 1.0;
  // フェイントが出始める連続と、動きの決まり
  const DOUBLE_FROM = 10, SWITCH_FROM = 20, STUTTER_FROM = 35, GHOST_FROM = 50;
  const SWITCH_AT = 122, SWITCH_WARN = 0.18, SWITCH_SLIDE = 0.12;
  const STUTTER_AT = 92, STUTTER_SLOW = 0.55, STUTTER_FAST = 1.55, GHOST_FAR = 118, GHOST_NEAR = 78;
  // 演出の長さ（秒）
  // スマホ：場の下にスティックの帯を足す（指で場が隠れないように）。押した所がスティックの中心になる
  let PAD = 0, TH = H;   // 帯の高さは、大きさに合わせて layoutPad で決める
  // 帯の左上の o・O で大きさ（小・中・大）を1段ずつ変え、右上で「タップ」（十字キー）と「スワイプ」（スティック）を選ぶ。
  // 選んだ物はこのブラウザに残す
  const KEY_PAD = "memesticker.site.v1:shield.pad";
  const SIZES = [40, 54, 66];
  const padPref = (() => { try { return Object.assign({ size: 1, mode: "stick" }, JSON.parse(localStorage.getItem(KEY_PAD) || "{}")); } catch (e) { return { size: 1, mode: "stick" }; } })();
  const savePad = () => { try { localStorage.setItem(KEY_PAD, JSON.stringify(padPref)); } catch (e) { /* 残せないだけ */ } };
  let STICK_R = SIZES[padPref.size] || 54;   // スティックの土台の半径（十字キーは、ボタンの間隔に使う）
  const BTN_SMALL = { l: 8, t: H + 8, r: 40, b: H + 34 }, BTN_BIG = { l: 44, t: H + 8, r: 76, b: H + 34 };
  const BTN_TAP = { l: W - 132, t: H + 8, r: W - 70, b: H + 34 }, BTN_SWIPE = { l: W - 70, t: H + 8, r: W - 8, b: H + 34 };
  // 大きさに合わせて帯の高さを決め、窓を伸び縮みさせる（大でも切れず、小なら窓が短くなる）
  function layoutPad() {
    if (!isTouch) { PAD = 0; TH = H; return; }
    const b = Math.round(STICK_R * 0.78), reach = Math.max(STICK_R, b + 4 + b / 2);
    PAD = 34 + Math.ceil(reach * 2) + 16; TH = H + PAD;
    if (cv && g) {
      cv.height = TH * dpr; cv.style.height = TH + "px";
      g.setTransform(dpr, 0, 0, dpr, 0, 0);
    }
  }
  const inBtn = (r, x, y) => x >= r.l && x <= r.r && y >= r.t && y <= r.b;
  const STICK_DEAD = 14;   // 中心からこれだけ離れたら向きを決める（小さいほど敏感）
  const STICK_HOLD = 12;   // 今の向きから隣の向きへ移るには、境目（斜め45度）をこの角度だけ越える（ぶれで行き来しないように）
  const FLASH = 0.09, MISS = 0.45, BANNER = 1.1, BUMP = 0.10, NOTES = 10;

  const UP = 0, RIGHT = 1, DOWN = 2, LEFT = 3;
  const DX = [0, 1, 0, -1], DY = [-1, 0, 1, 0];
  const NORMAL = 0, SWITCH = 1, STUTTER = 2, GHOST = 3;

  const INK = [1, 1, 1], DIM = [0.55, 0.58, 0.64], ACCENT = [0.35, 0.80, 0.98], DANGER = [1, 0.38, 0.38];
  const GOLD = [1, 0.82, 0.30], FEINT = [0.78, 0.55, 1];
  const comboColor = (c) => c >= 50 ? [1, 0.5, 0.85] : c >= 35 ? GOLD : c >= 20 ? [0.45, 0.95, 0.55] : c >= 10 ? ACCENT : INK;
  const rgba = (c, a) => `rgba(${c[0] * 255 | 0},${c[1] * 255 | 0},${c[2] * 255 | 0},${a})`;
  const rand = Math.random;

  // ---- 音 ----
  const se = {};
  const names = ["combo", "miss", "turn", "start", "best"];
  for (let i = 0; i < NOTES; i++) names.push("block" + i);
  let audio = null;
  function loadSounds() {
    if (audio) return;
    try { audio = new (window.AudioContext || window.webkitAudioContext)(); } catch (e) { return; }
    for (const n of names) fetch(ROOT + "se/shield/" + n + ".mp3").then((r) => r.arrayBuffer())
      .then((b) => audio.decodeAudioData(b)).then((buf) => { se[n] = buf; }).catch(() => {});
  }
  function play(n) {
    if (!audio || !se[n]) return;
    if (audio.state !== "running") audio.resume().catch(() => {});
    const s = audio.createBufferSource(); s.buffer = se[n]; s.connect(audio.destination); s.start();
  }

  // ---- 状態 ----
  let st = null;
  function fresh() {
    let best = 0;
    try { best = Math.max(0, parseInt(localStorage.getItem(KEY_BEST) || "0", 10) || 0); } catch (e) { /* 0から */ }
    return { started: false, paused: false, shield: UP, prevShield: UP, turnFx: 0, bullets: [], shards: [], popups: [], rings: [],
      combo: 0, best, passedBest: false, time: 0, nextArrive: 0, next: null, lastArriveDir: -1,
      flash: 0, shake: 0, miss: 0, banner: 0, bannerText: "", bannerColor: GOLD, bump: 0, realTime: 0 };
  }
  function saveBest() { try { localStorage.setItem(KEY_BEST, String(st.best)); } catch (e) { /* 残せないだけ */ } }

  // ---- 難しさ ----
  const ramp = () => Math.min(1, st.combo / RAMP);
  const speedNow = () => SPEED0 + (SPEED1 - SPEED0) * ramp();
  const gapNow = () => GAP0 + (GAP1 - GAP0) * ramp();
  const feintChance = (combo, from) => combo < from ? 0 : Math.min(0.30, 0.10 + 0.01 * (combo - from));
  function travelTime(p) {
    const v = p.speed;
    if (p.kind === SWITCH) return (SPAWN - SWITCH_AT) / v + SWITCH_WARN + SWITCH_SLIDE + (SWITCH_AT - FACE) / v;
    if (p.kind === STUTTER) return (SPAWN - STUTTER_AT) / (v * STUTTER_SLOW) + (STUTTER_AT - FACE) / (v * STUTTER_FAST);
    return (SPAWN - FACE) / v;
  }
  function otherDir(not1) { let d = Math.floor(rand() * 3); if (d >= not1) d++; return d; }
  function makePlan(forceDir) {
    const p = { kind: NORMAL, dir: UP, toDir: UP, speed: speedNow(), doubleNext: false };
    if (forceDir >= 0) { p.dir = p.toDir = forceDir; return p; }
    let d = Math.floor(rand() * 4);
    if (d === st.lastArriveDir && rand() < 0.55) d = otherDir(d);
    p.dir = p.toDir = d;
    const c = st.combo, r = rand();
    let acc = 0;
    if (r < (acc += feintChance(c, SWITCH_FROM))) { p.kind = SWITCH; p.toDir = (d + (rand() < 0.5 ? 1 : 3)) % 4; }
    else if (r < (acc += feintChance(c, STUTTER_FROM))) p.kind = STUTTER;
    else if (r < (acc += feintChance(c, GHOST_FROM))) p.kind = GHOST;
    else if (r < (acc += feintChance(c, DOUBLE_FROM))) p.doubleNext = true;
    return p;
  }
  function resetFlow(wait) { st.nextArrive = st.time + wait; st.lastArriveDir = -1; st.next = makePlan(-1); }
  function spawnDue() {
    if (!st.next) resetFlow(RESTART);
    for (;;) {
      const p = st.next;
      if (st.time < st.nextArrive - travelTime(p)) return;
      st.bullets.push({ kind: p.kind, dir: p.dir, toDir: p.toDir, dist: SPAWN, speed: p.speed, stage: 0, stageTime: 0 });
      const same = p.toDir === st.lastArriveDir;
      st.lastArriveDir = p.toDir;
      let gap = gapNow();
      if (same && gap > GAP_SAME) gap = GAP_SAME + (gap - GAP_SAME) * 0.5;
      if (p.doubleNext) { st.next = makePlan(p.toDir); gap = GAP_DOUBLE; }
      else { st.next = makePlan(-1); if (p.kind === SWITCH || st.next.kind === SWITCH) gap += 0.08; }
      st.nextArrive += gap;
    }
  }

  // ---- 受けた・外した ----
  function burst(px, py, dir, count, c, power) {
    for (let i = 0; i < count; i++) {
      const out = (90 + rand() * 170) * power, side = (rand() - 0.5) * 260 * power, life = 0.25 + rand() * 0.25;
      st.shards.push({ x: px, y: py, vx: DX[dir] * out + DY[dir] * side, vy: DY[dir] * out + DX[dir] * side, life, maxLife: life, c: i % 3 === 0 ? INK : c });
    }
  }
  const popup = (x, y, text, c, life) => st.popups.push({ x, y, text, c, life, maxLife: life });
  function block(b) {
    st.combo++; st.flash = FLASH; st.bump = BUMP; if (st.shake < 2) st.shake = 2;
    const cc = comboColor(st.combo);
    const extra = Math.floor(Math.min(st.combo, 40) / 4);
    burst(CX + DX[b.dir] * SHIELD_DIST, CY + DY[b.dir] * SHIELD_DIST, b.dir, 8 + extra, cc, 1 + 0.01 * extra);
    play("block" + ((st.combo - 1) % NOTES));
    if (st.combo % 10 === 0) {
      st.banner = BANNER; st.bannerText = st.combo + " COMBO!"; st.bannerColor = cc;
      st.rings.push({ life: 1, c: cc }); burst(CX, CY, b.dir, 16, cc, 1.4); play("combo");
    }
    if (st.combo > st.best) {
      st.best = st.combo;
      if (!st.passedBest && st.best > 1) { st.passedBest = true; popup(CX - 46, CY + 52, "NEW BEST", GOLD, 1.2); play("best"); }
    }
  }
  function miss(hit) {
    const lost = st.combo;
    st.combo = 0; st.passedBest = false; st.miss = MISS; st.shake = 7;
    play("miss"); saveBest();
    for (const b of st.bullets) burst(CX + DX[b.dir] * b.dist, CY + DY[b.dir] * b.dist, (b.dir + 2) % 4, 5, DIM, 0.6);
    st.bullets = [];
    burst(CX, CY, (hit.dir + 2) % 4, 14, DANGER, 1.2);
    popup(CX - 26, CY - 64, "MISS", DANGER, 0.8);
    if (lost >= 5) popup(CX - 30, CY + 50, lost + " で途切れた", DIM, 1.2);
    resetFlow(RESTART);
  }
  function turn(dir) { if (st.shield === dir) return; st.prevShield = st.shield; st.shield = dir; st.turnFx = 1; }

  function moveBullet(b, dt) {
    if (b.kind === SWITCH) {
      if (b.stage === 0) { b.dist -= b.speed * dt; if (b.dist <= SWITCH_AT) { b.dist = SWITCH_AT; b.stage = 1; b.stageTime = 0; play("turn"); } }
      else if (b.stage === 1) { b.stageTime += dt; if (b.stageTime >= SWITCH_WARN) { b.stage = 2; b.stageTime = 0; } }
      else if (b.stage === 2) { b.stageTime += dt; if (b.stageTime >= SWITCH_SLIDE) { b.stage = 3; b.dir = b.toDir; } }
      else b.dist -= b.speed * dt;
    } else if (b.kind === STUTTER) b.dist -= b.speed * (b.dist > STUTTER_AT ? STUTTER_SLOW : STUTTER_FAST) * dt;
    else b.dist -= b.speed * dt;
  }
  function stepPlay(dt) {
    st.time += dt;
    spawnDue();
    for (let i = 0; i < st.bullets.length;) {
      const b = st.bullets[i];
      moveBullet(b, dt);
      const onLane = !(b.kind === SWITCH && (b.stage === 1 || b.stage === 2));
      if (onLane && b.dist <= FACE && st.shield === b.dir) { st.bullets.splice(i, 1); block(b); continue; }
      if (b.dist <= CORE_R + BULLET * 0.5) { miss(b); return; }
      i++;
    }
  }
  function stepEffects(dt) {
    st.shards = st.shards.filter((s) => { s.life -= dt; if (s.life <= 0) return false; s.x += s.vx * dt; s.y += s.vy * dt; s.vx *= 0.9; s.vy *= 0.9; return true; });
    st.popups = st.popups.filter((p) => { p.life -= dt; p.y -= 30 * dt; return p.life > 0; });
    st.rings = st.rings.filter((r) => { r.life -= dt * 1.6; return r.life > 0; });
    const down = (k, rate) => { st[k] = Math.max(0, st[k] - rate * dt); };
    down("flash", 1); down("turnFx", 12); down("banner", 1); down("miss", 1); down("bump", 1);
    st.shake *= 0.84; if (st.shake < 0.2) st.shake = 0;
  }

  // ---- 窓 ----
  let box = null, cv = null, g = null, raf = 0, last = 0, active = false, dpr = 1;
  const keys = new Set();
  function open() {
    if (box) { setActive(true); return; }
    loadSounds();
    st = fresh();
    box = document.createElement("div"); box.className = "ms-ui ms-shield";
    cv = document.createElement("canvas");
    dpr = Math.min(2, devicePixelRatio || 1);
    layoutPad();
    cv.width = W * dpr; cv.height = TH * dpr; cv.style.width = W + "px"; cv.style.height = TH + "px";
    box.appendChild(cv); document.body.appendChild(box);
    g = cv.getContext("2d"); g.setTransform(dpr, 0, 0, dpr, 0, 0);
    box.addEventListener("pointerdown", onPointer);
    setActive(true);
    last = performance.now(); raf = requestAnimationFrame(frame);
    changed();
  }
  function close() {
    if (!box) return;
    saveBest();
    cancelAnimationFrame(raf); box.remove(); box = cv = g = null; active = false;
    changed();
  }
  const changed = () => dispatchEvent(new Event("ms-shield-change"));
  function setActive(v) { active = v; if (st) st.paused = !v && st.started; }

  // 窓の外を触ったら止める（本編は窓が前面でなくなったら止める）
  addEventListener("pointerdown", (ev) => { if (box && !box.contains(ev.target)) setActive(false); }, true);
  document.addEventListener("visibilitychange", () => { if (document.hidden && box) setActive(false); });

  function onPointer(ev) {
    const r = cv.getBoundingClientRect(), x = ev.clientX - r.left, y = ev.clientY - r.top;
    if (audio && audio.state !== "running") audio.resume().catch(() => {});
    if (y < HEAD) {
      if (x >= W - 30) { close(); return; }
      // 上の帯を掴むと窓が動く
      ev.preventDefault();
      const bx = box.offsetLeft, by = box.offsetTop, sx = ev.clientX, sy = ev.clientY;
      const mv = (q) => {
        box.style.left = Math.min(Math.max(0, bx + q.clientX - sx), innerWidth - 60) + "px";
        box.style.top = Math.min(Math.max(0, by + q.clientY - sy), innerHeight - 40) + "px";
        box.style.transform = "none";
      };
      const up = () => { removeEventListener("pointermove", mv); removeEventListener("pointerup", up); };
      addEventListener("pointermove", mv); addEventListener("pointerup", up);
      setActive(true);
      return;
    }
    ev.preventDefault();
    const wasActive = active;
    setActive(true);
    if (!st.started) { start(); return; }
    // スティックの帯：押した所を中心にして、指のある向きへ盾を回す
    if (y >= H) {
      const size = (v) => { padPref.size = Math.max(0, Math.min(SIZES.length - 1, padPref.size + v)); STICK_R = SIZES[padPref.size]; savePad(); layoutPad(); };
      if (inBtn(BTN_SMALL, x, y)) { size(-1); return; }
      if (inBtn(BTN_BIG, x, y)) { size(1); return; }
      if (inBtn(BTN_TAP, x, y)) { padPref.mode = "dpad"; savePad(); return; }
      if (inBtn(BTN_SWIPE, x, y)) { padPref.mode = "stick"; savePad(); return; }
      if (padPref.mode === "dpad") { dpadDown(x, y); return; }
      stickDown(ev, x, y); return;
    }
    // 場を押した時：コアから見て押した向きへ回す
    if (wasActive || isTouch) aimAt(x, y);
  }

  // 十字キー：帯の真ん中に4つのボタン。押したボタンの向きへ回す（ボタンの外側を押しても、近い向きにする）
  const dpadCenter = () => [W / 2, H + 34 + (PAD - 34) / 2];
  function dpadDown(x, y) {
    if (!st || st.paused || !st.started) return;
    const [cx, cy] = dpadCenter(), dx = x - cx, dy = y - cy;
    if (dx * dx + dy * dy < 10 * 10) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP));
  }

  let stick = null;   // { id, cx, cy, x, y }
  function stickDown(ev, x, y) {
    const cx = Math.min(Math.max(x, STICK_R + 8), W - STICK_R - 8), cy = Math.min(Math.max(y, H + 34 + STICK_R + 4), TH - STICK_R - 6);
    stick = { id: ev.pointerId, cx, cy, x, y };
    const local = (q) => { const rr = cv.getBoundingClientRect(); return [q.clientX - rr.left, q.clientY - rr.top]; };
    const mv = (q) => {
      if (!stick || q.pointerId !== stick.id) return;
      [stick.x, stick.y] = local(q);
      stickAim();
    };
    const up = (q) => {
      if (!stick || q.pointerId !== stick.id) return;
      stick = null;
      removeEventListener("pointermove", mv); removeEventListener("pointerup", up); removeEventListener("pointercancel", up);
    };
    addEventListener("pointermove", mv); addEventListener("pointerup", up); addEventListener("pointercancel", up);
  }
  // スティックの向き。今の向きに近い間はそのまま（斜めのぶれで上下と左右を行き来しない）
  function stickAim() {
    if (!st || st.paused || !st.started || !stick) return;
    const dx = stick.x - stick.cx, dy = stick.y - stick.cy;
    if (dx * dx + dy * dy < STICK_DEAD * STICK_DEAD) return;
    const ang = Math.atan2(dy, dx) * 180 / Math.PI;               // 右=0, 下=90, 左=180, 上=-90
    const axis = [-90, 0, 90, 180];                               // UP, RIGHT, DOWN, LEFT
    const off = (d) => { let v = Math.abs(ang - axis[d]) % 360; return v > 180 ? 360 - v : v; };
    let best = 0;
    for (let d = 1; d < 4; d++) if (off(d) < off(best)) best = d;
    if (best === st.shield) return;
    if (off(st.shield) < 45 + STICK_HOLD && off(best) > 45 - STICK_HOLD) return;
    turn(best);
  }
  // コアから見た向き。コアのすぐ近くは向きが決まらないので動かさない
  function aimAt(x, y) {
    if (!st || st.paused || !st.started) return;
    const dx = x - CX, dy = y - CY;
    if (dx * dx + dy * dy < 18 * 18) return;
    turn(Math.abs(dx) > Math.abs(dy) ? (dx > 0 ? RIGHT : LEFT) : (dy > 0 ? DOWN : UP));
  }
  function start() { st.started = true; resetFlow(1.2); play("start"); }

  addEventListener("keydown", (ev) => {
    if (!box || !active) return;
    if (ev.ctrlKey || ev.altKey || ev.metaKey) return;
    const k = ev.key;
    const dir = { ArrowUp: UP, w: UP, W: UP, ArrowRight: RIGHT, d: RIGHT, D: RIGHT, ArrowDown: DOWN, s: DOWN, S: DOWN, ArrowLeft: LEFT, a: LEFT, A: LEFT }[k];
    if (k === "Escape") { close(); ev.preventDefault(); return; }
    if (!st.started) { if (k === " " || k === "Enter") { start(); ev.preventDefault(); } return; }
    if (dir !== undefined) { if (!st.paused) turn(dir); ev.preventDefault(); }   // 矢印でページが動かないように
    if (k === " ") ev.preventDefault();
  });

  function frame(now) {
    if (!box) return;
    const dt = Math.min(0.05, (now - last) / 1000); last = now;   // 引っかかった後に弾が飛び越えないように
    st.realTime += dt;
    if (st.started && !st.paused) { stepPlay(dt); stepEffects(dt); }
    draw();
    raf = requestAnimationFrame(frame);
  }

  // ---- 描画 ----
  const fill = (l, t, r, b, c, a = 1) => { g.fillStyle = rgba(c, a); g.fillRect(l, t, r - l, b - t); };
  const font = (px, bold) => { g.font = `${bold ? 700 : 400} ${px}px "Noto Sans JP","Noto Sans CJK JP","Yu Gothic UI",sans-serif`; };
  const text = (s, x, y, c, a = 1, align = "left") => { g.textAlign = align; g.textBaseline = "top"; g.fillStyle = rgba(c, a); g.fillText(s, x, y); };
  const disc = (cx, cy, r, c, a) => { g.fillStyle = rgba(c, a); g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill(); };
  function squareRing(cx, cy, r, t, c, a) {
    fill(cx - r, cy - r, cx + r, cy - r + t, c, a); fill(cx - r, cy + r - t, cx + r, cy + r, c, a);
    fill(cx - r, cy - r + t, cx - r + t, cy + r - t, c, a); fill(cx + r - t, cy - r + t, cx + r, cy + r - t, c, a);
  }
  function shieldRect(dir, ox, oy) {
    const px = CX + DX[dir] * SHIELD_DIST + ox, py = CY + DY[dir] * SHIELD_DIST + oy, v = dir === LEFT || dir === RIGHT;
    const hw = v ? SHIELD_THICK / 2 : SHIELD_LEN / 2, hh = v ? SHIELD_LEN / 2 : SHIELD_THICK / 2;
    return [px - hw, py - hh, px + hw, py + hh];
  }
  function bulletPos(b) {
    if (b.kind === SWITCH && b.stage === 2) {
      const a0 = Math.atan2(DY[b.dir], DX[b.dir]); let a1 = Math.atan2(DY[b.toDir], DX[b.toDir]);
      if (a1 - a0 > Math.PI) a1 -= 2 * Math.PI; if (a0 - a1 > Math.PI) a1 += 2 * Math.PI;
      let t = b.stageTime / SWITCH_SLIDE; t = t * t * (3 - 2 * t);
      const a = a0 + (a1 - a0) * t;
      return [CX + Math.cos(a) * b.dist, CY + Math.sin(a) * b.dist];
    }
    return [CX + DX[b.dir] * b.dist, CY + DY[b.dir] * b.dist];
  }
  const hidden = (b) => b.kind === GHOST && b.dist < GHOST_FAR && b.dist > GHOST_NEAR;

  // スティックの帯（スマホだけ）
  function drawPad() {
    fill(0, H, W, TH, [0.08, 0.09, 0.11], 0.97);
    fill(0, H, W, H + 1, DIM, 0.25);
    // 左上：大きさ　右上：操作の切り替え
    // 小さなボタン。on は選んでいる物（青）、off は押せない物（薄く）
    const chip = (r, on, off) => {
      if (on) fill(r.l, r.t, r.r, r.b, ACCENT, 0.25);
      g.strokeStyle = rgba(on ? ACCENT : DIM, off ? 0.25 : 0.7); g.lineWidth = 1;
      g.strokeRect(r.l + 0.5, r.t + 0.5, r.r - r.l - 1, r.b - r.t - 1);
      return off ? 0.3 : 1;
    };
    // 大きさ：小さい丸 o と大きい丸 O
    const ring = (r, rad, a) => {
      g.strokeStyle = rgba(INK, 0.85 * a); g.lineWidth = 1.6;
      g.beginPath(); g.arc((r.l + r.r) / 2, (r.t + r.b) / 2, rad, 0, Math.PI * 2); g.stroke();
    };
    ring(BTN_SMALL, 4, chip(BTN_SMALL, false, padPref.size === 0));
    ring(BTN_BIG, 8, chip(BTN_BIG, false, padPref.size === SIZES.length - 1));
    font(12);
    chip(BTN_TAP, padPref.mode === "dpad", false); text("タップ", (BTN_TAP.l + BTN_TAP.r) / 2, BTN_TAP.t + 6, INK, 0.9, "center");
    chip(BTN_SWIPE, padPref.mode === "stick", false); text("スワイプ", (BTN_SWIPE.l + BTN_SWIPE.r) / 2, BTN_SWIPE.t + 6, INK, 0.9, "center");
    if (padPref.mode === "dpad") { drawDpad(); return; }

    const cx = stick ? stick.cx : W / 2, cy = stick ? stick.cy : H + 34 + (PAD - 34) / 2;
    g.strokeStyle = rgba(DIM, 0.45); g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, STICK_R, 0, Math.PI * 2); g.stroke();
    for (let d = 0; d < 4; d++) arrow(cx + DX[d] * (STICK_R - 14), cy + DY[d] * (STICK_R - 14), d, st && st.shield === d, 7);
    let kx = cx, ky = cy;
    if (stick) {
      const dx = stick.x - cx, dy = stick.y - cy, len = Math.hypot(dx, dy), k = len > STICK_R ? STICK_R / len : 1;
      kx = cx + dx * k; ky = cy + dy * k;
    }
    disc(kx, ky, STICK_R * 0.4, ACCENT, stick ? 0.85 : 0.35);
    if (!stick) { font(12); text("指を置いて回す", W / 2, H + 14, DIM, 0.8, "center"); }
  }
  // 向きの三角
  function arrow(px, py, d, on, s) {
    g.fillStyle = rgba(on ? ACCENT : DIM, on ? 1 : 0.5);
    g.beginPath();
    g.moveTo(px + DX[d] * s, py + DY[d] * s);
    g.lineTo(px - DX[d] * s * 0.45 + DY[d] * s, py - DY[d] * s * 0.45 + DX[d] * s);
    g.lineTo(px - DX[d] * s * 0.45 - DY[d] * s, py - DY[d] * s * 0.45 - DX[d] * s);
    g.fill();
  }
  // 十字キー。ボタンの大きさは「大きさ」に合わせる
  function drawDpad() {
    const [cx, cy] = dpadCenter(), b = Math.round(STICK_R * 0.78), gap = b + 4;
    for (let d = 0; d < 4; d++) {
      const x = cx + DX[d] * gap, y = cy + DY[d] * gap, on = st && st.shield === d;
      g.fillStyle = rgba(on ? ACCENT : DIM, on ? 0.35 : 0.18);
      g.fillRect(x - b / 2, y - b / 2, b, b);
      g.strokeStyle = rgba(on ? ACCENT : DIM, 0.7); g.lineWidth = 1.5;
      g.strokeRect(x - b / 2 + 0.5, y - b / 2 + 0.5, b - 1, b - 1);
      arrow(x, y, d, on, b * 0.2);
    }
    fill(cx - b / 2, cy - b / 2, cx + b / 2, cy + b / 2, DIM, 0.12);
  }

  function draw() {
    g.clearRect(0, 0, W, TH);
    if (PAD) drawPad();
    let ox = 0, oy = 0;
    if (st.shake > 0) { ox = (rand() - 0.5) * 2 * st.shake | 0; oy = (rand() - 0.5) * 2 * st.shake | 0; }
    fill(0, 0, W, H, [0.06, 0.07, 0.09], 0.94);
    fill(0, 0, W, HEAD, [0.10, 0.11, 0.13], 1);
    font(14);
    text("BEST " + st.best, 10, 14, DIM);
    const sec = st.time | 0;
    text(`${sec / 60 | 0}:${String(sec % 60).padStart(2, "0")}`, W - 34, 14, DIM, 1, "right");
    text("×", W - 22, 13, DIM);
    font(st.bump > 0 ? 36 : 30, true);
    text(String(st.combo), W / 2, st.bump > 0 ? 2 : 5, st.miss > 0 ? DANGER : comboColor(st.combo), 1, "center");

    for (let i = 1; i < 8; i++) {
      fill(i * FIELD / 8 + ox, HEAD, i * FIELD / 8 + 1 + ox, H, DIM, 0.05);
      fill(0, HEAD + i * FIELD / 8 + oy, W, HEAD + i * FIELD / 8 + 1 + oy, DIM, 0.05);
    }
    const heat = [0, 0, 0, 0], feint = [false, false, false, false];
    for (const b of st.bullets) {
      if (b.kind === SWITCH && (b.stage === 1 || b.stage === 2)) { feint[b.toDir] = true; continue; }
      if (hidden(b)) continue;
      heat[b.dir] = Math.max(heat[b.dir], 1 - (b.dist - SHIELD_DIST) / (SPAWN - SHIELD_DIST));
    }
    for (let d = 0; d < 4; d++) {
      const v = d === UP || d === DOWN;
      const l = v ? CX - 14 : (d === LEFT ? 0 : CX), r = v ? CX + 14 : (d === LEFT ? CX : W);
      const t = v ? (d === UP ? HEAD : CY) : CY - 14, b = v ? (d === UP ? CY : H) : CY + 14;
      const danger = heat[d] > 0.6 && st.shield !== d;
      fill(l + ox, t + oy, r + ox, b + oy, danger ? DANGER : ACCENT, 0.03 + heat[d] * (danger ? 0.16 : 0.08));
      if (feint[d]) fill(l + ox, t + oy, r + ox, b + oy, FEINT, 0.10 + 0.08 * Math.sin(st.realTime * 40));
    }
    for (const rg of st.rings) squareRing(CX + ox, CY + oy, CORE_R + (1 - rg.life) * 150 | 0, 3, rg.c, rg.life * 0.8);

    const coreC = st.miss > 0 ? DANGER : (st.combo >= 10 ? comboColor(st.combo) : ACCENT);
    const glow = 0.18 + 0.10 * Math.sin(st.realTime * 4) + (st.banner / BANNER) * 0.3;
    disc(CX + ox, CY + oy, CORE_R + 8 + st.banner / BANNER * 6, coreC, glow * 0.5);
    disc(CX + ox, CY + oy, CORE_R, coreC, 1);
    disc(CX + ox - 4, CY + oy - 4, 4, INK, 0.6);

    if (st.turnFx > 0) { const [l, t, r, b] = shieldRect(st.prevShield, ox, oy); fill(l, t, r, b, ACCENT, 0.35 * st.turnFx); }
    {
      const [l, t, r, b] = shieldRect(st.shield, ox, oy), fl = st.flash / FLASH;
      const sc = st.combo >= 10 ? comboColor(st.combo) : ACCENT;
      fill(l - 2, t - 2, r + 2, b + 2, sc, 0.25 + 0.5 * fl);
      fill(l, t, r, b, fl > 0 ? INK : sc, 1);
    }
    for (const bl of st.bullets) {
      const [fx, fy] = bulletPos(bl), x = (fx | 0) + ox, y = (fy | 0) + oy;
      let c = INK, a = 1;
      if (bl.kind === SWITCH) { c = FEINT; if (bl.stage === 1) a = (bl.stageTime % 0.06) < 0.03 ? 1 : 0.35; }
      else if (bl.kind === STUTTER) c = bl.dist > STUTTER_AT ? [1, 0.62, 0.25] : INK;
      else if (bl.kind === GHOST) { c = [0.7, 0.9, 1]; if (hidden(bl)) a = 0.06; }
      if (bl.kind !== SWITCH || bl.stage === 0 || bl.stage === 3) {
        const dx = DX[bl.dir], dy = DY[bl.dir];
        fill(x - BULLET / 2 - dx * 10, y - BULLET / 2 - dy * 10, x + BULLET / 2 - dx * 10 + 1, y + BULLET / 2 - dy * 10 + 1, c, 0.25 * a);
      }
      fill(x - BULLET / 2, y - BULLET / 2, x + BULLET / 2 + 1, y + BULLET / 2 + 1, c, a);
    }
    for (const s of st.shards) { const a = s.life / s.maxLife, sz = 2 + 3 * a; fill(s.x + ox, s.y + oy, s.x + ox + sz, s.y + oy + sz, s.c, a); }
    font(14);
    for (const p of st.popups) text(p.text, p.x, p.y, p.c, p.life / p.maxLife);
    if (st.banner > 0) { const a = st.banner / BANNER; font(26, true); text(st.bannerText, W / 2, CY - 92 - (1 - a) * 10, st.bannerColor, a, "center"); }
    if (st.miss > 0) fill(0, HEAD, W, H, DANGER, 0.22 * (st.miss / MISS));

    const panel = () => fill(0, HEAD, W, H, [0, 0, 0], 0.6);
    if (!st.started) {
      panel();
      font(26, true); text("シールド", W / 2, CY - 100, INK, 1, "center");
      font(14);
      const lines = isTouch
        ? [["下のスティックで盾を回す", ACCENT], ["外しても続く。連続を伸ばそう", DIM], ["押して始める", INK]]
        : [["↑ ↓ ← →  か  W A S D", ACCENT], ["盾を向けて、コアを守る", DIM], ["外しても続く。連続を伸ばそう", DIM], ["Space で始める", INK]];
      lines.forEach(([s, c], i) => text(s, W / 2, CY + 30 + i * 22 + (i === lines.length - 1 ? 8 : 0), c, 1, "center"));
    } else if (st.paused) {
      panel();
      font(14); text("PAUSE", W / 2, CY - 20, INK, 1, "center"); text("押して再開", W / 2, CY + 6, DIM, 1, "center");
    }
  }

  window.MSShield = { open, close, toggle: () => (box ? close() : open()), isOpen: () => !!box };
})();
