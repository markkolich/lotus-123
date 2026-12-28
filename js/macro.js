/* macro.js - the macro interpreter.
 *
 * A macro is a column of labels. Characters are typed into the program one at
 * a time, ~ is Enter, {NAME} is a key or a command. A blank or non-label cell
 * ends the routine. Interactive commands ({?}, {GETLABEL}, {MENUBRANCH} ...)
 * set `waiting`; the keyboard then goes to the program until they finish.
 */
(function (g) {
  'use strict';
  const E = g.Engine, { LotusError, ParseError, a1, isErr } = E;
  const KEYS = { U: 'UP', UP: 'UP', D: 'DOWN', DOWN: 'DOWN', L: 'LEFT', LEFT: 'LEFT', R: 'RIGHT', RIGHT: 'RIGHT', HOME: 'HOME', END: 'END', PGUP: 'PGUP', PGDN: 'PGDN', BIGLEFT: 'BIGLEFT', BIGRIGHT: 'BIGRIGHT', ESC: 'ESC', ESCAPE: 'ESC', BS: 'BS', BACKSPACE: 'BS', DEL: 'DEL', DELETE: 'DEL', INS: 'INS', INSERT: 'INS', HELP: 'F1', EDIT: 'F2', NAME: 'F3', ABS: 'F4', GOTO: 'F5', WINDOW: 'F6', QUERY: 'F7', TABLE: 'F8', CALC: 'F9', GRAPH: 'F10', MENU: '/', '~': '~', '{': '{', '}': '}' };
  const TYPED = { ...KEYS, ENTER: 'ENTER', BREAK: 'BREAK', RUN: 'ALT-F3', UNDO: 'ALT-F4', LEARN: 'ALT-F5', STEP: 'ALT-F2' };   // extra names for parseKeys

  // length of the {...} starting at i, respecting quotes; -1 if unclosed
  function braceEnd(s, i) { if (/^\{[{}]\}/.test(s.slice(i))) return 3; let q = false; for (let j = i + 1; j < s.length; j++) { if (s[j] === '"') q = !q; else if (s[j] === '}' && !q) return j - i + 1; } return -1; }
  function splitArgs(s) { const out = []; let cur = '', q = false, depth = 0; for (const ch of s) { if (ch === '"') q = !q; if (!q && ch === '(') depth++; if (!q && ch === ')') depth--; if ((ch === ',' || ch === ';') && !q && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch; } if (cur.trim() || out.length) out.push(cur.trim()); return out; }
  // "/wcs{RIGHT 3}~" -> key names, for the harness and ?keys=
  function parseKeys(s) {
    const out = [];
    for (let i = 0; i < s.length;) {
      if (s[i] === '~') { out.push('ENTER'); i++; continue; }
      if (s[i] !== '{') { out.push(s[i++]); continue; }
      const n = braceEnd(s, i), [name, arg] = s.slice(i + 1, i + n - 1).split(' '); i += n;
      if (name === 'MACRO') { out.push('MACRO:' + arg); continue; }
      const k = TYPED[name.toUpperCase()]; if (!k) throw new Error('unknown key {' + name + '}'); for (let j = 0; j < (+arg || 1); j++) out.push(k);
    }
    return out;
  }

  class Macro {
    constructor(app) { this.app = app; this.step = false; this.files = null; this.clear(); }
    clear() { this.stack = []; this.waiting = null; this.typeahead = []; this.onerror = null; this.breakOff = false; if (this.timer) clearTimeout(this.timer); this.timer = null; }
    get running() { return this.stack.length > 0; }
    get top() { return this.stack[this.stack.length - 1]; }
    type(s) { for (const k of parseKeys(s)) this.app.key(k); }

    startNamed(n) { const R = this.app.sheet.nameRange(n); if (!R) return this.app.beep(); this.start(R.c0, R.r0); }
    start(c, r) { const app = this.app; this.clear(); app.before = app.undoOn ? app.sheet.snapshot() : null; this.stack = [{ c, r, pos: 0 }]; this.pump(); }
    stop() { const app = this.app; this.clear(); app.panelOff = app.windowsOff = false; app.borders = true; }
    caught(msg) {                                                   // true if {ONERROR} deals with it
      const h = this.onerror; if (!h) { this.stop(); return false; }
      this.onerror = null; this.waiting = null; if (h.at) this.put(h.at, msg); this.stack = [{ c: h.to.c0, r: h.to.r0, pos: 0 }]; return true;
    }
    fail(e, at) { if (!(e instanceof LotusError)) throw e; this.app.fail(at && !this.onerror ? e.message + ' (' + a1(at.c, at.r) + ')' : e.message); }
    where() { const f = this.top; return f && !f.loop ? a1(f.c, f.r) + ': ' + (this.source(f) || '').slice(f.pos, f.pos + 60) : ''; }

    userKey(k) {
      const app = this.app, w = this.waiting;
      if (k === 'BREAK') { if (!this.breakOff) { app.frames = []; app.entry = null; app.list = null; app.fail('Break'); if (this.running) this.pump(); } return; }
      if (!w) { if (this.step) this.pump(1); else this.typeahead.push(k); return; }
      if (app.error) return app.press(k);
      if (w.type === '?') { if (k === 'ENTER' && !app.list) { this.waiting = null; } else return app.press(k); }
      else if (w.type === 'get') { this.waiting = null; this.put(w.at, this.keyText(k)); }
      else if (w.type === 'time') { this.typeahead.push(k); return; }
      else { app.press(k); if (app.frames.includes(w.frame) || app.error) return; this.waiting = null; }
      this.pump();
    }
    keyText(k) { if (k.length === 1) return k; if (k === 'ENTER') return '~'; const n = Object.keys(KEYS).find(x => KEYS[x] === k && x.length > 1); return '{' + (n || k) + '}'; }

    pump(limit) {
      const app = this.app; let n = limit || (this.step ? 0 : 4000);
      while (this.running && !this.waiting && n-- > 0) this.one();
      if (this.running && !this.waiting && !this.step && !this.timer) this.timer = setTimeout(() => { this.timer = null; this.pump(); }, 0);
      if (!this.running) this.stop();
      app.onchange();
    }
    source(f) { const x = this.app.sheet.get(f.c, f.r); if (!x) return null; const v = x.k === 'l' ? x.s : x.k === 'f' && typeof x.v === 'string' ? x.v : null; return v === '' ? null : v; }
    one() {                                                         // one instruction
      const f = this.top, app = this.app; if (f.loop) return this.loop(f);
      const s = this.source(f); if (s === null) { this.stack.pop(); return; }
      if (f.pos >= s.length) { f.pos = 0; f.r++; return; }
      const at = { c: f.c, r: f.r }, ch = s[f.pos], x = /^\/X[IGCRQMNL]/i.test(s.slice(f.pos)) && app.ready && /^\/X([A-Z])([^~]*)~?/i.exec(s.slice(f.pos));
      try {
        if (x) { f.pos += x[0].length; this.slashX(x[1].toUpperCase(), x[2], f); }
        else if (ch === '~') { f.pos++; app.press('ENTER'); }
        else if (ch === '{') {
          const n = braceEnd(s, f.pos); if (n < 0) throw new LotusError('Syntax error in macro key/range {...}');
          const body = s.slice(f.pos + 1, f.pos + n - 1); f.pos += n; this.command(body, f);
        } else { f.pos++; app.press(ch); }
      } catch (e) { if (e instanceof ParseError) e = new LotusError('Invalid expression'); this.fail(e, at); }
      if (app.error && this.running) this.stop();
    }

    // ---- argument helpers
    range(t) { const R = t && this.app.sheet.resolve(t); if (!R) throw new LotusError('Invalid range'); return R; }
    value(t) { const s = this.app.sheet, v = E.evaluate(E.parse(t, s), s, this.top); return v; }
    number(t) { if (t === undefined || t === '') throw new LotusError('Missing argument'); const v = this.value(t); if (typeof v !== 'number') throw new LotusError('Invalid integer'); return v; }
    string(t) { if (t === undefined) throw new LotusError('Missing argument'); const m = /^"([^]*)"$/.exec(t); if (m) return m[1]; if (/^[+@]/.test(t)) { const v = this.value(t); return isErr(v) ? v.n : typeof v === 'number' ? E.numText(v) : v; } return t; }
    put(R, v) { const s = this.app.sheet, f = s.fmt(R.c0, R.r0); s.guard(R.c0, R.r0); s.put(R.c0, R.r0, typeof v === 'number' ? { k: 'n', v, f } : isErr(v) ? { k: 'f', ast: { t: 'fn', name: v.n, args: [] }, v, f } : { k: 'l', p: "'", s: String(v), f }); this.app.touch(); }
    // "expr", "expr:string", "expr:value"; text that is not a formula is a label
    typed(t) { const m = /^(.*?)(?::(string|s|value|v))?$/i.exec(t), kind = (m[2] || '')[0]; if (/s/i.test(kind || '')) return this.string(m[1]); try { return this.value(m[1]); } catch (e) { if (!(e instanceof ParseError)) throw e; if (/v/i.test(kind || '')) return E.ERR; return this.string(m[1]); } }
    jump(f, R) { f.c = R.c0; f.r = R.r0; f.pos = 0; }
    call(R, args) { if (this.stack.length > 31) throw new LotusError('Too many nesting levels in macro calls'); this.stack.push({ c: R.c0, r: R.r0, pos: 0, args }); }
    ask(q, then) { const app = this.app, self = this; app.run(function* () { then(yield q); return 'macro'; }); const frame = app.frames[app.frames.length - 1]; this.waiting = { type: 'ask', frame }; return self; }
    menu(R, sub, f) {
      const s = this.app.sheet, items = []; for (let c = R.c0; items.length < 8 && !s.isBlank(c, R.r0); c++) { const n = s.read(c, R.r0), d = s.read(c, R.r0 + 1); items.push({ n: String(n), d: d === null ? ' ' : String(d) }); }
      if (!items.length) throw new LotusError('Invalid use of Menu macro command');
      const frame = { kind: 'menu', items, sel: 0, onPick: i => { const to = { c0: R.c0 + i, r0: R.r0 + 2 }; if (sub) this.call(to); else this.jump(f, to); } }; this.app.frames.push(frame); this.waiting = { type: 'ask', frame };
    }
    loop(f) {                                                       // a {FOR} between passes
      if (f.done) { this.stack.pop(); return; } const v = f.first ? f.from : this.app.sheet.read(f.at.c0, f.at.r0) + f.by; f.first = false; this.put(f.at, v);
      if (f.by > 0 ? v > f.to : f.by < 0 ? v < f.to : false) { this.stack.pop(); return; } this.call(f.sub);
    }

    command(body, f) {
      const app = this.app, m = /^(\S+)\s*([^]*)$/.exec(body.trim()); if (!m) throw new LotusError('Syntax error in macro key/range {...}');
      const name = m[1].toUpperCase(), A = splitArgs(m[2]);
      if (name === '?') { this.waiting = { type: '?' }; return; }
      if (KEYS[name]) { const n = A.length ? Math.trunc(this.number(A[0])) : 1; for (let i = 0; i < n && !app.error; i++) app.press(KEYS[name]); return; }
      const fn = Object.prototype.hasOwnProperty.call(CMDS, name) && CMDS[name]; if (fn) return fn.call(this, A, f);
      if (UNSUPPORTED.has(name)) throw new LotusError('{' + name + '} is not available in this version');
      const R = app.sheet.resolve(name); if (!R) throw new LotusError('Unrecognized key/range name {' + name + '}');
      this.call(R, A);
    }
    slashX(k, arg, f) {
      switch (k) {
        case 'I': { const v = this.value(arg); if (typeof v !== 'number' || !v) f.pos = 1e9; return; }
        case 'G': return this.jump(f, this.range(arg)); case 'C': return this.call(this.range(arg)); case 'R': return CMDS.RETURN.call(this); case 'Q': return this.stop(); case 'M': return this.menu(this.range(arg), false, f);
        default: {                                                  // /XLprompt~cell~  /XNprompt~cell~
          const s = this.source(f), rest = /^([^~]*)~/.exec(s.slice(f.pos)); let R = this.app.here; if (rest) { f.pos += rest[0].length; if (rest[1]) R = this.range(rest[1]); } return CMDS[k === 'L' ? 'GETLABEL' : 'GETNUMBER'].call(this, ['"' + arg + '"', a1(R.c0, R.r0)]);
        }
      }
    }
    file() { if (!this.files) throw new LotusError('No file is active'); return this.files; }
    save() { const F = this.file(); if (F.mode !== 'R') this.app.disk.put(F.name, Uint8Array.from(F.text, c => c.charCodeAt(0) & 255)); }
  }
  const CMDS = {
    // flow
    BRANCH(A, f) { this.jump(f, this.range(A[0])); }, DISPATCH(A, f) { const R = this.range(A[0]), v = this.app.sheet.read(R.c0, R.r0); this.jump(f, this.range(typeof v === 'string' ? v : a1(R.c0, R.r0))); },
    IF(A, f) { const v = this.value(A.join(',')); if (typeof v !== 'number' || !v) f.pos = 1e9; },
    RETURN() { this.stack.pop(); }, QUIT() { this.stop(); }, RESTART(A, f) { this.stack = [f]; },
    DEFINE(A, f) { if (!f.args || f.args.length < A.length) throw new LotusError('Missing argument'); A.forEach((t, i) => { const m = /^(.*?)(?::(\w+))?$/.exec(t), R = this.range(m[1]); this.put(R, m[2] && /^v/i.test(m[2]) ? this.value(f.args[i]) : this.string(f.args[i])); }); },
    FOR(A) { if (A.length < 5) throw new LotusError('Missing argument'); this.stack.push({ loop: true, first: true, at: this.range(A[0]), from: this.number(A[1]), to: this.number(A[2]), by: this.number(A[3]), sub: this.range(A[4]) }); },
    FORBREAK() { const i = this.stack.map(x => !!x.loop).lastIndexOf(true); if (i < 0) throw new LotusError('Macro: Invalid FORBREAK'); this.stack.length = i; },
    ONERROR(A) { this.onerror = { to: this.range(A[0]), at: A[1] ? this.range(A[1]) : null }; }, BREAKON() { this.breakOff = false; }, BREAKOFF() { this.breakOff = true; }, BREAK() { this.app.frames = []; this.app.entry = null; this.app.list = null; },
    // talking to the user
    GETLABEL(A) { const R = this.range(A[1]); this.ask({ type: 'text', prompt: this.string(A[0]) }, t => this.put(R, t)); },
    GETNUMBER(A) { const R = this.range(A[1]); this.ask({ type: 'text', prompt: this.string(A[0]) }, t => { let v; try { v = this.value(t); } catch (e) { if (!(e instanceof ParseError)) throw e; v = E.ERR; } this.put(R, typeof v === 'string' ? E.ERR : v); }); },
    GET(A) { const R = this.range(A[0]); if (this.typeahead.length) this.put(R, this.keyText(this.typeahead.shift())); else this.waiting = { type: 'get', at: R }; }, LOOK(A) { this.put(this.range(A[0]), this.typeahead.length ? this.keyText(this.typeahead[0]) : ''); },
    MENUBRANCH(A, f) { this.menu(this.range(A[0]), false, f); }, MENUCALL(A, f) { this.menu(this.range(A[0]), true, f); },
    WAIT(A) { const ms = (this.number(A[0]) - E.nowSerial(this.app.now())) * 864e5; if (ms <= 0) return; this.waiting = { type: 'time' }; this.timer = setTimeout(() => { this.timer = null; this.waiting = null; this.pump(); }, Math.min(ms, 2 ** 31 - 1)); },
    BEEP() { this.app.beep(); }, INDICATE(A) { this.app.indicator = A.length ? this.string(A[0]).slice(0, 79) : null; },
    // screen
    PANELOFF() { this.app.paint(); this.app.panelOff = true; }, PANELON() { this.app.panelOff = false; }, WINDOWSOFF() { this.app.paint(); this.app.windowsOff = true; }, WINDOWSON() { this.app.windowsOff = false; },
    BORDERSOFF() { this.app.borders = false; }, BORDERSON() { this.app.borders = true; }, FRAMEOFF() { this.app.borders = false; }, FRAMEON() { this.app.borders = true; },
    GRAPHON(A) { const G = this.app; if (A[0]) { const q = G.graphs[A[0].toUpperCase()]; if (!q) throw new LotusError('Graph does not exist'); G.graph = JSON.parse(q); } if (!/NODISPLAY/i.test(A[1] || '')) G.graphOn = true; }, GRAPHOFF() { this.app.graphOn = false; },
    // cells
    LET(A) { if (A.length < 2) throw new LotusError('Missing argument'); this.put(this.range(A[0]), this.typed(A.slice(1).join(','))); },
    PUT(A) { if (A.length < 4) throw new LotusError('Missing argument'); const R = this.range(A[0]), c = R.c0 + Math.trunc(this.number(A[1])), r = R.r0 + Math.trunc(this.number(A[2])); if (!E.inRange(R, c, r)) throw new LotusError('Invalid offset'); this.put({ c0: c, r0: r }, this.typed(A[3])); },
    BLANK(A) { this.app.sheet.erase(this.range(A[0])); this.app.touch(); },
    CONTENTS(A) { const s = this.app.sheet, to = this.range(A[0]), q = this.range(A[1]), w = A[2] ? this.number(A[2]) : s.width(q.c0); const x = s.get(q.c0, q.r0), saved = x; let d; if (A[3] && x) { s.put(q.c0, q.r0, { ...x, f: this.number(A[3]) & 0x7f }); d = s.display(q.c0, q.r0, w); s.put(q.c0, q.r0, saved); } else d = s.display(q.c0, q.r0, w); this.put(to, d.s.slice(0, w)); },
    RECALC(A) { const R = this.range(A[0]); for (let i = 0; i < (A[2] ? this.number(A[2]) : A[1] ? 50 : 1); i++) { this.app.sheet.recalc(R); if (A[1] && this.value(A[1])) break; } }, RECALCCOL(A) { CMDS.RECALC.call(this, A); },
    APPENDBELOW(A) { append(this, A, true); }, APPENDRIGHT(A) { append(this, A, false); },
    // text files
    OPEN(A, f) { const n = this.string(A[0]).toUpperCase().split('\\').pop(), mode = (A[1] || 'R')[0].toUpperCase(), b = this.app.disk.get(n); if (!b && mode !== 'W') return; this.files = { name: n, mode, text: b && mode !== 'W' ? [...b].map(x => String.fromCharCode(x)).join('') : '', pos: 0 }; if (mode === 'A') this.files.pos = this.files.text.length; if (mode === 'W') this.save(); f.pos = 1e9; },
    CLOSE() { this.files = null; }, FILESIZE(A) { this.put(this.range(A[0]), this.file().text.length); }, GETPOS(A) { this.put(this.range(A[0]), this.file().pos); }, SETPOS(A) { this.file().pos = Math.max(0, Math.trunc(this.number(A[0]))); },
    READ(A) { const F = this.file(), n = Math.trunc(this.number(A[0])); this.put(this.range(A[1]), F.text.substr(F.pos, n)); F.pos = Math.min(F.text.length, F.pos + n); }, READLN(A) { const F = this.file(), i = F.text.indexOf('\r\n', F.pos), end = i < 0 ? F.text.length : i; this.put(this.range(A[0]), F.text.slice(F.pos, end)); F.pos = i < 0 ? end : i + 2; },
    WRITE(A) { const F = this.file(), t = A.map(x => this.string(x)).join(''); if (F.mode === 'R') throw new LotusError('Error while writing file'); F.text = F.text.slice(0, F.pos) + t + F.text.slice(F.pos + t.length); F.pos += t.length; this.save(); }, WRITELN(A) { CMDS.WRITE.call(this, [...(A.length ? A : ['""']), '"\r\n"']); }
  };
  const UNSUPPORTED = new Set(['FORM', 'FORMBREAK', 'IFKEY', 'SYSTEM', 'APP1', 'APP2', 'APP3', 'APP4']);
  function append(M, A, below) {                                    // copy values to the edge of a named range and grow it
    const s = M.app.sheet, T = M.range(A[0]), F = M.range(A[1]), h = F.r1 - F.r0, w = F.c1 - F.c0, first = s.isBlank(T.c0, T.r0) && T.c0 === T.c1 && T.r0 === T.r1, c0 = below || first ? T.c0 : T.c1 + 1, r0 = below && !first ? T.r1 + 1 : T.r0;
    s.eachIn({ c0, r0, c1: c0 + w, r1: r0 + h }, (c, r) => { if (!s.isBlank(c, r)) throw new LotusError('Macro: Cannot write over data with APPEND commands'); });
    s.copy(F, { c0, r0, c1: c0, r1: r0 }, true); if (s.names.has(A[0].toUpperCase())) s.names.set(A[0].toUpperCase(), { R: { c0: T.c0, r0: T.r0, c1: Math.max(T.c1, c0 + w), r1: Math.max(T.r1, r0 + h) } }); M.app.touch();
  }
  Macro.parseKeys = parseKeys; Macro.KEYS = KEYS; Macro.CMDS = CMDS;
  g.Macro = Macro;
})(window);
