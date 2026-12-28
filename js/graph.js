/* graph.js - /Graph View, drawn at 640x400 in the VGA palette.
 *
 * Bars, axes, scale and legend follow STACK.PIC, a graph saved by Lotus itself
 * (in tutor.zip). Which colour goes with which data range, and the look of the
 * other graph types, are guesses.
 */
(function (g) {
  'use strict';
  const PALETTE = ['#ff5555', '#55ff55', '#5555ff', '#ffff55', '#ff55ff', '#55ffff'], MONO = ['#ffffff', '#aaaaaa', '#555555', '#dddddd', '#888888', '#bbbbbb'], INK = '#ffffff';
  const blank = g.Engine.blankGraph;
  const cells = (s, R) => { const a = []; if (R) for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) a.push(s.read(c, r)); return a; };
  const nums = (s, R) => cells(s, R).map(v => typeof v === 'number' ? v : v === null || typeof v === 'object' ? null : 0);
  const caption = (s, t) => { if (!t) return ''; if (t[0] !== '\\') return t; const R = s.resolve(t.slice(1)); const v = R && s.read(R.c0, R.r0); return v == null || typeof v === 'object' ? '' : String(v); };   // \A1 = use that cell's text
  const short = v => String(+v.toPrecision(6));
  // STACK.PIC: a largest value of 1.47 million gives 0 to 1.6 in steps of 0.1
  function ticks(lo, hi) {
    if (lo === hi) { lo = Math.min(0, lo); hi = hi > 0 ? hi : lo + 1; }
    const span = hi - lo, mag = 10 ** Math.floor(Math.log10(span)) / 10, step = [1, 2, 5, 10].find(m => span / (m * mag) <= 16) * mag, out = [];
    const last = Math.ceil(+(hi / step).toPrecision(12)) + (hi > 0 ? 1 : 0); for (let i = Math.floor(+(lo / step).toPrecision(12)); i <= last; i++) out.push(+(i * step).toPrecision(12));
    return out;
  }
  const scaleOf = t => { const m = Math.max(...t.map(Math.abs)), p = m >= 1e3 ? Math.floor(Math.log10(m) / 3 + 1e-9) * 3 : 0; return { div: 10 ** p, text: p === 0 ? '' : p === 3 ? '(Thousands)' : p === 6 ? '(Millions)' : '(Times 10^' + p + ')' }; };

  function draw(canvas, G, s) {
    const x = canvas.getContext('2d'), W = 640, H = 400, pal = G.color ? PALETTE : MONO;
    const text = (t, px, py, align) => { x.fillStyle = INK; x.textAlign = align || 'left'; x.fillText(t, Math.round(px), Math.round(py)); };
    const line = (a, b, c, d, col) => { x.strokeStyle = col || INK; x.beginPath(); x.moveTo(Math.round(a) + 0.5, Math.round(b) + 0.5); x.lineTo(Math.round(c) + 0.5, Math.round(d) + 0.5); x.stroke(); };
    x.fillStyle = '#000'; x.fillRect(0, 0, W, H); x.font = "16px 'IBM VGA', monospace"; x.textBaseline = 'top'; x.lineWidth = 1;
    const sets = 'ABCDEF'.split('').map((k, i) => ({ k, i, v: nums(s, G[k]), col: pal[i] })).filter(d => d.v.length);
    if (!sets.length) return text('No data ranges have been set.', W / 2, H / 2 - 8, 'center');
    const big = caption(s, G.titles.first); if (big.length * 16 <= W) { x.save(); x.scale(2, 2); text(big, W / 4, 0, 'center'); x.restore(); } else text(big, W / 2, 8, 'center');
    text(caption(s, G.titles.second), W / 2, 32, 'center');
    const labels = cells(s, G.X).map(v => v === null || typeof v === 'object' ? '' : typeof v === 'number' ? short(v) : v);

    if (G.type === 'pie') {
      const v = sets[0].v.map(n => Math.abs(n || 0)), sum = v.reduce((a, b) => a + b, 0) || 1; let a = -Math.PI / 2;
      v.forEach((n, i) => {
        const b = a + n / sum * 2 * Math.PI, mid = (a + b) / 2; x.fillStyle = pal[i % 6]; x.beginPath(); x.moveTo(320, 220); x.arc(320, 220, 120, a, b); x.fill(); x.strokeStyle = '#000'; x.stroke();
        if (n) text((labels[i] ? labels[i] + ' ' : '') + '(' + (n / sum * 100).toFixed(1) + '%)', 320 + Math.cos(mid) * 132, 212 + Math.sin(mid) * 136, Math.cos(mid) < 0 ? 'right' : 'left'); a = b;
      });
      return;
    }
    const count = Math.max(...sets.map(d => d.v.length)), bars = ['bar', 'stack', 'mixed'].includes(G.type), xy = G.type === 'xy';
    let vals = sets.flatMap(d => d.v.filter(n => n !== null));
    if (G.type === 'stack') vals = Array.from({ length: count }, (_, i) => sets.reduce((t, d) => t + Math.max(0, d.v[i] || 0), 0)).concat(0);
    let lo = Math.min(...vals), hi = Math.max(...vals); if (bars) { lo = Math.min(0, lo); hi = Math.max(0, hi); }
    if (!G.y.auto) { lo = G.y.lo; hi = G.y.hi; }
    const ty = ticks(lo, hi); lo = ty[0]; hi = ty[ty.length - 1];
    const three = G.three && bars, DX = three ? 18 : 0, DY = three ? 16 : 0, legends = sets.filter(d => G.legend[d.k]), L = 88, R = W - 40 - DX, T = 54 + DY, B = H - (G.titles.x ? 56 : 38) - (legends.length ? 22 : 0), Y = v => B - (v - lo) / (hi - lo) * (B - T);
    const unit = scaleOf(ty);
    if (three) { x.strokeStyle = INK; x.strokeRect(L + DX + 0.5, T - DY + 0.5, R - L, B - T); line(L, B, R, B); line(R, B, R + DX, B - DY); line(L, T, L, B); }
    for (const v of ty) {
      if (G.grid.includes('h')) line(L + DX, Y(v) - DY, R + DX, Y(v) - DY, '#555555');
      if (three) { line(L, Y(v), L + DX, Y(v) - DY); line(L + DX, Y(v) - DY, L + DX + 6, Y(v) - DY); } else line(L, Y(v), L + 6, Y(v));
      text(short(v / unit.div), L - 8, Y(v) - 8, 'right');
    }
    let X;
    if (xy) {
      const xs = nums(s, G.X); let a = Math.min(...xs), b = Math.max(...xs); if (!G.x.auto) { a = G.x.lo; b = G.x.hi; } const tx = ticks(a, b); a = tx[0]; b = tx[tx.length - 1];
      X = i => L + ((xs[i] || 0) - a) / (b - a) * (R - L); for (const v of tx) { const p = L + (v - a) / (b - a) * (R - L); if (G.grid.includes('v')) line(p, T, p, B, '#555555'); line(p, B, p, B + 4); text(short(v), p, B + 8, 'center'); }
    } else {
      const w = (R - L) / count; X = i => L + w * (i + 0.5); let edge = -1e9;
      for (let i = 0; i < count; i += G.skip) { if (G.grid.includes('v')) line(X(i), T, X(i), B, '#555555'); line(X(i), B, X(i), B + 4); const t = labels[i] || ''; if (!t) continue; const cut = t.slice(0, Math.max(3, Math.floor(w * G.skip / 8) - 1)); if (X(i) - cut.length * 4 > edge) { text(cut, X(i), B + 8, 'center'); edge = X(i) + cut.length * 4 + 4; } }
    }
    x.save(); x.beginPath(); x.rect(L, T - DY - 1, R - L + DX + 2, B - T + DY + 3); x.clip();
    // a bar from value a up to b: front, then its side and top if 3-D, outlined in white
    const bar = (px, w, a, b, col, top) => {
      const y0 = Math.round(Y(a)), y1 = Math.round(Y(b)), l = Math.round(px), q = Math.round(px + w), face = pts => { x.beginPath(); pts.forEach(([u, v], i) => i ? x.lineTo(u + 0.5, v + 0.5) : x.moveTo(u + 0.5, v + 0.5)); x.closePath(); x.fillStyle = col; x.fill(); x.strokeStyle = INK; x.stroke(); };
      if (three) { face([[q, y0], [q, y1], [q + DX, y1 - DY], [q + DX, y0 - DY]]); if (top) face([[l, y1], [q, y1], [q + DX, y1 - DY], [l + DX, y1 - DY]]); } face([[l, y0], [q, y0], [q, y1], [l, y1]]);
    };
    const slot = (R - L) / count, barSets = G.type === 'mixed' ? sets.filter(d => d.i < 3) : bars ? sets : [];
    if (G.type === 'stack') for (let i = 0; i < count; i++) { let base = 0; const h = sets.map(d => Math.max(0, d.v[i] || 0)), last = h.reduce((t, v, j) => v ? j : t, -1); sets.forEach((d, j) => { if (h[j]) bar(X(i) - slot * 0.3, slot * 0.6, base, base + h[j], d.col, j === last); base += h[j]; }); }
    else for (let i = 0; i < count; i++) barSets.forEach((d, j) => { const v = d.v[i], w = slot * 0.75 / barSets.length; if (v !== null && v !== undefined && v !== 0) bar(X(i) - slot * 0.375 + j * w, w, Math.min(0, v), Math.max(0, v), d.col, true); });
    if (G.type === 'hlco') { const [h, l, c, o] = 'ABCD'.split('').map(k => nums(s, G[k])); h.forEach((v, i) => { if (v === null || l[i] == null) return; line(X(i), Y(v), X(i), Y(l[i]), pal[0]); if (c[i] != null) line(X(i), Y(c[i]), X(i) + 6, Y(c[i]), pal[0]); if (o[i] != null) line(X(i) - 6, Y(o[i]), X(i), Y(o[i]), pal[0]); }); }
    else if (G.type !== 'bar' && G.type !== 'stack') for (const d of sets) {
      if (G.type === 'mixed' && d.i < 3) continue; const how = G.lines[d.k] === undefined ? 'LS' : G.lines[d.k]; let last = null;
      d.v.forEach((v, i) => { if (v === null) { last = null; return; } const p = [X(i), Y(v)]; if (last && how.includes('L')) line(last[0], last[1], p[0], p[1], d.col); if (how.includes('S')) { x.fillStyle = d.col; x.fillRect(Math.round(p[0]) - 3, Math.round(p[1]) - 3, 7, 7); } last = p; });
    }
    x.restore(); x.strokeStyle = INK; if (!three) x.strokeRect(L + 0.5, T + 0.5, R - L, B - T); if (lo < 0 && hi > 0) line(L, Y(0), R, Y(0));
    if (G.titles.x) text(caption(s, G.titles.x), (L + R) / 2, B + 26, 'center');
    const side = (t, px) => { if (!t) return; x.save(); x.translate(px, (T + B) / 2); x.rotate(-Math.PI / 2); text(t, 0, 0, 'center'); x.restore(); };
    side(caption(s, G.titles.y), 0); side(unit.text, 16);
    // legend: outlined swatches with the text in the same colour, centred
    const names = legends.map(d => caption(s, G.legend[d.k])), wide = names.reduce((t, n) => t + 34 + n.length * 8, 0) + 18 * (names.length - 1); let px = Math.max(4, Math.round((W - wide) / 2));
    legends.forEach((d, i) => { x.fillStyle = d.col; x.fillRect(px, H - 19, 21, 11); x.strokeStyle = INK; x.strokeRect(px + 0.5, H - 18.5, 21, 11); x.textAlign = 'left'; x.fillText(names[i], px + 34, H - 21); px += 52 + names[i].length * 8; });
  }
  g.Graphs = { blank, draw };
})(window);
