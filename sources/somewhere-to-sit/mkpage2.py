# Somewhere to sit, second design: a full-screen night map with a bus-stop
# sign for a title and the story in a docked panel, stepped through like stops
# on a route (not the scrolling essay the street-trees page uses).
# Reads the first design's page for the step texts, controls, footer and
# script, and writes export/somewhere-to-sit.html.
import re, sys, os
D = os.path.dirname(os.path.abspath(__file__))
src = open(D + '/export/somewhere-to-sit.v1.html').read()

cards = re.findall(r'<div class="step( find)?" data-state="(\w+)"><div class="card">\s*(.*?)\s*</div></div>\s*(?=<div class="step|</div>\s*<div class="stage">)', src, re.S)
assert len(cards) == 5, len(cards)
ctl = re.search(r'(<div class="ctl" id="ctl">.*?</div>\s*</div>)\s*<p class="help"', src, re.S).group(1)
footer = re.search(r'<footer>.*?</footer>', src, re.S).group(0)
script = re.search(r'<script>(.*?)</script>', src, re.S).group(1)

LABELS = ['Every stop', 'By buses', 'Busiest bare', 'Veirs Mill Rd', 'Your stop']
panels = []
for i, (find, state, body) in enumerate(cards):
    body = re.sub(r'<div class="big">.*?</div>\s*', '', body, count=1, flags=re.S)
    h2body = body.replace('<h2>', '<h2 id="t%d">' % i, 1)
    panels.append(f'<section class="pane{" find" if find else ""}" data-state="{state}" data-i="{i}"{"" if i == 0 else " hidden"} aria-labelledby="t{i}">\n'
                  f'  <div class="stopname">Stop {i + 1} of 5 · {LABELS[i]}</div>\n  {h2body}\n</section>')
tiles = ''.join(f'<button type="button" class="tile" data-go="{i}" aria-label="Stop {i + 1}: {LABELS[i]}" aria-current="{"step" if i == 0 else "false"}"><b>{i + 1}</b></button>' for i in range(5))

# Story steps: tiles and next / back, not scrolling.
nav_js = r'''
  var panes = [].slice.call(document.querySelectorAll('.pane')), tilesEl = [].slice.call(document.querySelectorAll('.tile'));
  var cur = 0, body = document.getElementById('panebody');
  function show(i) {
    cur = Math.max(0, Math.min(panes.length - 1, i));
    panes.forEach(function (p, k) { p.hidden = k !== cur; });
    tilesEl.forEach(function (t, k) { t.setAttribute('aria-current', k === cur ? 'step' : 'false'); t.classList.toggle('past', k < cur); });
    document.getElementById('prev').disabled = cur === 0;
    var nx = document.getElementById('next');
    nx.hidden = cur === panes.length - 1;
    nx.querySelector('span').textContent = cur < panes.length - 1 ? document.querySelectorAll('.tile')[cur + 1].getAttribute('aria-label').replace(/^Stop \d+: /, '') : '';
    viz.setAttribute('state', panes[cur].dataset.state);
    body.scrollTop = 0;
    if (history.replaceState) history.replaceState(null, '', cur ? '#stop-' + (cur + 1) : location.pathname + location.search);
  }
  tilesEl.forEach(function (t) { t.addEventListener('click', function () { show(+t.dataset.go); }); });
  document.getElementById('prev').addEventListener('click', function () { show(cur - 1); });
  document.getElementById('next').addEventListener('click', function () { show(cur + 1); });
  var m0 = /^#stop-(\d)$/.exec(location.hash); show(m0 ? +m0[1] - 1 : 0);
'''
io = re.search(r'\n  var steps = \[\]\.slice.*?steps\.forEach\(function \(s\) \{ io\.observe\(s\); \}\);\n', script, re.S)
assert io; script = script.replace(io.group(0), nav_js)
script = re.sub(r"window\.cadyamDeck = \{.*?\};", "window.cadyamDeck = { count: panes.length, go: function (i) { show(i); } };", script, flags=re.S)
# The search's "show it on the map" also moves the story to the last stop.
script = script.replace("viz.setAttribute('state', 'find');", "show(panes.length - 1);")
script = script.replace("'Choose <b>Pan</b> to move with one finger; scroll the story beside or below the map. <b>Reset</b> returns to this step’s view.'", "'Choose <b>Pan</b> to move with one finger. <b>Reset</b> returns to this stop’s view.'")
script = script.replace("Choose <b>Pan</b> to move with one finger; scroll the story beside or below the map. <b>Reset</b> returns to this step’s view.", "Choose <b>Pan</b> to move with one finger. <b>Reset</b> returns to this stop’s view.")
# Space pans while the pointer is over the map (the panel is not the map).
script = script.replace("mapbox = viz.parentNode", "mapbox = viz")
script = script.replace("fetch('bus-stops.viz.json')", "fetch('bus-stops.viz.json')")

