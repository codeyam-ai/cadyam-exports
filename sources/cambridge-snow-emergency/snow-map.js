// Snow emergency in Cambridge: the city in 3D on a winter night, its snow
// emergency tow routes drawn as glowing ribbons on the side of the street
// they cover, the free resident garages and the salt barrels; type an
// address and it flies there and answers: is your side of your street a tow
// route, and where are the nearest garage and salt barrel?
//
// Data: the view's rows are the city's addresses (address, number, street,
// lat, lon, towed 1|0, tow_side both|odd|even, tow_type, block_on_route,
// lot, lot_m, barrel, barrel_m). Datasets: buildings (h = height in metres),
// streets, tow (side, type, offset +1 left / -1 right / 0 centre),
// places (kind lot | barrel, name, address), neighborhoods.
// Param focus: an address to answer for (empty: the whole city).
// Events: answer {…} for the focused address, index {addresses}, moved, dragmode.

var T = vizkit.three, F = vizkit.format;
var STATES = ['city'];

vizkit.define({
  maxDpr: 1.5,
  params: {
    focus: { value: '', label: 'An address exactly as the city lists it, e.g. "18 Clary St" (empty: the whole city)' },
    snow: { value: true, label: 'Let it snow' },
    dragMode: { value: 'rotate', options: ['rotate', 'pan'], label: 'What a one-finger or mouse drag does' },
    hold: { value: false, label: 'True while the page holds Space: a drag does the other thing' },
    nudge: { value: '', label: 'A button press from the page, as "<move>:<n>": left, right, up, down, in, out, turnLeft, turnRight, reset' },
  },
  events: {
    answer: 'the focused address: {address, towed, side, type, onRoute, street, lot {name, address, owner, metres}, barrel {name, address, metres}}, or null',
    index: 'every address for the page’s search: {addresses: [[address, towed]]}, once',
    story: 'city totals: {addresses, towed, routeMiles, lots, barrels}',
    moved: 'whether the reader has moved the camera: {moved}',
    dragmode: 'what a drag does now: {mode}',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('snow-map needs WebGL2');
    this.lat0 = 42.375; this.lon0 = -71.11;
    this.kx = 111320 * Math.cos(this.lat0 * Math.PI / 180); this.ky = 110574;
    this.read();
    this.layers();
    this.cam = T.orbit(ctx, this.home, { interactive: false, fov: 34, minPitch: 0.12, maxPitch: 1.45, minDistance: 40, maxDistance: 30000, near: 2, far: 80000 });
    this.cam.forState('city', this.home, { ms: 1600 });
    var self = this;
    ctx.onHover(function (x, y) { return self.hover(x, y); });
    this.controls(ctx);
    this.flakes();
  },
  xz: function (la, lo) { return [(lo - this.lon0) * this.kx, -(la - this.lat0) * this.ky]; },

  // ---- moving the camera (as in the other Cool Maps) -------------------------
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
    p.target[0] = Math.max(E.x0 - 1500, Math.min(E.x1 + 1500, p.target[0]));
    p.target[2] = Math.max(E.z0 - 1500, Math.min(E.z1 + 1500, p.target[2]));
  },
  zoomP: function (p, f) { p.distance = Math.max(40, Math.min(30000, p.distance * f)); },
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
    if (what === 'reset') { this.cam.flyTo(this.focus ? this.focusPose(this.focus) : this.home, 1200); this.setMoved(false); return; }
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

  // ---- data ---------------------------------------------------------------------
  read: function () {
    var d = this.ctx.data, n = d.rows, A = [];
    this.byAddr = {};
    for (var i = 0; i < n; i++) {
      var la = d.value('lat', i), lo = d.value('lon', i); if (la == null) continue;
      var p = this.xz(la, lo);
      var a = { address: d.value('address', i), street: d.value('street', i) || '', number: d.value('number', i), x: p[0], z: p[1],
        towed: +d.value('towed', i) === 1, side: d.value('tow_side', i) || '', type: d.value('tow_type', i) || '', onRoute: +d.value('block_on_route', i) === 1,
        lot: +d.value('lot', i), lotM: +d.value('lot_m', i), barrel: +d.value('barrel', i), barrelM: +d.value('barrel_m', i) };
      A.push(a); this.byAddr[String(a.address).toLowerCase()] = a;
    }
    this.addrs = A;
  },

  layers: function () {
    var self = this, ctx = this.ctx;
    // Shapes come as tables (full precision): points as "x,z x,z" in metres.
    var tbl = function (t) { return t ? t.columns : null; };
    var parse = function (str) { return String(str || '').split(' ').map(function (p) { var k = p.split(','); return [+k[0], +k[1]]; }).filter(function (q) { return isFinite(q[0]) && isFinite(q[1]); }); };
    // Buildings: dark walls, snow-white roofs.
    var bv = [], rv = [], B = tbl(ctx.table('dataset:buildings'));
    var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity;
    (B ? B.ring : []).forEach(function (ring, bi) {
      var h = Math.max(3, +B.h[bi] || 8), pts = parse(ring);
      if (pts.length > 1 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      if (pts.length < 3) return;
      var area = 0;
      for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]); }
      if (area > 0) pts.reverse();
      for (var j = 0; j < pts.length; j++) {
        var p0 = pts[j], p1 = pts[(j + 1) % pts.length], ex = p1[0] - p0[0], ez = p1[1] - p0[1], l = Math.hypot(ex, ez) || 1, nx = ez / l, nz = -ex / l;
        bv.push(p0[0], 0, p0[1], nx, 0, nz, p1[0], 0, p1[1], nx, 0, nz, p1[0], h, p1[1], nx, 0, nz);
        bv.push(p0[0], 0, p0[1], nx, 0, nz, p1[0], h, p1[1], nx, 0, nz, p0[0], h, p0[1], nx, 0, nz);
      }
      self.earcut(pts).forEach(function (t) { rv.push(t[0][0], h, t[0][1], 0, 1, 0, t[1][0], h, t[1][1], 0, 1, 0, t[2][0], h, t[2][1], 0, 1, 0); });
    });
    this.roofs = T.mesh.single(ctx, rv);
    this.buildings = T.mesh.single(ctx, bv);
    this.extent = { x0: x0, x1: x1, z0: z0, z1: z1, cx: (x0 + x1) / 2, cz: (z0 + z1) / 2 };
    // Streets.
    var sv = [], S = tbl(ctx.table('dataset:streets'));
    (S ? S.line : []).forEach(function (line) { var s = []; parse(line).forEach(function (p) { s.push(p[0], 0.4, p[1]); }); if (s.length > 3) sv.push(s); });
    this.streets = T.lines(ctx).setStrips(sv);
    // Tow routes: ribbons on the ground, offset to the side they cover;
    // built at three widths so they still read from across the city.
    var TW = tbl(ctx.table('dataset:tow')), metres = 0;
    this.towLines = [];
    (TW ? TW.line : []).forEach(function (line, ti) {
      var pts = parse(line);
      for (var i = 0; i < pts.length - 1; i++) metres += Math.hypot(pts[i + 1][0] - pts[i][0], pts[i + 1][1] - pts[i][1]);
      self.towLines.push({ pts: pts, side: TW.side[ti], type: TW.type[ti], street: TW.street[ti], offset: +TW.offset[ti] || 0 });
    });
    this.ribbonSets = [1, 3, 7].map(function (K) {
      var rib = { primary: [], secondary: [], tertiary: [] };
      self.towLines.forEach(function (t) {
        var off = t.offset, w = (off ? 3.2 : 4.5) * K, shift = off * 5.5 * Math.min(K, 2), out = rib[t.type] || rib.tertiary, pts = t.pts;
        for (var i = 0; i < pts.length - 1; i++) {
          var a = pts[i], b = pts[i + 1], dx = b[0] - a[0], dz = b[1] - a[1], l = Math.hypot(dx, dz) || 1, nx = -dz / l, nz = dx / l;
          var sx = -nx * shift, sz = -nz * shift;
          var A1 = [a[0] + sx + nx * w, a[1] + sz + nz * w], A2 = [a[0] + sx - nx * w, a[1] + sz - nz * w], B1 = [b[0] + sx + nx * w, b[1] + sz + nz * w], B2 = [b[0] + sx - nx * w, b[1] + sz - nz * w];
          [A1, B1, B2, A1, B2, A2].forEach(function (q) { out.push(q[0], 0.8, q[1], 0, 1, 0); });
        }
      });
      var set = {};
      Object.keys(rib).forEach(function (k) { if (rib[k].length) set[k] = T.mesh.single(ctx, rib[k]); });
      return set;
    });
    // Garages and salt barrels.
    this.lots = []; this.barrels = [];
    var pf = ctx.geo('dataset:places');
    (pf && pf.features || []).forEach(function (f) {
      var P = f.properties, c = f.geometry.coordinates, p = self.xz(c[1], c[0]), o = { name: P.name, address: P.address, owner: P.owner, x: p[0], z: p[1] };
      (P.kind === 'lot' ? self.lots : self.barrels).push(o); // in the order prep wrote them
    });
    this.marker = T.mesh.single(ctx, T.geometry.frustum(0, 1, 1, 1, { seg: 16, cap: true }));
    this.pinMesh = T.mesh.single(ctx, T.geometry.frustum(0, 1, 0.15, 1, { seg: 12, cap: true }));
    this.links = T.lines(ctx);
    // Neighbourhood names.
    this.hoods = [];
    var nf = ctx.geo('dataset:neighborhoods');
    (nf && nf.features || []).forEach(function (f) {
      var g = f.geometry, ring = (g.type === 'MultiPolygon' ? g.coordinates[0] : g.coordinates)[0], sx = 0, sz = 0;
      ring.forEach(function (q) { var p = self.xz(q[1], q[0]); sx += p[0]; sz += p[1]; });
      if (f.properties.name) self.hoods.push({ name: f.properties.name, x: sx / ring.length, z: sz / ring.length });
    });
    var E = this.extent;
    this.home = { target: [E.cx - 150, 0, E.cz + 350], distance: 10200, yaw: -0.28, pitch: 0.98 };
    var towed = this.addrs.filter(function (a) { return a.towed; }).length;
    this.storyFacts = { addresses: this.addrs.length, towed: towed, towedShare: towed / this.addrs.length, routeMiles: Math.round(metres / 1609.34 * 10) / 10, lots: this.lots.length, barrels: this.barrels.length };
  },

  // Ear clipping for a simple polygon of [x, z] points.
  earcut: function (pts) {
    var out = [], idx = pts.map(function (_, i) { return i; }), guard = 0;
    var cr = function (a, b, c) { return (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]); };
    var sgn = 0; for (var i = 0; i < pts.length; i++) { var a0 = pts[i], b0 = pts[(i + 1) % pts.length]; sgn += a0[0] * b0[1] - b0[0] * a0[1]; }
    sgn = sgn > 0 ? 1 : -1;
    while (idx.length > 3 && guard++ < 4000) {
      var cut = false;
      for (var k = 0; k < idx.length; k++) {
        var A = pts[idx[(k + idx.length - 1) % idx.length]], B = pts[idx[k]], C = pts[idx[(k + 1) % idx.length]];
        if (cr(A, B, C) * sgn <= 0) continue;
        var inside = false;
        for (var m = 0; m < idx.length && !inside; m++) {
          var P = pts[idx[m]]; if (P === A || P === B || P === C) continue;
          inside = cr(A, B, P) * sgn > 0 && cr(B, C, P) * sgn > 0 && cr(C, A, P) * sgn > 0;
        }
        if (inside) continue;
        out.push([A, B, C]); idx.splice(k, 1); cut = true; break;
      }
      if (!cut) break;
    }
    if (idx.length === 3) out.push([pts[idx[0]], pts[idx[1]], pts[idx[2]]]);
    return out;
  },

  // A light snowfall round the camera's target.
  flakes: function () {
    var n = this.FL = 2600;
    this.fl = { off: new Float32Array(n * 3), sc: new Float32Array(n * 3), col: new Uint8Array(n * 4), seed: new Float32Array(n * 4) };
    for (var i = 0; i < n; i++) { this.fl.seed[i * 4] = Math.random(); this.fl.seed[i * 4 + 1] = Math.random(); this.fl.seed[i * 4 + 2] = Math.random(); this.fl.seed[i * 4 + 3] = 0.6 + Math.random() * 0.8; this.fl.col.set([255, 255, 255, 220], i * 4); }
    this.snowMesh = T.mesh.instanced(this.ctx, T.geometry.sphere(1, 4), { offset: this.fl.off, scale: this.fl.sc, color: this.fl.col });
  },
  snowfall: function (t) {
    var p = this.cam.pose, R = Math.min(9000, p.distance * 0.9), H = R * 0.8, fl = this.fl, n = this.FL, size = Math.max(0.12, p.distance / 2600);
    for (var i = 0; i < n; i++) {
      var s = fl.seed, k = i * 4, fall = (t / 1000) * 0.05 * s[k + 3];
      var y = ((s[k + 2] - fall) % 1 + 1) % 1;
      var sway = Math.sin(t / 900 + i) * 0.01;
      fl.off[i * 3] = p.target[0] + (s[k] - 0.5 + sway) * 2 * R; fl.off[i * 3 + 1] = y * H; fl.off[i * 3 + 2] = p.target[2] + (s[k + 1] - 0.5) * 2 * R;
      fl.sc[i * 3] = fl.sc[i * 3 + 1] = fl.sc[i * 3 + 2] = size * s[k + 3];
    }
    this.snowMesh.set('offset', fl.off); this.snowMesh.set('scale', fl.sc);
  },

  focusPose: function (a) { return { target: [a.x, 10, a.z], distance: 520, yaw: this.cam.pose.yaw, pitch: 0.72 }; },
  answer: function (a) {
    if (!a) return null;
    var lot = this.lots[a.lot], bar = this.barrels[a.barrel];
    return { address: a.address, street: a.street, towed: a.towed, side: a.side, type: a.type, onRoute: a.onRoute,
      lot: lot && { name: lot.name, address: lot.address, owner: lot.owner, metres: a.lotM }, barrel: bar && { name: bar.name, address: bar.address, metres: a.barrelM } };
  },

  palette: function () {
    var dark = !!this.ctx.theme.dark;
    return {
      dark: dark,
      wall: dark ? '#55667d' : '#8796aa', roof: dark ? '#e4edf7' : '#ffffff', street: dark ? '#4a5d78' : '#b8c3d1', ground: dark ? '#0d1522' : '#e9eef4',
      primary: dark ? '#ff4d4d' : '#d81f2a', secondary: dark ? '#ff8a3d' : '#e8650c', tertiary: dark ? '#ffc23d' : '#d9a200',
      lot: dark ? '#4da3ff' : '#1462d8', barrel: dark ? '#ff9f43' : '#c2570c', pin: dark ? '#7cf2ff' : '#0a8fa3', ink: this.ctx.theme.ink || (dark ? '#eef3fa' : '#15202b'),
    };
  },

  frame: function (t) {
    var ctx = this.ctx, P = ctx.params || {}, C = this.palette();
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
    if (!this.sent) {
      this.sent = true;
      ctx.emit('story', this.storyFacts);
      ctx.emit('index', { addresses: this.addrs.map(function (a) { return [a.address, a.towed ? 1 : 0]; }) });
    }
    var fk = String(P.focus || '').toLowerCase();
    if (fk !== this.focusKey) {
      this.focusKey = fk;
      var a = this.byAddr[fk] || null;
      this.focus = a; this.focusAt = t;
      ctx.emit('answer', this.answer(a));
      this.setMoved(false);
      this.cam.flyTo(a ? this.focusPose(a) : this.home, 2200);
      if (a) {
        var lot = this.lots[a.lot], bar = this.barrels[a.barrel], seg = [];
        [lot, bar].forEach(function (o) {
          if (!o) return;
          // an arc from the door to the place, high enough to read
          var d = Math.hypot(o.x - a.x, o.z - a.z), hgt = Math.min(400, 40 + d * 0.25), prev = null;
          for (var k = 0; k <= 32; k++) {
            var f = k / 32, q = [a.x + (o.x - a.x) * f, 4 * hgt * f * (1 - f) + 2, a.z + (o.z - a.z) * f];
            if (prev) seg.push(prev[0], prev[1], prev[2], q[0], q[1], q[2]);
            prev = q;
          }
        });
        this.links.set(seg);
      }
    }
    var M = this.cam.step().matrices();
    ctx.clear([0, 0, 0, 0]);
    var light = [-0.45, 0.8, 0.4];
    this.streets.draw(M, C.street, 1);
    var self = this;
    var dd = this.cam.pose.distance, rs = this.ribbonSets[dd < 1600 ? 0 : dd < 5000 ? 1 : 2];
    ['tertiary', 'secondary', 'primary'].forEach(function (k) { if (rs[k]) rs[k].draw(M, { color: C[k], light: [0, 1, 0] }); });
    this.buildings.draw(M, { color: C.wall, light: light });
    this.roofs.draw(M, { color: C.roof, light: [0.2, 1, 0.3] });
    var dist = this.cam.pose.distance, ms = Math.max(6, dist / 120);
    var lk = Math.min(1.6, 0.4 + 600 / dist);
    this.lots.forEach(function (o) { self.marker.draw(M, { at: [o.x, 0, o.z], scale: [ms * lk, ms * 5, ms * lk], color: C.lot, light: light }); });
    if (dist < 4000) this.barrels.forEach(function (o) { self.marker.draw(M, { at: [o.x, 0, o.z], scale: [ms * 0.7, ms * 1.6, ms * 0.7], color: C.barrel, light: light }); });
    var a = this.focus;
    if (a) {
      var pulse = 1 + 0.15 * Math.sin(t / 300);
      this.pinMesh.draw(M, { at: [a.x, 0, a.z], scale: [ms * 1.6 * pulse, ms * 11, ms * 1.6 * pulse], color: C.pin, light: light });
      this.links.draw(M, C.pin, 0.9);
    }
    if (P.snow !== false) { this.snowfall(t); this.snowMesh.draw(M, { light: 'camera' }); }
    this.labels(M, C);
  },

  labels: function (M, C) {
    var items = [], self = this, dist = this.cam.pose.distance, esc = F.escape, a = this.focus;
    if (dist > 2500) this.hoods.forEach(function (h) { items.push({ p: [h.x, 60, h.z], text: h.name, color: C.ink, size: 11.5, weight: 600 }); });
    var ms = Math.max(6, dist / 120);
    this.lots.forEach(function (o, i) {
      if (dist > 9000 && !(a && a.lot === i)) return;
      items.push({ p: [o.x, ms * 5 + 8, o.z], html: '<b>P</b> ' + esc(o.name), color: C.lot, size: 12, weight: 600, lead: true });
    });
    if (a) {
      items.push({ p: [a.x, ms * 11 + 6, a.z], html: '<b>' + esc(a.address) + '</b>', color: C.ink, size: 13, lead: true });
      var b = this.barrels[a.barrel];
      if (b) items.push({ p: [b.x, ms * 1.6 + 6, b.z], text: 'Salt barrel · ' + b.name, color: C.barrel, size: 11.5, weight: 600, lead: true });
    }
    this.ctx.labels3d(items, M);
  },

  hover: function (x, y) {
    if (x == null) return null;
    var M = this.cam.matrices(), best = null, bd = 14, dist = this.cam.pose.distance, ms = Math.max(6, dist / 120), self = this;
    var test = function (o, h, html) { var p = self.cam.project([o.x, h, o.z], M); if (!p) return; var d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = html; } };
    var esc = F.escape;
    this.lots.forEach(function (o) { test(o, ms * 2.5, '<b>Free snow-emergency parking</b><br>' + esc(o.name) + '<br>' + esc(o.address) + '<br><span style="opacity:.75">For Cambridge Resident Parking Permit holders</span>'); });
    if (dist < 4000) this.barrels.forEach(function (o) { test(o, ms, '<b>Salt barrel</b><br>' + esc(o.name) + '<br>' + esc(o.address)); });
    return best;
  },
});
