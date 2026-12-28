/* tables.js - the calculations behind the /Data menu. */
(function (g) {
  'use strict';
  const E = g.Engine, { LotusError, isErr, shiftAst, inRange } = E;
  const n = (v, f) => ({ k: 'n', v, f: f || 0xff }), l = s => ({ k: 'l', p: "'", s, f: 0xff });
  const numAt = (s, c, r) => { const v = s.read(c, r); return typeof v === 'number' ? v : 0; };
  const grid = (s, R) => { const m = []; for (let r = R.r0; r <= R.r1; r++) { const row = []; for (let c = R.c0; c <= R.c1; c++) row.push(numAt(s, c, r)); m.push(row); } return m; };

  // Ascending order: blanks, labels, then values [spec]. Formulas move as if copied.
  function sort(s, R, keys) {
    const rank = v => v === null ? 0 : typeof v === 'string' ? 1 : 2, rows = [];
    for (const k of keys) if (k.c0 < R.c0 || k.c0 > R.c1) throw new LotusError('Key column outside of Sort range');
    for (let r = R.r0; r <= R.r1; r++) rows.push({ r, v: keys.map(k => { const v = s.read(k.c0, r); return isErr(v) ? 0 : v; }), cells: [] });
    for (const row of rows) for (let c = R.c0; c <= R.c1; c++) row.cells.push(s.get(c, row.r));
    rows.sort((a, b) => {
      for (let i = 0; i < keys.length; i++) {
        let x = a.v[i], y = b.v[i], d = rank(x) - rank(y);
        if (!d && x !== null) { if (typeof x === 'string') { x = x.toUpperCase(); y = y.toUpperCase(); } d = x < y ? -1 : x > y ? 1 : 0; }
        if (d) return keys[i].dir === 'A' ? d : -d;
      }
      return a.r - b.r;
    });
    rows.forEach((row, i) => row.cells.forEach((x, j) => { const r = R.r0 + i; s.put(R.c0 + j, r, x && x.k === 'f' ? { ...x, ast: shiftAst(x.ast, 0, r - row.r) } : x); }));
  }

  // /Data Table 1 and 2: try each input value, recalculate, note the result.
  function fill(s, { kind, R, in1, in2 }) {
    const keep1 = s.get(in1.c0, in1.r0), keep2 = in2 && s.get(in2.c0, in2.r0), out = [];
    const calc = (cell, v) => s.put(cell.c0, cell.r0, v === null ? null : typeof v === 'number' ? n(v) : l(String(v)));
    try {
      for (let r = R.r0 + 1; r <= R.r1; r++) {
        calc(in1, s.read(R.c0, r));
        if (kind === 1) { s.recalc(); for (let c = R.c0 + 1; c <= R.c1; c++) out.push([c, r, s.read(c, R.r0)]); }
        else for (let c = R.c0 + 1; c <= R.c1; c++) { calc(in2, s.read(c, R.r0)); s.recalc(); out.push([c, r, s.read(R.c0, R.r0)]); }
      }
    } finally { s.put(in1.c0, in1.r0, keep1); if (in2) s.put(in2.c0, in2.r0, keep2); s.recalc(); }
    for (const [c, r, v] of out) { const f = s.fmt(c, r); s.put(c, r, typeof v === 'number' ? n(v, f) : typeof v === 'string' ? { ...l(v), f } : isErr(v) ? { k: 'f', ast: { t: 'fn', name: v.n, args: [] }, v, f } : null); }
  }

  function distribution(s, V, B) {
    const bins = [], count = [];
    for (let r = B.r0; r <= B.r1; r++) bins.push(numAt(s, B.c0, r));
    for (let i = 0; i <= bins.length; i++) count.push(0);
    s.eachIn(V, (c, r) => { const v = s.read(c, r); if (typeof v !== 'number') return; const i = bins.findIndex(b => v <= b); count[i < 0 ? bins.length : i]++; });
    count.forEach((k, i) => s.put(B.c0 + 1, B.r0 + i, n(k)));
  }

  function invert(m) {
    const k = m.length; if (k !== m[0].length) throw new LotusError('Not a square matrix');
    const a = m.map((row, i) => [...row, ...row.map((x, j) => i === j ? 1 : 0)]);
    for (let i = 0; i < k; i++) {
      let p = i; for (let r = i + 1; r < k; r++) if (Math.abs(a[r][i]) > Math.abs(a[p][i])) p = r;
      if (Math.abs(a[p][i]) < 1e-12) throw new LotusError('Cannot invert matrix');
      [a[i], a[p]] = [a[p], a[i]]; const d = a[i][i]; a[i] = a[i].map(x => x / d);
      for (let r = 0; r < k; r++) if (r !== i) { const f = a[r][i]; a[r] = a[r].map((x, j) => x - f * a[i][j]); }
    }
    return a.map(row => row.slice(k));
  }
  function multiply(a, b) { if (a[0].length !== b.length) throw new LotusError('Matrices incompatible for multiplication'); return a.map(row => b[0].map((_, j) => row.reduce((t, x, i) => t + x * b[i][j], 0))); }
  const place = (s, m, O) => m.forEach((row, i) => row.forEach((v, j) => s.put(O.c0 + j, O.r0 + i, n(v))));

  function regression(s, { x, y, out, zero }) {
    if (!x) throw new LotusError('Invalid X range'); if (!y || y.c0 !== y.c1 || y.r1 - y.r0 !== x.r1 - x.r0) throw new LotusError('Invalid Y range'); if (!out) throw new LotusError('Invalid output range');
    const X = grid(s, x).map(r => zero ? r : [1, ...r]), Y = grid(s, y), T = X[0].map((_, j) => X.map(r => r[j]));
    const obs = Y.length, df = obs - X[0].length; if (df < 1) throw new LotusError('Too few observations for number of variables');
    const inv = invert(multiply(T, X)), B = multiply(inv, multiply(T, Y)).map(r => r[0]);
    const mean = zero ? 0 : Y.reduce((t, r) => t + r[0], 0) / obs; let sse = 0, sst = 0;
    X.forEach((r, i) => { const fit = r.reduce((t, v, j) => t + v * B[j], 0); sse += (Y[i][0] - fit) ** 2; sst += (Y[i][0] - mean) ** 2; });
    const se = Math.sqrt(sse / df), k0 = zero ? 0 : 1, { c0, r0 } = out;
    s.put(c0 + 1, r0, l('Regression Output:'));
    [['Constant', zero ? 0 : B[0]], ['Std Err of Y Est', se], ['R Squared', 1 - sse / sst], ['No. of Observations', obs], ['Degrees of Freedom', df]].forEach(([t, v], i) => { s.put(c0, r0 + 1 + i, l(t)); s.put(c0 + 3, r0 + 1 + i, n(v)); });
    s.put(c0, r0 + 7, l('X Coefficient(s)')); s.put(c0, r0 + 8, l('Std Err of Coef.'));
    B.slice(k0).forEach((b, i) => { s.put(c0 + 2 + i, r0 + 7, n(b)); s.put(c0 + 2 + i, r0 + 8, n(se * Math.sqrt(inv[i + k0][i + k0]))); });
  }

  // /Data Query Extract and Unique
  function extract(s, { input, criteria, output }, unique) {
    if (!output) throw new LotusError('Invalid output range');
    const rows = E.matchRecords(s, input, criteria), name = (c, r) => { const v = s.read(c, r); return typeof v === 'string' ? v.trim().toUpperCase() : null; };
    const from = []; for (let c = output.c0; c <= output.c1; c++) { const h = name(c, output.r0); let hit = -1; for (let i = input.c0; h && i <= input.c1; i++) if (name(i, input.r0) === h) { hit = i; break; } from.push(hit); }
    const open = output.r0 === output.r1, room = open ? E.MAXR - output.r0 - 1 : output.r1 - output.r0, seen = new Set(), recs = [];
    for (const r of rows) { const rec = from.map(c => c < 0 ? null : s.get(c, r)), id = JSON.stringify(from.map(c => c < 0 ? null : s.read(c, r))); if (unique && seen.has(id)) continue; seen.add(id); recs.push(rec); }
    if (recs.length > room) throw new LotusError('Too many records for Output range');
    const last = open ? Math.max(s.extent().r, output.r0 + recs.length) : output.r1;
    s.erase({ c0: output.c0, r0: output.r0 + 1, c1: output.c1, r1: last });
    recs.forEach((rec, i) => rec.forEach((x, j) => s.put(output.c0 + j, output.r0 + 1 + i, x && x.k === 'f' ? s.frozen(x) : x)));
    return recs.length;
  }
  function deleteRecords(s, { input, criteria }) {
    const gone = new Set(E.matchRecords(s, input, criteria)); let to = input.r0 + 1;
    for (let r = input.r0 + 1; r <= input.r1; r++) { if (gone.has(r)) continue; if (to !== r) for (let c = input.c0; c <= input.c1; c++) { const x = s.get(c, r); s.put(c, to, x && x.k === 'f' ? { ...x, ast: shiftAst(x.ast, 0, to - r) } : x); } to++; }
    for (let r = to; r <= input.r1; r++) for (let c = input.c0; c <= input.c1; c++) s.put(c, r, null);
    s.set1.input = { ...input, r1: Math.max(input.r0, to - 1) }; return gone.size;
  }
  g.Tables = { sort, fill, distribution, invert, multiply, grid, place, regression, extract, deleteRecords, inRange };
})(window);
