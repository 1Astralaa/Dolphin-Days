#!/usr/bin/env python3
"""Cache-busting for the published site.

Stamps every local module import (and the page's main.js / style.css links) with ?v=<version>,
so browsers and GitHub Pages' cache load the new code after an update instead of a stale mix.
The GitHub Pages workflow runs this on a COPY of the site; the source files stay unstamped.

    python3 tools/stamp.py <site_dir>
"""
import pathlib, re, sys, time

if len(sys.argv) != 2:
    sys.exit('usage: python3 tools/stamp.py <site_dir>')
root = pathlib.Path(sys.argv[1]).resolve()
ver = time.strftime('%Y%m%d%H%M', time.gmtime())

# from './x.js' / from '../core/x.js'  ->  ...x.js?v=ver   (the vendored lib/ files are left alone)
imp = re.compile(r"""(from\s+['"])(\.{1,2}/[^'"?]+\.js)(\?v=\w+)?(['"])""")
count = 0
for f in sorted((root / 'js').rglob('*.js')):
    s = f.read_text()
    def repl(m):
        global count
        if '/lib/' in m.group(2):
            return m.group(0)
        count += 1
        return f"{m.group(1)}{m.group(2)}?v={ver}{m.group(4)}"
    s2 = imp.sub(repl, s)
    s2 = re.sub(r"export const VERSION = '[^']*';", f"export const VERSION = '{ver}';", s2)
    if s2 != s:
        f.write_text(s2)

html = root / 'index.html'
s = html.read_text()
s = re.sub(r'src="js/main\.js(\?v=\w+)?"', f'src="js/main.js?v={ver}"', s)
s = re.sub(r'href="css/style\.css(\?v=\w+)?"', f'href="css/style.css?v={ver}"', s)
# icons and the manifest too: iPhones cache home screen icons hard, a new URL forces a fresh copy
s = re.sub(r'(href="(?:assets/icons/[^"?]+|manifest\.webmanifest))(\?v=\w+)?"', lambda m: f'{m.group(1)}?v={ver}"', s)
s = re.sub(r'<meta name="dd-build" content="[^"]*">', f'<meta name="dd-build" content="{ver}">', s)
html.write_text(s)
man = root / 'manifest.webmanifest'
if man.exists():
    man.write_text(re.sub(r'("src": "assets/icons/[^"?]+)(\?v=\w+)?"', lambda m: f'{m.group(1)}?v={ver}"', man.read_text()))
# the page asks for this (uncached) on load to spot that a newer build is live
(root / 'version.json').write_text(f'{{"build": "{ver}"}}\n')
print(f'stamped version {ver} ({count} imports)')
