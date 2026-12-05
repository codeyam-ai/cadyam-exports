// Somewhere to sit: every bus stop in Montgomery County, Maryland, on a 3D
// map of the Ride On network, coloured by what the county's stop records say
// is there (a shelter, a bench, or nothing but the sign) and raised by how
// many Ride On buses stop there on a weekday.
//
// Data: the view's rows are the stops (stop_code, name, heading, lat, lon,
// routes, benches, shelters, amenity = shelter | bench | none,
// rideon_weekday_buses, rideon_routes). ctx.geo('dataset:routes') gives the
// Ride On routes (route, weekday_trips); ctx.geo('dataset:county') the
// county outline.
//
// States (by beat id): all (every stop by what is there), busy (raised by
// weekday buses), bare (only the stops with nothing, raised), corridor (Veirs
// Mill Road up close), find (the reader's stop, from the focus param).
// Events: story {every number the page quotes}, index {the stops, for the
// page's search}, select {the stop under the pointer}, moved, dragmode.

var T = vizkit.three, F = vizkit.format;
var STATES = ['all', 'busy', 'bare', 'corridor', 'find'];
var PLACES = [['Silver Spring', 38.9907, -77.0261], ['Wheaton', 39.0398, -77.0552], ['Bethesda', 38.9847, -77.0947], ['Rockville', 39.084, -77.1528],
  ['Gaithersburg', 39.1434, -77.2014], ['Germantown', 39.1732, -77.2717], ['Olney', 39.1532, -77.0669],
  ['Clarksburg', 39.2387, -77.2794], ['Burtonsville', 39.1112, -76.9325], ['White Oak', 39.0398, -76.993], ['Potomac', 39.0182, -77.2086],
  ['Damascus', 39.2884, -77.2036], ['Aspen Hill', 39.0796, -77.073]];
var BUSY = 100, PER_BUS = 22; // metres of column per weekday bus on the overviews

