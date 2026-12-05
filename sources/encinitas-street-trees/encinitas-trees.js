// Encinitas' street trees: every city-maintained street tree standing on a
// 3D map of the city at its recorded height band, as a palm, conifer or
// other tree; the empty planting sites and stumps beside them.
//
// Data: the view's rows are the city's tree inventory (lat, lon, kind =
// tree | vacant | stump | proposed, name, botanical, form = palm | conifer |
// evergreen | deciduous | other, height_band, height_ft (the band's middle),
// value, address, community). ctx.geo('dataset:communities') gives the five
// communities; ctx.geo('dataset:streets') the street centrelines.
//
// States (by beat id): city (every tree by form, heights stretched so they
// read from above), palms (the palms raised, every other tree lowered and
// greyed), skyline (true scale, at street level, where the most 60+ ft palms
// stand), gaps (empty sites and stumps raised as pins, trees lowered).
// Events: story {every number the page quotes}, select {the tree under the
// pointer}.

var T = vizkit.three, F = vizkit.format;
var STATES = ['city', 'palms', 'skyline', 'gaps'];
var FT = 0.3048;

vizkit.define({
  maxDpr: 1.5,
  params: {
    dragMode: { value: 'rotate', options: ['rotate', 'pan'], label: 'What a one-finger or mouse drag does: turn the map, or move across it' },
    hold: { value: false, label: 'True while the page holds the swap key (Space): a drag does the other thing' },
    nudge: { value: '', label: 'A button press from the page, as "<move>:<n>" (n changes each press): left, right, up, down, in, out, turnLeft, turnRight, reset' },
  },
  events: {
    dragmode: 'when what a drag does changes (the dragMode param, Space or Shift held): {mode: "rotate" | "pan"}',
    moved: 'whether the reader has moved the camera away from the step’s own view: {moved: true | false}',
    story: 'the page’s numbers: trees, palms and their share, species, the four commonest species, the 60+ ft trees and how many are palms, empty sites and stumps, proposed plantings and how many are palms, the street-level spot, each community’s trees, palm share and empty sites per 100 trees, and the overview’s height stretch',
    select: 'the tree under the pointer: {name, botanical, height_band, address, community}, or null',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('encinitas-trees needs WebGL2');
    this.lat0 = 33.049; this.lon0 = -117.256;
    this.kx = 111320 * Math.cos(this.lat0 * Math.PI / 180); this.ky = 110574;
    this.read();
    this.basemap();
    this.facts();
    this.build();
    this.cam = T.orbit(ctx, this.poses.city, { interactive: false, fov: 34, minPitch: 0.12, maxPitch: 1.45, minDistance: 40, maxDistance: 40000, near: 2, far: 120000 });
    var self = this;
    STATES.forEach(function (id) { self.cam.forState(id, self.poses[id], { ms: id === 'skyline' ? 3200 : 2400 }); });
    this.state = -1;
    this.anim = { v: 1, s: 1, from: null, at: 0 };
    ctx.onHover(function (x, y) { return self.hover(x, y); });
    this.controls(ctx);
  },

  // ---- moving the camera: turn, pan, zoom ------------------------------------
  // Mouse: drag turns; right-drag, Shift-drag or Space-drag pans (or the
  // page's Pan toggle); Ctrl/⌘-scroll or a trackpad pinch zooms. Touch: one
  // finger turns (or pans, in Pan mode), two fingers pinch and move, a tap
  // shows a tree. Keys, once the map is clicked: arrows pan, + and − zoom,
  // Q and E turn, 0 resets.
  dragMode: function () {
    var P = this.ctx.params || {}, base = P.dragMode === 'pan' ? 'pan' : 'rotate';
    var swap = !!P.hold !== !!this.localHold;
    return swap ? (base === 'pan' ? 'rotate' : 'pan') : base;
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
    p.target[0] = Math.max(E.x0 - 3000, Math.min(E.x1 + 3000, p.target[0]));
    p.target[2] = Math.max(E.z0 - 3000, Math.min(E.z1 + 3000, p.target[2]));
  },
  zoomP: function (p, f) { p.distance = Math.max(40, Math.min(40000, p.distance * f)); },
  // Move now (a drag): stop any flight and change the live pose.
  live: function (fn) { this.cam.jumpTo(this.cam.pose); fn(this.cam.pose); this.setMoved(true); },
  // Move smoothly (a key or a button): fly a short way to the changed pose.
  step: function (fn) {
    var c = this.cam.pose, p = { yaw: c.yaw, pitch: c.pitch, distance: c.distance, target: c.target.slice() };
    fn(p); this.cam.flyTo(p, 320, { ease: 'smooth' }); this.setMoved(true);
  },
  // Held moves (an arrow key, or a page button pressed and held) drive a
  // velocity that eases up on press and down on release, so a held key
  // glides instead of restarting a short flight at every key repeat.
  hold: function (what, on) {
    if (what === 'reset') return;
    var self = this, now = performance.now();
    this.heldAt = this.heldAt || {};
    if (on) { if (!this.held[what]) this.heldAt[what] = now; this.held[what] = true; return; }
    // A quick tap still moves a short way: every press lasts at least 140 ms.
    var left = 140 - (now - (this.heldAt[what] || 0));
    if (left > 0) setTimeout(function () { delete self.held[what]; }, left); else delete this.held[what];
  },
  drive: function (dt) {
    var H = this.held, v = this.vel, k = Math.min(1, dt * 9);
    var want = [
      ((H.left ? 1 : 0) - (H.right ? 1 : 0)) * 650, ((H.up ? 1 : 0) - (H.down ? 1 : 0)) * 650,
      ((H.out ? 1 : 0) - (H.in ? 1 : 0)) * 1.2, ((H.turnRight ? 1 : 0) - (H.turnLeft ? 1 : 0)) * 160,
    ];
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
    if (what === 'reset') { this.cam.flyTo(this.poses[this.mode || 'city'], 1200); this.setMoved(false); return; }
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
      self.ctx.canvas.style.cursor = self.dragMode() === 'pan' ? 'move' : 'grab';
      // A tap on a touch screen never hovers, so show that tree's card.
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
    // Keys reach this frame once the reader has clicked the map.
    window.addEventListener('keydown', function (e) {
      var k = e.key, map = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', _: 'out', q: 'turnLeft', Q: 'turnLeft', e: 'turnRight', E: 'turnRight', '0': 'reset', Home: 'reset' };
      if (e.code === 'Space') { e.preventDefault(); if (!self.localHold) { self.localHold = true; self.cursor(); } return; }
      if (e.metaKey || e.ctrlKey || e.altKey || !map[k]) return;
      e.preventDefault();
      if (map[k] === 'reset') { if (!e.repeat) self.nudge('reset'); } else self.hold(map[k], true);
    });
    window.addEventListener('keyup', function (e) {
      if (e.code === 'Space') { self.localHold = false; self.cursor(); }
      var m = { ArrowLeft: 'left', ArrowRight: 'right', ArrowUp: 'up', ArrowDown: 'down', '+': 'in', '=': 'in', '-': 'out', _: 'out', q: 'turnLeft', Q: 'turnLeft', e: 'turnRight', E: 'turnRight' }[e.key];
      if (m) self.hold(m, false);
    });
    window.addEventListener('blur', function () { self.localHold = false; self.held = {}; self.cursor(); });
  },
  xz: function (la, lo) { return [(lo - this.lon0) * this.kx, -(la - this.lat0) * this.ky]; },

  // ---- data -----------------------------------------------------------------
  read: function () {
    var d = this.ctx.data, n = d.rows, trees = [], sites = [], proposed = [];
    for (var i = 0; i < n; i++) {
      var la = d.value('lat', i), lo = d.value('lon', i), kind = d.value('kind', i);
      if (la == null || lo == null) continue;
      var p = this.xz(la, lo);
      var r = { i: i, x: p[0], z: p[1], kind: kind, name: d.value('name', i) || '', bot: d.value('botanical', i) || '', form: d.value('form', i) || 'other',
        band: d.value('height_band', i) || '', ft: d.value('height_ft', i), community: d.value('community', i) || '', address: d.value('address', i) || '' };
      r.g = this.group(r.form);
      if (kind === 'tree') trees.push(r); else if (kind === 'vacant' || kind === 'stump') sites.push(r);
      else if (kind === 'proposed') proposed.push(r);
    }
    this.trees = trees; this.sites = sites; this.proposed = proposed;
  },
  group: function (f) { return f === 'palm' ? 'palm' : f === 'conifer' ? 'conifer' : 'broad'; },

  facts: function () {
    var self = this, trees = this.trees, by = {}, species = {}, names = {}, tall = 0, tallPalm = 0, tallSp = {}, palms = 0;
    this.communities.forEach(function (c) { by[c.name] = { name: c.name, trees: 0, palms: 0, empty: 0 }; });
    trees.forEach(function (t) {
      var c = by[t.community];
      if (t.form === 'palm') palms++;
      if (c) { c.trees++; if (t.form === 'palm') c.palms++; }
      if (t.bot) species[t.bot] = true;
      names[t.name] = (names[t.name] || 0) + 1;
      if (t.band === '60+') { tall++; if (t.form === 'palm') tallPalm++; tallSp[t.name] = (tallSp[t.name] || 0) + 1; }
    });
    this.sites.forEach(function (s) { var c = by[s.community]; if (c) c.empty++; });
    var top = Object.keys(names).sort(function (a, b) { return names[b] - names[a]; }).slice(0, 4).map(function (k) {
      var palm = trees.some(function (t) { return t.name === k && t.form === 'palm'; });
      return { name: k, trees: names[k], palm: palm };
    });
    var tallTop = Object.keys(tallSp).sort(function (a, b) { return tallSp[b] - tallSp[a]; })[0];
    // The street-level spot: the 300 m cell with the most 60+ ft palms.
    var cells = {}, best = null;
    trees.forEach(function (t) {
      if (t.band !== '60+' || t.g !== 'palm') return;
      var k = Math.round(t.x / 300) + ':' + Math.round(t.z / 300), c = cells[k] || (cells[k] = { n: 0, x: 0, z: 0, streets: {}, list: [] });
      c.n++; c.x += t.x; c.z += t.z; c.list.push(t);
      var st = t.address.replace(/^\d+\s*/, ''); c.streets[st] = (c.streets[st] || 0) + 1;
      if (!best || c.n > best.n) best = c;
    });
    best.cx = best.x / best.n; best.cz = best.z / best.n;
    // Aim at the cluster's densest part: the dozen palms nearest its centre.
    var near = best.list.slice().sort(function (a, b) { return Math.hypot(a.x - best.cx, a.z - best.cz) - Math.hypot(b.x - best.cx, b.z - best.cz); });
    var focus = near.slice(0, Math.min(12, near.length)), fx = 0, fz = 0;
    focus.forEach(function (t) { fx += t.x; fz += t.z; }); fx /= focus.length; fz /= focus.length;
    this.spot = { x: fx, z: fz, n: best.n, streets: Object.keys(best.streets).sort(function (a, b) { return best.streets[b] - best.streets[a]; }).slice(0, 2), lead: focus[0] };
    var comm = this.communities.map(function (c) {
      var b = by[c.name];
      return { name: c.name, trees: b.trees, palms: b.palms, palmShare: b.trees ? b.palms / b.trees : 0, empty: b.empty, emptyPer100: b.trees ? b.empty * 100 / b.trees : 0 };
    });
    this.byCommunity = {}; comm.forEach(function (c) { self.byCommunity[c.name] = c; });
    var vacant = this.sites.filter(function (s) { return s.kind === 'vacant'; }).length;
    this.storyFacts = {
      trees: trees.length, palms: palms, palmShare: palms / trees.length, species: Object.keys(species).length,
      topSpecies: top, tall60: tall, tall60Palms: tallPalm, tall60TopSpecies: tallTop, tall60TopCount: tallSp[tallTop],
      emptySites: this.sites.length, vacant: vacant, stumps: this.sites.length - vacant,
      proposed: this.proposed.length, proposedPalms: this.proposed.filter(function (p) { return /palm/i.test(p.name); }).length,
      spot: { streets: this.spot.streets, tallPalms: this.spot.n, community: this.spot.lead.community, species: this.spot.lead.name },
      communities: comm, overviewStretch: 9,
    };
  },

  // ---- the map --------------------------------------------------------------
  basemap: function () {
    var self = this, fc = this.ctx.geo('dataset:communities'), edges = [], list = {};
    (fc && fc.features || []).forEach(function (f) {
      var nm = f.properties && f.properties.name, polys = f.geometry.type === 'MultiPolygon' ? f.geometry.coordinates : [f.geometry.coordinates];
      polys.forEach(function (poly) {
        var ring = poly[0], strip = [], c = list[nm] || (list[nm] = { name: nm, x: 0, z: 0, n: 0 });
        ring.forEach(function (q) { var p = self.xz(q[1], q[0]); strip.push(p[0], 1.5, p[1]); c.x += p[0]; c.z += p[1]; c.n++; });
        edges.push(strip);
      });
    });
    this.communities = Object.keys(list).map(function (k) { var c = list[k]; return { name: k, x: c.x / c.n, z: c.z / c.n }; });
    this.edges = T.lines(this.ctx).setStrips(edges);
    var sf = this.ctx.geo('dataset:streets'), major = [], minor = [];
    (sf && sf.features || []).forEach(function (f) {
      var g = f.geometry; if (!g) return;
      var parts = g.type === 'MultiLineString' ? g.coordinates : [g.coordinates], cls = f.properties && f.properties.cls || '';
      var big = /Arterial|Freeway|Collector|Ramp/.test(cls);
      parts.forEach(function (line) {
        var s = []; line.forEach(function (q) { var p = self.xz(q[1], q[0]); s.push(p[0], 0.6, p[1]); });
        (big ? major : minor).push(s);
      });
    });
    this.major = T.lines(this.ctx).setStrips(major);
    this.minor = T.lines(this.ctx).setStrips(minor);
    var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    this.trees.forEach(function (t) { x0 = Math.min(x0, t.x); x1 = Math.max(x1, t.x); z0 = Math.min(z0, t.z); z1 = Math.max(z1, t.z); });
    this.extent = { x0: x0, x1: x1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
  },

  // ---- marks ----------------------------------------------------------------
  build: function () {
    var ctx = this.ctx, n = this.trees.length, m = this.sites.length, np = 0, nc = 0;
    this.trees.forEach(function (t) { if (t.g === 'palm') t.j = np++; else t.j = nc++; });
    this.A = {
      trunkOff: new Float32Array(n * 3), trunkSc: new Float32Array(n * 3), trunkCol: new Uint8Array(n * 4),
      crownOff: new Float32Array(nc * 3), crownSc: new Float32Array(nc * 3), crownCol: new Uint8Array(nc * 4),
      frondOff: new Float32Array(np * 3), frondSc: new Float32Array(np * 3), frondCol: new Uint8Array(np * 4),
      siteOff: new Float32Array(m * 3), siteSc: new Float32Array(m * 3), siteCol: new Uint8Array(m * 4),
    };
    var A = this.A;
    this.trunk = T.mesh.instanced(ctx, T.geometry.frustum(0, 1, 1, 0.7, { seg: 4 }), { offset: A.trunkOff, scale: A.trunkSc, color: A.trunkCol });
    this.crown = T.mesh.instanced(ctx, T.geometry.blob(0, 1, 1, 1, { seg: 4, lumpy: 0.2 }), { offset: A.crownOff, scale: A.crownSc, color: A.crownCol });
    this.frond = T.mesh.instanced(ctx, T.geometry.star(8, 1, 0.3, -0.55, 0.3), { offset: A.frondOff, scale: A.frondSc, color: A.frondCol });
    this.pin = T.mesh.instanced(ctx, T.geometry.frustum(0, 1, 1, 0.15, { seg: 5, cap: true }), { offset: A.siteOff, scale: A.siteSc, color: A.siteCol });
    // Per tree: how lit it is (1 full, 0 lowered and grey), eased.
    this.lit = new Float32Array(n).fill(1); this.litTo = new Float32Array(n).fill(1);
    this.pinH = 0; this.pinTo = 0;
    this.person = T.mesh.single(ctx, T.geometry.merge(T.geometry.frustum(0, 0.22, 1.5, 0.17, { seg: 10, cap: true }), T.geometry.translate(T.geometry.sphere(0.13, 10), 0, 1.63, 0)));
    var e = this.extent, sp = this.spot;
    this.poses = {
      city: { target: [e.cx - 700, 0, e.cz + 1300], distance: 14500, yaw: -0.78, pitch: 0.78 },
      palms: { target: [e.cx - 1300, 0, e.cz + 1300], distance: 12500, yaw: -0.6, pitch: 0.9 },
      skyline: { target: [sp.x, 12, sp.z], distance: 170, yaw: -1.05, pitch: 0.26 },
      gaps: { target: [e.cx - 700, 0, e.cz + 1100], distance: 14000, yaw: -0.78, pitch: 1.0 },
    };
  },
  palette: function () {
    var th = this.ctx.theme, dark = !!th.dark, P = vizkit.color.parse;
    var rgb = function (c, fb) { var p = c && P(c); return p ? [p[0], p[1], p[2]] : fb; };
    return {
      dark: dark,
      palm: dark ? [240, 184, 64] : [214, 150, 20],
      broad: dark ? [96, 178, 104] : [52, 128, 70],
      conifer: dark ? [72, 160, 178] : [24, 96, 120],
      trunk: dark ? [150, 122, 96] : [112, 86, 62],
      grey: dark ? [92, 98, 106] : [172, 168, 156],
      site: rgb(th.accent, dark ? [255, 112, 90] : [216, 70, 52]),
      street: dark ? '#6a7682' : '#9c9484', streetMinor: dark ? '#46505b' : '#c9c1b2', edge: th.ink || (dark ? '#e7ecf2' : '#20262c'),
    };
  },

  // The instance arrays from the eased values: v stretches heights, s widths.
  layout: function (C) {
    var A = this.A, trees = this.trees, v = this.anim.v, s = this.anim.s;
    var w3 = function (a, o, x, y, z) { a[o] = x; a[o + 1] = y; a[o + 2] = z; };
    var w4 = function (a, q, c, d, k) { a[q] = c[0] + (d[0] - c[0]) * k; a[q + 1] = c[1] + (d[1] - c[1]) * k; a[q + 2] = c[2] + (d[2] - c[2]) * k; a[q + 3] = 255; };
    for (var i = 0; i < trees.length; i++) {
      var t = trees[i], k = this.lit[i], hM = (t.ft != null ? t.ft : 10) * FT, low = 0.28 + 0.72 * k;
      var H = hM * v * low, g = t.g, o = i * 3, q = i * 4, un = 1 - k;
      if (g === 'palm') {
        var pr = Math.max(2.2, Math.min(4.5, hM * 0.2)) * s;
        w3(A.trunkOff, o, t.x, 0, t.z); w3(A.trunkSc, o, 0.32 * s, H, 0.32 * s);
        w3(A.frondOff, t.j * 3, t.x, H, t.z); w3(A.frondSc, t.j * 3, pr, pr * 0.8, pr);
        w4(A.frondCol, t.j * 4, C[g], C.grey, un);
      } else {
        var cr = Math.max(1.6, Math.min(8, hM * 0.32)) * s, cy = H * 0.6, ry = Math.max(H * 0.42, cr * 0.6);
        if (g === 'conifer') { cr *= 0.7; ry = H * 0.5; cy = H * 0.55; }
        w3(A.trunkOff, o, t.x, 0, t.z); w3(A.trunkSc, o, 0.35 * s, cy, 0.35 * s);
        w3(A.crownOff, t.j * 3, t.x, cy, t.z); w3(A.crownSc, t.j * 3, cr, ry, cr);
        w4(A.crownCol, t.j * 4, C[g], C.grey, un);
      }
      w4(A.trunkCol, q, C.trunk, C.grey, un);
    }
    var sites = this.sites, ph = this.pinH;
    for (var j = 0; j < sites.length; j++) {
      var st = sites[j], oo = j * 3;
      w3(A.siteOff, oo, st.x, 0, st.z); w3(A.siteSc, oo, ph > 0 ? 3.2 * s : 0, ph * 9 * v, ph > 0 ? 3.2 * s : 0);
      w4(A.siteCol, j * 4, C.site, C.site, 0);
    }
    this.trunk.set('offset', A.trunkOff); this.trunk.set('scale', A.trunkSc); this.trunk.set('color', A.trunkCol);
    this.crown.set('offset', A.crownOff); this.crown.set('scale', A.crownSc); this.crown.set('color', A.crownCol);
    this.frond.set('offset', A.frondOff); this.frond.set('scale', A.frondSc); this.frond.set('color', A.frondCol);
    this.pin.set('offset', A.siteOff); this.pin.set('scale', A.siteSc); this.pin.set('color', A.siteCol);
  },

  targets: function (mode) {
    var n = this.trees.length, L = this.litTo;
    for (var i = 0; i < n; i++) {
      var f = this.trees[i].form;
      L[i] = mode === 'palms' ? (f === 'palm' ? 1 : 0) : mode === 'gaps' ? 0 : 1;
    }
    this.pinTo = mode === 'gaps' ? 1 : 0;
    return { v: mode === 'skyline' ? 1 : 9, s: mode === 'skyline' ? 1 : 4.5 };
  },

  frame: function (t) {
    var ctx = this.ctx, C = this.palette(), s = ctx.stateOf(STATES);
    var P = ctx.params || {};
    if (P.nudge && P.nudge !== this.lastNudge) {
      var firstNudge = this.lastNudge == null, cmd = String(P.nudge).split(':')[0];
      this.lastNudge = P.nudge;
      // "left+" starts a held move from the page, "left-" ends it, "left" steps once.
      if (!firstNudge) { if (/\+$/.test(cmd)) this.hold(cmd.slice(0, -1), true); else if (/-$/.test(cmd)) this.hold(cmd.slice(0, -1), false); else this.nudge(cmd); }
    }
    var dtS = this.lastT == null ? 0 : Math.min(0.05, Math.max(0, (t - this.lastT) / 1000));
    this.lastT = t;
    if (this.held) this.drive(dtS);
    if (this.lastNudge == null) this.lastNudge = P.nudge || '';
    this.cursor();
    if (s !== this.state) {
      var first = this.state < 0;
      this.setMoved(false);
      this.state = s; this.mode = STATES[s];
      var tg = this.targets(this.mode);
      this.anim.from = { v: this.anim.v, s: this.anim.s, lit: this.lit.slice(), pin: this.pinH };
      this.anim.to = tg; this.anim.at = t; this.dirty = true;
      if (first) { this.anim.v = tg.v; this.anim.s = tg.s; this.lit.set(this.litTo); this.pinH = this.pinTo; this.anim.from = null; }
      if (!this.storySent) { this.storySent = true; ctx.emit('story', this.storyFacts); }
    }
    if (this.anim.from) {
      var e = ctx.held ? 1 : Math.min(1, (t - this.anim.at) / 2000), k = e < 0.5 ? 4 * e * e * e : 1 - Math.pow(-2 * e + 2, 3) / 2, F0 = this.anim.from, G = this.anim.to;
      this.anim.v = F0.v + (G.v - F0.v) * k; this.anim.s = F0.s + (G.s - F0.s) * k;
      for (var i = 0; i < this.lit.length; i++) this.lit[i] = F0.lit[i] + (this.litTo[i] - F0.lit[i]) * k;
      this.pinH = F0.pin + (this.pinTo - F0.pin) * k;
      if (e >= 1) this.anim.from = null;
      this.dirty = true;
    }
    if (this.dirty || this.lastDark !== C.dark) { this.layout(C); this.dirty = false; this.lastDark = C.dark; }
    var cam = this.cam.step(), M = cam.matrices();
    ctx.clear([0, 0, 0, 0]);
    var close = this.mode === 'skyline';
    this.minor.draw(M, C.streetMinor, 1);
    this.major.draw(M, C.street, 1);
    this.edges.draw(M, C.edge, 0.45);
    var light = [-0.5, 0.85, 0.35];
    this.trunk.draw(M, { light: light });
    this.crown.draw(M, { light: light });
    this.frond.draw(M, { light: light });
    if (this.pinH > 0.01) this.pin.draw(M, { light: light });
    if (close || (this.anim.from && this.anim.to.v === 1)) {
      var lt = this.spot.lead;
      this.person.draw(M, { at: [lt.x + 5, 0, lt.z + 5], color: C.dark ? '#e7ecf2' : '#2a2f35', light: light });
    }
    this.labels(M, C);
  },

  labels: function (M, C) {
    var ctx = this.ctx, self = this, mode = this.mode, items = [];
    if (mode === 'skyline') {
      var lt = this.spot.lead, h = (lt.ft || 60) * FT;
      items.push({ p: [lt.x, h + 4, lt.z], text: lt.name + ', ' + lt.band + ' ft', color: C.edge, size: 13, lead: true });
      items.push({ p: [lt.x + 5, 2.2, lt.z + 5], text: 'a person, 1.75 m', color: C.edge, size: 11 });
    } else {
      var E = this.extent;
      items.push({ p: [E.x0 - 250, 0, E.cz + 1400], text: 'Pacific Ocean', color: this.ctx.theme.muted || C.edge, size: 12, weight: 500 });
      this.communities.forEach(function (c) {
        var b = self.byCommunity[c.name]; if (!b) return;
        var sub = mode === 'palms' ? F.percent(b.palmShare, 0) + ' palms' : mode === 'gaps' ? Math.round(b.emptyPer100) + ' empty sites per 100 trees' : b.trees.toLocaleString('en-US') + ' street trees';
        items.push({ p: [c.x, 30, c.z], html: '<b>' + vizkit.format.escape(c.name) + '</b><br><span style="font-weight:500">' + sub + '</span>', color: C.edge, size: 12, lead: true });
      });
    }
    ctx.labels3d(items, M);
  },

  hover: function (x, y) {
    if (x == null) { if (this.sel) { this.sel = null; this.ctx.emit('select', null); } return null; }
    var M = this.cam.matrices(), best = null, bd = 9, v = this.anim.v;
    for (var i = 0; i < this.trees.length; i++) {
      var t = this.trees[i];
      if (this.mode === 'palms' && t.form !== 'palm') continue;
      var p = this.cam.project([t.x, (t.ft || 10) * FT * v * 0.7, t.z], M);
      if (!p) continue;
      var d = Math.hypot(p[0] - x, p[1] - y);
      if (d < bd) { bd = d; best = t; }
    }
    if (!best) { if (this.sel) { this.sel = null; this.ctx.emit('select', null); } return null; }
    if (this.sel !== best) { this.sel = best; this.ctx.emit('select', { name: best.name, botanical: best.bot, height_band: best.band, address: best.address, community: best.community }); }
    var esc = vizkit.format.escape;
    return '<b>' + esc(best.name) + '</b><br><i>' + esc(best.bot) + '</i><br>' + (best.band ? esc(best.band) + ' ft tall' : 'height not recorded') + '<br>' + esc(best.address) + ' · ' + esc(best.community);
  },
});