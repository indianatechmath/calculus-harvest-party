/*
 * PIXEL QUARRY — answer-key tests
 * Run in a terminal:   node tests.js
 * Or open tests.html in a browser.
 *
 * Checks every one of the 1600 questions:
 *  - exactly 200 questions per mode/level, unique ids and unique questions
 *  - 5 distinct answer choices
 *  - the correct answer is right (checked numerically at several points:
 *    derivative answers vs. a numerical derivative of f; antiderivative
 *    answers are differentiated numerically and compared with the integrand;
 *    implicit answers vs. −Gx/Gy)
 *  - no wrong choice is mathematically equivalent to the correct answer
 *    (or to another wrong choice)
 */
(function () {
  'use strict';
  const inNode = typeof window === 'undefined';
  const BANK = inNode ? require('./problems.js') : window.QuarryBank;
  const { ev } = BANK._api;

  // Richardson-extrapolated central difference (independent of the generator's own differentiator)
  function deriv(fn, x) {
    const D = h => (fn(x + h) - fn(x - h)) / (2 * h);
    const h = 2e-4 * Math.max(1, Math.abs(x));
    return (4 * D(h / 2) - D(h)) / 3;
  }
  const equal = (a, b) => Math.abs(a - b) <= 1e-5 * (1 + Math.abs(a) + Math.abs(b));
  const vecEqual = (s, t) => s.every((v, i) => equal(v, t[i]));

  function signature(kind, node, pts) {
    if (kind === 'anti') return pts.map(x => deriv(t => ev(node, { x: t }), x));
    return pts.map(p => ev(node, typeof p === 'number' ? { x: p } : p));
  }
  function target(c) {
    if (c.kind === 'implicit') return c.pts.map(p => -deriv(t => ev(c.G, { x: t, y: p.y }), p.x) / deriv(t => ev(c.G, { x: p.x, y: t }), p.y));
    if (c.kind === 'deriv') return c.pts.map(x => deriv(t => ev(c.f, { x: t }), x));
    return c.pts.map(x => ev(c.g, { x }));
  }

  const failures = [];
  let checks = 0;
  const fail = (id, msg) => failures.push(`${id}: ${msg}`);
  const allIds = new Set(), allExpr = new Set();
  const summary = [];

  for (const mode of ['deriv', 'anti']) {
    for (const level of [1, 2, 3, 4]) {
      const list = BANK.problems[mode][level] || [];
      checks++;
      if (list.length !== 200) fail(`${mode} L${level}`, `expected 200 questions, found ${list.length}`);
      const topics = {};
      for (const p of list) {
        topics[p.topic] = (topics[p.topic] || 0) + 1;
        checks++;
        if (allIds.has(p.id)) fail(p.id, 'duplicate id');
        allIds.add(p.id);
        const ek = mode + '|' + p.prompt + '|' + p.expr;
        if (allExpr.has(ek)) fail(p.id, 'duplicate question');
        allExpr.add(ek);

        const choices = [p.answer, ...p.wrongs];
        checks++;
        if (choices.length !== 5) fail(p.id, `expected 5 choices, found ${choices.length}`);
        if (new Set(choices).size !== choices.length) fail(p.id, 'two choices look identical');
        if (choices.concat(p.steps, [p.expr]).some(s => !s || /undefined|NaN|\?/.test(s.replace(/<[^>]*>/g, '')))) fail(p.id, 'bad text in question/choices/steps');
        checks++;
        if (!p.steps || p.steps.length < 2) fail(p.id, 'missing worked solution');

        const c = p.check, tgt = target(c);
        checks++;
        if (!tgt.every(Number.isFinite)) { fail(p.id, 'question not finite at test points'); continue; }
        const cs = signature(c.kind, c.ans, c.pts);
        if (!cs.every(Number.isFinite) || !vecEqual(cs, tgt)) fail(p.id, 'CORRECT ANSWER IS WRONG');

        const sigs = [tgt];
        c.wrongs.forEach((w, i) => {
          checks++;
          const s = signature(c.kind, w, c.pts);
          if (sigs.some(t => vecEqual(s, t))) fail(p.id, `wrong choice #${i + 1} is equivalent to the correct answer or another choice`);
          sigs.push(s);
        });
      }
      summary.push(`${mode === 'deriv' ? 'Derivatives' : 'Antiderivatives'} L${level}: ${list.length} questions — ` +
        Object.entries(topics).map(([t, n]) => `${t} ${n}`).join(', '));
    }
  }

  const head = failures.length ? `FAILED: ${failures.length} problem(s) in ${checks} checks` : `ALL PASSED: ${checks} checks on ${allIds.size} questions`;
  const report = [head, '', ...summary, '', ...failures.slice(0, 200)].join('\n');
  if (inNode) {
    console.log(report);
    process.exitCode = failures.length ? 1 : 0;
  } else {
    const out = document.getElementById('out');
    out.textContent = report;
    out.className = failures.length ? 'bad' : 'good';
  }
})();