vizkit.define({
  maxDpr: 1.5,
  params: {
    dragMode: { value: 'rotate', options: ['rotate', 'pan'], label: 'What a one-finger or mouse drag does: turn the map, or move across it' },
    hold: { value: false, label: 'True while the page holds the swap key (Space): a drag does the other thing' },
    nudge: { value: '', label: 'A button press from the page, as "<move>:<n>" (n changes each press): left, right, up, down, in, out, turnLeft, turnRight, reset' },
    focus: { value: '', label: 'The stop to fly to in the find step: a stop_code (empty: the busiest stop with nothing)' },
  },
  events: {
    dragmode: 'when what a drag does changes: {mode: "rotate" | "pan"}',
    moved: 'whether the reader has moved the camera away from the step’s own view: {moved}',
    story: 'the page’s numbers: stops; none, bench and shelter counts; weekday Ride On stop visits and the share at stops with nothing; busy stops (100+ buses) and how many have nothing; topBare [{code, name, heading, buses, routes, shelterAcross}]; acrossOfTop20; corridor {name, stops, bare, buses, bareBuses}',
    index: 'every stop for the page’s search: {stops: [[code, name, heading, amenity, buses]]}, once',
    select: 'the stop under the pointer or the one found: {code, name, heading, amenity, benches, shelters, buses, routes}, or null',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('bus-stops needs WebGL2');
    this.lat0 = 39.1; this.lon0 = -77.15;
    this.kx = 111320 * Math.cos(this.lat0 * Math.PI / 180); this.ky = 110574;
    this.read();
    this.basemap();
    this.facts();
    this.build();
    this.cam = T.orbit(ctx, this.poses.all, { interactive: false, fov: 34, minPitch: 0.12, maxPitch: 1.45, minDistance: 60, maxDistance: 160000, near: 5, far: 500000 });
    var self = this;
    ['all', 'busy', 'bare', 'corridor'].forEach(function (id) { self.cam.forState(id, self.poses[id], { ms: 2400 }); });
    this.state = -1;
    this.anim = { v: 0, s: 1, from: null, at: 0 };
    ctx.onHover(function (x, y) { return self.hover(x, y); });
    this.controls(ctx);
  },

  // ---- moving the camera (as in the street-trees map) -----------------------
  dragMode: function () {
    var P = this.ctx.params || {}, base = P.dragMode === 'pan' ? 'pan' : 'rotate';
    return (!!P.hold !== !!this.localHold) ? (base === 'pan' ? 'rotate' : 'pan') : base;
  },
  cursor: function () {
    var m = this.dragMode(), cv = this.ctx.canvas;
    if (m === this.lastMode) return;
    this.lastMode = m;
    cv.style.cursor = m === 'pan' ? 'move' : 'grab';
    cv.style.touchAction = m === 'pan' ? 'none' : 'pan-y';
    this.ctx.emit('dragmode', { mode: m });
  },
  setMoved: function (on) { if (this.userMoved !== on) { this.userMoved = on; this.ctx.emit('moved', { moved: on }); } },
  turnP: function (p, dx, dy) { p.yaw -= dx * 0.006; p.pitch = Math.max(0.12, Math.min(1.45, p.pitch + dy * 0.006)); },
  panP: function (p, dx, dy) {
    var h = this.ctx.canvas.clientHeight || 600, w = 2 * p.distance * Math.tan(17 * Math.PI / 180) / h;
    var s = Math.max(0.3, Math.sin(p.pitch)), cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), E = this.extent;
    p.target[0] += -cy * dx * w - sy * dy * w / s;
    p.target[2] += sy * dx * w - cy * dy * w / s;
    p.target[0] = Math.max(E.x0 - 5000, Math.min(E.x1 + 5000, p.target[0]));
    p.target[2] = Math.max(E.z0 - 5000, Math.min(E.z1 + 5000, p.target[2]));
  },
  zoomP: function (p, f) { p.distance = Math.max(60, Math.min(160000, p.distance * f)); },
  live: function (fn) { this.cam.jumpTo(this.cam.pose); fn(this.cam.pose); this.setMoved(true); },
  step: function (fn) {
    var c = this.cam.pose, p = { yaw: c.yaw, pitch: c.pitch, distance: c.distance, target: c.target.slice() };
    fn(p); this.cam.flyTo(p, 320, { ease: 'smooth' }); this.setMoved(true);
  },
  hold: function (what, on) {
    if (what === 'reset') return;
    var self = this, now = performance.now();
    this.heldAt = this.heldAt || {};
    if (on) { if (!this.held[what]) this.heldAt[what] = now; this.held[what] = true; return; }
    var left = 140 - (now - (this.heldAt[what] || 0));
    if (left > 0) setTimeout(function () { delete self.held[what]; }, left); else delete this.held[what];
  },
  drive: function (dt) {
    var H = this.held, v = this.vel, k = Math.min(1, dt * 9);
    var want = [((H.left ? 1 : 0) - (H.right ? 1 : 0)) * 650, ((H.up ? 1 : 0) - (H.down ? 1 : 0)) * 650,
      ((H.out ? 1 : 0) - (H.in ? 1 : 0)) * 1.2, ((H.turnRight ? 1 : 0) - (H.turnLeft ? 1 : 0)) * 160];
    var any = false;
    for (var i = 0; i < 4; i++) {
      v[i] += (want[i] - v[i]) * k;
      if (Math.abs(v[i]) < (i === 2 ? 1e-3 : 0.5) && !want[i]) v[i] = 0;
      if (v[i]) any = true;
    }
    if (!any) return;
    var self = this;
    this.live(function (p) { self.panP(p, v[0] * dt, v[1] * dt); self.zoomP(p, Math.exp(v[2] * dt)); self.turnP(p, v[3] * dt, 0); });
  },
  nudge: function (what) {
    var self = this, k = 90;
    if (what === 'reset') { this.cam.flyTo(this.poseFor(this.mode || 'all'), 1200); this.setMoved(false); return; }
    this.step(function (p) {
      if (what === 'left') self.panP(p, k, 0); else if (what === 'right') self.panP(p, -k, 0);
      else if (what === 'up') self.panP(p, 0, k); else if (what === 'down') self.panP(p, 0, -k);
      else if (what === 'in') self.zoomP(p, 0.7); else if (what === 'out') self.zoomP(p, 1.43);
      else if (what === 'turnLeft') self.turnP(p, -60, 0); else if (what === 'turnRight') self.turnP(p, 60, 0);
    });
  },
  controls: function (ctx) {
    var self = this, cv = ctx.canvas, pts = {}, drag = null, pinch = null;
    this.localHold = false; this.userMoved = false; this.held = {}; this.vel = [0, 0, 0, 0];
    cv.tabIndex = 0; cv.style.outline = 'none';
    this.cursor();
    var mid = function () { var ids = Object.keys(pts), a = pts[ids[0]], b = pts[ids[1]]; return { x: (a[0] + b[0]) / 2, y: (a[1] + b[1]) / 2, d: Math.hypot(a[0] - b[0], a[1] - b[1]) }; };
    cv.addEventListener('contextmenu', function (e) { e.preventDefault(); });
    cv.addEventListener('pointerdown', function (e) {
      pts[e.pointerId] = [e.clientX, e.clientY];
      if (Object.keys(pts).length === 2) { var m = mid(); pinch = { x: m.x, y: m.y, d: m.d }; drag = null; }
      else drag = { x: e.clientX, y: e.clientY, pan: e.button === 2 || e.shiftKey, moved: 0, touch: e.pointerType === 'touch' };
      try { cv.setPointerCapture(e.pointerId); } catch (err) { /* not captured */ }
      if (self.dragMode() === 'rotate' && !(drag && drag.pan)) cv.style.cursor = 'grabbing';
    });
    cv.addEventListener('pointermove', function (e) {
      if (!pts[e.pointerId]) return;
      pts[e.pointerId] = [e.clientX, e.clientY];
      if (pinch && Object.keys(pts).length === 2) {
        var m = mid(), f = pinch.d / Math.max(1, m.d), dx = m.x - pinch.x, dy = m.y - pinch.y;
        self.live(function (p) { self.zoomP(p, f); self.panP(p, dx, dy); });
        pinch = { x: m.x, y: m.y, d: m.d };
        return;
      }
      if (!drag) return;
      var ddx = e.clientX - drag.x, ddy = e.clientY - drag.y;
      drag.x = e.clientX; drag.y = e.clientY; drag.moved += Math.abs(ddx) + Math.abs(ddy);
      var pan = self.dragMode() === 'pan';
      if (drag.pan || e.shiftKey) pan = !pan;
      self.live(function (p) { if (pan) self.panP(p, ddx, ddy); else self.turnP(p, ddx, ddy); });
    });
    var up = function (e) {
      var d = drag;
      delete pts[e.pointerId];
      if (Object.keys(pts).length < 2) pinch = null;
      if (!Object.keys(pts).length) drag = null;
      cv.style.cursor = self.dragMode() === 'pan' ? 'move' : 'grab';
      if (d && d.touch && d.moved < 6 && e.type === 'pointerup') {
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top;
        setTimeout(function () { var h = self.hover(x, y); if (h) ctx.tooltip.show(h, x, y); }, 0);
      }
    };
    cv.addEventListener('pointerup', up);
    cv.addEventListener('pointercancel', up);
    cv.addEventListener('wheel', function (e) {
      if (!(e.ctrlKey || e.metaKey)) return;
      e.preventDefault();
      self.live(function (p) { self.zoomP(p, Math.exp(e.deltaY * 0.01)); });
    }, { passive: false });
    var KEYS = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', _: 'out', q: 'turnLeft', Q: 'turnLeft', e: 'turnRight', E: 'turnRight' };
    window.addEventListener('keydown', function (e) {
      var k = e.key;
      if (e.code === 'Space') { e.preventDefault(); if (!self.localHold) { self.localHold = true; self.cursor(); } return; }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (k === '0' || k === 'Home') { e.preventDefault(); if (!e.repeat) self.nudge('reset'); return; }
      if (!KEYS[k]) return;
      e.preventDefault(); self.hold(KEYS[k], true);
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space') { self.localHold = false; self.cursor(); }
      if (KEYS[e.key]) self.hold(KEYS[e.key], false);
    });
    window.addEventListener('blur', function () { self.localHold = false; self.held = {}; self.cursor(); });
  },
  xz: function (la, lo) { return [(lo - this.lon0) * this.kx, -(la - this.lat0) * this.ky]; },

  // ---- data -----------------------------------------------------------------
  read: function () {
    var d = this.ctx.data, n = d.rows, stops = [];
    for (var i = 0; i < n; i++) {
      var la = d.value('lat', i), lo = d.value('lon', i);
      if (la == null || lo == null) continue;
      var p = this.xz(la, lo);
      stops.push({ i: i, x: p[0], z: p[1], code: String(d.value('stop_code', i)), name: d.value('name', i) || '', heading: d.value('heading', i) || '',
        amenity: d.value('amenity', i) || 'none', benches: +d.value('benches', i) || 0, shelters: +d.value('shelters', i) || 0,
        buses: +d.value('rideon_weekday_buses', i) || 0, routes: d.value('rideon_routes', i) || '', allRoutes: d.value('routes', i) || '' });
    }
    this.stops = stops;
    this.byCode = {};
    var self = this;
    stops.forEach(function (s) { if (!self.byCode[s.code]) self.byCode[s.code] = s; });
  },

  near: function (s, r) {
    return this.stops.filter(function (o) { return o !== s && Math.abs(o.x - s.x) < r && Math.abs(o.z - s.z) < r && Math.hypot(o.x - s.x, o.z - s.z) < r; });
  },

  facts: function () {
    var self = this, S = this.stops, cnt = { none: 0, bench: 0, shelter: 0 }, visits = 0, bareVisits = 0, busy = 0, busyBare = 0;
    S.forEach(function (s) {
      cnt[s.amenity]++; visits += s.buses;
      if (s.amenity === 'none') bareVisits += s.buses;
      if (s.buses >= BUSY) { busy++; if (s.amenity === 'none') busyBare++; }
    });
    var bare = S.filter(function (s) { return s.amenity === 'none' && s.buses > 0; }).sort(function (a, b) { return b.buses - a.buses; });
    var top20 = bare.slice(0, 20), across = 0;
    top20.forEach(function (s) {
      s.across = self.near(s, 120).some(function (o) { return o.amenity === 'shelter'; });
      if (s.across) across++;
    });
    var seen = {}, topBare = [];
    bare.forEach(function (s) {
      if (topBare.length >= 6) return;
      var key = s.name.split(' & ').sort().join(' & ');
      if (seen[key]) return;
      seen[key] = 1;
      if (s.across == null) s.across = self.near(s, 120).some(function (o) { return o.amenity === 'shelter'; });
      topBare.push(s);
    });
    this.topBare = topBare;
    // Veirs Mill Road, Rockville to Wheaton: the corridor up close.
    var vm = S.filter(function (s) { return /^Veirs Mill Rd/.test(s.name); }), vmBare = vm.filter(function (s) { return s.amenity === 'none'; });
    var sum = function (a) { return a.reduce(function (t, s) { return t + s.buses; }, 0); };
    var cx = 0, cz = 0;
    vm.forEach(function (s) { cx += s.x; cz += s.z; });
    this.corridor = { stops: vm, x: cx / vm.length, z: cz / vm.length };
    this.storyFacts = {
      stops: S.length, none: cnt.none, bench: cnt.bench, shelter: cnt.shelter, noneShare: cnt.none / S.length,
      visits: visits, bareVisitShare: bareVisits / visits, busyThreshold: BUSY, busy: busy, busyBare: busyBare,
      rideOnStops: S.filter(function (s) { return s.buses > 0; }).length,
      topBare: topBare.map(function (s) { return { code: s.code, name: s.name, heading: s.heading, buses: s.buses, routes: s.routes, shelterAcross: s.across }; }),
      acrossOfTop20: across,
      corridor: { name: 'Veirs Mill Road', stops: vm.length, bare: vmBare.length, buses: sum(vm), bareBuses: sum(vmBare) },
      maxBuses: S.reduce(function (m, s) { return Math.max(m, s.buses); }, 0), perBusMetres: PER_BUS,
    };
  },

  // ---- the map --------------------------------------------------------------
  basemap: function () {
    var self = this, ctx = this.ctx, edges = [];
    var cf = ctx.geo('dataset:county');
    (cf && cf.features || []).forEach(function (f) {
      var polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
      polys.forEach(function (poly) { poly.forEach(function (ring) { var s = []; ring.forEach(function (q) { var p = self.xz(q[1], q[0]); s.push(p[0], 2, p[1]); }); edges.push(s); }); });
    });
    this.edges = T.lines(ctx).setStrips(edges);
    // The county as a ground: its outline cut into triangles (ear clipping).
    var tris = [];
    (cf && cf.features || []).forEach(function (f) {
      var polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
      polys.forEach(function (poly) {
        var pts = poly[0].map(function (q) { return self.xz(q[1], q[0]); });
        if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
        var area = 0; for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; }
        if (area < 0) pts.reverse();
        var idx = pts.map(function (_, i) { return i; }), guard = 0;
        var crossZ = function (a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
        while (idx.length > 3 && guard++ < 20000) {
          var cut = false;
          for (var k = 0; k < idx.length; k++) {
            var A = pts[idx[(k + idx.length - 1) % idx.length]], B = pts[idx[k]], Cc = pts[idx[(k + 1) % idx.length]];
            if (crossZ(A, B, Cc) <= 0) continue;
            var inside = false;
            for (var m = 0; m < idx.length && !inside; m++) {
              var P = pts[idx[m]]; if (P === A || P === B || P === Cc) continue;
              inside = crossZ(A, B, P) > 0 && crossZ(B, Cc, P) > 0 && crossZ(Cc, A, P) > 0;
            }
            if (inside) continue;
            tris.push([A, B, Cc]); idx.splice(k, 1); cut = true; break;
          }
          if (!cut) break;
        }
        if (idx.length === 3) tris.push([pts[idx[0]], pts[idx[1]], pts[idx[2]]]);
      });
    });
    var gv = [];
    tris.forEach(function (t) { [t[0], t[2], t[1]].forEach(function (q) { gv.push(q[0], 0, q[1], 0, 1, 0); }); });
    this.ground = gv.length ? T.mesh.single(ctx, gv) : null;
    var rf = ctx.geo('dataset:routes'), busy = [], quiet = [];
    (rf && rf.features || []).forEach(function (f) {
      var g = f.geometry; if (!g) return;
      var parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates], trips = (f.properties && +f.properties.weekday_trips) || 0;
      parts.forEach(function (line) {
        var s = []; line.forEach(function (q) { var p = self.xz(q[1], q[0]); s.push(p[0], 1, p[1]); });
        (trips >= 60 ? busy : quiet).push(s);
      });
    });
    this.busyLines = T.lines(ctx).setStrips(busy);
    this.quietLines = T.lines(ctx).setStrips(quiet);
    var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    this.stops.forEach(function (t) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); });
    this.extent = { x0: x0, x1: x1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    this.places = PLACES.map(function (p) { var q = self.xz(p[1], p[2]); return { name: p[0], x: q[0], z: q[1] }; });
  },

  build: function () {
    var ctx = this.ctx, n = this.stops.length;
    this.A = { off: new Float32Array(n * 3), sc: new Float32Array(n * 3), col: new Uint8Array(n * 4), capOff: new Float32Array(n * 3), capSc: new Float32Array(n * 3), capCol: new Uint8Array(n * 4) };
    var A = this.A;
    this.col = T.mesh.instanced(ctx, T.geometry.frustum(0, 1, 1, 1, { seg: 8 }), { offset: A.off, scale: A.sc, color: A.col });
    // A flat roof on stops with a shelter, so the three kinds read apart up close.
    this.cap = T.mesh.instanced(ctx, T.geometry.frustum(0, 1, 1.9, 1.9, { seg: 4, cap: true }), { offset: A.capOff, scale: A.capSc, color: A.capCol });
    this.lit = new Float32Array(n).fill(1); this.litTo = new Float32Array(n).fill(1);
    this.hgt = new Float32Array(n); this.hgtTo = new Float32Array(n);
    var e = this.extent, c = this.corridor, mx = 0, mz = 0;
    this.stops.forEach(function (s) { mx += s.x; mz += s.z; }); mx /= this.stops.length; mz /= this.stops.length;
    this.poses = {
      all: { target: [mx, 0, mz], distance: 46000, yaw: -0.3, pitch: 1.05 },
      busy: { target: [mx, 0, mz + 2000], distance: 44000, yaw: -0.4, pitch: 0.6 },
      bare: { target: [mx, 0, mz + 2000], distance: 44000, yaw: -0.25, pitch: 0.6 },
      corridor: { target: [c.x, 0, c.z], distance: 9000, yaw: 0.55, pitch: 0.5 },
    };
  },
  focusStop: function () {
    var P = this.ctx.params || {}, s = P.focus && this.byCode[String(P.focus)];
    return s || this.topBare[0];
  },
  poseFor: function (mode) {
    if (mode !== 'find') return this.poses[mode];
    var s = this.focusStop();
    return { target: [s.x, 30, s.z], distance: 1100, yaw: -0.5, pitch: 0.5 };
  },
  palette: function () {
    var th = this.ctx.theme, dark = !!th.dark;
    return {
      dark: dark,
      shelter: dark ? [62, 167, 255] : [20, 110, 210],
      bench: dark ? [185, 140, 255] : [128, 80, 210],
      none: dark ? [255, 75, 62] : [214, 52, 40],
      grey: dark ? [78, 86, 96] : [190, 186, 176], ground: dark ? '#1c2025' : '#e4e7eb',
      route: dark ? '#6b7682' : '#8a96a3', routeQuiet: dark ? '#353b43' : '#c9d0d8', edge: th.ink || (dark ? '#e7ecf2' : '#20262c'),
    };
  },

  // What each stop's column should be in this mode: its height (m) and how lit.
  targets: function (mode) {
    var S = this.stops, f = this.focusStop();
    for (var i = 0; i < S.length; i++) {
      var s = S[i], h, L = 1;
      if (mode === 'all') h = 260;
      else if (mode === 'busy') h = 60 + s.buses * PER_BUS;
      else if (mode === 'bare') { L = s.amenity === 'none' ? 1 : 0; h = s.amenity === 'none' ? 60 + s.buses * PER_BUS : 60; }
      else if (mode === 'corridor') { h = 30 + s.buses * 3; L = /^Veirs Mill Rd/.test(s.name) ? 1 : 0.15; }
      else { h = 6 + s.buses * 0.4; L = s === f ? 1 : 0.55; }
      this.hgtTo[i] = h; this.litTo[i] = L;
    }
    return { s: mode === 'find' ? 2.5 : mode === 'corridor' ? 8 : mode === 'all' ? 32 : 36 };
  },

  layout: function (C) {
    var A = this.A, S = this.stops, s = this.anim.s, f = this.mode === 'find' ? this.focusStop() : null;
    for (var i = 0; i < S.length; i++) {
      var t = S[i], k = this.lit[i], h = this.hgt[i], o = i * 3, q = i * 4, c = C[t.amenity] || C.none, un = 1 - k;
      var r = (t === f ? 2.2 : 1.6) * s;
      A.off[o] = t.x; A.off[o + 1] = 0; A.off[o + 2] = t.z;
      A.sc[o] = r; A.sc[o + 1] = h; A.sc[o + 2] = r;
      A.col[q] = c[0] + (C.grey[0] - c[0]) * un; A.col[q + 1] = c[1] + (C.grey[1] - c[1]) * un; A.col[q + 2] = c[2] + (C.grey[2] - c[2]) * un; A.col[q + 3] = 255;
      var roof = t.amenity === 'shelter' ? 1 : 0;
      A.capOff[o] = t.x; A.capOff[o + 1] = h; A.capOff[o + 2] = t.z;
      A.capSc[o] = roof * r; A.capSc[o + 1] = roof * Math.max(0.6, r * 0.25); A.capSc[o + 2] = roof * r;
      A.capCol[q] = A.col[q]; A.capCol[q + 1] = A.col[q + 1]; A.capCol[q + 2] = A.col[q + 2]; A.capCol[q + 3] = 255;
    }
    this.col.set('offset', A.off); this.col.set('scale', A.sc); this.col.set('color', A.col);
    this.cap.set('offset', A.capOff); this.cap.set('scale', A.capSc); this.cap.set('color', A.capCol);
  },

  frame: function (t) {
    var ctx = this.ctx, C = this.palette(), si = ctx.stateOf(STATES), P = ctx.params || {};
    if (P.nudge && P.nudge !== this.lastNudge) {
      var firstNudge = this.lastNudge == null, cmd = String(P.nudge).split(':')[0];
      this.lastNudge = P.nudge;
      if (!firstNudge) { if (/\+$/.test(cmd)) this.hold(cmd.slice(0, -1), true); else if (/-$/.test(cmd)) this.hold(cmd.slice(0, -1), false); else this.nudge(cmd); }
    }
    if (this.lastNudge == null) this.lastNudge = P.nudge || '';
    var dtS = this.lastT == null ? 0 : Math.min(0.05, Math.max(0, (t - this.lastT) / 1000));
    this.lastT = t;
    this.drive(dtS);
    this.cursor();
    var focusKey = String(P.focus || '');
    var changed = si !== this.state || (STATES[si] === 'find' && focusKey !== this.focusKey);
    this.focusKey = focusKey;
    if (changed) {
      var first = this.state < 0;
      this.setMoved(false);
      this.state = si; this.mode = STATES[si];
      var tg = this.targets(this.mode);
      this.anim.from = { s: this.anim.s, lit: this.lit.slice(), hgt: this.hgt.slice() };
      this.anim.to = tg; this.anim.at = t; this.dirty = true;
      if (first) { this.anim.s = tg.s; this.lit.set(this.litTo); this.hgt.set(this.hgtTo); this.anim.from = null; }
      if (this.mode === 'find') {
        this.cam.flyTo(this.poseFor('find'), first ? 0 : 2600);
        var fs = this.focusStop();
        ctx.emit('select', this.card(fs));
      }
      if (!this.storySent) {
        this.storySent = true;
        ctx.emit('story', this.storyFacts);
        ctx.emit('index', { stops: this.stops.map(function (s) { return [s.code, s.name, s.heading, s.amenity, s.buses]; }) });
      }
    }
    if (this.anim.from) {
      var e = ctx.held ? 1 : Math.min(1, (t - this.anim.at) / 2000), k = e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2, F0 = this.anim.from;
      this.anim.s = F0.s + (this.anim.to.s - F0.s) * k;
      for (var i = 0; i < this.lit.length; i++) { this.lit[i] = F0.lit[i] + (this.litTo[i] - F0.lit[i]) * k; this.hgt[i] = F0.hgt[i] + (this.hgtTo[i] - F0.hgt[i]) * k; }
      if (e >= 1) this.anim.from = null;
      this.dirty = true;
    }
    if (this.dirty || this.lastDark !== C.dark) { this.layout(C); this.dirty = false; this.lastDark = C.dark; }
    var cam = this.cam.step(), M = cam.matrices();
    ctx.clear([0, 0, 0, 0]);
    if (this.ground) this.ground.draw(M, { color: C.ground, light: [0, 1, 0] });
    this.quietLines.draw(M, C.routeQuiet, 1);
    this.busyLines.draw(M, C.route, 1);
    this.edges.draw(M, C.edge, 0.4);
    var light = [-0.5, 0.85, 0.35];
    this.col.draw(M, { light: light });
    this.cap.draw(M, { light: light });
    this.labels(M, C);
  },

  labels: function (M, C) {
    var ctx = this.ctx, mode = this.mode, items = [], esc = F.escape, self = this;
    var fmt = function (n) { return Number(n).toLocaleString('en-US'); };
    var stopLabel = function (s, sub, lead) {
      var h = self.hgt[self.stops.indexOf(s)] || 0;
      items.push({ p: [s.x, h + 40, s.z], html: '<b>' + esc(s.name) + '</b><br><span style="font-weight:500">' + sub + '</span>', color: C.edge, size: 12, lead: lead !== false });
    };
    if (mode === 'all' || mode === 'busy') {
      var few = { 'Silver Spring': 1, Rockville: 1, Germantown: 1, Olney: 1 }, small = (ctx.width || 1000) < 640;
      this.places.forEach(function (p) { if (!small || few[p.name]) items.push({ p: [p.x, 600, p.z], text: p.name, color: C.edge, size: 12, weight: 600 }); });
    } else if (mode === 'bare') {
      var shownB = [];
      this.topBare.forEach(function (s) {
        if (shownB.length >= 3 || shownB.some(function (o) { return Math.hypot(o.x - s.x, o.z - s.z) < 3500; })) return;
        shownB.push(s); stopLabel(s, fmt(s.buses) + ' buses a weekday · nothing to sit on');
      });
    } else if (mode === 'corridor') {
      var shown = [];
      this.corridor.stops.slice().sort(function (a, b) { return b.buses - a.buses; }).forEach(function (s) {
        if (shown.length >= 3 || shown.some(function (o) { return Math.hypot(o.x - s.x, o.z - s.z) < 1200; })) return;
        shown.push(s);
        stopLabel(s, fmt(s.buses) + ' buses · ' + (s.amenity === 'shelter' ? 'shelter' : s.amenity === 'bench' ? 'bench only' : 'nothing'), false);
      });
    } else if (mode === 'find') {
      var f = this.focusStop();
      stopLabel(f, esc(f.heading) + ' · ' + fmt(f.buses) + ' Ride On buses a weekday');
    }
    ctx.labels3d(items, M);
  },

  card: function (s) {
    return s && { code: s.code, name: s.name, heading: s.heading, amenity: s.amenity, benches: s.benches, shelters: s.shelters, buses: s.buses, routes: s.routes || s.allRoutes };
  },
  hover: function (x, y) {
    if (x == null) { if (this.sel) { this.sel = null; this.ctx.emit('select', null); } return null; }
    var M = this.cam.matrices(), best = null, bd = 10;
    for (var i = 0; i < this.stops.length; i++) {
      if (this.lit[i] < 0.5) continue;
      var s = this.stops[i], p = this.cam.project([s.x, this.hgt[i] * 0.6, s.z], M);
      if (!p) continue;
      var d = Math.hypot(p[0] - x, p[1] - y);
      if (d < bd) { bd = d; best = s; }
    }
    if (!best) { if (this.sel) { this.sel = null; this.ctx.emit('select', null); } return null; }
    if (this.sel !== best) { this.sel = best; this.ctx.emit('select', this.card(best)); }
    var esc = F.escape, what = best.amenity === 'shelter' ? 'a shelter' + (best.benches ? ' and a bench' : '') : best.amenity === 'bench' ? 'a bench, no shelter' : 'no bench or shelter';
    return '<b>' + esc(best.name) + '</b> · ' + esc(best.heading) + '<br>' + (best.buses ? best.buses.toLocaleString('en-US') + ' Ride On buses a weekday' : 'Metrobus only (not counted here)') +
      '<br>' + what + (best.routes ? '<br>Routes ' + esc(best.routes) : '');
  },
});
