# Builds the bus-stop page from the street-trees page's frame (controls,
# sticky stage, phone layout), with this piece's text, find-your-stop and footer.
import sys, re
s = open(sys.argv[1]).read()
def rep(a, b):
    global s
    assert s.count(a) == 1, (a[:70], s.count(a)); s = s.replace(a, b)
def rs(pat, repl):
    global s
    s2 = re.sub(pat, lambda m: repl, s, flags=re.S)
    assert s2 != s, pat[:40]; s = s2

rep("<title>Encinitas’ street trees: a palm city with room to grow</title>",
    "<title>Somewhere to sit: Montgomery County’s bus stops</title>\n<meta name=\"description\" content=\"Three in four of Montgomery County’s 5,245 bus stops have no bench or shelter, including many of the busiest. Find your stop and see what the county records there.\">")
rep("""    --paper: #f4efe3; --ink: #1f2a2e; --muted: #5f6a6c; --rule: #d9d1bf;
    --palm: #d69614; --broad: #348046; --conifer: #186078; --site: #d84634;""", """    --paper: #f6f2e8; --ink: #1f2a2e; --muted: #5d676b; --rule: #d9d1bf;
    --shelter: #188c7c; --bench: #ce8c18; --none: #d6402c; --site: #d6402c;""")
rep("""      --palm: #f0b840; --broad: #60b268; --conifer: #48a0b2; --site: #ff705a; }""", """      --shelter: #40c4b2; --bench: #f0b648; --none: #ff6852; --site: #ff6852; }""")
rep(""".palm { color: var(--palm); font-weight: 600; } .site { color: var(--site); font-weight: 600; }""", """.none { color: var(--none); font-weight: 600; } .shelter { color: var(--shelter); font-weight: 600; }
  .find input { width: 100%; font: 16px/1.4 var(--sans); padding: 10px 12px; border: 1px solid var(--rule); border-radius: 8px; background: var(--paper); color: var(--ink); margin-top: 6px; }
  .find ul { list-style: none; margin: 6px 0 12px; padding: 0; font: 14px/1.35 var(--sans); max-height: 230px; overflow: auto; }
  .find li button { display: flex; gap: 8px; align-items: baseline; width: 100%; text-align: left; font: inherit; color: var(--ink); background: none; border: 0; border-bottom: 1px solid var(--rule); padding: 7px 2px; cursor: pointer; }
  .find li button:hover, .find li button:focus-visible { background: color-mix(in srgb, var(--ink) 6%, transparent); }
  .dot { flex: none; width: 9px; height: 9px; border-radius: 50%; background: var(--c); }
  .find .sub { color: var(--muted); font-size: 12.5px; margin-left: auto; white-space: nowrap; }
  .stopcard { font: 15px/1.5 var(--sans); border-left: 4px solid var(--c, var(--rule)); padding: 4px 0 4px 12px; margin: 8px 0 12px; }
  .stopcard:empty { display: none; }
  .stopcard b { font-size: 16px; }
  table.bars .note { font-size: 12px; }""")
