/* screen.js - draws the app's 80x25 buffer in the page and feeds it keys. */
(function (g) {
  'use strict';
  const { COLS, ROWS } = g.Lotus;
  const ESCAPES = { '&': '&amp;', '<': '&lt;', '>': '&gt;' };

  class Screen {
    constructor(el, canvas) {
      this.el = el; this.canvas = canvas; this.rows = [];
      for (let i = 0; i < ROWS; i++) { const d = document.createElement('div'); el.appendChild(d); this.rows.push({ d, html: null }); }
      this.cur = document.createElement('i'); el.appendChild(this.cur);
      addEventListener('resize', () => this.fit()); this.fit();
    }
    // Whole device-pixel multiples keep the 8x16 bitmap font sharp.
    fit() {
      const dpr = devicePixelRatio || 1, w = innerWidth - 32, h = innerHeight - 90;
      const k = Math.max(1, Math.floor(Math.min(w / 640, h / 400) * dpr)) / dpr;
      document.documentElement.style.setProperty('--px', k + 'px');
    }
    draw(app) {
      const b = app.paint();
      for (let r = 0; r < ROWS; r++) {
        let html = '', c = 0;
        while (c < COLS) { const a = b.at[r][c]; let s = ''; while (c < COLS && b.at[r][c] === a) { const ch = b.ch[r][c++]; s += ESCAPES[ch] || (ch < ' ' ? ' ' : ch); } html += a ? '<b class="a' + a + '">' + s + '</b>' : s; }
        if (this.rows[r].html !== html) { this.rows[r].d.innerHTML = html; this.rows[r].html = html; }
      }
      this.cur.style.display = b.cursor ? '' : 'none';
      if (b.cursor) { this.cur.style.left = 'calc(var(--px)*' + b.cursor.c * 8 + ')'; this.cur.style.top = 'calc(var(--px)*' + (b.cursor.r * 16 + 13) + ')'; }
      this.canvas.style.display = app.graphOn ? 'block' : 'none';
      if (app.graphOn) g.Graphs.draw(this.canvas, app.graph, app.sheet);
    }
  }

  const NAMED = { ArrowUp: 'UP', ArrowDown: 'DOWN', ArrowLeft: 'LEFT', ArrowRight: 'RIGHT', Home: 'HOME', End: 'END', PageUp: 'PGUP', PageDown: 'PGDN', Enter: 'ENTER', Escape: 'ESC', Backspace: 'BS', Delete: 'DEL', Insert: 'INS' };
  // Browser key event -> 1-2-3 key name, or null to leave it to the browser.
  function keyName(e) {
    if (e.metaKey) return null;
    if (e.key === 'Tab') return e.shiftKey ? 'BIGLEFT' : 'BIGRIGHT';
    if (e.ctrlKey) { if (e.key === 'ArrowLeft') return 'BIGLEFT'; if (e.key === 'ArrowRight') return 'BIGRIGHT'; return e.key === 'c' || e.key === 'Cancel' || e.key === 'Pause' ? 'BREAK' : null; }
    if (/^F([1-9]|10)$/.test(e.key)) return (e.altKey ? 'ALT-' : '') + e.key;
    if (e.altKey && /^Key[A-Z]$/.test(e.code)) return 'MACRO:' + e.code[3];   // Alt+letter types accents on a Mac, so use the physical key
    if (NAMED[e.key]) return NAMED[e.key];
    return e.key.length === 1 ? e.key : null;
  }
  g.Screen = Screen; g.keyName = keyName;
})(window);
