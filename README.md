# Lotus 1-2-3 in the browser

A rebuild of the DOS spreadsheet Lotus 1-2-3 (Release 2.3) in plain HTML5 and
JavaScript. It reads and writes `.WK1` worksheets and runs macros!

This is a non-commercial hobby project, made just to enjoy some fun nostalgia. It
is not affiliated with or endorsed by the owners of Lotus 1-2-3.

Open `index.html` in a browser. There is nothing to install or build, and it
works offline. Press `/` for the menu and F1 for the keys. Saved files are kept
in the browser's own storage; use "Download worksheet" to get a real `.WK1`.

## Screenshots

Using sample worksheets that came with the original Lotus 1-2-3.

A budget from the tutorial, with the formula of the current cell at the top:

![A budget worksheet with monthly expenses and totals](docs/worksheet.png)

| | |
|---|---|
| ![The Worksheet menu open above the budget](docs/menu.png)<br>The menu, opened with `/` | ![A sheet of macros with a description beside each one](docs/macros.png)<br>Lotus's sample macros |
| ![A 3-D stacked bar graph of sales in five cities](docs/graph-3d-bar.png)<br>A 3-D stacked bar graph | ![A line graph of the same sales](docs/graph-line.png)<br>A line graph saved in the worksheet |

A database query. The criteria in row 4 pick everyone outside London who earns
less than $30,000, and the matching records are listed below:

![A database query with its criteria and the records it found](docs/database.png)

## Tests

    test/run.sh

runs every check in headless Chrome and exits non-zero on failure. Opening
`test/harness.html` shows the same report. Expected values come from the
original files where possible: the worksheets' bytes, the results Lotus stored
beside each formula, and the menu text in `123.RI`. Lotus's own tutorial
(`tutor.zip`) gives the keystrokes for each lesson and the finished worksheet; the
harness types lessons 2-8, 10-12 and 14 and compares the results with those files.
(Lesson 9's graphs are loaded, not typed; lesson 13's finished file does not contain
its result.) The rest were worked out by hand; nothing has been compared with 1-2-3 itself running.

## Layout

| File | Purpose |
|---|---|
| `js/engine.js` | cells, formulas, @functions, formats, insert/copy/move |
| `js/wk1.js` | the `.WK1` format; records it does not understand are kept as they were |
| `js/app.js` | keyboard state machine and the 80x25 screen |
| `js/menus.js`, `js/commands.js` | the menu tree, and what each item does |
| `js/macro.js` | macro interpreter; it presses keys through the same path as a person |
| `js/tables.js`, `js/graph.js` | the /Data calculations, and graphs |
| `js/screen.js`, `js/main.js` | drawing, browser keys, page wiring |
| `tools/build_data.py` | rebuilds `data/` from the original program in `../Lotus-1-2-3/`, which is not included |
| `docs/` | the screenshots above |

## Not implemented

The menu shows these, and choosing one says it is not available: Window (split
screen), System, Add-In, Range Input, Data Parse, File Admin Reservation and Table,
Print Encoded and Background, Graph Save (`.PIC`), Graph Type Features except
3D-Effect, Graph Name Table, graph area fill, data labels, and scale format and indicator, and
these defaults: Printer, Update, Help, Add-In, Expanded-Memory, the
International settings except Negative, and the International clock.

Macro commands `{FORM}`, `{FORMBREAK}`, `{IFKEY}`, `{SYSTEM}` and `{APP1}` to
`{APP4}` stop with a message.

Other limits: the settings dialog boxes that Release 2.3 shows with some menus
(/Graph, /Print, /Data Sort and others) are not drawn, so use the menus instead;
HLCO and Mixed graphs are saved as Line and Bar, because their codes in the file
are not known; new graphs start in colour, where the original starts in black and
white; printer setup strings are accepted and ignored.

## Guesses

These follow documentation or judgement, not evidence from the original:
the exact position of a closing `%` in a column, how an NA result is stored, page layout details in /Print,
graph colours and the look of graphs other than bars (bars follow Lotus's own
`STACK.PIC`), the order of the two border ranges in the file, and the wording of some help and status screens.

## License

The code is under the [MIT License](LICENSE). It does not cover:

- the font, Web437 IBM VGA 8x16 by VileR, https://int10h.org/oldschool-pc-fonts/,
  which is CC BY-SA 4.0 (`data/Web437_IBM_VGA_8x16.woff` and `data/font.css`)
- material from the original Lotus 1-2-3, which belongs to its owners: the
  worksheets and program text in `data/samples.js`, `data/tutor.js` and
  `data/original.js`, the sample worksheets shown in `docs/`, and menu
  descriptions in `js/menus.js` that repeat the original's wording
