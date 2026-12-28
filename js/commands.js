/* commands.js - what each menu item does. `this` is the App.
 *
 * A generator yields one question at a time (see App.run). It must not change
 * the worksheet before its last question, because Esc re-runs it; after
 * `yield COMMIT` it may, and Esc then ends the command instead.
 */
(function (g) {
  'use strict';
  const E = g.Engine, { LotusError, a1, rangeText, norm, isErr } = E, T = g.Tables, COMMIT = { type: 'commit' };
  const text = (prompt, value, more) => ({ type: 'text', prompt, value, ...more });
  const range = (prompt, more) => ({ type: 'range', prompt, ...more });
  const list = (prompt, items, mode, prefix) => ({ type: 'list', prompt, items, mode, prefix });
  const menu = items => ({ type: 'menu', items });
  const whole = (lo, hi, msg) => t => /^\d+$/.test(t.trim()) && +t >= lo && +t <= hi ? null : msg;
  const count = (prompt, value, lo, hi, msg) => text(prompt, value, { fresh: true, check: whole(lo, hi, msg || 'Invalid number input'), arrows: v => Math.max(lo, Math.min(hi, v)) });
  const names = s => [...s.names.keys()].sort();
  const eachCol = (R, f) => { for (let c = R.c0; c <= R.c1; c++) f(c); };
  function restyle(s, R, fn) {                                      // change the format byte of every cell, blank or not
    if ((R.r1 - R.r0 + 1) * (R.c1 - R.c0 + 1) > 2e5) throw new LotusError('Memory full');
    for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) { const x = s.get(c, r), f = fn(x ? x.f : s.blankFmt); if (x && x.k !== 'b') s.put(c, r, { ...x, f }); else s.put(c, r, f === s.blankFmt ? null : { k: 'b', f }); }
  }
  // "BUDGET" -> "BUDGET.WK1", with DOS naming rules
  function fileName(t, ext) {
    const n = t.trim().toUpperCase().split('\\').pop(), m = /^([A-Z0-9_\-!#$%&'()@^`{}~ ]{1,8})(\.[A-Z0-9_]{0,3})?$/.exec(n);
    if (!m) throw new LotusError('Invalid character in file name'); return m[1].trim() + (m[2] && m[2] !== '.' ? m[2] : '.' + ext);
  }
  const UNSAVED = what => 'WORKSHEET CHANGES NOT SAVED!  ' + what;
  const confirmLoss = (no, what) => menu([{ n: 'No', d: no, v: false }, { n: 'Yes', d: UNSAVED(what), v: true }]);
  const overwrite = () => menu([{ n: 'Cancel', d: 'Cancel command -- Leave existing file on disk intact' }, { n: 'Replace', d: 'Update the file on disk with the current file' }, { n: 'Backup', d: 'Backup existing file (with a .BAK extension) and save the current file on disk' }]);
  function store(app, name, how, bytes) { if (how === 'Backup') app.disk.put(name.replace(/\.\w*$/, '.BAK'), app.disk.get(name)); app.disk.put(name, bytes); }
  const number = (app, t, dflt) => { if (!t.trim()) return dflt; let v; try { const x = app.sheet.makeCell(t, 0xff); v = x.k === 'n' ? x.v : x.k === 'f' ? E.evaluate(x.ast, app.sheet, x) : NaN; } catch (e) { v = NaN; } if (typeof v !== 'number' || !Number.isFinite(v)) throw new LotusError('Invalid number input'); return v; };

  const C = {
    nothing() {},
    // ------------------------------------------------------------ worksheet
    *format({ to, code, dec }) {
      let f = code; if (dec) f |= +(yield count('Enter number of decimal places (0..15): ', 2, 0, 15, 'Illegal number of decimal places'));
      if (to === 'global') this.sheet.globalFmt = f; else { const R = yield range('Enter range to format: '); restyle(this.sheet, R, old => (old & 0x80) | f); }
      this.touch();
    },
    globalPrefix(p) { this.sheet.labelPrefix = p; this.touch(); },
    *globalWidth() { this.sheet.globalWidth = +(yield count('Enter global column width (1..240): ', this.sheet.globalWidth, 1, 240)); this.touch(); this.show(); },
    order(o) { this.sheet.order = o; this.touch(); }, manual(m) { this.sheet.manual = m; this.touch(); },
    *iterations() { this.sheet.iterations = +(yield count('Enter iteration count (1..50): ', this.sheet.iterations, 1, 50, 'Illegal iteration count')); this.touch(); },
    protection(on) { this.sheet.protect = on; this.touch(); },
    negative(sign) { this.negSign = sign; }, clock(m) { this.clockMode = m; }, undoSwitch(on) { this.undoOn = on; this.undoState = null; }, beepSwitch(on) { this.beepOn = on; }, autoexecSwitch(on) { this.autoexec = on; },
    zero(z) { this.sheet.zero = z; }, *zeroLabel() { this.sheet.zero = (yield text('Enter label (can include label prefix): ')).replace(/^['"^]/, ''); },
    *insert(ax) { const R = yield range(ax === 'c' ? 'Enter column insert range: ' : 'Enter row insert range: '); this.sheet.splice(ax, R[ax + 0], R[ax + 1] - R[ax + 0] + 1); this.touch(); },
    *remove(ax) { const R = yield range(ax === 'c' ? 'Enter range of columns to delete: ' : 'Enter range of rows to delete: '); if (this.sheet.protect) throw new LotusError('Protected cell'); this.sheet.splice(ax, R[ax + 0], -(R[ax + 1] - R[ax + 0] + 1)); this.touch(); this.show(); },
    *colWidth() { const w = +(yield count('Enter column width (1..240): ', this.sheet.width(this.p.c), 1, 240)); this.sheet.widths[this.p.c] = w; this.touch(); this.show(); },
    colReset() { delete this.sheet.widths[this.p.c]; this.touch(); this.show(); },
    *colRangeWidth() { const R = yield range('Enter range for column width change: '), w = +(yield count('Select a width for range of columns (1..240): ', this.sheet.width(R.c0), 1, 240)); eachCol(R, c => { this.sheet.widths[c] = w; }); this.touch(); this.show(); },
    *colRangeReset() { const R = yield range('Enter range of columns to reset: '); eachCol(R, c => { delete this.sheet.widths[c]; }); this.touch(); this.show(); },
    *colHide() { const R = yield range('Specify column to hide: '), s = this.sheet; const h = new Set(s.hidden); eachCol(R, c => h.add(c)); if (h.size >= E.MAXC) throw new LotusError('Cannot hide all columns'); s.hidden = h; this.touch(); while (s.hidden.has(this.p.c) && this.p.c < E.MAXC - 1) this.p.c++; while (s.hidden.has(this.p.c)) this.p.c--; this.show(); },
    *colShow() { const R = yield range('Specify hidden columns to redisplay: ', { reveal: true }); eachCol(R, c => this.sheet.hidden.delete(c)); this.touch(); this.show(); },
    *eraseSheet(yes) { if (!yes) return 'ready'; if (this.changed && !this.macro.running && !(yield confirmLoss('Do not erase the worksheet; return to READY mode', 'Erase worksheet anyway?'))) return 'ready'; this.reset(); },
    titles(what) {
      const s = this.sheet, o = s.origin, p = this.p; if (!what) { s.titles = null; return; }
      if ((what === 'both' && (p.c <= o.c || p.r <= o.r)) || (what === 'rows' && p.r <= o.r) || (what === 'cols' && p.c <= o.c)) return this.beep();
      s.titles = { c0: o.c, c1: what === 'rows' ? o.c : p.c, r0: o.r, r1: what === 'cols' ? o.r : p.r }; o.c = s.titles.c1; o.r = s.titles.r1; this.show();
    },
    status() {
      const s = this.sheet, on = b => b ? 'Yes' : 'No';
      this.overlay = { mode: 'STAT', lines: ['Global Settings', '', '  Recalculation', '    Method:            ' + (s.manual ? 'Manual' : 'Automatic'), '    Order:             ' + s.order, '    Iterations:        ' + s.iterations, '', '  Circular reference:  ' + (s.circ || '(None)'), '', '  Format:              (' + (E.fmtCode(s.globalFmt) || 'G') + ')', '  Labels:              ' + ({ "'": 'Left', '"': 'Right', '^': 'Center' }[s.labelPrefix] || 'Left'), '  Column width:        ' + s.globalWidth, '  Zero display:        ' + (s.zero === null ? 'Zeros' : s.zero === '' ? 'Blanks' : s.zero), '  Protection on:       ' + on(s.protect), '', '  Undo on:             ' + on(this.undoOn), '  Auto-execute macros: ' + on(this.autoexec), '  Directory:           ' + this.dir, '  Cells in use:        ' + s.cells.size, '', '', 'Press any key to continue'], key: () => { this.overlay = null; } };
    },
    pageBreak() { const { c, r } = this.p; this.sheet.splice('r', r, 1); this.sheet.put(c, r, { k: 'l', p: '|', s: '::', f: 0xff }); this.touch(); },
    *learnRange() { this.learnR = yield range('Enter learn range: '); }, learnCancel() { this.learnR = null; this.learn = null; },
    *learnErase() { if (!this.learnR) throw new LotusError('Learn range has not been defined'); if (yield menu([{ n: 'No', d: 'Return to READY mode', v: false }, { n: 'Yes', d: 'Erase entire contents of the learn range?', v: true }])) { this.sheet.erase(this.learnR); this.touch(); } },
    toggleLearn() { if (this.learn) { this.learn = null; this.touch(); return; } if (!this.learnR) throw new LotusError('Learn range has not been defined'); const R = this.learnR; let r = R.r0; while (r <= R.r1 && !this.sheet.isBlank(R.c0, r)) r++; this.learn = { R, r, text: '' }; },

    // ---------------------------------------------------------------- range
    *align(p) { const R = yield range('Enter range of labels: '), s = this.sheet; s.eachIn(R, (c, r) => { const x = s.get(c, r); if (x && x.k === 'l' && x.p !== '\\') s.put(c, r, { ...x, p }); }); this.touch(); },
    *erase() { const R = yield range('Enter range to erase: '); this.sheet.erase(R); this.touch(); },
    *nameCreate() { const n = (yield list('Enter name: ', names(this.sheet), 'NAMES')).slice(0, 15), R = yield range('Enter range: ', { range: this.sheet.nameRange(n) }); this.sheet.names.set(n, { R }); this.touch(); },
    *nameDelete() { const n = yield list('Enter name to delete: ', names(this.sheet), 'NAMES'); if (!this.sheet.names.delete(n)) throw new LotusError('Range name does not exist'); this.touch(); },
    *nameLabels([dc, dr]) { const R = yield range('Enter label range: '), s = this.sheet; s.eachIn(R, (c, r) => { const x = s.get(c, r), n = x && x.k === 'l' && x.s.trim().toUpperCase().slice(0, 15), t = { c: c + dc, r: r + dr }; if (n && t.c >= 0 && t.r >= 0 && t.c < E.MAXC && t.r < E.MAXR) s.names.set(n, { R: { c0: t.c, r0: t.r, c1: t.c, r1: t.r } }); }); this.touch(); },
    nameReset() { this.sheet.names.clear(); this.touch(); },
    *nameTable() { const R = yield range('Enter range for table: '), s = this.sheet; names(s).forEach((n, i) => { const q = s.nameRange(n); s.put(R.c0, R.r0 + i, { k: 'l', p: "'", s: n, f: 0xff }); s.put(R.c0 + 1, R.r0 + i, { k: 'l', p: "'", s: q ? (q.c0 === q.c1 && q.r0 === q.r1 ? a1(q.c0, q.r0) : rangeText(q)) : '', f: 0xff }); }); this.touch(); },
    *justify() {
      const R = yield range('Enter justify range: '), s = this.sheet; let w = 0, r = R.r0; eachCol(R, c => { w += s.width(c); }); const words = [];
      if (s.protect) throw new LotusError('Cannot justify text if Worksheet protection enabled');
      const last = R.r1 > R.r0 ? R.r1 : E.MAXR - 1; while (r <= last && s.get(R.c0, r) && s.get(R.c0, r).k === 'l') words.push(...s.get(R.c0, r++).s.split(/ +/).filter(Boolean));
      const lines = []; for (const q of words) { if (lines.length && (lines[lines.length - 1] + ' ' + q).length <= w) lines[lines.length - 1] += ' ' + q; else lines.push(q); }
      if (R.r1 > R.r0 && lines.length > R.r1 - R.r0 + 1) throw new LotusError('Justify range is full or line too long');
      const extra = lines.length - (r - R.r0); if (R.r1 === R.r0 && extra > 0) for (let q = s.extent().r; q >= r; q--) s.put(R.c0, q + extra, s.get(R.c0, q));
      for (let i = 0; i < Math.max(lines.length, r - R.r0); i++) s.put(R.c0, R.r0 + i, i < lines.length ? { k: 'l', p: "'", s: lines[i], f: 0xff } : null); this.touch();
    },
    *protect(on) { const R = yield range(on ? 'Enter range to protect: ' : 'Enter range to unprotect: '); restyle(this.sheet, R, f => on ? f | 0x80 : f & 0x7f); this.touch(); },
    *value() { const F = yield range('Convert what? '), to = yield range('To where? ', { free: true }); this.sheet.copy(F, to, true); this.touch(); },
    *transpose() { const F = yield range('Transpose what? '), to = yield range('To where? ', { free: true }), s = this.sheet, held = []; s.eachIn(F, (c, r) => { const x = s.get(c, r); if (x) held.push([to.c0 + r - F.r0, to.r0 + c - F.c0, x.k === 'f' ? s.frozen(x) : x]); }); for (const [c, r, x] of held) { s.guard(c, r); s.put(c, r, x); } this.touch(); },
    *search() {
      const R = yield range('Enter range to search: '), want = yield text('Enter string to search for: ', this.lastSearch), kind = yield menu([{ n: 'Formulas', d: 'Search for string in formulas only' }, { n: 'Labels', d: 'Search for string in labels only' }, { n: 'Both', d: 'Search for string in formulas and labels' }]);
      const how = yield menu([{ n: 'Find', d: 'Highlight search string in the search range' }, { n: 'Replace', d: 'Replace each occurrence of search string with specified text' }]), put = how === 'Replace' ? yield text('Enter replacement string: ') : null;
      const s = this.sheet, re = new RegExp(want.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), hits = []; this.lastSearch = want;
      s.eachIn(R, (c, r) => { const x = s.get(c, r); if (!x || !((x.k === 'l' && kind !== 'Formulas') || (x.k === 'f' && kind !== 'Labels'))) return; re.lastIndex = 0; if (re.test(s.contents(c, r))) hits.push([c, r]); });
      if (!want || !hits.length) throw new LotusError('String not found');
      yield COMMIT; const swap = ([c, r]) => { const f = s.fmt(c, r); try { s.guard(c, r); s.put(c, r, s.makeCell(s.contents(c, r).replace(re, () => put), f)); } catch (e) { throw e instanceof E.ParseError ? new LotusError('Replacement would cause cell to become invalid') : e; } };
      for (let i = 0; i < hits.length; i++) {
        this.goTo(...hits[i]);
        const a = put === null ? yield menu([{ n: 'Next', d: 'Find next matching string' }, { n: 'Quit', d: 'Return to READY mode' }]) : yield menu([{ n: 'Replace', d: 'Replace string and proceed to next matching string in range' }, { n: 'All', d: 'Replace all matching strings in range with replacement string' }, { n: 'Next', d: 'Find next matching string without replacing current string' }, { n: 'Quit', d: 'Do not replace current string; return to READY mode' }]);
        if (a === 'Quit') return 'ready'; if (a === 'Replace') swap(hits[i]); if (a === 'All') { hits.slice(i).forEach(swap); this.touch(); return 'ready'; } if (a !== 'Next') this.touch();
      }
      if (put === null) throw new LotusError('No more matching strings');
    },
    *copy() { const F = yield range('Copy what? '), to = yield range('To where? ', { free: true }); this.sheet.copy(F, to); this.touch(); },
    *move() { const F = yield range('Move what? '), to = yield range('To where? ', { free: true }); this.sheet.move(F, to.c0, to.r0); this.touch(); },
    *preselect() { this.presel = yield range(''); },
    *goto() { const R = yield range('Enter address to go to: ', { free: true }); this.goTo(R.c0, R.r0); },
    undo() { if (!this.undoOn || !this.undoState) return this.beep(); const now = this.sheet.snapshot(); this.sheet = this.undoState; this.undoState = now; this.sheet.recalc(); this.show(); },

    // ----------------------------------------------------------------- file
    open(name) { const b = this.disk.get(name); if (!b) throw new LotusError('File does not exist'); const s = g.WK1.read(b); this.macro.stop(); this.reset(s); s.path = this.dir + name; if (!s.manual) s.recalc(); this.show(); if (this.autoexec && s.nameRange('\\0')) this.macro.startNamed('\\0'); },
    *retrieve() { if (this.changed && !this.macro.running && !(yield confirmLoss('Do not retrieve the file; return to READY mode', 'Retrieve file anyway?'))) return 'ready'; const n = yield list('Name of file to retrieve: ', this.disk.list('WK1'), 'FILES', this.dir); C.open.call(this, fileName(n, 'WK1')); },
    *save() {
      const n = fileName(yield text('Enter name of file to save: ', this.sheet.path.split('\\').pop() || '', { mode: 'FILES', fresh: true }), 'WK1'), how = this.disk.get(n) ? yield overwrite() : 'Replace';
      if (how === 'Cancel') return 'ready'; store(this, n, how, g.WK1.write(this.sheet)); this.sheet.path = this.dir + n; this.changed = false;
    },
    *combine({ how, part }) {
      const name = part && (yield text('Enter range name or address: ')), n = fileName(yield list('Enter name of file to combine: ', this.disk.list('WK1'), 'FILES', this.dir), 'WK1'), b = this.disk.get(n); if (!b) throw new LotusError('File does not exist');
      const src = Object.assign(g.WK1.read(b), { link: this.sheet.link }), x = src.extent(), R = part ? src.resolve(name) : { c0: 0, r0: 0, c1: x.c, r1: x.r }, s = this.sheet, p = { ...this.p }; if (!R) throw new LotusError('Named range not found in worksheet file'); src.recalc();
      src.eachIn(R, (c, r) => {
        const q = src.get(c, r), tc = p.c + c - R.c0, tr = p.r + r - R.r0; if (!q || q.k === 'b' || tc >= E.MAXC || tr >= E.MAXR) return;
        if (how === 'copy') return s.put(tc, tr, q.k === 'f' ? { ...q, ast: E.shiftAst(q.ast, tc - c, tr - r) } : q);
        const v = src.read(c, r), old = s.get(tc, tr); if (typeof v !== 'number' || (old && old.k !== 'n' && old.k !== 'b')) return;
        s.put(tc, tr, { k: 'n', v: (old && old.k === 'n' ? old.v : 0) + (how === 'add' ? v : -v), f: old ? old.f : q.f });
      }); this.touch();
    },
    *xtract(values) {
      const n = fileName(yield list('Enter name of file to extract to: ', this.disk.list('WK1'), 'FILES', this.dir), 'WK1'), R = yield range('Enter extract range: '), how = this.disk.get(n) ? yield overwrite() : 'Replace'; if (how === 'Cancel') return 'ready';
      const s = this.sheet, o = new E.Sheet(); o.link = s.link; o.globalFmt = s.globalFmt; o.globalWidth = s.globalWidth; o.labelPrefix = s.labelPrefix; eachCol(R, c => { if (s.widths[c]) o.widths[c - R.c0] = s.widths[c]; });
      s.eachIn(R, (c, r) => { const x = s.get(c, r); if (x) o.put(c - R.c0, r - R.r0, x.k !== 'f' ? x : values ? s.frozen(x) : { ...x, ast: E.shiftAst(x.ast, -R.c0, -R.r0) }); }); o.recalc(); store(this, n, how, g.WK1.write(o));
    },
    *eraseFile(ext) { const t = yield list('Enter name of file to erase: ', this.disk.list(ext), 'FILES', this.dir), n = ext ? fileName(t, ext) : t.trim().toUpperCase(); if (!this.disk.get(n)) throw new LotusError('File does not exist'); if (yield menu([{ n: 'No', d: 'Cancel command -- Do not erase the file', v: false }, { n: 'Yes', d: 'Erase the file', v: true }])) this.disk.remove(n); },
    listFiles(ext) { const f = this.disk.list(ext); this.overlay = { mode: 'FILES', lines: [this.dir + '*.' + (ext || '*'), '', ...f.map(n => '  ' + n.padEnd(16) + String(this.disk.get(n).length).padStart(8)), '', f.length + (f.length === 1 ? ' file' : ' files'), '', 'Press any key to continue'], key: () => { this.overlay = null; } }; },
    linkRefresh() { this.sheet.recalc(); },
    listLinked() { const f = this.sheet.links(); this.overlay = { mode: 'FILES', lines: ['List files linked to the worksheet', '', ...f.map(n => '  ' + n.padEnd(40) + (this.disk.get(n.split('\\').pop()) ? '' : 'File does not exist')), '', f.length + (f.length === 1 ? ' file' : ' files'), '', 'Press any key to continue'], key: () => { this.overlay = null; } }; },
    *importText(numbers) {
      const n = yield list('Enter name of file to import: ', this.disk.list().filter(f => !/\.(WK1|BAK)$/.test(f)), 'FILES', this.dir), b = this.disk.get(fileName(n, 'PRN')); if (!b) throw new LotusError('File does not exist');
      const s = this.sheet, { c, r } = this.p, str = [...b].map(q => String.fromCharCode(q)).join('').replace(/\x1a.*$/, '').replace(/\r?\n$/, '');
      str.split(/\r?\n/).forEach((line, i) => { if (!numbers) { if (line) s.put(c, r + i, { k: 'l', p: "'", s: line.slice(0, 240), f: 0xff }); return; } (line.match(/"[^"]*"|[-+]?(?:\d+\.?\d*|\.\d+)(?:E[-+]?\d+)?/gi) || []).forEach((q, j) => s.put(c + j, r + i, q[0] === '"' ? { k: 'l', p: "'", s: q.slice(1, -1), f: 0xff } : { k: 'n', v: parseFloat(q), f: 0xff })); }); this.touch();
    },
    *directory() { const d = (yield text('Enter current directory: ', this.dir, { fresh: true })).trim().toUpperCase(); if (!/^[A-Z]:\\([\w ]+\\?)*$/.test(d)) throw new LotusError('Directory does not exist'); this.dir = d.endsWith('\\') ? d : d + '\\'; },

    // ---------------------------------------------------------------- print
    printer(dest) { const d = { left: 4, right: 76, top: 2, bottom: 2, len: 66, header: '', footer: '', setup: '', formulas: false, plain: false, cols: null, rows: null, page: 1, line: 0 }; this.print = { ...d, ...this.print, dest, defaults: d }; if (dest !== 'printer') this.print.out = []; },
    *printFile() { const n = fileName(yield list('Enter name of text file: ', this.disk.list('PRN'), 'FILES', this.dir), 'PRN'), how = this.disk.get(n) ? yield overwrite() : 'Replace'; if (how === 'Cancel') return 'ready'; this.printTo = n; return { open: g.Menus.printMenu }; },
    *printRange() { this.sheet.set1.print = yield range('Enter print range: ', { range: this.sheet.set1.print }); },
    printLine() { C.emit.call(this, ['']); }, printPage() { const P = this.print; if (P.line) C.emit.call(this, P.plain ? new Array(Math.max(0, P.len - P.line)).fill('') : C.foot.call(this, P.line - P.top - 3)); P.line = 0; P.page++; }, printAlign() { this.print.line = 0; this.print.page = 1; },
    *printText([k, prompt]) { this.print[k] = yield text(prompt, this.print[k]); }, *printNum([k, prompt, lo, hi, msg]) { this.print[k] = +(yield count(prompt, this.print[k], lo, hi, msg)); }, printSet([k, v]) { this.print[k] = v; }, printNoMargins() { Object.assign(this.print, { left: 0, right: 240, top: 0, bottom: 0 }); },
    *printBorder(k) { this.print[k] = yield range(k === 'cols' ? 'Enter range for border columns: ' : 'Enter range for border rows: ', { range: this.print[k] }); },
    printClear(what) { const P = this.print, d = P.defaults; if (what === 'all' || what === 'range') this.sheet.set1.print = null; if (what === 'all' || what === 'borders') P.cols = P.rows = null; if (what === 'all' || what === 'format') Object.assign(P, { left: d.left, right: d.right, top: d.top, bottom: d.bottom, len: d.len, setup: '' }); if (what === 'all') Object.assign(P, { header: '', footer: '', formulas: false, plain: false }); },
    emit(lines) { const P = this.print; if (P.dest === 'printer') this.printer.push(...lines); else { P.out.push(...lines); this.disk.put(P.dest, Uint8Array.from(P.out.map(l => l + '\r\n').join(''), c => c.charCodeAt(0) & 255)); } },
    perPage: P => Math.max(1, P.len - P.top - P.bottom - 6),
    // header and footer text: left|centre|right, with # = page number and @ = date
    threePart(t) {
      const P = this.print, W = Math.max(1, P.right - P.left), today = E.formatNumber(Math.floor(E.nowSerial(this.now())), 0x72, 20), [a, b, c] = (t + '||').replace(/#/g, P.page).replace(/@/g, today).split('|');
      const l = a.padEnd(W).split(''), over = (q, i) => [...q].forEach((ch, k) => { l[i + k] = ch; }); over(b, Math.floor((W - b.length) / 2)); over(c, W - c.length); return (' '.repeat(P.left) + l.join('')).trimEnd();
    },
    foot(n) { const P = this.print; return [...new Array(Math.max(0, C.perPage(P) - n)).fill(''), '', '', C.threePart.call(this, P.footer), ...new Array(P.bottom).fill('')]; },   // rest of the page after n body lines
    printGo() {
      const s = this.sheet, P = this.print, R = s.set1.print; if (!R) throw new LotusError('No print range specified');
      const pad = ' '.repeat(P.left), W = Math.max(1, P.right - P.left), out = [], body = [], three = t => C.threePart.call(this, t);
      if (P.formulas) s.eachIn(R, (c, r) => { const x = s.get(c, r); if (x && x.k !== 'b') { const code = E.fmtCode(x.f); body.push(a1(c, r) + ': ' + (code ? '(' + code + ') ' : '') + (s.widths[c] ? '[W' + s.widths[c] + '] ' : '') + s.contents(c, r)); } });
      else {
        const lead = P.cols ? cols(P.cols) : [], groups = [[]]; let w = 0; const lw = lead.reduce((t, c) => t + s.width(c), 0);
        for (const c of cols(R)) { if (w + s.width(c) + lw > W && w) { groups.push([]); w = 0; } groups[groups.length - 1].push(c); w += s.width(c); }
        for (const gr of groups) { if (P.rows) for (let r = P.rows.r0; r <= P.rows.r1; r++) body.push(rowText(s, [...lead, ...gr], r)); for (let r = R.r0; r <= R.r1; r++) { const x = s.get(R.c0, r); if (x && x.k === 'l' && x.p === '|') { if (x.s.startsWith('::') && !P.plain) body.push('\f'); continue; } body.push(rowText(s, [...lead, ...gr], r)); } }
      }
      if (P.plain) { P.line = (P.line + body.length) % P.len; return C.emit.call(this, body.map(l => (pad + l).trimEnd())); }
      const per = C.perPage(P), open = () => out.push(...new Array(P.top).fill(''), three(P.header), '', ''), shut = n => { out.push(...C.foot.call(this, n)); P.page++; };
      let n = 0; open(); for (const l of body) { if (n === per || l === '\f') { shut(n); open(); n = 0; if (l === '\f') continue; } out.push((pad + l).trimEnd()); n++; } P.line = P.top + 3 + n;
      C.emit.call(this, out);
      function cols(q) { const a = []; for (let c = q.c0; c <= q.c1; c++) if (s.width(c)) a.push(c); return a; }
    },

    // ---------------------------------------------------------------- graph
    graphType(t) { this.graph.type = t; }, *graphRange([k, prompt]) { this.graph[k] = yield range(prompt, { range: this.graph[k] }); },
    graphReset(k) { const b = g.Graphs.blank(), G = this.graph; if (k === 'all') { this.graph = b; } else if (k === 'ranges') for (const q of 'XABCDEF') G[q] = null; else if (k === 'options') Object.assign(G, { legend: {}, titles: {}, grid: '', lines: {}, y: b.y, x: b.x, skip: 1, color: true, three: false }); else G[k] = null; },
    view() { this.graphOn = true; }, *graphText([a, b, prompt]) { this.graph[a][b] = yield text(prompt, this.graph[a][b]); }, graphLines([k, v]) { for (const q of k === '*' ? 'ABCDEF' : k) this.graph.lines[q] = v; },
    *graphLegends() { const R = yield range('Enter legend range: '); let i = 0; for (let r = R.r0; r <= R.r1; r++) for (let c = R.c0; c <= R.c1; c++) if (i < 6) this.graph.legend['ABCDEF'[i++]] = '\\' + a1(c, r); },
    graphGrid(v) { this.graph.grid = v; }, graphColor(v) { this.graph.color = v; }, graph3d(v) { this.graph.three = v; }, graphScale([ax, v]) { this.graph[ax].auto = v === 'auto'; }, *graphLimit([ax, k, prompt]) { this.graph[ax][k] = number(this, yield text(prompt, this.graph[ax][k], { fresh: true }), 0); }, *graphSkip() { this.graph.skip = +(yield count('Enter skip factor (1..8192): ', this.graph.skip, 1, 8192, 'Skip factor not within limits')); },
    *graphCreate() { const n = yield list('Enter graph name: ', Object.keys(this.graphs), 'NAMES'); this.graphs[n] = JSON.stringify(this.graph); }, *graphUse() { const n = yield list('Enter name of graph to make current: ', Object.keys(this.graphs), 'NAMES'); if (!this.graphs[n]) throw new LotusError('Graph name does not exist'); this.graph = JSON.parse(this.graphs[n]); this.graphOn = true; },
    *graphDelete() { const n = yield list('Enter name of graph to delete: ', Object.keys(this.graphs), 'NAMES'); if (!this.graphs[n]) throw new LotusError('Graph name does not exist'); delete this.graphs[n]; }, graphForget() { this.graphs = {}; },
    *graphGroup() { const R = yield range('Enter group range: '), by = yield menu([{ n: 'Columnwise', d: 'Use columns as data ranges' }, { n: 'Rowwise', d: 'Use rows as data ranges' }]); [...'XABCDEF'].forEach((k, i) => { this.graph[k] = by === 'Columnwise' ? (R.c0 + i <= R.c1 ? { c0: R.c0 + i, c1: R.c0 + i, r0: R.r0, r1: R.r1 } : null) : R.r0 + i <= R.r1 ? { r0: R.r0 + i, r1: R.r0 + i, c0: R.c0, c1: R.c1 } : null; }); },

    // ----------------------------------------------------------------- data
    *fill() {
      const s = this.sheet, R = yield range('Enter fill range: ', { range: s.set1.fill }), q = this.fillSet || [0, 1, 8191], ask = (p, v) => text(p, v, { fresh: true });
      const a = number(this, yield ask('Start: ', q[0]), 0), b = number(this, yield ask('Step: ', q[1]), 1), z = number(this, yield ask('Stop: ', q[2]), 8191); this.fillSet = [a, b, z]; s.set1.fill = R; let i = 0;
      for (let c = R.c0; c <= R.c1; c++) for (let r = R.r0; r <= R.r1; r++) { const v = +(a + b * i++).toPrecision(15); if (b < 0 ? v < z : v > z) { this.touch(); return; } s.guard(c, r); s.put(c, r, { k: 'n', v, f: s.fmt(c, r) }); } this.touch();
    },
    *table(kind) { const L = this.lastTable && this.lastTable.kind === kind ? this.lastTable : {}, R = yield range('Enter table range: ', { range: L.R }), in1 = yield range('Enter input cell 1: ', { free: true }), in2 = kind === 2 ? yield range('Enter input cell 2: ', { free: true }) : null; this.lastTable = { kind, R, in1, in2 }; T.fill(this.sheet, this.lastTable); this.touch(); },
    tableReset() { this.lastTable = null; },
    *sortRange() { this.sheet.set1.sort = yield range('Enter data range: ', { range: this.sheet.set1.sort }); },
    *sortKey([k, prompt]) { const old = this.sheet.set1[k], R = yield range(prompt, { free: true }), d = yield text('Sort order (A or D): ', old ? old.dir : 'D', { fresh: true, check: t => /^[ad]$/i.test(t) ? null : 'Invalid number input' }); this.sheet.set1[k] = { c0: R.c0, r0: R.r0, c1: R.c0, r1: R.r0, dir: d.toUpperCase() }; },
    sortReset() { Object.assign(this.sheet.set1, { sort: null, key1: null, key2: null }); }, sortGo() { const q = this.sheet.set1; if (!q.sort || !q.key1) throw new LotusError('Invalid cell or range address'); T.sort(this.sheet, q.sort, [q.key1, q.key2].filter(Boolean)); this.touch(); return 'ready'; },
    *queryRange([k, prompt]) { this.sheet.set1[k] = yield range(prompt, { range: this.sheet.set1[k] }); }, queryReset() { Object.assign(this.sheet.set1, { input: null, criteria: null, output: null }); },
    need() { const q = this.sheet.set1; if (!q.input || !q.criteria) throw new LotusError('Invalid cell or range address'); return q; },
    *queryFind() {
      const q = C.need.call(this), match = () => E.matchRecords(this.sheet, q.input, q.criteria), first = match(), bar = r => ({ ...q.input, r0: r, r1: r }); this.lastQuery = 'queryFind'; if (!first.length) return this.beep(); yield COMMIT;
      const at = { ...this.p }; this.goTo(q.input.c0, first[0]);
      const how = yield { type: 'keys', mode: 'FIND', mark: bar(first[0]), keys(k, ask) {
        if (k === 'ENTER' || k === 'ESC') return true; if (k === 'F7') return 'ready';
        if (k === 'F2') { this.entry = { mode: 'EDIT', find: true, ed: new g.Lotus.Line(this.sheet.contents(this.p.c, this.p.r)) }; return; }
        if (k === 'LEFT' || k === 'RIGHT') { const c = this.p.c + (k === 'LEFT' ? -1 : 1); if (c >= q.input.c0 && c <= q.input.c1) { this.p.c = c; this.show(); } return; }
        const rows = match(), r = { DOWN: rows.find(x => x > this.p.r), UP: rows.filter(x => x < this.p.r).pop(), HOME: rows[0], END: rows[rows.length - 1] }[k];   // looked up afresh: a record may have been edited
        if (r === undefined) { this.beep(); return; } this.p.r = r; this.show(); ask.mark = bar(r);
      } };
      this.goTo(at.c, at.r); if (how === 'ready') return 'ready';
    },
    queryExtract() { this.lastQuery = 'queryExtract'; T.extract(this.sheet, C.need.call(this), false); this.touch(); }, queryUnique() { this.lastQuery = 'queryUnique'; T.extract(this.sheet, C.need.call(this), true); this.touch(); }, queryDelete() { T.deleteRecords(this.sheet, C.need.call(this)); this.touch(); },
    *distribution() { const V = yield range('Enter values range: '), B = yield range('Enter bin range: '); T.distribution(this.sheet, V, B); this.touch(); },
    *matInvert() { const R = yield range('Enter range to invert: '), O = yield range('Enter output range: ', { free: true }); T.place(this.sheet, T.invert(T.grid(this.sheet, R)), O); this.touch(); },
    *matMultiply() { const A = yield range('Enter first range to multiply: '), B = yield range('Enter second range to multiply: '), O = yield range('Enter output range: ', { free: true }); T.place(this.sheet, T.multiply(T.grid(this.sheet, A), T.grid(this.sheet, B)), O); this.touch(); },
    *regRange([k, prompt]) { const q = this.reg || (this.reg = {}); q[k] = yield range(prompt, { range: q[k] }); }, regZero(z) { this.reg = { ...this.reg, zero: z }; }, regReset() { this.reg = null; }, regGo() { T.regression(this.sheet, this.reg || {}); this.touch(); return 'ready'; },
    *quit(yes) { if (!yes) return 'ready'; if (this.changed && !(yield confirmLoss('Do not end 1-2-3 session; return to READY mode', 'End 1-2-3 anyway?'))) return 'ready'; this.macro.stop(); this.reset(); this.ended = true; },

    help: () => ({ mode: 'HELP', lines: ['1-2-3 Keys', '', '/ or <           Show the menu                  F1   Help', 'Arrows           Move one cell                  F2   EDIT the current cell', 'Page Up/Down     Move one screen                F3   NAME: list range names', 'Tab, Shift-Tab   Move one screen right, left    F4   ABS: cycle $A$1 A$1 $A1 A1', 'Home             Go to A1                       F5   GOTO an address or name', 'End, then arrow  Go to the edge of the data     F7   QUERY: repeat last /Data Query', 'Enter            Complete an entry              F8   TABLE: repeat last /Data Table', 'Esc              Cancel, or go back a step      F9   CALC: recalculate', 'Ctrl-C           Break out of a menu or macro   F10  GRAPH: view current graph', '', "'text  Left      \"text  Right                   Alt-F2   STEP through macros", '^text  Center    \\-     Repeat to fill cell     Alt-F3   RUN a macro by name', '                                                Alt-F4   UNDO', 'Alt-letter       Run the macro named \\letter    Alt-F5   LEARN: record keystrokes', '', 'Formulas start with a number or one of + - . ( @ # $', 'Examples:  +B4*1.05   @SUM(C2..C9)   @IF(A1>5,"yes","no")', 'After + - * / ^ ( or , the arrow keys point to a cell; press . to anchor a range.', '', 'Press Esc to leave Help'] })
  };
  // one row of text with labels spilling over blank neighbours, as on screen
  function rowText(s, cols, r) {
    let line = '', x = 0; cols.forEach((c, i) => { const w = s.width(c), d = s.display(c, r, w); let room = w; if (d.left && !d.clip) for (let k = i + 1; k < cols.length && room < d.s.length && s.isBlank(cols[k], r); k++) room += s.width(cols[k]); if (d.s) line = line.padEnd(x) + d.s.slice(0, room); x += w; }); return line;
  }
  C.rowText = rowText; C.norm = norm; C.isErr = isErr;
  g.Commands = C;
})(window);
