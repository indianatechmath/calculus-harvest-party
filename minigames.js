/* CALCULUS ARCADE — mini-games (canvas, no dependencies)
 *   fish  : River Fishing — click fish as they swim by
 *   fruit : Fruit Cart    — move the cart left/right to catch falling fruit
 * Exposes window.MiniGames = { create, legend, info, sfx }
 */
(function () {
  'use strict';

  const W = 960, H = 540;
  const TAU = Math.PI * 2;
  const EMOJI_FONT = '"Segoe UI Emoji","Apple Color Emoji","Noto Color Emoji",sans-serif';
  const rand = (a, b) => a + Math.random() * (b - a);
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pickW = list => {
    let r = Math.random() * list.reduce((s, o) => s + o.w, 0);
    for (const o of list) { if ((r -= o.w) < 0) return o; }
    return list[list.length - 1];
  };

  /* ================= sound (Web Audio, tiny synth) ================= */
  const sfx = (function () {
    let ac = null, muted = false;
    function ctx() {
      if (!ac) { const A = window.AudioContext || window.webkitAudioContext; if (!A) return null; ac = new A(); }
      if (ac.state === 'suspended') ac.resume();
      return ac;
    }
    function tone(freq, dur, o) {
      o = o || {};
      if (muted) return;
      const c = ctx(); if (!c) return;
      const t = c.currentTime + (o.at || 0);
      const osc = c.createOscillator(), g = c.createGain();
      osc.type = o.type || 'sine';
      osc.frequency.setValueAtTime(freq, t);
      if (o.slide) osc.frequency.exponentialRampToValueAtTime(Math.max(40, freq * o.slide), t + dur);
      g.gain.setValueAtTime(0.0001, t);
      g.gain.exponentialRampToValueAtTime(o.vol || 0.12, t + 0.01);
      g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
      osc.connect(g).connect(c.destination);
      osc.start(t); osc.stop(t + dur + 0.03);
    }
    function noise(dur, o) {
      o = o || {};
      if (muted) return;
      const c = ctx(); if (!c) return;
      const t = c.currentTime + (o.at || 0);
      const buf = c.createBuffer(1, Math.ceil(c.sampleRate * dur), c.sampleRate);
      const d = buf.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / d.length);
      const src = c.createBufferSource(), f = c.createBiquadFilter(), g = c.createGain();
      src.buffer = buf; f.type = 'bandpass'; f.frequency.value = o.freq || 1200; f.Q.value = 0.8;
      g.gain.value = o.vol || 0.12;
      src.connect(f).connect(g).connect(c.destination);
      src.start(t);
    }
    return {
      blip() { tone(720, 0.06, { type: 'triangle', vol: 0.08 }); },
      correct() { [523, 659, 784, 1047].forEach((f, i) => tone(f, 0.2, { type: 'triangle', at: i * 0.08 })); },
      wrong() { tone(240, 0.28, { type: 'square', vol: 0.05, slide: 0.6 }); },
      out() { [392, 330, 262].forEach((f, i) => tone(f, 0.25, { type: 'triangle', at: i * 0.14 })); },
      good(p) { const b = 620 + Math.min(p, 100) * 5; tone(b, 0.1, { type: 'triangle' }); tone(b * 1.5, 0.14, { type: 'triangle', at: 0.06 }); },
      big() { [784, 988, 1175, 1568].forEach((f, i) => tone(f, 0.16, { type: 'triangle', at: i * 0.05 })); },
      bad() { tone(330, 0.35, { type: 'sawtooth', vol: 0.06, slide: 0.35 }); },
      splash() { noise(0.25, { freq: 900, vol: 0.1 }); },
      sizzle() { noise(0.4, { freq: 3000, vol: 0.08 }); },
      tick() { tone(1000, 0.05, { type: 'square', vol: 0.04 }); },
      go() { tone(523, 0.12, { type: 'triangle' }); tone(1047, 0.2, { type: 'triangle', at: 0.1 }); },
      end() { [880, 660, 523].forEach((f, i) => tone(f, 0.18, { type: 'square', vol: 0.05, at: i * 0.1 })); },
      victory() { [523, 659, 784, 1047, 784, 1047].forEach((f, i) => tone(f, 0.22, { type: 'triangle', at: i * 0.11 })); },
      setMuted(m) { muted = !!m; },
      isMuted() { return muted; },
    };
  })();

  /* ================= emoji sprites (pre-rendered for speed) ================= */
  const emojiCache = {};
  function emoji(ch, size) {
    const k = ch + '|' + size;
    if (emojiCache[k]) return emojiCache[k];
    const s = Math.ceil(size * 1.4), sc = 2;
    const c = document.createElement('canvas');
    c.width = c.height = s * sc;
    const x = c.getContext('2d');
    x.scale(sc, sc);
    x.font = `${size}px ${EMOJI_FONT}`;
    x.textAlign = 'center'; x.textBaseline = 'middle';
    x.fillText(ch, s / 2, s / 2 + size * 0.06);
    return (emojiCache[k] = { c, s });
  }
  function drawEmoji(ctx, ch, size, x, y, rot) {
    const e = emoji(ch, size);
    ctx.save(); ctx.translate(x, y); if (rot) ctx.rotate(rot);
    ctx.drawImage(e.c, -e.s / 2, -e.s / 2, e.s, e.s);
    ctx.restore();
  }

  /* ================= shared engine: timer, loop, score pop-ups ================= */
  function engine(canvas, spec, hooks) {
    const ctx = canvas.getContext('2d');
    const seconds = hooks.seconds || 10;
    const timed = spec.timed !== false; // untimed games (pumpkin slingshot) end themselves with g.end()
    const g = { state: 'ready', time: seconds, score: 0, t: 0, pops: [], shake: 0, flash: 0, flashColor: '#fff', log: {}, stage: hooks.stage || 0 };

    g.add = function (pts, x, y, name, label) {
      if (g.state !== 'play') return;
      g.score += pts;
      const e = g.log[name] || (g.log[name] = { name, count: 0 });
      e.count++;
      g.pops.push({ text: (label ? label + ' ' : '') + (pts > 0 ? '+' : '') + pts, x, y, life: 1, max: 1, color: pts < 0 ? '#ff4d4f' : pts >= 50 ? '#ffd23f' : '#ffffff', big: Math.abs(pts) >= 50 });
      if (pts < 0) { g.shake = 0.35; g.flash = 0.35; g.flashColor = 'rgba(255,40,40,'; }
      else if (pts >= 50) { g.flash = 0.25; g.flashColor = 'rgba(255,230,120,'; }
    };
    g.end = function () {
      if (g.state !== 'play') return;
      g.state = 'over'; sfx.end();
      if (hooks.onEnd) hooks.onEnd(g.score, g.log);
    };
    if (spec.init) spec.init(g);
    canvas.style.cursor = spec.cursor || '';

    function resize() {
      const dpr = clamp(window.devicePixelRatio || 1, 1, 2);
      const r = canvas.getBoundingClientRect();
      const scale = Math.max(1, (r.width / W) * dpr);
      canvas.width = Math.round(W * scale); canvas.height = Math.round(H * scale);
      ctx.setTransform(canvas.width / W, 0, 0, canvas.height / H, 0, 0);
    }
    resize();
    window.addEventListener('resize', resize);

    let last = performance.now(), raf = 0, alive = true, lastWhole = Math.ceil(seconds);
    function frame(now) {
      if (!alive) return;
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now; g.t += dt;
      if (g.state === 'play' && timed) {
        g.time -= dt;
        const whole = Math.ceil(g.time);
        if (whole < lastWhole) { lastWhole = whole; if (whole <= 3 && whole > 0) sfx.tick(); }
        if (g.time <= 0) {
          g.time = 0; g.state = 'over'; sfx.end();
          if (hooks.onEnd) hooks.onEnd(g.score, g.log);
        }
      }
      spec.update(g, dt);
      g.pops.forEach(p => { p.life -= dt; p.y -= 50 * dt; });
      g.pops = g.pops.filter(p => p.life > 0);
      g.shake = Math.max(0, g.shake - dt);
      g.flash = Math.max(0, g.flash - dt);

      ctx.save();
      if (g.shake > 0) ctx.translate(rand(-1, 1) * g.shake * 24, rand(-1, 1) * g.shake * 24);
      spec.draw(ctx, g);
      drawPops(ctx, g);
      ctx.restore();
      if (g.flash > 0) { ctx.fillStyle = g.flashColor + (g.flash * 0.6).toFixed(3) + ')'; ctx.fillRect(0, 0, W, H); }
      if (timed && g.state === 'play' && g.time < 3) drawCountdown(ctx, g);
      if (g.state === 'over') drawBanner(ctx, timed ? "TIME'S UP!" : (spec.endText || 'ALL DONE!'));
      if (g.state === 'play' && g.t - g.startT < 0.7) drawBanner(ctx, 'GO!', 1 - (g.t - g.startT) / 0.7);
      if (hooks.onUpdate) hooks.onUpdate(g.time, g.score, g.state, spec.hud ? spec.hud(g) : null);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const toLocal = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    const onDown = e => {
      if (!spec.pointer) return;
      e.preventDefault();
      if (spec.up && canvas.setPointerCapture) { try { canvas.setPointerCapture(e.pointerId); } catch (err) { /* ignore */ } }
      spec.pointer(g, toLocal(e));
    };
    const onMove = e => { if (spec.move) spec.move(g, toLocal(e)); };
    const onUp = e => { if (spec.up) spec.up(g, toLocal(e)); };
    // dragging games (slingshot): follow the pointer even outside the canvas, and never let the
    // browser start a text selection or a native drag-and-drop, which would swallow the release
    const onWinMove = e => { if (spec.up && spec.move) spec.move(g, toLocal(e)); };
    const noNative = e => { if (spec.up) e.preventDefault(); };
    const onKey = down => e => { if (spec.key && spec.key(g, e.key, down)) e.preventDefault(); };
    const kd = onKey(true), ku = onKey(false);
    const blur = () => { if (spec.release) spec.release(g); };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    canvas.addEventListener('pointerup', onUp);
    canvas.addEventListener('pointercancel', onUp);
    window.addEventListener('pointerup', onUp); // a release outside the canvas still counts
    window.addEventListener('mouseup', onUp);
    window.addEventListener('pointermove', onWinMove);
    canvas.addEventListener('mousedown', noNative);
    canvas.addEventListener('dragstart', noNative);
    canvas.addEventListener('selectstart', noNative);
    window.addEventListener('keydown', kd);
    window.addEventListener('keyup', ku);
    window.addEventListener('blur', blur);

    return {
      start() { if (g.state !== 'ready') return; g.state = 'play'; g.startT = g.t; sfx.go(); if (spec.onStart) spec.onStart(g); },
      hold(dir, on) { if (spec.hold) spec.hold(g, dir, on); },
      destroy() {
        alive = false; cancelAnimationFrame(raf);
        canvas.removeEventListener('pointerdown', onDown);
        canvas.removeEventListener('pointermove', onMove);
        canvas.removeEventListener('pointerup', onUp);
        canvas.removeEventListener('pointercancel', onUp);
        window.removeEventListener('pointerup', onUp);
        window.removeEventListener('mouseup', onUp);
        window.removeEventListener('pointermove', onWinMove);
        canvas.removeEventListener('mousedown', noNative);
        canvas.removeEventListener('dragstart', noNative);
        canvas.removeEventListener('selectstart', noNative);
        canvas.style.cursor = '';
        window.removeEventListener('keydown', kd);
        window.removeEventListener('keyup', ku);
        window.removeEventListener('blur', blur);
        window.removeEventListener('resize', resize);
      },
      get state() { return g.state; },
    };
  }

  function outlinedText(ctx, text, x, y, size, fill, stroke) {
    ctx.font = `900 ${size}px "Segoe UI", system-ui, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.lineJoin = 'round'; ctx.lineWidth = size / 5; ctx.strokeStyle = stroke || 'rgba(10,30,50,.85)';
    ctx.strokeText(text, x, y);
    ctx.fillStyle = fill; ctx.fillText(text, x, y);
  }
  function drawPops(ctx, g) {
    g.pops.forEach(p => {
      ctx.save();
      ctx.globalAlpha = clamp(p.life / p.max * 1.6, 0, 1);
      const grow = 1 + (1 - p.life) * 0.15;
      outlinedText(ctx, p.text, p.x, p.y, (p.big ? 40 : 30) * grow, p.color);
      ctx.restore();
    });
  }
  function drawCountdown(ctx, g) {
    const n = Math.ceil(g.time);
    const f = g.time - Math.floor(g.time);
    ctx.save(); ctx.globalAlpha = 0.35 + 0.4 * f;
    outlinedText(ctx, String(n), W / 2, H / 2, 120 + 40 * f, '#fff', 'rgba(229,72,77,.8)');
    ctx.restore();
  }
  function drawBanner(ctx, text, alpha) {
    ctx.save(); ctx.globalAlpha = alpha === undefined ? 1 : alpha;
    outlinedText(ctx, text, W / 2, H / 2, 84, '#ffd23f');
    ctx.restore();
  }

  /* ================= harvest decorations (cartoon style, brown outlines) ================= */
  const OUTLINE = '#6b4423';
  function drawPumpkin(ctx, x, y, r) {
    ctx.save(); ctx.translate(x, y);
    ctx.lineWidth = Math.max(2, r * 0.12); ctx.strokeStyle = OUTLINE;
    ctx.strokeStyle = '#5b7f22'; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(-1, -r * 0.85); ctx.quadraticCurveTo(0, -r * 1.3, r * 0.3, -r * 1.35); ctx.stroke();
    ctx.strokeStyle = OUTLINE;
    [[-0.45, '#f9791c'], [0.45, '#f9791c'], [0, '#ff8f2e']].forEach(([dx, c]) => {
      ctx.fillStyle = c; ctx.beginPath(); ctx.ellipse(dx * r * 1.2, 0, r * 0.78, r * 0.9, 0, 0, TAU); ctx.fill(); ctx.stroke();
    });
    ctx.fillStyle = OUTLINE;
    ctx.beginPath(); ctx.ellipse(-r * 0.3, -r * 0.12, r * 0.11, r * 0.15, 0, 0, TAU); ctx.ellipse(r * 0.3, -r * 0.12, r * 0.11, r * 0.15, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,140,.7)';
    ctx.beginPath(); ctx.ellipse(-r * 0.55, r * 0.15, r * 0.14, r * 0.09, 0, 0, TAU); ctx.ellipse(r * 0.55, r * 0.15, r * 0.14, r * 0.09, 0, 0, TAU); ctx.fill();
    ctx.lineWidth = Math.max(1.5, r * 0.09);
    ctx.beginPath(); ctx.arc(0, r * 0.08, r * 0.2, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.restore();
  }
  function drawHay(ctx, x, y, w, h) {
    ctx.save();
    ctx.fillStyle = '#f6c955'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(x, y, w, h, h * 0.28) : ctx.rect(x, y, w, h); ctx.fill(); ctx.stroke();
    ctx.strokeStyle = '#d99a2b'; ctx.lineWidth = 2;
    for (let k = 1; k < 4; k++) { ctx.beginPath(); ctx.moveTo(x + 6, y + k * h / 4); ctx.quadraticCurveTo(x + w / 2, y + k * h / 4 - 4, x + w - 6, y + k * h / 4); ctx.stroke(); }
    ctx.fillStyle = '#c9772f'; ctx.fillRect(x + w * 0.28, y + 1.5, 5, h - 3); ctx.fillRect(x + w * 0.66, y + 1.5, 5, h - 3);
    ctx.restore();
  }
  function drawBarn(ctx, x, y, s) {
    ctx.save(); ctx.translate(x, y); ctx.scale(s, s);
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 4; ctx.lineJoin = 'round';
    ctx.fillStyle = '#e0533d'; ctx.fillRect(10, 70, 150, 120); ctx.strokeRect(10, 70, 150, 120);
    ctx.fillStyle = '#b23a2c'; ctx.beginPath(); ctx.moveTo(-8, 76); ctx.lineTo(85, 0); ctx.lineTo(178, 76); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#ffe08a'; ctx.beginPath(); ctx.arc(85, 50, 15, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff3dc'; ctx.fillRect(52, 120, 66, 70); ctx.strokeRect(52, 120, 66, 70);
    ctx.strokeStyle = '#e0533d'; ctx.lineWidth = 6;
    ctx.beginPath(); ctx.moveTo(55, 123); ctx.lineTo(115, 187); ctx.moveTo(115, 123); ctx.lineTo(55, 187); ctx.stroke();
    ctx.restore();
  }

  /* =====================================================================
   *  GAME 1 — RIVER FISHING
   * ===================================================================== */
  const BANK_H = 74;          // grassy bank at the top
  const CURRENT = 55;         // river flows left → right (px/s)
  const ROD = { x: W / 2, y: 46 };
  const FISH = [
    { id: 'minnow', name: 'Minnow', pts: 10, w: 34, len: [30, 38], spd: [170, 220], body: '#8fbfdc', belly: '#e6f3fb', fin: '#5d93b8' },
    { id: 'carp', name: 'Carp', pts: 20, w: 28, len: [54, 64], spd: [110, 150], body: '#f28c38', belly: '#ffd9a8', fin: '#d0621c' },
    { id: 'salmon', name: 'Big Salmon', pts: 50, w: 12, len: [96, 112], spd: [70, 95], body: '#e86a7a', belly: '#ffd0c9', fin: '#b9475a', spots: true },
    { id: 'gold', name: 'Golden Fish', pts: 100, w: 5, len: [38, 44], spd: [300, 360], body: '#ffcf33', belly: '#fff4b8', fin: '#e09a00', gold: true },
    { id: 'puffer', name: 'Pufferfish', pts: -30, w: 13, len: [50, 58], spd: [80, 110], puffer: true },
    { id: 'boot', name: 'Old Boot', pts: -20, w: 8, len: [46, 52], spd: [0, 0], emoji: '🥾', drift: true },
  ];

  function drawFish(ctx, T, len, dir, t) {
    const L = len, h = L * 0.27, wag = Math.sin(t * 14) * 0.28;
    ctx.save();
    ctx.scale(dir, 1); // fish faces +x when dir = 1
    if (T.gold) { ctx.shadowColor = 'rgba(255,220,80,.95)'; ctx.shadowBlur = 18; }
    // tail
    ctx.fillStyle = T.fin;
    ctx.beginPath();
    ctx.moveTo(-L * 0.36, 0);
    ctx.lineTo(-L * 0.62, -h * 0.95 + wag * h);
    ctx.quadraticCurveTo(-L * 0.54, wag * h, -L * 0.62, h * 0.95 + wag * h);
    ctx.closePath(); ctx.fill();
    // dorsal fin
    ctx.beginPath();
    ctx.moveTo(-L * 0.16, -h * 0.8);
    ctx.quadraticCurveTo(-L * 0.02, -h * 1.65, L * 0.14, -h * 0.82);
    ctx.closePath(); ctx.fill();
    // body
    ctx.fillStyle = T.body;
    ctx.beginPath(); ctx.ellipse(0, 0, L * 0.45, h, 0, 0, TAU); ctx.fill();
    ctx.shadowBlur = 0;
    // belly
    ctx.fillStyle = T.belly;
    ctx.beginPath(); ctx.ellipse(L * 0.04, h * 0.42, L * 0.33, h * 0.42, 0, 0, TAU); ctx.fill();
    // stripes / spots
    if (T.spots) {
      ctx.fillStyle = 'rgba(120,30,50,.35)';
      for (let i = 0; i < 6; i++) { ctx.beginPath(); ctx.arc(-L * 0.25 + i * L * 0.08, -h * 0.35 + (i % 2) * h * 0.2, L * 0.018, 0, TAU); ctx.fill(); }
    }
    if (T.gold) {
      ctx.fillStyle = 'rgba(255,255,255,.75)';
      ctx.beginPath(); ctx.ellipse(-L * 0.05, -h * 0.45, L * 0.18, h * 0.16, -0.15, 0, TAU); ctx.fill();
    }
    // gill line
    ctx.strokeStyle = 'rgba(0,0,0,.18)'; ctx.lineWidth = Math.max(1.2, L * 0.02);
    ctx.beginPath(); ctx.arc(L * 0.16, 0, h * 0.75, -1.1, 1.1); ctx.stroke();
    // pectoral fin
    ctx.fillStyle = T.fin;
    ctx.beginPath(); ctx.ellipse(L * 0.04, h * 0.25, L * 0.1, h * 0.22, 0.6 + wag * 0.6, 0, TAU); ctx.fill();
    // eye
    const er = Math.max(3, L * 0.065);
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(L * 0.28, -h * 0.22, er, 0, TAU); ctx.fill();
    ctx.fillStyle = '#16202b'; ctx.beginPath(); ctx.arc(L * 0.295, -h * 0.22, er * 0.55, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawPuffer(ctx, len, dir, t) {
    const r = len * 0.4, puff = 1 + Math.sin(t * 5) * 0.05;
    ctx.save(); ctx.scale(dir * puff, puff);
    // tail
    ctx.fillStyle = '#c98b2e';
    ctx.beginPath(); ctx.moveTo(-r * 0.8, 0); ctx.lineTo(-r * 1.35, -r * 0.45); ctx.lineTo(-r * 1.35, r * 0.45); ctx.closePath(); ctx.fill();
    // spikes
    ctx.fillStyle = '#7a4f12';
    for (let i = 0; i < 16; i++) {
      const a = i / 16 * TAU;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.12) * r * 0.92, Math.sin(a - 0.12) * r * 0.92);
      ctx.lineTo(Math.cos(a) * r * 1.32, Math.sin(a) * r * 1.32);
      ctx.lineTo(Math.cos(a + 0.12) * r * 0.92, Math.sin(a + 0.12) * r * 0.92);
      ctx.fill();
    }
    // body
    const gr = ctx.createRadialGradient(-r * 0.3, -r * 0.3, r * 0.2, 0, 0, r);
    gr.addColorStop(0, '#fff1a8'); gr.addColorStop(1, '#e8b43c');
    ctx.fillStyle = gr; ctx.beginPath(); ctx.arc(0, 0, r, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(120,70,10,.35)';
    [[-0.3, -0.4], [0.05, -0.55], [-0.5, 0], [-0.15, -0.1], [0.2, -0.25]].forEach(([a, b]) => { ctx.beginPath(); ctx.arc(a * r, b * r, r * 0.08, 0, TAU); ctx.fill(); });
    ctx.fillStyle = '#fff6dc'; ctx.beginPath(); ctx.ellipse(0, r * 0.45, r * 0.65, r * 0.38, 0, 0, TAU); ctx.fill();
    // angry eye + mouth
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(r * 0.42, -r * 0.25, r * 0.22, 0, TAU); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(r * 0.48, -r * 0.22, r * 0.11, 0, TAU); ctx.fill();
    ctx.strokeStyle = '#111'; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.moveTo(r * 0.2, -r * 0.55); ctx.lineTo(r * 0.65, -r * 0.42); ctx.stroke();
    ctx.fillStyle = '#b5452e'; ctx.beginPath(); ctx.ellipse(r * 0.88, r * 0.12, r * 0.12, r * 0.1, 0, 0, TAU); ctx.fill();
    ctx.restore();
  }

  function drawCreature(ctx, f, t) {
    ctx.save(); ctx.translate(f.x, f.y);
    if (f.type.puffer) drawPuffer(ctx, f.len, f.dir, t + f.phase);
    else if (f.type.emoji) { drawEmoji(ctx, f.type.emoji, f.len, 0, 0, Math.sin(t * 2 + f.phase) * 0.35); }
    else drawFish(ctx, f.type, f.len, f.dir, t + f.phase);
    ctx.restore();
  }

  function fishingSpec() {
    const st = {
      fish: [], spawnIn: 0, streaks: [], hook: { x: ROD.x, y: 150, tx: ROD.x, ty: 150, cool: 0 }, splashes: [], hover: null,
      reeds: Array.from({ length: 14 }, (_, i) => ({ x: i * 72 + rand(-20, 20), h: rand(18, 34) })),
      pads: Array.from({ length: 4 }, () => ({ x: rand(60, W - 60), y: rand(BANK_H + 60, H - 40), r: rand(16, 24), a: rand(0, TAU) })),
    };
    for (let i = 0; i < 46; i++) st.streaks.push({ x: rand(0, W), y: rand(BANK_H + 10, H - 6), len: rand(30, 90), sp: rand(0.8, 1.5), ph: rand(0, TAU) });

    function spawn(initial) {
      const T = pickW(FISH);
      const len = rand(T.len[0], T.len[1]);
      const dir = T.drift ? 1 : (Math.random() < 0.5 ? 1 : -1);
      const x = initial ? rand(80, W - 80) : (dir > 0 ? -len : W + len);
      st.fish.push({
        type: T, len, dir, x, baseY: rand(BANK_H + 50, H - 40), y: 0, spd: rand(T.spd[0], T.spd[1]),
        phase: rand(0, TAU), amp: T.gold ? rand(22, 34) : rand(6, 16), freq: T.gold ? rand(3, 4) : rand(1, 2.2), caught: null,
      });
    }
    for (let i = 0; i < 7; i++) spawn(true);

    function hitTest(f, p) {
      const dx = (p.x - f.x) * f.dir, dy = p.y - f.y;
      const rx = f.type.puffer ? f.len * 0.6 : f.type.emoji ? f.len * 0.6 : f.len * 0.6;
      const ry = f.type.puffer ? f.len * 0.6 : f.type.emoji ? f.len * 0.6 : f.len * 0.3 + 10;
      return (dx * dx) / (rx * rx) + (dy * dy) / (ry * ry) <= 1;
    }

    return {
      update(g, dt) {
        // spawn — keep the river busy
        st.spawnIn -= dt;
        const live = st.fish.filter(f => !f.caught).length;
        if (st.spawnIn <= 0 && live < 11) { spawn(false); st.spawnIn = rand(0.22, 0.5); }
        st.fish.forEach(f => {
          if (f.caught) {
            f.caught.t += dt;
            const k = Math.min(1, f.caught.t / 0.35);
            f.x = f.caught.x + (ROD.x - f.caught.x) * k;
            f.y = f.caught.y + (ROD.y + 20 - f.caught.y) * k;
            if (k >= 1) f.gone = true;
            return;
          }
          const vx = f.type.drift ? CURRENT * 1.3 : f.dir * f.spd + CURRENT * 0.35;
          f.x += vx * dt;
          f.y = f.baseY + Math.sin(g.t * f.freq + f.phase) * f.amp;
          if (f.x < -160 || f.x > W + 160) f.gone = true;
        });
        st.fish = st.fish.filter(f => !f.gone);
        // hook eases toward its target, then drifts back up to rest
        const h = st.hook;
        h.cool = Math.max(0, h.cool - dt);
        if (h.cool <= 0) { h.tx += (ROD.x - h.tx) * Math.min(1, dt * 3); h.ty += (150 - h.ty) * Math.min(1, dt * 3); }
        h.x += (h.tx - h.x) * Math.min(1, dt * 22);
        h.y += (h.ty - h.y) * Math.min(1, dt * 22);
        st.splashes.forEach(s => { s.t += dt; });
        st.splashes = st.splashes.filter(s => s.t < 0.6);
        st.streaks.forEach(s => { s.x += CURRENT * s.sp * dt; if (s.x - s.len > W) { s.x = -rand(0, 80); s.y = rand(BANK_H + 10, H - 6); } });
        st.pads.forEach(p => { p.x += CURRENT * 0.5 * dt; if (p.x - p.r > W) { p.x = -p.r; p.y = rand(BANK_H + 60, H - 40); } });
      },

      pointer(g, p) {
        if (g.state !== 'play' || p.y < BANK_H) return;
        const h = st.hook;
        if (h.cool > 0.12) return; // still casting
        h.tx = p.x; h.ty = p.y; h.cool = 0.3;
        st.splashes.push({ x: p.x, y: p.y, t: 0 });
        // the topmost creature under the hook gets caught
        let hit = null;
        for (let i = st.fish.length - 1; i >= 0; i--) { const f = st.fish[i]; if (!f.caught && hitTest(f, p)) { hit = f; break; } }
        if (hit) {
          hit.caught = { x: hit.x, y: hit.y, t: 0 };
          g.add(hit.type.pts, hit.x, hit.y - 30, hit.type.name);
          if (hit.type.pts < 0) sfx.bad(); else if (hit.type.pts >= 50) sfx.big(); else sfx.good(hit.type.pts);
        } else sfx.splash();
      },

      move(g, p) { st.hover = p; },

      draw(ctx, g) {
        // water
        const wg = ctx.createLinearGradient(0, BANK_H, 0, H);
        wg.addColorStop(0, '#5ec4ef'); wg.addColorStop(0.5, '#2f97d1'); wg.addColorStop(1, '#1b6fa8');
        ctx.fillStyle = wg; ctx.fillRect(0, BANK_H, W, H - BANK_H);
        // soft light bands
        ctx.fillStyle = 'rgba(255,255,255,.05)';
        for (let i = 0; i < 5; i++) {
          const y = BANK_H + 40 + i * 95 + Math.sin(g.t * 0.8 + i) * 8;
          ctx.beginPath(); ctx.ellipse(((g.t * CURRENT * 0.6 + i * 230) % (W + 400)) - 200, y, 220, 18, 0, 0, TAU); ctx.fill();
        }
        // flowing streaks
        ctx.lineCap = 'round';
        st.streaks.forEach(s => {
          ctx.strokeStyle = `rgba(255,255,255,${0.12 + 0.1 * Math.sin(g.t * 2 + s.ph)})`;
          ctx.lineWidth = 2;
          ctx.beginPath();
          for (let k = 0; k <= 8; k++) {
            const x = s.x - s.len + (s.len * k) / 8;
            const y = s.y + Math.sin(x * 0.05 + g.t * 3 + s.ph) * 2.5;
            k ? ctx.lineTo(x, y) : ctx.moveTo(x, y);
          }
          ctx.stroke();
        });
        // lily pads (float with the current)
        st.pads.forEach(p => {
          ctx.save(); ctx.translate(p.x, p.y); ctx.rotate(p.a + g.t * 0.2);
          ctx.fillStyle = '#3fa34d';
          ctx.beginPath(); ctx.moveTo(0, 0); ctx.arc(0, 0, p.r, 0.35, TAU - 0.05); ctx.closePath(); ctx.fill();
          ctx.strokeStyle = 'rgba(0,60,0,.3)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(p.r * 0.8, -p.r * 0.3); ctx.stroke();
          ctx.restore();
        });
        // creatures (shadow first)
        st.fish.forEach(f => {
          if (f.caught) return;
          ctx.fillStyle = 'rgba(0,30,60,.18)';
          ctx.beginPath(); ctx.ellipse(f.x + 6, f.y + f.len * 0.32 + 8, f.len * 0.4, f.len * 0.08, 0, 0, TAU); ctx.fill();
        });
        st.fish.forEach(f => { if (!f.caught) drawCreature(ctx, f, g.t); });
        // splashes
        st.splashes.forEach(s => {
          const k = s.t / 0.6;
          ctx.strokeStyle = `rgba(255,255,255,${0.8 * (1 - k)})`; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(s.x, s.y, 10 + 40 * k, 4 + 14 * k, 0, 0, TAU); ctx.stroke();
          ctx.beginPath(); ctx.ellipse(s.x, s.y, 4 + 22 * k, 2 + 8 * k, 0, 0, TAU); ctx.stroke();
        });
        // bank (grass + sand edge + reeds)
        ctx.fillStyle = '#e9d39a'; ctx.fillRect(0, BANK_H - 12, W, 14);
        const bg = ctx.createLinearGradient(0, 0, 0, BANK_H);
        bg.addColorStop(0, '#7fd35b'); bg.addColorStop(1, '#55b23c');
        ctx.fillStyle = bg;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(W, 0);
        for (let x = W; x >= 0; x -= 24) ctx.lineTo(x, BANK_H - 14 + Math.sin(x * 0.07) * 4);
        ctx.closePath(); ctx.fill();
        st.reeds.forEach(r => {
          ctx.strokeStyle = '#3c8a2b'; ctx.lineWidth = 3;
          const sway = Math.sin(g.t * 1.6 + r.x) * 4;
          ctx.beginPath(); ctx.moveTo(r.x, BANK_H - 10); ctx.quadraticCurveTo(r.x + sway / 2, BANK_H - 10 - r.h / 2, r.x + sway, BANK_H - 10 - r.h); ctx.stroke();
          ctx.fillStyle = '#7a4a22'; ctx.beginPath(); ctx.ellipse(r.x + sway, BANK_H - 12 - r.h, 3, 7, 0, 0, TAU); ctx.fill();
        });
        // harvest party on the riverbank
        drawHay(ctx, 200, BANK_H - 52, 60, 36);
        drawPumpkin(ctx, 120, BANK_H - 26, 15);
        drawPumpkin(ctx, 158, BANK_H - 22, 11);
        drawHay(ctx, 700, BANK_H - 50, 56, 34);
        drawPumpkin(ctx, 790, BANK_H - 26, 16);
        drawPumpkin(ctx, 880, BANK_H - 22, 12);
        // fishing rod + line + hook
        ctx.strokeStyle = '#6b3f1d'; ctx.lineWidth = 7; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(ROD.x - 70, -10); ctx.lineTo(ROD.x, ROD.y); ctx.stroke();
        ctx.fillStyle = '#3d3d3d'; ctx.beginPath(); ctx.arc(ROD.x - 44, 12, 7, 0, TAU); ctx.fill();
        const h = st.hook;
        ctx.strokeStyle = 'rgba(255,255,255,.9)'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(ROD.x, ROD.y); ctx.quadraticCurveTo((ROD.x + h.x) / 2, Math.max(ROD.y, h.y) - 20, h.x, h.y - 12); ctx.stroke();
        ctx.fillStyle = '#ff4d4f'; ctx.beginPath(); ctx.arc(h.x, h.y - 18, 6, Math.PI, 0); ctx.fill();
        ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(h.x, h.y - 18, 6, 0, Math.PI); ctx.fill();
        ctx.strokeStyle = '#d9dde3'; ctx.lineWidth = 2.5;
        ctx.beginPath(); ctx.moveTo(h.x, h.y - 12); ctx.lineTo(h.x, h.y + 2); ctx.arc(h.x - 5, h.y + 2, 5, 0, Math.PI * 0.9); ctx.stroke();
        st.fish.forEach(f => { if (f.caught) drawCreature(ctx, f, g.t); }); // reeled-in catch dangles on the line
        // aim ring
        if (st.hover && g.state === 'play' && st.hover.y > BANK_H) {
          ctx.strokeStyle = 'rgba(255,255,255,.55)'; ctx.lineWidth = 2; ctx.setLineDash([5, 5]);
          ctx.beginPath(); ctx.arc(st.hover.x, st.hover.y, 18, 0, TAU); ctx.stroke(); ctx.setLineDash([]);
        }
      },
    };
  }

  /* =====================================================================
   *  GAME 2 — FRUIT CART
   * ===================================================================== */
  const GROUND = 494;
  const CART_W = 132, CART_H = 50, CART_SPEED = 620;
  const FRUIT = [
    { ch: '🍎', name: 'Apple', pts: 20, w: 16 },
    { ch: '🍊', name: 'Orange', pts: 20, w: 16 },
    { ch: '🍌', name: 'Banana', pts: 20, w: 14 },
    { ch: '🍇', name: 'Grapes', pts: 20, w: 12 },
    { ch: '🍓', name: 'Strawberry', pts: 40, w: 6, tasty: true },
    { ch: '🥭', name: 'Mango', pts: 40, w: 5, tasty: true },
    { ch: '🍉', name: 'Watermelon', pts: 40, w: 5, tasty: true },
    { ch: '🌶️', name: 'Chili', pts: -50, w: 20, bad: true },
  ];

  function fruitSpec() {
    const st = {
      cart: { x: W / 2, vx: 0, burn: 0, wheel: 0 }, items: [], spawnIn: 0.2, held: { '-1': false, '1': false }, keys: {}, pile: [], sparks: [],
      clouds: Array.from({ length: 4 }, (_, i) => ({ x: i * 260 + rand(0, 120), y: rand(80, 170), s: rand(0.7, 1.2), v: rand(8, 18) })),
    };
    const dirNow = () => {
      const l = st.held['-1'] || st.keys.left, r = st.held['1'] || st.keys.right;
      return (r ? 1 : 0) - (l ? 1 : 0);
    };
    function spawn() {
      const T = pickW(FRUIT);
      st.items.push({ type: T, x: rand(50, W - 50), y: -30, vy: rand(140, 210), rot: rand(-0.5, 0.5), vr: rand(-2.5, 2.5), size: T.tasty ? 50 : 44, ph: rand(0, TAU) });
    }

    return {
      update(g, dt) {
        const c = st.cart;
        // move the cart (a burned cart is slower for a moment)
        const want = dirNow() * CART_SPEED * (c.burn > 0 ? 0.45 : 1);
        c.vx += (want - c.vx) * Math.min(1, dt * 14);
        c.x = clamp(c.x + c.vx * dt, CART_W / 2 + 6, W - CART_W / 2 - 6);
        if (c.x <= CART_W / 2 + 6 || c.x >= W - CART_W / 2 - 6) c.vx *= 0.5;
        c.wheel += c.vx * dt / 14;
        c.burn = Math.max(0, c.burn - dt);
        // spawn fruit only while playing
        if (g.state === 'play') {
          st.spawnIn -= dt;
          if (st.spawnIn <= 0) { spawn(); st.spawnIn = rand(0.26, 0.46); }
        }
        const top = GROUND - CART_H;
        st.items.forEach(it => {
          it.vy += 260 * dt;
          it.y += it.vy * dt;
          it.rot += it.vr * dt;
          const r = it.size * 0.38;
          if (!it.done && it.y + r >= top && it.y - r <= top + 18 && Math.abs(it.x - c.x) <= CART_W / 2 + 6) {
            it.done = true;
            if (g.state === 'play') {
              const T = it.type;
              g.add(T.pts, it.x, top - 40, T.name, T.tasty ? 'Yum! ×2' : T.bad ? 'HOT!' : '');
              if (T.bad) { c.burn = 0.8; sfx.bad(); sfx.sizzle(); for (let i = 0; i < 14; i++) st.sparks.push({ x: it.x, y: top, vx: rand(-160, 160), vy: rand(-320, -120), t: 0, c: Math.random() < 0.5 ? '#ff5a1f' : '#ffd23f' }); }
              else {
                if (T.tasty) { sfx.big(); for (let i = 0; i < 10; i++) st.sparks.push({ x: it.x, y: top, vx: rand(-140, 140), vy: rand(-300, -100), t: 0, c: '#fff6a0' }); }
                else sfx.good(T.pts);
                st.pile.push({ ch: T.ch, dx: clamp(it.x - c.x, -CART_W / 2 + 22, CART_W / 2 - 22), rot: rand(-0.6, 0.6) });
                if (st.pile.length > 9) st.pile.shift();
              }
            }
          }
          if (it.y > H + 60) it.gone = true;
        });
        st.items = st.items.filter(it => !it.gone && !it.done);
        st.sparks.forEach(s => { s.t += dt; s.vy += 600 * dt; s.x += s.vx * dt; s.y += s.vy * dt; });
        st.sparks = st.sparks.filter(s => s.t < 0.8);
        st.clouds.forEach(cl => { cl.x += cl.v * dt; if (cl.x > W + 120) cl.x = -160; });
      },

      key(g, key, down) {
        if (key === 'ArrowLeft' || key === 'a' || key === 'A') { st.keys.left = down; return true; }
        if (key === 'ArrowRight' || key === 'd' || key === 'D') { st.keys.right = down; return true; }
        return false;
      },
      hold(g, dir, on) { st.held[String(dir)] = on; },
      release() { st.keys = {}; st.held = { '-1': false, '1': false }; },
      // tapping the left/right half of the field also nudges the cart (handy on touch screens)
      pointer(g, p) {
        const dir = p.x < st.cart.x ? -1 : 1;
        st.held[String(dir)] = true;
        const up = () => { st.held[String(dir)] = false; window.removeEventListener('pointerup', up); window.removeEventListener('pointercancel', up); };
        window.addEventListener('pointerup', up); window.addEventListener('pointercancel', up);
      },

      draw(ctx, g) {
        // sky
        const sky = ctx.createLinearGradient(0, 0, 0, GROUND);
        sky.addColorStop(0, '#7cc8ff'); sky.addColorStop(1, '#e3f6ff');
        ctx.fillStyle = sky; ctx.fillRect(0, 0, W, H);
        // sun
        ctx.fillStyle = 'rgba(255,220,90,.35)'; ctx.beginPath(); ctx.arc(840, 120, 64, 0, TAU); ctx.fill();
        ctx.fillStyle = '#ffd54a'; ctx.beginPath(); ctx.arc(840, 120, 44, 0, TAU); ctx.fill();
        // clouds
        st.clouds.forEach(cl => {
          ctx.fillStyle = 'rgba(255,255,255,.9)';
          [[0, 0, 30], [28, -12, 34], [58, 0, 28], [30, 8, 30]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(cl.x + dx * cl.s, cl.y + dy * cl.s, r * cl.s, 0, TAU); ctx.fill(); });
        });
        // hills
        ctx.fillStyle = '#a5de7e';
        ctx.beginPath(); ctx.moveTo(0, GROUND);
        for (let x = 0; x <= W; x += 20) ctx.lineTo(x, GROUND - 70 - Math.sin(x * 0.008 + 1) * 40);
        ctx.lineTo(W, GROUND); ctx.closePath(); ctx.fill();
        // harvest party on the farm
        drawBarn(ctx, 40, GROUND - 175, 0.85);
        drawHay(ctx, 760, GROUND - 46, 70, 44);
        drawHay(ctx, 836, GROUND - 38, 62, 38);
        drawPumpkin(ctx, 250, GROUND - 14, 17);
        drawPumpkin(ctx, 600, GROUND - 12, 13);
        drawPumpkin(ctx, 920, GROUND - 14, 15);
        // ground
        ctx.fillStyle = '#6cbf4a'; ctx.fillRect(0, GROUND, W, H - GROUND);
        ctx.fillStyle = '#5aa83c'; ctx.fillRect(0, GROUND, W, 6);
        // tree canopy along the top (fruit falls from here)
        for (let i = -1; i < 14; i++) {
          const x = i * 76 + 20, r = 54 + (i % 3) * 8;
          ctx.fillStyle = i % 2 ? '#2f8f3a' : '#3aa346';
          ctx.beginPath(); ctx.arc(x, -6 + Math.sin(g.t * 1.2 + i) * 2, r, 0, TAU); ctx.fill();
        }
        ctx.fillStyle = 'rgba(255,255,255,.08)';
        for (let i = 0; i < 14; i++) { ctx.beginPath(); ctx.arc(i * 76 + 6, -18, 22, 0, TAU); ctx.fill(); }

        // falling fruit
        st.items.forEach(it => {
          if (it.type.tasty) {
            const pulse = 0.5 + 0.5 * Math.sin(g.t * 8 + it.ph);
            ctx.fillStyle = `rgba(255,240,120,${0.25 + 0.25 * pulse})`;
            ctx.beginPath(); ctx.arc(it.x, it.y, it.size * 0.62, 0, TAU); ctx.fill();
          }
          if (it.type.bad) {
            ctx.fillStyle = 'rgba(255,60,30,.18)';
            ctx.beginPath(); ctx.arc(it.x, it.y, it.size * 0.55, 0, TAU); ctx.fill();
          }
          drawEmoji(ctx, it.type.ch, it.size, it.x, it.y, it.rot);
        });

        // cart
        const c = st.cart, top = GROUND - CART_H;
        ctx.save(); ctx.translate(c.x, 0);
        if (c.burn > 0) ctx.translate(Math.sin(g.t * 60) * 3, 0);
        ctx.fillStyle = 'rgba(0,0,0,.15)'; ctx.beginPath(); ctx.ellipse(0, GROUND + 14, CART_W * 0.55, 8, 0, 0, TAU); ctx.fill();
        // handle
        ctx.strokeStyle = '#555'; ctx.lineWidth = 5; ctx.lineCap = 'round';
        ctx.beginPath(); ctx.moveTo(CART_W / 2 - 4, top + 12); ctx.lineTo(CART_W / 2 + 22, top - 14); ctx.stroke();
        // fruit pile peeking out of the cart
        st.pile.forEach((p, i) => drawEmoji(ctx, p.ch, 30, p.dx, top + 2 - (i % 3) * 5, p.rot));
        // body
        ctx.fillStyle = c.burn > 0 ? '#e0553a' : '#d9822b';
        ctx.beginPath();
        ctx.moveTo(-CART_W / 2, top); ctx.lineTo(CART_W / 2, top);
        ctx.lineTo(CART_W / 2 - 12, GROUND - 4); ctx.lineTo(-CART_W / 2 + 12, GROUND - 4); ctx.closePath(); ctx.fill();
        ctx.fillStyle = 'rgba(0,0,0,.12)';
        for (let k = 1; k < 3; k++) ctx.fillRect(-CART_W / 2 + 8, top + k * 14, CART_W - 16, 3);
        ctx.fillStyle = '#8a4f1c'; ctx.fillRect(-CART_W / 2 - 4, top - 4, CART_W + 8, 9);
        // wheels
        [-CART_W / 2 + 26, CART_W / 2 - 26].forEach(wx => {
          ctx.save(); ctx.translate(wx, GROUND + 2); ctx.rotate(c.wheel);
          ctx.fillStyle = '#333'; ctx.beginPath(); ctx.arc(0, 0, 13, 0, TAU); ctx.fill();
          ctx.fillStyle = '#bbb'; ctx.beginPath(); ctx.arc(0, 0, 5, 0, TAU); ctx.fill();
          ctx.strokeStyle = '#bbb'; ctx.lineWidth = 2; ctx.beginPath(); ctx.moveTo(-10, 0); ctx.lineTo(10, 0); ctx.moveTo(0, -10); ctx.lineTo(0, 10); ctx.stroke();
          ctx.restore();
        });
        if (c.burn > 0) { // steam puffs
          ctx.fillStyle = `rgba(255,255,255,${c.burn * 0.8})`;
          for (let k = 0; k < 3; k++) { ctx.beginPath(); ctx.arc(-30 + k * 30, top - 20 - (0.8 - c.burn) * 60 - k * 6, 10 + k * 2, 0, TAU); ctx.fill(); }
        }
        ctx.restore();

        // sparks
        st.sparks.forEach(s => { ctx.globalAlpha = 1 - s.t / 0.8; ctx.fillStyle = s.c; ctx.beginPath(); ctx.arc(s.x, s.y, 4, 0, TAU); ctx.fill(); });
        ctx.globalAlpha = 1;
      },
    };
  }

  /* ================= shared farm backdrop ================= */
  function drawFarmSky(ctx, t, horizon) {
    const sky = ctx.createLinearGradient(0, 0, 0, horizon);
    sky.addColorStop(0, '#8fd3ff'); sky.addColorStop(1, '#e6f7ff');
    ctx.fillStyle = sky; ctx.fillRect(0, 0, W, horizon);
    ctx.fillStyle = 'rgba(255,220,90,.35)'; ctx.beginPath(); ctx.arc(860, 70, 52, 0, TAU); ctx.fill();
    ctx.fillStyle = '#ffd54a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.arc(860, 70, 34, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(850, 66, 3, 0, TAU); ctx.arc(870, 66, 3, 0, TAU); ctx.fill();
    ctx.beginPath(); ctx.arc(860, 74, 8, 0.2, Math.PI - 0.2); ctx.stroke();
    ctx.fillStyle = 'rgba(255,255,255,.92)';
    [[120, 60, 1], [420, 40, 0.8], [640, 90, 0.7]].forEach(([x, y, s], i) => {
      const cx = ((x + t * (10 + i * 4)) % (W + 200)) - 100;
      [[0, 0, 26], [24, -10, 30], [50, 0, 24], [26, 8, 26]].forEach(([dx, dy, r]) => { ctx.beginPath(); ctx.arc(cx + dx * s, y + dy * s, r * s, 0, TAU); ctx.fill(); });
    });
  }
  function puff(list, x, y, color, n, speed) {
    for (let i = 0; i < n; i++) {
      const a = rand(0, TAU), v = rand(speed * 0.4, speed);
      list.push({ x, y, vx: Math.cos(a) * v, vy: Math.sin(a) * v - speed * 0.3, t: 0, life: rand(0.4, 0.8), c: color, r: rand(3, 6) });
    }
  }
  function stepParts(list, dt, grav) {
    list.forEach(p => { p.t += dt; p.vy += (grav || 500) * dt; p.x += p.vx * dt; p.y += p.vy * dt; });
    return list.filter(p => p.t < p.life);
  }
  function drawParts(ctx, list) {
    list.forEach(p => { ctx.globalAlpha = Math.max(0, 1 - p.t / p.life); ctx.fillStyle = p.c; ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, TAU); ctx.fill(); });
    ctx.globalAlpha = 1;
  }
  function drawStars(ctx, x, y, t, s) { // dizzy stars over a bonked head
    for (let i = 0; i < 3; i++) {
      const a = t * 5 + i * TAU / 3;
      drawEmoji(ctx, '⭐', 16 * s, x + Math.cos(a) * 26 * s, y + Math.sin(a) * 8 * s);
    }
  }

  /* =====================================================================
   *  GAME 3 — WHACK-A-MOLE
   * ===================================================================== */
  const MOLES = [
    { id: 'mole', name: 'Mole', pts: 20, w: 52, stay: [0.85, 1.15] },
    { id: 'helmet', name: 'Helmet Mole', pts: 40, w: 14, stay: [1.35, 1.65], hp: 2, note: 'hit twice' },
    { id: 'gold', name: 'Golden Mole', pts: 50, w: 5, stay: [0.5, 0.65] },
    { id: 'chick', name: 'Chick', pts: -30, w: 15, stay: [1.0, 1.3], friend: true },
    { id: 'hedgehog', name: 'Hedgehog', pts: -20, w: 12, stay: [1.0, 1.3], friend: true },
  ];
  const HOLE_X = [180, 380, 580, 780], HOLE_Y = [212, 336, 462], HOLE_S = [0.82, 0.92, 1.02];

  function drawMoleBody(ctx, T, s, bonk, t) {
    const gold = T.id === 'gold';
    const body = gold ? '#f2b51d' : '#8b5a2b', belly = gold ? '#ffe58a' : '#c99a66';
    ctx.save(); ctx.scale(s, s);
    if (gold) { ctx.shadowColor = 'rgba(255,220,80,.95)'; ctx.shadowBlur = 20; }
    ctx.fillStyle = body; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, -50, 40, 56, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    ctx.fillStyle = belly; ctx.beginPath(); ctx.ellipse(0, -28, 25, 30, 0, 0, TAU); ctx.fill();
    // eyes
    ctx.strokeStyle = OUTLINE; ctx.fillStyle = OUTLINE; ctx.lineWidth = 3;
    if (bonk) {
      [-14, 14].forEach(ex => { ctx.beginPath(); ctx.moveTo(ex - 5, -72); ctx.lineTo(ex + 5, -62); ctx.moveTo(ex + 5, -72); ctx.lineTo(ex - 5, -62); ctx.stroke(); });
    } else {
      [-14, 14].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -67, 4.5, 0, TAU); ctx.fill(); });
      ctx.fillStyle = '#fff'; [-13, 15].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -69, 1.6, 0, TAU); ctx.fill(); });
    }
    // cheeks, nose, teeth, whiskers
    ctx.fillStyle = 'rgba(255,120,140,.6)'; [-24, 24].forEach(ex => { ctx.beginPath(); ctx.ellipse(ex, -54, 6, 4, 0, 0, TAU); ctx.fill(); });
    ctx.fillStyle = '#ff8fa3'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
    ctx.beginPath(); ctx.ellipse(0, -56, 9, 7, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(-5, -48, 4.5, 7); ctx.fillRect(0.5, -48, 4.5, 7);
    ctx.strokeRect(-5, -48, 4.5, 7); ctx.strokeRect(0.5, -48, 4.5, 7);
    ctx.lineWidth = 1.5; [[-1, -56], [1, -56]].forEach(([d]) => { ctx.beginPath(); ctx.moveTo(d * 10, -55); ctx.lineTo(d * 30, -60); ctx.moveTo(d * 10, -53); ctx.lineTo(d * 30, -50); ctx.stroke(); });
    // paws on the rim
    ctx.fillStyle = '#ffb3a7'; ctx.lineWidth = 2.5;
    [-22, 22].forEach(px => { ctx.beginPath(); ctx.ellipse(px, -6, 9, 6, 0, 0, TAU); ctx.fill(); ctx.stroke(); });
    if (gold) drawEmoji(ctx, '✨', 22, 30, -95 + Math.sin(t * 6) * 4);
    ctx.restore();
  }
  function drawHelmet(ctx, s) {
    ctx.save(); ctx.scale(s, s);
    ctx.fillStyle = '#ffc93c'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.arc(0, -82, 34, Math.PI, 0); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(0, -82, 44, 7, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e8a90f'; ctx.fillRect(-4, -114, 8, 30);
    ctx.restore();
  }
  function drawChick(ctx, s, bonk) {
    ctx.save(); ctx.scale(s, s);
    ctx.fillStyle = '#ffe24a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, -46, 38, 42, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(-6, -86); ctx.quadraticCurveTo(-2, -104, 4, -88); ctx.quadraticCurveTo(10, -100, 12, -84); ctx.stroke(); ctx.fill();
    ctx.fillStyle = '#ffd21f'; ctx.beginPath(); ctx.ellipse(-30, -38, 12, 18, -0.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.ellipse(30, -38, 12, 18, 0.5, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = OUTLINE;
    if (bonk) { ctx.lineWidth = 3; [-13, 13].forEach(ex => { ctx.beginPath(); ctx.moveTo(ex - 5, -64); ctx.lineTo(ex + 5, -56); ctx.moveTo(ex + 5, -64); ctx.lineTo(ex - 5, -56); ctx.stroke(); }); }
    else [-13, 13].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -60, 4.5, 0, TAU); ctx.fill(); });
    ctx.fillStyle = '#ff9a2b'; ctx.beginPath(); ctx.moveTo(-8, -50); ctx.lineTo(8, -50); ctx.lineTo(0, -40); ctx.closePath(); ctx.fill(); ctx.lineWidth = 2; ctx.stroke();
    ctx.fillStyle = 'rgba(255,120,140,.6)'; [-24, 24].forEach(ex => { ctx.beginPath(); ctx.ellipse(ex, -50, 6, 4, 0, 0, TAU); ctx.fill(); });
    ctx.restore();
  }
  function drawHedgehog(ctx, s, bonk) {
    ctx.save(); ctx.scale(s, s);
    ctx.fillStyle = '#6e4a2a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
    for (let i = 0; i < 13; i++) {
      const a = Math.PI + (i / 12) * Math.PI;
      ctx.beginPath();
      ctx.moveTo(Math.cos(a - 0.14) * 38, -40 + Math.sin(a - 0.14) * 44);
      ctx.lineTo(Math.cos(a) * 60, -40 + Math.sin(a) * 66);
      ctx.lineTo(Math.cos(a + 0.14) * 38, -40 + Math.sin(a + 0.14) * 44);
      ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#8a5f37'; ctx.lineWidth = 3.5;
    ctx.beginPath(); ctx.ellipse(0, -40, 42, 46, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#f1d3a6'; ctx.beginPath(); ctx.ellipse(0, -34, 28, 30, 0, 0, TAU); ctx.fill();
    ctx.fillStyle = OUTLINE;
    if (bonk) { ctx.lineWidth = 3; [-11, 11].forEach(ex => { ctx.beginPath(); ctx.moveTo(ex - 4, -50); ctx.lineTo(ex + 4, -42); ctx.moveTo(ex + 4, -50); ctx.lineTo(ex - 4, -42); ctx.stroke(); }); }
    else [-11, 11].forEach(ex => { ctx.beginPath(); ctx.arc(ex, -46, 4, 0, TAU); ctx.fill(); });
    ctx.beginPath(); ctx.arc(0, -32, 6, 0, TAU); ctx.fill();
    ctx.fillStyle = 'rgba(255,120,140,.6)'; [-20, 20].forEach(ex => { ctx.beginPath(); ctx.ellipse(ex, -34, 5, 3.5, 0, 0, TAU); ctx.fill(); });
    ctx.restore();
  }
  function drawMoleCreature(ctx, T, s, bonk, t, helmetOn) {
    if (T.id === 'chick') drawChick(ctx, s, bonk);
    else if (T.id === 'hedgehog') drawHedgehog(ctx, s, bonk);
    else { drawMoleBody(ctx, T, s, bonk, t); if (helmetOn) drawHelmet(ctx, s); }
  }
  function drawHammer(ctx, x, y, swing) {
    ctx.save(); ctx.translate(x, y); ctx.rotate(-0.5 + swing * 1.1);
    ctx.fillStyle = '#c98b4a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
    ctx.beginPath(); ctx.rect(-5, 0, 10, 70); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e0533d';
    ctx.beginPath(); ctx.roundRect ? ctx.roundRect(-30, -22, 60, 30, 8) : ctx.rect(-30, -22, 60, 30); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#fff'; ctx.fillRect(-30, -12, 60, 7);
    ctx.restore();
  }

  function moleSpec() {
    const holes = [];
    HOLE_Y.forEach((y, r) => HOLE_X.forEach(x => holes.push({ x: x + (r === 1 ? 20 : 0), y, s: HOLE_S[r], c: null })));
    const st = { holes, spawnIn: 0.4, parts: [], mouse: null, swing: 0, hitAt: null, elapsed: 0 };

    function spawn() {
      const free = holes.filter(h => !h.c);
      if (!free.length || holes.length - free.length >= 3) return;
      const h = free[Math.floor(Math.random() * free.length)];
      const T = pickW(MOLES);
      h.c = { type: T, rise: 0, phase: 'up', stay: rand(T.stay[0], T.stay[1]), age: 0, hp: T.hp || 1, bonk: false };
    }
    function hitTest(p) {
      let best = null, bd = 1e9;
      holes.forEach(h => {
        const c = h.c;
        if (!c || c.bonk || c.rise < 0.35 || c.phase === 'down') return;
        const dx = p.x - h.x, top = h.y - 125 * h.s * c.rise;
        if (Math.abs(dx) < 58 * h.s && p.y > top && p.y < h.y + 22 * h.s) {
          const d = Math.abs(dx) + Math.abs(p.y - (h.y - 50 * h.s));
          if (d < bd) { bd = d; best = h; }
        }
      });
      return best;
    }

    return {
      cursor: 'none',
      update(g, dt) {
        if (g.state === 'play') {
          st.elapsed += dt;
          st.spawnIn -= dt;
          if (st.spawnIn <= 0) { spawn(); st.spawnIn = rand(0.4, 0.62) * (1 - 0.2 * Math.min(1, st.elapsed / 10)); }
        }
        holes.forEach(h => {
          const c = h.c; if (!c) return;
          c.age += dt;
          if (c.phase === 'up') {
            c.rise = Math.min(1, c.rise + dt * 8);
            if (c.age > c.stay || g.state === 'over') c.phase = 'down';
          } else {
            c.rise = Math.max(0, c.rise - dt * (c.bonk ? 3.2 : 7));
            if (c.rise <= 0) h.c = null;
          }
        });
        st.swing = st.swing > 0 ? Math.max(0, st.swing - dt * 6) : Math.min(0, st.swing + dt * 2.5);
        st.parts = stepParts(st.parts, dt, 300);
      },
      move(g, p) { st.mouse = p; },
      pointer(g, p) {
        st.mouse = p; st.swing = 1;
        if (g.state !== 'play') return;
        const h = hitTest(p);
        if (!h) { puff(st.parts, p.x, p.y, 'rgba(150,110,70,.8)', 6, 120); sfx.blip(); return; }
        const c = h.c, T = c.type;
        if (T.hp && c.hp > 1) { // first hit knocks the helmet off
          c.hp--; c.stay = c.age + 0.6;
          puff(st.parts, h.x, h.y - 100 * h.s, '#ffc93c', 10, 220);
          sfx.tick(); g.pops.push({ text: 'CLANG!', x: h.x, y: h.y - 140 * h.s, life: 0.6, max: 0.6, color: '#fff' });
          return;
        }
        c.bonk = true; c.phase = 'down';
        g.add(T.pts, h.x, h.y - 130 * h.s, T.name, T.id === 'hedgehog' ? 'Ouch!' : T.id === 'chick' ? 'Peep!' : '');
        if (T.friend) {
          sfx.bad();
          if (T.id === 'chick') puff(st.parts, h.x, h.y - 50 * h.s, '#fff3a0', 12, 200);
          if (T.id === 'hedgehog') st.swing = -0.6; // the hammer bounces off the spikes
        } else {
          if (T.pts >= 50) sfx.big(); else sfx.good(T.pts);
          puff(st.parts, h.x, h.y - 60 * h.s, '#fff', 8, 180);
        }
      },
      draw(ctx, g) {
        drawFarmSky(ctx, g.t, 120);
        // far hills + fence
        ctx.fillStyle = '#bfe39a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 130); ctx.quadraticCurveTo(240, 70, 480, 115); ctx.quadraticCurveTo(720, 150, 960, 95); ctx.lineTo(960, 160); ctx.lineTo(0, 160); ctx.closePath(); ctx.fill(); ctx.stroke();
        // field with crop rows
        const fg = ctx.createLinearGradient(0, 130, 0, H);
        fg.addColorStop(0, '#9ed36d'); fg.addColorStop(1, '#6fb64c');
        ctx.fillStyle = fg; ctx.fillRect(0, 140, W, H - 140);
        ctx.strokeStyle = 'rgba(70,120,40,.25)'; ctx.lineWidth = 6;
        for (let k = 0; k < 9; k++) { const y = 160 + k * 46; ctx.beginPath(); ctx.moveTo(0, y); ctx.quadraticCurveTo(W / 2, y + 10, W, y); ctx.stroke(); }
        for (let i = 0; i < 16; i++) { // fence along the back
          const x = 10 + i * 62;
          ctx.fillStyle = '#fff8ec'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
          ctx.beginPath(); ctx.moveTo(x, 152); ctx.lineTo(x, 118); ctx.lineTo(x + 7, 110); ctx.lineTo(x + 14, 118); ctx.lineTo(x + 14, 152); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.fillStyle = '#fff8ec'; ctx.fillRect(0, 126, W, 7); ctx.strokeRect(-2, 126, W + 4, 7);
        drawPumpkin(ctx, 905, 165, 14); drawHay(ctx, 22, 140, 52, 30);
        // holes, row by row (back to front)
        holes.forEach(h => {
          const s = h.s;
          ctx.fillStyle = '#a8743f'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(h.x, h.y, 74 * s, 27 * s, 0, 0, TAU); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#3b2414'; ctx.beginPath(); ctx.ellipse(h.x, h.y - 2 * s, 56 * s, 17 * s, 0, 0, TAU); ctx.fill();
          const c = h.c;
          if (c) {
            ctx.save();
            ctx.beginPath(); ctx.rect(h.x - 90 * s, h.y - 220 * s, 180 * s, 220 * s); ctx.clip();
            ctx.translate(h.x, h.y + (1 - c.rise) * 120 * s);
            drawMoleCreature(ctx, c.type, s, c.bonk, g.t, c.type.hp && c.hp > 1);
            ctx.restore();
            if (c.bonk && c.rise > 0.3 && !c.type.friend) drawStars(ctx, h.x, h.y - (c.rise * 125 - 8) * s, g.t, s);
          }
          // front lip of the mound covers the creature's bottom
          ctx.fillStyle = '#a8743f'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
          ctx.beginPath(); ctx.ellipse(h.x, h.y, 74 * s, 27 * s, 0, 0.05, Math.PI - 0.05); ctx.ellipse(h.x, h.y + 4 * s, 58 * s, 14 * s, 0, Math.PI, 0, true); ctx.closePath(); ctx.fill();
          ctx.beginPath(); ctx.ellipse(h.x, h.y, 74 * s, 27 * s, 0, 0, Math.PI); ctx.stroke();
          ctx.fillStyle = 'rgba(70,40,15,.25)'; ctx.beginPath(); ctx.ellipse(h.x - 30 * s, h.y + 12 * s, 6 * s, 3 * s, 0, 0, TAU); ctx.ellipse(h.x + 34 * s, h.y + 14 * s, 5 * s, 3 * s, 0, 0, TAU); ctx.fill();
        });
        drawParts(ctx, st.parts);
        if (st.mouse) drawHammer(ctx, st.mouse.x + 18, st.mouse.y - 10, st.swing);
      },
    };
  }

  /* =====================================================================
   *  GAME 4 — SCARE THE CROWS (archery, arrows fly in straight lines)
   * ===================================================================== */
  const BOW = { x: W / 2, y: 512 };
  const GROUND_LANE = 432;
  const ARROW_SPEED = 1150, RELOAD = 0.3;
  const THIEVES = [
    { id: 'bigcrow', name: 'Big Crow', pts: 5, w: 26, lane: 'air', size: 64, spd: [85, 115], crow: '#2f2f3a' },
    { id: 'crow', name: 'Crow', pts: 10, w: 30, lane: 'air', size: 46, spd: [150, 190], crow: '#3a3a46' },
    { id: 'raccoon', name: 'Raccoon', pts: 20, w: 12, lane: 'ground', size: 54, spd: [110, 140], emoji: '🦝' },
    { id: 'squirrel', name: 'Squirrel', pts: 30, w: 10, lane: 'ground', size: 46, spd: [210, 260], emoji: '🐿️', hop: true },
    { id: 'sparrow', name: 'Sparrow', pts: 40, w: 10, lane: 'air', size: 36, spd: [270, 330], emoji: '🐦' },
    { id: 'goldcrow', name: 'Golden Crow', pts: 60, w: 4, lane: 'air', size: 44, spd: [390, 450], crow: '#f2b51d', gold: true },
    { id: 'chick', name: 'Chick', pts: -20, w: 9, lane: 'ground', size: 42, spd: [55, 75], emoji: '🐥', friend: true },
    { id: 'bunny', name: 'Bunny', pts: -20, w: 9, lane: 'ground', size: 46, spd: [85, 115], emoji: '🐇', friend: true, hop: true },
  ];

  function drawCrow(ctx, T, size, dir, t, scared) {
    const s = size / 46, flap = Math.sin(t * (scared ? 30 : 14)) ;
    ctx.save(); ctx.scale(dir * s, s); // faces +x
    if (T.gold) { ctx.shadowColor = 'rgba(255,215,80,.95)'; ctx.shadowBlur = 18; }
    ctx.fillStyle = T.crow; ctx.strokeStyle = T.gold ? OUTLINE : '#14141b'; ctx.lineWidth = 2.5;
    // tail
    ctx.beginPath(); ctx.moveTo(-18, -2); ctx.lineTo(-34, -10); ctx.lineTo(-34, 8); ctx.closePath(); ctx.fill(); ctx.stroke();
    // back wing
    ctx.beginPath(); ctx.moveTo(-6, -6); ctx.quadraticCurveTo(-4, -22 - flap * 14, 10, -30 * flap - 4); ctx.lineTo(8, -4); ctx.closePath(); ctx.fill(); ctx.stroke();
    // body + head
    ctx.beginPath(); ctx.ellipse(0, 0, 22, 14, 0, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.beginPath(); ctx.arc(20, -8, 11, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.shadowBlur = 0;
    // beak
    ctx.fillStyle = '#ffb02e'; ctx.strokeStyle = OUTLINE; ctx.beginPath(); ctx.moveTo(29, -10); ctx.lineTo(41, -6); ctx.lineTo(29, -3); ctx.closePath(); ctx.fill(); ctx.stroke();
    // eye (wide when scared)
    ctx.fillStyle = '#fff'; ctx.beginPath(); ctx.arc(22, -11, scared ? 5 : 4, 0, TAU); ctx.fill();
    ctx.fillStyle = '#111'; ctx.beginPath(); ctx.arc(23, -11, scared ? 1.6 : 2.2, 0, TAU); ctx.fill();
    // front wing
    ctx.fillStyle = T.gold ? '#ffd55a' : '#50505e'; ctx.strokeStyle = T.gold ? OUTLINE : '#14141b';
    ctx.beginPath(); ctx.moveTo(-8, 0); ctx.quadraticCurveTo(-2, -18 + flap * 16, 12, -2 + flap * 22); ctx.lineTo(10, 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    if (!scared && T.id !== 'goldcrow') { // a stolen corn cob
      ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.ellipse(36, -1, 6, 3, 0.3, 0, TAU); ctx.fill(); ctx.stroke();
    }
    ctx.restore();
  }
  function drawThief(ctx, c, t) {
    ctx.save(); ctx.translate(c.x, c.y);
    if (c.type.crow) drawCrow(ctx, c.type, c.size, c.dir, t + c.phase, c.scared);
    else {
      // emoji animals face left: flip when moving right
      ctx.scale(c.type.emoji === '🦝' || c.type.emoji === '🐥' ? 1 : -c.dir, 1);
      drawEmoji(ctx, c.type.emoji, c.size, 0, 0, c.scared ? Math.sin(t * 30) * 0.2 : 0);
    }
    if (c.scared) drawEmoji(ctx, c.type.friend ? '💢' : '❗', 22, 0, -c.size * 0.7);
    ctx.restore();
  }
  function drawCorn(ctx, x, base, h, t, i) {
    const sway = Math.sin(t * 1.5 + i) * 3;
    ctx.strokeStyle = '#4f9a2f'; ctx.lineWidth = 5; ctx.lineCap = 'round';
    ctx.beginPath(); ctx.moveTo(x, base); ctx.quadraticCurveTo(x + sway / 2, base - h / 2, x + sway, base - h); ctx.stroke();
    ctx.fillStyle = '#7cc25a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2;
    [[-1, 0.35], [1, 0.55], [-1, 0.75]].forEach(([d, k]) => {
      ctx.beginPath(); ctx.ellipse(x + d * 16 + sway * k, base - h * k, 18, 6, d * -0.5, 0, TAU); ctx.fill(); ctx.stroke();
    });
    ctx.fillStyle = '#ffd23f'; ctx.beginPath(); ctx.ellipse(x + 8 + sway * 0.6, base - h * 0.6, 6, 13, 0.3, 0, TAU); ctx.fill(); ctx.stroke();
  }

  function crowSpec() {
    const st = { crit: [], arrows: [], parts: [], angle: Math.PI / 2, reload: 0, spawnIn: 0.2, keys: {}, mouse: null };
    function spawn(initial) {
      const T = pickW(THIEVES);
      const dir = Math.random() < 0.5 ? 1 : -1;
      const size = T.size * rand(0.92, 1.08);
      const y = T.lane === 'air' ? rand(80, 320) : GROUND_LANE;
      const x = initial ? rand(120, W - 120) : (dir > 0 ? -size : W + size);
      st.crit.push({ type: T, x, y, baseY: y, dir, size, spd: rand(T.spd[0], T.spd[1]), phase: rand(0, TAU), scared: false, vx: 0, vy: 0 });
    }
    for (let i = 0; i < 4; i++) spawn(true);
    function shoot(g) {
      if (st.reload > 0) return;
      st.reload = RELOAD;
      const dx = Math.cos(st.angle), dy = -Math.sin(st.angle);
      st.arrows.push({ x: BOW.x + dx * 30, y: BOW.y + dy * 30, vx: dx * ARROW_SPEED, vy: dy * ARROW_SPEED, dx, dy });
      sfx.blip();
    }
    const aimAt = p => { st.angle = clamp(Math.atan2(BOW.y - p.y, p.x - BOW.x), 0.06, Math.PI - 0.06); };

    return {
      cursor: 'crosshair',
      update(g, dt) {
        if (g.state === 'play') {
          st.spawnIn -= dt;
          const live = st.crit.filter(c => !c.scared).length;
          if (st.spawnIn <= 0 && live < 6) { spawn(false); st.spawnIn = rand(0.3, 0.6); }
        }
        const turn = (st.keys.left ? 1 : 0) - (st.keys.right ? 1 : 0);
        if (turn) st.angle = clamp(st.angle + turn * 1.7 * dt, 0.06, Math.PI - 0.06);
        st.reload = Math.max(0, st.reload - dt);
        st.crit.forEach(c => {
          if (c.scared) { c.vy += (c.type.lane === 'air' ? -200 : 0) * dt; c.x += c.vx * dt; c.y += c.vy * dt; }
          else {
            c.x += c.dir * c.spd * dt;
            if (c.type.lane === 'air') c.y = c.baseY + Math.sin(g.t * (c.type.gold ? 5 : 2.2) + c.phase) * (c.type.gold ? 26 : 10);
            else c.y = GROUND_LANE - (c.type.hop ? Math.abs(Math.sin(g.t * 7 + c.phase)) * 22 : 0);
          }
          if (c.x < -120 || c.x > W + 120 || c.y < -120) c.gone = true;
        });
        // arrows: straight lines, hit the first creature they touch
        st.arrows.forEach(a => {
          const steps = 3;
          for (let k = 0; k < steps && !a.gone; k++) {
            a.x += a.vx * dt / steps; a.y += a.vy * dt / steps;
            for (const c of st.crit) {
              if (c.scared) continue;
              const r = c.size * 0.45;
              if ((a.x + a.dx * 18 - c.x) ** 2 + (a.y + a.dy * 18 - c.y) ** 2 < r * r) {
                a.gone = true; c.scared = true;
                const away = c.x < BOW.x ? -1 : 1;
                c.vx = away * rand(380, 480); c.vy = c.type.lane === 'air' ? -rand(180, 260) : 0;
                c.dir = away;
                if (g.state === 'play') {
                  g.add(c.type.pts, c.x, c.y - c.size * 0.8, c.type.name, c.type.friend ? 'Sorry!' : '');
                  if (c.type.pts < 0) sfx.bad(); else if (c.type.pts >= 50) sfx.big(); else sfx.good(c.type.pts);
                }
                puff(st.parts, c.x, c.y, c.type.crow ? (c.type.gold ? '#ffd55a' : '#2f2f3a') : '#fff', 10, 220);
                break;
              }
            }
          }
          if (a.x < -40 || a.x > W + 40 || a.y < -40) a.gone = true;
        });
        st.arrows = st.arrows.filter(a => !a.gone);
        st.crit = st.crit.filter(c => !c.gone);
        st.parts = stepParts(st.parts, dt, 400);
      },
      move(g, p) { st.mouse = p; aimAt(p); },
      pointer(g, p) { st.mouse = p; aimAt(p); if (g.state === 'play') shoot(g); },
      key(g, key, down) {
        if (key === 'ArrowLeft' || key === 'ArrowUp' || key === 'a' || key === 'A') { st.keys.left = down; return true; }
        if (key === 'ArrowRight' || key === 'ArrowDown' || key === 'd' || key === 'D') { st.keys.right = down; return true; }
        if (key === ' ' || key === 'Spacebar') { if (down && g.state === 'play') shoot(g); return true; }
        return false;
      },
      release() { st.keys = {}; },
      draw(ctx, g) {
        drawFarmSky(ctx, g.t, 400);
        // hills + corn field
        ctx.fillStyle = '#bfe39a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 360); ctx.quadraticCurveTo(300, 300, 560, 345); ctx.quadraticCurveTo(780, 380, 960, 330); ctx.lineTo(960, 420); ctx.lineTo(0, 420); ctx.closePath(); ctx.fill(); ctx.stroke();
        for (let i = 0; i < 18; i++) drawCorn(ctx, 20 + i * 55, 420, 70 + (i % 3) * 12, g.t, i);
        ctx.fillStyle = '#8ccd62'; ctx.fillRect(0, 410, W, H - 410);
        ctx.fillStyle = '#c99a5e'; ctx.fillRect(0, 446, W, 10); // dirt path the ground thieves use
        drawHay(ctx, 70, 470, 70, 42); drawPumpkin(ctx, 860, 494, 18); drawPumpkin(ctx, 905, 500, 12);
        st.crit.forEach(c => drawThief(ctx, c, g.t));
        // arrows (suction-cup tips)
        st.arrows.forEach(a => {
          ctx.save(); ctx.translate(a.x, a.y); ctx.rotate(Math.atan2(a.dy, a.dx));
          ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(10, 0); ctx.stroke();
          ctx.fillStyle = '#e0533d'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(14, 0, 6, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.fillStyle = '#7cc25a'; ctx.beginPath(); ctx.moveTo(-34, 0); ctx.lineTo(-26, -7); ctx.lineTo(-20, 0); ctx.lineTo(-26, 7); ctx.closePath(); ctx.fill(); ctx.stroke();
          ctx.restore();
        });
        drawParts(ctx, st.parts);
        // aim guide: a dashed straight line
        const dx = Math.cos(st.angle), dy = -Math.sin(st.angle);
        ctx.strokeStyle = 'rgba(255,255,255,.75)'; ctx.lineWidth = 3; ctx.setLineDash([8, 10]);
        ctx.beginPath(); ctx.moveTo(BOW.x + dx * 40, BOW.y + dy * 40); ctx.lineTo(BOW.x + dx * 300, BOW.y + dy * 300); ctx.stroke(); ctx.setLineDash([]);
        // the bow
        ctx.save(); ctx.translate(BOW.x, BOW.y); ctx.rotate(-st.angle);
        ctx.strokeStyle = OUTLINE; ctx.lineWidth = 9; ctx.beginPath(); ctx.arc(-8, 0, 40, -1.25, 1.25); ctx.stroke();
        ctx.strokeStyle = '#c98b4a'; ctx.lineWidth = 6; ctx.beginPath(); ctx.arc(-8, 0, 40, -1.25, 1.25); ctx.stroke();
        const pull = st.reload > 0 ? 0 : 10;
        ctx.strokeStyle = '#fff'; ctx.lineWidth = 2;
        ctx.beginPath(); ctx.moveTo(4, -38); ctx.lineTo(-8 - pull, 0); ctx.lineTo(4, 38); ctx.stroke();
        if (st.reload <= 0) {
          ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3.5; ctx.beginPath(); ctx.moveTo(-8 - pull, 0); ctx.lineTo(44, 0); ctx.stroke();
          ctx.fillStyle = '#e0533d'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2; ctx.beginPath(); ctx.arc(48, 0, 6, -Math.PI / 2, Math.PI / 2); ctx.closePath(); ctx.fill(); ctx.stroke();
        }
        ctx.restore();
        ctx.fillStyle = '#c98b4a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.arc(BOW.x, BOW.y + 6, 12, 0, TAU); ctx.fill(); ctx.stroke();
      },
    };
  }

  /* =====================================================================
   *  GAME 5 — PUMPKIN SLINGSHOT (untimed: 3 pumpkins, parabolas, a new random level every game)
   * ===================================================================== */
  const PGROUND = 470, GRAV = 900, PULL_MAX = 120;
  const SLING = { x: 150, y: 372 };
  const PUMPKINS = [
    { id: 'mini', name: 'Mini Pumpkin', r: 13, vmax: 1080, power: 1, wind: 1.4, color: '#ffb347', note: 'Light: flies far, weak' },
    { id: 'normal', name: 'Pumpkin', r: 19, vmax: 930, power: 2, wind: 1, color: '#ff8f2e', note: 'All-rounder: breaks hay' },
    { id: 'giant', name: 'Giant Pumpkin', r: 27, vmax: 780, power: 3, wind: 0.6, color: '#e8631a', note: 'Heavy: short, smashes fences' },
  ];
  const TARGET_PTS = { big: 50, mid: 80, small: 120 };
  const TARGET_R = { big: 44, mid: 32, small: 22 };
  const PUMPKIN_BONUS = 30; // for each pumpkin left when every target is down

  /* ---------- level generator: every game gets a freshly built layout ----------
   * Difficulty (tier) follows the question number: Q1 easy ... Q5 hardest, then hard/hardest.
   * Each tier picks a set of target sizes, a way to place each target (on legs, on a haystack,
   * shed or stone pillar, on a moving cart, under a balloon, on a swing) and some blockers
   * (hay bales, fences, stone walls, scarecrows, trees) at random positions. The hardest
   * levels add wind: a windmill far away shows which way it blows, and it bends the parabola. */
  const TIER_NAMES = ['Easy', 'Easy+', 'Medium', 'Hard', 'Hardest'];
  const SIZE_SETS = [
    [['big', 'big', 'big'], ['big', 'big', 'mid']],
    [['big', 'mid', 'mid'], ['big', 'big', 'small'], ['big', 'big', 'mid']],
    [['big', 'mid', 'mid'], ['mid', 'mid', 'mid'], ['big', 'mid', 'small']],
    [['mid', 'mid', 'small'], ['big', 'mid', 'small'], ['big', 'small', 'small'], ['mid', 'small']],
    [['mid', 'small'], ['mid', 'mid', 'small'], ['big', 'mid', 'small']],
  ];
  const PLACES = [
    ['stand', 'stand', 'platform'],
    ['stand', 'stand', 'platform'],
    ['stand', 'platform', 'platform', 'cart', 'balloon'],
    ['stand', 'platform', 'cart', 'balloon', 'swing'],
    ['stand', 'platform', 'cart', 'balloon', 'swing'],
  ];
  const BLOCKERS = [[], ['stone', 'hay'], ['hay', 'fence', 'stone', 'scarecrow', 'tree'], ['hay', 'fence', 'stone', 'scarecrow', 'tree'], ['hay', 'fence', 'scarecrow', 'tree', 'stone']];
  const N_BLOCKERS = [[0, 0], [0, 1], [1, 2], [1, 2], [1, 2]];
  const randi = (a, b) => Math.floor(rand(a, b + 1));
  const choose = a => a[Math.floor(Math.random() * a.length)];

  function genStage(q) {
    const tier = q < 5 ? q : 3 + (Math.random() < 0.5 ? 0 : 1);
    for (let attempt = 0; attempt < 200; attempt++) {
      const st = tryStage(tier);
      if (st) return st;
    }
    return tryStage(0) || tryStage(0); // never reached in practice
  }

  function tryStage(tier) {
    const spans = []; // ground footprints [x0, x1] that must not overlap
    const fits = (x0, x1) => x0 >= 300 && x1 <= 950 && spans.every(([a, b]) => x1 + 14 < a || x0 - 14 > b);
    const take = (x0, x1) => { spans.push([x0, x1]); };
    const stage = { tier, name: TIER_NAMES[tier], time: rand(0, 20), targets: [], obs: [], circles: [], props: [], windmill: null, wind: 0, windLevel: 0, sig: [] };
    const T = (size, x, y, extra) => Object.assign({ size, x, y, r: TARGET_R[size], pts: TARGET_PTS[size], hit: false, fall: 0, mode: 'fixed' }, extra);

    if (tier === 4) { // wind (not an obstacle): a windmill far away shows which way and how hard it blows
      const level = randi(1, 3), dir = Math.random() < 0.5 ? -1 : 1;
      stage.wind = level * 55 * dir; stage.windLevel = level;
      stage.windmill = { x: rand(420, 860), a: rand(0, TAU), speed: level * 1.2 * dir };
      stage.sig.push('wind' + (dir > 0 ? '+' : '-') + level);
    }

    // targets, left to right
    const sizes = choose(SIZE_SETS[tier]).slice().sort(() => Math.random() - 0.5);
    const lo = tier === 0 ? 470 : 500;
    for (const size of sizes) {
      const r = TARGET_R[size];
      const place = choose(PLACES[tier]);
      let ok = false;
      for (let k = 0; k < 40 && !ok; k++) {
        const x = rand(lo, 905);
        if (place === 'stand') {
          if (!fits(x - r - 12, x + r + 12)) continue;
          const leg = tier === 0 ? rand(45, 90) : rand(35, 110);
          take(x - r - 12, x + r + 12);
          stage.targets.push(T(size, x, PGROUND - leg - r, { stand: leg }));
        } else if (place === 'platform') {
          const kind = choose(tier === 0 ? ['stack', 'pillar'] : ['stack', 'shed', 'pillar']);
          const w = kind === 'stack' ? 84 : kind === 'shed' ? 112 : 46;
          const h = kind === 'stack' ? 44 * randi(tier <= 1 ? 1 : 2, tier <= 1 ? 2 : 4) : kind === 'shed' ? rand(105, 160) : rand(60, tier <= 1 ? 105 : 190);
          const x0 = x - w / 2;
          if (!fits(x0 - 8, x0 + w + 8) || x0 + w > 940) continue;
          take(x0 - 8, x0 + w + 8);
          stage.obs.push({ kind, x: x0, y: PGROUND - h, w, h, hp: 99 });
          stage.targets.push(T(size, x, PGROUND - h - r - 2, {}));
          stage.sig.push(kind);
        } else if (place === 'cart') {
          const amp = rand(45, 85);
          if (!fits(x - amp - 45, x + amp + 45)) continue;
          take(x - amp - 45, x + amp + 45);
          const cart = { kind: 'cart', x: x - 36, y: PGROUND - 40, w: 72, h: 32, hp: 99 };
          stage.obs.push(cart);
          stage.targets.push(T(size, x, PGROUND - 48 - r, { mode: 'cart', cx: x, amp, w: rand(0.8, 1.5), ph: rand(0, TAU), cart }));
        } else if (place === 'balloon') {
          if (!fits(x - r - 14, x + r + 14)) continue;
          take(x - r - 14, x + r + 14);
          const y0 = rand(190, 300);
          stage.targets.push(T(size, x, y0, { mode: 'balloon', y0, amp: rand(12, 34), w: rand(1, 2), ph: rand(0, TAU) }));
        } else if (place === 'swing') {
          const len = rand(70, 105), py = rand(205, 250), amp = rand(0.35, 0.6);
          if (py + len + r > PGROUND - 18) continue;
          const reach = Math.sin(amp) * len + r + 8;
          if (!fits(x - reach, x + 86) || x + 86 > 945) continue;
          take(x - reach, x + 86);
          stage.obs.push({ kind: 'post', x: x + 66, y: py - 6, w: 14, h: PGROUND - py + 6, hp: 99 });
          stage.obs.push({ kind: 'beam', x: x - 12, y: py - 12, w: 92, h: 12, hp: 99 });
          stage.targets.push(T(size, x, py + len, { mode: 'swing', px: x, py, len, amp, w: rand(1.6, 2.4), ph: rand(0, TAU) }));
        }
        ok = true;
        stage.sig.push(place + ':' + size);
      }
      if (!ok) return null;
    }

    // blockers, somewhere in front of the farthest target
    const far = Math.max(...stage.targets.map(t => t.x));
    const [nMin, nMax] = N_BLOCKERS[tier];
    const n = randi(nMin, nMax);
    for (let i = 0; i < n; i++) {
      const kind = choose(BLOCKERS[tier]);
      let ok = false;
      for (let k = 0; k < 40 && !ok; k++) {
        const x = rand(320, far - 70);
        if (kind === 'hay') {
          const pile = tier >= 2 && Math.random() < 0.35; // 2 bales with 1 on top
          const w = pile ? 140 : 70;
          if (!fits(x, x + w)) continue;
          take(x, x + w);
          if (pile) {
            stage.obs.push({ kind: 'hay', x, y: PGROUND - 44, w: 70, h: 44, hp: 2 }, { kind: 'hay', x: x + 70, y: PGROUND - 44, w: 70, h: 44, hp: 2 }, { kind: 'hay', x: x + 35, y: PGROUND - 88, w: 70, h: 44, hp: 2 });
          } else {
            const nb = tier === 1 ? 1 : randi(1, 3);
            for (let b = 0; b < nb; b++) stage.obs.push({ kind: 'hay', x, y: PGROUND - 44 * (b + 1), w: 70, h: 44, hp: 2 });
          }
          stage.sig.push(pile ? 'haypile' : 'hay');
        } else if (kind === 'fence') {
          const h = rand(90, 135);
          if (!fits(x - 16, x + 38)) continue;
          take(x - 16, x + 38);
          stage.obs.push({ kind: 'fence', x, y: PGROUND - h, w: 22, h, hp: 3 });
          stage.sig.push('fence');
        } else if (kind === 'stone') {
          const w = rand(34, 64), h = rand(40, tier === 1 ? 60 : 95);
          if (!fits(x, x + w)) continue;
          take(x, x + w);
          stage.obs.push({ kind: 'stone', x, y: PGROUND - h, w, h, hp: 99 });
          stage.sig.push('stone');
        } else if (kind === 'scarecrow') {
          const h = rand(140, 180);
          if (!fits(x - 46, x + 60)) continue;
          take(x - 46, x + 60);
          stage.obs.push({ kind: 'pole', x, y: PGROUND - h, w: 14, h, hp: 99 }, { kind: 'arms', x: x - 45, y: PGROUND - h + 42, w: 104, h: 12, hp: 99 });
          stage.circles.push({ kind: 'head', x: x + 7, y: PGROUND - h - 4, r: 20 });
          stage.sig.push('scarecrow');
        } else if (kind === 'tree') {
          const R = rand(48, 68), trunk = rand(95, 150);
          if (!fits(x - R, x + R)) continue;
          take(x - R, x + R);
          stage.obs.push({ kind: 'trunk', x: x - 13, y: PGROUND - trunk, w: 26, h: trunk, hp: 99 });
          stage.circles.push({ kind: 'canopy', x, y: PGROUND - trunk - R * 0.55, r: R });
          stage.sig.push('tree');
        }
        ok = true;
      }
    }
    if (tier >= 2 && stage.obs.filter(o => o.hp < 99 || ['stone', 'pole', 'trunk', 'tower'].includes(o.kind)).length === 0 && !stage.circles.length) return null; // medium+ needs something in the way
    return stage;
  }

  // moving targets: carts slide, balloons bob, swings swing (all stop when hit)
  function moveTargets(stage) {
    const t = stage.time;
    stage.targets.forEach(tg => {
      if (tg.hit || tg.mode === 'fixed') return;
      if (tg.mode === 'cart') { tg.x = tg.cx + Math.sin(t * tg.w + tg.ph) * tg.amp; tg.cart.x = tg.x - 36; }
      else if (tg.mode === 'balloon') tg.y = tg.y0 + Math.sin(t * tg.w + tg.ph) * tg.amp;
      else if (tg.mode === 'swing') { const a = Math.sin(t * tg.w + tg.ph) * tg.amp; tg.x = tg.px + Math.sin(a) * tg.len; tg.y = tg.py + Math.cos(a) * tg.len; }
    });
  }

  function drawTarget(ctx, t) {
    if (t.mode === 'swing' && t.fall < 1) { ctx.strokeStyle = '#8a5a2b'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(t.px, t.py); ctx.lineTo(t.x, t.y - t.r); ctx.stroke(); }
    if (t.mode === 'balloon' && !t.hit) {
      const bx = t.x, by = t.y - t.r - 46;
      ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(t.x, t.y - t.r); ctx.quadraticCurveTo(bx + 6, by + 30, bx, by + 22); ctx.stroke();
      ctx.fillStyle = '#ff7eb6'; ctx.lineWidth = 3; ctx.beginPath(); ctx.ellipse(bx, by, 17, 21, 0, 0, TAU); ctx.fill(); ctx.stroke();
      ctx.fillStyle = 'rgba(255,255,255,.6)'; ctx.beginPath(); ctx.ellipse(bx - 6, by - 7, 4, 6, -0.4, 0, TAU); ctx.fill();
    }
    ctx.save(); ctx.translate(t.x, t.y + t.r);
    ctx.rotate(t.fall * 1.4); ctx.translate(0, -t.r);
    if (t.stand) { ctx.strokeStyle = OUTLINE; ctx.lineWidth = 5; ctx.beginPath(); ctx.moveTo(-t.r * 0.5, t.r); ctx.lineTo(-t.r * 0.7, t.r + t.stand); ctx.moveTo(t.r * 0.5, t.r); ctx.lineTo(t.r * 0.7, t.r + t.stand); ctx.stroke(); }
    if (t.mode === 'cart') { ctx.fillStyle = '#8a5a2b'; ctx.fillRect(-4, t.r - 2, 8, 12); }
    ['#fff8ec', '#e0533d', '#fff8ec', '#e0533d', '#ffd23f'].forEach((c, k) => {
      ctx.fillStyle = c; ctx.strokeStyle = OUTLINE; ctx.lineWidth = k ? 1.5 : 3.5;
      ctx.beginPath(); ctx.arc(0, 0, t.r * (1 - k * 0.2), 0, TAU); ctx.fill(); ctx.stroke();
    });
    ctx.restore();
    if (!t.hit && t.pts) outlinedText(ctx, '+' + t.pts, t.x + (t.mode === 'balloon' ? 34 : 0), t.mode === 'balloon' ? t.y - t.r - 6 : t.y - t.r - 16, 18, '#fff');
  }
  function drawStone(ctx, x, y, w, h, seed) {
    ctx.fillStyle = '#a9a39a'; ctx.fillRect(x, y, w, h); ctx.strokeRect(x, y, w, h);
    ctx.fillStyle = '#c3bdb3'; ctx.strokeStyle = 'rgba(80,70,60,.5)'; ctx.lineWidth = 1.5;
    let row = 0;
    for (let yy = y + h; yy > y + 4; yy -= 22, row++) {
      const top = Math.max(y, yy - 22);
      for (let xx = x + (row % 2 ? -10 : 0); xx < x + w; xx += 24) {
        const a = Math.max(x, xx + 2), b = Math.min(x + w, xx + 22);
        if (b - a > 4) { ctx.fillRect(a, top + 2, b - a, yy - top - 4); ctx.strokeRect(a, top + 2, b - a, yy - top - 4); }
      }
    }
    ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3; ctx.strokeRect(x, y, w, h);
  }
  function drawObstacle(ctx, o) {
    ctx.save(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
    if (o.kind === 'hay') drawHay(ctx, o.x, o.y, o.w, o.h);
    else if (o.kind === 'stack') { for (let y = o.y + o.h - 44; y >= o.y - 1; y -= 44) drawHay(ctx, o.x, Math.max(o.y, y), o.w, Math.min(44, o.y + o.h - y)); }
    else if (o.kind === 'stone' || o.kind === 'pillar') drawStone(ctx, o.x, o.y, o.w, o.h);
    else if (o.kind === 'fence') {
      ctx.fillStyle = '#c98b4a'; ctx.fillRect(o.x, o.y, o.w, o.h); ctx.strokeRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#a86f35'; ctx.fillRect(o.x - 14, o.y + 20, o.w + 28, 10); ctx.strokeRect(o.x - 14, o.y + 20, o.w + 28, 10);
      ctx.fillRect(o.x - 14, o.y + o.h - 46, o.w + 28, 10); ctx.strokeRect(o.x - 14, o.y + o.h - 46, o.w + 28, 10);
    } else if (o.kind === 'tower') {
      ctx.fillStyle = '#e9dcc4'; ctx.beginPath(); ctx.moveTo(o.x + 4, o.y); ctx.lineTo(o.x + o.w - 4, o.y); ctx.lineTo(o.x + o.w + 6, o.y + o.h); ctx.lineTo(o.x - 6, o.y + o.h); ctx.closePath(); ctx.fill(); ctx.stroke();
      ctx.fillStyle = '#8fc3e8'; ctx.fillRect(o.x + o.w / 2 - 7, o.y + o.h * 0.45, 14, 20); ctx.strokeRect(o.x + o.w / 2 - 7, o.y + o.h * 0.45, 14, 20);
    } else if (o.kind === 'pole' || o.kind === 'post' || o.kind === 'beam') {
      ctx.fillStyle = '#a86f35'; ctx.fillRect(o.x, o.y, o.w, o.h); ctx.strokeRect(o.x, o.y, o.w, o.h);
      if (o.kind === 'pole') { // scarecrow body + hat (the head is a collision circle)
        const cx = o.x + o.w / 2;
        ctx.fillStyle = '#7fb3e6'; ctx.fillRect(cx - 18, o.y + 16, 36, 60); ctx.strokeRect(cx - 18, o.y + 16, 36, 60);
        ctx.fillStyle = '#f2d39a'; ctx.beginPath(); ctx.arc(cx, o.y - 4, 20, 0, TAU); ctx.fill(); ctx.stroke();
        ctx.fillStyle = OUTLINE; ctx.beginPath(); ctx.arc(cx - 7, o.y - 7, 2.5, 0, TAU); ctx.arc(cx + 7, o.y - 7, 2.5, 0, TAU); ctx.fill();
        ctx.beginPath(); ctx.arc(cx, o.y, 7, 0.2, Math.PI - 0.2); ctx.stroke();
        ctx.fillStyle = '#c9772f'; ctx.fillRect(cx - 30, o.y - 22, 60, 8); ctx.strokeRect(cx - 30, o.y - 22, 60, 8);
        ctx.beginPath(); ctx.moveTo(cx - 16, o.y - 22); ctx.lineTo(cx - 10, o.y - 46); ctx.lineTo(cx + 10, o.y - 46); ctx.lineTo(cx + 16, o.y - 22); ctx.closePath(); ctx.fill(); ctx.stroke();
      }
    } else if (o.kind === 'arms') { ctx.fillStyle = '#7fb3e6'; ctx.fillRect(o.x, o.y, o.w, o.h); ctx.strokeRect(o.x, o.y, o.w, o.h); }
    else if (o.kind === 'trunk') { ctx.fillStyle = '#9a6634'; ctx.fillRect(o.x, o.y, o.w, o.h); ctx.strokeRect(o.x, o.y, o.w, o.h); }
    else if (o.kind === 'cart') {
      ctx.fillStyle = '#e0533d'; ctx.fillRect(o.x, o.y, o.w, o.h - 8); ctx.strokeRect(o.x, o.y, o.w, o.h - 8);
      ctx.fillStyle = '#fff3dc'; ctx.fillRect(o.x + 6, o.y + 5, o.w - 12, 6);
      ctx.fillStyle = '#4a4a55'; [o.x + 16, o.x + o.w - 16].forEach(wx => { ctx.beginPath(); ctx.arc(wx, o.y + o.h - 4, 9, 0, TAU); ctx.fill(); ctx.stroke(); });
    } else if (o.kind === 'shed') { // flat-roofed shed (a target sits on its roof)
      ctx.fillStyle = '#e0533d'; ctx.fillRect(o.x, o.y, o.w, o.h); ctx.strokeRect(o.x, o.y, o.w, o.h);
      ctx.fillStyle = '#b23a2c'; ctx.fillRect(o.x - 8, o.y - 4, o.w + 16, 16); ctx.strokeRect(o.x - 8, o.y - 4, o.w + 16, 16);
      const dh = Math.min(70, o.h - 24);
      ctx.fillStyle = '#fff3dc'; ctx.fillRect(o.x + o.w / 2 - 26, o.y + o.h - dh, 52, dh); ctx.strokeRect(o.x + o.w / 2 - 26, o.y + o.h - dh, 52, dh);
      ctx.strokeStyle = '#e0533d'; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(o.x + o.w / 2 - 23, o.y + o.h - dh + 3); ctx.lineTo(o.x + o.w / 2 + 23, o.y + o.h - 3); ctx.moveTo(o.x + o.w / 2 + 23, o.y + o.h - dh + 3); ctx.lineTo(o.x + o.w / 2 - 23, o.y + o.h - 3); ctx.stroke();
    }
    ctx.restore();
  }
  function drawCanopy(ctx, c) {
    ctx.save(); ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
    ctx.fillStyle = '#5fae45';
    ctx.beginPath(); ctx.arc(c.x, c.y, c.r, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#7cc65a';
    ctx.beginPath(); ctx.arc(c.x - c.r * 0.3, c.y - c.r * 0.3, c.r * 0.45, 0, TAU); ctx.fill();
    ctx.fillStyle = '#e0533d';
    [[0.35, 0.1], [-0.4, 0.35], [0.1, 0.5], [-0.15, -0.45]].forEach(([dx, dy]) => { ctx.beginPath(); ctx.arc(c.x + dx * c.r, c.y + dy * c.r, 5, 0, TAU); ctx.fill(); });
    ctx.restore();
  }
  function drawFarWindmill(ctx, wm) { // background scenery only: pumpkins fly in front of it
    ctx.save(); ctx.globalAlpha = 0.9; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 2.5;
    const bx = wm.x, by = 398, top = 304;
    ctx.fillStyle = '#f3ead8';
    ctx.beginPath(); ctx.moveTo(bx - 9, top); ctx.lineTo(bx + 9, top); ctx.lineTo(bx + 16, by); ctx.lineTo(bx - 16, by); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.fillStyle = '#e0533d'; ctx.beginPath(); ctx.moveTo(bx - 13, top + 2); ctx.lineTo(bx, top - 12); ctx.lineTo(bx + 13, top + 2); ctx.closePath(); ctx.fill(); ctx.stroke();
    ctx.translate(bx, top); ctx.rotate(wm.a);
    for (let k = 0; k < 4; k++) {
      ctx.rotate(Math.PI / 2);
      ctx.fillStyle = '#fffdf6'; ctx.beginPath(); ctx.rect(6, -6, 46, 12); ctx.fill(); ctx.stroke();
    }
    ctx.fillStyle = '#e0533d'; ctx.beginPath(); ctx.arc(0, 0, 6, 0, TAU); ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  function pumpkinSpec() {
    const st = {
      stage: null, basket: PUMPKINS.map(p => p), sel: 1, shot: null, phase: 'aim', wait: 0,
      drag: null, kAngle: 0.75, kPower: 0.5, usingKeys: false, keys: {}, trail: [], lastTrail: [], parts: [], doneT: 0, tickCool: 0, hint: null, keysAim: false,
    };
    const remaining = () => st.basket.length;
    const current = () => st.basket[clamp(st.sel, 0, st.basket.length - 1)];
    function launchVector() {
      const T = current();
      if (!T) return null;
      if (st.drag) {
        const dx = st.drag.x0 - st.drag.x, dy = st.drag.y0 - st.drag.y, len = Math.hypot(dx, dy);
        if (len < 4) return null;
        const p = Math.min(1, len / PULL_MAX);
        return { vx: dx / len * p * T.vmax, vy: dy / len * p * T.vmax, p };
      }
      if (st.usingKeys) return { vx: Math.cos(st.kAngle) * st.kPower * T.vmax, vy: -Math.sin(st.kAngle) * st.kPower * T.vmax, p: st.kPower };
      return null;
    }
    const say = text => { st.hint = { text, t: 1.6 }; };
    function fire(g) {
      if (st.phase !== 'aim' || g.state !== 'play' || !remaining()) return;
      const v = launchVector();
      if (!v || v.p < 0.08) { say('Pull back farther!'); return; }
      if (v.vx < 0) { say('Pull back, away from the targets!'); return; }
      const T = current();
      st.basket.splice(st.basket.indexOf(T), 1);
      st.sel = clamp(st.sel, 0, st.basket.length - 1);
      st.shot = { T, x: SLING.x, y: SLING.y, vx: v.vx, vy: v.vy, r: T.r, rot: 0, still: 0, age: 0 };
      st.phase = 'fly'; st.trail = []; st.drag = null;
      sfx.go();
    }
    function hitRect(s, o) {
      const cx = clamp(s.x, o.x, o.x + o.w), cy = clamp(s.y, o.y, o.y + o.h);
      const dx = s.x - cx, dy = s.y - cy, d2 = dx * dx + dy * dy;
      if (d2 >= s.r * s.r) return null;
      const d = Math.sqrt(d2) || 0.001;
      if (d2 === 0) { // centre inside the box: push out the short way
        const l = s.x - o.x, r = o.x + o.w - s.x, t = s.y - o.y, b = o.y + o.h - s.y, m = Math.min(l, r, t, b);
        return m === l ? { nx: -1, ny: 0, pen: l + s.r } : m === r ? { nx: 1, ny: 0, pen: r + s.r } : m === t ? { nx: 0, ny: -1, pen: t + s.r } : { nx: 0, ny: 1, pen: b + s.r };
      }
      return { nx: dx / d, ny: dy / d, pen: s.r - d };
    }
    function hitCircle(s, c) {
      const dx = s.x - c.x, dy = s.y - c.y, d = Math.hypot(dx, dy), rr = s.r + c.r;
      return d < rr ? { nx: dx / (d || 1), ny: dy / (d || 1), pen: rr - d } : null;
    }
    // A hard hit bounces (with one "tick" sound). A soft touch, like a pumpkin resting on a
    // haystack or a roof, just stops it sinking in and lets it roll to a stop. (Bouncing on
    // every touch made a resting pumpkin buzz with ticks and never settle.)
    function bounce(s, n, rest) {
      s.x += n.nx * n.pen; s.y += n.ny * n.pen;
      const vn = s.vx * n.nx + s.vy * n.ny;
      if (vn >= 0) return;
      if (-vn > 140) {
        s.vx -= (1 + rest) * vn * n.nx; s.vy -= (1 + rest) * vn * n.ny; s.vx *= 0.85; s.vy *= 0.85;
        if (st.tickCool <= 0) { sfx.tick(); st.tickCool = 0.12; }
      } else {
        s.vx -= vn * n.nx; s.vy -= vn * n.ny;
        s.vx *= 0.985; s.vy *= 0.985;
        s.touch = true;
      }
    }
    function physics(g, s, dt) {
      s.vy += GRAV * dt;
      if (!s.touch) s.vx += st.stage.wind * s.T.wind * dt; // wind pushes light pumpkins more, only in the air
      s.touch = false;
      s.x += s.vx * dt; s.y += s.vy * dt; s.rot += s.vx * dt / s.r;
      // targets
      st.stage.targets.forEach(t => {
        if (t.hit) return;
        if ((s.x - t.x) ** 2 + (s.y - t.y) ** 2 < (s.r + t.r) ** 2) {
          t.hit = true;
          const bull = Math.hypot(s.x - t.x, s.y - t.y) < t.r * 0.45 + s.r * 0.5;
          const pts = bull ? t.pts + 20 : t.pts;
          g.add(pts, t.x, t.y - t.r - 30, 'Target', bull ? 'Bullseye!' : '');
          if (pts >= 50) sfx.big(); else sfx.good(pts);
          puff(st.parts, t.x, t.y, '#ffd23f', 14, 260);
          s.vx *= 0.75; s.vy *= 0.75;
        }
      });
      // obstacles: strong pumpkins break weak obstacles, otherwise bounce
      for (const o of st.stage.obs) {
        if (o.broken) continue;
        const n = hitRect(s, o);
        if (!n) continue;
        if (s.T.power >= o.hp && Math.hypot(s.vx, s.vy) > 220) {
          o.broken = true;
          puff(st.parts, o.x + o.w / 2, o.y + o.h / 2, o.kind === 'hay' ? '#f6c955' : '#c98b4a', 16, 260);
          sfx.splash(); g.pops.push({ text: 'SMASH!', x: o.x + o.w / 2, y: o.y - 10, life: 0.7, max: 0.7, color: '#fff' });
          s.vx *= 0.6; s.vy *= 0.6;
        } else bounce(s, n, 0.3);
      }
      for (const c of st.stage.circles) { const n = hitCircle(s, c); if (n) bounce(s, n, 0.35); }
      // ground
      if (s.y + s.r > PGROUND) {
        s.y = PGROUND - s.r; s.touch = true;
        if (s.vy > 120) { s.vy = -s.vy * 0.3; s.vx *= 0.75; } else { s.vy = 0; s.vx *= Math.max(0, 1 - 3 * dt); }
      }
    }
    function endShot() { st.lastTrail = st.trail; st.shot = null; st.phase = 'wait'; st.wait = 0.4; }
    function nextShot(g) {
      const left = st.stage.targets.filter(t => !t.hit).length;
      if (!left || !remaining()) {
        if (!left && remaining()) {
          const bonus = remaining() * PUMPKIN_BONUS;
          g.add(bonus, W / 2, 140, 'Pumpkin bonus', `${remaining()} left`);
          sfx.victory();
        }
        st.phase = 'done'; st.doneT = 0.9;
        return;
      }
      st.phase = 'aim';
    }

    return {
      timed: false,
      cursor: 'grab',
      endText: 'ALL DONE!',
      init(g) { st.stage = genStage(g.stage); moveTargets(st.stage); },
      hud() { return { label: 'Pumpkins', value: String(remaining() + (st.phase === 'fly' ? 1 : 0)) }; },
      update(g, dt) {
        st.stage.time += dt; moveTargets(st.stage);
        st.tickCool = Math.max(0, st.tickCool - dt);
        if (st.stage.windmill) st.stage.windmill.a += st.stage.windmill.speed * dt;
        st.stage.targets.forEach(t => { if (t.hit) t.fall = Math.min(1, t.fall + dt * 3); });
        if (st.usingKeys && st.phase === 'aim') {
          const k = st.keys;
          st.kAngle = clamp(st.kAngle + ((k.up ? 1 : 0) - (k.down ? 1 : 0)) * 0.9 * dt, 0.05, 1.45);
          st.kPower = clamp(st.kPower + ((k.more ? 1 : 0) - (k.less ? 1 : 0)) * 0.6 * dt, 0.15, 1);
        }
        const s = st.shot;
        if (st.phase === 'fly' && s) {
          s.age += dt;
          for (let k = 0; k < 4; k++) physics(g, s, dt / 4);
          if (st.trail.length === 0 || Math.hypot(s.x - st.trail[st.trail.length - 1].x, s.y - st.trail[st.trail.length - 1].y) > 22) st.trail.push({ x: s.x, y: s.y });
          const slow = Math.hypot(s.vx, s.vy) < 25; // resting anywhere: ground, haystack, roof...
          s.still = slow ? s.still + dt : 0;
          if (s.x > W + 60 || s.x < -60 || s.still > 0.35 || s.age > 6) endShot();
        } else if (st.phase === 'wait') {
          st.wait -= dt; if (st.wait <= 0) nextShot(g);
        } else if (st.phase === 'done') {
          st.doneT -= dt; if (st.doneT <= 0) g.end();
        }
        st.parts = stepParts(st.parts, dt, 500);
        if (st.hint && (st.hint.t -= dt) <= 0) st.hint = null;
      },
      pointer(g, p) {
        if (g.state !== 'play') return;
        // don't make the player wait: a slow, rolling pumpkin or the short pause is skipped
        if (st.phase === 'fly' && st.shot && st.shot.age > 0.6 && Math.hypot(st.shot.vx, st.shot.vy) < 90) endShot();
        if (st.phase === 'wait') nextShot(g);
        if (st.phase !== 'aim') return;
        // the basket: pick which pumpkin to throw next
        for (let i = 0; i < st.basket.length; i++) {
          const bx = 40 + i * 52, by = 505;
          if (Math.hypot(p.x - bx, p.y - by) < 24) { st.sel = i; sfx.blip(); return; }
        }
        st.keysAim = st.usingKeys; st.usingKeys = false;
        st.drag = { x0: p.x, y0: p.y, x: p.x, y: p.y };
      },
      move(g, p) { if (st.drag) { st.drag.x = p.x; st.drag.y = p.y; } },
      up(g, p) {
        if (!st.drag) return;
        st.drag.x = p.x; st.drag.y = p.y;
        const tiny = Math.hypot(st.drag.x0 - p.x, st.drag.y0 - p.y) < 8;
        if (tiny) { // a click, not a drag
          st.drag = null;
          if (st.keysAim) { st.usingKeys = true; fire(g); } // aimed with the keys: a click launches
          else say('Drag back and let go!');
          return;
        }
        fire(g); st.drag = null;
      },
      key(g, key, down) {
        const map = { ArrowUp: 'up', ArrowDown: 'down', ArrowRight: 'more', ArrowLeft: 'less' };
        if (map[key]) { st.keys[map[key]] = down; if (down) st.usingKeys = true; return true; }
        if (down && /^[1-3]$/.test(key) && st.phase === 'aim') { const i = Number(key) - 1; if (i < st.basket.length) { st.sel = i; sfx.blip(); } return true; }
        if (key === ' ' || key === 'Spacebar' || key === 'Enter') {
          if (down && g.state === 'play') {
            if (st.phase === 'wait') nextShot(g);
            if (!st.usingKeys) { st.usingKeys = true; say('Space again to launch!'); } else fire(g);
          }
          return true;
        }
        return false;
      },
      release() { st.keys = {}; st.drag = null; },
      draw(ctx, g) {
        drawFarmSky(ctx, g.t, PGROUND);
        ctx.fillStyle = '#bfe39a'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.moveTo(0, 380); ctx.quadraticCurveTo(260, 300, 520, 360); ctx.quadraticCurveTo(760, 410, 960, 340); ctx.lineTo(960, PGROUND); ctx.lineTo(0, PGROUND); ctx.closePath(); ctx.fill(); ctx.stroke();
        if (st.stage.windmill) drawFarWindmill(ctx, st.stage.windmill);
        ctx.fillStyle = '#74bd4f'; ctx.fillRect(0, PGROUND, W, H - PGROUND);
        ctx.fillStyle = '#5aa83c'; ctx.fillRect(0, PGROUND, W, 6);
        outlinedText(ctx, `Level ${st.stage.tier + 1}: ${st.stage.name}`, W / 2, 26, 20, '#fff');
        if (st.stage.wind) { // wind sign + drifting gust streaks
          const arrows = (st.stage.wind > 0 ? '→' : '←').repeat(st.stage.windLevel);
          outlinedText(ctx, `Wind ${arrows}`, W / 2, 54, 18, '#d8f1ff');
          ctx.strokeStyle = 'rgba(255,255,255,.7)'; ctx.lineWidth = 2.5; ctx.lineCap = 'round';
          for (let k = 0; k < 9; k++) {
            const y = 80 + ((k * 53) % 300), len = 26 + (k % 3) * 10;
            const x = (((k * 137 + st.stage.time * st.stage.wind * 2.2) % (W + 100)) + W + 100) % (W + 100) - 50;
            ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + len * Math.sign(st.stage.wind), y); ctx.stroke();
          }
        }
        // last shot's path (to learn from)
        ctx.fillStyle = 'rgba(255,255,255,.55)';
        st.lastTrail.forEach(p => { ctx.beginPath(); ctx.arc(p.x, p.y, 3, 0, TAU); ctx.fill(); });
        st.stage.obs.forEach(o => { if (!o.broken) drawObstacle(ctx, o); });
        st.stage.circles.forEach(c => { if (c.kind === 'canopy') drawCanopy(ctx, c); });
        st.stage.targets.forEach(t => { if (t.fall < 1) drawTarget(ctx, t); });
        // slingshot (back prong, band, pumpkin, front prong)
        ctx.strokeStyle = OUTLINE; ctx.lineCap = 'round';
        ctx.lineWidth = 14; ctx.beginPath(); ctx.moveTo(SLING.x, PGROUND); ctx.lineTo(SLING.x, SLING.y + 40); ctx.lineTo(SLING.x - 18, SLING.y - 6); ctx.moveTo(SLING.x, SLING.y + 40); ctx.lineTo(SLING.x + 18, SLING.y - 8); ctx.stroke();
        ctx.strokeStyle = '#a86f35'; ctx.lineWidth = 9; ctx.stroke();
        let pos = { x: SLING.x, y: SLING.y };
        const v = st.phase === 'aim' ? launchVector() : null;
        if (v && st.drag) {
          const len = Math.min(PULL_MAX, Math.hypot(st.drag.x0 - st.drag.x, st.drag.y0 - st.drag.y)) * 0.8;
          const a = Math.atan2(v.vy, v.vx);
          pos = { x: SLING.x - Math.cos(a) * len, y: SLING.y - Math.sin(a) * len };
        } else if (v) pos = { x: SLING.x - Math.cos(st.kAngle) * st.kPower * 80, y: SLING.y + Math.sin(st.kAngle) * st.kPower * 80 };
        if (st.phase === 'aim' && remaining()) {
          ctx.strokeStyle = '#6b3f1d'; ctx.lineWidth = 5;
          ctx.beginPath(); ctx.moveTo(SLING.x - 18, SLING.y - 6); ctx.lineTo(pos.x, pos.y); ctx.lineTo(SLING.x + 18, SLING.y - 8); ctx.stroke();
          drawPumpkin(ctx, pos.x, pos.y, current().r * 0.85);
          if (v) { // short preview of the parabola
            ctx.fillStyle = 'rgba(255,255,255,.95)'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 1.5;
            for (let k = 1; k <= 7; k++) {
              const tt = k * 0.06;
              const px = SLING.x + v.vx * tt, py = SLING.y + v.vy * tt + GRAV * tt * tt / 2;
              ctx.beginPath(); ctx.arc(px, py, 5 - k * 0.35, 0, TAU); ctx.fill(); ctx.stroke();
            }
          }
        }
        if (st.shot) { const s = st.shot; ctx.save(); ctx.translate(s.x, s.y); ctx.rotate(s.rot * 0.3); drawPumpkin(ctx, 0, 0, s.r * 0.85); ctx.restore(); }
        ctx.strokeStyle = '#a86f35'; ctx.lineWidth = 9; ctx.beginPath(); ctx.moveTo(SLING.x, SLING.y + 40); ctx.lineTo(SLING.x + 18, SLING.y - 8); ctx.stroke();
        drawParts(ctx, st.parts);
        // the basket of pumpkins still to throw
        ctx.fillStyle = 'rgba(255,253,246,.9)'; ctx.strokeStyle = OUTLINE; ctx.lineWidth = 3;
        ctx.beginPath(); ctx.roundRect ? ctx.roundRect(10, 478, 170, 56, 14) : ctx.rect(10, 478, 170, 56); ctx.fill(); ctx.stroke();
        st.basket.forEach((T, i) => {
          const bx = 40 + i * 52, by = 505;
          if (i === st.sel && st.phase === 'aim') { ctx.strokeStyle = '#ff8a2b'; ctx.lineWidth = 4; ctx.beginPath(); ctx.arc(bx, by, 24, 0, TAU); ctx.stroke(); }
          drawPumpkin(ctx, bx, by + 3, T.r * 0.62);
        });
        if (st.phase === 'aim' && remaining()) outlinedText(ctx, current().name, 95, 462, 15, '#fff');
        if (st.hint) { ctx.save(); ctx.globalAlpha = Math.min(1, st.hint.t * 2); outlinedText(ctx, st.hint.text, SLING.x + 70, SLING.y - 110, 22, '#ffd23f'); ctx.restore(); }
        else if (st.phase === 'aim' && remaining() === 3 && !st.drag && !st.usingKeys && g.state === 'play') outlinedText(ctx, '← Drag back, let go!', SLING.x + 80, SLING.y - 110, 18, '#fff');
      },
    };
  }

  /* ================= public API ================= */
  // badge: shown on the "play" button; unlock: used in "You unlocked ..."
  const info = {
    fish: { icon: '🎣', title: 'River Fishing', verb: 'Go fishing', badge: '10 s', unlock: '10 seconds of River Fishing',
      goal: 'Click on fish as they swim past to hook them. Bigger and rarer fish are worth more!',
      help: 'Click (or tap) a fish to hook it. Avoid pufferfish and old boots. They cost points!' },
    fruit: { icon: '🛒', title: 'Fruit Cart', verb: 'Catch fruit', badge: '10 s', unlock: '10 seconds of Fruit Cart',
      goal: 'Move your cart with ← → (or A / D, or the ◀ ▶ buttons) to catch falling fruit!',
      help: 'Hold ← / → (or A / D, or the ◀ ▶ buttons) to move. Tasty fruit glows and scores double. Chilies burn!' },
    mole: { icon: '🔨', title: 'Whack-a-Mole', verb: 'Whack moles', badge: '10 s', unlock: '10 seconds of Whack-a-Mole',
      goal: 'Moles keep popping out of the field. Click them to bonk them away!',
      help: "Click (or tap) a mole to bonk it. Helmet moles need two hits. Don't bonk the chicks or the hedgehogs!" },
    crow: { icon: '🏹', title: 'Scare the Crows', verb: 'Scare crows', badge: '10 s', unlock: '10 seconds of Scare the Crows',
      goal: 'Thieves are stealing the harvest! Aim the bow and shoot suction-cup arrows to scare them away. Arrows fly in straight lines.',
      help: 'Point to aim and click to shoot (or ← → to aim and Space to shoot). Faster thieves score more. Leave the chicks and bunnies alone!' },
    pumpkin: { icon: '🎃', title: 'Pumpkin Slingshot', verb: 'Launch pumpkins', badge: '3 🎃', unlock: '3 pumpkins in Pumpkin Slingshot', timed: false,
      endTitle: 'All pumpkins launched!',
      goal: 'Drag back and let go to launch pumpkins at the targets. Pumpkins fly in a parabola! Every game is a new level: harder levels have things in the way, and the hardest have wind.',
      help: 'Drag back and let go to launch. Pick a pumpkin in the basket (or 1–3). Keys: ↑↓ angle, ←→ power, Space.' },
  };
  const THEMES = ['fish', 'fruit', 'mole', 'crow', 'pumpkin'];

  function thumb(w, h, draw) { // small picture for the "how to play" legend
    const c = document.createElement('canvas');
    c.width = w * 2; c.height = h * 2;
    const x = c.getContext('2d');
    x.scale(2, 2);
    draw(x);
    return c.toDataURL();
  }

  function legend(theme) {
    if (theme === 'fruit') {
      const seen = {};
      const out = [];
      FRUIT.forEach(f => {
        const key = f.bad ? 'bad' : f.tasty ? 'tasty' : 'normal';
        if (seen[key]) { seen[key].emoji += f.ch; return; }
        seen[key] = { emoji: f.ch, name: f.bad ? 'Chili: it burns!' : f.tasty ? 'Tasty fruit: double!' : 'Fruit', pts: f.pts, tasty: f.tasty };
        out.push(seen[key]);
      });
      out.forEach(o => { o.emoji = Array.from(o.emoji.replace(/\uFE0F/g, '')).slice(0, 3).join(''); });
      return out;
    }
    if (theme === 'mole') {
      return MOLES.map(T => ({
        img: thumb(60, 46, x => { x.translate(30, 46); x.beginPath(); x.rect(-30, -46, 60, 46); x.clip(); drawMoleCreature(x, T, 0.42, false, 0, !!T.hp); }),
        name: T.name + (T.note ? ` (${T.note})` : ''), pts: T.pts,
      }));
    }
    if (theme === 'crow') {
      return THIEVES.map(T => T.crow
        ? { img: thumb(60, 40, x => { x.translate(28, 22); drawCrow(x, T, Math.min(T.size, 52) * 0.7, 1, 0.3, false); }), name: T.name, pts: T.pts }
        : { emoji: T.emoji, name: T.name, pts: T.pts });
    }
    if (theme === 'pumpkin') {
      const pumpkins = PUMPKINS.map(T => ({ img: thumb(60, 40, x => drawPumpkin(x, 30, 22, T.r * 0.75)), name: T.note, label: T.name }));
      const targets = ['big', 'mid', 'small'].map(k => ({
        img: thumb(60, 40, x => drawTarget(x, { x: 30, y: 20, r: TARGET_R[k] * 0.4, pts: 0, stand: false, hit: true, fall: 0 })),
        name: `${k === 'mid' ? 'Medium' : k[0].toUpperCase() + k.slice(1)} target`, pts: TARGET_PTS[k],
      }));
      return pumpkins.concat(targets, [{ emoji: '🎯', name: 'Bullseye bonus', pts: 20 }, { emoji: '🎃', name: 'Each pumpkin left if all targets are down', pts: PUMPKIN_BONUS }, { emoji: '🌬️', label: 'Wind', name: 'Hardest levels: the windmill shows the wind. Light pumpkins get blown more!' }]);
    }
    return FISH.map(T => {
      if (T.emoji) return { emoji: T.emoji, name: T.name, pts: T.pts };
      const c = document.createElement('canvas');
      c.width = 184; c.height = 120;
      const x = c.getContext('2d');
      x.scale(2, 2); x.translate(46, 30);
      const len = T.puffer ? 54 : Math.min(76, (T.len[0] + T.len[1]) / 2);
      if (T.puffer) drawPuffer(x, len * 0.9, 1, 0); else drawFish(x, T, len, 1, 0);
      return { img: c.toDataURL(), name: T.name, pts: T.pts };
    });
  }

  const SPECS = { fish: fishingSpec, fruit: fruitSpec, mole: moleSpec, crow: crowSpec, pumpkin: pumpkinSpec };
  function create(theme, canvas, hooks) {
    return engine(canvas, (SPECS[theme] || fishingSpec)(), hooks || {});
  }

  window.MiniGames = { create, legend, info, sfx, THEMES };
})();
