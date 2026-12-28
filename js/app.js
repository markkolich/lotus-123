/* app.js - the 1-2-3 program: a keystroke state machine over an 80x25 text
 * screen. Everything goes through press(key), whether a person or a macro is
 * typing, so macros behave exactly like the keyboard.
 *
 * Keys are single characters or names: UP DOWN LEFT RIGHT HOME END PGUP PGDN
 * BIGLEFT BIGRIGHT ENTER ESC BS DEL INS F1..F10 ALT-F1..ALT-F10 BREAK, and
 * MACRO:x for Alt+letter.
 */
(function (g) {
  'use strict';
  const E = g.Engine, { MAXC, MAXR, LotusError, ParseError, a1, rangeText, norm, inRange, colName } = E;
  // Screen geometry comes from the WINDOW1 record: borders of 4, a 72-column
  // window, 20 rows.
  const COLS = 80, ROWS = 25, GX = 4, GY = 4, GW = 72, GH = 20;
  const NORMAL = 0, REVERSE = 1, ACTIVE = 2;                        // grey/black, black/cyan, grey/blue
  const MOVES = new Set(['UP', 'DOWN', 'LEFT', 'RIGHT', 'HOME', 'PGUP', 'PGDN', 'BIGLEFT', 'BIGRIGHT']);
  const isChar = k => k.length === 1;

  // ------------------------------------------------------------- line editor
  class Line {
    constructor(text, fresh) { this.text = text || ''; this.pos = this.text.length; this.fresh = !!fresh; }
    set(t) { this.text = t; this.pos = t.length; this.fresh = false; }
    insert(s, over) { if (this.fresh) this.set(''); if (this.text.length + s.length > 240) throw new LotusError('Input line too long (240 characters max)'); this.text = this.text.slice(0, this.pos) + s + this.text.slice(this.pos + (over ? s.length : 0)); this.pos += s.length; }
    key(k, over) {
      const n = this.text.length;
      switch (k) {
        case 'LEFT': this.pos = Math.max(0, this.pos - 1); break; case 'RIGHT': this.pos = Math.min(n, this.pos + 1); break;
        case 'BIGLEFT': this.pos = Math.max(0, this.pos - 5); break; case 'BIGRIGHT': this.pos = Math.min(n, this.pos + 5); break;
        case 'HOME': this.pos = 0; break; case 'END': this.pos = n; break;
        case 'BS': if (this.fresh) { this.set(''); return true; } if (this.pos) { this.text = this.text.slice(0, this.pos - 1) + this.text.slice(this.pos); this.pos--; } break;
        case 'DEL': this.text = this.text.slice(0, this.pos) + this.text.slice(this.pos + 1); break;
        default: if (!isChar(k)) return false; this.insert(k, over); return true;
      }
      this.fresh = false; return true;
    }
  }

  // ------------------------------------------------------------- the screen
  class Buffer {
    constructor() { this.ch = Array.from({ length: ROWS }, () => new Array(COLS).fill(' ')); this.at = Array.from({ length: ROWS }, () => new Uint8Array(COLS)); this.cursor = null; }
    put(r, c, s, a) { for (let i = 0; i < s.length && c + i < COLS; i++) if (c + i >= 0) { this.ch[r][c + i] = s[i]; this.at[r][c + i] = a || 0; } }
    fill(r, c0, c1, a) { for (let c = c0; c < c1; c++) { this.ch[r][c] = ' '; this.at[r][c] = a; } }
    line(r) { return this.ch[r].join(''); }
    text() { return this.ch.map(l => l.join('').trimEnd()).join('\n'); }
  }

  class App {
    constructor(disk) {
      this.disk = disk; this.dir = 'C:\\123R23\\'; this.onchange = () => {}; this.onbeep = () => {}; this.now = () => new Date();
      this.clockMode = 'Filename'; this.beepOn = true; this.autoexec = true; this.undoOn = true; this.negSign = false; this.headers = 'blue';
      this.printer = []; this.shot = null; this.learn = null; this.vars = {}; this.capsOn = false; this.numOn = false;
      this.reset(); this.macro = new g.Macro(this);
    }
    reset(sheet) {
      this.sheet = sheet || new E.Sheet(); this.sheet.clock = () => this.now(); this.sheet.link = (file, ref) => this.disk.linked(file, ref);
      this.frames = []; this.entry = null; this.error = null; this.list = null; this.overlay = null; this.graphOn = false; this.ended = false;
      this.end = false; this.over = false; this.changed = false; this.undoState = null; this.before = null; this.learn = null; this.lastTable = null; this.presel = null;
      this.printTo = null; this.learnR = null; this.reg = null; this.fillSet = null; this.lastSearch = ''; this.marked = null; this.panelOff = this.windowsOff = false; this.indicator = null; this.borders = true;
    }
    // settings that are saved with the worksheet
    get graph() { return this.sheet.graph; } set graph(v) { this.sheet.graph = v; }
    get graphs() { return this.sheet.graphs; } set graphs(v) { this.sheet.graphs = v; }
    get print() { return this.sheet.printSet; } set print(v) { this.sheet.printSet = v; }
    get lastQuery() { return this.sheet.lastQuery; } set lastQuery(v) { this.sheet.lastQuery = v; }
    get p() { return this.sheet.pointer; }
    get here() { return { c0: this.p.c, r0: this.p.r, c1: this.p.c, r1: this.p.r }; }
    get ready() { return !this.frames.length && !this.entry && !this.error && !this.list && !this.overlay && !this.graphOn && !this.ended; }
    beep() { if (this.beepOn) this.onbeep(); }

    // ------------------------------------------------------------- keyboard
    key(k) {                                                        // from a person
      if (this.ended) { if (k === 'ENTER') { this.reset(); this.onchange(); } return; }
      if (this.macro.running) this.macro.userKey(k);
      else {
        if (this.learn && k !== 'ALT-F5') this.recordKey(k);
        if (k === 'BREAK') { this.frames = []; this.entry = null; this.error = null; this.list = null; this.overlay = null; this.end = false; }
        else if (k.startsWith('MACRO:')) { if (this.ready) this.macro.startNamed('\\' + k.slice(6).toUpperCase()); else this.beep(); }
        else this.press(k);
      }
      this.onchange();
    }
    press(k) {
      try {
        if (this.error) { if (k === 'ESC' || k === 'ENTER') this.error = null; return; }
        if (this.graphOn) { this.graphOn = false; return; }
        if (this.overlay) { const o = this.overlay; if (o.key) o.key(k); else if (k === 'ESC' || k === 'ENTER' || k === 'F1') this.overlay = null; return; }
        if (k === 'F1') { this.overlay = g.Commands.help(); return; }
        if (this.list) return this.listKey(k);
        if (this.entry && this.entry.find) return this.entryKey(k);         // editing a record during /Data Query Find
        if (this.frames.length) return this.frameKey(k);
        if (this.entry) return this.entryKey(k);
        this.readyKey(k);
      } catch (e) {
        if (e instanceof LotusError) this.fail(e.message); else throw e;
      }
    }
    fail(msg) {
      for (const f of this.frames) if (f.ask && f.ask.close) f.ask.close(this);
      this.frames = []; this.entry = null; this.list = null; this.overlay = null; this.end = false;
      if (this.macro.running && this.macro.caught(msg)) return;
      this.error = msg; this.beep();
    }

    // ---------------------------------------------------------- READY mode
    readyKey(k) {
      if (this.moveKey(k)) { this.presel = null; return; }
      if (!this.macro.running) this.before = this.undoOn ? this.sheet.snapshot() : null;
      if (k === '/' || k === '<') return this.openMenu(g.Menus.main);
      if (isChar(k)) { this.entry = { mode: /[-+0-9.(@#$]/.test(k) ? 'VALUE' : 'LABEL', ed: new Line(k) }; return; }
      const C = g.Commands;
      switch (k) {
        case 'F2': this.entry = { mode: 'EDIT', ed: new Line(this.sheet.contents(this.p.c, this.p.r)) }; break;
        case 'F4': this.presel = null; this.run(C.preselect); break;
        case 'F5': this.run(C.goto); break;
        case 'F7': if (this.lastQuery) this.run(C[this.lastQuery]); else this.beep(); break;
        case 'F8': if (this.lastTable) { g.Tables.fill(this.sheet, this.lastTable); this.touch(); } else this.beep(); break;
        case 'F9': this.sheet.recalc(); break;
        case 'F10': C.view.call(this); break;
        case 'DEL': this.sheet.guard(this.p.c, this.p.r); this.sheet.erase(this.here); this.touch(); break;
        case 'ALT-F2': this.macro.step = !this.macro.step; break;
        case 'ALT-F3': this.pickName(n => this.macro.startNamed(n), 'Select the macro to run: '); break;
        case 'ALT-F4': C.undo.call(this); break;
        case 'ALT-F5': C.toggleLearn.call(this); break;
        case 'ESC': this.presel = null; break; case 'ENTER': case 'INS': break;
        default: this.beep();
      }
    }

    // ------------------------------------------------------- moving about
    // Shared by READY and POINT. Returns false when k is not a movement key.
    moveKey(k) {
      if (k === 'END') { this.end = !this.end; return true; }
      if (!MOVES.has(k)) return false;
      const s = this.sheet, p = s.pointer, o = s.origin, t = s.titles, wasEnd = this.end; this.end = false;
      const free = this.entry || this.frames.length, minC = t && !free ? t.c1 : 0, minR = t && !free ? t.r1 : 0;
      const next = (c, d) => { do c += d; while (c >= 0 && c < MAXC && s.hidden.has(c)); return c; };
      const step = { UP: [0, -1], DOWN: [0, 1], LEFT: [-1, 0], RIGHT: [1, 0] }[k];
      if (k === 'HOME') { if (wasEnd) { const x = s.extent(); p.c = x.c; p.r = x.r; } else { p.c = minC; p.r = minR; while (s.hidden.has(p.c)) p.c++; o.c = p.c; o.r = p.r; } }
      else if (step && wasEnd) {
        const [dc, dr] = step, go = (c, r) => dc ? [next(c, dc), r] : [c, r + dr], inside = (c, r) => c >= minC && r >= minR && c < MAXC && r < MAXR;
        let [c, r] = go(p.c, p.r); if (!inside(c, r)) { this.beep(); return true; }
        const run = !s.isBlank(p.c, p.r) && !s.isBlank(c, r); let c1 = c, r1 = r;
        while (inside(c, r)) { if (run ? s.isBlank(c, r) : !s.isBlank(c, r)) { if (!run) { c1 = c; r1 = r; } break; } c1 = c; r1 = r; [c, r] = go(c, r); }
        p.c = c1; p.r = r1;
      } else if (step) {
        const c = step[0] ? next(p.c, step[0]) : p.c, r = p.r + step[1];
        if (c < minC || r < minR || c >= MAXC || r >= MAXR) this.beep(); else { p.c = c; p.r = r; }
      } else if (k === 'PGUP' || k === 'PGDN') {
        const h = GH - (t ? t.r1 - t.r0 : 0), d = k === 'PGDN' ? h : -h, r = Math.max(minR, Math.min(MAXR - 1, p.r + d));
        o.r = Math.max(minR, Math.min(MAXR - h, o.r + r - p.r)); p.r = r;
      } else if (k === 'BIGRIGHT') { const v = this.columns().filter(x => !x.title), c = next(v[v.length - 1].c, 1); if (c < MAXC) { p.c = o.c = c; } else this.beep(); }
      else { let c = o.c, w = 0; while (c - 1 >= minC && w + s.width(c - 1) <= GW - this.titleWidth()) { c--; w += s.width(c); } if (o.c === minC) c = minC; p.c = o.c = Math.min(c, o.c); while (s.hidden.has(p.c)) p.c++; }
      this.show(); return true;
    }
    goTo(c, r) { const v = this.columns().some(x => x.c === c), o = this.sheet.origin; this.p.c = c; this.p.r = r; if (!v || r < o.r || r >= o.r + GH) { o.c = c; o.r = Math.min(r, MAXR - GH); } this.show(); }
    titleWidth() { const t = this.sheet.titles; let w = 0; if (t) for (let c = t.c0; c < t.c1; c++) w += this.sheet.width(c); return w; }
    columns() {                                                     // the visible columns: {c, x, w, title}
      const s = this.sheet, t = s.titles, out = []; let x = 0;
      const add = (c, title) => { const w = s.width(c); if (!w) return true; if (x + w > GW && x) return false; out.push({ c, x: GX + x, w: Math.min(w, GW - x), title }); x += w; return x < GW; };
      if (t) for (let c = t.c0; c < t.c1; c++) add(c, true);
      for (let c = s.origin.c; c < MAXC; c++) if (!add(c, false)) break;
      return out;
    }
    rows() { const s = this.sheet, t = s.titles, out = []; if (t) for (let r = t.r0; r < t.r1 && out.length < GH - 1; r++) out.push(r); for (let r = s.origin.r; out.length < GH && r < MAXR; r++) out.push(r); return out; }
    show() {                                                        // scroll so the pointer is on screen
      const { pointer: p, origin: o, titles: t } = this.sheet, h = GH - (t ? t.r1 - t.r0 : 0);
      if (!(t && p.r >= t.r0 && p.r < t.r1 && o.r >= t.r1)) { if (p.r < o.r) o.r = p.r; if (p.r >= o.r + h) o.r = p.r - h + 1; }
      if (!(t && p.c >= t.c0 && p.c < t.c1 && o.c >= t.c1)) { if (p.c < o.c) o.c = p.c; while (o.c < p.c && !this.columns().some(x => x.c === p.c && !x.title)) o.c++; }
    }

    // --------------------------------------------- LABEL, VALUE, EDIT, POINT
    entryKey(k) {
      const e = this.entry, ed = e.ed;
      if (e.point) return this.pointKey(k);
      if (k === 'ENTER') return this.commit();
      if (k === 'ESC') { if (e.mode === 'EDIT' && ed.text) ed.set(''); else this.entry = null; return; }
      if (k === 'INS') { this.over = !this.over; return; }
      if (k === 'F2') { e.mode = e.mode !== 'EDIT' ? 'EDIT' : /^[-+0-9.(@#$]/.test(ed.text) ? 'VALUE' : 'LABEL'; return; }
      if (k === 'F9') { this.calcEntry(); return; }
      if (k === 'F3' && /[-+*/^(,=<>&#]$/.test(ed.text)) return this.pickName(n => ed.insert(n));
      if (k === 'F4') { this.cycleAbs(ed); return; }
      if (e.mode === 'EDIT') { if (ed.key(k, this.over)) return; if (['UP', 'DOWN', 'PGUP', 'PGDN'].includes(k)) { this.commit(); if (!this.entry) this.moveKey(k); } else this.beep(); return; }
      if (isChar(k) || k === 'BS') { ed.pos = ed.text.length; ed.key(k, false); if (!ed.text) this.entry = null; return; }
      if (MOVES.has(k) || k === 'END') {
        if (e.mode === 'VALUE' && /[-+*/^(,=<>&#]$/.test(ed.text)) { e.point = { home: { ...this.p }, anchor: null, abs: 0 }; this.moveKey(k); return; }
        this.commit(); if (!this.entry && !this.error) this.moveKey(k); return;
      }
      this.beep();
    }
    pointText() {
      const { anchor, abs } = this.entry.point, d = (c, r) => (abs === 1 || abs === 3 ? '$' : '') + colName(c) + (abs === 1 || abs === 2 ? '$' : '') + (r + 1);
      return anchor ? d(anchor.c, anchor.r) + '..' + d(this.p.c, this.p.r) : d(this.p.c, this.p.r);
    }
    pointKey(k) {
      const e = this.entry, q = e.point, leave = text => { Object.assign(this.p, q.home); this.end = false; this.show(); if (text) { e.ed.pos = e.ed.text.length; e.ed.insert(text); } e.point = null; };
      if (this.moveKey(k)) return;
      if (k === '.') { if (!q.anchor) q.anchor = { ...this.p }; else this.turnCorner(q); return; }
      if (k === 'ESC' || (k === 'BS' && !q.anchor)) return leave('');
      if (k === 'BS') { q.anchor = null; Object.assign(this.p, q.home); this.show(); return; }
      if (k === 'F4') { q.abs = (q.abs + 1) % 4; return; }
      if (k === 'F3') return this.pickName(n => { leave(''); e.ed.insert(n); });
      leave(this.pointText()); this.entryKey(k);
    }
    turnCorner(q) { const a = q.anchor, p = this.p; if (a.c === p.c || a.r === p.r) [a.c, a.r, p.c, p.r] = [p.c, p.r, a.c, a.r]; else if ((p.c > a.c) === (p.r > a.r)) [a.r, p.r] = [p.r, a.r]; else [a.c, p.c] = [p.c, a.c]; this.show(); }
    cycleAbs(ed) {
      const m = /(\$?)([A-Za-z]{1,2})(\$?)(\d{1,4})$/.exec(ed.text.slice(0, ed.pos)); if (!m) { this.beep(); return; }
      const n = { '': ['$', '$'], '$$': ['', '$'], '|$': ['$', ''], '$|': ['', ''] }[m[1] && m[3] ? '$$' : m[3] ? '|$' : m[1] ? '$|' : ''], at = ed.pos - m[0].length, s = n[0] + m[2] + n[1] + m[4];
      ed.text = ed.text.slice(0, at) + s + ed.text.slice(ed.pos); ed.pos = at + s.length;
    }
    calcEntry() {
      const e = this.entry, text = e.ed.text; if (!/^[-+0-9.(@#$]/.test(text)) return this.beep();
      try { const x = this.sheet.makeCell(text, 0xff); if (x.k === 'f') { const v = E.evaluate(x.ast, this.sheet, x); e.ed.set(typeof v === 'number' ? E.numText(v) : E.isErr(v) ? '@' + v.n : "'" + v); } }
      catch (err) { if (!(err instanceof ParseError)) throw err; e.mode = 'EDIT'; e.ed.pos = err.pos; this.beep(); }
    }
    commit() {
      const e = this.entry, { c, r } = this.p;
      if (!e.ed.text) { this.entry = null; return; }
      this.sheet.guard(c, r);
      try { this.sheet.enter(c, r, e.ed.text); }
      catch (err) { if (!(err instanceof ParseError)) throw err; e.mode = 'EDIT'; e.ed.pos = Math.min(err.pos, e.ed.text.length); this.beep(); return; }
      this.entry = null; this.touch();
    }
    // call after any change to the worksheet
    touch() {
      this.changed = true; if (this.before) { this.undoState = this.before; this.before = null; }
      if (this.sheet.manual) this.sheet.needCalc = true; else this.sheet.recalc();
    }

    // -------------------------------------------------- menus and commands
    // frames is a stack of menus with at most one running command on top.
    openMenu(def) { this.frames.push({ kind: 'menu', items: def.m, sel: 0, sticky: def.sticky, def }); if (def.enter) def.enter.call(this); }
    frameKey(k) {
      const f = this.frames[this.frames.length - 1];
      if (f.kind === 'cmd') return f.ask.key(k, this);
      if (k === 'ESC') { this.frames.pop(); if (f.onEsc) f.onEsc(); return; }
      const i = menuKey(f, k); if (i === null) return; if (i < 0) return this.beep();
      f.sel = i; const it = f.items[i];
      if (f.onPick) { this.frames.pop(); return f.onPick(i); }
      if (it.m) return this.openMenu(it);
      if (it.quit) { if (it.quit === 'up') this.frames.pop(); else this.frames = []; return; }
      const fn = g.Commands[it.x]; if (!fn) throw new LotusError(it.n + ' is not available in this version');
      this.run(fn, it.arg);
    }
    // A command is a generator that yields questions. Esc steps back one
    // question by re-running it with the earlier answers, so commands must not
    // change anything until their last question is answered.
    run(fn, arg) { const f = { kind: 'cmd', fn, arg, answers: [], ask: null }; this.frames.push(f); this.replay(f); }
    replay(f) {
      const gen = f.fn.call(this, f.arg); f.gen = gen;
      if (!gen || !gen.next) return this.finish(f, gen);
      let r = gen.next(); for (const a of f.answers) r = gen.next(a); this.settle(f, r);
    }
    settle(f, r) {
      while (!r.done && r.value.type === 'commit') { f.fixed = true; r = f.gen.next(); }
      if (r.done) return this.finish(f, r.value);
      const q = r.value;                                            // a range preselected with F4 answers the first range question
      if (q.type === 'range' && !q.free && !q.reveal && this.presel && !f.pre && f.fn !== g.Commands.preselect) { f.pre = true; f.answers.push(this.presel); return this.settle(f, f.gen.next(this.presel)); }
      f.ask = new Asks[r.value.type](r.value, this);
      f.ask.done = v => { f.ask.close && f.ask.close(this); f.answers.push(v); this.settle(f, f.gen.next(v)); };
      f.ask.back = () => { f.ask.close && f.ask.close(this); if (f.fixed) return this.finish(f, 'ready'); if (!f.answers.length) { this.frames.pop(); return; } f.answers.pop(); this.replay(f); };
    }
    finish(f, result) {
      const i = this.frames.indexOf(f); if (i < 0) return;           // the command replaced the worksheet
      this.frames.length = i; if (result === 'macro') return;        // asked by a macro: leave any menu underneath alone
      if (result && result.open) return this.openMenu(result.open);
      while (this.frames.length && (result === 'ready' || !this.frames[this.frames.length - 1].sticky)) this.frames.pop();
    }

    // ------------------------------------------------- lists of names, files
    pickName(cb, prompt) {
      const names = [...this.sheet.names.keys()].sort(); if (!names.length) return this.beep();
      this.list = { items: names, sel: 0, full: false, mode: 'NAMES', prompt, cb, note: n => { const R = this.sheet.nameRange(n); return R ? rangeText(R) : ''; } };
    }
    listKey(k) {
      const l = this.list, i = listMove(l, k); if (i) { l.typed = ''; return; }
      if (k === 'F3') { l.full = !l.full; return; }
      if (k === 'ESC') { this.list = null; return; }
      if (k === 'ENTER') { this.list = null; return l.cb(l.items[l.sel]); }
      if (k === 'BS') { l.typed = (l.typed || '').slice(0, -1); return; }
      if (isChar(k)) { const t = (l.typed || '') + k.toUpperCase(), j = l.items.findIndex(x => x.toUpperCase().startsWith(t)); if (j >= 0) { l.sel = j; l.typed = t; } else this.beep(); }
    }

    recordKey(k) {
      const NAMES = { UP: '{U}', DOWN: '{D}', LEFT: '{L}', RIGHT: '{R}', BS: '{BS}', DEL: '{DEL}', ENTER: '~', F2: '{EDIT}', F3: '{NAME}', F4: '{ABS}', F5: '{GOTO}', F6: '{WINDOW}', F7: '{QUERY}', F8: '{TABLE}', F9: '{CALC}', F10: '{GRAPH}', '~': '{~}', '{': '{{}', '}': '{}}' };
      if (k === 'BREAK' || k.startsWith('ALT-') || k.startsWith('MACRO:')) return;
      const L = this.learn, s = NAMES[k] || (isChar(k) ? k : '{' + k + '}');
      if (L.text && L.text.length + s.length > 60) { L.r++; L.text = ''; }
      if (L.r > L.R.r1) { this.learn = null; throw new LotusError('Learn range is full'); }
      L.text += s; this.sheet.put(L.R.c0, L.r, { k: 'l', p: "'", s: L.text, f: 0xff });
    }

    // ------------------------------------------------------------- painting
    get mode() {
      if (this.error) return 'ERROR';
      if (this.indicator !== null) return this.indicator;
      if (this.overlay) return this.overlay.mode || 'HELP';
      if (this.list) return this.list.mode;
      const f = this.frames[this.frames.length - 1];
      if (f && !(this.entry && this.entry.find)) return f.kind === 'menu' ? 'MENU' : f.ask.mode;
      if (this.entry) return this.entry.point ? 'POINT' : this.entry.mode;
      return this.macro.running && !this.macro.waiting ? 'WAIT' : 'READY';
    }
    paint() {
      const b = new Buffer(), old = this.shot, live = this.error || this.overlay;
      if (this.ended) { b.put(0, 0, '1-2-3 session ended.'); b.put(2, 0, 'Press ENTER to start 1-2-3 again.'); return (this.shot = b); }
      if (this.windowsOff && old && !live) for (let r = 3; r < 24; r++) { b.ch[r] = old.ch[r].slice(); b.at[r] = old.at[r].slice(); } else this.paintGrid(b);
      if (this.panelOff && old && !live) for (let r = 0; r < 3; r++) { b.ch[r] = old.ch[r].slice(); b.at[r] = old.at[r].slice(); } else this.paintPanel(b);
      if (this.overlay) { for (let r = 0; r < 24; r++) b.fill(r, 0, COLS, 0); this.overlay.lines.slice(0, 24).forEach((l, i) => b.put(i, 0, l)); b.cursor = null; }
      const m = this.mode; if (m) b.put(0, COLS - m.length, m, REVERSE);
      this.paintStatus(b);
      return (this.shot = b);
    }
    paintPanel(b) {
      const s = this.sheet, { c, r } = this.p, x = s.get(c, r), f = s.fmt(c, r), code = x && E.fmtCode(f);
      const info = a1(c, r) + ': ' + (code ? '(' + code + ') ' : '') + (f & 0x80 ? (s.protect ? 'PR ' : '') : 'U ') + (s.widths[c] ? '[W' + s.widths[c] + '] ' : '') + s.contents(c, r);
      b.put(0, 0, info.slice(0, 74));
      const top = this.frames[this.frames.length - 1];
      if (this.list) return this.paintList(b, this.list);
      if (top && top.kind === 'menu') return paintMenu(b, top);
      const e = this.entry; if (top && !(e && e.find)) return top.ask.paint(b, this);
      if (e) { const t = e.point ? e.ed.text + this.pointText() : e.ed.text; return typed(b, '', t, e.point ? t.length : e.ed.pos); }
      if (info.length > 74) { b.put(1, 0, info.slice(74, 154)); b.put(2, 0, info.slice(154, 234)); }
    }
    paintList(b, l) {
      const it = l.items[l.sel] || '', per = 5, row = Math.floor(l.sel / per);
      b.put(1, 0, ((l.prompt || '') + it).padEnd(40) + (l.note ? l.note(it) : ''));
      const show = (from, y) => l.items.slice(from * per, from * per + per).forEach((n, i) => b.put(y, i * 16, n.slice(0, 15), from * per + i === l.sel ? REVERSE : NORMAL));
      if (!l.full) return show(row, 2);
      for (let r = 3; r < 24; r++) b.fill(r, 0, COLS, 0);
      const first = Math.max(0, row - 19); for (let i = 0; i < 20; i++) show(first + i, 4 + i);
    }
    highlight() {                                                   // range to paint in reverse
      const top = this.frames[this.frames.length - 1], q = this.entry && this.entry.point, a = q ? q.anchor : top && top.kind === 'cmd' && top.ask.anchor;
      if (top && top.ask && top.ask.mark) return top.ask.mark;
      if (!top && !this.entry && this.presel) return this.presel;
      return a ? norm({ c0: a.c, r0: a.r, c1: this.p.c, r1: this.p.r }) : this.here;
    }
    paintGrid(b) {
      const s = this.sheet, cols = this.columns(), rows = this.rows(), H = this.highlight(), plain = this.headers !== 'blue', opt = { negSign: this.negSign };
      if (this.borders) {
        b.fill(3, 0, GX + GW, REVERSE);
        for (const { c, x, w } of cols) { const at = !plain && c === this.p.c ? ACTIVE : REVERSE, n = colName(c) + (this.marked && this.marked.has(c) ? '*' : ''); b.fill(3, x, x + w, at); b.put(3, x + Math.max(0, Math.floor((w - n.length) / 2)), n, at); }
      }
      rows.forEach((r, i) => {
        const y = GY + i;
        if (this.borders) { const at = !plain && r === this.p.r ? ACTIVE : REVERSE; b.fill(y, 0, GX, at); b.put(y, 0, String(r + 1), at); }
        cols.forEach(({ c, x, w }, j) => {
          const d = s.display(c, r, w, opt); if (!d.s) return;
          let room = w; if (d.left && !d.clip) for (let k = j + 1; k < cols.length && room < d.s.length && s.isBlank(cols[k].c, r) && !cols[k].title; k++) room += cols[k].w;
          b.put(y, x, d.s.slice(0, room), NORMAL);
        });
        for (const { c, x, w } of cols) if (inRange(H, c, r)) for (let k = x; k < x + w; k++) b.at[y][k] = REVERSE;
      });
    }
    paintStatus(b) {
      const d = this.now(), h = d.getHours(), two = n => String(n).padStart(2, '0');
      const clock = two(d.getDate()) + '-' + E.MON[d.getMonth()] + '-' + two(d.getFullYear() % 100) + '  ' + two(h % 12 || 12) + ':' + two(d.getMinutes()) + (h < 12 ? ' AM' : ' PM');
      const left = this.error || (this.macro.step && this.macro.running ? this.macro.where() : this.clockMode === 'None' ? '' : this.clockMode === 'Filename' && this.sheet.path ? this.sheet.path.split('\\').pop() : clock);
      b.put(24, 0, left.slice(0, 78));
      if (this.error) return;
      const flag = (c, t, on) => { if (on) b.put(24, c, t, REVERSE); };
      flag(39, 'LEARN', this.learn); flag(45, 'CALC', this.sheet.needCalc); flag(50, 'CIRC', this.sheet.circ); flag(55, this.macro.step ? 'STEP' : 'CMD', this.macro.running || this.macro.step);
      flag(60, 'OVR', this.over); flag(64, 'END', this.end); flag(68, 'NUM', this.numOn); flag(72, 'CAPS', this.capsOn);
    }
  }

  // ------------------------------------------------------- shared painters
  function typed(b, prompt, text, pos) {
    const all = prompt + text, at = prompt.length + pos, skip = Math.max(0, Math.ceil((at - 159) / 80)) * 80;
    b.put(1, 0, all.slice(skip, skip + 80)); if (all.length > skip + 80) b.put(2, 0, all.slice(skip + 80, skip + 160));
    b.cursor = { r: 1 + Math.floor((at - skip) / 80), c: (at - skip) % 80 };
  }
  function menuKey(f, k) {                                          // null = handled, -1 = no such item, else chosen index
    const n = f.items.length;
    switch (k) {
      case 'RIGHT': case ' ': f.sel = (f.sel + 1) % n; return null; case 'LEFT': f.sel = (f.sel + n - 1) % n; return null;
      case 'HOME': f.sel = 0; return null; case 'END': f.sel = n - 1; return null; case 'ENTER': return f.sel;
    }
    return isChar(k) ? f.items.findIndex(x => x.n[0].toUpperCase() === k.toUpperCase()) : -1;
  }
  const describe = it => it.d || (it.m ? it.m.map(x => x.n).join('  ') : '');
  function paintMenu(b, f) {
    let first = 0; const width = (i, j) => f.items.slice(i, j + 1).reduce((w, x) => w + x.n.length + 2, -2);
    while (first < f.sel && width(first, f.sel) > COLS) first++;
    let x = 0; for (let i = first; i < f.items.length && x + f.items[i].n.length <= COLS; i++) { b.put(1, x, f.items[i].n, i === f.sel ? REVERSE : NORMAL); x += f.items[i].n.length + 2; }
    b.put(2, 0, describe(f.items[f.sel]));
  }
  function listMove(l, k) {
    const n = l.items.length, d = { LEFT: -1, RIGHT: 1, UP: -5, DOWN: 5, PGUP: -100, PGDN: 100 }[k];
    if (k === 'HOME') l.sel = 0; else if (k === 'END') l.sel = n - 1; else if (d) l.sel = Math.abs(d) === 1 ? (l.sel + d + n) % n : Math.max(0, Math.min(n - 1, l.sel + d)); else return false;
    return true;
  }

  // -------------------------------------------- the questions commands ask
  const Asks = {
    // {prompt, value, fresh}: fresh = the first keystroke replaces the default
    text: class {
      constructor(q) { this.q = q; this.ed = new Line(q.value == null ? '' : String(q.value), q.fresh); this.mode = q.mode || 'EDIT'; }
      key(k, app) {
        if (k === 'ENTER') { const e = this.q.check && this.q.check(this.ed.text); if (e) throw new LotusError(e); return this.done(this.ed.text); }
        if (k === 'ESC') return this.ed.text && !this.ed.fresh ? this.ed.set('') : this.back();
        if (this.q.arrows && this.ed.fresh && (k === 'LEFT' || k === 'RIGHT')) { this.ed.text = String(this.q.arrows(+this.ed.text + (k === 'RIGHT' ? 1 : -1))); return; }
        if (!this.ed.key(k, app.over)) app.beep();
      }
      paint(b) { typed(b, this.q.prompt, this.ed.text, this.ed.pos); }
    },
    menu: class {
      constructor(q) { this.f = { items: q.items, sel: q.sel || 0 }; this.mode = 'MENU'; }
      key(k, app) { if (k === 'ESC') return this.back(); const i = menuKey(this.f, k); if (i === null) return; if (i < 0) return app.beep(); this.done(this.f.items[i].v === undefined ? this.f.items[i].n : this.f.items[i].v); }
      paint(b) { paintMenu(b, this.f); }
    },
    // {prompt, items, mode, value}: choose from a list, or type a name
    list: class {
      constructor(q) { this.l = { items: q.items, sel: 0, full: false }; this.q = q; this.ed = new Line(''); this.mode = q.mode; }
      key(k, app) {
        const l = this.l;
        if (k === 'ENTER') { const v = this.ed.text || l.items[l.sel]; if (!v) return app.beep(); return this.done(v.toUpperCase()); }
        if (k === 'ESC') return this.ed.text ? this.ed.set('') : this.back();
        if (k === 'F3') { l.full = !l.full; return; }
        if (!this.ed.text && l.items.length && listMove(l, k)) return;
        if (isChar(k) || k === 'BS') { this.ed.key(k); return; } app.beep();
      }
      paint(b, app) {
        app.paintList(b, { ...this.l, prompt: '', note: null }); b.fill(1, 0, 80, 0);
        const p = this.q.prompt + (this.q.prefix || ''); typed(b, p, this.ed.text || (this.q.mode === 'FILES' && !this.ed.text ? this.l.items[this.l.sel] || '' : ''), this.ed.text.length);
      }
    },
    // {prompt, range, free}: free = starts unanchored ("To where?")
    range: class {
      constructor(q, app) {
        this.q = q; this.mode = 'POINT'; this.home = { ...app.p }; this.view = { ...app.sheet.origin }; this.ed = null;
        this.anchor = q.free ? null : { ...app.p };
        if (q.reveal) { this.hidden = app.marked = app.sheet.hidden; app.sheet.hidden = new Set(); }
        if (q.range) { this.anchor = { c: q.range.c0, r: q.range.r0 }; app.goTo(q.range.c1, q.range.r1); }
      }
      close(app) { if (this.hidden) { app.sheet.hidden = this.hidden; app.marked = null; } Object.assign(app.p, this.home); Object.assign(app.sheet.origin, this.view); app.end = false; app.show(); }
      text(app) { return this.anchor ? rangeText({ c0: this.anchor.c, r0: this.anchor.r, c1: app.p.c, r1: app.p.r }) : a1(app.p.c, app.p.r); }
      key(k, app) {
        if (this.ed) {
          if (k === 'ENTER') { const R = app.sheet.resolve(this.ed.text); if (!R) throw new LotusError('Invalid cell or range address'); return this.done(R); }
          if (k === 'ESC') { this.ed = null; this.mode = 'POINT'; return; }
          if (!this.ed.key(k, app.over)) app.beep(); return;
        }
        if (app.moveKey(k)) return;
        if (k === 'ENTER') return this.done(this.anchor ? norm({ c0: this.anchor.c, r0: this.anchor.r, c1: app.p.c, r1: app.p.r }) : app.here);
        if (k === '.') { if (this.anchor) app.turnCorner(this); else this.anchor = { ...app.p }; return; }
        if (k === 'ESC' || k === 'BS') { if (this.anchor) { this.anchor = null; Object.assign(app.p, this.home); app.show(); return; } if (k === 'ESC') return this.back(); return app.beep(); }
        if (k === 'F3') return app.pickName(n => this.done(app.sheet.nameRange(n) || (() => { throw new LotusError('Invalid cell or range address'); })()), this.q.prompt);
        if (isChar(k) && /[\w$\\]/.test(k)) { this.ed = new Line(k); this.mode = 'EDIT'; return; }
        app.beep();
      }
      paint(b, app) { const t = this.ed ? this.ed.text : this.text(app); typed(b, this.q.prompt, t, this.ed ? this.ed.pos : t.length); }
    },
    // {keys(k, app) -> undefined | value, line1, line2, mode, mark}: raw keystrokes
    keys: class {
      constructor(q) { this.q = q; this.mode = q.mode; this.mark = q.mark; }
      key(k, app) { const v = this.q.keys.call(app, k, this); if (v !== undefined) this.done(v); }
      paint(b) { b.put(1, 0, this.q.line1 || ''); b.put(2, 0, this.q.line2 || ''); }
    }
  };

  // -------------------------------------------------------------- the "disk"
  class Disk {
    constructor(files, store) { this.parsed = new WeakMap(); this.files = new Map(); this.store = store; for (const n in files) this.files.set(n, files[n]); if (store) try { for (const [n, b] of Object.entries(JSON.parse(store.getItem('lotus123.disk') || '{}'))) this.files.set(n, Uint8Array.from(atob(b), c => c.charCodeAt(0))); } catch (e) { console.warn('saved files could not be read', e); } this.saved = new Set(); }
    list(ext) { return [...this.files.keys()].filter(n => !ext || n.endsWith('.' + ext)).sort(); }
    get(n) { return this.files.get(n); }
    // the value of a cell in another file, as last saved there
    linked(file, ref) {
      const b = this.files.get(file.split('\\').pop()); if (!b) return E.ERR;
      let s = this.parsed.get(b); if (!s) try { s = g.WK1.read(b); this.parsed.set(b, s); } catch (e) { return E.ERR; }
      const R = s.resolve(ref), v = R && s.read(R.c0, R.r0); return !R ? E.ERR : v === null ? 0 : v;
    }
    put(n, bytes) { this.files.set(n, bytes); this.sync(n); }
    remove(n) { this.files.delete(n); this.sync(n); }
    sync(n) {
      if (!this.store) return; let all = {}; try { all = JSON.parse(this.store.getItem('lotus123.disk') || '{}'); } catch (e) { all = {}; }
      const b = this.files.get(n); if (b) all[n] = btoa(Array.from(b, x => String.fromCharCode(x)).join('')); else delete all[n];
      try { this.store.setItem('lotus123.disk', JSON.stringify(all)); } catch (e) { throw new LotusError('Disk full'); }
    }
  }

  g.Lotus = { App, Disk, Line, Buffer, COLS, ROWS, GH, GW, NORMAL, REVERSE, ACTIVE, isChar };
})(window);
