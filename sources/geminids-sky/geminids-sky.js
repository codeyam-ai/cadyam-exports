// Your Geminids sky: the real night sky over Encinitas (or Borrego Springs,
// an International Dark Sky Community an hour and a half east) on the peak
// night of the Geminid meteor shower, 13–14 December 2026, hour by hour.
// Meteors streak out from the radiant at the rate a watcher would see there
// and then. One second of animation is one minute of sky.
// Data: the view's rows are the stars to magnitude 6.5 (HYG v4.1).
// Params: hour (18 = 6 p.m. Dec 13 … 30 = 6 a.m. Dec 14), site (home | dark),
// stack (an hour of meteors at once), look (radiant | east | south | up).

var T = vizkit.three, D = Math.PI / 180;
var SITES = {
  // Limiting magnitude: the faintest star the eye sees overhead. A coastal
  // suburb under the San Diego glow sits around Bortle 6 (about 5.3); a
  // certified dark sky community around Bortle 2–3 (about 6.5).
  home: { name: 'Encinitas', lat: 33.037, lon: -117.292, lm: 5.3, sky: [13, 19, 33], glow: [120, 92, 70], glowA: 0.5 },
  dark: { name: 'Borrego Springs', lat: 33.256, lon: -116.375, lm: 6.5, sky: [3, 5, 11], glow: [40, 44, 70], glowA: 0.25 },
};
// The Geminids (EarthSky / IMO): radiant RA 7h28m, Dec +32°; ZHR about 120
// at a peak predicted for 05:44 UTC on 14 December 2026; population index 2.6.
var RADIANT = { ra: 112.0, dec: 32.0 }, ZHR = 120, POP = 2.6;
var PEAK = Date.UTC(2026, 11, 14, 5, 44);
var R = 100;

function utcOf(hour) { return Date.UTC(2026, 11, 13, 0, 0) + (hour + 8) * 3600e3; }
function lstDeg(ms, lon) {
  var d = ms / 86400000 + 2440587.5 - 2451545.0;
  return ((280.46061837 + 360.98564736629 * d + lon) % 360 + 360) % 360;
}
function altAz(ra, dec, lat, lst) {
  var H = (lst - ra) * D, d = dec * D, p = lat * D;
  var sa = Math.sin(d) * Math.sin(p) + Math.cos(d) * Math.cos(p) * Math.cos(H);
  var alt = Math.asin(Math.max(-1, Math.min(1, sa)));
  var az = Math.atan2(Math.sin(H), Math.cos(H) * Math.sin(p) - Math.tan(d) * Math.cos(p)) + Math.PI;
  return [alt / D, az / D];
}
function dirOf(alt, az) {
  var a = alt * D, z = az * D;
  return [Math.cos(a) * Math.sin(z), Math.sin(a), -Math.cos(a) * Math.cos(z)];
}
function moon(ms) {
  var d = ms / 86400000 + 2440587.5 - 2451545.0;
  var L = 218.316 + 13.176396 * d, M = (134.963 + 13.064993 * d) * D, F = (93.272 + 13.22935 * d) * D;
  var lam = (L + 6.289 * Math.sin(M)) * D, bet = 5.128 * Math.sin(F) * D, eps = 23.439 * D;
  var ra = Math.atan2(Math.sin(lam) * Math.cos(eps) - Math.tan(bet) * Math.sin(eps), Math.cos(lam));
  var dec = Math.asin(Math.sin(bet) * Math.cos(eps) + Math.cos(bet) * Math.sin(eps) * Math.sin(lam));
  var g = (357.529 + 0.98560028 * d) * D, sun = (280.459 + 0.98564736 * d + 1.915 * Math.sin(g)) * D;
  var elong = Math.acos(Math.cos(bet) * Math.cos(lam - sun));
  return { ra: ((ra / D) + 360) % 360, dec: dec / D, illum: (1 - Math.cos(elong)) / 2 };
}
// Meteors an hour a watcher sees: ZHR × sin(radiant altitude) ×
// r^(limiting magnitude − 6.5).
function perHour(radAlt, lm, ms) {
  if (radAlt <= 0) return 0;
  // IMO's profile: ZHR = peak × 10^(−B·|days from peak|), B 0.39 before, 0.81 after.
  var days = (ms - PEAK) / 86400e3, shape = Math.pow(10, -(days < 0 ? 0.39 : 0.81) * Math.abs(days));
  return ZHR * shape * Math.sin(radAlt * D) * Math.pow(POP, lm - 6.5);
}
function label12(hour) {
  var h = ((Math.floor(hour) % 24) + 24) % 24, m = Math.round((hour - Math.floor(hour)) * 60);
  if (m === 60) { h = (h + 1) % 24; m = 0; }
  var ap = h < 12 ? 'a.m.' : 'p.m.', hh = h % 12 || 12;
  return hh + ':' + (m < 10 ? '0' : '') + m + ' ' + ap;
}
function starColor(ci) {
  var stops = [[-0.3, [170, 195, 255]], [0, [228, 236, 255]], [0.4, [252, 250, 244]], [0.8, [255, 236, 206]], [1.2, [255, 214, 168]], [2, [255, 178, 130]]];
  for (var i = 1; i < stops.length; i++) if (ci <= stops[i][0]) {
    var a = stops[i - 1], b = stops[i], t = (ci - a[0]) / (b[0] - a[0]);
    return [0, 1, 2].map(function (k) { return a[1][k] + (b[1][k] - a[1][k]) * Math.max(0, t); });
  }
  return stops[stops.length - 1][1];
}
var NAMED = ['Castor', 'Pollux', 'Betelgeuse', 'Sirius', 'Capella', 'Rigel', 'Aldebaran', 'Procyon'];

