# Replace the module source inside an exported <name>.viz.html with a .js file.
# Usage: python3 scripts/patch-viz-module.py <page.viz.html> <module.js> "<first comment line of the module as now in the page>"
import json, sys
page, js, prefix = sys.argv[1], sys.argv[2], sys.argv[3]
s = open(page).read(); new = open(js).read()
marker = '"js":"' + prefix
i = s.index(marker); j = i + 5; k = j + 1
while True:
    if s[k] == '\\': k += 2; continue
    if s[k] == '"': break
    k += 1
s = s[:j] + json.dumps(new).replace('</', '<\\/') + s[k+1:]
open(page, 'w').write(s); print('patched', len(new))
