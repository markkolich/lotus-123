/* tests.js - end-to-end checks, run by harness.html.
 *
 * Expected values come from the original files wherever possible: the bytes of
 * the worksheets, the results Lotus stored beside each formula, and the text
 * in 123.RI. The rest are worked out by hand and written as literals.
 * Tests drive the program through its keyboard, in macro notation.
 */
(function () {
  'use strict';
  const rows = []; let group = '';
  const show = v => typeof v === 'string' ? v : JSON.stringify(v);
  function check(name, fn) { let ok = false, detail = ''; try { const r = fn(); ok = r === true || r === undefined; if (!ok) detail = show(r); } catch (e) { detail = e instanceof Fail ? e.message : e.stack; } rows.push({ group, name, ok, detail }); }
  class Fail extends Error {}
  const eq = (got, want, what) => { if (show(got) !== show(want)) throw new Fail((what ? what + ': ' : '') + 'got ' + show(got) + '\nwanted ' + show(want)); };
  const near = (got, want, what) => { if (!(Math.abs(got - want) <= 1e-9 * Math.max(1, Math.abs(want)))) throw new Fail((what ? what + ': ' : '') + 'got ' + show(got) + ' wanted ' + want); };

  const bytes = n => Uint8Array.from(atob(SAMPLES[n]), c => c.charCodeAt(0));
  const files = () => Object.fromEntries(Object.keys(SAMPLES).map(n => [n, bytes(n)]));
  function start(file, auto) { const a = new Lotus.App(new Lotus.Disk(files())); a.now = () => new Date(1991, 6, 8, 14, 30, 0); a.sheet.clock = () => a.now(); a.beeps = 0; a.onbeep = () => a.beeps++; a.autoexec = !!auto; if (file) Commands.open.call(a, file); return a; }
  const keys = (a, s) => { a.macro.type(s); return a; };
  const at = (a, ref) => { const p = Engine.parseCell(ref); return a.sheet.read(p.c, p.r); };
  const src = (a, ref) => { const p = Engine.parseCell(ref); return a.sheet.contents(p.c, p.r); };
  const cell = (a, ref) => { const p = Engine.parseCell(ref); return a.sheet.display(p.c, p.r, a.sheet.width(p.c)).s; };
  const line = (a, n) => a.paint().line(n).trimEnd();
  const here = a => Engine.a1(a.p.c, a.p.r);
  const put = (a, o) => { for (const r in o) { const p = Engine.parseCell(r), v = o[r]; a.sheet.enter(p.c, p.r, String(v)); } a.sheet.recalc(); return a; };
  const calc = (f, cells) => { const a = put(start(), cells || {}); a.sheet.enter(25, 99, f); a.sheet.recalc(); const v = a.sheet.read(25, 99); return Engine.isErr(v) ? v.n : v; };
  const tb = n => Uint8Array.from(atob(TUTOR[n]), c => c.charCodeAt(0)), tut = f => { const a = start(); for (const n in TUTOR) a.disk.put(n, tb(n)); if (f) Commands.open.call(a, f); return a; };
  const E = Engine;

  // =====================================================================
  group = "Lotus's sample worksheet";
  check('only the Lotus sample is packed with the program', () => eq(Object.keys(SAMPLES), ['SAMPMACS.WK1']));
  for (const n in SAMPLES) {
    check(n + ' saves back byte for byte', () => { const b = bytes(n), w = WK1.write(WK1.read(b)); eq(w.length, b.length, 'length'); for (let i = 0; i < b.length; i++) if (w[i] !== b[i]) throw new Fail('first difference at byte ' + i); });
    check(n + ' survives a save rebuilt from typed text', () => {      // re-enter every cell as its control-panel text
      const a = WK1.read(bytes(n)), b = WK1.read(bytes(n)); let k = 0;
      for (const key of b.sortedKeys()) { const c = key % 256, r = (key - c) / 256, x = b.get(c, r); if (x.k === 'b') continue; b.enter(c, r, a.contents(c, r)); k++; }
      b.recalc(); eq(k > 50, true, 'cells'); eq([...WK1.write(b)].join() === [...bytes(n)].join(), true, 'same bytes');
    });
  }
  check('damaged files are refused', () => { for (const b of [new Uint8Array(3), bytes('SAMPMACS.WK1').slice(0, 900), new Uint8Array([1, 2, 3, 4, 5, 6, 7])]) { let bad = false; try { WK1.read(b); } catch (e) { bad = e instanceof E.LotusError; } eq(bad, true); } });
  check('SAMPMACS: 25 range names load, 7 of them undefined', () => { const s = WK1.read(bytes('SAMPMACS.WK1')); eq(s.names.size, 25); eq([...s.names.values()].filter(n => !n.R).length, 7); eq(E.rangeText(s.nameRange('\\R')), 'B13..B21'); });

  // =====================================================================
  group = "Lotus's tutorial worksheets";                             // found after the rest was written
  check('all 26 save back byte for byte', () => { const bad = Object.keys(TUTOR).filter(n => [...WK1.write(WK1.read(tb(n)))].join() !== [...tb(n)].join()); eq([Object.keys(TUTOR).length, bad], [26, []]); });
  check('all 26 survive a save rebuilt from typed text', () => {        // compared cell by cell: typing cannot show which record type held a number
    const bad = []; let k = 0; const all = s => [...s.cells].filter(([, x]) => x.k !== 'b').map(([key, x]) => key + ' ' + s.contents(key % 256, Math.floor(key / 256)) + ' ' + x.f).sort();
    for (const n in TUTOR) { const a = WK1.read(tb(n)), b = WK1.read(tb(n)); for (const key of b.sortedKeys()) { const c = key % 256, r = (key - c) / 256; if (b.get(c, r).k !== 'b') { b.enter(c, r, a.contents(c, r)); k++; } } b.recalc(); if (all(WK1.read(WK1.write(b))).join('|') !== all(a).join('|')) bad.push(n); }
    eq([bad, k > 1000], [[], true]);
  });
  check('every formula recalculates to the value Lotus stored', () => {
    const bad = []; let k = 0; for (const n in TUTOR) { const a = tut(n); for (const [key, x] of a.sheet.cells) if (x.k === 'f') { k++; const v = x.v, o = x.saved; if (!(typeof v === 'number' && typeof o === 'number' ? Math.abs(v - o) <= 1e-9 * Math.max(1, Math.abs(o)) : show(v) === show(o))) bad.push(n + ' ' + E.a1(key % 256, Math.floor(key / 256)) + ' ' + show(v) + ' not ' + show(o)); } }
    // 123GO7 was saved while its linked file was missing, so Lotus stored ERR in 11 cells; here the file is present.
    eq([k, bad.filter(b => !/^123GO7\.WK1 \S+ -?[\d.]+ not {"n":"ERR"}$/.test(b)), bad.length], [224, [], 11]);
  });
  check('the comparison above can fail', () => { const s = WK1.read(tb('TUTOR4.WK1')); s.enter(1, 4, '1396'); s.recalc(); eq([s.read(1, 10), s.get(1, 10).saved], [19024, 19023]); });
  check('without the linked file, 123GO7 shows ERR exactly where Lotus did', () => { const a = start(); a.disk.put('123GO7.WK1', tb('123GO7.WK1')); Commands.open.call(a, '123GO7.WK1'); let e = 0; for (const x of a.sheet.cells.values()) if (x.k === 'f') { eq(show(x.v) === show(x.saved) || Math.abs(x.v - x.saved) < 1e-9, true); if (E.isErr(x.v)) e++; } eq(e, 11); });
  check('typing the linking formula from the tutorial', () => { const a = tut(); keys(a, '+<<123go5b>>feb_pay~'); eq([src(a, 'A1'), at(a, 'A1')], ['+<<123GO5B.WK1>>FEB_PAY', 15303]); keys(a, '{DOWN}+<<nofile>>A1~'); eq(at(a, 'A2').n, 'ERR'); keys(a, '/fll'); eq([a.mode, line(a, 2)], ['FILES', '  123GO5B.WK1']); });

  // The tutorial gives the keystrokes for each lesson, a starting worksheet
  // (123GOn) and the finished one (TUTORn). Type the lesson, then compare every
  // cell with the file real 1-2-3 saved.
  group = "Lotus's tutorial lessons, typed in and compared with the finished files";
  function same(a, name, skip) {
    const want = tut(name).sheet, got = a.sheet, bad = [], cells = new Set([...want.cells.keys(), ...got.cells.keys()]);
    for (const k of cells) { const c = k % 256, r = (k - c) / 256, w = want.get(c, r), g = got.get(c, r); if ((!w || w.k === 'b') && (!g || g.k === 'b')) continue; const say = (s, x) => x ? s.contents(c, r) + ' [' + x.f.toString(16) + ']' : 'nothing'; if (say(got, g) !== say(want, w) && !(skip && skip.includes(E.a1(c, r)))) bad.push(E.a1(c, r) + ': ours ' + say(got, g) + ', Lotus ' + say(want, w)); }
    eq(bad.slice(0, 8), []); eq([got.widths, got.pointer], [want.widths, want.pointer], 'widths and pointer');
  }
  check('Lesson 2: labels, numbers and a title', () => { const a = tut('123GO2.WK1'); keys(a, "{GOTO}a8~Supply{BS}ies{DOWN}Rent~{GOTO}b3~JAN{RIGHT}FEB{RIGHT}MAR~{GOTO}b5~1395{DOWN}9600{DOWN}5318~{GOTO}c5~1020{DOWN}9850{DOWN}4986~{HOME}1989 Expenses:  Goodwin's Sports Supply~"); eq([a.mode, a.beeps], ['EDIT', 1], 'a title starting with a digit'); keys(a, "{HOME}'~{EDIT}{HOME}{RIGHT 5}{BS 2}91~{GOTO}a4~\\-~"); same(a, 'TUTOR2.WK1'); });
  check('Lesson 3: copying, naming, preselecting with F4', () => { const a = tut('123GO3.WK1'); keys(a, '{GOTO}a9~/cb9~c9..d9~{GOTO}a4~/c~{RIGHT}.{RIGHT 3}~/rncline~{RIGHT 4}~{GOTO}a14~/cline~~{ABS}'); eq([a.mode, line(a, 1)], ['POINT', 'A14..A14']); keys(a, '{RIGHT 4}~/ca10~/re{ESC}'); same(a, 'TUTOR3.WK1'); eq(E.rangeText(a.sheet.nameRange('LINE')), 'A4..E4'); });
  check('Lesson 4: formulas, typed and pointed', () => { const a = tut('123GO4.WK1'); keys(a, '{GOTO}e5~+b5+c5+d5~{DOWN}+b6+c6+d6~{GOTO}c6~5012~{GOTO}e7~+{LEFT 3}+{LEFT 2}+{LEFT}~{DOWN}+{LEFT 3}+{LEFT 2}+{LEFT}~/c~{DOWN}~{GOTO}b11~@sum(b5..b9)~{RIGHT}@sum({UP 6}.{DOWN 4})~{RIGHT}@sum({UP 6}.{DOWN 4})~{RIGHT}@sum(e5..e9)~{GOTO}b13~+b7/@sum(b5..b9)~/c~{RIGHT}~{RIGHT}/c~{RIGHT}~'); same(a, 'TUTOR4.WK1'); });
  check('Lesson 5: linking to another file', () => { const a = tut('123GO5A.WK1'); keys(a, '{RIGHT}+<<123go5b>>feb_pay~{RIGHT}+<<123go5b>>mar_pay~{RIGHT}@sum(b10..d10)~'); same(a, 'TUTOR5.WK1'); });
  check('Lesson 6: formats, alignment, widths, a new row', () => { const a = tut('123GO6.WK1'); keys(a, '{GOTO}b6~/rf,0~{DOWN 4}{RIGHT 3}~/rfc0~b5..e5~{GOTO}b12~/rfc0~{RIGHT 3}~{GOTO}b14~/rfp~{RIGHT 2}~{GOTO}a14~/wcs{RIGHT 2}~{GOTO}b3~/rlrb3..e3~{GOTO}b5~/wir~'); same(a, 'TUTOR6.WK1'); });
  const rec = (b, op) => { for (let o = 0; o < b.length;) { const p = b[o] | b[o + 1] << 8, n = b[o + 2] | b[o + 3] << 8; if (p === op) return [...b.slice(o + 4, o + 4 + n)].join(); o += 4 + n; } };
  check('Lesson 7: the print range, header and footer are saved as Lotus saves them', () => { const a = tut('123GO7.WK1'); keys(a, "/ppra1..e15~ohGoodwin's Sports Supply||1991 Income Statement~f|Page #~mb2~p66~qagpq{HOME}/fsMINE~"); const mine = a.disk.get('MINE.WK1'), want = tb('TUTOR7.WK1'); for (const op of [0x26, 0x25, 0x1a, 0x28]) eq(rec(mine, op), rec(want, op), 'record ' + op.toString(16)); same(a, 'TUTOR7.WK1'); eq([a.printer[2], a.printer[65 - 2]], ["    Goodwin's Sports Supply" + ' '.repeat(24) + '1991 Income Statement'.padStart(25), ' '.repeat(37) + 'Page 1']); });
  check('Lesson 8: a 3-D stacked bar graph, saved with the same settings', () => { const a = tut('123GO8.WK1'); keys(a, '/gocqab5..b9~xa5..a9~otfInternational Sales~tsBranch Office Revenue~tyU.S. Dollars~qrrqga5..e9~colrb4..e4~qtbtstf3yq{HOME}/fsMINE~'); const saved = b => { const G = WK1.readGraph(Uint8Array.from(rec(b, 0x2d).split(','))); delete G.other.labels; return G; }; eq(saved(a.disk.get('MINE.WK1')), saved(tb('TUTOR8.WK1'))); eq(saved(tb('TUTOR8.WK1')).three, true); });   // decoded: Lotus leaves old text after the end of each title
  check('Lesson 9: named graphs load, and are drawn', () => { const a = tut('TUTOR9.WK1'); keys(a, '/gnu'); eq(line(a, 2), 'LINE            STACKBAR'); keys(a, 'LINE~'); eq([a.graphOn, a.graph.type, a.graph.titles.first, a.graph.legend.B], [true, 'line', 'International Sales', '2nd Qrtr']); for (const n in a.graphs) { const G = JSON.parse(a.graphs[n]); eq(JSON.stringify(WK1.readGraph(WK1.writeGraph(G))), a.graphs[n]); } });
  check('Lesson 10: sorting on two keys, descending', () => { const a = tut('123GO10.WK1'); keys(a, '/dsrda4..f33~pa3~a~g/dspc3~d~sf3~d~g{HOME}/fsMINE~'); same(a, 'TUTOR10.WK1'); for (const op of [0x1b, 0x1d, 0x23]) eq(rec(a.disk.get('MINE.WK1'), op), rec(tb('TUTOR10.WK1'), op)); });
  check('Lesson 11: criteria ~london and <30000, editing during Find, Extract', () => {
    const a = tut('123GO11.WK1'); keys(a, "{HOME}/ca3..e3~g3~{GOTO}k4~y~/dqcg3..k4~ia3..e33~f"); eq([a.mode, here(a)], ['FIND', 'A4']); keys(a, '{DOWN}'); eq(at(a, 'E' + (a.p.r + 1)), 'y'); keys(a, '{QUERY}'); eq(a.mode, 'READY');
    keys(a, "{GOTO}k4~{DEL}{GOTO}j4~'<30000~{GOTO}i4~{~}london~{QUERY}{DOWN}"); eq([a.mode, here(a), at(a, 'B5')], ['FIND', 'A5', 'Derek']); keys(a, '{RIGHT 3}{EDIT}'); eq(a.mode, 'EDIT'); keys(a, '{BS 5}32400~'); eq([a.mode, at(a, 'D5')], ['FIND', 32400]); keys(a, '{DOWN}{UP}'); eq(here(a), 'D4', 'Ross no longer matches');
    keys(a, '{QUERY}{GOTO}a21~Tanaka{RIGHT}Jan~');                      // changed between the two files, though no lesson step says so
    keys(a, '/cg3..k3~g7~/dqog7..k7~eq{HOME}'); same(a, 'TUTOR11.WK1');
  });
  check('Lesson 11: F7 repeats the query stored in the file, with the same result', () => { const a = tut('TUTOR11.WK1'); keys(a, '/reg8..k19~'); eq(at(a, 'G8'), null); keys(a, '{QUERY}'); same(a, 'TUTOR11.WK1'); });
  check('Lesson 12: writing and running the ADDRESS macro', () => { const a = tut(); keys(a, "{GOTO}b1~Goodwin's Sports Supply{{}down{}}{DOWN}One Emerson Place{{}down{}}{DOWN}Cambridge, MA 02176{~}~{GOTO}b1~/rncaddress~~{GOTO}a1~address~{GOTO}f1~Enters the address for{DOWN}Goodwin's Sports Supply~{GOTO}b2~{EDIT}{HOME}{RIGHT}{DEL 3}Two~{GOTO}a7~{RUN}ADDRESS~"); same(a, 'TUTOR12.WK1'); });
  check('Lesson 13: recording a macro with LEARN', () => { const a = tut('123GO13.WK1'); keys(a, '{GOTO}b5~/wlrb5..b8~{GOTO}e5~{LEARN}@now~/rfd1~/wcs10~{LEARN}{CALC}'); eq([at(a, 'B5'), cell(a, 'E5')], ['@now~/rfd1~/wcs10~', '08-Jul-91 ']); keys(a, '{DEL}/wlc{GOTO}b5~/rncdate~~{GOTO}c13~{RUN}DATE~'); eq([cell(a, 'C13'), a.macro.running], ['08-Jul-91 ', false]); });
  check('Lesson 14: two recorded macros, the bug, and the fix', () => {
    const a = tut('123GO14.WK1'); keys(a, "/wlrb21..b24~{LEARN}/wchd1~{LEARN}{CALC}{GOTO}b21~/rnc\\h~~{GOTO}a21~'\\h~{GOTO}c21~Hides the salary column~{HOME}{LEARN}/wcdd1~{LEARN}{GOTO}b22~/rnc\\d~~{GOTO}a22~'\\d~{GOTO}c22~Displays the salary column~{HOME}{MACRO h}"); eq(a.sheet.width(3), 14, 'both macros ran, so the column is back');
    keys(a, '{GOTO}a22~/wir~{HOME}{MACRO h}'); eq(a.sheet.width(3), 0); keys(a, '{MACRO d}'); eq(a.sheet.width(3), 14); keys(a, '{DOWN}'); same(a, 'TUTOR14.WK1');
  });
  check('a sort direction survives inserting a row', () => { const a = tut('TUTOR10.WK1'); keys(a, '/wir~'); eq([a.sheet.set1.key1.dir, a.sheet.set1.key1.r0], ['D', 3]); });
  check('graph, print and title settings survive a save', () => { const a = tut('TUTOR9.WK1'); keys(a, '/ppohH1~mt5~qq/gotf{ESC}New~qnclast~q/fsMINE~/frMINE~'); eq([a.graph.titles.first, Object.keys(a.graphs), a.print.header, a.print.top], ['New', ['LAST', 'LINE', 'STACKBAR'], 'H1', 5]); });
  check('frozen titles survive a save', () => { const a = tut('TUTOR10.WK1'); keys(a, '{HOME}{GOTO}a4~/wth/fsMINE~/frMINE~{PGDN}'); eq([line(a, 4).slice(4, 19), line(a, 6).slice(4, 13), line(a, 7).slice(0, 2)], ['PERSONNEL DATA:', 'LAST NAME', '21']); });

  // =====================================================================
  group = 'Screen';
  check('a finished tutorial worksheet, character by character', () => {
    const a = tut('TUTOR7.WK1'); keys(a, '{GOTO}B13~');
    eq(line(a, 0), 'B13: (C0) @SUM(B6..B11)'.padEnd(75) + 'READY');
    eq(line(a, 3), '         A          B        C        D        E        F        G'); eq(line(a, 4), "1   1991 Expenses:  Goodwin's Sports Supply");
    eq(line(a, 9), '6   Phone         $1,395   $1,020     $963   $3,378'); eq(line(a, 16), '13  Totals       $34,413  $33,787  $32,414 $100,614'); eq(line(a, 18), '15  % Ins.         27.90%   29.15%   28.23%'); eq(line(a, 24), 'TUTOR7.WK1');
  });
  check('colours: grey text, cyan frame and pointer, blue active row and column', () => { const b = start('SAMPMACS.WK1').paint(); eq([b.at[0][0], b.at[0][75], b.at[3][0], b.at[3][30]], [0, 1, 1, 1]); const a = start(); keys(a, '{RIGHT}{DOWN}'); const c = a.paint(); eq([c.at[3][13], c.at[3][4], c.at[5][0], c.at[4][0], c.at[5][13], c.at[5][21], c.at[5][22], c.at[4][13]], [2, 1, 2, 1, 1, 1, 0, 0]); });
  check("menu matches the user's screenshot, with Release 2.3 wording", () => { const a = start(); keys(a, '/'); const b = a.paint(); eq(b.line(1).trimEnd(), 'Worksheet  Range  Copy  Move  File  Print  Graph  Data  System  Add-In  Quit'); eq(b.line(2).trimEnd(), 'Global  Insert  Delete  Column  Erase  Titles  Window  Status  Page  Learn'); eq([b.at[1][0], b.at[1][8], b.at[1][9]], [1, 1, 0]); eq(b.line(0).slice(76), 'MENU'); });
  check('long labels spill over blanks and stop at filled cells', () => { const a = put(start(), { A1: 'a label that is long', B2: 'x', A2: 'another long label' }); eq(line(a, 4), '1   a label that is long'); eq(line(a, 5), '2   another lx'); });
  check('label prefixes', () => { const a = put(start(), { A1: '"right', A2: '^mid', A3: '\\-=', A4: "'left" }); eq([cell(a, 'A1'), cell(a, 'A2'), cell(a, 'A3'), cell(a, 'A4')], ['   right', '   mid', '-=-=-=-=-', 'left']); });
  check('a number too wide for its column shows asterisks', () => { const a = put(start(), { A1: 123456 }); keys(a, '/rfc2~~'); eq(cell(a, 'A1'), '*********'); keys(a, '/wcs12~'); eq(cell(a, 'A1'), '$123,456.00 '); });

  // =====================================================================
  group = 'Formulas';
  const F = (list, cells) => { for (const [f, want] of list) typeof want === 'number' ? near(calc(f, cells), want, f) : eq(calc(f, cells), want, f); };
  check('operator precedence', () => F([['2+3*4', 14], ['-2^2', -4], ['2^3^2', 64], ['2^-1', 0.5], ['(2+3)*4', 20], ['10-4-3', 3], ['1+1=2', 1], ['#NOT#0#AND#1', 1], ['1=2#OR#3>2', 1], ['+"a"&"b"', 'ab'], ['5%', 0.05]]));
  check('statistics: labels count as zero, blanks are skipped', () => F([['@SUM(A1..A5)', 60], ['@AVG(A1..A5)', 15], ['@COUNT(A1..A5)', 4], ['@MIN(A1..A5)', 0], ['@MAX(A1..A5)', 30], ['@VAR(1,2,3,4)', 1.25], ['@STD(1,2,3,4)', Math.sqrt(1.25)]], { A1: 10, A2: 20, A3: 30, A4: 'text' }));
  check('maths', () => F([['@INT(-3.7)', -3], ['@MOD(-7,3)', -1], ['@ROUND(2.345,2)', 2.35], ['@ROUND(-1.5,0)', -2], ['@ROUND(1250,-2)', 1300], ['@SQRT(-1)', 'ERR'], ['@ATAN2(1,1)', Math.PI / 4], ['1/0', 'ERR'], ['@LOG(1000)', 3]]));
  check('dates', () => F([['@DATE(91,7,8)', 33427], ['@DATE(0,1,1)', 1], ['@DATE(0,3,1)', 61], ['@DATE(100,1,1)', 36526], ['@DATE(91,2,30)', 'ERR'], ['@YEAR(33427)', 91], ['@MONTH(33427)', 7], ['@DAY(33427)', 8], ['@DATEVALUE("8-Jul-91")', 33427], ['@NOW', 33427 + 14.5 / 24], ['@HOUR(@TIME(14,30,0))', 14]]));
  check('money', () => F([['@PMT(10000,0.01,12)', 888.4878867834168], ['@PV(100,0.1,3)', 248.6851990984222], ['@FV(100,0.1,3)', 331], ['@NPV(0.1,A1..A3)', 100 / 1.1 + 200 / 1.21 + 300 / 1.331], ['@IRR(0.1,B1..B3)', 0.1], ['@SLN(1000,100,9)', 100], ['@SYD(1000,100,9,1)', 180], ['@DDB(1000,100,10,2)', 160], ['@CTERM(0.1,200,100)', Math.log(2) / Math.log(1.1)], ['@RATE(121,100,2)', 0.1]], { A1: 100, A2: 200, A3: 300, B1: -100, B2: 60, B3: 55 * 1 }));
  check('text', () => F([['@LEFT("lotus",3)', 'lot'], ['@RIGHT("lotus",2)', 'us'], ['@MID("lotus",1,3)', 'otu'], ['@LENGTH("lotus")', 5], ['@FIND("t","lotus",0)', 2], ['@REPLACE("lotus",0,1,"L")', 'Lotus'], ['@PROPER("lotus one two")', 'Lotus One Two'], ['@TRIM("  a   b ")', 'a b'], ['@REPEAT("-",4)', '----'], ['@STRING(1.005,1)', '1.0'], ['@VALUE("$1,234.50")', 1234.5], ['@LENGTH(5)', 'ERR'], ['+"A"="a"', 1], ['@EXACT("A","a")', 0]]));
  check('lookups', () => F([['@VLOOKUP(25,A1..B3,1)', 'two'], ['@VLOOKUP(5,A1..B3,1)', 'ERR'], ['@INDEX(A1..B3,1,2)', 'three'], ['@CHOOSE(1,"a","b","c")', 'b'], ['@@("B1")', 'one'], ['@ROWS(A1..B3)', 3], ['@HLOOKUP(10,A1..B3,2)', 30]], { A1: 10, A2: 20, A3: 30, B1: 'one', B2: 'two', B3: 'three' }));
  check('logic and errors', () => F([['@IF(1>2,"y","n")', 'n'], ['@ISERR(1/0)', 1], ['@ISNA(@NA)', 1], ['@ISSTRING("x")', 1], ['@ISNUMBER("x")', 0], ['@ERR+1', 'ERR'], ['@NA+1', 'NA']]));
  check('a chain of 8,000 dependent cells, in the worst order', () => { const s = new E.Sheet(); s.enter(0, 7999, '1'); for (let r = 0; r < 7999; r++) s.enter(0, r, '+A' + (r + 2) + '+1'); s.recalc(); eq(s.read(0, 0), 8000); });
  check('circular references are reported', () => { const a = put(start(), { A1: '+B1', B1: '+A1' }); eq(!!a.sheet.circ, true); eq(line(a, 24).includes('CIRC'), true); });
  check('every @function named in 123.RI is known', () => { const miss = ORIGINAL.filter(s => /^@[A-Z@][A-Z0-9]+\(?$|^@@\($/.test(s)).map(s => s.slice(1).replace('(', '')).filter(n => !E.FN_BY_NAME[n]); eq(miss.sort(), ['APP', 'ISAAF', 'ISAPP'], 'missing (these three belong to add-ins)'); });
  check('formula code survives encoding', () => { const s = new E.Sheet(); for (const f of ['+$A$1+A$2-$A3*B4', '@IF(A1>=5#AND##NOT#(B1="x"),@SUM(A1..C3,4,D5),-2.5)', '@CHOOSE(A1,1,"two",@NA)', '-(A1^2)', '+"a"&B2', '@DATE(91,7,8)+40000']) { const c = E.encodeRPN(E.parse(f, s), 5, 9); eq(E.decompile(E.decodeRPN(c, 5, 9), s), f); } });

  // =====================================================================
  group = 'Number formats';
  check('each format', () => { const f = (v, b) => E.formatNumber(v, b, 20); eq([f(1234.5, 0x02), f(-1234.5, 0x22), f(1234567, 0x40), f(0.9599, 0x30), f(1234.5, 0x12), f(33427, 0x72), f(33427, 0x73), f(33427, 0x74), f(33427, 0x79), f(0.5, 0x77), f(0.75, 0x7c), f(4, 0x70), f(-3, 0x70)], ['1234.50', '($1,234.50)', '1,234,567', '96%', '1.23E+03', '08-Jul-91', '08-Jul', 'Jul-91', '07/08/91', '12:00:00 PM', '18:00', '++++', '---']); });
  check('General fits the column', () => { const f = (v, w) => E.formatNumber(v, 0x71, w); eq([f(1 / 3, 8), f(1234567.891, 8), f(123456789012, 8), f(0.00001234, 8), f(100, 8), f(0.1 + 0.2, 20)], ['0.333333', '1234568', '1.23E+11', '1.23E-05', '100', '0.3']); });

  // =====================================================================
  group = 'Typing and pointing';
  check('numbers, labels and formulas', () => { const a = start(); keys(a, '100{DOWN}hello{DOWN}+A1*2~'); eq([at(a, 'A1'), at(a, 'A2'), at(a, 'A3'), here(a)], [100, 'hello', 200, 'A3']); });
  check('mode indicator follows along', () => { const a = start(), m = s => { keys(a, s); return a.mode; }; eq([a.mode, m('5'), m('{ESC}'), m('x'), m('{ESC}{EDIT}'), m('{ESC}/'), m('{ESC}+{UP}'), m('{ESC}{ESC}/c')], ['READY', 'VALUE', 'READY', 'LABEL', 'EDIT', 'MENU', 'POINT', 'POINT']); });
  check('pointing builds a formula', () => { const a = put(start(), { A1: 1, A2: 2, A3: 3 }); keys(a, '{GOTO}B5~@SUM({LEFT}{UP 4}.{DOWN 2})~'); eq([src(a, 'B5'), at(a, 'B5'), here(a)], ['@SUM(A1..A3)', 6, 'B5']); });
  check('F4 makes a reference absolute', () => { const a = start(); keys(a, '{DOWN}+{UP}{ABS}*2~'); eq(src(a, 'A2'), '+$A$1*2'); });
  check('a bad formula drops into EDIT at the mistake', () => { const a = start(); keys(a, '+A1+*2~'); eq([a.mode, a.entry.ed.pos, a.beeps], ['EDIT', 4, 1]); });
  check('EDIT moves, inserts and deletes', () => { const a = put(start(), { A1: 'hello' }); keys(a, '{EDIT}{HOME}{DEL}J{END}!~'); eq(src(a, 'A1'), "'Jhello!"); }) ;
  check('End and an arrow jump along the data', () => { const a = put(start(), { A1: 1, A2: 2, A3: 3, A7: 4 }); const go = s => here(keys(a, s)); eq([go('{END}{DOWN}'), go('{END}{DOWN}'), go('{END}{DOWN}'), go('{HOME}'), go('{END}{HOME}')], ['A3', 'A7', 'A8192', 'A1', 'A7']); });
  check('Alt-F4 undoes, and redoes', () => { const a = start(); keys(a, '5~/re~'); eq(at(a, 'A1'), null); keys(a, '{UNDO}'); eq(at(a, 'A1'), 5); keys(a, '{UNDO}'); eq(at(a, 'A1'), null); });

  // =====================================================================
  group = 'Menus';
  const strings = new Set(ORIGINAL), walk = (m, path, fn) => { for (const it of m) { fn(it, path + it.n); if (it.m) walk(it.m, path + it.n + ' > ', fn); } };
  check('every menu name and description is in 123.RI', () => { const bad = []; let n = 0; walk(Menus.main.m, '/', (it, p) => { n++; if (!strings.has(it.n) && ![...strings].some(s => s.endsWith(it.n))) bad.push('name: ' + p); const d = it.d || (it.m ? it.m.map(x => x.n).join('  ') : null); if (d && !strings.has(d) && ![...strings].some(s => s.endsWith(d))) bad.push('text: ' + p + ' "' + d + '"'); }); eq(bad, []); eq(n > 250, true, n + ' items'); });
  check('every menu item runs a real command or says it is unavailable', () => { const bad = []; walk(Menus.main.m, '/', (it, p) => { if (it.x && !Commands[it.x]) bad.push(p + ' -> ' + it.x); }); eq(bad, []); });
  check('an unavailable item says so', () => { const a = start(); keys(a, '/s'); eq([a.mode, line(a, 24)], ['ERROR', 'System is not available in this version']); keys(a, '{ESC}'); eq(a.mode, 'READY'); });
  check('Esc steps back one question at a time', () => { const a = start(); keys(a, '/rff3~'); eq(a.mode, 'POINT'); keys(a, '{ESC}{ESC}'); eq(line(a, 1), 'Enter number of decimal places (0..15): 2'); keys(a, '{ESC}'); eq(line(a, 1).slice(0, 10), 'Fixed  Sci'); });
  check('/Copy adjusts relative references only', () => { const a = put(start(), { A1: 2, A2: 3, B1: '+A1*$A$1' }); keys(a, '/cB1~B2..B3~'); eq([src(a, 'B2'), at(a, 'B2'), src(a, 'B3')], ['+A2*$A$1', 6, '+A3*$A$1']); });
  check('/Move carries references along', () => { const a = put(start(), { A1: 7, B1: '+A1', C1: '@SUM(A1..A2)' }); keys(a, '/mA1..A2~D5~'); eq([src(a, 'B1'), src(a, 'C1'), at(a, 'B1'), at(a, 'A1')], ['+D5', '@SUM(D5..D6)', 7, null]); });
  check('/Worksheet Insert and Delete keep formulas right', () => { const a = put(start(), { A1: 1, A2: 2, A3: '@SUM(A1..A2)' }); keys(a, '{GOTO}A2~/wir~'); eq([src(a, 'A4'), at(a, 'A4')], ['@SUM(A1..A3)', 3]); keys(a, '/wdr~'); eq(src(a, 'A3'), '@SUM(A1..A2)'); keys(a, '/wic~'); eq(src(a, 'B3'), '@SUM(B1..B2)'); });
  check('/Range Name, and formulas that use it', () => { const a = put(start(), { A1: 4, A2: 5 }); keys(a, '/rncSALES~A1..A2~{GOTO}B1~@SUM(sales)~'); eq([at(a, 'B1'), src(a, 'B1')], [9, '@SUM(SALES)']); keys(a, '{GOTO}SALES~'); eq(here(a), 'A1'); });
  check('protection', () => { const a = start(); keys(a, '/ruA2~/wgpe5~'); eq([a.mode, a.error], ['ERROR', 'Protected cell']); keys(a, '{ESC}{DOWN}5~'); eq(at(a, 'A2'), 5); });
  check('hidden columns, titles, widths', () => { const a = start(); keys(a, '/wchB1~{RIGHT}'); eq(here(a), 'C1'); keys(a, '/wcdB1~{LEFT}'); eq(here(a), 'B1'); keys(a, '{DOWN}/wtb{PGDN 3}'); eq([line(a, 4).slice(0, 4).trim(), line(a, 5).slice(0, 4).trim(), here(a)], ['1', '59', 'B59']); });
  check('/Range Search replaces', () => { const a = put(start(), { A1: 'cat', A2: 'a cat', A3: 'dog' }); keys(a, '/rsA1..A3~cat~brcow~a'); eq([at(a, 'A1'), at(a, 'A2'), a.mode], ['cow', 'a cow', 'READY']); });
  check('/Range Value, Trans, Justify', () => { const a = put(start(), { A1: 2, A2: '+A1*3', A5: 'one two three four' }); keys(a, '/rvA1..A2~C1~/rtA1..A2~E1~/rjA5~'); eq([src(a, 'C2'), at(a, 'F1'), at(a, 'A5'), at(a, 'A6'), at(a, 'A7')], ['6', 6, 'one two', 'three', 'four']); });

  // =====================================================================
  group = 'Files and printing';
  check('/File Retrieve lists and opens worksheets', () => { const a = tut(); keys(a, '/fr'); eq([a.mode, line(a, 1)], ['FILES', 'Name of file to retrieve: C:\\123R23\\123GO10.WK1']); keys(a, '{RIGHT}~'); eq([a.sheet.path, at(a, 'A3')], ['C:\\123R23\\123GO11.WK1', 'LAST NAME']); });
  check('/File Save, reopen, and Replace', () => { const a = put(start(), { A1: 5, A2: '+A1/3', A3: '+"a"&"b"', A4: '@NA' }); keys(a, '/fsTEST~{RIGHT}9~/fsTEST~r/frTEST~'); eq([at(a, 'A1'), src(a, 'A2'), at(a, 'A3'), at(a, 'B1'), a.changed], [5, '+A1/3', 'ab', 9, false]); near(at(a, 'A2'), 5 / 3); eq(at(a, 'A4').n, 'NA'); });
  check('files persist across sessions, and /File Erase removes them', () => {   // a stand-in for localStorage
    const m = {}, store = { getItem: k => k in m ? m[k] : null, setItem: (k, v) => { m[k] = String(v); } }, session = () => { const a = new Lotus.App(new Lotus.Disk({}, store)); a.autoexec = false; return a; };
    keys(session(), "5{DOWN}+A1*3~/fsKEEP~"); const b = session(); keys(b, '/frKEEP~'); eq([at(b, 'A2'), b.error], [15, null]);
    keys(b, '/fewKEEP~n'); eq(session().disk.list(), ['KEEP.WK1'], 'answering No'); keys(b, '/fewKEEP~y'); eq([b.error, session().disk.list()], [null, []], 'answering Yes');
  });
  check('unsaved changes are protected', () => { const a = start(); keys(a, '5~/wey'); eq(line(a, 2), 'Do not erase the worksheet; return to READY mode'); keys(a, 'n'); eq(at(a, 'A1'), 5); keys(a, '/weyy'); eq(at(a, 'A1'), null); });
  check('/File Xtract and Combine', () => { const a = put(start(), { B2: 5, B3: '+B2*2' }); keys(a, '/fxfPART~B2..B3~{GOTO}D1~/fccePART~'); eq([src(a, 'D2'), at(a, 'D2')], ['+D1*2', 10]); keys(a, '/fcaePART~'); eq(at(a, 'D1'), 10); });
  check('/Print part of a worksheet, unformatted', () => { const a = tut('TUTOR7.WK1'); keys(a, '/pprA13..E15~oouqagq'); eq(a.printer, ['    Totals       $34,413  $33,787  $32,414 $100,614', '', '    % Ins.         27.90%   29.15%   28.23%']); eq(a.mode, 'READY'); });
  check('/Print File makes a paged .PRN', () => { const a = put(start(), { A1: 'x' }); keys(a, '/pfOUT~rA1~ohTitle|#~f|@~qgpq'); const t = String.fromCharCode(...a.disk.get('OUT.PRN')).split('\r\n'); eq([t.length, t[2], t[5], t[63]], [67, '    Title' + ' '.repeat(30) + '1', '    x', ' '.repeat(35) + '08-Jul-91']); });

  // =====================================================================
  group = 'Data and graphs';
  const db = { A1: 'NAME', B1: 'DEPT', C1: 'PAY', A2: 'Ann', B2: 'Sales', C2: 30, A3: 'bob', B3: 'Ops', C3: 10, A4: 'Cal', B4: 'Sales', C4: 20, E1: 'DEPT', E2: 'Sales', G1: 'NAME', H1: 'PAY' };
  check('/Data Fill', () => { const a = start(); keys(a, '/dfA1..B3~10~5~~'); eq([at(a, 'A1'), at(a, 'A3'), at(a, 'B1'), at(a, 'B3')], [10, 20, 25, 35]); });
  check('/Data Sort, two keys', () => { const a = put(start(), db); keys(a, '/dsdA2..C4~pB2~d~sC2~a~g'); eq(['A2', 'A3', 'A4'].map(r => at(a, r)), ['Cal', 'Ann', 'bob']); eq(a.mode, 'READY'); });
  check('/Data Query Extract, Find, Delete', () => { const a = put(start(), db); keys(a, '/dqiA1..C4~cE1..E2~oG1..H1~eq'); eq(['G2', 'H2', 'G3', 'G4'].map(r => at(a, r)), ['Ann', 30, 'Cal', null]); keys(a, '/dqf'); eq([a.mode, here(a)], ['FIND', 'A2']); keys(a, '{DOWN}'); eq(here(a), 'A4'); keys(a, '~ddq'); eq([at(a, 'A2'), at(a, 'A3')], ['bob', null]); });
  check('@D functions with formula criteria', () => { const a = put(start(), { ...db, E5: 'BIG', E6: '+C2>15', J1: '@DSUM(A1..C4,2,E1..E2)', J2: '@DCOUNT(A1..C4,0,E5..E6)', J3: '@DAVG(A1..C4,2,E1..E2)' }); eq([at(a, 'J1'), at(a, 'J2'), at(a, 'J3')], [50, 2, 25]); });
  check('/Data Table 1 and 2', () => { const a = put(start(), { A1: 1, B1: 1, D2: 5, D3: 6, E1: '+A1*10+B1' }); keys(a, '/dt1D1..E3~A1~'); eq([at(a, 'E2'), at(a, 'E3'), at(a, 'A1')], [51, 61, 1]); put(a, { D10: '+A1*B1', D11: 2, D12: 3, E10: 10, F10: 20 }); keys(a, '/dt2D10..F12~A1~B1~'); eq([at(a, 'E11'), at(a, 'F12')], [20, 60]); });
  check('/Data Regression, Distribution, Matrix', () => {
    const a = put(start(), { A1: 1, A2: 2, A3: 3, A4: 4, B1: 3, B2: 5, B3: 7, B4: 9.4 }); keys(a, '/drxA1..A4~yB1..B4~oD1~g'); near(at(a, 'F8'), 2.12); near(at(a, 'G2'), 0.8); eq([at(a, 'G5'), at(a, 'G6'), at(a, 'E1')], [4, 2, 'Regression Output:']);
    put(a, { J1: 2, J2: 3 }); keys(a, '/ddA1..A4~J1..J2~'); eq(['K1', 'K2', 'K3'].map(r => at(a, r)), [2, 1, 1]); put(a, { M1: 2, N1: 1, M2: 1, N2: 1 }); keys(a, '/dmiM1..N2~P1~'); eq(['P1', 'Q1', 'P2', 'Q2'].map(r => Math.round(at(a, r))), [1, -1, -1, 2]);
  });
  check('/Graph draws bars', () => { const a = tut('TUTOR7.WK1'); keys(a, '/gtbaE6..E11~xA6..A11~otfExpenses~qv'); eq(a.graphOn, true); const c = document.createElement('canvas'); c.width = 640; c.height = 400; Graphs.draw(c, a.graph, a.sheet); const d = c.getContext('2d').getImageData(0, 0, 640, 400).data; let red = 0; for (let i = 0; i < d.length; i += 4) if (d[i] === 255 && d[i + 1] === 85 && d[i + 2] === 85) red++; eq(red > 5000, true, red + ' bar pixels'); keys(a, '~'); eq(a.mode, 'MENU'); });

  // =====================================================================
  group = "Macros that run on opening, and Lotus's sample macros";
  // A two-way chooser: the macro stops inside /Copy so the reader can point at a line
  const chooser = () => { const a = put(start(), { C3: 'North', C4: 'South', B20: 1, A50: "'{GOTO}A1~SALES BY REGION~{GOTO}B3~/cB20~{?}~", A51: "'{IF B3=1}/reB3~{GOTO}A100~", A52: "'{IF B4=1}/reB4~{GOTO}A200~" }); keys(a, '/rnc\\0~A50~/fsREGIONS~'); a.autoexec = true; Commands.open.call(a, 'REGIONS.WK1'); return a; };
  check('a \\0 macro runs on opening and waits for a choice', () => { const a = chooser(); eq([a.macro.running, a.mode, line(a, 1), here(a), at(a, 'A1')], [true, 'POINT', 'To where? B3', 'B3', 'SALES BY REGION']); eq(line(a, 24).includes('CMD'), true); });
  check('choosing the first line', () => { const a = chooser(); keys(a, '~'); eq([a.macro.running, a.mode, a.error, here(a), a.sheet.origin.r, at(a, 'B3')], [false, 'READY', null, 'A100', 99, null]); });
  check('choosing the second line', () => { const a = chooser(); keys(a, '{DOWN}~'); eq([a.macro.running, a.error, here(a), at(a, 'B4')], [false, null, 'A200', null]); });
  const M = () => start('SAMPMACS.WK1');
  check('SAMPMACS \\G opens the list of range names', () => { const a = keys(M(), '{MACRO G}'); eq([a.macro.running, a.mode, a.list.full, a.list.items.length], [false, 'NAMES', true, 25]); keys(a, 'P~'); eq(here(a), 'B20'); });
  check('SAMPMACS \\S puts the current row at the top', () => { const a = keys(M(), '{GOTO}A10~{UP 4}{DOWN 3}{MACRO S}'); eq([here(a), a.sheet.origin.r], ['A9', 8]); });
  check("SAMPMACS \\D enters today's date as a value", () => { const a = keys(M(), '{GOTO}A60~{MACRO D}'); eq([a.sheet.get(0, 59).k, Math.floor(at(a, 'A60')), cell(a, 'A60'), a.panelOff, a.windowsOff], ['n', 33427, ' 08-Jul-91 ', false, false]); });
  check('SAMPMACS \\R asks for decimals, then rounds down the column', () => { const a = M(); put(a, { A60: 1.23456, A61: 9.87654, A62: 'stop' }); keys(a, '{GOTO}A60~{MACRO R}'); eq([a.macro.running, line(a, 1)], [true, 'Round to how many decimal places?']); keys(a, '3~'); eq([a.macro.running, a.error, src(a, 'A60'), src(a, 'A61'), at(a, 'A62'), here(a), at(a, 'B20')], [false, null, '@ROUND(1.23456,3)', '@ROUND(9.87654,3)', 'stop', 'A62', '3']); near(at(a, 'A61'), 9.877); });
  check('SAMPMACS \\C shows its own menu and drives /Worksheet', () => {
    const a = keys(M(), '{MACRO C}'); eq([line(a, 1), line(a, 2), a.mode], ['Global  Set  Reset  Hide  Unhide  AddCol  DelCol  Quit', 'Set global column width for worksheet', 'MENU']);
    keys(a, 'g14~'); eq([a.sheet.globalWidth, a.mode], [14, 'MENU'], 'Global, then the menu again'); keys(a, 'sJ1..K1~22~'); eq([a.sheet.width(9), a.sheet.width(10)], [22, 22]); keys(a, 'hJ1~'); eq(a.sheet.width(9), 0); keys(a, 'uJ1~'); eq(a.sheet.width(9), 22); keys(a, 'rJ1..K1~'); eq(a.sheet.width(9), 14); keys(a, 'q'); eq([a.macro.running, a.mode], [false, 'READY']);
  });
  check('SAMPMACS \\M stops with an error: its LABEL range is undefined in this file', () => { const a = keys(M(), '{MACRO M}'); eq([a.mode, a.macro.running, a.error], ['ERROR', false, 'Invalid cell or range address']); });

  // =====================================================================
  group = 'Macro language';
  const prog = (lines, cells) => { const a = put(start(), cells || {}); lines.forEach((l, i) => a.sheet.put(25, i, { k: 'l', p: "'", s: l, f: 0xff })); a.sheet.names.set('\\A', { R: { c0: 25, r0: 0, c1: 25, r1: 0 } }); return a; };
  const go = (lines, more, cells) => keys(prog(lines, cells), '{MACRO A}' + (more || ''));
  check('{FOR}, {LET}, {IF}, subroutines with arguments', () => { const a = go(['{FOR A1,1,5,1,Z4}', '{Z7 6*7,"done"}', '{QUIT}', '{IF A1=3}{RETURN}', '{LET A2,A2+A1}', '', '{DEFINE B1:value,B2:string}', '{LET A3,B1+1}{RETURN}']); eq([at(a, 'A1'), at(a, 'A2'), at(a, 'A3'), at(a, 'B1'), at(a, 'B2')], [6, 12, 43, 42, 'done']); });
  check('{MENUBRANCH}, Esc continues after it', () => { const m = { B1: 'Yes', C1: 'No', B2: 'say yes', C2: 'say no', B3: "'{LET A1,1}", C3: "'{LET A1,2}" }; eq(at(go(['{MENUBRANCH B1}', '{LET A1,9}'], 'n', m), 'A1'), 2); eq(at(go(['{MENUBRANCH B1}', '{LET A1,9}'], '{ESC}', m), 'A1'), 9); });
  check('{GETNUMBER}, {GET}, {?}', () => { const a = go(['{GETNUMBER "How many? ",A1}{GET A2}{?}~{DOWN}5~'], '2*21~x{RIGHT}ab~'); eq([at(a, 'A1'), at(a, 'A2'), at(a, 'B1'), at(a, 'B2')], [42, 'x', 'ab', 5]); });
  check('{ONERROR} catches a failure', () => { const a = go(['{ONERROR Z3,A5}{GOTO}NOWHERE~', '{LET A1,1}', '{LET A2,2}']); eq([at(a, 'A1'), at(a, 'A2'), at(a, 'A5'), a.mode], [null, 2, 'Invalid cell or range address', 'READY']); });
  check('an unknown command names the cell', () => { const a = go(['{LET A1,1}', '{NONSENSE}']); eq(a.error, 'Unrecognized key/range name {NONSENSE} (Z2)'); });
  check('{PUT}, {BLANK}, {CONTENTS}, {DISPATCH}, {RECALC}', () => { const a = go(['{PUT A1..B2,1,1,7}{LET C1,7}{BLANK C1}{CONTENTS D1,B2,6}{DISPATCH E1}', '{LET A9,"wrong"}', '{LET A9,"right"}'], '', { E1: 'Z3' }); eq([at(a, 'B2'), at(a, 'C1'), at(a, 'D1'), at(a, 'A9')], [7, null, '    7 ', 'right']); });
  check('text files: {WRITELN}, {READLN}, {FILESIZE}', () => { const a = go(['{OPEN "T.TXT",W}{BEEP}', '{WRITELN "one"}{WRITELN "two"}{CLOSE}', '{OPEN "T.TXT",R}', '{READLN A1}{READLN A2}{FILESIZE A3}{CLOSE}']); eq([at(a, 'A1'), at(a, 'A2'), at(a, 'A3'), a.beeps], ['one', 'two', 10, 0]); });
  check('/X commands', () => { const a = go(['/XNHow many? ~A1~', '/XIA1>5~/XGZ4~', '/XQ', '{LET A2,"big"}'], '6~'); eq([at(a, 'A1'), at(a, 'A2')], [6, 'big']); });
  check('Ctrl-Break stops an endless loop', () => { const a = go(['{LET A1,A1+1}{BRANCH Z1}']); eq([a.macro.running, at(a, 'A1') > 100], [true, true]); keys(a, '{BREAK}'); eq([a.macro.running, a.error], [false, 'Break']); });
  check('Alt-F2 steps one instruction at a time', () => { const a = prog(['{LET A1,1}{LET A2,2}']); keys(a, '{STEP}{MACRO A}'); eq([at(a, 'A1'), line(a, 24).slice(0, 14)], [null, 'Z1: {LET A1,1}']); keys(a, ' '); eq([at(a, 'A1'), at(a, 'A2')], [1, null]); keys(a, '  '); eq(at(a, 'A2'), 2); });
  check('Alt-F5 records keystrokes that replay as a macro', () => { const a = start(); keys(a, '/wlrD1..D5~{LEARN}5{DOWN}{LEARN}'); eq([at(a, 'D1'), here(a)], ['5{D}', 'A2']); keys(a, '/rnc\\T~D1~{MACRO T}'); eq([at(a, 'A2'), here(a)], [5, 'A3']); });
  check('one Undo reverses a whole macro', () => { const a = go(['{LET A1,1}{LET A2,2}5~']); keys(a, '{UNDO}'); eq([at(a, 'A1'), at(a, 'A2')], [null, null]); });
  check('every macro command named in 123.RI is handled or declined', () => { const known = 'BRANCH RETURN IF QUIT FOR GETLABEL GETNUMBER MENUBRANCH MENUCALL LET PUT WAIT BEEP WINDOWSON WINDOWSOFF PANELON PANELOFF GET LOOK INDICATE CONTENTS RECALC RECALCCOL BLANK ONERROR BREAKON BREAKOFF DISPATCH FORBREAK RESTART OPEN CLOSE READ READLN WRITE WRITELN GETPOS SETPOS FILESIZE BORDERSOFF BORDERSON GRAPHON GRAPHOFF FRAMEON FRAMEOFF BREAK APPENDRIGHT APPENDBELOW DEFINE'.split(' '); eq(known.filter(n => !Macro.CMDS[n]), []); });

  // =====================================================================
  const bad = rows.filter(r => !r.ok).length, view = document.getElementById('view'); let last = '';
  for (const r of rows) { const d = document.createElement('div'); if (!r.ok) d.className = 'bad'; d.textContent = (r.group !== last ? '\n' + r.group + '\n' : '') + '  ' + (r.ok ? 'ok   ' : 'FAIL ') + r.name + (r.ok ? '' : '\n       ' + r.detail); last = r.group; view.appendChild(d); }
  const s = document.createElement('div'); s.textContent = '\n' + rows.length + ' checks, ' + bad + ' failed'; view.appendChild(s);
  const out = document.createElement('script'); out.type = 'application/json'; out.id = 'report'; out.textContent = JSON.stringify(rows).replace(/</g, '\\u003c'); document.body.appendChild(out);
})();
