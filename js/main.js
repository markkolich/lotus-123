/* main.js - connects the program to the page.
 *
 * URL options, used for screenshots: ?file=SAMPMACS.WK1 opens a worksheet,
 * &auto=0 skips its \0 macro, &keys=/wg types keystrokes in macro notation
 * (saved files are neither read nor written when keys are given).
 */
(function () {
  'use strict';
  const $ = id => document.getElementById(id), q = new URLSearchParams(location.search);
  const bytes = s => Uint8Array.from(atob(s), c => c.charCodeAt(0)), files = {};
  for (const n in window.SAMPLES || {}) files[n] = bytes(SAMPLES[n]);
  let store = null; try { store = window.localStorage; } catch (e) { /* storage is blocked; files last until the page closes */ }
  const app = window.app = new Lotus.App(new Lotus.Disk(files, q.has('keys') ? null : store)), screen = new Screen($('screen'), $('graph'));

  let audio = null;
  app.onbeep = () => { try { audio = audio || new AudioContext(); const o = audio.createOscillator(), v = audio.createGain(); o.type = 'square'; o.frequency.value = 800; v.gain.value = 0.04; o.connect(v).connect(audio.destination); o.start(); o.stop(audio.currentTime + 0.12); } catch (e) { /* no sound */ } };
  function draw() {
    screen.draw(app);
    $('paper').style.display = app.printer.length ? 'block' : 'none'; $('paper').querySelector('pre').textContent = app.printer.join('\n');
  }
  app.onchange = draw;

  addEventListener('keydown', e => {
    app.capsOn = e.getModifierState('CapsLock'); app.numOn = e.getModifierState('NumLock');
    if (e.target.tagName === 'BUTTON' && (e.key === 'Enter' || e.key === ' ' || e.key === 'Tab')) return;
    const k = keyName(e); if (!k) return;
    e.preventDefault(); app.key(k);
  });
  addEventListener('paste', e => { const t = e.clipboardData.getData('text').split(/\r?\n/)[0]; for (const ch of t) app.key(ch); });
  $('screen').addEventListener('mousedown', e => {
    const b = $('screen').getBoundingClientRect(), x = Math.floor((e.clientX - b.left) / b.width * 80), y = Math.floor((e.clientY - b.top) / b.height * 25);
    if (y < 4 || y > 23 || app.macro.running || !(app.ready || app.mode === 'POINT')) return;
    const c = app.columns().find(v => x >= v.x && x < v.x + v.w), r = app.rows()[y - 4]; if (!c || r === undefined) return;
    app.p.c = c.c; app.p.r = r; draw();
  });

  function load(name, buf) { app.disk.put(name, new Uint8Array(buf)); Commands.open.call(app, name); draw(); }
  const pick = f => f && f.arrayBuffer().then(b => { try { WK1.read(b); } catch (e) { app.fail('Not a valid worksheet file'); return draw(); } if (app.changed && !confirm('Worksheet changes not saved. Open ' + f.name + ' anyway?')) return; load(f.name.toUpperCase().replace(/\.WKS$/, '.WK1'), b); });
  $('open').onclick = () => $('file').click();
  $('file').onchange = () => { pick($('file').files[0]); $('file').value = ''; $('open').blur(); };
  addEventListener('dragover', e => e.preventDefault()); addEventListener('drop', e => { e.preventDefault(); pick(e.dataTransfer.files[0]); });
  $('download').onclick = () => { const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([WK1.write(app.sheet)])); a.download = app.sheet.path.split('\\').pop() || 'SHEET.WK1'; a.click(); setTimeout(() => URL.revokeObjectURL(a.href), 1000); $('download').blur(); };
  $('help').onclick = () => { app.key('F1'); $('help').blur(); };
  $('print').onclick = () => print(); $('tear').onclick = () => { app.printer = []; draw(); $('tear').blur(); };
  addEventListener('beforeunload', e => { if (app.changed && !q.has('keys')) e.preventDefault(); });
  setInterval(() => { if (!app.macro.running) draw(); }, 5000);

  if (q.get('auto') === '0') app.autoexec = false;
  if (q.has('file')) Commands.open.call(app, q.get('file'));
  if (q.has('keys')) app.macro.type(q.get('keys'));
  draw(); document.fonts.load("16px 'IBM VGA'").then(draw);          // a graph drawn before the font arrives would use a substitute
})();
