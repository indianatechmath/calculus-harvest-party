/*
 * PIXEL QUARRY — question bank
 * ---------------------------------------------------------------
 * 1600 questions: Derivatives L1–L4 and Antiderivatives L1–L4, 200 each.
 *
 * Every expression is built as a small expression tree, so the exact same
 * object is both RENDERED (to HTML) and EVALUATED (to numbers). That lets
 * the generator — and tests.js — verify every answer key numerically.
 *
 * The bank is built from templates with a fixed random seed, so the same
 * 1600 questions are produced every time (on every computer, offline).
 */
(function (root) {
  'use strict';

  /* ================= Rational numbers ================= */
  function gcd(a, b) { a = Math.abs(a); b = Math.abs(b); while (b) { const t = a % b; a = b; b = t; } return a || 1; }
  function fr(n, d) {
    if (n && typeof n === 'object') return n;
    if (d === undefined) d = 1;
    if (d < 0) { n = -n; d = -d; }
    const g = gcd(n, d);
    return { n: n / g + 0, d: d / g };
  }
  function qneg(a) { a = fr(a); return fr(-a.n, a.d); }
  const qadd = (a, b) => { a = fr(a); b = fr(b); return fr(a.n * b.d + b.n * a.d, a.d * b.d); };
  const qsub = (a, b) => qadd(a, qneg(b));
  const qmul = (a, b) => { a = fr(a); b = fr(b); return fr(a.n * b.n, a.d * b.d); };
  const qdiv = (a, b) => { a = fr(a); b = fr(b); return fr(a.n * b.d, a.d * b.n); };
  const qIs = (a, v) => a.n === v && a.d === 1;

  /* ================= Expression nodes ================= */
  const N = v => ({ t: 'n', v: fr(v) });
  const X = { t: 'x' }, Y = { t: 'y' };
  const add = (...a) => ({ t: 'add', a });
  const mul = (...a) => ({ t: 'mul', a });
  const pw = (b, e) => ({ t: 'pow', b, e: (e && e.t) ? e : N(e) });
  const dv = (a, b) => ({ t: 'div', a, b });
  const F = (name, a) => ({ t: 'f', name, a });
  const sin = a => F('sin', a), cos = a => F('cos', a), tan = a => F('tan', a);
  const sec = a => F('sec', a), csc = a => F('csc', a), cot = a => F('cot', a);
  const ex = a => F('exp', a), ln = a => F('ln', a), lnA = a => F('ln', F('abs', a));
  const sq = a => F('sqrt', a), asin = a => F('arcsin', a), atan = a => F('arctan', a);

  const isZero = n => (n.t === 'n' && n.v.n === 0) || (n.t === 'mul' && n.a[0].t === 'n' && n.a[0].v.n === 0);

  function xp(k) { k = fr(k); if (k.n === 0) return N(1); if (qIs(k, 1)) return X; return pw(X, k); }

  function scaleDen(k, b) { return b.t === 'add' ? mul(N(k), b) : scale(k, b); }

  /* multiply a node by a rational constant, keeping it tidy */
  function scale(c, n) {
    c = fr(c);
    if (qIs(c, 1)) return n;
    if (c.n === 0) return N(0);
    switch (n.t) {
      case 'n': return N(qmul(c, n.v));
      case 'add': return add(...n.a.map(t => scale(c, t)));
      case 'neg': return scale(qneg(c), n.a);
      case 'mul':
        if (n.a[0].t === 'n') {
          const k = qmul(c, n.a[0].v), rest = n.a.slice(1);
          if (qIs(k, 1)) return rest.length === 1 ? rest[0] : mul(...rest);
          return mul(N(k), ...rest);
        }
        return mul(N(c), ...n.a);
      case 'div':
        if (n.a.t === 'n') {
          const k = qmul(c, n.a.v);
          return k.d === 1 ? dv(N(k), n.b) : dv(N(k.n), scaleDen(k.d, n.b));
        }
        if (c.d === 1) return dv(scale(c, n.a), n.b);
        return mul(N(c), n);
      default: return mul(N(c), n);
    }
  }

  /* c / x^k  (c may be a fraction) */
  function recip(c, k) {
    c = fr(c); k = fr(k);
    if (k.n === 0) return N(c);
    const den = xp(k);
    return dv(N(c.n), c.d === 1 ? den : scale(c.d, den));
  }
  /* c / den, with a rational c */
  function overQ(c, den) { c = fr(c); return dv(N(c.n), c.d === 1 ? den : scaleDen(c.d, den)); }

  /* product that collects numeric coefficients and powers of x */
  function prod(...fs) {
    let c = fr(1), e = fr(0); const rest = [];
    const take = f => {
      if (f.t === 'mul') { f.a.forEach(take); return; }
      if (f.t === 'n') { c = qmul(c, f.v); return; }
      if (f.t === 'neg') { c = qneg(c); take(f.a); return; }
      if (f.t === 'x') { e = qadd(e, 1); return; }
      if (f.t === 'pow' && f.b.t === 'x' && f.e.t === 'n') { e = qadd(e, f.e.v); return; }
      if (f.t === 'div' && f.a.t === 'n') {
        const b = f.b;
        if (b.t === 'x') { c = qmul(c, f.a.v); e = qsub(e, 1); return; }
        if (b.t === 'pow' && b.b.t === 'x' && b.e.t === 'n') { c = qmul(c, f.a.v); e = qsub(e, b.e.v); return; }
      }
      rest.push(f);
    };
    fs.forEach(take);
    if (c.n === 0) return N(0);
    if (e.n < 0 && rest.length === 0) return recip(c, qneg(e));
    const parts = [];
    if (e.n !== 0) parts.push(xp(e));
    parts.push(...rest);
    if (!parts.length) return N(c);
    if (parts.length === 1 && parts[0].t === 'add') return qIs(c, 1) ? parts[0] : mul(N(c), parts[0]);
    return scale(c, parts.length === 1 ? parts[0] : mul(...parts));
  }

  const mono = (c, k) => scale(c, xp(k));
  function poly(...ts) {
    const f = [];
    ts.forEach(t => { if (t.t === 'add') f.push(...t.a); else f.push(t); });
    const g = f.filter(t => !isZero(t));
    if (!g.length) return N(0);
    return g.length === 1 ? g[0] : add(...g);
  }
  const lin = (a, b) => poly(mono(a, 1), N(b));
  const linX = a => poly(X, N(-a));             // x − a
  const pwr = (b, k) => (k === 0 ? N(1) : k === 1 ? b : pw(b, k));

  /* ================= Rendering to HTML ================= */
  const MINUS = '−', TS = ' ';
  const TRIG = { sin: 1, cos: 1, tan: 1, sec: 1, csc: 1, cot: 1 };

  function isNeg(n) {
    if (n.t === 'n') return n.v.n < 0;
    if (n.t === 'neg') return true;
    if (n.t === 'mul') return n.a[0].t === 'n' && n.a[0].v.n < 0;
    if (n.t === 'div') return isNeg(n.a);
    return false;
  }
  function negate(n) {
    switch (n.t) {
      case 'n': return N(qneg(n.v));
      case 'neg': return n.a;
      case 'mul': return n.a[0].t === 'n' ? scale(-1, n) : mul(N(-1), ...n.a);
      case 'div': return dv(negate(n.a), n.b);
      case 'add': return add(...n.a.map(negate));
      default: return mul(N(-1), n);
    }
  }
  const fracH = (a, b) => `<span class="frac"><span class="fn">${a}</span><span class="fd">${b}</span></span>`;
  function qInline(v) {
    const s = v.d === 1 ? String(Math.abs(v.n)) : `${Math.abs(v.n)}/${v.d}`;
    return (v.n < 0 ? MINUS : '') + s;
  }
  const varLike = g => g.t === 'x' || g.t === 'y' || (g.t === 'pow' && (g.b.t === 'x' || g.b.t === 'y') && g.e.t === 'n');
  const argS = a => (a.t === 'x' || a.t === 'y') ? TS + R(a) : `(${R(a)})`;
  const par = p => (p.t === 'add' ? `(${R(p)})` : R(p));

  function R(n) {
    if (isNeg(n)) return MINUS + par(negate(n));
    switch (n.t) {
      case 'n': return n.v.d === 1 ? String(n.v.n) : fracH(n.v.n, n.v.d);
      case 'x': return '<i>x</i>';
      case 'y': return '<i>y</i>';
      case 'add':
        return n.a.map((t, i) => {
          if (i === 0) return R(t);
          if (isNeg(t)) return ` ${MINUS} ` + par(negate(t));
          return ' + ' + R(t);
        }).join('');
      case 'mul': {
        let s = '', prev = null, i0 = 0;
        const f = n.a;
        if (f[0].t === 'n' && f.length > 1) { if (!qIs(f[0].v, 1)) { s = R(f[0]); prev = 'num'; } i0 = 1; }
        for (let i = i0; i < f.length; i++) {
          const g = f[i]; let piece, kind;
          if (g.t === 'add' || isNeg(g)) { piece = `(${R(g)})`; kind = 'paren'; }
          else if (g.t === 'n') { piece = (s ? '·' : '') + R(g); kind = 'num'; }
          else if (g.t === 'pow' && g.b.t === 'add') { piece = R(g); kind = 'paren'; }
          else { piece = R(g); kind = varLike(g) ? 'var' : 'fn'; }
          let sep = '';
          if (s && kind !== 'paren' && kind !== 'num' && !(kind === 'var' && (prev === 'num' || prev === 'var'))) sep = TS;
          s += sep + piece; prev = kind;
        }
        return s;
      }
      case 'pow': {
        const e = n.e.t === 'n' ? qInline(n.e.v) : R(n.e);
        const b = n.b;
        if (b.t === 'x' || b.t === 'y' || (b.t === 'n' && b.v.n > 0 && b.v.d === 1)) return R(b) + `<sup>${e}</sup>`;
        if (b.t === 'f' && TRIG[b.name] && n.e.t === 'n' && n.e.v.n > 0 && n.e.v.d === 1) return `${b.name}<sup>${e}</sup>${argS(b.a)}`;
        return `(${R(b)})<sup>${e}</sup>`;
      }
      case 'div': return fracH(R(n.a), R(n.b));
      case 'f': {
        const a = n.a;
        if (n.name === 'exp') return `<i>e</i><sup>${R(a)}</sup>`;
        if (n.name === 'sqrt') return `<span class="sqrt">√<span class="rad">${R(a)}</span></span>`;
        if (n.name === 'abs') return `|${R(a)}|`;
        if (n.name === 'ln' && a.t === 'f' && a.name === 'abs') return `ln|${R(a.a)}|`;
        return n.name + argS(a);
      }
    }
    return '?';
  }

  /* ================= Numeric evaluation ================= */
  const FN = {
    sin: Math.sin, cos: Math.cos, tan: Math.tan,
    sec: v => 1 / Math.cos(v), csc: v => 1 / Math.sin(v), cot: v => 1 / Math.tan(v),
    exp: Math.exp, ln: Math.log, sqrt: Math.sqrt, abs: Math.abs,
    arcsin: Math.asin, arctan: Math.atan,
  };
  function ev(n, env) {
    switch (n.t) {
      case 'n': return n.v.n / n.v.d;
      case 'x': return env.x;
      case 'y': return env.y;
      case 'add': { let s = 0; for (const t of n.a) s += ev(t, env); return s; }
      case 'mul': { let s = 1; for (const t of n.a) s *= ev(t, env); return s; }
      case 'pow': return Math.pow(ev(n.b, env), ev(n.e, env));
      case 'div': return ev(n.a, env) / ev(n.b, env);
      case 'neg': return -ev(n.a, env);
      case 'f': return FN[n.name](ev(n.a, env));
    }
    return NaN;
  }
  function nd(fn, x) { // five-point numerical derivative
    const h = 1e-4 * Math.max(1, Math.abs(x));
    return (-fn(x + 2 * h) + 8 * fn(x + h) - 8 * fn(x - h) + fn(x - 2 * h)) / (12 * h);
  }

  /* ================= Helpers for solution text ================= */
  const xi = '<i>x</i>', yi = '<i>y</i>', ui = '<i>u</i>';
  const M = n => `<span class="m">${R(n)}</span>`;
  const Mh = s => `<span class="m">${s}</span>`;
  const sup = s => `<sup>${s}</sup>`;
  const sn = v => (v < 0 ? MINUS + Math.abs(v) : String(v));
  const pn = v => (v < 0 ? `(${sn(v)})` : String(v));
  const qs = v => { v = fr(v); return v.d === 1 ? sn(v.n) : fracH((v.n < 0 ? MINUS : '') + Math.abs(v.n), v.d); };
  const INT = s => Mh(`∫${TS}${s}${TS}d${xi}`);
  const QR = Mh(`(${ui}/<i>v</i>)′ = (${ui}′<i>v</i> − ${ui}<i>v</i>′) / <i>v</i>${sup(2)}`);
  const PR = Mh(`(${ui}<i>v</i>)′ = ${ui}′<i>v</i> + ${ui}<i>v</i>′`);
  const IBP = Mh(`∫${TS}${ui}${TS}d<i>v</i> = ${ui}<i>v</i> − ∫${TS}<i>v</i>${TS}d${ui}`);

  const SMALL = [0.03, 0.06, 0.09, 0.12, 0.15];
  const TRIG4 = [0.04, 0.09, 0.14, 0.19, 0.24];
  const DEF_PTS = [0.3, 0.55, 0.8, 1.05, 1.3];
  const IMP_PTS = [{ x: 0.7, y: 1.3 }, { x: 1.2, y: 0.45 }, { x: 1.9, y: 2.1 }, { x: 0.35, y: 0.8 }];

  /* ================= Basic rule tables ================= */
  const BASIC_D = [
    { k: 'sin', a: () => sin(X), b: () => cos(X), w: () => scale(-1, cos(X)) },
    { k: 'cos', a: () => cos(X), b: () => scale(-1, sin(X)), w: () => sin(X) },
    { k: 'exp', a: () => ex(X), b: () => ex(X), w: () => mul(X, ex(poly(X, N(-1)))) },
    { k: 'ln', a: () => ln(X), b: () => dv(N(1), X), w: () => dv(N(1), xp(2)) },
    { k: 'tan', a: () => tan(X), b: () => pw(sec(X), 2), w: () => mul(sec(X), tan(X)) },
    { k: 'sec', a: () => sec(X), b: () => mul(sec(X), tan(X)), w: () => pw(sec(X), 2) },
  ];
  const BASIC_A1 = [
    { k: 'sin', a: () => sin(X), b: () => scale(-1, cos(X)), w: () => cos(X) },
    { k: 'cos', a: () => cos(X), b: () => sin(X), w: () => scale(-1, sin(X)) },
    { k: 'exp', a: () => ex(X), b: () => ex(X), w: () => dv(ex(lin(1, 1)), lin(1, 1)) },
    { k: 'inv', a: () => dv(N(1), X), b: () => lnA(X), w: () => dv(N(-1), xp(2)) },
    { k: 'x2', a: () => xp(2), b: () => mono(fr(1, 3), 3), w: () => mono(2, 1) },
    { k: 'x3', a: () => xp(3), b: () => mono(fr(1, 4), 4), w: () => mono(3, 2) },
    { k: 'one', a: () => N(1), b: () => X, w: () => N(0) },
  ];
  const BASIC_A2 = [
    { k: 'sin', a: () => sin(X), b: () => scale(-1, cos(X)), w: () => cos(X) },
    { k: 'cos', a: () => cos(X), b: () => sin(X), w: () => scale(-1, sin(X)) },
    { k: 'sec2', a: () => pw(sec(X), 2), b: () => tan(X), w: () => dv(pw(sec(X), 3), N(3)) },
    { k: 'sectan', a: () => mul(sec(X), tan(X)), b: () => sec(X), w: () => tan(X) },
    { k: 'csc2', a: () => pw(csc(X), 2), b: () => scale(-1, cot(X)), w: () => cot(X) },
  ];

  function basicSum(table, mode) {
    return function (r) {
      const cnt = r.ri(2, 3), picks = r.sample(table, cnt), cs = picks.map(() => r.nz(-9, 9));
      const inT = picks.map((p, i) => scale(cs[i], p.a()));
      const outT = picks.map((p, i) => scale(cs[i], p.b()));
      const wT = picks.map((p, i) => scale(cs[i], p.w()));
      const input = poly(...inT), ans = poly(...outT);
      const wrongs = picks.map((_, i) => poly(...outT.map((t, j) => (j === i ? wT[j] : t))));
      wrongs.push(poly(...wT), poly(...outT.map((t, j) => (j === 0 ? negate(t) : t))), poly(...outT.map((t, j) => (j === cnt - 1 ? negate(t) : t))));
      const rules = picks.map(p => (mode === 'deriv'
        ? Mh(`(${R(p.a())})′ = ${R(p.b())}`)
        : Mh(`∫${TS}${R(p.a())}${TS}d${xi} = ${R(p.b())} + <i>C</i>`))).join('<br>');
      const spec = {
        topic: mode === 'deriv' ? 'Basic derivatives' : 'Basic antiderivatives',
        ans, wrongs, key: picks.map((p, i) => p.k + cs[i]).sort().join('|'),
        steps: [
          (mode === 'deriv' ? 'Differentiate' : 'Integrate') + ' term by term. A constant multiple just comes along. Rules used:',
          rules,
          picks.map((p, i) => `${M(inT[i])} → ${M(outT[i])}`).join(', &nbsp; '),
        ],
      };
      if (mode === 'deriv') spec.f = input; else spec.g = input;
      if (table === BASIC_D) spec.pts = DEF_PTS;
      return spec;
    };
  }

  /* =====================================================================
   *  DERIVATIVES
   * ===================================================================== */
  const D1 = [
    function (r) { // single monomial
      const a = r.nz(-12, 12), n = r.ri(2, 9);
      const f = mono(a, n), ans = mono(a * n, n - 1);
      return {
        topic: 'Power rule', f, ans,
        wrongs: [mono(a, n - 1), mono(a * n, n), mono(a * (n - 1), n - 1), mono(fr(a, n + 1), n + 1), mono(a * n, n + 1), mono(-a * n, n - 1)],
        steps: [
          `Power rule: ${Mh(`d/d${xi} [<i>c</i>${xi}${sup('<i>n</i>')}] = <i>n</i>·<i>c</i>${xi}${sup('<i>n</i>−1')}`)}.`,
          `Here <i>c</i> = ${sn(a)} and <i>n</i> = ${n}. Multiply the coefficient by the exponent: ${n} · ${pn(a)} = ${sn(a * n)}.`,
          `Lower the exponent by one: ${n} − 1 = ${n - 1}.`,
        ],
      };
    },
    function (r) { // polynomial
      const n = r.ri(4, 7), m = r.ri(2, n - 1), a = r.nz(-9, 9), b = r.nz(-9, 9), c = r.nz(-9, 9), d = r.nz(-9, 9);
      const f = poly(mono(a, n), mono(b, m), mono(c, 1), N(d));
      const ans = poly(mono(a * n, n - 1), mono(b * m, m - 1), N(c));
      return {
        topic: 'Sum & power rules', f, ans,
        wrongs: [poly(ans, N(d)), poly(mono(a, n - 1), mono(b, m - 1), N(c)), poly(mono(a * n, n), mono(b * m, m), N(c)),
          poly(mono(a * n, n - 1), mono(-b * m, m - 1), N(c)), poly(mono(a * n, n - 1), mono(b * m, m - 1), mono(c, 1))],
        steps: [
          'Differentiate term by term — the derivative of a sum is the sum of the derivatives.',
          `${M(mono(a, n))} → ${M(mono(a * n, n - 1))}, &nbsp; ${M(mono(b, m))} → ${M(mono(b * m, m - 1))}, &nbsp; ${M(mono(c, 1))} → ${sn(c)}.`,
          `The constant ${sn(d)} has derivative 0.`,
        ],
      };
    },
    function (r) { // negative exponents
      const a = r.nz(-9, 9), n = r.ri(1, 5);
      const f = recip(a, n), ans = recip(-a * n, n + 1);
      return {
        topic: 'Negative exponents', f, ans,
        wrongs: [recip(a * n, n + 1), recip(-a * n, n - 1), recip(-a, n + 1), recip(-a * n, n), recip(-a * (n + 1), n + 1), mono(-a * n, n - 1)],
        steps: [
          `Rewrite with a negative exponent: ${M(f)} = ${M(mono(a, -n))}.`,
          `Power rule: multiply by ${MINUS}${n} and lower the exponent to ${MINUS}${n + 1}: ${M(mono(-a * n, -(n + 1)))}.`,
          `Write it back as a fraction: ${M(ans)}.`,
        ],
      };
    },
    function (r) { // fractional exponents
      const [p, q0] = r.pick([[1, 2], [3, 2], [5, 2], [7, 2], [1, 3], [2, 3], [4, 3], [5, 3], [7, 3], [1, 4], [3, 4], [5, 4]]);
      const k = fr(p, q0), a = r.nz(-8, 8), k1 = qsub(k, 1);
      const f = mono(a, k), ans = mono(qmul(a, k), k1);
      return {
        topic: 'Fractional exponents', f, ans,
        wrongs: [mono(a, k1), mono(qmul(a, k), k), mono(qmul(a, k), qadd(k, 1)), mono(qdiv(a, k), k1), mono(qmul(a, k1), k1)],
        steps: [
          `The power rule works for any real exponent: bring down ${qs(k)} and subtract 1.`,
          `New coefficient: ${pn(a)} · ${qs(k)} = ${qs(qmul(a, k))}.`,
          `New exponent: ${qs(k)} − 1 = ${qs(k1)}.`,
        ],
      };
    },
    function (r) { // square root + power
      const a = r.nz(-9, 9), b = r.nz(-9, 9), n = r.ri(2, 6);
      const f = poly(scale(a, sq(X)), mono(b, n));
      const t1 = overQ(fr(a, 2), sq(X)), t2 = mono(b * n, n - 1);
      const ans = poly(t1, t2);
      return {
        topic: 'Roots & sums', f, ans,
        wrongs: [poly(dv(N(a), sq(X)), t2), poly(scale(fr(a, 2), sq(X)), t2), poly(t1, mono(b, n - 1)),
          poly(mono(fr(2 * a, 3), fr(3, 2)), t2), poly(negate(t1), t2)],
        steps: [
          `Rewrite ${M(sq(X))} as ${M(xp(fr(1, 2)))}; its derivative is ${M(mono(fr(1, 2), fr(-1, 2)))} = ${M(overQ(fr(1, 2), sq(X)))}.`,
          `So ${M(scale(a, sq(X)))} → ${M(t1)}.`,
          `${M(mono(b, n))} → ${M(t2)} by the power rule.`,
        ],
      };
    },
    function (r) { // expand first
      const n = r.ri(1, 6), a = r.nz(-9, 9);
      const f = mul(xp(n), lin(1, a));
      const ans = poly(mono(n + 1, n), mono(a * n, n - 1));
      return {
        topic: 'Expand, then power rule', f, ans,
        wrongs: [mono(n, n - 1), poly(mono(n + 1, n), mono(a, n - 1)), poly(mono(n + 1, n), mono(a * n, n)), poly(mono(n, n - 1), N(a)), poly(mono(n + 1, n), N(a))],
        steps: [
          `Multiply out first: ${M(f)} = ${M(poly(xp(n + 1), mono(a, n)))}.`,
          `Differentiate each term: ${M(xp(n + 1))} → ${M(mono(n + 1, n))}, &nbsp; ${M(mono(a, n))} → ${M(mono(a * n, n - 1))}.`,
          `Careful: the derivative of a product is <b>not</b> the product of the derivatives.`,
        ],
      };
    },
    function (r) { // fractional coefficient
      const a = r.nz(-9, 9), k = r.ri(2, 9), n = r.ri(2, 8), c = r.nz(-9, 9);
      const co = fr(a, k); if (co.d === 1) return null;
      const f = poly(mono(co, n), N(c)), ans = mono(qmul(co, n), n - 1);
      return {
        topic: 'Constant multiples', f, ans,
        wrongs: [mono(co, n - 1), poly(ans, N(c)), mono(qdiv(co, n), n - 1), mono(qmul(co, n), n), mono(qdiv(co, n + 1), n + 1)],
        steps: [
          `A constant multiple stays in front, and the constant ${sn(c)} differentiates to 0.`,
          `${M(mono(co, n))} → ${qs(co)} · ${n}${xi}${sup(n - 1)} = ${M(ans)}.`,
        ],
      };
    },
  ];

  const D2 = [
    basicSum(BASIC_D, 'deriv'),
    function (r) { // product rule
      const vs = [['sin', sin(X), cos(X)], ['cos', cos(X), scale(-1, sin(X))], ['exp', ex(X), ex(X)], ['ln', ln(X), dv(N(1), X)]];
      let u, du, uk;
      if (r.f() < 0.8) { const c = r.nz(-6, 6), n = r.ri(1, 5); u = mono(c, n); du = mono(c * n, n - 1); uk = `p${c}_${n}`; }
      else { u = ex(X); du = ex(X); uk = 'e'; }
      const [vk, v, dvv] = r.pick(uk === 'e' ? vs.slice(0, 2) : vs);
      const f = prod(u, v), ans = poly(prod(du, v), prod(u, dvv));
      return {
        topic: 'Product rule', f, ans, key: uk + vk,
        wrongs: [prod(du, dvv), poly(prod(du, v), negate(prod(u, dvv))), prod(u, dvv), prod(du, v), poly(prod(du, dvv), prod(u, v))],
        steps: [
          `Product rule: ${PR}.`,
          `${Mh(`${ui} = ${R(u)}`)}, ${Mh(`${ui}′ = ${R(du)}`)}; &nbsp; ${Mh(`<i>v</i> = ${R(v)}`)}, ${Mh(`<i>v</i>′ = ${R(dvv)}`)}.`,
          `${Mh(`${ui}′<i>v</i>`)} = ${M(prod(du, v))} &nbsp; and &nbsp; ${Mh(`${ui}<i>v</i>′`)} = ${M(prod(u, dvv))}. Add them.`,
        ],
      };
    },
    function (r) { // quotient of linears
      const a = r.nz(-9, 9), b = r.nz(-9, 9), c = r.ri(1, 9), d = r.ri(1, 9);
      const det = a * d - b * c; if (det === 0) return null;
      const num = lin(a, b), den = lin(c, d);
      const f = dv(num, den), ans = dv(N(det), pw(den, 2));
      return {
        topic: 'Quotient rule', f, ans,
        wrongs: [dv(N(-det), pw(den, 2)), N(fr(a, c)), dv(N(det), den), dv(N(a * d + b * c), pw(den, 2)), dv(N(a), pw(den, 2))],
        steps: [
          `Quotient rule: ${QR}.`,
          `${Mh(`${ui} = ${R(num)}`)}, ${Mh(`${ui}′ = ${sn(a)}`)}; &nbsp; ${Mh(`<i>v</i> = ${R(den)}`)}, ${Mh(`<i>v</i>′ = ${c}`)}.`,
          `Numerator: ${Mh(`${pn(a)}(${R(den)}) − ${c}(${R(num)})`)} = ${sn(det)} — the ${xi}-terms cancel.`,
        ],
      };
    },
    function (r) { // basic function over x
      const k = r.ri(1, 9);
      const [, u0, du0] = r.pick([['sin', sin(X), cos(X)], ['cos', cos(X), scale(-1, sin(X))], ['exp', ex(X), ex(X)], ['ln', ln(X), dv(N(1), X)]]);
      const u = scale(k, u0), du = scale(k, du0);
      const num = poly(prod(X, du), negate(u));
      const f = dv(u, X), ans = dv(num, xp(2));
      return {
        topic: 'Quotient rule', f, ans,
        wrongs: [du, dv(poly(prod(X, du), u), xp(2)), dv(poly(u, negate(prod(X, du))), xp(2)), dv(num, X), dv(prod(X, du), xp(2))],
        steps: [
          `Quotient rule: ${QR}.`,
          `${Mh(`${ui} = ${R(u)}`)}, ${Mh(`${ui}′ = ${R(du)}`)}; &nbsp; ${Mh(`<i>v</i> = ${xi}`)}, ${Mh('<i>v</i>′ = 1')}.`,
          `Numerator ${Mh(`${ui}′<i>v</i> − ${ui}<i>v</i>′`)} = ${M(num)}; denominator ${M(xp(2))}.`,
        ],
      };
    },
    function (r) { // kx/(x²+a)
      const a = r.ri(1, 12), k = r.ri(1, 6);
      const den = poly(xp(2), N(a)), f = dv(mono(k, 1), den);
      const num = poly(N(k * a), mono(-k, 2)), ans = dv(num, pw(den, 2));
      return {
        topic: 'Quotient rule', f, ans,
        wrongs: [dv(N(k), mono(2, 1)), dv(poly(mono(k, 2), N(-k * a)), pw(den, 2)), dv(num, den), dv(poly(N(k * a), mono(-3 * k, 2)), pw(den, 2)), dv(poly(N(k * a), mono(k, 2)), pw(den, 2))],
        steps: [
          `Quotient rule: ${QR}.`,
          `${Mh(`${ui} = ${R(mono(k, 1))}`)}, ${Mh(`${ui}′ = ${k}`)}; &nbsp; ${Mh(`<i>v</i> = ${R(den)}`)}, ${Mh(`<i>v</i>′ = 2${xi}`)}.`,
          `Numerator: ${Mh(`${k}(${R(den)}) − ${R(mono(k, 1))}·2${xi}`)} = ${M(num)}.`,
        ],
      };
    },
    function (r) { // k sin x cos x
      const k = r.ri(1, 9);
      const f = prod(N(k), sin(X), cos(X));
      const ans = poly(scale(k, pw(cos(X), 2)), scale(-k, pw(sin(X), 2)));
      return {
        topic: 'Product rule (trig)', f, ans, pts: DEF_PTS,
        wrongs: [prod(N(-k), sin(X), cos(X)), poly(scale(k, pw(cos(X), 2)), scale(k, pw(sin(X), 2))), poly(scale(k, pw(sin(X), 2)), scale(-k, pw(cos(X), 2))), prod(N(2 * k), sin(X), cos(X))],
        steps: [
          `Product rule with ${Mh(`${ui} = ${R(scale(k, sin(X)))}`)} and ${Mh(`<i>v</i> = cos${TS}${xi}`)}.`,
          `${Mh(`${ui}′<i>v</i>`)} = ${M(scale(k, pw(cos(X), 2)))}, &nbsp; ${Mh(`${ui}<i>v</i>′`)} = ${M(scale(-k, pw(sin(X), 2)))}.`,
        ],
      };
    },
  ];

  const D3 = [
    function (r) { // (ax+b)^n
      const a = r.nz(-9, 9), b = r.nz(-9, 9), n = r.ri(2, 9);
      if (Math.abs(a) === 1) return null;
      const inner = lin(a, b), f = pw(inner, n), ans = prod(N(n * a), pwr(inner, n - 1));
      return {
        topic: 'Chain rule (power)', f, ans,
        wrongs: [prod(N(n), pwr(inner, n - 1)), prod(N(n * a), pw(inner, n)), prod(N(a), pwr(inner, n - 1)), prod(N(n * a), pw(inner, n + 1)), prod(N((n - 1) * a), pwr(inner, n - 1))],
        steps: [
          `Chain rule: ${Mh(`[<i>g</i>(${xi})${sup('<i>n</i>')}]′ = <i>n</i>·<i>g</i>(${xi})${sup('<i>n</i>−1')}·<i>g</i>′(${xi})`)}.`,
          `Outer: ${Mh(`${ui}${sup(n)}`)} → ${Mh(`${n}${ui}${sup(n - 1)}`)}. &nbsp; Inner: ${Mh(`${ui} = ${R(inner)}`)}, ${Mh(`${ui}′ = ${sn(a)}`)}.`,
          `Multiply: ${n} · ${pn(a)} = ${sn(n * a)}.`,
        ],
      };
    },
    function (r) { // (ax²+b)^n
      const a = r.ri(1, 5), b = r.nz(-9, 9), n = r.ri(2, 7);
      const inner = poly(mono(a, 2), N(b)), f = pw(inner, n);
      const ans = prod(N(2 * a * n), X, pwr(inner, n - 1));
      return {
        topic: 'Chain rule (power)', f, ans,
        wrongs: [prod(N(n), pwr(inner, n - 1)), prod(N(2 * a * n), X, pw(inner, n)), prod(N(a * n), X, pwr(inner, n - 1)), prod(N(2 * a * n), pwr(inner, n - 1)), prod(N(2 * a), X, pwr(inner, n - 1))],
        steps: [
          `Let ${Mh(`${ui} = ${R(inner)}`)}, so ${Mh(`${ui}′ = ${R(mono(2 * a, 1))}`)}.`,
          `${Mh(`(${ui}${sup(n)})′ = ${n}${ui}${sup(n - 1)}·${ui}′`)} = ${n} · ${M(mono(2 * a, 1))} · ${M(pwr(inner, n - 1))}.`,
        ],
      };
    },
    function (r) { // trig of kx
      const nm = r.pick(['sin', 'cos', 'tan']), c = r.nz(-9, 9), a = r.ri(2, 9);
      const arg = mono(a, 1), T = { sin, cos, tan }[nm];
      const f = scale(c, T(arg));
      let ans, wrongs, rule;
      if (nm === 'sin') {
        ans = scale(c * a, cos(arg)); rule = `(sin${TS}${ui})′ = cos${TS}${ui} · ${ui}′`;
        wrongs = [scale(c, cos(arg)), scale(-c * a, cos(arg)), scale(fr(c, a), cos(arg)), scale(c * a, cos(X)), scale(c * a, sin(arg))];
      } else if (nm === 'cos') {
        ans = scale(-c * a, sin(arg)); rule = `(cos${TS}${ui})′ = −sin${TS}${ui} · ${ui}′`;
        wrongs = [scale(c * a, sin(arg)), scale(-c, sin(arg)), scale(fr(-c, a), sin(arg)), scale(-c * a, sin(X)), scale(-c * a, cos(arg))];
      } else {
        ans = scale(c * a, pw(sec(arg), 2)); rule = `(tan${TS}${ui})′ = sec${sup(2)}${TS}${ui} · ${ui}′`;
        wrongs = [scale(c, pw(sec(arg), 2)), prod(N(c * a), sec(arg), tan(arg)), scale(c * a, pw(sec(X), 2)), scale(fr(c, a), pw(sec(arg), 2)), scale(-c * a, pw(sec(arg), 2))];
      }
      return {
        topic: 'Chain rule (trig)', f, ans, wrongs, pts: SMALL,
        steps: [`Chain rule: ${Mh(rule)}.`, `Inner function ${Mh(`${ui} = ${R(arg)}`)} has ${Mh(`${ui}′ = ${a}`)}, so multiply by ${a}.`],
      };
    },
    function (r) { // exponentials
      if (r.f() < 0.5) {
        const c = r.nz(-9, 9), k = r.nz(-9, 9); if (Math.abs(k) === 1) return null;
        const arg = mono(k, 1), f = scale(c, ex(arg)), ans = scale(c * k, ex(arg));
        return {
          topic: 'Chain rule (exponential)', f, ans,
          wrongs: [scale(c, ex(arg)), scale(fr(c, k), ex(arg)), prod(N(c * k), X, ex(arg)), prod(mono(c * k, 1), ex(poly(arg, N(-1)))), scale(-c * k, ex(arg))],
          steps: [`${Mh(`(<i>e</i>${sup(ui)})′ = <i>e</i>${sup(ui)} · ${ui}′`)}. The exponent ${Mh(`${ui} = ${R(arg)}`)} has ${Mh(`${ui}′ = ${sn(k)}`)}.`,
            `Multiply: ${pn(c)} · ${pn(k)} = ${sn(c * k)}. (Never lower the exponent of ${Mh('<i>e</i>')}, that is not a power rule.)`],
        };
      }
      const a = r.nz(-4, 4), arg = mono(a, 2), f = ex(arg), ans = prod(mono(2 * a, 1), ex(arg));
      return {
        topic: 'Chain rule (exponential)', f, ans,
        wrongs: [ex(arg), scale(2 * a, ex(arg)), prod(mono(a, 2), ex(poly(arg, N(-1)))), prod(mono(2 * a, 1), ex(mono(2 * a, 1))), prod(mono(a, 1), ex(arg))],
        steps: [`${Mh(`(<i>e</i>${sup(ui)})′ = <i>e</i>${sup(ui)} · ${ui}′`)} with ${Mh(`${ui} = ${R(arg)}`)}.`, `${Mh(`${ui}′ = ${R(mono(2 * a, 1))}`)}, so the derivative is ${M(ans)}.`],
      };
    },
    function (r) { // logarithms
      if (r.f() < 0.5) {
        const a = r.ri(2, 9), b = r.ri(1, 9), inner = lin(a, b);
        const f = ln(inner), ans = dv(N(a), inner);
        return {
          topic: 'Chain rule (log)', f, ans,
          wrongs: [dv(N(1), inner), dv(N(a), X), N(fr(1, a)), dv(N(a), pw(inner, 2)), dv(N(1), mono(a, 1))],
          steps: [`${Mh(`(ln${TS}${ui})′ = ${ui}′ / ${ui}`)}.`, `${Mh(`${ui} = ${R(inner)}`)}, ${Mh(`${ui}′ = ${a}`)}, so the derivative is ${M(ans)}.`],
        };
      }
      const c = r.ri(1, 6), a = r.ri(1, 12), inner = poly(xp(2), N(a));
      const f = scale(c, ln(inner)), ans = dv(mono(2 * c, 1), inner);
      return {
        topic: 'Chain rule (log)', f, ans,
        wrongs: [dv(N(c), inner), dv(mono(2 * c, 1), pw(inner, 2)), dv(N(2 * c), inner), dv(N(c), mono(2, 1)), prod(mono(2 * c, 1), ln(inner))],
        steps: [`${Mh(`(ln${TS}${ui})′ = ${ui}′ / ${ui}`)} with ${Mh(`${ui} = ${R(inner)}`)}, ${Mh(`${ui}′ = 2${xi}`)}.`, `Multiply by the constant ${c}: ${M(ans)}.`],
      };
    },
    function (r) { // square roots
      if (r.f() < 0.5) {
        const a = r.ri(1, 9), b = r.ri(1, 9), inner = lin(a, b);
        const f = sq(inner), ans = overQ(fr(a, 2), sq(inner));
        return {
          topic: 'Chain rule (root)', f, ans,
          wrongs: [overQ(fr(1, 2), sq(inner)), overQ(fr(a, 1), sq(inner)), scale(fr(a, 2), sq(inner)), overQ(fr(a, 2), inner), overQ(fr(a, 2), sq(X))],
          steps: [`${Mh(`(√${ui})′ = ${ui}′ / (2√${ui})`)}.`, `${Mh(`${ui} = ${R(inner)}`)}, ${Mh(`${ui}′ = ${a}`)}, so the derivative is ${M(ans)}.`],
        };
      }
      const a = r.ri(1, 12), c = r.ri(1, 5), inner = poly(xp(2), N(a));
      const f = scale(c, sq(inner)), ans = dv(mono(c, 1), sq(inner));
      return {
        topic: 'Chain rule (root)', f, ans,
        wrongs: [overQ(fr(c, 2), sq(inner)), dv(mono(2 * c, 1), sq(inner)), prod(mono(c, 1), sq(inner)), dv(mono(c, 1), mul(N(2), sq(inner))), dv(mono(c, 1), inner)],
        steps: [`${Mh(`(√${ui})′ = ${ui}′ / (2√${ui})`)} with ${Mh(`${ui} = ${R(inner)}`)}, ${Mh(`${ui}′ = 2${xi}`)}.`, `The 2's cancel: ${M(scale(c, dv(mono(2, 1), mul(N(2), sq(inner)))))} = ${M(ans)}.`],
      };
    },
    function (r) { // sin^n x, cos^n x
      const isS = r.f() < 0.5, n = r.ri(2, 8), c = r.ri(1, 5);
      const T = isS ? sin : cos, O = isS ? cos : sin, sg = isS ? 1 : -1;
      const f = scale(c, pw(T(X), n));
      const ans = prod(N(sg * c * n), pwr(T(X), n - 1), O(X));
      return {
        topic: 'Chain rule (trig power)', f, ans,
        wrongs: [prod(N(c * n), pwr(T(X), n - 1)), prod(N(c * n), pwr(O(X), n - 1)), scale(c, pw(O(X), n)), prod(N(-sg * c * n), pwr(T(X), n - 1), O(X)), prod(N(sg * c * (n - 1)), pwr(T(X), n - 1), O(X))],
        steps: [
          `Think of it as ${Mh(`${c === 1 ? '' : c}${ui}${sup(n)}`)} with ${Mh(`${ui} = ${isS ? 'sin' : 'cos'}${TS}${xi}`)}.`,
          `Outer derivative ${Mh(`${sn(c * n)}${ui}${sup(n - 1)}`)}, times inner derivative ${Mh(`${ui}′ = ${isS ? '' : MINUS}${isS ? 'cos' : 'sin'}${TS}${xi}`)}.`,
        ],
      };
    },
  ];

  const D4 = [
    function (r) { // inverse trig
      const c = r.ri(1, 9), a = r.ri(1, 5), arg = mono(a, 1);
      if (r.f() < 0.5) {
        const den = poly(N(1), mono(a * a, 2)), f = scale(c, atan(arg)), ans = dv(N(c * a), den);
        return {
          topic: 'Inverse trig', f, ans,
          wrongs: [dv(N(c), den), dv(N(c * a), poly(N(1), mono(a, 2))), dv(N(c * a), poly(N(1), mono(-a * a, 2))), dv(N(-c * a), den), dv(N(c * a), sq(den))],
          steps: [`${Mh(`(arctan${TS}${ui})′ = ${ui}′ / (1 + ${ui}${sup(2)})`)}.`, `${Mh(`${ui} = ${R(arg)}`)}, ${Mh(`${ui}′ = ${a}`)}, ${Mh(`${ui}${sup(2)} = ${R(mono(a * a, 2))}`)}.`],
        };
      }
      const den = sq(poly(N(1), mono(-a * a, 2))), f = scale(c, asin(arg)), ans = dv(N(c * a), den);
      return {
        topic: 'Inverse trig', f, ans, pts: [0.03, 0.07, 0.11, 0.15, 0.18],
        wrongs: [dv(N(c), den), dv(N(c * a), sq(poly(N(1), mono(a * a, 2)))), dv(N(-c * a), den), dv(N(c * a), poly(N(1), mono(-a * a, 2))), dv(N(c * a * a), den)],
        steps: [`${Mh(`(arcsin${TS}${ui})′ = ${ui}′ / √(1 − ${ui}${sup(2)})`)}.`, `${Mh(`${ui} = ${R(arg)}`)}, ${Mh(`${ui}′ = ${a}`)}, ${Mh(`${ui}${sup(2)} = ${R(mono(a * a, 2))}`)}.`],
      };
    },
    function (r) { // x^n · inverse trig
      const n = r.ri(1, 4), c = r.ri(1, 6), isT = r.f() < 0.6;
      const T = isT ? atan(X) : asin(X);
      const den = isT ? poly(N(1), xp(2)) : sq(poly(N(1), mono(-1, 2)));
      const u = mono(c, n), du = mono(c * n, n - 1);
      const f = prod(u, T), ans = poly(prod(du, T), dv(u, den));
      return {
        topic: 'Product rule + inverse trig', f, ans, pts: [0.15, 0.3, 0.45, 0.6, 0.75],
        wrongs: [dv(du, den), prod(du, T), dv(u, den), poly(prod(du, T), negate(dv(u, den))), poly(prod(u, T), dv(du, den))],
        steps: [
          `Product rule: ${PR}.`,
          `${Mh(`${ui} = ${R(u)}`)}, ${Mh(`${ui}′ = ${R(du)}`)}; &nbsp; ${Mh(`<i>v</i> = ${R(T)}`)}, ${Mh(`<i>v</i>′ = ${R(dv(N(1), den))}`)}.`,
        ],
      };
    },
    function (r) { // logarithmic differentiation
      const v = r.ri(0, 3);
      const y = 'Let ' + Mh(`${yi} = `);
      if (v === 0) {
        const k = r.ri(1, 9), E = mono(k, 1), P = pw(X, E);
        return {
          topic: 'Logarithmic differentiation', f: P, key: 'L0' + k,
          ans: prod(N(k), P, poly(ln(X), N(1))),
          wrongs: [prod(E, pw(X, poly(E, N(-1)))), prod(N(k), P, ln(X)), prod(N(k), P, poly(ln(X), N(-1))), prod(P, poly(ln(X), N(k))), prod(N(k), P)],
          steps: [`${y}${R(P)}</span>. Take ln: ${Mh(`ln${TS}${yi} = ${R(E)}${TS}ln${TS}${xi}`)}.`,
            `Differentiate: ${Mh(`${yi}′/${yi} = ${R(poly(scale(k, ln(X)), N(k)))}`)} (product rule on the right).`,
            `Multiply by ${Mh(yi)}: ${Mh(`${yi}′ = ${R(prod(N(k), P, poly(ln(X), N(1))))}`)}.`],
        };
      }
      if (v === 1) {
        const k = r.ri(2, 6), E = xp(k), P = pw(X, E);
        return {
          topic: 'Logarithmic differentiation', f: P, key: 'L1' + k,
          ans: prod(xp(k - 1), P, poly(scale(k, ln(X)), N(1))),
          wrongs: [prod(xp(k), pw(X, poly(xp(k), N(-1)))), prod(mono(k, k - 1), P, ln(X)), prod(P, poly(ln(X), N(1))), prod(xp(k - 1), P, poly(ln(X), N(k)))],
          steps: [`${y}${R(P)}</span>. Take ln: ${Mh(`ln${TS}${yi} = ${R(E)}${TS}ln${TS}${xi}`)}.`,
            `Differentiate: ${Mh(`${yi}′/${yi} = ${R(mono(k, k - 1))}${TS}ln${TS}${xi} + ${R(xp(k - 1))}`)}.`,
            `Factor and multiply by ${Mh(yi)}.`],
        };
      }
      if (v === 2) {
        const c = r.ri(1, 9), E = scale(c, sin(X)), P = pw(X, E);
        const rhs = poly(prod(N(c), cos(X), ln(X)), dv(E, X));
        return {
          topic: 'Logarithmic differentiation', f: P, key: 'L2' + c,
          ans: prod(P, rhs),
          wrongs: [prod(E, pw(X, poly(E, N(-1)))), prod(P, N(c), cos(X), ln(X)), prod(N(c), P, cos(X)), prod(P, poly(prod(N(c), cos(X), ln(X)), negate(dv(E, X)))), prod(P, poly(prod(N(c), cos(X), ln(X)), N(c)))],
          steps: [`${y}${R(P)}</span>. Take ln: ${Mh(`ln${TS}${yi} = ${R(E)}${TS}·${TS}ln${TS}${xi}`)}.`,
            `Product rule on the right: ${Mh(`${yi}′/${yi} = ${R(rhs)}`)}.`, `Multiply both sides by ${Mh(yi)}.`],
        };
      }
      const k = r.ri(1, 9), E = scale(k, ln(X)), P = pw(X, E);
      return {
        topic: 'Logarithmic differentiation', f: P, key: 'L3' + k,
        ans: dv(prod(N(2 * k), P, ln(X)), X),
        wrongs: [dv(prod(N(k), P, ln(X)), X), prod(E, pw(X, poly(E, N(-1)))), dv(prod(N(2 * k), P), X), prod(N(2 * k), P, ln(X))],
        steps: [`${y}${R(P)}</span>. Take ln: ${Mh(`ln${TS}${yi} = ${k === 1 ? '' : k}(ln${TS}${xi})${sup(2)}`)}.`,
          `Differentiate: ${Mh(`${yi}′/${yi} = ${R(dv(prod(N(2 * k), ln(X)), X))}`)}.`, `Multiply by ${Mh(yi)}.`],
      };
    },
    function (r) { // e^{ax} · sin/cos(bx)
      const a = r.nz(-5, 5), b = r.ri(2, 6), isS = r.f() < 0.5;
      const E = ex(mono(a, 1)), bx = mono(b, 1), S = sin(bx), C = cos(bx);
      const f = prod(E, isS ? S : C);
      const ans = isS ? prod(E, poly(scale(a, S), scale(b, C))) : prod(E, poly(scale(a, C), scale(-b, S)));
      const wrongs = isS
        ? [prod(N(a * b), E, C), prod(E, poly(scale(a, S), scale(-b, C))), prod(E, poly(S, scale(b, C))), prod(N(a), E, S), prod(E, poly(scale(a, S), C))]
        : [prod(N(-a * b), E, S), prod(E, poly(scale(a, C), scale(b, S))), prod(E, poly(C, scale(-b, S))), prod(N(a), E, C), prod(E, poly(scale(a, C), negate(S)))];
      return {
        topic: 'Product + chain rules', f, ans, wrongs,
        steps: [
          `Product rule with ${Mh(`${ui} = ${R(E)}`)} and ${Mh(`<i>v</i> = ${R(isS ? S : C)}`)}.`,
          `Chain rule on each: ${Mh(`${ui}′ = ${R(scale(a, E))}`)}, ${Mh(`<i>v</i>′ = ${R(isS ? scale(b, C) : scale(-b, S))}`)}.`,
          `Add ${Mh(`${ui}′<i>v</i> + ${ui}<i>v</i>′`)} and factor out ${M(E)}.`,
        ],
      };
    },
    function (r) { // log rules first
      if (r.f() < 0.7) {
        const a = r.ri(1, 9), b = r.ri(1, 9); if (a === b) return null;
        const A = lin(1, a), B = lin(1, b), f = ln(dv(A, B));
        const ans = poly(dv(N(1), A), dv(N(-1), B));
        return {
          topic: 'Log rules + chain rule', f, ans,
          wrongs: [dv(B, A), poly(dv(N(1), A), dv(N(1), B)), dv(N(1), A), dv(N(a - b), mul(A, B)), dv(N(1), mul(A, B))],
          steps: [`Simplify first: ${Mh(`ln(${ui}/<i>v</i>) = ln${TS}${ui} − ln${TS}<i>v</i>`)}, so ${M(f)} = ${Mh(`ln(${R(A)}) − ln(${R(B)})`)}.`,
            `Differentiate each log: ${Mh(`(ln(${xi} + <i>c</i>))′ = 1/(${xi} + <i>c</i>)`)}.`],
        };
      }
      const a = r.ri(1, 12), inner = poly(xp(2), N(a));
      const f = ln(sq(inner)), ans = dv(X, inner);
      return {
        topic: 'Log rules + chain rule', f, ans,
        wrongs: [dv(mono(2, 1), inner), overQ(fr(1, 2), sq(inner)), dv(X, sq(inner)), dv(N(1), sq(inner)), dv(N(1), mul(N(2), inner))],
        steps: [`Simplify first: ${Mh(`ln√${ui} = ½${TS}ln${TS}${ui}`)}.`, `${Mh(`½ · (${R(inner)})′/(${R(inner)}) = ½ · 2${xi}/(${R(inner)})`)} = ${M(ans)}.`],
      };
    },
    function (r) { // implicit differentiation
      if (r.f() < 0.4) {
        const a = r.ri(1, 9), b = r.ri(1, 9), g = gcd(a, b), A = a / g, B = b / g, cst = r.ri(10, 80);
        const G = poly(mono(a, 2), scale(b, pw(Y, 2)));
        const ans = dv(mono(-A, 1), scale(B, Y));
        return {
          topic: 'Implicit differentiation', G, eq: `${R(G)} = ${cst}`, ans, key: `I1-${A}-${B}`,
          wrongs: [dv(scale(-B, Y), mono(A, 1)), dv(mono(A, 1), scale(B, Y)), mono(fr(-A, B), 1), dv(mono(-a, 1), scale(b, pw(Y, 2))), dv(mono(-2 * A, 1), scale(B, Y))],
          steps: [`Differentiate both sides, treating ${Mh(yi)} as a function of ${Mh(xi)} (so ${Mh(`(${yi}${sup(2)})′ = 2${yi}${TS}${yi}′`)}).`,
            `${Mh(`${R(mono(2 * a, 1))} + ${R(scale(2 * b, Y))}${TS}${yi}′ = 0`)}.`,
            `Solve: ${Mh(`${yi}′ = ${MINUS}${2 * a}${xi} / (${2 * b}${yi})`)} = ${M(ans)}.`],
        };
      }
      const m = r.pick([2, 3, 4]), n = r.pick([2, 3, 4]), k = r.ri(1, 9);
      const G = poly(xp(m), pw(Y, n), prod(N(-k), X, Y));
      const num = poly(scale(k, Y), mono(-m, m - 1)), den = poly(scale(n, pwr(Y, n - 1)), mono(-k, 1));
      return {
        topic: 'Implicit differentiation', G, eq: `${R(poly(xp(m), pw(Y, n)))} = ${R(prod(N(k), X, Y))}`, ans: dv(num, den), key: `I2-${m}-${n}-${k}`,
        wrongs: [dv(poly(mono(m, m - 1), scale(-k, Y)), den), dv(mono(-m, m - 1), scale(n, pwr(Y, n - 1))), dv(num, poly(scale(n, pwr(Y, n - 1)), mono(k, 1))), dv(den, num)],
        steps: [
          `Differentiate both sides (product rule on ${Mh(R(prod(N(k), X, Y)))}): ${Mh(`${R(mono(m, m - 1))} + ${R(scale(n, pwr(Y, n - 1)))}${TS}${yi}′ = ${k === 1 ? '' : k}(${yi} + ${xi}${yi}′)`)}.`,
          `Collect the ${Mh(`${yi}′`)} terms: ${Mh(`${yi}′(${R(den)}) = ${R(num)}`)}.`,
          `Divide to solve for ${Mh(`${yi}′`)}.`,
        ],
      };
    },
  ];

  /* =====================================================================
   *  ANTIDERIVATIVES
   * ===================================================================== */
  const PRULE = `Power rule for integrals: ${INT(`${xi}${sup('<i>n</i>')}`)} = ${Mh(`${xi}${sup('<i>n</i>+1')}/(<i>n</i>+1) + <i>C</i>`)} &nbsp;(<i>n</i> ≠ −1).`;

  const A1 = [
    function (r) {
      const a = r.nz(-12, 12), n = r.ri(1, 8);
      const g = mono(a, n), ans = mono(fr(a, n + 1), n + 1);
      return {
        topic: 'Power rule', g, ans,
        wrongs: [mono(a * n, n - 1), mono(a, n + 1), mono(fr(a, n), n + 1), mono(fr(a, n + 1), n), mono(fr(a, n + 1), n + 2), mono(fr(-a, n + 1), n + 1)],
        steps: [PRULE, `Raise the exponent: ${n} + 1 = ${n + 1}.`, `Divide the coefficient by the new exponent: ${sn(a)} ÷ ${n + 1} = ${qs(fr(a, n + 1))}.`],
      };
    },
    function (r) {
      const n = r.ri(2, 6), m = r.ri(1, n - 1), a = r.nz(-9, 9), b = r.nz(-9, 9), c = r.nz(-9, 9);
      const g = poly(mono(a, n), mono(b, m), N(c));
      const T1 = mono(fr(a, n + 1), n + 1), T2 = mono(fr(b, m + 1), m + 1), T3 = mono(c, 1);
      const ans = poly(T1, T2, T3);
      return {
        topic: 'Sum & power rules', g, ans,
        wrongs: [poly(T1, T2, N(c)), poly(mono(a * n, n - 1), mono(b * m, m - 1)), poly(mono(a, n + 1), mono(b, m + 1), T3), poly(mono(fr(a, n), n + 1), mono(fr(b, m), m + 1), T3), poly(T1, negate(T2), T3)],
        steps: [`Integrate term by term. ${PRULE}`,
          `${M(mono(a, n))} → ${M(T1)}, &nbsp; ${M(mono(b, m))} → ${M(T2)}, &nbsp; ${sn(c)} → ${M(T3)}.`,
          `Only one + <i>C</i> is needed for the whole answer.`],
      };
    },
    function (r) {
      const a = r.nz(-9, 9), n = r.ri(2, 5);
      const g = recip(a, n), ans = recip(fr(-a, n - 1), n - 1);
      return {
        topic: 'Negative exponents', g, ans,
        wrongs: [recip(fr(a, n - 1), n - 1), recip(fr(-a, n + 1), n + 1), recip(-a * n, n + 1), scale(a, lnA(X)), recip(fr(-a, n), n - 1)],
        steps: [`Rewrite: ${M(g)} = ${M(mono(a, -n))}.`, `Add 1 to the exponent: ${MINUS}${n} + 1 = ${MINUS}${n - 1}, then divide by ${MINUS}${n - 1}.`,
          `${M(mono(fr(-a, n - 1), -(n - 1)))} = ${M(ans)}.`],
      };
    },
    function (r) {
      const k = fr(...r.pick([[1, 2], [3, 2], [5, 2], [1, 3], [2, 3], [4, 3], [1, 4], [3, 4], [-1, 2], [-1, 3], [-2, 3]]));
      const a = r.nz(-8, 8), k1 = qadd(k, 1);
      const useSqrt = qIs(fr(k.n * 2, k.d), 1) && r.f() < 0.6;
      const g = useSqrt ? scale(a, sq(X)) : mono(a, k);
      const ans = mono(qdiv(a, k1), k1);
      return {
        topic: 'Fractional exponents', g, ans,
        wrongs: [mono(a, k1), mono(qmul(a, k1), k1), mono(qmul(a, k), qsub(k, 1)), mono(qdiv(a, k1), k), mono(qdiv(a, k), k1)],
        steps: [useSqrt ? `Rewrite ${M(sq(X))} as ${M(xp(fr(1, 2)))}.` : PRULE,
          `New exponent: ${qs(k)} + 1 = ${qs(k1)}.`, `Divide by the new exponent (multiply by its reciprocal): ${pn(a)} ÷ ${qs(k1)} = ${qs(qdiv(a, k1))}.`],
      };
    },
    function (r) {
      const m = r.ri(1, 5), a = r.nz(-9, 9);
      const g = mul(xp(m), lin(1, a));
      const T1 = mono(fr(1, m + 2), m + 2), T2 = mono(fr(a, m + 1), m + 1), ans = poly(T1, T2);
      return {
        topic: 'Expand, then integrate', g, ans,
        wrongs: [prod(mono(fr(1, m + 1), m + 1), poly(mono(fr(1, 2), 2), mono(a, 1))), poly(T1, mono(a, m + 1)), poly(xp(m + 2), mono(a, m + 1)), poly(mono(m + 1, m), mono(a * m, m - 1)), poly(mono(fr(1, m + 1), m + 1), mono(fr(a, m), m))],
        steps: [`Multiply out first: ${M(g)} = ${M(poly(xp(m + 1), mono(a, m)))}.`, `Integrate each term: ${M(xp(m + 1))} → ${M(T1)}, &nbsp; ${M(mono(a, m))} → ${M(T2)}.`,
          `The integral of a product is <b>not</b> the product of the integrals.`],
      };
    },
    function (r) {
      const a = r.nz(-12, 12), b = r.nz(-12, 12);
      const g = lin(a, b), ans = poly(mono(fr(a, 2), 2), mono(b, 1));
      return {
        topic: 'Linear functions', g, ans,
        wrongs: [N(a), poly(mono(fr(a, 2), 2), N(b)), poly(mono(a, 2), mono(b, 1)), poly(mono(fr(a, 2), 2), mono(fr(b, 2), 2)), poly(mono(fr(a, 2), 2), mono(-b, 1))],
        steps: [`${M(mono(a, 1))} → ${M(mono(fr(a, 2), 2))} (raise the power to 2, divide by 2).`, `The constant ${sn(b)} integrates to ${M(mono(b, 1))}.`],
      };
    },
  ];

  const A2 = [
    basicSum(BASIC_A1, 'anti'),
    basicSum(BASIC_A2, 'anti'),
    function (r) {
      const n = r.ri(2, 6), a = r.nz(-12, 12);
      const g = dv(poly(xp(n), N(a)), X), ans = poly(mono(fr(1, n), n), scale(a, lnA(X)));
      return {
        topic: 'Divide first', g, ans,
        wrongs: [poly(mono(fr(1, n), n), dv(N(-a), xp(2))), dv(poly(mono(fr(1, n + 1), n + 1), mono(a, 1)), mono(fr(1, 2), 2)), poly(mono(fr(1, n + 1), n + 1), scale(a, lnA(X))), poly(xp(n), scale(a, lnA(X))), poly(mono(fr(1, n), n), mono(a, 1))],
        steps: [`Split the fraction first: ${M(g)} = ${M(poly(xp(n - 1), dv(N(a), X)))}.`,
          `${INT(R(xp(n - 1)))} = ${M(mono(fr(1, n), n))}, &nbsp; and &nbsp; ${INT(fracH(1, xi))} = ${Mh(`ln|${xi}|`)}.`],
      };
    },
    function (r) {
      const c = r.ri(1, 9), v = r.ri(0, 2);
      if (v === 0) {
        return {
          topic: 'Rewrite with trig identities', key: 'R0' + c, g: dv(scale(c, sin(X)), pw(cos(X), 2)), ans: scale(c, sec(X)),
          wrongs: [scale(c, tan(X)), scale(-c, sec(X)), scale(c, pw(sec(X), 2)), scale(c, cos(X)), scale(-c, tan(X))],
          steps: [`Rewrite: ${Mh(`sin${TS}${xi} / cos${sup(2)}${TS}${xi} = (1/cos${TS}${xi})(sin${TS}${xi}/cos${TS}${xi}) = sec${TS}${xi}${TS}tan${TS}${xi}`)}.`,
            `${INT(`sec${TS}${xi}${TS}tan${TS}${xi}`)} = ${Mh(`sec${TS}${xi} + <i>C</i>`)}.`],
        };
      }
      if (v === 1) {
        return {
          topic: 'Rewrite with trig identities', key: 'R1' + c, g: dv(scale(c, cos(X)), pw(sin(X), 2)), ans: scale(-c, csc(X)),
          wrongs: [scale(c, csc(X)), scale(-c, cot(X)), scale(c, cot(X)), scale(c, pw(csc(X), 2)), scale(-c, sin(X))],
          steps: [`Rewrite: ${Mh(`cos${TS}${xi} / sin${sup(2)}${TS}${xi} = csc${TS}${xi}${TS}cot${TS}${xi}`)}.`,
            `${INT(`csc${TS}${xi}${TS}cot${TS}${xi}`)} = ${Mh(`−csc${TS}${xi} + <i>C</i>`)}.`],
        };
      }
      const inner = poly(N(1), pw(tan(X), 2));
      return {
        topic: 'Rewrite with trig identities', key: 'R2' + c, g: c === 1 ? inner : mul(N(c), inner), ans: scale(c, tan(X)),
        wrongs: [poly(mono(c, 1), scale(fr(c, 3), pw(tan(X), 3))), scale(c, pw(sec(X), 2)), scale(c, sec(X)), scale(-c, tan(X)), poly(mono(c, 1), scale(c, tan(X)))],
        steps: [`Identity: ${Mh(`1 + tan${sup(2)}${TS}${xi} = sec${sup(2)}${TS}${xi}`)}.`, `${INT(`sec${sup(2)}${TS}${xi}`)} = ${Mh(`tan${TS}${xi} + <i>C</i>`)}.`],
      };
    },
  ];

  const USUB = (u, du) => `Substitute ${Mh(`${ui} = ${u}`)}, so ${Mh(`d${ui} = ${du}${TS}d${xi}`)}.`;

  const A3 = [
    function (r) {
      const a = r.nz(-9, 9), b = r.nz(-9, 9), n = r.ri(2, 8); if (Math.abs(a) === 1) return null;
      const inner = lin(a, b), g = pw(inner, n), ans = prod(N(fr(1, a * (n + 1))), pw(inner, n + 1));
      return {
        topic: 'u-substitution', g, ans,
        wrongs: [prod(N(fr(1, n + 1)), pw(inner, n + 1)), prod(N(fr(a, n + 1)), pw(inner, n + 1)), prod(N(n * a), pwr(inner, n - 1)), prod(N(fr(1, a * n)), pw(inner, n)), prod(N(fr(1, a * (n + 1))), pw(inner, n))],
        steps: [USUB(R(inner), sn(a)), `${INT(`${ui}${sup(n)} · (1/${pn(a)})`)} = ${Mh(`${ui}${sup(n + 1)} / (${pn(a)} · ${n + 1})`)}.`, `Substitute back ${Mh(`${ui} = ${R(inner)}`)}.`],
      };
    },
    function (r) {
      const b = r.nz(-9, 9), n = r.ri(2, 7), c = r.ri(1, 8);
      const inner = poly(xp(2), N(b)), g = prod(mono(c, 1), pw(inner, n));
      const ans = prod(N(fr(c, 2 * (n + 1))), pw(inner, n + 1));
      return {
        topic: 'u-substitution', g, ans,
        wrongs: [prod(N(fr(c, n + 1)), pw(inner, n + 1)), prod(N(fr(c, 2 * (n + 1))), xp(2), pw(inner, n + 1)), prod(N(fr(c, 2 * n)), pw(inner, n)), prod(N(2 * c * n), xp(2), pwr(inner, n - 1)), prod(N(fr(c, 2 * (n + 1))), pw(inner, n))],
        steps: [USUB(R(inner), `2${xi}`), `Then ${Mh(`${xi}${TS}d${xi} = d${ui}/2`)} and the integral becomes ${INT(`${qs(fr(c, 2))}${ui}${sup(n)}`).replace(`d${xi}`, `d${ui}`)}.`,
          `${Mh(`${qs(fr(c, 2))} · ${ui}${sup(n + 1)}/${n + 1}`)}, then put ${Mh(`${ui} = ${R(inner)}`)} back.`],
      };
    },
    function (r) {
      const nm = r.pick(['sin', 'cos', 'exp', 'sec2']), c = r.nz(-9, 9);
      const a = nm === 'exp' ? r.nz(-9, 9) : r.ri(2, 9); if (Math.abs(a) === 1) return null;
      const arg = mono(a, 1);
      let g, ans, wrongs, rule;
      if (nm === 'sin') {
        g = scale(c, sin(arg)); ans = scale(fr(-c, a), cos(arg)); rule = `${INT(`sin${TS}${ui}`)} = −cos${TS}${ui}`;
        wrongs = [scale(-c * a, cos(arg)), scale(fr(c, a), cos(arg)), scale(-c, cos(arg)), scale(fr(-c, a), cos(X)), scale(fr(c, a), sin(arg))];
      } else if (nm === 'cos') {
        g = scale(c, cos(arg)); ans = scale(fr(c, a), sin(arg)); rule = `${INT(`cos${TS}${ui}`)} = sin${TS}${ui}`;
        wrongs = [scale(c * a, sin(arg)), scale(fr(-c, a), sin(arg)), scale(c, sin(arg)), scale(fr(c, a), cos(arg)), scale(fr(c, a), sin(X))];
      } else if (nm === 'exp') {
        g = scale(c, ex(arg)); ans = scale(fr(c, a), ex(arg)); rule = `${INT(`<i>e</i>${sup(ui)}`)} = <i>e</i>${sup(ui)}`;
        wrongs = [scale(c * a, ex(arg)), scale(c, ex(arg)), dv(scale(c, ex(lin(a, 1))), lin(a, 1)), prod(N(fr(c, a)), X, ex(arg)), scale(fr(-c, a), ex(arg))];
      } else {
        g = scale(c, pw(sec(arg), 2)); ans = scale(fr(c, a), tan(arg)); rule = `${INT(`sec${sup(2)}${TS}${ui}`)} = tan${TS}${ui}`;
        wrongs = [scale(c * a, tan(arg)), scale(c, tan(arg)), scale(fr(c, a), sec(arg)), scale(fr(-c, a), tan(arg)), scale(fr(c, a), tan(X))];
      }
      return {
        topic: 'u-substitution (linear inside)', g, ans, wrongs, pts: SMALL,
        steps: [USUB(R(arg), sn(a)), `So ${Mh(`d${xi} = d${ui}/${pn(a)}`)}: divide by ${sn(a)}. Rule: ${rule}.`],
      };
    },
    function (r) {
      const c = r.ri(1, 9), a = r.nz(-4, 4), p = r.f() < 0.6 ? 2 : 3;
      const arg = mono(a, p), g = prod(N(c), xp(p - 1), ex(arg)), ans = scale(fr(c, p * a), ex(arg));
      return {
        topic: 'u-substitution (exponential)', g, ans,
        wrongs: [scale(fr(c, a), ex(arg)), scale(c, ex(arg)), prod(N(fr(c, p)), xp(p), ex(arg)), prod(N(fr(c, p * a)), X, ex(arg)), scale(c * p * a, ex(arg))],
        steps: [USUB(R(arg), R(mono(p * a, p - 1))), `So ${Mh(`${R(xp(p - 1))}${TS}d${xi} = d${ui}/${pn(p * a)}`)} and ${INT(`<i>e</i>${sup(ui)}`)} = <i>e</i>${sup(ui)}.`, `Multiply by ${qs(fr(c, p * a))}.`],
      };
    },
    function (r) {
      const v = r.ri(0, 2);
      if (v === 0) {
        const a = r.ri(1, 12), c = r.ri(1, 9), inner = poly(xp(2), N(a));
        const g = dv(mono(c, 1), inner), ans = scale(fr(c, 2), ln(inner));
        return {
          topic: 'u-substitution (log)', g, ans,
          wrongs: [scale(c, ln(inner)), scale(fr(c, 2), lnA(X)), scale(c, atan(X)), scale(2 * c, ln(inner)), dv(N(c), mul(N(2), inner))],
          steps: [USUB(R(inner), `2${xi}`), `The integral becomes ${Mh(`${qs(fr(c, 2))}${TS}∫${TS}d${ui}/${ui} = ${qs(fr(c, 2))}${TS}ln${TS}${ui}`)}.`, `${Mh(R(inner))} is always positive, so no absolute value is needed.`],
        };
      }
      if (v === 1) {
        const a = r.ri(2, 9), b = r.ri(1, 9), c = r.ri(1, 9), inner = lin(a, b);
        const g = dv(N(c), inner), ans = scale(fr(c, a), lnA(inner));
        return {
          topic: 'u-substitution (log)', g, ans,
          wrongs: [scale(c, lnA(inner)), scale(c * a, lnA(inner)), dv(N(-c * a), pw(inner, 2)), scale(fr(c, a), lnA(X)), dv(N(c), mono(a, 1))],
          steps: [USUB(R(inner), a), `${Mh(`${INT(`${c}/${ui}`).replace(/<\/?span[^>]*>/g, '')}`)} with ${Mh(`d${xi} = d${ui}/${a}`)} gives ${Mh(`${qs(fr(c, a))}${TS}ln|${ui}|`)}.`],
        };
      }
      const n = r.ri(1, 8), c = r.ri(1, 6);
      const g = dv(scale(c, pwr(ln(X), n)), X), ans = scale(fr(c, n + 1), pw(ln(X), n + 1));
      return {
        topic: 'u-substitution (log)', g, ans, pts: [0.4, 0.8, 1.5, 2.2, 3.1],
        wrongs: [scale(c, pw(ln(X), n + 1)), scale(fr(c, n + 1), dv(pw(ln(X), n + 1), X)), scale(fr(c, n + 1), pwr(ln(X), n)), dv(scale(c * n, pwr(ln(X), n - 1)), xp(2)), scale(fr(c, n), pw(ln(X), n + 1))],
        steps: [USUB(`ln${TS}${xi}`, `1/${xi}`), `The integral becomes ${Mh(`${c === 1 ? '' : c}∫${TS}${ui}${sup(n)}${TS}d${ui} = ${qs(fr(c, n + 1))}${ui}${sup(n + 1)}`)}.`],
      };
    },
    function (r) {
      const isS = r.f() < 0.5, n = r.ri(1, 8), c = r.ri(1, 6);
      const T = isS ? sin : cos, O = isS ? cos : sin;
      const g = prod(N(c), pwr(T(X), n), O(X));
      const ans = scale(fr(isS ? c : -c, n + 1), pw(T(X), n + 1));
      const wrongs = isS
        ? [scale(fr(c, n + 1), pw(cos(X), n + 1)), scale(c, pw(sin(X), n + 1)), scale(fr(-c, n + 1), pw(sin(X), n + 1)), prod(N(c * n), pwr(sin(X), n - 1)), scale(fr(c, n), pw(sin(X), n + 1))]
        : [scale(fr(c, n + 1), pw(cos(X), n + 1)), scale(-c, pw(cos(X), n + 1)), scale(fr(-c, n + 1), pw(sin(X), n + 1)), scale(fr(c, n + 1), pw(sin(X), n + 1)), scale(fr(-c, n), pw(cos(X), n + 1))];
      return {
        topic: 'u-substitution (trig)', g, ans, wrongs,
        steps: [USUB(`${isS ? 'sin' : 'cos'}${TS}${xi}`, `${isS ? '' : MINUS}${isS ? 'cos' : 'sin'}${TS}${xi}`),
          `The integral becomes ${Mh(`${isS ? '' : MINUS}${c === 1 ? '' : c}∫${TS}${ui}${sup(n)}${TS}d${ui} = ${qs(fr(isS ? c : -c, n + 1))}${ui}${sup(n + 1)}`)}.`],
      };
    },
  ];

  const A4 = [
    function (r) { // x e^{ax}
      const a = r.nz(-5, 5), c = r.ri(1, 6), E = ex(mono(a, 1));
      const g = prod(N(c), X, E);
      const T1 = prod(N(fr(c, a)), X, E), T2 = scale(fr(-c, a * a), E), ans = poly(T1, T2);
      return {
        topic: 'Integration by parts', g, ans,
        wrongs: [poly(T1, negate(T2)), prod(N(fr(c, 2 * a)), xp(2), E), poly(T1, scale(fr(-c, a), E)), T1, poly(prod(N(c * a), X, E), scale(-c, E))],
        steps: [`${IBP}. Choose ${Mh(`${ui} = ${R(mono(c, 1))}`)} (it gets simpler) and ${Mh(`d<i>v</i> = ${R(E)}${TS}d${xi}`)}.`,
          `${Mh(`d${ui} = ${c}${TS}d${xi}`)}, ${Mh(`<i>v</i> = ${R(scale(fr(1, a), E))}`)}.`,
          `${Mh(`${ui}<i>v</i> − ∫${TS}<i>v</i>${TS}d${ui}`)} = ${M(T1)} − ${INT(R(scale(fr(c, a), E)))} = ${M(ans)} + <i>C</i>.`],
      };
    },
    function (r) { // x sin(ax), x cos(ax)
      const a = r.ri(1, 6), c = r.ri(1, 6), isS = r.f() < 0.5, ax = mono(a, 1);
      const g = prod(N(c), X, isS ? sin(ax) : cos(ax));
      let ans, wrongs;
      if (isS) {
        const T1 = prod(N(fr(-c, a)), X, cos(ax)), T2 = scale(fr(c, a * a), sin(ax)); ans = poly(T1, T2);
        wrongs = [poly(negate(T1), T2), poly(T1, negate(T2)), prod(N(fr(-c, 2 * a)), xp(2), cos(ax)), poly(T1, scale(fr(c, a), sin(ax))), poly(prod(N(fr(c, a)), X, sin(ax)), scale(fr(c, a * a), cos(ax)))];
      } else {
        const T1 = prod(N(fr(c, a)), X, sin(ax)), T2 = scale(fr(c, a * a), cos(ax)); ans = poly(T1, T2);
        wrongs = [poly(T1, negate(T2)), poly(negate(T1), T2), prod(N(fr(c, 2 * a)), xp(2), sin(ax)), poly(T1, scale(fr(c, a), cos(ax))), poly(prod(N(fr(-c, a)), X, cos(ax)), scale(fr(c, a * a), sin(ax)))];
      }
      return {
        topic: 'Integration by parts', g, ans, wrongs,
        steps: [`${IBP}. Choose ${Mh(`${ui} = ${R(mono(c, 1))}`)}, ${Mh(`d<i>v</i> = ${R(isS ? sin(ax) : cos(ax))}${TS}d${xi}`)}.`,
          `Then ${Mh(`<i>v</i> = ${R(isS ? scale(fr(-1, a), cos(ax)) : scale(fr(1, a), sin(ax)))}`)}.`,
          `The remaining integral ${Mh(`∫${TS}<i>v</i>${TS}d${ui}`)} is a basic trig integral — it brings in a second factor of ${Mh(`1/${a}`)}.`],
      };
    },
    function (r) { // x^n ln x
      const n = r.ri(0, 5), c = r.ri(1, 6), n1 = n + 1;
      const g = prod(N(c), xp(n), ln(X));
      const T1 = prod(N(fr(c, n1)), xp(n1), ln(X)), T2 = mono(fr(-c, n1 * n1), n1), ans = poly(T1, T2);
      return {
        topic: 'Integration by parts', g, ans, pts: [0.4, 0.8, 1.5, 2.2, 3.1],
        wrongs: [poly(T1, negate(T2)), poly(T1, mono(fr(-c, n1), n1)), T1, poly(prod(N(c), xp(n1), ln(X)), mono(-c, n1)), dv(scale(c, xp(n)), X)],
        steps: [`${IBP}. Choose ${Mh(`${ui} = ln${TS}${xi}`)} (its derivative is simpler) and ${Mh(`d<i>v</i> = ${R(scale(c, xp(n)))}${TS}d${xi}`)}.`,
          `${Mh(`d${ui} = d${xi}/${xi}`)}, ${Mh(`<i>v</i> = ${R(mono(fr(c, n1), n1))}`)}.`,
          `${Mh(`∫${TS}<i>v</i>${TS}d${ui}`)} = ${INT(R(mono(fr(c, n1), n)))} = ${M(mono(fr(c, n1 * n1), n1))}; subtract it.`],
      };
    },
    function (r) { // partial fractions
      const a = r.ri(-6, 6), b = r.ri(-6, 6); if (a === b) return null;
      const A = r.nz(-5, 5), B = r.nz(-5, 5);
      const p = A + B, q = -(A * b + B * a);
      const la = linX(a), lb = linX(b);
      const g = dv(poly(mono(p, 1), N(q)), mul(la, lb));
      const ans = poly(scale(A, lnA(la)), scale(B, lnA(lb)));
      const m = Math.max(a, b);
      return {
        topic: 'Partial fractions', g, ans, pts: [m + 0.6, m + 1.3, m + 2.2, m + 3.5],
        wrongs: [poly(scale(B, lnA(la)), scale(A, lnA(lb))), poly(scale(A, lnA(la)), scale(-B, lnA(lb))), poly(scale(-A, lnA(la)), scale(B, lnA(lb))),
          poly(dv(N(-A), pw(la, 2)), dv(N(-B), pw(lb, 2))), scale(p, lnA(mul(la, lb)))],
        steps: [`Split: ${M(g)} = ${Mh(`<i>A</i>/(${R(la)}) + <i>B</i>/(${R(lb)})`)}.`,
          `Cover-up method: at ${Mh(`${xi} = ${a}`)}, <i>A</i> = ${sn(A)}; at ${Mh(`${xi} = ${b}`)}, <i>B</i> = ${sn(B)}.`,
          `${INT(`1/(${xi} − <i>k</i>)`)} = ${Mh(`ln|${xi} − <i>k</i>|`)}, so the answer is ${M(ans)} + <i>C</i>.`],
      };
    },
    function (r) { // trig integrals
      const v = r.ri(0, 5), a = r.ri(1, 5), c = r.ri(1, 6), ax = mono(a, 1), a2x = mono(2 * a, 1);
      const S = sin(ax), C = cos(ax);
      let g, ans, wrongs, steps;
      if (v === 0) {
        g = scale(c, pw(S, 2)); ans = poly(mono(fr(c, 2), 1), scale(fr(-c, 4 * a), sin(a2x)));
        wrongs = [scale(fr(c, 3), pw(S, 3)), poly(mono(fr(c, 2), 1), scale(fr(c, 4 * a), sin(a2x))), poly(mono(fr(c, 2), 1), scale(fr(-c, 2 * a), sin(a2x))), poly(mono(fr(c, 2), 1), scale(fr(-c, 4), sin(a2x))), scale(fr(-c, 3 * a), pw(C, 3))];
        steps = [`Power-reducing identity: ${Mh(`sin${sup(2)}${TS}θ = (1 − cos${TS}2θ)/2`)}.`, `${INT(R(g))} = ${Mh(`${qs(fr(c, 2))}${TS}∫(1 − cos(${R(a2x)}))${TS}d${xi}`)}.`, `${INT(`cos(${R(a2x)})`)} = ${M(scale(fr(1, 2 * a), sin(a2x)))}.`];
      } else if (v === 1) {
        g = scale(c, pw(C, 2)); ans = poly(mono(fr(c, 2), 1), scale(fr(c, 4 * a), sin(a2x)));
        wrongs = [scale(fr(c, 3), pw(C, 3)), poly(mono(fr(c, 2), 1), scale(fr(-c, 4 * a), sin(a2x))), poly(mono(fr(c, 2), 1), scale(fr(c, 2 * a), sin(a2x))), poly(mono(fr(c, 2), 1), scale(fr(c, 4), sin(a2x))), scale(fr(c, 3 * a), pw(S, 3))];
        steps = [`Power-reducing identity: ${Mh(`cos${sup(2)}${TS}θ = (1 + cos${TS}2θ)/2`)}.`, `${INT(R(g))} = ${Mh(`${qs(fr(c, 2))}${TS}∫(1 + cos(${R(a2x)}))${TS}d${xi}`)}.`, `${INT(`cos(${R(a2x)})`)} = ${M(scale(fr(1, 2 * a), sin(a2x)))}.`];
      } else if (v === 2) {
        g = scale(c, pw(S, 3)); ans = poly(scale(fr(-c, a), C), scale(fr(c, 3 * a), pw(C, 3)));
        wrongs = [scale(fr(c, 4), pw(S, 4)), scale(fr(-c, 4 * a), pw(C, 4)), poly(scale(fr(-c, a), C), scale(fr(-c, 3 * a), pw(C, 3))), poly(scale(fr(c, a), C), scale(fr(-c, 3 * a), pw(C, 3))), poly(scale(-c, C), scale(fr(c, 3), pw(C, 3)))];
        steps = [`Peel off one factor: ${Mh(`sin${sup(3)} = (1 − cos${sup(2)})${TS}sin`)}.`, `Substitute ${Mh(`${ui} = ${R(C)}`)}, ${Mh(`d${ui} = ${R(scale(-a, S))}${TS}d${xi}`)}.`, `${Mh(`−(1/${a})∫(1 − ${ui}${sup(2)})${TS}d${ui} = −(1/${a})(${ui} − ${ui}${sup(3)}/3)`)}.`];
      } else if (v === 3) {
        g = scale(c, pw(C, 3)); ans = poly(scale(fr(c, a), S), scale(fr(-c, 3 * a), pw(S, 3)));
        wrongs = [scale(fr(c, 4), pw(C, 4)), scale(fr(c, 4 * a), pw(S, 4)), poly(scale(fr(c, a), S), scale(fr(c, 3 * a), pw(S, 3))), poly(scale(fr(-c, a), S), scale(fr(c, 3 * a), pw(S, 3))), poly(scale(c, S), scale(fr(-c, 3), pw(S, 3)))];
        steps = [`Peel off one factor: ${Mh(`cos${sup(3)} = (1 − sin${sup(2)})${TS}cos`)}.`, `Substitute ${Mh(`${ui} = ${R(S)}`)}, ${Mh(`d${ui} = ${R(scale(a, C))}${TS}d${xi}`)}.`, `${Mh(`(1/${a})∫(1 − ${ui}${sup(2)})${TS}d${ui} = (1/${a})(${ui} − ${ui}${sup(3)}/3)`)}.`];
      } else if (v === 4) {
        g = scale(c, pw(tan(ax), 2)); ans = poly(scale(fr(c, a), tan(ax)), mono(-c, 1));
        wrongs = [scale(fr(c, 3), pw(tan(ax), 3)), poly(scale(fr(c, a), tan(ax)), mono(c, 1)), scale(fr(c, a), tan(ax)), poly(scale(c, tan(ax)), mono(-c, 1)), scale(fr(c, a), pw(sec(ax), 2))];
        steps = [`Identity: ${Mh(`tan${sup(2)}${TS}θ = sec${sup(2)}${TS}θ − 1`)}.`, `${INT(`sec${sup(2)}(${R(ax)})`)} = ${M(scale(fr(1, a), tan(ax)))}, and ${INT('1')} = ${Mh(xi)}.`];
      } else {
        g = prod(N(c), S, C); ans = scale(fr(c, 2 * a), pw(S, 2));
        wrongs = [scale(fr(c, a), pw(S, 2)), scale(fr(c, 2), pw(S, 2)), scale(fr(c, 4 * a), cos(a2x)), prod(N(fr(c, 2 * a)), pw(S, 2), C), scale(fr(c, 2 * a), pw(C, 2))];
        steps = [`Substitute ${Mh(`${ui} = ${R(S)}`)}, ${Mh(`d${ui} = ${R(scale(a, C))}${TS}d${xi}`)}.`, `${Mh(`(${c}/${a})∫${TS}${ui}${TS}d${ui} = (${c}/${a})·${ui}${sup(2)}/2`)}.`];
      }
      return { topic: 'Trig integrals', g, ans, wrongs, steps, pts: TRIG4 };
    },
    function (r) { // c/(x²+a²)
      const a = r.ri(1, 9), c = r.ri(1, 9);
      const arg = a === 1 ? X : dv(X, N(a));
      const g = dv(N(c), poly(xp(2), N(a * a))), ans = scale(fr(c, a), atan(arg));
      return {
        topic: 'Inverse-trig integrals', g, ans,
        wrongs: [scale(c, atan(arg)), scale(fr(c, a * a), atan(arg)), scale(fr(c, a), atan(mono(a, 1))), scale(fr(c, 2 * a), ln(poly(xp(2), N(a * a)))), scale(fr(c, a), lnA(poly(xp(2), N(a * a))))],
        steps: [`Formula: ${INT(fracH(1, `${xi}${sup(2)} + <i>a</i>${sup(2)}`))} = ${Mh(`(1/<i>a</i>)${TS}arctan(${xi}/<i>a</i>) + <i>C</i>`)}.`, `Here <i>a</i> = ${a}${a === 1 ? '' : ` (since ${a * a} = ${a}${sup(2)})`}; multiply by ${c}.`],
      };
    },
  ];

  /* =====================================================================
   *  Assembly + self-check
   * ===================================================================== */
  const close = (a, b) => Math.abs(a - b) <= 1e-6 * (1 + Math.abs(a) + Math.abs(b));
  const differs = (s, t) => s.some((v, i) => Math.abs(v - t[i]) > 1e-4 * (1 + Math.abs(v) + Math.abs(t[i])));

  function sigOf(kind, node, pts) {
    if (kind === 'anti') return pts.map(x => nd(t => ev(node, { x: t }), x));
    return pts.map(p => ev(node, typeof p === 'number' ? { x: p } : p));
  }
  function targetOf(kind, spec, pts) {
    if (kind === 'implicit') return pts.map(p => -nd(t => ev(spec.G, { x: t, y: p.y }), p.x) / nd(t => ev(spec.G, { x: p.x, y: t }), p.y));
    if (kind === 'deriv') return pts.map(x => nd(t => ev(spec.f, { x: t }), x));
    return pts.map(x => ev(spec.g, { x }));
  }

  function finalize(mode, spec) {
    const kind = spec.G ? 'implicit' : mode;
    const pts = spec.pts || (spec.G ? IMP_PTS : DEF_PTS);
    const tgt = targetOf(kind, spec, pts);
    if (!tgt.every(Number.isFinite)) throw new Error(`Non-finite target (${spec.topic})`);
    const cs = sigOf(kind, spec.ans, pts);
    if (!cs.every(Number.isFinite) || !cs.every((v, i) => close(v, tgt[i]))) {
      throw new Error(`Answer key failed self-check (${spec.topic}): ${R(spec.ans)}`);
    }
    const ansH = R(spec.ans), seen = new Set([ansH]), sigs = [tgt], chosen = [];
    const fallbacks = [scale(2, spec.ans), negate(spec.ans), scale(fr(1, 2), spec.ans), poly(spec.ans, X), poly(spec.ans, xp(2)), scale(3, spec.ans)];
    for (const w of spec.wrongs.concat(fallbacks)) {
      if (chosen.length === 4) break;
      if (!w || isZero(w)) continue;
      const h = R(w); if (seen.has(h)) continue;
      const s = sigOf(kind, w, pts);
      if (!s.every(Number.isFinite)) continue;
      if (!sigs.every(t => differs(s, t))) continue;
      seen.add(h); sigs.push(s); chosen.push(w);
    }
    if (chosen.length < 4) throw new Error(`Not enough distractors (${spec.topic})`);

    const C = mode === 'anti' ? ' + <i>C</i>' : '';
    const show = n => `<span class="m">${R(n)}${C}</span>`;
    let prompt, expr;
    if (kind === 'implicit') { prompt = 'Find <i>dy</i>/<i>dx</i> by implicit differentiation'; expr = spec.eq; }
    else if (mode === 'deriv') { prompt = 'Find the derivative <i>f</i>′(<i>x</i>)'; expr = `<i>f</i>(<i>x</i>) = ${R(spec.f)}`; }
    else { prompt = 'Find the antiderivative'; expr = `<span class="int">∫</span>${spec.g.t === 'add' ? `(${R(spec.g)})` : R(spec.g)}${TS}d<i>x</i>`; }

    return {
      topic: spec.topic, prompt, expr,
      answer: show(spec.ans), wrongs: chosen.map(show),
      steps: spec.steps.concat([`<b>Answer:</b> ${show(spec.ans)}`]),
      check: { kind, f: spec.f, g: spec.g, G: spec.G, ans: spec.ans, wrongs: chosen, pts },
    };
  }

  const PER_LEVEL = 200; // questions per level (the first 100 are the original set)
  // `earlier` holds prompt|expr of questions already used by lower levels of the same mode,
  // so a question never appears in two levels.
  function buildLevel(mode, level, templates, seed, earlier) {
    const r = makeRng(seed), out = [], keys = new Set(), dead = new Set();
    let i = 0;
    while (out.length < PER_LEVEL) {
      if (dead.size === templates.length) throw new Error(`Ran out of unique questions for ${mode} L${level}`);
      const ti = i++ % templates.length;
      if (dead.has(ti)) continue;
      let ok = false;
      for (let t = 0; t < 60 && !ok; t++) {
        const spec = templates[ti](r);
        if (!spec) continue;
        const p = finalize(mode, spec);
        const key = spec.key ? ti + ':' + spec.key : p.expr;
        if (keys.has(key) || keys.has(p.expr) || earlier.has(p.prompt + '|' + p.expr)) continue;
        keys.add(key); keys.add(p.expr);
        out.push(p); ok = true;
      }
      if (!ok) dead.add(ti);
    }
    return out.map((p, j) => Object.assign({ id: `${mode === 'deriv' ? 'D' : 'A'}${level}-${String(j + 1).padStart(3, '0')}`, mode, level }, p));
  }

  function makeRng(seed) {
    let s = seed >>> 0;
    const f = () => {
      s = (s + 0x6D2B79F5) >>> 0;
      let t = s;
      t = Math.imul(t ^ (t >>> 15), t | 1);
      t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
    const ri = (a, b) => a + Math.floor(f() * (b - a + 1));
    return {
      f, ri,
      pick: arr => arr[Math.floor(f() * arr.length)],
      nz: (a, b) => { let v; do { v = ri(a, b); } while (v === 0); return v; },
      sample: (arr, k) => {
        const c = arr.slice();
        for (let i = c.length - 1; i > 0; i--) { const j = Math.floor(f() * (i + 1)); const t = c[i]; c[i] = c[j]; c[j] = t; }
        return c.slice(0, k);
      },
    };
  }

  const LEVELS = {
    deriv: [
      { level: 1, name: 'Power Rule', topics: 'Power rule, constants, sums, roots' },
      { level: 2, name: 'Product & Quotient', topics: 'Product & quotient rules, trig, eˣ, ln x' },
      { level: 3, name: 'Chain Rule', topics: 'Composite functions: powers, trig, eᵘ, ln u, √u' },
      { level: 4, name: 'Advanced', topics: 'Inverse trig, logarithmic & implicit differentiation' },
    ],
    anti: [
      { level: 1, name: 'Power Rule', topics: 'Power rule, constants, sums, roots' },
      { level: 2, name: 'Basic Functions', topics: 'Trig, eˣ, 1/x and identities' },
      { level: 3, name: 'u-Substitution', topics: 'Inner functions, logs, trig powers' },
      { level: 4, name: 'Advanced', topics: 'By parts, partial fractions, trig integrals' },
    ],
  };

  const TEMPLATES = { deriv: [D1, D2, D3, D4], anti: [A1, A2, A3, A4] };
  const problems = { deriv: {}, anti: {} };
  ['deriv', 'anti'].forEach((mode, mi) => {
    const earlier = new Set();
    TEMPLATES[mode].forEach((tpls, li) => {
      const list = buildLevel(mode, li + 1, tpls, 20250 + mi * 1000 + (li + 1) * 7919, earlier);
      list.forEach(p => earlier.add(p.prompt + '|' + p.expr));
      problems[mode][li + 1] = list;
    });
  });

  const BANK = { problems, LEVELS, _api: { ev, R } };
  if (typeof module !== 'undefined' && module.exports) module.exports = BANK;
  else root.QuarryBank = BANK;
})(typeof window !== 'undefined' ? window : this);
