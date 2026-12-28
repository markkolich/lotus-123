/* wk1.js - read and write Lotus 1-2-3 Release 2.x .WK1 files.
 *
 * A file is a stream of records: u16 opcode, u16 length, body; little-endian.
 * write() rebuilds every record we understand from the sheet and passes the
 * rest through unchanged. Loading and saving one of the original worksheets
 * without editing it must therefore give back the same bytes; the harness
 * checks that, which exercises the encoder and not just the pass-through.
 */
(function (g) {
  'use strict';
  const E = g.Engine;
  const OP = { BOF: 0, EOF: 1, CALCMODE: 2, CALCORDER: 3, RANGE: 6, WINDOW1: 7, COLW1: 8, BLANK: 12, INTEGER: 13, NUMBER: 14, LABEL: 15, FORMULA: 16, FRANGE: 0x1c, PRANGE: 0x1a, SRANGE: 0x1b, KRANGE1: 0x1d, QRANGE: 0x19, FOOTER: 0x25, HEADER: 0x26, SETUP: 0x27, MARGINS: 0x28, BORDERS: 0x2a, GRAPH: 0x2d, NGRAPH: 0x2e, UNFORMATTED: 0x30, KRANGE2: 0x23, PROTEC: 0x24, LABELFMT: 0x29, CALCCOUNT: 0x2f, STRING: 0x33, NNAME: 0x47, HIDCOL: 0x64, COLROWS: 0x96 };
  const isCell = op => (op >= OP.BLANK && op <= OP.FORMULA) || op === OP.STRING;
  const ORDERS = { 0: 'Natural', 1: 'Columnwise', 0xff: 'Rowwise' };
  const latin = b => { let s = ''; for (const x of b) { if (!x) break; s += String.fromCharCode(x); } return s; };
  const bytes = s => [...s].map(ch => { const n = ch.charCodeAt(0); return n < 256 ? n : 63; });
  const w16 = v => [v & 255, (v >> 8) & 255];
  const f64 = v => [...new Uint8Array(new Float64Array([v]).buffer)];

  // Lotus stores an ERR result as +infinity [file: 123GO7.WK1]. NA as -infinity is a guess.
  const special = v => v === Infinity ? E.ERR : v === -Infinity ? E.NA : Number.isFinite(v) ? v : E.ERR;
  const short = v => Number.isInteger(v) && Math.abs(v) <= 32767 && !Object.is(v, -0);

  // Graph settings, 443 bytes [spec for the first 437; TUTOR8 and TUTOR9 confirm
  // the ranges, types 4 and 5, colour, titles and legends, and TUTOR8 the 3-D
  // flag]. Codes for HLCO and Mixed are not known, so they are saved as Line and Bar.
  const GTYPE = { 0: 'xy', 1: 'bar', 2: 'pie', 4: 'line', 5: 'stack' }, GCODE = { xy: 0, bar: 1, pie: 2, line: 4, stack: 5, hlco: 4, mixed: 1 }, GRID = ['', 'h', 'v', 'hv'], LINES = ['', 'L', 'S', 'LS'], SETS = 'ABCDEF', GTITLES = ['first', 'second', 'x', 'y'];
  function readGraph(b) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), u = i => dv.getUint16(i, true), rng = i => u(i) === 0xffff ? null : { c0: u(i), r0: u(i + 2), c1: u(i + 4), r1: u(i + 6) }, G = E.blankGraph();
    if (b.length < 437) return G;
    G.type = GTYPE[b[104]] || 'line'; G.X = rng(0); [...SETS].forEach((k, i) => { G[k] = rng(8 + 8 * i); const l = latin(b.slice(313 + 20 * i, 333 + 20 * i)), f = LINES[b[107 + i] & 3]; if (l) G.legend[k] = l; if (f !== 'LS') G.lines[k] = f; });
    G.grid = GRID[b[105] & 3]; G.color = b[106] !== 0; G.x = { auto: !b[119], lo: dv.getFloat64(120, true), hi: dv.getFloat64(128, true) }; G.y = { auto: !b[136], lo: dv.getFloat64(137, true), hi: dv.getFloat64(145, true) };
    GTITLES.forEach((k, i) => { const t = latin(b.slice(153 + 40 * i, 193 + 40 * i)); if (t) G.titles[k] = t; }); G.skip = u(435) || 1; G.three = b[440] === 4;
    G.other = { labels: [...b.slice(56, 104)], align: [...b.slice(113, 119)], fmt: [b[433], b[434]], tail: [...b.slice(437)] };   // kept, not used
    return G;
  }
  function writeGraph(G) {
    const b = new Uint8Array(443), dv = new DataView(b.buffer), o = G.other || { labels: [0, 0, 0, 0, 0, 0].flatMap(() => [255, 255, 0, 0, 255, 255, 0, 0]), align: [0, 0, 0, 0, 0, 0], fmt: [0x71, 0x71], tail: [0, 0, 0, 0, 0, 0] };
    b.set(rng8(G.X), 0); b.set(o.labels, 56); b.set(o.align, 113); b.set(o.fmt, 433); b.set(o.tail.slice(0, 6), 437);
    [...SETS].forEach((k, i) => { b.set(rng8(G[k]), 8 + 8 * i); b[107 + i] = LINES.indexOf(G.lines[k] === undefined ? 'LS' : G.lines[k]); b.set(bytes(G.legend[k] || '').slice(0, 19), 313 + 20 * i); });
    b[104] = GCODE[G.type]; b[105] = GRID.indexOf(G.grid); b[106] = G.color ? 255 : 0; b[119] = G.x.auto ? 0 : 255; dv.setFloat64(120, G.x.lo, true); dv.setFloat64(128, G.x.hi, true); b[136] = G.y.auto ? 0 : 255; dv.setFloat64(137, G.y.lo, true); dv.setFloat64(145, G.y.hi, true);
    GTITLES.forEach((k, i) => b.set(bytes(G.titles[k] || '').slice(0, 39), 153 + 40 * i)); dv.setUint16(435, G.skip, true); b[440] = G.three ? 4 : b[440] === 4 ? 0 : b[440];
    return b;
  }
  const PRINT = { left: 4, right: 76, len: 66, top: 2, bottom: 2, header: '', footer: '', setup: '', plain: false, cols: null, rows: null };
  const QUERIES = [null, 'queryFind', 'queryExtract', 'queryDelete', 'queryUnique'];   // 2 is from TUTOR11; the others are guesses

  function read(buf) {
    const b = new Uint8Array(buf), dv = new DataView(b.buffer, b.byteOffset, b.byteLength), sh = new E.Sheet();
    if (b.length < 6 || dv.getUint16(0, true) !== 0 || dv.getUint16(2, true) !== 2) throw new E.LotusError('Not a valid worksheet file');
    const ver = dv.getUint16(4, true);
    if (ver !== 0x0406 && ver !== 0x0404) throw new E.LotusError('Not a valid worksheet file');   // WK1, WKS
    sh.records = []; const P = sh.printSet = { ...PRINT }, rawGraphs = sh.rawGraphs = {}; let o = 0, ended = false, last = null;
    while (o + 4 <= b.length && !ended) {
      const op = dv.getUint16(o, true), n = dv.getUint16(o + 2, true), p = o + 4;
      if (p + n > b.length) throw new E.LotusError('Part of file is missing');
      const body = b.slice(p, p + n), u = i => dv.getUint16(p + i, true), rng = i => u(i) === 0xffff ? null : { c0: u(i), r0: u(i + 2), c1: u(i + 4), r1: u(i + 6) };
      o = p + n;
      if (!isCell(op)) sh.records.push({ op, body });
      switch (op) {
        case OP.EOF: ended = true; break;
        case OP.CALCMODE: sh.manual = body[0] === 0; break;
        case OP.CALCORDER: sh.order = ORDERS[body[0]] || 'Natural'; break;
        case OP.CALCCOUNT: sh.iterations = body[0] || 1; break;
        case OP.WINDOW1: sh.pointer = { c: u(0), r: u(2) }; sh.globalFmt = body[4] & 0x7f; sh.globalWidth = u(6); sh.origin = { c: u(12), r: u(14) }; if (n >= 24 && (u(16) || u(18))) sh.titles = { c0: u(20), c1: u(20) + u(16), r0: u(22), r1: u(22) + u(18) }; break;
        case OP.COLW1: sh.widths[u(0)] = body[2]; break;
        case OP.HIDCOL: for (let c = 0; c < 256; c++) if (body[c >> 3] & (1 << (c & 7))) sh.hidden.add(c); break;
        case OP.NNAME: sh.names.set(latin(body.slice(0, 16)), { R: rng(16), flag: body[24], raw: body }); break;
        case OP.PROTEC: sh.protect = body[0] !== 0; break;
        case OP.LABELFMT: sh.labelPrefix = String.fromCharCode(body[0]); break;
        case OP.PRANGE: sh.set1.print = rng(0); break;
        case OP.FRANGE: sh.set1.fill = rng(0); break;
        case OP.SRANGE: sh.set1.sort = rng(0); break;
        case OP.KRANGE1: case OP.KRANGE2: { const R = rng(0); sh.set1[op === OP.KRANGE1 ? 'key1' : 'key2'] = R && { ...R, dir: body[8] === 0xff ? 'A' : 'D' }; break; }
        case OP.QRANGE: Object.assign(sh.set1, { input: rng(0), output: rng(8), criteria: rng(16) }); sh.lastQuery = QUERIES[body[24]] || null; break;
        case OP.HEADER: P.header = latin(body); break; case OP.FOOTER: P.footer = latin(body); break; case OP.SETUP: P.setup = latin(body); break; case OP.UNFORMATTED: P.plain = body[0] !== 0; break;
        case OP.MARGINS: Object.assign(P, { left: u(0), right: u(2), len: u(4), top: u(6), bottom: u(8) }); break; case OP.BORDERS: P.cols = rng(0); P.rows = rng(8); break;
        case OP.GRAPH: { const G = readGraph(body); if ([...'XABCDEF'].some(k => G[k])) sh.graph = G; break; }
        case OP.NGRAPH: { const name = latin(body.slice(0, 16)); sh.graphs[name] = JSON.stringify(readGraph(body.slice(16))); rawGraphs[name] = { body, json: sh.graphs[name] }; break; }
        case OP.BLANK: sh.put(u(1), u(3), { k: 'b', f: body[0] }); break;
        case OP.INTEGER: sh.put(u(1), u(3), { k: 'n', v: dv.getInt16(p + 5, true), f: body[0] }); break;
        case OP.NUMBER: { const v = dv.getFloat64(p + 5, true), x = { k: 'n', v, f: body[0] }; if (short(v)) x.wide = true; sh.put(u(1), u(3), x); break; }   // wide: a small whole number Lotus kept as a float
        case OP.LABEL: { const s = latin(body.slice(5)), pre = /^['"^\\|]/.test(s); sh.put(u(1), u(3), { k: 'l', p: pre ? s[0] : "'", s: pre ? s.slice(1) : s, f: body[0] }); break; }
        case OP.FORMULA: {
          const v = dv.getFloat64(p + 5, true);
          last = { k: 'f', ast: E.decodeRPN(body.slice(15, 15 + u(13)), u(1), u(3)), v: special(v), f: body[0] };
          last.saved = last.v; sh.put(u(1), u(3), last); break;     // saved = the value Lotus stored; the test oracle
        }
        case OP.STRING: if (last) { last.v = last.saved = latin(body.slice(5)); } break;
      }
    }
    if (!ended) throw new E.LotusError('Part of file is missing');
    // record the settings as loaded, so write() can tell what has changed
    sh.loaded = settings(sh);
    return sh;
  }

  const rng8 = R => R ? [...w16(R.c0), ...w16(R.r0), ...w16(R.c1), ...w16(R.r1)] : [255, 255, 0, 0, 255, 255, 0, 0];
  const settings = s => ({ print: rng8(s.set1.print) + '', fill: rng8(s.set1.fill) + '', sort: rng8(s.set1.sort) + '', key1: JSON.stringify(s.set1.key1), key2: JSON.stringify(s.set1.key2),
    query: JSON.stringify([s.set1.input, s.set1.output, s.set1.criteria, s.lastQuery]), graph: JSON.stringify(s.graph), ...Object.fromEntries(Object.keys(PRINT).map(k => ['p.' + k, JSON.stringify({ ...PRINT, ...s.printSet }[k])])) });
  const text = (s, n) => { const b = new Uint8Array(n); b.set(bytes(s).slice(0, n - 1)); return b; };

  function write(sh) {
    const out = [], rec = (op, body) => out.push(...w16(op), ...w16(body.length), ...body);
    const keys = sh.sortedKeys(), spans = {}, now = settings(sh), was = sh.loaded || {};
    let mc = 0, mr = 0;
    for (const k of keys) { const c = k % 256, r = (k - c) / 256; mc = Math.max(mc, c); mr = Math.max(mr, r); const s = spans[c] || (spans[c] = [r, r]); s[1] = r; }
    let cols = 0, used = 0; for (let c = sh.origin.c; c < 256; c++) { used += sh.width(c); if (used > 72) break; cols++; }
    const win = (sh.records || []).find(r => r.op === OP.WINDOW1), winBody = win ? win.body.slice() : new Uint8Array([0, 0, 0, 0, 0x71, 0, 9, 0, 8, 0, 20, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 4, 0, 4, 0, 72, 0, 0, 0]);
    winBody.set([...w16(sh.pointer.c), ...w16(sh.pointer.r), (winBody[4] & 0x80) | sh.globalFmt, winBody[5], ...w16(sh.globalWidth), ...w16(Math.max(1, cols)), ...w16(20), ...w16(sh.origin.c), ...w16(sh.origin.r), ...(sh.titles ? [...w16(sh.titles.c1 - sh.titles.c0), ...w16(sh.titles.r1 - sh.titles.r0), ...w16(sh.titles.c0), ...w16(sh.titles.r0)] : [0, 0, 0, 0, 0, 0, 0, 0])]);
    const hid = new Uint8Array(32); for (const c of sh.hidden) hid[c >> 3] |= 1 << (c & 7);
    const name = ([n, e]) => {
      if (e.raw) { const old = new DataView(e.raw.buffer), R = e.R; const same = R ? old.getUint16(16, true) === R.c0 && old.getUint16(18, true) === R.r0 && old.getUint16(20, true) === R.c1 && old.getUint16(22, true) === R.r1 : old.getUint16(16, true) === 0xffff; if (same) return e.raw; }
      const id = bytes(n).slice(0, 15); while (id.length < 16) id.push(0);
      return [...id, ...(e.R ? rng8(e.R) : new Array(8).fill(255)), e.R && (e.R.c0 !== e.R.c1 || e.R.r0 !== e.R.r1) ? 1 : 0];
    };
    const order = +Object.keys(ORDERS).find(k => ORDERS[k] === sh.order);
    const keyRec = K => [...rng8(K), !K ? 0 : K.dir === 'A' ? 0xff : 1];     // 1 = descending [file: TUTOR10.WK1]
    const keep = (id, body, make) => was[id] === now[id] ? body : make;
    // Each builder returns the list of bodies to write in place of that record.
    const build = {
      [OP.RANGE]: () => [[0, 0, 0, 0, ...w16(mc), ...w16(mr)]],
      [OP.COLROWS]: () => [Object.keys(spans).map(Number).sort((a, b) => a - b).flatMap(c => [...w16(c), ...w16(spans[c][0]), ...w16(spans[c][1])])],
      [OP.CALCCOUNT]: () => [[sh.iterations]], [OP.CALCMODE]: () => [[sh.manual ? 0 : 0xff]], [OP.CALCORDER]: () => [[order]],
      [OP.WINDOW1]: () => [winBody], [OP.HIDCOL]: () => [hid], [OP.PROTEC]: b => [[sh.protect ? b[0] || 0xff : 0]], [OP.LABELFMT]: () => [[sh.labelPrefix.charCodeAt(0)]],
      [OP.PRANGE]: b => [keep('print', b, rng8(sh.set1.print))], [OP.FRANGE]: b => [keep('fill', b, rng8(sh.set1.fill))], [OP.SRANGE]: b => [keep('sort', b, rng8(sh.set1.sort))],
      [OP.KRANGE1]: b => [keep('key1', b, keyRec(sh.set1.key1))], [OP.KRANGE2]: b => [keep('key2', b, keyRec(sh.set1.key2))]
    };
    const P = { ...PRINT, ...sh.printSet }, same = (ids, body, make) => ids.every(id => was[id] === now[id]) ? body : make();
    Object.assign(build, {
      [OP.QRANGE]: b => [same(['query'], b, () => [...rng8(sh.set1.input), ...rng8(sh.set1.output), ...rng8(sh.set1.criteria), Math.max(0, QUERIES.indexOf(sh.lastQuery))])],
      [OP.HEADER]: b => [same(['p.header'], b, () => text(P.header, 242))], [OP.FOOTER]: b => [same(['p.footer'], b, () => text(P.footer, 242))], [OP.SETUP]: b => [same(['p.setup'], b, () => text(P.setup, 40))],
      [OP.MARGINS]: b => [same(['p.left', 'p.right', 'p.len', 'p.top', 'p.bottom'], b, () => [P.left, P.right, P.len, P.top, P.bottom].flatMap(w16))], [OP.UNFORMATTED]: b => [same(['p.plain'], b, () => [P.plain ? 0xff : 0])],
      [OP.BORDERS]: b => [same(['p.cols', 'p.rows'], b, () => [...rng8(P.cols), ...rng8(P.rows)])],   // which comes first is a guess
      [OP.GRAPH]: b => [same(['graph'], b, () => writeGraph(sh.graph))]
    });
    const named = () => { for (const n of Object.keys(sh.graphs).sort()) { const old = (sh.rawGraphs || {})[n]; rec(OP.NGRAPH, old && old.json === sh.graphs[n] ? old.body : [...text(n, 16), ...writeGraph(JSON.parse(sh.graphs[n]))]); } };
    const blank = n => new Uint8Array(n);
    const recs = sh.records || [[OP.BOF, [6, 4]], [OP.RANGE], [OP.COLROWS], [OP.CALCCOUNT], [OP.CALCMODE], [OP.CALCORDER], [4, [0]], [5, [0xff]], [OP.WINDOW1], [OP.HIDCOL], [OP.QRANGE], [OP.PRANGE], [OP.UNFORMATTED], [OP.FRANGE], [OP.SRANGE], [OP.KRANGE1], [OP.KRANGE2], [OP.PROTEC], [OP.FOOTER], [OP.HEADER], [OP.SETUP], [OP.MARGINS], [OP.LABELFMT], [OP.BORDERS], [OP.GRAPH], [OP.EOF, []]].map(([op, body]) => ({ op, body: body || blank(9) }));
    for (const { op, body } of recs) {
      if (op === OP.EOF || op === OP.COLW1 || op === OP.NNAME || op === OP.NGRAPH) continue;
      for (const x of build[op] ? build[op](body) : [body]) rec(op, x);
      if (op === OP.WINDOW1) for (const c of Object.keys(sh.widths).map(Number).sort((a, b) => a - b)) rec(OP.COLW1, [...w16(c), sh.widths[c]]);
      if (op === OP.HIDCOL) for (const e of [...sh.names].sort((a, b) => sortName(a[0], b[0]))) rec(OP.NNAME, name(e));
      if (op === OP.HIDCOL) named();
    }
    for (const k of keys) {
      const x = sh.cells.get(k), c = k % 256, r = (k - c) / 256, head = [x.f, ...w16(c), ...w16(r)];
      if (x.k === 'b') rec(OP.BLANK, head);
      else if (x.k === 'l') rec(OP.LABEL, [...head, ...bytes(x.p + x.s), 0]);
      else if (x.k === 'n') { if (short(x.v) && !x.wide) rec(OP.INTEGER, [...head, ...w16(x.v)]); else rec(OP.NUMBER, [...head, ...f64(x.v)]); }
      else {
        const code = E.encodeRPN(x.ast, c, r), isNum = typeof x.v === 'number';
        rec(OP.FORMULA, [...head, ...f64(isNum ? x.v : x.v === E.NA ? -Infinity : E.isErr(x.v) ? Infinity : NaN), ...w16(code.length), ...code]);
        if (typeof x.v === 'string') rec(OP.STRING, [...head, ...bytes(x.v), 0]);
      }
    }
    rec(OP.EOF, []);
    return new Uint8Array(out);
  }
  // letters sort before \ in the original's name list [file]
  const sortName = (a, b) => a < b ? -1 : a > b ? 1 : 0;

  g.WK1 = { read, write, OP, readGraph, writeGraph };
})(window);