CSS = r'''
  :root {
    --asphalt: #0f1113; --panel: #181b1f; --line: #2b3036; --ink: #f2f4f6; --muted: #98a2ad;
    --sign: #ffd21f; --signink: #111;
    --shelter: #3ea7ff; --bench: #b98cff; --none: #ff4b3e; --site: #ffd21f;
    --display: "DIN Alternate", "DIN Condensed", Bahnschrift, "Barlow Semi Condensed", "Roboto Condensed", "Arial Narrow", sans-serif;
    --text: "Avenir Next", Avenir, "Segoe UI", "Helvetica Neue", system-ui, sans-serif;
    color-scheme: dark;
  }
  * { box-sizing: border-box; }
  html, body { margin: 0; background: var(--asphalt); color: var(--ink); }
  body { font: 16px/1.55 var(--text); }
  .stage { position: relative; height: 100vh; height: 100svh; min-height: 620px; overflow: hidden;
    --viz-inset-right: 452px; --viz-inset-top: 200px; }
  cadyam-viz { position: absolute; inset: 0; display: block; width: 100%; height: 100%;
    --viz-bg: var(--asphalt); --viz-font: var(--display); --viz-ink: var(--ink); --viz-muted: var(--muted); --viz-accent: var(--sign); }
  /* the title, as a bus-stop sign */
  .sign { position: absolute; left: 22px; top: 22px; z-index: 3; max-width: min(560px, calc(100% - 500px)); pointer-events: none; }
  .plate { display: inline-block; background: var(--sign); color: var(--signink); border-radius: 10px; padding: 10px 18px 12px; box-shadow: 0 10px 30px rgba(0,0,0,.45); pointer-events: auto; }
  .plate .k { font: 700 12px/1 var(--display); letter-spacing: .18em; text-transform: uppercase; display: flex; align-items: center; gap: 8px; }
  .mapwrap { position: absolute; inset: 0; }
  .stage::before { content: ""; position: absolute; z-index: 2; left: 0; top: 0; width: 62%; height: 250px; pointer-events: none; background: linear-gradient(180deg, rgba(15,17,19,.92) 0%, rgba(15,17,19,.7) 60%, rgba(15,17,19,0) 100%); }
  h1 { font: 700 clamp(30px, 4.2vw, 52px)/0.95 var(--display); text-transform: uppercase; letter-spacing: .01em; margin: 6px 0 0; }
  .dek { margin: 12px 0 0; font-size: 15px; line-height: 1.5; color: var(--ink); text-shadow: 0 1px 8px rgba(0,0,0,.9); max-width: 470px; }
  .key { display: flex; flex-wrap: wrap; gap: 4px 14px; margin: 10px 0 0; padding: 0; list-style: none; font: 600 12.5px/1.4 var(--text); color: var(--ink); text-shadow: 0 1px 6px rgba(0,0,0,.9); }
  .key li::before { content: ""; display: inline-block; width: 10px; height: 10px; border-radius: 2px; margin-right: 6px; vertical-align: -1px; background: var(--c); }
  /* the story, as stops along a route */
  .panel { position: absolute; z-index: 3; right: 20px; top: 20px; bottom: 20px; width: 412px; display: flex; flex-direction: column;
    background: color-mix(in srgb, var(--panel) 94%, transparent); border: 1px solid var(--line); border-radius: 16px; box-shadow: 0 20px 50px rgba(0,0,0,.5);
    backdrop-filter: blur(8px); -webkit-backdrop-filter: blur(8px); }
  .route { position: relative; display: flex; justify-content: space-between; padding: 18px 22px 14px; border-bottom: 1px solid var(--line); }
  .route::before { content: ""; position: absolute; left: 40px; right: 40px; top: 35px; height: 4px; border-radius: 2px; background: var(--line); }
  .tile { position: relative; width: 36px; height: 36px; border-radius: 50%; border: 3px solid var(--line); background: var(--panel); color: var(--muted); font: 700 16px/1 var(--display); cursor: pointer; padding: 0; }
  .tile.past { border-color: var(--sign); color: var(--ink); }
  .tile[aria-current="step"] { background: var(--sign); border-color: var(--sign); color: var(--signink); transform: scale(1.12); }
  .tile:focus-visible { outline: 2px solid var(--ink); outline-offset: 3px; }
  .panebody { flex: 1; overflow: auto; padding: 18px 24px 8px; }
  .stopname { font: 700 12px/1.3 var(--display); letter-spacing: .16em; text-transform: uppercase; color: var(--sign); margin-bottom: 8px; }
  .pane h2 { font: 700 30px/1.05 var(--display); margin: 0 0 12px; letter-spacing: .005em; }
  .pane p { margin: 0 0 12px; color: #d8dde2; }
  .none { color: var(--none); font-weight: 700; } .shelter { color: var(--shelter); font-weight: 700; }
  .note { font: 13px/1.5 var(--text); color: var(--muted); }
  table.bars { width: 100%; border-collapse: collapse; font: 13.5px/1.3 var(--text); margin: 4px 0 14px; }
  table.bars td { padding: 5px 0; vertical-align: middle; }
  table.bars td.n { width: 52px; text-align: right; font: 700 16px/1 var(--display); font-variant-numeric: tabular-nums; padding-left: 8px; }
  table.bars .note { font-size: 12px; }
  .bar { height: 10px; border-radius: 1px; background: var(--c); min-width: 2px; }
  .find input { width: 100%; font: 16px/1.4 var(--text); padding: 11px 14px; border: 2px solid var(--line); border-radius: 10px; background: var(--asphalt); color: var(--ink); margin-top: 6px; }
  .find input:focus { outline: none; border-color: var(--sign); }
  .find ul { list-style: none; margin: 6px 0 12px; padding: 0; font: 14px/1.35 var(--text); max-height: 240px; overflow: auto; }
  .find li button { display: flex; gap: 8px; align-items: baseline; width: 100%; text-align: left; font: inherit; color: var(--ink); background: none; border: 0; border-bottom: 1px solid var(--line); padding: 8px 2px; cursor: pointer; }
  .find li button:hover, .find li button:focus-visible { background: rgba(255,255,255,.05); }
  .dot { flex: none; width: 9px; height: 9px; border-radius: 2px; background: var(--c); }
  .find .sub { color: var(--muted); font-size: 12.5px; margin-left: auto; white-space: nowrap; }
  .stopcard { font: 14.5px/1.5 var(--text); background: var(--asphalt); border: 1px solid var(--line); border-top: 5px solid var(--c, var(--line)); border-radius: 10px; padding: 10px 14px; margin: 10px 0 12px; }
  .stopcard:empty { display: none; }
  .stopcard b { font: 700 18px/1.2 var(--display); }
  .go { display: flex; gap: 10px; padding: 14px 22px 18px; border-top: 1px solid var(--line); }
  .go button { font: 700 14px/1 var(--display); letter-spacing: .06em; text-transform: uppercase; border-radius: 10px; height: 44px; padding: 0 16px; cursor: pointer; border: 2px solid var(--line); background: none; color: var(--ink); }
  .go button:disabled { opacity: .35; cursor: default; }
  .go #next { flex: 1; background: var(--sign); border-color: var(--sign); color: var(--signink); text-align: left; display: flex; align-items: center; justify-content: space-between; }
  .go #next span { text-transform: none; letter-spacing: 0; font-weight: 600; }
  .go #next::after { content: "→"; font-size: 18px; }
  .go button:focus-visible { outline: 2px solid var(--ink); outline-offset: 2px; }
  /* moving the map */
  .ctl { position: absolute; z-index: 3; left: 22px; bottom: 22px; display: flex; align-items: flex-end; gap: 8px; font: 600 13px/1 var(--text); }
  .ctl .grp { display: flex; background: color-mix(in srgb, var(--panel) 92%, transparent); border: 1px solid var(--line); border-radius: 10px; overflow: hidden; }
  .ctl button { -webkit-user-select: none; user-select: none; -webkit-touch-callout: none; touch-action: manipulation; font: inherit; color: var(--ink); background: none; border: 0; min-width: 36px; height: 36px; padding: 0 11px; cursor: pointer; }
  .ctl button + button { border-left: 1px solid var(--line); }
  .ctl button:hover { background: rgba(255,255,255,.07); }
  .ctl button:focus-visible { outline: 2px solid var(--sign); outline-offset: -2px; }
  .ctl .seg button[aria-pressed="true"] { background: var(--ink); color: var(--asphalt); }
  .ctl .seg.held button[aria-pressed="true"] { background: var(--sign); color: var(--signink); }
  .ctl .pad { display: none; }
  .ctl .pad button { min-width: 32px; padding: 0; }
  .ctl .turn button { font-size: 18px; }
  .ctl #reset[data-moved="true"] { background: var(--sign); color: var(--signink); }
  .help { position: absolute; z-index: 3; left: 22px; bottom: 66px; max-width: calc(100% - 500px); font: 12px/1.5 var(--text); color: var(--muted); margin: 0; text-shadow: 0 1px 6px rgba(0,0,0,.9); }
  .help .ph { white-space: nowrap; } .help .line { display: block; }
  .help kbd { font: 600 11px/1 var(--text); border: 1px solid var(--line); border-bottom-width: 2px; border-radius: 4px; padding: 2px 5px; color: var(--ink); background: var(--panel); }
  .coarse .ctl .pad { display: flex; } .coarse .ctl .turn { display: none; }
  footer { max-width: 760px; margin: 0 auto; padding: 36px 24px 80px; font: 14px/1.65 var(--text); color: var(--muted); }
  footer h3 { font: 700 13px/1.4 var(--display); letter-spacing: .16em; text-transform: uppercase; color: var(--sign); margin: 26px 0 8px; }
  footer a { color: var(--ink); }
  @media (max-width: 900px) {
    .stage { height: auto; min-height: 0; overflow: visible; --viz-inset-right: 0px; --viz-inset-top: 0px; display: flex; flex-direction: column; }
    .sign { position: static; max-width: none; padding: 16px 16px 12px; }
    .plate { padding: 8px 14px 10px; }
    .dek { font-size: 14.5px; text-shadow: none; }
    .key { text-shadow: none; }
    .stage::before { display: none; }
    .mapwrap { position: sticky; top: 0; height: 54vh; z-index: 2; background: var(--asphalt); }
    cadyam-viz { position: absolute; }
    .panel { position: relative; inset: auto; width: auto; margin: 0 10px 20px; border-radius: 14px; backdrop-filter: none; }
    .panebody { overflow: visible; }
    .ctl { left: 8px; right: 8px; top: 8px; bottom: auto; gap: 6px; flex-wrap: wrap; }
    .ctl button { min-width: 32px; height: 34px; padding: 0 9px; }
    .help { left: 8px; right: 8px; bottom: 6px; max-width: none; font-size: 11.5px; }
    .help:not(.open) .more { display: none; }
    .pane h2 { font-size: 26px; }
  }
'''
head = src[:src.find('<style>')]
html = head + '<style>' + CSS + '</style>\n</head>\n<body>\n' + f'''<div class="stage">
  <div class="sign">
    <div class="plate"><div class="k">Bus stop · Montgomery County, MD</div><h1>Somewhere to sit</h1></div>
    <p class="dek">Montgomery County has just published every bus stop it tracks, with what stands at each one. Most have nothing to sit on, including many of the busiest.</p>
    <ul class="key">
      <li style="--c: var(--shelter)">Shelter</li>
      <li style="--c: var(--bench)">Bench, no shelter</li>
      <li style="--c: var(--none)">No bench or shelter</li>
    </ul>
  </div>
  <div class="mapwrap">
    <script src="cadyam-viz.js"></script>
    <cadyam-viz id="viz" src="bus-stops.viz.html" state="all" theme="dark" aria-label="3D map of Montgomery County bus stops, coloured by bench and shelter and raised by weekday buses"></cadyam-viz>
    {ctl}
    <p class="help" id="help" aria-live="polite"></p>
  </div>
  <aside class="panel" aria-label="The story, in five stops">
    <nav class="route" aria-label="Stops">{tiles}</nav>
    <div class="panebody" id="panebody">
{chr(10).join(panels)}
    </div>
    <div class="go"><button type="button" id="prev" aria-label="Previous stop">Back</button><button type="button" id="next">Next stop <span></span></button></div>
  </aside>
</div>

{footer}

<script>{script}</script>
</body>
</html>
'''
open(D + '/export/somewhere-to-sit.html', 'w').write(html)
print('wrote', len(html))
