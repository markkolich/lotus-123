#!/usr/bin/env python3
"""Rebuild data/ from the original program files. They are not included; put a
copy in ../Lotus-1-2-3, beside this folder and not inside it.

  data/samples.js   the sample worksheet that came with 1-2-3, base64 (so
                    index.html works from file://)
  data/tutor.js     the 26 worksheets of Lotus's own tutorial, from tutor.zip;
                    used only by the harness
  data/original.js  every text string in 123.RI: the menus, prompts and messages
                    that the harness compares ours against
  data/font.css     the VGA font as a data: URL

Only the worksheets named in SAMPLES are packed, whatever else is in the folder,
so nobody's own worksheets end up here. samples.js, tutor.js and original.js hold
material from the original Lotus program, which is Lotus's copyright.
"""
import base64, json, pathlib, re, zipfile

WEB = pathlib.Path(__file__).resolve().parent.parent
SRC, OUT = WEB.parent / "Lotus-1-2-3", WEB / "data"
SAMPLES = ["SAMPMACS.WK1"]

b64 = lambda p: base64.b64encode(p.read_bytes()).decode()
samples = {n: b64(SRC / n) for n in SAMPLES}
(OUT / "samples.js").write_text("window.SAMPLES = " + json.dumps(samples, indent=1) + ";\n")

with zipfile.ZipFile(SRC / "tutor.zip") as z:
    tutor = {n.upper(): base64.b64encode(z.read(n)).decode() for n in sorted(z.namelist()) if n.upper().endswith(".WK1")}
(OUT / "tutor.js").write_text("window.TUTOR = " + json.dumps(tutor, indent=1) + ";\n")

raw = (SRC / "123.RI").read_bytes()
strings = {s.decode("ascii") for s in re.findall(rb"[\x20-\x7e]{1,}", raw)}
(OUT / "original.js").write_text("window.ORIGINAL = " + json.dumps(sorted(strings)) + ";\n")

font = b64(OUT / "Web437_IBM_VGA_8x16.woff")
(OUT / "font.css").write_text(
    "/* Web437 IBM VGA 8x16 from The Ultimate Oldschool PC Font Pack by VileR,\n"
    "   https://int10h.org/oldschool-pc-fonts/ - licensed CC BY-SA 4.0 */\n"
    "@font-face{font-family:'IBM VGA';src:url(data:font/woff;base64," + font + ") format('woff')}\n")
print(len(samples), "worksheets,", len(tutor), "tutorial worksheets,", len(strings), "original strings, font", len(font), "chars")