vizkit.define({
  maxDpr: 2,
  params: {
    hour: { min: 18, max: 30, step: 0.25, value: 22, label: 'Local time on the night of 13–14 December 2026 (18 = 6 p.m., 30 = 6 a.m.)' },
    site: { value: 'home', options: ['home', 'dark'], label: 'Where you watch: home = Encinitas, dark = Borrego Springs (a certified dark sky community)' },
    stack: { value: false, label: 'Stack an hour: every meteor of the past hour at once, like a composite photo' },
    look: { value: 'radiant', options: ['radiant', 'east', 'south', 'up'], label: 'Which way the view faces' },
  },
  events: {
    story: 'the numbers the page quotes: {site, hour, label, radiantAlt, perHour, perHourOther, starsVisible, moonUp, moonIllum, best: {hour, label, perHour}}',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('geminids-sky needs WebGL2');
    var data = ctx.data, n = data.rows;
    this.stars = [];
    for (var i = 0; i < n; i++) {
      this.stars.push({ ra: data.value('ra_deg', i), dec: data.value('dec_deg', i), mag: data.value('mag', i),
        ci: data.value('color_index', i), name: data.value('name', i) });
    }
    this.star = T.mesh.instanced(ctx, T.geometry.sphere(1, 6), {
      offset: new Float32Array(n * 3), scale: new Float32Array(n * 3), color: new Uint8Array(n * 4),
    });
    this.ground = T.mesh.single(ctx, T.geometry.disc(400, -0.6, 64));
    // A low ridgeline all round: smooth hills a degree or two high.
    var hill = [], hz = function (az) { var a = az * D; return 0.6 + 0.7 * Math.sin(a * 3 + 1) * Math.sin(a * 2.2) + 0.45 * Math.sin(a * 7 + 2) + 0.25 * Math.sin(a * 13) + 0.9; };
    for (var z = 0; z < 360; z += 2) {
      var p0 = dirOf(0, z), p1 = dirOf(0, z + 2), h0 = R * Math.tan(hz(z) * D), h1 = R * Math.tan(hz(z + 2) * D), q = 0.98 * R;
      var A = [p0[0] * q, -1, p0[2] * q], B = [p1[0] * q, -1, p1[2] * q], C = [p1[0] * q, h1, p1[2] * q], E = [p0[0] * q, h0, p0[2] * q];
      [A, B, C, A, C, E].forEach(function (v) { hill.push(v[0], v[1], v[2], 0, 1, 0); });
    }
    this.hills = T.mesh.single(ctx, hill);
    // Sky glow: bands round the horizon, a truncated cone each, fading upward.
    this.bands = [];
    for (var b = 0; b < 26; b++) {
      var a0 = b * 0.8 * D, a1 = (b + 1) * 0.8 * D;
      this.bands.push(T.mesh.single(ctx, T.geometry.frustum(R * Math.sin(a0), R * Math.cos(a0), R * Math.sin(a1), R * Math.cos(a1), { seg: 72 })));
    }
    this.mark = T.lines(ctx);
    // Meteors: a tapered cone per streak, thin at the tail, bright at the head.
    var MAX = 320;
    this.streak = T.mesh.instanced(ctx, T.geometry.frustum(0, 0, 1, 1, { seg: 6 }), {
      offset: new Float32Array(MAX * 3), scale: new Float32Array(MAX * 3), color: new Uint8Array(MAX * 4), up: new Float32Array(MAX * 3),
    });
    this.MAX = MAX;
    this.labels = T.labelLayer(ctx);
    this.meteors = [];
    this.view = { yaw: 70 * D, pitch: 30 * D, fov: 66 };
    this.goal = null;
    this.key = '';
    this.controls(ctx);
  },

  controls: function (ctx) {
    var self = this, cv = ctx.canvas, drag = null;
    cv.style.cursor = 'grab'; cv.style.touchAction = 'pan-y';
    cv.addEventListener('pointerdown', function (e) { drag = { x: e.clientX, y: e.clientY }; self.goal = null; self.userAt = performance.now(); cv.setPointerCapture(e.pointerId); cv.style.cursor = 'grabbing'; });
    cv.addEventListener('pointermove', function (e) {
      if (!drag) return;
      self.userAt = performance.now();
      var k = self.view.fov * D / (cv.clientHeight || 500);
      self.view.yaw -= (e.clientX - drag.x) * k;
      self.view.pitch = Math.max(-5 * D, Math.min(89 * D, self.view.pitch + (e.clientY - drag.y) * k));
      drag = { x: e.clientX, y: e.clientY };
    });
    var end = function () { drag = null; cv.style.cursor = 'grab'; };
    cv.addEventListener('pointerup', end); cv.addEventListener('pointercancel', end);
    cv.addEventListener('wheel', function (e) {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      self.view.fov = Math.max(30, Math.min(100, self.view.fov * Math.exp(e.deltaY * 0.002)));
    }, { passive: false });
  },

  // Where every star, the radiant and the moon stand at `hour` from `site`.
  place: function (hour, siteKey) {
    var site = SITES[siteKey] || SITES.home, ms = utcOf(hour), lst = lstDeg(ms, site.lon), self = this;
    var n = this.stars.length, off = new Float32Array(n * 3), sc = new Float32Array(n * 3), col = new Uint8Array(n * 4), seen = 0;
    this.stars.forEach(function (s, i) {
      var aa = altAz(s.ra, s.dec, site.lat, lst), p = dirOf(aa[0], aa[1]);
      off[i * 3] = p[0] * R; off[i * 3 + 1] = p[1] * R; off[i * 3 + 2] = p[2] * R;
      // Fainter near the horizon (extinction), gone below the limit.
      var m = s.mag + (aa[0] < 30 ? 0.35 / Math.max(0.12, Math.sin(Math.max(1, aa[0]) * D)) - 0.35 : 0);
      var fade = Math.max(0, Math.min(1, (site.lm - m) / 0.7 + 0.35));
      if (aa[0] < 0) fade = 0;
      if (fade > 0.05) seen++;
      var size = 0.18 + 0.6 * Math.pow(10, -0.2 * (Math.max(-1.5, s.mag) + 1.5));
      sc[i * 3] = sc[i * 3 + 1] = sc[i * 3 + 2] = fade > 0 ? size : 0;
      var c = starColor(s.ci == null ? 0.6 : s.ci);
      col[i * 4] = c[0]; col[i * 4 + 1] = c[1]; col[i * 4 + 2] = c[2]; col[i * 4 + 3] = Math.round(255 * fade);
    });
    this.star.set('offset', off); this.star.set('scale', sc); this.star.set('color', col);
    var rad = altAz(RADIANT.ra, RADIANT.dec, site.lat, lst), mo = moon(ms), mAA = altAz(mo.ra, mo.dec, site.lat, lst);
    var other = SITES[siteKey === 'dark' ? 'home' : 'dark'];
    var radOther = altAz(RADIANT.ra, RADIANT.dec, other.lat, lstDeg(ms, other.lon));
    this.now = { site: site, siteKey: siteKey, ms: ms, rad: rad, moon: mo, moonAA: mAA, rate: perHour(rad[0], site.lm, ms), seen: seen, named: {} };
    this.stars.forEach(function (s) {
      if (NAMED.indexOf(s.name) >= 0) self.now.named[s.name] = altAz(s.ra, s.dec, site.lat, lst);
    });
    // The radiant's marker: spokes pointing the way meteors fly.
    var rd = dirOf(rad[0], rad[1]), u = Math.abs(rd[1]) < 0.95 ? [0, 1, 0] : [1, 0, 0];
    var e1 = T.vec.norm(T.vec.cross(u, rd)), e2 = T.vec.cross(rd, e1), segs = [];
    var at = function (ang, a) {
      var c = Math.cos(ang), s = Math.sin(ang), ca = Math.cos(a), sa = Math.sin(a);
      return [0, 1, 2].map(function (k) { return (rd[k] * c + (e1[k] * ca + e2[k] * sa) * s) * R * 0.99; });
    };
    for (var k = 0; k < 8; k++) {
      var a = k / 8 * Math.PI * 2, p0 = at(2.2 * D, a), p1 = at(4.2 * D, a);
      segs.push(p0[0], p0[1], p0[2], p1[0], p1[1], p1[2]);
    }
    this.mark.set(segs);
    this.rd = rd; this.e1 = e1; this.e2 = e2;
    var best = { hour: 18, perHour: 0 };
    for (var h = 18; h <= 30; h += 0.25) {
      var m2 = utcOf(h), r2 = altAz(RADIANT.ra, RADIANT.dec, site.lat, lstDeg(m2, site.lon));
      var pr = perHour(r2[0], site.lm, m2);
      if (pr > best.perHour) best = { hour: h, perHour: pr };
    }
    this.ctx.emit('story', {
      site: site.name, hour: hour, label: label12(hour), radiantAlt: Math.round(rad[0]),
      perHour: Math.round(this.now.rate), perHourOther: Math.round(perHour(radOther[0], other.lm, ms)),
      starsVisible: seen, moonUp: mAA[0] > 0, moonIllum: Math.round(mo.illum * 100),
      best: { hour: best.hour, label: label12(best.hour), perHour: Math.round(best.perHour) },
    });
  },

  aim: function (look) {
    if (!this.now) return;
    var a = look === 'east' ? [25, 90] : look === 'south' ? [35, 180] : look === 'up' ? [85, 180] : null;
    if (!a) { var r = this.now.rad; a = [Math.max(25, Math.min(this.stacked ? 48 : 38, r[0] - 12)), r[1]]; }
    this.goal = { yaw: a[1] * D, pitch: a[0] * D };
  },

  spawn: function (t, age) {
    var rd = this.rd, e1 = this.e1, e2 = this.e2;
    var a = Math.random() * Math.PI * 2, off = (8 + Math.random() * 45) * D, len = (5 + Math.random() * 20) * D;
    var ax = [0, 1, 2].map(function (k) { return e1[k] * Math.cos(a) + e2[k] * Math.sin(a); });
    var ms = 450 + Math.random() * 550;
    this.meteors.push({ rd: rd, ax: ax, off: off, len: len, t0: t - (age || 0) * ms, ms: ms, size: 0.6 + Math.random() * 0.8 });
  },

  frame: function (t) {
    var ctx = this.ctx, P = ctx.params || {}, hour = +P.hour || 22, site = P.site === 'dark' ? 'dark' : 'home';
    var key = hour.toFixed(3) + site;
    if (key !== this.key) {
      var firstPlace = !this.key;
      this.place(hour, site); this.key = key;
      // A few meteors already in flight, so the sky never opens empty.
      if (firstPlace && this.now.rate > 0) for (var q = 0; q < Math.max(3, Math.min(8, Math.round(this.now.rate / 12))); q++) this.spawn(t, 0.25 + Math.random() * 0.5);
    }
    var stack = !!P.stack;
    if (stack !== this.stacked) {
      this.stacked = stack;
      // An hour's worth at once: each meteor at its spot in the hour.
      this.aim(P.look || 'radiant');
      if (stack) { this.meteors = []; for (var q2 = 0; q2 < Math.round(this.now.rate); q2++) this.spawn(t - Math.random() * 59000, 1); }
    }
    var look = P.look || 'radiant';
    if (look !== this.lastLook || site !== this.lastSite) {
      var first = this.lastLook == null;
      this.lastLook = look; this.lastSite = site; this.aim(look);
      if (first && this.goal) { this.view.yaw = this.goal.yaw; this.view.pitch = this.goal.pitch; this.goal = null; }
    }
    if (look === 'radiant' && performance.now() - (this.userAt || -1e9) > 6000 && !this.goal) this.aim('radiant');
    var v = this.view;
    if (this.goal) {
      var dy = ((this.goal.yaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      v.yaw += dy * 0.06; v.pitch += (this.goal.pitch - v.pitch) * 0.06;
      if (Math.abs(dy) < 0.002 && Math.abs(this.goal.pitch - v.pitch) < 0.002) this.goal = null;
    }
    var dir = dirOf(v.pitch / D, v.yaw / D), w = ctx.width || 800, h = ctx.height || 500;
    var Pm = T.mat4.perspective(v.fov * D, w / h, 0.1, 1000), V = T.mat4.lookAt([0, 0, 0], dir, [0, 1, 0]);
    var cam = { VP: T.mat4.mul(Pm, V), eye: [0, 0, 0] };
    var S = this.now.site;
    ctx.clear([S.sky[0] / 255, S.sky[1] / 255, S.sky[2] / 255, 1]);
    var gl = ctx.gl, gc = 'rgb(' + S.glow.join(',') + ')';
    for (var b2 = 0; b2 < this.bands.length; b2++) {
      this.bands[b2].draw(cam, { color: gc, unlit: true, blend: true, depthWrite: false, alpha: S.glowA * 0.62 * Math.pow(1 - b2 / 26, 2.4) });
    }
    this.star.draw(cam, { unlit: true, blend: true, depthWrite: false });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if (this.now.rad[0] > -3) this.mark.draw(cam, '#ffcf7a', 0.85);
    this.meteor(cam, t);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    var land = site === 'dark' ? '#050508' : '#0b0a0c';
    this.hills.draw(cam, { color: land, unlit: true });
    this.ground.draw(cam, { color: land, unlit: true });
    this.label(cam);
  },

  meteor: function (cam, t) {
    var now = this.now, dt = this.lastT == null ? 0 : Math.min(0.1, (t - this.lastT) / 1000);
    this.lastT = t;
    this.carry = (this.carry || 0) + now.rate / 60 * dt;
    while (this.carry >= 1) { this.carry -= 1; this.spawn(t, 0); }
    var keep = this.stacked ? 60000 : 0;
    this.meteors = this.meteors.filter(function (m) { return t - m.t0 < Math.max(m.ms, keep); });
    var MAX = this.MAX, n = 0, off = new Float32Array(MAX * 3), sc = new Float32Array(MAX * 3), col = new Uint8Array(MAX * 4), up = new Float32Array(MAX * 3);
    var put = function (a, b, w, rgb, alpha) {
      if (n >= MAX) return;
      var d = [b[0] - a[0], b[1] - a[1], b[2] - a[2]], len = Math.hypot(d[0], d[1], d[2]);
      if (len < 1e-3) return;
      off.set(a, n * 3); sc.set([w, len, w], n * 3); up.set([d[0] / len, d[1] / len, d[2] / len], n * 3);
      col.set([rgb[0], rgb[1], rgb[2], Math.round(255 * Math.max(0, Math.min(1, alpha)))], n * 4); n++;
    };
    this.meteors.forEach(function (m) {
      var k = Math.min(1, (t - m.t0) / m.ms), head = m.off + m.len * Math.min(1, k * 1.2), tail = Math.max(m.off, head - m.len * 0.75);
      var pt = function (ang) {
        var c = Math.cos(ang), s = Math.sin(ang);
        return [(m.rd[0] * c + m.ax[0] * s) * R * 0.97, (m.rd[1] * c + m.ax[1] * s) * R * 0.97, (m.rd[2] * c + m.ax[2] * s) * R * 0.97];
      };
      var hp = pt(head), tp = pt(tail);
      if (hp[1] < 0) return;
      // Flares in, burns, fades: brightest two thirds of the way along.
      var life = k < 0.15 ? k / 0.15 : k > 0.7 ? (1 - k) / 0.3 : 1;
      if (keep && k >= 0.7) life = 0.55;
      if (keep && k >= 1) { tail = m.off; head = m.off + m.len; hp = pt(head); tp = pt(tail); }
      put(tp, hp, 0.32 * m.size, [130, 195, 255], 0.28 * life);
      put(tp, hp, 0.11 * m.size, [240, 248, 255], 1.0 * life);
    });
    this.streak.set('offset', off); this.streak.set('scale', sc); this.streak.set('color', col); this.streak.set('up', up);
    if (n) this.streak.draw(cam, { unlit: true, blend: true, depthWrite: false, n: n });
  },

  label: function (cam) {
    var now = this.now, items = [], w = this.ctx.width || 800, h = this.ctx.height || 500;
    var put = function (aa, text, o) {
      if (!aa || aa[0] < -2.5) return;
      var p = dirOf(aa[0], aa[1]), q = T.mat4.project(cam.VP, [p[0] * R, p[1] * R, p[2] * R], w, h);
      // A label that would run off the frame waits until the reader turns to it.
      if (!q || q[0] < 24 || q[0] > w - 80 || q[1] < 24 || q[1] > h - 6) return;
      items.push(Object.assign({ p: [p[0] * R, p[1] * R, p[2] * R], text: text, color: '#e9eef6', size: 12, weight: 500 }, o || {}));
    };
    // The radiant's label sits above its marker, clear of Castor and Pollux below.
    put([now.rad[0] + 5, now.rad[1]], 'Geminids radiant', { color: '#ffd28a', size: 14, weight: 700 });
    // On a small frame, the stars beside the radiant give way to its label.
    var rp = dirOf(now.rad[0], now.rad[1]), rq = T.mat4.project(cam.VP, [rp[0] * R, rp[1] * R, rp[2] * R], w, h);
    NAMED.forEach(function (n) {
      var aa = now.named[n];
      if (w < 700 && rq && aa) {
        var sp = dirOf(aa[0], aa[1]), sq = T.mat4.project(cam.VP, [sp[0] * R, sp[1] * R, sp[2] * R], w, h);
        if (sq && Math.hypot(sq[0] - rq[0], sq[1] - rq[1]) < 70) return;
      }
      put(aa, n, { color: '#9eabbf', size: 11, align: 'left' });
    });
    if (now.moonAA[0] > -1) put(now.moonAA, 'Moon (' + Math.round(now.moon.illum * 100) + '% lit)', { color: '#f5f1dd', align: 'left' });
    [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]].forEach(function (c) {
      put([-1.6, c[1]], c[0], { color: c[0].length === 1 ? '#c9d4e3' : '#7f8ba0', size: c[0].length === 1 ? 14 : 11, weight: 700 });
    });
    this.labels.update(items, cam);
  },
});