rs(r'<header>.*?</header>', '''<header>
  <div class="kicker">Montgomery County, Maryland · county bus stop records</div>
  <h1>Somewhere to sit</h1>
  <p class="dek">Montgomery County has just published every bus stop it tracks, with what stands at each one: a shelter, a bench, or just the sign. Most bus stops in the county have nothing to sit on, and that includes many of the busiest.</p>
  <ul class="key">
    <li style="--c: var(--shelter)">Shelter</li>
    <li style="--c: var(--bench)">Bench, no shelter</li>
    <li style="--c: var(--none)">No bench or shelter</li>
  </ul>
</header>''')
rs(r'<div class="steps">.*?\n  </div>\n  <div class="stage">', '''<div class="steps">
    <div class="step" data-state="all"><div class="card">
      <div class="big">Every stop</div>
      <h2><span class="none" data-f="nonePct">…</span> of the county’s <span data-f="stops">…</span> bus stops have nothing to sit on</h2>
      <p>Each mark is one stop, coloured by what the county’s records list there. Ride On and Metrobus share these stops.</p>
      <table class="bars" data-f="kinds"></table>
    </div></div>

    <div class="step" data-state="busy"><div class="card">
      <div class="big">Weighted by buses</div>
      <h2><span class="none" data-f="bareVisits">…</span> of the times a bus pulls in, there’s nowhere to sit</h2>
      <p>Now each stop is raised by how many Ride On buses call there on a weekday. Across the county, a Ride On bus pulls in to a stop <span data-f="visits">…</span> times a day, and <span data-f="bareVisits">…</span> of those are at a stop with no bench or shelter. The tallest columns stand at the transit centres and on the big corridors.</p>
      <p>Of the <span data-f="busy">…</span> stops served by <span data-f="busyThreshold">…</span> or more Ride On buses a weekday, <span class="none" data-f="busyBare">…</span> have no bench and no shelter.</p>
    </div></div>

    <div class="step" data-state="bare"><div class="card">
      <div class="big">The busiest bare stops</div>
      <h2>Up to <span data-f="maxBare">…</span> buses a day, and nothing to sit on</h2>
      <p>Only the stops with no bench or shelter are raised here. The busiest of them, by weekday Ride On buses:</p>
      <table class="bars" data-f="topBare"></table>
      <p>At <span data-f="across">…</span> of the 20 busiest bare stops, the stop across the street has a shelter. Riders going one way wait under a roof; riders going the other way stand in the open.</p>
    </div></div>

    <div class="step" data-state="corridor"><div class="card">
      <div class="big">One road up close</div>
      <h2>Veirs Mill Road: <span data-f="vmBare">…</span> of its <span data-f="vmStops">…</span> stops have nothing</h2>
      <p>Veirs Mill Road links Rockville and Wheaton and is one of the county’s busiest bus corridors, where Ride On buses pull in <span data-f="vmBuses">…</span> times each weekday. <span data-f="vmBareBuses">…</span> of those are at a stop with no bench or shelter.</p>
      <p class="note">Columns here are drawn to a gentler height scale than the county view.</p>
    </div></div>

    <div class="step find" data-state="find"><div class="card">
      <div class="big">Your stop</div>
      <h2>What does your stop have?</h2>
      <label for="q" class="note">Type a street name, or the stop number from the sign</label>
      <input id="q" type="search" placeholder="e.g. Georgia Ave or 20594" autocomplete="off">
      <ul id="hits" aria-live="polite"></ul>
      <div class="stopcard" id="stopcard"></div>
      <p class="note">Hover or tap any column on the map to see that stop.</p>
    </div></div>
  </div>
  <div class="stage">''')
rep('<cadyam-viz id="viz" src="street-trees.viz.html" state="city" aria-label="3D map of Encinitas street trees by type, height and community"></cadyam-viz>',
    '<cadyam-viz id="viz" src="bus-stops.viz.html" state="all" aria-label="3D map of Montgomery County bus stops, coloured by bench and shelter and raised by weekday buses"></cadyam-viz>')
