/* CALCULUS ARCADE — quiz flow: answer a question correctly to unlock a 10-second mini-game */
(function () {
  'use strict';

  const BANK = window.QuarryBank;
  const MG = window.MiniGames;
  const SFX = MG.sfx;
  const $ = s => document.querySelector(s);
  const STORE_KEY = 'calcArcade.v1';
  const MAX_TRIES = 3;
  const GAME_SECONDS = 10;
  const MODE_NAME = { deriv: 'Derivatives', anti: 'Antiderivatives' };
  const MODE_SHORT = { deriv: 'Deriv', anti: 'Anti' };
  const LB = window.Leaderboard;
  const esc = s => String(s).replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

  const CHEERS = ['Correct!', 'Excellent!', 'Nice work!', 'You got it!', 'Brilliant!'];
  const HMM = ['Not quite, try again!', 'Hmm, try again!', 'Close! Try again!'];
  const pick = a => a[Math.floor(Math.random() * a.length)];
  const shuffle = arr => {
    const a = arr.slice();
    for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(Math.random() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; }
    return a;
  };

  /* ---------- saved settings & best scores (safe if storage is blocked) ---------- */
  function load() { try { return JSON.parse(localStorage.getItem(STORE_KEY)) || {}; } catch (e) { return {}; } }
  function save() { try { localStorage.setItem(STORE_KEY, JSON.stringify(saved)); } catch (e) { /* ignore */ } }
  const saved = Object.assign({ mode: 'deriv', level: 1, theme: 'fish', len: 10, muted: false, best: {} }, load());
  if (saved.player && window.Leaderboard.isBadName(saved.player)) saved.player = ''; // a name saved before the filter existed
  SFX.setMuted(saved.muted);

  /* ---------- state ---------- */
  const S = { queue: [], idx: 0, tries: 0, done: false, solved: false, opts: [], score: 0, correct: 0, firstTry: 0, games: 0, game: null };

  function show(id) {
    if (id !== 'game' && S.game) { S.game.destroy(); S.game = null; }
    document.querySelectorAll('.screen').forEach(s => { s.hidden = s.id !== 'screen-' + id; });
    document.body.dataset.screen = id;
    window.scrollTo(0, 0);
  }
  function setScore(v) {
    S.score = v;
    const el = $('#top-score');
    el.textContent = `${v} pts`;
    el.classList.remove('bump'); void el.offsetWidth; el.classList.add('bump');
    setTimeout(() => el.classList.remove('bump'), 200);
  }

  /* ---------- player ID ---------- */
  let afterPlayer = null; // what to do once a name is entered (e.g. start the round)
  function askPlayer(then) {
    afterPlayer = then || null;
    $('#player-input').value = saved.player || '';
    $('#player-error').textContent = '';
    $('#player-modal').hidden = false;
    $('#player-input').focus();
  }
  $('#player-form').addEventListener('submit', e => {
    e.preventDefault();
    const name = LB.cleanName($('#player-input').value);
    if (!name) { $('#player-error').textContent = 'Please type a name or player ID (letters or numbers).'; return; }
    if (LB.isBadName(name)) { $('#player-error').textContent = "That name isn't allowed. Please choose a different one."; return; }
    saved.player = name; save();
    $('#player-modal').hidden = true;
    syncHome(); SFX.blip();
    const then = afterPlayer; afterPlayer = null;
    if (then) then();
  });
  $('#change-player').addEventListener('click', () => askPlayer());

  /* ---------- leaderboard ---------- */
  let boardLen = null, boardReq = 0;
  function renderBoard(list, el, highlight) {
    const me = (highlight || '').toLowerCase();
    el.innerHTML = list.length
      ? list.map(r => `<li class="${String(r.player).toLowerCase() === me ? 'me' : ''}">
          <span class="who">${esc(r.player)}<small>${esc(MODE_SHORT[r.mode] || r.mode || '')} L${esc(r.level)} · ${esc(r.correct)}/${esc(r.questions)} correct</small></span>
          <span class="pts">${esc(r.score)}</span></li>`).join('')
      : '<li class="empty">No scores yet. Be the first!</li>';
  }
  async function loadBoard(len) {
    boardLen = Number(len);
    document.querySelectorAll('#board-tabs button').forEach(b => b.setAttribute('aria-checked', String(Number(b.dataset.len) === boardLen)));
    const note = $('#board-note');
    const req = ++boardReq;
    $('#board').innerHTML = '<li class="empty">Loading…</li>';
    note.textContent = LB.online ? `Best score per player in ${boardLen}-question rounds.` : 'Online leaderboard not connected yet. Scores are saved on this computer only.';
    try {
      const list = await LB.top(boardLen);
      if (req === boardReq) renderBoard(list, $('#board'), saved.player);
    } catch (err) {
      if (req === boardReq) $('#board').innerHTML = `<li class="empty">Couldn't load the leaderboard. ${esc(err.message)}</li>`;
    }
  }
  document.querySelectorAll('#board-tabs button').forEach(b => b.addEventListener('click', () => { loadBoard(b.dataset.len); SFX.blip(); }));

  async function submitScore() {
    const status = $('#sum-save');
    const entry = { player: saved.player, score: S.score, mode: saved.mode, level: saved.level, questions: S.queue.length, correct: S.correct };
    status.className = 'save-status';
    status.textContent = LB.online ? 'Saving your score to the leaderboard…' : '';
    $('#sum-board').innerHTML = '';
    try {
      const data = await LB.submit(entry);
      const top = data.top || [];
      renderBoard(top, $('#sum-board'), saved.player);
      const rank = top.findIndex(r => String(r.player).toLowerCase() === saved.player.toLowerCase()) + 1;
      const where = `${entry.questions}-question leaderboard`;
      status.textContent = rank ? `${saved.player}, you're #${rank} on the ${where}!` : `Score saved. Get into the top 10 on the ${where} next time!`;
      if (!LB.online) status.textContent += ' (saved on this computer only)';
    } catch (err) {
      status.className = 'save-status err';
      status.textContent = `Couldn't save to the leaderboard: ${err.message}`;
    }
  }

  /* ---------- home ---------- */
  function syncHome() {
    $('#player-name').textContent = saved.player || '?';
    document.querySelectorAll('[data-group]').forEach(g => {
      const key = g.dataset.group;
      g.querySelectorAll('button[data-val]').forEach(b => b.setAttribute('aria-checked', String(String(saved[key]) === b.dataset.val)));
    });
    const box = $('#levels');
    box.innerHTML = '';
    BANK.LEVELS[saved.mode].forEach(L => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'level-btn';
      b.setAttribute('aria-checked', String(L.level === saved.level));
      b.innerHTML = `<b>Level ${L.level} · ${L.name}</b><small>${L.topics}</small>`;
      b.addEventListener('click', () => { saved.level = L.level; save(); syncHome(); SFX.blip(); });
      box.appendChild(b);
    });
    const best = saved.best[bestKey()];
    $('#best').innerHTML = best
      ? `Best for ${MODE_NAME[saved.mode]} L${saved.level} (${saved.len} questions): <b>${best} pts</b>`
      : `No score yet for ${MODE_NAME[saved.mode]} L${saved.level} with ${saved.len} questions.`;
  }
  const bestKey = () => `${saved.mode}-${saved.level}-${saved.len}`;

  document.querySelectorAll('[data-group]').forEach(g => g.addEventListener('click', e => {
    const b = e.target.closest('button[data-val]');
    if (!b) return;
    const key = g.dataset.group;
    saved[key] = key === 'len' ? Number(b.dataset.val) : b.dataset.val;
    save(); syncHome(); SFX.blip();
    if (key === 'len') loadBoard(saved.len);
  }));

  /* ---------- quiz ---------- */
  function startRound() {
    if (!saved.player) { askPlayer(startRound); return; }
    S.queue = shuffle(BANK.problems[saved.mode][saved.level]).slice(0, saved.len);
    S.idx = 0; S.correct = 0; S.firstTry = 0; S.games = 0;
    setScore(0);
    $('#hud-mode').textContent = `${MODE_NAME[saved.mode]} · L${saved.level}`;
    syncThemeBtn();
    show('quiz');
    renderQuestion();
  }

  function syncThemeBtn() {
    const info = MG.info[saved.theme];
    $('#hud-theme').textContent = `${info.icon} ${info.title}`;
    $('#hud-theme').title = 'Mini-game for correct answers (click to switch)';
    document.body.dataset.theme = saved.theme;
    const play = $('#play');
    play.textContent = `${info.icon} ${info.verb}! (${GAME_SECONDS} s)`;
  }

  function renderQuestion() {
    const p = S.queue[S.idx];
    S.tries = 0; S.done = false; S.solved = false;
    $('#hud-count').textContent = `Question ${S.idx + 1} of ${S.queue.length}`;
    $('#bar').style.width = `${(S.idx / S.queue.length) * 100}%`;
    $('#q-topic').textContent = p.topic;
    $('#q-prompt').innerHTML = p.prompt;
    $('#q-expr').innerHTML = p.expr;
    updateTries();

    S.opts = shuffle([{ html: p.answer, ok: true }, ...p.wrongs.map(h => ({ html: h, ok: false }))]);
    const box = $('#options');
    box.innerHTML = '';
    S.opts.forEach((o, i) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'opt';
      b.innerHTML = `<span class="key">${i + 1}</span><span>${o.html}</span>`;
      b.setAttribute('aria-label', `Choice ${i + 1}`);
      b.addEventListener('click', () => choose(i));
      box.appendChild(b);
      o.el = b;
    });
    const fb = $('#feedback');
    fb.className = 'feedback';
    fb.innerHTML = `<small>Answer correctly to unlock ${MG.info[saved.theme].title}! (keys 1–5 work too)</small>`;
    $('#solution').hidden = true;
    $('#next').hidden = true;
    $('#play').hidden = true;
  }

  function updateTries() {
    document.querySelectorAll('#tries i').forEach((dot, i) => dot.classList.toggle('used', i < S.tries));
    $('#tries').title = `${MAX_TRIES - S.tries} tries left`;
  }

  function choose(i) {
    if (S.done) return;
    const o = S.opts[i];
    if (!o || o.el.disabled) return;
    const fb = $('#feedback');
    S.tries++;
    if (o.ok) {
      S.solved = true;
      S.correct++;
      if (S.tries === 1) S.firstTry++;
      fb.className = 'feedback good';
      fb.innerHTML = `${pick(CHEERS)} <small>You unlocked ${GAME_SECONDS} seconds of ${MG.info[saved.theme].title}!</small>`;
      SFX.correct();
      finish();
    } else {
      o.el.classList.add('wrong');
      o.el.disabled = true;
      updateTries();
      if (S.tries >= MAX_TRIES) {
        fb.className = 'feedback over';
        fb.innerHTML = "Out of tries. Let's look at the solution. <small>No mini-game this time. Get the next one!</small>";
        SFX.out();
        finish();
      } else {
        const left = MAX_TRIES - S.tries;
        fb.className = 'feedback bad';
        fb.innerHTML = `${pick(HMM)} <small>${left} ${left === 1 ? 'try' : 'tries'} left</small>`;
        SFX.wrong();
      }
    }
  }

  function finish() {
    S.done = true;
    updateTries();
    S.opts.forEach(o => {
      o.el.disabled = true;
      if (o.ok) o.el.classList.add('correct');
      else if (!o.el.classList.contains('wrong')) o.el.classList.add('dim');
    });
    const p = S.queue[S.idx];
    $('#steps').innerHTML = p.steps.map(s => `<li>${s}</li>`).join('');
    $('#solution').hidden = false;
    const btn = S.solved ? $('#play') : $('#next');
    if (!S.solved) btn.textContent = S.idx + 1 < S.queue.length ? 'Next →' : 'See results →';
    btn.hidden = false;
    btn.focus({ preventScroll: true });
  }

  function next() {
    if (S.idx + 1 < S.queue.length) { S.idx++; show('quiz'); renderQuestion(); }
    else summary();
  }

  /* ---------- mini-game ---------- */
  function openGame() {
    const theme = saved.theme;
    const info = MG.info[theme];
    show('game');
    $('#g-title').textContent = `${info.icon} ${info.title}`;
    $('#g-time').textContent = GAME_SECONDS.toFixed(1);
    $('.g-time').classList.remove('low');
    $('#g-pts').textContent = '0';
    $('#g-help').textContent = info.help;
    $('#pad').hidden = theme !== 'fruit';

    S.game = MG.create(theme, $('#canvas'), {
      seconds: GAME_SECONDS,
      onUpdate(time, pts) {
        $('#g-time').textContent = time.toFixed(1);
        $('.g-time').classList.toggle('low', time <= 3 && time > 0);
        $('#g-pts').textContent = pts;
      },
      onEnd(pts, log) { setTimeout(() => showResult(pts, log), 600); },
    });

    const legend = MG.legend(theme).map(l => `<div class="lg">${l.img ? `<img src="${l.img}" alt="">` : `<span class="emo">${l.emoji}</span>`}
      <div><b class="${l.pts < 0 ? 'neg' : l.tasty ? 'x2' : 'pos'}">${l.pts > 0 ? '+' : ''}${l.pts}</b>${l.name}</div></div>`).join('');
    overlay(`<div class="ov-box">
        <h2>${info.icon} ${info.title}</h2>
        <p>${info.goal}</p>
        <div class="legend">${legend}</div>
        <button class="big-btn play" id="go" type="button">Start! (${GAME_SECONDS} s)</button>
      </div>`);
    $('#go').addEventListener('click', () => { overlay(null); S.game.start(); });
    $('#go').focus({ preventScroll: true });
  }

  function showResult(pts, log) {
    if (!S.game) return;
    S.games++;
    const newScore = Math.max(0, S.score + pts);
    const items = Object.values(log).map(e => `<span>${e.count}× ${e.name}</span>`).join('') || '<span>Nothing caught. Next time!</span>';
    const last = S.idx + 1 >= S.queue.length;
    overlay(`<div class="ov-box">
        <h2>Time's up!</h2>
        <div class="ov-score ${pts < 0 ? 'neg' : 'pos'}">${pts > 0 ? '+' : ''}${pts}</div>
        <div class="catch-list">${items}</div>
        <button class="big-btn" id="cont" type="button">${last ? 'See results →' : 'Next question →'}</button>
      </div>`);
    setScore(newScore);
    $('#cont').addEventListener('click', () => { overlay(null); next(); });
    $('#cont').focus({ preventScroll: true });
  }

  function overlay(html) {
    const ov = $('#overlay');
    ov.hidden = !html;
    ov.innerHTML = html || '';
  }

  /* hold-to-move buttons for the fruit cart (mouse + touch) */
  document.querySelectorAll('#pad button').forEach(b => {
    const dir = Number(b.dataset.dir);
    const on = e => { e.preventDefault(); b.classList.add('on'); if (S.game) S.game.hold(dir, true); };
    const off = () => { b.classList.remove('on'); if (S.game) S.game.hold(dir, false); };
    b.addEventListener('pointerdown', on);
    ['pointerup', 'pointerleave', 'pointercancel'].forEach(ev => b.addEventListener(ev, off));
    b.addEventListener('contextmenu', e => e.preventDefault());
  });

  /* ---------- summary ---------- */
  function summary() {
    const n = S.queue.length;
    $('#bar').style.width = '100%';
    $('#sum-score').textContent = S.score;
    const key = bestKey();
    const prev = saved.best[key];
    let msg;
    if (prev === undefined || S.score > prev) {
      saved.best[key] = S.score;
      msg = prev === undefined ? 'First score saved for this level!' : `New best score! (was ${prev} pts)`;
      $('#sum-icon').textContent = prev === undefined ? '🏁' : '🏆';
      $('#sum-title').textContent = prev === undefined ? 'Round complete!' : 'New high score!';
    } else {
      msg = `Best score for this level: ${prev} pts`;
      $('#sum-icon').textContent = '⭐';
      $('#sum-title').textContent = 'Round complete!';
    }
    save();
    $('#sum-best').textContent = msg;
    $('#stats').innerHTML = [
      [`${S.correct}/${n}`, 'Correct'],
      [S.firstTry, 'First try'],
      [S.games, 'Games played'],
    ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join('');
    show('summary');
    SFX.victory();
    submitScore();
  }

  /* ---------- wiring ---------- */
  const soundBtn = $('#sound');
  function syncSound() {
    const on = !SFX.isMuted();
    soundBtn.textContent = on ? '🔊' : '🔇';
    soundBtn.setAttribute('aria-pressed', String(on));
    soundBtn.title = on ? 'Sound on (click to mute)' : 'Sound off (click to turn on)';
  }
  soundBtn.addEventListener('click', () => { SFX.setMuted(!SFX.isMuted()); saved.muted = SFX.isMuted(); save(); syncSound(); SFX.blip(); });
  syncSound();

  $('#start').addEventListener('click', startRound);
  $('#again').addEventListener('click', startRound);
  const goHome = () => { syncHome(); show('home'); loadBoard(boardLen || saved.len); };
  $('#quit').addEventListener('click', goHome);
  $('#next').addEventListener('click', () => { if (S.done) next(); });
  $('#play').addEventListener('click', () => { if (S.done && S.solved) openGame(); });
  $('#hud-theme').addEventListener('click', () => {
    saved.theme = saved.theme === 'fish' ? 'fruit' : 'fish';
    save(); syncThemeBtn(); SFX.blip();
    if (!S.done) $('#feedback').innerHTML = `<small>Answer correctly to unlock ${MG.info[saved.theme].title}!</small>`;
    else if (S.solved) $('#feedback').innerHTML = `${pick(CHEERS)} <small>You unlocked ${GAME_SECONDS} seconds of ${MG.info[saved.theme].title}!</small>`;
  });
  document.querySelectorAll('[data-go]').forEach(b => b.addEventListener('click', goHome));

  document.addEventListener('keydown', e => {
    if ($('#screen-quiz').hidden || !$('#player-modal').hidden || e.altKey || e.ctrlKey || e.metaKey) return;
    if (/^[1-5]$/.test(e.key)) { e.preventDefault(); choose(Number(e.key) - 1); }
  });

  syncHome();
  document.body.dataset.theme = saved.theme;
  show('home');
  loadBoard(saved.len);
  if (!saved.player) askPlayer();
})();
