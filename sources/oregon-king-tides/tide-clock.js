// King tides on the Oregon coast, 22–26 December 2026: a tide clock.
// The coast in 3D (land and seafloor, banded like a chart), and at each NOAA
// tide station a glass gauge whose water rises and falls with the predicted
// tide at the page's chosen moment. A gauge glows coral inside a photo window:
// the hour either side of a daylight high tide.
//
// Data: the view's rows are the stations, north to south (id, name, place,
// lat, lon, gauge yes|no, kind, peak, peak_t, series, events, windows, sun).
// Times are minutes after 00:00 PST on 22 December. series: the predicted
// level in feet above MLLW every 10 minutes (721 values). events "t:ft:H|L".
// windows "start:end:peak_t:ft". sun "sunrise:sunset" per day.
// Dataset terrain: rows of heights in metres on a 1.5 km grid (x0, z, dx, h).
// Params: t (minutes), pick (a station id, or empty for the whole coast).

var T = vizkit.three, F = vizkit.format;
var FT = 2300;          // metres of gauge per foot of tide
var VX = 3;             // land drawn 3x taller than it is (said on the page)

vizkit.define({
  maxDpr: 1.5,
  params: {
    t: { value: 3600, min: 0, max: 7200, step: 10, label: 'Minutes after midnight PST on 22 December 2026' },
    pick: { value: '', label: 'A NOAA station id to fly to (empty: the whole coast)' },
    dragMode: { value: 'rotate', options: ['rotate', 'pan'], label: 'What a one-finger or mouse drag does' },
    hold: { value: false, label: 'True while the page holds Space: a drag does the other thing' },
    nudge: { value: '', label: 'A button press from the page, as "<move>:<n>": left, right, up, down, in, out, turnLeft, turnRight, reset' },
  },
  events: {
    stations: 'every station, once: {stations: [{id, name, place, gauge, peak, peakT, series, events [[t, ft, type]], windows [[start, end, peakT, ft]], sun [[rise, set]]}], step, start}',
    clock: 'the moment shown: {t, daylight, levels: [{id, ft, rising, inWindow}]}',
    picked: 'the station the camera went to (a click on a gauge or the pick param): {id} or {id: null}',
    moved: 'whether the reader has moved the camera: {moved}',
    dragmode: 'what a drag does now: {mode}',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('tide-clock needs WebGL2');
    this.lat0 = 44.1; this.lon0 = -124.0;
    this.kx = 111320 * Math.cos(this.lat0 * Math.PI / 180); this.ky = 110574;
    this.read();
    this.terrain();
    this.home = this.homePose();
    this.cam = T.orbit(ctx, this.home, { interactive: false, fov: 30, minPitch: 0.1, maxPitch: 1.5, minDistance: 8000, maxDistance: 1400000, near: 500, far: 3000000 });
    this.cam.forState('coast', this.home, { ms: 1400 });
    var self = this;
    ctx.onHover(function (x, y) { return self.hover(x, y); });
    this.controls(ctx);
    this.tube = T.mesh.single(ctx, T.geometry.frustum(0, 1, 1, 1, { seg: 28, cap: true }));
    this.ring = T.mesh.single(ctx, T.geometry.frustum(0, 1, 1, 1, { seg: 28, cap: false }));
    this.base = T.mesh.single(ctx, T.geometry.frustum(0, 1.5, 1, 1.15, { seg: 28, cap: true }));
    this.ticks = T.lines(ctx);
    var seg = [], R = 1.04;
    this.st.forEach(function (s) {
      for (var f = 0; f <= 12; f += 1) {
        var y = (f + 2) * FT, w = f % 2 ? 0.5 : 1;
        for (var k = 0; k < 2; k++) {
          var a = (k ? 1 : -1) * Math.PI / 2 - 0.5;
          seg.push(s.x + Math.cos(a) * s.r * R, y, s.z + Math.sin(a) * s.r * R, s.x + Math.cos(a + 0.35 * w) * s.r * R, y, s.z + Math.sin(a + 0.35 * w) * s.r * R);
        }
      }
    });
    this.ticks.set(seg);
  },
  xz: function (la, lo) { return [(lo - this.lon0) * this.kx, -(la - this.lat0) * this.ky]; },
  homePose: function () {
    var cv = this.ctx.canvas, w = cv.clientWidth || 900, h = cv.clientHeight || 600, a = w / h;
    // wide: from the sea, south-west, the coast running away to the north;
    // tall: higher and from the south, so the whole coast fits the column.
    if (a >= 1.05) return { target: [-6000, 9000, 6000], distance: 880000 / Math.min(1.25, a * 0.7), yaw: -1.3, pitch: 0.4 };
    return { target: [-10000, 0, 26000], distance: 640000 / Math.max(0.62, a), yaw: -0.42, pitch: 0.62 };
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
  zoomP: function (p, f) { p.distance = Math.max(8000, Math.min(1400000, p.distance * f)); },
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
    // the stations come as a plain table: every column exactly as prepared
    var tb = this.ctx.table('dataset:stations'), C = tb ? tb.columns : {}, n = C.id ? C.id.length : 0, S = [], self = this;
    var nums = function (s) { return String(s || '').split(' ').filter(Boolean).map(Number); };
    var parts = function (s) { return String(s || '').split(' ').filter(Boolean).map(function (p) { return p.split(':').map(function (q) { return isNaN(+q) ? q : +q; }); }); };
    for (var i = 0; i < n; i++) {
      var la = +C.lat[i], lo = +C.lon[i], p = this.xz(la, lo), g = C.gauge[i];
      S.push({ id: String(C.id[i]), name: String(C.name[i]), place: String(C.place[i]), gauge: g === true || g === 'yes' || g === 'true',
        lat: la, lon: lo, x0: p[0], x: p[0], z: p[1], r: 5200, peak: +C.peak[i], peakT: +C.peak_t[i],
        series: nums(C.series[i]), events: parts(C.events[i]), windows: parts(C.windows[i]), sun: parts(C.sun[i]) });
    }
    // set each gauge just offshore of its station (west, in the sea)
    this.st = S; this.byId = {};
    S.forEach(function (s) { self.byId[s.id] = s; });
  },
  level: function (s, t) {
    var k = t / 10, i = Math.max(0, Math.min(s.series.length - 2, Math.floor(k))), f = k - i;
    return s.series[i] * (1 - f) + s.series[i + 1] * f;
  },
  daylight: function (s, t) {
    // 1 in daylight, 0 at night, easing over the 40 minutes around sunrise and sunset
    var best = 0;
    s.sun.forEach(function (d) { var a = Math.min(t - d[0], d[1] - t); best = Math.max(best, Math.max(0, Math.min(1, (a + 20) / 40))); });
    return best;
  },
  inWindow: function (s, t) { for (var i = 0; i < s.windows.length; i++) if (t >= s.windows[i][0] && t <= s.windows[i][1]) return s.windows[i]; return null; },
  nextHigh: function (s, t) { for (var i = 0; i < s.events.length; i++) if (s.events[i][2] === 'H' && s.events[i][0] >= t) return s.events[i]; return null; },

  terrain: function () {
    var ctx = this.ctx, Tb = ctx.table('dataset:terrain'), C = Tb ? Tb.columns : null;
    var rows = [], x0 = 0, dx = 1500, z0 = 0;
    (C ? C.h : []).forEach(function (h, i) { rows[+C.r[i]] = String(h).split(' ').map(Number); if (+C.r[i] === 0) { x0 = +C.x0[i]; z0 = +C.z[i]; dx = +C.dx[i]; } });
    var nz = rows.length, nx = nz ? rows[0].length : 0;
    var H = function (r, c) { var h = rows[Math.max(0, Math.min(nz - 1, r))][Math.max(0, Math.min(nx - 1, c))]; return h > 0 ? h * VX : Math.max(h, -3000) * 1.2; };
    // bands, deep sea to high ground (metres, before exaggeration)
    var B = [-1e9, -1500, -500, -150, -40, 0, 40, 250, 550, 900];
    this.bandsAt = B;
    var buf = B.map(function () { return []; });
    var nrm = function (r, c) { var gx = H(r, c + 1) - H(r, c - 1), gz = H(r + 1, c) - H(r - 1, c), l = Math.hypot(gx, 2 * dx, gz); return [-gx / l, 2 * dx / l, -gz / l]; };
    var V = function (r, c, out) { var n = nrm(r, c); out.push(x0 + c * dx, H(r, c), z0 + r * dx, n[0], n[1], n[2]); };
    for (var r = 0; r < nz - 1; r++) for (var c = 0; c < nx - 1; c++) {
      var m = (rows[r][c] + rows[r][c + 1] + rows[r + 1][c] + rows[r + 1][c + 1]) / 4;
      // a cell on the shoreline takes the land colour if any corner is land
      if (m <= 0 && Math.max(rows[r][c], rows[r][c + 1], rows[r + 1][c], rows[r + 1][c + 1]) > 8) m = 1;
      var b = 0; for (var k = B.length - 1; k >= 0; k--) if (m >= B[k]) { b = k; break; }
      var o = buf[b];
      V(r, c, o); V(r + 1, c, o); V(r + 1, c + 1, o);
      V(r, c, o); V(r + 1, c + 1, o); V(r, c + 1, o);
    }
    this.bands = buf.map(function (g) { return g.length ? T.mesh.single(ctx, g) : null; });
    this.extent = { x0: x0, x1: x0 + (nx - 1) * dx, z0: z0, z1: z0 + (nz - 1) * dx };
    // stand each gauge in the open sea just off its station: walk west along
    // its row until the water is 20 m deep, then a little further
    this.st.forEach(function (s) {
      var r = Math.max(0, Math.min(nz - 1, Math.round((s.z - z0) / dx))), c = Math.max(0, Math.min(nx - 1, Math.round((s.x0 - x0) / dx)));
      while (c > 0 && !(rows[r][c] < -20)) c--;
      s.x = x0 + c * dx - 4500;
    });
    // the sea surface: one flat sheet just above zero, faintly see-through
    var E = this.extent, y = 30;
    this.sea = T.mesh.single(ctx, [E.x0, y, E.z0, 0, 1, 0, E.x0, y, E.z1, 0, 1, 0, E.x1, y, E.z1, 0, 1, 0, E.x0, y, E.z0, 0, 1, 0, E.x1, y, E.z1, 0, 1, 0, E.x1, y, E.z0, 0, 1, 0]);
  },

  palette: function (night) {
    var dark = !!this.ctx.theme.dark;
    var L = dark
      ? ['#06212e', '#0a2d3d', '#0f3b4d', '#16505f', '#1f6670', '#8c7b5a', '#4d6448', '#3f5640', '#354a38', '#2e4032']
      : ['#3d6f8a', '#5a8ba3', '#7fa9bb', '#a6c8d0', '#c9e2e0', '#eadfc6', '#bccba5', '#9bb38c', '#7f9a76', '#6a8463'];
    var mix = function (hex, to, f) {
      var a = parseInt(hex.slice(1), 16), b = parseInt(to.slice(1), 16), o = '#';
      [16, 8, 0].forEach(function (s) { var x = Math.round(((a >> s) & 255) * (1 - f) + ((b >> s) & 255) * f); o += (x < 16 ? '0' : '') + x.toString(16); });
      return o;
    };
    var nk = dark ? '#020a10' : '#1b2a3f', nf = night * (dark ? 0.45 : 0.42);
    return {
      dark: dark, mix: mix,
      bands: L.map(function (c) { return mix(c, nk, nf); }),
      sea: mix(dark ? '#1d6f80' : '#6fb2c2', nk, nf),
      glass: dark ? '#cfe9ee' : '#ffffff', water: dark ? '#4fd1bd' : '#0f8f84', rim: dark ? '#9fb8bf' : '#47636d',
      photo: dark ? '#ff8a6b' : '#e4572e', peak: dark ? '#ffd166' : '#c98a00',
      ink: this.ctx.theme.ink || (dark ? '#e6f1ef' : '#12303a'), muted: this.ctx.theme.muted || (dark ? '#9db4b5' : '#4f6a70'),
    };
  },

  focusPose: function (s) { return { target: [s.x + 6000, 5 * FT, s.z], distance: 250000, yaw: -1.1, pitch: 0.4 }; },
  choose: function (s) {
    var id = s ? s.id : null;
    this.focus = s; this.setMoved(false);
    this.cam.flyTo(s ? this.focusPose(s) : (this.home = this.homePose()), 1800);
    this.ctx.emit('picked', { id: id });
  },
  near: function (x, y) {
    var M = this.cam.matrices(), best = null, bd = 26, self = this;
    this.st.forEach(function (s) {
      var lv = self.level(s, self.tNow || 0);
      [0, (lv + 2) * FT, 14 * FT].forEach(function (h) {
        var p = self.cam.project([s.x, h, s.z], M); if (!p) return;
        var dd = Math.hypot(p[0] - x, p[1] - y); if (dd < bd) { bd = dd; best = s; }
      });
    });
    return best;
  },

  clock: function (t) {
    var self = this;
    return { t: t, daylight: this.daylight(this.byId['9435380'] || this.st[0], t) > 0.5,
      levels: this.st.map(function (s) { var a = self.level(s, t), b = self.level(s, t + 10); return { id: s.id, ft: Math.round(a * 10) / 10, rising: b > a, inWindow: !!self.inWindow(s, t) }; }) };
  },

  frame: function (now) {
    var ctx = this.ctx, P = ctx.params || {};
    if (P.nudge && P.nudge !== this.lastNudge) {
      var firstNudge = this.lastNudge == null, cmd = String(P.nudge).split(':')[0];
      this.lastNudge = P.nudge;
      if (!firstNudge) { if (/\+$/.test(cmd)) this.hold(cmd.slice(0, -1), true); else if (/-$/.test(cmd)) this.hold(cmd.slice(0, -1), false); else this.nudge(cmd); }
    }
    if (this.lastNudge == null) this.lastNudge = P.nudge || '';
    var dtS = this.lastT == null ? 0 : Math.min(0.05, Math.max(0, (now - this.lastT) / 1000));
    this.lastT = now;
    this.drive(dtS);
    this.cursor();
    var self = this;
    if (!this.sent) {
      this.sent = true;
      ctx.emit('stations', { step: 10, start: '2026-12-22T00:00:00-08:00', stations: this.st.map(function (s) {
        return { id: s.id, name: s.name, place: s.place, gauge: s.gauge, peak: s.peak, peakT: s.peakT, series: s.series, events: s.events, windows: s.windows, sun: s.sun };
      }) });
    }
    var cw = ctx.canvas.clientWidth, chh = ctx.canvas.clientHeight;
    if (cw !== this.lastW || chh !== this.lastH) {
      var first = this.lastW == null;
      this.lastW = cw; this.lastH = chh;
      if (!this.userMoved && !this.focus) { this.home = this.homePose(); if (first) this.cam.jumpTo(this.home); else this.cam.flyTo(this.home, 600); }
    }
    var pk = String(P.pick || '');
    if (pk !== this.pickKey) {
      var firstPick = this.pickKey == null;
      this.pickKey = pk;
      var s0 = this.byId[pk] || null;
      if (!(firstPick && !s0) && s0 !== this.focus) this.choose(s0);
    }
    var t = Math.max(0, Math.min(7200, +P.t || 0));
    this.tNow = t;
    if (t !== this.lastClock) { this.lastClock = t; ctx.emit('clock', this.clock(t)); }

    var ref = this.byId['9435380'] || this.st[0], day = this.daylight(ref, t), C = this.palette(1 - day);
    var M = this.cam.step().matrices();
    ctx.clear([0, 0, 0, 0]);
    var light = [-0.55, 0.75, 0.25];
    this.bands.forEach(function (m, i) { if (m) m.draw(M, { color: C.bands[i], light: light }); });
    this.sea.draw(M, { color: C.sea, alpha: 0.28, light: [0, 1, 0] });
    var pulse = 0.5 + 0.5 * Math.sin(now / 380);
    this.st.forEach(function (s) {
      var lv = self.level(s, t), w = self.inWindow(s, t), top = 14 * FT, hgt = Math.max(0.05, (lv + 2) * FT);
      self.base.draw(M, { at: [s.x, -1200, s.z], scale: [s.r * 1.25, 1200, s.r * 1.25], color: C.rim, light: light });
      // water, rising and falling
      self.tube.draw(M, { at: [s.x, 0, s.z], scale: [s.r * 0.86, hgt, s.r * 0.86], color: C.water, light: light });
      // the week's highest tide here: a gold ring on the glass
      self.ring.draw(M, { at: [s.x, (s.peak + 2) * FT - 260, s.z], scale: [s.r * 1.06, 520, s.r * 1.06], color: C.peak, light: light });
      // the rim of the glass
      self.ring.draw(M, { at: [s.x, top - 300, s.z], scale: [s.r * 1.03, 300, s.r * 1.03], color: w ? C.photo : C.rim, light: light });
      // the glass, on top of the water; it glows coral in a photo window
      self.tube.draw(M, { at: [s.x, 0, s.z], scale: [s.r, top, s.r], color: w ? C.photo : C.glass, alpha: w ? 0.24 + 0.12 * pulse : 0.3, light: light, glow: w ? 0.5 : 0 });
    });
    this.ticks.draw(M, C.rim, 0.85);
    this.labels(M, C, t);
  },

  labels: function (M, C, t) {
    var items = [], self = this, esc = F.escape, dist = this.cam.pose.distance;
    var narrow = (this.ctx.canvas.clientWidth || 900) < 560;
    this.st.forEach(function (s, i) {
      var lv = self.level(s, t), w = self.inWindow(s, t), picked = self.focus === s;
      if (narrow && !picked && dist > 300000 && i % 2) return;
      var html = '<b>' + esc(s.name) + '</b> ' + lv.toFixed(1) + ' ft' + (w ? ' <span style="color:' + C.photo + '">●</span>' : '');
      items.push({ p: [s.x, 14.6 * FT, s.z], html: html, color: picked ? C.water : C.ink, size: picked ? 14 : 12, lead: true });
    });
    this.ctx.labels3d(items, M);
  },

  hover: function (x, y) {
    if (x == null) return null;
    var s = this.near(x, y); if (!s) return null;
    var t = this.tNow || 0, lv = this.level(s, t), rising = this.level(s, t + 10) > lv, w = this.inWindow(s, t), nh = this.nextHigh(s, t);
    var hm = function (m) { var d = new Date(Date.UTC(2026, 11, 22, 8, 0) + m * 60000); return d.toLocaleString('en-US', { timeZone: 'America/Los_Angeles', weekday: 'short', hour: 'numeric', minute: '2-digit' }); };
    var esc = F.escape;
    return '<b>' + esc(s.name) + '</b> · ' + esc(s.place) + '<br>' + lv.toFixed(1) + ' ft above lowest low water, ' + (rising ? 'rising' : 'falling') +
      (w ? '<br><b>Photo window now</b>, high tide ' + w[3].toFixed(1) + ' ft at ' + hm(w[2]) : nh ? '<br>Next high: ' + nh[1].toFixed(1) + ' ft, ' + hm(nh[0]) : '') +
      '<br><span style="opacity:.75">Highest this week: ' + s.peak.toFixed(1) + ' ft, ' + hm(s.peakT) + '</span>';
  },
});
