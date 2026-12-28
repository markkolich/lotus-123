# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

A rebuild of Lotus 1-2-3 Release 2.3 for DOS in plain HTML and JavaScript. `README.md` lists what is not implemented and which behaviours are guesses; keep both lists current when you change them.

## Commands

There is no build step, package manager or linter. Open `index.html` directly from disk; it must keep working from `file://`, so no ES modules and no `fetch`.

    test/run.sh                       # every check, in headless Chrome (about a second)
    test/run.sh | grep -A2 'titles'   # look at particular checks; there is no filter, all of them always run
    CHROME=/path/to/chrome test/run.sh
    python3 tools/build_data.py       # regenerate data/; needs the original program in ../Lotus-1-2-3

`test/run.sh` exits non-zero on any failure or if the page crashes. `test/harness.html` shows the same report in a browser.

To see a screen, drive the real page with URL options (`file`, `keys`, `auto`, described in `js/main.js`):

    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome" --headless=new --disable-gpu --hide-scrollbars \
      --window-size=1312,890 --virtual-time-budget=4000 --screenshot=out.png \
      "file://$PWD/index.html?file=SAMPMACS.WK1&auto=0&keys=%7BGOTO%7DB13~"

On macOS, `open -a "Google Chrome" "file://...?file=X"` drops the query string and opens a blank worksheet.

## Architecture

Each file in `js/` is a classic script that hangs one or two globals on `window` (`Engine`, `WK1`, `Lotus`, `Graphs`, `Tables`, `Commands`, `Menus`, `Macro`, `Screen`). Load order matters and is written out twice: in `index.html` and in `test/harness.html`.

**One keyboard path.** `App.press(key)` in `js/app.js` is a state machine that handles every keystroke, whether it comes from a person, a macro or a test. Macros (`js/macro.js`) and tests type keys and do not call commands directly, so a feature that works from the keyboard works in macros too. `App.key` is the outer entry point for a person's keys: it adds Learn recording, Break, and routing to a macro that is waiting for input.

**The screen is a text buffer.** `App.paint()` returns an 80x25 `Buffer` of characters and attributes, and `js/screen.js` only draws it. The engine, app and commands do not touch the DOM, which is why tests can check whole screen lines. Graphs are the exception: `js/graph.js` draws on a canvas.

**Menus and commands.** `js/menus.js` is data; an item names a method of `Commands` and its argument. An item with no command still appears and reports that it is not available. Commands in `js/commands.js` run with `this` as the App. Interactive ones are generators that yield questions (`range`, `text`, `menu`, `list`, `keys`), which `App.run`, `replay` and `settle` turn into prompts:

- Esc goes back one question by re-running the generator with the earlier answers. A command must therefore change nothing before its last question, or `yield COMMIT` first, after which Esc ends the command.
- Call `this.touch()` after changing the worksheet. It marks it changed, stores the undo state and recalculates.
- Throw `LotusError` for anything the user should see as an ERROR; other exceptions are treated as bugs.

**The sheet.** `Engine.Sheet` holds cells in a Map keyed by `row * 256 + column`. Cells are `{k, ...}` with `k` one of `n` number, `l` label, `f` formula, `b` blank but formatted, and `f` the WK1 format byte. Undo snapshots copy the Map but share the cell objects, so replace a cell with `put`; do not edit it in place. Formulas are stored as an AST, which converts to text (`decompile`) and to Lotus's own bytecode (`encodeRPN`, `decodeRPN`). Anything that stores a cell reference must be handled in `Sheet.mapAll`, or inserting and deleting rows will break it.

**Files must survive a round trip.** `js/wk1.js` keeps every record it does not understand and writes it back. For settings it does understand, it writes the original bytes back unless the value has changed, because real files contain leftover garbage in unused fields. Loading and saving an unedited worksheet must give identical bytes, and the harness checks this for all the Lotus files.

## Tests

`test/tests.js` drives the program in macro notation: `keys(a, '/rfc2~~')`. `start(file)` gives a fresh app with the clock fixed at 8 July 1991, and `tut(file)` does the same with Lotus's tutorial worksheets on its disk.

The original program's files are the reference, not our own output:

- `data/tutor.js` pairs each lesson's starting worksheet (`123GOn.WK1`) with the finished one saved by real 1-2-3 (`TUTORn.WK1`). The lesson tests type the lesson and compare every cell.
- Formula cells keep the value Lotus stored in `saved`, to compare with a recalculation.
- `data/original.js` holds the text of the original program. Every menu name and description is checked against it, so rewording a menu item fails a test.

Comments in the code mark where a behaviour comes from: `[file]` confirmed in an original file, `[spec]` documented, `[guess]` neither. Keep using them, and do not present a guess as confirmed.

## Constraints

- This is a public repository. Tests, docs, screenshots and `data/` may use only Lotus's sample and tutorial worksheets or made-up data, never someone's own worksheets. `tools/build_data.py` packs a fixed list of samples for this reason, and a test checks it.
- `data/*.js` and `data/font.css` are generated by `tools/build_data.py`; do not edit them by hand.
- The MIT license does not cover the font or the material from Lotus. `README.md` lists the exceptions; update that list if you add such files.
