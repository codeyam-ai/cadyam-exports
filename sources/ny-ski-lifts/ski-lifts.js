// Every ski lift in New York, and which have their state permit for the
// 2026–27 season. Overview: the state, each ski area a stack of blocks, one
// per lift, lit when the Department of Labor has posted that lift's permit
// (a lift is posted only once it has been inspected). Pick an area to fly down
// to its mountain: its terrain, and every lift as a cable up the real slope.
//
// Data (all read with ctx.table, full precision): areas (area, lat, lon, lifts,
// summit, base, x0, z0, dx, n, h = an n×n terrain grid in metres), lifts (id,
// area, name, kind chair|gondola|surface|carpet, length, vertical, pts "x,z,h …"
// in local metres), state (New York's outline rings, local metres).
// Params: lit (OSM ids of permitted lifts, comma-separated; the page matches
// the live permit list to lifts), pick (an area name), camera controls.

var T = vizkit.three, F = vizkit.format;
var VX = 1.5;    // close up, mountains drawn 1.5x taller (said on the page)
var RV = 14;     // the whole state's relief, 14x taller

vizkit.define({
  maxDpr: 1.5,
  params: {
    lit: { value: '', label: 'OpenStreetMap ids of lifts whose state permit is posted, comma-separated' },
    pick: { value: '', label: 'A ski area to fly to (empty: the whole state)' },
    padRight: { value: 0, label: 'CSS px on the right the page covers while an area is picked' },
    padBottom: { value: 0, label: 'CSS px at the bottom the page covers while an area is picked' },
    dragMode: { value: 'rotate', options: ['rotate', 'pan'], label: 'What a one-finger or mouse drag does' },
    hold: { value: false, label: 'True while the page holds Space: a drag does the other thing' },
    nudge: { value: '', label: 'A button press from the page, as "<move>:<n>": left, right, up, down, in, out, turnLeft, turnRight, reset' },
  },
  events: {
    index: 'once: {areas: [{area, lat, lon, lifts, summit, base}], lifts: [{id, area, name, kind, length, vertical}]}',
    picked: 'the area the camera went to (a click or the pick param): {area} or {area: null}',
    moved: 'whether the reader has moved the camera: {moved}',
    dragmode: 'what a drag does now: {mode}',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('ski-lifts needs WebGL2');
    this.read();
    this.home = this.homePose();
    this.cam = T.orbit(ctx, this.home, { interactive: false, fov: 30, minPitch: 0.1, maxPitch: 1.5, minDistance: 500, maxDistance: 1400000, near: 20, far: 4000000 });
    this.cam.forState('state', this.home, { ms: 1400 });
    var self = this;
    ctx.onHover(function (x, y) { return self.hover(x, y); });
    this.controls(ctx);
    this.block = T.mesh.single(ctx, T.geometry.box(1, 1, 1));
    this.pylon = T.mesh.single(ctx, T.geometry.box(1, 1, 1));
    this.litSet = {};
  },
  homePose: function () {
    var cv = this.ctx.canvas, w = cv.clientWidth || 900, h = cv.clientHeight || 600, a = w / h, E = this.extent;
    var cx = (E.x0 + E.x1) / 2, cz = (E.z0 + E.z1) / 2;
    if (a >= 1.05) return { target: [cx, 0, cz + 20000], distance: 1250000 / Math.min(1.4, a * 0.85), yaw: -0.12, pitch: 0.82 };
    return { target: [cx + 30000, 0, cz + 30000], distance: 1150000 / Math.max(0.6, a), yaw: -0.1, pitch: 0.95 };
  },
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
  turnP: function (p, dx, dy) { p.yaw -= dx * 0.006; p.pitch = Math.max(0.1, Math.min(1.5, p.pitch + dy * 0.006)); },
  panP: function (p, dx, dy) {
    var h = this.ctx.canvas.clientHeight || 600, w = 2 * p.distance * Math.tan(15 * Math.PI / 180) / h;
    var s = Math.max(0.3, Math.sin(p.pitch)), cy = Math.cos(p.yaw), sy = Math.sin(p.yaw), E = this.extent;
    p.target[0] += -cy * dx * w - sy * dy * w / s;
    p.target[2] += sy * dx * w - cy * dy * w / s;
    p.target[0] = Math.max(E.x0, Math.min(E.x1, p.target[0]));
    p.target[2] = Math.max(E.z0, Math.min(E.z1, p.target[2]));
  },
  zoomP: function (p, f) { p.distance = Math.max(500, Math.min(1400000, p.distance * f)); },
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
  goHome: function () { this.cam.flyTo(this.focus ? this.focusPose(this.focus) : (this.home = this.homePose()), 1200); this.setMoved(false); },
  nudge: function (what) {
    var self = this, k = 90;
    if (what === 'reset') { this.goHome(); return; }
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
      if (d && d.moved < 6 && e.type === 'pointerup') {
        var r = cv.getBoundingClientRect(), x = e.clientX - r.left, y = e.clientY - r.top, s = self.near(x, y);
        if (s) { self.choose(s); if (d.touch) setTimeout(function () { var h = self.hover(x, y); if (h) ctx.tooltip.show(h, x, y); }, 0); }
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
    var mine = function (e) { return document.activeElement === cv; };
    window.addEventListener('keydown', function (e) {
      if (!mine(e)) return;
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
    var ctx = this.ctx, self = this;
    var cols = function (t) { return t ? t.columns : {}; };
    var A = cols(ctx.table('dataset:areas')), L = cols(ctx.table('dataset:lifts')), S = cols(ctx.table('dataset:state')), R = cols(ctx.table('dataset:relief'));
    this.areas = []; this.byArea = {};
    (A.area || []).forEach(function (nm, i) {
      var o = { area: String(nm), lat: +A.lat[i], lon: +A.lon[i], n: +A.n[i], x0: +A.x0[i], z0: +A.z0[i], dx: +A.dx[i], hs: String(A.h[i]).split(' ').map(Number),
        summit: +A.summit[i], base: +A.base[i], count: +A.lifts[i], lifts: [] };
      o.cx = o.x0 + o.dx * (o.n - 1) / 2; o.cz = o.z0 + o.dx * (o.n - 1) / 2;
      self.areas.push(o); self.byArea[o.area] = o;
    });
    this.lifts = []; this.byId = {};
    (L.id || []).forEach(function (id, i) {
      var pts = String(L.pts[i]).split(' ').map(function (q) { var k = q.split(','); return [+k[0], +k[2], +k[1]]; });
      var o = { id: String(id), area: String(L.area[i] || ''), name: String(L.name[i] || ''), kind: String(L.kind[i]), length: +L.length[i], vertical: +L.vertical[i], pts: pts };
      self.lifts.push(o); self.byId[o.id] = o;
      if (self.byArea[o.area]) self.byArea[o.area].lifts.push(o);
    });
    // the state: a slab, plus every lift (also those outside named areas) as a dot
    var x0 = Infinity, x1 = -Infinity, z0 = Infinity, z1 = -Infinity, top = [], side = [];
    (S.ring || []).forEach(function (ring) {
      var pts = String(ring).split(' ').map(function (q) { var k = q.split(','); return [+k[0], +k[1]]; });
      if (pts.length > 2 && pts[0][0] === pts[pts.length - 1][0] && pts[0][1] === pts[pts.length - 1][1]) pts.pop();
      var area = 0;
      for (var i = 0; i < pts.length; i++) { var a = pts[i], b = pts[(i + 1) % pts.length]; area += a[0] * b[1] - b[0] * a[1]; x0 = Math.min(x0, a[0]); x1 = Math.max(x1, a[0]); z0 = Math.min(z0, a[1]); z1 = Math.max(z1, a[1]); }
      if (area > 0) pts.reverse();
      self.earcut(pts).forEach(function (t) { t.forEach(function (p) { top.push(p[0], 0, p[1], 0, 1, 0); }); });
      for (var j = 0; j < pts.length; j++) {
        var p0 = pts[j], p1 = pts[(j + 1) % pts.length], ex = p1[0] - p0[0], ez = p1[1] - p0[1], l = Math.hypot(ex, ez) || 1, nx = ez / l, nz = -ex / l, d = -2500;
        side.push(p0[0], d, p0[1], nx, 0, nz, p1[0], d, p1[1], nx, 0, nz, p1[0], 0, p1[1], nx, 0, nz, p0[0], d, p0[1], nx, 0, nz, p1[0], 0, p1[1], nx, 0, nz, p0[0], 0, p0[1], nx, 0, nz);
      }
    });
    this.stateTop = T.mesh.single(ctx, top); this.stateSide = T.mesh.single(ctx, side);
    // relief: one mesh per height band, so it reads like a map's layer tints
    var rows = [], rx0 = 0, rz0 = 0, rdx = 3000;
    (R.r || []).forEach(function (r, i) { rows[+r] = String(R.h[i]).split(' ').map(Number); if (+r === 0) { rx0 = +R.x0[i]; rz0 = +R.z[i]; rdx = +R.dx[i]; } });
    this.relief = { rows: rows, x0: rx0, z0: rz0, dx: rdx };
    var RB = [150, 300, 500, 750, 1e9], bands = RB.map(function () { return []; });
    var tri = function (a, b, c) {
      var ux = b[0] - a[0], uy = b[1] - a[1], uz = b[2] - a[2], vx = c[0] - a[0], vy = c[1] - a[1], vz = c[2] - a[2];
      var nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx, l = Math.hypot(nx, ny, nz) || 1; if (ny < 0) { nx = -nx; ny = -ny; nz = -nz; }
      var m = (a[1] + b[1] + c[1]) / 3 / RV, k = 0; while (m > RB[k]) k++;
      [a, b, c].forEach(function (p) { bands[k].push(p[0], p[1], p[2], nx / l, ny / l, nz / l); });
    };
    for (var r = 0; r < rows.length - 1; r++) for (var c = 0; c < rows[r].length - 1; c++) {
      var P = function (rr, cc) { var h = rows[rr][cc]; return h < -9000 ? null : [rx0 + cc * rdx, h * RV, rz0 + rr * rdx]; };
      var a = P(r, c), b = P(r, c + 1), d = P(r + 1, c), e = P(r + 1, c + 1);
      if (a && d && e) tri(a, d, e); if (a && e && b) tri(a, e, b);
    }
    this.reliefBands = bands.map(function (g) { return T.mesh.single(ctx, g); });
    this.extent = { x0: x0, x1: x1, z0: z0, z1: z1 };
    this.terrains = {};
    this.areas.forEach(function (o) { o.y = self.reliefAt(o.cx, o.cz); });
  },
  reliefAt: function (x, z) {
    var R = this.relief, c = (x - R.x0) / R.dx, r = (z - R.z0) / R.dx, r0 = Math.floor(r), c0 = Math.floor(c), best = 0;
    [[0, 0], [0, 1], [1, 0], [1, 1]].forEach(function (k) { var row = R.rows[r0 + k[0]]; var h = row ? row[c0 + k[1]] : -9999; if (h > best) best = h; });
    return best * RV;
  },

  // An area's mountain: its terrain grid as a lit mesh, its lifts as cables.
  build: function (o) {
    if (this.terrains[o.area]) return this.terrains[o.area];
    var ctx = this.ctx, n = o.n, dx = o.dx, H = o.hs, base = o.base - 40;
    var h = function (r, c) { r = Math.max(0, Math.min(n - 1, r)); c = Math.max(0, Math.min(n - 1, c)); return (H[r * n + c] - base) * VX; };
    var top = 0; for (var q = 0; q < H.length; q++) top = Math.max(top, (H[q] - base) * VX);
    var g = [], skirt = [], minor = [], major = [];
    var V = function (r, c, out) { var gx = h(r, c + 1) - h(r, c - 1), gz = h(r + 1, c) - h(r - 1, c), l = Math.hypot(gx, 2 * dx, gz); out.push(o.x0 + c * dx, h(r, c), o.z0 + r * dx, -gx / l, 2 * dx / l, -gz / l); };
    // contours every 20 m of real height (every 100 m bolder), traced triangle by triangle
    var STEP = 20, lift = 1.5;
    var P3 = function (r, c) { return [o.x0 + c * dx, h(r, c), o.z0 + r * dx, H[r * n + c]]; };
    var trace = function (a, b, c3) {
      var lo = Math.min(a[3], b[3], c3[3]), hi = Math.max(a[3], b[3], c3[3]);
      for (var lv = Math.ceil(lo / STEP) * STEP; lv < hi; lv += STEP) {
        var pts = [];
        [[a, b], [b, c3], [c3, a]].forEach(function (e) {
          var p = e[0], q = e[1];
          if ((p[3] < lv) !== (q[3] < lv)) { var f = (lv - p[3]) / (q[3] - p[3]); pts.push(p[0] + (q[0] - p[0]) * f, p[1] + (q[1] - p[1]) * f + lift, p[2] + (q[2] - p[2]) * f); }
        });
        if (pts.length === 6) Array.prototype.push.apply(lv % 100 === 0 ? major : minor, pts);
      }
    };
    for (var r = 0; r < n - 1; r++) for (var c = 0; c < n - 1; c++) {
      V(r, c, g); V(r + 1, c, g); V(r + 1, c + 1, g); V(r, c, g); V(r + 1, c + 1, g); V(r, c + 1, g);
      trace(P3(r, c), P3(r + 1, c), P3(r + 1, c + 1)); trace(P3(r, c), P3(r + 1, c + 1), P3(r, c + 1));
    }
    // a skirt down to the floor, so the block of ground reads as a model
    var edge = function (r0, c0, r1, c1, nx, nz) {
      var a = [o.x0 + c0 * dx, h(r0, c0), o.z0 + r0 * dx], b = [o.x0 + c1 * dx, h(r1, c1), o.z0 + r1 * dx], f = -60;
      skirt.push(a[0], f, a[2], nx, 0, nz, b[0], f, b[2], nx, 0, nz, b[0], b[1], b[2], nx, 0, nz, a[0], f, a[2], nx, 0, nz, b[0], b[1], b[2], nx, 0, nz, a[0], a[1], a[2], nx, 0, nz);
    };
    for (var k = 0; k < n - 1; k++) { edge(n - 1, k, n - 1, k + 1, 0, 1); edge(0, k + 1, 0, k, 0, -1); edge(k + 1, 0, k, 0, -1, 0); edge(k, n - 1, k + 1, n - 1, 1, 0); }
    // lifts: the cable as a strip of short segments draped over the ground
    // (chairs and gondolas ride 12 m up on pylons; surface lifts and carpets lie on it)
    var self = this, cables = {}, pylons = {};
    o.lifts.forEach(function (L) {
      var up = L.kind === 'chair' || L.kind === 'gondola' ? 12 : 1.5, line = [], tow = [];
      var ground = function (x, z) { return self.groundAt(o, x, z); };
      var acc = 0, next = 0;
      for (var i = 0; i < L.pts.length - 1; i++) {
        var a = L.pts[i], b = L.pts[i + 1], len = Math.hypot(b[0] - a[0], b[2] - a[2]), steps = Math.max(1, Math.ceil(len / 25));
        for (var s = 0; s <= steps; s++) {
          var f = s / steps, x = a[0] + (b[0] - a[0]) * f, z = a[2] + (b[2] - a[2]) * f, y = ground(x, z) + up;
          if (!(i > 0 && s === 0)) line.push([x, y, z]);
          var d = acc + len * f;
          if (up > 5 && d >= next) { tow.push([x, ground(x, z), z]); next = d + 110; }
        }
        acc += len;
      }
      cables[L.id] = line; pylons[L.id] = tow;
    });
    var t = { ground: T.mesh.single(ctx, g), minor: T.lines(ctx), major: T.lines(ctx), skirt: T.mesh.single(ctx, skirt), cables: cables, pylons: pylons, key: null, span: dx * (n - 1) };
    t.minor.set(minor); t.major.set(major);
    this.terrains[o.area] = t;
    return t;
  },
  groundAt: function (o, x, z) {
    var n = o.n, c = (x - o.x0) / o.dx, r = (z - o.z0) / o.dx, c0 = Math.max(0, Math.min(n - 2, Math.floor(c))), r0 = Math.max(0, Math.min(n - 2, Math.floor(r))), fc = Math.max(0, Math.min(1, c - c0)), fr = Math.max(0, Math.min(1, r - r0)), H = o.hs, b = o.base - 40;
    var v = (H[r0 * n + c0] * (1 - fc) + H[r0 * n + c0 + 1] * fc) * (1 - fr) + (H[(r0 + 1) * n + c0] * (1 - fc) + H[(r0 + 1) * n + c0 + 1] * fc) * fr;
    return (v - b) * VX;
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

  palette: function () {
    var dark = !!this.ctx.theme.dark; if (this.pal && this.pal.dark === dark) return this.pal;
    return this.pal = {
      dark: dark, ink: this.ctx.theme.ink || (dark ? '#eef3f6' : '#16232d'), muted: this.ctx.theme.muted || (dark ? '#93a4b1' : '#5d6c78'),
      state: dark ? '#1d2a35' : '#eaf0f2', side: dark ? '#0f1821' : '#b9c5ce', snow: dark ? '#c9d3dc' : '#fbfcfd', rock: dark ? '#4a5866' : '#e6ebef',
      lit: dark ? '#36e08a' : '#0f9d58',
      relief: dark ? ['#1d2a35', '#24333f', '#2c3d4b', '#364a5a', '#c9d4dd'] : ['#eaf0f2', '#dbe4e8', '#c8d5dc', '#b2c2cc', '#ffffff'],
      contour: dark ? '#8fa3b3' : '#6f8594', slope: dark ? ['#2c3b36', '#34463f', '#43554f', '#5b6c68', '#8c9a9a', '#c9d3dc'] : ['#7d9488', '#94a99d', '#b0c0b7', '#ccd7d2', '#e6ecea', '#fbfcfd'], off: dark ? '#5c6b78' : '#9aa6b0', pylon: dark ? '#7d8b97' : '#6b7883',
    };
  },
  stackPose: function () { return this.homePose(); },
  focusPose: function (o) {
    var span = o.dx * (o.n - 1), mid = (o.summit - o.base) * VX * 0.4;
    var cw = this.ctx.canvas.clientWidth || 900, padR = +(this.ctx.params || {}).padRight || 0, padB = +(this.ctx.params || {}).padBottom || 0;
    var p = { target: [o.cx, mid, o.cz], distance: span * Math.max(2.1, 2.1 * (this.ctx.canvas.clientHeight || 600) / Math.max(250, cw - padR)), yaw: this.cam ? this.cam.pose.yaw : -0.4, pitch: 0.55 };
    // keep the mountain clear of the page's card: as if dragged left by half of it (up by half on a phone)
    if (padR || padB) this.panP(p, -padR / 4, -padB / 3);
    return p;
  },
  choose: function (o) {
    this.focus = o; this.setMoved(false);
    if (o) this.build(o);
    this.cam.flyTo(o ? this.focusPose(o) : (this.home = this.homePose()), 2200);
    this.ctx.emit('picked', { area: o ? o.area : null });
  },
  near: function (x, y) {
    var M = this.cam.matrices(), best = null, bd = 28, self = this, S = this.stackScale();
    if (this.focus) return null;
    this.areas.forEach(function (o) {
      [o.y, o.y + o.count * S.h * 0.5, o.y + o.count * S.h].forEach(function (hh) {
        var p = self.cam.project([o.cx, hh, o.cz], M); if (!p) return;
        var d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = o; }
      });
    });
    return best;
  },
  stackScale: function () { var d = this.cam.pose.distance; return { w: Math.max(1500, d * 0.0065), h: Math.max(900, d * 0.0042) }; },

  frame: function (now) {
    var ctx = this.ctx, P = ctx.params || {};
    if (P.nudge && P.nudge !== this.lastNudge) {
      var firstNudge = this.lastNudge == null, cmd = String(P.nudge).split(':')[0];
      this.lastNudge = P.nudge;
      if (!firstNudge) { if (/\+$/.test(cmd)) this.hold(cmd.slice(0, -1), true); else if (/-$/.test(cmd)) this.hold(cmd.slice(0, -1), false); else this.nudge(cmd); }
    }
    if (this.lastNudge == null) this.lastNudge = P.nudge || '';
    var dtS = this.lastT == null ? 0 : Math.min(0.05, Math.max(0, (now - this.lastT) / 1000));
    this.lastT = now; this.drive(dtS); this.cursor();
    var self = this;
    if (!this.sent) {
      this.sent = true;
      ctx.emit('index', { areas: this.areas.map(function (o) { return { area: o.area, lat: o.lat, lon: o.lon, lifts: o.count, summit: o.summit, base: o.base }; }),
        lifts: this.lifts.map(function (L) { return { id: L.id, area: L.area, name: L.name, kind: L.kind, length: L.length, vertical: L.vertical }; }) });
    }
    var cw = ctx.canvas.clientWidth, chh = ctx.canvas.clientHeight;
    if (cw !== this.lastW || chh !== this.lastH) {
      var first = this.lastW == null; this.lastW = cw; this.lastH = chh;
      if (!this.userMoved && !this.focus) { this.home = this.homePose(); if (first) this.cam.jumpTo(this.home); else this.cam.flyTo(this.home, 600); }
    }
    var lk = String(P.lit || '');
    if (lk !== this.litKey) { this.litKey = lk; this.litSet = {}; lk.split(',').forEach(function (id) { if (id) self.litSet[id] = true; }); this.areas.forEach(function (o) { o.lit = o.lifts.filter(function (L) { return self.litSet[L.id]; }).length; }); for (var k in this.terrains) this.terrains[k].key = null; }
    var pk = String(P.pick || '');
    if (pk !== this.pickKey) {
      var firstPick = this.pickKey == null; this.pickKey = pk;
      var o0 = this.byArea[pk] || null;
      if (!(firstPick && !o0) && o0 !== this.focus) this.choose(o0);
    }
    var C = this.palette(), M = this.cam.step().matrices(), dist = this.cam.pose.distance, light = [-0.4, 0.85, 0.35];
    ctx.clear([0, 0, 0, 0]);
    var near = dist < 60000;
    if (!near) {
      this.stateTop.draw(M, { color: C.state, light: [0, 1, 0] });
      this.stateSide.draw(M, { color: C.side, light: light });
      this.reliefBands.forEach(function (b, i) { b.draw(M, { color: C.relief[i], light: light }); });
      // one block per lift, lit ones at the bottom of the stack
      var S = this.stackScale();
      this.areas.forEach(function (o) {
        for (var i = 0; i < o.count; i++) {
          var on = i < (o.lit || 0);
          self.block.draw(M, { at: [o.cx, o.y + (i + 0.5) * S.h, o.cz], scale: [S.w, S.h * 0.78, S.w], color: on ? C.lit : C.off, light: light, glow: on ? 0.35 : 0 });
        }
      });
    }
    // the picked mountain (and, close up, any built neighbour)
    var o = this.focus;
    if (o && dist < 120000) {
      var t = this.build(o);
      t.ground.draw(M, { color: C.snow, light: light });
      t.minor.draw(M, C.contour, 0.35); t.major.draw(M, C.contour, 0.75);
      t.skirt.draw(M, { color: C.rock, light: light });
      if (t.key !== this.litKey) {
        var on = [], off = [], w = Math.max(4, t.span / 450);
        o.lifts.forEach(function (L) {
          var line = t.cables[L.id], out = self.litSet[L.id] ? on : off;
          for (var i = 0; i < line.length - 1; i++) {
            var a = line[i], b = line[i + 1], ex = b[0] - a[0], ez = b[2] - a[2], l = Math.hypot(ex, ez) || 1, px = -ez / l * w / 2, pz = ex / l * w / 2;
            // a flat ribbon and an upright one, so the cable reads from any angle
            out.push(a[0] - px, a[1], a[2] - pz, 0, 1, 0, b[0] - px, b[1], b[2] - pz, 0, 1, 0, b[0] + px, b[1], b[2] + pz, 0, 1, 0, a[0] - px, a[1], a[2] - pz, 0, 1, 0, b[0] + px, b[1], b[2] + pz, 0, 1, 0, a[0] + px, a[1], a[2] + pz, 0, 1, 0);
            out.push(a[0], a[1] - w / 2, a[2], -pz, 0, px, b[0], b[1] - w / 2, b[2], -pz, 0, px, b[0], b[1] + w / 2, b[2], -pz, 0, px, a[0], a[1] - w / 2, a[2], -pz, 0, px, b[0], b[1] + w / 2, b[2], -pz, 0, px, a[0], a[1] + w / 2, a[2], -pz, 0, px);
          }
        });
        t.offMesh = T.mesh.single(ctx, off); t.onMesh = T.mesh.single(ctx, on); t.key = this.litKey;
      }
      t.offMesh.draw(M, { color: C.off, light: [0, 1, 0] }); t.onMesh.draw(M, { color: C.lit, light: [0, 1, 0], glow: 0.5 });
      o.lifts.forEach(function (L) {
        var lit = !!self.litSet[L.id];
        t.pylons[L.id].forEach(function (p) { self.pylon.draw(M, { at: [p[0], p[1] + 6, p[2]], scale: [3.2, 12, 3.2], color: lit ? C.lit : C.pylon, light: light }); });
        var a = t.cables[L.id][0], b = t.cables[L.id][t.cables[L.id].length - 1];
        [a, b].forEach(function (q) { self.block.draw(M, { at: [q[0], q[1] - 4, q[2]], scale: [16, 14, 16], color: lit ? C.lit : C.pylon, light: light }); });
      });
    }
    this.labels(M, C);
  },

  labels: function (M, C) {
    var items = [], self = this, esc = F.escape, dist = this.cam.pose.distance, o = this.focus;
    if (o && dist < 60000) {
      o.lifts.forEach(function (L) {
        if (!L.name) return;
        var line = self.build(o).cables[L.id], top = line[0][1] > line[line.length - 1][1] ? line[0] : line[line.length - 1];
        var lit = !!self.litSet[L.id];
        items.push({ p: [top[0], top[1] + 20, top[2]], html: (lit ? '<b>' : '') + esc(L.name) + (lit ? '</b>' : ''), color: lit ? C.lit : C.muted, size: 11.5, lead: true });
      });
    } else {
      var S = this.stackScale(), narrow = (this.ctx.canvas.clientWidth || 900) < 560;
      var ranked = this.areas.slice().sort(function (a, b) { return (b.lit || 0) - (a.lit || 0) || b.count - a.count; });
      ranked.slice(0, narrow ? 8 : 13).forEach(function (a) {
        items.push({ p: [a.cx, a.y + a.count * S.h + S.h * 0.6, a.cz], html: '<b>' + esc(a.area) + '</b> ' + (a.lit || 0) + '/' + a.count, color: a.lit ? C.lit : C.ink, size: 11.5, lead: true });
      });
    }
    this.ctx.labels3d(items, M);
  },

  hover: function (x, y) {
    if (x == null) return null;
    var esc = F.escape, ft = function (m) { return Math.round(m * 3.281).toLocaleString('en-US') + ' ft'; };
    if (!this.focus) {
      var o = this.near(x, y); if (!o) return null;
      return '<b>' + esc(o.area) + '</b><br>' + (o.lit || 0) + ' of ' + o.count + ' mapped lifts have their permit posted<br><span style="opacity:.75">Lift-served vertical ' + ft(o.summit - o.base) + '</span>';
    }
    // close up: the nearest lift's cable
    var M = this.cam.matrices(), best = null, bd = 16, self = this, t = this.build(this.focus);
    this.focus.lifts.forEach(function (L) {
      t.cables[L.id].forEach(function (q, i) { if (i % 3) return; var p = self.cam.project(q, M); if (!p) return; var d = Math.hypot(p[0] - x, p[1] - y); if (d < bd) { bd = d; best = L; } });
    });
    if (!best) return null;
    var kinds = { chair: 'Chairlift', gondola: 'Gondola', surface: 'Surface lift', carpet: 'Carpet' };
    return '<b>' + esc(best.name || kinds[best.kind]) + '</b><br>' + kinds[best.kind] + ' · ' + ft(best.length) + ' long · climbs ' + ft(best.vertical) +
      '<br>' + (this.litSet[best.id] ? '<b>Permit posted</b> for this season' : 'No permit posted yet');
  },
});
