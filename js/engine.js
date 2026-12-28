/* engine.js - formulas, recalculation, number formats and the sheet model.
 * No DOM access, so the test harness can drive it directly.
 *
 * Provenance tags used below:
 *   [file]  confirmed against the original worksheets or 123.RI
 *   [spec]  Lotus's published WK1 format / 1-2-3 Release 2 documentation
 *   [guess] not confirmed by anything we have
 */
(function (g) {
  'use strict';
  const MAXC = 256, MAXR = 8192;
  class LErr { constructor(n) { this.n = n; } }
  const ERR = new LErr('ERR'), NA = new LErr('NA');
  const isErr = v => v instanceof LErr;
  class LotusError extends Error {}
  class ParseError extends Error { constructor(m, pos) { super(m); this.pos = pos; } }

  // ---------------------------------------------------------------- addresses
  const colName = c => (c >= 26 ? String.fromCharCode(64 + Math.floor(c / 26)) : '') + String.fromCharCode(65 + c % 26);
  const colNum = s => [...s.toUpperCase()].reduce((n, ch) => n * 26 + ch.charCodeAt(0) - 64, 0) - 1;
  const a1 = (c, r) => colName(c) + (r + 1);
  const key = (c, r) => r * MAXC + c;
  const norm = R => ({ c0: Math.min(R.c0, R.c1), r0: Math.min(R.r0, R.r1), c1: Math.max(R.c0, R.c1), r1: Math.max(R.r0, R.r1) });
  const rangeText = R => a1(R.c0, R.r0) + '..' + a1(R.c1, R.r1);
  const inRange = (R, c, r) => c >= R.c0 && c <= R.c1 && r >= R.r0 && r <= R.r1;
  function parseCell(s) {
    const m = /^(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4})$/.exec(s);
    if (!m) return null;
    const c = colNum(m[2]), r = +m[4] - 1;
    return c < MAXC && r >= 0 && r < MAXR ? { c, r, ac: !!m[1], ar: !!m[3] } : null;
  }

  // ---------------------------------------------------------------- functions
  // opcode: [name, args]; args -1 = variable, the count byte follows the opcode.
  // Names are [file] (123.RI). Opcodes are [spec]; only @SUM occurs in the samples.
  const FN = {
    0x1f: ['NA', 0], 0x20: ['ERR', 0], 0x21: ['ABS', 1], 0x22: ['INT', 1], 0x23: ['SQRT', 1], 0x24: ['LOG', 1], 0x25: ['LN', 1],
    0x26: ['PI', 0], 0x27: ['SIN', 1], 0x28: ['COS', 1], 0x29: ['TAN', 1], 0x2a: ['ATAN2', 2], 0x2b: ['ATAN', 1], 0x2c: ['ASIN', 1],
    0x2d: ['ACOS', 1], 0x2e: ['EXP', 1], 0x2f: ['MOD', 2], 0x30: ['CHOOSE', -1], 0x31: ['ISNA', 1], 0x32: ['ISERR', 1], 0x33: ['FALSE', 0],
    0x34: ['TRUE', 0], 0x35: ['RAND', 0], 0x36: ['DATE', 3], 0x37: ['NOW', 0], 0x38: ['PMT', 3], 0x39: ['PV', 3], 0x3a: ['FV', 3],
    0x3b: ['IF', 3], 0x3c: ['DAY', 1], 0x3d: ['MONTH', 1], 0x3e: ['YEAR', 1], 0x3f: ['ROUND', 2], 0x40: ['TIME', 3], 0x41: ['HOUR', 1],
    0x42: ['MINUTE', 1], 0x43: ['SECOND', 1], 0x44: ['ISNUMBER', 1], 0x45: ['ISSTRING', 1], 0x46: ['LENGTH', 1], 0x47: ['VALUE', 1],
    0x48: ['STRING', 2], 0x49: ['MID', 3], 0x4a: ['CHAR', 1], 0x4b: ['CODE', 1], 0x4c: ['FIND', 3], 0x4d: ['DATEVALUE', 1],
    0x4e: ['TIMEVALUE', 1], 0x4f: ['CELLPOINTER', 1], 0x50: ['SUM', -1], 0x51: ['AVG', -1], 0x52: ['COUNT', -1], 0x53: ['MIN', -1],
    0x54: ['MAX', -1], 0x55: ['VLOOKUP', 3], 0x56: ['NPV', 2], 0x57: ['VAR', -1], 0x58: ['STD', -1], 0x59: ['IRR', 2], 0x5a: ['HLOOKUP', 3],
    0x5b: ['DSUM', 3], 0x5c: ['DAVG', 3], 0x5d: ['DCOUNT', 3], 0x5e: ['DMIN', 3], 0x5f: ['DMAX', 3], 0x60: ['DVAR', 3], 0x61: ['DSTD', 3],
    0x62: ['INDEX', 3], 0x63: ['COLS', 1], 0x64: ['ROWS', 1], 0x65: ['REPEAT', 2], 0x66: ['UPPER', 1], 0x67: ['LOWER', 1], 0x68: ['LEFT', 2],
    0x69: ['RIGHT', 2], 0x6a: ['REPLACE', 4], 0x6b: ['PROPER', 1], 0x6c: ['CELL', 2], 0x6d: ['TRIM', 1], 0x6e: ['CLEAN', 1], 0x6f: ['S', 1],
    0x70: ['N', 1], 0x71: ['EXACT', 2], 0x73: ['@', 1], 0x74: ['RATE', 3], 0x75: ['TERM', 3], 0x76: ['CTERM', 3], 0x77: ['SLN', 3],
    0x78: ['SYD', 4], 0x79: ['DDB', 4]
  };
  const FN_BY_NAME = {};
  for (const op in FN) FN_BY_NAME[FN[op][0]] = { op: +op, argc: FN[op][1] };
  const BIN = { 0x09: '+', 0x0a: '-', 0x0b: '*', 0x0c: '/', 0x0d: '^', 0x0e: '=', 0x0f: '<>', 0x10: '<=', 0x11: '>=', 0x12: '<', 0x13: '>', 0x14: '#AND#', 0x15: '#OR#', 0x18: '&' };
  const UN = { 0x08: '-', 0x16: '#NOT#', 0x17: '+' };
  const BIN_OP = {}, UN_OP = {};
  for (const k in BIN) BIN_OP[BIN[k]] = +k;
  for (const k in UN) UN_OP[UN[k]] = +k;

  // ------------------------------------------------------------- text -> AST
  function tokenize(s) {
    const out = []; let i = 0;
    const push = (t, v, n) => { out.push({ t, v, pos: i }); i += n; };
    while (i < s.length) {
      const rest = s.slice(i); let m;
      if (s[i] === ' ') { i++; continue; }
      if ((m = /^"([^"]*)("|$)/.exec(rest))) { if (!m[2]) throw new ParseError('string', s.length); push('str', m[1], m[0].length); }
      else if ((m = /^#(AND|OR|NOT)#/i.exec(rest))) push('op', m[0].toUpperCase(), m[0].length);
      else if ((m = /^@(@|[A-Za-z][A-Za-z0-9]*)/.exec(rest))) push('fn', m[1].toUpperCase(), m[0].length);
      else if ((m = /^(\d+(\.(?!\.)\d*)?|\.\d+)(E[+-]?\d+)?(%?)/i.exec(rest))) push('num', parseFloat(m[0]) / (m[4] ? 100 : 1), m[0].length);
      else if ((m = /^\$?[A-Za-z]{1,2}\$?\d{1,4}(?![\w\\])/.exec(rest)) && parseCell(m[0])) push('cell', parseCell(m[0]), m[0].length);
      else if ((m = /^\.+/.exec(rest))) push('dots', '..', m[0].length);
      else if ((m = /^\$?[A-Za-z_\\][\w\\?!]*/.exec(rest))) push('name', m[0].toUpperCase(), m[0].length);
      else if ((m = /^(<=|>=|<>|[-+*/^=<>&])/.exec(rest))) push('op', m[0], m[0].length);
      else if (s[i] === '(') push('(', '(', 1);
      else if (s[i] === ')') push(')', ')', 1);
      else if (s[i] === ',' || s[i] === ';') push(',', ',', 1);
      else throw new ParseError('character', i);
    }
    out.push({ t: 'end', pos: s.length });
    return out;
  }

  // Precedence [spec], high to low: ^ | unary + - | * / | + - | = < > <= >= <> | #NOT# | #AND# #OR# &
  // Operators of equal rank run left to right.
  function parse(src, sheet) {
    let text = src, shift = 0;
    if (text[0] === '+') { text = text.slice(1); shift = 1; }       // the leading + is not stored [file]
    let toks;
    try { toks = tokenize(text); } catch (e) { if (e instanceof ParseError) e.pos += shift; throw e; }
    let p = 0;
    const cur = () => toks[p];
    const isOp = list => cur().t === 'op' && list.includes(cur().v);
    const fail = () => { throw new ParseError('syntax', cur().pos + shift); };
    const left = (next, ops) => () => { let l = next(); while (isOp(ops)) { const op = toks[p++].v; l = { t: 'bin', op, l, r: next() }; } return l; };
    const signed = next => () => { if (isOp(['+', '-'])) { const op = toks[p++].v; return { t: 'un', op, x: signed(next)() }; } return next(); };
    function primary() {
      const k = toks[p++];
      if (k.t === 'num') return { t: 'num', v: k.v };
      if (k.t === 'str') return { t: 'str', v: k.v };
      if (k.t === '(') { const x = expr(); if (cur().t !== ')') fail(); p++; return { t: 'paren', x }; }
      if (k.t === 'cell') {
        if (cur().t !== 'dots') return { t: 'ref', ...k.v };
        p++; if (cur().t !== 'cell') fail();
        return { t: 'rng', a: k.v, b: toks[p++].v };
      }
      if (k.t === 'name') {
        const abs = k.v[0] === '$', R = sheet && sheet.nameRange(abs ? k.v.slice(1) : k.v);
        if (!R) { p--; fail(); }
        const a = { c: R.c0, r: R.r0, ac: abs, ar: abs }, b = { c: R.c1, r: R.r1, ac: abs, ar: abs };
        return R.c0 === R.c1 && R.r0 === R.r1 ? { t: 'ref', ...a } : { t: 'rng', a, b };
      }
      if (k.t === 'fn') {
        const def = FN_BY_NAME[k.v]; if (!def) { p--; fail(); }
        const args = [];
        if (cur().t === '(') {
          p++;
          if (cur().t !== ')') { args.push(expr()); while (cur().t === ',') { p++; args.push(expr()); } }
          if (cur().t !== ')') fail(); p++;
        }
        if (def.argc < 0 ? !args.length : args.length !== def.argc) { p--; fail(); }
        return { t: 'fn', name: k.v, args };
      }
      p--; return fail();
    }
    const pow = () => { let l = primary(); while (isOp(['^'])) { p++; l = { t: 'bin', op: '^', l, r: signed(primary)() }; } return l; };
    const mul = left(signed(pow), ['*', '/']), add = left(mul, ['+', '-']);
    const cmp = left(add, ['=', '<>', '<=', '>=', '<', '>']);
    const not = () => { if (isOp(['#NOT#'])) { p++; return { t: 'un', op: '#NOT#', x: not() }; } return cmp(); };
    const expr = left(not, ['#AND#', '#OR#', '&']);
    const ast = expr();
    if (cur().t !== 'end') fail();
    return ast;
  }

  // ------------------------------------------------------------- AST -> text
  function numText(v) {                                             // up to 15 significant digits
    const s = String(parseFloat(v.toPrecision(15)));
    return s.includes('e') ? s.replace(/e([+-])(\d)$/, 'e$10$2').toUpperCase() : s;
  }
  // A formula linked to another file, +<<FILE.WK1>>REF, is stored as
  // @@("<<FILE.WK1>>REF") [file: 123GO5A.WK1; syntax: tutorial MOD1.ET1]
  const LINK = /^<<([^<>]+)>>(.+)$/;
  const linkOf = ast => ast.t === 'fn' && ast.name === '@' && ast.args[0].t === 'str' ? LINK.exec(ast.args[0].v) : null;

  function decompile(ast, sheet) {
    const ref = a => (a.ac ? '$' : '') + colName(a.c) + (a.ar ? '$' : '') + (a.r + 1);
    const named = (a, b) => {
      if (!sheet || a.ac !== a.ar || b.ac !== a.ac || b.ar !== a.ar) return null;
      const n = sheet.nameOf({ c0: a.c, r0: a.r, c1: b.c, r1: b.r });
      return n && (a.ac ? '$' : '') + n;
    };
    const f = n => {
      switch (n.t) {
        case 'num': return numText(n.v);
        case 'str': return '"' + n.v + '"';
        case 'ref': return named(n, n) || ref(n);
        case 'rng': return named(n.a, n.b) || ref(n.a) + '..' + ref(n.b);
        case 'paren': return '(' + f(n.x) + ')';
        case 'un': return n.op + f(n.x);
        case 'bin': return f(n.l) + n.op + f(n.r);
        case 'fn': return '@' + n.name + (n.args.length ? '(' + n.args.map(f).join(',') + ')' : '');
        default: return '@ERR';
      }
    };
    if (linkOf(ast)) return '+' + ast.args[0].v;
    const s = f(ast);
    return /^[-+0-9.(@#]/.test(s) ? s : '+' + s;
  }

  // ----------------------------------------------------------- RPN <-> AST
  // Reference words [file]: bit 15 set = relative, low 14 bits = signed offset
  // from the formula's own cell; bit 15 clear = absolute coordinate.
  function decodeRPN(b, c, r) {
    const dv = new DataView(b.buffer, b.byteOffset, b.byteLength), st = []; let i = 0;
    const word = base => {
      const w = dv.getUint16(i, true); i += 2;
      if (!(w & 0x8000)) return [w & 0x3fff, true];
      let o = w & 0x3fff; if (o & 0x2000) o -= 0x4000; return [base + o, false];
    };
    const cell = () => { const [cc, ac] = word(c), [rr, ar] = word(r); return { c: cc & 255, r: rr & 8191, ac, ar }; };
    const pop = () => { if (!st.length) throw new Error('RPN underflow'); return st.pop(); };
    while (i < b.length) {
      const op = b[i++];
      if (op === 0x03) break;
      if (op === 0x00) { st.push({ t: 'num', v: dv.getFloat64(i, true) }); i += 8; }
      else if (op === 0x01) st.push({ t: 'ref', ...cell() });
      else if (op === 0x02) { const a = cell(); st.push({ t: 'rng', a, b: cell() }); }
      else if (op === 0x04) st.push({ t: 'paren', x: pop() });
      else if (op === 0x05) { st.push({ t: 'num', v: dv.getInt16(i, true) }); i += 2; }
      else if (op === 0x06) { let s = ''; while (b[i]) s += String.fromCharCode(b[i++]); i++; st.push({ t: 'str', v: s }); }
      else if (UN[op]) st.push({ t: 'un', op: UN[op], x: pop() });
      else if (BIN[op]) { const rr = pop(); st.push({ t: 'bin', op: BIN[op], l: pop(), r: rr }); }
      else if (FN[op]) { const n = FN[op][1] < 0 ? b[i++] : FN[op][1], args = []; while (args.length < n) args.unshift(pop()); st.push({ t: 'fn', name: FN[op][0], args }); }
      else throw new Error('unknown opcode 0x' + op.toString(16));
    }
    if (st.length !== 1) throw new Error('RPN left ' + st.length + ' values');
    return st[0];
  }
  function encodeRPN(ast, c, r) {
    const o = [], w = v => o.push(v & 255, (v >> 8) & 255);
    const cell = a => { w(a.ac ? a.c : 0x8000 | ((a.c - c) & 0x3fff)); w(a.ar ? a.r : 0x8000 | ((a.r - r) & 0x3fff)); };
    const f = n => {
      switch (n.t) {
        case 'num':
          if (Number.isInteger(n.v) && Math.abs(n.v) <= 32767) { o.push(5); w(n.v); }
          else { o.push(0); o.push(...new Uint8Array(new Float64Array([n.v]).buffer)); } break;
        case 'str': o.push(6, ...[...n.v].map(ch => ch.charCodeAt(0) & 255), 0); break;
        case 'ref': o.push(1); cell(n); break;
        case 'rng': o.push(2); cell(n.a); cell(n.b); break;
        case 'paren': f(n.x); o.push(4); break;
        case 'un': f(n.x); o.push(UN_OP[n.op]); break;
        case 'bin': f(n.l); f(n.r); o.push(BIN_OP[n.op]); break;
        case 'fn': { n.args.forEach(f); const d = FN_BY_NAME[n.name]; o.push(d.op); if (d.argc < 0) o.push(n.args.length); break; }
        default: o.push(0x20);
      }
    };
    f(ast); o.push(3);
    return new Uint8Array(o);
  }

  // rewrite every reference; fn returns a new {c,r} or null when the cell is gone
  function mapRefs(n, fn) {
    const one = a => { const q = fn(a); return q && q.c >= 0 && q.c < MAXC && q.r >= 0 && q.r < MAXR ? { ...a, c: q.c, r: q.r } : null; };
    switch (n.t) {
      case 'ref': { const q = one(n); return q ? { ...q, t: 'ref' } : { t: 'err' }; }
      case 'rng': { const a = one(n.a), b = one(n.b); return a && b ? { t: 'rng', a, b } : { t: 'err' }; }
      case 'paren': case 'un': return { ...n, x: mapRefs(n.x, fn) };
      case 'bin': return { ...n, l: mapRefs(n.l, fn), r: mapRefs(n.r, fn) };
      case 'fn': return { ...n, args: n.args.map(a => mapRefs(a, fn)) };
      default: return n;
    }
  }
  // copying wraps around the sheet edges, as 1-2-3 did
  const shiftAst = (ast, dc, dr) => mapRefs(ast, a => ({ c: a.ac ? a.c : (a.c + dc + MAXC) % MAXC, r: a.ar ? a.r : (a.r + dr + MAXR) % MAXR }));

  // ------------------------------------------------------------ date serials
  // Day 1 = 1-Jan-1900, and 29-Feb-1900 is counted although it never existed [spec].
  const DAY0 = Date.UTC(1899, 11, 31), MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  function dateSerial(y, m, d) {
    if (y === 0 && m === 2 && d === 29) return 60;
    const t = new Date(Date.UTC(1900 + y, m - 1, d));
    if (y < 0 || y > 199 || t.getUTCMonth() !== m - 1 || t.getUTCDate() !== d) return ERR;
    const n = Math.round((t - DAY0) / 864e5); return n > 59 ? n + 1 : n;
  }
  function serialDate(n) {
    n = Math.floor(n); if (n < 1 || n > 73050) return null;
    if (n === 60) return { y: 0, m: 2, d: 29 };
    const t = new Date(DAY0 + (n > 60 ? n - 1 : n) * 864e5);
    return { y: t.getUTCFullYear() - 1900, m: t.getUTCMonth() + 1, d: t.getUTCDate() };
  }
  const serialTime = n => { const s = Math.round((n - Math.floor(n)) * 86400) % 86400; return { h: Math.floor(s / 3600), m: Math.floor(s / 60) % 60, s: s % 60 }; };
  function nowSerial(d) { return dateSerial(d.getFullYear() - 1900, d.getMonth() + 1, d.getDate()) + (d.getHours() * 3600 + d.getMinutes() * 60 + d.getSeconds()) / 86400; }
  function parseDate(s) {
    let m; const now = new Date().getFullYear() - 1900;
    if ((m = /^(\d{1,2})-([A-Za-z]{3})(?:-(\d{2}))?$/.exec(s.trim()))) { const k = MON.findIndex(x => x.toLowerCase() === m[2].toLowerCase()); return k < 0 ? ERR : dateSerial(m[3] ? +m[3] : now, k + 1, +m[1]); }
    if ((m = /^([A-Za-z]{3})-(\d{2})$/.exec(s.trim()))) { const k = MON.findIndex(x => x.toLowerCase() === m[1].toLowerCase()); return k < 0 ? ERR : dateSerial(+m[2], k + 1, 1); }
    if ((m = /^(\d{1,2})\/(\d{1,2})(?:\/(\d{2}))?$/.exec(s.trim()))) return dateSerial(m[3] ? +m[3] : now, +m[1], +m[2]);
    return ERR;
  }
  function parseTime(s) {
    const m = /^(\d{1,2}):(\d{2})(?::(\d{2}))?\s*([AaPp][Mm])?$/.exec(s.trim()); if (!m) return ERR;
    let h = +m[1]; if (m[4]) h = h % 12 + (/p/i.test(m[4]) ? 12 : 0);
    return h > 23 || +m[2] > 59 || +(m[3] || 0) > 59 ? ERR : (h * 3600 + m[2] * 60 + +(m[3] || 0)) / 86400;
  }

  // --------------------------------------------------------------- evaluator
  class Need { constructor(cell) { this.cell = cell; } }             // "calculate this one first"
  const num = v => { if (isErr(v)) throw v; return typeof v === 'number' ? v : 0; };   // labels count as 0
  const str = v => { if (isErr(v)) throw v; if (typeof v !== 'string') throw ERR; return v; };
  const ok = v => { if (typeof v === 'number' && !Number.isFinite(v)) throw ERR; return v; };
  const round = (x, n) => { const s = Math.sign(x), a = Math.abs(x); return s * +(Math.round(+(numText(a).includes('E') ? a * 10 ** n : numText(a) + 'e' + n)) + 'e' + -n) || 0; };
  const compare = (a, b) => {
    if (typeof a === 'string' && typeof b === 'string') { a = a.toUpperCase(); b = b.toUpperCase(); } else { a = num(a); b = num(b); }
    return a < b ? -1 : a > b ? 1 : 0;
  };

  function evaluate(ast, sheet, at) {
    const ev = n => {
      switch (n.t) {
        case 'num': case 'str': return n.v;
        case 'ref': { const v = sheet.read(n.c, n.r); if (isErr(v)) throw v; return v === null ? 0 : v; }
        case 'paren': return ev(n.x);
        case 'un': { const x = num(ev(n.x)); return n.op === '-' ? -x : n.op === '+' ? x : x ? 0 : 1; }
        case 'bin': {
          const l = ev(n.l), r = ev(n.r);
          switch (n.op) {
            case '+': return ok(num(l) + num(r)); case '-': return ok(num(l) - num(r)); case '*': return ok(num(l) * num(r));
            case '/': return ok(num(l) / num(r)); case '^': return ok(Math.pow(num(l), num(r)));
            case '&': return str(l) + str(r);
            case '#AND#': return num(l) && num(r) ? 1 : 0; case '#OR#': return num(l) || num(r) ? 1 : 0;
            case '=': return compare(l, r) === 0 ? 1 : 0; case '<>': return compare(l, r) !== 0 ? 1 : 0;
            case '<': return compare(l, r) < 0 ? 1 : 0; case '>': return compare(l, r) > 0 ? 1 : 0;
            case '<=': return compare(l, r) <= 0 ? 1 : 0; default: return compare(l, r) >= 0 ? 1 : 0;
          }
        }
        case 'fn': return ok(FUNCS[n.name](n.args, { ev, sheet, at }));
        default: throw ERR;                                         // bare range, or a deleted reference
      }
    };
    try { return ev(ast); } catch (e) { if (isErr(e)) return e; throw e; }
  }
  const asRange = n => {
    if (n.t === 'paren') return asRange(n.x);
    if (n.t === 'ref') return { c0: n.c, r0: n.r, c1: n.c, r1: n.r };
    if (n.t === 'rng') return norm({ c0: n.a.c, r0: n.a.r, c1: n.b.c, r1: n.b.r });
    throw ERR;
  };
  // Statistics: blanks inside ranges are skipped, labels count as 0 [spec].
  function gather(args, x) {
    const out = [];
    for (const n of args) {
      if (n.t !== 'rng') { out.push(num(x.ev(n))); continue; }
      x.sheet.eachIn(asRange(n), (c, r) => { const v = x.sheet.read(c, r); if (v !== null) out.push(num(v)); });
    }
    return out;
  }
  const mean = a => { if (!a.length) throw ERR; return a.reduce((p, q) => p + q, 0) / a.length; };
  const variance = a => { const m = mean(a); return a.reduce((p, q) => p + (q - m) ** 2, 0) / a.length; };
  const STAT = {
    SUM: a => a.reduce((p, q) => p + q, 0), AVG: mean, COUNT: a => a.length, VAR: variance, STD: a => Math.sqrt(variance(a)),
    MIN: a => { if (!a.length) throw ERR; return a.reduce((p, q) => Math.min(p, q)); }, MAX: a => { if (!a.length) throw ERR; return a.reduce((p, q) => Math.max(p, q)); }
  };
  function lookup(args, x, vertical) {
    const want = x.ev(args[0]), R = asRange(args[1]), off = Math.trunc(num(x.ev(args[2])));
    const n = vertical ? R.r1 - R.r0 : R.c1 - R.c0, span = vertical ? R.c1 - R.c0 : R.r1 - R.r0;
    const at = (i, o) => { const v = vertical ? x.sheet.read(R.c0 + o, R.r0 + i) : x.sheet.read(R.c0 + i, R.r0 + o); if (isErr(v)) throw v; return v; };
    if (off < 0 || off > span) throw ERR;
    let hit = -1;
    for (let i = 0; i <= n; i++) {
      const v = at(i, 0);
      if (typeof want === 'string') { if (typeof v === 'string' && compare(v, want) === 0) { hit = i; break; } }
      else if (typeof v === 'number') { if (v <= want) hit = i; else break; }
    }
    if (hit < 0) throw ERR;
    if (off === 0 && typeof want === 'string') return hit;
    const v = at(hit, off); return v === null ? 0 : v;
  }
  function cellInfo(attr, c, r, x) {
    const s = x.sheet, cell = s.get(c, r), fb = cell ? cell.f : s.blankFmt;
    switch (attr.toLowerCase()) {
      case 'row': return r + 1; case 'col': return c + 1; case 'width': return s.width(c);
      case 'address': case 'coord': return '$' + colName(c) + '$' + (r + 1);
      case 'contents': { const v = s.read(c, r); if (isErr(v)) throw v; return v === null ? 0 : v; }
      case 'type': { const v = s.read(c, r); return v === null ? 'b' : typeof v === 'string' ? 'l' : 'v'; }
      case 'prefix': return cell && cell.k === 'l' ? cell.p : '';
      case 'protect': return fb & 0x80 ? 1 : 0;
      case 'format': return fmtCode(fb & 0x7f) || fmtCode(s.globalFmt) || 'G';
      case 'filename': return s.path || '';
      default: throw ERR;
    }
  }
  const T = f => (a, x) => f(...a.map(n => num(x.ev(n))));           // plain numeric function
  const err0 = (bad, v) => { if (bad) throw ERR; return v; };
  const FUNCS = {
    NA: () => { throw NA; }, ERR: () => { throw ERR; }, PI: () => Math.PI, TRUE: () => 1, FALSE: () => 0, RAND: () => Math.random(),
    ABS: T(Math.abs), INT: T(Math.trunc), SQRT: T(Math.sqrt), LOG: T(x => Math.log10(x)), LN: T(Math.log), EXP: T(Math.exp),
    SIN: T(Math.sin), COS: T(Math.cos), TAN: T(Math.tan), ASIN: T(Math.asin), ACOS: T(Math.acos), ATAN: T(Math.atan),
    ATAN2: T((x, y) => err0(!x && !y, Math.atan2(y, x))),
    MOD: T((x, y) => x - y * Math.trunc(x / y)), ROUND: T((x, n) => round(x, Math.trunc(n))),
    IF: (a, x) => x.ev(num(x.ev(a[0])) ? a[1] : a[2]),
    CHOOSE: (a, x) => { const i = Math.trunc(num(x.ev(a[0]))); return x.ev(err0(i < 0 || i > a.length - 2, a[i + 1])); },
    ISNA: (a, x) => tryErr(a[0], x) === NA ? 1 : 0, ISERR: (a, x) => tryErr(a[0], x) === ERR ? 1 : 0,
    ISNUMBER: (a, x) => typeof tryErr(a[0], x) === 'string' ? 0 : 1, ISSTRING: (a, x) => typeof tryErr(a[0], x) === 'string' ? 1 : 0,
    DATE: T((y, m, d) => num(dateSerial(Math.trunc(y), Math.trunc(m), Math.trunc(d)))), NOW: (a, x) => nowSerial(x.sheet.clock()),
    DAY: T(n => err0(!serialDate(n), serialDate(n)).d), MONTH: T(n => err0(!serialDate(n), serialDate(n)).m), YEAR: T(n => err0(!serialDate(n), serialDate(n)).y),
    TIME: T((h, m, s) => err0(h < 0 || h > 23 || m < 0 || m > 59 || s < 0 || s > 59, (Math.trunc(h) * 3600 + Math.trunc(m) * 60 + Math.trunc(s)) / 86400)),
    HOUR: T(n => serialTime(n).h), MINUTE: T(n => serialTime(n).m), SECOND: T(n => serialTime(n).s),
    DATEVALUE: (a, x) => num(parseDate(str(x.ev(a[0])))), TIMEVALUE: (a, x) => num(parseTime(str(x.ev(a[0])))),
    PMT: T((p, i, n) => i ? p * i / (1 - (1 + i) ** -n) : p / n), PV: T((p, i, n) => i ? p * (1 - (1 + i) ** -n) / i : p * n),
    FV: T((p, i, n) => i ? p * ((1 + i) ** n - 1) / i : p * n), RATE: T((fv, pv, n) => (fv / pv) ** (1 / n) - 1),
    TERM: T((p, i, fv) => i ? Math.log(1 + fv * i / p) / Math.log(1 + i) : fv / p), CTERM: T((i, fv, pv) => Math.log(fv / pv) / Math.log(1 + i)),
    SLN: T((c, s, n) => (c - s) / n), SYD: T((c, s, n, p) => (c - s) * (n - p + 1) / (n * (n + 1) / 2)),
    DDB: T((c, s, n, p) => { let book = c, d = 0; for (let i = 1; i <= p; i++) { d = Math.max(0, Math.min(book * 2 / n, book - s)); book -= d; } return d; }),
    NPV: (a, x) => { const i = num(x.ev(a[0])); return gather([a[1]], x).reduce((p, v, k) => p + v / (1 + i) ** (k + 1), 0); },
    IRR: (a, x) => {
      let i = num(x.ev(a[0])); const v = gather([a[1]], x);
      for (let k = 0; k < 60; k++) { let f = 0, d = 0; v.forEach((q, j) => { f += q / (1 + i) ** j; d -= j * q / (1 + i) ** (j + 1); }); const s = f / d; i -= s; if (Math.abs(s) < 1e-10) return i; }
      throw ERR;
    },
    VLOOKUP: (a, x) => lookup(a, x, true), HLOOKUP: (a, x) => lookup(a, x, false),
    INDEX: (a, x) => { const R = asRange(a[0]), c = R.c0 + Math.trunc(num(x.ev(a[1]))), r = R.r0 + Math.trunc(num(x.ev(a[2]))); if (!inRange(R, c, r)) throw ERR; return x.ev({ t: 'ref', c, r }); },
    COLS: a => { const R = asRange(a[0]); return R.c1 - R.c0 + 1; }, ROWS: a => { const R = asRange(a[0]); return R.r1 - R.r0 + 1; },
    CELL: (a, x) => { const R = asRange(a[1]); return cellInfo(str(x.ev(a[0])), R.c0, R.r0, x); },
    CELLPOINTER: (a, x) => cellInfo(str(x.ev(a[0])), x.sheet.pointer.c, x.sheet.pointer.r, x),
    '@': (a, x) => { const t = str(x.ev(a[0])), m = LINK.exec(t); if (m) { const v = x.sheet.link ? x.sheet.link(m[1], m[2]) : ERR; if (isErr(v)) throw v; return v; } const R = x.sheet.resolve(t); if (!R || R.c0 !== R.c1 || R.r0 !== R.r1) throw ERR; return x.ev({ t: 'ref', c: R.c0, r: R.r0 }); },
    LENGTH: (a, x) => str(x.ev(a[0])).length, UPPER: (a, x) => str(x.ev(a[0])).toUpperCase(), LOWER: (a, x) => str(x.ev(a[0])).toLowerCase(),
    PROPER: (a, x) => str(x.ev(a[0])).toLowerCase().replace(/(^|[^a-z])([a-z])/g, (m, p, q) => p + q.toUpperCase()),
    TRIM: (a, x) => str(x.ev(a[0])).trim().replace(/ +/g, ' '), CLEAN: (a, x) => str(x.ev(a[0])).replace(/[\x00-\x1f]/g, ''),
    LEFT: (a, x) => str(x.ev(a[0])).slice(0, pos(x, a[1])), RIGHT: (a, x) => { const s = str(x.ev(a[0])); return s.slice(Math.max(0, s.length - pos(x, a[1]))); },
    MID: (a, x) => { const s = str(x.ev(a[0])), i = pos(x, a[1]); return s.slice(i, i + pos(x, a[2])); },
    FIND: (a, x) => { const i = str(x.ev(a[1])).indexOf(str(x.ev(a[0])), pos(x, a[2])); return err0(i < 0, i); },
    REPLACE: (a, x) => { const s = str(x.ev(a[0])), i = pos(x, a[1]); return s.slice(0, i) + str(x.ev(a[3])) + s.slice(i + pos(x, a[2])); },
    REPEAT: (a, x) => str(x.ev(a[0])).repeat(pos(x, a[1])), EXACT: (a, x) => str(x.ev(a[0])) === str(x.ev(a[1])) ? 1 : 0,
    CHAR: T(n => err0(n < 1 || n > 255, String.fromCharCode(n))), CODE: (a, x) => { const s = str(x.ev(a[0])); return err0(!s, s.charCodeAt(0)); },
    STRING: T((n, d) => { const s = formatNumber(n, Math.trunc(d) & 15, 240); return s; }),
    VALUE: (a, x) => { const v = x.ev(a[0]); if (typeof v === 'number') return v; const s = v.trim().replace(/[$,]/g, ''); if (!s) return 0; return err0(!/^[+-]?(\d+\.?\d*|\.\d+)(e[+-]?\d+)?%?$/i.test(s), parseFloat(s) / (s.endsWith('%') ? 100 : 1)); },
    S: (a, x) => { const R = asRange(a[0]), v = x.sheet.read(R.c0, R.r0); return typeof v === 'string' ? v : ''; },
    N: (a, x) => { const R = asRange(a[0]), v = x.sheet.read(R.c0, R.r0); return typeof v === 'number' ? v : 0; }
  };
  const pos = (x, n) => { const v = Math.trunc(num(x.ev(n))); return err0(v < 0, v); };
  const tryErr = (n, x) => { try { return x.ev(n); } catch (e) { if (isErr(e)) return e; throw e; } };
  for (const n in STAT) {
    FUNCS[n] = (a, x) => STAT[n](gather(a, x));
    FUNCS['D' + n] = (a, x) => {
      const R = asRange(a[0]), off = Math.trunc(num(x.ev(a[1]))), vals = [];
      if (off < 0 || off > R.c1 - R.c0) throw ERR;
      for (const r of matchRecords(x.sheet, R, asRange(a[2]))) { const v = x.sheet.read(R.c0 + off, r); if (v !== null) vals.push(num(v)); }
      return STAT[n](vals);
    };
  }

  const blankGraph = () => ({ type: 'line', X: null, A: null, B: null, C: null, D: null, E: null, F: null, legend: {}, titles: {}, grid: '', lines: {}, y: { auto: true, lo: 0, hi: 0 }, x: { auto: true, lo: 0, hi: 0 }, skip: 1, color: true, three: false });

  // Database criteria, shared by the @D functions and /Data Query [spec].
  function matchRecords(sheet, R, crit) {
    const field = v => typeof v === 'string' ? v.trim().toUpperCase() : null, heads = {};
    for (let c = R.c0; c <= R.c1; c++) { const h = field(sheet.read(c, R.r0)); if (h && !(h in heads)) heads[h] = c; }
    const wild = p => { const no = p[0] === '~', s = no ? p.slice(1) : p; const re = new RegExp('^' + s.replace(/[.+^${}()|[\]\\]/g, '\\$&').replace(/\?/g, '.').replace(/\*.*$/, '.*') + '$', 'i'); return v => (typeof v === 'string' && re.test(v)) !== no; };
    // A label such as <30000 or >=M compares [file: TUTOR11.WK1, J4]
    const compare = (op, t) => { const n = /^[-+]?[\d.,$]+(E[-+]?\d+)?%?$/i.test(t) ? parseFloat(t.replace(/[$,]/g, '')) / (t.endsWith('%') ? 100 : 1) : NaN, w = isNaN(n) ? t.toUpperCase() : n;
      return v => { if (typeof v !== typeof w) return op === '<>'; const x = typeof v === 'string' ? v.toUpperCase() : v; return op === '<' ? x < w : op === '>' ? x > w : op === '<=' ? x <= w : op === '>=' ? x >= w : op === '=' ? x === w : x !== w; }; };
    const label = p => { const m = /^(<=|>=|<>|<|>|=)\s*(.+)$/.exec(p); return m ? compare(m[1], m[2].trim()) : wild(p); };
    const rows = [];
    for (let k = crit.r0 + 1; k <= crit.r1; k++) {
      const tests = [];
      for (let c = crit.c0; c <= crit.c1; c++) {
        const cell = sheet.get(c, k); if (!cell || cell.k === 'b') continue;
        if (cell.k === 'f') { tests.push(r => { const v = evaluate(shiftAst(cell.ast, 0, r - R.r0 - 1), sheet, cell); return !isErr(v) && !!num(v); }); continue; }
        const col = heads[field(sheet.read(c, crit.r0))]; if (col === undefined) continue;
        const want = sheet.read(c, k), t = typeof want === 'string' ? label(want) : v => v === want;
        tests.push(r => t(sheet.read(col, r)));
      }
      rows.push(tests);                                             // an empty criteria row matches everything
    }
    const out = [];
    for (let r = R.r0 + 1; r <= R.r1; r++) if (rows.some(ts => ts.every(t => t(r)))) out.push(r);
    return out;
  }

  // ----------------------------------------------------------- number formats
  // Format byte: bit 7 = protected, bits 4-6 = type, bits 0-3 = decimals or
  // sub-type. [file] confirms 0x7F default, 0x71 General, 0x76 Hidden, 0x2n, 0x3n.
  const DATE_SUB = { 2: 'D1', 3: 'D2', 4: 'D3', 9: 'D4', 10: 'D5', 7: 'D6', 8: 'D7', 11: 'D8', 12: 'D9' };
  function fmtCode(f) {
    f &= 0x7f; const lo = f & 15;
    switch (f >> 4) {
      case 0: return 'F' + lo; case 1: return 'S' + lo; case 2: return 'C' + lo; case 3: return 'P' + lo; case 4: return ',' + lo;
      case 7: return { 0: '+', 1: 'G', 5: 'T', 6: 'H' }[lo] || DATE_SUB[lo] || '';
      default: return '';
    }
  }
  const p2 = n => String(n).padStart(2, '0');
  function group(a, d) { const [i, f] = a.toFixed(d).split('.'); return i.replace(/\B(?=(\d{3})+$)/g, ',') + (f ? '.' + f : ''); }
  function sci(v, d) { return v.toExponential(d).replace(/e([+-])(\d+)$/, (m, s, x) => 'E' + s + x.padStart(2, '0')); }
  function general(v, w) {
    if (v === 0) return '0';
    const a = Math.abs(v), sign = v < 0 ? 1 : 0, ints = a >= 1 ? Math.floor(Math.log10(a) + 1e-12) + 1 : 1;
    if (ints + sign <= w && ints <= 15 && a >= 1e-9) {
      const d = Math.max(0, Math.min(15 - ints, w - ints - sign - 1));
      let s = v.toFixed(d); if (s.includes('.')) s = s.replace(/\.?0+$/, '');
      if (parseFloat(s) !== 0 && s.length <= w && (a >= 1 || Math.abs(parseFloat(s) - v) <= a * 0.005)) return s;
    }
    for (let d = 14; d >= 0; d--) { const s = sci(v, d).replace(/(\.\d*?)0+E/, '$1E').replace('.E', 'E'); if (s.length <= w) return s; }
    return '*'.repeat(w + 1);
  }
  // text for a value; w is the number of character positions available
  function formatNumber(v, f, w, opt) {
    f &= 0x7f; const lo = f & 15, a = Math.abs(v), o = opt || {}, neg = v < 0 && +a.toFixed(lo) !== 0;
    const paren = s => !neg ? s : o.negSign ? '-' + s : '(' + s + ')';
    switch (f >> 4) {
      case 0: return (neg ? '-' : '') + a.toFixed(lo);
      case 1: return sci(v, lo);
      case 2: return paren('$' + group(a, lo));
      case 3: return ((a * 100).toFixed(lo) !== (0).toFixed(lo) && v < 0 ? '-' : '') + (+(a * 100).toPrecision(15)).toFixed(lo) + '%';
      case 4: return paren(group(a, lo));
    }
    if (lo === 0) { const n = Math.trunc(v); return n === 0 ? '.' : (n > 0 ? '+' : '-').repeat(Math.abs(n)); }
    if (lo === 6) return '';
    const code = DATE_SUB[lo];
    if (code) {
      const d = serialDate(v), t = serialTime(v), bad = '*'.repeat(w + 1), ap = t.h < 12 ? 'AM' : 'PM', h = t.h % 12 || 12;
      if (code < 'D6' && !d) return bad;
      switch (code) {
        case 'D1': return p2(d.d) + '-' + MON[d.m - 1] + '-' + p2(d.y % 100); case 'D2': return p2(d.d) + '-' + MON[d.m - 1];
        case 'D3': return MON[d.m - 1] + '-' + p2(d.y % 100); case 'D4': return p2(d.m) + '/' + p2(d.d) + '/' + p2(d.y % 100); case 'D5': return p2(d.m) + '/' + p2(d.d);
        case 'D6': return p2(h) + ':' + p2(t.m) + ':' + p2(t.s) + ' ' + ap; case 'D7': return p2(h) + ':' + p2(t.m) + ' ' + ap;
        case 'D8': return p2(t.h) + ':' + p2(t.m) + ':' + p2(t.s); default: return p2(t.h) + ':' + p2(t.m);
      }
    }
    return general(v, w);
  }

  // ------------------------------------------------------------------- sheet
  // Cells are immutable apart from a formula's cached value v, so an undo
  // snapshot is just a copy of the Map.
  //   {k:'l', p:prefix, s:text, f}  {k:'n', v, f}  {k:'f', ast, v, f}  {k:'b', f}
  class Sheet {
    constructor() {
      this.cells = new Map(); this.widths = {}; this.hidden = new Set(); this.names = new Map();
      this.globalWidth = 9; this.globalFmt = 0x71; this.labelPrefix = "'"; this.blankFmt = 0xff;
      this.manual = false; this.order = 'Natural'; this.iterations = 1; this.protect = false; this.zero = null;
      this.pointer = { c: 0, r: 0 }; this.origin = { c: 0, r: 0 }; this.titles = null;
      this.set1 = { print: null, fill: null, sort: null, key1: null, key2: null, input: null, criteria: null, output: null };
      this.circ = null; this.needCalc = false; this.path = ''; this.records = null; this.clock = () => new Date(); this.graph = blankGraph(); this.graphs = {};                     // current graph; named ones as JSON
      this.printSet = null; this.lastQuery = null; this.link = null;   // link(file, ref) -> value, supplied by the App
     
    }
    get(c, r) { return this.cells.get(key(c, r)); }
    put(c, r, cell) { if (cell) this.cells.set(key(c, r), cell); else this.cells.delete(key(c, r)); }
    width(c) { return this.hidden.has(c) ? 0 : this.widths[c] || this.globalWidth; }
    fmt(c, r) { const x = this.get(c, r); return x ? x.f : this.blankFmt; }
    isBlank(c, r) { const x = this.get(c, r); return !x || x.k === 'b'; }
    // value as formulas see it: number, string, ERR/NA, or null when blank
    read(c, r) {
      const x = this.get(c, r);
      if (!x || x.k === 'b') return null;
      if (x.k === 'l') return x.p === '\\' ? x.s : x.s;
      if (x.k === 'f' && this.pass && x.pass !== this.pass) throw new Need(x);
      return x.v;
    }
    eachIn(R, fn) {
      if ((R.r1 - R.r0 + 1) * (R.c1 - R.c0 + 1) > this.cells.size * 2) { for (const k of this.sortedKeys()) { const c = k % MAXC, r = (k - c) / MAXC; if (inRange(R, c, r)) fn(c, r); } return; }
      for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) fn(c, r);
    }
    sortedKeys() { return [...this.cells.keys()].sort((a, b) => a - b); }
    extent() { let c = 0, r = 0; for (const [k, x] of this.cells) { if (x.k === 'b') continue; c = Math.max(c, k % MAXC); r = Math.max(r, Math.floor(k / MAXC)); } return { c, r }; }

    // names
    nameRange(n) { const e = this.names.get(n.toUpperCase()); return e && e.R ? e.R : null; }
    nameOf(R) { for (const [n, e] of this.names) if (e.R && e.R.c0 === R.c0 && e.R.r0 === R.r0 && e.R.c1 === R.c1 && e.R.r1 === R.r1) return n; return null; }
    // "A1", "A1..B2", "NAME" or "$NAME" -> range, or null
    resolve(text) {
      const s = text.trim(), one = parseCell(s); if (one) return { c0: one.c, r0: one.r, c1: one.c, r1: one.r };
      const m = /^(.+?)\.+(.+)$/.exec(s);
      if (m) { const a = this.resolve(m[1]), b = this.resolve(m[2]); if (a && b) return norm({ c0: a.c0, r0: a.r0, c1: b.c1, r1: b.r1 }); }
      return this.nameRange(s.replace(/^\$/, ''));
    }

    // typed text -> cell; throws ParseError when a value does not parse
    makeCell(text, f) {
      if (/^['"^\\|]/.test(text)) return { k: 'l', p: text[0], s: text.slice(1), f };
      if (!/^[-+0-9.(@#$]/.test(text)) return { k: 'l', p: this.labelPrefix, s: text, f };
      const t = text.trim(), m = /^[+-]?\$?(\d+\.?\d*|\.\d+)(E[+-]?\d+)?%?$/i.exec(t);
      if (m) { const v = parseFloat(t.replace('$', '')) / (t.endsWith('%') ? 100 : 1); if (Math.abs(v) >= 1e100) throw new ParseError('range', 0); return { k: 'n', v, f }; }
      const q = /^\+<<([^<>]+)>>([^\s<>]+)$/.exec(t);
      if (q) { const name = q[1].trim().toUpperCase(); return { k: 'f', ast: { t: 'fn', name: '@', args: [{ t: 'str', v: '<<' + name + (/\.[^\\]*$/.test(name) ? '' : '.WK1') + '>>' + q[2].toUpperCase() }] }, v: 0, f }; }
      return { k: 'f', ast: parse(t, this), v: 0, f };
    }
    enter(c, r, text) { const x = this.makeCell(text, this.fmt(c, r)); this.put(c, r, x); return x; }
    contents(c, r) {
      const x = this.get(c, r); if (!x || x.k === 'b') return '';
      return x.k === 'l' ? x.p + x.s : x.k === 'n' ? numText(x.v) : decompile(x.ast, this);
    }

    // Natural-order recalculation without recursion between cells, so a chain
    // of thousands of dependent cells cannot overflow the stack.
    recalc(R) {
      this.pass = {}; if (!R) { this.circ = null; this.needCalc = false; }
      const todo = [];
      for (const k of this.sortedKeys()) { const x = this.cells.get(k); if (x.k !== 'f') continue; const c = k % MAXC, r = (k - c) / MAXC; if (R && !inRange(R, c, r)) { x.pass = this.pass; continue; } x.c = c; x.r = r; todo.push(x); }
      try {
        for (let n = 0; n < (this.circWas ? this.iterations : 1) || n === 0; n++) {
          if (n) this.pass = {};
          for (const root of todo) {
            const stack = [root], busy = new Set([root]);
            while (stack.length) {
              const x = stack[stack.length - 1];
              if (x.pass !== this.pass) {
                try { x.v = evaluate(x.ast, this, x); x.pass = this.pass; }
                catch (e) {
                  if (!(e instanceof Need)) throw e;
                  if (busy.has(e.cell)) { if (!this.circ) this.circ = a1(e.cell.c, e.cell.r); e.cell.pass = this.pass; }
                  else { stack.push(e.cell); busy.add(e.cell); }
                  continue;
                }
              }
              stack.pop(); busy.delete(x);
            }
          }
        }
      } finally { this.pass = null; this.circWas = !!this.circ; }
    }

    // ---- structure
    mapAll(fn) {                                                    // rewrite references everywhere
      for (const [k, x] of this.cells) if (x.k === 'f') { const ast = mapRefs(x.ast, fn); this.cells.set(k, { ...x, ast }); }
      const range = R => { if (!R) return R; const a = fn({ c: R.c0, r: R.r0 }), b = fn({ c: R.c1, r: R.r1 }); return a && b ? { ...R, c0: a.c, r0: a.r, c1: b.c, r1: b.r } : null; };
      for (const [n, e] of this.names) this.names.set(n, { ...e, R: range(e.R) });
      for (const s in this.set1) this.set1[s] = this.set1[s] && this.set1[s].c0 !== undefined ? range(this.set1[s]) : this.set1[s];
      const graph = G => { const q = { ...G }; for (const k of 'XABCDEF') q[k] = range(q[k]); return q; };
      this.graph = graph(this.graph); this.graphs = Object.fromEntries(Object.entries(this.graphs).map(([n, j]) => [n, JSON.stringify(graph(JSON.parse(j)))]));
    }
    // insert (n > 0) or delete (n < 0) rows/columns starting at `at`
    splice(axis, at, n) {
      const max = axis === 'r' ? MAXR : MAXC, del = n < 0 ? -n : 0, ext = this.extent();
      if (n > 0 && (axis === 'r' ? ext.r : ext.c) + n >= max && ext[axis] >= at) throw new LotusError('Worksheet full');
      const mv = i => del ? (i < at ? i : i < at + del ? null : i - del) : i < at ? i : i + n;
      this.mapAll(a => { const q = mv(a[axis]); return q === null ? null : { c: a.c, r: a.r, [axis]: q }; });
      const next = new Map();
      for (const k of this.sortedKeys()) { const p = { c: k % MAXC, r: Math.floor(k / MAXC) }, q = mv(p[axis]); if (q === null || q >= max) continue; p[axis] = q; next.set(key(p.c, p.r), this.cells.get(k)); }
      this.cells = next;
      if (axis === 'c') {
        const w = {}; for (const c in this.widths) { const q = mv(+c); if (q !== null && q < max) w[q] = this.widths[c]; } this.widths = w;
        this.hidden = new Set([...this.hidden].map(mv).filter(q => q !== null && q < max));
      }
    }
    guard(c, r) { if (this.protect && this.fmt(c, r) & 0x80) throw new LotusError('Protected cell'); }
    erase(R) { this.eachIn(R, (c, r) => { const x = this.get(c, r); if (!x) return; this.guard(c, r); this.put(c, r, (x.f & 0x7f) !== 0x7f || !(x.f & 0x80) ? { k: 'b', f: x.f } : null); }); }
    copy(F, to, valuesOnly) {
      const h = F.r1 - F.r0 + 1, w = F.c1 - F.c0 + 1, reps = h === 1 ? to.r1 - to.r0 + 1 : 1, cols = w === 1 ? to.c1 - to.c0 + 1 : 1, src = [];
      if (to.r0 + h * reps > MAXR || to.c0 + w * cols > MAXC) throw new LotusError('Cannot Move or Copy data beyond worksheet boundaries');
      for (let r = 0; r < h; r++) for (let c = 0; c < w; c++) src.push([c, r, this.get(F.c0 + c, F.r0 + r)]);
      for (let i = 0; i < reps; i++) for (let j = 0; j < cols; j++) for (const [c, r, x] of src) {
        const tc = to.c0 + j + c, tr = to.r0 + i + r; this.guard(tc, tr);
        if (x && x.k === 'f') this.put(tc, tr, valuesOnly ? this.frozen(x) : { ...x, ast: shiftAst(x.ast, tc - F.c0 - c, tr - F.r0 - r) });
        else this.put(tc, tr, x);
      }
    }
    frozen(x) { return typeof x.v === 'number' ? { k: 'n', v: x.v, f: x.f } : typeof x.v === 'string' ? { k: 'l', p: "'", s: x.v, f: x.f } : { k: 'f', ast: { t: 'fn', name: x.v.n, args: [] }, v: x.v, f: x.f }; }
    move(F, c, r) {
      const dc = c - F.c0, dr = r - F.r0, D = { c0: c, r0: r, c1: F.c1 + dc, r1: F.r1 + dr }, held = [];
      if (D.c1 >= MAXC || D.r1 >= MAXR) throw new LotusError('Cannot Move or Copy data beyond worksheet boundaries');
      this.eachIn(D, (x, y) => { if (!inRange(F, x, y)) this.guard(x, y); });
      this.mapAll(a => inRange(F, a.c, a.r) ? { c: a.c + dc, r: a.r + dr } : inRange(D, a.c, a.r) ? null : { c: a.c, r: a.r });
      this.eachIn(F, (x, y) => { const q = this.get(x, y); if (q) held.push([x, y, q]); });
      for (const [k] of [...this.cells]) if (inRange(D, k % MAXC, Math.floor(k / MAXC))) this.cells.delete(k);
      for (const [x, y] of held) this.put(x, y, null);
      for (const [x, y, q] of held) this.put(x + dc, y + dr, q);
    }
    links() { const s = new Set(); for (const x of this.cells.values()) { const m = x.k === 'f' && linkOf(x.ast); if (m) s.add(m[1]); } return [...s].sort(); }
    snapshot() { const s = Object.assign(new Sheet(), this); s.cells = new Map(this.cells); s.names = new Map(this.names); s.widths = { ...this.widths }; s.hidden = new Set(this.hidden); s.set1 = { ...this.set1 }; s.pointer = { ...this.pointer }; s.origin = { ...this.origin }; return s; }

    // ---- display
    // {s, left}: s is exactly `w` wide for values; labels (left=true) may be
    // longer and spill into blank neighbours.
    display(c, r, w, opt) {
      const x = this.get(c, r); if (!x || x.k === 'b' || !w) return { s: '', left: true };
      const f = (x.f & 0x7f) === 0x7f ? this.globalFmt : x.f & 0x7f;
      if (f === 0x76) return { s: '', left: true };
      if (x.k === 'f' && f === 0x75) return { s: decompile(x.ast, this).slice(0, w), left: true, clip: true };
      let v = x.k === 'l' ? x.s : x.v, p = x.k === 'l' ? x.p : "'";
      if (typeof v === 'string') {
        if (p === '\\') return { s: v ? v.repeat(Math.ceil(w / v.length)).slice(0, w) : '', left: true, clip: true };
        if (p === '"' && v.length < w) return { s: v.padStart(w - 1), left: true };
        if (p === '^' && v.length < w) return { s: ' '.repeat(Math.floor((w - v.length) / 2)) + v, left: true };
        return { s: v, left: true };
      }
      if (isErr(v)) return { s: (v.n + ' ').padStart(w), left: false };
      if (v === 0 && this.zero !== null) return { s: this.zero, left: true };
      // The last position stays empty, except for a closing ) or % [guess for %]
      const s = formatNumber(v, f === 0x75 ? 0x71 : f, w - 1, opt), tail = /[)%]$/.test(s);
      if (s.length > (tail ? w : w - 1)) return { s: '*'.repeat(w), left: false };
      return { s: tail ? s.padStart(w) : (s + ' ').padStart(w), left: false };
    }
  }

  g.Engine = { blankGraph, MAXC, MAXR, ERR, NA, isErr, LotusError, ParseError, colName, colNum, a1, key, norm, rangeText, inRange, parseCell, parse, decompile, decodeRPN, encodeRPN, mapRefs, shiftAst, evaluate, matchRecords, numText, formatNumber, fmtCode, dateSerial, serialDate, serialTime, nowSerial, MON, FN, FN_BY_NAME, FUNCS, num, Sheet };
})(window);
