#!/bin/bash
# Run every check in headless Chrome. Exits non-zero if any fail, or if the
# page does not finish. Open test/harness.html in a browser for the same report.
# (Adapted from the SimCity 2000 project's run_harness.sh.)
CHROME="${CHROME:-/Applications/Google Chrome.app/Contents/MacOS/Google Chrome}"
DIR="$(cd "$(dirname "$0")" && pwd)"
"$CHROME" --headless=new --disable-gpu --virtual-time-budget=60000 --dump-dom "file://$DIR/harness.html" 2>/dev/null | python3 -I -c '
import html, json, re, sys
page = sys.stdin.read()
crash = re.search(r"<pre id=\"crash\">(.*?)</pre>", page, re.S)
m = re.search(r"id=\"report\">(.*?)</script>", page, re.S)
if crash: print("CRASH", html.unescape(crash.group(1)))
if not m: sys.exit("harness did not finish")
rows = json.loads(m.group(1))
last = None
for r in rows:
    if r["group"] != last: last = r["group"]; print("\n" + last)
    print("  %-4s %s%s" % ("ok" if r["ok"] else "FAIL", r["name"], "" if r["ok"] else "\n         " + r["detail"].replace("\n", "\n         ")))
bad = sum(not r["ok"] for r in rows)
print("\n%d checks, %d failed" % (len(rows), bad)); sys.exit(bool(bad or crash))'
