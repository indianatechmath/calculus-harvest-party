/* CALCULUS ARCADE — leaderboard client
 *  - Online: talks to the Google Apps Script web app set in config.js
 *  - Offline (no URL set): keeps scores in this browser only
 * Exposes window.Leaderboard = { online, submit(entry), top(len), cleanName(s) }
 */
(function () {
  'use strict';

  const URL_ = String((window.ARCADE_CONFIG && window.ARCADE_CONFIG.leaderboardUrl) || '').trim();
  const online = /^https:\/\//.test(URL_) || /^http:\/\/(localhost|127\.0\.0\.1)[:/]/.test(URL_);
  const LOCAL_KEY = 'calcArcade.localBoard';
  const TIMEOUT_MS = 15000;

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

  window.Leaderboard = { online, submit, top, cleanName };
})();
