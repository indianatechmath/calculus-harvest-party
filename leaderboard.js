/* CALCULUS ARCADE — leaderboard client
 *  - Online: talks to the Google Apps Script web app set in config.js
 *  - Offline (no URL set): keeps scores in this browser only
 * Exposes window.Leaderboard = { online, submit(entry), top(len), cleanName(s), isBadName(s) }
 */
(function () {
  'use strict';

  const URL_ = String((window.ARCADE_CONFIG && window.ARCADE_CONFIG.leaderboardUrl) || '').trim();
  const online = /^https:\/\//.test(URL_) || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(URL_);
  const LOCAL_KEY = 'calcArcade.localBoard';
  const TIMEOUT_MS = 15000;

  /* ---------- name filter ----------
   * The SAME list is in leaderboard.js (instant message for the player) and in
   * apps-script/Code.gs (the real check, which cannot be skipped). If you add a word,
   * add it to both.
   *
   * BLOCK_ANYWHERE: blocked even inside a longer name or with gaps / symbols / numbers
   *                 ("f.u.c.k", "Fuuuck", "sh1thead", "屌你").
   * BLOCK_WORD:     blocked only as a whole word, so normal names that happen to contain
   *                 them still work (e.g. "Dickson", "Cassandra", "Therapist").
   */
  var BLOCK_ANYWHERE = [
    'fuck', 'fck', 'fvck', 'phuck', 'motherf', 'cunt', 'bitch', 'biatch', 'whore', 'slut', 'nigger', 'nigga', 'faggot',
    'asshole', 'dumbass', 'jackass', 'dickhead', 'shithead', 'bullshit', 'shitty', 'bastard', 'wanker',
    'twat', 'pussy', 'penis', 'vagina', 'dildo', 'blowjob', 'handjob', 'boob', 'porno', 'pornhub',
    'retard', 'hitler', 'stfu', 'killyourself',
    'dllm', 'dnlm', 'diulei', 'diunei', 'diulay', 'pukgai', 'pokgai', 'nmsl',
    '屌', '閪', '撚', '柒', '鳩', '屄', '肏', '仆街', '冚家', '操你', '幹你', '干你', '他媽', '他妈', '你媽', '你妈',
    '傻逼', '傻b', '婊', '賤人', '贱人', '屎', '雞巴', '鸡巴', '黑鬼', '支那', '去死', '死全家'
  ];
  var BLOCK_WORD = [
    'ass', 'arse', 'dick', 'cock', 'cum', 'tit', 'tits', 'sex', 'sexy', 'nude', 'naked', 'horny', 'porn',
    'hoe', 'hoes', 'damn', 'crap', 'piss', 'shit', 'shits', 'wank', 'fag', 'rape', 'rapist', 'nazi', 'kkk',
    'wtf', 'kys', 'suck', 'sucks', 'stupid', 'idiot', 'moron', 'loser', 'dumb', 'diu', 'on9'
  ];
  var LEET_ = { '0': 'o', '3': 'e', '4': 'a', '5': 's', '7': 't', '8': 'b', '9': 'g', '@': 'a', '$': 's', '!': 'i', '|': 'l', '+': 't', '€': 'e' };
  var KEEP_ = /[^a-z0-9\u3400-\u9fff\uf900-\ufaff]+/g;   // letters, digits and Chinese characters

  /* "crap" -> c+r+a+p+ ; "boob" -> b+o{2,}b+  (catches stretched letters like "craaap", not shortened words) */
  function wordPattern_(w) {
    return w.replace(/(.)\1*/g, function (run) {
      var c = run.charAt(0).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      return c + (run.length > 1 ? '{' + run.length + ',}' : '+');
    });
  }
  var ANYWHERE_RE_ = new RegExp(BLOCK_ANYWHERE.map(wordPattern_).join('|'));
  var WORD_RE_ = new RegExp('^(?:' + BLOCK_WORD.map(wordPattern_).join('|') + ')$');

  function isBadName(name) {
    var lower = String(name || '').normalize('NFKC').toLowerCase();
    var leet = function (one) {
      return lower.replace(/[0345789@$!|+€1]/g, function (c) { return c === '1' ? one : LEET_[c]; });
    };
    var versions = [lower, leet('i'), leet('l')];
    for (var i = 0; i < versions.length; i++) {
      var v = versions[i];
      if (ANYWHERE_RE_.test(v.replace(KEEP_, ''))) return true;
      var words = v.split(KEEP_);
      for (var j = 0; j < words.length; j++) if (words[j] && (WORD_RE_.test(words[j]) || WORD_RE_.test(words[j].replace(/^[0-9]+|[0-9]+$/g, '')))) return true; // also "loser123"
    }
    return false;
  }
  /* ---------- end of name filter ---------- */

  /* same rules as the server: 1–20 characters, no control characters, no < >,
     and no leading = + - @ (those would become formulas in Google Sheets) */
  function cleanName(s) {
    return String(s || '')
      .replace(/[\u0000-\u001f\u007f<>]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .replace(/^[=+\-@\s]+/, '')
      .slice(0, 20)
      .trim();
  }

  /* best score per player (case-insensitive), highest first, earliest wins a tie */
  function topFrom(rows, len) {
    const best = {};
    rows.forEach(r => {
      if (Number(r.questions) !== Number(len)) return;
      const k = String(r.player).toLowerCase();
      if (!best[k] || r.score > best[k].score) best[k] = r;
    });
    return Object.values(best)
      .sort((a, b) => b.score - a.score || String(a.time).localeCompare(String(b.time)))
      .slice(0, 10);
  }

  function localAll() { try { return JSON.parse(localStorage.getItem(LOCAL_KEY)) || []; } catch (e) { return []; } }

  async function request(url, opts) {
    const ctl = typeof AbortController !== 'undefined' ? new AbortController() : null;
    const timer = ctl && setTimeout(() => ctl.abort(), TIMEOUT_MS);
    try {
      const res = await fetch(url, Object.assign({ signal: ctl && ctl.signal, redirect: 'follow' }, opts));
      if (!res.ok) throw new Error(`Server replied ${res.status}`);
      const data = await res.json();
      if (!data || !data.ok) throw new Error((data && data.error) || 'Unexpected reply from the leaderboard');
      return data;
    } catch (e) {
      if (e && e.name === 'AbortError') throw new Error('The leaderboard took too long to answer.');
      if (e instanceof TypeError) throw new Error('Check the internet connection and try again.');
      throw e;
    } finally {
      if (timer) clearTimeout(timer);
    }
  }

  async function submit(entry) {
    const e = Object.assign({}, entry, { player: cleanName(entry.player) });
    if (!online) {
      const all = localAll();
      all.push(Object.assign({ time: new Date().toISOString() }, e));
      try { localStorage.setItem(LOCAL_KEY, JSON.stringify(all.slice(-1000))); } catch (err) { /* ignore */ }
      return { ok: true, top: topFrom(all, e.questions) };
    }
    // text/plain keeps this a "simple" request, so the browser sends no CORS preflight
    return request(URL_, { method: 'POST', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(e) });
  }

  async function top(len) {
    if (!online) return topFrom(localAll(), len);
    const data = await request(URL_ + (URL_.includes('?') ? '&' : '?') + 'len=' + encodeURIComponent(len), { method: 'GET' });
    return data.top || [];
  }

  window.Leaderboard = { online, submit, top, cleanName, isBadName };
})();
