// Your Geminids sky: the real night sky from wherever the reader is, on the
// peak night of the Geminid meteor shower, 13–14 December 2026, hour by
// hour. Meteors streak out from the radiant at the rate a watcher would see
// under that sky (big city, suburb, countryside or a dark site).
// Data: the view's rows are the stars to magnitude 6.5 (HYG v4.1).
// Params: lat, lon, tz (the place's UTC offset that night, hours), sky
// (city | suburb | rural | dark), hour (local clock: 18 = 6 p.m. Dec 13 …
// 30 = 6 a.m. Dec 14; plays smoothly), stack (an hour of meteors at once),
// look (radiant | east | south | up).
//
// Smooth by construction: the stars never move relative to each other, so
// they are laid out once on the celestial sphere and the whole sky turns by
// one rotation per frame (latitude × sidereal time). Only their brightness
// near the horizon is refreshed, every few minutes of sky time.

var T = vizkit.three, D = Math.PI / 180;
// Limiting magnitude overhead, the colour of the sky and of the glow along
// the horizon, for each kind of sky (Bortle 8, 6, 4 and 2).
var SKIES = {
  city: { name: 'a big city', lm: 4.0, sky: [24, 28, 42], glow: [150, 110, 80], glowA: 0.85, land: '#100d0e' },
  suburb: { name: 'a suburb', lm: 5.3, sky: [13, 19, 33], glow: [120, 92, 70], glowA: 0.5, land: '#0b0a0c' },
  rural: { name: 'the countryside', lm: 6.0, sky: [7, 10, 20], glow: [70, 66, 80], glowA: 0.32, land: '#080709' },
  dark: { name: 'a dark-sky site', lm: 6.5, sky: [3, 5, 11], glow: [40, 44, 70], glowA: 0.22, land: '#050508' },
};
var ORDER = ['city', 'suburb', 'rural', 'dark'];
// The Geminids (EarthSky / IMO): radiant RA 7h28m, Dec +32°; ZHR about 120
// at a peak predicted for 05:44 UTC on 14 December 2026; population index 2.6.
var RADIANT = { ra: 112.0, dec: 32.0 }, ZHR = 120, POP = 2.6;
var PEAK = Date.UTC(2026, 11, 14, 5, 44);
var R = 100;

function utcOf(hour, tz) { return Date.UTC(2026, 11, 13, 0, 0) + (hour - tz) * 3600e3; }
function lstDeg(ms, lon) {
  var d = ms / 86400000 + 2440587.5 - 2451545.0;
  return ((280.46061837 + 360.98564736629 * d + lon) % 360 + 360) % 360;
}
// A point on the celestial sphere, in the frame the sky turns in.
function base(ra, dec) {
  var r = ra * D, d = dec * D;
  return [Math.cos(d) * Math.cos(r), -Math.cos(d) * Math.sin(r), Math.sin(d)];
}
// The sky's turn at latitude `lat`, local sidereal time `lst`: base → world
// (x east, y up, z south), as rows.
function turn(lat, lst) {
  var p = lat * D, c = Math.cos(lst * D), s = Math.sin(lst * D), cp = Math.cos(p), sp = Math.sin(p);
  return [[-s, -c, 0], [cp * c, -cp * s, sp], [sp * c, -sp * s, -cp]];
}
function apply(M, v) {
  return [M[0][0] * v[0] + M[0][1] * v[1] + M[0][2] * v[2], M[1][0] * v[0] + M[1][1] * v[1] + M[1][2] * v[2], M[2][0] * v[0] + M[2][1] * v[1] + M[2][2] * v[2]];
}
function mat4Of(M) {
  return [M[0][0], M[1][0], M[2][0], 0, M[0][1], M[1][1], M[2][1], 0, M[0][2], M[1][2], M[2][2], 0, 0, 0, 0, 1];
}
// [alt, az] in degrees of a world direction.
function altAzOf(w) { return [Math.asin(Math.max(-1, Math.min(1, w[1]))) / D, (Math.atan2(w[0], -w[2]) / D + 360) % 360]; }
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
// r^(limiting magnitude − 6.5), on IMO's profile around the peak
// (ZHR = peak × 10^(−B·|days|), B 0.39 before, 0.81 after).
function perHour(radAlt, lm, ms) {
  if (radAlt <= 0) return 0;
  var days = (ms - PEAK) / 86400e3, shape = Math.pow(10, -(days < 0 ? 0.39 : 0.81) * Math.abs(days));
  return ZHR * shape * Math.sin(radAlt * D) * Math.pow(POP, lm - 6.5);
}
function label12(hour) {
  var h = ((Math.floor(hour) % 24) + 24) % 24, m = Math.round((hour - Math.floor(hour)) * 60);
  if (m === 60) { h = (h + 1) % 24; m = 0; }
  return (h % 12 || 12) + ':' + (m < 10 ? '0' : '') + m + ' ' + (h < 12 ? 'a.m.' : 'p.m.');
}
function starColor(ci) {
  var stops = [[-0.3, [170, 195, 255]], [0, [228, 236, 255]], [0.4, [252, 250, 244]], [0.8, [255, 236, 206]], [1.2, [255, 214, 168]], [2, [255, 178, 130]]];
  for (var i = 1; i < stops.length; i++) if (ci <= stops[i][0]) {
    var a = stops[i - 1], b = stops[i], t = (ci - a[0]) / (b[0] - a[0]);
    return [0, 1, 2].map(function (k) { return a[1][k] + (b[1][k] - a[1][k]) * Math.max(0, t); });
  }
  return stops[stops.length - 1][1];
}
var NAMED = ['Castor', 'Pollux', 'Betelgeuse', 'Sirius', 'Capella', 'Rigel', 'Aldebaran', 'Procyon', 'Vega', 'Deneb', 'Polaris'];

