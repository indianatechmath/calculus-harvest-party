/* CALCULUS ARCADE — 10-second mini-games (canvas, no dependencies)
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
    const g = { state: 'ready', time: seconds, score: 0, t: 0, pops: [], shake: 0, flash: 0, flashColor: '#fff', log: {} };

    g.add = function (pts, x, y, name, label) {
      if (g.state !== 'play') return;
      g.score += pts;
      const e = g.log[name] || (g.log[name] = { name, count: 0 });
      e.count++;
      g.pops.push({ text: (label ? label + ' ' : '') + (pts > 0 ? '+' : '') + pts, x, y, life: 1, max: 1, color: pts < 0 ? '#ff4d4f' : pts >= 50 ? '#ffd23f' : '#ffffff', big: Math.abs(pts) >= 50 });
      if (pts < 0) { g.shake = 0.35; g.flash = 0.35; g.flashColor = 'rgba(255,40,40,'; }
      else if (pts >= 50) { g.flash = 0.25; g.flashColor = 'rgba(255,230,120,'; }
    };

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
      if (g.state === 'play') {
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
      if (g.state === 'play' && g.time < 3) drawCountdown(ctx, g);
      if (g.state === 'over') drawBanner(ctx, "TIME'S UP!");
      if (g.state === 'play' && g.t - g.startT < 0.7) drawBanner(ctx, 'GO!', 1 - (g.t - g.startT) / 0.7);
      if (hooks.onUpdate) hooks.onUpdate(g.time, g.score, g.state);
      raf = requestAnimationFrame(frame);
    }
    raf = requestAnimationFrame(frame);

    const toLocal = e => { const r = canvas.getBoundingClientRect(); return { x: (e.clientX - r.left) * W / r.width, y: (e.clientY - r.top) * H / r.height }; };
    const onDown = e => { if (spec.pointer) { e.preventDefault(); spec.pointer(g, toLocal(e)); } };
    const onMove = e => { if (spec.move) spec.move(g, toLocal(e)); };
    const onKey = down => e => { if (spec.key && spec.key(g, e.key, down)) e.preventDefault(); };
    const kd = onKey(true), ku = onKey(false);
    const blur = () => { if (spec.release) spec.release(g); };
    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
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
    { ch: '🍎', name: 'Apple', pts: 10, w: 16 },
    { ch: '🍊', name: 'Orange', pts: 10, w: 16 },
    { ch: '🍌', name: 'Banana', pts: 10, w: 14 },
    { ch: '🍇', name: 'Grapes', pts: 10, w: 12 },
    { ch: '🍓', name: 'Strawberry', pts: 20, w: 6, tasty: true },
    { ch: '🥭', name: 'Mango', pts: 20, w: 5, tasty: true },
    { ch: '🍉', name: 'Watermelon', pts: 20, w: 5, tasty: true },
    { ch: '🌶️', name: 'Chili', pts: -30, w: 20, bad: true },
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

  /* ================= public API ================= */
  const info = {
    fish: { icon: '🎣', title: 'River Fishing', verb: 'Go fishing', goal: 'Click on fish as they swim past to hook them. Bigger and rarer fish are worth more!', help: 'Click (or tap) a fish to hook it. Avoid pufferfish and old boots. They cost points!' },
    fruit: { icon: '🛒', title: 'Fruit Cart', verb: 'Catch fruit', goal: 'Move your cart with ← → (or A / D, or the ◀ ▶ buttons) to catch falling fruit!', help: 'Hold ← / → (or A / D, or the ◀ ▶ buttons) to move. Tasty fruit glows and scores double. Chilies burn!' },
  };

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
      out.forEach(o => { o.emoji = Array.from(o.emoji.replace(/️/g, '')).slice(0, 3).join(''); });
      return out;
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

  function create(theme, canvas, hooks) {
    return engine(canvas, theme === 'fruit' ? fruitSpec() : fishingSpec(), hooks || {});
  }

  window.MiniGames = { create, legend, info, sfx };
})();