rep("'tap a tree'", "'tap a stop'"); rep("'hover a tree'", "'hover a stop'")
rs(r'<footer>.*?</footer>', '''<footer>
  <h3>How this was made</h3>
  <p>Stops, and the benches and shelters at each, come from Montgomery County DOT’s “Bus Stops” dataset, drawn from the county’s OneStop database, which covers stops maintained by the county and by municipalities. A stop counts as having “nothing to sit on” when its record lists no bench and no shelter. Records can lag what is on the street, so a stop may have gained or lost a bench since it was last updated.</p>
  <p>Buses per stop come from the Ride On weekday schedule (the September 2026 to January 2027 timetable feed): every scheduled weekday trip that stops there, matched to the county’s stops by stop number. Metrobus buses are not counted, so stops served only by Metrobus show no Ride On buses, and stops served by both are busier than shown. “The stop across the street” means another stop within 120 metres. Route lines show each route’s most common pattern.</p>
  <p>This is an independent visualization made with CadYam from Montgomery County’s open data. Montgomery County did not make it.</p>
  <h3>Sources</h3>
  <ul data-f="sources"><li><a href="https://data.montgomerycountymd.gov/d/m7bi-gqx6">dataMontgomery: Bus Stops</a></li></ul>
</footer>''')
rs(r"  viz.addEventListener\('viz:story', function \(e\) \{.*?\n  \}\);\n  viz.addEventListener\('viz:ready'", r"""  var colorOf = { shelter: 'var(--shelter)', bench: 'var(--bench)', none: 'var(--none)' };
  var whatAt = { shelter: 'A shelter', bench: 'A bench, no shelter', none: 'No bench or shelter' };
  viz.addEventListener('viz:story', function (e) {
    var f = e.detail;
    set('stops', fmt(f.stops)); set('nonePct', pct(f.noneShare)); set('visits', fmt(f.visits)); set('bareVisits', pct(f.bareVisitShare));
    set('busy', fmt(f.busy)); set('busyThreshold', f.busyThreshold); set('busyBare', fmt(f.busyBare));
    set('kinds', bars([{ name: 'No bench or shelter', n: f.none, c: 'var(--none)' }, { name: 'Bench, no shelter', n: f.bench, c: 'var(--bench)' }, { name: 'Shelter', n: f.shelter, c: 'var(--shelter)' }]));
    set('maxBare', fmt(f.topBare[0].buses));
    set('topBare', bars(f.topBare.map(function (s) { return { name: s.name + ' <span class="note">' + s.heading.toLowerCase() + (s.shelterAcross ? ' · shelter across the street' : '') + '</span>', n: s.buses, c: 'var(--none)' }; })));
    set('across', fmt(f.acrossOfTop20));
    set('vmStops', fmt(f.corridor.stops)); set('vmBare', fmt(f.corridor.bare)); set('vmBuses', fmt(f.corridor.buses)); set('vmBareBuses', fmt(f.corridor.bareBuses));
  });
  // ---- find your stop -------------------------------------------------------
  var index = [], q = document.getElementById('q'), hits = document.getElementById('hits'), card = document.getElementById('stopcard');
  viz.addEventListener('viz:index', function (e) { index = e.detail.stops; });
  function showCard(s) {
    if (!s) return;
    card.style.setProperty('--c', colorOf[s.amenity]);
    card.innerHTML = '<b>' + s.name + '</b> · ' + s.heading + ' · stop ' + s.code + '<br>' + whatAt[s.amenity] + (s.benches > 1 ? ' (' + s.benches + ' benches)' : '') + '<br>' +
      (s.buses ? fmt(s.buses) + ' Ride On buses a weekday' : 'Served by Metrobus only (not counted here)') + (s.routes ? '<br><span class="note">Ride On routes ' + s.routes + '</span>' : '');
  }
  viz.addEventListener('viz:select', function (e) { if (e.detail) showCard(e.detail); });
  q.addEventListener('input', function () {
    var t = q.value.trim().toLowerCase();
    if (t.length < 2) { hits.innerHTML = ''; return; }
    var words = t.split(/\s+/), out = [];
    for (var i = 0; i < index.length && out.length < 40; i++) {
      var r = index[i], hay = (r[0] + ' ' + r[1]).toLowerCase();
      if (words.every(function (w) { return hay.indexOf(w) >= 0; })) out.push(r);
    }
    out.sort(function (a, b) { return b[4] - a[4]; });
    hits.innerHTML = out.length ? out.map(function (r) {
      return '<li><button type="button" data-code="' + r[0] + '"><span class="dot" style="--c:' + colorOf[r[3]] + '"></span><span>' + r[1] + ' <span class="note">' + r[2].toLowerCase() + '</span></span><span class="sub">' + (r[4] ? fmt(r[4]) + ' buses' : 'Metrobus') + '</span></button></li>';
    }).join('') : '<li class="note">No stop matches that.</li>';
  });
  hits.addEventListener('click', function (e) {
    var b = e.target.closest('button[data-code]'); if (!b) return;
    viz.setParams({ focus: b.dataset.code });
    viz.setAttribute('state', 'find');
  });
  viz.addEventListener('viz:ready'""")
rep("""  var bars = function (rows, value, label, color) {
    var max = Math.max.apply(null, rows.map(value));
    return rows.map(function (r) {
      return '<tr><td style="width:42%">' + r.name + '</td><td><div class="bar" style="--c:' + color + ';width:' + (value(r) / max * 100).toFixed(1) + '%"></div></td><td class="n">' + label(r) + '</td></tr>';
    }).join('');
  };""", """  var bars = function (rows) {
    var max = Math.max.apply(null, rows.map(function (r) { return r.n; }));
    return rows.map(function (r) {
      return '<tr><td style="width:52%">' + r.name + '</td><td><div class="bar" style="--c:' + r.c + ';width:' + (r.n / max * 100).toFixed(1) + '%"></div></td><td class="n">' + fmt(r.n) + '</td></tr>';
    }).join('');
  };""")
rep("fetch('street-trees.viz.json')", "fetch('bus-stops.viz.json')")
open(sys.argv[2], 'w').write(s)