vizkit.define({
  maxDpr: 2,
  params: {
    hour: { min: 18, max: 30, step: 0.25, value: 21, label: 'Local time on the night of 13–14 December 2026 (18 = 6 p.m., 30 = 6 a.m.)',
      play: { from: 18, to: 30, seconds: 36, autoplay: false, ease: 'linear' } },
    lat: { min: -90, max: 90, step: 0.01, value: 40.71, label: 'Latitude of the watcher (degrees north)' },
    lon: { min: -180, max: 180, step: 0.01, value: -74.01, label: 'Longitude of the watcher (degrees east)' },
    tz: { min: -12, max: 14, step: 0.25, value: -5, label: "The watcher's UTC offset that night (hours)" },
    sky: { value: 'suburb', options: ORDER, label: 'How dark the sky is: city | suburb | rural (countryside) | dark (a dark-sky site)' },
    stack: { value: false, label: 'Stack an hour: every meteor of an hour at once, like a composite photo' },
    look: { value: 'radiant', options: ['radiant', 'east', 'south', 'up'], label: 'Which way the view faces' },
  },
  events: {
    story: 'the numbers the page quotes, when the time (to 5 minutes) or the place changes: {hour, label, sky, radiantAlt, perHour, rates: {city, suburb, rural, dark}, starsVisible, moonUp, moonIllum, best: {hour, label, perHour}}',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('geminids-sky needs WebGL2');
    var data = ctx.data, n = data.rows, off = new Float32Array(n * 3), sc = new Float32Array(n * 3), self = this;
    this.stars = [];
    this.named = {};
    for (var i = 0; i < n; i++) {
      var s = { b: base(data.value('ra_deg', i), data.value('dec_deg', i)), mag: data.value('mag', i), ci: data.value('color_index', i) };
      var name = data.value('name', i);
      if (NAMED.indexOf(name) >= 0 && !this.named[name]) this.named[name] = s.b;
      off[i * 3] = s.b[0] * R; off[i * 3 + 1] = s.b[1] * R; off[i * 3 + 2] = s.b[2] * R;
      var size = 0.18 + 0.6 * Math.pow(10, -0.2 * (Math.max(-1.5, s.mag) + 1.5));
      sc[i * 3] = sc[i * 3 + 1] = sc[i * 3 + 2] = size;
      s.rgb = starColor(s.ci == null ? 0.6 : s.ci);
      this.stars.push(s);
    }
    this.col = new Uint8Array(n * 4);
    this.star = T.mesh.instanced(ctx, T.geometry.sphere(1, 6), { offset: off, scale: sc, color: this.col });
    this.ground = T.mesh.single(ctx, T.geometry.disc(400, -0.6, 64));
    // A low ridgeline all round: smooth hills a degree or two high.
    var hill = [], hz = function (az) { var a = az * D; return 1.5 + 0.7 * Math.sin(a * 3 + 1) * Math.sin(a * 2.2) + 0.45 * Math.sin(a * 7 + 2) + 0.25 * Math.sin(a * 13); };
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
    // The radiant, fixed among the stars: its marker and the frame meteors
    // fly in, both in the sky's own frame so they turn with it.
    var rb = base(RADIANT.ra, RADIANT.dec), e1 = T.vec.norm(T.vec.cross([0, 0, 1], rb)), e2 = T.vec.cross(rb, e1), segs = [];
    this.rb = rb; this.e1 = e1; this.e2 = e2;
    for (var k = 0; k < 8; k++) {
      var p = self.along(k / 8 * Math.PI * 2, 2.2 * D, 0.99), p2 = self.along(k / 8 * Math.PI * 2, 4.2 * D, 0.99);
      segs.push(p[0], p[1], p[2], p2[0], p2[1], p2[2]);
    }
    this.mark = T.lines(ctx);
    this.mark.set(segs);
    var MAX = 320;
    this.streak = T.mesh.instanced(ctx, T.geometry.frustum(0, 0, 1, 1, { seg: 6 }), {
      offset: new Float32Array(MAX * 3), scale: new Float32Array(MAX * 3), color: new Uint8Array(MAX * 4), up: new Float32Array(MAX * 3),
    });
    this.MAX = MAX;
    this.labels = T.labelLayer(ctx);
    this.meteors = [];
    this.view = { yaw: 70 * D, pitch: 30 * D, fov: 66 };
    this.controls(ctx);
  },

  // A point `ang` from the radiant toward direction `a` round it, in the sky's frame.
  along: function (a, ang, r) {
    var rb = this.rb, e1 = this.e1, e2 = this.e2, c = Math.cos(ang), s = Math.sin(ang), ca = Math.cos(a), sa = Math.sin(a);
    return [0, 1, 2].map(function (k) { return (rb[k] * c + (e1[k] * ca + e2[k] * sa) * s) * R * r; });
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

  // The sky at this instant: its turn, the radiant, moon and rate. Cheap, every frame.
  sky: function (P) {
    var lat = +P.lat, lon = +P.lon, tz = +P.tz, hour = +P.hour, kind = SKIES[P.sky] ? P.sky : 'suburb', S = SKIES[kind];
    var ms = utcOf(hour, tz), lst = lstDeg(ms, lon), M = turn(lat, lst);
    var rad = altAzOf(apply(M, this.rb)), mo = moon(ms), mAA = altAzOf(apply(M, base(mo.ra, mo.dec)));
    return { lat: lat, lon: lon, tz: tz, hour: hour, kind: kind, S: S, ms: ms, M: M, rad: rad, moon: mo, moonAA: mAA, rate: perHour(rad[0], S.lm, ms) };
  },

  // Each star's brightness for the sky now: dimmer low down, gone below the limit.
  fade: function (now) {
    var col = this.col, M1 = now.M[1], lm = now.S.lm, seen = 0;
    this.stars.forEach(function (s, i) {
      var y = M1[0] * s.b[0] + M1[1] * s.b[1] + M1[2] * s.b[2], alt = Math.asin(Math.max(-1, Math.min(1, y))) / D;
      var m = s.mag + (alt < 30 ? 0.35 / Math.max(0.12, Math.sin(Math.max(1, alt) * D)) - 0.35 : 0);
      var f = alt < 0 ? 0 : Math.max(0, Math.min(1, (lm - m) / 0.7 + 0.35));
      if (f > 0.05) seen++;
      col[i * 4] = s.rgb[0]; col[i * 4 + 1] = s.rgb[1]; col[i * 4 + 2] = s.rgb[2]; col[i * 4 + 3] = Math.round(255 * f);
    });
    this.star.set('color', col);
    return seen;
  },

  // The night's best time from here under this sky (once per place and sky).
  best: function (now) {
    var key = [now.lat, now.lon, now.tz, now.kind].join();
    if (this.bestKey === key) return this.bestVal;
    var best = { hour: 18, perHour: 0 };
    for (var h = 18; h <= 30; h += 0.25) {
      var ms = utcOf(h, now.tz), alt = altAzOf(apply(turn(now.lat, lstDeg(ms, now.lon)), this.rb))[0], r = perHour(alt, now.S.lm, ms);
      if (r > best.perHour) best = { hour: h, perHour: r };
    }
    this.bestKey = key;
    this.bestVal = { hour: best.hour, label: label12(best.hour), perHour: Math.round(best.perHour) };
    return this.bestVal;
  },

  aim: function (look) {
    if (!this.now) return;
    var a = look === 'east' ? [25, 90] : look === 'south' ? [35, 180] : look === 'up' ? [85, 180] : null;
    if (!a) { var r = this.now.rad; a = [Math.max(25, Math.min(this.stacked ? 48 : 38, r[0] - 12)), r[0] > -10 ? r[1] : 60]; }
    this.goal = { yaw: a[1] * D, pitch: a[0] * D };
  },

  spawn: function (t0, done) {
    var a = Math.random() * Math.PI * 2, off = (8 + Math.random() * 45) * D, len = (5 + Math.random() * 20) * D;
    var ms = 450 + Math.random() * 550;
    this.meteors.push({ a: a, off: off, len: len, t0: done ? t0 - ms : t0, ms: ms, size: 0.6 + Math.random() * 0.8 });
  },

  frame: function (t) {
    var ctx = this.ctx, P = ctx.params || {};
    var now = this.now = this.sky(P), placeKey = [now.lat, now.lon, now.tz, now.kind].join();
    // Brightness when the sky has turned three minutes, or the place changed.
    if (placeKey !== this.placeKey || this.fadeAt == null || Math.abs(now.hour - this.fadeAt) >= 0.05) {
      this.seen = this.fade(now); this.fadeAt = now.hour;
    }
    var label = label12(Math.round(now.hour * 12) / 12);
    if (placeKey !== this.placeKey || label !== this.label) {
      var rates = {};
      ORDER.forEach(function (k) { rates[k] = Math.round(perHour(now.rad[0], SKIES[k].lm, now.ms)); });
      ctx.emit('story', {
        hour: now.hour, label: label, sky: now.kind, radiantAlt: Math.round(now.rad[0]), perHour: Math.round(now.rate), rates: rates,
        starsVisible: this.seen, moonUp: now.moonAA[0] > 0, moonIllum: Math.round(now.moon.illum * 100), best: this.best(now),
      });
      this.label = label;
    }
    var first = this.placeKey == null;
    if (placeKey !== this.placeKey) {
      this.placeKey = placeKey;
      this.aim(P.look || 'radiant');
      if (first && this.goal) { this.view.yaw = this.goal.yaw; this.view.pitch = this.goal.pitch; this.goal = null; }
      // A few meteors already in flight, so the sky never opens empty.
      if (now.rate > 0) for (var q = 0; q < Math.max(3, Math.min(8, Math.round(now.rate / 12))); q++) this.spawn(t - Math.random() * 500, false);
    }
    var stack = !!P.stack;
    if (stack !== this.stacked) {
      this.stacked = stack;
      this.aim(P.look || 'radiant');
      // An hour's worth at once, each meteor at its moment in the hour.
      if (stack) { this.meteors = []; for (var q2 = 0; q2 < Math.round(now.rate); q2++) this.spawn(t - Math.random() * 59000, true); }
    }
    var look = P.look || 'radiant';
    if (look !== this.lastLook) { this.lastLook = look; this.aim(look); }
    if (look === 'radiant' && performance.now() - (this.userAt || -1e9) > 6000 && !this.goal) this.aim('radiant');
    var v = this.view;
    if (this.goal) {
      var dy = ((this.goal.yaw - v.yaw + Math.PI * 3) % (Math.PI * 2)) - Math.PI;
      v.yaw += dy * 0.06; v.pitch += (this.goal.pitch - v.pitch) * 0.06;
      if (Math.abs(dy) < 0.002 && Math.abs(this.goal.pitch - v.pitch) < 0.002) this.goal = null;
    }
    var dir = dirOf(v.pitch / D, v.yaw / D), w = ctx.width || 800, h = ctx.height || 500;
    var Pm = T.mat4.perspective(v.fov * D, w / h, 0.1, 1000), V = T.mat4.lookAt([0, 0, 0], dir, [0, 1, 0]);
    var VP = T.mat4.mul(Pm, V), cam = { VP: VP, eye: [0, 0, 0] }, skyCam = { VP: T.mat4.mul(VP, mat4Of(now.M)), eye: [0, 0, 0] };
    var S = now.S, gl = ctx.gl;
    ctx.clear([S.sky[0] / 255, S.sky[1] / 255, S.sky[2] / 255, 1]);
    var gc = 'rgb(' + S.glow.join(',') + ')';
    for (var b2 = 0; b2 < this.bands.length; b2++) {
      this.bands[b2].draw(cam, { color: gc, unlit: true, blend: true, depthWrite: false, alpha: S.glowA * 0.62 * Math.pow(1 - b2 / 26, 2.4) });
    }
    this.star.draw(skyCam, { unlit: true, blend: true, depthWrite: false });
    gl.enable(gl.BLEND); gl.blendFunc(gl.SRC_ALPHA, gl.ONE);
    if (now.rad[0] > -3) this.mark.draw(skyCam, '#ffcf7a', 0.85);
    this.meteor(skyCam, t);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    this.hills.draw(cam, { color: S.land, unlit: true });
    this.ground.draw(cam, { color: S.land, unlit: true });
    this.labelAll(cam, w, h);
  },

  // Meteors live in the sky's own frame, so a stacked hour turns with the stars.
  meteor: function (skyCam, t) {
    var now = this.now, dt = this.lastT == null ? 0 : Math.min(0.1, (t - this.lastT) / 1000), self = this;
    this.lastT = t;
    this.carry = (this.carry || 0) + now.rate / 60 * dt;
    while (this.carry >= 1) { this.carry -= 1; this.spawn(t, false); }
    var keep = this.stacked ? 60000 : 0, M1 = now.M[1];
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
      var life = k < 0.15 ? k / 0.15 : k > 0.7 ? (1 - k) / 0.3 : 1;
      if (keep && k >= 0.7) life = 0.55;
      if (keep && k >= 1) { tail = m.off; head = m.off + m.len; }
      var hp = self.along(m.a, head, 0.97), tp = self.along(m.a, tail, 0.97);
      // Below the horizon now (the sky turned it under): not drawn.
      if (M1[0] * hp[0] + M1[1] * hp[1] + M1[2] * hp[2] < 0) return;
      put(tp, hp, 0.32 * m.size, [130, 195, 255], 0.28 * life);
      put(tp, hp, 0.11 * m.size, [240, 248, 255], 1.0 * life);
    });
    this.streak.set('offset', off); this.streak.set('scale', sc); this.streak.set('color', col); this.streak.set('up', up);
    if (n) this.streak.draw(skyCam, { unlit: true, blend: true, depthWrite: false, n: n });
  },

  labelAll: function (cam, w, h) {
    var now = this.now, items = [], self = this;
    var at = function (aa) { var p = dirOf(aa[0], aa[1]); return [p[0] * R, p[1] * R, p[2] * R]; };
    // The top corners hold the page's clock and count, so labels keep out of them.
    var onScreen = function (p) {
      var q = T.mat4.project(cam.VP, p, w, h);
      if (!q || q[0] < 24 || q[0] > w - 80 || q[1] < 24 || q[1] > h - 6) return null;
      if (q[1] < 90 && (q[0] < 260 || q[0] > w - 260)) return null;
      return q;
    };
    var put = function (aa, text, o) {
      if (!aa || aa[0] < -2.5) return;
      var p = at(aa);
      // A label that would run off the frame waits until the reader turns to it.
      if (!onScreen(p)) return;
      items.push(Object.assign({ p: p, text: text, color: '#e9eef6', size: 12, weight: 500 }, o || {}));
    };
    // The radiant's label sits above its marker, clear of Castor and Pollux below.
    put([now.rad[0] + 5, now.rad[1]], 'Geminids radiant', { color: '#ffd28a', size: 14, weight: 700 });
    var rq = onScreen(at(now.rad));
    NAMED.forEach(function (n) {
      if (!self.named[n]) return;
      var aa = altAzOf(apply(now.M, self.named[n])), sq = onScreen(at(aa));
      // On a small frame, the stars beside the radiant give way to its label.
      if (w < 700 && rq && sq && Math.hypot(sq[0] - rq[0], sq[1] - rq[1]) < 70) return;
      put(aa, n, { color: '#9eabbf', size: 11, align: 'left' });
    });
    if (now.moonAA[0] > -1) put(now.moonAA, 'Moon (' + Math.round(now.moon.illum * 100) + '% lit)', { color: '#f5f1dd', align: 'left' });
    [['N', 0], ['NE', 45], ['E', 90], ['SE', 135], ['S', 180], ['SW', 225], ['W', 270], ['NW', 315]].forEach(function (c) {
      put([-1.6, c[1]], c[0], { color: c[0].length === 1 ? '#c9d4e3' : '#7f8ba0', size: c[0].length === 1 ? 14 : 11, weight: 700 });
    });
    this.labels.update(items, cam);
  },
});
