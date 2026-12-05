// Earthquakes in the last day, live: every quake USGS has recorded in the
// past 24 hours on a turning globe, sized by magnitude and coloured by how
// long ago it struck. The page fetches the feed again every minute; a quake
// that wasn't there before lands with a ring.
//
// Data: ctx.geo('dataset:quakes') — the USGS all_day GeoJSON feed (mag,
// place, time). The view's own rows are the same feed as exported.
// Events: story {count, biggest {mag, place, time}, lastHour, newest {mag,
// place, time}}, select {mag, place, time} or null.

var T = vizkit.three;
var HOUR = 3600e3;

vizkit.define({
  maxDpr: 1.5,
  events: {
    story: 'the numbers the page quotes: {count, lastHour, biggest {mag, place, time}, newest {mag, place, time}}',
    select: 'the quake under the pointer: {mag, place, time}, or null',
  },

  init: function (ctx) {
    this.ctx = ctx;
    if (!ctx.gl) throw new Error('live-quakes needs WebGL2');
    this.globe = T.globe(ctx, { radius: 1, land: ctx.geo('world') });
    this.cam = T.orbit(ctx, { target: [0, 0, 0], yaw: -2.2, pitch: 0.35, distance: 3.4 }, { fov: 34, minDistance: 1.5, maxDistance: 8 });
    this.dot = T.mesh.instanced(ctx, T.geometry.sphere(1, 12), {
      offset: new Float32Array(3), scale: new Float32Array(3), color: new Uint8Array(4),
    });
    this.ring = T.lines(ctx);
    this.seen = null;
    this.rings = [];
    var self = this;
    ctx.onHover(function (x, y) { return self.hover(x, y); });
    ['pointerdown', 'wheel', 'touchstart'].forEach(function (e) { ctx.canvas.addEventListener(e, function () { self.userAt = performance.now(); }, { passive: true }); });
    this.data(ctx);
  },

  // The feed, fetched again (or the export's snapshot the first time).
  data: function (ctx) {
    var g = ctx.geo('dataset:quakes'), now = Date.now(), self = this;
    var qs = (g && g.features || []).map(function (f) {
      var c = f.geometry && f.geometry.coordinates || [0, 0], p = f.properties || {};
      return { lon: +c[0], lat: +c[1], mag: +p.mag || 0, place: p.place || '', time: +p.time || 0 };
    }).filter(function (q) { return isFinite(q.lat) && isFinite(q.lon); });
    qs.sort(function (a, b) { return a.time - b.time; });
    var latest = qs.length ? qs[qs.length - 1].time : now;
    var ref = Math.max(now, latest);
    var off = new Float32Array(qs.length * 3), sc = new Float32Array(qs.length * 3), col = new Uint8Array(qs.length * 4);
    var keys = {};
    qs.forEach(function (q, i) {
      var r = 0.0035 + 0.0019 * Math.pow(Math.max(0, q.mag), 1.55);
      var p = self.globe.xyz(q.lat, q.lon, r * 0.4);
      off.set(p, i * 3); sc.set([r, r, r], i * 3);
      var age = Math.min(1, (ref - q.time) / (24 * HOUR));
      // Fresh quakes hot red-orange, older ones fading to a dim amber.
      var c = age < 1 / 24 ? [255, 64, 40] : age < 0.25 ? [255, 140, 50] : [235, 190, 90];
      col.set([c[0], c[1], c[2], Math.round(255 * (1 - 0.55 * age))], i * 4);
      var k = q.time + '|' + q.place;
      keys[k] = 1;
      if (self.seen && !self.seen[k]) self.rings.push({ q: q, t0: performance.now(), r: r });
    });
    this.seen = keys;
    this.qs = qs;
    this.dot.set('offset', off); this.dot.set('scale', sc); this.dot.set('color', col);
    var big = qs.reduce(function (a, q) { return !a || q.mag > a.mag ? q : a; }, null);
    var pick = function (q) { return q ? { mag: q.mag, place: q.place, time: q.time } : null; };
    ctx.emit('story', {
      count: qs.length,
      lastHour: qs.filter(function (q) { return ref - q.time < HOUR; }).length,
      biggest: pick(big),
      newest: pick(qs[qs.length - 1]),
    });
  },

  hover: function (x, y) {
    if (!this.qs || !this.cam.project) return -1;
    var best = null, bd = 14 * 14, self = this, eye = this.cam.matrices().eye;
    this.qs.forEach(function (q) {
      var p = self.globe.xyz(q.lat, q.lon, 0);
      // Only the near side of the globe.
      if (p[0] * eye[0] + p[1] * eye[1] + p[2] * eye[2] < 0.2) return;
      var s = self.cam.project(p);
      if (!s) return;
      var d = (s[0] - x) * (s[0] - x) + (s[1] - y) * (s[1] - y);
      if (d < bd) { bd = d; best = q; }
    });
    this.ctx.emit('select', best ? { mag: best.mag, place: best.place, time: best.time } : null);
    if (!best) return -1;
    var ago = Math.max(0, Date.now() - best.time), mins = Math.round(ago / 60000);
    var when = mins < 60 ? mins + ' min ago' : Math.round(mins / 60) + ' h ago';
    return '<b>M' + best.mag.toFixed(1) + '</b> ' + vizkit.format.escape(best.place) + '<br>' + when;
  },

  frame: function (t) {
    var ctx = this.ctx;
    // A slow turn until the reader takes the globe.
    if (performance.now() - (this.userAt || -1e9) > 6000) this.cam.pose.yaw += 0.0009;
    this.cam.step();
    ctx.clear();
    this.globe.draw(this.cam);
    this.dot.draw(this.cam, { glow: 0.35, light: 'camera' });
    // New quakes land with a widening ring for four seconds.
    var now = performance.now(), self = this, strips = [];
    this.rings = this.rings.filter(function (g) { return now - g.t0 < 4000; });
    this.rings.forEach(function (g) {
      var k = (now - g.t0) / 4000, rad = g.r * (1.5 + 5 * k), s = [];
      var u = self.globe.up(g.q.lat, g.q.lon), a = Math.abs(u[1]) < 0.9 ? [0, 1, 0] : [1, 0, 0];
      var e1 = T.vec.norm(T.vec.cross(a, u)), e2 = T.vec.cross(u, e1);
      for (var i = 0; i <= 48; i++) {
        var th = i / 48 * Math.PI * 2;
        s.push(u[0] * 1.003 + (e1[0] * Math.cos(th) + e2[0] * Math.sin(th)) * rad,
          u[1] * 1.003 + (e1[1] * Math.cos(th) + e2[1] * Math.sin(th)) * rad,
          u[2] * 1.003 + (e1[2] * Math.cos(th) + e2[2] * Math.sin(th)) * rad);
      }
      strips.push(s);
    });
    this.ring.setStrips(strips);
    if (strips.length) this.ring.draw(this.cam, '#ff4028', 0.95);
  },
});
